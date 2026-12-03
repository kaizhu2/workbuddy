/* 港股估值带看板 — 前端逻辑 */
'use strict';

const S = {
  index: 'hsi',
  metric: 'pe',
  freq: 'quarterly',
  tableMetric: 'pe',
  symbol: '0700.HK',
  snapshot: null,
  bandChart: null,
  epsChart: null,
  loading: false,
};
// 静态部署（GitHub Pages 等）无后端，直接使用内置快照，避免无谓的 404 请求
const STATIC = /github\.io$/i.test(location.hostname) || location.protocol === 'file:';

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const fmt = (v, d = 2) => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(d);
const pctStr = v => (v == null || !isFinite(v)) ? '—' : 'P' + Math.round(v);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- 初始化 ---------- */
async function init() {
  bindUI();
  try {
    const r = await fetch('data/snapshot.json');
    S.snapshot = await r.json();
    $('#asof').textContent = S.snapshot.asOf || '—';
  } catch (e) {
    console.warn('snapshot load fail', e);
  }
  renderChips();
  renderTable();
  await loadStock(S.symbol);
}

/* ---------- 事件绑定 ---------- */
function bindUI() {
  // 顶部导航
  $$('#topnav button').forEach(b => b.onclick = () => {
    $$('#topnav button').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    const v = b.dataset.view;
    $('#view-board').classList.toggle('on', v === 'board');
    $('#view-about').classList.toggle('on', v === 'about');
    if (v === 'board') setTimeout(() => resize(), 30);
  });

  // 指数切换
  $$('#indexTabs button').forEach(b => b.onclick = () => {
    $$('#indexTabs button').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    S.index = b.dataset.index;
    renderChips();
    renderTable();
    // 选中该指数第一只
    const list = constituents(S.index);
    if (list.length) selectStock(list[0].symbol);
  });

  // 估值口径
  $$('#metricTabs button').forEach(b => b.onclick = () => {
    $$('#metricTabs button').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    S.metric = b.dataset.metric;
    loadStock(S.symbol);
  });

  // EPS 频率
  $$('#freqTabs button').forEach(b => b.onclick = () => {
    $$('#freqTabs button').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    S.freq = b.dataset.freq;
    loadStock(S.symbol);
  });

  // 表格口径
  $$('#tableMetricTabs button').forEach(b => b.onclick = () => {
    $$('#tableMetricTabs button').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    S.tableMetric = b.dataset.metric;
    renderTable();
  });

  // 代码查询
  const go = () => {
    const raw = $('#codeInput').value.trim().toUpperCase().replace(/\s/g, '');
    if (!raw) return;
    let sym = raw;
    if (!/\.HK$/.test(sym)) sym = sym + '.HK';
    selectStock(sym);
  };
  $('#codeBtn').onclick = go;
  $('#codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });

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
  return (S.snapshot && S.snapshot.stocks || []).find(s => s.symbol === symbol) || null;
}

function selectStock(symbol) {
  S.symbol = symbol;
  $('#codeInput').value = symbol.replace(/\.HK$/, '');
  $$('#chips .chip').forEach(c => c.classList.toggle('on', c.dataset.symbol === symbol));
  $$('#tableBody tr').forEach(r => r.classList.toggle('on', r.dataset.symbol === symbol));
  loadStock(symbol);
}

function dataFromSnapshot(symbol) {
  const snap = snapStock(symbol);
  if (!snap) return null;
  const bandSrc = snap.bands[S.metric];
  const band = bandSrc ? Object.assign({}, bandSrc, {
    metric: S.metric,
    label: S.metric === 'pe' ? 'Forward PE' : S.metric === 'ps' ? 'PS' : 'PB',
    reason: S.metric === 'pe' ? '盈利为正，使用未来 12 个月预测 PE' : S.metric === 'ps' ? '未来 12 个月预测市销率' : '未来 12 个月预测市净率',
    dateRange: { start: snap.series[0].date, end: snap.series[snap.series.length - 1].date },
    series: snap.series.map(p => ({ date: p.date, price: p.price, multiple: +((p.price / snap.quote.price) * bandSrc.current).toFixed(4) })),
  }) : null;
  return {
    symbol, name: snap.name, currency: 'HKD', price: snap.quote.price,
    quote: snap.quote, band, eps: buildEpsLocal(snap.quote, S.freq), _snapshot: true,
  };
}

async function loadStock(symbol) {
  if (S.loading) return;
  S.loading = true;
  setLoading(true);
  let data = null;
  if (!STATIC) {
    try {
      const r = await fetch(`/api/stock?symbol=${encodeURIComponent(symbol)}&metric=${S.metric}&freq=${S.freq}`);
      if (!r.ok) throw new Error('api ' + r.status);
      data = await r.json();
      if (data.error) throw new Error(data.error);
    } catch (e) { /* 回退到快照 */ }
  }
  if (!data) data = dataFromSnapshot(symbol);
  if (!data) {
    showError('无法加载 ' + symbol + ' 的数据');
    S.loading = false; setLoading(false);
    return;
  }
  S.current = data;
  renderDetail(data);
  $('#datasource').textContent = data._snapshot ? '离线快照' : 'Yahoo Finance';
  $('#datasource').classList.toggle('snap', !!data._snapshot);
  S.loading = false;
  setLoading(false);
}

function setLoading(on) {
  $('#kpiPrice').textContent = on ? '…' : $('#kpiPrice').textContent;
}

function buildEpsLocal(quote, freq) {
  const q = quote.epsQuarterly || [];
  let arr = [];
  if (freq === 'semiannual') {
    for (let i = 0; i + 1 < q.length; i += 2) {
      const a = q[i], b = q[i + 1];
      const sum = (a.eps || 0) + (b.eps || 0);
      arr.push({ date: b.date, label: (b.date || '').slice(0, 4) + 'H' + (Math.floor((+(b.date || '').slice(5, 7) - 1) / 6) + 1), eps: +sum.toFixed(4), isEstimate: false });
    }
  } else {
    arr = q.map(x => ({ date: x.date, label: (x.date || '').replace(/-\d\d$/, '') + 'Q' + (Math.floor((+(x.date || '').slice(5, 7) - 1) / 3) + 1), eps: x.eps, isEstimate: false }));
  }
  arr = arr.map((x, i) => {
    const prev = arr[i - (freq === 'semiannual' ? 2 : 4)];
    const yoy = prev && prev.eps ? +(((x.eps - prev.eps) / Math.abs(prev.eps)) * 100).toFixed(1) : null;
    return Object.assign({}, x, { yoy });
  });
  const nq = quote.nextQuarter;
  if (nq && nq.epsAvg != null) arr.push({ date: nq.date || '', label: 'NTM', eps: nq.epsAvg, yoy: nq.growth, isEstimate: true });
  return arr;
}

/* ---------- 渲染：成分股 chips ---------- */
function renderChips() {
  const list = constituents(S.index);
  const box = $('#chips');
  box.innerHTML = list.map(c => `<button class="chip ${c.symbol === S.symbol ? 'on' : ''}" data-symbol="${c.symbol}"><b>${c.symbol.replace('.HK', '')}</b>${esc(c.name)}</button>`).join('');
  $$('#chips .chip').forEach(ch => ch.onclick = () => selectStock(ch.dataset.symbol));
}

/* ---------- 渲染：个股详情 ---------- */
function renderDetail(d) {
  const q = d.quote || {};
  const band = d.band;
  const label = band ? band.label : (S.metric === 'pe' ? 'Forward PE' : S.metric === 'ps' ? 'PS' : 'PB');

  $('#stockName').textContent = d.name || d.symbol;
  $('#stockSub').textContent = `${d.symbol} · ${band ? band.reason || '' : ''}`;
  $('#metricBadge').textContent = label;
  $('#metricBadge').className = 'badge ' + S.metric;

  $('#kpiPrice').textContent = fmt(d.price != null ? d.price : q.price);
  $('#kpiCur').textContent = d.currency || 'HKD';
  $('#kpiMetricLabel').textContent = label;
  $('#kpiMultiple').textContent = band ? fmt(band.current) : fmt(S.metric === 'pe' ? q.forwardPE : S.metric === 'ps' ? q.ps : q.pb);
  $('#kpiPct').textContent = band ? pctStr(band.percentile) : '—';
  const nq = q.nextQuarter;
  $('#kpiNextLabel').textContent = S.freq === 'semiannual' ? '半年 EPS' : '下季 EPS';
  $('#kpiNextEps').textContent = nq && nq.epsAvg != null ? fmt(nq.epsAvg) + (nq.growth != null ? ` (${nq.growth > 0 ? '+' : ''}${fmt(nq.growth, 0)}%)` : '') : '—';

  // 分位着色
  const pctEl = $('#kpiPct');
  pctEl.style.color = band && band.percentile != null ? (band.percentile <= 30 ? 'var(--short)' : band.percentile >= 70 ? 'var(--long)' : 'var(--ink)') : 'var(--ink)';

  const dr = (band && band.dateRange) || { start: (band && band.series && band.series[0] && band.series[0].date) || '', end: (band && band.series && band.series.length && band.series[band.series.length - 1].date) || '' };
  $('#bandTitle').textContent = `${label} 估值带 · 股价（${dr.start} ~ ${dr.end}）`;
  $('#epsTitle').textContent = (S.freq === 'semiannual' ? '半年度' : '季度') + ' EPS 同比增速（%）';

  renderBandLegend(band);
  renderBandChart(d, band);
  renderEpsChart(d.eps || []);
}

function renderBandLegend(band) {
  const box = $('#bandLegend');
  if (!band) { box.innerHTML = ''; return; }
  const b = band.bands;
  box.innerHTML = `
    <span><i style="background:#c8322b"></i>当前 ${fmt(band.current)} · ${pctStr(band.percentile)}</span>
    <span>P90 ${fmt(b.p90)}x</span><span>P75 ${fmt(b.p75)}x</span>
    <span>P50 ${fmt(b.p50)}x</span><span>P25 ${fmt(b.p25)}x</span><span>P10 ${fmt(b.p10)}x</span>`;
}

function renderBandChart(d, band) {
  if (!S.bandChart) S.bandChart = echarts.init($('#bandChart'), null, { renderer: 'svg' });
  const series = (band && band.series) || [];
  const dates = series.map(p => p.date);
  const mult = series.map(p => p.multiple);
  const price = series.map(p => p.price);
  const b = band ? band.bands : { p10: 0, p25: 0, p50: 0, p75: 0, p90: 0 };
  const cur = band ? band.current : null;

  // 当前点
  const curIdx = series.length - 1;
  const curData = Array(series.length).fill(null);
  if (curIdx >= 0) curData[curIdx] = cur;

  // 分位带为固定水平区间：用堆叠面积从 P10 逐级铺到 P90
  const hideNames = new Set(['band-base', 'P10-P25', 'P25-P50', 'P50-P75', 'P75-P90']);
  const bandLayer = (name, value, color, opacity) => ({
    name, type: 'line', stack: 'band', symbol: 'none', smooth: false,
    lineStyle: { opacity: 0 }, areaStyle: { color, opacity },
    data: dates.map(() => value), z: 1, silent: true,
  });

  const option = {
    animation: false,
    grid: { left: 52, right: 58, top: 24, bottom: 34 },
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
          const v = p.seriesName.includes('股价') ? fmt(p.value) : fmt(p.value) + 'x';
          s += `${p.marker}${p.seriesName}: <b>${v}</b><br/>`;
        });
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
        type: 'value', scale: true, name: band ? band.label : '',
        min: b.p10 ? +(b.p10 * 0.55).toFixed(2) : undefined,
        nameTextStyle: { color: '#6b7580', fontSize: 11, align: 'left' },
        axisLabel: { color: '#6b7580', fontSize: 10, formatter: v => fmt(v, 1) + 'x' },
        splitLine: { lineStyle: { color: '#eef1f4' } },
        axisLine: { show: false }, axisTick: { show: false },
      },
      {
        type: 'value', scale: true, name: '股价', position: 'right',
        nameTextStyle: { color: '#6b7580', fontSize: 11, align: 'right' },
        axisLabel: { color: '#6b7580', fontSize: 10, formatter: v => fmt(v, 0) },
        splitLine: { show: false }, axisLine: { show: false }, axisTick: { show: false },
      },
    ],
    series: [
      bandLayer('band-base', b.p10, 'rgba(0,0,0,0)', 0),
      bandLayer('P10-P25', b.p25 - b.p10, '#d3e8dc', .55),
      bandLayer('P25-P50', b.p50 - b.p25, '#e3f0e9', .55),
      bandLayer('P50-P75', b.p75 - b.p50, '#f7e7e4', .5),
      bandLayer('P75-P90', b.p90 - b.p75, '#f3d9d6', .55),
      { name: 'P50', type: 'line', symbol: 'none', smooth: true, data: mult.map(() => b.p50),
        lineStyle: { color: '#9aa4ae', width: 1.2, type: 'dashed' }, z: 2 },
      { name: '估值倍数', type: 'line', symbol: 'none', smooth: true, data: mult,
        lineStyle: { color: '#c8322b', width: 2 }, z: 4 },
      { name: '当前', type: 'scatter', symbolSize: 11, data: curData,
        itemStyle: { color: '#c8322b', borderColor: '#fff', borderWidth: 2 }, z: 6 },
      { name: '股价', type: 'line', yAxisIndex: 1, symbol: 'none', smooth: true, data: price,
        lineStyle: { color: '#2b5f8a', width: 1.6, opacity: .8 }, z: 3 },
    ],
  };
  S.bandChart.setOption(option, true);
}

function renderEpsChart(eps) {
  if (!S.epsChart) S.epsChart = echarts.init($('#epsChart'), null, { renderer: 'svg' });
  const labels = eps.map(e => e.label);
  const vals = eps.map(e => e.yoy);
  const data = eps.map((e, i) => ({
    value: e.yoy,
    itemStyle: e.isEstimate
      ? { color: 'rgba(200,50,43,.08)', borderColor: e.yoy >= 0 ? '#c8322b' : '#1f8a5f', borderWidth: 1.4, borderType: 'dashed' }
      : { color: e.yoy >= 0 ? '#c8322b' : '#1f8a5f' },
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
        return `<b>${e.label}</b><br/>EPS: ${fmt(e.eps)}<br/>同比: ${e.yoy == null ? '—' : (e.yoy > 0 ? '+' : '') + fmt(e.yoy, 1) + '%'}${e.isEstimate ? '（一致预期）' : ''}`;
      },
    },
    xAxis: { type: 'category', data: labels,
      axisLine: { lineStyle: { color: '#cbd2d9' } },
      axisLabel: { color: '#6b7580', fontSize: 10, interval: 0, rotate: labels.length > 12 ? 35 : 0 },
      axisTick: { show: false } },
    yAxis: { type: 'value', axisLabel: { color: '#6b7580', fontSize: 10, formatter: v => fmt(v, 0) + '%' },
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
  body.innerHTML = '<tr><td colspan="9" class="loading">加载中…</td></tr>';

  // 优先从快照即时渲染（含分位），再异步用后端刷新
  if (S.snapshot) {
    body.innerHTML = list.map((c, i) => {
      const s = snapStock(c.symbol);
      const q = s ? s.quote : {};
      const band = s ? s.bands[S.tableMetric] : null;
      const label = S.tableMetric === 'pe' ? 'Forward PE' : S.tableMetric === 'ps' ? 'PS' : 'PB';
      const mult = band ? band.current : (S.tableMetric === 'pe' ? q.forwardPE : S.tableMetric === 'ps' ? q.ps : q.pb);
      return rowHtml(i + 1, c, q.price, label, mult, band ? band.percentile : null, q.nextQuarter);
    }).join('');
    bindRows();
  }
  refreshTableFromApi(list);
}

async function refreshTableFromApi(list) {
  if (STATIC) return; // 静态部署直接使用快照数据
  try {
    const r = await fetch(`/api/batch?symbols=${encodeURIComponent(list.map(c => c.symbol).join(','))}&metric=${S.tableMetric}`);
    if (!r.ok) return;
    const j = await r.json();
    (j.stocks || []).forEach(st => {
      if (st.error) return;
      const tr = $(`#tableBody tr[data-symbol="${st.symbol}"]`);
      if (!tr) return;
      const label = S.tableMetric === 'pe' ? 'Forward PE' : S.tableMetric === 'ps' ? 'PS' : 'PB';
      tr.querySelector('.td-price').textContent = fmt(st.price);
      tr.querySelector('.td-mult').textContent = fmt(st.multiple);
      // 分位用快照（batch 不返回历史序列）
    });
  } catch (e) { /* 保持快照数据 */ }
}

function rowHtml(i, c, price, label, mult, pct, nq) {
  const pcls = pct == null ? '' : (pct <= 30 ? 'low' : pct >= 70 ? 'high' : 'mid');
  return `<tr data-symbol="${c.symbol}" class="${c.symbol === S.symbol ? 'on' : ''}">
    <td class="num">${i}</td>
    <td class="code">${c.symbol.replace('.HK', '')}</td>
    <td class="name" title="${esc(c.name)}">${esc(c.name)}</td>
    <td class="num">${fmt((c.weight || 0) * 100, 1)}%</td>
    <td class="num td-price">${fmt(price)}</td>
    <td><span class="tag ${S.tableMetric}">${label}</span></td>
    <td class="num td-mult">${fmt(mult)}</td>
    <td class="num"><span class="pct ${pcls}">${pctStr(pct)}</span></td>
    <td class="num">${nq && nq.epsAvg != null ? fmt(nq.epsAvg) + (nq.growth != null ? `<span style="color:${nq.growth >= 0 ? 'var(--long)' : 'var(--short)'}"> (${nq.growth > 0 ? '+' : ''}${fmt(nq.growth, 0)}%)</span>` : '') : '—'}</td>
  </tr>`;
}
function bindRows() {
  $$('#tableBody tr[data-symbol]').forEach(r => r.onclick = () => selectStock(r.dataset.symbol));
}

/* ---------- 启动 ---------- */
document.addEventListener('DOMContentLoaded', init);
