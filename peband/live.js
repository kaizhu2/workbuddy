/* 实时数据层 —— 全部在浏览器里直接请求，GitHub Pages 也能跑
 *
 * 四条数据链，按市场分流：
 *
 *   1. 行情        腾讯 qt.gtimg.cn         A股 / 港股 / 美股 / 指数，实时价 + 成交时间
 *   2. 月线(不复权) 腾讯 kline/kline         120 个月收盘价，估值带的价格轴
 *   3. 财报 / 估值  东方财富 datacenter
 *        A 股      RPT_VALUEANALYSIS_DET      日频 PE_TTM / PB_MRQ / PS_TTM（交易所口径）
 *        A 股      RPT_F10_FINANCE_MAINFINADATA 各报告期累计 EPS，用于单季 EPS 同比
 *        港股      RPT_HKF10_FN_MAININDICATOR 各报告期 TTM 净利、营收、每股净资产、累计 EPS
 *        美股      RPT_USF10_FN_GMAININDICATOR 同上
 *   4. 一致预期     TradingView scanner     当前/下一财年 EPS 与营收共识、行业、同业横截面
 *
 * 核心口径：倍数(t) = 不复权价(t) ÷ 未来十二个月的每股基本面(t)
 *
 *   NTM 每股基本面(t) 有两种来源，按时间点切换：
 *     · 历史（t + 12 个月 ≤ 今天）：用 t+12 那期实际已披露的 TTM 基本面，即「事后实现的未来十二个月」
 *     · 最近十二个月（t + 12 个月 > 今天）：用 t 期 TTM × (1 + 一致预期隐含的十二个月增速)
 *   两者定义相同（都是「十二个月后往回看的 TTM」），所以序列在拼接处是连续的。
 */
'use strict';

const Live = (() => {
  const TXQ = 'https://qt.gtimg.cn/q=';
  const KL = 'https://web.ifzq.gtimg.cn/appstock/app/kline/kline';
  const EM = 'https://datacenter-web.eastmoney.com/api/data/v1/get';
  const EM_KLINE = 'https://push2his.eastmoney.com/api/qt/stock/kline/get';
  const EM_REPORT = 'https://reportapi.eastmoney.com/report/list';
  // 港美股没有逐篇研报 EPS 预测，用东财机构评级行动里的「目标价」构造一致预期修正
  const EM_RATING_HK = 'RPT_HKPCF10_INFO_ORGRATING';
  const EM_RATING_US = 'RPT_USF10_INFO_ORGRATING';
  /**
   * 并发去重：同一个 key 的请求只发一次。
   * 页面里 series（要历史估值+财报）和 periodPanel（要财报）会同时要同一份数据，
   * 以前会各发一次，白白多等一个来回。
   */
  const inflight = new Map();
  function dedupe(key, fn) {
    if (inflight.has(key)) return inflight.get(key);
    const p = fn();
    inflight.set(key, p);
    const done = () => inflight.delete(key);
    p.then(done, done);
    return p;
  }

  const TV = 'https://scanner.tradingview.com/';
  let _yfCacheP = null;
  let _yfDoc = null;
  function loadYfConsensus(force) {
    if (force) { _yfCacheP = null; _yfDoc = null; }
    if (!_yfCacheP) {
      const qs = force ? ('?t=' + Date.now()) : '';
      const opt = force ? { cache: 'no-store' } : { cache: 'default' };
      _yfCacheP = fetch('data/yf-consensus.json' + qs, opt)
        .then(r => r.ok ? r.json() : fetch('../shared/yf-consensus.json' + qs, opt).then(r2 => r2.ok ? r2.json() : null))
        .then(j => { _yfDoc = j && j.stocks ? j : null; return _yfDoc; })
        .catch(() => { _yfDoc = null; return null; });
    }
    return _yfCacheP;
  }

  let _metaP = null;
  function yfMeta(force) {
    if (force) _metaP = null;
    if (!_metaP) {
      const qs = force ? ('?t=' + Date.now()) : '';
      _metaP = fetch('data/meta.json' + qs, { cache: force ? 'no-store' : 'default' })
        .then(r => r.ok ? r.json() : null).catch(() => null);
    }
    return _metaP;
  }

  function yfLookup(sym, doc) {
    const d = doc || _yfDoc;
    if (!sym || !d || !d.stocks) return null;
    const st = d.stocks;
    if (st[sym.code]) return st[sym.code];
    if (sym.mkt === 'HK' && sym.hk5 && st[sym.hk5]) return st[sym.hk5];
    if (sym.mkt === 'A') {
      const bare = sym.code.slice(0, 6);
      if (st[bare]) return st[bare];
    }
    if (sym.mkt === 'US') {
      const dash = sym.code.replace(/\./g, '-');
      if (st[dash]) return st[dash];
    }
    return null;
  }

  const FX_URL = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=CNY,HKD';

  const TTL = { quote: 20e3, hist: 12 * 3600e3, val: 12 * 3600e3, fx: 6 * 3600e3, peer: 10 * 60e3, rev: 12 * 3600e3 };
  const WIN = 61;          // 分位窗口：最近 61 个月（含当月），排名用前 60 个完整月
  const MAX_MULT = 200;    // 超过 200x 视为无意义（基本面接近 0）

  /** 仅清除本模块数据缓存，绝不调用 localStorage.clear()（避免误删主题、自选、GitHub Token 与其他工具设置） */
  function clearCache() {
    try {
      const prefixes = ['pb.k', 'pb.rep', 'pb.val', 'pb.fx', 'pb.rev'];
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && prefixes.some(p => k.startsWith(p))) localStorage.removeItem(k);
      }
    } catch (e) { /* 忽略 */ }
    Object.keys(qCache).forEach(k => delete qCache[k]);
    Object.keys(seriesCache).forEach(k => delete seriesCache[k]);
    fxCache = null;
    _frCache = null; _frPromise = null;
    _yfCacheP = null; _yfDoc = null; _metaP = null;
  }

  /* ---------------- 标的解析 ---------------- */

  const INDEX = {
    HSI:     { tx: 'hkHSI',     name: '恒生指数',     cur: 'HKD', mkt: 'HK' },
    HSTECH:  { tx: 'hkHSTECH',  name: '恒生科技指数', cur: 'HKD', mkt: 'HK' },
    HSCEI:   { tx: 'hkHSCEI',   name: '恒生国企指数', cur: 'HKD', mkt: 'HK' },
    SPX:     { tx: 'usINX',     name: '标普500',      cur: 'USD', mkt: 'US' },
    IXIC:    { tx: 'usIXIC',    name: '纳斯达克综合', cur: 'USD', mkt: 'US' },
    NDX:     { tx: 'usNDX',     name: '纳斯达克100',  cur: 'USD', mkt: 'US' },
    DJI:     { tx: 'usDJI',     name: '道琼斯工业',   cur: 'USD', mkt: 'US' },
    '000001.SH': { tx: 'sh000001', name: '上证指数',  cur: 'CNY', mkt: 'A' },
    '399001.SZ': { tx: 'sz399001', name: '深证成指',  cur: 'CNY', mkt: 'A' },
    '000300.SH': { tx: 'sh000300', name: '沪深300',   cur: 'CNY', mkt: 'A' },
    '000905.SH': { tx: 'sh000905', name: '中证500',   cur: 'CNY', mkt: 'A' },
    '000016.SH': { tx: 'sh000016', name: '上证50',    cur: 'CNY', mkt: 'A' },
    '399006.SZ': { tx: 'sz399006', name: '创业板指',  cur: 'CNY', mkt: 'A' },
  };
  const ALIAS = {
    HSI: 'HSI', '恒生指数': 'HSI', HSI1: 'HSI',
    HSTECH: 'HSTECH', '恒生科技': 'HSTECH', '恒生科技指数': 'HSTECH',
    HSCEI: 'HSCEI', '国企指数': 'HSCEI', '恒生国企': 'HSCEI',
    SPX: 'SPX', SP500: 'SPX', 'S&P500': 'SPX', '标普500': 'SPX', '.INX': 'SPX', INX: 'SPX',
    IXIC: 'IXIC', '纳斯达克': 'IXIC', '纳斯达克综合': 'IXIC', COMP: 'IXIC',
    NDX: 'NDX', '纳斯达克100': 'NDX',
    DJI: 'DJI', '道琼斯': 'DJI', '.DJI': 'DJI',
    '上证指数': '000001.SH', '上证综指': '000001.SH', SSE: '000001.SH',
    '深证成指': '399001.SZ', '沪深300': '000300.SH', CSI300: '000300.SH',
    '中证500': '000905.SH', '上证50': '000016.SH', '创业板指': '399006.SZ',
  };

  const US_EX = { OQ: 'NASDAQ', N: 'NYSE', AM: 'AMEX', PK: 'OTC', OB: 'OTC' };
  /**
   * 美股代码别名。腾讯与 TradingView 都只认带点的 BRK.B / BRK.A，
   * 用户常写的 BRK / BRK-B / BRK-A / BRKB / BRKA 一律归一化。
   * 无后缀的 BRK 按流动性默认指 B 股（A 股单价 87 万美元，几乎不作交易标的）。
   */
  const US_ALIAS = {
    BRK: 'BRK.B', BRKB: 'BRK.B', 'BRK-B': 'BRK.B', 'BRK.B': 'BRK.B', 'BRK/B': 'BRK.B',
    BRKA: 'BRK.A', 'BRK-A': 'BRK.A', 'BRK.A': 'BRK.A', 'BRK/A': 'BRK.A',
    'BF.B': 'BF.B', 'BF-B': 'BF.B', BFB: 'BF.B',
    'GOOG': 'GOOG', 'GOOGL': 'GOOGL',
  };
  const BARE_INDEX = {
    '000300': '000300.SH', '000905': '000905.SH', '000016': '000016.SH',
    '399001': '399001.SZ', '399006': '399006.SZ',
  };

  function parse(raw) {
    let s = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!s) return null;

    const key = ALIAS[s] || ALIAS[s.replace(/^\^/, '')];
    if (key && INDEX[key]) return mkIndex(key);

    let m = s.match(/^(SH|SZ|BJ)?(\d{6})(?:\.(SH|SZ|BJ))?$/);
    if (m) {
      const ex = m[3] || m[1] || (/^[69]/.test(m[2]) ? 'SH' : /^[48]/.test(m[2]) ? 'BJ' : 'SZ');
      const code = m[2];
      const idxKey = code + '.' + ex;
      if (INDEX[idxKey]) return mkIndex(idxKey);
      if (!m[1] && !m[3] && BARE_INDEX[code]) return mkIndex(BARE_INDEX[code]);
      return {
        mkt: 'A', kind: 'stock', code: code + '.' + ex, ex,
        tx: ex.toLowerCase() + code, cur: 'CNY', name: null,
        tv: (ex === 'SH' ? 'SSE:' : ex === 'SZ' ? 'SZSE:' : 'BSE:') + code,
      };
    }

    m = s.match(/^(?:HK)?(\d{1,5})(?:\.HK)?$/);
    if (m) {
      const code = m[1].padStart(5, '0');
      return {
        mkt: 'HK', kind: 'stock', code: code.slice(-4) + '.HK', hk5: code,
        tx: 'hk' + code, cur: 'HKD', name: null, tv: 'HKEX:' + Number(code),
      };
    }

    // 美股：清洗 BRK/B、BRK B 这类分隔符写法，再查别名表归一化
    const usRaw = s.replace(/\.US$/, '').replace(/[\/ ]/g, m1 => (m1 === '/' ? '-' : ''));
    const usCode = US_ALIAS[usRaw] || US_ALIAS[usRaw.replace(/-/g, '.')] || usRaw;
    m = usCode.match(/^[A-Z][A-Z.\-]{0,9}$/);
    if (m) {
      return { mkt: 'US', kind: 'stock', code: usCode, tx: 'us' + usCode, cur: 'USD', name: null, tv: null };
    }
    return null;
  }

  function mkIndex(k) {
    const d = INDEX[k];
    return { mkt: d.mkt, kind: 'index', code: k, tx: d.tx, cur: d.cur, name: d.name, tv: null, indexKey: k };
  }

  /* ---------------- 通用请求 ---------------- */
  async function getJSON(url, opt, ms = 10000) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(url, Object.assign({ signal: ctl.signal, cache: 'no-store' }, opt || {}));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }
  async function getBuf(url, ms = 10000) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.arrayBuffer();
    } finally { clearTimeout(t); }
  }

  function readLS(key, ttl) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const o = JSON.parse(raw);
      if (!o || !o.t || Date.now() - o.t > ttl) return null;
      return o.v;
    } catch (e) { return null; }
  }
  /** 读缓存但忽略 TTL：网络临时失败（如东财限流）时降级用陈旧数据顶上，好过整块白屏 */
  function readLSStale(key) {
    try {
      const o = JSON.parse(localStorage.getItem(key));
      return (o && o.v && o.v.length) ? o.v : null;
    } catch (e) { return null; }
  }
  function writeLS(key, v) {
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), v })); } catch (e) { /* 配额满就算了 */ }
  }

  /* ---------------- 1. 行情 ---------------- */
  function normTime(s) {
    if (!s) return null;
    s = String(s).trim();
    let m = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);
    if (m) return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`;
    m = s.match(/^(\d{4})[\/-](\d{2})[\/-](\d{2})[ T](\d{2}):(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`;
    return null;
  }

  async function quotes(syms) {
    const out = {};
    const list = syms.filter(s => s && s.tx);
    for (let i = 0; i < list.length; i += 30) {
      const chunk = list.slice(i, i + 30);
      const buf = await getBuf(TXQ + chunk.map(s => s.tx).join(','), 12000);
      const txt = new TextDecoder('gbk').decode(buf);
      txt.split('\n').forEach(line => {
        const m = line.match(/^v_([a-zA-Z0-9._]+)="([^"]*)"/);
        if (!m) return;
        const f = m[2].split('~');
        const price = parseFloat(f[3]);
        const sym = chunk.find(s => s.tx.toLowerCase() === m[1].toLowerCase());
        if (!sym) return;
        if (!isFinite(price) || price <= 0) { out[sym.code] = { price: null, name: f[1] || null, time: null, raw: f }; return; }
        out[sym.code] = {
          price,
          prev: parseFloat(f[4]) || null,
          name: f[1] || null,
          time: normTime(f[30]) || null,
          tvTicker: f[2] || null,
          raw: f,
        };
      });
    }
    return out;
  }

  const qCache = {};
  async function quote(sym) {
    const c = qCache[sym.code];
    if (c && Date.now() - c.t < TTL.quote) return c.v;
    const d = (await quotes([sym]))[sym.code] || null;
    if (d) qCache[sym.code] = { t: Date.now(), v: d };
    return d;
  }

  /* ---------------- 2. 月线（不复权） ---------------- */
  function klKey(sym, q) {
    if (sym.mkt !== 'US') return sym.tx;
    const t = (q && q.tvTicker) || '';
    return /^[A-Z.\-]+\.[A-Z]{1,2}$/.test(t) ? 'us' + t : sym.tx;
  }

  /** 从返回体里挑出对应周期的数组（不复权是 day，前复权是 qfqday） */
  function pickKline(data, period) {
    const keys = [period, 'qfq' + period, 'hfq' + period];
    for (const node of Object.values(data || {})) {
      if (!node || typeof node !== 'object') continue;
      for (const kk of keys) if (Array.isArray(node[kk]) && node[kk].length) return node[kk];
    }
    return [];
  }

  /**
   * 拉一段腾讯 K 线。fq 为空表示不复权；非空表示前复权（支持 A/HK/US）。
   * 单次上限 2000 根，超过就带着 end 日期往前翻页补取，最多补到 10 年日线。
   */
  async function kline(sym, q, period, count, fq) {
    const k = klKey(sym, q);
    const ctl = fq
      ? (sym.mkt === 'HK' ? 'hkfqkline/get' : sym.mkt === 'US' ? 'usfqkline/get' : 'fqkline/get')
      : 'kline/kline';
    const base = KL.replace('kline/kline', ctl);
    const all = [];
    let need = count;
    let end = '';
    for (let guard = 0; guard < 4 && need > 0; guard++) {
      const take = Math.min(2000, need);
      const p = `${k},${period},,${end},${take}${fq ? ',' + fq : ''}`;
      const j = await getJSON(`${base}?param=${encodeURIComponent(p)}`, {}, 20000);
      const arr = pickKline(j.data, period);
      if (!arr.length) break;
      const rows = arr.map(x => ({ date: x[0], close: parseFloat(x[2]) }))
        .filter(x => x.date && isFinite(x.close) && x.close > 0);
      if (!rows.length) break;
      all.unshift(...rows);
      if (rows.length < take) break;
      end = rows[0].date;
      need -= rows.length;
    }
    const seen = new Set();
    return all.filter(r => (seen.has(r.date) ? false : (seen.add(r.date), true)));
  }

  /**
   * 常见拆股 / 送转 / 合股整数与简单比例吸附表：
   * 除权日往往同时含 1%~2% 现金分红（如比亚迪 3:1 送转叠加 1.1% 分红导致 qfq/raw 比值 3.033），
   * 吸附到干净比例可避免把现金分红混进纯股本拆合因子里。
   */
  const CLEAN_SPLIT_RATIOS = [1.2, 1.25, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 40, 50, 100];
  function snapSplitFactor(step) {
    if (!(step > 0)) return step;
    const inv = step < 1;
    const x = inv ? 1 / step : step;
    for (const c of CLEAN_SPLIT_RATIOS) {
      if (Math.abs(x / c - 1) <= 0.025) return inv ? (1 / c) : c;
    }
    return step;
  }

  /**
   * 权威拆合股修正（零分红失真，全 10 年覆盖，同时支持拆股与合股）：
   *   1) 优先使用 Yahoo Finance 权威 splits 列表 [[YYYY-MM-DD, factor], ...]，
   *      在原价序列 ±10 天窗口内精确定位实际除权交易日（消除周末/时区偏移导致的单日毛刺）；
   *   2) 兜底使用腾讯 10 年周线 (raw_week, qfq_week) 检测拆股（step>=1.18 且原价骤降）与
   *      合股（step<=0.85 且原价骤升），免疫腾讯加法扣息漂移（如汇丰/宁德 2018），
   *      再在日线里精确定位该周内最大跳变交易日。
   * 返回与 rows 等长的复权乘数数组 f[]（最新点为 1，历史拆合前点按 1/factor 折算到当前股本口径）。
   */
  function computeSplitMultipliers(rows, yfSplits, rawW, adjW) {
    const n = rows.length;
    const mult = new Array(n).fill(1);
    if (n < 2) return mult;

    const events = []; // [{ idx, factor }]，idx 为除权生效首日，factor > 1 表示拆股/送转，factor < 1 表示合股

    // 1) 优先匹配 Yahoo Finance 权威拆合股事件
    if (Array.isArray(yfSplits) && yfSplits.length) {
      for (const pair of yfSplits) {
        const sDate = String(pair[0] || '').slice(0, 10);
        const factor = Number(pair[1]);
        if (!sDate || !(factor > 0) || Math.abs(factor - 1) < 0.02) continue;
        const sMs = Date.parse(sDate + 'T00:00:00Z');
        if (!isFinite(sMs)) continue;
        // 在 [sDate - 10天, sDate + 16天] 窗口内找与 factor 最吻合的价格跳变日
        let bestIdx = -1, bestErr = Infinity;
        for (let i = 1; i < n; i++) {
          const dMs = Date.parse(rows[i].date + 'T00:00:00Z');
          const diffDays = (dMs - sMs) / DAY;
          if (diffDays < -10) continue;
          if (diffDays > 16) break;
          const r0 = rows[i - 1].close, r1 = rows[i].close;
          if (!(r0 > 0 && r1 > 0)) continue;
          const obs = r0 / r1; // 拆股(3:1)时 r0/r1 ≈ 3；合股(1:8)时 r0/r1 ≈ 0.125
          const err = Math.abs(Math.log(obs / factor));
          if (err < bestErr) { bestErr = err; bestIdx = i; }
        }
        // 放宽到 ±35%（除权当日涨跌停或大幅波动），且确认原序列确实未预先复权
        if (bestIdx > 0 && bestErr < 0.35) {
          events.push({ idx: bestIdx, factor });
        }
      }
    }

    // 2) 用 10 年周线 (raw_week, qfq_week) 补充检测未被 Yahoo 覆盖的拆合股事件
    if (Array.isArray(rawW) && rawW.length > 1 && Array.isArray(adjW) && adjW.length > 1) {
      const adjBy = new Map(adjW.map(x => [x.date, x.close]));
      for (let i = 1; i < rawW.length; i++) {
        const d0 = rawW[i - 1].date, r0 = rawW[i - 1].close;
        const d1 = rawW[i].date, r1 = rawW[i].close;
        const a0 = adjBy.get(d0), a1 = adjBy.get(d1);
        if (!(a0 > 0 && a1 > 0 && r0 > 0 && r1 > 0)) continue;
        const rRatio = r1 / r0;
        const qRatio = a1 / a0;
        if (rRatio > 0.86 && rRatio < 1.16) continue;
        const step = qRatio / rRatio;
        if (step > 0.85 && step < 1.18) continue;
        // 拆股必须原价下跌，合股必须原价跳涨（排除腾讯加法扣息导致的低价股比值抖动）
        if (step >= 1.18 && rRatio >= 0.86) continue;
        if (step <= 0.85 && rRatio <= 1.16) continue;
        if (Math.abs(Math.log(qRatio)) > 0.45 && Math.abs(Math.log(qRatio)) > 0.6 * Math.abs(Math.log(rRatio))) continue;

        // 在日/周序列中精确定位 (d0, d1] 区间内与 step 最吻合的跳变点
        let bestIdx = -1, bestErr = Infinity;
        for (let k = 1; k < n; k++) {
          if (rows[k].date <= d0) continue;
          if (rows[k].date > d1) break;
          const obs = rows[k - 1].close / rows[k].close;
          if (!(obs > 0)) continue;
          const err = Math.abs(Math.log(obs / step));
          if (err < bestErr) { bestErr = err; bestIdx = k; }
        }
        if (bestIdx > 0 && bestErr < 0.40) {
          // 若 Yahoo 已经覆盖了附近 ±15 天的事件，跳过以免重复复权
          const bMs = Date.parse(rows[bestIdx].date + 'T00:00:00Z');
          const dup = events.some(ev => Math.abs(Date.parse(rows[ev.idx].date + 'T00:00:00Z') - bMs) <= 15 * DAY);
          if (!dup) events.push({ idx: bestIdx, factor: snapSplitFactor(step) });
        }
      }
    }

    if (!events.length) return mult;
    // 对每个事件，将其生效日之前的全部历史乘以 (1 / factor)
    for (const ev of events) {
      const k = 1 / ev.factor;
      for (let i = 0; i < ev.idx; i++) mult[i] *= k;
    }
    return mult;
  }

  function emSecid(sym, q) {
    const t = (q && q.tvTicker) || '';
    const mm = t.match(/^[A-Z.\-]+\.([A-Z]{1,2})$/);
    const ex = mm ? mm[1] : '';
    const mkt = ex === 'N' ? 106 : ex === 'AM' ? 107 : 105;
    return mkt + '.' + sym.code.replace(/\./g, '_');
  }

  async function emKline(sym, q, period, count) {
    const secid = emSecid(sym, q);
    const klt = period === 'week' ? 102 : 101;
    const u = `${EM_KLINE}?secid=${secid}&klt=${klt}&fqt=2&fields1=f1,f2,f3&fields2=f51,f53&lmt=${Math.min(2000, count)}&end=20500101`;
    const j = await getJSON(u, {}, 9000);
    const kl = (j && j.data && j.data.klines) || [];
    const uniq = kl.map(x => { const p = String(x).split(','); return { date: p[0], close: parseFloat(p[1]) }; })
      .filter(x => x.date && isFinite(x.close) && x.close > 0);
    if (!uniq.length) return [];
    const anchor = uniq[uniq.length - 1].close;
    const px = (q && q.price > 0) ? q.price : anchor;
    const k = px / anchor;
    return uniq.map(r => ({ date: r.date, close: +(r.close * k).toFixed(4) }));
  }

  /**
   * 历史价格（纯拆合股前复权，不含现金分红再投资，避免高股息股历史 PE 虚低）：
   *  · 美股 / 港股：腾讯不复权完整 10 年日/周线 + Yahoo Finance 权威拆合股 + 腾讯 10 年周线 qfq 兜底；
   *    彻底消除东财美股 fqt=2 分红失真（MO 曾偏低近 2 倍）与 push2his 断连，同时修复腾讯港股日线
   *    qfq 仅返回 640 天（2.5 年）及漏掉合股（Reverse Split）的缺陷。
   *  · 指数：腾讯不复权（无拆合股）。
   *  · A 股个股：走 valA 估值链（同样套用本拆合股引擎）。
   */
  async function history(sym, q, freq, years) {
    if (sym.mkt === 'A' && sym.kind !== 'index') return [];
    const period = freq === 'w' ? 'week' : 'day';
    const count = Math.ceil(((years || 5) + 0.6) * (freq === 'w' ? 52 : 250));
    const k = klKey(sym, q);
    const key = `pb.k6.${k}.${period}.${years || 5}`;   // k6：全市场纯拆合股前复权（含合股 + 10年全覆盖 + 零分红失真）
    const hit = readLS(key, TTL.hist);
    if (hit && hit.length) return hit;
    const stale = readLSStale(key);

    let out = null;
    if (sym.kind === 'index') {
      out = await kline(sym, q, period, count, '').catch(() => []);
    } else {
      const yfDoc = await loadYfConsensus().catch(() => null);
      const yfRec = yfLookup(sym, yfDoc);
      const yfSplits = (yfRec && Array.isArray(yfRec.splits)) ? yfRec.splits : null;

      // 拉取不复权主序列 + 10 年周线 qfq（仅 1 次请求，作为未收录标或补漏的拆合股检测源）
      const needWeeklyFallback = !yfRec; // 已在 Yahoo 缓存中的标的直接用权威 splits；未缓存标的并行拉周线 qfq 兜底
      const [raw, rawW, adjW] = await Promise.all([
        kline(sym, q, period, count, '').catch(() => []),
        (needWeeklyFallback && period !== 'week') ? kline(sym, q, 'week', 540, '').catch(() => []) : Promise.resolve(null),
        needWeeklyFallback ? kline(sym, q, 'week', 540, 'qfq').catch(() => []) : Promise.resolve(null),
      ]);
      if (raw.length) {
        const rw = period === 'week' ? raw : rawW;
        const mult = computeSplitMultipliers(raw, yfSplits, rw, adjW);
        out = raw.map((r, i) => ({ date: r.date, close: +(r.close * mult[i]).toFixed(4) }));
      } else if (sym.mkt === 'US') {
        // 极端情况腾讯美股缺失时，降级到东财后复权
        out = await emKline(sym, q, period, count).catch(() => []);
      }
    }

    if (!out || !out.length) {
      if (stale) return stale;
      throw new Error('无' + (period === 'day' ? '日线' : '周线') + '数据');
    }
    writeLS(key, out);
    return out;
  }

  /* ---------------- 3. 财报：TTM + 单期 ---------------- */
  const num = v => (typeof v === 'number' && isFinite(v) ? v : null);
  const pos = v => (typeof v === 'number' && isFinite(v) && v > 0 ? v : null);
  const D = s => { const d = new Date((s || '').slice(0, 10) + 'T00:00:00Z'); return isNaN(d) ? null : d; };
  const TODAY = new Date().toISOString().slice(0, 10);
  const DAY = 864e5;

  /**
   * 按月平移。直接 setUTCMonth 会溢出：8/30 + 3 个月 = 11/30，再 + 3 个月就成了 2/30 → 3/2，
   * 于是「下一季」的结束日跑到下下个季度，标签跟着错一格（好市多 8 月底财年就是这么错的）。
   */
  const addM = (d, n) => {
    const x = new Date(d instanceof Date ? d.getTime() : Date.parse(d));
    const day = x.getUTCDate();
    x.setUTCDate(1);
    x.setUTCMonth(x.getUTCMonth() + n);
    const dim = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
    x.setUTCDate(Math.min(day, dim));
    return x;
  };

  /**
   * 自然年日历标签。财报季度一律按「报告期结束日所属的自然年季度」命名，
   * 不再用 FY：英伟达 FY27Q3 其实是 2026 年 10 月那一季，FY 前缀只会让人误读。
   * 52/53 周财年的季度可能落在下个季度的头几天（1/3、4/2、7/3、10/2），归到上一季。
   */
  const calLabel = (end, span) => {
    let y = end.getUTCFullYear(), m = end.getUTCMonth() + 1;
    if (end.getUTCDate() <= 10 && m % 3 === 1) { m -= 1; if (m === 0) { m = 12; y -= 1; } }
    if (span <= 4.6) return `${y}Q${Math.ceil(m / 3)}`;
    if (span <= 8.6) return `${y}H${m <= 6 ? 1 : 2}`;
    return `${y}FY`;
  };
  /**
   * 缓存取回后把日期字段还原成 Date，并且**必须用当前代码重算标签**。
   *
   * 缓存里存的是上一版生成的 label / fyLabel / qi：改过 calLabel 之后，
   * 用户浏览器里那份 12 小时内的旧缓存会一直把旧标签原样吐出来，
   * 于是「季度标签缺少 2026Q3 / 2026Q4 / 2026H2」这种修复在用户端看不出效果——
   * 因为根本没走到重算这段代码。数字（eps/rev/fyStart）还在，标签完全可以从它们重建。
   */
  const revive = o => {
    if (o && o.periods) {
      o.periods.forEach(p => {
        if (!(p.end instanceof Date)) p.end = new Date(p.end);
        if (!(p.fyStart instanceof Date)) p.fyStart = new Date(p.fyStart);
      });
      labelPeriods(o.periods);   // 重新贴 label / fyLabel / qi / fyYear，丢弃缓存里的旧值
      attachYoY(o.periods);      // 同比基数不变，但重算一遍保证与重算后的期间一致
    }
    return o;
  };
  const spanM = (a, b) => (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth()) + (b.getUTCDate() - a.getUTCDate()) / 30;
  const iso = d => d.toISOString().slice(0, 10);
  /** TradingView 的日期列是 Unix 秒，转成 YYYY-MM-DD；无效值返回 null */
  const unixDay = s => (typeof s === 'number' && isFinite(s) && s > 0) ? iso(new Date(s * 1000)) : null;

  /** 报告期 → 市场获知日；最新一期东财已有数据，说明已经公告，直接按今天算 */
  const effDate = (date, lagDays, notice) => {
    const e = notice || new Date(date.getTime() + lagDays * DAY);
    const s = iso(e);
    return s > TODAY ? TODAY : s;
  };

  /**
   * 把「累计报告期数值」还原成 TTM 序列。
   * rows: [{date:Date, start:Date, L:月数, v:number}]，按 date 倒序。
   */
  function toTtm(input) {
    // 同一报告期可能同时有「累计」与「单季」两条（美股 001/007），统一保留起始最早的累计口径
    const byEnd = new Map();
    input.forEach(r => {
      const k = iso(r.date);
      const cur = byEnd.get(k);
      if (!cur || r.start < cur.start) byEnd.set(k, r);
    });
    const rows = Array.from(byEnd.values()).sort((a, b) => a.date - b.date);
    const ann = rows.filter(r => r.L >= 11);
    // 起始日等于某个财年起点 = 累计口径（港股全部如此，美股 001 也是）；否则是美股的单季行（007）
    const fyStartDates = ann.map(a => a.start).sort((a, b) => a - b);
    // 当前财年（最新年报之后）还没有年报行，它的财年起点不在上面集合里——
    // 用「晚于最新年报的行」的最早 start 推断补上。否则当前财年的中报/三季报
    // 会被误判为单季，退化到年化近似（腾讯 2026 中报 TTM 曾被年化成 218B，真实 235B）
    const lastAnn = ann.reduce((a, b) => (!a || b.date > a.date) ? b : a, null);
    if (lastAnn) {
      const newer = rows.filter(x => x.date > lastAnn.date && x.v != null);
      if (newer.length) {
        const curStart = newer.reduce((m, x) => (x.start < m ? x.start : m), newer[0].start);
        fyStartDates.push(curStart);
      }
    }
    // 财年起点判定用 ±10 天模糊匹配：东财的美股财年起点有时差一天
    // （NVDA FY20Q1 start=2019-01-29，财年起点却是 2019-01-28），精确匹配会让
    // Q1 行误判为「非累计」，退化到年化近似，PE band 上出现 ±65% 的假跳变
    const isCum = r => r.L >= 11 || fyStartDates.some(s => Math.abs(s - r.start) < 10 * DAY);

    const out = new Map();
    rows.forEach(r => {
      if (r.v == null) { out.set(iso(r.date), null); return; }
      if (r.L >= 11) { out.set(iso(r.date), r.v); return; }
      const sameEnd = ann.find(a => Math.abs((a.date - r.date) / DAY) < 6);
      if (sameEnd && sameEnd.v != null) { out.set(iso(r.date), sameEnd.v); return; }

      // 单季行：最近四个单季相加
      if (!isCum(r)) {
        const q = rows.filter(x => x.L < 4 && x.v != null && x.date <= r.date && !isCum(x))
          .sort((a, b) => b.date - a.date).slice(0, 4);
        if (q.length === 4 && (r.date - q[3].date) / DAY < 400) {
          out.set(iso(r.date), q.reduce((s, x) => s + x.v, 0));
          return;
        }
        // 东财早期常缺单季行，凑不满 4 个时先试「最近年报 + 本季 − 去年同季」；
        // 直接年化（×12/L）会让该期 TTM 偏离 60%+（NVDA FY20Q1 曾被年化成 1.45B，
        // 真实约 3.6B，PE band 上出现 -65%/+89% 的假跳变），只在去年同季也缺时才用
        const fy = ann.filter(a => a.v != null && a.date <= new Date(r.start.getTime() + 20 * DAY))
          .sort((a, b) => b.date - a.date)[0];
        const yag = new Date(r.date); yag.setUTCFullYear(yag.getUTCFullYear() - 1);
        // 去年同季行不限累计/单季——财年起点的 Q1 行（L<4）本身就是单季值
        const prevQ = rows.find(x => x.L < 4 && x.v != null && Math.abs((x.date - yag) / DAY) < 45);
        out.set(iso(r.date), (fy && prevQ) ? fy.v + r.v - prevQ.v : r.v * 12 / r.L);
        return;
      }

      // 累计口径（含一季报）：上年年报 + 本期累计 − 去年同期累计
      const target = new Date(r.date); target.setUTCFullYear(target.getUTCFullYear() - 1);
      const prev = rows.find(p => isCum(p) && Math.abs(p.L - r.L) < 1.2 && Math.abs((p.date - target) / DAY) < 45);
      const fy = ann.filter(a => a.date <= new Date(r.start.getTime() + 20 * DAY))
        .sort((a, b) => b.date - a.date)[0];
      out.set(iso(r.date), (prev && prev.v != null && fy && fy.v != null)
        ? fy.v + r.v - prev.v
        : r.v * 12 / r.L);
    });
    // 返回值与入参逐条对齐（同一报告期重复行取同一个 TTM）
    return input.map(r => (out.has(iso(r.date)) ? out.get(iso(r.date)) : null));
  }

  /**
   * 累计报告期 → 单期序列，自动识别季度 / 半年度 / 年度。
   * 同一报告期可能同时有「累计」与「单季」两条（美股 001/007 并列），保留起始最早的那条。
   * 营收与 EPS 同样差分；缺一期就留空，绝不把累计值当单期用。
   */
  function periodSeries(raw) {
    const byEnd = new Map();
    raw.forEach(r => {
      if (r.cum == null) return;
      const k = iso(r.end);
      const cur = byEnd.get(k);
      if (!cur || r.start < cur.start) byEnd.set(k, r);
    });
    const groups = new Map();
    byEnd.forEach(r => {
      const k = iso(r.start);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    });
    const out = [];
    groups.forEach(list => {
      list.sort((a, b) => a.end - b.end);
      let prev = null;
      list.forEach(r => {
        /**
         * 单季 EPS 优先用「归母净利润差 ÷ 总股本」算，而不是「累计 EPS 相减」。
         *
         * 东财的 EPSJB 只保留两位小数（工行 2026Q3 = 0.78、中报 = 0.47），
         * 相减得到的单季 0.31 其实带着最多 ±0.01 的量化误差——对 0.25 量级的银行季度 EPS
         * 就是 ±4%，再算同比会变成 +14.8% 这种假信号（真实只有 +10%）。
         * 净利润是精确到元的，除以总股本得到 0.3141，与我们和 TradingView 的 TTM 完全对得上。
         */
        const npS = (prev ? r.np - prev.np : r.np);
        const epsExact = (npS != null && r.shares > 0) ? npS / r.shares : null;
        const eps = (epsExact != null && isFinite(epsExact)) ? epsExact
          : (prev ? r.cum - prev.cum : r.cum);
        const rev = !prev ? (r.rev == null ? null : r.rev)
          : (r.rev != null && prev.rev != null ? r.rev - prev.rev : null);
        const span = prev ? spanM(prev.end, r.end) : spanM(r.start, r.end);
        out.push({ end: r.end, span, eps, rev, fyStart: r.start, cur: r.cur });
        prev = r;
      });
    });
    out.sort((a, b) => a.end - b.end);
    return out;
  }

  /**
   * 给每个报告期贴标签。
   *
   * 显示一律用**自然年日历季度**（`2026Q3`），不用 FY：阿里 3 月截止、英伟达 1 月截止，
   * `FY27Q3` 这种写法对读者只有误导——它其实是 2026 年 10 月那一季。
   * 财年信息不丢，留在 `fyLabel`（`FY27Q3`）里，tooltip 里显示。
   *
   * 财年第几季仍然要算，因为「两期是否同属一个半年」决定一致预期能不能相减。
   * 这里不再用「财年截止月」推算，而是拿报告期去找它所属财年的年报日，用真实日期差算：
   * 52/53 周财年（好市多、博通）的财年截止日会在相邻两个月之间摆动，用月份算会整体错位一格。
   */
  function labelPeriods(list) {
    const anns = list.filter(p => spanM(p.fyStart, p.end) >= 11)
      .map(p => p.end.getTime()).sort((a, b) => a - b);
    const lastAnn = anns.length ? anns[anns.length - 1] : null;
    const fyEndOf = end => {
      const t = end.getTime();
      const hit = anns.find(a => a >= t - 20 * DAY);
      if (hit != null) return new Date(hit);
      if (lastAnn == null) return null;
      let e = new Date(lastAnn);
      for (let i = 0; i < 8 && e.getTime() < t - 20 * DAY; i++) e = addM(e, 12);
      return e;
    };
    list.forEach(p => {
      const fe = fyEndOf(p.end);
      p.label = calLabel(p.end, p.span);
      if (fe) {
        // 距财年截止还有几个月 → 第几季（3 个月一格，四舍五入吸收 52/53 周的几天误差）
        p.qi = Math.min(4, Math.max(1, 4 - Math.round(spanM(p.end, fe) / 3)));
        p.fyYear = fe.getUTCFullYear();
        p.fye = fe.getUTCMonth() + 1;
        p.fyLabel = `FY${String(p.fyYear).slice(2)}Q${p.qi}`;
      } else {
        p.qi = 4; p.fyYear = p.end.getUTCFullYear(); p.fye = 12;
        p.fyLabel = `FY${String(p.fyYear).slice(2)}Q4`;
      }
    });
    return list;
  }

  /** 同比：同跨度、去年同期 */
  function attachYoY(list) {
    list.forEach(p => {
      const t = addM(p.end, -12);
      const q = list.find(x => Math.abs(x.end - t) < 50 * DAY && Math.abs(x.span - p.span) < 2.6);
      p.yoy = (q && q.eps > 0 && p.eps != null) ? p.eps / q.eps - 1 : null;
      p.yoyRev = (q && q.rev > 0 && p.rev != null) ? p.rev / q.rev - 1 : null;
    });
    return list;
  }

  const periodsOf = rows => attachYoY(labelPeriods(periodSeries(rows)));

  async function reportsHK(sym) {
    const key = 'pb.rep4.' + sym.code;
    const hit = readLS(key, TTL.val);
    if (hit) return revive(hit);
    const secu = sym.hk5 + '.HK';
    const cols = 'REPORT_DATE,START_DATE,REPORT_TYPE,EPS_TTM,BASIC_EPS,BPS,OPERATE_INCOME,HOLDER_PROFIT,ISSUED_COMMON_SHARES,CURRENCY';
    const url = `${EM}?reportName=RPT_HKF10_FN_MAININDICATOR&columns=${cols}`
      + `&filter=${encodeURIComponent(`(SECUCODE="${secu}")`)}`
      + `&pageNumber=1&pageSize=48&sortColumns=REPORT_DATE&sortTypes=-1`;
    const j = await getJSON(url, {}, 20000);
    const raw = ((j.result && j.result.data) || []);
    if (!raw.length) throw new Error('东财无该股财报数据');
    const rows = raw.map(r => {
      const end = D(r.REPORT_DATE), start = D(r.START_DATE);
      if (!end || !start) return null;
      return {
        end, start, L: spanM(start, end) + 0.3,
        rev: num(r.OPERATE_INCOME), profit: num(r.HOLDER_PROFIT),
        /* periodSeries 按 np 精算单季 EPS（净利润差 ÷ 股本）。
           港股这里曾只写了 profit，导致 np 恒为空、退回 2 位小数的 BASIC_EPS 相减，
           工行 2025Q4 基数被记成 0.27（实际 0.2768），同比被抬高到 +25.5%。 */
        np: num(r.HOLDER_PROFIT),
        bps: pos(r.BPS), shares: num(r.ISSUED_COMMON_SHARES),
        epsGiven: num(r.EPS_TTM), cum: num(r.BASIC_EPS), cur: r.CURRENCY || 'HKD',
      };
    }).filter(Boolean);

    const revT = toTtm(rows.map(r => ({ ...r, date: r.end, v: r.rev })));
    const proT = toTtm(rows.map(r => ({ ...r, date: r.end, v: r.profit })));
    const ttm = rows.map((r, i) => ({
      date: iso(r.end),
      // 东财港股无公告日字段，按披露惯例近似：年报（12月末年结）实际约 2.5 个月后发布，
      // 期末+45 天会把年报台阶整体提前约 5 周（腾讯年报 eff 曾显示为 2 月中，实际 3 月中）；
      // 中报 / 季报约 45 天内发布，维持 +45
      eff: effDate(r.end, r.L >= 11 ? 75 : 45),
      np: proT[i] != null ? proT[i] : (r.epsGiven != null && r.shares ? r.epsGiven * r.shares : null),
      rev: revT[i], bps: r.bps, shares: r.shares, cur: r.cur,
    })).filter(r => r.np != null || r.bps != null);

    const periods = periodsOf(rows);
    const out = { ttm, periods };
    if (!ttm.length) throw new Error('财报数据不可用');
    writeLS(key, out);
    return out;
  }

  function usSecu(sym, q) {
    const t = (q && q.tvTicker) || '';
    const m = t.match(/^([A-Z.\-]+)\.([A-Z]{1,2})$/);
    if (!m) return sym.code + '.O';
    const ex = { OQ: 'O', N: 'N', AM: 'AM', PK: 'PK', OB: 'OB' }[m[2]] || 'O';
    return m[1] + '.' + ex;
  }

  async function reportsUS(sym, q) {
    const key = 'pb.rep4.' + sym.code;
    const hit = readLS(key, TTL.val);
    if (hit) return revive(hit);
    const secu = usSecu(sym, q);
    const cols = 'REPORT_DATE,START_DATE,DATE_TYPE_CODE,NOTICE_DATE,BASIC_EPS,PARENT_HOLDER_NETPROFIT,OPERATE_INCOME,CURRENCY_ABBR';
    const url = `${EM}?reportName=RPT_USF10_FN_GMAININDICATOR&columns=${cols}`
      + `&filter=${encodeURIComponent(`(SECUCODE="${secu}")`)}`
      + `&pageNumber=1&pageSize=120&sortColumns=REPORT_DATE&sortTypes=-1`;
    const j = await getJSON(url, {}, 20000);
    const raw = ((j.result && j.result.data) || []);
    if (!raw.length) throw new Error('东财无该股财报数据');
    const rows = raw.map(r => {
      const end = D(r.REPORT_DATE), start = D(r.START_DATE);
      if (!end || !start) return null;
      return {
        end, start, L: spanM(start, end) + 0.3,
        rev: num(r.OPERATE_INCOME), profit: num(r.PARENT_HOLDER_NETPROFIT),
        cum: num(r.BASIC_EPS), cur: r.CURRENCY_ABBR || 'USD',
        notice: D(r.NOTICE_DATE),
      };
    }).filter(Boolean);

    const revT = toTtm(rows.map(r => ({ ...r, date: r.end, v: r.rev })));
    const proT = toTtm(rows.map(r => ({ ...r, date: r.end, v: r.profit })));
    // 同一报告期常有「单季 + 累计」两条（DATE_TYPE_CODE 007/001 等），TTM 值相同，
    // 输出只保留 start 最早（累计口径）的那一条，避免下游重复
    const pickCum = new Map();
    rows.forEach((r, i) => {
      const k = iso(r.end);
      const cur = pickCum.get(k);
      if (!cur || r.start < cur.start) pickCum.set(k, { r, i });
    });
    const ttm = [];
    pickCum.forEach(({ r, i }) => {
      const np = proT[i], rev = revT[i];
      if (np == null && rev == null) return;
      // NOTICE_DATE 只有是「首次公告」时才是真实披露日；重述行的 NOTICE_DATE 会是
      // 后续财报的更新日（NVDA 2019 年期的公告日曾被刷新成 2021 年），直接用会让
      // 数据可用顺序错乱、PE band 出现 ±70% 的假跳变。判据：公告日超过期末 +100 天
      // （美股 10-K/10-Q 法定上限约 90 天）视为重述污染，退回期末+45 天近似。
      const fresh = (r.notice && (r.notice - r.end) <= 100 * DAY) ? r.notice : null;
      ttm.push({
        date: iso(r.end),
        eff: effDate(r.end, 45, fresh),
        np, rev, cur: r.cur,
      });
    });
    // 保持与东财一致的新→旧顺序（下游按此约定取最新行）
    ttm.sort((a, b) => (a.date > b.date ? -1 : 1));
    // 可用顺序单调性兜底：后一期不可能比前一期更早披露
    for (let i = 1; i < ttm.length; i++) {
      if (ttm[i].eff > ttm[i - 1].eff) ttm[i].eff = ttm[i - 1].eff;
    }

    const periods = periodsOf(rows);
    const out = { ttm, periods };
    if (!ttm.length) throw new Error('财报数据不可用');
    writeLS(key, out);
    return out;
  }

  function reportsA(sym) {
    const key = 'pb.repC.' + sym.code;
    const hit = readLS(key, TTL.val);
    if (hit) return Promise.resolve(revive(hit));
    return dedupe(key, () => reportsA_raw(sym));
  }

  async function reportsA_raw(sym) {
    const key = 'pb.repC.' + sym.code;
    const code = sym.code;
    const url = `${EM}?reportName=RPT_F10_FINANCE_MAINFINADATA&columns=REPORT_DATE,REPORT_TYPE,EPSJB,TOTALOPERATEREVE,PARENTNETPROFIT,TOTAL_SHARE`
      + `&filter=${encodeURIComponent(`(SECUCODE="${code}")`)}`
      + `&pageNumber=1&pageSize=48&sortColumns=REPORT_DATE&sortTypes=-1`;
    const j = await getJSON(url, {}, 20000);
    const raw = ((j.result && j.result.data) || []);
    if (!raw.length) throw new Error('东财无该股财务数据');
    const rows = raw.map(r => {
      const end = D(r.REPORT_DATE);
      if (!end) return null;
      // A 股财年固定为自然年
      const start = new Date(Date.UTC(end.getUTCFullYear(), 0, 1));
      return {
        end, start, cum: num(r.EPSJB), rev: num(r.TOTALOPERATEREVE), cur: 'CNY',
        // 归母净利润 + 期末总股本：用来把单季 EPS 精确算出来（见 periodSeries 注释）
        np: num(r.PARENTNETPROFIT), shares: num(r.TOTAL_SHARE),
      };
    }).filter(Boolean);
    const out = { ttm: [], periods: periodsOf(rows) };
    writeLS(key, out);
    return out;
  }

  /* ---------------- 4. A 股日频估值 ---------------- */
  const ym = d => d.slice(0, 7);

  function valA(sym, years) {
    const y = years || 5;
    const key = `pb.val6.${sym.code}.${y}`;
    const hit = readLS(key, TTL.val);
    if (hit) return Promise.resolve(hit);
    return dedupe(key, () => valA_raw(sym, y));
  }

  async function valA_raw(sym, y) {
    const key = `pb.val6.${sym.code}.${y}`;
    const code = sym.code.slice(0, 6);
    const from = iso(new Date(Date.now() - (y + 0.3) * 365.25 * DAY));
    const url = `${EM}?reportName=RPT_VALUEANALYSIS_DET&columns=TRADE_DATE,CLOSE_PRICE,PE_TTM,PB_MRQ,PS_TTM`
      + `&filter=${encodeURIComponent(`(SECURITY_CODE="${code}")(TRADE_DATE>='${from}')`)}`
      + `&pageNumber=1&pageSize=2600&sortColumns=TRADE_DATE&sortTypes=-1`;
    const yfDoc = await loadYfConsensus().catch(() => null);
    const yfRec = yfLookup(sym, yfDoc);
    const yfSplits = (yfRec && Array.isArray(yfRec.splits)) ? yfRec.splits : null;
    const needFallback = !yfRec;
    const [j, rawW, adjW] = await Promise.all([
      getJSON(url, {}, 25000).catch(() => getJSON(url, {}, 25000)),
      needFallback ? kline(sym, null, 'week', 540, '').catch(() => []) : Promise.resolve(null),
      needFallback ? kline(sym, null, 'week', 540, 'qfq').catch(() => []) : Promise.resolve(null),
    ]);
    const rows = ((j.result && j.result.data) || []);
    if (!rows.length) throw new Error('东财无该股估值数据');
    const seen = new Set();
    const out = [];
    rows.forEach(r => {
      const d = (r.TRADE_DATE || '').slice(0, 10);
      if (!d || seen.has(d)) return;
      seen.add(d);
      out.push({
        date: d,
        close: num(r.CLOSE_PRICE),
        pe: pos(r.PE_TTM), pb: pos(r.PB_MRQ), ps: pos(r.PS_TTM),
      });
    });
    out.sort((a, b) => (a.date < b.date ? -1 : 1));
    // 对 A 股送转 / 拆合股做纯股本前复权：
    // RPT_VALUEANALYSIS_DET 的 CLOSE_PRICE 是不复权价，不复权会导致：
    //   1) 送转前 12 个月的 NTM PE = 除权前价 ÷ 除权后 EPS，系统性虚高 1.8~3 倍（如宁德 2023、比亚迪 2025）；
    //   2) 股价走势、低估值复盘收益率、多股叠加与主题权重在除权日断崖下跌。
    // 复权后 close 与隐含每股基本面 (close/pe, close/ps, close/pb) 同比例折算到当前股本口径，PE/PB/PS 当期值完全不变。
    const mult = computeSplitMultipliers(out, yfSplits, rawW, adjW);
    for (let i = 0; i < out.length; i++) {
      if (out[i].close != null && mult[i] !== 1) {
        out[i].close = +(out[i].close * mult[i]).toFixed(4);
      }
    }
    writeLS(key, out);
    return out;
  }

  /* ---------------- 汇率 ---------------- */
  let fxCache = null;
  async function fx() {
    if (fxCache && Date.now() - fxCache.t < TTL.fx) return fxCache.v;
    const hit = readLS('pb.fx2', TTL.fx);
    if (hit) { fxCache = { t: Date.now(), v: hit }; return hit; }
    // 优先复用 yf-consensus.json 内置的权威当日汇率（零 CORS 失败、零延迟），再尝试实时 Frankfurter 覆盖
    const yfDoc = await loadYfConsensus().catch(() => null);
    const seed = (yfDoc && yfDoc.fx && yfDoc.fx.CNY && yfDoc.fx.HKD)
      ? Object.assign({ USD: 1 }, yfDoc.fx)
      : { USD: 1, CNY: 6.71, HKD: 7.83 };
    try {
      const j = await getJSON(FX_URL, {}, 6000);
      const r = (j && j.rates) || {};
      const v = Object.assign({}, seed, { USD: 1, CNY: r.CNY || seed.CNY, HKD: r.HKD || seed.HKD });
      writeLS('pb.fx2', v);
      fxCache = { t: Date.now(), v };
      return v;
    } catch (e) {
      fxCache = { t: Date.now(), v: seed };
      return seed;
    }
  }
  const toCur = (v, from, to, rates) => {
    if (v == null || !isFinite(v)) return null;
    if (!from || from === to) return v;
    const rf = rates[from], rt = rates[to];
    if (!rf || !rt) return v;
    return v / rf * rt;
  };

  /**
   * 东财港股把报表币种一律写成 HKD，数值却是公司的记账币种——腾讯、阿里、小米报的都是人民币。
   * 照抄这个字段，PE / PS 会整体偏高约 10%，营收表的「（HKD）」也标错。
   * 用「我们的 TTM 营收 ÷ TradingView 的 TTM 营收」反推隐含汇率，再跟候选币种比一遍，
   * 最接近的那个就是记账币种；全都对不上（窗口错位、口径不同）就沿用报价币种。
   */
  const CUR_GUESS = ['CNY', 'USD', 'HKD', 'EUR', 'GBP', 'JPY', 'TWD', 'KRW', 'SGD'];
  function inferCur(ours, tv, quoteCur, rates) {
    if (!(ours > 0) || !(tv > 0) || !rates || !quoteCur) return quoteCur;
    const target = tv / ours;                    // 记账币种 → 报价币种 的隐含汇率
    if (Math.abs(target - 1) < 0.03) return quoteCur;
    let best = quoteCur, err = 0.06;
    for (const c of CUR_GUESS) {
      if (c === quoteCur) continue;
      const f = toCur(1, c, quoteCur, rates);
      if (!(f > 0)) continue;
      const e = Math.abs(f / target - 1);
      if (e < err) { err = e; best = c; }
    }
    return best;
  }

  /* ---------------- 5. 价格 × 基本面序列（日 / 周，1/3/5/10 年） ---------------- */

  /**
   * NTM 每股基本面 = 下一财年一致预期。
   * TradingView 只提供到「年度共识」这一层，历史一致预期又没有公开数据源，
   * 所以统一用「下一个财年共识 ÷ 当前 TTM」作为未来十二个月的成长系数。
   * 对财年与自然年错位的公司这是 10~14 个月的口径，与严格 NTM 有几个点的差异。
   */
  const growthK = (fwd, ttm) => {
    if (fwd == null || !(ttm > 0) || fwd <= 0) return 1;
    return Math.max(0.2, Math.min(3.5, fwd / ttm));
  };

  const trimYears = (rows, years) => {
    const cut = iso(new Date(Date.now() - years * 365.25 * DAY));
    return rows.filter(r => r.date >= cut);
  };

  /** 日频 → 周频：同一自然周取最后一个交易日 */
  function toWeekly(rows) {
    const out = [];
    let key = null;
    rows.forEach(r => {
      const d = new Date(r.date + 'T00:00:00Z');
      if (isNaN(d)) return;
      const wk = iso(new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY));
      if (wk !== key) { out.push(r); key = wk; }
      else out[out.length - 1] = r;
    });
    return out;
  }

  const seriesCache = {};
  /**
   * 价格 × 基本面序列：[{date, close, eps, revps, bps, ntmPe, ntmPs, pb}]
   * opt = { years: 1|3|5|10, freq: 'd'|'w' }
   * eps / revps / bps 均为「报价币种」的 TTM 每股值；ntmPe / ntmPs 是未来十二个月口径的倍数。
   */
  /**
   * 美股财报回退：东财主指标表缺一部分美股的数据（摩根大通、高盛、美银、摩根士丹利、
   * 沃尔玛、伯克希尔等，实测科技/消费股齐全），退回 TradingView 共识构造锚点序列。
   * 分母取当前共识口径、全历史持有不变：EPS 锚用 TTM 实际值（末段经成长系数渐变到
   * 下一财年共识，与其他股票的 NTM 口径衔接），净资产锚用 TV 最新每股净资产
   * （美股此前 PB 不可用，这里顺带补上），营收锚用 TTM ÷ 最新股数。
   * 因此历史带只反映价格变化、不含财报台阶，页面上明确标注「共识近似」。
   */
  function consensusRep(sym, fund) {
    const shares = (fund && fund.mcap > 0 && fund.close > 0) ? fund.mcap / fund.close : null;
    const eps = (fund && fund.epsT > 0) ? fund.epsT : null;
    const bps = (fund && fund.bvps > 0) ? fund.bvps : null;
    const revps = (fund && fund.revT > 0 && shares) ? fund.revT / shares : null;
    if (!eps && !bps && !revps) return null;
    return {
      ttm: [{ eff: '1900-01-01', date: iso(new Date()), np: eps, bps, rev: revps, shares: 1, cur: sym.cur || 'USD' }],
      periods: [],
      consensus: true,
    };
  }

  async function series(sym, q, fund, opt) {
    const years = (opt && opt.years) || 5;
    const freq = (opt && opt.freq) === 'w' ? 'w' : 'd';
    const ck = `${sym.code}|${years}|${freq}`;
    const c = seriesCache[ck];
    if (c && Date.now() - c.t < TTL.val) return c.v;

    let rows = [];
    let periods = [];
    let consensusMode = false;   // 美股东财缺财报时用 TV 共识近似（见 consensusRep）

    if (sym.mkt === 'A' && sym.kind !== 'index') {
      // 历史估值与财报互不依赖，并行取（财报还有并发去重，periodPanel 同时要也不会重复请求）
      const [v, rep] = await Promise.all([
        valA(sym, years),
        reportsA(sym).catch(() => ({ periods: [] })),
      ]);
      rows = v.map(r => ({
        date: r.date, close: r.close,
        eps: r.pe ? r.close / r.pe : null,
        revps: r.ps ? r.close / r.ps : null,
        bps: r.pb ? r.close / r.pb : null,
      }));
      periods = rep.periods;
    } else {
      const repP = sym.kind === 'index' ? Promise.resolve({ ttm: [], periods: [] })
        : (sym.mkt === 'HK' ? reportsHK(sym) : reportsUS(sym, q).catch(e => {
            const cr = consensusRep(sym, fund);
            if (!cr) throw e;
            return cr;
          }));
      const [hist, repU] = await Promise.all([history(sym, q, freq, years), repP]);
      consensusMode = !!repU.consensus;
      periods = repU.periods || [];
      const rates = await fx();
      const sharesUS = (sym.mkt === 'US' && fund && fund.mcap && fund.close) ? fund.mcap / fund.close : null;
      // 港股财报币种：优先采用 Yahoo Finance 权威 financialCurrency，未收录时再用 TTM 营收比反推
      const ttmRevRow = repU.ttm.filter(x => x.rev > 0)
        .sort((a, b) => (a.date < b.date ? 1 : -1))[0] || null;
      const yfFinCur = (fund && fund.yf && fund.yf.financialCurrency) || null;
      const stmtCur = (sym.mkt === 'HK')
        ? (yfFinCur || ((ttmRevRow && fund && fund.revT) ? inferCur(ttmRevRow.rev, fund.revT, sym.cur, rates) : null))
        : null;

      /**
       * 股数取最新一期、整条序列统一使用：东财港股的 ISSUED_COMMON_SHARES 有的季度按 ADS 记、
       * 有的按普通股记，逐行取会让每股营收在中间突然跳 20%，PS 与市值口径对不上。
       */
      const shFixed = (repU.ttm.reduce((a, b) => (!a || (b.shares > 0 && b.date > a.date)) ? (b.shares > 0 ? b : a) : a, null) || {}).shares || sharesUS;
      const ser = repU.ttm.map(r => {
        const sh = shFixed || r.shares || sharesUS;
        const c0 = stmtCur || r.cur;
        return {
          eff: r.eff, d: r.date,
          eps: (r.np != null && sh) ? toCur(r.np / sh, c0, sym.cur, rates) : null,
          bps: r.bps ? toCur(r.bps, c0, sym.cur, rates) : null,
          revps: (r.rev != null && sh) ? toCur(r.rev / sh, c0, sym.cur, rates) : null,
        };
      });
      /**
       * 每股口径对齐：东财港美的 ISSUED_COMMON_SHARES 有时是 ADR 数（阿里 1 份 ADS = 8 股普通股），
       * 而股价按普通股报，直接相除会让 EPS 大 8 倍、PE 小 8 倍。
       * 用「我们的每股值 ÷ TV 的每股值」做锚，偏离超过 5% 才动，对齐后序列最后一点正好等于
       * 「股价 ÷ 一致预期下一财年 EPS」，与同业表里同一只票的前瞻 PE / PS 是同一个数。
       */
      // ttm 是倒序（新→旧），别用 reverse 取「最后一条」，要按日期取最新
      const lastSer = ser.filter(x => x.eps > 0).reduce((a, b) => (!a || b.d > a.d) ? b : a, null);
      const shMkt = (fund && fund.mcap > 0 && fund.close > 0) ? fund.mcap / fund.close : null;
      const ratio = (ours, tv) => {
        if (!(ours > 0) || !(tv > 0)) return 1;
        const k = ours / tv;
        return (k > 0.05 && k < 20 && Math.abs(k - 1) > 0.005) ? k : 1;
      };
      // EPS / 每股营收 / 每股净资产 各自对齐（三者的单位问题不一定同源，共用一个系数会把 PS 带偏）
      const kAe = ratio(lastSer && lastSer.eps, fund && fund.epsT);
      const kAr = ratio(lastSer && lastSer.revps, (shMkt && fund && fund.revT > 0) ? fund.revT / shMkt : null);
      const kAb = ratio(lastSer && lastSer.bps, fund && fund.bvps);
      if (kAe !== 1 || kAr !== 1 || kAb !== 1) ser.forEach(x => {
        if (x.eps != null) x.eps /= kAe;
        if (x.revps != null) x.revps /= kAr;
        if (x.bps != null) x.bps /= kAb;
      });

      const pick = (day, field) => {
        let best = null;
        for (const s of ser) {
          if (s.eff > day || s[field] == null) continue;
          if (!best || s.d > best.d) best = s;
        }
        return best ? best[field] : null;
      };
      rows = hist.map(p => ({
        date: p.date, close: p.close,
        eps: pick(p.date, 'eps'), bps: pick(p.date, 'bps'), revps: pick(p.date, 'revps'),
      }));
    }

    // A 股估值序列本身就是日频，按频率重采样后再截窗口
    if (freq === 'w') rows = toWeekly(rows);
    rows = trimYears(rows, years + 0.25);

    // ---- NTM ----
    const lastEps = rows.length ? rows[rows.length - 1].eps : null;
    // 成长系数优先同源计算，银行等缺 revT 时直接用 Yahoo Finance 前瞻增速兜底
    const kEps = (fund && fund.fyEps > 0 && ((fund.epsT > 0) || (lastEps > 0)))
      ? growthK(fund.fyEps, (fund.epsT > 0) ? fund.epsT : lastEps)
      : (fund && fund.fwdGrowthEps != null ? Math.max(0.2, Math.min(3.5, 1 + fund.fwdGrowthEps)) : 1);
    const kRev = (fund && fund.fyRev > 0 && fund.revT > 0)
      ? growthK(fund.fyRev, fund.revT)
      : (fund && fund.fwdGrowthRev != null ? Math.max(0.2, Math.min(3.5, 1 + fund.fwdGrowthRev)) : 1);

    // 先按日期建索引，t+12 用二分找
    const dates = rows.map(r => r.date);
    const firstAtOrAfter = (target) => {
      let lo = 0, hi = dates.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (dates[mid] < target) lo = mid + 1; else hi = mid; }
      return lo;
    };

    // 末段渐变：t 落在实际数据最后 12 个月里时，t+12 已超出数据窗口，原本直接切换到
    // 「当前 TTM × 当前成长系数」外推，交界处一天内跳变可达 10%+（茅台曾 +11%）。
    // 改为线性过渡：从「已实现 TTM」（w=0，与实际段连续）平滑走到「当前一致预期口径」（w=1），
    // 过渡带内的财报台阶也被权重阻尼。
    const lastD = rows.length ? D(rows[rows.length - 1].date) : null;
    const blendFrom = lastD ? addM(lastD, -12) : null;
    const lastRev = rows.length ? rows[rows.length - 1].revps : null;

    rows.forEach(r => {
      const d = D(r.date);
      const j = d ? firstAtOrAfter(iso(addM(d, 12))) : rows.length;
      let e = (j < rows.length && rows[j].eps) ? rows[j].eps : (r.eps ? r.eps * kEps : null);
      let v = (j < rows.length && rows[j].revps) ? rows[j].revps : (r.revps ? r.revps * kRev : null);
      if (blendFrom && d && d > blendFrom && j >= rows.length) {
        const span = lastD - blendFrom;
        const w = span > 0 ? Math.min(1, Math.max(0, (d - blendFrom) / span)) : 1;
        if (lastEps && r.eps && e != null) e = (1 - w) * lastEps + w * e;
        if (lastRev && r.revps && v != null) v = (1 - w) * lastRev + w * v;
      }
      r.ntmEps = e;
      r.ntmRev = v;
      r.ntmPe = (e && r.close) ? r.close / e : null;
      r.ntmPs = (v && r.close) ? r.close / v : null;
      r.pb = (r.bps && r.close) ? r.close / r.bps : null;
    });

    const hasFwd = !!(fund && ((fund.fyEps != null && fund.epsT > 0) || (fund.fyRev != null && fund.revT > 0)));
    const out = { rows, meta: { kEps, kRev, hasFwd, years, freq, consensus: consensusMode }, periods };
    seriesCache[ck] = { t: Date.now(), v: out };
    return out;
  }

  /** 分位：当前值在最近 N 年里的位置（不含最新一点） */
  function bandOf(rows, key, priceNow, years) {
    const isIndex = key === 'close';
    const y = years || 5;
    const cut = iso(new Date(Date.now() - y * 365.25 * DAY));
    const pts = rows
      .map(r => ({ date: r.date, close: r.close, m: r[key] }))
      .filter(p => p.date >= cut && p.m != null && isFinite(p.m) && p.m > 0 && (isIndex || p.m <= MAX_MULT));
    if (pts.length < 20) return null;
    const last = pts[pts.length - 1];
    const cur = isIndex ? priceNow : last.m * (priceNow / last.close);
    if (!isFinite(cur) || cur <= 0 || (!isIndex && cur > MAX_MULT)) return null;
    const vals = pts.slice(0, pts.length - 1).map(p => p.m).sort((a, b) => a - b);
    if (vals.length < 15) return null;
    const qt = p => {
      const i = (vals.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
      return lo === hi ? vals[lo] : vals[lo] + (vals[hi] - vals[lo]) * (i - lo);
    };
    return {
      cur, n: vals.length, years: y, pts,
      percentile: Math.round(vals.filter(v => v <= cur).length / vals.length * 100),
      p10: qt(.10), p25: qt(.25), p50: qt(.50), p75: qt(.75), p90: qt(.90),
      range: { start: pts[0].date, end: pts[pts.length - 1].date },
    };
  }

  /* ---------------- 8. 分析师预期修正（研报一致预期 EPS） ----------------
   * 数据源：东方财富研报中心 reportapi.eastmoney.com/report/list（CORS 开放，仅覆盖 A 股）。
   * 每篇研报带机构名、发布日期、评级、以及对未来三个财年的 EPS 预测。
   * 这些字段相对「研报发布年份」：
   *   predictThisYearEps → 发布年 FY，predictNextYearEps → +1，predictNextTwoYearEps → +2。
   * 要得到某个固定财年（例如 FY2026）的一致预期演变，必须跨发布年份收集指向该 FY 的预测：
   *   2024 年研报的 nextTwoYear、2025 年的 nextYear、2026 年的 thisYear。
   * 方法：以最近 N 个不同机构的「最新预测」求均值构造一致预期序列；把相近日期的研报聚成一波，
   * 当这一波把一致预期推动了 >=3% 时记为一次「预期修正事件」，并统计其中上调 / 下调的机构数。
   */
  const REV_THRESHOLD = 0.03;   // 一致预期变动达到 3% 记为事件
  const REV_WAVE_DAYS = 10;     // 相隔 <=10 天的研报合并为一波
  const REV_COOLDOWN = 18;      // 两次事件至少间隔 18 天，避免同一轮下调被重复计数
  const REV_WINDOW = 8;         // 一致预期取最近 8 个不同机构的最新预测
  const REV_BREADTH_DAYS = 120; // breadth / magnitude 的回溯窗口

  const revDay = s => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 : null;
  };

  async function revPages(sym, pages = 4) {
    const end = new Date().toISOString().slice(0, 10);
    const begin = (new Date(Date.now() - 3.2 * 365.25 * 864e5)).toISOString().slice(0, 10);
    const fetchPage = async p => {
      const q = new URLSearchParams({
        code: sym.code.replace(/\D/g, '').slice(0, 6), pageSize: 100, pageNo: p,
        qType: 0, beginTime: begin, endTime: end,
        fields: '', industryCode: '*', rating: '*', ratingchange: '*',
      });
      for (let a = 0; a < 2; a++) {
        try { return await getJSON(EM_REPORT + '?' + q.toString(), { referrerPolicy: 'no-referrer' }, 12000); }
        catch (e) { if (a === 0) await new Promise(r => setTimeout(r, 400)); }
      }
      return null;
    };
    const j1 = await fetchPage(1);
    const a1 = (j1 && j1.data) || (j1 && j1.result && j1.result.data);
    if (!Array.isArray(a1) || !a1.length) return [];
    const total = Math.min(pages, j1.TotalPage || (j1.result && j1.result.pages) || 1);
    const out = a1.slice();
    if (total > 1) {
      const rest = await Promise.all(Array.from({ length: total - 1 }, (_, i) => fetchPage(i + 2)));
      rest.forEach(j => {
        const arr = (j && j.data) || (j && j.result && j.result.data);
        if (Array.isArray(arr) && arr.length) out.push(...arr);
      });
    }
    return out;
  }

  /**
   * 海外投行 / 港股大行评级与目标价 —— 读取服务端定时抓取生成的静态 JSON
   * （peband/data/foreign-ratings.json，见 tools/fetch_foreign_ratings.py）。
   * 美股（华尔街投行）+ 港股（大行/中资券商）均有数据；数据源 stockanalysis.com，
   * 目标价为原始币种（美股 USD / 港股 HKD）。
   * 整个 JSON 只加载一次并缓存；按 sym.code 索引返回，未收录返回 null。
   */
  let _frCache = null, _frPromise = null;
  async function foreignRatings(sym, force) {
    if (!sym || (sym.mkt !== 'US' && sym.mkt !== 'HK') || sym.kind === 'index') return null;
    if (force) { _frCache = null; _frPromise = null; }
    if (!_frPromise) {
      const qs = force ? ('?t=' + Date.now()) : '';
      const opt = force ? { cache: 'no-store' } : { cache: 'default' };
      _frPromise = fetch('data/foreign-ratings.json' + qs, opt)
        .then(r => r.ok ? r.json() : null)
        .then(j => { _frCache = j && j.stocks ? j : null; return _frCache; })
        .catch(() => { _frCache = null; return null; });
    }
    const doc = _frCache || await _frPromise;
    if (!doc) return null;
    const rec = doc.stocks[sym.code];
    if (!rec) return null;
    return {
      ok: true, ticker: sym.code, mkt: rec.mkt || sym.mkt, curr: rec.curr || (sym.mkt === 'HK' ? 'HKD' : 'USD'),
      updated: rec.updated || null, source: doc.source || 'stockanalysis.com',
      docUpdated: doc.updated || null,
      tp: rec.tp || {}, tpSeries: rec.tpSeries || [],
      actions: rec.actions || [], recs: rec.recs || [],
    };
  }

  /**
   * 分析师预期修正总入口。
   *  A 股：逐篇研报的机构 EPS 预测（reportapi）
   *  美股：外资投行一致目标价（stockanalysis.com，不再用东财）
   *  港股：东财机构评级行动目标价 + 外资投行一致目标价，两者综合变动合并
   *  （研报 EPS 预测接口不覆盖港美股，用目标价一致预期代替 EPS 一致预期）。
   */
  async function revisions(sym, opt) {
    if (!sym || sym.kind === 'index') return null;
    if (sym.mkt === 'A') return revisionsA(sym);
    if (sym.mkt === 'US') return revisionsForeign(sym);
    if (sym.mkt === 'HK') return revisionsHK(sym, opt && opt.q);
    return null;
  }

  /** A 股：逐篇研报 EPS 一致预期修正 */
  async function revisionsA(sym) {
    const key = `pb.k5.rev.${sym.code}`;
    const hit = readLS(key, TTL.rev);
    if (hit && hit.arr) return shapeReport(hit);

    const rows = await revPages(sym, 4).catch(() => []);
    if (!rows.length) {
      const stale = readLSStale(key);
      return stale && stale.arr ? shapeReport(stale) : null;
    }

    const curYear = rows[0] && rows[0].currentYear ? +rows[0].currentYear : new Date().getFullYear();
    // 指向各财年的预测点：{ date, org, eps, rating, title }
    const byFy = {};
    for (const r of rows) {
      const y = +(String(r.publishDate || '').slice(0, 4));
      if (!y || y < 2000) continue;
      const date = String(r.publishDate || '').slice(0, 10);
      const org = r.orgSName || r.orgName || '';
      const rating = r.emRatingName || r.sRatingName || '';
      const title = r.title || '';
      const fields = [[r.predictThisYearEps, y], [r.predictNextYearEps, y + 1], [r.predictNextTwoYearEps, y + 2]];
      for (const [v, fy] of fields) {
        const eps = parseFloat(v);
        if (!(eps > 0) || fy < curYear || fy > curYear + 2) continue;
        (byFy[fy] || (byFy[fy] = [])).push({ date, org, eps, rating, title });
      }
    }
    // 目标财年：覆盖预测最多的那个（通常是当前财年）
    let fy = curYear, best = -1;
    for (const k of Object.keys(byFy)) {
      const n = byFy[k].length;
      if (n > best) { best = n; fy = +k; }
    }
    const arr = (byFy[fy] || []).slice().sort((a, b) => a.date.localeCompare(b.date));
    if (arr.length < 10) {
      const stale = readLSStale(key);
      return stale && stale.arr ? shapeReport(stale) : null;
    }
    writeLS(key, { arr, fy, nReports: rows.length, updated: Date.now() });
    return shapeReport({ arr, fy, nReports: rows.length, updated: Date.now() });
  }

  /** 港美股评级接口的 SECUCODE：港股 00700.HK；美股从行情 tvTicker 后缀推交易所 */
  function ratingSecu(sym, q) {
    if (sym.mkt === 'HK') return sym.hk5 + '.HK';
    const t = (q && q.tvTicker) || '';
    const mm = t.match(/^[A-Z.\-]+\.([A-Z]{1,2})$/);
    const ex = mm ? mm[1] : 'OQ';                       // AAPL.OQ / JPM.N / BRK.B.N
    const suf = ex === 'N' ? 'N' : ex === 'AM' ? 'AM' : 'O'; // 东财美股 secucode 用 .O/.N/.AM
    return sym.code.replace(/\./g, '_') + '.' + suf;
  }

  /** 拉机构评级行动全部分页（并发拉取，首屏延迟由 12 串行降为 2 轮） */
  async function ratingPages(sym, q) {
    const secu = ratingSecu(sym, q);
    const rn = sym.mkt === 'HK' ? EM_RATING_HK : EM_RATING_US;
    const fetchPage = async p => {
      const qp = new URLSearchParams({
        reportName: rn, columns: 'ALL', pageSize: 100, pageNo: p,
        filter: `(SECUCODE="${secu}")`,
      });
      for (let a = 0; a < 2; a++) {
        try { return await getJSON(EM + '?' + qp.toString(), {}, 12000); }
        catch (e) { if (a === 0) await new Promise(r => setTimeout(r, 400)); }
      }
      return null;
    };
    const j1 = await fetchPage(1);
    const res1 = (j1 && j1.result) || {};
    const a1 = Array.isArray(res1.data) ? res1.data : [];
    if (!a1.length) return [];
    const total = Math.min(6, res1.pages || 1);
    const out = a1.slice();
    if (total > 1) {
      const rest = await Promise.all(Array.from({ length: total - 1 }, (_, i) => fetchPage(i + 2)));
      rest.forEach(j => {
        const arr = j && j.result && Array.isArray(j.result.data) ? j.result.data : [];
        if (arr.length) out.push(...arr);
      });
    }
    return out;
  }

  /**
   * 港美股：东财研报接口没有逐篇 EPS 预测，改用机构评级行动里的目标价构造一致预期。
   * 每条行动 = 一个「预测点」{date, org, eps:目标价, rating, title}，后续 shapeReport 完全复用。
   * 目标价单位随市场：港股 HKD、美股 USD；无财年概念（fy=null）。
   */
  async function revisionsRating(sym, q) {
    const key = `pb.k5.revR.${sym.code}`;
    const hit = readLS(key, TTL.rev);
    if (hit && hit.arr) return shapeRating(hit);

    const rows = await ratingPages(sym, q).catch(() => []);
    const cut = Date.now() - 4 * 365.25 * 864e5; // 目标价行动取最近 4 年
    const arr = [];
    for (const r of rows) {
      const date = String(r.PUBLISH_DATE || '').slice(0, 10);
      const day = revDay(date);
      if (day == null || day * 864e5 < cut) continue;
      const eps = parseFloat(r.TARGET_PRICE);
      if (!(eps > 0)) continue;                    // 无目标价的纯评级行动不入序列
      const org = r.ORG_NAME || r.ORG_CODE || '';
      const rating = r.RATING_NAME || '';
      const pre = parseFloat(r.PRE_TARGET_PRICE);
      const chg = r.TARGET_PRICE_CHANGE || '';
      const title = [rating, chg ? `目标价 ${pre > 0 ? pre + '→' : ''}${eps}（${chg}）` : `目标价 ${eps}`].filter(Boolean).join(' · ');
      arr.push({ date, org, eps, rating, title });
    }
    arr.sort((a, b) => a.date.localeCompare(b.date));
    if (arr.length < 10) {
      const stale = readLSStale(key);
      return stale && stale.arr ? shapeRating(stale) : null;
    }
    const cache = {
      arr, nReports: rows.length, updated: Date.now(),
      metric: 'target', unit: sym.mkt === 'HK' ? 'HKD' : 'USD',
      source: sym.mkt === 'HK' ? '东方财富港股机构评级' : '东方财富美股机构评级',
    };
    writeLS(key, cache);
    return shapeRating(cache);
  }

  function shapeRating(cache) {
    const r = shapeReport(cache);
    if (!r) return r;
    r.fy = null;                       // 目标价无财年概念
    r.metric = 'target';
    r.unit = cache.unit || 'USD';
    r.source = cache.source || '';
    return r;
  }

  /* ---- 外资投行 + 东财 综合修正（美股仅外资；港股两者合并） ---- */

  /** 外资评级行动 → 逐机构预测点 {date, org, eps, rating, title, delta, prev, src} */
  function foreignPoints(fr) {
    const out = [];
    for (const a of ((fr && fr.actions) || [])) {
      const eps = parseFloat(a.ptNow);
      const date = String(a.date || '').slice(0, 10);
      if (!(eps > 0) || !date) continue;
      const prev = parseFloat(a.ptOld);
      const org = a.firm || '';
      const rating = a.rating || '';
      const title = `${a.action || ''} ${rating} · 目标价 ${prev > 0 ? prev + '→' : ''}${eps}`.trim();
      out.push({
        date, org, eps, rating, title,
        delta: prev > 0 ? +((eps / prev - 1) * 100).toFixed(1) : null,
        prev: prev > 0 ? prev : null, src: '外资',
      });
    }
    return out;
  }

  /** 东财评级行动 rows → 逐机构预测点（最近 cut 之后、有目标价的） */
  function ratingPoints(rows, cut) {
    const arr = [];
    for (const r of (rows || [])) {
      const date = String(r.PUBLISH_DATE || '').slice(0, 10);
      const day = revDay(date);
      if (day == null || day * 864e5 < cut) continue;
      const eps = parseFloat(r.TARGET_PRICE);
      if (!(eps > 0)) continue;
      const org = r.ORG_NAME || r.ORG_CODE || '';
      const rating = r.RATING_NAME || '';
      const pre = parseFloat(r.PRE_TARGET_PRICE);
      const chg = r.TARGET_PRICE_CHANGE || '';
      const title = [rating, chg ? `目标价 ${pre > 0 ? pre + '→' : ''}${eps}（${chg}）` : `目标价 ${eps}`].filter(Boolean).join(' · ');
      arr.push({
        date, org, eps, rating, title,
        delta: pre > 0 ? +((eps / pre - 1) * 100).toFixed(1) : null,
        prev: pre > 0 ? pre : null, src: '东财',
      });
    }
    return arr;
  }

  /** 一致目标价序列 → 修正事件（外资动作历史短时的兜底：用月度一致预期变动推导） */
  function eventsFromSeries(series, fp, arr, unit, sourceLabel, cache) {
    if (!series || series.length < 2) return null;
    const events = [];
    let lastEventDay = null;
    const dirCount = pts => {
      let up = 0, dn = 0;
      for (const p of (pts || [])) {
        if (p.prev > 0 && p.eps > 0) {
          if (p.eps > p.prev * 1.004) up++; else if (p.eps < p.prev * 0.996) dn++;
        }
      }
      return { up, dn };
    };
    for (let i = 1; i < series.length; i++) {
      const prev = series[i - 1], cur = series[i];
      const before = prev.eps, after = cur.eps;
      if (!(before > 0) || !(after > 0)) continue;
      const mag = after / before - 1;
      if (Math.abs(mag) < REV_THRESHOLD) continue;
      if (lastEventDay != null && revDay(cur.date) - revDay(lastEventDay) < REV_COOLDOWN) continue;
      const near = (arr || []).filter(p => Math.abs(revDay(p.date) - revDay(cur.date)) <= 45);
      const dc = dirCount(near);
      const details = near.map(p => ({
        org: p.org, rating: p.rating, title: p.title, date: p.date,
        eps: p.eps, delta: p.delta, prev: p.prev, src: p.src,
      }));
      events.push({
        date: cur.date, dir: mag > 0 ? 'up' : 'down', mag: +(mag * 100).toFixed(1),
        up: dc.up, dn: dc.dn, orgs: new Set(near.map(p => p.org).filter(Boolean)).size,
        before: +before.toFixed(4), after: +after.toFixed(4), details, sources: ['外资'],
      });
      lastEventDay = cur.date;
    }
    const epsNow = series[series.length - 1].eps;
    const bd = dirCount(fp);
    const total = bd.up + bd.dn;
    // 修正幅度 = 最近 REV_BREADTH_DAYS 窗口首→末的一致目标价变化（与提示语、与港股口径一致），
    // 而不是相邻两月环比（那会把 -1.3% 这种月度噪音当成「近 120 天幅度」）。
    const lastD = revDay(series[series.length - 1].date);
    let base = series[0];
    for (const p of series) { if (lastD - revDay(p.date) <= REV_BREADTH_DAYS) { base = p; break; } }
    const magnitude = (base && base.eps > 0 && epsNow > 0) ? +((epsNow / base.eps - 1) * 100).toFixed(1) : null;
    return {
      ok: true, fy: null, n: series.length, nReports: (fp || []).length,
      updated: cache && cache.updated,
      metric: 'target', unit, source: sourceLabel,
      series, events,
      breadth: { up: bd.up, dn: bd.dn, total, net: total ? +((bd.up - bd.dn) / total).toFixed(3) : null },
      magnitude,
      epsNow: +epsNow.toFixed(4), windowDays: REV_BREADTH_DAYS,
      first: series[0].date, last: series[series.length - 1].date,
      sources: ['外资'],
    };
  }

  /**
   * 综合修正：外资 actions（+ 港股东财目标价点）合并成预测点数组，
   * 一致预期序列用外资 tpSeries（月度一致目标价）。
   * 预测点 >=10 时用 shapeReport 综合算事件；否则用 tpSeries 月度变动推导。
   */
  function shapeExternal(fr, emPoints, unit, sourceLabel, cache) {
    const fp = foreignPoints(fr);
    const arr = (emPoints || []).concat(fp).sort((a, b) => a.date.localeCompare(b.date));
    const tpSeries = (fr.tpSeries || []).map(p => ({ date: String(p.date).slice(0, 10), eps: p.v }));
    let base = null;
    if (arr.length >= 10) {
      base = shapeReport({ arr, fy: null, nReports: arr.length, updated: cache && cache.updated, metric: 'target', unit, source: sourceLabel });
      if (base) { base.fy = null; base.metric = 'target'; base.unit = unit; base.source = sourceLabel; }
    }
    if (!base) base = eventsFromSeries(tpSeries, fp, arr, unit, sourceLabel, cache);
    if (!base) return null;
    // 给事件标注来源（东财 / 外资 / 两者）
    if (base.events && arr.length) {
      base.events.forEach(e => {
        const near = arr.filter(p => Math.abs(revDay(p.date) - revDay(e.date)) <= REV_WAVE_DAYS);
        const ss = Array.from(new Set(near.map(p => p.src).filter(Boolean)));
        e.sources = ss.length ? ss : (base.sources || ['综合']);
      });
    }
    base.frSeries = tpSeries;
    base.frActions = fr.actions || [];
    base.tp = fr.tp || {};
    base.mkt = fr.mkt || null;
    base.frUpdated = fr.updated || null;
    if ((!base.series || !base.series.length) && tpSeries.length) base.series = tpSeries;
    return base;
  }

  /** 美股：只用外资投行数据（stockanalysis.com），不再走东财 */
  async function revisionsForeign(sym) {
    const fr = await foreignRatings(sym).catch(() => null);
    if (!fr) return null;
    if (!(fr.tpSeries || []).length && !(fr.actions || []).length) return null;
    return shapeExternal(fr, [], fr.curr || 'USD', '外资投行 · stockanalysis.com 一致目标价', null);
  }

  /** 港股：东财机构评级目标价 + 外资投行一致目标价，两者综合变动 */
  async function revisionsHK(sym, q) {
    const key = `pb.k5.revR.${sym.code}`;
    const hit = readLS(key, TTL.rev);
    const fr = await foreignRatings(sym).catch(() => null);
    const rows = await ratingPages(sym, q).catch(() => []);
    const cut = Date.now() - 4 * 365.25 * 864e5;
    const emPoints = ratingPoints(rows, cut);
    let r = null;
    if (fr || emPoints.length >= 10) {
      r = shapeExternal(fr || { tpSeries: [], actions: [], tp: {} }, emPoints, 'HKD',
        '东方财富港股评级 + 外资投行(stockanalysis.com) 一致目标价', { updated: Date.now() });
    }
    if (r) {
      writeLS(key, { arr: emPoints.concat(foreignPoints(fr)), nReports: rows.length, updated: Date.now(), metric: 'target', unit: 'HKD' });
      return r;
    }
    // 东财不足且无外资：退化到旧缓存
    if (hit && hit.arr) return shapeRating(hit);
    return null;
  }

  /** 由预测点数组计算一致预期序列、修正事件、广度与幅度 */
  function shapeReport(cache) {
    const arr = cache.arr, fy = cache.fy;
    // 一致预期：取截至某点、最近 REV_WINDOW 个不同机构的最新预测均值
    const consensus = (upto, strict) => {
      const seen = {};
      const start = strict ? upto - 1 : upto;
      for (let j = start; j >= 0; j--) {
        const o = arr[j].org;
        if (o && !(o in seen)) seen[o] = arr[j].eps;
        if (Object.keys(seen).length >= REV_WINDOW) break;
      }
      const vs = Object.keys(seen).map(k => seen[k]);
      return vs.length >= 3 ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
    };
    // 按相近日期聚成一波
    const dates = Array.from(new Set(arr.map(x => x.date))).sort();
    const waves = [];
    for (const d of dates) {
      if (waves.length && revDay(d) - revDay(waves[waves.length - 1].end) <= REV_WAVE_DAYS) {
        waves[waves.length - 1].end = d;
      } else waves.push({ start: d, end: d });
    }
    const events = [];
    const series = [];
    let lastEventDay = null;
    for (const w of waves) {
      const idxs = [];
      for (let i = 0; i < arr.length; i++) if (arr[i].date >= w.start && arr[i].date <= w.end) idxs.push(i);
      if (!idxs.length) continue;
      const i0 = idxs[0], i1 = idxs[idxs.length - 1];
      const before = consensus(i0, true), after = consensus(i1, false);
      if (before == null || after == null) continue;
      series.push({ date: w.end, eps: +after.toFixed(4), n: idxs.length });
      const mag = after / before - 1;
      const orgs = new Set(idxs.map(i => arr[i].org).filter(Boolean));
      if (Math.abs(mag) < REV_THRESHOLD) continue;
      if (orgs.size < 2 && Math.abs(mag) < 0.06) continue;
      if (lastEventDay != null && revDay(w.end) - revDay(lastEventDay) < REV_COOLDOWN) continue;
      // 逐机构：相对自己上一期预测的变动方向
      let up = 0, dn = 0;
      const details = [];
      for (const i of idxs) {
        const e = arr[i];
        let prev = null;
        for (let j = i - 1; j >= 0; j--) {
          if (arr[j].org && arr[j].org === e.org && revDay(e.date) - revDay(arr[j].date) <= 400) { prev = arr[j].eps; break; }
        }
        const base = prev != null ? prev : before;
        const d = base > 0 ? e.eps / base - 1 : 0;
        if (d > 0.004) up++; else if (d < -0.004) dn++;
        details.push({ org: e.org, rating: e.rating, title: e.title, date: e.date, eps: e.eps, delta: +(d * 100).toFixed(1), prev: prev != null ? +prev.toFixed(4) : null });
      }
      events.push({
        date: w.end, dir: mag > 0 ? 'up' : 'down', mag: +(mag * 100).toFixed(1),
        up, dn, orgs: orgs.size, before: +before.toFixed(4), after: +after.toFixed(4),
        details,
      });
      lastEventDay = w.end;
    }

    // 广度 / 幅度：最近 REV_BREADTH_DAYS 内，相对各自上一期预测的上下调机构数 + 一致预期变化
    // 每家机构只取窗口内「最新」一条相对其上一期有变化的记录（从新到旧遍历），避免用旧记录误判方向
    const lastDay = revDay(arr[arr.length - 1].date);
    let up = 0, dn = 0;
    const seenOrg = {};
    for (let i = arr.length - 1; i >= 0; i--) {
      const e = arr[i];
      if (lastDay - revDay(e.date) > REV_BREADTH_DAYS) continue;
      if (!e.org || seenOrg[e.org]) continue;
      seenOrg[e.org] = 1;
      // 优先用数据源自带的「上一期」值（东财 PRE_TARGET_PRICE / 外资 ptOld），
      // 其次回退到 arr 内同机构上一条记录
      let prev = (e.prev > 0) ? e.prev : null;
      if (prev == null) {
        for (let j = i - 1; j >= 0; j--) {
          if (arr[j].org && arr[j].org === e.org && revDay(e.date) - revDay(arr[j].date) <= 400) { prev = arr[j].eps; break; }
        }
      }
      if (prev == null) continue;
      if (e.eps > prev * 1.004) up++; else if (e.eps < prev * 0.996) dn++;
    }
    const epsNow = consensus(arr.length - 1, false);
    const cutIdx = (() => {
      for (let i = arr.length - 1; i >= 0; i--) if (lastDay - revDay(arr[i].date) > REV_BREADTH_DAYS) return i + 1;
      return 0;
    })();
    const epsPrev = consensus(Math.max(0, cutIdx - 1), false);
    const magnitude = (epsNow != null && epsPrev != null) ? +((epsNow / epsPrev - 1) * 100).toFixed(1) : null;
    const total = up + dn;
    return {
      ok: true, fy, n: arr.length, nReports: cache.nReports || arr.length,
      updated: cache.updated || null,
      metric: cache.metric || 'eps', unit: cache.unit || '元', source: cache.source || '',
      series, events,
      breadth: { up, dn, total, net: total ? +((up - dn) / total).toFixed(3) : null },
      magnitude, epsNow: epsNow != null ? +epsNow.toFixed(4) : null,
      windowDays: REV_BREADTH_DAYS,
      first: arr[0].date, last: arr[arr.length - 1].date,
    };
  }

  /** 同业单只：NTM 倍数 + 5 年历史分位（周频采样，够用且省流量） */
  async function peerStats(sym, q, fund) {
    const d = await series(sym, q, fund, { years: 5, freq: 'w' });
    const pe = bandOf(d.rows, 'ntmPe', q.price, 5);
    const ps = bandOf(d.rows, 'ntmPs', q.price, 5);
    const pb = bandOf(d.rows, 'pb', q.price, 5);
    return {
      pctPe: pe ? pe.percentile : null,
      pctPs: ps ? ps.percentile : null,
      pctPb: pb ? pb.percentile : null,
      ntmPe: pe ? pe.cur : null,
      ntmPs: ps ? ps.cur : null,
      // 精简周频历史（约 260 点），供象限图 / 热力图 / 多股叠加复用，避免重复请求。
      // 只保留绘图需要的字段：date / close / ntmPe / ntmPs / pb。
      hist: d.rows.map(r => ({ date: r.date, close: r.close, ntmPe: r.ntmPe, ntmPs: r.ntmPs, pb: r.pb })),
    };
  }

  /* ---------------- 6. 单期 EPS / 营收同比 + 一致预期 ---------------- */

  /**
   * 找出下一期的标签与终点。
   * 标签按「财年截止月」推算，而不是按自然年——阿里、英伟达的财年与自然年错位，
   * 用自然年会把 FY2025Q1 标成 2024Q1。
   */
  /**
   * 下一期：结束日按月平移（addM 已做月末保护），标签用日历季度，
   * 财年第几季直接沿着上一期递推，不再用「财年截止月」反算月份——
   * 财年截止日会摆动的公司（好市多 8/30、9/1 交替）用月份算必错。
   */
  function nextPeriod(last, step) {
    const end = addM(last.end, step);
    let qi, fyYear = last.fyYear || end.getUTCFullYear();
    if (step >= 12) {
      qi = 4; fyYear += 1;
    } else {
      qi = (last.qi || 4) + (step >= 6 ? 2 : 1);
      while (qi > 4) { qi -= 4; fyYear += 1; }
    }
    return {
      end, span: step, qi, fyYear, fyStart: last.end, cur: last.cur,
      label: calLabel(end, step), fyLabel: `FY${String(fyYear).slice(2)}Q${qi}`,
    };
  }

  /**
   * 单期 EPS / 营收同比序列 + 未来两期一致预期。
   * 未来两期：季度口径取 fq / nfq；半年度口径取 nfh / (nfy − nfh)。
   *
   * TradingView 的 fq 有时还停在刚披露的那一季（数值与实际值几乎一样），
   * 直接当「下一季」会把已公布的季度标成未来，所以先做一次「共识是否已滚动」的判断。
   */
  function periodPanel(periods, fund, mkt, rates, quoteCur) {
    let list = (periods || []).filter(p => p.eps != null || p.rev != null).slice(-12);
    if (!list.length) return null;
    const shortN = list.filter(p => p.span <= 4.6).length;
    const halfN = list.filter(p => p.span > 4.6 && p.span <= 8.6).length;
    let quarterly = shortN >= Math.min(4, list.length);
    /**
     * 混合披露：港股不少公司只发「半年累计 + 三季报」，没有一季报（美团就是），
     * 于是同一财年里既有 6 个月的柱也有 3 个月的柱。按季度画会缺掉半年那两根，
     * 轴上直接出现「2025Q4 → 2026Q3」的断档；这种标的统一退回半年度口径才连续。
     */
    let mixed = false;
    if (quarterly && halfN > 0) {
      const perFy = {};
      list.forEach(p => {
        const k = String(p.fyYear);
        perFy[k] = perFy[k] || { q: 0, h: 0 };
        if (p.span <= 4.6) perFy[k].q += 1;
        else if (p.span <= 8.6) perFy[k].h += 1;
      });
      mixed = Object.keys(perFy).some(k => perFy[k].q > 0 && perFy[k].h > 0);
    }
    /**
     * 口径定下来后只保留该口径的柱，避免「半年 vs 单季」算出 +53% 这种假同比。
     * 混合披露的标的（美团：半年累计 + 三季报 + 四季报，没有一季报）两种删法都会丢数据，
     * 索性全部保留——每根柱的标签都写明自己是 H 还是 Q，同比也只在同跨度之间比。
     */
    if (!mixed) list = quarterly ? list.filter(p => p.span <= 4.6)
      : (halfN > 0 ? list.filter(p => p.span > 4.6 && p.span <= 8.6) : list);
    if (!list.length) return null;
    const last = list[list.length - 1];
    // 只出年报的公司按年递推，否则会把年度期间贴成半年
    const step = quarterly ? 3 : (last.span >= 11 ? 12 : 6);
    const fye = last.fye || 12;

    /**
     * TTM = 从最后一期往前累加，凑满 12 个月为止。
     * 不能固定取「最后 4 期」：混合披露的标的（美团半年 + 三季 + 四季）最后 4 期是 3+3+6+3，
     * 累出来是 15 个月，拿它去反推币种、对齐每股口径都会偏。
     */
    const ttmSum = f => {
      let acc = 0, cov = 0;
      for (let i = list.length - 1; i >= 0 && cov < 11.5; i--) {
        if (list[i][f] == null) return null;
        acc += list[i][f];
        cov += list[i].span;
      }
      return cov >= 11.5 ? acc : null;
    };
    const sumOf = ttmSum;

    // 港股「报表币种」字段不可信（腾讯、阿里实际是人民币），用 TTM 营收比反推。
    // 但银行 H 股（工行 1398 等）TradingView 常不提供 revT，营收锚失效；此时东财的
    // CURRENCY 又会一律写成 HKD，而工行财报其实是人民币——若不纠正，TV 以 HKD 计的
    // 预测 fq/nfq/fqRev 会直接去除以人民币实际，同比虚高到 +22%/+35%（工行 H 就踩过）。
    // 兜底：用「东财最近单季 EPS ÷ TV 最近单季实际 epsFqActual」反推隐含汇率，
    // 两者是同季度的实际值、口径本应一致，比值明显偏离 1 就说明币种不同。
    // 港股报表币种：优先 Yahoo Finance 权威 financialCurrency，未收录时退回 TTM 营收 / 单季 EPS 反推
    let sc = (mkt === 'HK' && fund && fund.yf && fund.yf.financialCurrency)
      ? fund.yf.financialCurrency
      : ((mkt === 'HK' && fund && fund.revT)
        ? inferCur(sumOf('rev'), fund.revT, quoteCur, rates) : (last.cur || quoteCur));
    if (mkt === 'HK' && fund && fund.epsFqActual > 0 && last.eps > 0 && (!fund.revT || sc === quoteCur)) {
      const guessed = inferCur(last.eps, fund.epsFqActual, quoteCur, rates);
      if (guessed !== quoteCur) sc = guessed;
    }
    // 边缘案例：个别港股（国寿 H 2628）的最近单季 EPS 为负，上面的单季锚失效，
    // 营收比又因为保险公司口径差异对不上任何汇率，币种会停在错误的 HKD。
    // 判据：TV 的 epsT 与东财 TTM 严重背离（比值越界），说明这条港股的 TV 数据本身口径异常；
    // 此时按「中资港股财报以人民币记账」的已知规律回退到 CNY（东财港股 CURRENCY 一律写 HKD 不可信）。
    // 正常标的比值在 0.87~1.0，外资港股（汇丰/友邦）也在 0.88 左右，均不会触发。
    if (mkt === 'HK' && quoteCur === 'HKD' && fund && fund.epsT > 0 && sumOf('eps') > 0) {
      const ratio = sumOf('eps') / fund.epsT;
      if (ratio < 0.5 || ratio > 2) sc = 'CNY';
    }

    /** 一致预期按报价币种报价，财报按记账币种记账，先折到记账币种 */
    const conv = v => {
      if (v == null || !rates || !quoteCur || !sc || sc === quoteCur) return v;
      return toCur(v, quoteCur, sc, rates);
    };

    /**
     * 再把「每股 / 每单位」的口径对齐：阿里 ADR 一份等于 8 股普通股，
     * 东财的单季 EPS 与 TradingView 的每股共识不是同一单位，直接用会让同比变成 +1100%。
     * 用双方最新的 TTM 做锚：系数 = 我们的 TTM ÷ TV 的 TTM，正常情况接近 1。
     */
    const kOf = (ours, tv) => {
      const t = conv(tv);
      if (!(ours > 0) || !(t > 0)) return 1;
      const k = ours / t;
      return (k > 0.02 && k < 50) ? k : 1;
    };
    const kEps = kOf(sumOf('eps'), fund && fund.epsT);
    /**
     * 营收不再按 TTM 比例缩放：营收是公司级数字，币种已经由 conv() 折过，剩下的差异是口径差
     * （银行尤其明显：TV 的 TTM 与它自己的季度预测都不是同一套口径），再乘一个 0.65 会把
     * 平安银行的季度营收预测压成同比 −31%。宁可保留原始共识，也不要按错的口径缩放。
     */
    const kRev = 1;

    /**
     * TradingView 的 fq 有时还停在「刚披露的那一季」——数值与它自己的最新单季实际几乎一样，
     * 直接当成下一季，会把已公布的季度标成未来，标签整体前移一格。
     *
     * 全部改用 TradingView 同源字段判定，不再拿东财算出的 last.eps 去宽松比较：
     * 那条跨源经验规则（|fq/last.eps−1|<15%）会把工行 601398 误判成 stale——
     * 它真实的 fq=0.29 是「下一季预测」，却因为恰好接近东财 Q3 单季实际 0.3141（差 7.7%）
     * 被当成「还停留在刚披露季」，于是 fq 被跳过、拿 nfq 顶上，得出 2026Q4 EPS 同比 −2.45%
     * 这种与直觉相反的数。银行的季度 EPS 本来就平稳、单季差异常在 10% 以内，跨源阈值很难两全。
     *
     * 同源判据（更可靠）：
     *   · EPS：fq 与 TV 自己记录的最近披露单季实际 epsFqActual 接近（<4%）→ 停在旧季；
     *   · 营收：fqRev 与 TV 自己记录的 total_revenue_fq 接近（<10%）→ 停在旧季。
     * 两条是「或」关系：任一命中即认为 fq 未滚动。工行 fq=0.29 vs epsFqActual=0.3141 差 7.7%，
     * fqRev=2203.8亿 vs revFq=3862.5亿差 43%，都不命中 → 正确认定 fq 已是下一季。
     */
    const staleFq = (() => {
      const near = (a, b, tol) => (a != null && b != null && a > 0 && b > 0) ? Math.abs(a / b - 1) < tol : null;
      if (near(fund && fund.fq, fund && fund.epsFqActual, 0.04) === true) return true;  // EPS 同源
      if (near(fund && fund.fqRev, fund && fund.revFq, 0.10) === true) return true;      // 营收同源
      return false;
    })();

    const sub = (a, b) => (a != null && b != null ? a - b : null);
    const pick2 = (v1, v2, alt) => {
      if (!staleFq) return [v1, v2];
      return [v2, (alt != null && alt > 0) ? alt : null];
    };

    const fwd = [];
    /**
     * 上一个「完整财年」的实际 EPS / 营收：既做年度共识推算的增速基数，
     * 也回传给上层做 PEG 的分母（见 app.js）。
     */
    const fyBase = (() => {
      if (mixed) return null;                 // 单季/半年混排时求和会重复计，宁可退回 TTM
      const need = quarterly ? 4 : 2;
      const byFy = new Map();
      list.forEach(p => {
        const k = String(p.fyYear || '');
        if (!k) return;
        if (!byFy.has(k)) byFy.set(k, []);
        byFy.get(k).push(p);
      });
      const keys = [...byFy.keys()].sort();
      for (let i = keys.length - 1; i >= 0; i--) {
        const arr = byFy.get(keys[i]);
        if (arr.length < need) continue;
        const eps = arr.reduce((s, p) => s + (p.eps || 0), 0);
        const rev = arr.reduce((s, p) => s + (p.rev || 0), 0);
        if (!(eps > 0)) continue;
        return { year: +keys[i], eps, rev: rev > 0 ? rev : null };
      }
      return null;
    })();

    if (fund) {
      const nz = v => (v != null && isFinite(v) && v !== 0 ? v : null);
      const mul = (v, k) => (v == null ? null : v * k);

      // ---- 1) 优先使用 Yahoo Finance 季度一致预期（自带精确 endDate 与分析师家数，且本身为财报币种） ----
      const yf = fund.yf;
      const yfFinCur = (yf && yf.financialCurrency) || sc || quoteCur;
      const convYf = v => {
        if (v == null || !isFinite(v)) return null;
        if (!rates || !yfFinCur || !sc || yfFinCur === sc) return v;
        return toCur(v, yfFinCur, sc, rates);
      };
      // Yahoo 与东财之间的每股比例校正（仅在 ADR 拆合比例等显著倍数差时对齐，正常为 1）
      const kYfEps = (() => {
        if (!yf || !(yf.trailingEps > 0)) return 1;
        const ours = sumOf('eps');
        const t = convYf(yf.trailingEps);
        if (!(ours > 0) || !(t > 0)) return 1;
        const r = ours / t;
        return (r > 0.02 && r < 50 && Math.abs(r - 1) > 0.25) ? r : 1;
      })();

      if (quarterly && yf && Array.isArray(yf.quarters) && yf.quarters.length) {
        let pRef = last;
        for (const qItem of yf.quarters) {
          const qEnd = D(qItem.endDate);
          if (!qEnd) continue;
          // 只取晚于最新已披露实际季度的未来期次（避免把已披露季标成预测）
          if ((qEnd - last.end) <= 15 * DAY) continue;
          const eps = mul(nz(convYf(qItem.epsAvg)), kYfEps);
          const rev = nz(convYf(qItem.revAvg));
          if (eps == null && rev == null) continue;
          const np = nextPeriod(pRef, 3);
          const useEnd = Math.abs(qEnd - np.end) <= 35 * DAY ? qEnd : np.end;
          const lbl = calLabel(useEnd, 3);
          pRef = Object.assign({}, np, { end: useEnd, label: lbl });
          const t = addM(useEnd, -12);
          const base = list.find(x => Math.abs(x.end - t) < 50 * DAY && Math.abs(x.span - 3) < 2.6);
          fwd.push({
            label: lbl, fyLabel: np.fyLabel, end: iso(useEnd), eps, rev,
            yoy: (base && base.eps > 0 && eps != null) ? eps / base.eps - 1 : (num(qItem.epsGrowth) != null ? qItem.epsGrowth : null),
            yoyRev: (base && base.rev > 0 && rev != null) ? rev / base.rev - 1 : (num(qItem.revGrowth) != null ? qItem.revGrowth : null),
            est: true, derived: false, src: 'yf', nAnalysts: qItem.nAnalysts || null,
          });
          if (fwd.length >= 2) break;
        }
      }

      // ---- 2) 若 Yahoo 未覆盖或非纯季度披露，则使用 TradingView 季度/半年度一致预期 ----
      if (!fwd.length) {
        const e1 = mul(nz(conv(fund.fq)), kEps), e2 = mul(nz(conv(fund.nfq)), kEps);
        const h1 = mul(nz(conv(fund.nfh)), kEps);
        const h2 = (fund.nfy != null && fund.nfh != null) ? mul(nz(conv(fund.nfy - fund.nfh)), kEps) : null;
        const r1 = mul(nz(conv(fund.fqRev)), kRev), r2 = mul(nz(conv(fund.nfqRev)), kRev);
        const rh1 = mul(nz(conv(fund.nfhRev)), kRev);
        const rh2 = (fund.fyRev != null && fund.nfhRev != null) ? mul(nz(conv(fund.fyRev - fund.nfhRev)), kRev) : null;

        const e2x = e2 != null ? e2 : sub(h1, e1);
        const r2x = r2 != null ? r2 : sub(rh1, r1);

        const eSeq = quarterly ? pick2(e1, e2x, e2 != null ? sub(h1, e2) : null) : pick2(h1, h2, null);
        const rSeq = quarterly ? pick2(r1, r2x, r2 != null ? sub(rh1, r2) : null) : pick2(rh1, rh2, null);
        const d2 = (e2 == null || r2 == null);

        const pairs = [];
        for (let i = 0; i < 2; i++) {
          if (eSeq[i] == null && rSeq[i] == null) continue;
          pairs.push({ eps: eSeq[i], rev: rSeq[i], derived: i === 1 && (staleFq || !quarterly || d2) });
        }
        let p = last;
        let prevQi = null;
        pairs.forEach(v => {
          const np = nextPeriod(p, step);
          if (v.derived && quarterly && prevQi != null && prevQi % 2 === 0) {
            const mk = (a, b) => (a != null && b > 0 && a > 0 && a / b > 0.3 && a / b < 3);
            const stepOK = np.fyYear === p.fyYear || np.fyYear === p.fyYear + 1;
            const revOK = mk(v.rev, r2);
            const epsOK = mk(v.eps, e2);
            if (!(stepOK && (revOK || epsOK))) return;
          }
          p = np;
          prevQi = p.qi;
          const t = addM(p.end, -12);
          const base = list.find(x => Math.abs(x.end - t) < 50 * DAY && Math.abs(x.span - p.span) < 2.6);
          fwd.push({
            label: p.label, fyLabel: p.fyLabel, end: iso(p.end), eps: v.eps, rev: v.rev,
            yoy: (base && base.eps > 0 && v.eps != null) ? v.eps / base.eps - 1 : null,
            yoyRev: (base && base.rev > 0 && v.rev != null) ? v.rev / base.rev - 1 : null,
            est: true, derived: v.derived, src: v.derived ? 'half' : 'tv',
          });
        });
      }

      // ---- 3) 补完尾部：若季度/半年共识不足 2 期，用年度一致预期隐含增速兜底推算（优先 Yahoo Finance） ----
      const gOf = (fyVal, base) => {
        const v = nz(conv(fyVal));
        return (v != null && base > 0) ? Math.max(-0.9, Math.min(3, v / base - 1)) : null;
      };
      const gEps = (fund.fwdGrowthEps != null && isFinite(fund.fwdGrowthEps))
        ? Math.max(-0.9, Math.min(3, fund.fwdGrowthEps))
        : gOf(fund.fyEps, (fund.epsFy > 0 ? fund.epsFy : (fyBase && fyBase.eps) || sumOf('eps')));
      const gRev = (fund.fwdGrowthRev != null && isFinite(fund.fwdGrowthRev))
        ? Math.max(-0.9, Math.min(3, fund.fwdGrowthRev))
        : gOf(fund.fyRev, (fyBase && fyBase.rev) || sumOf('rev'));
      let pTail = fwd.length ? Object.assign({}, last, { end: D(fwd[fwd.length - 1].end) || last.end, qi: last.qi }) : last;
      if (fwd.length) {
        // 同步 pTail 的 qi / fyYear，避免跨季递推错位
        let pt = last;
        for (let k = 0; k < fwd.length; k++) pt = nextPeriod(pt, step);
        pTail = pt;
      }
      for (let guard = 0; guard < 2 && fwd.length < 2; guard++) {
        if (gEps == null && gRev == null) break;
        pTail = nextPeriod(pTail, step);
        const t = addM(pTail.end, -12);
        const base = list.find(x => Math.abs(x.end - t) < 50 * DAY && Math.abs(x.span - pTail.span) < 2.6);
        const eps = (base && base.eps != null && gEps != null) ? base.eps * (1 + gEps) : null;
        const rev = (base && base.rev != null && gRev != null) ? base.rev * (1 + gRev) : null;
        if (eps == null && rev == null) break;
        fwd.push({
          label: pTail.label, fyLabel: pTail.fyLabel, end: iso(pTail.end), eps, rev,
          yoy: eps != null ? gEps : null, yoyRev: rev != null ? gRev : null,
          est: true, derived: true, src: yf ? 'yf_fy' : 'fy',
        });
      }
    }
    return { list, fwd, quarterly, mixed, fye, cur: sc, step, fyBase };
  }

  /* ---------------- 7. TradingView：一致预期 + 同业 ---------------- */
  const TV_MARKET = { A: 'china', HK: 'hongkong', US: 'america' };
  const TV_COLS = [
    'close', 'market_cap_basic', 'book_value_per_share_fq',
    'earnings_per_share_forecast_next_fy', 'revenue_forecast_next_fy',
    'earnings_per_share_diluted_ttm', 'total_revenue_ttm', 'return_on_equity',
    'dividends_yield', 'price_earnings_ttm', 'sector', 'industry', 'description',
    'earnings_per_share_forecast_fq', 'earnings_per_share_forecast_next_fq',
    'earnings_per_share_forecast_next_fh',
    'revenue_forecast_fq', 'revenue_forecast_next_fq', 'revenue_forecast_next_fh',
    'total_revenue_fq',
    'float_shares_outstanding',
    'earnings_per_share_diluted_fy',   // 上一个完整财年的实际 EPS：PEG 的增速基数
    // 以下三项用于稳健判定 TradingView 的 fq 是否已滚动到下一季（替代跨源的 A 股经验规则）：
    'earnings_per_share_diluted_fq',   // 最近已披露单季的实际稀释 EPS（d[22]）
    'earnings_release_date',           // 最近财报披露日 Unix 秒（d[23]）
    'earnings_release_next_date',      // 下次财报预计披露日 Unix 秒（d[24]）
  ];

  async function tvScan(market, body, ms = 15000) {
    return getJSON(TV + market + '/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify(body),
    }, ms);
  }

  function tvTicker(sym, q) {
    if (sym.mkt === 'HK') return 'HKEX:' + Number(sym.hk5);
    if (sym.mkt === 'A') return sym.tv;
    if (sym.mkt === 'US') {
      const t = (q && q.tvTicker) || '';
      const mm = t.match(/^[A-Z.\-]+\.([A-Z]{1,2})$/);
      const ex = mm ? US_EX[mm[1]] : null;
      return ex ? ex + ':' + sym.code : 'NASDAQ:' + sym.code;
    }
    return null;
  }

  /**
   * 由 Yahoo Finance 0y / +1y 一致预期按精确时间权重合成机构级 NTM（未来 12 个月）EPS / 营收：
   *   NTM = w0 * FY0 + (1 - w0) * FY1，其中 w0 = clamp((FY0.endDate - today) / 365.25, 0, 1)。
   * 彻底解决年末（如 12 月）TradingView next_fy 仍停留在当年、导致前瞻 PE 退化为 TTM PE 与 PEG 失真的问题。
   * 同时严格按 financialCurrency -> quoteCurrency 做汇率折算，杜绝中资港股 17% 币种错配。
   */
  function yfNtmMetrics(yf, sym, rates) {
    if (!yf) return null;
    const qCur = sym.cur || yf.quoteCurrency || 'USD';
    const fCur = yf.financialCurrency || qCur;
    const convF = v => (v != null && isFinite(v)) ? toCur(v, fCur, qCur, rates) : null;

    const ys = yf.years || {};
    const y0 = ys['0y'], y1 = ys['+1y'];
    let ntmEps = null, ntmRev = null, fwdGrowthEps = null, fwdGrowthRev = null, w0 = null;

    if (y0 && y1 && y0.endDate) {
      const end0 = D(y0.endDate);
      const todayMs = Date.parse(TODAY + 'T00:00:00Z');
      if (end0) {
        const daysLeft = (end0.getTime() - todayMs) / DAY;
        w0 = Math.max(0, Math.min(1, daysLeft / 365.25));
      }
    }
    const e0 = y0 && y0.epsAvg > 0 ? convF(y0.epsAvg) : null;
    const e1 = y1 && y1.epsAvg > 0 ? convF(y1.epsAvg) : null;
    const r0 = y0 && y0.revAvg > 0 ? convF(y0.revAvg) : null;
    const r1 = y1 && y1.revAvg > 0 ? convF(y1.revAvg) : null;

    if (e0 != null && e1 != null && w0 != null) {
      ntmEps = w0 * e0 + (1 - w0) * e1;
      // 前瞻盈利增速：当 FY0 剩余不足 4 个月时采用 FY1 vs FY0，否则采用 FY0 与 FY1 权重过渡
      fwdGrowthEps = (w0 < 0.35 && e0 > 0) ? (e1 / e0 - 1)
        : (y0.epsGrowth != null && y1.epsGrowth != null) ? (w0 * y0.epsGrowth + (1 - w0) * y1.epsGrowth)
        : (e0 > 0 ? (e1 / e0 - 1) : null);
    } else if (yf.forwardEps > 0) {
      ntmEps = yf.forwardEps; // Yahoo defaultKeyStatistics.forwardEps 已为 quoteCurrency
      fwdGrowthEps = (y1 && y1.epsGrowth != null) ? y1.epsGrowth : (y0 && y0.epsGrowth != null ? y0.epsGrowth : num(yf.earningsGrowth));
    } else if (e1 != null) {
      ntmEps = e1;
      fwdGrowthEps = num(y1.epsGrowth);
    } else if (e0 != null) {
      ntmEps = e0;
      fwdGrowthEps = num(y0.epsGrowth);
    }

    if (r0 != null && r1 != null && w0 != null) {
      ntmRev = w0 * r0 + (1 - w0) * r1;
      fwdGrowthRev = (w0 < 0.35 && r0 > 0) ? (r1 / r0 - 1)
        : (y0.revGrowth != null && y1.revGrowth != null) ? (w0 * y0.revGrowth + (1 - w0) * y1.revGrowth)
        : (r0 > 0 ? (r1 / r0 - 1) : null);
    } else if (r1 != null) {
      ntmRev = r1;
      fwdGrowthRev = num(y1.revGrowth);
    } else if (r0 != null) {
      ntmRev = r0;
      fwdGrowthRev = num(y0.revGrowth);
    }

    // Yahoo trailingEps 对中资港股也是 financialCurrency（CNY），折算到 quoteCurrency
    const trEps = yf.trailingEps > 0 ? convF(yf.trailingEps) : null;
    return { ntmEps, ntmRev, trEps, fwdGrowthEps, fwdGrowthRev, w0 };
  }

  async function fundamentals(sym, q) {
    if (sym.kind === 'index') return null;
    const t = tvTicker(sym, q);
    // 并行拉取：Yahoo Finance 一致预期（主源）+ 汇率 + TradingView（行业/同业/兜底）
    const [yfDoc, rates, tvJ] = await Promise.all([
      loadYfConsensus().catch(() => null),
      fx().catch(() => ({ USD: 1, CNY: 7.0, HKD: 7.8 })),
      t ? tvScan(TV_MARKET[sym.mkt], { symbols: { tickers: [t] }, columns: TV_COLS }, 16000).catch(() => null) : Promise.resolve(null),
    ]);
    const yf = yfLookup(sym, yfDoc);
    const row = (tvJ && tvJ.data || [])[0];
    if (!row && !yf) return null;
    const d = (row && row.d) || [];
    const N = num;

    const base = {
      close: N(d[0]) || (yf && N(yf.price)) || (q && q.price) || null,
      mcap: N(d[1]) || (yf && N(yf.mcap)) || null,
      bvps: N(d[2]) || (yf && N(yf.bvps)) || null,
      fyEps: N(d[3]), fyRev: N(d[4]), epsT: N(d[5]), revT: N(d[6]),
      roe: N(d[7]), dy: N(d[8]), peT: N(d[9]),
      sector: d[10] || null, industry: d[11] || null, desc: d[12] || '',
      fq: N(d[13]), nfq: N(d[14]), nfh: N(d[15]),
      fqRev: N(d[16]), nfqRev: N(d[17]), nfhRev: N(d[18]), revFq: N(d[19]),
      floatShares: N(d[20]) || (yf && N(yf.floatShares)) || null,
      epsFy: N(d[21]),
      epsFqActual: N(d[22]),
      releaseDate: unixDay(d[23]),
      nextReleaseDate: unixDay(d[24]),
      ticker: t,
      consSource: 'TradingView',
      yf: yf || null,
      fwdGrowthEps: null,
      fwdGrowthRev: null,
    };

    if (yf) {
      const m = yfNtmMetrics(yf, sym, rates);
      if (m) {
        if (m.ntmEps > 0) { base.fyEps = m.ntmEps; base.consSource = 'Yahoo Finance'; }
        if (m.ntmRev > 0) { base.fyRev = m.ntmRev; base.consSource = 'Yahoo Finance'; }
        if (!(base.epsT > 0) && m.trEps > 0) base.epsT = m.trEps;
        if (m.fwdGrowthEps != null) base.fwdGrowthEps = m.fwdGrowthEps;
        if (m.fwdGrowthRev != null) base.fwdGrowthRev = m.fwdGrowthRev;
        base.yfNtmW0 = m.w0;
      }
      // 补充 Yahoo Finance 核心财务质量与一致预期指标
      if (yf.roe != null) base.roe = yf.roe * 100;
      if (yf.dividendYield != null) base.dy = yf.dividendYield > 1 ? yf.dividendYield : yf.dividendYield * 100;
      base.evToEbitda = N(yf.evToEbitda);
      base.grossMargin = yf.grossMargin != null ? yf.grossMargin * 100 : null;
      base.operatingMargin = yf.operatingMargin != null ? yf.operatingMargin * 100 : null;
      base.profitMargin = yf.profitMargin != null ? yf.profitMargin * 100 : null;
      base.freeCashflow = N(yf.freeCashflow);
      base.targetMean = N(yf.targetMean);
      base.targetMedian = N(yf.targetMedian);
      base.targetHigh = N(yf.targetHigh);
      base.targetLow = N(yf.targetLow);
      base.nAnalysts = N(yf.nAnalysts);
      base.recKey = yf.recKey || null;
      base.recMean = N(yf.recMean);
      base.recTrend = yf.recTrend || null;
      if (base.bvps == null && yf.bvps > 0) base.bvps = yf.bvps;
    }
    return base;
  }

  /** 同业横截面：同市场同行业，按市值取前 N（修复 total_revenue_ttm 口径并融合 Yahoo Finance 一致预期） */
  async function peers(sym, fund, limit = 30) {
    if (sym.kind === 'index' || !fund) return null;
    const mk = TV_MARKET[sym.mkt];
    const cols = ['description', 'close', 'market_cap_basic', 'price_earnings_ttm', 'sector',
      'earnings_per_share_forecast_next_fy', 'earnings_per_share_diluted_ttm',
      'revenue_forecast_next_fy', 'total_revenue_ttm', 'earnings_per_share_diluted_fy'];
    const want = { columns: cols, sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' }, range: [0, limit + 12] };
    const [yfDoc, rates] = await Promise.all([
      loadYfConsensus().catch(() => null),
      fx().catch(() => ({ USD: 1, CNY: 7.0, HKD: 7.8 })),
    ]);
    let rows = [];
    let label = '';
    if (fund.sector) {
      try {
        const j = await tvScan(mk, { filter: [{ left: 'sector', operation: 'equal', right: fund.sector }], ...want });
        rows = j.data || []; label = fund.sector;
      } catch (e) { rows = []; }
    }
    if (rows.length < 8) {
      const j = await tvScan(mk, { ...want, range: [0, 100] });
      rows = j.data || []; label = '全市场市值前 100';
    }
    const list = [];
    const seen = new Set();
    rows.forEach(r => {
      const d = r.d || [];
      const tvCode = r.s || '';
      const nm = d[0] || tvCode;
      if (/^OTC:/.test(tvCode)) return;   // 粉单 ADR，东财没有财报，也没法算分位
      const kk = nm + '|' + Math.round((num(d[2]) || 0) / 1e9);
      if (seen.has(kk)) return;
      seen.add(kk);
      let fyEps = num(d[5]), epsT = num(d[6]), fyRev = num(d[7]), revT = num(d[8]), epsFy = num(d[9]);
      let fwdGrowthEps = null, consSource = 'TV';
      // 若 Yahoo Finance 有该同业共识，优先用精确时间加权 NTM 共识覆盖
      const psym = (() => {
        const [ex, c] = String(tvCode).split(':');
        if (!c) return null;
        if (ex === 'HKEX') return parse(c.padStart(4, '0'));
        if (ex === 'SSE') return parse(c + '.SH');
        if (ex === 'SZSE') return parse(c + '.SZ');
        return parse(c);
      })();
      const pyf = psym ? yfLookup(psym, yfDoc) : null;
      if (pyf) {
        const pm = yfNtmMetrics(pyf, psym, rates);
        if (pm) {
          if (pm.ntmEps > 0) { fyEps = pm.ntmEps; consSource = 'YF'; }
          if (pm.ntmRev > 0) fyRev = pm.ntmRev;
          if (pm.fwdGrowthEps != null) fwdGrowthEps = pm.fwdGrowthEps;
        }
      }
      const close = num(d[1]);
      const pe = pos(d[3]);
      const fwdPe = (close > 0 && fyEps > 0) ? close / fyEps : null;
      // 保留有有效 TTM PE 或有效前瞻 PE 的同业（不再误删扭亏/高成长龙头）
      if ((!pe || pe > MAX_MULT) && (!fwdPe || fwdPe > MAX_MULT)) return;
      list.push({
        tv: tvCode, name: nm, close, mcap: num(d[2]), pe: pe || fwdPe,
        sector: d[4] || null, isSelf: tvCode === fund.ticker,
        fyEps, epsT, fyRev, revT, epsFy, fwdGrowthEps, consSource,
      });
    });
    if (list.length < 5) return null;
    return { list, label, market: mk };
  }

  return {
    parse, quotes, quote, history, series, peerStats, periodPanel, bandOf,
    fundamentals, peers, fx, reportsA, reportsHK, reportsUS, periodSeries, labelPeriods, toTtm,
    revisions, foreignRatings, clearCache, loadYfConsensus, yfMeta, yfLookup,
    INDEX, TTL, MAX_MULT, normTime,
  };
})();
