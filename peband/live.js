/* 实时数据层 —— 全部在浏览器里直接请求，GitHub Pages 也能跑
 *
 * 三个数据源（都验证过 CORS，静态托管可用）：
 *   1. TradingView 扫描接口  —— 基本面与一致预期（POST，text/plain 避免预检）
 *   2. 腾讯行情 qt.gtimg.cn  —— 实时价与成交时间（GBK 编码，需 TextDecoder）
 *   3. 腾讯月线接口           —— 最近 61 个月收盘价，用于估值带
 *
 * 没有任何本地快照：每次打开页面都是一次真实请求，缓存只在浏览器内存/localStorage，
 * 过期即失效（行情 30 秒、基本面 10 分钟、月线 12 小时）。
 */
'use strict';

const Live = (() => {
  const TV_URL = 'https://scanner.tradingview.com/hongkong/scan';
  const TX_URL = 'https://qt.gtimg.cn/q=';
  const KL_URL = 'https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get';

  const COLS = [
    'close',                              // 0  最新价（TradingView 口径）
    'market_cap_basic',                   // 1  总市值
    'book_value_per_share_fq',            // 2  每股净资产（TTM）
    'earnings_per_share_forecast_next_fy',// 3  下一财年一致预期 EPS
    'revenue_forecast_next_fy',           // 4  下一财年一致预期营收
    'earnings_per_share_diluted_ttm',     // 5  TTM EPS
    'total_revenue',                      // 6  TTM 营收
    'return_on_equity',                   // 7  ROE（%）
    'dividends_yield',                    // 8  股息率（%）
    'price_earnings_ttm',                 // 9  TTM PE
    'price_52_week_high',                 // 10 52 周高
    'price_52_week_low',                  // 11 52 周低
    'description',                        // 12 英文名（校验用）
  ];

  const TTL = { quote: 30e3, fund: 10 * 60e3, hist: 12 * 3600e3 };
  const mem = { fund: null, fundTs: 0, quotes: {}, quotesTs: 0, hist: {} };

  const tvSymbol = code => 'HKEX:' + Number(code.slice(0, 4));
  // 腾讯要 5 位代码：0700.HK -> hk00700
  const txSymbol = code => 'hk' + code.slice(0, 4).padStart(5, '0');

  async function getJSON(url, opt, ms = 15000) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(url, Object.assign({ signal: ctl.signal, cache: 'no-store' }, opt || {}));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally {
      clearTimeout(t);
    }
  }

  /* ---------- 1. TradingView：基本面 + 一致预期 ---------- */
  async function fetchFundamentals(codes) {
    const body = JSON.stringify({
      symbols: { tickers: codes.map(tvSymbol) },
      columns: COLS,
    });
    const j = await getJSON(TV_URL, {
      method: 'POST',
      // text/plain 是「简单请求」，不触发预检；该接口的预检只放行 Referer/Accept，
      // 用 application/json 反而会被浏览器拦掉
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body,
    }, 20000);

    const out = {};
    (j.data || []).forEach(row => {
      const code = row.s.replace('HKEX:', '').padStart(4, '0') + '.HK';
      const d = row.d || [];
      const num = v => (typeof v === 'number' && isFinite(v) ? v : null);
      out[code] = {
        close: num(d[0]),
        mcap: num(d[1]),
        bvps: num(d[2]),
        epsF: num(d[3]),
        revF: num(d[4]),
        epsT: num(d[5]),
        revT: num(d[6]),
        roe: num(d[7]),
        dy: num(d[8]),
        peT: num(d[9]),
        hi52: num(d[10]),
        lo52: num(d[11]),
        desc: d[12] || '',
      };
    });
    if (!Object.keys(out).length) throw new Error('TradingView 返回空数据');
    return out;
  }

  /* ---------- 2. 腾讯：实时价 ---------- */
  async function fetchQuotes(codes) {
    const out = {};
    // 一次请求 30 只，避免 URL 过长
    for (let i = 0; i < codes.length; i += 30) {
      const chunk = codes.slice(i, i + 30);
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 12000);
      let txt;
      try {
        const r = await fetch(TX_URL + chunk.map(txSymbol).join(','), { signal: ctl.signal, cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        // 该接口是 GBK，必须先拿 ArrayBuffer 再按 gbk 解码，否则中文全是乱码
        txt = new TextDecoder('gbk').decode(await r.arrayBuffer());
      } finally {
        clearTimeout(t);
      }
      txt.split('\n').forEach(line => {
        const m = line.match(/^v_hk(\d{5})="([^"]*)"/);
        if (!m) return;
        const code = m[1].slice(-4) + '.HK';   // 腾讯给 5 位（00700），统一成 4 位
        const f = m[2].split('~');
        const price = parseFloat(f[3]);
        if (!isFinite(price) || price <= 0) return;
        const tField = f.find(x => /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}/.test(x));
        out[code] = { price, time: tField || null };
      });
    }
    if (!Object.keys(out).length) throw new Error('腾讯行情返回空数据');
    return out;
  }

  /* ---------- 3. 腾讯：月线（估值带的历史价格） ---------- */
  async function fetchHistory(code) {
    const key = 'hkval.hist.' + code;
    const hit = readLS(key, TTL.hist);
    if (hit) return hit;

    const j = await getJSON(`${KL_URL}?param=${txSymbol(code)},month,,,61,qfq`, {}, 15000);
    const node = (j.data || {})[txSymbol(code)] || {};
    const arr = node.qfqmonth || node.month || [];
    const rows = arr
      .map(x => ({ date: x[0], price: parseFloat(x[2]) }))
      .filter(x => isFinite(x.price) && x.price > 0);
    if (rows.length < 12) throw new Error('月线数据不足');
    writeLS(key, rows);
    return rows;
  }

  /* ---------- 缓存 ---------- */
  function readLS(key, ttl) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const o = JSON.parse(raw);
      if (!o || !o.t || Date.now() - o.t > ttl) return null;
      return o.v;
    } catch (e) { return null; }
  }
  function writeLS(key, v) {
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), v })); } catch (e) { /* 配额满就只放内存 */ }
  }

  return {
    tvSymbol, txSymbol, TTL,
    /** 基本面：内存缓存 10 分钟 */
    async fundamentals(codes, force) {
      if (!force && mem.fund && Date.now() - mem.fundTs < TTL.fund) return mem.fund;
      const d = await fetchFundamentals(codes);
      mem.fund = d; mem.fundTs = Date.now();
      return d;
    },
    /** 实时价：内存缓存 30 秒 */
    async quotes(codes, force) {
      if (!force && Date.now() - mem.quotesTs < TTL.quote && Object.keys(mem.quotes).length) return mem.quotes;
      const d = await fetchQuotes(codes);
      mem.quotes = d; mem.quotesTs = Date.now();
      return d;
    },
    history(code) { return fetchHistory(code); },
    cacheAge() { return { quotes: mem.quotesTs, fund: mem.fundTs }; },
  };
})();
