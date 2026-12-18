/* ============================================================
 * 板块研究终端 · 渲染引擎 (Sector Research Engine)
 * 数据驱动：读取 window.SECTOR_DATA，渲染 tab / hero / KPI / 视图 / 图表 / 表格 / 观点
 * 在本版中扩展：数据新鲜度、配对比较器、对手盘雷达、事件时间轴、证伪清单
 * 视觉语言：浅色主题、红涨绿跌（中国习惯）、来源与数据日期逐项标注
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
  function cls(v) { return v > 0 ? 'up' : (v < 0 ? 'down' : 'flat'); }
  function val(v, digits, suffix) {
    if (v == null || isNaN(v)) return '—';
    return fx(v, digits == null ? 1 : digits) + (suffix || '');
  }

  /* ---------- 顶栏导航 ---------- */
  function sparklineSVG(arr, color, w, h) {
    if (!Array.isArray(arr) || arr.length < 2) return '—';
    w = w || 120; h = h || 20;
    var mn = Math.min.apply(null, arr), mx = Math.max.apply(null, arr), sp = (mx - mn) || 1;
    var pts = arr.map(function (v, i) { return (i / (arr.length - 1) * w).toFixed(1) + ',' + (h - 2 - ((v - mn) / sp) * (h - 4)).toFixed(1); }).join(' ');
    var col = color || (arr[arr.length - 1] >= arr[0] ? '#c8322b' : '#1f8a5f');
    return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" style="vertical-align:middle"><polyline points="' + pts + '" fill="none" stroke="' + col + '" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  }
  function renderNav() {
    var nav = $('#nav'); if (!nav) return;
    nav.innerHTML = D.tabs.map(function (t, i) {
      return '<a href="#' + t.id + '" data-tab="' + t.id + '"' + (i === 0 ? ' class="on"' : '') + '>' + esc(t.label) + '</a>';
    }).join('');
    $('.logo span').textContent = D.meta.name;
    if ($('#hdmeta')) $('#hdmeta').innerHTML = '<b>' + esc(D.meta.en) + '</b> · ' + esc(D.meta.asof) + ' · 更新 ' + esc(D.meta.updated);
    if ($('#updMsg')) $('#updMsg').textContent = '数据截至 ' + (D.meta.asof || '').split(' · ')[0];
    document.title = D.meta.name + ' · ' + D.meta.en;
    var desc = $('meta[name=description]'); if (desc) desc.content = D.meta.desc || '';
    renderFooter();
  }

  function renderFooter() {
    var f = $('footer'); if (!f) return;
    var m = D.meta;
    $('.fhd', f).textContent = m.name + ' · ' + m.en;
    var html = '';
    html += '<p>' + (m.footerIntro || (m.name + '板块研究子终端。')) + '</p>';
    if (m.sources && m.sources.length) {
      html += '<p><b>数据来源：</b>' + m.sources.map(function (s) {
        return s.url ? '<a href="' + s.url + '" target="_blank" rel="noopener">' + esc(s.name) + '</a>' + (s.note ? '（' + esc(s.note) + '）' : '') : esc(s.name);
      }).join('、') + '。</p>';
    }
    html += '<p><b>免费源替代：</b>' + esc(m.updateNote || '') + '</p>';
    html += '<p><b>配色口径：</b><span class="up">涨为红</span>、<span class="down">跌为绿</span>（中国习惯）；' + esc(m.colorNote || '') + '</p>';
    html += '<p>本站是 <a href="../index.html">港股研究终端 HK Research Desk</a> 的子终端。' + esc(m.disclaimer || '数据仅供研究参考，不构成投资建议。') + '</p>';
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

  /* ---------- 数据新鲜度 ---------- */
  function freshHTML(b) {
    var label = { ok: '新鲜', warn: '临近过期', bad: '已过期' };
    return '<div class="card freshcard"><div class="tc-h"><div><div class="tc-title">数据新鲜度与更新频率</div>'
      + '<div class="tc-sub">绿=新鲜 · 黄=临近过期 · 红=已过期；按频率层分级</div></div></div>'
      + '<div class="fresh-items">' + (b.items || []).map(function (it) {
        return '<div class="fresh-item"><span class="fd ' + (it.status || 'ok') + '"></span>'
          + '<div><b>' + esc(it.label) + '</b><span>' + esc(it.freq) + ' · ' + esc(it.date) + '</span></div>'
          + '<em>' + (label[it.status] || '新鲜') + '</em></div>';
      }).join('') + '</div></div>';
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
          if (typeof v === 'string') {
            var stTone = /扭亏|改善|超配|强/.test(v) ? 'strong' : (/转亏|承压|低配/.test(v) ? 'avoid' : 'hold');
            cell = '<span class="pill ' + stTone + '">' + esc(v) + '</span>';
          } else {
            cell = '<span class="' + cls(v) + '">' + pct(v, c.digits) + '</span>';
          }
        } else if (c.type === 'badge') {
          var bt = r[c.tone] || badgeTone(v);
          cell = v == null ? '—' : '<span class="pill ' + bt + '">' + esc(v) + '</span>';
        } else if (c.type === 'score') {
          if (v == null || isNaN(v)) cell = '—';
          else {
            var sc = Number(v), sCol = sc >= 75 ? '#c8322b' : (sc >= 64 ? '#2b5f8a' : (sc >= 52 ? '#a9812f' : '#1f8a5f'));
            cell = '<span class="score-wrap"><span class="score-bar"><i style="width:' + Math.min(100, Math.max(0, sc)) + '%;background:' + sCol + '"></i></span><span class="score-num" style="color:' + sCol + '">' + fx(sc, 0) + '</span></span>';
          }
        } else if (c.type === 'heat') {
          if (v == null || isNaN(v)) cell = '<span class="heatcell heat-na">—</span>';
          else { var hc = v > 0 ? 'heat-up' : (v < 0 ? 'heat-down' : 'heat-flat'); cell = '<span class="heatcell ' + hc + '">' + (v > 0 ? '+' : '') + fx(v, c.digits) + '%</span>'; }
        } else if (c.type === 'spark') {
          cell = sparklineSVG(v, c.color, c.w || 120, 20);
        } else if (c.type === 'tag') {
          cell = '<span class="pill ' + (r[c.tone] || '') + '">' + esc(v) + '</span>';
        } else if (c.type === 'rank') {
          cell = '<span class="rank">' + esc(v) + '</span>';
        } else {
          cell = (v == null ? '—' : (typeof v === 'number' ? fx(v, c.digits) : esc(v))) + (c.unit && typeof v === 'number' ? '<span class="cell-u">' + esc(c.unit) + '</span>' : '');
        }
        var dv = (typeof v === 'number') ? ' data-v="' + v + '"' : '';
        return '<td class="' + (c.align === 'left' ? 'tl' : 'tr') + (c.wrap ? ' wrapcell' : '') + '"' + dv + '>' + cell + '</td>';
      }).join('') + '</tr>';
    });
    h += '</tbody></table></div>' + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }

  /* ---------- 图表 ---------- */
  var chartRegs = [], myCharts = [], pairRegs = [];
  function chartHTML(b) {
    var id = 'ec-' + b.id;
    var h = '<div class="card chartcard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>' + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      + '<div class="ec" id="' + id + '" style="height:' + (b.height || 340) + 'px"></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    chartRegs.push({ id: b.id, cfg: b, el: id });
    return h;
  }

/* ==================== 互联网行业重构 · 新组件扩展 ====================
 * 依赖：本文件内函数需在 app.js 的 renderView switch 与 initCharts 中注册。
 * 组件：industryIntro / shareTrend / capweighted / yeartable / multiCompare
 */

  /* ---------- 通用 option 构造 ---------- */
  function _cwOpt(cfg) {
    // 市值加权走势 + 成交额双轴
    var series = [];
    (cfg.series || []).forEach(function (s) {
      series.push({
        name: s.name, type: s.type || 'line', data: s.data, yAxisIndex: s.axis || 0,
        smooth: true, symbol: 'none', lineStyle: { width: s.type === 'bar' ? 0 : 2, opacity: s.opacity || 1 },
        itemStyle: { color: s.color }, areaStyle: s.area ? { color: s.color, opacity: 0.06 } : null,
        barMaxWidth: 8
      });
    });
    return {
      animationDuration: 500,
      grid: { left: 8, right: 12, top: 34, bottom: 22, containLabel: true },
      tooltip: {
        trigger: 'axis', backgroundColor: 'rgba(255,255,255,.98)', borderColor: '#e3e6ea', borderWidth: 1,
        textStyle: { color: '#101418', fontSize: 11.5 }, extraCssText: 'box-shadow:0 8px 24px rgba(16,20,24,.10);border-radius:10px;',
        axisPointer: { type: 'line', lineStyle: { color: '#c4ccd6', type: 'dashed' } }
      },
      legend: { top: 0, right: 0, itemWidth: 14, itemHeight: 2, itemGap: 10, textStyle: { color: '#6b7580', fontSize: 10 }, data: series.map(function (s) { return s.name; }) },
      xAxis: { type: 'category', boundaryGap: false, data: cfg.months || [], axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: '#6b7580', fontSize: 9.5, interval: Math.max(0, Math.floor((cfg.months || []).length / 8)), formatter: function (v) { return v.slice(2); } } },
      yAxis: [
        { type: 'value', scale: true, splitLine: { lineStyle: { color: '#f0f2f5' } }, axisLabel: { color: '#6b7580', fontSize: 9.5 } },
        { type: 'value', splitLine: { show: false }, axisLabel: { color: '#6b7580', fontSize: 9.5 } }
      ],
      series: series
    };
  }

  /* ---------- 行业介绍 + 市场份额卡 ---------- */
  function industryIntroHTML(b) {
    var d = b.data || {};
    var shares = (d.shares || {}).items || [];
    var max = shares.length ? shares[0].rev : 1;
    var rows = shares.map(function (s, i) {
      var w = Math.round(s.rev / max * 100);
      var detail = (s.detail || []).map(function (x) { return esc(x.name) + ' ' + x.val; }).join('、');
      return '<div class="ii-row"><div class="ii-rk">' + (i + 1) + '</div>'
        + '<div class="ii-nm"><b>' + esc(s.name) + '</b><span class="ii-mkt">' + esc(s.mkt || '') + '</span></div>'
        + '<div class="ii-bar"><i style="width:' + w + '%"></i></div>'
        + '<div class="ii-rev">' + fx(s.rev, (d.shares.digits != null ? d.shares.digits : 0)) + '<small>亿</small></div>'
        + '<div class="ii-sh">' + fx(s.share, 1) + '%</div>'
        + '<div class="ii-det">' + detail + '</div></div>';
    }).join('');
    var kpis = (d.kpis || []).map(function (k) {
      return '<div class="kpi"><div class="k-l">' + esc(k.label) + '</div><div class="k-v"><span class="num">' + esc(k.value) + '</span>' + (k.unit ? '<span class="u">' + esc(k.unit) + '</span>' : '') + '</div>' + (k.sub ? '<div class="k-s">' + esc(k.sub) + '</div>' : '') + '</div>';
    }).join('');
    return '<div class="card ii-card"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '行业格局与市场份额') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + (kpis ? '<div class="kpis">' + kpis + '</div>' : '')
      + '<div class="ii-desc">' + (b.descHtml || '') + '</div>'
      + '<div class="ii-hd"><span>排名 / 公司</span><span>业务收入</span><span>份额</span></div>'
      + '<div class="ii-list">' + rows + '</div>'
      + (d.shares && d.shares.note ? '<div class="tc-note">' + esc(d.shares.note) + '</div>' : '')
      + '</div>';
  }

  /* ---------- 市值加权走势 + 成交额（标签切换成分股） ---------- */
  function capweightedHTML(b) {
    var tabs = b.tabs || [], first = tabs.length ? tabs[0].key : null;
    var h = '<div class="card chartcard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="yt-tabs">' + tabs.map(function (t, i) {
        return '<button class="yt-tab' + (i === 0 ? ' on' : '') + '" type="button" data-k="' + esc(t.key) + '">' + esc(t.label) + '</button>';
      }).join('') + '</div>'
      + '<div class="ec" id="ec-' + esc(b.id) + '" style="height:' + (b.height || 380) + 'px"></div>'
      + '<div class="tc-note cw-note">' + ((b.views || {})[first] || {}).note + '</div></div>';
    chartRegs.push({ id: b.id, cfg: b, el: 'ec-' + b.id, _cw: true, _view: first });
    return h;
  }

  /* ---------- 年度三选一表格（2026/2027/2028） ---------- */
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
      h += '<div class="yt-pane' + (i === 0 ? ' on' : '') + '" data-y="' + esc(y.key) + '"><div class="t-scroll"><table class="dtable">'
        + theadHTML(y.columns, true) + tbodyHTML(y.columns, y.rows, y) + '</table></div>'
        + (y.note ? '<div class="tc-note">' + y.note + '</div>' : '') + '</div>';
    });
    return h + '</div>';
  }

  /* ---------- 多公司勾选 × 指标标签 对比图 ---------- */
  function multiCompareHTML(b) {
    var tabs = b.tabs || [];
    var def = (b.selected || []).slice();
    var h = '<div class="card chartcard mc-card"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="mc-co">' + (b.companies || []).map(function (c) {
        var on = def.indexOf(c.key) >= 0;
        return '<label class="mc-chip' + (on ? ' on' : '') + '"><input type="checkbox" value="' + esc(c.key) + '"' + (on ? ' checked' : '') + '><span>' + esc(c.name) + '</span></label>';
      }).join('') + '</div>'
      + '<div class="yt-tabs mc-metric">' + tabs.map(function (t, i) {
        return '<button class="yt-tab' + (i === 0 ? ' on' : '') + '" type="button" data-k="' + esc(t.key) + '">' + esc(t.label) + '</button>';
      }).join('') + '</div>'
      + '<div class="ec" id="ec-' + esc(b.id) + '" style="height:' + (b.height || 440) + 'px"></div>'
      + '<div class="tc-note">' + (b.note || '') + '</div></div>';
    chartRegs.push({ id: b.id, cfg: b, el: 'ec-' + b.id, _mc: true, _metric: tabs.length ? tabs[0].key : null, _selected: def });
    return h;
  }

  /* ---------- 事件绑定：市值加权标签切换 ---------- */
  function bindCapWeighted(card, reg, chart) {
    var tabs = card.querySelectorAll('.yt-tab');
    var note = card.querySelector('.cw-note');
    Array.prototype.forEach.call(tabs, function (t) {
      t.onclick = function () {
        Array.prototype.forEach.call(tabs, function (x) { x.classList.toggle('on', x === t); });
        var key = t.getAttribute('data-k'); reg._view = key;
        var v = (reg.cfg.views || {})[key] || {};
        chart.setOption(_cwOpt(v), true);
        if (note) note.innerHTML = v.note || '';
      };
    });
  }

  /* ---------- 事件绑定：年度表格标签 ---------- */
  function bindYeartable(card) {
    var tabs = card.querySelectorAll('.yt-tab'), panes = card.querySelectorAll('.yt-pane');
    Array.prototype.forEach.call(tabs, function (t) {
      t.onclick = function () {
        Array.prototype.forEach.call(tabs, function (x) { x.classList.toggle('on', x === t); });
        var key = t.getAttribute('data-y');
        Array.prototype.forEach.call(panes, function (p) { p.classList.toggle('on', p.getAttribute('data-y') === key); });
      };
    });
  }

  /* ---------- 事件绑定：多公司勾选 + 指标切换 ---------- */
  function bindMultiCompare(card, reg, chart) {
    var tabs = card.querySelectorAll('.mc-metric .yt-tab');
    var boxes = card.querySelectorAll('.mc-co input[type=checkbox]');
    function refresh() {
      var sel = [];
      Array.prototype.forEach.call(boxes, function (bx) { if (bx.checked) sel.push(bx.value); });
      reg._selected = sel;
      var series = [], months = reg.cfg.months || [];
      var palette = ['#c8322b','#2b5f8a','#1f8a5f','#a9812f','#5b4a8a','#b5651d','#0f7b8a','#8a2b5f'];
      sel.forEach(function (k, idx) {
        var co = (reg.cfg.companies || []).find(function (c) { return c.key === k; });
        var data = ((reg.cfg.data || {})[k] || {})[reg._metric];
        if (!data) return;
        series.push({ name: (co ? co.name : k), type: 'line', data: data, color: palette[idx % palette.length], symbol: 'none', smooth: true });
      });
      var opt = {
        animationDuration: 400,
        grid: { left: 8, right: 14, top: 30, bottom: 30, containLabel: true },
        tooltip: { trigger: 'axis', backgroundColor: 'rgba(255,255,255,.98)', borderColor: '#e3e6ea', borderWidth: 1,
          textStyle: { color: '#101418', fontSize: 11.5 }, extraCssText: 'box-shadow:0 8px 24px rgba(16,20,24,.10);border-radius:10px;',
          axisPointer: { type: 'line', lineStyle: { color: '#c4ccd6', type: 'dashed' } } },
        legend: { top: 0, right: 0, itemWidth: 14, itemHeight: 2, textStyle: { color: '#6b7580', fontSize: 10 }, data: series.map(function (s) { return s.name; }) },
        xAxis: { type: 'category', boundaryGap: false, data: months, axisLine: { show: false }, axisTick: { show: false },
          axisLabel: { color: '#6b7580', fontSize: 9, interval: Math.max(0, Math.floor(months.length / 10)) } },
        yAxis: { type: 'value', scale: true, splitLine: { lineStyle: { color: '#f0f2f5' } }, axisLabel: { color: '#6b7580', fontSize: 9.5 } },
        series: series.map(function (s) {
          return { name: s.name, type: 'line', data: s.data, symbol: 'none', smooth: true,
            lineStyle: { width: 2, color: s.color }, itemStyle: { color: s.color }, connectNulls: false };
        }),
        markLine: {}
      };
      // 预测区阴影（2026Q4 起）
      var splitIdx = months.indexOf(reg.cfg.estStart);
      if (splitIdx > 0) {
        opt.series[0] = opt.series[0] || {};
        opt.xAxis.axisLabel = opt.xAxis.axisLabel || {};
        opt.graphic = [{ type: 'text', right: 12, top: 22, style: { text: '阴影区=一致预期', fill: '#9aa3ad', fontSize: 9 } }];
      }
      chart.setOption(opt, true);
    }
    Array.prototype.forEach.call(tabs, function (t) {
      t.onclick = function () {
        Array.prototype.forEach.call(tabs, function (x) { x.classList.toggle('on', x === t); });
        reg._metric = t.getAttribute('data-k'); refresh();
      };
    });
    Array.prototype.forEach.call(boxes, function (bx) { bx.onchange = function () {
      var parent = bx.closest('.mc-chip'); if (parent) parent.classList.toggle('on', bx.checked); refresh();
    }; });
    refresh();
  }

  /* ---------- 份额趋势：12季度业务收入柱状+同比线 + 份额变化表 ---------- */
  function shareTrendHTML(b) {
    chartRegs.push({ id: b.chartId, cfg: b.chart, el: 'ec-' + b.chartId });
    var cols = b.table && b.table.columns || [];
    var rows = b.table && b.table.rows || [];
    var h = '<div class="card chartcard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="ec" id="ec-' + esc(b.chartId) + '" style="height:' + (b.height || 360) + 'px"></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    if (rows.length) {
      h += '<div class="card tablecard"><div class="tc-h"><div><div class="tc-title">' + esc(b.table.title || '近期市场份额变化') + '</div>'
        + (b.table.subtitle ? '<div class="tc-sub">' + esc(b.table.subtitle) + '</div>' : '') + '</div></div>'
        + '<div class="t-scroll"><table class="dtable">' + theadHTML(cols, true) + tbodyHTML(cols, rows, b.table) + '</table></div>'
        + (b.table.note ? '<div class="tc-note">' + b.table.note + '</div>' : '') + '</div>';
    }
    return h;
  }

  function badgeTone(v) {
    var s = String(v || '');
    if (/强烈推荐|超配|核心超配|显著受益|共振偏多|扭亏|宽松支持/.test(s)) return 'strong';
    if (/推荐|标配偏多|温和受益|多头主导|空头回补|常态化/.test(s)) return 'buy';
    if (/中性|标配|持有|分歧|观望|结构性/.test(s)) return 'hold';
    if (/回避|低配|承压|共振偏空|外部承压|高空头/.test(s)) return 'avoid';
    return '';
  }

  /* ---------- 总览观点：数据驱动的板块/子行业观点卡 ---------- */
  function sectorViewHTML(b) {
    var vs = b.views || [];
    var cards = vs.map(function (v, i) {
      var tone = v.tone || 'neutral';
      var bullets = (v.points || []).map(function (p) {
        return '<li><b>' + esc(p.k) + '</b>' + (p.v || '') + '</li>';
      }).join('');
      var gotoAttr = v.goto ? ' data-goto="' + esc(v.goto) + '"' : '';
      var foot = (v.data || v.goto) ? '<div class="sv-foot"><span>' + esc(v.data || '') + '</span>' + (v.goto ? '<span class="sv-go">进入深度页 →</span>' : '') + '</div>' : '';
      return '<div class="sv-card ' + esc(tone) + '"' + gotoAttr + '><div class="sv-hd"><span class="sv-name">' + esc(v.name) + '</span>'
        + '<span class="sv-stance ' + esc(tone) + '">' + esc(v.stance || '') + '</span></div>'
        + '<div class="sv-sum">' + (v.summary || '') + '</div>'
        + '<ul class="sv-pts">' + bullets + '</ul>' + foot + '</div>';
    }).join('');
    return '<div class="sv-wrap">' + cards + '</div>';
  }

  /* ---------- 政策监管六维矩阵 ---------- */
  function policyMatrixHTML(b) {
    var items = b.items || [];
    var cards = items.map(function (it) {
      var tone = it.tone || 'warn';
      var tags = (it.beneficiaries || []).map(function (x) { return '<span class="ben">受益：' + esc(x) + '</span>'; }).join('')
        + (it.pressured || []).map(function (x) { return '<span class="prs">承压：' + esc(x) + '</span>'; }).join('');
      return '<div class="pm-card ' + esc(tone) + '">'
        + '<div class="pm-hd"><span class="pm-title">' + esc(it.domain) + '</span><span class="pill ' + badgeTone(it.status) + '">' + esc(it.status) + '</span></div>'
        + (it.docs ? '<div class="pm-doc"><b>关键文件：</b>' + esc(it.docs) + '</div>' : '')
        + '<div class="pm-body">' + esc(it.summary) + '</div>'
        + '<div class="pm-kv"><b>财务与估值传导：</b>' + esc(it.transmission) + '</div>'
        + (tags ? '<div class="pm-tags">' + tags + '</div>' : '')
        + '</div>';
    }).join('');
    return '<div class="card"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '互联网政策监管六大维度全景') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="pm-grid">' + cards + '</div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 子板块专属投资结论卡 ---------- */
  function sectorConclusionHTML(b) {
    var tone = b.tone || 'neutral';
    var dims = (b.dims || []).map(function (d) {
      return '<div class="sc-dim"><div class="sc-dim-l">' + esc(d.label) + '</div><div class="sc-dim-v">' + esc(d.value) + '</div>'
        + (d.sub ? '<div class="sc-dim-s">' + esc(d.sub) + '</div>' : '') + '</div>';
    }).join('');
    var picks = (b.picks || []).map(function (p) {
      return '<div class="sc-pick"><b>' + esc(p.name) + '</b><span class="pill ' + badgeTone(p.rating) + '">' + esc(p.rating) + '</span><span>' + esc(p.note) + '</span></div>';
    }).join('');
    return '<div class="sc-concl ' + esc(tone) + '">'
      + '<div class="sc-concl-hd"><div class="sc-concl-title">' + esc(b.title || '子板块投资结论') + '<span class="pill ' + badgeTone(b.stance) + '">' + esc(b.stance || '') + '</span></div>'
      + (b.score != null ? '<div class="cg-score">综合景气/赔率 <b>' + esc(b.score) + '</b><small>/100</small></div>' : '') + '</div>'
      + (dims ? '<div class="sc-dims">' + dims + '</div>' : '')
      + '<div class="sc-concl-sum">' + (b.summary || '') + '</div>'
      + (picks ? '<div class="sc-picks">' + picks + '</div>' : '')
      + (b.falsify ? '<div class="sc-fals"><b>核心证伪与跟踪指标：</b>' + esc(b.falsify) + '</div>' : '')
      + '</div>';
  }

  /* ---------- 个股投资建议交互矩阵 ---------- */
  var stockRecRegs = [];
  function stockRecsHTML(b) {
    var idx = stockRecRegs.length;
    stockRecRegs.push(b);
    return '<div class="card sr-wrap" data-sr-idx="' + idx + '">'
      + '<div class="tc-h"><div><div class="tc-title">' + esc(b.title || '全覆盖个股多因子打分与投资建议') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<button class="csvbtn btn-mini sr-csv" type="button">导出 CSV</button></div>'
      + '<div class="sr-summary"></div>'
      + '<div class="sr-bar"><div class="sr-filters sr-sec"></div><div class="sr-ctrl">'
      + '<input type="text" class="sr-search" placeholder="搜索公司 / 代码 / 逻辑...">'
      + '<select class="sr-sort"><option value="score">按综合评分排序</option><option value="upside">按外资目标价空间</option><option value="pe27">按 CY27E PE 从低到高</option><option value="tsy">按总股东回报率</option></select>'
      + '</div></div>'
      + '<div class="t-scroll"><table class="dtable sr-table"><thead><tr>'
      + '<th class="tl">公司 / 代码</th><th class="tl">主赛道</th><th>最新价</th><th>CY26E PE</th><th>CY27E PE</th><th>CY27E 营收增速</th><th>CY27E EPS增速</th><th>ROE</th><th>股东回报</th><th>目标价空间</th><th class="tl">筹码信号</th><th>综合得分</th><th class="tl">投资建议</th>'
      + '</tr></thead><tbody class="sr-tbody"></tbody></table></div>'
      + '<div class="sr-cards"></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '')
      + '</div>';
  }
  function bindStockRecs() {
    document.querySelectorAll('.sr-wrap').forEach(function (el) {
      var b = stockRecRegs[+el.dataset.srIdx]; if (!b) return;
      var items = (b.items || []).slice();
      var state = { sector: '全部', rating: '全部', q: '', sort: 'score' };
      var sectors = ['全部'];
      items.forEach(function (x) { if (x.sector && sectors.indexOf(x.sector) < 0) sectors.push(x.sector); });

      var sumEl = el.querySelector('.sr-summary');
      var secEl = el.querySelector('.sr-sec');
      var searchEl = el.querySelector('.sr-search');
      var sortEl = el.querySelector('.sr-sort');
      var tbody = el.querySelector('.sr-tbody');
      var cardsEl = el.querySelector('.sr-cards');
      var csvBtn = el.querySelector('.sr-csv');

      function ratingKey(r) {
        if (/强烈推荐/.test(r)) return 'strong';
        if (/推荐/.test(r)) return 'buy';
        if (/中性/.test(r)) return 'hold';
        return 'avoid';
      }

      function renderSummary() {
        var groups = [
          { r: '强烈推荐', cls: 'strong', label: '强烈推荐 · 核心超配' },
          { r: '推荐', cls: 'buy', label: '推荐 · 逢低配置' },
          { r: '中性持有', cls: 'hold', label: '中性持有 · 标配观望' },
          { r: '谨慎回避', cls: 'avoid', label: '谨慎回避 · 防御/空头' }
        ];
        sumEl.innerHTML = groups.map(function (g) {
          var arr = items.filter(function (x) { return x.rating === g.r; });
          var names = arr.map(function (x) { return x.name; }).join('、') || '—';
          var on = state.rating === g.r ? ' on' : '';
          return '<div class="sr-sumbox ' + g.cls + on + '" data-r="' + esc(g.r) + '">'
            + '<div class="l">' + esc(g.label) + '</div>'
            + '<div class="v">' + arr.length + '<span style="font-size:12px;font-weight:600;margin-left:3px">只</span></div>'
            + '<div class="s" title="' + esc(names) + '">' + esc(names) + '</div></div>';
        }).join('');
        sumEl.querySelectorAll('.sr-sumbox').forEach(function (box) {
          box.onclick = function () {
            var r = box.dataset.r;
            state.rating = (state.rating === r) ? '全部' : r;
            renderSummary(); renderList();
          };
        });
      }

      function renderSecBtns() {
        secEl.innerHTML = sectors.map(function (s) {
          return '<button type="button" class="sr-btn' + (state.sector === s ? ' on' : '') + '" data-s="' + esc(s) + '">' + esc(s) + '</button>';
        }).join('');
        secEl.querySelectorAll('.sr-btn').forEach(function (btn) {
          btn.onclick = function () {
            state.sector = btn.dataset.s;
            renderSecBtns(); renderList();
          };
        });
      }

      function getFiltered() {
        var q = state.q.trim().toLowerCase();
        var list = items.filter(function (x) {
          if (state.sector !== '全部' && x.sector !== state.sector) return false;
          if (state.rating !== '全部' && x.rating !== state.rating) return false;
          if (q) {
            var hay = (x.name + ' ' + x.ticker + ' ' + x.sector + ' ' + x.thesis + ' ' + x.risk + ' ' + x.rating).toLowerCase();
            if (hay.indexOf(q) < 0) return false;
          }
          return true;
        });
        list.sort(function (a, c) {
          if (state.sort === 'upside') return (c.tpUpside == null ? -999 : c.tpUpside) - (a.tpUpside == null ? -999 : a.tpUpside);
          if (state.sort === 'pe27') return (a.pe27 == null || a.pe27 <= 0 ? 999 : a.pe27) - (c.pe27 == null || c.pe27 <= 0 ? 999 : c.pe27);
          if (state.sort === 'tsy') return (c.tsy == null ? -999 : c.tsy) - (a.tsy == null ? -999 : a.tsy);
          return (c.score || 0) - (a.score || 0);
        });
        return list;
      }

      function renderList() {
        var list = getFiltered();
        tbody.innerHTML = list.map(function (x) {
          var rk = ratingKey(x.rating);
          var sc = x.score || 0, sCol = sc >= 75 ? '#c8322b' : (sc >= 64 ? '#2b5f8a' : (sc >= 52 ? '#a9812f' : '#1f8a5f'));
          var epsCell = typeof x.epsG27 === 'string' ? '<span class="pill strong">' + esc(x.epsG27) + '</span>' : '<span class="' + cls(x.epsG27) + '">' + pct(x.epsG27, 1) + '</span>';
          var upCell = x.tpUpside != null ? '<span class="' + cls(x.tpUpside) + '">' + pct(x.tpUpside, 1) + '</span>' : '—';
          return '<tr data-id="' + esc(x.id) + '">'
            + '<td class="tl"><b>' + esc(x.name) + '</b> <span style="color:#8b949e;font-size:10.5px">' + esc(x.ticker) + '</span></td>'
            + '<td class="tl">' + esc(x.sector) + '</td>'
            + '<td>' + (x.priceStr ? esc(x.priceStr) : '—') + '</td>'
            + '<td>' + (x.pe26 != null ? fx(x.pe26, 1) + '×' : '—') + '</td>'
            + '<td>' + (x.pe27 != null ? fx(x.pe27, 1) + '×' : '—') + '</td>'
            + '<td><span class="' + cls(x.revG27) + '">' + pct(x.revG27, 1) + '</span></td>'
            + '<td>' + epsCell + '</td>'
            + '<td>' + (x.roe != null ? fx(x.roe, 1) + '%' : '—') + '</td>'
            + '<td>' + (x.tsy != null ? fx(x.tsy, 1) + '%' : '—') + '</td>'
            + '<td>' + upCell + '</td>'
            + '<td class="tl"><span class="pill ' + badgeTone(x.flowSig) + '">' + esc(x.flowSig || '—') + '</span></td>'
            + '<td><span class="score-wrap"><span class="score-bar"><i style="width:' + sc + '%;background:' + sCol + '"></i></span><span class="score-num" style="color:' + sCol + '">' + sc + '</span></span></td>'
            + '<td class="tl"><span class="pill ' + rk + '">' + esc(x.rating) + '</span></td>'
            + '</tr>';
        }).join('');

        cardsEl.innerHTML = list.map(function (x) {
          var rk = ratingKey(x.rating);
          var dims = [
            { l: '基本面', v: x.sFund, m: 30 },
            { l: '估值赔率', v: x.sVal, m: 25 },
            { l: '股东回报', v: x.sRet, m: 15 },
            { l: '政策壁垒', v: x.sPol, m: 15 },
            { l: '资金筹码', v: x.sFlow, m: 15 }
          ];
          var dHtml = dims.map(function (d) {
            var w = Math.round((d.v || 0) / d.m * 100);
            return '<div class="sr-ditem"><div>' + d.l + '</div><div class="sr-dbar"><i style="width:' + w + '%"></i></div><b>' + (d.v || 0) + '/' + d.m + '</b></div>';
          }).join('');
          var tpStr = x.tpStr ? (esc(x.tpStr) + (x.tpUpside != null ? ' (<span class="' + cls(x.tpUpside) + '">' + pct(x.tpUpside, 1) + '</span>)' : '')) : '暂无外资覆盖';
          return '<div class="sr-card ' + rk + '" id="sr-card-' + esc(x.id) + '">'
            + '<div class="sr-chd"><div><div class="sr-cname">' + esc(x.name) + '<span class="ii-mkt">' + esc(x.sector) + '</span></div>'
            + '<div class="sr-ccode">' + esc(x.ticker) + (x.adr ? ' / ' + esc(x.adr) : '') + ' · 市值 ' + esc(x.mcapStr || '—') + '</div></div>'
            + '<div class="sr-cright"><span class="sr-cscore">' + (x.score || 0) + '分</span><span class="pill ' + rk + '">' + esc(x.rating) + '</span></div></div>'
            + '<div class="sr-kstrip">'
            + '<div class="sr-kcell"><div class="kl">最新价</div><div class="kv">' + esc(x.priceStr || '—') + '</div></div>'
            + '<div class="sr-kcell"><div class="kl">CY27E PE</div><div class="kv">' + (x.pe27 != null ? fx(x.pe27, 1) + '×' : '—') + '</div></div>'
            + '<div class="sr-kcell"><div class="kl">外资一致目标价</div><div class="kv" style="font-size:11px">' + tpStr + '</div></div>'
            + '<div class="sr-kcell"><div class="kl">总股东回报</div><div class="kv">' + (x.tsy != null ? fx(x.tsy, 1) + '%' : '—') + '</div></div>'
            + '</div>'
            + '<div class="sr-dims">' + dHtml + '</div>'
            + '<div class="sr-text">'
            + '<div><b>基本面与数据逻辑：</b>' + esc(x.thesis) + '</div>'
            + '<div><b>核心风险与证伪点：</b>' + esc(x.risk) + '</div>'
            + '</div>'
            + '<div class="sr-foot"><span class="sr-action">操作建议：' + esc(x.action) + '</span><span>筹码：' + esc(x.flowSig || '—') + '</span></div>'
            + '</div>';
        }).join('');

        tbody.querySelectorAll('tr').forEach(function (tr) {
          tr.onclick = function () {
            var card = document.getElementById('sr-card-' + tr.dataset.id);
            if (card) {
              card.scrollIntoView({ behavior: 'smooth', block: 'center' });
              card.classList.add('flash');
              setTimeout(function () { card.classList.remove('flash'); }, 1500);
            }
          };
        });
      }

      searchEl.oninput = function () { state.q = searchEl.value; renderList(); };
      sortEl.onchange = function () { state.sort = sortEl.value; renderList(); };
      if (csvBtn && window.EC) {
        csvBtn.onclick = function () {
          var rows = [['公司','代码','主赛道','最新价','CY26E PE','CY27E PE','CY27E营收增速%','CY27E EPS增速%','ROE%','股东回报率%','外资目标价空间%','筹码信号','综合得分','投资建议','核心逻辑','风险证伪','操作建议']];
          getFiltered().forEach(function (x) {
            rows.push([x.name, x.ticker, x.sector, x.priceStr || '', x.pe26 || '', x.pe27 || '', x.revG27 || '', x.epsG27 || '', x.roe || '', x.tsy || '', x.tpUpside || '', x.flowSig || '', x.score || '', x.rating || '', x.thesis || '', x.risk || '', x.action || '']);
          });
          window.EC.downloadCSV('internet_stock_recommendations.csv', rows);
        };
      }
      renderSummary(); renderSecBtns(); renderList();
    });
  }


  /* 表头/表体辅助（供 yeartable/shareTrend 复用) */
  function theadHTML(cols, sortable) {
    return '<thead><tr>' + (cols || []).map(function (c, i) {
      return '<th class="' + (c.align === 'left' ? 'tl' : 'tr') + ((sortable !== false && c.key) ? ' sortable' : '') + '" data-key="' + esc(c.key || '') + '" data-i="' + i + '">' + esc(c.label) + (c.unit ? '<span class="th-u">' + esc(c.unit) + '</span>' : '') + '</th>';
    }).join('') + '</tr></thead>';
  }
  function tbodyHTML(cols, rows, cfg) {
    var h = '<tbody>';
    (rows || []).forEach(function (r) {
      h += '<tr>' + (cols || []).map(function (c) {
        var v = r[c.key], cell = '';
        if (v == null) cell = '—';
        else if (typeof v === 'number') cell = fx(v, c.digits == null ? 1 : c.digits) + (c.unit ? '<span class="cell-u">' + esc(c.unit) + '</span>' : '');
        else cell = esc(v);
        if (c.type === 'spark') cell = sparklineSVG(v, c.color, c.w || 120, 20);
        if (c.type === 'pct' && v != null) {
          if (typeof v === 'string') {
            var sTone = /扭亏|改善|超配/.test(v) ? 'strong' : (/转亏|承压/.test(v) ? 'avoid' : 'hold');
            cell = '<span class="pill ' + sTone + '">' + esc(v) + '</span>';
          } else {
            cell = '<span class="' + cls(v) + '">' + pct(v, c.digits) + '</span>';
          }
        }
        if (c.type === 'badge' && v != null) cell = '<span class="pill ' + (r[c.tone] || badgeTone(v)) + '">' + esc(v) + '</span>';
        if (c.type === 'score' && v != null && !isNaN(v)) {
          var sc = Number(v), sCol = sc >= 75 ? '#c8322b' : (sc >= 64 ? '#2b5f8a' : (sc >= 52 ? '#a9812f' : '#1f8a5f'));
          cell = '<span class="score-wrap"><span class="score-bar"><i style="width:' + Math.min(100, Math.max(0, sc)) + '%;background:' + sCol + '"></i></span><span class="score-num" style="color:' + sCol + '">' + fx(sc, 0) + '</span></span>';
        }
        return '<td class="' + (c.align === 'left' ? 'tl' : 'tr') + (c.wrap ? ' wrapcell' : '') + '"' + (typeof v === 'number' ? ' data-v="' + v + '"' : '') + '>' + cell + '</td>';
      }).join('') + '</tr>';
    });
    return h + '</tbody>';
  }

  function makeOption(cfg) {
    var C = window.EC;
    if (cfg.chartType === 'scatter') {
      var scSeries = (cfg.series || []).map(function (s) {
        return {
          name: s.name, type: 'scatter', symbolSize: s.symbolSize || 16,
          data: (s.data || []).map(function (pt) {
            return { name: pt.name, value: [pt.x, pt.y, pt.size || 14], meta: pt, itemStyle: pt.color ? { color: pt.color, borderColor: '#fff', borderWidth: 1.5 } : undefined };
          }),
          itemStyle: s.color ? { color: s.color, borderColor: '#fff', borderWidth: 1.5, opacity: 0.9 } : undefined,
          label: { show: true, position: 'top', distance: 4, formatter: function (p) { return p.data && p.data.name || ''; }, fontSize: 10, color: '#101418', fontWeight: 600 },
          labelLayout: { moveOverlap: 'shiftY' },
          markLine: s.markLine || undefined
        };
      });
      if (cfg.splitX != null || cfg.splitY != null) {
        var ml = [];
        if (cfg.splitX != null) ml.push({ xAxis: cfg.splitX, lineStyle: { color: '#9aa3ad', type: 'dashed', width: 1.2 } });
        if (cfg.splitY != null) ml.push({ yAxis: cfg.splitY, lineStyle: { color: '#9aa3ad', type: 'dashed', width: 1.2 } });
        if (scSeries[0]) scSeries[0].markLine = { silent: true, symbol: 'none', label: { show: false }, data: ml };
      }
      return {
        animationDuration: 550,
        grid: { left: cfg.gridLeft || 58, right: cfg.gridRight || 34, top: cfg.gridTop || 38, bottom: 48 },
        tooltip: C.tipItem(function (p) {
          var m = (p.data && p.data.meta) || {};
          return '<b>' + esc(m.name || p.name || '') + '</b>' + (m.tag ? ' · <span style="color:#c8322b">' + esc(m.tag) + '</span>' : '')
            + '<br>' + esc(cfg.xName || 'X') + '：<b>' + fx(p.value[0], 1) + (cfg.xUnit || '') + '</b>'
            + '<br>' + esc(cfg.yName || 'Y') + '：<b>' + fx(p.value[1], 1) + (cfg.yUnit || '') + '</b>'
            + (m.note ? '<br><span style="color:#6b7580;font-size:11px">' + esc(m.note) + '</span>' : '');
        }),
        legend: scSeries.length > 1 ? { top: 0, right: 0, textStyle: { color: '#6b7580', fontSize: 10.5 } } : { show: false },
        xAxis: { type: 'value', name: cfg.xName || '', nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: '#6b7580', fontSize: 10.5 }, min: cfg.xMin, max: cfg.xMax, splitLine: { lineStyle: { color: '#f0f2f5' } }, axisLabel: { color: '#6b7580', fontSize: 10 } },
        yAxis: { type: 'value', name: cfg.yName || '', nameTextStyle: { color: '#6b7580', fontSize: 10.5 }, min: cfg.yMin, max: cfg.yMax, splitLine: { lineStyle: { color: '#f0f2f5' } }, axisLabel: { color: '#6b7580', fontSize: 10 } },
        graphic: (cfg.quadrants && cfg.quadrants.length === 4) ? [
          { type: 'text', right: 38, top: 44, style: { text: cfg.quadrants[0], fill: '#c8322b', fontSize: 10.5, fontWeight: 700, opacity: 0.72 } },
          { type: 'text', left: 66, top: 44, style: { text: cfg.quadrants[1], fill: '#2b5f8a', fontSize: 10.5, fontWeight: 700, opacity: 0.72 } },
          { type: 'text', left: 66, bottom: 56, style: { text: cfg.quadrants[2], fill: '#1f8a5f', fontSize: 10.5, fontWeight: 700, opacity: 0.72 } },
          { type: 'text', right: 38, bottom: 56, style: { text: cfg.quadrants[3], fill: '#a9812f', fontSize: 10.5, fontWeight: 700, opacity: 0.72 } }
        ] : undefined,
        series: scSeries
      };
    }
    if (cfg.horizontal) {
      var hSeries = (cfg.series || []).map(function (s) {
        var o = { name: s.name, type: 'bar', data: s.data, stack: s.stack, barMaxWidth: s.barWidth || 16, itemStyle: { color: s.color, borderRadius: s.stack ? 0 : [0, 4, 4, 0] } };
        if (s.label) o.label = s.label;
        if (s.markLine) o.markLine = s.markLine;
        return o;
      });
      return {
        animationDuration: 550,
        grid: { left: cfg.gridLeft || 92, right: cfg.gridRight || 36, top: cfg.gridTop || 32, bottom: 32 },
        tooltip: C.tipAxis(cfg.tipFmt),
        legend: { top: 0, right: 0, itemWidth: 12, itemHeight: 8, textStyle: { color: '#6b7580', fontSize: 10.5 } },
        xAxis: { type: 'value', name: cfg.xName || '', splitLine: { lineStyle: { color: '#f0f2f5' } }, axisLabel: { color: '#6b7580', fontSize: 10, formatter: cfg.xFmt || null } },
        yAxis: { type: 'category', data: cfg.x || [], inverse: cfg.inverse !== false, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: '#3d4750', fontSize: 11, fontWeight: 600 } },
        series: hSeries
      };
    }
    var series = (cfg.series || []).map(function (s) {
      var o = { name: s.name, type: s.type || 'line', data: s.data, smooth: s.smooth != null ? s.smooth : true,
        symbol: s.symbol || 'circle', symbolSize: s.symbolSize != null ? s.symbolSize : 5, lineStyle: { width: s.width || 2, type: s.lineType || 'solid' }, itemStyle: { color: s.color } };
      if (s.area) { o.areaStyle = { opacity: s.area }; }
      if (s.yAxisIndex) o.yAxisIndex = s.yAxisIndex;
      if (s.barWidth) o.barWidth = s.barWidth;
      if (s.stack) o.stack = s.stack;
      if (s.markLine) o.markLine = s.markLine;
      if (s.type === 'bar' && s.colorBySign) {
        o.itemStyle = { color: function (p) { return p.value >= 0 ? '#c8322b' : '#1f8a5f'; } };
      }
      return o;
    });
    var yAxes = cfg.yAxes || [{ type: 'value', name: cfg.yName || '', axisLabel: { formatter: cfg.yFmt || null } }];
    // 右轴单位已写在对应系列名里，再画轴名会与图例在右上角重叠，故右轴不显示轴名（与消费参考终端一致）
    yAxes = yAxes.map(function (y, i) { return Object.assign({ type: 'value', splitLine: { lineStyle: { color: '#f0f2f5' } }, axisLabel: { color: '#6b7580', fontSize: 10, formatter: y.formatter || cfg.yFmt || null }, axisLine: { show: false }, axisTick: { show: false }, name: i > 0 ? '' : (y.name || ''), nameTextStyle: { color: '#9aa3ad', fontSize: 10, padding: [0, 0, 4, 0] } }, y, i > 0 ? { name: '' } : {}); });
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
        if (r._cw) {
          var v = (r.cfg.views || {})[r._view] || {};
          c.setOption(_cwOpt(v), true);
          var cardCW = el.closest('.card'); if (cardCW) bindCapWeighted(cardCW, r, c);
        } else if (r._mc) {
          c.setOption({ xAxis: { type: 'category', data: r.cfg.months || [] }, yAxis: { type: 'value' }, series: [] });
          var cardMC = el.closest('.card'); if (cardMC) bindMultiCompare(cardMC, r, c);
        } else {
          c.setOption(makeOption(r.cfg));
        }
        myCharts.push(c);
        var card = el.closest('.card');
        if (card) { var btn = card.querySelector('.csvbtn'); if (btn) btn.onclick = function (e) { e.stopPropagation(); C.downloadCSV((r.cfg.csvName || r.id) + '.csv', r.cfg.csv || [['series', 'value']]); }; }
      } catch (e) { console.error('chart ' + r.id, e); }
    });
  }

  /* ---------- 文本块 ---------- */
  function proseHTML(b) {
    if (b.divider) {
      return '<div class="sec-div"><span class="sec-n">' + esc(b.title || '') + '</span>'
        + (b.sub ? '<span class="sec-d">' + esc(b.sub) + '</span>' : '') + '</div>';
    }
    return '<div class="card prose"><div class="tc-title">' + esc(b.title || '') + '</div>' + (b.html || '') + '</div>';
  }

  /* ==================== 方法论组件（迁移自参考板块框架） ==================== */
  /* 来源分级条 A/B/C */
  function sourcebarHTML(b) {
    var lvMap={free:['免费真实','lv-free'],proxy:['代理口径','lv-proxy'],pay:['付费未接入','lv-pay'],judge:['研究判断','lv-judge'],official:['一手/官方','lv-free']};
    var items=(b.items||[]).map(function(it){
      var lv=lvMap[it.level]||lvMap.free;
      return '<div class="sb-item"><div class="sb-l">'+esc(it.label)+'</div><div class="sb-src">'+esc(it.src)+'</div>'
        +'<div class="sb-meta"><span class="lv '+lv[1]+'">'+lv[0]+'</span><span class="sb-date">'+esc(it.date||'')+'</span></div></div>';
    }).join('');
    return '<div class="card sourcebar"><div class="tc-h"><div><div class="tc-title">'+esc(b.title||'数据来源与口径分级')+'</div>'
      +(b.subtitle?'<div class="tc-sub">'+esc(b.subtitle)+'</div>':'')+'</div></div>'
      +'<div class="sb-grid">'+items+'</div>'
      +(b.note?'<div class="tc-note">'+b.note+'</div>':'')+'</div>';
  }
  /* A/B/C 可靠度分级与标记体系 */
  function gradeboxHTML(b){
    var gmap={A:['gb-a','一手'],B:['gb-b','二手'],C:['gb-c','推演/线索']};
    var grades=(b.grades||[]).map(function(g){
      var m=gmap[g.level]||gmap.C;
      return '<div class="gb-item '+m[0]+'"><div class="gb-hd"><span class="gb-lv">'+esc(g.level)+'</span><b>'+esc(g.name)+'</b><span class="gb-tag">'+m[1]+'</span></div>'
        +'<div class="gb-desc">'+esc(g.desc)+'</div><div class="gb-ex">例：'+esc(g.ex||'')+'</div></div>';
    }).join('');
    var marks=(b.marks||[]).map(function(m){
      return '<div class="gb-mark"><span class="mk mk-'+(m.k||'p')+'">'+esc(m.t)+'</span><span>'+esc(m.d)+'</span></div>';
    }).join('');
    return '<div class="card gradebox"><div class="tc-h"><div><div class="tc-title">'+esc(b.title||'来源可靠度分级与标记体系')+'</div>'
      +(b.subtitle?'<div class="tc-sub">'+esc(b.subtitle)+'</div>':'')+'</div></div>'
      +'<div class="gb-grid">'+grades+'</div>'
      +(marks?'<div class="gb-marks"><div class="gb-marks-hd">标记体系（每个关键数字都要带标记）</div><div class="gb-mark-grid">'+marks+'</div></div>':'')
      +(b.note?'<div class="tc-note">'+b.note+'</div>':'')+'</div>';
  }
  /* 周期定位仪 */
  function cyclegaugeHTML(b){
    var labels=b.labels||[],n=labels.length||4;
    var pos=Math.max(0,Math.min(n-1,b.position||0));
    var dots=labels.map(function(l,i){var on=i===pos?' on':'';return '<div class="cg-node'+on+'"><i></i><span>'+esc(l)+'</span></div>';}).join('');
    var sigs=(b.signals||[]).map(function(sg){
      var d=sg.dir==='up'?'up':(sg.dir==='down'?'down':'flat');
      var ar=sg.dir==='up'?'▲':(sg.dir==='down'?'▼':'—');
      return '<div class="cg-sig"><span class="cg-sn">'+esc(sg.name)+'</span>'
        +'<span class="cg-sv '+d+'">'+ar+' '+esc(sg.value)+'</span><span class="cg-ss">'+esc(sg.src)+'</span></div>';
    }).join('');
    return '<div class="card cyclegauge"><div class="tc-h"><div><div class="tc-title">景气周期定位仪</div>'
      +'<div class="tc-sub">领先指标综合判断 · 截至 '+esc(b.asof||'')+'</div></div>'
      +'<div class="cg-score">周期温度 <b style="color:'+(b.color||'#c8322b')+'">'+(b.score||0)+'</b><small>/100</small></div></div>'
      +'<div class="cg-track"><div class="cg-line"><i style="width:'+Math.round((pos+0.5)/n*100)+'%;background:'+(b.color||'#c8322b')+'"></i></div>'
      +'<div class="cg-nodes">'+dots+'</div></div>'
      +'<div class="cg-sigs"><div class="cg-sigs-hd">领先/同步指标（真实数据）</div>'+sigs+'</div>'
      +(b.note?'<div class="tc-note">'+b.note+'</div>':'')+'</div>';
  }
  /* 传导链 */
  function flowchainHTML(b){
    var nodes=(b.nodes||[]).map(function(nd,i){
      var role=nd.role==='kpi'?'<span class="fc-role kpi">KPI变量</span>':(nd.role==='acc'?'<span class="fc-role acc">结果项</span>':'');
      return '<div class="fc-node"><div class="fc-nhead"><span class="fc-idx">'+(i+1)+'</span><b>'+esc(nd.name)+'</b>'+role+'</div>'
        +'<div class="fc-body">'+esc(nd.desc)+'</div>'
        +(nd.data?'<div class="fc-data">'+esc(nd.data)+'</div>':'')
        +(nd.src?'<div class="fc-src">'+esc(nd.src)+'</div>':'')+'</div>'
        +(i<(b.nodes||[]).length-1?'<div class="fc-arrow">→</div>':'');
    }).join('');
    return '<div class="card flowchain"><div class="tc-h"><div><div class="tc-title">'+esc(b.title||'传导链')+'</div>'
      +(b.subtitle?'<div class="tc-sub">'+esc(b.subtitle)+'</div>':'')+'</div></div>'
      +'<div class="fc-track">'+nodes+'</div>'
      +(b.note?'<div class="tc-note">'+b.note+'</div>':'')+'</div>';
  }
  /* 评分卡 */
  function scorecardHTML(b){
    var max=b.max||4;
    var rows=(b.items||[]).map(function(it){
      var dots='',seg=8;
      for(var i=1;i<=seg;i++){var on=it.score>=(i/seg)*max-0.001;dots+='<i class="'+(on?'on':'')+'"></i>';}
      return '<div class="sc-row"><div class="sc-l"><div class="sc-name">'+esc(it.name)+'</div>'
        +'<div class="sc-dots">'+dots+'</div><div class="sc-score">'+it.score+'/'+max+'</div></div>'
        +'<div class="sc-ev"><div><span class="sc-k ok">证据</span>'+esc(it.evidence||'')+'</div>'
        +'<div><span class="sc-k no">反证</span>'+esc(it.counter||'')+'</div>'
        +'<div><span class="sc-k ob">观察</span>'+esc(it.observe||'')+'</div></div></div>';
    }).join('');
    return '<div class="card scorecard"><div class="tc-h"><div><div class="tc-title">'+esc(b.title||'评分卡')+'</div>'
      +(b.subtitle?'<div class="tc-sub">'+esc(b.subtitle)+'</div>':'')+'</div>'
      +(b.total!=null?'<div class="cg-score">合计 <b>'+b.total+'</b><small>/'+((b.items||[]).length*max)+'</small></div>':'')+'</div>'
      +'<div class="sc-list">'+rows+'</div>'
      +(b.note?'<div class="tc-note">'+b.note+'</div>':'')+'</div>';
  }
  /* 阶梯（纪律阶梯） */
  function ladderHTML(b){
    var lv=(b.levels||[]).map(function(l,i){
      return '<div class="ld-step"><div class="ld-num">'+(i+1)+'</div>'
        +'<div class="ld-main"><div class="ld-name">'+esc(l.name)+'<span class="ld-flag '+(l.tone|| '')+'">'+esc(l.flag||'')+'</span></div>'
        +'<div class="ld-desc">'+esc(l.desc)+'</div><div class="ld-ex">'+esc(l.ex||'')+'</div></div></div>';
    }).join('');
    return '<div class="card ladder"><div class="tc-h"><div><div class="tc-title">'+esc(b.title||'纪律阶梯')+'</div>'
      +(b.subtitle?'<div class="tc-sub">'+esc(b.subtitle)+'</div>':'')+'</div></div>'
      +'<div class="ld-list">'+lv+'</div>'
      +(b.note?'<div class="tc-note">'+b.note+'</div>':'')+'</div>';
  }
  /* 产业链图谱 */
  function chainmapHTML(b){
    var segs=(b.segments||[]).map(function(sg){
      var subs=(sg.subs||[]).map(function(u){
        return '<div class="cm-sub"><div class="cm-subname">'+esc(u.name)+'</div>'
          +'<div class="cm-lead"><span>海外</span>'+esc(u.global)+'</div><div class="cm-lead"><span>中国</span>'+esc(u.cn)+'</div>'
          +'<div class="cm-rate">'+esc(u.rate)+'</div>'+(u.note?'<div class="cm-note">'+esc(u.note)+'</div>':'')+'</div>';
      }).join('');
      return '<div class="cm-seg"><div class="cm-hd" style="border-color:'+(sg.color||'#2b5f8a')+'"><i style="background:'+(sg.color||'#2b5f8a')+'"></i>'+esc(sg.name)+'</div>'
        +'<div class="cm-body">'+subs+'</div></div>';
    }).join('');
    return '<div class="card chainmap"><div class="tc-h"><div><div class="tc-title">'+esc(b.title||'产业链图谱')+'</div>'
      +(b.subtitle?'<div class="tc-sub">'+esc(b.subtitle)+'</div>':'')+'</div></div>'
      +'<div class="cm-grid">'+segs+'</div>'
      +(b.note?'<div class="tc-note">'+b.note+'</div>':'')+'</div>';
  }
  /* 交易触发器（当前值→阈值→状态→动作） */
  function triggerHTML(b){
    var rows=(b.items||[]).map(function(it){
      var st=it.status||'观察',stCls=/触发/.test(st)?'fs-warn':(/接近/.test(st)?'fs-warn':'fs-ok');
      return '<tr><td class="tl">'+esc(it.sig)+'</td><td>'+esc(it.now)+'</td><td>'+esc(it.threshold)+'</td>'
        +'<td><span class="fs-badge '+stCls+'">'+esc(st)+'</span></td><td class="tl">'+esc(it.action||'')+'</td><td class="tl fs-src">'+esc(it.src||'')+'</td></tr>';
    }).join('');
    return '<div class="card tablecard"><div class="tc-h"><div><div class="tc-title">'+esc(b.title||'交易触发器与仓位纪律')+'</div>'
      +(b.subtitle?'<div class="tc-sub">'+esc(b.subtitle)+'</div>':'')+'</div></div>'
      +'<div class="t-scroll"><table class="dtable"><thead><tr><th class="tl">触发信号</th><th>当前值</th><th>阈值</th><th>状态</th><th class="tl">动作/纪律</th><th class="tl">来源</th></tr></thead><tbody>'+rows+'</tbody></table></div>'
      +(b.note?'<div class="tc-note">'+b.note+'</div>':'')+'</div>';
  }


  /* ---------- 对手盘雷达 ---------- */
  function radarHTML(b) {
    return '<div class="card radar-card"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '对手盘雷达') + '</div>'
      + '<div class="tc-sub">' + esc(b.sub || '') + '</div></div></div>'
      + '<div class="radar-grid">' + (b.rows || []).map(function (r) {
        var tone = badgeTone(r.sig);
        var sb = r.sb20, sh = r.short, si = r.siPct;
        var sbTxt = sb == null ? '—' : ((sb > 0 ? '+' : '') + fx(sb, 2) + 'pp');
        return '<div class="radar-item"><div class="ri-h"><b>' + esc(r.name) + '</b><span class="pill ' + tone + '">' + esc(r.sig) + '</span></div>'
          + '<div class="ri-row"><span>南向20日</span><div class="ri-track"><i style="width:' + Math.min(100, Math.abs(sb || 0) * 65) + '%;background:' + (sb >= 0 ? '#c8322b' : '#1f8a5f') + '"></i></div><em class="' + cls(sb) + '">' + sbTxt + '</em></div>'
          + '<div class="ri-row"><span>20日沽空</span><div class="ri-track"><i style="width:' + Math.min(100, (sh || 0) * 2.2) + '%;background:' + (sh >= 25 ? '#1f8a5f' : '#2b5f8a') + '"></i></div><em>' + val(sh, 1, '%') + '</em></div>'
          + (si != null ? '<div class="ri-row"><span>SFC淡仓</span><div class="ri-track"><i style="width:' + Math.min(100, si * 8) + '%;background:' + (si >= 5 ? '#1f8a5f' : '#9aa8b4') + '"></i></div><em>' + val(si, 2, '%') + '</em></div>' : '')
          + '</div>';
      }).join('') + '</div>' + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 配对比较器 ---------- */
  function pairHTML(b) {
    pairRegs.push(b);
    var opts = (b.companies || []).map(function (c, i) {
      return '<option value="' + esc(c.id) + '"' + (i === 0 ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');
    var opts2 = (b.companies || []).map(function (c, i) {
      return '<option value="' + esc(c.id) + '"' + (i === 1 ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');
    return '<div class="card paircard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '配对比较器') + '</div>'
      + '<div class="tc-sub">' + esc(b.sub || '') + '</div></div></div>'
      + '<div class="pair-sel"><label>标的 A <select class="pairA">' + opts + '</select></label>'
      + '<span class="pair-vs">VS</span><label>标的 B <select class="pairB">' + opts2 + '</select></label></div>'
      + '<div class="pair-out"></div>' + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }
  function bindPairs() {
    var cards = document.querySelectorAll('.paircard');
    cards.forEach(function (card, idx) {
      var b = pairRegs[idx]; if (!b) return;
      var sa = card.querySelector('.pairA'), sb = card.querySelector('.pairB'), out = card.querySelector('.pair-out');
      function draw() {
        var a = (b.companies || []).filter(function (c) { return c.id === sa.value; })[0];
        var z = (b.companies || []).filter(function (c) { return c.id === sb.value; })[0];
        if (!a || !z) return;
        var metrics = [
          { k:'pe26', n:'CY26E PE ×', d:1 }, { k:'pe27', n:'CY27E PE ×', d:1 },
          { k:'pe_pct', n:'PE 历史分位 %', d:1 }, { k:'revyoy', n:'营收 YoY %', d:1, p:true },
          { k:'gm', n:'毛利率 %', d:1 }, { k:'npm', n:'净利率 %', d:1 },
          { k:'roe', n:'ROE %', d:1 }, { k:'tsy', n:'总股东回报率 %', d:1 },
          { k:'tpUpside', n:'外资目标价空间 %', d:1, p:true }, { k:'pos', n:'52周价格位置 %', d:1 },
          { k:'sb20', n:'南向20日变动 pp', d:2, p:false }, { k:'short', n:'20日均沽空 %', d:1 },
          { k:'siPct', n:'SFC 淡仓比例 %', d:2 }, { k:'score', n:'多因子综合得分', d:0 }
        ];
        var rows = metrics.map(function (m) {
          var av = a[m.k], zv = z[m.k], dv = (av != null && zv != null) ? av - zv : null;
          var fmt = function (v) { return v == null ? '—' : (m.p ? pct(v, m.d) : fx(v, m.d)); };
          return '<tr><td class="tl">' + esc(m.n) + '</td><td>' + fmt(av) + '</td><td>' + fmt(zv) + '</td>'
            + '<td class="' + cls(dv) + '">' + (dv == null ? '—' : (dv > 0 ? '+' : '') + fx(dv, m.d)) + '</td></tr>';
        }).join('');
        out.innerHTML = '<div class="t-scroll"><table class="dtable pair-table"><thead><tr><th class="tl">指标</th><th>' + esc(a.name) + '</th><th>' + esc(z.name) + '</th><th>差值 A−B</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
          + '<p class="pair-note">差值仅为机械对照，不构成相对价值或买卖结论；PE/PB/价格位置行不越界比较不同会计准则口径。</p>';
      }
      sa.onchange = draw; sb.onchange = draw; draw();
    });
  }

  /* ---------- 事件时间轴 ---------- */
  function timelineHTML(b) {
    var imap = { positive:'偏多', negative:'偏空', neutral:'中性' };
    var cmap = { positive:'hot', negative:'cool', neutral:'' };
    return '<div class="card timeline-card"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '事件时间轴') + '</div>'
      + '<div class="tc-sub">' + esc(b.sub || '') + '</div></div></div>'
      + '<div class="tl-list">' + (b.items || []).map(function (it) {
        return '<div class="tl-item"><div class="tl-date">' + esc(it.date) + '</div><div class="tl-body">'
          + '<div class="tl-title">' + esc(it.title) + '</div><div class="tl-meta"><span class="pill ' + (cmap[it.impact] || '') + '">' + (imap[it.impact] || '中性') + '</span> '
          + esc(it.ticker) + ' · 置信度 ' + esc(it.confidence) + '% · ' + esc(it.source) + '</div></div></div>';
      }).join('') + '</div>' + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 证伪清单 ---------- */
  function falsifyHTML(b) {
    return '<div class="card falsify-card"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '证伪清单') + '</div>'
      + '<div class="tc-sub">' + esc(b.sub || '') + '</div></div></div>'
      + '<div class="fs-grid">' + (b.companies || []).map(function (c) {
        return '<div class="fs-co"><div class="fs-h"><b>' + esc(c.name) + '</b><span>' + esc(c.ticker) + '</span></div>'
          + '<div class="fs-cols"><div class="fs-thesis"><h5>多头论点</h5><ul>' + (c.thesis || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>'
          + '<div class="fs-falsify"><h5>证伪条件</h5><ul>' + (c.falsify || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div></div>'
          + '<div class="fs-data">数据依据：' + esc(c.data || '') + '</div></div>';
      }).join('') + '</div>' + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 视图渲染 ---------- */
  function renderView(tab) {
    myCharts.forEach(function (c) { try { c.dispose(); } catch (_) {} }); myCharts = [];
    chartRegs = []; pairRegs = []; stockRecRegs = [];
    var blocks = (tab.blocks || []).map(function (b) {
      switch (b.type) {
        case 'kpi': return kpiHTML(b.items);
        case 'fresh': return freshHTML(b);
        case 'viewpoint': return viewpointHTML(b);
        case 'table': return tableHTML(b);
        case 'chart': return chartHTML(b);
        case 'prose': return proseHTML(b);
        case 'radar': return radarHTML(b);
        case 'pair': return pairHTML(b);
        case 'timeline': return timelineHTML(b);
        case 'falsify': return falsifyHTML(b);
        case 'sourcebar': return sourcebarHTML(b);
        case 'gradebox': return gradeboxHTML(b);
        case 'cyclegauge': return cyclegaugeHTML(b);
        case 'flowchain': return flowchainHTML(b);
        case 'scorecard': return scorecardHTML(b);
        case 'ladder': return ladderHTML(b);
        case 'chainmap': return chainmapHTML(b);
        case 'trigger': return triggerHTML(b);
        case 'heattable': return tableHTML(b);
        case 'industryIntro': return industryIntroHTML(b);
        case 'shareTrend': return shareTrendHTML(b);
        case 'capweighted': return capweightedHTML(b);
        case 'yeartable': return yeartableHTML(b);
        case 'multiCompare': return multiCompareHTML(b);
        case 'sectorView': return sectorViewHTML(b);
        case 'policyMatrix': return policyMatrixHTML(b);
        case 'sectorConclusion': return sectorConclusionHTML(b);
        case 'stockRecs': return stockRecsHTML(b);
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
    bindPairs();
    bindStockRecs();
    document.querySelectorAll('[data-goto]').forEach(function (el) {
      el.addEventListener('click', function () { go(el.dataset.goto); });
    });
    document.querySelectorAll('.yt-pane').forEach(function (pane) {
      var card = pane.closest('.tablecard'); if (card && !card.dataset.ybound) { bindYeartable(card); card.dataset.ybound = '1'; }
    });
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
  function go(id, skipHash) {
    if (id === 'others') id = 'cloud'; // 兼容旧链接 #others（原「云与硬件」页）
    var tab = D.tabs.find(function (t) { return t.id === id; }) || D.tabs[0];
    document.querySelectorAll('#nav a').forEach(function (a) { a.classList.toggle('on', a.dataset.tab === tab.id); });
    if (!skipHash && history.replaceState) { try { history.replaceState(null, '', '#' + encodeURIComponent(tab.id)); } catch (_) {} }
    renderView(tab);
  }
  function renderNavEvents() {
    document.querySelectorAll('#nav a').forEach(function (a) {
      a.addEventListener('click', function (e) { e.preventDefault(); go(a.dataset.tab); });
    });
    var btn = $('#refreshBtn');
    if (btn) btn.addEventListener('click', function () { location.search = 'fresh=1'; });
    window.addEventListener('hashchange', function () {
      var h = decodeURIComponent((location.hash || '').replace(/^#/, ''));
      if (h) go(h, true);
    });
  }

  /* ---------- 启动 ---------- */
  renderNav();
  renderNavEvents();
  var initHash = decodeURIComponent((location.hash || '').replace(/^#/, ''));
  go(initHash || D.tabs[0].id, true);
  window.addEventListener('resize', function () { if (window.EC) window.EC.resizeAll(); });
})();
