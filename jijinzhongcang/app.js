(function () {
  'use strict';
  var D = window.JJ_DATA;
  if (!D) { document.body.innerHTML = '<div style="padding:40px">数据文件 data.js 加载失败</div>'; return; }
  var QS = D.meta.quarters || [], L = D.meta.latest, P = D.meta.prev;
  var LIVE = {}, chartMap = {}, AGG = { stocks: {}, gics: {}, totals: {} };
  var $ = function (id) { return document.getElementById(id); };
  var C = { up: '#c8322b', down: '#1f8a5f', ink: '#101418', ink2: '#3d4750', ink3: '#6b7580', line: '#e3e6ea', gold: '#a9812f', blue: '#2b5f8a', purple: '#5b4a8a', teal: '#2f7d7a' };
  var PALETTE = [C.up, C.blue, C.gold, C.teal, C.purple, C.ink2, '#b5651d', '#7a8b99'];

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
  function mk(id, opt) {
    var el = $(id); if (!el) return null;
    if (chartMap[id]) { try { chartMap[id].dispose(); } catch (e) {} }
    var c = echarts.init(el, null, { renderer: 'canvas' }); c.setOption(opt); chartMap[id] = c; return c;
  }
  function resizeCharts() { Object.keys(chartMap).forEach(function (id) { try { chartMap[id].resize(); } catch (e) {} }); }
  var AX = { axisLine: { lineStyle: { color: C.line } }, axisTick: { show: false },
             axisLabel: { color: C.ink3, fontSize: 10 }, splitLine: { lineStyle: { color: '#f0f2f5' } } };

  /* ---------- 汇总 ---------- */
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

  /* ---------- 折叠长表 ---------- */
  var FOLD = {}, RENDER = {};
  function paintTable(tblId, moreId, head, items, key) {
    var el = $(tblId); if (!el) return;
    var lim = FOLD[key] ? items.length : 30;
    var vis = [];
    for (var i = 0; i < items.length; i++) if (i < lim || items[i].always) vis.push(items[i].html);
    el.innerHTML = head + '<tbody>' + (vis.length ? vis.join('') : '<tr><td colspan="20" class="empty">无数据</td></tr>') + '</tbody>';
    var mb = $(moreId); if (!mb) return;
    if (items.length > 30) {
      mb.innerHTML = '<span class="foldbtn" data-fold="' + key + '">' +
        (FOLD[key] ? '收起，仅显示前 30 行 ▴' : '展开全部 ' + items.length + ' 行 ▾') + '</span>';
      mb.querySelector('[data-fold]').addEventListener('click', function () {
        FOLD[key] = !FOLD[key]; if (RENDER[key]) RENDER[key]();
      });
    } else mb.innerHTML = '';
  }

  /* ---------- 个股展开：变动绝对值最大的前 20 只基金 ---------- */
  var OPSTATE = {}, OP_LIMIT = 20;
  var PIE_COLORS = ['#c8322b','#2b5f8a','#a9812f','#2f7d7a','#5b4a8a','#3d4750','#b5651d','#7a8b99',
                    '#8a4b6b','#4f7a4f','#8a7d3d','#3f6f8f'];
  function fundOpsRows(code) {
    var cur = qv(code, L), prev = qv(code, P), rows = [];
    cur.rows.forEach(function (r) {
      var pr = prev.rows.filter(function (x) { return x.f === r.f; })[0];
      // 建仓（上季未持有）也给出完整 Δ：Δ万股=当前持股、Δpp=当前占净值、Δ市值=当前市值
      rows.push({ f: r.f, fn: r.fn, tag: r.tag, s: r.s,
        ds: pr ? r.s - pr.s : r.s, r: r.r, dr: pr ? r.r - pr.r : r.r,
        v: r.v, dv: pr ? r.v - pr.v : r.v, entered: !pr, exited: false });
    });
    prev.rows.forEach(function (x) {
      if (!cur.rows.some(function (r) { return r.f === x.f; })) {
        // 退出（本季已清仓）：Δ 为负的上季值
        rows.push({ f: x.f, fn: x.fn, tag: x.tag, s: x.s, ds: -x.s,
          r: x.r, dr: -x.r, v: x.v, dv: -x.v, entered: false, exited: true });
      }
    });
    // 统一按「Δ万股绝对值」排序（建仓/退出按持股变动全额参与排序）
    rows.sort(function (a, b) { return Math.abs(b.ds || 0) - Math.abs(a.ds || 0); });
    return rows;
  }
  function opTableHtml(code, key, withType) {
    OPSTATE[key] = OPSTATE[key] || { open: false };
    var st = OPSTATE[key], rows = fundOpsRows(code);
    var lim = st.open ? rows.length : OP_LIMIT;
    var ncols = withType ? 8 : 7;
    var h = '<table class="subtab"><thead><tr><th>基金</th>' + (withType ? '<th>类型</th>' : '') +
      '<th>持股万股</th><th>Δ万股</th><th>占净值%</th><th>Δpp</th><th>市值万元</th><th>操作</th></tr></thead><tbody>';
    rows.slice(0, lim).forEach(function (r) {
      var op = r.exited ? '<span class="down">退出</span>' :
        (r.entered ? '<span class="up">建仓</span>' :
          (r.ds > 0 ? '<span class="up">加仓</span>' : (r.ds < 0 ? '<span class="down">减仓</span>' : '持平')));
      h += '<tr' + (r.exited ? ' style="opacity:.62"' : '') + '><td style="text-align:left"><b>' + esc(r.fn) + '</b> <span class="num mut">' + r.f + '</span></td>' +
        (withType ? '<td><span class="tag ' + (r.tag === 'hk' ? 'hk' : 'a') + '">' + (r.tag === 'hk' ? '港股高配' : 'A股TOP') + '</span></td>' : '') +
        '<td>' + fmt(r.s, 2) + '</td><td>' + pctColor(r.ds, 2) + '</td>' +
        '<td>' + fmt(r.r, 2) + '</td><td>' + pctColor(r.dr, 2) + '</td>' +
        '<td>' + fmt(r.v, 0) + '</td><td>' + op + '</td></tr>';
    });
    if (rows.length > OP_LIMIT) {
      h += '<tr><td colspan="' + ncols + '" style="text-align:center;padding:8px">' +
        '<span class="foldbtn" data-opfold="' + key + '">' +
        (st.open ? '收起，仅显示变动最大的前 20 只基金 ▴' :
          '展开全部 ' + rows.length + ' 只基金（按Δ万股绝对值排序） ▾') + '</span></td></tr>';
    }
    return h + '</tbody></table>';
  }
  function refreshOp(key) {
    if (key.indexOf('topadd_') === 0 || key.indexOf('toptrim_') === 0) renderTopTables();
    else if (key.indexOf('hk_') === 0) renderHk();
    else if (key.indexOf('lk_') === 0 && $('lookupInput') && $('lookupInput').value) doLookup($('lookupInput').value);
  }

  /* ---------- 星标 ---------- */
  var SKEY = 'hkdesk.jj.star.v1';
  function stars() { try { return JSON.parse(localStorage.getItem(SKEY) || '{}') || {}; } catch (e) { return {}; } }
  function setStars(s) { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) {} }
  function toggleStar(code) { var s = stars(); if (s[code]) delete s[code]; else s[code] = 1; setStars(s); renderFunds(); if (typeof renderSkill === 'function') renderSkill(); }
  /* 把「调仓最准 TOP 20」的基金自动加入星标：仅在榜单成员变化时播种一次，之后尊重用户手动取消 */
  var SEEDKEY = 'hkdesk.jj.star.seed.v1';
  function seedSkillStars() {
    var list = (D.meta && D.meta.skill) || [];
    if (!list.length) return;
    var ver = list.map(function (r) { return r.code; }).join(',');
    var done = ''; try { done = localStorage.getItem(SEEDKEY) || ''; } catch (e) {}
    if (done === ver) return;
    var s = stars();
    list.forEach(function (r) { s[r.code] = 1; });
    setStars(s);
    try { localStorage.setItem(SEEDKEY, ver); } catch (e) {}
  }

  /* ================= 总览页 ================= */
  function renderKpis() {
    if (!$('kpis')) return;
    var tv = AGG.totals[L] || 0, pv = AGG.totals[P] || 0, ch = tv - pv;
    var hkV = 0;
    Object.keys(AGG.stocks).forEach(function (c) { if (AGG.stocks[c].hk) hkV += qv(c, L).v; });
    var items = [
      { k: '样本基金', v: D.meta.n_funds, s: (function () {
          var u = D.meta.universe || {};
          return 'A股规模TOP' + (u.a_top || '') + ' ' + (u.n_a || '') + ' 只 · 港股≥' + (u.hk_min || 20) + '% ' + (u.n_hk || '') + ' 只';
        })(), c: '' },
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
    var gs = Object.keys(AGG.gics).map(function (g) {
      return { g: g, dv: ((AGG.gics[g].q[L] || {}).v || 0) - ((AGG.gics[g].q[P] || {}).v || 0) };
    }).sort(function (a, b) { return b.dv - a.dv; });
    var up = gs.filter(function (x) { return x.dv > 0; }).slice(0, 3);
    var dn = gs.slice().sort(function (a, b) { return a.dv - b.dv; }).filter(function (x) { return x.dv < 0; }).slice(0, 3);
    var sr = stockRows(L).sort(function (a, b) { return b.dv - a.dv; });
    var sup = sr.filter(function (x) { return x.dv > 0; }).slice(0, 5);
    var sdn = sr.filter(function (x) { return x.dv < 0; }).sort(function (a, b) { return a.dv - b.dv; }).slice(0, 5);
    function list(xs, key, unit) { return xs.map(function (x) { return '<b>' + esc(x[key]) + '</b> ' + pctColor(yi(x.dv), 1) + unit; }).join('、'); }
    function perfList(xs) {
      return xs.slice(0, 5).map(function (x) {
        return '<b>' + esc(x.name) + '</b>（占市值 ' + fmt(x.ratio, 2) + '%；上季 ' +
          (x.qret === null ? '—' : pctColor(x.qret, 1)) + '，至今 ' + (x.tret === null ? '—' : pctColor(x.tret, 1)) + '）';
      }).join('、');
    }
    var ac = D.meta.accum || { add: [], trim: [] };
    $('narrative').innerHTML =
      '<p><b>' + L + ' 季度，样本基金前十大重仓市值合计 ' + fmt(yi(tv), 0) + ' 亿元，较 ' + P + ' ' +
      (ch >= 0 ? '增加' : '减少') + ' <span class="' + cls(ch) + '">' + fmt(Math.abs(yi(ch)), 0) + ' 亿元（' + (pv ? sgn(ch / pv * 100, 1) : '—') + '%）</span>。</b></p>' +
      '<ul><li>行业层面，加仓最多的是 ' + list(up, 'g', ' 亿') + '；减仓最多的是 ' + list(dn, 'g', ' 亿') + '。</li>' +
      '<li>个股层面，增持居前为 ' + list(sup, 'name', ' 亿') + '；减持居前为 ' + list(sdn, 'name', ' 亿') + '。</li>' +
      '<li>港股重仓合计 <b>' + fmt(yi(hkV), 0) + ' 亿元</b>，占全部重仓 ' + fmt(tv ? hkV / tv * 100 : 0, 1) + '%。</li>' +
      (ac.add.length ? '<li><b>加仓相对市值比例</b>最高：' + perfList(ac.add) + '。<b>减仓相对市值比例</b>最高：' + perfList(ac.trim) + '。可见上季度集中加仓的医药、港股多在上季上涨，但「至今」多数回吐；而减仓居前的光模块、半导体多在上季下跌，减仓事后看较为正确。</li>' : '') +
      '</ul>';
  }

  /* GICS 一级行业 · 本季度变动归因：市值变动 = 增持效应(净交易) + 价格效应(股价涨跌)
     方法：个股 价格效应 = 上季重仓市值 × (P_L/P_P − 1)；增持效应 = 市值变动 − 价格效应。
     新建仓(P=0)价格效应记 0、清仓(L=0)以 −上季市值×收益率计入价格效应后残差归增持。
     缺失任季价格的标的不计入（无法归因），在副标题标注覆盖率。 */
  var attrMode = 'abs';
  function renderIndChart() {
    if (!$('indChart')) return;
    var AT = {}, noPx = 0, noPxV = 0, coveredV = 0;
    Object.keys(AGG.stocks).forEach(function (c) {
      var s = AGG.stocks[c];
      var v1 = (s.q[L] || {}).v || 0, v0 = (s.q[P] || {}).v || 0, dv = v1 - v0;
      if (!v0 && !v1) return;
      var sm = D.stocks[c] || {};
      var p1 = (sm.p || {})[L], p0 = (sm.p || {})[P];
      if (!(p1 > 0 && p0 > 0)) { noPx++; noPxV += Math.abs(dv); return; }
      var pE = v0 * (p1 / p0 - 1);
      var sE = dv - pE;
      var g = s.gics || '其他';
      var o = AT[g] || (AT[g] = { g: g, dv: 0, pE: 0, sE: 0, n: 0 });
      o.dv += dv; o.pE += pE; o.sE += sE; o.n++; coveredV += Math.abs(dv);
    });
    var rows = Object.keys(AT).map(function (k) { return AT[k]; })
      .sort(function (a, b) { return Math.abs(b.dv) - Math.abs(a.dv); });
    // 副标题标注归因覆盖
    var psub = $('indChart').parentNode.querySelector('.psub');
    if (psub) psub.innerHTML = '市值变动拆为 <b>增持效应</b>（基金净买入 / 净卖出）与 <b>价格效应</b>（股价涨跌），悬停查看行业明细 · 已归因 ' + (coveredV / (coveredV + noPxV) * 100 || 0).toFixed(0) + '% 市值';
    var ch = chartMap.indChart || echarts.init($('indChart'), null, { renderer: 'canvas' });
    chartMap.indChart = ch;
    function draw() {
      var S = rows.map(function (r) { return +yi(r.sE).toFixed(2); });
      var PE = rows.map(function (r) { return +yi(r.pE).toFixed(2); });
      if (attrMode === 'pct') {
        S = rows.map(function (r) { return r.dv ? +(r.sE / Math.abs(r.dv) * 100).toFixed(1) : 0; });
        PE = rows.map(function (r) { return r.dv ? +(r.pE / Math.abs(r.dv) * 100).toFixed(1) : 0; });
      }
      ch.setOption({
        animation: false,
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, textStyle: { fontSize: 11 }, formatter: function (ps) {
          var r = rows[ps[0].dataIndex];
          var lines = [r.g + '（' + r.n + ' 只重仓股）', '市值变动 <b>' + sgn(yi(r.dv), 1) + ' 亿元</b>'];
          ps.forEach(function (p) { lines.push(p.seriesName + ' <b>' + sgn(p.value, 1) + (attrMode === 'pct' ? '%' : ' 亿元') + '</b>'); });
          return lines.join('<br/>');
        } },
        legend: { top: 0, textStyle: { color: C.ink2, fontSize: 11 } },
        grid: { left: 8, right: 24, top: 30, bottom: 22, containLabel: true },
        xAxis: Object.assign({ type: 'value' }, AX),
        yAxis: Object.assign({ type: 'category', data: rows.map(function (r) { return r.g; }) }, AX,
          { axisLabel: { color: C.ink2, fontSize: 11, width: 120, overflow: 'truncate' }, splitLine: { show: false } }),
        series: [
          { name: '增持效应', type: 'bar', stack: 'a', data: S, barMaxWidth: 22, itemStyle: { color: C.blue } },
          { name: '价格效应', type: 'bar', stack: 'a', data: PE, barMaxWidth: 22, itemStyle: { color: C.gold } }
        ]
      }, true);
    }
    draw();
    var seg = $('attrMode');
    if (seg && !seg._bound) {
      seg._bound = 1;
      seg.addEventListener('click', function (e) {
        var t = e.target.closest('.chip'); if (!t) return;
        attrMode = t.dataset.m;
        this.querySelectorAll('.chip').forEach(function (x) { x.classList.toggle('on', x === t); });
        draw();
      });
    }
  }

  /* GICS 一级行业 · 本季度变动归因（13F 风格横向条形图） */
  function renderGicsAttr() {
    if (!$('gicsAttr')) return;
    document.querySelectorAll('.attr-q').forEach(function (e) { e.textContent = L; });
    document.querySelectorAll('.attr-p').forEach(function (e) { e.textContent = P; });
    var rows = Object.keys(AGG.gics).map(function (g) {
      var cur = (AGG.gics[g].q[L] || {}).v || 0;
      var prev = (AGG.gics[g].q[P] || {}).v || 0;
      return { g: g, cur: cur, prev: prev, chg: cur - prev };
    }).sort(function (a, b) { return a.chg - b.chg; });
    var maxAbs = Math.max.apply(null, rows.map(function (r) { return Math.abs(yi(r.chg)); }).concat([1]));
    mk('gicsAttr', {
      animation: false,
      grid: { left: 92, right: 62, top: 10, bottom: 26 },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, textStyle: { fontSize: 11 }, formatter: function (p) {
        var o = rows[p[0].dataIndex];
        var pct = o.prev ? (o.chg / o.prev * 100) : null;
        return o.g + '<br/>本季 <b>' + fmt(yi(o.cur), 2) + ' 亿元</b><br/>上季 ' + fmt(yi(o.prev), 2) +
          ' 亿元<br/>变动 <b class="' + cls(o.chg) + '">' + sgn(yi(o.chg), 2) + ' 亿元</b>' +
          (pct === null ? '' : '（' + sgn(pct, 1) + '%）');
      } },
      xAxis: Object.assign({ type: 'value', name: '亿元', nameTextStyle: { color: C.ink3, fontSize: 10 },
        axisLabel: { color: C.ink3, fontSize: 10, formatter: function (v) { return fmt(v, 0); } },
        min: function (v) { return Math.floor(Math.min(v.min, -maxAbs * 1.05) / 500) * 500; },
        max: function (v) { return Math.ceil(Math.max(v.max, maxAbs * 1.25) / 500) * 500; } }, AX),
      yAxis: Object.assign({ type: 'category', data: rows.map(function (r) { return r.g; }) }, AX,
        { axisLabel: { color: C.ink2, fontSize: 11 }, splitLine: { show: false } }),
      series: [{ type: 'bar', barWidth: '58%', data: rows.map(function (r) {
        var col = r.chg > 0 ? C.up : C.down;
        return { value: +yi(r.chg).toFixed(2), itemStyle: { color: col,
          borderRadius: r.chg > 0 ? [0, 3, 3, 0] : [3, 0, 0, 3] },
          label: { color: col } };
      }), label: { show: true, position: 'right', fontSize: 10, formatter: function (p) { return sgn(p.value, 1); } } }]
    });
  }

  var trendTop = 6;
  function gicsList() {
    return Object.keys(AGG.gics).sort(function (a, b) {
      return ((AGG.gics[b].q[L] || {}).v || 0) - ((AGG.gics[a].q[L] || {}).v || 0);
    });
  }
  function renderGicsTrend() {
    if (!$('gicsTrend')) return;
    var gs = gicsList(), pick = trendTop ? gs.slice(0, trendTop) : gs;
    var series = pick.map(function (g, i) {
      return { name: g, type: 'line', smooth: true, symbol: 'circle', symbolSize: 5,
        lineStyle: { width: 2, color: PALETTE[i % PALETTE.length] }, itemStyle: { color: PALETTE[i % PALETTE.length] },
        data: QS.map(function (q) { return +gshare(g, q).toFixed(2); }) };
    });
    mk('gicsTrend', {
      tooltip: { trigger: 'axis', valueFormatter: function (v) { return fmt(v, 2) + '%'; } },
      legend: { data: pick, top: 0, type: 'scroll', textStyle: { color: C.ink2, fontSize: 11 } },
      grid: { left: 48, right: 22, top: 42, bottom: 30 },
      xAxis: Object.assign({ type: 'category', boundaryGap: false, data: QS }, AX),
      yAxis: Object.assign({ type: 'value', name: '占重仓 %', axisLabel: { formatter: '{value}%', color: C.ink3, fontSize: 10 } }, AX),
      series: series
    });
  }

  /* 行业持仓占比饼图 */
  function renderGicsPie() {
    if (!$('gicsPie')) return;
    var gs = gicsList();
    var data = gs.map(function (g) { return { name: g, value: +yi((AGG.gics[g].q[L] || {}).v || 0).toFixed(2) }; });
    var psub = document.querySelector('#overview .grid2 .panel:nth-child(2) .psub');
    if (psub) psub.innerHTML = '按 <span class="num">' + L + '</span> 重仓市值计算，悬停查看亿元与占比';
    mk('gicsPie', {
      color: PIE_COLORS,
      tooltip: { trigger: 'item', formatter: function (p) { return p.name + '<br/>重仓市值 <b>' + fmt(p.value, 2) + ' 亿元</b>（' + fmt(p.percent, 1) + '%）'; } },
      legend: { type: 'scroll', orient: 'vertical', right: 4, top: 'middle', textStyle: { color: C.ink2, fontSize: 10.5 }, itemWidth: 10, itemHeight: 8 },
      series: [{ type: 'pie', radius: ['40%', '68%'], center: ['36%', '52%'], avoidLabelOverlap: true,
        itemStyle: { borderColor: '#fff', borderWidth: 2 },
        label: { show: true, formatter: '{b}\n{d}%', fontSize: 10, color: C.ink2, lineHeight: 14 },
        labelLine: { length: 8, length2: 6 },
        data: data }]
    });
  }

  /* 加仓/减仓 TOP 30 双表（13F 风格）：每行可展开变动前 20 基金 */
  var topAddOpen = {}, topTrimOpen = {};
  function renderTop30(id, rows, openMap) {
    var el = $(id); if (!el) return;
    var h = '<thead><tr><th>#</th><th>股票</th><th>代码</th><th>行业</th><th>持仓市值(亿元)</th><th>变动(亿元)</th><th>基金数</th></tr></thead><tbody>';
    rows.forEach(function (r, i) {
      h += '<tr><td class="num">' + (i + 1) + '</td>' +
        '<td class="nm" style="text-align:left"><span class="foldbtn" data-top="' + (openMap === topAddOpen ? 'add_' : 'trim_') + r.code + '">' + (openMap[r.code] ? '▾ ' : '▸ ') + '</span><b>' + esc(r.name) + '</b>' + (r.hk ? ' <span class="mkt HK">港股</span>' : '') + '</td>' +
        '<td class="tk">' + r.code + '</td><td>' + esc(r.gics) + '</td>' +
        '<td>' + fmt(yi(r.v), 2) + '</td><td class="' + cls(r.dv) + '">' + sgn(yi(r.dv), 2) + '</td><td>' + r.n + '</td></tr>';
      if (openMap[r.code]) {
        h += '<tr class="frow"><td colspan="7" style="padding:10px 14px;background:#fbfcfd">' +
          '<p class="ptitle" style="margin:2px 0 8px">各基金对 <b>' + esc(r.name) + '</b> 的操作 · ' + L + '（按Δ万股绝对值排序，默认前 20 只）</p>' +
          '<div class="tw">' + opTableHtml(r.code, (openMap === topAddOpen ? 'topadd_' : 'toptrim_') + r.code, true) + '</div></td></tr>';
      }
    });
    el.innerHTML = h + '</tbody>';
    Array.prototype.forEach.call(el.querySelectorAll('[data-top]'), function (e) {
      e.addEventListener('click', function () {
        var v = e.getAttribute('data-top'), code = v.slice(v.indexOf('_') + 1);
        openMap[code] = !openMap[code]; renderTop30(id, rows, openMap);
      });
    });
  }
  function renderTopTables() {
    if (!$('addTable')) return;
    var sr = stockRows(L);
    var adds = sr.filter(function (r) { return r.dv > 0; }).sort(function (a, b) { return b.dv - a.dv; }).slice(0, 30);
    var trims = sr.filter(function (r) { return r.dv < 0; }).sort(function (a, b) { return a.dv - b.dv; }).slice(0, 30);
    renderTop30('addTable', adds, topAddOpen);
    renderTop30('trimTable', trims, topTrimOpen);
  }

  /* 加仓/减仓相对市值 TOP20 */
  function renderAccum() {
    var ac = D.meta.accum;
    if (!ac || !$('accAddTable')) return;
    document.querySelectorAll('.acc-q').forEach(function (e) { e.textContent = L; });
    document.querySelectorAll('.acc-p').forEach(function (e) { e.textContent = P; });
    function fill(id, rows) {
      var el = $(id); if (!el) return;
      el.querySelector('tbody').innerHTML = rows.map(function (r, i) {
        return '<tr><td class="num">' + (i + 1) + '</td>' +
          '<td class="nm" style="text-align:left"><b>' + esc(r.name) + '</b>' + (r.hk ? ' <span class="mkt HK">港股</span>' : '') + '</td>' +
          '<td class="tk">' + r.code + '</td><td>' + esc(r.gics) + '</td>' +
          '<td>' + fmt(r.v, 2) + '</td><td>' + fmt(r.ratio, 2) + '</td>' +
          '<td class="' + cls(r.qret) + '">' + (r.qret === null ? '—' : sgn(r.qret, 1)) + '</td>' +
          '<td class="' + cls(r.tret) + '">' + (r.tret === null ? '—' : sgn(r.tret, 1)) + '</td></tr>';
      }).join('');
    }
    fill('accAddTable', ac.add || []);
    fill('accTrimTable', ac.trim || []);
    // 减仓列改为红色/绿色按 A 股习惯（减仓金额本身用中性，表现的涨跌用红涨绿跌）
    var th = document.querySelector('#accTrimTable thead th:nth-child(5)');
    if (th) th.textContent = '减仓(亿元)';
  }

  /* 基金调仓命中榜 TOP20 */
  var openSkill = {};
  function renderSkill() {
    if (!$('skillResult')) return;
    var list = (D.meta.skill || []).slice();
    var note = D.meta.skill_note || {};
    if (!list.length) { $('skillResult').innerHTML = '<div class="empty">暂无数据</div>'; return; }
    var st = stars();
    var h = '<div class="tw"><table class="tbl"><thead><tr><th>#</th><th style="width:34px">星标</th><th>基金</th><th>类型</th><th>规模(亿元)</th><th>综合得分</th><th>持仓收益<span class="mut" style="font-weight:400">／分位</span></th><th>调仓收益<span class="mut" style="font-weight:400">／分位</span></th><th>合计收益</th><th>最新至今</th><th>命中率</th><th>有效季度</th></tr></thead><tbody>';
    list.forEach(function (r, i) {
      var hV = (r.hold != null ? r.hold : r.holdRet), tV = (r.trade != null ? r.trade : r.tradeRet);
      h += '<tr><td class="num">' + (i + 1) + '</td>' +
        '<td><span class="star ' + (st[r.code] ? 'on' : '') + '" data-skillstar="' + r.code + '" title="点击切换星标">' + (st[r.code] ? '★' : '☆') + '</span></td>' +
        '<td class="nm" style="text-align:left"><span class="foldbtn" data-skill="' + r.code + '">' + (openSkill[r.code] ? '▾ ' : '▸ ') + '</span><b>' + esc(r.name) + '</b> <span class="num mut">' + r.code + '</span></td>' +
        '<td><span class="tag ' + (r.tag === 'hk' ? 'hk' : 'a') + '">' + esc(r.type) + '</span></td>' +
        '<td>' + (r.scale ? fmt(r.scale, 1) : '—') + '</td>' +
        '<td><b>' + (r.score != null ? fmt(r.score, 1) : '—') + '</b></td>' +
        '<td class="' + cls(hV) + '">' + sgn(hV, 1) + '% <span class="mut">/' + (r.hold_pct != null ? fmt(r.hold_pct, 0) : '—') + '</span></td>' +
        '<td class="' + cls(tV) + '">' + sgn(tV, 1) + '% <span class="mut">/' + (r.trade_pct != null ? fmt(r.trade_pct, 0) : '—') + '</span></td>' +
        '<td class="' + cls(r.ret) + '"><b>' + sgn(r.ret, 1) + '%</b></td>' +
        '<td class="' + cls(r.now_ret) + '">' + sgn(r.now_ret, 1) + '%</td>' +
        '<td>' + fmt(r.hit, 0) + '%</td><td>' + r.nq + '</td></tr>';
      if (openSkill[r.code]) {
        var f = D.funds.filter(function (x) { return x.code === r.code; })[0];
        if (f) h += skillDetail(f, r);
      }
    });
    h += '</tbody></table></div>';
    h += '<p class="mut" style="font-size:10.5px;margin:10px 0 0">口径：' + esc(note.method || '') +
      '；参与评价基金 ' + (note.total_funds || 0) + ' 只（有效季度 ≥ ' + (note.min_q || 6) + '）。<b>综合得分</b>＝持仓收益分位与调仓收益分位的等权平均（0–100，越高越好）；分位为在全部参评基金中的百分位排名。<b>合计收益</b>＝持仓＋调仓的加权复利（含 Beta，仅供参考）。「最新至今」按季末价→现价，已计入。本榜仅衡量季报披露的前十大重仓，不等同主动交易能力，不构成投资建议。</p>';
    $('skillResult').innerHTML = h;
    Array.prototype.forEach.call($('skillResult').querySelectorAll('[data-skill]'), function (e) {
      e.addEventListener('click', function () { var c = e.getAttribute('data-skill'); openSkill[c] = !openSkill[c]; renderSkill(); });
    });
    Array.prototype.forEach.call($('skillResult').querySelectorAll('[data-skillstar]'), function (e) {
      e.addEventListener('click', function (ev) { ev.stopPropagation(); toggleStar(e.getAttribute('data-skillstar')); });
    });
  }
  function skillDetail(f, r) {
    var hs = (f.quarters[L] || { h: [] }).h.slice().sort(function (a, b) { return b.r - a.r; });
    var ps = (f.quarters[P] || { h: [] }).h;
    var s = '<tr class="frow"><td colspan="12" style="padding:10px 16px;background:#fbfcfd">';
    var hV = (r.hold != null ? r.hold : r.holdRet), tV = (r.trade != null ? r.trade : r.tradeRet);
    s += '<p class="ptitle" style="margin:2px 0 6px"><b>' + esc(f.name) + '</b> · 最新操作（' + L + '）· 综合得分 <b>' + (r.score != null ? fmt(r.score, 1) : '—') + '</b> · 持仓 <span class="' + cls(hV) + '">' + sgn(hV, 1) + '%</span> · 调仓 <span class="' + cls(tV) + '">' + sgn(tV, 1) + '%</span> · 最新至今 <span class="' + cls(r.now_ret) + '">' + sgn(r.now_ret, 1) + '%</span></p>';
    // 逐季分解：持仓(选股) / 调仓(择时) / 合计，体现时间衰减权重与"至今"验证点
    var pq = r.perq || [];
    if (pq.length) {
      s += '<p class="psub" style="margin:2px 0 4px">逐季分解（验证季度 · w · 持仓／调仓／合计，合计＝持仓＋调仓）</p>';
      s += '<div style="display:flex;flex-wrap:wrap;gap:5px;margin:0 0 8px">';
      pq.forEach(function (p) {
        var pr = (p.r != null ? p.r : p.c);
        s += '<span style="display:inline-block;border:1px solid var(--line2);border-radius:6px;padding:3px 7px;font-size:10.5px;white-space:nowrap;background:' + (p.now ? '#fff7ed' : '#fff') + '">' +
          '<span class="mut">' + esc(p.q) + '</span> <span class="mut">w' + fmt(p.w, 1) + '</span> ' +
          '<span class="' + cls(p.h) + '">持' + sgn(p.h, 1) + '</span> / ' +
          '<span class="' + cls(p.t) + '">调' + sgn(p.t, 1) + '</span> / ' +
          '<b class="' + cls(pr) + '">' + sgn(pr, 1) + '%</b></span>';
      });
      s += '</div>';
    }
    s += '<table class="subtab"><thead><tr><th>#</th><th>股票</th><th>市场</th><th>占净值%</th><th>Δpp</th><th>持股万股</th><th>Δ万股</th><th>市值万元</th></tr></thead><tbody>';
    if (!hs.length) s += '<tr><td colspan="8" style="text-align:center;color:var(--ink3)">无持仓明细</td></tr>';
    hs.forEach(function (x, i) {
      var sm = D.stocks[x.code] || {};
      var old = ps.filter(function (y) { return y.code === x.code; })[0];
      var dr = old ? x.r - old.r : null, ds = old ? x.s - old.s : null;
      s += '<tr><td>' + (i + 1) + '</td><td style="text-align:left"><b>' + esc(x.name) + '</b> <span class="num mut">' + x.code + '</span></td>' +
        '<td><span class="mkt ' + (sm.hk ? 'HK' : 'CN') + '">' + (sm.hk ? '港股' : 'A股') + '</span></td>' +
        '<td>' + fmt(x.r, 2) + '</td><td>' + (dr === null ? '<span class="up">新进</span>' : pctColor(dr, 2)) + '</td>' +
        '<td>' + fmt(x.s, 2) + '</td><td>' + (ds === null ? '<span class="up">新进</span>' : pctColor(ds, 2)) + '</td><td>' + fmt(x.v, 0) + '</td></tr>';
    });
    ps.forEach(function (p) {
      if (!hs.some(function (x) { return x.code === p.code; })) {
        s += '<tr style="opacity:.65"><td>—</td><td style="text-align:left">' + esc(p.name) + ' <span class="num mut">' + p.code + '</span></td>' +
          '<td><span class="mkt CN">退出</span></td><td>' + fmt(p.r, 2) + '</td><td><span class="down">' + fmt(-p.r, 2) + '</span></td>' +
          '<td>' + fmt(p.s, 2) + '</td><td><span class="down">' + fmt(-p.s, 2) + '</span></td><td>—</td></tr>';
      }
    });
    return s + '</tbody></table></td></tr>';
  }

  function findStock(q) {
    var raw = String(q || '').trim(); if (!raw) return null;
    var lc = raw.toLowerCase();
    if (AGG.stocks[raw]) return raw;
    if (AGG.stocks[lc]) return lc;
    // 归一化：去掉 sh/sz/hk 前缀与 .HK/.SH/.SZ 后缀、空格与分隔符
    var t = lc.replace(/^(sh|sz|hk|us)[\.:]?/, '').replace(/\.(sh|sz|hk|ss)$/, '').replace(/[^0-9a-z\.]/g, '');
    if (AGG.stocks[t]) return t;
    // 纯数字代码：支持省略前导零（港股 5 位、A 股 6 位），如 2513 → 02513、9903 → 09903
    if (/^\d+$/.test(t)) {
      var cands = [], p5 = ('00000' + t).slice(-5), p6 = ('000000' + t).slice(-6);
      if (p5 !== t && AGG.stocks[p5]) cands.push(p5);
      if (p6 !== t && AGG.stocks[p6]) cands.push(p6);
      if (cands.length) return cands.sort(function (a, b) { return qv(b, L).v - qv(a, L).v; })[0];
    }
    // 代码包含 / 名称模糊匹配
    var hits = Object.keys(AGG.stocks).filter(function (c) {
      var nm = AGG.stocks[c].name.toLowerCase();
      return c.toLowerCase() === t || nm.indexOf(lc) >= 0 || (t && c.indexOf(t) === 0 && /^\d+$/.test(t));
    });
    return hits.length ? hits.sort(function (a, b) { return qv(b, L).v - qv(a, L).v; })[0] : null;
  }
  function renderHot() {
    if (!$('lookupHot')) return;
    var top = stockRows(L).sort(function (a, b) { return b.v - a.v; }).slice(0, 6);
    $('lookupHot').innerHTML = '<span class="mut" style="font-size:11.5px;align-self:center">热门：</span>' + top.map(function (r) {
      return '<span class="chip" data-hot="' + r.code + '">' + esc(r.name) + '</span>';
    }).join('');
    Array.prototype.forEach.call($('lookupHot').querySelectorAll('[data-hot]'), function (e) {
      e.addEventListener('click', function () { $('lookupInput').value = e.getAttribute('data-hot'); doLookup(e.getAttribute('data-hot')); });
    });
  }
  function doLookup(q) {
    if (!$('lookupResult')) return;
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
    h += '<p class="ptitle" style="margin:2px 0 8px">' + L + ' 持仓基金明细（按Δ万股绝对值排序，默认前 20 只）</p>';
    h += '<div class="tw">' + opTableHtml(code, 'lk_' + code, true) + '</div>';
    $('lookupResult').innerHTML = h;
    mk('lkChart', {
      tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
      legend: { data: ['合计持股(万股)', '季末股价'], top: 0, textStyle: { color: C.ink2, fontSize: 11 } },
      grid: { left: 62, right: 62, top: 34, bottom: 30 },
      xAxis: Object.assign({ type: 'category', data: QS, boundaryGap: false }, AX),
      yAxis: [Object.assign({ type: 'value', name: '万股' }, AX), Object.assign({ type: 'value', name: '股价', scale: true, splitLine: { show: false } }, AX)],
      series: [
        { name: '合计持股(万股)', type: 'bar', data: sshares.map(function (v, i) { return { value: +v.toFixed(2), itemStyle: { color: i === QS.length - 1 ? C.up : 'rgba(43,95,138,.55)' } }; }), barMaxWidth: 26 },
        { name: '季末股价', type: 'line', yAxisIndex: 1, data: pxseries, connectNulls: true, smooth: true, showSymbol: true, symbolSize: 5, lineStyle: { color: C.gold, width: 2 }, itemStyle: { color: C.gold } }
      ]
    });
  }

  /* ================= 列表页 ================= */
  var fundFilter = 'all', fundSort = { k: 'updated', d: -1 }, fundQuery = '', openFunds = {};
  var stkFilter = 'all', stkSort = { k: 'v', d: -1 }, stkQuery = '', stkGics = '';
  var hkSort = { k: 'v', d: -1 };
  RENDER.fund = function () { renderFunds(); };
  RENDER.stk = function () { renderStocks(); };
  RENDER.hk = function () { renderHk(); };

  function headTh(k, t, n, sort, tip) {
    return '<th class="s ' + (sort.k === k ? (sort.d === 1 ? 'asc' : 'desc') : '') + '" data-k="' + k + '"' + (tip ? ' title="' + tip + '"' : '') + '>' + t + (n ? '<br><span style="font-weight:400">' + n + '</span>' : '') + '</th>';
  }
  function bindSort(tblId, handler) {
    var el = $(tblId); if (!el) return;
    Array.prototype.forEach.call(el.querySelectorAll('th.s'), function (e) {
      e.addEventListener('click', function () { handler(e.getAttribute('data-k')); });
    });
  }
  function pubCell(f) {
    if (!f.pub) return '—';
    var star = (f.pubtitle || '').indexOf('上市交易公告书') >= 0 ? '<sup style="color:var(--ink3)">*</sup>' : '';
    return esc(f.pub) + star;
  }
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
        case 'pub': x = a.pub || ''; y = b.pub || ''; break;
        default: x = a.updated; y = b.updated;
      }
      if (typeof x === 'string') return x.localeCompare(y) * fundSort.d;
      return (x - y) * fundSort.d;
    });
    list.sort(function (a, b) { return (st[b.code] ? 1 : 0) - (st[a.code] ? 1 : 0); });
    return list;
  }
  function renderFunds() {
    if (!$('fundTable')) return;
    var list = fundRows(), st = stars();
    if ($('fundCount')) $('fundCount').textContent = '共 ' + list.length + ' 只 · 星标 ' + Object.keys(st).length + ' 只';
    var head = '<thead><tr><th style="width:36px">★</th>' + headTh('name', '基金名称', '', fundSort) +
      headTh('scale', '当前规模', '亿元', fundSort) + headTh('hk', '港股%', '', fundSort) +
      headTh('updated', '报告期', '', fundSort) + headTh('pub', '更新时间', '季报公布日', fundSort, '基金最近一期定期报告（季报/中报/年报）的公布日期；带 * 为次新基金尚无季报，取《上市交易公告书》披露日') +
      headTh('mv', '重仓市值', '亿元', fundSort) + headTh('pos', '前10仓位', '%', fundSort) + '</tr></thead>';
    var items = list.map(function (f) {
      var hs = (f.quarters[L] || { h: [] }).h, ps = (f.quarters[P] || { h: [] }).h;
      var pos = hs.reduce(function (s, x) { return s + x.r; }, 0), ppos = ps.reduce(function (s, x) { return s + x.r; }, 0);
      var mv = hs.reduce(function (s, x) { return s + x.v; }, 0), pmv = ps.reduce(function (s, x) { return s + x.v; }, 0);
      var html = '<tr><td><span class="star ' + (st[f.code] ? 'on' : '') + '" data-star="' + f.code + '">' + (st[f.code] ? '★' : '☆') + '</span></td>' +
        '<td><span class="fn" data-fund="' + f.code + '">' + esc(f.name) + '</span><span class="tag ' + (f.tag === 'hk' ? 'hk' : 'a') + '">' + (f.tag === 'hk' ? '港股高配' : 'A股TOP') + '</span>' +
        '<div class="mut" style="font-size:10.5px">' + f.code + ' · ' + esc(f.type) + '</div></td>' +
        '<td>' + (f.scale ? fmt(f.scale, 1) : '—') + '</td><td>' + (f.hk ? fmt(f.hk, 1) : '—') + '</td>' +
        '<td class="num">' + (f.updated || '—') + '</td>' +
        '<td class="num" title="' + esc(f.pubtitle || '') + '">' + pubCell(f) + '</td><td>' + fmt(yi(mv), 1) + '</td>' +
        '<td>' + fmt(pos, 1) + (ps.length ? '<br><span class="delta ' + cls(pos - ppos) + '">' + sgn(pos - ppos, 1) + '</span>' : '') + '</td></tr>';
      var out = [{ html: html, always: !!openFunds[f.code] }];
      if (openFunds[f.code]) out.push({ html: fundDetail(f), always: true });
      return out;
    });
    var flat = []; items.forEach(function (x) { x.forEach(function (y) { flat.push(y); }); });
    paintTable('fundTable', 'fundMore', head, flat, 'fund');
    var tbl = $('fundTable');
    Array.prototype.forEach.call(tbl.querySelectorAll('[data-star]'), function (e) {
      e.addEventListener('click', function (ev) { ev.stopPropagation(); toggleStar(e.getAttribute('data-star')); });
    });
    Array.prototype.forEach.call(tbl.querySelectorAll('[data-fund]'), function (e) {
      e.addEventListener('click', function () { var c = e.getAttribute('data-fund'); openFunds[c] = !openFunds[c]; renderFunds(); });
    });
    bindSort('fundTable', function (k) {
      if (fundSort.k === k) fundSort.d *= -1; else { fundSort.k = k; fundSort.d = k === 'name' ? 1 : -1; }
      renderFunds();
    });
    Object.keys(openFunds).forEach(function (c) {
      if (!openFunds[c]) return;
      var f = D.funds.filter(function (x) { return x.code === c; })[0]; if (!f || !$('nav_' + c)) return;
      mk('nav_' + c, {
        grid: { left: 42, right: 12, top: 12, bottom: 22 }, tooltip: { trigger: 'axis' },
        xAxis: Object.assign({ type: 'category', data: f.navs.map(function (r) { return r[0]; }), boundaryGap: false }, AX, { axisLabel: { color: C.ink3, fontSize: 9, interval: Math.max(1, Math.floor(f.navs.length / 4)) } }),
        yAxis: Object.assign({ type: 'value', scale: true }, AX),
        series: [{ type: 'line', data: f.navs.map(function (r) { return r[1]; }), showSymbol: false, smooth: true, lineStyle: { color: C.blue, width: 1.6 }, areaStyle: { color: 'rgba(43,95,138,.07)' } }]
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
      '<div class="nbox"><div class="l">当前规模 / 近 12 季末净值</div><div class="v" style="font-size:13px">' + (f.scale ? fmt(f.scale, 1) + ' 亿 · ' : '') + navs.map(function (q) { return fmt(f.navq[q], 2); }).join(' · ') + '</div></div>' +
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
        '<td>' + fmt(h.s, 2) + '</td><td>' + (ds === null ? '<span class="up">新进</span>' : pctColor(ds, 2)) + '</td><td>' + fmt(h.v, 0) + '</td></tr>';
    });
    ps.forEach(function (p) {
      if (!hs.some(function (h) { return h.code === p.code; })) {
        s += '<tr style="opacity:.65"><td>—</td><td style="text-align:left">' + esc(p.name) + ' <span class="num mut">' + p.code + '</span></td>' +
          '<td><span class="mkt CN">退出</span></td><td>' + fmt(p.r, 2) + '</td><td><span class="down">' + fmt(-p.r, 2) + '</span></td>' +
          '<td>' + fmt(p.s, 2) + '</td><td><span class="down">' + fmt(-p.s, 2) + '</span></td><td>—</td></tr>';
      }
    });
    return s + '</tbody></table></td></tr>';
  }

  function renderStocks() {
    if (!$('stockTable')) return;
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
    if ($('stkCount')) $('stkCount').textContent = '共 ' + rows.length + ' 只';
    var cols = [['code', '代码'], ['name', '股票'], ['gics', 'GICS'], ['price', '季末价'], ['v', '重仓市值/亿'],
                ['share', '占重仓%'], ['s', '持股/万股'], ['n', '基金数'], ['dv', '市值Δ/亿'], ['ds', '持股Δ/万股'], ['dn', '基金数Δ']];
    var head = '<thead><tr>' + cols.map(function (c) { return headTh(c[0], c[1], '', stkSort); }).join('') + '</tr></thead>';
    var items = rows.map(function (r) {
      var cur = LIVE[r.code];
      return { html: '<tr><td class="num">' + r.code + '</td><td style="text-align:left"><a href="#" data-look="' + r.code + '">' + esc(r.name) + '</a>' +
        (r.hk ? ' <span class="mkt HK">港股</span>' : '') + '</td><td>' + esc(r.gics) + '</td>' +
        '<td>' + (cur ? '<span class="' + cls(parseFloat(cur.pct)) + '">' + fmt(cur.px, 2) + '</span>' : (r.price ? fmt(r.price, 2) : '—')) + '</td>' +
        '<td>' + fmt(yi(r.v), 2) + '</td><td>' + fmt(r.share, 2) + '</td><td>' + fmt(r.s, 1) + '</td><td>' + r.n + '</td>' +
        '<td>' + pctColor(yi(r.dv), 2) + '</td><td>' + pctColor(r.ds, 1) + '</td><td>' + (r.dn === 0 ? '—' : pctColor(r.dn, 0)) + '</td></tr>' };
    });
    paintTable('stockTable', 'stkMore', head, items, 'stk');
    bindSort('stockTable', function (k) {
      if (stkSort.k === k) stkSort.d *= -1; else { stkSort.k = k; stkSort.d = (k === 'code' || k === 'name' || k === 'gics') ? 1 : -1; }
      renderStocks();
    });
    Array.prototype.forEach.call($('stockTable').querySelectorAll('[data-look]'), function (e) {
      e.addEventListener('click', function (ev) {
        ev.preventDefault();
        var c = e.getAttribute('data-look');
        if ($('lookupInput')) { location.href = './index.html#lookup'; localStorage.setItem('hkdesk.jj.lookup', c); }
        else doLookup(c);
      });
    });
  }

  var openHk = {};
  function hkRows() {
    return stockRows(L).filter(function (r) { return r.hk; }).sort(function (a, b) {
      var x = a[hkSort.k], y = b[hkSort.k];
      if (typeof x === 'string') return x.localeCompare(y) * hkSort.d;
      return (x - y) * hkSort.d;
    });
  }
  function renderHk() {
    if (!$('hkTable')) return;
    var rows = hkRows();
    var cols = [['', ''], ['name', '港股'], ['gics', 'GICS'], ['v', '重仓市值/亿'], ['dv', 'Δ市值/亿'], ['s', '持股/万股'], ['ds', 'Δ万股'], ['n', '基金数'], ['dn', 'Δ基金'], ['price', '季末价']];
    var head = '<thead><tr>' + cols.map(function (c, i) {
      return i === 0 ? '<th style="width:26px"></th>' : headTh(c[0], c[1], '', hkSort);
    }).join('') + '</tr></thead>';
    var items = rows.map(function (r) {
      var html = '<tr><td><span class="foldbtn" data-hk="' + r.code + '">' + (openHk[r.code] ? '▾' : '▸') + '</span></td>' +
        '<td style="text-align:left"><b>' + esc(r.name) + '</b> <span class="num mut">' + r.code + '</span></td>' +
        '<td>' + esc(r.gics) + '</td><td>' + fmt(yi(r.v), 2) + '</td><td>' + pctColor(yi(r.dv), 2) + '</td>' +
        '<td>' + fmt(r.s, 1) + '</td><td>' + pctColor(r.ds, 1) + '</td><td>' + r.n + '</td>' +
        '<td>' + (r.dn === 0 ? '—' : pctColor(r.dn, 0)) + '</td><td>' + (r.price ? fmt(r.price, 2) : '—') + '</td></tr>';
      var out = [{ html: html, always: !!openHk[r.code] }];
      if (openHk[r.code]) out.push({ html: hkDetail(r.code), always: true });
      return out;
    });
    var flat = []; items.forEach(function (x) { x.forEach(function (y) { flat.push(y); }); });
    paintTable('hkTable', 'hkMore', head, flat, 'hk');
    var tbl = $('hkTable');
    Array.prototype.forEach.call(tbl.querySelectorAll('[data-hk]'), function (e) {
      e.addEventListener('click', function () { var c = e.getAttribute('data-hk'); openHk[c] = !openHk[c]; renderHk(); });
    });
    bindSort('hkTable', function (k) {
      if (hkSort.k === k) hkSort.d *= -1; else { hkSort.k = k; hkSort.d = (k === 'name' || k === 'gics') ? 1 : -1; }
      renderHk();
    });
  }
  function hkDetail(code) {
    return '<tr class="frow"><td colspan="10" style="padding:10px 16px;background:#fbfcfd">' +
      '<p class="ptitle" style="margin:2px 0 8px">各基金对 <b>' + esc(AGG.stocks[code].name) + '</b> 的操作 · ' + L + '（按Δ万股绝对值排序，默认前 20 只）</p>' +
      '<div class="tw">' + opTableHtml(code, 'hk_' + code, false) + '</div></td></tr>';
  }

  /* ---------- 行情更新 ---------- */
  function jsonpQuotes(codes, done) {
    var todo = codes.slice(0, 900); if (!todo.length) { done(); return; }
    var old = $('__q'); if (old && old.parentNode) old.parentNode.removeChild(old);
    var sc = document.createElement('script'); sc.id = '__q'; sc.charset = 'gbk';
    sc.src = 'https://qt.gtimg.cn/q=' + todo.map(function (c) {
      return (D.stocks[c] && D.stocks[c].hk) ? 'hk' + c : (c.charAt(0) === '6' ? 'sh' : 'sz') + c;
    }).join(',') + '&t=' + Date.now();
    sc.onload = function () {
      todo.forEach(function (c) {
        var sym = (D.stocks[c] && D.stocks[c].hk) ? 'hk' + c : (c.charAt(0) === '6' ? 'sh' : 'sz') + c;
        var raw = window['v_' + sym]; if (!raw) return;
        var f = raw.split('~'); if (f.length < 30) return;
        var px = parseFloat(f[3]), prev = parseFloat(f[4]);
        if (!isNaN(px)) LIVE[c] = { px: px, pct: (!isNaN(prev) && prev) ? (px - prev) / prev * 100 : 0, t: f[30] || '' };
      });
      setTimeout(function () { if (sc.parentNode) sc.parentNode.removeChild(sc); done(); }, 30);
    };
    sc.onerror = function () { if (sc.parentNode) sc.parentNode.removeChild(sc); done(); };
    document.body.appendChild(sc);
  }
  function updateAll() {
    var btn = $('hdUpd'); if (!btn) return;
    var codes = Object.keys(AGG.stocks);
    btn.classList.add('busy'); btn.disabled = true; btn.querySelector('.t').textContent = '更新中';
    var i = 0;
    function next() {
      if (i >= codes.length) {
        btn.classList.remove('busy'); btn.disabled = false; btn.querySelector('.t').textContent = '更新';
        var d = new Date();
        var st = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') +
                 ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        var _b = document.querySelector('header .upd-stamp b'); if (_b) _b.textContent = st;
        toast('行情已刷新：' + Object.keys(LIVE).length + ' / ' + codes.length + ' 只 · 季报持仓为静态快照');
        if ($('stockTable')) renderStocks();
        if ($('lookupResult') && $('lookupInput') && $('lookupInput').value) doLookup($('lookupInput').value);
        return;
      }
      jsonpQuotes(codes.slice(i, i + 300), function () { i += 300; next(); });
    }
    next();
  }
  var toastTimer;
  function toast(msg) {
    var t = $('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 4200);
  }

  /* ---------- 事件 ---------- */
  function bind() {
    if ($('fundSearch')) $('fundSearch').addEventListener('input', function () { fundQuery = this.value.trim(); renderFunds(); });
    if ($('fundChips')) Array.prototype.forEach.call($('fundChips').children, function (e) {
      e.addEventListener('click', function () {
        Array.prototype.forEach.call($('fundChips').children, function (x) { x.classList.remove('on'); });
        e.classList.add('on'); fundFilter = e.getAttribute('data-f'); renderFunds();
      });
    });
    if ($('stockSearch')) $('stockSearch').addEventListener('input', function () { stkQuery = this.value.trim(); renderStocks(); });
    if ($('stkChips')) Array.prototype.forEach.call($('stkChips').children, function (e) {
      e.addEventListener('click', function () {
        Array.prototype.forEach.call($('stkChips').children, function (x) { x.classList.remove('on'); });
        e.classList.add('on'); stkFilter = e.getAttribute('data-m'); renderStocks();
      });
    });
    if ($('stkGics')) {
      $('stkGics').innerHTML = '<option value="">全部 GICS 行业</option>' + Object.keys(AGG.gics).sort().map(function (g) { return '<option value="' + esc(g) + '">' + esc(g) + '</option>'; }).join('');
      $('stkGics').addEventListener('change', function () { stkGics = this.value; renderStocks(); });
    }
    if ($('trendTop')) Array.prototype.forEach.call($('trendTop').children, function (e) {
      e.addEventListener('click', function () {
        Array.prototype.forEach.call($('trendTop').children, function (x) { x.classList.remove('on'); });
        e.classList.add('on'); trendTop = parseInt(e.getAttribute('data-n'), 10); renderGicsTrend();
      });
    });
    if ($('lookupInput')) $('lookupInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') doLookup(this.value); });
    if ($('hdUpd')) $('hdUpd').addEventListener('click', updateAll);
    // 个股展开列表的「展开全部 / 收起」委托
    document.addEventListener('click', function (e) {
      var t = e.target;
      while (t && t !== document && (!t.getAttribute || !t.getAttribute('data-opfold'))) t = t.parentNode;
      if (!t || t === document) return;
      var key = t.getAttribute('data-opfold'), st = OPSTATE[key]; if (!st) return;
      st.open = !st.open; refreshOp(key);
    });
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
  seedSkillStars();
  var pick = null;
  try { pick = localStorage.getItem('hkdesk.jj.lookup'); if (pick) localStorage.removeItem('hkdesk.jj.lookup'); } catch (e) {}
  renderKpis();
  renderAccum();
  renderIndChart();
  renderGicsAttr();
  renderGicsPie();
  renderTopTables();
  renderGicsTrend();
  renderSkill();
  renderFunds();
  renderStocks();
  renderHk();
  renderHot();
  if (pick && $('lookupInput')) { $('lookupInput').value = pick; doLookup(pick); }
  bind();
})();
