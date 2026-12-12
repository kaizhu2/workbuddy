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
  function tableHTML(b) {
    var cols = b.columns || [], rows = b.rows || [];
    var sortable = b.sortable !== false;
    var h = '<div class="card tablecard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '数据表') + '</div>' + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + (b.csv !== false ? '<button class="csvbtn btn-mini" type="button">导出 CSV</button>' : '') + '</div>'
      + '<div class="t-scroll"><table class="dtable"><thead><tr>' + cols.map(function (c, i) {
        return '<th class="' + (c.align === 'left' ? 'tl' : 'tr') + (sortable && c.key ? ' sortable' : '') + '" data-key="' + esc(c.key || '') + '" data-i="' + i + '">' + esc(c.label) + (c.unit ? '<span class="th-u">' + esc(c.unit) + '</span>' : '') + '</th>';
      }).join('') + '</tr></thead><tbody>';
    rows.forEach(function (r) {
      h += '<tr>' + cols.map(function (c) {
        var v = r[c.key], cell = '';
        if (c.type === 'bar') {
          var w = Math.max(0, Math.min(100, Math.abs(v) / (c.max || 100) * 100));
          cell = '<span class="barwrap"><i class="fbar ' + (c.color || '') + '" style="width:' + w + '%"></i><em>' + fx(v, c.digits) + (c.unit ? esc(c.unit) : '') + '</em></span>';
        } else if (c.type === 'pct') {
          cell = '<span class="' + cls(v) + '">' + pct(v, c.digits) + '</span>';
        } else if (c.type === 'heat') {
          if (v == null || isNaN(v)) cell = '<span class="heatcell heat-na">—</span>';
          else {
            var hc = v > 0 ? 'heat-up' : (v < 0 ? 'heat-down' : 'heat-flat');
            cell = '<span class="heatcell ' + hc + '">' + (v > 0 ? '+' : '') + fx(v, c.digits) + '%</span>';
          }
        } else if (c.type === 'tag') {
          cell = '<span class="pill ' + (r[c.tone] || '') + '">' + esc(v) + '</span>';
        } else if (c.type === 'rank') {
          cell = '<span class="rank">' + esc(v) + '</span>';
        } else {
          cell = (v == null ? '—' : (typeof v === 'number' ? fx(v, c.digits) : esc(v))) + (c.unit && typeof v === 'number' ? '<span class="cell-u">' + esc(c.unit) + '</span>' : '');
        }
        var dv = (typeof v === 'number') ? ' data-v="' + v + '"' : '';
        return '<td class="' + (c.align === 'left' ? 'tl' : 'tr') + '"' + dv + '>' + cell + '</td>';
      }).join('') + '</tr>';
    });
    h += '</tbody></table></div>' + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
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

  function makeOption(cfg) {
    var C = window.EC;
    var series = (cfg.series || []).map(function (s) {
      var o = { name: s.name, type: s.type || 'line', data: s.data, smooth: s.smooth != null ? s.smooth : true,
        symbol: 'circle', symbolSize: s.symbolSize || 5, lineStyle: { width: s.width || 2 }, itemStyle: { color: s.color } };
      if (s.area) { o.areaStyle = { opacity: s.area }; }
      if (s.yAxisIndex) o.yAxisIndex = s.yAxisIndex;
      if (s.barWidth) o.barWidth = s.barWidth;
      if (s.stack) o.stack = s.stack;
      if (s.type === 'bar' && s.colorBySign) {
        o.itemStyle = { color: function (p) { return p.value >= 0 ? '#c8322b' : '#1f8a5f'; } };
      }
      return o;
    });
    var yAxes = cfg.yAxes || [{ type: 'value', name: cfg.yName || '', axisLabel: { formatter: cfg.yFmt || null } }];
    yAxes = yAxes.map(function (y) { return Object.assign({ type: 'value', splitLine: { lineStyle: { color: '#f0f2f5' } }, axisLabel: { color: '#6b7580', fontSize: 10, formatter: y.formatter || cfg.yFmt || null }, axisLine: { show: false }, axisTick: { show: false }, name: y.name || '' }, y); });
    return {
      animationDuration: 600,
      grid: { left: cfg.gridLeft || 52, right: cfg.gridRight || 52, top: cfg.gridTop || 34, bottom: 44 },
      tooltip: C.tipAxis(cfg.tipFmt),
      legend: { top: 0, right: 0, itemWidth: 14, itemHeight: 2, itemGap: 10, textStyle: { color: '#6b7580', fontSize: 10.5 }, data: (cfg.series || []).map(function (s) { return s.name; }) },
      xAxis: Object.assign({ type: 'category', boundaryGap: cfg.boundaryGap != null ? cfg.boundaryGap : false, data: cfg.x }, { axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: '#6b7580', fontSize: 10 }, splitLine: { show: false } }),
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
        c.setOption(makeOption(r.cfg));
        myCharts.push(c);
        var card = el.closest('.card');
        if (card) { var btn = card.querySelector('.csvbtn'); if (btn) btn.onclick = function (e) { e.stopPropagation(); C.downloadCSV((r.cfg.csvName || r.id) + '.csv', r.cfg.csv || [['series', 'value']]); }; }
      } catch (e) { console.error('chart ' + r.id, e); }
    });
  }

  /* ---------- 文本块 ---------- */
  function proseHTML(b) { return '<div class="card prose"><div class="tc-title">' + esc(b.title || '') + '</div>' + (b.html || '') + '</div>'; }

  /* ---------- 数据来源条 ---------- */
  function sourcebarHTML(b) {
    var lvMap = { free:['免费真实','lv-free'], proxy:['代理口径','lv-proxy'], pay:['付费未接入','lv-pay'], judge:['研究判断','lv-judge'] };
    var items = (b.items || []).map(function (it) {
      var lv = lvMap[it.level] || lvMap.free;
      return '<div class="sb-item"><div class="sb-l">' + esc(it.label) + '</div>'
        + '<div class="sb-src">' + esc(it.src) + '</div>'
        + '<div class="sb-meta"><span class="lv ' + lv[1] + '">' + lv[0] + '</span><span class="sb-date">' + esc(it.date || '') + '</span></div></div>';
    }).join('');
    return '<div class="card sourcebar"><div class="tc-title">数据来源与口径</div>'
      + '<div class="sb-grid">' + items + '</div>'
      + '<div class="tc-note">标注说明：<span class="lv lv-free">免费真实</span> 直接采自免费公开源；<span class="lv lv-proxy">代理口径</span> 用可获得的免费指标替代付费数据；<span class="lv lv-pay">付费未接入</span> 需授权数据，本站未接入且不虚构；<span class="lv lv-judge">研究判断</span> 为逻辑推演，非事实数据。</div></div>';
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
        case 'chart': return chartHTML(b);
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
        case 'grid2': return '<div class="bgrid">' + (b.blocks || []).map(function (x) {
          if (x.type === 'chart') return chartHTML(x);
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
    bindSort();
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
  function go(id) {
    var tab = D.tabs.find(function (t) { return t.id === id; }) || D.tabs[0];
    document.querySelectorAll('#nav a').forEach(function (a) { a.classList.toggle('on', a.dataset.tab === tab.id); });
    renderView(tab);
  }
  function renderNavEvents() {
    document.querySelectorAll('#nav a').forEach(function (a) {
      a.addEventListener('click', function (e) { e.preventDefault(); go(a.dataset.tab); });
    });
    var btn = $('#refreshBtn');
    if (btn) btn.addEventListener('click', function () { location.search = 'fresh=1'; });
  }

  /* ---------- 启动 ---------- */
  renderNav();
  renderNavEvents();
  go(D.tabs[0].id);
  window.addEventListener('resize', function () { if (window.EC) window.EC.resizeAll(); });
})();
