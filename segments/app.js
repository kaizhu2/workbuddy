/* 业务分部透视 · Business Segment Breakdown
 *
 * 数据两层：
 *   1) 已入库公司：读 ./co/{mkt}_{code}.json（云端 workflow 每日凌晨增量更新）
 *   2) 未入库公司：线上实时抓取兜底（东财 F10 + 腾讯行情，与流水线同口径）
 *
 * 图表：堆叠柱 = 各分部收入（左轴），折线 = 分部收入同比（右轴），图例可开关，
 *       年度 / 季度标签切换（无季报披露的港股公司显示半年度）。
 */
'use strict';

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const ESC = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const N = v => { const f = typeof v === 'number' ? v : parseFloat(v); return isFinite(f) ? f : null; };

const PALETTE = ['#2b5f8a', '#c8322b', '#d07a1e', '#159a8f', '#5b4a8a', '#a9812f',
  '#7a9a3d', '#b0576e', '#3f7fa5', '#8a6d3b', '#c05a2e', '#4a8a6d', '#9570b8', '#6b8f9e'];

const CCY = { A: '人民币', HK: '港元', US: '美元' };
const MKT_NAME = { A: 'A股', HK: '港股', US: '美股' };
const UPD_WF = 'segments-daily.yml';
const TAB_KEY = 'wb.segments.tab';

const S = { sym: null, doc: null, mode: localStorage.getItem(TAB_KEY) || 'interim' };

function status(msg, cls) {
  const el = $('#status');
  if (!msg) { el.style.display = 'none'; el.innerHTML = ''; return; }
  el.style.display = '';
  el.className = 'status ' + (cls || 'loading');
  el.innerHTML = (cls === 'loading' ? '<span class="spin"></span>' : '') + msg;
}

function fmtYi(v, digits) {
  if (v == null || !isFinite(v)) return '—';
  const a = Math.abs(v);
  const d = digits != null ? digits : (a >= 10000 ? 0 : a >= 100 ? 1 : a >= 10 ? 1 : 2);
  return v.toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d });
}
function fmtPct(v, digits) {
  if (v == null || !isFinite(v)) return '—';
  return (v > 0 ? '+' : '') + v.toFixed(digits == null ? 1 : digits) + '%';
}
function clsOf(v) { return v == null ? '' : (v > 0 ? 'up' : v < 0 ? 'down' : 'flat'); }

/* ---------------- 搜索与标的解析 ---------------- */

let INDEX = null;
async function loadIndex() {
  if (INDEX) return INDEX;
  try {
    INDEX = await fetch('./data/index.json?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : null);
  } catch (e) { INDEX = null; }
  return INDEX;
}

function matchIndex(q) {
  if (!INDEX || !q) return [];
  const s = q.trim().toLowerCase();
  if (!s) return [];
  const scored = [];
  (INDEX.items || []).forEach(it => {
    const code = String(it.code || '').toLowerCase();
    const name = String(it.name || '').toLowerCase();
    let sc = -1;
    if (code === s || name === s) sc = 100;
    else if (code.startsWith(s)) sc = 80;
    else if (name.startsWith(s)) sc = 70;
    else if (code.includes(s)) sc = 50;
    else if (name.includes(s)) sc = 45;
    if (sc >= 0) scored.push({ sc, has: !!(it.file && it.segAnnual), it });
  });
  scored.sort((a, b) => b.sc - a.sc || (b.has - a.has));
  return scored.slice(0, 12).map(x => x.it);
}

function parseSym(text) {
  const s = String(text || '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{6})(?:\.(SH|SZ|BJ))?$/i);
  if (m) {
    const code = m[1], suf = (m[2] || '').toUpperCase() ||
      (code[0] === '6' ? 'SH' : code[0] === '4' || code[0] === '8' ? 'BJ' : 'SZ');
    return { mkt: 'A', code: code + '.' + suf };
  }
  m = s.match(/^(\d{4,5})(?:\.HK)?$/i);
  if (m) return { mkt: 'HK', code: m[1].padStart(5, '0') + '.HK' };
  m = s.match(/^([A-Za-z][A-Za-z0-9.\-]{0,9})$/);
  if (m) return { mkt: 'US', code: m[1].toUpperCase() };
  return null;
}

/* ---------------- 数据加载（本地快照 → 线上兜底） ---------------- */

function coFile(sym) {
  return './data/co/' + sym.mkt + '_' + sym.code + '.json';
}

async function loadDoc(sym) {
  // ① 本地快照（?_= 时间戳时强制线上）
  const force = /[?&]_=/.test(location.search);
  if (!force) {
    try {
      const r = await fetch(coFile(sym) + '?t=' + Date.now(), { cache: 'no-store' });
      if (r.ok) {
        const j = await r.json();
        if (j && j.segments) return { doc: j, from: 'cache' };
      }
    } catch (e) { /* 走兜底 */ }
  }
  // ② 线上实时抓取兜底
  status('本地快照缺失，正在线上实时抓取「' + sym.code + '」的分部与 KPI…', 'loading');
  const doc = await fetchRemote(sym);
  return { doc, from: 'remote' };
}

/* ============ 线上兜底抓取（与流水线 tools/segments 同口径的浏览器实现） ============ */

const EM = 'https://datacenter-web.eastmoney.com/api/data/v1/get';

function emUrl(p) {
  return EM + '?' + Object.keys(p).map(k => k + '=' + encodeURIComponent(p[k])).join('&');
}
async function emGet(p, ms) {
  const ctl = ('AbortController' in window) ? new AbortController() : null;
  const t = ctl ? setTimeout(() => ctl.abort(), ms || 20000) : null;
  try {
    const r = await fetch(emUrl(p), { cache: 'no-store', signal: ctl ? ctl.signal : undefined });
    const j = await r.json();
    return ((j.result || {}).data) || [];
  } finally { if (t) clearTimeout(t); }
}
function usFilter(code) {
  return '(SECUCODE in ("' + ['.O', '.N', '.A', ''].map(s => code + s).join('","') + '"))';
}
function mktFilter(sym) {
  return sym.mkt === 'US' ? usFilter(sym.code) : '(SECUCODE="' + sym.code + '")';
}
const TXQ = 'https://qt.gtimg.cn/q=';
async function txQuote(sym) {
  const tx = sym.mkt === 'A'
    ? ({ SH: 'sh', SZ: 'sz', BJ: 'bj' }[sym.code.split('.')[1]] || 'sh') + sym.code.split('.')[0]
    : (sym.mkt === 'HK' ? 'hk' : 'us') + sym.code.split('.')[0];
  const buf = await fetch(TXQ + tx).then(r => r.arrayBuffer());
  const txt = new TextDecoder('gbk').decode(buf);
  const m = txt.match(/="([^"]*)"/);
  return m ? m[1].split('~') : null;
}

const DROP_RE = /合计|总计|抵销|抵消|消除部门间|其中\s*[:：]|其他\s*[（(]\s*补充\s*[)）]|其他补充/;
const clean = s => String(s || '').replace(/\s+/g, '').replace(/（/g, '(').replace(/）/g, ')');
const normKey = s => {
  let k = clean(s).toLowerCase().replace(/[()（）\s*·、,，。:/：\\/\-—_]+/g, '');
  if (k.startsWith('其他') && k.length > 2 && k.slice(2) !== '业务' && k.slice(2) !== '补充') k = k.slice(2);
  return k;
};
const FQ_MAP = { 一季报: 1, 中报: 2, 半年报: 2, 三季报: 3, 年报: 4 };
function fqOf(name, date) {
  for (const k in FQ_MAP) if (String(name || '').includes(k)) return FQ_MAP[k];
  const m = /-(\d{2})$/.exec(date || '');
  return m ? ({ '03': 1, '06': 2, '09': 3, '12': 4 }[m[1]] || null) : null;
}
function fyOf(name, date) {
  const m = /(\d{4})/.exec(String(name || ''));
  return m ? parseInt(m[1], 10) : parseInt((date || '2000').slice(0, 4), 10);
}

async function remoteSegRows(sym) {
  const map = rows => rows.map(r => ({
    date: String(r.REPORT_DATE || '').slice(0, 10), name: r.REPORT_NAME || '',
    item: clean(sym.mkt === 'A' ? r.ITEM_NAME : (r.PRODUCT_NAME_SIMPLE || r.PRODUCT_NAME)),
    value: N(r.MAIN_BUSINESS_INCOME),
    total: sym.mkt === 'A' ? N(r.TOTAL_BUSINESS_INCOME) : null,
    type: sym.mkt === 'A' ? String(r.MAINOP_TYPE || '') : 'p',
    isTotal: sym.mkt === 'A' ? null : String(r.IS_TOTAL),
    ccy: sym.mkt === 'A' ? null : String(r.CURRENCY || '').toUpperCase(),
  }));
  if (sym.mkt === 'A') {
    return emGet({ reportName: 'RPT_F10_FN_MAINOP', columns: 'ALL', pageSize: '800', pageNumber: '1',
      source: 'F10', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: mktFilter(sym) }, 30000).then(map);
  }
  if (sym.mkt === 'HK') {
    return emGet({ reportName: 'RPT_HKF10_INFO_PRODUCTSTRUCTURE', columns: 'ALL', pageSize: '1200', pageNumber: '1',
      source: 'F10', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: mktFilter(sym) }, 30000).then(map);
  }
  return emGet({ reportName: 'RPT_USF10_INFO_PRODUCTSTRUCTURE', columns: 'ALL', pageSize: '1500', pageNumber: '1',
    source: 'SECURITIES', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: mktFilter(sym) }, 30000).then(map);
}

function buildPeriods(raw) {
  const byDate = {};
  raw.forEach(r => { if (r.date) (byDate[r.date] = byDate[r.date] || []).push(r); });
  const periods = [];
  Object.keys(byDate).forEach(d => {
    const rows = byDate[d];
    const fq = fqOf(rows[0].name, d);
    if (!fq) return;
    const fy = fyOf(rows[0].name, d);
    const types = new Set(rows.map(r => r.type));
    const tp = sym => types.has(sym) ? sym : null;
    const tpref = tp('2') || tp('1') || tp('p') || '3';
    let total = null;
    rows.forEach(r => { if (r.isTotal === '1' && r.value) total = r.value; });
    if (total == null) rows.forEach(r => { if (r.total && total == null) total = r.total; });
    const parts = [];
    const seen = new Set();
    rows.forEach(r => {
      if (r.type !== tpref) return;
      if (!r.item || DROP_RE.test(r.item) || seen.has(r.item)) return;
      if (!(r.value > 0)) return;
      seen.add(r.item);
      parts.push({ name: r.item, value: r.value });
    });
    if (!parts.length) return;
    parts.sort((a, b) => b.value - a.value);
    periods.push({ date: d, name: rows[0].name, fy, fq, annual: fq === 4,
      caliber: ({ '2': '产品', '1': '行业', '3': '地区', p: '产品' })[tpref],
      cumTotal: total || parts.reduce((s, p) => s + p.value, 0), parts });
  });
  periods.sort((a, b) => a.date < b.date ? -1 : 1);
  return periods;
}

function decumulate(periods) {
  const groups = {};
  periods.forEach(p => (groups[p.fy + '|' + p.caliber] = groups[p.fy + '|' + p.caliber] || []).push(p));
  const out = [];
  Object.values(groups).forEach(ps => {
    ps.sort((a, b) => a.fq - b.fq);
    let prev = null;
    ps.forEach(p => {
      const q = Object.assign({}, p);
      if (p.annual) { q.parts = p.parts; q.total = p.cumTotal; }
      else if (!prev) {
        if (p.fq > 2) { prev = p; return; }
        q.parts = p.parts; q.total = p.cumTotal;
      } else if (prev.fq === p.fq - 1) {
        const pv = {};
        prev.parts.forEach(x => { const k = normKey(x.name); pv[k] = (pv[k] || 0) + x.value; });
        const parts = []; let residual = 0;
        p.parts.forEach(x => {
          const v = x.value - (pv[normKey(x.name)] || 0);
          if (v > 0) parts.push({ name: x.name, value: Math.round(v * 1e4) / 1e4 });
          else residual += v;
        });
        const tot = p.cumTotal - prev.cumTotal;
        if (!parts.length || tot <= 0) { prev = p; return; }
        const gap = tot - parts.reduce((s, x) => s + x.value, 0);
        if (gap > tot * 0.005) {
          const ex = parts.find(x => x.name === '其他' || x.name === '其他业务');
          if (ex) ex.value = Math.round((ex.value + gap) * 1e4) / 1e4;
          else parts.push({ name: '其他/口径调整', value: Math.round(gap * 1e4) / 1e4 });
        }
        q.parts = parts.filter(x => x.value > 0);
        q.total = Math.round(q.parts.reduce((s, x) => s + x.value, 0) * 1e4) / 1e4;
      } else { prev = p; return; }
      out.push(q);
      prev = p;
    });
  });
  out.sort((a, b) => a.date < b.date ? -1 : 1);
  return out;
}

function packSeries(sym, single, years, nInterim) {
  const byFy = {};
  single.forEach(p => { if (p.annual) byFy[p.fy] = p; });
  const annuals = Object.keys(byFy).map(k => byFy[k]).slice(-years);
  const interimsAll = single.filter(p => !p.annual);
  const hasQ = interimsAll.some(p => p.fq === 1 || p.fq === 3);
  single.forEach(p => {
    if (p.label !== undefined) return;
    if (p.fq === 2 && !hasQ) p.label = p.fy + 'H1';
    else p.label = p.annual ? 'FY' + p.fy : p.fy + 'Q' + p.fq;
  });
  const events = [];
  let prev = null;
  single.forEach(p => {
    if (prev) {
      const curKeys = new Set(p.parts.map(x => normKey(x.name)));
      const prevKeys = new Set(prev.parts.map(x => normKey(x.name)));
      const added = p.parts.map(x => x.name).filter(n => normKey(n) && !prevKeys.has(normKey(n)) && n !== '其他/口径调整');
      const removed = prev.parts.map(x => x.name).filter(n => normKey(n) && !curKeys.has(normKey(n)) && n !== '其他/口径调整');
      if (added.length || removed.length || p.caliber !== prev.caliber) {
        const msgs = [];
        if (p.caliber !== prev.caliber) msgs.push('披露口径由「' + prev.caliber + '」改为「' + p.caliber + '」');
        if (removed.length) msgs.push('停披 / 并入其他：' + removed.slice(0, 4).join('、'));
        if (added.length) msgs.push('新增披露：' + added.slice(0, 4).join('、'));
        events.push({ date: p.date, label: p.label, text: msgs.join('；') });
      }
    }
    prev = p;
  });
  const pack = p => ({ label: p.label, date: p.date, caliber: p.caliber,
    total: Math.round(p.total / 1e8 * 1000) / 1000,
    parts: p.parts.map(x => ({ name: x.name, value: Math.round(x.value / 1e8 * 1000) / 1000 })) });
  return { unit: ({ CNY: '亿元', HKD: '亿港元', USD: '亿美元' })[sym._ccy || ({ A: 'CNY', HK: 'HKD', US: 'USD' })[sym.mkt]] || '',
    annual: annuals.map(pack), interim: interimsAll.slice(-nInterim).map(pack),
    events: events.slice(-40), hasQuarterly: hasQ,
    source: sym.mkt === 'A' ? '东方财富 F10 主营构成' : '东方财富 F10 产品结构' };
}

async function fetchRemote(sym) {
  // 先取分部行（含披露币种），再并行取财务 / 概况 / 行情
  const rows = await remoteSegRows(sym).catch(() => []);
  sym._ccy = (rows.find(r => r.ccy) || {}).ccy || null;
  const [quote, fin, prof] = await Promise.all([
    txQuote(sym).catch(() => null),
    remoteFin(sym).catch(() => ({ kpi: {}, meta: {} })),
    remoteProfile(sym).catch(() => ({})),
  ]);
  if (!fin.meta) fin.meta = {};
  if (sym._ccy) fin.meta.ccy = sym._ccy;
  const series = rows.length ? packSeries(sym, decumulate(buildPeriods(rows)), 12, 12)
    : { unit: '', annual: [], interim: [], events: [], hasQuarterly: false, source: null, ccy: sym._ccy || null };
  const f = quote || [];
  const price = N(f[3]);
  const q = { name: f[1] || prof.orgName || sym.code, price, prev: N(f[4]), chgPct: N(f[32]),
    mcap: N(f[45]), quoteTime: f[30] || null };
  const kpi = fin.kpi || {};
  const val = {};
  if (q.mcap) {
    if (sym.mkt === 'HK') { val.pe = kpi.peTtm || null; val.pb = kpi.pb || null; }
    else if (sym.mkt === 'A') {
      val.pe = N(f[39]) || (kpi.npTtm ? Math.round(q.mcap / (kpi.npTtm / 1e8) * 100) / 100 : null);
      val.pb = N(f[46]) || (q.price && kpi.bps ? Math.round(q.price / kpi.bps * 100) / 100 : null);
    } else {
      val.pe = kpi.npTtm ? Math.round(q.mcap / (kpi.npTtm / 1e8) * 100) / 100 : null;
      val.pb = kpi.equity ? Math.round(q.mcap / (kpi.equity / 1e8) * 100) / 100 : null;
    }
    val.ps = kpi.revTtm ? Math.round(q.mcap / (kpi.revTtm / 1e8) * 100) / 100 : null;
  }
  const YoY = sym.mkt === 'US' ? 1 : 1;
  return {
    v: 1, updated: new Date().toLocaleString('zh-CN', { hour12: false }), mkt: sym.mkt, code: sym.code,
    name: q.name || sym.code, nameEn: prof.nameEn || null,
    profile: { industry: prof.industry, employees: prof.employees, address: prof.address,
      listingDate: prof.listingDate, chairman: prof.chairman, market: prof.market,
      mainBusiness: prof.mainBusiness, region: prof.region },
    quote: q,
    valuation: { pe: val.pe, pb: val.pb, ps: val.ps },
    kpi, finMeta: fin.meta || {},
    segments: series,
    _remote: true,
  };
}

async function remoteProfile(sym) {
  const rn = { A: 'RPT_F10_BASIC_ORGINFO', HK: 'RPT_HKF10_INFO_ORGPROFILE', US: 'RPT_USF10_INFO_ORGPROFILE' }[sym.mkt];
  const src = sym.mkt === 'US' ? 'SECURITIES' : 'F10';
  const rows = await emGet({ reportName: rn, columns: 'ALL', pageSize: '2', pageNumber: '1', source: src, client: 'PC', filter: mktFilter(sym) }, 20000);
  const r = rows[0] || {};
  const g = k => (r[k] != null && r[k] !== 'None' && r[k] !== '') ? r[k] : null;
  return { orgName: g('ORG_NAME'), nameEn: g('ORG_NAME_EN') || g('ORG_EN_ABBR'),
    employees: N(g('EMP_NUM')), address: g('ADDRESS') || g('REG_ADDRESS'),
    listingDate: (g('LISTING_DATE') || '').slice(0, 10) || null,
    chairman: g('CHAIRMAN'), industry: g('EM2016') || g('BELONG_INDUSTRY'),
    market: g('TRADE_MARKET') || g('BELONG_MARKET') || g('SECURITY_TYPE'),
    mainBusiness: g('MAIN_BUSINESS'), region: g('PROVINCE') || g('REG_PLACE') || g('COUNTRY') };
}

async function remoteFin(sym) {
  const out = { kpi: {}, meta: {} };
  const rowsOf = (rn, ps, src) => emGet({ reportName: rn, columns: 'ALL', pageSize: ps, pageNumber: '1',
    source: src || 'F10', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: mktFilter(sym) }, 25000)
    .then(rows => { rows.forEach(r => { r._fq = fqOf(r.REPORT_TYPE, String(r.REPORT_DATE || '').slice(0, 10)); r._fy = fyOf(r.REPORT_TYPE, String(r.REPORT_DATE || '').slice(0, 10)); }); return rows.filter(r => r._fq).sort((a, b) => a._fy - b._fy || a._fq - b._fq); });
  function ttm(rows, key) {
    if (!rows.length) return [null, null];
    const L = rows[rows.length - 1];
    const latest = N(L[key]);
    if (L._fq === 4) return [latest, latest];
    const pa = [...rows].reverse().find(r => r._fq === 4 && r._fy === L._fy - 1);
    const ps = [...rows].reverse().find(r => r._fq === L._fq && r._fy === L._fy - 1);
    if (!pa || !ps || [latest, N(pa[key]), N(ps[key])].some(v => v == null)) return [null, latest];
    return [latest + N(pa[key]) - N(ps[key]), latest];
  }
  const k = out.kpi;
  if (sym.mkt === 'A') {
    const rows = await rowsOf('RPT_F10_FINANCE_MAINFINADATA', '80');
    if (!rows.length) return out;
    const L = rows[rows.length - 1];
    [k.revTtm, k.revLatestCum] = ttm(rows, 'TOTALOPERATEREVE');
    [k.npTtm, k.npLatestCum] = ttm(rows, 'PARENTNETPROFIT');
    k.revYoy = N(L.TOTALOPERATEREVETZ); k.npYoy = N(L.PARENTNETPROFITTZ);
    k.grossMargin = N(L.XSMLL); k.netMargin = N(L.XSJLL); k.roe = N(L.ROEJQ);
    k.debtRatio = N(L.ZCFZL); k.eps = N(L.EPSJB); k.bps = N(L.BPS); k.ocfPerShare = N(L.MGJYXJJE);
    out.meta.reportDate = String(L.REPORT_DATE || '').slice(0, 10);
    out.meta.reportType = L.REPORT_TYPE || '';
    out.meta.ttmOk = k.revTtm != null && k.npTtm != null;
    out.meta.ccy = 'CNY';
  } else if (sym.mkt === 'HK') {
    const rows = await rowsOf('RPT_HKF10_FN_MAININDICATOR', '80');
    if (!rows.length) return out;
    const L = rows[rows.length - 1];
    [k.revTtm, k.revLatestCum] = ttm(rows, 'OPERATE_INCOME');
    [k.npTtm, k.npLatestCum] = ttm(rows, 'HOLDER_PROFIT');
    k.revYoy = N(L.OPERATE_INCOME_YOY); k.npYoy = N(L.HOLDER_PROFIT_YOY);
    k.grossMargin = N(L.GROSS_PROFIT_RATIO); k.netMargin = N(L.NET_PROFIT_RATIO);
    k.roe = N(L.ROE_YEARLY) || N(L.ROE_AVG); k.debtRatio = N(L.DEBT_ASSET_RATIO);
    k.eps = N(L.BASIC_EPS); k.bps = N(L.BPS);
    k.peTtm = N(L.PE_TTM); k.pb = N(L.PB_TTM);
    k.divYield = N(L.DIVIDEND_RATE); k.payout = N(L.DIVI_RATIO);
    out.meta.reportDate = String(L.REPORT_DATE || '').slice(0, 10);
    out.meta.reportType = L.REPORT_TYPE || '';
    out.meta.ttmOk = k.revTtm != null && k.npTtm != null;
    out.meta.ccy = 'HKD';
  } else {
    const rows = await emGet({ reportName: 'RPT_USF10_FN_GMAININDICATOR', columns: 'ALL', pageSize: '160', pageNumber: '1',
      source: 'SECURITIES', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: mktFilter(sym) }, 25000);
    const sq = rows.filter(r => String(r.DATE_TYPE || '') === '单季报')
      .sort((a, b) => String(a.REPORT_DATE || '') < String(b.REPORT_DATE || '') ? -1 : 1);
    const sum = (rs, key) => rs.reduce((s, r) => s + (N(r[key]) || 0), 0);
    if (sq.length >= 4) {
      const l4 = sq.slice(-4), p4 = sq.slice(-8, -4);
      k.revTtm = sum(l4, 'OPERATE_INCOME') || null;
      k.npTtm = sum(l4, 'PARENT_HOLDER_NETPROFIT') || null;
      if (p4.length && k.revTtm) {
        const pr = sum(p4, 'OPERATE_INCOME'), pn = sum(p4, 'PARENT_HOLDER_NETPROFIT');
        k.revYoy = pr ? (k.revTtm / pr - 1) * 100 : null;
        k.npYoy = pn > 0 ? (k.npTtm / pn - 1) * 100 : null;
      }
      k.grossMargin = k.revTtm ? sum(l4, 'GROSS_PROFIT') / k.revTtm * 100 : null;
      k.netMargin = (k.revTtm && k.npTtm) ? k.npTtm / k.revTtm * 100 : null;
    }
    const L = sq[sq.length - 1] || rows[rows.length - 1] || {};
    k.eps = N(L.BASIC_EPS); k.roe = N(L.ROE_AVG); k.debtRatio = N(L.DEBT_ASSET_RATIO);
    k.currentRatio = N(L.CURRENT_RATIO);
    out.meta.reportDate = String(L.REPORT_DATE || '').slice(0, 10);
    out.meta.reportType = L.REPORT_TYPE || '';
    out.meta.ttmOk = sq.length >= 4;
    out.meta.ccy = 'USD';
    try {
      const bal = await emGet({ reportName: 'RPT_USF10_FN_BALANCE', columns: 'ALL', pageSize: '120', pageNumber: '1',
        source: 'SECURITIES', client: 'PC', filter: mktFilter(sym) + " (REPORT_DATE='" + String(L.REPORT_DATE || '').slice(0, 10) + "')" }, 20000);
      for (const r of bal) {
        if (['归属于母公司股东权益', '股东权益合计', '所有者权益合计'].includes(String(r.ITEM_NAME || '')) && N(r.AMOUNT)) { k.equity = N(r.AMOUNT); break; }
      }
    } catch (e) { /* PB 缺失可接受 */ }
  }
  return out;
}

/* ---------------- 渲染：公司抬头 + KPI ---------------- */

function poolTags(list) {
  const names = { HKCONNECT: '港股通', HS300: '沪深300', ChiNext: '创业板指', STAR50: '科创50', SPX500: '标普500', NDX100: '纳指100' };
  return (list || []).map(t => '<span>' + ESC(names[t] || t) + '</span>').join('');
}

function renderCohead(doc) {
  const q = doc.quote || {};
  const chg = q.chgPct;
  const priceHTML = q.price ? '<div class="co-price"><div class="p num">' + fmtYi(q.price, 2) + '</div>'
    + '<div class="c num ' + clsOf(chg) + '">' + fmtPct(chg, 2) + '</div>'
    + '<div class="t">' + ESC(String(q.quoteTime || '').replace('T', ' ').slice(0, 16) || '') + '</div></div>' : '';
  const tags = [];
  tags.push('<span class="mktbadge mkt-' + doc.mkt + '">' + MKT_NAME[doc.mkt] + '</span>');
  if (doc.profile && doc.profile.industry) tags.push('<span>' + ESC(doc.profile.industry) + '</span>');
  if (doc.profile && doc.profile.market) tags.push('<span>' + ESC(doc.profile.market) + '</span>');
  const pool = (S.pool || []);
  $('#cohead').innerHTML =
    '<div class="co-title"><h2>' + ESC(doc.name) + (doc.nameEn ? ' <span class="co-code">' + ESC(doc.nameEn) + '</span>' : '')
    + '</h2><div class="co-tags">' + tags.join('') + '</div>'
    + (pool.length ? '<div class="pool-tags" style="margin-top:7px">' + poolTags(pool) + '</div>' : '')
    + (doc.profile && doc.profile.mainBusiness ? '<div class="co-desc">' + ESC(String(doc.profile.mainBusiness).slice(0, 160)) + '</div>' : '')
    + '</div>' + priceHTML;
}

function card(rowEl, cards) {
  rowEl.innerHTML = cards.filter(Boolean).map(c => {
    const sub = c.s ? '<div class="kc-sub">' + c.s + '</div>' : '';
    return '<div class="kcard" style="--ac:' + (c.ac || 'var(--blue)') + '">'
      + '<div class="kc-lbl">' + c.l + '</div>'
      + '<div class="kc-val' + (c.sm ? ' sm' : '') + (c.cls ? ' ' + c.cls : '') + '">' + (c.v == null ? '—' : c.v) + '</div>'
      + sub + '</div>';
  }).join('');
}

function renderKpi(doc) {
  const k = doc.kpi || {};
  const q = doc.quote || {};
  const val = doc.valuation || {};
  const ccy = doc.finMeta && doc.finMeta.ccy ? doc.finMeta.ccy : ({ A: 'CNY', HK: 'HKD', US: 'USD' })[doc.mkt];
  const ccyName = { CNY: '人民币', HKD: '港元', USD: '美元' }[ccy] || ccy;
  const mktCcyName = CCY[doc.mkt];
  const rep = (doc.finMeta && (doc.finMeta.reportType || '')) || '';
  const repDate = (doc.finMeta && doc.finMeta.reportDate) || '';
  const ttmNote = doc.finMeta && doc.finMeta.ttmOk === false ? 'TTM 缺口，最新报告期值' : null;

  // 行1：行情与估值
  card($('#kpiRow1'), [
    { l: '最新价（' + mktCcyName + '）', v: q.price != null ? fmtYi(q.price, 2) : null, cls: clsOf(q.chgPct), s: '今日 <b class="' + clsOf(q.chgPct) + '">' + fmtPct(q.chgPct, 2) + '</b>' },
    { l: '总市值（亿' + mktCcyName + '）', v: q.mcap != null ? fmtYi(q.mcap, 0) : null, s: q.floatMcap != null ? '流通市值 ' + fmtYi(q.floatMcap, 0) : null },
    { l: 'PE（TTM）', v: val.pe != null ? fmtYi(val.pe, 1) + '×' : null, ac: 'var(--purple)' },
    { l: 'PB', v: val.pb != null ? fmtYi(val.pb, 2) + '×' : null, ac: 'var(--purple)' },
    { l: 'PS（TTM）', v: val.ps != null ? fmtYi(val.ps, 2) + '×' : null, ac: 'var(--purple)' },
    { l: '股息率', v: k.divYield != null ? fmtYi(k.divYield, 2) + '%' : '—', ac: 'var(--gold)', s: k.payout != null ? '分红率 ' + fmtYi(k.payout, 1) + '%' : null },
    (q.high52 || q.low52) ? { l: '52 周区间', v: (q.low52 != null ? fmtYi(q.low52, 2) : '—') + ' ~ ' + (q.high52 != null ? fmtYi(q.high52, 2) : '—'), sm: true } : null,
    k.currentRatio ? { l: '流动比率', v: fmtYi(k.currentRatio, 2) } : null,
  ].filter(Boolean));

  // 行2：盈利与成长（财报币种）
  const finTag = ccy !== ({ A: 'CNY', HK: 'HKD', US: 'USD' })[doc.mkt] ? '（' + ccyName + '）' : '（' + ccyName + '）';
  card($('#kpiRow2'), [
    { l: '营业收入 TTM' + finTag, v: k.revTtm != null ? fmtYi(k.revTtm / 1e8, 0) : null, ac: 'var(--blue)', s: '同比 <b class="' + clsOf(k.revYoy) + '">' + fmtPct(k.revYoy) + '</b>' },
    { l: '归母净利 TTM' + finTag, v: k.npTtm != null ? fmtYi(k.npTtm / 1e8, 0) : null, ac: 'var(--blue)', s: '同比 <b class="' + clsOf(k.npYoy) + '">' + fmtPct(k.npYoy) + '</b>' },
    { l: '毛利率', v: k.grossMargin != null ? fmtYi(k.grossMargin, 1) + '%' : null, s: rep ? ESC(rep + ' ' + repDate) : null },
    { l: '净利率', v: k.netMargin != null ? fmtYi(k.netMargin, 1) + '%' : null },
    { l: 'ROE', v: k.roe != null ? fmtYi(k.roe, 1) + '%' : null, s: doc.mkt === 'US' ? '最新单季（未年化）' : (ttmNote || '加权 / 年化') },
    { l: '资产负债率', v: k.debtRatio != null ? fmtYi(k.debtRatio, 1) + '%' : null },
    k.eps ? { l: 'EPS（' + ccyName + '）', v: fmtYi(k.eps, 2) } : null,
    k.ocfPerShare ? { l: '每股经营现金流', v: fmtYi(k.ocfPerShare, 2) } : (k.bps ? { l: '每股净资产', v: fmtYi(k.bps, 2) } : null),
  ].filter(Boolean));

  // 行3：概况
  const p = doc.profile || {};
  card($('#kpiRow3'), [
    p.industry ? { l: '所属行业', v: ESC(String(p.industry).slice(0, 14)), sm: true, s: p.market ? ESC(p.market) : null } : null,
    p.employees ? { l: '员工数', v: fmtYi(p.employees, 0) + ' 人' } : null,
    (p.address || p.region) ? { l: '总部 / 注册地', v: ESC(String((p.address || p.region)).slice(0, 18)), sm: true } : null,
    p.listingDate ? { l: '上市日期', v: ESC(p.listingDate), sm: true } : null,
    p.chairman ? { l: '董事长', v: ESC(String(p.chairman).slice(0, 12)), sm: true } : null,
    repDate ? { l: '最新报告期', v: ESC(rep), sm: true, s: ESC(repDate) + (ttmNote ? ' · ' + ttmNote : '') } : null,
    doc._remote ? { l: '数据来源', v: '线上实时抓取', sm: true, s: '该标的暂未入库，数据为页面即时抓取' } : null,
    doc.updated ? { l: '快照时间', v: ESC(String(doc.updated).slice(0, 16)), sm: true } : null,
  ].filter(Boolean));

  $('#hdmeta').innerHTML = '数据截至 <b>' + ESC(String(q.quoteTime || doc.updated || '').slice(0, 16)) + '</b><br>' + (doc._remote ? '线上实时抓取 · 仅供参考' : '每日云端更新 · 仅供参考');
}

/* ---------------- 渲染：业务分部图 ---------------- */

let chart = null;

function renderSegTabs(doc) {
  const seg = doc.segments || {};
  const hasQ = seg.hasQuarterly;
  const tabs = [
    { key: 'interim', label: hasQ ? '季度' : '半年度' },
    { key: 'annual', label: '年度' },
  ];
  if (!seg.annual || !seg.annual.length) { S.mode = 'interim'; }
  if (!seg.interim || !seg.interim.length) { S.mode = 'annual'; }
  $('#segTabs').innerHTML = tabs.map(t =>
    '<button data-k="' + t.key + '"' + (S.mode === t.key ? ' class="on"' : '') + '>' + t.label + '</button>').join('');
  $$('#segTabs button').forEach(b => b.onclick = () => {
    S.mode = b.dataset.k;
    try { localStorage.setItem(TAB_KEY, S.mode); } catch (e) {}
    renderSegTabs(doc); renderSegChart(doc);
  });
}

function renderSegChart(doc) {
  const seg = doc.segments || {};
  const rows = (S.mode === 'annual' ? seg.annual : seg.interim) || [];
  const host = $('#segChart');
  const foot = $('#segFoot');
  const evBox = $('#segEvents');
  if (!rows.length) {
    host.innerHTML = '<div class="chart-empty" style="height:220px">该公司暂无结构化分部披露（东财 F10 无主营构成 / 产品结构数据）</div>';
    foot.innerHTML = '';
    evBox.innerHTML = '';
    return;
  }
  // 重建 DOM 时必须销毁旧实例，否则 echarts 渲染到已脱离文档的旧节点上，画面空白
  if (chart) { chart.dispose(); chart = null; }
  host.innerHTML = '';
  chart = echarts.init(host, null, { renderer: 'canvas' });
  // 分部口径：所有期间出现过的分部名并集，按「出现次数×峰值」取前 12。
  // 口径切换前后不同名的分部各自独立成系列，缺失期留空断线；
  // 不把历史分部全塞进「其他」（NVDA 最新季只有 2 项，旧逻辑会把历史 5 个分部全塞进「其他」）。
  const nameStat = {};
  rows.forEach(r => r.parts.forEach(p => {
    const st = nameStat[p.name] = nameStat[p.name] || { cnt: 0, peak: 0 };
    st.cnt++; st.peak = Math.max(st.peak, p.value);
  }));
  const rank = n => nameStat[n].cnt * 1000 + nameStat[n].peak;
  const topNames = Object.keys(nameStat).sort((a, b) => rank(b) - rank(a)).slice(0, 12);
  const seriesMap = {};
  rows.forEach(r => r.parts.forEach(p => {
    const nm = topNames.includes(p.name) ? p.name : '其他';
    (seriesMap[nm] = seriesMap[nm] || {})[r.label] = (seriesMap[nm][r.label] || 0) + p.value;
  }));
  const order = topNames.filter(n => seriesMap[n]);
  if (seriesMap['其他']) order.push('其他');
  const labels = rows.map(r => r.label);

  const bars = order.map((nm, i) => ({
    name: nm, type: 'bar', stack: 'seg', barMaxWidth: 26,
    data: labels.map(l => seriesMap[nm][l] != null ? Math.round(seriesMap[nm][l] * 100) / 100 : null),
    itemStyle: { color: PALETTE[i % PALETTE.length] },
  }));
  // YoY 折线用「XX YoY」独立命名，图例中与柱分开列出（逐分部同比图例可点选）；
  // 折线用虚线 + 同色，视觉上与堆叠柱区分，tooltip 用 seriesType 区分柱/线。
  const yoyLines = order.map((nm, i) => ({
    name: nm + ' YoY', type: 'line', yAxisIndex: 1, symbol: 'circle', symbolSize: 5,
    data: rows.map(r => (r.yoy && r.yoy[nm] != null) ? r.yoy[nm] : null),
    lineStyle: { color: PALETTE[i % PALETTE.length], width: 1.5, type: 'dashed', opacity: .9 },
    itemStyle: { color: PALETTE[i % PALETTE.length] },
    connectNulls: false, z: 5,
  }));

  const gridDark = document.documentElement.dataset.theme === 'dark';
  chart.setOption({
    backgroundColor: 'transparent',
    title: { text: doc.name + '业务拆分', left: 'center', top: 2,
      textStyle: { fontSize: 15, fontWeight: 700, color: gridDark ? '#e8eaee' : '#101418' } },
    // 图例分两行（柱类 + YoY 类）完整展示，type:'scroll' 分页避免长名被裁切；
    // formatter 仅对超长名截断到 12 字并保留省略号，完整名称见 tooltip。
    legend: { bottom: 2, type: 'scroll', itemWidth: 13, itemHeight: 9, itemGap: 11,
      textStyle: { fontSize: 11, color: gridDark ? '#aab3bd' : '#3d4750' },
      formatter: name => name.length > 12 ? name.slice(0, 11) + '…' : name },
    grid: { left: 66, right: 62, top: 40, bottom: 92 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      confine: true, textStyle: { fontSize: 11.5 },
      formatter: ps => {
        const i = ps[0].dataIndex;
        const r = rows[i];
        let h = '<b>' + r.label + '</b>（' + r.date + ' · ' + ESC(r.caliber) + '口径）<br>';
        ps.filter(p => p.seriesType === 'bar')
          .sort((a, b) => b.value - a.value)
          .forEach(p => { if (p.value != null) h += p.marker + p.seriesName + '：<b>' + fmtYi(p.value, 0) + '</b>' + segUnit(doc) + '（占比 ' + (r.total ? (p.value / r.total * 100).toFixed(1) : '—') + '%）<br>'; });
        ps.filter(p => p.seriesType === 'line' && p.value != null)
          .forEach(p => { h += p.marker + p.seriesName.replace(/ YoY$/, '') + ' 同比：<b class="' + (p.value > 0 ? 'up' : 'down') + '">' + fmtPct(p.value) + '</b><br>'; });
        h += '分部合计 <b>' + fmtYi(r.total, 0) + '</b>' + segUnit(doc);
        return h;
      } },
    xAxis: { type: 'category', data: labels, axisLabel: { fontSize: 10, color: gridDark ? '#aab3bd' : '#6b7580', interval: 0, rotate: labels.length > 10 ? 40 : 0 },
      axisLine: { lineStyle: { color: gridDark ? '#3a424b' : '#e3e6ea' } } },
    yAxis: [
      { type: 'value', name: segUnit(doc), scale: true, axisLabel: { fontSize: 10, color: gridDark ? '#aab3bd' : '#6b7580' },
        nameTextStyle: { fontSize: 10, color: gridDark ? '#aab3bd' : '#6b7580' }, splitLine: { lineStyle: { color: gridDark ? '#262c33' : '#f0f2f5' } } },
      { type: 'value', name: '同比 %', scale: true, position: 'right', axisLabel: { fontSize: 10, formatter: '{value}%', color: gridDark ? '#aab3bd' : '#6b7580' },
        nameTextStyle: { fontSize: 10, color: gridDark ? '#aab3bd' : '#6b7580' }, splitLine: { show: false } },
    ],
    series: bars.concat(yoyLines),
  }, { notMerge: true });

  foot.innerHTML = '口径：' + ESC(latest.caliber) + '分部（' + ESC(seg.source || '') + '）· 单位 ' + ESC(seg.unit || '')
    + ' · ' + (S.mode === 'annual' ? '年报' : (seg.hasQuarterly ? '单季（由财年内累计值还原）' : '半年度'))
    + ' · 折线为同名分部收入同比，分部名称变化或上年缺披露处断线 · 报告期 ' + labels[0] + ' — ' + labels[labels.length - 1]
    + (doc._remote ? ' · <b>线上实时抓取</b>' : ' · 本地快照 ' + ESC(String(doc.updated || '').slice(0, 16)));

  const evs = seg.events || [];
  evBox.innerHTML = evs.length ? '<h4><span class="warn">⚠</span>披露口径变化（最近 ' + Math.min(12, evs.length) + ' 条，共 ' + evs.length + ' 条）</h4><ul>'
    + evs.slice(-12).reverse().map(e => '<li><span class="tag">' + ESC(e.label) + '</span><span><b>' + ESC(e.date) + '</b> ' + ESC(e.text) + '</span></li>').join('') + '</ul>'
    : '<h4><span class="warn">✓</span>近 ' + rows.length + ' 个报告期分部披露口径未发生变化</h4>';
}

function segUnit(doc) { return (doc.segments && doc.segments.unit) || ''; }

/* ---------------- 主流程 ---------------- */

async function load(q) {
  const sym = parseSym(q);
  if (!sym) { status('无法识别代码「' + ESC(q) + '」，请输入 A股 6 位 / 港股 4-5 位 / 美股字母代码', 'error'); return; }
  S.sym = sym;
  $('#report').style.display = 'none';
  $('#cohead').innerHTML = ''; $('#kpiRow1').innerHTML = ''; $('#kpiRow2').innerHTML = ''; $('#kpiRow3').innerHTML = '';
  $('#segChart').innerHTML = ''; $('#segFoot').innerHTML = ''; $('#segEvents').innerHTML = '';

  status('正在载入「' + ESC(q) + '」…', 'loading');
  let doc, from;
  try {
    ({ doc, from } = await loadDoc(sym));
  } catch (e) {
    status('抓取失败：' + ESC(String(e).slice(0, 120)) + '。可稍后重试，或换一个代码。', 'error');
    return;
  }
  // 股票池标记
  S.pool = [];
  if (INDEX) {
    const it = (INDEX.items || []).find(x => x.mkt === sym.mkt && x.code === sym.code);
    if (it) S.pool = it.pool || [];
  }
  S.doc = doc;
  $('#report').style.display = '';   // 先显示再渲染：ECharts 在隐藏容器里初始化会得到 0 尺寸
  try {
    renderCohead(doc);
    renderKpi(doc);
    renderSegTabs(doc);
    renderSegChart(doc);
  } catch (err) {
    status('渲染异常：' + ESC(String(err && err.message || err).slice(0, 160)), 'error');
    console.error(err);
    return;
  }
  if (chart) chart.resize();
  status(null);
  $('#genAt').textContent = new Date().toLocaleString('zh-CN', { hour12: false });
  window.scrollTo({ top: $('#report').offsetTop - 60, behavior: 'smooth' });
}

/* ---------------- 事件绑定 ---------------- */

$('#go').onclick = () => { const v = $('#ticker').value.trim(); if (v) load(v); };
$('#ticker').addEventListener('keydown', e => { if (e.key === 'Enter') $('#go').click(); });
$('#ticker').addEventListener('input', async () => {
  const dd = $('#dd');
  const v = $('#ticker').value.trim();
  await loadIndex();
  const hits = matchIndex(v);
  if (!hits.length) { dd.classList.remove('show'); return; }
  dd.innerHTML = hits.map(it => '<button data-c="' + ESC(it.code) + '"><span class="n">' + ESC(it.name)
    + '</span><span class="c">' + ESC(it.code) + '</span><span class="mk">' + MKT_NAME[it.mkt]
    + (it.file ? ' · 已入库' : '') + '</span></button>').join('');
  dd.classList.add('show');
  dd.querySelectorAll('button').forEach(b => b.onclick = () => {
    dd.classList.remove('show');
    $('#ticker').value = b.dataset.c;
    load(b.dataset.c);
  });
});
document.addEventListener('click', e => { if (!$('.search-dd').contains(e.target)) $('#dd').classList.remove('show'); });
$$('#quick button').forEach(b => b.onclick = () => { $('#ticker').value = b.dataset.q; load(b.dataset.q); });
window.addEventListener('resize', () => { if (chart) chart.resize(); });
// 主题切换后按新配色重画（标题 / 轴文字 / 分割线颜色在渲染时定格）
window.addEventListener('desk-theme-change', () => { if (S.doc) renderSegChart(S.doc); });

/* URL ?q= 直达 */
try {
  const u = new URLSearchParams(location.search).get('q');
  if (u) { $('#ticker').value = u; load(u); }
  else load($('#ticker').value);
} catch (e) { load($('#ticker').value); }

/* ---------------- 顶部「最近更新 / 更新」：格式与全站统一 ---------------- */
function initUpdateBar() {
  const HDR = window.DeskHeader ? DeskHeader.init({ asof: '' }) : null;
  fetch('./data/meta.json?t=' + Date.now(), { cache: 'no-store' })
    .then(r => r.ok ? r.json() : null)
    .then(j => { if (j && j.generated && HDR) HDR.setAsof(j.generated); })
    .catch(() => {});
  const btn = $('#updBtn');
  if (!btn) return;
  btn.onclick = () => {
    if (btn.disabled) return;
    if (HDR) HDR.busy(true, '更新中');
    else { btn.disabled = true; const t = btn.querySelector('.t'); if (t) t.textContent = '更新中'; }
    const finish = msg => {
      if (HDR) { HDR.busy(false, '更新'); if (msg) HDR.toast(msg); }
      else { btn.disabled = false; const t = btn.querySelector('.t'); if (t) t.textContent = '更新'; }
    };
    const W = window.WBUpdate;
    if (!W || typeof W.dispatch !== 'function') { finish('更新组件未加载，请刷新页面重试'); return; }
    W.dispatch(UPD_WF, (ok, err) => {
      if (!ok) { finish('云端触发失败：' + err + '。可稍后重试或查看 GitHub Actions。'); return; }
      if (HDR) HDR.toast('已触发云端更新：正在抓取最新数据（约几分钟）…');
      W.pollRun(UPD_WF, conclusion => {
        if (conclusion === 'success') {
          if (HDR) HDR.toast('✔ 云端更新完成，正在重新载入最新数据…');
          setTimeout(() => {
            const code = ($('#ticker').value || '').trim();
            location.href = location.pathname + '?q=' + encodeURIComponent(code) + '&_=' + Date.now();
          }, 700);
        } else finish('云端更新未完成（' + conclusion + '），数据仍为上次快照。');
      });
    });
  };
}
initUpdateBar();
