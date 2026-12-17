/* 业务分部 / 核心 KPI 嵌入模块 · SegEmbed
 *
 * 供公司一页纸（onepager）在「财报收入流向」后展示分业务成长图、在「基本面补充→关键指标」
 * 后展示核心 KPI。数据两层，与 ../segments/ 页面同口径：
 *   1) 已入库公司：读 ../segments/data/co/{mkt}_{code}.json（云端每日更新）
 *   2) 未入库公司：浏览器端实时抓取兜底（移植 segments/app.js 的抓取逻辑，自包含 IIFE）
 *
 * 只暴露 window.SegEmbed = { load(sym), renderKpi(doc), renderChart(doc) }，
 * 内部全部私有，避免与 onepager/app.js 的全局符号（$ / S / ESC / N / EM 等）冲突。
 */
'use strict';

window.SegEmbed = (function () {
  const q1 = s => document.querySelector(s);
  const qa = s => Array.from(document.querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => { const f = typeof v === 'number' ? v : parseFloat(v); return isFinite(f) ? f : null; };
  const PALETTE = ['#2b5f8a', '#c8322b', '#d07a1e', '#159a8f', '#5b4a8a', '#a9812f',
    '#7a9a3d', '#b0576e', '#3f7fa5', '#8a6d3b', '#c05a2e', '#4a8a6d', '#9570b8', '#6b8f9e'];
  const CCY = { A: '人民币', HK: '港元', US: '美元' };
  const TAB_KEY = 'wb.segments.tab';
  const EM = 'https://datacenter-web.eastmoney.com/api/data/v1/get';
  const TXQ = 'https://qt.gtimg.cn/q=';

  let chart = null;
  let mode = (function () { try { return localStorage.getItem(TAB_KEY) || 'interim'; } catch (e) { return 'interim'; } })();
  let currentDoc = null;

  function fmtYi(v, digits) {
    if (v == null || !isFinite(v)) return '—';
    const a = Math.abs(v);
    const d = digits != null ? digits : (a >= 10000 ? 0 : a >= 100 ? 1 : a >= 10 ? 1 : 2);
    return v.toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function fmtPct(v, digits) {
    if (v == null || !isFinite(v)) return '—';
    return (v > 0 ? '+' : '') + v.toFixed(digits == null ? 1 : digits) + '%';
  }
  function clsOf(v) { return v == null ? '' : (v > 0 ? 'up' : v < 0 ? 'down' : 'flat'); }
  function card(rowEl, cards) {
    if (!rowEl) return;
    rowEl.innerHTML = cards.filter(Boolean).map(c => {
      const sub = c.s ? '<div class="kc-sub">' + c.s + '</div>' : '';
      return '<div class="kcard" style="--ac:' + (c.ac || 'var(--blue)') + '">'
        + '<div class="kc-lbl">' + c.l + '</div>'
        + '<div class="kc-val' + (c.sm ? ' sm' : '') + (c.cls ? ' ' + c.cls : '') + '">' + (c.v == null ? '—' : c.v) + '</div>'
        + sub + '</div>';
    }).join('');
  }

  /* ---------------- 数据：快照优先 → 实时兜底 ---------------- */

  // segments 快照文件名用完整 5 位港股代码（HK_00700.HK.json），
  // 而 onepager 的 sym.code 是 4 位（00700.HK），需用 hk5 补全。
  function snapCode(sym) {
    return (sym.mkt === 'HK' && sym.hk5) ? (sym.hk5 + '.HK') : sym.code;
  }
  function coFile(sym) {
    return '../segments/data/co/' + sym.mkt + '_' + snapCode(sym) + '.json';
  }

  async function loadDoc(sym) {
    try {
      const r = await fetch(coFile(sym) + '?t=' + Date.now(), { cache: 'no-store' });
      if (r.ok) {
        const j = await r.json();
        if (j && j.segments) return j;
      }
    } catch (e) { /* 走兜底 */ }
    return await fetchRemote(sym);
  }

  function emUrl(p) {
    return EM + '?' + Object.keys(p).map(k => k + '=' + encodeURIComponent(p[k])).join('&');
  }
  async function emGet(p, ms) {
    const ctl = ('AbortController' in window) ? new AbortController() : null;
    const t = ctl ? setTimeout(() => ctl.abort(), ms || 20000) : null;
    try {
      const r = await fetch(emUrl(p), { cache: 'no-store', signal: ctl ? ctl.signal : undefined });
      const j = await r.json();
      return ((j.result || {}).data) || [];
    } catch (e) { return []; } finally { if (t) clearTimeout(t); }
  }
  function usFilter(code) {
    return '(SECUCODE in ("' + ['.O', '.N', '.A', ''].map(s => code + s).join('","') + '"))';
  }
  function mktFilter(sym) {
    return sym.mkt === 'US' ? usFilter(sym.code) : '(SECUCODE="' + sym.code + '")';
  }
  async function txQuote(sym) {
    const tx = sym.mkt === 'A'
      ? ({ SH: 'sh', SZ: 'sz', BJ: 'bj' }[sym.code.split('.')[1]] || 'sh') + sym.code.split('.')[0]
      : (sym.mkt === 'HK' ? 'hk' : 'us') + sym.code.split('.')[0];
    try {
      const buf = await fetch(TXQ + tx).then(r => r.arrayBuffer());
      const txt = new TextDecoder('gbk').decode(buf);
      const m = txt.match(/="([^"]*)"/);
      return m ? m[1].split('~') : null;
    } catch (e) { return null; }
  }

  const DROP_RE = /合计|总计|抵销|抵消|消除部门间|其中\s*[:：]|其他\s*[（(]\s*补充\s*[)）]|其他补充/;
  const clean = s => String(s || '').replace(/\s+/g, '').replace(/（/g, '(').replace(/）/g, ')');
  const normKey = s => {
    let k = clean(s).toLowerCase().replace(/[()（）\s*·、,，。:/：\\/\-—_]+/g, '');
    if (k.startsWith('其他') && k.length > 2 && k.slice(2) !== '业务' && k.slice(2) !== '补充') k = k.slice(2);
    return k;
  };
  const FQ_MAP = { 一季报: 1, 中报: 2, 半年报: 2, 三季报: 3, 年报: 4 };
  function fqOf(name, date) {
    for (const k in FQ_MAP) if (String(name || '').includes(k)) return FQ_MAP[k];
    const m = /-(\d{2})$/.exec(date || '');
    return m ? ({ '03': 1, '06': 2, '09': 3, '12': 4 }[m[1]] || null) : null;
  }
  function fyOf(name, date) {
    const m = /(\d{4})/.exec(String(name || ''));
    return m ? parseInt(m[1], 10) : parseInt((date || '2000').slice(0, 4), 10);
  }

  async function remoteSegRows(sym) {
    const map = rows => rows.map(r => ({
      date: String(r.REPORT_DATE || '').slice(0, 10), name: r.REPORT_NAME || '',
      item: clean(sym.mkt === 'A' ? r.ITEM_NAME : (r.PRODUCT_NAME_SIMPLE || r.PRODUCT_NAME)),
      value: num(r.MAIN_BUSINESS_INCOME),
      total: sym.mkt === 'A' ? num(r.TOTAL_BUSINESS_INCOME) : null,
      type: sym.mkt === 'A' ? String(r.MAINOP_TYPE || '') : 'p',
      isTotal: sym.mkt === 'A' ? null : String(r.IS_TOTAL),
      ccy: sym.mkt === 'A' ? null : String(r.CURRENCY || '').toUpperCase(),
    }));
    if (sym.mkt === 'A') {
      return emGet({ reportName: 'RPT_F10_FN_MAINOP', columns: 'ALL', pageSize: '800', pageNumber: '1',
        source: 'F10', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: mktFilter(sym) }, 30000).then(map);
    }
    if (sym.mkt === 'HK') {
      return emGet({ reportName: 'RPT_HKF10_INFO_PRODUCTSTRUCTURE', columns: 'ALL', pageSize: '1200', pageNumber: '1',
        source: 'F10', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: mktFilter(sym) }, 30000).then(map);
    }
    return emGet({ reportName: 'RPT_USF10_INFO_PRODUCTSTRUCTURE', columns: 'ALL', pageSize: '1500', pageNumber: '1',
      source: 'SECURITIES', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: mktFilter(sym) }, 30000).then(map);
  }

  function buildPeriods(raw) {
    const byDate = {};
    raw.forEach(r => { if (r.date) (byDate[r.date] = byDate[r.date] || []).push(r); });
    const periods = [];
    Object.keys(byDate).forEach(d => {
      const rows = byDate[d];
      const fq = fqOf(rows[0].name, d);
      if (!fq) return;
      const fy = fyOf(rows[0].name, d);
      const types = new Set(rows.map(r => r.type));
      const tp = s => types.has(s) ? s : null;
      const tpref = tp('2') || tp('1') || tp('p') || '3';
      let total = null;
      rows.forEach(r => { if (r.isTotal === '1' && r.value) total = r.value; });
      if (total == null) rows.forEach(r => { if (r.total && total == null) total = r.total; });
      const parts = [], seen = new Set();
      rows.forEach(r => {
        if (r.type !== tpref) return;
        if (!r.item || DROP_RE.test(r.item) || seen.has(r.item)) return;
        if (!(r.value > 0)) return;
        seen.add(r.item);
        parts.push({ name: r.item, value: r.value });
      });
      if (!parts.length) return;
      parts.sort((a, b) => b.value - a.value);
      periods.push({ date: d, name: rows[0].name, fy, fq, annual: fq === 4,
        caliber: ({ '2': '产品', '1': '行业', '3': '地区', p: '产品' })[tpref],
        cumTotal: total || parts.reduce((s, p) => s + p.value, 0), parts });
    });
    periods.sort((a, b) => a.date < b.date ? -1 : 1);
    return periods;
  }

  const shareMap = p => {
    const tot = p.cumTotal || p.parts.reduce((s, x) => s + x.value, 0) || 0;
    const out = {};
    if (!tot) return out;
    p.parts.forEach(x => { const k = normKey(x.name); out[k] = (out[k] || 0) + x.value / tot; });
    return out;
  };
  const majorKeys = (p, th) => {
    th = th || 0.12;
    const tot = p.cumTotal || p.parts.reduce((s, x) => s + x.value, 0) || 0;
    if (!tot) return new Set();
    return new Set(p.parts.filter(x => x.value / tot >= th).map(x => normKey(x.name)));
  };
  function sameCaliber(a, b) {
    const ka = majorKeys(a), kb = majorKeys(b);
    const union = new Set([...ka, ...kb]);
    if (!union.size) return true;
    let inter = 0; ka.forEach(k => { if (kb.has(k)) inter++; });
    return inter / union.size >= 0.5;
  }
  // 修复东财偶发的「分部名↔金额」错配（如网易 2026Q1 游戏↔有道）
  function fixSwaps(periods) {
    const fixes = [];
    for (let i = 1; i < periods.length; i++) {
      const cur = periods[i], prev = periods[i - 1];
      const sc = shareMap(cur), sp = shareMap(prev);
      if (!Object.keys(sc).length || !Object.keys(sp).length) continue;
      const union = new Set([...Object.keys(sc), ...Object.keys(sp)]);
      if (union.size < 2) continue;
      let inter = 0; Object.keys(sc).forEach(k => { if (sp[k] != null) inter++; });
      if (inter / union.size < 0.75) continue;
      const keys = [...union].filter(k => sc[k] > 0 || sp[k] > 0);
      const applied = new Set();
      for (const a of keys) for (const b of keys) {
        if (a >= b || applied.has(a) || applied.has(b)) continue;
        if (Math.abs(sc[a] - (sp[b] || 0)) < 0.08 && Math.abs(sc[b] - (sp[a] || 0)) < 0.08
            && Math.abs(sc[a] - sp[a]) > 0.25 && Math.abs(sc[b] - sp[b]) > 0.25) {
          const xa = cur.parts.find(x => normKey(x.name) === a), xb = cur.parts.find(x => normKey(x.name) === b);
          if (!xa || !xb) continue;
          const t = xa.value; xa.value = xb.value; xb.value = t;
          applied.add(a); applied.add(b);
          fixes.push({ date: cur.date, text: '分部金额错配已修正：' + xa.name + ' ↔ ' + xb.name });
        }
      }
      if (applied.size) cur.parts.sort((x, y) => y.value - x.value);
    }
    return fixes;
  }

  function decumulate(periods) {
    const groups = {};
    periods.forEach(p => (groups[p.fy + '|' + p.caliber] = groups[p.fy + '|' + p.caliber] || []).push(p));
    const out = [];
    Object.values(groups).forEach(ps => {
      ps.sort((a, b) => a.fq - b.fq);
      let prev = null;
      ps.forEach(p => {
        const q = Object.assign({}, p);
        if (p.annual) { q.parts = p.parts; q.total = p.cumTotal; }
        else if (!prev) {
          if (p.fq > 2) { prev = p; return; }
          q.parts = p.parts; q.total = p.cumTotal;
        } else if (prev.fq === p.fq - 1) {
          const tot = p.cumTotal - prev.cumTotal;
          if (tot <= 0) { prev = p; return; }
          if (!sameCaliber(prev, p)) {
            // 口径切换：用总额差值 × 本期分部占比分摊，不跨口径直接相减
            const curTotal = p.cumTotal || p.parts.reduce((s, x) => s + x.value, 0);
            const parts = p.parts.filter(x => x.value > 0)
              .map(x => ({ name: x.name, value: Math.round(tot * x.value / curTotal * 1e4) / 1e4 }))
              .filter(x => x.value > 0);
            if (!parts.length) { prev = p; return; }
            q.parts = parts; q.total = Math.round(parts.reduce((s, x) => s + x.value, 0) * 1e4) / 1e4;
            q.caliberSwitched = true;
          } else {
            const pv = {};
            prev.parts.forEach(x => { const k = normKey(x.name); pv[k] = (pv[k] || 0) + x.value; });
            const parts = [];
            p.parts.forEach(x => {
              const v = x.value - (pv[normKey(x.name)] || 0);
              if (v > 0) parts.push({ name: x.name, value: Math.round(v * 1e4) / 1e4 });
            });
            if (!parts.length) { prev = p; return; }
            const gap = tot - parts.reduce((s, x) => s + x.value, 0);
            if (gap > tot * 0.005) {
              const ex = parts.find(x => x.name === '其他' || x.name === '其他业务');
              if (ex) ex.value = Math.round((ex.value + gap) * 1e4) / 1e4;
              else parts.push({ name: '其他/口径调整', value: Math.round(gap * 1e4) / 1e4 });
            }
            q.parts = parts.filter(x => x.value > 0);
            q.total = Math.round(q.parts.reduce((s, x) => s + x.value, 0) * 1e4) / 1e4;
          }
        } else { prev = p; return; }
        out.push(q);
        prev = p;
      });
    });
    out.sort((a, b) => a.date < b.date ? -1 : 1);
    return out;
  }

  function packSeries(sym, single, years, nInterim) {
    const byFy = {};
    single.forEach(p => { if (p.annual) byFy[p.fy] = p; });
    const annuals = Object.keys(byFy).map(k => byFy[k]).slice(-years);
    const interimsAll = single.filter(p => !p.annual);
    const hasQ = interimsAll.some(p => p.fq === 1 || p.fq === 3);
    single.forEach(p => {
      if (p.label !== undefined) return;
      if (p.fq === 2 && !hasQ) p.label = p.fy + 'H1';
      else p.label = p.annual ? 'FY' + p.fy : p.fy + 'Q' + p.fq;
    });
    const events = [];
    let prev = null;
    single.forEach(p => {
      if (prev) {
        const curKeys = new Set(p.parts.map(x => normKey(x.name)));
        const prevKeys = new Set(prev.parts.map(x => normKey(x.name)));
        const added = p.parts.map(x => x.name).filter(n => normKey(n) && !prevKeys.has(normKey(n)) && n !== '其他/口径调整');
        const removed = prev.parts.map(x => x.name).filter(n => normKey(n) && !curKeys.has(normKey(n)) && n !== '其他/口径调整');
        if (added.length || removed.length || p.caliber !== prev.caliber || p.caliberSwitched) {
          const msgs = [];
          if (p.caliberSwitched) msgs.push('分部口径切换，单季按当期占比分摊（不可直接同比）');
          if (p.caliber !== prev.caliber) msgs.push('披露口径由「' + prev.caliber + '」改为「' + p.caliber + '」');
          if (removed.length) msgs.push('停披 / 并入其他：' + removed.slice(0, 4).join('、'));
          if (added.length) msgs.push('新增披露：' + added.slice(0, 4).join('、'));
          events.push({ date: p.date, label: p.label, text: msgs.join('；') });
        }
      }
      prev = p;
    });
    const pack = p => ({ label: p.label, date: p.date, caliber: p.caliber,
      total: Math.round(p.total / 1e8 * 1000) / 1000,
      parts: p.parts.map(x => ({ name: x.name, value: Math.round(x.value / 1e8 * 1000) / 1000 })) });
    return { unit: ({ CNY: '亿元', HKD: '亿港元', USD: '亿美元' })[sym._ccy || ({ A: 'CNY', HK: 'HKD', US: 'USD' })[sym.mkt]] || '',
      annual: annuals.map(pack), interim: interimsAll.slice(-nInterim).map(pack),
      events: events.slice(-40), hasQuarterly: hasQ,
      source: sym.mkt === 'A' ? '东方财富 F10 主营构成' : '东方财富 F10 产品结构' };
  }

  async function remoteProfile(sym) {
    const rn = { A: 'RPT_F10_BASIC_ORGINFO', HK: 'RPT_HKF10_INFO_ORGPROFILE', US: 'RPT_USF10_INFO_ORGPROFILE' }[sym.mkt];
    const src = sym.mkt === 'US' ? 'SECURITIES' : 'F10';
    const rows = await emGet({ reportName: rn, columns: 'ALL', pageSize: '2', pageNumber: '1', source: src, client: 'PC', filter: mktFilter(sym) }, 20000);
    const r = rows[0] || {};
    const g = k => (r[k] != null && r[k] !== 'None' && r[k] !== '') ? r[k] : null;
    return { orgName: g('ORG_NAME'), employees: num(g('EMP_NUM')), address: g('ADDRESS') || g('REG_ADDRESS'),
      listingDate: (g('LISTING_DATE') || '').slice(0, 10) || null, chairman: g('CHAIRMAN'),
      industry: g('EM2016') || g('BELONG_INDUSTRY'), market: g('TRADE_MARKET') || g('BELONG_MARKET') };
  }

  async function remoteFin(sym) {
    const out = { kpi: {}, meta: {} };
    const rowsOf = (rn, ps, src) => emGet({ reportName: rn, columns: 'ALL', pageSize: ps, pageNumber: '1',
      source: src || 'F10', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: mktFilter(sym) }, 25000)
      .then(rows => { rows.forEach(r => { r._fq = fqOf(r.REPORT_TYPE, String(r.REPORT_DATE || '').slice(0, 10)); r._fy = fyOf(r.REPORT_TYPE, String(r.REPORT_DATE || '').slice(0, 10)); }); return rows.filter(r => r._fq).sort((a, b) => a._fy - b._fy || a._fq - b._fq); });
    function ttm(rows, key) {
      if (!rows.length) return [null, null];
      const L = rows[rows.length - 1], latest = num(L[key]);
      if (L._fq === 4) return [latest, latest];
      const pa = [...rows].reverse().find(r => r._fq === 4 && r._fy === L._fy - 1);
      const ps = [...rows].reverse().find(r => r._fq === L._fq && r._fy === L._fy - 1);
      if (!pa || !ps || [latest, num(pa[key]), num(ps[key])].some(v => v == null)) return [null, latest];
      return [latest + num(pa[key]) - num(ps[key]), latest];
    }
    const k = out.kpi;
    if (sym.mkt === 'A') {
      const rows = await rowsOf('RPT_F10_FINANCE_MAINFINADATA', '80');
      if (!rows.length) return out;
      const L = rows[rows.length - 1];
      [k.revTtm, k.revLatestCum] = ttm(rows, 'TOTALOPERATEREVE');
      [k.npTtm, k.npLatestCum] = ttm(rows, 'PARENTNETPROFIT');
      k.revYoy = num(L.TOTALOPERATEREVETZ); k.npYoy = num(L.PARENTNETPROFITTZ);
      k.grossMargin = num(L.XSMLL); k.netMargin = num(L.XSJLL); k.roe = num(L.ROEJQ);
      k.debtRatio = num(L.ZCFZL); k.eps = num(L.EPSJB); k.bps = num(L.BPS); k.ocfPerShare = num(L.MGJYXJJE);
      out.meta.reportDate = String(L.REPORT_DATE || '').slice(0, 10);
      out.meta.reportType = L.REPORT_TYPE || '';
      out.meta.ttmOk = k.revTtm != null && k.npTtm != null;
      out.meta.ccy = 'CNY';
    } else if (sym.mkt === 'HK') {
      const rows = await rowsOf('RPT_HKF10_FN_MAININDICATOR', '80');
      if (!rows.length) return out;
      const L = rows[rows.length - 1];
      [k.revTtm, k.revLatestCum] = ttm(rows, 'OPERATE_INCOME');
      [k.npTtm, k.npLatestCum] = ttm(rows, 'HOLDER_PROFIT');
      k.revYoy = num(L.OPERATE_INCOME_YOY); k.npYoy = num(L.HOLDER_PROFIT_YOY);
      k.grossMargin = num(L.GROSS_PROFIT_RATIO); k.netMargin = num(L.NET_PROFIT_RATIO);
      k.roe = num(L.ROE_YEARLY) || num(L.ROE_AVG); k.debtRatio = num(L.DEBT_ASSET_RATIO);
      k.eps = num(L.BASIC_EPS); k.bps = num(L.BPS);
      k.peTtm = num(L.PE_TTM); k.pb = num(L.PB_TTM);
      k.divYield = num(L.DIVIDEND_RATE); k.payout = num(L.DIVI_RATIO);
      out.meta.reportDate = String(L.REPORT_DATE || '').slice(0, 10);
      out.meta.reportType = L.REPORT_TYPE || '';
      out.meta.ttmOk = k.revTtm != null && k.npTtm != null;
      out.meta.ccy = 'HKD';
    } else {
      const rows = await emGet({ reportName: 'RPT_USF10_FN_GMAININDICATOR', columns: 'ALL', pageSize: '160', pageNumber: '1',
        source: 'SECURITIES', client: 'PC', sortColumns: 'REPORT_DATE', sortTypes: '-1', filter: mktFilter(sym) }, 25000);
      const sq = rows.filter(r => String(r.DATE_TYPE || '') === '单季报')
        .sort((a, b) => String(a.REPORT_DATE || '') < String(b.REPORT_DATE || '') ? -1 : 1);
      const sum = (rs, key) => rs.reduce((s, r) => s + (num(r[key]) || 0), 0);
      if (sq.length >= 4) {
        const l4 = sq.slice(-4), p4 = sq.slice(-8, -4);
        k.revTtm = sum(l4, 'OPERATE_INCOME') || null;
        k.npTtm = sum(l4, 'PARENT_HOLDER_NETPROFIT') || null;
        if (p4.length && k.revTtm) {
          const pr = sum(p4, 'OPERATE_INCOME'), pn = sum(p4, 'PARENT_HOLDER_NETPROFIT');
          k.revYoy = pr ? (k.revTtm / pr - 1) * 100 : null;
          k.npYoy = pn > 0 ? (k.npTtm / pn - 1) * 100 : null;
        }
        k.grossMargin = k.revTtm ? sum(l4, 'GROSS_PROFIT') / k.revTtm * 100 : null;
        k.netMargin = (k.revTtm && k.npTtm) ? k.npTtm / k.revTtm * 100 : null;
      }
      const L = sq[sq.length - 1] || rows[rows.length - 1] || {};
      k.eps = num(L.BASIC_EPS); k.roe = num(L.ROE_AVG); k.debtRatio = num(L.DEBT_ASSET_RATIO);
      k.currentRatio = num(L.CURRENT_RATIO);
      out.meta.reportDate = String(L.REPORT_DATE || '').slice(0, 10);
      out.meta.reportType = L.REPORT_TYPE || '';
      out.meta.ttmOk = sq.length >= 4;
      out.meta.ccy = 'USD';
    }
    return out;
  }

  async function fetchRemote(sym) {
    const rows = await remoteSegRows(sym).catch(() => []);
    sym._ccy = (rows.find(r => r.ccy) || {}).ccy || null;
    const [quote, fin, prof] = await Promise.all([
      txQuote(sym).catch(() => null),
      remoteFin(sym).catch(() => ({ kpi: {}, meta: {} })),
      remoteProfile(sym).catch(() => ({})),
    ]);
    if (!fin.meta) fin.meta = {};
    if (sym._ccy) fin.meta.ccy = sym._ccy;
    let series = { unit: '', annual: [], interim: [], events: [], hasQuarterly: false, source: null };
    if (rows.length) {
      const periods = buildPeriods(rows);
      const swapFixes = fixSwaps(periods);
      series = packSeries(sym, decumulate(periods), 12, 12);
      if (swapFixes.length) {
        const dates = new Set(series.events.map(e => e.date));
        swapFixes.forEach(fx => {
          const ev = series.events.find(e => e.date === fx.date);
          if (ev) ev.text = fx.text + '；' + ev.text;
          else series.events.push({ date: fx.date, text: fx.text });
        });
        series.events.sort((a, b) => a.date < b.date ? -1 : 1);
      }
    }
    const f = quote || [];
    const price = num(f[3]);
    const q = { name: f[1] || sym.code, price, prev: num(f[4]), chgPct: num(f[32]),
      mcap: num(f[45]), floatMcap: num(f[44]), high52: num(f[47]), low52: num(f[48]), quoteTime: f[30] || null };
    const kpi = fin.kpi || {};
    const val = {};
    if (q.mcap) {
      if (sym.mkt === 'HK') { val.pe = kpi.peTtm || null; val.pb = kpi.pb || null; }
      else if (sym.mkt === 'A') {
        val.pe = num(f[39]) || (kpi.npTtm ? Math.round(q.mcap / (kpi.npTtm / 1e8) * 100) / 100 : null);
        val.pb = num(f[46]) || (q.price && kpi.bps ? Math.round(q.price / kpi.bps * 100) / 100 : null);
      } else {
        val.pe = kpi.npTtm ? Math.round(q.mcap / (kpi.npTtm / 1e8) * 100) / 100 : null;
        val.pb = kpi.equity ? Math.round(q.mcap / (kpi.equity / 1e8) * 100) / 100 : null;
      }
      val.ps = kpi.revTtm ? Math.round(q.mcap / (kpi.revTtm / 1e8) * 100) / 100 : null;
    }
    return {
      v: 1, updated: new Date().toLocaleString('zh-CN', { hour12: false }), mkt: sym.mkt, code: sym.code,
      name: q.name || sym.code,
      profile: { industry: prof.industry, employees: prof.employees, address: prof.address,
        listingDate: prof.listingDate, chairman: prof.chairman, market: prof.market },
      quote: q, valuation: val, kpi, finMeta: fin.meta || {}, segments: series, _remote: true,
    };
  }

  /* ---------------- 渲染：核心 KPI 三行卡 ---------------- */

  function renderKpi(doc) {
    const k = doc.kpi || {}, q = doc.quote || {}, val = doc.valuation || {};
    const ccy = doc.finMeta && doc.finMeta.ccy ? doc.finMeta.ccy : ({ A: 'CNY', HK: 'HKD', US: 'USD' })[doc.mkt];
    const ccyName = { CNY: '人民币', HKD: '港元', USD: '美元' }[ccy] || ccy;
    const mktCcyName = CCY[doc.mkt];
    const rep = (doc.finMeta && (doc.finMeta.reportType || '')) || '';
    const repDate = (doc.finMeta && doc.finMeta.reportDate) || '';
    const ttmNote = doc.finMeta && doc.finMeta.ttmOk === false ? 'TTM 缺口，最新报告期值' : null;

    card(q1('#segKpiRow1'), [
      { l: '最新价（' + mktCcyName + '）', v: q.price != null ? fmtYi(q.price, 2) : null, cls: clsOf(q.chgPct), s: '今日 <b class="' + clsOf(q.chgPct) + '">' + fmtPct(q.chgPct, 2) + '</b>' },
      { l: '总市值（亿' + mktCcyName + '）', v: q.mcap != null ? fmtYi(q.mcap, 0) : null, s: q.floatMcap != null ? '流通市值 ' + fmtYi(q.floatMcap, 0) : null },
      { l: 'PE（TTM）', v: val.pe != null ? fmtYi(val.pe, 1) + '×' : null, ac: 'var(--purple)' },
      { l: 'PB', v: val.pb != null ? fmtYi(val.pb, 2) + '×' : null, ac: 'var(--purple)' },
      { l: 'PS（TTM）', v: val.ps != null ? fmtYi(val.ps, 2) + '×' : null, ac: 'var(--purple)' },
      { l: '股息率', v: k.divYield != null ? fmtYi(k.divYield, 2) + '%' : '—', ac: 'var(--gold)', s: k.payout != null ? '分红率 ' + fmtYi(k.payout, 1) + '%' : null },
      (q.high52 || q.low52) ? { l: '52 周区间', v: (q.low52 != null ? fmtYi(q.low52, 2) : '—') + ' ~ ' + (q.high52 != null ? fmtYi(q.high52, 2) : '—'), sm: true } : null,
      k.currentRatio ? { l: '流动比率', v: fmtYi(k.currentRatio, 2) } : null,
    ]);

    const finTag = '（' + ccyName + '）';
    card(q1('#segKpiRow2'), [
      { l: '营业收入 TTM' + finTag, v: k.revTtm != null ? fmtYi(k.revTtm / 1e8, 0) : null, ac: 'var(--blue)', s: '同比 <b class="' + clsOf(k.revYoy) + '">' + fmtPct(k.revYoy) + '</b>' },
      { l: '归母净利 TTM' + finTag, v: k.npTtm != null ? fmtYi(k.npTtm / 1e8, 0) : null, ac: 'var(--blue)', s: '同比 <b class="' + clsOf(k.npYoy) + '">' + fmtPct(k.npYoy) + '</b>' },
      { l: '毛利率', v: k.grossMargin != null ? fmtYi(k.grossMargin, 1) + '%' : null, s: rep ? esc(rep + ' ' + repDate) : null },
      { l: '净利率', v: k.netMargin != null ? fmtYi(k.netMargin, 1) + '%' : null },
      { l: 'ROE', v: k.roe != null ? fmtYi(k.roe, 1) + '%' : null, s: doc.mkt === 'US' ? '最新单季（未年化）' : (ttmNote || '加权 / 年化') },
      { l: '资产负债率', v: k.debtRatio != null ? fmtYi(k.debtRatio, 1) + '%' : null },
      k.eps ? { l: 'EPS（' + ccyName + '）', v: fmtYi(k.eps, 2) } : null,
      k.ocfPerShare ? { l: '每股经营现金流', v: fmtYi(k.ocfPerShare, 2) } : (k.bps ? { l: '每股净资产', v: fmtYi(k.bps, 2) } : null),
    ]);

    const p = doc.profile || {};
    card(q1('#segKpiRow3'), [
      p.industry ? { l: '所属行业', v: esc(String(p.industry).slice(0, 14)), sm: true, s: p.market ? esc(p.market) : null } : null,
      p.employees ? { l: '员工数', v: fmtYi(p.employees, 0) + ' 人' } : null,
      (p.address || p.region) ? { l: '总部 / 注册地', v: esc(String((p.address || p.region)).slice(0, 18)), sm: true } : null,
      p.listingDate ? { l: '上市日期', v: esc(p.listingDate), sm: true } : null,
      p.chairman ? { l: '董事长', v: esc(String(p.chairman).slice(0, 12)), sm: true } : null,
      repDate ? { l: '最新报告期', v: esc(rep), sm: true, s: esc(repDate) + (ttmNote ? ' · ' + ttmNote : '') } : null,
      doc._remote ? { l: '数据来源', v: '线上实时抓取', sm: true, s: '该标的暂未入库，数据为页面即时抓取' } : null,
      doc.updated ? { l: '快照时间', v: esc(String(doc.updated).slice(0, 16)), sm: true } : null,
    ]);
  }

  /* ---------------- 渲染：分业务成长图 ---------------- */

  function segUnit(doc) { return (doc.segments && doc.segments.unit) || ''; }

  function renderTabs(doc) {
    const seg = doc.segments || {};
    const hasQ = seg.hasQuarterly;
    const tabs = [
      { key: 'interim', label: hasQ ? '季度' : '半年度' },
      { key: 'annual', label: '年度' },
    ];
    if (!seg.annual || !seg.annual.length) mode = 'interim';
    if (!seg.interim || !seg.interim.length) mode = 'annual';
    const host = q1('#segGrowthTabs');
    if (!host) return;
    host.innerHTML = tabs.map(t =>
      '<button data-k="' + t.key + '"' + (mode === t.key ? ' class="on"' : '') + '>' + t.label + '</button>').join('');
    qa('#segGrowthTabs button').forEach(b => b.onclick = () => {
      mode = b.dataset.k;
      try { localStorage.setItem(TAB_KEY, mode); } catch (e) {}
      renderTabs(doc); renderChart(doc);
    });
  }

  function renderChart(doc) {
    const seg = doc.segments || {};
    const rows = (mode === 'annual' ? seg.annual : seg.interim) || [];
    const host = q1('#segGrowthChart'), foot = q1('#segGrowthFoot'), evBox = q1('#segGrowthEvents');
    if (!rows.length) {
      if (host) host.innerHTML = '<div class="chart-empty" style="height:220px">该公司暂无结构化分部披露（东财 F10 无主营构成 / 产品结构数据）</div>';
      if (foot) foot.innerHTML = '';
      if (evBox) evBox.innerHTML = '';
      return;
    }
    if (chart) { chart.dispose(); chart = null; }
    if (!host) return;
    host.innerHTML = '';
    chart = echarts.init(host, null, { renderer: 'canvas' });
    const latest = rows[rows.length - 1];
    // 收集所有期间出现过的分部名并集：口径切换前后不同名的分部各自独立成系列，
    // 缺失期自动留空断线，而不是把历史口径分部全塞进「其他」（那会造成历史图看似错乱）。
    const nameStat = {};
    rows.forEach(r => r.parts.forEach(p => {
      const s = nameStat[p.name] = nameStat[p.name] || { cnt: 0, peak: 0, last: 0 };
      s.cnt++; s.peak = Math.max(s.peak, p.value); s.last = p.value;
    }));
    const rank = n => (nameStat[n].cnt * 1000 + nameStat[n].peak);
    const allNames = Object.keys(nameStat).sort((a, b) => rank(b) - rank(a));
    const topNames = allNames.slice(0, 12);
    const seriesMap = {};
    rows.forEach(r => r.parts.forEach(p => {
      (seriesMap[p.name] = seriesMap[p.name] || {})[r.label] = (seriesMap[p.name][r.label] || 0) + p.value;
    }));
    const order = topNames.filter(n => seriesMap[n]);
    const labels = rows.map(r => r.label);
    const bars = order.map((nm, i) => ({
      name: nm, type: 'bar', stack: 'seg', barMaxWidth: 26,
      data: labels.map(l => seriesMap[nm][l] != null ? Math.round(seriesMap[nm][l] * 100) / 100 : null),
      itemStyle: { color: PALETTE[i % PALETTE.length] },
    }));
    // YoY 折线用「XX YoY」独立命名，图例中与柱分开列出（逐分部同比图例可点选），
    // 与「业务分部透视」页保持同口径；折线用虚线 + 同色，与堆叠柱区分。
    const yoyLines = order.map((nm, i) => ({
      name: nm + ' YoY', type: 'line', yAxisIndex: 1, symbol: 'circle', symbolSize: 5,
      data: rows.map(r => (r.yoy && r.yoy[nm] != null) ? r.yoy[nm] : null),
      lineStyle: { color: PALETTE[i % PALETTE.length], width: 1.5, type: 'dashed', opacity: .9 },
      itemStyle: { color: PALETTE[i % PALETTE.length] }, connectNulls: false, z: 5,
    }));
    const gridDark = document.documentElement.dataset.theme === 'dark';
    chart.setOption({
      backgroundColor: 'transparent',
      // 图例完整展示柱类 + YoY 两类（type:'scroll' 分页，避免长名被边缘裁切）；
      // formatter 仅对超长名截断到 12 字并保留省略号，完整名称见 tooltip。
      legend: { bottom: 2, type: 'scroll', itemWidth: 13, itemHeight: 9, itemGap: 11,
        textStyle: { fontSize: 11, color: gridDark ? '#aab3bd' : '#3d4750' },
        formatter: name => name.length > 12 ? name.slice(0, 11) + '…' : name },
      title: { text: doc.name + '业务拆分', left: 'center', top: 2,
        textStyle: { fontSize: 14, fontWeight: 700, color: gridDark ? '#e8eaee' : '#101418' } },
      grid: { left: 66, right: 62, top: 42, bottom: 92 },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true, textStyle: { fontSize: 11.5 },
        formatter: ps => {
          const i = ps[0].dataIndex, r = rows[i];
          let h = '<b>' + r.label + '</b>（' + r.date + ' · ' + esc(r.caliber) + '口径）<br>';
          ps.filter(p => p.seriesType === 'bar').sort((a, b) => b.value - a.value)
            .forEach(p => { if (p.value != null) h += p.marker + p.seriesName + '：<b>' + fmtYi(p.value, 0) + '</b>' + segUnit(doc) + '（占比 ' + (r.total ? (p.value / r.total * 100).toFixed(1) : '—') + '%）<br>'; });
          ps.filter(p => p.seriesType === 'line' && p.value != null)
            .forEach(p => { h += p.marker + p.seriesName + ' 同比：<b class="' + (p.value > 0 ? 'up' : 'down') + '">' + fmtPct(p.value) + '</b><br>'; });
          h += '分部合计 <b>' + fmtYi(r.total, 0) + '</b>' + segUnit(doc);
          return h;
        } },
      xAxis: { type: 'category', data: labels, axisLabel: { fontSize: 10, color: gridDark ? '#aab3bd' : '#6b7580', interval: 0, rotate: labels.length > 10 ? 40 : 0 },
        axisLine: { lineStyle: { color: gridDark ? '#3a424b' : '#e3e6ea' } } },
      yAxis: [
        { type: 'value', name: segUnit(doc), scale: true, axisLabel: { fontSize: 10, color: gridDark ? '#aab3bd' : '#6b7580' },
          nameTextStyle: { fontSize: 10, color: gridDark ? '#aab3bd' : '#6b7580' }, splitLine: { lineStyle: { color: gridDark ? '#262c33' : '#f0f2f5' } } },
        { type: 'value', name: '同比 %', scale: true, position: 'right', axisLabel: { fontSize: 10, formatter: '{value}%', color: gridDark ? '#aab3bd' : '#6b7580' },
          nameTextStyle: { fontSize: 10, color: gridDark ? '#aab3bd' : '#6b7580' }, splitLine: { show: false } },
      ],
      series: bars.concat(yoyLines),
    }, { notMerge: true });

    if (foot) foot.innerHTML = '口径：' + esc(latest.caliber) + '分部（' + esc(seg.source || '') + '）· 单位 ' + esc(seg.unit || '')
      + ' · ' + (mode === 'annual' ? '年报' : (seg.hasQuarterly ? '单季（由财年内累计值还原）' : '半年度'))
      + ' · 折线为同名分部收入同比，分部名称变化或上年缺披露处断线 · 报告期 ' + labels[0] + ' — ' + labels[labels.length - 1]
      + (doc._remote ? ' · <b>线上实时抓取</b>' : ' · 本地快照 ' + esc(String(doc.updated || '').slice(0, 16)));

    const evs = seg.events || [];
    if (evBox) evBox.innerHTML = evs.length ? '<h4><span class="warn">⚠</span>披露口径变化（最近 ' + Math.min(12, evs.length) + ' 条，共 ' + evs.length + ' 条）</h4><ul>'
      + evs.slice(-12).reverse().map(e => '<li><span class="tag">' + esc(e.label) + '</span><span><b>' + esc(e.date) + '</b> ' + esc(e.text) + '</span></li>').join('') + '</ul>'
      : '<h4><span class="warn">✓</span>近 ' + rows.length + ' 个报告期分部披露口径未发生变化</h4>';
  }

  /* ---------------- 对外入口 ---------------- */

  async function load(symIn) {
    // 规范化：segments 快照 / 东财 HK 过滤均用 5 位港股代码（00700.HK）
    const sym = Object.assign({}, symIn || {});
    if (sym.mkt === 'HK' && sym.hk5) sym.code = String(sym.hk5).padStart(5, '0') + '.HK';
    // 清空旧内容
    if (chart) { chart.dispose(); chart = null; }
    const host = q1('#segGrowthChart'); if (host) host.innerHTML = '<div class="chart-empty" style="height:220px">正在抓取分部数据…</div>';
    const foot = q1('#segGrowthFoot'); if (foot) foot.innerHTML = '';
    const evBox = q1('#segGrowthEvents'); if (evBox) evBox.innerHTML = '';
    const tabsHost = q1('#segGrowthTabs'); if (tabsHost) tabsHost.innerHTML = '';
    try {
      const doc = await loadDoc(sym);
      currentDoc = doc;
      renderTabs(doc);
      renderChart(doc);
      if (typeof window.onSegDoc === 'function') window.onSegDoc(doc);  // 通知 onepager 记录 doc
      return doc;
    } catch (e) {
      if (host) host.innerHTML = '<div class="chart-empty" style="height:220px">分部数据抓取失败：' + esc(e && e.message ? e.message : e) + '</div>';
      return null;
    }
  }

  function redraw() { if (currentDoc) renderChart(currentDoc); }

  // 供 onepager 的财报收入流向（桑基图）使用：取与分业务成长同源的分部拆分。
  // kind='a' 取最新年报，'q' 取最近一期（季报/中报）；返回 ratio 模式 parts，
  // 使 flow chart 的拆分口径（分部名集合 + 细分颗粒）与分业务成长图完全一致。
  function getSankeySegments(kind) {
    if (!currentDoc || !currentDoc.segments) return null;
    const seg = currentDoc.segments;
    const list = (kind === 'a' ? seg.annual : seg.interim) || [];
    if (!list.length) return null;
    const row = list[list.length - 1];
    const parts = (row.parts || []).filter(p => p.value > 0);
    if (!parts.length) return null;
    const total = parts.reduce((s, p) => s + p.value, 0);
    return {
      parts: parts.map(p => ({ name: p.name, ratio: p.value / total, value: p.value })),
      mode: 'ratio',
      period: row.label + ' ' + row.date + (row.caliber ? '（' + row.caliber + '）' : ''),
      source: (seg.source || '东方财富 F10') + ' · 与分业务成长同口径',
      unit: seg.unit || '',
      total: total,
      _splitTotal: row.total,
    };
  }

  // 主题切换时按新配色重绘（暗色/浅色轴标签与网格线不同）
  document.addEventListener('desk-theme-change', redraw);
  window.addEventListener('themechange', redraw);

  return { load, redraw, renderKpi, getSankeySegments };
})();
