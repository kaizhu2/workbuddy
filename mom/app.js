(function () {
  'use strict';

  var DATA = window.MOM_DATA;
  if (!DATA || !DATA.snapshots) {
    document.body.innerHTML = '<div style="padding:40px;text-align:center">未加载到 MoM 数据（mom/data.js）。</div>';
    return;
  }

  var DATES = DATA.meta.dates || [];
  var MGRS = DATA.managers_meta || [];
  var MGR_MAP = {};
  MGRS.forEach(function (m) { MGR_MAP[m.id] = m; });

  var state = {
    date: DATA.meta.latest_date,
    perfFilter: 'all',
    perfSort: { key: 'aum_end', dir: -1 },
    exPeriod: 'day',
    tsMetric: 'excess_day',
    riskBar: 'ir_ytd',
    indMgr: 'all',
    trDate: DATES.length > 1 ? DATES[DATES.length - 1] : DATES[0],
    trMgr: 'all',
    trAction: '',
    trSearch: '',
    trIncludeMmf: false,
    deepMgr: MGRS.length ? MGRS[0].id : '',
    mgrSearch: '',
    mgrShowMmf: true
  };

  var charts = {};

  // 颜色与格式化工具
  function isHKColor() {
    try { return (localStorage.getItem('hkdesk.colorMode') || 'cn') === 'hk'; } catch (e) { return false; }
  }
  function upHex() { return isHKColor() ? '#1f8a5f' : '#c8322b'; }
  function dnHex() { return isHKColor() ? '#c8322b' : '#1f8a5f'; }
  function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
  function gridInk() { return isDark() ? '#8b949e' : '#6b7580'; }
  function gridLine() { return isDark() ? '#21262d' : '#eef1f4'; }

  function clsSign(v) {
    if (v == null || Math.abs(v) < 1e-9) return 'flat';
    return v > 0 ? 'up' : 'down';
  }
  function fmtPct(v, d, sign) {
    if (v == null || isNaN(v)) return '—';
    var n = (v * 100).toFixed(d == null ? 2 : d);
    return (sign && v > 0 ? '+' : '') + n + '%';
  }
  function fmtNum(v, d, sign) {
    if (v == null || isNaN(v)) return '—';
    var n = Number(v).toLocaleString('zh-CN', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d });
    return (sign && v > 0 ? '+' : '') + n;
  }
  function fmtInt(v, sign) {
    if (v == null || isNaN(v)) return '—';
    var n = Math.round(v).toLocaleString('zh-CN');
    return (sign && v > 0 ? '+' : '') + n;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function getChart(id) {
    var el = document.getElementById(id);
    if (!el || !window.echarts) return null;
    if (!charts[id]) {
      charts[id] = window.echarts.init(el);
    }
    return charts[id];
  }

  function snap() { return DATA.snapshots[state.date]; }

  // 1. 初始化下拉菜单与事件
  function initControls() {
    var gDate = document.getElementById('globalDate');
    gDate.innerHTML = DATES.slice().reverse().map(function (d) {
      return '<option value="' + d + '">' + d + '</option>';
    }).join('');
    gDate.value = state.date;
    gDate.addEventListener('change', function () {
      state.date = this.value;
      renderAll();
    });

    // 行业管理人选择
    var indSel = document.getElementById('indMgrSel');
    indSel.innerHTML = '<option value="all">全部 9 家合并</option>' + MGRS.map(function (m) {
      return '<option value="' + m.id + '">' + m.name + ' (' + m.portfolio_name + ')</option>';
    }).join('');
    indSel.addEventListener('change', function () {
      state.indMgr = this.value;
      renderIndChart();
    });

    // 交易日期与管理人选择
    var trDate = document.getElementById('trDate');
    trDate.innerHTML = DATES.slice().reverse().map(function (d) {
      var ts = DATA.snapshots[d].trade_summary;
      var suffix = ts ? (' (' + ts.stock_trade_count + '笔)') : ' (基准首日)';
      return '<option value="' + d + '">' + d + suffix + '</option>';
    }).join('');
    trDate.value = state.trDate;
    trDate.addEventListener('change', function () {
      state.trDate = this.value;
      renderTrades();
    });

    var trMgr = document.getElementById('trMgr');
    trMgr.innerHTML = '<option value="all">全部 9 家管理人</option>' + MGRS.map(function (m) {
      return '<option value="' + m.id + '">' + m.name + ' (' + m.portfolio_name + ')</option>';
    }).join('');
    trMgr.addEventListener('change', function () {
      state.trMgr = this.value;
      renderTrades();
    });

    document.getElementById('trAction').addEventListener('change', function () { state.trAction = this.value; renderTrades(); });
    document.getElementById('trSearch').addEventListener('input', function () { state.trSearch = this.value.trim().toLowerCase(); renderTrades(); });
    document.getElementById('trIncludeMmf').addEventListener('change', function () { state.trIncludeMmf = this.checked; renderTrades(); });

    // 合并持仓筛选
    document.getElementById('consSearch').addEventListener('input', renderConsTable);
    document.getElementById('consInd').addEventListener('change', renderConsTable);
    document.getElementById('consMultiOnly').addEventListener('change', renderConsTable);

    // 单管理人筛选
    document.getElementById('mgrSearch').addEventListener('input', function () { state.mgrSearch = this.value.trim().toLowerCase(); renderDeepDive(); });
    document.getElementById('mgrShowMmf').addEventListener('change', function () { state.mgrShowMmf = this.checked; renderDeepDive(); });

    // Tab 切换器绑定
    bindTabs('perfFilter', 'pf', function (v) { state.perfFilter = v; renderPerfTable(); });
    bindTabs('exPeriodTabs', 'p', function (v) { state.exPeriod = v; renderExcessBar(); });
    bindTabs('tsMetricTabs', 'm', function (v) { state.tsMetric = v; renderTimeSeries(); });
    bindTabs('riskBarTabs', 'r', function (v) { state.riskBar = v; renderRiskBar(); });

    // 业绩表排序
    document.querySelectorAll('#perfTable th.sortable').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = th.getAttribute('data-k');
        if (state.perfSort.key === k) state.perfSort.dir *= -1;
        else { state.perfSort.key = k; state.perfSort.dir = (k === 'name' || k === 'portfolio_name') ? 1 : -1; }
        renderPerfTable();
      });
    });

    // 导出按钮
    document.getElementById('expConsCsv').addEventListener('click', exportConsCsv);
    document.getElementById('expTradeCsv').addEventListener('click', exportTradeCsv);
    document.getElementById('expMgrCsv').addEventListener('click', exportMgrCsv);

    // 导航高亮
    document.querySelectorAll('#nav a').forEach(function (a) {
      a.addEventListener('click', function () {
        document.querySelectorAll('#nav a').forEach(function (x) { x.classList.remove('on'); });
        a.classList.add('on');
      });
    });

    // 监听全站配色/暗黑主题切换
    window.addEventListener('hkdesk:colormode', renderAll);
    window.addEventListener('resize', function () {
      Object.keys(charts).forEach(function (k) { if (charts[k]) charts[k].resize(); });
    });
  }

  function bindTabs(containerId, attr, cb) {
    var box = document.getElementById(containerId);
    if (!box) return;
    box.querySelectorAll('button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        box.querySelectorAll('button').forEach(function (b) { b.classList.remove('on'); });
        btn.classList.add('on');
        cb(btn.getAttribute('data-' + attr));
      });
    });
  }

  // 2. Hero KPI 与子组合条
  function renderHero() {
    var s = snap();
    var c = s.combined;
    var p1 = s.portfolios.p1;
    var p2 = s.portfolios.p2;

    var cards = [
      {
        ac: '#2b5f8a',
        lbl: '合并期末规模 (9家)',
        badge: s.date,
        val: fmtNum(c.aum_end, 2) + '<span style="font-size:12px;font-weight:600;margin-left:3px">亿</span>',
        cls: '',
        sub: '委托 ' + fmtNum(c.aum_mandate, 2) + '亿 · 年初 ' + fmtNum(c.aum_ytd_start, 2) + '亿'
      },
      {
        ac: '#5b4a8a',
        lbl: '合并股票仓位',
        badge: '加权',
        val: fmtPct(c.equity_pos, 2),
        cls: '',
        sub: '1号组合 ' + (p1 ? fmtPct(p1.equity_pos, 2) : '—') + ' · 2号组合 ' + (p2 ? fmtPct(p2.equity_pos, 2) : '—')
      },
      {
        ac: c.pnl_day_m >= 0 ? upHex() : dnHex(),
        lbl: '当日合并盈亏 / 收益',
        badge: '单日',
        val: fmtNum(c.pnl_day_m, 2, true) + '<span style="font-size:12px;font-weight:600;margin-left:3px">百万</span>',
        cls: clsSign(c.pnl_day_m),
        sub: '收益 ' + fmtPct(c.ret_day, 2, true) + ' · 超额 ' + fmtPct(c.excess_day, 2, true)
      },
      {
        ac: c.pnl_ytd_m >= 0 ? upHex() : dnHex(),
        lbl: '今年以来合并盈亏',
        badge: 'YTD',
        val: fmtNum(c.pnl_ytd_m, 1, true) + '<span style="font-size:12px;font-weight:600;margin-left:3px">百万</span>',
        cls: clsSign(c.pnl_ytd_m),
        sub: '组合 ' + fmtPct(c.ret_ytd, 2, true) + ' · 超额 ' + fmtPct(c.excess_ytd, 2, true)
      },
      {
        ac: '#a9812f',
        lbl: '官方跟踪误差 (YTD)',
        badge: 'TE / IR',
        val: (p1 ? fmtPct(p1.te_ytd, 2) : '—') + ' / ' + (p2 ? fmtPct(p2.te_ytd, 2) : '—'),
        cls: '',
        sub: '1号 IR ' + (p1 ? fmtNum(p1.ir_ytd, 2) : '—') + ' · 2号 IR ' + (p2 ? fmtNum(p2.ir_ytd, 2) : '—')
      }
    ];

    document.getElementById('kpis').innerHTML = cards.map(function (k) {
      return '<div class="kpi-card" style="--ac:' + k.ac + '">' +
        '<div class="kpi-lbl"><span>' + k.lbl + '</span><span class="tag">' + k.badge + '</span></div>' +
        '<div class="kpi-val ' + k.cls + '">' + k.val + '</div>' +
        '<div class="kpi-sub">' + k.sub + '</div>' +
      '</div>';
    }).join('');

    var ts = s.trade_summary;
    var stripItems = [];
    if (p1) {
      stripItems.push(
        '<div class="it"><div class="n">1号组合 (70B979 · 4家)</div>' +
        '<div class="p">' + fmtNum(p1.aum_end, 2) + '亿 <span class="' + clsSign(p1.excess_day) + '" style="font-size:12px;margin-left:4px">日超额 ' + fmtPct(p1.excess_day, 2, true) + '</span></div>' +
        '<div class="c">当日 ' + fmtNum(p1.pnl_day_m, 2, true) + 'M · YTD超额 ' + fmtPct(p1.excess_ytd, 2, true) + ' · 回撤 ' + fmtPct(p1.max_dd_ytd, 2) + '</div></div>'
      );
    }
    if (p2) {
      stripItems.push(
        '<div class="it"><div class="n">2号组合 (70D215 · 5家)</div>' +
        '<div class="p">' + fmtNum(p2.aum_end, 2) + '亿 <span class="' + clsSign(p2.excess_day) + '" style="font-size:12px;margin-left:4px">日超额 ' + fmtPct(p2.excess_day, 2, true) + '</span></div>' +
        '<div class="c">当日 ' + fmtNum(p2.pnl_day_m, 2, true) + 'M · YTD超额 ' + fmtPct(p2.excess_ytd, 2, true) + ' · 成立IR ' + fmtNum(p2.ir_itd, 2) + '</div></div>'
      );
    }
    stripItems.push(
      '<div class="it"><div class="n">当日股票交易概览 (' + s.date + ')</div>' +
      '<div class="p">' + (ts ? (ts.stock_trade_count + ' 笔 · 净买 <span class="' + clsSign(ts.net_buy_m) + '">' + fmtNum(ts.net_buy_m, 2, true) + 'M</span>') : '首日基准截面') + '</div>' +
      '<div class="c">' + (ts ? ('买入 ' + fmtNum(ts.buy_m, 2) + 'M / 卖出 ' + fmtNum(ts.sell_m, 2) + 'M · 换手 ' + fmtPct(ts.turnover_pct, 2) + ' · 对倒 ' + ts.crossings.length + ' 只') : '上传前一日或下一日后自动比对交易') + '</div></div>'
    );
    stripItems.push(
      '<div class="it"><div class="n">归档状态 &amp; 穿透标的</div>' +
      '<div class="p">' + DATA.meta.date_count + ' 个交易日 · ' + s.consolidated_holdings.length + ' 只股票</div>' +
      '<div class="c">生成于 ' + DATA.meta.generated_at + '</div></div>'
    );
    document.getElementById('subStrip').innerHTML = stripItems.join('');
    document.getElementById('footMeta').textContent = '已归档交易日：' + DATES.join('、') + ' · 最近构建：' + DATA.meta.generated_at;
  }

  // 3. 业绩分项总表
  function renderPerfTable() {
    var s = snap();
    document.getElementById('perfDateTag').textContent = s.date;
    var rows = MGRS.map(function (m) { return s.managers[m.id]; }).filter(Boolean);
    if (state.perfFilter !== 'all') {
      rows = rows.filter(function (r) { return r.portfolio_key === state.perfFilter; });
    }

    var sk = state.perfSort.key, sd = state.perfSort.dir;
    rows.sort(function (a, b) {
      var va = a[sk], vb = b[sk];
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === 'string') return va.localeCompare(vb, 'zh-CN') * sd;
      return (va - vb) * sd;
    });

    var html = rows.map(function (r) {
      return '<tr>' +
        '<td class="l"><a href="#deep" class="mgr-jump" data-id="' + r.id + '" style="font-weight:700;color:var(--ink)"><span class="dot" style="background:' + r.color + '"></span>' + esc(r.name) + '</a></td>' +
        '<td class="l"><span class="tag ' + r.portfolio_key + '">' + esc(r.portfolio_name) + '</span></td>' +
        '<td><b>' + fmtNum(r.aum_end, 2) + '</b></td>' +
        '<td>' + fmtPct(r.equity_pos, 2) + '</td>' +
        '<td class="' + clsSign(r.ret_day) + '">' + fmtPct(r.ret_day, 2, true) + '</td>' +
        '<td class="' + clsSign(r.excess_day) + '"><b>' + fmtPct(r.excess_day, 2, true) + '</b></td>' +
        '<td class="' + clsSign(r.pnl_day_m) + '">' + fmtNum(r.pnl_day_m, 2, true) + '</td>' +
        '<td class="' + clsSign(r.excess_mtd) + '">' + fmtPct(r.excess_mtd, 2, true) + '</td>' +
        '<td class="' + clsSign(r.ret_ytd) + '">' + fmtPct(r.ret_ytd, 2, true) + '</td>' +
        '<td class="' + clsSign(r.excess_ytd) + '"><b>' + fmtPct(r.excess_ytd, 2, true) + '</b></td>' +
        '<td class="' + clsSign(r.pnl_ytd_m) + '">' + fmtNum(r.pnl_ytd_m, 1, true) + '</td>' +
        '<td class="' + clsSign(r.excess_itd) + '">' + fmtPct(r.excess_itd, 2, true) + '</td>' +
        '<td class="' + clsSign(r.ir_ytd) + '">' + fmtNum(r.ir_ytd, 2) + '</td>' +
        '<td>' + fmtPct(r.implied_te_ytd, 2) + '</td>' +
        '<td class="down">' + fmtPct(r.max_dd_ytd, 2) + '</td>' +
      '</tr>';
    }).join('');

    // 组合汇总行
    function sumRow(label, tag, obj, cls) {
      if (!obj) return '';
      return '<tr class="' + cls + '">' +
        '<td class="l">' + label + '</td>' +
        '<td class="l">' + tag + '</td>' +
        '<td>' + fmtNum(obj.aum_end, 2) + '</td>' +
        '<td>' + fmtPct(obj.equity_pos, 2) + '</td>' +
        '<td class="' + clsSign(obj.ret_day) + '">' + fmtPct(obj.ret_day, 2, true) + '</td>' +
        '<td class="' + clsSign(obj.excess_day) + '">' + fmtPct(obj.excess_day, 2, true) + '</td>' +
        '<td class="' + clsSign(obj.pnl_day_m) + '">' + fmtNum(obj.pnl_day_m, 2, true) + '</td>' +
        '<td class="' + clsSign(obj.excess_mtd) + '">' + fmtPct(obj.excess_mtd, 2, true) + '</td>' +
        '<td class="' + clsSign(obj.ret_ytd) + '">' + fmtPct(obj.ret_ytd, 2, true) + '</td>' +
        '<td class="' + clsSign(obj.excess_ytd) + '">' + fmtPct(obj.excess_ytd, 2, true) + '</td>' +
        '<td class="' + clsSign(obj.pnl_ytd_m) + '">' + fmtNum(obj.pnl_ytd_m, 1, true) + '</td>' +
        '<td class="' + clsSign(obj.excess_itd) + '">' + fmtPct(obj.excess_itd, 2, true) + '</td>' +
        '<td class="' + clsSign(obj.ir_ytd) + '">' + fmtNum(obj.ir_ytd, 2) + '</td>' +
        '<td>' + fmtPct(obj.te_ytd, 2) + '</td>' +
        '<td class="down">' + fmtPct(obj.max_dd_ytd, 2) + '</td>' +
      '</tr>';
    }

    if (state.perfFilter === 'all' || state.perfFilter === 'p1') {
      html += sumRow('1号组合汇总 (含母组合)', '<span class="tag p1">70B979</span>', s.portfolios.p1, 'sumrow');
    }
    if (state.perfFilter === 'all' || state.perfFilter === 'p2') {
      html += sumRow('2号组合汇总 (含母组合)', '<span class="tag p2">70D215</span>', s.portfolios.p2, 'sumrow');
    }
    if (state.perfFilter === 'all') {
      html += sumRow('MoM 合并总项目', '<span class="tag">合计 9 家</span>', s.combined, 'totrow');
    }

    var tb = document.querySelector('#perfTable tbody');
    tb.innerHTML = html;
    tb.querySelectorAll('.mgr-jump').forEach(function (a) {
      a.addEventListener('click', function () {
        state.deepMgr = a.getAttribute('data-id');
        renderDeepDive();
      });
    });
  }

  // 4. 超额收益柱状图
  function renderExcessBar() {
    var ch = getChart('chartExcessBar');
    if (!ch) return;
    var s = snap();
    var field = 'excess_' + state.exPeriod;
    var items = MGRS.map(function (m) {
      var r = s.managers[m.id];
      return { name: m.name, val: r && r[field] != null ? +(r[field] * 100).toFixed(2) : 0, p: m.portfolio_name };
    }).sort(function (a, b) { return a.val - b.val; });

    ch.setOption({
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: function (ps) {
          var p = ps[0];
          var it = items[p.dataIndex];
          return '<b>' + it.name + '</b> (' + it.p + ')<br>超额收益：<b>' + (it.val > 0 ? '+' : '') + it.val.toFixed(2) + '%</b>';
        }
      },
      grid: { left: 76, right: 48, top: 14, bottom: 26 },
      xAxis: {
        type: 'value',
        axisLabel: { color: gridInk(), fontSize: 11, formatter: '{value}%' },
        splitLine: { lineStyle: { color: gridLine() } }
      },
      yAxis: {
        type: 'category',
        data: items.map(function (x) { return x.name; }),
        axisLabel: { color: gridInk(), fontSize: 12, fontWeight: 600 },
        axisLine: { lineStyle: { color: gridLine() } }
      },
      series: [{
        type: 'bar',
        barWidth: 18,
        data: items.map(function (x) {
          return {
            value: x.val,
            itemStyle: { color: x.val >= 0 ? upHex() : dnHex(), borderRadius: x.val >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] }
          };
        }),
        label: {
          show: true,
          position: 'right',
          fontSize: 11,
          color: gridInk(),
          formatter: function (p) { return (p.value > 0 ? '+' : '') + p.value.toFixed(2) + '%'; }
        }
      }]
    }, true);
  }

  // 5. 规模与仓位双轴图
  function renderAumPos() {
    var ch = getChart('chartAumPos');
    if (!ch) return;
    var s = snap();
    var rows = MGRS.map(function (m) { return s.managers[m.id]; }).filter(Boolean);
    var avgPos = +(s.combined.equity_pos * 100).toFixed(2);

    ch.setOption({
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: { top: 0, textStyle: { color: gridInk(), fontSize: 11 } },
      grid: { left: 46, right: 46, top: 34, bottom: 44 },
      xAxis: {
        type: 'category',
        data: rows.map(function (r) { return r.name; }),
        axisLabel: { color: gridInk(), fontSize: 11, rotate: 20 }
      },
      yAxis: [
        { type: 'value', name: '亿元', nameTextStyle: { color: gridInk(), fontSize: 10 }, axisLabel: { color: gridInk(), fontSize: 11 }, splitLine: { lineStyle: { color: gridLine() } } },
        { type: 'value', name: '仓位%', min: 0, max: 105, nameTextStyle: { color: gridInk(), fontSize: 10 }, axisLabel: { color: gridInk(), fontSize: 11, formatter: '{value}%' }, splitLine: { show: false } }
      ],
      series: [
        {
          name: '期末规模(亿)',
          type: 'bar',
          barWidth: 22,
          data: rows.map(function (r) {
            return { value: +(r.aum_end || 0).toFixed(2), itemStyle: { color: r.portfolio_key === 'p1' ? '#2b5f8a' : '#5b4a8a', borderRadius: [4, 4, 0, 0] } };
          })
        },
        {
          name: '股票仓位(%)',
          type: 'line',
          yAxisIndex: 1,
          symbolSize: 8,
          lineStyle: { width: 2, color: '#a9812f' },
          itemStyle: { color: '#a9812f' },
          data: rows.map(function (r) { return +((r.equity_pos || 0) * 100).toFixed(2); }),
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { type: 'dashed', color: '#a9812f' },
            label: { formatter: '合并 ' + avgPos + '%', fontSize: 10, color: '#a9812f' },
            data: [{ yAxis: avgPos }]
          }
        }
      ]
    }, true);
  }

  // 6. 多交易日时间序列
  function renderTimeSeries() {
    var ch = getChart('chartTimeSeries');
    if (!ch) return;
    var metric = state.tsMetric;
    var isPct = metric !== 'aum_end';
    var series = MGRS.map(function (m) {
      var sm = DATA.series.managers[m.id];
      var vals = DATES.map(function (d) {
        var i = sm.dates.indexOf(d);
        if (i < 0 || sm[metric][i] == null) return null;
        return isPct ? +(sm[metric][i] * 100).toFixed(2) : +(sm[metric][i]).toFixed(2);
      });
      return {
        name: m.name,
        type: 'line',
        symbolSize: 7,
        smooth: false,
        lineStyle: { width: 2, color: m.color },
        itemStyle: { color: m.color },
        data: vals
      };
    });

    // 加入合并总组合参考虚线（非规模时）
    if (isPct) {
      var sc = DATA.series.combined;
      series.push({
        name: '合并总组合',
        type: 'line',
        symbolSize: 8,
        lineStyle: { width: 2.5, type: 'dashed', color: isDark() ? '#e6edf3' : '#101418' },
        itemStyle: { color: isDark() ? '#e6edf3' : '#101418' },
        data: sc[metric].map(function (v) { return v == null ? null : +(v * 100).toFixed(2); })
      });
    }

    ch.setOption({
      tooltip: { trigger: 'axis' },
      legend: { type: 'scroll', top: 0, textStyle: { color: gridInk(), fontSize: 11 } },
      grid: { left: 52, right: 24, top: 38, bottom: 28 },
      xAxis: { type: 'category', data: DATES, axisLabel: { color: gridInk(), fontSize: 11 } },
      yAxis: {
        type: 'value',
        axisLabel: { color: gridInk(), fontSize: 11, formatter: isPct ? '{value}%' : '{value}亿' },
        splitLine: { lineStyle: { color: gridLine() } }
      },
      series: series
    }, true);
  }

  // 7. 风险四象限散点图 + 风险柱状图 + 风险表
  function renderRisk() {
    var ch = getChart('chartRiskScatter');
    var s = snap();
    var pts = MGRS.map(function (m) {
      var r = s.managers[m.id];
      if (!r || r.implied_te_ytd == null || r.excess_ytd == null) return null;
      return {
        name: m.name,
        value: [+(r.implied_te_ytd * 100).toFixed(2), +(r.excess_ytd * 100).toFixed(2), +(r.aum_end || 5).toFixed(2), +(r.ir_ytd || 0).toFixed(2)],
        itemStyle: { color: (r.ir_ytd || 0) >= 0 ? upHex() : dnHex(), opacity: 0.85 }
      };
    }).filter(Boolean);

    if (ch) {
      ch.setOption({
        tooltip: {
          formatter: function (p) {
            var d = p.data;
            return '<b>' + d.name + '</b><br>YTD 隐含 TE：' + d.value[0] + '%<br>YTD 超额收益：' + (d.value[1] > 0 ? '+' : '') + d.value[1] + '%<br>YTD IR：' + d.value[3] + '<br>期末规模：' + d.value[2] + ' 亿';
          }
        },
        grid: { left: 54, right: 28, top: 20, bottom: 38 },
        xAxis: {
          type: 'value',
          name: '隐含年化 TE (%)',
          nameLocation: 'middle',
          nameGap: 24,
          nameTextStyle: { color: gridInk(), fontSize: 11 },
          axisLabel: { color: gridInk(), fontSize: 11, formatter: '{value}%' },
          splitLine: { lineStyle: { color: gridLine() } }
        },
        yAxis: {
          type: 'value',
          name: 'YTD 超额 (%)',
          nameTextStyle: { color: gridInk(), fontSize: 11 },
          axisLabel: { color: gridInk(), fontSize: 11, formatter: '{value}%' },
          splitLine: { lineStyle: { color: gridLine() } }
        },
        series: [{
          type: 'scatter',
          symbolSize: function (v) { return Math.max(16, Math.min(44, Math.sqrt(v[2]) * 10)); },
          label: { show: true, position: 'top', formatter: function (p) { return p.data.name; }, fontSize: 11, fontWeight: 600, color: gridInk() },
          data: pts,
          markLine: { silent: true, symbol: 'none', lineStyle: { type: 'dashed', color: '#9aa3ad' }, data: [{ yAxis: 0 }] }
        }]
      }, true);
    }

    renderRiskBar();

    // 风险明细表
    var tb = document.querySelector('#riskTable tbody');
    tb.innerHTML = MGRS.map(function (m) {
      var r = s.managers[m.id];
      var hr = DATA.historical_risk[m.id] || {};
      if (!r) return '';
      return '<tr>' +
        '<td class="l"><b><span class="dot" style="background:' + m.color + '"></span>' + esc(m.name) + '</b></td>' +
        '<td class="l"><span class="tag ' + m.portfolio_key + '">' + esc(m.portfolio_name) + '</span></td>' +
        '<td>' + esc(r.inception_date || '—') + '</td>' +
        '<td class="' + clsSign(r.ir_ytd) + '"><b>' + fmtNum(r.ir_ytd, 2) + '</b></td>' +
        '<td class="' + clsSign(r.ir_itd) + '">' + fmtNum(r.ir_itd, 2) + '</td>' +
        '<td>' + fmtPct(r.implied_te_ytd, 2) + '</td>' +
        '<td>' + fmtPct(r.implied_te_itd, 2) + '</td>' +
        '<td class="down">' + fmtPct(r.max_dd_ytd, 2) + '</td>' +
        '<td class="' + clsSign(r.calmar_ytd) + '">' + fmtNum(r.calmar_ytd, 2) + '</td>' +
        '<td>' + (hr.win_rate != null ? (fmtPct(hr.win_rate, 0) + ' (' + hr.win_days + '/' + hr.obs_days + ')') : '—') + '</td>' +
        '<td>' + (hr.ann_vol != null ? fmtPct(hr.ann_vol, 2) : '<span style="color:var(--ink3);font-size:11px">需≥5日</span>') + '</td>' +
        '<td>' + (hr.sharpe != null ? ('<b>' + fmtNum(hr.sharpe, 2) + '</b>') : '<span style="color:var(--ink3);font-size:11px">需≥5日</span>') + '</td>' +
      '</tr>';
    }).join('');
  }

  function renderRiskBar() {
    var ch = getChart('chartRiskBar');
    if (!ch) return;
    var s = snap();
    var mode = state.riskBar;
    var items = MGRS.map(function (m) {
      var r = s.managers[m.id] || {};
      var hr = DATA.historical_risk[m.id] || {};
      var v = null;
      if (mode === 'ir_ytd') v = r.ir_ytd;
      else if (mode === 'ir_itd') v = r.ir_itd;
      else if (mode === 'implied_te_ytd') v = r.implied_te_ytd != null ? r.implied_te_ytd * 100 : null;
      else if (mode === 'sharpe') v = hr.sharpe;
      return { name: m.name, val: v != null ? +v.toFixed(2) : null };
    });

    if (mode === 'sharpe' && items.every(function (x) { return x.val == null; })) {
      ch.clear();
      ch.setOption({
        title: {
          text: '当前已归档 ' + DATES.length + ' 个交易日\n上传至 ≥5 个交易日后自动激活日频 Sharpe 比率',
          left: 'center', top: 'middle',
          textStyle: { color: gridInk(), fontSize: 13, fontWeight: 500, lineHeight: 22 }
        }
      });
      return;
    }

    items.sort(function (a, b) { return (a.val || -999) - (b.val || -999); });
    var isPct = mode === 'implied_te_ytd';
    ch.setOption({
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 76, right: 44, top: 14, bottom: 26 },
      xAxis: { type: 'value', axisLabel: { color: gridInk(), fontSize: 11, formatter: isPct ? '{value}%' : '{value}' }, splitLine: { lineStyle: { color: gridLine() } } },
      yAxis: { type: 'category', data: items.map(function (x) { return x.name; }), axisLabel: { color: gridInk(), fontSize: 12, fontWeight: 600 } },
      series: [{
        type: 'bar',
        barWidth: 18,
        data: items.map(function (x) {
          var col = isPct ? '#2b5f8a' : ((x.val || 0) >= 0 ? upHex() : dnHex());
          return { value: x.val || 0, itemStyle: { color: col, borderRadius: 4 } };
        }),
        label: { show: true, position: 'right', fontSize: 11, color: gridInk(), formatter: function (p) { return p.value.toFixed(2) + (isPct ? '%' : ''); } }
      }]
    }, true);
  }

  // 8. 申万行业配置 + 9×9 重合度热力图 + 全项目穿透持仓表
  function renderIndChart() {
    var ch = getChart('chartInd');
    if (!ch) return;
    var s = snap();
    var list = state.indMgr === 'all'
      ? s.consolidated_industries.slice(0, 15)
      : ((s.holding_stats[state.indMgr] && s.holding_stats[state.indMgr].industries) || []).slice(0, 15).map(function (x) {
          return { ind: x.ind, mv_m: +(x.mv / 1e6).toFixed(2), weight: x.weight };
        });
    list = list.slice().reverse();

    ch.setOption({
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: function (ps) {
          var it = list[ps[0].dataIndex];
          return '<b>' + it.ind + '</b><br>占 AUM 比重：<b>' + (it.weight * 100).toFixed(2) + '%</b><br>持仓市值：' + fmtNum(it.mv_m, 2) + ' 百万';
        }
      },
      grid: { left: 82, right: 52, top: 10, bottom: 24 },
      xAxis: { type: 'value', axisLabel: { color: gridInk(), fontSize: 11, formatter: '{value}%' }, splitLine: { lineStyle: { color: gridLine() } } },
      yAxis: { type: 'category', data: list.map(function (x) { return x.ind; }), axisLabel: { color: gridInk(), fontSize: 11.5 } },
      series: [{
        type: 'bar',
        barWidth: 16,
        data: list.map(function (x) { return +(x.weight * 100).toFixed(2); }),
        itemStyle: { color: '#2b5f8a', borderRadius: [0, 4, 4, 0] },
        label: { show: true, position: 'right', fontSize: 10.5, color: gridInk(), formatter: '{c}%' }
      }]
    }, true);
  }

  function renderOverlapMatrix() {
    var ch = getChart('chartOverlap');
    if (!ch) return;
    var ov = snap().overlap;
    var names = ov.managers.map(function (id) { return MGR_MAP[id] ? MGR_MAP[id].name : id; });
    var hdata = ov.cells.map(function (c) {
      return { value: [c.j, c.i, +(c.overlap * 100).toFixed(1)], common: c.common_count };
    });

    ch.setOption({
      tooltip: {
        formatter: function (p) {
          var v = p.data.value;
          return '<b>' + names[v[1]] + ' × ' + names[v[0]] + '</b><br>股票权重重合度：<b>' + v[2] + '%</b><br>共同持有股票：<b>' + p.data.common + ' 只</b>';
        }
      },
      grid: { left: 70, right: 16, top: 14, bottom: 56 },
      xAxis: { type: 'category', data: names, axisLabel: { color: gridInk(), fontSize: 10.5, rotate: 28 }, splitArea: { show: true } },
      yAxis: { type: 'category', data: names, axisLabel: { color: gridInk(), fontSize: 10.5 }, splitArea: { show: true } },
      visualMap: {
        min: 0, max: 65, show: false,
        inRange: { color: isDark() ? ['#161b22', '#1d3b58', '#2b5f8a', '#c8322b'] : ['#f6f8fa', '#d4e4f2', '#5b8ec0', '#2b5f8a'] }
      },
      series: [{
        type: 'heatmap',
        data: hdata,
        label: {
          show: true,
          fontSize: 10,
          formatter: function (p) { return p.data.value[0] === p.data.value[1] ? '—' : p.data.value[2] + '%'; },
          color: isDark() ? '#e6edf3' : '#101418'
        }
      }]
    }, true);
  }

  function renderConsFilters() {
    var inds = snap().consolidated_industries.map(function (x) { return x.ind; });
    var sel = document.getElementById('consInd');
    var cur = sel.value;
    sel.innerHTML = '<option value="">全部申万行业 (' + inds.length + ')</option>' + inds.map(function (i) {
      return '<option value="' + esc(i) + '">' + esc(i) + '</option>';
    }).join('');
    sel.value = inds.indexOf(cur) >= 0 ? cur : '';
  }

  function getFilteredCons() {
    var q = (document.getElementById('consSearch').value || '').trim().toLowerCase();
    var ind = document.getElementById('consInd').value;
    var multi = document.getElementById('consMultiOnly').checked;
    return snap().consolidated_holdings.filter(function (h) {
      if (multi && h.holder_count < 2) return false;
      if (ind && h.ind !== ind) return false;
      if (q && h.code.toLowerCase().indexOf(q) < 0 && h.name.toLowerCase().indexOf(q) < 0 && h.ind.toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }

  function renderConsTable() {
    var rows = getFilteredCons();
    document.getElementById('consCount').textContent = '共 ' + rows.length + ' 只标的（展示前 60 大）';
    var tb = document.querySelector('#consTable tbody');
    tb.innerHTML = rows.slice(0, 60).map(function (h) {
      var tags = h.holders.map(function (x) {
        return '<span class="tag" style="margin:1px 3px 1px 0">' + esc(x.name) + ' ' + fmtNum(x.mv_m, 1) + 'M</span>';
      }).join('');
      return '<tr>' +
        '<td class="l num">' + esc(h.code) + '</td>' +
        '<td class="l"><b>' + esc(h.name) + '</b></td>' +
        '<td class="l"><span class="tag">' + esc(h.ind) + '</span></td>' +
        '<td><b>' + fmtNum(h.mv_m, 2) + '</b></td>' +
        '<td>' + fmtPct(h.weight, 2) + '</td>' +
        '<td><span class="tag ' + (h.holder_count >= 4 ? 'buy' : (h.holder_count >= 2 ? 'p1' : '')) + '">' + h.holder_count + ' 家</span></td>' +
        '<td class="l" style="white-space:normal;min-width:220px">' + tags + '</td>' +
        '<td>' + fmtNum(h.price, 2) + '</td>' +
        '<td class="' + clsSign(h.fpnl_m) + '">' + fmtNum(h.fpnl_m, 2, true) + '</td>' +
        '<td class="' + clsSign(h.fpnl_pct) + '">' + fmtPct(h.fpnl_pct, 2, true) + '</td>' +
      '</tr>';
    }).join('');
  }

  // 9. 每日交易明细查询
  function getFilteredTrades() {
    var s = DATA.snapshots[state.trDate];
    if (!s || !s.trades) return [];
    var list = [];
    var mids = state.trMgr === 'all' ? MGRS.map(function (m) { return m.id; }) : [state.trMgr];
    mids.forEach(function (mid) {
      (s.trades[mid] || []).forEach(function (t) { list.push(t); });
    });
    return list.filter(function (t) {
      if (!state.trIncludeMmf && t.is_mmf) return false;
      if (state.trAction && t.action !== state.trAction) return false;
      if (state.trSearch) {
        var q = state.trSearch;
        if (t.code.toLowerCase().indexOf(q) < 0 && t.name.toLowerCase().indexOf(q) < 0 && t.ind.toLowerCase().indexOf(q) < 0 && t.manager_name.toLowerCase().indexOf(q) < 0) return false;
      }
      return true;
    }).sort(function (a, b) { return b.abs_amt_m - a.abs_amt_m; });
  }

  function renderTrades() {
    var s = DATA.snapshots[state.trDate];
    var ts = s ? s.trade_summary : null;

    // 跨管理人洞察
    var insEl = document.getElementById('tradeInsights');
    if (!ts) {
      insEl.innerHTML = '<div class="note-box blue" style="grid-column:1/-1"><b>提示：</b>' + state.trDate + ' 为当前归档的首个交易日，尚无前一日持仓用于比对交易。请切换到后续交易日（如 ' + DATES[DATES.length - 1] + '）或上传前一日 Excel。</div>';
    } else {
      var crossHtml = ts.crossings.length
        ? ts.crossings.map(function (c) {
            var bStr = c.buys.map(function (x) { return x.manager_name + ' ' + x.action + ' +' + fmtNum(Math.abs(x.amt_m), 2) + 'M'; }).join('、');
            var sStr = c.sells.map(function (x) { return x.manager_name + ' ' + x.action + ' -' + fmtNum(Math.abs(x.amt_m), 2) + 'M'; }).join('、');
            return '<div style="margin-top:4px"><b>' + esc(c.code) + ' ' + esc(c.name) + '</b>（' + esc(c.ind) + '）：买方 [' + esc(bStr) + '] vs 卖方 [' + esc(sStr) + ']</div>';
          }).join('')
        : '<div style="margin-top:4px;color:var(--ink3)">当日无跨管理人内部对倒交易。</div>';

      var consHtml = ts.consensus.length
        ? ts.consensus.map(function (c) {
            var aStr = c.actions.map(function (x) { return x.manager_name + ' ' + x.action + ' ' + fmtNum(x.amt_m, 2, true) + 'M'; }).join('、');
            return '<div style="margin-top:4px"><b>' + esc(c.code) + ' ' + esc(c.name) + '</b>（' + (c.side === 'buy' ? '同向买入' : '同向卖出') + '）：' + esc(aStr) + '</div>';
          }).join('')
        : '<div style="margin-top:4px;color:var(--ink3)">当日无多管理人同向共识交易。</div>';

      insEl.innerHTML =
        '<div class="note-box red"><b>内部对倒 / 观点分歧预警（' + ts.crossings.length + ' 只）</b>' + crossHtml + '</div>' +
        '<div class="note-box blue"><b>多管理人同向共识交易（' + ts.consensus.length + ' 只）</b>' + consHtml + '</div>';
    }

    // 管理人买卖柱状图
    var ch = getChart('chartTradeBar');
    if (ch) {
      if (!ts) {
        ch.clear();
      } else {
        var buys = [], sells = [], nets = [];
        MGRS.forEach(function (m) {
          var trs = (s.trades[m.id] || []).filter(function (t) { return state.trIncludeMmf || !t.is_mmf; });
          var b = 0, sl = 0;
          trs.forEach(function (t) { if (t.side === 'buy') b += Math.abs(t.est_amt_m); else sl += Math.abs(t.est_amt_m); });
          buys.push(+b.toFixed(2));
          sells.push(+(-sl).toFixed(2));
          nets.push(+(b - sl).toFixed(2));
        });
        ch.setOption({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
          legend: { top: 0, textStyle: { color: gridInk(), fontSize: 11 } },
          grid: { left: 52, right: 20, top: 30, bottom: 28 },
          xAxis: { type: 'category', data: MGRS.map(function (m) { return m.name; }), axisLabel: { color: gridInk(), fontSize: 11 } },
          yAxis: { type: 'value', name: '百万元', nameTextStyle: { color: gridInk(), fontSize: 10 }, axisLabel: { color: gridInk(), fontSize: 11 }, splitLine: { lineStyle: { color: gridLine() } } },
          series: [
            { name: '买入额', type: 'bar', stack: 'tr', barWidth: 20, itemStyle: { color: upHex() }, data: buys },
            { name: '卖出额', type: 'bar', stack: 'tr', barWidth: 20, itemStyle: { color: dnHex() }, data: sells },
            { name: '净买入', type: 'line', symbolSize: 7, lineStyle: { width: 2, color: '#2b5f8a' }, itemStyle: { color: '#2b5f8a' }, data: nets }
          ]
        }, true);
      }
    }

    // 交易明细表
    var rows = getFilteredTrades();
    var totB = 0, totS = 0;
    rows.forEach(function (r) { if (r.side === 'buy') totB += r.abs_amt_m; else totS += r.abs_amt_m; });
    document.getElementById('tradeMeta').innerHTML = ts
      ? ('比对区间：<b>' + ts.prev_date + ' → ' + state.trDate + '</b> · 匹配 <b>' + rows.length + '</b> 笔交易 · 买入 <b class="up">' + fmtNum(totB, 2) + 'M</b> / 卖出 <b class="down">' + fmtNum(totS, 2) + 'M</b> · 净买入 <b class="' + clsSign(totB - totS) + '">' + fmtNum(totB - totS, 2, true) + 'M</b>')
      : '暂无可比对交易记录';

    var tb = document.querySelector('#tradeTable tbody');
    if (!rows.length) {
      tb.innerHTML = '<tr><td colspan="12" style="text-align:center;color:var(--ink3);padding:22px">所选管理人在该日期无符合条件的交易记录。</td></tr>';
      return;
    }
    tb.innerHTML = rows.map(function (r) {
      var badgeCls = r.action === '新建仓' ? 'newpos' : (r.action === '清仓' ? 'clearpos' : (r.side === 'buy' ? 'buy' : 'sell'));
      return '<tr>' +
        '<td class="l"><b>' + esc(r.manager_name) + '</b> <span class="tag" style="font-size:9.5px">' + esc(r.portfolio_name) + '</span></td>' +
        '<td class="l"><span class="tag ' + badgeCls + '">' + esc(r.action) + '</span></td>' +
        '<td class="l num">' + esc(r.code) + '</td>' +
        '<td class="l"><b>' + esc(r.name) + '</b></td>' +
        '<td class="l"><span class="tag">' + esc(r.ind) + '</span></td>' +
        '<td>' + fmtInt(r.qty_prev) + '</td>' +
        '<td>' + fmtInt(r.qty_curr) + '</td>' +
        '<td class="' + clsSign(r.qty_diff) + '"><b>' + fmtInt(r.qty_diff, true) + '</b></td>' +
        '<td>' + fmtNum(r.est_price, 2) + '</td>' +
        '<td class="' + clsSign(r.est_amt_m) + '"><b>' + fmtNum(r.est_amt_m, 2, true) + '</b></td>' +
        '<td class="' + clsSign(r.weight_chg) + '">' + fmtPct(r.weight_chg, 2, true) + '</td>' +
        '<td class="' + clsSign(r.cost_diff_m) + '">' + fmtNum(r.cost_diff_m, 2, true) + '</td>' +
      '</tr>';
    }).join('');
  }

  // 10. 单管理人深度透视
  function renderDeepDive() {
    var chips = document.getElementById('mgrChips');
    chips.innerHTML = MGRS.map(function (m) {
      var on = m.id === state.deepMgr ? ' on' : '';
      return '<button class="chip' + on + '" data-id="' + m.id + '"><i style="background:' + m.color + '"></i>' + esc(m.name) + ' <span style="opacity:.7;font-size:10.5px">' + m.portfolio_name + '</span></button>';
    }).join('');
    chips.querySelectorAll('.chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.deepMgr = btn.getAttribute('data-id');
        renderDeepDive();
      });
    });

    var s = snap();
    var m = s.managers[state.deepMgr];
    var st = s.holding_stats[state.deepMgr];
    var items = (s.holdings[state.deepMgr] || []).filter(function (it) {
      if (!state.mgrShowMmf && it.is_mmf) return false;
      if (state.mgrSearch) {
        var q = state.mgrSearch;
        if (it.code.toLowerCase().indexOf(q) < 0 && it.name.toLowerCase().indexOf(q) < 0 && it.ind.toLowerCase().indexOf(q) < 0) return false;
      }
      return true;
    });

    if (m && st) {
      document.getElementById('mgrKpis').innerHTML = [
        { l: '期末规模 / 仓位', v: fmtNum(m.aum_end, 2) + '亿 · ' + fmtPct(m.equity_pos, 1) },
        { l: '持股数量 / 货基', v: st.stock_count + ' 只 / ' + st.mmf_count + ' 只' },
        { l: '前5大 / 前10大集中度', v: fmtPct(st.cr5, 1) + ' / ' + fmtPct(st.cr10, 1) },
        { l: '第一大重仓 / HHI', v: fmtPct(st.cr1, 2) + ' / ' + fmtNum(st.hhi, 0) },
        { l: '股票持仓浮盈亏', v: '<span class="' + clsSign(st.eq_fpnl_m) + '">' + fmtNum(st.eq_fpnl_m, 2, true) + 'M (' + fmtPct(st.eq_fpnl_pct, 2, true) + ')</span>' },
        { l: '当日超额 / YTD超额', v: '<span class="' + clsSign(m.excess_day) + '">' + fmtPct(m.excess_day, 2, true) + '</span> / <span class="' + clsSign(m.excess_ytd) + '">' + fmtPct(m.excess_ytd, 2, true) + '</span>' }
      ].map(function (k) {
        return '<div class="k"><div class="l">' + k.l + '</div><div class="v">' + k.v + '</div></div>';
      }).join('');
    }

    document.getElementById('mgrHoldCount').textContent = '共 ' + items.length + ' 条持仓记录';
    document.querySelector('#mgrHoldTable tbody').innerHTML = items.map(function (it) {
      return '<tr>' +
        '<td class="l num">' + esc(it.code) + '</td>' +
        '<td class="l"><b>' + esc(it.name) + '</b></td>' +
        '<td class="l"><span class="tag">' + esc(it.ind) + '</span></td>' +
        '<td>' + fmtInt(it.qty) + '</td>' +
        '<td><b>' + fmtNum(it.mv / 1e6, 2) + '</b></td>' +
        '<td>' + fmtPct(it.weight, 2) + '</td>' +
        '<td>' + fmtNum(it.cost_px, 2) + '</td>' +
        '<td>' + fmtNum(it.price, 2) + '</td>' +
        '<td>' + fmtNum(it.impair / 1e6, 2) + '</td>' +
        '<td class="' + clsSign(it.fpnl) + '">' + fmtNum(it.fpnl / 1e6, 2, true) + '</td>' +
        '<td class="' + clsSign(it.fpnl_pct) + '">' + fmtPct(it.fpnl_pct, 2, true) + '</td>' +
      '</tr>';
    }).join('');
  }

  // CSV 导出工具
  function downloadCsv(filename, headers, rows) {
    var bom = '\uFEFF';
    var lines = [headers.join(',')].concat(rows.map(function (r) {
      return r.map(function (v) {
        var s = String(v == null ? '' : v);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }));
    var blob = new Blob([bom + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  }

  function exportConsCsv() {
    var rows = getFilteredCons();
    downloadCsv('mom_consolidated_holdings_' + state.date + '.csv',
      ['代码', '证券名称', '申万行业', '合并市值(百万)', '占总AUM%', '持有家数', '持有管理人', '收市价', '合并浮盈亏(百万)', '浮盈亏率%'],
      rows.map(function (h) {
        return [h.code, h.name, h.ind, h.mv_m, (h.weight * 100).toFixed(2), h.holder_count,
          h.holders.map(function (x) { return x.name + ':' + x.mv_m + 'M'; }).join('; '),
          h.price, h.fpnl_m, (h.fpnl_pct * 100).toFixed(2)];
      }));
  }

  function exportTradeCsv() {
    var rows = getFilteredTrades();
    downloadCsv('mom_trades_' + state.trDate + '_' + state.trMgr + '.csv',
      ['日期', '管理人', '组合', '操作', '代码', '证券名称', '申万行业', '前日股数', '当日股数', '变动股数', '估算成交价', '估算成交额(百万)', '占AUM变动%', '成本变动(百万)'],
      rows.map(function (r) {
        return [r.date, r.manager_name, r.portfolio_name, r.action, r.code, r.name, r.ind,
          r.qty_prev, r.qty_curr, r.qty_diff, r.est_price, r.est_amt_m, (r.weight_chg * 100).toFixed(3), r.cost_diff_m];
      }));
  }

  function exportMgrCsv() {
    var m = MGR_MAP[state.deepMgr];
    var items = snap().holdings[state.deepMgr] || [];
    downloadCsv('mom_holdings_' + (m ? m.name : state.deepMgr) + '_' + state.date + '.csv',
      ['代码', '证券名称', '申万行业', '持仓数量', '市值(百万)', '占AUM%', '成本单价', '收市价', '减值准备(百万)', '浮动盈亏(百万)', '浮动盈亏率%'],
      items.map(function (it) {
        return [it.code, it.name, it.ind, it.qty, (it.mv / 1e6).toFixed(3), (it.weight * 100).toFixed(2),
          it.cost_px, it.price, (it.impair / 1e6).toFixed(3), (it.fpnl / 1e6).toFixed(3), (it.fpnl_pct * 100).toFixed(2)];
      }));
  }

  function renderAll() {
    renderHero();
    renderPerfTable();
    renderExcessBar();
    renderAumPos();
    renderTimeSeries();
    renderRisk();
    renderIndChart();
    renderOverlapMatrix();
    renderConsFilters();
    renderConsTable();
    renderTrades();
    renderDeepDive();
  }

  initControls();
  renderAll();
})();
