/* 实时数据层 —— 全部在浏览器里直接请求，GitHub Pages 也能跑
 *
 * 四条数据链，按市场分流，口径统一为「不复权价 ÷ 当时真实的每股基本面」：
 *
 *   1. 行情        腾讯 qt.gtimg.cn         A股 / 港股 / 美股 / 指数，实时价 + 成交时间
 *   2. 月线(不复权) 腾讯 kline/kline         120 个月收盘价，估值带的价格轴
 *   3. 估值历史     东方财富 datacenter
 *        A 股      RPT_VALUEANALYSIS_DET    日频 PE_TTM / PB_MRQ / PS_TTM（交易所口径，8 年）
 *        港股      RPT_HKF10_FN_MAININDICATOR 各报告期 TTM 净利、营收、每股净资产 → 自算 TTM
 *        美股      RPT_USF10_FN_GMAININDICATOR 同上
 *   4. 一致预期     TradingView scanner     下一财年 EPS / 营收共识、行业分类、同业横截面
 *
 * 关键点：历史倍数用「当时的 TTM 基本面」，不是拿今天的 EPS 去除五年历史价，
 * 所以 5 年分位是真正的历史倍数分位，而不是股价分位。
 */
'use strict';

const Live = (() => {
  const TXQ = 'https://qt.gtimg.cn/q=';
  const KL = 'https://web.ifzq.gtimg.cn/appstock/app/kline/kline';
  const EM = 'https://datacenter-web.eastmoney.com/api/data/v1/get';
  const TV = 'https://scanner.tradingview.com/';
  const FX_URL = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=CNY,HKD';

  const TTL = { quote: 20e3, hist: 12 * 3600e3, val: 12 * 3600e3, fx: 6 * 3600e3, peer: 10 * 60e3 };

  /* ---------------- 标的解析 ---------------- */

  // 指数白名单：输入别名 → 腾讯代码 / 名称 / 币种 / 市场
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
  // 别名（用户可能怎么打）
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
  // 只可能是指数、不可能是股票的裸代码（000001 同时是平安银行，所以不在此列）
  const BARE_INDEX = {
    '000300': '000300.SH', '000905': '000905.SH', '000016': '000016.SH',
    '399001': '399001.SZ', '399006': '399006.SZ',
  };

  /** 把用户输入解析成标的对象；无法识别返回 null */
  function parse(raw) {
    let s = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!s) return null;

    // 指数别名
    const key = ALIAS[s] || ALIAS[s.replace(/^\^/, '')];
    if (key && INDEX[key]) return mkIndex(key);

    // A 股：600519 / 600519.SH / SH600519
    let m = s.match(/^(SH|SZ|BJ)?(\d{6})(?:\.(SH|SZ|BJ))?$/);
    if (m) {
      const ex = m[3] || m[1] || (/^[69]/.test(m[2]) ? 'SH' : /^[48]/.test(m[2]) ? 'BJ' : 'SZ');
      const code = m[2];
      const idxKey = code + '.' + ex;
      if (INDEX[idxKey]) return mkIndex(idxKey);
      // 裸代码但只能是指数（沪深300 / 中证500 / 创业板指…）
      if (!m[1] && !m[3] && BARE_INDEX[code]) return mkIndex(BARE_INDEX[code]);
      return {
        mkt: 'A', kind: 'stock', code: code + '.' + ex, ex,
        tx: ex.toLowerCase() + code, cur: 'CNY', name: null,
        tv: (ex === 'SH' ? 'SSE:' : ex === 'SZ' ? 'SZSE:' : 'BSE:') + code,
      };
    }

    // 港股：0700 / 00700 / 700.HK / HK0700
    m = s.match(/^(?:HK)?(\d{1,5})(?:\.HK)?$/);
    if (m) {
      const code = m[1].padStart(5, '0');
      return {
        mkt: 'HK', kind: 'stock', code: code.slice(-4) + '.HK', hk5: code,
        tx: 'hk' + code, cur: 'HKD', name: null, tv: 'HKEX:' + Number(code),
      };
    }

    // 美股：AAPL / AAPL.US / BRK.B
    m = s.match(/^([A-Z][A-Z.\-]{0,9}?)(?:\.US)?$/);
    if (m) {
      const code = m[1];
      return {
        mkt: 'US', kind: 'stock', code, tx: 'us' + code, cur: 'USD', name: null,
        tv: null,   // 交易所前缀要等行情回来才知道（.OQ→NASDAQ）
      };
    }
    return null;
  }

  function mkIndex(k) {
    const d = INDEX[k];
    return { mkt: d.mkt, kind: 'index', code: k, tx: d.tx, cur: d.cur, name: d.name, tv: null, indexKey: k };
  }

  /* ---------------- 通用请求 ---------------- */
  async function getJSON(url, opt, ms = 15000) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(url, Object.assign({ signal: ctl.signal, cache: 'no-store' }, opt || {}));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }
  async function getText(url, ms = 15000) {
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
  function writeLS(key, v) {
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), v })); } catch (e) { /* 配额满就算了 */ }
  }

  /* ---------------- 1. 行情 ---------------- */
  function normTime(s) {
    if (!s) return null;
    s = String(s).trim();
    let m = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);      // 20261203152003
    if (m) return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`;
    m = s.match(/^(\d{4})[\/-](\d{2})[\/-](\d{2})[ T](\d{2}):(\d{2})/);   // 2026/12/03 15:05
    if (m) return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`;
    return null;
  }

  async function quotes(syms) {
    const out = {};
    const list = syms.filter(s => s && s.tx);
    for (let i = 0; i < list.length; i += 30) {
      const chunk = list.slice(i, i + 30);
      const buf = await getText(TXQ + chunk.map(s => s.tx).join(','), 12000);
      // 腾讯这个接口是 GBK，必须按 gbk 解码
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
          tvTicker: f[2] || null,        // 美股给 AAPL.OQ，用来推交易所
          raw: f,
        };
      });
    }
    return out;
  }

  /** 单只行情（带 20 秒内存缓存） */
  const qCache = {};
  async function quote(sym) {
    const c = qCache[sym.code];
    if (c && Date.now() - c.t < TTL.quote) return c.v;
    const d = (await quotes([sym]))[sym.code] || null;
    if (d) qCache[sym.code] = { t: Date.now(), v: d };
    return d;
  }

  /* ---------------- 2. 月线（不复权） ---------------- */
  /** 腾讯的 kline 键：A 股 sh600519、港股 hk00700、美股要带交易所后缀 usAAPL.OQ */
  function klKey(sym, q) {
    if (sym.mkt !== 'US') return sym.tx;
    const t = (q && q.tvTicker) || '';
    return /^[A-Z.\-]+\.[A-Z]{1,2}$/.test(t) ? 'us' + t : sym.tx;
  }

  /** 拉一段腾讯月线；fq 为空表示不复权，'qfq' 表示前复权 */
  async function kline(sym, q, fq, bars) {
    const k = klKey(sym, q);
    const ctl = fq ? (sym.mkt === 'HK' ? 'hkfqkline/get' : 'usfqkline/get') : 'kline/kline';
    const p = `${k},month,,,${bars}${fq ? ',' + fq : ''}`;
    const j = await getJSON(`${KL.replace('kline/kline', ctl)}?param=${encodeURIComponent(p)}`, {}, 15000);
    const data = j.data || {};
    // 返回的键不一定是请求键（usINX 会回成 us.INX），取第一个带 month 的节点
    for (const kk of Object.keys(data)) {
      const node = data[kk];
      if (!node || typeof node !== 'object') continue;
      const arr = node.month || node.qfqmonth || node.hfqmonth || [];
      if (!arr.length) continue;
      return arr.map(x => ({ date: x[0], close: parseFloat(x[2]) }))
        .filter(x => x.date && isFinite(x.close) && x.close > 0);
    }
    return [];
  }

  /**
   * 历史价格：不复权价 + 拆股修正。
   *
   * 财报里的每股数据是按最新股本重述过的（拆股后历史 EPS 会同步除以拆股比例），
   * 所以价格也必须换到同一股本口径，否则苹果 2020 年 4:1 拆股会在图上留下 75% 的断崖。
   * 用「前复权 / 不复权」的比值找跳变：拆股是 15% 以上的大跳，分红是几个点的小步长，
   * 只把大跳计入修正因子——这样既修掉拆股，又不会像直接用前复权那样把分红也扣掉。
   */
  async function history(sym, q, bars = 121) {
    if (sym.mkt === 'A' && sym.kind !== 'index') return [];   // A 股个股用东财日频估值序列
    const k = klKey(sym, q);
    const key = 'pb.hist2.' + k;
    const hit = readLS(key, TTL.hist);
    if (hit && hit.length) return hit;

    const [raw, adj] = await Promise.all([
      kline(sym, q, '', bars),
      kline(sym, q, 'qfq', bars).catch(() => []),
    ]);
    if (!raw.length) throw new Error('无月线数据');

    const adjBy = new Map(adj.map(x => [x.date, x.close]));
    const rows = raw.map(x => ({ date: x.date, raw: x.close, adj: adjBy.get(x.date) || null }));
    const f = new Array(rows.length).fill(1);
    let acc = 1;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (i < rows.length - 1) {
        const a = rows[i], b = rows[i + 1];
        if (a.adj && b.adj) {
          const step = (b.adj / b.raw) / (a.adj / a.raw);
          if (step > 1.15) acc /= step;   // 拆股 / 送股：把更早的价格折到最新股本口径
        }
      }
      f[i] = acc;
    }
    const out = rows.map((r, i) => ({ date: r.date, close: +(r.raw * f[i]).toFixed(4) }));
    writeLS(key, out);
    return out;
  }

  /* ---------------- 3. 估值历史 ---------------- */
  const ym = d => d.slice(0, 7);

  /** A 股：东财日频估值 → 每月最后一个交易日 */
  async function valA(sym) {
    const key = 'pb.val.' + sym.code;
    const hit = readLS(key, TTL.val);
    if (hit) return hit;
    const code = sym.code.slice(0, 6);
    const url = `${EM}?reportName=RPT_VALUEANALYSIS_DET&columns=TRADE_DATE,CLOSE_PRICE,PE_TTM,PB_MRQ,PS_TTM`
      + `&filter=${encodeURIComponent(`(SECURITY_CODE="${code}")`)}`
      + `&pageNumber=1&pageSize=1400&sortColumns=TRADE_DATE&sortTypes=-1`;
    const j = await getJSON(url, {}, 30000).catch(() => getJSON(url, {}, 30000));
    const rows = ((j.result && j.result.data) || []);
    if (!rows.length) throw new Error('东财无该股估值数据');
    const byMonth = {};
    rows.forEach(r => {
      const d = (r.TRADE_DATE || '').slice(0, 10);
      if (!d) return;
      const k = ym(d);
      // 倒序来，保留每月第一个遇到的（即该月最后一个交易日）
      if (!byMonth[k]) byMonth[k] = {
        date: d,
        close: num(r.CLOSE_PRICE),
        pe: pos(r.PE_TTM), pb: pos(r.PB_MRQ), ps: pos(r.PS_TTM),
      };
    });
    const out = Object.keys(byMonth).sort().map(k => byMonth[k]);
    writeLS(key, out);
    return out;
  }

  const num = v => (typeof v === 'number' && isFinite(v) ? v : null);
  const pos = v => (typeof v === 'number' && isFinite(v) && v > 0 ? v : null);

  /* 港股 / 美股：报告期 → TTM 序列 */
  function months(a, b) { return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()) + (b.getDate() - a.getDate()) / 30; }
  const D = s => { const d = new Date((s || '').slice(0, 10) + 'T00:00:00Z'); return isNaN(d) ? null : d; };
  const TODAY = new Date().toISOString().slice(0, 10);
  /** 报告期 → 市场获知日；最新一期东财已有数据，说明已经公告，直接按今天算 */
  const effDate = (date, lagDays, notice) => {
    const e = notice || new Date(date.getTime() + lagDays * 864e5);
    const s = e.toISOString().slice(0, 10);
    return s > TODAY ? TODAY : s;
  };

  /**
   * 把「累计报告期数值」还原成 TTM 序列。
   * rows: [{date:Date, start:Date, L:月数, v:number}]，按 date 倒序。
   * 年报(L≈12) 直接就是 TTM；中期用 上年年报 + (本期累计 − 去年同期累计)。
   */
  function toTtm(rows) {
    const ann = rows.filter(r => r.L >= 11);
    return rows.map(r => {
      if (r.v == null) return null;
      if (r.L >= 11) return r.v;
      // 年报与四季报常常同一报告期并列（AAPL 的 001 与 007），直接取年报
      const sameEnd = ann.find(a => Math.abs((a.date - r.date) / 864e5) < 6);
      if (sameEnd && sameEnd.v != null) return sameEnd.v;

      // 单季报：TTM = 最近四个单季之和
      if (r.L < 4) {
        const q = rows.filter(x => x.L < 4 && x.v != null && x.date <= r.date)
          .sort((a, b) => b.date - a.date).slice(0, 4);
        if (q.length === 4 && (r.date - q[3].date) / 864e5 < 400) return q.reduce((s, x) => s + x.v, 0);
        return r.v * 12 / r.L;
      }

      // 累计中报/三季报：上年年报 + (本期累计 − 去年同期累计)
      const target = new Date(r.date); target.setUTCFullYear(target.getUTCFullYear() - 1);
      const prev = rows.find(p => Math.abs(p.L - r.L) < 1.2 && Math.abs((p.date - target) / 864e5) < 45);
      const fy = ann.filter(a => a.date <= new Date(r.start.getTime() + 20 * 864e5))
        .sort((a, b) => b.date - a.date)[0];
      if (prev && prev.v != null && fy && fy.v != null) return fy.v + r.v - prev.v;
      return r.v * 12 / r.L;   // 兜底：年化（精度略低）
    });
  }

  async function reportsHK(sym) {
    const key = 'pb.rep.' + sym.code;
    const hit = readLS(key, TTL.val);
    if (hit) return hit;
    const secu = sym.hk5 + '.HK';
    const cols = 'REPORT_DATE,START_DATE,REPORT_TYPE,EPS_TTM,BPS,OPERATE_INCOME,HOLDER_PROFIT,ISSUED_COMMON_SHARES,CURRENCY';
    const url = `${EM}?reportName=RPT_HKF10_FN_MAININDICATOR&columns=${cols}`
      + `&filter=${encodeURIComponent(`(SECUCODE="${secu}")`)}`
      + `&pageNumber=1&pageSize=40&sortColumns=REPORT_DATE&sortTypes=-1`;
    const j = await getJSON(url, {}, 20000);
    const raw = ((j.result && j.result.data) || []);
    if (!raw.length) throw new Error('东财无该股财报数据');
    const rows = raw.map(r => {
      const date = D(r.REPORT_DATE), start = D(r.START_DATE);
      if (!date || !start) return null;
      return {
        date, start, L: months(start, date) + 0.3,
        rev: num(r.OPERATE_INCOME), profit: num(r.HOLDER_PROFIT),
        bps: pos(r.BPS), shares: num(r.ISSUED_COMMON_SHARES),
        epsGiven: num(r.EPS_TTM), cur: r.CURRENCY || 'HKD',
      };
    }).filter(Boolean);
    const revT = toTtm(rows.map(r => ({ ...r, v: r.rev })));
    const proT = toTtm(rows.map(r => ({ ...r, v: r.profit })));
    const out = rows.map((r, i) => ({
      date: r.date.toISOString().slice(0, 10),
      eff: effDate(r.date, 45),   // 港股披露滞后，按 45 天计；最新一期已公告则按今天
      np: proT[i] != null ? proT[i] : (r.epsGiven != null && r.shares ? r.epsGiven * r.shares : null),
      rev: revT[i], bps: r.bps, shares: r.shares, cur: r.cur,
    })).filter(r => r.np != null || r.bps != null);
    if (!out.length) throw new Error('财报数据不可用');
    writeLS(key, out);
    return out;
  }

  /** 东财美股的 SECUCODE：AAPL.O / BRK.N（腾讯的 .OQ 后缀要转成 .O） */
  function usSecu(sym, q) {
    const t = (q && q.tvTicker) || '';
    const m = t.match(/^([A-Z.\-]+)\.([A-Z]{1,2})$/);
    if (!m) return sym.code + '.O';
    const ex = { OQ: 'O', N: 'N', AM: 'AM', PK: 'PK', OB: 'OB' }[m[2]] || 'O';
    return m[1] + '.' + ex;
  }

  async function reportsUS(sym, q) {
    const key = 'pb.rep.' + sym.code;
    const hit = readLS(key, TTL.val);
    if (hit) return hit;
    const secu = usSecu(sym, q);
    const cols = 'REPORT_DATE,START_DATE,DATE_TYPE_CODE,BASIC_EPS,PARENT_HOLDER_NETPROFIT,OPERATE_INCOME,CURRENCY_ABBR';
    const url = `${EM}?reportName=RPT_USF10_FN_GMAININDICATOR&columns=${cols}`
      + `&filter=${encodeURIComponent(`(SECUCODE="${secu}")`)}`
      + `&pageNumber=1&pageSize=90&sortColumns=REPORT_DATE&sortTypes=-1`;
    const j = await getJSON(url, {}, 20000);
    const raw = ((j.result && j.result.data) || []);
    if (!raw.length) throw new Error('东财无该股财报数据');
    const rows = raw.map(r => {
      const date = D(r.REPORT_DATE), start = D(r.START_DATE);
      if (!date || !start) return null;
      return {
        date, start, L: months(start, date) + 0.3,
        rev: num(r.OPERATE_INCOME), profit: num(r.PARENT_HOLDER_NETPROFIT),
        epsGiven: num(r.BASIC_EPS),  cur: r.CURRENCY_ABBR || 'USD',
      };
    }).filter(Boolean);
    const revT = toTtm(rows.map(r => ({ ...r, v: r.rev })));
    const proT = toTtm(rows.map(r => ({ ...r, v: r.profit })));
    const out = rows.map((r, i) => ({
      date: r.date.toISOString().slice(0, 10),
      eff: effDate(r.date, 45),
      np: proT[i], rev: revT[i], L: r.L, cur: r.cur,
    })).filter(r => r.np != null || r.rev != null);
    if (!out.length) throw new Error('财报数据不可用');
    writeLS(key, out);
    return out;
  }

  /* 汇率 */
  let fxCache = null;
  async function fx() {
    if (fxCache && Date.now() - fxCache.t < TTL.fx) return fxCache.v;
    const hit = readLS('pb.fx', TTL.fx);
    if (hit) { fxCache = { t: Date.now(), v: hit }; return hit; }
    try {
      const j = await getJSON(FX_URL, {}, 8000);
      const r = (j && j.rates) || {};
      const v = { USD: 1, CNY: r.CNY || 7.1, HKD: r.HKD || 7.8 };
      writeLS('pb.fx', v);
      fxCache = { t: Date.now(), v };
      return v;
    } catch (e) {
      const v = { USD: 1, CNY: 7.1, HKD: 7.8 };
      fxCache = { t: Date.now(), v };
      return v;
    }
  }
  const toCur = (v, from, to, rates) => {
    if (v == null || !isFinite(v)) return null;
    if (!from || from === to) return v;
    const rf = rates[from], rt = rates[to];
    if (!rf || !rt) return v;
    return v / rf * rt;   // rates 都是「1 USD = x」
  };

  /**
   * 统一出口：返回与月线对齐的月度估值序列 [{date, close, pe, pb, ps}]
   * A 股直接用东财日频估值；港美股用「不复权月收盘 ÷ 当期 TTM 基本面」。
   */
  async function valuation(sym, priceRows, fund, q) {
    if (sym.kind === 'index') return null;

    if (sym.mkt === 'A') {
      const rows = await valA(sym);
      return rows.map(r => ({ date: r.date, close: r.close, pe: r.pe, pb: r.pb, ps: r.ps }));
    }

    const rates = await fx();
    const rep = sym.mkt === 'HK' ? await reportsHK(sym) : await reportsUS(sym, q);
    // 美股财报没有逐期股本，用当前股本（回购会带来几个点的偏差，页面上标注）
    const sharesUS = (sym.mkt === 'US' && fund && fund.mcap && fund.close) ? fund.mcap / fund.close : null;

    const series = rep.map(r => {
      const sh = r.shares || sharesUS;
      const c = r.cur;
      return {
        eff: r.eff, d: r.date, L: r.L || 12,
        pe: (r.np != null && sh) ? toCur(r.np / sh, c, sym.cur, rates) : null,
        bps: r.bps ? toCur(r.bps, c, sym.cur, rates) : null,
        ps: (r.rev != null && sh) ? toCur(r.rev / sh, c, sym.cur, rates) : null,
      };
    });

    // 取「市场已经知道的最新一期」：先按 eff 过滤，再按报告期取最新（同一批公告里有多期时不能取错）
    const pick = (day, field) => {
      let best = null;
      for (const s of series) {
        if (s.eff > day) continue;
        if (s[field] == null) continue;
        if (!best || s.d > best.d || (s.d === best.d && s.L > best.L)) best = s;
      }
      return best ? best[field] : null;
    };
    return priceRows.map(p => {
      const eps = pick(p.date, 'pe'), bps = pick(p.date, 'bps'), ps = pick(p.date, 'ps');
      return {
        date: p.date, close: p.close,
        pe: eps ? p.close / eps : null,
        pb: bps ? p.close / bps : null,
        ps: ps ? p.close / ps : null,
      };
    });
  }

  /* ---------------- 4. TradingView：一致预期 + 同业 ---------------- */
  const TV_MARKET = { A: 'china', HK: 'hongkong', US: 'america' };
  const TV_COLS = ['close', 'market_cap_basic', 'book_value_per_share_fq',
    'earnings_per_share_forecast_next_fy', 'revenue_forecast_next_fy',
    'earnings_per_share_diluted_ttm', 'total_revenue', 'return_on_equity',
    'dividends_yield', 'price_earnings_ttm', 'sector', 'industry', 'description'];

  async function tvScan(market, body, ms = 15000) {
    return getJSON(TV + market + '/scan', {
      method: 'POST',
      // text/plain 是「简单请求」，不触发预检；该接口的预检只放行 Referer / Accept
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify(body),
    }, ms);
  }

  function tvTicker(sym, q) {
    if (sym.mkt === 'HK') return 'HKEX:' + Number(sym.hk5);
    if (sym.mkt === 'A') return sym.tv;
    if (sym.mkt === 'US') {
      const t = (q && q.tvTicker) || '';           // AAPL.OQ
      const mm = t.match(/^[A-Z.\-]+\.([A-Z]{1,2})$/);
      const ex = mm ? US_EX[mm[1]] : null;
      return ex ? ex + ':' + sym.code : 'NASDAQ:' + sym.code;
    }
    return null;
  }

  async function fundamentals(sym, q) {
    if (sym.kind === 'index') return null;
    const t = tvTicker(sym, q);
    if (!t) return null;
    const j = await tvScan(TV_MARKET[sym.mkt], { symbols: { tickers: [t] }, columns: TV_COLS }, 20000);
    const row = (j.data || [])[0];
    if (!row) return null;
    const d = row.d || [];
    const N = num;
    return {
      close: N(d[0]), mcap: N(d[1]), bvps: N(d[2]),
      epsF: N(d[3]), revF: N(d[4]), epsT: N(d[5]), revT: N(d[6]),
      roe: N(d[7]), dy: N(d[8]), peT: N(d[9]),
      sector: d[10] || null, industry: d[11] || null, desc: d[12] || '',
      ticker: t,
    };
  }

  /** 同业横截面：同市场同行业，按市值取前 60；样本不足退回同市场前 100 */
  async function peers(sym, fund) {
    if (sym.kind === 'index' || !fund) return null;
    const mk = TV_MARKET[sym.mkt];
    const cols = ['description', 'close', 'market_cap_basic', 'price_earnings_ttm', 'sector'];
    const want = { columns: cols, sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' }, range: [0, 60] };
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
      // 港股同一家公司会有港币/人民币两个柜台（700 与 80700），按名字去重
      const kk = nm + '|' + Math.round((num(d[2]) || 0) / 1e9);
      if (seen.has(kk)) return;
      seen.add(kk);
      const pe = pos(d[3]);
      if (!pe || pe > 200) return;   // 亏损转正、基本面接近 0 的极端值不进横截面
      list.push({
        tv: tvCode, name: nm, close: num(d[1]), mcap: num(d[2]), pe,
        sector: d[4] || null, isSelf: tvCode === fund.ticker,
      });
    });
    if (list.length < 5) return null;
    return { list, label, market: mk };
  }

  return {
    _reportsUS: reportsUS, _reportsHK: reportsHK, _toTtm: toTtm,
    parse, quotes, quote, history, valuation, fundamentals, peers, fx,
    INDEX, TTL, normTime,
  };
})();
