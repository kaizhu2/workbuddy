/* ============================================================
   汽车行业投资研究终端 · 新增投研核心视图
   包含：
     1. strategy  —— 投资策略（行业周期时钟 + 四大结论 + 21家全标的5维评分与研报卡）
     2. policy    —— 政策与壁垒（国内法规生效时间轴 + 海外12大市场限制 + 车企政策冲击矩阵）
     3. costCycle —— 成本与盈利（碳酸锂/铝/铜期货 + 电芯均价 + BOM试算器 + 行业利润率 + 单车经济性/净现金）
   ============================================================ */
window.AUTO_RESEARCH_VIEWS = (function () {
  var UP = '#12874a';    /* 港股习惯：涨/利好=绿 */
  var DN = '#c8362b';    /* 跌/利空=红 */
  var BL = '#2b5f8a';
  var GD = '#b07d1e';
  var PU = '#635398';
  var GY = '#6b7580';

  function fx(n, d) {
    if (n == null || isNaN(n)) return '—';
    return Number(n).toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function pct(n, d) {
    if (n == null || isNaN(n)) return '—';
    var v = Number(n);
    return (v > 0 ? '+' : '') + v.toFixed(d == null ? 1 : d) + '%';
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function mktTag(m) {
    if (m === 'A') return 'A股';
    if (m === 'HK') return '港股';
    if (m === 'SEG') return '分部';
    return m || '';
  }
  function rBadge(rating, cls) {
    return '<span class="ar-rbadge ar-r-' + (cls || 'hold') + '">' + esc(rating || '中性') + '</span>';
  }
  function scoreBar(v) {
    var c = v >= 74 ? UP : (v >= 63 ? '#2c8c64' : (v >= 50 ? GD : DN));
    return '<div class="ar-sbar"><span class="ar-snum" style="color:' + c + '">' + fx(v, 1) + '</span>'
      + '<i class="ar-strack"><em style="width:' + Math.max(4, Math.min(100, v || 0)) + '%;background:' + c + '"></em></i></div>';
  }
  function ecBox(id, title, sub, note, h) {
    return '<div class="card">'
      + '<div class="card-hd"><div><div class="card-t">' + title + '</div>'
      + (sub ? '<div class="card-sub">' + sub + '</div>' : '')
      + '</div><button type="button" class="csvbtn" title="导出本图数据为 CSV">CSV</button></div>'
      + '<div class="ec-box" id="ec-' + id + '" style="height:' + (h || 320) + 'px"></div>'
      + (note ? '<div class="card-note">' + note + '</div>' : '')
      + '</div>';
  }

  /* ============================================================
     1. 投资策略页（strategy）
     ============================================================ */
  function strategyAdapter() {
    var D = window.STRATEGY_DATA;
    if (!D || !D.clock || !D.stocks) return null;
    return {
      custom: true,
      count: D.stocks.length,
      range: D.meta.asof,
      updated: D.meta.generated_at,
      summary: '行业总分 ' + D.clock.total_score + ' · 覆盖 ' + D.stocks.length + ' 家标的'
    };
  }

  function strategyView() {
    var D = window.STRATEGY_DATA;
    if (!D || !D.clock || !D.stocks) return '<p>策略数据未生成。</p>';
    var C = D.clock, M = D.meta, S = D.stocks;
    var cnt = M.counts || {};

    /* 注册两张顶图：行业 6 维周期时钟雷达图 + 21 家标的评分 vs 估值/赔率气泡图 */
    if (window.EC) {
      EC.reg('st-clock', function () {
        var dims = C.dims || [];
        return {
          animationDuration: 600,
          tooltip: EC.tipItem(function () {
            return '<b>行业 ' + dims.length + ' 维景气周期时钟（总分 ' + fx(C.total_score, 1) + '）</b><br>' +
              dims.map(function (d) {
                return d.name + '：<b>' + fx(d.score, 1) + '</b>（' + d.signal + '）';
              }).join('<br>');
          }),
          radar: {
            radius: '58%',
            center: ['50%', '52%'],
            indicator: dims.map(function (d) { return { name: d.name + '\n' + fx(d.score, 0), max: 100 }; }),
            axisName: { color: '#3d4750', fontSize: 10.5, lineHeight: 14 },
            splitArea: { areaStyle: { color: ['#fafbfd', '#f3f6fa'] } },
            splitLine: { lineStyle: { color: '#e3e6ea' } },
            axisLine: { lineStyle: { color: '#dce2e8' } }
          },
          series: [{
            type: 'radar',
            data: [
              {
                value: dims.map(function (d) { return d.score; }),
                name: '当前汽车行业',
                symbol: 'circle', symbolSize: 5,
                lineStyle: { width: 2.4, color: BL },
                itemStyle: { color: BL },
                areaStyle: { color: 'rgba(43,95,138,.18)' }
              },
              {
                value: dims.map(function () { return 55; }),
                name: '中性基准线 (55)',
                symbol: 'none',
                lineStyle: { width: 1.2, type: 'dashed', color: '#9aa3ad' },
                itemStyle: { color: '#9aa3ad' }
              }
            ]
          }]
        };
      }, [['维度', '得分', '状态', '关键指标']].concat(
        (C.dims || []).map(function (d) { return [d.name, d.score, d.signal, d.metric]; })
      ), 'auto-cycle-clock.csv');

      EC.reg('st-bubble', function () {
        var cMap = { buy: UP, outperform: '#2f9569', hold: GD, avoid: DN };
        var groups = [
          { key: 'buy', name: '买入' },
          { key: 'outperform', name: '增持' },
          { key: 'hold', name: '中性' },
          { key: 'avoid', name: '回避' }
        ];
        var series = groups.map(function (g) {
          var pts = S.filter(function (r) { return r.r_cls === g.key; }).map(function (r) {
            var mcap = r.mcap || 250;
            var sz = Math.max(13, Math.min(44, Math.sqrt(mcap) * 0.55));
            return {
              name: r.co + '(' + mktTag(r.mkt) + ')',
              value: [r.s5, r.score, mcap],
              symbolSize: sz,
              raw: r
            };
          });
          return {
            name: g.name, type: 'scatter', data: pts,
            itemStyle: { color: cMap[g.key], opacity: 0.84, borderColor: '#fff', borderWidth: 1.5 },
            labelLayout: { hideOverlap: true },
            label: {
              show: true, position: 'top', fontSize: 10, color: '#2b3440',
              formatter: function (p) {
                var r = p.data.raw;
                return r.co.replace('（汽车分部）', '').replace('-W', '').replace('-SW', '') + (r.mkt === 'HK' && (r.co === '长城汽车' || r.co === '广汽集团' || r.co === '比亚迪股份') ? '(H)' : '');
              }
            }
          };
        });
        return {
          animationDuration: 600,
          legend: EC.legend(['买入', '增持', '中性', '回避']),
          grid: { left: 48, right: 24, top: 38, bottom: 42 },
          tooltip: EC.tipItem(function (p) {
            var r = p.data.raw;
            return '<b>' + r.co + '</b> (' + r.code + ' · ' + mktTag(r.mkt) + ') ' + rBadge(r.rating, r.r_cls)
              + '<br>综合评分 <b>' + fx(r.score, 1) + '</b> ｜ 估值赔率分 <b>' + fx(r.s5, 1) + '</b>'
              + '<br>2027E PE：' + (r.pe27 != null ? fx(r.pe27, 1) + '×' : '—')
              + ' ｜ 目标价空间：' + (r.upside != null ? pct(r.upside, 1) : '—')
              + '<br>净现金：' + (r.net_cash != null ? fx(r.net_cash, 0) + ' 亿' : '—')
              + ' ｜ ROE：' + (r.roe != null ? fx(r.roe, 1) + '%' : '—')
              + '<br><span style="color:#6b7580">' + esc(r.role) + '</span>';
          }),
          xAxis: EC.ax({
            type: 'value', name: '估值性价比与赔率分（越高越具赔率）', nameLocation: 'middle', nameGap: 26,
            min: 15, max: 100
          }),
          yAxis: EC.ax({
            type: 'value', name: '综合投研评分', min: 25, max: 95
          }),
          series: series.concat([{
            type: 'line', silent: true, symbol: 'none', data: [],
            markLine: {
              silent: true, symbol: 'none',
              lineStyle: { type: 'dashed', color: '#c4ccd6', width: 1 },
              label: { fontSize: 10, color: '#8a94a0' },
              data: [
                { yAxis: 74, name: '买入线(74)' },
                { yAxis: 63, name: '增持线(63)' },
                { xAxis: 65, name: '高赔率区' }
              ]
            }
          }])
        };
      }, [['公司', '代码', '市场', '评级', '综合分', '估值赔率分', '27E PE', '目标价空间%']].concat(
        S.map(function (r) { return [r.co, r.code, mktTag(r.mkt), r.rating, r.score, r.s5, r.pe27 == null ? '' : r.pe27, r.upside == null ? '' : r.upside]; })
      ), 'auto-strategy-matrix.csv');
    }

    var scoreCls = C.total_score >= 65 ? UP : (C.total_score >= 50 ? GD : DN);
    var hero = '<div class="ar-hero">'
      + '<div class="ar-hero-top">'
      +   '<div class="ar-score-dial" style="border-color:' + scoreCls + '">'
      +     '<div class="ar-dial-lbl">行业景气总分</div>'
      +     '<div class="ar-dial-val" style="color:' + scoreCls + '">' + fx(C.total_score, 1) + '<span>/100</span></div>'
      +   '</div>'
      +   '<div class="ar-hero-main">'
      +     '<div class="ar-hero-kicker">当前汽车行业总体投资定调 · 截至 ' + esc(M.asof) + '</div>'
      +     '<div class="ar-hero-stance">' + esc(C.stance) + '</div>'
      +     '<div class="ar-hero-sub">周期位置：<b>' + esc(C.cycle_phase) + '</b></div>'
      +     '<div class="ar-hero-pills">'
      +       '<span class="ar-pill ar-r-buy">买入 <b>' + (cnt['买入'] || 0) + '</b></span>'
      +       '<span class="ar-pill ar-r-outperform">增持 <b>' + (cnt['增持'] || 0) + '</b></span>'
      +       '<span class="ar-pill ar-r-hold">中性 <b>' + (cnt['中性'] || 0) + '</b></span>'
      +       '<span class="ar-pill ar-r-avoid">回避 <b>' + (cnt['回避'] || 0) + '</b></span>'
      +       '<span class="ar-pill-muted">全池覆盖 ' + M.n_stocks + ' 只标的 · 8维行业时钟 + 6维个股评分</span>'
      +     '</div>'
      +   '</div>'
      + '</div>'
      + '<div class="ar-concl-grid">'
      + (C.conclusions || []).map(function (x) {
          return '<div class="ar-concl-card">'
            + '<div class="ar-concl-hd"><span class="mv-tag ' + (x.cls || '') + '">' + esc(x.tag) + '</span><b>' + esc(x.title) + '</b></div>'
            + '<p>' + x.body + '</p></div>';
        }).join('')
      + '</div>'
      + '</div>';

    /* 6 维因子速览条 */
    var dimStrip = '<div class="ar-dim-grid">'
      + (C.dims || []).map(function (d) {
          var dc = d.score >= 68 ? UP : (d.score >= 45 ? GD : DN);
          return '<div class="ar-dim-card">'
            + '<div class="ar-dim-top"><span>' + esc(d.name) + '</span><b style="color:' + dc + '">' + fx(d.score, 1) + '</b></div>'
            + '<div class="ar-dim-sig" style="color:' + dc + '">' + esc(d.signal) + ' · ' + esc(d.metric) + '</div>'
            + '<p>' + esc(d.note) + '</p>'
            + '</div>';
        }).join('')
      + '</div>';

    var chartsHtml = '<div class="charts">'
      + ecBox('st-clock', '汽车行业 ' + (C.dims || []).length + ' 维景气周期时钟', '联动全站需求/库存/价格电池/政策/海关出海/盈利/全球估值/筹码资金（55 分为中性线）',
          '国内需求(-22%)、VIA(68.2%)与盈利底(3.2%)压制贝塔，但海关出口破千万量价齐升、全球估值错杀与5年底部筹码构成清晰结构性重估机会。', 350)
      + ecBox('st-bubble', '核心标的「综合评分 × 估值赔率」气泡矩阵', '气泡大小=人民币市值 · 右上象限为「高基本面+高赔率」黄金区',
          '港股龙头（零跑09863 / 长城H 02333 / 吉利00175 / 比亚迪H 01211）集中位于右上黄金区；高A/H溢价A股与负毛利合资股位于左下。', 350)
      + '</div>';

    /* 21 只个股交互筛选 + 评级总表 + 个股深度研报卡 */
    var stockSection = '<div class="ar-panel" id="st-table-panel">'
      + '<div class="ar-panel-hd">'
      +   '<div><h2>全覆盖整车标的 · 6维量化评分与投资建议矩阵（' + S.length + ' 家）</h2>'
      +   '<div class="ar-panel-sub">点击任意行展开<b>个股深度研报卡</b>（6维雷达图含筹码/5年分位/空头 + 核心逻辑 + 催化剂 + 风险证伪红线 + 具体操作策略）；点击表头可排序</div></div>'
      +   '<div class="ar-filters" id="st-filters">'
      +     '<button type="button" class="ar-flt on" data-f="all">全部 (' + S.length + ')</button>'
      +     '<button type="button" class="ar-flt" data-f="buy">买入 (' + (cnt['买入'] || 0) + ')</button>'
      +     '<button type="button" class="ar-flt" data-f="outperform">增持 (' + (cnt['增持'] || 0) + ')</button>'
      +     '<button type="button" class="ar-flt" data-f="hold">中性 (' + (cnt['中性'] || 0) + ')</button>'
      +     '<button type="button" class="ar-flt" data-f="avoid">回避 (' + (cnt['回避'] || 0) + ')</button>'
      +     '<button type="button" class="ar-flt" data-f="HK">仅港股</button>'
      +     '<button type="button" class="ar-flt" data-f="A">仅A股</button>'
      +   '</div>'
      + '</div>'
      + '<div id="st-detail-card" class="ar-detail"></div>'
      + '<div class="tbl-wrap ar-tbl-wrap"><table id="st-rating-tbl"><thead><tr>'
      +   '<th class="rowh eq-sortable" data-si="0">评级<span class="arw"></span></th>'
      +   '<th class="rowh eq-sortable" data-si="1">公司与定位<span class="arw"></span></th>'
      +   '<th class="eq-sortable" data-si="2">市场/代码<span class="arw"></span></th>'
      +   '<th class="eq-sortable" data-si="3">综合分<span class="arw">▼</span></th>'
      +   '<th class="eq-sortable" data-si="4">销量<span class="u">22%</span><span class="arw"></span></th>'
      +   '<th class="eq-sortable" data-si="5">盈利<span class="u">22%</span><span class="arw"></span></th>'
      +   '<th class="eq-sortable" data-si="6">现金<span class="u">18%</span><span class="arw"></span></th>'
      +   '<th class="eq-sortable" data-si="7">出海政<span class="u">14%</span><span class="arw"></span></th>'
      +   '<th class="eq-sortable" data-si="8">估值<span class="u">14%</span><span class="arw"></span></th>'
      +   '<th class="eq-sortable" data-si="9">筹码<span class="u">10%</span><span class="arw"></span></th>'
      +   '<th class="eq-sortable" data-si="10">一致目标/空间<span class="arw"></span></th>'
      +   '<th class="eq-sortable" data-si="11">27E PE<span class="u">×</span><span class="arw"></span></th>'
      +   '<th class="eq-sortable" data-si="12">5年分位<span class="u">%</span><span class="arw"></span></th>'
      +   '<th class="eq-sortable" data-si="13">空头SI%<span class="u">港股</span><span class="arw"></span></th>'
      +   '<th class="eq-sortable" data-si="14">净现金<span class="u">亿元</span><span class="arw"></span></th>'
      +   '<th class="eq-sortable" data-si="15">A/H溢价<span class="u">%</span><span class="arw"></span></th>'
      +   '<th style="text-align:left;min-width:210px">操作建议</th>'
      + '</tr></thead><tbody>'
      + S.map(function (r, idx) {
          var upHtml = r.target_px != null
            ? fx(r.target_px, 2) + (r.upside != null ? ' <span class="' + (r.upside >= 0 ? 'up' : 'down') + '">(' + pct(r.upside, 0) + ')</span>' : '')
            : '—';
          var ahHtml = r.ah_prem != null
            ? '<span class="' + (r.mkt === 'A' ? 'down' : 'up') + '">+' + fx(r.ah_prem, 0) + '%</span>'
            : '—';
          return '<tr class="ar-srow' + (idx === 0 ? ' sel' : '') + '" data-code="' + esc(r.code) + '" data-r="' + r.r_cls + '" data-m="' + r.mkt + '">'
            + '<td class="rowh">' + rBadge(r.rating, r.r_cls) + '</td>'
            + '<td class="rowh"><div class="ar-co-nm"><b>' + esc(r.co) + '</b></div><div class="ar-co-role">' + esc(r.role) + '</div></td>'
            + '<td style="text-align:left"><span class="eq-mkt-tag">' + mktTag(r.mkt) + '</span> ' + esc(r.code) + '</td>'
            + '<td data-val="' + r.score + '">' + scoreBar(r.score) + '</td>'
            + '<td>' + fx(r.s1, 0) + '</td>'
            + '<td>' + fx(r.s2, 0) + '</td>'
            + '<td>' + fx(r.s3, 0) + '</td>'
            + '<td>' + fx(r.s4, 0) + '</td>'
            + '<td>' + fx(r.s5, 0) + '</td>'
            + '<td>' + fx(r.s6 != null ? r.s6 : 55, 0) + '</td>'
            + '<td data-val="' + (r.upside != null ? r.upside : -999) + '">' + upHtml + '</td>'
            + '<td>' + (r.pe27 != null ? fx(r.pe27, 1) : '—') + '</td>'
            + '<td class="' + (r.pct_5y != null && r.pct_5y <= 25 ? 'up' : '') + '">' + (r.pct_5y != null ? fx(r.pct_5y, 0) + '%' : '—') + '</td>'
            + '<td class="' + (r.si_pct != null && r.si_pct >= 7 ? 'down' : '') + '">' + (r.si_pct != null ? fx(r.si_pct, 1) + '%' : '—') + '</td>'
            + '<td class="' + (r.net_cash != null ? (r.net_cash >= 0 ? 'up' : 'down') : '') + '">' + (r.net_cash != null ? fx(r.net_cash, 0) : '—') + '</td>'
            + '<td>' + ahHtml + '</td>'
            + '<td class="ar-act-cell">' + esc(r.action) + '</td>'
            + '</tr>';
        }).join('')
      + '</tbody></table></div>'
      + '<div class="ar-meth-box"><b>评分权重与可复算说明：</b>'
      + Object.keys(M.weights || {}).map(function (k) {
          var w = M.weights[k];
          return w.name + ' <b>' + w.w + '%</b>（' + w.desc + '）';
        }).join('；')
      + '。<br>' + esc(M.disclaimer) + '</div>'
      + '</div>';

    return hero + dimStrip + chartsHtml + stockSection;
  }

  var _radarChart = null;
  function initStrategy() {
    var D = window.STRATEGY_DATA;
    if (!D || !D.stocks || !D.stocks.length) return;
    var S = D.stocks;
    var byCode = {};
    S.forEach(function (r) { byCode[r.code] = r; });
    var avg = [0, 0, 0, 0, 0, 0];
    S.forEach(function (r) { avg[0] += r.s1; avg[1] += r.s2; avg[2] += r.s3; avg[3] += r.s4; avg[4] += r.s5; avg[5] += (r.s6 != null ? r.s6 : 55); });
    avg = avg.map(function (x) { return +(x / S.length).toFixed(1); });

    function showDetail(code) {
      var r = byCode[code] || S[0];
      var box = document.getElementById('st-detail-card');
      if (!box || !r) return;
      var kpis = [
        ['现价 / 目标价', (r.px != null ? fx(r.px, 2) : '—') + ' / ' + (r.target_px != null ? fx(r.target_px, 2) : '—'),
          r.upside != null ? ('隐含空间 ' + pct(r.upside, 1) + (r.rec_n ? ' · ' + r.rec_n + '家机构' : '')) : '无机构目标价'],
        ['26E / 27E PE', (r.pe26 != null ? fx(r.pe26, 1) + '×' : '—') + ' / ' + (r.pe27 != null ? fx(r.pe27, 1) + '×' : '—'),
          'PS ' + (r.ps != null ? fx(r.ps, 2) + '×' : '—') + ' · 5年分位 ' + (r.pct_5y != null ? fx(r.pct_5y, 0) + '%' : '—')],
        ['毛利率 / ROE', (r.gm != null ? fx(r.gm, 1) + '%' : '—') + ' / ' + (r.roe != null ? fx(r.roe, 1) + '%' : '—'),
          '净利率 ' + (r.nm != null ? fx(r.nm, 1) + '%' : '—') + ' · 营收 ' + (r.rev_g != null ? pct(r.rev_g, 1) : '—')],
        ['净现金 / 筹码信号', (r.net_cash != null ? fx(r.net_cash, 0) + ' 亿' : '—') + (r.si_pct != null ? ' · SI ' + fx(r.si_pct, 1) + '%' : ''),
          (r.sb_net_10d != null ? '南向10日 ' + (r.sb_net_10d >= 0 ? '+' : '') + fx(r.sb_net_10d, 1) + '亿' : 'FCF ' + (r.fcf != null ? fx(r.fcf, 0) + '亿' : '—'))
          + (r.ah_prem != null ? ' · AH+' + fx(r.ah_prem, 0) + '%' : '')]
      ];
      box.innerHTML = ''
        + '<div class="ar-det-hd">'
        +   '<div class="ar-det-title">' + rBadge(r.rating, r.r_cls) + ' <b>' + esc(r.co) + '</b> <code>' + esc(r.code) + '</code> <span class="eq-mkt-tag">' + mktTag(r.mkt) + '</span> <span class="ar-det-role">' + esc(r.role) + '</span></div>'
        +   '<div class="ar-det-score">综合评分 <b>' + fx(r.score, 1) + '</b> / 100</div>'
        + '</div>'
        + '<div class="ar-det-body">'
        +   '<div class="ar-det-left"><div id="st-det-radar" style="width:100%;height:252px"></div></div>'
        +   '<div class="ar-det-right">'
        +     '<div class="ar-det-kpis">' + kpis.map(function (k) {
                return '<div><span>' + k[0] + '</span><b>' + k[1] + '</b><i>' + k[2] + '</i></div>';
              }).join('') + '</div>'
        +     '<div class="ar-det-notes">'
        +       '<p><span class="ar-nt">核心投资逻辑</span>' + esc(r.thesis) + '</p>'
        +       '<p><span class="ar-nt good">核心催化剂</span>' + esc(r.catalysts) + '</p>'
        +       '<p><span class="ar-nt bad">风险与证伪红线</span>' + esc(r.risks) + '</p>'
        +       '<p><span class="ar-nt act">操作策略建议</span><b>' + esc(r.action) + '</b></p>'
        +     '</div>'
        +   '</div>'
        + '</div>';

      if (window.echarts) {
        var el = document.getElementById('st-det-radar');
        if (_radarChart) { try { _radarChart.dispose(); } catch (_) {} _radarChart = null; }
        if (el) {
          _radarChart = echarts.init(el, null, { renderer: 'canvas' });
          if (window.EC && EC.track) EC.track(_radarChart);
          var rc = r.r_cls === 'buy' ? UP : (r.r_cls === 'outperform' ? '#2f9569' : (r.r_cls === 'avoid' ? DN : GD));
          _radarChart.setOption({
            animationDuration: 350,
            legend: { bottom: 0, itemWidth: 12, itemHeight: 2, textStyle: { fontSize: 10, color: GY }, data: [r.co, '板块均值'] },
            radar: {
              radius: '50%', center: ['50%', '50%'],
              indicator: [
                { name: '销量动能\n' + fx(r.s1, 0), max: 100 },
                { name: '盈利质量\n' + fx(r.s2, 0), max: 100 },
                { name: '现金安全\n' + fx(r.s3, 0), max: 100 },
                { name: '出海政策\n' + fx(r.s4, 0), max: 100 },
                { name: '估值对标\n' + fx(r.s5, 0), max: 100 },
                { name: '筹码分位\n' + fx(r.s6 != null ? r.s6 : 55, 0), max: 100 }
              ],
              axisName: { color: '#3d4750', fontSize: 10, lineHeight: 13 },
              splitArea: { areaStyle: { color: ['#fff', '#f6f8fb'] } }
            },
            series: [{
              type: 'radar',
              data: [
                { value: [r.s1, r.s2, r.s3, r.s4, r.s5, r.s6 != null ? r.s6 : 55], name: r.co, symbolSize: 5,
                  lineStyle: { width: 2.2, color: rc }, itemStyle: { color: rc }, areaStyle: { color: rc, opacity: 0.16 } },
                { value: avg, name: '板块均值', symbol: 'none',
                  lineStyle: { width: 1.2, type: 'dashed', color: '#9aa3ad' }, itemStyle: { color: '#9aa3ad' } }
              ]
            }]
          });
        }
      }
    }

    showDetail(S[0].code);

    var tbl = document.getElementById('st-rating-tbl');
    if (tbl) {
      tbl.querySelectorAll('tbody tr.ar-srow').forEach(function (tr) {
        tr.addEventListener('click', function () {
          tbl.querySelectorAll('tbody tr.ar-srow').forEach(function (x) { x.classList.remove('sel'); });
          tr.classList.add('sel');
          showDetail(tr.getAttribute('data-code'));
          var card = document.getElementById('st-detail-card');
          if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      });

      /* 表头排序 */
      tbl.querySelectorAll('th.eq-sortable').forEach(function (th) {
        var si = +th.getAttribute('data-si');
        th.addEventListener('click', function () {
          var tbody = tbl.querySelector('tbody');
          var asc = th.getAttribute('data-dir') !== 'asc';
          tbl.querySelectorAll('th.eq-sortable').forEach(function (x) {
            x.removeAttribute('data-dir');
            var a = x.querySelector('.arw'); if (a) a.textContent = '';
          });
          th.setAttribute('data-dir', asc ? 'asc' : 'desc');
          var arw = th.querySelector('.arw'); if (arw) arw.textContent = asc ? '▲' : '▼';
          var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'));
          function val(tr) {
            var td = tr.querySelectorAll('td')[si];
            if (!td) return '';
            var dv = td.getAttribute('data-val');
            if (dv != null && dv !== '') return parseFloat(dv);
            var t = td.textContent.replace(/[+%×,]/g, '').replace(/^—$/, '').trim();
            var n = parseFloat(t);
            return isNaN(n) ? t : n;
          }
          rows.sort(function (a, b) {
            var x = val(a), y = val(b);
            if (x === '' || x === -999) return 1;
            if (y === '' || y === -999) return -1;
            if (typeof x === 'number' && typeof y === 'number') return asc ? x - y : y - x;
            return asc ? String(x).localeCompare(String(y), 'zh') : String(y).localeCompare(String(x), 'zh');
          });
          rows.forEach(function (r) { tbody.appendChild(r); });
        });
      });
    }

    /* 筛选按钮 */
    var flts = document.querySelectorAll('#st-filters .ar-flt');
    flts.forEach(function (btn) {
      btn.addEventListener('click', function () {
        flts.forEach(function (b) { b.classList.remove('on'); });
        btn.classList.add('on');
        var f = btn.getAttribute('data-f');
        if (!tbl) return;
        tbl.querySelectorAll('tbody tr.ar-srow').forEach(function (tr) {
          var show = (f === 'all') || (tr.getAttribute('data-r') === f) || (tr.getAttribute('data-m') === f);
          tr.style.display = show ? '' : 'none';
        });
      });
    });
  }

  /* ============================================================
     2. 政策与壁垒页（policy）
     ============================================================ */
  function policyAdapter() {
    var D = window.POLICY_DATA;
    if (!D || !D.domestic || !D.overseas) return null;
    return {
      custom: true,
      count: D.domestic.length + D.overseas.length,
      range: '2024 → 2028',
      updated: D.meta.generated_at,
      summary: '国内 ' + D.domestic.length + ' 项核心法规 · 海外 ' + D.overseas.length + ' 大市场'
    };
  }

  function policyView() {
    var D = window.POLICY_DATA;
    if (!D || !D.domestic || !D.overseas) return '<p>政策数据未生成。</p>';
    var M = D.meta, SM = M.summary || {}, CN = D.domestic, OV = D.overseas, MX = D.oem_matrix || [];

    if (window.EC) {
      /* 图1：海外12大市场 BEV vs PHEV 综合进口关税对比 */
      EC.reg('pol-ov-tariff', function () {
        var sorted = OV.slice().sort(function (a, b) { return b.total_bev - a.total_bev; });
        var names = sorted.map(function (r) { return r.market; }).reverse();
        var bev = sorted.map(function (r) { return r.total_bev; }).reverse();
        var phev = sorted.map(function (r) { return r.total_phev; }).reverse();
        return {
          animationDuration: 600,
          legend: EC.legend(['纯电 BEV 综合税率 (%)', '插混 PHEV 综合税率 (%)']),
          grid: { left: 16, right: 32, top: 34, bottom: 24, containLabel: true },
          tooltip: EC.tipAxis(function (ps) {
            var mk = ps[0].name;
            var row = OV.filter(function (x) { return x.market === mk; })[0] || {};
            return '<b>' + mk + '</b>（' + esc(row.risk_level) + '）'
              + '<br>纯电 BEV 综合税负：<b>' + fx(row.total_bev, 1) + '%</b>'
              + '<br>插混 PHEV 综合税负：<b>' + fx(row.total_phev, 1) + '%</b>'
              + '<br>核心措施：' + esc(row.measure_type)
              + '<br>下个关键节点：' + esc(row.next_node);
          }),
          xAxis: EC.ax({ type: 'value', axisLabel: { formatter: '{value}%' } }),
          yAxis: EC.ax({ type: 'category', data: names, splitLine: { show: false } }),
          series: [
            { name: '纯电 BEV 综合税率 (%)', type: 'bar', barMaxWidth: 11, itemStyle: { color: DN, borderRadius: [0, 3, 3, 0] }, data: bev },
            { name: '插混 PHEV 综合税率 (%)', type: 'bar', barMaxWidth: 11, itemStyle: { color: BL, borderRadius: [0, 3, 3, 0] }, data: phev }
          ]
        };
      }, [['市场', '区域', '风险等级', 'BEV综合税率%', 'PHEV综合税率%', '生效节点']].concat(
        OV.map(function (r) { return [r.market, r.region, r.risk_level, r.total_bev, r.total_phev, r.effective_date]; })
      ), 'auto-policy-overseas-tariffs.csv');

      /* 图2：海外壁垒风险 vs 2026 YTD 中国品牌市占率象限图 */
      EC.reg('pol-ov-matrix', function () {
        var rColors = { '极高壁垒': DN, '高壁垒': '#d97706', '本地化倒逼': BL, '开放红利': UP };
        var groups = ['开放红利', '本地化倒逼', '高壁垒', '极高壁垒'];
        var series = groups.map(function (lvl) {
          var pts = OV.filter(function (r) { return r.risk_level === lvl; }).map(function (r) {
            return {
              name: r.market,
              value: [r.risk_score, r.share_26ytd, r.sales_26ytd],
              symbolSize: Math.max(14, Math.min(42, Math.sqrt(r.sales_26ytd || 1) * 5.2)),
              raw: r
            };
          });
          return {
            name: lvl, type: 'scatter', data: pts,
            itemStyle: { color: rColors[lvl], opacity: 0.85, borderColor: '#fff', borderWidth: 1.5 },
            labelLayout: { hideOverlap: true },
            label: { show: true, position: 'top', fontSize: 10.5, color: '#2b3440', formatter: '{b}' }
          };
        });
        return {
          animationDuration: 600,
          legend: EC.legend(groups),
          grid: { left: 46, right: 24, top: 38, bottom: 42 },
          tooltip: EC.tipItem(function (p) {
            var r = p.data.raw;
            return '<b>' + r.market + '</b>（' + r.risk_level + '）'
              + '<br>壁垒风险指数：<b>' + r.risk_score + '</b> / 100'
              + '<br>2026 YTD 销量：<b>' + fx(r.sales_26ytd, 1) + ' 万辆</b> ｜ 市占率：<b>' + fx(r.share_26ytd, 1) + '%</b>'
              + '<br>本地工厂：' + esc(r.local_plants);
          }),
          xAxis: EC.ax({ type: 'value', name: '贸易与准入壁垒风险指数（越低越开放）', nameLocation: 'middle', nameGap: 26, min: 0, max: 105 }),
          yAxis: EC.ax({ type: 'value', name: '中国品牌市占率 %', min: 0, max: 62 }),
          series: series
        };
      }, [['市场', '风险等级', '风险指数', '2026YTD销量(万辆)', '市占率%']].concat(
        OV.map(function (r) { return [r.market, r.risk_level, r.risk_score, r.sales_26ytd, r.share_26ytd]; })
      ), 'auto-policy-overseas-matrix.csv');

      /* 图3：14家核心车企 6 维度政策冲击/受益热力图 */
      EC.reg('pol-oem-heat', function () {
        var axes = ['购置税与换购', '电池能耗强标', 'L2+/L3智驾', '60天账期反内卷', '欧美关税/英红利', '新兴市场本地化'];
        var keys = ['purchase_tax', 'battery_safety', 'adas_l3', 'anti_involution', 'eu_west', 'em_local'];
        var sorted = MX.slice().sort(function (a, b) { return a.net_score - b.net_score; });
        var cos = sorted.map(function (r) { return r.co + ' (' + r.net_score + ')'; });
        var hdata = [];
        sorted.forEach(function (r, yi) {
          keys.forEach(function (k, xi) {
            var val = r[k];
            hdata.push({
              value: [xi, yi, val],
              label: { color: Math.abs(val) >= 2 ? '#ffffff' : '#1b2129' }
            });
          });
        });
        return {
          animationDuration: 500,
          grid: { left: 118, right: 24, top: 18, bottom: 52 },
          tooltip: EC.tipItem(function (p) {
            var r = sorted[p.value[1]];
            var ax = axes[p.value[0]];
            var v = p.value[2];
            var txt = v >= 2 ? '显著利好 (+2)' : (v === 1 ? '温和利好 (+1)' : (v === 0 ? '中性 (0)' : (v === -1 ? '温和承压 (-1)' : '显著受损 (-2)')));
            return '<b>' + r.co + '</b> × ' + ax + '<br>冲击评分：<b>' + txt + '</b><br>政策抗风险总分：<b>' + r.net_score + '</b>（' + r.tag + '）<br><span style="color:#6b7580">' + esc(r.note) + '</span>';
          }),
          xAxis: { type: 'category', data: axes, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: '#3d4750', fontSize: 10.5 } },
          yAxis: { type: 'category', data: cos, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: '#101418', fontSize: 11, fontWeight: 600 } },
          visualMap: {
            min: -2, max: 2, splitNumber: 5, orient: 'horizontal', left: 'center', bottom: 4,
            itemWidth: 16, itemHeight: 10, textStyle: { fontSize: 10, color: GY },
            pieces: [
              { value: 2, label: '+2 显著利好', color: '#12874a' },
              { value: 1, label: '+1 温和利好', color: '#7cc79b' },
              { value: 0, label: '0 中性', color: '#e9edf2' },
              { value: -1, label: '-1 温和承压', color: '#f2a49c' },
              { value: -2, label: '-2 显著受损', color: '#c8362b' }
            ]
          },
          series: [{
            type: 'heatmap', data: hdata,
            label: {
              show: true, fontSize: 11, fontWeight: 700,
              formatter: function (p) { return p.value[2] > 0 ? '+' + p.value[2] : String(p.value[2]); }
            },
            itemStyle: { borderColor: '#fff', borderWidth: 2, borderRadius: 4 }
          }]
        };
      }, [['车企', '政策韧性分', '购置税换购', '电池能耗强标', '智驾L2+/L3', '反内卷账期', '欧美关税', '新兴本地化', '简评']].concat(
        MX.map(function (r) { return [r.co, r.net_score, r.purchase_tax, r.battery_safety, r.adas_l3, r.anti_involution, r.eu_west, r.em_local, r.note]; })
      ), 'auto-policy-oem-matrix.csv');
    }

    var banner = '<div class="mktview-wrap"><div class="mktview">'
      + '<div class="mv-hd">政策与贸易壁垒 · 核心投研结论 <span>截至 ' + esc(M.asof) + ' · 覆盖国内 2024–2028 强制生效节点与海外 12 大市场</span></div>'
      + '<div style="padding:14px 16px;font-size:12.6px;line-height:1.78;color:#3d4750">' + esc(M.core_conclusion) + '</div>'
      + '</div></div>';

    var kpis = '<div class="ov-kpis">'
      + '<div><span>国内追踪政策与强标</span><b>' + SM.cn_total + ' <i>项</i></b><span>已生效 ' + SM.cn_effective + ' · 即将/远期 ' + SM.cn_upcoming + '</span></div>'
      + '<div><span>下一个国内强制大限</span><b style="font-size:14px;color:' + DN + '">2027-01-01</b><span>门把手 GB48001 + L2+ 智驾 GB47955</span></div>'
      + '<div><span>海外重点追踪市场</span><b>' + SM.ov_total + ' <i>国/区</i></b><span>高壁垒 ' + SM.ov_high_barrier + ' · 开放红利 ' + SM.ov_open_bonus + '</span></div>'
      + '<div><span>下一个海外关税/合规节点</span><b style="font-size:14px;color:' + BL + '">2027-01 / 02</b><span>巴西 CKD 35% · 欧盟数字电池护照</span></div>'
      + '</div>';

    /* 国内法规时间轴区块 */
    var cats = ['全部', '财税消费', '电池与能耗', '安全强标', '智能驾驶', '市场秩序'];
    var cnHtml = '<div class="ar-panel">'
      + '<div class="ar-panel-hd">'
      +   '<div><h2>一、国内汽车核心政策与强制法规生效时间轴（2024–2028）</h2>'
      +   '<div class="ar-panel-sub">按生效时间顺序排列，涵盖购置税退坡、比例式以旧换新、GB 38031 电池强标、门把手/智驾国标与 60 天账期反内卷</div></div>'
      +   '<div class="ar-filters" id="pol-cn-filters">'
      +     cats.map(function (c, i) {
              return '<button type="button" class="ar-flt' + (i === 0 ? ' on' : '') + '" data-cat="' + c + '">' + c + '</button>';
            }).join('')
      +   '</div>'
      + '</div>'
      + '<div class="ar-tl-list" id="pol-cn-list">'
      + CN.map(function (p) {
          var stCls = p.stage === '已生效' ? 'eff' : (p.stage === '即将生效' ? 'up' : 'long');
          var dirCls = p.impact_dir.indexOf('利空') >= 0 || p.impact_dir.indexOf('成本') >= 0 ? 'down' : (p.impact_dir.indexOf('利好') >= 0 ? 'up' : 'flat');
          return '<div class="ar-tl-item" data-cat="' + esc(p.cat) + '">'
            + '<div class="ar-tl-date"><b>' + esc(p.date) + '</b><span class="ar-st-badge ar-st-' + stCls + '">' + esc(p.stage) + '</span><span class="ar-cat-tag">' + esc(p.cat) + '</span></div>'
            + '<div class="ar-tl-body">'
            +   '<div class="ar-tl-title"><b>' + esc(p.name) + '</b> <code>' + esc(p.doc) + '</code> <span class="ar-dir ' + dirCls + '">' + esc(p.impact_dir) + '</span></div>'
            +   '<p class="ar-tl-sum">' + esc(p.summary) + '</p>'
            +   '<div class="ar-tl-meta">'
            +     '<span><b>成本/需求传导：</b>' + esc(p.bom_impact) + '</span>'
            +     '<span><b class="up">相对受益：</b>' + esc(p.winners) + '</span>'
            +     '<span><b class="down">相对承压：</b>' + esc(p.losers) + '</span>'
            +   '</div>'
            + '</div>'
            + '</div>';
        }).join('')
      + '</div></div>';

    /* 海外限制政策区块 */
    var ovCharts = '<div class="charts">'
      + ecBox('pol-ov-tariff', '二、海外 12 大市场对中国汽车进口税率对比（BEV vs PHEV）', '欧盟对纯电加征 17%–35.3% 反补贴税但豁免插混（10%），形成显著结构套利窗口',
          '注：欧盟 BEV 取合作企业均值 30.7%（比亚迪 27.0% / 吉利 28.8% / 上汽 45.3%）；俄罗斯按基础关税 + 递进报废税折算综合等效税负约 50%。', 350)
      + ecBox('pol-ov-matrix', '海外市场「壁垒风险 × 中国品牌市占率」象限矩阵', '气泡大小 = 2026 YTD 终端销量 · 识别「开放红利」与「本地化护城河」市场',
          '左上/左中（英国 18.3%、澳洲 26.0%）为低壁垒高毛利红利市场；中上（俄 55.9%、泰 28.0%、印尼 19.0%、巴 11.5%）需靠本地建厂兑现壁垒红利。', 350)
      + '</div>';

    var ovTbl = '<div class="ar-panel">'
      + '<div class="ar-panel-hd">'
      +   '<div><h2>海外主要市场对中国汽车限制政策与破局路径明细（12 国/区）</h2>'
      +   '<div class="ar-panel-sub">涵盖关税税率、非关税壁垒（网联禁令/电池护照/报废税/本地化率）、下阶段关键节点与受损/受益车企</div></div>'
      + '</div>'
      + '<div class="tbl-wrap ar-tbl-wrap"><table><thead><tr>'
      +   '<th class="rowh">市场 / 区域</th><th>壁垒等级</th><th>BEV 税率</th><th>PHEV 税率</th>'
      +   '<th style="text-align:left">生效 / 下个关键节点</th>'
      +   '<th style="text-align:left;min-width:260px">核心限制政策与条款</th>'
      +   '<th style="text-align:left;min-width:210px">中国车企破局路径与本地工厂</th>'
      +   '<th style="text-align:left;min-width:190px">核心受影响标的</th>'
      + '</tr></thead><tbody>'
      + OV.map(function (r) {
          var rc = r.risk_level === '极高壁垒' ? 'avoid' : (r.risk_level === '高壁垒' ? 'hold' : (r.risk_level === '本地化倒逼' ? 'blue' : 'buy'));
          return '<tr>'
            + '<td class="rowh"><b>' + esc(r.market) + '</b><div class="ar-co-role">' + esc(r.region) + ' · 26YTD ' + fx(r.sales_26ytd, 1) + '万 (' + fx(r.share_26ytd, 1) + '%)</div></td>'
            + '<td><span class="ar-rbadge ar-r-' + rc + '">' + esc(r.risk_level) + '</span></td>'
            + '<td class="' + (r.total_bev >= 30 ? 'down' : (r.total_bev <= 10 ? 'up' : '')) + '"><b>' + fx(r.total_bev, 1) + '%</b></td>'
            + '<td class="' + (r.total_phev >= 30 ? 'down' : (r.total_phev <= 10 ? 'up' : '')) + '">' + fx(r.total_phev, 1) + '%</td>'
            + '<td style="text-align:left;white-space:normal;min-width:155px"><b>' + esc(r.effective_date) + '</b><div class="ar-co-role">下节点：' + esc(r.next_node) + '</div></td>'
            + '<td class="ar-wrap-cell"><b>' + esc(r.measure_type) + '</b><br>' + esc(r.detail) + '</td>'
            + '<td class="ar-wrap-cell">' + esc(r.mitigation) + '<div class="ar-co-role">工厂：' + esc(r.local_plants) + '</div></td>'
            + '<td class="ar-wrap-cell">' + esc(r.affected_oems) + '</td>'
            + '</tr>';
        }).join('')
      + '</tbody></table></div></div>';

    /* 政策×车企热力图 + 点评表 */
    var oemSec = '<div class="charts" style="margin-top:16px">'
      + '<div class="card card-wide">'
      + '<div class="card-hd"><div><div class="card-t">三、国内外政策对 14 家主流上市车企的量化冲击矩阵</div>'
      + '<div class="card-sub">绿 (+2/+1) = 政策受益/护城河加深 · 红 (-2/-1) = 成本承压/关税或退坡受损 · 纵轴括号内为政策韧性总分（接入投资策略引擎）</div>'
      + '</div><button type="button" class="csvbtn" title="导出 CSV">CSV</button></div>'
      + '<div class="ec-box" id="ec-pol-oem-heat" style="height:430px"></div>'
      + '<div class="ar-oem-notes">'
      + MX.map(function (r) {
          return '<div class="ar-oem-row"><b>' + esc(r.co) + '</b> <span class="ar-rbadge ar-r-' + (r.net_score >= 75 ? 'buy' : (r.net_score >= 60 ? 'blue' : 'avoid')) + '">' + r.net_score + '分 · ' + esc(r.tag) + '</span><span>' + esc(r.note) + '</span></div>';
        }).join('')
      + '</div></div></div>';

    return banner + kpis + cnHtml + ovCharts + ovTbl + oemSec;
  }

  function initPolicy() {
    var flts = document.querySelectorAll('#pol-cn-filters .ar-flt');
    var list = document.getElementById('pol-cn-list');
    if (!flts.length || !list) return;
    flts.forEach(function (btn) {
      btn.addEventListener('click', function () {
        flts.forEach(function (b) { b.classList.remove('on'); });
        btn.classList.add('on');
        var cat = btn.getAttribute('data-cat');
        list.querySelectorAll('.ar-tl-item').forEach(function (el) {
          el.style.display = (cat === '全部' || el.getAttribute('data-cat') === cat) ? '' : 'none';
        });
      });
    });
  }

  /* ============================================================
     3. 成本与盈利周期页（costCycle）
     ============================================================ */
  function costCycleAdapter() {
    var D = window.COST_CYCLE_DATA;
    if (!D || !D.industry_margin) return null;
    return {
      custom: true,
      count: (D.unit_economics || []).length,
      range: '2019 → 2026',
      updated: D.meta.generated_at,
      summary: '碳酸锂 ' + fx(D.meta.lc_last, 0) + ' 元/吨 · 行业利润率 3.2%'
    };
  }

  function costCycleView() {
    var D = window.COST_CYCLE_DATA;
    if (!D) return '<p>成本与盈利数据未生成。</p>';
    var M = D.meta || {}, CM = D.commodities || {}, IM = D.industry_margin || [], BP = D.battery_prices || [], UE = D.unit_economics || [];
    var lc = CM.LC0 || {}, al = CM.AL0 || {}, cu = CM.CU0 || {};

    if (window.EC) {
      /* 图1：上游核心金属期货（碳酸锂 + 铝/铜归一化指数） */
      EC.reg('cc-comm', function () {
        var lcBars = lc.bars || [], alBars = al.bars || [], cuBars = cu.bars || [];
        var dates = lcBars.map(function (b) { return b.d.slice(2); });
        var alMap = {}, cuMap = {};
        alBars.forEach(function (b) { alMap[b.d] = b.c; });
        cuBars.forEach(function (b) { cuMap[b.d] = b.c; });
        var al0 = alBars.length ? alBars[0].c : 1, cu0 = cuBars.length ? cuBars[0].c : 1;
        return {
          animationDuration: 600,
          legend: EC.legend(['碳酸锂 LC0（左轴·万元/吨）', '沪铝 AL0 指数（右轴）', '沪铜 CU0 指数（右轴）']),
          grid: { left: 48, right: 48, top: 48, bottom: 26 },
          tooltip: EC.tipAxis(),
          xAxis: EC.ax({ type: 'category', data: dates, splitLine: { show: false } }),
          yAxis: [
            EC.ax({ type: 'value', name: '万元/吨', nameTextStyle: { color: GY, fontSize: 10 } }),
            EC.ax({ type: 'value', name: '期初=100', splitLine: { show: false }, nameTextStyle: { color: GY, fontSize: 10 } })
          ],
          series: [
            { name: '碳酸锂 LC0（左轴·万元/吨）', type: 'line', yAxisIndex: 0, symbol: 'none', lineStyle: { width: 2.4, color: PU }, itemStyle: { color: PU },
              areaStyle: { color: 'rgba(99,83,152,.10)' },
              data: lcBars.map(function (b) { return +(b.c / 10000).toFixed(2); }) },
            { name: '沪铝 AL0 指数（右轴）', type: 'line', yAxisIndex: 1, symbol: 'none', lineStyle: { width: 1.6, color: BL }, itemStyle: { color: BL }, connectNulls: true,
              data: lcBars.map(function (b) { return alMap[b.d] ? +(alMap[b.d] / al0 * 100).toFixed(1) : null; }) },
            { name: '沪铜 CU0 指数（右轴）', type: 'line', yAxisIndex: 1, symbol: 'none', lineStyle: { width: 1.6, color: GD }, itemStyle: { color: GD }, connectNulls: true,
              data: lcBars.map(function (b) { return cuMap[b.d] ? +(cuMap[b.d] / cu0 * 100).toFixed(1) : null; }) }
          ]
        };
      }, [['日期', '碳酸锂(元/吨)']].concat((lc.bars || []).map(function (b) { return [b.d, b.c]; })), 'auto-cost-commodities.csv');

      /* 图2：动力电芯均价与铁锂装车占比 */
      EC.reg('cc-bat', function () {
        return {
          animationDuration: 600,
          legend: EC.legend(['磷酸铁锂电芯 (元/Wh)', '三元电芯 (元/Wh)', '铁锂装车占比 (%)']),
          grid: { left: 46, right: 48, top: 46, bottom: 26 },
          tooltip: EC.tipAxis(),
          xAxis: EC.ax({ type: 'category', data: BP.map(function (r) { return r.q; }), splitLine: { show: false } }),
          yAxis: [
            EC.ax({ type: 'value', name: '元/Wh', min: 0.2, max: 1.0 }),
            EC.ax({ type: 'value', name: '占比%', min: 50, max: 95, splitLine: { show: false } })
          ],
          series: [
            { name: '磷酸铁锂电芯 (元/Wh)', type: 'line', yAxisIndex: 0, symbolSize: 5, lineStyle: { width: 2.3, color: UP }, itemStyle: { color: UP }, data: BP.map(function (r) { return r.lfp; }) },
            { name: '三元电芯 (元/Wh)', type: 'line', yAxisIndex: 0, symbolSize: 5, lineStyle: { width: 2.0, color: DN }, itemStyle: { color: DN }, data: BP.map(function (r) { return r.ncm; }) },
            { name: '铁锂装车占比 (%)', type: 'bar', yAxisIndex: 1, barMaxWidth: 16, itemStyle: { color: 'rgba(43,95,138,.22)', borderRadius: [3, 3, 0, 0] }, data: BP.map(function (r) { return r.lfp_share; }) }
          ]
        };
      }, [['季度', 'LFP(元/Wh)', 'NCM(元/Wh)', 'LFP占比%']].concat(BP.map(function (r) { return [r.q, r.lfp, r.ncm, r.lfp_share]; })), 'auto-battery-prices.csv');

      /* 图3：中国汽车制造业利润率 vs 工业均线 */
      EC.reg('cc-margin', function () {
        return {
          animationDuration: 600,
          legend: EC.legend(['汽车制造业销售利润率 (%)', '下游工业平均利润率 (%)']),
          grid: { left: 46, right: 24, top: 36, bottom: 28 },
          tooltip: EC.tipAxis(function (ps) {
            var r = IM[ps[0].dataIndex] || {};
            return '<b>' + r.period + '</b>'
              + '<br>汽车行业利润率：<b>' + fx(r.auto_m, 1) + '%</b>'
              + '<br>工业平均利润率：' + fx(r.ind_m, 1) + '%'
              + '<br>行业营收：' + fx(r.rev_t, 2) + ' 万亿 ｜ 利润：' + fx(r.profit_b, 0) + ' 亿'
              + '<br><span style="color:#6b7580">' + esc(r.note) + '</span>';
          }),
          xAxis: EC.ax({ type: 'category', data: IM.map(function (r) { return r.period; }), splitLine: { show: false } }),
          yAxis: EC.ax({ type: 'value', name: '%', min: 0, max: 8 }),
          series: [
            {
              name: '汽车制造业销售利润率 (%)', type: 'bar', barMaxWidth: 30,
              data: IM.map(function (r) {
                return { value: r.auto_m, itemStyle: { color: r.auto_m < 4.0 ? DN : (r.auto_m < 5.0 ? GD : BL), borderRadius: [4, 4, 0, 0] } };
              }),
              label: { show: true, position: 'top', fontSize: 10.5, fontWeight: 700, formatter: '{c}%' }
            },
            {
              name: '下游工业平均利润率 (%)', type: 'line', symbolSize: 6,
              lineStyle: { width: 2, type: 'dashed', color: '#6b7580' }, itemStyle: { color: '#6b7580' },
              data: IM.map(function (r) { return r.ind_m; })
            }
          ]
        };
      }, [['期间', '汽车利润率%', '工业均线%', '营收(万亿)', '利润(亿)', '备注']].concat(
        IM.map(function (r) { return [r.period, r.auto_m, r.ind_m, r.rev_t, r.profit_b, r.note]; })
      ), 'auto-industry-margin.csv');

      /* 图4：主流车企单车毛利 vs 单车净利（剔除非并表合资集团） */
      EC.reg('cc-percar', function () {
        var rows = UE.filter(function (r) { return !r.is_jv_group && (r.gp_car != null || r.np_car != null); })
          .sort(function (a, b) { return (b.gp_car || 0) - (a.gp_car || 0); });
        return {
          animationDuration: 600,
          legend: EC.legend(['单车毛利 (万元/辆)', '单车净利 (万元/辆)']),
          grid: { left: 46, right: 24, top: 36, bottom: 32 },
          tooltip: EC.tipAxis(),
          xAxis: EC.ax({ type: 'category', data: rows.map(function (r) { return r.name.replace('-W', '').replace('-SW', ''); }), splitLine: { show: false } }),
          yAxis: EC.ax({ type: 'value', name: '万元/辆' }),
          series: [
            { name: '单车毛利 (万元/辆)', type: 'bar', barMaxWidth: 22, itemStyle: { color: BL, borderRadius: [4, 4, 0, 0] }, data: rows.map(function (r) { return r.gp_car; }) },
            {
              name: '单车净利 (万元/辆)', type: 'bar', barMaxWidth: 22,
              data: rows.map(function (r) {
                var v = r.np_car;
                return { value: v, itemStyle: { color: v != null && v >= 0 ? UP : DN, borderRadius: v != null && v >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4] } };
              })
            }
          ]
        };
      }, [['车企', '单车收入(万)', '单车毛利(万)', '单车净利(万)', '毛利率%', '净利率%']].concat(
        UE.map(function (r) { return [r.name, r.asp == null ? '' : r.asp, r.gp_car == null ? '' : r.gp_car, r.np_car == null ? '' : r.np_car, r.gm == null ? '' : r.gm, r.nm == null ? '' : r.nm]; })
      ), 'auto-unit-economics.csv');
    }

    var banner = '<div class="mktview-wrap"><div class="mktview">'
      + '<div class="mv-hd">成本、利润率与单车经济性 · 投研框架解读 <span>「两头挤压」下的盈利底与现金流安全垫</span></div>'
      + '<div style="padding:14px 16px;font-size:12.6px;line-height:1.78;color:#3d4750">' + esc(M.summary_note) + '</div>'
      + '</div></div>';

    var kpis = '<div class="ov-kpis">'
      + '<div><span>碳酸锂主力 (LC0 · ' + esc(lc.last_date || '最新') + ')</span><b>' + fx((lc.last || 0) / 10000, 2) + ' <i>万元/吨</i></b>'
      +   '<span>近60日 <b class="' + ((lc.chg_60d || 0) > 0 ? 'down' : 'up') + '" style="display:inline;font-size:11px">' + pct(lc.chg_60d, 1) + '</b>（涨价挤利润）</span></div>'
      + '<div><span>沪铝 / 沪铜主力</span><b style="font-size:16px">' + fx((al.last || 0) / 10000, 2) + ' / ' + fx((cu.last || 0) / 10000, 2) + ' <i>万/吨</i></b>'
      +   '<span>年内涨跌 铝 ' + pct(al.chg_ytd, 1) + ' · 铜 ' + pct(cu.chg_ytd, 1) + '</span></div>'
      + '<div><span>汽车制造业销售利润率</span><b style="color:' + DN + '">3.2% <i>（2026前10月）</i></b>'
      +   '<span>10月单月仅 1.9% · 较2021年6.1%腰斩</span></div>'
      + '<div><span>方形磷酸铁锂电芯均价</span><b>0.35 <i>元/Wh</i></b>'
      +   '<span>较2025Q2低点(0.30)反弹 +17% · 铁锂占比82.5%</span></div>'
      + '</div>';

    var charts1 = '<div class="charts">'
      + ecBox('cc-comm', '上游核心原材料期货走势（碳酸锂 / 铝 / 铜）', '新浪财经国内主力连续合约日线（截至 ' + esc(lc.last_date || '—') + '）',
          '碳酸锂价格每上涨 1 万元/吨，60kWh 纯电单车 BOM 成本约增加 372 元（100kWh 旗舰纯电约 +620 元）。', 320)
      + ecBox('cc-bat', '动力电芯均价（元/Wh）与磷酸铁锂装车占比', 'InfoLink / GGII 季度均价（2023Q1–2026Q4）',
          '2025 年电芯价格见底 0.30 元/Wh 后，2026 年随锂盐与加工费反弹温和回升，60kWh 电池包成本约增加 2,500–3,500 元。', 320)
      + '</div>';

    /* 交互式 BOM 敏感性试算器 */
    var initLc = lc.last ? Math.round(lc.last / 1000) / 10 : 8.4;
    var calcHtml = '<div class="ar-panel ar-calc">'
      + '<div class="ar-panel-hd">'
      +   '<div><h2>交互式单车电池原材料 BOM 敏感性试算器</h2>'
      +   '<div class="ar-panel-sub">拖动滑块模拟碳酸锂价格波动对不同带电量车型 BOM 成本与整车毛利率的影响（LCE 耗量按 0.62 kg/kWh 测算）</div></div>'
      + '</div>'
      + '<div class="ar-calc-grid">'
      +   '<div class="ar-calc-ctrl">'
      +     '<label>假设碳酸锂价格：<b id="cc-lc-val">' + fx(initLc, 1) + ' 万元/吨</b>（当前基准 ' + fx(initLc, 1) + ' 万）'
      +       '<input type="range" id="cc-lc-rng" min="5" max="25" step="0.5" value="' + initLc + '">'
      +     '</label>'
      +     '<label>单车电池带电量：<b id="cc-kwh-val">60 kWh</b>（20=插混 · 60=主流纯电 · 100=高端纯电）'
      +       '<input type="range" id="cc-kwh-rng" min="15" max="110" step="5" value="60">'
      +     '</label>'
      +     '<label>整车含税售价（ASP）：<b id="cc-asp-val">15 万元</b>'
      +       '<input type="range" id="cc-asp-rng" min="8" max="40" step="1" value="15">'
      +     '</label>'
      +   '</div>'
      +   '<div class="ar-calc-out" id="cc-calc-out"></div>'
      + '</div></div>';

    var charts2 = '<div class="charts">'
      + ecBox('cc-margin', '中国汽车制造业销售利润率周期（2019–2026）', '国家统计局 / 乘联分会 · 对比下游工业平均利润率',
          '汽车行业利润率连续 5 年下滑至 3.2%（显著低于工业均线 5.3%），历史经验表明利润率跌破 3% 往往对应尾部出清与政策反内卷加码的底部区间。', 320)
      + ecBox('cc-percar', '主流整车厂「单车毛利 vs 单车净利」对比', '剔除非并表合资集团（上汽/广汽/长安）以保证口径可比 · 单位：万元/辆',
          '单车毛利看品牌定位与供应链成本力（问界/理想/小米/长城领先），单车净利看费用管控与规模效应（比亚迪/吉利/长城/零跑具备正循环）。', 320)
      + '</div>';

    var ueTbl = '<div class="ar-panel">'
      + '<div class="ar-panel-hd">'
      +   '<div><h2>主流车企单车经济性与资产负债表安全垫全表（' + UE.length + ' 家）</h2>'
      +   '<div class="ar-panel-sub">净现金（现金−有息负债）与 TTM 自由现金流（OCF−CAPEX）是穿越 2026–2027 行业洗牌期的核心护城河</div></div>'
      + '</div>'
      + '<div class="tbl-wrap ar-tbl-wrap"><table><thead><tr>'
      +   '<th class="rowh">车企</th><th style="text-align:left">阵营</th><th>参考销量<span class="u">万辆</span></th>'
      +   '<th>单车收入<span class="u">万元</span></th><th>毛利率<span class="u">%</span></th><th>单车毛利<span class="u">万元</span></th>'
      +   '<th>单车研发<span class="u">万元</span></th><th>单车净利<span class="u">万元</span></th>'
      +   '<th>总现金<span class="u">亿元</span></th><th>净现金<span class="u">亿元</span></th><th>净现金/市值<span class="u">%</span></th>'
      +   '<th>资产负债率<span class="u">%</span></th><th>TTM OCF<span class="u">亿元</span></th><th>TTM FCF<span class="u">亿元</span></th><th>ROE<span class="u">%</span></th>'
      + '</tr></thead><tbody>'
      + UE.map(function (r) {
          var jvTag = r.is_jv_group ? ' <span class="eq-mkt-tag" title="含非并表合资销量，单车项不可直接横比">含合资</span>' : '';
          return '<tr>'
            + '<td class="rowh"><b>' + esc(r.name) + '</b>' + jvTag + '<div class="ar-co-role">' + esc(r.desc) + '</div></td>'
            + '<td style="text-align:left">' + esc(r.grp) + '</td>'
            + '<td>' + (r.vol_wan != null ? fx(r.vol_wan, 1) : '—') + '</td>'
            + '<td>' + (r.asp != null ? fx(r.asp, 2) : '—') + '</td>'
            + '<td class="' + (r.gm != null ? (r.gm >= 15 ? 'up' : (r.gm < 5 ? 'down' : '')) : '') + '">' + (r.gm != null ? fx(r.gm, 1) : '—') + '</td>'
            + '<td>' + (r.gp_car != null ? fx(r.gp_car, 2) : '—') + '</td>'
            + '<td>' + (r.rd_car != null ? fx(r.rd_car, 2) : '—') + '</td>'
            + '<td class="' + (r.np_car != null ? (r.np_car >= 0 ? 'up' : 'down') : '') + '"><b>' + (r.np_car != null ? fx(r.np_car, 2) : '—') + '</b></td>'
            + '<td>' + (r.cash != null ? fx(r.cash, 0) : '—') + '</td>'
            + '<td class="' + (r.net_cash != null ? (r.net_cash >= 0 ? 'up' : 'down') : '') + '"><b>' + (r.net_cash != null ? fx(r.net_cash, 0) : '—') + '</b></td>'
            + '<td>' + (r.nc_mcap != null ? fx(r.nc_mcap, 1) + '%' : '—') + '</td>'
            + '<td class="' + (r.debt_ratio != null && r.debt_ratio > 75 ? 'down' : '') + '">' + (r.debt_ratio != null ? fx(r.debt_ratio, 1) : '—') + '</td>'
            + '<td class="' + (r.ocf != null ? (r.ocf >= 0 ? 'up' : 'down') : '') + '">' + (r.ocf != null ? fx(r.ocf, 0) : '—') + '</td>'
            + '<td class="' + (r.fcf != null ? (r.fcf >= 0 ? 'up' : 'down') : '') + '">' + (r.fcf != null ? fx(r.fcf, 0) : '—') + '</td>'
            + '<td class="' + (r.roe != null ? (r.roe >= 0 ? 'up' : 'down') : '') + '">' + (r.roe != null ? fx(r.roe, 1) : '—') + '</td>'
            + '</tr>';
        }).join('')
      + '</tbody></table></div></div>';

    return banner + kpis + charts1 + calcHtml + charts2 + ueTbl;
  }

  function initCostCycle() {
    var D = window.COST_CYCLE_DATA;
    if (!D) return;
    var baseLc = ((D.commodities || {}).LC0 || {}).last || 84000;
    var rLc = document.getElementById('cc-lc-rng');
    var rKw = document.getElementById('cc-kwh-rng');
    var rAsp = document.getElementById('cc-asp-rng');
    var out = document.getElementById('cc-calc-out');
    if (!rLc || !rKw || !rAsp || !out) return;

    function recalc() {
      var lcW = parseFloat(rLc.value);
      var kwh = parseFloat(rKw.value);
      var aspW = parseFloat(rAsp.value);
      document.getElementById('cc-lc-val').textContent = fx(lcW, 1) + ' 万元/吨';
      document.getElementById('cc-kwh-val').textContent = fx(kwh, 0) + ' kWh';
      document.getElementById('cc-asp-val').textContent = fx(aspW, 0) + ' 万元';

      var lceKg = kwh * 0.62;
      var liCost = lceKg / 1000 * (lcW * 10000);
      var baseCost = lceKg / 1000 * baseLc;
      var delta = liCost - baseCost;
      var aspExTax = aspW * 10000 / 1.13;
      var gmImpact = -delta / aspExTax * 100; /* 成本升 -> 毛利率降 */
      var dCls = delta > 50 ? 'down' : (delta < -50 ? 'up' : '');
      out.innerHTML = ''
        + '<div><span>单车 LCE 耗用量</span><b>' + fx(lceKg, 1) + ' kg</b><i>按 0.62 kg/kWh 估算</i></div>'
        + '<div><span>单车碳酸锂成本</span><b>¥' + fx(liCost, 0) + '</b><i>占不含税车价 ' + fx(liCost / aspExTax * 100, 2) + '%</i></div>'
        + '<div><span>较当前期货成本变动</span><b class="' + dCls + '">' + (delta >= 0 ? '+' : '') + '¥' + fx(delta, 0) + '</b><i>当前基准 LC0 ≈ ' + fx(baseLc / 10000, 2) + ' 万/吨</i></div>'
        + '<div><span>对整车毛利率边际影响</span><b class="' + dCls + '">' + (gmImpact >= 0 ? '+' : '') + fx(gmImpact, 2) + ' pp</b><i>假设终端售价不变</i></div>';
    }
    [rLc, rKw, rAsp].forEach(function (el) { el.addEventListener('input', recalc); });
    recalc();
  }

  return {
    adapters: {
      strategy: strategyAdapter,
      policy: policyAdapter,
      costCycle: costCycleAdapter
    },
    charts: {
      strategy: strategyView,
      policy: policyView,
      costcycle: costCycleView
    },
    inits: {
      strategy: initStrategy,
      policy: initPolicy,
      costcycle: initCostCycle
    }
  };
})();
