(function () {
  'use strict';
  var D = window.JJ_DATA;
  if (!D) { document.body.innerHTML = '<div style="padding:40px">数据文件 data.js 加载失败</div>'; return; }
  var QS = D.meta.quarters || [], L = D.meta.latest, P = D.meta.prev;
  var LIVE = {};                       // 实时行情 code -> {px, pct, t}
  var chartMap = {}, AGG = { stocks: {}, gics: {}, totals: {} };
  var $ = function (id) { return document.getElementById(id); };
  var C = { up: '#c8322b', down: '#1f8a5f', ink: '#101418', ink2: '#3d4750', ink3: '#6b7580', line: '#e3e6ea', gold: '#a9812f', blue: '#2b5f8a' };

  function fmt(x, d) {
    d = d === undefined ? 2 : d;
    if (x === null || x === undefined || isNaN(x)) return '—';
    return (x >= 0 ? '' : '-') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function sgn(x, d) { return (x > 0 ? '+' : '') + fmt(x, d); }
  function cls(x) { return x > 0 ? 'up' : (x < 0 ? 'down' : 'flat'); }
  function yi(v) { return v / 10000; }
  function pctColor(x, d) { return '<span class="' + cls(x) + '">' + sgn(x, d === undefined ? 2 : d) + '</span>'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sortObj(o, key, dir) {
    return Object.keys(o).sort(function (a, b) {
      var x = o[a][key], y = o[b][key];
      if (typeof x === 'string') return x.localeCompare(y) * dir;
      return (x - y) * dir;
    });
  }
  function mk(id, opt) {
    var el = $(id); if (!el) return null;
    if (chartMap[id]) { try { chartMap[id].dispose(); } catch (e) {} }
    var c = echarts.init(el, null, { renderer: 'canvas' }); c.setOption(opt); chartMap[id] = c; return c;
  }
  function resizeCharts() { Object.keys(chartMap).forEach(function (id) { try { chartMap[id].resize(); } catch (e) {} }); }
  var AX = { axisLine: { lineStyle: { color: C.line } }, axisTick: { show: false },
             axisLabel: { color: C.ink3, fontSize: 10 }, splitLine: { lineStyle: { color: '#f0f2f5' } } };

  /* ---------- 汇总计算 ---------- */
  function compute() {
    QS.forEach(function (q) { AGG.totals[q] = 0; });
    D.funds.forEach(function (f) {
      QS.forEach(function (q) {
        var d = f.quarters[q]; if (!d) return;
        d.h.forEach(function (h) {
          var sm = D.stocks[h.code] || { name: h.code, hk: false, gics: '其他' };
          var st = AGG.stocks[h.code] || (AGG.stocks[h.code] = { code: h.code, name: sm.name, hk: !!sm.hk, gics: sm.gics || '其他', q: {} });
          var sq = st.q[q] || (st.q[q] = { v: 0, s: 0, n: 0, rows: [] });
          sq.v += h.v; sq.s += h.s; sq.n++; sq.rows.push({ f: f.code, fn: f.name, r: h.r, s: h.s, v: h.v, tag: f.tag });
          AGG.totals[q] += h.v;
          var g = sm.gics || '其他';
          var gg = AGG.gics[g] || (AGG.gics[g] = { name: g, q: {} });
          var gq = gg.q[q] || (gg.q[q] = { v: 0, n: 0 });
          gq.v += h.v; gq.n++;
        });
      });
    });
  }
  function qv(code, q) { var s = AGG.stocks[code]; return s && s.q[q] ? s.q[q] : { v: 0, s: 0, n: 0, rows: [] }; }
  function gshare(g, q) { var t = AGG.totals[q] || 1; var v = (AGG.gics[g] && AGG.gics[g].q[q] && AGG.gics[g].q[q].v) || 0; return v / t * 100; }
  function stockRows(q) {
    return Object.keys(AGG.stocks).map(function (c) {
      var s = AGG.stocks[c], cur = qv(c, q), prev = qv(c, P);
      return { code: c, name: s.name, hk: s.hk, gics: s.gics, v: cur.v, s: cur.s, n: cur.n,
               dv: cur.v - prev.v, ds: cur.s - prev.s, dn: cur.n - prev.n,
               share: AGG.totals[q] ? cur.v / AGG.totals[q] * 100 : 0,
               price: (D.stocks[c] && D.stocks[c].p && D.stocks[c].p[q]) || 0 };
    });
  }

  /* ---------- KPI & 叙事 ---------- */
  function renderKpis() {
    var tv = AGG.totals[L] || 0, pv = AGG.totals[P] || 0, ch = tv - pv;
    var hkV = 0;
    Object.keys(AGG.stocks).forEach(function (c) { if (AGG.stocks[c].hk) hkV += qv(c, L).v; });
    var items = [
      { k: '样本基金', v: D.meta.n_funds, s: 'A股规模TOP + 港股高配', c: '' },
      { k: '覆盖重仓股', v: D.meta.n_stocks, s: '含港股 ' + Object.keys(AGG.stocks).filter(function (c) { return AGG.stocks[c].hk; }).length + ' 只', c: '' },
      { k: '重仓市值合计', v: fmt(yi(tv), 0), u: '亿元', s: '上季 ' + fmt(yi(pv), 0) + ' 亿', c: cls(ch) },
      { k: '季度市值变动', v: sgn(yi(ch), 0), u: '亿元', s: (pv ? sgn(ch / pv * 100, 1) + '%' : '—') + ' 环比', c: cls(ch) },
      { k: '港股重仓占比', v: fmt(tv ? hkV / tv * 100 : 0, 1), u: '%', s: '重仓市值 ' + fmt(yi(hkV), 0) + ' 亿', c: '' }
    ];
    $('kpis').innerHTML = items.map(function (x) {
      return '<div class="kpi"><div class="k">' + x.k + '</div><div class="v ' + x.c + '">' + x.v +
        (x.u ? '<span style="font-size:11.5px;color:var(--ink3);font-weight:600;margin-left:3px">' + x.u + '</span>' : '') +
        '</div><div class="s">' + x.s + '</div></div>';
    }).join('');

    // 叙事
    var gs = Object.keys(AGG.gics).map(function (g) {
      return { g: g, v: (AGG.gics[g].q[L] || {}).v || 0, dv: ((AGG.gics[g].q[L] || {}).v || 0) - ((AGG.gics[g].q[P] || {}).v || 0) };
    }).sort(function (a, b) { return b.dv - a.dv; });
    var up = gs.filter(function (x) { return x.dv > 0; }).slice(0, 3);
    var dn = gs.slice().sort(function (a, b) { return a.dv - b.dv; }).filter(function (x) { return x.dv < 0; }).slice(0, 3);
    var sr = stockRows(L).sort(function (a, b) { return b.dv - a.dv; });
    var sup = sr.filter(function (x) { return x.dv > 0; }).slice(0, 5);
    var sdn = sr.filter(function (x) { return x.dv < 0; }).sort(function (a, b) { return a.dv - b.dv; }).slice(0, 5);
    function list(xs, key, unit) {
      return xs.map(function (x) { return '<b>' + esc(x[key === 'g' ? 'g' : 'name']) + '</b> ' + pctColor(yi(x.dv), 1) + unit; }).join('、');
    }
    $('narrative').innerHTML =
      '<p><b>' + L + ' 季度，样本基金前十大重仓市值合计 ' + fmt(yi(tv), 0) + ' 亿元，较 ' + P + ' ' +
      (ch >= 0 ? '增加' : '减少') + ' <span class="' + cls(ch) + '">' + fmt(Math.abs(yi(ch)), 0) + ' 亿元（' + (pv ? sgn(ch / pv * 100, 1) : '—') + '%）</span>。</b></p>' +
      '<ul>' +
      '<li>行业层面，加仓最多的是 ' + list(up, 'g', ' 亿') + '；减仓最多的是 ' + list(dn, 'g', ' 亿') + '。</li>' +
      '<li>个股层面，增持居前为 ' + list(sup, 'name', ' 亿') + '；减持居前为 ' + list(sdn, 'name', ' 亿') + '。</li>' +
      '<li>港股重仓合计 <b>' + fmt(yi(hkV), 0) + ' 亿元</b>，占全部重仓 ' + fmt(tv ? hkV / tv * 100 : 0, 1) + '%。</li>' +
      '</ul>';
  }

  /* ---------- 行业图 ---------- */
  function renderIndChart() {
    var rows = Object.keys(AGG.gics).map(function (g) {
      return { g: g, dv: ((AGG.gics[g].q[L] || {}).v || 0) - ((AGG.gics[g].q[P] || {}).v || 0) };
    }).sort(function (a, b) { return a.dv - b.dv; });
    mk('indChart', {
      grid: { left: 78, right: 18, top: 8, bottom: 22 },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: function (p) {
        var d = p[0]; return d.name + '<br/>季度变动 <b>' + sgn(yi(d.value), 2) + ' 亿元</b>';
      } },
      xAxis: Object.assign({ type: 'value', name: '亿元' }, AX),
      yAxis: Object.assign({ type: 'category', data: rows.map(function (r) { return r.g; }) }, AX, { axisLabel: { color: C.ink2, fontSize: 11 }, splitLine: { show: false } }),
      series: [{ type: 'bar', data: rows.map(function (r) {
        return { value: +yi(r.dv).toFixed(2), itemStyle: { color: r.dv > 0 ? C.up : C.down, borderRadius: r.dv > 0 ? [0, 3, 3, 0] : [3, 0, 0, 3] } };
      }), barMaxWidth: 15, label: { show: true, position: 'right', fontSize: 10, color: C.ink3,
        formatter: function (p) { return sgn(p.value, 1); } } }]
    });
    var sr = stockRows(L).sort(function (a, b) { return b.dv - a.dv; });
    var top = sr.slice(0, 10).concat(sr.slice().sort(function (a, b) { return a.dv - b.dv; }).slice(0, 10).reverse());
    mk('stkChart', {
      grid: { left: 84, right: 30, top: 8, bottom: 22 },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: function (p) {
        var d = p[0]; return d.name + '<br/>季度市值变动 <b>' + sgn(yi(d.value), 2) + ' 亿元</b>';
      } },
      xAxis: Object.assign({ type: 'value', name: '亿元' }, AX),
      yAxis: Object.assign({ type: 'category', data: top.map(function (r) { return r.name; }) }, AX, { axisLabel: { color: C.ink2, fontSize: 10.5 }, splitLine: { show: false } }),
      series: [{ type: 'bar', data: top.map(function (r) {
        return { value: +yi(r.dv).toFixed(2), itemStyle: { color: r.dv > 0 ? C.up : C.down, borderRadius: r.dv > 0 ? [0, 3, 3, 0] : [3, 0, 0, 3] } };
      }), barMaxWidth: 12, label: { show: true, position: 'right', fontSize: 9.5, color: C.ink3, formatter: function (p) { return sgn(p.value, 1); } } }]
    });
  }

  /* ---------- GICS 12 季度表 ---------- */
  var gicsMode = 'pct';
  function renderGics() {
    var gs = Object.keys(AGG.gics).sort(function (a, b) {
      return ((AGG.gics[b].q[L] || {}).v || 0) - ((AGG.gics[a].q[L] || {}).v || 0);
    });
    function cell(g, i) {
      var q = QS[i], v = (AGG.gics[g].q[q] || {}).v || 0;
      var val = gicsMode === 'pct' ? ((AGG.totals[q] ? v / AGG.totals[q] * 100 : 0)) : yi(v);
      var d = 0;
      if (i > 0) {
        var pq = QS[i - 1], pv = (AGG.gics[g].q[pq] || {}).v || 0;
        var pval = gicsMode === 'pct' ? (AGG.totals[pq] ? pv / AGG.totals[pq] * 100 : 0) : yi(pv);
        d = val - pval;
      }
      return '<td title="' + q + ' · 市值 ' + fmt(yi(v), 1) + ' 亿元">' + fmt(val, gicsMode === 'pct' ? 1 : 0) +
        (i === 0 ? '' : '<br><span class="delta ' + cls(d) + '">' + sgn(d, 1) + '</span>') + '</td>';
    }
    var h = '<thead><tr><th>GICS 一级分类</th>' + QS.map(function (q) { return '<th>' + q.slice(2) + '</th>'; }).join('') + '</tr></thead><tbody>';
    gs.forEach(function (g) { h += '<tr><td><b>' + esc(g) + '</b></td>' + QS.map(function (_, i) { return cell(g, i); }).join('') + '</tr>'; });
    h += '<tr style="font-weight:700;background:#fbfcfd"><td>合计</td>' + QS.map(function (q) {
      return '<td>' + (gicsMode === 'pct' ? '100.0' : fmt(yi(AGG.totals[q]), 0)) + '</td>';
    }).join('') + '</tr></tbody>';
    $('gicsTable').innerHTML = h;
    var lastUp = gs.map(function (g) { return { g: g, d: gshare(g, L) - gshare(g, P) }; }).sort(function (a, b) { return b.d - a.d; })[0];
    $('gicsNote').innerHTML = '占比口径 = 该行业重仓市值 ÷ 当期全部重仓市值；小字为相对上季度的百分点变化。' +
      (lastUp ? ' 本季占比提升最多：<b>' + esc(lastUp.g) + '</b> ' + pctColor(lastUp.d, 2) + ' 个百分点。' : '');
  }

  /* ---------- 星标记忆 ---------- */
  var SKEY = 'hkdesk.jj.star.v1';
  function stars() { try { return JSON.parse(localStorage.getItem(SKEY) || '{}') || {}; } catch (e) { return {}; } }
  function setStars(s) { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) {} }
  function toggleStar(code) { var s = stars(); if (s[code]) delete s[code]; else s[code] = 1; setStars(s); renderFunds(); }

  /* ---------- 基金列表 ---------- */
  var fundFilter = 'all', fundSort = { k: 'updated', d: -1 }, fundQuery = '', openFunds = {};
  function fundRows() {
    var st = stars();
    var list = D.funds.filter(function (f) {
      if (fundFilter === 'a' && f.tag !== 'a') return false;
      if (fundFilter === 'hk' && f.hk < 20) return false;
      if (fundFilter === 'star' && !st[f.code]) return false;
      if (fundQuery && (f.name + f.code).toLowerCase().indexOf(fundQuery.toLowerCase()) < 0) return false;
      return true;
    });
    list.sort(function (a, b) {
      var x, y;
      switch (fundSort.k) {
        case 'name': x = a.name; y = b.name; break;
        case 'scale': x = a.scale; y = b.scale; break;
        case 'hk': x = a.hk; y = b.hk; break;
        case 'pos': x = (a.quarters[L] || { h: [] }).h.reduce(function (s, h) { return s + h.r; }, 0); y = (b.quarters[L] || { h: [] }).h.reduce(function (s, h) { return s + h.r; }, 0); break;
        case 'mv': x = (a.quarters[L] || { h: [] }).h.reduce(function (s, h) { return s + h.v; }, 0); y = (b.quarters[L] || { h: [] }).h.reduce(function (s, h) { return s + h.v; }, 0); break;
        default: x = a.updated; y = b.updated;
      }
      if (typeof x === 'string') return x.localeCompare(y) * fundSort.d;
      return (x - y) * fundSort.d;
    });
    // 星标永远置顶
    list.sort(function (a, b) { return (st[b.code] ? 1 : 0) - (st[a.code] ? 1 : 0); });
    return list;
  }
  function fundHead() {
    function th(k, t, n) { return '<th class="s ' + (fundSort.k === k ? (fundSort.d === 1 ? 'asc' : 'desc') : '') + '" data-k="' + k + '">' + t + (n ? '<br><span style="font-weight:400">' + n + '</span>' : '') + '</th>'; }
    return '<thead><tr><th style="width:36px">★</th>' + th('name', '基金名称') + th('scale', '规模', '亿元') +
      th('hk', '港股%') + th('updated', '报告期') + th('mv', '重仓市值', '亿元') +
      th('pos', '前10仓位', '%') + '<th>最新季度变动</th></tr></thead>';
  }
  function renderFunds() {
    var list = fundRows(), st = stars();
    $('fundCount').textContent = '共 ' + list.length + ' 只 · 星标 ' + Object.keys(st).length + ' 只';
    var h = fundHead() + '<tbody>';
    if (!list.length) h += '<tr><td colspan="8" class="empty">没有匹配的基金</td></tr>';
    list.forEach(function (f) {
      var hs = (f.quarters[L] || { h: [] }).h, ps = (f.quarters[P] || { h: [] }).h;
      var pos = hs.reduce(function (s, x) { return s + x.r; }, 0);
      var ppos = ps.reduce(function (s, x) { return s + x.r; }, 0);
      var mv = hs.reduce(function (s, x) { return s + x.v; }, 0);
      var pmv = ps.reduce(function (s, x) { return s + x.v; }, 0);
      var top = hs.slice().sort(function (a, b) { return b.r - a.r; })[0];
      var chg = '—';
      if (top) {
        var old = ps.filter(function (x) { return x.code === top.code; })[0];
        chg = esc(top.name) + ' ' + (old ? pctColor(top.r - old.r, 2) + 'pp' : '<span class="up">新进</span>');
      }
      h += '<tr><td><span class="star ' + (st[f.code] ? 'on' : '') + '" data-star="' + f.code + '">' + (st[f.code] ? '★' : '☆') + '</span></td>' +
        '<td><span class="fn" data-fund="' + f.code + '">' + esc(f.name) + '</span><span class="tag ' + (f.tag === 'hk' ? 'hk' : 'a') + '">' + (f.tag === 'hk' ? '港股高配' : 'A股TOP') + '</span>' +
        '<div class="mut" style="font-size:10.5px">' + f.code + ' · ' + esc(f.type) + '</div></td>' +
        '<td>' + (f.scale ? fmt(f.scale, 1) : '—') + '</td>' +
        '<td>' + (f.hk ? fmt(f.hk, 1) : '—') + '</td>' +
        '<td class="num">' + (f.updated || '—') + '</td>' +
        '<td>' + fmt(yi(mv), 1) + '</td>' +
        '<td>' + fmt(pos, 1) + (ps.length ? '<br><span class="delta ' + cls(pos - ppos) + '">' + sgn(pos - ppos, 1) + '</span>' : '') + '</td>' +
        '<td style="text-align:left">' + chg + '<br><span class="mut" style="font-size:10px">市值 ' + pctColor(yi(mv - pmv), 1) + ' 亿</span></td></tr>';
      if (openFunds[f.code]) h += fundDetail(f);
    });
    h += '</tbody>';
    $('fundTable').innerHTML = h;
    // 事件
    Array.prototype.forEach.call($('fundTable').querySelectorAll('[data-star]'), function (e) {
      e.addEventListener('click', function (ev) { ev.stopPropagation(); toggleStar(e.getAttribute('data-star')); });
    });
    Array.prototype.forEach.call($('fundTable').querySelectorAll('[data-fund]'), function (e) {
      e.addEventListener('click', function () { var c = e.getAttribute('data-fund'); openFunds[c] = !openFunds[c]; renderFunds(); });
    });
    Array.prototype.forEach.call($('fundTable').querySelectorAll('th.s'), function (e) {
      e.addEventListener('click', function () {
        var k = e.getAttribute('data-k');
        if (fundSort.k === k) fundSort.d *= -1; else { fundSort.k = k; fundSort.d = k === 'name' ? 1 : -1; }
        renderFunds();
      });
    });
    // 净值图
    Object.keys(openFunds).forEach(function (c) {
      if (!openFunds[c]) return;
      var f = D.funds.filter(function (x) { return x.code === c; })[0]; if (!f) return;
      var el = $('nav_' + c); if (!el || !f.navs || f.navs.length < 2) return;
      var cht = mk('nav_' + c, {
        grid: { left: 42, right: 12, top: 12, bottom: 22 },
        tooltip: { trigger: 'axis' },
        xAxis: Object.assign({ type: 'category', data: f.navs.map(function (r) { return r[0]; }), boundaryGap: false }, AX, { axisLabel: { color: C.ink3, fontSize: 9, interval: Math.max(1, Math.floor(f.navs.length / 4)) } }),
        yAxis: Object.assign({ type: 'value', scale: true }, AX),
        series: [{ type: 'line', data: f.navs.map(function (r) { return r[1]; }), showSymbol: false, smooth: true,
          lineStyle: { color: C.blue, width: 1.6 }, areaStyle: { color: 'rgba(43,95,138,.07)' } }]
      });
    });
    setTimeout(resizeCharts, 60);
  }
  function fundDetail(f) {
    var hs = (f.quarters[L] || { h: [] }).h.slice().sort(function (a, b) { return b.r - a.r; });
    var ps = (f.quarters[P] || { h: [] }).h;
    var navs = Object.keys(f.navq || {}).sort();
    var navLast = f.navs && f.navs.length ? f.navs[f.navs.length - 1][1] : 0;
    var qchg = navs.length > 1 ? (f.navq[navs[navs.length - 1]] / f.navq[navs[navs.length - 2]] - 1) * 100 : 0;
    var s = '<tr class="frow"><td colspan="8" style="padding:12px 16px 16px;background:#fbfcfd">';
    s += '<div class="navwrap"><div id="nav_' + f.code + '" class="navchart"></div><div class="navstats">' +
      '<div class="nbox"><div class="l">最新单位净值</div><div class="v">' + fmt(navLast, 4) + '</div><div class="s">' + (f.navs && f.navs.length ? f.navs[f.navs.length - 1][0] : '') + '</div></div>' +
      '<div class="nbox"><div class="l">最近季度净值变动</div><div class="v ' + cls(qchg) + '">' + sgn(qchg, 2) + '%</div><div class="s">' + (navs.length > 1 ? navs[navs.length - 2] + ' → ' + navs[navs.length - 1] : '—') + '</div></div>' +
      '<div class="nbox"><div class="l">近 12 季末净值</div><div class="v" style="font-size:13px">' + navs.map(function (q) { return fmt(f.navq[q], 2); }).join(' · ') + '</div></div>' +
      '</div></div>';
    s += '<table class="subtab"><thead><tr><th>#</th><th>股票</th><th>市场</th><th>占净值%</th><th>Δ比例pp</th><th>持股万股</th><th>Δ万股</th><th>市值万元</th></tr></thead><tbody>';
    if (!hs.length) s += '<tr><td colspan="8" style="text-align:center;color:var(--ink3)">无持仓明细</td></tr>';
    hs.forEach(function (h, i) {
      var sm = D.stocks[h.code] || {};
      var old = ps.filter(function (x) { return x.code === h.code; })[0];
      var dr = old ? h.r - old.r : null, ds = old ? h.s - old.s : null;
      s += '<tr><td>' + (i + 1) + '</td><td style="text-align:left"><b>' + esc(h.name) + '</b> <span class="num mut">' + h.code + '</span></td>' +
        '<td><span class="mkt ' + (sm.hk ? 'HK' : 'CN') + '">' + (sm.hk ? '港股' : 'A股') + '</span></td>' +
        '<td>' + fmt(h.r, 2) + '</td><td>' + (dr === null ? '<span class="up">新进</span>' : pctColor(dr, 2)) + '</td>' +
        '<td>' + fmt(h.s, 2) + '</td><td>' + (ds === null ? '<span class="up">新进</span>' : pctColor(ds, 2)) + '</td>' +
        '<td>' + fmt(h.v, 0) + '</td></tr>';
    });
    // 退出前十大
    ps.forEach(function (p) {
      if (!hs.some(function (h) { return h.code === p.code; })) {
        s += '<tr style="opacity:.65"><td>—</td><td style="text-align:left">' + esc(p.name) + ' <span class="num mut">' + p.code + '</span></td>' +
          '<td><span class="mkt CN">退出</span></td><td>' + fmt(p.r, 2) + '</td><td><span class="down">' + fmt(-p.r, 2) + '</span></td>' +
          '<td>' + fmt(p.s, 2) + '</td><td><span class="down">' + fmt(-p.s, 2) + '</span></td><td>—</td></tr>';
      }
    });
    s += '</tbody></table></td></tr>';
    return s;
  }

  /* ---------- 股票总表 ---------- */
  var stkFilter = 'all', stkSort = { k: 'v', d: -1 }, stkQuery = '', stkGics = '';
  function renderStocks() {
    var rows = stockRows(L).filter(function (r) {
      if (stkFilter === 'hk' && !r.hk) return false;
      if (stkFilter === 'cn' && r.hk) return false;
      if (stkGics && r.gics !== stkGics) return false;
      if (stkQuery && (r.name + r.code).toLowerCase().indexOf(stkQuery.toLowerCase()) < 0) return false;
      return true;
    });
    rows.sort(function (a, b) {
      var x = a[stkSort.k], y = b[stkSort.k];
      if (typeof x === 'string') return x.localeCompare(y) * stkSort.d;
      return (x - y) * stkSort.d;
    });
    $('stkCount').textContent = '共 ' + rows.length + ' 只';
    function th(k, t) { return '<th class="s ' + (stkSort.k === k ? (stkSort.d === 1 ? 'asc' : 'desc') : '') + '" data-k="' + k + '">' + t + '</th>'; }
    var h = '<thead><tr>' + th('code', '代码') + th('name', '股票') + th('gics', 'GICS') + th('price', '季末价') +
      th('v', '重仓市值/亿') + th('share', '占重仓%') + th('s', '持股/万股') + th('n', '基金数') +
      th('dv', '市值Δ/亿') + th('ds', '持股Δ/万股') + th('dn', '基金数Δ') + '</tr></thead><tbody>';
    rows.slice(0, 600).forEach(function (r) {
      var cur = LIVE[r.code];
      h += '<tr><td class="num">' + r.code + '</td><td style="text-align:left"><a href="#" data-look="' + r.code + '">' + esc(r.name) + '</a>' +
        (r.hk ? ' <span class="mkt HK">港股</span>' : '') + '</td><td>' + esc(r.gics) + '</td>' +
        '<td>' + (cur ? '<span class="' + cls(parseFloat(cur.pct)) + '">' + fmt(cur.px, 2) + '</span>' : (r.price ? fmt(r.price, 2) : '—')) + '</td>' +
        '<td>' + fmt(yi(r.v), 2) + '</td><td>' + fmt(r.share, 2) + '</td><td>' + fmt(r.s, 1) + '</td><td>' + r.n + '</td>' +
        '<td>' + pctColor(yi(r.dv), 2) + '</td><td>' + pctColor(r.ds, 1) + '</td><td>' + (r.dn === 0 ? '—' : pctColor(r.dn, 0)) + '</td></tr>';
    });
    if (rows.length > 600) h += '<tr><td colspan="11" class="mut" style="text-align:center">仅显示前 600 行，可用检索或筛选缩小范围</td></tr>';
    h += '</tbody>';
    $('stockTable').innerHTML = h;
    Array.prototype.forEach.call($('stockTable').querySelectorAll('th.s'), function (e) {
      e.addEventListener('click', function () {
        var k = e.getAttribute('data-k');
        if (stkSort.k === k) stkSort.d *= -1; else { stkSort.k = k; stkSort.d = k === 'code' || k === 'name' || k === 'gics' ? 1 : -1; }
        renderStocks();
      });
    });
    Array.prototype.forEach.call($('stockTable').querySelectorAll('[data-look]'), function (e) {
      e.addEventListener('click', function (ev) { ev.preventDefault(); doLookup(e.getAttribute('data-look')); $('lookup').scrollIntoView({ behavior: 'smooth' }); });
    });
  }

  /* ---------- 个股检索 ---------- */
  function findStock(q) {
    q = String(q || '').trim().toLowerCase(); if (!q) return null;
    if (AGG.stocks[q]) return q;
    var hits = Object.keys(AGG.stocks).filter(function (c) {
      return c.toLowerCase() === q || AGG.stocks[c].name.toLowerCase().indexOf(q) >= 0;
    });
    return hits.length ? hits.sort(function (a, b) { return qv(b, L).v - qv(a, L).v; })[0] : null;
  }
  function renderHot() {
    var top = stockRows(L).sort(function (a, b) { return b.v - a.v; }).slice(0, 6);
    $('lookupHot').innerHTML = '<span class="mut" style="font-size:11.5px;align-self:center">热门：</span>' + top.map(function (r) {
      return '<span class="chip" data-hot="' + r.code + '">' + esc(r.name) + '</span>';
    }).join('');
    Array.prototype.forEach.call($('lookupHot').querySelectorAll('[data-hot]'), function (e) {
      e.addEventListener('click', function () { $('lookupInput').value = e.getAttribute('data-hot'); doLookup(e.getAttribute('data-hot')); });
    });
  }
  function doLookup(q) {
    var code = findStock(q);
    if (!code) { $('lookupResult').innerHTML = '<div class="empty">未找到「' + esc(q) + '」，请输入重仓股代码或名称</div>'; return; }
    var s = AGG.stocks[code], cur = qv(code, L), prev = qv(code, P);
    var sm = D.stocks[code] || {};
    var pxseries = QS.map(function (qq) { return sm.p && sm.p[qq] ? sm.p[qq] : null; });
    var sshares = QS.map(function (qq) { return qv(code, qq).s; });
    var live = LIVE[code];
    var h = '<div class="lookup-head"><h3>' + esc(s.name) + ' <span class="num mut">' + code + '</span></h3>' +
      '<span class="mkt ' + (s.hk ? 'HK' : 'CN') + '">' + (s.hk ? '港股' : 'A股') + '</span>' +
      '<span class="tag a">' + esc(s.gics) + '</span>' +
      '<span class="mut" style="font-size:12px">季末价 <b class="num">' + (pxseries[pxseries.length - 1] ? fmt(pxseries[pxseries.length - 1], 2) : '—') + '</b>' +
      (live ? ' · 实时 <b class="' + cls(parseFloat(live.pct)) + '">' + fmt(live.px, 2) + ' (' + sgn(parseFloat(live.pct), 2) + '%)</b>' : '') + '</span></div>';
    var kp = [
      { k: '合计持股', v: fmt(cur.s, 1), u: '万股', s: (prev.n ? sgn(cur.s - prev.s, 1) + ' 万股' : '新进/无对比'), c: cls(cur.s - prev.s) },
      { k: '合计重仓市值', v: fmt(yi(cur.v), 2), u: '亿元', s: sgn(yi(cur.v - prev.v), 2) + ' 亿元', c: cls(cur.v - prev.v) },
      { k: '持仓基金数', v: cur.n, u: '只', s: (cur.n - prev.n === 0 ? '持平' : sgn(cur.n - prev.n, 0) + ' 只'), c: cls(cur.n - prev.n) },
      { k: '占样本重仓', v: fmt(AGG.totals[L] ? cur.v / AGG.totals[L] * 100 : 0, 2), u: '%', s: '全样本口径', c: '' }
    ];
    h += '<div class="kpis" style="margin:0 0 14px">' + kp.map(function (x) {
      return '<div class="kpi"><div class="k">' + x.k + '</div><div class="v ' + x.c + '">' + x.v +
        '<span style="font-size:11px;color:var(--ink3);font-weight:600;margin-left:3px">' + x.u + '</span></div><div class="s">' + x.s + '</div></div>';
    }).join('') + '</div>';
    h += '<div id="lkChart" class="chart" style="height:280px"></div>';
    h += '<p class="ptitle" style="margin:16px 0 6px">' + L + ' 持仓基金明细（按持股数排序）</p>';
    h += '<div class="tw"><table class="subtab"><thead><tr><th>基金</th><th>类型</th><th>持股万股</th><th>Δ万股</th><th>占净值%</th><th>Δpp</th><th>市值万元</th><th>Δ市值</th></tr></thead><tbody>';
    var rows = cur.rows.slice().sort(function (a, b) { return b.s - a.s; });
    rows.forEach(function (r) {
      var f = D.funds.filter(function (x) { return x.code === r.f; })[0] || {};
      var pr = (qv(code, P).rows || []).filter(function (x) { return x.f === r.f; })[0];
      var ds = pr ? r.s - pr.s : null, dr = pr ? r.r - pr.r : null;
      h += '<tr><td style="text-align:left"><b>' + esc(r.fn) + '</b> <span class="num mut">' + r.f + '</span></td>' +
        '<td><span class="tag ' + (r.tag === 'hk' ? 'hk' : 'a') + '">' + (r.tag === 'hk' ? '港股高配' : 'A股TOP') + '</span></td>' +
        '<td>' + fmt(r.s, 2) + '</td><td>' + (ds === null ? '<span class="up">新进</span>' : pctColor(ds, 2)) + '</td>' +
        '<td>' + fmt(r.r, 2) + '</td><td>' + (dr === null ? '<span class="up">新进</span>' : pctColor(dr, 2)) + '</td>' +
        '<td>' + fmt(r.v, 0) + '</td><td>' + (pr ? pctColor(r.v - pr.v, 0) : '—') + '</td></tr>';
    });
    var exited = qv(code, P).rows.filter(function (x) {
      return !cur.rows.some(function (r) { return r.f === x.f; });
    });
    exited.forEach(function (x) {
      h += '<tr style="opacity:.6"><td style="text-align:left">' + esc(x.fn) + '</td><td><span class="tag a">退出</span></td>' +
        '<td>' + fmt(x.s, 2) + '</td><td><span class="down">' + fmt(-x.s, 2) + '</span></td><td>' + fmt(x.r, 2) + '</td>' +
        '<td><span class="down">' + fmt(-x.r, 2) + '</span></td><td>' + fmt(x.v, 0) + '</td><td><span class="down">' + fmt(-x.v, 0) + '</span></td></tr>';
    });
    h += '</tbody></table></div>';
    $('lookupResult').innerHTML = h;
    var c = mk('lkChart', {
      tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
      legend: { data: ['合计持股(万股)', '季末股价'], top: 0, textStyle: { color: C.ink2, fontSize: 11 } },
      grid: { left: 62, right: 62, top: 34, bottom: 30 },
      xAxis: Object.assign({ type: 'category', data: QS, boundaryGap: false }, AX),
      yAxis: [
        Object.assign({ type: 'value', name: '万股' }, AX),
        Object.assign({ type: 'value', name: '股价', scale: true, splitLine: { show: false } }, AX)
      ],
      series: [
        { name: '合计持股(万股)', type: 'bar', data: sshares.map(function (v, i) {
          return { value: +v.toFixed(2), itemStyle: { color: i === QS.length - 1 ? C.up : 'rgba(43,95,138,.55)' } };
        }), barMaxWidth: 26 },
        { name: '季末股价', type: 'line', yAxisIndex: 1, data: pxseries, connectNulls: true, smooth: true,
          showSymbol: true, symbolSize: 5, lineStyle: { color: C.gold, width: 2 }, itemStyle: { color: C.gold } }
      ]
    });
  }

  /* ---------- 港股列表 ---------- */
  var openHk = {};
  function renderHk() {
    var rows = stockRows(L).filter(function (r) { return r.hk; }).sort(function (a, b) { return b.v - a.v; });
    var h = '<thead><tr><th style="width:26px"></th><th>港股</th><th>GICS</th><th>重仓市值/亿</th><th>Δ市值/亿</th><th>持股/万股</th><th>Δ万股</th><th>基金数</th><th>Δ基金</th><th>季末价</th></tr></thead><tbody>';
    if (!rows.length) h += '<tr><td colspan="10" class="empty">无港股持仓</td></tr>';
    rows.forEach(function (r) {
      h += '<tr><td><span class="foldbtn" data-hk="' + r.code + '">' + (openHk[r.code] ? '▾' : '▸') + '</span></td>' +
        '<td style="text-align:left"><b>' + esc(r.name) + '</b> <span class="num mut">' + r.code + '</span></td>' +
        '<td>' + esc(r.gics) + '</td><td>' + fmt(yi(r.v), 2) + '</td><td>' + pctColor(yi(r.dv), 2) + '</td>' +
        '<td>' + fmt(r.s, 1) + '</td><td>' + pctColor(r.ds, 1) + '</td><td>' + r.n + '</td>' +
        '<td>' + (r.dn === 0 ? '—' : pctColor(r.dn, 0)) + '</td>' +
        '<td>' + (r.price ? fmt(r.price, 2) : '—') + '</td></tr>';
      if (openHk[r.code]) h += hkDetail(r.code);
    });
    h += '</tbody>';
    $('hkTable').innerHTML = h;
    Array.prototype.forEach.call($('hkTable').querySelectorAll('[data-hk]'), function (e) {
      e.addEventListener('click', function () { var c = e.getAttribute('data-hk'); openHk[c] = !openHk[c]; renderHk(); });
    });
  }
  function hkDetail(code) {
    var cur = qv(code, L), prev = qv(code, P);
    var rows = cur.rows.slice().sort(function (a, b) { return b.v - a.v; });
    var s = '<tr class="frow"><td colspan="10" style="padding:10px 16px;background:#fbfcfd">' +
      '<p class="ptitle" style="margin:2px 0 8px">各基金对 <b>' + esc(AGG.stocks[code].name) + '</b> 的操作 · ' + L + '</p>' +
      '<table class="subtab"><thead><tr><th>基金</th><th>持股万股</th><th>Δ万股</th><th>占净值%</th><th>Δpp</th><th>市值万元</th><th>操作</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      var pr = prev.rows.filter(function (x) { return x.f === r.f; })[0];
      var ds = pr ? r.s - pr.s : null, dr = pr ? r.r - pr.r : null;
      var op = !pr ? '<span class="up">新进</span>' : (ds > 0 ? '<span class="up">加仓</span>' : (ds < 0 ? '<span class="down">减仓</span>' : '持平'));
      s += '<tr><td style="text-align:left"><b>' + esc(r.fn) + '</b> <span class="num mut">' + r.f + '</span></td>' +
        '<td>' + fmt(r.s, 2) + '</td><td>' + (ds === null ? '—' : pctColor(ds, 2)) + '</td>' +
        '<td>' + fmt(r.r, 2) + '</td><td>' + (dr === null ? '—' : pctColor(dr, 2)) + '</td>' +
        '<td>' + fmt(r.v, 0) + '</td><td>' + op + '</td></tr>';
    });
    prev.rows.filter(function (x) { return !cur.rows.some(function (r) { return r.f === x.f; }); }).forEach(function (x) {
      s += '<tr style="opacity:.6"><td style="text-align:left">' + esc(x.fn) + '</td><td>' + fmt(x.s, 2) + '</td>' +
        '<td><span class="down">' + fmt(-x.s, 2) + '</span></td><td>' + fmt(x.r, 2) + '</td>' +
        '<td><span class="down">' + fmt(-x.r, 2) + '</span></td><td>' + fmt(x.v, 0) + '</td><td><span class="down">退出</span></td></tr>';
    });
    s += '</tbody></table></td></tr>';
    return s;
  }

  /* ---------- 实时行情更新（腾讯 JSONP） ---------- */
  function jsonpQuotes(codes, done) {
    var todo = codes.slice(0, 900); if (!todo.length) { done(); return; }
    var old = $('__q'); if (old && old.parentNode) old.parentNode.removeChild(old);
    var sc = document.createElement('script'); sc.id = '__q'; sc.charset = 'gbk';
    var q = todo.map(function (c) {
      if (D.stocks[c] && D.stocks[c].hk) return 'hk' + c;
      return (c.charAt(0) === '6' ? 'sh' : 'sz') + c;
    }).join(',');
    sc.src = 'https://qt.gtimg.cn/q=' + q + '&t=' + Date.now();
    sc.onload = function () {
      todo.forEach(function (c) {
        var sym = (D.stocks[c] && D.stocks[c].hk ? 'hk' + c : (c.charAt(0) === '6' ? 'sh' : 'sz') + c);
        var raw = window['v_' + sym]; if (!raw) return;
        var f = raw.split('~');
        if (f.length < 30) return;
        var px = parseFloat(f[3]), prev = parseFloat(f[4]);
        if (!isNaN(px)) {
          var pct = (!isNaN(prev) && prev) ? (px - prev) / prev * 100 : 0;
          LIVE[c] = { px: px, pct: pct, t: f[30] || '' };
        }
      });
      setTimeout(function () { if (sc.parentNode) sc.parentNode.removeChild(sc); done(); }, 30);
    };
    sc.onerror = function () { if (sc.parentNode) sc.parentNode.removeChild(sc); done(); };
    document.body.appendChild(sc);
  }
  function updateAll() {
    var codes = Object.keys(AGG.stocks);
    var btn = $('hdUpd'); btn.classList.add('busy'); btn.disabled = true;
    btn.querySelector('.t').textContent = '更新中';
    var i = 0, batch = 300;
    function next() {
      if (i >= codes.length) {
        btn.classList.remove('busy'); btn.disabled = false; btn.querySelector('.t').textContent = '更新';
        var d = new Date();
        var st = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') +
                 ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        var _b = document.querySelector('header .upd-stamp b'); if (_b) _b.textContent = st;
        toast('行情已刷新：' + Object.keys(LIVE).length + ' / ' + codes.length + ' 只 · 季报持仓为静态快照，季度数据请重新生成');
        renderStocks();
        if ($('lookupResult').querySelector('#lkChart')) { var q = $('lookupInput').value; if (q) doLookup(q); }
        return;
      }
      jsonpQuotes(codes.slice(i, i + batch), function () { i += batch; next(); });
    }
    next();
  }
  var toastTimer;
  function toast(msg) {
    var t = $('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 4200);
  }

  /* ---------- 事件绑定 ---------- */
  function bind() {
    $('fundSearch').addEventListener('input', function () { fundQuery = this.value.trim(); renderFunds(); });
    Array.prototype.forEach.call($('fundChips').children, function (e) {
      e.addEventListener('click', function () {
        Array.prototype.forEach.call($('fundChips').children, function (x) { x.classList.remove('on'); });
        e.classList.add('on'); fundFilter = e.getAttribute('data-f'); renderFunds();
      });
    });
    $('stockSearch').addEventListener('input', function () { stkQuery = this.value.trim(); renderStocks(); });
    Array.prototype.forEach.call($('stkChips').children, function (e) {
      e.addEventListener('click', function () {
        Array.prototype.forEach.call($('stkChips').children, function (x) { x.classList.remove('on'); });
        e.classList.add('on'); stkFilter = e.getAttribute('data-m'); renderStocks();
      });
    });
    $('stkGics').innerHTML = '<option value="">全部 GICS 行业</option>' + Object.keys(AGG.gics).sort().map(function (g) { return '<option value="' + esc(g) + '">' + esc(g) + '</option>'; }).join('');
    $('stkGics').addEventListener('change', function () { stkGics = this.value; renderStocks(); });
    Array.prototype.forEach.call($('gicsMode').children, function (e) {
      e.addEventListener('click', function () {
        Array.prototype.forEach.call($('gicsMode').children, function (x) { x.classList.remove('on'); });
        e.classList.add('on'); gicsMode = e.getAttribute('data-m'); renderGics();
      });
    });
    $('lookupInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') doLookup(this.value); });
    $('hdUpd').addEventListener('click', updateAll);
    // 导航高亮
    Array.prototype.forEach.call(document.querySelectorAll('nav a'), function (a) {
      a.addEventListener('click', function () {
        Array.prototype.forEach.call(document.querySelectorAll('nav a'), function (x) { x.classList.remove('on'); });
        a.classList.add('on');
      });
    });
    window.addEventListener('resize', resizeCharts);
  }

  /* ---------- 启动 ---------- */
  compute();
  renderKpis();
  renderIndChart();
  renderGics();
  renderFunds();
  renderStocks();
  renderHot();
  renderHk();
  bind();
})();
