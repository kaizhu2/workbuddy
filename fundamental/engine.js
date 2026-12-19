/* ============================================================================
 * engine.js — 跨市场 (A股 / 港股 / 美股) 深度基本面数据引擎与估值计算核 (v2.0)
 *
 * 核心能力与数据治理标准：
 *   1) 统一遵循 L1 治理汇率 (shared/l1-governance.json) 与统一数据抓取层 (WBFetch)；
 *   2) 严格处理股价拆股 / 合股 / 送转前复权：
 *      - 腾讯 5 年前复权 K 线支持日期翻页（突破 A 股 640 根限制，完整覆盖 5 年）；
 *      - 强制 15× 参考价异常校验（拦截脏 qfq 因子并自动降级）；
 *      - 叠加 L1SplitAdjust.forwardAdjust() 防御性检测残余拆合股跳变；
 *      - 历史 BPS 按当前股本口径同步折算 (r.shares / shFixed)，杜绝拆合股后 PB 估值带断层；
 *   3) 三大财务报表 5 年年度 + 最新季报（修复港美股有息负债漏计应付票据/租赁负债、
 *      腾讯短期存款漏计、A 股金融股 COGS 误用营业总成本等问题）；
 *   4) 机构级基本面指标：平均口径 ROE/ROA/ROIC/DSO/DIO/DPO、EBITDA、EV/EBITDA、
 *      PEG、利息覆盖倍数、可持续增长率、Piotroski F-Score (0-9)、行业自适应六维评分；
 *   5) 五方法交叉估值：无杠杆 FCFF 两阶段 DCF（金融股自动切换 Ke 折现 FCFE，修复首年重复增长）、
 *      零增长 EPV & PVGO、5 年 NTM 估值分位带、合理 PB-ROE、同业中位数（币种对齐）与一致目标价；
 *   6) 跨模块量化交叉验证：融合 shared/l3-snapshot.json、conclusion/data/summary.json (21D)、
 *      revisions/data/revisions.json (3Y PIT 预期修正) 与 shared/universe.json (1,501 股池)。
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
  const avg2 = (a, b) => (a != null && b != null && isFinite(a) && isFinite(b)) ? (a + b) / 2 : (a != null ? a : b);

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
  function clearMemoryCache() { MEM.clear(); }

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

  /* -------------------- L1 统一汇率 + 跨模块静态缓存懒加载 -------------------- */
  async function getUnifiedRates() {
    if (window.WBFetch && typeof window.WBFetch.getFX === 'function') {
      try {
        const fx = await window.WBFetch.getFX();
        if (fx && fx.USDCNY > 4 && fx.USDHKD > 6) {
          return { USD: 1, CNY: fx.USDCNY, HKD: fx.USDHKD, source: 'L1 Governance' };
        }
      } catch (e) {}
    }
    try {
      const r = await Live.fx();
      if (r && r.CNY > 4 && r.HKD > 6) return Object.assign({ source: 'Frankfurter' }, r);
    } catch (e) {}
    return { USD: 1, CNY: 6.7017, HKD: 7.8263, source: 'L1 Fallback' };
  }

  let _crossCache = null;
  function loadStaticJSON(path, cacheKey) {
    if (window.WBFetch && typeof window.WBFetch.fetchJSON === 'function') {
      return window.WBFetch.fetchJSON(path, { cacheKey, timeoutMs: 8000 }).catch(() => null);
    }
    return fetch(path, { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);
  }

  function loadCrossModuleStores() {
    if (!_crossCache) {
      _crossCache = Promise.all([
        loadStaticJSON('../shared/l3-snapshot.json', 'df_l3_snap'),
        loadStaticJSON('../conclusion/data/summary.json', 'df_concl_sum'),
        loadStaticJSON('../revisions/data/revisions.json', 'df_rev_3y'),
        loadStaticJSON('../shared/universe.json', 'df_universe'),
      ]).then(([l3, concl, rev3y, univ]) => ({ l3, concl, rev3y, univ }));
    }
    return _crossCache;
  }

  function canonicalKeys(sym) {
    if (!sym) return [];
    const out = [];
    if (sym.mkt === 'HK') {
      const hk5 = String(sym.hk5 || sym.code.replace(/\.HK$/i, '')).padStart(5, '0');
      out.push(`HK:${hk5}`, `${hk5}.HK`, hk5, sym.code, hk5.slice(-4) + '.HK', hk5.slice(-4));
    } else if (sym.mkt === 'A') {
      const a6 = sym.code.slice(0, 6);
      out.push(`A:${a6}`, sym.code, a6, `${a6}.${sym.ex === 'SH' ? 'SS' : sym.ex}`);
    } else {
      const u = sym.code.toUpperCase();
      out.push(`US:${u}`, u, u.replace(/\./g, '-'), u.replace(/-/g, '.'));
    }
    return Array.from(new Set(out));
  }

  function lookupCrossModule(stores, sym) {
    if (!stores || !sym) return null;
    const keys = canonicalKeys(sym);
    const out = { l3: null, conclusion: null, revision3y: null };

    // 1. L3 Snapshot (technical, fraud, AH premium, adv, yf, ann)
    const l3Tickers = stores.l3 && (stores.l3.tickers || stores.l3.stocks || stores.l3);
    if (l3Tickers && typeof l3Tickers === 'object') {
      for (const k of keys) {
        if (l3Tickers[k]) { out.l3 = l3Tickers[k]; break; }
      }
    }

    // 2. 21D Conclusion Summary
    const conclRows = stores.concl && (stores.concl.stocks || stores.concl.rows || stores.concl.latest);
    if (Array.isArray(conclRows)) {
      const hit = conclRows.find(r => {
        const c = String(r.cid || r.code || r.ticker || '').toUpperCase();
        return keys.some(k => k.toUpperCase() === c);
      });
      if (hit) out.conclusion = hit;
    } else if (conclRows && typeof conclRows === 'object') {
      for (const k of keys) {
        if (conclRows[k]) { out.conclusion = conclRows[k]; break; }
      }
    }

    // 3. 3-Year PIT Estimate Revisions (1,501 stocks)
    const revMap = stores.rev3y && (stores.rev3y.stocks || stores.rev3y.tickers || stores.rev3y);
    if (revMap && typeof revMap === 'object') {
      for (const k of keys) {
        if (revMap[k]) { out.revision3y = revMap[k]; break; }
      }
    }

    return out;
  }

  /* -------------------- 标的代码智能解析（含中文简称 + 1,501 全池模糊匹配） -------------------- */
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

  let _univList = [];
  function indexUniverse(univDoc) {
    if (!univDoc) return [];
    const arr = Array.isArray(univDoc) ? univDoc : (univDoc.stocks || univDoc.universe || []);
    if (!Array.isArray(arr)) return [];
    _univList = arr.map(x => {
      const code = String(x.code || x.ticker || x.symbol || '').trim();
      const name = String(x.name || x.cn_name || '').trim();
      const mkt = x.mkt || x.market || '';
      let query = code;
      if (mkt === 'HK' && /^\d{1,5}$/.test(code)) query = code.padStart(5, '0') + '.HK';
      else if (mkt === 'A' && /^\d{6}$/.test(code)) query = code + (/^[69]/.test(code) ? '.SH' : '.SZ');
      return { code, query, name, mkt, sector: x.sector || '' };
    }).filter(x => x.query);
    return _univList;
  }

  function parseTicker(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;
    if (CN_NAMES[s]) return Live.parse(CN_NAMES[s]);
    const hit = Object.keys(CN_NAMES).find(k => s === k || s.toUpperCase() === k.toUpperCase());
    if (hit) return Live.parse(CN_NAMES[hit]);
    // 尝试 1,501 统一股票池中文名 / 英文名匹配
    if (_univList.length) {
      const sl = s.toLowerCase();
      const exact = _univList.find(x => x.name && x.name.toLowerCase() === sl);
      if (exact) return Live.parse(exact.query);
      if (/[\u4e00-\u9fa5]/.test(s) && s.length >= 2) {
        const fuzzy = _univList.find(x => x.name && x.name.includes(s));
        if (fuzzy) return Live.parse(fuzzy.query);
      }
    }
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
    // 修复：严禁把 TOTAL_OPERATE_COST（含三费与研发）回退为 COGS，避免银行/保险等虚构毛利率
    const cogs = g(i, 'OPERATE_COST');
    const op = g(i, 'OPERATE_PROFIT');
    const ni = g(i, 'PARENT_NETPROFIT') != null ? g(i, 'PARENT_NETPROFIT') : g(i, 'NETPROFIT');
    const sga = (g(i, 'SALE_EXPENSE') || 0) + (g(i, 'MANAGE_EXPENSE') || 0);
    const tradeFin = g(b, 'TRADE_FINASSET_NOTFVTPL') != null ? g(b, 'TRADE_FINASSET_NOTFVTPL') : (g(b, 'TRADE_FINASSET') || 0);
    const da = (g(c, 'FA_IR_DEPR') || g(c, 'FIXED_ASSET_DEPREC') || 0)
      + (g(c, 'IA_AMORTIZE') || g(c, 'INTANGIBLE_ASSET_AMORT') || 0)
      + (g(c, 'LPE_AMORTIZE') || 0);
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
      da: da > 0 ? da : null,
      eps: g(i, 'BASIC_EPS'),
      ta: g(b, 'TOTAL_ASSETS'), ca: g(b, 'TOTAL_CURRENT_ASSETS'), cl: g(b, 'TOTAL_CURRENT_LIAB'),
      liab: g(b, 'TOTAL_LIABILITIES'),
      eq: g(b, 'TOTAL_PARENT_EQUITY') != null ? g(b, 'TOTAL_PARENT_EQUITY') : g(b, 'TOTAL_EQUITY'),
      totalEq: g(b, 'TOTAL_EQUITY'),
      cash: (g(b, 'MONETARYFUNDS') || 0) + (tradeFin || 0),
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
    const ni = g(ii, '股东应占溢利', '本公司拥有人应占溢利', '归属于普通股股东净利润', '归属于母公司股东净利润', '净利润', '除税后溢利');
    const sell = g(ii, '销售及分销费用', '营销费用', '销售费用');
    const admin = g(ii, '行政开支', '一般及行政费用', '管理费用', '营业费用');
    const sga = (sell != null || admin != null) ? (sell || 0) + (admin || 0) : null;

    // 修复：合并所有非重叠有息负债科目（含应付票据与融资/资本租赁负债），避免低估港美股债务
    const stLoan = g(bb, '短期债务', '短期贷款', '短期借款') || 0;
    const stNote = g(bb, '一年内到期的非流动负债', '应付票据', '短期应付票据') || 0;
    const stLease = g(bb, '融资租赁负债(流动)', '资本租赁债务(流动)', '租赁负债(流动)') || 0;
    const stDebt = stLoan + stNote + stLease;

    const ltLoan = g(bb, '长期债务', '长期贷款', '长期借款', '长期负债') || 0;
    const ltNote = g(bb, '应付票据(非流动)', '应付债券', '长期应付票据') || 0;
    const ltLease = g(bb, '融资租赁负债(非流动)', '资本租赁债务(非流动)', '租赁负债(非流动)') || 0;
    const ltDebt = ltLoan + ltNote + ltLease;

    // 修复：纳入短期存款/定期存款/短期投资，并剔除受限制现金（如腾讯短期存款 2,368 亿）
    const cashCore = g(bb, '现金及现金等价物', '现金及等价物') || 0;
    const cashSt = (g(bb, '短期存款', '定期存款') || 0) + (g(bb, '短期投资', '可交易金融资产') || 0);
    const cash = cashCore + cashSt;

    const capexRaw = g(cc, '购建固定资产', '购买固定资产', '资本支出', '添置物业、厂房及设备', '购买物业、厂房及设备');
    const da = g(cc, '折旧及摊销', '固定资产折旧', '折旧与摊销');
    return {
      date, year: date.slice(0, 4),
      rev, cogs, gp, op,
      pretax: g(ii, '除税前溢利', '税前利润', '持续经营税前利润'),
      tax: g(ii, '所得税', '税项'),
      ni, deductNi: null,
      rd: g(ii, '研发费用', '研究及开发费用'),
      sga, sell, admin, fin: g(ii, '融资成本', '财务费用', '利息支出'),
      intExp: g(ii, '利息支出', '融资成本'),
      da: da != null ? Math.abs(da) : null,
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
      shares: g(ii, '基本加权平均股数-普通股') || g(bb, '普通股', '股本'),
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
              rd: null, sga: null, sell: null, admin: null, fin: null, intExp: null, da: null,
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

  /* -------------------- 拆合股防御性复权 + 15× 参考价异常校验 -------------------- */
  function passesPriceSanity(rows, refPrice) {
    if (!rows || rows.length < 10) return false;
    if (!(refPrice > 0)) return true;
    const minAllow = refPrice / 15;
    const maxAllow = refPrice * 15;
    // 允许长牛股 5 年涨超 15 倍（如 NVDA），但最近 1 年内不得偏离 refPrice 超过 15 倍
    const recent = rows.slice(-260);
    for (const r of recent) {
      if (!(r.close > 0) || r.close < minAllow || r.close > maxAllow) return false;
    }
    // 末端点与实时参考价不得偏差超 15 倍
    const lastClose = rows[rows.length - 1].close;
    if (lastClose < minAllow || lastClose > maxAllow) return false;
    return true;
  }

  function applySplitGuard(rows, refPrice) {
    if (!rows || rows.length < 2) return { rows: rows || [], events: [], anchored: false };
    let out = rows.map(r => Object.assign({}, r));
    let events = [];

    // 1. 先运行全站统一 L1SplitAdjust.forwardAdjust() 检测残余未复权拆股(1:N)/合股(N:1)跳变
    if (window.L1SplitAdjust && typeof window.L1SplitAdjust.forwardAdjust === 'function') {
      const prices = out.map(r => r.close);
      const res = window.L1SplitAdjust.forwardAdjust(prices);
      if (res && res.events && res.events.length) {
        events = res.events.map(ev => ({
          date: out[ev.index] ? out[ev.index].date : '',
          type: ev.type,
          factor: ev.factor,
        }));
        for (let i = 0; i < out.length; i++) {
          const oldP = out[i].close;
          const newP = res.prices[i];
          if (oldP > 0 && newP > 0 && oldP !== newP) {
            const mult = newP / oldP;
            out[i].close = newP;
            // 若该序列已附带每股指标(来自 Live.series)，同步折算以保持估值倍数连续
            if (out[i].eps != null) out[i].eps *= mult;
            if (out[i].revps != null) out[i].revps *= mult;
            if (out[i].bps != null) out[i].bps *= mult;
            if (out[i].ntmEps != null) out[i].ntmEps *= mult;
            if (out[i].ntmRev != null) out[i].ntmRev *= mult;
          }
        }
      }
    }

    // 2. 用实时参考价锚定末端（覆盖近期刚除权/合股但 K 线接口延迟更新 1~2 日的情况）
    let anchored = false;
    const lastPx = out[out.length - 1].close;
    if (refPrice > 0 && lastPx > 0) {
      const k = refPrice / lastPx;
      // 若偏差 > 8% 且落入合理拆合股/滞后范围 (0.02 ~ 50)，整体缩放至现价口径
      if (isFinite(k) && k > 0.02 && k < 50 && Math.abs(k - 1) > 0.08) {
        anchored = true;
        out.forEach(r => {
          r.close = +(r.close * k).toFixed(4);
          if (r.eps != null) r.eps *= k;
          if (r.revps != null) r.revps *= k;
          if (r.bps != null) r.bps *= k;
          if (r.ntmEps != null) r.ntmEps *= k;
          if (r.ntmRev != null) r.ntmRev *= k;
        });
      }
    }
    return { rows: out, events, anchored };
  }

  /* -------------------- 跨市场高可靠 5 年前复权 K 线（支持翻页 + 15× 校验 + 拆合股防御） -------------------- */
  async function fetchTencentKline5Y(sym, q) {
    const targetCount = 1300;
    const tryPaged = async (ep, ktx) => {
      const all = [];
      let end = '';
      let need = targetCount;
      for (let page = 0; page < 3 && need > 0; page++) {
        const take = Math.min(640, need); // A 股 fqkline 单次上限 640，翻页补全 5 年
        const param = end ? `${ktx},day,,${end},${take},qfq` : `${ktx},day,,,${Math.min(1300, need)},qfq`;
        const url = `https://web.ifzq.gtimg.cn/appstock/app/${ep}?param=${encodeURIComponent(param)}`;
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 14000);
        let chunk = [];
        try {
          const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
          if (!r.ok) break;
          const j = await r.json();
          const data = (j && j.data) || {};
          const node = data[ktx] || data[Object.keys(data)[0]] || {};
          const arr = node.qfqday || node.day || [];
          chunk = arr.map(x => ({ date: String(x[0] || ''), close: parseFloat(x[2]) }))
            .filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x.date) && isFinite(x.close) && x.close > 0);
        } finally { clearTimeout(t); }
        if (!chunk.length) break;
        all.unshift(...chunk);
        if (all.length >= targetCount || chunk.length < 300) break;
        const nextEnd = chunk[0].date;
        if (nextEnd === end) break;
        end = nextEnd;
        need = targetCount - all.length;
      }
      const seen = new Set();
      return all.filter(r => (seen.has(r.date) ? false : (seen.add(r.date), true)))
        .sort((a, b) => (a.date < b.date ? -1 : 1));
    };

    let rows = [];
    if (sym.mkt === 'US') {
      const rawTv = (q && q.tvTicker) || '';
      const base = 'us' + sym.code;
      const cands = [];
      if (/^[A-Z.\-]+\.[A-Z]{1,2}$/.test(rawTv)) cands.push('us' + rawTv);
      [base + '.OQ', base + '.N', base + '.AM', base].forEach(c => { if (!cands.includes(c)) cands.push(c); });
      for (const ktx of cands) {
        rows = await tryPaged('usfqkline/get', ktx).catch(() => []);
        if (rows.length >= 20) break;
      }
    } else if (sym.mkt === 'HK') {
      rows = await tryPaged('hkfqkline/get', sym.tx).catch(() => []);
    } else {
      rows = await tryPaged('fqkline/get', sym.tx).catch(() => []);
    }
    if (!rows.length) return { rows: [], events: [], anchored: false };

    const refPrice = (q && q.price > 0) ? q.price : null;
    const guarded = applySplitGuard(rows, refPrice);
    if (refPrice && !passesPriceSanity(guarded.rows, refPrice)) {
      return { rows: [], events: [], anchored: false, rejectedSanity: true };
    }
    return guarded;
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

  /* -------------------- 高可靠 5 年价格 × NTM 基本面序列构建（严格拆合股校验） -------------------- */
  async function buildSeriesResilient(sym, q, fund, rep, annual, stmtCur, rates) {
    const refPrice = (q && q.price > 0) ? q.price : (fund && fund.close > 0 ? fund.close : null);

    if (sym.mkt !== 'US') {
      const ser = await Live.series(sym, q, fund, { years: 5, freq: 'd' }).catch(() => null);
      if (ser && ser.rows && ser.rows.length >= 20 && passesPriceSanity(ser.rows, refPrice)) {
        const guarded = applySplitGuard(ser.rows, refPrice);
        return {
          rows: downsampleWeekly(guarded.rows),
          periods: (ser.periods && ser.periods.length) ? ser.periods : ((rep && rep.periods) || []),
          meta: Object.assign({}, ser.meta || {}, {
            splitAudit: {
              status: (guarded.events.length || guarded.anchored) ? 'adjusted' : 'verified',
              events: guarded.events,
              anchored: guarded.anchored,
              source: sym.mkt === 'A' ? '东财日频估值(含除权因子校验)' : '腾讯前复权(含拆合股比值校验)',
            },
          }),
        };
      }
    }

    // 美股主链 & A/港兜底链：腾讯 5 年前复权 K 线（带翻页+15×校验+拆合股守卫）+ 独立财报 TTM 序列
    let kPack = await fetchTencentKline5Y(sym, q).catch(() => ({ rows: [], events: [], anchored: false }));
    if (kPack.rows.length < 20 && sym.mkt === 'US') {
      const serUs = await Live.series(sym, q, fund, { years: 5, freq: 'd' }).catch(() => null);
      if (serUs && serUs.rows && serUs.rows.length >= 20 && passesPriceSanity(serUs.rows, refPrice)) {
        const guardedUs = applySplitGuard(serUs.rows, refPrice);
        return {
          rows: downsampleWeekly(guardedUs.rows),
          periods: (serUs.periods && serUs.periods.length) ? serUs.periods : ((rep && rep.periods) || []),
          meta: Object.assign({}, serUs.meta || {}, {
            splitAudit: {
              status: (guardedUs.events.length || guardedUs.anchored) ? 'adjusted' : 'verified',
              events: guardedUs.events,
              anchored: guardedUs.anchored,
              source: '东财后复权归一化 / 新浪前复权守卫',
            },
          }),
        };
      }
    }
    const hist = downsampleWeekly(kPack.rows);
    const periods = (rep && rep.periods) || [];
    if (hist.length < 10) return { rows: [], periods, meta: { fallback: true, splitAudit: { status: 'missing', events: [] } } };

    const sharesNow = (fund && fund.mcap > 0 && (fund.close > 0 || (q && q.price > 0)))
      ? fund.mcap / (fund.close || q.price)
      : (q && q.raw && parseFloat(q.raw[45]) > 0 && q.price > 0 ? (parseFloat(q.raw[45]) * 1e8) / q.price : null);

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
      // 修复：历史 BPS 按 (r.shares / shFixed) 折算至当前股本口径，避免拆合股导致 5 年 PB 带出现断层
      let bpsAdj = r.bps;
      if (bpsAdj != null && r.shares > 0 && shFixed > 0) {
        const shRatio = r.shares / shFixed;
        if (shRatio > 0.01 && shRatio < 100 && Math.abs(shRatio - 1) > 0.08) {
          bpsAdj = bpsAdj * shRatio;
        }
      }
      return {
        eff: r.eff || r.date,
        d: r.date,
        eps: (r.np != null && sh > 0) ? convertCur(r.np / sh, c0, sym.cur, rates) : null,
        revps: (r.rev != null && sh > 0) ? convertCur(r.rev / sh, c0, sym.cur, rates) : null,
        bps: bpsAdj != null ? convertCur(bpsAdj, c0, sym.cur, rates) : null,
      };
    });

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

    return {
      rows, periods,
      meta: {
        fallback: true,
        source: 'Tencent QFQ + Eastmoney/TV',
        splitAudit: {
          status: (kPack.events.length || kPack.anchored) ? 'adjusted' : 'verified',
          events: kPack.events,
          anchored: kPack.anchored,
          source: '腾讯前复权 K 线 + L1SplitAdjust 拆合股校验',
        },
      },
    };
  }

  /* -------------------- 高可靠单季动能 + 未来两期一致预期面板 -------------------- */
  function buildQuarterlyPanelResilient(periods, fund, sym, rates) {
    if (periods && periods.length) {
      const panel = Live.periodPanel(periods, fund, sym.mkt, rates, sym.cur);
      if (panel && ((panel.list && panel.list.length) || (panel.fwd && panel.fwd.length))) return panel;
    }
    if (fund && (fund.revFq > 0 || fund.fqRev > 0 || fund.nfqRev > 0 || fund.fq != null || fund.nfq != null)) {
      const list = [];
      const fwd = [];
      if (fund.revFq > 0 || fund.epsFqActual != null) {
        list.push({ label: '最新季(实)', rev: fund.revFq || null, eps: fund.epsFqActual, yoy: null, yoyRev: null, est: false });
      }
      if (fund.fqRev > 0 || fund.fq != null) {
        fwd.push({ label: '本季', rev: fund.fqRev || null, eps: fund.fq, yoy: null, yoyRev: null, est: true });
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
  function resolveReportCurrency(sym, annual, rep, fund, rates) {
    if (sym.mkt === 'A') return 'CNY';
    const last = annual && annual.length ? annual[annual.length - 1] : null;
    if (!last) return sym.cur;
    // 若报表自身明确标示了非 HKD 的原币（如 USD / CNY），直接尊重
    if (sym.mkt === 'HK' && last.cur && last.cur !== 'HKD') return last.cur;
    if (sym.mkt === 'HK' && fund && fund.revT > 0 && rates) {
      // 优先拿同口径 TTM 营收（rep.ttm）对比 fund.revT，避免拿旧年报比新 TTM 误判高增速股币种
      const ttmRev = (rep && rep.ttm && rep.ttm.find(x => x.rev > 0)) ? rep.ttm.find(x => x.rev > 0).rev : last.rev;
      if (ttmRev > 0) {
        const ratio = fund.revT / ttmRev;
        const hkdPerCny = rates.HKD / rates.CNY;
        const hkdPerUsd = rates.HKD / rates.USD;
        if (Math.abs(ratio - 1) < 0.05) return 'HKD';
        if (Math.abs(ratio / hkdPerCny - 1) < 0.10) return 'CNY';
        if (Math.abs(ratio / hkdPerUsd - 1) < 0.10) return 'USD';
      }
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

  function detectFinancialSector(fund, lastRow) {
    const s = ((fund && fund.sector) || '') + ' ' + ((fund && fund.industry) || '');
    if (/financ|bank|insur|broker|capital|银行|保险|证券|金融/i.test(s)) return true;
    if (lastRow && lastRow.cogs == null && lastRow.ta > 0 && lastRow.liab != null && (lastRow.liab / lastRow.ta) > 0.80) return true;
    return false;
  }

  /* -------------------- 衍生指标、平均口径杜邦、ROIC、EBITDA、CCC 与 F-Score -------------------- */
  function computeMetrics(sym, q, fund, annual, stmtCur, rates) {
    const mp = MARKET_PARAMS[sym.mkt] || MARKET_PARAMS.A;
    const src = annual || [];
    const rows = src.map((r, idx) => {
      const p = idx > 0 ? src[idx - 1] : null;
      const eqAvg = p ? avg2(r.eq, p.eq) : r.eq;
      const taAvg = p ? avg2(r.ta, p.ta) : r.ta;
      const arAvg = p ? avg2(r.ar, p.ar) : r.ar;
      const invAvg = p ? avg2(r.inv, p.inv) : r.inv;
      const apAvg = p ? avg2(r.ap, p.ap) : r.ap;

      const gm = div(r.gp, r.rev) != null ? div(r.gp, r.rev) * 100 : null;
      const om = div(r.op, r.rev) != null ? div(r.op, r.rev) * 100 : null;
      const nm = div(r.ni, r.rev) != null ? div(r.ni, r.rev) * 100 : null;
      const rdR = div(r.rd, r.rev) != null ? div(r.rd, r.rev) * 100 : null;
      const sgaR = div(r.sga, r.rev) != null ? div(r.sga, r.rev) * 100 : null;
      const roe = div(r.ni, eqAvg) != null ? div(r.ni, eqAvg) * 100 : null;
      const roa = div(r.ni, taAvg) != null ? div(r.ni, taAvg) * 100 : null;
      const at = div(r.rev, taAvg);
      const em = div(taAvg, eqAvg);

      const effTax = (r.pretax > 0 && r.tax != null && r.tax >= 0) ? clamp(r.tax / r.pretax, 0.05, 0.35) : mp.tax;
      const nopat = r.op != null ? r.op * (1 - effTax) : (r.ni != null ? r.ni : null);
      const calcIC = row => {
        if (!row) return null;
        const eqBase = row.totalEq || row.eq;
        if (eqBase == null) return null;
        return Math.max(eqBase + (row.debt || 0) - Math.max(0, (row.cash || 0) - (row.rev || 0) * 0.02), eqBase * 0.5);
      };
      const icCur = calcIC(r);
      const icPrev = calcIC(p);
      const ic = p ? avg2(icCur, icPrev) : icCur;
      const roic = (nopat != null && ic > 0) ? clamp(nopat / ic * 100, -60, 120) : null;

      const ebitda = (r.op != null && r.da != null) ? (r.op + r.da) : null;
      const intCov = (r.op != null && r.intExp != null && Math.abs(r.intExp) > 0) ? clamp(r.op / Math.abs(r.intExp), -20, 200) : null;

      const fcf = (r.cfo != null && r.capex != null) ? (r.cfo - r.capex) : (r.cfo != null ? r.cfo : null);
      const fcfMargin = div(fcf, r.rev) != null ? div(fcf, r.rev) * 100 : null;
      const ocfToNi = (r.cfo != null && r.ni > 0) ? r.cfo / r.ni : null;
      const capexRatio = div(r.capex, r.rev) != null ? div(r.capex, r.rev) * 100 : null;

      const dso = (arAvg != null && r.rev > 0) ? arAvg / r.rev * 365 : null;
      const dio = (invAvg != null && r.cogs > 0) ? invAvg / r.cogs * 365 : null;
      const dpo = (apAvg != null && r.cogs > 0) ? apAvg / r.cogs * 365 : null;
      const ccc = (dso != null && dio != null && dpo != null) ? (dso + dio - dpo) : null;

      const debtToAsset = div(r.liab, r.ta) != null ? div(r.liab, r.ta) * 100 : null;
      const curRatio = div(r.ca, r.cl);
      const quickRatio = (r.ca != null && r.cl > 0) ? (r.ca - (r.inv || 0)) / r.cl : null;
      const netCash = (r.cash != null) ? (r.cash - (r.debt || 0)) : null;
      const accrual = (r.ni != null && r.cfo != null && taAvg > 0) ? (r.ni - r.cfo) / taAvg : null;
      const gwRatio = (r.goodwill != null && r.eq > 0) ? r.goodwill / r.eq * 100 : null;
      const payoutRatio = (r.divPaid > 0 && r.ni > 0) ? clamp(r.divPaid / r.ni, 0, 1.5) : null;

      return Object.assign({}, r, {
        gm, om, nm, rdR, sgaR, roe, roa, at, em, effTax, nopat, ic, roic,
        ebitda, intCov, fcf, fcfMargin, ocfToNi, capexRatio, dso, dio, dpo, ccc,
        debtToAsset, curRatio, quickRatio, netCash, accrual, gwRatio, payoutRatio,
      });
    });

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
    const isFinancial = detectFinancialSector(fund, last);

    const revCagr = (last && first && first.rev > 0 && last.rev > 0 && spanY)
      ? (Math.pow(last.rev / first.rev, 1 / spanY) - 1) * 100 : null;
    const niCagr = (last && first && first.ni > 0 && last.ni > 0 && spanY)
      ? (Math.pow(last.ni / first.ni, 1 / spanY) - 1) * 100 : null;

    const ref3 = rows.length >= 3 ? rows[rows.length - 3] : prev;
    const gmDelta = (last && ref3 && last.gm != null && ref3.gm != null) ? (last.gm - ref3.gm) : null;

    // Piotroski F-Score (0-9) 完整九项检验（修复 F7 缺数据默认通过的问题）
    const fChecks = [];
    if (last) {
      const addF = (code, label, pass, detail) => fChecks.push({ code, label, pass: !!pass, known: pass != null, detail });
      addF('F1', 'ROA 为正', last.roa != null ? last.roa > 0 : null, last.roa != null ? `ROA ${last.roa.toFixed(1)}%` : '缺数据');
      addF('F2', '经营现金流为正', last.cfo != null ? last.cfo > 0 : null, last.cfo != null ? `OCF ${(last.cfo / 1e8).toFixed(1)}亿` : '缺数据');
      addF('F3', 'ROA 同比改善', (prev && last.roa != null && prev.roa != null) ? last.roa > prev.roa : null, prev && last.roa != null && prev.roa != null ? `${prev.roa.toFixed(1)}% → ${last.roa.toFixed(1)}%` : '缺上期');
      addF('F4', '盈余现金质量 (OCF > NI)', (last.cfo != null && last.ni != null) ? last.cfo > last.ni : null, last.ocfToNi != null ? `收现比 ${last.ocfToNi.toFixed(2)}×` : '缺数据');
      addF('F5', '长期杠杆率下降', (prev && last.ta > 0 && prev.ta > 0) ? (last.ltDebt / last.ta) <= (prev.ltDebt / prev.ta) + 0.005 : null, prev && last.ta > 0 ? `长债/资产 ${(last.ltDebt / last.ta * 100).toFixed(1)}%` : '缺上期');
      addF('F6', '流动比率改善', (prev && last.curRatio != null && prev.curRatio != null) ? last.curRatio >= prev.curRatio - 0.02 : null, last.curRatio != null ? `流动比率 ${last.curRatio.toFixed(2)}×` : '缺数据');
      const f7Known = (prev && last.shares > 0 && prev.shares > 0);
      // 若股本变动恰好为整数倍（拆股/送转），视为非稀释性股本变动
      const shChg = f7Known ? last.shares / prev.shares : null;
      const isPureSplit = shChg != null && [1.2, 1.3, 1.4, 1.5, 2, 3, 4, 5, 10].some(n => Math.abs(shChg - n) / n < 0.015);
      addF('F7', '未大幅稀释股本', f7Known ? (shChg <= 1.02 || isPureSplit) : null, f7Known ? (isPureSplit ? `拆股/送转 ${shChg.toFixed(2)}×` : `股本变动 ${((shChg - 1) * 100).toFixed(1)}%`) : '缺股本明细');
      addF('F8', '毛利率同比改善', (prev && last.gm != null && prev.gm != null) ? last.gm >= prev.gm - 0.1 : null, (prev && last.gm != null && prev.gm != null) ? `${prev.gm.toFixed(1)}% → ${last.gm.toFixed(1)}%` : '缺上期');
      addF('F9', '总资产周转率改善', (prev && last.at != null && prev.at != null) ? last.at >= prev.at - 0.01 : null, (prev && last.at != null && prev.at != null) ? `${prev.at.toFixed(2)}× → ${last.at.toFixed(2)}×` : '缺上期');
    }
    const fKnown = fChecks.filter(x => x.known);
    const fScore = fKnown.length >= 5 ? fChecks.filter(x => x.pass).length : null;

    const mcapQuote = (fund && fund.mcap > 0) ? fund.mcap
      : (q && q.raw && parseFloat(q.raw[45]) > 0 ? parseFloat(q.raw[45]) * 1e8 : null);
    const fcfQuote = last && last.fcf != null ? convertCur(last.fcf, stmtCur, sym.cur, rates) : null;
    const fcfYield = (fcfQuote != null && mcapQuote > 0) ? (fcfQuote / mcapQuote * 100) : null;
    const netCashQuote = last && last.netCash != null ? convertCur(last.netCash, stmtCur, sym.cur, rates) : null;
    const revQuote = last && last.rev > 0 ? convertCur(last.rev, stmtCur, sym.cur, rates) : null;
    const ebitdaQuote = last && last.ebitda > 0 ? convertCur(last.ebitda, stmtCur, sym.cur, rates) : null;
    const evQuote = (mcapQuote > 0 && !isFinancial) ? Math.max(mcapQuote * 0.1, mcapQuote - (netCashQuote || 0)) : null;
    const evToEbitda = (evQuote > 0 && ebitdaQuote > 0) ? clamp(evQuote / ebitdaQuote, 0.5, 120) : null;
    const evToSales = (evQuote > 0 && revQuote > 0) ? clamp(evQuote / revQuote, 0.1, 80) : null;

    const opLev = (last && last.revYoy != null && Math.abs(last.revYoy) >= 2 && last.opYoy != null)
      ? clamp(last.opYoy / last.revYoy, -5, 8) : null;

    const roeNow = (last && last.roe != null) ? last.roe : (fund && fund.roe != null ? fund.roe : null);
    const roicNow = (!isFinancial && last) ? last.roic : null;
    const waccPct = mp.wacc * 100;
    const kePct = (mp.wacc + 0.008) * 100;
    const sgr = (roeNow != null && last && last.payoutRatio != null)
      ? clamp(roeNow * (1 - Math.min(1, last.payoutRatio)), -30, 40) : null;

    return {
      rows, last, prev, stmtCur, spanY, isFinancial,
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
      roicSpread: roicNow != null ? (roicNow - waccPct) : (isFinancial && roeNow != null ? (roeNow - kePct) : null),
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
      intCov: last ? last.intCov : null,
      ebitda: last ? last.ebitda : null,
      evQuote, evToEbitda, evToSales, sgr,
      mcapQuote,
      fScore, fChecks, fKnownCount: fKnown.length,
      dy: fund && fund.dy != null ? fund.dy : null,
    };
  }

  /* -------------------- 五方法交叉估值核（无杠杆 FCFF DCF + 金融股 FCFE 适配） -------------------- */
  function runValuation(sym, q, fund, bands, m, peers, rates, override) {
    const mp = MARKET_PARAMS[sym.mkt] || MARKET_PARAMS.A;
    const price = (q && q.price > 0) ? q.price : (fund && fund.close > 0 ? fund.close : null);
    const shares = (m.mcapQuote > 0 && price > 0) ? m.mcapQuote / price : null;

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
      if (m.isFinancial) return 0.70; // 金融股按可分配股权现金流比率
      if (m.last && m.last.fcf > 0 && m.last.nopat > 0) return clamp(m.last.fcf / m.last.nopat, 0.45, 1.15);
      if (m.last && m.last.fcf > 0 && m.last.ni > 0) return clamp(m.last.fcf / m.last.ni, 0.45, 1.15);
      if (m.last && m.last.cfo > 0 && m.last.ni > 0) return clamp(m.last.cfo / m.last.ni * 0.65, 0.45, 1.05);
      return 0.78;
    })();
    const fcfConv = (override && override.fcfConv != null) ? override.fcfConv : fcfConvDefault;

    // 修复：严格以 TTM / LTM (Year 0) 作为 DCF 折现起点，避免拿 fyEps (Year 1) 再乘 (1+g) 导致首年重复增长！
    const epsTtm = (fund && fund.epsT > 0) ? fund.epsT
      : (m.last && m.last.ni > 0 && shares ? convertCur(m.last.ni, m.stmtCur, sym.cur, rates) / shares : null);
    const epsFwd = (fund && fund.fyEps > 0) ? fund.fyEps : epsTtm;
    const niTtmQuote = (epsTtm > 0 && shares > 0) ? epsTtm * shares
      : (m.last && m.last.ni > 0 ? convertCur(m.last.ni, m.stmtCur, sym.cur, rates) : null);
    const nopatQuote = (!m.isFinancial && m.last && m.last.nopat > 0)
      ? convertCur(m.last.nopat, m.stmtCur, sym.cur, rates)
      : niTtmQuote;
    const netCashQuote = m.isFinancial ? 0 : (m.netCashQuote || 0);

    // --- 方法 1：三情景两阶段 DCF（非金融用无杠杆 FCFF @ WACC + 净现金；金融用 FCFE @ Ke）---
    function dcfPerShare(gRate, disc, gInf, conv) {
      const baseFlow = m.isFinancial ? niTtmQuote : nopatQuote;
      const effDisc = m.isFinancial ? (disc + 0.008) : disc;
      if (!(baseFlow > 0) || !(shares > 0) || effDisc <= gInf + 0.01) return null;
      let pv = 0;
      let curFlow = baseFlow;
      for (let t = 1; t <= 5; t++) {
        // 增速从 gRate 逐年向永续增长率 gInf 线性衰减，避免机械外推
        const gt = gRate + (gInf - gRate) * ((t - 1) / 6);
        curFlow *= (1 + gt);
        const cf = curFlow * conv;
        pv += cf / Math.pow(1 + effDisc, t);
      }
      const tvCf = curFlow * (1 + gInf) * Math.min(1.0, conv + 0.06);
      const tv = tvCf / (effDisc - gInf);
      const pvTv = tv / Math.pow(1 + effDisc, 5);
      const eqVal = pv + pvTv + netCashQuote;
      return eqVal > 0 ? eqVal / shares : null;
    }

    const dcfBear = dcfPerShare(Math.max(0.0, g5 * 0.60), wacc + 0.010, Math.max(0.015, gTerm - 0.005), Math.max(0.45, fcfConv * 0.90));
    const dcfBase = dcfPerShare(g5, wacc, gTerm, fcfConv);
    const dcfBull = dcfPerShare(Math.min(0.35, g5 * 1.30 + 0.02), Math.max(0.065, wacc - 0.008), Math.min(0.04, gTerm + 0.005), Math.min(1.15, fcfConv * 1.08));
    const dcfWeighted = (dcfBear && dcfBase && dcfBull) ? (dcfBear * 0.25 + dcfBase * 0.50 + dcfBull * 0.25) : dcfBase;

    const waccSteps = [-0.015, -0.0075, 0, 0.0075, 0.015].map(d => +(wacc + d).toFixed(4));
    const gSteps = [-0.010, -0.005, 0, 0.005, 0.010].map(d => Math.max(0.01, +(gTerm + d).toFixed(4)));
    const matrix = waccSteps.map(w => gSteps.map(gt => dcfPerShare(g5, w, gt, fcfConv)));

    // --- 方法 2：零增长盈利能力价值 (EPV) & PVGO ---
    const epvDisc = m.isFinancial ? (wacc + 0.008) : wacc;
    const epvPerShare = (nopatQuote > 0 && shares > 0 && epvDisc > 0)
      ? ((nopatQuote / epvDisc) + netCashQuote) / shares : null;
    const pvgo = (epvPerShare != null && price > 0) ? ((price - epvPerShare) / price * 100) : null;

    // --- 方法 3：近 5 年 NTM PE 历史分位带 (P25 / P50 / P75) ---
    const bpe = bands && bands.ntmPe;
    const bpb = bands && bands.pb;
    const bpsBand = bands && bands.ntmPs;
    const ntmEps = (bpe && bpe.cur > 0 && price > 0) ? price / bpe.cur : epsFwd;
    const histLow  = (bpe && bpe.p25 > 0 && ntmEps > 0) ? bpe.p25 * ntmEps : null;
    const histMid  = (bpe && bpe.p50 > 0 && ntmEps > 0) ? bpe.p50 * ntmEps : null;
    const histHigh = (bpe && bpe.p75 > 0 && ntmEps > 0) ? bpe.p75 * ntmEps : null;

    // --- 方法 4：合理 PB-ROE (Gordon Growth) ---
    const roeDec = m.roe != null ? clamp(m.roe / 100, 0.02, 0.40) : null;
    const bvps = (fund && fund.bvps > 0) ? fund.bvps : (bpb && bpb.cur > 0 && price > 0 ? price / bpb.cur : null);
    const ke = wacc + 0.008;
    const jPb = (roeDec != null && ke > gTerm + 0.01) ? clamp((roeDec - gTerm) / (ke - gTerm), 0.4, 12) : null;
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

    const anchors = [dcfWeighted, histMid, justifiedVal, peerMidVal, tpMean].filter(v => v != null && isFinite(v) && v > 0);
    anchors.sort((a, b) => a - b);
    const compMid = anchors.length ? anchors[Math.floor(anchors.length / 2)] : dcfWeighted;
    const lows = [dcfBear, histLow, epvPerShare, peerLowVal, tpLow].filter(v => v != null && isFinite(v) && v > 0).sort((a, b) => a - b);
    const highs = [dcfBull, histHigh, peerHighVal, tpHigh].filter(v => v != null && isFinite(v) && v > 0).sort((a, b) => a - b);
    const compLow = lows.length ? lows[Math.floor(lows.length / 2)] : (compMid ? compMid * 0.8 : null);
    const compHigh = highs.length ? highs[Math.floor(highs.length / 2)] : (compMid ? compMid * 1.2 : null);
    const compUpside = (compMid > 0 && price > 0) ? (compMid / price - 1) * 100 : null;

    const curPe = bpe ? bpe.cur : (fund && fund.peT ? fund.peT : (price && epsFwd > 0 ? price / epsFwd : null));
    const peg = (curPe > 0 && impliedGrowth > 1) ? clamp(curPe / impliedGrowth, 0.1, 15) : null;

    return {
      price, shares, wacc, g5, gTerm, fcfConv, dcfMode: m.isFinancial ? 'FCFE @ Ke' : 'FCFF @ WACC',
      baseG5Default, fcfConvDefault, impliedGrowth, peg,
      dcfBear, dcfBase, dcfBull, dcfWeighted,
      waccSteps, gSteps, matrix,
      epvPerShare, pvgo,
      curPe,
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

  /* -------------------- 行业自适应六维机构基本面量化评分 (0–100) -------------------- */
  function computeScore(m, val, revData, crossMod) {
    let availableSignals = 0;
    const totalSignals = 12;
    const has = v => { if (v != null && isFinite(v)) { availableSignals++; return true; } return false; };

    // 1. 成长动能 (20%)：历史营收/净利 CAGR + 最新增速 + 一致预期 NTM 增速
    let sGrowth = 52;
    const gNotes = [];
    if (has(m.revCagr)) {
      sGrowth = clamp(46 + m.revCagr * 1.7, 15, 94);
      gNotes.push(`营收CAGR ${m.revCagr.toFixed(1)}%`);
    }
    if (has(m.niCagr)) {
      sGrowth = clamp(sGrowth * 0.65 + clamp(46 + m.niCagr * 1.4, 15, 95) * 0.35, 15, 95);
      gNotes.push(`净利CAGR ${m.niCagr.toFixed(1)}%`);
    }
    if (has(val.impliedGrowth)) {
      sGrowth = clamp(sGrowth * 0.58 + clamp(48 + val.impliedGrowth * 1.45, 15, 96) * 0.42, 15, 96);
      gNotes.push(`NTM预期 ${val.impliedGrowth.toFixed(1)}%`);
    }

    // 2. 盈利护城河 (20%)：经济利差 (ROIC−WACC / 金融股 ROE−Ke) + 毛利率趋势
    let sProfit = 52;
    const pNotes = [];
    if (has(m.roicSpread)) {
      sProfit = clamp(54 + m.roicSpread * 2.6, 15, 96);
      pNotes.push(`${m.isFinancial ? 'ROE−Ke' : 'ROIC−WACC'} ${m.roicSpread >= 0 ? '+' : ''}${m.roicSpread.toFixed(1)}pct`);
    } else if (has(m.roe)) {
      sProfit = clamp(38 + m.roe * 2.1, 15, 95);
      pNotes.push(`ROE ${m.roe.toFixed(1)}%`);
    }
    if (has(m.gmDelta)) {
      sProfit = clamp(sProfit + clamp(m.gmDelta * 1.8, -8, 8), 15, 98);
      pNotes.push(`3年毛利变动 ${m.gmDelta >= 0 ? '+' : ''}${m.gmDelta.toFixed(1)}pct`);
    }

    // 3. 现金造血与股东回报 (20%)：收现比 + FCF 利润率 + FCF 收益率 + 股息率（金融股切换股息率+ROE稳健度）
    let sCash = 52;
    const cNotes = [];
    if (m.isFinancial) {
      if (has(m.dy)) {
        sCash = clamp(45 + m.dy * 7.5, 25, 94);
        cNotes.push(`股息率 ${m.dy.toFixed(2)}%`);
      }
      if (m.roe != null) {
        sCash = clamp(sCash * 0.65 + clamp(40 + m.roe * 2.5, 20, 92) * 0.35, 20, 95);
        cNotes.push(`金融ROE ${m.roe.toFixed(1)}%`);
      }
    } else {
      if (has(m.ocfToNi)) {
        sCash = clamp(40 + Math.min(1.5, Math.max(0, m.ocfToNi)) * 34, 15, 92);
        cNotes.push(`收现比 ${m.ocfToNi.toFixed(2)}×`);
      }
      if (has(m.fcfMargin)) {
        sCash = clamp(sCash * 0.60 + clamp(48 + m.fcfMargin * 2.1, 15, 95) * 0.40, 15, 95);
        cNotes.push(`FCF率 ${m.fcfMargin.toFixed(1)}%`);
      }
      if (m.fcfYield != null && m.fcfYield > 0) {
        sCash = clamp(sCash + clamp((m.fcfYield - 3) * 1.4, -4, 8), 15, 98);
        cNotes.push(`FCF Yield ${m.fcfYield.toFixed(1)}%`);
      }
      if (m.dy != null && m.dy >= 2) {
        sCash = clamp(sCash + Math.min(5, (m.dy - 1.5) * 1.2), 15, 98);
        cNotes.push(`股息率 ${m.dy.toFixed(1)}%`);
      }
    }

    // 4. 财务堡垒与排雷 (15%)：F-Score + 应计比率 + 商誉风险 + 净现金（金融股豁免高负债率惩罚）
    let sFortress = 56;
    const fNotes = [];
    if (has(m.fScore)) {
      sFortress = clamp(24 + m.fScore * 8.0, 20, 95);
      fNotes.push(`F-Score ${m.fScore}/9`);
    }
    if (!m.isFinancial) {
      if (m.debtToAsset != null && m.debtToAsset > 72) {
        sFortress = Math.max(18, sFortress - 10);
        fNotes.push(`高负债 ${m.debtToAsset.toFixed(0)}%`);
      }
      if (m.netCash != null && m.netCash > 0) {
        sFortress = Math.min(98, sFortress + 5);
        fNotes.push('净现金');
      }
    } else {
      fNotes.push('金融杠杆豁免');
    }
    if (has(m.accrualRatio) && m.accrualRatio > 0.06) {
      sFortress = Math.max(18, sFortress - 8);
      fNotes.push(`高应计 ${(m.accrualRatio * 100).toFixed(1)}%`);
    }
    if (m.goodwillToEq != null && m.goodwillToEq > 25) {
      sFortress = Math.max(18, sFortress - 6);
      fNotes.push(`商誉/净资产 ${m.goodwillToEq.toFixed(0)}%`);
    }

    // 5. 估值安全边际 (15%)：多方法综合空间 + 5 年分位 + PVGO 泡沫约束
    let sVal = 52;
    const vNotes = [];
    if (has(val.compUpside)) {
      sVal = clamp(54 + val.compUpside * 1.15, 15, 94);
      vNotes.push(`综合空间 ${val.compUpside >= 0 ? '+' : ''}${val.compUpside.toFixed(1)}%`);
    }
    const pctAnchor = m.isFinancial && val.pbPct != null ? val.pbPct : val.pePct;
    if (has(pctAnchor)) {
      sVal = clamp(sVal * 0.58 + (100 - pctAnchor) * 0.42, 15, 96);
      vNotes.push(`5年分位 ${pctAnchor}%`);
    }
    if (val.pvgo != null && val.pvgo > 70) {
      sVal = Math.max(15, sVal - 6);
      vNotes.push(`高PVGO ${val.pvgo.toFixed(0)}%`);
    }

    // 6. 预期动能与修正 (10%)：优先使用 3Y PIT revisions.json + Live.revisions（杜绝用 tpMean/price 重复计分！）
    let sRev = 54;
    const rNotes = [];
    const rev3 = crossMod && crossMod.revision3y;
    if (revData && revData.breadth && revData.breadth.net != null) {
      has(revData.breadth.net);
      sRev = clamp(56 + revData.breadth.net * 32 + clamp((revData.magnitude || 0) * 1.2, -10, 10), 18, 95);
      rNotes.push(`广度净值 ${(revData.breadth.net * 100).toFixed(0)}%`);
    } else if (rev3 && (rev3.rev_90d != null || rev3.rev_30d != null || rev3.score != null)) {
      const rv = rev3.rev_90d != null ? rev3.rev_90d : rev3.rev_30d;
      if (rv != null) {
        has(rv);
        sRev = clamp(55 + rv * 2.2, 18, 95);
        rNotes.push(`PIT预期修正 ${rv >= 0 ? '+' : ''}${rv.toFixed(1)}%`);
      } else if (rev3.score != null) {
        has(rev3.score);
        sRev = clamp(rev3.score, 18, 95);
        rNotes.push(`修正得分 ${Math.round(rev3.score)}`);
      }
    } else if (m.opLev != null) {
      // 无外部研报修正数据时，用内生经营杠杆 + 单季盈利加速替代，不重复计算目标价空间
      sRev = clamp(52 + clamp(m.opLev, -2, 3) * 8, 25, 85);
      rNotes.push(`内生经营杠杆 ${m.opLev.toFixed(2)}×`);
    } else {
      rNotes.push('缺修正序列·中性基准');
    }

    const total = Math.round(
      sGrowth * 0.20 + sProfit * 0.20 + sCash * 0.20 + sFortress * 0.15 + sVal * 0.15 + sRev * 0.10
    );
    const completeness = Math.round(clamp(availableSignals / totalSignals, 0, 1) * 100);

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
      total, verdict, cls, completeness,
      mode: m.isFinancial ? '金融机构适配口径' : '通用企业口径',
      dims: [
        { k: 'growth',   name: '成长动能', w: 20, v: Math.round(sGrowth),   note: gNotes.join(' · ') || '基础中性' },
        { k: 'profit',   name: '盈利护城河', w: 20, v: Math.round(sProfit), note: pNotes.join(' · ') || '基础中性' },
        { k: 'cash',     name: '现金造血', w: 20, v: Math.round(sCash),     note: cNotes.join(' · ') || '基础中性' },
        { k: 'fortress', name: '财务堡垒', w: 15, v: Math.round(sFortress), note: fNotes.join(' · ') || '基础中性' },
        { k: 'val',      name: '估值安全', w: 15, v: Math.round(sVal),      note: vNotes.join(' · ') || '基础中性' },
        { k: 'revision', name: '预期动能', w: 10, v: Math.round(sRev),      note: rNotes.join(' · ') || '基础中性' },
      ],
    };
  }

  /* -------------------- 主入口：并行拉取 + 全量深度分析 -------------------- */
  async function analyze(rawTicker, onProgress) {
    const step = msg => { if (typeof onProgress === 'function') onProgress(msg); };
    // 先尝试预热 1,501 统一股票池以支持全市场中文简称检索
    const storesPromise = loadCrossModuleStores().then(st => {
      if (st && st.univ && !_univList.length) indexUniverse(st.univ);
      return st;
    });
    const stores = await storesPromise.catch(() => null);

    const sym = parseTicker(rawTicker);
    if (!sym || sym.kind === 'index') {
      throw new Error('请输入有效的 A股 / 港股 / 美股个股代码或简称（如 002475、00700、NVDA）');
    }
    const dossier = DeepDossiers.find(sym);
    step(`正在解析 ${sym.code}（${MARKET_PARAMS[sym.mkt].label}）并抓取实时行情、L1 汇率与一致预期…`);

    const [q, rates] = await Promise.all([
      Live.quote(sym).catch(() => null),
      getUnifiedRates(),
    ]);
    if (!q && !dossier) throw new Error(`未获取到 ${sym.code} 的行情数据，请确认代码是否正确`);

    step(`正在并行拉取 ${q && q.name ? q.name : sym.code} 三大财务报表、5年复权估值带、分部结构与同业横截面…`);
    const fund = await Live.fundamentals(sym, q).catch(() => null);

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

    const stmtCur = resolveReportCurrency(sym, annual, rep, fund, rates);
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
      // 过滤港股人民币双柜台代码 (8xxxx)，并将同业 netDebt 统一换算至目标币种
      peers.list = peers.list
        .filter(x => !/^HKEX:8\d{4}$/.test(String(x.tv || '')))
        .map(x => Object.assign({}, x, {
          netDebtQuote: x.netDebt != null ? convertCur(x.netDebt, x.ccy || sym.cur, sym.cur, rates) : null,
        }));
    }

    const crossMod = lookupCrossModule(stores, sym);
    const val = runValuation(sym, q, fund, bands, m, peers, rates);
    const score = computeScore(m, val, revData, crossMod);
    const name = (q && q.name) || (profile && profile.name) || (dossier && '立讯精密') || sym.code;
    const qual = DeepDossiers.buildAutoQualitative({ sym, name, m, val, score, fund, dossier });

    return {
      sym, name, q, fund, rates, ser, bands, qPanel,
      annual, stmtCur, usedFallback,
      segments: finalSegments, profile, peers, revData, crossMod,
      m, val, score, qual, dossier,
      mp: MARKET_PARAMS[sym.mkt],
      generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
    };
  }

  /* -------------------- 导出：Markdown 研报 & CSV -------------------- */
  function buildMarkdown(res) {
    const { sym, name, mp, m, val, score, qual } = res;
    const f1 = v => (v != null && isFinite(v)) ? v.toFixed(1) : '—';
    const f2 = v => (v != null && isFinite(v)) ? v.toFixed(2) : '—';
    const lines = [
      `# ${name} (${sym.code}) · 机构级八维深度基本面研究报告`,
      ``,
      `- **市场 / 币种**：${mp.label} / ${sym.cur}（财报原币：${m.stmtCur} · 评分口径：${score.mode} · 完整度 ${score.completeness}%）`,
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
      `| ROE / ROIC (平均口径) | ${f1(m.roe)}% / ${f1(m.roic)}% | 经济利差 | ${f1(m.roicSpread)}pct |`,
      `| 净利收现比 (OCF/NI) | ${f2(m.ocfToNi)}× | FCF 利润率 / 收益率 | ${f1(m.fcfMargin)}% / ${f1(m.fcfYield)}% |`,
      `| EV/EBITDA / PEG | ${f1(m.evToEbitda)}× / ${f2(val.peg)}× | Piotroski F-Score | ${m.fScore != null ? m.fScore + '/9' : '—'} |`,
      `| NTM PE (5年分位) | ${f1(val.curPe)}× (${val.pePct != null ? val.pePct + '%' : '—'}) | 零增长 EPV / PVGO | ${mp.sym}${f2(val.epvPerShare)} / ${f1(val.pvgo)}% |`,
      ``,
      `## 三、六维基本面评分明细`,
      ...score.dims.map(d => `- **${d.name} (${d.w}%)**：${d.v}/100（${d.note}）`),
      ``,
      `## 四、市场预期差 (Variant Perception)`,
      ...qual.variantPerception.map((v, idx) => `${idx + 1}. **市场共识**：${v.consensus}\n   **深度预期差**：${v.variant}`),
      ``,
      `## 五、核心催化剂与下行风险`,
      `### 催化剂`,
      ...qual.catalysts.map(c => `- [${c.window} · 影响:${c.impact}] **${c.title}**：${c.desc}`),
      `### 核心风险`,
      ...qual.risks.map(r => `- [级别:${r.level}] **${r.title}**：${r.desc}`),
      ``,
      `## 六、可证伪观察清单 (Falsification KPIs)`,
      ...qual.falsification.map(f => `- **${f.metric}**（证伪阈值：${f.threshold}）：${f.meaning}`),
      ``,
      `> 免责声明：本报告基于公开市场与财报数据在本地计算生成，仅供投研参考，不构成任何证券买卖建议。`,
    ];
    return lines.join('\n');
  }

  function buildCSV(res) {
    const header = ['年份', '营业收入(亿)', '归母净利润(亿)', '毛利率(%)', '营业利润率(%)', '净利率(%)', '研发费用率(%)', 'ROE(%)', 'ROIC(%)', 'EBITDA(亿)', '经营现金流(亿)', '资本开支(亿)', '自由现金流(亿)', '收现比(x)', '资产负债率(%)', 'CCC(天)'];
    const fmt = (v, d = 2) => (v != null && isFinite(v)) ? Number(v).toFixed(d) : '';
    const rows = res.m.rows.map(r => [
      r.year,
      fmt(r.rev != null ? r.rev / 1e8 : null),
      fmt(r.ni != null ? r.ni / 1e8 : null),
      fmt(r.gm, 1), fmt(r.om, 1), fmt(r.nm, 1), fmt(r.rdR, 1),
      fmt(r.roe, 1), fmt(r.roic, 1),
      fmt(r.ebitda != null ? r.ebitda / 1e8 : null),
      fmt(r.cfo != null ? r.cfo / 1e8 : null),
      fmt(r.capex != null ? r.capex / 1e8 : null),
      fmt(r.fcf != null ? r.fcf / 1e8 : null),
      fmt(r.ocfToNi, 2), fmt(r.debtToAsset, 1), fmt(r.ccc, 0),
    ].join(','));
    return '\uFEFF' + [header.join(','), ...rows].join('\n');
  }

  return {
    analyze, runValuation, parseTicker, buildMarkdown, buildCSV,
    loadCrossModuleStores, indexUniverse, clearMemoryCache,
    MARKET_PARAMS, convertCur,
  };
})();
