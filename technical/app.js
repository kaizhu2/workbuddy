/* ============================================================================
 * live/app.js — UI shell: input → fetch → compute → render.
 * Pure client-side. No precomputed payload.
 * ==========================================================================*/
(function () {
  "use strict";
  var _origFetch = window.fetch;
  function _l1FetchTimeout(url, opts) {
    if (typeof AbortController === 'undefined') return _origFetch(url, opts);
    var ctrl = new AbortController();
    var t = setTimeout(function(){ ctrl.abort(); }, 12000);
    var o = Object.assign({}, opts || {}, { signal: ctrl.signal });
    return _origFetch(url, o).finally(function(){ clearTimeout(t); });
  }


  var D = window.LiveData, A = window.LiveAnalyze;
  var BASE = window.LiveBaseline || null;

  // 新模型评分序列 + 因子明细（离线训练快照），加载一次后复用
  var V2 = { series: null, detail: null, loading: null };
  function loadV2() {
    if (V2.loading) return V2.loading;
    V2.loading = Promise.all([
      _l1FetchTimeout("panel/v2_series.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      _l1FetchTimeout("scores.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    ]).then(function (res) {
      V2.series = res[0];
      var detail = {};
      if (res[1] && res[1].rows) {
        res[1].rows.forEach(function (row) { if (row.f_detail) detail[row.code] = row.f_detail; });
      }
      V2.detail = detail;
      return V2;
    });
    return V2.loading;
  }

  // Group membership comes from the pipeline payload (baseline.groups), not from
  // the per-stock result object, so new tickers are classified on the fly.
  // "1347.HK" / "01347" / "1347" -> "1347"
  function ovKey(code) {
    return String(code || "").toUpperCase().replace(/\.HK$/, "").replace(/^0+/, "") || String(code || "");
  }

  var AI_LIST = {};
  (function () {
    var g = BASE && BASE.groups ? BASE.groups.ai : null;
    (g && g.tickers ? g.tickers : []).forEach(function (t) {
      AI_LIST[ovKey(t)] = true;
    });
  })();
  function groupOf(code) { return AI_LIST[ovKey(code)] ? "ai" : "other"; }

  // 中国习惯：涨红跌绿
  var C = { up: window.WB.upColor(), down: window.WB.downColor(), dim: "#6b7580", ink: "#101418",
            gold: "#a9812f", blue: "#2b5f8a", grid: "#eef1f4", bg: "#ffffff" };

  var lastResult = null;
  var busy = false;

  var $ = function (id) { return document.getElementById(id); };
  var fmt = function (v, d) { d = d === undefined ? 2 : d;
    return (v === null || v === undefined || isNaN(v)) ? "—" : Number(v).toFixed(d); };
  var sfmt = function (v, d) { var s = fmt(v, d); return s === "—" ? s : (v > 0 ? "+" : "") + s; };
  var pct = function (v, d) { d = d === undefined ? 1 : d;
    return (v === null || v === undefined || isNaN(v)) ? "—" : (v > 0 ? "+" : "") + Number(v).toFixed(d) + "%"; };
  var cls = function (v) { return (v === null || v === undefined || isNaN(v)) ? "flat" : v > 0 ? "up" : v < 0 ? "down" : "flat"; };

  // -------------------------------------------------------------------- status
  function setErr(m) { $("err").textContent = m || ""; }
  function setOk(m) { $("okmsg").textContent = m || ""; }
  function loading(on, txt) {
    $("load").classList.toggle("on", !!on);
    if (txt) $("loadtxt").innerHTML = txt;
  }

  // ============================================================== main action
  function run() {
    if (busy) return;
    var q = $("manual").value.trim();
    if (!q) { setErr("请输入港股代码"); return; }
    setErr(""); setOk("");

    var code = D.parseCode(q);
    if (!code) { setErr("无法识别的代码：" + q + "（请输入 1–5 位数字或 0700.HK）"); return; }

    busy = true;
    $("go").disabled = true;
    if ($("welcome")) $("welcome").classList.add("hidden");
    $("result").classList.add("hidden");
    restored = null;
    var isNew = !ovFind(code);
    ovAddPending(code);
    renderOverview();
    if (isNew) {
      var ovt = $("overview");
      if (ovt && ovt.scrollIntoView) ovt.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    loading(true, "正在解析 <b>" + code + "</b> …");

    var t0 = performance.now();

    // 先给评分区一个占位（V2 没加载完时显示纯文字，加载完后显示快照因子）
    $("scores").innerHTML = '<div class="small" style="color:var(--dim)">⟳ 正在加载评分快照…</div>';
    loadV2().then(function () {
      renderScoresSnapshot(code, "loading");
    return D.load(q, function (n) {
      loading(true, "正在拉取 <b>" + code + "</b> 日线 … 已获取 <b>" + n + "</b> 根");
    })
      .then(function (meta) {
        loading(true, "正在拉取基准（恒生科技指数）…");
        return D.bench(function (n) {
          loading(true, "正在拉取基准（恒生科技指数）… 已获取 <b>" + n + "</b> 根");
        }).then(function (bdf) {
          loading(true, "正在用新模型计算综合评分与回测 …");
          // yield so the spinner paints
          return new Promise(function (res) { setTimeout(function () { res(bdf); }, 30); })
            .then(function (bdf2) {
              var bc = D.alignBench(bdf2, meta.df.index);
              var v2info = V2.series ? {
                dates: V2.series.dates,
                series: V2.series.series,
                asof: V2.series.asof || null,
                detail: V2.detail || {}
              } : null;
              var r = A.analyse(meta.df, bc, meta, v2info);
              r._ms = Math.round(performance.now() - t0);
              return r;
            });
        });
      })
      .then(function (r) {
        lastResult = r;
        lastDate = r.last_date;
        ovCommit(r);
        loading(false);
        render(r);
        renderOverview();
        $("result").classList.remove("hidden");
        saveState();
        setOk("已计算 " + r.code + " · " + r.bars + " 根日线 · 耗时 " + r._ms + " ms · 横截面已同步更新该行");
        if (OV.fromRow) {
          OV.fromRow = false;
          var tgt = $("ttl");
          if (tgt && tgt.scrollIntoView) tgt.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      })
      .catch(function (e) {
        loading(false);
        ovRemove(code);
        if ($("welcome")) $("welcome").classList.remove("hidden");
        setErr("加载失败：" + (e && e.message ? e.message : e) + "。请检查代码是否正确，或稍后重试。");
        renderScoresSnapshot(code, "fail");
        renderOverview();
        console.error(e);
      })
      .then(function () { busy = false; $("go").disabled = false; });
    }).catch(function (e) {
      loading(false);
      busy = false; $("go").disabled = false;
      ovRemove(code);
      setErr("加载失败：" + (e && e.message ? e.message : e));
      renderScoresSnapshot(code, "fail");
      console.error(e);
    });
  }

  // ================================================================ render all
  function render(d) {
    $("ttl").innerHTML = d.name_cn + " <em>" + d.code + ".HK · " + d.last_date +
      " · " + d.bars + " 根日线 · " + d.start + " 起</em>";
    $("meta").innerHTML = d.code + ".HK · 收盘 " + fmt(d.close, 2) + " HKD<br>计算时间 " + new Date().toLocaleString("zh-CN");
    $("gen").textContent = new Date().toLocaleString("zh-CN");

    renderKPIs(d);
    renderVerdict(d);
    renderScores(d);
    renderChipStats(d);
    renderLevels(d);
    renderIndTable(d);
    renderBT(d);
    renderIC(d);
    renderReading(d);
    renderMethod(d);

    // charts need layout; defer one frame so clientWidth is correct
    requestAnimationFrame(function () {
      drawPrice(d); drawMom(d); drawVP(d); drawEq(d);
    });
  }

  // ------------------------------------------------------------------ KPI cards
  function renderKPIs(d) {
    var items = [
      ["收盘价", fmt(d.close, 2), "HKD · " + d.last_date, cls(d.chg_pct)],
      ["日涨跌", pct(d.chg_pct, 2), "", cls(d.chg_pct)],
      ["年初至今", pct(d.ret_YTD, 1), "相对上年末", cls(d.ret_YTD)],
      ["近 1 月", pct(d.ret_1M, 1), "20 交易日", cls(d.ret_1M)],
      ["距 52 周高", pct(d.from_52h, 1), fmt(d.w52_high, 2) + " (" + d.w52_high_date + ")", cls(d.from_52h)],
      ["距 52 周低", pct(d.from_52l, 1), fmt(d.w52_low, 2) + " (" + d.w52_low_date + ")", cls(d.from_52l)],
      ["RSI(14)", fmt(d.rsi, 1), d.rsi > 70 ? "超买" : d.rsi < 30 ? "超卖" : "中性", d.rsi > 70 ? "up" : d.rsi < 30 ? "down" : "flat"],
      ["ATR 占比", fmt(d.atrp, 2) + "%", "日均波动幅度", "flat"],
      ["ADX(14)", fmt(d.adx, 1), "+DI " + fmt(d.pdi, 1) + " / −DI " + fmt(d.mdi, 1), d.pdi > d.mdi ? "up" : "down"],
      ["量比", fmt(d.vol_ratio, 2), "相对 20 日均量", "flat"]
    ];
    $("kpis").innerHTML = items.map(function (it) {
      return '<div class="kpi"><div class="l">' + it[0] + '</div><div class="v ' + it[3] + '">' + it[1] +
        '</div><div class="s">' + (it[2] || "&nbsp;") + "</div></div>";
    }).join("");
  }

  // -------------------------------------------------------------- verdict block
  function renderVerdict(d) {
    var v = d.comp;
    var el = $("vval");
    el.textContent = sfmt(v, 2);
    el.style.color = v > 0.1 ? C.up : v < -0.1 ? C.down : C.dim;
    var pos = Math.max(0, Math.min(100, (v + 0.6) / 1.2 * 100));
    $("vscale").innerHTML =
      '<i style="left:calc(' + pos + '% - 1px)"></i>' +
      '<span class="t" style="left:0">−0.6 空</span>' +
      '<span class="t" style="left:50%;transform:translateX(-50%)">0</span>' +
      '<span class="t" style="right:0">+0.6 多</span>';
    $("vstate").textContent = "结论：" + d.state;
    $("vpct").textContent = "该股历史 " + fmt(d.comp_pctile, 0) + " 分位 · 20 日前 " +
      (d.comp_20d_ago > 0 ? "+" : "") + fmt(d.comp_20d_ago, 2) +
      " · 60 日前 " + (d.comp_60d_ago > 0 ? "+" : "") + fmt(d.comp_60d_ago, 2);

    var act = d.cards.filter(function (c) { return Math.abs(c.wr) > 0; });
    var up = act.filter(function (c) { return c.score != null && (c.score * (c.wr < 0 ? -1 : 1)) > 0.15; }).length;
    var dn = act.filter(function (c) { return c.score != null && (c.score * (c.wr < 0 ? -1 : 1)) < -0.15; }).length;
    var miss = act.filter(function (c) { return c.score == null; }).length;
    var trendBias = (d.ma20_dist > 0 && d.ma60_dist > 0) ? "站上 MA20 与 MA60"
      : (d.ma20_dist < 0 && d.ma60_dist < 0) ? "位于 MA20 与 MA60 下方" : "均线多空交织";
    var macdBias = d.macd_hist > 0 ? "MACD 柱为正" : "MACD 柱为负";
    var techSnippet = d.comp_tech != null
      ? "；<b>纯技术核心 7 因子实时评分 " + sfmt(d.comp_tech, 2) + "（" + (d.tech_state || "—") + "，历史 " + fmt(d.tech_pctile, 0) + " 分位）</b>"
      : "";
    $("vtext").innerHTML =
      "价格<b>" + trendBias + "</b>（MA20 " + pct(d.ma20_dist, 1) + "，MA60 " + pct(d.ma60_dist, 1) + "），" +
      macdBias + "；当前模型 " + act.length + " 项有效因子中看多 " + up + " 项、看空 " + dn + " 项" +
      (miss ? "、快照明细未含 " + miss + " 项" : "") + "，其余中性。综合评分 <b>" +
      sfmt(v, 2) + "</b> 落在「" + d.state + "」区间" + techSnippet + "。";

    var H = d.bt.HOLD || {}, LH = (d.btLS && d.btLS.HOLD) || {};
    $("vkv").innerHTML =
      "<div>纯技术核心分(7因子)<b>" + sfmt(d.comp_tech, 2) + "</b></div>" +
      "<div>持有期超额 IC<b>" + fmt(d.ic_hold, 3) + "</b></div>" +
      "<div>做多 Sharpe<b>" + fmt(H.Sharpe, 2) + "</b></div>" +
      "<div>多空 Sharpe<b>" + fmt(LH.Sharpe, 2) + "</b></div>" +
      "<div>买入持有年化<b>" + pct(H.BH_CAGR, 1) + "</b></div>" +
      "<div>做多年化<b>" + pct(H.CAGR, 1) + "</b></div>" +
      "<div>Beta(250)<b>" + fmt(d.beta250, 2) + "</b></div>";
  }

  // -------------------------------------------------------------- score rows
  function renderScores(d) {
    function buildRows(list) {
      var maxW = Math.max.apply(null, list.map(function (x) { return Math.abs(x.wr); }).concat([0.001]));
      return list.map(function (x) {
        var snap = x.src === "snap";
        var has = x.score != null;
        var eff = has ? x.score * (x.wr < 0 ? -1 : 1) : 0;
        var sc = has ? Math.max(-1, Math.min(1, eff)) : 0;
        var wpx = Math.abs(sc) * 50;
        var col = has ? (sc > 0.15 ? C.up : sc < -0.15 ? C.down : "#6b7580") : "#6b7580";
        var left = sc >= 0 ? 50 : 50 - wpx;
        return '<div class="srow">' +
          '<div class="n">' + x.name + "<small>" + x.cat + " · 权重 " + (x.w > 0 ? "+" : "") + x.w + "%" +
          (x.wr < 0 ? "（反向）" : "") +
          (snap ? ' · <span style="color:var(--gold)">快照</span>' : "") +
          (Math.abs(x.wr) === maxW ? " · 最高" : "") + "</small></div>" +
          '<div class="b"><i style="left:' + left + "%;width:" + wpx + "%;background:" + (has ? col : "transparent") + '"></i></div>' +
          '<div class="v" style="color:' + col + '">' + (has ? (x.score > 0 ? "+" : "") + x.score.toFixed(2) : "—") + "</div>" +
          "</div>";
      }).join("");
    }
    var html = "";
    if (d.tech_cards && d.tech_cards.length) {
      html += '<div class="small" style="font-weight:700;color:var(--ink);margin:0 0 4px">★ 实时纯技术核心 7 因子（综合 ' +
        sfmt(d.comp_tech, 2) + " · " + (d.tech_state || "—") + "）</div>" + buildRows(d.tech_cards);
    }
    var c = d.cards.filter(function (x) { return Math.abs(x.wr) > 0 && x.score != null; });
    if (d.score_model === "v2" && c.length) {
      html += '<div class="small" style="font-weight:700;color:var(--dim);margin:12px 0 4px">41 因子全市场模型明细（有分项 ' +
        c.length + " 项）</div>" + buildRows(c.slice(0, 14));
    }
    $("scores").innerHTML = html || buildRows(d.cards.filter(function (x) { return Math.abs(x.wr) > 0; }));
  }

  // 行情未就绪/加载失败时的兜底：用 scores.json 的 f_detail 显示离线因子分，
  // 技术信号标「待行情」。保证「当前指标评分」区块永不空白。
  var SNAP_W = [
    ["基本面 — 净利率", "基本面", 4.57, "基本面·净利率"],
    ["基本面 — ROE 平均", "基本面", 3.16, "基本面·ROE平均"],
    ["基本面 — 盈利收益率 EP", "基本面", 2.83, "基本面·EP_pointintime"],
    ["基本面 — 账面市值比 BP", "基本面", 2.74, "基本面·BP_pointintime"],
    ["横截面 — 板块动量（20日）", "横截面", 2.51, "CS — Sector momentum (20D)"],
    ["横截面 — 市值因子（反向）", "横截面", -2.44, "CS — Size factor (cap percentile)"]
  ];
  function renderScoresSnapshot(code, stage) {
    var fd = (V2.detail && V2.detail[code]) || null;
    var head = '<div class="small" style="color:var(--dim);margin-bottom:6px">' +
      (stage === "loading" ? "⟳ 正在拉取行情并实时计算技术信号…（下方先显示离线快照因子）"
        : "⚠ 行情暂不可用，下方为训练快照的离线因子分；技术信号待行情恢复后实时计算") + "</div>";
    var rows = SNAP_W.map(function (w) {
      var name = w[0], cat = w[1], wp = w[2], raw = w[3];
      var v = fd && typeof fd[raw] === "number" ? fd[raw] : null;
      var col = v == null ? "#6b7580" : v > 0.15 ? C.up : v < -0.15 ? C.down : "#6b7580";
      var wpx = v == null ? 0 : Math.min(1, Math.abs(v)) * 50;
      var left = v == null || v >= 0 ? 50 : 50 - wpx;
      return '<div class="srow">' +
        '<div class="n">' + name + "<small>" + cat + " · 权重 " + wp + "% · <span style=\"color:var(--gold)\">快照</span></small></div>" +
        '<div class="b"><i style="left:' + left + "%;width:" + wpx + "%;background:" + (v == null ? "transparent" : col) + '"></i></div>' +
        '<div class="v" style="color:' + col + '">' + (v == null ? "—" : (v > 0 ? "+" : "") + v.toFixed(2)) + "</div>" +
        "</div>";
    }).join("");
    $("scores").innerHTML = head + rows;
  }

  // ------------------------------------------------------------------ chip text
  function renderChipStats(d) {
    var c = d.chip;
    var sup = c.support.map(function (v) { return fmt(v, 2); }).join(" / ") || "—";
    var res = c.resist.map(function (v) { return fmt(v, 2); }).join(" / ") || "—";
    var pr = c.profit_ratio;
    $("chipstats").innerHTML =
      "平均成本 <b>" + fmt(c.avg_cost, 2) + "</b>（现价" + (c.avg_cost_dist > 0 ? "高于" : "低于") +
      '成本 <b class="' + cls(c.avg_cost_dist) + '">' + pct(Math.abs(c.avg_cost_dist), 1) + "</b>） · " +
      '获利盘比例 <b class="' + (pr > 50 ? "up" : "down") + '">' + fmt(pr, 1) + "%</b> · " +
      "70% 筹码集中在 <b>" + fmt(c.conc70_low, 2) + "–" + fmt(c.conc70_high, 2) +
      "</b>（宽度 " + fmt(c.conc70_width, 1) + "%）<br>" +
      "筹码密集峰 POC <b>" + fmt(c.poc, 2) + '</b> · 下方支撑 <b class="down">' + sup +
      '</b> · 上方压力 <b class="up">' + res + "</b> · " +
      "成交真空区 <b>" + fmt(c.hole, 2) + "</b>（价格容易快速穿越）";

    // also fill the chart legend note
    var el = document.getElementById("chipnote");
    if (el) el.textContent = "";
  }

  // ------------------------------------------------------------------- levels
  function renderLevels(d) {
    var L = d.levels, c = d.chip || {};
    var rows = [
      ["筹码压力", c.resist && c.resist[1], "筹码密集区上沿"],
      ["筹码压力", c.resist && c.resist[0], "近端筹码峰"],
      ["R2", L.r2, "二次阻力（+2 ATR）"],
      ["R1", L.r1, "枢轴阻力（+1 ATR）"],
      ["MA20", d.ma20, "现价 " + pct(d.ma20_dist, 1)],
      ["MA60", d.ma60, "现价 " + pct(d.ma60_dist, 1)],
      ["MA250", d.ma250, "现价 " + pct(d.ma250_dist, 1)],
      ["20日高", L.don_hi20, "唐奇安上轨"],
      ["筹码支撑", c.support && c.support[0], "近端筹码峰"],
      ["筹码支撑", c.support && c.support[1], "筹码密集区下沿"],
      ["S1", L.s1, "枢轴支撑（−1 ATR）"],
      ["S2", L.s2, "二次支撑（−2 ATR）"],
      ["20日低", L.don_lo20, "唐奇安下轨"]
    ].filter(function (r) { return r[1] != null && r[1] !== ""; });

    var cur = d.close;
    $("lvl").innerHTML =
      "<thead><tr><th>位置</th><th>价位</th><th>距现价</th><th>含义</th></tr></thead><tbody>" +
      rows.sort(function (a, b) { return b[1] - a[1]; }).map(function (r) {
        var dist = (r[1] / cur - 1) * 100;
        return "<tr><td><b>" + r[0] + "</b></td><td class=\"num\">" + fmt(r[1], 2) + "</td>" +
          '<td class="num ' + (dist > 0 ? "up" : "down") + '">' + pct(dist, 1) + "</td>" +
          '<td style="text-align:left;color:var(--dim);font-size:12px">' + r[2] + "</td></tr>";
      }).join("") + "</tbody>";
  }

  // ------------------------------------------------------------- indicator table
  function renderIndTable(d) {
    var c = d.cards;
    $("indtable").innerHTML =
      "<thead><tr><th>指标</th><th>类别</th><th>来源</th><th>权重%</th><th>信号分</th><th>历史分位</th>" +
      "<th>加权贡献</th><th>方向</th></tr></thead><tbody>" +
      c.map(function (x) {
        var tag = x.score == null ? "<span class='tag neu'>—</span>"
          : x.score > 0.15 ? "<span class='tag buy'>多</span>"
          : x.score < -0.15 ? "<span class='tag sell'>空</span>"
          : "<span class='tag neu'>中</span>";
        var src = x.src === "snap"
          ? '<span class="tag ai" title="离线训练快照分">快照</span>'
          : '<span class="tag ot" title="浏览器按日线实时计算">实时</span>';
        return "<tr><td>" + x.name + '</td><td style="text-align:left;color:var(--dim)">' + x.cat + "</td>" +
          "<td>" + src + "</td>" +
          '<td class="num">' + (x.w || 0).toFixed(2) + "</td>" +
          '<td class="num ' + cls(x.score) + '">' + (x.score == null ? "—" : (x.score > 0 ? "+" : "") + fmt(x.score, 2)) + "</td>" +
          '<td class="num">' + (x.pctl == null ? "—" : x.pctl.toFixed(0)) + "</td>" +
          '<td class="num ' + cls(x.contrib) + '">' + (x.contrib == null ? "—" : (x.contrib > 0 ? "+" : "") + fmt(x.contrib, 3)) + "</td>" +
          "<td>" + tag + "</td></tr>";
      }).join("") +
      '<tr class="total"><td>合计（综合评分）</td><td></td><td></td>' +
      '<td class="num">' + c.reduce(function (a, b) { return a + Math.abs(b.w || 0); }, 0).toFixed(2) + "</td>" +
      '<td></td><td></td><td class="num ' + cls(d.comp) + '">' + (d.comp > 0 ? "+" : "") + fmt(d.comp, 2) + "</td><td></td></tr></tbody>";
  }

  // ---------------------------------------------------------------- backtest
  function renderBT(d) {
    var I = d.bt.IS || {}, H = d.bt.HOLD || {};
    var LI = (d.btLS && d.btLS.IS) || {}, LH = (d.btLS && d.btLS.HOLD) || {};
    var yrs = {};
    // show what the window actually is
    if (d.bars && d.start > "2019-01-01") {
      $("btnote").innerHTML = "该股 " + d.start + " 才上市，无 2019–2024 样本内区间，仅显示 2025 年以来的持有期统计";
    } else {
      $("btnote").textContent = "样本内 2019–2024 · 样本外 2025 至今";
    }

    function row4(lab, a, b, c, e, isPct) {
      function f(v) {
        if (v === null || v === undefined) return '<td class="num">—</td>';
        var s = typeof v === "number" ? (isPct ? pct(v, 1) : fmt(v, 2)) : v;
        var cl = (typeof v === "number") ? cls(v) : "";
        return '<td class="num ' + cl + '">' + s + "</td>";
      }
      return "<tr><td>" + lab + "</td>" + f(a) + f(b) + f(c) + f(e) + "</tr>";
    }

    $("bttable").innerHTML =
      "<thead><tr><th>指标</th><th>做多 · 样本内</th><th>做多 · 样本外</th><th>多空 · 样本内</th><th>多空 · 样本外</th></tr></thead><tbody>" +
      '<tr class="total"><td>策略类型</td><td class="num">仅做多</td><td class="num">仅做多</td><td class="num">多空对冲</td><td class="num">多空对冲</td></tr>' +
      row4("年化收益", I.CAGR, H.CAGR, LI.CAGR, LH.CAGR, true) +
      row4("Sharpe", I.Sharpe, H.Sharpe, LI.Sharpe, LH.Sharpe) +
      row4("Sortino", I.Sortino, H.Sortino, LI.Sortino, LH.Sortino) +
      row4("最大回撤", I.MaxDD, H.MaxDD, LI.MaxDD, LH.MaxDD, true) +
      row4("Calmar", I.Calmar, H.Calmar, LI.Calmar, LH.Calmar) +
      row4("持仓占比", I.expo, H.expo, LI.expo, LH.expo, true) +
      row4("胜率", I.hit, H.hit, LI.hit, LH.hit, true) +
      row4("交易次数", I.trades, H.trades, LI.trades, LH.trades) +
      row4("买入持有年化", I.BH_CAGR, H.BH_CAGR, LI.BH_CAGR, LH.BH_CAGR, true) +
      "</tbody>";
  }

  // --------------------------------------------------------------------- IC
  function renderIC(d) {
    function cell(v) {
      return '<td class="num ' + cls(v) + '"><b>' + fmt(v, 4) + "</b></td>";
    }
    function pcell(v) {
      return '<td class="num ' + cls(v) + '"><b>' + pct(v, 1) + "</b></td>";
    }
    $("ictable").innerHTML =
      "<thead><tr><th>指标</th><th>全样本 / 当年</th><th>样本内 (2019–24)</th><th>样本外 (2025→)</th></tr></thead><tbody>" +
      "<tr><td>IC（5 日相对恒科超额，Spearman）</td>" + cell(d.ic_all) + cell(d.ic_is) + cell(d.ic_hold) + "</tr>" +
      "<tr><td>做多 YTD 收益</td>" + pcell(d.ytd_long) + '<td class="num">—</td><td class="num">—</td></tr>' +
      "<tr><td>多空 YTD 收益</td>" + pcell(d.ytd_ls) + '<td class="num">—</td><td class="num">—</td></tr>' +
      "<tr><td>买入持有 YTD</td>" + pcell(d.bh_ytd) + '<td class="num">—</td><td class="num">—</td></tr>' +
      "<tr><td>做多超额（vs 买入持有）</td>" + pcell(d.ex_ytd_long) + '<td class="num">—</td><td class="num">—</td></tr>' +
      "<tr><td>多空超额（vs 买入持有）</td>" + pcell(d.ex_ytd_ls) + '<td class="num">—</td><td class="num">—</td></tr>' +
      "<tr><td>近 6 月相对恒生科技</td>" + pcell(d.rel_perf && d.rel_perf.length ? d.rel_perf[d.rel_perf.length - 1].v : null) +
      '<td class="num">—</td><td class="num">—</td></tr>' +
      "</tbody>";
  }

  // ------------------------------------------------------------ narrative text
  function renderReading(d) {
    var L = d.levels, atr = d.atr || 0;
    var txt = [];
    txt.push("<b>趋势结构：</b>均线排列为「" + ({ bull: "多头排列", bear: "空头排列", mixed: "交织" }[d.stack]) +
      "」，价格相对 MA250 为 " + pct(d.ma250_dist, 1) + "，MA20 斜率 " + fmt(d.ma20_slope, 2) +
      "%（20 日）、MA60 斜率 " + fmt(d.ma60_slope, 2) + "%。");
    txt.push("<b>动量与超买超卖：</b>RSI " + fmt(d.rsi, 1) + "，" +
      (d.rsi > 70 ? "进入超买区，追高风险上升" : d.rsi < 30 ? "进入超卖区，存在技术性反弹条件" : "处于中性区间") +
      "；KD 的 K 值 " + fmt(d.stoch_k, 1) + "，威廉 %R " + fmt(d.willr, 1) + "，CCI " + fmt(d.cci, 1) + "。");
    txt.push("<b>量能：</b>当日量能为 20 日均量的 " + fmt(d.vol_ratio, 2) + " 倍，MFI " + fmt(d.mfi, 1) +
      "，OBV 偏离 " + fmt(d.obv_z, 2) + " 个标准差。");
    txt.push("<b>波动与区间：</b>ATR 为 " + fmt(atr, 2) + "（占价 " + fmt(d.atrp, 2) + "%），20 日历史波动率 " +
      fmt(d.hv20, 1) + "%；枢轴区间为 <b>" + fmt(L.s1, 2) + " – " + fmt(L.r1, 2) + "</b>，1×ATR 参考波动带 " +
      fmt(d.close - atr, 2) + " – " + fmt(d.close + atr, 2) + "。");
    if (d.rel_perf && d.rel_perf.length) {
      txt.push("<b>相对表现：</b>与恒生科技指数的 60 日相关系数 " + fmt(d.corr60, 2) + "，Beta " + fmt(d.beta250, 2) + "；" +
        d.rel_perf.map(function (x) { return x.p + " 相对 " + pct(x.v, 1); }).join("，") + "。");
    }
    var action = d.comp >= 0.25 ? "评分已进入多头区间，可考虑顺势配置，跌破 S1 或评分回落至 +0.08 以下减仓。"
      : d.comp <= -0.25 ? "评分处于空头区间，趋势策略宜回避，站回 R1 并伴随量能放大再评估反转。"
      : "评分位于偏多/中性/偏空过渡带（±0.25 内），宜结合纯技术核心分与关键价位（S1/R1）分批应对。";
    txt.push("<b>操作含义：</b>" + action);

    var c = d.chip;
    if (c) {
      var costPos = c.avg_cost_dist > 0
        ? "现价高于平均成本 " + pct(c.avg_cost_dist, 1) + "，<b>整体处于浮盈状态</b>，获利盘 " + fmt(c.profit_ratio, 1) + "%"
        : "现价低于平均成本 " + pct(Math.abs(c.avg_cost_dist), 1) + "，<b>整体处于套牢状态</b>，获利盘仅 " + fmt(c.profit_ratio, 1) + "%";
      txt.push("<b>筹码结构：</b>" + costPos + "；筹码密集峰在 <b>" + fmt(c.poc, 2) + "</b>，" +
        (c.support.length ? "下方支撑 <b>" + c.support.map(function (v) { return fmt(v, 2); }).join("、") + "</b>（前期筹码密集区，回踩时易获承接）；" : "下方暂无密集筹码承接；") +
        (c.resist.length ? "上方压力 <b>" + c.resist.map(function (v) { return fmt(v, 2); }).join("、") + "</b>（套牢盘解套抛压区）；" : "上方暂无套牢盘压制；") +
        "成交真空区位于 " + fmt(c.hole, 2) + "，价格经过该区间时容易快速穿越。");
    }
    $("reading").innerHTML = txt.join("<br>");
  }

  // ------------------------------------------------------------------ method
  function renderMethod(d) {
    var regNote = "";
    if (BASE && BASE.newco && BASE.newco[d.code + ".HK"]) {
      var nc = BASE.newco[d.code + ".HK"];
      var bch = (BASE.newco_bench || {});
      var lifts = Object.keys(bch).map(function (t) { return bch[t].lift_oos; });
      var neg = lifts.filter(function (v) { return v <= 0; }).length;
      var iw = nc.is_window, ow = nc.oos_window;
      regNote =
        '<li><b style=\'color:var(--gold)\'>该股属于「短历史新上市」。</b> 它 ' + d.start + ' 才上市，2019–2024 的样本内窗口为空，' +
        "所以离线报告与本页的「IS Sharpe」都是「—」，只有 2025 年以来的持有期统计可读。" +
        "我们把同一套 19 信号在它自己的序列上重新拟合了权重（<b>" + iw[0] + " → " + iw[1] +
        " 拟合，后半段 " + ow[0] + " → " + ow[1] + " 检验</b>）：拟合段目标值提升 <b>" +
        fmt(nc.lift_is, 1) + "</b>，但检验段变化 <b>" + fmt(nc.lift_oos, 2) + "</b>。" +
        "对照实验：把同样的重拟合流程套到 " + Object.keys(bch).length + " 只老股上，" + neg + " 只的检验段同样<b>没有</b>改善。" +
        "结论——这段「提升」来自几个月样本的过拟合，<b>所以本页仍按组权重计算，不采用重拟合结果</b>。</li>";
    }
    var isV2 = d.score_model === "v2";
    $("methodblock").innerHTML =
      '<h2>方法论 <em>综合评分从哪里来</em></h2>' +
      '<div class="panel"><ol style="margin:0;padding-left:20px;font-size:13.5px">' +
      "<li><b>实时纯技术核心模型（7 因子，零快照滞后）</b>：严格在 2019–2024（150 只港股通高流动性标的）上筛选全正正交纯技术因子" +
      "（52周新高距离、多均线结构、20日量加权 CLV、60日低波动防御、60日风险调整动量、肯特纳突破、5日短期反转），" +
      "ICIR 贝叶斯收缩加权。2025–2026 锁定样本外做多 Sharpe <b>+1.79</b>（5日）/ <b>+2.13</b>（10日缓冲），最大回撤由旧版 −19.4% 降至 −10.2% / −5.3%。</li>" +
      "<li><b>全市场 41 因子科学 ICIR 模型（v4）</b>：19 技术 + 5 量价 + 5 横截面 + 12 基本面（点时对齐），" +
      "训练 2019–22 / 参数选择 2023–24 / 锁定测试 2025→，测试段超额 IR <b>+1.73</b>、Sharpe <b>+0.94</b>（DSR=0.58，2025 牛市主导）。</li>" +
      "<li><b>本页评分与结论口径</b>：" + (isV2
        ? "主评分与<b>得分排名页同源</b>（41 因子每日横截面评分序列），同时实时计算<b>7 因子纯技术核心评分</b>消除快照滞后。两页共用统一 5 档结论阈值（≥+0.25 多头 / >+0.08 偏多 / ±0.08 中性 / >-0.25 偏空 / ≤-0.25 空头）。"
        : "该股不在离线快照样本内，直接采用<b>7 因子纯技术核心模型</b>全实时计算评分与结论。") + "</li>" +
      "<li><b>口径说明</b>：综合评分是<b>全市场横向排名</b>信号（做多相对强的、回避相对弱的），与逐股择时不同；" +
      "回测表为按该评分在该股自身序列上的做多/多空表现，请把 Sharpe 与 IC 一并阅读。</li>" +
      "<li><b>因子明细来源</b>：综合评分与横截面/量价因子分来自离线训练快照（随仓库提交）；" +
      "技术信号的分值在浏览器里由原始日线现算，两者口径一致。</li>" +
      "</ol></div>";

    $("caveat").innerHTML =
      "<b>关于适用范围：</b>新模型评分是<b>全市场横截面排名</b>，主要用途是横向比较与筛选；" +
      "用于单只股票择时（本页回测）仅供参考。样本外（2025→）表现偏弱，评分不等于投资建议，请结合基本面与 risk control 独立判断。";
  }

  /* ============================================================== canvas code */
  function prep(cv, h) {
    var dpr = window.devicePixelRatio || 1;
    var w = cv.clientWidth || 800;
    cv.width = w * dpr; cv.height = h * dpr;
    cv.style.height = h + "px";
    var x = cv.getContext("2d"); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, h);
    return { x: x, w: w, h: h };
  }

  function drawPrice(d) {
    var cv = $("cvPrice");
    var H = Math.max(360, Math.min(520, Math.round(cv.clientWidth * 0.45)));
    var g = prep(cv, H), x = g.x, w = g.w, h = g.h;
    var p = { t: 14, r: 52, b: 64, l: 8 };
    var ch = d.chart, n = ch.d.length;
    var lows = ch.l.filter(function (v) { return v != null; });
    var highs = ch.h.filter(function (v) { return v != null; });
    var lo = Math.min.apply(null, lows), hi = Math.max.apply(null, highs);
    var pad = (hi - lo) * 0.07, y0 = lo - pad, y1 = hi + pad;
    var iw = w - p.l - p.r, ih = h - p.t - p.b;
    var X = function (i) { return p.l + iw * i / (n - 1); };
    var Y = function (v) { return p.t + ih * (1 - (v - y0) / (y1 - y0)); };

    x.font = "10px Inter,sans-serif"; x.fillStyle = C.dim; x.textAlign = "right";
    for (var i = 0; i <= 4; i++) {
      var v = y0 + (y1 - y0) * i / 4, y = Y(v);
      x.strokeStyle = C.grid; x.beginPath(); x.moveTo(p.l, y); x.lineTo(w - p.r, y); x.stroke();
      x.fillText(v.toFixed(1), w - 4, y - 3);
    }

    // volume sub-panel
    var vTop = p.t + ih + 8, vH = p.b - 34;
    var vols = ch.vol.filter(function (q) { return q > 0; });
    var vmax = Math.max.apply(null, vols);
    for (var i2 = 0; i2 < n; i2++) {
      var upv = ch.c[i2] >= ch.o[i2];
      x.fillStyle = upv ? "rgba(241,84,63,.30)" : "rgba(47,191,113,.30)";
      var bh = vH * ch.vol[i2] / vmax;
      x.fillRect(X(i2) - 1, vTop + vH - bh, 2.0, bh);
    }

    // candles
    var bw = Math.max(1.2, Math.min(6, iw / n * 0.62));
    for (var i3 = 0; i3 < n; i3++) {
      var up = ch.c[i3] >= ch.o[i3], col = up ? C.up : C.down;
      x.strokeStyle = col; x.fillStyle = col;
      x.beginPath(); x.moveTo(X(i3), Y(ch.h[i3])); x.lineTo(X(i3), Y(ch.l[i3])); x.lineWidth = 1; x.stroke();
      var yo = Y(ch.o[i3]), yc = Y(ch.c[i3]);
      var top = Math.min(yo, yc), bh2 = Math.max(1, Math.abs(yc - yo));
      x.fillRect(X(i3) - bw / 2, top, bw, bh2);
    }

    // MAs
    function line(arr, color, lw) {
      x.strokeStyle = color; x.lineWidth = lw || 1.2; x.beginPath();
      var st = false;
      for (var j = 0; j < n; j++) {
        var vv = arr[j];
        if (vv == null) { st = false; continue; }
        if (!st) { x.moveTo(X(j), Y(vv)); st = true; } else x.lineTo(X(j), Y(vv));
      }
      x.stroke();
    }
    line(ch.ma20, C.gold); line(ch.ma60, C.blue); line(ch.ma250, "#9aa5b1");

    // composite overlay
    var cs = ch.comp.filter(function (q) { return q != null; });
    var cmin = Math.min(-0.4, Math.min.apply(null, cs));
    var cmax = Math.max(0.4, Math.max.apply(null, cs));
    var yTop = p.t, yBot = p.t + ih * 0.34;
    var YC = function (val) { return yBot - (val - cmin) / (cmax - cmin) * (yBot - yTop); };
    x.strokeStyle = "rgba(176,124,240,.85)"; x.lineWidth = 1.6; x.beginPath();
    var st2 = false;
    for (var i4 = 0; i4 < n; i4++) {
      var v4 = ch.comp[i4];
      if (v4 == null) { st2 = false; continue; }
      if (!st2) { x.moveTo(X(i4), YC(v4)); st2 = true; } else x.lineTo(X(i4), YC(v4));
    }
    x.stroke();
    x.setLineDash([3, 3]); x.strokeStyle = "rgba(176,124,240,.35)"; x.beginPath();
    x.moveTo(p.l, YC(0)); x.lineTo(w - p.r, YC(0)); x.stroke(); x.setLineDash([]);
    x.fillStyle = "#b07cf0"; x.textAlign = "left"; x.fillText("评分", w - p.r + 4, YC(0) + 3);

    // x labels
    x.fillStyle = C.dim; x.textAlign = "center";
    var step = Math.ceil(n / 7);
    for (var i5 = 0; i5 < n; i5 += step) x.fillText(ch.d[i5].slice(2, 7), Math.max(20, Math.min(w - 20, X(i5))), h - p.b + 14);
    x.fillText("成交量", p.l + 2, vTop + vH + 12);

    var lastY = Y(ch.c[n - 1]);
    x.strokeStyle = "rgba(16,20,24,.28)"; x.setLineDash([4, 4]);
    x.beginPath(); x.moveTo(p.l, lastY); x.lineTo(w - p.r, lastY); x.stroke(); x.setLineDash([]);
    x.fillStyle = C.ink; x.textAlign = "left"; x.fillText(ch.c[n - 1].toFixed(2), w - p.r + 4, lastY - 3);
  }

  function drawMom(d) {
    var g = prep($("cvMom"), 300), x = g.x, w = g.w, h = g.h;
    var ch = d.chart, n = ch.d.length, p = { t: 12, r: 44, b: 24, l: 6 };
    var iw = w - p.l - p.r, X = function (i) { return p.l + iw * i / (n - 1); };
    var h1 = h * 0.52, h2 = h * 0.42;
    var Y1 = function (v) { return p.t + h1 * (1 - v / 100); };
    [30, 50, 70].forEach(function (lv) {
      x.strokeStyle = lv === 50 ? C.grid : "rgba(217,169,74,.22)"; x.beginPath();
      x.moveTo(p.l, Y1(lv)); x.lineTo(w - p.r, Y1(lv)); x.stroke();
      x.fillStyle = C.dim; x.textAlign = "right"; x.font = "10px Inter"; x.fillText(lv, w - p.r - 2, Y1(lv) - 2);
    });
    x.strokeStyle = C.gold; x.lineWidth = 1.5; x.beginPath();
    var st = false;
    ch.rsi.forEach(function (v, i) {
      if (v == null) { st = false; return; }
      if (!st) { x.moveTo(X(i), Y1(v)); st = true; } else x.lineTo(X(i), Y1(v));
    });
    x.stroke();
    x.fillStyle = C.gold; x.textAlign = "left"; x.fillText("RSI 14", p.l + 2, p.t + 10);

    var hmax = Math.max(0.001, Math.max.apply(null, ch.hist.map(function (v) { return v == null ? 0 : Math.abs(v); })));
    var base = p.t + h1 + 16 + h2 * 0.55;
    var Y2 = function (v) { return base - v / hmax * (h2 * 0.5); };
    x.strokeStyle = C.grid; x.beginPath(); x.moveTo(p.l, base); x.lineTo(w - p.r, base); x.stroke();
    var bw = Math.max(1, Math.min(4, iw / n * 0.6));
    ch.hist.forEach(function (v, i) {
      if (v == null) return;
      x.fillStyle = v >= 0 ? "rgba(241,84,63,.8)" : "rgba(47,191,113,.8)";
      var y = Y2(v); x.fillRect(X(i) - bw / 2, Math.min(y, base), bw, Math.abs(y - base));
    });
    x.fillStyle = C.dim; x.textAlign = "left"; x.fillText("MACD 柱", p.l + 2, p.t + h1 + 12);
  }

  function drawVP(d) {
    var g = prep($("cvVP"), 320), x = g.x, w = g.w, h = g.h;
    var vp = d.chip, n = vp.px.length, p = { t: 16, r: 64, b: 22, l: 6 };
    var iw = w - p.l - p.r, ih = h - p.t - p.b;
    var vmax = Math.max.apply(null, vp.v);
    var lo = vp.px[0], hi = vp.px[n - 1];
    var Y = function (v) { return p.t + ih * (1 - (v - lo) / (hi - lo)); };

    if (vp.conc70_low != null) {
      x.fillStyle = "rgba(176,124,240,.07)";
      x.fillRect(p.l, Y(vp.conc70_high), iw, Math.abs(Y(vp.conc70_low) - Y(vp.conc70_high)));
    }
    var bin = (hi - lo) / n;
    vp.px.forEach(function (px, i) {
      var y = Y(px);
      var bw = iw * vp.v[i] / vmax * 0.95;
      var isPoc = Math.abs(px - vp.poc) < bin;
      var isSup = vp.support.some(function (s) { return Math.abs(s - px) < bin; });
      var isRes = vp.resist.some(function (s) { return Math.abs(s - px) < bin; });
      var col = "rgba(74,140,247,.32)";
      if (isPoc) col = "rgba(217,169,74,.80)";
      else if (isSup) col = "rgba(47,191,113,.62)";
      else if (isRes) col = "rgba(241,84,63,.62)";
      x.fillStyle = col;
      x.fillRect(p.l, y - ih / n * 0.82, bw, ih / n * 0.78);
    });

    function ref(v, col, lab, dash) {
      if (v == null) return;
      var y = Y(v);
      x.strokeStyle = col; x.lineWidth = 1.2; x.setLineDash(dash || [4, 3]);
      x.beginPath(); x.moveTo(p.l, y); x.lineTo(w - p.r, y); x.stroke(); x.setLineDash([]);
      x.fillStyle = col; x.font = "10px Inter"; x.textAlign = "left";
      x.fillText(lab + " " + v.toFixed(2), w - p.r + 4, y + 3);
    }
    ref(d.close, "#101418", "现价");
    ref(vp.avg_cost, "#b07cf0", "成本");
    ref(vp.poc, "rgba(217,169,74,.9)", "POC", [2, 3]);

    x.font = "10px Inter"; x.textAlign = "right"; x.fillStyle = C.dim;
    for (var i = 0; i <= 4; i++) {
      var v = lo + (hi - lo) * i / 4; x.fillText(v.toFixed(1), w - p.r - 2, Y(v) + 3);
    }
  }

  function drawEq(d) {
    var g = prep($("cvEq"), 290), x = g.x, w = g.w, h = g.h;
    var e = d.eq_curve;
    if (!e || !e.d || e.d.length < 2) {
      x.fillStyle = C.dim; x.font = "12px Inter"; x.textAlign = "center";
      x.fillText("历史长度不足，无法绘制净值曲线", w / 2, h / 2);
      return;
    }
    var n = e.d.length, p = { t: 14, r: 52, b: 26, l: 6 };
    var iw = w - p.l - p.r, ih = h - p.t - p.b;
    var all = e.s.concat(e.b, e.ls || []).filter(function (v) { return v != null; });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = (hi - lo) * 0.08 || 0.05;
    var X = function (i) { return p.l + iw * i / (n - 1); };
    var Y = function (v) { return p.t + ih * (1 - (v - lo + pad) / (hi - lo + 2 * pad)); };

    x.strokeStyle = C.grid; x.font = "10px Inter"; x.fillStyle = C.dim; x.textAlign = "right";
    for (var i = 0; i <= 4; i++) {
      var v = lo - pad + (hi - lo + 2 * pad) * i / 4, y = Y(v);
      x.beginPath(); x.moveTo(p.l, y); x.lineTo(w - p.r, y); x.stroke(); x.fillText(v.toFixed(2), w - 4, y - 3);
    }
    function dr(arr, color, lw, dash) {
      x.strokeStyle = color; x.lineWidth = lw;
      x.setLineDash(dash || []); x.beginPath();
      arr.forEach(function (v, i) { if (v == null) return; i ? x.lineTo(X(i), Y(v)) : x.moveTo(X(i), Y(v)); });
      x.stroke(); x.setLineDash([]);
    }
    dr(e.b, "#9aa5b1", 1.2); dr(e.s, C.gold, 1.9);
    if (e.ls) dr(e.ls, "#4a8cf7", 1.5, [5, 3]);

    x.fillStyle = C.dim; x.textAlign = "center";
    var step = Math.ceil(n / 6);
    e.d.forEach(function (v, i) { if (i % step === 0) x.fillText(v.slice(2, 7), Math.max(20, Math.min(w - 20, X(i))), h - 8); });
  }

  // ------------------------------------------------------------------- wiring
  $("go").onclick = run;
  $("manual").addEventListener("keydown", function (e) { if (e.key === "Enter") run(); });
  $("reload").onclick = function () { if (lastResult) run(); else run(); };

  // =========================================================== cross-section
  // The table is a *comparison tray*: nothing is prefilled. Every ticker you
  // analyse in the tool appends one row (in input order); re-analysing the
  // same ticker refreshes that row in place. Rows can be removed one by one
  // or cleared wholesale.
  var OV = { sort: "default", filter: "all", rows: [], sel: null, fromRow: false };
  var lastDate = null;

  var OV_COLS = [
    ["代码", null], ["名称", null], ["收盘", null], ["日涨跌", null],
    ["YTD", null], ["距52高", null], ["RSI", null], ["ADX", null], ["MA20", null], ["MA60", null],
    ["综合评分", null], ["分位", null], ["状态", null], ["获利盘", null],
    ["做多<br>Sharpe", null],
    ["多空<br>Sharpe", null],
    ["", null]
  ];

  // shared with run(): the key a ticker is filed under

  // ---------------------------------------------------------------- 本地记忆
  // 对比表 + 上次详情存在 localStorage：刷新、关标签页再回来都还在。
  // 只存展示需要的字段（丢掉 _o/_comp/_dates 这些几千点的中间数组），
  // 详情额外保留 chart（约 60–80 KB），超限就只恢复表格、不恢复详情。
  var LS_KEY = "hktech.ov.v1";
  var LS_DETAIL_MAX = 900 * 1024;
  var restored = null;

  function slimRec(r, keepChart) {
    var o = {}, k;
    for (k in r) {
      if (!Object.prototype.hasOwnProperty.call(r, k)) continue;
      if (k === "_o" || k === "_comp" || k === "_dates") continue;
      if (!keepChart && k === "chart") continue;
      o[k] = r[k];
    }
    return o;
  }

  function saveState() {
    try {
      var rows = OV.rows.filter(function (r) { return !!r.rec; }).map(function (r) {
        return { key: r.key, code: r.code, rec: slimRec(r.rec, false) };
      });
      var det = null;
      if (lastResult) {
        var d = slimRec(lastResult, true);
        try { if (JSON.stringify(d).length <= LS_DETAIL_MAX) det = d; } catch (e) { det = null; }
      }
      if (!rows.length) { localStorage.removeItem(LS_KEY); return; }
      localStorage.setItem(LS_KEY, JSON.stringify({
        v: 1, saved: Date.now(), date: lastDate || null,
        rows: rows, detail: det, sel: OV.sel || null,
        sort: OV.sort, filter: OV.filter
      }));
    } catch (e) { /* 隐私模式 / 配额满：静默降级，不影响主流程 */ }
  }

  function restoreState() {
    var raw;
    try { raw = localStorage.getItem(LS_KEY); } catch (e) { return false; }
    if (!raw) return false;
    var st;
    try { st = JSON.parse(raw); } catch (e) { return false; }
    if (!st || !st.rows || !st.rows.length) return false;

    OV.rows = st.rows.filter(function (r) { return r && r.code && r.rec; })
      .map(function (r) { return { key: r.key || ovKey(r.code), code: r.code, rec: r.rec, pending: false }; });
    OV.sort = st.sort || "default";
    OV.filter = st.filter || "all";
    OV.sel = st.sel || null;
    lastDate = st.date || (OV.rows[0].rec.last_date || null);
    restored = { n: OV.rows.length, saved: st.saved || null, detail: !!st.detail };

    // 同步筛选/排序按钮的选中态
    Array.prototype.forEach.call(document.querySelectorAll("#ovbar .tab"), function (b) {
      if (b.dataset.sort) b.classList.toggle("on", b.dataset.sort === OV.sort);
      if (b.dataset.filter) b.classList.toggle("on", b.dataset.filter === OV.filter);
    });

    if (st.detail) {
      lastResult = st.detail;
      if ($("welcome")) $("welcome").classList.add("hidden");
      $("result").classList.remove("hidden");
      try { render(st.detail); } catch (e) { console.warn("恢复详情失败", e); }
      setOk("已恢复上次的对比表与 " + st.detail.code + " 的详情（缓存，点「刷新行情」重新拉取）");
    } else if (OV.rows.length) {
      setOk("已恢复上次的对比表（" + OV.rows.length + " 只），点任意一行可重新计算详情");
    }
    return true;
  }

  function ovFind(code) {
    var k = ovKey(code);
    for (var i = 0; i < OV.rows.length; i++) if (OV.rows[i].key === k) return OV.rows[i];
    return null;
  }

  function ovRemove(code) {
    var k = ovKey(code);
    OV.rows = OV.rows.filter(function (r) { return r.key !== k; });
    if (OV.sel && ovKey(OV.sel) === k) OV.sel = null;
    saveState();
  }

  function ovAddPending(code) {
    var k = ovKey(code);
    var row = ovFind(code);
    if (!row) {
      row = { key: k, code: code, rec: null, pending: true, justAdded: true };
      OV.rows.push(row);
    } else {
      row.pending = true;
    }
    OV.sel = code;
    return row;
  }

  function ovCommit(r) {
    var row = ovFind(r.code);
    if (!row) {
      row = { key: ovKey(r.code), code: r.code, rec: null, pending: false, justAdded: true };
      OV.rows.push(row);
    }
    row.rec = r;
    row.pending = false;
    row.code = r.code;
    OV.sel = r.code;
    saveState();
  }

  function sortVal(rec, key) {
    if (!rec) return null;
    if (key === "comp") return rec.comp;
    if (key === "ytd") return rec.ret_YTD;
    if (key === "rsi") return rec.rsi;
    if (key === "from52h") return rec.from_52h;
    return null;
  }

  function passes(rec, f) {
    if (f === "all") return true;
    if (!rec) return true;
    if (f === "ai") return groupOf(rec.code) === "ai";
    if (f === "other") return groupOf(rec.code) !== "ai";
    var st = rec.state || "";
    if (f === "buy") return st === "偏多" || st === "多头";
    if (f === "sell") return st === "偏空" || st === "空头";
    return true;
  }

  function stateTag(st) {
    if (!st) return '<span class="tag neu">—</span>';
    var k = /多/.test(st) ? "buy" : /空/.test(st) ? "sell" : "neu";
    return '<span class="tag ' + k + '">' + st + "</span>";
  }

  function ovHead() {
    return "<thead><tr>" + OV_COLS.map(function (c) { return "<th>" + c[0] + "</th>"; }).join("") + "</tr></thead>";
  }

  function renderOverview() {
    var tb = $("ovtable");
    var head = ovHead();

    if (!OV.rows.length) {
      tb.innerHTML = head + '<tbody><tr><td colspan="' + OV_COLS.length + '" class="ovempty">' +
        "还没有标的。在上方输入港股代码并点击「分析」，每分析一只就会在上表追加一行，用于横向对比。<br>" +
        "支持 1–5 位数字（700 / 0700 / 00700）、0700.HK 写法，或 HSTECH / HSI 指数。</td></tr></tbody>";
      ovFoot();
      return;
    }

    var rows = OV.rows.filter(function (row) { return passes(row.rec, OV.filter); });
    if (OV.sort !== "default") {
      var k = OV.sort;
      rows = rows.slice().sort(function (a, b) {
        var x = sortVal(a.rec, k), y = sortVal(b.rec, k);
        if (x == null && y == null) return 0;
        if (x == null) return 1; if (y == null) return -1;
        return y - x;
      });
    }

    if (!rows.length) {
      tb.innerHTML = head + '<tbody><tr><td colspan="' + OV_COLS.length + '" class="ovempty">当前筛选条件下没有标的。</td></tr></tbody>';
      ovFoot();
      return;
    }

    var body = rows.map(function (row) {
      var d = row.rec || {}, isSel = OV.sel && ovKey(OV.sel) === row.key;
      var rm = '<td><button class="x" data-del="' + row.key + '" title="删除该行">×</button></td>';
      if (row.pending || !row.rec) {
        return '<tr data-code="' + row.key + '" class="pending' + (isSel ? " sel" : "") + '">' +
          "<td>" + row.code + ' <span class="lk">…</span></td>' +
          '<td class="nm">计算中…</td>' +
          '<td colspan="' + (OV_COLS.length - 2) + '" class="small" style="text-align:left;color:var(--dim)">正在拉取日线并用新模型计算评分 …</td>' +
          rm + "</tr>";
      }
      var T = function (txt, cl) { return '<td class="num ' + (cl || "") + '">' + txt + "</td>"; };
      var hS = d.bt && d.bt.HOLD ? d.bt.HOLD.Sharpe : null;      // 做多 Sharpe（2025→）
      var hLS = d.btLS && d.btLS.HOLD ? d.btLS.HOLD.Sharpe : null; // 多空 Sharpe（2025→）
      var pf = d.chip ? d.chip.profit_ratio : null;
      return '<tr data-code="' + row.key + '"' + (isSel ? ' class="sel"' : "") + ">" +
        "<td>" + d.code + " <span class=\"lk\" title=\"实时计算\">●</span></td>" +
        '<td class="nm" title="' + (d.name_cn || "") + '">' + (d.name_cn || "—") + "</td>" +
        T(fmt(d.close, 2)) +
        T(pct(d.chg_pct, 2), cls(d.chg_pct)) +
        T(pct(d.ret_YTD, 1), cls(d.ret_YTD)) +
        T(pct(d.from_52h, 1), cls(d.from_52h)) +
        T(fmt(d.rsi, 1)) + T(fmt(d.adx, 1)) +
        T(pct(d.ma20_dist, 1), cls(d.ma20_dist)) +
        T(pct(d.ma60_dist, 1), cls(d.ma60_dist)) +
        T("<b>" + (d.comp > 0 ? "+" : "") + fmt(d.comp, 2) + "</b>", cls(d.comp)) +
        T(fmt(d.comp_pctile, 0)) +
        "<td>" + stateTag(d.state) + "</td>" +
        T(pf == null ? "—" : fmt(pf, 0) + "%", pf > 50 ? "up" : "down") +
        T(fmt(hS, 2), cls(hS)) + T(fmt(hLS, 2), cls(hLS)) +
        '<td><button class="x" data-del="' + row.key + '" title="删除该行">×</button></td>' +
        "</tr>";
    }).join("");

    tb.innerHTML = head + "<tbody>" + body + "</tbody>";

    Array.prototype.forEach.call(tb.querySelectorAll("tbody tr"), function (tr) {
      tr.onclick = function () {
        if (!tr.dataset.code || /\bpending\b/.test(tr.className)) return;
        openRow(tr.dataset.code);
      };
    });
    Array.prototype.forEach.call(tb.querySelectorAll(".x"), function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        ovRemove(b.dataset.del);
        renderOverview();
        setOk("已从对比表移除该行");
      };
    });
    ovFoot();
  }

  function ovFoot() {
    var n = OV.rows.length, pend = OV.rows.filter(function (r) { return r.pending; }).length;
    if ($("ovdate")) $("ovdate").textContent = lastDate ? "行情至 " + lastDate : "";
    var memo = restored && n ? " · 已从本机恢复" : "";
    if ($("ovstat")) $("ovstat").textContent = n
      ? "已加入 " + n + " 只" + (pend ? " · 计算中 " + pend + " 只" : "") + memo +
        (OV.filter !== "all" || OV.sort !== "default" ? " · 筛选/排序已生效" : "")
      : "空";
    $("ovdel").disabled = !OV.sel;
    $("ovclear").disabled = !n;
  }

  function openRow(code) {
    $("manual").value = code;
    OV.fromRow = true;
    run();
  }

  function wireOverview() {
    Array.prototype.forEach.call(document.querySelectorAll("#ovbar .tab"), function (b) {
      b.onclick = function () {
        if (b.dataset.sort) {
          OV.sort = OV.sort === b.dataset.sort ? "default" : b.dataset.sort;
        } else if (b.dataset.filter) {
          OV.filter = b.dataset.filter;
        }
        Array.prototype.forEach.call(document.querySelectorAll("#ovbar .tab"), function (o) {
          if (o.dataset.sort) o.classList.toggle("on", o.dataset.sort === OV.sort);
          if (o.dataset.filter) o.classList.toggle("on", o.dataset.filter === OV.filter);
        });
        renderOverview();
        saveState();
      };
    });
    $("ovdel").onclick = function () {
      if (!OV.sel) return;
      var gone = OV.sel;
      ovRemove(gone);
      renderOverview();
      setOk("已从对比表移除 " + gone + " 这一行");
    };
    $("ovclear").onclick = function () {
      if (!OV.rows.length) return;
      OV.rows = []; OV.sel = null;
      renderOverview();
      saveState();
      setOk("对比表已清空");
    };
    renderOverview();
  }

  var rt = null;
  window.addEventListener("resize", function () {
    clearTimeout(rt);
    rt = setTimeout(function () {
      if (lastResult && !$("result").classList.contains("hidden")) {
        drawPrice(lastResult); drawMom(lastResult); drawVP(lastResult); drawEq(lastResult);
      }
    }, 180);
  });

  restoreState();
  wireOverview();

  // 不再预置任何推荐/默认代码：仅在显式 deep link (?c=代码) 时才加载
  var m = location.search.match(/[?&]c=([^&]+)/);
  if (m) {
    $("manual").value = decodeURIComponent(m[1]);
    setTimeout(run, 60);
  }
})();
