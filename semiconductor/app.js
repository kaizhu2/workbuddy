/* ============================================================
 * 板块研究终端 · 通用渲染引擎 (Sector Research Engine)
 * 数据驱动：读取 window.SECTOR_DATA，渲染 tab / hero / kpi / 视图 / 图表 / 表格 / 观点
 * 三个板块站点（互联网 / 半导体 / 医药）共用同一份引擎，各自注入 data/sector_data.js
 * 视觉语言与 HK Research Desk · 汽车销量分析保持一致
 * ============================================================ */
(function () {
  'use strict';
  var D = window.SECTOR_DATA;
  if (!D) { document.getElementById('view').innerHTML = '<p style="padding:40px">数据未加载。</p>'; return; }

  /* ---------- 工具 ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fx(n, d) { if (n == null || isNaN(n)) return '—'; return Number(n).toFixed(d == null ? 1 : d); }
  function pct(n, d) { if (n == null || isNaN(n)) return '—'; return (n > 0 ? '+' : '') + Number(n).toFixed(d == null ? 1 : d) + '%'; }
  function colOf(v) { return v > 0 ? 'up' : (v < 0 ? 'down' : ''); }
  function cls(v) { return v > 0 ? 'up' : (v < 0 ? 'down' : 'flat'); }

  /* ---------- 顶栏导航 ---------- */
  function renderNav() {
    var nav = $('#nav'); if (!nav) return;
    nav.innerHTML = D.tabs.map(function (t, i) {
      return '<a href="#' + t.id + '" data-tab="' + t.id + '"' + (i === 0 ? ' class="on"' : '') + '>' + esc(t.label) + '</a>';
    }).join('');
    $('.logo span').textContent = D.meta.name;
    if ($('#hdmeta')) $('#hdmeta').innerHTML = '<b>' + esc(D.meta.en) + '</b> · 数据截至 ' + esc(D.meta.asof) + ' · 更新 ' + esc(D.meta.updated);
    document.title = D.meta.name + ' · ' + D.meta.en;
    var desc = $('meta[name=description]'); if (desc) desc.content = D.meta.desc || '';
    renderFooter();
  }

  function renderFooter() {
    var f = $('footer'); if (!f) return;
    var m = D.meta;
    $('.fhd', f).textContent = m.name + ' · ' + m.en;
    var html = '';
    html += '<p>' + (m.footerIntro || (m.name + '板块研究子终端，聚焦' + m.name + '产业链的公司基本面、景气周期、估值与资金结构。')) + '</p>';
    if (m.sources && m.sources.length) {
      html += '<p><b>数据来源：</b>' + m.sources.map(function (s) {
        return s.url ? '<a href="' + s.url + '" target="_blank" rel="noopener">' + esc(s.name) + '</a>' + (s.note ? '（' + esc(s.note) + '）' : '') : esc(s.name);
      }).join('、') + '。</p>';
    }
    html += '<p><b>更新机制：</b>' + esc(m.updateNote || '数据由公开来源整理，示例区间用于研究框架演示；生产环境建议接入实时数据源与增量更新脚本。') + '</p>';
    if (m.quoteNote) html += '<p><b>行情口径：</b>' + esc(m.quoteNote) + '</p>';
    html += '<p><b>配色口径：</b><span class="up">涨为红</span>、<span class="down">跌为绿</span>（A 股习惯）；折线/色点为区分色，不代表涨跌。' + (m.colorNote || '') + '</p>';
    html += '<p>本站是 <a href="../index.html">港股研究终端 HK Research Desk</a> 的子终端，视觉与 <a href="../auto/">汽车销量分析</a> 一致。' + esc(m.disclaimer || '数据仅供研究参考，不构成投资建议。') + '</p>';
    f.innerHTML = '<div class="fhd">' + esc(m.name) + ' · ' + esc(m.en) + '</div>' + html;
  }

  /* ---------- KPI ---------- */
  function kpiHTML(items) {
    return '<div class="kpis">' + items.map(function (k) {
      var v = k.value;
      if (k.pct != null) v = '<span class="' + cls(k.pct) + '">' + pct(k.pct, k.digits) + '</span>';
      else if (k.num != null) v = '<span class="num">' + fx(k.num, k.digits) + '</span>' + (k.unit ? '<span class="u">' + esc(k.unit) + '</span>' : '');
      return '<div class="kpi"><div class="k-l">' + esc(k.label) + '</div><div class="k-v">' + (k.raw || v) + '</div>' + (k.sub ? '<div class="k-s">' + esc(k.sub) + '</div>' : '') + '</div>';
    }).join('') + '</div>';
  }

  /* ---------- 市场观点 ---------- */
  function viewpointHTML(b) {
    return '<div class="card viewpoint"><div class="vp-h"><span class="vp-tag">' + esc(b.tag || '市场观点') + '</span><span class="vp-sub">' + esc(b.sub || '') + '</span></div>'
      + '<div class="vp-body">' + (b.items || []).map(function (it) {
        return '<div class="vp-row"><span class="vp-k">' + esc(it.tag) + '</span><span class="vp-v">' + (it.html || esc(it.text || '')) + '</span></div>';
      }).join('') + '</div></div>';
  }

  /* ---------- 数据表 ---------- */
  function theadHTML(cols, sortable) {
    return '<thead><tr>' + cols.map(function (c, i) {
      return '<th class="' + (c.align === 'left' ? 'tl' : 'tr') + (sortable && c.key ? ' sortable' : '') + '" data-key="' + esc(c.key || '') + '" data-i="' + i + '">' + esc(c.label) + (c.unit ? '<span class="th-u">' + esc(c.unit) + '</span>' : '') + '</th>';
    }).join('') + '</tr></thead>';
  }
  function tbodyHTML(cols, rows, b) {
    var h = '<tbody>';
    var rtypes = (b && b.rowTypes) || {}, rkey = (b && b.rowKey) || 'co';
    rows.forEach(function (r) {
      var rt = rtypes[String(r[rkey] == null ? '' : r[rkey])] || '';
      h += '<tr' + (rt ? ' class="tr-' + rt + '"' : '') + '>' + cols.map(function (c) {
        var v = r[c.key], cell = '';
        // 行级格式覆盖：rowTypes 标记为 pct 的行（如「合计同比增速%」）按百分比渲染
        var ct = (rt === 'pct' && typeof v === 'number' && !c.type) ? 'pct' : c.type;
        if (ct === 'bar') {
          var w = Math.max(0, Math.min(100, Math.abs(v) / (c.max || 100) * 100));
          cell = '<span class="barwrap"><i class="fbar ' + (c.color || '') + '" style="width:' + w + '%"></i><em>' + fx(v, c.digits) + (c.unit ? esc(c.unit) : '') + '</em></span>';
        } else if (ct === 'pct') {
          cell = '<span class="' + cls(v) + '">' + pct(v, c.digits) + '</span>';
        } else if (ct === 'heat') {
          if (v == null || isNaN(v)) cell = '<span class="heatcell heat-na">—</span>';
          else {
            var hc = v > 0 ? 'heat-up' : (v < 0 ? 'heat-down' : 'heat-flat');
            cell = '<span class="heatcell ' + hc + '">' + (v > 0 ? '+' : '') + fx(v, c.digits) + '%</span>';
          }
        } else if (ct === 'tag') {
          cell = '<span class="pill ' + (r[c.tone] || '') + '">' + esc(v) + '</span>';
        } else if (ct === 'rank') {
          cell = '<span class="rank">' + esc(v) + '</span>';
        } else {
          cell = (v == null ? '—' : (typeof v === 'number' ? fx(v, c.digits) : esc(v))) + (c.unit && typeof v === 'number' ? '<span class="cell-u">' + esc(c.unit) + '</span>' : '');
        }
        // 低基数标记：营收/增速类异常值提示
        if (r.lowbase && /revg|增速|YoY|超预期|m1|m3|m6|ytd|w52/.test(c.key || '')) {
          cell += '<span class="lb-mark" title="低基数效应：基数极低导致增速畸高，非可持续">低基数</span>';
        }
        var dv = (typeof v === 'number') ? ' data-v="' + v + '"' : '';
        return '<td class="' + (c.align === 'left' ? 'tl' : 'tr') + '"' + dv + '>' + cell + '</td>';
      }).join('') + '</tr>';
    });
    return h + '</tbody>';
  }

  function tableHTML(b) {
    var cols = b.columns || [], rows = b.rows || [];
    var sortable = b.sortable !== false;
    var filterBar = '';
    if (b.filterKey) {
      var vals = [], seen = {};
      rows.forEach(function (r) { var v = r[b.filterKey]; if (v && !seen[v]) { seen[v] = 1; vals.push(v); } });
      filterBar = '<div class="tbl-filter" data-fkey="' + esc(b.filterKey) + '">'
        + '<div class="tf-pills"><button type="button" class="tf-pill on" data-fv="">全部 (' + rows.length + ')</button>'
        + vals.map(function (v) {
            var cnt = rows.filter(function (r) { return r[b.filterKey] === v; }).length;
            return '<button type="button" class="tf-pill" data-fv="' + esc(v) + '">' + esc(v) + ' (' + cnt + ')</button>';
          }).join('')
        + '</div><input type="search" class="tf-search" placeholder="搜索代码 / 公司 / 细分..."></div>';
    }
    return '<div class="card tablecard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '数据表') + '</div>' + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + (b.csv !== false ? '<button class="csvbtn btn-mini" type="button">导出 CSV</button>' : '') + '</div>'
      + filterBar
      + '<div class="t-scroll"><table class="dtable">' + theadHTML(cols, sortable) + tbodyHTML(cols, rows, b) + '</table></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  function bindTableFilters() {
    document.querySelectorAll('.tbl-filter').forEach(function (bar) {
      var card = bar.closest('.tablecard'); if (!card) return;
      var fkey = bar.getAttribute('data-fkey');
      var ths = card.querySelectorAll('thead th');
      var colIdx = -1;
      for (var i = 0; i < ths.length; i++) if (ths[i].getAttribute('data-key') === fkey) { colIdx = i; break; }
      var curVal = '';
      var input = bar.querySelector('.tf-search');
      function apply() {
        var q = (input ? input.value : '').trim().toLowerCase();
        card.querySelectorAll('tbody tr').forEach(function (tr) {
          var okF = !curVal || (colIdx >= 0 && tr.children[colIdx] && tr.children[colIdx].innerText.trim() === curVal);
          var okQ = !q || tr.innerText.toLowerCase().indexOf(q) >= 0;
          tr.style.display = (okF && okQ) ? '' : 'none';
        });
      }
      bar.querySelectorAll('.tf-pill').forEach(function (btn) {
        btn.onclick = function () {
          bar.querySelectorAll('.tf-pill').forEach(function (x) { x.classList.toggle('on', x === btn); });
          curVal = btn.getAttribute('data-fv') || '';
          apply();
        };
      });
      if (input) input.addEventListener('input', apply);
    });
  }

  /* ---------- v3.0 多空配对交易卡 ---------- */
  function paircardsHTML(b) {
    var cards = (b.pairs || []).map(function (p) {
      var sp3 = p.spread_3m != null ? '<span class="' + cls(p.spread_3m) + '">' + pct(p.spread_3m, 1) + '</span>' : '—';
      var z60 = p.z60 != null ? (p.z60 > 0 ? '+' : '') + Number(p.z60).toFixed(2) + 'σ' : '—';
      return '<div class="pc-card">'
        + '<div class="pc-top"><span class="pc-kind">' + esc(p.kind || '') + '</span><span class="pc-time ' + esc(p.timing_tone || '') + '">' + esc(p.timing || '') + '</span></div>'
        + '<div class="pc-legs">'
        + '<div class="pc-leg long"><div class="pc-leg-tag">LONG 多头 · 权重 ' + Math.round((p.w_l || 0.5) * 100) + '%</div>'
        + '<div class="pc-leg-nm">' + esc(p.long_name) + '<code>' + esc(p.long_code) + '</code></div>'
        + '<div class="pc-leg-m">PE ' + fx(p.long_fpe, 1) + '× · GM ' + fx(p.long_gm, 1) + '%<br>30D修正 ' + esc(p.long_rev30 || '—') + ' · β ' + fx(p.beta_l, 2) + '</div></div>'
        + '<div class="pc-vs">VS</div>'
        + '<div class="pc-leg short"><div class="pc-leg-tag">SHORT 空头 · 权重 ' + Math.round((p.w_s || 0.5) * 100) + '%</div>'
        + '<div class="pc-leg-nm">' + esc(p.short_name) + '<code>' + esc(p.short_code) + '</code></div>'
        + '<div class="pc-leg-m">PE ' + fx(p.short_fpe, 1) + '× · GM ' + fx(p.short_gm, 1) + '%<br>30D修正 ' + esc(p.short_rev30 || '—') + ' · β ' + fx(p.beta_s, 2) + '</div></div>'
        + '</div>'
        + '<div class="pc-quant">'
        + '<div class="pc-q"><span>1年相关性 ρ</span><b>' + fx(p.corr_1y, 2) + '</b></div>'
        + '<div class="pc-q"><span>60D价差 Z值</span><b>' + z60 + '</b></div>'
        + '<div class="pc-q"><span>近3月Beta中性收益</span><b>' + sp3 + '</b></div>'
        + '<div class="pc-q"><span>毛利差 ΔGM</span><b>' + (p.delta_gm > 0 ? '+' : '') + fx(p.delta_gm, 1) + 'pp</b></div>'
        + '</div>'
        + '<div class="pc-notes">'
        + '<div><b>核心逻辑：</b>' + esc(p.thesis || '') + '</div>'
        + '<div><b>催化剂：</b>' + esc(p.catalyst || '') + '</div>'
        + '<div><b>证伪止损：</b>' + esc(p.stop_loss || '') + '</div>'
        + '</div></div>';
    }).join('');
    return '<div class="card paircards"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '板块多空配对') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="pc-grid">' + cards + '</div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* 年度切换表：先选 calendar year，再展示该年度估值/收入/增速 */
  function yeartableHTML(b) {
    var years = b.years || [];
    if (!years.length) return '';
    var h = '<div class="card tablecard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      + '<div class="yt-tabs">' + years.map(function (y, i) {
        return '<button class="yt-tab' + (i === 0 ? ' on' : '') + '" type="button" data-y="' + esc(y.key) + '">' + esc(y.label) + '</button>';
      }).join('') + '</div>';
    years.forEach(function (y, i) {
      var cols = y.columns || [], rows = y.rows || [];
      h += '<div class="yt-pane' + (i === 0 ? ' on' : '') + '" data-y="' + esc(y.key) + '">'
        + '<div class="t-scroll"><table class="dtable">' + theadHTML(cols, true) + tbodyHTML(cols, rows, y) + '</table></div>'
        + (y.note ? '<div class="tc-note">' + y.note + '</div>' : '') + '</div>';
    });
    if (b.note) h += '<div class="tc-note yt-note">' + b.note + '</div>';
    return h + '</div>';
  }

  function bindYearTable(card) {
    var tabs = card.querySelectorAll('.yt-tab'), panes = card.querySelectorAll('.yt-pane');
    Array.prototype.forEach.call(tabs, function (t) {
      t.onclick = function () {
        var y = t.getAttribute('data-y');
        Array.prototype.forEach.call(tabs, function (x) { x.classList.toggle('on', x === t); });
        Array.prototype.forEach.call(panes, function (p) { p.classList.toggle('on', p.getAttribute('data-y') === y); });
      };
    });
  }

  /* ---------- 图表 ---------- */
  var chartRegs = [];
  var myCharts = [];
  function chartHTML(b) {
    var id = 'ec-' + b.id;
    var h = '<div class="card chartcard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>' + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      + '<div class="ec" id="' + id + '" style="height:' + (b.height || 340) + 'px"></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    chartRegs.push({ id: b.id, cfg: b, el: id });
    return h;
  }

  /* 多指标切换图：点击标签在 NTM PE / PS / PB 之间切换 */
  function multichartHTML(b) {
    var id = 'ec-' + b.id;
    var tabs = b.tabs || [];
    var first = tabs.length ? tabs[0].key : null;
    var h = '<div class="card chartcard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      + '<div class="yt-tabs">' + tabs.map(function (t, i) {
        return '<button class="yt-tab' + (i === 0 ? ' on' : '') + '" type="button" data-k="' + esc(t.key) + '">' + esc(t.label) + '</button>';
      }).join('') + '</div>'
      + '<div class="ec" id="' + id + '" style="height:' + (b.height || 340) + 'px"></div>'
      + '<div class="tc-note mc-note">' + ((b.charts[first] || {}).note || b.note || '') + '</div></div>';
    chartRegs.push({ id: b.id, cfg: b, el: id, multi: true, first: first });
    return h;
  }

  /* 双层标签图：行标签(CY年) × 列标签(收入/EPS)，切换图表 + 数据表 */
  function dualtabHTML(b) {
    var id = 'ec-' + b.id;
    var rows = b.rowTabs || [], cols = b.colTabs || [];
    var firstKey = rows[0].key + '|' + cols[0].key;
    var h = '<div class="card chartcard dualtab"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      + '<div class="dt-tabs-row"><span class="dt-lb">年度</span><div class="yt-tabs dt-row">' + rows.map(function (t, i) {
        return '<button class="yt-tab' + (i === 0 ? ' on' : '') + '" type="button" data-row="' + esc(t.key) + '">' + esc(t.label) + '</button>'; }).join('') + '</div></div>'
      + '<div class="dt-tabs-row"><span class="dt-lb">指标</span><div class="yt-tabs dt-col">' + cols.map(function (t, i) {
        return '<button class="yt-tab' + (i === 0 ? ' on' : '') + '" type="button" data-col="' + esc(t.key) + '">' + esc(t.label) + '</button>'; }).join('') + '</div></div>'
      + '<div class="ec" id="' + id + '" style="height:' + (b.height || 380) + 'px"></div>'
      + '<div class="t-scroll dt-table-wrap"></div>'
      + '<div class="tc-note dt-note">' + ((b.views[firstKey] || {}).note || b.note || '') + '</div></div>';
    chartRegs.push({ id: b.id, cfg: b, el: id, dual: true, first: firstKey });
    return h;
  }

  function bindDualTab(card, reg, chart) {
    var rowTabs = card.querySelectorAll('.dt-row .yt-tab'), colTabs = card.querySelectorAll('.dt-col .yt-tab');
    var tbl = card.querySelector('.dt-table-wrap'), note = card.querySelector('.dt-note');
    var cur = reg.first.split('|');
    function render() {
      var key = cur[0] + '|' + cur[1], v = (reg.cfg.views || {})[key];
      if (!v) return;
      chart.setOption(makeOption(v), true);
      if (note) note.innerHTML = v.note || reg.cfg.note || '';
      if (tbl) {
        if (v.table && v.table.columns && v.table.rows) {
          tbl.innerHTML = '<table class="dtable">' + theadHTML(v.table.columns, false) + tbodyHTML(v.table.columns, v.table.rows, v.table) + '</table>';
          tbl.style.display = '';
        } else { tbl.innerHTML = ''; tbl.style.display = 'none'; }
      }
      reg.cur = v;
    }
    Array.prototype.forEach.call(rowTabs, function (t) {
      t.onclick = function () {
        Array.prototype.forEach.call(rowTabs, function (x) { x.classList.toggle('on', x === t); });
        cur[0] = t.getAttribute('data-row'); render();
      };
    });
    Array.prototype.forEach.call(colTabs, function (t) {
      t.onclick = function () {
        Array.prototype.forEach.call(colTabs, function (x) { x.classList.toggle('on', x === t); });
        cur[1] = t.getAttribute('data-col'); render();
      };
    });
    reg.cur = (reg.cfg.views || {})[reg.first];
    render();
  }

  function bindMultiChart(card, reg, chart) {
    var tabs = card.querySelectorAll('.yt-tab'), note = card.querySelector('.mc-note');
    Array.prototype.forEach.call(tabs, function (t) {
      t.onclick = function () {
        var k = t.getAttribute('data-k'), cfg = (reg.cfg.charts || {})[k];
        if (!cfg) return;
        Array.prototype.forEach.call(tabs, function (x) { x.classList.toggle('on', x === t); });
        chart.setOption(makeOption(cfg), true);
        if (note) note.innerHTML = cfg.note || reg.cfg.note || '';
        reg.cur = cfg;
      };
    });
    reg.cur = (reg.cfg.charts || {})[reg.first];
  }

  function makeOption(cfg) {
    var C = window.EC;
    var series = (cfg.series || []).map(function (s) {
      var o = { name: s.name, type: s.type || 'line', data: s.data, smooth: s.smooth != null ? s.smooth : true,
        symbol: 'circle', symbolSize: s.symbolSize || 5, lineStyle: { width: s.width || 2 }, itemStyle: { color: s.color } };
      if (s.dash) { o.lineStyle.type = 'dashed'; }
      if (s.connectNulls != null) { o.connectNulls = s.connectNulls; }
      if (s.area) { o.areaStyle = { opacity: s.area }; }
      if (s.yAxisIndex) o.yAxisIndex = s.yAxisIndex;
      if (s.barWidth) o.barWidth = s.barWidth;
      if (s.stack) o.stack = s.stack;
      if (s.type === 'bar' && s.colorBySign) {
        var a = s.signAlpha != null ? s.signAlpha : 1;
        var pos = a >= 1 ? '#c8322b' : 'rgba(200,50,43,' + a + ')';
        var neg = a >= 1 ? '#1f8a5f' : 'rgba(31,138,95,' + a + ')';
        o.itemStyle = { color: function (p) { return (p.value != null && p.value >= 0) ? pos : neg; } };
      }
      return o;
    });
    var yAxes = cfg.yAxes || [{ type: 'value', name: cfg.yName || '', axisLabel: { formatter: cfg.yFmt || null } }];
    // 右轴单位已写在对应系列名里（如「同比增速%」「预测PE×」），再画轴名会与图例在右上角重叠，故右轴不显示轴名
    yAxes = yAxes.map(function (y, i) { return Object.assign({ type: 'value', splitLine: { lineStyle: { color: '#f0f2f5' } }, axisLabel: { color: '#6b7580', fontSize: 10, formatter: y.formatter || cfg.yFmt || null }, axisLine: { show: false }, axisTick: { show: false }, name: i > 0 ? '' : (y.name || ''), nameTextStyle: { color: '#9aa3ad', fontSize: 10, padding: [0, 0, 4, 0] } }, y, i > 0 ? { name: '' } : {}); });
    var legendRight = 0;
    return {
      animationDuration: 600,
      grid: { left: cfg.gridLeft || 52, right: cfg.gridRight || 52, top: cfg.gridTop || 34, bottom: cfg.gridBottom || 44 },
      tooltip: C.tipAxis(cfg.tipFmt),
      legend: { top: 0, right: legendRight, itemWidth: 14, itemHeight: 2, itemGap: 10, textStyle: { color: '#6b7580', fontSize: 10.5 }, data: (cfg.series || []).map(function (s) { return s.name; }) },
      xAxis: Object.assign({ type: 'category', boundaryGap: cfg.boundaryGap != null ? cfg.boundaryGap : false, data: cfg.x }, { axisLine: { show: false }, axisTick: { show: false }, axisLabel: Object.assign({ color: '#6b7580', fontSize: 10 }, cfg.xLabel || {}), splitLine: { show: false } }),
      yAxis: yAxes,
      series: series
    };
  }

  function initCharts() {
    var C = window.EC; if (!window.echarts || !C) return;
    chartRegs.forEach(function (r) {
      var el = document.getElementById(r.el); if (!el) return;
      try {
        var c = echarts.init(el, null, { renderer: 'canvas' });
        var cfg0 = r.dual ? (r.cfg.views || {})[r.first] : (r.multi ? (r.cfg.charts || {})[r.first] : r.cfg);
        c.setOption(makeOption(cfg0));
        myCharts.push(c);
        var card = el.closest('.card');
        if (r.dual) {
          bindDualTab(card, r, c);
          if (card) { var btnD = card.querySelector('.csvbtn'); if (btnD) btnD.onclick = function (e) { e.stopPropagation(); var v = r.cur || {}; C.downloadCSV((r.cfg.csvName || r.id) + '.csv', v.csv || [['series', 'value']]); }; }
        } else if (r.multi) {
          bindMultiChart(card, r, c);
        } else if (card) {
          var btn = card.querySelector('.csvbtn'); if (btn) btn.onclick = function (e) { e.stopPropagation(); C.downloadCSV((r.cfg.csvName || r.id) + '.csv', r.cfg.csv || [['series', 'value']]); };
        }
      } catch (e) { console.error('chart ' + r.id, e); }
    });
  }

  /* ---------- 文本块 ---------- */
  function proseHTML(b) { return '<div class="card prose"><div class="tc-title">' + esc(b.title || '') + '</div>' + (b.html || '') + '</div>'; }

  /* ---------- 数据来源条 ---------- */
  function sourcebarHTML(b) {
    var lvMap = { free:['公开源','lv-free'], proxy:['辅助口径','lv-proxy'], pay:['付费未接入','lv-pay'], judge:['研究判断','lv-judge'] };
    var items = (b.items || []).map(function (it) {
      var lv = lvMap[it.level] || lvMap.free;
      return '<div class="sb-item"><div class="sb-l">' + esc(it.label) + '</div>'
        + '<div class="sb-src">' + esc(it.src) + '</div>'
        + '<div class="sb-meta"><span class="lv ' + lv[1] + '">' + lv[0] + '</span><span class="sb-date">' + esc(it.date || '') + '</span></div></div>';
    }).join('');
    return '<div class="card sourcebar"><div class="tc-title">数据来源与口径</div>'
      + '<div class="sb-grid">' + items + '</div>'
      + '<div class="tc-note">标注说明：<span class="lv lv-free">公开源</span> 直接采自公开可核查数据；<span class="lv lv-proxy">辅助口径</span> 为公开可得的相关指标，非精确预测值；<span class="lv lv-judge">研究判断</span> 为逻辑推演或机构预测，非事实数据。</div></div>';
  }

  /* ---------- 产业链图谱 ---------- */
  function chainmapHTML(b) {
    var segs = (b.segments || []).map(function (s) {
      var subs = (s.subs || []).map(function (u) {
        return '<div class="cm-sub"><div class="cm-subname">' + esc(u.name) + '</div>'
          + '<div class="cm-lead"><span>全球</span>' + esc(u.global) + '</div>'
          + '<div class="cm-lead"><span>国内</span>' + esc(u.cn) + '</div>'
          + '<div class="cm-rate">' + esc(u.rate) + '</div>'
          + (u.note ? '<div class="cm-note">' + esc(u.note) + '</div>' : '') + '</div>';
      }).join('');
      return '<div class="cm-seg"><div class="cm-hd" style="border-color:' + (s.color || '#2b5f8a') + '"><i style="background:' + (s.color || '#2b5f8a') + '"></i>' + esc(s.name) + '</div>'
        + '<div class="cm-body">' + subs + '</div></div>';
    }).join('');
    return '<div class="card chainmap"><div class="tc-title">产业链环节 · 全球龙头与国内代表公司</div>'
      + '<div class="cm-grid">' + segs + '</div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 周期仪表盘 ---------- */
  function cyclegaugeHTML(b) {
    var labels = b.labels || [], n = labels.length || 4;
    var pos = Math.max(0, Math.min(n - 1, b.position || 0));
    var dots = labels.map(function (l, i) {
      var on = i === pos ? ' on' : '';
      return '<div class="cg-node' + on + '"><i></i><span>' + esc(l) + '</span></div>';
    }).join('');
    var sigs = (b.signals || []).map(function (s) {
      var d = s.dir === 'up' ? 'up' : (s.dir === 'down' ? 'down' : 'flat');
      var ar = s.dir === 'up' ? '▲' : (s.dir === 'down' ? '▼' : '—');
      return '<div class="cg-sig"><span class="cg-sn">' + esc(s.name) + '</span>'
        + '<span class="cg-sv ' + d + '">' + ar + ' ' + esc(s.value) + '</span>'
        + '<span class="cg-ss">' + esc(s.src) + '</span></div>';
    }).join('');
    return '<div class="card cyclegauge"><div class="tc-h"><div><div class="tc-title">景气周期定位仪</div>'
      + '<div class="tc-sub">领先指标综合判断 · 截至 ' + esc(b.asof || '') + '</div></div>'
      + '<div class="cg-score">周期温度 <b style="color:' + (b.color || '#c8322b') + '">' + (b.score || 0) + '</b><small>/100</small></div></div>'
      + '<div class="cg-track"><div class="cg-line"><i style="width:' + Math.round((pos + 0.5) / n * 100) + '%;background:' + (b.color || '#c8322b') + '"></i></div>'
      + '<div class="cg-nodes">' + dots + '</div></div>'
      + '<div class="cg-sigs"><div class="cg-sigs-hd">领先/同步指标（真实数据）</div>' + sigs + '</div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 事件时间轴 ---------- */
  function timelineHTML(b) {
    var evs = (b.events || []).map(function (e) {
      return '<div class="tl-item"><div class="tl-date">' + esc(e.date) + '</div>'
        + '<div class="tl-body"><div class="tl-t">' + esc(e.title) + '<span class="pill ' + (e.tone || '') + '">' + esc(e.dir || '') + '</span></div>'
        + '<div class="tl-m"><b>相关：</b>' + esc(e.who || '') + ' ｜ <b>影响：</b>' + esc(e.impact || '') + '</div>'
        + (e.src ? '<div class="tl-src">来源：' + esc(e.src) + '</div>' : '') + '</div></div>';
    }).join('');
    return '<div class="card timeline"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '事件时间轴') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="tl-list">' + evs + '</div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 证伪清单 ---------- */
  function falsifyHTML(b) {
    var rows = (b.items || []).map(function (it) {
      var st = it.status || '';
      var stCls = st.indexOf('未触发') >= 0 ? 'fs-ok' : (st.indexOf('关注') >= 0 ? 'fs-warn' : 'fs-ok');
      return '<tr><td class="tl">' + esc(it.sig) + '</td><td>' + esc(it.now) + '</td><td>' + esc(it.threshold) + '</td>'
        + '<td><span class="fs-badge ' + stCls + '">' + esc(st) + '</span></td><td class="tl fs-src">' + esc(it.src || '') + '</td></tr>';
    }).join('');
    return '<div class="card tablecard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '证伪清单') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="t-scroll"><table class="dtable"><thead><tr><th class="tl">证伪信号</th><th>当前值</th><th>触发阈值</th><th>状态</th><th class="tl">来源</th></tr></thead>'
      + '<tbody>' + rows + '</tbody></table></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 来源分级说明卡（A/B/C + 标记体系，来自美股硬件框架） ---------- */
  function gradeboxHTML(b) {
    var gmap = { A:['gb-a','一手'], B:['gb-b','二手'], C:['gb-c','推演/线索'] };
    var grades = (b.grades || []).map(function (g) {
      var m = gmap[g.level] || gmap.C;
      return '<div class="gb-item ' + m[0] + '"><div class="gb-hd"><span class="gb-lv">' + esc(g.level) + '</span><b>' + esc(g.name) + '</b><span class="gb-tag">' + m[1] + '</span></div>'
        + '<div class="gb-desc">' + esc(g.desc) + '</div><div class="gb-ex">例：' + esc(g.ex || '') + '</div></div>';
    }).join('');
    var marks = (b.marks || []).map(function (m) {
      return '<div class="gb-mark"><span class="mk mk-' + (m.k || 'p') + '">' + esc(m.t) + '</span><span>' + esc(m.d) + '</span></div>';
    }).join('');
    return '<div class="card gradebox"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '来源可靠度分级与标记体系') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="gb-grid">' + grades + '</div>'
      + (marks ? '<div class="gb-marks"><div class="gb-marks-hd">标记体系（每个关键数字都要带标记）</div><div class="gb-mark-grid">' + marks + '</div></div>' : '')
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 传导链（终局分层：从 token 需求到利润池） ---------- */
  function flowchainHTML(b) {
    var nodes = (b.nodes || []).map(function (n, i) {
      var role = n.role === 'kpi' ? '<span class="fc-role kpi">KPI变量</span>' : (n.role === 'acc' ? '<span class="fc-role acc">配件</span>' : '');
      return '<div class="fc-node"><div class="fc-nhead"><span class="fc-idx">' + (i + 1) + '</span><b>' + esc(n.name) + '</b>' + role + '</div>'
        + '<div class="fc-body">' + esc(n.desc) + '</div>'
        + (n.data ? '<div class="fc-data">' + esc(n.data) + '</div>' : '')
        + (n.src ? '<div class="fc-src">' + esc(n.src) + '</div>' : '') + '</div>'
        + (i < (b.nodes || []).length - 1 ? '<div class="fc-arrow">→</div>' : '');
    }).join('');
    return '<div class="card flowchain"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '传导链') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="fc-track">' + nodes + '</div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 周期削弱度评分卡（分项评分 + 证据/反证/观察） ---------- */
  function scorecardHTML(b) {
    var max = b.max || 4;
    var rows = (b.items || []).map(function (it) {
      var dots = '';
      var seg = 8; // 每格 = max/8，可表达 0.5 步进
      for (var i = 1; i <= seg; i++) { var on = it.score >= (i / seg) * max - 0.001; dots += '<i class="' + (on ? 'on' : '') + '"></i>'; }
      return '<div class="sc-row"><div class="sc-l"><div class="sc-name">' + esc(it.name) + '</div>'
        + '<div class="sc-dots">' + dots + '</div><div class="sc-score">' + it.score + '/' + max + '</div></div>'
        + '<div class="sc-ev"><div><span class="sc-k ok">证据</span>' + esc(it.evidence || '') + '</div>'
        + '<div><span class="sc-k no">反证</span>' + esc(it.counter || '') + '</div>'
        + '<div><span class="sc-k ob">观察</span>' + esc(it.observe || '') + '</div></div></div>';
    }).join('');
    return '<div class="card scorecard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '评分卡') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + (b.total != null ? '<div class="cg-score">合计 <b>' + b.total + '</b><small>/' + ((b.items || []).length * max) + '</small></div>' : '') + '</div>'
      + '<div class="sc-list">' + rows + '</div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 订单质量阶梯（5 级） ---------- */
  function ladderHTML(b) {
    var lv = (b.levels || []).map(function (l, i) {
      return '<div class="ld-step"><div class="ld-num">' + (i + 1) + '</div>'
        + '<div class="ld-main"><div class="ld-name">' + esc(l.name) + '<span class="ld-flag ' + (l.tone || '') + '">' + esc(l.flag || '') + '</span></div>'
        + '<div class="ld-desc">' + esc(l.desc) + '</div><div class="ld-ex">' + esc(l.ex || '') + '</div></div></div>';
    }).join('');
    return '<div class="card ladder"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '订单质量阶梯') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="ld-list">' + lv + '</div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 板块核心观点（总览置顶） ---------- */
  function thesisHTML(b) {
    var pts = (b.points || []).map(function (p, i) {
      return '<div class="th-pt"><div class="th-pt-n">' + (i + 1) + '</div><div><div class="th-pt-k">' + esc(p.k) + '</div>'
        + '<div class="th-pt-v">' + (p.v || '') + '</div>' + (p.src ? '<div class="th-pt-s">' + esc(p.src) + '</div>' : '') + '</div></div>';
    }).join('');
    var cards = (b.pillars || []).map(function (p) {
      var rows = [['行业数据', p.industry], ['估值水位', p.valuation], ['股价走势', p.price]];
      return '<div class="th-card"><div class="th-card-h"><span class="th-card-n">' + esc(p.name) + '</span>'
        + '<span class="th-stance ' + esc(p.tone || '') + '">' + esc(p.stance || '') + '</span></div>'
        + '<div class="th-view">' + (p.view || '') + '</div>'
        + '<div class="th-kv">' + rows.map(function (r) {
          return '<div class="th-kv-r"><span>' + esc(r[0]) + '</span><span>' + (r[1] || '—') + '</span></div>';
        }).join('') + '</div>'
        + (p.src ? '<div class="th-card-s">' + esc(p.src) + '</div>' : '') + '</div>';
    }).join('');
    return '<div class="card thesis"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '板块核心观点') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + (b.stance ? '<span class="th-badge ' + esc(b.stanceTone || '') + '">' + esc(b.stance) + '</span>' : '') + '</div>'
      + '<div class="th-sum">' + (b.summary || '') + '</div>'
      + '<div class="th-grid">' + pts + '</div>'
      + '<div class="th-sub">四大支柱 · 分板块观点</div><div class="th-pillars">' + cards + '</div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 相关系数矩阵（C 类代理，蓝色深浅=相关强度） ---------- */
  function corrmatrixHTML(b) {
    var labels = b.labels || [], M = b.matrix || [];
    var h = '<div class="card corrmatrix"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '相关系数矩阵') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="cmx-scroll"><table class="cmx-table"><thead><tr><th></th>'
      + labels.map(function (l) { return '<th>' + esc(l) + '</th>'; }).join('') + '</tr></thead><tbody>';
    M.forEach(function (row, i) {
      h += '<tr><th>' + esc(labels[i]) + '</th>';
      row.forEach(function (v, j) {
        var alpha = (Math.abs(v) * 0.72 + 0.08).toFixed(3);
        var bg = i === j ? 'rgba(43,95,138,.30)' : 'rgba(43,95,138,' + alpha + ')';
        var fg = Math.abs(v) > 0.62 ? '#fff' : '#2b3a48';
        h += '<td style="background:' + bg + ';color:' + fg + '" title="' + esc(labels[i]) + ' ↔ ' + esc(labels[j]) + ' = ' + v + '">' + v.toFixed(2) + '</td>';
      });
      h += '</tr>';
    });
    h += '</tbody></table></div>'
      + '<div class="cmx-legend"><span class="cmx-lg" style="background:rgba(43,95,138,.10)"></span>弱相关'
      + '<span class="cmx-lg" style="background:rgba(43,95,138,.45)"></span>中相关'
      + '<span class="cmx-lg" style="background:rgba(43,95,138,.72)"></span>强相关</div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }

  /* ---------- 对冲比率计算器（Beta 中性） ---------- */
  function hedgecalcHTML(b) {
    return '<div class="card hedgecalc"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '对冲比率计算器') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="hc-grid">'
      + '<div class="hc-inputs">'
      + '<label>多头组合市值（$M）<input type="number" id="hcLong" value="100" min="1" step="1"></label>'
      + '<label>多头组合 Beta<input type="number" id="hcBetaL" value="1.40" min="0" max="4" step="0.01"></label>'
      + '<label>对冲工具 Beta（SOX put / 空头）<input type="number" id="hcBetaH" value="1.00" min="0" max="4" step="0.01"></label>'
      + '<label>目标净 Beta<input type="number" id="hcTarget" value="0.50" min="-2" max="4" step="0.01"></label>'
      + '</div>'
      + '<div class="hc-output">'
      + '<div class="hc-row"><span>所需空头市值</span><b id="hcShort">$0.0M</b></div>'
      + '<div class="hc-row"><span>对冲比率（空/多）</span><b id="hcRatio">0%</b></div>'
      + '<div class="hc-row"><span>调整后组合净 Beta</span><b id="hcNet">0.00</b></div>'
      + '<div class="hc-row hc-formula">公式：空头市值 = 多头市值 ×(多头Beta − 目标Beta) ÷ 对冲工具Beta</div>'
      + '</div></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  function bindHedgeCalc() {
    var card = document.querySelector('.hedgecalc'); if (!card) return;
    function calc() {
      var L = +$('#hcLong').value || 0, bL = +$('#hcBetaL').value || 0;
      var bH = +$('#hcBetaH').value || 0, t = +$('#hcTarget').value || 0;
      var short = bH > 0 ? L * (bL - t) / bH : 0;
      short = Math.max(0, short);
      var ratio = L > 0 ? short / L * 100 : 0;
      var net = L > 0 ? (L * bL - short * bH) / L : 0;
      $('#hcShort').textContent = '$' + short.toFixed(1) + 'M';
      $('#hcRatio').textContent = ratio.toFixed(0) + '%';
      $('#hcNet').textContent = net.toFixed(2);
    }
    card.querySelectorAll('input').forEach(function (el) { el.addEventListener('input', calc); });
    calc();
  }

  /* ---------- 单位模型：可改假设的传导链计算器 ---------- */
  function unitmodelHTML(b) {
    var ins = (b.assumptions || []).map(function (a) {
      return '<label class="um-in"><span class="um-in-l">' + esc(a.label) + '</span>'
        + '<span class="um-in-v"><b id="umv-' + esc(a.key) + '">' + a.val + '</b><i>' + esc(a.unit) + '</i></span>'
        + '<input type="range" data-k="' + esc(a.key) + '" min="' + a.min + '" max="' + a.max + '" step="' + a.step + '" value="' + a.val + '">'
        + (a.note ? '<span class="um-in-n">' + esc(a.note) + '</span>' : '') + '</label>';
    }).join('');
    var chainIds = ['chip','srv','gpu','hbm','cowos','nvda','tsmc','mu'];
    var labels = ['AI 加速芯片采购','AI 服务器台数','GPU 出货量','HBM 需求','CoWoS 月产能','NVDA 数据中心','TSMC 代工+封装','美光 HBM 营收'];
    var chain = chainIds.map(function (k, i) {
      return '<div class="um-node"><div class="um-node-n">' + (i + 1) + '</div>'
        + '<div class="um-node-l">' + labels[i] + '</div>'
        + '<div class="um-node-v" id="umn-' + k + '">—</div></div>'
        + (i < chainIds.length - 1 ? '<div class="um-arrow">›</div>' : '');
    }).join('');
    var checks = (b.anchors || []).map(function (a) {
      return '<tr><td class="tl">' + esc(a.metric) + '</td>'
        + '<td id="uma-' + esc(a.modelKey) + '">—</td>'
        + '<td>' + a.actual + '</td><td>' + esc(a.unit) + '</td>'
        + '<td id="umd-' + esc(a.modelKey) + '">—</td>'
        + '<td class="tl um-src">' + esc(a.src) + '</td></tr>';
    }).join('');
    return '<div class="card unitmodel"><div class="tc-h"><div><div class="tc-title">' + esc(b.title) + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<button class="um-reset btn-mini" type="button">复位默认</button></div>'
      + '<div class="um-grid"><div class="um-inputs"><div class="um-h">可调假设（拖动）</div>' + ins + '</div>'
      + '<div class="um-right"><div class="um-h">传导链 · 实时重算</div><div class="um-chain">' + chain + '</div>'
      + '<div class="um-split" id="umSplit"></div></div></div>'
      + '<div class="um-check"><div class="um-h">勾稽对照 · 模型值 vs 真实锚点</div>'
      + '<div class="t-scroll"><table class="dtable"><thead><tr><th class="tl">指标</th><th>模型值</th><th>真实锚点</th><th>单位</th><th>偏差</th><th class="tl">来源</th></tr></thead><tbody>' + checks + '</tbody></table></div></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  function bindUnitModel() {
    var card = document.querySelector('.unitmodel'); if (!card) return;
    var reg = null;
    D.tabs.forEach(function (t) { (t.blocks || []).forEach(function (b) { if (b.type === 'unitmodel') reg = b; }); });
    if (!reg) return;
    var A = {};
    (reg.assumptions || []).forEach(function (a) { A[a.key] = a; });
    function v(k) { return +(card.querySelector('input[data-k="' + k + '"]') || {}).value || A[k].val; }
    function calc() {
      var capex = v('capex'), chipShare = v('chipShare') / 100, nvShare = v('nvShare') / 100;
      var asp = v('asp'), hbmGB = v('hbmGB'), hbmPx = v('hbmPx'), cowosPer = v('cowosPer'), cowosPx = v('cowosPx');
      // 传导：CAPEX → 芯片采购($B) → 服务器台数(万) → GPU(万颗) → HBM(GB->$B) / CoWoS(万片/月)
      var chipB = capex * chipShare;                       // AI 加速芯片采购 $B
      var srvWan = chipB * 1e9 / (asp * 1e3 * 8 * 1e4);    // 服务器台数(万台)，假设单台8卡
      var gpuWan = srvWan * 8;                              // GPU 万颗
      var hbmGBtot = gpuWan * 1e4 * hbmGB;                  // HBM 总 GB
      var hbmB = hbmGBtot * hbmPx / 1e9;                    // HBM 采购额 $B
      var cowosWan = gpuWan / cowosPer;                     // CoWoS 晶圆(万片/年)
      var cowosMo = cowosWan / 12;                          // 万片/月
      var nvda = chipB * nvShare * 0.82;                    // NVDA 数据中心 ≈ 加速器×份额×DC占比
      var tsmc = chipB * 0.28 + cowosWan * 1e4 * cowosPx * 1e3 / 1e9;  // 代工(28%) + 封装
      var muHbm = hbmB * ((reg.hbmSplit || []).filter(function (x) { return x[0].indexOf('美光') >= 0; })[0] || [0,20])[1] / 100;
      var out = { chip:chipB, srv:srvWan, gpu:gpuWan, hbm:hbmB, cowos:cowosMo, nvda:nvda, tsmc:tsmc, mu:muHbm };
      var fmt = { chip:'$'+chipB.toFixed(0)+'B', srv:srvWan.toFixed(1)+'万台', gpu:gpuWan.toFixed(0)+'万颗',
                  hbm:'$'+hbmB.toFixed(0)+'B', cowos:cowosMo.toFixed(2)+'万片/月', nvda:'$'+nvda.toFixed(0)+'B',
                  tsmc:'$'+tsmc.toFixed(0)+'B', mu:'$'+muHbm.toFixed(1)+'B' };
      Object.keys(fmt).forEach(function (k) { var el = document.getElementById('umn-' + k); if (el) el.textContent = fmt[k]; });
      (reg.assumptions || []).forEach(function (a) { var el = document.getElementById('umv-' + a.key); if (el) el.textContent = v(a.key); });
      // 勾稽偏差
      (reg.anchors || []).forEach(function (a) {
        var m = out[a.modelKey];
        var me = document.getElementById('uma-' + a.modelKey), de = document.getElementById('umd-' + a.modelKey);
        if (me) me.textContent = (m == null ? '—' : m.toFixed(m < 20 ? 2 : 0));
        if (de && m != null && a.actual) {
          var d = (m / a.actual - 1) * 100;
          de.textContent = (d >= 0 ? '+' : '') + d.toFixed(0) + '%';
          de.className = Math.abs(d) <= 15 ? 'um-ok' : (Math.abs(d) <= 40 ? 'um-mid' : 'um-off');
        }
      });
      // HBM 三强分配
      var sp = (reg.hbmSplit || []).map(function (x) {
        return '<span>' + esc(x[0]) + ' ' + x[1] + '% → $' + (hbmB * x[1] / 100).toFixed(1) + 'B</span>';
      }).join('');
      var se = document.getElementById('umSplit');
      if (se) se.innerHTML = '<span class="um-split-l">HBM $' + hbmB.toFixed(0) + 'B 分配：</span>' + sp;
    }
    card.querySelectorAll('input').forEach(function (el) { el.addEventListener('input', calc); });
    var rb = card.querySelector('.um-reset');
    if (rb) rb.onclick = function () {
      card.querySelectorAll('input').forEach(function (el) { el.value = A[el.getAttribute('data-k')].val; });
      calc();
    };
    calc();
  }

  /* ---------- 视图渲染 ---------- */
  function renderView(tab) {
    myCharts.forEach(function (c) { try { c.dispose(); } catch (_) {} }); myCharts = [];
    chartRegs = [];
    var blocks = (tab.blocks || []).map(function (b) {
      switch (b.type) {
        case 'kpi': return kpiHTML(b.items);
        case 'viewpoint': return viewpointHTML(b);
        case 'table': return tableHTML(b);
        case 'heattable': return tableHTML(b);
        case 'yeartable': return yeartableHTML(b);
        case 'chart': return chartHTML(b);
        case 'multichart': return multichartHTML(b);
        case 'dualtab': return dualtabHTML(b);
        case 'thesis': return thesisHTML(b);
        case 'prose': return proseHTML(b);
        case 'sourcebar': return sourcebarHTML(b);
        case 'chainmap': return chainmapHTML(b);
        case 'cyclegauge': return cyclegaugeHTML(b);
        case 'timeline': return timelineHTML(b);
        case 'falsify': return falsifyHTML(b);
        case 'gradebox': return gradeboxHTML(b);
        case 'flowchain': return flowchainHTML(b);
        case 'scorecard': return scorecardHTML(b);
        case 'ladder': return ladderHTML(b);
        case 'corrmatrix': return corrmatrixHTML(b);
        case 'hedgecalc': return hedgecalcHTML(b);
        case 'unitmodel': return unitmodelHTML(b);
        case 'paircards': return paircardsHTML(b);
        case 'grid2': return '<div class="bgrid">' + (b.blocks || []).map(function (x) {
          if (x.type === 'chart') return chartHTML(x);
          if (x.type === 'multichart') return multichartHTML(x);
          if (x.type === 'yeartable') return yeartableHTML(x);
          if (x.type === 'table' || x.type === 'heattable') return tableHTML(x);
          if (x.type === 'prose') return proseHTML(x);
          if (x.type === 'sourcebar') return sourcebarHTML(x);
          if (x.type === 'flowchain') return flowchainHTML(x);
          if (x.type === 'scorecard') return scorecardHTML(x);
          return viewpointHTML(x);
        }).join('') + '</div>';
        default: return '';
      }
    }).join('');
    var hero = '';
    if (tab.hero) {
      hero = '<div class="hero"><div class="eyebrow">' + esc(tab.hero.eyebrow || D.meta.en) + '</div>'
        + '<h1>' + tab.hero.title + '</h1><p class="lead">' + (tab.hero.lead || '') + '</p>'
        + (tab.hero.kpis ? kpiHTML(tab.hero.kpis) : '') + '</div>';
    }
    $('#view').innerHTML = hero + '<div class="view-body">' + blocks + '</div>';
    if (window.EC) { window.EC.disposeAll && window.EC.disposeAll(); }
    initCharts();
    document.querySelectorAll('.tablecard').forEach(function (card) {
      if (card.querySelector('.yt-tabs')) bindYearTable(card);
    });
    bindSort();
    bindTableFilters();
    bindHedgeCalc();
    bindUnitModel();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- 表格排序 ---------- */
  function bindSort() {
    document.querySelectorAll('.dtable .sortable').forEach(function (th) {
      th.addEventListener('click', function () {
        var table = th.closest('table'), tbody = table.querySelector('tbody'), key = th.dataset.key, idx = +th.dataset.i;
        var dir = th.dataset.dir === 'asc' ? -1 : 1; th.dataset.dir = dir === 1 ? 'asc' : 'desc';
        var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'));
        rows.sort(function (a, b) {
          var av = a.children[idx].dataset.v != null ? a.children[idx].dataset.v : a.children[idx].innerText.replace(/[+,%]/g, '');
          var bv = b.children[idx].dataset.v != null ? b.children[idx].dataset.v : b.children[idx].innerText.replace(/[+,%]/g, '');
          var an = parseFloat(av), bn = parseFloat(bv);
          if (!isNaN(an) && !isNaN(bn)) return (an - bn) * dir;
          return String(av).localeCompare(String(bv), 'zh-CN') * dir;
        });
        rows.forEach(function (r) { tbody.appendChild(r); });
      });
    });
  }

  /* ---------- 导航事件 ---------- */
  function currentId() {
    var h = (location.hash || '').replace(/^#/, '');
    return D.tabs.some(function (t) { return t.id === h; }) ? h : null;
  }
  function go(id, updateHash) {
    var tab = D.tabs.find(function (t) { return t.id === id; }) || D.tabs[0];
    document.querySelectorAll('#nav a').forEach(function (a) { a.classList.toggle('on', a.dataset.tab === tab.id); });
    renderView(tab);
    if (updateHash && location.hash !== '#' + tab.id) {
      history.pushState(null, '', '#' + tab.id);
    }
  }
  function renderNavEvents() {
    document.querySelectorAll('#nav a').forEach(function (a) {
      a.addEventListener('click', function (e) { e.preventDefault(); go(a.dataset.tab, true); });
    });
    var btn = $('#refreshBtn');
    if (btn) btn.addEventListener('click', function () { location.search = 'fresh=1'; });
    // 浏览器前进/后退
    window.addEventListener('popstate', function () { go(currentId() || D.tabs[0].id, false); });
    // 直接改 hash（含外部 #storage 深链）
    window.addEventListener('hashchange', function () { go(currentId() || D.tabs[0].id, false); });
  }

  /* ---------- 日度数据：实时读取抓取结果 ---------- */
  function applyLiveDaily(j) {
    var tab = D.tabs.filter(function (t) { return t.id === 'daily'; })[0];
    if (!tab || !j || !j.series) return;
    var dates = j.dates || [], last = dates[dates.length - 1];
    if (!last) return;
    var snap = (tab.blocks || []).filter(function (b) { return b.id === 'dailySnap'; })[0];
    var mc = (tab.blocks || []).filter(function (b) { return b.id === 'dailyPriceChart'; })[0];
    var rows = [];
    Object.keys(j.series).forEach(function (k) {
      var sd = j.series[k];
      if (!sd || !sd.name || sd.name.length > 60 || !sd.points || !sd.points.length) return;
      var pt = sd.points.filter(function (p) { return p.d === last; })[0] || sd.points[sd.points.length - 1];
      if (pt.a == null) return;
      rows.push({ name: sd.name, avg: pt.a, chg: pt.c, src: (sd.src || []).join('+') });
    });
    rows.sort(function (a, b) { return Math.abs(b.chg || 0) - Math.abs(a.chg || 0); });
    if (snap && rows.length) {
      snap.rows = rows;
      snap.subtitle = '自动抓取快照 · ' + last + '｜按当日涨跌绝对值排序｜' + rows.length + ' 个品类';
    }
    if (mc && mc.tabs) {
      mc.tabs.forEach(function (tb) {
        var sd = j.series[tb.key]; if (!sd || !sd.points) return;
        var byDate = {};
        sd.points.forEach(function (p) { byDate[p.d] = p; });
        mc.charts[tb.key] = {
          x: dates,
          series: [
            { name: '均价', type: 'line', data: dates.map(function (d) { return byDate[d] ? byDate[d].a : null; }), color: '#2b5f8a', symbolSize: 4, smooth: false, connectNulls: true },
            { name: '当日涨跌%', type: 'line', data: dates.map(function (d) { return byDate[d] ? byDate[d].c : null; }), color: '#c8322b', symbolSize: 4, yAxisIndex: 1, smooth: false, connectNulls: true }
          ],
          yAxes: [{ name: '$' }, { name: '%' }],
          note: '实时读取 data/daily_prices.json｜抓取时间 ' + ((j.meta || {}).lastFetch || '—') + '｜历史逐日累积（付费墙无法回补早期数据）'
        };
      });
      mc.subtitle = '实时抓取快照 · ' + dates[0] + ' 至 ' + last + '｜柱/线：均价($) 与当日涨跌%';
    }
    var sb = (tab.blocks || []).filter(function (b) { return b.type === 'sourcebar'; })[0];
    if (sb) sb.title = '数据来源与口径（快照 ' + last + '，自动刷新）';
    if (currentId() === 'daily') renderView(tab);
  }

  /* ---------- CFM 周度历史（独立口径）动态填充 ---------- */
  function applyCfmHistory(j) {
    var tab = D.tabs.filter(function (t) { return t.id === 'daily'; })[0];
    if (!tab || !j || !j.products) return;
    var mc = (tab.blocks || []).filter(function (b) { return b.id === 'cfmHistoryChart'; })[0];
    if (!mc) return;
    // 尽量纳入 CFM 全部去重品类（按名称去重，保留点数最多的那条），与构建脚本同口径
    var byName = {};
    (j.products || []).forEach(function (p) {
      var old = byName[p.name];
      if (!old || (p.points || []).length > (old.points || []).length) byName[p.name] = p;
    });
    function cat(name) {
      var n = name.toUpperCase();
      var order = [['LPDDR', 0], ['DDR5', 1], ['DDR4', 2], ['DDR', 3], ['SODIMM', 4],
                   ['UDIMM', 4], ['SSD', 5], ['EMMC', 6], ['UFS', 7], ['EMCP', 8], ['UMCP', 9]];
      for (var i = 0; i < order.length; i++) if (n.indexOf(order[i][0]) >= 0) return order[i][1];
      return 99;
    }
    var chosen = Object.keys(byName).map(function (k) { return byName[k]; })
      .sort(function (a, b) { return cat(a.name) - cat(b.name) || a.name.localeCompare(b.name); });
    if (!chosen.length) return;
    mc.tabs = chosen.map(function (p) { return { key: p.id, label: p.name }; });
    mc.first = chosen[0].id;
    mc.charts = {};
    chosen.forEach(function (p) {
      var dates = p.points.map(function (x) { return x.d; });
      var avg = p.points.map(function (x) { return x.a; });
      var low = p.points.map(function (x) { return x.l; });
      var high = p.points.map(function (x) { return x.h; });
      mc.charts[p.id] = {
        x: dates,
        series: [
          { name: '本周价($)', type: 'line', data: avg, color: '#2b5f8a', symbolSize: 4, smooth: false, connectNulls: true, width: 2.4 },
          { name: '周高点($)', type: 'line', data: high, color: '#c8322b', symbolSize: 3, smooth: false, connectNulls: true, dash: true },
          { name: '周低点($)', type: 'line', data: low, color: '#1f8a5f', symbolSize: 3, smooth: false, connectNulls: true, dash: true }
        ],
        yAxes: [{ name: '$' }],
        note: '数据源：CFM 闪存市场 · 周度现货价（USD）｜' + ((j.meta || {}).window || '') +
              '｜抓取 ' + ((j.meta || {}).fetchedAt || '') + '。口径与日度现货价不同，为独立历史序列。'
      };
    });
    mc.subtitle = 'CFM 公开周度现货价 · ' + ((j.meta || {}).window || '') +
                  ' · ' + chosen.length + ' 个代表品类｜周低/周高/本周价（USD），与日度数据不混算';
    if (currentId() === 'daily') renderView(tab);
  }

  /* ---------- 启动 ---------- */
  renderNav();
  renderNavEvents();
  go(currentId() || D.tabs[0].id, false);
  window.addEventListener('resize', function () { if (window.EC) window.EC.resizeAll(); });
  // 日度页数据由 scripts/fetch_daily_prices.py 每日写入，前端直接读 JSON，保证页面与抓取结果一致
  if (window.fetch) {
    fetch('data/daily_prices.json?nc=' + Date.now()).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j) applyLiveDaily(j); })
      .catch(function () { /* file:// 或网络失败时保留 sector_data.js 内嵌快照 */ });
    // CFM 周度历史（独立口径）
    fetch('data/cfm_history.json?nc=' + Date.now()).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j) applyCfmHistory(j); })
      .catch(function () { /* 无 CFM 数据时保留占位 */ });
  }
})();
