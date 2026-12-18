/* 个股解禁时间表 · stock.js
   输入 A股 / 港股 / 美股代码 → 生成该股全部解禁批次(历史+未来) + 走势图标线 */
(function () {
  "use strict";
  const DAY = 86400000;
  const FX = { hk: (window.L1Gov && window.L1Gov.fx && window.L1Gov.fx.HKDCNY) || 0.8563, us: (window.L1Gov && window.L1Gov.fx && window.L1Gov.fx.USDCNY) || 6.7017 };
  const CUR = { a: "¥", hk: "HK$", us: "$" };
  const MKT_NAME = { a: "A股", hk: "港股", us: "美股" };
  const LS_LAST = "lockup_stock_last";
  const HOLDER_HINT = {
    ipo_holder: "首发前股东（控股股东/实控人及一致行动人）",
    ipo_corner: "战略投资者（战配基金/保荐跟投）",
    pe_place: "定增获配机构（PE/公募/保险）",
    incentive: "激励对象（董监高/核心员工）",
    extend: "追加承诺方",
    mixed: "多类限售股东",
    other: "限售股东"
  };
  const CAT_CLS = { ipo_corner: "corner", ipo_holder: "holder", pe_place: "place", incentive: "incentive" };

  const $ = (id) => document.getElementById(id);
  let IDX = null, LIB = {}, BOND = null, EQ = null, EXTRA = null, YF_MAP = null, cur = null, chart = null, KL = null, seq = 0, busy = false, lastRows = null;
  const AMT = {};   // 成交额缓存(单位: 元), key 与 KL 一致; 与价格序列解耦, 互不污染

  /* ---------- utils ---------- */
  const pad = (n) => String(n).padStart(2, "0");
  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function today() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function tISO() { return iso(today()); }
  function dnum(s) { return new Date(s + "T00:00:00"); }
  function days(s) { return Math.round((dnum(s) - today()) / DAY); }
  function addDays(s, n) { const d = dnum(s); d.setDate(d.getDate() + n); return iso(d); }
  function fmt(n, d) { if (n == null || isNaN(n)) return "—"; return Number(n).toLocaleString("zh-CN", { maximumFractionDigits: d == null ? 1 : d }); }
  function yi(wan, mkt) { return wan == null ? "—" : CUR[mkt] + fmt(wan / 10000, wan / 10000 >= 100 ? 0 : 2) + "亿"; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

  /* ---------- JSONP ---------- */
  function jsonp(url, param, timeout) {
    return new Promise((res, rej) => {
      const v = "__skjp" + (++seq);
      const s = document.createElement("script");
      const t = setTimeout(() => { done(); rej(new Error("timeout")); }, timeout || 14000);
      function done() { clearTimeout(t); s.remove(); try { delete window[v]; } catch (e) { window[v] = undefined; } }
      s.src = url + (url.indexOf("?") >= 0 ? "&" : "?") + param + "=" + v;
      s.onload = () => { const d = window[v]; done(); d ? res(d) : rej(new Error("empty")); };
      s.onerror = () => { done(); rej(new Error("net")); };
      document.head.appendChild(s);
    });
  }

  function jsonpVar(url, varName, timeout) {
    return new Promise((res, rej) => {
      const s = document.createElement("script");
      const t = setTimeout(() => { done(); rej(new Error("timeout")); }, timeout || 12000);
      function done() { clearTimeout(t); s.remove(); }
      s.src = url;
      s.onload = () => { const d = window[varName]; done(); d ? res(d) : rej(new Error("empty")); };
      s.onerror = () => { done(); rej(new Error("net")); };
      document.head.appendChild(s);
    });
  }
  // 东财使用「函数调用式」JSONP: cb=name → name({...}), 需把 window[name] 定义为函数
  function jsonpCall(url, param, timeout) {
    return new Promise((res, rej) => {
      const v = "__skcall" + (++seq);
      const s = document.createElement("script");
      const t = setTimeout(() => { done(); rej(new Error("timeout")); }, timeout || 12000);
      function done() { clearTimeout(t); s.remove(); try { delete window[v]; } catch (e) { window[v] = undefined; } }
      window[v] = function (d) { done(); d ? res(d) : rej(new Error("empty")); };
      s.src = url + (url.indexOf("?") >= 0 ? "&" : "?") + param + "=" + v;
      s.onerror = () => { done(); rej(new Error("net")); };
      document.head.appendChild(s);
    });
  }

  /* ---------- index & library ---------- */
  async function loadIndex() {
    if (IDX) return IDX;
    const r = await fetch("./data/stock/index.json", { cache: "no-cache" });
    IDX = await r.json();
    return IDX;
  }
  function allRows() {
    if (!IDX) return [];
    const rows = [].concat(IDX.a || [], IDX.hk || [], IDX.us || []);
    const have = new Set(rows.map((r) => r[0] + "|" + r[2]));
    if (BOND && BOND.d) {
      for (const code in BOND.d) {
        if (!have.has(code + "|a")) {
          rows.push([code, (BOND.d[code].n || code), "a", 0, null, null]);
          have.add(code + "|a");
        }
      }
    }
    if (EQ && EQ.d) {
      for (const code in EQ.d) {
        if (!have.has(code + "|hk")) {
          rows.push([code, (EQ.d[code].n || code), "hk", 0, null, null]);
          have.add(code + "|hk");
        }
      }
    }
    if (EXTRA && EXTRA.d) {
      for (const code in EXTRA.d) {
        const v = EXTRA.d[code];
        const mk = /^\d{6}$/.test(code) ? "a" : "hk";
        if (!have.has(code + "|" + mk)) {
          rows.push([code, (v.n || code), mk, 0, null, null]);
          have.add(code + "|" + mk);
        }
      }
    }
    return rows;
  }
  async function loadLib(m) {
    if (LIB[m]) return LIB[m];
    const r = await fetch("./data/stock/" + m + ".json", { cache: "no-cache" });
    LIB[m] = await r.json();
    return LIB[m];
  }

  async function loadBond() {
    if (BOND) return BOND;
    try {
      const r = await fetch("./data/stock/bond.json", { cache: "no-cache" });
      BOND = await r.json();
    } catch (e) { BOND = { d: {} }; }
    return BOND;
  }

  async function loadEquity() {
    if (EQ) return EQ;
    try {
      const r = await fetch("./data/stock/equity_actions.json", { cache: "no-cache" });
      EQ = await r.json();
    } catch (e) { EQ = { d: {} }; }
    return EQ;
  }

  async function loadExtra() {
    if (EXTRA) return EXTRA;
    try {
      const r = await fetch("./data/stock/extra.json", { cache: "no-cache" });
      EXTRA = await r.json();
    } catch (e) { EXTRA = { d: {} }; }
    return EXTRA;
  }
  async function loadYf() {
    if (YF_MAP) return YF_MAP;
    try {
      const r = await fetch("../shared/yf-consensus.json", { cache: "no-cache" });
      YF_MAP = r.ok ? await r.json() : { stocks: {} };
    } catch (e) { YF_MAP = { stocks: {} }; }
    return YF_MAP;
  }
  function yfFor(mkt, code) {
    const st = YF_MAP && YF_MAP.stocks;
    if (!st) return null;
    if (mkt === "hk") return st[padHK(code)] || st[code] || null;
    if (mkt === "a") return st[String(code).slice(0, 6)] || null;
    const u = String(code).toUpperCase();
    return st[u] || st[u.replace(/\./g, "-")] || null;
  }

  function normCode(q) {
    return String(q || "").trim().toUpperCase().replace(/\s+/g, "")
      .replace(/^(SH|SZ|BJ|HK|US)[.:]?/, (m) => m.replace(/[.:]/g, ""))
      .replace(/\.(SH|SZ|BJ|HK|US)$/, "");
  }
  function detectMarket(c) {
    if (/^\d{6}$/.test(c)) return "a";
    if (/^\d{1,5}$/.test(c)) return "hk";
    if (/^[A-Z][A-Z.\-]{0,6}$/.test(c)) return "us";
    return null;
  }
  function padHK(c) { return /^\d{1,5}$/.test(c) ? c.padStart(5, "0") : c; }

  function findExact(c) {
    const rows = allRows();
    const mk = detectMarket(c);
    if (mk === "hk") c = padHK(c);
    for (const r of rows) if (r[0] === c && (!mk || r[2] === mk)) return r;
    for (const r of rows) if (r[0] === c) return r;
    return null;
  }
  function suggest(q, limit) {
    q = q.trim();
    if (!q) return [];
    const c = normCode(q).toUpperCase();
    const rows = allRows();
    const scored = [];
    for (const r of rows) {
      const [code, name, mk] = r;
      let s = 0;
      if (code === c || (mk === "hk" && code === padHK(c))) s = 100;
      else if (code.indexOf(c) === 0) s = 80 - code.length;
      else if (name.indexOf(q) === 0) s = 70;
      else if (name.indexOf(q) > 0) s = 50;
      else if (c.length >= 2 && code.indexOf(c) > 0) s = 30;
      if (s > 0) scored.push([s, r]);
    }
    scored.sort((a, b) => b[0] - a[0] || (b[1][3] || 0) - (a[1][3] || 0));
    return scored.slice(0, limit || 8).map((x) => x[1]);
  }

  /* ---------- 行情(K线) ---------- */
  const KL_HOSTS = [
    "https://ifzq.gtimg.cn/appstock/app/{ep}/get?param={p}",
    "https://proxy.finance.qq.com/ifzqgtimg/appstock/app/{ep}/get?param={p}",
    "https://web.ifzq.gtimg.cn/appstock/app/{ep}/get?param={p}"
  ];
  async function getJSON(url) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) throw new Error("http " + r.status);
      const txt = await r.text();
      return JSON.parse(txt.replace(/^[^\{]*/, ""));
    } finally { clearTimeout(t); }
  }
  async function qqKline(ep, param) {
    for (const h of KL_HOSTS) {
      const url = h.replace("{ep}", ep).replace("{p}", encodeURIComponent(param));
      try {
        const d = await getJSON(url);
        if (d && d.code === 0) return d;
      } catch (e) { /* next host */ }
      try {
        const d = await jsonp(url, "_var", 10000);
        if (d && d.code === 0) return d;
      } catch (e) { /* next host */ }
    }
    return null;
  }
  async function sinaKline(mkt, code) {
    try {
      if (mkt === "a") {
        const p = code[0] === "6" ? "sh" : (code[0] === "4" || code[0] === "8" ? "bj" : "sz");
        const v = "__skSina" + (++seq);
        const arr = await jsonpVar("https://money.finance.sina.com.cn/quotes_service/api/jsonp_v2.php/var%20" + v +
          "=/CN_MarketData.getKLineData?symbol=" + p + code + "&scale=240&ma=no&datalen=1600", v);
        try { delete window[v]; } catch (e) { }
        const amts = {};
        (arr || []).forEach((r) => { if (isFinite(+r.volume) && isFinite(+r.close)) amts[r.day] = +r.volume * +r.close; });
        if (Object.keys(amts).length) AMT[p + code] = amts;
        return (arr || []).map((r) => [r.day, +r.close]).filter((r) => isFinite(r[1]));
      }
      if (mkt === "us") {
        const arr = await getJSON("https://stock.finance.sina.com.cn/usstock/api/json_v2.php/US_MinKService.getDailyK?symbol=" + code + "&___qn=3");
        const amts = {};
        (arr || []).forEach((r) => { if (isFinite(+r.a) && +r.a > 0) amts[r.d] = +r.a; });
        if (Object.keys(amts).length) AMT["us:" + code] = amts;
        return (arr || []).map((r) => [r.d, +r.c]).filter((r) => isFinite(r[1]));
      }
    } catch (e) { }
    return null;
  }
  // 东财前复权K线: 正确处理港股/A股拆股、合股、送转、分红造成的价格跳变。
  // 腾讯 fqkline 对港股忽略 qfq 参数(返回不复权价), 是比亚迪 01211 2025 年送转后
  // 走势图出现 396→135 断崖的根因。东财 fqt=1 为真正前复权, 作为走势图首选源。
  function emSecid(mkt, code) {
    if (mkt === "hk") return "116." + code;
    if (mkt === "a") return (code[0] === "6" ? "1." : "0.") + code; // 1=沪, 0=深/北
    if (mkt === "us") return null; // 美股由调用方逐个市场后缀尝试
    return null;
  }
  async function emKlineOne(secid) {
    const url = "https://push2his.eastmoney.com/api/qt/stock/kline/get" +
      "?secid=" + secid + "&klt=101&fqt=1&fields1=f1,f2,f3,f4,f5,f6" +
      "&fields2=f51,f52,f53,f54,f55,f56,f57,f58&beg=0&end=20500101&lmt=1600";
    try {
      const d = await jsonpCall(url, "cb", 9000);
      const kl = (d && d.data && d.data.klines) || [];
      if (kl.length) {
        // f57(索引6)=成交额(元); 同时按 secid 缓存, 供图表柱状图使用
        const amts = {};
        kl.forEach((s) => {
          const p = s.split(",");
          if (/^\d{4}-\d{2}-\d{2}$/.test(p[0]) && p[6] && isFinite(+p[6])) amts[p[0]] = +p[6];
        });
        AMT[secid] = amts;
        return kl.map((s) => { const p = s.split(","); return [p[0], +p[2]]; })
                  .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r[0]) && isFinite(r[1]));
      }
    } catch (e) { /* fallback */ }
    return null;
  }
  async function emKline(mkt, code) {
    if (mkt === "us") {
      for (const pfx of ["105", "106", "107"]) { // 105=NASDAQ 106=NYSE 107=AMEX
        const rows = await emKlineOne(pfx + "." + code);
        if (rows && rows.length) return rows;
      }
      return null;
    }
    const sid = emSecid(mkt, code);
    return sid ? emKlineOne(sid) : null;
  }
  // 不复权K线: 仅用于回填表格「当时股价/市值」, 不能用前复权价污染历史真实价格
  async function klineRaw(mkt, code) {
    const key = mkt + ":raw:" + code;
    if (KL && KL[key]) return KL[key];
    let rows = null;
    if (mkt === "us") {
      for (const suf of [".OQ", ".N", ".A"]) {
        const d = await qqKline("uskline", "us" + code + suf + ",day,,,640");
        if (d) { rows = pickRows(d, "us" + code + suf); if (rows && rows.length) break; }
      }
      if (!rows || !rows.length) rows = await sinaKline("us", code); // 新浪美股为不复权
    } else if (mkt === "a") {
      rows = await sinaKline("a", code); // 新浪A股为不复权价
      if (!rows || !rows.length) {
        const pfx = code[0] === "6" ? "sh" : (code[0] === "4" || code[0] === "8" ? "bj" : "sz");
        const d = await qqKline("kline", pfx + code + ",day,,,1500");
        if (d) rows = pickRows(d, pfx + code);
      }
    } else { // 港股: 腾讯 fqkline 对港股忽略 qfq, 返回的 day 即不复权价
      const d = await qqKline("fqkline", "hk" + code + ",day,,,1500,qfq");
      if (d) rows = pickRows(d, "hk" + code);
    }

    KL = KL || {}; KL[key] = rows && rows.length ? rows : null;
    return KL[key];
  }
  // 用「实际价格跳变」对不复权价做本地前复权(东财不可用时的兜底)。
  // 只在公司行动日(送转/红股/合拆股/资本重组)附近观察到显著跳变时才还原,
  // 避免盲目套用股本比例——同一批送转常拆成「除权日+派发日」两条记录,
  // 价格只在除权日跳一次(如比亚迪 2025-06-10 ×3, 07-29 只是股份到账不跳价)。
  // events: [date, type, label, lock, ratio, ...]
  function localAdjust(rows, events) {
    if (!rows || !rows.length || !events || !events.length) return rows;
    const PRICE_EVENT = /送转|红股|转增|consolidate|split|capitaliz|资本重组|合股|拆股/i;
    const dates = [];
    events.forEach((e) => {
      const label = String(e[1] || "") + String(e[2] || "");
      if (PRICE_EVENT.test(label) && e[0]) dates.push(e[0]);
    });
    if (!dates.length) return rows;
    const datesIdx = rows.map((r) => r[0]);
    const jumps = [];
    dates.forEach((d) => {
      // 事件日及其后 3 个交易日内的第一根K线, 与之前最后一根比较
      let i = 0;
      while (i < datesIdx.length && datesIdx[i] < d) i++;
      if (i <= 0 || i >= datesIdx.length) return;
      const before = rows[i - 1][1], after = rows[i][1];
      if (!before || !after) return;
      const ratio = before / after;
      // 显著跳变才算(送转/合股等): 下跌≥25% 或 上涨≥60%(合股)
      if (ratio >= 1.25 || ratio <= 0.625) jumps.push({ date: datesIdx[i], factor: ratio });
    });
    if (!jumps.length) return rows;
    jumps.sort((a, b) => a.date < b.date ? 1 : -1);
    return rows.map((row) => {
      let factor = 1;
      for (const j of jumps) { if (row[0] < j.date) factor *= j.factor; }
      return Math.abs(factor - 1) < 0.001 ? row : [row[0], +(row[1] / factor).toFixed(3)];
    });
  }
  async function kline(mkt, code) {
    const key = mkt + ":" + code;
    if (KL && KL[key]) return KL[key];
    let rows = await emKline(mkt, code); // 首选: 东财真前复权
    let adjusted = !!rows && rows.length > 0;
    if (!adjusted) {
      if (mkt === "us") {
        for (const suf of [".OQ", ".N", ".A"]) {
          const d = await qqKline("usfqkline", "us" + code + suf + ",day,,,640,qfq");
          if (d) { rows = pickRows(d, "us" + code + suf); if (rows && rows.length) { adjusted = true; break; } }
        }
      } else {
        const raw = await klineRaw(mkt, code);
        if (raw && raw.length) {
          rows = raw;
          // 用本地公司行动比例做前复权(港股/A股送转合拆股)
          if (EQ && EQ.d && EQ.d[code] && EQ.d[code].e) rows = localAdjust(rows, EQ.d[code].e);
          if (EXTRA && EXTRA.d && EXTRA.d[code] && EXTRA.d[code].b) {
            // extra 送转股: [exDate, ratio文案, ...] → 伪事件, 同样用实际跳变还原
            const pseudo = EXTRA.d[code].b.map((b) => [b[0], "送转股", b[1]]);
            rows = localAdjust(rows, pseudo);
          }
          if (rows.length > 2 && window.L1SplitAdjust && typeof window.L1SplitAdjust.forwardAdjust === "function") {
            const adj = window.L1SplitAdjust.forwardAdjust(rows.map((r) => r[1]));
            if (adj && adj.events && adj.events.length) {
              rows = rows.map((r, i) => [r[0], adj.prices[i]]);
            }
          }
          adjusted = true;
        }
      }
    }
    KL = KL || {}; KL[key] = rows && rows.length ? rows : null;
    return KL[key];
  }
  // 取成交额序列(按日期映射), 兼容各数据源写入的不同 key; 返回 [[date, 元], ...]
  function amountsFor(mkt, code) {
    const keys = [];
    if (mkt === "us") {
      ["105", "106", "107"].forEach((p) => keys.push(p + "." + code));
      [".OQ", ".N", ".A"].forEach((s) => keys.push("us" + code + s));
      keys.push("us:" + code);
    } else if (mkt === "hk") {
      keys.push("116." + code, "hk" + code);
    } else {
      const p = code[0] === "6" ? "sh" : (code[0] === "4" || code[0] === "8" ? "bj" : "sz");
      keys.push((code[0] === "6" ? "1." : "0.") + code, p + code);
    }
    for (const k of keys) {
      const m = AMT[k];
      if (m && Object.keys(m).length) {
        return Object.keys(m).sort().map((d) => [d, m[d]]);
      }
    }
    return null;
  }
  function pickRows(d, sym) {
    const o = d && d.data && d.data[sym];
    if (!o) return null;
    const arr = o.qfqday || o.day || [];
    // 提取成交额: 腾讯美股 usfqkline 索引8 为成交额(元); 若缺失, 用成交量(索引5)×收盘价估算。
    const amts = {};
    const isA = /^(sh|sz|bj)/.test(sym), isHK = /^hk/.test(sym);
    arr.forEach((r) => {
      let a = (r.length > 8 && isFinite(+r[8]) && +r[8] > 0) ? (+r[8] * (isHK ? 1e4 : 1)) : null;
      if (!a && r.length > 5 && isFinite(+r[5]) && isFinite(+r[2])) a = +r[5] * (isA ? 100 : 1) * +r[2]; // 量×价
      if (a && /^\d{4}-\d{2}-\d{2}$/.test(r[0])) amts[r[0]] = a;
    });
    if (Object.keys(amts).length) AMT[sym] = amts;
    return arr.map((r) => [r[0], +r[2]]).filter((r) => isFinite(r[1]));
  }

  /* ---------- 事件模型 ---------- */
  function evFromArr(a, mkt) {
    return {
      date: a[0], cat: a[1], key: a[2] || "other",
      sharesWan: a[3], ratio: a[4], mcapWan: a[5], price: a[6],
      holders: Array.isArray(a[8]) ? a[8] : [], holderNum: a[7] || 0,
      src: a[9] || "", est: !!a[10], mkt: mkt
    };
  }
  function holderText(e) {
    if (e.holders && e.holders.length) {
      const h = e.holders.slice(0, 3).join("、");
      return h + (e.holders.length > 3 ? " 等" + e.holders.length + "名" : "");
    }
    const base = HOLDER_HINT[e.key] || HOLDER_HINT.other;
    return base + (e.holderNum > 1 ? " · " + e.holderNum + "户" : "");
  }

  /* ---------- 在线兜底: A股任意代码 ---------- */
  async function fetchAOnline(code) {
    const filt = encodeURIComponent('(SECURITY_CODE="' + code + '")');
    const url = "https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_LIFT_STAGE&columns=ALL" +
      "&pageNumber=1&pageSize=200&sortColumns=FREE_DATE&sortTypes=1&source=WEB&client=WEB&filter=" + filt;
    const d = await jsonp(url, "callback");
    const rows = (d && d.result && d.result.data) || [];
    if (!rows.length) return null;
    const TYPE_MAP = {
      "首发原股东限售股份": ["首发原股东限售（控股股东/实控人及一致行动人）", "ipo_holder"],
      "首发战略配售股份": ["首发战略配售（战配基金/保荐跟投）", "ipo_corner"],
      "首发机构配售股份": ["首发机构配售", "ipo_corner"],
      "定向增发机构配售股份": ["定向增发机构配售（PE/机构）", "pe_place"],
      "股权激励限售股份": ["股权激励限售", "incentive"],
      "追加承诺限售股份上市流通": ["追加承诺限售", "extend"]
    };
    const evs = rows.map((r) => {
      const typ = r.FREE_SHARES_TYPE || "其他";
      const m = TYPE_MAP[typ] || [typ.replace(/限售股份|上市流通/g, ""), "other"];
      const sh = r.ABLE_FREE_SHARES || r.CURRENT_FREE_SHARES || 0;
      const mcap = r.LIFT_MARKET_CAP;
      return {
        date: (r.FREE_DATE || "").slice(0, 10), cat: m[0], key: m[1],
        sharesWan: sh, ratio: r.TOTAL_RATIO ? +(r.TOTAL_RATIO * 100).toFixed(3) : null,
        mcapWan: mcap, price: r.NEW || (mcap && sh ? mcap / sh : null),
        holders: [], holderNum: r.BATCH_HOLDER_NUM || 0, src: "东方财富(在线)", mkt: "a"
      };
    });
    const last = evs[evs.length - 1];
    return {
      code, name: rows[0].SECURITY_NAME_ABBR, market: "a",
      ts: last.ratio ? Math.round(last.sharesWan / (last.ratio / 100)) : null,
      events: evs, online: true
    };
  }

  /* ---------- 主流程 ---------- */
  async function show(code, market) {
    if (busy) return;
    busy = true;
    const out = $("skOut");
    out.innerHTML = '<div class="sk-loading"><i></i>正在生成解禁时间表…</div>';
    try {
      code = normCode(code);
      // 港股代码统一补齐为 5 位：深链 / 手动回车 / 按钮点击都不会传 market 参数,
      // 必须按代码本身判断, 否则 1211 这类 4 位港股码会因查表键不匹配而误报「未找到」。
      // padHK 对已是 5 位的代码幂等, 重复补全无害。
      if (market === "hk" || detectMarket(code) === "hk") code = padHK(code);
      await Promise.all([loadIndex(), loadBond(), loadEquity(), loadExtra(), loadYf()]);
      let row = findExact(code);
      let st = null;
      if (row) {
        const lib = await loadLib(row[2]);
        const raw = lib[code];
        if (raw) {
          st = {
            code, name: raw.n, market: row[2], ts: raw.ts, listDate: raw.ld,
            events: (raw.e || []).map((a) => evFromArr(a, row[2]))
          };
        }
      }
      // 仅有可转债、无解禁记录的 A 股: 构造仅债券视图
      if (!st && detectMarket(code) === "a" && BOND && BOND.d && BOND.d[code]) {
        st = { code, name: BOND.d[code].n || code, market: "a", ts: null,
               events: [], bonds: BOND.d[code].cb || [], bondOnly: true };
      }
      // 仅有公司行动、无解禁记录的港股: 构造仅公司行动视图
      if (!st && detectMarket(code) === "hk" && EQ && EQ.d && EQ.d[code]) {
        st = { code, name: EQ.d[code].n || code, market: "hk", ts: null,
               events: [], equity: EQ.d[code].e || [], equityOnly: true };
      }
      if (!st && detectMarket(code) === "a") {
        try {
          st = await fetchAOnline(code);
        } catch (e) { st = null; }
      }
      // 仅有补充事件(港股CB/送转/配售)的股票: 构造视图
      if (!st && EXTRA && EXTRA.d && EXTRA.d[code]) {
        const mk = /^\d{6}$/.test(code) ? "a" : "hk";
        st = { code, name: EXTRA.d[code].n || code, market: mk, ts: null,
               events: [], extraOnly: true };
      }
      if (st) {
        // 关联补充数据: 可转债(A股) / 港股CB / 送转股 / 配售锁定 (避免 bondOnly / equityOnly 重复拼接)
        if (BOND && BOND.d && BOND.d[code] && !(st.bonds && st.bonds.length)) st.bonds = (BOND.d[code].cb || []).slice();
        if (EQ && EQ.d && EQ.d[code] && !(st.equity && st.equity.length)) st.equity = (EQ.d[code].e || []).slice();
        if (EXTRA && EXTRA.d && EXTRA.d[code]) {
          const ex = EXTRA.d[code];
          st.bonus = ex.b || [];
          st.place = ex.p || [];
          st.hkcb = ex.hcb || [];
          if ((!st.name || st.name === code) && ex.n) st.name = ex.n;
        }
      }
      if (!st) {
        out.innerHTML = notFound(code);
        busy = false;
        return;
      }
      st.events.sort((a, b) => (a.date < b.date ? -1 : 1));
      cur = st;
      try { localStorage.setItem(LS_LAST, JSON.stringify({ code, market: st.market })); } catch (e) { }
      render(st);
      KL = KL || {};
      KL[st.market + ":" + code] = null;
      loadChart(st);
    } catch (e) {
      console.warn(e);
      out.innerHTML = '<div class="sk-empty">加载失败：' + esc(e.message) + '，请稍后重试。</div>';
    }
    busy = false;
  }

  function notFound(code) {
    const mk = detectMarket(code);
    const tip = mk === "us"
      ? "美股仅收录近年 IPO（锁定期 180 天）的标的；上市多年的公司已无在册锁定期。"
      : (mk === "hk" ? "港股库覆盖港股通标的；上市多年的公司已无未到期锁定期。" : "请检查代码是否为 6 位 A 股代码。");
    return '<div class="sk-empty"><b>未找到 ' + esc(code) + ' 的解禁记录</b><p>' + tip +
      '</p><p class="dim">可尝试：300750 宁德时代 · 688469 芯联集成 · 00700 腾讯控股 · SPCX SpaceX</p></div>';
  }

  function yfStripHtml(st) {
    const yf = yfFor(st.market, st.code);
    if (!yf) return "";
    const recMap = { strong_buy: "强烈买入", buy: "买入", hold: "持有", underperform: "跑输", sell: "卖出" };
    const bits = [];
    if (yf.targetMean > 0) {
      const up = yf.price > 0 ? (yf.targetMean / yf.price - 1) * 100 : null;
      bits.push("一致目标价 <b>" + CUR[st.market] + fmt(yf.targetMean, 2) + "</b>" +
        (up != null ? ' (<span class="' + (up >= 0 ? "up" : "down") + '">' + (up >= 0 ? "+" : "") + fmt(up, 1) + "%</span>)" : ""));
    }
    if (yf.forwardPE > 0 && yf.forwardPE < 500) bits.push("Forward PE <b>" + fmt(yf.forwardPE, 1) + "×</b>");
    if (yf.recKey) bits.push("评级 <b>" + esc(recMap[yf.recKey] || yf.recKey) + "</b>" + (yf.nAnalysts ? " (" + yf.nAnalysts + "家)" : ""));
    if (yf.evToEbitda > 0 && yf.evToEbitda < 500) bits.push("EV/EBITDA <b>" + fmt(yf.evToEbitda, 1) + "×</b>");
    if (!bits.length) return "";
    return '<div class="sk-yf"><span class="sk-yf-tag">Yahoo Finance 一致预期</span>' + bits.join(' <span class="sep">·</span> ') + "</div>";
  }

  function render(st) {
    const t = tISO();
    const fut = st.events.filter((e) => e.date >= t);
    const past = st.events.filter((e) => e.date < t).reverse();
    const next = fut[0];
    const h12 = addDays(t, 365);
    const f12 = fut.filter((e) => e.date <= h12);
    const cap12 = f12.reduce((s, e) => s + (e.mcapWan || 0), 0);
    const sh12 = f12.reduce((s, e) => s + (e.sharesWan || 0), 0);
    const r12 = st.ts ? (sh12 / st.ts) * 100 : f12.reduce((s, e) => s + (e.ratio || 0), 0);

    const head = '<div class="sk-head">' +
      '<span class="mtag ' + st.market + '">' + MKT_NAME[st.market] + "</span>" +
      '<span class="sk-name">' + esc(st.name) + "</span>" +
      '<span class="sk-code">' + esc(st.code) + (st.market === "a" ? (st.code[0] === "6" ? ".SH" : ".SZ") : st.market === "hk" ? ".HK" : "") + "</span>" +
      '<span class="sk-px" id="skPx">—</span>' +
      (st.listDate ? '<span class="sk-ld">上市 ' + st.listDate + "</span>" : "") +
      "</div>";

    const stats = '<div class="sk-stats">' +
      stat("未来 12 个月解禁", '<span id="skCap12">' + (f12.length ? CUR[st.market] + fmt(cap12 / 10000, 1) + "亿" : "无") + "</span>",
        '<span id="skR12">' + f12.length + " 批 · 占比 " + (r12 ? fmt(r12, 2) + "%" : "—") + "</span>") +
      stat("最近一次解禁", next ? next.date.slice(5) : "—", next ? (days(next.date) === 0 ? "今日解禁" : "还有 " + days(next.date) + " 天") : "已无未到期批次") +
      stat("历史解禁批次", past.length + " 批", past.length ? "最近 " + past[0].date : "—") +
      stat("总股本", st.ts ? fmt(st.ts / 10000, 2) + " 亿股" : "—", st.market === "a" ? "按最新批次反推" : "港交所/F10") +
      "</div>" + yfStripHtml(st);

    const rows = [];
    rows.push('<tr class="skg fut"><td colspan="9">未来解禁 · ' + fut.length + " 批" + (next ? "（下一批 " + next.date + "）" : "") + "</td></tr>");
    if (!fut.length) rows.push('<tr><td colspan="9" class="sk-none">无未到期解禁批次</td></tr>');
    fut.forEach((e) => rows.push(rowHtml(e, true)));
    rows.push('<tr class="sk-today"><td colspan="9"><span>今天 ' + t + "</span></td></tr>");
    rows.push('<tr class="skg past"><td colspan="9">历史解禁 · ' + past.length + " 批（按时间倒序）</td></tr>");
    if (!past.length) rows.push('<tr><td colspan="9" class="sk-none">库内暂无历史批次（数据窗口 2022 年起）</td></tr>');
    past.forEach((e) => rows.push(rowHtml(e, false)));

    $("skOut").innerHTML = head + stats +
      '<div class="sk-legend"><span><i class="dot fut"></i>未来解禁</span><span><i class="dot past"></i>历史解禁</span>' +
      '<span><i class="vol"></i>成交额（红涨绿跌）</span>' +
      '<span><i class="ln fut"></i>解禁时点（未来）</span><span><i class="ln past"></i>解禁时点（历史）</span>' +
      (st.bonds && st.bonds.length ? '<span><i class="ln cb"></i>CB发行</span><span><i class="ln cbexp"></i>CB到期</span>' : "") +
      (st.hkcb && st.hkcb.length ? '<span><i class="ln cb"></i>CB发行</span><span><i class="ln cbexp"></i>CB到期</span>' : "") +
      (st.bonus && st.bonus.length ? '<span><i class="ln bonus"></i>送转股</span>' : "") +
      (st.place && st.place.some((p) => p[1]) ? '<span><i class="ln place"></i>配售锁定到期</span>' : "") +
      (st.equity && st.equity.some((e) => e[1] === "consolidate" || e[1] === "split") ? '<span><i class="ln split"></i>合股/拆股</span>' : "") +
      '<span class="dim">走势为前复权日收盘价（已还原拆股／合股／送转／分红造成的价格跳变），虚线＝解禁／债券／股本事件时点；表格「当时股价」为不复权历史价</span></div>' +
      '<div id="skChart" class="sk-chart"></div><p class="psub sk-cap" id="skCap"></p>' +
      bondSection(st) +
      hkcbSection(st) +
      bonusPlaceSection(st) +
      equitySection(st) +
      '<div class="tw twscroll sk-tw"><table class="itab sk-tab"><colgroup>' +
      '<col style="width:86px"><col style="width:72px"><col style="width:142px"><col style="width:118px">' +
      '<col style="width:72px"><col style="width:98px"><col style="width:104px"><col><col style="width:160px">' +
      '</colgroup><thead><tr><th>解禁日</th><th>距今</th><th>解禁类型</th><th>解禁股数</th><th>占总股本</th>' +
      "<th>解禁市值</th><th>当时股价</th><th style=\"text-align:left\">解禁股东</th><th style=\"text-align:left\">备注</th></tr></thead><tbody>" +
      rows.join("") + "</tbody></table></div>" +
      '<p class="psub sk-foot">A股解禁股东为交易所披露的<b>股东类别与户数</b>（逐户名单见公司《限售股上市流通公告》）；港股为港交所披露易《配发结果公告》禁售承諾章节的<b>逐户名单</b>。' +
      "<b>定向增发配售／首发战略配售／首发机构配售</b>等即配售股份的锁定到期，已在表中按类型列出。" +
      "解禁市值＝解禁股数×解禁日收盘价（未来批次按现价估算，标 ≈）。解禁≠减持，仅供供给压力参考。</p>";
  }

  /* ---------- 可转债 / 债券融资板块 ---------- */
  function bondSection(st) {
    const bonds = st.bonds || [];
    if (!bonds.length) return "";
    const t = tISO();
    // 存续优先(未到期/未摘牌), 再按到期日
    const sorted = bonds.slice().sort((a, b) => {
      const aa = (a[7] && a[7] < t) ? 1 : 0, bb = (b[7] && b[7] < t) ? 1 : 0;
      if (aa !== bb) return aa - bb;
      return (b[5] || "") < (a[5] || "") ? -1 : 1;
    });
    const alive = bonds.filter((b) => !(b[7] && b[7] < t)).length;
    const totScale = bonds.reduce((s, b) => s + (b[8] || 0), 0);
    const head = '<div class="sk-bd-head"><span class="sk-bd-ico">CB</span>' +
      '<b>可转债 / 债券融资</b>' +
      '<span class="sk-bd-meta">' + bonds.length + " 只 · 存续 " + alive + " 只 · 累计发行规模 " +
      (totScale ? "¥" + fmt(totScale, 1) + "亿" : "—") + "</span></div>";
    const rowsHtml = sorted.map((b) => {
      const isPast = b[7] && b[7] < t;
      const cpNow = b[10], cpInit = b[9];
      const cpCell = cpNow != null
        ? (cpInit != null && Math.abs(cpNow - cpInit) > 0.001
            ? fmt(cpInit, 2) + " → <b>" + fmt(cpNow, 2) + "</b>"
            : fmt(cpNow, 2))
        : (cpInit != null ? fmt(cpInit, 2) : "—");
      const stCls = isPast ? "off" : (b[13] === "转股期内" ? "on" : "mid");
      return '<tr class="' + (isPast ? "bd-past" : "bd-live") + '" data-bd="' + b[0] + '">' +
        '<td><b class="num">' + esc(b[0]) + '</b><br><span class="bd-sub">' + esc(b[1]) + '</span></td>' +
        "<td>" + (b[4] || "—") + "</td>" +
        "<td>" + (b[5] || "—") + "</td>" +
        '<td class="num">' + (b[8] != null ? "¥" + fmt(b[8], 2) + "亿" : "—") + "</td>" +
        '<td class="num">' + cpCell + "</td>" +
        '<td class="bd-range">' + (b[11] || "—") + (b[12] && b[12] !== b[11] ? " ~ " + b[12] : "") + "</td>" +
        '<td><span class="bd-st ' + stCls + '">' + esc(b[13] || "—") + "</span></td></tr>";
    }).join("");
    return '<div class="sk-bd">' + head +
      '<div class="tw twscroll"><table class="itab bd-tab"><colgroup>' +
      '<col style="width:150px"><col style="width:100px"><col style="width:100px"><col style="width:96px">' +
      '<col style="width:130px"><col><col style="width:100px"></colgroup>' +
      '<thead><tr><th>债券代码 / 简称</th><th>发行日</th><th>到期日</th><th>发行规模</th>' +
      "<th>转股价(初始→最新)</th><th>转股期</th><th>状态</th></tr></thead><tbody>" +
      rowsHtml + "</tbody></table></div>" +
      '<p class="psub bd-foot">数据：东方财富可转债列表（发行日/到期日/规模/初始转股价/转股期），最新转股价取自集思录存续券；' +
      "“转股价(初始→最新)”中仅列初始值表示未发生调整或暂无最新值。可转债转股会增加股本，构成潜在供给。</p></div>";
  }

  /* ---------- 港股可换股债券 (CB) 板块 ---------- */
  function hkcbSection(st) {
    const cbs = st.hkcb || [];
    if (!cbs.length) return "";
    const t = tISO();
    const head = '<div class="sk-bd hkcb-bd"><span class="sk-bd-ico cb">CB</span>' +
      '<b>可换股债券 / 可转债（港股）</b><span class="sk-bd-meta">' + cbs.length + " 只</span></div>";
    const rowsHtml = cbs.map((b) => {
      const past = b.expire && b.expire < t;
      return '<tr class="' + (past ? "bd-past" : "bd-live") + '">' +
        '<td><b>' + esc(b.name || b.id || "可换股债券") + "</b></td>" +
        "<td>" + (b.issue || "—") + "</td>" +
        "<td>" + (b.expire || "—") + "</td>" +
        '<td class="num">' + esc(b.scale || "—") + "</td>" +
        '<td class="num">' + (b.cp != null ? (b.cp_cur || "") + " " + fmt(b.cp, 2) : "—") + "</td>" +
        '<td class="hkcb-note">' + esc(b.note || "") + "</td></tr>";
    }).join("");
    return '<div class="sk-bd">' + head +
      '<div class="tw twscroll"><table class="itab hkcb-tab"><colgroup>' +
      '<col style="width:170px"><col style="width:100px"><col style="width:100px"><col style="width:120px">' +
      '<col style="width:110px"><col></colgroup>' +
      '<thead><tr><th>债券简称</th><th>发行日</th><th>到期日</th><th>发行规模</th>' +
      "<th>初始换股价</th><th>说明</th></tr></thead><tbody>" +
      rowsHtml + "</tbody></table></div>" +
      '<p class="psub bd-foot">港股可换股债券来自公司公告（东方财富／新浪财经等），因港交所 F10 无结构化债券接口，' +
      "此处为已核实的重要券种；到期日按公告期限推算，换股价以公告初始值列示，实际以公司公告为准。</p></div>";
  }

  /* ---------- 送转股 / 公司配售股份锁定期 板块 ---------- */
  function bonusPlaceSection(st) {
    const bonus = st.bonus || [];
    const place = st.place || [];
    if (!bonus.length && !place.length) return "";
    const t = tISO();
    const groups = [];
    if (bonus.length) {
      groups.push('<tr class="eq-grp"><td colspan="6">送转股 · 除权除息（' + bonus.length + " 次）</td></tr>");
      bonus.slice().sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, 12).forEach((e) => {
        const past = e[0] < t;
        groups.push('<tr class="' + (past ? "past" : "fut") + '"><td>' + e[0] + "</td>" +
          '<td><span class="ttag corner">' + esc(e[1]) + "</span></td>" +
          '<td class="eq-note" colspan="3">报告期 ' + (e[4] || "—") + "（送股 " + fmt(e[2], 1) +
          " / 转增 " + fmt(e[3], 1) + " 每10股）</td>" +
          '<td class="eq-lock">' + (past ? "已实施" : "待实施") + "</td></tr>");
      });
      if (bonus.length > 12) groups.push('<tr class="eq-more"><td colspan="6">另有 ' + (bonus.length - 12) + " 次更早的送转股（已折叠）</td></tr>");
    }
    if (place.length) {
      const withExp = place.filter((p) => p[1]);
      groups.push('<tr class="eq-grp"><td colspan="6">公司配售股份锁定期 · 定增/配售（' + place.length +
        " 笔，其中 " + withExp.length + " 笔可确定到期）</td></tr>");
      place.slice().sort((a, b) => (b[0] || "") < (a[0] || "") ? 1 : -1).slice(0, 14).forEach((p) => {
        const issue = p[0], expiry = p[1], shares = p[2], lock = p[3], way = p[4], price = p[5];
        const past = expiry && expiry < t;
        const cd = expiry ? (past ? "已到期 " + expiry : "距到期 " + days(expiry) + " 天") : "锁定期未确定";
        groups.push('<tr class="' + (expiry && !past ? "fut" : "past") + '"><td>' + (issue || "—") + "</td>" +
          '<td><span class="ttag place">配售/定增</span></td>' +
          '<td class="eq-note" colspan="3">' + esc(way || "非公开发行") +
          (shares != null ? " · " + fmt(shares, 1) + "万股" : "") +
          (price != null ? " · 发行价 " + fmt(price, 2) : "") +
          (lock ? " · 锁定 " + esc(lock) : "") + "</td>" +
          '<td class="eq-lock' + (expiry && !past ? " hot" : "") + '">' + cd + "</td></tr>");
      });
      if (place.length > 14) groups.push('<tr class="eq-more"><td colspan="6">另有 ' + (place.length - 14) + " 笔更早的配售（已折叠）</td></tr>");
    }
    return '<div class="sk-bd bp-bd">' +
      '<div class="sk-bd-head"><span class="sk-bd-ico bp">BP</span><b>送转股 / 公司配售股份锁定期</b>' +
      '<span class="sk-bd-meta">' + (bonus.length ? "送转 " + bonus.length + " 次" : "") +
      (bonus.length && place.length ? " · " : "") +
      (place.length ? "配售 " + place.length + " 笔" : "") + "</span></div>" +
      '<div class="tw twscroll"><table class="itab eq-tab"><colgroup>' +
      '<col style="width:104px"><col style="width:110px"><col><col style="width:120px">' +
      '<col style="width:100px"><col style="width:120px"></colgroup>' +
      '<thead><tr><th>日期</th><th>事件</th><th colspan="3">说明</th><th>状态 / 到期</th></tr></thead><tbody>' +
      groups.join("") + "</tbody></table></div>" +
      '<p class="psub bd-foot">送转股按除权除息日列示。配售/定增锁定期按每笔公告的发行日 + 各自锁定期逐笔计算，' +
      "锁定期为区间（如 1-3 年）或无法确定的不列到期日。数据源：东方财富分红送配与增发详情。</p></div>";
  }

  /* ---------- 公司行动 / 合股拆股板块 (港股) ---------- */
  const EQ_LOCK_TYPES = { "配售": 1, "供股": 1, "公开招股": 1, "代价发行": 1, "增发": 1,
    "可换股票据": 1, "资本化发行": 1, "红股发行(转增)": 1, "以股代息": 1, "超额配售": 1 };
  const EQ_CLS = { consolidate: "split", split: "split", restructure: "split",
    "配售": "place", "供股": "place", "公开招股": "place", "增发": "place", "代价发行": "place",
    "可换股票据": "cb", "红股发行(转增)": "corner", "资本化发行": "corner", "以股代息": "corner" };
  function equitySection(st) {
    const evs = st.equity || [];
    if (!evs.length) return "";
    const t = tISO();
    const splits = evs.filter((e) => e[1] === "consolidate" || e[1] === "split" || e[1] === "restructure")
                      .sort((a, b) => a[0] < b[0] ? 1 : -1);
    const others = evs.filter((e) => EQ_LOCK_TYPES[e[1]])
                      .sort((a, b) => a[0] < b[0] ? 1 : -1);
    if (!splits.length && !others.length) return "";
    const splitTag = splits.length
      ? "合股/拆股 " + splits.length + " 次" : "";
    const lockTag = others.length ? " · 股权融资/供给事件 " + others.length + " 次" : "";
    const head = '<div class="sk-bd-head"><span class="sk-bd-ico eq">EQ</span>' +
      '<b>公司行动 · 股本变动</b><span class="sk-bd-meta">' + splitTag + lockTag + "</span></div>";

    const groups = [];
    if (splits.length) {
      groups.push('<tr class="eq-grp"><td colspan="4">合股 / 拆股 · 股本重组（' + splits.length + ' 次）</td></tr>');
      splits.slice(0, 12).forEach((e) => groups.push(eqRow(e, true)));
      if (splits.length > 12) groups.push('<tr class="eq-more"><td colspan="4">另有 ' + (splits.length - 12) + ' 次更早的股本重组</td></tr>');
    }
    if (others.length) {
      groups.push('<tr class="eq-grp"><td colspan="4">会带来锁定期 / 供给变化的公司事件（' + others.length + ' 次）</td></tr>');
      // 按类型分组, 每类最多列3条, 避免高频转股刷屏
      const byType = {};
      others.forEach((e) => { (byType[e[1]] = byType[e[1]] || []).push(e); });
      const order = Object.keys(byType).sort((a, b) => byType[b].length - byType[a].length);
      order.forEach((ty) => {
        const arr = byType[ty];
        arr.slice(0, 3).forEach((e) => groups.push(eqRow(e, false)));
        if (arr.length > 3) groups.push('<tr class="eq-more"><td colspan="4">「' + esc(ty) + '」另有 ' + (arr.length - 3) + ' 次（已折叠）</td></tr>');
      });
    }
    return '<div class="sk-bd eq-bd">' + head +
      '<div class="tw twscroll"><table class="itab eq-tab"><colgroup>' +
      '<col style="width:104px"><col style="width:150px"><col><col style="width:180px"></colgroup>' +
      '<thead><tr><th>日期</th><th>事件</th><th>说明</th><th>锁定 / 供给属性</th></tr></thead><tbody>' +
      groups.join("") + "</tbody></table></div>" +
      '<p class="psub bd-foot">合股/拆股按东财「资本重组」事件与相邻股本比例还原（如 5合1、1拆4），其本身不新增限售股，但会重设股价基准、常与供股/配售打包；' +
      "配售、供股、代价发行、增发等新发行股份常附带禁售承诺或构成后续供给。数据源：东方财富港股 F10 股本变动。</p></div>";
  }
  function eqRow(e, isSplit) {
    const date = e[0], label = e[2] || e[1], note = e[6] || "";
    const lockTxt = isSplit ? "股本基准调整（非新增限售）"
      : (e[3] ? "含锁定/禁售属性" : "潜在供给");
    const cls = EQ_CLS[e[1]] || "";
    return '<tr><td>' + date + '</td>' +
      '<td><span class="ttag ' + cls + '">' + esc(label) + "</span></td>" +
      '<td class="eq-note">' + esc(note) + "</td>" +
      '<td class="eq-lock' + (e[3] ? " hot" : "") + '">' + lockTxt + "</td></tr>";
  }

  function shortCat(e) {
    let c = (e.cat || "").replace(/（[^）]*）/g, "");
    if (c.length > 15) {
      const parts = c.split("+").map((p) => p.replace(/解禁|限售/g, "").slice(0, 7));
      c = parts.slice(0, 2).join("+") + (parts.length > 2 ? "+…" : "");
    }
    return c;
  }

  function stat(k, v, s) {
    return '<div class="sk-stat"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + s + "</div></div>";
  }

  function rowHtml(e, future) {
    const dd = days(e.date);
    const cd = future
      ? (dd === 0 ? '<span class="cd today">今日</span>' : '<span class="cd ' + (dd <= 7 ? "hot" : dd <= 30 ? "warm" : "cool") + '">' + (dd === 1 ? "明日" : dd + " 天") + "</span>")
      : '<span class="cd cool">已过 ' + (-dd) + " 天</span>";
    const ratio = e.ratio != null ? fmt(e.ratio, 2) + "%" : "—";
    const est = future || e.est;
    const capCell = e.mcapWan != null ? (est ? "≈" : "") + yi(e.mcapWan, e.mkt) : "—";
    const px = e.price != null ? (est ? "≈" : "") + CUR[e.mkt] + fmt(e.price, 2) : "—";
    const cls = CAT_CLS[e.key] || "";
    const note = e.src ? e.src : (e.key === "mixed" ? "多类合并" : "");
    return '<tr class="' + (future ? "fut" : "past") + '" data-d="' + e.date + '" data-s="' + (e.sharesWan || "") + '">' +
      "<td>" + e.date + "</td><td>" + cd + "</td>" +
      '<td><span class="ttag ' + cls + '" title="' + esc(e.cat) + '">' + esc(shortCat(e)) + "</span></td>" +
      '<td class="num">' + (e.sharesWan != null ? (e.sharesWan >= 10000 ? fmt(e.sharesWan / 10000, 2) + " 亿股" : fmt(e.sharesWan, 1) + " 万股") : "—") + "</td>" +
      '<td class="num">' + ratio + "</td>" +
      '<td class="num mcap">' + capCell + "</td>" +
      '<td class="num px">' + px + "</td>" +
      '<td style="text-align:left" class="hold" title="' + esc(holderText(e)) + '">' + esc(holderText(e)) + "</td>" +
      '<td style="text-align:left" class="nt">' + esc(note) + "</td></tr>";
  }

  /* ---------- 图表 ---------- */
  async function loadChart(st) {
    const el = $("skChart");
    if (!el || !window.echarts) return;
    el.innerHTML = '<div class="sk-nochart sk-load">正在加载走势…</div>';
    const rows = await kline(st.market, st.code); // 前复权, 用于走势图
    if (!cur || cur.code !== st.code) return;
    if (!rows || !rows.length) {
      el.style.height = "auto";
      el.innerHTML = '<div class="sk-nochart">走势数据暂不可用（行情源超时），表格数据不受影响。</div>';
      return;
    }
    // 表格「当时股价/市值」用不复权历史价回填, 避免前复权价污染历史真实价格
    const raw = await klineRaw(st.market, st.code);
    fillFromKline(st, raw && raw.length ? raw : rows);
    lastRows = rows;
    if (!chart || chart.getDom() !== el) chart = echarts.init(el);
    const dark = document.documentElement.dataset.theme === "dark";
    const txtCol = dark ? "#9aa4ae" : "#6b7580";
    const axCol = dark ? "#3a424b" : "#e3e6ea";
    const spCol = dark ? "#262c33" : "#eef1f4";
    const evs = st.events;
    const t = tISO();
    const firstEv = evs.length ? evs[0].date : rows[0][0];
    const lastFut = evs.length ? evs[evs.length - 1].date : t;
    const pStart = dnum(rows[0][0]).getTime();
    let minT = Math.max(dnum(addDays(firstEv, -180)).getTime(), pStart - 20 * DAY);
    let maxT = Math.max(dnum(addDays(lastFut, 40)).getTime(), dnum(addDays(t, 20)).getTime());
    // 纳入可转债 / 合股拆股 / 港股CB / 送转股 / 配售锁定 日期区间
    const extraDates = [];
    (st.bonds || []).forEach((b) => extraDates.push(b[4], b[5]));
    (st.hkcb || []).forEach((b) => extraDates.push(b.issue, b.expire));
    (st.bonus || []).forEach((b) => extraDates.push(b[0]));
    (st.place || []).forEach((p) => extraDates.push(p[0], p[1]));
    (st.equity || []).forEach((e) => { if (e[1] === "consolidate" || e[1] === "split") extraDates.push(e[0]); });
    extraDates.forEach((d) => { if (d) {
      const ms = dnum(d).getTime();
      if (ms < minT) minT = ms - 20 * DAY;
      if (ms > maxT) maxT = ms + 20 * DAY;
    }});
    const CAP = 5 * 365 * DAY;
    if (maxT - minT > CAP) minT = maxT - CAP;
    const nFut = evs.filter((e) => e.date >= t).length;
    const nBefore = evs.filter((e) => dnum(e.date).getTime() < minT).length;
    const capEl = $("skCap");
    if (capEl) capEl.textContent = nBefore ? "走势区间外另有 " + nBefore + " 批更早解禁（见下表）" : "";

    let lastLab = null;
    const marks = evs.map((e) => {
      const f = e.date >= t;
      const lab = f && (lastLab == null || (dnum(e.date) - dnum(lastLab)) / DAY >= 60);
      if (lab) lastLab = e.date;
      return {
        xAxis: e.date,
        lineStyle: { color: f ? "#c8322b" : "#8b949e", type: "dashed", width: f ? 1.4 : 1.1, opacity: f ? 0.9 : 0.85 },
        label: {
          show: !!lab, position: "insideEndTop", fontSize: 9.5,
          color: "#c8322b", fontWeight: 600, rotate: 90, align: "left", distance: 4,
          formatter: e.date.slice(2).replace(/-/g, "/")
        },
        emphasis: { lineStyle: { width: 2 } }
      };
    });
    // 可转债 发行(蓝) / 到期(紫) 标注
    // 标签统一加白色半透明背景框, 避免竖排文字压在K线上看不清;
    // CB名称缩短(去掉"可换股债券/可转债"等冗余字样), 只保留可辨识部分。
    const labBg = { backgroundColor: dark ? "rgba(20,24,30,0.88)" : "rgba(255,255,255,0.88)", padding: [2, 4], borderRadius: 2, borderWidth: 0.5 };
    const shortName = (s) => String(s || "").replace(/可换股债券|可转换公司债券|可转债|债券/g, "").trim() || "CB";
    const bonds = st.bonds || [];
    bonds.forEach((b) => {
      const issue = b[4], expire = b[5], delisted = b[7] && b[7] < t;
      if (issue) marks.push({
        xAxis: issue, lineStyle: { color: "#2f7db5", type: "dotted", width: 1.2, opacity: 0.7 },
        label: Object.assign({ show: true, position: "insideStartTop", fontSize: 9.5, color: "#2f7db5",
          formatter: "CB发行 " + shortName(b[1]), rotate: 0, align: "left", distance: 4 }, labBg)
      });
      if (expire && (!delisted || expire >= t)) marks.push({
        xAxis: expire, lineStyle: { color: "#8a5fc0", type: "dotted", width: 1.4, opacity: 0.9 },
        label: Object.assign({ show: true, position: "insideEndBottom", fontSize: 9.5, color: "#8a5fc0", fontWeight: 600,
          formatter: "CB到期 " + shortName(b[1]), rotate: 0, align: "right", distance: 4 }, labBg)
      });
    });
    // 港股可换股债券 发行(蓝) / 到期(紫) 标注
    (st.hkcb || []).forEach((b) => {
      if (b.issue) marks.push({
        xAxis: b.issue, lineStyle: { color: "#2f7db5", type: "dotted", width: 1.2, opacity: 0.7 },
        label: Object.assign({ show: true, position: "insideStartTop", fontSize: 9.5, color: "#2f7db5",
          formatter: "CB发行 " + shortName(b.name), rotate: 0, align: "left", distance: 4 }, labBg)
      });
      if (b.expire) marks.push({
        xAxis: b.expire, lineStyle: { color: "#8a5fc0", type: "dotted", width: 1.4, opacity: 0.9 },
        label: Object.assign({ show: true, position: "insideEndBottom", fontSize: 9.5, color: "#8a5fc0", fontWeight: 600,
          formatter: "CB到期 " + shortName(b.name), rotate: 0, align: "right", distance: 4 }, labBg)
      });
    });
    // 送转股除权除息 (绿色虚线)
    (st.bonus || []).forEach((b) => {
      if (!b[0]) return;
      marks.push({
        xAxis: b[0], lineStyle: { color: "#2e9e6b", type: "dashed", width: 1.1, opacity: 0.75 },
        label: Object.assign({ show: true, position: "insideEndTop", fontSize: 9, color: "#2e9e6b",
          formatter: "送转 " + (b[1] || ""), rotate: 0, distance: 3 }, labBg)
      });
    });
    // 公司配售股份锁定期到期 (棕红虚线, 逐笔确定)
    (st.place || []).forEach((p) => {
      if (!p[1]) return; // 锁定期不确定, 不画
      marks.push({
        xAxis: p[1], lineStyle: { color: "#b5651d", type: "dashed", width: 1.2, opacity: 0.8 },
        label: Object.assign({ show: true, position: "insideEndTop", fontSize: 9, color: "#b5651d",
          formatter: "配售到期 " + (p[3] || ""), rotate: 0, distance: 3 }, labBg)
      });
    });
    // 合股/拆股竖线 (橙色虚线)
    (st.equity || []).forEach((e) => {
      if (!(e[1] === "consolidate" || e[1] === "split")) return;
      if (!e[0]) return;
      marks.push({
        xAxis: e[0], lineStyle: { color: "#d98a2b", type: "dashed", width: 1.2, opacity: 0.8 },
        label: Object.assign({ show: true, position: "insideEndTop", fontSize: 9, color: "#d98a2b", fontWeight: 600,
          formatter: e[2] || "股本重组", rotate: 0, distance: 3 }, labBg)
      });
    });
    marks.push({
      xAxis: t, lineStyle: { color: dark ? "#e8eaee" : "#101418", type: "solid", width: 1, opacity: 0.35 },
      label: { show: true, position: "insideEndBottom", fontSize: 9, color: dark ? "#e8eaee" : "#101418", formatter: "今天" }
    });

    // 成交额序列(元→亿元), 与价格序列按日期对齐; 用独立 y 轴画在下方, 不污染价格坐标
    const amtRaw = amountsFor(st.market, st.code);
    const amtYi = amtRaw ? amtRaw.map((r) => [r[0], +(r[1] / 1e8).toFixed(2)]) : null;
    const amtMap = amtYi ? Object.fromEntries(amtYi) : null;
    const hasAmt = !!(amtYi && amtYi.length);
    const priceIdx = {}; rows.forEach((r, i) => { priceIdx[r[0]] = i; });
    const PRICE_H = hasAmt ? "56%" : null;   // 有成交额时价格区压缩到上方

    chart.setOption({
      backgroundColor: "transparent",
      animation: false,
      grid: hasAmt ? [
        { left: 52, right: 52, top: 34, height: "54%" },
        { left: 52, right: 52, top: "70%", height: "15%" }
      ] : { left: 52, right: 18, top: 34, bottom: 34 },
      tooltip: {
        trigger: "axis", confine: true,
        axisPointer: { type: "line", lineStyle: { color: "#c9ced4" } },
        formatter: (ps) => {
          if (!ps.length) return "";
          // time 轴下 axisValue 是毫秒时间戳(如 1796572800000), 直接显示会是一串巨数。
          // 优先取数据里的原始日期字符串(YYYY-MM-DD), 回退时用 UTC 从时间戳还原, 避免时区偏移。
          let d = ps[0].value && ps[0].value[0];
          if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(d)) {
            const ms = Number(d != null ? d : ps[0].axisValue);
            const dt = new Date(ms);
            d = dt.getUTCFullYear() + "-" + String(dt.getUTCMonth() + 1).padStart(2, "0") +
                "-" + String(dt.getUTCDate()).padStart(2, "0");
          }
          d = d.slice(0, 10);
          const hit = evs.filter((e) => e.date === d);
          let h = "<b>" + d + "</b><br>" + ps[0].marker + "收盘 " + fmt(ps[0].value[1], 2);
          if (amtMap && amtMap[d] != null) h += "<br>成交额 " + fmt(amtMap[d], 2) + " 亿元";
          hit.forEach((e) => {
            h += '<div style="margin-top:4px;padding-top:4px;border-top:1px dashed #ddd">' +
              "<b style='color:" + (e.date >= t ? "#c8322b" : "#6b7580") + "'>解禁 · " + esc(e.cat) + "</b><br>" +
              "股数 " + (e.sharesWan != null ? fmt(e.sharesWan, 1) + " 万股" : "—") +
              " · 占比 " + (e.ratio != null ? fmt(e.ratio, 2) + "%" : "—") + "<br>" +
              "市值 " + (e.mcapWan != null ? yi(e.mcapWan, e.mkt) : "—") + "<br>" +
              "<span style='color:#6b7580'>" + esc(holderText(e)) + "</span></div>";
          });
          return h;
        }
      },
      xAxis: hasAmt ? [
        { type: "time", min: minT, max: maxT, gridIndex: 0,
          axisLabel: { show: false }, axisLine: { lineStyle: { color: axCol } }, splitLine: { show: false } },
        { type: "time", min: minT, max: maxT, gridIndex: 1,
          axisLabel: { fontSize: 10, color: txtCol, formatter: (v) => { const dd = new Date(v); return String(dd.getFullYear()).slice(2) + "/" + pad(dd.getMonth() + 1); } },
          axisLine: { lineStyle: { color: axCol } }, splitLine: { show: false } }
      ] : {
        type: "time", min: minT, max: maxT,
        axisLabel: { fontSize: 10, color: txtCol, formatter: (v) => { const dd = new Date(v); return String(dd.getFullYear()).slice(2) + "/" + pad(dd.getMonth() + 1); } },
        axisLine: { lineStyle: { color: axCol } }, splitLine: { show: false }
      },
      yAxis: hasAmt ? [
        { type: "value", scale: true, position: "left", gridIndex: 0,
          axisLabel: { fontSize: 10, color: txtCol, formatter: (v) => fmt(v, v >= 1000 ? 0 : 2) },
          splitLine: { lineStyle: { color: spCol } } },
        { type: "value", scale: true, position: "right", gridIndex: 1, name: "成交额(亿)", nameTextStyle: { fontSize: 9, color: "#6b7580" },
          axisLabel: { fontSize: 9, color: txtCol, formatter: (v) => fmt(v, v >= 100 ? 0 : 1) },
          splitLine: { show: false } }
      ] : {
        type: "value", scale: true, position: "left",
        axisLabel: { fontSize: 10, color: txtCol, formatter: (v) => fmt(v, v >= 1000 ? 0 : 2) },
        splitLine: { lineStyle: { color: spCol } }
      },
      dataZoom: hasAmt
        ? [{ type: "inside", throttle: 60, xAxisIndex: [0, 1] }, { type: "slider", height: 14, bottom: 2, xAxisIndex: [0, 1], borderColor: axCol, textStyle: { fontSize: 9, color: txtCol } }]
        : [{ type: "inside", throttle: 60 }, { type: "slider", height: 14, bottom: 2, borderColor: axCol, textStyle: { fontSize: 9, color: txtCol } }],
      series: [{
        type: "line", name: "收盘价", data: rows.map((r) => [r[0], r[1]]),
        xAxisIndex: 0, yAxisIndex: 0,
        showSymbol: false, symbolSize: 5,
        lineStyle: { width: 1.5, color: "#2b5f8a" },
        itemStyle: { color: "#2b5f8a" },
        areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: "rgba(43,95,138,.16)" }, { offset: 1, color: "rgba(43,95,138,0)" }]) },
        markArea: {
          silent: true, itemStyle: { color: "rgba(200,50,43,.045)" },
          label: { show: true, position: "insideTop", fontSize: 10, color: "#c8322b", opacity: .75, formatter: "未来" },
          data: [[{ xAxis: t }, { xAxis: maxT }]]
        },
        markLine: { silent: true, symbol: "none", data: marks }
      }].concat(hasAmt ? [{
        type: "bar", name: "成交额", data: amtYi, xAxisIndex: 1, yAxisIndex: 1,
        barMaxWidth: 8, progressive: 2000, progressiveThreshold: 3000,
        itemStyle: {
          color: (p) => {
            // 按当日股价涨跌着色: 涨红跌绿(中国习惯)。用日期对齐到价格序列取昨收。
            const d = p.value && p.value[0];
            const i = priceIdx[d];
            if (i == null || i <= 0) return "rgba(120,130,140,.4)";
            const up = rows[i][1] >= rows[i - 1][1];
            return up ? "rgba(200,50,43,.45)" : "rgba(46,158,107,.45)";
          }
        }
      }] : [])
    }, true);
    // 现价
    const last = rows[rows.length - 1], prev = rows[rows.length - 2] || last;
    const chg = (last[1] - prev[1]) / prev[1] * 100;
    const px = $("skPx");
    if (px) px.innerHTML = CUR[st.market] + fmt(last[1], 2) + ' <b class="' + (chg >= 0 ? "up" : "down") + '">' + (chg >= 0 ? "+" : "") + fmt(chg, 2) + "%</b>";
  }

  /* 用K线回填: 当时股价 / 当时解禁市值(港元·美元) + 汇总 */
  function fillFromKline(st, rows) {
    const idx = rows.map((r) => r[0]);
    const lastPx = rows[rows.length - 1][1];
    const t = tISO();
    const h12 = addDays(t, 365);
    const f12 = st.events.filter((e) => e.date >= t && e.date <= h12);
    if (f12.length) {
      const cap = f12.reduce((s, e) => s + (e.mcapWan != null ? e.mcapWan : (e.sharesWan || 0) * lastPx), 0);
      const sh = f12.reduce((s, e) => s + (e.sharesWan || 0), 0);
      const r = st.ts ? (sh / st.ts) * 100 : f12.reduce((s, e) => s + (e.ratio || 0), 0);
      const c = $("skCap12"), rr = $("skR12");
      if (c) c.textContent = cap ? "≈" + CUR[st.market] + fmt(cap / 10000, 1) + "亿" : "—";
      if (rr && r) rr.textContent = f12.length + " 批 · 占比 " + fmt(r, 2) + "%";
    }
    if (st.market === "a") return;
    document.querySelectorAll("#skOut tr[data-d]").forEach((tr) => {
      const d = tr.dataset.d, sh = parseFloat(tr.dataset.s);
      if (!isFinite(sh) || !sh) return;
      let i = idx.length - 1;
      while (i >= 0 && idx[i] > d) i--;
      const isFut = d >= t;
      const p = isFut ? lastPx : (i >= 0 ? rows[i][1] : null);
      if (p == null) return;
      const cap = sh * p; // 万元
      const cell = tr.querySelector(".mcap");
      if (cell) cell.innerHTML = (isFut ? "≈" : "") + yi(cap, st.market);
      const pcell = tr.querySelector(".px");
      if (pcell) pcell.textContent = (isFut ? "≈" : "") + CUR[st.market] + fmt(p, 2);
    });
  }

  /* ---------- 交互 ---------- */
  function bind() {
    const inp = $("skInput"), btn = $("skBtn"), sug = $("skSuggest");
    if (!inp) return;
    let items = [], active = -1;

    function closeSug() { sug.classList.remove("on"); active = -1; }
    function draw() {
      if (!items.length) { closeSug(); return; }
      sug.innerHTML = items.map((r, i) =>
        '<div class="sk-opt' + (i === active ? " on" : "") + '" data-c="' + r[0] + '" data-m="' + r[2] + '">' +
        '<span class="mtag ' + r[2] + '">' + MKT_NAME[r[2]] + "</span>" +
        '<b class="num">' + r[0] + "</b><span>" + esc(r[1]) + "</span>" +
        '<span class="dim">' + (r[3] || 0) + " 批" + (r[4] ? " · 下次 " + r[4].slice(5) : "") +
        ((!r[3] && BOND && BOND.d && BOND.d[r[0]]) ? " · 含可转债" : "") + "</span></div>").join("");
      sug.classList.add("on");
    }
    let timer = null;
    inp.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        await loadIndex();
        items = suggest(inp.value, 8); active = items.length ? 0 : -1; draw();
      }, 90);
    });
    inp.addEventListener("focus", async () => { await loadIndex(); if (inp.value.trim()) { items = suggest(inp.value, 8); draw(); } });
    inp.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (!items.length) return;
        e.preventDefault();
        active = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        draw();
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (active >= 0 && items[active]) { inp.value = items[active][0]; closeSug(); show(items[active][0], items[active][2]); }
        else if (inp.value.trim()) { closeSug(); show(inp.value); }
      } else if (e.key === "Escape") closeSug();
    });
    sug.addEventListener("mousedown", (e) => {
      const o = e.target.closest(".sk-opt"); if (!o) return;
      e.preventDefault();
      inp.value = o.dataset.c; closeSug(); show(o.dataset.c, o.dataset.m);
    });
    btn.addEventListener("click", () => { if (inp.value.trim()) { closeSug(); show(inp.value); } });
    document.addEventListener("click", (e) => { if (!e.target.closest(".sk-field")) closeSug(); });

    document.querySelectorAll("[data-sk]").forEach((b) => {
      b.addEventListener("click", () => { inp.value = b.dataset.sk; show(b.dataset.sk); });
    });

    // 深链 & 上次查询
    const q = new URLSearchParams(location.search).get("code");
    let last = null;
    try { last = JSON.parse(localStorage.getItem(LS_LAST) || "null"); } catch (e) { }
    if (q) { inp.value = q; show(q); }
    else if (last && last.code) { inp.value = last.code; show(last.code, last.market); }
  }

  window.LockupStock = { show: (c, m) => { const inp = $("skInput"); if (inp) inp.value = c; return show(c, m); } };
  window.addEventListener("resize", () => { if (chart && !chart.isDisposed()) chart.resize(); });
  const _redrawSk = () => { if (cur && lastRows) loadChart(cur); };
  document.addEventListener("desk-theme-change", _redrawSk);
  window.addEventListener("themechange", _redrawSk);

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();
