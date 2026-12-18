/* 公司一页纸 · Company One-Pager
 * 全部数据浏览器端线上抓取：腾讯行情 / 腾讯复权K线 / 东方财富 F10 / TradingView 一致预期
 * 数据层复用 ../peband 的 Live 模块（已随页附带于 ./live.js）
 */
'use strict';

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const ESC = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const N = v => {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '' && isFinite(Number(v))) return Number(v);
  return null;
};
const POS = v => (N(v) !== null && N(v) > 0) ? N(v) : null;
const TODAY = new Date().toISOString().slice(0, 10);

const CUR = {
  A:  { sym: '¥',  unit: '亿元',  capUnit: '亿元',  amountUnit: '亿元' },
  HK: { sym: 'HK$', unit: '港元',  capUnit: '亿港元', amountUnit: '亿港元' },
  US: { sym: 'US$', unit: '美元',  capUnit: '亿美元', amountUnit: '亿美元' },
};
const MKTNAME = { A: 'A股', HK: '港股', US: '美股' };

const S = {
  sym: null, q: null, fund: null, series: null,
  profile: null, kline: null, income: null, peers: null,
  bands: {}, revTab: null, pcChart: null,
  revData: null, revChart: null, revLoaded: false, revShowPx: true,
  statements: null, stmtPeriod: null, stmtType: 'inc',
  hkQuarter: false,   // 该港股是否披露季报（DATE_TYPE_CODE 003 一季报 / 004 三季报）
};

function status(msg, type) {
  const el = $('#status');
  if (!msg) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  el.className = 'status ' + (type || 'loading');
  el.innerHTML = (type === 'loading' ? '<span class="spin"></span>' : '') + ESC(msg);
}

function fmt(v, d) {
  if (N(v) === null) return '—';
  d = (d === undefined) ? 2 : d;
  return Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}
function fmtBig(v) {
  if (N(v) === null) return '—';
  const a = Math.abs(v);
  if (a >= 1e12) return (v / 1e12).toFixed(2) + '万亿';
  if (a >= 1e8) return (v / 1e8).toFixed(2) + '亿';
  if (a >= 1e4) return (v / 1e4).toFixed(2) + '万';
  return fmt(v, 0);
}
function fmtCap(yi, mkt) {
  if (N(yi) === null) return '—';
  return CUR[mkt].sym + ' ' + fmt(yi, 2) + '亿';
}
function pct(v, d) {
  if (N(v) === null) return '—';
  return (v >= 0 ? '+' : '') + fmt(v, d === undefined ? 2 : d) + '%';
}
function cls(v) { return v > 0 ? 'up' : (v < 0 ? 'down' : 'flat'); }
function fmtDate(d) { return d ? String(d).slice(0, 10) : '—'; }

/* ---------- 通用 fetch ---------- */
async function getJSON(url, opt, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms || 15000);
  try {
    const r = await fetch(url, Object.assign({ signal: ctl.signal, cache: 'no-store' }, opt || {}));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
async function getBuf(url, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms || 15000);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.arrayBuffer();
  } finally { clearTimeout(t); }
}
const EM = 'https://datacenter-web.eastmoney.com/api/data/v1/get';
/* ---------- 东财 F10 请求缓存：同页去重 + localStorage 6 小时 ---------- */
// 财报 / 分部 / 公司概况都属于低频变动数据：同一页面内多次调用（年报 / 季报 / 三大报表 / 桑基图）
// 共用同一份结果；再次打开同一只股票直接读本地缓存，避免重复等待 1–4 秒的接口。
const EM_MEM = new Map();                 // url -> Promise | { t, v }
const EM_LS_PREFIX = 'wb.onepager.em.';
const EM_LS_IDX = 'wb.onepager.em.idx';
const EM_TTL = 6 * 3600e3;
const EM_MAX_ENTRIES = 18;
function emHash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
function emLsRead(h) {
  try {
    const raw = localStorage.getItem(EM_LS_PREFIX + h);
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (!o || !o.t || Date.now() - o.t > EM_TTL) return null;
    return o.v;
  } catch (e) { return null; }
}
function emLsWrite(h, v) {
  try {
    const payload = JSON.stringify({ t: Date.now(), v });
    if (payload.length > 600 * 1024) return;      // 单条过大不落盘，避免挤爆配额
    localStorage.setItem(EM_LS_PREFIX + h, payload);
    let idx = [];
    try { idx = JSON.parse(localStorage.getItem(EM_LS_IDX) || '[]') || []; } catch (e) { idx = []; }
    idx = idx.filter(x => x && x.h !== h);
    idx.push({ h, t: Date.now(), n: payload.length });
    let total = idx.reduce((a, b) => a + (b.n || 0), 0);
    while (idx.length > EM_MAX_ENTRIES || total > 2.5 * 1024 * 1024) {
      const old = idx.shift();
      if (!old) break;
      total -= (old.n || 0);
      try { localStorage.removeItem(EM_LS_PREFIX + old.h); } catch (e) {}
    }
    localStorage.setItem(EM_LS_IDX, JSON.stringify(idx));
  } catch (e) { /* 配额满：忽略缓存，不影响请求 */ }
}
function emClearCache() {
  try {
    const idx = JSON.parse(localStorage.getItem(EM_LS_IDX) || '[]') || [];
    idx.forEach(x => { if (x && x.h) localStorage.removeItem(EM_LS_PREFIX + x.h); });
    localStorage.removeItem(EM_LS_IDX);
  } catch (e) {}
  EM_MEM.clear();
}
async function emGet(params, ms) {
  const u = EM + '?' + Object.keys(params).map(k => k + '=' + encodeURIComponent(params[k])).join('&');
  const h = emHash(u);
  const mem = EM_MEM.get(u);
  if (mem) {
    if (typeof mem.then === 'function') return mem;   // 进行中的同一请求直接复用
    if (Date.now() - mem.t < EM_TTL) return mem.v;
  }
  const hit = emLsRead(h);
  if (hit) { EM_MEM.set(u, { t: Date.now(), v: hit }); return hit; }
  const run = () => getJSON(u, {}, ms || 12000);
  // 上游偶发超时 / 5xx 时重试一次，避免整块财报因一次抖动空白
  const p = run().catch(() => new Promise(r => setTimeout(r, 350)).then(run)).then(v => {
    EM_MEM.set(u, { t: Date.now(), v });
    emLsWrite(h, v);
    return v;
  }).catch(e => { EM_MEM.delete(u); throw e; });
  EM_MEM.set(u, p);
  return p;
}

/* ---------- 公司概况：员工数 / 总部（城市 + 国家） ---------- */
// 国家中文名标准化
function normCountry(s) {
  if (!s) return null;
  const x = String(s).trim();
  const m = {
    'china':'中国', 'cn':'中国', 'mainland china':'中国',
    'hong kong':'中国香港', 'hongkong':'中国香港',
    'united states':'美国', 'usa':'美国', 'us':'美国', 'united states of america':'美国',
    'taiwan':'中国台湾', 'japan':'日本', 'singapore':'新加坡', 'united kingdom':'英国',
    'germany':'德国', 'france':'法国', 'korea':'韩国', 'south korea':'韩国', 'canada':'加拿大',
  };
  const low = x.toLowerCase();
  // 形如 "United States 美国" / "中国香港"
  for (const k of Object.keys(m)) if (low.includes(k)) return m[k];
  if (/中国|美国|香港|台湾|澳门|日本|新加坡|英国|德国|法国|韩国|加拿大/.test(x)) return x.replace(/[a-zA-Z]/g, '').trim();
  return x;
}
// 从地址抽取「城市, 国家」，并给出完整地址
function parseHQ(address, mkt, countryRaw) {
  const country = normCountry(countryRaw) || (mkt === 'A' ? '中国' : mkt === 'HK' ? '中国香港' : '美国');
  const addr = String(address || '').replace(/\s+/g, ' ').trim();
  if (!addr) return { city: null, country, display: country };
  if (mkt === 'US') {
    // 美国地址通常「街道, 城市, 州, 国家」→ 取城市（倒数第 3 段）
    const parts = addr.split(',').map(x => x.trim()).filter(Boolean);
    const city = parts.length >= 3 ? parts[parts.length - 3] : (parts.length >= 2 ? parts[parts.length - 2] : null);
    return { city: city || null, country, display: city ? city + ', ' + country : country };
  }
  if (mkt === 'HK') {
    // 港股地址多为中文「香港…」或「深圳市…」；取首个市/香港关键词
    const first = addr.split(/[;；]/)[0].trim();
    let city = null;
    const cm = first.match(/([\u4e00-\u9fa5]{2,8}(?:市|特别行政区|香港))/);
    if (cm) city = cm[1];
    else if (/香港/.test(first)) city = '香港';
    else city = first.slice(0, 12);
    return { city, country, display: city ? city + ', ' + country : country };
  }
  // A 股：地址多为「省市区...」，提取首个「市」
  const cm = addr.match(/([\u4e00-\u9fa5]{2,8}市)/);
  const city = cm ? cm[1] : null;
  return { city, country, display: city ? city + ', ' + country : country };
}

async function fetchProfile(sym) {
  const out = { employees: null, address: null, hq: null, hqCity: null, hqCountry: null, desc: null, name: null, found: null };
  let tvCountry = null, emCountry = null, emAddr = null;
  // TradingView 兜底：员工数 + 国家 + 简介
  const tvTry = (async () => {
    try {
      const mk = sym.mkt === 'A' ? 'china' : sym.mkt === 'HK' ? 'hongkong' : 'america';
      let t = sym.tv;
      if (sym.mkt === 'US' && S.q && S.q.tvTicker) {
        const mm = (S.q.tvTicker || '').match(/\.([A-Z]{1,2})$/);
        const EX = { OQ: 'NASDAQ', N: 'NYSE', AM: 'AMEX' };
        t = (mm && EX[mm[1]] ? EX[mm[1]] : 'NASDAQ') + ':' + sym.code;
      }
      const j = await getJSON('https://scanner.tradingview.com/' + mk + '/scan', {
        method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ symbols: { tickers: [t] }, columns: ['number_of_employees', 'country', 'description'] })
      }, 15000);
      const d = ((j.data || [])[0] || {}).d || [];
      if (d[0] > 0) out.employees = d[0];
      if (d[1]) tvCountry = d[1];
      if (!out.desc && d[2]) out.desc = d[2];
    } catch (e) {}
  })();

  const emTry = (async () => {
    try {
      let rn, source;
      if (sym.mkt === 'A') { rn = 'RPT_F10_BASIC_ORGINFO'; source = 'F10'; }
      else if (sym.mkt === 'HK') { rn = 'RPT_HKF10_INFO_ORGPROFILE'; source = 'F10'; }
      else { rn = 'RPT_USF10_INFO_ORGPROFILE'; source = 'SECURITIES'; }
      // 美股用 in 一次覆盖所有交易所后缀，避免逐个后缀串行试探
      const j = await emGet({ reportName: rn, columns: 'ALL', pageSize: '2', pageNumber: '1', source, client: 'PC', filter: stmtSecFilter(sym) });
      const row = ((j.result || {}).data || [])[0];
      if (!row) return;
      if (row.EMP_NUM > 0) out.employees = row.EMP_NUM;
      emAddr = row.ADDRESS || null;
      out.address = emAddr;
      out.name = row.SECURITY_NAME_ABBR || row.ORG_NAME || null;
      out.found = row.FOUND_DATE || row.LISTING_DATE || null;
      if (row.ORG_PROFILE) out.desc = row.ORG_PROFILE.trim();
      if (row.COUNTRY) emCountry = row.COUNTRY;
    } catch (e) {}
  })();

  await Promise.all([tvTry, emTry]);
  const hq = parseHQ(emAddr, sym.mkt, emCountry || tvCountry);
  out.hqCity = hq.city;
  out.hqCountry = hq.country;
  out.hq = hq.display;   // 形如「Cupertino, 美国」/「深圳, 中国」
  return out;
}

/* ---------- 价量数据（三市场，前复权） ---------- */
async function fetchChartKline(sym, q) {
  const count = 1300;
  if (sym.mkt === 'A' || sym.mkt === 'HK') {
    const ep = sym.mkt === 'HK' ? 'hkfqkline/get' : 'fqkline/get';
    const url = 'https://web.ifzq.gtimg.cn/appstock/app/' + ep + '?param=' +
      encodeURIComponent(sym.tx + ',day,,,' + count + ',qfq');
    const j = await getJSON(url, {}, 25000);
    const node = ((j.data || {})[sym.tx] || {});
    const arr = node.qfqday || node.day || [];
    const rows = arr.map(r => ({
      date: r[0], close: parseFloat(r[2]), vol: parseFloat(r[5]) || null,
      amount: r.length > 8 ? parseFloat(r[8]) : null,
    })).filter(r => r.date && isFinite(r.close) && r.close > 0);
    // amount 兜底 = 成交量 × 前复权价；A股 vol 单位为手(×100)，港股为股
    rows.forEach(r => {
      if (!(r.amount > 0)) {
        r.amount = (sym.mkt === 'A' ? (r.vol || 0) * 100 : (r.vol || 0)) * r.close / 1e4; // 万元
      }
    });
    const out = rows.slice(-count);
    if (window.L1SplitAdjust && out.length > 2) {
      const res = window.L1SplitAdjust.forwardAdjust(out.map(r => r.close), out.map(r => r.amount || 0));
      if (res.events && res.events.length) {
        out.forEach((r, i) => { r.close = res.prices[i]; });
        out._splitEvents = res.events;
      }
    }
    return out;
  }
  // 美股：价格用 Live.history（东财后复权 / 新浪降级），成交量用腾讯日K按日期对齐
  const [adj, volRows] = await Promise.all([
    Live.history(sym, q, 'd', 5).catch(() => []),
    (async () => {
      try {
        const url = 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=' +
          encodeURIComponent(sym.tx + ',day,,,' + count + ',qfq');
        const j = await getJSON(url, {}, 25000);
        const node = ((j.data || {})[sym.tx] || {});
        return (node.day || node.qfqday || []).map(r => ({ date: r[0], vol: parseFloat(r[5]) || null, amount: parseFloat(r[8]) || null }));
      } catch (e) { return []; }
    })(),
  ]);
  const volMap = new Map(volRows.map(r => [r.date, r]));
  const out = adj.map(r => {
    const v = volMap.get(r.date) || {};
    // 优先用同一条历史序列自带的量/额（东财或新浪），腾讯日K仅作补充，避免其接口波动导致成交额大面积为 0
    const vol = (N(r.vol) > 0) ? r.vol : v.vol;
    const amount = (N(r.amount) > 0) ? r.amount / 1e8
      : (v.amount > 0) ? v.amount / 1e8
      : ((vol || 0) * r.close / 1e8);
    return { date: r.date, close: r.close, vol: vol || null, amount }; // 亿美元
  });
  if (window.L1SplitAdjust && out.length > 2) {
    const res = window.L1SplitAdjust.forwardAdjust(out.map(r => r.close), out.map(r => r.amount || 0));
    if (res.events && res.events.length) {
      out.forEach((r, i) => { r.close = res.prices[i]; });
      out._splitEvents = res.events;
    }
  }
  return out;
}

/* ---------- 财报：利润表 ---------- */
// 财报计价货币：按东财 CURRENCY 字段判定（中概股如 PDD / BABA / NTES 以人民币记账，
// 不能按上市市场推断成美元）。港股 / A 股接口无该字段，回退到市场货币。
function reportCurOf(rows, sym) {
  const map = {
    '人民币': 'CNY', '人民幣': 'CNY', 'CNY': 'CNY', 'RMB': 'CNY',
    '美元': 'USD', 'USD': 'USD',
    '港元': 'HKD', '港币': 'HKD', 'HKD': 'HKD',
  };
  for (const r of (rows || [])) {
    const raw = String((r && (r.CURRENCY || r.CURRENCY_ABBR)) || '').trim();
    const c = map[raw];
    if (c) return c;
  }
  return (sym && sym.cur) || 'CNY';
}

// 美股单季报 DATE_TYPE_CODE（东财：003=Q1 / 008=Q2 / 006=Q3 / 007=Q4，均为「单季报」）
const US_SINGLE_Q_CODES = ['006', '008', '003', '007'];

/* ---------- 财报原始行：每个市场一次拉全，年报 / 季报 / 三大报表 / 桑基图共用 ---------- */
// 旧实现按「年报 / 季报 × 利润表 / 资产负债表 / 现金流量表 × 期型 × 交易所后缀」分别请求，
// A股一次加载要发 14 个报表请求、美股多达 40+ 个（且内容大量重复）。
// 现在每个市场固定 3 个请求（利润表 / 资产负债表 / 现金流量表），拿到全部期型后本地筛选。
const STMT_REPS = {
  A:  { inc: 'RPT_F10_FINANCE_GINCOME', bal: 'RPT_F10_FINANCE_GBALANCE',  cf: 'RPT_F10_FINANCE_GCASHFLOW' },
  HK: { inc: 'RPT_HKF10_FN_INCOME_PC',  bal: 'RPT_HKF10_FN_BALANCE_PC',   cf: 'RPT_HKF10_FN_CASHFLOW_PC' },
  US: { inc: 'RPT_USF10_FN_INCOME',     bal: 'RPT_USF10_FN_BALANCE',      cf: 'RPT_USSK_FN_CASHFLOW' },
};
const STMT_ROWS = new Map();   // mkt|code|type -> Promise<rows[]>

function stmtSecFilter(sym) {
  if (sym.mkt === 'A') return '(SECUCODE="' + sym.code + '")';
  if (sym.mkt === 'HK') return '(SECUCODE="' + String(sym.hk5 || sym.code.replace('.HK', '')).padStart(5, '0') + '.HK")';
  // 美股交易所后缀不固定（.O/.N/.A），一次 in 查询覆盖全部，避免逐后缀串行试探
  const sufs = ['.O', '.N', '.A', ''];
  return '(SECUCODE in ("' + sufs.map(s => sym.code + s).join('","') + '"))';
}

// 单张报表的原始行（按报表类型分别缓存，利润表先到就能先画桑基图，不必等资产负债表）
function stmtRows(sym, type) {
  const key = sym.mkt + '|' + sym.code + '|' + type;
  if (STMT_ROWS.has(key)) return STMT_ROWS.get(key);
  const reps = STMT_REPS[sym.mkt];
  const source = sym.mkt === 'US' ? 'SECURITIES' : 'F10';
  const pageSize = sym.mkt === 'A' ? '16' : sym.mkt === 'HK' ? '600' : '800';
  // 港股保留年报 / 中报 / 一季报 / 三季报四类期型（004=三季报，腾讯等披露季报的公司最新一期是它）
  const filter = stmtSecFilter(sym) + (sym.mkt === 'HK' ? '(DATE_TYPE_CODE in ("001","002","003","004"))' : '');
  const p = emGet({
    reportName: reps[type], columns: 'ALL', pageSize, pageNumber: '1',
    source, client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter,
  }, 25000).then(j => {
    const data = ((j.result || {}).data) || [];
    // 判定该港股是否披露季报（003 一季报 / 004 三季报），供桑基图与三大报表 tab 标签共用
    if (sym.mkt === 'HK' && type === 'inc') {
      S.hkQuarter = data.some(r => String(r.DATE_TYPE_CODE) === '003' || String(r.DATE_TYPE_CODE) === '004');
    }
    return data;
  }).catch(() => []);
  STMT_ROWS.set(key, p);
  return p;
}

function fetchStmtRows(sym) {
  return Promise.all(['inc', 'bal', 'cf'].map(t => stmtRows(sym, t)))
    .then(([inc, bal, cf]) => ({ inc, bal, cf }));
}

// 从全量行里按「年报 / 季报」与报表类型筛选，口径与改造前保持一致
function stmtRowsOf(rows, sym, type, kind) {
  if (sym.mkt === 'A') {
    return (rows || []).filter(r => kind === 'a' ? r.REPORT_TYPE === '年报' : r.REPORT_TYPE !== '年报');
  }
  if (sym.mkt === 'HK') {
    return (rows || []).filter(r => kind === 'a'
      ? String(r.DATE_TYPE_CODE) === '001'
      : (String(r.DATE_TYPE_CODE) === '002' || String(r.DATE_TYPE_CODE) === '003' || String(r.DATE_TYPE_CODE) === '004'));
  }
  // 美股：年报取 001；季报的资产负债表取季末时点（004/002），利润表 / 现金流取单季报
  if (kind === 'a') return (rows || []).filter(r => String(r.DATE_TYPE_CODE) === '001');
  if (type === 'bal') return (rows || []).filter(r => String(r.DATE_TYPE_CODE) === '004' || String(r.DATE_TYPE_CODE) === '002');
  return (rows || []).filter(r => r.REPORT_TYPE === '单季报' && US_SINGLE_Q_CODES.indexOf(String(r.DATE_TYPE_CODE)) >= 0);
}

async function fetchIncomeAnnual(sym) {
  const rows = await stmtRows(sym, 'inc');
  return stmtRowsOf(rows, sym, 'inc', 'a');
}
/**
 * 财年内累计利润表 → 最新一期单季：单季 = 本期累计 − 同财年上一期累计。
 * A/HK 的季报利润表披露值均为「财年内累计」（一季报→中报→三季报逐期累加），
 * 直接拿来画 flow chart 会把 YTD 当成单季（如茅台中报 922 亿、腾讯三季报 6014 亿）。
 *   宽表(A股)：逐数值字段相减，跳过 _YOY / 比率列；
 *   长表(港股)：按 STD_ITEM_NAME 对齐后对 AMOUNT 相减。
 * 财年首季无上期时累计即单季；仅披露中报、无同财年上一期时原样返回并标 _singleQ=false。
 */
function decumulateQuarterIncome(rows, sym) {
  if (!rows || !rows.length) return rows;
  const dateOf = r => String(r.REPORT_DATE || '').slice(0, 10);
  const byDate = {};
  rows.forEach(r => { const d = dateOf(r); if (d) (byDate[d] = byDate[d] || []).push(r); });
  const dates = Object.keys(byDate).sort();
  if (!dates.length) return rows;
  const cur = dates[dates.length - 1];
  // 财年归属：港股用 START_DATE（财年起点），A股按自然年；只在同财年内做差
  const fyOf = d => {
    const r = byDate[d][0];
    const s = String(r.START_DATE || '').slice(0, 10);
    return s || d.slice(0, 4);
  };
  const curFy = fyOf(cur);
  let prev = null;
  for (let i = dates.length - 2; i >= 0; i--) if (fyOf(dates[i]) === curFy) { prev = dates[i]; break; }
  const curRows = byDate[cur];
  // 相邻期须相隔约一个季度（≤4 个月）：跨期（如只有 Q1 与三季报）相减会得到多个季度合并值，不可当单季
  const monthsGap = (a, b) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / (1000 * 3600 * 24 * 30));
  if (prev && monthsGap(prev, cur) > 4) prev = null;
  if (!prev) return curRows.map(r => Object.assign({}, r, { _singleQ: false }));  // 财年首期 / 期间不连续：累计即该期，不冒充单季
  const prevRows = byDate[prev];
  if (sym.mkt === 'A') {
    // 宽表：逐金额字段相减，比率 / 同比列不起参与
    const c = curRows[0], p = prevRows[0];
    const out = Object.assign({}, c, { _singleQ: true });
    Object.keys(c).forEach(k => {
      if (/_YOY$|_RATIO$|_PCT$/.test(k)) return;
      if (typeof c[k] === 'number' && typeof p[k] === 'number' && isFinite(c[k]) && isFinite(p[k])) {
        out[k] = c[k] - p[k];
      }
    });
    return [out];
  }
  // 长表（港股）：按科目名对齐相减
  const pm = {};
  prevRows.forEach(r => { const n = r.STD_ITEM_NAME || r.ITEM_NAME; if (n) pm[n] = Number(r.AMOUNT) || 0; });
  return curRows.map(r => {
    const o = Object.assign({}, r, { _singleQ: true });
    const n = r.STD_ITEM_NAME || r.ITEM_NAME;
    if (n && pm[n] != null) o.AMOUNT = (Number(r.AMOUNT) || 0) - pm[n];
    return o;
  });
}

async function fetchIncomeQuarter(sym) {
  const rows = await stmtRows(sym, 'inc');
  if (sym.mkt === 'US') {
    // 美股利润表本身提供「单季报」行（003/006/008/007），已是单季，无需还原
    return stmtRowsOf(rows, sym, 'inc', 'q');
  }
  if (sym.mkt === 'A') {
    // A股季报为财年内累计（一季报→中报→三季报）：取最新一期，减同财年上一期还原单季
    const q = rows.filter(r => /季报|中报/.test(String(r.REPORT_TYPE || '')));
    return decumulateQuarterIncome(q, sym);
  }
  // 港股：001=年报 002=中报 003=一季报 004=三季报，均为财年内累计，取最新一期还原单季。
  // 腾讯 / 小米等披露季报的公司取最近一期（三季报优先），只有中报的公司回退到中报。
  const byCode = c => rows.filter(r => String(r.DATE_TYPE_CODE) === c);
  const q3 = byCode('004'), q1 = byCode('003'), h1 = byCode('002');
  S.hkQuarter = !!(q3.length || q1.length);
  return decumulateQuarterIncome((q3.length ? q3 : []).concat(q1, h1), sym);
}

/**
 * 业务拆分（分部收入）：按财报披露口径拆出左侧流入节点。
 *
 * 取数链路（A / 港股 / 美股统一出口，按可信度依次尝试）：
 *   1) 东财 F10 结构化分部数据
 *        A股   RPT_F10_FN_MAINOP            产品 / 业务分部（MAINOP_TYPE=2，回退 1=行业）
 *        美股   RPT_USF10_INFO_PRODUCTSTRUCTURE  产品 / 业务分部，年报与季报 / 中报均有
 *   2) 港股桥接：同一经营主体在美股（ADR）或 A 股有结构化披露时，用对应口径的分部占比
 *   3) 内置分部模型 SEGMENT_DEFS：仅用于无结构化披露的公司（腾讯 / 美团 / 小米等），
 *      按最新财报披露的占比 × 当期营收，脚注标注数据期
 *
 * 口径要点：
 *   · 年报与季报（中报）分开取数，先与利润表报告期对齐，取不到再取同类型最新一期；
 *   · SEG_GROUPS 把原始产品行归并到公司披露的分部（如阿里：客户管理 + 快速商务 + 直销物流
 *     → 阿里巴巴电商集团），并保留子分部（电商业务 / 即时零售 / 中国批发商业）；
 *   · 港美股统一转成占比再乘当期营收，避免币种 / 会计准则差异。
 */

// 港股（4 位代码）→ 美股 ADR
const SEG_ADR = {
  '9988': 'BABA', '9999': 'NTES', '9618': 'JD', '9888': 'BIDU', '9961': 'TCOM',
  '2015': 'LI', '9866': 'NIO', '9868': 'XPEV', '9626': 'BILI', '9898': 'WB',
  '2390': 'ZH', '9901': 'EDU', '9688': 'ZLAB', '6160': 'ONC', '9987': 'YUMC',
  '9896': 'MNSO', '9698': 'GDS', '2423': 'BEKE',
};
// 港股（4 位代码）→ A 股（双重上市）
const SEG_A = {
  '1211': '002594.SZ', '0981': '688981.SH', '0941': '600941.SH', '0939': '601939.SH',
  '1398': '601398.SH', '3988': '601988.SH', '2628': '601628.SH', '2318': '601318.SH',
  '0883': '600938.SH', '0857': '601857.SH', '1088': '601088.SH', '2359': '603259.SH',
  '6690': '600690.SH', '2333': '601633.SH', '2238': '601238.SH', '1766': '601766.SH',
  '6030': '600030.SH', '2899': '601899.SH', '1919': '601919.SH', '0386': '600028.SH',
  '0728': '601728.SH', '0762': '600050.SH', '1898': '601898.SH', '1171': '600188.SH',
  '0902': '600011.SH', '1071': '600027.SH', '2601': '601601.SH', '2607': '601607.SH',
  '2338': '000338.SZ', '1157': '000157.SZ', '1800': '601800.SH', '1186': '601186.SH',
  '0390': '601390.SH', '1658': '601658.SH', '0998': '601998.SH', '1988': '600016.SH',
  '3328': '601328.SH', '6818': '601818.SH', '2202': '000002.SZ', '0914': '600585.SH',
  '6881': '601881.SH', '0916': '001289.SZ', '0300': '000333.SZ',
};

// 东财原始产品名 → 财报通用叫法（仅重命名，不改变归并）
const SEG_ALIAS = {
  '苹果手机': 'iPhone', '苹果电脑': 'Mac', '苹果平板': 'iPad',
  '可穿戴,家居及配件': '可穿戴及配件', '可穿戴、家居及配件': '可穿戴及配件',
  '云智能组': '云智能集团', '创新业务及其他': '创新及其他业务',
  '智能建筑科技': '楼宇科技', '楼字科技': '楼宇科技',
  '新能源及工业技术': '工业技术',
  '机器人与自动化系统分部': '机器人与自动化', '机器人及自动化': '机器人与自动化',
  '其他分部及未分配的金额': '其他创新业务', '其他分部及未分配分部': '其他创新业务',
  '智能家居業務': '智能家居业务', '樓宇科技': '楼宇科技', '機器人與自動化': '机器人与自动化',
  '工業技術': '工业技术', '其他創新業務': '其他创新业务',
};

// 归并规则：把原始产品行收拢到公司披露的分部，subs 为子分部（match 在组内再切一次）
const SEG_GROUPS = {
  // 阿里巴巴：年报=中国电商 / 国际数字商业 / 云智能 / 所有其他；季报（新架构）=电商集团 / AI云 / AI实验室 / 所有其他
  BABA: {
    a: [
      { name: '阿里巴巴中国电商集团', match: [/客户管理/, /直销、物流/, /快速商务/, /中国商业批发/], subs: [
        { name: '电商业务', match: [/客户管理/, /直销、物流/] },
        { name: '即时零售', match: [/快速商务/] },
        { name: '中国批发商业', match: [/中国商业批发/] },
      ] },
      { name: '阿里国际数字商业集团', match: [/国际商业零售/, /国际商业批发/, /国际电子商务/, /全球批发/], subs: [
        { name: '国际零售商业', match: [/国际商业零售/, /国际电子商务/] },
        { name: '国际批发商业', match: [/国际商业批发/, /全球批发/] },
      ] },
      { name: '云智能集团', match: [/云智能/, /AI云/] },
      { name: '所有其他', match: [/所有其他/, /未分配/] },
    ],
    q: [
      { name: '阿里巴巴电商集团', match: [/客户管理/, /快速商务/, /直销、物流/, /国际电子商务/, /全球批发/, /国际商业零售/, /国际商业批发/, /中国商业批发/] },
      { name: 'AI云与算力服务', match: [/AI云/, /云智能/] },
      { name: 'AI实验室与应用', match: [/人工智能实验室/, /AI实验室/] },
      { name: '所有其他', match: [/所有其他/, /未分配/] },
    ],
  },
  // 网易：游戏及相关增值服务 / 有道 / 网易云音乐 / 创新及其他业务
  NTES: {
    a: [
      { name: '游戏及相关增值服务', match: [/游戏/] },
      { name: '有道', match: [/有道/] },
      { name: '网易云音乐', match: [/云音乐/] },
      { name: '创新及其他业务', match: [/创新/, /其他/] },
    ],
    q: [
      { name: '游戏及相关增值服务', match: [/游戏/] },
      { name: '有道', match: [/有道/] },
      { name: '网易云音乐', match: [/云音乐/] },
      { name: '创新及其他业务', match: [/创新/, /其他/] },
    ],
  },
  // 特斯拉：汽车业务 / 能源生产及储存 / 服务及其他
  TSLA: {
    a: [
      { name: '汽车业务', match: [/汽车/] },
      { name: '能源生产及储存', match: [/能源/] },
      { name: '服务及其他', match: [/服务/] },
    ],
    q: [
      { name: '汽车业务', match: [/汽车/] },
      { name: '能源生产及储存', match: [/能源/] },
      { name: '服务及其他', match: [/服务/] },
    ],
  },
  // 苹果：iPhone / 服务 / Mac / iPad / 可穿戴及配件
  AAPL: {
    a: [
      { name: 'iPhone', match: [/手机/] },
      { name: '服务', match: [/服务/] },
      { name: 'Mac', match: [/电脑/] },
      { name: 'iPad', match: [/平板|iPad/i] },
      { name: '可穿戴及配件', match: [/可穿戴/] },
    ],
    q: [
      { name: 'iPhone', match: [/手机/] },
      { name: '服务', match: [/服务/] },
      { name: 'Mac', match: [/电脑/] },
      { name: 'iPad', match: [/平板|iPad/i] },
      { name: '可穿戴及配件', match: [/可穿戴/] },
    ],
  },
  // 美的集团（000333.SZ / 00300.HK）：智能家居 / 楼宇科技 / 机器人与自动化 / 工业技术 / 其他创新业务
  '000333': {
    a: [
      { name: '智能家居业务', match: [/智能家居/] },
      { name: '楼宇科技', match: [/楼宇|智能建筑/] },
      { name: '机器人与自动化', match: [/机器人/] },
      { name: '工业技术', match: [/工业技术|新能源及工业/] },
      { name: '其他创新业务', match: [/其他业务|其他分部|其他创新|^其他$/] },
    ],
    q: [
      { name: '智能家居业务', match: [/智能家居/] },
      { name: '楼宇科技', match: [/楼宇|智能建筑/] },
      { name: '机器人与自动化', match: [/机器人/] },
      { name: '工业技术', match: [/工业技术|新能源及工业/] },
      { name: '其他创新业务', match: [/其他业务|其他分部|其他创新|^其他$/] },
    ],
  },
  '00300': {
    a: [
      { name: '智能家居业务', match: [/智能家居/] },
      { name: '楼宇科技', match: [/楼宇|智能建筑/] },
      { name: '机器人与自动化', match: [/机器人/] },
      { name: '工业技术', match: [/工业技术|新能源及工业/] },
      { name: '其他创新业务', match: [/其他业务|其他分部|其他创新|^其他$/] },
    ],
    q: [
      { name: '智能家居业务', match: [/智能家居/] },
      { name: '楼宇科技', match: [/楼宇|智能建筑/] },
      { name: '机器人与自动化', match: [/机器人/] },
      { name: '工业技术', match: [/工业技术|新能源及工业/] },
      { name: '其他创新业务', match: [/其他业务|其他分部|其他创新|^其他$/] },
    ],
  },
};
// 无结构化披露时的内置分部模型（占比口径，来自最新财报；a=年报，q=季报/中报）
const SEGMENT_DEFS = {
  // 腾讯控股：2026Q3（增值服务 983.26 / 营销服务 430.49 / 金融科技及企业服务 636.55 / 其他 23.06 亿元）
  '0700': {
    q: { period: '2026Q3 季报', parts: [
      { name: '增值服务', ratio: 0.4742, sub: [
        { name: '本土游戏', ratio: 0.4841 }, { name: '国际游戏', ratio: 0.1922 }, { name: '社交网络', ratio: 0.3234 },
      ] },
      { name: '营销服务', ratio: 0.2076 },
      { name: '金融科技及企业服务', ratio: 0.3070 },
      { name: '其他', ratio: 0.0111 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '增值服务', ratio: 0.491, sub: [
        { name: '本土游戏', ratio: 0.445 }, { name: '国际游戏', ratio: 0.210 }, { name: '社交网络', ratio: 0.345 },
      ] },
      { name: '营销服务', ratio: 0.193 },
      { name: '金融科技及企业服务', ratio: 0.305 },
      { name: '其他', ratio: 0.011 },
    ] },
  },
  // 美团：核心本地商业 / 新业务
  '3690': {
    q: { period: '2025 年报', parts: [
      { name: '核心本地商业', ratio: 0.74, sub: [
        { name: '餐饮外卖及配送', ratio: 0.52 }, { name: '到店及酒旅', ratio: 0.24 }, { name: '美团闪购', ratio: 0.24 },
      ] },
      { name: '新业务', ratio: 0.26 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '核心本地商业', ratio: 0.74, sub: [
        { name: '餐饮外卖及配送', ratio: 0.52 }, { name: '到店及酒旅', ratio: 0.24 }, { name: '美团闪购', ratio: 0.24 },
      ] },
      { name: '新业务', ratio: 0.26 },
    ] },
  },
  // 小米集团：手机 / IoT 与生活消费产品 / 互联网服务 / 智能电动汽车及 AI 创新业务
  '1810': {
    q: { period: '2025 年报', parts: [
      { name: '智能手机', ratio: 0.42 }, { name: 'IoT 与生活消费产品', ratio: 0.27 },
      { name: '互联网服务', ratio: 0.08 }, { name: '智能电动汽车及 AI 等创新业务', ratio: 0.23 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '智能手机', ratio: 0.42 }, { name: 'IoT 与生活消费产品', ratio: 0.27 },
      { name: '互联网服务', ratio: 0.08 }, { name: '智能电动汽车及 AI 等创新业务', ratio: 0.23 },
    ] },
  },
  // 快手：线上营销服务 / 直播 / 其他服务（电商佣金等）
  '1024': {
    q: { period: '2025 年报', parts: [
      { name: '线上营销服务', ratio: 0.56 }, { name: '直播', ratio: 0.27 }, { name: '其他服务', ratio: 0.17 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '线上营销服务', ratio: 0.56 }, { name: '直播', ratio: 0.27 }, { name: '其他服务', ratio: 0.17 },
    ] },
  },
  // 香港交易所：交易及结算 / 上市 / 市场数据 / 其他
  '0388': {
    q: { period: '2025 年报', parts: [
      { name: '交易及结算费', ratio: 0.62 }, { name: '上市费', ratio: 0.09 },
      { name: '市场数据费', ratio: 0.06 }, { name: '其他业务', ratio: 0.23 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '交易及结算费', ratio: 0.62 }, { name: '上市费', ratio: 0.09 },
      { name: '市场数据费', ratio: 0.06 }, { name: '其他业务', ratio: 0.23 },
    ] },
  },
  // 友邦保险：按市场（中国内地 / 中国香港 / 泰国 / 新加坡 / 马来西亚 / 其他市场）
  '1299': {
    q: { period: '2025 年报', parts: [
      { name: '中国内地', ratio: 0.26 }, { name: '中国香港', ratio: 0.32 }, { name: '泰国', ratio: 0.11 },
      { name: '新加坡', ratio: 0.10 }, { name: '马来西亚', ratio: 0.08 }, { name: '其他市场', ratio: 0.13 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '中国内地', ratio: 0.26 }, { name: '中国香港', ratio: 0.32 }, { name: '泰国', ratio: 0.11 },
      { name: '新加坡', ratio: 0.10 }, { name: '马来西亚', ratio: 0.08 }, { name: '其他市场', ratio: 0.13 },
    ] },
  },
  // 安踏体育：安踏品牌 / FILA / 其他品牌
  '2020': {
    q: { period: '2025 年报', parts: [
      { name: '安踏品牌', ratio: 0.47 }, { name: 'FILA', ratio: 0.37 }, { name: '其他品牌', ratio: 0.16 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '安踏品牌', ratio: 0.47 }, { name: 'FILA', ratio: 0.37 }, { name: '其他品牌', ratio: 0.16 },
    ] },
  },
  // 农夫山泉：包装饮用水 / 茶饮料 / 功能饮料 / 果汁饮料 / 其他
  '9633': {
    q: { period: '2025 年报', parts: [
      { name: '包装饮用水', ratio: 0.38 }, { name: '茶饮料', ratio: 0.40 }, { name: '功能饮料', ratio: 0.12 },
      { name: '果汁饮料', ratio: 0.09 }, { name: '其他', ratio: 0.01 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '包装饮用水', ratio: 0.38 }, { name: '茶饮料', ratio: 0.40 }, { name: '功能饮料', ratio: 0.12 },
      { name: '果汁饮料', ratio: 0.09 }, { name: '其他', ratio: 0.01 },
    ] },
  },
  // 海底捞：餐厅经营 / 外卖 / 调味品及食材
  '6862': {
    q: { period: '2025 年报', parts: [
      { name: '餐厅经营', ratio: 0.95 }, { name: '外卖业务', ratio: 0.04 }, { name: '调味品及食材', ratio: 0.01 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '餐厅经营', ratio: 0.95 }, { name: '外卖业务', ratio: 0.04 }, { name: '调味品及食材', ratio: 0.01 },
    ] },
  },
  // 李宁：鞋类 / 服装 / 器材及配件
  '2331': {
    q: { period: '2025 年报', parts: [
      { name: '鞋类', ratio: 0.55 }, { name: '服装', ratio: 0.42 }, { name: '器材及配件', ratio: 0.03 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '鞋类', ratio: 0.55 }, { name: '服装', ratio: 0.42 }, { name: '器材及配件', ratio: 0.03 },
    ] },
  },
  // 京东健康：商品收入 / 服务收入
  '6618': {
    q: { period: '2025 年报', parts: [
      { name: '商品收入', ratio: 0.85 }, { name: '服务收入', ratio: 0.15 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '商品收入', ratio: 0.85 }, { name: '服务收入', ratio: 0.15 },
    ] },
  },
  // 舜宇光学：光学零件 / 光电产品 / 光学仪器
  '2382': {
    q: { period: '2025 年报', parts: [
      { name: '光学零件', ratio: 0.15 }, { name: '光电产品', ratio: 0.79 }, { name: '光学仪器', ratio: 0.06 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '光学零件', ratio: 0.15 }, { name: '光电产品', ratio: 0.79 }, { name: '光学仪器', ratio: 0.06 },
    ] },
  },
  // 汇丰控股：财富管理及个人银行 / 工商金融 / 环球银行及资本市场 / 企业中心
  '0005': {
    q: { period: '2025 年报', parts: [
      { name: '财富管理及个人银行', ratio: 0.36 }, { name: '工商金融', ratio: 0.30 },
      { name: '环球银行及资本市场', ratio: 0.30 }, { name: '企业中心', ratio: 0.04 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '财富管理及个人银行', ratio: 0.36 }, { name: '工商金融', ratio: 0.30 },
      { name: '环球银行及资本市场', ratio: 0.30 }, { name: '企业中心', ratio: 0.04 },
    ] },
  },
  // 银河娱乐：博彩及娱乐 / 酒店及餐饮 / 其他
  '0027': {
    q: { period: '2025 年报', parts: [
      { name: '博彩及娱乐', ratio: 0.88 }, { name: '酒店及餐饮', ratio: 0.08 }, { name: '其他', ratio: 0.04 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '博彩及娱乐', ratio: 0.88 }, { name: '酒店及餐饮', ratio: 0.08 }, { name: '其他', ratio: 0.04 },
    ] },
  },
  // 金沙中国：博彩 / 购物中心 / 酒店 / 其他
  '1928': {
    q: { period: '2025 年报', parts: [
      { name: '博彩', ratio: 0.79 }, { name: '购物中心', ratio: 0.13 },
      { name: '酒店', ratio: 0.05 }, { name: '其他', ratio: 0.03 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '博彩', ratio: 0.79 }, { name: '购物中心', ratio: 0.13 },
      { name: '酒店', ratio: 0.05 }, { name: '其他', ratio: 0.03 },
    ] },
  },
  // 华润电力：火电 / 可再生能源
  '0836': {
    q: { period: '2025 年报', parts: [
      { name: '火电', ratio: 0.76 }, { name: '可再生能源', ratio: 0.24 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '火电', ratio: 0.76 }, { name: '可再生能源', ratio: 0.24 },
    ] },
  },
  // 联想集团：智能设备业务 / 基础设施方案业务 / 方案服务业务
  '0992': {
    q: { period: '2025 年报', parts: [
      { name: '智能设备业务集团', ratio: 0.75 }, { name: '基础设施方案业务集团', ratio: 0.18 },
      { name: '方案服务业务集团', ratio: 0.07 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '智能设备业务集团', ratio: 0.75 }, { name: '基础设施方案业务集团', ratio: 0.18 },
      { name: '方案服务业务集团', ratio: 0.07 },
    ] },
  },
  // 银行/金融 ADR：东财美股 F10 无产品结构，用公开财报业务线分部（占比为近似，脚注标注内置模型）
  // 汇丰控股
  'HSBC': { q: { period: '2025 年报业务线', parts: [
    { name: '财富管理及个人银行', ratio: 0.36 }, { name: '工商金融', ratio: 0.30 },
    { name: '环球银行及资本市场', ratio: 0.30 }, { name: '企业中心', ratio: 0.04 },
  ] }, a: { period: '2025 年报业务线', parts: [
    { name: '财富管理及个人银行', ratio: 0.36 }, { name: '工商金融', ratio: 0.30 },
    { name: '环球银行及资本市场', ratio: 0.30 }, { name: '企业中心', ratio: 0.04 },
  ] } },
  // 三菱日联金融 MUFG
  'MUFG': { q: { period: '2025 年报业务线', parts: [
    { name: '零售业务', ratio: 0.34 }, { name: '公司与投资银行', ratio: 0.31 },
    { name: '资产管理及托管', ratio: 0.18 }, { name: '海外业务及其他', ratio: 0.17 },
  ] }, a: { period: '2025 年报业务线', parts: [
    { name: '零售业务', ratio: 0.34 }, { name: '公司与投资银行', ratio: 0.31 },
    { name: '资产管理及托管', ratio: 0.18 }, { name: '海外业务及其他', ratio: 0.17 },
  ] } },
  // 三井住友金融 SMFG
  'SMFG': {
    q: { period: '2025 年报', parts: [
      { name: '零售业务', ratio: 0.38 }, { name: '公司与机构业务', ratio: 0.34 },
      { name: '国际业务', ratio: 0.20 }, { name: '资产管理及 others', ratio: 0.08 },
    ] },
    a: { period: '2025 年报', parts: [
      { name: '零售业务', ratio: 0.38 }, { name: '商业与投行业务', ratio: 0.34 },
      { name: '国际业务', ratio: 0.20 }, { name: '资产管理', ratio: 0.08 },
    ] },
  },
  // 美国合众银行 USB / 富国 WF /  Truist TFC / Regions RF / KeyCorp KEY / Fifth Third FITB / M&T MTB / Citizens CFG：
  // 美国本土银行通用业务线模型
  ...Object.fromEntries(['USB','WF','TFC','RF','KEY','FITB','MTB','CFG','HBAN','PNFP','SYF','BN','CIB','BAP','BBD','BBDO','BSAC','SHG','HDB','MICC'].map(t => [t, {
    q: { period: '最近年报业务线（估算）', parts: [
      { name: '消费者及社区银行', ratio: 0.42 }, { name: '商业银行', ratio: 0.24 },
      { name: '财富管理及投资服务', ratio: 0.18 }, { name: '公司与投行业务', ratio: 0.11 }, { name: '其他', ratio: 0.05 },
    ] },
    a: { period: '最近年报业务线（估算）', parts: [
      { name: '消费者及社区银行', ratio: 0.42 }, { name: '商业银行', ratio: 0.24 },
      { name: '财富管理及投资服务', ratio: 0.18 }, { name: '公司与投行业务', ratio: 0.11 }, { name: '其他', ratio: 0.05 },
    ] },
  }])),
};

/* ---------- 分部取数 ---------- */

// 取与报告期对齐的日期：完全一致优先，其次同类型最新
function pickSegDate(list, kind, refDate, isAnnual) {
  if (!list.length) return null;
  const kindOk = x => kind === 'a' ? isAnnual(x) : !isAnnual(x);
  if (refDate) {
    const exact = list.find(x => x.date === refDate && kindOk(x));
    if (exact) return exact;
  }
  const pool = list.filter(kindOk);
  const cand = (pool.length ? pool : list).slice().sort((a, b) => a.date < b.date ? 1 : -1);
  return cand[0] || null;
}

function cleanSegName(n) {
  const s = String(n == null ? '' : n).trim().replace(/\s+/g, ' ');
  return SEG_ALIAS[s] || s;
}

// 原始产品行 → 分部（按 SEG_GROUPS 归并，未命中并入「所有其他」）
function applySegGroups(rows, groups) {
  const used = new Array(rows.length).fill(false);
  const out = [];
  (groups || []).forEach(g => {
    const idxs = [];
    rows.forEach((r, i) => { if (!used[i] && g.match.some(re => re.test(r.name))) idxs.push(i); });
    if (!idxs.length) return;
    idxs.forEach(i => { used[i] = true; });
    const val = idxs.reduce((a, i) => a + rows[i].value, 0);
    if (!(val > 0)) return;
    const o = { name: g.name, value: val };
    if (g.subs && g.subs.length) {
      const subs = [];
      g.subs.forEach(sg => {
        const sv = idxs.filter(i => sg.match.some(re => re.test(rows[i].name))).reduce((a, i) => a + rows[i].value, 0);
        if (sv > 0) subs.push({ name: sg.name, ratio: sv / val });
      });
      if (subs.length) o.sub = subs;
    }
    out.push(o);
  });
  const restIdx = rows.map((r, i) => i).filter(i => !used[i]);
  if (restIdx.length) {
    const restVal = restIdx.reduce((a, i) => a + rows[i].value, 0);
    const oth = out.find(x => /^所有其他|^其他$/.test(x.name));
    if (oth) oth.value += restVal;
    else restIdx.forEach(i => out.push({ name: rows[i].name, value: rows[i].value }));
  }
  return out;
}

function toRatioParts(parts) {
  const sum = parts.reduce((a, p) => a + (p.value || 0), 0);
  if (!(sum > 0)) return [];
  const out = parts.filter(p => p.value > 0).map(p => {
    const o = { name: p.name, ratio: p.value / sum };
    if (p.sub && p.sub.length) o.sub = p.sub.filter(s => s.ratio > 0.004).map(s => ({ name: s.name, ratio: s.ratio }));
    return o;
  });
  // 剔除占比不足 0.1% 的噪声项（如「全球品牌分部 0%」「对冲收益 0%」），由归一化吸收
  return out.length > 2 ? out.filter(p => p.ratio >= 0.001) : out;
}

function segMetaOf(seg) {
  if (!seg || !seg.parts || !seg.parts.length) return null;
  return {
    mode: seg.mode, period: seg.period || '', source: seg.source || '',
    names: seg.parts.map(p => p.name),
    subs: seg.parts.filter(p => p.sub && p.sub.length).map(p => p.name + '（' + p.sub.map(b => b.name).join(' / ') + '）'),
  };
}

// A股：东财 F10 主营构成（产品 / 业务分部），按报告期对齐
// 把东财 ITEM_NAME 标准化 + 解析「其中:父项-子项」父子关系，返回 { name, value, parent? }
function parseAItemName(rawName) {
  let name = String(rawName == null ? '' : rawName).trim();
  // 「其中:商业及工业解决方案-工业技术」→ 父=商业及工业解决方案, 子=工业技术
  let parent = null;
  const m = name.match(/^其\s*中\s*[:：]\s*(.+?)\s*[-—－]\s*(.+)$/);
  if (m) { parent = m[1].trim(); name = m[2].trim(); }
  name = SEG_ALIAS[name] || name;
  return { name, value: 0, parent };
}

// A股：东财 F10 主营构成（产品/业务分部），保留二级（「其中:」子项归入父项的 subs）
async function fetchSegmentsA(sym, kind, refDate) {
  try {
    const j = await emGet({
      reportName: 'RPT_F10_FN_MAINOP', columns: 'SECUCODE,REPORT_DATE,MAINOP_TYPE,ITEM_NAME,MAIN_BUSINESS_INCOME,MBI_RATIO', pageSize: '200', pageNumber: '1',
      source: 'F10', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1',
      filter: '(SECUCODE="' + sym.code + '")',
    }, 45000);
    const rows = ((j.result || {}).data || []);
    if (!rows.length) return null;
    let srcType = rows.some(r => String(r.MAINOP_TYPE) === '2') ? '2' : '1';
    const byDate = {};
    rows.forEach(r => {
      if (String(r.MAINOP_TYPE) !== srcType) return;
      const d = (r.REPORT_DATE || '').slice(0, 10);
      const v = Number(r.MAIN_BUSINESS_INCOME) || 0;
      if (!d || !(v > 0)) return;
      const nm = String(r.ITEM_NAME || '').trim();
      if (/其他\s*[（(]\s*补充\s*[)）]|其他补充|^合\s*计$|^总\s*计$|抵销|抵消|^其\s*中\s*[:：]\s*$/.test(nm)) return;
      const p = parseAItemName(nm);
      if (!p.name) return;
      (byDate[d] = byDate[d] || []).push({ name: p.name, parent: p.parent ? (SEG_ALIAS[p.parent] || p.parent) : null, value: v, rawParent: p.parent });
    });
    const list = Object.keys(byDate).map(d => ({ date: d })).sort((a, b) => a.date < b.date ? 1 : -1);
    const pick = pickSegDate(list, kind, refDate, x => /12-31$/.test(x.date));
    if (!pick) return null;
    const raw = byDate[pick.date];
    // 构造扁平行：若某父项的子项之和已覆盖父项金额，则用子项替代父项（避免重复计数）
    const subSums = {};
    raw.forEach(x => { if (x.parent) subSums[x.parent] = (subSums[x.parent] || 0) + x.value; });
    const flat = [];
    raw.forEach(x => {
      if (x.parent) { flat.push({ name: x.name, value: x.value }); return; }
      if (subSums[x.name] >= x.value * 0.95) return; // 父项被其子项完整覆盖，跳过
      // 独立父项：若存在同名子项，把金额并入该子项
      if (subSums[x.name] > 0) { flat.push({ name: x.name + '（其他）', value: Math.max(0, x.value - subSums[x.name]) }); }
      else flat.push({ name: x.name, value: x.value });
    });
    let parts = flat.filter(x => x.value > 0).sort((a, b) => b.value - a.value);
    // 公司特定归并：把原始行收拢到披露口径的分部（美的：5 个平级分部）
    const acode = String(sym.code || '').replace(/\.(SH|SZ|BJ)$/i, '');
    const groups = (SEG_GROUPS[acode] || {})[kind] || (SEG_GROUPS[acode] || {}).a;
    if (groups && groups.length) {
      const grouped = applySegGroups(parts, groups);
      if (grouped.length) parts = grouped;
    }
    if (!parts.length) return null;
    return {
      parts, mode: 'value', period: pick.date + (kind === 'a' ? ' 年报' : ' 中报'),
      source: '东方财富 A股 F10 主营构成',
    };
  } catch (e) { return null; }
}

// 港股：东财 F10 产品结构（原生分部披露），与美股接口同构
async function fetchHKSegRows(hk5, kind, refDate) {
  try {
    const j = await emGet({
      reportName: 'RPT_HKF10_INFO_PRODUCTSTRUCTURE', columns: 'SECUCODE,REPORT_DATE,REPORT_NAME,PRODUCT_NAME_SIMPLE,PRODUCT_NAME,MAIN_BUSINESS_INCOME,MBI_RATIO,IS_TOTAL', pageSize: '200', pageNumber: '1',
      source: 'F10', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1',
      filter: '(SECUCODE="' + hk5 + '.HK")',
    });
    const data = ((j.result || {}).data || []);
    if (!data.length) return null;
    const byDate = {};
    data.forEach(r => {
      const d = (r.REPORT_DATE || '').slice(0, 10);
      if (!d) return;
      (byDate[d] = byDate[d] || []).push(r);
    });
    const list = Object.keys(byDate).map(d => {
      const rep = String((byDate[d][0] || {}).REPORT_NAME || '');
      return { date: d, annual: /年报/.test(rep), label: rep };
    }).sort((a, b) => a.date < b.date ? 1 : -1);
    const pick = pickSegDate(list, kind, refDate, x => x.annual);
    if (!pick) return null;
    const ageDays = (Date.now() - Date.parse(pick.date)) / 86400000;
    if (!(ageDays < 1200)) return null;
    const agg = {};
    byDate[pick.date].forEach(r => {
      if (String(r.IS_TOTAL) === '1') return;
      const nm = String(r.PRODUCT_NAME_SIMPLE || r.PRODUCT_NAME || '').trim();
      const v = Number(r.MAIN_BUSINESS_INCOME) || 0;
      if (!nm || !(v > 0)) return;
      if (/抵销|抵消|^合\s*计$|^总\s*计$/.test(nm)) return;
      agg[SEG_ALIAS[nm] || nm] = (agg[SEG_ALIAS[nm] || nm] || 0) + v;
    });
    const rows = Object.keys(agg).map(k => ({ name: k, value: agg[k] })).sort((a, b) => b.value - a.value);
    if (!rows.length) return null;
    return { rows, date: pick.date, reportName: pick.label || '' };
  } catch (e) { return null; }
}

// 美股：东财 F10 产品结构（年报 / 季报·中报），返回 { rows, period, date, reportName }
async function fetchUSSegRows(code, kind, refDate) {
  let sec = null, list = [];
  try {
    const j = await emGet({
      reportName: 'RPT_USF10_INFO_PRODUCTSTRUCTURE_ENDATE',
      columns: 'SECUCODE,REPORT_DATE,NAME', pageSize: '200', pageNumber: '1',
      source: 'SECURITIES', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1',
      filter: stmtSecFilter({ mkt: 'US', code }),
    });
    list = ((j.result || {}).data || []);
    if (list.length) sec = String(list[0].SECUCODE || (code + '.O'));
  } catch (e) { /* 无结构化披露 */ }
  if (!list.length) return null;
  // ENDATE 的 NAME 是「起止区间」：跨度 ≥ 330 天视为年报，否则为季报 / 中报（累计）
  const items = list.map(x => {
    const nm = String(x.NAME || '');
    const m = nm.match(/(\d{4}-\d{2}-\d{2})\s*至\s*(\d{4}-\d{2}-\d{2})/);
    const days = m ? (Date.parse(m[2]) - Date.parse(m[1])) / 86400000 : 0;
    return { date: (x.REPORT_DATE || '').slice(0, 10), annual: days >= 330, label: nm };
  }).filter(x => x.date);
  const pick = pickSegDate(items, kind, refDate, x => x.annual);
  if (!pick) return null;
  // 数据过旧（> 30 个月）视为无有效披露
  const ageDays = (Date.now() - Date.parse(pick.date)) / 86400000;
  if (!(ageDays < 900)) return null;
  try {
    // 候选日期：优先选中期，若该期仅为收入科目（银行/石油季度常见），往前找最近的业务分部期
    const candDates = [pick.date].concat(items.filter(x => x.date < pick.date)
      .sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 4).map(x => x.date));
    let chosen = null;
    for (const d of candDates) {
      const j2 = await emGet({
        reportName: 'RPT_USF10_INFO_PRODUCTSTRUCTURE', columns: 'SECUCODE,REPORT_DATE,REPORT_NAME,PRODUCT_NAME,MAIN_BUSINESS_INCOME,MBI_RATIO,IS_TOTAL', pageSize: '100', pageNumber: '1',
        source: 'SECURITIES', client: 'PC',
        filter: '(SECUCODE="' + sec + '")(REPORT_DATE=\'' + d + '\')',
      });
      const data = ((j2.result || {}).data || []);
      if (!data.length) continue;
      const agg = {};
      data.forEach(r => {
        if (String(r.IS_TOTAL) === '1') return;
        const nm = String(r.PRODUCT_NAME || '').trim();
        const v = Number(r.MAIN_BUSINESS_INCOME) || 0;
        if (!nm || !(v > 0)) return;
        if (/抵销|抵消|消除部门间|^合\s*计$|^总\s*计$/.test(nm)) return;
        agg[cleanSegName(nm)] = (agg[cleanSegName(nm)] || 0) + v;
      });
      const rows = Object.keys(agg).map(k => ({ name: k, value: agg[k] }))
        .sort((a, b) => b.value - a.value);
      if (!rows.length) continue;
      const quality = (isAccountLineSegments(rows) ? 0 : 100) + rows.length;
      if (!chosen || quality > chosen.quality) {
        chosen = { rows, date: d, reportName: (data[0] || {}).REPORT_NAME || '', quality };
      }
      // 已找到优质业务分部（≥3项且非收入科目），可提前结束
      if (rows.length >= 3 && !isAccountLineSegments(rows)) break;
    }
    return chosen && { rows: chosen.rows, date: chosen.date, reportName: chosen.reportName };
  } catch (e) { return null; }
}

// 美股地区结构兜底（产品结构缺失时，如 Pinterest 按地区披露）
async function fetchUSRegionRows(code) {
  try {
    const j = await emGet({
      reportName: 'RPT_USF10_INFO_REGIONSTRUCTURE', columns: 'SECUCODE,REPORT_DATE,REGION_NAME,MAIN_BUSINESS_INCOME,MBI_RATIO,IS_TOTAL', pageSize: '100', pageNumber: '1',
      source: 'SECURITIES', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1',
      filter: stmtSecFilter({ mkt: 'US', code }),
    });
    const data = ((j.result || {}).data || []);
    const byDate = {};
    data.forEach(r => {
      const d = (r.REPORT_DATE || '').slice(0, 10);
      if (String(r.IS_TOTAL) === '1' || !d) return;
      const nm = String(r.REGION_NAME || r.REGION_NAME_SIMPLE || '').trim();
      const v = Number(r.MAIN_BUSINESS_INCOME) || 0;
      if (nm && v > 0) (byDate[d] = byDate[d] || []).push({ name: nm, value: v });
    });
    const dates = Object.keys(byDate).sort((a, b) => a < b ? 1 : -1);
    for (const d of dates) {
      const rows = byDate[d].slice().sort((a, b) => b.value - a.value);
      if (rows.length >= 2) return { rows, date: d };
    }
  } catch (e) { /* 无地区披露 */ }
  return null;
}

async function fetchSegmentsUS(code, kind, refDate) {
  const ticker = String(code || '').toUpperCase();
  const live = await fetchUSSegRows(ticker, kind, refDate);
  if (live) {
    const groups = (SEG_GROUPS[ticker] || {})[kind] || (SEG_GROUPS[ticker] || {}).a;
    const parts = toRatioParts(groups ? applySegGroups(live.rows, groups) : live.rows);
    if (parts.length) {
      return {
        parts, mode: 'ratio', source: '东方财富美股 F10 产品结构',
        period: (live.reportName ? live.reportName + ' ' : '') + live.date,
      };
    }
  }
  // 兜底①：地区结构（产品结构缺失时）
  const region = await fetchUSRegionRows(ticker);
  if (region) {
    const parts = toRatioParts(region.rows);
    if (parts.length) return { parts, mode: 'ratio', source: '东方财富美股 F10 地区结构', period: region.date };
  }
  const def = SEGMENT_DEFS[ticker];
  const d = def && (def[kind] || (def.parts ? def : null));
  if (d && d.parts && d.parts.length) {
    return { parts: d.parts.map(p => ({ name: p.name, ratio: p.ratio, sub: p.sub })), mode: 'ratio', period: d.period, source: '内置分部模型' };
  }
  return null;
}

// 收入科目类分部名（保险/银行等用收入性质拆分，非业务分部）——全部命中时视为退化
const SEG_ACCOUNT_WORDS = /保险收益|利息收益|利息收入|投资回报|已赚保费|保费收入|投资收益|手续费及佣金|租金收入|其他投资回报|公允价值变动|汇兑收益|投资净收益|销售和其他营业收入|销售及其他营业收入|股权附属公司收入|来自权益附属公司|其他收益|其他收入\(亏损\)|对外销售|总销售额|商品销售|产品销售/;
function isAccountLineSegments(parts) {
  if (!parts || !parts.length) return false;
  return parts.filter(p => SEG_ACCOUNT_WORDS.test(p.name)).length >= parts.length * 0.6;
}

// 把内置模型的二级分部(sub)按名称挂到实时一级分部上，兼顾新鲜度与 2 级拆分
function enrichWithSubs(parts, key, kind) {
  const def = SEGMENT_DEFS[key];
  const d = def && (def[kind] || (def.parts ? def : null));
  if (!d || !d.parts) return parts;
  const subMap = {};
  d.parts.forEach(p => { if (p.sub && p.sub.length) subMap[p.name] = p.sub; });
  if (!Object.keys(subMap).length) return parts;
  parts.forEach(p => {
    if (p.sub && p.sub.length) return;
    let subs = subMap[p.name];
    if (!subs) {
      const hit = Object.keys(subMap).find(k => k.includes(p.name) || p.name.includes(k));
      if (hit) subs = subMap[hit];
    }
    if (subs && subs.length) p.sub = subs.map(b => ({ name: b.name, ratio: b.ratio }));
  });
  return parts;
}

async function fetchSegmentsHK(sym, kind, refDate) {
  const hk4 = String(sym.code || '').replace(/\.HK$/i, '').padStart(4, '0');
  const hk5 = String(sym.hk5 || '').padStart(5, '0') || hk4.padStart(5, '0');
  // ① 美股 ADR 口径（同一集团的美股披露，分部最规范）
  if (SEG_ADR[hk4]) {
    const s = await fetchSegmentsUS(SEG_ADR[hk4], kind, refDate);
    if (s) return { parts: s.parts, mode: s.mode, period: s.period, source: s.source + '（美股 ADR 口径）' };
  }
  // ② A 股口径（A+H 双重上市：A 股主营构成披露更细，如美的 5 大分部）
  if (SEG_A[hk4]) {
    const s = await fetchSegmentsA({ mkt: 'A', code: SEG_A[hk4] }, kind, refDate);
    if (s && s.parts && s.parts.length) {
      const parts = toRatioParts(s.parts);
      if (parts.length) return { parts, mode: 'ratio', period: s.period, source: '东方财富 A股 F10 主营构成（A 股口径）' };
    }
  }
  // ③ 港股原生产品结构（港股通大多数公司）
  const hk = await fetchHKSegRows(hk5, kind, refDate);
  if (hk) {
    const groups = (SEG_GROUPS[hk4] || {})[kind] || (SEG_GROUPS[hk4] || {}).a;
    let parts = toRatioParts(groups ? applySegGroups(hk.rows, groups) : hk.rows);
    // 收入科目类拆分（友邦等）若属退化，交给后面的内置模型处理
    if (parts.length && isAccountLineSegments(parts) && SEGMENT_DEFS[hk4]) parts = [];
    if (parts.length) {
      enrichWithSubs(parts, hk4, kind);
      return { parts, mode: 'ratio', source: '东方财富港股 F10 产品结构',
        period: (hk.reportName ? hk.reportName + ' ' : '') + hk.date };
    }
  }
  // ④ 内置分部模型
  const def = SEGMENT_DEFS[hk4];
  if (def) {
    const d = def[kind] || (def.parts ? def : null);
    if (d && d.parts && d.parts.length) {
      return { parts: d.parts.map(p => ({ name: p.name, ratio: p.ratio, sub: p.sub })), mode: 'ratio', period: d.period, source: '内置分部模型' };
    }
  }
  return null;
}

async function fetchSegments(sym, kind, refDate) {
  const call = () => {
    if (sym.mkt === 'A') return fetchSegmentsA(sym, kind, refDate);
    if (sym.mkt === 'US') return fetchSegmentsUS(sym.code, kind, refDate);
    if (sym.mkt === 'HK') return fetchSegmentsHK(sym, kind, refDate);
    return Promise.resolve(null);
  };
  // 分部接口在并行抓取时偶发超时：失败后重试一次再降级
  let r = null;
  try { r = await call(); } catch (e) { r = null; }
  if (r && r.parts && r.parts.length) return r;
  try { r = await call(); } catch (e) { r = null; }
  return r;
}

// 东财产品结构里，二级分部常以「父项-子项」编码（如「电子测量-数字示波器」「塔类业务-宏站业务」）。
// 把这些二级分部先汇总到合成的一级父节点，再交给 buildSankeyGraph 以
// 「二级 → 一级 → 总收入」的三层结构绘制，避免二级分部平铺后直接流入总收入。
function inferSegmentHierarchy(parts) {
  if (!Array.isArray(parts) || parts.length < 2) return parts;
  const SPLIT = /^(.+?)\s*[-—－]\s*(.+)$/;
  const groups = Object.create(null);   // parent -> [{name, value}, _self?]
  const rest = [];
  parts.forEach(p => {
    const m = SPLIT.exec(String(p.name || '').trim());
    if (m && Number(p.value) > 0) {
      const parent = m[1].trim(), child = m[2].trim();
      if (parent && child) {
        (groups[parent] = groups[parent] || []).push({ name: child, value: Number(p.value) });
        return;
      }
    }
    rest.push(p);
  });
  const parentNames = Object.keys(groups);
  if (!parentNames.length) return parts;

  // 若同时披露了父项行（如「塔类业务」与「塔类业务-宏站业务」并存），
  // 用父项金额作为汇总值并把其余金额归入「其他」，避免父子重复计数。
  const kept = [];
  rest.forEach(p => {
    if (parentNames.indexOf(p.name) >= 0 && Number(p.value) > 0) {
      groups[p.name]._self = Number(p.value);
    } else kept.push(p);
  });
  const totalVal = parts.reduce((s, p) => s + (Number(p.value) || 0), 0) || 1;
  parentNames.forEach(parent => {
    const kids = groups[parent];
    const selfVal = kids._self || 0;
    const kidsSum = kids.reduce((s, k) => s + k.value, 0);
    const parentVal = selfVal > 0 ? selfVal : kidsSum;
    if (!(parentVal > 0)) return;
    const denom = kidsSum || parentVal;
    const sub = kids.map(k => ({ name: k.name, ratio: k.value / denom }));
    if (selfVal > 0 && kidsSum < parentVal * 0.98) {
      sub.push({ name: '其他', ratio: Math.max(0, (parentVal - kidsSum) / parentVal) });
    }
    kept.push({ name: parent, value: parentVal, ratio: parentVal / totalVal, sub });
  });
  return kept.sort((a, b) => (b.value || 0) - (a.value || 0));
}

function buildSankey(rawRows, sym, kind, segments) {
  if (!rawRows || !rawRows.length) return null;
  const money = v => { const x = Number(v); return isFinite(x) ? x : null; };
  const pos = v => { const x = money(v); return (x !== null && x > 0) ? x : null; };
  const cur = reportCurOf(rawRows, sym);
  // 恢复二级分部层级，保证 flow chart 走「二级 → 一级 → 总收入」：
  //  ① 快照 / 实时 parts 若匹配内置两级模型（腾讯等），先挂回 sub；
  //  ② 再把「父项-子项」命名的分部合并到合成一级分部（内置 sub 不受影响）。
  if (segments && segments.parts && segments.parts.length) {
    const defKey = sym.mkt === 'HK'
      ? String(sym.hk4 || sym.code || '').replace(/\.HK$/i, '').padStart(4, '0')
      : sym.mkt === 'US' ? String(sym.code || '').toUpperCase()
      : String(sym.code || '').replace(/\.(SH|SZ|BJ)$/i, '');
    const enriched = segments.parts.map(p => Object.assign({}, p));
    enrichWithSubs(enriched, defKey, kind);
    segments = Object.assign({}, segments, { parts: inferSegmentHierarchy(enriched) });
  }

  if (sym.mkt === 'A') {
    // 宽表：按报告期聚合，取最新一期
    const byDate = {};
    rawRows.forEach(r => {
      const d = (r.REPORT_DATE || '').slice(0, 10);
      if (d) (byDate[d] = byDate[d] || r);
    });
    const dates = Object.keys(byDate).sort();
    if (!dates.length) return null;
    const r = byDate[dates[dates.length - 1]];
    const total = pos(r.TOTAL_OPERATE_INCOME) || pos(r.OPERATE_INCOME);
    if (!total) return null;
    const sources = [];
    const addSrc = (n, v) => { const x = pos(v); if (x) sources.push({ name: n, value: x }); };
    if (segments && segments.parts && segments.parts.length) {
      // 真实分部收入：茅台酒 / 系列酒等，按年报口径
      segments.parts.forEach(sg => {
        const x = segments.mode === 'ratio' ? total * sg.ratio : sg.value;
        if (!pos(x)) return;
        const o = { name: sg.name, value: pos(x) };
        if (sg.sub && sg.sub.length) o.sub = sg.sub.map(b => ({ name: b.name, value: pos(x) * b.ratio }));
        sources.push(o);
      });
    }
    if (!sources.length) {
      addSrc('主营业务收入', r.OPERATE_INCOME);
      addSrc('利息收入', r.INTEREST_INCOME);
      addSrc('手续费及佣金收入', r.FEE_COMMISSION_INCOME);
      addSrc('其他业务收入', r.OTHER_BUSINESS_INCOME);
    }
    if (!sources.length) sources.push({ name: '营业收入', value: total });
    const cost = (pos(r.OPERATE_COST) || 0) + (pos(r.INTEREST_EXPENSE) || 0) + (pos(r.FEE_COMMISSION_EXPENSE) || 0);
    const gross = Math.max(0, total - cost);
    const oi = money(r.OPERATE_PROFIT);
    const opexList = [];
    const addEx = (n, v) => { const x = pos(v); if (x) opexList.push({ name: n, value: x }); };
    addEx('税金及附加', r.OPERATE_TAX_ADD);
    addEx('销售费用', r.SALE_EXPENSE);
    addEx('管理费用', r.MANAGE_EXPENSE);
    addEx('研发费用', r.RESEARCH_EXPENSE);
    addEx('财务费用', r.FINANCE_EXPENSE);
    addEx('资产减值损失', r.ASSET_IMPAIRMENT_LOSS);
    addEx('信用减值损失', r.CREDIT_IMPAIRMENT_LOSS);
    return finalize({
      company: S.profile && S.profile.name || sym.code, period: (r.REPORT_DATE_NAME || dates[dates.length - 1]) + (kind === 'q' ? '（单季）' : ''),
      cur, total, sources, cost, gross, opexList, oi,
      tax: pos(r.INCOME_TAX), net: (N(r.PARENT_NETPROFIT) !== null ? N(r.PARENT_NETPROFIT) : N(r.NETPROFIT)),
      nonopInc: pos(r.NONBUSINESS_INCOME) || pos(r.INVEST_INCOME),
      nonopExp: pos(r.NONBUSINESS_EXPENSE),
      segMeta: segMetaOf(segments),
    });
  }

  // 长表（港股 / 美股）：按报告期聚合 STD_ITEM_NAME / ITEM_NAME
  const byDate = {};
  const dateOf = r => (r.REPORT_DATE || '').slice(0, 10);
  rawRows.forEach(r => {
    const d = dateOf(r); if (!d) return;
    const nm = r.STD_ITEM_NAME || r.ITEM_NAME;
    const v = money(r.AMOUNT);
    if (!nm || v === null) return;
    (byDate[d] = byDate[d] || {})[nm] = v;
  });
  const dates = Object.keys(byDate).sort();
  if (!dates.length) return null;
  const items = byDate[dates[dates.length - 1]];
  const g = (...names) => { for (const n of names) if (items[n] != null) return items[n]; return null; };

  if (sym.mkt === 'HK') {
    const total = pos(g('营业额', '营业收入', '营运收入', '主营业务收入', '经营收入总额', '总收入', '收入总额', '收益总额', '经营收入'));
    if (!total) return null;
    const sources = [];
    const addSrc = (n, v) => { const x = pos(v); if (x) sources.push({ name: n, value: x }); };
    if (segments && segments.parts && segments.parts.length) {
      // 业务分部（增值服务 / 营销服务 / 金融科技及企业服务等），按年报占比 × 当期营收
      segments.parts.forEach(sg => {
        const x = segments.mode === 'ratio' ? total * sg.ratio : sg.value;
        if (!pos(x)) return;
        const o = { name: sg.name, value: pos(x) };
        if (sg.sub && sg.sub.length) o.sub = sg.sub.map(b => ({ name: b.name, value: pos(x) * b.ratio }));
        sources.push(o);
      });
    }
    if (!sources.length) {
      addSrc('营业额', g('营业额', '主营业务收入'));
      addSrc('其他营业收入', g('其他营业收入'));
      addSrc('利息收入', g('利息收入'));
      addSrc('其他收入', g('其他收入'));
    }
    if (!sources.length) sources.push({ name: '营业收入', value: total });
    const gpReported = pos(g('毛利'));
    const gross = gpReported !== null && gpReported <= total ? gpReported : total;
    const cost = Math.max(0, total - gross);
    const oi = g('经营溢利', '营业利润');
    const opexList = [];
    const addEx = (n, v) => { const x = pos(v); if (x) opexList.push({ name: n, value: x }); };
    addEx('销售及分销费用', g('销售及分销费用'));
    addEx('行政开支', g('行政开支', '管理费用'));
    addEx('研发费用', g('研发费用', '研究及开发费用'));
    addEx('营运支出', g('营运支出'));
    addEx('融资成本', g('融资成本'));
    return finalize({
      company: S.profile && S.profile.name || sym.code,
      period: dates[dates.length - 1] + (kind === 'q' ? ((rawRows.find(r => dateOf(r) === dates[dates.length - 1]) || {})._singleQ ? '（单季）' : (S.hkQuarter ? '（季报）' : '（中期）')) : '（年报）'),
      cur, total, sources, cost, gross, opexList, oi,
      tax: pos(g('税项', '所得税')), net: N(g('股东应占溢利', '本公司拥有人应占溢利', '净利润')),
      nonopInc: pos(g('应占联营公司溢利', '利息收入')), nonopExp: pos(g('融资成本')),
      segMeta: segMetaOf(segments),
    });
  }

  // 美股
  let total = pos(g('营业收入', '主营收入', '总收入', '收入总额', 'Revenue', 'Total revenue'));
  if (!total) {
    // 银行 / 保险财报：优先「收入总额」，否则 净利息收入 + 非利息收入合计
    const nim = pos(g('净利息收入', '贷款损失准备后净利息收入', '利息收益净额', 'Net interest income'));
    const nonint = pos(g('非利息收入合计', '非利息收入', '手续费及佣金收入', 'Non-interest income'));
    if (nim !== null && nonint !== null) total = nim + nonint;
    else if (nim !== null) total = nim;
  }
  if (!total) return null;
  const sources = [];
  const addSrc = (n, v) => { const x = pos(v); if (x) sources.push({ name: n, value: x }); };
  if (segments && segments.parts && segments.parts.length) {
    // 业务分部（汽车 / 能源 / 服务等），按年报占比 × 当期营收
    segments.parts.forEach(sg => {
        const x = segments.mode === 'ratio' ? total * sg.ratio : sg.value;
        if (!pos(x)) return;
        const o = { name: sg.name, value: pos(x) };
        if (sg.sub && sg.sub.length) o.sub = sg.sub.map(b => ({ name: b.name, value: pos(x) * b.ratio }));
        sources.push(o);
      });
  }
  if (!sources.length) {
    addSrc('主营收入', g('主营收入', '营业收入'));
    addSrc('其他收入', g('其他营业收入', '其他收入'));
    addSrc('利息收入', g('利息收入'));
  }
  if (!sources.length) sources.push({ name: '营业收入', value: total });
  const gpReported = pos(g('毛利'));
  const gross = gpReported !== null && gpReported <= total ? gpReported : total - (pos(g('主营成本', '营业成本')) || 0);
  const cost = Math.max(0, total - gross);
  const oi = g('营业利润', '经营利润');
  const opexList = [];
  const addEx = (n, v) => { const x = pos(v); if (x) opexList.push({ name: n, value: x }); };
  addEx('研发费用', g('研发费用'));
  addEx('营销费用', g('营销费用'));
  addEx('一般及行政费用', g('管理费用', '行政开支'));
  addEx('营业费用', g('营业费用'));
  addEx('重组费用', g('重组费用'));
  addEx('利息支出', g('利息支出'));
  return finalize({
    company: S.profile && S.profile.name || sym.code,
    period: dates[dates.length - 1] + (kind === 'q' ? ((rawRows || []).some(r => r.REPORT_TYPE === '单季报' && (r.REPORT_DATE || '').slice(0, 10) === dates[dates.length - 1]) ? '（单季）' : '（累计）') : '（财年）'),
    cur, total, sources, cost, gross, opexList, oi,
    tax: pos(g('所得税', '税项')), net: N(g('净利润', '归属于普通股股东净利润', '净亏损')),
    nonopInc: pos(g('其他收入')), nonopExp: pos(g('其他收入(支出)', '其他支出')),
    segMeta: segMetaOf(segments),
  });
}

/* 归一化为可绘制的 Sankey 结构（保证各节点流入=流出；亏损按技能规范保留真实负值） */
function finalize(d) {
  const unitMap = { CNY: '亿元', HKD: '亿港元', USD: '亿美元' };
  const unit = unitMap[d.cur] || '亿';
  const toYi = v => (N(v) !== null ? N(v) / 1e8 : 0);
  const total = toYi(d.total);
  const cost = Math.max(0, toYi(d.cost));
  const gross = N(d.gross) !== null ? Math.max(0, toYi(d.gross)) : Math.max(0, total - cost);
  // 保留经营利润/净利润的真实符号：亏损公司不应显示 0.0
  const oiSigned = N(d.oi);
  const netSigned = N(d.net);
  const oi = oiSigned !== null ? Math.min(oiSigned / 1e8, gross * 1.5) : (gross - d.opexList.reduce((a, b) => a + (N(b.value) || 0), 0) / 1e8);
  const opLoss = oi < 0;
  const oiAbs = Math.abs(oi);
  // 营业费用合计：用「毛利 − 经营利润」倒推，保证与毛利+经营利润闭合；费用明细按比例归一
  let opexTotal = Math.max(0, gross - oi);
  const rawEx = d.opexList.map(x => ({ name: x.name, value: toYi(x.value) })).filter(x => x.value > 0);
  let sumEx = rawEx.reduce((a, b) => a + b.value, 0);
  let opexItems;
  if (sumEx > 0 && opexTotal > 0 && Math.abs(sumEx - opexTotal) / opexTotal < 0.5) {
    const k = opexTotal / sumEx;
    opexItems = rawEx.map(x => ({ name: x.name, value: +(x.value * k).toFixed(3) }));
  } else {
    opexItems = rawEx.slice();
    const rest = opexTotal - opexItems.reduce((a, b) => a + b.value, 0);
    if (rest > 0.001) opexItems.push({ name: '其他经营费用', value: +rest.toFixed(3) });
  }
  // 净利润：保留符号；无披露时用经营利润−税兜底
  const net = netSigned !== null ? netSigned / 1e8 : (oi - (d.tax ? toYi(d.tax) : 0));
  const netLoss = net < 0;
  const netAbs = Math.abs(net);
  const tax = d.tax ? toYi(d.tax) : 0;
  const below = [];
  if (tax > 0) below.push({ name: '所得税', value: +tax.toFixed(3), type: 'expense' });
  // 经营利润（或亏损）到净利润之间的差额：营业外收支 / 少数股东损益
  const gap = (opLoss ? -oiAbs : oiAbs) - (netLoss ? -netAbs : netAbs) - below.reduce((a, b) => a + b.value, 0);
  if (gap > 0.001) below.push({ name: '其他支出 / 少数股东损益', value: +gap.toFixed(3), type: 'expense' });
  if (gap < -0.001) below.push({ name: '其他收益 / 营业外收入', value: +Math.min(-gap, Math.max(0.001, toYi(d.nonopInc)) || -gap).toFixed(3), type: 'income' });

  const sources = d.sources.map(x => {
    const o = { ...x, value: +toYi(x.value).toFixed(3) };
    if (x.sub && x.sub.length) o.sub = x.sub.map(b => ({ name: b.name, value: +toYi(b.value).toFixed(3) }));
    return o;
  }).filter(x => x.value > 0);
  const srcSum = sources.reduce((a, b) => a + b.value, 0);
  if (srcSum > 0) {
    const k = total / srcSum;
    sources.forEach(x => {
      x.value = +(x.value * k).toFixed(3);
      if (x.sub) x.sub.forEach(b => { b.value = +(b.value * k).toFixed(3); });
    });
  } else sources.push({ name: '营业收入', value: +total.toFixed(3) });

  return {
    company: d.company, period: d.period, unit,
    total_revenue: +total.toFixed(3), cost_of_revenue: +cost.toFixed(3),
    gross_profit: +gross.toFixed(3), gross_margin_pct: total ? Math.round(gross / total * 100) : 0,
    operating_income: +oi.toFixed(3), operating_margin_pct: total ? Math.round(oi / total * 100) : 0,
    op_loss: opLoss, net_loss: netLoss,
    operating_expenses: opexItems, below_operating: below,
    net_income: +net.toFixed(3), net_margin_pct: total ? Math.round(net / total * 100) : 0,
    revenue_sources: sources, segMeta: d.segMeta || null,
  };
}

/* ---------- 渲染：抬头 + 卡片 ---------- */
function renderHead() {
  const { sym, q, fund, profile } = S;
  const name = (profile && profile.name) || q.name || sym.code;
  const chg = N(q.raw[32]);
  const amt = N(q.raw[31]);
  const pxCur = CUR[sym.mkt].sym;
  const tags = [];
  if (fund && fund.sector) tags.push(fund.sector);
  if (fund && fund.industry) tags.push(fund.industry);
  if (profile && profile.found) tags.push('成立 ' + String(profile.found).slice(0, 10));
  tags.push(' currency: ' + sym.cur);

  $('#cohead').innerHTML =
    '<div class="co-title">' +
      '<h2>' + ESC(name) + ' <span class="co-code">' + ESC(sym.code) + '</span>' +
        '<span class="mktbadge mkt-' + sym.mkt + '">' + MKTNAME[sym.mkt] + '</span></h2>' +
      '<div class="co-tags">' + tags.map(t => '<span>' + ESC(t) + '</span>').join('') + '</div>' +
      (profile && profile.desc ? '<div class="co-desc">' + ESC(profile.desc.slice(0, 220)) + (profile.desc.length > 220 ? '…' : '') + '</div>' : '') +
    '</div>' +
    '<div class="co-price"><div class="p">' + pxCur + ' ' + fmt(q.price) + '</div>' +
      '<div class="c ' + cls(chg) + '">' + (chg !== null ? (chg >= 0 ? '▲ ' : '▼ ') + pct(chg) + '  (' + (amt >= 0 ? '+' : '') + fmt(amt) + ')' : '—') + '</div>' +
      '<div class="t">' + ESC(q.time || '') + ' · 昨收 ' + (N(q.prev) ? fmt(q.prev) : '—') + '</div>' +
    '</div>';
  $('#hdmeta').innerHTML = '数据截至 <b>' + ESC(q.time ? q.time.slice(0, 16) : TODAY) + '</b><br>线上抓取 · 仅供参考';
  $('#snapSub').innerHTML = '第一行：当前股价、总市值、今日涨跌、流通股比例、员工数、总部位置；第二行：NTM 市盈率 / 市净率 / 市销率及其近 5 年历史分位。当前为 <b>' + MKTNAME[sym.mkt] + '</b>（' + sym.cur + '）口径。';
}

function renderCards() {
  const { sym, q, fund, profile, bands } = S;
  const f = fund || {};
  const cap = N(f.mcap) ? f.mcap / 1e8 : N(q.raw[45]) || null;
  const chg = N(q.raw[32]);
  const mcapShares = (f.mcap > 0 && f.close > 0) ? f.mcap / f.close : null;
  const floatRatio = (f.floatShares > 0 && mcapShares > 0) ? f.floatShares / mcapShares * 100 : null;
  const employees = profile && profile.employees;
  const hq = profile && (profile.hq || profile.address);

  const c1 = [
    { l: '当前股价', v: CUR[sym.mkt].sym + ' ' + fmt(q.price), s: q.time ? '截至 ' + ESC(q.time.slice(0, 16)) : '实时', ac: 'var(--up)' },
    { l: '总市值', v: fmtCap(cap, sym.mkt), s: '总股本 ' + (mcapShares ? fmtBig(mcapShares) + ' 股' : '—'), ac: 'var(--gold)' },
    { l: '今日涨跌', v: pct(chg), s: chg !== null ? (chg >= 0 ? '上涨' : '下跌') + ' ' + fmt(Math.abs(N(q.raw[31]) || 0)) + ' ' + sym.cur : '—', ac: chg >= 0 ? 'var(--up)' : 'var(--down)', valCls: cls(chg) },
    { l: '流通股比例', v: floatRatio !== null ? fmt(floatRatio, 1) + '%' : '—', s: f.floatShares ? '自由流通 ' + fmtBig(f.floatShares) + ' 股' : '口径：自由流通股本', ac: 'var(--blue)' },
    { l: '员工数', v: employees ? fmtBig(employees) + ' 人' : '—', s: '', ac: 'var(--purple)' },
    { l: '总部位置', v: hq ? ESC(String(hq).slice(0, 24)) : '—', s: '', ac: 'var(--down)', sm: true },
  ];
  $('#kpiRow1').innerHTML = c1.map(cardHTML).join('');

  const mk = (key, label, color) => {
    const b = bands[key];
    return { l: label, v: b ? fmt(b.cur, 2) + '×' : '—', s: b ? '近5年分位 <b class="' + (b.percentile >= 70 ? 'up' : b.percentile <= 30 ? 'down' : '') + '">' + b.percentile + '%</b>' : '暂无数据', ac: color };
  };
  const pctCard = (key, label, color) => {
    const b = bands[key];
    return { l: label, v: b ? b.percentile + '%' : '—', s: b ? '当前 ' + fmt(b.cur, 2) + '× · ' + b.n + ' 个观测' : '暂无数据', ac: color };
  };
  const c2 = [
    mk('ntmPe', 'PE（NTM）', 'var(--up)'), pctCard('ntmPe', 'PE 历史分位', 'var(--up)'),
    mk('pb', 'PB（NTM）', 'var(--blue)'), pctCard('pb', 'PB 历史分位', 'var(--blue)'),
    mk('ntmPs', 'PS（NTM）', 'var(--gold)'), pctCard('ntmPs', 'PS 历史分位', 'var(--gold)'),
  ];
  $('#kpiRow2').innerHTML = c2.map(cardHTML).join('');
}
function cardHTML(c) {
  return '<div class="kcard" style="--ac:' + c.ac + '">' +
    '<div class="kc-lbl">' + ESC(c.l) + '</div>' +
    '<div class="kc-val ' + ((c.sm || c.v.length > 12) ? 'sm' : '') + ' ' + (c.valCls || '') + '">' + c.v + '</div>' +
    (c.s ? '<div class="kc-sub">' + c.s + '</div>' : '') + '</div>';
}

/* ---------- 股价走势 + 估值带图 ---------- */
// 显示开关：默认只开 PE 与估值 ±1σ 带，并在 localStorage 记住用户上次的勾选状态
const PCT_KEY = 'wb.onepager.pct.v2';
const PCT_DEF = { pe: true, pb: false, ps: false, band: true, ma: false };
const PCT = (function () {
  const o = Object.assign({}, PCT_DEF);
  try {
    const s = JSON.parse(localStorage.getItem(PCT_KEY) || 'null');
    if (s && typeof s === 'object') {
      Object.keys(o).forEach(k => { if (typeof s[k] === 'boolean') o[k] = s[k]; });
    }
  } catch (e) { /* 读取失败按默认 */ }
  return o;
})();
function savePct() {
  try { localStorage.setItem(PCT_KEY, JSON.stringify(PCT)); } catch (e) { /* 配额满就算了 */ }
}

// 三类估值：字段 / 颜色 / 图例名
const VALS = [
  { key: 'pe', field: 'ntmPe', color: '#2563eb', label: 'PE (NTM)', short: 'PE' },
  { key: 'pb', field: 'pb',    color: '#d07a1e', label: 'PB',        short: 'PB' },
  { key: 'ps', field: 'ntmPs', color: '#159a8f', label: 'PS (NTM)',  short: 'PS' },
];
const MA_DEF = [
  { n: 5,  label: 'MA5',  color: '#a9812f' },
  { n: 10, label: 'MA10', color: '#2b5f8a' },
  { n: 20, label: 'MA20', color: '#5b4a8a' },
];
const UP = '#c8322b', GOLD = '#a9812f', INK3 = '#6b7580', LINE = '#e3e6ea';

function rgba(hex, a) {
  const h = String(hex).replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}
function calcMA(arr, n) {
  const out = new Array(arr.length).fill(null);
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (typeof v !== 'number' || !isFinite(v)) { sum = 0; continue; }
    sum += v;
    if (i >= n) { const old = arr[i - n]; if (typeof old === 'number' && isFinite(old)) sum -= old; else sum = 0; }
    out[i] = i >= n - 1 ? +(sum / n).toFixed(3) : null;
  }
  return out;
}
function quantile(sorted, p) {
  if (!sorted.length) return null;
  const idx = (sorted.length - 1) * p, lo = Math.floor(idx), hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}
// 单条估值序列的 μ±σ：先剔除极端尾部，避免个别异常值拉伸区间
function bandStats(rawVals) {
  let v = rawVals.filter(x => N(x) !== null && x > 0 && x < 2000);
  if (v.length < 30) return null;
  if (v.length > 60) {
    const s0 = v.slice().sort((a, b) => a - b);
    const lo = s0[Math.floor(s0.length * .01)], hi = s0[Math.floor(s0.length * .99)];
    v = v.filter(x => x >= lo && x <= hi);
  }
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
  return { mean, sd, lo: Math.max(0, mean - sd), hi: mean + sd, n: v.length };
}

let PC_RANGE = 'ALL'; // '1Y' | '3Y' | '5Y' | 'ALL'

function renderChart() {
  const { sym, kline, series } = S;
  if (!kline || !kline.length) {
    $('#pcChart').innerHTML = '<div class="chart-empty">正在抓取价量数据…</div>';
  if ($('#revKpis')) $('#revKpis').innerHTML = '';
  if ($('#revLegend')) $('#revLegend').innerHTML = '';
  if ($('#revChart')) $('#revChart').innerHTML = '<div class="chart-empty" style="height:220px">正在抓取盈利预测修正数据…</div>';
  if ($('#revFoot')) $('#revFoot').innerHTML = '';
  if ($('#revEvents')) $('#revEvents').innerHTML = '';
    return;
  }
  if (S.pcChart) { try { S.pcChart.dispose(); } catch (e) {} S.pcChart = null; }

  const isDark = document.documentElement.dataset.theme === 'dark';
  const gridLine = isDark ? '#262c33' : '#f0f2f5';
  const axisLine = isDark ? '#3a424b' : LINE;
  const txtSub = isDark ? '#9aa4ae' : INK3;
  const lblBg = isDark ? 'rgba(20,24,30,.85)' : 'rgba(255,255,255,.84)';

  const dates = kline.map(r => r.date);
  const price = kline.map(r => r.close);
  const amountUnit = sym.mkt === 'A' ? '亿元' : sym.mkt === 'HK' ? '亿港元' : '亿美元';
  const amounts = kline.map(r => sym.mkt === 'US' ? +(r.amount || 0).toFixed(3) : +((r.amount || 0) / 1e4).toFixed(2));

  const rows = (series && series.rows) || [];
  const rowMap = new Map(rows.map(r => [r.date, r]));
  const vals = {};
  VALS.forEach(d => {
    const arr = kline.map(r => {
      const s = rowMap.get(r.date);
      const v = s ? s[d.field] : null;
      return (v != null && isFinite(v)) ? +v.toFixed(2) : null;
    });
    vals[d.key] = { arr, stats: rows.length ? bandStats(rows.map(r => r[d.field])) : null };
  });
  const mas = {};
  MA_DEF.forEach(m => { mas[m.n] = PCT.ma ? calcMA(price, m.n) : null; });

  // 图例
  const bits = ['<span><i style="background:' + UP + '"></i>前复权股价</span>'];
  if (PCT.ma) MA_DEF.forEach(m => bits.push('<span><i style="background:' + m.color + '"></i>' + m.label + '</span>'));
  VALS.forEach(d => { if (PCT[d.key]) bits.push('<span><i style="background:' + d.color + '"></i>' + d.label + '</span>'); });
  if (PCT.band) VALS.forEach(d => {
    if (PCT[d.key] && vals[d.key].stats) bits.push('<span><i class="lg-hatch" style="background-color:' + rgba(d.color, .28) + '"></i>' + d.short + ' ±1σ 带</span>');
  });
  bits.push('<span><i style="background:' + GOLD + '"></i>成交额（' + amountUnit + '）</span>');
  bits.push('<span style="color:var(--ink3)">' + dates[0] + ' — ' + dates[dates.length - 1] + ' · ' + kline.length + ' 个交易日</span>');
  $('#pcLegend').innerHTML = bits.join('');

  // 计算默认缩放窗口
  let zoomStart = 0;
  if (PC_RANGE !== 'ALL' && dates.length > 30) {
    const yrs = PC_RANGE === '1Y' ? 1 : PC_RANGE === '3Y' ? 3 : 5;
    const cut = new Date(Date.now() - yrs * 365.25 * 864e5).toISOString().slice(0, 10);
    const idx = dates.findIndex(d => d >= cut);
    if (idx > 0) zoomStart = +(idx / dates.length * 100).toFixed(2);
  }

  // 复权连续性核验
  let maxStep = 0, stepAt = '';
  for (let i = 1; i < price.length; i++) {
    if (price[i - 1] > 0) { const r = Math.abs(price[i] / price[i - 1] - 1); if (r > maxStep) { maxStep = r; stepAt = dates[i]; } }
  }

  const chart = echarts.init($('#pcChart'), null, { renderer: 'canvas' });
  const onVals = VALS.filter(d => PCT[d.key]);
  const yAxis = [{ type: 'value', gridIndex: 0, scale: true, position: 'left',
    axisLabel: { color: txtSub, fontSize: 10 }, splitLine: { lineStyle: { color: gridLine } } }];
  const yIdx = {};
  onVals.forEach((d, i) => {
    yIdx[d.key] = i + 1;
    const arr = (vals[d.key].arr || []).filter(v => v != null && isFinite(v));
    const st = vals[d.key].stats;
    let lo = arr.length ? Math.min.apply(null, arr) : null;
    let hi = arr.length ? Math.max.apply(null, arr) : null;
    if (PCT.band && st) { lo = lo == null ? st.lo : Math.min(lo, st.lo); hi = hi == null ? st.hi : Math.max(hi, st.hi); }
    const ax = { type: 'value', gridIndex: 0, scale: true, position: 'right', offset: i * 48,
      axisLabel: { color: d.color, fontSize: 10, formatter: '{value}×' }, splitLine: { show: false } };
    if (lo != null && hi != null && hi > lo) {
      const pad = (hi - lo) * 0.05;
      ax.min = +(lo - pad).toFixed(2);
      ax.max = +(hi + pad).toFixed(2);
    }
    yAxis.push(ax);
  });
  const amtAxis = yAxis.length;
  yAxis.push({ type: 'value', gridIndex: 1, scale: true, axisLabel: { color: GOLD, fontSize: 10 }, splitLine: { lineStyle: { color: gridLine } } });

  const lastPx = price[price.length - 1];
  const seriesArr = [{
    name: '前复权股价', type: 'line', xAxisIndex: 0, yAxisIndex: 0, data: price,
    showSymbol: false, lineStyle: { color: UP, width: 2 },
    areaStyle: {
      color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
        { offset: 0, color: rgba(UP, isDark ? 0.18 : 0.12) },
        { offset: 1, color: rgba(UP, 0.0) },
      ]),
    },
    markLine: lastPx > 0 ? {
      silent: true, symbol: 'none',
      lineStyle: { color: rgba(UP, 0.45), type: 'dotted', width: 1 },
      label: { position: 'insideEndTop', fontSize: 9.5, fontWeight: 700, color: UP, backgroundColor: lblBg, padding: [1, 4], borderRadius: 3, formatter: '现价 ' + fmt(lastPx, 2) },
      data: [{ yAxis: lastPx }],
    } : undefined,
    z: 8,
  }];
  if (PCT.ma) MA_DEF.forEach(m => seriesArr.push({ name: m.label, type: 'line', xAxisIndex: 0, yAxisIndex: 0,
    data: mas[m.n], showSymbol: false, symbol: 'none', lineStyle: { color: m.color, width: 1.1, opacity: .95 }, z: 3, silent: true }));

  onVals.forEach(d => {
    const st = vals[d.key].stats;
    const markArea = (PCT.band && st) ? {
      silent: true,
      itemStyle: { color: rgba(d.color, isDark ? .05 : .025), decal: { symbol: 'rect', symbolSize: 1,
        color: rgba(d.color, isDark ? .28 : .32), backgroundColor: 'transparent',
        dashArrayX: [1, 0], dashArrayY: [2, 14], rotation: Math.PI / 4 } },
      data: [[{ yAxis: +st.lo.toFixed(2) }, { yAxis: +st.hi.toFixed(2) }]],
      label: { show: false },
    } : undefined;
    const markLine = (PCT.band && st) ? {
      silent: true, symbol: 'none',
      label: { position: 'insideStartTop', fontSize: 9, color: d.color, backgroundColor: lblBg, padding: [0, 3], borderRadius: 2, formatter: p => p.name + ' ' + fmt(p.value, 1) + '×' },
      data: [
        { yAxis: +st.hi.toFixed(2), name: d.short + ' +1σ', lineStyle: { color: d.color, type: 'dashed', opacity: .55, width: 1 } },
        { yAxis: +st.mean.toFixed(2), name: d.short + ' μ',   lineStyle: { color: d.color, type: 'dashed', opacity: .85, width: 1.1 } },
        { yAxis: +st.lo.toFixed(2), name: d.short + ' −1σ', lineStyle: { color: d.color, type: 'dashed', opacity: .55, width: 1 } },
      ],
    } : undefined;
    seriesArr.push({ name: d.label, type: 'line', xAxisIndex: 0, yAxisIndex: yIdx[d.key], data: vals[d.key].arr,
      showSymbol: false, connectNulls: true, lineStyle: { color: d.color, width: 1.5, opacity: .95 }, z: 5,
      markArea, markLine });
  });
  seriesArr.push({ name: '成交额', type: 'bar', xAxisIndex: 1, yAxisIndex: amtAxis, data: amounts, barMaxWidth: 3.5,
    itemStyle: { color: p => { const i = p.dataIndex; return (i > 0 && price[i] >= price[i - 1]) ? 'rgba(200,50,43,.58)' : 'rgba(31,138,95,.58)'; } } });

  const rightPad = 58 + Math.max(0, onVals.length - 1) * 48;
  const opt = {
    backgroundColor: 'transparent',
    animation: false,
    grid: [
      { left: 58, right: rightPad, top: 24, height: '60%' },
      { left: 58, right: rightPad, top: '78%', height: '14%' },
    ],
    axisPointer: { link: [{ xAxisIndex: 'all' }], label: { backgroundColor: '#3d4750' } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'cross' }, textStyle: { fontSize: 11.5 }, confine: true,
      formatter: p => {
        if (!p || !p.length) return '';
        const i = p[0].dataIndex;
        const chgD = (i > 0 && price[i - 1] > 0) ? (price[i] / price[i - 1] - 1) * 100 : null;
        let s = '<b>' + dates[i] + '</b><br>前复权价 <b>' + fmt(price[i]) + ' ' + sym.cur + '</b>'
          + (chgD != null ? ' <span class="' + cls(chgD) + '">(' + pct(chgD, 2) + ')</span>' : '')
          + '<br>成交额 <b>' + fmt(amounts[i], 2) + ' ' + amountUnit + '</b>';
        if (PCT.ma) s += '<br>' + MA_DEF.map(m => m.label + ' <b>' + (mas[m.n][i] != null ? fmt(mas[m.n][i]) : '—') + '</b>').join(' · ');
        onVals.forEach(d => { const v = vals[d.key].arr[i]; if (v != null) s += '<br>' + d.label + ' <b>' + fmt(v, 2) + '×</b>'; });
        return s;
      } },
    xAxis: [
      { type: 'category', data: dates, gridIndex: 0, axisLabel: { show: false }, axisTick: { show: false }, axisLine: { lineStyle: { color: axisLine } } },
      { type: 'category', data: dates, gridIndex: 1, axisLabel: { color: txtSub, fontSize: 10, formatter: v => v.slice(2, 7) }, axisTick: { show: false }, axisLine: { lineStyle: { color: axisLine } } },
    ],
    yAxis,
    dataZoom: [
      { type: 'inside', xAxisIndex: [0, 1], start: zoomStart, end: 100 },
      { type: 'slider', xAxisIndex: [0, 1], bottom: 4, height: 16, start: zoomStart, end: 100, borderColor: axisLine, fillerColor: 'rgba(43,95,138,.14)', handleStyle: { color: '#2b5f8a' }, textStyle: { color: txtSub, fontSize: 9 } },
    ],
    series: seriesArr,
  };
  chart.setOption(opt, true);
  S.pcChart = chart;

  // 估值带明细表（近5年 −1σ / 均值 μ / +1σ / 当前分位）
  const bandRows = VALS.map(d => {
    const b = S.bands && S.bands[d.field];
    const st = vals[d.key].stats;
    if (!b && !st) return '';
    const pctCls = b ? (b.percentile >= 70 ? 'up' : b.percentile <= 30 ? 'down' : '') : '';
    return '<tr><td class="lbl"><span style="display:inline-block;width:7px;height:7px;border-radius:2px;background:' + d.color + ';margin-right:6px"></span>' + d.label + '</td>'
      + '<td><b>' + (b ? fmt(b.cur, 2) + '×' : '—') + '</b></td>'
      + '<td class="' + pctCls + '"><b>' + (b ? b.percentile + '%' : '—') + '</b></td>'
      + '<td>' + (st ? fmt(st.lo, 2) + '×' : '—') + '</td>'
      + '<td class="mu"><b>' + (st ? fmt(st.mean, 2) + '×' : '—') + '</b></td>'
      + '<td>' + (st ? fmt(st.hi, 2) + '×' : '—') + '</td>'
      + '<td>' + (b ? fmt(b.p10, 1) + '× ~ ' + fmt(b.p90, 1) + '×' : '—') + '</td></tr>';
  }).filter(Boolean).join('');

  const splitEvs = (kline._splitEvents || []);
  const splitNote = splitEvs.length
    ? ' · <b>已自动识别并前复权修正 ' + splitEvs.length + ' 次拆/合股跳变</b>（' + splitEvs.map(e => (e.type === 'split' ? '1拆' : e.factor + '合1') + (e.type === 'split' ? e.factor : '')).join('、') + '）'
    : ' · 已核验复权连续性：最大单日变动 ' + fmt(maxStep * 100, 1) + '%（' + stepAt + (maxStep > 0.45 ? '，波动较大请留意公告' : '，无未复权拆合股断层') + '）';
  const bandTableHTML = bandRows ? '<div class="band-table-wrap"><table class="band-table"><thead><tr><th>估值口径</th><th>当前值</th><th>近5年分位</th><th>−1σ</th><th>均值 μ</th><th>+1σ</th><th>P10 ~ P90</th></tr></thead><tbody>' + bandRows + '</tbody></table></div>' : '';

  $('#pcFoot').innerHTML = bandTableHTML + '<div class="band-note">价格：' + (sym.mkt === 'US' ? '东财后复权归一化 / 新浪降级 + 拆合股检测' : '腾讯前复权（含拆股、合股与分红）+ 异常跳变校验')
    + splitNote + ' · 成交额单位：' + amountUnit
    + (rows.length ? '' : ' · 估值序列仍在抓取，稍后自动补齐') + '</div>';
}

/* ---------- 盈利预测修正图 ---------- */
function renderRevisions() {
  const kpiHost = $('#revKpis'), legHost = $('#revLegend'), chartHost = $('#revChart'),
        footHost = $('#revFoot'), evHost = $('#revEvents');
  if (!chartHost) return;
  if (S.revChart) { try { S.revChart.dispose(); } catch (e) {} S.revChart = null; }
  const d = S.revData;
  const sym = S.sym;
  if (!d || !d.ok) {
    if (kpiHost) kpiHost.innerHTML = '';
    if (legHost) legHost.innerHTML = '';
    chartHost.innerHTML = '<div class="chart-empty" style="height:220px">'
      + (S.revLoaded ? '该标的暂无足够的历史研报 EPS 预测或机构目标价序列' : '正在抓取盈利预测修正数据…') + '</div>';
    if (footHost) footHost.innerHTML = '';
    if (evHost) evHost.innerHTML = '';
    return;
  }

  const isTarget = d.metric === 'target';
  const metricName = isTarget ? '一致目标价' : ('FY' + (d.fy || '') + ' 一致预期 EPS');
  const unit = d.unit || (sym ? sym.cur : '');
  const isDark = document.documentElement.dataset.theme === 'dark';
  const gridLine = isDark ? '#262c33' : '#f0f2f5';
  const axisLine = isDark ? '#3a424b' : LINE;
  const txtSub = isDark ? '#9aa4ae' : INK3;

  // 1) 4 张核心修正 KPI 卡
  const bd = d.breadth || { up: 0, dn: 0, total: 0, net: null };
  const upPct = bd.total > 0 ? Math.round(bd.up / bd.total * 100) : 0;
  const dnPct = bd.total > 0 ? 100 - upPct : 0;
  const evs = d.events || [];
  const upEv = evs.filter(e => e.dir === 'up').length;
  const dnEv = evs.filter(e => e.dir === 'down').length;
  const lastEv = evs.length ? evs[evs.length - 1] : null;
  const pxNow = S.q && S.q.price;
  const targetUpside = (isTarget && d.epsNow > 0 && pxNow > 0) ? (d.epsNow / pxNow - 1) * 100 : null;

  const cards = [
    {
      l: '最新' + metricName,
      v: d.epsNow != null ? fmt(d.epsNow, isTarget ? 2 : 3) + ' ' + ESC(unit) : '—',
      s: targetUpside != null
        ? '较现价 <b class="' + cls(targetUpside) + '">' + pct(targetUpside, 1) + '</b>'
        : ('统计口径：' + (d.nReports || d.n || 0) + ' 篇研报/评级'),
      ac: 'var(--purple)',
    },
    {
      l: '近 ' + (d.windowDays || 120) + ' 天修正幅度',
      v: d.magnitude != null ? pct(d.magnitude, 1) : '—',
      valCls: d.magnitude != null ? cls(d.magnitude) : '',
      s: d.last ? '截至 ' + ESC(d.last) : '',
      ac: d.magnitude > 0 ? 'var(--up)' : (d.magnitude < 0 ? 'var(--down)' : 'var(--blue)'),
    },
    {
      l: '修正广度（上调 / 下调）',
      v: bd.total > 0 ? ('<span class="up">' + bd.up + '</span> / <span class="down">' + bd.dn + '</span> 家') : '—',
      s: bd.total > 0
        ? ('净广度 <b class="' + cls(bd.net) + '">' + pct(bd.net * 100, 0) + '</b>'
          + '<div class="rev-bbar"><div class="b-up" style="width:' + upPct + '%"></div><div class="b-dn" style="width:' + dnPct + '%"></div></div>')
        : '近 ' + (d.windowDays || 120) + ' 天无明显调整',
      ac: 'var(--blue)',
    },
    {
      l: '显著修正波次（≥3%）',
      v: evs.length ? ('<span class="up">↑' + upEv + '</span> · <span class="down">↓' + dnEv + '</span>') : '0 次',
      s: lastEv ? ('最近 ' + ESC(lastEv.date) + ' <b class="' + (lastEv.dir === 'up' ? 'up' : 'down') + '">' + pct(lastEv.mag, 1) + '</b>') : '一致预期保持平稳',
      ac: 'var(--gold)',
    },
  ];
  if (kpiHost) kpiHost.innerHTML = cards.map(cardHTML).join('');

  // 2) 组装图表序列（若主序列为空，回退到外资月度目标价序列）
  const rawSer = (d.series && d.series.length >= 2) ? d.series
    : ((d.frSeries && d.frSeries.length >= 2) ? d.frSeries : []);
  if (!rawSer.length) {
    chartHost.innerHTML = '<div class="chart-empty" style="height:220px">预测点数量不足，无法绘制修正曲线</div>';
    if (legHost) legHost.innerHTML = '';
    return;
  }

  // 构建统一日期轴：以预测点日期为骨架，若开启叠加股价则合并该时间段内的周频/关键股价点使股价线平滑
  const startDate = rawSer[0].date;
  const endDate = rawSer[rawSer.length - 1].date;
  const serMap = new Map(rawSer.map(p => [p.date, p.eps]));
  const evMap = new Map(evs.map(e => [e.date, e]));
  const dateSet = new Set(rawSer.map(p => p.date));

  const kline = (S.revShowPx && S.kline && S.kline.length) ? S.kline : [];
  const kMap = new Map(kline.map(r => [r.date, r.close]));
  if (kline.length) {
    // 每隔 ~5 个交易日抽一个股价点（保证股价曲线流畅又不至于过密）
    for (let i = 0; i < kline.length; i++) {
      const dt = kline[i].date;
      if (dt < startDate) continue;
      if (i % 5 === 0 || i === kline.length - 1 || serMap.has(dt) || evMap.has(dt)) dateSet.add(dt);
    }
  }
  const dates = Array.from(dateSet).sort();

  // 一致预期阶梯前向填充（connectNulls + 保留真实预测点）
  let lastEst = null;
  const estVals = dates.map(dt => {
    if (serMap.has(dt)) lastEst = serMap.get(dt);
    return lastEst != null ? +lastEst.toFixed(isTarget ? 2 : 3) : null;
  });

  // 股价按日期对齐（当日无交易则取最近前一个交易日）
  let pxVals = [];
  if (kline.length) {
    let ki = 0, lastP = null;
    pxVals = dates.map(dt => {
      while (ki < kline.length && kline[ki].date <= dt) { lastP = kline[ki].close; ki++; }
      return lastP != null ? +lastP.toFixed(2) : null;
    });
  }
  const hasPx = pxVals.some(v => v != null);

  // 标注显著修正事件（markPoint）
  const markPts = evs.map(e => {
    const idx = dates.indexOf(e.date);
    if (idx < 0 || estVals[idx] == null) return null;
    const isUp = e.dir === 'up';
    return {
      coord: [e.date, estVals[idx]],
      value: (isUp ? '▲' : '▼') + (e.mag > 0 ? '+' : '') + e.mag + '%',
      symbol: isUp ? 'triangle' : 'triangle',
      symbolRotate: isUp ? 0 : 180,
      symbolSize: 10,
      itemStyle: { color: isUp ? UP : '#1f8a5f' },
      label: {
        show: true, position: isUp ? 'top' : 'bottom', distance: 4,
        fontSize: 9.5, fontWeight: 700, color: isUp ? UP : '#1f8a5f',
        backgroundColor: isDark ? 'rgba(20,24,30,.82)' : 'rgba(255,255,255,.85)',
        padding: [1, 3], borderRadius: 2,
      },
    };
  }).filter(Boolean);

  if (legHost) {
    legHost.innerHTML =
      '<span><i style="background:#5b4a8a"></i>' + ESC(metricName) + '（左轴，' + ESC(unit) + '）</span>'
      + (hasPx ? '<span><i style="background:rgba(200,50,43,.55)"></i>前复权股价（右轴，' + ESC(sym.cur) + '）</span>' : '')
      + '<span><i style="background:' + UP + '"></i>上修波次 ≥3%</span>'
      + '<span><i style="background:#1f8a5f"></i>下修波次 ≤−3%</span>'
      + '<span style="color:var(--ink3)">' + ESC(dates[0]) + ' — ' + ESC(dates[dates.length - 1]) + '</span>';
  }

  chartHost.innerHTML = '';
  const chart = echarts.init(chartHost, null, { renderer: 'canvas' });
  const yAxes = [
    {
      type: 'value', name: metricName + ' (' + unit + ')', scale: true, position: 'left',
      axisLabel: { color: '#5b4a8a', fontSize: 10 },
      nameTextStyle: { color: '#5b4a8a', fontSize: 10 },
      splitLine: { lineStyle: { color: gridLine } },
    },
  ];
  if (hasPx) {
    yAxes.push({
      type: 'value', name: '股价 (' + sym.cur + ')', scale: true, position: 'right',
      axisLabel: { color: txtSub, fontSize: 10 },
      nameTextStyle: { color: txtSub, fontSize: 10 },
      splitLine: { show: false },
    });
  }

  const seriesArr = [
    {
      name: metricName, type: 'line', yAxisIndex: 0, data: estVals,
      smooth: 0.15, showSymbol: false, connectNulls: true,
      lineStyle: { color: '#5b4a8a', width: 2.3 },
      itemStyle: { color: '#5b4a8a' },
      areaStyle: {
        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
          { offset: 0, color: rgba('#5b4a8a', isDark ? 0.24 : 0.14) },
          { offset: 1, color: rgba('#5b4a8a', 0.0) },
        ]),
      },
      markPoint: markPts.length ? { data: markPts, silent: false } : undefined,
      z: 6,
    },
  ];
  if (hasPx) {
    seriesArr.push({
      name: '前复权股价', type: 'line', yAxisIndex: 1, data: pxVals,
      showSymbol: false, connectNulls: true,
      lineStyle: { color: rgba(UP, isDark ? 0.65 : 0.55), width: 1.5, type: 'solid' },
      itemStyle: { color: rgba(UP, 0.7) },
      z: 3,
    });
  }

  chart.setOption({
    backgroundColor: 'transparent',
    animation: false,
    grid: { left: 62, right: hasPx ? 58 : 24, top: 38, bottom: 44 },
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'cross' }, confine: true, textStyle: { fontSize: 11.5 },
      formatter: ps => {
        if (!ps || !ps.length) return '';
        const i = ps[0].dataIndex, dt = dates[i];
        let h = '<b>' + dt + '</b><br>' + ESC(metricName) + '：<b>' + (estVals[i] != null ? fmt(estVals[i], isTarget ? 2 : 3) + ' ' + ESC(unit) : '—') + '</b>';
        if (hasPx && pxVals[i] != null) h += '<br>前复权股价：<b>' + fmt(pxVals[i], 2) + ' ' + ESC(sym.cur) + '</b>';
        const ev = evMap.get(dt);
        if (ev) {
          h += '<div style="margin-top:5px;padding-top:4px;border-top:1px solid rgba(150,150,150,.3)">'
            + '<b class="' + (ev.dir === 'up' ? 'up' : 'down') + '">' + (ev.dir === 'up' ? '▲ 显著上修 ' : '▼ 显著下修 ') + pct(ev.mag, 1) + '</b>'
            + '（' + fmt(ev.before, isTarget ? 2 : 3) + ' → ' + fmt(ev.after, isTarget ? 2 : 3) + '）<br>'
            + '涉及 ' + (ev.orgs || 0) + ' 家机构（上调 ' + (ev.up || 0) + ' / 下调 ' + (ev.dn || 0) + '）</div>';
        }
        return h;
      },
    },
    xAxis: {
      type: 'category', data: dates,
      axisLabel: { color: txtSub, fontSize: 10, formatter: v => v.slice(2, 7) },
      axisLine: { lineStyle: { color: axisLine } },
    },
    yAxis: yAxes,
    dataZoom: [
      { type: 'inside', start: 0, end: 100 },
      { type: 'slider', bottom: 4, height: 15, start: 0, end: 100, borderColor: axisLine, fillerColor: 'rgba(91,74,138,.14)', handleStyle: { color: '#5b4a8a' }, textStyle: { color: txtSub, fontSize: 9 } },
    ],
    series: seriesArr,
  }, true);
  S.revChart = chart;

  if (footHost) {
    footHost.innerHTML = '来源：' + ESC(d.source || (sym.mkt === 'A' ? '东方财富研报中心（最近 8 家不同机构最新 EPS 预测均值）' : '机构评级目标价'))
      + ' · 区间 ' + ESC(d.first || dates[0]) + ' — ' + ESC(d.last || dates[dates.length - 1])
      + ' · 单波次推动一致预期变动 ≥3% 标注为显著修正事件。';
  }

  // 3) 最近修正事件或投行评级明细表
  if (evHost) {
    if (evs.length) {
      const rows = evs.slice(-10).reverse().map(e => {
        const topDet = (e.details || []).slice(0, 2).map(x => (x.org || '') + (x.eps != null ? ' ' + fmt(x.eps, isTarget ? 1 : 2) : '')).filter(Boolean).join('；');
        return '<tr><td>' + ESC(e.date) + '</td>'
          + '<td><span class="rev-pill ' + (e.dir === 'up' ? 'up' : 'down') + '">' + (e.dir === 'up' ? '▲ 上修' : '▼ 下修') + '</span></td>'
          + '<td class="num-r ' + (e.dir === 'up' ? 'up' : 'down') + '"><b>' + pct(e.mag, 1) + '</b></td>'
          + '<td class="num-r">' + fmt(e.before, isTarget ? 1 : 2) + ' → <b>' + fmt(e.after, isTarget ? 1 : 2) + '</b> ' + ESC(unit) + '</td>'
          + '<td>' + (e.orgs || 0) + ' 家（<span class="up">↑' + (e.up || 0) + '</span> / <span class="down">↓' + (e.dn || 0) + '</span>）</td>'
          + '<td style="color:var(--ink3);max-width:340px;overflow:hidden;text-overflow:ellipsis" title="' + ESC(topDet) + '">' + ESC(topDet || '—') + '</td></tr>';
      }).join('');
      evHost.innerHTML = '<h4>显著预期修正记录（最近 ' + Math.min(10, evs.length) + ' 次）</h4>'
        + '<div class="rev-ev-wrap"><table class="rev-tab"><thead><tr><th>日期</th><th>方向</th><th class="num-r">修正幅度</th><th class="num-r">一致预期变动</th><th>机构分布</th><th>代表机构预测</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    } else if (d.frActions && d.frActions.length) {
      const rows = d.frActions.slice(0, 10).map(a => {
        const ptStr = (a.ptOld > 0 ? fmt(a.ptOld, 1) + ' → ' : '') + (a.ptNow > 0 ? '<b>' + fmt(a.ptNow, 1) + '</b> ' + ESC(unit) : '—');
        const chg = (a.ptOld > 0 && a.ptNow > 0) ? (a.ptNow / a.ptOld - 1) * 100 : null;
        return '<tr><td>' + ESC(a.date || '') + '</td><td><b>' + ESC(a.firm || '') + '</b></td>'
          + '<td>' + ESC([a.action, a.rating].filter(Boolean).join(' · ') || '—') + '</td>'
          + '<td class="num-r">' + ptStr + '</td>'
          + '<td class="num-r ' + (chg != null ? cls(chg) : '') + '">' + (chg != null ? pct(chg, 1) : '—') + '</td></tr>';
      }).join('');
      evHost.innerHTML = '<h4>近期外资投行评级与目标价动态（最近 ' + Math.min(10, d.frActions.length) + ' 条）</h4>'
        + '<div class="rev-ev-wrap"><table class="rev-tab"><thead><tr><th>日期</th><th>机构</th><th>评级动作</th><th class="num-r">目标价</th><th class="num-r">调整幅度</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    } else {
      evHost.innerHTML = '';
    }
  }
}

/* ---------- Sankey ---------- */
function buildSankeyGraph(data) {
  const nodes = [], links = [], idx = {};
  const add = (name, cat) => { if (idx[name] === undefined) { idx[name] = nodes.length; nodes.push({ name, category: cat }); } return idx[name]; };
  const rev = add('总收入', 'revenue');
  data.revenue_sources.forEach(s => {
    const n = add(s.name, 'source');
    // 有子业务拆分时：子业务 → 分部 → 总收入（如 本土游戏/国际游戏/社交网络 → 增值服务 → 总收入）
    if (s.sub && s.sub.length) {
      s.sub.forEach(b => { const sn = add(b.name, 'source_sub'); links.push({ source: sn, target: n, value: b.value }); });
    }
    links.push({ source: n, target: rev, value: s.value });
  });
  const cogs = add('营业成本', 'cost');
  const gp = add('毛利', 'profit');
  links.push({ source: rev, target: cogs, value: data.cost_of_revenue });
  links.push({ source: rev, target: gp, value: data.gross_profit });
  // 毛利直接分流到各费用科目（不再聚合为单一「营业费用合计」节点），让流向更细分
  const opexTotal = data.operating_expenses.reduce((a, b) => a + b.value, 0);
  data.operating_expenses.forEach(e => {
    const n = add(e.name, 'expense');
    links.push({ source: gp, target: n, value: e.value });
  });

  // 经营结果：毛利分流到「营业利润 / 经营亏损」节点；亏损节点按技能规范用红色标注，展示真实亏损额
  const opLoss = !!data.op_loss;
  const oiAbs = Math.abs(data.operating_income);
  const oi = add(opLoss ? '经营亏损' : '营业利润', opLoss ? 'net_loss' : 'profit');
  links.push({ source: gp, target: oi, value: Math.max(0.001, oiAbs) });

  const netLoss = !!data.net_loss || data.net_income < 0;
  const ni = add(netLoss ? '净亏损' : '净利润', netLoss ? 'net_loss' : 'net_income');
  data.below_operating.forEach(b => {
    const n = add(b.name, b.type === 'income' ? 'income' : 'cost');
    links.push({ source: oi, target: n, value: b.value });
  });
  links.push({ source: oi, target: ni, value: Math.abs(data.net_income) });

  const ann = {};
  const setA = (n, v, m) => { ann[n] = { value: v, margin: m, unit: data.unit }; };
  setA('总收入', fmt(data.total_revenue, 1), '');
  setA('毛利', fmt(data.gross_profit, 1), data.gross_margin_pct + '% 毛利率');
  setA(opLoss ? '经营亏损' : '营业利润', fmt(oiAbs, 1), (opLoss ? '−' : '') + Math.abs(data.operating_margin_pct) + '% 营业利润率');
  setA(netLoss ? '净亏损' : '净利润', fmt(Math.abs(data.net_income), 1), (netLoss ? '−' : '') + Math.abs(data.net_margin_pct) + '% 净利率');
  setA('营业成本', fmt(data.cost_of_revenue, 1), '');
  setA('营业费用合计', fmt(opexTotal, 1), '');
  data.revenue_sources.forEach(s => {
    ann[s.name] = { value: fmt(s.value, 1), unit: data.unit };
    if (s.sub && s.sub.length) s.sub.forEach(b => { ann[b.name] = { value: fmt(b.value, 1), unit: data.unit }; });
  });
  data.operating_expenses.forEach(e => { ann[e.name] = { value: fmt(e.value, 1), unit: data.unit }; });
  data.below_operating.forEach(b => { ann[b.name] = { value: fmt(b.value, 1), unit: data.unit }; });
  return { nodes, links, ann };
}

function renderSankey(data) {
  const host = $('#sankey');
  host.innerHTML = '';
  if (!data) { host.innerHTML = '<div style="padding:40px;text-align:center;color:var(--ink3)">该市场 / 期间暂无可用财报数据</div>'; return; }
  const g = buildSankeyGraph(data);
  const width = Math.max(host.clientWidth || 900, 1060);
  const height = 720;
  const colors = {
    source: ['#2b5f8a', '#a9812f', '#5b4a8a', '#2f7d7a', '#c8322b', '#7a8b99', '#b5651d'],
    revenue: '#43A047', profit: '#66BB6A', cost: '#EF5350', expense: '#EF5350',
    segment_profit: '#66BB6A', net_income: '#2E7D32', net_loss: '#C62828', income: '#81C784', default: '#90A4AE',
  };
  let si = 0, ei = 0, ssi = 0;
  g.nodes.forEach(n => {
    if (n.category === 'source') n.si = si++;
    if (n.category === 'source_sub') n.ssi = ssi++;
    if (n.category === 'expense') n.ei = ei++;
  });
  const subPalette = ['#7ea6c4', '#c9b06a', '#9b8fc4', '#7fb8b4'];
  const color = n => {
    if (n.category === 'source') return colors.source[n.si % colors.source.length];
    if (n.category === 'source_sub') return subPalette[n.ssi % subPalette.length];
    if (n.category === 'expense') { const arr = ['#E53935', '#EF5350', '#F44336', '#E57373', '#EF9A9A', '#D32F2F']; return arr[n.ei % arr.length]; }
    return colors[n.category] || colors.default;
  };
  const svg = d3.select('#sankey').append('svg').attr('width', width).attr('height', height)
    .attr('viewBox', '0 0 ' + width + ' ' + height);
  const sankey = d3.sankey().nodeId(d => d.index).nodeWidth(18).nodePadding(26)
    .nodeAlign(d3.sankeyJustify).extent([[172, 34], [width - 196, height - 34]]);
  const graph = sankey({ nodes: g.nodes.map((d, i) => ({ ...d, index: i })), links: g.links.map(d => ({ ...d })) });
  const tip = document.getElementById('skTip') || (() => { const t = document.createElement('div'); t.id = 'skTip'; t.className = 'sk-tip'; document.body.appendChild(t); return t; })();

  const link = svg.append('g').selectAll('.sk-link').data(graph.links).join('path').attr('class', 'sk-link')
    .attr('d', d3.sankeyLinkHorizontal()).attr('stroke', d => color(d.source)).attr('stroke-width', d => Math.max(1, d.width));
  link.on('mouseover', function (e, d) { d3.select(this).attr('stroke-opacity', .62); tip.innerHTML = '<b>' + ESC(d.source.name) + '</b> → <b>' + ESC(d.target.name) + '</b><br>' + fmt(d.value, 2) + ' ' + data.unit; tip.style.opacity = 1; })
    .on('mousemove', e => { tip.style.left = (e.pageX + 12) + 'px'; tip.style.top = (e.pageY - 26) + 'px'; })
    .on('mouseout', function () { d3.select(this).attr('stroke-opacity', .28); tip.style.opacity = 0; });

  const node = svg.append('g').selectAll('.sk-node').data(graph.nodes).join('g').attr('class', 'sk-node')
    .attr('transform', d => 'translate(' + d.x0 + ',' + d.y0 + ')');
  node.append('rect').attr('height', d => Math.max(1, d.y1 - d.y0)).attr('width', sankey.nodeWidth())
    .attr('fill', d => color(d)).attr('rx', 3);
  node.each(function (d) {
    const grp = d3.select(this), a = g.ann[d.name] || {};
    const left = d.x0 < width / 2, lx = left ? -9 : sankey.nodeWidth() + 9, anchor = left ? 'end' : 'start';
    const h = Math.max(1, d.y1 - d.y0);
    if (h < 34) {
      // 小节点：名称+数值压成一行，避免三行文字互相遮挡
      grp.append('text').attr('class', 'nm').attr('x', lx).attr('y', h / 2)
        .attr('text-anchor', anchor).attr('dominant-baseline', 'middle')
        .text(d.name + (a.value ? ' ' + a.value + (a.unit || '') : ''));
    } else {
      grp.append('text').attr('class', 'nm').attr('x', lx).attr('y', h / 2 - (a.value ? 9 : 0))
        .attr('text-anchor', anchor).attr('dominant-baseline', 'middle').text(d.name);
      if (a.value) grp.append('text').attr('class', 'vl').attr('x', lx).attr('y', h / 2 + 9)
        .attr('text-anchor', anchor).attr('dominant-baseline', 'middle').text(a.value + (a.unit || ''));
      if (a.margin) grp.append('text').attr('class', 'mg').attr('x', lx).attr('y', h / 2 + 23)
        .attr('text-anchor', anchor).attr('dominant-baseline', 'middle').text(a.margin);
    }
  });
  node.on('mouseover', function (e, d) { const a = g.ann[d.name] || {}; tip.innerHTML = '<b>' + ESC(d.name) + '</b>' + (a.value ? '<br>' + a.value + ' ' + (a.unit || '') : '') + (a.margin ? '<br>' + a.margin : ''); tip.style.opacity = 1; })
    .on('mousemove', e => { tip.style.left = (e.pageX + 12) + 'px'; tip.style.top = (e.pageY - 26) + 'px'; })
    .on('mouseout', () => { tip.style.opacity = 0; });

  const sm = data.segMeta;
  let segNote = '';
  if (sm) {
    const subNote = (sm.subs && sm.subs.length) ? '；细分：' + sm.subs.join('、') : '';
    const src = sm.source || '财报分部';
    segNote = sm.mode === 'ratio'
      ? ' · 业务拆分：' + src + '（' + sm.period + '），' + sm.names.join(' / ') + subNote + '，按分部占比 × 当期营收还原'
      : ' · 业务拆分：' + src + '（' + sm.period + '）：' + sm.names.join(' / ') + subNote;
  }
  var _pType = S.revTab === 'q' ? '单季/累计口径以报告期标题为准（注意区分单季Q与年初至今YTD）' : '年度口径'; $('#sankeyFoot').innerHTML = '数据：东方财富 F10 利润表（' + _pType + '）' + segNote + ' · 单位 ' + data.unit + '（财报原币） · 左侧按业务分部 / 收入科目拆分流入总收入，分项经归一化以对齐总收入，四舍五入存在误差。';
}

// 「最近业绩」tab 标签：港股披露季报时显示「最近季报」，否则「最近中报」；A/美股固定「最近季报」
function qTabLabel() {
  if (S.sym && S.sym.mkt === 'HK') return S.hkQuarter ? '最近季报' : '最近中报';
  return '最近季报';
}

function renderRevTabs() {
  const inc = S.income || {};
  const tabs = [];
  if (inc.q) tabs.push({ k: 'q', label: qTabLabel() });
  if (inc.a) tabs.push({ k: 'a', label: '年报' });
  if (!tabs.length) {
    $('#revTabs').innerHTML = '';
    renderSankey(null);
    return;
  }
  if (!S.revTab || !tabs.some(t => t.k === S.revTab)) S.revTab = tabs[0].k;
  $('#revTabs').innerHTML = tabs.map(t => '<button data-k="' + t.k + '" class="' + (t.k === S.revTab ? 'on' : '') + '">' + t.label + '</button>').join('');
  $$('#revTabs button').forEach(b => b.onclick = () => {
    S.revTab = b.dataset.k;
    $$('#revTabs button').forEach(x => x.classList.toggle('on', x === b));
    renderSankey(S.income[S.revTab]);
  });
  renderSankey(inc[S.revTab]);
}

/* ---------- 基本面补充 ---------- */

// TV 代码 → 可用于 Live.peerStats 的 sym（复用估值带终端口径）
function symFromTv(tv) {
  const [ex, c] = String(tv || '').split(':');
  if (!c) return null;
  if (ex === 'HKEX') return Live.parse(c.padStart(4, '0'));
  if (ex === 'SSE') return Live.parse(c + '.SH');
  if (ex === 'SZSE') return Live.parse(c + '.SZ');
  return Live.parse(c);
}
// 同业 NTM 倍数：优先用 peerStats 算出的历史口径当前值，未就绪时用静态字段近似
function peerPe(p, st) {
  if (st && st.ntmPe != null) return st.ntmPe;
  return (p.fyEps > 0 && p.close > 0) ? p.close / p.fyEps : null;
}
function peerPs(p, st) {
  if (st && st.ntmPs != null) return st.ntmPs;
  const shares = (p.mcap > 0 && p.close > 0) ? p.mcap / p.close : null;
  return (p.fyRev > 0 && shares > 0) ? p.mcap / p.fyRev : null;
}
function peerPb(p, st) {
  if (st && st.ntmPb != null) return st.ntmPb;
  return (p.bvps > 0 && p.close > 0) ? p.close / p.bvps : null;
}
// 净现金统一换算为人民币（亿美元/港元 → 亿人民币）：net_debt 为负表示净现金
function peerNetCashCny(p, rates) {
  if (p.netDebt == null || !rates) return null;
  const netCash = -p.netDebt;  // 净现金 = -净债务
  const from = p.ccy || 'USD';
  const rf = rates[from], rt = rates.CNY;
  if (!rf || !rt) return null;
  return netCash / rf * rt;   // 统一为人民币（元），展示时再化为亿
}
// 单只同业分位算完后回填该行（倍数也用历史口径当前值刷新）
function updatePeerRow(p, st) {
  const row = document.querySelector('#extraGrid tr[data-tv="' + (window.CSS && CSS.escape ? CSS.escape(p.tv) : p.tv) + '"]');
  if (!row) return;
  const pctCls = v => v == null ? '' : (v <= 30 ? 'down' : v >= 70 ? 'up' : '');
  const set = (col, val, cls) => {
    const c = row.querySelector('[data-col="' + col + '"]');
    if (!c) return;
    c.textContent = val;
    if (cls !== undefined) c.className = cls;
  };
  if (st) {
    const pe = peerPe(p, st), ps = peerPs(p, st), pb = peerPb(p, st);
    set('pe', pe ? fmt(pe, 1) + '×' : '—');
    set('pepct', st.pctPe != null ? st.pctPe + '%' : '—', pctCls(st.pctPe));
    set('ps', ps ? fmt(ps, 1) + '×' : '—');
    set('pspct', st.pctPs != null ? st.pctPs + '%' : '—', pctCls(st.pctPs));
    set('pb', pb ? fmt(pb, 1) + '×' : '—');
    set('pbpct', st.pctPb != null ? st.pctPb + '%' : '—', pctCls(st.pctPb));
  } else {
    ['pepct', 'pspct', 'pbpct'].forEach(c => set(c, '—'));
  }
}

// 异步逐只补同业历史分位（PE/PS/PB），6 并发
function fillPeerStats() {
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
    const fund = { mcap: x.mcap, close: x.close, epsT: x.epsT, revT: x.revT, fyEps: x.fyEps, fyRev: x.fyRev, bvps: x.bvps };
    try {
      const isSelf = S.sym && sym && (sym.code === S.sym.code && sym.mkt === S.sym.mkt);
      const st = isSelf && S.bands ? {
        ntmPe: S.bands.ntmPe && S.bands.ntmPe.cur, pctPe: S.bands.ntmPe && S.bands.ntmPe.percentile,
        ntmPs: S.bands.ntmPs && S.bands.ntmPs.cur, pctPs: S.bands.ntmPs && S.bands.ntmPs.percentile,
        ntmPb: S.bands.pb && S.bands.pb.cur, pctPb: S.bands.pb && S.bands.pb.percentile
      } : await Live.peerStats(sym, q, fund);
      if (token !== (S.sym && S.sym.code)) return;
      S.peerStats[x.tv] = st;
      updatePeerRow(x, st);
    } catch (e) {
      if (token !== (S.sym && S.sym.code)) return;
      updatePeerRow(x, null);
    }
  });
  let i = 0;
  const worker = async () => { while (i < jobs.length) { const k = i++; await jobs[k](); } };
  Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
}

function renderExtra() {
  const { sym, q, fund, series, profile, peers } = S;
  const f = fund || {};
  const yf = f.yf || null;
  const last = series && series.rows && series.rows.length ? series.rows[series.rows.length - 1] : {};
  const epsT = N(f.epsT) ? f.epsT : last.eps;
  const roe = N(f.roe) !== null ? f.roe : (yf && N(yf.roe) != null ? yf.roe * 100 : null);
  const dy = N(f.dy) !== null ? f.dy : null;
  const gm = yf && N(yf.grossMargin) != null ? yf.grossMargin * 100 : null;
  const om = yf && N(yf.operatingMargin) != null ? yf.operatingMargin * 100 : null;
  const evEbitda = yf && N(yf.evToEbitda) > 0 ? yf.evToEbitda : null;
  const fcf = yf && N(yf.freeCashflow) != null ? yf.freeCashflow : null;
  const yfFinCur = (yf && yf.currency) || sym.cur;

  // Box 1: 关键指标与盈利质量
  const kvItems = [
    ['ROE', roe !== null ? fmt(roe, 1) + '%' : '—'],
    ['股息率', dy !== null ? fmt(dy, 2) + '%' : '—'],
    ['毛利率', gm !== null ? fmt(gm, 1) + '%' : '—'],
    ['营业利润率', om !== null ? fmt(om, 1) + '%' : '—'],
    ['EV / EBITDA', evEbitda !== null ? fmt(evEbitda, 1) + '×' : '—'],
    ['自由现金流 (FCF)', fcf !== null ? (fcf < 0 ? '−' : '') + fmtBig(Math.abs(fcf)) + ' ' + yfFinCur : '—'],
    ['EPS (TTM)', epsT ? fmt(epsT) + ' ' + sym.cur : '—'],
    ['营收 (TTM)', f.revT ? fmtBig(f.revT) + ' ' + sym.cur : '—'],
  ];
  const kv = kvItems.map(x => '<div class="cell"><div class="l">' + ESC(x[0]) + '</div><div class="v">' + x[1] + '</div></div>').join('');

  // Box 2: 分析师一致预期（Yahoo Finance 优先，未收录回退 TradingView）
  const recMap = { strong_buy: ['强烈买入', 'rec-sb'], buy: ['买入', 'rec-b'], hold: ['持有', 'rec-h'], underperform: ['跑输大盘', 'rec-s'], sell: ['卖出', 'rec-s'] };
  let consensusHTML = '';
  if (yf) {
    const recInfo = recMap[yf.recKey] || [yf.recKey || '—', 'rec-h'];
    const curPx = (q && q.price) || yf.price || null;
    const tLow = N(yf.targetLow), tMean = N(yf.targetMean), tHigh = N(yf.targetHigh);
    const upside = (curPx > 0 && tMean > 0) ? (tMean / curPx - 1) * 100 : null;
    let targetBar = '';
    if (tLow > 0 && tHigh > tLow && tMean > 0) {
      const span = tHigh - tLow;
      const clamp = x => Math.max(0, Math.min(100, x));
      const meanPos = clamp((tMean - tLow) / span * 100);
      const curPos = curPx > 0 ? clamp((curPx - tLow) / span * 100) : null;
      targetBar = '<div class="tp-box">'
        + '<div class="tp-head"><span>一致目标价 <b>' + CUR[sym.mkt].sym + ' ' + fmt(tMean, 2) + '</b>'
        + (upside != null ? ' <em class="' + cls(upside) + '">(' + pct(upside, 1) + ')</em>' : '') + '</span>'
        + '<span class="tp-n">' + (yf.nAnalysts ? yf.nAnalysts + ' 位分析师' : '') + '</span></div>'
        + '<div class="tp-track">'
        + '<div class="tp-fill" style="left:0;width:' + meanPos.toFixed(1) + '%"></div>'
        + '<div class="tp-pin tp-mean" style="left:' + meanPos.toFixed(1) + '%" title="一致目标价 ' + fmt(tMean, 2) + '"></div>'
        + (curPos != null ? '<div class="tp-pin tp-cur" style="left:' + curPos.toFixed(1) + '%" title="当前价 ' + fmt(curPx, 2) + '"></div>' : '')
        + '</div>'
        + '<div class="tp-labels"><span>最低 ' + fmt(tLow, 2) + '</span><span>现价 ' + (curPx ? fmt(curPx, 2) : '—') + '</span><span>最高 ' + fmt(tHigh, 2) + '</span></div>'
        + '</div>';
    }
    const estRows = [];
    const pushEst = (lbl, o) => {
      if (!o || (o.epsAvg == null && o.revAvg == null)) return;
      estRows.push('<tr><td>' + ESC(lbl) + (o.endDate ? ' <span class="muted">(' + ESC(o.endDate.slice(0, 7)) + ')</span>' : '') + '</td>'
        + '<td>' + (o.epsAvg != null ? fmt(o.epsAvg, 2) : '—') + '</td>'
        + '<td class="' + (o.epsGrowth != null ? cls(o.epsGrowth) : '') + '">' + (o.epsGrowth != null ? pct(o.epsGrowth * 100, 1) : '—') + '</td>'
        + '<td>' + (o.revAvg != null ? fmtBig(o.revAvg) : '—') + '</td>'
        + '<td class="' + (o.revGrowth != null ? cls(o.revGrowth) : '') + '">' + (o.revGrowth != null ? pct(o.revGrowth * 100, 1) : '—') + '</td></tr>');
    };
    pushEst('本季 0Q', yf.q0);
    pushEst('下季 +1Q', yf.q1);
    pushEst('本财年 0Y', yf.y0);
    pushEst('下财年 +1Y', yf.y1);

    consensusHTML = '<div class="yf-head">'
      + '<span class="yf-badge">Yahoo Finance</span>'
      + '<span class="rec-pill ' + recInfo[1] + '">' + recInfo[0] + (yf.recMean ? ' · ' + fmt(yf.recMean, 2) : '') + '</span>'
      + (yf.generated_at ? '<span class="yf-ts">更新 ' + ESC(yf.generated_at) + '</span>' : '')
      + '</div>'
      + targetBar
      + (estRows.length ? '<table class="peer-tab" style="margin-top:8px"><thead><tr><th>预测期 (' + ESC(yfFinCur) + ')</th><th>EPS预期</th><th>同比</th><th>营收预期</th><th>同比</th></tr></thead><tbody>' + estRows.join('') + '</tbody></table>' : '')
      + '<p style="margin-top:9px;font-size:11px;color:var(--ink3)">目标价为报价币种（' + sym.cur + '）；预测表 EPS / 营收为财报币种（' + ESC(yfFinCur) + '），NTM 估值分位已自动按实时汇率对齐。</p>';
  } else {
    consensusHTML = '<div class="yf-head"><span class="yf-badge tv">TradingView 降级</span><span class="yf-ts">Yahoo Finance 核心池暂未收录该标的</span></div>'
      + '<div class="kv" style="margin-top:8px">'
      + '<div class="cell"><div class="l">下一财年 EPS 一致预期</div><div class="v">' + (f.fyEps ? fmt(f.fyEps) + ' ' + sym.cur : '—') + '</div></div>'
      + '<div class="cell"><div class="l">下一财年营收一致预期</div><div class="v">' + (f.fyRev ? fmtBig(f.fyRev) + ' ' + sym.cur : '—') + '</div></div>'
      + '<div class="cell"><div class="l">本季 EPS 预期</div><div class="v">' + (f.fq ? fmt(f.fq) + ' ' + sym.cur : '—') + '</div></div>'
      + '<div class="cell"><div class="l">下季 EPS 预期</div><div class="v">' + (f.nfq ? fmt(f.nfq) + ' ' + sym.cur : '—') + '</div></div>'
      + '</div>'
      + '<p style="margin-top:10px;font-size:11px;color:var(--ink3)">当前使用 TradingView 分析师共识兜底；核心港美A股（51只龙头）每日通过 Yahoo Finance 自动刷新一致预期与目标价。</p>';
  }

  // 多空要点速览（基于数据生成）
  const bpe = S.bands.ntmPe, pb = S.bands.pb;
  const bull = [], bear = [];
  if (bpe) {
    if (bpe.percentile <= 35) bull.push('NTM PE ' + fmt(bpe.cur, 1) + '×，处近 5 年 ' + bpe.percentile + '% 分位，估值具备安全边际。');
    else if (bpe.percentile >= 70) bear.push('NTM PE ' + fmt(bpe.cur, 1) + '×，处近 5 年 ' + bpe.percentile + '% 分位，估值偏高。');
    else bull.push('NTM PE ' + fmt(bpe.cur, 1) + '×，处近 5 年中位区间（' + bpe.percentile + '% 分位），估值中性。');
  }
  if (yf && yf.targetMean > 0 && q && q.price > 0) {
    const up = (yf.targetMean / q.price - 1) * 100;
    if (up >= 15) bull.push('Yahoo Finance ' + (yf.nAnalysts || '') + ' 位分析师一致目标价 ' + fmt(yf.targetMean, 2) + ' ' + sym.cur + '，隐含空间 ' + pct(up, 1) + '。');
    else if (up <= -5) bear.push('现价已高于一致目标价（' + fmt(yf.targetMean, 2) + ' ' + sym.cur + '，空间 ' + pct(up, 1) + '）。');
  }
  const growth = (f.fyEps > 0 && f.epsT > 0) ? (f.fyEps / f.epsT - 1) * 100 : null;
  if (growth !== null) {
    if (growth > 12) bull.push('一致预期下一财年 EPS 同比 +' + fmt(growth, 0) + '%，盈利成长提供支撑。');
    else if (growth < -5) bear.push('一致预期下一财年 EPS 同比 ' + fmt(growth, 0) + '%，盈利面临承压。');
  }
  if (roe !== null) {
    (roe >= 15 ? bull : roe < 8 ? bear : bull).push('ROE ' + fmt(roe, 1) + '%，' + (roe >= 15 ? '资本回报较强。' : roe < 8 ? '资本回报偏弱。' : '资本回报中等。'));
  }
  if (fcf !== null && fcf < 0) bear.push('近 12 个月自由现金流为负（−' + fmtBig(Math.abs(fcf)) + ' ' + yfFinCur + '），需关注资本开支强度。');
  if (dy !== null && dy >= 3) bull.push('股息率 ' + fmt(dy, 2) + '%，提供现金分红安全垫。');
  if (pb && pb.percentile >= 75) bear.push('PB ' + fmt(pb.cur, 1) + '× 位于 ' + pb.percentile + '% 分位，净资产口径偏贵。');
  const chg5 = (series && series.rows.length > 250) ? (() => {
    const r = series.rows, a = r[0], b = r[r.length - 1];
    return (a.close > 0) ? (b.close / a.close - 1) * 100 : null;
  })() : null;
  if (chg5 !== null) (chg5 > 20 ? bull : chg5 < -20 ? bear : bull).push('近 5 年复权股价累计 ' + pct(chg5, 0) + '。');
  if (!bull.length) bull.push('估值与盈利数据有限，建议结合财报流向与同业对比进一步判断。');
  if (!bear.length) bear.push('需关注估值分位抬升、盈利不及预期与行业景气回落风险。');

  // 同业对比表（跨 2 列全宽展示）
  let peerHTML = '<div style="color:var(--ink3);font-size:12px">暂无同业数据</div>';
  if (peers && peers.list && peers.list.length) {
    const rates = S.fxRates;
    const pctCls = v => v == null ? '' : (v <= 30 ? 'down' : v >= 70 ? 'up' : '');
    const rows = peers.list.slice(0, 12).map(p => {
      const self = p.isSelf || p.name === (profile && profile.name) || p.name === (S.q && S.q.name);
      const st = S.peerStats && S.peerStats[p.tv];
      const pe = peerPe(p, st), ps = peerPs(p, st), pbVal = peerPb(p, st);
      const floatRatio = (p.floatShares > 0 && p.totalShares > 0) ? p.floatShares / p.totalShares * 100 : null;
      const nc = peerNetCashCny(p, rates);
      const ncStr = nc == null ? '—' : (fmtBig(Math.abs(nc)) + (nc < 0 ? '（净负债）' : ''));
      return '<tr data-tv="' + ESC(p.tv) + '" class="' + (self ? 'self' : '') + '">'
        + '<td title="' + ESC(p.name) + '">' + ESC(p.name.slice(0, 26)) + '</td>'
        + '<td>' + fmt(p.close, 2) + '</td>'
        + '<td>' + fmtBig(p.mcap) + '</td>'
        + '<td data-col="pe">' + (pe ? fmt(pe, 1) + '×' : '—') + '</td>'
        + '<td data-col="pepct" class="' + pctCls(st && st.pctPe) + '">' + (st && st.pctPe != null ? st.pctPe + '%' : '…') + '</td>'
        + '<td data-col="ps">' + (ps ? fmt(ps, 1) + '×' : '—') + '</td>'
        + '<td data-col="pspct" class="' + pctCls(st && st.pctPs) + '">' + (st && st.pctPs != null ? st.pctPs + '%' : '…') + '</td>'
        + '<td data-col="pb">' + (pbVal ? fmt(pbVal, 1) + '×' : '—') + '</td>'
        + '<td data-col="pbpct" class="' + pctCls(st && st.pctPb) + '">' + (st && st.pctPb != null ? st.pctPb + '%' : '…') + '</td>'
        + '<td>' + (floatRatio != null ? fmt(floatRatio, 0) + '%' : '—') + '</td>'
        + '<td>' + ncStr + '</td>'
        + '</tr>';
    }).join('');
    peerHTML = '<div class="peer-scroll"><table class="peer-tab peer-wide"><thead><tr>'
      + '<th>公司</th><th>股价</th><th>市值</th>'
      + '<th>PE<br>(NTM)</th><th>PE<br>分位</th>'
      + '<th>PS<br>(NTM)</th><th>PS<br>分位</th>'
      + '<th>PB<br>(NTM)</th><th>PB<br>分位</th>'
      + '<th>流通股<br>比例</th><th>净现金<br>(亿元)</th>'
      + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  const html = [
    '<div class="ebox" style="--ac:var(--blue)"><h3>关键指标与盈利质量</h3><div class="kv">' + kv + '</div>' +
      '<p style="margin-top:11px;font-size:11px;color:var(--ink3)">毛利率 / 营业利润率 / EV/EBITDA / FCF 优先取自 Yahoo Finance；标「—」表示公开数据缺失。</p></div>',

    '<div class="ebox" style="--ac:var(--purple)"><h3>分析师一致预期</h3>' + consensusHTML + '</div>',

    '<div class="ebox span2" style="--ac:var(--gold)"><h3>同业对比 · ' + ESC((fund && fund.sector) || MKTNAME[sym.mkt]) + '</h3>' + peerHTML +
      '<p style="margin-top:11px;font-size:11px;color:var(--ink3)">同市场同行业市值靠前公司。PE/PS/PB 为 NTM 前瞻口径，分位为近 5 年历史位置（红=高位≥70%，绿=低位≤30%，异步补齐）；净现金=现金−债务，按最新汇率统一折算为人民币亿元，负值为净负债。</p></div>',

    '<div class="ebox span2" style="--ac:var(--down)"><h3>数据驱动 · 多空要点速览</h3>'
      + '<div class="bullbear">'
      + '<div class="bb bull"><h4>▲ 正向支撑</h4><ul>' + bull.map(x => '<li>' + ESC(x) + '</li>').join('') + '</ul></div>'
      + '<div class="bb bear"><h4>▼ 关注风险</h4><ul>' + bear.map(x => '<li>' + ESC(x) + '</li>').join('') + '</ul></div>'
      + '</div></div>',
  ];
  $('#extraGrid').innerHTML = html.join('');
}

// embed.js 抓到分部文档后的回调（分业务成长图分属独立 section，此处仅记录 doc 供桑基图复用）
window.onSegDoc = function (doc) {
  S.segDoc = doc;
};

/* ---------- 三大财务报表：多期横向对比 + 衍生财务比率 ---------- */
let STMT_HIDE_EMPTY = true;

const STMT_TPL = {
  inc: {
    title: '利润表', unitNote: '金额单位：亿元（原币）',
    items: [
      { k: 'rev',     name: '营业收入',        a: ['OPERATE_INCOME','TOTAL_OPERATE_INCOME'], hk: ['营业额','营运收入','营业收入','主营收入','经营收入总额','收入总额','总收入','经营收入'], us: ['营业收入','主营收入','Revenue','总收入'], key: true },
      { k: 'cogs',    name: '营业成本',        a: ['OPERATE_COST'], hk: ['销售成本','营业成本','主营成本'], us: ['营业成本','主营成本','销售成本'] },
      { k: 'gross',   name: '毛利',            a: null, hk: ['毛利'], us: ['毛利'], key: true },
      { k: 'taxadd',  name: '税金及附加',      a: ['OPERATE_TAX_ADD'], hk: [], us: [] },
      { k: 'sell',    name: '销售费用',        a: ['SALE_EXPENSE'], hk: ['销售及分销费用'], us: ['营销费用','销售费用'] },
      { k: 'admin',   name: '管理费用',        a: ['MANAGE_EXPENSE'], hk: ['行政开支','管理费用'], us: ['一般及行政费用','管理费用','行政开支','营业费用'] },
      { k: 'rd',      name: '研发费用',        a: ['RESEARCH_EXPENSE'], hk: ['研发费用','研究及开发费用'], us: ['研发费用'] },
      { k: 'fin',     name: '财务费用',        a: ['FINANCE_EXPENSE'], hk: ['融资成本'], us: ['财务费用','利息支出'] },
      { k: 'op',      name: '营业利润',        a: ['OPERATE_PROFIT'], hk: ['经营溢利','营业利润'], us: ['营业利润','经营利润'], key: true },
      { k: 'pretax',  name: '税前利润',        a: ['TOTAL_PROFIT'], hk: ['除税前溢利','持续经营税前利润'], us: ['税前利润','除税前利润','持续经营税前利润'] },
      { k: 'tax',     name: '所得税',          a: ['INCOME_TAX'], hk: ['税项','所得税'], us: ['所得税','税项'] },
      { k: 'net',     name: '净利润',          a: ['NETPROFIT'], hk: ['除税后溢利','净利润'], us: ['净利润'], key: true },
      { k: 'parent',  name: '归母净利润',      a: ['PARENT_NETPROFIT'], hk: ['股东应占溢利','本公司拥有人应占溢利'], us: ['归属于普通股股东净利润'], key: true },
      { k: 'eps',     name: '基本每股收益',    a: ['BASIC_EPS'], hk: ['每股基本盈利'], us: ['每股基本盈利','基本每股收益','基本每股收益-普通股'], ratio: true },
      // 衍生盈利能力比率
      { k: '_sec_m',  name: '盈利能力与费用率', section: true },
      { k: 'gm',      name: '毛利率',          pct: true, derived: true },
      { k: 'om',      name: '营业利润率',      pct: true, derived: true },
      { k: 'nm',      name: '归母净利率',      pct: true, derived: true },
      { k: 'rd_r',    name: '研发费用率',      pct: true, derived: true },
      { k: 'sell_r',  name: '销售费用率',      pct: true, derived: true },
      { k: 'admin_r', name: '管理费用率',      pct: true, derived: true },
    ],
  },
  bal: {
    title: '资产负债表', unitNote: '金额单位：亿元（原币）；时点数据',
    items: [
      { k: 'cash',    name: '货币资金',        a: ['MONETARYFUNDS'], hk: ['现金及等价物'], us: ['现金及现金等价物'], key: true },
      { k: 'ar',      name: '应收账款',        a: ['ACCOUNTS_RECE'], hk: ['应收帐款','应收账款'], us: ['应收账款'] },
      { k: 'inv',     name: '存货',            a: ['INVENTORY'], hk: ['存货'], us: ['存货'] },
      { k: 'ca',      name: '流动资产合计',    a: ['TOTAL_CURRENT_ASSETS'], hk: ['流动资产合计'], us: ['流动资产合计'], grp: true },
      { k: 'ppe',     name: '固定资产',        a: ['FIXED_ASSET'], hk: ['物业厂房及设备','物业、厂房及设备','固定资产'], us: ['物业、厂房及设备','固定资产'] },
      { k: 'intang',  name: '无形资产',        a: ['INTANGIBLE_ASSET'], hk: ['无形资产'], us: ['无形资产'] },
      { k: 'goodwill',name: '商誉',            a: ['GOODWILL'], hk: ['商誉'], us: ['商誉'] },
      { k: 'ta',      name: '总资产',          a: ['TOTAL_ASSETS'], hk: ['总资产'], us: ['总资产'], grp: true },
      { k: 'stloan',  name: '短期借款',        a: ['SHORT_LOAN'], hk: ['短期贷款','短期债务'], us: ['短期债务','短期借款'] },
      { k: 'ap',      name: '应付账款',        a: ['ACCOUNTS_PAYABLE'], hk: ['应付帐款','应付账款'], us: ['应付账款'] },
      { k: 'cl',      name: '流动负债合计',    a: ['TOTAL_CURRENT_LIAB'], hk: ['流动负债合计'], us: ['流动负债合计'], grp: true },
      { k: 'ltloan',  name: '长期借款',        a: ['LONG_LOAN'], hk: ['长期贷款','长期负债'], us: ['长期负债','长期借款'] },
      { k: 'tl',      name: '总负债',          a: ['TOTAL_LIABILITIES'], hk: ['总负债','负债合计'], us: ['总负债'], grp: true },
      { k: 'eq',      name: '股东权益合计',    a: ['TOTAL_EQUITY'], hk: ['总权益','股东权益','股东权益合计'], us: ['股东权益合计'], grp: true },
      // 衍生财务健康度指标
      { k: '_sec_h',  name: '偿债能力与杠杆',  section: true },
      { k: 'lev',     name: '资产负债率',      pct: true, derived: true },
      { k: 'cr',      name: '流动比率（倍）',  ratio: true, derived: true },
      { k: 'netcash', name: '净现金（货币−有息借款）', derived: true },
    ],
  },
  cf: {
    title: '现金流量表', unitNote: '金额单位：亿元（原币）',
    items: [
      { k: 'cfo',     name: '经营活动现金流净额', a: ['NETCASH_OPERATE'], hk: ['经营业务现金净额','经营产生现金'], us: ['经营活动产生的现金流量净额'], grp: true },
      { k: 'capex',   name: '购建固定资产等支出', a: ['CONSTRUCT_LONG_ASSET'], hk: ['购建固定资产','购建无形资产及其他资产'], us: ['购买固定资产','购建固定资产'] },
      { k: 'cfi',     name: '投资活动现金流净额', a: ['NETCASH_INVEST'], hk: ['投资业务现金净额'], us: ['投资活动产生的现金流量净额'], grp: true },
      { k: 'fin',     name: '筹资活动现金流净额', a: ['NETCASH_FINANCE'], hk: ['融资业务现金净额'], us: ['筹资活动产生的现金流量净额'], grp: true },
      { k: 'dep',     name: '折旧与摊销',        a: ['FA_IR_DEPR','IR_DEPR'], hk: ['加:折旧及摊销','折旧及摊销'], us: ['折旧及摊销'] },
      { k: 'cash_end',name: '期末现金及等价物',  a: ['END_CASH_BALANCE'], hk: ['期末现金'], us: ['现金及现金等价物期末余额'] },
      // 衍生现金流质量
      { k: '_sec_c',  name: '自由现金流与含金量', section: true },
      { k: 'fcf',     name: '自由现金流 (FCF)', derived: true, key: true },
      { k: 'ocf_ni',  name: '净现比（经营现金流/净利）', ratio: true, derived: true },
      { k: 'fcf_ni',  name: 'FCF 转化率（FCF/归母净利）', pct: true, derived: true },
    ],
  },
};

async function fetchStatementSet(sym, kind) {
  const raw = await fetchStmtRows(sym);
  const pick = type => stmtRowsOf(raw[type], sym, type, kind);
  const inc = normalizeStatement(pick('inc'), sym, 'inc', kind);
  const bal = normalizeStatement(pick('bal'), sym, 'bal', kind);
  const cf  = normalizeStatement(pick('cf'),  sym, 'cf',  kind, inc);
  return { inc, bal, cf };
}

function normalizeStatement(rows, sym, type, kind, incData) {
  const nz = v => { const x = Number(v); return (v !== null && v !== '' && isFinite(x)) ? x : null; };
  const tpl = STMT_TPL[type];
  const byDate = {};
  const metaByDate = {};
  if (sym.mkt === 'A') {
    rows.forEach(r => {
      const d = (r.REPORT_DATE || '').slice(0, 10);
      if (d && !byDate[d]) { byDate[d] = r; metaByDate[d] = r.REPORT_DATE_NAME || r.REPORT_TYPE || ''; }
    });
  } else {
    rows.forEach(r => {
      const d = (r.REPORT_DATE || '').slice(0, 10), nm = r.STD_ITEM_NAME || r.ITEM_NAME, v = nz(r.AMOUNT);
      if (!d || !nm || v === null) return;
      (byDate[d] = byDate[d] || {})[nm] = v;
      if (!metaByDate[d]) metaByDate[d] = r.REPORT_TYPE || '';
    });
  }
  const allDates = Object.keys(byDate).sort();
  if (!allDates.length) return null;

  const incByDate = {};
  if (incData && incData.cols) incData.cols.forEach(c => { incByDate[c.date] = c.vals; });

  const extractOne = date => {
    const row = byDate[date];
    const vals = {};
    tpl.items.forEach(it => {
      if (it.section || it.derived) return;
      const aliases = (sym.mkt === 'A' ? it.a : sym.mkt === 'HK' ? it.hk : it.us) || [];
      let v = null;
      if (sym.mkt === 'A') {
        for (const key of aliases) { if (nz(row[key]) !== null) { v = nz(row[key]); break; } }
        if (v === null && it.k === 'gross') {
          const rev = nz(row.OPERATE_INCOME) || nz(row.TOTAL_OPERATE_INCOME), cogs = nz(row.OPERATE_COST);
          if (rev !== null && cogs !== null) v = rev - cogs;
        }
      } else {
        for (const nm of aliases) { if (row[nm] !== undefined && row[nm] !== null) { v = nz(row[nm]); break; } }
      }
      vals[it.k] = v;
    });
    if (type === 'inc') {
      if (vals.gross === null && vals.rev !== null && vals.cogs !== null) vals.gross = vals.rev - vals.cogs;
      if (vals.cogs === null && vals.rev !== null && vals.gross !== null) vals.cogs = vals.rev - vals.gross;
      if (vals.net === null && vals.parent !== null) vals.net = vals.parent;
      if (vals.parent === null && vals.net !== null) vals.parent = vals.net;
      if (vals.op === null && vals.rev !== null && vals.cogs !== null) vals.op = vals.rev - vals.cogs;
      if (vals.rev > 0) {
        vals.gm = vals.gross != null ? vals.gross / vals.rev * 100 : null;
        vals.om = vals.op != null ? vals.op / vals.rev * 100 : null;
        vals.nm = vals.parent != null ? vals.parent / vals.rev * 100 : (vals.net != null ? vals.net / vals.rev * 100 : null);
        vals.rd_r = vals.rd != null ? Math.abs(vals.rd) / vals.rev * 100 : null;
        vals.sell_r = vals.sell != null ? Math.abs(vals.sell) / vals.rev * 100 : null;
        vals.admin_r = vals.admin != null ? Math.abs(vals.admin) / vals.rev * 100 : null;
      }
    } else if (type === 'bal') {
      vals.lev = (vals.ta > 0 && vals.tl != null) ? vals.tl / vals.ta * 100 : null;
      vals.cr = (vals.cl > 0 && vals.ca != null) ? vals.ca / vals.cl : null;
      if (vals.cash != null) {
        const debt = (vals.stloan || 0) + (vals.ltloan || 0);
        vals.netcash = vals.cash - debt;
      }
    } else if (type === 'cf') {
      // 资本开支在 A股多为正数支出，在美/港股多为负数流出，统一按 |capex| 扣减
      vals.fcf = (vals.cfo != null && vals.capex != null) ? (vals.cfo - Math.abs(vals.capex)) : null;
      const incV = incByDate[date];
      if (incV) {
        const ni = incV.parent != null ? incV.parent : incV.net;
        vals.ocf_ni = (vals.cfo != null && ni > 0) ? vals.cfo / ni : null;
        vals.fcf_ni = (vals.fcf != null && ni > 0) ? vals.fcf / ni * 100 : null;
      }
    }
    const shortLbl = kind === 'a' ? date.slice(0, 4) + 'FY' : date.slice(0, 7);
    return { date, label: shortLbl, repType: metaByDate[date] || '', vals };
  };

  // 保留最近 6 期（最新在左），并额外向前找同比基数
  const allCols = allDates.map(extractOne);
  const cols = allCols.slice(-6).reverse();
  const latest = cols[0];
  // 同比基数：年报找上一财年（cols[1]），季报/中报找约 12 个月前的同期报告期
  let yoyBase = null;
  if (kind === 'a') {
    yoyBase = cols[1] || null;
  } else if (latest) {
    const tMs = Date.parse(latest.date);
    yoyBase = allCols.find(c => {
      const diff = (tMs - Date.parse(c.date)) / 86400000;
      return diff >= 330 && diff <= 400;
    }) || null;
  }

  return { date: latest.date, cols, yoyBase, vals: latest.vals, unit: reportCurOf(rows, sym), kind };
}

function renderStatements() {
  const wrap = $('#stmtTable'), meta = $('#stmtMeta');
  const st = S.statements;
  if (!st || !st[S.stmtPeriod]) {
    wrap.innerHTML = '<div class="stmt-empty">暂无可用的财务报表数据</div>';
    meta.textContent = '';
    return;
  }
  const periodData = st[S.stmtPeriod];
  const type = S.stmtType;
  const d = periodData[type];
  const perLabel = S.stmtPeriod === 'a' ? '年报' : qTabLabel();
  if (!d || !d.cols || !d.cols.length) {
    wrap.innerHTML = '<div class="stmt-empty">' + perLabel + ' · ' + STMT_TPL[type].title + '：暂无数据</div>';
    meta.textContent = '';
    return;
  }
  const tpl = STMT_TPL[type];
  const cols = d.cols;
  const yi = v => (v === null || v === undefined || !isFinite(v)) ? '—' : (v / 1e8).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const ratioFmt = v => (v === null || v === undefined || !isFinite(v)) ? '—' : v.toFixed(2);
  const pctFmt = v => (v === null || v === undefined || !isFinite(v)) ? '—' : v.toFixed(1) + '%';

  let html = '<table class="stmt-tab stmt-multi"><thead><tr><th class="sticky-col">统一科目</th>';
  cols.forEach((c, idx) => {
    html += '<th' + (idx === 0 ? ' class="col-cur"' : '') + ' title="' + ESC(c.date + ' ' + c.repType) + '">' + ESC(c.label) + '</th>';
  });
  html += '<th title="' + (d.yoyBase ? '对比 ' + ESC(d.yoyBase.date) : '无同期基数') + '">最新同比</th></tr></thead><tbody>';

  tpl.items.forEach(it => {
    if (it.section) {
      html += '<tr class="stmt-sec"><td class="sticky-col" colspan="' + (cols.length + 2) + '">' + ESC(it.name) + '</td></tr>';
      return;
    }
    const vals = cols.map(c => c.vals[it.k]);
    const hasAny = vals.some(v => v != null && isFinite(v));
    if (STMT_HIDE_EMPTY && !hasAny) return;

    const aliases = (S.sym.mkt === 'A' ? it.a : S.sym.mkt === 'HK' ? it.hk : it.us) || [];
    const tip = aliases.length ? '原始科目：' + aliases.slice(0, 3).join(' / ') : (it.derived ? '系统自动计算' : '');
    const rowCls = it.grp ? 'grp' : (it.key ? 'key' : (it.pct || it.ratio ? 'stmt-ratio' : ''));
    html += '<tr' + (rowCls ? ' class="' + rowCls + '"' : '') + '><td class="sticky-col" title="' + ESC(tip) + '">' + ESC(it.name) + '</td>';

    vals.forEach((v, idx) => {
      const shown = it.pct ? pctFmt(v) : (it.ratio ? ratioFmt(v) : yi(v));
      const cList = [];
      if (idx === 0) cList.push('col-cur');
      if (v === null || v === undefined || !isFinite(v)) cList.push('muted');
      else if (!it.pct && !it.ratio && v < 0) cList.push('neg');
      html += '<td' + (cList.length ? ' class="' + cList.join(' ') + '"' : '') + '>' + shown + '</td>';
    });

    // 最新同比
    let yoyStr = '—', yoyCls = 'muted';
    if (d.yoyBase && vals[0] != null && isFinite(vals[0])) {
      const baseV = d.yoyBase.vals[it.k];
      if (baseV != null && isFinite(baseV)) {
        if (it.pct) {
          const diff = vals[0] - baseV;
          yoyStr = (diff >= 0 ? '+' : '') + diff.toFixed(1) + 'pp';
          yoyCls = cls(diff);
        } else if (Math.abs(baseV) > 1e-6) {
          const g = (vals[0] / Math.abs(baseV) - (baseV > 0 ? 1 : -1)) * 100;
          if (baseV > 0 && Math.abs(g) < 9999) {
            yoyStr = (g >= 0 ? '+' : '') + g.toFixed(1) + '%';
            yoyCls = cls(g);
          } else if (baseV < 0 && vals[0] > 0) {
            yoyStr = '扭亏'; yoyCls = 'up';
          }
        }
      }
    }
    html += '<td class="' + yoyCls + '"><b>' + yoyStr + '</b></td></tr>';
  });

  html += '</tbody></table>';
  wrap.innerHTML = html;

  const yiUnit = { CNY: '亿元', HKD: '亿港元', USD: '亿美元' }[d.unit] || '亿元';
  const curName = { CNY: '人民币', HKD: '港元', USD: '美元' }[d.unit] || d.unit;
  const unitNote = (tpl.unitNote || '').replace(/亿元/g, yiUnit);
  const qBasis = S.stmtPeriod === 'q' ? (S.sym.mkt === 'US' ? ' · <b>单季口径</b>' : ' · <b>财年累计 YTD 口径</b>（资产负债表为时点）') : '';
  meta.innerHTML = '<b>' + perLabel + '</b> · 近 ' + cols.length + ' 期（最新 ' + ESC(d.date) + '）· ' + tpl.title + ' · ' + unitNote
    + ' · 财报币种 <b>' + ESC(curName) + '</b>' + qBasis + ' · 鼠标悬停科目名可查看原始字段';
}

function renderStmtTabs() {
  const pTabs = $('#stmtPeriodTabs'), tTabs = $('#stmtTypeTabs');
  const periods = ([['a', '年报（多年度对比）'], ['q', qTabLabel() + '（多期对比）']])
    .filter(([k]) => S.statements && S.statements[k]);
  if (!periods.length) { pTabs.innerHTML = ''; tTabs.innerHTML = ''; renderStatements(); return; }
  if (!S.stmtPeriod || !periods.some(p => p[0] === S.stmtPeriod)) S.stmtPeriod = periods[0][0];
  pTabs.innerHTML = '<span style="font-size:11px;color:var(--ink3);align-self:center;margin-right:4px">报告期</span>' +
    periods.map(([k, label]) => '<button data-k="' + k + '" class="' + (k === S.stmtPeriod ? 'on' : '') + '">' + label + '</button>').join('') +
    '<button id="stmtHideEmpty" class="stmt-opt' + (STMT_HIDE_EMPTY ? ' on' : '') + '" style="margin-left:auto" title="隐藏该市场无披露数据的空行">隐藏空行</button>';
  tTabs.innerHTML = '<span style="font-size:11px;color:var(--ink3);align-self:center;margin-right:4px">报表</span>' +
    [['inc', '利润表'], ['bal', '资产负债表'], ['cf', '现金流量表']]
      .map(([k, label]) => '<button data-k="' + k + '" class="' + (k === S.stmtType ? 'on' : '') + '">' + label + '</button>').join('');
  $$('#stmtPeriodTabs button[data-k]').forEach(b => b.onclick = () => { S.stmtPeriod = b.dataset.k; renderStmtTabs(); });
  $$('#stmtTypeTabs button[data-k]').forEach(b => b.onclick = () => { S.stmtType = b.dataset.k; renderStmtTabs(); });
  const he = $('#stmtHideEmpty');
  if (he) he.onclick = () => { STMT_HIDE_EMPTY = !STMT_HIDE_EMPTY; he.classList.toggle('on', STMT_HIDE_EMPTY); renderStatements(); };
  renderStatements();
}

/* ---------- 主流程：渐进式并行抓取，数据到一块就渲染一块 ---------- */
let LOAD_SEQ = 0;
async function load(raw) {
  const sym = Live.parse(raw);
  if (!sym || sym.kind === 'index') {
    status('无法识别该代码。请用 6 位 A股代码 / 4–5 位港股代码 / 美股字母代码。', 'error');
    return;
  }
  const seq = ++LOAD_SEQ;
  const alive = () => seq === LOAD_SEQ;

  // 重置状态 + 占位，避免旧结果残留
  S.sym = sym; S.q = null; S.fund = null; S.series = null;
  S.profile = null; S.kline = null; S.income = null; S.peers = null;
  S.peerStats = {}; S.fxRates = null;
  if (S.revChart) { try { S.revChart.dispose(); } catch (e) {} }
  S.bands = {}; S.pcChart = null; S.revData = null; S.revChart = null; S.revLoaded = false; S.statements = null;
  S.stmtPeriod = null; S.stmtType = 'inc';
  $('#go').disabled = true;
  $('#go').textContent = '抓取中…';
  $('#report').style.display = 'block';
  S.hkQuarter = false;
  S.extraRendered = false;
  S.segDoc = null;
  $('#cohead').innerHTML = '<div class="co-loading">正在解析 ' + ESC(sym.code) + ' …</div>';
  // 清空分业务成长区块旧内容（KPI 容器由 renderExtra 重建时生成）
  if ($('#segGrowthChart')) $('#segGrowthChart').innerHTML = '<div class="chart-empty" style="height:220px">正在抓取分部数据…</div>';
  if ($('#segGrowthTabs')) $('#segGrowthTabs').innerHTML = '';
  if ($('#segGrowthFoot')) $('#segGrowthFoot').innerHTML = '';
  if ($('#segGrowthEvents')) $('#segGrowthEvents').innerHTML = '';
  $('#kpiRow1').innerHTML = ''; $('#kpiRow2').innerHTML = '';
  $('#pcLegend').innerHTML = ''; $('#pcFoot').innerHTML = '';
  $('#pcChart').innerHTML = '<div class="chart-empty">正在抓取价量数据…</div>';
  $('#revTabs').innerHTML = ''; $('#sankey').innerHTML = ''; $('#sankeyFoot').innerHTML = '';
  $('#extraGrid').innerHTML = '';
  $('#stmtPeriodTabs').innerHTML = ''; $('#stmtTypeTabs').innerHTML = '';
  $('#stmtMeta').innerHTML = ''; $('#stmtTable').innerHTML = '';
  $('#genAt').textContent = '';
  status('正在抓取实时行情…', 'loading');

  try {
    // ① 行情快照最快：到手立即展示抬头与快照卡片
    const q = await Live.quote(sym);
    if (!alive()) return;
    if (!q || !q.price) throw new Error('未取到行情快照，请检查代码是否正确');
    S.q = q;
    renderHead();
    renderCards();
    $('#report').scrollIntoView({ behavior: 'smooth', block: 'start' });

    // ② 互不依赖的数据一次性并行发起，谁先回来就先渲染谁
    status('行情已到，正在并行抓取估值 / 价量 / 财报…', 'loading');
    const pFund    = Live.fundamentals(sym, q).catch(() => null);
    const pProfile = fetchProfile(sym).catch(() => null);
    const pKline   = fetchChartKline(sym, q).catch(() => null);
    const pAnn     = fetchIncomeAnnual(sym).catch(() => []);
    const pQtr     = fetchIncomeQuarter(sym).catch(() => []);
    const pStA     = fetchStatementSet(sym, 'a').catch(() => null);
    const pStQ     = fetchStatementSet(sym, 'q').catch(() => null);
    // 分业务成长 + 核心 KPI：优先读 segments 快照，未入库走浏览器实时抓取
    const pSeg = (window.SegEmbed ? window.SegEmbed.load(sym) : Promise.resolve(null)).catch(() => null);
    const pRevEst = Live.revisions(sym, { q }).catch(() => null);

    pFund.then(v => { if (alive()) { S.fund = v; renderCards(); } });
    pProfile.then(v => { if (alive()) { S.profile = v; renderHead(); renderCards(); } });
    pKline.then(v => { if (alive()) { S.kline = v; renderChart(); if (S.revLoaded && S.revData) renderRevisions(); } });
    pRevEst.then(v => { if (alive()) { S.revData = v; S.revLoaded = true; renderRevisions(); } });

    // ③ 桑基图：利润表到手就取分部并渲染，不再等三大报表
    const pRev = (async () => {
      const [annRows, qRows] = await Promise.all([pAnn, pQtr]);
      if (!alive()) return;
      // 分部按报告期对齐取数：年报 / 季报（中报）分别匹配各自报告期
      const refDateOf = rows => {
        let mx = null;
        (rows || []).forEach(r => { const d = String(r.REPORT_DATE || '').slice(0, 10); if (d && (!mx || d > mx)) mx = d; });
        return mx;
      };
      // 分部收入拆分优先复用 segments 快照（与「分业务成长」同源同口径、颗粒更细），
      // 快照未就绪 / 无结构化披露时才回退到独立抓取的旧口径。
      let segDoc = null;
      try { segDoc = await pSeg; } catch (e) { segDoc = null; }
      const embed = window.SegEmbed;
      const snapA = (segDoc && embed && embed.getSankeySegments) ? embed.getSankeySegments('a') : null;
      const snapQ = (segDoc && embed && embed.getSankeySegments) ? embed.getSankeySegments('q') : null;
      const [segA, segQ] = await Promise.all([
        Promise.resolve(snapA || fetchSegments(sym, 'a', refDateOf(annRows)).catch(() => null)),
        Promise.resolve(snapQ || fetchSegments(sym, 'q', refDateOf(qRows)).catch(() => null)),
      ]);
      if (!alive()) return;
      S.income = {};
      const aData = buildSankey(annRows, sym, 'a', segA);
      const qData = buildSankey(qRows, sym, 'q', segQ);
      if (qData) S.income.q = qData;
      if (aData) S.income.a = aData;
      renderRevTabs();
    })();

    // ④ 三大报表：到手即渲染，与桑基图 / 估值序列互不阻塞
    const pStmt = (async () => {
      const [stA, stQ] = await Promise.all([pStA, pStQ]);
      if (!alive()) return;
      S.statements = {};
      if (stQ && (stQ.inc || stQ.bal || stQ.cf)) S.statements.q = stQ;
      if (stA && (stA.inc || stA.bal || stA.cf)) S.statements.a = stA;
      S.stmtPeriod = S.statements.q ? 'q' : (S.statements.a ? 'a' : null);
      S.stmtType = 'inc';
      renderStmtTabs();
    })();

    // ⑤ 依赖 fund 的慢接口：基本面一到就开始 5 年估值序列 + 同业对比（不等报表）
    const pSeries = (async () => {
      const fund = await pFund;
      if (!alive()) return;
      status('正在补齐 5 年估值序列与同业对比…', 'loading');
      const [series, peers, rates] = await Promise.all([
        Live.series(sym, q, fund, { years: 5, freq: 'd' }).catch(() => null),
        fund ? Live.peers(sym, fund, 20).catch(() => null) : Promise.resolve(null),
        Live.fx().catch(() => null),
      ]);
      if (!alive()) return;
      S.series = series;
      S.peers = peers;
      S.fxRates = rates;
      if (series && series.rows && series.rows.length) {
        const rows = series.rows;
        // 美股东财利润表普遍不披露每股净资产，导致 PB 全缺。用 TradingView 的 bvps 兜底反推：
        // 历史 PB = 当日收盘价 ÷ 当前每股净资产（近似口径；当前点严格准确），至少让卡片与图上有值。
        if (sym.mkt === 'US' && fund && N(fund.bvps) > 0) {
          const bvps = N(fund.bvps);
          rows.forEach(r => { if (N(r.pb) === null && N(r.close) > 0) r.pb = r.close / bvps; });
        }
        S.bands.ntmPe = Live.bandOf(rows, 'ntmPe', q.price, 5);
        S.bands.pb    = Live.bandOf(rows, 'pb',    q.price, 5);
        S.bands.ntmPs = Live.bandOf(rows, 'ntmPs', q.price, 5);
      }
      renderCards();
      renderChart();
      renderExtra();
      // 同业历史分位逐只异步补（6 并发），先渲染表格再回填，不阻塞主流程
      if (peers && peers.list && peers.list.length) fillPeerStats();
    })();

    // ⑥ 所有分支收尾（互不阻塞，失败不影响其它区块）
    await Promise.allSettled([pProfile, pRev, pStmt, pSeries, pSeg, pRevEst]);
    if (!alive()) return;
    if (!S.kline || !S.kline.length) {
      $('#pcChart').innerHTML = '<div class="chart-empty">暂无可用的价量数据（上游行情接口暂不可达，请稍后重试）</div>';
      $('#pcFoot').innerHTML = '价量数据源暂不可达；快照、财报与三大报表数据不受影响。';
    }

    status(null);
    $('#genAt').textContent = new Date().toLocaleString('zh-CN', { hour12: false });
  } catch (e) {
    if (alive()) status('抓取失败：' + (e && e.message ? e.message : e) + '。请稍后重试或更换代码。', 'error');
  } finally {
    if (alive()) { $('#go').disabled = false; $('#go').textContent = '展开透视 →'; }
  }
}

/* ---------- 事件绑定 ---------- */
[['#tgPe', 'pe'], ['#tgPb', 'pb'], ['#tgPs', 'ps'], ['#tgBand', 'band'], ['#tgMa', 'ma']].forEach(([sel, key]) => {
  const el = $(sel);
  if (!el) return;
  el.checked = PCT[key];  // 回填上次记忆的勾选状态
  el.onchange = () => { PCT[key] = el.checked; savePct(); if (S.kline) renderChart(); };
});
$$('#pcRanges button').forEach(b => b.onclick = () => {
  PC_RANGE = b.dataset.r || 'ALL';
  $$('#pcRanges button').forEach(x => x.classList.toggle('on', x === b));
  if (S.kline) renderChart();
});
const tgRevPx = $('#tgRevPx');
if (tgRevPx) {
  tgRevPx.checked = S.revShowPx;
  tgRevPx.onchange = () => { S.revShowPx = tgRevPx.checked; if (S.revLoaded && S.revData) renderRevisions(); };
}
document.addEventListener('desk-theme-change', () => { if (S.kline) renderChart(); if (S.revLoaded && S.revData) renderRevisions(); });
window.addEventListener('themechange', () => { if (S.kline) renderChart(); if (S.revLoaded && S.revData) renderRevisions(); });
$('#go').onclick = () => load($('#ticker').value.trim());
$('#ticker').addEventListener('keydown', e => { if (e.key === 'Enter') load($('#ticker').value.trim()); });
$$('#quick button').forEach(b => b.onclick = () => { $('#ticker').value = b.dataset.q; load(b.dataset.q); });
$$('#nav a').forEach(a => a.onclick = () => { $$('#nav a').forEach(x => x.classList.remove('on')); a.classList.add('on'); });

/* ---------- 顶部「最近更新 / 更新」：格式与全站统一 ---------- */
// 云端更新时间由 onepager-daily.yml 每天凌晨写入 updates.json；页面读取后显示。
const UPD_WF = 'onepager-daily.yml';
function initUpdateBar() {
  const HDR = window.DeskHeader ? DeskHeader.init({ asof: '' }) : null;
  // 读取云端 workflow 写入的更新时间戳（每日凌晨 + 手动更新时刷新）
  fetch('./meta.json?t=' + Date.now(), { cache: 'no-store' })
    .then(r => r.ok ? r.json() : null)
    .then(j => { if (j && j.generated && HDR) HDR.setAsof(j.generated); })
    .catch(() => {});

  const btn = $('#updBtn');
  if (!btn) return;
  btn.onclick = () => {
    if (btn.disabled) return;
    if (HDR) HDR.busy(true, '更新中');
    else { btn.disabled = true; const t = btn.querySelector('.t'); if (t) t.textContent = '更新中'; }

    const finish = (msg) => {
      if (HDR) { HDR.busy(false, '更新'); if (msg) HDR.toast(msg); }
      else { btn.disabled = false; const t = btn.querySelector('.t'); if (t) t.textContent = '更新'; }
    };

    const W = window.WBUpdate;
    if (!W || typeof W.dispatch !== 'function') { finish('更新组件未加载，请刷新页面重试'); return; }
    const go = (token) => {
      if (!token) { finish('已取消：云端更新需配置 GitHub Token（仅存本机）'); return; }
      W.dispatch(UPD_WF, (ok, err) => {
        if (!ok) {
          finish('云端触发失败：' + err + '。可稍后重试或查看 GitHub Actions。');
          return;
        }
        if (HDR) HDR.toast('已触发云端更新：正在抓取最新数据并重算看板（约 1–2 分钟）…');
        W.pollRun(UPD_WF, (conclusion) => {
          if (conclusion === 'success') {
            if (HDR) HDR.toast('✔ 云端更新完成，正在重新载入最新数据…');
            setTimeout(() => {
              const code = ($('#ticker').value || '').trim();
              location.href = location.pathname + '?q=' + encodeURIComponent(code) + '&_=' + Date.now();
            }, 700);
          } else {
            finish('云端本次未产生新提交（数据可能已是最新）。当前展示的仍是最近一次抓取结果。');
          }
        }, 30);
      });
    };
    const tok = W.pat();
    if (tok) go(tok);
    else W.patPrompt(go);
  };
}
initUpdateBar();

// 支持 URL ?q= 参数
try {
  // 「更新」完成后会带 _ 时间戳重新载入：清掉 F10 本地缓存，确保展示最新数据
  if (new URLSearchParams(location.search).has('_')) emClearCache();
  const q = new URLSearchParams(location.search).get('q');
  if (q) { $('#ticker').value = q; setTimeout(() => load(q), 100); }
} catch (e) {}
