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
    return '<div class="card tablecard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '数据表') + '</div>' + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + (b.csv !== false ? '<button class="csvbtn btn-mini" type="button">导出 CSV</button>' : '') + '</div>'
      + '<div class="t-scroll"><table class="dtable">' + theadHTML(cols, sortable) + tbodyHTML(cols, rows, b) + '</table></div>'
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

  /* ---------- 十年供需平衡表 + 季度均价折线 + 周期位置 ---------- */
  function sdbalanceHTML(b) {
    var decS = b.decS != null ? b.decS : 0, decP = b.decP != null ? b.decP : 0;
    var fmtS = function (v) { return Number(v).toLocaleString('en-US', { minimumFractionDigits: decS, maximumFractionDigits: decS }); };
    var fmtP = function (v) { return Number(v).toLocaleString('en-US', { minimumFractionDigits: decP, maximumFractionDigits: decP }); };
    var signCls = function (v) { return v > 0 ? 'sd-sur' : (v < 0 ? 'sd-def' : ''); };
    var signStr = function (v, f) { return (v > 0 ? '+' : '') + f(v); };

    // 三段叙述：当前供需格局 / 错配原因 / 周期位置
    var narr = '<div class="sd-narr3">'
      + '<div class="sd-nc"><div class="sd-nh"><i style="background:#2b5f8a"></i>当前供需格局</div><div class="sd-nb">' + (b.landscape || '') + '</div></div>'
      + '<div class="sd-nc"><div class="sd-nh"><i style="background:#c8322b"></i>错配的原因</div><div class="sd-nb">' + (b.mismatch || '') + '</div></div>'
      + '<div class="sd-nc"><div class="sd-nh"><i style="background:#a9812f"></i>当前在周期中的位置</div><div class="sd-nb">' + (b.cyclePos || '') + '</div></div>'
      + '</div>';

    // 周期位置轨道（5 档）
    var stages = b.cycleStages || [], cur = b.cycle || 0;
    var nodes = stages.map(function (s, i) {
      var cls = i < cur ? 'past' : (i === cur ? 'on' : '');
      return '<div class="sdc-node ' + cls + '"><i>' + (i < cur ? '✓' : (i + 1)) + '</i><span>' + esc(s) + '</span></div>';
    }).join('');
    var cycleBar = '<div class="sd-cycle"><div class="sd-cycle-hd">供需周期定位 <b>' + esc(b.cycleLabel || '') + '</b>'
      + '<span class="sd-cycle-pos">当前：' + esc(stages[cur] || '') + '</span></div>'
      + '<div class="sdc-track">' + nodes + '</div></div>';

    // 季度均价折线（含供需差柱，阴影区=预测）
    var cid = 'ec-' + b.chart.id;
    chartRegs.push({ id: b.chart.id, cfg: b.chart, el: cid });
    var chart = '<div class="sd-linewrap"><div class="sd-lt">季度均价折线 · 供需差（2016Q1–2028Q4，阴影区为 2026E–2028E 预测）</div>'
      + '<div class="ec" id="' + cid + '" style="height:300px"></div></div>';

    // 季均价相对位置（用于表内微型条形）
    var pxs = (b.quarters || []).map(function (r) { return r.px; });
    var pmin = Math.min.apply(null, pxs), pmax = Math.max.apply(null, pxs), prng = (pmax - pmin) || 1;

    // 季度明细表
    var qrows = (b.quarters || []).map(function (r) {
      var wpct = ((r.px - pmin) / prng * 100).toFixed(0);
      var e = r.e ? ' sd-e' : '';
      return '<tr class="' + e.trim() + '"><td class="tl">' + esc(r.label) + (r.e ? '<span class="sd-etag">E</span>' : '') + '</td>'
        + '<td class="tr">' + fmtS(r.s) + '</td>'
        + '<td class="tr">' + fmtS(r.d) + '</td>'
        + '<td class="tr ' + signCls(r.bal) + '">' + signStr(r.bal, fmtS) + '</td>'
        + '<td class="tr ' + signCls(r.rate) + '">' + signStr(r.rate, function (x) { return x.toFixed(1); }) + '%</td>'
        + '<td class="tr sd-pxc"><span class="sd-pxbar" style="width:' + wpct + '%"></span><b>' + fmtP(r.px) + '</b></td></tr>';
    }).join('');

    // 年度汇总表
    var arows = (b.annual || []).map(function (r) {
      return '<tr class="' + (r.e ? 'sd-e' : '') + '"><td class="tl">' + r.y + (r.e ? '<span class="sd-etag">E</span>' : '') + '</td>'
        + '<td class="tr">' + fmtS(r.s) + '</td>'
        + '<td class="tr">' + fmtS(r.d) + '</td>'
        + '<td class="tr ' + signCls(r.bal) + '">' + signStr(r.bal, fmtS) + '</td>'
        + '<td class="tr ' + signCls(r.rate) + '">' + signStr(r.rate, function (x) { return x.toFixed(1); }) + '%</td>'
        + '<td class="tr"><b>' + fmtP(r.px) + '</b></td></tr>';
    }).join('');

    var thead = '<thead><tr><th class="tl">季度</th><th class="tr">供给(' + esc(b.unitS) + ')</th>'
      + '<th class="tr">需求(' + esc(b.unitS) + ')</th><th class="tr">供需差(' + esc(b.unitS) + ')</th>'
      + '<th class="tr">平衡率</th><th class="tr">季均价(' + esc(b.unitP) + ')</th></tr></thead>';
    var athead = '<thead><tr><th class="tl">年度</th><th class="tr">供给(' + esc(b.unitS) + ')</th>'
      + '<th class="tr">需求(' + esc(b.unitS) + ')</th><th class="tr">供需差(' + esc(b.unitS) + ')</th>'
      + '<th class="tr">平衡率</th><th class="tr">年均均价(' + esc(b.unitP) + ')</th></tr></thead>';

    var tables = '<div class="sd-tables"><button class="sd-tables-toggle" type="button" aria-expanded="false">'
      + '<span class="sdtt-ico">▸</span><span class="sdtt-tx">展开季度明细 / 年度汇总表</span>'
      + '<span class="sdtt-meta">52 季 · 13 年</span></button>'
      + '<div class="sd-tables-body">'
      + '<div class="sd-tabs"><button class="yt-tab on" type="button" data-k="q">季度明细 · 52 季</button>'
      + '<button class="yt-tab" type="button" data-k="a">年度汇总 · 13 年</button></div>'
      + '<div class="sd-pane on" data-k="q"><div class="sd-tscroll"><table class="dtable">' + thead + '<tbody>' + qrows + '</tbody></table></div></div>'
      + '<div class="sd-pane" data-k="a"><div class="sd-tscroll"><table class="dtable">' + athead + '<tbody>' + arows + '</tbody></table></div></div>'
      + '</div></div>';

    return '<div class="card sdbalance"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      + narr + cycleBar + chart + tables
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  function bindSDBalance() {
    document.querySelectorAll('.sdbalance').forEach(function (card) {
      // 季/年明细表：默认收起，点击展开/收起
      var tgl = card.querySelector('.sd-tables-toggle'), tbody = card.querySelector('.sd-tables-body');
      if (tgl && tbody) {
        tgl.addEventListener('click', function () {
          var open = tbody.classList.toggle('open');
          card.querySelector('.sd-tables').classList.toggle('open', open);
          tgl.setAttribute('aria-expanded', open ? 'true' : 'false');
          var tx = tgl.querySelector('.sdtt-tx');
          if (tx) tx.textContent = open ? '收起季度明细 / 年度汇总表' : '展开季度明细 / 年度汇总表';
          if (open && window.EC) window.EC.resizeAll && window.EC.resizeAll();
        });
      }
      var tabs = card.querySelectorAll('.sd-tabs .yt-tab'), panes = card.querySelectorAll('.sd-pane');
      Array.prototype.forEach.call(tabs, function (t) {
        t.onclick = function () {
          var k = t.getAttribute('data-k');
          Array.prototype.forEach.call(tabs, function (x) { x.classList.toggle('on', x === t); });
          Array.prototype.forEach.call(panes, function (p) { p.classList.toggle('on', p.getAttribute('data-k') === k); });
          if (window.EC) window.EC.resizeAll && window.EC.resizeAll();
        };
      });
    });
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

  /* ---------- 库存：三大交易所 + 中美社会库存 月度图 ---------- */
  function inventoryHTML(b) {
    var id = 'ec-' + b.id;
    var groups = b.groups || {};
    var gkeys = [['exchange', '交易所库存'], ['social', '社会库存'], ['all', '全部叠加']];
    var tabs = gkeys.filter(function (g) { return (groups[g[0]] || []).length; }).map(function (g, i) {
      return '<button class="yt-tab' + (i === 0 ? ' on' : '') + '" type="button" data-g="' + g[0] + '">' + g[1] + '</button>';
    }).join('');
    var snap = (b.snapshot || []).map(function (s) {
      return '<div class="inv-snap"><span class="inv-s-dot" style="background:' + (s.color || '#2b5f8a') + '"></span>'
        + '<div class="inv-s-body"><div class="inv-s-k">' + esc(s.k) + '</div>'
        + '<div class="inv-s-v">' + esc(s.v) + '<span class="inv-s-u">' + esc(s.u || '') + '</span></div>'
        + (s.note ? '<div class="inv-s-n">' + esc(s.note) + '</div>' : '') + '</div></div>';
    }).join('');
    var h = '<div class="card inventorycard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '库存') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      + '<div class="inv-snaprow">' + snap + '</div>'
      + '<div class="yt-tabs inv-tabs">' + tabs + '</div>'
      + '<div class="ec" id="' + id + '" style="height:320px"></div>'
      + '<div class="inv-narr">'
      + '<div class="inv-nc"><div class="inv-nh"><i style="background:#2b5f8a"></i>当下库存状况</div><div class="inv-nb">' + (b.current || '') + '</div></div>'
      + '<div class="inv-nc"><div class="inv-nh"><i style="background:#c8322b"></i>未来趋势判断</div><div class="inv-nb">' + (b.trend || '') + '</div></div>'
      + '</div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    chartRegs.push({ id: b.id, cfg: b, el: id, inventory: true });
    return h;
  }

  function invOption(b, groupKey) {
    var keys = (b.groups || {})[groupKey] || [];
    var dec = b.dec != null ? b.dec : 0;
    var unit = b.unit || '';
    var series = keys.map(function (k) {
      var s = b.series[k];
      return { name: s.name, type: 'line', data: s.data, smooth: true, symbol: 'none',
        lineStyle: { width: 2, color: s.color }, itemStyle: { color: s.color },
        areaStyle: keys.length <= 2 ? { opacity: 0.06, color: s.color } : undefined };
    });
    // 若某条线全为 0（该品种无此库存），从图例剔除但保留数据
    series = series.filter(function (s) { return s.data.some(function (v) { return v; }); });
    return {
      animationDuration: 500,
      grid: { left: 8, right: 14, top: 30, bottom: 24, containLabel: true },
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: '#c4ccd6', type: 'dashed' } },
        backgroundColor: 'rgba(255,255,255,.98)', borderColor: '#e3e6ea', borderWidth: 1,
        padding: [10, 12], textStyle: { color: '#101418', fontSize: 11.5 },
        extraCssText: 'box-shadow:0 8px 24px rgba(16,20,24,.10);border-radius:10px;',
        formatter: function (ps) {
          if (!ps || !ps.length) return '';
          var out = '<b>' + ps[0].axisValue + '</b>';
          ps.forEach(function (p) {
            if (p.value == null) return;
            out += '<br/>' + p.marker + p.seriesName + '：' + Number(p.value).toLocaleString('en-US', { maximumFractionDigits: dec }) + ' ' + unit;
          });
          return out;
        }
      },
      legend: { top: 0, right: 0, itemWidth: 14, itemHeight: 2, itemGap: 12, textStyle: { color: '#6b7580', fontSize: 10.5 }, data: series.map(function (s) { return s.name; }) },
      xAxis: { type: 'category', boundaryGap: false, data: b.months, axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: '#6b7580', fontSize: 9.5, interval: Math.max(0, Math.floor(b.months.length / 8)),
          formatter: function (v) { return v.slice(2).replace('-', '/'); } } },
      yAxis: { type: 'value', scale: true, splitLine: { lineStyle: { color: '#f0f2f5' } },
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: '#6b7580', fontSize: 9.5, formatter: function (v) { return v >= 10000 ? (v / 10000) + '万' : v; } } },
      series: series
    };
  }

  function bindInventory(card, reg, chart) {
    var tabs = card.querySelectorAll('.inv-tabs .yt-tab');
    var cur = tabs.length ? tabs[0].getAttribute('data-g') : 'exchange';
    Array.prototype.forEach.call(tabs, function (t) {
      t.onclick = function () {
        Array.prototype.forEach.call(tabs, function (x) { x.classList.toggle('on', x === t); });
        cur = t.getAttribute('data-g');
        chart.setOption(invOption(reg.cfg, cur), true);
      };
    });
    reg.curGroup = cur;
  }

  /* ---------- 个股透视：二级标签(金属→公司) 一页纸 ---------- */
  function stockExplorerHTML(b) {
    var groups = b.groups || [];
    // 一级：金属标签
    var metalTabs = groups.map(function (g, i) {
      return '<button class="se-mtab' + (i === 0 ? ' on' : '') + '" type="button" data-m="' + esc(g.metal) + '">'
        + esc(g.label) + '<span class="se-mtab-n">' + g.stocks.length + '</span></button>';
    }).join('');
    var h = '<div class="card se-card"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '个股透视') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="se-mtabs">' + metalTabs + '</div>'
      + '<div class="se-ctabs-wrap"><div class="se-ctabs"></div></div>'
      + '<div class="se-body"></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }

  function sePctBadge(p) {
    if (p == null) return '<span class="se-pctb se-pctb-na">—</span>';
    var hi = p >= 70, lo = p <= 30;
    var c = hi ? 'se-pctb-hi' : (lo ? 'se-pctb-lo' : 'se-pctb-mid');
    return '<span class="se-pctb ' + c + '">' + fx(p, 0) + '%</span>';
  }

  function sePanelHTML(s) {
    var h = '';
    // 身份条
    var chgCls = (s.chg_2y || 0) > 0 ? 'up' : ((s.chg_2y || 0) < 0 ? 'down' : '');
    h += '<div class="se-hero"><div class="se-name">' + esc(s.name) + '<span class="se-code">' + esc(s.code) + '</span></div>'
      + '<div class="se-tags"><span class="pill t-blue">' + esc(s.sub) + '</span><span class="pill">' + esc(s.market) + '</span>'
      + (s.role ? '<span class="pill t-gold">' + esc(s.role) + '</span>' : '')
      + (s.price != null ? '<span class="pill">价 ' + esc(s.price) + '</span>' : '')
      + (s.cushion_pct != null ? '<span class="pill">成本垫 ' + fx(s.cushion_pct, 0) + '%</span>' : '')
      + (s.elast10 != null ? '<span class="pill t-up">涨+10%净利 ' + (s.elast10 > 0 ? '+' : '') + fx(s.elast10, 1) + '%</span>' : '') + '</div>'
      + '<div class="se-quick">';
    [['总市值', s.mcap != null ? fx(s.mcap, 0) + '亿' + (s.ccy || '元') : '—'],
     ['PE(NTM)', s.pe_ntm != null ? fx(s.pe_ntm, 1) + '×' + (s.pe_ntm_flag === 'TTM' ? '<sup class="se-ttm">T</sup>' : '') : '—'],
     ['PE历史分位', sePctBadge(s.pe_pct)],
     ['PB', s.pb != null ? fx(s.pb, 2) + '×' : '—'],
     ['PB历史分位', sePctBadge(s.pb_pct)],
     ['2年涨跌', s.chg_2y != null ? (s.chg_2y > 0 ? '+' : '') + fx(s.chg_2y, 1) + '%' : '—', chgCls]
    ].forEach(function (kv) {
      h += '<div class="se-q"><span>' + kv[0] + '</span><b' + (kv[2] ? ' class="' + kv[2] + '"' : '') + '>' + kv[1] + '</b></div>';
    });
    h += '</div>';
    if (s.pe_ntm_flag === 'TTM') {
      h += '<div class="se-ttm-note"><sup class="se-ttm">T</sup> 该标的暂无分析师一致预期覆盖，PE 以 TTM 口径替代（非 NTM 预测）。</div>';
    }
    if (!s.px_series || !s.px_series.length) {
      h += '<div class="se-ttm-note">该标的为美股 OTC 报价，缺少连续历史行情，故 PE/PB 历史分位与区间涨跌不可用；估值与财务指标仍为最新值。</div>';
    }
    h += '</div>';

    // 股价 + 成交额图
    if (s.px_series && s.px_series.length) {
      h += '<div class="se-px"><div class="se-px-h"><div class="se-bt">近两年股价 + 成交额 <span class="se-note-inline">'
        + esc(s.px_date_start || '') + ' 至 ' + esc(s.px_date_end || '') + ' · 前复权</span></div>'
        + '<div class="se-px-chg ' + chgCls + '">' + (s.chg_2y != null ? (s.chg_2y > 0 ? '+' : '') + fx(s.chg_2y, 1) + '%' : '—') + '</div></div>'
        + '<div class="se-px-ec" id="sepx-' + esc(s.code) + '"></div>'
        + '<div class="se-src">股价：腾讯/新浪前复权 · 柱状为成交额（亿元，由成交量×价格估算）</div></div>';
    } else {
      h += '<div class="se-px"><div class="se-empty">该标的暂无足够历史行情（美股历史数据源受限）。</div></div>';
    }

    // 投资核心逻辑
    if (s.thesis) {
      h += '<div class="se-thesis"><div class="se-thesis-lbl">投资核心逻辑 <span class="se-judgement">研判</span></div><p>' + esc(s.thesis) + '</p></div>';
    }

    // 两列网格
    h += '<div class="se-grid">';
    // ① 核心KPI
    h += '<div class="se-box"><div class="se-bt">① 核心KPI（资源 / 产量 / 成本）</div><div class="se-kpi-grid">';
    (s.kpis || []).forEach(function (k) {
      h += '<div class="se-kpi"><span>' + esc(k.k) + '</span><b>' + esc(k.v) + '</b></div>';
    });
    h += '</div></div>';
    // ② 运营指标：TC/RC / 利用率 / CapEx
    h += '<div class="se-box"><div class="se-bt">② 运营指标 · 加工费 · 利用率 · CapEx</div>';
    var ops = s.ops || {};
    if (ops.tc && ops.tc.label) {
      h += '<div class="se-ops-row"><span>矿端加工费(' + esc(ops.tc.label) + ')</span><b>' + esc(ops.tc.latest) + ' <em>' + esc(ops.tc.unit) + '</em></b></div>';
    }
    if (ops.util) {
      h += '<div class="se-ops-row"><span>产能利用率</span><b>' + esc(ops.util.latest) + '% <em>' + esc(ops.util.trend) + '</em></b></div>';
    }
    if (ops.capex && ops.capex.length) {
      var mx = Math.max.apply(null, ops.capex.map(function (x) { return x.v; })) || 1;
      h += '<div class="se-capex"><div class="se-capex-h">2025–2028 CapEx（亿元）</div><div class="se-capex-bars">';
      ops.capex.forEach(function (x, i) {
        h += '<div class="se-cx' + (i ? ' e' : '') + '"><div class="se-cx-col" style="height:' + Math.max(8, x.v / mx * 100) + '%"></div>'
          + '<span class="se-cx-v">' + fx(x.v, 0) + '</span><span class="se-cx-y">' + esc(x.y) + '</span></div>';
      });
      h += '</div></div>';
    }
    h += '</div>';
    // ③ 多空论点（支持多条论点：bulls[]/bears[]，兼容旧 bull/bear 字符串）
    function ptsHTML(arr, fallback) {
      var list = (arr && arr.length) ? arr : (fallback ? [fallback] : []);
      if (!list.length) return '<p>—</p>';
      return '<ol class="se-pts">' + list.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ol>';
    }
    h += '<div class="se-box se-bb"><div class="se-bt">③ 多空论点 <span class="se-judgement">研判观点</span>'
      + '<span class="se-note-inline">' + (s.bulls || []).length + ' 多 / ' + (s.bears || []).length + ' 空</span></div>'
      + '<div class="se-bull"><span class="se-lbl up">多头逻辑</span>' + ptsHTML(s.bulls, s.bull) + '</div>'
      + '<div class="se-bear"><span class="se-lbl down">空头/风险</span>' + ptsHTML(s.bears, s.bear) + '</div>'
      + '</div>';
    // ④ 其他关键信息（矿山/经济性）
    h += '<div class="se-box"><div class="se-bt">④ 其他关键信息 <span class="se-note-inline">' + (s.n_mines || 0) + ' 座核心矿山</span></div>';
    if (s.mines && s.mines.length) {
      h += '<table class="se-mini"><thead><tr><th>矿山</th><th>资源/储量</th><th>年产量</th><th>持股</th></tr></thead><tbody>';
      s.mines.slice(0, 6).forEach(function (m) {
        // m: [矿山, 地理位置, 类型, 资源/储量, 品位, 目标年产量, 持股比例, 备注]
        h += '<tr><td>' + esc(m[0]) + '</td><td>' + esc(m[3] || '—') + '</td><td>' + esc(m[5] || '—') + '</td><td>' + esc(m[6] || '—') + '</td></tr>';
      });
      h += '</tbody></table>';
    } else {
      h += '<div class="se-empty">暂无矿山级明细（金融/权益金类标的或数据受限）。</div>';
    }
    h += '</div>';
    h += '</div>';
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
    var to = (s.turnover_series || []).map(function (x) { return x[1]; });
    var up = (s.chg_2y || 0) >= 0;
    var lineC = up ? '#c8322b' : '#1f8a5f';
    // 成交额右轴上限取 P97，避免个别异常放量日把正常柱压成一条线
    var toValid = to.filter(function (v) { return v != null && v > 0; }).slice().sort(function (a, b) { return a - b; });
    var toCap = toValid.length ? Math.ceil(toValid[Math.floor(toValid.length * 0.97)] * 1.25 * 10) / 10 : null;
    var option = {
      animationDuration: 500,
      grid: { left: 8, right: 8, top: 26, bottom: 20, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'cross' }, textStyle: { fontSize: 11 },
        formatter: function (ps) {
          if (!ps || !ps.length) return '';
          var out = '<b>' + ps[0].axisValue + '</b>';
          ps.forEach(function (p) {
            if (p.seriesName === '股价(前复权)') out += '<br/>股价：' + fx(p.value, 2);
            else if (p.value != null) out += '<br/>成交额：' + fx(p.value, 2) + ' 亿元';
          });
          return out;
        } },
      legend: { top: 0, right: 0, itemWidth: 14, itemHeight: 8, textStyle: { color: '#6b7580', fontSize: 10 }, data: ['股价(前复权)', '成交额'] },
      xAxis: { type: 'category', data: dates, boundaryGap: true, axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: '#8b95a0', fontSize: 9, interval: Math.max(0, Math.floor(dates.length / 6)) } },
      yAxis: [
        { type: 'value', scale: true, position: 'left', splitLine: { lineStyle: { color: '#f0f2f5' } },
          axisLabel: { color: '#8b95a0', fontSize: 9, formatter: function (v) { return fx(v, v >= 100 ? 0 : 1); } }, axisLine: { show: false }, axisTick: { show: false } },
        { type: 'value', position: 'right', splitLine: { show: false }, max: toCap || null,
          axisLabel: { color: '#aab2bb', fontSize: 9, formatter: function (v) { return fx(v, 1) + '亿'; } }, axisLine: { show: false }, axisTick: { show: false } }
      ],
      series: [
        { name: '成交额', type: 'bar', yAxisIndex: 1, data: to, barMaxWidth: 6, itemStyle: { color: 'rgba(120,150,180,.30)' } },
        { name: '股价(前复权)', type: 'line', yAxisIndex: 0, data: px, smooth: true, symbol: 'none',
          lineStyle: { width: 2, color: lineC }, areaStyle: { color: up ? 'rgba(200,50,43,.08)' : 'rgba(31,138,95,.08)' } }
      ]
    };
    try { var c = echarts.init(el, null, { renderer: 'canvas' }); c.setOption(option); seCharts.push(c); } catch (_) {}
  }

  function bindStockExplorer() {
    document.querySelectorAll('.se-card').forEach(function (card) {
      var mtabs = card.querySelectorAll('.se-mtab');
      var ctabs = card.querySelector('.se-ctabs');
      var body = card.querySelector('.se-body');
      var groups = (window.SECTOR_DATA.tabs.filter(function (t) { return t.id === 'stockview'; })[0] || { blocks: [] }).blocks[0].groups;
      var curMetal = groups[0] ? groups[0].metal : null;
      var curCo = null;

      function curGroup() { return groups.filter(function (g) { return g.metal === curMetal; })[0]; }

      function renderCTabs() {
        var g = curGroup(); if (!g) return;
        ctabs.innerHTML = g.stocks.map(function (s, i) {
          return '<button class="se-ctab' + (s.name === curCo ? ' on' : '') + '" type="button" data-co="' + esc(s.name) + '">'
            + esc(s.name) + '</button>';
        }).join('');
        Array.prototype.forEach.call(ctabs.querySelectorAll('.se-ctab'), function (t) {
          t.onclick = function () {
            curCo = t.getAttribute('data-co');
            Array.prototype.forEach.call(ctabs.querySelectorAll('.se-ctab'), function (x) { x.classList.toggle('on', x === t); });
            renderPanel();
          };
        });
      }

      function renderPanel() {
        var g = curGroup(); if (!g) return;
        var s = g.stocks.filter(function (x) { return x.name === curCo; })[0] || g.stocks[0];
        curCo = s.name;
        body.innerHTML = sePanelHTML(s);
        initSeChart(body, s);
        if (window.EC) window.EC.resizeAll && window.EC.resizeAll();
      }

      Array.prototype.forEach.call(mtabs, function (t) {
        t.onclick = function () {
          curMetal = t.getAttribute('data-m');
          Array.prototype.forEach.call(mtabs, function (x) { x.classList.toggle('on', x === t); });
          var g = curGroup();
          curCo = g && g.stocks.length ? g.stocks[0].name : null;
          renderCTabs(); renderPanel();
        };
      });

      // 初始
      var g0 = curGroup();
      curCo = g0 && g0.stocks.length ? g0.stocks[0].name : null;
      renderCTabs(); renderPanel();
    });
  }

  /* ---------- 图表 ---------- */
  var chartRegs = [];
  var myCharts = [];
  function chartHTML(b) {
    var id = 'ec-' + b.id;
    var maSw = b.maGroups ? '<div class="ma-switch"><label><input type="checkbox" class="ma-grp" data-grp="metal" checked> 金属均线 MA20/60</label>'
      + '<label><input type="checkbox" class="ma-grp" data-grp="stock" checked> 股价均线 MA20/60</label>'
      + '<span class="ma-switch-hint">也可点击图例单独开关</span></div>' : '';
    var h = '<div class="card chartcard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>' + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<button class="csvbtn btn-mini" type="button">导出 CSV</button></div>'
      + maSw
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
      if (s.grp) o._grp = s.grp;               // 均线分组标记（metal/stock）
      if (s.yAxisIndex != null) o.yAxisIndex = s.yAxisIndex;
      if (s.area) { o.areaStyle = { opacity: s.area }; }
      if (s.markArea) o.markArea = s.markArea;
      if (s.markLine) o.markLine = s.markLine;
      if (s.barWidth) o.barWidth = s.barWidth;
      if (s.stack) o.stack = s.stack;
      if (s.type === 'bar' && s.colorBySign) {
        o.itemStyle = { color: function (p) { return p.value >= 0 ? '#c8322b' : '#1f8a5f'; } };
      }
      return o;
    });
    var yAxes = cfg.yAxes || [{ type: 'value', name: cfg.yName || '', axisLabel: { formatter: cfg.yFmt || null } }];
    // 右轴单位已写在对应系列名里（如「同比增速%」「预测PE×」），再画轴名会与图例在右上角重叠，故右轴不显示轴名
    yAxes = yAxes.map(function (y, i) { return Object.assign({ type: 'value', splitLine: { lineStyle: { color: '#f0f2f5' } }, axisLabel: { color: '#6b7580', fontSize: 10, formatter: y.formatter || cfg.yFmt || null }, axisLine: { show: false }, axisTick: { show: false }, name: i > 0 ? '' : (y.name || ''), nameTextStyle: { color: '#9aa3ad', fontSize: 10, padding: [0, 0, 4, 0] } }, y, i > 0 ? { name: '' } : {}); });
    var legendRight = 0;
    return {
      animationDuration: 600,
      grid: { left: cfg.gridLeft || 52, right: cfg.gridRight || 52, top: cfg.gridTop || 34, bottom: 44 },
      tooltip: C.tipAxis(cfg.tipFmt),
      legend: { top: 0, right: legendRight, itemWidth: 14, itemHeight: 2, itemGap: 10, textStyle: { color: '#6b7580', fontSize: 10.5 }, data: (cfg.series || []).map(function (s) { return s.name; }) },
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
        var cfg0 = r.inventory ? invOption(r.cfg, 'exchange') : (r.dual ? (r.cfg.views || {})[r.first] : (r.multi ? (r.cfg.charts || {})[r.first] : r.cfg));
        c.setOption(r.inventory ? cfg0 : makeOption(cfg0));
        myCharts.push(c);
        var card = el.closest('.card');
        if (r.inventory) {
          bindInventory(card, r, c);
          if (card) { var btnI = card.querySelector('.csvbtn'); if (btnI) btnI.onclick = function (e) { e.stopPropagation(); var keys = (r.cfg.groups || {}).all || []; var rows = [['月份'].concat(keys.map(function (k) { return r.cfg.series[k].name; }))]; r.cfg.months.forEach(function (m, i) { rows.push([m].concat(keys.map(function (k) { return r.cfg.series[k].data[i]; }))); }); C.downloadCSV((r.cfg.id || 'inventory') + '.csv', rows); }; }
        } else if (r.dual) {
          bindDualTab(card, r, c);
          if (card) { var btnD = card.querySelector('.csvbtn'); if (btnD) btnD.onclick = function (e) { e.stopPropagation(); var v = r.cur || {}; C.downloadCSV((r.cfg.csvName || r.id) + '.csv', v.csv || [['series', 'value']]); }; }
        } else if (r.multi) {
          bindMultiChart(card, r, c);
        } else if (card) {
          var btn = card.querySelector('.csvbtn'); if (btn) btn.onclick = function (e) { e.stopPropagation(); C.downloadCSV((r.cfg.csvName || r.id) + '.csv', r.cfg.csv || [['series', 'value']]); };
          // 均线分组开关：金属均线 / 股价均线 分别显示切换
          if (r.cfg.maGroups) {
            var grpNames = { metal: [], stock: [] };
            (r.cfg.series || []).forEach(function (s) { if (s.grp && s.name) grpNames[s.grp].push(s.name); });
            Array.prototype.forEach.call(card.querySelectorAll('.ma-grp'), function (cb) {
              cb.onchange = function () {
                var g = cb.getAttribute('data-grp');
                (grpNames[g] || []).forEach(function (nm) {
                  c.dispatchAction({ type: cb.checked ? 'legendSelect' : 'legendUnSelect', name: nm });
                });
              };
            });
          }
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
      + '<div class="th-sub">六大品种 · 分板块观点</div><div class="th-pillars">' + cards + '</div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 相关系数矩阵（C 类代理，蓝色深浅=相关强度） ---------- */
  /* 风险/情景热力矩阵：mode=score(-2~2 受益红/承压绿) 或 risk(1~5 低绿/中黄/高红) */
  function riskheatHTML(b) {
    var rows = b.rowLabels || [], cols = b.colLabels || [], M = b.matrix || [];
    var mode = b.mode || 'risk';
    function cellStyle(v) {
      if (mode === 'score') {
        if (v > 0) { var a = Math.min(1, v / 2); return 'background:rgba(200,50,43,' + (0.12 + a*0.6) + ');color:' + (a>0.5?'#fff':'#8c2b25'); }
        if (v < 0) { var b2 = Math.min(1, -v / 2); return 'background:rgba(31,138,95,' + (0.12 + b2*0.6) + ');color:' + (b2>0.5?'#fff':'#1c6b49'); }
        return 'background:#f2f4f7;color:#6b7580';
      }
      // risk 1-5：绿→黄→红
      var t = Math.max(0, Math.min(1, (v - 1) / 4));
      var r = Math.round(31 + t*(200-31)), g = Math.round(138 + t*(50-138)), bl = Math.round(95 + t*(43-95));
      return 'background:rgba(' + r + ',' + g + ',' + bl + ',' + (0.18 + t*0.55) + ');color:' + (t>0.55?'#fff':'#2b3a48');
    }
    var h = '<div class="card corrmatrix"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="cmx-scroll"><table class="cmx-table"><thead><tr><th></th>'
      + cols.map(function (l) { return '<th>' + esc(l) + '</th>'; }).join('') + '</tr></thead><tbody>';
    M.forEach(function (row, i) {
      h += '<tr><th>' + esc(rows[i] || '') + '</th>';
      row.forEach(function (v, j) {
        h += '<td style="' + cellStyle(v) + '" title="' + esc((rows[i]||'') + ' × ' + (cols[j]||'') + ' = ' + v) + '">' + v + '</td>';
      });
      h += '</tr>';
    });
    h += '</tbody></table></div>';
    h += '<div class="cmx-legend">' + (mode === 'score'
      ? '<span class="cmx-lg" style="background:rgba(31,138,95,.6)"></span>承压'
        + '<span class="cmx-lg" style="background:#eef0f3"></span>中性'
        + '<span class="cmx-lg" style="background:rgba(200,50,43,.6)"></span>受益'
      : '<span class="cmx-lg" style="background:rgba(31,138,95,.5)"></span>低风险'
        + '<span class="cmx-lg" style="background:rgba(200,170,60,.5)"></span>中'
        + '<span class="cmx-lg" style="background:rgba(200,50,43,.6)"></span>高风险') + '</div>';
    h += (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
    return h;
  }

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

  /* ---------- 六大金属数据驱动投资决策总表（总览置顶） ---------- */
  function decisionMatrixHTML(b) {
    var items = b.items || [];
    function bar(v, max) {
      var w = Math.max(4, Math.min(100, (v / (max || 20)) * 100));
      var c = v >= 15 ? '#c8322b' : (v >= 11 ? '#2b5f8a' : '#1f8a5f');
      return '<span class="dm-bar"><i style="width:' + w.toFixed(0) + '%;background:' + c + '"></i></span><span class="dm-num">' + fx(v, 1) + '</span>';
    }
    var rows = items.map(function (it) {
      var sp = it.spread60 != null
        ? '<span class="' + (it.spread60 < -5 ? 'up' : (it.spread60 > 12 ? 'down' : 'flat')) + '">' + (it.spread60 > 0 ? '+' : '') + fx(it.spread60, 1) + 'pct</span>'
        : '<span class="flat">无期货</span>';
      var picks = '<div class="dm-picks"><span><b>进攻</b> ' + esc(it.offensePick) + '</span>'
        + '<span><b>防御</b> ' + esc(it.defensePick) + '</span>'
        + (it.crossPick && it.crossPick !== '—' ? '<span><b>跨市</b> ' + esc(it.crossPick) + '</span>' : '') + '</div>';
      return '<tr class="dm-row">'
        + '<td class="tl"><button type="button" class="dm-metal-btn" data-go-tab="' + esc(it.mid) + '">' + esc(it.name) + ' ↗</button>'
        + '<div class="dm-sub">' + esc(it.cycleLabel || '') + '</div></td>'
        + '<td class="tr" data-v="' + it.total + '"><div class="dm-tot"><b>' + fx(it.total, 1) + '</b><small>/100</small></div>'
        + '<div class="dm-sub">基本面 ' + fx(it.fund_score, 0) + ' · 交易 ' + fx(it.mkt_score, 0) + '</div></td>'
        + '<td><span class="th-stance ' + esc(it.tone || '') + '">' + esc(it.rating) + '</span>'
        + '<div class="dm-sub">' + esc(it.quadrant || '') + '</div></td>'
        + '<td class="dm-dim">' + bar(it.sd_score, 20) + '</td>'
        + '<td class="dm-dim">' + bar(it.inv_score, 20) + '</td>'
        + '<td class="dm-dim">' + bar(it.cost_score, 20) + '</td>'
        + '<td class="dm-dim">' + bar(it.mom_score, 20) + '</td>'
        + '<td class="dm-dim">' + bar(it.val_score, 20) + '</td>'
        + '<td class="tr">' + fx(it.spotVsP90, 2) + '×<div class="dm-sub">垫' + fx(it.marginP50, 0) + '%</div></td>'
        + '<td class="tr">' + sp + '<div class="dm-sub">PE ' + (it.med_pe != null ? fx(it.med_pe, 1) + '×' : '—') + '</div></td>'
        + '<td class="tl">' + picks + '</td>'
        + '</tr>';
    }).join('');
    return '<div class="card dm-card"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<span class="th-badge p-buy">五维实时归因 · 满分 100</span></div>'
      + '<div class="t-scroll"><table class="dtable dm-table"><thead><tr>'
      + '<th class="tl">品种</th><th class="tr sortable" data-i="1">综合分</th><th>投资评级 / 象限</th>'
      + '<th>供需(20)</th><th>库存(20)</th><th>成本(20)</th><th>动量(20)</th><th>性价比(20)</th>'
      + '<th class="tr">现价/P90</th><th class="tr">60日剪刀差</th><th class="tl">风格首选映射</th>'
      + '</tr></thead><tbody>' + rows + '</tbody></table></div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 单品种投资结论置顶卡（Executive Verdict） ---------- */
  function metalVerdictHTML(b) {
    var d = b.data || {};
    var dims = (d.dims || []).map(function (x) {
      var w = Math.max(4, Math.min(100, (x.score / (x.max || 20)) * 100));
      var c = x.score >= 15 ? '#c8322b' : (x.score >= 11 ? '#2b5f8a' : '#1f8a5f');
      return '<div class="mv-dim"><div class="mv-dim-h"><span>' + esc(x.k) + '</span><b>' + fx(x.score, 1) + '<small>/' + (x.max || 20) + '</small></b></div>'
        + '<div class="mv-bar"><i style="width:' + w.toFixed(0) + '%;background:' + c + '"></i></div>'
        + '<div class="mv-fact">' + esc(x.fact || '') + '</div></div>';
    }).join('');
    // 成本曲线标尺（P25 / P50 / P90 / 现价）
    var hiRef = Math.max(d.spot || 1, d.incentive || 1, d.p90 || 1) * 1.08;
    var pctPos = function (v) { return Math.max(2, Math.min(98, (v / hiRef) * 100)).toFixed(1) + '%'; };
    var gauge = '<div class="mv-gauge">'
      + '<div class="mv-g-hd"><b>价格 vs 行业成本曲线安全垫</b>'
      + '<span>现价/P90 = <b>' + fx(d.spotVsP90, 2) + '×</b> · P50毛利垫 <b>' + fx(d.marginP50, 0) + '%</b> · ' + esc(d.costTag || '') + '</span></div>'
      + '<div class="mv-g-track">'
        + '<div class="mv-g-zone" style="left:' + pctPos(d.p25) + ';width:' + Math.max(4, ((d.p90 - d.p25) / hiRef * 100)).toFixed(1) + '%"></div>'
        + '<div class="mv-g-mk" style="left:' + pctPos(d.p25) + '"><i></i><span>P25 ' + esc(d.p25) + '</span></div>'
        + '<div class="mv-g-mk" style="left:' + pctPos(d.p50) + '"><i></i><span>P50 ' + esc(d.p50) + '</span></div>'
        + '<div class="mv-g-mk p90" style="left:' + pctPos(d.p90) + '"><i></i><span>P90 ' + esc(d.p90) + '</span></div>'
        + '<div class="mv-g-spot" style="left:' + pctPos(d.spot) + '"><b>现价 ' + esc(d.spot) + '</b></div>'
      + '</div></div>';
    // 股商剪刀差与估值摘要条
    var spreadTxt = d.spread60 != null
      ? ('商品60日 <b>' + pct(d.m_r60, 1) + '</b> vs 龙头股指60日 <b>' + pct(d.eq_r60, 1) + '</b> → 剪刀差 <b class="' + (d.spread60 < -5 ? 'up' : (d.spread60 > 12 ? 'down' : '')) + '">' + (d.spread60 > 0 ? '+' : '') + fx(d.spread60, 1) + 'pct</b>（' + esc(d.spreadLbl) + '）')
      : ('无标准期货；龙头股指60日 <b>' + pct(d.eq_r60, 1) + '</b> / 120日 <b>' + pct(d.eq_r120, 1) + '</b>');
    var strip = '<div class="mv-strip">'
      + '<div class="mv-st-it"><span>股商剪刀差体检</span><div>' + spreadTxt + '</div></div>'
      + '<div class="mv-st-it"><span>板块估值与成长</span><div>中位 NTM PE <b>' + (d.med_pe != null ? fx(d.med_pe, 1) + '×' : '—') + '</b> · 26–28 产量 CAGR <b>' + pct(d.med_cagr, 1) + '</b> · 涨+10%净利弹性 <b>+' + fx(d.med_elast, 1) + '%</b></div></div>'
      + '</div>';
    var playbook = '<div class="mv-play">'
      + '<div class="mv-pbox"><div class="mv-pt"><i style="background:#2b5f8a"></i>核心多空矛盾</div><p>' + esc(d.coreConflict || '') + '</p></div>'
      + '<div class="mv-pbox"><div class="mv-pt"><i style="background:#a9812f"></i>选股策略与标的映射</div><p>' + esc(d.stockPlaybook || '') + '</p>'
        + '<div class="mv-picks"><span><b>进攻弹性：</b>' + esc(d.offensePick) + '</span><span><b>低成本防御：</b>' + esc(d.defensePick) + '</span><span><b>港美映射：</b>' + esc(d.crossPick) + '</span></div></div>'
      + '<div class="mv-pbox"><div class="mv-pt"><i style="background:#c8322b"></i>向上催化触发器</div><p>' + esc(d.catalyst || '') + '</p></div>'
      + '<div class="mv-pbox"><div class="mv-pt"><i style="background:#1f8a5f"></i>向下证伪与风控红线</div><p>' + esc(d.falsify || '') + '</p></div>'
      + '</div>';
    return '<div class="card mv-card"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div>'
      + '<div class="mv-head-r">'
        + '<div class="mv-score"><b>' + fx(d.total, 1) + '</b><small>/100</small></div>'
        + '<span class="th-badge ' + esc(d.tone || '') + '">' + esc(d.rating || '') + ' · ' + esc(d.quadrant || '') + '</span>'
      + '</div></div>'
      + '<div class="mv-dims">' + dims + '</div>'
      + gauge + strip + playbook
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 对冲比率计算器（Beta 中性 · 有色板块专属） ---------- */
  function hedgecalcHTML(b) {
    return '<div class="card hedgecalc"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '对冲比率计算器') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="hc-grid">'
      + '<div class="hc-inputs">'
      + '<label>多头有色组合市值（亿元）<input type="number" id="hcLong" value="1.0" min="0.1" step="0.1"></label>'
      + '<label>多头组合 Beta（相对基准/有色指数）<input type="number" id="hcBetaL" value="1.35" min="0" max="4" step="0.01"></label>'
      + '<label>对冲工具 Beta（有色ETF / 沪铜沪金期货空头）<input type="number" id="hcBetaH" value="1.00" min="0" max="4" step="0.01"></label>'
      + '<label>目标净 Beta<input type="number" id="hcTarget" value="0.40" min="-2" max="4" step="0.01"></label>'
      + '</div>'
      + '<div class="hc-output">'
      + '<div class="hc-row"><span>所需空头名义市值</span><b id="hcShort">¥0.00亿</b></div>'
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
      $('#hcShort').textContent = '¥' + short.toFixed(2) + '亿';
      $('#hcRatio').textContent = ratio.toFixed(0) + '%';
      $('#hcNet').textContent = net.toFixed(2);
    }
    card.querySelectorAll('input').forEach(function (el) { el.addEventListener('input', calc); });
    calc();
  }

  /* ---------- 板块深度观点 (前瞻框架) ---------- */
  function outlookHTML(b) {
    var fwd = (b.fwd || []).map(function (f) {
      return '<tr><td class="tl"><b>' + esc(f.name) + '</b></td><td class="tl">' + esc(f.logic) + '</td>'
        + '<td>' + esc(f.lead) + '</td><td>' + esc(f.freq) + '</td><td class="tl">' + esc(f.src) + '</td></tr>';
    }).join('');
    var chain = (b.chain || []).map(function (c, i) {
      var arrow = i < (b.chain.length - 1) ? '<span class="ol-arrow">→</span>' : '';
      return '<div class="ol-node"><div class="ol-node-h"><span class="ol-from">' + esc(c.from) + '</span>' + arrow
        + '<span class="ol-to">' + esc(c.to) + '</span></div><div class="ol-desc">' + esc(c.desc) + '</div></div>';
    }).join('');
    var tf = (b.tf || []).map(function (t) {
      return '<div class="ol-tf"><div class="ol-tf-h"><span class="ol-tf-p">' + esc(t.period) + '</span>'
        + '<span class="th-stance ' + esc(t.tone || '') + '">' + esc(({ 'p-buy':'偏多','p-hold':'中性','p-sell':'偏空','p-watch':'观察' })[t.tone] || '') + '</span></div>'
        + '<div class="ol-tf-v">' + (t.view || '') + '</div>'
        + (t.trigger ? '<div class="ol-tf-t">触发/证伪：' + esc(t.trigger) + '</div>' : '') + '</div>';
    }).join('');
    return '<div class="card outlook"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '板块深度观点') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="ol-core">' + (b.core || '') + '</div>'
      + '<div class="ol-sec-t">① 前瞻指标体系 · 谁领先价格、如何传导</div>'
      + '<div class="t-scroll"><table class="dtable ol-fwd"><thead><tr><th class="tl">前瞻指标</th><th class="tl">传导逻辑</th><th>领先性</th><th>频率</th><th class="tl">来源</th></tr></thead><tbody>' + fwd + '</tbody></table></div>'
      + '<div class="ol-sec-t">② 传导路径 · 从驱动到价格到利润</div>'
      + '<div class="ol-chain">' + chain + '</div>'
      + '<div class="ol-sec-t">③ 多时间维度观点 · 短 / 中 / 长</div>'
      + '<div class="ol-tfs">' + tf + '</div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 原始HTML块 (公司展开卡片等) ---------- */
  function rawHTML(b) {
    return '<div class="card rawcard"><div class="tc-h"><div><div class="tc-title">' + esc(b.title || '') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + (b.html || '') + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  /* ---------- 盈利敏感性分析 (可交互) ---------- */
  function sensitivityHTML(b) {
    var years = ['2026','2027','2028'];
    var yrTabs = years.map(function (y, i) {
      return '<button type="button" class="sa-yr' + (i === 0 ? ' active' : '') + '" data-yr="' + y + '">' + y + '</button>';
    }).join('');
    var cos = b.companies || [];
    var coTabs = cos.map(function (c, i) {
      return '<button type="button" class="sa-co' + (i === 0 ? ' active' : '') + '" data-i="' + i + '">' + esc(c.name) + '</button>';
    }).join('');
    return '<div class="card sensitivity" data-id="' + esc(b.id || '') + '">'
      + '<div class="tc-h"><div><div class="tc-title">' + esc(b.title || '盈利敏感性分析') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="sa-top">'
        + '<div class="sa-ctrl"><span class="sa-ctrl-t">日历年</span><div class="sa-yrs">' + yrTabs + '</div></div>'
        + '<div class="sa-ctrl sa-ctrl-co"><span class="sa-ctrl-t">公司</span><div class="sa-cos">' + coTabs + '</div></div>'
      + '</div>'
      + '<div class="sa-body">'
        + '<div class="sa-inputs">'
          + '<label>产能一致预期（' + esc(b.capUnit) + '）<input type="number" class="sa-cap" step="0.1" min="0"></label>'
          + '<label>预计金属价格（' + esc(b.pxUnit) + '）<input type="number" class="sa-px" step="0.01" min="0" value="' + b.px + '"></label>'
          + '<label>单位成本（' + esc(b.costUnit) + '）<input type="number" class="sa-cost" step="0.01" min="0"></label>'
          + '<div class="sa-note-inline">现价基准 <b>' + esc(b.priceKey) + ' ' + num2(b.px) + ' ' + esc(b.pxUnit) + '</b>（可在上方修改价格做情景）</div>'
        + '</div>'
        + '<div class="sa-outputs">'
          + '<div class="sa-out"><span>营业收入</span><b class="sa-rev">—</b><i>亿元</i></div>'
          + '<div class="sa-out"><span>毛利（估）</span><b class="sa-gp">—</b><i>亿元</i></div>'
          + '<div class="sa-out"><span>毛利率（估）</span><b class="sa-gm">—</b><i>%</i></div>'
        + '</div>'
      + '</div>'
      + '<div class="sa-sec-t">敏感性矩阵 · 毛利（亿元）｜行=价格情景，列=产能情景</div>'
      + '<div class="sa-matrix-wrap"><table class="sa-matrix"><thead><tr><th class="tl">价格＼产能</th><th>-10%</th><th>基准</th><th>+10%</th></tr></thead><tbody class="sa-mtbody"></tbody></table></div>'
      + '<div class="sa-formula">口径：收入 = 产能 × 价格 × ' + b.factor + '；毛利 = 产能 × (价格 − 成本) × ' + b.factor + '；价格情景 ±10%/±20%，产能情景 ±10%。</div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  function num2(v) { return (Math.round(v * 100) / 100).toLocaleString('en-US'); }

  function bindSensitivity() {
    document.querySelectorAll('.sensitivity').forEach(function (card) {
      var yr = '2026', idx = 0;
      var capEl = card.querySelector('.sa-cap'), pxEl = card.querySelector('.sa-px'), costEl = card.querySelector('.sa-cost');
      var revEl = card.querySelector('.sa-rev'), gpEl = card.querySelector('.sa-gp'), gmEl = card.querySelector('.sa-gm');
      var tbody = card.querySelector('.sa-mtbody');
      // 数据从全局 SECTOR_DATA 按 id 取
      var data = null;
      (window.SECTOR_DATA.tabs || []).forEach(function (t) {
        (t.blocks || []).forEach(function (bl) { if (bl.id === card.dataset.id) data = bl; });
      });
      if (!data) return;
      var F = data.factor;
      function cur() { return data.companies[idx]; }
      function setDefaults() {
        var c = cur();
        capEl.value = (c.cap && c.cap[yr] != null) ? c.cap[yr] : '';
        costEl.value = c.cost;
      }
      function calc() {
        var cap = +capEl.value || 0, px = +pxEl.value || 0, cost = +costEl.value || 0;
        var rev = cap * px * F, gp = cap * (px - cost) * F, gm = rev > 0 ? gp / rev * 100 : 0;
        revEl.textContent = num2(rev); gpEl.textContent = num2(gp); gmEl.textContent = gm.toFixed(1);
        gpEl.style.color = gp >= 0 ? 'var(--up)' : 'var(--down)';
        // 矩阵: 价格 -20/-10/基准/+10/+20, 产能 -10/基准/+10
        var pxSc = [-0.2,-0.1,0,0.1,0.2], capSc = [-0.1,0,0.1];
        var html = '';
        pxSc.forEach(function (ps, ri) {
          var p2 = px * (1 + ps);
          var label = (ps > 0 ? '+' : '') + Math.round(ps * 100) + '%' + (ps === 0 ? ' (基准)' : '');
          var row = '<tr><td class="tl sa-mrow">' + label + '<span class="sa-mpx">' + num2(p2) + '</span></td>';
          capSc.forEach(function (cs) {
            var c2 = cap * (1 + cs);
            var g = c2 * (p2 - cost) * F;
            var cls = g >= 0 ? 'sa-pos' : 'sa-neg';
            var inten = Math.min(1, Math.abs(g) / (Math.max(1, Math.abs(cap * (px - cost) * F) * 1.5)));
            var bg = g >= 0 ? 'rgba(200,50,43,' + (0.08 + inten * 0.42).toFixed(2) + ')'
                            : 'rgba(46,139,87,' + (0.08 + inten * 0.42).toFixed(2) + ')';
            row += '<td class="' + cls + '" style="background:' + bg + '">' + num2(g) + '</td>';
          });
          row += '</tr>';
          html += row;
        });
        tbody.innerHTML = html;
      }
      card.querySelectorAll('.sa-yr').forEach(function (btn) {
        btn.addEventListener('click', function () {
          card.querySelectorAll('.sa-yr').forEach(function (x) { x.classList.remove('active'); });
          btn.classList.add('active'); yr = btn.dataset.yr; setDefaults(); calc();
        });
      });
      card.querySelectorAll('.sa-co').forEach(function (btn) {
        btn.addEventListener('click', function () {
          card.querySelectorAll('.sa-co').forEach(function (x) { x.classList.remove('active'); });
          btn.classList.add('active'); idx = +btn.dataset.i; setDefaults(); calc();
        });
      });
      [capEl, pxEl, costEl].forEach(function (el) { el.addEventListener('input', calc); });
      setDefaults(); calc();
    });
  }

  /* ---------- 预期PE敏感性 5x5 (行=价格, 列=产能) ---------- */
  function peSensHTML(b) {
    var years = ['2026','2027','2028'];
    var yrTabs = years.map(function (y, i) {
      return '<button type="button" class="sa-yr' + (i === 0 ? ' active' : '') + '" data-yr="' + y + '">' + y + '</button>';
    }).join('');
    var cos = b.companies || [];
    var coTabs = cos.map(function (c, i) {
      return '<button type="button" class="sa-co' + (i === 0 ? ' active' : '') + '" data-i="' + i + '">' + esc(c.name) + '</button>';
    }).join('');
    return '<div class="card pesens" data-id="' + esc(b.id || '') + '">'
      + '<div class="tc-h"><div><div class="tc-title">' + esc(b.title || '预期PE敏感性') + '</div>'
      + (b.subtitle ? '<div class="tc-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>'
      + '<div class="sa-top">'
        + '<div class="sa-ctrl"><span class="sa-ctrl-t">日历年</span><div class="sa-yrs">' + yrTabs + '</div></div>'
        + '<div class="sa-ctrl sa-ctrl-co"><span class="sa-ctrl-t">公司</span><div class="sa-cos">' + coTabs + '</div></div>'
      + '</div>'
      + '<div class="pe-anchor" style="font-size:11px;color:var(--ink3);margin:2px 0 12px;line-height:1.7">'
        + '基准：<b class="pe-baseline" style="color:var(--blue)">—</b>｜现价 <b>' + esc(b.priceKey) + ' ' + num2(b.px) + ' ' + esc(b.pxUnit) + '</b>'
        + '｜折合市值 <b class="pe-mcap">—</b>亿元<span class="pe-orig" style="color:var(--ink3)"></span>｜NP一致预期 <b class="pe-np">—</b>亿元(¥)｜金属权重w <b class="pe-w">—</b>｜税率 ' + Math.round(b.tax * 100) + '%'
      + '</div>'
      + '<div class="sa-body">'
        + '<div class="sa-inputs">'
          + '<label>产能（' + esc(b.capUnit) + '）<input type="number" class="sa-cap" step="0.1" min="0"></label>'
          + '<label>' + esc(b.metal) + '价格情景（' + esc(b.pxUnit) + '）<input type="number" class="sa-px" step="0.01" min="0" value="' + b.px + '"></label>'
          + '<label>完全成本（' + esc(b.costUnit) + '）<input type="number" class="sa-cost" step="0.01" min="0"></label>'
          + '<div class="sa-note-inline">修改任一输入即时重算下方 5×5。价格/产能情景以当前输入值为基准 ±10%/±20%。</div>'
        + '</div>'
        + '<div class="sa-outputs">'
          + '<div class="sa-out"><span>预期PE</span><b class="pe-out">—</b><i>×</i></div>'
          + '<div class="sa-out"><span>预期净利润</span><b class="pe-npout">—</b><i>亿元</i></div>'
          + '<div class="sa-out"><span>金属毛利GP</span><b class="pe-gp">—</b><i>亿元</i></div>'
        + '</div>'
      + '</div>'
      + '<div class="sa-sec-t">5×5 预期PE矩阵｜行=金属价格情景，列=产能情景（红=PE高/绿=PE低，NP≤0显示亏损）</div>'
      + '<div class="sa-matrix-wrap"><table class="sa-matrix"><thead><tr><th class="tl">价格＼产能</th><th>-20%</th><th>-10%</th><th>基准</th><th>+10%</th><th>+20%</th></tr></thead><tbody class="sa-mtbody"></tbody></table></div>'
      + '<div class="sa-formula">口径(经营杠杆法)：NP_base=一致预期EPS×总股本；w=该金属盈利权重；GP0=基准产能×(现价−完全成本)×系数；GP情景=情景产能×(情景价−完全成本)×系数；NP=NP_base×[1+w×(GP情景/GP0−1)]；预期PE=市值/NP。高成本公司GP0小、价格弹性大。系数 ' + b.factor + '。</div>'
      + '<div class="sa-sec-t">核心公司 × 核心金属价格 → 预期PE｜切换上方日历年可看不同年度（各公司用各自完全成本）</div>'
      + '<div class="sa-matrix-wrap"><table class="sa-matrix sa-copx"><thead><tr><th class="tl">公司＼' + esc(b.metal) + '价格</th><th>-20%</th><th>-10%</th><th>现价</th><th>+10%</th><th>+20%</th></tr></thead><tbody class="sa-copx-body"></tbody></table></div>'
      + '<div class="sa-formula">口径：每一格 = 该公司在该金属价格情景下的预期PE；产能取所选年份一致预期，完全成本取该公司自身值，NP_base取该年一致预期净利。点击公司名可联动上方5×5矩阵。红=PE高(盈利弱)、绿=PE低(盈利强)。</div>'
      + (b.note ? '<div class="tc-note">' + b.note + '</div>' : '') + '</div>';
  }

  function bindPESensitivity() {
    document.querySelectorAll('.pesens').forEach(function (card) {
      var yr = '2026', idx = 0;
      var capEl = card.querySelector('.sa-cap'), pxEl = card.querySelector('.sa-px'), costEl = card.querySelector('.sa-cost');
      var peOut = card.querySelector('.pe-out'), npOut = card.querySelector('.pe-npout'), gpOut = card.querySelector('.pe-gp');
      var blEl = card.querySelector('.pe-baseline'), mcapEl = card.querySelector('.pe-mcap'), origEl = card.querySelector('.pe-orig'), npEl = card.querySelector('.pe-np'), wEl = card.querySelector('.pe-w');
      var tbody = card.querySelector('.sa-mtbody');
      var data = null;
      (window.SECTOR_DATA.tabs || []).forEach(function (t) {
        (t.blocks || []).forEach(function (bl) { if (bl.id === card.dataset.id) data = bl; });
      });
      if (!data) return;
      var F = data.factor, TAX = data.tax, P0 = data.px;
      function cur() { return data.companies[idx]; }
      function npBase() { var c = cur(); return (c.npBase && c.npBase[yr] != null) ? c.npBase[yr] : null; }
      function mcap() { var c = cur(); return c.mcap || null; }
      function setDefaults() {
        var c = cur();
        capEl.value = (c.cap && c.cap[yr] != null) ? c.cap[yr] : '';
        costEl.value = c.cost;
        pxEl.value = P0;
        var nb = npBase(), mc = mcap();
        blEl.textContent = (nb && mc) ? (mc / nb).toFixed(1) + '×' : '—';
        mcapEl.textContent = mc ? num2(mc) : '—';
        if (origEl) {
          origEl.textContent = (c.origMcap && c.origCcy && c.origCcy !== '人民币') ? ('（原币 ' + num2(c.origMcap) + '亿' + c.origCcy + '）') : '';
        }
        npEl.textContent = nb ? num2(nb) : '—';
        wEl.textContent = (c.weight != null) ? c.weight.toFixed(2) : '—';
      }
      function calcPE(cap, px, cost, nb, mc, capBase, costBase, w) {
        if (!nb || !mc || nb <= 0) return null;
        // 经营杠杆法: 完全成本进入GP0与GP情景, 高成本公司弹性更大, 不会被差额抵消
        var gp = cap * (px - cost) * F;                      // 情景毛利
        var gp0 = capBase * (P0 - costBase) * F;             // 基准毛利(用公司完全成本)
        if (gp0 <= 0) gp0 = capBase * 0.01 * F;              // 防止除零
        var np = nb * (1 + w * (gp / gp0 - 1));
        if (np <= 0) return { pe: null, np: np, gp: gp };
        return { pe: mc / np, np: np, gp: gp };
      }
      function fmtCell(r) {
        if (!r || r.pe == null) return '<span style="color:#a52019;font-weight:700">亏损</span>';
        return r.pe.toFixed(1);
      }
      function calc() {
        var cap = +capEl.value || 0, px = +pxEl.value || 0, cost = +costEl.value || 0;
        var nb = npBase(), mc = mcap();
        var c0 = cur();
        var capBase = (c0.cap && c0.cap[yr] != null) ? c0.cap[yr] : cap;  // 该年一致预期产能
        var costBase = c0.cost;                                            // 公司完全成本(基准)
        var w = c0.weight != null ? c0.weight : 0.5;                       // 金属盈利权重
        var base = calcPE(cap, px, cost, nb, mc, capBase, costBase, w);
        peOut.textContent = (base && base.pe != null) ? base.pe.toFixed(1) : '亏损';
        peOut.style.color = (base && base.pe != null) ? 'var(--ink)' : '#a52019';
        npOut.textContent = base ? num2(base.np) : '—';
        gpOut.textContent = base ? num2(base.gp) : '—';
        gpOut.style.color = (base && base.gp >= 0) ? 'var(--up)' : 'var(--down)';
        // 5x5: 价格 -20/-10/0/+10/+20 ; 产能 -20/-10/0/+10/+20
        var sc = [-0.2,-0.1,0,0.1,0.2];
        var html = '';
        sc.forEach(function (ps) {
          var p2 = px * (1 + ps);
          var label = (ps > 0 ? '+' : '') + Math.round(ps * 100) + '%' + (ps === 0 ? ' 基准' : '');
          var row = '<tr><td class="tl sa-mrow">' + label + '<span class="sa-mpx">' + num2(p2) + '</span></td>';
          sc.forEach(function (cs) {
            var c2 = cap * (1 + cs);
            var r = calcPE(c2, p2, cost, nb, mc, capBase, costBase, w);
            var pe = (r && r.pe != null) ? r.pe : null;
            var bg = '#f5f6f7', cls = '';
            if (pe != null && base && base.pe != null) {
              var ratio = pe / base.pe;
              var inten = Math.min(1, Math.abs(ratio - 1) / 0.6);
              // PE高于基准=红(更贵), 低于=绿(更便宜)
              bg = ratio > 1 ? 'rgba(200,50,43,' + (0.06 + inten*0.34).toFixed(2) + ')'
                             : 'rgba(46,139,87,' + (0.06 + inten*0.34).toFixed(2) + ')';
            } else if (pe == null) { bg = 'rgba(165,32,25,.10)'; }
            row += '<td style="background:' + bg + '">' + fmtCell(r) + '</td>';
          });
          row += '</tr>'; html += row;
        });
        tbody.innerHTML = html;
      }
      // 核心公司 × 核心金属价格 → 预期PE (各公司用各自完全成本/权重/该年NP)
      function calcCompanyPrice() {
        var target = card.querySelector('.sa-copx-body');
        if (!target) return;
        var sc = [-0.2,-0.1,0,0.1,0.2];
        var html = '';
        (data.companies || []).forEach(function (c, ci) {
          var nb = (c.npBase && c.npBase[yr] != null) ? c.npBase[yr] : null;
          var mc = c.mcap || null;
          var capBase = (c.cap && c.cap[yr] != null) ? c.cap[yr] : null;
          var w = c.weight != null ? c.weight : 0.5;
          var costBase = c.cost;
          var gp0 = capBase ? capBase * (P0 - costBase) * F : null;
          if (gp0 != null && gp0 <= 0) gp0 = capBase * 0.01 * F;
          // 基准PE(现价)用于着色参照
          var basePE = (nb && mc && nb > 0) ? mc / nb : null;
          var row = '<tr><td class="tl sa-mrow copx-name" data-i="' + ci + '" title="点击联动上方矩阵">' + esc(c.name) + '</td>';
          sc.forEach(function (ps) {
            var p2 = P0 * (1 + ps);
            var pe = null;
            if (nb && mc && nb > 0 && gp0 && capBase) {
              var gp = capBase * (p2 - costBase) * F;
              var np = nb * (1 + w * (gp / gp0 - 1));
              if (np > 0) pe = mc / np;
            }
            var bg = '#f5f6f7';
            if (pe != null && basePE != null) {
              var ratio = pe / basePE;
              var inten = Math.min(1, Math.abs(ratio - 1) / 0.6);
              bg = ratio > 1 ? 'rgba(200,50,43,' + (0.06 + inten*0.34).toFixed(2) + ')'
                             : 'rgba(46,139,87,' + (0.06 + inten*0.34).toFixed(2) + ')';
            } else if (pe == null) { bg = 'rgba(165,32,25,.10)'; }
            var txt = (pe != null) ? pe.toFixed(1) : '<span style="color:#a52019;font-weight:700">亏损</span>';
            row += '<td style="background:' + bg + '">' + txt + '</td>';
          });
          row += '</tr>'; html += row;
        });
        target.innerHTML = html;
        // 点击公司名联动上方公司标签与5x5
        target.querySelectorAll('.copx-name').forEach(function (nm) {
          nm.style.cursor = 'pointer'; nm.style.color = 'var(--blue)';
          nm.addEventListener('click', function () {
            var i = +nm.dataset.i;
            var btn = card.querySelectorAll('.sa-co')[i];
            if (btn) btn.click();
          });
        });
      }
      card.querySelectorAll('.sa-yr').forEach(function (btn) {
        btn.addEventListener('click', function () {
          card.querySelectorAll('.sa-yr').forEach(function (x) { x.classList.remove('active'); });
          btn.classList.add('active'); yr = btn.dataset.yr; setDefaults(); calc(); calcCompanyPrice();
        });
      });
      card.querySelectorAll('.sa-co').forEach(function (btn) {
        btn.addEventListener('click', function () {
          card.querySelectorAll('.sa-co').forEach(function (x) { x.classList.remove('active'); });
          btn.classList.add('active'); idx = +btn.dataset.i; setDefaults(); calc();
        });
      });
      [capEl, pxEl, costEl].forEach(function (el) { el.addEventListener('input', calc); });
      setDefaults(); calc(); calcCompanyPrice();
    });
  }

  /* ---------- 视图渲染 ---------- */
  function renderView(tab) {
    myCharts.forEach(function (c) { try { c.dispose(); } catch (_) {} }); myCharts = [];
    seCharts.forEach(function (c) { try { c.dispose(); } catch (_) {} }); seCharts = [];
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
        case 'decision_matrix': return decisionMatrixHTML(b);
        case 'metal_verdict': return metalVerdictHTML(b);
        case 'outlook': return outlookHTML(b);
        case 'raw': return rawHTML(b);
        case 'sensitivity': return sensitivityHTML(b);
        case 'pe_sensitivity': return peSensHTML(b);
        case 'sdbalance': return sdbalanceHTML(b);
        case 'inventory': return inventoryHTML(b);
        case 'stockExplorer': return stockExplorerHTML(b);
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
        case 'riskheat': return riskheatHTML(b);
        case 'hedgecalc': return hedgecalcHTML(b);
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
    bindHedgeCalc();
    bindSensitivity();
    bindPESensitivity();
    bindSDBalance();
    bindStockExplorer();
    document.querySelectorAll('[data-go-tab]').forEach(function (el) {
      el.addEventListener('click', function () { go(el.getAttribute('data-go-tab'), true); });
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

  /* ---------- 启动 ---------- */
  renderNav();
  renderNavEvents();
  go(currentId() || D.tabs[0].id, false);
  window.addEventListener('resize', function () { if (window.EC) window.EC.resizeAll(); });
  // 日度页数据由 scripts/fetch_daily_prices.py 每日写入（仅在存在 daily 标签时请求，避免无谓 404）
  if (window.fetch && D.tabs.some(function (t) { return t.id === 'daily'; })) {
    fetch('data/daily_prices.json?nc=' + Date.now()).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j) applyLiveDaily(j); })
      .catch(function () { /* file:// 或网络失败时保留 sector_data.js 内嵌快照 */ });
  }
})();
