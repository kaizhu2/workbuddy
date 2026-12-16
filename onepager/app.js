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
  bands: {}, revTab: null,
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

/* ---------- 公司概况：员工数 / 总部 ---------- */
async function fetchProfile(sym) {
  const out = { employees: null, address: null, hq: null, desc: null, name: null, found: null };
  // TradingView 兜底：员工数 + 国家 + 简介（仅填未被东财资料覆盖的字段）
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
      if (!out.employees && d[0] > 0) out.employees = d[0];
      if (!out.hq && d[1]) out.hq = d[1];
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
      // 美股后缀尝试
      if (!row && sym.mkt === 'US') {
        for (const suf of ['.N', '.A', '']) {
          j = await emGet({ reportName: rn, columns: 'ALL', pageSize: '2', pageNumber: '1', source, client: 'PC', filter: '(SECUCODE="' + sym.code + suf + '")' });
          row = ((j.result || {}).data || [])[0];
          if (row) break;
        }
      }
      if (!row) return;
      if (row.EMP_NUM > 0) out.employees = row.EMP_NUM;
      out.address = row.ADDRESS || null;
      out.name = row.SECURITY_NAME_ABBR || row.ORG_NAME || null;
      out.found = row.FOUND_DATE || row.LISTING_DATE || null;
      if (row.ORG_PROFILE) out.desc = row.ORG_PROFILE.trim();
      if (sym.mkt === 'A' && row.PROVINCE) out.hq = row.PROVINCE;
      if (sym.mkt === 'US' && row.COUNTRY) out.hq = row.COUNTRY.replace(/[一-龥]+/g, '').trim() || row.COUNTRY;
      // 港股/美股：从地址里抽取可读总部
      //  美股地址多为「街道, 城市, 州, 国家」，取后段城市/州更可读
      if (row.ADDRESS && (sym.mkt === 'HK' || sym.mkt === 'US')) {
        const first = String(row.ADDRESS).split(/[;；]/)[0].replace(/\s+/g, ' ').trim();
        if (sym.mkt === 'US' && first.includes(',')) {
          const parts = first.split(',').map(x => x.trim());
          out.hq = (parts.length >= 3 ? parts.slice(-3, -1) : parts.slice(-2)).join(', ');
        } else {
          out.hq = first.length > 30 ? first.slice(0, 30) : first;
        }
      }
    } catch (e) {}
  })();

  await Promise.all([tvTry, emTry]);
  // HQ：优先从地址里取可读位置
  if (out.address && !out.hq) out.hq = out.address.split(/[;；]/)[0].slice(0, 40);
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
    const amount = (v.amount > 0) ? v.amount / 1e8 : ((v.vol || 0) * r.close / 1e8);
    return { date: r.date, close: r.close, vol: v.vol || null, amount }; // 亿美元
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

function buildSankey(rawRows, sym, kind) {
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
    addSrc('主营业务收入', r.OPERATE_INCOME);
    addSrc('利息收入', r.INTEREST_INCOME);
    addSrc('手续费及佣金收入', r.FEE_COMMISSION_INCOME);
    addSrc('其他业务收入', r.OTHER_BUSINESS_INCOME);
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
    return finalize({
      company: S.profile && S.profile.name || sym.code, period: (r.REPORT_DATE_NAME || dates[dates.length - 1]) + (kind === 'q' ? '（累计）' : ''),
      cur, total, sources, cost, gross, opexList, oi,
      tax: pos(r.INCOME_TAX), net: pos(r.PARENT_NETPROFIT) || pos(r.NETPROFIT),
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
    addSrc('营业额', g('营业额', '主营业务收入'));
    addSrc('其他营业收入', g('其他营业收入'));
    addSrc('利息收入', g('利息收入'));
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
    return finalize({
      company: S.profile && S.profile.name || sym.code,
      period: dates[dates.length - 1] + (kind === 'q' ? '（中期）' : '（年报）'),
      cur, total, sources, cost, gross, opexList, oi,
      tax: pos(g('税项', '所得税')), net: pos(g('股东应占溢利', '本公司拥有人应占溢利', '净利润')),
      nonopInc: pos(g('应占联营公司溢利', '利息收入')), nonopExp: pos(g('融资成本')),
    });
  }

  // 美股
  const total = pos(g('营业收入', '主营收入', '总收入', 'Revenue'));
  if (!total) return null;
  const sources = [];
  const addSrc = (n, v) => { const x = pos(v); if (x) sources.push({ name: n, value: x }); };
  addSrc('主营收入', g('主营收入', '营业收入'));
  addSrc('其他收入', g('其他营业收入'));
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
  return finalize({
    company: S.profile && S.profile.name || sym.code,
    period: dates[dates.length - 1] + (kind === 'q' ? '（单季/累计）' : '（财年）'),
    cur, total, sources, cost, gross, opexList, oi,
    tax: pos(g('所得税', '税项')), net: pos(g('净利润', '归属于普通股股东净利润')),
    nonopInc: pos(g('其他收入')), nonopExp: pos(g('其他收入(支出)', '其他支出')),
  });
}

/* 归一化为可绘制的 Sankey 结构（保证各节点流入=流出） */
function finalize(d) {
  const unitMap = { CNY: '亿元', HKD: '亿港元', USD: '亿美元' };
  const unit = unitMap[d.cur] || '亿';
  const toYi = v => (v / 1e8);
  const total = toYi(d.total);
  const cost = toYi(d.cost);
  const gross = toYi(d.gross);
  let oi = N(d.oi) !== null ? toYi(Math.max(0, d.oi)) : Math.max(0, gross - d.opexList.reduce((a, b) => a + b.value, 0) / 1e8);
  if (oi > gross) oi = gross;
  let opexTotal = Math.max(0, gross - oi);
  const rawEx = d.opexList.map(x => ({ ...x, value: toYi(x.value) })).filter(x => x.value > 0);
  let sumEx = rawEx.reduce((a, b) => a + b.value, 0);
  let opexItems;
  if (sumEx > 0 && Math.abs(sumEx - opexTotal) / opexTotal < 0.35) {
    const k = opexTotal / sumEx;
    opexItems = rawEx.map(x => ({ name: x.name, value: +(x.value * k).toFixed(3) }));
  } else {
    opexItems = rawEx.slice();
    const rest = opexTotal - opexItems.reduce((a, b) => a + b.value, 0);
    if (rest > 0.001) opexItems.push({ name: '其他经营费用', value: +rest.toFixed(3) });
  }
  const net = d.net != null ? toYi(d.net) : Math.max(0, oi - (d.tax ? toYi(d.tax) : 0));
  const tax = d.tax ? toYi(d.tax) : 0;
  const below = [];
  if (tax > 0) below.push({ name: '所得税', value: +tax.toFixed(3), type: 'expense' });
  const gap = oi - net - below.reduce((a, b) => a + b.value, 0);
  if (gap > 0.001) below.push({ name: '其他支出 / 少数股东损益', value: +gap.toFixed(3), type: 'expense' });
  if (gap < -0.001 && (d.nonopInc || 0) > 0) below.push({ name: '其他收益', value: +Math.min(-gap, toYi(d.nonopInc)).toFixed(3), type: 'income' });

  const sources = d.sources.map(x => ({ ...x, value: +toYi(x.value).toFixed(3) })).filter(x => x.value > 0);
  const srcSum = sources.reduce((a, b) => a + b.value, 0);
  if (srcSum > 0) {
    const k = total / srcSum;
    sources.forEach(x => { x.value = +(x.value * k).toFixed(3); });
  } else sources.push({ name: '营业收入', value: +total.toFixed(3) });

  return {
    company: d.company, period: d.period, unit,
    total_revenue: +total.toFixed(3), cost_of_revenue: +cost.toFixed(3),
    gross_profit: +gross.toFixed(3), gross_margin_pct: total ? Math.round(gross / total * 100) : 0,
    operating_income: +oi.toFixed(3), operating_margin_pct: total ? Math.round(oi / total * 100) : 0,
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
    { l: '总部位置', v: hq ? ESC(String(hq).slice(0, 20)) : '—', s: hq ? ESC(String(hq).slice(0, 44)) : '公开资料未披露', ac: 'var(--down)', sm: true },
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

/* ---------- 价量 + 估值带图 ---------- */
function renderChart() {
  const { series, kline, sym } = S;
  if (!series || !series.rows || !kline || !kline.length) {
    $('#pcChart').innerHTML = '<div style="padding:40px;text-align:center;color:var(--ink3)">暂无可用的价量数据</div>';
    return;
  }
  const rows = series.rows;
  const peMap = new Map(rows.map(r => [r.date, r]));
  const dates = kline.map(r => r.date);
  const price = kline.map(r => r.close);
  const amountUnit = sym.mkt === 'A' ? '亿元' : sym.mkt === 'HK' ? '亿港元' : '亿美元';
  const amountScale = sym.mkt === 'A' ? 1e4 : sym.mkt === 'HK' ? 1e4 : 1e8;
  // A/HK kline.amount 为万元，US 为亿美元
  const amounts = kline.map(r => {
    if (sym.mkt === 'US') return +(r.amount || 0).toFixed(3);
    return +((r.amount || 0) / 1e4).toFixed(2); // 万元 -> 亿元
  });
  const pe = kline.map(r => { const s = peMap.get(r.date); return s && s.ntmPe != null ? +s.ntmPe.toFixed(2) : null; });

  // PE 均值 / ±1σ（近5年有效序列，剔除极端值避免 σ 被尾部拉爆）
  let peVals = rows.map(r => r.ntmPe).filter(v => N(v) !== null && v > 0 && v < 200).slice(-1300);
  if (peVals.length > 30) {
    const sorted = peVals.slice().sort((a, b) => a - b);
    const lo = sorted[Math.floor(sorted.length * 0.02)], hi = sorted[Math.floor(sorted.length * 0.98)];
    peVals = peVals.filter(v => v >= lo && v <= hi);
  }
  let peMean = null, peSd = null;
  if (peVals.length > 30) {
    peMean = peVals.reduce((a, b) => a + b, 0) / peVals.length;
    peSd = Math.sqrt(peVals.reduce((a, b) => a + (b - peMean) ** 2, 0) / peVals.length);
  }

  // 价格 PE 带：均值±1σ × 当期 NTM EPS
  const epsAt = new Map(rows.map(r => [r.date, (r.ntmPe > 0 && r.close > 0) ? r.close / r.ntmPe : null]));
  const bandUpper = kline.map(r => { const e = epsAt.get(r.date); return (e && peMean !== null) ? +((peMean + peSd) * e).toFixed(2) : null; });
  const bandLower = kline.map(r => { const e = epsAt.get(r.date); return (e && peMean !== null) ? +((peMean - peSd) * e).toFixed(2) : null; });

  $('#pcLegend').innerHTML =
    '<span><i style="background:#c8322b"></i>前复权股价</span>' +
    '<span><i style="background:#a9812f"></i>成交额（' + amountUnit + '）</span>' +
    '<span><i style="background:#5b4a8a"></i>NTM PE</span>' +
    '<span><i style="background:#2b5f8a;opacity:.35"></i>PE 均值 ±1σ 价格带</span>' +
    '<span style="color:var(--ink3)">' + dates[0] + ' — ' + dates[dates.length - 1] + ' · ' + kline.length + ' 个交易日</span>';

  const chart = echarts.init($('#pcChart'), null, { renderer: 'canvas' });
  const UP = '#c8322b', GOLD = '#a9812f', PURPLE = '#5b4a8a', INK3 = '#6b7580', LINE = '#e3e6ea';
  const opt = {
    animation: false,
    grid: [
      { left: 58, right: 62, top: 24, height: '48%' },
      { left: 58, right: 62, top: '62%', height: '18%' },
      { left: 58, right: 62, top: '84%', height: '12%' },
    ],
    axisPointer: { link: [{ xAxisIndex: 'all' }], label: { backgroundColor: '#3d4750' } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'cross' }, textStyle: { fontSize: 11.5 }, confine: true,
      formatter: p => {
        if (!p || !p.length) return '';
        const i = p[0].dataIndex;
        let s = '<b>' + dates[i] + '</b><br>股价 <b>' + fmt(price[i]) + ' ' + sym.cur + '</b><br>成交额 <b>' + fmt(amounts[i], 2) + ' ' + amountUnit + '</b>';
        if (pe[i] != null) s += '<br>NTM PE <b>' + fmt(pe[i], 2) + '×</b>';
        if (bandUpper[i] != null) s += '<br>PE带 ' + fmt(bandLower[i], 1) + ' – ' + fmt(bandUpper[i], 1);
        return s;
      } },
    xAxis: [
      { type: 'category', data: dates, gridIndex: 0, axisLabel: { show: false }, axisTick: { show: false }, axisLine: { lineStyle: { color: LINE } } },
      { type: 'category', data: dates, gridIndex: 1, axisLabel: { show: false }, axisTick: { show: false }, axisLine: { lineStyle: { color: LINE } } },
      { type: 'category', data: dates, gridIndex: 2, boundaryGap: false, axisLabel: { color: INK3, fontSize: 10, formatter: v => v.slice(2, 7) }, axisTick: { show: false }, axisLine: { lineStyle: { color: LINE } } },
    ],
    yAxis: [
      { type: 'value', gridIndex: 0, scale: true, position: 'left', axisLabel: { color: INK3, fontSize: 10 }, splitLine: { lineStyle: { color: '#f0f2f5' } } },
      { type: 'value', gridIndex: 0, scale: true, position: 'right', axisLabel: { color: PURPLE, fontSize: 10, formatter: '{value}×' }, splitLine: { show: false } },
      { type: 'value', gridIndex: 1, scale: true, axisLabel: { color: GOLD, fontSize: 10 }, splitLine: { lineStyle: { color: '#f0f2f5' } } },
      { type: 'value', gridIndex: 2, scale: true, axisLabel: { color: PURPLE, fontSize: 10, formatter: '{value}×' }, splitLine: { show: false } },
    ],
    dataZoom: [
      { type: 'inside', xAxisIndex: [0, 1, 2], start: 0, end: 100 },
      { type: 'slider', xAxisIndex: [0, 1, 2], bottom: 4, height: 16, start: 0, end: 100, borderColor: LINE, fillerColor: 'rgba(43,95,138,.12)', handleStyle: { color: '#2b5f8a' }, textStyle: { color: INK3, fontSize: 9 } },
    ],
    series: [
      { name: 'PE带上下轨', type: 'line', xAxisIndex: 0, yAxisIndex: 0, data: bandLower, lineStyle: { opacity: 0 }, symbol: 'none', stack: 'band', silent: true, areaStyle: { opacity: 0 } },
      { name: 'PE带区间', type: 'line', xAxisIndex: 0, yAxisIndex: 0, data: bandUpper.map((v, i) => v != null && bandLower[i] != null ? +(v - bandLower[i]).toFixed(3) : null), lineStyle: { opacity: 0 }, symbol: 'none', stack: 'band', areaStyle: { color: 'rgba(43,95,138,.13)' }, silent: true, tooltip: { show: false } },
      { name: '前复权股价', type: 'line', xAxisIndex: 0, yAxisIndex: 0, data: price, showSymbol: false, smooth: false, lineStyle: { color: UP, width: 1.8 }, z: 5 },
      { name: 'NTM PE', type: 'line', xAxisIndex: 0, yAxisIndex: 1, data: pe, showSymbol: false, connectNulls: true, lineStyle: { color: PURPLE, width: 1.3, opacity: .85 }, z: 4,
        markLine: peMean !== null ? { silent: true, symbol: 'none', label: { fontSize: 10, color: PURPLE, formatter: p => p.name + ' ' + fmt(p.value, 1) + '×' },
          data: [
            { yAxis: +(peMean + peSd).toFixed(2), name: 'μ+1σ', lineStyle: { color: PURPLE, type: 'dashed', opacity: .5, width: 1 } },
            { yAxis: +peMean.toFixed(2), name: 'μ', lineStyle: { color: PURPLE, type: 'dashed', opacity: .8, width: 1 } },
            { yAxis: +Math.max(0, peMean - peSd).toFixed(2), name: 'μ-1σ', lineStyle: { color: PURPLE, type: 'dashed', opacity: .5, width: 1 } },
          ] } : undefined },
      { name: '成交额', type: 'bar', xAxisIndex: 1, yAxisIndex: 2, data: amounts, barMaxWidth: 3,
        itemStyle: { color: p => { const i = p.dataIndex; return (i > 0 && price[i] >= price[i - 1]) ? 'rgba(200,50,43,.55)' : 'rgba(31,138,95,.55)'; } } },
      { name: 'NTM PE', type: 'line', xAxisIndex: 2, yAxisIndex: 3, data: pe, showSymbol: false, connectNulls: true, lineStyle: { color: PURPLE, width: 1.5 } },
    ],
  };
  chart.setOption(opt);
  window.addEventListener('resize', () => chart.resize());

  const bpe = S.bands.ntmPe;
  $('#pcFoot').innerHTML = '价格：' + (sym.mkt === 'US' ? '东财后复权归一化 / 新浪日线拆合股侦测' : '腾讯前复权（含拆合股与分红）') +
    ' · 成交额 = 成交量 × 前复权价估算（' + amountUnit + '）' +
    ' · PE 带 = 近5年 NTM PE 均值 ' + (peMean !== null ? fmt(peMean, 1) + '× ± ' + fmt(peSd, 1) + 'σ' : '—') +
    (bpe ? ' · 当前 PE ' + fmt(bpe.cur, 2) + '× 位于 ' + bpe.percentile + '% 分位' : '');
}

/* ---------- Sankey ---------- */
function buildSankeyGraph(data) {
  const nodes = [], links = [], idx = {};
  const add = (name, cat) => { if (idx[name] === undefined) { idx[name] = nodes.length; nodes.push({ name, category: cat }); } return idx[name]; };
  const rev = add('总收入', 'revenue');
  data.revenue_sources.forEach(s => { const n = add(s.name, 'source'); links.push({ source: n, target: rev, value: s.value }); });
  const cogs = add('营业成本', 'cost');
  const gp = add('毛利', 'profit');
  links.push({ source: rev, target: cogs, value: data.cost_of_revenue });
  links.push({ source: rev, target: gp, value: data.gross_profit });
  const oi = add('营业利润', 'profit');
  const op = add('营业费用合计', 'cost');
  const opexTotal = data.operating_expenses.reduce((a, b) => a + b.value, 0);
  links.push({ source: gp, target: op, value: opexTotal });
  links.push({ source: gp, target: oi, value: data.operating_income });
  data.operating_expenses.forEach(e => { const n = add(e.name, 'expense'); links.push({ source: op, target: n, value: e.value }); });
  const ni = add(data.net_income >= 0 ? '净利润' : '净亏损', data.net_income >= 0 ? 'net_income' : 'net_loss');
  data.below_operating.forEach(b => { const n = add(b.name, b.type === 'income' ? 'income' : 'cost'); links.push({ source: oi, target: n, value: b.value }); });
  links.push({ source: oi, target: ni, value: Math.abs(data.net_income) });

  const ann = {};
  const setA = (n, v, m) => { ann[n] = { value: v, margin: m }; };
  setA('总收入', fmt(data.total_revenue, 1), data.unit);
  ann['总收入'].unit = data.unit;
  setA('毛利', fmt(data.gross_profit, 1), data.gross_margin_pct + '% 毛利率');
  setA('营业利润', fmt(data.operating_income, 1), data.operating_margin_pct + '% 营业利润率');
  setA('净利润', fmt(Math.abs(data.net_income), 1), data.net_margin_pct + '% 净利率');
  setA('营业成本', fmt(data.cost_of_revenue, 1), '');
  setA('营业费用合计', fmt(opexTotal, 1), '');
  ann['营业成本'].unit = data.unit; ann['营业费用合计'].unit = data.unit;
  // 简化：统一在标签里带单位
  Object.keys(ann).forEach(k => { ann[k].unit = data.unit; });
  data.revenue_sources.forEach(s => { ann[s.name] = { value: fmt(s.value, 1), unit: data.unit }; });
  data.operating_expenses.forEach(e => { ann[e.name] = { value: fmt(e.value, 1), unit: data.unit }; });
  data.below_operating.forEach(b => { ann[b.name] = { value: fmt(b.value, 1), unit: data.unit }; });
  return { nodes, links, ann };
}

function renderSankey(data) {
  const host = $('#sankey');
  host.innerHTML = '';
  if (!data) { host.innerHTML = '<div style="padding:40px;text-align:center;color:var(--ink3)">该市场 / 期间暂无可用财报数据</div>'; return; }
  const g = buildSankeyGraph(data);
  const width = Math.max(host.clientWidth || 900, 900);
  const height = 560;
  const colors = {
    source: ['#2b5f8a', '#a9812f', '#5b4a8a', '#2f7d7a', '#c8322b', '#7a8b99', '#b5651d'],
    revenue: '#43A047', profit: '#66BB6A', cost: '#EF5350', expense: '#EF5350',
    segment_profit: '#66BB6A', net_income: '#2E7D32', net_loss: '#C62828', income: '#81C784', default: '#90A4AE',
  };
  let si = 0, ei = 0;
  g.nodes.forEach(n => { if (n.category === 'source') n.si = si++; if (n.category === 'expense') n.ei = ei++; });
  const color = n => {
    if (n.category === 'source') return colors.source[n.si % colors.source.length];
    if (n.category === 'expense') { const arr = ['#E53935', '#EF5350', '#F44336', '#E57373', '#EF9A9A', '#D32F2F']; return arr[n.ei % arr.length]; }
    return colors[n.category] || colors.default;
  };
  const svg = d3.select('#sankey').append('svg').attr('width', width).attr('height', height)
    .attr('viewBox', '0 0 ' + width + ' ' + height);
  const sankey = d3.sankey().nodeId(d => d.index).nodeWidth(20).nodePadding(20)
    .nodeAlign(d3.sankeyJustify).extent([[92, 34], [width - 118, height - 34]]);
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
    grp.append('text').attr('class', 'nm').attr('x', lx).attr('y', h / 2 - (a.value ? 9 : 0))
      .attr('text-anchor', anchor).attr('dominant-baseline', 'middle').text(d.name);
    if (a.value) grp.append('text').attr('class', 'vl').attr('x', lx).attr('y', h / 2 + 9)
      .attr('text-anchor', anchor).attr('dominant-baseline', 'middle').text(a.value + (a.unit || ''));
    if (a.margin) grp.append('text').attr('class', 'mg').attr('x', lx).attr('y', h / 2 + 23)
      .attr('text-anchor', anchor).attr('dominant-baseline', 'middle').text(a.margin);
  });
  node.on('mouseover', function (e, d) { const a = g.ann[d.name] || {}; tip.innerHTML = '<b>' + ESC(d.name) + '</b>' + (a.value ? '<br>' + a.value + ' ' + (a.unit || '') : '') + (a.margin ? '<br>' + a.margin : ''); tip.style.opacity = 1; })
    .on('mousemove', e => { tip.style.left = (e.pageX + 12) + 'px'; tip.style.top = (e.pageY - 26) + 'px'; })
    .on('mouseout', () => { tip.style.opacity = 0; });

  $('#sankeyFoot').innerHTML = '数据：东方财富 F10 利润表 · 单位 ' + data.unit + ' · 收入分项经归一化以对齐总收入，四舍五入存在误差 · 无分部披露时以单节点呈现。';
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

    '<div class="ebox" style="--ac:var(--up)"><h3>多空论点 · 基于估值与盈利</h3><div class="bullbear">' +
      '<div class="bb bull"><h4>▲ 多头逻辑</h4><ol>' + bull.slice(0, 5).map(x => '<li>' + ESC(x) + '</li>').join('') + '</ol></div>' +
      '<div class="bb bear"><h4>▼ 风险 / 空头</h4><ul>' + bear.slice(0, 5).map(x => '<li>' + ESC(x) + '</li>').join('') + '</ul></div>' +
      '</div><p style="margin-top:11px;font-size:11px;color:var(--ink3)">以上为规则化生成的研判提示，非投资建议；请结合财报流向与行业景气独立判断。</p></div>',

    '<div class="ebox" style="--ac:var(--gold)"><h3>同业对比 · ' + ESC((fund && fund.sector) || MKTNAME[sym.mkt]) + '</h3>' + peerHTML + '</div>',

    '<div class="ebox" style="--ac:var(--purple)"><h3>公司概况</h3>' +
      '<p>' + ESC(profile && profile.desc ? profile.desc.slice(0, 420) : '暂无公司简介。') + '</p>' +
      '<div class="kv" style="margin-top:8px">' +
        [['市场', MKTNAME[sym.mkt]], ['交易货币', sym.cur], ['员工数', profile && profile.employees ? fmtBig(profile.employees) + ' 人' : '—'], ['总部', profile && (profile.hq || profile.address) ? String(profile.hq || profile.address).slice(0, 18) : '—']]
          .map(x => '<div class="cell"><div class="l">' + x[0] + '</div><div class="v" style="font-size:13px">' + ESC(x[1]) + '</div></div>').join('') +
      '</div></div>',
  ];
  $('#extraGrid').innerHTML = html.join('');
}

/* ---------- 主流程 ---------- */
async function load(raw) {
  const sym = Live.parse(raw);
  if (!sym || sym.kind === 'index') {
    status('无法识别该代码。请用 6 位 A股代码 / 4–5 位港股代码 / 美股字母代码。', 'error');
    return;
  }
  $('#go').disabled = true;
  $('#go').textContent = '抓取中…';
  $('#report').style.display = 'none';
  status('正在解析代码并抓取实时行情…', 'loading');
  S.sym = sym;

  try {
    const q = await Live.quote(sym);
    if (!q || !q.price) throw new Error('未取到行情快照，请检查代码是否正确');
    S.q = q;
    status('行情已获取，正在抓取一致预期与估值序列…', 'loading');

    const fund = await Live.fundamentals(sym, q).catch(() => null);
    S.fund = fund;
    const series = await Live.series(sym, q, fund, { years: 5, freq: 'd' }).catch(() => null);
    S.series = series;

    status('正在抓取公司简介与复权价量…', 'loading');
    const [profile, kline] = await Promise.all([
      fetchProfile(sym),
      fetchChartKline(sym, q).catch(() => null),
    ]);
    S.profile = profile;
    S.kline = kline;

    // 估值分位
    const priceNow = q.price;
    S.bands = {};
    if (series && series.rows && series.rows.length) {
      const rows = series.rows;
      S.bands.ntmPe = Live.bandOf(rows, 'ntmPe', priceNow, 5);
      S.bands.pb = Live.bandOf(rows, 'pb', priceNow, 5);
      S.bands.ntmPs = Live.bandOf(rows, 'ntmPs', priceNow, 5);
    }

    status('正在抓取财报利润表…', 'loading');
    const [annRows, qRows] = await Promise.all([
      fetchIncomeAnnual(sym).catch(() => []),
      fetchIncomeQuarter(sym).catch(() => []),
    ]);
    S.income = {};
    const aData = buildSankey(annRows, sym, 'a');
    const qData = buildSankey(qRows, sym, 'q');
    if (qData) S.income.q = qData;
    if (aData) S.income.a = aData;

    status('正在抓取同业对比…', 'loading');
    S.peers = fund ? await Live.peers(sym, fund, 20).catch(() => null) : null;

    status(null);
    $('#report').style.display = 'block';
    renderHead();
    renderCards();
    renderChart();
    renderRevTabs();
    renderExtra();
    $('#genAt').textContent = new Date().toLocaleString('zh-CN', { hour12: false });
    $('#report').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    status('抓取失败：' + (e && e.message ? e.message : e) + '。请稍后重试或更换代码。', 'error');
  } finally {
    $('#go').disabled = false;
    $('#go').textContent = '展开透视 →';
  }
}

/* ---------- 事件绑定 ---------- */
$('#go').onclick = () => load($('#ticker').value.trim());
$('#ticker').addEventListener('keydown', e => { if (e.key === 'Enter') load($('#ticker').value.trim()); });
$$('#quick button').forEach(b => b.onclick = () => { $('#ticker').value = b.dataset.q; load(b.dataset.q); });
$$('#nav a').forEach(a => a.onclick = () => { $$('#nav a').forEach(x => x.classList.remove('on')); a.classList.add('on'); });

// 支持 URL ?q= 参数
try {
  const q = new URLSearchParams(location.search).get('q');
  if (q) { $('#ticker').value = q; setTimeout(() => load(q), 100); }
} catch (e) {}
