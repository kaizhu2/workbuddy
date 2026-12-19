/* 事件驱动股价分析 - 交互逻辑 */
(function () {
  "use strict";
  const D = window.EVENT_DATA;

  // ---------- 分片按需加载器 (events/data/shards/*.json) ----------
  const _SHARD_COUNT = D.shardCount || 64;
  const _loadedEvShards = {};
  const _loadedMktShards = {};
  function _evShardId(code) {
    const s = String(code || '');
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h + s.charCodeAt(i) * (i + 1)) % _SHARD_COUNT;
    return h.toString(16).padStart(2, '0');
  }
  async function ensureStockEvents(code) {
    if (!D.sharded || !code) return;
    if (!D.events) D.events = {};
    if (D.events[code]) return;
    const sid = _evShardId(code);
    if (!_loadedEvShards[sid]) {
      const url = `./data/shards/ev_${sid}.json?_v=${encodeURIComponent(D.asof || '1')}`;
      _loadedEvShards[sid] = (window.WBFetch && WBFetch.fetchJSON
        ? WBFetch.fetchJSON([url], { cacheKey: 'ev_shard_' + sid + '_' + (D.asof || ''), timeoutMs: 15000 })
        : fetch(url).then(r => r.json())
      ).then(chunk => {
        if (chunk && typeof chunk === 'object') Object.assign(D.events, chunk);
      }).catch(() => {});
    }
    await _loadedEvShards[sid];
  }
  async function ensureMarketCurves(mk) {
    if (!D.sharded || !mk || mk === 'all') return;
    if (!D.curvesByMkt) D.curvesByMkt = {};
    if (D.curvesByMkt[mk]) return;
    if (!_loadedMktShards[mk]) {
      const url = `./data/shards/curves_${mk}.json?_v=${encodeURIComponent(D.asof || '1')}`;
      _loadedMktShards[mk] = (window.WBFetch && WBFetch.fetchJSON
        ? WBFetch.fetchJSON([url], { cacheKey: 'ev_cbm_' + mk + '_' + (D.asof || ''), timeoutMs: 15000 })
        : fetch(url).then(r => r.json())
      ).then(chunk => {
        if (chunk && typeof chunk === 'object') D.curvesByMkt[mk] = chunk;
      }).catch(() => {});
    }
    await _loadedMktShards[mk];
  }

  const $ = id => document.getElementById(id);
  if (!D) { console.error('data not loaded'); return; }

  const UP = window.WB.upColor(), DOWN = window.WB.downColor(), BLUE = '#2b5f8a', PURPLE = '#5b4a8a', GOLD = '#a9812f';
  const MKT_NAME = { a: 'A股', hk: '港股', us: '美股' };
  const fmt = (v, d = 1) => (v == null || isNaN(v)) ? '—' : Number(v).toFixed(d);
  const US_SUFFIX = D.usSuffix || {};   // 美股代码 -> 交易所后缀

  // ---------- 通用日期解析: 支持多种格式 -> YYYY-MM-DD ----------
  // 支持: 2025-01-01 / 2025/1/1 / 2025.1.1 / 20250101 / 2025年1月1日 /
  //       1/1/2025 / 01-01-2025 / 2025 01 01 / 2025-1-1 等
  function parseFlexibleDate(raw) {
    if (raw == null) return null;
    let s = String(raw).trim();
    if (!s) return null;
    let y, mo, d;
    // 中文: 2025年1月2日
    let m = s.match(/^(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日?$/);
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if (/^\d{8}$/.test(s)) { y = +s.slice(0, 4); mo = +s.slice(4, 6); d = +s.slice(6, 8); } // 20250102
    else {
      // 纯数字分隔符: 空格 / - / . / /
      const p = s.split(/[\s\-\.\/]+/).filter(Boolean);
      if (p.length !== 3) return null;
      if (p[0].length === 4) { y = +p[0]; mo = +p[1]; d = +p[2]; }            // 年在前
      else if (p[2].length === 4) { y = +p[2]; mo = +p[0]; d = +p[1]; }        // 年在后 (1/1/2025)
      else return null;
    }
    if (!y || !mo || !d || y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null; // 排除 2/30 等非法日期
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  // 事件标签配色
  const EV_COLOR = {
    'IPO':'#c8322b', '入通':'#1f5fa8', '老股东解禁':'#b56500', 'IPO基石解禁':'#8a5fc0',
    '大股东增持':'#c0392b', '大股东减持':'#2e8b57', '增持其他公司':'#b5452e', '减持其他公司':'#1d7a8c', '收购要约其他公司':'#9c2f5d', '被其他公司要约收购':'#7b3fb5', '定增/引入战投':'#2b8c8c', '股权激励/员工持股':'#16897a', '业绩预告/盈喜盈警':'#d2691e', '控制权变更':'#4a5fa8', '指数-宣布纳入':'#1b7f5a', '指数-真实纳入':'#146640', '指数-宣布剔除':'#b0402f', '指数-正式剔除':'#8f2f22', '宣布回购计划':'#d4771a', '回购':'#e07b39',
    '配售股票':'#b0455a', '发行CB':'#7a5aa8', '发行公开债':'#3f6f9c',
    '合股拆股':'#5b4a8a', '宣布特别股息':'#a9812f', '派发特别股息':'#a9812f',
    '派息':'#1a7a46', '业绩':'#2b6e7a'
  };
  const EV_CLASS = {
    'IPO':'t-red','入通':'t-blu','老股东解禁':'t-org','IPO基石解禁':'t-pur',
    '大股东增持':'t-red','大股东减持':'t-grn','增持其他公司':'t-red','减持其他公司':'t-blu','收购要约其他公司':'t-red','被其他公司要约收购':'t-pur','定增/引入战投':'t-blu','股权激励/员工持股':'t-grn','业绩预告/盈喜盈警':'t-org','控制权变更':'t-blu','指数-宣布纳入':'t-grn','指数-真实纳入':'t-grn','指数-宣布剔除':'t-red','指数-正式剔除':'t-red','宣布回购计划':'t-org','回购':'t-org',
    '配售股票':'t-red','发行CB':'t-pur','发行公开债':'t-blu',
    '合股拆股':'t-pur','宣布特别股息':'t-org','派发特别股息':'t-org',
    '派息':'t-grn','业绩':'t-blu'
  };

  // ---------- 状态 ----------
  let curType = 'IPO';
  let curCode = null, curName = null, curMkt = null;
  let curEvents = [];       // 当前标的当前事件类型下的事件
  let curIdx = 0;           // 当前事件索引
  let stockChart = null, researchChart = null;
  let earnQChart = null, divQChart = null;
  let KL_CACHE = {};        // 行情缓存
  let seq = 0;
  // 季度图独立事件索引: 每张图默认显示最新事件, 左右箭头独立切换
  let earnQIdx = 0, divQIdx = 0;   // 在当前事件列表中的索引(0=最新)
  let earnQList = [], divQList = [];

  // ---------- KPI / 关键发现 ----------
  function renderKPI() {
    let nStocks = 0, nEvents = 0, nTypes = 0;
    if (D.kpiSummary && D.kpiSummary.nStocks) {
      nStocks = D.kpiSummary.nStocks;
      nEvents = D.kpiSummary.nEvents;
      nTypes = D.kpiSummary.nTypes;
    } else {
      const ev = D.events || {};
      nStocks = Object.keys(ev).length;
      const typeCnt = {};
      Object.values(ev).forEach(v => (v.ev || []).forEach(e => {
        nEvents++; typeCnt[e.t] = (typeCnt[e.t] || 0) + 1;
      }));
      nTypes = (D.types || []).filter(t => typeCnt[t]).length;
    }
    const kpis = [
      { k: '覆盖标的', v: nStocks.toLocaleString(), s: 'A股 / 港股 / 美股', cls: 'bl' },
      { k: '事件记录', v: nEvents.toLocaleString(), s: 'IPO全历史·其余近5年', cls: 'hl' },
      { k: '事件大类', v: nTypes, s: '可切换分析', cls: '' },
      { k: '入通样本', v: (D.curves && D.curves['入通'] && D.curves['入通'].all && D.curves['入通'].all.n) || 0, s: '事件研究等权样本', cls: 'bl' },
      { k: '统计窗口', v: '−30 / +60', s: '交易日 · 基准日(-1)=0%，0=反应首日（IPO以发行价为基准）', cls: '' },
    ];
    $('kpis').innerHTML = kpis.map(x => `<div class="kpi ${x.cls}"><div class="k">${x.k}</div><div class="v num">${x.v}</div><div class="s">${x.s}</div></div>`).join('');
    $('asof').textContent = D.asof || '—';
  }

  // ---------- 渲染事件大类标签 ----------
  function getTypeCountMap(code) {
    const cnt = {};
    if (!code) return cnt;
    const node = (D.events || {})[code];
    if (node) (node.ev || []).forEach(e => { cnt[e.t] = (cnt[e.t] || 0) + 1; });
    return cnt;
  }
  function renderEvTypes() {
    // 数字显示当前标的的该类型事件数（未选标的则全部为 0）
    const typeCnt = getTypeCountMap(curCode);
    const types = (D.types || []).slice();
    $('evTypeTabs').innerHTML = types.map(t => {
      const c = typeCnt[t] || 0;
      return `<button class="etype ${t === curType ? 'on' : ''}" data-type="${t}">${t}<span class="n">${c}</span></button>`;
    }).join('');
    $('evTypeTabs').querySelectorAll('.etype').forEach(b => {
      b.onclick = () => {
        curType = b.dataset.type;
        $('evTypeTabs').querySelectorAll('.etype').forEach(x => x.classList.remove('on'));
        b.classList.add('on');
        if (curCode) updateEventSwitch();
        renderResearch();
      };
    });
  }

  // ---------- 代码解析 / 联想 ----------
  const NAMES = D.names || {}, MARKETS = D.markets || {};
  function resolveCode(q) {
    q = String(q || '').trim().toUpperCase();
    if (!q) return null;
    // 名称精确匹配优先（避免与数字代码混淆）
    for (const [c, n] of Object.entries(NAMES)) if (String(n).toUpperCase() === q) return c;
    // 容错: 去掉前导 '-' / '+' / '.' 等符号（如用户输入 -9961 查携程港股）
    const qc = q.replace(/^[-+.]+/, '');
    if (/^\d{6}$/.test(qc)) return qc;                     // A股6位
    if (/^\d{5}$/.test(qc)) return qc;                     // 港股5位
    if (/^\d{1,4}$/.test(qc)) return qc.padStart(5, '0');  // 港股短码补5位
    // 美股: 允许字母/点/横杠, 支持 BRK.B / BRK-B / GOOGL / SPCX
    if (/^[A-Z][A-Z0-9.\-]{0,14}$/.test(qc)) {
      // 标准化: BRK-B -> BRK.B（腾讯用点号）
      return qc.replace(/-/g, '.');
    }
    return null;
  }
  function marketOf(code) {
    if (MARKETS[code]) return MARKETS[code];
    if (/^\d{6}$/.test(code)) return 'a';
    if (/^\d{5}$/.test(code)) return 'hk';
    return 'us';
  }
  function suggest(q) {
    q = String(q || '').trim().toLowerCase();
    const box = $('skSuggest');
    if (!q) { box.classList.remove('on'); return; }
    let opts = [];
    const codes = Object.keys(NAMES);
    for (const c of codes) {
      const n = NAMES[c] || '';
      if (c.toLowerCase().indexOf(q) >= 0 || n.toLowerCase().indexOf(q) >= 0) {
        opts.push({ c, n });
        if (opts.length >= 12) break;
      }
    }
    if (!opts.length) { box.classList.remove('on'); return; }
    box.innerHTML = opts.map(o => `<div class="opt" data-code="${o.c}"><span>${o.n || '—'} <span class="m">${MKT_NAME[marketOf(o.c)] || ''}</span></span><span class="c">${o.c}</span></div>`).join('');
    box.classList.add('on');
    box.querySelectorAll('.opt').forEach(el => {
      el.onclick = () => { $('skInput').value = el.dataset.code; box.classList.remove('on'); doLookup(); };
    });
  }

  // ---------- 行情抓取 (JSONP + fetch) ----------
  function jsonp(url, param, timeout) {
    return new Promise((res, rej) => {
      const v = '__evjp' + (++seq);
      let settled = false;
      const s = document.createElement('script');
      const t = setTimeout(() => { if (done()) rej(new Error('timeout')); }, timeout || 12000);
      function done() { if (settled) return false; settled = true; clearTimeout(t); s.remove(); try { delete window[v]; } catch (e) { window[v] = undefined; } return true; }
      s.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + param + '=' + v;
      s.onload = () => { const d = window[v]; if (!done()) return; d ? res(d) : rej(new Error('empty')); };
      s.onerror = () => { if (done()) rej(new Error('net')); };
      document.head.appendChild(s);
    });
  }
  function jsonpCall(url, param, timeout) {
    return new Promise((res, rej) => {
      const v = '__evcall' + (++seq);
      let settled = false;
      const s = document.createElement('script');
      const t = setTimeout(() => { done(); rej(new Error('timeout')); }, timeout || 12000);
      function done() { if (settled) return false; settled = true; clearTimeout(t); s.remove(); try { delete window[v]; } catch (e) { window[v] = undefined; } return true; }
      window[v] = function (d) { if (!done()) return; d ? res(d) : rej(new Error('empty')); };
      s.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + param + '=' + v;
      s.onerror = () => { if (done()) rej(new Error('net')); };
      document.head.appendChild(s);
    });
  }
  async function getJSON(url) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 11000);
    try {
      const r = await fetch(url, { signal: ctl.signal });
      const txt = await r.text();
      return JSON.parse(txt.replace(/^[^\{]*/, ''));
    } finally { clearTimeout(t); }
  }
  // ---------- 行情抓取 ----------
  // 行数据统一为 [date, close(前复权), volume, amount(成交额)]
  // 主源: 东方财富 JSONP (fqt=1 前复权, 带真实成交额 f57)
  // 兜底: 腾讯 fqkline/get (qfq 前复权, 无成交额 -> 用 vol*close 估算)
  function symOf(mkt, code, suffix) {
    if (mkt === 'a') {
      if (code.slice(0, 3) === '920' || code[0] === '8' || code[0] === '4') return 'bj' + code;
      return (code[0] === '6' || code[0] === '9') ? 'sh' + code : 'sz' + code;
    }
    if (mkt === 'hk') return 'hk' + String(code).padStart(5, '0');
    return 'us' + code + (suffix || '');
  }
  async function emKlineOne(secid) {
    // f51日期 f52开 f53收 f54高 f55低 f56成交量 f57成交额 f58振幅
    const url = 'https://push2his.eastmoney.com/api/qt/stock/kline/get' +
      '?secid=' + secid + '&klt=101&fqt=1&fields1=f1,f2,f3,f4,f5,f6' +
      '&fields2=f51,f52,f53,f54,f55,f56,f57,f58&beg=0&end=20500101&lmt=1600';
    try {
      const d = await jsonpCall(url, 'cb', 9000);
      const kl = (d && d.data && d.data.klines) || [];
      if (kl.length) {
        return kl.map(s => {
          const p = s.split(',');
          return [p[0], +p[2], +p[5] || 0, +p[6] || 0];
        }).filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r[0]) && isFinite(r[1]) && r[1] > 0);
      }
    } catch (e) {}
    return null;
  }
  async function emKline(mkt, code) {
    if (mkt === 'us') {
      // 美股 secid: 105=纳斯达克, 106=纽交所, 107=美交所
      // 优先用已知后缀映射到市场
      let order = ['105', '106', '107'];
      const suf = US_SUFFIX[code];
      if (suf === '.OQ') order = ['105', '106', '107'];
      else if (suf === '.N') order = ['106', '105', '107'];
      else if (suf === '.A') order = ['107', '106', '105'];
      let best = null, bestLen = 0;
      for (const pfx of order) {
        const rows = await emKlineOne(pfx + '.' + code);
        if (rows && rows.length > bestLen) { best = rows; bestLen = rows.length; }
        // 带后缀精确匹配时数据量通常最大, 找到>200条即可停
        if (bestLen > 200 && suf) break;
      }
      return best;
    }
    const isSh = code[0] === '6' || (code[0] === '9' && code.slice(0, 3) !== '920');
    const sid = mkt === 'hk' ? '116.' + code : (isSh ? '1.' : '0.') + code;
    return emKlineOne(sid);
  }
  const KL_HOSTS = [
    'https://ifzq.gtimg.cn/appstock/app/fqkline/get?param={p}',
    'https://proxy.finance.qq.com/ifzqgtimg/appstock/app/fqkline/get?param={p}',
    'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={p}'
  ];
  async function txKlineOnce(sym, begin, end) {
    // 腾讯单次最多约640条, 用显式日期区间分段拉取
    const param = encodeURIComponent(`${sym},day,${begin || ''},${end || ''},700,qfq`);
    for (const h of KL_HOSTS) {
      const url = h.replace('{p}', param);
      let d = null;
      try { d = await getJSON(url); } catch (e) {}
      if (!d || d.code !== 0) { try { d = await jsonp(url, '_var', 9000); } catch (e) {} }
      if (d && d.code === 0) {
        const o = (d.data && d.data[sym]) || {};
        const arr = o.qfqday || o.day || [];
        return arr.filter(a => /^\d{4}-\d{2}-\d{2}$/.test(a[0]) && isFinite(+a[2]))
                  .map(a => [a[0], +a[2], +a[5] || 0, (+a[5] || 0) * (+a[2])]);
      }
    }
    return null;
  }
  async function txKline(sym, years) {
    // 分段拉取: 每段约2年(<=640交易日), 覆盖指定年数; IPO 用更长(上市以来)
    const end = new Date(); const endS = end.toISOString().slice(0, 10);
    const totalY = years || 6;
    const segs = [];
    const segYears = 2;
    for (let back = 0; back < totalY; back += segYears) {
      const s = new Date(end.getTime()); s.setFullYear(s.getFullYear() - (back + segYears));
      const e = new Date(end.getTime()); e.setFullYear(e.getFullYear() - back);
      segs.push([s.toISOString().slice(0, 10), e.toISOString().slice(0, 10)]);
    }
    const map = new Map();
    for (const [b, e] of segs) {
      const rows = await txKlineOnce(sym, b, e);
      if (rows) rows.forEach(r => map.set(r[0], r));
    }
    if (!map.size) return null;
    return Array.from(map.values()).sort((a, b) => a[0] < b[0] ? -1 : 1);
  }
  async function sinaKline(code) {
    // 新浪 fq=qfq 前复权, 仅A股; datalen单次1500条
    const sym = (code.slice(0, 3) === '920' || code[0] === '8' || code[0] === '4')
      ? 'bj' + code : ((code[0] === '6' || code[0] === '9') ? 'sh' + code : 'sz' + code);
    const url = 'https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/' +
      `CN_MarketData.getKLineData?symbol=${sym}&scale=240&ma=no&datalen=1500&fq=qfq`;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(9000) });
      const txt = await r.text();
      const d = JSON.parse(txt.replace(/^[^\[]*/, ''));
      if (Array.isArray(d) && d.length) {
        return d.map(x => [x.day, +x.close, +x.volume || 0, (+x.volume || 0) * (+x.close)]);
      }
    } catch (e) {}
    return null;
  }
  async function fetchKline(mkt, code) {
    const key = mkt + ':' + code;
    if (KL_CACHE[key]) return KL_CACHE[key];
    let rows = null;
    // 主源: 东财(带真实成交额)
    rows = await emKline(mkt, code);
    // 兜底1(A股): 新浪 fq=qfq 前复权
    if ((!rows || !rows.length) && mkt === 'a') {
      rows = await sinaKline(code);
    }
    // 兜底2: 腾讯分段
    if (!rows || !rows.length) {
      // 东财不可用 -> 腾讯分段拉取, 覆盖近15年(东财主源已覆盖全历史)
      const Y = 15;
      if (mkt === 'us') {
        const sufs = US_SUFFIX[code] ? [US_SUFFIX[code]] : ['.OQ', '.N', '.A', ''];
        let best = null, bestLen = 0;
        for (const s of sufs) {
          const r = await txKline(symOf('us', code, s), Y);
          if (r && r.length > bestLen) { best = r; bestLen = r.length; }
          if (US_SUFFIX[code] && best) break;
        }
        rows = best;
      } else {
        rows = await txKline(symOf(mkt, code), Y);
        if (mkt === 'a' && (!rows || rows.length < 5)) {
          const alt = (code[0] === '6' || code[0] === '9') ? 'sz' + code : 'sh' + code;
          const r2 = await txKline(alt, Y);
          if (r2 && r2.length > (rows ? rows.length : 0)) rows = r2;
        }
      }
    }
    KL_CACHE[key] = rows && rows.length ? rows : null;
    return KL_CACHE[key];
  }

  // ---------- 股本变动跳空修复 ----------
  // 部分行情源的前复权对送转/资本重组式拆合股未做还原, 事件日出现机械跳空(-30%等)。
  // 用事件自带比例校验: 若当日跳变≈1/factor, 则把该日之前价格乘以 1/factor, 重建连续序列。
  function splitFactorOf(e) {
    const st = e.st || '', x = e.x || {}, desc = String(e.desc || '');
    const r = x.ratio;
    if (st === '送转股' || st === '送红股/转增') {
      if (typeof r === 'number' && r > 0) return r;
      const m = desc.match(/10\s*[转送]\s*([\d.]+)/);
      if (m) { const v = parseFloat(m[1]); return isFinite(v) ? 1 + v / 10 : null; }
      return null;
    }
    if (st === '拆股' || st === '合股') {
      if (typeof r === 'string' && r.indexOf(':') > 0) {
        const p = r.split(':'), a = parseFloat(p[0]), b = parseFloat(p[1]);
        return (a > 0 && b > 0) ? b / a : null;
      }
      if (typeof r === 'number' && r > 0) return r;   // ratio 统一为 new/old: 拆股2, 合股0.1
    }
    return null;
  }
  function adjustSplitGaps(code, rows) {
    if (!rows || rows.length < 2) return;
    // 仅用真实股本变动比例(splitAdjust, 来自公司行动/F10拆股记录, 含超5年历史)。
    // 不按观测跳变猜测比例——无法核实的跳空保持原样, 避免错误缩放。
    const adj = (D.splitAdjust || {})[code];
    if (!adj) return;
    for (let j = rows.length - 1; j > 0; j--) {
      const d = rows[j][0];
      const rec = adj[d];
      if (!rec || !(rec.f > 0)) continue;
      const p0 = +rows[j - 1][1], p1 = +rows[j][1];
      if (!(p0 > 0) || !(p1 > 0)) continue;
      const obs = p1 / p0;
      const inv = 1 / rec.f;                        // 不复权序列在拆股日应跌到 1/f
      if (obs >= 0.88 && obs <= 1.12) continue;     // 行情已复权, 无需处理
      // 仅当观测跳变与真实比例吻合(容差15%)时才校正, 避免把真实暴跌误当拆股
      if (Math.abs(obs - inv) / inv > 0.15) continue;
      for (let k = 0; k < j; k++) rows[k][1] = +(+rows[k][1] * inv).toFixed(4);
    }
  }

  // 清空所有图表实例(点击生成时立即执行, 避免旧图残留)
  function clearCharts() {
    [['stockChart', () => stockChart, v => stockChart = v],
     ['researchChart', () => researchChart, v => researchChart = v],
     ['earnQChart', () => earnQChart, v => earnQChart = v],
     ['divQChart', () => divQChart, v => divQChart = v]].forEach(([id, get, set]) => {
      const c = get(); if (c) { try { c.dispose(); } catch (e) {} set(null); }
    });
    const out = $('skOut');
    if (out) out.innerHTML = '<div class="sk-loading">正在加载行情并生成走势…</div>';
    ['earnQChart','divQChart'].forEach(id => { const el = $(id); if (el) el.innerHTML = ''; });
    ['earnQMeta','divQMeta','earnQTable','divQTable','earnQPos','divQPos'].forEach(id => { const el = $(id); if (el) el.innerHTML = ''; });
    if ($('finWrap')) $('finWrap').style.display = 'none';
    $('evSwitch').style.display = 'none';
    $('evDetail').style.display = 'none';
    $('evTableWrap').style.display = 'none';
  }

  // ---------- 查询 ----------
  async function doLookup() {
    const code = resolveCode($('skInput').value);
    if (!code) { $('skOut').innerHTML = '<div class="empty">未识别该代码，请输入 A股6位 / 港股5位 / 美股代码，或股票名称。</div>'; return; }
    clearCharts();   // 先清空当前所有图表
    curCode = code;
    curName = NAMES[code] || code;
    curMkt = marketOf(code);
    $('skOut').innerHTML = '<div class="sk-loading">正在加载 ' + esc(code) + ' 前复权行情并生成走势…</div>';
    const [, kRows] = await Promise.all([ensureStockEvents(code), fetchKline(curMkt, code)]);
    let rows = kRows;
    // IPO 事件常早于主源区间(东财约1600根≈6年), 此时补拉腾讯长历史, 保证上市日可见
    const ipoEvs = ((D.events || {})[code] || {}).ev || [];
    const ipoFirst = ipoEvs.filter(e => e.t === 'IPO').sort((a, b) => a.d < b.d ? -1 : 1)[0];
    if (rows && rows.length && ipoFirst && ipoFirst.d < rows[0][0]) {
      const long = await txKline(symOf(curMkt, code, US_SUFFIX[code]), 16);
      if (long && long.length > rows.length && long[0][0] <= ipoFirst.d) rows = long;
    }
    if (curCode !== code) return;
    if (!rows || !rows.length) {
      $('skOut').innerHTML = '<div class="empty">未获取到 ' + esc(code) + ' 的行情数据（行情源超时或代码有误），请稍后重试或换一个代码。</div>';
      return;
    }
    KL_CACHE[curMkt + ':' + code] = rows;
    adjustSplitGaps(code, rows);   // 还原送转/拆合股造成的机械跳空
    curIdx = 0;   // 默认显示最新事件
    renderEvTypes();   // 刷新标签上的当前标的事件数
    updateEventSwitch();   // 内部已调用 renderEventTable, 不重复
    renderQuarterCharts();   // 近4季度业绩/派息窗口走势
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

  function getEventsForType() {
    const node = (D.events || {})[curCode];
    let evs = node ? (node.ev || []).filter(e => e.t === curType) : [];
    return evs.slice().sort((a, b) => (a.d < b.d ? -1 : 1));
  }

  function updateEventSwitch() {
    curEvents = getEventsForType();
    // 显示事件表（全部事件）
    renderEventTable();
    if (!curEvents.length) {
      $('evSwitch').style.display = 'none';
      $('evDetail').style.display = 'none';
      const rows = KL_CACHE[curMkt + ':' + curCode] || [];
      drawStock(curCode, curName, rows, []);
      return;
    }
    curIdx = curEvents.length - 1;   // 默认显示最新一次事件(列表按日期升序, 最新在末尾)
    $('evSwitch').style.display = 'flex';
    $('evCount').textContent = curEvents.length;
    $('evSelect').innerHTML = curEvents.map((e, i) =>
      `<option value="${i}">${i + 1}. ${e.d} · ${e.st}</option>`).join('');
    $('evSelect').value = curIdx;
    renderEventDetail();
    const rows = KL_CACHE[curMkt + ':' + curCode] || [];
    drawStock(curCode, curName, rows, curEvents);
  }

  function renderEventDetail() {
    const e = curEvents[curIdx];
    if (!e) { $('evDetail').style.display = 'none'; return; }
    $('evDetail').style.display = 'block';
    const analysis = (D.analysis || {})[curType] || '';
    const x = e.x || {};
    let extra = '';
    if (x.tm) extra += `　时段 <b>${esc(TM_LABEL[x.tm] || x.tm)}</b>`;
    if (x.bj) extra += `　北京时间 <b>${esc(x.bj)}</b>`;
    if (x.pre != null) extra += `　事件前30日 <b class="${x.pre >= 0 ? 'up' : 'down'}">${x.pre > 0 ? '+' : ''}${x.pre}%</b>`;
    if (x.post != null) extra += `　后60日 <b class="${x.post >= 0 ? 'up' : 'down'}">${x.post > 0 ? '+' : ''}${x.post}%</b>`;
    if (x.sh != null) extra += `　解禁股数 ${fmt(x.sh, 0)}万股`;
    if (x.mc != null) extra += `　市值 ${fmt(x.mc / 10000, 1)}亿`;
    $('evDetail').innerHTML =
      `<div class="ed-h">${esc(e.d)} <span class="ed-tag">${esc(curType)} · ${esc(e.st)}</span></div>` +
      `<div>${esc(e.desc || '')}${extra}</div>` +
      `<div style="margin-top:7px;padding-top:7px;border-top:1px dashed var(--line2)"><b>解读：</b>${esc(analysis)}</div>`;
  }

  function renderEventTable() {
    const node = (D.events || {})[curCode];
    const all = node ? (node.ev || []).slice().sort((a, b) => (a.d < b.d ? -1 : 1)) : [];
    renderFinTables(all);
    if (!all.length) { $('evTableWrap').style.display = 'none'; return; }
    $('evTableWrap').style.display = 'block';
    $('evTable').innerHTML = '<table><thead><tr><th>日期</th><th>事件大类</th><th>细分类型</th><th>说明</th></tr></thead><tbody>' +
      all.map(e => {
        const cls = EV_CLASS[e.t] || 't-gry';
        const on = e.t === curType ? ' style="background:#f0f6fc"' : '';
        return `<tr${on}><td class="num">${e.d}</td><td><span class="tag ${cls}">${esc(e.t)}</span></td><td>${esc(e.st)}</td><td class="dim">${esc(e.desc || '')}</td></tr>`;
      }).join('') + '</tbody></table>';
  }

  // 融资事件(配售/CB/公开债)明细表 + 文字说明
  function renderFinTables(all) {
    const wrap = $('finWrap');
    if (!wrap) return;
    const FIN = [
      { t: '配售股票', table: 'finPlaceTable', note: 'finNotePlace', blk: 'finBlkPlace' },
      { t: '发行CB',   table: 'finCBTable',   note: 'finNoteCB',   blk: 'finBlkCB' },
      { t: '发行公开债', table: 'finBondTable', note: 'finNoteBond', blk: 'finBlkBond' },
    ];
    let any = false;
    FIN.forEach(f => {
      const rows = all.filter(e => e.t === f.t).slice().sort((a,b) => (a.d < b.d ? 1 : -1)); // 最新在前
      const noteEl = $(f.note), tblEl = $(f.table), blkEl = $(f.blk);
      const analysis = ((D.analysis || {})[f.t] || '').split('事件日取')[0].trim();
      // 无事件的类别整体隐藏, 不留空白块
      if (blkEl) blkEl.style.display = rows.length ? '' : 'none';
      if (noteEl) noteEl.textContent = rows.length ? (analysis || '') : '';
      if (rows.length) any = true;
      if (tblEl) {
        tblEl.innerHTML = rows.length
          ? '<table><thead><tr><th>日期</th><th>细分</th><th>说明</th></tr></thead><tbody>' +
            rows.map(e => `<tr><td class="num">${e.d}</td><td>${esc(e.st)}</td><td class="dim">${esc(e.desc || '')}</td></tr>`).join('') +
            '</tbody></table>'
          : '';
      }
    });
    wrap.style.display = any ? 'block' : 'none';
  }

  // ---------- 个股走势图 ----------
  function fmtAmt(v) {
    if (v == null || !isFinite(v)) return '—';
    if (v >= 1e8) return (v / 1e8).toFixed(2) + '亿';
    if (v >= 1e4) return (v / 1e4).toFixed(1) + '万';
    return Number(v).toFixed(0);
  }
  // 在末尾追加若干未来工作日(空数据), 供图表右侧留出空白、展示未来时间轴
  function buildFutureWeekdays(lastDate, n) {
    const out = [];
    const dt = new Date(lastDate + 'T00:00:00');
    if (isNaN(dt.getTime())) return out;
    let guard = 0;
    while (out.length < n && guard++ < n * 3) {
      dt.setDate(dt.getDate() + 1);
      const wd = dt.getDay();
      if (wd === 0 || wd === 6) continue;   // 跳过周末
      const y = dt.getFullYear(), m = String(dt.getMonth() + 1).padStart(2, '0'), d = String(dt.getDate()).padStart(2, '0');
      out.push(`${y}-${m}-${d}`);
    }
    return out;
  }
  function drawStock(code, name, rows, events) {
    const out = $('skOut');
    const realDates = rows.map(r => r[0]);
    const realCloses = rows.map(r => +r[1]);
    const realAmounts = rows.map(r => +r[3] || 0);    // 成交额
    // 右侧未来时间轴(空数据), 使整体图表右端留出空白
    const lastReal = realDates[realDates.length - 1];
    // 未来区间宽度: 按数据长度取约 4%, 下限 24 / 上限 60 个工作日, 保证长短历史都能看到右侧留白
    const futureN = Math.max(24, Math.min(60, Math.round(realDates.length * 0.04)));
    const futureDates = buildFutureWeekdays(lastReal, futureN);
    const dates = realDates.concat(futureDates);
    const closes = realCloses.concat(futureDates.map(() => null));
    const amounts = realAmounts.concat(futureDates.map(() => null));
    const colors = closes.map((c, i) => c == null ? DOWN : (i === 0 ? (c >= closes[0] ? UP : DOWN) : (c >= closes[i - 1] ? UP : DOWN)));
    const amtData = amounts.map((v, i) => ({ value: v, itemStyle: { color: colors[i] } }));

    // 事件日对齐到行情日期: 交易日直接命中; 非交易日(周末/节假日)顺延到下一交易日(绝不回退到周五),
    // 超出行情区间 20 天以上视为不可见, 返回 null
    const snap = ds => {
      if (!ds || !dates.length) return null;
      if (ds < realDates[0]) {
        const gap0 = (new Date(realDates[0] + 'T00:00:00') - new Date(ds + 'T00:00:00')) / 86400000;
        return gap0 <= 20 ? realDates[0] : null;
      }
      const exact = dates.indexOf(ds);
      if (exact >= 0) return dates[exact];
      for (const d of dates) {
        if (d > ds) {
          const gap = (new Date(d + 'T00:00:00') - new Date(ds + 'T00:00:00')) / 86400000;
          return gap <= 20 ? d : null;
        }
      }
      return null;
    };
    // 当前选中的事件用醒目虚线 + 标签; 其余同类型事件用淡虚线
    const sel = events[curIdx];
    const selDate = sel ? snap(sel.d) : null;
    const marks = events.map((e, i) => {
      const sd = snap(e.d);
      if (!sd) return null;                 // 事件日不在行情区间内
      const isSel = (sd === selDate);
      const color = EV_COLOR[e.t] || '#888';
      const labelTxt = isSel
        ? `◆ 事件发生日\n${e.t} · ${e.d}`
        : `${e.t}`;
      return {
        xAxis: sd,
        lineStyle: { color: isSel ? color : '#b9c2cc', type: 'dashed', width: isSel ? 2 : 1 },
        label: {
          formatter: labelTxt,
          fontSize: isSel ? 10 : 9, fontWeight: isSel ? 'bold' : 'normal',
          color: isSel ? color : '#9aa4ae',
          position: 'insideEndTop', backgroundColor: 'rgba(255,255,255,.9)',
          padding: isSel ? [4, 6] : [2, 4], borderRadius: 3,
          show: isSel || events.length <= 8
        }
      };
    }).filter(Boolean);
    // 当前事件点高亮
    const selIdx = selDate != null ? dates.indexOf(selDate) : -1;
    const evtPoints = selIdx >= 0 && closes[selIdx] != null ? [{ coord: [selIdx, closes[selIdx]], value: '◆', itemStyle: { color: EV_COLOR[sel.t] || '#888' } }] : [];
    // 自动缩放: 聚焦事件日前后约120个交易日(共240), 便于观察事件效应
    let zStart = 0, zEnd = 100;
    if (selIdx >= 0 && dates.length > 260) {
      const half = 120;
      let a = Math.max(0, selIdx - half), b = Math.min(dates.length - 1, selIdx + half);
      // 若事件窗口已接近真实数据末端, 右端延伸到未来空白末端, 保证右侧未来时间轴留白可见
      if (b >= realDates.length - 1 - 10) b = dates.length - 1;
      zStart = +(a / (dates.length - 1) * 100).toFixed(2);
      zEnd = +(b / (dates.length - 1) * 100).toFixed(2);
      if (zEnd - zStart < 15) { zStart = Math.max(0, zStart - 7); zEnd = Math.min(100, zEnd + 7); }
    }

    const meta = `<div class="stock-meta"><span><b>${esc(name)}</b> (${esc(code)} · ${MKT_NAME[curMkt]})</span>` +
      `<span>数据区间 <b>${realDates[0]}</b> ~ <b>${realDates[realDates.length - 1]}</b></span>` +
      `<span>共 <b>${rows.length}</b> 个交易日</span><span>${esc(curType)}事件 <b>${events.length}</b> 个</span>` +
      (sel && !selDate ? `<span style="color:#b56500">事件日 ${esc(sel.d)} 不在行情区间内（可获取数据自 ${realDates[0]} 起）</span>` : '') +
      `<span class="dim">前复权 · 已还原拆股/合股/送转 · 右侧为未来时间轴</span></div>`;
    out.innerHTML = meta + '<div id="stockChart" class="stock-chart"></div>';
    if (stockChart) { stockChart.dispose(); stockChart = null; }
    stockChart = echarts.init($('stockChart'));
    const futureStart = realDates[realDates.length - 1];
    const opt = {
      animation: false,
      tooltip: { trigger: 'axis', axisPointer: { type: 'cross' }, confine: true, formatter: p => {
        const idx = p[0].dataIndex;
        let h = `<b>${p[0].axisValue}</b><br>`;
        if (closes[idx] == null) { h += '<span class="dim">未来交易日（暂无数据）</span>'; return h; }
        h += `<span style="color:${BLUE}">●</span> 收盘价(前复权): <b>${fmt(closes[idx], 2)}</b><br>`;
        h += `<span style="color:${UP}">●</span> 成交额: <b>${fmtAmt(amounts[idx])}</b>`;
        return h;
      }},
      legend: { data: ['收盘价(前复权)', '成交额'], top: 0, textStyle: { fontSize: 11, color: '#6b7580' } },
      grid: [{ left: 58, right: 18, top: 28, height: '54%' }, { left: 58, right: 18, top: '72%', height: '18%' }],
      xAxis: [
        { type: 'category', data: dates, gridIndex: 0, axisLabel: { show: false }, axisLine: { lineStyle: { color: '#e3e6ea' } } },
        { type: 'category', data: dates, gridIndex: 1, axisLabel: { fontSize: 9, color: '#6b7580', formatter: v => v.slice(0, 7) }, axisLine: { lineStyle: { color: '#e3e6ea' } } }
      ],
      yAxis: [
        { scale: true, gridIndex: 0, axisLabel: { fontSize: 9, color: '#6b7580' }, splitLine: { lineStyle: { color: '#eef1f4' } } },
        { scale: true, gridIndex: 1, axisLabel: { fontSize: 9, color: '#6b7580', formatter: v => fmtAmt(v) }, splitLine: { show: false } }
      ],
      dataZoom: [
        { type: 'inside', xAxisIndex: [0, 1], start: zStart, end: zEnd },
        { type: 'slider', xAxisIndex: [0, 1], bottom: 0, height: 16, start: zStart, end: zEnd }
      ],
      series: [
        { name: '收盘价(前复权)', type: 'line', data: closes, xAxisIndex: 0, yAxisIndex: 0, showSymbol: false, smooth: true,
          lineStyle: { color: BLUE, width: 1.8 },
          areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: 'rgba(43,95,138,.22)' }, { offset: 1, color: 'rgba(43,95,138,0)' }]) },
          markLine: { silent: true, symbol: 'none', data: marks },
          markArea: futureDates.length ? { silent: true, itemStyle: { color: 'rgba(120,132,145,.05)' },
            data: [[{ xAxis: futureStart, label: { show: false } }, { xAxis: futureDates[futureDates.length - 1], label: { show: false } }]] } : undefined,
          markPoint: { symbol: 'diamond', symbolSize: 20, data: evtPoints, label: { fontSize: 11, color: '#fff', fontWeight: 'bold' }, tooltip: { show: false } } },
        { name: '成交额', type: 'bar', data: amtData, xAxisIndex: 1, yAxisIndex: 1 }
      ]
    };
    stockChart.setOption(opt);
    stockChart.resize();
  }

  // ---------- 近4季度 业绩/派息 窗口走势 ----------
  const QPRE = 5, QPOST = 10;   // 前1周≈5交易日, 后2周≈10交易日
  const QMAX = 8;               // 可左右切换的最近事件数

  // 统一事件日 -> 反应首日(ri)与基准日(baseIdx)解析(与后端 compute_one 严格同口径):
  //   - 非交易日(周末/节假日): 顺延到下一交易日 ri, 基准为前收 ri-1 (绝不回退到周五)
  //   - 交易日 + 盘前/盘中: 当日反应 ri=ei, 基准为前收 ei-1
  //   - 交易日 + 盘后/未知: 次一交易日反应 ri=ei+1, 基准为当日收盘 ei
  function resolveEventWindow(dates, ds, tm, isExDiv) {
    if (!dates || !dates.length || !ds) return null;
    if (ds < dates[0]) return null;
    let ei = dates.indexOf(ds);
    let isTd = ei >= 0;
    if (!isTd) {
      for (let i = 0; i < dates.length; i++) {
        if (dates[i] > ds) { ei = i; break; }
      }
      if (ei < 0) return null;
      const gap = daysDiff(dates[ei], ds);
      if (gap > 20) return null;
    }
    let tcls;
    if (!isTd) tcls = '非交易日';
    else if (isExDiv) tcls = '盘前';
    else if (tm === '盘前' || tm === '盘中' || tm === '盘后') tcls = tm;
    else tcls = '未知';

    let ri, baseIdx;
    if (tcls === '盘前' || tcls === '盘中' || tcls === '非交易日') {
      ri = ei;
      baseIdx = ri - 1;
    } else {
      // 盘后 / 未知: 事件当日收盘为基准, 次一交易日反应
      ri = ei + 1;
      baseIdx = ei;
    }
    if (baseIdx < 0 || ri >= dates.length) return null;
    return { ei, ri, baseIdx, isTd, tcls };
  }

  // 业绩发布时段: 仅用数据里的真实时段(SEC 8-K/6-K 精确时刻 / 港交所公告时间 / A股法定公告日)。
  // 不按股价反应猜测——无法核实的标的一律"未知", 与后端同口径按盘后保守处理。
  function earningsTiming(rows, ei, ev) {
    const x = ev.x || {};
    if (x.tm === '盘前' || x.tm === '盘后' || x.tm === '盘中') return x.tm;
    return '未知';
  }
  const TM_LABEL = { '盘前': '盘前 BMO', '盘后': '盘后 AMC', '盘中': '盘中', '非交易日': '非交易日', '未知': '时段未知' };
  const TM_CLS = { '盘前': 'badge-bmo', '盘后': 'badge-amc', '盘中': 'badge-intraday', '非交易日': 'badge-bmo', '未知': 'badge-unknown' };

  // 该类型可切换的事件列表(最新在前)
  function getQEvents(type) {
    const node = (D.events || {})[curCode];
    let evs = node ? (node.ev || []).filter(e => e.t === type) : [];
    if (type === '派息') {
      // 优先除权/除息类事件, 避免预案公告重复
      const ex = evs.filter(e => /除权|除息|送|以股代息|派息/.test(e.st || ''));
      if (ex.length >= 2) evs = ex;
    }
    return evs.slice().sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, QMAX);
  }

  // —— 现金分红缺口修复(与后端 prepare_data 同口径) ——
  // 港美股行情源(腾讯)只复权股本拆分、不复权现金分红: 除息日股价机械下调股息金额,
  // 在派息走势上表现为假跳变。按事件方案解析每股股息, 对事件日±3天内
  // 「下跌金额 ≈ 股息」的缺口把缺口前价格按 (p0-股息)/p0 缩放, 与标准前复权一致。
  function daysDiff(a, b) {
    return Math.round((new Date(a + 'T00:00:00') - new Date(b + 'T00:00:00')) / 86400000);
  }
  function parseDivAmt(desc, mkt) {
    const s = String(desc || '');
    if (mkt === 'a') {
      const s2 = s.replace(/(\d)\s*(?:[送转]\s*[\d.]+\s*股?)+/g, '$1');
      const m = s2.match(/10\s*派\s*([\d.]+)/);
      return m ? +m[1] / 10 : 0;
    }
    if (mkt === 'hk') {
      let m = s.match(/相当于港币\s*([\d.]+)/);
      if (m) return +m[1];
      m = s.match(/每股派(?:港币|现)\s*([\d.]+)\s*(?:元|HKD|港元)/);
      if (m) return +m[1];
      return 0;
    }
    const m = s.match(/每\s*(\d+)\s*(?:份|股)\s*(?:ADR)?\s*派\s*([\d.]+)\s*美元/);
    return (m && +m[1] > 0) ? +m[2] / +m[1] : 0;
  }
  function divTotalFor(code, mkt, dt) {
    const node = (D.events || {})[code];
    if (!node) return 0;
    let tot = 0;
    (node.ev || []).forEach(e => {
      if (e.t !== '派息' && e.t !== '派发特别股息') return;
      if (!/除息|除权/.test(String(e.st || ''))) return;
      if (Math.abs(daysDiff(e.d, dt)) > 3) return;
      tot += parseDivAmt(e.desc, mkt);
    });
    return tot;
  }
  // 在本地副本上修复(dates/closes 为 buildQSeries 内部的复制数组, 不改动 KL_CACHE)
  // 东财 fqt=1 与腾讯 qfq 对常规现金分红通常已前复权; 仅当观测跌幅真实匹配未复权股息(且股息率>=2.5%)时才修,
  // 避免对已前复权行情误做二次复权。
  function repairDivGapsCloses(code, mkt, dates, closes, dt, isEx) {
    const tot = divTotalFor(code, mkt, dt);
    const cand = [];
    for (let j = 1; j < dates.length; j++) {
      if (Math.abs(daysDiff(dates[j], dt)) <= 3) cand.push(j);
    }
    if (tot > 0) {
      for (const j of cand) {
        const p0 = closes[j - 1], p1 = closes[j];
        if (!(p0 > 0) || !(p1 > 0)) continue;
        if (tot / p0 < 0.025) continue;   // 小额常规分红不强修, 避免干扰正常波动
        const drop = p0 - p1;
        if (drop > 0 && Math.abs(drop - tot) <= Math.max(0.35 * tot, 0.01 * p0)) {
          const scale = (p0 - tot) / p0;
          if (scale <= 0.05) continue;
          for (let k = 0; k < j; k++) closes[k] *= scale;
          return 1;
        }
      }
      return 0;
    } else if (isEx) {
      // 无金额(实物分派等): 仅兜底修复除息日附近 >40% 的极端缺口
      for (const j of cand) {
        const p0 = closes[j - 1], p1 = closes[j];
        if (!(p0 > 0) || !(p1 > 0)) continue;
        if (p1 / p0 <= 0.60) {
          const r = p1 / p0;
          for (let k = 0; k < j; k++) closes[k] *= r;
          return 1;
        }
      }
    }
    return 0;
  }

  // allowPartial=true: 行情区间不完整时(如最新一期财报后交易日不足)按可用区间截取
  // 横轴统一以反应首日(ri)为 t=0, 基准日(ri-1)为 t=-1 (累计涨跌=0.00%), 与后端事件研究口径完全一致
  function buildQSeries(rows, ev, type, allowPartial) {
    const dates = rows.map(r => r[0]);
    const closes = rows.map(r => +r[1]);
    const amounts = rows.map(r => +r[3] || 0);
    const isExDiv = type === '派息' && /除息|除权|以股代息/.test(String(ev.st || ''));
    const rawTm = earningsTiming(rows, -1, ev);
    const win = resolveEventWindow(dates, ev.d, rawTm, isExDiv);
    if (!win) return null;
    const { ei, ri, baseIdx, tcls } = win;
    if (type === '派息') repairDivGapsCloses(curCode, curMkt, dates, closes, ev.d, isExDiv);
    const full = (ri >= QPRE && ri + QPOST < rows.length);
    if (!full && !allowPartial) return null;
    const base = closes[baseIdx];
    if (!base || base <= 0) return null;
    const rebaseT = baseIdx - ri;   // 恒为 -1 (反应首日前一交易日收盘=0%)
    const tA = Math.max(-QPRE, -ri);
    const tB = Math.min(QPOST, rows.length - 1 - ri);
    if (tB - tA < 3) return null;
    const pts = [];
    for (let t = tA; t <= tB; t++) {
      const i = ri + t;
      pts.push({
        t, date: dates[i], close: closes[i], amount: amounts[i],
        cum: +((closes[i] / base - 1) * 100).toFixed(2),
        chg: i > 0 ? +((closes[i] / closes[i - 1] - 1) * 100).toFixed(2) : 0
      });
    }
    return {
      ev, ei, ri, baseIdx, tm: tcls,
      baseDate: dates[baseIdx], reactDate: dates[ri],
      pts, base, rebaseT, tA, tB, zeroIdx: -tA, partial: !full
    };
  }

  // 财报口径: 从 desc 提取财年季度(如 2024-12 年报 -> FY2024, 2025-03 -> 2025Q1)
  const FQ_NAME = { 3: '一季报', 6: '中报', 9: '三季报', 12: '年报' };
  function fiscalInfo(ev) {
    const txt = String((ev && ev.desc) || '');
    const kind = (ev && ev.st) || '';
    const m = txt.match(/(\d{4})-(\d{2})/);
    const yoyM = txt.match(/净利同比([+-]?[\d.]+%)/);
    if (!m) return { fq: '', kind, yoy: yoyM ? yoyM[1] : '' };
    const y = m[1], mo = +m[2];
    let fq;
    if (mo === 12) fq = 'FY' + y;
    else if (mo === 6) fq = y + 'H1';
    else if (mo % 3 === 0) fq = y + 'Q' + (mo / 3);
    else fq = y + '-' + m[2];
    return { fq, kind: kind || FQ_NAME[mo] || '', yoy: yoyM ? yoyM[1] : '' };
  }

  // 迷你折线(内联 SVG): 单期业绩 前1周→后2周 累计涨跌, 红涨绿跌
  function sparkSVG(pts, zeroIdx, baseIdx) {
    const W = 176, H = 44, padX = 5, padY = 5;
    if (!pts || pts.length < 3) return '<span class="dim" style="font-size:11px">行情区间不足</span>';
    const vals = pts.map(p => p.cum);
    let mn = Math.min(0, ...vals), mx = Math.max(0, ...vals);
    if (mx - mn < 0.8) { const c = (mx + mn) / 2; mn = c - 0.4; mx = c + 0.4; }
    const n = pts.length;
    const X = i => padX + i * (W - padX * 2) / (n - 1);
    const Y = v => H - padY - (v - mn) / (mx - mn) * (H - padY * 2);
    const last = vals[n - 1];
    const col = last >= 0 ? UP : DOWN;
    const line = pts.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.cum).toFixed(1)).join(' ');
    const area = line + ` L${X(n - 1).toFixed(1)} ${H - padY} L${X(0).toFixed(1)} ${H - padY} Z`;
    const ex = X(zeroIdx);            // 事件日
    const bx = X(Math.max(0, Math.min(n - 1, baseIdx)));   // 0% 基准点
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">`
      + `<line x1="0" y1="${Y(0).toFixed(1)}" x2="${W}" y2="${Y(0).toFixed(1)}" stroke="#dfe4ea" stroke-width="1" stroke-dasharray="3 3"/>`
      + `<path d="${area}" fill="${col}" fill-opacity=".10"/>`
      + `<path d="${line}" fill="none" stroke="${col}" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>`
      + `<line x1="${ex.toFixed(1)}" y1="1" x2="${ex.toFixed(1)}" y2="${H - 1}" stroke="#c8322b" stroke-width="1" stroke-dasharray="2 2" opacity=".6"/>`
      + `<circle cx="${bx.toFixed(1)}" cy="${Y(0).toFixed(1)}" r="2.1" fill="#fff" stroke="#8a94a0" stroke-width="1.2"/>`
      + `<circle cx="${X(n - 1).toFixed(1)}" cy="${Y(last).toFixed(1)}" r="2.6" fill="${col}"/>`
      + `</svg>`;
  }

  // 分期表(业绩/派息): 每行一期(日期 + 前后走势迷你折线 + 备注)
  function drawPeriodTable(kind, rows, list, idx, tableId) {
    const isEarn = kind === '业绩';
    let body = '';
    list.forEach((e, k) => {
      const s2 = buildQSeries(rows, e, kind, true);
      let spark = '<span class="dim" style="font-size:11px">行情区间不足</span>';
      let cumTxt = '<span class="dim">—</span>';
      let note = '';
      if (s2) {
        spark = sparkSVG(s2.pts, s2.zeroIdx, s2.zeroIdx + s2.rebaseT);
        const lastCum = s2.pts[s2.pts.length - 1].cum;
        cumTxt = `<b class="${lastCum >= 0 ? 'up' : 'down'}">${lastCum > 0 ? '+' : ''}${fmt(lastCum, 2)}%</b>`
          + (s2.partial ? '<span class="dim" style="font-size:10px" title="该期事件后交易日不足2周, 按已有区间计算">*</span>' : '');
      }
      if (isEarn) {
        const fi = fiscalInfo(e);
        const tmBadge = (s2 && s2.tm && s2.tm !== '未知')
          ? `<span class="badge-tm ${TM_CLS[s2.tm] || 'badge-unknown'}">${TM_LABEL[s2.tm] || s2.tm}</span>` : '';
        note = `<b class="fq">${esc(fi.fq || '—')}</b> <span class="dim">${esc(fi.kind || '')}</span>`
          + (fi.yoy ? ` <span class="dim qyoy">净利同比 ${esc(fi.yoy)}</span>` : '') + tmBadge;
      } else {
        // 派息: 子类徽标 + 方案(去掉冗长的含税括号)
        const st = String(e.st || '派息');
        const cls = /预案/.test(st) ? 'qtag qtag-plan' : (/送|转增/.test(st) ? 'qtag qtag-split'
          : (/以股代息/.test(st) ? 'qtag qtag-scrip' : 'qtag qtag-cash'));
        let plan = String(e.desc || '').replace(/^(除权除息|分红预案)\s*[:：]\s*/, '')
          // 兜底: 派息备注只展示现金分红, 剥离混合方案里混入的送股/转增(股数跳变统一归入合股拆股)
          .replace(/(\d)((?:[送转]\s*[\d.]+\s*股?)+)/g, '$1')
          .replace(/\s*[送转]\s*[\d.]+\s*股/g, '')
          .replace(/[（(]含税[^)）]*[)）]/g, '').trim();
        note = `<span class="${cls}">${esc(st)}</span>`
          + (plan ? ` <span class="qplan" title="${esc(e.desc || '')}">${esc(plan)}</span>` : '');
      }
      // 美股财报用 SEC 精确时刻换算的北京时间统一展示; 港股/A股公告时间本身即北京时间
      const x = e.x || {};
      const bjLine = isEarn && x.bj ? `<span class="qbj">${esc(x.bj)}</span>` : '';
      body += `<tr data-q="${k}"${k === idx ? ' class="on"' : ''} title="${esc(e.desc || '')}">`
        + `<td class="num"><b>${esc(e.d)}</b>${bjLine}${k === idx ? '<span class="qsel">当前</span>' : ''}</td>`
        + `<td class="sparkcell">${spark}</td>`
        + `<td class="num">${cumTxt}</td>`
        + `<td class="qcell-note">${note}</td></tr>`;
    });
    const el = $(tableId);
    const unit = isEarn ? '期业绩' : '次派息';
    el.innerHTML = '<div class="qspark-cap">最近 ' + list.length + ' ' + unit + '（新 → 旧）· 每行一期，迷你折线为前1周→后2周累计涨跌，'
      + '<span style="color:#c8322b">红色虚线</span>为事件日，<span class="dim">空心点为 0% 基准</span>；点击任意一行切换上方图表</div>'
      + '<table class="qspark-tbl"><thead><tr><th>' + (isEarn ? '业绩日期' : '派息日期')
      + '</th><th>前后走势（-5 → +10 交易日）</th><th>区间累计</th><th>备注（'
      + (isEarn ? '财年季度' : '方案') + '）</th></tr></thead><tbody>'
      + body + '</tbody></table>';
    el.classList.add('no-cap');
    el.querySelectorAll('tr[data-q]').forEach(tr => {
      tr.onclick = () => {
        if (isEarn) { earnQIdx = +tr.dataset.q; drawQuarter('业绩'); }
        else { divQIdx = +tr.dataset.q; drawQuarter('派息'); }
      };
    });
  }

  const Q_COLOR = '#2b6e7a';
  function drawQuarter(kind) {
    const isEarn = kind === '业绩';
    const chartId = isEarn ? 'earnQChart' : 'divQChart';
    const tableId = isEarn ? 'earnQTable' : 'divQTable';
    const metaId = isEarn ? 'earnQMeta' : 'divQMeta';
    const posId = isEarn ? 'earnQPos' : 'divQPos';
    const rows = KL_CACHE[curMkt + ':' + curCode] || [];
    const list = getQEvents(kind);
    let idx = isEarn ? earnQIdx : divQIdx;
    const qBlk = isEarn ? null : $('divQBlk');
    if (!rows.length || !list.length) {
      // 派息区块无任何数据时整体隐藏, 不留大片空白
      if (qBlk) qBlk.style.display = 'none';
      $(metaId).innerHTML = '该标的暂无' + kind + '事件数据。';
      $(tableId).innerHTML = '';
      $(posId).textContent = '';
      if (isEarn && earnQChart) { earnQChart.dispose(); earnQChart = null; }
      if (!isEarn && divQChart) { divQChart.dispose(); divQChart = null; }
      $(chartId).innerHTML = '<div class="empty">暂无数据</div>';
      return;
    }
    if (qBlk) qBlk.style.display = '';
    if (idx >= list.length) idx = 0;
    // 若当前事件缺少足够行情区间, 自动跳到最近一期可用的事件
    let S = buildQSeries(rows, list[idx], kind);
    let realIdx = idx;
    if (!S) {
      for (let k = 0; k < list.length; k++) {
        const cand = buildQSeries(rows, list[k], kind);
        if (cand) { S = cand; realIdx = k; break; }
      }
    }
    if (!S) {
      $(metaId).innerHTML = '该标的近期的' + kind + '事件均缺少完整的前1周/后2周行情区间，暂无法绘制走势图。';
      $(posId).textContent = '';
      // 表格仍按可用区间展示, 便于对照
      drawPeriodTable(kind, rows, list, 0, tableId);
      if (isEarn && earnQChart) { earnQChart.dispose(); earnQChart = null; }
      if (!isEarn && divQChart) { divQChart.dispose(); divQChart = null; }
      $(chartId).innerHTML = '<div class="empty">行情区间不足，暂无走势图</div>';
      return;
    }
    idx = realIdx;
    if (isEarn) earnQIdx = idx; else divQIdx = idx;
    const ev = list[idx];
    $(posId).textContent = `第${idx + 1}/${list.length}次`;
    // 说明文字: 明确展示公告日 / 基准日(前收=0%) / 反应首日(t=0)
    let meta = `<b>${esc(curName)}</b> · 公告/事件日 ${esc(ev.d)}`;
    const _x = ev.x || {};
    if (isEarn && _x.bj) meta += ` <span class="dim">· 北京 ${esc(_x.bj)}</span>`;
    meta += ` · 基准日(0%) <b>${esc(S.baseDate)}</b> → 反应首日 <b>${esc(S.reactDate)}</b>`;
    if (isEarn) {
      const fchg = S.pts.find(p => p.t === 0);
      meta += ` · <span class="badge-tm ${TM_CLS[S.tm] || 'badge-unknown'}">${TM_LABEL[S.tm] || S.tm}</span> 首日 <b class="${fchg && fchg.chg >= 0 ? 'up' : 'down'}">${fchg ? (fchg.chg > 0 ? '+' : '') + fchg.chg : '—'}%</b>`;
    } else {
      const fchg = S.pts.find(p => p.t === 0);
      meta += ` · 首日 <b class="${fchg && fchg.chg >= 0 ? 'up' : 'down'}">${fchg ? (fchg.chg > 0 ? '+' : '') + fchg.chg : '—'}%</b>`;
    }
    $(metaId).innerHTML = meta;

    // 图: 单条标准折线(不平滑), 虚线固定在 t=0(反应首日), t=-1 为 0% 基准
    const xAxis = [];
    for (let t = -QPRE; t <= QPOST; t++) xAxis.push(t === 0 ? '反应首日' : (t > 0 ? '+' + t : String(t)));
    const oldChart = isEarn ? earnQChart : divQChart;
    if (oldChart) oldChart.dispose();
    if (isEarn) earnQChart = echarts.init($(chartId)); else divQChart = echarts.init($(chartId));
    const c = isEarn ? earnQChart : divQChart;
    c.setOption({
      animation: false,
      legend: { data: ['累计涨跌'], top: 0, textStyle: { fontSize: 10.5, color: '#6b7580' } },
      tooltip: { trigger: 'axis', confine: true, formatter: p => {
        const pt = S.pts[p[0].dataIndex];
        return `<b>${xAxis[p[0].dataIndex]} · ${pt.date}</b><br>收盘(前复权): <b>${fmt(pt.close, 2)}</b><br>累计涨跌: <b class="${pt.cum >= 0 ? 'up' : 'down'}">${pt.cum > 0 ? '+' : ''}${pt.cum}%</b><br>当日涨跌: <b class="${pt.chg >= 0 ? 'up' : 'down'}">${pt.chg > 0 ? '+' : ''}${pt.chg}%</b>`;
      }},
      grid: { left: 48, right: 16, top: 34, bottom: 30 },
      xAxis: { type: 'category', data: xAxis, axisLabel: { fontSize: 9.5, color: '#6b7580', interval: 1 }, axisLine: { lineStyle: { color: '#e3e6ea' } } },
      yAxis: { type: 'value', axisLabel: { fontSize: 9.5, color: '#6b7580', formatter: v => v + '%' }, splitLine: { lineStyle: { color: '#eef1f4' } } },
      series: [{
        name: '累计涨跌', type: 'line', data: S.pts.map(p => p.cum), showSymbol: false, smooth: false,
        lineStyle: { color: Q_COLOR, width: 2.2 }, itemStyle: { color: Q_COLOR },
        areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: 'rgba(43,110,122,.18)' }, { offset: 1, color: 'rgba(43,110,122,0)' }]) },
        markLine: { silent: true, symbol: 'none', data: [
          { xAxis: '反应首日', lineStyle: { color: '#c8322b', type: 'dashed', width: 1.4 }, label: { formatter: '反应首日', fontSize: 10, color: '#c8322b', position: 'insideEndTop' } },
          { yAxis: 0, lineStyle: { color: '#b9c2cc', type: 'dashed', width: 1 }, label: { show: false } }
        ]}
      }]
    });
    c.resize();

    // 表格: 每行一期(日期 + 前后走势迷你折线 + 备注)
    drawPeriodTable(kind, rows, list, idx, tableId);
  }

  function renderQuarterCharts() {
    if (!curCode) { $('quarterWrap').style.display = 'none'; return; }
    $('quarterWrap').style.display = 'block';
    earnQIdx = 0; divQIdx = 0;   // 默认显示最新一期
    drawQuarter('业绩');
    drawQuarter('派息');
  }

  // 季度图左右切换: 索引增大=更早一期, 减小=更新一期(0=最新)
  function quarterNav(kind, delta) {
    const isEarn = kind === '业绩';
    const list = getQEvents(kind);
    if (!list.length) return;
    let idx = isEarn ? earnQIdx : divQIdx;
    idx = Math.max(0, Math.min(list.length - 1, idx + delta));
    if (isEarn) earnQIdx = idx; else divQIdx = idx;
    drawQuarter(kind);   // 直接切换对应图表
  }

  // ---------- 平均走势研究 ----------
  const MKT_LABEL = {all:'全部市场', a:'A股', hk:'港股', us:'美股'};
  const MKT_CNT_KEY = {all:'all', a:'a', hk:'hk', us:'us'};
  function getCurveGroup(t, mkt) {
    if (mkt === 'all') return (D.curves || {})[t];
    const by = D.curvesByMkt || {};
    return (by[mkt] || {})[t];
  }
  // 实时从 D.events 汇总分市场事件数(兜底保护: 即使 eventCounts 被扁平化也能准确显示)
  const LIVE_EVENT_COUNTS = (function () {
    const out = {};
    Object.values(D.events || {}).forEach(v => {
      const mk = v.mkt || '';
      (v.ev || []).forEach(e => {
        const t = e.t;
        if (!out[t]) out[t] = { all: 0, a: 0, hk: 0, us: 0 };
        out[t].all++;
        if (mk in out[t]) out[t][mk]++;
      });
    });
    return out;
  })();
  function eventCnt(t, mkt) {
    const k = MKT_CNT_KEY[mkt] || 'all';
    const ec = (D.eventCounts || {})[t];
    if (ec && typeof ec === 'object' && ec[k] != null) return ec[k];
    return (LIVE_EVENT_COUNTS[t] && LIVE_EVENT_COUNTS[t][k]) || 0;
  }
  function renderResearch() {
    // 回购等事件只进个股事件列表, 不进近5年平均走势研究
    const researchEx = new Set(D.researchExclude || []);
    const types = (D.types || []).filter(t => !researchEx.has(t));
    // 市场筛选标签
    const mkts = ['all', ...(D.markets3 || ['a','hk','us'])];
    $('mktTabs').innerHTML = mkts.map(m =>
      `<button class="ctab ${m === researchMkt ? 'on' : ''}" data-mkt="${m}">${MKT_LABEL[m] || m}</button>`).join('');
    $('mktTabs').querySelectorAll('.ctab').forEach(b => {
      b.onclick = () => {
        researchMkt = b.dataset.mkt;
        researchSub = '全部';
        researchSamplesOpen = false;
        renderResearch();
      };
    });

    // 事件大类标签(带当前市场事件次数; 该市场无事件时直接显示 0, 不错用全市场曲线样本数)
    $('researchTabs').innerHTML = types.map(t => {
      const n = eventCnt(t, researchMkt);
      return `<button class="ctab ${t === curType ? 'on' : ''}" data-type="${t}">${t}<span class="tabcnt">${n}</span></button>`;
    }).join('');
    $('researchTabs').querySelectorAll('.ctab').forEach(b => {
      b.onclick = () => {
        curType = b.dataset.type;
        researchSub = '全部';
        researchSamplesOpen = false;
        $('researchTabs').querySelectorAll('.ctab').forEach(x => x.classList.remove('on'));
        b.classList.add('on');
        // 同步左侧标签
        $('evTypeTabs').querySelectorAll('.etype').forEach(x => x.classList.toggle('on', x.dataset.type === curType));
        if (curCode) updateEventSwitch();
        renderResearch();
      };
    });

    // 细分(取当前市场的曲线分组)
    if (D.sharded) {
      const needMkts = (researchMkt === 'all' && researchMcap !== 'all') ? ['a', 'hk', 'us']
        : (researchMkt !== 'all' ? [researchMkt] : []);
      const missing = needMkts.filter(mk => !(D.curvesByMkt && D.curvesByMkt[mk]));
      if (missing.length) {
        Promise.all(missing.map(ensureMarketCurves)).then(() => renderResearch());
        return;
      }
    }
    const grp = getCurveGroup(curType, researchMkt);
    let subs = [];
    if (grp && grp.subs) subs = Object.keys(grp.subs);
    const allSubs = ['全部', ...subs];
    if (!researchSub || allSubs.indexOf(researchSub) < 0) researchSub = '全部';
    $('subTabs').innerHTML = allSubs.map(s =>
      `<button class="ctab ${s === researchSub ? 'on' : ''}" data-sub="${s}">${s}</button>`).join('');
    $('subTabs').querySelectorAll('.ctab').forEach(b => {
      b.onclick = () => { researchSub = b.dataset.sub; researchSamplesOpen = false; renderResearch(); };
    });

    // 市值分类(小型/中型/大型) + 门槛设置
    const _cfgRows = ['a', 'hk', 'us'].map(m => {
      const c = mcapCfg[m];
      return `<div class="mcap-row"><span class="mcap-mk">${MKT_LABEL[m]}</span>` +
        `<label>小型 &lt; <input type="number" min="1" step="1" data-mcap="${m}" data-i="0" value="${c[0]}"> 亿</label>` +
        `<label>大型 &gt; <input type="number" min="1" step="1" data-mcap="${m}" data-i="1" value="${c[1]}"> 亿</label>` +
        `<span class="mcap-note">中型介于两者之间 · 单位${MCAP_CUR[m]}</span></div>`;
    }).join('');
    $('mcapTabs').innerHTML = ['all', 'small', 'mid', 'large'].map(k =>
      `<button class="ctab ${k === researchMcap ? 'on' : ''}" data-mcapk="${k}">${MCAP_LABEL[k]}</button>`).join('') +
      `<button class="mcap-cfg-btn" id="mcapCfgBtn">${mcapCfgOpen ? '收起门槛 ▴' : '调整门槛 ▾'}</button>`;
    $('mcapTabs').querySelectorAll('.ctab').forEach(b => {
      b.onclick = () => { researchMcap = b.dataset.mcapk; researchSamplesOpen = false; renderResearch(); };
    });
    $('mcapCfgBtn').onclick = () => { mcapCfgOpen = !mcapCfgOpen; renderResearch(); };
    $('mcapCfg').innerHTML = mcapCfgOpen
      ? `<div class="mcap-cfg">${_cfgRows}<div class="mcap-cfg-foot">门槛修改后立即生效，并自动记忆在本机浏览器。默认：A股 100/1000亿、港股 60/500亿、美股 100/1000亿；小型 &lt; 小门槛 ≤ 中型 ≤ 中门槛 &lt; 大型。</div></div>`
      : '';
    if (mcapCfgOpen) {
      $('mcapCfg').querySelectorAll('input').forEach(inp => {
        inp.onchange = () => {
          const m = inp.dataset.mcap, i = +inp.dataset.i;
          let v = parseFloat(inp.value);
          if (!(v > 0)) { inp.value = mcapCfg[m][i]; return; }
          const nv = mcapCfg[m].slice();
          nv[i] = v;
          if (nv[0] >= nv[1]) { if (i === 0) nv[1] = nv[0] * 10; else nv[0] = Math.max(1, Math.round(nv[1] / 10)); }
          mcapCfg[m] = nv; saveMcapCfg();
          // 延迟重绘: 避免在输入框 blur/change 事件中直接替换其父节点 innerHTML
          setTimeout(renderResearch, 0);
        };
      });
    }

    const baseCurve = researchSub === '全部' ? (grp && grp.all) : (grp && grp.subs && grp.subs[researchSub]);
    const analysis = (D.analysis || {})[curType] || '暂无分析。';
    const mktName = MKT_LABEL[researchMkt] || researchMkt;
    $('researchAnalysis').innerHTML = `<h4>${esc(curType)} · ${esc(researchSub)}${researchMcap === 'all' ? '' : ' · ' + esc(MCAP_LABEL[researchMcap])} · ${esc(mktName)} — 解读</h4>${esc(analysis)}`;
    const x = D.curveX || [];
    // 市值分档: 用逐样本完整曲线(sc)按门槛实时重算(与后端同一等权口径)
    let curve = baseCurve;
    let mcapNoData = false;
    if (researchMcap !== 'all' && baseCurve) {
      // 全部市场下做市值分档时, 合并三个分市场的逐样本曲线(各30个),
      // 样本量更足且不会因"全部"曲线只取最近60个而被单一市场占满。
      let src = null;
      if (researchMkt === 'all') {
        const scs = [], rss = [];
        ['a', 'hk', 'us'].forEach(mk => {
          const gg = ((D.curvesByMkt || {})[mk] || {})[curType];
          const node = researchSub === '全部' ? (gg && gg.all) : (gg && gg.subs && gg.subs[researchSub]);
          if (node && Array.isArray(node.sc) && Array.isArray(node.samples) && node.sc.length === node.samples.length) {
            node.sc.forEach((it, i) => { scs.push(it); rss.push(node.samples[i]); });
          }
        });
        if (scs.length) src = { sc: scs, samples: rss };
      }
      if (!src && Array.isArray(baseCurve.sc) && Array.isArray(baseCurve.samples) && baseCurve.sc.length === baseCurve.samples.length) {
        src = { sc: baseCurve.sc, samples: baseCurve.samples };
      }
      if (src) {
        const cs = [], rs = [];
        src.sc.forEach((it, i) => {
          const r = src.samples[i];
          if (mcapBucket(it[0], r[1]) === researchMcap) { cs.push(it[1]); rs.push(r); }
        });
        const arr2 = avgCurves(cs);
        curve = (cs.length >= 3 && arr2.length) ? { n: cs.length, curve: arr2, samples: rs } : null;
      } else { curve = null; mcapNoData = true; }
    }
    if (!curve || !curve.curve || !x.length) {
      const _why = mcapNoData
        ? '该细分曲线由参考站样本构建，暂无逐样本市值数据，无法按市值分档（可切回「全部」）。'
        : (researchMcap !== 'all'
          ? `${mktName} · ${MCAP_LABEL[researchMcap]}在当前门槛下样本不足（需≥3只），可放宽门槛或切回「全部」。`
          : `${mktName}暂无足够样本，试试切换市场或其他细分类型。`);
      $('researchMeta').textContent = mcapNoData ? _why : `${mktName} · 该细分暂无足够样本（需≥3只）。`;
      if (researchChart) { researchChart.dispose(); researchChart = null; }
      $('researchChart').innerHTML = `<div class="empty">${esc(_why)}</div>`;
      $('researchSamples').style.display = 'none';
      return;
    }
    const arr = curve.curve;
    const up = curType === '入通' && researchSub === '剔除港股通' ? DOWN : UP;
    const fmtPct = v => v == null ? '—' : `${v > 0 ? '+' : ''}${v}%`;
    const clsPct = v => v == null ? 'flat' : (v >= 0 ? 'up' : 'down');
    const _isIPO = curType === 'IPO';
    const _baseLabel = _isIPO ? (arr[30] === 0 ? '首日收盘为基准(无发行价数据) · 上市首日' : '发行价为基准 · 上市首日') : '事件日(反应首日)';
    const _baseVal = arr[30];
    const _hasSamples = Array.isArray(curve.samples) && curve.samples.length > 0;
    $('researchMeta').innerHTML = `${mktName} · ${researchMcap === 'all' ? '' : `市值分档 <b>${MCAP_LABEL[researchMcap]}</b> · `}事件 <b>${eventCnt(curType, researchMkt)}</b> 次 · 曲线样本 <b>${curve.n}</b> 只 · ${_baseLabel} <b class="${clsPct(_baseVal)}">${fmtPct(_baseVal)}</b> → 后60日 <b class="${clsPct(arr[arr.length - 1])}">${fmtPct(arr[arr.length - 1])}</b>` +
      (_hasSamples ? ` · <button class="rs-toggle" id="rsToggle">${researchSamplesOpen ? '收起样本' : '查看 ' + curve.samples.length + ' 个样本明细'} ${researchSamplesOpen ? '▴' : '▾'}</button>` : '');
    if (_hasSamples) {
      $('rsToggle').onclick = () => { researchSamplesOpen = !researchSamplesOpen; renderResearch(); };
    }
    if (researchChart) { researchChart.dispose(); researchChart = null; }
    researchChart = echarts.init($('researchChart'));
    researchChart.setOption({
      animation: false,
      grid: { left: 52, right: 20, top: 24, bottom: 34 },
      tooltip: { trigger: 'axis', formatter: p => `第 ${p[0].axisValue} 交易日<br><b>${p[0].value > 0 ? '+' : ''}${p[0].value}%</b>` },
      xAxis: { type: 'category', data: x, axisLabel: { fontSize: 9, color: '#6b7580', interval: 9, formatter: v => (v > 0 ? '+' : '') + v }, axisLine: { lineStyle: { color: '#e3e6ea' } } },
      yAxis: { type: 'value', axisLabel: { fontSize: 9, color: '#6b7580', formatter: v => v + '%' }, splitLine: { lineStyle: { color: '#eef1f4' } } },
      series: [{
        type: 'line', data: arr, showSymbol: false, smooth: true,
        lineStyle: { color: up, width: 2.2 },
        areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: up === DOWN ? 'rgba(31,138,95,.22)' : 'rgba(200,50,43,.22)' }, { offset: 1, color: 'rgba(255,255,255,0)' }]) },
        markLine: { silent: true, symbol: 'none', data: [{ xAxis: 30, lineStyle: { color: '#888', type: 'dashed', width: 1 }, label: { formatter: '事件日', fontSize: 10, color: '#666', position: 'insideEndTop' } }] }
      }]
    });
    if (researchChart) researchChart.resize();
    renderResearchSamples(curve, _isIPO);
  }
  let researchSub = '全部';
  let researchMkt = 'all';   // 研究区市场筛选: all/a/hk/us
  let researchSamplesOpen = false;   // 样本明细展开状态
  // ---------- 市值分类(小型/中型/大型) 门槛, 本机记忆 ----------
  // 门槛按市场分别设置(本币: A股人民币 / 港股港元 / 美股美元), 默认:
  //   A股 100/1000亿, 港股 60/500亿, 美股 100/1000亿
  // 小型 < 小门槛 <= 中型 <= 中门槛 < 大型
  const MCAP_DEFAULT = { a: [100, 1000], hk: [60, 500], us: [100, 1000] };
  const MCAP_KEY = 'ev_mcap_cfg_v1';
  const MCAP_LABEL = { all: '全部', small: '小型股', mid: '中型股', large: '大型股' };
  const MCAP_CUR = { a: '人民币', hk: '港元', us: '美元' };
  let mcapCfg = (function () {
    const r = {};
    let o = null;
    try { o = JSON.parse(localStorage.getItem(MCAP_KEY) || 'null'); } catch (e) { o = null; }
    ['a', 'hk', 'us'].forEach(m => {
      const v = o && Array.isArray(o[m]) ? o[m] : null;
      r[m] = (v && v.length === 2 && v.every(x => typeof x === 'number' && isFinite(x) && x > 0))
        ? v.slice() : MCAP_DEFAULT[m].slice();
    });
    return r;
  })();
  let researchMcap = 'all';   // 市值分类: all/small/mid/large
  let mcapCfgOpen = false;    // 门槛设置面板展开状态
  function saveMcapCfg() {
    try { localStorage.setItem(MCAP_KEY, JSON.stringify(mcapCfg)); } catch (e) { /* 忽略隐私模式写入失败 */ }
  }
  function mcapBucket(mc, mkt) {
    if (mc == null || !isFinite(mc)) return null;
    const c = mcapCfg[mkt] || MCAP_DEFAULT[mkt] || MCAP_DEFAULT.a;
    if (mc < c[0]) return 'small';
    if (mc > c[1]) return 'large';
    return 'mid';
  }
  function avgCurves(list) {
    if (!list.length) return [];
    const n = list[0].length, out = [];
    for (let i = 0; i < n; i++) {
      let s = 0, k = 0;
      for (let j = 0; j < list.length; j++) {
        const v = list[j][i];
        if (v != null) { s += v; k++; }
      }
      out.push(k ? Math.round(s / k * 100) / 100 : null);
    }
    return out;
  }
  // 迷你走势 SVG (7个关键点: 事件日,+5,+10,+20,+30,+45,+60)
  function sparkline(vals, color) {
    if (!vals || !vals.length) return '';
    const w = 76, h = 22, pad = 2;
    const vv = vals.map(v => v == null ? 0 : v);
    const mn = Math.min(0, ...vv), mx = Math.max(0, ...vv);
    const span = (mx - mn) || 1;
    const pts = vv.map((v, i) => {
      const x = pad + i * (w - 2 * pad) / Math.max(1, vv.length - 1);
      const y = h - pad - (v - mn) / span * (h - 2 * pad);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    const y0 = h - pad - (0 - mn) / span * (h - 2 * pad);
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="vertical-align:middle">
      <line x1="${pad}" y1="${y0.toFixed(1)}" x2="${w - pad}" y2="${y0.toFixed(1)}" stroke="#c9ced4" stroke-width="0.7" stroke-dasharray="2 2"/>
      <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/>
    </svg>`;
  }
  // 渲染当前曲线对应的样本明细表
  function renderResearchSamples(curve, isIPO) {
    const box = $('researchSamples');
    if (!researchSamplesOpen || !curve || !curve.samples || !curve.samples.length) {
      box.style.display = 'none'; box.innerHTML = ''; return;
    }
    const rows = curve.samples;
    const pct = v => v == null ? '—' : `${v > 0 ? '+' : ''}${v}%`;
    const cls = v => v == null ? 'flat' : (v >= 0 ? 'up' : 'down');
    const baseTxt = isIPO
      ? '基准=发行价（无发行价时为首日收盘）'
      : '基准日(-1)=0%：盘前/盘中/非交易日(顺延下个交易日)=反应首日前收，盘后/未知=公告日收盘(次日反应)';
    // 明细行: [code, mkt, dt, st, desc, base, s0,s5,s10,s20,s30,s45,s60, mc, 至今, 时段]
    // 事件日=事件反应首日(盘前/盘中=公告当日; 盘后/非交易日/未知=下一交易日), 其值即事件日股价表现
    const body = rows.map((r, i) => {
      const code = r[0], m = r[1], dt = r[2], st = r[3] || '', desc = r[4] || '', base = r[5];
      const sp = r.slice(6, 13);   // 7点走势(事件日,+5,+10,+20,+30,+45,+60)
      const mc = (r.length > 13 && r[13] != null) ? r[13] : null;   // 总市值(亿, 本币)
      const since = (r.length > 14 && r[14] != null) ? r[14] : null; // 至今(相对基准)
      const tm = (r.length > 15 && r[15]) ? r[15] : '—';             // 发生时段
      const s0 = sp[0], s5 = sp[1], s20 = sp[3], s60 = sp[6];
      const nm = NAMES[code] || code;
      const color = (s60 != null && s60 >= 0) ? UP : DOWN;
      return `<tr data-code="${esc(code)}" title="点击查看 ${esc(nm)} 详情">
        <td class="rs-idx">${i + 1}</td>
        <td class="rs-code">${esc(code)}</td>
        <td class="rs-name">${esc(nm)}</td>
        <td class="rs-mkt">${MKT_LABEL[m] || m}</td>
        <td class="rs-date">${esc(dt)}</td>
        <td class="rs-st">${esc(st)}</td>
        <td class="rs-tm">${esc(tm)}</td>
        <td class="rs-spark">${sparkline(sp, color)}</td>
        <td class="rs-v ${cls(s0)}">${pct(s0)}</td>
        <td class="rs-v ${cls(s5)}">${pct(s5)}</td>
        <td class="rs-v ${cls(s20)}">${pct(s20)}</td>
        <td class="rs-v ${cls(since)}">${pct(since)}</td>
        <td class="rs-mc">${mc == null ? '—' : fmt(mc, 0) + '亿'}</td>
      </tr>`;
    }).join('');
    const tmCnt = {};
    rows.forEach(r => { const t = (r.length > 15 && r[15]) || '未知'; tmCnt[t] = (tmCnt[t] || 0) + 1; });
    const tmTxt = Object.keys(tmCnt).map(k => `${k} ${tmCnt[k]}`).join(' · ');
    box.innerHTML = `<div class="rs-head">
        <span><b>${rows.length}</b> 个样本 · 等权平均构成上图曲线 · ${esc(baseTxt)} · 时段：${esc(tmTxt)} · 走势：事件日→+60日</span>
        <button class="rs-close" id="rsClose" title="收起">收起 ✕</button>
      </div>
      <div class="rs-scroll"><table class="rs-table">
        <thead><tr><th>#</th><th>代码</th><th>名称</th><th>市场</th><th>事件日</th><th>类型</th><th>时段</th><th>走势</th><th title="事件反应首日：盘前/盘中=公告当日；盘后/非交易日/未知=下一交易日">事件日</th><th>+5日</th><th>+20日</th><th title="相对基准至今的累计涨跌幅（行情最新收盘）">至今</th><th>市值</th></tr></thead>
        <tbody>${body}</tbody>
      </table></div>`;
    box.style.display = '';
    $('rsClose').onclick = () => { researchSamplesOpen = false; box.style.display = 'none'; renderResearch(); };
    box.querySelectorAll('tr[data-code]').forEach(tr => {
      tr.style.cursor = 'pointer';
      tr.onclick = () => {
        const c = tr.dataset.code;
        $('skInput').value = c;
        const top = $('skInput').getBoundingClientRect().top + window.scrollY - 70;
        window.scrollTo({ top, behavior: 'smooth' });
        doLookup();
      };
    });
  }

  // ---------- 事件绑定 ----------
  $('skInput').addEventListener('input', e => suggest(e.target.value));
  $('skInput').addEventListener('keydown', e => { if (e.key === 'Enter') doLookup(); });
  $('skBtn').onclick = doLookup;
  document.querySelectorAll('.chip[data-sk]').forEach(b => b.onclick = () => { $('skInput').value = b.dataset.sk; doLookup(); });
  document.addEventListener('click', e => { if (!e.target.closest('.sk-field')) $('skSuggest').classList.remove('on'); });

  // 季度图左右切换箭头
  $('earnQPrev').onclick = () => quarterNav('业绩', -1);
  $('earnQNext').onclick = () => quarterNav('业绩', 1);
  $('divQPrev').onclick = () => quarterNav('派息', -1);
  $('divQNext').onclick = () => quarterNav('派息', 1);

  // 切换当前事件: 下拉选择与左右箭头共用, 保证箭头点击即时更新详情与图表
  function switchEvent(idx) {
    if (!curEvents.length) return;
    curIdx = ((idx % curEvents.length) + curEvents.length) % curEvents.length;
    $('evSelect').value = curIdx;
    renderEventDetail();
    const rows = KL_CACHE[curMkt + ':' + curCode] || [];
    drawStock(curCode, curName, rows, curEvents);
  }
  $('evSelect').onchange = e => switchEvent(+e.target.value);
  $('evPrev').onclick = () => switchEvent(curIdx - 1);
  $('evNext').onclick = () => switchEvent(curIdx + 1);

  window.addEventListener('resize', () => {
    if (stockChart) stockChart.resize();
    if (researchChart) researchChart.resize();
    if (earnQChart) earnQChart.resize();
    if (divQChart) divQChart.resize();
  });

  // ---------- 云端更新(workflow_dispatch + PAT) ----------
  const GH_REPO = 'kaizhu2/workbuddy';
  const GH_WORKFLOW = 'events-update.yml';
  const TOK_KEY = 'ev_gh_token';
  const getTok = () => { try { return localStorage.getItem(TOK_KEY) || ''; } catch (e) { return ''; } };
  const setTok = v => { try { v ? localStorage.setItem(TOK_KEY, v) : localStorage.removeItem(TOK_KEY); } catch (e) {} };
  let updPoll = null;
  function updBtn(state, label) {
    const b = $('evUpdBtn'); if (!b) return;
    b.classList.remove('busy','ok','err'); if (state) b.classList.add(state);
    b.disabled = (state === 'busy');
    const sp = b.querySelector('span'); if (sp) sp.textContent = label || '更新数据';
  }
  function updNote(html, state) {
    const n = $('evUpdNote'); if (!n) return;
    n.style.display = html ? 'block' : 'none';
    n.className = 'upd-note' + (state ? ' ' + state : '');
    if (html) n.innerHTML = html;
  }
  function openTok(msg) {
    const m = $('evTokMask'); if (!m) return;
    m.classList.add('on');
    const inp = $('evTokInput'); if (inp) inp.value = getTok();
    const err = $('evTokErr'); if (err) err.textContent = msg || '';
  }
  function closeTok() { const m = $('evTokMask'); if (m) m.classList.remove('on'); }
  async function ghFetch(url, opt) {
    const r = await fetch(url, opt);
    const txt = await r.text();
    let data = null; try { data = JSON.parse(txt); } catch (e) {}
    if (!r.ok) {
      const e = new Error((data && data.message) || ('HTTP ' + r.status));
      e.status = r.status; throw e;
    }
    return data;
  }
  async function triggerUpdate() {
    const tok = getTok();
    if (!tok) {
      updBtn('err', '需要 Token');
      updNote('手动更新需要 GitHub Token（classic token 勾选 <b>repo</b>）。点右侧 🔑 粘贴保存即可。', 'err');
      openTok('尚未设置 GitHub Token，粘贴后点「保存」再试。');
      setTimeout(() => updBtn('', null), 4000);
      return;
    }
    updBtn('busy', '触发中…');
    updNote('正在提交云端抓取任务…');
    try {
      await ghFetch(`https://api.github.com/repos/${GH_REPO}/actions/workflows/${GH_WORKFLOW}/dispatches`, {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + tok, 'Accept': 'application/vnd.github+json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: 'main' })
      });
    } catch (err) {
      const m = String(err.message || err);
      if (err.status === 401 || /401/.test(m)) { setTok(''); openTok('Token 无效或已过期（401），请粘贴新的 token。'); }
      else if (err.status === 403 || /403/.test(m)) { openTok('Token 权限不足（403）：classic token 需勾选 repo；fine-grained 需本仓库 Actions 读写 + Contents 读。'); }
      updBtn('err', '触发失败');
      updNote('触发失败：' + esc(m), 'err');
      setTimeout(() => updBtn('', null), 6000);
      return;
    }
    updBtn('busy', '抓取中…');
    updNote('已提交云端任务：抓取三地最新公告与融资事件并回写仓库，通常 2–5 分钟。完成后点击下方刷新查看。');
    pollRun(0, tok);
  }
  function pollRun(n, tok) {
    clearTimeout(updPoll);
    if (n > 120) {
      updBtn('', null);
      updNote('任务运行较久，可到 <a href="https://github.com/' + GH_REPO + '/actions/workflows/' + GH_WORKFLOW + '" target="_blank" style="font-weight:600">Actions 页面 →</a> 查看，结束后刷新本页。', 'err');
      return;
    }
    updPoll = setTimeout(async () => {
      let run = null, err = null;
      try {
        const d = await ghFetch(`https://api.github.com/repos/${GH_REPO}/actions/workflows/${GH_WORKFLOW}/runs?per_page=1`, {
          headers: { 'Authorization': 'Bearer ' + tok, 'Accept': 'application/vnd.github+json' }
        });
        run = d && d.workflow_runs && d.workflow_runs[0];
      } catch (e) { err = e; }
      if (err && (err.status === 401 || err.status === 403)) { setTok(''); updBtn('err', 'Token 失效'); updNote('轮询失败：token 权限不足或已失效。', 'err'); return; }
      if (run && run.status === 'completed') {
        if (run.conclusion === 'success') {
          updBtn('ok', '已更新');
          updNote('✔ 云端抓取完成，新数据已写入。<a href="javascript:location.reload()" style="font-weight:600">刷新查看 →</a>', 'ok');
        } else {
          updBtn('err', '任务失败');
          updNote('云端任务未成功（' + esc(run.conclusion || '') + '），请查看 Actions 日志。', 'err');
        }
        return;
      }
      pollRun(n + 1, tok);
    }, 5000);
  }
  $('evUpdBtn').onclick = triggerUpdate;
  $('evTokBtn').onclick = () => openTok('');
  $('evTokCancel').onclick = closeTok;
  $('evTokClear').onclick = () => { setTok(''); $('evTokInput').value = ''; $('evTokErr').textContent = '已清除本地 token。'; };
  $('evTokSave').onclick = () => {
    const v = ($('evTokInput').value || '').trim();
    if (!/^gh[pousr]_|^github_pat_/.test(v)) { $('evTokErr').textContent = 'token 格式看起来不正确（应以 ghp_ / github_pat_ 等开头）。'; return; }
    setTok(v); closeTok(); triggerUpdate();
  };
  $('evTokMask').addEventListener('click', e => { if (e.target === $('evTokMask')) closeTok(); });

  // ---------- init ----------
  renderKPI();
  renderEvTypes();
  renderResearch();
})();
