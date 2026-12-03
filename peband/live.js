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
  const TV = 'https://scanner.tradingview.com/';
  const FX_URL = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=CNY,HKD';

  const TTL = { quote: 20e3, hist: 12 * 3600e3, val: 12 * 3600e3, fx: 6 * 3600e3, peer: 10 * 60e3 };
  const WIN = 61;          // 分位窗口：最近 61 个月（含当月），排名用前 60 个完整月
  const MAX_MULT = 200;    // 超过 200x 视为无意义（基本面接近 0）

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

    m = s.match(/^([A-Z][A-Z.\-]{0,9}?)(?:\.US)?$/);
    if (m) {
      const code = m[1];
      return { mkt: 'US', kind: 'stock', code, tx: 'us' + code, cur: 'USD', name: null, tv: null };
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
  async function getBuf(url, ms = 15000) {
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

  async function kline(sym, q, fq, bars) {
    const k = klKey(sym, q);
    const ctl = fq ? (sym.mkt === 'HK' ? 'hkfqkline/get' : 'usfqkline/get') : 'kline/kline';
    const p = `${k},month,,,${bars}${fq ? ',' + fq : ''}`;
    const j = await getJSON(`${KL.replace('kline/kline', ctl)}?param=${encodeURIComponent(p)}`, {}, 15000);
    const data = j.data || {};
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
   * 财报里的每股数据是按最新股本重述过的，价格也必须换到同一股本口径，
   * 否则苹果 2020 年 4:1 拆股会在图上留下 75% 的断崖。
   * 用「前复权 ÷ 不复权」的比值找 15% 以上的跳变：拆股是大跳，分红是几个点的小步长，
   * 只把大跳计入修正因子——既修掉拆股，又不会像直接用前复权那样把分红也扣掉。
   */
  async function history(sym, q, bars = 121) {
    if (sym.mkt === 'A' && sym.kind !== 'index') return [];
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
          if (step > 1.15) acc /= step;
        }
      }
      f[i] = acc;
    }
    const out = rows.map((r, i) => ({ date: r.date, close: +(r.raw * f[i]).toFixed(4) }));
    writeLS(key, out);
    return out;
  }

  /* ---------------- 3. 财报：TTM + 单期 ---------------- */
  const num = v => (typeof v === 'number' && isFinite(v) ? v : null);
  const pos = v => (typeof v === 'number' && isFinite(v) && v > 0 ? v : null);
  const D = s => { const d = new Date((s || '').slice(0, 10) + 'T00:00:00Z'); return isNaN(d) ? null : d; };
  const TODAY = new Date().toISOString().slice(0, 10);
  const DAY = 864e5;

  const addM = (d, n) => {
    const x = new Date(d instanceof Date ? d.getTime() : Date.parse(d));
    x.setUTCMonth(x.getUTCMonth() + n);
    return x;
  };
  /** 缓存取回后把日期字段还原成 Date */
  const revive = o => {
    if (o && o.periods) o.periods.forEach(p => {
      if (!(p.end instanceof Date)) p.end = new Date(p.end);
      if (!(p.fyStart instanceof Date)) p.fyStart = new Date(p.fyStart);
    });
    return o;
  };
  const spanM = (a, b) => (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth()) + (b.getUTCDate() - a.getUTCDate()) / 30;
  const iso = d => d.toISOString().slice(0, 10);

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
  function toTtm(rows) {
    const ann = rows.filter(r => r.L >= 11);
    return rows.map(r => {
      if (r.v == null) return null;
      if (r.L >= 11) return r.v;
      const sameEnd = ann.find(a => Math.abs((a.date - r.date) / DAY) < 6);
      if (sameEnd && sameEnd.v != null) return sameEnd.v;

      if (r.L < 4) {
        const q = rows.filter(x => x.L < 4 && x.v != null && x.date <= r.date)
          .sort((a, b) => b.date - a.date).slice(0, 4);
        if (q.length === 4 && (r.date - q[3].date) / DAY < 400) return q.reduce((s, x) => s + x.v, 0);
        return r.v * 12 / r.L;
      }

      const target = new Date(r.date); target.setUTCFullYear(target.getUTCFullYear() - 1);
      const prev = rows.find(p => Math.abs(p.L - r.L) < 1.2 && Math.abs((p.date - target) / DAY) < 45);
      const fy = ann.filter(a => a.date <= new Date(r.start.getTime() + 20 * DAY))
        .sort((a, b) => b.date - a.date)[0];
      if (prev && prev.v != null && fy && fy.v != null) return fy.v + r.v - prev.v;
      return r.v * 12 / r.L;
    });
  }

  /**
   * 累计报告期 → 单期序列，自动识别季度 / 半年度 / 年度。
   * 同一报告期可能同时有「累计」与「单季」两条（美股 001/007 并列），保留起始最早的那条。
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
      const fyYear = list[list.length - 1].end.getUTCFullYear();
      let prev = null;
      list.forEach(r => {
        const eps = prev ? r.cum - prev.cum : r.cum;
        const span = prev ? spanM(prev.end, r.end) : spanM(r.start, r.end);
        const qi = Math.max(1, Math.round(spanM(r.start, r.end) / 3));
        const label = span <= 4.6 ? `${fyYear}Q${qi}`
          : span <= 8.6 ? `${fyYear}H${qi <= 2 ? 1 : 2}`
            : `${fyYear}FY`;
        out.push({ end: r.end, span, eps, label, fyYear, fyStart: r.start, qi, cur: r.cur });
        prev = r;
      });
    });
    out.sort((a, b) => a.end - b.end);
    return out;
  }

  /** 同比：同跨度、去年同期 */
  function attachYoY(list) {
    list.forEach(p => {
      const t = addM(p.end, -12);
      const q = list.find(x => Math.abs(x.end - t) < 50 * DAY && Math.abs(x.span - p.span) < 2.6);
      p.yoy = (q && q.eps > 0 && p.eps != null) ? p.eps / q.eps - 1 : null;
    });
    return list;
  }

  async function reportsHK(sym) {
    const key = 'pb.rep2.' + sym.code;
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
        bps: pos(r.BPS), shares: num(r.ISSUED_COMMON_SHARES),
        epsGiven: num(r.EPS_TTM), cum: num(r.BASIC_EPS), cur: r.CURRENCY || 'HKD',
      };
    }).filter(Boolean);

    const revT = toTtm(rows.map(r => ({ ...r, date: r.end, v: r.rev })));
    const proT = toTtm(rows.map(r => ({ ...r, date: r.end, v: r.profit })));
    const ttm = rows.map((r, i) => ({
      date: iso(r.end),
      eff: effDate(r.end, 45),
      np: proT[i] != null ? proT[i] : (r.epsGiven != null && r.shares ? r.epsGiven * r.shares : null),
      rev: revT[i], bps: r.bps, shares: r.shares, cur: r.cur,
    })).filter(r => r.np != null || r.bps != null);

    const periods = attachYoY(periodSeries(rows));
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
    const key = 'pb.rep2.' + sym.code;
    const hit = readLS(key, TTL.val);
    if (hit) return revive(hit);
    const secu = usSecu(sym, q);
    const cols = 'REPORT_DATE,START_DATE,DATE_TYPE_CODE,BASIC_EPS,PARENT_HOLDER_NETPROFIT,OPERATE_INCOME,CURRENCY_ABBR';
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
      };
    }).filter(Boolean);

    const revT = toTtm(rows.map(r => ({ ...r, date: r.end, v: r.rev })));
    const proT = toTtm(rows.map(r => ({ ...r, date: r.end, v: r.profit })));
    const ttm = rows.map((r, i) => ({
      date: iso(r.end),
      eff: effDate(r.end, 45),
      np: proT[i], rev: revT[i], cur: r.cur,
    })).filter(r => r.np != null || r.rev != null);

    const periods = attachYoY(periodSeries(rows));
    const out = { ttm, periods };
    if (!ttm.length) throw new Error('财报数据不可用');
    writeLS(key, out);
    return out;
  }

  async function reportsA(sym) {
    const key = 'pb.repA.' + sym.code;
    const hit = readLS(key, TTL.val);
    if (hit) return revive(hit);
    const code = sym.code;
    const url = `${EM}?reportName=RPT_F10_FINANCE_MAINFINADATA&columns=REPORT_DATE,REPORT_TYPE,EPSJB`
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
      return { end, start, cum: num(r.EPSJB), cur: 'CNY' };
    }).filter(Boolean);
    const out = { ttm: [], periods: attachYoY(periodSeries(rows)) };
    writeLS(key, out);
    return out;
  }

  /* ---------------- 4. A 股日频估值 ---------------- */
  const ym = d => d.slice(0, 7);

  async function valA(sym) {
    const key = 'pb.val2.' + sym.code;
    const hit = readLS(key, TTL.val);
    if (hit) return hit;
    const code = sym.code.slice(0, 6);
    const url = `${EM}?reportName=RPT_VALUEANALYSIS_DET&columns=TRADE_DATE,CLOSE_PRICE,PE_TTM,PB_MRQ,PS_TTM`
      + `&filter=${encodeURIComponent(`(SECURITY_CODE="${code}")`)}`
      + `&pageNumber=1&pageSize=1900&sortColumns=TRADE_DATE&sortTypes=-1`;
    const j = await getJSON(url, {}, 30000).catch(() => getJSON(url, {}, 30000));
    const rows = ((j.result && j.result.data) || []);
    if (!rows.length) throw new Error('东财无该股估值数据');
    const byMonth = {};
    rows.forEach(r => {
      const d = (r.TRADE_DATE || '').slice(0, 10);
      if (!d) return;
      const k = ym(d);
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

  /* ---------------- 汇率 ---------------- */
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
    return v / rf * rt;
  };

  /* ---------------- 5. 月度序列（TTM 基本面 + NTM 倍数） ---------------- */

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

  const monthlyCache = {};
  /**
   * 月度序列：[{date, close, eps, revps, bps, ntmPe, ntmPs}]
   * eps / revps / bps 均为「报价币种」的 TTM 每股值；ntmPe / ntmPs 是未来十二个月口径的倍数。
   */
  async function monthly(sym, q, fund) {
    const ck = sym.code;
    if (monthlyCache[ck] && Date.now() - monthlyCache[ck].t < TTL.val) return monthlyCache[ck].v;

    let rows = [];
    let periods = [];

    if (sym.mkt === 'A') {
      const v = await valA(sym);
      rows = v.map(r => ({
        date: r.date, close: r.close,
        eps: r.pe ? r.close / r.pe : null,
        revps: r.ps ? r.close / r.ps : null,
        bps: r.pb ? r.close / r.pb : null,
      }));
      periods = (await reportsA(sym).catch(() => ({ periods: [] }))).periods;
    } else {
      const repP = sym.mkt === 'HK' ? reportsHK(sym) : reportsUS(sym, q);
      const [hist, repU] = await Promise.all([history(sym, q), repP]);
      periods = repU.periods || [];
      const rates = await fx();
      const sharesUS = (sym.mkt === 'US' && fund && fund.mcap && fund.close) ? fund.mcap / fund.close : null;

      const ser = repU.ttm.map(r => {
        const sh = r.shares || sharesUS;
        const c = r.cur;
        return {
          eff: r.eff, d: r.date,
          eps: (r.np != null && sh) ? toCur(r.np / sh, c, sym.cur, rates) : null,
          bps: r.bps ? toCur(r.bps, c, sym.cur, rates) : null,
          revps: (r.rev != null && sh) ? toCur(r.rev / sh, c, sym.cur, rates) : null,
        };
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

    // ---- NTM ----
    const lastEps = rows.length ? rows[rows.length - 1].eps : null;
    const kEps = growthK(fund && fund.fyEps, lastEps || (fund && fund.epsT));
    const kRev = growthK(fund && fund.fyRev, fund && fund.revT);

    // 先按日期建索引，t+12 用二分找
    const dates = rows.map(r => r.date);
    const firstAtOrAfter = (target) => {
      let lo = 0, hi = dates.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (dates[mid] < target) lo = mid + 1; else hi = mid; }
      return lo;
    };

    rows.forEach(r => {
      const d = D(r.date);
      const j = d ? firstAtOrAfter(iso(addM(d, 12))) : rows.length;
      const e = (j < rows.length && rows[j].eps) ? rows[j].eps : (r.eps ? r.eps * kEps : null);
      const v = (j < rows.length && rows[j].revps) ? rows[j].revps : (r.revps ? r.revps * kRev : null);
      r.ntmEps = e;
      r.ntmRev = v;
      r.ntmPe = (e && r.close) ? r.close / e : null;
      r.ntmPs = (v && r.close) ? r.close / v : null;
      r.pb = (r.bps && r.close) ? r.close / r.bps : null;
    });

    const hasFwd = !!(fund && ((fund.fyEps != null && fund.epsT > 0) || (fund.fyRev != null && fund.revT > 0)));
    const out = { rows, meta: { kEps, kRev, hasFwd } };
    monthlyCache[ck] = { t: Date.now(), v: out };
    return out;
  }

  /** 分位：当前值在最近 WIN 个月里的位置（不含当月） */
  function bandOf(rows, key, priceNow) {
    let pts = rows
      .map(r => ({ date: r.date, close: r.close, m: r[key] }))
      .filter(p => p.m != null && isFinite(p.m) && p.m > 0 && p.m <= MAX_MULT);
    if (pts.length < 24) return null;
    if (pts.length > WIN) pts = pts.slice(-WIN);
    const last = pts[pts.length - 1];
    const cur = last.m * (priceNow / last.close);
    if (!isFinite(cur) || cur <= 0 || cur > MAX_MULT) return null;
    const vals = pts.slice(0, pts.length - 1).map(p => p.m).sort((a, b) => a - b);
    if (vals.length < 24) return null;
    const qt = p => {
      const i = (vals.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
      return lo === hi ? vals[lo] : vals[lo] + (vals[hi] - vals[lo]) * (i - lo);
    };
    return {
      cur, n: vals.length,
      percentile: Math.round(vals.filter(v => v <= cur).length / vals.length * 100),
      p10: qt(.10), p25: qt(.25), p50: qt(.50), p75: qt(.75), p90: qt(.90),
    };
  }

  /** 同业单只：NTM 倍数 + 历史分位（用于同业表的「5年分位」列） */
  async function peerStats(sym, q, fund) {
    const d = await monthly(sym, q, fund);
    const pe = bandOf(d.rows, 'ntmPe', q.price);
    const ps = bandOf(d.rows, 'ntmPs', q.price);
    const pb = bandOf(d.rows, 'pb', q.price);
    return {
      pctPe: pe ? pe.percentile : null,
      pctPs: ps ? ps.percentile : null,
      pctPb: pb ? pb.percentile : null,
      ntmPe: pe ? pe.cur : null,
      ntmPs: ps ? ps.cur : null,
    };
  }

  /* ---------------- 6. 单期 EPS 同比 + 一致预期 ---------------- */

  /** 找出下一期（季度或半年度）的标签与终点 */
  function nextPeriod(last, step) {
    const isFyEnd = last.span >= 11 || last.qi >= 4;
    const end = addM(last.end, step);
    const start = isFyEnd ? new Date(last.end.getTime() + DAY) : last.fyStart;
    const qi = Math.max(1, Math.round(spanM(start, end) / 3));
    // 新财年用「财年结束年」做标签（苹果 FY2027 的 Q1 落在 2026 年 12 月）
    const fyYear = isFyEnd ? addM(start, 12).getUTCFullYear() : last.fyYear;
    const label = step <= 4 ? `${fyYear}Q${qi}` : `${fyYear}H${qi <= 2 ? 1 : 2}`;
    return { end, span: step, label, fyYear, fyStart: start, qi, cur: last.cur };
  }

  /**
   * 季度（或半年度）EPS 同比序列 + 未来两期一致预期。
   * 未来两期：TradingView 的 fq（本季，未披露）/ nfq（下季）；
   * 半年度口径用 nfh（本半年）/ nfy − nfh（下半年）。
   */
  function epsPanel(periods, fund, mkt) {
    const list = (periods || []).filter(p => p.eps != null).slice(-12);
    if (!list.length) return null;
    const last = list[list.length - 1];
    const quarterly = list.filter(p => p.span <= 4.6).length >= Math.min(4, list.length);
    const step = quarterly ? 3 : 6;

    const fwd = [];
    if (fund) {
      const e1 = quarterly ? fund.fq : fund.nfh;
      const e2 = quarterly ? fund.nfq : (fund.nfy != null && fund.nfh != null ? fund.nfy - fund.nfh : null);
      // A 股的一致预期有时还停在上一个已披露季度（fq 与刚公布的实际值几乎一样），
      // 这时 fq 不是「下一季」，要跳过它，否则会把 Q3 的估计当成 Q4。
      const stale = mkt === 'A' && e1 != null && last.eps > 0 && Math.abs(e1 / last.eps - 1) < 0.15;
      const seq = stale ? [e2] : [e1, e2];

      let p = last;
      seq.forEach((v, i) => {
        if (v == null) return;
        p = nextPeriod(p, step);
        const t = addM(p.end, -12);
        const base = list.find(x => Math.abs(x.end - t) < 50 * DAY && Math.abs(x.span - p.span) < 2.6);
        fwd.push({
          label: p.label, end: iso(p.end), eps: v,
          yoy: (base && base.eps > 0) ? v / base.eps - 1 : null,
          est: true, derived: !quarterly && i === 1,
        });
      });
    }
    return { list, fwd, quarterly, cur: last.cur };
  }

  /* ---------------- 7. TradingView：一致预期 + 同业 ---------------- */
  const TV_MARKET = { A: 'china', HK: 'hongkong', US: 'america' };
  const TV_COLS = [
    'close', 'market_cap_basic', 'book_value_per_share_fq',
    'earnings_per_share_forecast_next_fy', 'revenue_forecast_next_fy',
    'earnings_per_share_diluted_ttm', 'total_revenue', 'return_on_equity',
    'dividends_yield', 'price_earnings_ttm', 'sector', 'industry', 'description',
    'earnings_per_share_forecast_fq', 'earnings_per_share_forecast_next_fq',
    'earnings_per_share_forecast_next_fh',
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
      fyEps: N(d[3]), fyRev: N(d[4]), epsT: N(d[5]), revT: N(d[6]),
      roe: N(d[7]), dy: N(d[8]), peT: N(d[9]),
      sector: d[10] || null, industry: d[11] || null, desc: d[12] || '',
      fq: N(d[13]), nfq: N(d[14]), nfh: N(d[15]),
      ticker: t,
    };
  }

  /** 同业横截面：同市场同行业，按市值取前 N */
  async function peers(sym, fund, limit = 30) {
    if (sym.kind === 'index' || !fund) return null;
    const mk = TV_MARKET[sym.mkt];
    const cols = ['description', 'close', 'market_cap_basic', 'price_earnings_ttm', 'sector',
      'earnings_per_share_forecast_next_fy', 'earnings_per_share_diluted_ttm',
      'revenue_forecast_next_fy', 'total_revenue'];
    const want = { columns: cols, sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' }, range: [0, limit + 12] };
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
      const pe = pos(d[3]);
      if (!pe || pe > MAX_MULT) return;
      list.push({
        tv: tvCode, name: nm, close: num(d[1]), mcap: num(d[2]), pe,
        sector: d[4] || null, isSelf: tvCode === fund.ticker,
        fyEps: num(d[5]), epsT: num(d[6]), fyRev: num(d[7]), revT: num(d[8]),
      });
    });
    if (list.length < 5) return null;
    return { list, label, market: mk };
  }

  return {
    parse, quotes, quote, history, monthly, peerStats, epsPanel, bandOf,
    fundamentals, peers, fx, reportsA, reportsHK, reportsUS, periodSeries, toTtm,
    INDEX, TTL, WIN, MAX_MULT, normTime,
  };
})();
