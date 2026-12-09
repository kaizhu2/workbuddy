/* 估值带终端 — 前端逻辑
 *
 * 一条主线：倍数(t) = 不复权价(t) ÷ 未来十二个月的每股基本面(t)
 * 所以「区间分位」是真正的历史倍数分位，而不是股价分位。
 *
 * 图上一律双轴：左轴股价，右轴倍数（估值带画在右轴）。
 * 时间区间由两端滑块指定，频率（日/周）由用户选，估值序列与价格同步重采样。
 */
'use strict';

/** 一次拉取的数据跨度（年）；滑块只在这个窗口里过滤，拖动不重新请求 */
const SPAN_YEARS = 10;

/** UI 状态持久化：区间滑块、σ 开关、口径、频率、标的代码都记住 */
const UI_KEY = 'pb.ui.v1';
function loadUI() {
  try { return JSON.parse(localStorage.getItem(UI_KEY)) || {}; } catch (e) { return {}; }
}
function saveUI() {
  try {
    localStorage.setItem(UI_KEY, JSON.stringify({
      rs: S.rs, re: S.re, sigma: S.sigma, metric: S.metric, freq: S.freq, frMark: S.frMark, symbol: S.sym && S.sym.code,
    }));
  } catch (e) { /* 配额满就算了 */ }
  syncURL();
}

/** 把当前视图状态写回地址栏（replaceState，不产生历史记录），便于收藏与分享 */
function syncURL() {
  try {
    const q = new URLSearchParams(location.search);
    const view = ($('#topnav button.on') || {}).dataset ? $('#topnav button.on').dataset.view : 'board';
    if (view && view !== 'board') q.set('view', view); else q.delete('view');
    if (S.sym) q.set('symbol', S.sym.code); else q.delete('symbol');
    if (S.metric !== 'pe') q.set('metric', S.metric); else q.delete('metric');
    if (S.freq !== 'd') q.set('freq', S.freq); else q.delete('freq');
    if (S.sigma) q.set('sigma', '1'); else q.delete('sigma');
    if (!S.frMark) q.set('frMark', '0'); else q.delete('frMark');
    if (S.rs !== 50) q.set('rs', String(S.rs)); else q.delete('rs');
    if (S.re !== 100) q.set('re', String(S.re)); else q.delete('re');
    if (view === 'theme' && typeof Theme !== 'undefined' && Theme.getState) {
      const ts = Theme.getState();
      if (ts.active) q.set('theme', ts.active); else q.delete('theme');
      if (ts.metric && ts.metric !== 'pe') q.set('tmetric', ts.metric); else q.delete('tmetric');
    } else { q.delete('theme'); q.delete('tmetric'); }
    const s = q.toString();
    history.replaceState(null, '', s ? '?' + s : location.pathname);
  } catch (e) { /* 某些环境不允许 replaceState，忽略 */ }
}

const S = {
  sym: null,
  metric: 'pe',
  rs: 50,          // 起始滑块百分比 0~100（0=窗口最早，100=最新）
  re: 100,         // 结束滑块百分比
  sigma: false,    // 是否显示 ±1σ 区间
  freq: 'd',       // d | w
  q: null,
  fund: null,
  rows: [],
  meta: null,
  eps: null,
  rev: null,          // 分析师预期修正（研报一致预期 EPS + 修正事件）
  frMark: true,       // 是否在主图股价线上标注方向三角（实心=预期修正事件，空心=投行调价；统一开关）
  fr: null,           // 海外投行评级/目标价（服务端抓取静态 JSON，仅美股）
  peers: null,
  peerLive: null,
  peerStats: {},
  bands: {},
  loading: false,
  err: {},
  lastRefresh: 0,
  bandChart: null,
  epsChart: null,
  revChart: null,
  revConsChart: null,   // 一致预期 EPS 时序小图
  frChart: null,        // 海外投行目标价均值时序小图
  bandPainted: false,   // 估值带是否已画过（决定刷新时是否重播动画）
  tableSort: { key: 'mcap', dir: -1 },  // 同业表排序：key + 方向（-1 降序 / 1 升序）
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
const pctSign = v => (v == null || !isFinite(v)) ? '—' : (v > 0 ? '+' : '') + Math.round(v * 100) + '%';
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = v => (v == null || !isFinite(v)) ? '—' : Number(v).toLocaleString('zh-CN', { maximumFractionDigits: 2 });
const bigNum = v => {
  if (v == null || !isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e12) return (v / 1e12).toFixed(2) + '万亿';
  if (a >= 1e8) return (v / 1e8).toFixed(0) + '亿';
  if (a >= 1e4) return (v / 1e4).toFixed(0) + '万';
  return v.toFixed(2);
};

const METRIC = {
  pe: { label: 'P/E', full: 'PE (NTM)', basis: '未来 12 个月每股净利润', axis: 'PE', key: 'ntmPe' },
  pb: { label: 'PB', full: 'PB (MRQ)', basis: '每股净资产', axis: 'PB', key: 'pb' },
  ps: { label: 'P/S', full: 'PS (NTM)', basis: '未来 12 个月每股营收', axis: 'PS', key: 'ntmPs' },
};
const MAX_MULT = 200;
const FREQ_NAME = { d: '日度', w: '周度' };

/* ---------------- 初始化 ---------------- */
async function init() {
  const ui = loadUI();
  if (typeof ui.rs === 'number') S.rs = Math.max(0, Math.min(100, ui.rs));
  if (typeof ui.re === 'number') S.re = Math.max(0, Math.min(100, ui.re));
  if (S.rs >= S.re) { S.rs = Math.max(0, S.re - 20); }
  if (typeof ui.sigma === 'boolean') S.sigma = ui.sigma;
  if (ui.metric && METRIC[ui.metric]) S.metric = ui.metric;
  if (ui.freq === 'w' || ui.freq === 'd') S.freq = ui.freq;
  if (typeof ui.frMark === 'boolean') S.frMark = ui.frMark;

  bindUI();
  bindTableSort();
  if (window.Features) Features.init();
  renderChips();
  const qs = new URLSearchParams(location.search);
  // 完整状态还原：URL 参数优先于本地记忆，方便分享/收藏直达某个视图
  if (qs.get('view') === 'about') switchView('about');
  else if (qs.get('view') === 'theme') switchView('theme');
  if (qs.get('freq')) S.freq = qs.get('freq') === 'w' ? 'w' : 'd';
  if (qs.get('sigma') != null) S.sigma = qs.get('sigma') === '1';
  if (qs.get('metric') && METRIC[qs.get('metric')]) S.metric = qs.get('metric');
  if (qs.get('frMark') != null) S.frMark = qs.get('frMark') === '1';
  if (qs.get('rs') != null) S.rs = Math.max(0, Math.min(100, +qs.get('rs') || 0));
  if (qs.get('re') != null) S.re = Math.max(0, Math.min(100, +qs.get('re') || 100));
  if (S.rs >= S.re) { S.rs = Math.max(0, S.re - 20); }
  syncTabs();
  syncRangeUI();
  // 默认不自动载入任何标的：有明确指定（URL 参数或上次选择）才加载，否则显示原始页面
  const target = qs.get('symbol') || ui.symbol;
  if (target) await load(target);
  if (typeof Theme !== 'undefined') {
    Theme.init();
    const tId = qs.get('theme'), tM = qs.get('tmetric');
    if ((tId || tM) && Theme.setState) Theme.setState({ active: tId || undefined, metric: tM || undefined });
  }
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
    saveUI();
    renderDetail();
  });

  // 双端时间滑块：只做前端过滤，不重新请求
  const rStart = $('#rangeStart'), rEnd = $('#rangeEnd');
  if (rStart && rEnd) {
    let rangeTimer = null;
    const onRange = which => {
      let a = +rStart.value, b = +rEnd.value;
      if (a >= b - 2) {
        if (which === 'start') a = Math.max(0, b - 2);
        else b = Math.min(100, a + 2);
        rStart.value = a; rEnd.value = b;
      }
      S.rs = a; S.re = b;
      syncRangeUI();
      saveUI();
      buildBands();
      /**
       * 拖动时只重画估值带这一张图（其余 KPI / EPS / 营收 / 同业 / 分析工具
       * 在拖动过程中并不会变，全量 renderDetail 每帧要重画 6 张图 + 几张表，明显掉帧）。
       * 松手 160ms 后再补一次全量渲染，保证数字与图表最终一致。
       */
      const isIndex = !!(S.sym && S.sym.kind === 'index');
      renderBandLegend(isIndex, activeBand());
      renderBandChart(isIndex, activeBand());
      clearTimeout(rangeTimer);
      rangeTimer = setTimeout(() => renderDetail(), 160);
    };
    rStart.oninput = () => onRange('start');
    rEnd.oninput = () => onRange('end');
  }

  const sig = $('#sigmaToggle');
  if (sig) sig.onchange = () => { S.sigma = sig.checked; saveUI(); renderDetail(); };

  const fm = $('#frMarkToggle');
  if (fm) {
    fm.checked = S.frMark;
    fm.onchange = () => {
      S.frMark = fm.checked; saveUI();
      const isIndex = !!(S.sym && S.sym.kind === 'index'), band = activeBand();
      renderBandLegend(isIndex, band);   // 图例随开关同步显隐
      renderBandChart(isIndex, band);
    };
  }

  $$('#freqTabs button').forEach(b => b.onclick = () => {
    if (S.freq === b.dataset.freq) return;
    S.freq = b.dataset.freq;
    syncTabs();
    saveUI();
    reloadSeries();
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
  if (rb) rb.onclick = () => {
    rb.disabled = true;
    const t = rb.textContent;
    rb.textContent = '更新中…';
    const fin = () => { rb.disabled = false; rb.textContent = t; };
    if (S.sym) Promise.resolve(load(S.sym.code, true)).then(fin, fin);
    else fin();
  };

  window.addEventListener('resize', () => {
    [S.bandChart, S.epsChart, S.revChart, S.revConsChart, S.frChart].forEach(c => c && c.resize());
  });
}

function switchView(v) {
  $$('#topnav button').forEach(x => x.classList.toggle('on', x.dataset.view === v));
  $('#view-board').classList.toggle('on', v === 'board');
  $('#view-theme').classList.toggle('on', v === 'theme');
  $('#view-about').classList.toggle('on', v === 'about');
  if (v === 'board') setTimeout(() => { if (S.bandChart) S.bandChart.resize(); }, 30);
  if (v === 'theme' && typeof Theme !== 'undefined') setTimeout(() => Theme.onShow(), 30);
  syncURL();
}

function syncTabs() {
  $$('#metricTabs button').forEach(b => b.classList.toggle('on', b.dataset.metric === S.metric));
  $$('#freqTabs button').forEach(b => b.classList.toggle('on', b.dataset.freq === S.freq));
  const sig = $('#sigmaToggle'); if (sig) sig.checked = S.sigma;
  const fm = $('#frMarkToggle'); if (fm) fm.checked = S.frMark;
}

/** 滑块 <-> 百分比同步，并刷新轨道填充与日期文字 */
function syncRangeUI() {
  const a = $('#rangeStart'), b = $('#rangeEnd');
  if (a && b) { a.value = S.rs; b.value = S.re; }
  paintRange('#rangeFill', '#rangeLabel', S.rs, S.re, lastRowDate());
}
function paintRange(fillSel, labelSel, rs, re, lastDate) {
  const fill = $(fillSel), label = $(labelSel);
  if (fill) { fill.style.left = rs + '%'; fill.style.width = (re - rs) + '%'; }
  if (label && lastDate) {
    const start = pctDate(lastDate, rs), end = pctDate(lastDate, re);
    label.textContent = `${start.slice(0, 7)} ~ ${end.slice(0, 7)}`;
  } else if (label) label.textContent = '—';
}

/**
 * 百分比 -> 日期：以数据最新点为锚，百分比线性映射到 [最新点 - SPAN_YEARS, 最新点]。
 * 用时间戳线性插值比按索引更稳（日/周频率点密度不同）。
 */
function pctDate(lastDateStr, pct) {
  const last = new Date((lastDateStr || '').slice(0, 10) + 'T00:00:00Z');
  const y = SPAN_YEARS - (SPAN_YEARS * pct) / 100;
  const d = new Date(last.getTime() - y * 365.25 * 864e5);
  return d.toISOString().slice(0, 10);
}
function lastRowDate() {
  return S.rows && S.rows.length ? S.rows[S.rows.length - 1].date : null;
}
/** 当前滑块对应的起止日期（含），用于 bandOfRows 过滤 */
function spanRange() {
  const last = lastRowDate();
  if (!last) return null;
  return { start: pctDate(last, S.rs), end: pctDate(last, S.re) };
}

/* ---------------- 载入一只标的 ---------------- */
/**
 * 载入序号：每次发起新载入就自增，异步回调靠它判断自己是否已经过期。
 * 以前用一个 S.loading 布尔锁，载入期间点别的股票完全没反应（体感「卡住」）；
 * 现在新请求直接接管，旧请求的后续渲染自动丢弃。
 */
let loadSeq = 0;

async function load(input, force) {
  const sym = typeof input === 'string' ? Live.parse(input) : input;
  if (!sym) { toast('无法识别的代码：' + input); return; }

  const my = ++loadSeq;
  const stale = () => my !== loadSeq;

  S.loading = true;
  S.sym = sym; S.q = null; S.fund = null; S.rows = []; S.meta = null;
  S.peers = null; S.eps = null; S.rev = null; S.fr = null; S.bands = {}; S.err = {}; S.peerLive = null; S.peerStats = {};
  S.bandPainted = false;
  if (force) { try { localStorage.clear(); } catch (e) { /* 忽略 */ } }
  syncChipHighlight();
  $('#codeInput').value = sym.code;
  setStatus('loading', '行情');
  renderSkeleton();

  try {
    const q = await Live.quote(sym).catch(e => { S.err.quote = e.message; return null; });
    if (stale()) return;
    S.q = q;
    if (!q || q.price == null) throw new Error('没有取到 ' + sym.code + ' 的行情，代码可能不存在');
    S.sym.name = (q.name || sym.name || sym.code).trim();
    setStatus('loading', '财报 / 预期 / 评级');

    /**
     * 第一轮并行：这三路互不依赖，串行等待是纯粹的浪费——
     * 财报口径（TradingView）、一致预期修正（东财研报）、投行评级（东财）
     * 各自 0.3~1.5s，并行后总耗时等于最慢的那一路。
     */
    const [fund, rev, fr] = await Promise.all([
      Live.fundamentals(sym, q).catch(e => { S.err.fund = e.message; return null; }),
      sym.kind !== 'index'
        ? Live.revisions(sym, { q }).catch(e => { S.err.rev = e.message; return null; })
        : Promise.resolve(null),
      Live.foreignRatings(sym).catch(e => { S.err.fr = e.message; return null; }),
    ]);
    if (stale()) return;
    S.fund = fund; S.rev = rev; S.fr = fr;
    setStatus('loading', '估值序列 / 同业');

    /**
     * 第二轮并行：估值序列（K 线 + 估值历史，最慢）、单期财报、同业横截面
     * 都只依赖 fund，一起发出去。以前是依次 await，主图要等完前面所有请求才动。
     */
    const rowsP = fetchRows(my).then(() => {
      // 序列一到就先把主图与 KPI 画出来，不必等同业 / 单期财报（慢源超时也不会白屏）
      if (stale()) return;
      buildBands();
      renderDetail();
    });
    const [, eps, peers] = await Promise.all([
      rowsP,
      sym.kind !== 'index' ? livePeriods(sym, q, fund) : Promise.resolve(null),
      Live.peers(sym, fund).catch(e => { S.err.peer = e.message; return null; }),
    ]);
    if (stale()) return;
    S.eps = eps; S.peers = peers;

    if (S.peers && S.peers.list.length) {
      const pairs = S.peers.list.map(x => ({ x, sym: symFromTv(x.tv) }));
      pairs.forEach(pp => { pp.x.key = pp.sym ? pp.sym.code : pp.x.tv; });
      const syms = pairs.map(pp => pp.sym).filter(Boolean);
      if (syms.length) {
        try {
          const m = await Live.quotes(syms);
          if (stale()) return;
          S.peerLive = {};
          pairs.forEach(pp => { if (pp.sym && m[pp.sym.code]) S.peerLive[pp.sym.code] = m[pp.sym.code]; });
        } catch (e) { S.peerLive = null; }
      }
    }

    buildBands();
    renderDetail();
    setStatus(S.err.val || S.err.hist || S.err.fund ? 'warn' : 'ok');

    // 同业历史分位要逐只拉财报，先渲染表格再异步补
    fillPeerStats();
  } catch (e) {
    if (stale()) return;
    S.err.fatal = e.message || String(e);
    renderDetail();
    setStatus('error');
    toast(e.message || '载入失败');
  } finally {
    if (my === loadSeq) {
      S.loading = false;
      S.lastRefresh = Date.now();
      saveUI();
    }
  }
}

/** 只换区间 / 频率时重取序列，不重拉同业 */
async function reloadSeries() {
  if (!S.sym || !S.q) return;
  const token = S.sym.code;
  setStatus('loading');
  try {
    await fetchRows();
    if (token !== (S.sym && S.sym.code)) return;
    buildBands();
    renderDetail();
    setStatus(S.err.val || S.err.hist ? 'warn' : 'ok');
  } catch (e) {
    S.err.val = e.message || String(e);
    buildBands();
    renderDetail();
    setStatus('warn');
  }
}

async function fetchRows(token) {
  const sym = S.sym, q = S.q, fund = S.fund;
  // 固定拉满 SPAN_YEARS，滑块只在前端过滤；这样拖动滑块零网络、即时响应
  const opt = { years: SPAN_YEARS, freq: S.freq };
  if (sym.kind === 'index') {
    const hist = await Live.history(sym, q, S.freq, SPAN_YEARS).catch(e => { S.err.hist = e.message; return []; });
    if (token != null && token !== loadSeq) return;   // 已被新的载入接管，别覆盖
    S.rows = hist.map(r => ({ date: r.date, close: r.close }));
    S.meta = null;
  } else {
    const d = await Live.series(sym, q, fund, opt).catch(e => { S.err.val = e.message; return null; });
    if (token != null && token !== loadSeq) return;
    if (d) { S.rows = d.rows; S.meta = d.meta; }
  }
}

async function livePeriods(sym, q, fund) {
  try {
    const [p, rates] = await Promise.all([
      sym.mkt === 'A'
        ? Live.reportsA(sym).then(r => r.periods)
        : (sym.mkt === 'HK' ? Live.reportsHK(sym).then(r => r.periods) : Live.reportsUS(sym, q).then(r => r.periods)),
      Live.fx().catch(() => null),
    ]);
    return Live.periodPanel(p, fund, sym.mkt, rates, sym.cur);
  } catch (e) { S.err.eps = e.message; return null; }
}

function buildBands() {
  const price = S.q ? S.q.price : null;
  if (!price || !S.rows.length) { S.bands = {}; return; }
  const rg = spanRange();
  if (S.sym.kind === 'index') {
    S.bands = { index: bandOfRows(S.rows, 'close', price, rg) };
    return;
  }
  S.bands = {
    pe: bandOfRows(S.rows, 'ntmPe', price, rg),
    ps: bandOfRows(S.rows, 'ntmPs', price, rg),
    pb: bandOfRows(S.rows, 'pb', price, rg),
  };
}

function activeBand() {
  if (S.sym && S.sym.kind === 'index') return S.bands.index || null;
  return S.bands[S.metric] || null;
}

async function refreshQuote() {
  const sym = S.sym;
  if (!sym) return;
  try {
    const q = await Live.quote(sym);
    if (!q || q.price == null) return;
    S.q = q;
    buildBands();
    renderDetail();
    setStatus('ok');
  } catch (e) { /* 静默失败 */ }
}

/* ---------------- 状态条 ---------------- */
function setStatus(kind, step) {
  const el = $('#liveTag');
  if (!el) return;
  const t = S.q && S.q.time;
  const asof = $('#asof');
  if (asof) asof.textContent = t ? t.slice(0, 10) : '—';
  const stp = document.querySelector('header .upd-stamp b');
  if (stp && t) stp.textContent = t.slice(0, 16).replace('T', ' ');
  if (kind === 'loading') {
    el.textContent = step ? `拉取中 · ${step}` : '拉取中…';
    el.className = 'src live';
    el.title = '正在并行拉取数据，主图会先用已到达的部分渲染';
    return;
  }
  if (kind === 'error') { el.textContent = '数据源不可用'; el.className = 'src err'; return; }
  if (kind === 'warn') { el.textContent = '部分口径缺失'; el.className = 'src snap'; el.title = Object.values(S.err).join(' / '); return; }
  el.textContent = '实时 ' + (t ? t.slice(11, 16) : '—');
  el.className = 'src live';
  el.title = '行情：腾讯　财报与估值：东方财富　一致预期与同业：TradingView';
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

function bandOfRows(rows, key, priceNow, range) {
  const isIndex = key === 'close';
  const rg = range || spanRange();
  const pts = rows
    .map(r => ({ date: r.date, close: r.close, m: r[key] }))
    .filter(p => (!rg || (p.date >= rg.start && p.date <= rg.end))
      && p.m != null && isFinite(p.m) && p.m > 0 && (isIndex || p.m <= MAX_MULT));
  if (pts.length < 20) return null;

  const last = pts[pts.length - 1];
  const cur = isIndex ? priceNow : last.m * (priceNow / last.close);
  if (!isFinite(cur) || cur <= 0 || (!isIndex && cur > MAX_MULT)) return null;

  // 分位数与统计量都用「除最新一点以外」的窗口，避免当前点把自己算进分位
  const win = pts.slice(0, pts.length - 1);
  const vals = win.map(p => p.m).sort((a, b) => a - b);
  if (vals.length < 15) return null;
  const n = vals.length;
  const mean = vals.reduce((s, v) => s + v, 0) / n;
  // 总体标准差（描述当前样本的分布位置，用 n 而非 n-1）
  const variance = vals.reduce((s, v) => s + (v - mean) * (v - mean), 0) / n;
  const std = Math.sqrt(variance);

  return {
    key, cur, pts, vals, n,
    mean, std,
    z: std > 0 ? (cur - mean) / std : null,
    percentile: Math.round(vals.filter(v => v <= cur).length / n * 100),
    sigma: {
      upper: mean + std, lower: Math.max(0, mean - std),
      zPct: std > 0 ? Math.round((vals.filter(v => v <= cur).length / n) * 100) : null,
    },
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
  ['kpiPrice', 'kpiPe', 'kpiPePct', 'kpiPs', 'kpiPsPct'].forEach(id => { const e = $('#' + id); if (e) e.textContent = '—'; });
  const tb = $('#tableBody'); if (tb) tb.innerHTML = '<tr><td colspan="9" class="loading">拉取同业数据…</td></tr>';

  // 清空所有数据展示区，避免查询新标的时残留上一只股票的内容造成误会
  const clearChart = id => {
    const el = $('#' + id);
    if (!el) return;
    const inst = (typeof echarts !== 'undefined') && echarts.getInstanceByDom(el);
    if (inst) inst.clear();
  };
  clearChart('bandChart'); clearChart('revConsChart'); clearChart('frChart');
  // 图表区显示骨架微光，而不是一片空白（清空后立刻给「正在加载」的视觉反馈）
  ['bandChart', 'epsChart', 'revChart', 'revConsChart', 'frChart'].forEach(id => {
    const e = $('#' + id); if (e) e.classList.add('is-loading');
  });
  const bl = $('#bandLegend'); if (bl) bl.innerHTML = '';
  const bt = $('#bandTitle'); if (bt) bt.textContent = '估值带';

  const rt = $('#revisionTitle'); if (rt) rt.textContent = '分析师预期修正';
  const rl = $('#revisionLegend'); if (rl) rl.innerHTML = '<span class="muted">正在加载分析师一致预期数据…</span>';
  const rs = $('#revSummary'); if (rs) rs.innerHTML = '';
  const rcons = $('#revConsCol'); if (rcons) rcons.textContent = '一致预期';
  const rbody = $('#revBody'); if (rbody) rbody.innerHTML = '<tr><td colspan="7" class="loading">正在加载…</td></tr>';
  const rhead = $('#revTableHead'); if (rhead) rhead.textContent = '一致预期大幅变动事件';
  const rhint = $('#revTableHeadHint'); if (rhint) rhint.textContent = '（相对变动 ≥ ±3%；点「明细」查看逐条记录）';

  const frb = $('#frBlock'); if (frb) frb.style.display = 'none';
  const frs = $('#frSummary'); if (frs) frs.innerHTML = '';
  const frleg = $('#frLegend'); if (frleg) frleg.innerHTML = '';
}

function renderDetail() {
  const sym = S.sym, q = S.q;
  if (!sym || !q) return;
  syncRangeUI();
  const isIndex = sym.kind === 'index';
  const m = METRIC[S.metric];
  const band = activeBand();

  $('#stockName').textContent = sym.name || sym.code;
  const bits = [sym.code];
  if (isIndex) bits.push('指数 · 点位分位带');
  else bits.push(m.full + ' · ' + m.basis);
  if (q.time) bits.push('行情 ' + q.time);
  $('#stockSub').textContent = bits.join(' · ');

  $$('#metricTabs button').forEach(b => { b.disabled = isIndex; b.style.opacity = isIndex ? .45 : 1; });
  $('#metricBadge').textContent = isIndex ? '指数点位' : m.full;
  $('#metricBadge').className = 'badge ' + (isIndex ? 'idx' : S.metric);

  // ---- KPI：股价 / 前瞻P/E / P/E N年分位 / 前瞻P/S / P/S N年分位 ----
  $('#kpiPrice').textContent = num(q.price);
  $('#kpiCur').textContent = sym.cur;

  const bPe = S.bands.pe, bPs = S.bands.ps;
  // 没有历史序列时（例如东财没有该股财报），至少用一致预期给出现值，分位留空
  const f = S.fund || {};
  const peV = isIndex ? null : (bPe ? bPe.cur : (f.fyEps > 0 ? q.price / f.fyEps : null));
  const psV = isIndex ? null : (bPs ? bPs.cur : (f.fyRev > 0 && f.mcap ? f.mcap / f.fyRev : null));
  $('#kpiPe').textContent = peV ? fmtM(peV) + 'x' : '—';
  $('#kpiPePct').textContent = bPe ? pctStr(bPe.percentile) : '—';
  $('#kpiPs').textContent = psV ? fmtM(psV) + 'x' : '—';
  $('#kpiPsPct').textContent = bPs ? pctStr(bPs.percentile) : '—';
  const kPe = $('#kpiPePctK'), kPs = $('#kpiPsPctK');
  if (kPe) kPe.firstChild.textContent = `P/E 区间分位 `;
  if (kPs) kPs.firstChild.textContent = `P/S 区间分位 `;

  tintPct('#kpiPePct', bPe ? bPe.percentile : null);
  tintPct('#kpiPsPct', bPs ? bPs.percentile : null);

  // ---- PEG：前瞻 PE ÷ 下一财年 EPS 增速(%)；增速为负或缺失不适用 ----
  const pegEl = $('#kpiPeg');
  if (pegEl) {
    /**
     * 增速基数必须是「上一个完整财年的实际 EPS」，不能用 TTM：
     * next_fy 是「还没披露的那个财年」（12 月时＝当年），TTM 已含该财年三个季度，
     * 两者相除的增速天然趋近 0 甚至为负——工行就会因此被误判成负增长、PEG 不显示。
     * 优先用东财财报算出的完整财年值，缺失时才退回 TTM。
     */
    const epsBase = (f.epsFy > 0) ? f.epsFy
      : (S.eps && S.eps.fyBase && S.eps.fyBase.eps > 0) ? S.eps.fyBase.eps
      : (f.epsT > 0 ? f.epsT : null);
    const g = (!isIndex && f.fyEps > 0 && epsBase > 0) ? (f.fyEps / epsBase - 1) * 100 : null;
    const peg = (peV && g && g > 0) ? peV / g : null;
    pegEl.textContent = peg == null ? (g != null && g <= 0 ? '不适用' : '—') : fmt(peg, 2);
    pegEl.style.color = peg == null ? '' : peg < 1 ? 'var(--short)' : peg > 2 ? 'var(--long)' : '';
    const pk = $('#kpiPegK');
    if (pk) {
      const tip = pk.querySelector('.tip');
      const baseName = (f.epsFy > 0) ? '上一财年实际'
        : (S.eps && S.eps.fyBase && S.eps.fyBase.year) ? `FY${S.eps.fyBase.year} 实际` : 'TTM';
      if (tip) tip.title = g == null
        ? '缺少一致预期 EPS 或财报 EPS，PEG 无法计算'
        : g <= 0
          ? `下一财年 EPS 预期 ${fmtM(f.fyEps)} vs ${baseName} ${fmtM(epsBase)}，增速 ${pctSign(g / 100)}：负增长时 PEG 没有意义，故不显示`
          : `前瞻 PE ${fmtM(peV)}x ÷ EPS 增速 ${pctSign(g / 100)}（${fmtM(f.fyEps)} vs ${baseName} ${fmtM(epsBase)}）= PEG ${fmt(peg, 2)}；<1 相对增速偏便宜，>2 偏贵`;
    }
  }

  $('#bandTitle').textContent = (isIndex ? '指数点位分位带' : m.full + ' 估值带')
    + (band ? `（${band.range.start.slice(0, 7)} ~ ${band.range.end.slice(0, 7)} · ${FREQ_NAME[S.freq]}）` : '');
  renderBandLegend(isIndex, band);
  renderBandChart(isIndex, band);

  const eb = $('#epsBlock'), rb = $('#revBlock');
  if (eb) eb.style.display = isIndex ? 'none' : '';
  if (rb) rb.style.display = isIndex ? 'none' : '';
  if (!isIndex) {
    const cad = S.eps ? (S.eps.mixed ? '按披露口径，单季与半年混排' : S.eps.quarterly ? '单季口径' : '半年度口径') : '';
    const subTxt = S.eps ? `（${cad} · 自然年季度${S.eps.fye === 12 ? '' : ` · 财年 ${S.eps.fye} 月截止`}）` : '';
    $('#epsTitle').textContent = '季度 EPS 同比增速' + subTxt;
    renderYoY('eps');
    $('#revTitle').textContent = '季度营收同比增速' + subTxt;
    renderYoY('rev');
  }

  renderRevision(isIndex);
  renderForeignRatings();
  renderTable(isIndex);
  if (window.Features) { try { Features.onDetail(isIndex); } catch (e) { /* 扩展模块异常不影响主流程 */ } }
  $$('.chart.is-loading').forEach(e => e.classList.remove('is-loading'));
}

/* ---------------- 分析师预期修正 ---------------- */
function revUp(v) { return v != null && v > 0; }
// 双口径：A 股为逐篇研报 EPS 一致预期；港美股为机构评级行动里的目标价一致预期
function revMetric(rev) { return rev && rev.metric === 'target' ? 'target' : 'eps'; }
function revName(rev) { return revMetric(rev) === 'target' ? '一致目标价' : '一致预期 EPS'; }
function revUnit(rev) {
  if (revMetric(rev) === 'target') return rev.unit === 'HKD' ? '港元' : (rev.unit === 'USD' ? '美元' : (rev.unit || ''));
  return '元';
}
function revFy(rev) { return revMetric(rev) === 'target' ? '目标价' : 'FY' + rev.fy; }
function revSrc(rev) {
  return rev && rev.source ? rev.source
    : '东方财富研报中心，逐篇研报的机构 EPS 预测';
}

function renderRevision(isIndex) {
  const block = $('#revisionBlock');
  if (!block) return;
  const rev = S.rev;
  const reason = !rev
    ? (isIndex ? '指数没有分析师一致预期'
      : (S.err.rev ? '修正数据不可用：' + S.err.rev : '正在拉取分析师一致预期…'))
    : null;

  $('#revisionTitle').textContent = '分析师预期修正 · ' + (rev ? revFy(rev) : '—');
  const consCol = $('#revConsCol');
  if (consCol) consCol.textContent = rev ? revName(rev) : '一致预期';
  const legend = $('#revisionLegend');
  if (legend) legend.innerHTML = rev
    ? `<span><i style="background:#c8322b"></i>上调预期</span><span><i style="background:#1f8a5f"></i>下调预期</span>
       <span class="muted" title="${esc(revSrc(rev))}">来源：${esc(rev.source || '东方财富研报')} · ${num(rev.nReports)} 条记录 / ${num(rev.n)} 个预测点 · ${revFy(rev)}</span>`
    : `<span class="muted">${esc(reason)}</span>`;

  const summary = $('#revSummary');
  if (summary) {
    if (!rev) {
      summary.innerHTML = '';
    } else {
      const b = rev.breadth || { up: 0, dn: 0 };
      const netDiff = b.up - b.dn;   // 净家数：上调家数 − 下调家数比百分比更不易被小样本误导
      const netTxt = netDiff === 0 ? '持平' : (netDiff > 0 ? '净上调 ' : '净下调 ') + Math.abs(netDiff) + ' 家';
      const netColor = netDiff > 0 ? 'var(--long)' : netDiff < 0 ? 'var(--short)' : 'var(--ink)';
      const magTxt = rev.magnitude == null ? '—' : (rev.magnitude > 0 ? '+' : '') + rev.magnitude + '%';
      const magColor = rev.magnitude == null ? 'var(--ink)' : rev.magnitude > 0 ? 'var(--long)' : rev.magnitude < 0 ? 'var(--short)' : 'var(--ink)';
      const mName = revName(rev), mUnit = revUnit(rev);
      const wd = rev.windowDays || 120;
      summary.innerHTML = `
        <div class="rev-kpi"><span class="k">${mName}</span><b>${fmt(rev.epsNow, 2)} ${mUnit}</b></div>
        <div class="rev-kpi"><span class="k">修正广度 <span class="muted" style="font-size:11px">近${wd}天</span></span><b><span style="color:var(--long)">${b.up} 上调</span> / <span style="color:var(--short)">${b.dn} 下调</span></b></div>
        <div class="rev-kpi"><span class="k">净修正方向</span><b style="color:${netColor}">${netTxt}</b></div>
        <div class="rev-kpi"><span class="k">修正幅度 <span class="muted" style="font-size:11px">近${wd}天${mName}</span></span><b style="color:${magColor}">${magTxt}</b></div>
        <div class="rev-kpi"><span class="k">大幅变动事件</span><b>${rev.events.length} 次</b></div>`;
    }
  }

  renderConsensusChart(rev);
  renderRevisionTable(rev);
}
const REV_WINDOW_TIP = 8;

/** 一致预期 EPS 时序 + 修正事件点 */
function renderConsensusChart(rev) {
  const el = $('#revConsChart');
  if (!el) return;
  if (!S.revConsChart) S.revConsChart = echarts.init(el, null, { renderer: 'canvas' });
  if (!rev || !rev.series.length) {
    S.revConsChart.setOption(emptyOption(rev ? '预测点不足' : '暂无数据'), true);
    return;
  }
  const series = rev.series;
  const dates = series.map(p => p.date);
  const eps = series.map(p => p.eps);
  const evByDate = {};
  rev.events.forEach(e => { (evByDate[e.date] || (evByDate[e.date] = [])).push(e); });

  const pts = series.map((p, i) => {
    const evs = evByDate[p.date];
    const up = evs && evs.some(e => e.dir === 'up');
    const dn = evs && evs.some(e => e.dir === 'down');
    const color = up ? '#c8322b' : dn ? '#1f8a5f' : null;
    return {
      value: eps[i],
      symbol: color ? 'triangle' : 'none',
      symbolSize: color ? 11 : 0,
      symbolRotate: up ? 0 : 180,
      itemStyle: color ? { color, borderColor: '#fff', borderWidth: 1 } : undefined,
    };
  });

  S.revConsChart.setOption({
    animation: false,
    grid: { left: 52, right: 18, top: 18, bottom: 26 },
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: '#cbd2d9' } },
      backgroundColor: 'rgba(255,255,255,.97)', borderColor: '#e3e6ea', borderWidth: 1,
      textStyle: { color: '#101418', fontSize: 12 },
      formatter: pp => {
        const i = pp[0].dataIndex;
        let s = `<b>${dates[i]}</b><br/>${revFy(rev)} ${revName(rev)}: <b>${fmt(eps[i], 2)} ${revUnit(rev)}</b>`;
        const evs = evByDate[dates[i]];
        if (evs) evs.forEach(e => {
          s += `<br/><span style="color:${e.dir === 'up' ? '#a3322b' : '#17724d'}">${e.dir === 'up' ? '上调' : '下调'} ${Math.abs(e.mag)}% · ${e.up} 上调 / ${e.dn} 下调 · ${e.orgs} 家机构</span>`;
        });
        return s;
      },
    },
    xAxis: {
      type: 'category', data: dates, boundaryGap: false,
      axisLine: { lineStyle: { color: '#cbd2d9' } },
      axisLabel: { color: '#6b7580', fontSize: 10, hideOverlap: true, interval: Math.max(0, Math.floor(dates.length / 6)) },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value', scale: true,
      axisLabel: { color: '#6b7580', fontSize: 10, formatter: v => fmt(v, 2) },
      splitLine: { lineStyle: { color: '#f2f4f6' } }, axisLine: { show: false }, axisTick: { show: false },
    },
    series: [{
      name: revName(rev), type: 'line', data: pts, symbol: 'none', smooth: true, z: 2,
      lineStyle: { color: '#7a5fa8', width: 2 },
      areaStyle: { color: 'rgba(122,95,168,.07)' },
      markPoint: {
        data: series.map((p, i) => evByDate[p.date] ? { coord: [dates[i], eps[i]] } : null).filter(Boolean),
        symbol: 'circle', symbolSize: 1, label: { show: false }, silent: true,
      },
    }],
  }, true);
}

/** 修正事件明细表 */
/** 把外资投行的逐条评级行动映射成「事件表」格式，与修正事件合并展示 */
function actionRows(fr) {
  if (!fr || !fr.actions || !fr.actions.length) return [];
  return fr.actions.filter(a => a.ptNow != null || a.ptOld != null).map(a => {
    const now = +a.ptNow, old = +a.ptOld;
    let dir = 'flat', mag = null;
    if (now > 0 && old > 0) {
      mag = +((now / old - 1) * 100).toFixed(1);
      dir = mag > 0 ? 'up' : mag < 0 ? 'down' : 'flat';
    } else if (now > 0) {
      const cls = frActionClass(a.action);
      dir = cls === 'up' ? 'up' : cls === 'down' ? 'down' : 'flat';
    }
    return {
      kind: 'action', date: String(a.date || '').slice(0, 10), dir, mag,
      up: dir === 'up' ? 1 : 0, dn: dir === 'down' ? 1 : 0, orgs: 1,
      before: old > 0 ? old : null, after: now > 0 ? now : null,
      sources: ['外资'],
      raw: a,
    };
  }).filter(r => r.date);
}

function renderRevisionTable(rev) {
  const body = $('#revBody');
  if (!body) return;
  const wrap = $('#revTableWrap');
  const head = $('#revTableHead');
  const headHint = $('#revTableHeadHint');
  const isHKUS = S.sym && (S.sym.mkt === 'HK' || S.sym.mkt === 'US');
  const acts = isHKUS ? actionRows(S.fr) : [];
  const hasActs = acts.length > 0;
  if (head) head.textContent = hasActs ? '预期修正与投行评级行动' : '一致预期大幅变动事件';
  if (headHint) headHint.textContent = hasActs
    ? '（「事件」=多机构一致预期变动 ≥±3%；「评级行动」=单家投行目标价调整，按日期合并）'
    : '（相对变动 ≥ ±3%；点「明细」查看逐条记录）';

  // 合并两类记录，统一按日期降序（最新在前）
  const evRows = (rev && rev.events ? rev.events : []).map(e => ({ ...e, kind: e.kind || 'event' }));
  const all = evRows.concat(acts).sort((a, b) => String(b.date).localeCompare(String(a.date)));

  if (!all.length) {
    body.innerHTML = `<tr><td colspan="7" class="loading">${rev ? '近期没有达到 ±3% 的显著预期修正事件' : '—'}</td></tr>`;
    if (wrap) wrap.style.display = '';
    return;
  }
  body.innerHTML = all.map((e, ri) => {
    const isAction = e.kind === 'action';
    const up = e.dir === 'up';
    const flat = e.dir === 'flat';
    const color = flat ? 'var(--ink2)' : up ? 'var(--long)' : 'var(--short)';
    const sign = flat ? '' : up ? '+' : '−';
    const magTxt = (e.mag != null) ? `${sign}${Math.abs(e.mag)}%` : '—';
    const dirTxt = isAction ? (flat ? '维持' : up ? '▲ 上调' : '▼ 下调') : (up ? '▲ 上调' : '▼ 下调');
    const leaders = isAction
      ? (e.raw.firm || '')
      : (e.details || []).slice().sort((a, b) => Math.abs(b.delta || 0) - Math.abs(a.delta || 0)).slice(0, 3)
          .map(d => `${esc(d.org)}${d.delta > 0 ? '+' : ''}${d.delta}%`).join('、');
    const more = !isAction && (e.details || []).length > 3 ? ' 等' : '';
    const srcs = e.sources || [];
    const kindTag = isAction
      ? `<span class="rev-src act" title="单家投行的逐条评级行动（目标价调整）">评级行动</span> `
      : '';
    const srcTag = !isAction && srcs.length
      ? `<span class="rev-src ${srcs.length > 1 ? 'both' : (srcs[0] === '外资' ? 'fr' : 'em')}" title="数据来源：${esc(srcs.join(' + '))}">${srcs.length > 1 ? '东财+外资' : esc(srcs[0])}</span> `
      : '';
    return `<tr class="rev-row">
      <td class="num">${e.date}</td>
      <td>${isAction && flat ? `<span class="rev-dir flat">维持</span>` : `<span class="rev-dir ${up ? 'up' : 'down'}">${dirTxt}</span>`}</td>
      <td class="num" style="color:${color};font-weight:${flat ? 400 : 600}">${magTxt}</td>
      <td class="num"><span style="color:var(--long)">${e.up}</span> / <span style="color:var(--short)">${e.dn}</span> <span class="muted">(${e.orgs}家)</span></td>
      <td class="num">${e.before != null || e.after != null ? `${fmt(e.before, 2)} → ${fmt(e.after, 2)}` : '—'}</td>
      <td class="rev-lead" title="${esc(leaders)}">${kindTag}${srcTag}${esc(leaders)}${more}</td>
      <td class="num"><button class="rev-detail-btn" data-i="${ri}">明细</button></td>
    </tr>`;
  }).join('');

  $$('#revBody .rev-detail-btn').forEach(btn => btn.onclick = ev => {
    ev.stopPropagation();
    const row = all[+btn.dataset.i];
    if (!row) return;
    if (row.kind === 'action') showActionDetail(row.raw);
    else showRevDetail(row, rev);
  });
}

/** 单条投行评级行动明细 */
function showActionDetail(a) {
  let m = $('#revModal');
  if (!m) {
    m = document.createElement('div'); m.id = 'revModal'; m.className = 'modal-mask';
    m.innerHTML = `<div class="modal-box"><div class="modal-head"><h3 id="revModalTitle">评级行动明细</h3><button class="modal-close" id="revModalClose">×</button></div><div class="modal-body" id="revModalBody"></div></div>`;
    document.body.appendChild(m);
    $('#revModalClose').onclick = () => m.classList.remove('on');
    m.onclick = ev => { if (ev.target === m) m.classList.remove('on'); };
  }
  const cls = frActionClass(a.action);
  const dirTxt = { up: '上调 / 重申 / 首次覆盖', down: '下调', flat: '维持' }[cls] || (a.action || '—');
  const now = +a.ptNow, old = +a.ptOld;
  const chg = (now > 0 && old > 0) ? ((now / old - 1) * 100).toFixed(1) : null;
  const curr = (S.fr && S.fr.curr) || '';
  $('#revModalTitle').textContent = `${a.date} · ${esc(a.firm)}`;
  $('#revModalBody').innerHTML = `
    <p class="rev-modal-sum">评级行动：<b>${esc(a.action || '—')}</b>（${esc(dirTxt)}）；
    评级 <b>${esc(a.rating || '—')}</b>；目标价 <b>${old > 0 ? fmt(old, 2) + ' → ' : ''}${now > 0 ? fmt(now, 2) : '—'} ${esc(curr)}</b>${chg != null ? `（${chg > 0 ? '+' : ''}${chg}%）` : ''}。</p>
    <div class="tablewrap"><table class="mini">
      <thead><tr><th>机构</th><th>分析师</th><th>动作</th><th>评级</th><th class="num">目标价（前→后）</th><th class="num">调整</th></tr></thead>
      <tbody><tr>
        <td>${esc(a.firm)}</td><td>${esc(a.analyst || '—')}</td>
        <td>${esc(a.action || '—')}</td><td>${esc(a.rating || '—')}</td>
        <td class="num">${old > 0 ? fmt(old, 0) + ' → ' : ''}${now > 0 ? fmt(now, 0) : '—'}</td>
        <td class="num ${chg > 0 ? 'up' : chg < 0 ? 'down' : ''}">${chg == null ? '—' : (chg > 0 ? '+' : '') + chg + '%'}</td>
      </tr></tbody>
    </table></div>
    <p class="rev-modal-note">数据来源 stockanalysis.com 汇总的外资投行 / 港股大行评级行动。目标价为原始币种（${esc(curr)}），未做汇率折算。仅供研究参考。</p>`;
  m.classList.add('on');
}

function showRevDetail(e, rev) {
  const fy = revFy(rev), mName = revName(rev), mUnit = revUnit(rev);
  const isTarget = revMetric(rev) === 'target';
  let m = $('#revModal');
  if (!m) {
    m = document.createElement('div'); m.id = 'revModal'; m.className = 'modal-mask';
    m.innerHTML = `<div class="modal-box"><div class="modal-head"><h3 id="revModalTitle">研报明细</h3><button class="modal-close" id="revModalClose">×</button></div><div class="modal-body" id="revModalBody"></div></div>`;
    document.body.appendChild(m);
    $('#revModalClose').onclick = () => m.classList.remove('on');
    m.onclick = ev => { if (ev.target === m) m.classList.remove('on'); };
  }
  const up = e.dir === 'up';
  $('#revModalTitle').textContent = `${e.date} · ${up ? '上调' : '下调'} ${Math.abs(e.mag)}% · ${fy}`;
  const ds = (e.details || []).slice().sort((a, b) => Math.abs(b.delta || 0) - Math.abs(a.delta || 0));
  $('#revModalBody').innerHTML = `
    <p class="rev-modal-sum">${mName} <b>${fmt(e.before, 2)} → ${fmt(e.after, 2)} ${mUnit}</b>；
    ${e.up} 家上调 / ${e.dn} 家下调，共 ${e.orgs} 家机构参与本轮修正。</p>
    <div class="tablewrap"><table class="mini">
      <thead><tr><th>机构</th><th>日期</th><th class="num">本次${isTarget ? '目标价' : 'EPS 预测'}</th><th class="num">较上期</th><th>评级</th><th>${isTarget ? '评级 / 目标价行动' : '研报标题'}</th></tr></thead>
      <tbody>${ds.map(d => `<tr>
        <td>${esc(d.org)}</td><td class="muted">${esc(d.date)}</td>
        <td class="num">${fmt(d.eps, 2)}</td>
        <td class="num ${d.delta > 0 ? 'up' : d.delta < 0 ? 'down' : ''}">${d.delta == null ? '—' : (d.delta > 0 ? '+' : '') + d.delta + '%'}</td>
        <td>${esc(d.rating)}</td>
        <td class="rev-title" title="${esc(d.title)}">${esc(d.title)}</td>
      </tr>`).join('')}</tbody>
    </table></div>
    <p class="rev-modal-note">${isTarget
      ? `「较上期」为该机构本次目标价相对其上一条目标价的变化；首次覆盖或间隔过久则以修正前一致预期为基准。幅度为该轮行动把一致目标价均值推动的百分比。目标价来自${esc(rev.source || '东方财富机构评级')}，原始币种（港元 / 美元），未做汇率折算。`
      : `「较上期」为该机构本篇研报对 FY${fy} 的 EPS 预测，相对其上一篇同财年预测的变化；首次覆盖或间隔过久则以修正前一致预期为基准。幅度为该轮研报把一致预期均值推动的百分比。`}</p>`;
  m.classList.add('on');
}

/* ---------------- 海外投行 / 港股大行评级与目标价（服务端抓取） ---------------- */
function frActionClass(action) {
  const a = String(action || '').toLowerCase();
  if (/upgrad|reiterat|initiat|overweight|buy/.test(a)) return 'up';
  if (/downgrad|underweight|sell/.test(a)) return 'down';
  return 'flat';
}
function frRatingClass(rating) {
  const r = String(rating || '').toLowerCase();
  if (/strong buy|buy|overweight|outperform|add|accumulate/.test(r)) return 'buy';
  if (/sell|underweight|underperform|reduce/.test(r)) return 'sell';
  if (/hold|neutral|market|equal/.test(r)) return 'hold';
  return '';
}

function renderForeignRatings() {
  const block = $('#frBlock');
  if (!block) return;
  const fr = S.fr;
  const mkt = S.sym && S.sym.mkt;
  const isUS = mkt === 'US';
  const isHK = mkt === 'HK';

  // 无数据 / 非美股非港股：隐藏整块，避免干扰
  if (!fr || (!isUS && !isHK)) {
    block.style.display = 'none';
    if (S.frChart) { S.frChart.dispose(); S.frChart = null; }
    return;
  }
  block.style.display = '';

  const who = isHK ? '港股大行评级与目标价' : '海外投行评级与目标价';
  $('#frTitle').textContent = who + ' · ' + fr.ticker;
  const legend = $('#frLegend');
  if (legend) {
    legend.innerHTML = `<span><i style="background:var(--long)"></i>上调/重申</span><span><i style="background:var(--short)"></i>下调</span>
      <span class="muted" title="${esc(fr.source)}">来源：${esc(fr.source)} · 数据更新 ${esc(fr.updated || fr.docUpdated || '—')} · 目标价 ${esc(fr.curr)}</span>`;
  }
  // 脚注说明用静态 HTML（逐条评级行动已整合到上方事件表），币种在图例与 KPI 中标注

  // ---- KPI ----
  const summary = $('#frSummary');
  if (summary) {
    const tp = fr.tp || {};
    const rec = fr.recs && fr.recs.length ? fr.recs[fr.recs.length - 1] : null;
    const total = rec && rec.total ? rec.total : 0;
    const bull = rec ? (rec.strongBuy || 0) + (rec.buy || 0) : 0;
    const bear = rec ? (rec.sell || 0) + (rec.strongSell || 0) : 0;
    const bullPct = total ? Math.round(bull / total * 100) : null;
    // 目标价相对现价的隐含空间
    const px = S.q && S.q.price;
    const implied = (px && tp.avg) ? (tp.avg / px - 1) * 100 : null;
    const ic = implied == null ? 'var(--ink)' : implied >= 0 ? 'var(--long)' : 'var(--short)';
    summary.innerHTML = `
      <div class="rev-kpi"><span class="k">一致目标价 <span class="muted" style="font-size:11px">${esc(fr.curr)}</span></span><b>${fmt(tp.avg, 2)}</b></div>
      <div class="rev-kpi"><span class="k">目标价区间</span><b style="font-size:13px">${fmt(tp.low, 0)} – ${fmt(tp.high, 0)}</b></div>
      <div class="rev-kpi"><span class="k">隐含空间</span><b style="color:${ic}">${implied == null ? '—' : (implied >= 0 ? '+' : '') + fmt(implied, 1) + '%'}</b></div>
      <div class="rev-kpi"><span class="k">综合评级 <span class="muted" style="font-size:11px">近12月</span></span><b>${rec ? esc(rec.consensus || '—') : '—'} <span class="muted" style="font-size:11px">${total}家</span></b></div>
      <div class="rev-kpi"><span class="k">看多 / 看空</span><b><span style="color:var(--long)">${bull}</span> / <span style="color:var(--short)">${bear}</span>${bullPct == null ? '' : ` <span class="muted" style="font-size:11px">${bullPct}%</span>`}</b></div>`;
  }

  // ---- 一致目标价时序小图 ----
  const chartEl = $('#frChart');
  if (chartEl && fr.tpSeries && fr.tpSeries.length) {
    if (!S.frChart) S.frChart = echarts.init(chartEl, null, { renderer: 'canvas' });
    const dates = fr.tpSeries.map(p => p.date);
    const vals = fr.tpSeries.map(p => p.v);
    // 评级行动按日期聚合，映射到时序上标注
    const actByDate = {};
    (fr.actions || []).forEach(a => { if (a.date) (actByDate[a.date] || (actByDate[a.date] = [])).push(a); });
    const pts = fr.tpSeries.map((p, i) => {
      const acts = actByDate[p.date] || [];
      const hasUp = acts.some(a => frActionClass(a.action) === 'up' || (a.ptNow && a.ptOld && a.ptNow > a.ptOld));
      const hasDn = acts.some(a => frActionClass(a.action) === 'down' || (a.ptNow && a.ptOld && a.ptNow < a.ptOld));
      const color = hasUp ? '#c8322b' : hasDn ? '#1f8a5f' : null;
      return {
        value: vals[i],
        symbol: color ? 'triangle' : 'none', symbolSize: color ? 11 : 0,
        symbolRotate: hasDn && !hasUp ? 180 : 0,
        itemStyle: color ? { color, borderColor: '#fff', borderWidth: 1 } : undefined,
      };
    });
    S.frChart.setOption({
      animation: false,
      grid: { left: 52, right: 18, top: 18, bottom: 26 },
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: '#cbd2d9' } },
        backgroundColor: 'rgba(255,255,255,.97)', borderColor: '#e3e6ea', borderWidth: 1,
        textStyle: { color: '#101418', fontSize: 12 },
        formatter: pp => {
          const i = pp[0].dataIndex;
          let s = `<b>${dates[i]}</b><br/>一致目标价均值: <b>${fmt(vals[i], 2)} ${esc(fr.curr)}</b>`;
          const acts = actByDate[dates[i]] || [];
          acts.slice(0, 4).forEach(a => {
            const cls = frActionClass(a.action);
            const col = cls === 'up' ? '#a3322b' : cls === 'down' ? '#17724d' : '#6b7580';
            const pt = (a.ptNow && a.ptOld) ? ` · ${fmt(a.ptOld, 0)}→${fmt(a.ptNow, 0)}` : (a.ptNow ? ` · ${fmt(a.ptNow, 0)}` : '');
            s += `<br/><span style="color:${col}">${esc(a.firm)}: ${esc(a.action)}${pt}</span>`;
          });
          return s;
        },
      },
      xAxis: {
        type: 'category', data: dates, boundaryGap: false,
        axisLine: { lineStyle: { color: '#cbd2d9' } },
        axisLabel: { color: '#6b7580', fontSize: 10, hideOverlap: true, interval: Math.max(0, Math.floor(dates.length / 6)) },
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value', scale: true,
        axisLabel: { color: '#6b7580', fontSize: 10, formatter: v => fmt(v, 0) },
        splitLine: { lineStyle: { color: '#f2f4f6' } }, axisLine: { show: false }, axisTick: { show: false },
      },
      series: [{
        name: '一致目标价', type: 'line', data: pts, smooth: true, z: 2,
        lineStyle: { color: '#2b5f8a', width: 2 },
        areaStyle: { color: 'rgba(43,95,138,.07)' },
      }],
    }, true);
  }
  // 逐条评级行动已整合到「分析师预期修正」事件表，本区块只保留一致目标价变化图 + KPI
}

function tintPct(sel, p) {
  const el = $(sel);
  if (!el) return;
  el.style.color = p == null ? 'var(--ink)' : p <= 30 ? 'var(--short)' : p >= 70 ? 'var(--long)' : 'var(--ink)';
}

function peerLabel() {
  if (!S.peers) return '';
  const mk = { A: 'A股', HK: '港股', US: '美股' }[S.sym.mkt] || '';
  return mk + ' · ' + S.peers.label;
}

/** 画不出估值带时，给出具体原因 */
function bandWhy(isIndex, band) {
  if (S.err.val) return '估值序列不可用：' + S.err.val;
  if (S.err.hist) return '历史行情不可用：' + S.err.hist;
  if (!S.rows.length) return '历史数据加载中…';
  if (band) return '';
  const key = isIndex ? 'close' : METRIC[S.metric].key;
  const valid = S.rows.filter(r => r[key] > 0 && (isIndex || r[key] <= MAX_MULT)).length;
  if (valid === 0) return whyNotMetric();
  if (valid < 20) {
    return isIndex
      ? `所选区间只有 ${valid} 个${S.freq === 'w' ? '周' : '交易日'}的行情，样本不足`
      : `所选区间只有 ${valid} 个${S.freq === 'w' ? '周' : '交易日'}有正的未来基本面，画不出估值带`;
  }
  return whyNotMetric();
}

function renderBandLegend(isIndex, b) {
  const box = $('#bandLegend');
  if (!b) {
    box.innerHTML = `<span>${esc(bandWhy(isIndex, b))}</span>`;
    return;
  }
  const u = isIndex ? '' : 'x';
  const spanTxt = `${b.range.start.slice(0, 7)}~${b.range.end.slice(0, 7)}`;
  const sigTxt = S.sigma && b.z != null
    ? `<span style="color:#7950b8">μ±σ ${fmtM(b.sigma.lower)}~${fmtM(b.sigma.upper)}${u} · 当前 ${b.z >= 0 ? '+' : ''}${b.z.toFixed(2)}σ</span>`
    : '';
  const consTxt = (!isIndex && S.meta && S.meta.consensus)
    ? ` <span style="color:#a3322b" title="东财无该股财报：估值分母为当前 TradingView 一致预期的近似值，历史带只反映价格变化、不含财报台阶">共识近似</span>`
    : '';
  const frTxt = (!isIndex && S.frMark && S.fr && S.fr.actions && S.fr.actions.some(a => a.ptOld > 0 && a.ptNow > 0 && a.ptOld !== a.ptNow))
    ? ` <span title="空心 △ = 投行目标价调整：红=上调、绿=下调，只标有明确前后目标价变化的行动。与实心三角共存于同一天时用空心区分，避免重叠。悬停可看机构/评级/前后价/分析师">△ 投行调价</span>`
    : '';
  const revTxt = (!isIndex && S.frMark && S.rev && S.rev.events && S.rev.events.length)
    ? ` <span title="实心 ▲ = 一致预期大幅变动事件：红=上调、绿=下调。与空心三角共存于同一天时用实心区分，避免重叠。悬停可看各机构调整明细">▲ 预期修正</span>`
    : '';
  box.innerHTML = `
    <span><i style="background:#7950b8"></i>当前 ${fmtM(b.cur)}${u} · ${spanTxt} ${pctStr(b.percentile)}</span>
    ${isIndex ? '' : '<span><i style="background:#2b5f8a"></i>股价（左轴）</span>'}
    ${revTxt}${frTxt}
    <span>P90 ${fmtM(b.bands.p90)}${u}</span><span>P75 ${fmtM(b.bands.p75)}${u}</span>
    <span>P50 ${fmtM(b.bands.p50)}${u}</span><span>P25 ${fmtM(b.bands.p25)}${u}</span>
    <span>P10 ${fmtM(b.bands.p10)}${u}</span>
    ${sigTxt}
    <span style="color:#9aa4ae">${b.n} 个${S.freq === 'w' ? '周' : '交易日'}</span>${consTxt}`;
}

function whyNotMetric() {
  if (S.metric === 'pb') {
    if (S.sym.mkt === 'US') return '美股财报不提供逐期每股净资产，PB 估值带不可用';
    return '每股净资产缺失，PB 口径不可用';
  }
  if (!S.meta || !S.meta.hasFwd) return '缺少一致预期，无法折算未来十二个月基本面';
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

function renderBandChart(isIndex, b) {
  const el = $('#bandChart');
  if (!S.bandChart) S.bandChart = echarts.init(el, null, { renderer: 'canvas' });
  if (!b) {
    S.bandChart.setOption(emptyOption(bandWhy(isIndex, b)), true);
    return;
  }

  const dates = b.pts.map(p => p.date);
  const mult = b.pts.map(p => +p.m.toFixed(3));
  const price = b.pts.map(p => +p.close.toFixed(2));
  const bd = b.bands;
  const curData = Array(dates.length).fill(null);
  curData[dates.length - 1] = +b.cur.toFixed(3);

  const sMax = Math.max.apply(null, mult);
  const sMin = Math.min.apply(null, mult);
  // σ 开关打开时把 ±1σ 边界也纳入轴范围，避免虚线被裁掉
  const sg = S.sigma && b.std > 0 ? [b.sigma.lower, b.sigma.upper] : [];
  const rawLo = Math.min(bd.p10, b.cur, sMin, ...sg);
  const rawHi = Math.max(bd.p90, b.cur, sMax, ...sg);
  const pad = Math.max((rawHi - rawLo) * 0.06, Math.abs(rawHi) * 0.01, 1e-6);
  const sc = niceScale(rawLo - pad, rawHi + pad);
  const decimals = sc.step >= 1 ? (Number.isInteger(sc.step) ? 0 : 1) : sc.step >= 0.1 ? 1 : 2;

  const unit = isIndex ? '' : 'x';
  const curLabel = S.sym.cur;

  // 估值带是整段不变的，用 markArea 画（比 5 条堆叠面积线轻得多，日频几千个点也不卡）
  const area = (lo, hi, color) => [
    { yAxis: +lo.toFixed(4), itemStyle: { color } },
    { yAxis: +hi.toFixed(4) },
  ];

  // 两类标注（实心 ▲=一致预期修正、空心 △=投行调价）共用同一套日期映射，避免口径不一致：
  // 统一规范化为 YYYY-MM-DD，再落到「不晚于该日期的最近一个交易日」。
  const mapDay = raw => {
    const s = String(raw || '').slice(0, 10);
    if (!s) return null;
    for (let i = dates.length - 1; i >= 0; i--) if (dates[i] <= s) return { d: dates[i], idx: i };
    return null;
  };

  // 分析师预期修正事件：实心三角标在股价线上（不画竖直虚线）。
  // 与投行调价的空心三角共用同一个「预期调整」开关（S.frMark）统一显示 / 关闭。
  const revPoints = [], revOnDate = {}, revSeen = new Set();
  if (S.frMark && S.rev && S.rev.events && S.rev.events.length && !isIndex) {
    S.rev.events.forEach(e => {
      const m = mapDay(e.date);
      if (!m) return;
      const d = m.d;
      (revOnDate[d] || (revOnDate[d] = [])).push(e);   // 同一天全部明细都进 tooltip
      if (revSeen.has(d)) return;                       // 同一天只画一个三角，避免重叠
      revSeen.add(d);
      const up = e.dir === 'up';
      revPoints.push({
        coord: [d, price[m.idx]], symbol: 'triangle',
        symbolRotate: up ? 0 : 180, symbolSize: 12,
        itemStyle: { color: up ? '#c8322b' : '#1f8a5f', borderColor: '#fff', borderWidth: 1 },
      });
    });
  }

  // 外资投行目标价调整：只标注「有明确前值→新值且确实发生变化」的行动（红=上调 / 绿=下调）。
  // 用空心三角标在股价线上，与修正事件的实心三角区分；无前值 / 无目标价 / 目标价不变的行动不标，避免噪音。
  const frPoints = [], frOnDate = {}, frSeen = new Set();
  if (S.frMark && S.fr && S.fr.actions && S.fr.actions.length && !isIndex) {
    S.fr.actions.forEach(a => {
      // 必须同时有前值和新值、且两者不等，才算一次真正的「目标价调整」
      if (!(a.ptOld > 0) || !(a.ptNow > 0) || a.ptOld === a.ptNow) return;
      const m = mapDay(a.date);
      if (!m) return;
      const d = m.d;
      (frOnDate[d] || (frOnDate[d] = [])).push(a);       // 同一天全部明细都进 tooltip
      if (frSeen.has(d)) return;                         // 同一天只画一个三角
      frSeen.add(d);
      const up = a.ptNow > a.ptOld;
      frPoints.push({
        coord: [d, price[m.idx]], symbol: 'triangle',
        symbolRotate: up ? 0 : 180, symbolSize: 12,
        itemStyle: { color: '#fff', borderColor: up ? '#c8322b' : '#1f8a5f', borderWidth: 1.8 },
      });
    });
  }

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
          if (p.value == null || p.seriesName === '当前') return;
          if (p.seriesName === '股价') s += `${p.marker}股价: <b>${fmt(p.value)} ${curLabel}</b><br/>`;
          else s += `${p.marker}${p.seriesName}: <b>${fmtM(p.value)}${unit}</b><br/>`;
        });
        // 一致预期修正事件（实心 ▲）：与投行调价一样展示完整明细
        const evs = revOnDate[dates[i]];
        if (evs) evs.slice(0, 8).forEach(e => {
          const up = e.dir === 'up';
          s += `<span style="color:${up ? '#a3322b' : '#17724d'}">▲ 分析师${up ? '上调' : '下调'}${revName(S.rev)} ${Math.abs(e.mag)}%（${e.up}↑/${e.dn}↓ · ${e.orgs}家）</span><br/>`;
          (e.details || []).slice(0, 8).forEach(dt => {
            const dOrg = esc(dt.org || '机构');
            const dRating = dt.rating ? ` · ${esc(dt.rating)}` : '';
            const dDelta = (dt.delta != null) ? ` ${dt.delta > 0 ? '+' : ''}${dt.delta}%` : '';
            s += `<span style="margin-left:12px;color:#6b7580;font-size:11px">${dOrg}${dRating}${dDelta}</span><br/>`;
          });
        });
        if (evs && evs.length > 8) s += `<span class="muted">… 另有 ${evs.length - 8} 项修正</span><br/>`;
        // 外资投行目标价调整（空心 △，仅有明确前后值变化的行动）——展示完整调整细节
        const frs = frOnDate[dates[i]];
        if (frs) {
          const cc = (S.fr && S.fr.curr) || '';
          frs.slice(0, 8).forEach(a => {
            const up = a.ptNow > a.ptOld;
            const pct = a.ptOld > 0 ? ((a.ptNow / a.ptOld - 1) * 100) : null;
            const chg = pct == null ? '' : ` ${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
            const pt = `${fmt(a.ptOld, 0)}→${fmt(a.ptNow, 0)}`;
            const action = a.action ? ` · ${esc(a.action)}` : '';
            const rating = a.rating ? ` · ${esc(a.rating)}` : '';
            const analyst = a.analyst ? `<br/><span style="margin-left:12px;color:#6b7580;font-size:11px">分析师 ${esc(a.analyst)}</span>` : '';
            s += `<span style="color:${up ? '#a3322b' : '#17724d'}">△ 投行${up ? '上调' : '下调'}目标价 · ${esc(a.firm)}${action}${rating}<br/>`
              + `<span style="margin-left:12px">${pt} ${esc(cc)}${chg}${analyst}</span></span><br/>`;
          });
          if (frs.length > 8) s += `<span class="muted">… 另有 ${frs.length - 8} 家</span><br/>`;
        }
        // 当前位置的估值处于均值上下几个标准差
        if (S.sigma && b.std > 0) {
          const atLast = i === dates.length - 1;
          const mv = atLast ? b.cur : +mult[i];
          const z = (mv - b.mean) / b.std;
          s += `<span style="color:#7950b8">当前估值 ${z >= 0 ? '+' : ''}${z.toFixed(2)}σ`
            + `（均值 ${fmtM(b.mean)}${unit} · σ ${fmtM(b.std)}${unit}）</span><br/>`;
        }
        return s;
      },
    },
    xAxis: {
      type: 'category', data: dates, boundaryGap: false,
      axisLine: { lineStyle: { color: '#cbd2d9' } },
      axisLabel: {
        color: '#6b7580', fontSize: 10, hideOverlap: true,
        interval: Math.max(0, Math.floor(dates.length / 8)),
        showMinLabel: false,
        formatter: v => dates.length > 500 ? String(v).slice(2, 7) : v,
      },
      splitLine: { show: false },
    },
    yAxis: [
      {
        type: 'value', scale: true, position: 'left',
        name: isIndex ? '点位' : '股价 ' + curLabel,
        nameTextStyle: { color: '#2b5f8a', fontSize: 11, align: 'left' },
        axisLabel: { color: '#2b5f8a', fontSize: 10, formatter: v => fmtM(v) },
        splitLine: { lineStyle: { color: '#f2f4f6' } },
        axisLine: { show: false }, axisTick: { show: false },
      },
      {
        type: 'value', position: 'right', scale: true,
        name: isIndex ? '' : (METRIC[S.metric].axis + ' (右轴)'),
        nameTextStyle: { color: '#7950b8', fontSize: 11, align: 'right' },
        min: isIndex ? undefined : sc.min, max: isIndex ? undefined : sc.max,
        interval: isIndex ? undefined : sc.step,
        axisLabel: { color: '#7950b8', fontSize: 10, formatter: v => fmt(v, decimals) + unit },
        splitLine: { show: false },
        axisLine: { show: false }, axisTick: { show: false },
      },
    ],
    series: [
      {
        name: isIndex ? '指数点位' : METRIC[S.metric].axis, type: 'line', symbol: 'none', smooth: true,
        yAxisIndex: isIndex ? 0 : 1, data: mult, z: 2,
        lineStyle: { color: '#7950b8', width: 1.8 },
        markArea: {
          silent: true,
          data: [
            ...(S.sigma && b.std > 0 ? [area(b.sigma.lower, b.sigma.upper, 'rgba(121,80,184,.07)')] : []),
          ],
        },
        markLine: {
          silent: true, symbol: 'none',
          data: [
            { yAxis: +bd.p50.toFixed(4), lineStyle: { color: '#9aa4ae', width: 1.2, type: 'dashed' }, label: { show: false } },
            ...(S.sigma && b.std > 0 ? [
              { yAxis: +b.sigma.upper.toFixed(4), name: '+1σ', lineStyle: { color: 'rgba(121,80,184,.55)', width: 1.2, type: 'dashed' }, label: { show: true, formatter: '+1σ', position: 'insideEndTop', color: '#7950b8', fontSize: 10 } },
              { yAxis: +b.sigma.lower.toFixed(4), name: '-1σ', lineStyle: { color: 'rgba(121,80,184,.55)', width: 1.2, type: 'dashed' }, label: { show: true, formatter: '-1σ', position: 'insideEndBottom', color: '#7950b8', fontSize: 10 } },
            ] : []),
          ],
        },
      },
      {
        name: '股价', type: 'line', symbol: 'none', smooth: true, yAxisIndex: 0, data: price, z: 4,
        lineStyle: { color: '#2b5f8a', width: 1.6, opacity: isIndex ? 0 : 1 },
        areaStyle: isIndex ? undefined : { color: 'rgba(43,95,138,.05)' },
        markPoint: (revPoints.length || frPoints.length) ? { data: revPoints.concat(frPoints), silent: true } : undefined,
      },
      {
        name: '当前', type: 'scatter', symbolSize: 11, yAxisIndex: isIndex ? 0 : 1, data: curData, z: 6,
        itemStyle: { color: '#7950b8', borderColor: '#fff', borderWidth: 2 },
      },
    ],
    // 首帧给动画，之后的刷新（渐进首屏 / 拖动区间）不再重播，避免同一张图反复「长出来」
    animation: !S.bandPainted,
  }, true);
  S.bandPainted = true;
}

/* ---------------- 单期同比（EPS / 营收） ---------------- */
function yoyPanel(kind) {
  const isRev = kind === 'rev';
  if (!isRev && !S.epsChart) S.epsChart = echarts.init($('#epsChart'), null, { renderer: 'canvas' });
  if (isRev && !S.revChart) S.revChart = echarts.init($('#revChart'), null, { renderer: 'canvas' });
  return {
    chart: isRev ? S.revChart : S.epsChart,
    legend: isRev ? '#revLegend' : '#epsLegend',
    box: isRev ? '#revFwd' : '#epsFwd',
    val: isRev ? 'rev' : 'eps',
    yoy: isRev ? 'yoyRev' : 'yoy',
    name: isRev ? '营收' : 'EPS',
    p: S.eps,
  };
}

function renderYoY(kind) {
  const cfg = yoyPanel(kind);
  const p = cfg.p;
  const chart = cfg.chart;
  const box = $(cfg.box);

  if (!p || !p.list.length) {
    chart.setOption(emptyOption(S.sym.kind === 'index' ? '指数没有财报，不适用' : (S.err.eps ? '财报数据不可用：' + S.err.eps : '财报数据不可用')), true);
    $(cfg.legend).textContent = '';
    if (box) box.innerHTML = '';
    return;
  }

  const vkey = cfg.val, ykey = cfg.yoy;
  // 两张图各用各的预期：某个口径缺共识时不要在图尾留一根空柱
  const fwdList = p.fwd.filter(f => f[vkey] != null);
  const all = p.list.concat(fwdList);
  const labels = all.map(x => x.label);
  const raw = all.map(x => (x[ykey] == null ? null : x[ykey] * 100));
  const nAct = p.list.length;

  // 基数极低时同比会爆到几千 %（长和 2026H1 就是），直接画会把整张图压扁，超出量程的柱截断显示
  const mags = raw.filter(v => v != null).map(Math.abs).sort((a, b) => a - b);
  const p90 = mags.length ? mags[Math.floor((mags.length - 1) * 0.9)] : 100;
  const CAP = Math.max(100, Math.min(300, Math.ceil(p90 / 50) * 50));
  const clip = v => (v == null ? null : Math.max(-CAP, Math.min(CAP, v)));

  // 纵轴留 12% 余量：柱子正好顶到轴顶时，柱顶的数值标签会被裁掉（营收图 +10% 就踩过这个坑）
  const clipped = raw.filter(v => v != null).map(clip);
  const hi = Math.max(0, ...clipped), lo = Math.min(0, ...clipped);
  const pad = Math.max(4, (hi - lo) * 0.12);
  // 刻度取整：不取整会出现 -51% / -38% 这种刻度和不对齐的网格线
  const rough = Math.max(1, (hi - lo + 2 * pad) / 5);
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const nr = rough / mag;
  const yStep = (nr <= 1 ? 1 : nr <= 2 ? 2 : nr <= 2.5 ? 2.5 : nr <= 5 ? 5 : 10) * mag;
  const yMax = Math.ceil((hi + pad) / yStep) * yStep;
  const yMin = lo < 0 ? Math.floor((lo - pad) / yStep) * yStep : 0;

  const data = raw.map((v, i) => {
    const est = i >= nAct;
    const up = v != null && v >= 0;
    const base = up ? '#c8322b' : '#1f8a5f';
    const over = v != null && Math.abs(v) > CAP;
    return {
      value: clip(v),
      itemStyle: est
        ? { color: up ? 'rgba(200,50,43,.28)' : 'rgba(31,138,95,.28)', borderColor: base, borderWidth: 1.2, borderType: 'dashed', borderRadius: [3, 3, 0, 0] }
        : { color: base, borderRadius: [3, 3, 0, 0] },
      label: {
        show: true,
        position: v != null && v >= 0 ? 'top' : 'bottom',
        formatter: v == null ? '' : (over ? (v > 0 ? '>' : '<') : (v > 0 ? '+' : '')) + Math.round(clip(v)) + '%',
        color: up ? '#a52a24' : '#17724d',
        fontSize: 10,
        fontWeight: est ? 500 : 600,
      },
    };
  });

  // 季度标签一个都不能少：hideOverlap 会在窄视口悄悄丢掉某些标签
  // （9988.HK 就曾在用户窗口里把 2026Q3 藏掉，轴上直接 2026Q2 → 2026Q4）。
  // 改成旋转 + 留足底部空间，宁可挤一点也不隐藏季度。
  const dense = labels.length > 10;
  chart.setOption({
    animation: false,
    grid: { left: 48, right: 16, top: 30, bottom: dense ? 62 : 34 },
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' },
      backgroundColor: 'rgba(255,255,255,.97)', borderColor: '#e3e6ea', borderWidth: 1,
      textStyle: { color: '#101418', fontSize: 12 },
      formatter: pp => {
        const i = pp[0].dataIndex, x = all[i];
        const kindTxt = i >= nAct ? (x.derived ? '推算' : '一致预期') : '实际';
        const val = x[vkey];
        const fy = (x.fyLabel && p.fye !== 12) ? ` <span style="color:#8a94a0">${x.fyLabel}</span>` : '';
        return `<b>${x.label}</b>${fy}　<span style="color:#8a94a0">${kindTxt}</span><br/>`
          + `${cfg.name} ${vkey === 'rev' ? bigNum(val) : fmt(val, 3)} ${esc(p.cur || '')}<br/>`
          + `同比 <b>${x[ykey] == null ? '—' : pctSign(x[ykey])}</b>`
          + (raw[i] != null && Math.abs(raw[i]) > CAP ? '<br/><span style="color:#8a94a0">柱子已截断显示</span>' : '');
      },
    },
    xAxis: {
      type: 'category', data: labels,
      axisLine: { lineStyle: { color: '#cbd2d9' } },
      axisLabel: { color: '#6b7580', fontSize: 10, interval: 0, rotate: dense ? 40 : 0, hideOverlap: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value', min: yMin, max: yMax, interval: yStep,
      axisLabel: { color: '#6b7580', fontSize: 10, formatter: v => v + '%' },
      splitLine: { lineStyle: { color: '#eef1f4' } },
      axisLine: { show: false }, axisTick: { show: false },
    },
    series: [{
      type: 'bar', data, barMaxWidth: 30,
      markLine: { symbol: 'none', silent: true, data: [{ yAxis: 0, lineStyle: { color: '#cbd2d9', width: 1 } }], label: { show: false } },
    }],
  }, true);

  $(cfg.legend).innerHTML = `
    <span><i style="background:#c8322b"></i>同比增长</span>
    <span><i style="background:#1f8a5f"></i>同比下降</span>
    <span><i style="background:rgba(200,50,43,.28);border:1px dashed #c8322b"></i>虚线 = 一致预期${fwdList.length ? '（' + fwdList.length + ' 期' + (fwdList.some(f => f.derived) ? '，含推算' : '') + '）' : '（暂无共识）'}</span>`;

  if (box) {
    const showFy = p.fye !== 12;
    const head = `<thead><tr><th>预期期间</th>${showFy ? '<th>财年</th>' : ''}`
      + `<th class="num">${cfg.name}（${esc(p.cur || '')}）</th><th class="num">同比</th><th>来源</th></tr></thead>`;
    // 该口径有值的期才进表；缺的那期用一行小字说明，既不整表消失、也不留一整行「—」
    const rows = p.fwd.filter(f => f[vkey] != null);
    const gap = p.fwd.length - rows.length;
    box.innerHTML = rows.length ? `<table class="mini">${head}<tbody>${rows.map(f => `<tr>
        <td>${esc(f.label)}</td>
        ${showFy ? `<td class="muted">${esc(f.fyLabel || '')}</td>` : ''}
        <td class="num">${vkey === 'rev' ? bigNum(f[vkey]) : fmt(f[vkey], 3)}</td>
        <td class="num ${f[ykey] == null ? '' : f[ykey] >= 0 ? 'up' : 'down'}">${f[ykey] == null ? '—' : pctSign(f[ykey])}</td>
        <td class="muted">${f.src === 'fy' ? '年度共识推算' : f.derived ? '半年共识推算' : 'TradingView 共识'}</td>
      </tr>`).join('')}</tbody></table>`
      : `<div class="fwd-empty">TradingView 暂无该口径的一致预期，图上只画实际值</div>`;
    if (rows.length && gap > 0) {
      box.insertAdjacentHTML('beforeend', `<div class="fwd-note">另有 ${gap} 期只有另一口径的共识，未列入本表</div>`);
    }
  }
}

/* ---------------- 同业表 ---------------- */
function renderTable(isIndex) {
  const body = $('#tableBody');
  const p = S.peers;
  $('#tableTitle').textContent = isIndex ? '同业对比' : '同业对比 · ' + peerLabel();
  $('#thPe').textContent = '前瞻 P/E';
  $('#thPs').textContent = '前瞻 P/S';
  $('#thPct').textContent = (S.metric === 'ps' ? 'P/S' : S.metric === 'pb' ? 'PB' : 'P/E') + ' 5年分位';

  if (isIndex) {
    body.innerHTML = '<tr><td colspan="9" class="loading">指数没有同业横截面，输入个股代码查看对比</td></tr>';
    syncSortHeaders();
    return;
  }
  if (!p || !p.list.length) {
    body.innerHTML = `<tr><td colspan="9" class="loading">${S.err.peer ? '同业数据不可用：' + esc(S.err.peer) : '同业样本不足'}</td></tr>`;
    syncSortHeaders();
    return;
  }

  // 先按当前排序键构造带派生字段的行
  const rows = p.list.map(x => {
    const live = S.peerLive && S.peerLive[x.key];
    const nm = (live && live.name) || x.name;
    const px = (live && live.price != null) ? live.price : x.close;
    const pe = ntmPeOf(x);
    const ps = ntmPsOf(x);
    const st = S.peerStats && S.peerStats[x.key];
    const pct = st ? (S.metric === 'ps' ? st.pctPs : S.metric === 'pb' ? st.pctPb : st.pctPe) : null;
    const growth = peerGrowth(x);            // 下一财年 EPS 增速（%）
    const peg = (pe && growth && growth > 0) ? pe / growth : null;
    return { x, nm, px, pe, ps, pct, growth, peg, code: shortCode(x.tv) };
  });

  const medPe = quantile(rows.map(r => r.pe).filter(v => v).sort((a, b) => a - b), .5);
  const { key, dir } = S.tableSort;
  const pick = r => key === 'code' ? r.code : key === 'name' ? r.nm : key === 'price' ? r.px
    : key === 'mcap' ? (r.x.mcap || 0) : key === 'pe' ? r.pe : key === 'ps' ? r.ps
    : key === 'pct' ? r.pct : key === 'peg' ? r.peg : (r.x.mcap || 0);
  rows.sort((a, b) => {
    let va = pick(a), vb = pick(b);
    const na = va == null || (typeof va === 'number' && !isFinite(va));
    const nb = vb == null || (typeof vb === 'number' && !isFinite(vb));
    if (na && nb) return 0;
    if (na) return 1;   // 空值始终排最后
    if (nb) return -1;
    if (typeof va === 'string' || typeof vb === 'string') {
      va = String(va); vb = String(vb);
      return va.localeCompare(vb, 'zh-CN') * dir;
    }
    return (va - vb) * dir;
  });

  body.innerHTML = rows.map((r, i) => {
    const cls = r.pe == null || !medPe ? '' : r.pe / medPe - 1 <= -0.2 ? 'low' : r.pe / medPe - 1 >= 0.2 ? 'high' : 'mid';
    const pegCls = r.peg == null ? '' : r.peg < 1 ? 'low' : r.peg > 2 ? 'high' : 'mid';
    return `<tr data-tv="${esc(r.x.tv)}" data-key="${esc(r.x.key)}" class="${r.x.isSelf ? 'on' : ''}">
      <td class="num">${i + 1}</td>
      <td class="code">${esc(r.code)}</td>
      <td class="name" title="${esc(r.nm)}">${esc(r.nm)}</td>
      <td class="num">${fmt(r.px)}</td>
      <td class="num">${mcapStr(r.x.mcap)}</td>
      <td class="num td-mult"><span class="pct ${cls}">${r.pe ? fmtM(r.pe) : '—'}</span></td>
      <td class="num">${r.ps ? fmtM(r.ps) : '—'}</td>
      <td class="num td-pct" data-pct="${r.x.key}" style="${r.pct == null ? '' : r.pct <= 30 ? 'color:var(--short)' : r.pct >= 70 ? 'color:var(--long)' : ''}">${r.pct == null ? '<span class="muted">…</span>' : pctStr(r.pct)}</td>
      <td class="num td-peg"><span class="pct ${pegCls}" title="${r.growth == null ? '缺少一致预期 EPS 或财报 EPS，无法计算' : r.growth <= 0 ? `EPS 增速 ${pctSign(r.growth / 100)}：负增长时 PEG 没有意义` : 'EPS 增速 ' + pctSign(r.growth / 100)}">${r.peg == null ? (r.growth != null && r.growth <= 0 ? '<span class="muted">负增长</span>' : '—') : fmt(r.peg, 2)}</span></td>
    </tr>`;
  }).join('');

  $$('#tableBody tr[data-tv]').forEach(r => r.onclick = () => {
    const sym = symFromTv(r.dataset.tv);
    if (sym) load(sym);
  });
  syncSortHeaders();
}

/**
 * 下一财年 EPS 增速（%）：下一财年一致预期 EPS ÷ 基数 − 1。
 *
 * 基数优先取「上一个完整财年的实际 EPS」（TV 的 earnings_per_share_diluted_fy），
 * 因为 next_fy 是尚未披露的那个财年，用 TTM 当基数会把这个财年已过去的季度重复算进去，
 * 增速被系统性压低到 0 附近甚至转负（银行股尤其明显，PEG 会整列消失）。
 */
function peerGrowth(x) {
  if (!(x.fyEps > 0)) return null;
  const base = x.epsFy > 0 ? x.epsFy : (x.epsT > 0 ? x.epsT : null);
  if (!base) return null;
  const g = (x.fyEps / base - 1) * 100;
  return isFinite(g) ? g : null;
}

/** 表头排序状态同步：高亮当前排序列与方向 */
function syncSortHeaders() {
  $$('#stockTable th.sortable').forEach(th => {
    th.classList.toggle('asc', th.dataset.sort === S.tableSort.key && S.tableSort.dir === 1);
    th.classList.toggle('desc', th.dataset.sort === S.tableSort.key && S.tableSort.dir === -1);
  });
}

/** 表头点击排序：同列再次点击切换方向，换列默认按该列类型给一个合理初始方向 */
function bindTableSort() {
  $$('#stockTable th.sortable').forEach(th => {
    th.onclick = () => {
      const key = th.dataset.sort;
      if (S.tableSort.key === key) S.tableSort.dir *= -1;
      else S.tableSort = { key, dir: (key === 'code' || key === 'name') ? 1 : -1 };
      renderTable(!!(S.sym && S.sym.kind === 'index'));
    };
  });
}

/** 同业的前瞻倍数：现价 ÷ 下一个财年一致预期（与主图同一口径） */
function ntmPeOf(x) {
  if (!x.close || !(x.fyEps > 0)) return null;
  return x.close / x.fyEps;
}

function ntmPsOf(x) {
  if (!x.mcap || !(x.fyRev > 0)) return null;
  return x.mcap / x.fyRev;
}

/** 逐只补历史分位：并发 6，边算边填 */
async function fillPeerStats() {
  const p = S.peers;
  if (!p || !p.list.length) return;
  const token = S.sym && S.sym.code;
  S.peerStats = {};
  const EX2TX = { NASDAQ: 'OQ', NYSE: 'N', AMEX: 'AM', OTC: 'PK' };
  const jobs = p.list.map(x => async () => {
    if (token !== (S.sym && S.sym.code)) return;
    const sym = symFromTv(x.tv);
    if (!sym) return;
    const [ex, code] = String(x.tv).split(':');
    const q = { price: x.close, tvTicker: EX2TX[ex] ? code + '.' + EX2TX[ex] : null };
    const fund = { mcap: x.mcap, close: x.close, epsT: x.epsT, revT: x.revT, fyEps: x.fyEps, fyRev: x.fyRev };
    try {
      const st = await Live.peerStats(sym, q, fund);
      if (token !== (S.sym && S.sym.code)) return;
      S.peerStats[x.key] = st;
      const cell = document.querySelector(`[data-pct="${x.key}"]`);
      if (cell) {
        const v = S.metric === 'ps' ? st.pctPs : S.metric === 'pb' ? st.pctPb : st.pctPe;
        cell.textContent = v == null ? '—' : pctStr(v);
        cell.style.color = v == null ? '' : v <= 30 ? 'var(--short)' : v >= 70 ? 'var(--long)' : '';
      }
    } catch (e) {
      const cell = document.querySelector(`[data-pct="${x.key}"]`);
      if (cell) { cell.textContent = '—'; cell.title = e.message || '无财报数据'; }
    }
  });

  let i = 0;
  /**
   * 同业分位是逐只拉财报算出来的（30+ 只、每只两个请求），整批跑完要好几秒。
   * 以前只在全部结束后通知一次，分析工具区会长时间停在「正在计算…」。
   * 这里做 400ms 去抖：凑够一批就先画，后面的再补，图表能提前几秒出来。
   */
  let peersTimer = null;
  const nudge = () => {
    if (peersTimer) return;
    peersTimer = setTimeout(() => {
      peersTimer = null;
      if (token !== (S.sym && S.sym.code)) return;
      if (window.Features) { try { Features.onPeers(token); } catch (e) { /* 忽略 */ } }
    }, 400);
  };
  const worker = async () => { while (i < jobs.length) { const k = i++; await jobs[k](); nudge(); } };
  await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
  if (peersTimer) { clearTimeout(peersTimer); peersTimer = null; }
  if (token !== (S.sym && S.sym.code)) return;
  if (window.Features) { try { Features.onPeers(token); } catch (e) { /* 扩展模块异常不影响主流程 */ } }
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
  syncChipHighlight();
}

/** 当前标的若在某组快捷样本里，高亮对应 chip；切换指数分组 / 载入新标的后都要调 */
function syncChipHighlight() {
  const code = S.sym && S.sym.code;
  $$('#chips .chip').forEach(ch => ch.classList.toggle('on', ch.dataset.code === code));
}

document.addEventListener('DOMContentLoaded', init);
