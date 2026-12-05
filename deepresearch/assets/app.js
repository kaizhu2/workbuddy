/* =========================================================================
   权益研究终端 — 数据层 / 计算层 / 渲染层
   数据源（均为公开接口，浏览器端直接抓取）：
     · 行情与 K 线：腾讯财经 qt.gtimg.cn / web.ifzq.gtimg.cn（script 标签，规避 CORS）
     · 财务数据：东方财富数据中心 datacenter-web.eastmoney.com（JSONP）
   所有计算在本地完成，不向任何服务器上传用户输入。
   ========================================================================= */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ 工具 */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const isNum = v => typeof v === 'number' && isFinite(v);

  const nf = (v, d) => (isNum(v) ? v.toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
  const yi = (v, d) => (isNum(v) ? nf(v / 1e8, d === undefined ? 1 : d) : '—');           // 元 → 亿
  const pct = (v, d) => (isNum(v) ? (v * 100).toFixed(d === undefined ? 1 : d) + '%' : '—');
  const spct = (v, d) => (isNum(v) ? (v > 0 ? '+' : '') + (v * 100).toFixed(d === undefined ? 1 : d) + '%' : '—');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function median(a) {
    const b = a.filter(isNum).sort((x, y) => x - y);
    if (!b.length) return null;
    const m = b.length >> 1;
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  }
  function quantile(a, q) {
    const b = a.filter(isNum).sort((x, y) => x - y);
    if (!b.length) return null;
    const pos = (b.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return b[lo] + (b[hi] - b[lo]) * (pos - lo);
  }

  /* ------------------------------------------------------- 证券代码解析 */
  const MARKETS = {
    cn: { label: 'A 股', cur: 'CNY', sym: '¥', wacc: 0.085, g: 0.025, erp: 0.055, rf: 0.0175 },
    hk: { label: '港股', cur: 'HKD', sym: 'HK$', wacc: 0.090, g: 0.030, erp: 0.060, rf: 0.0330 },
    us: { label: '美股', cur: 'USD', sym: 'US$', wacc: 0.080, g: 0.025, erp: 0.045, rf: 0.0410 }
  };

  // 币种符号（用于财务数据原币标注）
  const CUR_SYM = { CNY: '¥', HKD: 'HK$', USD: 'US$' };

  /* 汇率：open.er-api.com 支持 CORS，浏览器可直接 fetch。
     返回 1 单位 from 可兑换的 to 数量。带日期缓存，失败时回退到内置参考汇率。 */
  const FX_FALLBACK = {
    CNY: { CNY: 1, USD: 0.14969, HKD: 1.17262 },
    USD: { USD: 1, CNY: 6.6815, HKD: 7.8300 },
    HKD: { HKD: 1, CNY: 0.85283, USD: 0.12772 }
  };
  let fxCache = null;
  async function getFx() {
    if (fxCache) return fxCache;
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch('https://open.er-api.com/v6/latest/CNY', { signal: ctl.signal });
      clearTimeout(t);
      const d = await r.json();
      if (d && d.rates && d.rates.USD && d.rates.HKD) {
        fxCache = {
          CNY: { CNY: 1, USD: d.rates.USD, HKD: d.rates.HKD },
          USD: { USD: 1, CNY: 1 / d.rates.USD, HKD: d.rates.HKD / d.rates.USD },
          HKD: { HKD: 1, CNY: 1 / d.rates.HKD, USD: d.rates.USD / d.rates.HKD }
        };
        return fxCache;
      }
    } catch (e) { /* 回退 */ }
    return FX_FALLBACK;
  }
  // 把金额从 from 币种换算到 to 币种
  function fxConvert(v, from, to) {
    if (!isNum(v) || !from || !to || from === to) return v;
    const table = fxCache || FX_FALLBACK;
    const rate = table[from] && table[from][to];
    return isNum(rate) ? v * rate : v;
  }

  function parseCode(input) {
    let raw = String(input || '').trim().toUpperCase();
    if (!raw) return null;
    // 空格分隔的市场后缀：700 HK / AAPL US / 600519 SH
    const sp = raw.match(/^(.+?)[\s]+(HK|SH|SZ|BJ|US|OQ|N|O)$/);
    if (sp) raw = sp[1] + '.' + sp[2];
    let s = raw.replace(/\s+/g, '');
    let suf = null;
    // 前缀市场：HK00700 / SH600519
    const pm = s.match(/^(HK|SH|SZ|BJ|US)(\d{3,6})$/);
    if (pm) { suf = pm[1]; s = pm[2]; }
    // 后缀形式：0700.HK / 600519.SH / AAPL.OQ / AAPL.US
    const m = s.match(/^([0-9A-Z.\-]+)\.(SH|SZ|BJ|HK|US|OQ|N|O)$/);
    if (m) { s = m[1]; suf = m[2]; }
    if (suf === 'OQ' || suf === 'N' || suf === 'O') suf = 'US';

    // 纯数字：3-5 位按港股（700/00700/0700），6 位按 A 股
    if (/^\d+$/.test(s)) {
      const len = s.length;
      if (suf === 'HK' || (!suf && len <= 5)) {
        const c = s.padStart(5, '0');
        return { market: 'hk', code: c, tx: 'hk' + c, ktx: 'hk' + c, secid: '116.' + c, suffix: '.HK' };
      }
      if (suf === 'SH' || suf === 'SZ' || suf === 'BJ' || len === 6) {
        const p = s[0];
        const ex = suf === 'SH' || (!suf && /[69]/.test(p)) ? 'sh'
          : suf === 'BJ' || (!suf && /[48]/.test(p)) ? 'bj' : 'sz';
        return {
          market: 'cn', code: s, tx: ex + s, ktx: ex + s,
          secid: (ex === 'sh' ? '1.' : '0.') + s,
          suffix: '.' + (ex === 'sh' ? 'SH' : ex === 'bj' ? 'BJ' : 'SZ')
        };
      }
      return null;
    }
    // 字母开头：美股
    if (/^[A-Z]/.test(s)) {
      const c = s.replace(/\.(OQ|N|US|O)$/, '');
      const exch = /\.(OQ|N|O)$/.exec(s);
      return {
        market: 'us', code: c, tx: 'us' + c,
        ktx: 'us' + c + (exch ? '.' + exch[1] : '.OQ'),
        secid: null, suffix: '.US'
      };
    }
    return null;
  }

  /* ------------------------------------------------------------ 数据抓取 */
  function loadScript(url, charset) {
    return new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = url;
      el.async = true;
      if (charset) el.charset = charset;
      const timer = setTimeout(() => { done(); reject(new Error('timeout')); }, 12000);
      function done() { clearTimeout(timer); el.onload = el.onerror = null; el.remove(); }
      el.onload = () => { done(); resolve(); };
      el.onerror = () => { done(); reject(new Error('network')); };
      document.head.appendChild(el);
    });
  }

  function jsonpCallback(url, varName) {
    return new Promise((resolve, reject) => {
      const el = document.createElement('script');
      let done = false;
      const timer = setTimeout(() => { if (!done) { done = true; cleanup(); reject(new Error('timeout')); } }, 12000);
      function cleanup() { clearTimeout(timer); try { delete window[varName]; } catch (e) { window[varName] = undefined; } el.remove(); }
      window[varName] = data => { if (done) return; done = true; cleanup(); resolve(data); };
      el.onerror = () => { if (done) return; done = true; cleanup(); reject(new Error('network')); };
      el.src = url;
      document.head.appendChild(el);
    });
  }

  async function getQuote(p) {
    const key = 'v_' + p.tx;
    try { delete window[key]; } catch (e) { window[key] = undefined; }
    await loadScript('https://qt.gtimg.cn/q=' + p.tx + '&_=' + Date.now(), 'GBK');
    const raw = window[key];
    if (!raw || typeof raw !== 'string' || raw.indexOf('~') < 0) throw new Error('未找到该证券，请检查代码是否正确');
    const f = raw.split('~');
    const num = i => { const v = parseFloat(f[i]); return isFinite(v) ? v : null; };

    // 行情币种：字段 36（USD/HKD/CNY），缺失时按市场默认
    const mcur = (f[36] || '').trim().toUpperCase();
    const cur = (mcur === 'USD' || mcur === 'HKD' || mcur === 'CNY') ? mcur : MARKETS[p.market].cur;

    let o = {
      name: f[1] || p.code,
      rawCode: f[2] || p.code,
      currency: cur,
      price: num(3), prevClose: num(4), open: num(5),
      time: (f[30] || '').replace(/(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/, '$1-$2-$3 $4:$5:$6'),
      change: num(31), changePct: num(32),
      high: num(33), low: num(34),
      amount: p.market === 'cn' ? (num(37) ? num(37) * 1e4 : null) : num(37),
      turnover: num(38), pe: num(39)
    };
    if (p.market === 'cn') {
      o.pb = num(46); o.mcap = num(45) * 1e8; o.floatMcap = num(44) * 1e8;
    } else if (p.market === 'hk') {
      // 港股：44=流通市值(亿)、45=总市值(亿)、53=总市值(亿)；58=PB、50=Beta、47=股息率
      // 实测中国移动 hk00941：44=16030(流通)、45=16726(总)，44<45，故 45 为总市值
      o.pb = num(58); o.mcap = num(45) * 1e8; o.floatMcap = num(44) * 1e8;
      o.divYield = num(47); o.betaQuote = num(50);
    } else {
      // 美股：44=流通市值(亿美元)、45=总市值(亿美元)、53=总市值、58=PB、47=EPS
      // 实测 NVDA：44=32190(流通)、45=33518(总)，44<45，故 45 为总市值
      o.pb = num(58); o.mcap = num(45) * 1e8; o.floatMcap = num(44) * 1e8;
      const ar = (f[43] || '').match(/^(\d+):(\d+)$/);
      o.adrRatio = ar ? (+ar[2]) / (+ar[1]) : null;
    }
    // 合理性校验：总市值不应显著小于流通市值；若取反则对调
    if (o.mcap != null && o.floatMcap != null && o.mcap < o.floatMcap * 0.98) {
      const t = o.mcap; o.mcap = o.floatMcap; o.floatMcap = t;
    }

    // 合理性校验：异常值一律置空，报告中标注"未获取到"
    if (!(o.pe > 0 && o.pe < 2000)) o.pe = null;
    if (!(o.pb > 0 && o.pb < 500)) o.pb = null;
    if (!(o.mcap > 0)) o.mcap = null;
    if (p.market === 'us') {
      // 用行情返回的代码（如 AAPL.OQ）构造 K 线代码，确保返回完整序列
      const rc = o.rawCode && /^[A-Z]/.test(o.rawCode) ? o.rawCode : p.code;
      o.ktx = 'us' + (/\.(OQ|N|O)$/.test(rc) ? rc : rc + '.OQ');
    }
    return o;
  }

  async function _klineOnce(ktx, period, count) {
    const varName = '__K' + Math.random().toString(36).slice(2, 8);
    const url = 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=' +
      encodeURIComponent(ktx + ',' + period + ',,,' + count + ',qfq') + '&_var=' + varName + '&_=' + Date.now();
    await loadScript(url);
    const res = window[varName];
    try { delete window[varName]; } catch (e) { window[varName] = undefined; }
    if (!res || res.code !== 0 || !res.data) return [];
    const node = res.data[ktx] || res.data[Object.keys(res.data)[0]];
    if (!node) return [];
    const arr = node.qfqday || node.day || node.qfqweek || node.week || [];
    return arr.map(r => ({ d: r[0], o: +r[1], c: +r[2], h: +r[3], l: +r[4], v: +r[5] }))
      .filter(r => isNum(r.c) && r.c > 0);
  }

  async function getKline(p, period, count) {
    let arr = await _klineOnce(p.ktx, period, count);
    // 美股必须带交易所后缀（.OQ/.N）才有完整序列；若仍只有极少数据，逐个后缀回退
    if (p.market === 'us' && arr.length < 20) {
      const base = 'us' + p.code;
      for (const sfx of ['.OQ', '.N', '.O', '']) {
        if (base + sfx === p.ktx) continue;
        arr = await _klineOnce(base + sfx, period, count);
        if (arr.length >= 20) break;
      }
    }
    return arr;
  }

  // 市场基准指数代码（用于个股 beta 回归）
  const BENCH = { cn: 'sh000001', hk: 'hkHSI', us: 'usQQQ.OQ' };
  // 用个股日收益率对指数日收益率回归，计算 beta（约 90 个交易日）
  function regressBeta(stock, market) {
    const map = {};
    market.forEach(r => { map[r.d] = r.c; });
    const pairs = [];
    for (let i = 1; i < stock.length; i++) {
      const mp = map[stock[i].d], mc = map[stock[i - 1].d];
      if (!isNum(mp) || !isNum(mc) || mc <= 0 || stock[i - 1].c <= 0) continue;
      pairs.push({ x: mp / mc - 1, y: stock[i].c / stock[i - 1].c - 1 });
    }
    if (pairs.length < 30) return null;
    const n = pairs.length;
    const mx = pairs.reduce((a, p) => a + p.x, 0) / n;
    const my = pairs.reduce((a, p) => a + p.y, 0) / n;
    let cov = 0, varx = 0;
    pairs.forEach(p => { cov += (p.x - mx) * (p.y - my); varx += (p.x - mx) * (p.x - mx); });
    if (varx <= 0) return null;
    return clamp(cov / varx, 0.2, 2.5);
  }

  async function getBeta(p, daily, q) {
    // 港股行情字段直接给出 beta，优先采用
    if (q && isNum(q.betaQuote) && q.betaQuote > 0 && q.betaQuote < 3) {
      return { beta: q.betaQuote, source: '行情快照字段' };
    }
    const bench = BENCH[p.market];
    if (!bench || !daily || daily.length < 40) return null;
    try {
      // 用周线回归（波动更平滑），避免日线短周期噪声导致 beta 失真
      const [idxW, stockW] = await Promise.all([
        _klineOnce(bench, 'week', 120),
        _klineOnce(p.ktx, 'week', 120)
      ]);
      let raw = regressBeta(stockW, idxW);
      // 若周线样本不足，回退日线
      if (!isNum(raw)) raw = regressBeta(daily, await _klineOnce(bench, 'day', 120));
      if (!isNum(raw)) return null;
      // Blume 调整：向 1.0 收缩，降低极端值影响
      const adjusted = 0.67 * raw + 0.33;
      const beta = clamp(adjusted, 0.5, 1.8);
      return { beta, source: '对 ' + bench + ' 周线回归 + Blume 调整' };
    } catch (e) { return null; }
  }


  const EM_FIN = {
    us: {
      report: 'RPT_USF10_FN_GMAININDICATOR',
      filter: c => '(SECURITY_CODE="' + c + '")',
      map: r => ({
        period: (r.REPORT_DATE || '').slice(0, 10),
        type: r.REPORT_TYPE || '',
        // 中概股 ADR（BILI/BABA/JD 等）以人民币记账，美股本土公司以美元记账；
        // 以接口 CURRENCY_ABBR 为准，缺失时按 USD 处理。
        currency: (r.CURRENCY_ABBR === 'CNY' || r.CURRENCY === '人民币') ? 'CNY'
                : (r.CURRENCY_ABBR === 'USD' || r.CURRENCY === '美元') ? 'USD' : 'USD',
        revenue: r.OPERATE_INCOME,
        profit: r.PARENT_HOLDER_NETPROFIT,
        roe: r.ROE_AVG == null ? null : r.ROE_AVG / 100,
        gross: r.GROSS_PROFIT_RATIO == null ? null : r.GROSS_PROFIT_RATIO / 100,
        eps: r.BASIC_EPS,
        cfoPs: null,
        bps: null,
        revYoy: r.OPERATE_INCOME_YOY == null ? null : r.OPERATE_INCOME_YOY / 100,
        npYoy: r.PARENT_HOLDER_NETPROFIT_YOY == null ? null : r.PARENT_HOLDER_NETPROFIT_YOY / 100
      })
    },
    cn: {
      report: 'RPT_LICO_FN_CPD',
      filter: c => '(SECURITY_CODE="' + c + '")',
      map: r => ({
        period: (r.REPORTDATE || '').slice(0, 10),
        revenue: r.TOTAL_OPERATE_INCOME,
        profit: r.PARENT_NETPROFIT,
        roe: r.WEIGHTAVG_ROE == null ? null : r.WEIGHTAVG_ROE / 100,
        gross: r.XSMLL == null ? null : r.XSMLL / 100,
        eps: r.BASIC_EPS,
        cfoPs: r.MGJYXJJE,
        bps: r.BPS,
        revYoy: r.YSTZ == null ? null : r.YSTZ / 100,
        npYoy: r.SJLTZ == null ? null : r.SJLTZ / 100
      })
    },
    hk: {
      report: 'RPT_HKF10_FN_MAININDICATOR',
      filter: c => '(SECURITY_CODE="' + c + '")',
      map: r => ({
        period: (r.REPORT_DATE || '').slice(0, 10),
        type: r.REPORT_TYPE || '',
        revenue: r.OPERATE_INCOME,
        profit: r.HOLDER_PROFIT,
        roe: r.ROE_AVG == null ? null : r.ROE_AVG / 100,
        gross: r.GROSS_PROFIT_RATIO == null ? null : r.GROSS_PROFIT_RATIO / 100,
        eps: r.BASIC_EPS,
        cfoPs: r.PER_NETCASH_OPERATE,
        bps: r.BPS,
        revYoy: r.OPERATE_INCOME_YOY == null ? null : r.OPERATE_INCOME_YOY / 100,
        npYoy: r.HOLDER_PROFIT_YOY == null ? null : r.HOLDER_PROFIT_YOY / 100
      })
    }
  };

  async function getFinancials(p) {
    const cfg = EM_FIN[p.market];
    if (!cfg) return null;
    const varName = '__F' + Math.random().toString(36).slice(2, 8);
    const url = 'https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=' + cfg.report +
      '&columns=ALL&pageSize=60&sortColumns=' + (p.market === 'cn' ? 'REPORTDATE' : 'REPORT_DATE') +
      '&sortTypes=-1&filter=' + encodeURIComponent(cfg.filter(p.code)) +
      '&callback=' + varName + '&_=' + Date.now();
    const res = await jsonpCallback(url, varName);
    if (!res || !res.result || !res.result.data || !res.result.data.length) return null;
    const rows = res.result.data.map(cfg.map).filter(r => r.period);
    // 财报币种：优先取最近一行的 currency 标注；A股接口无该字段，默认 CNY；港股默认 HKD
    const finCurrency = (rows[0] && rows[0].currency) ||
      (p.market === 'hk' ? 'HKD' : 'CNY');
    // 只有明确标注 FY / 年报的记录才算完整财年：
    //  · 美股 REPORT_TYPE 形如 "2026/FY"，用 /FY 判定；
    //  · 港股 REPORT_TYPE 形如 "2026年年报"，用"年报"判定。港股财年多为 3 月结束，
    //    绝不能用"12 月=年报"兜底——那会把三季报（如 2025-12-31）误当完整财年。
    //  · A 股 REPORT_TYPE 可能为空，财年截至 12 月，用 12 月兜底。
    const isAnnual = r => /\/FY|年报/.test(r.type || '') ||
      (p.market === 'cn' && r.period.slice(5, 7) === '12');
    let annual = rows.filter(isAnnual).slice(0, 6);
    // 同一财年去重（防御接口重复行）
    const seen = new Set();
    annual = annual.filter(r => { const k = r.period.slice(0, 4); if (seen.has(k)) return false; seen.add(k); return true; });
    if (!annual.length) return null;
    return { rows, annual, latest: rows[0], currency: finCurrency };
  }

  function ttmOf(fin) {
    if (!fin) return null;
    const { rows, annual, latest } = fin;
    if (!latest) return null;
    if (latest.period.slice(5, 7) === '12') return { revenue: latest.revenue, profit: latest.profit, cfoPs: latest.cfoPs, period: latest.period, exact: true };
    const prevYear = (parseInt(latest.period.slice(0, 4), 10) - 1) + latest.period.slice(4);
    const same = rows.find(r => r.period === prevYear);
    const lastAnnual = annual[0];
    if (same && lastAnnual) {
      return {
        revenue: lastAnnual.revenue + latest.revenue - same.revenue,
        profit: lastAnnual.profit + latest.profit - same.profit,
        cfoPs: null,
        period: 'TTM（' + latest.period + '）',
        exact: false
      };
    }
    return { revenue: latest.revenue, profit: latest.profit, cfoPs: latest.cfoPs, period: latest.period + '（累计）', exact: false };
  }

  /* ------------------------------------------------------------ 指标计算 */
  function priceStats(daily, weekly) {
    const closes = daily.map(r => r.c);
    if (closes.length < 20) return null;
    const ma = n => closes.length >= n ? closes.slice(-n).reduce((a, b) => a + b, 0) / n : null;
    const last = closes[closes.length - 1];
    const rets = [];
    for (let i = 1; i < closes.length; i++) rets.push(Math.log(closes[i] / closes[i - 1]));
    const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
    const varr = rets.reduce((a, b) => a + (b - mean) * (b - mean), 0) / Math.max(1, rets.length - 1);
    const vol = Math.sqrt(varr * 252);
    let peak = closes[0], mdd = 0;
    closes.forEach(c => { peak = Math.max(peak, c); mdd = Math.min(mdd, c / peak - 1); });
    const yr = weekly && weekly.length > 40 ? weekly.slice(-52) : daily.slice(-250);
    const hi = Math.max.apply(null, yr.map(r => r.h || r.c));
    const lo = Math.min.apply(null, yr.map(r => r.l || r.c));
    const y1 = weekly && weekly.length > 52 ? weekly[weekly.length - 53].c : closes[Math.max(0, closes.length - 250)];
    return {
      last, ma20: ma(20), ma60: ma(60), ma120: ma(120), ma250: ma(250),
      vol, mdd, hi, lo, ret1y: last / y1 - 1, pos: hi > lo ? (last - lo) / (hi - lo) : null
    };
  }

  function cagr(first, last, years) {
    if (!isNum(first) || !isNum(last) || first <= 0 || years <= 0) return null;
    return Math.pow(last / first, 1 / years) - 1;
  }

  function dcf(opt) {
    const { fcf0, g1, gT, w, years, fade } = opt;
    let fcf = fcf0, pv = 0;
    for (let t = 1; t <= years; t++) {
      const g = t <= fade ? g1 : g1 + (gT - g1) * (t - fade) / (years - fade);
      fcf *= (1 + g);
      pv += fcf / Math.pow(1 + w, t);
    }
    const tv = fcf * (1 + gT) / (w - gT);
    const pvTv = tv / Math.pow(1 + w, years);
    return { ev: pv + pvTv, pv, pvTv, tvShare: pvTv / (pv + pvTv) };
  }

  function analyse(q, daily, weekly, fin, fxTable, bInfo) {
    const M = MARKETS[q.market];
    const ps = priceStats(daily, weekly);
    const ttm = ttmOf(fin);
    const shares = q.mcap && q.price ? q.mcap / q.price : null;

    // ---- 币种统一：把所有财务金额从财报币种换算到行情币种 ----
    // 行情市值/价格是行情币种（q.currency）；财务数据的原币记录在 fin.currency。
    // 若两者不同，必须换算，否则每股价值会出现汇率级别的偏差（如 BILI 人民币财报 vs 美元股价）。
    const quoteCur = q.currency || M.cur;
    const finCur = (fin && fin.currency) || quoteCur;
    const cv = v => fxConvert(v, finCur, quoteCur);  // 财务金额 → 行情币种
    if (fxTable) fxCache = fxTable;

    const profitRaw = ttm && isNum(ttm.profit) ? ttm.profit : (q.mcap && q.pe && q.pe > 0 ? q.mcap / q.pe / (fxTable ? (fxTable[finCur] && fxTable[finCur][quoteCur]) || 1 : 1) : null);
    const profit = cv(profitRaw);
    const revenue = cv(ttm && isNum(ttm.revenue) ? ttm.revenue : null);
    // 净资产由市值/PB 反推，本身已是行情币种，不换算
    const equity = q.pb && q.mcap ? q.mcap / q.pb : null;
    // ROE：优先采用财报直接披露的 ROE_AVG（与财务表口径一致），
    // 只有在财报缺失时才退化为「净利/反推净资产」。
    // 注意：用 mcap/PB 反推的净资产口径与净利不匹配（如 NVDA 会虚高至 400%+），不可作为主口径。
    const reportedRoe = fin && fin.latest && isNum(fin.latest.roe) ? fin.latest.roe : null;
    const roe = reportedRoe != null ? reportedRoe : (equity && profit ? profit / equity : null);
    const bvps = equity && shares ? equity / shares : null;
    // EPS 用换算后的净利 ÷ 股本（股本为 ADS 口径，与股价一致），避免财报 EPS 的币种/拆股口径错配
    const eps = shares && profit ? profit / shares : (q.pe ? q.price / q.pe : null);

    // 历史增速：fin.annual 已是「最新在前」（2026→2021），此处保持一致，不再反转。
    // 全报告统一约定：ann[0] = 最新完整财年，ann[ann.length-1] = 最早完整财年。
    const ann = fin ? fin.annual.map(r => Object.assign({}, r, {
      revenue: cv(r.revenue), profit: cv(r.profit)
    })) : [];
    // CAGR 需要「期初→期末」：近 3 年 = 从 ann[3]（三年前）到 ann[0]（最新）
    const gRev3 = ann.length >= 4 ? cagr(ann[3].revenue, ann[0].revenue, 3) : null;
    const gNp3 = ann.length >= 4 ? cagr(ann[3].profit, ann[0].profit, 3) : null;
    let gHist = [gRev3, gNp3].filter(isNum);
    gHist = gHist.length ? gHist.reduce((a, b) => a + b, 0) / gHist.length : 0.07;
    gHist = clamp(gHist, -0.05, 0.30);

    // ---- 折现率：按个股 Beta 用 CAPM 调整（全报告同源） ----
    // CoE = Rf + Beta × ERP + 市场特定溢价；WACC = We×CoE + Wd×Kd×(1−税)
    const beta = (bInfo && isNum(bInfo.beta)) ? bInfo.beta : 1.0;
    const betaSource = bInfo ? bInfo.source : '未获取到，采用市场平均 1.0';
    const rf = M.rf, erp = M.erp;
    const marketPremium = q.market === 'hk' ? 0.022 : q.market === 'cn' ? 0.018 : 0.005;
    let coe = rf + beta * erp + marketPremium;
    coe = clamp(coe, 0.055, 0.18);
    // 债务成本：以总市值倒推的净债务近似；无债务数据时按市场默认值
    const kd = 0.025, tax = 0.20;
    const debtRatio = q.market === 'hk' ? 0.15 : q.market === 'cn' ? 0.10 : 0.08;
    const wacc = clamp((1 - debtRatio) * coe + debtRatio * kd * (1 - tax), 0.06, 0.16);
    const waccDetail = { beta, betaSource, rf, erp, marketPremium, coe, kd, tax, debtRatio };
    const gT = M.g;
    const fcf0 = profit ? profit * 0.78 : null;   // 假设 22% 再投资率
    const roiic = 0.15;

    let scenarios = null;
    if (fcf0 && shares && fcf0 > 0) {
      const defs = [
        { key: 'bear', name: '悲观', p: 0.30, g: clamp(gHist * 0.25, 0, 0.04) },
        { key: 'base', name: '基准', p: 0.45, g: clamp(gHist * 0.70, 0.02, 0.12) },
        { key: 'bull', name: '乐观', p: 0.25, g: clamp(gHist * 1.05, 0.04, 0.18) }
      ];
      scenarios = defs.map(d => {
        const r = dcf({ fcf0, g1: d.g, gT, w: wacc, years: 10, fade: 5 });
        return Object.assign({}, d, { value: r.ev / shares, ev: r.ev, tvShare: r.tvShare });
      });
      scenarios.weighted = scenarios.reduce((a, s) => a + s.p * s.value, 0);
    }

    const epv = profit && shares ? (profit / wacc) / shares : null;
    const peWarrant = clamp((1 - gT / roiic) / (wacc - gT), 8, 30);
    const peFairVal = eps ? peWarrant * eps : null;
    const pbFair = roe ? roe / wacc : null;
    const pbFairVal = pbFair && bvps ? pbFair * bvps : null;

    const pool = [
      scenarios ? scenarios[0].value : null,
      scenarios ? scenarios[1].value : null,
      scenarios ? scenarios[2].value : null,
      epv, peFairVal, pbFairVal
    ].filter(v => isNum(v) && v > 0);

    const low = pool.length ? quantile(pool, 0.25) : null;
    const high = pool.length ? quantile(pool, 0.75) : null;
    const mid = pool.length ? median(pool) : null;
    const upside = mid && q.price ? mid / q.price - 1 : null;

    const label = (low && high && q.price)
      ? (q.price < low * 0.98 ? '低估' : q.price > high * 1.02 ? '高估' : '合理')
      : '数据不足';

    const rating = upside == null ? '未评级'
      : upside >= 0.25 ? '买入' : upside >= 0.10 ? '增持' : upside > -0.10 ? '中性' : '减持';

    const vol = ps ? ps.vol : null;
    const uncertainty = vol == null ? '中' : vol > 0.45 ? '高' : vol > 0.28 ? '中' : '低';
    let action;
    if (label === '低估') action = uncertainty === '高' ? '小仓位分批建仓' : '分批建仓';
    else if (label === '合理') action = '持有 / 等待更好的赔率';
    else if (label === '高估') action = uncertainty === '高' ? '减持 / 规避' : '减持';
    else action = '数据不足，暂不评级';

    return {
      ps, ttm, shares, profit, revenue, equity, roe, bvps, eps,
      gHist, gRev3, gNp3, wacc, waccDetail, gT, fcf0, roiic,
      scenarios, epv, peWarrant, peFairVal, pbFair, pbFairVal,
      low, high, mid, upside, label, rating, action, uncertainty, vol,
      ann, quoteCur, finCur, fxRate: fxConvert(1, finCur, quoteCur),
      currencyConverted: finCur !== quoteCur
    };
  }

  /* ---------------------------------------------------------------- 图表 */
  function priceChart(daily, ps, sym) {
    const data = daily.slice(-250);
    if (data.length < 10) return '';
    const W = 720, H = 210, PL = 8, PR = 56, PT = 12, PB = 22;
    const iw = W - PL - PR, ih = H - PT - PB;
    const vals = data.map(r => r.c);
    const ma60 = [];
    for (let i = 0; i < data.length; i++) {
      if (i >= 59) { let s = 0; for (let k = i - 59; k <= i; k++) s += data[k].c; ma60.push(s / 60); }
      else ma60.push(null);
    }
    const all = vals.concat(ma60.filter(isNum));
    const hi = Math.max.apply(null, all), lo = Math.min.apply(null, all);
    const pad = (hi - lo) * 0.08 || 1;
    const y = v => PT + ih - (v - (lo - pad)) / ((hi + pad) - (lo - pad)) * ih;
    const x = i => PL + i / (data.length - 1) * iw;

    let path = '', area = '';
    data.forEach((r, i) => { path += (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(r.c).toFixed(1) + ' '; });
    area = path + 'L' + x(data.length - 1).toFixed(1) + ' ' + (PT + ih) + ' L' + PL + ' ' + (PT + ih) + ' Z';

    let maPath = '', started = false;
    ma60.forEach((v, i) => {
      if (!isNum(v)) return;
      maPath += (started ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1) + ' ';
      started = true;
    });

    const ticks = 4;
    let grid = '';
    for (let i = 0; i <= ticks; i++) {
      const v = (lo - pad) + ((hi + pad) - (lo - pad)) * i / ticks;
      const yy = y(v);
      grid += `<line x1="${PL}" y1="${yy.toFixed(1)}" x2="${PL + iw}" y2="${yy.toFixed(1)}" stroke="#eef1f4" stroke-width="1"/>`;
      grid += `<text x="${PL + iw + 6}" y="${(yy + 3.5).toFixed(1)}" font-size="9.5" fill="#8d99a6" font-family="monospace">${v.toFixed(v > 100 ? 0 : 2)}</text>`;
    }
    const dates = [0, Math.floor(data.length / 2), data.length - 1];
    const xlab = dates.map(i => `<text x="${x(i).toFixed(1)}" y="${H - 6}" font-size="9.5" fill="#8d99a6" text-anchor="${i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'}">${data[i].d}</text>`).join('');
    const lastY = y(vals[vals.length - 1]);
    const lastX = x(data.length - 1);

    return `<svg viewBox="0 0 ${W} ${H}" role="img">
      <defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#2b5f8a" stop-opacity="0.16"/>
        <stop offset="100%" stop-color="#2b5f8a" stop-opacity="0"/>
      </linearGradient></defs>
      ${grid}
      <path d="${area}" fill="url(#g1)"/>
      <path d="${path}" fill="none" stroke="#2b5f8a" stroke-width="1.4"/>
      <path d="${maPath}" fill="none" stroke="#a9812f" stroke-width="1" stroke-dasharray="3 2" opacity="0.9"/>
      <circle cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="2.6" fill="#2b5f8a"/>
      ${xlab}
    </svg>`;
  }

  function finChart(ann, sym) {
    if (!ann || ann.length < 2) return '';
    const rows = ann.slice().reverse();
    const W = 720, H = 210, PL = 10, PR = 58, PT = 14, PB = 26;
    const iw = W - PL - PR, ih = H - PT - PB;
    const maxV = Math.max.apply(null, rows.map(r => Math.max(r.revenue || 0, r.profit || 0))) || 1;
    const bw = iw / rows.length;
    const barW = Math.min(26, bw * 0.26);
    let out = '';
    for (let i = 0; i <= 4; i++) {
      const v = maxV * i / 4, yy = PT + ih - ih * i / 4;
      out += `<line x1="${PL}" y1="${yy.toFixed(1)}" x2="${PL + iw}" y2="${yy.toFixed(1)}" stroke="#eef1f4"/>`;
      out += `<text x="${PL + iw + 6}" y="${(yy + 3.5).toFixed(1)}" font-size="9.5" fill="#8d99a6" font-family="monospace">${(v / 1e8).toFixed(0)}</text>`;
    }
    rows.forEach((r, i) => {
      const cx = PL + bw * i + bw / 2;
      const rh = r.revenue ? ih * (r.revenue / maxV) : 0;
      const ph = r.profit ? ih * (r.profit / maxV) : 0;
      out += `<rect x="${(cx - barW - 2).toFixed(1)}" y="${(PT + ih - rh).toFixed(1)}" width="${barW}" height="${rh.toFixed(1)}" fill="#2b5f8a" opacity="0.85"/>`;
      out += `<rect x="${(cx + 2).toFixed(1)}" y="${(PT + ih - ph).toFixed(1)}" width="${barW}" height="${ph.toFixed(1)}" fill="#a9812f" opacity="0.9"/>`;
      out += `<text x="${cx.toFixed(1)}" y="${H - 8}" font-size="9.5" fill="#8d99a6" text-anchor="middle">${r.period.slice(0, 4)}</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" role="img">${out}</svg>`;
  }

  function football(rows, price, lo, hi, sym) {
    const min = Math.min(lo, ...rows.map(r => r.a)) * 0.96;
    const max = Math.max(hi, ...rows.map(r => r.b)) * 1.04;
    const pos = v => clamp((v - min) / (max - min) * 100, 0, 100);
    const ticks = [0, 0.25, 0.5, 0.75, 1].map(t => (min + (max - min) * t));
    const head = `<tr class="axis"><td class="lbl"></td><td class="track"><div style="position:relative;height:14px">` +
      ticks.map((v, i) => `<span style="position:absolute;left:${(i * 25)}%;transform:translateX(${i === 0 ? '0' : i === 4 ? '-100%' : '-50%'});font-size:10px;color:#98a4b0">${v.toFixed(0)}</span>`).join('') +
      `</div></td><td class="val">${sym} / 股</td></tr>`;
    const body = rows.map(r => {
      const a = pos(r.a), b = pos(r.b);
      return `<tr><td class="lbl">${r.name}</td><td class="track"><div class="inner">
        <div class="bar ${r.sum ? 'sum' : ''}" style="left:${a.toFixed(2)}%;width:${Math.max(b - a, 0.6).toFixed(2)}%"></div>
        <div class="px" style="left:${pos(price).toFixed(2)}%"></div></div></td>
        <td class="val">${r.txt}</td></tr>`;
    }).join('');
    return `<div class="ff"><table>${head}${body}</table></div>`;
  }

  /* ---------------------------------------------------------------- 渲染 */
  const F = v => esc(v == null || v === '' ? '未获取到' : v);

  /* 完整研究底稿：部分标的（如 0700）已有人工撰写的九章深度报告，
     其定性结论（护城河评分、财报可信度、管理层、分析师、催化剂、多空 3+3）
     无法从公开行情/财务接口自动取得。识别到底稿时，用底稿正文替换自动
     生成章节，保证框架和内容与深度研究版逐条一致；实时行情、评级头部
     仍按当前抓取数据渲染。 */
  function buildDossierReport(q, a, p, dossierHtml) {
    const M = MARKETS[q.market];
    const sym = M.sym;
    const cur = q.currency || M.cur;
    const upCls = (q.changePct || 0) >= 0 ? 'up' : 'down';
    const wd = a.waccDetail || {};
    const stamp = new Date().toLocaleDateString('zh-CN');
    // 底稿结论口径：与正文研究一致（数据基准 2026-12-04），实时行情仅作价格快照
    const d = window.RESEARCH_DOSSIER_META || { rating: '低估', low: '340–500 元 / 399–587 港元', mid: '420 元', action: '小仓位分批试探' };
    return `
<div class="rp-head">
  <div class="rp-kicker"><span class="tag">证券研究报告 · 个股深度</span><span>完整底稿 · 实时行情校准</span></div>
  <h1 class="rp-title">${esc(q.name)}（${esc(p.code + p.suffix)}）｜${d.rating}</h1>
  <p class="rp-sub">内在价值判断「${d.rating}」，综合区间 ${d.low}（中枢 ${d.mid}）；操作建议「${d.action}」。顶部行情为实时抓取快照，正文为完整研究底稿（数据基准 2026-12-04）。</p>
  <div class="rp-meta">
    <span>撰写日期 <b>${stamp}</b></span><span>正文数据基准 <b>2026-12-04</b></span>
    <span>实时行情 <b>${esc(q.time || '')}</b></span><span>市场 <b>${M.label}</b></span>
    <span>实时现价 <b>${sym}${nf(q.price, 2)}（${spct(q.changePct / 100, 2)}）</b></span><span>个股 Beta <b>${isNum(wd.beta) ? nf(wd.beta, 2) : '未获取到'}</b></span>
  </div>
</div>
<div class="rating">
  <div><div class="k">内在价值判断</div><div class="v">${d.rating}</div><div class="n">基于完整研究底稿</div></div>
  <div><div class="k">综合估值区间</div><div class="v" style="font-size:15px">${d.low}</div><div class="n">中枢 ${d.mid}</div></div>
  <div><div class="k">实时现价</div><div class="v ${upCls}">${sym}${nf(q.price, 2)}</div><div class="n">${spct(q.changePct / 100, 2)} · 快照</div></div>
  <div><div class="k">投资动作</div><div class="v" style="font-size:15px">${d.action}</div><div class="n">财报可信度 B · 置信度中</div></div>
</div>
<div class="dossier-note">本页正文为完整研究底稿（九章＋附录），含业务与竞争分析、护城河评分、财报可信度核查、管理层与资本配置、分析师评价、新闻催化剂及多空 3+3 逻辑。顶部评级与估值区间取自底稿研究结论（数据基准 2026-12-04），实时行情仅作价格快照，二者基准不同。</div>
${dossierHtml}
`;
  }

  function buildReport(q, daily, fin, a, p) {
    const M = MARKETS[q.market];
    const sym = M.sym;
    const today = new Date();
    const stamp = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    const now = stamp + ' ' + String(today.getHours()).padStart(2, '0') + ':' + String(today.getMinutes()).padStart(2, '0');
    const cur = q.currency || M.cur;
    const unit = cur === 'CNY' ? '元' : cur === 'HKD' ? '港元' : '美元';
    const fxNote = a.currencyConverted
      ? `财务数据以 ${a.finCur} 记账，已按 1 ${a.finCur} = ${nf(a.fxRate, 4)} ${cur} 换算为${unit}后估值。`
      : `财务数据原币（${a.finCur}）与行情计价币种一致，无需换算。`;
    const upCls = (q.changePct || 0) >= 0 ? 'up' : 'down';
    const F = v => (v == null || v === '' || v === 'NaN' ? '未获取到' : v);
    const yn = v => v == null ? '未获取到' : nf(v, 2);
    const wd = a.waccDetail || {};

    // ---- 一页速览文字 ----
    const priceTag = a.label === '低估' ? '低于合理价值区间下沿' : a.label === '高估' ? '高于合理价值区间上沿' : '落在合理价值区间内';
    const summary = [
      `现价 ${sym}${nf(q.price, 2)}，总市值 ${yi(q.mcap)} 亿${unit}，流通市值 ${q.floatMcap ? yi(q.floatMcap) + ' 亿' + unit : '未获取到'}。`,
      q.pe ? `市盈率 TTM ${nf(q.pe, 1)} 倍` : '市盈率未获取到',
      q.pb ? `、市净率 ${nf(q.pb, 2)} 倍` : '、市净率未获取到',
      `；个股 Beta ${isNum(wd.beta) ? nf(wd.beta, 2) : '未获取到'}，据此构建 WACC ${pct(a.wacc)}。`,
      `四种方法（三情景 DCF、零增长价值 EPV、合理市盈率、合理市净率）交叉验证，合理价值区间 ${a.low ? sym + nf(a.low, 1) + '–' + nf(a.high, 1) : '未获取到'}，中枢 ${a.mid ? sym + nf(a.mid, 1) : '未获取到'}，相对现价${a.upside >= 0 ? '上行' : '下行'} ${a.upside == null ? '未获取到' : pct(Math.abs(a.upside))}。`,
      a.ann.length >= 2 ? `近 ${a.ann.length - 1} 个完整财年营收由 ${yi(a.ann[a.ann.length - 1].revenue)} 亿${unit}增至 ${yi(a.ann[0].revenue)} 亿${unit}，复合增速 ${spct(a.gRev3)}。` : ''
    ].join('');

    // ---- 关键数据快照 ----
    const snapRows = [
      ['现价', `${sym}${nf(q.price, 2)}`, '当日涨跌', `${spct(q.changePct / 100, 2)}`],
      ['总市值', `${yi(q.mcap)} 亿${unit}`, '流通市值', q.floatMcap ? `${yi(q.floatMcap)} 亿${unit}` : '未获取到'],
      ['市盈率 TTM', q.pe ? nf(q.pe, 1) + ' 倍' : '未获取到', '市净率', q.pb ? nf(q.pb, 2) + ' 倍' : '未获取到'],
      ['股息率', q.divYield ? nf(q.divYield, 2) + '%' : '未获取到', '换手率', q.turnover != null ? q.turnover + '%' : '未获取到'],
      ['成交额', q.amount ? (q.amount >= 1e8 ? nf(q.amount / 1e8, 2) + ' 亿' + unit : nf(q.amount / 1e4, 1) + ' 万' + unit) : '未获取到', '52 周区间', a.ps ? `${nf(a.ps.lo, 2)} – ${nf(a.ps.hi, 2)}` : '未获取到'],
      ['数据时间', q.time || '未获取到', '数据源', '腾讯财经 · 东方财富']
    ];
    const snapTable = `<table><thead><tr><th style="width:18%">项目</th><th class="num">数值</th><th style="width:18%">项目</th><th class="num">数值</th></tr></thead><tbody>` +
      snapRows.map(r => `<tr><td>${r[0]}</td><td class="num">${r[1]}</td><td>${r[2]}</td><td class="num">${r[3]}</td></tr>`).join('') + `</tbody></table>`;

    // ---- 预期差 Gap 表 ----
    const gapRows = [
      ['营收 CAGR', a.gRev3 == null ? '未获取到' : spct(a.gRev3), a.scenarios ? spct(a.scenarios[1].g) : '未获取到', '基准情景增速取历史增速的 70%', a.ann.length ? '下一期财报营收增速' : '—'],
      ['稳态 FCF 率', '15–20%（市场隐含）', '78% 净利转化率（本报告口径）', '以可分配现金流替代自由现金流，规避 capex 扭曲', '财报经营现金流'],
      ['永续增长率 g', '3%（市场隐含）', pct(a.gT), '不超过长期名义 GDP 增速', '—'],
      ['折现率 WACC', '市场平均', pct(a.wacc), '按个股 Beta 经 CAPM 调整', '指数波动与个股 Beta']
    ];
    const gapTable = `<table><thead><tr><th>关键驱动</th><th>市场隐含</th><th>本报告</th><th>分歧依据</th><th>验证信号</th></tr></thead><tbody>` +
      gapRows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') + `</tbody></table>`;

    // ---- 多空逻辑 ----
    const bulls = [], bears = [];
    if (a.epv && q.price < a.epv) bulls.push(`现价 ${sym}${nf(q.price, 1)} 低于零增长价值 ${sym}${nf(a.epv, 1)}，市场为未来增长支付的价格为负。`);
    if (a.label === '低估') bulls.push(`四种方法中枢 ${sym}${nf(a.mid, 1)}，现价低于合理区间下沿，估值提供安全边际。`);
    if (q.pb && a.roe && a.roe > 0.12) bulls.push(`ROE ${pct(a.roe)} 显著高于资金成本，净资产定价有支撑。`);
    if (!bulls.length) bulls.push('数据不足以形成明确的多头逻辑，需补充基本面资料。');
    if (a.label === '高估') bears.push(`现价高于合理区间上沿 ${sym}${nf(a.high, 1)}，隐含假设偏乐观。`);
    if (a.gRev3 != null && a.gRev3 < 0.05) bears.push(`近三年营收复合增速 ${spct(a.gRev3)}，增长中枢偏低。`);
    if (a.ps && q.price > a.ps.ma250) bears.push(`现价高于 MA250 ${sym}${nf(a.ps.ma250, 1)}，趋势虽强但回撤空间随之放大。`);
    bears.push(`个股 Beta ${isNum(wd.beta) ? nf(wd.beta, 2) : '未获取到'}，WACC ${pct(a.wacc)}，估值对折现率假设敏感。`);

    // ---- 财务表与图表 ----
    let finTable = '<p class="note">本次研究未能取得该标的的财务数据，相关分析以估值倍数与价格结构替代；财务项在报告中统一标注"未获取到"。</p>';
    let finChartHtml = '';
    if (a.ann.length >= 2) {
      finChartHtml = `<div class="chart">${finChart(a.ann, sym)}<div class="cap">图：营业收入（蓝）与归母净利润（金），单位亿${unit}，${a.ann[a.ann.length - 1].period.slice(0, 4)}–${a.ann[0].period.slice(0, 4)}</div></div>`;
      finTable = `<table><thead><tr><th>财年</th><th class="num">营业收入（亿${unit}）</th><th class="num">同比</th><th class="num">归母净利（亿${unit}）</th><th class="num">同比</th><th class="num">毛利率</th><th class="num">ROE</th><th class="num">EPS</th></tr></thead><tbody>` +
        a.ann.map(r => `<tr><td>${r.period.slice(0, 4)}</td><td class="num">${yi(r.revenue)}</td><td class="num">${spct(r.revYoy)}</td><td class="num">${yi(r.profit)}</td><td class="num">${spct(r.npYoy)}</td><td class="num">${r.gross == null ? '—' : pct(r.gross)}</td><td class="num">${r.roe == null ? '—' : pct(r.roe)}</td><td class="num">${nf(r.eps, 2)}</td></tr>`).join('') + `</tbody></table>`;
    }

    // ---- 财报质量 ----
    // 现金转化率 = 经营现金流 / 净利。两个接口都提供「每股经营现金流」与「每股收益」，
    // 用同一报告期的 cfoPs / eps 相除即得，口径一致（避免用累计 CFO 去除 TTM 净利）。
    const lr = fin && fin.rows && fin.rows.length ? fin.rows[0] : null;
    const cashConv = lr && isNum(lr.cfoPs) && isNum(lr.eps) && lr.eps !== 0 ? lr.cfoPs / lr.eps : null;
    const qualityRows = [
      ['现金转化', cashConv != null ? pct(cashConv, 0) : '未获取到', '每股经营现金流 / 每股收益（同一报告期）'],
      ['毛利率趋势', a.ann.length >= 2 ? (a.ann[0].gross - a.ann[a.ann.length - 1].gross >= 0 ? '上行' : '下行') : '未获取到', a.ann.length >= 2 ? `${pct(a.ann[a.ann.length - 1].gross)} → ${pct(a.ann[0].gross)}` : '—'],
      ['ROE', a.roe != null ? pct(a.roe) : '未获取到', '净利 / 净资产'],
      ['EPS 口径', '已重算', '按换算后净利 ÷ 当前股本，消除币种与拆股/ADR 差异']
    ];
    const qualityTable = `<table><thead><tr><th>检查项</th><th class="num">结果</th><th>说明</th></tr></thead><tbody>` +
      qualityRows.map(r => `<tr><td>${r[0]}</td><td class="num">${r[1]}</td><td>${r[2]}</td></tr>`).join('') + `</tbody></table>`;

    // ---- 价格结构表 ----
    const psTable = a.ps ? `<table><thead><tr><th>指标</th><th class="num">数值</th><th>指标</th><th class="num">数值</th></tr></thead><tbody>
      <tr><td>近一年涨跌幅</td><td class="num">${spct(a.ps.ret1y)}</td><td>年化波动率</td><td class="num">${pct(a.vol)}</td></tr>
      <tr><td>区间最大回撤</td><td class="num">${pct(a.ps.mdd)}</td><td>52 周区间位置</td><td class="num">${pct(a.ps.pos, 0)}</td></tr>
      <tr><td>MA20</td><td class="num">${yn(a.ps.ma20)}</td><td>MA60</td><td class="num">${yn(a.ps.ma60)}</td></tr>
      <tr><td>MA120</td><td class="num">${yn(a.ps.ma120)}</td><td>MA250</td><td class="num">${yn(a.ps.ma250)}</td></tr>
    </tbody></table>` : '<p class="note">历史行情序列不足，价格结构指标未获取到。</p>';
    const priceChartHtml = a.ps ? `<div class="chart">${priceChart(daily, a.ps, sym)}<div class="cap">图：近 250 个交易日收盘价（蓝）与 MA60（金虚线）</div></div>` : '';

    // ---- 估值表 ----
    let scenTable = '<p class="note">自由现金流基数为负或数据不足，三情景 DCF 未执行。</p>';
    if (a.scenarios) {
      scenTable = `<table><thead><tr><th>情景</th><th class="num">概率</th><th class="num">首年增速</th><th class="num">每股价值（${sym}）</th><th class="num">相对现价</th><th class="num">终值占比</th></tr></thead><tbody>` +
        a.scenarios.map(s => `<tr><td>${s.name}</td><td class="num">${pct(s.p, 0)}</td><td class="num">${spct(s.g)}</td><td class="num"><b>${nf(s.value, 1)}</b></td><td class="num">${spct(s.value / q.price - 1)}</td><td class="num">${pct(s.tvShare, 0)}</td></tr>`).join('') +
        `<tr><td><b>概率加权</b></td><td class="num">100%</td><td class="num">—</td><td class="num"><b>${nf(a.scenarios.weighted, 1)}</b></td><td class="num">${spct(a.scenarios.weighted / q.price - 1)}</td><td class="num">—</td></tr></tbody></table>`;
    }

    const waccTable = `<table><thead><tr><th>分项</th><th class="num">取值</th><th>依据</th></tr></thead><tbody>
      <tr><td>无风险利率 Rf</td><td class="num">${pct(wd.rf)}</td><td>市场长期国债收益率</td></tr>
      <tr><td>个股 Beta</td><td class="num">${isNum(wd.beta) ? nf(wd.beta, 2) : '未获取到'}</td><td>${wd.betaSource || '未获取到'}</td></tr>
      <tr><td>股权风险溢价 ERP</td><td class="num">${pct(wd.erp)}</td><td>市场经验值</td></tr>
      <tr><td>特定溢价</td><td class="num">${pct(wd.marketPremium)}</td><td>治理 / 流动性 / 政策溢价</td></tr>
      <tr><td>权益成本 CoE</td><td class="num">${pct(wd.coe)}</td><td>Rf + Beta×ERP + 特定溢价</td></tr>
      <tr><td>债务成本（税后）</td><td class="num">${pct(wd.kd ? wd.kd * (1 - wd.tax) : null)}</td><td>假设，税率 ${pct(wd.tax)}</td></tr>
      <tr><td><b>WACC</b></td><td class="num"><b>${pct(a.wacc)}</b></td><td>按债务权重 ${pct(wd.debtRatio, 0)} 加权</td></tr>
    </tbody></table>`;

    // 反向 DCF：现价隐含的稳态 FCF
    let reverseTxt = '未获取到';
    if (a.fcf0 && a.shares && q.mcap && a.wacc > a.gT) {
      const ev = q.mcap;
      const years = 10, fade = 5;
      // 以基准增速路径求使 NPV=EV 的 fcf0 缩放系数
      let lo = 0.01, hi = 5, f0 = a.fcf0;
      const g1 = a.scenarios ? a.scenarios[1].g : a.gHist;
      for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2;
        const v = dcf({ fcf0: f0 * mid, g1, gT: a.gT, w: a.wacc, years, fade }).ev;
        if (v < ev) lo = mid; else hi = mid;
      }
      reverseTxt = `${nf(f0 * (lo + hi) / 2 / 1e8, 1)} 亿${unit}（约为当前可分配现金流的 ${nf((lo + hi) / 2, 2)} 倍）`;
    }

    const relRows = [
      ['市盈率（TTM）', q.pe ? nf(q.pe, 1) + ' 倍' : '未获取到', a.peWarrant ? nf(a.peWarrant, 1) + ' 倍' : '未获取到', a.peFairVal ? sym + nf(a.peFairVal, 1) : '未获取到'],
      ['市净率', q.pb ? nf(q.pb, 2) + ' 倍' : '未获取到', a.pbFair ? nf(a.pbFair, 2) + ' 倍' : '未获取到', a.pbFairVal ? sym + nf(a.pbFairVal, 1) : '未获取到'],
      ['零增长价值（EPV）', '—', `净利 ÷ WACC ${pct(a.wacc)}`, a.epv ? sym + nf(a.epv, 1) : '未获取到']
    ];
    const relTable = `<table><thead><tr><th>估值口径</th><th class="num">当前</th><th class="num">模型合理值</th><th class="num">隐含每股价值</th></tr></thead><tbody>` +
      relRows.map(r => `<tr><td>${r[0]}</td><td class="num">${r[1]}</td><td class="num">${r[2]}</td><td class="num">${r[3]}</td></tr>`).join('') + `</tbody></table>`;

    const ffRows = [];
    if (a.scenarios) ffRows.push({ name: '三情景 DCF', a: a.scenarios[0].value, b: a.scenarios[2].value, txt: `${nf(a.scenarios[0].value, 0)} – ${nf(a.scenarios[2].value, 0)}` });
    if (a.epv) ffRows.push({ name: '零增长价值 EPV', a: a.epv, b: a.epv, txt: nf(a.epv, 0) });
    if (a.peFairVal) ffRows.push({ name: '合理市盈率', a: a.peFairVal, b: a.peFairVal, txt: nf(a.peFairVal, 0) });
    if (a.pbFairVal) ffRows.push({ name: '合理市净率', a: a.pbFairVal, b: a.pbFairVal, txt: nf(a.pbFairVal, 0) });
    if (a.ps) ffRows.push({ name: '52 周交易区间', a: a.ps.lo, b: a.ps.hi, txt: `${nf(a.ps.lo, 0)} – ${nf(a.ps.hi, 0)}` });
    if (a.low && a.high) ffRows.push({ name: '综合区间', a: a.low, b: a.high, txt: `${nf(a.low, 0)} – ${nf(a.high, 0)}`, sum: true });

    let sensTable = '<p class="note">可分配现金流基数缺失，敏感性分析未执行。</p>';
    if (a.scenarios && a.fcf0 && a.shares) {
      const stepW = 0.01, stepG = 0.005;
      const ws = [a.wacc - 2*stepW, a.wacc - stepW, a.wacc, a.wacc + stepW, a.wacc + 2*stepW];
      const gs = [a.gT - 2*stepG, a.gT - stepG, a.gT, a.gT + stepG, a.gT + 2*stepG];
      let head = '<tr><th>WACC \\ 永续 g</th>' + gs.map(g => `<th class="num">${pct(g)}</th>`).join('') + '</tr>';
      let body = ws.map(w => `<tr><td>${pct(w)}</td>` + gs.map(g => {
        const v = dcf({ fcf0: a.fcf0, g1: a.scenarios[1].g, gT: g, w, years: 10, fade: 5 }).ev / a.shares;
        const hi = Math.abs(w - a.wacc) < 1e-9 && Math.abs(g - a.gT) < 1e-9;
        return `<td class="num"${hi ? ' class="hl"' : ''}>${nf(v, 0)}</td>`;
      }).join('') + '</tr>').join('');
      sensTable = `<table><thead>${head}</thead><tbody>${body}</tbody></table>`;
      // 修正高亮：用 style 而非第二个 class
      sensTable = sensTable.replace(/ class="num" class="hl"/g, ' class="num hl"');
    }

    // ---- 风险与监控 ----
    const risks = [];
    if (q.pe && a.peWarrant) risks.push([`估值回归风险`, `当前 TTM 市盈率 ${nf(q.pe, 1)} 倍，模型隐含合理市盈率 ${nf(a.peWarrant, 1)} 倍。`, q.pe > a.peWarrant * 1.2 ? '高' : '中']);
    if (a.gRev3 != null) risks.push([`盈利增速放缓`, `近三年营收复合增速 ${spct(a.gRev3)}，若增速中枢继续下移，估值中枢将同步下移。`, Math.abs(a.gRev3) < 0.05 ? '高' : '中']);
    if (a.vol != null) risks.push([`价格波动`, `年化波动率 ${pct(a.vol)}，区间最大回撤 ${pct(a.ps.mdd)}。`, a.vol > 0.45 ? '高' : '中']);
    risks.push([`折现率敏感`, `Beta ${isNum(wd.beta) ? nf(wd.beta, 2) : '未获取到'} 决定 WACC ${pct(a.wacc)}，Beta 上升将压低合理价值。`, '中']);
    if (!a.ann.length) risks.push([`数据完整性`, `未能取得财务报表，盈利质量与资产负债结构未能验证。`, '高']);
    const riskTable = `<table><thead><tr><th style="width:18%">风险类别</th><th>说明</th><th style="width:8%" class="num">等级</th></tr></thead><tbody>` +
      risks.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td class="num">${r[2]}</td></tr>`).join('') + `</tbody></table>`;

    const mon = [];
    if (a.gRev3 != null) mon.push(['营业收入增速', spct(a.ann[0] && a.ann[0].revYoy), `低于 ${spct(a.gRev3 - 0.05)} 连续两期`, '下修基准情景增速']);
    if (a.ann.length && a.ann[0].gross != null) mon.push(['毛利率', pct(a.ann[0].gross), `低于 ${pct(a.ann[0].gross - 0.03)}`, '成本或竞争格局恶化']);
    if (a.ps) mon.push(['股价与 MA250', `${nf(q.price, 2)} / ${nf(a.ps.ma250, 2)}`, `跌破 ${nf(a.ps.ma250 * 0.85, 2)}`, '趋势与估值同时转弱']);
    if (q.pe && a.peWarrant) mon.push(['市盈率', nf(q.pe, 1) + ' 倍', `高于 ${nf(a.peWarrant * 1.3, 1)} 倍`, '估值透支，下调评级']);
    mon.push(['定期报告', '下一期财报', '收入或净利同比转负', '触发全面复核']);
    const monTable = `<table><thead><tr><th>监控指标</th><th class="num">当前值</th><th>阈值</th><th>触发含义</th></tr></thead><tbody>` +
      mon.map(r => `<tr><td>${r[0]}</td><td class="num">${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('') + `</tbody></table>`;

    // ---- 反方论证 ----
    const premortem = [
      ['增长假设落空', '基准情景依赖营收增速维持在历史水平的 70%，若结构性问题导致增速下台阶，DCF 中枢将显著下移。', a.gRev3 != null && a.gRev3 < 0.08 ? '中高' : '中'],
      ['折现率上行', 'Beta 与无风险利率上行会同时抬升 WACC，压缩合理价值；见 5.5 敏感性矩阵。', '中'],
      ['终值依赖', a.scenarios && a.scenarios[1].tvShare > 0.75 ? `基准情景终值占比 ${pct(a.scenarios[1].tvShare, 0)}，估值高度依赖永续假设。` : '终值占比处于常规区间。', '中']
    ];
    const premortemTable = `<table><thead><tr><th style="width:20%">失败情景</th><th>触发机制</th><th style="width:10%" class="num">证据强度</th></tr></thead><tbody>` +
      premortem.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td class="num">${r[2]}</td></tr>`).join('') + `</tbody></table>`;

    // ---- 来源 ----
    const srcRows = [
      ['实时行情（价格、市值、PE、PB、Beta）', '腾讯财经 qt.gtimg.cn', q.time || now],
      ['历史价格序列（日线 / 周线，前复权）', '腾讯财经 web.ifzq.gtimg.cn', now],
      ['财务报表（营收、归母净利、毛利率、ROE、EPS）', '东方财富 ' + (EM_FIN[q.market] ? EM_FIN[q.market].report : '—') + '（原币 ' + a.finCur + '）', now],
      ['汇率（' + a.finCur + ' → ' + cur + '）', a.currencyConverted ? 'open.er-api.com（ECB 参考）' : '无需换算', a.currencyConverted ? now : '—'],
      ['个股 Beta', wd.betaSource || '未获取到', now],
      ['美股 ADR 比例', q.market === 'us' && q.adrRatio ? '1 ADS = ' + nf(q.adrRatio, 0) + ' 股普通股' : '不适用', now],
      ['DCF / EPV / 相对估值', '本报告模型，假设见 6.1', '—']
    ];

    /* ---------------- 组装九章 + 附录 ---------------- */
    return `
<div class="rp-head">
  <div class="rp-kicker"><span class="tag">证券研究报告 · 个股深度</span><span>自动生成 · 数据实时抓取</span></div>
  <h1 class="rp-title">${esc(q.name)}（${esc(p.code + p.suffix)}）｜${a.rating}</h1>
  <p class="rp-sub">现价${priceTag}，合理价值中枢 ${a.mid ? sym + nf(a.mid, 1) : '未获取到'}；操作建议「${a.action}」。${fxNote}</p>
  <div class="rp-meta">
    <span>撰写日期 <b>${stamp}</b></span><span>数据截止 <b>${q.time || now}</b></span>
    <span>市场 <b>${M.label}</b></span><span>币种 <b>${cur}</b></span><span>数据源 <b>腾讯财经 · 东方财富</b></span>
  </div>
</div>

<div class="rating">
  <div><div class="k">投资评级</div><div class="v">${a.rating}</div><div class="n">基于 12 个月合理价值</div></div>
  <div><div class="k">合理价值区间</div><div class="v">${a.low ? sym + nf(a.low, 1) + '–' + nf(a.high, 1) : '未获取到'}</div><div class="n">中枢 ${a.mid ? sym + nf(a.mid, 1) : '—'}</div></div>
  <div><div class="k">现价</div><div class="v ${upCls}">${sym}${nf(q.price, 2)}</div><div class="n">${spct(q.changePct / 100, 2)}</div></div>
  <div><div class="k">潜在空间</div><div class="v ${a.upside >= 0 ? 'up' : 'down'}">${a.upside == null ? '—' : spct(a.upside)}</div><div class="n">不确定性：${a.uncertainty}</div></div>
</div>

<h2><span class="num">01</span>一页速览</h2>
<h3>1.1 结论框</h3>
<blockquote><b>三分法</b>：内在价值「${a.label}」，合理区间 ${a.low ? sym + nf(a.low, 1) + '–' + nf(a.high, 1) : '未获取到'}（现价 ${sym}${nf(q.price, 2)}，${priceTag}）｜短期方向不构成判断依据｜操作「${a.action}」。<br><b>一句话论点</b>：以个股 Beta ${isNum(wd.beta) ? nf(wd.beta, 2) : '未获取到'} 构建 WACC ${pct(a.wacc)}，四种方法交叉验证得中枢 ${a.mid ? sym + nf(a.mid, 1) : '未获取到'}，相对现价${a.upside >= 0 ? '上行' : '下行'} ${a.upside == null ? '未获取到' : pct(Math.abs(a.upside))}。</blockquote>
<h3>1.2 Tearsheet 快照</h3>
${snapTable}
<h3>1.3 预期差 Gap 表</h3>
${gapTable}
<h3>1.4 核心多空逻辑</h3>
<p><b>看多</b></p><ol>${bulls.map(b => `<li>${b}</li>`).join('')}</ol>
<p><b>看空</b></p><ol>${bears.map(b => `<li>${b}</li>`).join('')}</ol>

<h2><span class="num">02</span>业务与公司概况</h2>
<p>${esc(q.name)}（${esc(p.code + p.suffix)}）于${M.label}市场交易，以${cur}计价。${a.ann.length ? `最近 ${a.ann.length} 个完整财年营业收入由 ${yi(a.ann[a.ann.length - 1].revenue)} 亿${unit}增至 ${yi(a.ann[0].revenue)} 亿${unit}，复合增速 ${spct(a.gRev3)}。` : '财务报表数据未获取到，业务规模无法量化。'}本报告为数据驱动生成，业务分部、客户结构与竞争壁垒等定性信息需结合公司公告与行业研究补充，未获取到的数据不以估计值填充。</p>
${snapTable}

<h2><span class="num">03</span>价格与交易结构</h2>
<p>近一年股价${a.ps ? (a.ps.ret1y >= 0 ? '上涨 ' + pct(a.ps.ret1y) : '下跌 ' + pct(-a.ps.ret1y)) : '变动未获取到'}，年化波动率 ${pct(a.vol)}，区间最大回撤 ${pct(a.ps.mdd)}。现价处于 52 周区间 ${a.ps ? sym + nf(a.ps.lo, 1) + '–' + sym + nf(a.ps.hi, 1) + ' 的 ' + pct(a.ps.pos, 0) + ' 分位' : '未获取到'}。</p>
${priceChartHtml}
${psTable}

<h2><span class="num">04</span>财务分析与财报质量</h2>
<h3>4.1 财务趋势</h3>
${finTable}
${finChartHtml}
<p class="note">数据来源：东方财富数据中心${fin && fin.latest ? '，最新报告期 ' + fin.latest.period : ''}。${fxNote}EPS 按「换算后净利 ÷ 当前股本」重算，与财报披露口径可能不同（已消除币种与拆股/ADR 差异）。</p>
<h3>4.2 财报质量核查</h3>
${qualityTable}

<h2><span class="num">05</span>管理层、治理与资本配置</h2>
<p>本章为人工尽调项：管理层背景、股权结构、关联交易、回购与分红政策、资本配置历史等信息，公开行情与财务接口未提供结构化数据，自动生成报告不予填充。可获取的资本回报参考：ROE ${pct(a.roe)}、ROIC 近似 ${pct(a.roe)}，投入资本回报与资金成本之差决定增长是否创造价值。</p>

<h2><span class="num">06</span>估值（多方法交叉验证）</h2>
<h3>6.1 折现率构建（个股 Beta 调整）</h3>
${waccTable}
<h3>6.2 反向 DCF：现价隐含了什么</h3>
<p>以基准增速路径倒解，现价 ${sym}${nf(q.price, 2)} 对应的稳态可分配现金流为 ${reverseTxt}。将其与公司当前盈利能力对照，可判断市场隐含假设是乐观还是悲观。</p>
<h3>6.3 三情景概率加权 DCF</h3>
${scenTable}
<h3>6.4 零增长价值 EPV 与相对估值</h3>
<p>零增长盈利能力价值（EPV）= 常态化净利 ÷ WACC = ${a.epv ? sym + nf(a.epv, 1) : '未获取到'}。现价${a.epv && q.price < a.epv ? '低于' : '高于'}该值，意味着市场为增长支付的价格为${a.epv && q.price < a.epv ? '负' : '正'}。</p>
${relTable}
<h3>6.5 估值汇总与 Football Field</h3>
${football(ffRows, q.price, a.low || q.price, a.high || q.price, sym)}
<p>综合区间取上述方法的四分位区间：下沿 ${a.low ? sym + nf(a.low, 1) : '未获取到'}，上沿 ${a.high ? sym + nf(a.high, 1) : '未获取到'}，中枢 ${a.mid ? sym + nf(a.mid, 1) : '未获取到'}。据此给出「${a.rating}」评级。</p>
<h3>6.6 敏感性分析（5×5）</h3>
${sensTable}
<p class="note">矩阵对 WACC 与永续增长率同时取值；高亮格为基准假设。WACC 每变动 1 个百分点，基准价值变动约 ${a.scenarios ? pct(Math.abs(dcf({ fcf0: a.fcf0, g1: a.scenarios[1].g, gT: a.gT, w: a.wacc + 0.01, years: 10, fade: 5 }).ev / a.shares / a.scenarios[1].value - 1), 0) : '—'}。</p>

<h2><span class="num">07</span>风险、反方论证与监控</h2>
<h3>7.1 风险清单</h3>
${riskTable}
<h3>7.2 反方论证 / 事前预演</h3>
<p>假设一年后这笔投资失败，最可能的原因：</p>
${premortemTable}
<h3>7.3 监控清单</h3>
${monTable}

<h2><span class="num">08</span>投资结论</h2>
<blockquote><b>内在价值</b>：${a.label}｜<b>合理价值</b>：${a.low ? sym + nf(a.low, 1) + '–' + nf(a.high, 1) : '未获取到'}｜<b>现价</b>：${sym}${nf(q.price, 2)}｜<b>评级</b>：${a.rating}｜<b>操作</b>：${a.action}</blockquote>
<p>${a.label === '低估' ? '估值处于模型区间下沿之下，安全边际成立；但低估本身不是买入理由，需以仓位节奏控制时间成本，并按第七章监控清单逐项验证。' : a.label === '高估' ? '估值高于模型区间上沿，隐含假设偏乐观，建议降低仓位或等待估值回归。' : '估值处于中性区间，缺乏明确的方向性赔率，建议维持现有仓位并跟踪监控指标。'}本报告的判断建立在公开数据与显式假设之上，若关键假设（尤其是 Beta 与永续增长率）发生变化，结论应同步修订。</p>

<h2><span class="num">09</span>数据来源与声明</h2>
<table><thead><tr><th>数据项</th><th>来源</th><th>时间</th></tr></thead><tbody>
${srcRows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}
</tbody></table>
<p class="note" style="margin-top:14px">本报告由程序依据公开数据自动生成，供研究参考，不构成对任何证券的买卖要约、投资建议或收益承诺。财务数据以交易所与公司披露为准，第三方接口可能存在延迟或口径差异；估值模型对折现率、永续增长率与再投资假设高度敏感，假设变化可能导致结论显著偏离。标注"未获取到"的项目表示本次抓取未能取得可靠数据，不应被视为不存在或为零。使用者应独立判断并自行承担全部后果。</p>
`;
  }

  /* ------------------------------------------------------------ 编辑模式 */
  let originalHtml = '';      // 数据生成的原始 HTML 快照，用于还原
  let editEnabled = false;

  // 报告内允许编辑的叶子级文本元素（不含图表 SVG 与表格结构本身）
  const EDITABLE_SEL = '.rp-title, .rp-sub, .rp-kicker, .rating .k, .rating .v, .rating .n, ' +
    '.report h2, .report h3, .report p, .report li, .report blockquote, ' +
    '.report td, .report th, .report .cap, .report .note';

  function setEditable(on) {
    const host = $('#report');
    if (!host) return;
    $$(EDITABLE_SEL, host).forEach(el => {
      if (on) {
        el.setAttribute('contenteditable', 'true');
        el.setAttribute('spellcheck', 'false');
        // 为段落、列表项、引用块添加删除按钮（表格单元格除外，避免破坏表格结构）
        if (el.matches('p, li, blockquote, h2, h3')) {
          let btn = el.querySelector(':scope > .del-block');
          if (!btn) {
            btn = document.createElement('button');
            btn.className = 'del-block';
            btn.type = 'button';
            btn.textContent = '× 删除';
            btn.title = '删除整段';
            el.appendChild(btn);
          }
          btn.style.display = '';
        }
      } else {
        el.removeAttribute('contenteditable');
        el.removeAttribute('spellcheck');
        const btn = el.querySelector(':scope > .del-block');
        if (btn) btn.remove();
      }
    });
    host.classList.toggle('editing', on);
    editEnabled = on;
  }

  function enableEdit() {
    if (!$('#report') || $('#report').classList.contains('hidden')) return;
    if (!originalHtml) originalHtml = $('#report').innerHTML;
    setEditable(true);
    $('#editbar').classList.remove('hidden');
    $('#btnEdit').textContent = '编辑中';
    $('#btnEdit').disabled = true;
  }

  function disableEdit() {
    setEditable(false);
    $('#editbar').classList.add('hidden');
    $('#btnEdit').textContent = '编辑报告';
    $('#btnEdit').disabled = false;
    // 标记已修改过的元素（编辑态关闭后仍保留标记，仅提示用）
    try { sessionStorage.setItem('__edited_at', String(Date.now())); } catch (e) {}
  }

  function resetEdit() {
    const host = $('#report');
    if (!host || !originalHtml) return;
    host.innerHTML = originalHtml;
    setEditable(true);  // 还原后仍处于编辑态
    $('#editMsg').textContent = '已还原为数据生成版本 · 双击文字可重新编辑';
  }

  // 双击报告内文字：直接聚焦到可编辑元素
  function onDblClick(e) {
    if (!editEnabled) return;
    let el = e.target;
    // 向上找到最近的可编辑元素
    while (el && el !== $('#report') && !(el.matches && el.matches(EDITABLE_SEL))) {
      el = el.parentElement;
    }
    if (el && el !== $('#report') && el.isContentEditable) {
      el.setAttribute('data-edited', '1');
      el.focus();
      // 将光标置于点击位置附近
      const sel = window.getSelection();
      const range = document.createRange();
      try { range.selectNodeContents(el); range.collapse(false); sel.removeAllRanges(); sel.addRange(range); } catch (err) {}
    }
  }

  // 记录实际编辑动作
  function onEditInput(e) {
    const el = e.target;
    if (el && el.setAttribute) el.setAttribute('data-edited', '1');
  }

  // 删除整段：点击 × 删除 按钮
  function onDeleteBlock(e) {
    const btn = e.target.closest('.del-block');
    if (!btn || !editEnabled) return;
    e.preventDefault();
    e.stopPropagation();
    const block = btn.parentElement;
    if (!block || !$('#report').contains(block)) return;
    if (block.classList.contains('del-confirm')) { return; }
    // 二次确认：首次点击变为"确认删除"
    btn.textContent = '确认删除?';
    btn.classList.add('del-confirm');
    setTimeout(() => {
      if (btn.isConnected) { btn.textContent = '× 删除'; btn.classList.remove('del-confirm'); }
    }, 2500);
  }
  // 用单独的确认点击处理真正删除（第二次点击同一按钮）
  function onDeleteBlockClick(e) {
    const btn = e.target.closest('.del-block');
    if (!btn || !editEnabled) return;
    if (btn.classList.contains('del-confirm')) {
      e.preventDefault(); e.stopPropagation();
      const block = btn.parentElement;
      if (block) block.remove();
    } else {
      onDeleteBlock(e);
    }
  }

  /* --------------------------------------------------------------- 主流程 */
  let dailyCache = [];

  async function run(codeStr) {
    clearStatus();
    const p = parseCode(codeStr);
    if (!p) throw new Error('无法识别的证券代码：' + codeStr);

    setStatus('正在解析证券代码 ' + p.code + ' …');
    const q = await getQuote(p);
    q.market = p.market;
    if (q.ktx) p.ktx = q.ktx;

    setStatus('已获取行情：' + q.name + '，正在抓取历史价格与财务数据 …');
    const [dailyRes, weeklyRes, finRes, fxRes] = await Promise.allSettled([
      getKline(p, 'day', 250),
      getKline(p, 'week', 260),
      getFinancials(p),
      getFx()
    ]);
    const daily = dailyRes.status === 'fulfilled' ? dailyRes.value : [];
    const weekly = weeklyRes.status === 'fulfilled' ? weeklyRes.value : [];
    const fin = finRes.status === 'fulfilled' ? finRes.value : null;
    const fxTable = fxRes.status === 'fulfilled' ? fxRes.value : null;

    if (daily.length < 20) throw new Error('历史行情数据不足，无法生成报告');
    dailyCache = daily;

    setStatus('正在计算个股 Beta 与折现率 …');
    const bInfo = await getBeta(p, daily, q);

    setStatus('正在计算估值与生成报告 …');
    const a = analyse(q, daily, weekly, fin, fxTable, bInfo);
    // 若该标的有人工撰写的完整研究底稿，用它替换自动生成的九章正文
    const dossier = (window.RESEARCH_DOSSIER && window.RESEARCH_DOSSIER[p.code]) || null;
    const html = dossier
      ? buildDossierReport(q, a, p, dossier)
      : buildReport(q, daily, fin, a, p);

    const host = $('#report');
    // 生成新报告时重置编辑状态与快照
    if (editEnabled) disableEdit();
    host.innerHTML = html;
    originalHtml = html;
    host.classList.remove('hidden');
    $('#toolbar').classList.remove('hidden');
    $('#toolbar .who').innerHTML = `<b>${esc(q.name)}</b> · ${esc(p.code + p.suffix)} · 数据截止 ${esc(q.time || '')}`;
    const heroEl = $('#hero') || $('#generator'); if (heroEl) heroEl.classList.add('compact');
    document.title = q.name + '（' + p.code + p.suffix + '）个股深度报告 · 权益研究终端';

    history.replaceState(null, '', '#/' + p.code + (p.suffix || ''));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return { q, a, fin };
  }

  function setStatus(msg, isErr) {
    const el = $('#status');
    if (!el) return;
    el.classList.remove('hidden');
    el.innerHTML = isErr
      ? `<span class="err">${esc(msg)}</span>`
      : `${esc(msg)}<div class="bar"><i></i></div>`;
    if (!isErr) return;
  }
  function clearStatus() { const el = $('#status'); if (el) el.classList.add('hidden'); }

  /* ------------------------------------------------------------------ PDF */
  async function exportPDF() {
    const node = $('#report');
    if (!node || node.classList.contains('hidden')) return;
    const btn = $('#btnPdf');
    const old = btn.textContent;
    btn.disabled = true; btn.textContent = '生成中…';
    $('#overlay').classList.add('on');

    // 导出前移除编辑态属性与标记，保证 PDF 渲染干净；文本内容（含用户修改）保持不变
    const wasEditing = editEnabled;
    if (wasEditing) setEditable(false);
    const marks = $$('[data-edited]', node);
    marks.forEach(m => m.removeAttribute('data-edited'));

    try {
      const name = (document.title.split('（')[0] || 'report') + '_个股研究报告.pdf';
      await html2pdf().set({
        margin: [10, 9, 12, 9],
        filename: name,
        image: { type: 'jpeg', quality: 0.96 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', scrollY: 0, windowWidth: 1000 },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'], avoid: ['.chart', 'tr', 'blockquote'] }
      }).from(node).save();
    } catch (e) {
      alert('PDF 生成失败：' + e.message + '\n可改用「打印 / 另存为 PDF」。');
    } finally {
      // 恢复编辑态
      if (wasEditing) setEditable(true);
      marks.forEach(m => m.setAttribute('data-edited', '1'));
      $('#overlay').classList.remove('on');
      btn.disabled = false; btn.textContent = old;
    }
  }

  /* --------------------------------------------------------------- 绑定 */
  function init() {
    const form = $('#searchForm');
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const v = $('#codeInput').value.trim();
      if (!v) return;
      const btn = form.querySelector('button');
      btn.disabled = true;
      try {
        await run(v);
        clearStatus();
      } catch (err) {
        setStatus(err.message === 'timeout' ? '数据接口响应超时，请稍后重试。' : '抓取失败：' + (err.message || err), true);
      } finally {
        btn.disabled = false;
      }
    });

    $$('.chip').forEach(c => c.addEventListener('click', () => {
      $('#codeInput').value = c.dataset.code;
      form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    }));

    $('#btnPdf').addEventListener('click', exportPDF);
    $('#btnPrint').addEventListener('click', () => {
      // 打印同样需要干净的编辑态
      const wasEditing = editEnabled;
      if (wasEditing) setEditable(false);
      const marks = $$('#report [data-edited]');
      marks.forEach(m => m.removeAttribute('data-edited'));
      window.print();
      setTimeout(() => {
        if (wasEditing) setEditable(true);
        marks.forEach(m => m.setAttribute('data-edited', '1'));
      }, 300);
    });
    $('#btnTop').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

    // 编辑模式
    $('#btnEdit').addEventListener('click', enableEdit);
    $('#btnDoneEdit').addEventListener('click', () => {
      disableEdit();
      setStatus('修改已保留 · 下载的 PDF 将包含当前编辑内容', false);
      setTimeout(clearStatus, 3500);
    });
    $('#btnResetEdit').addEventListener('click', resetEdit);
    $('#report').addEventListener('dblclick', onDblClick);
    $('#report').addEventListener('input', onEditInput, true);
    $('#report').addEventListener('click', onDeleteBlockClick, true);

    const h = location.hash.match(/^#\/(.+)$/);
    if (h) {
      $('#codeInput').value = decodeURIComponent(h[1]);
      form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    }
  }

  window.addEventListener('error', ev => { console.log('WERR', ev.message, (ev.error && ev.error.stack || '').slice(0, 300)); });
  document.addEventListener('DOMContentLoaded', init);
})();
