/* 港股估值带看板 — 前端逻辑
 *
 * 单一数据源原则：
 *   快照里存的是「每股 NTM 基本面」（eps / sales / book per share），
 *   页面上的倍数一律 = 当前价 ÷ 每股基本面。
 *   因此只要价格变（实时刷新或切换个股），倍数、分位、估值带当前点同步重算，
 *   不会出现「价格是 A 口径、PE 是 B 口径」的错位。
 */
'use strict';

const S = {
  index: 'hsi',
  metric: 'pe',
  freq: 'quarterly',
  tableMetric: 'pe',
  symbol: '0700.HK',
  snapshot: null,
  prices: {},        // 实时价覆盖
  bandChart: null,
  epsChart: null,
  quoteTs: 0,
};
// 本地 node 服务才有 /api/quotes；GitHub Pages 等静态托管首探失败后自动降级为纯快照
let CAN_API = location.protocol === 'http:' || location.protocol === 'https:';

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const fmt = (v, d = 2) => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(d);
const pctStr = v => (v == null || !isFinite(v)) ? '—' : 'P' + Math.round(v);
// 小倍数（PS/PB 常见 0.1x 级）保留 3 位，避免四舍五入后失真
const fmtM = v => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(Math.abs(v) < 0.5 ? 3 : Math.abs(v) < 100 ? 2 : 1);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const LABEL = { pe: 'Forward PE', ps: 'Forward PS', pb: 'Forward PB' };
const BASIS = {
  pe: '未来 12 个月一致预期 EPS',
  ps: '未来 12 个月每股营收（按一致预期营收增速滚动）',
  pb: '未来 12 个月每股净资产（留存收益滚存）',
};

/* ---------- 初始化 ---------- */
async function init() {
  bindUI();
  const qs = new URLSearchParams(location.search);
  if (qs.get('index')) S.index = qs.get('index');
  if (qs.get('metric')) { S.metric = qs.get('metric'); S.tableMetric = qs.get('metric'); }
  if (qs.get('freq')) S.freq = qs.get('freq');
  if (qs.get('symbol')) {
    let sy = qs.get('symbol').toUpperCase();
    if (!/\.HK$/.test(sy)) sy += '.HK';
    S.symbol = sy;
  }
  syncTabs();
  if (qs.get('view') === 'about') {
    $$('#topnav button').forEach(x => x.classList.toggle('on', x.dataset.view === 'about'));
    $('#view-board').classList.remove('on');
    $('#view-about').classList.add('on');
  }

  try {
    if (window.__SNAPSHOT__) S.snapshot = window.__SNAPSHOT__;
    else S.snapshot = await (await fetch('data/snapshot.json')).json();
    $('#asof').textContent = S.snapshot.asOf || '—';
  } catch (e) {
    console.warn('snapshot load fail', e);
  }

  renderChips();
  renderTable();
  loadStock(S.symbol);
  if (CAN_API) {
    refreshQuotes().then(() => { renderTable(); loadStock(S.symbol); });
    setInterval(() => {
      if (!document.hidden) refreshQuotes().then(() => { renderTable(); loadStock(S.symbol); });
    }, 90000);
  }
}

function syncTabs() {
  const set = (sel, attr, val) => $$(sel + ' button').forEach(b => b.classList.toggle('on', b.dataset[attr] === val));
  set('#indexTabs', 'index', S.index);
  set('#metricTabs', 'metric', S.metric);
  set('#freqTabs', 'freq', S.freq);
  set('#tableMetricTabs', 'metric', S.tableMetric);
}

/* ---------- 实时价 ---------- */
async function refreshQuotes() {
  if (!S.snapshot || !CAN_API) return;
  const syms = S.snapshot.stocks.map(s => s.symbol);
  try {
    const r = await fetch('api/quotes?symbols=' + encodeURIComponent(syms.join(',')));
    if (!r.ok) { degradeToStatic(); return; }
    const j = await r.json();
    if (j.quotes && Object.keys(j.quotes).length) {
      S.prices = Object.assign({}, S.prices, j.quotes);
      S.quoteTs = j.ts || Date.now();
      const tag = $('#liveTag');
      if (tag) tag.textContent = '实时 ' + new Date(S.quoteTs).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    }
  } catch (e) { degradeToStatic(); }
}

// 静态托管没有报价接口：关掉轮询，标签改为「静态快照」，页面继续用快照价
function degradeToStatic() {
  CAN_API = false;
  const tag = $('#liveTag');
  if (tag) tag.style.display = 'none';   // 顶部「内置快照」已说明来源，不再重复
}

function priceOf(sym) {
  const p = S.prices[sym];
  if (p && isFinite(p.price)) return p.price;
  const st = snapStock(sym);
  return st ? st.quote.price : null;
}

/* ---------- 估值计算（全部由「价 ÷ 每股 NTM 基本面」得出） ---------- */
function perShare(st, metric) {
  const k = metric === 'pe' ? 'eps' : metric === 'ps' ? 'sales' : 'book';
  const v = st.perShareNTM && st.perShareNTM[k];
  return v && v > 0 ? v : null;
}
function multipleOf(st, metric, price) {
  const ps = perShare(st, metric);
  const p = price != null ? price : priceOf(st.symbol);
  if (!ps || !p) return null;
  return p / ps;
}
function quantile(sorted, q) {
  if (!sorted.length) return null;
  const idx = (sorted.length - 1) * q;
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}
function bandOf(st, metric) {
  const ps = perShare(st, metric);
  if (!ps || !st.series || !st.series.length) return null;
  const price = priceOf(st.symbol);
  if (!price) return null;
  const cur = price / ps;
  const vals = st.series.map(x => x.price / ps).sort((a, b) => a - b);
  const cnt = vals.filter(v => v <= cur).length;
  return {
    metric, label: LABEL[metric], basis: BASIS[metric],
    current: cur,
    percentile: Math.round(cnt / vals.length * 100),
    bands: {
      p10: quantile(vals, .10), p25: quantile(vals, .25), p50: quantile(vals, .50),
      p75: quantile(vals, .75), p90: quantile(vals, .90),
    },
    series: st.series.map(x => ({ date: x.date, price: x.price, multiple: x.price / ps })),
    dateRange: { start: st.series[0].date, end: st.series[st.series.length - 1].date },
  };
}
function peerStats(metric) {
  if (!S.snapshot) return null;
  const vals = [];
  S.snapshot.stocks.forEach(st => {
    const m = multipleOf(st, metric);
    if (m && m > 0) vals.push(m);
  });
  if (!vals.length) return null;
  vals.sort((a, b) => a - b);
  return { vals, median: quantile(vals, .5), n: vals.length };
}
function peerPct(metric, cur) {
  const p = peerStats(metric);
  if (!p || cur == null) return { pct: null, median: null, n: null };
  const cnt = p.vals.filter(v => v <= cur).length;
  return { pct: Math.round(cnt / p.vals.length * 100), median: p.median, n: p.n };
}

/* ---------- 事件绑定 ---------- */
function bindUI() {
  $$('#topnav button').forEach(b => b.onclick = () => {
    $$('#topnav button').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    const v = b.dataset.view;
    $('#view-board').classList.toggle('on', v === 'board');
    $('#view-about').classList.toggle('on', v === 'about');
    if (v === 'board') setTimeout(() => resize(), 30);
  });

  $$('#indexTabs button').forEach(b => b.onclick = () => {
    S.index = b.dataset.index;
    syncTabs();
    renderChips();
    renderTable();
    const list = constituents(S.index);
    if (list.length) selectStock(list[0].symbol, true);
  });

  $$('#metricTabs button').forEach(b => b.onclick = () => {
    S.metric = b.dataset.metric;
    S.tableMetric = S.metric;   // 表格跟随主口径，避免上方看 PS、下方还是 PE
    syncTabs();
    renderTable();
    loadStock(S.symbol);
  });

  $$('#freqTabs button').forEach(b => b.onclick = () => {
    S.freq = b.dataset.freq;
    syncTabs();
    loadStock(S.symbol);
  });

  $$('#tableMetricTabs button').forEach(b => b.onclick = () => {
    S.tableMetric = b.dataset.metric;
    syncTabs();
    renderTable();
  });

  const go = () => {
    const raw = $('#codeInput').value.trim().toUpperCase().replace(/\s/g, '');
    if (!raw) return;
    let sym = raw;
    if (!/\.HK$/.test(sym)) sym = sym + '.HK';
    selectStock(sym);
  };
  $('#codeBtn').onclick = go;
  $('#codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  $('#codeInput').addEventListener('focus', e => e.target.select());

  window.addEventListener('resize', resize);
}

function resize() {
  if (S.bandChart) S.bandChart.resize();
  if (S.epsChart) S.epsChart.resize();
}

/* ---------- 数据 ---------- */
function constituents(index) {
  return (S.snapshot && S.snapshot.indices && S.snapshot.indices[index] && S.snapshot.indices[index].constituents) || [];
}
function snapStock(symbol) {
  return ((S.snapshot && S.snapshot.stocks) || []).find(s => s.symbol === symbol) || null;
}

function selectStock(symbol, silent) {
  if (!snapStock(symbol)) {
    showError('样本内没有 ' + symbol + '（当前为 72 只核心样本）');
    return;
  }
  S.symbol = symbol;
  $('#codeInput').value = symbol.replace(/\.HK$/, '');
  $$('#chips .chip').forEach(c => c.classList.toggle('on', c.dataset.symbol === symbol));
  $$('#tableBody tr').forEach(r => r.classList.toggle('on', r.dataset.symbol === symbol));
  loadStock(symbol);
  if (window.innerWidth < 900 && !silent) {
    $('#detailCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function buildEpsLocal(quote, freq) {
  const q = quote.epsQuarterly || [];
  let arr = [];
  if (freq === 'semiannual') {
    for (let i = 0; i + 1 < q.length; i += 2) {
      const a = q[i], b = q[i + 1];
      arr.push({ date: b.date, label: hLabel(b.date), eps: +((a.eps || 0) + (b.eps || 0)).toFixed(4), isEstimate: false, src: 'actual' });
    }
  } else {
    arr = q.map(x => ({ date: x.date, label: qLabel(x.date), eps: x.eps, isEstimate: false, src: x.src }));
  }
  const step = freq === 'semiannual' ? 2 : 4;
  arr = arr.map((x, i) => {
    const prev = arr[i - step];
    const yoy = prev && prev.eps ? +(((x.eps - prev.eps) / Math.abs(prev.eps)) * 100).toFixed(1) : null;
    return Object.assign({}, x, { yoy });
  });
  if (freq === 'semiannual') {
    const h = quote.forecastH;
    if (h && h.eps != null) arr.push({ date: h.date, label: hLabel(h.date) + 'E', eps: h.eps, yoy: h.yoy, isEstimate: true, src: h.src });
  } else {
    (quote.forecastQ || []).forEach(f => {
      if (f && f.eps != null) arr.push({ date: f.date, label: qLabel(f.date) + 'E', eps: f.eps, yoy: f.yoy, isEstimate: true, src: f.src });
    });
  }
  return arr;
}

// 季度标签：YYYY-MM -> YYQn；半年度：YYHn
function qLabel(date) {
  const y = (date || '').slice(2, 4), m = +(date || '').slice(5, 7);
  return y + 'Q' + (Math.floor((m - 1) / 3) + 1);
}
function hLabel(date) {
  const y = (date || '').slice(2, 4), m = +(date || '').slice(5, 7);
  return y + 'H' + (Math.floor((m - 1) / 6) + 1);
}

function loadStock(symbol) {
  const st = snapStock(symbol);
  if (!st) { showError('样本内没有 ' + symbol); return; }
  const price = priceOf(symbol);
  const band = bandOf(st, S.metric);
  if (band) {
    const pp = peerPct(S.metric, band.current);
    band.peerPercentile = pp.pct;
    band.peerMedian = pp.median;
    band.peerCount = pp.n;
  }
  const data = {
    symbol, name: st.name, currency: 'HKD', price,
    quote: st.quote, band,
    eps: buildEpsLocal(st.quote, S.freq),
  };
  S.current = data;
  renderDetail(data);
  $('#datasource').textContent = S.quoteTs ? '实时价 + 一致预期' : '内置快照';
}

function pricePercentileOf(st, price) {
  if (!st.series || !st.series.length || !price) return null;
  const cnt = st.series.filter(x => x.price <= price).length;
  return Math.round(cnt / st.series.length * 100);
}

function showError(msg) {
  let t = $('#toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.className = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(showError._t);
  showError._t = setTimeout(() => t.classList.remove('on'), 2600);
}

/* ---------- 渲染：成分股 chips ---------- */
function renderChips() {
  const list = constituents(S.index);
  $('#chips').innerHTML = list.map(c =>
    `<button class="chip ${c.symbol === S.symbol ? 'on' : ''}" data-symbol="${c.symbol}"><b>${c.symbol.replace('.HK', '')}</b>${esc(c.name)}</button>`
  ).join('');
  $$('#chips .chip').forEach(ch => ch.onclick = () => selectStock(ch.dataset.symbol));
}

/* ---------- 渲染：个股详情 ---------- */
function renderDetail(d) {
  const q = d.quote || {};
  const band = d.band;
  const label = LABEL[S.metric];

  $('#stockName').textContent = d.name || d.symbol;
  $('#stockSub').textContent = `${d.symbol} · ${band ? band.basis : '该口径不适用'}`;
  $('#metricBadge').textContent = label;
  $('#metricBadge').className = 'badge ' + S.metric;

  $('#kpiPrice').textContent = fmt(d.price);
  $('#kpiCur').textContent = d.currency || 'HKD';
  $('#kpiMetricLabel').textContent = label;
  $('#kpiMultiple').textContent = band ? fmtM(band.current) : '—';
  $('#kpiPct').textContent = band ? pctStr(band.percentile) : '—';
  $('#kpiPeerPct').textContent = band && band.peerPercentile != null ? pctStr(band.peerPercentile) : '—';

  let nextEps = null, nextGrowth = null;
  if (S.freq === 'semiannual') {
    const h = q.forecastH;
    if (h) { nextEps = h.eps; nextGrowth = h.yoy; }
    $('#kpiNextLabel').textContent = '下半年 EPS';
  } else {
    const fq = (q.forecastQ || [])[0];
    if (fq) { nextEps = fq.eps; nextGrowth = fq.yoy; }
    $('#kpiNextLabel').textContent = '下季 EPS';
  }
  $('#kpiNextEps').textContent = nextEps != null
    ? fmt(nextEps) + (nextGrowth != null ? ` (${nextGrowth > 0 ? '+' : ''}${fmt(nextGrowth, 0)}%)` : '')
    : '—';

  const pctEl = $('#kpiPct');
  pctEl.style.color = band && band.percentile != null
    ? (band.percentile <= 30 ? 'var(--short)' : band.percentile >= 70 ? 'var(--long)' : 'var(--ink)')
    : 'var(--ink)';

  const dr = (band && band.dateRange) || { start: '', end: '' };
  $('#bandTitle').textContent = `${label} 估值带` + (dr.start ? `（${dr.start} ~ ${dr.end}）` : '');

  const histN = (d.eps || []).filter(e => !e.isEstimate).length;
  $('#epsTitle').textContent = (S.freq === 'semiannual' ? '半年度' : '季度') + ' EPS（每股盈利）'
    + (histN === 0 ? ' · 该股无季度披露数据，仅显示推导的下两期' : ' · 虚线为预测');

  renderBandLegend(band);
  renderBandChart(d, band);
  renderEpsChart(d.eps || []);
}

function renderBandLegend(band) {
  const box = $('#bandLegend');
  if (!band) { box.innerHTML = '<span>该口径不适用：公司亏损或数据缺失</span>'; return; }
  const b = band.bands;
  box.innerHTML = `
    <span><i style="background:#c8322b"></i>当前 ${fmtM(band.current)} · 5年${pctStr(band.percentile)}</span>
    ${band.peerMedian != null ? `<span><i style="background:#9aa4ae"></i>同业中位 ${fmtM(band.peerMedian)}x</span>` : ''}
    <span>P90 ${fmtM(b.p90)}x</span><span>P75 ${fmtM(b.p75)}x</span>
    <span>P50 ${fmtM(b.p50)}x</span><span>P25 ${fmtM(b.p25)}x</span><span>P10 ${fmtM(b.p10)}x</span>`;
}

function emptyOption(text) {
  return {
    animation: false,
    graphic: [{ type: 'text', left: 'center', top: 'middle', style: { text, fill: '#9aa4ae', fontSize: 13 } }],
    xAxis: { show: false }, yAxis: { show: false }, series: [],
  };
}

function renderBandChart(d, band) {
  if (!S.bandChart) S.bandChart = echarts.init($('#bandChart'), null, { renderer: 'svg' });
  if (!band || !band.series.length) {
    S.bandChart.setOption(emptyOption('该口径不适用：公司亏损或数据缺失'), true);
    return;
  }
  const dates = band.series.map(p => p.date);
  const mult = band.series.map(p => +p.multiple.toFixed(3));
  const b = band.bands;
  const curData = Array(band.series.length).fill(null);
  curData[band.series.length - 1] = +band.current.toFixed(3);

  // 坐标范围覆盖分位带与序列极值，并取整到「好看」的刻度步长，
  // 否则 ECharts 会把 min/max 原值也画成刻度，出现 1.7x / 12.7x 这种毛边
  const seriesMax = Math.max.apply(null, mult);
  const seriesMin = Math.min.apply(null, mult);
  const rawLo = Math.min(b.p10, band.current, seriesMin);
  const rawHi = Math.max(b.p90, band.current, seriesMax);
  const pad = Math.max((rawHi - rawLo) * 0.08, Math.abs(rawHi) * 0.01, 1e-6);
  const niceStep = x => {
    const p10 = Math.pow(10, Math.floor(Math.log10(x)));
    const n = x / p10;
    const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
    return m * p10;
  };
  const step = niceStep((rawHi - rawLo + 2 * pad) / 5);
  const lo = +(Math.floor((rawLo - pad) / step) * step).toFixed(6);
  const hi = +(Math.ceil((rawHi + pad) / step) * step).toFixed(6);
  const decimals = step >= 1 ? (Number.isInteger(step) ? 0 : 1) : step >= 0.1 ? 1 : 2;

  const hideNames = new Set(['band-base', 'P10-P25', 'P25-P50', 'P50-P75', 'P75-P90']);
  const bandLayer = (name, value, color, opacity) => ({
    name, type: 'line', stack: 'band', symbol: 'none', smooth: false,
    lineStyle: { opacity: 0 }, areaStyle: { color, opacity },
    data: dates.map(() => value), z: 1, silent: true,
  });

  const option = {
    animation: false,
    grid: { left: 52, right: 26, top: 24, bottom: 34 },
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'cross' },
      backgroundColor: 'rgba(255,255,255,.97)', borderColor: '#e3e6ea', borderWidth: 1,
      textStyle: { color: '#101418', fontSize: 12 },
      formatter: params => {
        if (!params.length) return '';
        const i = params[0].dataIndex;
        let s = `<b>${dates[i]}</b><br/>`;
        params.forEach(p => {
          if (p.value == null || hideNames.has(p.seriesName)) return;
          s += `${p.marker}${p.seriesName}: <b>${fmtM(p.value)}x</b><br/>`;
        });
        s += `<span style="color:#8a94a0">当日股价 ${fmt(band.series[i].price)} HKD</span>`;
        return s;
      },
    },
    xAxis: {
      type: 'category', data: dates, boundaryGap: false,
      axisLine: { lineStyle: { color: '#cbd2d9' } },
      axisLabel: { color: '#6b7580', fontSize: 10, interval: Math.max(0, Math.floor(dates.length / 8)) },
      splitLine: { show: false },
    },
    yAxis: [
      {
        type: 'value', scale: true, name: band.label,
        min: lo, max: hi, interval: step,
        nameTextStyle: { color: '#6b7580', fontSize: 11, align: 'left' },
        axisLabel: { color: '#6b7580', fontSize: 10, formatter: v => fmt(v, decimals) + 'x' },
        splitLine: { lineStyle: { color: '#eef1f4' } },
        axisLine: { show: false }, axisTick: { show: false },
      },
    ],
    series: [
      bandLayer('band-base', b.p10, 'rgba(0,0,0,0)', 0),
      bandLayer('P10-P25', b.p25 - b.p10, '#d3e8dc', .55),
      bandLayer('P25-P50', b.p50 - b.p25, '#e3f0e9', .55),
      bandLayer('P50-P75', b.p75 - b.p50, '#f7e7e4', .5),
      bandLayer('P75-P90', b.p90 - b.p75, '#f3d9d6', .55),
      band.peerMedian != null ? { name: '同业中位', type: 'line', symbol: 'none', data: mult.map(() => band.peerMedian),
        lineStyle: { color: '#9aa4ae', width: 1, type: [4, 4] }, z: 2 } : null,
      { name: 'P50', type: 'line', symbol: 'none', smooth: true, data: mult.map(() => b.p50),
        lineStyle: { color: '#9aa4ae', width: 1.2, type: 'dashed' }, z: 2 },
      { name: band.label, type: 'line', symbol: 'none', smooth: true, data: mult,
        lineStyle: { color: '#c8322b', width: 2 }, z: 4 },
      { name: '当前', type: 'scatter', symbolSize: 11, data: curData,
        itemStyle: { color: '#c8322b', borderColor: '#fff', borderWidth: 2 }, z: 6 },
    ].filter(Boolean),
  };
  S.bandChart.setOption(option, true);
}

function renderEpsChart(eps) {
  if (!S.epsChart) S.epsChart = echarts.init($('#epsChart'), null, { renderer: 'svg' });
  if (!eps.length) {
    S.epsChart.setOption(emptyOption('无季度 EPS 一致预期（券商无覆盖），无法给出下两个季度预测'), true);
    return;
  }
  const labels = eps.map(e => e.label);
  const data = eps.map(e => ({
    value: e.eps,
    itemStyle: e.isEstimate
      ? { color: 'rgba(200,50,43,.06)', borderColor: (e.yoy == null || e.yoy >= 0) ? '#c8322b' : '#1f8a5f', borderWidth: 1.4, borderType: 'dashed' }
      : { color: e.yoy == null ? '#9aa4ae' : (e.yoy >= 0 ? '#c8322b' : '#1f8a5f') },
  }));
  const option = {
    animation: false,
    grid: { left: 46, right: 18, top: 16, bottom: 28 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      backgroundColor: 'rgba(255,255,255,.97)', borderColor: '#e3e6ea', borderWidth: 1,
      textStyle: { color: '#101418', fontSize: 12 },
      formatter: params => {
        const p = params[0], e = eps[p.dataIndex];
        if (!e) return '';
        const src = e.isEstimate ? '一致预期' : (e.src === 'actual' ? '实际披露' : '推导');
        return `<b>${e.label}${e.isEstimate ? ' E' : ''}</b><br/>EPS: ${fmt(e.eps)}<br/>同比: ${e.yoy == null ? '—' : (e.yoy > 0 ? '+' : '') + fmt(e.yoy, 1) + '%'}<br/><span style="color:#8a94a0">${src}</span>`;
      },
    },
    xAxis: { type: 'category', data: labels,
      axisLine: { lineStyle: { color: '#cbd2d9' } },
      axisLabel: { color: '#6b7580', fontSize: 10, interval: 0, rotate: labels.length > 12 ? 35 : 0 },
      axisTick: { show: false } },
    yAxis: { type: 'value', scale: true, axisLabel: { color: '#6b7580', fontSize: 10, formatter: v => fmt(v, 2) },
      splitLine: { lineStyle: { color: '#eef1f4' } }, axisLine: { show: false }, axisTick: { show: false } },
    series: [{ type: 'bar', data, barMaxWidth: 26 }],
  };
  S.epsChart.setOption(option, true);
}

/* ---------- 渲染：表格 ---------- */
function renderTable() {
  const list = constituents(S.index);
  $('#tableTitle').textContent = (S.index === 'hsi' ? '恒生指数' : '恒生科技指数') + ' · 估值一览';
  const body = $('#tableBody');
  if (!S.snapshot) { body.innerHTML = '<tr><td colspan="10" class="loading">加载中…</td></tr>'; return; }

  body.innerHTML = list.map((c, i) => {
    const st = snapStock(c.symbol);
    if (!st) return '';
    const price = priceOf(c.symbol);
    const mult = multipleOf(st, S.tableMetric, price);
    const band = bandOf(st, S.tableMetric);
    const pp = mult != null ? peerPct(S.tableMetric, mult) : { pct: null };
    return rowHtml(i + 1, c, price, LABEL[S.tableMetric], mult,
      band ? band.percentile : null, pp.pct, st.quote);
  }).join('');
  bindRows();
}

function rowHtml(i, c, price, label, mult, pct, ppct, q) {
  const pcls = pct == null ? '' : (pct <= 30 ? 'low' : pct >= 70 ? 'high' : 'mid');
  const pcls2 = ppct == null ? '' : (ppct <= 30 ? 'low' : ppct >= 70 ? 'high' : 'mid');
  let ne = null, ng = null;
  if (S.freq === 'semiannual') {
    const h = q && q.forecastH; if (h) { ne = h.eps; ng = h.yoy; }
  } else {
    const fq = q && (q.forecastQ || [])[0]; if (fq) { ne = fq.eps; ng = fq.yoy; }
  }
  const nextHtml = ne != null
    ? fmt(ne) + (ng != null ? `<span style="color:${ng >= 0 ? 'var(--long)' : 'var(--short)'}"> (${ng > 0 ? '+' : ''}${fmt(ng, 0)}%)</span>` : '')
    : '—';
  return `<tr data-symbol="${c.symbol}" class="${c.symbol === S.symbol ? 'on' : ''}">
    <td class="num">${i}</td>
    <td class="code">${c.symbol.replace('.HK', '')}</td>
    <td class="name" title="${esc(c.name)}">${esc(c.name)}</td>
    <td class="num">${fmt((c.weight || 0) * 100, 1)}%</td>
    <td class="num td-price">${fmt(price)}</td>
    <td><span class="tag ${S.tableMetric}">${label}</span></td>
    <td class="num td-mult">${fmtM(mult)}</td>
    <td class="num"><span class="pct ${pcls}">${pctStr(pct)}</span></td>
    <td class="num"><span class="pct ${pcls2}">${pctStr(ppct)}</span></td>
    <td class="num">${nextHtml}</td>
  </tr>`;
}
function bindRows() {
  $$('#tableBody tr[data-symbol]').forEach(r => r.onclick = () => selectStock(r.dataset.symbol));
}

document.addEventListener('DOMContentLoaded', init);
