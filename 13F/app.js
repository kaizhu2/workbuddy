/* 13F Flow Desk — 美股机构持仓分析（与基金季报重仓共享视觉与交互规范） */
(function () {
  'use strict';
  var D = window.F13_DATA;
  if (!D) {
    document.body.insertAdjacentHTML('afterbegin', '<div style="padding:36px;color:#c8322b">数据文件 data.js 加载失败，请刷新页面。</div>');
    return;
  }

  var Q = D.meta.quarters || [], LQ = D.meta.latestQ || Q[Q.length - 1], PQ = D.meta.prevQ || Q[Q.length - 2];
  var FUNDS = D.funds || [], TICK = D.tickers || {}, STOCK_AGG = D.stockAgg || {};
  var chartMap = {};

  function getColors() {
    var hkMode = false;
    try { hkMode = (localStorage.getItem('hkdesk.colorMode') || 'cn') === 'hk'; } catch (e) {}
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    return {
      up: (window.WB && window.WB.upColor) ? window.WB.upColor() : (hkMode ? '#1f8a5f' : '#c8322b'),
      down: (window.WB && window.WB.downColor) ? window.WB.downColor() : (hkMode ? '#c8322b' : '#1f8a5f'),
      ink: dark ? '#e6edf3' : '#101418',
      ink2: dark ? '#b1bac4' : '#3d4750',
      ink3: dark ? '#8b949e' : '#6b7580',
      line: dark ? '#30363d' : '#e3e6ea',
      split: dark ? 'rgba(255,255,255,.06)' : '#f0f2f5',
      blue: '#2b5f8a', gold: '#a9812f', purple: '#5b4a8a', teal: '#2f7d7a', orange: '#d4703a',
      panelBg: dark ? '#161b22' : '#ffffff'
    };
  }
  var PAL = ['#c8322b', '#2b5f8a', '#a9812f', '#1f8a5f', '#5b4a8a', '#2f7d7a', '#d4703a', '#6b7580', '#b0497a', '#3a7d9e', '#8a7b3a', '#7a5b3a'];

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(x, d) {
    d = d === undefined ? 1 : d;
    if (x == null || isNaN(x)) return '—';
    return Number(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function sgn(x, d) {
    d = d === undefined ? 1 : d;
    if (x == null || isNaN(x)) return '—';
    return (x > 0 ? '+' : '') + fmt(x, d);
  }
  function cls(x) { return x > 0 ? 'up' : (x < 0 ? 'down' : 'flat'); }
  function pctSpan(x, d, suf) {
    if (x == null || isNaN(x)) return '—';
    return '<span class="' + cls(x) + '">' + sgn(x, d === undefined ? 1 : d) + (suf || '') + '</span>';
  }
  function tickObj(t) { return TICK[t] || { name: t, sector: '其他', cn: 0, cnType: '', etf: 0 }; }
  function isETF(t) { return !!tickObj(t).etf; }
  function isCN(t) { var o = tickObj(t); return !!(o.cn || o.cnType); }
  function mktBadge(t) {
    var o = tickObj(t);
    if (o.cnType === 'A股') return '<span class="mkt CN">A股</span>';
    if (o.cnType === '港股') return '<span class="mkt HK">港股</span>';
    if (o.cnType === '中概ETF') return '<span class="mkt CN">中概ETF</span>';
    if (o.cnType || o.cn) return '<span class="mkt CN">中概</span>';
    return '<span class="mkt US">美股</span>';
  }
  function cnTag(t) {
    var o = tickObj(t);
    if (o.cnType === '港股') return ' <span class="mkt HK">港股</span>';
    if (o.cnType === '中概ETF') return ' <span class="mkt CN">中概ETF</span>';
    if (o.cnType || o.cn) return ' <span class="mkt CN">中概</span>';
    return '';
  }
  function srcBadge(src) {
    if (src === 'provided') return '<span class="tag provided">用户精选</span>';
    if (src === 'top_perf') return '<span class="tag top_perf">绩优TOP50</span>';
    return '<span class="tag top200">美股TOP200</span>';
  }
  function mkChart(id, opt) {
    var el = $(id); if (!el) return null;
    if (chartMap[id]) { try { chartMap[id].dispose(); } catch (e) {} }
    var ch = echarts.init(el, null, { renderer: 'canvas' });
    ch.setOption(opt, true);
    chartMap[id] = ch;
    return ch;
  }
  function resizeAll() {
    Object.keys(chartMap).forEach(function (k) { try { chartMap[k].resize(); } catch (e) {} });
  }
  function goLookup(t) {
    if ($('tickerInput')) {
      $('tickerInput').value = t;
      doSearch(t);
      var sec = $('lookup');
      if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      try { localStorage.setItem('hkrd13f.lookup', t); } catch (e) {}
      location.href = './index.html#lookup';
    }
  }

  /* ---------- localStorage star / state ---------- */
  var LS_KEY = 'hkrd13f.v2';
  var SEED_KEY = 'hkrd13f.seed.v2';
  var state = {
    stars: {}, order: [], tab: 'all',
    fundSort: 'value', fundDir: -1, fundShow: 30,
    chinaSort: 'value', chinaDir: -1, chinaShow: 30,
    stockSort: 'value', stockDir: -1, stockShow: 40,
    trendMode: 'pct', trendTop: 6, attrMode: 'abs',
    countryFilter: ''
  };
  try {
    var sv = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    if (sv && typeof sv === 'object') {
      if (sv.stars) state.stars = sv.stars;
      if (sv.order) state.order = sv.order;
      if (sv.trendMode) state.trendMode = sv.trendMode;
    }
  } catch (e) {}
  function save() { try { localStorage.setItem(LS_KEY, JSON.stringify({ stars: state.stars, order: state.order, trendMode: state.trendMode })); } catch (e) {} }
  function isStar(id) { return !!state.stars[id]; }
  function toggleStar(id) {
    if (state.stars[id]) {
      delete state.stars[id];
      state.order = state.order.filter(function (x) { return x !== id; });
    } else {
      state.stars[id] = true;
      if (state.order.indexOf(id) < 0) state.order.push(id);
    }
    save();
    renderFunds();
    renderAnalytics();
    updateStarCounts();
  }
  function seedTopStars() {
    var list = (D.analytics && D.analytics.funds20) || [];
    if (!list.length) return;
    var ver = list.map(function (x) { return x.id; }).join(',');
    var done = '';
    try { done = localStorage.getItem(SEED_KEY) || ''; } catch (e) {}
    if (done === ver) return;
    list.forEach(function (x) {
      if (!state.stars[x.id]) {
        state.stars[x.id] = true;
        if (state.order.indexOf(x.id) < 0) state.order.push(x.id);
      }
    });
    save();
    try { localStorage.setItem(SEED_KEY, ver); } catch (e) {}
  }

  /* ---------- derived data (from full-universe stockAgg) ---------- */
  var AGG = {};
  Object.keys(STOCK_AGG).forEach(function (t) {
    var a = STOCK_AGG[t]; // [cur_v, cur_s, cur_n, prev_v, prev_s, prev_n, chg_sv]
    var o = tickObj(t);
    var pxArr = (D.priceQ && D.priceQ[t]) || [];
    var p1 = pxArr.length ? pxArr[pxArr.length - 1] : null;
    var chgV = a[0] - a[3];
    AGG[t] = {
      t: t, name: o.name || t, sector: o.sector || '其他',
      cur: { v: a[0], s: a[1], n: a[2] },
      prev: { v: a[3], s: a[4], n: a[5] },
      chgV: chgV,
      chgPct: a[3] > 0 ? chgV / a[3] * 100 : (a[0] > 0 ? 100 : 0),
      chgS: a[1] - a[4],
      chgN: a[2] - a[5],
      chgSV: a[6],
      weight: D.meta.totalValue ? a[0] / D.meta.totalValue * 100 : 0,
      price: p1
    };
  });
  var STOCKS = Object.keys(AGG).map(function (t) { return AGG[t]; });
  FUNDS.forEach(function (f) {
    f.nav = f.nav || [];
    f.lastNav = f.nav[f.nav.length - 1] || 0;
    f.prevNav = f.nav[f.nav.length - 2] || 0;
    f.navChg = f.prevNav ? (f.lastNav - f.prevNav) / f.prevNav * 100 : (f.lastNav ? 100 : 0);
    f.value = f.lastNav;
  });

  function updateStarCounts() {
    var sc = FUNDS.filter(function (f) { return isStar(f.id); }).length;
    if ($('cntStar')) $('cntStar').textContent = sc;
  }

  /* ---------- KPIs ---------- */
  function renderKPIs() {
    var totalCN = STOCKS.filter(function (a) { return isCN(a.t) && a.cur.v > 0; });
    var cnVal = totalCN.reduce(function (s, a) { return s + a.cur.v; }, 0);
    var tv = D.meta.totalValue || 0, pv = D.meta.prevTotalValue || 0, dv = tv - pv;
    var u = D.meta.universe || {};
    var nProv = u.provided || FUNDS.filter(function (f) { return f.source === 'provided'; }).length;
    var n200 = u.top200 || FUNDS.filter(function (f) { return f.source === 'top200'; }).length;
    var nPerf = u.top_perf || FUNDS.filter(function (f) { return f.source === 'top_perf'; }).length;

    function kpiHTML(list) {
      return list.map(function (x) {
        return '<div class="kpi"><div class="k">' + x.k + '</div><div class="v ' + (x.c || '') + '">' + x.v +
          (x.u ? '<span class="u">' + x.u + '</span>' : '') + '</div><div class="s">' + x.s + '</div></div>';
      }).join('');
    }
    if ($('kpis')) {
      $('kpis').innerHTML = kpiHTML([
        { k: '覆盖基金', v: FUNDS.length, u: '家', s: '精选 ' + nProv + ' · TOP200 +' + n200 + ' · 绩优 ' + nPerf },
        { k: '覆盖股票', v: fmt(STOCKS.length, 0), u: '只', s: '含中概/港股 ' + totalCN.length + ' 只' },
        { k: '最新总持仓', v: fmt(tv / 1e8, 0), u: '亿$', s: LQ + ' · 上季 ' + fmt(pv / 1e8, 0) + ' 亿$' },
        { k: '季度市值变动', v: sgn(dv / 1e8, 0), u: '亿$', s: (pv ? sgn(dv / pv * 100, 1) + '% 环比' : '—'), c: cls(dv) },
        { k: '中概股持仓', v: fmt(tv ? cnVal / tv * 100 : 0, 2), u: '%', s: '持仓 ' + fmt(cnVal / 1e8, 1) + ' 亿$ · ' + totalCN.length + ' 只' }
      ]);
    }
    if ($('listKpis')) {
      $('listKpis').innerHTML = kpiHTML([
        { k: '覆盖基金', v: FUNDS.length, u: '家', s: '用户精选 ' + nProv + ' · 美股TOP200 +' + n200 + ' · 绩优TOP50 ' + nPerf },
        { k: '中国相关股票', v: totalCN.length, u: '只', s: '持仓 ' + fmt(cnVal / 1e8, 1) + ' 亿$ · 占比 ' + fmt(tv ? cnVal / tv * 100 : 0, 2) + '%' },
        { k: '全部持仓股票', v: fmt(STOCKS.length, 0), u: '只', s: LQ + ' · 纯多头股票（已剔除期权与可转债）' }
      ]);
    }
    if ($('nFunds')) $('nFunds').textContent = FUNDS.length;
    if ($('hdmeta')) $('hdmeta').innerHTML = '报告期 <b class="num">' + LQ + '</b> · 覆盖 <b class="num">' + FUNDS.length + '</b> 家机构';
    var sb = document.querySelector('.upd-stamp b');
    if (sb) sb.textContent = (D.meta.generated_at || '—').slice(0, 16);
    if ($('genAt')) $('genAt').textContent = D.meta.generated_at || '—';
    if ($('dataAt')) $('dataAt').textContent = LQ + '（' + (D.meta.qdates[D.meta.qdates.length - 1] || '') + '）';
    if ($('cntAll')) $('cntAll').textContent = FUNDS.length;
    if ($('cntProv')) $('cntProv').textContent = nProv;
    if ($('cnt200')) $('cnt200').textContent = FUNDS.filter(function (f) { return f.in200 || f.source === 'top200'; }).length;
    if ($('cntPerf')) $('cntPerf').textContent = nPerf;
    updateStarCounts();
    document.querySelectorAll('.q-latest').forEach(function (el) { el.textContent = LQ; });
  }

  /* ---------- 01 Stock Lookup ---------- */
  var opOpenState = {};
  function fundOpsForTicker(t) {
    var list = FUNDS.map(function (f) {
      var c = (f.holdings || []).filter(function (h) { return h.t === t; })[0];
      var p = (f.hprev || []).filter(function (h) { return h.t === t; })[0];
      if (!c && !p) return null;
      var cv = c ? c.v : 0, pv = p ? p.v : 0, cs = c ? c.s : 0, ps = p ? p.s : 0;
      var chgV = cv - pv, chgS = cs - ps;
      var w = (c && f.lastNav) ? cv / f.lastNav * 100 : 0;
      var wp = (p && f.prevNav) ? pv / f.prevNav * 100 : 0;
      return {
        name: f.name, source: f.source, date: f.date,
        cs: cs, ps: ps, cv: cv, pv: pv, chgV: chgV, chgS: chgS,
        w: w, dw: c && p ? (w - wp) : (c ? w : -wp),
        act: !p ? '新建仓' : (!c ? '清仓' : (chgS > 0 ? '加仓' : (chgS < 0 ? '减仓' : '持平'))),
        exited: !c
      };
    }).filter(Boolean);
    list.sort(function (a, b) { return Math.abs(b.chgS) - Math.abs(a.chgS); });
    return list;
  }

  function renderOpTable(t, key) {
    var list = fundOpsForTicker(t);
    if (!list.length) return '<div class="empty" style="padding:12px">样本前 150 大重仓明细中暂无该股记录（总持仓请参见上方汇总 KPI）</div>';
    var open = !!opOpenState[key];
    var lim = open ? list.length : 20;
    var h = '<table class="subtab"><thead><tr><th class="l">基金</th><th class="l">来源</th><th>持股(万股)</th><th>Δ万股</th><th>占基金%</th><th>Δpp</th><th>市值(亿$)</th><th>操作</th></tr></thead><tbody>';
    list.slice(0, lim).forEach(function (x) {
      h += '<tr' + (x.exited ? ' style="opacity:.62"' : '') + '>' +
        '<td class="l"><b>' + esc(x.name) + '</b></td>' +
        '<td class="l">' + srcBadge(x.source) + '</td>' +
        '<td>' + (x.exited ? '0.0' : fmt(x.cs / 1e4, 1)) + '</td>' +
        '<td>' + pctSpan(x.chgS / 1e4, 1) + '</td>' +
        '<td>' + (x.exited ? '0.00' : fmt(x.w, 2)) + '</td>' +
        '<td>' + pctSpan(x.dw, 2) + '</td>' +
        '<td>' + (x.exited ? '—' : fmt(x.cv / 1e8, 2)) + '</td>' +
        '<td class="' + cls(x.chgS) + '"><b>' + x.act + '</b></td></tr>';
    });
    if (list.length > 20) {
      h += '<tr><td colspan="8" style="text-align:center;padding:8px"><span class="foldbtn" data-opkey="' + esc(key) + '" data-opt="' + esc(t) + '">' +
        (open ? '收起，仅显示变动最大的前 20 家 ▴' : '展开全部 ' + list.length + ' 家基金（按复权 Δ股数绝对值排序）▾') + '</span></td></tr>';
    }
    return h + '</tbody></table>';
  }

  function findTicker(raw) {
    var q = String(raw || '').trim();
    if (!q) return null;
    var u = q.toUpperCase().replace(/\//g, '.');
    if (AGG[u]) return u;
    var alt = u.replace(/-/g, '.');
    if (AGG[alt]) return alt;
    var lc = q.toLowerCase();
    var hits = STOCKS.filter(function (a) {
      return a.t.toLowerCase() === lc || a.t.toLowerCase().indexOf(lc) === 0 || (a.name || '').toLowerCase().indexOf(lc) >= 0;
    }).sort(function (a, b) { return b.cur.v - a.cur.v; });
    return hits.length ? hits[0].t : null;
  }

  function doSearch(raw) {
    var elRes = $('searchResult'), st = $('tickerStatus');
    if (!elRes) return;
    var t = findTicker(raw);
    if (!t) {
      var u = String(raw || '').trim().toUpperCase();
      if (st) st.innerHTML = '<span class="down">未找到「' + esc(u) + '」的 13F 持仓</span>';
      elRes.innerHTML = '<div class="empty">请输入有效的美股代码或公司名（如 NVDA / AAPL / BABA）</div>';
      return;
    }
    var a = AGG[t], o = tickObj(t);
    var qArr = (D.stockQ && D.stockQ[t]) || [];
    var pxArr = (D.priceQ && D.priceQ[t]) || [];
    var pEnd = pxArr.length ? pxArr[pxArr.length - 1] : null;
    var pNow = o.px || null;
    var sinceRet = (pEnd && pNow && pEnd > 0) ? (pNow / pEnd - 1) * 100 : null;
    if (st) st.innerHTML = '匹配 <b>' + esc(t) + '</b> · ' + esc(a.name);

    var h = '<div class="lookup-head"><h3>' + esc(a.name) + ' <span class="num mut">' + esc(t) + '</span></h3>' +
      mktBadge(t) + '<span class="tag top200">' + esc(a.sector) + '</span>' +
      (pEnd ? '<span class="mut" style="font-size:12px">季末价 <b class="num">$' + fmt(pEnd, 2) + '</b>' +
        (pNow ? ' · 最新 <b class="num">$' + fmt(pNow, 2) + '</b> (' + pctSpan(sinceRet, 1, '%') + ')' : '') + '</span>' : '') +
      '</div>';

    var kpis = [
      { k: '合计复权持股', v: fmt(a.cur.s / 1e4, 1), u: '万股', s: sgn(a.chgS / 1e4, 1) + ' 万股（环比）', c: cls(a.chgS) },
      { k: '最新持仓市值', v: fmt(a.cur.v / 1e8, 2), u: '亿$', s: sgn(a.chgV / 1e8, 2) + ' 亿$（交易Δ ' + sgn(a.chgSV / 1e8, 2) + '）', c: cls(a.chgV) },
      { k: '持仓基金数', v: a.cur.n, u: '家', s: (a.chgN === 0 ? '持平' : sgn(a.chgN, 0) + ' 家'), c: cls(a.chgN) },
      { k: '占样本总仓位', v: fmt(a.weight, 2), u: '%', s: '全样本 ' + FUNDS.length + ' 家口径', c: '' }
    ];
    h += '<div class="kpis cols4" style="margin:0 0 14px">' + kpis.map(function (x) {
      return '<div class="kpi"><div class="k">' + x.k + '</div><div class="v ' + x.c + '">' + x.v + '<span class="u">' + x.u + '</span></div><div class="s">' + x.s + '</div></div>';
    }).join('') + '</div>';
    h += '<div id="srChart" class="chart" style="height:290px;margin-bottom:14px"></div>';
    h += '<p class="ptitle" style="margin:2px 0 8px">' + LQ + ' 持仓基金明细（按复权 Δ持股绝对值排序，默认前 20 家）</p>';
    h += '<div class="tw" id="srOpWrap">' + renderOpTable(t, 'lk_' + t) + '</div>';
    elRes.innerHTML = h;

    // FIX: stockQ[t] elements are [shares_adj, value] -> use v[0], NEVER v/10000!
    var C = getColors();
    var shData = Q.map(function (_, i) {
      var item = qArr[i];
      var sh = Array.isArray(item) ? item[0] : (typeof item === 'number' ? item : 0);
      return { value: +(sh / 1e4).toFixed(1), itemStyle: { color: i === Q.length - 1 ? C.up : 'rgba(43,95,138,.60)', borderRadius: [3, 3, 0, 0] } };
    });
    var series = [{ name: '复权合计持股(万股)', type: 'bar', data: shData, barMaxWidth: 28, yAxisIndex: 0 }];
    if (pxArr && pxArr.some(function (x) { return x > 0; })) {
      series.push({
        name: '复权季末股价($)', type: 'line', data: pxArr, yAxisIndex: 1, smooth: true,
        connectNulls: true, symbol: 'circle', symbolSize: 6,
        lineStyle: { color: C.gold, width: 2.2 }, itemStyle: { color: C.gold }
      });
    }
    mkChart('srChart', {
      animation: false,
      tooltip: { trigger: 'axis', axisPointer: { type: 'cross' }, textStyle: { fontSize: 11.5 } },
      legend: { data: series.map(function (s) { return s.name; }), top: 0, textStyle: { fontSize: 11, color: C.ink2 } },
      grid: { left: 64, right: 62, top: 34, bottom: 28 },
      xAxis: { type: 'category', data: Q, axisLabel: { fontSize: 10.5, color: C.ink3 }, axisLine: { lineStyle: { color: C.line } }, axisTick: { show: false } },
      yAxis: [
        { type: 'value', name: '万股', nameTextStyle: { fontSize: 10, color: C.ink3 }, axisLabel: { fontSize: 10, color: C.ink3 }, splitLine: { lineStyle: { color: C.split } } },
        { type: 'value', name: '股价($)', scale: true, nameTextStyle: { fontSize: 10, color: C.gold }, axisLabel: { fontSize: 10, color: C.gold }, splitLine: { show: false } }
      ],
      series: series
    });
  }

  /* ---------- 02 Overview & Sectors ---------- */
  var SECTORS = [];
  function renderOverview() {
    if (!$('chartSector')) return;
    var C = getColors();
    var sec = {};
    STOCKS.forEach(function (a) {
      var s = a.sector || '其他';
      if (!sec[s]) sec[s] = { s: s, cur: 0, prev: 0, n: 0 };
      sec[s].cur += a.cur.v; sec[s].prev += a.prev.v; sec[s].n++;
    });
    SECTORS = Object.keys(sec).map(function (s) { var o = sec[s]; o.chg = o.cur - o.prev; return o; }).sort(function (a, b) { return b.cur - a.cur; });

    // 1) Sector Net Bar
    var arrBar = SECTORS.slice().sort(function (a, b) { return a.chg - b.chg; });
    mkChart('chartSector', {
      animation: false,
      grid: { left: 8, right: 54, top: 10, bottom: 22, containLabel: true },
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'shadow' }, textStyle: { fontSize: 11.5 },
        formatter: function (ps) {
          var o = arrBar[ps[0].dataIndex];
          return '<b>' + o.s + '</b>（' + o.n + ' 只）<br>本季持仓 ' + fmt(o.cur / 1e8, 1) + ' 亿$<br>季度变动 <b>' + sgn(o.chg / 1e8, 1) + ' 亿$</b>';
        }
      },
      xAxis: { type: 'value', axisLabel: { fontSize: 10, color: C.ink3, formatter: function (v) { return fmt(v / 1e8, 0); } }, splitLine: { lineStyle: { color: C.split } } },
      yAxis: { type: 'category', data: arrBar.map(function (o) { return o.s; }), axisLabel: { fontSize: 11, color: C.ink2 }, axisLine: { lineStyle: { color: C.line } }, axisTick: { show: false } },
      series: [{
        type: 'bar', barMaxWidth: 20,
        data: arrBar.map(function (o) {
          var col = o.chg >= 0 ? C.up : C.down;
          return { value: o.chg, itemStyle: { color: col, borderRadius: o.chg >= 0 ? [0, 3, 3, 0] : [3, 0, 0, 3] }, label: { color: col } };
        }),
        label: { show: true, position: 'right', fontSize: 10.5, formatter: function (p) { return sgn(p.value / 1e8, 1); } }
      }]
    });

    // 2) Sector Pie (crisp donut + right legend with % -> zero truncation or dangling leader lines)
    var pieData = SECTORS.map(function (o) { return { name: o.s, value: +(o.cur / 1e8).toFixed(2) }; });
    var pieTot = pieData.reduce(function (s, x) { return s + x.value; }, 0) || 1;
    var piePct = {}; pieData.forEach(function (x) { piePct[x.name] = (x.value / pieTot * 100).toFixed(1); });
    mkChart('chartPie', {
      animation: false, color: PAL,
      tooltip: { trigger: 'item', textStyle: { fontSize: 11.5 }, formatter: function (p) { return '<b>' + p.name + '</b><br>持仓市值 ' + fmt(p.value, 1) + ' 亿$（' + p.percent + '%）'; } },
      legend: { type: 'scroll', orient: 'vertical', right: 8, top: 'middle', textStyle: { fontSize: 11, color: C.ink2 }, itemWidth: 10, itemHeight: 8, formatter: function (nm) { return nm + '  ' + (piePct[nm] || '0.0') + '%'; } },
      series: [{
        type: 'pie', radius: ['48%', '76%'], center: ['33%', '50%'],
        itemStyle: { borderColor: C.panelBg, borderWidth: 2 },
        label: { show: false, position: 'center' },
        emphasis: { label: { show: true, formatter: '{b}\n{d}%', fontSize: 13, fontWeight: 700, color: C.ink, lineHeight: 18 } },
        labelLine: { show: false },
        data: pieData
      }]
    });

    // 3) Attribution & Trend
    renderSectorAttr();
    renderSectorTrend();

    // 4) Narrative
    var adds = SECTORS.filter(function (o) { return o.chg > 0; }).sort(function (a, b) { return b.chg - a.chg; });
    var trims = SECTORS.filter(function (o) { return o.chg < 0; }).sort(function (a, b) { return a.chg - b.chg; });
    var exETF = STOCKS.filter(function (a) { return !isETF(a.t); });
    var topAdd = exETF.slice().sort(function (a, b) { return b.chgSV - a.chgSV; }).slice(0, 5);
    var topTrim = exETF.slice().sort(function (a, b) { return a.chgSV - b.chgSV; }).slice(0, 5);
    var tv = D.meta.totalValue || 0, pv = D.meta.prevTotalValue || 0, dv = tv - pv;
    var B = (D.analytics && D.analytics.buys20) || [];
    var S = (D.analytics && D.analytics.sells20) || [];

    var html = '<p><b>' + LQ + ' 季度，全部 ' + FUNDS.length + ' 家样本机构纯多头持仓合计 ' + fmt(tv / 1e8, 0) + ' 亿美元，较 ' + PQ + ' ' +
      (dv >= 0 ? '增加' : '减少') + ' <span class="' + cls(dv) + '">' + fmt(Math.abs(dv) / 1e8, 0) + ' 亿美元（' + (pv ? sgn(dv / pv * 100, 1) : '—') + '%）</span>。</b></p><ul>';
    html += '<li><b>行业配置：</b>市值增加最多为 ' + adds.slice(0, 3).map(function (o) { return '<b>' + o.s + '</b> ' + pctSpan(o.chg / 1e8, 1, ' 亿$'); }).join('、') +
      (trims.length ? '；减少集中于 ' + trims.slice(0, 3).map(function (o) { return '<b>' + o.s + '</b> ' + pctSpan(o.chg / 1e8, 1, ' 亿$'); }).join('、') : '') + '。</li>';
    html += '<li><b>个股交易（剔除价格涨跌与 ETF）：</b>净加仓居前为 ' + topAdd.map(function (a) { return '<b>' + esc(a.name || a.t) + '</b> ' + pctSpan(a.chgSV / 1e8, 2, ' 亿$'); }).join('、') +
      '；净减仓居前为 ' + topTrim.map(function (a) { return '<b>' + esc(a.name || a.t) + '</b> ' + pctSpan(a.chgSV / 1e8, 2, ' 亿$'); }).join('、') + '。</li>';
    if (B.length) {
      var avgQ = B.filter(function (x) { return x.perfQ != null; }).reduce(function (s, x) { return s + x.perfQ; }, 0) / Math.max(1, B.filter(function (x) { return x.perfQ != null; }).length);
      var avgS = B.filter(function (x) { return x.perfSince != null; }).reduce(function (s, x) { return s + x.perfSince; }, 0) / Math.max(1, B.filter(function (x) { return x.perfSince != null; }).length);
      html += '<li><b>占总股本比例加减仓：</b>净加仓比例最高为 ' + B.slice(0, 5).map(function (x) { return '<b>' + esc(tickObj(x.t).name || x.t) + '</b>（' + fmt(x.ratio, 2) + '%）'; }).join('、') +
        '；这 20 只股票上季平均 ' + pctSpan(avgQ, 1, '%') + '，季末至今平均 ' + pctSpan(avgS, 1, '%') + '。' +
        (S.length ? '净减仓比例最高为 ' + S.slice(0, 3).map(function (x) { return '<b>' + esc(tickObj(x.t).name || x.t) + '</b>（' + fmt(x.ratio, 2) + '%）'; }).join('、') + '。' : '') + '</li>';
    }
    html += '</ul>';
    if ($('overviewText')) $('overviewText').innerHTML = html;

    // 5) Flow Butterfly Chart & Top 30 Tables
    renderFlowChart(exETF);
    renderTop30Tables(exETF);
    renderAnalytics();
    renderConsensusAndStyle();
  }

  function renderSectorAttr() {
    if (!$('chartSectorAttr')) return;
    var C = getColors();
    var junkSet = {}; (D.meta.junk || []).forEach(function (t) { junkSet[t] = 1; });
    var PQ_ = D.priceQ || {}, AT = {}, covV = 0, missV = 0;
    STOCKS.forEach(function (a) {
      if (junkSet[a.t]) return;
      var px = PQ_[a.t] || [], P0 = px[px.length - 2], P1 = px[px.length - 1];
      if (!(P0 > 0 && P1 > 0)) { missV += Math.abs(a.chgV); return; }
      var pE = a.prev.v > 0 ? a.prev.v * (P1 / P0 - 1) : 0;
      var sE = a.chgV - pE;
      var s = a.sector || '其他';
      var o = AT[s] || (AT[s] = { s: s, dv: 0, pE: 0, sE: 0, n: 0 });
      o.dv += a.chgV; o.pE += pE; o.sE += sE; o.n++; covV += Math.abs(a.chgV);
    });
    var arr = Object.keys(AT).map(function (k) { return AT[k]; }).sort(function (a, b) { return Math.abs(b.dv) - Math.abs(a.dv); });
    if ($('attrSub')) {
      var covPct = covV + missV > 0 ? (covV / (covV + missV) * 100).toFixed(0) : '0';
      $('attrSub').innerHTML = '市值变动拆为 <b>增持效应</b>（基金净买入 / 净卖出）与 <b>价格效应</b>（股价涨跌），悬停查看行业明细 · 已归因 <b>' + covPct + '%</b> 变动市值';
    }
    var isPct = state.attrMode === 'pct';
    var S1 = arr.map(function (o) { return isPct ? (o.dv ? +(o.sE / Math.abs(o.dv) * 100).toFixed(1) : 0) : +(o.sE / 1e8).toFixed(2); });
    var P1 = arr.map(function (o) { return isPct ? (o.dv ? +(o.pE / Math.abs(o.dv) * 100).toFixed(1) : 0) : +(o.pE / 1e8).toFixed(2); });
    mkChart('chartSectorAttr', {
      animation: false,
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'shadow' }, textStyle: { fontSize: 11.5 },
        formatter: function (ps) {
          var o = arr[ps[0].dataIndex];
          var lines = ['<b>' + o.s + '</b>（' + o.n + ' 只标的）', '市值净变动 <b>' + sgn(o.dv / 1e8, 1) + ' 亿$</b>'];
          ps.forEach(function (p) { lines.push(p.marker + ' ' + p.seriesName + ' <b>' + sgn(p.value, 1) + (isPct ? '%' : ' 亿$') + '</b>'); });
          return lines.join('<br>');
        }
      },
      legend: { top: 0, textStyle: { fontSize: 11, color: C.ink2 } },
      grid: { left: 8, right: 32, top: 32, bottom: 22, containLabel: true },
      xAxis: { type: 'value', axisLabel: { fontSize: 10, color: C.ink3, formatter: isPct ? '{value}%' : '{value}' }, splitLine: { lineStyle: { color: C.split } } },
      yAxis: { type: 'category', data: arr.map(function (o) { return o.s; }), axisLabel: { fontSize: 11, color: C.ink2 }, axisLine: { lineStyle: { color: C.line } }, axisTick: { show: false } },
      series: [
        { name: '增持效应', type: 'bar', stack: 'a', data: S1, itemStyle: { color: C.blue }, barMaxWidth: 22 },
        { name: '价格效应', type: 'bar', stack: 'a', data: P1, itemStyle: { color: C.gold }, barMaxWidth: 22 }
      ]
    });
  }

  function renderSectorTrend() {
    if (!$('chartSectorTrend')) return;
    var C = getColors();
    var H = D.sectorHistory || {};
    var names = Object.keys(H).sort(function (a, b) { return (H[b][Q.length - 1] || 0) - (H[a][Q.length - 1] || 0); });
    if (!names.length) return;
    var pick = state.trendTop ? names.slice(0, state.trendTop) : names;
    var isPct = state.trendMode === 'pct';
    var series = pick.map(function (s, i) {
      var arr = H[s] || [];
      var col = PAL[i % PAL.length];
      return {
        name: s, type: 'line', smooth: true, symbol: 'circle', symbolSize: 5, showSymbol: false,
        lineStyle: { color: col, width: 2 }, itemStyle: { color: col }, emphasis: { focus: 'series' },
        data: Q.map(function (_, j) {
          var v = arr[j] || 0;
          return isPct ? (D.meta.qTotal && D.meta.qTotal[j] ? +(v / D.meta.qTotal[j] * 100).toFixed(2) : 0) : +(v / 1e8).toFixed(1);
        })
      };
    });
    mkChart('chartSectorTrend', {
      animation: false, color: PAL,
      tooltip: {
        trigger: 'axis', textStyle: { fontSize: 11.5 },
        formatter: function (ps) {
          var out = '<b>' + ps[0].axisValue + '</b><br>';
          ps.slice().sort(function (a, b) { return b.value - a.value; }).forEach(function (p) {
            out += p.marker + ' ' + p.seriesName + ' <b>' + fmt(p.value, isPct ? 2 : 1) + (isPct ? '%' : ' 亿$') + '</b><br>';
          });
          return out;
        }
      },
      legend: { type: 'scroll', top: 0, itemWidth: 12, itemHeight: 8, textStyle: { fontSize: 11, color: C.ink2 } },
      grid: { left: 56, right: 20, top: 38, bottom: 28 },
      xAxis: { type: 'category', boundaryGap: false, data: Q, axisLabel: { fontSize: 10.5, color: C.ink3 }, axisLine: { lineStyle: { color: C.line } }, axisTick: { show: false } },
      yAxis: { type: 'value', name: isPct ? '占全部持仓 %' : '持仓市值 亿$', nameTextStyle: { fontSize: 10, color: C.ink3 }, axisLabel: { fontSize: 10, color: C.ink3 }, splitLine: { lineStyle: { color: C.split } } },
      series: series
    });
  }

  /* ---------- 03 Fund Skill TOP 20 (Unified Dual-Percentile) ---------- */
  var openSkill = {};
  function skillDetailHTML(f, x) {
    var out = '<div style="padding:4px 0">';
    out += '<p class="ptitle" style="margin:0 0 6px"><b>' + esc(x.name) + '</b> · 综合得分 <b>' + fmt(x.score, 1) + '</b> · 持仓 ' + pctSpan(x.holdRet, 1, '%') + ' · 调仓 ' + pctSpan(x.tradeRet, 1, '%') + ' · 季末至今 ' + pctSpan(x.now_ret, 1, '%') + '</p>';
    if (x.perq && x.perq.length) {
      out += '<p class="psub" style="margin:0 0 4px">逐季分解（验证季度 · 衰减权重 w · 持仓 h / 调仓 t / 综合 c）</p><div class="perq-pills">';
      x.perq.forEach(function (q) {
        out += '<span class="perq-pill' + (q.now ? ' now' : '') + '"><span class="mut">' + esc(q.q) + '</span> <span class="mut">w' + fmt(q.w, 2) + '</span> ' +
          '<span class="' + cls(q.h) + '">持' + sgn(q.h, 1) + '</span> / ' +
          '<span class="' + cls(q.t) + '">调' + sgn(q.t, 1) + '</span> / ' +
          '<b class="' + cls(q.c) + '">' + sgn(q.c, 1) + '%</b></span>';
      });
      out += '</div>';
    }
    if (f) {
      var prev = {}; (f.hprev || []).forEach(function (h) { prev[h.t] = h; });
      var seen = {};
      var ops = [];
      (f.holdings || []).forEach(function (h) {
        seen[h.t] = 1;
        var p = prev[h.t], ds = h.s - (p ? p.s : 0), dv = h.v - (p ? p.v : 0);
        if (ds !== 0) ops.push({ t: h.t, v: h.v, dv: dv, ds: ds, act: !p ? '新建仓' : (ds > 0 ? '加仓' : '减仓') });
      });
      (f.hprev || []).forEach(function (p) {
        if (!seen[p.t]) ops.push({ t: p.t, v: 0, dv: -p.v, ds: -p.s, act: '清仓' });
      });
      ops.sort(function (a, b) { return Math.abs(b.dv) - Math.abs(a.dv); });
      ops = ops.slice(0, 20);
      if (ops.length) {
        out += '<p class="psub" style="margin:6px 0 4px">最新季度调仓明细（按市值变动绝对值前 20 · ' + LQ + '）</p>';
        out += '<table class="subtab"><thead><tr><th class="l">股票</th><th class="l">代码</th><th class="l">市场</th><th>市值(亿$)</th><th>市值Δ(亿$)</th><th>复权股数Δ(万股)</th><th>操作</th></tr></thead><tbody>';
        ops.forEach(function (op) {
          var o = tickObj(op.t);
          out += '<tr><td class="l"><a href="javascript:void(0)" class="stk-link" data-go="' + esc(op.t) + '">' + esc(o.name || op.t) + '</a></td>' +
            '<td class="l tk">' + esc(op.t) + '</td><td class="l">' + mktBadge(op.t) + '</td>' +
            '<td>' + (op.v ? fmt(op.v / 1e8, 2) : '—') + '</td><td>' + pctSpan(op.dv / 1e8, 2) + '</td>' +
            '<td>' + pctSpan(op.ds / 1e4, 1) + '</td><td class="' + cls(op.ds) + '"><b>' + op.act + '</b></td></tr>';
        });
        out += '</tbody></table>';
      }
    }
    return out + '</div>';
  }

  var f13ActiveOnly = true;
  function isActive13F(x) {
    var f = FUNDS.filter(function (z) { return z.id === x.id; })[0];
    if (!f) return true;
    var nm = String(f.name || '').toUpperCase();
    if (/VANGUARD|BLACKROCK|STATE STREET|GEODE|CITADEL|JANE STREET|SUSQUEHANNA|MILLENNIUM|TWO SIGMA|RENAISSANCE|POINT72|D\.?E\.?\s*SHAW/.test(nm)) return false;
    if (f.nHoldings && f.nHoldings > 350 && (f.conc == null || f.conc < 25)) return false;
    return true;
  }
  function renderAnalytics() {
    var A = D.analytics || {}, rawF20 = A.funds20 || [], b20 = A.buys20 || [], s20 = A.sells20 || [];
    var f20 = f13ActiveOnly ? rawF20.filter(isActive13F) : rawF20;
    var ftb = document.querySelector('#skillTable tbody');
    if (ftb) {
      var h = f20.map(function (x, idx) {
        var st = isStar(x.id), isOpen = !!openSkill[x.id];
        var row = '<tr class="expandable' + (isOpen ? ' open' : '') + (st ? ' starred' : '') + '" data-skill="' + esc(x.id) + '">' +
          '<td class="c num">' + x.rank + '</td>' +
          '<td class="c"><span class="star' + (st ? ' on' : '') + '" data-star="' + esc(x.id) + '" title="点击切换星标">' + (st ? '★' : '☆') + '</span></td>' +
          '<td class="l nm"><span class="chev">▶</span>' + esc(x.name) + '</td>' +
          '<td class="l">' + srcBadge(x.source) + '</td>' +
          '<td>' + fmt(x.scale, 1) + '</td>' +
          '<td><b>' + fmt(x.score, 1) + '</b></td>' +
          '<td>' + pctSpan(x.holdRet, 1, '%') + ' <span class="mut">/' + fmt(x.hold_pct, 0) + '</span></td>' +
          '<td>' + pctSpan(x.tradeRet, 1, '%') + ' <span class="mut">/' + fmt(x.trade_pct, 0) + '</span></td>' +
          '<td><b>' + pctSpan(x.ret, 1, '%') + '</b></td>' +
          '<td>' + pctSpan(x.now_ret, 1, '%') + '</td>' +
          '<td>' + fmt(x.hit, 0) + '%</td><td>' + x.nq + '</td></tr>';
        if (isOpen) {
          var f = FUNDS.filter(function (z) { return z.id === x.id; })[0];
          row += '<tr class="frow"><td colspan="12">' + skillDetailHTML(f, x) + '</td></tr>';
        }
        return row;
      }).join('');
      ftb.innerHTML = h || '<tr><td colspan="12" class="empty">暂无参评数据</td></tr>';
      ftb.querySelectorAll('tr[data-skill]').forEach(function (tr) {
        tr.addEventListener('click', function () {
          var id = this.getAttribute('data-skill');
          openSkill[id] = !openSkill[id];
          renderAnalytics();
        });
      });
      ftb.querySelectorAll('[data-star]').forEach(function (s) {
        s.addEventListener('click', function (e) { e.stopPropagation(); toggleStar(this.getAttribute('data-star')); });
      });
    }
    if ($('skillSummary')) {
      $('skillSummary').innerHTML = '参与综合评估机构 ' + (A.nEligible || 0) + ' 家 · ' +
        '<label style="cursor:pointer;display:inline-flex;align-items:center;gap:4px;margin-left:6px"><input type="checkbox" id="f13ActiveChk"' + (f13ActiveOnly ? ' checked' : '') + '> <b>仅看高主动精选机构（剔除被动巨型指数/量化做市，' + f20.length + '/' + rawF20.length + ' 家）</b></label>' +
        ' · <a href="./backtest.html" style="color:var(--blue,#2563eb);font-weight:700;text-decoration:none">v4.3 严格 PIT(+46d) 策略回测 ↗</a>';
      if ($('f13ActiveChk')) $('f13ActiveChk').addEventListener('change', function () { f13ActiveOnly = !!this.checked; renderAnalytics(); });
    }
    if ($('skillAsOf')) $('skillAsOf').textContent = A.priceDate ? ('行情截至 ' + A.priceDate) : '';
    if ($('skillFootnote')) {
      $('skillFootnote').innerHTML = '口径：<b>持仓收益</b> = 季末全部纯多头持仓在下一验证期的市值加权全收益；<b>调仓收益</b> = 复权 Δ股数 × 季末价在下一验证期收益（含清仓反向计收益）。<b>综合得分</b> = 50% 持仓分位 + 50% 调仓分位（0–100，半衰期 ' + (A.halfLife || 4) + ' 季），最新季（' + (A.lastQ || LQ) + '）验证期为季末至今。<b>PIT 与拥挤度提示：</b>SEC 13F 法定披露滞后 45 天，单季市值占比变化易混入股价涨跌；严格 PIT(+46d) 回测表明，高拥挤巨型重仓（高 log V_13F）OOS 跑输，而「低机构拥挤度 + 2Q/4Q 剔价纯股数增持」OOS 多空年化 +18.7%（夏普 2.03），详见<a href="./backtest.html" style="color:var(--blue,#2563eb);font-weight:600">策略回测页</a>。';
    }

    function fillRatio(sel, rows) {
      var tb = document.querySelector(sel + ' tbody');
      if (!tb) return;
      tb.innerHTML = rows.filter(function (x) { return !isETF(x.t); }).map(function (x, idx) {
        var o = tickObj(x.t);
        return '<tr><td class="c num">' + (idx + 1) + '</td>' +
          '<td class="l nm" title="' + esc(o.name || x.t) + '"><a href="javascript:void(0)" class="stk-link" data-go="' + esc(x.t) + '">' + esc(o.name || x.t) + '</a>' + cnTag(x.t) + '</td>' +
          '<td class="l tk">' + esc(x.t) + '</td>' +
          '<td class="l">' + esc(o.sector || '其他') + '</td>' +
          '<td>' + fmt(Math.abs(x.addShares || 0) / 1e4, 1) + '</td>' +
          '<td><b>' + fmt(x.ratio, 2) + '%</b></td>' +
          '<td>' + pctSpan(x.perfQ, 1, '%') + '</td>' +
          '<td>' + pctSpan(x.perfSince, 1, '%') + '</td></tr>';
      }).join('') || '<tr><td colspan="8" class="empty">暂无数据</td></tr>';
    }
    fillRatio('#buyRatioTable', b20);
    fillRatio('#sellRatioTable', s20);
  }

  /* ---------- 04 Flow Butterfly Chart & TOP 30 ---------- */
  function renderFlowChart(exETF) {
    if (!$('chartFlow')) return;
    var C = getColors();
    var buys = exETF.filter(function (a) { return a.chgSV > 0; }).sort(function (a, b) { return b.chgSV - a.chgSV; }).slice(0, 12);
    var sells = exETF.filter(function (a) { return a.chgSV < 0; }).sort(function (a, b) { return a.chgSV - b.chgSV; }).slice(0, 12);
    var combined = sells.slice().reverse().concat(buys.slice().reverse());
    mkChart('chartFlow', {
      animation: false,
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'shadow' }, textStyle: { fontSize: 11.5 },
        formatter: function (ps) {
          var a = combined[ps[0].dataIndex];
          return '<b>' + esc(a.name || a.t) + ' (' + esc(a.t) + ')</b> · ' + esc(a.sector) +
            '<br>纯交易变动 <b>' + sgn(a.chgSV / 1e8, 2) + ' 亿$</b><br>最新持仓 ' + fmt(a.cur.v / 1e8, 1) + ' 亿$ · ' + a.cur.n + ' 家基金';
        }
      },
      grid: { left: 10, right: 52, top: 14, bottom: 24, containLabel: true },
      xAxis: { type: 'value', name: '亿$', nameTextStyle: { fontSize: 10, color: C.ink3 }, axisLabel: { fontSize: 10, color: C.ink3 }, splitLine: { lineStyle: { color: C.split } } },
      yAxis: { type: 'category', data: combined.map(function (a) { return a.t + ' ' + (a.name || '').slice(0, 12); }), axisLabel: { fontSize: 10.5, color: C.ink2, interval: 0 }, axisLine: { lineStyle: { color: C.line } }, axisTick: { show: false } },
      series: [{
        type: 'bar', barMaxWidth: 14,
        data: combined.map(function (a) {
          var v = +(a.chgSV / 1e8).toFixed(2);
          var col = v >= 0 ? C.up : C.down;
          return { value: v, itemStyle: { color: col, borderRadius: v >= 0 ? [0, 3, 3, 0] : [3, 0, 0, 3] } };
        }),
        label: { show: true, position: 'right', fontSize: 9.5, color: C.ink3, formatter: function (p) { return sgn(p.value, 1); } }
      }]
    });
  }

  var openTopAdd = {}, openTopTrim = {};
  function renderTop30Tables(exETF) {
    function fill(id, rows, openMap, prefix) {
      var tb = document.querySelector('#' + id + ' tbody');
      if (!tb) return;
      tb.innerHTML = rows.map(function (a, i) {
        var isOpen = !!openMap[a.t];
        var h = '<tr class="expandable' + (isOpen ? ' open' : '') + '" data-top="' + prefix + a.t + '">' +
          '<td class="c num">' + (i + 1) + '</td>' +
          '<td class="l nm" title="' + esc(a.name) + '"><span class="chev">▶</span>' + esc(a.name || a.t) + cnTag(a.t) + '</td>' +
          '<td class="l tk"><a href="javascript:void(0)" class="stk-link" data-go="' + esc(a.t) + '">' + esc(a.t) + '</a></td>' +
          '<td class="l">' + esc(a.sector) + '</td>' +
          '<td>' + fmt(a.cur.v / 1e8, 2) + '</td>' +
          '<td>' + pctSpan(a.chgSV / 1e8, 2) + '</td>' +
          '<td>' + a.cur.n + '</td></tr>';
        if (isOpen) {
          h += '<tr class="frow"><td colspan="7"><p class="ptitle" style="margin:0 0 6px">各机构对 <b>' + esc(a.name || a.t) + ' (' + esc(a.t) + ')</b> 的操作 · ' + LQ + '</p>' +
            renderOpTable(a.t, prefix + a.t) + '</td></tr>';
        }
        return h;
      }).join('');
      tb.querySelectorAll('tr[data-top]').forEach(function (tr) {
        tr.addEventListener('click', function () {
          var v = this.getAttribute('data-top'), tk = v.slice(prefix.length);
          openMap[tk] = !openMap[tk];
          renderTop30Tables(exETF);
        });
      });
    }
    fill('addTable', exETF.filter(function (a) { return a.chgSV > 0; }).sort(function (a, b) { return b.chgSV - a.chgSV; }).slice(0, 30), openTopAdd, 'add_');
    fill('trimTable', exETF.filter(function (a) { return a.chgSV < 0; }).sort(function (a, b) { return a.chgSV - b.chgSV; }).slice(0, 30), openTopTrim, 'trim_');
  }

  /* ---------- 05 Consensus & Fund Style Scatter ---------- */
  function renderConsensusAndStyle() {
    var cons = (D.analytics && D.analytics.consensus) || {};
    function fillCons(id, rows, mode) {
      var tb = document.querySelector('#' + id + ' tbody');
      if (!tb) return;
      tb.innerHTML = (rows || []).map(function (r) {
        var nameCell = '<td class="l nm" title="' + esc(r.name) + '"><a href="javascript:void(0)" class="stk-link" data-go="' + esc(r.t) + '">' + esc(r.name || r.t) + '</a> <span class="tk mut">' + esc(r.t) + '</span></td>';
        if (mode === 'div') {
          return '<tr>' + nameCell + '<td class="up">' + r.buy + '</td><td class="down">' + r.sell + '</td><td>' + fmt(r.v, 1) + '</td></tr>';
        }
        return '<tr>' + nameCell + '<td class="up">' + r.buy + '<span class="mut">(' + r.new + ')</span></td>' +
          '<td class="down">' + r.sell + '<span class="mut">(' + r.exit + ')</span></td>' +
          '<td><b>' + pctSpan(r.net, 0) + '</b></td></tr>';
      }).join('') || '<tr><td colspan="4" class="empty">暂无数据</td></tr>';
    }
    fillCons('consBuyTable', cons.buyTop, 'buy');
    fillCons('consSellTable', cons.sellTop, 'sell');
    fillCons('consDivTable', cons.divTop, 'div');

    if ($('chartStyle')) {
      var C = getColors();
      var groups = { provided: [], top200: [], top_perf: [] };
      FUNDS.forEach(function (f) {
        var aum = f.lastNav / 1e8;
        if (!(aum > 0.5)) return;
        var g = f.source === 'provided' ? 'provided' : (f.source === 'top_perf' ? 'top_perf' : 'top200');
        groups[g].push({ value: [+aum.toFixed(1), f.conc || 0], name: f.name, n: f.nHoldings || (f.holdings || []).length });
      });
      mkChart('chartStyle', {
        animation: false,
        tooltip: {
          trigger: 'item', textStyle: { fontSize: 11.5 },
          formatter: function (p) {
            var d = p.data;
            return '<b>' + esc(d.name) + '</b>（' + p.seriesName + '）<br>纯多头持仓 <b>' + fmt(d.value[0], 1) + ' 亿$</b><br>前10集中度 <b>' + fmt(d.value[1], 1) + '%</b> · 共 ' + d.n + ' 只持仓';
          }
        },
        legend: { top: 0, textStyle: { fontSize: 11, color: C.ink2 } },
        grid: { left: 54, right: 24, top: 34, bottom: 38 },
        xAxis: { type: 'log', name: '持仓规模(亿$，对数)', nameLocation: 'middle', nameGap: 24, nameTextStyle: { fontSize: 10.5, color: C.ink3 }, axisLabel: { fontSize: 10, color: C.ink3 }, splitLine: { lineStyle: { color: C.split } } },
        yAxis: { type: 'value', name: '前10仓位 %', min: 0, max: 100, nameTextStyle: { fontSize: 10.5, color: C.ink3 }, axisLabel: { fontSize: 10, color: C.ink3 }, splitLine: { lineStyle: { color: C.split } } },
        series: [
          { name: '美股规模 TOP200', type: 'scatter', symbolSize: 8, itemStyle: { color: 'rgba(43,95,138,.68)' }, data: groups.top200 },
          { name: '用户精选', type: 'scatter', symbolSize: 10, itemStyle: { color: 'rgba(200,50,43,.80)' }, data: groups.provided },
          { name: '绩优中大型 TOP50', type: 'scatter', symbolSize: 10, itemStyle: { color: 'rgba(169,129,47,.88)' }, data: groups.top_perf }
        ]
      });
    }
  }

  /* ---------- LISTS PAGE: 01 Fund Desk ---------- */
  var openFunds = {}, pinMode = false;
  function thS(k, label, curK, curD, extraCls) {
    var on = curK === k;
    return '<th class="s ' + (extraCls || '') + (on ? (curD === 1 ? ' asc' : ' desc') : '') + '" data-k="' + k + '">' + label + '</th>';
  }
  function sortedFunds() {
    var arr = FUNDS.slice();
    var tab = state.tab;
    if (tab === 'star') arr = arr.filter(function (f) { return isStar(f.id); });
    else if (tab === 'provided') arr = arr.filter(function (f) { return f.source === 'provided'; });
    else if (tab === 'top200') arr = arr.filter(function (f) { return f.in200 || f.source === 'top200'; });
    else if (tab === 'top_perf') arr = arr.filter(function (f) { return f.source === 'top_perf'; });
    if (window._fundQuery) {
      var q = window._fundQuery.toLowerCase();
      arr = arr.filter(function (f) { return (f.name + ' ' + (f.sec || '') + ' ' + f.cik).toLowerCase().indexOf(q) >= 0; });
    }
    var k = state.fundSort, d = state.fundDir;
    arr.sort(function (a, b) {
      var va, vb;
      if (k === 'name') { va = a.name; vb = b.name; }
      else if (k === 'period') { va = a.period || ''; vb = b.period || ''; }
      else if (k === 'date') { va = a.date || ''; vb = b.date || ''; }
      else if (k === 'holdings') { va = a.nHoldings || (a.holdings || []).length; vb = b.nHoldings || (b.holdings || []).length; }
      else if (k === 'top10') { va = a.conc || 0; vb = b.conc || 0; }
      else if (k === 'navchg') { va = a.navChg || 0; vb = b.navChg || 0; }
      else { va = a.lastNav; vb = b.lastNav; }
      if (typeof va === 'string') return va.localeCompare(vb) * d;
      return (va - vb) * d;
    });
    // Starred funds pinned to top (respecting drag order)
    var stars = arr.filter(function (f) { return isStar(f.id); });
    var others = arr.filter(function (f) { return !isStar(f.id); });
    if (pinMode || k === 'value') {
      var rk = {}; state.order.forEach(function (id, i) { rk[id] = i; });
      stars.sort(function (a, b) { return (rk[a.id] === undefined ? 999 : rk[a.id]) - (rk[b.id] === undefined ? 999 : rk[b.id]); });
    }
    return stars.concat(others);
  }

  function fundDetailHTML(f) {
    var hs = (f.holdings || []).slice().sort(function (a, b) { return b.v - a.v; });
    var prev = {}; (f.hprev || []).forEach(function (x) { prev[x.t] = x; });
    var nav = f.lastNav || 1, prevNav = f.prevNav || nav;
    var s = '<div class="navwrap"><div class="navchart" id="nav_' + f.id + '"></div><div class="navstats">' +
      '<div class="nbox"><div class="l">最新纯多头总持仓</div><div class="v">' + fmt(f.lastNav / 1e8, 2) + ' 亿$</div><div class="s">' + esc(f.period) + ' · 共 ' + (f.nHoldings || hs.length) + ' 只股票</div></div>' +
      '<div class="nbox"><div class="l">季度持仓变动</div><div class="v ' + cls(f.navChg) + '">' + sgn(f.navChg, 2) + '%</div><div class="s">' + PQ + ' → ' + LQ + '</div></div>' +
      '<div class="nbox"><div class="l">近 12 季总持仓(亿$)</div><div class="v" style="font-size:12px;line-height:1.5">' + f.nav.map(function (v) { return fmt(v / 1e8, 0); }).join(' · ') + '</div></div>' +
      '</div></div>';
    s += '<p class="psub" style="margin:4px 0 6px">持仓明细（按市值降序' + ((f.nHoldings || 0) > hs.length ? '，展示前 ' + hs.length + ' 大重仓' : '') + '，持股数均已拆合股复权）</p>';
    s += '<table class="subtab"><thead><tr><th class="c">#</th><th class="l">股票</th><th class="l">市场</th><th>占比%</th><th>Δpp</th><th>复权持股(万股)</th><th>Δ万股</th><th>市值(亿$)</th></tr></thead><tbody>';
    var seen = {};
    hs.forEach(function (x, i) {
      seen[x.t] = 1;
      var o = tickObj(x.t), p = prev[x.t];
      var pct = x.v / nav * 100, pctP = p && prevNav ? p.v / prevNav * 100 : null;
      var ds = p ? x.s - p.s : null;
      s += '<tr><td class="c">' + (i + 1) + '</td><td class="l"><a href="javascript:void(0)" class="stk-link" data-go="' + esc(x.t) + '">' + esc(o.name || x.t) + '</a> <span class="mut num">' + esc(x.t) + '</span></td>' +
        '<td class="l">' + mktBadge(x.t) + '</td><td>' + fmt(pct, 2) + '</td>' +
        '<td>' + (pctP === null ? '<span class="up">新进</span>' : pctSpan(pct - pctP, 2)) + '</td>' +
        '<td>' + fmt(x.s / 1e4, 1) + '</td><td>' + (ds === null ? '<span class="up">新进</span>' : pctSpan(ds / 1e4, 1)) + '</td>' +
        '<td>' + fmt(x.v / 1e8, 2) + '</td></tr>';
    });
    (f.hprev || []).forEach(function (p) {
      if (seen[p.t]) return;
      var o = tickObj(p.t), pctP = prevNav ? p.v / prevNav * 100 : 0;
      s += '<tr style="opacity:.62"><td class="c">—</td><td class="l"><a href="javascript:void(0)" class="stk-link" data-go="' + esc(p.t) + '">' + esc(o.name || p.t) + '</a> <span class="mut num">' + esc(p.t) + '</span></td>' +
        '<td class="l"><span class="mkt EXIT">清仓</span></td><td>0.00</td><td>' + pctSpan(-pctP, 2) + '</td>' +
        '<td>0.0</td><td>' + pctSpan(-p.s / 1e4, 1) + '</td><td>—</td></tr>';
    });
    return s + '</tbody></table>';
  }

  function drawFundNav(id) {
    var f = FUNDS.filter(function (x) { return x.id === id; })[0];
    if (!f || !$('nav_' + id)) return;
    var C = getColors();
    mkChart('nav_' + id, {
      animation: false, grid: { left: 52, right: 12, top: 14, bottom: 22 },
      tooltip: { trigger: 'axis', textStyle: { fontSize: 11 }, formatter: function (p) { return Q[p[0].dataIndex] + '<br>纯多头持仓 <b>' + fmt(p[0].value, 2) + ' 亿$</b>'; } },
      xAxis: { type: 'category', data: Q, axisLabel: { fontSize: 9.5, interval: 2, color: C.ink3 }, axisLine: { lineStyle: { color: C.line } }, axisTick: { show: false } },
      yAxis: { type: 'value', scale: true, splitLine: { lineStyle: { color: C.split } }, axisLabel: { fontSize: 9.5, color: C.ink3 } },
      series: [{ type: 'line', data: f.nav.map(function (v) { return +(v / 1e8).toFixed(2); }), smooth: true, symbol: 'circle', symbolSize: 4, lineStyle: { color: C.blue, width: 2 }, itemStyle: { color: C.blue }, areaStyle: { color: 'rgba(43,95,138,.09)' } }]
    });
  }

  function renderFunds() {
    var el = $('fundList'); if (!el) return;
    var arr = sortedFunds();
    if ($('fundCount')) $('fundCount').textContent = '共 ' + arr.length + ' 家 · 星标 ' + FUNDS.filter(function (f) { return isStar(f.id); }).length + ' 家';
    var show = arr.slice(0, state.fundShow);
    var head = '<thead><tr><th class="c" style="width:36px">★</th>' +
      thS('name', '基金名称', state.fundSort, state.fundDir, 'l') +
      thS('value', '持仓市值(亿$)', state.fundSort, state.fundDir) +
      thS('navchg', '季度变动%', state.fundSort, state.fundDir) +
      thS('period', '报告期', state.fundSort, state.fundDir) +
      thS('date', '申报日期', state.fundSort, state.fundDir) +
      thS('holdings', '持股数', state.fundSort, state.fundDir) +
      thS('top10', '前10仓位%', state.fundSort, state.fundDir) + '</tr></thead>';
    var body = show.map(function (f) {
      var st = isStar(f.id), isOpen = !!openFunds[f.id];
      var row = '<tr class="expandable' + (st ? ' starred' : '') + (isOpen ? ' open' : '') + '" data-fid="' + esc(f.id) + '">' +
        '<td class="c"><span class="star' + (st ? ' on' : '') + '" data-star="' + esc(f.id) + '">' + (st ? '★' : '☆') + '</span></td>' +
        '<td class="l"><span class="chev">▶</span><span class="fn">' + esc(f.name) + '</span>' + srcBadge(f.source) +
        '<div class="mut" style="font-size:10.5px;padding-left:14px">' + esc(f.sec || ('CIK ' + f.cik)) + '</div></td>' +
        '<td><b>' + fmt(f.lastNav / 1e8, 1) + '</b></td>' +
        '<td>' + pctSpan(f.navChg, 1, '%') + '</td>' +
        '<td class="num">' + esc(f.period || '—') + '</td>' +
        '<td class="num">' + esc(f.date || '—') + '</td>' +
        '<td>' + (f.nHoldings || (f.holdings || []).length) + '</td>' +
        '<td>' + fmt(f.conc, 1) + '%</td></tr>';
      if (isOpen) row += '<tr class="frow"><td colspan="8">' + fundDetailHTML(f) + '</td></tr>';
      return row;
    }).join('');
    el.innerHTML = '<div class="tblwrap"><div class="tw"><table class="tbl" id="fundTable">' + head + '<tbody>' +
      (body || '<tr><td colspan="8" class="empty">没有符合条件的基金</td></tr>') + '</tbody></table></div></div>';

    var fm = $('fundMore');
    if (fm) {
      fm.innerHTML = arr.length > state.fundShow
        ? '<span class="foldbtn" id="fundMoreBtn">展开更多（剩余 ' + (arr.length - state.fundShow) + ' 家）▾</span>'
        : (state.fundShow > 30 && arr.length > 30 ? '<span class="foldbtn" id="fundFoldBtn">收起，仅显示前 30 家 ▴</span>' : '');
      if ($('fundMoreBtn')) $('fundMoreBtn').onclick = function () { state.fundShow += 50; renderFunds(); };
      if ($('fundFoldBtn')) $('fundFoldBtn').onclick = function () { state.fundShow = 30; renderFunds(); };
    }
    el.querySelectorAll('[data-star]').forEach(function (s) {
      s.addEventListener('click', function (e) { e.stopPropagation(); toggleStar(this.getAttribute('data-star')); });
    });
    el.querySelectorAll('tr[data-fid]').forEach(function (tr) {
      tr.addEventListener('click', function () {
        var id = this.getAttribute('data-fid');
        openFunds[id] = !openFunds[id];
        renderFunds();
      });
    });
    el.querySelectorAll('th.s').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = this.getAttribute('data-k');
        if (state.fundSort === k) state.fundDir *= -1; else { state.fundSort = k; state.fundDir = (k === 'name' ? 1 : -1); }
        renderFunds();
      });
    });
    if (pinMode) initDrag();
    Object.keys(openFunds).forEach(function (id) { if (openFunds[id]) setTimeout(function () { drawFundNav(id); }, 30); });
  }

  function initDrag() {
    var list = $('fundList'); if (!list) return;
    list.querySelectorAll('tr.starred[data-fid]').forEach(function (tr) {
      tr.draggable = true;
      tr.ondragstart = function (e) { e.dataTransfer.setData('text/plain', tr.getAttribute('data-fid')); tr.classList.add('dragging'); };
      tr.ondragend = function () { tr.classList.remove('dragging'); list.querySelectorAll('.dropzone').forEach(function (x) { x.classList.remove('dropzone'); }); };
      tr.ondragover = function (e) { e.preventDefault(); tr.classList.add('dropzone'); };
      tr.ondragleave = function () { tr.classList.remove('dropzone'); };
      tr.ondrop = function (e) {
        e.preventDefault(); tr.classList.remove('dropzone');
        var src = e.dataTransfer.getData('text/plain'), tgt = tr.getAttribute('data-fid');
        if (!src || src === tgt) return;
        var order = state.order.filter(function (x) { return x !== src; });
        var ti = order.indexOf(tgt);
        if (ti < 0) order.push(src); else order.splice(ti, 0, src);
        state.order = order; save(); renderFunds();
      };
    });
  }

  /* ---------- LISTS PAGE: 02 China Related Table (Unified) ---------- */
  var openChina = {};
  function renderChina() {
    var el = $('chinaList'); if (!el) return;
    var q = (window._chinaQuery || '').toLowerCase();
    var arr = STOCKS.filter(function (a) {
      if (!isCN(a.t) || (a.cur.v <= 0 && a.prev.v <= 0)) return false;
      if (q && (a.t + ' ' + a.name).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var k = state.chinaSort, d = state.chinaDir;
    arr.sort(function (a, b) {
      var va = k === 'name' ? a.name : (k === 'sector' ? a.sector : (k === 'chgV' ? a.chgV : (k === 'chgSV' ? a.chgSV : (k === 'shares' ? a.cur.s : (k === 'chgS' ? a.chgS : (k === 'funds' ? a.cur.n : (k === 'price' ? (a.price || 0) : a.cur.v)))))));
      var vb = k === 'name' ? b.name : (k === 'sector' ? b.sector : (k === 'chgV' ? b.chgV : (k === 'chgSV' ? b.chgSV : (k === 'shares' ? b.cur.s : (k === 'chgS' ? b.chgS : (k === 'funds' ? b.cur.n : (k === 'price' ? (b.price || 0) : b.cur.v)))))));
      if (typeof va === 'string') return va.localeCompare(vb) * d;
      return (va - vb) * d;
    });
    if ($('chinaCount')) $('chinaCount').textContent = '共 ' + arr.length + ' 只中国相关股票';
    var show = arr.slice(0, state.chinaShow);
    var head = '<thead><tr>' +
      thS('name', '股票', k, d, 'l') + thS('sector', 'GICS 行业', k, d, 'l') +
      thS('value', '持仓市值(亿$)', k, d) + thS('chgV', '市值Δ(亿$)', k, d) +
      thS('chgSV', '交易Δ(亿$)', k, d) + thS('shares', '复权持股(万股)', k, d) +
      thS('chgS', 'Δ万股', k, d) + thS('funds', '基金数', k, d) + thS('price', '季末价($)', k, d) + '</tr></thead>';
    var body = show.map(function (a) {
      var isOpen = !!openChina[a.t];
      var row = '<tr class="expandable' + (isOpen ? ' open' : '') + '" data-cn="' + esc(a.t) + '">' +
        '<td class="l nm"><span class="chev">▶</span><a href="javascript:void(0)" class="stk-link" data-go="' + esc(a.t) + '">' + esc(a.name || a.t) + '</a> <span class="tk mut">' + esc(a.t) + '</span>' + cnTag(a.t) + '</td>' +
        '<td class="l">' + esc(a.sector) + '</td>' +
        '<td><b>' + fmt(a.cur.v / 1e8, 2) + '</b></td>' +
        '<td>' + pctSpan(a.chgV / 1e8, 2) + '</td>' +
        '<td>' + pctSpan(a.chgSV / 1e8, 2) + '</td>' +
        '<td>' + fmt(a.cur.s / 1e4, 1) + '</td>' +
        '<td>' + pctSpan(a.chgS / 1e4, 1) + '</td>' +
        '<td>' + a.cur.n + '</td>' +
        '<td>' + (a.price ? fmt(a.price, 2) : '—') + '</td></tr>';
      if (isOpen) row += '<tr class="frow"><td colspan="9"><p class="ptitle" style="margin:0 0 6px">各机构对 <b>' + esc(a.name || a.t) + ' (' + esc(a.t) + ')</b> 的操作 · ' + LQ + '</p>' + renderOpTable(a.t, 'cn_' + a.t) + '</td></tr>';
      return row;
    }).join('');
    el.innerHTML = '<div class="tblwrap"><div class="tw"><table class="tbl">' + head + '<tbody>' + (body || '<tr><td colspan="9" class="empty">无数据</td></tr>') + '</tbody></table></div></div>';
    var cm = $('chinaMore');
    if (cm) {
      cm.innerHTML = arr.length > state.chinaShow
        ? '<span class="foldbtn" id="cnMoreBtn">展开全部 ' + arr.length + ' 只 ▾</span>'
        : (state.chinaShow > 30 && arr.length > 30 ? '<span class="foldbtn" id="cnFoldBtn">收起，仅显示前 30 只 ▴</span>' : '');
      if ($('cnMoreBtn')) $('cnMoreBtn').onclick = function () { state.chinaShow = arr.length; renderChina(); };
      if ($('cnFoldBtn')) $('cnFoldBtn').onclick = function () { state.chinaShow = 30; renderChina(); };
    }
    el.querySelectorAll('tr[data-cn]').forEach(function (tr) {
      tr.addEventListener('click', function () { var t = this.getAttribute('data-cn'); openChina[t] = !openChina[t]; renderChina(); });
    });
    el.querySelectorAll('th.s').forEach(function (th) {
      th.addEventListener('click', function () {
        var nk = this.getAttribute('data-k');
        if (state.chinaSort === nk) state.chinaDir *= -1; else { state.chinaSort = nk; state.chinaDir = (nk === 'name' || nk === 'sector') ? 1 : -1; }
        renderChina();
      });
    });
  }

  /* ---------- LISTS PAGE: 03 Master Stock Table ---------- */
  function renderStocks() {
    if (!$('masterTable')) return;
    var sel = $('sectorFilter');
    if (sel && sel.options.length <= 1) {
      var secs = {}; STOCKS.forEach(function (a) { secs[a.sector] = 1; });
      sel.innerHTML = '<option value="">全部 GICS 行业</option>' + Object.keys(secs).sort().map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + '</option>'; }).join('');
      sel.onchange = function () { state.stockShow = 40; renderStockRows(); };
    }
    renderStockRows();
  }
  function renderStockRows() {
    var tbl = $('masterTable'); if (!tbl) return;
    var q = (window._stockQuery || '').toLowerCase();
    var sf = $('sectorFilter') ? $('sectorFilter').value : '';
    var cf = state.countryFilter || '';
    var arr = STOCKS.filter(function (a) {
      if (q && (a.t + ' ' + a.name).toLowerCase().indexOf(q) < 0) return false;
      if (sf && a.sector !== sf) return false;
      if (cf === 'china' && !isCN(a.t)) return false;
      if (cf === 'exetf' && isETF(a.t)) return false;
      return true;
    });
    var k = state.stockSort, d = state.stockDir;
    arr.sort(function (a, b) {
      var val = function (x) {
        if (k === 'ticker') return x.t;
        if (k === 'name') return x.name;
        if (k === 'sector') return x.sector;
        if (k === 'price') return x.price || 0;
        if (k === 'value') return x.cur.v;
        if (k === 'weight') return x.weight;
        if (k === 'shares') return x.cur.s;
        if (k === 'funds') return x.cur.n;
        if (k === 'chgValue') return x.chgV;
        if (k === 'chgSV') return x.chgSV;
        if (k === 'chgFunds') return x.chgN;
        return x.cur.v;
      };
      var va = val(a), vb = val(b);
      if (typeof va === 'string') return va.localeCompare(vb) * d;
      return (va - vb) * d;
    });
    if ($('stockCount')) $('stockCount').textContent = '共 ' + arr.length + ' 只股票';
    tbl.querySelectorAll('th.s').forEach(function (th) {
      th.classList.remove('asc', 'desc');
      if (th.getAttribute('data-k') === k) th.classList.add(d === 1 ? 'asc' : 'desc');
    });
    var show = arr.slice(0, state.stockShow);
    tbl.querySelector('tbody').innerHTML = show.map(function (a) {
      return '<tr><td class="l tk">' + esc(a.t) + '</td>' +
        '<td class="l nm"><a href="javascript:void(0)" class="stk-link" data-go="' + esc(a.t) + '">' + esc(a.name || a.t) + '</a>' + cnTag(a.t) + '</td>' +
        '<td class="l">' + esc(a.sector) + '</td>' +
        '<td>' + (a.price ? fmt(a.price, 2) : '—') + '</td>' +
        '<td><b>' + fmt(a.cur.v / 1e8, 2) + '</b></td>' +
        '<td>' + fmt(a.weight, 2) + '%</td>' +
        '<td>' + fmt(a.cur.s / 1e4, 1) + '</td>' +
        '<td>' + a.cur.n + '</td>' +
        '<td>' + pctSpan(a.chgV / 1e8, 2) + '</td>' +
        '<td>' + pctSpan(a.chgSV / 1e8, 2) + '</td>' +
        '<td>' + (a.chgN === 0 ? '—' : pctSpan(a.chgN, 0)) + '</td></tr>';
    }).join('') || '<tr><td colspan="11" class="empty">无符合条件的股票</td></tr>';

    var sm = $('stockMore');
    if (sm) {
      sm.innerHTML = arr.length > state.stockShow
        ? '<span class="foldbtn" id="stkMoreBtn">展开更多（剩余 ' + (arr.length - state.stockShow) + ' 只）▾</span>'
        : (state.stockShow > 40 && arr.length > 40 ? '<span class="foldbtn" id="stkFoldBtn">收起，仅显示前 40 只 ▴</span>' : '');
      if ($('stkMoreBtn')) $('stkMoreBtn').onclick = function () { state.stockShow += 80; renderStockRows(); };
      if ($('stkFoldBtn')) $('stkFoldBtn').onclick = function () { state.stockShow = 40; renderStockRows(); };
    }
  }

  /* ---------- Update Button (Unified WBUpdate) ---------- */
  function bindUpdate() {
    var btn = $('hdUpd'); if (!btn || !window.WBUpdate) return;
    btn.addEventListener('click', function () {
      if (btn.disabled) return;
      btn.classList.add('busy'); btn.disabled = true;
      var ring = btn.querySelector('.ring'), txt = btn.querySelector('.t');
      if (ring) ring.style.display = 'inline-block';
      if (txt) txt.textContent = '更新中';
      WBUpdate.triggerWorkflow({
        workflow: 'update-13f.yml',
        toolKey: 'f13',
        reportPath: './update_report.json',
        prevGen: (D.meta && D.meta.generated_at) || '',
        label: '13F 申报与美股复权行情',
        onDone: function () {
          btn.classList.remove('busy'); btn.disabled = false;
          if (ring) ring.style.display = 'none';
          if (txt) txt.textContent = '更新';
        }
      });
    });
  }

  /* ---------- Init & Global Delegates ---------- */
  function init() {
    seedTopStars();
    renderKPIs();
    if (window.WBUpdate) WBUpdate.showStoredReport('f13', function (u) { return isStar(u.id); });

    // Global delegated clicks for ticker jump & op-table fold
    document.addEventListener('click', function (e) {
      var lnk = e.target.closest('[data-go]');
      if (lnk) { e.preventDefault(); e.stopPropagation(); goLookup(lnk.getAttribute('data-go')); return; }
      var opb = e.target.closest('[data-opkey]');
      if (opb) {
        e.stopPropagation();
        var key = opb.getAttribute('data-opkey'), t = opb.getAttribute('data-opt');
        opOpenState[key] = !opOpenState[key];
        if (key.indexOf('lk_') === 0 && $('srOpWrap')) $('srOpWrap').innerHTML = renderOpTable(t, key);
        else if (key.indexOf('add_') === 0 || key.indexOf('trim_') === 0) renderTop30Tables(STOCKS.filter(function (a) { return !isETF(a.t); }));
        else if (key.indexOf('cn_') === 0) renderChina();
      }
    });

    // Overview page bindings
    if ($('chartSector')) {
      var am = $('attrMode');
      if (am) am.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        state.attrMode = b.dataset.m;
        am.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
        renderSectorAttr();
      });
      var tm = $('trendMode');
      if (tm) {
        tm.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.dataset.m === state.trendMode); });
        tm.addEventListener('click', function (e) {
          var b = e.target.closest('button'); if (!b) return;
          state.trendMode = b.dataset.m; save();
          tm.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
          renderSectorTrend();
        });
      }
      var tt = $('trendTop');
      if (tt) tt.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        state.trendTop = parseInt(b.dataset.n, 10);
        tt.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
        renderSectorTrend();
      });
      renderOverview();
    }

    // Lookup bindings
    if ($('quickTickers')) {
      var quick = ['NVDA', 'AAPL', 'MSFT', 'AMZN', 'META', 'GOOGL', 'BRK.B', 'TSM', 'BABA', 'PDD'];
      $('quickTickers').innerHTML = '<span class="mut" style="font-size:11.5px">热门：</span>' +
        quick.map(function (t) { return '<span class="chip" data-qt="' + t + '">' + t + '</span>'; }).join('');
      $('quickTickers').addEventListener('click', function (e) {
        var c = e.target.closest('[data-qt]'); if (!c) return;
        $('tickerInput').value = c.getAttribute('data-qt'); doSearch(c.getAttribute('data-qt'));
      });
      $('tickerGo').addEventListener('click', function () { doSearch($('tickerInput').value); });
      $('tickerInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') doSearch(this.value); });
      var savedPick = '';
      try { savedPick = localStorage.getItem('hkrd13f.lookup') || ''; if (savedPick) localStorage.removeItem('hkrd13f.lookup'); } catch (e) {}
      if (savedPick) { $('tickerInput').value = savedPick; doSearch(savedPick); }
    }

    // Lists page bindings
    if ($('fundList')) {
      $('fundTabs').addEventListener('click', function (e) {
        var c = e.target.closest('.chip'); if (!c) return;
        state.tab = c.dataset.tab; state.fundShow = 30;
        this.querySelectorAll('.chip').forEach(function (x) { x.classList.toggle('on', x === c); });
        renderFunds();
      });
      $('fundSearch').addEventListener('input', function () { window._fundQuery = this.value.trim(); state.fundShow = 30; renderFunds(); });
      $('pinMode').addEventListener('click', function () {
        pinMode = !pinMode; this.classList.toggle('on', pinMode);
        this.textContent = pinMode ? '完成拖拽' : '置顶拖拽';
        renderFunds();
      });
      $('resetStar').addEventListener('click', function () {
        if (confirm('清除所有星标与置顶顺序？')) { state.stars = {}; state.order = []; save(); renderFunds(); updateStarCounts(); }
      });
      renderFunds();
    }
    if ($('chinaList')) {
      if ($('chinaSearch')) $('chinaSearch').addEventListener('input', function () { window._chinaQuery = this.value.trim(); state.chinaShow = 30; renderChina(); });
      renderChina();
    }
    if ($('masterTable')) {
      $('stockSearch').addEventListener('input', function () { window._stockQuery = this.value.trim(); state.stockShow = 40; renderStockRows(); });
      $('countryFilterChips').addEventListener('click', function (e) {
        var c = e.target.closest('.chip'); if (!c) return;
        state.countryFilter = c.dataset.c || ''; state.stockShow = 40;
        this.querySelectorAll('.chip').forEach(function (x) { x.classList.toggle('on', x === c); });
        renderStockRows();
      });
      $('masterTable').querySelectorAll('th.s').forEach(function (th) {
        th.addEventListener('click', function () {
          var k = this.getAttribute('data-k');
          if (state.stockSort === k) state.stockDir *= -1; else { state.stockSort = k; state.stockDir = (k === 'ticker' || k === 'name' || k === 'sector') ? 1 : -1; }
          renderStockRows();
        });
      });
      renderStocks();
    }

    bindUpdate();
    window.addEventListener('resize', resizeAll);
    window.addEventListener('hkdesk:colormode', function () { if ($('chartSector')) renderOverview(); if ($('srChart') && $('tickerInput') && $('tickerInput').value) doSearch($('tickerInput').value); });
  }

  window.__f13search = doSearch;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
