/* ============================================================================
 * enhance.js — 决策终端增强模块
 *  1) 回测 vs 实盘偏离监控 + 多周期视图切换
 *  2) 因子 IC 详情（因子实验室）
 *  3) 配对 Screener（多条件筛选 + 排序 + 收藏）
 *  4) 预警 / 规则引擎（顶部铃铛 + 抽屉）
 *  5) 事件时间轴
 *  7) 查询结果 URL hash 持久化
 *
 * 设计：独立 IIFE，只在 DOM 末尾追加容器，不改写主脚本已有渲染逻辑；
 *      因子/配对全部取自已发布 data.js，回测 bt 只读不改。
 * ============================================================================ */
(function () {
  "use strict";
  var RAW = window.MN_DATA;
  if (!RAW) return;

  var D = {
    asof: RAW.asof, generated: RAW.generated, meta: RAW.meta || {},
    bt: RAW.bt || {}, pos: RAW.pos || {}, flow: RAW.flow || {},
    lofac: RAW.lofac || {}, lsfac: RAW.lsfac || {},
    today: RAW.today || {}, pairs: RAW.pairs || {}, universe: RAW.universe || {}
  };

  /* ------------------------------ 工具 ------------------------------ */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function f2(v, n) { return (v == null || isNaN(v)) ? "—" : (+v).toFixed(n == null ? 2 : n); }
  function sgn(v, n) { if (v == null || isNaN(v)) return "—"; var t = Math.pow(10, -(n == null ? 2 : n)) / 2; var x = Math.abs(v) < t ? 0 : +v; return (x >= 0 ? "+" : "") + x.toFixed(n == null ? 2 : n); }
  function cls(v) { return v > 0 ? "pos" : (v < 0 ? "neg" : "mut"); }
  function LSget(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function LSset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function cn(code) { var u = D.universe[code]; return u ? u[0] : ""; }
  /* 中文简称表（按需加载 announcement/data/universe.json 的 HK 名单） */
  var CN_MAP = null, CN_PENDING = false;
  function zh(code) {
    if (CN_MAP && CN_MAP[code]) return CN_MAP[code];
    return cn(code) || "";
  }
  function loadCN(cb) {
    if (CN_MAP) { if (cb) cb(); return; }
    if (CN_PENDING) { return; }
    CN_PENDING = true;
    fetch("../announcement/data/universe.json", { cache: "force-cache" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        var m = {};
        ((d && d.HK && d.HK.all) || []).forEach(function (o) { if (o.c && o.n) m[o.c] = o.n; });
        CN_MAP = m;
      })
      .catch(function () { CN_MAP = {}; })
      .then(function () { if (cb) cb(); });
  }
  function num(v) { return (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) && isFinite(+v); }

  /* 配对数组 → 对象（字段顺序与 live_engine.js 的 idxArr 完全一致） */
  var PK = ["idx", "target", "other", "level", "note", "group", "ind_a", "ind_b", "sec_a", "sec_b",
    "rho", "adf", "hl", "beta", "z", "z_pct", "dirn", "score", "parts", "expect", "adv",
    "gate_ok", "hist_n", "hist_win", "hist_avg", "long_code", "short_code", "alpha"];
  function mkPair(a) { var o = {}; for (var i = 0; i < PK.length; i++) o[PK[i]] = a[i]; return o; }

  /* 全量配对（去重）+ 淡仓索引 */
  var ALL_PAIRS = (function () {
    var seen = {}, out = [];
    for (var c in D.pairs) {
      var p = D.pairs[c];
      ["long", "short"].forEach(function (side) {
        (p[side] || []).forEach(function (a) {
          var o = mkPair(a), key = o.long_code + "|" + o.short_code;
          if (seen[key]) return;
          seen[key] = 1;
          o.id = key;
          o.lname = cn(o.long_code); o.sname = cn(o.short_code);
          out.push(o);
        });
      });
    }
    return out;
  })();
  var FLOW_BY = (function () {
    var m = {}; (D.flow.stocks || []).forEach(function (x) { m[x.code] = x; }); return m;
  })();

  /* ------------------------------ 页面骨架 ------------------------------ */
  function buildShell() {
    /* 导航按钮 */
    var nav = $("#nav");
    var extra = [["lab", "因子实验室"], ["screen", "配对筛选"], ["tl", "事件时间轴"]];
    extra.forEach(function (e) {
      var b = document.createElement("button");
      b.setAttribute("data-p", e[0]); b.setAttribute("data-en", "1"); b.textContent = e[1];
      nav.appendChild(b);
      b.addEventListener("click", function () {
        $$("#nav button").forEach(function (x) { x.classList.toggle("on", x === b); });
        $$(".page").forEach(function (p) { p.classList.toggle("on", p.id === "p-" + e[0]); });
        window.scrollTo({ top: 0, behavior: "smooth" });
        setTimeout(function () { if (window.resizeCharts) window.resizeCharts(); ENresize(); }, 60);
      });
    });
    /* 原有导航按钮切页时也要 resize 增强模块的图表（它们只调主脚本的 resizeCharts） */
    $$("#nav button:not([data-en])").forEach(function (b) {
      b.addEventListener("click", function () { setTimeout(ENresize, 60); });
    });

    /* 偏离监控容器：插在回测页 #bt 之前 */
    var bt = $("#bt");
    if (bt) {
      var dev = document.createElement("div");
      dev.id = "en-dev"; dev.style.marginBottom = "18px";
      bt.parentNode.insertBefore(dev, bt);
    }

    /* 三个新页 */
    var wrap = $(".wrap");
    var pages = [
      ["lab", "因子实验室 · IC 检验与合成权重", "对 43 个 Long-Only 因子与 26 个配对 alpha 因子做 IC / IR / t 检验，按 IC 绝对值归一、符号决定方向。点任意因子查看画像与它在合成中的权重。"],
      ["screen", "配对 Screener · 主动挖掘", "在前端可查询的 " + ALL_PAIRS.length + " 条配对明细上做多条件筛选、排序与收藏。"],
      ["tl", "事件时间轴 · 这一周发生了什么", "把台账开平仓 / 信号日、数据里程碑铺成一条时间轴。"]
    ];
    pages.forEach(function (p) {
      var s = document.createElement("section");
      s.className = "page"; s.id = "p-" + p[0];
      s.innerHTML = "<h1>" + p[1] + "</h1><p class='sub'>" + p[2] + "</p><div id='en-" + p[0] + "-body'></div>";
      wrap.insertBefore(s, $("#disc"));
    });

    /* 铃铛 */
    var asof = $(".asof");
    if (asof) {
      var bell = document.createElement("div");
      bell.className = "en-bell"; bell.id = "en-bell"; bell.title = "预警 / 规则引擎";
      bell.innerHTML = "&#128276;<span class='dot' id='en-dot' style='display:none'>0</span>";
      asof.insertBefore(bell, asof.firstChild);
      bell.addEventListener("click", openDrawer);
    }
    var drawer = document.createElement("div");
    drawer.className = "en-drawer"; drawer.id = "en-drawer";
    drawer.innerHTML = "<div class='en-mask' id='en-mask'></div><div class='panel' id='en-panel'></div>";
    document.body.appendChild(drawer);
    $("#en-mask").addEventListener("click", closeDrawer);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeDrawer(); });
  }

  /* ======================================================================
     1 + 6. 回测 vs 实盘偏离监控 + 多周期视图切换
     ====================================================================== */
  var DEV_PERIOD = "1M";
  function btCurve() { return (D.bt.curve || []).map(function (x) { return [x[0], x[1]]; }); }
  function posSeries() {
    var p = D.pos.curve || {}, ls = p.LS || {}, lo = p.LO || {};
    var out = [], n = (ls.days || []).length;
    for (var i = 0; i < n; i++) {
      out.push({ d: ls.days[i], ls: ls.eq[i], lo: lo.eq[i] == null ? null : lo.eq[i] });
    }
    return out;
  }
  function slicePeriod(curve, period) {
    if (!curve.length) return [];
    if (period === "ALL") return curve;
    if (period === "LIVE") {
      var sd = (D.pos.curve && D.pos.curve.LS && D.pos.curve.LS.days && D.pos.curve.LS.days[0]) || "";
      return curve.filter(function (x) { return x[0] >= sd; });
    }
    var last = new Date(curve[curve.length - 1][0] + "T00:00:00Z");
    var start;
    if (period === "YTD") start = new Date(Date.UTC(last.getUTCFullYear(), 0, 1));
    else {
      var days = period === "1M" ? 21 : period === "3M" ? 63 : 126;
      start = new Date(last.getTime() - days * 864e5);
    }
    return curve.filter(function (x) { return new Date(x[0] + "T00:00:00Z") >= start; });
  }
  function renderDev() {
    var host = $("#en-dev"); if (!host) return;
    var perf = D.bt.perf || {}, st = D.pos.stats || {};
    var ls = st.LS || {}, lo = st.LO || {};
    var pos = posSeries(), days = pos.length;
    var bt = btCurve(), btEnd = bt.length ? bt[bt.length - 1][1] : 1;
    var btw = slicePeriod(bt, "1M");
    var btWinRet = btw.length > 1 ? (btw[btw.length - 1][1] / btw[0][1] - 1) : null;
    var liveCum = num(ls.cum) ? ls.cum : null;
    var devGap = (btWinRet != null && liveCum != null) ? (liveCum - btWinRet) : null;

    var kpi = "";
    function K(k, v, s, c) { return "<div class='en-kpi'><div class='k'>" + k + "</div><div class='v " + (c || "") + "'>" + v + "</div><div class='s'>" + (s || "") + "</div></div>"; }
    kpi += K("回测累计 / 年化", f2(perf.total, 1) + "% / " + f2(perf.ann, 1) + "%", "Sharpe " + f2(perf.sharpe, 2) + " · MDD " + f2(perf.mdd, 1) + "%");
    kpi += K("回测近 21 日", sgn(btWinRet * 100, 2) + "%", "末端基准 " + f2(btEnd, 3), cls(btWinRet));
    kpi += K("实盘运行", days + " 个交易日", "LS " + (ls.n_closed || 0) + " 平 / " + (ls.n_open || 0) + " 持 · LO " + (lo.n_closed || 0) + " 平 / " + (lo.n_open || 0) + " 持");
    kpi += K("实盘累计（LS / LO）", sgn(liveCum * 100, 2) + "% / " + sgn((num(lo.cum) ? lo.cum : 0) * 100, 2) + "%", "未实现 " + sgn((num(ls.unreal) ? ls.unreal : 0) * 100, 2) + "%", cls(liveCum));
    kpi += K("同期偏离", devGap == null ? "—" : sgn(devGap * 100, 2) + "%", "实盘 − 回测近 21 日", cls(devGap));

    var seg = ["1M", "3M", "6M", "YTD", "ALL", "LIVE"].map(function (p) {
      return "<button data-p='" + p + "' class='" + (p === DEV_PERIOD ? "on" : "") + "'>" + ({ "1M": "1个月", "3M": "3个月", "6M": "6个月", "YTD": "年初至今", "ALL": "全区间", "LIVE": "实盘期间" }[p]) + "</button>";
    }).join("");

    host.innerHTML =
      "<div class='card pad'>" +
      "<h2>回测 vs 实盘 · 偏离监控</h2>" +
      "<p class='sub'>回测为<b>冻结基准</b>（" + esc(D.bt.yearly && D.bt.yearly.length ? "2023–2026" : "历史") + "），实盘为样本外真实运行。两条曲线在实盘起点衔接，直观看出「回测之后实际走得怎么样」。</p>" +
      "<div class='en-kpis'>" + kpi + "</div>" +
      "<div class='en-toolbar'><span class='lab'>回测区间</span><span class='en-seg' id='en-seg'>" + seg + "</span></div>" +
      "<div id='en-dev-chart' class='en-chart'></div>" +
      "<div class='en-note warn' id='en-dev-warn'></div>" +
      "</div>";

    $$("#en-seg button").forEach(function (b) {
      b.addEventListener("click", function () {
        DEV_PERIOD = b.getAttribute("data-p");
        $$("#en-seg button").forEach(function (x) { x.classList.toggle("on", x === b); });
        drawDevChart();
      });
    });
    drawDevChart();
  }
  function drawDevChart() {
    var dom = $("#en-dev-chart"); if (!dom || !window.echarts) return;
    var ch = echarts.getInstanceByDom(dom) || echarts.init(dom, null, { renderer: "svg" });
    EN_REG[dom.id] = ch;
    var bt = slicePeriod(btCurve(), DEV_PERIOD);
    var pos = posSeries();
    var btEnd = (D.bt.curve && D.bt.curve.length) ? D.bt.curve[D.bt.curve.length - 1][1] : 1;
    var series = [], axisMap = {};
    if (bt.length) {
      series.push({ name: "回测净值", type: "line", data: bt.map(function (x) { return [x[0], x[1]]; }),
        showSymbol: false, smooth: .12, lineStyle: { width: 1.8, color: "#101418" }, itemStyle: { color: "#101418" } });
      bt.forEach(function (x) { axisMap[x[0]] = 1; });
    }
    /* 实盘接续：以回测末端值为基准，把实盘相对净值映射上去 */
    if (pos.length) {
      ["ls", "lo"].forEach(function (k) {
        var col = k === "ls" ? "#c8322b" : "#2b5f8a";
        var nm = k === "ls" ? "实盘 LS" : "实盘 LO";
        var data = pos.filter(function (x) { return num(x[k]); }).map(function (x) { return [x.d, +(btEnd * x[k]).toFixed(4)]; });
        if (data.length) series.push({ name: nm, type: "line", data: data, showSymbol: true, symbolSize: 5,
          lineStyle: { width: 2.2, color: col }, itemStyle: { color: col } });
        data.forEach(function (x) { axisMap[x[0]] = 1; });
      });
    }
    var axis = Object.keys(axisMap).sort();
    ch.setOption({
      animation: false,
      grid: { left: 52, right: 16, top: 30, bottom: 42 },
      legend: { top: 0, right: 0, itemWidth: 14, itemHeight: 3, textStyle: { fontSize: 11, color: "#6b7580" } },
      tooltip: { trigger: "axis", valueFormatter: function (v) { return Array.isArray(v) ? f2(v[1], 4) : v; } },
      xAxis: { type: "category", data: axis,
        axisLabel: { fontSize: 10, color: "#9aa5b1" }, axisLine: { lineStyle: { color: "#e3e6ea" } }, axisTick: { show: false } },
      yAxis: { type: "value", scale: true, axisLabel: { fontSize: 10, color: "#9aa5b1", formatter: function (v) { return v.toFixed(2); } },
        splitLine: { lineStyle: { color: "#f0f2f5" } } },
      series: series
    }, true);
    var warn = $("#en-dev-warn");
    if (warn) {
      var days = pos.length;
      warn.innerHTML = "<b>样本边界</b>：实盘仅运行 " + days + " 个交易日（" + (D.pos.curve && D.pos.curve.LS && D.pos.curve.LS.days && D.pos.curve.LS.days[0] || "—") + " 起），" +
        (days < 20 ? "<b>不足 20 日，年化 / Sharpe / 偏离度均不作统计推断</b>，仅作路径观察。" : "已具备初步统计意义。") +
        " 回测曲线末端 " + esc(D.bt.curve && D.bt.curve.length ? D.bt.curve[D.bt.curve.length - 1][0] : "—") + " 冻结，实盘数据来自实时台账（ledger.json），二者口径不同，衔接仅供直观比较。";
    }
  }

  /* ======================================================================
     2. 因子 IC 详情（因子实验室）
     ====================================================================== */
  var FAC_CN = {
    inv_hl: "价差回归速度", neg_adf: "协整强度", beta: "β 暴露", exp_ret: "预期收益", az: "价差 z 强度",
    z_chg10: "10日 z 变化", z_chg5: "5日 z 变化", d_sc: "空头拥挤变化", d_mfi: "资金流变化", d_ret20: "20日收益变化",
    d_rv20: "20日波动变化", d_distma: "均线偏离变化", d_ret5: "5日收益变化", d_adx: "趋势强度变化", d_ret60: "60日收益变化",
    d_si: "淡仓占比变化", rho: "残差相关", d_amihud: "非流动性变化", z_pct: "z 分位", d_rsi: "RSI 变化",
    d_ma20: "均线变化", d_boll: "布林变化", d_turnz: "换手变化", d_volratio: "量比变化", d_secrs: "行业相对强度变化", d_d2c: "回补天数变化",
    d2c: "淡仓回补天数", dd250: "250日回撤", illiq_shock: "非流动性冲击", mom12_1: "12-1 动量", pos52w: "52周位置",
    sec_rs: "行业相对强度", adx14: "ADX 趋势", adv_log: "成交额对数", ret120: "120日收益", rv60: "60日波动",
    idiovol60: "60日特质波动", maxret20: "20日最大涨幅", dpb: "市净率倒数", dy: "股息率", roe: "ROE",
    gm: "毛利率", pe: "市盈率", adv: "日均成交", size: "市值", turn: "换手率", boll: "布林带宽"
  };
  function facName(f) { return FAC_CN[f] || f; }
  function facCat(f) {
    if (/rv|vol|vola|atr|maxret|dd250|boll/i.test(f)) return "波动 / 回撤";
    if (/illiq|amihud|adv|size|turn/i.test(f)) return "流动性 / 规模";
    if (/mom|ret|pos52/i.test(f)) return "动量 / 位置";
    if (/d2c|si|short/i.test(f)) return "做空压力";
    if (/adf|rho|hl|z|coin/i.test(f)) return "协整 / 价差";
    if (/beta/i.test(f)) return "β 暴露";
    if (/exp|roe|gm|pe|pb|dy|fund/i.test(f)) return "基本面 / 预期";
    return "其他";
  }
  function facQuality(t) { var a = Math.abs(t || 0); return a >= 3 ? "强" : a >= 2 ? "中" : a >= 1 ? "弱" : "不显著"; }

  var FAC_TAB = "ls", FAC_SORT = "ic", FAC_DIR = -1;
  function facRows() {
    if (FAC_TAB === "ls") {
      var W = D.lsfac.weights || {}, SG = D.lsfac.sign || {};
      return (D.lsfac.ic || []).map(function (x) {
        return { f: x.factor, ic: x.ic, sd: x.ic_sd, ir: x.ir, t: x.t, pos: x.pos, n: x.n, w: W[x.factor] || 0, sign: SG[x.factor] };
      });
    }
    var dep = (D.lofac.deploy && D.lofac.deploy.factors) || [];
    var wm = {}, sm = {};
    dep.forEach(function (x) { wm[x.f] = x.w; sm[x.f] = x.sign; });
    return (D.lofac.ic || []).map(function (x) {
      return { f: x.factor, ic: x.ic, sd: x.ic_sd, ir: x.ir, t: x.t, pos: x.pos_share, n: x.n, w: wm[x.factor] || 0, sign: sm[x.factor] };
    });
  }
  function renderFac() {
    var host = $("#en-lab-body"); if (!host) return;
    var seg = "<div class='en-toolbar'><span class='lab'>因子族</span><span class='en-seg' id='fac-seg'>" +
      "<button data-t='ls' class='" + (FAC_TAB === "ls" ? "on" : "") + "'>配对 alpha（" + (D.lsfac.ic || []).length + "）</button>" +
      "<button data-t='lo' class='" + (FAC_TAB === "lo" ? "on" : "") + "'>Long-Only（" + (D.lofac.ic || []).length + "）</button>" +
      "</span><span class='sub' id='fac-hint'>点击列头排序 · 点击行看画像</span></div>" +
      ((D.lsfac && D.lsfac.si_align) ?
        "<div class='en-note' style='margin:0 0 10px'>✅ 淡仓因子（d_si / si_pct / si_chg4w / nsf4w / d2c / d_d2c）的 IC 已于 " +
        esc((D.lsfac.si_align || {}).recomputed || "") + " 按 <b>point-in-time 对齐</b>重算（SFC 周五披露 +7 日后才可得），" +
        "样本窗口 " + esc((D.lsfac.si_align || {}).window || "") + "；价格类因子维持原研究。详见 README「淡仓因子对齐重算」。</div>" : "");
    host.innerHTML = seg + "<div class='fac-grid'><div class='en-tblwrap'><table class='en' id='fac-tbl'></table></div><div class='fac-side' id='fac-side'></div></div>";
    $$("#fac-seg button").forEach(function (b) {
      b.addEventListener("click", function () { FAC_TAB = b.getAttribute("data-t"); renderFac(); });
    });
    drawFacTable();
  }
  function drawFacTable() {
    var tb = $("#fac-tbl"); if (!tb) return;
    var rows = facRows().slice();
    rows.sort(function (a, b) { var x = a[FAC_SORT], y = b[FAC_SORT]; if (x == null) x = -1e9; if (y == null) y = -1e9; return (x - y) * FAC_DIR; });
    var cols = [["f", "因子"], ["ic", "IC"], ["t", "t 值"], ["ir", "IR"], ["pos", "胜率"], ["n", "样本"], ["w", "合成权重"]];
    var head = "<thead><tr>" + cols.map(function (c) {
      return "<th data-k='" + c[0] + "'>" + c[1] + (FAC_SORT === c[0] ? "<span class='ar'>" + (FAC_DIR < 0 ? "↓" : "↑") + "</span>" : "") + "</th>";
    }).join("") + "</tr></thead>";
    var body = "<tbody>" + rows.map(function (r) {
      var w = num(r.w) && r.w > 0 ? "<span class='en-chip'>" + f2(r.w, 1) + "% · " + (r.sign > 0 ? "+" : "−") + "</span>" : "<span class='mut'>—</span>";
      return "<tr data-f='" + esc(r.f) + "'><td class='code'>" + esc(facName(r.f)) + "<span class='name'>" + esc(r.f) + "</span></td>" +
        "<td class='" + cls(r.ic) + "'>" + sgn(r.ic, 4) + "</td><td class='" + cls(r.t) + "'>" + sgn(r.t, 2) + "</td>" +
        "<td class='" + cls(r.ir) + "'>" + sgn(r.ir, 2) + "</td><td>" + (num(r.pos) ? f2(r.pos * 100, 1) + "%" : "—") + "</td>" +
        "<td>" + (r.n || "—") + "</td><td>" + w + "</td></tr>";
    }).join("") + "</tbody>";
    tb.innerHTML = head + body;
    $$("#fac-tbl th").forEach(function (th) {
      th.addEventListener("click", function () {
        var k = th.getAttribute("data-k");
        if (FAC_SORT === k) FAC_DIR *= -1; else { FAC_SORT = k; FAC_DIR = -1; }
        drawFacTable();
      });
    });
    $$("#fac-tbl tbody tr").forEach(function (tr) {
      tr.addEventListener("click", function () { facSide(tr.getAttribute("data-f")); });
    });
    if (rows.length) facSide(rows[0].f);
  }
  function facSide(f) {
    var host = $("#fac-side"); if (!host) return;
    var r = facRows().filter(function (x) { return x.f === f; })[0]; if (!r) return;
    var q = facQuality(r.t);
    var qcol = q === "强" ? "#1f8a5f" : q === "中" ? "#a9812f" : "#9aa5b1";
    host.innerHTML = "<h3>" + esc(facName(f)) + "</h3><div class='sub' style='font-family:monospace'>" + esc(f) + "</div>" +
      "<div class='row'><span>类别</span><b>" + facCat(f) + "</b></div>" +
      "<div class='row'><span>IC</span><b class='" + cls(r.ic) + "'>" + sgn(r.ic, 4) + "</b></div>" +
      "<div class='row'><span>IR</span><b class='" + cls(r.ir) + "'>" + sgn(r.ir, 2) + "</b></div>" +
      "<div class='row'><span>t 值</span><b class='" + cls(r.t) + "'>" + sgn(r.t, 2) + "</b></div>" +
      "<div class='row'><span>胜率</span><b>" + (num(r.pos) ? f2(r.pos * 100, 1) + "%" : "—") + "</b></div>" +
      "<div class='row'><span>样本期数</span><b>" + (r.n || "—") + "</b></div>" +
      "<div class='row'><span>合成权重</span><b>" + (num(r.w) && r.w > 0 ? f2(r.w, 1) + "%" : "未入选") + "</b></div>" +
      "<div class='row'><span>方向</span><b>" + (r.sign > 0 ? "正向" : r.sign < 0 ? "反向" : "—") + "</b></div>" +
      "<div class='row'><span>质量评级</span><b style='color:" + qcol + "'>" + q + "</b></div>" +
      "<div class='bar'><i style='width:" + Math.min(100, Math.abs(r.ic) * 400) + "%;background:" + (r.ic >= 0 ? "#c8322b" : "#1f8a5f") + "'></i></div>" +
      "<div class='en-note' style='margin-top:12px'>IC = 因子值与未来收益的横截面秩相关；IR = IC 均值 / 标准差，衡量稳定性；t = IR × √期数。" +
      "合成权重按入选因子的 |IC| 归一，方向由 IC 符号决定。" + (FAC_TAB === "lo" ? " Long-Only 采用 <b>13 因子部署集</b>（见 deploy.factors），表中未入选者仅作检验留档。" : "") + "</div>";
  }

  /* ======================================================================
     3. 配对 Screener
     ====================================================================== */
  var SC = {
    sector: "", minZ: 0, maxAdf: 9, minBeta: "", maxBeta: "",
    shortData: "any", minExpect: "", level: "", favOnly: false,
    sort: "z", dir: -1
  };
  var FAV_KEY = "longshort_screen_fav";
  function favs() { return LSget(FAV_KEY, {}); }
  function toggleFav(id) { var f = favs(); if (f[id]) delete f[id]; else f[id] = 1; LSset(FAV_KEY, f); }
  function scSectors() {
    var m = {}; ALL_PAIRS.forEach(function (p) { if (p.sec_a) m[p.sec_a] = 1; });
    return Object.keys(m).sort();
  }
  function renderSC() {
    var host = $("#en-screen-body"); if (!host) return;
    var secs = scSectors().map(function (s) { return "<option value='" + esc(s) + "'>" + esc(s) + "</option>"; }).join("");
    host.innerHTML =
      "<div class='card pad'>" +
      "<div class='en-toolbar'>" +
      "<span class='lab'>行业</span><select id='sc-sec' class='inp' style='height:34px;max-width:210px'><option value=''>全部</option>" + secs + "</select>" +
      "<span class='lab'>|z| ≥</span><input id='sc-z' class='inp' style='height:34px;width:62px' type='number' step='0.1' value='0'>" +
      "<span class='lab'>ADF ≤</span><input id='sc-adf' class='inp' style='height:34px;width:66px' type='number' step='0.1' value='9'>" +
      "<span class='lab'>β</span><input id='sc-bmin' class='inp' style='height:34px;width:60px' type='number' step='0.1' placeholder='最小'>" +
      "<input id='sc-bmax' class='inp' style='height:34px;width:60px' type='number' step='0.1' placeholder='最大'>" +
      "<span class='lab'>expect ≥</span><input id='sc-exp' class='inp' style='height:34px;width:62px' type='number' step='0.5' placeholder='%'>" +
      "</div>" +
      "<div class='en-toolbar'>" +
      "<span class='lab'>空腿淡仓</span><span class='en-seg' id='sc-flow'><button data-v='any' class='on'>不限</button><button data-v='yes'>有数据</button><button data-v='no'>无数据</button></span>" +
      "<span class='lab'>等级</span><select id='sc-lvl' class='inp' style='height:34px;width:92px'><option value=''>全部</option><option>L1</option><option>L1N</option><option>L1S</option><option>L2</option><option>L3</option></select>" +
      "<button class='clr' id='sc-favonly' style='height:34px'>&#9733; 只看收藏</button>" +
      "<button class='clr' id='sc-reset' style='height:34px'>重置</button>" +
      "<span class='sub' id='sc-count' style='margin-left:auto'></span>" +
      "</div>" +
      "<div class='en-tblwrap'><table class='en' id='sc-tbl'></table></div>" +
      "<div class='en-note'>口径：筛选基于 <b>data.js 导出的 " + ALL_PAIRS.length + " 条配对明细</b>（每只标的的 Top 对手方）；完整回测配对池 " + (D.meta.n_pairs || "—") +
      " 条在回测引擎内部，前端未逐条导出。<b>ADF ≤ 越负协整越强</b>（−3.43 强于 −2.1）。空腿淡仓来自 SFC 周度数据，" + esc((D.flow || {}).sfc_date || "—") + " 截止。<b>收藏保存在本机浏览器</b>，换设备不同步。</div>" +
      "</div>";
    $("#sc-sec").value = SC.sector; $("#sc-z").value = SC.minZ; $("#sc-adf").value = SC.maxAdf;
    $("#sc-bmin").value = SC.minBeta; $("#sc-bmax").value = SC.maxBeta; $("#sc-exp").value = SC.minExpect;
    $("#sc-lvl").value = SC.level;
    $("#sc-favonly").classList.toggle("on", SC.favOnly);
    $$("#sc-flow button").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-v") === SC.shortData); });
    function bind(id, key) { $(id).addEventListener("input", function () { SC[key] = $(id).value; drawSCTable(); }); }
    bind("#sc-sec", "sector"); bind("#sc-z", "minZ"); bind("#sc-adf", "maxAdf");
    bind("#sc-bmin", "minBeta"); bind("#sc-bmax", "maxBeta"); bind("#sc-exp", "minExpect"); bind("#sc-lvl", "level");
    $$("#sc-flow button").forEach(function (b) {
      b.addEventListener("click", function () { SC.shortData = b.getAttribute("data-v"); $$("#sc-flow button").forEach(function (x) { x.classList.toggle("on", x === b); }); drawSCTable(); });
    });
    $("#sc-favonly").addEventListener("click", function () { SC.favOnly = !SC.favOnly; this.classList.toggle("on", SC.favOnly); drawSCTable(); });
    $("#sc-reset").addEventListener("click", function () {
      SC = { sector: "", minZ: 0, maxAdf: 9, minBeta: "", maxBeta: "", shortData: "any", minExpect: "", level: "", favOnly: false, sort: "z", dir: -1 };
      renderSC();
    });
    drawSCTable();
  }
  function scFiltered() {
    var f = favs();
    return ALL_PAIRS.filter(function (p) {
      if (SC.sector && p.sec_a !== SC.sector) return false;
      if (num(SC.minZ) && Math.abs(p.z || 0) < +SC.minZ) return false;
      if (num(SC.maxAdf) && !(p.adf != null && p.adf <= +SC.maxAdf)) return false;
      if (SC.minBeta !== "" && !(p.beta != null && p.beta >= +SC.minBeta)) return false;
      if (SC.maxBeta !== "" && !(p.beta != null && p.beta <= +SC.maxBeta)) return false;
      if (SC.minExpect !== "" && !(p.expect != null && p.expect >= +SC.minExpect)) return false;
      if (SC.level && p.level !== SC.level) return false;
      if (SC.favOnly && !f[p.id]) return false;
      if (SC.shortData !== "any") {
        var has = !!(FLOW_BY[p.short_code] && FLOW_BY[p.short_code].si != null);
        if (SC.shortData === "yes" && !has) return false;
        if (SC.shortData === "no" && has) return false;
      }
      return true;
    });
  }
  function drawSCTable() {
    var tb = $("#sc-tbl"); if (!tb) return;
    var rows = scFiltered();
    var k = SC.sort, dir = SC.dir;
    rows.sort(function (a, b) { var x = a[k], y = b[k]; if (x == null) x = -1e9; if (y == null) y = -1e9; return typeof x === "string" ? x.localeCompare(y) * dir : (x - y) * dir; });
    var f = favs();
    var cols = [["", "★"], ["long_code", "多腿"], ["short_code", "空腿"], ["level", "等级"], ["sec_a", "行业"],
      ["z", "价差 z"], ["adf", "ADF"], ["beta", "β"], ["expect", "expect%"], ["alpha", "alpha"], ["shortSI", "空腿淡仓%"], ["score", "评分"]];
    var head = "<thead><tr>" + cols.map(function (c) {
      if (!c[0]) return "<th style='cursor:default'>★</th>";
      return "<th data-k='" + c[0] + "'>" + c[1] + (SC.sort === c[0] ? "<span class='ar'>" + (dir < 0 ? "↓" : "↑") + "</span>" : "") + "</th>";
    }).join("") + "</tr></thead>";
    var body = "<tbody>" + rows.map(function (p) {
      var fl = FLOW_BY[p.short_code] || {};
      var val = function (key) {
        if (key === "shortSI") return num(fl.si) ? fl.si : null;
        return p[key];
      };
      function cell(c) {
        var v = val(c[0]);
        if (c[0] === "long_code") return "<td class='code'>" + esc(p.long_code) + "<span class='name'>" + esc(p.lname) + "</span></td>";
        if (c[0] === "short_code") return "<td class='code'>" + esc(p.short_code) + "<span class='name'>" + esc(p.sname) + "</span></td>";
        if (c[0] === "level") return "<td><span class='en-chip " + esc(p.level) + "'>" + esc(p.level) + "</span></td>";
        if (c[0] === "sec_a") return "<td style='text-align:left;font-size:11.5px;color:var(--ink2)'>" + esc(p.sec_a) + "</td>";
        return "<td class='" + (num(v) ? cls(v) : "") + "'>" + (v == null ? "—" : f2(v, c[0] === "z" || c[0] === "alpha" || c[0] === "adf" ? 2 : 1)) + "</td>";
      }
      return "<tr data-id='" + esc(p.id) + "'>" +
        "<td><span class='fav " + (f[p.id] ? "on" : "") + "' data-fav='" + esc(p.id) + "'>&#9733;</span></td>" +
        cols.slice(1).map(cell).join("") + "</tr>";
    }).join("") + "</tbody>";
    tb.innerHTML = head + body;
    var cnt = $("#sc-count"); if (cnt) cnt.textContent = "命中 " + rows.length + " / " + ALL_PAIRS.length + " 条";
    $$("#sc-tbl th[data-k]").forEach(function (th) {
      th.addEventListener("click", function () {
        var kk = th.getAttribute("data-k");
        if (SC.sort === kk) SC.dir *= -1; else { SC.sort = kk; SC.dir = -1; }
        drawSCTable();
      });
    });
    $$("#sc-tbl .fav").forEach(function (s) {
      s.addEventListener("click", function (e) {
        e.stopPropagation(); toggleFav(s.getAttribute("data-fav")); drawSCTable();
      });
    });
  }

  /* ======================================================================
     4. 预警 / 规则引擎
     ====================================================================== */
  var RULE_KEY = "longshort_alert_rules";
  var RULE_DEF = [
    { id: "z", t: "价差 z 突破", unit: "≥", val: 2.5, on: true, desc: "扫描全部配对，统计 |z| 达标数量" },
    { id: "sichg", t: "淡仓 4 周变动", unit: ">", val: 30, on: true, desc: "扫描 SFC 淡仓，统计变动达标个股" },
    { id: "adf", t: "协整强度 ADF", unit: "≤", val: -3, on: false, desc: "统计 ADF 达标（协整强）的配对" },
    { id: "alpha", t: "配对 alpha", unit: "≥", val: 1, on: false, desc: "统计 alpha 达标的配对" },
    { id: "loss", t: "实盘累计亏损", unit: "≤", val: -5, on: true, desc: "实盘 LS / LO 累计收益低于阈值" }
  ];
  function rules() {
    var saved = LSget(RULE_KEY, {}), out = RULE_DEF.map(function (r) {
      if (saved[r.id]) { var s = saved[r.id]; r.val = s.val; r.on = s.on; }
      return r;
    });
    return out;
  }
  function saveRules(rs) {
    var m = {}; rs.forEach(function (r) { m[r.id] = { val: r.val, on: r.on }; }); LSset(RULE_KEY, m);
  }
  function evalRules() {
    var rs = rules(), hits = [];
    rs.forEach(function (r) {
      if (!r.on) return;
      var n = 0, detail = "", items = [];
      function legTxt(c, n) { return c + (n ? " " + n : ""); }
      function ptxt(p) { return legTxt(p.long_code, zh(p.long_code)) + " / " + legTxt(p.short_code, zh(p.short_code)); }
      if (r.id === "z") {
        var mz = ALL_PAIRS.filter(function (p) { return Math.abs(p.z || 0) >= +r.val; })
          .sort(function (a, b) { return Math.abs(b.z || 0) - Math.abs(a.z || 0); });
        n = mz.length; detail = "条配对 |z| ≥ " + r.val;
        items = mz.map(function (p) { return { txt: ptxt(p) + "  z " + sgn(p.z, 2), q: p.long_code }; });
      }
      else if (r.id === "sichg") {
        var ms = (D.flow.stocks || []).filter(function (x) { return num(x.sichg) && x.sichg > +r.val; })
          .sort(function (a, b) { return b.sichg - a.sichg; });
        n = ms.length; detail = "只个股淡仓 4 周变动 > " + r.val + "%";
        items = ms.map(function (x) { return { txt: x.code + " " + (zh(x.code) || x.name) + "  " + sgn(x.sichg, 1) + "%", fq: x.code }; });
      }
      else if (r.id === "adf") {
        var ma = ALL_PAIRS.filter(function (p) { return num(p.adf) && p.adf <= +r.val; })
          .sort(function (a, b) { return a.adf - b.adf; });
        n = ma.length; detail = "条配对 ADF ≤ " + r.val;
        items = ma.map(function (p) { return { txt: ptxt(p) + "  ADF " + f2(p.adf, 2), q: p.long_code }; });
      }
      else if (r.id === "alpha") {
        var mp = ALL_PAIRS.filter(function (p) { return num(p.alpha) && p.alpha >= +r.val; })
          .sort(function (a, b) { return b.alpha - a.alpha; });
        n = mp.length; detail = "条配对 alpha ≥ " + r.val;
        items = mp.map(function (p) { return { txt: ptxt(p) + "  α " + sgn(p.alpha, 2), q: p.long_code }; });
      }
      else if (r.id === "loss") {
        var st = D.pos.stats || {}, bad = [];
        ["LS", "LO"].forEach(function (k) { if (num(st[k] && st[k].cum) && st[k].cum * 100 <= +r.val) bad.push(k + " " + sgn(st[k].cum * 100, 2) + "%"); });
        n = bad.length; detail = bad.join("、") || "无";
      }
      if (n > 0) hits.push({ r: r, n: n, detail: detail, items: items });
    });
    return hits;
  }
  function updateBell() {
    var dot = $("#en-dot"); if (!dot) return;
    var n = evalRules().length;
    dot.style.display = n ? "block" : "none";
    dot.textContent = n;
  }
  function openDrawer() {
    $("#en-drawer").classList.add("mask");
    drawRules();
    /* 中文名表加载完成后重绘一次，让命中 chips 显示中文简称 */
    loadCN(function () { if ($("#en-drawer").classList.contains("mask")) drawRules(); });
  }
  function closeDrawer() { $("#en-drawer").classList.remove("mask"); }
  function drawRules() {
    var host = $("#en-panel"); if (!host) return;
    var rs = rules(), hits = evalRules(), hitMap = {};
    hits.forEach(function (h) { hitMap[h.r.id] = h; });
    var html = "<h2>&#128276; 预警 / 规则引擎</h2><p class='sub'>阈值与开关保存在本机。命中规则在铃铛上以红点提示，命中的具体标的点击可直达查询。</p>";
    rs.forEach(function (r) {
      var h = hitMap[r.id];
      var chips = "";
      if (h && h.items && h.items.length) {
        var MAXC = 10;
        chips = "<div class='en-chips'>" +
          h.items.slice(0, MAXC).map(function (it, i) {
            return "<span class='en-chip' data-i='" + r.id + "-" + i + "'>" + esc(it.txt) + "</span>";
          }).join("") +
          (h.items.length > MAXC ? "<span class='en-chip more'>+" + (h.items.length - MAXC) + " 只，去「配对筛选」/「存量多空图谱」查看全部</span>" : "") +
          "</div>";
      }
      html += "<div class='en-rule " + (h ? "hit" : "") + "'>" +
        "<div class='top'><span class='t'>" + esc(r.t) + "</span>" +
        "<span class='cfg' style='margin:0'>" + r.unit + " <input type='number' step='0.1' value='" + r.val + "' data-rv='" + r.id + "' style='width:70px'>" +
        "<span class='sw " + (r.on ? "on" : "") + "' data-rsw='" + r.id + "'><i></i></span></span></div>" +
        "<div class='sub'>" + esc(r.desc) + "</div>" +
        (h ? "<div class='hitline'>&#128308; 触发：" + h.detail + "</div>" : "") +
        chips +
        "</div>";
    });
    html += "<div class='en-note'>规则基于当前已发布 data.js 静态计算，页面打开时求值一次；不随盘中数据实时刷新。要看最新结果请点「更新」后再刷新本面板。点击命中的标的：个股跳转「存量多空图谱」定位、配对跳转「多空推荐」查询。</div>";
    host.innerHTML = html;
    /* 命中标的 chips：个股 → 象限图定位；配对 → 多空推荐查询 */
    $$("#en-panel .en-chip[data-i]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        var id = chip.getAttribute("data-i").split("-")[0];
        var h = hitMap[id]; if (!h) return;
        var i = +chip.getAttribute("data-i").split("-")[1];
        var it = h.items[i]; if (!it) return;
        closeDrawer();
        location.hash = it.fq ? "#fq=" + it.fq : "#q=" + it.q;
      });
    });
    $$("[data-rv]").forEach(function (inp) {
      inp.addEventListener("change", function () {
        var rs2 = rules(); rs2.forEach(function (r) { if (r.id === inp.getAttribute("data-rv")) r.val = inp.value; });
        saveRules(rs2); drawRules(); updateBell();
      });
    });
    $$("[data-rsw]").forEach(function (sw) {
      sw.addEventListener("click", function () {
        var rs2 = rules(); rs2.forEach(function (r) { if (r.id === sw.getAttribute("data-rsw")) r.on = !r.on; });
        saveRules(rs2); drawRules(); updateBell();
      });
    });
  }

  /* ======================================================================
     5. 事件时间轴
     ====================================================================== */
  function renderTL(ledger) {
    var host = $("#en-tl-body"); if (!host) return;
    var ev = [];
    function add(d, type, txt, more) { if (d) ev.push({ d: String(d).slice(0, 10), type: type, txt: txt, more: more || "" }); }
    /* 数据里程碑 */
    add(D.asof, "data", "数据截止 / 信号生成", "asof " + esc(D.asof) + " · 生成 " + esc(D.generated || "—"));
    if (D.flow.sfc_date) add(D.flow.sfc_date, "data", "SFC 淡仓数据截止", "周度合计淡仓，滞后约一周");
    if (D.bt.curve && D.bt.curve.length) add(D.bt.curve[D.bt.curve.length - 1][0], "data", "回测基准冻结日", "冻结净值 " + f2(D.bt.curve[D.bt.curve.length - 1][1], 4));
    /* 今日建仓清单 */
    (D.today.pairs || []).slice(0, 6).forEach(function (p) {
      add(D.asof, "sig", "今日建仓信号 · " + esc(p.long_code) + "/" + esc(p.short_code), esc(p.long_name || cn(p.long_code)) + " / " + esc(p.short_name || cn(p.short_code)) + " · z " + sgn(p.z, 2) + " · " + esc(p.level));
    });
    /* 台账事件 */
    (ledger && ledger.trades || []).forEach(function (t) {
      if (t.sigd) add(t.sigd, "sig", "信号日 · " + esc(t.lc) + (t.sc ? "/" + esc(t.sc) : ""), "z " + sgn(t.ze, 2) + " · " + esc(t.lvl || ""));
      if (t.od) add(t.od, "open", "开仓 · " + esc(t.ln || t.lc) + (t.sc ? " / " + esc(t.sn || t.sc) : ""), esc(t.sec || "") + " · 权重 " + sgn((t.wt || 0) * 100, 1) + "%");
      if (t.xd) add(t.xd, "close", "平仓 · " + esc(t.ln || t.lc), "收益 " + sgn((t.ret || 0) * 100, 2) + "%");
    });
    ev.sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : 0; });
    /* 按日分组，最近 6 周 */
    var byDay = {}, order = [];
    ev.forEach(function (e) { if (!byDay[e.d]) { byDay[e.d] = []; order.push(e.d); } byDay[e.d].push(e); });
    var icMap = { open: ["开", "open"], close: ["平", "close"], sig: ["信", "sig"], data: ["据", "data"] };
    var html = "<div class='card pad'><div class='en-toolbar'><span class='sub'>共 " + ev.length + " 个事件 · " + order.length + " 个日期" +
      (ledger ? " · 台账 " + ledger.trades.length + " 笔" : " · <b style='color:#a32620'>台账读取失败，仅显示数据里程碑</b>") + "</span></div>";
    if (!order.length) html += "<div class='en-empty'>暂无事件</div>";
    html += "<div class='en-tl'>";
    order.forEach(function (d) {
      html += "<div class='en-day'><div class='dt'>" + esc(d) + "</div>";
      byDay[d].forEach(function (e) {
        var ic = icMap[e.type] || ["·", "data"];
        html += "<div class='en-ev'><span class='ic " + ic[1] + "'>" + ic[0] + "</span><div class='tx'><b>" + e.txt + "</b>" +
          (e.more ? "<div class='m'>" + e.more + "</div>" : "") + "</div></div>";
      });
      html += "</div>";
    });
    html += "</div><div class='en-note'>事件来源：台账 ledger.json（信号 / 开仓 / 平仓日）+ data.js 数据里程碑（数据截止 / SFC 淡仓 / 回测冻结 / 今日建仓）。" +
      "<b>财报与除权日历未在当前数据源中提供</b>，故未纳入；如需接入需补充公司行动数据源。</div></div>";
    host.innerHTML = html;
  }
  function loadTL() {
    fetch("ledger.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (l) { renderTL(l); }).catch(function () { renderTL(null); });
  }

  /* ======================================================================
     7. 查询结果 URL hash 持久化
     ====================================================================== */
  function hashGet() {
    var h = location.hash.replace(/^#/, ""), o = {};
    h.split("&").forEach(function (kv) { var i = kv.indexOf("="); if (i > 0) o[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); });
    return o;
  }
  function hashSet(o) {
    var cur = hashGet();
    Object.keys(o).forEach(function (k) { if (o[k] == null || o[k] === "") delete cur[k]; else cur[k] = o[k]; });
    var s = Object.keys(cur).map(function (k) { return k + "=" + encodeURIComponent(cur[k]); }).join("&");
    history.replaceState(null, "", s ? "#" + s : location.pathname + location.search);
  }
  function goTab(p) {
    var b = $("#nav button[data-p='" + p + "']"); if (b) b.click();
  }
  function initHash() {
    var h = hashGet();
    /* 象限查询：#fq=CODE */
    if (h.fq) {
      goTab("flow");
      setTimeout(function () {
        var x = (D.flow.stocks || []).filter(function (s) { return s.code === h.fq; })[0];
        var inp = $("#fq");
        if (x && window.fqPick) { if (inp) inp.value = x.code; window.fqPick(x); }
      }, 260);
    }
    /* 配对查询：#q=CODE */
    if (h.q) {
      goTab("q");
      setTimeout(function () {
        var inp = $("#q"); if (inp) inp.value = h.q;
        if (window.render) window.render(h.q);
      }, 120);
    }
    /* 监听 hash 变化（浏览器前进/后退或手动改） */
    window.addEventListener("hashchange", function () {
      var h2 = hashGet();
      if (h2.fq && window.fqPick) {
        var x = (D.flow.stocks || []).filter(function (s) { return s.code === h2.fq; })[0];
        if (x) {
          goTab("flow");
          setTimeout(function () {
            var inp = $("#fq"); if (inp) inp.value = x.code;
            window.fqPick(x);
          }, 100);
        }
      }
      if (h2.q && window.render) {
        goTab("q");
        setTimeout(function () {
          var inp = $("#q"); if (inp) inp.value = h2.q;
          window.render(h2.q);
        }, 80);
      }
    });
  }
  function patchHash() {
    /* 包装主脚本的全局函数：function 声明在顶层可写，patch 对其内部调用也生效 */
    if (typeof window.render === "function") {
      var _render = window.render;
      window.render = function (code, raw) { hashSet({ q: code || "", fq: null }); return _render(code, raw); };
    }
    if (typeof window.fqPick === "function") {
      var _pick = window.fqPick;
      window.fqPick = function (x) { hashSet({ fq: x && x.code ? x.code : "", q: null }); return _pick(x); };
    }
    if (typeof window.fqClear === "function") {
      var _clear = window.fqClear;
      window.fqClear = function () { hashSet({ fq: "" }); return _clear(); };
    }
  }

  /* ------------------------------ 图表 resize ------------------------------ */
  var EN_REG = {};
  function ENresize() {
    Object.keys(EN_REG).forEach(function (k) {
      var ch = EN_REG[k];
      try { if (ch && !ch.isDisposed()) ch.resize(); } catch (e) { }
    });
  }
  window.addEventListener("resize", ENresize);

  /* ------------------------------ 启动 ------------------------------ */
  function boot() {
    buildShell();
    patchHash();
    try { renderDev(); } catch (e) { console.warn("dev", e); }
    try { renderFac(); } catch (e) { console.warn("fac", e); }
    try { renderSC(); } catch (e) { console.warn("screen", e); }
    try { loadTL(); } catch (e) { console.warn("tl", e); }
    try { updateBell(); } catch (e) { console.warn("alert", e); }
    initHash();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
