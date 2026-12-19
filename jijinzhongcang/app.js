/* 基金季报重仓分析台 — A/H 公募 + 二级私募持仓分析（与美股 13F 共享视觉与交互规范） */
(function () {
  'use strict';
  var D = window.JJ_DATA;
  if (!D) {
    document.body.insertAdjacentHTML('afterbegin', '<div style="padding:36px;color:#c8322b">数据文件 data.js 加载失败，请刷新页面。</div>');
    return;
  }

  var QS = D.meta.quarters || [], L = D.meta.latest || QS[QS.length - 1], P = D.meta.prev || QS[QS.length - 2];
  var HKDCNY = (D.meta.fx && D.meta.fx.HKDCNY) || 0.8563;
  var LIVE = {}, chartMap = {}, AGG = { stocks: {}, gics: {}, totals: {} };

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
      blue: '#2b5f8a', gold: '#a9812f', purple: '#5b4a8a', teal: '#2f7d7a',
      panelBg: dark ? '#161b22' : '#ffffff'
    };
  }
  var PAL = ['#c8322b', '#2b5f8a', '#a9812f', '#1f8a5f', '#5b4a8a', '#2f7d7a', '#d4703a', '#6b7580', '#b0497a', '#3a7d9e', '#8a7b3a', '#7a5b3a'];

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(x, d) {
    d = d === undefined ? 2 : d;
    if (x == null || isNaN(x)) return '—';
    return (x >= 0 ? '' : '-') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function sgn(x, d) {
    d = d === undefined ? 2 : d;
    if (x == null || isNaN(x)) return '—';
    return (x > 0 ? '+' : '') + fmt(x, d);
  }
  function cls(x) { return x > 0 ? 'up' : (x < 0 ? 'down' : 'flat'); }
  function yi(v) { return v / 10000; }
  function pctSpan(x, d, suf) {
    if (x == null || isNaN(x)) return '—';
    return '<span class="' + cls(x) + '">' + sgn(x, d === undefined ? 2 : d) + (suf || '') + '</span>';
  }
  function tagBadge(tag) {
    if (tag === 'pm') return '<span class="tag pm">私募证券</span>';
    if (tag === 'hk') return '<span class="tag hk">港股高配</span>';
    return '<span class="tag a">A股公募</span>';
  }
  function mktBadge(hk) {
    return hk ? '<span class="mkt HK">港股</span>' : '<span class="mkt CN">A股</span>';
  }
  /* 官方送转/拆合股复权股数换算：所有历史持股统一折算至最新股本口径 */
  function adjS(code, q, rawS) {
    var sm = D.stocks[code];
    var sf = (sm && sm.sf && sm.sf[q]) ? sm.sf[q] : 1;
    return rawS * sf;
  }
  function mkChart(id, opt) {
    var el = $(id); if (!el) return null;
    if (chartMap[id]) { try { chartMap[id].dispose(); } catch (e) {} }
    var c = echarts.init(el, null, { renderer: 'canvas' });
    c.setOption(opt, true);
    chartMap[id] = c;
    return c;
  }
  function resizeCharts() { Object.keys(chartMap).forEach(function (id) { try { chartMap[id].resize(); } catch (e) {} }); }
  function goLookup(code) {
    if ($('lookupInput')) {
      $('lookupInput').value = code;
      doLookup(code);
      var sec = $('lookup');
      if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      try { localStorage.setItem('hkdesk.jj.lookup', code); } catch (e) {}
      location.href = './index.html#lookup';
    }
  }

  /* ---------- 汇总（已应用拆合股复权因子 adjS） ---------- */
  function compute() {
    QS.forEach(function (q) { AGG.totals[q] = 0; });
    D.funds.forEach(function (f) {
      QS.forEach(function (q) {
        var d = f.quarters[q]; if (!d) return;
        d.h.forEach(function (h) {
          var sm = D.stocks[h.code] || { name: h.code, hk: false, gics: '其他' };
          var st = AGG.stocks[h.code] || (AGG.stocks[h.code] = { code: h.code, name: sm.name, hk: !!sm.hk, gics: sm.gics || '其他', q: {} });
          var sq = st.q[q] || (st.q[q] = { v: 0, s: 0, n: 0, rows: [] });
          var sa = adjS(h.code, q, h.s);
          sq.v += h.v; sq.s += sa; sq.n++;
          sq.rows.push({ f: f.code, fn: f.name, r: h.r, s: sa, v: h.v, tag: f.tag });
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
      var sm = D.stocks[c] || {};
      var px = (sm.p && sm.p[q]) || 0;
      var ds = cur.s - prev.s;
      // 纯交易性市值变动（统一人民币万元口径！港股按 HKDCNY 折算或用隐含人民币季末价）
      var impCny = cur.s > 0 ? cur.v / cur.s : (prev.s > 0 ? prev.v / prev.s : 0);
      var pxCny = impCny > 0 ? impCny : (px > 0 ? (s.hk ? px * HKDCNY : px) : 0);
      return {
        code: c, name: s.name, hk: s.hk, gics: s.gics,
        v: cur.v, s: cur.s, n: cur.n,
        dv: cur.v - prev.v, ds: ds, dn: cur.n - prev.n,
        tradeDv: ds * pxCny,
        share: AGG.totals[q] ? cur.v / AGG.totals[q] * 100 : 0,
        price: px
      };
    });
  }

  /* ---------- 星标 ---------- */
  var SKEY = 'hkdesk.jj.star.v1';
  var SEEDKEY = 'hkdesk.jj.star.seed.v2';
  function stars() { try { return JSON.parse(localStorage.getItem(SKEY) || '{}') || {}; } catch (e) { return {}; } }
  function setStars(s) { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) {} }
  function toggleStar(code) {
    var s = stars();
    if (s[code]) delete s[code]; else s[code] = 1;
    setStars(s);
    renderFunds();
    renderSkill();
    updateCounts();
  }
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
  function updateCounts() {
    var st = stars();
    if ($('cntStar')) $('cntStar').textContent = Object.keys(st).length;
  }

  /* ---------- 个股基金操作展开明细（按复权 Δ万股绝对值排序） ---------- */
  var OPSTATE = {}, OP_LIMIT = 20;
  function fundOpsRows(code) {
    var cur = qv(code, L), prev = qv(code, P), rows = [];
    cur.rows.forEach(function (r) {
      var pr = prev.rows.filter(function (x) { return x.f === r.f; })[0];
      rows.push({
        f: r.f, fn: r.fn, tag: r.tag, s: r.s,
        ds: pr ? r.s - pr.s : r.s, r: r.r, dr: pr ? r.r - pr.r : r.r,
        v: r.v, dv: pr ? r.v - pr.v : r.v, entered: !pr, exited: false
      });
    });
    prev.rows.forEach(function (x) {
      if (!cur.rows.some(function (r) { return r.f === x.f; })) {
        rows.push({
          f: x.f, fn: x.fn, tag: x.tag, s: 0, ds: -x.s,
          r: 0, dr: -x.r, v: 0, dv: -x.v, entered: false, exited: true
        });
      }
    });
    rows.sort(function (a, b) { return Math.abs(b.ds || 0) - Math.abs(a.ds || 0); });
    return rows;
  }
  function opTableHtml(code, key) {
    OPSTATE[key] = OPSTATE[key] || { open: false };
    var st = OPSTATE[key], rows = fundOpsRows(code);
    if (!rows.length) return '<div class="empty" style="padding:12px">暂无基金持仓记录</div>';
    var lim = st.open ? rows.length : OP_LIMIT;
    var h = '<table class="subtab"><thead><tr><th class="l">基金 / 私募</th><th class="l">类型</th><th>复权持股(万股)</th><th>Δ万股</th><th>占组合%</th><th>Δpp</th><th>市值(亿元)</th><th>操作</th></tr></thead><tbody>';
    rows.slice(0, lim).forEach(function (r) {
      var op = r.exited ? '<span class="down">退出</span>' :
        (r.entered ? '<span class="up">新建仓</span>' :
          (r.ds > 0 ? '<span class="up">加仓</span>' : (r.ds < 0 ? '<span class="down">减仓</span>' : '持平')));
      h += '<tr' + (r.exited ? ' style="opacity:.62"' : '') + '>' +
        '<td class="l"><b>' + esc(r.fn) + '</b> <span class="num mut">' + esc(r.f) + '</span></td>' +
        '<td class="l">' + tagBadge(r.tag) + '</td>' +
        '<td>' + fmt(r.s, 1) + '</td><td>' + pctSpan(r.ds, 1) + '</td>' +
        '<td>' + fmt(r.r, 2) + '</td><td>' + pctSpan(r.dr, 2) + '</td>' +
        '<td>' + (r.exited ? '—' : fmt(yi(r.v), 2)) + '</td><td><b>' + op + '</b></td></tr>';
    });
    if (rows.length > OP_LIMIT) {
      h += '<tr><td colspan="8" style="text-align:center;padding:8px"><span class="foldbtn" data-opfold="' + esc(key) + '">' +
        (st.open ? '收起，仅显示变动最大的前 20 家 ▴' : '展开全部 ' + rows.length + ' 家机构（按复权 Δ万股绝对值排序）▾') + '</span></td></tr>';
    }
    return h + '</tbody></table>';
  }
  function refreshOp(key) {
    if (key.indexOf('topadd_') === 0 || key.indexOf('toptrim_') === 0) renderTopTables();
    else if (key.indexOf('hk_') === 0) renderHk();
    else if (key.indexOf('lk_') === 0 && $('lookupInput') && $('lookupInput').value) doLookup($('lookupInput').value);
  }

  /* ---------- KPIs & Meta ---------- */
  function renderKpis() {
    var tv = AGG.totals[L] || 0, pv = AGG.totals[P] || 0, ch = tv - pv;
    var hkV = 0, hkCnt = 0;
    Object.keys(AGG.stocks).forEach(function (c) {
      if (AGG.stocks[c].hk) { var v = qv(c, L).v; if (v > 0) { hkV += v; hkCnt++; } }
    });
    var u = D.meta.universe || {};
    var nA = u.n_a || D.funds.filter(function (f) { return f.tag === 'a'; }).length;
    var nHK = u.n_hk || D.funds.filter(function (f) { return f.tag === 'hk'; }).length;
    var nPM = u.n_pm || D.funds.filter(function (f) { return f.tag === 'pm'; }).length;

    function kpiHTML(list) {
      return list.map(function (x) {
        return '<div class="kpi"><div class="k">' + x.k + '</div><div class="v ' + (x.c || '') + '">' + x.v +
          (x.u ? '<span class="u">' + x.u + '</span>' : '') + '</div><div class="s">' + x.s + '</div></div>';
      }).join('');
    }
    if ($('kpis')) {
      $('kpis').innerHTML = kpiHTML([
        { k: '覆盖机构', v: D.meta.n_funds, u: '家', s: 'A股公募 ' + nA + ' · 港股高配 ' + nHK + ' · 私募 ' + nPM },
        { k: '覆盖重仓股', v: fmt(D.meta.n_stocks, 0), u: '只', s: '含港股 ' + hkCnt + ' 只' },
        { k: '最新重仓市值', v: fmt(yi(tv), 0), u: '亿元', s: L + ' · 上季 ' + fmt(yi(pv), 0) + ' 亿' },
        { k: '季度市值变动', v: sgn(yi(ch), 0), u: '亿元', s: (pv ? sgn(ch / pv * 100, 1) + '% 环比' : '—'), c: cls(ch) },
        { k: '港股重仓占比', v: fmt(tv ? hkV / tv * 100 : 0, 1), u: '%', s: '港股重仓 ' + fmt(yi(hkV), 0) + ' 亿 · HKDCNY ' + HKDCNY }
      ]);
    }
    if ($('listKpis')) {
      $('listKpis').innerHTML = kpiHTML([
        { k: '覆盖机构', v: D.meta.n_funds, u: '家', s: 'A股公募 ' + nA + ' · 港股高配 ' + nHK + ' · 二级私募 ' + nPM },
        { k: '港股重仓标的', v: hkCnt, u: '只', s: '重仓 ' + fmt(yi(hkV), 0) + ' 亿元 · 占全样本 ' + fmt(tv ? hkV / tv * 100 : 0, 1) + '%' },
        { k: '全部重仓股票', v: fmt(D.meta.n_stocks, 0), u: '只', s: L + ' · 跨份额严格去重与送转复权' }
      ]);
    }
    if ($('nFunds')) $('nFunds').textContent = D.meta.n_funds;
    if ($('hdmeta')) $('hdmeta').innerHTML = '报告期 <b class="num">' + L + '</b> · 覆盖 <b class="num">' + D.meta.n_funds + '</b> 家机构';
    var sb = document.querySelector('.upd-stamp b');
    if (sb) sb.textContent = (D.meta.generated_at || '—').slice(0, 16);
    if ($('genAt')) $('genAt').textContent = D.meta.generated_at || '—';
    if ($('dataAt')) $('dataAt').textContent = L + '（季报/流通股东披露）';
    if ($('cntAll')) $('cntAll').textContent = D.funds.length;
    if ($('cntA')) $('cntA').textContent = nA;
    if ($('cntHK')) $('cntHK').textContent = nHK;
    if ($('cntPM')) $('cntPM').textContent = nPM;
    updateCounts();
    document.querySelectorAll('.q-latest,.acc-q').forEach(function (el) { el.textContent = L; });
    document.querySelectorAll('.acc-p').forEach(function (el) { el.textContent = P; });

    if ($('narrative')) {
      var gs = Object.keys(AGG.gics).map(function (g) {
        return { g: g, dv: ((AGG.gics[g].q[L] || {}).v || 0) - ((AGG.gics[g].q[P] || {}).v || 0) };
      }).sort(function (a, b) { return b.dv - a.dv; });
      var up = gs.filter(function (x) { return x.dv > 0; }).slice(0, 3);
      var dn = gs.slice().sort(function (a, b) { return a.dv - b.dv; }).filter(function (x) { return x.dv < 0; }).slice(0, 3);
      var sr = stockRows(L);
      var sup = sr.filter(function (x) { return x.tradeDv > 0; }).sort(function (a, b) { return b.tradeDv - a.tradeDv; }).slice(0, 5);
      var sdn = sr.filter(function (x) { return x.tradeDv < 0; }).sort(function (a, b) { return a.tradeDv - b.tradeDv; }).slice(0, 5);
      var ac = D.meta.accum || { add: [], trim: [] };
      var pmTop = (D.meta.consensus && D.meta.consensus.pmTop) || [];
      $('narrative').innerHTML =
        '<p><b>' + L + ' 季度，全部 ' + D.meta.n_funds + ' 家样本机构（公募 ' + (nA + nHK) + ' 只 + 二级私募 ' + nPM + ' 家）重仓市值合计 ' + fmt(yi(tv), 0) + ' 亿元，较 ' + P + ' ' +
        (ch >= 0 ? '增加' : '减少') + ' <span class="' + cls(ch) + '">' + fmt(Math.abs(yi(ch)), 0) + ' 亿元（' + (pv ? sgn(ch / pv * 100, 1) : '—') + '%）</span>。</b></p><ul>' +
        '<li><b>行业配置：</b>市值增加最多为 ' + up.map(function (x) { return '<b>' + esc(x.g) + '</b> ' + pctSpan(yi(x.dv), 1, ' 亿'); }).join('、') +
        (dn.length ? '；减少集中于 ' + dn.map(function (x) { return '<b>' + esc(x.g) + '</b> ' + pctSpan(yi(x.dv), 1, ' 亿'); }).join('、') : '') + '。</li>' +
        '<li><b>个股交易（剔除价格涨跌与送转）：</b>净加仓居前为 ' + sup.map(function (x) { return '<b>' + esc(x.name) + '</b> ' + pctSpan(yi(x.tradeDv), 1, ' 亿'); }).join('、') +
        '；净减仓居前为 ' + sdn.map(function (x) { return '<b>' + esc(x.name) + '</b> ' + pctSpan(yi(x.tradeDv), 1, ' 亿'); }).join('、') + '。</li>' +
        (ac.add && ac.add.length ? '<li><b>占总股本比例：</b>净加仓比例最高为 ' + ac.add.slice(0, 4).map(function (x) { return '<b>' + esc(x.name) + '</b>（' + fmt(x.ratio, 2) + '%，至今 ' + pctSpan(x.tret, 1, '%') + '）'; }).join('、') +
          (ac.trim && ac.trim.length ? '；净减仓比例最高为 ' + ac.trim.slice(0, 3).map(function (x) { return '<b>' + esc(x.name) + '</b>（' + fmt(x.ratio, 2) + '%）'; }).join('、') : '') + '。</li>' : '') +
        (pmTop.length ? '<li><b>港股与私募亮点：</b>港股重仓合计 <b>' + fmt(yi(hkV), 0) + ' 亿元</b>（占 ' + fmt(tv ? hkV / tv * 100 : 0, 1) + '%）；二级私募共同重仓居前标的为 ' + pmTop.slice(0, 4).map(function (x) { return '<b>' + esc(x.name) + '</b>（' + x.n + ' 家私募/' + fmt(x.v, 1) + '亿）'; }).join('、') + '。</li>' : '') +
        '</ul>';
    }
  }

  /* ---------- 02 Charts ---------- */
  var attrMode = 'abs', trendMode = 'pct', trendTop = 6;
  function gicsList() {
    return Object.keys(AGG.gics).sort(function (a, b) {
      return ((AGG.gics[b].q[L] || {}).v || 0) - ((AGG.gics[a].q[L] || {}).v || 0);
    });
  }
  function renderSectorBarAndPie() {
    var C = getColors(), gs = gicsList();
    if ($('sectorBar')) {
      var arr = gs.map(function (g) {
        var cur = (AGG.gics[g].q[L] || {}).v || 0, prev = (AGG.gics[g].q[P] || {}).v || 0;
        return { g: g, cur: cur, chg: cur - prev };
      }).sort(function (a, b) { return a.chg - b.chg; });
      mkChart('sectorBar', {
        animation: false,
        grid: { left: 8, right: 54, top: 10, bottom: 22, containLabel: true },
        tooltip: {
          trigger: 'axis', axisPointer: { type: 'shadow' }, textStyle: { fontSize: 11.5 },
          formatter: function (ps) {
            var o = arr[ps[0].dataIndex];
            return '<b>' + o.g + '</b><br>本季重仓 ' + fmt(yi(o.cur), 1) + ' 亿元<br>季度变动 <b>' + sgn(yi(o.chg), 1) + ' 亿元</b>';
          }
        },
        xAxis: { type: 'value', axisLabel: { fontSize: 10, color: C.ink3, formatter: function (v) { return fmt(yi(v), 0); } }, splitLine: { lineStyle: { color: C.split } } },
        yAxis: { type: 'category', data: arr.map(function (o) { return o.g; }), axisLabel: { fontSize: 11, color: C.ink2 }, axisLine: { lineStyle: { color: C.line } }, axisTick: { show: false } },
        series: [{
          type: 'bar', barMaxWidth: 20,
          data: arr.map(function (o) {
            var col = o.chg >= 0 ? C.up : C.down;
            return { value: o.chg, itemStyle: { color: col, borderRadius: o.chg >= 0 ? [0, 3, 3, 0] : [3, 0, 0, 3] }, label: { color: col } };
          }),
          label: { show: true, position: 'right', fontSize: 10.5, formatter: function (p) { return sgn(yi(p.value), 1); } }
        }]
      });
    }
    if ($('gicsPie')) {
      var data = gs.map(function (g) { return { name: g, value: +yi((AGG.gics[g].q[L] || {}).v || 0).toFixed(2) }; });
      var pTot = data.reduce(function (s, x) { return s + x.value; }, 0) || 1;
      var pPct = {}; data.forEach(function (x) { pPct[x.name] = (x.value / pTot * 100).toFixed(1); });
      mkChart('gicsPie', {
        animation: false, color: PAL,
        tooltip: { trigger: 'item', textStyle: { fontSize: 11.5 }, formatter: function (p) { return '<b>' + p.name + '</b><br>重仓市值 ' + fmt(p.value, 1) + ' 亿元（' + p.percent + '%）'; } },
        legend: { type: 'scroll', orient: 'vertical', right: 8, top: 'middle', textStyle: { color: C.ink2, fontSize: 11 }, itemWidth: 10, itemHeight: 8, formatter: function (nm) { return nm + '  ' + (pPct[nm] || '0.0') + '%'; } },
        series: [{
          type: 'pie', radius: ['48%', '76%'], center: ['33%', '50%'],
          itemStyle: { borderColor: C.panelBg, borderWidth: 2 },
          label: { show: false, position: 'center' },
          emphasis: { label: { show: true, formatter: '{b}\n{d}%', fontSize: 13, fontWeight: 700, color: C.ink, lineHeight: 18 } },
          labelLine: { show: false },
          data: data
        }]
      });
    }
  }

  function renderIndChart() {
    if (!$('indChart')) return;
    var C = getColors(), AT = {}, noPxV = 0, covV = 0;
    Object.keys(AGG.stocks).forEach(function (c) {
      var s = AGG.stocks[c];
      var v1 = (s.q[L] || {}).v || 0, v0 = (s.q[P] || {}).v || 0, dv = v1 - v0;
      if (!v0 && !v1) return;
      var sm = D.stocks[c] || {};
      var p1 = (sm.p || {})[L], p0 = (sm.p || {})[P];
      if (!(p1 > 0 && p0 > 0)) { noPxV += Math.abs(dv); return; }
      var pE = v0 * (p1 / p0 - 1), sE = dv - pE;
      var g = s.gics || '其他';
      var o = AT[g] || (AT[g] = { g: g, dv: 0, pE: 0, sE: 0, n: 0 });
      o.dv += dv; o.pE += pE; o.sE += sE; o.n++; covV += Math.abs(dv);
    });
    var rows = Object.keys(AT).map(function (k) { return AT[k]; }).sort(function (a, b) { return Math.abs(b.dv) - Math.abs(a.dv); });
    if ($('attrSub')) {
      var covPct = covV + noPxV > 0 ? (covV / (covV + noPxV) * 100).toFixed(0) : '0';
      $('attrSub').innerHTML = '市值变动拆为 <b>增持效应</b>（基金净买入 / 净卖出）与 <b>价格效应</b>（股价涨跌），悬停查看行业明细 · 已归因 <b>' + covPct + '%</b> 变动市值';
    }
    var isPct = attrMode === 'pct';
    var S = rows.map(function (r) { return isPct ? (r.dv ? +(r.sE / Math.abs(r.dv) * 100).toFixed(1) : 0) : +yi(r.sE).toFixed(2); });
    var PE = rows.map(function (r) { return isPct ? (r.dv ? +(r.pE / Math.abs(r.dv) * 100).toFixed(1) : 0) : +yi(r.pE).toFixed(2); });
    mkChart('indChart', {
      animation: false,
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'shadow' }, textStyle: { fontSize: 11.5 },
        formatter: function (ps) {
          var r = rows[ps[0].dataIndex];
          var lines = ['<b>' + r.g + '</b>（' + r.n + ' 只标的）', '市值净变动 <b>' + sgn(yi(r.dv), 1) + ' 亿元</b>'];
          ps.forEach(function (p) { lines.push(p.marker + ' ' + p.seriesName + ' <b>' + sgn(p.value, 1) + (isPct ? '%' : ' 亿元') + '</b>'); });
          return lines.join('<br>');
        }
      },
      legend: { top: 0, textStyle: { color: C.ink2, fontSize: 11 } },
      grid: { left: 8, right: 32, top: 32, bottom: 22, containLabel: true },
      xAxis: { type: 'value', axisLabel: { fontSize: 10, color: C.ink3, formatter: isPct ? '{value}%' : '{value}' }, splitLine: { lineStyle: { color: C.split } } },
      yAxis: { type: 'category', data: rows.map(function (r) { return r.g; }), axisLabel: { color: C.ink2, fontSize: 11 }, axisLine: { lineStyle: { color: C.line } }, axisTick: { show: false } },
      series: [
        { name: '增持效应', type: 'bar', stack: 'a', data: S, barMaxWidth: 22, itemStyle: { color: C.blue } },
        { name: '价格效应', type: 'bar', stack: 'a', data: PE, barMaxWidth: 22, itemStyle: { color: C.gold } }
      ]
    });
  }

  function renderGicsTrend() {
    if (!$('gicsTrend')) return;
    var C = getColors(), gs = gicsList(), pick = trendTop ? gs.slice(0, trendTop) : gs;
    var isPct = trendMode === 'pct';
    var series = pick.map(function (g, i) {
      var col = PAL[i % PAL.length];
      return {
        name: g, type: 'line', smooth: true, symbol: 'circle', symbolSize: 5, showSymbol: false,
        lineStyle: { width: 2, color: col }, itemStyle: { color: col }, emphasis: { focus: 'series' },
        data: QS.map(function (q) { return isPct ? +gshare(g, q).toFixed(2) : +yi((AGG.gics[g] && AGG.gics[g].q[q] && AGG.gics[g].q[q].v) || 0).toFixed(1); })
      };
    });
    mkChart('gicsTrend', {
      animation: false, color: PAL,
      tooltip: {
        trigger: 'axis', textStyle: { fontSize: 11.5 },
        formatter: function (ps) {
          var out = '<b>' + ps[0].axisValue + '</b><br>';
          ps.slice().sort(function (a, b) { return b.value - a.value; }).forEach(function (p) {
            out += p.marker + ' ' + p.seriesName + ' <b>' + fmt(p.value, isPct ? 2 : 1) + (isPct ? '%' : ' 亿元') + '</b><br>';
          });
          return out;
        }
      },
      legend: { data: pick, top: 0, type: 'scroll', itemWidth: 12, itemHeight: 8, textStyle: { color: C.ink2, fontSize: 11 } },
      grid: { left: 56, right: 20, top: 38, bottom: 28 },
      xAxis: { type: 'category', boundaryGap: false, data: QS, axisLabel: { fontSize: 10.5, color: C.ink3 }, axisLine: { lineStyle: { color: C.line } }, axisTick: { show: false } },
      yAxis: { type: 'value', name: isPct ? '占重仓 %' : '重仓市值 亿元', nameTextStyle: { fontSize: 10, color: C.ink3 }, axisLabel: { fontSize: 10, color: C.ink3 }, splitLine: { lineStyle: { color: C.split } } },
      series: series
    });
  }

  /* ---------- 03 Fund Skill TOP 20 ---------- */
  var openSkill = {};
  function skillDetail(f, r) {
    var hs = (f.quarters[L] || { h: [] }).h.slice().sort(function (a, b) { return b.r - a.r; });
    var ps = (f.quarters[P] || { h: [] }).h;
    var hV = r.hold != null ? r.hold : r.holdRet, tV = r.trade != null ? r.trade : r.tradeRet;
    var s = '<tr class="frow"><td colspan="12"><p class="ptitle" style="margin:0 0 6px"><b>' + esc(f.name) + '</b> · 综合得分 <b>' + fmt(r.score, 1) + '</b> · 持仓 ' + pctSpan(hV, 1, '%') + ' · 调仓 ' + pctSpan(tV, 1, '%') + ' · 季末至今 ' + pctSpan(r.now_ret, 1, '%') + '</p>';
    var pq = r.perq || [];
    if (pq.length) {
      s += '<p class="psub" style="margin:0 0 4px">逐季分解（验证季度 · 衰减权重 w · 持仓 h / 调仓 t / 综合 c）</p><div class="perq-pills">';
      pq.forEach(function (p) {
        var pr = p.c != null ? p.c : p.r;
        s += '<span class="perq-pill' + (p.now ? ' now' : '') + '"><span class="mut">' + esc(p.q) + '</span> <span class="mut">w' + fmt(p.w, 2) + '</span> ' +
          '<span class="' + cls(p.h) + '">持' + sgn(p.h, 1) + '</span> / <span class="' + cls(p.t) + '">调' + sgn(p.t, 1) + '</span> / <b class="' + cls(pr) + '">' + sgn(pr, 1) + '%</b></span>';
      });
      s += '</div>';
    }
    s += '<table class="subtab"><thead><tr><th class="c">#</th><th class="l">股票</th><th class="l">市场</th><th>占净值%</th><th>Δpp</th><th>复权持股(万股)</th><th>Δ万股</th><th>市值(亿元)</th></tr></thead><tbody>';
    if (!hs.length) s += '<tr><td colspan="8" style="text-align:center;color:var(--ink3)">无持仓明细</td></tr>';
    hs.forEach(function (x, i) {
      var sm = D.stocks[x.code] || {};
      var old = ps.filter(function (y) { return y.code === x.code; })[0];
      var sa = adjS(x.code, L, x.s), sp = old ? adjS(x.code, P, old.s) : null;
      var dr = old ? x.r - old.r : null, ds = sp !== null ? sa - sp : null;
      s += '<tr><td class="c">' + (i + 1) + '</td><td class="l"><a href="javascript:void(0)" class="stk-link" data-go="' + esc(x.code) + '">' + esc(x.name) + '</a> <span class="num mut">' + esc(x.code) + '</span></td>' +
        '<td class="l">' + mktBadge(sm.hk) + '</td><td>' + fmt(x.r, 2) + '</td><td>' + (dr === null ? '<span class="up">新进</span>' : pctSpan(dr, 2)) + '</td>' +
        '<td>' + fmt(sa, 1) + '</td><td>' + (ds === null ? '<span class="up">新进</span>' : pctSpan(ds, 1)) + '</td><td>' + fmt(yi(x.v), 2) + '</td></tr>';
    });
    ps.forEach(function (p) {
      if (!hs.some(function (x) { return x.code === p.code; })) {
        var sp = adjS(p.code, P, p.s);
        s += '<tr style="opacity:.62"><td class="c">—</td><td class="l"><a href="javascript:void(0)" class="stk-link" data-go="' + esc(p.code) + '">' + esc(p.name) + '</a> <span class="num mut">' + esc(p.code) + '</span></td>' +
          '<td class="l"><span class="mkt EXIT">退出</span></td><td>0.00</td><td>' + pctSpan(-p.r, 2) + '</td>' +
          '<td>0.0</td><td>' + pctSpan(-sp, 1) + '</td><td>—</td></tr>';
      }
    });
    return s + '</tbody></table></td></tr>';
  }
  var skillActiveOnly = true;
  function isPassiveFund(r) {
    var tp = String((r && r.type) || ''), nm = String((r && r.name) || '').toUpperCase();
    return tp.indexOf('指数') >= 0 || nm.indexOf('ETF') >= 0 || (r && r.tag === 'pm');
  }
  function renderSkill() {
    if (!$('skillResult')) return;
    var rawList = (D.meta.skill || []).slice(), note = D.meta.skill_note || {};
    var list = skillActiveOnly ? rawList.filter(function (r) { return !isPassiveFund(r); }) : rawList;
    if (!rawList.length) { $('skillResult').innerHTML = '<div class="empty">暂无参评数据</div>'; return; }
    var st = stars();
    var h = '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px">' +
      '<label style="font-size:12px;cursor:pointer;display:inline-flex;align-items:center;gap:6px"><input type="checkbox" id="jjActiveOnlyChk"' + (skillActiveOnly ? ' checked' : '') + '> <b>剔除被动指数 / ETF（仅看主动权益公募，当前 ' + list.length + '/' + rawList.length + ' 只）</b></label>' +
      '<a href="./backtest.html" style="font-size:12px;font-weight:700;color:var(--blue,#2563eb);text-decoration:none">查看 v4.3 严格 PIT(+25d) 冠军魔咒与去拥挤策略回测 ↗</a></div>' +
      '<div class="tw"><table class="tbl"><thead><tr><th class="c" style="width:32px">#</th><th class="c" style="width:34px">★</th><th class="l">基金</th><th class="l">类型</th><th>规模(亿元)</th><th>综合得分</th><th>持仓收益／分位</th><th>调仓收益／分位</th><th>合计收益</th><th>季末至今</th><th>命中率</th><th>有效季</th></tr></thead><tbody>';
    list.forEach(function (r, i) {
      var hV = r.hold != null ? r.hold : r.holdRet, tV = r.trade != null ? r.trade : r.tradeRet;
      var isOpen = !!openSkill[r.code], isSt = !!st[r.code];
      h += '<tr class="expandable' + (isOpen ? ' open' : '') + (isSt ? ' starred' : '') + '" data-skill="' + esc(r.code) + '">' +
        '<td class="c num">' + (i + 1) + '</td>' +
        '<td class="c"><span class="star' + (isSt ? ' on' : '') + '" data-skillstar="' + esc(r.code) + '">' + (isSt ? '★' : '☆') + '</span></td>' +
        '<td class="l nm"><span class="chev">▶</span>' + esc(r.name) + ' <span class="num mut">' + esc(r.code) + '</span></td>' +
        '<td class="l">' + tagBadge(r.tag) + '</td>' +
        '<td>' + (r.scale ? fmt(r.scale, 1) : '—') + '</td>' +
        '<td><b>' + fmt(r.score, 1) + '</b></td>' +
        '<td>' + pctSpan(hV, 1, '%') + ' <span class="mut">/' + fmt(r.hold_pct, 0) + '</span></td>' +
        '<td>' + pctSpan(tV, 1, '%') + ' <span class="mut">/' + fmt(r.trade_pct, 0) + '</span></td>' +
        '<td><b>' + pctSpan(r.ret, 1, '%') + '</b></td>' +
        '<td>' + pctSpan(r.now_ret, 1, '%') + '</td>' +
        '<td>' + fmt(r.hit, 0) + '%</td><td>' + r.nq + '</td></tr>';
      if (isOpen) {
        var f = D.funds.filter(function (x) { return x.code === r.code; })[0];
        if (f) h += skillDetail(f, r);
      }
    });
    h += '</tbody></table></div><p class="mut-note">口径：' + esc(note.method || '') + '；参与评估公募基金 ' + (note.total_funds || 0) + ' 只（有效季度 ≥ ' + (note.min_q || 6) + '）。<b>PIT 提示：</b>季报法定滞后约 22–25 天披露，严格回测显示盲目追买上季冠军重仓存在“冠军魔咒”（港股 OOS 多空 -12.9%），建议结合<a href="./backtest.html" style="color:var(--blue,#2563eb);font-weight:600">「主动去拥挤 + 高确信度」回测模型</a>使用。</p>';
    $('skillResult').innerHTML = h;
    if ($('jjActiveOnlyChk')) $('jjActiveOnlyChk').addEventListener('change', function () { skillActiveOnly = !!this.checked; renderSkill(); });
    $('skillResult').querySelectorAll('tr[data-skill]').forEach(function (tr) {
      tr.addEventListener('click', function () { var c = this.getAttribute('data-skill'); openSkill[c] = !openSkill[c]; renderSkill(); });
    });
    $('skillResult').querySelectorAll('[data-skillstar]').forEach(function (e) {
      e.addEventListener('click', function (ev) { ev.stopPropagation(); toggleStar(e.getAttribute('data-skillstar')); });
    });
  }

  /* ---------- 04 Flow Chart, Top 30 & Accum ---------- */
  function renderFlowChart(sr) {
    if (!$('chartFlow')) return;
    var C = getColors();
    var buys = sr.filter(function (r) { return r.tradeDv > 0; }).sort(function (a, b) { return b.tradeDv - a.tradeDv; }).slice(0, 12);
    var sells = sr.filter(function (r) { return r.tradeDv < 0; }).sort(function (a, b) { return a.tradeDv - b.tradeDv; }).slice(0, 12);
    var combined = sells.slice().reverse().concat(buys.slice().reverse());
    mkChart('chartFlow', {
      animation: false,
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'shadow' }, textStyle: { fontSize: 11.5 },
        formatter: function (ps) {
          var r = combined[ps[0].dataIndex];
          return '<b>' + esc(r.name) + ' (' + esc(r.code) + ')</b> · ' + esc(r.gics) +
            '<br>纯交易变动 <b>' + sgn(yi(r.tradeDv), 2) + ' 亿元</b><br>最新重仓 ' + fmt(yi(r.v), 1) + ' 亿元 · ' + r.n + ' 家机构';
        }
      },
      grid: { left: 10, right: 52, top: 14, bottom: 24, containLabel: true },
      xAxis: { type: 'value', name: '亿元', nameTextStyle: { fontSize: 10, color: C.ink3 }, axisLabel: { fontSize: 10, color: C.ink3 }, splitLine: { lineStyle: { color: C.split } } },
      yAxis: { type: 'category', data: combined.map(function (r) { return r.name + ' ' + r.code; }), axisLabel: { fontSize: 10.5, color: C.ink2, interval: 0 }, axisLine: { lineStyle: { color: C.line } }, axisTick: { show: false } },
      series: [{
        type: 'bar', barMaxWidth: 14,
        data: combined.map(function (r) {
          var v = +yi(r.tradeDv).toFixed(2), col = v >= 0 ? C.up : C.down;
          return { value: v, itemStyle: { color: col, borderRadius: v >= 0 ? [0, 3, 3, 0] : [3, 0, 0, 3] } };
        }),
        label: { show: true, position: 'right', fontSize: 9.5, color: C.ink3, formatter: function (p) { return sgn(p.value, 1); } }
      }]
    });
  }

  var topAddOpen = {}, topTrimOpen = {};
  function renderTop30(id, rows, openMap, prefix) {
    var tb = document.querySelector('#' + id + ' tbody'); if (!tb) return;
    tb.innerHTML = rows.map(function (r, i) {
      var isOpen = !!openMap[r.code];
      var h = '<tr class="expandable' + (isOpen ? ' open' : '') + '" data-top="' + prefix + r.code + '">' +
        '<td class="c num">' + (i + 1) + '</td>' +
        '<td class="l nm"><span class="chev">▶</span><a href="javascript:void(0)" class="stk-link" data-go="' + esc(r.code) + '">' + esc(r.name) + '</a>' + (r.hk ? ' <span class="mkt HK">港股</span>' : '') + '</td>' +
        '<td class="l tk">' + esc(r.code) + '</td><td class="l">' + esc(r.gics) + '</td>' +
        '<td>' + fmt(yi(r.v), 2) + '</td><td>' + pctSpan(yi(r.tradeDv), 2) + '</td><td>' + r.n + '</td></tr>';
      if (isOpen) {
        h += '<tr class="frow"><td colspan="7"><p class="ptitle" style="margin:0 0 6px">各机构对 <b>' + esc(r.name) + ' (' + esc(r.code) + ')</b> 的操作 · ' + L + '</p>' + opTableHtml(r.code, prefix + r.code) + '</td></tr>';
      }
      return h;
    }).join('');
    tb.querySelectorAll('tr[data-top]').forEach(function (tr) {
      tr.addEventListener('click', function () {
        var v = this.getAttribute('data-top'), code = v.slice(prefix.length);
        openMap[code] = !openMap[code];
        renderTopTables();
      });
    });
  }
  function renderTopTables() {
    if (!$('addTable')) return;
    var sr = stockRows(L);
    renderFlowChart(sr);
    renderTop30('addTable', sr.filter(function (r) { return r.tradeDv > 0; }).sort(function (a, b) { return b.tradeDv - a.tradeDv; }).slice(0, 30), topAddOpen, 'topadd_');
    renderTop30('trimTable', sr.filter(function (r) { return r.tradeDv < 0; }).sort(function (a, b) { return a.tradeDv - b.tradeDv; }).slice(0, 30), topTrimOpen, 'toptrim_');
  }

  function renderAccum() {
    var ac = D.meta.accum || { add: [], trim: [] };
    function fill(id, rows) {
      var tb = document.querySelector('#' + id + ' tbody'); if (!tb) return;
      tb.innerHTML = (rows || []).map(function (r, i) {
        return '<tr><td class="c num">' + (i + 1) + '</td>' +
          '<td class="l nm"><a href="javascript:void(0)" class="stk-link" data-go="' + esc(r.code) + '">' + esc(r.name) + '</a>' + (r.hk ? ' <span class="mkt HK">港股</span>' : '') + '</td>' +
          '<td class="l tk">' + esc(r.code) + '</td><td class="l">' + esc(r.gics) + '</td>' +
          '<td>' + fmt(r.ds, 0) + '</td><td><b>' + fmt(r.ratio, 2) + '%</b></td>' +
          '<td>' + pctSpan(r.qret, 1, '%') + '</td><td>' + pctSpan(r.tret, 1, '%') + '</td></tr>';
      }).join('') || '<tr><td colspan="8" class="empty">暂无数据</td></tr>';
    }
    fill('accAddTable', ac.add);
    fill('accTrimTable', ac.trim);
  }

  /* ---------- 05 Consensus, Private Fund Top 20 & Style Scatter ---------- */
  function renderConsensusAndStyle() {
    var cons = D.meta.consensus || {};
    function fillCons(id, rows, mode) {
      var tb = document.querySelector('#' + id + ' tbody'); if (!tb) return;
      tb.innerHTML = (rows || []).map(function (r) {
        var nc = '<td class="l nm"><a href="javascript:void(0)" class="stk-link" data-go="' + esc(r.code) + '">' + esc(r.name) + '</a> <span class="tk mut">' + esc(r.code) + '</span>' + (r.hk ? ' <span class="mkt HK">港</span>' : '') + '</td>';
        if (mode === 'div') return '<tr>' + nc + '<td class="up">' + r.buy + '</td><td class="down">' + r.sell + '</td><td>' + fmt(r.v, 1) + '</td></tr>';
        return '<tr>' + nc + '<td class="up">' + r.buy + '<span class="mut">(' + r.new + ')</span></td><td class="down">' + r.sell + '<span class="mut">(' + r.exit + ')</span></td><td><b>' + pctSpan(r.net, 0) + '</b></td></tr>';
      }).join('') || '<tr><td colspan="4" class="empty">暂无数据</td></tr>';
    }
    fillCons('consBuyTable', cons.buyTop, 'buy');
    fillCons('consSellTable', cons.sellTop, 'sell');
    fillCons('consDivTable', cons.divTop, 'div');

    var pmtb = document.querySelector('#pmTopTable tbody');
    if (pmtb) {
      pmtb.innerHTML = (cons.pmTop || []).map(function (r, i) {
        return '<tr><td class="c num">' + (i + 1) + '</td>' +
          '<td class="l nm"><a href="javascript:void(0)" class="stk-link" data-go="' + esc(r.code) + '">' + esc(r.name) + '</a></td>' +
          '<td class="l tk">' + esc(r.code) + '</td><td class="l">' + esc(r.gics) + '</td>' +
          '<td><b>' + r.n + '</b></td><td>' + fmt(r.v, 2) + '</td>' +
          '<td class="l" style="white-space:normal">' + (r.mgrs || []).map(function (m) { return '<span class="tag pm">' + esc(m) + '</span>'; }).join(' ') + '</td></tr>';
      }).join('') || '<tr><td colspan="7" class="empty">暂无私募重仓数据</td></tr>';
    }

    if ($('chartStyle')) {
      var C = getColors(), groups = { a: [], hk: [], pm: [] };
      D.funds.forEach(function (f) {
        if (!(f.scale > 0.5)) return;
        var hs = (f.quarters[L] || { h: [] }).h;
        var pos = hs.slice(0, 10).reduce(function (s, x) { return s + x.r; }, 0);
        if (pos <= 0) return;
        var g = f.tag === 'pm' ? 'pm' : (f.tag === 'hk' ? 'hk' : 'a');
        groups[g].push({ value: [f.scale, +pos.toFixed(1)], name: f.name, code: f.code });
      });
      mkChart('chartStyle', {
        animation: false,
        tooltip: {
          trigger: 'item', textStyle: { fontSize: 11.5 },
          formatter: function (p) {
            var d = p.data;
            return '<b>' + esc(d.name) + '</b>（' + p.seriesName + '）<br>规模/披露市值 <b>' + fmt(d.value[0], 1) + ' 亿元</b><br>前10重仓集中度 <b>' + fmt(d.value[1], 1) + '%</b>';
          }
        },
        legend: { top: 0, textStyle: { fontSize: 11, color: C.ink2 } },
        grid: { left: 54, right: 24, top: 34, bottom: 38 },
        xAxis: { type: 'log', name: '规模(亿元，对数)', nameLocation: 'middle', nameGap: 24, nameTextStyle: { fontSize: 10.5, color: C.ink3 }, axisLabel: { fontSize: 10, color: C.ink3 }, splitLine: { lineStyle: { color: C.split } } },
        yAxis: { type: 'value', name: '前10仓位 %', min: 0, max: 100, nameTextStyle: { fontSize: 10.5, color: C.ink3 }, axisLabel: { fontSize: 10, color: C.ink3 }, splitLine: { lineStyle: { color: C.split } } },
        series: [
          { name: 'A股公募 TOP', type: 'scatter', symbolSize: 8, itemStyle: { color: 'rgba(200,50,43,.72)' }, data: groups.a },
          { name: '港股高配公募', type: 'scatter', symbolSize: 7, itemStyle: { color: 'rgba(43,95,138,.62)' }, data: groups.hk },
          { name: '二级市场私募', type: 'scatter', symbolSize: 9, itemStyle: { color: 'rgba(169,129,47,.85)' }, data: groups.pm }
        ]
      });
    }
  }

  /* ---------- 01 Stock Lookup ---------- */
  function findStock(q) {
    var raw = String(q || '').trim(); if (!raw) return null;
    var lc = raw.toLowerCase();
    if (AGG.stocks[raw]) return raw;
    if (AGG.stocks[lc]) return lc;
    var t = lc.replace(/^(sh|sz|hk|bj|us)[\.:]?/, '').replace(/\.(sh|sz|hk|ss|bj)$/, '').replace(/[^0-9a-z\.]/g, '');
    if (AGG.stocks[t]) return t;
    if (/^\d+$/.test(t)) {
      var cands = [], p5 = ('00000' + t).slice(-5), p6 = ('000000' + t).slice(-6);
      if (p5 !== t && AGG.stocks[p5]) cands.push(p5);
      if (p6 !== t && AGG.stocks[p6]) cands.push(p6);
      if (cands.length) return cands.sort(function (a, b) { return qv(b, L).v - qv(a, L).v; })[0];
    }
    var hits = Object.keys(AGG.stocks).filter(function (c) {
      return c.toLowerCase() === t || AGG.stocks[c].name.toLowerCase().indexOf(lc) >= 0 || (t && c.indexOf(t) === 0 && /^\d+$/.test(t));
    });
    return hits.length ? hits.sort(function (a, b) { return qv(b, L).v - qv(a, L).v; })[0] : null;
  }
  function renderHot() {
    if (!$('lookupHot')) return;
    var top = stockRows(L).sort(function (a, b) { return b.v - a.v; }).slice(0, 7);
    $('lookupHot').innerHTML = '<span class="mut" style="font-size:11.5px">热门：</span>' + top.map(function (r) {
      return '<span class="chip" data-hot="' + esc(r.code) + '">' + esc(r.name) + '</span>';
    }).join('');
    $('lookupHot').querySelectorAll('[data-hot]').forEach(function (e) {
      e.addEventListener('click', function () { $('lookupInput').value = e.getAttribute('data-hot'); doLookup(e.getAttribute('data-hot')); });
    });
  }
  function doLookup(q) {
    if (!$('lookupResult')) return;
    var code = findStock(q);
    if (!code) {
      if ($('lookupStatus')) $('lookupStatus').innerHTML = '<span class="down">未找到「' + esc(q) + '」</span>';
      $('lookupResult').innerHTML = '<div class="empty">未找到「' + esc(q) + '」，请输入 A/H 重仓股代码或名称</div>';
      return;
    }
    var s = AGG.stocks[code], cur = qv(code, L), prev = qv(code, P), sm = D.stocks[code] || {};
    var pxseries = QS.map(function (qq) { return sm.p && sm.p[qq] ? sm.p[qq] : null; });
    var sshares = QS.map(function (qq) { return qv(code, qq).s; });
    var live = LIVE[code], pEnd = pxseries[pxseries.length - 1], pNow = (live && live.px) || sm.now;
    var sinceRet = (pEnd && pNow && pEnd > 0) ? (pNow / pEnd - 1) * 100 : null;
    if ($('lookupStatus')) $('lookupStatus').innerHTML = '匹配 <b>' + esc(s.name) + '</b> (' + esc(code) + ')';

    var curUnit = s.hk ? 'HK$' : '¥';
    var h = '<div class="lookup-head"><h3>' + esc(s.name) + ' <span class="num mut">' + esc(code) + '</span></h3>' +
      mktBadge(s.hk) + '<span class="tag a">' + esc(s.gics) + '</span>' +
      (sm.sf ? '<span class="tag pm">已送转/拆合股复权</span>' : '') +
      '<span class="mut" style="font-size:12px">季末前复权价 <b class="num">' + (pEnd ? curUnit + fmt(pEnd, 2) : '—') + '</b>' +
      (pNow ? ' · 最新 <b class="num">' + curUnit + fmt(pNow, 2) + '</b> (' + pctSpan(sinceRet, 1, '%') + ')' : '') + '</span></div>';

    var kp = [
      { k: '复权合计持股', v: fmt(cur.s, 1), u: '万股', s: (prev.n ? sgn(cur.s - prev.s, 1) + ' 万股（环比）' : '新进/无对比'), c: cls(cur.s - prev.s) },
      { k: '合计重仓市值', v: fmt(yi(cur.v), 2), u: '亿元', s: sgn(yi(cur.v - prev.v), 2) + ' 亿元（环比）', c: cls(cur.v - prev.v) },
      { k: '持仓机构数', v: cur.n, u: '家', s: (cur.n - prev.n === 0 ? '持平' : sgn(cur.n - prev.n, 0) + ' 家'), c: cls(cur.n - prev.n) },
      { k: '占样本总重仓', v: fmt(AGG.totals[L] ? cur.v / AGG.totals[L] * 100 : 0, 2), u: '%', s: '公募 + 私募全样本口径', c: '' }
    ];
    h += '<div class="kpis cols4" style="margin:0 0 14px">' + kp.map(function (x) {
      return '<div class="kpi"><div class="k">' + x.k + '</div><div class="v ' + x.c + '">' + x.v + '<span class="u">' + x.u + '</span></div><div class="s">' + x.s + '</div></div>';
    }).join('') + '</div>';
    h += '<div id="lkChart" class="chart" style="height:290px;margin-bottom:14px"></div>';
    h += '<p class="ptitle" style="margin:2px 0 8px">' + L + ' 持仓机构明细（按复权 Δ万股绝对值排序，默认前 20 家）</p>';
    h += '<div class="tw">' + opTableHtml(code, 'lk_' + code) + '</div>';
    $('lookupResult').innerHTML = h;

    var C = getColors();
    mkChart('lkChart', {
      animation: false,
      tooltip: { trigger: 'axis', axisPointer: { type: 'cross' }, textStyle: { fontSize: 11.5 } },
      legend: { data: ['复权合计持股(万股)', '前复权季末股价'], top: 0, textStyle: { color: C.ink2, fontSize: 11 } },
      grid: { left: 64, right: 62, top: 34, bottom: 28 },
      xAxis: { type: 'category', data: QS, axisLabel: { color: C.ink3, fontSize: 10.5 }, axisLine: { lineStyle: { color: C.line } }, axisTick: { show: false } },
      yAxis: [
        { type: 'value', name: '万股', nameTextStyle: { fontSize: 10, color: C.ink3 }, axisLabel: { color: C.ink3, fontSize: 10 }, splitLine: { lineStyle: { color: C.split } } },
        { type: 'value', name: '股价(' + curUnit + ')', scale: true, nameTextStyle: { fontSize: 10, color: C.gold }, axisLabel: { color: C.gold, fontSize: 10 }, splitLine: { show: false } }
      ],
      series: [
        { name: '复权合计持股(万股)', type: 'bar', data: sshares.map(function (v, i) { return { value: +v.toFixed(1), itemStyle: { color: i === QS.length - 1 ? C.up : 'rgba(43,95,138,.60)', borderRadius: [3, 3, 0, 0] } }; }), barMaxWidth: 28 },
        { name: '前复权季末股价', type: 'line', yAxisIndex: 1, data: pxseries, connectNulls: true, smooth: true, symbol: 'circle', symbolSize: 6, lineStyle: { color: C.gold, width: 2.2 }, itemStyle: { color: C.gold } }
      ]
    });
  }

  /* ================= LISTS PAGE ================= */
  var FOLD = {}, RENDER = {};
  var fundFilter = 'all', fundSort = { k: 'scale', d: -1 }, fundQuery = '', openFunds = {};
  var stkFilter = 'all', stkSort = { k: 'v', d: -1 }, stkQuery = '', stkGics = '';
  var hkSort = { k: 'v', d: -1 }, hkQuery = '', openHk = {};
  RENDER.fund = renderFunds; RENDER.stk = renderStocks; RENDER.hk = renderHk;

  function headTh(k, t, sort, extraCls) {
    return '<th class="s ' + (extraCls || '') + (sort.k === k ? (sort.d === 1 ? ' asc' : ' desc') : '') + '" data-k="' + k + '">' + t + '</th>';
  }
  function paintTable(tblId, moreId, head, items, key, totalCount) {
    var el = $(tblId); if (!el) return;
    var lim = FOLD[key] ? items.length : 30;
    var vis = [], seenPrimary = 0;
    for (var i = 0; i < items.length; i++) {
      if (items[i].isDetail) {
        if (items[i].always) vis.push(items[i].html);
      } else {
        seenPrimary++;
        if (seenPrimary <= lim || items[i].always) vis.push(items[i].html);
      }
    }
    var nTot = totalCount != null ? totalCount : seenPrimary;
    el.innerHTML = head + '<tbody>' + (vis.length ? vis.join('') : '<tr><td colspan="12" class="empty">无符合条件的数据</td></tr>') + '</tbody>';
    var mb = $(moreId); if (!mb) return;
    if (nTot > 30) {
      mb.innerHTML = '<span class="foldbtn" data-fold="' + key + '">' +
        (FOLD[key] ? '收起，仅显示前 30 行 ▴' : '展开全部 ' + nTot + ' 行 ▾') + '</span>';
      mb.querySelector('[data-fold]').onclick = function () { FOLD[key] = !FOLD[key]; if (RENDER[key]) RENDER[key](); };
    } else mb.innerHTML = '';
  }

  function fundDetail(f) {
    var hs = (f.quarters[L] || { h: [] }).h.slice().sort(function (a, b) { return b.r - a.r; });
    var ps = (f.quarters[P] || { h: [] }).h;
    var navs = Object.keys(f.navq || {}).sort();
    var isPM = f.tag === 'pm';
    var navLast = f.navs && f.navs.length ? f.navs[f.navs.length - 1][1] : 0;
    var qchg = navs.length > 1 && f.navq[navs[navs.length - 2]] ? (f.navq[navs[navs.length - 1]] / f.navq[navs[navs.length - 2]] - 1) * 100 : 0;
    var s = '<tr class="frow"><td colspan="8"><div class="navwrap"><div id="nav_' + f.code + '" class="navchart"></div><div class="navstats">' +
      '<div class="nbox"><div class="l">' + (isPM ? '最新披露A股持仓市值' : '最新单位净值') + '</div><div class="v">' + fmt(navLast, isPM ? 2 : 4) + (isPM ? ' 亿' : '') + '</div><div class="s">' + (f.navs && f.navs.length ? f.navs[f.navs.length - 1][0] : '') + '</div></div>' +
      '<div class="nbox"><div class="l">' + (isPM ? '季度披露市值变动' : '最近季度净值变动') + '</div><div class="v ' + cls(qchg) + '">' + sgn(qchg, 2) + '%</div><div class="s">' + (navs.length > 1 ? navs[navs.length - 2] + ' → ' + navs[navs.length - 1] : '—') + '</div></div>' +
      '<div class="nbox"><div class="l">' + (isPM ? '近 12 季披露市值(亿)' : '规模 / 近 12 季净值') + '</div><div class="v" style="font-size:12px;line-height:1.5">' + (f.scale && !isPM ? fmt(f.scale, 1) + '亿 · ' : '') + navs.map(function (q) { return fmt(f.navq[q], 2); }).join(' · ') + '</div></div>' +
      '</div></div>';
    s += '<table class="subtab"><thead><tr><th class="c">#</th><th class="l">股票</th><th class="l">市场</th><th>' + (isPM ? '组合权重%' : '占净值%') + '</th><th>Δpp</th><th>复权持股(万股)</th><th>Δ万股</th><th>市值(亿元)</th></tr></thead><tbody>';
    if (!hs.length) s += '<tr><td colspan="8" style="text-align:center;color:var(--ink3)">最新季度暂无披露持仓</td></tr>';
    hs.forEach(function (h, i) {
      var sm = D.stocks[h.code] || {};
      var old = ps.filter(function (x) { return x.code === h.code; })[0];
      var sa = adjS(h.code, L, h.s), sp = old ? adjS(h.code, P, old.s) : null;
      var dr = old ? h.r - old.r : null, ds = sp !== null ? sa - sp : null;
      s += '<tr><td class="c">' + (i + 1) + '</td><td class="l"><a href="javascript:void(0)" class="stk-link" data-go="' + esc(h.code) + '">' + esc(h.name) + '</a> <span class="num mut">' + esc(h.code) + '</span></td>' +
        '<td class="l">' + mktBadge(sm.hk) + '</td><td>' + fmt(h.r, 2) + '</td><td>' + (dr === null ? '<span class="up">新进</span>' : pctSpan(dr, 2)) + '</td>' +
        '<td>' + fmt(sa, 1) + '</td><td>' + (ds === null ? '<span class="up">新进</span>' : pctSpan(ds, 1)) + '</td><td>' + fmt(yi(h.v), 2) + '</td></tr>';
    });
    ps.forEach(function (p) {
      if (!hs.some(function (h) { return h.code === p.code; })) {
        var sp = adjS(p.code, P, p.s);
        s += '<tr style="opacity:.62"><td class="c">—</td><td class="l"><a href="javascript:void(0)" class="stk-link" data-go="' + esc(p.code) + '">' + esc(p.name) + '</a> <span class="num mut">' + esc(p.code) + '</span></td>' +
          '<td class="l"><span class="mkt EXIT">退出</span></td><td>0.00</td><td>' + pctSpan(-p.r, 2) + '</td>' +
          '<td>0.0</td><td>' + pctSpan(-sp, 1) + '</td><td>—</td></tr>';
      }
    });
    return s + '</tbody></table></td></tr>';
  }

  function renderFunds() {
    if (!$('fundTable')) return;
    var st = stars();
    var list = D.funds.filter(function (f) {
      if (fundFilter === 'a' && f.tag !== 'a') return false;
      if (fundFilter === 'hk' && f.tag !== 'hk') return false;
      if (fundFilter === 'pm' && f.tag !== 'pm') return false;
      if (fundFilter === 'star' && !st[f.code]) return false;
      if (fundQuery && (f.name + f.code + f.type).toLowerCase().indexOf(fundQuery.toLowerCase()) < 0) return false;
      return true;
    });
    list.sort(function (a, b) {
      var val = function (f) {
        if (fundSort.k === 'name') return f.name;
        if (fundSort.k === 'scale') return f.scale || 0;
        if (fundSort.k === 'hk') return f.hk || 0;
        if (fundSort.k === 'pos') return (f.quarters[L] || { h: [] }).h.slice(0, 10).reduce(function (s, h) { return s + h.r; }, 0);
        if (fundSort.k === 'mv') return (f.quarters[L] || { h: [] }).h.reduce(function (s, h) { return s + h.v; }, 0);
        if (fundSort.k === 'pub') return f.pub || '';
        return f.updated || '';
      };
      var x = val(a), y = val(b);
      if (typeof x === 'string') return x.localeCompare(y) * fundSort.d;
      return (x - y) * fundSort.d;
    });
    list.sort(function (a, b) { return (st[b.code] ? 1 : 0) - (st[a.code] ? 1 : 0); });
    if ($('fundCount')) $('fundCount').textContent = '共 ' + list.length + ' 家 · 星标 ' + Object.keys(st).length + ' 家';

    var head = '<thead><tr><th class="c" style="width:36px">★</th>' +
      headTh('name', '基金 / 私募名称', fundSort, 'l') +
      headTh('scale', '规模(亿元)', fundSort) + headTh('hk', '港股%', fundSort) +
      headTh('updated', '报告期', fundSort) + headTh('pub', '披露日期', fundSort) +
      headTh('mv', '重仓市值(亿元)', fundSort) + headTh('pos', '前10仓位%', fundSort) + '</tr></thead>';
    var items = [];
    list.forEach(function (f) {
      var hs = (f.quarters[L] || { h: [] }).h, ps = (f.quarters[P] || { h: [] }).h;
      var pos = hs.slice(0, 10).reduce(function (s, x) { return s + x.r; }, 0);
      var ppos = ps.slice(0, 10).reduce(function (s, x) { return s + x.r; }, 0);
      var mv = hs.reduce(function (s, x) { return s + x.v; }, 0);
      var isSt = !!st[f.code], isOpen = !!openFunds[f.code];
      var html = '<tr class="expandable' + (isSt ? ' starred' : '') + (isOpen ? ' open' : '') + '" data-fund="' + esc(f.code) + '">' +
        '<td class="c"><span class="star' + (isSt ? ' on' : '') + '" data-star="' + esc(f.code) + '">' + (isSt ? '★' : '☆') + '</span></td>' +
        '<td class="l"><span class="chev">▶</span><span class="fn">' + esc(f.name) + '</span>' + tagBadge(f.tag) +
        '<div class="mut" style="font-size:10.5px;padding-left:14px">' + esc(f.code) + ' · ' + esc(f.type) + '</div></td>' +
        '<td><b>' + (f.scale ? fmt(f.scale, 1) : '—') + '</b></td>' +
        '<td>' + (f.hk ? fmt(f.hk, 1) + '%' : '—') + '</td>' +
        '<td class="num">' + esc(f.updated || '—') + '</td>' +
        '<td class="num" title="' + esc(f.pubtitle || '') + '">' + esc(f.pub || '—') + '</td>' +
        '<td>' + fmt(yi(mv), 2) + '</td>' +
        '<td>' + fmt(pos, 1) + '%' + (ps.length ? ' <span class="delta ' + cls(pos - ppos) + '">' + sgn(pos - ppos, 1) + '</span>' : '') + '</td></tr>';
      items.push({ html: html, always: isOpen });
      if (isOpen) items.push({ html: fundDetail(f), always: true, isDetail: true });
    });
    paintTable('fundTable', 'fundMore', head, items, 'fund', list.length);
    var tbl = $('fundTable');
    tbl.querySelectorAll('[data-star]').forEach(function (e) {
      e.addEventListener('click', function (ev) { ev.stopPropagation(); toggleStar(e.getAttribute('data-star')); });
    });
    tbl.querySelectorAll('tr[data-fund]').forEach(function (tr) {
      tr.addEventListener('click', function () { var c = this.getAttribute('data-fund'); openFunds[c] = !openFunds[c]; renderFunds(); });
    });
    tbl.querySelectorAll('th.s').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = this.getAttribute('data-k');
        if (fundSort.k === k) fundSort.d *= -1; else { fundSort.k = k; fundSort.d = k === 'name' ? 1 : -1; }
        renderFunds();
      });
    });
    var C = getColors();
    Object.keys(openFunds).forEach(function (c) {
      if (!openFunds[c]) return;
      var f = D.funds.filter(function (x) { return x.code === c; })[0];
      if (!f || !$('nav_' + c) || !(f.navs && f.navs.length)) return;
      mkChart('nav_' + c, {
        animation: false, grid: { left: 48, right: 12, top: 12, bottom: 22 },
        tooltip: { trigger: 'axis', textStyle: { fontSize: 11 } },
        xAxis: { type: 'category', data: f.navs.map(function (r) { return r[0]; }), boundaryGap: false, axisLabel: { color: C.ink3, fontSize: 9, interval: Math.max(1, Math.floor(f.navs.length / 4)) }, axisLine: { lineStyle: { color: C.line } }, axisTick: { show: false } },
        yAxis: { type: 'value', scale: true, axisLabel: { color: C.ink3, fontSize: 9 }, splitLine: { lineStyle: { color: C.split } } },
        series: [{ type: 'line', data: f.navs.map(function (r) { return r[1]; }), showSymbol: f.tag === 'pm', symbolSize: 4, smooth: true, lineStyle: { color: C.blue, width: 1.8 }, itemStyle: { color: C.blue }, areaStyle: { color: 'rgba(43,95,138,.08)' } }]
      });
    });
  }

  function renderHk() {
    if (!$('hkTable')) return;
    var q = hkQuery.toLowerCase();
    var rows = stockRows(L).filter(function (r) {
      if (!r.hk || (r.v <= 0 && r.dv === 0)) return false;
      if (q && (r.name + r.code).toLowerCase().indexOf(q) < 0) return false;
      return true;
    }).sort(function (a, b) {
      var x = a[hkSort.k], y = b[hkSort.k];
      if (typeof x === 'string') return x.localeCompare(y) * hkSort.d;
      return (x - y) * hkSort.d;
    });
    if ($('hkCount')) $('hkCount').textContent = '共 ' + rows.length + ' 只港股重仓';
    var head = '<thead><tr>' +
      headTh('name', '港股', hkSort, 'l') + headTh('gics', 'GICS 行业', hkSort, 'l') +
      headTh('v', '重仓市值(亿元)', hkSort) + headTh('dv', '市值Δ(亿元)', hkSort) +
      headTh('tradeDv', '交易Δ(亿元)', hkSort) + headTh('s', '复权持股(万股)', hkSort) +
      headTh('ds', 'Δ万股', hkSort) + headTh('n', '机构数', hkSort) + headTh('price', '季末价(HK$)', hkSort) + '</tr></thead>';
    var items = [];
    rows.forEach(function (r) {
      var isOpen = !!openHk[r.code];
      var html = '<tr class="expandable' + (isOpen ? ' open' : '') + '" data-hk="' + esc(r.code) + '">' +
        '<td class="l nm"><span class="chev">▶</span><a href="javascript:void(0)" class="stk-link" data-go="' + esc(r.code) + '">' + esc(r.name) + '</a> <span class="tk mut">' + esc(r.code) + '</span></td>' +
        '<td class="l">' + esc(r.gics) + '</td><td><b>' + fmt(yi(r.v), 2) + '</b></td><td>' + pctSpan(yi(r.dv), 2) + '</td>' +
        '<td>' + pctSpan(yi(r.tradeDv), 2) + '</td><td>' + fmt(r.s, 1) + '</td><td>' + pctSpan(r.ds, 1) + '</td>' +
        '<td>' + r.n + '</td><td>' + (r.price ? fmt(r.price, 2) : '—') + '</td></tr>';
      items.push({ html: html, always: isOpen });
      if (isOpen) {
        items.push({
          html: '<tr class="frow"><td colspan="9"><p class="ptitle" style="margin:0 0 6px">各机构对 <b>' + esc(r.name) + ' (' + esc(r.code) + ')</b> 的操作 · ' + L + '</p>' + opTableHtml(r.code, 'hk_' + r.code) + '</td></tr>',
          always: true, isDetail: true
        });
      }
    });
    paintTable('hkTable', 'hkMore', head, items, 'hk', rows.length);
    var tbl = $('hkTable');
    tbl.querySelectorAll('tr[data-hk]').forEach(function (tr) {
      tr.addEventListener('click', function () { var c = this.getAttribute('data-hk'); openHk[c] = !openHk[c]; renderHk(); });
    });
    tbl.querySelectorAll('th.s').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = this.getAttribute('data-k');
        if (hkSort.k === k) hkSort.d *= -1; else { hkSort.k = k; hkSort.d = (k === 'name' || k === 'gics') ? 1 : -1; }
        renderHk();
      });
    });
  }

  function renderStocks() {
    if (!$('stockTable')) return;
    var rows = stockRows(L).filter(function (r) {
      if (stkFilter === 'hk' && !r.hk) return false;
      if (stkFilter === 'cn' && r.hk) return false;
      if (stkGics && r.gics !== stkGics) return false;
      if (stkQuery && (r.name + r.code).toLowerCase().indexOf(stkQuery.toLowerCase()) < 0) return false;
      return true;
    }).sort(function (a, b) {
      var x = a[stkSort.k], y = b[stkSort.k];
      if (typeof x === 'string') return x.localeCompare(y) * stkSort.d;
      return (x - y) * stkSort.d;
    });
    if ($('stkCount')) $('stkCount').textContent = '共 ' + rows.length + ' 只股票';
    var head = '<thead><tr>' +
      headTh('code', '代码', stkSort, 'l') + headTh('name', '股票', stkSort, 'l') + headTh('gics', 'GICS 行业', stkSort, 'l') +
      headTh('price', '季末/实时价', stkSort) + headTh('v', '重仓市值(亿元)', stkSort) + headTh('share', '占总重仓%', stkSort) +
      headTh('s', '复权持股(万股)', stkSort) + headTh('n', '机构数', stkSort) +
      headTh('dv', '市值Δ(亿元)', stkSort) + headTh('tradeDv', '交易Δ(亿元)', stkSort) + headTh('dn', '机构数Δ', stkSort) + '</tr></thead>';
    var items = rows.map(function (r) {
      var cur = LIVE[r.code];
      return {
        html: '<tr><td class="l tk">' + esc(r.code) + '</td>' +
          '<td class="l nm"><a href="javascript:void(0)" class="stk-link" data-go="' + esc(r.code) + '">' + esc(r.name) + '</a>' + (r.hk ? ' <span class="mkt HK">港股</span>' : '') + '</td>' +
          '<td class="l">' + esc(r.gics) + '</td>' +
          '<td>' + (cur ? '<span class="' + cls(parseFloat(cur.pct)) + '">' + fmt(cur.px, 2) + '</span>' : (r.price ? fmt(r.price, 2) : '—')) + '</td>' +
          '<td><b>' + fmt(yi(r.v), 2) + '</b></td><td>' + fmt(r.share, 2) + '%</td><td>' + fmt(r.s, 1) + '</td><td>' + r.n + '</td>' +
          '<td>' + pctSpan(yi(r.dv), 2) + '</td><td>' + pctSpan(yi(r.tradeDv), 2) + '</td><td>' + (r.dn === 0 ? '—' : pctSpan(r.dn, 0)) + '</td></tr>'
      };
    });
    paintTable('stockTable', 'stkMore', head, items, 'stk');
    $('stockTable').querySelectorAll('th.s').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = this.getAttribute('data-k');
        if (stkSort.k === k) stkSort.d *= -1; else { stkSort.k = k; stkSort.d = (k === 'code' || k === 'name' || k === 'gics') ? 1 : -1; }
        renderStocks();
      });
    });
  }

  /* ---------- 行情即时刷新 + 云端 Actions 触发 ---------- */
  function txPrefix(c) {
    if (D.stocks[c] && D.stocks[c].hk) return 'hk' + c;
    if (/^(4|8|92)/.test(c)) return 'bj' + c;
    if (/^[659]/.test(c)) return 'sh' + c;
    return 'sz' + c;
  }
  function jsonpQuotes(codes, done) {
    var todo = codes.slice(0, 300); if (!todo.length) { done(); return; }
    var old = $('__q'); if (old && old.parentNode) old.parentNode.removeChild(old);
    var sc = document.createElement('script'); sc.id = '__q'; sc.charset = 'gbk';
    sc.src = 'https://qt.gtimg.cn/q=' + todo.map(txPrefix).join(',') + '&t=' + Date.now();
    sc.onload = function () {
      todo.forEach(function (c) {
        var raw = window['v_' + txPrefix(c)]; if (!raw) return;
        var f = raw.split('~'); if (f.length < 30) return;
        var px = parseFloat(f[3]), prev = parseFloat(f[4]);
        if (!isNaN(px) && px > 0) LIVE[c] = { px: px, pct: (!isNaN(prev) && prev) ? (px - prev) / prev * 100 : 0, t: f[30] || '' };
      });
      setTimeout(function () { if (sc.parentNode) sc.parentNode.removeChild(sc); done(); }, 25);
    };
    sc.onerror = function () { if (sc.parentNode) sc.parentNode.removeChild(sc); done(); };
    document.body.appendChild(sc);
  }
  function updateAll() {
    var btn = $('hdUpd'); if (!btn || btn.disabled) return;
    var codes = Object.keys(AGG.stocks);
    btn.classList.add('busy'); btn.disabled = true;
    var ring = btn.querySelector('.ring'), txt = btn.querySelector('.t');
    if (ring) ring.style.display = 'inline-block';
    if (txt) txt.textContent = '刷新行情…';
    var i = 0;
    function next() {
      if (i >= codes.length) {
        btn.classList.remove('busy'); btn.disabled = false;
        if (ring) ring.style.display = 'none';
        if (txt) txt.textContent = '更新';
        if ($('stockTable')) renderStocks();
        if ($('lookupResult') && $('lookupInput') && $('lookupInput').value) doLookup($('lookupInput').value);
        if (window.WBUpdate) {
          var d = WBUpdate.dialog(
            '<b>实时行情已刷新（' + Object.keys(LIVE).length + ' / ' + codes.length + ' 只）</b>' +
            '<div style="color:var(--ink3,#5a6b7d);margin-top:4px">如需检测最新基金季报、私募股东披露并重建全量前复权数据，可点击下方触发云端更新：</div>' +
            '<div style="margin-top:10px;display:flex;justify-content:flex-end">' +
            '<button id="jjTriggerCI" style="cursor:pointer;background:#2b5f8a;color:#fff;border:0;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:600">触发云端全量更新 (GitHub Actions)</button></div>',
            18000
          );
          var tb = d.querySelector('#jjTriggerCI');
          if (tb) tb.onclick = function () {
            WBUpdate.triggerWorkflow({
              workflow: 'update-jijin.yml',
              toolKey: 'jijin',
              reportPath: './update_report.json',
              prevGen: (D.meta && D.meta.generated_at) || '',
              label: '公募季报、私募持仓与前复权行情'
            });
          };
        }
        return;
      }
      jsonpQuotes(codes.slice(i, i + 300), function () { i += 300; next(); });
    }
    next();
  }

  /* ---------- 事件绑定与启动 ---------- */
  function bind() {
    document.addEventListener('click', function (e) {
      var lnk = e.target.closest('[data-go]');
      if (lnk) { e.preventDefault(); e.stopPropagation(); goLookup(lnk.getAttribute('data-go')); return; }
      var opb = e.target.closest('[data-opfold]');
      if (opb) {
        e.stopPropagation();
        var key = opb.getAttribute('data-opfold'), st = OPSTATE[key];
        if (st) { st.open = !st.open; refreshOp(key); }
      }
    });
    if ($('attrMode')) $('attrMode').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      attrMode = b.dataset.m;
      this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
      renderIndChart();
    });
    if ($('trendMode')) $('trendMode').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      trendMode = b.dataset.m;
      this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
      renderGicsTrend();
    });
    if ($('trendTop')) $('trendTop').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      trendTop = parseInt(b.dataset.n, 10);
      this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
      renderGicsTrend();
    });
    if ($('lookupInput')) {
      $('lookupInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') doLookup(this.value); });
      if ($('lookupGo')) $('lookupGo').addEventListener('click', function () { doLookup($('lookupInput').value); });
    }
    if ($('fundSearch')) $('fundSearch').addEventListener('input', function () { fundQuery = this.value.trim(); renderFunds(); });
    if ($('fundChips')) $('fundChips').addEventListener('click', function (e) {
      var c = e.target.closest('.chip'); if (!c) return;
      this.querySelectorAll('.chip').forEach(function (x) { x.classList.toggle('on', x === c); });
      fundFilter = c.getAttribute('data-f'); renderFunds();
    });
    if ($('resetStar')) $('resetStar').addEventListener('click', function () {
      if (confirm('清除所有星标？')) { setStars({}); renderFunds(); renderSkill(); updateCounts(); }
    });
    if ($('hkSearch')) $('hkSearch').addEventListener('input', function () { hkQuery = this.value.trim(); renderHk(); });
    if ($('stockSearch')) $('stockSearch').addEventListener('input', function () { stkQuery = this.value.trim(); renderStocks(); });
    if ($('stkChips')) $('stkChips').addEventListener('click', function (e) {
      var c = e.target.closest('.chip'); if (!c) return;
      this.querySelectorAll('.chip').forEach(function (x) { x.classList.toggle('on', x === c); });
      stkFilter = c.getAttribute('data-m'); renderStocks();
    });
    if ($('stkGics')) {
      $('stkGics').innerHTML = '<option value="">全部 GICS 行业</option>' + Object.keys(AGG.gics).sort().map(function (g) { return '<option value="' + esc(g) + '">' + esc(g) + '</option>'; }).join('');
      $('stkGics').addEventListener('change', function () { stkGics = this.value; renderStocks(); });
    }
    if ($('hdUpd')) $('hdUpd').addEventListener('click', updateAll);
    window.addEventListener('resize', resizeCharts);
    window.addEventListener('hkdesk:colormode', function () {
      renderSectorBarAndPie(); renderIndChart(); renderTopTables(); renderConsensusAndStyle();
      if ($('lkChart') && $('lookupInput') && $('lookupInput').value) doLookup($('lookupInput').value);
    });
  }

  compute();
  seedSkillStars();
  if (window.WBUpdate) WBUpdate.showStoredReport('jijin', function (u) { return !!stars()[u.code]; });
  var pick = '';
  try { pick = localStorage.getItem('hkdesk.jj.lookup') || ''; if (pick) localStorage.removeItem('hkdesk.jj.lookup'); } catch (e) {}
  renderKpis();
  renderSectorBarAndPie();
  renderIndChart();
  renderGicsTrend();
  renderSkill();
  renderTopTables();
  renderAccum();
  renderConsensusAndStyle();
  renderFunds();
  renderStocks();
  renderHk();
  renderHot();
  if (pick && $('lookupInput')) { $('lookupInput').value = pick; doLookup(pick); }
  bind();
})();
