/* ============================================================================
 * technical/rank.js — 得分排名页
 *
 * 数据来自 scores.json（构建时算好、随仓库提交）。页面本身不做任何计算：
 * 只负责排序、筛选、渲染。名单=港股通全部股票（排除 ETF）；快照由 GitHub Actions
 * 每交易日收盘后自动构建推送，页面读取最新文件即可，无需手动刷新。
 * ==========================================================================*/
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var N = function (v) { return typeof v === "number" && isFinite(v); };
  var fmt = function (v, d) { return N(v) ? Number(v).toFixed(d === undefined ? 2 : d) : "—"; };
  var pctf = function (v, d) {
    return N(v) ? (v > 0 ? "+" : "") + Number(v).toFixed(d === undefined ? 1 : d) + "%" : "—";
  };
  var cls = function (v) { return N(v) ? (v > 0 ? "up" : v < 0 ? "down" : "flat") : "flat"; };

  var S = {
    rows: [],
    meta: null,
    sort: "comp_v2",
    dir: -1,
    filter: "all",
    gics: "all",
    mvBand: "all",    // 市值区间：all | lt300 | ge300 | ge1000 | ge3000
    q: "",            // 代码或名称搜索关键词
    stale: null,
    gicsMap: {}
  };

  // 市值区间 -> 判定函数；单位亿港元
  var MV_BANDS = {
    all: function (mv) { return true; },
    lt300: function (mv) { return !N(mv) || mv < 300; },
    ge300: function (mv) { return N(mv) && mv >= 300; },
    ge1000: function (mv) { return N(mv) && mv >= 1000; },
    ge3000: function (mv) { return N(mv) && mv >= 3000; }
  };
  var MV_BAND_LABEL = {
    all: "全部市值", lt300: "市值 &lt;300 亿", ge300: "市值 ≥300 亿",
    ge1000: "市值 ≥1000 亿", ge3000: "市值 ≥3000 亿"
  };

  var KEY = "hktech.rank.v1";

  // ------------------------------------------------------------------- 列定义
  // k=字段名，t=表头，s=可排序，w=列宽样式
  var COLS = [
    { k: "code", t: "代码" },
    { k: "name", t: "名称" },
    { k: "_gics", t: "GICS<br><span style='font-weight:400'>一级行业</span>" },
    { k: "comp_v2", t: "综合评分", s: true, num: true },
    { k: "sharpe_hold", t: "做多<br>Sharpe", s: true, num: true },
    { k: "sharpe_ls_hold", t: "多空<br>Sharpe", s: true, num: true },
    { k: "ret_YTD", t: "YTD", s: true, num: true },
    { k: "mv", t: "市值<br><span style='font-weight:400'>亿港元</span>", s: true, num: true },
    { k: "chg_pct", t: "日涨跌", s: true, num: true },
    { k: "rsi", t: "RSI", s: true, num: true },
    { k: "ma20_dist", t: "MA20", s: true, num: true },
    { k: "ma60_dist", t: "MA60", s: true, num: true },
    { k: "chip_profit", t: "获利盘", s: true, num: true },
    { k: "state", t: "状态", s: true, num: true }
  ];

  // ------------------------------------------------------------------ 排序值
  function val(r, k) {
    if (k === "_gics") return S.gicsMap[r.code] || r._gics || "其他";
    if (k === "state") {                       // 状态由新评分决定，按强弱给分
      var m = { "多头": 2, "偏多": 1, "中性": 0, "偏空": -1, "空头": -2 };
      var st = stateOf(r);
      return st && m[st] != null ? m[st] : null;
    }
    if (k === "name") return r.name || "";
    if (k === "code") return r.code || "";
    if (k === "mv") return N(r.mv) ? r.mv : null;
    if (k === "comp") return N(r.comp_tech) ? r.comp_tech : (N(r.comp) ? r.comp : null);
    if (k === "last_date") return r.last_date || "";
    return N(r[k]) ? r[k] : null;
  }

  // 统一 5 档结论阈值（与 analyze.js 完全一致）：≥+0.25 多头 / >+0.08 偏多 / ≥-0.08 中性 / >-0.25 偏空 / ≤-0.25 空头
  function stateOf(r) {
    if (!N(r.comp_v2)) return null;
    if (r.comp_v2 >= 0.25) return "多头";
    if (r.comp_v2 > 0.08) return "偏多";
    if (r.comp_v2 >= -0.08) return "中性";
    if (r.comp_v2 > -0.25) return "偏空";
    return "空头";
  }
  function stateTag(st) {
    if (!st) return '<span class="tag neu">—</span>';
    var k = /多/.test(st) ? "buy" : /空/.test(st) ? "sell" : "neu";
    return '<span class="tag ' + k + '">' + st + "</span>";
  }

  function isBull(r) { return N(r.comp_v2) && r.comp_v2 > 0.08; }
  function isBear(r) { return N(r.comp_v2) && r.comp_v2 < -0.08; }

  // ------------------------------------------------------------------ 筛选
  function passes(r) {
    if (S.q) {
      var q = S.q.toLowerCase();
      var codeStr = String(r.code || "").toLowerCase();
      var nameStr = String(r.name || "").toLowerCase();
      if (codeStr.indexOf(q) < 0 && nameStr.indexOf(q) < 0) return false;
    }
    if (!(MV_BANDS[S.mvBand] || MV_BANDS.all)(r.mv)) return false;
    if (S.gics && S.gics !== "all") {
      var g = S.gicsMap[r.code] || r._gics || "其他";
      if (g !== S.gics) return false;
    }
    var f = S.filter;
    if (f === "all") return true;
    if (f === "buy") return isBull(r);
    if (f === "sell") return isBear(r);
    if (f === "mid") return N(r.comp_v2) && Math.abs(r.comp_v2) <= 0.08;
    return true;
  }

  // ------------------------------------------------------------------ 渲染
  function renderKpis(rows) {
    var n = rows.length;
    var multi = rows.filter(isBull).length;
    var short = rows.filter(isBear).length;
    var comps = rows.map(function (r) { return r.comp_v2; }).filter(N);
    var avg = comps.length ? comps.reduce(function (a, b) { return a + b; }, 0) / comps.length : null;
    var pos = comps.filter(function (x) { return x > 0; }).length;
    var sh = rows.map(function (r) { return r.sharpe_hold; }).filter(N);
    var shAvg = sh.length ? sh.reduce(function (a, b) { return a + b; }, 0) / sh.length : null;

    // 最弱评分
    var worst = rows.slice().sort(function (a, b) {
      return (a.comp_v2 == null ? 9 : a.comp_v2) - (b.comp_v2 == null ? 9 : b.comp_v2);
    })[0];

    var cards = [
      ["样本", n + " 只", (S.meta && S.meta.universe === "hkconnect-stock") ? "港股通全部" : (MV_BAND_LABEL[S.mvBand] || "全部")],
      ["评分转正", multi + " 只", "占 " + (n ? Math.round(multi / n * 100) : 0) + "%"],
      ["评分为负", short + " 只", "占 " + (n ? Math.round(short / n * 100) : 0) + "%"],
      ["平均评分",
        (avg == null ? "—" : (avg > 0 ? "+" : "") + avg.toFixed(3)),
        (comps.length ? pos + "/" + comps.length + " 只为正" : "—")],
      ["做多 Sharpe 均值", fmt(shAvg, 2), sh.length + " 只可算"],
      ["最弱评分", worst && N(worst.comp_v2) ? worst.comp_v2.toFixed(2) : "—",
        worst ? worst.name + " " + worst.code : "—"]
    ];
    $("rkpis").innerHTML = cards.map(function (c) {
      return '<div class="kpi"><div class="l">' + c[0] + '</div><div class="v">' + c[1] +
        '</div><div class="s">' + c[2] + "</div></div>";
    }).join("");

    // 评分分布条（按 −1~+1 分 10 桶）
    var bins = new Array(10).fill(0);
    comps.forEach(function (x) {
      var i = Math.floor((Math.max(-1, Math.min(0.999, x)) + 1) * 5);
      bins[Math.max(0, Math.min(9, i))]++;
    });
    var mx = Math.max.apply(null, bins.concat([1]));
    var colors = ["#2f8f6b", "#4d9e7d", "#7fae97", "#b9c9be", "#dfe3e1",
                  "#f0dfd0", "#e8c0a8", "#dc9b7c", "#cf7256", "#f1543f"];
    $("distrib").innerHTML = bins.map(function (b, i) {
      var h = Math.round(b / mx * 100);
      return '<span style="flex:' + (b || 0.001) + ';background:' + colors[i] +
        '" title="' + (-1 + i * 0.2).toFixed(1) + "~" + (-0.8 + i * 0.2).toFixed(1) +
        "：" + b + ' 只"></span>';
    }).join("");
    $("distribtxt").textContent = comps.length
      ? "评分分布（左空右多）：" + bins.map(function (b, i) {
          return (-1 + i * 0.2).toFixed(1) + "~" + (-0.8 + i * 0.2).toFixed(1) + " 有 " + b + " 只";
        }).slice(0).join(" · ")
      : "";
  }

  // ------------------------------------------------------------------ 市场/板块总结
  function avg(arr) { return arr.length ? arr.reduce(function (a, b) { return a + b; }, 0) / arr.length : null; }
  function pctPos(arr) { return arr.length ? arr.filter(function (x) { return x > 0; }).length / arr.length : 0; }

  function renderSummary(rows) {
    var n = rows.length;
    var comps = rows.map(function (r) { return r.comp_v2; }).filter(N);
    var avgComp = avg(comps);
    var multi = rows.filter(isBull).length;
    var short = rows.filter(isBear).length;
    var sh = rows.map(function (r) { return r.sharpe_hold; }).filter(N);
    var ytd = rows.map(function (r) { return r.ret_YTD; }).filter(N);
    var avgSh = avg(sh), avgYtd = avg(ytd);

    // 板块聚合 —— 统一用 GICS 一级行业（修正后无"其他"），回退到粗分类
    var groups = {};
    rows.forEach(function (r) {
      var sec = S.gicsMap[r.code] || r._gics || "其他";
      if (!groups[sec]) groups[sec] = [];
      groups[sec].push(r);
    });
    var secs = Object.keys(groups).map(function (sec) {
      var g = groups[sec];
      var cps = g.map(function (r) { return r.comp_v2; }).filter(N);
      var shs = g.map(function (r) { return r.sharpe_hold; }).filter(N);
      var ytds = g.map(function (r) { return r.ret_YTD; }).filter(N);
      var mu = g.filter(isBull).length;
      return {
        name: sec, n: g.length,
        avg: avg(cps), bull: mu / g.length,
        sharpe: avg(shs), ytd: avg(ytds)
      };
    }).filter(function (s) { return s.n >= 3; })
      .sort(function (a, b) { return (b.avg || -9) - (a.avg || -9); });

    if ($("sumtitle")) $("sumtitle").textContent = "港股通多因子评分总结";
    var uniTxt = (S.meta && S.meta.universe === "hkconnect-stock") ? "港股通全部" : (MV_BAND_LABEL[S.mvBand] || "全部");
    var txt = "样本共 <b>" + n + "</b> 只" + uniTxt + "的港股。" +
      "当前平均评分 <b>" + (avgComp == null ? "—" : (avgComp > 0 ? "+" : "") + avgComp.toFixed(3)) + "</b>，" +
      "评分转正 <b>" + multi + "</b> 只（" + (n ? Math.round(multi / n * 100) : 0) + "%），" +
      "评分为负 <b>" + short + "</b> 只（" + (n ? Math.round(short / n * 100) : 0) + "%）。" +
      "做多 Sharpe 均值 <b>" + fmt(avgSh, 2) + "</b>，YTD 均值 <b>" + pctf(avgYtd, 1) + "</b>。";
    $("summarytxt").innerHTML = txt;

    // 投资建议
    var advice = "";
    var best = secs.length ? secs[0] : null;
    var worstSec = secs.length ? secs[secs.length - 1] : null;
    if (n === 0) {
      advice = "当前筛选无标的，建议放宽条件。";
    } else if (avgComp > 0.10 && pctPos(comps) > 0.5) {
      advice = "<b>整体偏多。</b>多因子评分多头占优，可关注评分靠前、做多 Sharpe 为正的个股；高 RSI/高获利盘标的注意分批。";
    } else if (avgComp < -0.05 || short > multi) {
      advice = "<b>整体偏空/谨慎。</b>空头信号占优，建议控制仓位、以防御性板块为主，等待评分转强后再加仓。";
    } else {
      advice = "<b>结构分化。</b>多空力量均衡，建议按板块择优：关注评分高、做多 Sharpe 为正的龙头；回避最弱评分板块。";
    }
    // 追加最/最差板块
    if (best && worstSec) {
      advice += " 当前<span class=\"hl\">最强：" + best.name + " " + (best.avg > 0 ? "+" : "") + best.avg.toFixed(2) + "</span>" +
        "，<span class=\"hl\">最弱：" + worstSec.name + " " + worstSec.avg.toFixed(2) + "</span>。";
    }
    $("advicetxt").innerHTML = advice;

    // 板块表
    var maxBar = 0.001;
    secs.forEach(function (s) { maxBar = Math.max(maxBar, Math.abs(s.avg || 0)); });
    $("sectable").innerHTML = "<thead><tr><th>板块</th><th>只数</th><th>平均评分</th><th>评分转正占比</th><th>做多 Sharpe</th><th>YTD</th></tr></thead><tbody>" +
      secs.map(function (s) {
        var w = Math.round(Math.abs(s.avg || 0) / maxBar * 44);
        var bar = '<span class="bar"><i class="' + (s.avg < 0 ? "neg" : "") + '" style="' +
          (s.avg < 0 ? "right:50%;width:" + w + "%" : "left:50%;width:" + w + "%") + '"></i></span>';
        return "<tr><td>" + s.name + "</td><td class=\"num\">" + s.n + "</td>" +
          '<td class="num"><b>' + (s.avg == null ? "—" : (s.avg > 0 ? "+" : "") + s.avg.toFixed(2)) + "</b> " + bar + "</td>" +
          '<td class="num">' + Math.round(s.bull * 100) + "%</td>" +
          '<td class="num ' + cls(s.sharpe) + '">' + fmt(s.sharpe, 2) + "</td>" +
          '<td class="num ' + cls(s.ytd) + '">' + pctf(s.ytd, 1) + "</td></tr>";
      }).join("") + "</tbody>";
  }

  // ---------------------------------------------------------- 新模型回测面板
  function renderModel() {
    var m = S.meta && S.meta.model_v2;
    if (!m) { $("modeltxt").textContent = "scores.json 中无新模型数据（请重跑 tools/inject_scores_v2.py）。"; return; }
    var selIr = N(m.select_ir) ? m.select_ir : null;
    $("modeltxt").innerHTML =
      "用<b>全部 " + m.n_stocks + " 只</b>样本、" + m.n_factors + " 个因子（19 技术 + 5 量价 + 5 横截面 + 12 基本面），" +
      "采用<b>科学方法</b>设定：滚动 ICIR 加权 + 贝叶斯收缩到等权 + 方向对齐（目标=样本外超额 IR，非样本内 Sharpe）。" +
      "严格三分：训练 2019–22 / 参数选择 2023–24 / <b>锁定测试 2025→</b>，测试段不参与调参。" +
      "选择段超额 IR <b class='up'>" + fmt(selIr, 2) + "</b>，且参数在选择段上按稳健平原准则挑选，测试段全程锁定不调参。";
    var oosTxt = N(m.oos_sharpe)
      ? "测试段 Sharpe " + fmt(m.oos_sharpe, 2) + "、超额 IR " + fmt(m.oos_ic, 2) +
        (m.dsr != null ? "，DSR=" + fmt(m.dsr, 2) + (m.dsr < 0.95 ? "(<0.95 统计不显著)" : "(显著)") : "")
      : "样本外数据不可用";
    $("modeladvice").innerHTML =
      "<b>解读：</b>综合评分是<b>港股通横截面排名</b>信号，权重由稳定的基本面+流动性因子 ICIR 动态决定。" + oosTxt +
      "。测试段收益主要来自 2025 牛市、2026 转负，属 beta 而非稳定 alpha；若需<b>纯技术零滞后评分</b>，可在实时分析页查看 7 因子核心技术分。";

    var yrNote = "";
    if (m.yearly && m.yearly["2025"] && m.yearly["2026"]) {
      yrNote = " · 2025 " + (m.yearly["2025"].sharpe > 0 ? "+" : "") + fmt(m.yearly["2025"].sharpe, 2) +
               " / 2026 " + (m.yearly["2026"].sharpe > 0 ? "+" : "") + fmt(m.yearly["2026"].sharpe, 2);
    }
    var rows = [
      ["选择段超额IR (2023–24)", N(selIr) ? "<b>" + fmt(selIr, 2) + "</b>" : "—"],
      ["测试段超额IR (2025→)", N(m.oos_ic) ? "<b class='up'>" + fmt(m.oos_ic, 2) + "</b>" : "—"],
      ["测试段 Sharpe / 年化 / 回撤", N(m.oos_sharpe) ? fmt(m.oos_sharpe, 2) +
        (N(m.oos_ann) ? " · " + pctf(m.oos_ann, 1) : "") + (N(m.oos_mdd) ? " · " + fmt(m.oos_mdd, 1) + "%" : "") + yrNote : "—"],
      ["DSR 多重检验校正", m.dsr != null ? fmt(m.dsr, 2) + (m.n_trials ? " (n=" + m.n_trials + ")" : "") +
        (m.dsr < 0.95 ? " · 不显著" : " · 显著") : "—"]
    ];
    $("modeltable").innerHTML = "<thead><tr><th>指标</th><th>科学ICIR模型</th></tr></thead><tbody>" +
      rows.map(function (r) {
        return "<tr><td>" + r[0] + "</td><td class='num'>" + r[1] + "</td></tr>";
      }).join("") + "</tbody>";
    $("modelfold").innerHTML = m.method ? "方法：" + m.method : "";
  }

  function renderTable() {
    var tb = $("rktable");
    var head = "<thead><tr>" + COLS.map(function (c) {
      var on = S.sort === c.k && c.s;
      return "<th" + (c.s ? ' class="s' + (on ? " on" : "") + '" data-k="' + c.k + '"' : "") + ">" +
        c.t + (c.s ? '<span class="ar">' + (on ? (S.dir < 0 ? "▼" : "▲") : "⇅") + "</span>" : "") +
        "</th>";
    }).join("") + "</tr></thead>";

    var rows = S.rows.filter(passes);
    if (!rows.length) {
      tb.innerHTML = head + '<tbody><tr><td colspan="' + COLS.length + '" class="ovempty">' +
        "当前筛选条件下没有标的。试试放宽筛选，或切到「全部」。</td></tr></tbody>";
      return;
    }

    if (S.sort) {
      rows = rows.slice().sort(function (a, b) {
        var x = val(a, S.sort), y = val(b, S.sort);
        if (typeof x === "string" || typeof y === "string") {
          x = x || ""; y = y || "";
          return x < y ? -S.dir : x > y ? S.dir : 0;
        }
        if (x == null && y == null) return 0;
        if (x == null) return 1;
        if (y == null) return -1;
        return (x < y ? -1 : x > y ? 1 : 0) * S.dir;
      });
    }

    var maxAbsV2 = 0.001;
    rows.forEach(function (r) {
      if (N(r.comp_v2)) maxAbsV2 = Math.max(maxAbsV2, Math.abs(r.comp_v2));
    });

    // 因子详情 tooltip
    function factorTip(r) {
      if (!r.f_detail) return "";
      var labels = {
        "CS — Sector momentum (20D)": "板块动量",
        "CS — Style rotation momentum": "风格轮动",
        "CS — Size factor (cap percentile)": "市值因子",
        "VP — Price-volume divergence (20D)": "量价背离",
        "VP — Volume surge (20D)": "放量强度",
        "Volume — MFI (14)": "MFI",
        "基本面·净利率": "净利率",
        "基本面·ROE平均": "ROE平均",
        "基本面·EP_pointintime": "盈利收益率EP",
        "基本面·BP_pointintime": "账面市值比BP"
      };
      var parts = [];
      for (var k in r.f_detail) {
        if (!N(r.f_detail[k])) continue;
        var v = r.f_detail[k];
        parts.push((labels[k] || k) + " " + (v > 0 ? "+" : "") + v.toFixed(2));
      }
      return parts.join(" · ");
    }

    var body = rows.map(function (r, i) {
      var barW2 = N(r.comp_v2) ? Math.abs(r.comp_v2) / maxAbsV2 * 100 : 0;
      var bar2 = N(r.comp_v2) && r.comp_v2 !== 0
        ? '<span class="bar v2"><i class="' + (r.comp_v2 < 0 ? "neg" : "") + '" style="' +
          (r.comp_v2 < 0 ? "right:50%;width:" + (barW2 / 2) + "%" : "left:50%;width:" + (barW2 / 2) + "%") +
          '"></i></span>'
        : "";
      var st = stateOf(r);
      return '<tr data-code="' + r.code + '"' + (st === "多头" || st === "偏多" ? ' class="top"' : "") + ">" +
        '<td class="cd">' + r.code +
          '<a class="rd" href="./index.html?c=' + r.code + '" title="在实时分析页重算这只" onclick="event.stopPropagation()">↗</a></td>' +
        '<td class="nm" title="' + (r.name || "") + '">' + (r.name || "—") + "</td>" +
        '<td class="gics-cell">' + (S.gicsMap[r.code] || r._gics || "—") + "</td>" +
        '<td class="num comp v2cell ' + cls(r.comp_v2) + '" title="' + factorTip(r) + '">' + bar2 +
          '<span class="numval">' +
          (N(r.comp_v2) ? (r.comp_v2 > 0 ? "+" : "") + r.comp_v2.toFixed(2) : "—") + "</span></td>" +
        '<td class="num ' + cls(r.sharpe_hold) + '">' + fmt(r.sharpe_hold, 2) + "</td>" +
        '<td class="num ' + cls(r.sharpe_ls_hold) + '">' + fmt(r.sharpe_ls_hold, 2) + "</td>" +
        '<td class="num ' + cls(r.ret_YTD) + '">' + pctf(r.ret_YTD, 1) + "</td>" +
        '<td class="num">' + fmt(r.mv, 0) + "</td>" +
        '<td class="num ' + cls(r.chg_pct) + '">' + pctf(r.chg_pct, 2) + "</td>" +
        '<td class="num">' + fmt(r.rsi, 1) + "</td>" +
        '<td class="num ' + cls(r.ma20_dist) + '">' + pctf(r.ma20_dist, 1) + "</td>" +
        '<td class="num ' + cls(r.ma60_dist) + '">' + pctf(r.ma60_dist, 1) + "</td>" +
        '<td class="num ' + (N(r.chip_profit) ? (r.chip_profit > 50 ? "up" : "down") : "") + '">' +
          (N(r.chip_profit) ? Math.round(r.chip_profit) + "%" : "—") + "</td>" +
        "<td>" + stateTag(st) + "</td>" +
        "</tr>";
    }).join("");

    tb.innerHTML = head + "<tbody>" + body + "</tbody>";

    // 表头点击排序
    Array.prototype.forEach.call(tb.querySelectorAll("th.s"), function (th) {
      th.onclick = function () {
        var k = th.dataset.k;
        if (S.sort === k) S.dir = -S.dir;
        else { S.sort = k; S.dir = (k === "rsi" || k === "code" || k === "name") ? 1 : -1; }
        save();
        renderTable();
      };
    });
  }

  function renderBar() {
    Array.prototype.forEach.call(document.querySelectorAll("#ctrls .tab"), function (b) {
      if (b.dataset.sort) b.classList.toggle("on", b.dataset.sort === S.sort);
      if (b.dataset.filter) b.classList.toggle("on", b.dataset.filter === S.filter);
      if (b.dataset.mvb) b.classList.toggle("on", b.dataset.mvb === S.mvBand);
      if (b.dataset.gics) b.classList.toggle("on", b.dataset.gics === S.gics);
    });
  }

  function renderAll() {
    var rows = S.rows.filter(passes);
    renderBar();
    renderTable();
    renderKpis(rows);
    renderSummary(rows);
    renderModel();
  }

  // ------------------------------------------------------------------ 存储
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        sort: S.sort, dir: S.dir, filter: S.filter, gics: S.gics, mvBand: S.mvBand
      }));
    } catch (e) { /* 忽略 */ }
  }
  function load() {
    try {
      var st = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!st) return;
      // 只接受当前存在的排序列（忽略已删除的 comp/ic_hold/sharpe_is 等旧 key）
      var valid = COLS.filter(function (c) { return c.s; }).map(function (c) { return c.k; }).concat(["comp"]);
      if (st.sort && valid.indexOf(st.sort) >= 0) S.sort = st.sort;
      if (st.dir) S.dir = st.dir;
      if (st.filter) S.filter = st.filter;
      if (st.mvBand && MV_BANDS[st.mvBand]) S.mvBand = st.mvBand;
      else if (st.mvFloor != null) {  // 兼容旧版：迁移旧的数值门槛
        S.mvBand = st.mvFloor >= 3000 ? "ge3000" : st.mvFloor >= 1000 ? "ge1000" : st.mvFloor >= 300 ? "ge300" : "all";
      }
      if (st.gics) S.gics = st.gics;
    } catch (e) { /* 忽略 */ }
  }

  // 生成 GICS 一级行业筛选按钮（按当前样本内的行业动态列出）
  function buildGicsBar() {
    var box = $("gicsrow");
    if (!box) return;
    var counts = {};
    S.rows.forEach(function (r) {
      var g = S.gicsMap[r.code] || "其他";
      counts[g] = (counts[g] || 0) + 1;
    });
    var order = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
    var html = '<span class="lab">GICS 行业</span>' +
      '<button class="tab gics" data-gics="all">全部</button>' +
      order.map(function (g) {
        return '<button class="tab gics" data-gics="' + g + '">' + g +
          ' <span style="opacity:.6;font-size:10.5px">' + counts[g] + '</span></button>';
      }).join("");
    box.innerHTML = html;
    // 重新绑定新生成的按钮
    Array.prototype.forEach.call(box.querySelectorAll(".tab.gics"), function (b) {
      b.onclick = function () {
        S.gics = b.dataset.gics;
        save(); renderAll();
      };
    });
  }

  // ------------------------------------------------------------------ 载入
  function setStatus(txt) { $("asof").innerHTML = txt; }

  function loadData() {
    setStatus("正在读取 scores.json …");
    var gicsP = fetch("gics_sector.json", { cache: "no-cache" })
      .then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });
    return Promise.all([fetch("scores.json", { cache: "no-cache" }), gicsP])
      .then(function (res) {
        var r = res[0];
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json().then(function (d) { return { d: d, gics: res[1] }; });
      })
      .then(function (o) {
        var d = o.d;
        if (!d || !d.rows || !d.rows.length) throw new Error("scores.json 为空");
        S.gicsMap = o.gics || {};
        S.rows = d.rows;
        buildGicsBar();
        S.meta = d;
        S.stale = null;
        $("meta").innerHTML = "<b>" + d.n + "</b> 只 · 行情至 <b>" + (d.asof || "—") +
          "</b><br>快照 " + (d.generated || "—");
        setStatus("行情至 " + (d.asof || "—") + " · 生成于 " + (d.generated || "—") +
          " · 每交易日收盘后自动更新");
        $("footstat").textContent =
          "样本 " + d.n + " 只（扫描 " + d.n_scanned + " 只报价，" +
          (d.n_pool || "—") + " 只入池，跳过 " + (d.n_skip || 0) + " 只历史不足 300 根）；" +
          "数据文件 scores.json，由 GitHub Actions 每交易日收盘后自动构建。" + (d.note || "");
        renderAll();
        return d;
      })
      .catch(function (e) {
        renderAll();
        setStatus("读取失败：" + (e && e.message ? e.message : e));
        $("rktable").innerHTML = '<tbody><tr><td class="ovempty">读取 scores.json 失败：' +
          (e && e.message ? e.message : e) +
          "<br>如果你在本地用 file:// 打开，请改用 http 服务；线上请确认 scores.json 已随仓库提交。</td></tr></tbody>";
        throw e;
      });
  }

  // ------------------------------------------------------------------ 事件
  Array.prototype.forEach.call(document.querySelectorAll("#ctrls .tab"), function (b) {
    b.onclick = function () {
      if (b.dataset.sort) {
        var k = b.dataset.sort;
        if (S.sort === k) S.dir = -S.dir; else { S.sort = k; S.dir = -1; }
      } else if (b.dataset.filter) {
        S.filter = b.dataset.filter;
      } else if (b.dataset.mvb) {
        S.mvBand = b.dataset.mvb;
      } else if (b.dataset.gics) {
        S.gics = b.dataset.gics;
      }
      save();
      renderAll();
    };
  });

  if ($("rksearch")) {
    $("rksearch").addEventListener("input", function () {
      S.q = this.value.trim();
      renderAll();
    });
  }
  load();
  loadData().catch(function () {});
})();
