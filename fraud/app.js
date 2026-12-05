/* ============ 财报质量与造假风险筛查 ============ */
const API = "https://datacenter.eastmoney.com/securities/api/data/v1/get";
const $ = (s) => document.querySelector(s);

/* ---------- 通用请求：CORS fetch，失败回退 JSONP ---------- */
let cbSeq = 0;
function jsonp(params) {
  return new Promise((resolve, reject) => {
    const cb = "emcb_" + (++cbSeq) + "_" + Date.now();
    const url = API + "?" + new URLSearchParams({ ...params, callback: cb }).toString();
    const s = document.createElement("script");
    const t = setTimeout(() => { cleanup(); reject(new Error("timeout")); }, 15000);
    function cleanup() { clearTimeout(t); s.remove(); delete window[cb]; }
    window[cb] = (d) => { cleanup(); resolve(d); };
    s.onerror = () => { cleanup(); reject(new Error("script error")); };
    s.src = url;
    document.head.appendChild(s);
  });
}
async function emGet(params) {
  try {
    const url = API + "?" + new URLSearchParams(params).toString();
    const r = await fetch(url, { mode: "cors" });
    if (!r.ok) throw new Error("http " + r.status);
    return await r.json();
  } catch (e) {
    return await jsonp(params);
  }
}

/* ---------- 代码解析 ---------- */
function parseCode(raw) {
  let s = (raw || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!s) return null;
  let m;
  if ((m = s.match(/^(\d{4,5})\.HK$/))) return { market: "HK", code: m[1].padStart(5, "0") };
  if ((m = s.match(/^HK(\d{4,5})$/))) return { market: "HK", code: m[1].padStart(5, "0") };
  if ((m = s.match(/^(\d{6})\.(SH|SZ|BJ)$/))) return { market: "A", code: m[1] };
  if ((m = s.match(/^(SH|SZ|BJ)(\d{6})$/))) return { market: "A", code: m[2] };
  if ((m = s.match(/^(\d{6})$/))) return { market: "A", code: m[1] };
  if ((m = s.match(/^(\d{4,5})$/))) return { market: "HK", code: m[1].padStart(5, "0") };
  if ((m = s.match(/^([A-Z][A-Z.\-]{0,6})$/))) return { market: "US", code: m[1] };
  return null;
}
const aSuffix = (c) => (c[0] === "6" ? "SH" : c[0] === "0" || c[0] === "3" ? "SZ" : "BJ");

/* ---------- 取数 ---------- */
async function fetchA(code) {
  const sec = code + "." + aSuffix(code);
  const reports = { bal: "RPT_F10_FINANCE_GBALANCE", inc: "RPT_F10_FINANCE_GINCOME", cf: "RPT_F10_FINANCE_GCASHFLOW" };
  const out = {};
  await Promise.all(Object.entries(reports).map(async ([k, rn]) => {
    const j = await emGet({
      reportName: rn, columns: "ALL", pageSize: "100", pageNumber: "1",
      source: "F10", client: "PC", filter: `(SECUCODE="${sec}")(REPORT_TYPE="年报")`
    });
    out[k] = ((j.result || {}).data || []).filter(x => (x.REPORT_DATE || "").slice(5, 10) === "12-31");
  }));
  const years = {};
  for (const r of out.bal) years[r.REPORT_DATE.slice(0, 4)] = Object.assign(years[r.REPORT_DATE.slice(0, 4)] || {}, { b: r });
  for (const r of out.inc) if (years[r.REPORT_DATE.slice(0, 4)]) years[r.REPORT_DATE.slice(0, 4)].i = r;
  for (const r of out.cf) if (years[r.REPORT_DATE.slice(0, 4)]) years[r.REPORT_DATE.slice(0, 4)].c = r;
  const res = {};
  for (const [y, v] of Object.entries(years)) {
    if (!v.b || !v.i || !v.c) continue;
    const b = v.b, i = v.i, c = v.c, g = (d, k) => (d && typeof d[k] === "number" ? d[k] : null);
    res[y] = {
      ta: g(b, "TOTAL_ASSETS"), ca: g(b, "TOTAL_CURRENT_ASSETS"), ppe: g(b, "FIXED_ASSET"),
      cash: g(b, "MONETARYFUNDS"), ar: g(b, "ACCOUNTS_RECE"), inv: g(b, "INVENTORY"),
      ap: g(b, "ACCOUNTS_PAYABLE"), equity: g(b, "TOTAL_EQUITY"), liab: g(b, "TOTAL_LIABILITIES"),
      goodwill: g(b, "GOODWILL") || 0, shares: g(b, "SHARE_CAPITAL"),
      debt: ["SHORT_LOAN", "LONG_LOAN", "BOND_PAYABLE", "LEASE_LIAB", "NONCURRENT_LIAB_1YEAR"]
        .reduce((s, k) => s + (g(b, k) || 0), 0),
      rev: g(i, "OPERATE_INCOME"), cogs: g(i, "OPERATE_COST"),
      sga: (g(i, "SALE_EXPENSE") || 0) + (g(i, "MANAGE_EXPENSE") || 0),
      ni: g(i, "PARENT_NETPROFIT"), tax: g(i, "INCOME_TAX"), pretax: g(i, "TOTAL_PROFIT"),
      intinc: g(i, "FE_INTEREST_INCOME"),
      cfo: g(c, "NETCASH_OPERATE"), capex: g(c, "CONSTRUCT_LONG_ASSET"),
      dep: g(c, "FA_IR_DEPR") || g(c, "IR_DEPR")
    };
  }
  return res;
}

async function fetchLong(reportName, secucode, source, extra) {
  const j = await emGet({
    reportName, columns: "ALL", pageSize: "500", pageNumber: "1",
    source: source || "F10", client: "PC",
    sortColumns: "REPORT_DATE", sortTypes: "-1",
    filter: `(SECUCODE="${secucode}")` + (extra || "")
  });
  const rows = (j.result || {}).data || [];
  const byDate = {};
  for (const r of rows) {
    const d = (r.REPORT_DATE || "").slice(0, 10);
    const nm = r.STD_ITEM_NAME || r.ITEM_NAME;
    const v = r.AMOUNT;
    if (!d || !nm || v == null) continue;
    (byDate[d] = byDate[d] || {})[nm] = v;
  }
  // 以“科目数最多”的日期作为年报基准
  const dates = Object.keys(byDate);
  const maxItems = Math.max(...dates.map(d => Object.keys(byDate[d]).length), 0);
  const annual = dates.filter(d => Object.keys(byDate[d]).length >= maxItems * 0.8).sort().reverse();
  return { byDate, annual };
}

async function fetchHK(code) {
  const sec = code.padStart(5, "0") + ".HK";
  const [b, i, c] = await Promise.all([
    fetchLong("RPT_HKF10_FN_BALANCE_PC", sec, "F10", '(DATE_TYPE_CODE="001")'),
    fetchLong("RPT_HKF10_FN_INCOME_PC", sec, "F10", '(DATE_TYPE_CODE="001")'),
    fetchLong("RPT_HKF10_FN_CASHFLOW_PC", sec, "F10", '(DATE_TYPE_CODE="001")')
  ]);
  const res = {};
  for (const d of b.annual) {
    const bb = b.byDate[d] || {}, ii = i.byDate[d] || {}, cc = c.byDate[d] || {};
    const g = (o, k) => (typeof o[k] === "number" ? o[k] : null);
    const rev = g(ii, "营业额"), gp = g(ii, "毛利");
    res[d.slice(0, 4)] = {
      ta: g(bb, "总资产"), ca: g(bb, "流动资产合计"), ppe: g(bb, "物业厂房及设备"),
      cash: (g(bb, "现金及等价物") || 0) + (g(bb, "短期存款") || 0),
      ar: g(bb, "应收帐款"), inv: g(bb, "存货"), ap: g(bb, "应付帐款"),
      equity: g(bb, "股东权益"), liab: g(bb, "总负债"), goodwill: g(bb, "无形资产") || 0,
      shares: g(bb, "股本"),
      debt: ["短期贷款", "长期贷款", "应付票据"].reduce((s, k) => s + (g(bb, k) || 0), 0),
      rev, cogs: rev != null && gp != null ? rev - gp : null,
      sga: (g(ii, "销售及分销费用") || 0) + (g(ii, "行政开支") || 0),
      ni: g(ii, "股东应占溢利"), tax: g(ii, "税项"), pretax: g(ii, "除税前溢利"),
      intinc: g(ii, "利息收入"),
      cfo: g(cc, "经营业务现金净额"), capex: g(cc, "购建固定资产"), dep: g(cc, "加:折旧及摊销")
    };
  }
  return res;
}

async function fetchUS(code) {
  const sec = code.includes(".") ? code : code + ".O";
  let b, i, c;
  try {
    [b, i, c] = await Promise.all([
      fetchLong("RPT_USF10_FN_BALANCE", sec, "SECURITIES", '(REPORT_TYPE="年报")'),
      fetchLong("RPT_USF10_FN_INCOME", sec, "SECURITIES", '(REPORT_TYPE="年报")'),
      fetchLong("RPT_USSK_FN_CASHFLOW", sec, "SECURITIES", '(REPORT_TYPE="年报")')
    ]);
  } catch (e) {
    [b, i, c] = await Promise.all([
      fetchLong("RPT_USF10_FN_BALANCE", code + ".N", "SECURITIES", '(REPORT_TYPE="年报")'),
      fetchLong("RPT_USF10_FN_INCOME", code + ".N", "SECURITIES", '(REPORT_TYPE="年报")'),
      fetchLong("RPT_USSK_FN_CASHFLOW", code + ".N", "SECURITIES", '(REPORT_TYPE="年报")')
    ]);
  }
  const res = {};
  for (const d of b.annual) {
    const bb = b.byDate[d] || {}, ii = i.byDate[d] || {}, cc = c.byDate[d] || {};
    const g = (o, k) => (typeof o[k] === "number" ? o[k] : null);
    res[d.slice(0, 4)] = {
      ta: g(bb, "总资产"), ca: g(bb, "流动资产合计"), ppe: g(bb, "物业、厂房及设备"),
      cash: (g(bb, "现金及现金等价物") || 0) + (g(bb, "短期投资") || 0),
      ar: g(bb, "应收账款"), inv: g(bb, "存货"), ap: g(bb, "应付账款"),
      equity: g(bb, "股东权益合计"), liab: g(bb, "总负债"), goodwill: g(bb, "商誉") || 0,
      shares: g(bb, "普通股"),
      debt: (g(bb, "短期债务") || 0) + (g(bb, "长期负债") || 0),
      rev: g(ii, "营业收入"), cogs: g(ii, "营业成本"),
      sga: (g(ii, "营销费用") || 0) + (g(ii, "营业费用") || 0),
      ni: g(ii, "净利润"), tax: g(ii, "所得税"), pretax: g(ii, "持续经营税前利润"),
      intinc: g(ii, "利息收入"),
      cfo: g(cc, "经营活动产生的现金流量净额"), capex: g(cc, "购买固定资产"), dep: g(cc, "折旧及摊销")
    };
  }
  return res;
}

/* ---------- 指标计算 ---------- */
const dv = (a, b) => (a == null || b == null || b === 0 ? null : a / b);
const nz = (x) => (x == null ? 0 : x);

function computeAll(yearsMap) {
  const ys = Object.keys(yearsMap).sort();
  if (ys.length < 2) return null;
  const t = yearsMap[ys[ys.length - 1]], p = yearsMap[ys[ys.length - 2]];
  const ta = t.ta, pta = p.ta;
  const gm = dv(t.rev != null && t.cogs != null ? t.rev - t.cogs : null, t.rev);
  const gmp = dv(p.rev != null && p.cogs != null ? p.rev - p.cogs : null, p.rev);
  const lev = dv(t.debt, ta), levp = dv(p.debt, pta);
  const dsri = dv(dv(t.ar, t.rev), dv(p.ar, p.rev));
  const gmi = dv(gmp, gm);
  const aq = ta ? 1 - (nz(t.ca) + nz(t.ppe)) / ta : null;
  const aqp = pta ? 1 - (nz(p.ca) + nz(p.ppe)) / pta : null;
  const aqi = dv(aq, aqp);
  const sgi = dv(t.rev, p.rev);
  const depi = dv(dv(p.dep, p.ppe), dv(t.dep, t.ppe));
  const sgai = dv(dv(t.sga, t.rev), dv(p.sga, p.rev));
  const tata = ta ? (nz(t.ni) - nz(t.cfo)) / ta : null;
  const roa = dv(t.ni, ta), roap = dv(p.ni, pta);
  const croa = dv(t.cfo, ta), croap = dv(p.cfo, pta);
  const cr = dv(t.ca, t.liab), crp = dv(p.ca, p.liab);
  const at = dv(t.rev, ta), atp = dv(p.rev, pta);

  const M = -4.84 + 0.920 * (dsri || 1) + 0.528 * (gmi || 1) + 0.404 * (aqi || 1) + 0.892 * (sgi || 1)
    + 0.115 * (depi || 1) - 0.172 * (sgai || 1) + 4.679 * (tata || 0) - 0.327 * (lev || 0);

  const f = [
    (roa || 0) > 0 ? 1 : 0,
    (t.cfo || 0) > 0 ? 1 : 0,
    roa != null && roap != null && roa > roap ? 1 : 0,
    croa != null && roa != null && croa > roa ? 1 : 0,
    lev != null && levp != null && lev < levp ? 1 : 0,
    cr != null && crp != null && cr > crp ? 1 : 0,
    t.shares != null && p.shares != null && t.shares <= p.shares * 1.001 ? 1 : 0,
    gm != null && gmp != null && gm > gmp ? 1 : 0,
    at != null && atp != null && at > atp ? 1 : 0
  ];
  const avgCash = ((t.cash || 0) + (p.cash || 0)) / 2;
  return {
    year: ys[ys.length - 1], raw: t, prev: p,
    m: { dsri, gmi, aqi, sgi, depi, sgai, lvgi: dv(lev, levp), tata, total: M },
    f: { items: f, total: f.reduce((a, b) => a + b, 0) },
    roa, cfo_ta: croa, cash_ta: dv(t.cash, ta), debt_ta: lev, gw_eq: dv(t.goodwill, t.equity),
    curr: cr, net_margin: dv(t.ni, t.rev), rev_g: dv(t.rev, p.rev) ? t.rev / p.rev - 1 : null,
    ar_days: dv(t.ar, t.rev) != null ? (t.ar / t.rev) * 365 : null,
    inv_days: dv(t.inv, t.cogs) != null ? (t.inv / t.cogs) * 365 : null,
    int_yield: dv(t.intinc, avgCash), log_ta: ta ? Math.log(ta) : null,
    neg_eq: t.equity != null && t.equity < 0 ? 1 : 0,
    accrual: tata, cfo_ni: t.ni && t.ni > 0 ? dv(t.cfo, t.ni) : null,
    sga_ratio: dv(t.sga, t.rev), tax_rate: dv(t.tax, t.pretax)
  };
}

/* ---------- 模型打分 ---------- */
let MODEL = null;
function modelScore(m, market) {
  const cfg = MODEL && MODEL[market];
  if (!cfg) return null;
  let z = cfg.intercept, drivers = [];
  const GET = {
    mscore: x => x.m.total, fscore: x => x.f.total, tata: x => x.accrual,
    dsri: x => x.m.dsri, sgi: x => x.m.sgi, lvgi: x => x.m.lvgi,
    cash_ta: x => x.cash_ta, debt_ta: x => x.debt_ta, gw_eq: x => x.gw_eq,
    roa: x => x.roa, rev_g: x => x.rev_g, log_ta: x => x.log_ta,
    neg_eq: x => x.neg_eq, ar_days: x => x.ar_days, cfo_ta: x => x.cfo_ta
  };
  cfg.features.forEach((name, i) => {
    let v = (GET[name] || (x => x[name]))(m);
    if (v == null || !isFinite(v)) v = cfg.median[i];
    v = Math.max(cfg.clip[name][0], Math.min(cfg.clip[name][1], v));
    const x = (v - cfg.mean[i]) / cfg.std[i];
    z += cfg.coef[i] * x;
    drivers.push({ name: (cfg.nice && cfg.nice[i]) || name, contrib: cfg.coef[i] * x, value: v });
  });
  const prior = cfg.base_rate;
  const zc = z + Math.log(prior / (1 - prior));
  const p = 1 / (1 + Math.exp(-zc));
  drivers.sort((a, b) => Math.abs(b.contrib) - Math.abs(a.contrib));
  return { prob: p, score: Math.round(p * 100), drivers };
}

/* ---------- 行业同业 ---------- */
let PEERS = null;
async function loadPeers() {
  if (PEERS) return PEERS;
  const r = await fetch("peers.json");
  PEERS = await r.json();
  return PEERS;
}
function pickPeers(market, code, industry, mcap) {
  const list = (PEERS[market] || []).filter(x => x.code !== code && (!industry || x.industry === industry));
  if (!list.length) return [];
  if (mcap) list.sort((a, b) => Math.abs(a.mcap - mcap) - Math.abs(b.mcap - mcap));
  else list.sort((a, b) => b.mcap - a.mcap);
  return list.slice(0, 5);
}
