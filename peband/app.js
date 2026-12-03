/* 港股估值带看板 — 前端逻辑（全实时版）
 *
 * 数据全部在浏览器里现取，页面不存任何快照：
 *   价格      ← 腾讯行情（实时）
 *   基本面    ← TradingView 扫描接口（一致预期 EPS / 营收、每股净资产、ROE、股息率）
 *   历史月线  ← 腾讯月线接口
 *
 * 倍数只有一条公式：倍数 = 当前价 ÷ 每股 NTM 基本面。
 * 所以价格一刷新，倍数、分位、估值带当前点必然同步变化，不存在两套口径打架。
 */
'use strict';

const S = {
  index: 'hsi',
  metric: 'pe',
  tableMetric: 'pe',
  symbol: '0700.HK',
  fund: {},
  quotes: {},
  hist: {},
  histErr: {},
  lastRefresh: 0,
  errors: {},
  bandChart: null,
  distChart: null,
  loading: false,
};

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const fmt = (v, d = 2) => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(d);
const fmtM = v => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(Math.abs(v) < 0.5 ? 3 : Math.abs(v) < 100 ? 2 : 1);
const pctStr = v => (v == null || !isFinite(v)) ? '—' : 'P' + Math.round(v);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const LABEL = { pe: 'Forward PE', ps: 'Forward PS', pb: 'Forward PB' };
const BASIS = {
  pe: '未来 12 个月一致预期 EPS',
  ps: '未来 12 个月每股营收（一致预期营收 ÷ 股本）',
  pb: '未来 12 个月每股净资产（留存收益滚存）',
};

const MEMBERS = () => {
  const idx = (window.UNIVERSE || { indices: {} }).indices[S.index] || { members: [] };
  return idx.members || [];
};
const ALL_CODES = () => {
  const seen = new Set();
  const out = [];
  Object.values((window.UNIVERSE || { indices: {} }).indices).forEach(ix => {
    (ix.members || []).forEach(m => { if (!seen.has(m.code)) { seen.add(m.code); out.push(m.code); } });
  });
  return out;
};
const nameOf = code => {
  for (const ix of Object.values((window.UNIVERSE || { indices: {} }).indices)) {
    const m = (ix.members || []).find(x => x.code === code);
    if (m) return m.name;
  }
  return code;
};

/* ---------- 估值模型 ---------- */
const sharesOf = f => (f && f.mcap && f.close) ? f.mcap / f.close : null;

// 分红率 = 股息率 × TTM PE（两者都来自同一时刻，量纲自洽）
function payoutOf(f) {
  if (!f || f.dy == null || !f.peT || f.peT <= 0) return 0;
  return Math.min(Math.max(f.dy / 100 * f.peT, 0), 0.9);
}

function perShare(code, metric) {
  const f = S.fund[code];
  if (!f) return null;
  if (metric === 'pe') return (f.epsF && f.epsF > 0) ? f.epsF : null;
  if (metric === 'ps') {
    const sh = sharesOf(f);
    return (f.revF && f.revF > 0 && sh) ? f.revF / sh : null;
  }
  if (!f.bvps || f.bvps <= 0) return null;
  const g = Math.max(-0.3, Math.min(0.4, (f.roe || 0) / 100 * (1 - payoutOf(f))));
  return f.bvps * (1 + g);
}

function priceOf(code) {
  const q = S.quotes[code];
  if (q && isFinite(q.price)) return q.price;
  const f = S.fund[code];
  return f && f.close ? f.close : null;
}

const MAX_MULT = 300;   // 超过 300x 视为无意义（一致预期 EPS 接近 0），显示 —
function multipleOf(code, metric) {
  const ps = perShare(code, metric), p = priceOf(code);
  if (!ps || !p) return null;
  const m = p / ps;
  return m > MAX_MULT ? null : m;
}

function ttmMultipleOf(code, metric) {
  const f = S.fund[code], p = priceOf(code);
  if (!f || !p) return null;
  if (metric === 'pe') return (f.epsT && f.epsT > 0) ? p / f.epsT : null;
  if (metric === 'ps') {
    const sh = sharesOf(f);
    return (f.revT && f.revT > 0 && sh) ? p / (f.revT / sh) : null;
  }
  return (f.bvps && f.bvps > 0) ? p / f.bvps : null;
}

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const idx = (sorted.length - 1) * q;
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function bandOf(code, metric) {
  const ps = perShare(code, metric), hist = S.hist[code], p = priceOf(code);
  if (!ps || !hist || !hist.length || !p) return null;
  const cur = p / ps;
  if (cur > MAX_MULT) return null;
  const vals = hist.map(x => x.price / ps).sort((a, b) => a - b);
  const cnt = vals.filter(v => v <= cur).length;
  return {
    metric, label: LABEL[metric], basis: BASIS[metric],
    current: cur,
    percentile: Math.round(cnt / vals.length * 100),
    bands: {
      p10: quantile(vals, .10), p25: quantile(vals, .25), p50: quantile(vals, .50),
      p75: quantile(vals, .75), p90: quantile(vals, .90),
    },
    series: hist.map(x => ({ date: x.date, price: x.price, multiple: x.price / ps })),
    dateRange: { start: hist[0].date, end: hist[hist.length - 1].date },
    n: hist.length,
  };
}

function peerStats(metric) {
  const vals = ALL_CODES().map(c => multipleOf(c, metric)).filter(v => v && v > 0).sort((a, b) => a - b);
  if (!vals.length) return null;
  return { vals, median: quantile(vals, .5), p25: quantile(vals, .25), p75: quantile(vals, .75), n: vals.length };
}

function peerPct(metric, cur) {
  const p = peerStats(metric);
  if (!p || cur == null) return { pct: null, median: null, n: null };
  return { pct: Math.round(p.vals.filter(v => v <= cur).length / p.vals.length * 100), median: p.median, n: p.n };
}

/* ---------- 初始化 ---------- */
async function init() {
  bindUI();
  const qs = new URLSearchParams(location.search);
  if (qs.get('index') && (window.UNIVERSE.indices[qs.get('index')])) S.index = qs.get('index');
  if (qs.get('metric')) { S.metric = qs.get('metric'); S.tableMetric = qs.get('metric'); }
  if (qs.get('symbol')) {
    let sy = qs.get('symbol').toUpperCase();
    if (!/\.HK$/.test(sy)) sy = sy.padStart(4, '0') + '.HK';
    S.symbol = sy;
  }
  syncTabs();
  if (qs.get('view') === 'about') {
    $$('#topnav button').forEach(x => x.classList.toggle('on', x.dataset.view === 'about'));
    $('#view-board').classList.remove('on');
    $('#view-about').classList.add('on');
  }

  renderChips();
  renderTable();
  renderDetail();

  await refreshAll(true);
  startAutoRefresh();
}

async function refreshAll(force) {
  if (S.loading) return;
  S.loading = true;
  setStatus('loading');
  const codes = ALL_CODES();
  const jobs = [
    Live.quotes(codes, force).then(d => { S.quotes = d; S.errors.tx = null; })
      .catch(e => { S.errors.tx = e.message || String(e); }),
    Live.fundamentals(codes, force).then(d => { S.fund = d; S.errors.tv = null; })
      .catch(e => { S.errors.tv = e.message || String(e); }),
  ];
  await Promise.all(jobs);
  S.lastRefresh = Date.now();
  S.loading = false;

  renderChips();
  renderTable();
  renderDetail();
  setStatus(S.errors.tx || S.errors.tv ? 'error' : 'ok');
  prefetchHistories();
}

function startAutoRefresh() {
  // 行情每 60 秒拉一次；页面不可见时跳过，回来立即补一次
  setInterval(() => {
    if (document.hidden) return;
    Live.quotes(ALL_CODES(), true).then(d => {
      S.quotes = d;
      renderTable();
      renderDetail();
      setStatus('ok');
    }).catch(() => setStatus('error'));
  }, 60000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - S.lastRefresh > 60000) refreshAll(true);
  });
}

/* ---------- 历史月线：按需并发预取 ---------- */
const histQueue = [];
let histActive = 0;
function prefetchHistories() {
  ALL_CODES().forEach(c => { if (!S.hist[c] && !S.histErr[c] && !histQueue.includes(c)) histQueue.push(c); });
  pumpHist();
}
function pumpHist() {
  while (histActive < 5 && histQueue.length) {
    const code = histQueue.shift();
    histActive++;
    Live.history(code).then(h => { S.hist[code] = h; })
      .catch(() => { S.histErr[code] = 1; })
      .finally(() => { histActive--; scheduleRender(); pumpHist(); });
  }
}
let renderTimer = null;
function scheduleRender() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(() => {
    renderTable();
    if (!S.hist[S.symbol] && S.histErr[S.symbol]) { /* 该股无月线，详情会显示提示 */ }
    renderDetail();
  }, 260);
}

/* ---------- 状态条 ---------- */
function setStatus(kind) {
  const el = $('#liveTag');
  if (!el) return;
  const t = S.quotes[S.symbol] && S.quotes[S.symbol].time;
  const clock = t ? t.slice(11, 16) : (S.lastRefresh ? new Date(S.lastRefresh).toTimeString().slice(0, 5) : '—');
  const asof = $('#asof');
  if (asof) asof.textContent = t ? t.slice(0, 10) : '—';
  if (kind === 'loading') { el.textContent = '拉取中…'; el.className = 'src live'; return; }
  if (kind === 'error') {
    const bad = [S.errors.tv && '基本面源', S.errors.tx && '行情源'].filter(Boolean).join('、');
    el.textContent = bad + ' 不可用';
    el.className = 'src err';
    el.title = (S.errors.tv || '') + ' ' + (S.errors.tx || '');
    return;
  }
  el.textContent = '实时 ' + clock;
  el.className = 'src live';
  el.title = '行情：腾讯　基本面：TradingView';
}

/* ---------- 事件 ---------- */
function bindUI() {
  $$('#topnav button').forEach(b => b.onclick = () => {
    $$('#topnav button').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    const v = b.dataset.view;
    $('#view-board').classList.toggle('on', v === 'board');
    $('#view-about').classList.toggle('on', v === 'about');
    if (v === 'board') setTimeout(resize, 30);
  });

  $$('#indexTabs button').forEach(b => b.onclick = () => {
    S.index = b.dataset.index;
    syncTabs();
    renderChips();
    renderTable();
    const list = MEMBERS();
    if (list.length) selectStock(list[0].code, true);
  });

  $$('#metricTabs button').forEach(b => b.onclick = () => {
    S.metric = b.dataset.metric;
    S.tableMetric = S.metric;
    syncTabs();
    renderTable();
    renderDetail();
  });

  $$('#tableMetricTabs button').forEach(b => b.onclick = () => {
    S.tableMetric = b.dataset.metric;
    syncTabs();
    renderTable();
  });

  const go = () => {
    const raw = $('#codeInput').value.trim().toUpperCase().replace(/\s/g, '');
    if (!raw) return;
    let sym = raw.replace(/\.HK$/, '');
    if (/^\d{1,4}$/.test(sym)) sym = sym.padStart(4, '0');
    selectStock(sym + '.HK');
  };
  $('#codeBtn').onclick = go;
  $('#codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  $('#codeInput').addEventListener('focus', e => e.target.select());
  const rb = $('#refreshBtn');
  if (rb) rb.onclick = () => refreshAll(true);

  window.addEventListener('resize', resize);
}

function syncTabs() {
  const set = (sel, attr, val) => $$(sel + ' button').forEach(b => b.classList.toggle('on', b.dataset[attr] === val));
  set('#indexTabs', 'index', S.index);
  set('#metricTabs', 'metric', S.metric);
  set('#tableMetricTabs', 'metric', S.tableMetric);
}

function resize() {
  if (S.bandChart) S.bandChart.resize();
  if (S.distChart) S.distChart.resize();
}

function selectStock(code, silent) {
  if (!ALL_CODES().includes(code)) {
    toast('样本内没有 ' + code.replace('.HK', '') + '（当前为 72 只核心样本）');
    return;
  }
  S.symbol = code;
  $('#codeInput').value = code.replace('.HK', '');
  $$('#chips .chip').forEach(c => c.classList.toggle('on', c.dataset.symbol === code));
  $$('#tableBody tr').forEach(r => r.classList.toggle('on', r.dataset.symbol === code));
  if (!S.hist[code] && !S.histErr[code]) {
    Live.history(code).then(h => { S.hist[code] = h; renderDetail(); })
      .catch(() => { S.histErr[code] = 1; renderDetail(); });
  }
  renderDetail();
  if (window.innerWidth < 900 && !silent) $('#detailCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function toast(msg) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('on'), 2600);
}

/* ---------- 渲染：chips ---------- */
function renderChips() {
  $('#chips').innerHTML = MEMBERS().map(c => {
    const m = multipleOf(c.code, S.metric);
    return `<button class="chip ${c.code === S.symbol ? 'on' : ''}" data-symbol="${c.code}">
      <b>${c.code.replace('.HK', '')}</b>${esc(c.name)}${m ? `<i>${fmtM(m)}x</i>` : ''}
    </button>`;
  }).join('');
  $$('#chips .chip').forEach(ch => ch.onclick = () => selectStock(ch.dataset.symbol));
}

function whyNot(code, metric) {
  const f = S.fund[code];
  if (multipleOf(code, metric)) return '';
  if (metric === 'pe') {
    if (!f || f.epsF == null) return '（无一致预期 EPS）';
    if (f.epsF <= 0) return '（一致预期为亏损，PE 不适用）';
    return '（一致预期 EPS 接近 0，倍数无意义）';
  }
  if (metric === 'ps') return '（无一致预期营收）';
  return '（每股净资产缺失或为负）';
}

/* ---------- 渲染：详情 ---------- */
function renderDetail() {
  const code = S.symbol;
  const f = S.fund[code];
  const price = priceOf(code);
  const band = bandOf(code, S.metric);
  const label = LABEL[S.metric];

  const note = whyNot(code, S.metric);

  $('#stockName').textContent = nameOf(code);
  $('#stockSub').textContent = `${code} · ${BASIS[S.metric]}${note}`;
  $('#metricBadge').textContent = label;
  $('#metricBadge').className = 'badge ' + S.metric;

  $('#kpiPrice').textContent = fmt(price);
  $('#kpiCur').textContent = 'HKD';
  $('#kpiMetricLabel').textContent = label;
  $('#kpiMultiple').textContent = band ? fmtM(band.current) : (multipleOf(code, S.metric) ? fmtM(multipleOf(code, S.metric)) : '—');

  const pp = band ? peerPct(S.metric, band.current) : { pct: null, median: null };
  const curMult = multipleOf(code, S.metric);
  $('#kpiPct').textContent = band ? pctStr(band.percentile)
    : (curMult == null || S.histErr[code] ? '—' : '…');
  $('#kpiPeerPct').textContent = pp.pct != null ? pctStr(pp.pct) : '—';
  $('#kpiTtm').textContent = fmtM(ttmMultipleOf(code, S.metric)) + (ttmMultipleOf(code, S.metric) ? 'x' : '');

  const pctEl = $('#kpiPct');
  pctEl.style.color = band && band.percentile != null
    ? (band.percentile <= 30 ? 'var(--short)' : band.percentile >= 70 ? 'var(--long)' : 'var(--ink)')
    : 'var(--ink)';

  const dr = (band && band.dateRange) || { start: '', end: '' };
  $('#bandTitle').textContent = `${label} 估值带` + (dr.start ? `（${dr.start} ~ ${dr.end}）` : '');

  $('#distTitle').textContent = `同业分布 · ${label}（${S.index === 'hsi' ? '恒生指数' : '恒生科技指数'} ${MEMBERS().length} 只）`;

  renderBandLegend(band);
  renderBandChart(band);
  renderDistChart(band ? band.current : multipleOf(code, S.metric));
}

function renderBandLegend(band) {
  const box = $('#bandLegend');
  if (!band) {
    const why = whyNot(S.symbol, S.metric);
    box.innerHTML = `<span>${why ? '该口径不适用' + why : (S.histErr[S.symbol] ? '该股无月线数据' : '历史价格加载中…')}</span>`;
    return;
  }
  const b = band.bands;
  box.innerHTML = `
    <span><i style="background:#c8322b"></i>当前 ${fmtM(band.current)} · 5年${pctStr(band.percentile)}</span>
    <span>P90 ${fmtM(b.p90)}x</span><span>P75 ${fmtM(b.p75)}x</span>
    <span>P50 ${fmtM(b.p50)}x</span><span>P25 ${fmtM(b.p25)}x</span><span>P10 ${fmtM(b.p10)}x</span>
    <span style="color:#9aa4ae">${band.n} 个月</span>`;
}

function emptyOption(text) {
  return {
    animation: false,
    graphic: [{ type: 'text', left: 'center', top: 'middle', style: { text, fill: '#9aa4ae', fontSize: 13 } }],
    xAxis: { show: false }, yAxis: { show: false }, series: [],
  };
}

function renderBandChart(band) {
  if (!S.bandChart) S.bandChart = echarts.init($('#bandChart'), null, { renderer: 'svg' });
  if (!band || !band.series.length) {
    const msg = !multipleOf(S.symbol, S.metric)
      ? '该口径不适用：' + whyNot(S.symbol, S.metric).replace(/[（）]/g, '')
      : (S.histErr[S.symbol] ? '该股无月线数据，无法计算估值带' : '历史价格加载中…');
    S.bandChart.setOption(emptyOption(msg), true);
    return;
  }
  const dates = band.series.map(p => p.date);
  const mult = band.series.map(p => +p.multiple.toFixed(3));
  const b = band.bands;
  const curData = Array(band.series.length).fill(null);
  curData[band.series.length - 1] = +band.current.toFixed(3);

  // 坐标范围覆盖分位带与序列极值，并取整到「好看」的刻度步长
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

  S.bandChart.setOption({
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
        s += `<span style="color:#8a94a0">当月收盘 ${fmt(band.series[i].price)} HKD</span>`;
        return s;
      },
    },
    xAxis: {
      type: 'category', data: dates, boundaryGap: false,
      axisLine: { lineStyle: { color: '#cbd2d9' } },
      axisLabel: { color: '#6b7580', fontSize: 10, interval: Math.max(0, Math.floor(dates.length / 8)) },
      splitLine: { show: false },
    },
    yAxis: [{
      type: 'value', scale: true, name: band.label,
      min: lo, max: hi, interval: step,
      nameTextStyle: { color: '#6b7580', fontSize: 11, align: 'left' },
      axisLabel: { color: '#6b7580', fontSize: 10, formatter: v => fmt(v, decimals) + 'x' },
      splitLine: { lineStyle: { color: '#eef1f4' } },
      axisLine: { show: false }, axisTick: { show: false },
    }],
    series: [
      bandLayer('band-base', b.p10, 'rgba(0,0,0,0)', 0),
      bandLayer('P10-P25', b.p25 - b.p10, '#d3e8dc', .55),
      bandLayer('P25-P50', b.p50 - b.p25, '#e3f0e9', .55),
      bandLayer('P50-P75', b.p75 - b.p50, '#f7e7e4', .5),
      bandLayer('P75-P90', b.p90 - b.p75, '#f3d9d6', .55),
      { name: 'P50', type: 'line', symbol: 'none', smooth: true, data: mult.map(() => b.p50),
        lineStyle: { color: '#9aa4ae', width: 1.2, type: 'dashed' }, z: 2 },
      { name: band.label, type: 'line', symbol: 'none', smooth: true, data: mult,
        lineStyle: { color: '#c8322b', width: 2 }, z: 4 },
      { name: '当前', type: 'scatter', symbolSize: 11, data: curData,
        itemStyle: { color: '#c8322b', borderColor: '#fff', borderWidth: 2 }, z: 6 },
    ],
  }, true);
}

/* ---------- 渲染：同业分布（横截面直方图） ---------- */
function renderDistChart(cur) {
  if (!S.distChart) S.distChart = echarts.init($('#distChart'), null, { renderer: 'svg' });
  const vals = MEMBERS().map(m => multipleOf(m.code, S.tableMetric)).filter(v => v && v > 0).sort((a, b) => a - b);
  if (vals.length < 5) {
    S.distChart.setOption(emptyOption('样本不足，无法给出分布'), true);
    return;
  }
  const lo = vals[0], hi = vals[vals.length - 1];
  const nBin = Math.min(14, Math.max(6, Math.round(Math.sqrt(vals.length) * 2)));
  const w = (hi - lo) / nBin || 1;
  const bins = Array.from({ length: nBin }, (_, i) => ({ lo: lo + i * w, hi: lo + (i + 1) * w, n: 0 }));
  vals.forEach(v => { bins[Math.min(nBin - 1, Math.floor((v - lo) / w))].n++; });

  const labels = bins.map(b => fmtM((b.lo + b.hi) / 2));
  const counts = bins.map(b => b.n);
  const binOf = x => Math.min(nBin - 1, Math.max(0, Math.floor((x - lo) / w)));
  const curBin = (cur != null && cur >= lo && cur <= hi) ? binOf(cur) : -1;
  const med = quantile(vals, .5);

  const marks = [
    { xAxis: binOf(med), lineStyle: { color: '#9aa4ae', type: 'dashed', width: 1 }, label: { show: false } },
  ];
  if (curBin >= 0) {
    marks.push({ xAxis: curBin, lineStyle: { color: '#c8322b', width: 1.4 }, label: { show: false } });
  }
  const lg = $('#distLegend');
  if (lg) {
    lg.innerHTML = `<span><i style="background:#c8322b"></i>当前 ${fmtM(cur)}x</span>
      <span><i style="background:#9aa4ae"></i>中位 ${fmtM(med)}x</span>
      <span>区间 ${fmtM(lo)}x ~ ${fmtM(hi)}x · ${vals.length} 只</span>`;
  }

  S.distChart.setOption({
    animation: false,
    grid: { left: 40, right: 20, top: 34, bottom: 40 },
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' },
      backgroundColor: 'rgba(255,255,255,.97)', borderColor: '#e3e6ea', borderWidth: 1,
      textStyle: { color: '#101418', fontSize: 12 },
      formatter: p => {
        const i = p[0].dataIndex, b = bins[i];
        return `<b>${fmtM(b.lo)}x ~ ${fmtM(b.hi)}x</b><br/>${b.n} 只`;
      },
    },
    xAxis: {
      type: 'category', data: labels,
      axisLine: { lineStyle: { color: '#cbd2d9' } },
      axisLabel: { color: '#6b7580', fontSize: 10, interval: Math.max(0, Math.floor(nBin / 8)), formatter: v => v + 'x' },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value', minInterval: 1,
      axisLabel: { color: '#6b7580', fontSize: 10 },
      splitLine: { lineStyle: { color: '#eef1f4' } },
      axisLine: { show: false }, axisTick: { show: false },
    },
    series: [{
      type: 'bar',
      data: counts.map((n, i) => ({
        value: n,
        itemStyle: { color: i === curBin ? '#c8322b' : '#c9d3dd', borderRadius: [3, 3, 0, 0] },
      })),
      barMaxWidth: 34,
      markLine: { symbol: 'none', silent: true, data: marks },
    }],
  }, true);
}

/* ---------- 渲染：表格 ---------- */
function renderTable() {
  const list = MEMBERS();
  $('#tableTitle').textContent = (S.index === 'hsi' ? '恒生指数' : '恒生科技指数') + ' · 估值一览';
  const body = $('#tableBody');
  if (!Object.keys(S.fund).length) {
    body.innerHTML = `<tr><td colspan="10" class="loading">${S.errors.tv ? '基本面源不可用：' + esc(S.errors.tv) : '拉取实时数据…'}</td></tr>`;
    return;
  }
  body.innerHTML = list.map((c, i) => {
    const price = priceOf(c.code);
    const mult = multipleOf(c.code, S.tableMetric);
    const band = bandOf(c.code, S.tableMetric);
    const pp = mult != null ? peerPct(S.tableMetric, mult) : { pct: null };
    const epsF = (S.fund[c.code] || {}).epsF;
    return rowHtml(i + 1, c, price, LABEL[S.tableMetric], mult,
      band ? band.percentile : null, pp.pct, epsF, !S.hist[c.code] && !S.histErr[c.code]);
  }).join('');
  bindRows();
}

function rowHtml(i, c, price, label, mult, pct, ppct, epsF, histPending) {
  const pcls = pct == null ? '' : (pct <= 30 ? 'low' : pct >= 70 ? 'high' : 'mid');
  const pcls2 = ppct == null ? '' : (ppct <= 30 ? 'low' : ppct >= 70 ? 'high' : 'mid');
  return `<tr data-symbol="${c.code}" class="${c.code === S.symbol ? 'on' : ''}">
    <td class="num">${i}</td>
    <td class="code">${c.code.replace('.HK', '')}</td>
    <td class="name" title="${esc(c.name)}">${esc(c.name)}</td>
    <td class="num">${fmt(c.weight, 1)}%</td>
    <td class="num td-price">${fmt(price)}</td>
    <td><span class="tag ${S.tableMetric}">${label}</span></td>
    <td class="num td-mult">${fmtM(mult)}</td>
    <td class="num"><span class="pct ${pcls}">${mult == null ? '—' : (pct == null ? (histPending ? '…' : '—') : pctStr(pct))}</span></td>
    <td class="num"><span class="pct ${pcls2}">${pctStr(ppct)}</span></td>
    <td class="num">${fmt(epsF)}</td>
  </tr>`;
}
function bindRows() {
  $$('#tableBody tr[data-symbol]').forEach(r => r.onclick = () => selectStock(r.dataset.symbol));
}

document.addEventListener('DOMContentLoaded', init);
