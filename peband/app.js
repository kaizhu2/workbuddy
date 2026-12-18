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

/** UI 状态持久化：区间滑块、σ 开关、口径、频率、主图模式、标的代码都记住 */
const UI_KEY = 'pb.ui.v1';
const WATCH_KEY = 'pb.watchlist.v1';
function loadUI() {
  try { return JSON.parse(localStorage.getItem(UI_KEY)) || {}; } catch (e) { return {}; }
}
function saveUI() {
  try {
    localStorage.setItem(UI_KEY, JSON.stringify({
      rs: S.rs, re: S.re, sigma: S.sigma, metric: S.metric, freq: S.freq,
      frMark: S.frMark, bandMode: S.bandMode, symbol: S.sym && S.sym.code,
    }));
  } catch (e) { /* 配额满就算了 */ }
  syncURL();
}
function loadWatchlist() {
  try {
    const arr = JSON.parse(localStorage.getItem(WATCH_KEY));
    if (Array.isArray(arr)) return arr;
  } catch (e) {}
  return [
    { code: '0700.HK', name: '腾讯控股' },
    { code: '1211.HK', name: '比亚迪股份' },
    { code: 'NVDA', name: '英伟达' },
    { code: '600519.SH', name: '贵州茅台' },
  ];
}
function saveWatchlist(list) {
  try { localStorage.setItem(WATCH_KEY, JSON.stringify(list)); } catch (e) {}
}
function isDark() {
  return document.documentElement.getAttribute('data-theme') === 'dark';
}
function chartTheme() {
  const dk = isDark();
  return {
    dk,
    tipBg: dk ? 'rgba(24,31,38,.96)' : 'rgba(255,255,255,.97)',
    tipBorder: dk ? '#2b3541' : '#e3e6ea',
    tipText: dk ? '#e6edf3' : '#101418',
    axisLine: dk ? '#334150' : '#cbd2d9',
    axisText: dk ? '#8b98a6' : '#6b7580',
    splitLine: dk ? '#232c36' : '#f0f2f5',
    muted: dk ? '#7d8a98' : '#9aa4ae',
    priceColor: dk ? '#6fa8d6' : '#2b5f8a',
    multColor: dk ? '#a98be0' : '#7950b8',
  };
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
    if (S.bandMode !== 'mult') q.set('bmode', S.bandMode); else q.delete('bmode');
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
  bandMode: 'mult', // 'mult' (倍数分位) | 'river' (经典股价估值带)
  rs: 50,           // 起始滑块百分比 0~100（0=窗口最早，100=最新）
  re: 100,          // 结束滑块百分比
  sigma: false,     // 是否显示 ±1σ 区间
  freq: 'd',        // d | w
  q: null,
  fund: null,
  rows: [],
  meta: null,
  eps: null,
  rev: null,        // 分析师预期修正（研报一致预期 EPS + 修正事件）
  frMark: true,     // 是否在主图股价线上标注方向三角
  fr: null,         // 海外投行评级/目标价（服务端抓取静态 JSON）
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
  revConsChart: null,
  bandPainted: false,
  tableSort: { key: 'mcap', dir: -1 },
  watchlist: [],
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
  S.watchlist = loadWatchlist();
  if (typeof ui.rs === 'number') S.rs = Math.max(0, Math.min(100, ui.rs));
  if (typeof ui.re === 'number') S.re = Math.max(0, Math.min(100, ui.re));
  if (S.rs >= S.re) { S.rs = Math.max(0, S.re - 20); }
  if (typeof ui.sigma === 'boolean') S.sigma = ui.sigma;
  if (ui.metric && METRIC[ui.metric]) S.metric = ui.metric;
  if (ui.freq === 'w' || ui.freq === 'd') S.freq = ui.freq;
  if (ui.bandMode === 'river' || ui.bandMode === 'mult') S.bandMode = ui.bandMode;
  if (typeof ui.frMark === 'boolean') S.frMark = ui.frMark;

  bindUI();
  bindTableSort();
  if (window.Features) Features.init();
  renderChips();

  // 立即预热 Yahoo Finance 一致预期缓存 + 更新时间元数据
  Live.loadYfConsensus();
  Live.yfMeta().then(m => {
    if (m && m.generated_at) {
      const stp = document.querySelector('header .upd-stamp b');
      if (stp && (!stp.textContent || stp.textContent === '—')) stp.textContent = m.generated_at;
    }
  });

  // 夜间模式 / 涨跌色切换时重绘图表以同步网格线与 Tooltip 背景
  try {
    new MutationObserver(() => { if (S.sym && S.q) renderDetail(); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  } catch (e) {}
  window.addEventListener('hkdesk:colormode', () => { if (S.sym && S.q) renderDetail(); });

  const qs = new URLSearchParams(location.search);
  if (qs.get('view') === 'theme') switchView('theme');
  if (qs.get('freq')) S.freq = qs.get('freq') === 'w' ? 'w' : 'd';
  if (qs.get('bmode') === 'river' || qs.get('bmode') === 'mult') S.bandMode = qs.get('bmode');
  if (qs.get('sigma') != null) S.sigma = qs.get('sigma') === '1';
  if (qs.get('metric') && METRIC[qs.get('metric')]) S.metric = qs.get('metric');
  if (qs.get('frMark') != null) S.frMark = qs.get('frMark') === '1';
  if (qs.get('rs') != null) S.rs = Math.max(0, Math.min(100, +qs.get('rs') || 0));
  if (qs.get('re') != null) S.re = Math.max(0, Math.min(100, +qs.get('re') || 100));
  if (S.rs >= S.re) { S.rs = Math.max(0, S.re - 20); }
  syncTabs();
  syncRangeUI();

  // 首次访问默认载入腾讯控股（0700.HK），让页面即刻呈现完整估值带
  const target = qs.get('symbol') || ui.symbol || '0700.HK';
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

  $$('#bandModeTabs button').forEach(b => b.onclick = () => {
    S.bandMode = b.dataset.mode;
    syncTabs();
    saveUI();
    const isIndex = !!(S.sym && S.sym.kind === 'index'), band = activeBand();
    renderBandLegend(isIndex, band);
    renderBandChart(isIndex, band);
  });

  // 快捷时间窗口预设（1Y / 3Y / 5Y / 10Y）
  $$('#rangePresets button').forEach(b => b.onclick = () => {
    const y = +b.dataset.y || 5;
    S.re = 100;
    S.rs = Math.max(0, Math.round(100 - (y / SPAN_YEARS) * 100));
    syncRangeUI();
    saveUI();
    buildBands();
    renderDetail();
  });

  // 收藏自选按钮
  const star = $('#starBtn');
  if (star) star.onclick = () => {
    if (!S.sym) return;
    const idx = S.watchlist.findIndex(x => x.code === S.sym.code);
    if (idx >= 0) {
      S.watchlist.splice(idx, 1);
      toast('已从自选移除 ' + S.sym.code);
    } else {
      S.watchlist.unshift({ code: S.sym.code, name: S.sym.name || S.sym.code });
      toast('已加入自选 ' + S.sym.code);
    }
    saveWatchlist(S.watchlist);
    syncStarBtn();
    const activeTab = ($('#indexTabs button.on') || {}).dataset?.index;
    if (activeTab === 'watch') renderChips('watch');
  };

  // 导出 PNG / CSV
  const pngBtn = $('#exportPngBtn');
  if (pngBtn) pngBtn.onclick = () => {
    if (!S.bandChart || !S.sym) { toast('暂无可导出的图表'); return; }
    try {
      const url = S.bandChart.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: isDark() ? '#181f26' : '#ffffff' });
      const a = document.createElement('a');
      a.href = url;
      a.download = `${S.sym.code}_${S.metric}_${S.bandMode}_${new Date().toISOString().slice(0, 10)}.png`;
      a.click();
    } catch (e) { toast('导出图表失败'); }
  };
  const csvBtn = $('#exportCsvBtn');
  if (csvBtn) csvBtn.onclick = () => {
    const b = activeBand();
    if (!b || !b.pts || !b.pts.length || !S.sym) { toast('暂无可导出的序列'); return; }
    const rg = spanRange();
    const rows = S.rows.filter(r => !rg || (r.date >= rg.start && r.date <= rg.end));
    const head = 'date,close,ntm_pe,ntm_ps,pb,ntm_eps,ntm_revps,bps\n';
    const body = rows.map(r => [
      r.date, r.close ?? '', r.ntmPe != null ? r.ntmPe.toFixed(3) : '',
      r.ntmPs != null ? r.ntmPs.toFixed(3) : '', r.pb != null ? r.pb.toFixed(3) : '',
      r.ntmEps != null ? r.ntmEps.toFixed(4) : '', r.ntmRev != null ? r.ntmRev.toFixed(4) : '',
      r.bps != null ? r.bps.toFixed(4) : '',
    ].join(',')).join('\n');
    const blob = new Blob(['\ufeff' + head + body], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${S.sym.code}_valuation_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  // 云端同步（通过 GitHub Actions 刷新 Yahoo Finance 一致预期 + 外资评级数据）
  const csb = $('#cloudSyncBtn');
  if (csb) csb.onclick = () => {
    if (!window.WBUpdate) { toast('更新组件未就绪'); return; }
    csb.disabled = true;
    const orig = csb.textContent;
    csb.textContent = '触发中…';
    WBUpdate.dispatch('peband-foreign-ratings.yml', (ok, msg) => {
      if (!ok) {
        csb.disabled = false; csb.textContent = orig;
        WBUpdate.dialog('<b>云端同步失败</b><div style="color:#5a6b7d;margin-top:4px">' + esc(msg || '请检查 Token 权限') + '</div>', 12000);
        return;
      }
      csb.textContent = '云端更新中…';
      WBUpdate.dialog('<b>已触发云端数据刷新</b><div style="color:#5a6b7d;margin-top:4px">GitHub Actions 正在抓取全量 Yahoo Finance 一致预期、拆合股与投行评级（约 1~2 分钟），完成后将自动拉取最新数据。</div>', 25000);
      WBUpdate.pollRun('peband-foreign-ratings.yml', conclusion => {
        csb.disabled = false; csb.textContent = orig;
        if (conclusion === 'success') {
          Live.clearCache();
          Live.yfMeta(true).then(m => {
            const stp = document.querySelector('header .upd-stamp b');
            if (stp && m && m.generated_at) stp.textContent = m.generated_at;
          });
          WBUpdate.dialog('<b>云端数据已刷新</b><div style="color:#5a6b7d;margin-top:4px">正在重新加载最新 Yahoo Finance 一致预期与估值数据…</div>', 10000);
          if (S.sym) load(S.sym.code, true);
        } else {
          WBUpdate.dialog('<b>云端同步结束</b><div style="color:#5a6b7d;margin-top:4px">状态：' + esc(conclusion) + '（请稍后点击「更新」刷新页面缓存）</div>', 15000);
        }
      }, 24);
    });
  };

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
      renderBandLegend(isIndex, band);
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

  // 修复更新按钮：仅清除本页数据缓存（绝不清空主题/自选/Token），并同时支持看板与主题估值视图
  const rb = $('#refreshBtn');
  if (rb) rb.onclick = () => {
    rb.disabled = true;
    const t = rb.textContent;
    rb.textContent = '更新中…';
    const fin = () => { rb.disabled = false; rb.textContent = t; };
    Live.clearCache();
    Live.loadYfConsensus(true);
    Live.yfMeta(true).then(m => {
      const stp = document.querySelector('header .upd-stamp b');
      if (stp && m && m.generated_at) stp.textContent = m.generated_at;
    });
    const inTheme = $('#view-theme') && $('#view-theme').classList.contains('on');
    if (inTheme && typeof Theme !== 'undefined' && Theme.refresh) {
      Promise.resolve(Theme.refresh()).then(fin, fin);
    } else if (S.sym) {
      Promise.resolve(load(S.sym.code, true)).then(fin, fin);
    } else {
      fin();
    }
  };

  window.addEventListener('resize', () => {
    [S.bandChart, S.epsChart, S.revChart, S.revConsChart].forEach(c => c && c.resize());
  });
}

function switchView(v) {
  if (v !== 'board' && v !== 'theme') v = 'board';
  $$('#topnav button').forEach(x => x.classList.toggle('on', x.dataset.view === v));
  $('#view-board').classList.toggle('on', v === 'board');
  $('#view-theme').classList.toggle('on', v === 'theme');
  if (v === 'board') setTimeout(() => { if (S.bandChart) S.bandChart.resize(); }, 30);
  if (v === 'theme' && typeof Theme !== 'undefined') setTimeout(() => Theme.onShow(), 30);
  syncURL();
}

function syncTabs() {
  $$('#metricTabs button').forEach(b => b.classList.toggle('on', b.dataset.metric === S.metric));
  $$('#freqTabs button').forEach(b => b.classList.toggle('on', b.dataset.freq === S.freq));
  $$('#bandModeTabs button').forEach(b => b.classList.toggle('on', b.dataset.mode === S.bandMode));
  const sig = $('#sigmaToggle'); if (sig) sig.checked = S.sigma;
  const fm = $('#frMarkToggle'); if (fm) fm.checked = S.frMark;
}

function syncStarBtn() {
  const star = $('#starBtn');
  if (!star || !S.sym) return;
  const on = S.watchlist.some(x => x.code === S.sym.code);
  star.classList.toggle('on', on);
  star.textContent = on ? '★' : '☆';
  star.title = on ? '移出自选清单' : '加入自选清单';
}

/** 滑块 <-> 百分比同步，并刷新轨道填充、预设高亮与日期文字 */
function syncRangeUI() {
  const a = $('#rangeStart'), b = $('#rangeEnd');
  if (a && b) { a.value = S.rs; b.value = S.re; }
  paintRange('#rangeFill', '#rangeLabel', S.rs, S.re, lastRowDate());
  const yrs = S.re === 100 ? Math.round(((100 - S.rs) / 100) * SPAN_YEARS) : -1;
  $$('#rangePresets button').forEach(btn => btn.classList.toggle('on', +btn.dataset.y === yrs));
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
  if (force) {
    Live.clearCache();
    Live.loadYfConsensus(true);
  }
  syncChipHighlight();
  syncStarBtn();
  $('#codeInput').value = sym.code;
  setStatus('loading', '行情与预期');
  renderSkeleton();

  try {
    // 预热 A 股 / 港股财报与 Yahoo 共识（不依赖行情，提前发出省掉一整个 RTT）
    Live.loadYfConsensus();
    if (sym.kind !== 'index') {
      if (sym.mkt === 'A') { Live.valA && Live.reportsA(sym).catch(() => {}); }
      else if (sym.mkt === 'HK') { Live.reportsHK(sym).catch(() => {}); }
    }

    const q = await Live.quote(sym).catch(e => { S.err.quote = e.message; return null; });
    if (stale()) return;
    S.q = q;
    if (!q || q.price == null) throw new Error('没有取到 ' + sym.code + ' 的行情，代码可能不存在');
    S.sym.name = (q.name || sym.name || sym.code).trim();
    syncStarBtn();
    setStatus('loading', '基本面与历史序列');

    // 关键路径提速：研报修正与外资评级改为完全异步后台加载，绝不阻塞主估值带图首屏渲染！
    if (sym.kind !== 'index') {
      Promise.all([
        Live.revisions(sym, { q }).catch(e => { S.err.rev = e.message; return null; }),
        Live.foreignRatings(sym, force).catch(e => { S.err.fr = e.message; return null; }),
      ]).then(([rev, fr]) => {
        if (stale()) return;
        S.rev = rev; S.fr = fr;
        renderRevision(false);
        // 仅在主图已有数据时原地补画预期调整三角，不重绘全页
        if (S.rows && S.rows.length) {
          const band = activeBand();
          renderBandLegend(false, band);
          renderBandChart(false, band);
        }
        if (window.Features) { try { Features.onDetail(false); } catch (e) {} }
      });
    }

    // 主链路 1：拉取 Yahoo Finance + TradingView 基本面与一致预期
    const fund = await Live.fundamentals(sym, q).catch(e => { S.err.fund = e.message; return null; });
    if (stale()) return;
    S.fund = fund;
    setStatus('loading', '估值序列 / 同业');

    // 主链路 2：估值序列、单期同比、同业横截面全并行，序列一到立即绘主图
    const rowsP = fetchRows(my).then(() => {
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

    // 延后 120ms 启动同业 5 年历史分位批量补齐，确保首屏交互与绘制零卡顿
    setTimeout(() => { if (!stale()) fillPeerStats(); }, 120);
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
    clearTimeout(window._l1Watchdog);
    window._l1Watchdog = setTimeout(() => {
      if (el && el.textContent && el.textContent.indexOf('拉取中') === 0) {
        el.textContent = '外部行情超时（请刷新或切换标的）';
        el.classList.remove('live');
      }
    }, 15000);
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
    .map(r => {
      const m = r[key];
      const fVal = (!isIndex && m > 0 && r.close > 0) ? r.close / m : null;
      return { date: r.date, close: r.close, m, fVal };
    })
    .filter(p => (!rg || (p.date >= rg.start && p.date <= rg.end))
      && p.m != null && isFinite(p.m) && p.m > 0 && (isIndex || p.m <= MAX_MULT));
  if (pts.length < 20) return null;

  const last = pts[pts.length - 1];
  // 只有区间右端贴近最新交易日时，才用实时价折算当前倍数；历史回看子区间直接取区间末点倍数，避免用今年股价除以前年 EPS！
  const allLast = rows.length ? rows[rows.length - 1].date : null;
  const atLiveEnd = S.re >= 99 && (!allLast || last.date === allLast);
  const cur = atLiveEnd
    ? (isIndex ? priceNow : last.m * (priceNow / last.close))
    : last.m;
  if (!isFinite(cur) || cur <= 0 || (!isIndex && cur > MAX_MULT)) return null;

  // 分位数与统计量都用「除最新一点以外」的窗口，避免当前点把自己算进分位
  const win = pts.slice(0, pts.length - 1);
  const vals = win.map(p => p.m).sort((a, b) => a - b);
  if (vals.length < 15) return null;
  const n = vals.length;
  const mean = vals.reduce((s, v) => s + v, 0) / n;
  const variance = vals.reduce((s, v) => s + (v - mean) * (v - mean), 0) / n;
  const std = Math.sqrt(variance);

  return {
    key, cur, pts, vals, n, atLiveEnd,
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
  ['kpiPrice', 'kpiPe', 'kpiPePct', 'kpiPs', 'kpiPsPct', 'kpiPb', 'kpiPbPct', 'kpiPeg', 'kpiGrowth', 'kpiTp', 'kpiTpUpside']
    .forEach(id => { const e = $('#' + id); if (e) { e.textContent = '—'; e.style.color = ''; } });
  const chg = $('#kpiChg'); if (chg) { chg.textContent = ''; chg.className = 'kpi-chg'; }
  const fs = $('#fundStrip'); if (fs) { fs.style.display = 'none'; fs.innerHTML = ''; }
  const yp = $('#yfEstPanel'); if (yp) { yp.style.display = 'none'; yp.innerHTML = ''; }
  const tb = $('#tableBody'); if (tb) tb.innerHTML = '<tr><td colspan="9" class="loading">拉取同业数据…</td></tr>';

  const clearChart = id => {
    const el = $('#' + id);
    if (!el) return;
    const inst = (typeof echarts !== 'undefined') && echarts.getInstanceByDom(el);
    if (inst) inst.clear();
  };
  clearChart('bandChart'); clearChart('revConsChart');
  ['bandChart', 'epsChart', 'revChart', 'revConsChart'].forEach(id => {
    const e = $('#' + id); if (e) e.classList.add('is-loading');
  });
  const bl = $('#bandLegend'); if (bl) bl.innerHTML = '';
  const bt = $('#bandTitle'); if (bt) bt.textContent = '估值带';

  const rt = $('#revisionTitle'); if (rt) rt.textContent = '分析师一致预期与修正';
  const rl = $('#revisionLegend'); if (rl) rl.innerHTML = '<span class="muted">正在加载分析师一致预期数据…</span>';
  const rs = $('#revSummary'); if (rs) rs.innerHTML = '';
  const rcons = $('#revConsCol'); if (rcons) rcons.textContent = '一致预期';
  const rbody = $('#revBody'); if (rbody) rbody.innerHTML = '<tr><td colspan="7" class="loading">正在加载…</td></tr>';
  const rhead = $('#revTableHead'); if (rhead) rhead.textContent = '一致预期大幅变动事件';
  const rhint = $('#revTableHeadHint'); if (rhint) rhint.textContent = '（相对变动 ≥ ±3%；点「明细」查看逐条记录）';
}

function renderDetail() {
  const sym = S.sym, q = S.q;
  if (!sym || !q) return;
  syncRangeUI();
  syncStarBtn();
  const isIndex = sym.kind === 'index';
  const m = METRIC[S.metric];
  const band = activeBand();
  const f = S.fund || {};

  $('#stockName').textContent = sym.name || sym.code;
  const bits = [sym.code];
  if (isIndex) bits.push('指数 · 点位分位带');
  else {
    bits.push(m.full + ' · ' + m.basis);
    if (f.consSource) bits.push('一致预期：' + f.consSource);
  }
  if (q.time) bits.push('行情 ' + q.time);
  $('#stockSub').textContent = bits.join(' · ');

  $$('#metricTabs button').forEach(b => { b.disabled = isIndex; b.style.opacity = isIndex ? .45 : 1; });
  $$('#bandModeTabs button').forEach(b => { b.disabled = isIndex; b.style.opacity = isIndex ? .45 : 1; });
  $('#metricBadge').textContent = isIndex ? '指数点位' : m.full;
  $('#metricBadge').className = 'badge ' + (isIndex ? 'idx' : S.metric);

  // ---- KPI 1: 股价 + 日涨跌幅 ----
  $('#kpiPrice').textContent = num(q.price);
  $('#kpiCur').textContent = sym.cur;
  const chgEl = $('#kpiChg');
  if (chgEl) {
    if (q.prev > 0 && q.price > 0) {
      const chg = (q.price / q.prev - 1) * 100;
      chgEl.textContent = (chg >= 0 ? '+' : '') + chg.toFixed(2) + '%';
      chgEl.className = 'kpi-chg ' + (chg > 0 ? 'up' : chg < 0 ? 'down' : '');
    } else {
      chgEl.textContent = ''; chgEl.className = 'kpi-chg';
    }
  }

  // ---- KPI 2/3/4: 前瞻 PE / 前瞻 PS / PB 及对应区间分位 ----
  const bPe = S.bands.pe, bPs = S.bands.ps, bPb = S.bands.pb;
  const peV = isIndex ? null : (bPe ? bPe.cur : (f.fyEps > 0 ? q.price / f.fyEps : null));
  const psV = isIndex ? null : (bPs ? bPs.cur : (f.fyRev > 0 && f.mcap ? f.mcap / f.fyRev : null));
  const pbV = isIndex ? null : (bPb ? bPb.cur : (f.bvps > 0 ? q.price / f.bvps : null));
  $('#kpiPe').textContent = peV ? fmtM(peV) + 'x' : '—';
  $('#kpiPePct').textContent = bPe ? '分位 ' + pctStr(bPe.percentile) : '—';
  $('#kpiPs').textContent = psV ? fmtM(psV) + 'x' : '—';
  $('#kpiPsPct').textContent = bPs ? '分位 ' + pctStr(bPs.percentile) : '—';
  $('#kpiPb').textContent = pbV ? fmtM(pbV) + 'x' : '—';
  $('#kpiPbPct').textContent = bPb ? '分位 ' + pctStr(bPb.percentile) : '—';

  tintPct('#kpiPePct', bPe ? bPe.percentile : null);
  tintPct('#kpiPsPct', bPs ? bPs.percentile : null);
  tintPct('#kpiPbPct', bPb ? bPb.percentile : null);

  // ---- KPI 5: PEG（优先 Yahoo Finance 精确前瞻 EPS 增速） ----
  const pegEl = $('#kpiPeg');
  const grEl = $('#kpiGrowth');
  if (pegEl) {
    const epsBase = (f.epsFy > 0) ? f.epsFy
      : (S.eps && S.eps.fyBase && S.eps.fyBase.eps > 0) ? S.eps.fyBase.eps
      : (f.epsT > 0 ? f.epsT : null);
    const g = isIndex ? null
      : (f.fwdGrowthEps != null && isFinite(f.fwdGrowthEps)) ? f.fwdGrowthEps * 100
      : (f.fyEps > 0 && epsBase > 0 ? (f.fyEps / epsBase - 1) * 100 : null);
    const peg = (peV && g && g > 0) ? peV / g : null;
    pegEl.textContent = peg == null ? (g != null && g <= 0 ? '不适用' : '—') : fmt(peg, 2);
    pegEl.style.color = peg == null ? '' : peg < 1 ? 'var(--short)' : peg > 2 ? 'var(--long)' : '';
    if (grEl) {
      grEl.textContent = g == null ? '—' : '增速 ' + (g > 0 ? '+' : '') + g.toFixed(1) + '%';
      grEl.style.color = g == null ? '' : g > 0 ? 'var(--long)' : 'var(--short)';
    }
    const pk = $('#kpiPegK');
    if (pk) {
      const tip = pk.querySelector('.tip');
      if (tip) tip.title = g == null
        ? '缺少一致预期 EPS 或增速，PEG 无法计算'
        : g <= 0
          ? `前瞻 EPS 增速 ${g.toFixed(1)}%：负增长时 PEG 没有意义`
          : `前瞻 PE ${fmtM(peV)}x ÷ 前瞻 EPS 增速 ${g.toFixed(1)}% = PEG ${fmt(peg, 2)}；<1 相对增速偏便宜，>2 偏贵`;
    }
  }

  // ---- KPI 6: 一致目标价与隐含空间（Yahoo Finance 优先，兜底 stockanalysis） ----
  const tpEl = $('#kpiTp'), upEl = $('#kpiTpUpside');
  if (tpEl && upEl) {
    const tp = !isIndex ? (f.targetMean > 0 ? f.targetMean : (S.fr && S.fr.tp && S.fr.tp.avg > 0 ? S.fr.tp.avg : null)) : null;
    const nAn = f.nAnalysts || (S.fr && S.fr.tp && S.fr.tp.count) || null;
    tpEl.textContent = tp ? num(tp) : '—';
    if (tp && q.price > 0) {
      const up = (tp / q.price - 1) * 100;
      upEl.textContent = (up >= 0 ? '+' : '') + up.toFixed(1) + '%' + (nAn ? ` · ${nAn}家` : '');
      upEl.style.color = up >= 0 ? 'var(--long)' : 'var(--short)';
    } else {
      upEl.textContent = '—'; upEl.style.color = '';
    }
  }

  // ---- 核心财务质量与评级概览条 ----
  renderFundStrip(isIndex);

  const modeTxt = (!isIndex && S.bandMode === 'river') ? '股价估值带' : (isIndex ? '指数点位分位带' : m.full + ' 估值带');
  $('#bandTitle').textContent = modeTxt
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

  renderYfEstPanel(isIndex);
  renderRevision(isIndex);
  renderTable(isIndex);
  if (window.Features) { try { Features.onDetail(isIndex); } catch (e) { /* 扩展模块异常不影响主流程 */ } }
  $$('.chart.is-loading').forEach(e => e.classList.remove('is-loading'));
}

/** 核心财务质量与分析师共识概览条（Yahoo Finance 驱动） */
function renderFundStrip(isIndex) {
  const box = $('#fundStrip');
  if (!box) return;
  const f = S.fund;
  if (isIndex || !f) { box.style.display = 'none'; return; }
  const items = [];
  const add = (k, v, cls) => items.push(`<span class="fund-item"><span class="fk">${k}</span><span class="fv ${cls || ''}">${v}</span></span>`);
  if (f.consSource) add('一致预期', esc(f.consSource), f.consSource === 'Yahoo Finance' ? 'src-yf' : 'src-tv');
  if (f.mcap > 0) add('总市值', mcapStr(f.mcap) + ' ' + esc(S.sym.cur));
  if (f.peT > 0 && f.peT <= MAX_MULT) add('TTM PE', fmtM(f.peT) + 'x');
  if (f.evToEbitda > 0 && f.evToEbitda < 300) add('EV/EBITDA', fmtM(f.evToEbitda) + 'x');
  if (f.roe != null && isFinite(f.roe)) add('ROE', f.roe.toFixed(1) + '%');
  if (f.grossMargin != null && isFinite(f.grossMargin)) add('毛利率', f.grossMargin.toFixed(1) + '%');
  if (f.operatingMargin != null && isFinite(f.operatingMargin)) add('营业利润率', f.operatingMargin.toFixed(1) + '%');
  if (f.dy > 0 && f.dy < 30) add('股息率', f.dy.toFixed(2) + '%');
  if (f.freeCashflow != null && isFinite(f.freeCashflow)) add('自由现金流', bigNum(f.freeCashflow) + ' ' + esc((f.yf && f.yf.financialCurrency) || S.sym.cur));

  // Yahoo Finance 分析师评级分布进度条
  const rt = f.recTrend;
  let recHtml = '';
  if (rt) {
    const sb = rt.strongBuy || 0, b = rt.buy || 0, h = rt.hold || 0, s = rt.sell || 0, ss = rt.strongSell || 0;
    const tot = sb + b + h + s + ss;
    if (tot > 0) {
      const recMap = { strong_buy: '强力买入', buy: '买入', hold: '持有', underperform: '跑输大盘', sell: '卖出' };
      const rTxt = recMap[f.recKey] || (f.recMean ? `评分 ${f.recMean}` : '');
      const title = `强买 ${sb} / 买 ${b} / 持有 ${h} / 卖 ${s} / 强卖 ${ss}（共 ${tot} 家，Yahoo Finance）`;
      recHtml = `<span class="rec-bar-wrap" title="${esc(title)}">`
        + `<span class="fk">评级分布</span>`
        + `<span class="rec-bar">`
        + `<span class="rec-sb" style="width:${(sb / tot * 100).toFixed(1)}%"></span>`
        + `<span class="rec-b" style="width:${(b / tot * 100).toFixed(1)}%"></span>`
        + `<span class="rec-h" style="width:${(h / tot * 100).toFixed(1)}%"></span>`
        + `<span class="rec-s" style="width:${(s / tot * 100).toFixed(1)}%"></span>`
        + `<span class="rec-ss" style="width:${(ss / tot * 100).toFixed(1)}%"></span>`
        + `</span><span class="fv">${esc(rTxt)} (${tot}家)</span></span>`;
    }
  }
  if (!items.length && !recHtml) { box.style.display = 'none'; return; }
  box.style.display = '';
  box.innerHTML = items.join('') + recHtml;
}

/** Yahoo Finance 多期一致预期 & EPS 修正动量面板（覆盖 A/HK/US） */
function renderYfEstPanel(isIndex) {
  const box = $('#yfEstPanel');
  if (!box) return;
  const yf = !isIndex && S.fund && S.fund.yf;
  if (!yf) { box.style.display = 'none'; return; }
  const rows = [];
  const labelMap = { '0q': '本季 (0Q)', '+1q': '下季 (+1Q)', '0y': '本财年 (FY0)', '+1y': '下财年 (FY1)' };
  (yf.quarters || []).forEach(q => { if (q && (q.epsAvg != null || q.revAvg != null)) rows.push(q); });
  ['0y', '+1y'].forEach(k => { const y = yf.years && yf.years[k]; if (y && (y.epsAvg != null || y.revAvg != null)) rows.push(y); });
  if (!rows.length) { box.style.display = 'none'; return; }
  const fCur = yf.financialCurrency || S.sym.cur || '';
  const chgPct = (cur, old) => (cur != null && old != null && Math.abs(old) > 1e-6) ? ((cur - old) / Math.abs(old)) * 100 : null;
  const fmtChg = v => {
    if (v == null || !isFinite(v)) return '<span class="muted">—</span>';
    const cls = v > 0.3 ? 'up' : v < -0.3 ? 'down' : '';
    return `<span class="${cls}">${v > 0 ? '+' : ''}${v.toFixed(1)}%</span>`;
  };
  const tpRange = (yf.targetLow > 0 && yf.targetHigh > 0)
    ? `目标价区间 ${num(yf.targetLow)} ~ ${num(yf.targetHigh)} ${esc(yf.quoteCurrency || S.sym.cur)}（均值 ${num(yf.targetMean)}）`
    : '';
  box.style.display = '';
  box.innerHTML = `
    <div class="yf-est-head">
      <div class="yt"><span class="yb">Yahoo Finance</span>多期一致预期与 EPS 修正动量（币种：${esc(fCur)}）</div>
      <div class="ym">${tpRange}</div>
    </div>
    <div class="tablewrap" style="padding:0">
      <table class="yf-est-table">
        <thead><tr>
          <th>期间</th><th>截止日</th><th class="num">EPS 共识</th><th class="num">EPS 区间</th>
          <th class="num">30天修正</th><th class="num">90天修正</th><th class="num">近30天 上/下调</th>
          <th class="num">营收共识</th><th class="num">营收同比</th><th class="num">机构数</th>
        </tr></thead>
        <tbody>${rows.map(r => {
          const tr = r.epsTrend || {};
          const rv = r.epsRev || {};
          const c30 = chgPct(tr.cur, tr.d30);
          const c90 = chgPct(tr.cur, tr.d90);
          const upDn = (rv.up30 != null || rv.dn30 != null)
            ? `<span class="up">${rv.up30 || 0}↑</span> / <span class="down">${rv.dn30 || 0}↓</span>`
            : '<span class="muted">—</span>';
          const rng = (r.epsLow != null && r.epsHigh != null) ? `${fmt(r.epsLow, 2)}~${fmt(r.epsHigh, 2)}` : '—';
          return `<tr>
            <td><b>${esc(labelMap[r.period] || r.period)}</b></td>
            <td class="muted">${esc(r.endDate || '—')}</td>
            <td class="num"><b>${r.epsAvg != null ? fmt(r.epsAvg, 2) : '—'}</b></td>
            <td class="num muted">${rng}</td>
            <td class="num">${fmtChg(c30)}</td>
            <td class="num">${fmtChg(c90)}</td>
            <td class="num">${upDn}</td>
            <td class="num">${r.revAvg != null ? bigNum(r.revAvg) : '—'}</td>
            <td class="num">${r.revGrowth != null ? fmtChg(r.revGrowth * 100) : '<span class="muted">—</span>'}</td>
            <td class="num muted">${r.nAnalysts || '—'}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>
    </div>`;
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

/** 外资评级共识的中文名（stockanalysis.com 的 consensus 字段） */
function frConsensusCN(c) {
  return ({ 'Strong Buy': '强力买入', 'Buy': '买入', 'Hold': '持有', 'Sell': '卖出', 'Strong Sell': '强力卖出' })[String(c || '')] || (c || '—');
}

/** A 股修正事件里出现过的机构家数 */
function revOrgCount(rev) {
  const s = new Set();
  ((rev && rev.events) || []).forEach(e => (e.details || []).forEach(d => { if (d.org) s.add(d.org); }));
  return s.size;
}

/**
 * 5 张小卡片：综合「东方财富评级 + 外资投行(stockanalysis.com)」两个来源重写。
 * 港股把两源并列展示（综合 / 东财 / 外资），美股只有外资、A 股只有东财研报。
 */
function buildRevKpis(rev) {
  const fr = S.fr;
  const isTgt = revMetric(rev) === 'target';
  const mName = revName(rev), mUnit = revUnit(rev);
  const b = rev.breadth || { up: 0, dn: 0 };
  const wd = rev.windowDays || 120;
  const net = b.up - b.dn;
  const netTxt = net === 0 ? '持平' : (net > 0 ? '净上调 ' : '净下调 ') + Math.abs(net) + ' 家';
  const mag = rev.magnitude;
  const magTxt = mag == null ? '—' : (mag > 0 ? '+' : '') + mag + '%';
  const magColor = mag == null ? 'var(--ink)' : mag > 0 ? 'var(--long)' : mag < 0 ? 'var(--short)' : 'var(--ink)';
  const K = (k, v, sub, color) => `<div class="rev-kpi"><span class="k">${k}</span><b${color ? ` style="color:${color}"` : ''}>${v}</b>${sub ? `<span class="kn">${sub}</span>` : ''}</div>`;
  const cards = [];

  // 1) 综合一致预期：两源合并后的口径
  const srcSub = isTgt
    ? (S.sym && S.sym.mkt === 'HK' ? `东财 + 外资合并 · ${num(rev.n)} 点` : '外资投行 · stockanalysis.com')
    : `${revFy(rev)} · ${num(rev.nReports)} 篇研报`;
  cards.push(K(mName + '（综合）', `${fmt(rev.epsNow, 2)} ${mUnit}`, srcSub));

  // 2) / 3) 按市场拆出两源
  if (isTgt && S.sym && S.sym.mkt === 'HK') {
    cards.push(K('东财港股评级', `${num(rev.nReports)} 条`, '东方财富评级行动目标价'));
    const tp = (fr && fr.tp) || {};
    const rec = (fr && fr.recs && fr.recs.length) ? fr.recs[fr.recs.length - 1] : null;
    const sub = `stockanalysis.com · ${num(tp.count)} 家` + (rec && rec.consensus ? ` · 共识 ${esc(frConsensusCN(rec.consensus))}` : '');
    cards.push(K('外资一致目标价', tp.avg > 0 ? `${fmt(tp.avg, 2)} ${esc((fr && fr.curr) || mUnit)}` : '—', sub));
  } else if (isTgt) {
    const tp = (fr && fr.tp) || {};
    const curr = esc((fr && fr.curr) || mUnit);
    cards.push(K('覆盖投行', `${num(tp.count)} 家`, `目标价区间 ${tp.low > 0 ? fmt(tp.low, 0) : '—'}–${tp.high > 0 ? fmt(tp.high, 0) : '—'} ${curr}`));
    const rec = (fr && fr.recs && fr.recs.length) ? fr.recs[fr.recs.length - 1] : null;
    cards.push(K('评级共识', rec ? esc(frConsensusCN(rec.consensus)) : '—',
      rec ? `强买${num(rec.strongBuy)} / 买${num(rec.buy)} / 持有${num(rec.hold)} / 卖${num(rec.sell + rec.strongSell)}` : 'stockanalysis.com'));
  } else {
    cards.push(K('覆盖研报', `${num(rev.nReports)} 篇`, '东方财富研报中心'));
    const oc = revOrgCount(rev);
    cards.push(K('参与机构', oc ? `${num(oc)} 家` : `${num((rev.events || []).length)} 次`, oc ? '本轮修正涉及机构' : '大幅变动事件（≥±3%）'));
  }

  cards.push(K(`修正广度 近${wd}天`, `<span style="color:var(--long)">${b.up} 上调</span> / <span style="color:var(--short)">${b.dn} 下调</span>`, netTxt));
  cards.push(K(`修正幅度 近${wd}天`, magTxt, `${num((rev.events || []).length)} 次大幅变动事件`, magColor));

  return cards.join('');
}

function renderRevision(isIndex) {
  const block = $('#revisionBlock');
  if (!block) return;
  const rev = S.rev;
  const reason = !rev
    ? (isIndex ? '指数没有分析师一致预期'
      : (S.err.rev ? '修正数据不可用：' + S.err.rev : '正在拉取分析师一致预期…'))
    : null;

  $('#revisionTitle').textContent = '分析师预期修正';
  const consCol = $('#revConsCol');
  if (consCol) consCol.textContent = rev ? revName(rev) : '一致预期';
  const legend = $('#revisionLegend');
  if (legend) legend.innerHTML = rev
    ? `<span><i style="background:#c8322b"></i>上调预期</span><span><i style="background:#1f8a5f"></i>下调预期</span>
       <span class="muted" title="${esc(revSrc(rev))}">来源：${esc(rev.source || '东方财富研报')} · ${num(rev.nReports)} 条记录 / ${num(rev.n)} 个预测点 · ${revFy(rev)}</span>`
    : `<span class="muted">${esc(reason)}</span>`;

  const summary = $('#revSummary');
  if (summary) summary.innerHTML = rev ? buildRevKpis(rev) : '';

  renderConsensusChart(rev);
  renderRevisionTable(rev);
}
const REV_WINDOW_TIP = 8;

/**
 * 表格与两张图共用的逐条记录：修正事件 + 投行评级行动，按日期降序。
 * 方向、幅度、来源都取自同一份数据，保证「图上每个三角 = 表格一行」一一对应。
 */
function revisionRows(rev) {
  const isHKUS = S.sym && (S.sym.mkt === 'HK' || S.sym.mkt === 'US');
  const evs = (rev && rev.events ? rev.events : []).map(e => Object.assign({}, e, { kind: e.kind || 'event' }));
  const acts = isHKUS ? actionRows(S.fr) : [];
  return evs.concat(acts).sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

/**
 * 把逐条记录映射成散点标记（一条记录 = 一个标记）。
 * dateMap(rawDate) 需返回 { x, y }，x 为类目轴上的类目值；同一 x 的多条用横向偏移错开，避免重叠。
 */
function rowMarkerData(rows, dateMap) {
  const groups = [], idxByX = {};
  rows.forEach(r => {
    const m = dateMap(r.date);
    if (!m) return;
    let g = idxByX[m.x];
    if (g == null) { g = groups.length; idxByX[m.x] = g; groups.push({ x: m.x, y: m.y, rows: [] }); }
    groups[g].rows.push(r);
  });
  const out = [];
  groups.forEach(g => {
    const n = g.rows.length;
    g.rows.forEach((r, i) => {
      const up = r.dir === 'up', flat = r.dir === 'flat';
      out.push({
        value: [g.x, g.y], symbol: flat ? 'circle' : 'triangle',
        symbolSize: flat ? 8 : 11, symbolRotate: flat ? 0 : (up ? 0 : 180),
        symbolOffset: [(i - (n - 1) / 2) * 13, 0],
        itemStyle: flat ? { color: '#b9c2cc', borderColor: '#fff', borderWidth: 1 }
                        : { color: up ? '#c8322b' : '#1f8a5f', borderColor: '#fff', borderWidth: 1 },
        rows: g.rows,   // 该三角对应的全部明细行，tooltip 悬停时直接取用
      });
    });
  });
  return out;
}

/**
 * 悬停明细统一入口：精确命中该日期的三角组优先；
 * 否则在 maxLagDays 天内找最近的三角组（日频主图一天只占约 1px，而三角宽 12px 且同日多条横向错开，
 * 鼠标落在三角上时 axis 取到的类目可能与三角日期差几天——用最近组兜底，保证每个三角悬停都有明细）。
 */
function annGroupNear(annByDate, date, maxLagDays) {
  if (!date) return null;
  if (annByDate[date]) return { d: date, rows: annByDate[date], lag: 0 };
  const t = +new Date(date);
  if (!isFinite(t)) return null;
  let best = null, bestLag = Infinity;
  for (const d in annByDate) {
    const lag = Math.abs(+new Date(d) - t) / 86400000;
    if (lag < bestLag) { bestLag = lag; best = d; }
  }
  return best && bestLag <= maxLagDays ? { d: best, rows: annByDate[best], lag: Math.round(bestLag) } : null;
}

/** 悬停明细渲染（两图统一）：显示该三角组的逐条记录 */
function annGroupTip(g) {
  if (!g || !g.rows || !g.rows.length) return '';
  let s = '';
  if (g.lag > 0) s += `<span style="color:#9aa4ae">最近预期事件 ${g.d}</span><br/>`;
  g.rows.slice(0, 10).forEach(r => { s += revisionRowTip(r) + '<br/>'; });
  if (g.rows.length > 10) s += `<span class="muted">… 另有 ${g.rows.length - 10} 条，详见下表</span><br/>`;
  return s;
}

/** 悬停明细：逐条记录一行，与表格行一一对应 */
function revisionRowTip(r) {
  if (r.kind === 'action') {
    const a = r.raw || {};
    const cc = (S.fr && S.fr.curr) || '';
    const pt = `${a.ptOld > 0 ? fmt(a.ptOld, 0) : '—'}→${a.ptNow > 0 ? fmt(a.ptNow, 0) : '—'}`;
    const pct = a.ptOld > 0 && a.ptNow > 0 ? ((a.ptNow / a.ptOld - 1) * 100) : null;
    const chg = pct == null ? '' : ` ${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
    const action = a.action ? ` · ${esc(a.action)}` : '';
    const rating = a.rating ? ` · ${esc(a.rating)}` : '';
    const analyst = a.analyst ? `<br/><span style="margin-left:12px;color:#6b7580;font-size:11px">分析师 ${esc(a.analyst)}</span>` : '';
    if (r.dir === 'flat') return `<span style="color:#6b7580">◆ 维持评级 · ${esc(a.firm || '')}${action}${rating}<br/><span style="margin-left:12px">目标价 ${pt} ${esc(cc)}${chg}${analyst}</span></span>`;
    const up = r.dir === 'up';
    return `<span style="color:${up ? '#a3322b' : '#17724d'}">${up ? '▲' : '▼'} 投行${up ? '上调' : '下调'}目标价 · ${esc(a.firm || '')}${action}${rating}<br/><span style="margin-left:12px">${pt} ${esc(cc)}${chg}${analyst}</span></span>`;
  }
  const up = r.dir === 'up';
  let s = `<span style="color:${up ? '#a3322b' : '#17724d'}">${up ? '▲' : '▼'} 分析师${up ? '上调' : '下调'}${revName(S.rev)} ${Math.abs(r.mag)}%（${r.up}↑/${r.dn}↓ · ${r.orgs}家）</span>`;
  (r.details || []).slice(0, 8).forEach(dt => {
    const dRating = dt.rating ? ` · ${esc(dt.rating)}` : '';
    const dDelta = dt.delta != null ? ` ${dt.delta > 0 ? '+' : ''}${dt.delta}%` : '';
    s += `<br/><span style="margin-left:12px;color:#6b7580;font-size:11px">${esc(dt.org || '机构')}${dRating}${dDelta}</span>`;
  });
  return s;
}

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

  // 事件日期 → 不晚于该日期的最近一个预测点（与主图同口径）；
  // 三角标记与下方表格共用 revisionRows()，做到「一条事件/行动 = 一个三角」一一对应。
  const mapDay = raw => {
    const s = String(raw || '').slice(0, 10);
    if (!s) return null;
    for (let i = dates.length - 1; i >= 0; i--) if (dates[i] <= s) return dates[i];
    return null;
  };
  const rows = revisionRows(rev);
  const annByDate = {};      // 映射后的日期 → 逐条行（tooltip 用，且与表格同源）
  rows.forEach(r => {
    const d = mapDay(r.date);
    if (d) (annByDate[d] || (annByDate[d] = [])).push(r);
  });
  // 散点三角：逐条行各一个；同一预测点多条时横向错开，方向/颜色取该行自身（与表格一致）
  const markerData = rowMarkerData(rows, raw => {
    const d = mapDay(raw);
    return d ? { x: d, y: eps[dates.indexOf(d)] } : null;
  });

  const th = chartTheme();
  S.revConsChart.setOption({
    animation: false,
    grid: { left: 52, right: 18, top: 18, bottom: 26 },
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: th.axisLine } },
      backgroundColor: th.tipBg, borderColor: th.tipBorder, borderWidth: 1,
      textStyle: { color: th.tipText, fontSize: 12 },
      formatter: pp => {
        const i = pp[0].dataIndex;
        let s = `<b>${dates[i]}</b><br/>${revFy(rev)} ${revName(rev)}: <b>${fmt(eps[i], 2)} ${revUnit(rev)}</b>`;
        const tip = annGroupTip(annGroupNear(annByDate, dates[i], 14));
        if (tip) s += '<br/>' + tip;
        return s;
      },
    },
    xAxis: {
      type: 'category', data: dates, boundaryGap: false,
      axisLine: { lineStyle: { color: th.axisLine } },
      axisLabel: { color: th.axisText, fontSize: 10, hideOverlap: true, interval: Math.max(0, Math.floor(dates.length / 6)) },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value', scale: true,
      axisLabel: { color: th.axisText, fontSize: 10, formatter: v => fmt(v, 2) },
      splitLine: { lineStyle: { color: th.splitLine } }, axisLine: { show: false }, axisTick: { show: false },
    },
    series: [
      {
        name: revName(rev), type: 'line', data: eps, symbol: 'none', smooth: true, z: 2,
        lineStyle: { color: th.multColor, width: 2 },
        areaStyle: { color: th.dk ? 'rgba(169,139,224,.12)' : 'rgba(122,95,168,.08)' },
      },
      {
        name: '修正 / 评级行动', type: 'scatter', data: markerData, z: 5,
        emphasis: { scale: 1.4 },
      },
    ],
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
  // 表格与两张图共用 revisionRows()，保证图上每个三角 = 表格一行，一一对应
  const all = revisionRows(rev);
  const hasActs = all.some(r => r.kind === 'action');
  if (head) head.textContent = hasActs ? '预期修正与投行评级行动' : '一致预期大幅变动事件';
  if (headHint) headHint.textContent = hasActs
    ? '（「事件」=多机构一致预期变动 ≥±3%；「评级行动」=单家投行逐条目标价调整；图上的红▲/绿▼与下表中上调/下调行一一对应）'
    : '（相对变动 ≥ ±3%；点「明细」查看逐条记录）';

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
  const hasFr = !isIndex && S.fr && S.fr.actions && S.fr.actions.some(a => a.ptOld > 0 && a.ptNow > 0 && a.ptOld !== a.ptNow);
  const hasRev = !isIndex && S.rev && S.rev.events && S.rev.events.length;
  const markTxt = (S.frMark && (hasFr || hasRev))
    ? ` <span title="红▲=上调、绿▼=下调：一致预期修正或投行评级行动，与下方表格逐条对应。三角上不显示数字，悬停可查看该行的机构、评级、目标价变动明细">▲ 预期调整</span>`
    : '';
  box.innerHTML = `
    <span><i style="background:#7950b8"></i>当前 ${fmtM(b.cur)}${u} · ${spanTxt} ${pctStr(b.percentile)}</span>
    ${isIndex ? '' : '<span><i style="background:#2b5f8a"></i>股价（左轴）</span>'}
    ${markTxt}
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

  const th = chartTheme();
  const dates = b.pts.map(p => p.date);
  const mult = b.pts.map(p => +p.m.toFixed(3));
  const price = b.pts.map(p => +p.close.toFixed(2));
  const bd = b.bands;
  const unit = isIndex ? '' : 'x';
  const curLabel = S.sym.cur;

  // 三角标注与下方表格共用 revisionRows()
  const mapDay = raw => {
    const s = String(raw || '').slice(0, 10);
    if (!s) return null;
    for (let i = dates.length - 1; i >= 0; i--) if (dates[i] <= s) return { d: dates[i], idx: i };
    return null;
  };
  const annRows = (S.frMark && !isIndex) ? revisionRows(S.rev) : [];
  const annByDate = {};
  annRows.forEach(r => {
    const m = mapDay(r.date);
    if (m) (annByDate[m.d] || (annByDate[m.d] = [])).push(r);
  });
  const annScatter = rowMarkerData(annRows, raw => {
    const m = mapDay(raw);
    return m ? { x: m.d, y: price[m.idx] } : null;
  });

  // ---- 模式 2：经典机构「股价估值带（PE / PB / PS River Band）」 ----
  if (!isIndex && S.bandMode === 'river') {
    const fVals = b.pts.map(p => p.fVal);
    const ch = k => fVals.map(v => (v > 0 ? +(v * k).toFixed(2) : null));
    const c10 = ch(bd.p10), c25 = ch(bd.p25), c50 = ch(bd.p50), c75 = ch(bd.p75), c90 = ch(bd.p90);
    const curPxData = Array(dates.length).fill(null);
    curPxData[dates.length - 1] = b.atLiveEnd && S.q && S.q.price > 0 ? +S.q.price.toFixed(2) : price[price.length - 1];

    const riverSeries = [
      { name: `P90 (${fmtM(bd.p90)}x)`, type: 'line', symbol: 'none', smooth: true, data: c90, z: 1, lineStyle: { color: 'rgba(200,50,43,.65)', width: 1.2, type: 'dashed' }, areaStyle: { color: th.dk ? 'rgba(200,50,43,.07)' : 'rgba(200,50,43,.05)' } },
      { name: `P75 (${fmtM(bd.p75)}x)`, type: 'line', symbol: 'none', smooth: true, data: c75, z: 1, lineStyle: { color: 'rgba(214,126,38,.60)', width: 1.1, type: 'dashed' }, areaStyle: { color: th.dk ? 'rgba(214,126,38,.06)' : 'rgba(214,126,38,.04)' } },
      { name: `P50 (${fmtM(bd.p50)}x)`, type: 'line', symbol: 'none', smooth: true, data: c50, z: 2, lineStyle: { color: th.muted, width: 1.4, type: 'dashed' } },
      { name: `P25 (${fmtM(bd.p25)}x)`, type: 'line', symbol: 'none', smooth: true, data: c25, z: 1, lineStyle: { color: 'rgba(31,138,95,.55)', width: 1.1, type: 'dashed' }, areaStyle: { color: th.dk ? 'rgba(31,138,95,.07)' : 'rgba(31,138,95,.05)' } },
      { name: `P10 (${fmtM(bd.p10)}x)`, type: 'line', symbol: 'none', smooth: true, data: c10, z: 1, lineStyle: { color: 'rgba(31,138,95,.80)', width: 1.2, type: 'dashed' } },
      {
        name: '股价', type: 'line', symbol: 'none', smooth: false, data: price, z: 5,
        lineStyle: { color: th.priceColor, width: 2.2 },
      },
      { name: '预期调整', type: 'scatter', data: annScatter, z: 7, emphasis: { scale: 1.4 } },
      { name: '当前', type: 'scatter', symbolSize: 10, data: curPxData, z: 6, itemStyle: { color: th.priceColor, borderColor: '#fff', borderWidth: 2 } },
    ];
    S.bandChart.setOption({
      animation: !S.bandPainted,
      grid: { left: 58, right: 24, top: 30, bottom: 34 },
      dataZoom: [{ type: 'inside', xAxisIndex: 0, filterMode: 'none' }],
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'cross', label: { backgroundColor: '#6b7580' } },
        backgroundColor: th.tipBg, borderColor: th.tipBorder, borderWidth: 1,
        textStyle: { color: th.tipText, fontSize: 12 },
        formatter: params => {
          if (!params.length) return '';
          const i = params[0].dataIndex;
          const mLabel = METRIC[S.metric].axis;
          let s = `<b>${dates[i]}</b><br/>`
            + `<span style="color:${th.priceColor}">●</span> 股价: <b>${fmt(price[i])} ${curLabel}</b>`
            + `　${mLabel}: <b>${fmtM(mult[i])}x</b><br/>`
            + `<span style="color:${th.muted};font-size:11px">对应估值通道（${curLabel}）：`
            + `P90 <b>${fmt(c90[i])}</b> · P75 <b>${fmt(c75[i])}</b> · P50 <b>${fmt(c50[i])}</b> · P25 <b>${fmt(c25[i])}</b> · P10 <b>${fmt(c10[i])}</b></span><br/>`;
          s += annGroupTip(annGroupNear(annByDate, dates[i], 14));
          return s;
        },
      },
      xAxis: {
        type: 'category', data: dates, boundaryGap: false,
        axisLine: { lineStyle: { color: th.axisLine } },
        axisLabel: {
          color: th.axisText, fontSize: 10, hideOverlap: true,
          interval: Math.max(0, Math.floor(dates.length / 8)), showMinLabel: false,
          formatter: v => dates.length > 500 ? String(v).slice(2, 7) : v,
        },
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value', scale: true, position: 'left',
        name: `股价估值通道 (${curLabel})`,
        nameTextStyle: { color: th.priceColor, fontSize: 11, align: 'left' },
        axisLabel: { color: th.axisText, fontSize: 10, formatter: v => fmtM(v) },
        splitLine: { lineStyle: { color: th.splitLine } }, axisLine: { show: false }, axisTick: { show: false },
      },
      series: riverSeries,
    }, true);
    S.bandPainted = true;
    return;
  }

  // ---- 模式 1：估值倍数 + 分位线（P10/P25/P50/P75/P90）+ 股价双轴 ----
  const curData = Array(dates.length).fill(null);
  curData[dates.length - 1] = +b.cur.toFixed(3);

  const sMax = Math.max.apply(null, mult);
  const sMin = Math.min.apply(null, mult);
  const sg = S.sigma && b.std > 0 ? [b.sigma.lower, b.sigma.upper] : [];
  const rawLo = Math.min(bd.p10, b.cur, sMin, ...sg);
  const rawHi = Math.max(bd.p90, b.cur, sMax, ...sg);
  const pad = Math.max((rawHi - rawLo) * 0.06, Math.abs(rawHi) * 0.01, 1e-6);
  const sc = niceScale(rawLo - pad, rawHi + pad);
  const decimals = sc.step >= 1 ? (Number.isInteger(sc.step) ? 0 : 1) : sc.step >= 0.1 ? 1 : 2;

  const area = (lo, hi, color) => [
    { yAxis: +lo.toFixed(4), itemStyle: { color } },
    { yAxis: +hi.toFixed(4) },
  ];
  const refLine = (y, name, color, width, type) => ({
    yAxis: +y.toFixed(4), name,
    lineStyle: { color, width: width || 1, type: type || 'dashed' },
    label: { show: true, formatter: `${name} ${fmtM(y)}${unit}`, position: 'insideEndTop', color, fontSize: 9.5 },
  });

  S.bandChart.setOption({
    animation: !S.bandPainted,
    grid: { left: 58, right: 64, top: 30, bottom: 34 },
    dataZoom: [{ type: 'inside', xAxisIndex: 0, filterMode: 'none' }],
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'cross', label: { backgroundColor: '#6b7580' } },
      backgroundColor: th.tipBg, borderColor: th.tipBorder, borderWidth: 1,
      textStyle: { color: th.tipText, fontSize: 12 },
      formatter: params => {
        if (!params.length) return '';
        const i = params[0].dataIndex;
        let s = `<b>${dates[i]}</b><br/>`;
        params.forEach(p => {
          if (p.value == null || p.seriesName === '当前' || p.seriesName === '预期调整') return;
          if (p.seriesName === '股价') s += `${p.marker}股价: <b>${fmt(p.value)} ${curLabel}</b><br/>`;
          else s += `${p.marker}${p.seriesName}: <b>${fmtM(p.value)}${unit}</b><br/>`;
        });
        s += annGroupTip(annGroupNear(annByDate, dates[i], 14));
        if (S.sigma && b.std > 0) {
          const atLast = i === dates.length - 1;
          const mv = atLast ? b.cur : +mult[i];
          const z = (mv - b.mean) / b.std;
          s += `<span style="color:${th.multColor}">当前估值 ${z >= 0 ? '+' : ''}${z.toFixed(2)}σ`
            + `（均值 ${fmtM(b.mean)}${unit} · σ ${fmtM(b.std)}${unit}）</span><br/>`;
        }
        return s;
      },
    },
    xAxis: {
      type: 'category', data: dates, boundaryGap: false,
      axisLine: { lineStyle: { color: th.axisLine } },
      axisLabel: {
        color: th.axisText, fontSize: 10, hideOverlap: true,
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
        nameTextStyle: { color: th.priceColor, fontSize: 11, align: 'left' },
        axisLabel: { color: th.priceColor, fontSize: 10, formatter: v => fmtM(v) },
        splitLine: { lineStyle: { color: th.splitLine } },
        axisLine: { show: false }, axisTick: { show: false },
      },
      {
        type: 'value', position: 'right', scale: true,
        name: isIndex ? '' : (METRIC[S.metric].axis + ' (右轴)'),
        nameTextStyle: { color: th.multColor, fontSize: 11, align: 'right' },
        min: isIndex ? undefined : sc.min, max: isIndex ? undefined : sc.max,
        interval: isIndex ? undefined : sc.step,
        axisLabel: { color: th.multColor, fontSize: 10, formatter: v => fmt(v, decimals) + unit },
        splitLine: { show: false },
        axisLine: { show: false }, axisTick: { show: false },
      },
    ],
    series: [
      {
        name: isIndex ? '指数点位' : METRIC[S.metric].axis, type: 'line', symbol: 'none', smooth: true,
        yAxisIndex: isIndex ? 0 : 1, data: mult, z: 3,
        lineStyle: { color: th.multColor, width: 2 },
        markArea: {
          silent: true,
          data: [
            area(bd.p25, bd.p75, th.dk ? 'rgba(169,139,224,.07)' : 'rgba(121,80,184,.045)'),
            ...(S.sigma && b.std > 0 ? [area(b.sigma.lower, b.sigma.upper, th.dk ? 'rgba(169,139,224,.10)' : 'rgba(121,80,184,.07)')] : []),
          ],
        },
        markLine: {
          silent: true, symbol: 'none',
          data: [
            refLine(bd.p90, 'P90', 'rgba(200,50,43,.55)', 1, 'dotted'),
            refLine(bd.p75, 'P75', 'rgba(200,50,43,.32)', 1, 'dotted'),
            refLine(bd.p50, 'P50', th.muted, 1.25, 'dashed'),
            refLine(bd.p25, 'P25', 'rgba(31,138,95,.36)', 1, 'dotted'),
            refLine(bd.p10, 'P10', 'rgba(31,138,95,.58)', 1, 'dotted'),
            ...(S.sigma && b.std > 0 ? [
              { yAxis: +b.sigma.upper.toFixed(4), name: '+1σ', lineStyle: { color: 'rgba(121,80,184,.60)', width: 1.2, type: 'dashed' }, label: { show: true, formatter: '+1σ', position: 'insideStartTop', color: th.multColor, fontSize: 10 } },
              { yAxis: +b.sigma.lower.toFixed(4), name: '-1σ', lineStyle: { color: 'rgba(121,80,184,.60)', width: 1.2, type: 'dashed' }, label: { show: true, formatter: '-1σ', position: 'insideStartBottom', color: th.multColor, fontSize: 10 } },
            ] : []),
          ],
        },
      },
      {
        name: '股价', type: 'line', symbol: 'none', smooth: true, yAxisIndex: 0, data: price, z: 4,
        lineStyle: { color: th.priceColor, width: 1.7, opacity: isIndex ? 0 : 1 },
        areaStyle: isIndex ? undefined : {
          color: {
            type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: th.dk ? 'rgba(111,168,214,.14)' : 'rgba(43,95,138,.10)' },
              { offset: 1, color: 'rgba(43,95,138,0)' },
            ],
          },
        },
      },
      {
        name: '预期调整', type: 'scatter', data: annScatter, yAxisIndex: 0, z: 7,
        emphasis: { scale: 1.4 },
      },
      {
        name: '当前', type: 'scatter', symbolSize: 11, yAxisIndex: isIndex ? 0 : 1, data: curData, z: 6,
        itemStyle: { color: th.multColor, borderColor: '#fff', borderWidth: 2 },
      },
    ],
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

  const th = chartTheme();
  const dense = labels.length > 10;
  chart.setOption({
    animation: false,
    grid: { left: 48, right: 16, top: 30, bottom: dense ? 62 : 34 },
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' },
      backgroundColor: th.tipBg, borderColor: th.tipBorder, borderWidth: 1,
      textStyle: { color: th.tipText, fontSize: 12 },
      formatter: pp => {
        const i = pp[0].dataIndex, x = all[i];
        const kindTxt = i >= nAct ? (x.src === 'yf' ? 'Yahoo Finance 共识' : x.derived ? '推算' : '一致预期') : '实际';
        const val = x[vkey];
        const fy = (x.fyLabel && p.fye !== 12) ? ` <span style="color:${th.muted}">${x.fyLabel}</span>` : '';
        return `<b>${x.label}</b>${fy}　<span style="color:${th.muted}">${kindTxt}${x.nAnalysts ? ` (${x.nAnalysts}家)` : ''}</span><br/>`
          + `${cfg.name} ${vkey === 'rev' ? bigNum(val) : fmt(val, 3)} ${esc(p.cur || '')}<br/>`
          + `同比 <b>${x[ykey] == null ? '—' : pctSign(x[ykey])}</b>`
          + (raw[i] != null && Math.abs(raw[i]) > CAP ? `<br/><span style="color:${th.muted}">柱子已截断显示</span>` : '');
      },
    },
    xAxis: {
      type: 'category', data: labels,
      axisLine: { lineStyle: { color: th.axisLine } },
      axisLabel: { color: th.axisText, fontSize: 10, interval: 0, rotate: dense ? 40 : 0, hideOverlap: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value', min: yMin, max: yMax, interval: yStep,
      axisLabel: { color: th.axisText, fontSize: 10, formatter: v => v + '%' },
      splitLine: { lineStyle: { color: th.splitLine } },
      axisLine: { show: false }, axisTick: { show: false },
    },
    series: [{
      type: 'bar', data, barMaxWidth: 30,
      markLine: { symbol: 'none', silent: true, data: [{ yAxis: 0, lineStyle: { color: th.axisLine, width: 1 } }], label: { show: false } },
    }],
  }, true);

  $(cfg.legend).innerHTML = `
    <span><i style="background:#c8322b"></i>同比增长</span>
    <span><i style="background:#1f8a5f"></i>同比下降</span>
    <span><i style="background:rgba(200,50,43,.28);border:1px dashed #c8322b"></i>虚线 = 一致预期${fwdList.length ? '（' + fwdList.length + ' 期' + (fwdList.some(f => f.src === 'yf') ? ' · Yahoo Finance 优先' : fwdList.some(f => f.derived) ? '，含推算' : '') + '）' : '（暂无共识）'}</span>`;

  if (box) {
    const showFy = p.fye !== 12;
    const head = `<thead><tr><th>预期期间</th>${showFy ? '<th>财年</th>' : ''}`
      + `<th class="num">${cfg.name}（${esc(p.cur || '')}）</th><th class="num">同比</th><th>来源</th></tr></thead>`;
    const rows = p.fwd.filter(f => f[vkey] != null);
    const gap = p.fwd.length - rows.length;
    const srcTxt = f => f.src === 'yf' ? ('Yahoo Finance 共识' + (f.nAnalysts ? ` (${f.nAnalysts}家)` : ''))
      : f.src === 'yf_fy' ? 'Yahoo 年度共识推算'
      : f.src === 'fy' ? '年度共识推算'
      : f.derived ? '半年共识推算' : 'TradingView 共识';
    box.innerHTML = rows.length ? `<table class="mini">${head}<tbody>${rows.map(f => `<tr>
        <td>${esc(f.label)}</td>
        ${showFy ? `<td class="muted">${esc(f.fyLabel || '')}</td>` : ''}
        <td class="num">${vkey === 'rev' ? bigNum(f[vkey]) : fmt(f[vkey], 3)}</td>
        <td class="num ${f[ykey] == null ? '' : f[ykey] >= 0 ? 'up' : 'down'}">${f[ykey] == null ? '—' : pctSign(f[ykey])}</td>
        <td class="muted">${srcTxt(f)}</td>
      </tr>`).join('')}</tbody></table>`
      : `<div class="fwd-empty">暂无该口径的一致预期，图上只画实际值</div>`;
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
    const pe = ntmPeOf(x, px);
    const ps = ntmPsOf(x, px);
    const st = S.peerStats && S.peerStats[x.key];
    const pct = st ? (S.metric === 'ps' ? st.pctPs : S.metric === 'pb' ? st.pctPb : st.pctPe) : null;
    const growth = peerGrowth(x);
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
  if (x.fwdGrowthEps != null && isFinite(x.fwdGrowthEps)) return x.fwdGrowthEps * 100;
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

/** 同业的前瞻倍数：实时价 ÷ 未来 12 个月一致预期（与主图同一口径） */
function ntmPeOf(x, pxOverride) {
  const px = (pxOverride > 0) ? pxOverride : x.close;
  if (!px || !(x.fyEps > 0)) return null;
  return px / x.fyEps;
}

function ntmPsOf(x, pxOverride) {
  if (!x.mcap || !(x.fyRev > 0)) return null;
  const ratio = (pxOverride > 0 && x.close > 0) ? (pxOverride / x.close) : 1;
  return (x.mcap * ratio) / x.fyRev;
}

/** 逐只补历史分位：并发 8，边算边填，使用实时股价 */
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
    const livePx = S.peerLive && S.peerLive[x.key] && S.peerLive[x.key].price > 0 ? S.peerLive[x.key].price : x.close;
    const q = { price: livePx, tvTicker: EX2TX[ex] ? code + '.' + EX2TX[ex] : null };
    const fund = { mcap: x.mcap, close: x.close, epsT: x.epsT, revT: x.revT, fyEps: x.fyEps, fyRev: x.fyRev, fwdGrowthEps: x.fwdGrowthEps };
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
  await Promise.all(Array.from({ length: 8 }, () => worker()));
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

/* ---------------- 快捷样本（跨市场 + 自选） ---------------- */
function renderChips(which) {
  const idx = which || ($('#indexTabs button.on') || { dataset: { index: 'hsi' } }).dataset.index;
  const list = idx === 'watch'
    ? S.watchlist
    : ((window.UNIVERSE || { indices: {} }).indices[idx] || { members: [] }).members;
  if (!list.length) {
    $('#chips').innerHTML = '<span class="muted" style="font-size:12px;padding:4px 0">暂无自选，点击股票名称旁的 ☆ 即可加入自选</span>';
    return;
  }
  $('#chips').innerHTML = list.map(c => `<button class="chip" data-code="${esc(c.code)}">
      <b>${esc(c.code.replace(/\.(HK|SH|SZ)$/, ''))}</b>${esc(c.name || '')}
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
