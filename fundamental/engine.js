/* ============================================================================
 * engine.js — 跨市场 (A股 / 港股 / 美股) 深度基本面数据引擎与估值计算核
 *
 * 复用 ../onepager/live.js（腾讯行情 / K线 / 东财估值与财报 / TradingView / YF一致预期），
 * 并在浏览器端补齐：
 *   1) 三大财务报表 5 年年度 + 最新季报（利润表 / 资产负债表 / 现金流量表）；
 *   2) 主营业务分部结构（A股 RPT_F10_FN_MAINOP / 美股 PRODUCTSTRUCTURE / 港股桥接与旗舰底稿）；
 *   3) 机构级基本面指标：杜邦拆解、ROIC vs WACC、现金循环周期(CCC)、Piotroski F-Score (0-9)、
 *      应计比率、商誉占比、资本开支强度、六维量化基本面打分 (0-100)；
 *   4) 五方法交叉估值：三情景 DCF（含 WACC×g 二维敏感性矩阵）、零增长 EPV & PVGO、
 *      5 年 NTM 估值分位带、合理 PE/PB (Gordon)、同业中位数与分析师目标价。
 * ============================================================================ */
'use strict';

window.DeepEngine = (() => {
  const EM_WEB = 'https://datacenter-web.eastmoney.com/api/data/v1/get';
  const EM_SEC = 'https://datacenter.eastmoney.com/securities/api/data/v1/get';

  const MARKET_PARAMS = {
    A:  { label: 'A股', cur: 'CNY', sym: '¥',   wacc: 0.088, rf: 0.018, erp: 0.058, gTerm: 0.025, tax: 0.15 },
    HK: { label: '港股', cur: 'HKD', sym: 'HK$', wacc: 0.095, rf: 0.032, erp: 0.062, gTerm: 0.025, tax: 0.165 },
    US: { label: '美股', cur: 'USD', sym: 'US$', wacc: 0.085, rf: 0.042, erp: 0.045, gTerm: 0.028, tax: 0.21 },
  };

  const N = v => (typeof v === 'number' && isFinite(v)) ? v
    : (typeof v === 'string' && v.trim() !== '' && isFinite(Number(v)) ? Number(v) : null);
  const POS = v => { const x = N(v); return (x != null && x > 0) ? x : null; };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const div = (a, b) => (a != null && b != null && isFinite(a) && isFinite(b) && b !== 0) ? a / b : null;

  /* -------------------- 通用请求（CORS 优先，失败 JSONP 兜底） -------------------- */
  let cbSeq = 0;
  function jsonp(baseUrl, params, ms = 16000) {
    return new Promise((resolve, reject) => {
      const cb = '__df_cb_' + (++cbSeq) + '_' + Date.now();
      const url = baseUrl + '?' + new URLSearchParams(Object.assign({}, params, { callback: cb })).toString();
      const s = document.createElement('script');
      const timer = setTimeout(() => { clean(); reject(new Error('jsonp timeout')); }, ms);
      function clean() { clearTimeout(timer); s.remove(); try { delete window[cb]; } catch (e) { window[cb] = undefined; } }
      window[cb] = d => { clean(); resolve(d); };
      s.onerror = () => { clean(); reject(new Error('jsonp err')); };
      s.src = url;
      document.head.appendChild(s);
    });
  }

  const MEM = new Map();
  async function emFetch(params, useSec = false, ms = 15000) {
    const base = useSec ? EM_SEC : EM_WEB;
    const key = base + '|' + JSON.stringify(params);
    if (MEM.has(key)) return MEM.get(key);
    const p = (async () => {
      const url = base + '?' + new URLSearchParams(params).toString();
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), ms);
        const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
        clearTimeout(t);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return await r.json();
      } catch (e) {
        return await jsonp(base, params, ms);
      }
    })().catch(err => { MEM.delete(key); throw err; });
    MEM.set(key, p);
    return p;
  }

  /* -------------------- 标的代码智能解析（含中文常用简称） -------------------- */
  const CN_NAMES = {
    '立讯精密': '002475.SZ', '立讯': '002475.SZ', '立讯精密H': '02475.HK', '立讯H': '02475.HK',
    '贵州茅台': '600519.SH', '茅台': '600519.SH',
    '宁德时代': '300750.SZ', '宁德': '300750.SZ',
    '比亚迪': '002594.SZ', '美的集团': '000333.SZ', '美的': '000333.SZ',
    '招商银行': '600036.SH', '紫金矿业': '601899.SH', '中际旭创': '300308.SZ',
    '工业富联': '601138.SH', '海康威视': '002415.SZ', '迈瑞医疗': '300760.SZ',
    '腾讯控股': '00700', '腾讯': '00700', '阿里巴巴': '09988', '阿里': '09988',
    '美团': '03690', '小米集团': '01810', '小米': '01810', '京东': '09618',
    '网易': '09999', '中芯国际': '00981', '港交所': '00388', '友邦保险': '01299',
    '中国海油': '00883', '中国移动': '00941', '农夫山泉': '09633', '泡泡玛特': '09992',
    '英伟达': 'NVDA', '苹果': 'AAPL', '微软': 'MSFT', '谷歌': 'GOOGL',
    '亚马逊': 'AMZN', '特斯拉': 'TSLA', '脸书': 'META', '博通': 'AVGO',
    '台积电': 'TSM', '拼多多': 'PDD', '伯克希尔': 'BRK.B', '礼来': 'LLY',
  };

  function parseTicker(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;
    if (CN_NAMES[s]) return Live.parse(CN_NAMES[s]);
    // 模糊匹配常用中文名
    const hit = Object.keys(CN_NAMES).find(k => s === k || s.toUpperCase() === k.toUpperCase());
    if (hit) return Live.parse(CN_NAMES[hit]);
    return Live.parse(s);
  }

  /* -------------------- 财报字段映射（A 股宽表 & 港美股长表） -------------------- */
  function secFilter(sym) {
    if (sym.mkt === 'A') return `(SECUCODE="${sym.code}")`;
    if (sym.mkt === 'HK') return `(SECUCODE="${String(sym.hk5 || sym.code.replace('.HK', '')).padStart(5, '0')}.HK")`;
    const sufs = ['.O', '.N', '.A', ''];
    return `(SECUCODE in ("${sufs.map(x => sym.code.replace(/\./g, '_') + x).join('","')}"))`;
  }

  function detectCur(rows, fallback) {
    const m = { '人民币': 'CNY', '人民幣': 'CNY', CNY: 'CNY', RMB: 'CNY', '美元': 'USD', USD: 'USD', '港元': 'HKD', '港币': 'HKD', HKD: 'HKD' };
    for (const r of (rows || [])) {
      const c = m[String((r && (r.CURRENCY || r.CURRENCY_ABBR)) || '').trim()];
      if (c) return c;
    }
    return fallback;
  }

  function mapAnnualA(b, i, c) {
    const g = (o, k) => N(o && o[k]);
    const stDebt = ['SHORT_LOAN', 'SHORT_BOND_PAYABLE', 'NONCURRENT_LIAB_1YEAR', 'SHORT_FIN_PAYABLE'].reduce((s, k) => s + (g(b, k) || 0), 0);
    const ltDebt = ['LONG_LOAN', 'BOND_PAYABLE', 'LEASE_LIAB'].reduce((s, k) => s + (g(b, k) || 0), 0);
    const rev = g(i, 'OPERATE_INCOME') || g(i, 'TOTAL_OPERATE_INCOME');
    const cogs = g(i, 'OPERATE_COST') || g(i, 'TOTAL_OPERATE_COST');
    const op = g(i, 'OPERATE_PROFIT');
    const ni = g(i, 'PARENT_NETPROFIT') != null ? g(i, 'PARENT_NETPROFIT') : g(i, 'NETPROFIT');
    const sga = (g(i, 'SALE_EXPENSE') || 0) + (g(i, 'MANAGE_EXPENSE') || 0);
    return {
      date: String(b.REPORT_DATE || i.REPORT_DATE || '').slice(0, 10),
      year: String(b.REPORT_DATE || i.REPORT_DATE || '').slice(0, 4),
      rev, cogs,
      gp: (rev != null && cogs != null) ? rev - cogs : null,
      op, pretax: g(i, 'TOTAL_PROFIT'), tax: g(i, 'INCOME_TAX'),
      ni, deductNi: g(i, 'DEDUCT_PARENT_NETPROFIT'),
      rd: g(i, 'RESEARCH_EXPENSE'), sga: sga > 0 ? sga : null,
      sell: g(i, 'SALE_EXPENSE'), admin: g(i, 'MANAGE_EXPENSE'), fin: g(i, 'FINANCE_EXPENSE'),
      intExp: g(i, 'FE_INTEREST_EXPENSE'),
      eps: g(i, 'BASIC_EPS'),
      ta: g(b, 'TOTAL_ASSETS'), ca: g(b, 'TOTAL_CURRENT_ASSETS'), cl: g(b, 'TOTAL_CURRENT_LIAB'),
      liab: g(b, 'TOTAL_LIABILITIES'),
      eq: g(b, 'TOTAL_PARENT_EQUITY') != null ? g(b, 'TOTAL_PARENT_EQUITY') : g(b, 'TOTAL_EQUITY'),
      totalEq: g(b, 'TOTAL_EQUITY'),
      cash: (g(b, 'MONETARYFUNDS') || 0) + (g(b, 'TRADE_FINASSET_NOTFVTPL') || 0),
      ar: g(b, 'ACCOUNTS_RECE'), inv: g(b, 'INVENTORY'), ap: g(b, 'ACCOUNTS_PAYABLE'),
      ppe: g(b, 'FIXED_ASSET'), cip: g(b, 'CIP'), goodwill: g(b, 'GOODWILL'),
      contractLiab: g(b, 'CONTRACT_LIAB'), shares: g(b, 'SHARE_CAPITAL'),
      stDebt, ltDebt, debt: stDebt + ltDebt,
      cfo: g(c, 'NETCASH_OPERATE'),
      capex: Math.abs(g(c, 'CONSTRUCT_LONG_ASSET') || 0),
      cfi: g(c, 'NETCASH_INVEST'), cff: g(c, 'NETCASH_FINANCE'),
      divPaid: Math.abs(g(c, 'ASSIGN_DIVIDEND_PORFIT') || 0),
      cur: 'CNY',
    };
  }

  function mapLongPeriod(date, bb, ii, cc, cur) {
    const g = (o, ...ks) => {
      if (!o) return null;
      for (const k of ks) { const v = N(o[k]); if (v != null) return v; }
      return null;
    };
    const rev = g(ii, '营业收入', '营业额', '主营收入', '营运收入', '收入总额', '总收入', '经营收入总额', 'Revenue');
    const gpRaw = g(ii, '毛利', '毛利额', 'Gross Profit');
    const cogsRaw = g(ii, '营业成本', '销售成本', '主营成本');
    const cogs = cogsRaw != null ? cogsRaw : (rev != null && gpRaw != null ? rev - gpRaw : null);
    const gp = gpRaw != null ? gpRaw : (rev != null && cogs != null ? rev - cogs : null);
    const op = g(ii, '营业利润', '经营溢利', '经营利润', '除税前溢利', '持续经营税前利润');
    const ni = g(ii, '股东应占溢利', '本公司拥有人应占溢利', '归属于普通股股东净利润', '净利润', '除税后溢利');
    const sell = g(ii, '销售及分销费用', '营销费用', '销售费用');
    const admin = g(ii, '行政开支', '一般及行政费用', '管理费用', '营业费用');
    const sga = (sell != null || admin != null) ? (sell || 0) + (admin || 0) : null;
    const stDebt = g(bb, '短期债务', '短期贷款', '短期借款', '一年内到期的非流动负债') || 0;
    const ltDebt = g(bb, '长期债务', '长期贷款', '长期借款', '长期负债') || 0;
    const cash = (g(bb, '现金及现金等价物', '现金及等价物') || 0) + (g(bb, '短期投资', '定期存款', '受限制存款及现金') || 0);
    const capexRaw = g(cc, '购建固定资产', '购买固定资产', '资本支出', '添置物业、厂房及设备', '购买物业、厂房及设备');
    return {
      date, year: date.slice(0, 4),
      rev, cogs, gp, op,
      pretax: g(ii, '除税前溢利', '税前利润', '持续经营税前利润'),
      tax: g(ii, '所得税', '税项'),
      ni, deductNi: null,
      rd: g(ii, '研发费用', '研究及开发费用'),
      sga, sell, admin, fin: g(ii, '融资成本', '财务费用', '利息支出'),
      intExp: g(ii, '利息支出', '融资成本'),
      eps: g(ii, '每股基本盈利', '基本每股收益', '基本每股收益-普通股'),
      ta: g(bb, '总资产', '资产总计'),
      ca: g(bb, '流动资产合计', '流动资产'),
      cl: g(bb, '流动负债合计', '流动负债'),
      liab: g(bb, '总负债', '负债合计'),
      eq: g(bb, '本公司拥有人应占权益', '归属于母公司股东权益', '股东权益合计', '总权益', '股东权益'),
      totalEq: g(bb, '总权益', '股东权益合计', '股东权益'),
      cash: cash > 0 ? cash : g(bb, '现金及现金等价物', '现金及等价物'),
      ar: g(bb, '应收账款', '应收帐款', '应收贸易账款'),
      inv: g(bb, '存货'),
      ap: g(bb, '应付账款', '应付帐款', '应付贸易账款'),
      ppe: g(bb, '物业、厂房及设备', '物业厂房及设备', '固定资产'),
      cip: g(bb, '在建工程'),
      goodwill: g(bb, '商誉'),
      contractLiab: g(bb, '递延收入', '合约负债', '合同负债'),
      shares: g(bb, '普通股', '股本'),
      stDebt, ltDebt, debt: stDebt + ltDebt,
      cfo: g(cc, '经营活动产生的现金流量净额', '经营业务现金净额', '经营活动现金流量净额'),
      capex: capexRaw != null ? Math.abs(capexRaw) : null,
      cfi: g(cc, '投资活动产生的现金流量净额', '投资业务现金净额'),
      cff: g(cc, '筹资活动产生的现金流量净额', '融资业务现金净额'),
      divPaid: Math.abs(g(cc, '已付股息', '分配股利') || 0),
      cur,
    };
  }

  async function fetchStatements(sym) {
    if (sym.mkt === 'A') {
      const f = `(SECUCODE="${sym.code}")(REPORT_TYPE="年报")`;
      const [rb, ri, rc] = await Promise.all([
        emFetch({ reportName: 'RPT_F10_FINANCE_GBALANCE', columns: 'ALL', pageSize: '12', pageNumber: '1', source: 'F10', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: f }).catch(() => null),
        emFetch({ reportName: 'RPT_F10_FINANCE_GINCOME',  columns: 'ALL', pageSize: '12', pageNumber: '1', source: 'F10', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: f }).catch(() => null),
        emFetch({ reportName: 'RPT_F10_FINANCE_GCASHFLOW',columns: 'ALL', pageSize: '12', pageNumber: '1', source: 'F10', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: f }).catch(() => null),
      ]);
      const byD = {};
      const add = (res, k) => {
        (((res || {}).result || {}).data || []).forEach(r => {
          const d = String(r.REPORT_DATE || '').slice(0, 10);
          if (d) (byD[d] = byD[d] || {})[k] = r;
        });
      };
      add(rb, 'b'); add(ri, 'i'); add(rc, 'c');
      const annual = Object.keys(byD).sort().map(d => {
        const x = byD[d];
        if (!x.i && !x.b) return null;
        return mapAnnualA(x.b || {}, x.i || {}, x.c || {});
      }).filter(Boolean).slice(-6);
      return { annual, stmtCur: 'CNY' };
    }

    const reps = sym.mkt === 'HK'
      ? { b: 'RPT_HKF10_FN_BALANCE_PC', i: 'RPT_HKF10_FN_INCOME_PC', c: 'RPT_HKF10_FN_CASHFLOW_PC', src: 'F10' }
      : { b: 'RPT_USF10_FN_BALANCE',    i: 'RPT_USF10_FN_INCOME',    c: 'RPT_USSK_FN_CASHFLOW',    src: 'SECURITIES' };
    const f = secFilter(sym) + '(DATE_TYPE_CODE="001")';
    const [rb, ri, rc] = await Promise.all([
      emFetch({ reportName: reps.b, columns: 'ALL', pageSize: '800', pageNumber: '1', source: reps.src, client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: f }).catch(() => null),
      emFetch({ reportName: reps.i, columns: 'ALL', pageSize: '800', pageNumber: '1', source: reps.src, client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: f }).catch(() => null),
      emFetch({ reportName: reps.c, columns: 'ALL', pageSize: '800', pageNumber: '1', source: reps.src, client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: f }).catch(() => null),
    ]);
    const pack = res => {
      const m = {};
      const rows = (((res || {}).result || {}).data || []);
      rows.forEach(r => {
        const d = String(r.REPORT_DATE || '').slice(0, 10);
        const nm = r.STD_ITEM_NAME || r.ITEM_NAME;
        if (d && nm && r.AMOUNT != null) (m[d] = m[d] || {})[nm] = Number(r.AMOUNT);
      });
      return { map: m, rows };
    };
    const pb = pack(rb), pi = pack(ri), pc = pack(rc);
    const stmtCur = detectCur(pi.rows.concat(pb.rows), sym.cur);
    const dates = Array.from(new Set([...Object.keys(pi.map), ...Object.keys(pb.map)])).sort().slice(-6);
    const annual = dates.map(d => mapLongPeriod(d, pb.map[d] || {}, pi.map[d] || {}, pc.map[d] || {}, stmtCur))
      .filter(r => r.rev != null || r.ta != null);
    // 美股金融/银行（如 JPM / BAC / GS）：通用三表常为空，自动回退东财银行主指标年报表
    if (!annual.length && sym.mkt === 'US') {
      try {
        const jb = await emFetch({
          reportName: 'RPT_USF10_FN_BMAININDICATOR', columns: 'ALL', pageSize: '40', pageNumber: '1',
          source: 'SECURITIES', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1',
          filter: secFilter(sym),
        }).catch(() => null);
        const brows = (((jb || {}).result || {}).data || []);
        const annB = brows.filter(r => String(r.DATE_TYPE_CODE) === '001').slice(0, 6).reverse();
        if (annB.length) {
          const curB = detectCur(annB, sym.cur);
          const mapped = annB.map(r => {
            const rev = N(r.TOTAL_INCOME) || N(r.OPERATE_INCOME);
            const ni = N(r.PARENT_HOLDER_NETPROFIT);
            const roeV = N(r.ROE);
            const eqEst = (ni > 0 && roeV > 0) ? ni / (roeV / 100) : null;
            return {
              date: String(r.REPORT_DATE || '').slice(0, 10),
              year: String(r.REPORT_DATE || '').slice(0, 4),
              rev, cogs: null, gp: null, op: ni, pretax: ni, tax: null, ni, deductNi: null,
              rd: null, sga: null, sell: null, admin: null, fin: null, intExp: null,
              eps: N(r.BASIC_EPS_CS) || N(r.BASIC_EPS),
              ta: null, ca: null, cl: null, liab: null, eq: eqEst, totalEq: eqEst,
              cash: null, ar: null, inv: null, ap: null, ppe: null, cip: null, goodwill: null,
              contractLiab: null, shares: null, stDebt: 0, ltDebt: 0, debt: 0,
              cfo: null, capex: null, cfi: null, cff: null, divPaid: 0, cur: curB,
            };
          }).filter(r => r.rev != null || r.ni != null);
          if (mapped.length) return { annual: mapped, stmtCur: curB };
        }
      } catch (e) {}
    }
    return { annual, stmtCur };
  }

  /* -------------------- 跨市场高可靠 5 年前复权 K 线（腾讯兜底，彻底规避东财 push2his 限流） -------------------- */
  async function fetchTencentKline5Y(sym, q) {
    const count = 1300;
    const tryOne = async (ep, ktx) => {
      const url = `https://web.ifzq.gtimg.cn/appstock/app/${ep}?param=${encodeURIComponent(`${ktx},day,,,${count},qfq`)}`;
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 14000);
      try {
        const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
        if (!r.ok) return [];
        const j = await r.json();
        const data = (j && j.data) || {};
        const node = data[ktx] || data[Object.keys(data)[0]] || {};
        const arr = node.qfqday || node.day || [];
        return arr.map(x => ({ date: String(x[0] || ''), close: parseFloat(x[2]) }))
          .filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x.date) && isFinite(x.close) && x.close > 0);
      } finally { clearTimeout(t); }
    };

    let rows = [];
    if (sym.mkt === 'US') {
      const rawTv = (q && q.tvTicker) || '';
      const base = 'us' + sym.code;
      const cands = [];
      if (/^[A-Z.\-]+\.[A-Z]{1,2}$/.test(rawTv)) cands.push('us' + rawTv);
      [base + '.OQ', base + '.N', base + '.AM', base].forEach(c => { if (!cands.includes(c)) cands.push(c); });
      for (const ktx of cands) {
        rows = await tryOne('usfqkline/get', ktx).catch(() => []);
        if (rows.length >= 20) break;
      }
    } else if (sym.mkt === 'HK') {
      rows = await tryOne('hkfqkline/get', sym.tx).catch(() => []);
    } else {
      rows = await tryOne('fqkline/get', sym.tx).catch(() => []);
    }
    if (!rows.length) return [];
    // 用当前实时价锚定前复权末端，保证每股历史价格与当前股本严格一致
    const lastPx = rows[rows.length - 1].close;
    if (q && q.price > 0 && lastPx > 0) {
      const k = q.price / lastPx;
      if (isFinite(k) && k > 0.2 && k < 5) {
        rows = rows.map(r => ({ date: r.date, close: +(r.close * k).toFixed(4) }));
      }
    }
    return rows;
  }

  function downsampleWeekly(rows) {
    const out = [];
    let wkKey = null;
    for (const r of (rows || [])) {
      const d = new Date(r.date + 'T00:00:00Z');
      if (isNaN(d)) continue;
      const mon = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
      if (mon !== wkKey) { out.push(r); wkKey = mon; }
      else out[out.length - 1] = r;
    }
    return out;
  }

  /* -------------------- 独立财报报告期抓取（与 K 线完全解耦，兼容美股银行/保险） -------------------- */
  async function fetchReportsResilient(sym, q) {
    if (sym.mkt === 'A') return Live.reportsA(sym).catch(() => ({ ttm: [], periods: [] }));
    if (sym.mkt === 'HK') return Live.reportsHK(sym).catch(() => ({ ttm: [], periods: [] }));
    const r1 = await Live.reportsUS(sym, q).catch(() => null);
    if (r1 && ((r1.ttm && r1.ttm.length) || (r1.periods && r1.periods.length))) return r1;

    // 美股通用指标表为空时（如 JPM / BAC / GS / 保险股），自动切换银行/保险主指标表
    for (const repName of ['RPT_USF10_FN_BMAININDICATOR', 'RPT_USF10_FN_IMAININDICATOR']) {
      try {
        const j = await emFetch({
          reportName: repName, columns: 'ALL', pageSize: '80', pageNumber: '1',
          source: 'SECURITIES', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1',
          filter: secFilter(sym),
        });
        const raw = (((j || {}).result || {}).data || []);
        if (!raw.length) continue;
        const DAY = 864e5;
        const D = s => { const d = new Date(String(s || '').slice(0, 10) + 'T00:00:00Z'); return isNaN(d) ? null : d; };
        const spanM = (a, b) => (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth()) + (b.getUTCDate() - a.getUTCDate()) / 30;
        const rows = raw.map(r => {
          const end = D(r.REPORT_DATE), start = D(r.START_DATE);
          if (!end || !start) return null;
          return {
            end, start, L: spanM(start, end) + 0.3,
            rev: N(r.TOTAL_INCOME) || N(r.OPERATE_INCOME),
            profit: N(r.PARENT_HOLDER_NETPROFIT),
            np: N(r.PARENT_HOLDER_NETPROFIT),
            cum: N(r.BASIC_EPS_CS) || N(r.BASIC_EPS) || N(r.DILUTED_EPS_CS),
            cur: r.CURRENCY || 'USD',
            notice: D(r.NOTICE_DATE),
          };
        }).filter(Boolean);
        if (!rows.length) continue;
        const revT = Live.toTtm(rows.map(r => ({ ...r, date: r.end, v: r.rev })));
        const proT = Live.toTtm(rows.map(r => ({ ...r, date: r.end, v: r.profit })));
        const pickCum = new Map();
        rows.forEach((r, i) => {
          const k = r.end.toISOString().slice(0, 10);
          const cur = pickCum.get(k);
          if (!cur || r.start < cur.start) pickCum.set(k, { r, i });
        });
        const ttm = [];
        const today = new Date().toISOString().slice(0, 10);
        pickCum.forEach(({ r, i }) => {
          if (proT[i] == null && revT[i] == null) return;
          const effD = (r.notice && (r.notice - r.end) <= 100 * DAY) ? r.notice : new Date(r.end.getTime() + 45 * DAY);
          const eff = effD.toISOString().slice(0, 10);
          ttm.push({ date: r.end.toISOString().slice(0, 10), eff: eff > today ? today : eff, np: proT[i], rev: revT[i], cur: r.cur });
        });
        ttm.sort((a, b) => (a.date > b.date ? -1 : 1));
        const ps = Live.labelPeriods(Live.periodSeries(rows));
        // 补算同比
        ps.forEach(p => {
          const t = new Date(p.end.getTime()); t.setUTCFullYear(t.getUTCFullYear() - 1);
          const base = ps.find(x => Math.abs(x.end - t) < 50 * DAY && Math.abs(x.span - p.span) < 2.6);
          p.yoy = (base && base.eps > 0 && p.eps != null) ? p.eps / base.eps - 1 : null;
          p.yoyRev = (base && base.rev > 0 && p.rev != null) ? p.rev / base.rev - 1 : null;
        });
        return { ttm, periods: ps };
      } catch (e) {}
    }
    return { ttm: [], periods: [] };
  }

  /* -------------------- 高可靠 5 年价格 × NTM 基本面序列构建 -------------------- */
  async function buildSeriesResilient(sym, q, fund, rep, annual, stmtCur, rates) {
    // A 股（东财 RPT_VALUEANALYSIS_DET 交易所日频估值）与港股（腾讯复权K线）优先走 Live.series；
    // 美股因东财 push2his 频繁 502/超时，直接优先使用高可靠低延迟的腾讯美股 5 年前复权 K 线，避免等待超时。
    if (sym.mkt !== 'US') {
      const ser = await Live.series(sym, q, fund, { years: 5, freq: 'd' }).catch(() => null);
      if (ser && ser.rows && ser.rows.length >= 20) {
        return {
          rows: downsampleWeekly(ser.rows),
          periods: (ser.periods && ser.periods.length) ? ser.periods : ((rep && rep.periods) || []),
          meta: ser.meta || {},
        };
      }
    }

    // 美股主链 & A/港兜底链：腾讯 5 年前复权 K 线 + 独立财报 TTM 序列
    let histDaily = await fetchTencentKline5Y(sym, q).catch(() => []);
    if (histDaily.length < 20 && sym.mkt === 'US') {
      const serUs = await Live.series(sym, q, fund, { years: 5, freq: 'd' }).catch(() => null);
      if (serUs && serUs.rows && serUs.rows.length >= 20) {
        return {
          rows: downsampleWeekly(serUs.rows),
          periods: (serUs.periods && serUs.periods.length) ? serUs.periods : ((rep && rep.periods) || []),
          meta: serUs.meta || {},
        };
      }
    }
    const hist = downsampleWeekly(histDaily);
    const periods = (rep && rep.periods) || [];
    if (hist.length < 10) return { rows: [], periods, meta: { fallback: true } };

    const sharesNow = (fund && fund.mcap > 0 && (fund.close > 0 || (q && q.price > 0)))
      ? fund.mcap / (fund.close || q.price)
      : (q && q.raw && parseFloat(q.raw[45]) > 0 && q.price > 0 ? (parseFloat(q.raw[45]) * 1e8) / q.price : null);

    // 构造按披露日生效的 TTM 每股序列：优先 rep.ttm -> 其次 annual 三大报表 -> 再次 TradingView 共识锚
    let ttmSrc = (rep && rep.ttm && rep.ttm.length) ? rep.ttm.slice() : [];
    if (!ttmSrc.length && annual && annual.length) {
      ttmSrc = annual.map(r => ({
        date: r.date,
        eff: r.date,
        np: r.ni,
        rev: r.rev,
        bps: (r.eq != null && sharesNow > 0) ? r.eq / sharesNow : null,
        shares: sharesNow,
        cur: stmtCur || r.cur || sym.cur,
      })).reverse();
    }
    if (!ttmSrc.length && fund && (fund.epsT > 0 || fund.revT > 0 || fund.bvps > 0)) {
      ttmSrc = [{
        date: new Date().toISOString().slice(0, 10),
        eff: '1900-01-01',
        np: fund.epsT, rev: (fund.revT > 0 && sharesNow > 0) ? fund.revT / sharesNow : null,
        bps: fund.bvps, shares: 1, cur: sym.cur,
      }];
    }

    const shFixed = (ttmSrc.reduce((a, b) => (!a || (b.shares > 0 && b.date > a.date)) ? (b.shares > 0 ? b : a) : a, null) || {}).shares || sharesNow;
    const ttmPerShare = ttmSrc.map(r => {
      const sh = shFixed || r.shares || sharesNow;
      const c0 = stmtCur || r.cur || sym.cur;
      return {
        eff: r.eff || r.date,
        d: r.date,
        eps: (r.np != null && sh > 0) ? convertCur(r.np / sh, c0, sym.cur, rates) : null,
        revps: (r.rev != null && sh > 0) ? convertCur(r.rev / sh, c0, sym.cur, rates) : null,
        bps: r.bps != null ? convertCur(r.bps, c0, sym.cur, rates) : null,
      };
    });

    // 与 TradingView 当前 TTM 每股口径对齐（消除 ADR 比例、股本变动及港股币种偏差）
    const latestPs = ttmPerShare.filter(x => x.eps > 0 || x.revps > 0).reduce((a, b) => (!a || b.d > a.d) ? b : a, null);
    const ratioOf = (ours, tv) => {
      if (!(ours > 0) || !(tv > 0)) return 1;
      const k = ours / tv;
      return (k > 0.04 && k < 25 && Math.abs(k - 1) > 0.05) ? k : 1;
    };
    const kAe = ratioOf(latestPs && latestPs.eps, fund && fund.epsT);
    const kAr = ratioOf(latestPs && latestPs.revps, (sharesNow > 0 && fund && fund.revT > 0) ? fund.revT / sharesNow : null);
    const kAb = ratioOf(latestPs && latestPs.bps, fund && fund.bvps);
    if (kAe !== 1 || kAr !== 1 || kAb !== 1) {
      ttmPerShare.forEach(x => {
        if (x.eps != null) x.eps /= kAe;
        if (x.revps != null) x.revps /= kAr;
        if (x.bps != null) x.bps /= kAb;
      });
    }
    // 若历史中缺 bps，用最新 TradingView bvps 回补 PB 锚
    if (!ttmPerShare.some(x => x.bps > 0) && fund && fund.bvps > 0) {
      ttmPerShare.forEach(x => { x.bps = fund.bvps; });
    }

    const pick = (day, field) => {
      let best = null;
      for (const s of ttmPerShare) {
        if (s.eff > day || s[field] == null) continue;
        if (!best || s.d > best.d) best = s;
      }
      if (!best) {
        // 早于最早披露期时取最早一期作锚，保证 5 年图连续无断档
        for (const s of ttmPerShare) {
          if (s[field] == null) continue;
          if (!best || s.d < best.d) best = s;
        }
      }
      return best ? best[field] : null;
    };

    const rows = hist.map(p => ({
      date: p.date, close: p.close,
      eps: pick(p.date, 'eps'), revps: pick(p.date, 'revps'), bps: pick(p.date, 'bps'),
    }));

    // 计算 NTM（历史 t+12m 实绩 + 末 12 个月向一致预期平滑过渡）
    const lastRow = rows[rows.length - 1];
    const kEps = (fund && fund.fyEps > 0 && (fund.epsT > 0 || (lastRow && lastRow.eps > 0)))
      ? clamp(fund.fyEps / (fund.epsT > 0 ? fund.epsT : lastRow.eps), 0.25, 3.5) : 1;
    const kRev = (fund && fund.fyRev > 0 && fund.revT > 0)
      ? clamp(fund.fyRev / fund.revT, 0.25, 3.5) : 1;

    const dates = rows.map(r => r.date);
    const addYearIso = s => {
      const d = new Date(s + 'T00:00:00Z');
      d.setUTCFullYear(d.getUTCFullYear() + 1);
      return d.toISOString().slice(0, 10);
    };
    const firstAtOrAfter = target => {
      let lo = 0, hi = dates.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (dates[mid] < target) lo = mid + 1; else hi = mid; }
      return lo;
    };

    const lastTime = Date.parse(lastRow.date + 'T00:00:00Z');
    const blendStart = lastTime - 365 * 864e5;

    rows.forEach(r => {
      const j = firstAtOrAfter(addYearIso(r.date));
      let e = (j < rows.length && rows[j].eps > 0) ? rows[j].eps : (r.eps > 0 ? r.eps * kEps : null);
      let v = (j < rows.length && rows[j].revps > 0) ? rows[j].revps : (r.revps > 0 ? r.revps * kRev : null);
      const tNow = Date.parse(r.date + 'T00:00:00Z');
      if (j >= rows.length && tNow > blendStart && lastTime > blendStart) {
        const w = clamp((tNow - blendStart) / (lastTime - blendStart), 0, 1);
        if (lastRow.eps > 0 && e != null) e = (1 - w) * lastRow.eps + w * e;
        if (lastRow.revps > 0 && v != null) v = (1 - w) * lastRow.revps + w * v;
      }
      r.ntmEps = e;
      r.ntmRev = v;
      r.ntmPe = (e > 0 && r.close > 0) ? r.close / e : null;
      r.ntmPs = (v > 0 && r.close > 0) ? r.close / v : null;
      r.pb = (r.bps > 0 && r.close > 0) ? r.close / r.bps : null;
    });

    return { rows, periods, meta: { fallback: true, source: 'Tencent QFQ + Eastmoney/TV' } };
  }

  /* -------------------- 高可靠单季动能 + 未来两期一致预期面板 -------------------- */
  function buildQuarterlyPanelResilient(periods, fund, sym, rates) {
    if (periods && periods.length) {
      const panel = Live.periodPanel(periods, fund, sym.mkt, rates, sym.cur);
      if (panel && ((panel.list && panel.list.length) || (panel.fwd && panel.fwd.length))) return panel;
    }
    // 兜底：若东财无历史季报（如次新股或极少数海外标的），直接基于 TradingView 最近实绩 + 未来两季一致预期构造面板
    if (fund && (fund.revFq > 0 || fund.fqRev > 0 || fund.nfqRev > 0 || fund.fq != null || fund.nfq != null)) {
      const list = [];
      const fwd = [];
      if (fund.revFq > 0 || fund.epsFqActual != null) {
        list.push({ label: '最新季(实)', rev: fund.revFq || null, eps: fund.epsFqActual, yoy: null, yoyRev: null, est: false });
      }
      if (fund.fqRev > 0 || fund.fq != null) {
        const rYoy = (fund.fqRev > 0 && fund.revFq > 0) ? null : null;
        fwd.push({ label: '本季', rev: fund.fqRev || null, eps: fund.fq, yoy: null, yoyRev: rYoy, est: true });
      }
      if (fund.nfqRev > 0 || fund.nfq != null) {
        fwd.push({ label: '下季', rev: fund.nfqRev || null, eps: fund.nfq, yoy: null, yoyRev: null, est: true });
      }
      if (list.length || fwd.length) {
        return { list, fwd, quarterly: true, cur: sym.cur, consensusOnly: true };
      }
    }
    return null;
  }

  /* -------------------- 业务分部结构抓取 -------------------- */
  async function fetchSegments(sym, dossier) {
    if (dossier && dossier.segments) return dossier.segments;
    try {
      if (sym.mkt === 'A') {
        const j = await emFetch({
          reportName: 'RPT_F10_FN_MAINOP', columns: 'ALL', pageSize: '80', pageNumber: '1',
          source: 'F10', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1',
          filter: `(SECUCODE="${sym.code}")`,
        });
        const rows = (((j || {}).result || {}).data || []);
        if (!rows.length) return null;
        // 优先取最近一期年报或中报的“按产品分类(2)”，否则回退“按行业分类(1)”
        const latestDate = String(rows[0].REPORT_DATE || '').slice(0, 10);
        const same = rows.filter(r => String(r.REPORT_DATE || '').slice(0, 10) === latestDate);
        let picked = same.filter(r => String(r.MAINOP_TYPE) === '2');
        if (!picked.length) picked = same.filter(r => String(r.MAINOP_TYPE) === '1');
        if (!picked.length) picked = same;
        const items = picked.filter(r => N(r.MAIN_BUSINESS_INCOME) > 0).map(r => ({
          name: r.ITEM_NAME || '其他',
          rev: +(N(r.MAIN_BUSINESS_INCOME) / 1e8).toFixed(2),
          share: N(r.MBI_RATIO) != null ? +(N(r.MBI_RATIO) * 100).toFixed(2) : null,
          yoy: null,
          gm: N(r.GROSS_RPOFIT_RATIO) != null ? +(N(r.GROSS_RPOFIT_RATIO) * 100).toFixed(2) : null,
          note: '',
        })).sort((a, b) => b.rev - a.rev).slice(0, 8);
        if (!items.length) return null;
        const tot = items.reduce((s, x) => s + x.rev, 0);
        items.forEach(x => { if (x.share == null && tot > 0) x.share = +(x.rev / tot * 100).toFixed(1); });
        return { period: latestDate, unit: '亿元 CNY', source: '东方财富 F10 主营构成', items };
      }
      if (sym.mkt === 'US') {
        const j = await emFetch({
          reportName: 'RPT_USF10_INFO_PRODUCTSTRUCTURE', columns: 'ALL', pageSize: '80', pageNumber: '1',
          source: 'SECURITIES', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1',
          filter: secFilter(sym),
        });
        const rows = (((j || {}).result || {}).data || []);
        if (!rows.length) return null;
        const latestDate = String(rows[0].REPORT_DATE || '').slice(0, 10);
        const same = rows.filter(r => String(r.REPORT_DATE || '').slice(0, 10) === latestDate && N(r.MAIN_BUSINESS_INCOME) > 0);
        const items = same.map(r => ({
          name: r.PRODUCT_NAME || r.BUSINESS_TYPE || r.ITEM_NAME || '其他',
          rev: +(N(r.MAIN_BUSINESS_INCOME) / 1e8).toFixed(2),
          share: N(r.MBI_RATIO) != null ? +(N(r.MBI_RATIO) * 100).toFixed(2) : null,
          yoy: null, gm: null, note: '',
        })).sort((a, b) => b.rev - a.rev).slice(0, 8);
        if (!items.length || items.every(x => x.name === '其他')) return null;
        return { period: latestDate, unit: '亿原币', source: '东方财富 F10 美股分部', items };
      }
    } catch (e) {}
    return null;
  }

  /* -------------------- 公司概况抓取 -------------------- */
  async function fetchProfile(sym) {
    const out = { name: null, desc: null, hq: null, employees: null, found: null };
    try {
      const rn = sym.mkt === 'A' ? 'RPT_F10_BASIC_ORGINFO'
        : sym.mkt === 'HK' ? 'RPT_HKF10_INFO_ORGPROFILE' : 'RPT_USF10_INFO_ORGPROFILE';
      const src = sym.mkt === 'US' ? 'SECURITIES' : 'F10';
      const j = await emFetch({ reportName: rn, columns: 'ALL', pageSize: '2', pageNumber: '1', source: src, client: 'PC', filter: secFilter(sym) });
      const row = (((j || {}).result || {}).data || [])[0];
      if (row) {
        out.name = row.SECURITY_NAME_ABBR || row.ORG_NAME || null;
        out.desc = row.ORG_PROFILE ? String(row.ORG_PROFILE).trim() : null;
        out.employees = POS(row.EMP_NUM);
        out.hq = row.ADDRESS || row.REG_ADDRESS || row.COUNTRY || null;
        out.found = row.LISTING_DATE || row.FOUND_DATE || null;
      }
    } catch (e) {}
    return out;
  }

  /* -------------------- 币种统一校验（特别是中资港股 CNY vs HKD） -------------------- */
  function resolveReportCurrency(sym, annual, fund, rates) {
    if (sym.mkt === 'A') return 'CNY';
    const last = annual && annual.length ? annual[annual.length - 1] : null;
    if (!last) return sym.cur;
    if (sym.mkt === 'HK' && last.rev > 0 && fund && fund.revT > 0 && rates) {
      const ratio = fund.revT / last.rev;
      const hkdPerCny = rates.HKD / rates.CNY;
      if (Math.abs(ratio / hkdPerCny - 1) < 0.14) return 'CNY';
      const hkdPerUsd = rates.HKD / rates.USD;
      if (Math.abs(ratio / hkdPerUsd - 1) < 0.14) return 'USD';
    }
    return last.cur || sym.cur;
  }

  function convertCur(val, from, to, rates) {
    if (val == null || !isFinite(val)) return null;
    if (!from || !to || from === to || !rates) return val;
    const rf = rates[from], rt = rates[to];
    if (!rf || !rt) return val;
    return val / rf * rt;
  }

  /* -------------------- 衍生指标、杜邦、ROIC、CCC 与 F-Score -------------------- */
  function computeMetrics(sym, q, fund, annual, stmtCur, rates) {
    const mp = MARKET_PARAMS[sym.mkt] || MARKET_PARAMS.A;
    const rows = (annual || []).map(r => {
      const gm = div(r.gp, r.rev) != null ? div(r.gp, r.rev) * 100 : null;
      const om = div(r.op, r.rev) != null ? div(r.op, r.rev) * 100 : null;
      const nm = div(r.ni, r.rev) != null ? div(r.ni, r.rev) * 100 : null;
      const rdR = div(r.rd, r.rev) != null ? div(r.rd, r.rev) * 100 : null;
      const sgaR = div(r.sga, r.rev) != null ? div(r.sga, r.rev) * 100 : null;
      const roe = div(r.ni, r.eq) != null ? div(r.ni, r.eq) * 100 : null;
      const roa = div(r.ni, r.ta) != null ? div(r.ni, r.ta) * 100 : null;
      const at = div(r.rev, r.ta);
      const em = div(r.ta, r.eq);
      const effTax = (r.pretax > 0 && r.tax != null && r.tax >= 0) ? clamp(r.tax / r.pretax, 0.05, 0.35) : mp.tax;
      const nopat = r.op != null ? r.op * (1 - effTax) : (r.ni != null ? r.ni : null);
      const ic = (r.totalEq || r.eq) != null
        ? Math.max((r.totalEq || r.eq) + (r.debt || 0) - Math.max(0, (r.cash || 0) - (r.rev || 0) * 0.02), (r.totalEq || r.eq) * 0.5)
        : null;
      const roic = (nopat != null && ic > 0) ? clamp(nopat / ic * 100, -60, 120) : null;
      const fcf = (r.cfo != null && r.capex != null) ? (r.cfo - r.capex) : (r.cfo != null ? r.cfo : null);
      const fcfMargin = div(fcf, r.rev) != null ? div(fcf, r.rev) * 100 : null;
      const ocfToNi = (r.cfo != null && r.ni > 0) ? r.cfo / r.ni : null;
      const capexRatio = div(r.capex, r.rev) != null ? div(r.capex, r.rev) * 100 : null;
      const dso = (r.ar != null && r.rev > 0) ? r.ar / r.rev * 365 : null;
      const dio = (r.inv != null && r.cogs > 0) ? r.inv / r.cogs * 365 : null;
      const dpo = (r.ap != null && r.cogs > 0) ? r.ap / r.cogs * 365 : null;
      const ccc = (dso != null && dio != null && dpo != null) ? (dso + dio - dpo) : null;
      const debtToAsset = div(r.liab, r.ta) != null ? div(r.liab, r.ta) * 100 : null;
      const curRatio = div(r.ca, r.cl);
      const quickRatio = (r.ca != null && r.cl > 0) ? (r.ca - (r.inv || 0)) / r.cl : null;
      const netCash = (r.cash != null) ? (r.cash - (r.debt || 0)) : null;
      const accrual = (r.ni != null && r.cfo != null && r.ta > 0) ? (r.ni - r.cfo) / r.ta : null;
      const gwRatio = (r.goodwill != null && r.eq > 0) ? r.goodwill / r.eq * 100 : null;
      return Object.assign({}, r, {
        gm, om, nm, rdR, sgaR, roe, roa, at, em, effTax, nopat, ic, roic,
        fcf, fcfMargin, ocfToNi, capexRatio, dso, dio, dpo, ccc,
        debtToAsset, curRatio, quickRatio, netCash, accrual, gwRatio,
      });
    });

    // 同比增速
    for (let i = 1; i < rows.length; i++) {
      const c = rows[i], p = rows[i - 1];
      c.revYoy = (p.rev > 0 && c.rev != null) ? (c.rev / p.rev - 1) * 100 : null;
      c.niYoy  = (p.ni > 0  && c.ni != null)  ? (c.ni / p.ni - 1) * 100 : null;
      c.opYoy  = (p.op > 0  && c.op != null)  ? (c.op / p.op - 1) * 100 : null;
    }

    const last = rows.length ? rows[rows.length - 1] : null;
    const prev = rows.length >= 2 ? rows[rows.length - 2] : null;
    const first = rows.length >= 2 ? rows[0] : null;
    const spanY = (last && first) ? Math.max(1, Number(last.year) - Number(first.year)) : null;

    const revCagr = (last && first && first.rev > 0 && last.rev > 0 && spanY)
      ? (Math.pow(last.rev / first.rev, 1 / spanY) - 1) * 100 : null;
    const niCagr = (last && first && first.ni > 0 && last.ni > 0 && spanY)
      ? (Math.pow(last.ni / first.ni, 1 / spanY) - 1) * 100 : null;

    // 3 年毛利率趋势
    const ref3 = rows.length >= 3 ? rows[rows.length - 3] : prev;
    const gmDelta = (last && ref3 && last.gm != null && ref3.gm != null) ? (last.gm - ref3.gm) : null;

    // Piotroski F-Score (0-9) 完整九项检验
    const fChecks = [];
    if (last) {
      const addF = (code, label, pass, detail) => fChecks.push({ code, label, pass: !!pass, known: pass != null, detail });
      addF('F1', 'ROA 为正', last.roa != null ? last.roa > 0 : null, last.roa != null ? `ROA ${last.roa.toFixed(1)}%` : '缺数据');
      addF('F2', '经营现金流为正', last.cfo != null ? last.cfo > 0 : null, last.cfo != null ? `OCF ${(last.cfo / 1e8).toFixed(1)}亿` : '缺数据');
      addF('F3', 'ROA 同比改善', (prev && last.roa != null && prev.roa != null) ? last.roa > prev.roa : null, prev && last.roa != null && prev.roa != null ? `${prev.roa.toFixed(1)}% → ${last.roa.toFixed(1)}%` : '缺上期');
      addF('F4', '盈余现金质量 (OCF > NI)', (last.cfo != null && last.ni != null) ? last.cfo > last.ni : null, last.ocfToNi != null ? `收现比 ${last.ocfToNi.toFixed(2)}×` : '缺数据');
      addF('F5', '长期杠杆率下降', (prev && last.ta > 0 && prev.ta > 0) ? (last.ltDebt / last.ta) <= (prev.ltDebt / prev.ta) + 0.005 : null, prev ? `长债/资产 ${(last.ltDebt / last.ta * 100).toFixed(1)}%` : '缺上期');
      addF('F6', '流动比率改善', (prev && last.curRatio != null && prev.curRatio != null) ? last.curRatio >= prev.curRatio - 0.02 : null, last.curRatio != null ? `流动比率 ${last.curRatio.toFixed(2)}×` : '缺数据');
      addF('F7', '未大幅稀释股本', (prev && last.shares > 0 && prev.shares > 0) ? last.shares <= prev.shares * 1.02 : true, '股权稀释可控');
      addF('F8', '毛利率同比改善', (prev && last.gm != null && prev.gm != null) ? last.gm >= prev.gm - 0.1 : null, (prev && last.gm != null && prev.gm != null) ? `${prev.gm.toFixed(1)}% → ${last.gm.toFixed(1)}%` : '缺上期');
      addF('F9', '总资产周转率改善', (prev && last.at != null && prev.at != null) ? last.at >= prev.at - 0.01 : null, (prev && last.at != null && prev.at != null) ? `${prev.at.toFixed(2)}× → ${last.at.toFixed(2)}×` : '缺上期');
    }
    const fKnown = fChecks.filter(x => x.known);
    const fScore = fKnown.length >= 5 ? fChecks.filter(x => x.pass).length : null;

    // 市值（报价币种）与自由现金流收益率
    const mcapQuote = (fund && fund.mcap > 0) ? fund.mcap
      : (q && q.raw && parseFloat(q.raw[45]) > 0 ? parseFloat(q.raw[45]) * 1e8 : null);
    const fcfQuote = last && last.fcf != null ? convertCur(last.fcf, stmtCur, sym.cur, rates) : null;
    const fcfYield = (fcfQuote != null && mcapQuote > 0) ? (fcfQuote / mcapQuote * 100) : null;
    const netCashQuote = last && last.netCash != null ? convertCur(last.netCash, stmtCur, sym.cur, rates) : null;

    // 经营杠杆（最近一年 OP 增速 / Rev 增速）
    const opLev = (last && last.revYoy != null && Math.abs(last.revYoy) >= 2 && last.opYoy != null)
      ? clamp(last.opYoy / last.revYoy, -5, 8) : null;

    // 综合单值快照
    const roeNow = (fund && fund.roe != null) ? fund.roe : (last ? last.roe : null);
    const roicNow = last ? last.roic : null;
    const waccPct = mp.wacc * 100;

    return {
      rows, last, prev, stmtCur, spanY,
      revCagr, niCagr, gmDelta, opLev,
      revYoy: last ? last.revYoy : null,
      niYoy: last ? last.niYoy : null,
      gm: last ? last.gm : (fund && fund.yf && fund.yf.grossMargin != null ? fund.yf.grossMargin * 100 : null),
      om: last ? last.om : (fund && fund.yf && fund.yf.operatingMargin != null ? fund.yf.operatingMargin * 100 : null),
      nm: last ? last.nm : null,
      rdRatio: last ? last.rdR : null,
      sgaRatio: last ? last.sgaR : null,
      roe: roeNow,
      roic: roicNow,
      roicSpread: roicNow != null ? (roicNow - waccPct) : null,
      cfo: last ? last.cfo : null,
      capex: last ? last.capex : null,
      fcf: last ? last.fcf : null,
      fcfMargin: last ? last.fcfMargin : null,
      fcfYield,
      ocfToNi: last ? last.ocfToNi : null,
      capexRatio: last ? last.capexRatio : null,
      dso: last ? last.dso : null,
      dio: last ? last.dio : null,
      dpo: last ? last.dpo : null,
      ccc: last ? last.ccc : null,
      debtToAsset: last ? last.debtToAsset : null,
      curRatio: last ? last.curRatio : null,
      quickRatio: last ? last.quickRatio : null,
      netCash: last ? last.netCash : null,
      netCashQuote,
      accrualRatio: last ? last.accrual : null,
      goodwillToEq: last ? last.gwRatio : null,
      mcapQuote,
      fScore, fChecks,
      dy: fund && fund.dy != null ? fund.dy : null,
    };
  }

  /* -------------------- 五方法交叉估值核（支持交互滑块实时重算） -------------------- */
  function runValuation(sym, q, fund, bands, m, peers, rates, override) {
    const mp = MARKET_PARAMS[sym.mkt] || MARKET_PARAMS.A;
    const price = (q && q.price > 0) ? q.price : (fund && fund.close > 0 ? fund.close : null);
    const shares = (m.mcapQuote > 0 && price > 0) ? m.mcapQuote / price : null;

    // 一致预期增长率推定（默认基准增速 g5）
    const impliedGrowth = (fund && fund.fyEps > 0 && fund.epsT > 0)
      ? clamp((fund.fyEps / fund.epsT - 1) * 100, -30, 80)
      : (m.niCagr != null ? clamp(m.niCagr, -15, 45) : 10);

    const baseG5Default = clamp(
      (impliedGrowth != null && m.revCagr != null) ? (impliedGrowth * 0.65 + m.revCagr * 0.35)
        : (impliedGrowth != null ? impliedGrowth : 10),
      2, 28
    );

    const wacc = (override && override.wacc != null) ? override.wacc : mp.wacc;
    const g5 = (override && override.g5 != null) ? override.g5 : (baseG5Default / 100);
    const gTerm = (override && override.gTerm != null) ? override.gTerm : mp.gTerm;
    const fcfConvDefault = (() => {
      if (m.last && m.last.fcf > 0 && m.last.ni > 0) return clamp(m.last.fcf / m.last.ni, 0.45, 1.15);
      if (m.last && m.last.cfo > 0 && m.last.ni > 0) return clamp(m.last.cfo / m.last.ni * 0.65, 0.45, 1.05);
      return 0.78;
    })();
    const fcfConv = (override && override.fcfConv != null) ? override.fcfConv : fcfConvDefault;

    // 基准年正常化归母净利润（换算至报价币种）
    const epsNow = (fund && fund.fyEps > 0) ? fund.fyEps
      : (fund && fund.epsT > 0 ? fund.epsT : (m.last && m.last.ni > 0 && shares ? convertCur(m.last.ni, m.stmtCur, sym.cur, rates) / shares : null));
    const niBaseQuote = (epsNow > 0 && shares > 0) ? epsNow * shares
      : (m.last && m.last.ni > 0 ? convertCur(m.last.ni, m.stmtCur, sym.cur, rates) : null);
    const netCashQuote = m.netCashQuote || 0;

    // --- 方法 1：三情景两阶段 DCF（悲观 25% / 基准 50% / 乐观 25%）---
    function dcfPerShare(gRate, disc, gInf, conv) {
      if (!(niBaseQuote > 0) || !(shares > 0) || disc <= gInf + 0.01) return null;
      let pv = 0;
      let curNi = niBaseQuote;
      for (let t = 1; t <= 5; t++) {
        // 增速逐年向永续收敛，避免机械外推高增速
        const gt = gRate + (gInf - gRate) * ((t - 1) / 7);
        curNi *= (1 + gt);
        const cf = curNi * conv;
        pv += cf / Math.pow(1 + disc, t);
      }
      const tvCf = curNi * (1 + gInf) * Math.min(1.0, conv + 0.08); // 稳态后 CapEx 回落，FCF 转化微升
      const tv = tvCf / (disc - gInf);
      const pvTv = tv / Math.pow(1 + disc, 5);
      const eqVal = pv + pvTv + netCashQuote;
      return eqVal > 0 ? eqVal / shares : null;
    }

    const dcfBear = dcfPerShare(Math.max(0.0, g5 * 0.60), wacc + 0.010, Math.max(0.015, gTerm - 0.005), Math.max(0.45, fcfConv * 0.90));
    const dcfBase = dcfPerShare(g5, wacc, gTerm, fcfConv);
    const dcfBull = dcfPerShare(Math.min(0.35, g5 * 1.30 + 0.02), Math.max(0.065, wacc - 0.008), Math.min(0.04, gTerm + 0.005), Math.min(1.15, fcfConv * 1.08));
    const dcfWeighted = (dcfBear && dcfBase && dcfBull) ? (dcfBear * 0.25 + dcfBase * 0.50 + dcfBull * 0.25) : dcfBase;

    // 二维敏感性矩阵（WACC × 永续增长率）
    const waccSteps = [-0.015, -0.0075, 0, 0.0075, 0.015].map(d => +(wacc + d).toFixed(4));
    const gSteps = [-0.010, -0.005, 0, 0.005, 0.010].map(d => Math.max(0.01, +(gTerm + d).toFixed(4)));
    const matrix = waccSteps.map(w => gSteps.map(gt => dcfPerShare(g5, w, gt, fcfConv)));

    // --- 方法 2：零增长盈利能力价值 (EPV) & PVGO ---
    const nopatQuote = (m.last && m.last.nopat > 0) ? convertCur(m.last.nopat, m.stmtCur, sym.cur, rates) : niBaseQuote;
    const epvPerShare = (nopatQuote > 0 && shares > 0 && wacc > 0) ? ((nopatQuote / wacc) + netCashQuote) / shares : null;
    const pvgo = (epvPerShare != null && price > 0) ? ((price - epvPerShare) / price * 100) : null;

    // --- 方法 3：近 5 年 NTM PE 历史分位带 (P25 / P50 / P75) ---
    const bpe = bands && bands.ntmPe;
    const bpb = bands && bands.pb;
    const bpsBand = bands && bands.ntmPs;
    const ntmEps = (bpe && bpe.cur > 0 && price > 0) ? price / bpe.cur : epsNow;
    const histLow  = (bpe && bpe.p25 > 0 && ntmEps > 0) ? bpe.p25 * ntmEps : null;
    const histMid  = (bpe && bpe.p50 > 0 && ntmEps > 0) ? bpe.p50 * ntmEps : null;
    const histHigh = (bpe && bpe.p75 > 0 && ntmEps > 0) ? bpe.p75 * ntmEps : null;

    // --- 方法 4：合理市净率 / 合理市盈率 (Justified PB-ROE) ---
    const roeDec = m.roe != null ? clamp(m.roe / 100, 0.02, 0.40) : null;
    const bvps = (fund && fund.bvps > 0) ? fund.bvps : (bpb && bpb.cur > 0 && price > 0 ? price / bpb.cur : null);
    const ke = wacc + 0.008;
    const jPb = (roeDec != null && ke > gTerm + 0.01) ? clamp((roeDec - gTerm) / (ke - gTerm), 0.5, 12) : null;
    const justifiedVal = (jPb && bvps > 0) ? jPb * bvps : null;

    // --- 方法 5：同业中位数 PE & 分析师一致目标价 ---
    let peerMidVal = null, peerLowVal = null, peerHighVal = null, peerMedPe = null;
    if (peers && peers.list && peers.list.length >= 4 && ntmEps > 0) {
      const pes = peers.list.map(p => (p.fyEps > 0 && p.close > 0 ? p.close / p.fyEps : p.pe))
        .filter(x => x > 3 && x < 100).sort((a, b) => a - b);
      if (pes.length >= 3) {
        const qt = p => pes[Math.floor((pes.length - 1) * p)];
        peerMedPe = qt(0.5);
        peerLowVal = qt(0.25) * ntmEps;
        peerMidVal = peerMedPe * ntmEps;
        peerHighVal = qt(0.75) * ntmEps;
      }
    }
    const yf = fund && fund.yf;
    const tpLow = yf && POS(yf.targetLow);
    const tpMean = yf && POS(yf.targetMean);
    const tpHigh = yf && POS(yf.targetHigh);

    // 综合合理价值中枢与区间（多方法稳健中位数，避免单一模型偏差）
    const anchors = [dcfWeighted, histMid, justifiedVal, peerMidVal, tpMean].filter(v => v != null && isFinite(v) && v > 0);
    anchors.sort((a, b) => a - b);
    const compMid = anchors.length ? anchors[Math.floor(anchors.length / 2)] : dcfWeighted;
    const lows = [dcfBear, histLow, epvPerShare, peerLowVal, tpLow].filter(v => v != null && isFinite(v) && v > 0).sort((a, b) => a - b);
    const highs = [dcfBull, histHigh, peerHighVal, tpHigh].filter(v => v != null && isFinite(v) && v > 0).sort((a, b) => a - b);
    const compLow = lows.length ? lows[Math.floor(lows.length / 2)] : (compMid ? compMid * 0.8 : null);
    const compHigh = highs.length ? highs[Math.floor(highs.length / 2)] : (compMid ? compMid * 1.2 : null);
    const compUpside = (compMid > 0 && price > 0) ? (compMid / price - 1) * 100 : null;

    return {
      price, shares, wacc, g5, gTerm, fcfConv,
      baseG5Default, fcfConvDefault, impliedGrowth,
      dcfBear, dcfBase, dcfBull, dcfWeighted,
      waccSteps, gSteps, matrix,
      epvPerShare, pvgo,
      curPe: bpe ? bpe.cur : (fund && fund.peT ? fund.peT : (price && epsNow > 0 ? price / epsNow : null)),
      pePct: bpe ? bpe.percentile : null,
      curPb: bpb ? bpb.cur : (price && bvps > 0 ? price / bvps : null),
      pbPct: bpb ? bpb.percentile : null,
      curPs: bpsBand ? bpsBand.cur : null,
      psPct: bpsBand ? bpsBand.percentile : null,
      histLow, histMid, histHigh,
      jPb, justifiedVal,
      peerMedPe, peerLowVal, peerMidVal, peerHighVal,
      tpLow, tpMean, tpHigh,
      compLow, compMid, compHigh, compUpside,
    };
  }

  /* -------------------- 六维机构基本面量化评分 (0–100) -------------------- */
  function computeScore(m, val, revData) {
    // 1. 成长动能 (20%)
    let sGrowth = 55;
    if (m.revCagr != null) sGrowth = clamp(45 + m.revCagr * 1.8, 15, 95);
    if (val.impliedGrowth != null) sGrowth = clamp(sGrowth * 0.55 + clamp(50 + val.impliedGrowth * 1.5, 15, 95) * 0.45, 15, 96);

    // 2. 盈利与资本回报 (20%)
    let sProfit = 55;
    if (m.roic != null) sProfit = clamp(38 + m.roic * 2.4, 15, 96);
    else if (m.roe != null) sProfit = clamp(38 + m.roe * 2.1, 15, 95);
    if (m.gmDelta != null) sProfit = clamp(sProfit + clamp(m.gmDelta * 2, -8, 8), 15, 98);

    // 3. 现金流造血 (20%)
    let sCash = 55;
    if (m.ocfToNi != null) sCash = clamp(42 + Math.min(1.5, m.ocfToNi) * 34, 15, 92);
    if (m.fcfMargin != null) sCash = clamp(sCash * 0.6 + clamp(50 + m.fcfMargin * 2.2, 15, 95) * 0.4, 15, 96);

    // 4. 财务堡垒与排雷 (15%)
    let sFortress = 60;
    if (m.fScore != null) sFortress = clamp(22 + m.fScore * 8.2, 20, 96);
    if (m.debtToAsset != null && m.debtToAsset > 72) sFortress = Math.max(20, sFortress - 12);
    if (m.netCash != null && m.netCash > 0) sFortress = Math.min(98, sFortress + 5);

    // 5. 估值安全边际 (15%)
    let sVal = 55;
    if (val.compUpside != null) sVal = clamp(55 + val.compUpside * 1.15, 15, 95);
    if (val.pePct != null) sVal = clamp(sVal * 0.55 + (100 - val.pePct) * 0.45, 15, 96);

    // 6. 预期动能与修正 (10%)
    let sRev = 58;
    if (revData && revData.breadth && revData.breadth.net != null) {
      sRev = clamp(58 + revData.breadth.net * 32, 20, 95);
    } else if (val.tpMean && val.price) {
      sRev = clamp(55 + (val.tpMean / val.price - 1) * 100 * 1.1, 20, 95);
    }

    const total = Math.round(
      sGrowth * 0.20 + sProfit * 0.20 + sCash * 0.20 + sFortress * 0.15 + sVal * 0.15 + sRev * 0.10
    );

    let verdict, cls;
    if (total >= 76 && (val.compUpside == null || val.compUpside >= 5)) {
      verdict = '强推荐 · 优质高赔率'; cls = 'up';
    } else if (total >= 68) {
      verdict = (val.compUpside != null && val.compUpside < -8) ? '优质龙头 · 等待估值回撤' : '质量成长 · 积极配置';
      cls = (val.compUpside != null && val.compUpside < -8) ? 'warn' : 'up';
    } else if (total >= 55) {
      verdict = '基本面中性 · 区间持有'; cls = 'flat';
    } else {
      verdict = '基本面承压 · 谨慎观望'; cls = 'down';
    }

    return {
      total, verdict, cls,
      dims: [
        { k: 'growth',   name: '成长动能', w: 20, v: Math.round(sGrowth) },
        { k: 'profit',   name: '盈利护城河', w: 20, v: Math.round(sProfit) },
        { k: 'cash',     name: '现金造血', w: 20, v: Math.round(sCash) },
        { k: 'fortress', name: '财务堡垒', w: 15, v: Math.round(sFortress) },
        { k: 'val',      name: '估值安全', w: 15, v: Math.round(sVal) },
        { k: 'revision', name: '预期动能', w: 10, v: Math.round(sRev) },
      ],
    };
  }

  /* -------------------- 主入口：并行拉取 + 全量深度分析 -------------------- */
  async function analyze(rawTicker, onProgress) {
    const step = msg => { if (typeof onProgress === 'function') onProgress(msg); };
    const sym = parseTicker(rawTicker);
    if (!sym || sym.kind === 'index') {
      throw new Error('请输入有效的 A股 / 港股 / 美股个股代码或简称（如 002475、00700、NVDA）');
    }
    const dossier = DeepDossiers.find(sym);
    step(`正在解析 ${sym.code}（${MARKET_PARAMS[sym.mkt].label}）并抓取实时行情与一致预期…`);

    const [q, rates] = await Promise.all([
      Live.quote(sym).catch(() => null),
      Live.fx().catch(() => ({ USD: 1, CNY: 7.1, HKD: 7.8 })),
    ]);
    if (!q && !dossier) throw new Error(`未获取到 ${sym.code} 的行情数据，请确认代码是否正确`);

    step(`正在并行拉取 ${q && q.name ? q.name : sym.code} 三大财务报表、5年估值带、分部结构与同业横截面…`);
    const fund = await Live.fundamentals(sym, q).catch(() => null);

    // 关键架构优化：将财报期(rep)与K线估值序列(ser)完全解耦，避免单接口抖动连带拖垮单季动能图与5年估值带
    const [rep, stmtPack, segments, profile, peers, revData] = await Promise.all([
      fetchReportsResilient(sym, q).catch(() => ({ ttm: [], periods: [] })),
      fetchStatements(sym).catch(() => ({ annual: [], stmtCur: sym.cur })),
      fetchSegments(sym, dossier).catch(() => null),
      fetchProfile(sym).catch(() => null),
      Live.peers(sym, fund, 14).catch(() => null),
      Live.revisions(sym, { q }).catch(() => null),
    ]);

    let annual = (stmtPack && stmtPack.annual && stmtPack.annual.length) ? stmtPack.annual : [];
    let usedFallback = false;
    if (!annual.length && dossier && dossier.fallbackAnnual) {
      annual = dossier.fallbackAnnual.slice();
      usedFallback = true;
    }

    const stmtCur = resolveReportCurrency(sym, annual, fund, rates);
    const ser = await buildSeriesResilient(sym, q, fund, rep, annual, stmtCur, rates);

    const bands = {};
    const pxNow = (q && q.price > 0) ? q.price : (fund && fund.close > 0 ? fund.close : null);
    if (ser && ser.rows && ser.rows.length && pxNow > 0) {
      bands.ntmPe = Live.bandOf(ser.rows, 'ntmPe', pxNow, 5);
      bands.ntmPs = Live.bandOf(ser.rows, 'ntmPs', pxNow, 5);
      bands.pb    = Live.bandOf(ser.rows, 'pb',    pxNow, 5);
    }
    const periodsAll = (ser && ser.periods && ser.periods.length) ? ser.periods : ((rep && rep.periods) || []);
    const qPanel = buildQuarterlyPanelResilient(periodsAll, fund, sym, rates);

    const m = computeMetrics(sym, q, fund, annual, stmtCur, rates);
    const finalSegments = segments || (DeepDossiers.builtinSegments ? DeepDossiers.builtinSegments(sym, m.last && m.last.rev) : null);
    if (peers && peers.list) {
      // 过滤港股人民币双柜台代码 (8xxxx)，避免同业表中重复出现双柜台干扰主柜台
      peers.list = peers.list.filter(x => !/^HKEX:8\d{4}$/.test(String(x.tv || '')));
    }
    const val = runValuation(sym, q, fund, bands, m, peers, rates);
    const score = computeScore(m, val, revData);
    const name = (q && q.name) || (profile && profile.name) || (dossier && '立讯精密') || sym.code;
    const qual = DeepDossiers.buildAutoQualitative({ sym, name, m, val, score, fund, dossier });

    return {
      sym, name, q, fund, rates, ser, bands, qPanel,
      annual, stmtCur, usedFallback,
      segments: finalSegments, profile, peers, revData,
      m, val, score, qual, dossier,
      mp: MARKET_PARAMS[sym.mkt],
      generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
    };
  }

  /* -------------------- 导出：Markdown 研报 & CSV -------------------- */
  function buildMarkdown(res) {
    const { sym, name, mp, q, m, val, score, qual } = res;
    const f1 = v => (v != null && isFinite(v)) ? v.toFixed(1) : '—';
    const f2 = v => (v != null && isFinite(v)) ? v.toFixed(2) : '—';
    const lines = [
      `# ${name} (${sym.code}) · 机构级八维深度基本面研究报告`,
      ``,
      `- **市场 / 币种**：${mp.label} / ${sym.cur}（财报原币：${m.stmtCur}）`,
      `- **最新现价**：${mp.sym}${f2(val.price)} ｜ **综合基本面评分**：${score.total}/100（${score.verdict}）`,
      `- **多方法合理估值区间**：${mp.sym}${f2(val.compLow)} – ${mp.sym}${f2(val.compHigh)}（中枢 ${mp.sym}${f2(val.compMid)}，空间 ${val.compUpside != null ? (val.compUpside >= 0 ? '+' : '') + f1(val.compUpside) + '%' : '—'}）`,
      `- **生成时间**：${res.generatedAt}`,
      ``,
      `## 一、核心逻辑传导链与投资结论`,
      ...qual.logicChain.map(c => `- **${c.step}｜${c.title}**（${c.metric}）：${c.desc}`),
      ``,
      `## 二、核心财务与资本效率摘要`,
      `| 指标 | 数值 | 指标 | 数值 |`,
      `|---|---|---|---|`,
      `| 营收复合增速 | ${f1(m.revCagr)}% | 归母净利复合增速 | ${f1(m.niCagr)}% |`,
      `| 毛利率 / 营业利润率 | ${f1(m.gm)}% / ${f1(m.om)}% | 归母净利率 | ${f1(m.nm)}% |`,
      `| ROE / ROIC | ${f1(m.roe)}% / ${f1(m.roic)}% | ROIC−WACC 利差 | ${f1(m.roicSpread)}% |`,
      `| 净利收现比 (OCF/NI) | ${f2(m.ocfToNi)}× | FCF 利润率 / 收益率 | ${f1(m.fcfMargin)}% / ${f1(m.fcfYield)}% |`,
      `| Piotroski F-Score | ${m.fScore != null ? m.fScore + '/9' : '—'} | 现金循环周期 (CCC) | ${m.ccc != null ? Math.round(m.ccc) + ' 天' : '—'} |`,
      `| NTM PE (5年分位) | ${f1(val.curPe)}× (${val.pePct != null ? val.pePct + '%' : '—'}) | 零增长 EPV / PVGO | ${mp.sym}${f2(val.epvPerShare)} / ${f1(val.pvgo)}% |`,
      ``,
      `## 三、市场预期差 (Variant Perception)`,
      ...qual.variantPerception.map((v, idx) => `${idx + 1}. **市场共识**：${v.consensus}\n   **深度预期差**：${v.variant}`),
      ``,
      `## 四、核心催化剂与下行风险`,
      `### 催化剂`,
      ...qual.catalysts.map(c => `- [${c.window} · 影响:${c.impact}] **${c.title}**：${c.desc}`),
      `### 核心风险`,
      ...qual.risks.map(r => `- [级别:${r.level}] **${r.title}**：${r.desc}`),
      ``,
      `## 五、可证伪观察清单 (Falsification KPIs)`,
      ...qual.falsification.map(f => `- **${f.metric}**（证伪阈值：${f.threshold}）：${f.meaning}`),
      ``,
      `> 免责声明：本报告基于公开市场与财报数据在本地计算生成，仅供投研参考，不构成任何证券买卖建议。`,
    ];
    return lines.join('\n');
  }

  function buildCSV(res) {
    const header = ['年份', '营业收入(亿)', '归母净利润(亿)', '毛利率(%)', '营业利润率(%)', '净利率(%)', '研发费用率(%)', 'ROE(%)', 'ROIC(%)', '经营现金流(亿)', '资本开支(亿)', '自由现金流(亿)', '收现比(x)', '资产负债率(%)', 'CCC(天)'];
    const fmt = (v, d = 2) => (v != null && isFinite(v)) ? Number(v).toFixed(d) : '';
    const rows = res.m.rows.map(r => [
      r.year,
      fmt(r.rev != null ? r.rev / 1e8 : null),
      fmt(r.ni != null ? r.ni / 1e8 : null),
      fmt(r.gm, 1), fmt(r.om, 1), fmt(r.nm, 1), fmt(r.rdR, 1),
      fmt(r.roe, 1), fmt(r.roic, 1),
      fmt(r.cfo != null ? r.cfo / 1e8 : null),
      fmt(r.capex != null ? r.capex / 1e8 : null),
      fmt(r.fcf != null ? r.fcf / 1e8 : null),
      fmt(r.ocfToNi, 2), fmt(r.debtToAsset, 1), fmt(r.ccc, 0),
    ].join(','));
    return '\uFEFF' + [header.join(','), ...rows].join('\n');
  }

  return {
    analyze, runValuation, parseTicker, buildMarkdown, buildCSV,
    MARKET_PARAMS, convertCur,
  };
})();
