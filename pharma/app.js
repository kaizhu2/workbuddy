/* ============================================================
 * 板块研究终端 · 通用渲染引擎 (Sector Research Engine)
 * 数据驱动：读取 window.SECTOR_DATA，渲染 tab / hero / kpi / 视图 / 图表 / 表格 / 观点
 * 三个板块站点（互联网 / 半导体 / 医药）共用同一份引擎，各自注入 data/sector_data.js
 * 视觉语言与 HK Research Desk · 汽车销量分析保持一致
 * V16: 财年切换表(yearTabsTable)/审批事件前后走势(eventCharts)/多论点bulls-bears/子板块观点宽首列
 * V17: 监管审批表列宽自适应(无横向滚动)；数据/口径审计修正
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
  // 来源文本：有 url 则渲染为可点击链接（可回溯原始公告/官方源）
  function srcLink(src, url) {
    var t = esc(src || '—');
    return url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener" title="打开来源">' + t + ' ↗</a>' : t;
  }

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
      else if (k.num != null) v = '<span class="num">' + fx(k.num, k.digits != null ? k.digits : (Number.isInteger(k.num) ? 0 : 1)) + '</span>' + (k.unit ? '<span class="u">' + esc(k.unit) + '</span>' : '');
      return '<div class="kpi"><div class="k-l">' + esc(k.label) + '</div><div class="k-v">' + (k.raw || v) + '</div>' + (k.sub ? '<div class="k-s">' + esc(k.sub) + '</div>' : '') + '</div>';
    }).join('') + '</div>';
  }

  /* ---------- 市场观点 ---------- */
  function viewpointHTML(b) {
    // wideKey: 子板块观点等长标签需要更宽的第一列
    var vpStyle = b.keyW ? ' style="--vpkey:' + b.keyW + 'px"' : '';
    return '<div class="card viewpoint' + (b.wideKey ? ' vp-wide' : '') + '"' + vpStyle + '><div class="vp-h"><span class="vp-tag">' + esc(b.tag || '市场观点') + '</span><span class="vp-sub">' + esc(b.sub || '') + '</span></div>'
      + '<div class="vp-body">' + (b.items || []).map(function (it) {
        // tag 允许内嵌 <span> 标签（如涨跌色标），来自内部可信数据
        var tagHTML = it.tagHTML != null ? it.tagHTML : it.tag;
        return '<div class="vp-row"><span class="vp-k">' + tagHTML + '</span><span class="vp-v">' + (it.html || esc(it.text || '')) + '</span></div>';
      }).join('') + '</div></div>';
  }

  /* ---------- 数据表 ---------- */
  function ratingCls(v) {
    var s = String(v || '');
    if (s.indexOf('超配') >= 0 || s.indexOf('重点推荐') >= 0) return 'r-ow';
    if (s.indexOf('标配偏多') >= 0 || s.indexOf('偏多') >= 0 || s.indexOf('逢低买入') >= 0) return 'r-mow';
    if (s.indexOf('左侧') >= 0 || s.indexOf('观察') >= 0) return 'r-watch';
    if (s.indexOf('低配') >= 0 || s.indexOf('谨慎') >= 0 || s.indexOf('回避') >= 0) return 'r-uw';
    return 'r-neu';
  }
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
          var w = Math.max(0, Math.min(100, Math.abs(v || 0) / (c.max || 100) * 100));
          cell = v == null ? '—' : '<span class="barwrap"><i class="fbar ' + (c.color || '') + '" style="width:' + w + '%"></i><em>' + fx(v, c.digits) + (c.unit ? esc(c.unit) : '') + '</em></span>';
        } else if (c.type === 'pct') {
          cell = v == null ? '—' : '<span class="' + cls(v) + '">' + pct(v, c.digits) + '</span>';
        } else if (c.type === 'rating') {
          cell = v == null ? '—' : '<span class="pill ' + ratingCls(v) + '">' + esc(v) + '</span>';
        } else if (c.type === 'tag') {
          cell = v == null ? '—' : '<span class="pill ' + (r[c.tone] || '') + '">' + esc(v) + '</span>';
        } else if (c.key === 'nct' && v) {
          cell = '<a href="https://clinicaltrials.gov/study/' + esc(v) + '" target="_blank" rel="noopener">' + esc(v) + ' ↗</a>';
        } else if (c.type === 'rank') {
          cell = '<span class="rank">' + esc(v) + '</span>';
        } else if (c.key === 'src' && r.url) {
          cell = srcLink(v, r.url);
        } else {
          cell = (v == null ? '—' : (typeof v === 'number' ? fx(v, c.digits) : esc(v))) + (c.unit && typeof v === 'number' ? '<span class="cell-u">' + esc(c.unit) + '</span>' : '');
        }
        var dv = (typeof v === 'number') ? ' data-v="' + v + '"' : '';
        return '<td class="' + (c.align === 'left' ? 'tl' : 'tr') + (c.wrap ? ' wrap' : '') + '"' + dv + '>' + cell + '</td>';
      }).join('') + '</tr>';
    });
    h += '</tbody></table></div>' + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }

  /* V16: 财年标签切换表 —— 2026/2027/2028 逐年财务预测；PE 旁新增 PS */
  var ytbRegs = [];
  function yearTabsTableHTML(b) {
    var years = b.years || [], def = b.default || (years[0] && years[0].key);
    var cols = (b.tables && b.tables[def] && b.tables[def].columns) || [];
    var idx = ytbRegs.length;
    ytbRegs.push(b);
    var h = '<div class="card tablecard v2table yearTabsTable" data-id="' + esc(b.id || '') + '" data-yti="' + idx + '">'
      + '<div class="tc-h"><div><div class="tc-title">' + esc(b.title || '数据表') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      + '<div class="yt-bar">' + years.map(function (y) {
        return '<button type="button" class="yt-btn' + (y.key === def ? ' on' : '') + '" data-yk="' + esc(y.key) + '">' + esc(y.label) + '</button>';
      }).join('') + '<span class="yt-hint">点击切换财年预测</span></div>'
      + '<div class="t-scroll"><table class="dtable yt-table"><thead><tr>' + cols.map(function (c, i) {
        return '<th class="' + (c.align === 'left' ? 'tl' : 'tr') + (c.key ? ' sortable' : '') + '" data-key="' + esc(c.key || '') + '" data-i="' + i + '">' + esc(c.label) + (c.unit ? '<span class="th-u">' + esc(c.unit) + '</span>' : '') + '</th>';
      }).join('') + '</tr></thead><tbody class="yt-body"></tbody></table></div>'
      + '<div class="yt-note"></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }
  function ytbRowsHTML(cols, rows) {
    return (rows || []).map(function (r) {
      return '<tr>' + cols.map(function (c) { return cellHTML(c, r); }).join('') + '</tr>';
    }).join('');
  }
  function loadYtbYear(card, key) {
    var b = ytbRegs[+card.getAttribute('data-yti')]; if (!b) return;
    var t = b.tables[key] || {};
    var body = card.querySelector('.yt-body'), note = card.querySelector('.yt-note');
    if (body) { body.innerHTML = ytbRowsHTML(t.columns, t.rows); body.setAttribute('data-year', key); }
    if (note) note.innerHTML = t.note || '';
    card.querySelectorAll('.yt-btn').forEach(function (btn) { btn.classList.toggle('on', btn.getAttribute('data-yk') === key); });
    card.setAttribute('data-curyear', key);
  }
  function bindYearTabsTables() {
    document.querySelectorAll('.yearTabsTable').forEach(function (card) {
      var b = ytbRegs[+card.getAttribute('data-yti')]; if (!b) return;
      var def = b.default || (b.years[0] && b.years[0].key);
      loadYtbYear(card, def);
      card.querySelectorAll('.yt-btn').forEach(function (btn) {
        btn.addEventListener('click', function () { loadYtbYear(card, btn.getAttribute('data-yk')); });
      });
      var csv = card.querySelector('.csvbtn');
      if (csv) csv.addEventListener('click', function (e) {
        e.stopPropagation();
        var yr = card.getAttribute('data-curyear') || def;
        var t = b.tables[yr] || {}, cols = t.columns || [];
        var data = [cols.map(function (c) { return c.label + (c.unit ? '(' + c.unit + ')' : ''); })];
        (t.rows || []).forEach(function (r) {
          data.push(cols.map(function (c) { var v = r[c.key]; return v == null ? '' : v; }));
        });
        var csvStr = data.map(function (row) {
          return row.map(function (x) { return '"' + String(x).replace(/"/g, '""') + '"'; }).join(',');
        }).join('\n');
        var blob = new Blob(['\ufeff' + csvStr], { type: 'text/csv;charset=utf-8;' });
        var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
        a.download = (b.id || 'table') + '_FY' + yr + '.csv'; a.click();
      });
    });
  }

  /* V14: 按公司折叠的BD全览表 —— 点击公司名展开明细 */
  function bdCompanyTableHTML(b) {
    var cols = b.columns || [], rows = b.rows || [];
    var byCo = {}, order = [];
    rows.forEach(function (r) {
      var co = r.co || '其他';
      if (!byCo[co]) { byCo[co] = []; order.push(co); }
      byCo[co].push(r);
    });
    function cell(c, r) {
      var v = r[c.key];
      if (c.key === 'co') return '';
      if (c.key === 'src' && v) return srcLink(v, r.url);
      return (v == null ? '—' : (typeof v === 'number' ? fx(v, c.digits) : esc(v)));
    }
    var showCols = cols.filter(function (c) { return c.key !== 'co'; });
    var h = '<div class="card tablecard bdco-card"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '按公司BD授权全览') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + (b.csv !== false ? '<button class="csvbtn btn-mini" type="button">导出 CSV</button>' : '') + '</div>'
      + '<div class="st-ctrl"><input class="st-search" type="search" placeholder="搜索公司/合作方/品种…" />'
      + '<span class="st-count"></span><span class="expand-hint">▸ 点击公司名展开明细</span></div>'
      + '<div class="bdco-list">';
    order.forEach(function (co) {
      var rs = byCo[co];
      var maxUp = Math.max.apply(null, rs.map(function (r) { return r.upfront || 0; }));
      var sumTot = rs.reduce(function (a, r) { return a + (r.total || 0); }, 0);
      h += '<details class="bdco-block" data-co="' + esc(co) + '" data-search="' + esc((co + ' ' + rs.map(function (r) { return (r.partner || '') + ' ' + (r.asset || ''); }).join(' ')).toLowerCase()) + '">'
        + '<summary class="bdco-sum"><span class="cg-arrow">▸</span><span class="bdco-co">' + esc(co) + '</span>'
        + '<span class="bdco-stat">' + rs.length + ' 笔</span>'
        + (maxUp > 0 ? '<span class="bdco-stat">最大首付 $' + fx(maxUp, 2) + '亿</span>' : '')
        + (sumTot > 0 ? '<span class="bdco-stat">总额 $' + fx(sumTot, 1) + '亿</span>' : '')
        + '</summary><div class="bdco-body"><table class="dtable bdco-table"><thead><tr>'
        + showCols.map(function (c) { return '<th class="tl">' + esc(c.label) + '</th>'; }).join('')
        + '</tr></thead><tbody>';
      rs.forEach(function (r) {
        h += '<tr>' + showCols.map(function (c) {
          return '<td class="tl' + (c.wrap ? ' wrap' : '') + '">' + cell(c, r) + '</td>';
        }).join('') + '</tr>';
      });
      h += '</tbody></table></div></details>';
    });
    h += '</div>' + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }
  function bindBDCompanyTable() {
    document.querySelectorAll('.bdco-card').forEach(function (card) {
      var input = card.querySelector('.st-search'), cnt = card.querySelector('.st-count');
      var blocks = Array.prototype.slice.call(card.querySelectorAll('.bdco-block'));
      var hiddenRows = 0;
      function apply() {
        var q = (input ? input.value : '').trim().toLowerCase(), n = 0;
        blocks.forEach(function (bl) {
          var ok = !q || (bl.dataset.search || '').indexOf(q) >= 0;
          bl.style.display = ok ? '' : 'none';
          if (ok) { n++; if (q) bl.open = true; }
        });
        if (cnt) cnt.textContent = n + ' 家公司';
      }
      if (input) input.addEventListener('input', apply);
      var btn = card.querySelector('.csvbtn');
      if (btn && window.EC && EC.downloadCSV) btn.onclick = function (e) {
        e.stopPropagation();
        var data = [['公司'].concat((card.querySelector('.bdco-table thead') ? Array.prototype.slice.call(card.querySelectorAll('.bdco-table thead th')).map(function (th) { return th.innerText; }) : []))];
        blocks.forEach(function (bl) {
          if (bl.style.display === 'none') return;
          var co = bl.dataset.co;
          bl.querySelectorAll('tbody tr').forEach(function (tr) {
            data.push([co].concat(Array.prototype.slice.call(tr.children).map(function (td) { return td.innerText.trim(); })));
          });
        });
        EC.downloadCSV('bd_by_company.csv', data);
      };
      apply();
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
    var labels = cfg.x || [];
    var maxLen = labels.reduce(function (m, s) { return Math.max(m, String(s).length); }, 0);
    var rotate = cfg.xRotate != null ? cfg.xRotate : (labels.length > 9 || maxLen > 6 ? (maxLen > 8 ? 42 : 30) : 0);
    var bottom = cfg.gridBottom != null ? cfg.gridBottom : (rotate ? Math.min(120, 42 + maxLen * 3.2) : 44);
    var isDualY = yAxes.length > 1;
    var manySeries = (cfg.series || []).length >= 4;
    var opt = {
      animationDuration: 600,
      grid: { left: cfg.gridLeft || 52, right: cfg.gridRight || (isDualY ? 60 : 52), top: cfg.gridTop || (isDualY || manySeries ? 52 : 34), bottom: bottom, containLabel: true },
      tooltip: C.tipAxis(cfg.tipFmt),
      legend: { top: 0, right: isDualY ? 64 : 0, type: manySeries ? 'scroll' : 'plain', itemWidth: 14, itemHeight: 2, itemGap: 10, textStyle: { color: '#6b7580', fontSize: 10.5 }, data: (cfg.series || []).map(function (s) { return s.name; }) },
      xAxis: Object.assign({ type: 'category', boundaryGap: cfg.boundaryGap != null ? cfg.boundaryGap : (cfg.rotatedBar ? true : false), data: cfg.x }, { axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: '#6b7580', fontSize: 10, interval: 0, rotate: rotate, hideOverlap: false }, splitLine: { show: false } }),
      yAxis: yAxes,
      series: series
    };
    // 类目过多时加入横向缩放，保证所有柱形可见、不截断
    if (labels.length > 12 && cfg.dataZoom !== false) {
      opt.dataZoom = [{ type: 'inside', xAxisIndex: 0, start: 0, end: 100 },
        { type: 'slider', xAxisIndex: 0, start: 0, end: 100, height: 16, bottom: 4,
          borderColor: '#e3e6ea', fillerColor: 'rgba(43,95,138,.12)', handleStyle: { color: '#2b5f8a' },
          textStyle: { color: '#6b7580', fontSize: 9 } }];
      opt.grid.bottom = Math.max(bottom, 74);
    }
    return opt;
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

  /* ---------- V2 组件：可筛选表 / 卡片网格 / BD里程碑 / 新闻 ---------- */
  function cellHTML(c, r) {
    var v = r[c.key], cell = '';
    if (c.type === 'bar') {
      var w = Math.max(0, Math.min(100, Math.abs(v || 0) / (c.max || 100) * 100));
      cell = v == null ? '—' : '<span class="barwrap"><i class="fbar ' + (c.color || '') + '" style="width:' + w + '%"></i><em>' + fx(v, c.digits) + (c.unit ? esc(c.unit) : '') + '</em></span>';
    } else if (c.type === 'pct') {
      cell = v == null ? '—' : '<span class="' + cls(v) + '">' + pct(v, c.digits) + '</span>';
    } else if (c.type === 'rating') {
      cell = v == null ? '—' : '<span class="pill ' + ratingCls(v) + '">' + esc(v) + '</span>';
    } else if (c.type === 'tag') {
      cell = v == null ? '—' : '<span class="pill ' + (r[c.tone] || '') + '">' + esc(v) + '</span>';
    } else if (c.key === 'nct' && v) {
      cell = '<a href="https://clinicaltrials.gov/study/' + esc(v) + '" target="_blank" rel="noopener">' + esc(v) + ' ↗</a>';
    } else if (c.type === 'rank') {
      cell = '<span class="rank">' + esc(v) + '</span>';
    } else if (c.key === 'src' && r.url) {
      cell = srcLink(v, r.url);
    } else {
      cell = (v == null ? '—' : (typeof v === 'number' ? fx(v, c.digits) : esc(v))) + (c.unit && typeof v === 'number' ? '<span class="cell-u">' + esc(c.unit) + '</span>' : '');
    }
    var dv = (typeof v === 'number') ? ' data-v="' + v + '"' : '';
    return '<td class="' + (c.align === 'left' ? 'tl' : 'tr') + (c.wrap ? ' wrap' : '') + '"' + dv + '>' + cell + '</td>';
  }

  function searchtableHTML(b) {
    var cols = b.columns || [], rows = b.rows || [];
    var filt = (b.filterOpts || []).map(function (o) {
      return '<option value="' + esc(o.value) + '">' + esc(o.label) + '</option>';
    }).join('');
    var h = '<div class="card tablecard v2table' + (b.foldable ? ' foldable folded' : '') + '" data-id="' + esc(b.id || '') + '"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '数据表') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      + '<div class="st-ctrl"><input class="st-search" type="search" placeholder="搜索公司/代码/子板块…" />'
      + (b.filterKey ? '<select class="st-filter">' + filt + '</select>' : '')
      + '<span class="st-count"></span></div>'
      + '<div class="t-scroll"><table class="dtable"><thead><tr>' + cols.map(function (c, i) {
        return '<th class="' + (c.align === 'left' ? 'tl' : 'tr') + ' sortable" data-key="' + esc(c.key || '') + '" data-i="' + i + '">' + esc(c.label) + (c.unit ? '<span class="th-u">' + esc(c.unit) + '</span>' : '') + '</th>';
      }).join('') + '</tr></thead><tbody>';
    rows.forEach(function (r) {
      h += '<tr data-filter="' + esc(r[b.filterKey] || '') + '" data-search="' + esc((b.searchKeys || []).map(function (k) { return r[k] || ''; }).join('|').toLowerCase()) + '">'
        + cols.map(function (c) { return cellHTML(c, r); }).join('') + '</tr>';
    });
    h += '</tbody></table></div>'
      + (b.foldable ? '<button type="button" class="fold-toggle btn-mini">显示完整清单（' + rows.length + '家）▾</button>' : '')
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }

  function cardgridHTML(b) {
    var cards = b.cards || [];
    var h = '<div class="card cg-card"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div><div class="cg-list">';
    cards.forEach(function (c) {
      h += '<details class="cg-item"><summary class="cg-sum"><span class="cg-name">' + esc(c.title) + '</span>'
        + '<span class="cg-sub">' + esc(c.subtitle || '') + '</span><span class="cg-tone">' + esc(c.tone || '') + '</span><span class="cg-arrow">▾</span></summary>'
        + '<div class="cg-body">' + (c.fields || []).map(function (f) {
          return '<div class="cg-field"><span class="cg-k">' + esc(f.k) + '</span><span class="cg-v">' + esc(f.v) + '</span></div>';
        }).join('') + '</div></details>';
    });
    h += '</div>' + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }

  function msDealInner(d) {
    // 单笔交易细节 + 里程碑节点进度
    return '<div class="ms-meta">' + esc(d.date) + ' ｜ ' + esc(d.asset) + ' ｜ ' + esc(d.modality) + ' ｜ 权益：' + esc(d.region || '—') + ' ｜ 提成：' + esc(d.royalty || '—') + '</div>'
      + (d.note ? '<div class="ms-note">' + esc(d.note) + '</div>' : '')
      + '<div class="ms-nodes">' + (d.milestones || []).map(function (m, i) {
        var cc = m.conf >= 100 ? 'c100' : (m.conf >= 80 ? 'c80' : 'c50');
        var statusHot = /已到账|已启动|阳性|已获批|已公告/.test(m.status || '');
        return '<div class="ms-node"><div class="ms-dot ' + cc + '">' + (i + 1) + '</div><div class="ms-nbody">'
          + '<div class="ms-ntitle">' + esc(m.node) + (m.amount != null ? ' <b class="ms-doll">$' + fx(m.amount, 1) + '亿</b>' : '') + '</div>'
          + '<div class="ms-ntrigger">触发：' + esc(m.trigger || '—') + '</div>'
          + '<div class="ms-nstatus ' + (statusHot ? 'hot' : '') + '">' + esc(m.status || '待达成') + '</div>'
          + '</div></div>';
      }).join('') + '</div>'
      + '<div class="ms-src">来源：' + esc(d.src || '') + '</div>';
  }
  function milestoneHTML(b) {
    var h = '<div class="card ms-card"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div><div class="ms-list">';
    if (b.groups && b.groups.length) {
      // V15: 按公司分组 → 点公司名即直接展开该公司全部BD细节(时间倒序)，合作方旁突出药品名/靶点
      b.groups.forEach(function (g) {
        var deals = g.deals || [];
        h += '<details class="ms-co-block"><summary class="ms-co-sum">'
          + '<span class="cg-arrow">▸</span><span class="ms-co">' + esc(g.co) + '</span>'
          + '<span class="ms-co-n">' + (g.n || deals.length) + ' 笔BD · 点击展开全部</span>'
          + '</summary><div class="ms-co-body">';
        deals.forEach(function (d) {
          var drug = d.asset || '—';
          var target = d.modality || '';
          h += '<div class="ms-deal-open">'
            + '<div class="ms-deal-head">'
            + '<span class="ms-date">' + esc(d.date || '—') + '</span>'
            + '<span class="ms-partner">→ ' + esc(d.partner) + '</span>'
            + '<span class="ms-drug"><b>' + esc(drug) + '</b>' + (target ? '<i>' + esc(target) + '</i>' : '') + '</span>'
            + '<span class="ms-amt">首付 ' + (d.upfront != null ? '$' + d.upfront + '亿' : '未披露') + ' · 总额 ' + (d.total != null ? '$' + d.total + '亿' : '—') + '</span>'
            + '</div>'
            + msDealInner(d) + '</div>';
        });
        h += '</div></details>';
      });
    } else {
      // 兼容旧结构：deals 平铺
      (b.deals || []).forEach(function (d) {
        h += '<details class="ms-deal"><summary class="ms-sum"><span class="ms-co">' + esc(d.co) + '</span>'
          + '<span class="ms-partner">→ ' + esc(d.partner) + '</span>'
          + '<span class="ms-amt">首付 ' + (d.upfront != null ? '$' + d.upfront + '亿' : '未披露') + ' · 总额 ' + (d.total != null ? '$' + d.total + '亿' : '—') + '</span><span class="cg-arrow">▾</span></summary>'
          + msDealInner(d) + '</details>';
      });
    }
    h += '</div>' + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }

  /* V7 组件：BD/并购交易浏览器 —— 点击公司名展开每笔交易细节（复用里程碑卡片样式） */
  function dealExplorerHTML(b) {
    var deals = b.deals || [];
    var h = '<div class="card ms-card dealExplorer" data-id="' + esc(b.id||'') + '"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      + '<div class="st-ctrl"><input class="st-search" type="search" placeholder="搜索公司/标的/领域…" />'
      + '<select class="st-filter"><option value="">全部类型</option><option value="并购">并购</option><option value="BD授权">BD授权</option><option value="NewCo">NewCo</option></select>'
      + '<span class="st-count"></span><span class="expand-hint">▸ 点击公司名展开每笔交易细节</span></div>'
      + '<div class="cg-list de-list">';
    deals.forEach(function (d) {
      var amt = d.amount != null ? ('$' + fx(d.amount, 1) + '亿') : '金额未披露';
      h += '<details class="ms-deal de-item" data-type="' + esc(d.type||'') + '" data-search="' + esc((d.co+' '+d.partner+' '+d.asset+' '+d.focus).toLowerCase()) + '">'
        + '<summary class="ms-sum"><span class="cg-arrow">▸</span><span class="ms-co">' + esc(d.co) + '</span>'
        + '<span class="ms-partner">→ ' + esc(d.partner) + '</span>'
        + '<span class="ms-amt">' + esc(d.type||'') + ' · ' + amt + '</span></summary>'
        + '<div class="ms-meta">' + esc(d.date) + ' ｜ ' + esc(d.asset) + '</div>'
        + '<div class="de-grid">'
        + '<div class="cg-field"><span class="cg-k">公告日期</span><span class="cg-v">' + esc(d.date) + '</span></div>'
        + '<div class="cg-field"><span class="cg-k">交易类型</span><span class="cg-v">' + esc(d.type||'') + '</span></div>'
        + '<div class="cg-field"><span class="cg-k">收购/授权方</span><span class="cg-v">' + esc(d.co) + '</span></div>'
        + '<div class="cg-field"><span class="cg-k">被收购/合作方</span><span class="cg-v">' + esc(d.partner) + '</span></div>'
        + '<div class="cg-field"><span class="cg-k">交易金额</span><span class="cg-v">' + amt + '</span></div>'
        + '<div class="cg-field"><span class="cg-k">核心资产</span><span class="cg-v">' + esc(d.asset) + '</span></div>'
        + '<div class="cg-field"><span class="cg-k">领域</span><span class="cg-v">' + esc(d.focus||'') + '</span></div>'
        + '<div class="cg-field"><span class="cg-k">置信度</span><span class="cg-v">' + (d.conf!=null ? fx(d.conf,0)+'%' : '—') + '</span></div>'
        + '</div>'
        + '<div class="ms-src">来源：' + esc(d.src||'') + '</div></details>';
    });
    h += '</div>' + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }
  function bindDealExplorer() {
    document.querySelectorAll('.dealExplorer').forEach(function (card) {
      var sel = card.querySelector('.st-filter'), input = card.querySelector('.st-search'), cnt = card.querySelector('.st-count');
      var items = Array.prototype.slice.call(card.querySelectorAll('.de-item'));
      function apply() {
        var t = sel ? sel.value : '', q = (input ? input.value : '').trim().toLowerCase(), n = 0;
        items.forEach(function (it) {
          var ok = (!t || it.dataset.type === t) && (!q || (it.dataset.search||'').indexOf(q) >= 0);
          it.style.display = ok ? '' : 'none'; if (ok) n++;
        });
        if (cnt) cnt.textContent = n + ' 笔交易';
      }
      if (sel) sel.addEventListener('change', apply);
      if (input) input.addEventListener('input', apply);
      var btn = card.querySelector('.csvbtn');
      if (btn && window.EC && EC.downloadCSV) btn.onclick = function (e) {
        e.stopPropagation();
        var data = [['公告日期','类型','收购/授权方','被收购/合作方','金额(亿美元)','核心资产','领域','置信度','来源']];
        items.forEach(function (it) { if (it.style.display === 'none') return;
          var f = it.querySelectorAll('.cg-v');
          data.push([f[0]?f[0].innerText:'', f[1]?f[1].innerText:'', f[2]?f[2].innerText:'', f[3]?f[3].innerText:'',
                     f[4]?f[4].innerText:'', f[5]?f[5].innerText:'', f[6]?f[6].innerText:'', f[7]?f[7].innerText:'',
                     it.querySelector('.ms-src')?it.querySelector('.ms-src').innerText.replace(/^来源：/,''):'']);
        });
        EC.downloadCSV('us_bd_deals.csv', data);
      };
      apply();
    });
  }

  /* ========== V8: 个股透视 tear sheet ========== */
  function stockExplorerHTML(b) {
    var stocks = b.stocks || [];
    var groups = {};
    stocks.forEach(function (s) { groups[s.sub] = groups[s.sub] || []; groups[s.sub].push(s); });
    var optGroups = Object.keys(groups).map(function (sub) {
      return '<optgroup label="' + esc(sub) + '">' + groups[sub].map(function (s) {
        return '<option value="' + esc(s.name) + '">' + esc(s.name) + ' · ' + esc(s.code) + '</option>';
      }).join('') + '</optgroup>';
    }).join('');
    var h = '<div class="card se-card" data-id="' + esc(b.id || '') + '"><div class="tc-h"><div>'
      + '<div class="tc-title">' + esc(b.title || '个股透视') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="se-ctrl"><label>选择公司 <select class="se-sel">' + optGroups + '</select></label>'
      + '<span class="se-hint">← 切换公司查看完整一页纸</span></div>'
      + '<div class="se-body"></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }

  function sePanelHTML(s) {
    var c = s.consensus || {};
    var h = '';
    // 顶部身份条
    h += '<div class="se-hero"><div class="se-name">' + esc(s.name) + '<span class="se-code">' + esc(s.code) + '</span></div>'
      + '<div class="se-tags"><span class="pill t-blue">' + esc(s.sub) + '</span><span class="pill">' + esc(s.market) + '</span>'
      + (s.price != null ? '<span class="pill">价 ' + esc(s.price) + '</span>' : '') + '</div>'
      + '<div class="se-quick">';
    function pctBadge(p) { return p == null ? '—' : pct(p); }
    [['总市值', s.mcap != null ? fx(s.mcap, 0) + '亿' + (s.ccy && s.ccy !== 'CNY' ? '(' + s.ccy + ')' : '') : '—'],
     ['近一年涨跌', s.chg_1y != null ? pct(s.chg_1y) : '—', (s.chg_1y || 0) > 0 ? 'up' : ((s.chg_1y || 0) < 0 ? 'down' : '')],
     ['PE(NTM/TTM)', s.pe_ntm != null ? fx(s.pe_ntm, 1) + '×' : (s.pe_ttm != null ? fx(s.pe_ttm, 1) + '×(TTM)' : '—')],
     ['PB / 股息率', (s.pb != null ? fx(s.pb, 2) + '×' : '—') + ' / ' + (s.div_yield != null ? fx(s.div_yield, 2) + '%' : '—')],
     ['真实毛利率', s.gm != null ? fx(s.gm, 1) + '%' : '—'],
     ['ROE / 净利率', (s.roe != null ? fx(s.roe, 1) + '%' : '—') + ' / ' + (s.nm != null ? fx(s.nm, 1) + '%' : '—')],
     ['研发 / 销售费率', (s.rd_rate != null ? fx(s.rd_rate, 1) + '%' : '—') + ' / ' + (s.sales_rate != null ? fx(s.sales_rate, 1) + '%' : '—')],
     ['净现金 / EV', (s.netcash_yi != null ? fx(s.netcash_yi, 1) + '亿' : '—') + ' / ' + (s.ev != null ? fx(s.ev, 0) + '亿' : '—'), (s.netcash_yi || 0) > 0 ? 'up' : ((s.netcash_yi || 0) < 0 ? 'down' : '')]].forEach(function (kv) {
      h += '<div class="se-q"><span>' + kv[0] + '</span><b' + (kv[2] ? ' class="' + kv[2] + '"' : '') + '>' + kv[1] + '</b></div>';
    });
    h += '</div></div>';
    // 近两年股价走势 + 成交量柱状图（前复权，处理合股拆股）
    if (s.px_series && s.px_series.length) {
      var chgCls = (s.chg_2y || 0) > 0 ? 'up' : ((s.chg_2y || 0) < 0 ? 'down' : '');
      h += '<div class="se-px"><div class="se-px-h"><div class="se-bt">近两年股价表现 <span class="se-note-inline">'
        + esc(s.px_date_start || '') + ' 至 ' + esc(s.px_date_end || '')
        + ' · 前复权' + (s.px_adj === 'qfq' ? '(已处理合股拆股/分红)' : '') + '</span></div>'
        + '<div class="se-px-chg ' + chgCls + '">' + (s.chg_2y != null ? (s.chg_2y > 0 ? '+' : '') + fx(s.chg_2y, 1) + '%' : '—') + '</div></div>'
        + '<div class="se-px-ec" id="sepx-' + esc(s.code) + '"></div>'
        + '<div class="se-src">股价/成交量：' + esc(s.px_src || '腾讯行情') + ' · 柱状为成交量(' + esc(s.vol_unit || '手') + ')</div></div>';
    }
    // 综合投资建议（结合公司数据 × 基本面 × 行业 × 政策）
    if (s.advice_detail) {
      var ad = s.advice_detail;
      h += '<div class="se-advice"><div class="se-adv-h">'
        + '<span class="se-adv-title">综合投资建议（数据 × 基本面 × 行业 × 政策）</span>'
        + '<span class="pill ' + ratingCls(s.advice_rating) + '" style="font-size:12px;padding:3px 10px">' + esc(s.advice_rating) + '</span>'
        + '<span class="se-adv-sc">综合分 <b>' + fx(s.advice_score, 1) + '</b>/100'
        + '（赛道 ' + fx(ad.score_sub, 0) + ' · 基本面 ' + fx(ad.score_fund, 0) + ' · 估值 ' + fx(ad.score_val, 0) + ' · 动量 ' + fx(ad.score_mom, 0) + '）</span>'
        + '</div>'
        + '<div class="se-adv-act"><b>操作建议：</b>' + esc(ad.action || s.advice_summary || '') + '</div>'
        + '<div class="se-adv-grid">'
        + '<div class="se-adv-cell"><span>① 公司数据与估值</span><p>' + esc(ad.data || '—') + '</p></div>'
        + '<div class="se-adv-cell"><span>② 财务基本面质量</span><p>' + esc(ad.fundamental || '—') + '</p></div>'
        + '<div class="se-adv-cell"><span>③ 行业与竞争地位</span><p>' + esc(ad.industry || '—') + '</p></div>'
        + '<div class="se-adv-cell"><span>④ 政策环境与催化</span><p>' + esc(ad.policy || '—') + '</p></div>'
        + '</div>'
        + (ad.risk ? '<div class="se-adv-risk"><b>关键证伪 / 调降信号：</b>' + esc(ad.risk) + '</div>' : '')
        + '</div>';
    }
    // 跨模块资金与筹码共振条（公募重仓 / 南向资金 / 港股沽空与DTC / A-H溢价 / 公告事件）
    if (s.pos) {
      var ps = s.pos;
      var items = [];
      if (ps.fund_n != null) items.push(['公募重仓基金', ps.fund_n + ' 家' + (ps.fund_n_chg ? ' (' + (ps.fund_n_chg > 0 ? '+' : '') + ps.fund_n_chg + ')' : ''), ps.fund_n_chg > 0 ? 'up' : (ps.fund_n_chg < 0 ? 'down' : '')]);
      if (ps.fund_mv_yi != null && ps.fund_mv_yi > 0) items.push(['公募持股市值', fx(ps.fund_mv_yi, 1) + ' 亿', '']);
      if (ps.sb_ratio != null) items.push(['南向持股占比', fx(ps.sb_ratio, 2) + '%' + (ps.sb_flow_20d != null ? ' (20日 ' + (ps.sb_flow_20d > 0 ? '+' : '') + fx(ps.sb_flow_20d, 1) + '亿)' : ''), (ps.sb_flow_20d || 0) > 0 ? 'up' : ((ps.sb_flow_20d || 0) < 0 ? 'down' : '')]);
      if (ps.si_pct != null) items.push(['SFC空头SI% / DTC', fx(ps.si_pct, 2) + '% / ' + (ps.dtc != null ? fx(ps.dtc, 1) + '天' : '—'), ps.si_pct >= 5 ? 'down' : '']);
      if (ps.daily_sr != null) items.push(['最新日沽空占比', fx(ps.daily_sr, 1) + '%', ps.daily_sr >= 25 ? 'down' : '']);
      if (ps.ah_prem != null) items.push(['A/H溢价率(分位)', (ps.ah_prem > 0 ? '+' : '') + fx(ps.ah_prem, 1) + '%' + (ps.ah_prem_pct != null ? ' (P' + fx(ps.ah_prem_pct, 0) + ')' : ''), '']);
      if (ps.latest_event) items.push(['近期公司事件', ps.latest_event, '']);
      if (items.length) {
        h += '<div class="se-pos"><div class="se-pos-lbl">跨模块资金筹码快照</div><div class="se-pos-grid">'
          + items.map(function (kv) {
            return '<div class="se-pos-item"><span>' + esc(kv[0]) + '</span><b' + (kv[2] ? ' class="' + kv[2] + '"' : '') + '>' + esc(kv[1]) + '</b></div>';
          }).join('') + '</div></div>';
      }
    }
    // 投资核心逻辑（开头）
    if (s.thesis) {
      h += '<div class="se-thesis"><div class="se-thesis-lbl">投资核心逻辑 <span class="se-judgement">研判</span></div><p>' + esc(s.thesis) + '</p></div>';
    }
    // 两列网格
    h += '<div class="se-grid">';
    // ① 一致预期与预期差
    h += '<div class="se-box"><div class="se-bt">① 券商一致预期与前瞻PE <span class="se-src">' + esc(c.source || '—') + '</span></div>';
    if (c.valid && c.eps && c.eps.length) {
      h += '<table class="se-mini"><thead><tr><th>财年</th><th>EPS一致预期</th><th>对应PE</th></tr></thead><tbody>';
      var n = Math.min(c.eps.length, 4);
      for (var i = 0; i < n; i++) {
        var y = c.years[i], e = c.eps[i];
        var fpe = (c.forward_pe || []).filter(function (x) { return x.year === y; })[0];
        h += '<tr><td>' + esc(y) + '</td><td>' + fx(e, s.market === 'HK' ? 1 : 3) + ' <span class="u">' + (s.market === 'HK' ? '分' : '元') + '</span></td>'
          + '<td>' + (fpe ? fx(fpe.pe, 1) + '×' : '—') + '</td></tr>';
      }
      h += '</tbody></table>';
      if (c.org_n) h += '<div class="se-note">覆盖券商 <b>' + esc(Number.isFinite(+c.org_n) ? Math.round(+c.org_n) : c.org_n) + '</b> 家' + (c.latest ? ' · 最新 ' + esc(c.latest) : '') + '</div>';
      if (c.target_med) h += '<div class="se-note">目标价中位 <b>' + esc(c.target_med) + '</b>' + (c.target_lo && c.target_hi ? '（' + esc(c.target_lo) + '–' + esc(c.target_hi) + '）' : '') + '</div>';
      else if (c.target_hi) h += '<div class="se-note">目标价上限 <b>' + esc(c.target_hi) + '</b></div>';
      if (c.ratings) {
        var rt = Object.keys(c.ratings).map(function (k) { return esc(k) + ' ' + c.ratings[k]; }).join(' · ');
        h += '<div class="se-note">评级分布：' + rt + '</div>';
      }
    } else {
      h += '<div class="se-empty">该股当前无券商一致预期覆盖（或数据缺失）。</div>';
    }
    h += '</div>';
    // ② 现金 / EV / runway
    h += '<div class="se-box"><div class="se-bt">② 现金 · EV · 融资风险</div>'
      + '<div class="se-kv"><span>总市值</span><b>' + (s.mcap != null ? fx(s.mcap, 0) + '亿' : '—') + '</b></div>'
      + '<div class="se-kv"><span>现金及等价物</span><b>' + (s.cash_yi != null ? fx(s.cash_yi, 1) + '亿' : '—') + '</b></div>'
      + '<div class="se-kv"><span>有息负债</span><b>' + (s.debt_yi != null ? fx(s.debt_yi, 1) + '亿' : '—') + '</b></div>'
      + '<div class="se-kv"><span>净现金</span><b class="' + ((s.netcash_yi || 0) > 0 ? 'up' : '') + '">' + (s.netcash_yi != null ? fx(s.netcash_yi, 1) + '亿' : '—') + '</b></div>'
      + '<div class="se-kv"><span>企业价值 EV</span><b>' + (s.ev != null ? fx(s.ev, 0) + '亿' : '—') + '</b></div>'
      + '<div class="se-kv"><span>经营现金流</span><b>' + (s.cfo_yi != null ? fx(s.cfo_yi, 1) + '亿' : '—') + (s.cfo_np != null ? ' (收现比 ' + fx(s.cfo_np, 0) + '%)' : '') + '</b></div>'
      + (s.dso != null ? '<div class="se-kv"><span>应收账款周转天数(DSO)</span><b>' + fx(s.dso, 0) + ' 天</b></div>' : '')
      + (s.debt_ratio != null ? '<div class="se-kv"><span>资产负债率</span><b>' + fx(s.debt_ratio, 1) + '%</b></div>' : '')
      + (s.runway ? '<div class="se-kv"><span>现金 runway</span><b class="down">' + fx(s.runway, 1) + ' 年</b></div>' : '')
      + (s.runway_note ? '<div class="se-note">' + esc(s.runway_note) + '</div>' : '')
      + (s.fin_src ? '<div class="se-src">' + esc(s.fin_src) + '</div>' : '')
      + '</div>';
    // ③ 管线 rNPV
    h += '<div class="se-box"><div class="se-bt">③ 重点管线 <span class="se-note-inline">' + ((s.pipeline || []).length) + ' 条 · 按重要性排序</span></div>';
    if (s.pipeline && s.pipeline.length) {
      h += '<ul class="se-pipe">';
      s.pipeline.forEach(function (a) {
        h += '<li><b>' + esc(a.drug) + '</b> <span class="pill t-gray">' + esc(a.phase || a.stage || '') + '</span>'
          + (a.target ? '<div class="se-pipe-m">' + esc(a.target) + '</div>' : '')
          + (a.verdict ? '<div class="se-pipe-v">' + esc(a.verdict) + '</div>' : '')
          + (a.bd ? '<div class="se-pipe-bd">' + esc(a.bd) + '</div>' : '') + '</li>';
      });
      h += '</ul>';
    } else {
      h += '<div class="se-empty">暂无深度管线资产条目。</div>';
    }
    h += '</div>';
    // ④ 多空论点（支持多条论点：bulls[]/bears[]，兼容旧 bull/bear 字符串）
    function ptsHTML(arr, fallback) {
      var list = (arr && arr.length) ? arr : (fallback ? [fallback] : []);
      if (!list.length) return '<p>—</p>';
      return '<ol class="se-pts">' + list.map(function (p) {
        return '<li>' + esc(p) + '</li>';
      }).join('') + '</ol>';
    }
    h += '<div class="se-box se-bb"><div class="se-bt">④ 多空论点 <span class="se-judgement">研判观点</span>'
      + '<span class="se-note-inline">' + (s.bulls||[]).length + ' 多 / ' + (s.bears||[]).length + ' 空</span></div>'
      + '<div class="se-bull"><span class="se-lbl up">多头逻辑</span>' + ptsHTML(s.bulls, s.bull) + '</div>'
      + '<div class="se-bear"><span class="se-lbl down">空头/风险</span>' + ptsHTML(s.bears, s.bear) + '</div>'
      + '</div>';
    h += '</div>';
    // ⑤ 核心资产深度拆解（全宽）
    h += '<div class="se-full">';
    h += '<div class="se-box se-deep"><div class="se-bt">⑤ 核心资产深度拆解 <span class="se-judgement">含研判</span></div>';
    if (s.deep_assets && s.deep_assets.length) {
      s.deep_assets.forEach(function (a, ai) {
        h += '<div class="se-asset"><div class="se-asset-name">' + esc(a.name) + '</div>'
          + '<div class="se-asset-row"><span class="se-dl">市场空间 TAM/SAM</span><span class="se-dr">' + esc(a.tam) + '</span></div>'
          + '<div class="se-asset-row"><span class="se-dl">核心临床数据</span><span class="se-dr">' + esc(a.data) + '</span></div>'
          + '<div class="se-asset-row"><span class="se-dl">差异化壁垒</span><span class="se-dr">' + esc(a.moat) + '</span></div>'
          + '</div>';
      });
    } else {
      h += '<div class="se-empty">暂无核心资产深度拆解数据。</div>';
    }
    h += '</div>';
    // ⑥ BD授权 / 商业合作（全宽，每家≥3条，按重要性排序）
    h += '<div class="se-box se-bd"><div class="se-bt">⑥ BD授权 / 商业合作 <span class="se-note-inline">' + (s.n_bd || (s.bd || []).length) + ' 条 · 按重要性排序</span></div>';
    if (s.bd && s.bd.length) {
      h += '<table class="se-mini se-bd-table"><thead><tr><th>日期</th><th>合作方</th><th>品种/项目</th><th>首付(亿$)</th><th>总额(亿$)</th><th>来源</th></tr></thead><tbody>';
      s.bd.forEach(function (b) {
        var amt = (b.upfront != null ? fx(b.upfront, 2) : '—');
        var ttl = (b.total != null ? fx(b.total, 1) : '—');
        h += '<tr><td>' + esc(b.date || '—') + '</td>'
          + '<td>' + esc(b.partner || '—') + '</td>'
          + '<td>' + esc(b.asset || '—') + (b.note ? '<div class="se-pipe-m">' + esc(b.note) + '</div>' : '') + '</td>'
          + '<td>' + amt + '</td><td>' + ttl + '</td>'
          + '<td>' + esc(b.src || '—') + '</td></tr>';
      });
      h += '</tbody></table>';
      h += '<div class="se-note">器械/服务/中药/原料药型公司无传统 License-out，列真实商业合作并标注性质；金额单位亿美元，未披露显示—。</div>';
    } else {
      h += '<div class="se-empty">暂无可核验的BD授权/商业合作条目。</div>';
    }
    h += '</div>';
    // ⑦ 未来12-18月核心催化剂（全宽）
    h += '<div class="se-box se-cat"><div class="se-bt">⑦ 未来 12–18 个月核心催化剂 <span class="se-note-inline">按时间正序</span></div>';
    if (s.deep_catalysts && s.deep_catalysts.length) {
      h += '<div class="se-cat-list">';
      s.deep_catalysts.forEach(function (c) {
        var tone = /读出|数据/.test(c.type) ? 't-blue' : (/监管|获批|BTD|IND|NDA/.test(c.type) ? 't-gold' : (/BD|交易|商业|业绩/.test(c.type) ? 't-up' : 't-gray'));
        h += '<div class="se-cat-item"><span class="se-cat-date">' + esc(c.date) + '</span>'
          + '<span class="pill ' + tone + '">' + esc(c.type) + '</span>'
          + '<span class="se-cat-text">' + esc(c.text) + '</span></div>';
      });
      h += '</div>';
    } else {
      h += '<div class="se-empty">暂无明确催化剂日程。</div>';
    }
    h += '</div></div>';
    return h;
  }

  var seCharts = [];
  function initSeChart(body, s) {
    if (!window.echarts || !s || !s.px_series || !s.px_series.length) return;
    var el = body.querySelector('.se-px-ec');
    if (!el) return;
    var ins = echarts.getInstanceByDom(el);
    if (ins) { try { ins.dispose(); } catch (_) {} }
    var dates = s.px_series.map(function (x) { return x[0]; });
    var px = s.px_series.map(function (x) { return x[1]; });
    var vol = (s.vol_series || []).map(function (x) { return x[1]; });
    var up = (s.chg_2y || 0) >= 0;
    var lineC = up ? '#c8322b' : '#1f8a5f';  // 中国习惯：涨红跌绿
    var option = {
      animationDuration: 500,
      grid: { left: 8, right: 8, top: 26, bottom: 20, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'cross' },
        textStyle: { fontSize: 11 },
        formatter: function (ps) {
          if (!ps || !ps.length) return '';
          var d = ps[0].axisValue; var out = '<b>' + d + '</b>';
          ps.forEach(function (p) {
            if (p.seriesName === '股价(前复权)') out += '<br/>股价：' + fx(p.value, 2);
            else out += '<br/>成交量：' + (p.value >= 10000 ? fx(p.value / 10000, 1) + '万' : fx(p.value, 0)) + (s.vol_unit || '');
          });
          return out;
        } },
      legend: { top: 0, right: 0, itemWidth: 14, itemHeight: 8, textStyle: { color: '#6b7580', fontSize: 10 },
        data: ['股价(前复权)', '成交量'] },
      xAxis: { type: 'category', data: dates, boundaryGap: true,
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: '#8b95a0', fontSize: 9, interval: Math.max(0, Math.floor(dates.length / 6)) } },
      yAxis: [
        { type: 'value', scale: true, position: 'left', splitLine: { lineStyle: { color: '#f0f2f5' } },
          axisLabel: { color: '#8b95a0', fontSize: 9, formatter: function (v) { return fx(v, v >= 100 ? 0 : 1); } }, axisLine: { show: false }, axisTick: { show: false } },
        { type: 'value', position: 'right', splitLine: { show: false },
          axisLabel: { color: '#aab2bb', fontSize: 9, formatter: function (v) { return v >= 10000 ? (v / 10000) + '万' : v; } }, axisLine: { show: false }, axisTick: { show: false } }
      ],
      series: [
        { name: '成交量', type: 'bar', yAxisIndex: 1, data: vol, barMaxWidth: 6,
          itemStyle: { color: 'rgba(120,150,180,.28)' } },
        { name: '股价(前复权)', type: 'line', yAxisIndex: 0, data: px, smooth: true, symbol: 'none',
          lineStyle: { width: 2, color: lineC },
          areaStyle: { color: up ? 'rgba(200,50,43,.08)' : 'rgba(31,138,95,.08)' } }
      ]
    };
    try { var c = echarts.init(el, null, { renderer: 'canvas' }); c.setOption(option); seCharts.push(c); } catch (_) {}
  }

  function bindStockExplorer() {
    document.querySelectorAll('.se-card').forEach(function (card) {
      var sel = card.querySelector('.se-sel'), body = card.querySelector('.se-body');
      if (!sel || !body) return;
      var stocks = window.SECTOR_DATA.tabs.filter(function (t) { return t.id === 'stockview'; })[0].blocks[0].stocks;
      function load() {
        var s = stocks.filter(function (x) { return x.name === sel.value; })[0];
        if (s) { body.innerHTML = sePanelHTML(s); initSeChart(body, s); }
      }
      sel.addEventListener('change', load);
      load();  // 默认显示第一家
    });
  }

  /* ========== V9: 地区标签切换（BD授权：中国/美国） ========== */
  function regionTabsHTML(b) {
    var regions = b.regions || [], groups = b.groups || {}, def = b.default || (regions[0] && regions[0].key);
    function renderBlocks(list) {
      return (list || []).map(function (sub) {
        switch (sub.type) {
          case 'chart': return chartHTML(sub);
          case 'milestone': return milestoneHTML(sub);
          case 'table': return sub.foldByCompany ? bdCompanyTableHTML(sub) : tableHTML(sub);
          case 'network': return networkHTML(sub);
          case 'dealExplorer': return dealExplorerHTML(sub);
          case 'viewpoint': return viewpointHTML(sub);
          case 'prose': return proseHTML(sub);
          default: return '';
        }
      }).join('');
    }
    var h = '<div class="card regionTabs" data-id="' + esc(b.id || '') + '">'
      + '<div class="rt-bar">' + regions.map(function (r, i) {
        return '<button type="button" class="rt-btn' + (r.key === def ? ' on' : '') + '" data-rk="' + esc(r.key) + '" onclick="window.__rtSwitch(this,' + i + ')">' + esc(r.label) + '</button>';
      }).join('') + '</div>';
    regions.forEach(function (r, ri) {
      h += '<div class="rt-panel' + (r.key === def ? ' on' : '') + '" data-rk="' + esc(r.key) + '">'
        + renderBlocks(groups[r.key]) + '</div>';
    });
    h += '</div>';
    return h;
  }
  // 全局切换函数（内联 onclick 调用，避免重复绑定问题）
  window.__rtSwitch = function (btn, idx) {
    var wrap = btn.closest('.regionTabs'); if (!wrap) return;
    var btns = wrap.querySelectorAll('.rt-btn'), panels = wrap.querySelectorAll('.rt-panel');
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('on', i === idx);
    for (var j = 0; j < panels.length; j++) panels[j].classList.toggle('on', j === idx);
    setTimeout(function () {
      if (window.EC && EC.resizeAll) EC.resizeAll();
      if (window.echarts) {
        var act = wrap.querySelector('.rt-panel.on');
        if (act) act.querySelectorAll('.ec').forEach(function (el) {
          var ins = echarts.getInstanceByDom(el); if (ins) ins.resize();
        });
      }
    }, 120);
  };

  function bindRegionTabs() {
    document.querySelectorAll('.regionTabs').forEach(function (wrap) {
      var btns = Array.prototype.slice.call(wrap.querySelectorAll('.rt-btn'));
      btns.forEach(function (btn, idx) {
        btn.addEventListener('click', function () {
          var liveWrap = document.querySelector('.regionTabs[data-id="' + (wrap.getAttribute('data-id') || '') + '"]') || wrap;
          var liveBtns = liveWrap.querySelectorAll('.rt-btn');
          var livePanels = liveWrap.querySelectorAll('.rt-panel');
          liveBtns.forEach(function (x, xi) { x.classList.toggle('on', xi === idx); });
          livePanels.forEach(function (p, pi) { p.classList.toggle('on', pi === idx); });
          // 切到含图表的面板后触发 resize
          setTimeout(function () {
            if (window.EC) window.EC.resizeAll && window.EC.resizeAll();
            if (window.echarts) {
              var active = liveWrap.querySelector('.rt-panel:not([style*="none"])');
              if (active) active.querySelectorAll('.ec').forEach(function (el) {
                var ins = echarts.getInstanceByDom(el); if (ins) ins.resize();
              });
            }
          }, 120);
        });
      });
    });
  }

  function newscardHTML(b) {
    var items = b.items || [];
    var h = '<div class="card news-card"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div><div class="news-list">';
    items.slice().sort(function (a, z) { return String(z.date).localeCompare(String(a.date)); }).forEach(function (n) {
      h += '<div class="news-item"><div class="news-top"><span class="news-tag">' + esc(n.tag) + '</span><span class="news-date">' + esc(n.date) + '</span></div>'
        + '<div class="news-title">' + esc(n.title) + '</div>'
        + '<div class="news-sum">' + esc(n.summary) + '</div>'
        + '<div class="news-impact">影响：' + esc(n.impact) + ' <span class="news-src">｜来源：' + srcLink(n.src, n.url) + '</span></div></div>';
    });
    h += '</div>' + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }

  /* V3 组件：可展开公司催化/风险表 —— 点击公司名展开完整列表 */
  function expandtableHTML(b) {
    var cols = b.columns || [], rows = b.rows || [];
    var h = '<div class="card tablecard v2table expandtable" data-id="' + esc(b.id || '') + '"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '数据表') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      + '<div class="st-ctrl"><input class="st-search" type="search" placeholder="搜索公司/代码/子板块…" />'
      + (b.filterKey ? '<select class="st-filter">' + (b.filterOpts || []).map(function (o) { return '<option value="' + esc(o.value) + '">' + esc(o.label) + '</option>'; }).join('') + '</select>' : '')
      + '<span class="st-count"></span><span class="expand-hint">▸ 点击公司名展开催化与风险</span></div>'
      + '<div class="t-scroll"><table class="dtable"><thead><tr>' + cols.map(function (c, i) {
        return '<th class="' + (c.align === 'left' ? 'tl' : 'tr') + ' sortable" data-key="' + esc(c.key || '') + '" data-i="' + i + '">' + esc(c.label) + (c.unit ? '<span class="th-u">' + esc(c.unit) + '</span>' : '') + '</th>';
      }).join('') + '</tr></thead><tbody>';
    rows.forEach(function (r, ri) {
      h += '<tr class="exp-row" data-filter="' + esc(r[b.filterKey] || '') + '" data-search="' + esc((b.searchKeys || []).map(function (k) { return r[k] || ''; }).join('|').toLowerCase()) + '">'
        + cols.map(function (c) {
          if (c.key === b.nameKey) {
            return '<td class="tl"><span class="exp-name" data-ri="' + ri + '">▸ ' + esc(r[c.key]) + '</span></td>';
          }
          return cellHTML(c, r);
        }).join('') + '</tr>';
      // 详情行
      var d = r[b.detailKey] || {};
      var ups = d.catalysts || [], downs = d.risks || [];
      h += '<tr class="exp-detail" data-detail="' + ri + '" style="display:none"><td colspan="' + cols.length + '"><div class="exp-grid">'
        + '<div class="exp-col exp-up"><div class="exp-col-h">上行催化</div><ul>' + ups.map(function (x) { return '<li>' + (x.html || esc(x)) + '</li>'; }).join('') + '</ul></div>'
        + '<div class="exp-col exp-down"><div class="exp-col-h">下行风险 / 证伪条件</div><ul>' + downs.map(function (x) { return '<li>' + (x.html || esc(x)) + '</li>'; }).join('') + '</ul></div>'
        + '</div>' + (d.note ? '<div class="tc-note">' + d.note + '</div>' : '') + '</td></tr>';
    });
    h += '</tbody></table></div>' + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }

  function bindExpandTable() {
    document.querySelectorAll('.expandtable').forEach(function (card) {
      card.querySelectorAll('.exp-name').forEach(function (nm) {
        nm.addEventListener('click', function () {
          var ri = nm.getAttribute('data-ri');
          var det = card.querySelector('.exp-detail[data-detail="' + ri + '"]');
          if (!det) return;
          var open = det.style.display !== 'none';
          det.style.display = open ? 'none' : 'table-row';
          nm.textContent = (open ? '▸ ' : '▾ ') + nm.textContent.replace(/^[▸▾]\s*/, '');
        });
      });
    });
  }

  /* V3 组件：统一时间线表格（倒叙，合并政策/集采/审批/BD/临床/学术会议） */
  function timelineTableHTML(b) {
    // V7：正序（自当前往未来），已发生事件在数据层已剔除
    var evs = (b.events || []).slice().sort(function (a, z) { return String(a.date).localeCompare(String(z.date)); });
    var h = '<div class="card tablecard v2table" data-id="' + esc(b.id || '') + '"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '统一事件时间线') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      + '<div class="st-ctrl"><input class="st-search" type="search" placeholder="搜索事件/来源…" />'
      + '<select class="st-filter"><option value="">全部类型</option>'
      + (b.typeOpts || []).map(function (o) { return '<option value="' + esc(o) + '">' + esc(o) + '</option>'; }).join('')
      + '</select><span class="st-count"></span></div>'
      + '<div class="t-scroll"><table class="dtable"><thead><tr>'
      + '<th class="tl sortable" data-i="0">日期</th><th class="tl sortable" data-i="1">类型</th>'
      + '<th class="tl sortable" data-i="2">事件</th><th class="tl">要点</th>'
      + '<th class="tl">影响</th><th class="tl">来源</th></tr></thead><tbody>';
    evs.forEach(function (e) {
      var conf = e.conf >= 100 ? '确定' : (e.conf >= 80 ? '公开日程' : '惯例推测');
      var cc = e.conf >= 100 ? 'c100' : (e.conf >= 80 ? 'c80' : 'c50');
      var imp = e.impact || '—';
      var icls = /利好|偏多|阳性|兑现|重估|加速/.test(imp) ? 'up' : (/利空|承压|不确定|风险|落空/.test(imp) ? 'down' : '');
      h += '<tr data-filter="' + esc(e.type || '') + '" data-search="' + esc((e.title + ' ' + e.src + ' ' + (e.desc || '')).toLowerCase()) + '">'
        + '<td class="tl">' + esc(e.date) + '</td>'
        + '<td class="tl"><span class="pill ' + (e.type === '学术会议' ? 't-purple' : (e.type === '临床' ? 't-blue' : '')) + '">' + esc(e.type || '事件') + '</span></td>'
        + '<td class="tl"><b>' + esc(e.title) + '</b></td>'
        + '<td class="tl">' + esc(e.desc || '') + '</td>'
        + '<td class="tl"><span class="' + icls + '">' + esc(imp) + '</span> <span class="tl-conf ' + cc + '">' + conf + '</span></td>'
        + '<td class="tl">' + esc(e.src || '') + '</td>'
        + '</tr>';
    });
    h += '</tbody></table></div>' + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }

  /* V4 组件：管线浏览器 —— 按公司/管线筛选，点击公司展开其管线 */
  function readoutHTML(txt) {
    if (!txt || txt === '—') return '—';
    var seg = String(txt).split('｜').map(function (x) { return x.trim(); }).filter(Boolean);
    if (!seg.length) return '—';
    var h = '<div class="pe-readout">';
    seg.forEach(function (x) {
      var isSale = /^销售[：:]/.test(x), isRead = /^(预计读出|读出)[：:]/.test(x);
      var cl = isSale ? 'ro-sale' : (isRead ? 'ro-read' : 'ro-na');
      h += '<span class="' + cl + '">' + esc(x) + '</span>';
    });
    return h + '</div>';
  }
  function pipeexplorerHTML(b) {
    var cos = b.companies || [];
    var h = '<div class="card tablecard v2table pipeexp" data-id="' + esc(b.id||'') + '"><div class="tc-h"><div>'
      + '<div class="tc-title">' + esc(b.title||'研发管线浏览器') + '</div>'
      + (b.subtitle?'<div class="tc-sub">'+esc(b.subtitle)+'</div>':'') + '</div>'
      + '<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      + '<div class="st-ctrl"><select class="pe-co"><option value="">全部公司('+cos.length+')</option>'
      + cos.map(function(c){return '<option value="'+esc(c.co)+'">'+esc(c.co)+' ('+c.n+')</option>';}).join('')
      + '</select><input class="st-search" type="search" placeholder="搜索药物/靶点/适应症…" />'
      + '<span class="st-count"></span><span class="expand-hint">▸ 点击公司名展开其管线</span></div>'
      + '<div class="pe-list">';
    cos.forEach(function(c, ci){
      var assets = c.assets || [];
      h += '<details class="pe-co-block" data-co="'+esc(c.co)+'" data-search="'+esc((c.co+' '+assets.map(function(a){return [a.drug,a.target,a.indication].join(' ');}).join(' ')).toLowerCase())+'">'
        + '<summary class="pe-sum"><span class="pe-co-name">'+esc(c.co)+'</span>'
        + '<span class="pe-n">'+assets.length+' 项管线</span>'
        + '<span class="pe-targets">'+esc(assets.slice(0,3).map(function(a){return a.target;}).filter(Boolean).join(' · '))+'</span>'
        + '<span class="cg-arrow">▾</span></summary><div class="pe-body"><table class="dtable pe-table"><thead><tr>'
        + '<th class="tl">药物/靶点</th><th class="tl">适应症</th><th class="tl">阶段</th><th class="tl">NCT</th>'
        + '<th class="tl">关键读出</th><th class="tl">BD / 研判</th><th class="tl">来源</th></tr></thead><tbody>';
      assets.forEach(function(a){
        h += '<tr><td class="tl"><b>'+esc(a.drug)+'</b>'+(a.target?'<div class="pe-sub">'+esc(a.target)+'</div>':'')+'</td>'
          + '<td class="tl">'+esc(a.indication||'—')+'</td>'
          + '<td class="tl"><span class="pill '+(/III|P3|上市/.test(a.stage||'')?'t-blue':'')+'">'+esc(a.stage||'—')+'</span></td>'
          + '<td class="tl">'+(a.nct?'<a href="https://clinicaltrials.gov/study/'+esc(a.nct)+'" target="_blank" rel="noopener">'+esc(a.nct)+'</a>':'—')+'</td>'
          + '<td class="tl">'+readoutHTML(a.readout)+'</td>'
          + '<td class="tl">'+esc(a.bd||'—')+(a.verdict?'<div class="pe-sub">'+esc(a.verdict)+'</div>':'')+'</td>'
          + '<td class="tl">'+esc(a.src||'—')+'</td></tr>';
      });
      h += '</tbody></table></div></details>';
    });
    h += '</div>' + (b.note?'<div class="tc-note">'+b.note+'</div>':'') + '</div>';
    return h;
  }
  function bindPipeExplorer() {
    document.querySelectorAll('.pipeexp').forEach(function(card){
      var sel=card.querySelector('.pe-co'), input=card.querySelector('.st-search'), cnt=card.querySelector('.st-count');
      var blocks=Array.prototype.slice.call(card.querySelectorAll('.pe-co-block'));
      function apply(){
        var co=sel?sel.value:'', q=(input?input.value:'').trim().toLowerCase(), n=0, shown=0;
        blocks.forEach(function(bl){
          var okCo=!co||bl.dataset.co===co, okQ=!q||(bl.dataset.search||'').indexOf(q)>=0;
          var show=okCo&&okQ; bl.style.display=show?'':'none';
          if(show){shown++; n+=bl.querySelectorAll('tbody tr').length;
            if(q){ bl.open=true; }
          }
        });
        if(cnt) cnt.textContent=shown+' 家公司 / '+n+' 项管线';
      }
      if(sel) sel.addEventListener('change',apply);
      if(input) input.addEventListener('input',apply);
      var btn=card.querySelector('.csvbtn');
      if(btn&&window.EC&&EC.downloadCSV) btn.onclick=function(e){
        e.stopPropagation();
        var data=[['公司','药物','靶点','适应症','阶段','NCT','关键读出','BD/研判','来源']];
        blocks.forEach(function(bl){ if(bl.style.display==='none')return; var co=bl.dataset.co;
          bl.querySelectorAll('tbody tr').forEach(function(tr){
            var c=tr.children; data.push([co,c[0].innerText.trim(),c[0].querySelector('.pe-sub')?c[0].querySelector('.pe-sub').innerText:'',c[1].innerText,c[2].innerText,c[3].innerText,c[4].innerText,c[5].innerText,c[6].innerText]);
          });
        });
        EC.downloadCSV('pipeline.csv',data);
      };
      apply();
    });
  }

  /* V4 组件：监管审批表（FDA/NMPA，倒叙，核心30高亮，批准/拒绝分色）
     V16：每条事件可展开「事件前后一周公司股价走势」——按市场判断公告盘中/盘前/盘后，锚定首个可反应交易日 T0 */
  var eventChartRegs = [];
  function regtableHTML(b) {
    var evs=(b.events||[]).slice().sort(function(a,z){return String(z.date).localeCompare(String(a.date));});
    var h='<div class="card tablecard v2table regtable" data-id="'+esc(b.id||'')+'"><div class="tc-h"><div>'
      +'<div class="tc-title">'+esc(b.title||'监管审批时间线')+'</div>'
      +(b.subtitle?'<div class="tc-sub">'+esc(b.subtitle)+'</div>':'')+'</div>'
      +'<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      +'<div class="st-ctrl"><input class="st-search" type="search" placeholder="搜索产品/公司/适应症…" />'
      +'<select class="st-filter"><option value="">全部市场</option><option value="FDA">FDA</option><option value="NMPA">NMPA</option></select>'
      +'<span class="st-count"></span><span class="ev-hint">▸ 点「走势」看事件前后一周公司股价</span></div>'
      +'<div class="t-scroll"><table class="dtable"><thead><tr>'
      +'<th class="tl sortable" data-i="0">日期</th><th class="tl">市场</th><th class="tl">决定</th>'
      +'<th class="tl">产品</th><th class="tl">公司</th><th class="tl">适应症</th><th class="tl">来源</th><th class="tl">走势</th></tr></thead><tbody>';
    evs.forEach(function(e,ei){
      var rej=/拒绝|CRL/.test(e.decision||'');
      var dcls=rej?'down':(/批准/.test(e.decision||'')?'up':'');
      var hasPx=!!(e.evpx && e.evpx.cos && e.evpx.cos.length);
      var rk = eventChartRegs.push(e) - 1;
      h+='<tr class="ev-row" data-rk="'+rk+'" data-filter="'+esc(e.market)+'" data-search="'+esc((e.product+' '+e.co+' '+e.indication).toLowerCase())+'">'
        +'<td class="tl">'+esc(e.date)+'</td>'
        +'<td class="tl"><span class="pill '+(e.market==='FDA'?'t-blue':'t-purple')+'">'+esc(e.market)+'</span></td>'
        +'<td class="tl"><span class="'+dcls+'">'+esc(e.decision)+'</span></td>'
        +'<td class="tl"><b>'+esc(e.product)+'</b>'+(e.core?' <span class="core-tag">核心30</span>':'')+'</td>'
        +'<td class="tl">'+esc(e.co)+'</td><td class="tl">'+esc(e.indication||'—')+'</td>'
        +'<td class="tl">'+srcLink(e.src, e.url)+'</td>'
        +'<td class="tl">'+(hasPx?'<button type="button" class="ev-toggle btn-mini">▸ 走势</button>':'<span class="ev-na">—</span>')+'</td>'
        +'</tr>';
      if (hasPx) {
        h+='<tr class="ev-detail-row" data-rk="'+rk+'" style="display:none"><td colspan="8"><div class="ev-detail">'+eventDetailHTML(e)+'</div></td></tr>';
      }
    });
    h+='</tbody></table></div>'+(b.note?'<div class="tc-note">'+b.note+'</div>':'')+'</div>';
    return h;
  }
  function retBadge(v, label) {
    if (v == null) return '<span class="ev-ret"><em>'+label+'</em><b>—</b></span>';
    var c = v>0?'up':(v<0?'down':'');
    return '<span class="ev-ret"><em>'+label+'</em><b class="'+c+'">'+(v>0?'+':'')+fx(v,1)+'%</b></span>';
  }
  function eventDetailHTML(e) {
    var p=e.evpx||{}, cos=p.cos||[];
    var sessName = p.sessLabel||p.sess||'—';
    var sessCls = p.sess==='pre'?'evs-pre':(p.sess==='intra'?'evs-intra':(p.sess==='post'||p.sess==='weekend'?'evs-post':''));
    var h='<div class="ev-meta">'
      + '<div class="ev-meta-l"><span class="ev-ann-lbl">公告时点</span><b>'+esc(p.announce||e.date)+'</b>'
      + '<span class="ev-sess '+sessCls+'">'+esc(sessName)+'</span>'
      + '<span class="ev-t0">首个可反应交易日 T0 = <b>'+esc(cos[0]?cos[0].t0:'—')+'</b></span></div>'
      + '<div class="ev-note">'+esc(p.note||'')+'</div></div>';
    h+='<div class="ev-charts">';
    cos.forEach(function(co){
      var series=co.series||[];
      h+='<div class="ev-card"><div class="ev-card-h"><div class="ev-co">'+esc(co.name)+' <span class="ev-mkt">'+esc(co.mkt)+'</span></div>'
        + '<div class="ev-rets">'+retBadge(co.pre5,'前5日')+retBadge(co.d0,'T0')+retBadge(co.d1,'T+1')+retBadge(co.d5,'T+5')+'</div></div>'
        + '<div class="ev-ec" data-series=\''+JSON.stringify(series).replace(/'/g,"&#39;")+'\' data-t0="'+esc(co.t0)+'"></div>' 
        + '<div class="ev-src">前复权日K（腾讯，处理拆股/除权）· T-6 至 T+6 交易日 · 竖线为 T0</div></div>';
    });
    h+='</div>';
    return h;
  }

  function bindEventCharts() {
    document.querySelectorAll('.regtable').forEach(function(card){
      // 显式初始化所有明细行为关闭（避免内联 style 被规范化后判空）
      card.querySelectorAll('.ev-detail-row').forEach(function(d){ d.style.display='none'; d.setAttribute('data-open','0'); });
      card.querySelectorAll('.ev-toggle').forEach(function(btn){
        btn.addEventListener('click',function(){
          var row=btn.closest('.ev-row'), rk=row&&row.getAttribute('data-rk');
          var det=card.querySelector('.ev-detail-row[data-rk="'+rk+'"]');
          if(!det) return;
          var open=det.getAttribute('data-open')==='1';
          det.style.display=open?'none':'table-row';
          det.setAttribute('data-open',open?'0':'1');
          btn.textContent=open?'▸ 走势':'▾ 收起';
          if(!open){
            setTimeout(function(){
              det.querySelectorAll('.ev-ec').forEach(function(el){
                if(el.getAttribute('data-inited')==='1') { var ins=echarts.getInstanceByDom(el); if(ins) ins.resize(); return; }
                var series;
                try{ series=JSON.parse(el.getAttribute('data-series')); }catch(_){ return; }
                if(!series||!series.length||!window.echarts) return;
                var dates=series.map(function(x){return x[0];});
                var vals=series.map(function(x){return x[1];});
                var t0=el.getAttribute('data-t0');
                var c=echarts.init(el,null,{renderer:'canvas'});
                c.setOption({
                  animation:false,
                  grid:{left:44,right:12,top:14,bottom:22},
                  tooltip:{trigger:'axis',formatter:function(ps){var p=ps[0];return p.axisValue+'<br/>收盘 '+p.value;}},
                  xAxis:{type:'category',data:dates,axisLabel:{fontSize:9,interval:Math.ceil(dates.length/6)},axisTick:{show:false}},
                  yAxis:{type:'value',scale:true,axisLabel:{fontSize:9},splitLine:{lineStyle:{color:'#eef1f4'}}},
                  series:[{type:'line',data:vals,smooth:false,symbol:'circle',symbolSize:4,
                    lineStyle:{color:'#2b5f8a',width:2},itemStyle:{color:'#2b5f8a'},
                    markLine:{silent:true,symbol:'none',label:{formatter:'T0',fontSize:10,color:'#b52d27',position:'insideEndTop'},
                      lineStyle:{color:'#c8322b',type:'dashed',width:1.5},data:[{xAxis:t0}]}}]
                });
                el.setAttribute('data-inited','1');
              });
            },60);
          }
        });
      });
    });
  }

  /* V4 组件：紧凑表 + 点击展开详情（适应症/靶点，无横向滚动） */
  function expandlistHTML(b) {
    var cols=b.columns||[], rows=b.rows||[];
    var h='<div class="card tablecard v2table expandlist" data-id="'+esc(b.id||'')+'"><div class="tc-h"><div>'
      +'<div class="tc-title">'+esc(b.title||'')+'</div>'
      +(b.subtitle?'<div class="tc-sub">'+esc(b.subtitle)+'</div>':'')+'</div>'
      +'<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      +'<div class="st-ctrl"><input class="st-search" type="search" placeholder="搜索…" />'
      +(b.filterKey?'<select class="st-filter"><option value="">全部领域</option>'
        +(b.filterOpts||[]).map(function(o){return '<option value="'+esc(o.value)+'">'+esc(o.label)+'</option>';}).join('')+'</select>':'')
      +'<span class="st-count"></span><span class="expand-hint">▸ 点击名称展开完整内容</span></div>'
      +'<div class="el-list">';
    rows.forEach(function(r,ri){
      var detailFields=b.detailFields||[];
      h+='<div class="el-item" data-filter="'+esc(r[b.filterKey]||'')+'" data-search="'+esc(JSON.stringify(r).toLowerCase())+'">'
        +'<div class="el-sum"><span class="el-name" data-ri="'+ri+'">▸ '+esc(r[b.nameKey||'name'])+'</span>'
        +'<span class="el-meta">'+detailFields.slice(0,2).map(function(f){return esc(f.label)+'：<b>'+esc(r[f.key]||'—')+'</b>';}).join('　')+'</span>'
        +'<span class="cg-arrow">▾</span></div>'
        +'<div class="el-detail" style="display:none">'
        +detailFields.map(function(f){return '<div class="el-field"><div class="el-k">'+esc(f.label)+'</div><div class="el-v">'+esc(r[f.key]||'—')+'</div></div>';}).join('')
        +(r.src?'<div class="el-field"><div class="el-k">来源</div><div class="el-v">'+esc(r.src)+'</div></div>':'')
        +'</div></div>';
    });
    h+='</div>'+(b.note?'<div class="tc-note">'+b.note+'</div>':'')+'</div>';
    return h;
  }
  function bindExpandList(){
    document.querySelectorAll('.expandlist').forEach(function(card){
      card.querySelectorAll('.el-sum').forEach(function(sum){
        sum.style.cursor = 'pointer';
        sum.addEventListener('click',function(){
          var item=sum.closest('.el-item'), det=item.querySelector('.el-detail'), nm=sum.querySelector('.el-name');
          var open=det.style.display!=='none'; det.style.display=open?'none':'block';
          if(nm) nm.textContent=(open?'▸ ':'▾ ')+nm.textContent.replace(/^[▸▾]\s*/,'');
        });
      });
    });
  }

  /* V4 组件：适应症-靶点互动图谱 */
  var graphRegs=[];
  function graphChartHTML(b){
    graphRegs.push(b);
    return '<div class="card chartcard"><div class="tc-h"><div><div class="tc-title">'+esc(b.title||'对应图谱')+'</div>'
      +(b.subtitle?'<div class="tc-sub">'+esc(b.subtitle)+'</div>':'')+'</div></div>'
      +'<div class="ec" id="graph-'+esc(b.id)+'" style="height:'+(b.height||520)+'px"></div>'
      +(b.note?'<div class="tc-note">'+b.note+'</div>':'')+'</div>';
  }
  function initGraphs(){
    if(!window.echarts)return;
    graphRegs.forEach(function(b){
      var el=document.getElementById('graph-'+b.id); if(!el)return;
      try{
        var g=b.graph||{}, c=echarts.init(el);
        c.setOption({
          animationDuration:600,
          tooltip:{formatter:function(p){var cs=(g.categories||[{name:'适应症'},{name:'靶点'}]); return p.dataType==='edge'?(p.data.source+' ↔ '+p.data.target):(p.data.name+'<br/>'+((cs[p.data.category]||{}).name||'节点'));}},
          legend:[{data:(g.categories||[{name:'适应症'},{name:'靶点'}]).map(function(c){return c.name;}),top:0,textStyle:{color:'#6b7580',fontSize:11}}],
          series:[{
            type:'graph',layout:'force',roam:true,draggable:true,
            force:{repulsion:260,edgeLength:[60,140],gravity:0.1},
            data:(g.nodes||[]).map(function(n){return Object.assign({},n,{symbolSize:n.value||7});}),
            links:g.links||[],categories:g.categories||[{name:'适应症'},{name:'靶点'}],
            label:{show:true,position:'right',formatter:'{b}',fontSize:10,color:'#101418'},
            lineStyle:{color:'source',curveness:0.1,opacity:0.5},
            emphasis:{focus:'adjacency',lineStyle:{width:3,opacity:1},label:{fontSize:12,fontWeight:'bold'}}
          }]
        });
        graphRegs._charts=graphRegs._charts||[]; graphRegs._charts.push(c);
      }catch(e){console.error('graph '+b.id,e);}
    });
  }

  function bindSearchTable() {
    document.querySelectorAll('.v2table').forEach(function (card) {
      var input = card.querySelector('.st-search'), sel = card.querySelector('.st-filter'),
          cnt = card.querySelector('.st-count'), tbody = card.querySelector('tbody');
      if (!tbody) return;
      var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr')).filter(function (r) {
        return !r.classList.contains('exp-detail') && !r.classList.contains('ev-detail-row');
      });
      function apply() {
        var q = (input ? input.value : '').trim().toLowerCase();
        var f = sel ? sel.value : '';
        var n = 0;
        rows.forEach(function (r) {
          var okF = !f || r.dataset.filter === f;
          var okQ = !q || (r.dataset.search || '').indexOf(q) >= 0 || r.innerText.toLowerCase().indexOf(q) >= 0;
          var show = okF && okQ; r.style.display = show ? '' : 'none'; if (show) n++;
          // 展开表：筛选时收起并隐藏对应的详情行
          var nm = r.querySelector('.exp-name');
          if (nm) {
            var det = tbody.querySelector('tr.exp-detail[data-detail="' + nm.getAttribute('data-ri') + '"]');
            if (det) { det.style.display = 'none'; nm.textContent = nm.textContent.replace(/^▾/, '▸'); }
          }
        });
        var unit = card.classList.contains('expandtable') ? ' 家' : ' 行';
        if (cnt) cnt.textContent = '显示 ' + n + ' / ' + rows.length + unit;
      }
      if (input) input.addEventListener('input', apply);
      if (sel) sel.addEventListener('change', apply);
      var foldBtn = card.querySelector('.fold-toggle');
      if (foldBtn) foldBtn.addEventListener('click', function () {
        var folded = card.classList.toggle('folded');
        foldBtn.textContent = folded ? ('显示完整清单（' + rows.length + '家）▾') : '收起清单 ▴';
      });
      var btn = card.querySelector('.csvbtn');
      if (btn && window.EC && EC.downloadCSV) {
        btn.onclick = function (e) {
          e.stopPropagation();
          var cols = Array.prototype.slice.call(card.querySelectorAll('thead th')).map(function (t) { return t.textContent.replace(/\s+/g, ' ').trim(); });
          var data = [cols];
          rows.forEach(function (r) {
            if (r.style.display === 'none') return;
            data.push(Array.prototype.slice.call(r.children).map(function (c) { return c.innerText.trim(); }));
          });
          EC.downloadCSV((card.dataset.id || 'table') + '.csv', data);
        };
      }
      apply();
    });
  }

  /* ---------- 医药专属：事件时间轴 / 合作方网络 / 比较器 ---------- */
  function truthHTML() {
    if (!D.meta.truthNote) return '';
    return '<div class="truth-banner"><span class="tb-dot"></span><b>数据真实性</b>' + esc(D.meta.truthNote) + '</div>';
  }

  function timelineHTML(b) {
    var evs = b.events || [];
    return '<div class="card timeline-card"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '事件时间轴') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="timeline">' + evs.map(function (e) {
        var conf = e.conf >= 100 ? '确定' : (e.conf >= 80 ? '公开日程' : '惯例推测');
        var cc = e.conf >= 100 ? 'c100' : (e.conf >= 80 ? 'c80' : 'c50');
        var imp = e.impact || '';
        var tone = /利好|催化|偏多|兑现|重估|落地|关键|获批/.test(imp) ? 'hot' : (/承压|风险|利空|空/.test(imp) ? 'cool' : '');
        return '<div class="tl-item"><div class="tl-date">' + esc(e.date) + '</div>'
          + '<div class="tl-node"></div><div class="tl-body"><div class="tl-title">' + esc(e.title)
          + ' <span class="tl-conf ' + cc + '">' + conf + ' ' + e.conf + '%</span></div>'
          + '<div class="tl-desc">' + esc(e.desc || '') + '</div>'
          + '<div class="tl-meta"><span class="pill ' + tone + '">' + esc(imp) + '</span><span>来源：' + esc(e.src || '—') + '</span></div>'
          + '</div></div>';
      }).join('') + '</div>' + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  var netRegs = [], netCharts = [];
  function networkHTML(b) {
    netRegs.push({ id: b.id, cfg: b, el: 'net-' + b.id });
    return '<div class="card chartcard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '关系网络') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="ec" id="net-' + b.id + '" style="height:' + (b.height || 540) + 'px"></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  // 递归查找某个 tab 下第一个 table 块（兼容 V9 起表格嵌在 regionTabs.groups 内）
  function findTableBlock(blocks) {
    for (var i = 0; i < (blocks || []).length; i++) {
      var b = blocks[i];
      if (!b) continue;
      if (b.type === 'table' && b.rows) return b;
      if (b.type === 'regionTabs' && b.groups) {
        var keys = Object.keys(b.groups);
        for (var k = 0; k < keys.length; k++) {
          var found = findTableBlock(b.groups[keys[k]]);
          if (found) return found;
        }
      }
    }
    return null;
  }

  function bdRows() {
    var tab = D.tabs.filter(function (t) { return t.id === 'bd'; })[0];
    if (!tab) return [];
    var tb = findTableBlock(tab.blocks);
    return tb ? (tb.rows || []) : [];
  }

  function initNetworks() {
    if (!window.echarts) return;
    netRegs.forEach(function (r) {
      var el = document.getElementById(r.el); if (!el) return;
      try {
        // 清除可能残留的旧实例（tab 切换时 DOM 被重建，实例标记可能失效）
        var old = echarts.getInstanceByDom(el);
        if (old) { try { old.dispose(); } catch (_) {} }
        el.removeAttribute('_echarts_instance_');
        var rows = bdRows(), nodes = [], links = [], seen = {};
        rows.forEach(function (row) {
          [row.co, row.partner].forEach(function (n) {
            if (!n) return;
            if (!seen[n]) { seen[n] = nodes.length; nodes.push({ name: n, value: 8 }); }
          });
          // 不在 link 上放 label（echarts5 graph 的 edge label 自定义 formatter 会偶发 dataIndex 异常）
          links.push({ source: row.co, target: row.partner, value: row.upfront || 0 });
        });
        var maxV = 8;
        nodes.forEach(function (n) {
          rows.forEach(function (row) { if (row.co === n.name) n.value = Math.max(n.value, 12 + (row.upfront || 0) * 2); });
          maxV = Math.max(maxV, n.value || 8);
        });
        nodes.forEach(function (n) { n.symbolSize = 12 + Math.round((n.value || 8) / maxV * 20); });
        var c = echarts.init(el);
        // 精简配置规避 echarts5 graph 的 dataIndex 异常（已验证：极简 circular 可正常渲染）
        c.setOption({
          series: [{
            type: 'graph', layout: 'circular',
            data: nodes, links: links,
            label: { show: true, formatter: '{b}' },
            lineStyle: { color: '#8aa9c4', width: 1.4, curveness: 0.12 }
          }]
        });
        netCharts.push(c);
      } catch (e) { console.error('network ' + r.id, e); }
    });
  }

  /* ---------- P0/P1 买方模块 ---------- */
  // 估值切换图：PE(NTM)/PS(NTM) 标签切换，复用 makeOption
  var dualChartRegs = [], dualCharts = [];
  function dualChartHTML(b) {
    var tabs = b.tabs || [];
    var h = '<div class="card chartcard dualChart" data-id="' + esc(b.id || '') + '"><div class="tc-h"><div>'
      + '<div class="tc-title">' + esc(b.title || '估值对比') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<div class="dc-tabs">' + tabs.map(function (t, i) {
          return '<button type="button" class="dc-tab' + (i === 0 ? ' on' : '') + '" data-i="' + i + '">' + esc(t.label) + '</button>';
        }).join('') + '</div></div>'
      + '<div class="ec" id="dc-' + esc(b.id || '') + '" style="height:' + (b.height || 400) + 'px"></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    dualChartRegs.push({ b: b, el: 'dc-' + (b.id || '') });
    return h;
  }
  function bindDualCharts() {
    if (!window.echarts || !window.EC) return;
    dualChartRegs.forEach(function (r) {
      var el = document.getElementById(r.el); if (!el) return;
      var c = echarts.init(el, null, { renderer: 'canvas' });
      dualCharts.push(c);
      function draw(i) {
        var t = r.b.tabs[i];
        var cfg = {
          x: t.x, series: [{ name: t.label, type: 'bar', data: t.data, colorBySign: false, color: '#2b5f8a', barWidth: '48%' }],
          yName: t.unit, csvName: (r.b.id || 'dual') + '_' + i,
          csv: [[t.label]] .concat((t.x || []).map(function (x, k) { return [x, t.data[k]]; }))
        };
        c.setOption(makeOption(cfg), true);
      }
      var card = el.closest('.dualChart');
      if (card) {
        card.querySelectorAll('.dc-tab').forEach(function (btn) {
          btn.addEventListener('click', function () {
            card.querySelectorAll('.dc-tab').forEach(function (x) { x.classList.remove('on'); });
            btn.classList.add('on');
            draw(+btn.dataset.i);
          });
        });
      }
      if ((r.b.tabs || []).length) draw(0);
    });
  }

  // ① 一致预期与预期差计算器：选财年→读取预期基准→输入预测→实时算 surprise
  function consensusCalcHTML(b) {
    var rows = b.rows || [];
    var years = ['2026', '2027', '2028'];
    var h = '<div class="card tablecard v2table consensusCalc" data-id="' + esc(b.id||'') + '"><div class="tc-h"><div>'
      + '<div class="tc-title">' + esc(b.title||'一致预期计算器') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<div class="cc-ctrl"><label>财年 <select class="cc-year">' + years.map(function(y){return '<option value="'+y+'">FY'+y+'</option>';}).join('') + '</select></label>'
      + '<button type="button" class="cc-reset btn-mini">重置为基准</button></div>'
      + '<span class="cc-summary"></span>'
      + '<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      + '<div class="t-scroll"><table class="dtable cc-table"><thead><tr>'
      + '<th class="tl">公司</th><th class="tl">子板块</th>'
      + '<th>实际营收(亿/年化)</th><th>预期营收(亿)</th><th>营收Surprise%</th>'
      + '<th>实际净利(亿/年化)</th><th>预期净利(亿)</th><th>净利Surprise%</th></tr></thead><tbody>';
    rows.forEach(function (r, i) {
      h += '<tr data-i="' + i + '">'
        + '<td class="tl"><b>' + esc(r.name) + '</b></td>'
        + '<td class="tl">' + esc(r.sub||'—') + '</td>'
        + '<td>' + fx(r.rev, 1) + '</td>'
        + '<td class="cc-input"><input type="number" step="0.1" class="cc-revc" data-i="' + i + '" /></td>'
        + '<td class="cc-surprise">—</td>'
        + '<td>' + fx(r.np, 1) + '</td>'
        + '<td class="cc-input"><input type="number" step="0.1" class="cc-npc" data-i="' + i + '" /></td>'
        + '<td class="cc-surprise">—</td></tr>';
    });
    h += '</tbody></table></div>'
      + '<div class="cc-legend">Surprise% =（实际 − 你的预测）/ 你的预测。<span class="up">红=超预期</span>、<span class="down">绿=不及预期</span>。'
      + '净利预期基准=<b>券商真实一致预期</b>（按股本换算），营收基准为增速外推；可改写为你的预测。"实际"列为最新财报年化锚点，仅供参考。</div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }
  function bindConsensusCalc() {
    document.querySelectorAll('.consensusCalc').forEach(function (card) {
      var rows = D.tabs.filter(function(t){return t.id==='expectation';})[0]
        .blocks.filter(function(b){return b.type==='consensusCalc';})[0].rows;
      var sel = card.querySelector('.cc-year'), reset = card.querySelector('.cc-reset');
      function loadYear() {
        var yr = sel ? sel.value : '2026';
        card.querySelectorAll('tbody tr').forEach(function (tr) {
          var r = rows[+tr.dataset.i], fy = (r.fy && r.fy[yr]) || {};
          var rc = tr.querySelector('.cc-revc'), nc = tr.querySelector('.cc-npc');
          if (rc) rc.value = (fy.rev != null ? fy.rev : '');
          if (nc) nc.value = (fy.np != null ? fy.np : '');
        });
        calc();
      }
      function calc() {
        var beat = 0, miss = 0, n = 0;
        card.querySelectorAll('tbody tr').forEach(function (tr) {
          var r = rows[+tr.dataset.i];
          [['cc-revc', 'rev'], ['cc-npc', 'np']].forEach(function (pair, ci) {
            var inp = tr.querySelector('.' + pair[0]);
            var cell = tr.querySelectorAll('.cc-surprise')[ci];
            var con = parseFloat(inp.value);
            var act = r[pair[1]];
            if (!isNaN(con) && con !== 0 && act != null) {
              var s = (act - con) / Math.abs(con) * 100;
              cell.innerHTML = '<span class="' + cls(s) + '">' + pct(s, 1) + '</span>';
              if (ci === 0) { n++; if (s > 0) beat++; else if (s < 0) miss++; }
            } else { cell.textContent = '—'; }
          });
        });
        var sm = card.querySelector('.cc-summary');
        if (sm) sm.innerHTML = n ? ('FY'+(sel?sel.value:'')+' · 营收超预期 <span class="up">'+beat+'</span> / 不及 <span class="down">'+miss+'</span> · 基准='+(n)+'家可改') : '';
      }
      if (sel) sel.addEventListener('change', loadYear);
      if (reset) reset.addEventListener('click', loadYear);
      card.querySelectorAll('.cc-revc,.cc-npc').forEach(function (inp) { inp.addEventListener('input', calc); });
      var btn = card.querySelector('.csvbtn');
      if (btn) btn.onclick = function (e) {
        e.stopPropagation();
        var data = [['公司','子板块','财年','实际营收(亿)','预期营收(亿)','营收Surprise%','实际净利(亿)','预期净利(亿)','净利Surprise%']];
        card.querySelectorAll('tbody tr').forEach(function (tr) {
          var cells = Array.prototype.slice.call(tr.children);
          var sur = tr.querySelectorAll('.cc-surprise');
          data.push([cells[0].innerText.trim(), cells[1].innerText.trim(), 'FY'+(sel?sel.value:''),
            cells[2].innerText.trim(), cells[3].querySelector('input').value, sur[0].innerText.trim(),
            cells[5].innerText.trim(), cells[6].querySelector('input').value, sur[1].innerText.trim()]);
        });
        if (window.EC && EC.downloadCSV) EC.downloadCSV('consensus_surprise_FY'+(sel?sel.value:'')+'.csv', data);
      };
      loadYear();
    });
  }

  // ② rNPV 情景器：可调峰值销售/PoS/折现率，实时算风险调整净现值与相对市值
  function rnpvCalcHTML(b) {
    var assets = b.assets || [];
    var h = '<div class="card rnpvCalc" data-id="' + esc(b.id||'') + '"><div class="tc-h"><div>'
      + '<div class="tc-title">' + esc(b.title||'rNPV 情景器') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="rnpv-ctrl"><label>选择资产 <select class="rn-asset">'
      + assets.map(function (a, i) { return '<option value="' + i + '">' + esc(a.co + ' · ' + a.drug) + '</option>'; }).join('')
      + '</select></label>'
      + '<label>峰值销售(亿元) <input type="number" class="rn-peak" min="0" step="10" /></label>'
      + '<label>成功概率PoS(%) <input type="number" class="rn-pos" min="0" max="100" step="5" /></label>'
      + '<label>折现率(%) <input type="number" class="rn-disc" min="0" max="30" step="1" value="10" /></label>'
      + '<label>上市年 <input type="number" class="rn-year" min="2025" max="2040" step="1" /></label></div>'
      + '<div class="rnpv-meta"></div>'
      + '<div class="rnpv-out"></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }
  function bindRnpvCalc() {
    document.querySelectorAll('.rnpvCalc').forEach(function (card) {
      var assets = D.tabs.filter(function(t){return t.id==='expectation';})[0]
        .blocks.filter(function(b){return b.type==='rnpvCalc';})[0].assets;
      var sel = card.querySelector('.rn-asset'), peak = card.querySelector('.rn-peak'),
          pos = card.querySelector('.rn-pos'), disc = card.querySelector('.rn-disc'), year = card.querySelector('.rn-year');
      function load() {
        var a = assets[+sel.value]; if (!a) return;
        peak.value = a.peak; pos.value = a.pos; year.value = a.launch;
        card.querySelector('.rnpv-meta').innerHTML = '<b>' + esc(a.co + ' · ' + a.drug) + '</b> · ' + esc(a.target)
          + ' · ' + esc(a.indication) + ' · 阶段 <span class="pill">' + esc(a.phase) + '</span>'
          + (a.bic ? '<div class="rnpv-bic">' + esc(a.bic) + '</div>' : '');
        draw();
      }
      function draw() {
        var a = assets[+sel.value];
        var P = parseFloat(peak.value) || 0, p = (parseFloat(pos.value) || 0) / 100,
            r = (parseFloat(disc.value) || 10) / 100, ly = parseInt(year.value) || 2028;
        // 简化模型：上市后 5 年爬坡(20/50/80/100/100%峰值)，峰值利润率 25%，按 PoS 与折现折回当前(基准年2026)
        var base = 2026, peakMargin = 0.25, ramp = [0.2, 0.5, 0.8, 1, 1];
        var npv = 0, detail = [];
        ramp.forEach(function (f, k) {
          var yr = ly + k, sales = P * f, cf = sales * peakMargin * p, df = Math.pow(1 + r, yr - base);
          var pv = cf / df; npv += pv; detail.push(yr + '年 ' + fx(sales, 0) + '亿×' + fx(peakMargin*100,0) + '%×PoS=' + fx(cf,1) + '亿 → 现值' + fx(pv,1) + '亿');
        });
        var ratio = (a && a.mcap) ? (npv / a.mcap * 100) : null;
        card.querySelector('.rnpv-out').innerHTML =
          '<div class="rnpv-big"><div class="rnpv-lbl">风险调整净现值 rNPV（基准2026）</div>'
          + '<div class="rnpv-val">' + fx(npv, 1) + ' <span class="u">亿元</span></div>'
          + (ratio != null ? '<div class="rnpv-ratio">相当于当前市值 <b>' + fx(ratio, 1) + '%</b>（' + esc(a.co) + ' 市值 ' + fx(a.mcap, 0) + '亿）</div>' : '')
          + '</div>'
          + '<div class="rnpv-detail"><b>逐年现金流拆解</b>（峰值利润率假设 25%）<ul>'
          + detail.map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('') + '</ul></div>';
      }
      [sel, peak, pos, disc, year].forEach(function (el) { if (el) el.addEventListener('input', function(){ if (el === sel) load(); else draw(); }); });
      if (assets.length) load();
    });
  }

  // ③ 催化剂矩阵：可筛选（类型/方向/核心公司）
  function catalystMatrixHTML(b) {
    var evs = b.events || [];
    var types = [], dirs = [];
    evs.forEach(function(e){ if(types.indexOf(e.type)<0) types.push(e.type); if(dirs.indexOf(e.direction)<0) dirs.push(e.direction); });
    var h = '<div class="card tablecard v2table catMatrix" data-id="' + esc(b.id||'') + '"><div class="tc-h"><div>'
      + '<div class="tc-title">' + esc(b.title||'催化剂日历') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="st-ctrl"><label>类型 <select class="cm-type"><option value="">全部类型</option>'
      + types.map(function(t){return '<option value="'+esc(t)+'">'+esc(t)+'</option>';}).join('') + '</select></label>'
      + '<label>方向 <select class="cm-dir"><option value="">全部方向</option>'
      + dirs.map(function(d){return '<option value="'+esc(d)+'">'+esc(d==='positive'?'正向已确认':(d==='watch'?'待观察':d))+'</option>';}).join('') + '</select></label>'
      + '<label class="cm-core"><input type="checkbox" class="cm-core-chk" /> 仅核心33</label>'
      + '<span class="st-count cm-count"></span></div>'
      + '<div class="t-scroll"><table class="dtable cm-table"><thead><tr>'
      + '<th class="tl">日期</th><th class="tl">公司/主体</th><th class="tl">事件/资产</th>'
      + '<th class="tl">类型</th><th class="tl">详情</th><th class="tl">方向</th><th>日期确定度</th>'
      + '<th title="成功概率 × 历史同类事件冲击 = 期望涨跌幅（研判值）">期望涨跌</th><th class="tl">来源</th></tr></thead><tbody>';
    evs.forEach(function(e){
      var em = e.expMove != null ? ('<b class="' + (e.expMove >= 0 ? 'up' : 'down') + '">' + (e.expMove > 0 ? '+' : '') + fx(e.expMove, 1) + '%</b>') : '—';
      var emTitle = e.prob != null ? ('概率 ' + fx(e.prob * 100, 0) + '% × 冲击 ' + (e.impactBase || 0) + '%') : '';
      h += '<tr data-type="'+esc(e.type)+'" data-dir="'+esc(e.direction)+'" data-core="'+(e.core?1:0)+'">'
        + '<td class="tl">'+esc(e.date)+'</td>'
        + '<td class="tl"><b>'+esc(e.co)+'</b>'+(e.core?' <span class="cm-core-tag">核心</span>':'')+'</td>'
        + '<td class="tl">'+esc(e.asset)+'</td>'
        + '<td class="tl"><span class="pill '+(e.type==='临床读出'?'t-blue':(e.type==='BD里程碑'?'t-gold':'t-gray'))+'">'+esc(e.type)+'</span></td>'
        + '<td class="tl">'+esc(e.detail||'—')+'</td>'
        + '<td class="tl"><span class="pill '+(e.direction==='positive'?'t-up':(e.direction==='watch'?'t-gray':'t-down'))+'">'+(e.direction==='positive'?'正向':(e.direction==='watch'?'待观察':e.direction))+'</span></td>'
        + '<td>'+(e.conf!=null?fx(e.conf,0)+'%':'—')+'</td>'
        + '<td title="'+esc(emTitle)+'">'+em+'</td>'
        + '<td class="tl cm-src">'+esc(e.src||'—')+'</td></tr>';
    });
    h += '</tbody></table></div>' + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }
  function bindCatalystMatrix() {
    document.querySelectorAll('.catMatrix').forEach(function (card) {
      var selT = card.querySelector('.cm-type'), selD = card.querySelector('.cm-dir'),
          core = card.querySelector('.cm-core-chk'), cnt = card.querySelector('.cm-count');
      var trs = Array.prototype.slice.call(card.querySelectorAll('tbody tr'));
      function apply() {
        var t = selT?selT.value:'', d = selD?selD.value:'', c = core?core.checked:false, n = 0;
        trs.forEach(function (tr) {
          var ok = (!t || tr.dataset.type === t) && (!d || tr.dataset.dir === d) && (!c || tr.dataset.core === '1');
          tr.style.display = ok ? '' : 'none'; if (ok) n++;
        });
        if (cnt) cnt.textContent = n + ' 条事件';
      }
      [selT, selD, core].forEach(function (el) { if (el) el.addEventListener('change', apply); });
      apply();
    });
  }

  /* ========== V18: 四象限气泡/散点图 (scatterChart) & 子赛道投资决策器 (subsectorExplorer) ========== */
  var scatterRegs = [], scatterCharts = [];
  function scatterChartHTML(b) {
    var id = 'sc-' + (b.id || scatterRegs.length);
    scatterRegs.push({ id: id, cfg: b });
    return '<div class="card chartcard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + (b.csv ? '<button class="csvbtn btn-mini" type="button">导出 CSV</button>' : '') + '</div>'
      + '<div class="ec" id="' + id + '" style="height:' + (b.height || 420) + 'px"></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }
  function initScatters() {
    if (!window.echarts) return;
    scatterRegs.forEach(function (r) {
      var el = document.getElementById(r.id); if (!el) return;
      var cfg = r.cfg;
      try {
        var c = echarts.init(el, null, { renderer: 'canvas' });
        var pts = cfg.points || [];
        var markLines = [];
        if (cfg.xMid != null) markLines.push({ xAxis: cfg.xMid, lineStyle: { color: '#b4bec9', type: 'dashed', width: 1.2 }, label: { show: false } });
        if (cfg.yMid != null) markLines.push({ yAxis: cfg.yMid, lineStyle: { color: '#b4bec9', type: 'dashed', width: 1.2 }, label: { show: false } });
        var graphic = (cfg.quadrants || []).map(function (q) {
          return {
            type: 'text', left: q.left, right: q.right, top: q.top, bottom: q.bottom,
            style: { text: q.text, fill: q.color || '#8b96a3', font: '600 11px -apple-system,sans-serif' }
          };
        });
        c.setOption({
          animationDuration: 600,
          grid: { left: 66, right: 36, top: 48, bottom: 54, containLabel: true },
          tooltip: {
            trigger: 'item',
            backgroundColor: 'rgba(255,255,255,.98)', borderColor: '#e3e6ea', borderWidth: 1,
            padding: [10, 12], textStyle: { color: '#101418', fontSize: 11.5 },
            extraCssText: 'box-shadow:0 8px 24px rgba(16,20,24,.10);border-radius:10px;',
            formatter: function (p) {
              var d = p.data || {};
              var lines = ['<b>' + esc(d.name || '') + '</b>' + (d.tag ? ' · <span style="color:' + (d.color || '#2b5f8a') + ';font-weight:700">' + esc(d.tag) + '</span>' : '')];
              lines.push((cfg.xLabel || 'X') + '：<b>' + fx(d.value[0], 1) + (cfg.xUnit || '') + '</b>');
              lines.push((cfg.yLabel || 'Y') + '：<b>' + fx(d.value[1], 1) + (cfg.yUnit || '') + '</b>');
              if (d.extra) lines.push('<span style="color:#52606e">' + esc(d.extra) + '</span>');
              return lines.join('<br/>');
            }
          },
          graphic: graphic,
          xAxis: {
            type: 'value', name: cfg.xLabel || '', nameLocation: 'middle', nameGap: 28,
            min: cfg.xMin, max: cfg.xMax,
            nameTextStyle: { color: '#52606e', fontSize: 11, fontWeight: 600 },
            axisLabel: { color: '#6b7580', fontSize: 10, formatter: cfg.xUnit ? '{value}' + cfg.xUnit : null },
            splitLine: { lineStyle: { color: '#f0f2f5' } }, axisLine: { lineStyle: { color: '#dde2e8' } }
          },
          yAxis: {
            type: 'value', name: cfg.yLabel || '', nameTextStyle: { color: '#52606e', fontSize: 11, fontWeight: 600 },
            min: cfg.yMin, max: cfg.yMax,
            axisLabel: { color: '#6b7580', fontSize: 10, formatter: cfg.yUnit ? '{value}' + cfg.yUnit : null },
            splitLine: { lineStyle: { color: '#f0f2f5' } }, axisLine: { show: false }, axisTick: { show: false }
          },
          series: [{
            type: 'scatter',
            data: pts.map(function (pt) {
              return {
                name: pt.name, value: [pt.x, pt.y], tag: pt.tag, extra: pt.extra, color: pt.color,
                symbolSize: pt.size || 18,
                itemStyle: { color: pt.color || '#2b5f8a', opacity: 0.86, borderColor: '#fff', borderWidth: 1.5 }
              };
            }),
            label: { show: true, position: 'top', formatter: '{b}', fontSize: 10.5, fontWeight: 600, color: '#1e2730', distance: 5 },
            labelLayout: { hideOverlap: true },
            emphasis: { scale: 1.25 },
            markLine: markLines.length ? { silent: true, symbol: 'none', data: markLines } : undefined
          }]
        });
        scatterCharts.push(c);
        var card = el.closest('.card');
        if (card && cfg.csv && window.EC && EC.downloadCSV) {
          var btn = card.querySelector('.csvbtn');
          if (btn) btn.onclick = function (e) { e.stopPropagation(); EC.downloadCSV((cfg.id || 'scatter') + '.csv', cfg.csv); };
        }
      } catch (e) { console.error('scatter ' + r.id, e); }
    });
  }

  var sxRegs = [], sxCharts = [];
  function subsectorExplorerHTML(b) {
    var items = b.subsectors || [];
    var idx = sxRegs.length;
    sxRegs.push(b);
    return '<div class="card sx-card" data-sxi="' + idx + '"><div class="tc-h"><div>'
      + '<div class="tc-title">' + esc(b.title || '子赛道深度研判器') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="sx-pills">' + items.map(function (s, i) {
        return '<button type="button" class="sx-pill' + (i === 0 ? ' on' : '') + '" data-si="' + i + '">'
          + '<span>' + esc(s.name) + '</span>'
          + '<span class="sx-sc pill ' + ratingCls(s.rating) + '">' + esc(s.rating) + ' ' + fx(s.score, 0) + '</span></button>';
      }).join('') + '</div>'
      + '<div class="sx-body"></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }
  function sxPanelHTML(s) {
    var dims = s.dims || [];
    var h = '<div class="sx-banner"><div class="sx-banner-top">'
      + '<div class="sx-title">' + esc(s.name) + '</div>'
      + '<span class="pill ' + ratingCls(s.rating) + '" style="font-size:12px;padding:3px 10px">' + esc(s.rating) + '</span>'
      + '<span class="pill t-gray">' + esc(s.cycle_stage || '') + '</span>'
      + '<span class="pill t-blue">样本 ' + (s.n || 0) + ' 家 · 市值 ' + fx(s.mcap_sum_cny, 0) + '亿RMB</span>'
      + '<div class="sx-score-box"><span class="sx-score-num">' + fx(s.score, 1) + '</span><span class="sx-score-den">/ 100</span></div>'
      + '</div>'
      + '<p class="sx-verdict">' + esc(s.conclusion || '') + '</p>'
      + '<div class="sx-strategy"><b>配置与选股策略：</b>' + esc(s.strategy || '') + '</div></div>';

    // 五维打分拆解
    h += '<div class="sx-dims">' + dims.map(function (d) {
      var p = Math.max(0, Math.min(100, (d.score || 0) / 20 * 100));
      var bc = d.score >= 15 ? 'hi' : (d.score >= 10 ? 'mid' : 'lo');
      return '<div class="sx-dim"><div class="sx-dim-h"><span>' + esc(d.label) + '</span><span class="sx-dim-v">' + fx(d.score, 1) + '<span style="font-size:10px;color:#8b95a0">/20</span></span></div>'
        + '<div class="sx-dim-bar"><i class="' + bc + '" style="width:' + p + '%"></i></div>'
        + '<div class="sx-dim-note">' + esc(d.note || '') + '</div></div>';
    }).join('') + '</div>';

    // 行业专属领先指标 + 多空/证伪/标的
    h += '<div class="sx-grid2"><div class="sx-box"><div class="sx-bt">① 赛道专属领先指标与景气追踪 <span class="se-note-inline">决定中短期拐点</span></div><div class="sx-kpi-list">'
      + (s.kpis || []).map(function (k) {
        return '<div class="sx-kpi-item"><div class="sx-kpi-top"><span class="sx-kpi-name">' + esc(k.name) + '</span><span class="sx-kpi-val">' + esc(k.value) + '</span></div>'
          + '<div class="sx-kpi-desc">' + esc(k.desc || '') + '</div></div>';
      }).join('') + '</div></div>';

    h += '<div class="sx-box"><div class="sx-bt">② 核心逻辑 · 风险证伪 · 优选标的 <span class="se-judgement">研判</span></div>'
      + '<span class="sx-sec-lbl bull">核心看多逻辑</span><ul class="sx-list">' + (s.bulls || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'
      + '<span class="sx-sec-lbl bear">核心压制与风险</span><ul class="sx-list">' + (s.bears || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'
      + '<span class="sx-sec-lbl falsify">关键证伪信号（出现即调降评级）</span><ul class="sx-list">' + (s.falsify || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'
      + '<span class="sx-sec-lbl picks">核心跟踪标的</span><div class="sx-picks-wrap">' + (s.picks || []).map(function (x) { return '<span class="sx-pick-chip">' + esc(x) + '</span>'; }).join('') + '</div>'
      + '</div></div>';

    // 近一年等权指数走势图
    if (s.curve && s.curve.x && s.curve.x.length) {
      h += '<div class="sx-chart-box"><div class="sx-bt">③ ' + esc(s.name) + ' 近一年等权价格指数 vs 沪深300 / 医药ETF <span class="se-note-inline">基期=100 · 真实前复权K线复算</span></div>'
        + '<div class="sx-ec" id="sxec-' + esc(s.id) + '"></div></div>';
    }

    // 赛道核心公司横评表
    var cols = [
      { key: 'name', label: '公司', align: 'left' },
      { key: 'advice_rating', label: '投资建议', type: 'rating', align: 'left' },
      { key: 'advice_score', label: '个股分', digits: 1 },
      { key: 'mcap_cny', label: '市值(亿RMB)', digits: 0 },
      { key: 'chg_1y', label: '近1年', type: 'pct', digits: 1 },
      { key: 'chg_3m', label: '近3月', type: 'pct', digits: 1 },
      { key: 'yoy', label: '营收YoY', type: 'pct', digits: 1 },
      { key: 'np_yoy', label: '净利YoY', type: 'pct', digits: 1 },
      { key: 'gm', label: '毛利率', unit: '%', digits: 1 },
      { key: 'roe', label: 'ROE', unit: '%', digits: 1 },
      { key: 'pe_show', label: 'PE', unit: '×', digits: 1 },
      { key: 'div_yield', label: '股息率', unit: '%', digits: 2 },
      { key: 'advice_summary', label: '核心投资建议摘要', align: 'left', wrap: true }
    ];
    h += '<div class="sx-peer-wrap"><div class="sx-bt">④ ' + esc(s.name) + ' 核心龙头财务与估值横评（' + (s.peers || []).length + '家）<span class="se-note-inline">点击列头可排序</span></div>'
      + '<div class="t-scroll"><table class="dtable sx-peer-table"><thead><tr>'
      + cols.map(function (c, i) { return '<th class="' + (c.align === 'left' ? 'tl' : 'tr') + ' sortable" data-key="' + esc(c.key) + '" data-i="' + i + '">' + esc(c.label) + '</th>'; }).join('')
      + '</tr></thead><tbody>'
      + (s.peers || []).map(function (r) { return '<tr>' + cols.map(function (c) { return cellHTML(c, r); }).join('') + '</tr>'; }).join('')
      + '</tbody></table></div></div>';
    return h;
  }
  function initSxChart(body, s) {
    if (!window.echarts || !s || !s.curve || !s.curve.x || !s.curve.x.length) return;
    var el = body.querySelector('.sx-ec'); if (!el) return;
    var old = echarts.getInstanceByDom(el); if (old) { try { old.dispose(); } catch (_) {} }
    var c = echarts.init(el, null, { renderer: 'canvas' });
    c.setOption({
      animationDuration: 450,
      grid: { left: 44, right: 20, top: 28, bottom: 26, containLabel: true },
      tooltip: window.EC ? EC.tipAxis() : { trigger: 'axis' },
      legend: { top: 0, right: 0, textStyle: { color: '#6b7580', fontSize: 10.5 } },
      xAxis: { type: 'category', data: s.curve.x, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: '#6b7580', fontSize: 10 } },
      yAxis: { type: 'value', scale: true, splitLine: { lineStyle: { color: '#f0f2f5' } }, axisLabel: { color: '#6b7580', fontSize: 10 }, axisLine: { show: false }, axisTick: { show: false } },
      series: [
        { name: s.name + '(等权)', type: 'line', data: s.curve.sub, smooth: true, symbolSize: 5, lineStyle: { width: 2.5, color: '#c8322b' }, itemStyle: { color: '#c8322b' } },
        { name: '医药ETF(512010)', type: 'line', data: s.curve.pharma, smooth: true, symbol: 'none', lineStyle: { width: 1.6, color: '#2b5f8a', type: 'dashed' }, itemStyle: { color: '#2b5f8a' } },
        { name: '沪深300', type: 'line', data: s.curve.hs300, smooth: true, symbol: 'none', lineStyle: { width: 1.4, color: '#8b95a0', type: 'dotted' }, itemStyle: { color: '#8b95a0' } }
      ]
    });
    sxCharts.push(c);
  }
  function bindSubsectorExplorer() {
    document.querySelectorAll('.sx-card').forEach(function (card) {
      var b = sxRegs[+card.getAttribute('data-sxi')]; if (!b) return;
      var items = b.subsectors || [], body = card.querySelector('.sx-body');
      function load(i) {
        var s = items[i]; if (!s || !body) return;
        card.querySelectorAll('.sx-pill').forEach(function (p, pi) { p.classList.toggle('on', pi === i); });
        body.innerHTML = sxPanelHTML(s);
        initSxChart(body, s);
        bindSort(body);
      }
      card.querySelectorAll('.sx-pill').forEach(function (btn) {
        btn.addEventListener('click', function () { load(+btn.getAttribute('data-si')); });
      });
      if (items.length) load(0);
    });
  }

  function comparatorHTML(b) {
    var rows = D.tabs.filter(function (t) { return t.id === 'companies'; })[0].blocks[0].rows;
    var opts = rows.map(function (r) { return '<option value="' + esc(r.name) + '">' + esc(r.name) + ' (' + esc(r.sub) + ')</option>'; }).join('');
    return '<div class="card cmp-card"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '比较器') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="cmp-ctrl"><label>公司 A <select id="cmpA">' + opts + '</select></label><label>公司 B <select id="cmpB">' + opts + '</select></label></div>'
      + '<div id="cmpOut" class="cmp-out"></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  function bindComparator() {
    var a = document.getElementById('cmpA'), b = document.getElementById('cmpB'), out = document.getElementById('cmpOut');
    if (!a || !b || !out) return;
    var rows = D.tabs.filter(function (t) { return t.id === 'companies'; })[0].blocks[0].rows;
    if (rows.length > 1) b.value = rows[1].name;
    var metrics = [
      ['code','代码'],['sub','子板块'],['mcap_cny','折算市值(亿RMB)'],['chg_1y','近一年涨跌(%)'],['chg_3m','近3月涨跌(%)'],
      ['rev','最新营收(亿)'],['yoy','营收YoY(%)'],['np','归母净利(亿)'],['np_yoy','净利YoY(%)'],
      ['gm','真实毛利率(%)'],['nm','净利率(%)'],['roe','ROE(%)'],['rd_rate','研发费用率(%)'],['sales_rate','销售费用率(%)'],
      ['cfo_np','经营现金流/净利(%)'],['dso','应收周转天数(天)'],['pe_ntm','PE(NTM,×)'],['pe','PE(TTM,×)'],['pb','PB(×)'],['div_yield','股息率(%)'],['tp_space','一致预期空间(%)']
    ];
    function draw() {
      var ra = rows.filter(function (r) { return r.name === a.value; })[0] || rows[0];
      var rb = rows.filter(function (r) { return r.name === b.value; })[0] || rows[1];
      out.innerHTML = '<table class="dtable cmp-table"><thead><tr><th class="tl">指标</th><th class="tr">' + esc(ra.name) + '</th><th class="tr">' + esc(rb.name) + '</th></tr></thead><tbody>'
        + metrics.map(function (m) {
          var va = ra[m[0]], vb = rb[m[0]];
          var fa = (typeof va === 'number' ? fx(va, m[0] === 'pb' || m[0] === 'div_yield' ? 2 : 1) : (va == null ? '—' : esc(va)));
          var fb = (typeof vb === 'number' ? fx(vb, m[0] === 'pb' || m[0] === 'div_yield' ? 2 : 1) : (vb == null ? '—' : esc(vb)));
          return '<tr><td class="tl">' + m[1] + '</td><td class="tr">' + fa + '</td><td class="tr">' + fb + '</td></tr>';
        }).join('') + '</tbody></table>';
    }
    a.onchange = draw; b.onchange = draw; draw();
  }

  /* ---------- 视图渲染 ---------- */
  function renderView(tab) {
    myCharts.forEach(function (c) { try { c.dispose(); } catch (_) {} }); myCharts = [];
    netCharts.forEach(function (c) { try { c.dispose(); } catch (_) {} }); netCharts = [];
    dualCharts.forEach(function (c) { try { c.dispose(); } catch (_) {} }); dualCharts = [];
    scatterCharts.forEach(function (c) { try { c.dispose(); } catch (_) {} }); scatterCharts = [];
    sxCharts.forEach(function (c) { try { c.dispose(); } catch (_) {} }); sxCharts = [];
    (graphRegs._charts||[]).forEach(function (c) { try { c.dispose(); } catch (_) {} });
    chartRegs = []; netRegs = []; graphRegs = []; graphRegs._charts = []; dualChartRegs = []; ytbRegs = []; eventChartRegs = []; scatterRegs = []; sxRegs = [];
    var blocks = (tab.blocks || []).map(function (b) {
      switch (b.type) {
        case 'kpi': return kpiHTML(b.items);
        case 'viewpoint': return viewpointHTML(b);
        case 'table': return b.foldByCompany ? bdCompanyTableHTML(b) : tableHTML(b);
        case 'yearTabsTable': return yearTabsTableHTML(b);
        case 'chart': return chartHTML(b);
        case 'prose': return proseHTML(b);
        case 'timeline': return timelineHTML(b);
        case 'network': return networkHTML(b);
        case 'comparator': return comparatorHTML(b);
        case 'searchtable': return searchtableHTML(b);
        case 'expandtable': return expandtableHTML(b);
        case 'timelineTable': return timelineTableHTML(b);
        case 'cardgrid': return cardgridHTML(b);
        case 'milestone': return milestoneHTML(b);
        case 'newscard': return newscardHTML(b);
        case 'pipeexplorer': return pipeexplorerHTML(b);
        case 'regtable': return regtableHTML(b);
        case 'expandlist': return expandlistHTML(b);
        case 'graphChart': return graphChartHTML(b);
        case 'consensusCalc': return consensusCalcHTML(b);
        case 'rnpvCalc': return rnpvCalcHTML(b);
        case 'catalystMatrix': return catalystMatrixHTML(b);
        case 'dealExplorer': return dealExplorerHTML(b);
        case 'stockExplorer': return stockExplorerHTML(b);
        case 'regionTabs': return regionTabsHTML(b);
        case 'dualChart': return dualChartHTML(b);
        case 'scatterChart': return scatterChartHTML(b);
        case 'subsectorExplorer': return subsectorExplorerHTML(b);
        case 'grid2': return '<div class="bgrid">' + (b.blocks || []).map(function (x) {
          return x.type === 'chart' ? chartHTML(x) : (x.type === 'scatterChart' ? scatterChartHTML(x) : (x.type === 'table' ? tableHTML(x) : viewpointHTML(x)));
        }).join('') + '</div>';
        default: return '';
      }
    }).join('');
    var hero = '';
    var isOverview = tab.id === 'overview';
    if (!isOverview) {
      // 除总览页外：统一采用 BD 授权页的紧凑指标卡片风格，
      // 不显示数据真实性横幅 / eyebrow / 大标题 / lead 说明等引导性文字
      hero = (tab.hero && tab.hero.kpis)
        ? '<div class="bd-top">' + kpiHTML(tab.hero.kpis).replace('class="kpis"', 'class="kpis kpis-sm"') + '</div>'
        : '';
    } else if (tab.hero) {
      hero = '<div class="hero"><div class="eyebrow">' + esc(tab.hero.eyebrow || D.meta.en) + '</div>'
        + '<h1>' + tab.hero.title + '</h1><p class="lead">' + (tab.hero.lead || '') + '</p>'
        + (tab.hero.kpis ? kpiHTML(tab.hero.kpis) : '') + '</div>';
    }
    $('#view').innerHTML = (isOverview ? truthHTML() : '') + hero + '<div class="view-body">' + blocks + '</div>';
    if (window.EC) { window.EC.disposeAll && window.EC.disposeAll(); }
    // 销毁个股透视股价图实例(引用已被替换的DOM)
    if (typeof seCharts !== 'undefined') { seCharts.forEach(function (c) { try { c.dispose(); } catch (_) {} }); seCharts = []; }
    initCharts();
    // 网络图在 DOM 布局稳定后初始化（捕获当次 regs 快照，避免快速切页串扰）
    (function (regs) {
      setTimeout(function () {
        if (window.EC) window.EC.disposeAll && window.EC.disposeAll();
        regs.forEach(function (r) {
          var el = document.getElementById(r.el); if (!el) return;
          try {
            var old = window.echarts && echarts.getInstanceByDom(el);
            if (old) { try { old.dispose(); } catch (_) {} }
            el.removeAttribute('_echarts_instance_');
            var rows = bdRows(), nodes = [], links = [], seen = {};
            var coreNames = {};
            (function () {
              var ct = D.tabs.filter(function (t) { return t.id === 'companies'; })[0];
              if (ct) ct.blocks.forEach(function (b) {
                if (b.type === 'table' && b.rows) b.rows.forEach(function (r) { if (r.name) coreNames[r.name] = 1; });
              });
            })();
            rows.forEach(function (row) {
              [row.co, row.partner].forEach(function (n) {
                if (!n) return;
                if (!seen[n]) {
                  seen[n] = 'n' + nodes.length;
                  var isCore = !!coreNames[n];
                  nodes.push({ id: seen[n], name: n, value: row.upfront || 0,
                    symbolSize: isCore ? 26 : 16,
                    itemStyle: { color: isCore ? '#b5342c' : '#5b8db8' },
                    label: { show: true, fontSize: isCore ? 12 : 10.5, fontWeight: isCore ? 700 : 400,
                             color: isCore ? '#8f2b24' : '#4a5866' } });
                } else if (coreNames[n]) {
                  var nd = nodes[seen[n].slice(1)];
                  if (nd) { nd.symbolSize = 26; nd.itemStyle.color = '#b5342c'; }
                }
              });
              // 用规范化的 id 引用节点，避免 name 含 / () 等字符时 echarts 内部映射异常
              links.push({ source: seen[row.co], target: seen[row.partner], value: row.upfront || 0 });
            });
            var c = echarts.init(el);
            c.setOption({
              tooltip: { formatter: function (p) {
                if (p.dataType === 'edge') {
                  var a = (nodes.filter(function (n) { return n.id === p.data.source; })[0] || {}).name || p.data.source;
                  var b2 = (nodes.filter(function (n) { return n.id === p.data.target; })[0] || {}).name || p.data.target;
                  return a + ' → ' + b2 + '<br/>首付：' + (p.data.value ? p.data.value + ' 亿美元' : '未披露');
                }
                return p.data.name;
              } },
              series: [{
                type: 'graph', layout: 'force', roam: true, draggable: true,
                force: { repulsion: 400, edgeLength: [110, 200], gravity: 0.08, friction: 0.15, layoutAnimation: true },
                data: nodes, links: links,
                label: { show: true, position: 'right', formatter: '{b}' },
                labelLayout: { hideOverlap: true },
                lineStyle: { color: '#9fb8cd', width: 1.2, curveness: 0.12, opacity: 0.75 },
                emphasis: { focus: 'adjacency', lineStyle: { width: 2.2, opacity: 1 } }
              }]
            });
            netCharts.push(c);
          } catch (e) { console.error('network ' + r.id, e); }
        });
      }, 500);
    })(netRegs.slice());
    initGraphs();
    initScatters();
    bindSubsectorExplorer();
    bindYearTabsTables();
    bindEventCharts();
    bindDualCharts();
    bindComparator();
    bindSearchTable();
    bindExpandTable();
    bindExpandList();
    bindPipeExplorer();
    bindBDCompanyTable();
    bindConsensusCalc();
    bindRnpvCalc();
    bindCatalystMatrix();
    bindDealExplorer();
    bindStockExplorer();
    bindRegionTabs();
    bindSort();
    // 图表在布局稳定后再 resize 一次，避免 tab 切换时首帧宽度计算错误导致显示不全
    requestAnimationFrame(function () {
      setTimeout(function () {
        if (window.EC) window.EC.resizeAll && window.EC.resizeAll();
        myCharts.forEach(function (c) { try { c.resize(); } catch (_) {} });
        netCharts.forEach(function (c) { try { c.resize(); } catch (_) {} });
        dualCharts.forEach(function (c) { try { c.resize(); } catch (_) {} });
        scatterCharts.forEach(function (c) { try { c.resize(); } catch (_) {} });
        sxCharts.forEach(function (c) { try { c.resize(); } catch (_) {} });
        (graphRegs._charts||[]).forEach(function (c) { try { c.resize(); } catch (_) {} });
      }, 60);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- 表格排序 ---------- */
  function bindSort(root) {
    (root || document).querySelectorAll('.dtable .sortable').forEach(function (th) {
      th.addEventListener('click', function () {
        var table = th.closest('table'), tbody = table.querySelector('tbody'), key = th.dataset.key, idx = +th.dataset.i;
        var dir = th.dataset.dir === 'asc' ? -1 : 1; th.dataset.dir = dir === 1 ? 'asc' : 'desc';
        // 仅对数据行排序，并把可展开详情行跟随其公司行一起移动
        var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr')).filter(function (r) { return !r.classList.contains('exp-detail'); });
        var isExpand = table.classList.contains('expandtable');
        var detailMap = {};
        if (isExpand) {
          tbody.querySelectorAll('tr.exp-detail').forEach(function (d) { detailMap[d.getAttribute('data-detail')] = d; });
        }
        rows.sort(function (a, b) {
          var ca = a.children[idx], cb = b.children[idx];
          var av = ca && ca.dataset.v != null ? ca.dataset.v : (ca ? ca.innerText.replace(/[+,%]/g, '') : '');
          var bv = cb && cb.dataset.v != null ? cb.dataset.v : (cb ? cb.innerText.replace(/[+,%]/g, '') : '');
          var an = parseFloat(av), bn = parseFloat(bv);
          if (!isNaN(an) && !isNaN(bn)) return (an - bn) * dir;
          return String(av).localeCompare(String(bv), 'zh-CN') * dir;
        });
        rows.forEach(function (r) {
          tbody.appendChild(r);
          if (isExpand) {
            var nm = r.querySelector('.exp-name');
            if (nm && detailMap[nm.getAttribute('data-ri')]) tbody.appendChild(detailMap[nm.getAttribute('data-ri')]);
          }
        });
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
  go((location.hash || '').replace('#', '') || D.tabs[0].id);
  window.addEventListener('hashchange', function () { go((location.hash || '').replace('#', '') || D.tabs[0].id); });
  window.addEventListener('resize', function () { if (window.EC) window.EC.resizeAll(); });
})();
