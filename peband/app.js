/* 估值带终端 — 前端逻辑
 *
 * 一条主线：倍数(t) = 不复权价(t) ÷ 当时真实的每股 TTM 基本面(t)
 * 所以「5 年分位」是真正的历史倍数分位，而不是股价分位。
 *
 * 图上一律双轴：左轴股价，右轴倍数（估值带画在右轴）。
 */
'use strict';

const S = {
  sym: null,
  metric: 'pe',
  q: null,
  fund: null,
  series: [],
  peers: null,
  band: null,
  loading: false,
  err: {},
  lastRefresh: 0,
  bandChart: null,
  distChart: null,
};

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const fmt = (v, d = 2) => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(d);
const fmtM = v => {
  if (v == null || !isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a === 0) return '0';
  return Number(v).toFixed(a < 0.1 ? 3 : a < 1 ? 2 : a < 10 ? 2 : a < 100 ? 1 : 0);
};
const pctStr = v => (v == null || !isFinite(v)) ? '—' : 'P' + Math.round(v);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = v => (v == null || !isFinite(v)) ? '—' : Number(v).toLocaleString('zh-CN', { maximumFractionDigits: 2 });

const METRIC = {
  pe: { label: 'PE', full: 'PE (TTM)', basis: '每股 TTM 净利润', axis: 'PE' },
  pb: { label: 'PB', full: 'PB (MRQ)', basis: '每股净资产', axis: 'PB' },
  ps: { label: 'PS', full: 'PS (TTM)', basis: '每股 TTM 营收', axis: 'PS' },
};
const MAX_MULT = 200;     // 超过 200x 视为无意义（基本面接近 0）

/* ---------------- 初始化 ---------------- */
async function init() {
  bindUI();
  renderChips();
  const qs = new URLSearchParams(location.search);
  if (qs.get('view') === 'about') switchView('about');
  const target = qs.get('symbol') || '0700.HK';
  await load(target);
  setInterval(() => { if (!document.hidden && S.sym) refreshQuote(); }, 60000);
}

function bindUI() {
  $$('#topnav button').forEach(b => b.onclick = () => switchView(b.dataset.view));

  $$('#indexTabs button').forEach(b => b.onclick = () => {
    $$('#indexTabs button').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    renderChips(b.dataset.index);
  });

  $$('#metricTabs button').forEach(b => b.onclick = () => {
    S.metric = b.dataset.metric;
    syncTabs();
    renderDetail();
  });

  const go = () => {
    const raw = $('#codeInput').value.trim();
    if (!raw) return;
    load(raw);
  };
  $('#codeBtn').onclick = go;
  $('#codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  $('#codeInput').addEventListener('focus', e => e.target.select());
  const rb = $('#refreshBtn');
  if (rb) rb.onclick = () => { if (S.sym) load(S.sym.code, true); };

  window.addEventListener('resize', () => {
    if (S.bandChart) S.bandChart.resize();
    if (S.distChart) S.distChart.resize();
  });
}

function switchView(v) {
  $$('#topnav button').forEach(x => x.classList.toggle('on', x.dataset.view === v));
  $('#view-board').classList.toggle('on', v === 'board');
  $('#view-about').classList.toggle('on', v === 'about');
  if (v === 'board') setTimeout(() => { if (S.bandChart) S.bandChart.resize(); }, 30);
}

function syncTabs() {
  $$('#metricTabs button').forEach(b => b.classList.toggle('on', b.dataset.metric === S.metric));
}

/* ---------------- 载入一只标的 ---------------- */
async function load(input, force) {
  const sym = typeof input === 'string' ? Live.parse(input) : input;
  if (!sym) { toast('无法识别的代码：' + input); return; }
  if (S.loading) return;

  S.loading = true;
  S.sym = sym; S.q = null; S.fund = null; S.series = []; S.peers = null; S.band = null; S.err = {};
  S.peerLive = null;
  $('#codeInput').value = sym.code;
  setStatus('loading');
  renderSkeleton();

  try {
    const q = await Live.quote(sym).catch(e => { S.err.quote = e.message; return null; });
    S.q = q;
    if (!q || q.price == null) throw new Error('没有取到 ' + sym.code + ' 的行情，代码可能不存在');
    S.sym.name = (q.name || sym.name || sym.code).trim();

    // 基本面、月线并行；估值序列要等这两者
    const [fund, hist] = await Promise.all([
      Live.fundamentals(sym, q).catch(e => { S.err.fund = e.message; return null; }),
      Live.history(sym, q).catch(e => { S.err.hist = e.message; return []; }),
    ]);
    S.fund = fund;

    const [series, peers] = await Promise.all([
      hist.length ? Live.valuation(sym, hist, fund, q).catch(e => { S.err.val = e.message; return []; }) : Promise.resolve([]),
      Live.peers(sym, fund).catch(e => { S.err.peer = e.message; return null; }),
    ]);
    S.series = series || [];
    // 指数没有财报，直接用点位序列做分位带
    if (sym.kind === 'index' && hist.length) S.series = hist.map(r => ({ date: r.date, close: r.close }));
    S.peers = peers;

    // 同业补一次腾讯实时报价：拿到中文名和当前价，表格才不是英文+延迟收盘
    if (peers && peers.list.length) {
      const pairs = peers.list.map(x => ({ x, sym: symFromTv(x.tv) }));
      pairs.forEach(pp => { pp.x.key = pp.sym ? pp.sym.code : pp.x.tv; });
      const syms = pairs.map(pp => pp.sym).filter(Boolean);
      if (syms.length) {
        try {
          const m = await Live.quotes(syms);
          S.peerLive = {};
          pairs.forEach(pp => { if (pp.sym && m[pp.sym.code]) S.peerLive[pp.x.key] = m[pp.sym.code]; });
        } catch (e) { S.peerLive = null; }
      }
    }

    renderDetail();
    setStatus(S.err.val || S.err.hist ? 'warn' : 'ok');
  } catch (e) {
    S.err.fatal = e.message || String(e);
    renderDetail();
    setStatus('error');
    toast(e.message || '载入失败');
  } finally {
    S.loading = false;
    S.lastRefresh = Date.now();
  }
}

async function refreshQuote() {
  const sym = S.sym;
  if (!sym) return;
  try {
    const q = await Live.quote(sym);
    if (!q || q.price == null) return;
    S.q = q;
    renderDetail();
    setStatus('ok');
  } catch (e) { /* 静默失败，下一次再试 */ }
}

/* ---------------- 状态条 ---------------- */
function setStatus(kind) {
  const el = $('#liveTag');
  if (!el) return;
  const t = S.q && S.q.time;
  const asof = $('#asof');
  if (asof) asof.textContent = t ? t.slice(0, 10) : '—';
  if (kind === 'loading') { el.textContent = '拉取中…'; el.className = 'src live'; return; }
  if (kind === 'error') { el.textContent = '数据源不可用'; el.className = 'src err'; return; }
  if (kind === 'warn') { el.textContent = '部分口径缺失'; el.className = 'src snap'; el.title = Object.values(S.err).join(' / '); return; }
  el.textContent = '实时 ' + (t ? t.slice(11, 16) : '—');
  el.className = 'src live';
  el.title = '行情：腾讯　估值：东方财富　一致预期：TradingView';
}

function toast(msg) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('on'), 2800);
}

/* ---------------- 估值带计算 ---------------- */
function quantile(sorted, q) {
  if (!sorted.length) return null;
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

/**
 * 历史序列 + 当前价 → 估值带
 * key: 'pe' | 'pb' | 'ps' | 'close'（指数用点位）
 */
function buildBand(series, key, priceNow, isIndex) {
  let pts = series
    .map(r => ({ date: r.date, close: r.close, m: r[key] }))
    .filter(p => p.m != null && isFinite(p.m) && p.m > 0 && (isIndex || p.m <= MAX_MULT));
  if (pts.length < 24) return null;
  // 只画最近 5 年（61 个月），和分位窗口严格一致
  if (pts.length > 61) pts = pts.slice(-61);

  const last = pts[pts.length - 1];
  // 当前倍数用实时价折算，保证和页面上方的股价同步
  const cur = (key === 'close') ? priceNow : last.m * (priceNow / last.close);
  if (!isFinite(cur) || cur <= 0 || (!isIndex && cur > MAX_MULT)) return null;

  // 最近 60 个完整月做分布（不含当月，避免自己跟自己比）
  const win = pts.slice(0, pts.length - 1);
  const vals = win.map(p => p.m).sort((a, b) => a - b);
  if (vals.length < 24) return null;

  return {
    key, cur, pts, vals,
    n: vals.length,
    percentile: Math.round(vals.filter(v => v <= cur).length / vals.length * 100),
    bands: {
      p10: quantile(vals, .10), p25: quantile(vals, .25), p50: quantile(vals, .50),
      p75: quantile(vals, .75), p90: quantile(vals, .90),
    },
    range: { start: pts[0].date, end: pts[pts.length - 1].date },
  };
}

/* ---------------- 渲染 ---------------- */
function renderSkeleton() {
  $('#stockName').textContent = S.sym ? S.sym.code : '—';
  $('#stockSub').textContent = '拉取实时数据…';
  ['kpiPrice', 'kpiMultiple', 'kpiPct', 'kpiPeerPct', 'kpiFwd'].forEach(id => { $('#' + id).textContent = '—'; });
  $('#tableBody').innerHTML = '<tr><td colspan="7" class="loading">拉取同业数据…</td></tr>';
}

function renderDetail() {
  const sym = S.sym, q = S.q, fund = S.fund;
  if (!sym || !q) return;
  const isIndex = sym.kind === 'index';
  const m = METRIC[S.metric];

  $('#stockName').textContent = sym.name || sym.code;
  const bits = [sym.code];
  if (isIndex) bits.push('指数 · 点位分位带');
  else bits.push(METRIC[S.metric].full + ' · ' + METRIC[S.metric].basis);
  if (q.time) bits.push('行情 ' + q.time);
  $('#stockSub').textContent = bits.join(' · ');

  $$('#metricTabs button').forEach(b => { b.disabled = isIndex; b.style.opacity = isIndex ? .45 : 1; });
  $('#metricBadge').textContent = isIndex ? '指数点位' : m.full;
  $('#metricBadge').className = 'badge ' + (isIndex ? 'idx' : S.metric);

  // KPI
  $('#kpiPrice').textContent = num(q.price);
  $('#kpiCur').textContent = sym.cur;

  if (isIndex) {
    S.band = buildBand(S.series, 'close', q.price, true);
    $('#kpiMetricLabel').textContent = '5年中位点位';
    $('#kpiMultiple').textContent = S.band ? fmtM(S.band.bands.p50) : '—';
    $('#kpiPct').textContent = S.band ? pctStr(S.band.percentile) : '—';
    $('#kpiPeerPct').textContent = '—';
    $('#kpiFwd').textContent = '—';
  } else {
    S.band = buildBand(S.series, S.metric, q.price, false);
    $('#kpiMetricLabel').textContent = m.label + ' 当前';
    $('#kpiMultiple').textContent = S.band ? fmtM(S.band.cur) + 'x' : '—';
    $('#kpiPct').textContent = S.band ? pctStr(S.band.percentile) : '—';
    const pp = peerPct();
    $('#kpiPeerPct').textContent = pp.pct != null ? pctStr(pp.pct) : '—';
    const fwd = forwardMultiple();
    $('#kpiFwd').textContent = fwd ? fmtM(fwd) + 'x' : '—';
  }

  const pc = S.band ? S.band.percentile : null;
  $('#kpiPct').style.color = pc == null ? 'var(--ink)' : pc <= 30 ? 'var(--short)' : pc >= 70 ? 'var(--long)' : 'var(--ink)';
  const ppc = peerPct().pct;
  $('#kpiPeerPct').style.color = ppc == null ? 'var(--ink)' : ppc <= 30 ? 'var(--short)' : ppc >= 70 ? 'var(--long)' : 'var(--ink)';

  const label = isIndex ? '指数点位' : m.axis;
  $('#bandTitle').textContent = (isIndex ? '指数点位分位带' : m.full + ' 估值带')
    + (S.band ? `（${S.band.range.start.slice(0, 7)} ~ ${S.band.range.end.slice(0, 7)}）` : '');
  $('#distTitle').textContent = '同业分布 · ' + (isIndex ? '—' : m.full)
    + (S.peers ? `（${peerLabel()} ${S.peers.list.length} 只）` : '');

  renderBandLegend(isIndex);
  renderBandChart(isIndex);
  renderDistChart(isIndex);
  renderTable(isIndex);
}

/**
 * 前瞻倍数：现价 ÷ 下一财年一致预期每股基本面。
 * 共识增速取自 TradingView（epsF/epsT），基数用报表口径的本期倍数，
 * 这样前瞻倍数和估值带落在同一个坐标系里。
 */
function forwardMultiple() {
  const q = S.q, f = S.fund, b = S.band;
  if (!q || !f) return null;
  const grow = (a, t) => (a > 0 && t > 0) ? Math.max(-0.6, Math.min(1.5, a / t - 1)) : null;
  if (S.metric === 'pe') {
    const g = grow(f.epsF, f.epsT);
    if (b && g != null) return b.cur / (1 + g);
    return (f.epsF > 0) ? q.price / f.epsF : null;
  }
  if (S.metric === 'ps') {
    const g = grow(f.revF, f.revT);
    if (b && g != null) return b.cur / (1 + g);
    const sh = (f.mcap && f.close) ? f.mcap / f.close : null;
    return (f.revF > 0 && sh) ? q.price / (f.revF / sh) : null;
  }
  return null;
}

/**
 * 同业横截面。
 * TradingView 的 PE 与东财口径对同一只股票会有几个点的差异（调整后 vs 报表口径），
 * 所以把整条同业分布按「本股东财倍数 ÷ 本股 TradingView 倍数」平移一次：
 * 排名不变，但中位数、柱子和页面上方的当前倍数就落在同一个坐标里了。
 */
function peerModel() {
  const p = S.peers;
  if (!p || !p.list.length || S.sym.kind === 'index') return null;
  const self = p.list.find(x => x.isSelf);
  const selfTv = self ? self.pe : (S.fund && S.fund.peT);
  const selfCur = S.band ? S.band.cur : null;
  const k = (selfTv && selfCur) ? selfCur / selfTv : 1;
  const vals = p.list.map(x => x.pe * k).sort((a, b) => a - b);
  const median = quantile(vals, .5);
  const cur = selfCur != null ? selfCur : (selfTv ? selfTv * k : null);
  const pct = cur == null ? null : Math.round(vals.filter(v => v <= cur).length / vals.length * 100);
  return { vals, median, cur, pct, n: vals.length, k };
}

function peerPct() {
  const m = peerModel();
  return m ? { pct: m.pct, median: m.median, cur: m.cur, n: m.n } : { pct: null, median: null };
}

function peerLabel() {
  if (!S.peers) return '';
  const mk = { A: 'A股', HK: '港股', US: '美股' }[S.sym.mkt] || '';
  return mk + ' · ' + S.peers.label;
}

/** 画不出估值带时，给出具体原因 */
function bandWhy(isIndex) {
  if (S.err.val) return '估值序列不可用：' + S.err.val;
  if (S.err.hist) return '月线不可用：' + S.err.hist;
  if (!S.series.length) return '历史数据加载中…';
  const key = isIndex ? 'close' : S.metric;
  const valid = S.series.filter(r => r[key] > 0 && (isIndex || r[key] <= MAX_MULT)).length;
  if (valid < 24) {
    return isIndex
      ? `月线样本不足（${valid} 个月）`
      : `该口径样本不足：近 5 年只有 ${valid} 个月有正的 TTM 基本面，画不出估值带`;
  }
  return whyNotMetric();
}

function renderBandLegend(isIndex) {
  const box = $('#bandLegend');
  const b = S.band;
  if (!b) {
    box.innerHTML = `<span>${esc(bandWhy(isIndex))}</span>`;
    return;
  }
  const u = isIndex ? '' : 'x';
  box.innerHTML = `
    <span><i style="background:#c8322b"></i>当前 ${fmtM(b.cur)}${u} · 5年${pctStr(b.percentile)}</span>
    ${isIndex ? '' : '<span><i style="background:#2b5f8a"></i>股价（左轴）</span>'}
    <span>P90 ${fmtM(b.bands.p90)}${u}</span><span>P75 ${fmtM(b.bands.p75)}${u}</span>
    <span>P50 ${fmtM(b.bands.p50)}${u}</span><span>P25 ${fmtM(b.bands.p25)}${u}</span>
    <span>P10 ${fmtM(b.bands.p10)}${u}</span>
    <span style="color:#9aa4ae">${b.n} 个月</span>`;
}

function whyNotMetric() {
  if (S.metric === 'pb') {
    if (S.sym.mkt === 'US') return '美股财报不提供逐期每股净资产，PB 估值带不可用';
    return '每股净资产缺失，PB 口径不可用';
  }
  if (S.metric === 'ps') return '历史营收序列不可用，PS 口径不可用';
  return '历史净利润为负或缺失，PE 口径不可用（亏损股不做系数兜底）';
}

function emptyOption(text) {
  return {
    animation: false,
    graphic: [{ type: 'text', left: 'center', top: 'middle', style: { text, fill: '#9aa4ae', fontSize: 13 } }],
    xAxis: { show: false }, yAxis: { show: false }, series: [],
  };
}

/* ---------------- 主图：双轴 ---------------- */
function niceScale(lo, hi) {
  const span = Math.max(hi - lo, 1e-6);
  const step0 = span / 5;
  const p10 = Math.pow(10, Math.floor(Math.log10(step0)));
  const n = step0 / p10;
  const step = (n <= 1.2 ? 1 : n <= 2.2 ? 2 : n <= 3 ? 2.5 : n <= 6 ? 5 : 10) * p10;
  const a = Math.floor(lo / step) * step;
  const b = Math.ceil(hi / step) * step;
  return { min: +a.toFixed(6), max: +b.toFixed(6), step: +step.toFixed(6) };
}

function renderBandChart(isIndex) {
  const el = $('#bandChart');
  if (!S.bandChart) S.bandChart = echarts.init(el, null, { renderer: 'svg' });
  const b = S.band;
  if (!b) {
    S.bandChart.setOption(emptyOption(bandWhy(isIndex)), true);
    return;
  }

  const dates = b.pts.map(p => p.date);
  const mult = b.pts.map(p => +p.m.toFixed(3));
  const price = b.pts.map(p => +p.close.toFixed(2));
  const bd = b.bands;
  const curData = Array(dates.length).fill(null);
  curData[dates.length - 1] = +b.cur.toFixed(3);

  // 右轴范围覆盖分位带与序列，取整到整齐刻度
  const sMax = Math.max.apply(null, mult);
  const sMin = Math.min.apply(null, mult);
  const rawLo = Math.min(bd.p10, b.cur, sMin);
  const rawHi = Math.max(bd.p90, b.cur, sMax);
  const pad = Math.max((rawHi - rawLo) * 0.06, Math.abs(rawHi) * 0.01, 1e-6);
  const sc = niceScale(rawLo - pad, rawHi + pad);
  const decimals = sc.step >= 1 ? (Number.isInteger(sc.step) ? 0 : 1) : sc.step >= 0.1 ? 1 : 2;

  const hide = new Set(['band-base', 'P10-P25', 'P25-P50', 'P50-P75', 'P75-P90']);
  const layer = (name, value, color, opacity) => ({
    name, type: 'line', stack: 'band', symbol: 'none', smooth: false,
    lineStyle: { opacity: 0 }, areaStyle: { color, opacity },
    data: dates.map(() => +value.toFixed(4)), z: 1, silent: true,
    yAxisIndex: isIndex ? 0 : 1,
  });

  const unit = isIndex ? '' : 'x';
  const curLabel = S.sym.cur;

  S.bandChart.setOption({
    animation: false,
    grid: { left: 58, right: 62, top: 30, bottom: 34 },
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'cross', label: { backgroundColor: '#8a94a0' } },
      backgroundColor: 'rgba(255,255,255,.97)', borderColor: '#e3e6ea', borderWidth: 1,
      textStyle: { color: '#101418', fontSize: 12 },
      formatter: params => {
        if (!params.length) return '';
        const i = params[0].dataIndex;
        let s = `<b>${dates[i]}</b><br/>`;
        params.forEach(p => {
          if (p.value == null || hide.has(p.seriesName)) return;
          if (p.seriesName === '股价') s += `${p.marker}股价: <b>${fmt(p.value)} ${curLabel}</b><br/>`;
          else s += `${p.marker}${p.seriesName}: <b>${fmtM(p.value)}${unit}</b><br/>`;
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
      { // 左轴：股价 / 点位
        type: 'value', scale: true, position: 'left',
        name: isIndex ? '点位' : '股价 ' + curLabel,
        nameTextStyle: { color: '#2b5f8a', fontSize: 11, align: 'left' },
        axisLabel: { color: '#2b5f8a', fontSize: 10, formatter: v => fmtM(v) },
        splitLine: { lineStyle: { color: '#f2f4f6' } },
        axisLine: { show: false }, axisTick: { show: false },
      },
      { // 右轴：估值倍数
        type: 'value', position: 'right', scale: true,
        name: isIndex ? '' : (METRIC[S.metric].axis + ' (右轴)'),
        nameTextStyle: { color: '#c8322b', fontSize: 11, align: 'right' },
        min: isIndex ? undefined : sc.min, max: isIndex ? undefined : sc.max,
        interval: isIndex ? undefined : sc.step,
        axisLabel: { color: '#c8322b', fontSize: 10, formatter: v => fmt(v, decimals) + unit },
        splitLine: { show: false },
        axisLine: { show: false }, axisTick: { show: false },
      },
    ],
    series: [
      layer('band-base', bd.p10, 'rgba(0,0,0,0)', 0),
      layer('P10-P25', bd.p25 - bd.p10, '#d7ebe0', .55),
      layer('P25-P50', bd.p50 - bd.p25, '#e6f1ea', .55),
      layer('P50-P75', bd.p75 - bd.p50, '#f9e8e5', .5),
      layer('P75-P90', bd.p90 - bd.p75, '#f4dbd8', .55),
      { name: 'P50', type: 'line', symbol: 'none', smooth: true, yAxisIndex: isIndex ? 0 : 1,
        data: dates.map(() => +bd.p50.toFixed(4)),
        lineStyle: { color: '#9aa4ae', width: 1.2, type: 'dashed' }, z: 2 },
      { name: isIndex ? '指数点位' : METRIC[S.metric].axis, type: 'line', symbol: 'none', smooth: true,
        yAxisIndex: isIndex ? 0 : 1, data: mult,
        lineStyle: { color: '#c8322b', width: 1.8 }, z: 4 },
      { name: '股价', type: 'line', symbol: 'none', smooth: true, yAxisIndex: 0, data: price,
        lineStyle: { color: '#2b5f8a', width: 1.6, opacity: isIndex ? 0 : 1 }, z: 3,
        areaStyle: isIndex ? undefined : { color: 'rgba(43,95,138,.05)' } },
      { name: '当前', type: 'scatter', symbolSize: 11, yAxisIndex: isIndex ? 0 : 1, data: curData,
        itemStyle: { color: '#c8322b', borderColor: '#fff', borderWidth: 2 }, z: 6 },
    ],
  }, true);
}

/* ---------------- 同业分布 ---------------- */
function renderDistChart(isIndex) {
  const el = $('#distChart');
  if (!S.distChart) S.distChart = echarts.init(el, null, { renderer: 'svg' });
  if (isIndex) {
    S.distChart.setOption(emptyOption('指数没有同业横截面'), true);
    $('#distLegend').textContent = '';
    return;
  }
  const p = S.peers;
  if (!p || p.list.length < 5) {
    S.distChart.setOption(emptyOption(S.err.peer ? '同业数据不可用：' + S.err.peer : '同业样本不足'), true);
    return;
  }
  const pm = peerModel();
  if (!pm) { S.distChart.setOption(emptyOption('同业样本不足'), true); return; }
  const vals = pm.vals;
  const lo = vals[0], hi = vals[vals.length - 1];
  const nBin = Math.min(14, Math.max(6, Math.round(Math.sqrt(vals.length) * 2)));
  // 倍数跨度大的时候用等比分组，否则所有股票都会挤在第一根柱子里
  const useLog = hi / Math.max(lo, 0.01) > 8;
  const edges = Array.from({ length: nBin + 1 }, (_, i) =>
    useLog ? lo * Math.pow(hi / lo, i / nBin) : lo + (hi - lo) * i / nBin);
  const bins = Array.from({ length: nBin }, (_, i) => ({ lo: edges[i], hi: edges[i + 1], n: 0 }));
  const binOf = x => {
    for (let i = nBin - 1; i >= 0; i--) if (x >= edges[i]) return i;
    return 0;
  };
  vals.forEach(v => { bins[binOf(v)].n++; });

  const labels = bins.map(x => fmtM(useLog ? Math.sqrt(x.lo * x.hi) : (x.lo + x.hi) / 2));
  const counts = bins.map(x => x.n);
  const { pct, median, cur } = pm;
  const curBin = (cur != null && cur >= lo && cur <= hi) ? binOf(cur) : -1;
  const medBin = binOf(median);

  const marks = [{ xAxis: medBin, lineStyle: { color: '#9aa4ae', type: 'dashed', width: 1 }, label: { show: false } }];
  if (curBin >= 0) marks.push({ xAxis: curBin, lineStyle: { color: '#c8322b', width: 1.4 }, label: { show: false } });

  $('#distLegend').innerHTML = `
    <span><i style="background:#c8322b"></i>当前 ${fmtM(cur)}x · ${pctStr(pct)}</span>
    <span><i style="background:#9aa4ae"></i>中位 ${fmtM(median)}x</span>
    <span>区间 ${fmtM(lo)}x ~ ${fmtM(hi)}x · ${vals.length} 只</span>`;

  S.distChart.setOption({
    animation: false,
    grid: { left: 40, right: 20, top: 20, bottom: 40 },
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' },
      backgroundColor: 'rgba(255,255,255,.97)', borderColor: '#e3e6ea', borderWidth: 1,
      textStyle: { color: '#101418', fontSize: 12 },
      formatter: pp => {
        const i = pp[0].dataIndex, x = bins[i];
        return `<b>${fmtM(x.lo)}x ~ ${fmtM(x.hi)}x</b><br/>${x.n} 只`;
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

/* ---------------- 同业表 ---------------- */
function renderTable(isIndex) {
  const body = $('#tableBody');
  const p = S.peers;
  $('#tableTitle').textContent = isIndex ? '同业对比' : '同业对比 · ' + peerLabel();
  if (isIndex) {
    body.innerHTML = '<tr><td colspan="7" class="loading">指数没有同业横截面，输入个股代码查看对比</td></tr>';
    return;
  }
  if (!p || !p.list.length) {
    body.innerHTML = `<tr><td colspan="7" class="loading">${S.err.peer ? '同业数据不可用：' + esc(S.err.peer) : '同业样本不足'}</td></tr>`;
    return;
  }
  const pm = peerModel();
  const k = pm ? pm.k : 1;
  const med = pm ? pm.median : null;
  const rows = p.list.slice().sort((a, b) => (b.mcap || 0) - (a.mcap || 0));
  body.innerHTML = rows.map((x, i) => {
    const live = S.peerLive && S.peerLive[x.key];
    const nm = (live && live.name) || x.name;
    const px = (live && live.price != null) ? live.price : x.close;
    const peAdj = x.pe * k;
    const diff = med ? (peAdj / med - 1) * 100 : null;
    const cls = diff == null ? '' : diff <= -20 ? 'low' : diff >= 20 ? 'high' : 'mid';
    return `<tr data-tv="${esc(x.tv)}" class="${x.isSelf ? 'on' : ''}">
      <td class="num">${i + 1}</td>
      <td class="code">${esc(shortCode(x.tv))}</td>
      <td class="name" title="${esc(nm)}">${esc(nm)}</td>
      <td class="num">${fmt(px)}</td>
      <td class="num">${mcapStr(x.mcap)}</td>
      <td class="num td-mult">${fmtM(peAdj)}</td>
      <td class="num"><span class="pct ${cls}">${diff == null ? '—' : (diff > 0 ? '+' : '') + diff.toFixed(0) + '%'}</span></td>
    </tr>`;
  }).join('');
  $$('#tableBody tr[data-tv]').forEach(r => r.onclick = () => {
    const sym = symFromTv(r.dataset.tv);
    if (sym) load(sym);
  });
}

function mcapStr(v) {
  if (!v) return '—';
  const yi = v / 1e8;
  return yi >= 10000 ? (yi / 10000).toFixed(2) + '万亿' : yi.toFixed(0) + '亿';
}

function shortCode(tv) {
  const [ex, c] = String(tv).split(':');
  if (!c) return tv;
  if (ex === 'HKEX') return c.padStart(4, '0') + '.HK';
  if (ex === 'SSE') return c + '.SH';
  if (ex === 'SZSE') return c + '.SZ';
  return c;
}

function symFromTv(tv) {
  const [ex, c] = String(tv).split(':');
  if (!c) return null;
  if (ex === 'HKEX') return Live.parse(c.padStart(4, '0'));
  if (ex === 'SSE') return Live.parse(c + '.SH');
  if (ex === 'SZSE') return Live.parse(c + '.SZ');
  return Live.parse(c);
}

/* ---------------- 快捷样本 ---------------- */
function renderChips(which) {
  const idx = which || ($('#indexTabs button.on') || { dataset: { index: 'hsi' } }).dataset.index;
  const list = ((window.UNIVERSE || { indices: {} }).indices[idx] || { members: [] }).members;
  $('#chips').innerHTML = list.map(c => `<button class="chip" data-code="${c.code}">
      <b>${c.code.replace('.HK', '')}</b>${esc(c.name)}
    </button>`).join('');
  $$('#chips .chip').forEach(ch => ch.onclick = () => load(ch.dataset.code));
}

document.addEventListener('DOMContentLoaded', init);
