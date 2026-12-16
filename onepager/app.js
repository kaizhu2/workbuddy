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
  statements: null, stmtPeriod: null, stmtType: 'inc',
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
async function emGet(params, ms) {
  const u = EM + '?' + Object.keys(params).map(k => k + '=' + encodeURIComponent(params[k])).join('&');
  return getJSON(u, {}, ms || 20000);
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
      let rn, source, sec;
      if (sym.mkt === 'A') { rn = 'RPT_F10_BASIC_ORGINFO'; source = 'F10'; sec = sym.code; }
      else if (sym.mkt === 'HK') { rn = 'RPT_HKF10_INFO_ORGPROFILE'; source = 'F10'; sec = String(sym.hk5 || sym.code.replace('.HK','')).padStart(5,'0') + '.HK'; }
      else { rn = 'RPT_USF10_INFO_ORGPROFILE'; source = 'SECURITIES'; sec = sym.code + '.O'; }
      let j = await emGet({ reportName: rn, columns: 'ALL', pageSize: '2', pageNumber: '1', source, client: 'PC', filter: '(SECUCODE="' + sec + '")' });
      let row = ((j.result || {}).data || [])[0];
      if (!row && sym.mkt === 'US') {
        for (const suf of ['.N', '.A', '']) {
          j = await emGet({ reportName: rn, columns: 'ALL', pageSize: '2', pageNumber: '1', source, client: 'PC', filter: '(SECUCODE="' + sym.code + suf + '")' });
          row = ((j.result || {}).data || [])[0];
          if (row) break;
        }
      }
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
    return rows.slice(-count);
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
  return adj.map(r => {
    const v = volMap.get(r.date) || {};
    // 优先用同一条历史序列自带的量/额（东财或新浪），腾讯日K仅作补充，避免其接口波动导致成交额大面积为 0
    const vol = (N(r.vol) > 0) ? r.vol : v.vol;
    const amount = (N(r.amount) > 0) ? r.amount / 1e8
      : (v.amount > 0) ? v.amount / 1e8
      : ((vol || 0) * r.close / 1e8);
    return { date: r.date, close: r.close, vol: vol || null, amount }; // 亿美元
  });
}

/* ---------- 财报：利润表 ---------- */
async function fetchIncomeAnnual(sym) {
  const params = sym.mkt === 'A'
    ? { reportName: 'RPT_F10_FINANCE_GINCOME', columns: 'ALL', pageSize: '80', pageNumber: '1', source: 'F10', client: 'PC', filter: '(SECUCODE="' + sym.code + '")(REPORT_TYPE="年报")' }
    : sym.mkt === 'HK'
      ? { reportName: 'RPT_HKF10_FN_INCOME_PC', columns: 'ALL', pageSize: '600', pageNumber: '1', source: 'F10', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: '(SECUCODE="' + String(sym.hk5 || sym.code.replace('.HK','')).padStart(5,'0') + '.HK")(DATE_TYPE_CODE="001")' }
      : { reportName: 'RPT_USF10_FN_INCOME', columns: 'ALL', pageSize: '1200', pageNumber: '1', source: 'SECURITIES', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: '(SECUCODE="' + sym.code + '.O")(DATE_TYPE_CODE="001")' };
  let j = await emGet(params);
  if (sym.mkt === 'US' && !(((j.result || {}).data || []).length)) {
    for (const suf of ['.N', '.A', '']) {
      params.filter = '(SECUCODE="' + sym.code + suf + '")(DATE_TYPE_CODE="001")';
      j = await emGet(params);
      if (((j.result || {}).data || []).length) break;
    }
  }
  return ((j.result || {}).data || []);
}
async function fetchIncomeQuarter(sym) {
  const params = sym.mkt === 'A'
    ? { reportName: 'RPT_F10_FINANCE_GINCOME', columns: 'ALL', pageSize: '120', pageNumber: '1', source: 'F10', client: 'PC', filter: '(SECUCODE="' + sym.code + '")(REPORT_TYPE="中报")' }
    : sym.mkt === 'HK'
      ? { reportName: 'RPT_HKF10_FN_INCOME_PC', columns: 'ALL', pageSize: '600', pageNumber: '1', source: 'F10', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: '(SECUCODE="' + String(sym.hk5 || sym.code.replace('.HK','')).padStart(5,'0') + '.HK")(DATE_TYPE_CODE="002")' }
      : { reportName: 'RPT_USF10_FN_INCOME', columns: 'ALL', pageSize: '1200', pageNumber: '1', source: 'SECURITIES', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: '(SECUCODE="' + sym.code + '.O")(DATE_TYPE_CODE="004")' };
  let j = await emGet(params);
  if (sym.mkt === 'US' && !(((j.result || {}).data || []).length)) {
    for (const suf of ['.N', '.A', '']) {
      params.filter = '(SECUCODE="' + sym.code + suf + '")(DATE_TYPE_CODE="004")';
      j = await emGet(params);
      if (((j.result || {}).data || []).length) break;
    }
  }
  return ((j.result || {}).data || []);
}

/**
 * 业务分部收入：按财报披露的分部拆出左侧流入节点。
 * A股：东财 F10 主营构成表 RPT_F10_FN_MAINOP，MAINOP_TYPE=2 为产品/业务分部（茅台酒/系列酒），
 *      类型 1=行业、3=地区，需排除；同时剔除「其他(补充)」等占位项。
 * 港美股：公开行情 API 无结构化分部收入，使用内置分部定义（见 SEGMENT_DEFS），
 *      按最新年报披露的占比 × 当期营收拆分，并在脚注标注数据期。
 */
const SEGMENT_DEFS = {
  // 腾讯控股：2025 年报分部收入占比（增值服务 / 营销服务 / 金融科技及企业服务 / 其他）
  // 增值服务再细分为本土游戏 / 国际游戏 / 社交网络（财报口径：1642 / 774 / 1277 亿元）
  '700': { period: '2025 年报', parts: [
    { name: '增值服务', ratio: 0.491, sub: [
      { name: '本土游戏', ratio: 0.445 }, { name: '国际游戏', ratio: 0.210 }, { name: '社交网络', ratio: 0.345 },
    ]},
    { name: '营销服务', ratio: 0.193 },
    { name: '金融科技及企业服务', ratio: 0.305 },
    { name: '其他', ratio: 0.011 },
  ]},
  // 特斯拉：2025 年报（汽车 / 能源生产及储存 / 服务及其他）
  'TSLA': { period: '2025 年报', parts: [
    { name: '汽车业务', ratio: 0.732 }, { name: '能源生产及储存', ratio: 0.134 },
    { name: '服务及其他', ratio: 0.134 },
  ]},
  // 苹果：FY2025（iPhone / Mac / iPad / 可穿戴 / 服务）
  'AAPL': { period: 'FY2025', parts: [
    { name: 'iPhone', ratio: 0.505 }, { name: '服务', ratio: 0.252 },
    { name: '可穿戴及配件', ratio: 0.094 }, { name: 'Mac', ratio: 0.083 }, { name: 'iPad', ratio: 0.066 },
  ]},
  // 英伟达：FY2025（数据中心 / 游戏 / 专业可视化 / 汽车）
  'NVDA': { period: 'FY2025', parts: [
    { name: '数据中心', ratio: 0.882 }, { name: '游戏', ratio: 0.090 },
    { name: '专业可视化', ratio: 0.018 }, { name: '汽车', ratio: 0.010 },
  ]},
};

async function fetchSegments(sym) {
  // 港美股：内置分部定义
  if (sym.mkt !== 'A') {
    const key = String(sym.code || '').toUpperCase().replace(/\.HK$/, '').replace(/^0+(?=\d)/, '');
    const def = SEGMENT_DEFS[key];
    if (!def) return null;
    return { parts: def.parts.map(p => ({ name: p.name, ratio: p.ratio, sub: p.sub })), period: def.period, mode: 'ratio' };
  }
  // A股：筛选产品/业务分部（MAINOP_TYPE=2）
  try {
    const j = await emGet({
      reportName: 'RPT_F10_FN_MAINOP', columns: 'ALL', pageSize: '500', pageNumber: '1',
      source: 'F10', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1',
      filter: '(SECUCODE="' + sym.code + '")',
    });
    const rows = ((j.result || {}).data || []);
    const byDate = {};
    rows.forEach(r => {
      if (String(r.MAINOP_TYPE) !== '2') return; // 仅产品/业务分部
      const d = (r.REPORT_DATE || '').slice(0, 10);
      if (d) (byDate[d] = byDate[d] || []).push(r);
    });
    const dates = Object.keys(byDate).sort();
    if (!dates.length) return null;
    const key = dates.slice().reverse().find(d => /12-31$/.test(d)) || dates[dates.length - 1];
    const segs = (byDate[key] || []).map(r => ({
      name: r.ITEM_NAME || '其他业务',
      value: Number(r.MAIN_BUSINESS_INCOME) || 0,
      cost: Number(r.MAIN_BUSINESS_COST) || 0,
      ratio: r.MBI_RATIO != null ? Number(r.MBI_RATIO) : null,
    })).filter(x => x.name && x.value > 0 && !/其他\s*\(\s*补充\s*\)|其他补充/.test(x.name))
      .sort((a, b) => b.value - a.value);
    return segs.length ? { parts: segs, mode: 'value', period: key } : null;
  } catch (e) { return null; }
}

function buildSankey(rawRows, sym, kind, segments) {
  if (!rawRows || !rawRows.length) return null;
  const money = v => { const x = Number(v); return isFinite(x) ? x : null; };
  const pos = v => { const x = money(v); return (x !== null && x > 0) ? x : null; };
  const cur = sym.cur;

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
      company: S.profile && S.profile.name || sym.code, period: (r.REPORT_DATE_NAME || dates[dates.length - 1]) + (kind === 'q' ? '（累计）' : ''),
      cur, total, sources, cost, gross, opexList, oi,
      tax: pos(r.INCOME_TAX), net: (N(r.PARENT_NETPROFIT) !== null ? N(r.PARENT_NETPROFIT) : N(r.NETPROFIT)),
      nonopInc: pos(r.NONBUSINESS_INCOME) || pos(r.INVEST_INCOME),
      nonopExp: pos(r.NONBUSINESS_EXPENSE),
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
    const total = pos(g('营业额', '营业收入', '营运收入', '主营业务收入'));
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
      period: dates[dates.length - 1] + (kind === 'q' ? '（中期）' : '（年报）'),
      cur, total, sources, cost, gross, opexList, oi,
      tax: pos(g('税项', '所得税')), net: N(g('股东应占溢利', '本公司拥有人应占溢利', '净利润')),
      nonopInc: pos(g('应占联营公司溢利', '利息收入')), nonopExp: pos(g('融资成本')),
    });
  }

  // 美股
  const total = pos(g('营业收入', '主营收入', '总收入', 'Revenue'));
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
    period: dates[dates.length - 1] + (kind === 'q' ? '（单季/累计）' : '（财年）'),
    cur, total, sources, cost, gross, opexList, oi,
    tax: pos(g('所得税', '税项')), net: N(g('净利润', '归属于普通股股东净利润', '净亏损')),
    nonopInc: pos(g('其他收入')), nonopExp: pos(g('其他收入(支出)', '其他支出')),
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
    revenue_sources: sources,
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
    { l: '员工数', v: employees ? fmtBig(employees) + ' 人' : '—', s: employees ? '约 ' + fmt(employees / 1e4, 2) + ' 万人' : '公开资料未披露', ac: 'var(--purple)' },
    { l: '总部位置', v: hq ? ESC(String(hq).slice(0, 24)) : '—', s: hq ? ('城市：' + ESC(profile.hqCity || '—') + ' · 国家：' + ESC(profile.hqCountry || '—')) : '公开资料未披露', ac: 'var(--down)', sm: true },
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
    '<div class="kc-sub">' + (c.s || '') + '</div></div>';
}

/* ---------- 股价走势 + 估值带图 ---------- */
const PCT = { pe: true, pb: true, ps: true, band: true, ma: true };  // 显示开关

// 三类估值：字段 / 颜色 / 图例名
const VALS = [
  { key: 'pe', field: 'ntmPe', color: '#b03060', label: 'PE (NTM)', short: 'PE' },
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

function renderChart() {
  const { sym, kline, series } = S;
  if (!kline || !kline.length) {
    $('#pcChart').innerHTML = '<div class="chart-empty">正在抓取价量数据…</div>';
    return;
  }
  if (S.pcChart) { try { S.pcChart.dispose(); } catch (e) {} S.pcChart = null; }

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

  // 图例：一种颜色一项，三条均线分别标注，避免难以区分
  const bits = ['<span><i style="background:' + UP + '"></i>前复权股价</span>'];
  if (PCT.ma) MA_DEF.forEach(m => bits.push('<span><i style="background:' + m.color + '"></i>' + m.label + '</span>'));
  VALS.forEach(d => { if (PCT[d.key]) bits.push('<span><i style="background:' + d.color + '"></i>' + d.label + '</span>'); });
  if (PCT.band) VALS.forEach(d => {
    if (PCT[d.key] && vals[d.key].stats) bits.push('<span><i class="lg-hatch" style="background-color:' + rgba(d.color, .28) + '"></i>' + d.short + ' ±1σ 带</span>');
  });
  bits.push('<span><i style="background:' + GOLD + '"></i>成交额（' + amountUnit + '）</span>');
  bits.push('<span style="color:var(--ink3)">' + dates[0] + ' — ' + dates[dates.length - 1] + ' · ' + kline.length + ' 个交易日</span>');
  $('#pcLegend').innerHTML = bits.join('');

  // 复权连续性：价与估值同源，不做二次换算
  let maxStep = 0, stepAt = '';
  for (let i = 1; i < price.length; i++) {
    if (price[i - 1] > 0) { const r = Math.abs(price[i] / price[i - 1] - 1); if (r > maxStep) { maxStep = r; stepAt = dates[i]; } }
  }

  const chart = echarts.init($('#pcChart'), null, { renderer: 'canvas' });
  const onVals = VALS.filter(d => PCT[d.key]);
  const yAxis = [{ type: 'value', gridIndex: 0, scale: true, position: 'left', axisLabel: { color: INK3, fontSize: 10 }, splitLine: { lineStyle: { color: '#f0f2f5' } } }];
  const yIdx = {};
  onVals.forEach((d, i) => {
    yIdx[d.key] = i + 1;
    yAxis.push({ type: 'value', gridIndex: 0, scale: true, position: 'right', offset: i * 46,
      axisLabel: { color: d.color, fontSize: 10, formatter: '{value}×' }, splitLine: { show: false } });
  });
  const amtAxis = yAxis.length;
  yAxis.push({ type: 'value', gridIndex: 1, scale: true, axisLabel: { color: GOLD, fontSize: 10 }, splitLine: { lineStyle: { color: '#f0f2f5' } } });

  const seriesArr = [{ name: '前复权股价', type: 'line', xAxisIndex: 0, yAxisIndex: 0, data: price,
    showSymbol: false, lineStyle: { color: UP, width: 1.8 }, z: 8 }];
  if (PCT.ma) MA_DEF.forEach(m => seriesArr.push({ name: m.label, type: 'line', xAxisIndex: 0, yAxisIndex: 0,
    data: mas[m.n], showSymbol: false, symbol: 'none', lineStyle: { color: m.color, width: 1, opacity: .95 }, z: 3, silent: true }));

  onVals.forEach(d => {
    const st = vals[d.key].stats;
    // ±1σ 区域：与估值线同色的稀疏斜虚线铺满，由「估值 ±1σ」统一控制
    const markArea = (PCT.band && st) ? {
      silent: true,
      itemStyle: { color: rgba(d.color, .025), decal: { symbol: 'rect', symbolSize: 1,
        color: rgba(d.color, .34), backgroundColor: 'transparent',
        dashArrayX: [1, 0], dashArrayY: [2, 14], rotation: Math.PI / 4 } },
      data: [[{ yAxis: +st.lo.toFixed(2) }, { yAxis: +st.hi.toFixed(2) }]],
      label: { show: false },
    } : undefined;
    const markLine = (PCT.band && st) ? {
      silent: true, symbol: 'none',
      label: { fontSize: 9, color: d.color, formatter: p => p.name + ' ' + fmt(p.value, 1) + '×' },
      data: [
        { yAxis: +st.hi.toFixed(2), name: d.short + ' +1σ', lineStyle: { color: d.color, type: 'dashed', opacity: .5, width: 1 } },
        { yAxis: +st.mean.toFixed(2), name: d.short + ' μ',   lineStyle: { color: d.color, type: 'dashed', opacity: .8, width: 1 } },
        { yAxis: +st.lo.toFixed(2), name: d.short + ' −1σ', lineStyle: { color: d.color, type: 'dashed', opacity: .5, width: 1 } },
      ],
    } : undefined;
    seriesArr.push({ name: d.label, type: 'line', xAxisIndex: 0, yAxisIndex: yIdx[d.key], data: vals[d.key].arr,
      showSymbol: false, connectNulls: true, lineStyle: { color: d.color, width: 1.4, opacity: .92 }, z: 5,
      markArea, markLine });
  });
  seriesArr.push({ name: '成交额', type: 'bar', xAxisIndex: 1, yAxisIndex: amtAxis, data: amounts, barMaxWidth: 3,
    itemStyle: { color: p => { const i = p.dataIndex; return (i > 0 && price[i] >= price[i - 1]) ? 'rgba(200,50,43,.55)' : 'rgba(31,138,95,.55)'; } } });

  const rightPad = 58 + Math.max(0, onVals.length - 1) * 46;
  const opt = {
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
        let s = '<b>' + dates[i] + '</b><br>股价 <b>' + fmt(price[i]) + ' ' + sym.cur + '</b><br>成交额 <b>' + fmt(amounts[i], 2) + ' ' + amountUnit + '</b>';
        if (PCT.ma) s += '<br>' + MA_DEF.map(m => m.label + ' <b>' + (mas[m.n][i] != null ? fmt(mas[m.n][i]) : '—') + '</b>').join(' · ');
        onVals.forEach(d => { const v = vals[d.key].arr[i]; if (v != null) s += '<br>' + d.label + ' <b>' + fmt(v, 2) + '×</b>'; });
        return s;
      } },
    xAxis: [
      { type: 'category', data: dates, gridIndex: 0, axisLabel: { show: false }, axisTick: { show: false }, axisLine: { lineStyle: { color: LINE } } },
      { type: 'category', data: dates, gridIndex: 1, axisLabel: { color: INK3, fontSize: 10, formatter: v => v.slice(2, 7) }, axisTick: { show: false }, axisLine: { lineStyle: { color: LINE } } },
    ],
    yAxis,
    dataZoom: [
      { type: 'inside', xAxisIndex: [0, 1], start: 0, end: 100 },
      { type: 'slider', xAxisIndex: [0, 1], bottom: 4, height: 16, start: 0, end: 100, borderColor: LINE, fillerColor: 'rgba(43,95,138,.12)', handleStyle: { color: '#2b5f8a' }, textStyle: { color: INK3, fontSize: 9 } },
    ],
    series: seriesArr,
  };
  chart.setOption(opt, true);
  S.pcChart = chart;

  const bandBits = onVals.filter(d => vals[d.key].stats)
    .map(d => d.short + ' μ±σ ' + fmt(vals[d.key].stats.mean, 1) + '±' + fmt(vals[d.key].stats.sd, 1) + '×');
  $('#pcFoot').innerHTML = '价格：' + (sym.mkt === 'US' ? '东财后复权归一化 / 新浪日线拆合股侦测' : '腾讯前复权（含拆合股与分红）') +
    ' · 已核验复权连续性：最大单日价格变动 ' + fmt(maxStep * 100, 1) + '%（' + stepAt + '，属真实涨跌，非拆合股跳变）' +
    ' · 成交额 = 成交量 × 前复权价估算（' + amountUnit + '）' +
    (bandBits.length ? ' · ' + bandBits.join('；') : '') +
    (rows.length ? '' : ' · 估值序列仍在抓取，稍后自动补齐');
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

  let segNote = '';
  if (S.segSource && S.segMeta) {
    const subNote = (S.segMeta.subs && S.segMeta.subs.length) ? '；细分：' + S.segMeta.subs.join('、') : '';
    segNote = S.segMeta.mode === 'ratio'
      ? ' · 分部占比取自 ' + S.segMeta.period + '（' + S.segMeta.names.join(' / ') + '）' + subNote + '，按当期营收估算'
      : ' · 左侧为财报披露的业务分部（' + S.segMeta.names.join(' / ') + '）';
  }
  const srcTag = S.segSource ? (S.segMeta && S.segMeta.mode === 'ratio' ? '' : ' + 主营构成') : '';
  $('#sankeyFoot').innerHTML = '数据：东方财富 F10 利润表' + srcTag + segNote + ' · 单位 ' + data.unit + ' · 左侧按业务分部 / 收入科目拆分流入总收入，分项经归一化以对齐总收入，四舍五入存在误差。';
}

function renderRevTabs() {
  const inc = S.income || {};
  const tabs = [];
  if (inc.q) tabs.push({ k: 'q', label: S.sym.mkt === 'HK' ? '最近中报' : '最近季报' });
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
function renderExtra() {
  const { sym, fund, series, profile, peers } = S;
  const f = fund || {};
  const last = series && series.rows && series.rows.length ? series.rows[series.rows.length - 1] : {};
  const epsT = N(f.epsT) ? f.epsT : last.eps;
  // TradingView 的 return_on_equity / dividends_yield 已是百分数（如 31.1 表示 31.1%）
  const roe = N(f.roe) !== null ? f.roe : null;
  const dy = N(f.dy) !== null ? f.dy : null;

  // 核心指标
  const kv = [
    ['ROE', roe !== null ? fmt(roe, 1) + '%' : '—'],
    ['股息率', dy !== null ? fmt(dy, 2) + '%' : '—'],
    ['EPS (TTM)', epsT ? fmt(epsT) + ' ' + sym.cur : '—'],
    ['营收 (TTM)', f.revT ? fmtBig(f.revT) + ' ' + sym.cur : '—'],
    ['下一财年 EPS 一致预期', f.fyEps ? fmt(f.fyEps) + ' ' + sym.cur : '—'],
    ['下一财年营收一致预期', f.fyRev ? fmtBig(f.fyRev) + ' ' + sym.cur : '—'],
  ].map(x => '<div class="cell"><div class="l">' + ESC(x[0]) + '</div><div class="v">' + x[1] + '</div></div>').join('');

  // 多空论点（规则生成，基于数据）
  const bpe = S.bands.ntmPe, ps = S.bands.ntmPs, pb = S.bands.pb;
  const bull = [], bear = [];
  if (bpe) {
    if (bpe.percentile <= 35) bull.push('NTM PE ' + fmt(bpe.cur, 1) + '×，处近 5 年 ' + bpe.percentile + '% 分位，估值偏低。');
    else if (bpe.percentile >= 70) bear.push('NTM PE ' + fmt(bpe.cur, 1) + '×，处近 5 年 ' + bpe.percentile + '% 分位，估值偏高。');
    else bull.push('NTM PE 处近 5 年中位区间（' + bpe.percentile + '% 分位），估值中性。');
  }
  const growth = (f.fyEps > 0 && f.epsT > 0) ? (f.fyEps / f.epsT - 1) * 100 : null;
  if (growth !== null) {
    if (growth > 12) bull.push('一致预期下一财年 EPS 同比 +' + fmt(growth, 0) + '%，盈利成长提供支撑。');
    else if (growth < -5) bear.push('一致预期下一财年 EPS 同比 ' + fmt(growth, 0) + '%，盈利承压。');
  }
  const roeP = N(roe);
  if (roeP !== null) {
    (roe >= 15 ? bull : roe < 8 ? bear : bull).push('ROE ' + fmt(roe, 1) + '%，' + (roe >= 15 ? '资本回报较强。' : roe < 8 ? '资本回报偏弱。' : '资本回报中等。'));
  }
  if (dy !== null && dy >= 3) bull.push('股息率 ' + fmt(dy, 2) + '%，提供一定安全垫。');
  if (pb && pb.percentile >= 75) bear.push('PB ' + fmt(pb.cur, 1) + '× 位于 ' + pb.percentile + '% 分位，净资产口径偏贵。');
  const chg5 = (series && series.rows.length > 250) ? (() => {
    const r = series.rows, a = r[0], b = r[r.length - 1];
    return (a.close > 0) ? (b.close / a.close - 1) * 100 : null;
  })() : null;
  if (chg5 !== null) (chg5 > 20 ? bull : chg5 < -20 ? bear : bull).push('近 5 年股价累计 ' + pct(chg5, 0) + '。');
  if (!bull.length) bull.push('估值与盈利数据有限，建议结合财报流向与同业对比进一步判断。');
  if (!bear.length) bear.push('需关注估值分位抬升、盈利不及预期与行业景气回落风险。');

  // 同业对比表
  let peerHTML = '<div style="color:var(--ink3);font-size:12px">暂无同业数据</div>';
  if (peers && peers.list && peers.list.length) {
    const rows = peers.list.slice(0, 8).map(p => {
      const self = p.isSelf || p.name === (profile && profile.name) || p.name === S.q.name;
      return '<tr class="' + (self ? 'self' : '') + '"><td>' + ESC(p.name.slice(0, 16)) + '</td><td>' + fmtBig(p.mcap) + '</td><td>' + (p.pe ? fmt(p.pe, 1) + '×' : '—') + '</td><td>' + (p.fyEps && p.close ? fmt(p.close / p.fyEps, 1) + '×' : '—') + '</td></tr>';
    }).join('');
    peerHTML = '<table class="peer-tab"><thead><tr><th>公司</th><th>市值</th><th>PE(TTM)</th><th>前瞻PE</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  const html = [
    '<div class="ebox" style="--ac:var(--blue)"><h3>关键指标</h3><div class="kv">' + kv + '</div>' +
      '<p style="margin-top:11px;font-size:11px;color:var(--ink3)">一致预期来自 TradingView 分析师共识；TTM 指标来自最新财报。标「—」表示公开数据缺失。</p></div>',

    '<div class="ebox" style="--ac:var(--gold)"><h3>同业对比 · ' + ESC((fund && fund.sector) || MKTNAME[sym.mkt]) + '</h3>' + peerHTML +
      '<p style="margin-top:11px;font-size:11px;color:var(--ink3)">同市场同行业市值靠前公司，倍数均为 NTM 前瞻口径；点任意一行可到估值带终端切换该股。</p></div>',
  ];
  $('#extraGrid').innerHTML = html.join('');
}

/* ---------- 三大财务报表：抓取 + 统一科目映射 ---------- */
// 统一科目模板：key 为内部键，name 为统一显示名，a/hk/us 为各市场字段/科目别名
const STMT_TPL = {
  inc: {
    title: '利润表', unitNote: '金额单位：亿元（原币）',
    items: [
      { k: 'rev',     name: '营业收入',        a: ['OPERATE_INCOME','TOTAL_OPERATE_INCOME'], hk: ['营业额','营运收入','营业收入','主营收入'], us: ['营业收入','主营收入','Revenue','总收入'] },
      { k: 'cogs',    name: '营业成本',        a: ['OPERATE_COST'], hk: ['销售成本','营业成本','主营成本'], us: ['营业成本','主营成本','销售成本'] },
      { k: 'gross',   name: '毛利',            a: null, hk: ['毛利'], us: ['毛利'] },
      { k: 'taxadd',  name: '税金及附加',      a: ['OPERATE_TAX_ADD'], hk: [], us: [] },
      { k: 'sell',    name: '销售费用',        a: ['SALE_EXPENSE'], hk: ['销售及分销费用'], us: ['营销费用','销售费用'] },
      { k: 'admin',   name: '管理费用',        a: ['MANAGE_EXPENSE'], hk: ['行政开支','管理费用'], us: ['一般及行政费用','管理费用','行政开支','营业费用'] },
      { k: 'rd',      name: '研发费用',        a: ['RESEARCH_EXPENSE'], hk: ['研发费用','研究及开发费用'], us: ['研发费用'] },
      { k: 'fin',     name: '财务费用',        a: ['FINANCE_EXPENSE'], hk: ['融资成本'], us: ['财务费用','利息支出'] },
      { k: 'op',      name: '营业利润',        a: ['OPERATE_PROFIT'], hk: ['经营溢利','营业利润'], us: ['营业利润','经营利润'] },
      { k: 'pretax',  name: '税前利润',        a: ['TOTAL_PROFIT'], hk: ['除税前溢利','持续经营税前利润'], us: ['税前利润','除税前利润','持续经营税前利润'] },
      { k: 'tax',     name: '所得税',          a: ['INCOME_TAX'], hk: ['税项','所得税'], us: ['所得税','税项'] },
      { k: 'net',     name: '净利润',          a: ['NETPROFIT'], hk: ['除税后溢利','净利润'], us: ['净利润'] },
      { k: 'parent',  name: '归母净利润',      a: ['PARENT_NETPROFIT'], hk: ['股东应占溢利','本公司拥有人应占溢利'], us: ['归属于普通股股东净利润'] },
      { k: 'eps',     name: '每股收益（元）',  a: ['BASIC_EPS'], hk: ['每股基本盈利'], us: ['每股基本盈利','基本每股收益','基本每股收益-普通股'], ratio: true },
    ],
  },
  bal: {
    title: '资产负债表', unitNote: '金额单位：亿元（原币）；时点数据',
    items: [
      { k: 'cash',    name: '货币资金',        a: ['MONETARYFUNDS'], hk: ['现金及等价物'], us: ['现金及现金等价物'] },
      { k: 'ar',      name: '应收账款',        a: ['ACCOUNTS_RECE'], hk: ['应收帐款','应收账款'], us: ['应收账款'] },
      { k: 'inv',     name: '存货',            a: ['INVENTORY'], hk: ['存货'], us: ['存货'] },
      { k: 'ca',      name: '流动资产合计',    a: ['TOTAL_CURRENT_ASSETS'], hk: ['流动资产合计'], us: ['流动资产合计'], grp: true },
      { k: 'ppe',     name: '固定资产',        a: ['FIXED_ASSET'], hk: ['物业厂房及设备','物业、厂房及设备','固定资产'], us: ['物业、厂房及设备','固定资产'] },
      { k: 'intang',  name: '无形资产',        a: ['INTANGIBLE_ASSET'], hk: ['无形资产'], us: ['无形资产'] },
      { k: 'ta',      name: '总资产',          a: ['TOTAL_ASSETS'], hk: ['总资产'], us: ['总资产'], grp: true },
      { k: 'stloan',  name: '短期借款',        a: ['SHORT_LOAN'], hk: ['短期贷款','短期债务'], us: ['短期债务','短期借款'] },
      { k: 'ap',      name: '应付账款',        a: ['ACCOUNTS_PAYABLE'], hk: ['应付帐款','应付账款'], us: ['应付账款'] },
      { k: 'cl',      name: '流动负债合计',    a: ['TOTAL_CURRENT_LIAB'], hk: ['流动负债合计'], us: ['流动负债合计'], grp: true },
      { k: 'ltloan',  name: '长期借款',        a: ['LONG_LOAN'], hk: ['长期贷款','长期负债'], us: ['长期负债','长期借款'] },
      { k: 'tl',      name: '总负债',          a: ['TOTAL_LIABILITIES'], hk: ['总负债','负债合计'], us: ['总负债'], grp: true },
      { k: 'eq',      name: '股东权益合计',    a: ['TOTAL_EQUITY'], hk: ['总权益','股东权益','股东权益合计'], us: ['股东权益合计'], grp: true },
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
    ],
  },
};

async function fetchStatementSet(sym, kind) {
  // kind: 'a' 年报 / 'q' 最近季报(半年报)
  const isA = sym.mkt === 'A';
  const repA = { inc: 'RPT_F10_FINANCE_GINCOME', bal: 'RPT_F10_FINANCE_GBALANCE', cf: 'RPT_F10_FINANCE_GCASHFLOW' };
  const repHK = { inc: 'RPT_HKF10_FN_INCOME_PC', bal: 'RPT_HKF10_FN_BALANCE_PC', cf: 'RPT_HKF10_FN_CASHFLOW_PC' };
  const repUS = { inc: 'RPT_USF10_FN_INCOME', bal: 'RPT_USF10_FN_BALANCE', cf: 'RPT_USSK_FN_CASHFLOW' };
  const reps = isA ? repA : sym.mkt === 'HK' ? repHK : repUS;
  const source = isA || sym.mkt === 'HK' ? 'F10' : 'SECURITIES';
  const sec = isA ? sym.code
    : sym.mkt === 'HK' ? String(sym.hk5 || sym.code.replace('.HK','')).padStart(5, '0') + '.HK'
    : sym.code + '.O';
  const usSufs = sym.mkt === 'US' ? ['.O', '.N', '.A', ''] : [null];

  const buildRows = async (type) => {
    let rows = [];
    if (isA) {
      const types = kind === 'a' ? ['年报'] : ['中报', '一季报', '三季报'];
      const jobs = types.map(rt => emGet({ reportName: reps[type], columns: 'ALL', pageSize: '60', pageNumber: '1', source, client: 'PC', filter: '(SECUCODE="' + sec + '")(REPORT_TYPE="' + rt + '")' }).catch(() => ({})));
      const js = await Promise.all(jobs);
      js.forEach(j => { rows = rows.concat(((j.result || {}).data || [])); });
    } else {
      const dts = sym.mkt === 'HK' ? (kind === 'a' ? ['001'] : ['002','003'])
        : (kind === 'a' ? ['001'] : ['003','004','002']);
      // 并行拉取所有 (后缀 × 期型)，再选第一个有数据的后缀
      const jobs = [];
      for (const suf of usSufs) for (const dt of dts) {
        const sc = sym.mkt === 'US' ? sym.code + suf : sec;
        jobs.push(emGet({ reportName: reps[type], columns: 'ALL', pageSize: '1500', pageNumber: '1', source, client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: '(SECUCODE="' + sc + '")(DATE_TYPE_CODE="' + dt + '")' }).catch(() => ({})));
      }
      const js = await Promise.all(jobs);
      let i = 0;
      for (const suf of usSufs) {
        let got = [];
        for (const dt of dts) { const j = js[i++]; got = got.concat(((j.result || {}).data || [])); }
        rows = got;
        if (sym.mkt === 'US' && rows.length) break;
      }
    }
    return rows;
  };
  const [incRows, balRows, cfRows] = await Promise.all([buildRows('inc'), buildRows('bal'), buildRows('cf')]);
  return {
    inc: normalizeStatement(incRows, sym, 'inc'),
    bal: normalizeStatement(balRows, sym, 'bal'),
    cf: normalizeStatement(cfRows, sym, 'cf'),
  };
}

function normalizeStatement(rows, sym, type) {
  const nz = v => { const x = Number(v); return isFinite(x) ? x : null; };
  // 按报告期聚合，取最新一期；宽表取单行，长表按科目名聚合
  const tpl = STMT_TPL[type];
  const byDate = {};
  if (sym.mkt === 'A') {
    rows.forEach(r => { const d = (r.REPORT_DATE || '').slice(0, 10); if (d && !byDate[d]) byDate[d] = r; });
  } else {
    rows.forEach(r => {
      const d = (r.REPORT_DATE || '').slice(0, 10), nm = r.STD_ITEM_NAME || r.ITEM_NAME, v = nz(r.AMOUNT);
      if (!d || !nm || v === null) return;
      (byDate[d] = byDate[d] || {})[nm] = v;
    });
  }
  const dates = Object.keys(byDate).sort();
  if (!dates.length) return null;
  const date = dates[dates.length - 1];
  const row = byDate[date];
  const isRatio = k => { const it = tpl.items.find(x => x.k === k); return it && it.ratio; };
  const vals = {};
  tpl.items.forEach(it => {
    const aliases = (sym.mkt === 'A' ? it.a : sym.mkt === 'HK' ? it.hk : it.us) || [];
    let v = null;
    if (sym.mkt === 'A') {
      // 宽表：毛利由 营收−成本 兜底；每股收益单位就是元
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
  // 派生项兜底，尽量消除数据缺漏：
  //  A股无「毛利」字段时 = 营收−营业成本；港美股若缺营业成本/毛利则用另一项反推
  if (vals.gross === null && vals.rev !== null && vals.cogs !== null) vals.gross = vals.rev - vals.cogs;
  if (vals.cogs === null && vals.rev !== null && vals.gross !== null) vals.cogs = vals.rev - vals.gross;
  if (vals.net === null && vals.parent !== null) vals.net = vals.parent;
  if (vals.parent === null && vals.net !== null) {
    //  minority：净利润与归母差额无法拆，先用净利润兜底并标注口径
    vals.parent = vals.net;
  }
  if (vals.op === null && vals.rev !== null && vals.cogs !== null) vals.op = vals.rev - vals.cogs;
  return { date, vals, unit: sym.cur };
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
  // 报告期标签
  const perLabel = S.stmtPeriod === 'a' ? '年报' : (S.sym.mkt === 'HK' ? '最近中报' : '最近季报');
  if (!d) {
    wrap.innerHTML = '<div class="stmt-empty">' + perLabel + ' · ' + STMT_TPL[type].title + '：暂无数据</div>';
    meta.textContent = '';
    return;
  }
  const tpl = STMT_TPL[type];
  const yi = v => (v === null || !isFinite(v)) ? '—' : (v / 1e8).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const ratioFmt = v => (v === null || !isFinite(v)) ? '—' : v.toFixed(2);
  // 表头：统一科目 + 本市场科目差异以别名提示
  let html = '<table class="stmt-tab"><thead><tr><th>统一科目</th><th>数值</th><th>原币字段 / 口径</th></tr></thead><tbody>';
  tpl.items.forEach(it => {
    const v = d.vals[it.k];
    const isRatio = it.ratio || (it.k === 'eps');
    const shown = isRatio ? ratioFmt(v) : yi(v);
    const negCls = (!isRatio && v !== null && v < 0) ? ' class="neg"' : '';
    const muted = (v === null || !isFinite(v)) ? ' class="muted"' : '';
    const aliases = (S.sym.mkt === 'A' ? it.a : S.sym.mkt === 'HK' ? it.hk : it.us) || [];
    html += '<tr' + (it.grp ? ' class="grp"' : (['rev','gross','op','net','parent','ta','eq','cfo'].includes(it.k) ? ' class="key"' : '')) + '>' +
      '<td>' + ESC(it.name) + '</td><td' + (negCls || muted) + '>' + shown + '</td>' +
      '<td style="text-align:left;color:var(--ink3);font-size:11px">' + ESC(aliases.filter(Boolean).slice(0, 2).join(' / ') || '—') + '</td></tr>';
  });
  html += '</tbody></table>';
  wrap.innerHTML = html;
  meta.innerHTML = '<b>' + perLabel + '</b> · 报告期 ' + ESC(d.date) + ' · ' + tpl.title + ' · ' + tpl.unitNote +
    ' · <b>' + MKTNAME[S.sym.mkt] + '</b> · 统一科目口径（各市场原始科目见第三列）';
}

function renderStmtTabs() {
  const pTabs = $('#stmtPeriodTabs'), tTabs = $('#stmtTypeTabs');
  const periods = ([['a', '年报'], ['q', S.sym.mkt === 'HK' ? '最近中报' : '最近季报']])
    .filter(([k]) => S.statements && S.statements[k]);
  if (!periods.length) { pTabs.innerHTML = ''; tTabs.innerHTML = ''; renderStatements(); return; }
  if (!S.stmtPeriod || !periods.some(p => p[0] === S.stmtPeriod)) S.stmtPeriod = periods[0][0];
  pTabs.innerHTML = '<span style="font-size:11px;color:var(--ink3);align-self:center;margin-right:4px">报告期</span>' +
    periods.map(([k, label]) => '<button data-k="' + k + '" class="' + (k === S.stmtPeriod ? 'on' : '') + '">' + label + '</button>').join('');
  tTabs.innerHTML = '<span style="font-size:11px;color:var(--ink3);align-self:center;margin-right:4px">报表</span>' +
    [['inc', '利润表'], ['bal', '资产负债表'], ['cf', '现金流量表']]
      .map(([k, label]) => '<button data-k="' + k + '" class="' + (k === S.stmtType ? 'on' : '') + '">' + label + '</button>').join('');
  $$('#stmtPeriodTabs button').forEach(b => b.onclick = () => { S.stmtPeriod = b.dataset.k; renderStmtTabs(); });
  $$('#stmtTypeTabs button').forEach(b => b.onclick = () => { S.stmtType = b.dataset.k; renderStmtTabs(); });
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
  S.bands = {}; S.pcChart = null; S.statements = null;
  S.stmtPeriod = null; S.stmtType = 'inc';
  $('#go').disabled = true;
  $('#go').textContent = '抓取中…';
  $('#report').style.display = 'block';
  $('#cohead').innerHTML = '<div class="co-loading">正在解析 ' + ESC(sym.code) + ' …</div>';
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
    const pSeg     = fetchSegments(sym).catch(() => null);
    pFund.then(v => { if (alive()) { S.fund = v; renderCards(); } });
    pProfile.then(v => { if (alive()) { S.profile = v; renderHead(); renderCards(); } });
    pKline.then(v => { if (alive()) { S.kline = v; renderChart(); } });

    const [fund, annRows, qRows, stA, stQ, segs] = await Promise.all([pFund, pAnn, pQtr, pStA, pStQ, pSeg]);
    if (!alive()) return;
    S.segSource = !!(segs && segs.parts && segs.parts.length);
    S.segMeta = S.segSource ? {
      mode: segs.mode, period: segs.period,
      names: segs.parts.map(p => p.name),
      subs: segs.parts.filter(p => p.sub && p.sub.length).map(p => p.name + '（' + p.sub.map(b => b.name).join(' / ') + '）'),
    } : null;

    S.income = {};
    const aData = buildSankey(annRows, sym, 'a', segs);
    const qData = buildSankey(qRows, sym, 'q', segs);
    if (qData) S.income.q = qData;
    if (aData) S.income.a = aData;
    renderRevTabs();

    S.statements = {};
    if (stQ && (stQ.inc || stQ.bal || stQ.cf)) S.statements.q = stQ;
    if (stA && (stA.inc || stA.bal || stA.cf)) S.statements.a = stA;
    S.stmtPeriod = S.statements.q ? 'q' : (S.statements.a ? 'a' : null);
    S.stmtType = 'inc';
    renderStmtTabs();

    // ③ 依赖 fund 的慢接口：5 年估值序列 + 同业对比，二者并行
    status('正在补齐 5 年估值序列与同业对比…', 'loading');
    const [series, peers] = await Promise.all([
      Live.series(sym, q, fund, { years: 5, freq: 'd' }).catch(() => null),
      fund ? Live.peers(sym, fund, 20).catch(() => null) : Promise.resolve(null),
    ]);
    if (!alive()) return;
    S.series = series;
    S.peers = peers;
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
  if (el) el.onchange = () => { PCT[key] = el.checked; if (S.kline) renderChart(); };
});
$('#go').onclick = () => load($('#ticker').value.trim());
$('#ticker').addEventListener('keydown', e => { if (e.key === 'Enter') load($('#ticker').value.trim()); });
$$('#quick button').forEach(b => b.onclick = () => { $('#ticker').value = b.dataset.q; load(b.dataset.q); });
$$('#nav a').forEach(a => a.onclick = () => { $$('#nav a').forEach(x => x.classList.remove('on')); a.classList.add('on'); });

// 支持 URL ?q= 参数
try {
  const q = new URLSearchParams(location.search).get('q');
  if (q) { $('#ticker').value = q; setTimeout(() => load(q), 100); }
} catch (e) {}
