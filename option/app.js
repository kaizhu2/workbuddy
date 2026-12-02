/* Options Flow Radar — client */
(function () {
  "use strict";

  var S = {
    meta: null, uni: [], anom: [], chains: {}, bt: null,
    filter: { m: "all", d: "all", s: "score" },
    cur: null, chainCur: null, chainPick: null, ladderMode: "vol", chainGroups: []
  };

  /* ------------------------------------------------------------ helpers */
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, html) {
    var d = document.createElement(tag);
    if (cls) d.className = cls;
    if (html != null) d.innerHTML = html;
    return d;
  }
  function nf(v, d) {
    if (v == null || isNaN(v)) return "–";
    return Number(v).toLocaleString("en-US", { maximumFractionDigits: d == null ? 0 : d });
  }
  function pct(v, d) {
    if (v == null || isNaN(v)) return "–";
    var s = (v > 0 ? "+" : "") + Number(v).toFixed(d == null ? 2 : d) + "%";
    return s;
  }
  function cls(v) { return v > 0 ? "up" : v < 0 ? "down" : "dim"; }
  function money(v, market) {
    if (v == null || isNaN(v)) return "–";
    var a = Math.abs(v);
    if (market === "US") {
      if (a >= 1e9) return "$" + (v / 1e9).toFixed(2) + "B";
      if (a >= 1e6) return "$" + (v / 1e6).toFixed(2) + "M";
      if (a >= 1e3) return "$" + (v / 1e3).toFixed(0) + "K";
      return "$" + v.toFixed(0);
    }
    if (a >= 1e8) return "HK$" + (v / 1e8).toFixed(2) + "亿";
    if (a >= 1e4) return "HK$" + (v / 1e4).toFixed(0) + "万";
    return "HK$" + v.toFixed(0);
  }
  function vol(v) {
    if (v == null) return "–";
    if (v >= 1e6) return (v / 1e6).toFixed(2) + "M";
    if (v >= 1e4) return (v / 1e3).toFixed(1) + "K";
    return nf(v);
  }
  function dstr(d) {
    if (!d) return "–";
    return d.slice(5).replace("-", "/");
  }
  function daysTo(d) {
    var t = new Date(d + "T00:00:00"), n = new Date();
    return Math.round((t - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5);
  }
  function dirBadge(d) {
    if (d === "bullish") return '<span class="badge bull">看涨</span>';
    if (d === "bearish") return '<span class="badge bear">看跌</span>';
    return '<span class="badge mix">混合</span>';
  }
  function mktBadge(m, kind) {
    if (kind === "index") return '<span class="badge idx">指数</span>';
    return m === "US" ? '<span class="badge us">美股</span>' : '<span class="badge hk">港股</span>';
  }
  function getJSON(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(url + " " + r.status);
      return r.json();
    });
  }

  /* --------------------------------------------------------------- init */
  function init() {
    Promise.all([
      getJSON("data/meta.json"),
      getJSON("data/universe.json"),
      getJSON("data/anomalies.json")
    ]).then(function (res) {
      S.meta = res[0];
      S.uni = res[1].items || [];
      S.anom = res[2].items || [];
      renderMeta();
      renderRadar();
      renderAbout();
      bindTabs();
      bindRadarCtrl();
      bindChain();
      loadBacktest();
      var h = location.hash.replace("#", "");
      if (h && /^tab-/.test(h)) switchTab(h.slice(4));
      if (h && /^(HK|US)_/.test(h)) {
        switchTab("chain");
        openChain(h);
      } else if (h) {
        var cid = resolveCode(h);            // allow #BABA / #00700 shortcuts
        if (cid) { switchTab("chain"); openChain(cid); $("q").value = h; }
      }
    }).catch(function (e) {
      $("meta").innerHTML = '<span class="down">数据加载失败：' + e.message + "</span>";
    });
  }

  function renderMeta() {
    var m = S.meta, c = m.counts || {};
    var t = m.generated_at ? m.generated_at.replace("T", " ").slice(0, 16) : "–";
    $("meta").innerHTML =
      '<div><span class="dot"></span>港股数据 <b>' + (m.hk_trade_date || "–") + "</b>　·　美股数据 <b>" +
      (m.us_trade_date || "–") + "</b></div>" +
      '<div>构建于 ' + t + " (UTC+8)</div>" +
      '<div>监控 <b>' + nf(c.hk_classes || 0) + "</b> 个港股标的 · <b>" + nf(c.us_adr || 0) +
      "</b> 个美股中概 · <b>" + nf(c.anomalies || 0) + "</b> 个异动</div>";
    var u = m.update || {};
    $("footMeta").textContent = "数据构建 " + t + " · 港股 " + (m.hk_trade_date || "–") +
      " · 美股 " + (m.us_trade_date || "–") +
      (u.build_reason ? " · " + u.build_reason : " · 更新规则：08:00 检查，数据刷新后 30 分钟构建");
  }

  function bindTabs() {
    Array.prototype.forEach.call($("tabs").children, function (b) {
      b.onclick = function () { switchTab(b.dataset.tab); };
    });
  }
  function switchTab(name) {
    Array.prototype.forEach.call($("tabs").children, function (b) {
      b.classList.toggle("on", b.dataset.tab === name);
    });
    ["radar", "chain", "bt", "about"].forEach(function (t) {
      $("tab-" + t).hidden = t !== name;
    });
    location.hash = "tab-" + name;
    if (name === "bt" && S.bt) setTimeout(function () { renderBtCharts(); }, 40);
  }

  /* -------------------------------------------------------------- radar */
  function bindRadarCtrl() {
    Array.prototype.forEach.call($("radarCtrl").querySelectorAll("[data-f]"), function (b) {
      b.onclick = function () {
        S.filter.m = b.dataset.f;
        $("radarCtrl").querySelectorAll("[data-f]").forEach(function (x) { x.classList.toggle("on", x === b); });
        renderRadar();
      };
    });
    Array.prototype.forEach.call($("radarCtrl").querySelectorAll("[data-d]"), function (b) {
      b.onclick = function () {
        S.filter.d = b.dataset.d;
        $("radarCtrl").querySelectorAll("[data-d]").forEach(function (x) { x.classList.toggle("on", x === b); });
        renderRadar();
      };
    });
    Array.prototype.forEach.call($("radarCtrl").querySelectorAll("[data-s]"), function (b) {
      b.onclick = function () {
        S.filter.s = b.dataset.s;
        $("radarCtrl").querySelectorAll("[data-s]").forEach(function (x) { x.classList.toggle("on", x === b); });
        renderRadar();
      };
    });
  }

  function filtered() {
    var out = S.anom.filter(function (a) {
      if (S.filter.m !== "all" && a.market !== S.filter.m) return false;
      if (S.filter.d !== "all" && a.direction !== S.filter.d) return false;
      return true;
    });
    var key = S.filter.s;
    out.sort(function (a, b) {
      if (key === "prem") return b.tot_prem - a.tot_prem;
      if (key === "chg") return b.chg - a.chg;
      return b.score - a.score;
    });
    return out;
  }

  function renderRadar() {
    var rows = filtered();
    var bull = S.anom.filter(function (a) { return a.direction === "bullish"; }).length;
    var bear = S.anom.filter(function (a) { return a.direction === "bearish"; }).length;
    var totHK = S.anom.filter(function (a) { return a.market === "HK"; }).reduce(function (s, a) { return s + a.tot_prem; }, 0);
    var totUS = S.anom.filter(function (a) { return a.market === "US"; }).reduce(function (s, a) { return s + a.tot_prem; }, 0);
    var maxc = 0, maxcName = "", maxcMkt = "HK";
    S.anom.forEach(function (a) {
      (a.contracts || []).forEach(function (c) {
        if (c.prem > maxc) {
          maxc = c.prem; maxcMkt = a.market;
          maxcName = a.code + " " + dstr(c.exp) + " " + (c.cp === "C" ? "Call" : "Put") + " " + c.strike;
        }
      });
    });
    var hk = S.uni.filter(function (x) { return x.market === "HK"; }).length;
    var us = S.uni.filter(function (x) { return x.market === "US"; }).length;
    $("radarCards").innerHTML = [
      card("监控标的", nf(hk + us), "港股 " + hk + " · 美股 " + us),
      card("今日异动标的", nf(S.anom.length), "每日只保留评分最高的 3–5 个"),
      card("看涨 / 看跌", '<span class="up">' + bull + '</span> / <span class="down">' + bear + "</span>", "按看涨看跌名义额净差"),
      card("异动合约名义额", money(totHK, "HK"), "港股合计 · 美股 " + money(totUS, "US")),
      card("最大单笔", money(maxc, maxcMkt), maxcName)
    ].join("");

    if (!rows.length) {
      $("radarTbl").innerHTML = '<div class="empty">当前筛选条件下没有异动标的</div>';
      $("radarDetail").innerHTML = "";
      return;
    }
    var maxScore = Math.max.apply(null, rows.map(function (r) { return r.score; }));
    S.maxVol = Math.max.apply(null, rows.map(function (r) { return r.vol || 0; }));
    var h = ['<table><thead><tr>',
      "<th>代码 / 名称</th><th>市场</th><th>现价</th><th>涨跌</th>",
      "<th>期权成交数量</th><th>异动评分</th><th>方向</th>",
      "<th>看涨名义</th><th>看跌名义</th><th>最大单笔</th><th>主力合约</th><th>两周判断</th>",
      "</tr></thead><tbody>"].join("");
    rows.forEach(function (a) {
      var top = (a.contracts || [])[0] || {};
      var big = (a.contracts || []).slice().sort(function (x, y) { return y.prem - x.prem; })[0] || top;
      var f = a.forecast || {};
      h += '<tr data-id="' + a.id + '">' +
        '<td><span class="code">' + a.code + '</span><span class="nm">' + a.name + "</span></td>" +
        "<td>" + mktBadge(a.market, a.kind) + "</td>" +
        '<td class="mono">' + nf(a.price, a.price < 10 ? 3 : 2) + "</td>" +
        '<td class="mono ' + cls(a.chg) + '">' + pct(a.chg) + "</td>" +
        '<td class="mono num"><b>' + vol(a.vol) + '</b><span class="mb"><i style="width:' +
          Math.min(100, (a.vol || 0) / (S.maxVol || 1) * 100) + '%"></i></span>' +
          '<span class="nm" style="margin:2px 0 0">C ' + vol(a.call_vol) + " · P " + vol(a.put_vol) + "</span></td>" +
        '<td><span class="score">' + a.score.toFixed(2) + '</span><div class="bar" style="margin-top:3px"><i style="width:' +
        Math.min(100, a.score / maxScore * 100) + '%"></i></div></td>' +
        "<td>" + dirBadge(a.direction) + "</td>" +
        '<td class="mono up">' + money((a.forecast || {}).call_prem_all || a.call_prem, a.market) + "</td>" +
        '<td class="mono down">' + money((a.forecast || {}).put_prem_all || a.put_prem, a.market) + "</td>" +
        '<td class="mono">' + money(big.prem, a.market) + "</td>" +
        '<td class="mono dim">' + (top.exp ? dstr(top.exp) + " " + (top.cp === "C" ? "C" : "P") + " " + nf(top.strike, 1) : "–") + "</td>" +
        '<td class="mono ' + (f.label === "看涨" ? "up" : f.label === "看跌" ? "down" : "dim") + '">' +
        (f.label || "–") + (f.p_up ? " " + (f.p_up * 100).toFixed(0) + "%" : "") + "</td>" +
        "</tr>";
    });
    $("radarTbl").innerHTML = h + "</tbody></table>";
    Array.prototype.forEach.call($("radarTbl").querySelectorAll("tbody tr"), function (tr) {
      tr.onclick = function () { openDetail(tr.dataset.id); };
    });
    var want = S.cur && rows.some(function (r) { return r.id === S.cur; }) ? S.cur : rows[0].id;
    openDetail(want);
  }

  function card(k, v, n) {
    return '<div class="card"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="n">' + (n || "") + "</div></div>";
  }

  function openDetail(id) {
    S.cur = id;
    var a = S.anom.filter(function (x) { return x.id === id; })[0];
    if (!a) return;
    var f = a.forecast || {};
    var out = $("radarDetail");
    var lo = f.exp_low, hi = f.exp_high, px = a.price;
    var span = Math.max(hi - lo, 1e-6);
    var leftPct = Math.max(0, (lo / px - 1) * 100), rightPct = Math.max(0, (hi / px - 1) * 100);
    var l0 = Math.max(-15, leftPct), r0 = Math.min(15, rightPct);
    var posL = (l0 + 15) / 30 * 100, posR = (r0 + 15) / 30 * 100;

    out.innerHTML = '<div class="detail">' +
      '<div class="dhead">' +
      '<h2>' + a.code + " " + a.name + "</h2>" + mktBadge(a.market, a.kind) +
      '<span class="px mono">' + nf(a.price, a.price < 10 ? 3 : 2) + '</span>' +
      '<span class="mono ' + cls(a.chg) + '">' + pct(a.chg) + "</span>" +
      '<span class="pill">期权数据 ' + a.asof + "</span>" +
      '<span class="pill">评分 ' + a.score.toFixed(2) + "</span>" +
      '<span class="pill">异动合约 ' + a.n_strong + " / 命中 " + a.n_hits + "</span>" +
      '<span style="margin-left:auto"><button class="act ghost" id="toChain">完整期权链 ↗</button></span>' +
      "</div>" +
      '<div class="grid2">' +
        '<div class="box"><h3>未来两周走势判断</h3>' +
          '<div class="verdict"><span class="big ' + (f.label === "看涨" ? "up" : f.label === "看跌" ? "down" : "dim") + '">' +
            (f.label || "–") + '</span><span class="dim">上涨概率 <b class="mono">' + ((f.p_up || 0) * 100).toFixed(0) + "%</b>" +
            "　预期中枢 <b class=\"mono\">" + nf(f.exp_mid, 2) + "</b>" +
            (f.exp_ret ? "（" + pct(f.exp_ret) + "）" : "") + "</span></div>" +
          '<div class="range"><div class="fill" style="left:' + posL + "%;width:" + Math.max(2, posR - posL) + '%"></div>' +
            '<div class="mid" style="left:' + ((0 + 15) / 30 * 100) + '%"></div>' +
            '<div class="lbl" style="left:' + Math.max(1, posL - 4) + '%">' + nf(lo, 2) + "</div>" +
            '<div class="lbl" style="right:' + Math.max(1, 96 - posR) + '%">' + nf(hi, 2) + "</div></div>" +
          '<div class="hint" style="margin-bottom:8px">区间为未来 10 个交易日的 1 倍 ATR 波动带（按 IV 溢价修正），中线为预期中枢。</div>' +
          kv("资金流向", (f.flow_label || "–") + "　净偏向 " + ((f.flow > 0 ? "+" : "") + (f.flow * 100).toFixed(0)) + "%", f.flow > 0 ? "up" : f.flow < 0 ? "down" : "dim") +
          (f.basis === "backtest"
            ? kv("历史同类事件（10 日）", "n=" + f.bucket_n + "　平均超额 " + pct(f.bucket_excess) +
                 (f.bucket_win != null ? "　胜率 " + (f.bucket_win * 100).toFixed(0) + "%" : ""), cls(f.bucket_excess))
            : kv("历史校准", "美股暂无期权历史样本，方向仅来自资金流（未校准）", "dim")) +
          kv("全链看涨 / 看跌名义额", money(f.call_prem_all, a.market) + " / " + money(f.put_prem_all, a.market), "dim") +
          kv("新增持仓偏斜", (f.doi_skew > 0 ? "+" : "") + (f.doi_skew * 100).toFixed(0) + "%", cls(f.doi_skew)) +
          kv("5 日 / 20 日动量", pct(f.mom5 * 100) + " / " + pct(f.mom20 * 100), cls(f.mom20)) +
          kv("ATM 隐含波动 / 20 日已实现", (f.iv_atm * 100).toFixed(1) + "% / " + (f.rv20 * 100).toFixed(1) + "%",
             f.iv_prem > 0.15 ? "up" : "dim") +
          kv("Max Pain（最近到期）", nf(f.max_pain, 1), "gold") +
          kv("最大未平仓价位（Gamma 墙）", f.wall_strike ? nf(f.wall_strike, 1) + " · " + vol(f.wall_oi) + " 张 · " + dstr(f.wall_exp) : "–", "gold") +
        "</div>" +
        '<div class="box"><h3>价格与预测区间</h3><div id="pxChart" style="height:270px"></div>' +
          '<div class="hint">实线为近 3 个月收盘价，阴影为未来两周预期波动区间。</div></div>' +
      "</div>" +
      '<h3 style="margin:18px 0 8px;font-size:12.5px;color:var(--dim);letter-spacing:.04em;text-transform:uppercase">触发异动的期权合约</h3>' +
      contractTable(a) +
      '<div id="detailChain"></div>' +
      "</div>";

    $("toChain").onclick = function () { switchTab("chain"); openChain(a.id); };
    loadPriceChart(a, f);
    loadDetailChain(a);
  }

  function kv(k, v, c) {
    return '<div class="kv"><span>' + k + '</span><span class="mono ' + (c || "") + '">' + v + "</span></div>";
  }

  function contractTable(a) {
    var h = ['<div class="tbl"><table class="ctbl"><thead><tr>',
      "<th>到期日</th><th>行权价</th><th>类型</th><th>成交价</th><th>成交量</th><th>未平仓</th>",
      "<th>OI 变化</th><th>IV</th><th>Vol/OI</th><th>价内外</th><th>预估名义额</th><th>评分</th>",
      "</tr></thead><tbody>"].join("");
    (a.contracts || []).forEach(function (c) {
      var itm = c.cp === "C" ? (a.price > c.strike) : (a.price < c.strike);
      h += "<tr>" +
        '<td class="mono">' + c.exp + "</td>" +
        '<td class="mono gold">' + nf(c.strike, 1) + "</td>" +
        "<td>" + (c.cp === "C" ? '<span class="badge bull">Call</span>' : '<span class="badge bear">Put</span>') + "</td>" +
        '<td class="mono">' + nf(c.last, 2) + "</td>" +
        '<td class="mono">' + vol(c.vol) + "</td>" +
        '<td class="mono dim">' + vol(c.oi) + "</td>" +
        '<td class="mono ' + cls(c.doi) + '">' + (c.doi ? (c.doi > 0 ? "+" : "") + nf(c.doi) : "–") + "</td>" +
        '<td class="mono dim">' + (c.iv ? (c.iv * 100).toFixed(0) + "%" : "–") + "</td>" +
        '<td class="mono">' + c.vol_oi.toFixed(1) + "</td>" +
        '<td class="mono dim">' + (itm ? "价内 " : "价外 ") + ((c.money - 1) * 100).toFixed(0) + "%</td>" +
        '<td class="mono gold">' + money(c.prem, a.market) + "</td>" +
        '<td class="mono">' + c.score.toFixed(1) + "</td>" +
        "</tr>";
    });
    return h + "</tbody></table></div>";
  }

  function loadPriceChart(a, f) {
    getJSON("data/chains/" + a.id + ".json").then(function (ch) {
      var hist = (ch.hist || []).slice(-66);
      var dates = hist.map(function (x) { return x.d; });
      var closes = hist.map(function (x) { return x.c; });
      var last = dates.length ? dates[dates.length - 1] : a.asof;
      var fwd = [];
      for (var i = 1; i <= 10; i++) {
        var d = new Date(last + "T00:00:00");
        d.setDate(d.getDate() + i);
        while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
        fwd.push(d.toISOString().slice(0, 10));
      }
      var x = dates.concat(fwd);
      var anchor = closes[closes.length - 1];
      var upF = fwd.map(function (_, i) { return anchor + (f.exp_high - anchor) * (i + 1) / fwd.length; });
      var dnF = fwd.map(function (_, i) { return anchor + (f.exp_low - anchor) * (i + 1) / fwd.length; });
      var midF = fwd.map(function (_, i) { return anchor + (f.exp_mid - anchor) * (i + 1) / fwd.length; });
      var pad = new Array(dates.length - 1).fill(null).concat([anchor]);
      var up = pad.concat(upF);
      var dn = pad.concat(dnF);
      var base = closes.concat(fwd.map(function () { return null; }));
      var dom = $("pxChart");
      if (!dom || !window.echarts) return;
      var chart = echarts.init(dom);
      chart.setOption({
        backgroundColor: "transparent",
        grid: { left: 44, right: 12, top: 16, bottom: 24 },
        tooltip: { trigger: "axis", backgroundColor: "#fff", borderColor: "#e3e6ea", borderWidth: 1, textStyle: { color: "#101418", fontSize: 11 }, extraCssText: "box-shadow:0 8px 24px rgba(16,20,24,.12);" },
        xAxis: { type: "category", data: x, axisLabel: { color: "#98a2ad", fontSize: 9, interval: Math.max(4, Math.floor(x.length / 8)), formatter: function (v) { return v.slice(5); } }, axisLine: { lineStyle: { color: "#e3e6ea" } }, axisTick: { show: false } },
        yAxis: { scale: true, axisLabel: { color: "#98a2ad", fontSize: 9 }, splitLine: { lineStyle: { color: "#eef1f4" } } },
        series: [
          { name: "上界", type: "line", data: up, lineStyle: { opacity: 0 }, stack: "band", symbol: "none", silent: true },
          { name: "区间", type: "line", data: dn, lineStyle: { opacity: 0 }, areaStyle: { color: "rgba(169,129,47,.14)" }, stack: "band", symbol: "none", silent: true },
          { name: "收盘", type: "line", data: base, symbol: "none", lineStyle: { color: "#2b5f8a", width: 1.8 }, smooth: true },
          { name: "预期中枢", type: "line", data: pad.concat(midF), symbol: "none", lineStyle: { color: "#a9812f", width: 1.4, type: "dashed" } }
        ]
      });
      window.addEventListener("resize", function () { chart.resize(); });
    }).catch(function () {});
  }

  function loadDetailChain(a) {
    var box = $("detailChain");
    if (!box) return;
    box.innerHTML = '<div class="hint" style="margin-top:14px">期权链加载中…</div>';
    getChain(a.id).then(function (ch) {
      var groups = chainIndex(ch);
      var hitSet = {};
      (a.contracts || []).forEach(function (c) { hitSet[c.exp + "|" + c.strike + "|" + c.cp] = true; });
      var g = groups[0];
      box.innerHTML = '<h3 style="margin:18px 0 6px;font-size:12px;color:var(--dim);letter-spacing:.06em;text-transform:uppercase">' +
        "最近到期日期权链 · " + (g ? g.exp : "") + "</h3>" +
        '<div class="tbl">' + ladderTable(ch, g, "vol", hitSet) + "</div>" +
        '<div class="hint" style="margin-top:6px">完整的多到期日视图见“期权链查询”页。</div>';
    }).catch(function () { box.innerHTML = ""; });
  }

  /* -------------------------------------------------------------- chain */
  function bindChain() {
    var q = $("q"), sug = $("sug");
    q.addEventListener("input", function () {
      var v = q.value.trim().toLowerCase();
      if (!v) { sug.hidden = true; return; }
      var hits = S.uni.filter(function (x) {
        return x.code.toLowerCase().indexOf(v) >= 0 || (x.name || "").toLowerCase().indexOf(v) >= 0 ||
          (x.name_en || "").toLowerCase().indexOf(v) >= 0 || (x.ats || "").toLowerCase() === v;
      }).slice(0, 12);
      if (!hits.length) { sug.hidden = true; return; }
      sug.innerHTML = hits.map(function (x, i) {
        return '<div data-id="' + x.id + '"' + (i === 0 ? ' class="sel"' : "") + ">" + mktBadge(x.market, x.kind) +
          '<b class="mono">' + x.code + "</b><span class=\"dim\">" + x.name + "</span></div>";
      }).join("");
      sug.hidden = false;
      Array.prototype.forEach.call(sug.children, function (d) {
        d.onclick = function () { q.value = d.querySelector("b").textContent; sug.hidden = true; openChain(d.dataset.id); };
      });
    });
    q.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        sug.hidden = true;
        var id = resolveCode(q.value);
        if (id) openChain(id); else $("chainOut").innerHTML = '<div class="empty">没有找到该代码，请检查输入</div>';
      }
    });
    $("go").onclick = function () {
      var id = resolveCode(q.value);
      if (id) openChain(id); else $("chainOut").innerHTML = '<div class="empty">没有找到该代码，请检查输入</div>';
    };
  }

  function resolveCode(v) {
    var s = (v || "").trim().toUpperCase();
    if (!s) return null;
    var exact = S.uni.filter(function (x) {
      return x.code.toUpperCase() === s || x.id.toUpperCase() === s || (x.ats || "").toUpperCase() === s;
    })[0];
    if (exact) return exact.id;
    var m = s.match(/^(\d{1,5})(\.HK)?$/);
    if (m) {
      var c = ("00000" + m[1]).slice(-5);
      var f = S.uni.filter(function (x) { return x.market === "HK" && x.code === c; })[0];
      if (f) return f.id;
    }
    var p = S.uni.filter(function (x) { return x.market === "US" && x.code.toUpperCase() === s; })[0];
    return p ? p.id : null;
  }

  function getChain(id) {
    if (S.chains[id]) return Promise.resolve(S.chains[id]);
    return getJSON("data/chains/" + id + ".json").then(function (ch) { S.chains[id] = ch; return ch; });
  }

  function chainIndex(ch) {
    var exps = ch.expiries, out = [], map = {};
    ch.rows.forEach(function (r) {
      var e = exps[r[0]];
      if (!e) return;
      var g = map[e];
      if (!g) {
        g = map[e] = { exp: e, c: { vol: 0, oi: 0, prem: 0 }, p: { vol: 0, oi: 0, prem: 0 }, strikes: {} };
        out.push(g);
      }
      var side = r[2] === 0 ? g.c : g.p;
      side.vol += r[4];
      side.oi += r[5];
      side.prem += r[4] * r[3] * ch.mult;
      var k = r[1];
      if (!g.strikes[k]) g.strikes[k] = {};
      g.strikes[k][r[2] === 0 ? "c" : "p"] = r;
    });
    out.sort(function (x, y) { return x.exp < y.exp ? -1 : x.exp > y.exp ? 1 : 0; });
    return out;
  }

  function barCell(text, pct, side) {
    var w = Math.max(0, Math.min(100, pct * 100));
    return '<td class="mono num ' + side + '"><b>' + text + '</b><span class="mb"><i style="width:' + w + '%"></i></span></td>';
  }

  function expVolTable(ch, groups) {
    var maxV = 0;
    groups.forEach(function (g) { maxV = Math.max(maxV, g.c.vol, g.p.vol); });
    var h = '<table class="ctbl"><thead><tr><th>到期日</th><th>剩余</th>' +
      '<th>Call 成交量</th><th>Put 成交量</th><th>合计</th><th>P/C</th>' +
      "<th>Call 名义额</th><th>Put 名义额</th><th>名义合计</th></tr></thead><tbody>";
    groups.forEach(function (g) {
      var tot = g.c.vol + g.p.vol;
      if (!tot && !g.c.oi && !g.p.oi) return;
      var dd = daysTo(g.exp);
      h += '<tr data-exp="' + g.exp + '">' +
        '<td class="mono">' + g.exp + '<span class="nm">' + (dd >= 0 ? dd + " 天" : "已到期") + "</span></td>" +
        barCell(vol(g.c.vol), g.c.vol / (maxV || 1), "c") +
        barCell(vol(g.p.vol), g.p.vol / (maxV || 1), "p") +
        '<td class="mono">' + vol(tot) + "</td>" +
        '<td class="mono ' + (g.p.vol > g.c.vol ? "down" : "up") + '">' + (g.p.vol / (g.c.vol || 1)).toFixed(2) + "</td>" +
        '<td class="mono dim">' + money(g.c.prem, ch.market) + "</td>" +
        '<td class="mono dim">' + money(g.p.prem, ch.market) + "</td>" +
        '<td class="mono">' + money(g.c.prem + g.p.prem, ch.market) + "</td>" +
        "</tr>";
    });
    return h + "</tbody></table>";
  }

  function expOiTable(ch, groups) {
    var maxV = 0;
    groups.forEach(function (g) { maxV = Math.max(maxV, g.c.oi, g.p.oi); });
    var h = '<table class="ctbl"><thead><tr><th>到期日</th><th>剩余</th>' +
      '<th>Call 未平仓</th><th>Put 未平仓</th><th>合计</th><th>P/C</th>' +
      "<th>Call 占全链</th><th>Put 占全链</th></tr></thead><tbody>";
    var tc = 0, tp = 0;
    groups.forEach(function (g) { tc += g.c.oi; tp += g.p.oi; });
    groups.forEach(function (g) {
      if (!g.c.oi && !g.p.oi) return;
      var dd = daysTo(g.exp);
      h += '<tr data-exp="' + g.exp + '">' +
        '<td class="mono">' + g.exp + '<span class="nm">' + (dd >= 0 ? dd + " 天" : "已到期") + "</span></td>" +
        barCell(vol(g.c.oi), g.c.oi / (maxV || 1), "c") +
        barCell(vol(g.p.oi), g.p.oi / (maxV || 1), "p") +
        '<td class="mono">' + vol(g.c.oi + g.p.oi) + "</td>" +
        '<td class="mono ' + (g.p.oi > g.c.oi ? "down" : "up") + '">' + (g.p.oi / (g.c.oi || 1)).toFixed(2) + "</td>" +
        '<td class="mono dim">' + (tc ? (g.c.oi / tc * 100).toFixed(1) + "%" : "–") + "</td>" +
        '<td class="mono dim">' + (tp ? (g.p.oi / tp * 100).toFixed(1) + "%" : "–") + "</td>" +
        "</tr>";
    });
    return h + "</tbody></table>";
  }

  function topPremiumTable(ch, cp) {
    var list = [];
    ch.rows.forEach(function (r) {
      if ((r[2] === 0 ? "C" : "P") !== cp) return;
      if (!r[4] || !r[3]) return;
      list.push({ exp: ch.expiries[r[0]], strike: r[1], last: r[3], vol: r[4], oi: r[5], prem: r[4] * r[3] * ch.mult });
    });
    list.sort(function (a, b) { return b.prem - a.prem; });
    list = list.slice(0, 10);
    var h = '<table class="ctbl"><thead><tr><th>#</th><th>到期日</th><th>行权价</th><th>成交价</th>' +
      "<th>成交量</th><th>名义成交额</th><th>价内外</th></tr></thead><tbody>";
    list.forEach(function (c, i) {
      var itm = cp === "C" ? ch.price > c.strike : ch.price < c.strike;
      h += "<tr>" +
        '<td class="mono dim">' + (i + 1) + "</td>" +
        '<td class="mono">' + c.exp + "</td>" +
        '<td class="mono ' + (cp === "C" ? "up" : "down") + '">' + nf(c.strike, c.strike < 10 ? 2 : 1) + "</td>" +
        '<td class="mono">' + nf(c.last, 2) + "</td>" +
        '<td class="mono">' + vol(c.vol) + "</td>" +
        '<td class="mono">' + money(c.prem, ch.market) + "</td>" +
        '<td class="mono dim">' + (itm ? "价内" : "价外") + " " + ((c.strike / ch.price - 1) * 100).toFixed(1) + "%</td>" +
        "</tr>";
    });
    if (!list.length) h += '<tr><td colspan="7" class="dim">当日无成交</td></tr>';
    return h + "</tbody></table>";
  }

  function ladderTable(ch, g, mode, hitSet) {
    if (!g) return '<div class="empty">没有该到期日的数据</div>';
    var strikes = Object.keys(g.strikes).map(Number).sort(function (a, b) { return a - b; });
    if (!strikes.length) return '<div class="empty">该到期日无合约</div>';
    var near = strikes.filter(function (k) { return k >= ch.price * 0.9 && k <= ch.price * 1.1; });
    if (near.length < 10) {
      near = strikes.slice().sort(function (a, b) {
        return Math.abs(a - ch.price) - Math.abs(b - ch.price);
      }).slice(0, 20).sort(function (a, b) { return a - b; });
    } else if (near.length > 50) {
      near = near.slice().sort(function (a, b) {
        return Math.abs(a - ch.price) - Math.abs(b - ch.price);
      }).slice(0, 50).sort(function (a, b) { return a - b; });
    }
    var maxV = 0;
    near.forEach(function (k) {
      var s2 = g.strikes[k];
      ["c", "p"].forEach(function (sd) {
        var r = s2[sd];
        if (!r) return;
        var v = mode === "vol" ? r[4] : r[5];
        if (v > maxV) maxV = v;
      });
    });
    var head = mode === "vol"
      ? ["Call 成交价", "Call 成交量", "Call 名义额", "行权价", "Put 名义额", "Put 成交量", "Put 成交价"]
      : ["Call ΔOI", "Call 未平仓", "Call 占比", "行权价", "Put 占比", "Put 未平仓", "Put ΔOI"];
    var h = '<table class="ctbl"><thead><tr>' + head.map(function (t, i) {
      return i === 3 ? '<th style="text-align:center">' + t + "</th>" : "<th>" + t + "</th>";
    }).join("") + "</tr></thead><tbody>";
    var totC = 0, totP = 0;
    near.forEach(function (k) {
      var s2 = g.strikes[k];
      if (s2.c) totC += mode === "vol" ? s2.c[4] : s2.c[5];
      if (s2.p) totP += mode === "vol" ? s2.p[4] : s2.p[5];
    });
    near.forEach(function (k) {
      var s2 = g.strikes[k], c = s2.c, p = s2.p;
      var isHit = hitSet && (hitSet[g.exp + "|" + k + "|C"] || hitSet[g.exp + "|" + k + "|P"]);
      var itmC = ch.price > k, itmP = ch.price < k;
      var cv = c ? (mode === "vol" ? c[4] : c[5]) : 0;
      var pv = p ? (mode === "vol" ? p[4] : p[5]) : 0;
      var row;
      if (mode === "vol") {
        row = cell(c ? nf(c[3], 2) : "–", "c", itmC, 0) +
          cell(vol(cv), "c", itmC, cv / (maxV || 1)) +
          '<td class="mono dim">' + (c && c[4] ? money(c[4] * c[3] * ch.mult, ch.market) : "–") + "</td>" +
          '<td class="strike mono">' + nf(k, k < 10 ? 2 : 1) + "</td>" +
          '<td class="mono dim">' + (p && p[4] ? money(p[4] * p[3] * ch.mult, ch.market) : "–") + "</td>" +
          cell(vol(pv), "p", itmP, pv / (maxV || 1)) +
          cell(p ? nf(p[3], 2) : "–", "p", itmP, 0);
      } else {
        row = cell(c ? (c[6] > 0 ? "+" + nf(c[6]) : nf(c[6])) : "–", "c", itmC, 0, cls(c ? c[6] : 0)) +
          cell(vol(cv), "c", itmC, cv / (maxV || 1)) +
          '<td class="mono dim">' + (totC ? (cv / totC * 100).toFixed(1) + "%" : "–") + "</td>" +
          '<td class="strike mono">' + nf(k, k < 10 ? 2 : 1) + "</td>" +
          '<td class="mono dim">' + (totP ? (pv / totP * 100).toFixed(1) + "%" : "–") + "</td>" +
          cell(vol(pv), "p", itmP, pv / (maxV || 1)) +
          cell(p ? (p[6] > 0 ? "+" + nf(p[6]) : nf(p[6])) : "–", "p", itmP, 0);
      }
      h += "<tr" + (isHit ? ' class="hit"' : "") + ">" + row + "</tr>";
    });
    return h + "</tbody></table>";
  }

  function openChain(id) {
    S.chainCur = id;
    var box = $("chainOut");
    box.innerHTML = '<div class="empty">加载中…</div>';
    getChain(id).then(function (ch) {
      var a = S.anom.filter(function (x) { return x.id === id; })[0];
      var groups = chainIndex(ch);
      var pcv = ch.put_vol / (ch.call_vol || 1), pco = ch.put_oi / (ch.call_oi || 1);
      S.chainGroups = groups;
      S.chainPick = groups.length ? groups[0].exp : null;

      box.innerHTML =
        '<div class="cards">' +
        card("现价", nf(ch.price, ch.price < 10 ? 3 : 2), ch.code + " · " + ch.name) +
        card("今日 Call / Put 成交", vol(ch.call_vol) + " / " + vol(ch.put_vol), "合计 " + vol(ch.tot_vol) + " 张") +
        card("存续 Call / Put", vol(ch.call_oi) + " / " + vol(ch.put_oi), "合计 " + vol(ch.tot_oi) + " 张") +
        card("Put/Call 成交比", pcv.toFixed(2), pcv > 1 ? "偏空" : "偏多") +
        card("Put/Call 持仓比", pco.toFixed(2), "到期日 " + ch.expiries.length + " 个") +
        card("ATM IV", ch.iv_atm ? (ch.iv_atm * 100).toFixed(1) + "%" : "–", "合约乘数 " + nf(ch.mult)) +
        "</div>" +
        (a ? '<div class="hint" style="margin:-6px 0 4px">该标的今日在异动雷达中：评分 ' + a.score.toFixed(2) + " · " + dirBadge(a.direction) + "</div>" : "") +

        '<div class="sect"><div class="sh"><h3>① 当日成交量 · 按到期日</h3>' +
          '<span>红色为 Call、绿色为 Put；点击任意行跳到该到期日的完整期权链</span></div>' +
          '<div class="tbl" id="tblExpVol">' + expVolTable(ch, groups) + "</div></div>" +

        '<div class="sect"><div class="sh"><h3>② 存续未平仓量 · 按到期日</h3>' +
          '<span>收盘后的未平仓合约数（美股为上一交易日结算值）</span></div>' +
          '<div class="tbl" id="tblExpOi">' + expOiTable(ch, groups) + "</div></div>" +

        '<div class="sect"><div class="sh"><h3>③ 名义成交额最大的 10 张合约</h3>' +
          '<span>名义额 = 成交价 × 成交量 × 合约乘数</span></div>' +
          '<div class="two"><div class="tbl"><div class="minihead"><b class="up">Call</b><span>Top 10</span></div>' +
            topPremiumTable(ch, "C") + '</div>' +
          '<div class="tbl"><div class="minihead"><b class="down">Put</b><span>Top 10</span></div>' +
            topPremiumTable(ch, "P") + "</div></div></div>" +

        '<div class="sect"><div class="sh"><h3>④ 完整期权链</h3>' +
          '<span>点击到期日切换；行权价取现价 ±10% 区间</span></div>' +
          '<div class="exps" id="expChips"></div>' +
          '<div class="seg" id="ladderMode" style="margin-bottom:10px">' +
            '<button data-m="vol" class="on">当日成交量</button><button data-m="oi">存续未平仓量</button></div>' +
          '<div class="tbl" id="tblLadder"></div></div>' +

        '<div class="note">价内合约带浅底色，金色底纹行为今日触发异动的合约。' +
          "港股成交量与未平仓量来自港交所每日衍生品报告；美股来自 Nasdaq 期权链，IV 由中间价反解。</div>";

      var hitSet = {};
      if (a) a.contracts.forEach(function (c) { hitSet[c.exp + "|" + c.strike + "|" + c.cp] = true; });

      function paintChips() {
        $("expChips").innerHTML = groups.map(function (g) {
          var dd = daysTo(g.exp);
          return '<button class="expchip' + (g.exp === S.chainPick ? " on" : "") + '" data-exp="' + g.exp + '">' +
            "<b>" + g.exp + "</b><small>" + (dd >= 0 ? dd + " 天" : "已到期") +
            " · C " + vol(g.c.vol) + " / P " + vol(g.p.vol) + "</small></button>";
        }).join("");
        Array.prototype.forEach.call($("expChips").children, function (b) {
          b.onclick = function () {
            S.chainPick = b.dataset.exp;
            paintChips();
            paintLadder();
          };
        });
      }

      function paintLadder() {
        var g = groups.filter(function (x) { return x.exp === S.chainPick; })[0];
        $("tblLadder").innerHTML = ladderTable(ch, g, S.ladderMode || "vol", hitSet);
      }

      $("ladderMode").onclick = function (e) {
        var b = e.target.closest("button");
        if (!b) return;
        S.ladderMode = b.dataset.m;
        this.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); });
        paintLadder();
      };
      ["tblExpVol", "tblExpOi"].forEach(function (tid) {
        Array.prototype.forEach.call($(tid).querySelectorAll("tbody tr"), function (tr) {
          tr.onclick = function () {
            S.chainPick = tr.dataset.exp;
            paintChips();
            paintLadder();
            $("tblLadder").scrollIntoView({ behavior: "smooth", block: "center" });
          };
        });
      });

      paintChips();
      paintLadder();
    }).catch(function () {
      box.innerHTML = '<div class="empty">该标的的期权链数据缺失</div>';
    });
  }

  function cell(text, side, itm, barPct, extra) {
    var bg = itm ? "background:#fcfbf6;" : "";
    var bar = barPct > 0 ? '<i style="width:' + Math.min(100, barPct * 100) + '%"></i>' : "";
    return '<td class="mono cellbar ' + side + '" style="' + bg + '">' + bar + "<b>" + text + "</b></td>";
  }

  /* ----------------------------------------------------------- backtest */
  function loadBacktest() {
    getJSON("data/backtest.json").then(function (bt) {
      S.bt = bt;
      renderBt();
    }).catch(function () {
      $("btCards").innerHTML = '<div class="empty">回测数据尚未生成</div>';
    });
  }

  function renderBt() {
    var bt = S.bt, sm = bt.summary || {}, b = sm.bullish || {}, s = sm.bearish || {}, base = bt.baseline || {};
    $("btCards").innerHTML = [
      card("事件样本", nf(bt.sample.events), (bt.sample.start || "") + " → " + (bt.sample.end || "")),
      card("看涨事件 · 10日平均", pct(b.avg_r10), "胜率 " + ((b.win_r10 || 0) * 100).toFixed(0) + "% · n=" + (b.n || 0)),
      card("看跌事件 · 10日平均", pct(s.avg_r10), "下跌占比 " + ((1 - (s.win_r10 || 0)) * 100).toFixed(0) + "% · n=" + (s.n || 0)),
      card("同期基准（样本窗口）", pct((S.bt.baseline_same_window || {}).mean),
        "上涨概率 " + (((S.bt.baseline_same_window || {}).up_rate || 0) * 100).toFixed(0) + "% · n=" + nf((S.bt.baseline_same_window || {}).n)),
      card("信号区分度", ((b.avg_r10 || 0) - (s.avg_r10 || 0)).toFixed(2) + " pct", "看涨 − 看跌 的 10 日收益差")
    ].join("");

    var rows = [["全部事件", sm.all], ["看涨", b], ["看跌", s],
      ["看涨 · 评分≥7", (sm["bullish|score>=7"] || null)], ["看涨 · 评分 5.5-7", (sm["bullish|5.5-7"] || null)],
      ["看跌 · 评分≥7", (sm["bearish|score>=7"] || null)], ["看跌 · 评分 5.5-7", (sm["bearish|5.5-7"] || null)]];
    var h = '<table><thead><tr><th>分组</th><th>n</th><th>t+1</th><th>t+3</th><th>t+5</th><th>t+10</th><th>10日胜率</th><th>最大上行</th><th>最大回撤</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      var g = r[1];
      if (!g) return;
      h += "<tr><td><b>" + r[0] + "</b></td><td class=\"mono dim\">" + g.n + "</td>" +
        ["avg_r1", "avg_r3", "avg_r5", "avg_r10"].map(function (k) {
          return '<td class="mono ' + cls(g[k]) + '">' + pct(g[k]) + "</td>";
        }).join("") +
        '<td class="mono">' + ((g.win_r10 || 0) * 100).toFixed(0) + "%</td>" +
        '<td class="mono up">' + pct(g.avg_max_up) + "</td>" +
        '<td class="mono down">' + pct(g.avg_max_dn) + "</td></tr>";
    });
    $("btGroups").innerHTML = h + "</tbody></table>";

    var ev = (bt.events || []).slice(0, 400);
    var eh = '<table><thead><tr><th>日期</th><th>代码 / 名称</th><th>方向</th><th>评分</th><th>异动名义</th>' +
      "<th>t+1</th><th>t+5</th><th>t+10</th><th>10日内最大上行</th><th>10日内最大回撤</th></tr></thead><tbody>";
    ev.forEach(function (e) {
      eh += "<tr><td class=\"mono dim\">" + e.d + "</td>" +
        '<td><span class="code">' + e.code + '</span><span class="nm">' + e.name + "</span></td>" +
        "<td>" + dirBadge(e.dir) + "</td>" +
        '<td class="mono gold">' + e.score.toFixed(2) + "</td>" +
        '<td class="mono">' + money(e.prem, "HK") + "</td>" +
        '<td class="mono ' + cls(e.r1) + '">' + pct(e.r1) + "</td>" +
        '<td class="mono ' + cls(e.r5) + '">' + pct(e.r5) + "</td>" +
        '<td class="mono ' + cls(e.r10) + '">' + pct(e.r10) + "</td>" +
        '<td class="mono up">' + pct(e.max_up) + "</td>" +
        '<td class="mono down">' + pct(e.max_dn) + "</td></tr>";
    });
    $("btEvents").innerHTML = eh + "</tbody></table>";
    $("btNote").textContent = (bt.sample.note || "") +
      " 3 年无条件基准（同批个股全部交易日）10 日平均 " + pct((bt.baseline || {}).mean) +
      "、上涨概率 " + (((bt.baseline || {}).up_rate || 0) * 100).toFixed(0) + "%。" +
      " 表中收益为绝对收益，需与同期基准对比：看涨事件 " + pct(b.avg_r10) + " vs 基准 " +
      pct((bt.baseline_same_window || {}).mean) + "。";
    renderBtCharts();
  }

  function renderBtCharts() {
    if (!S.bt || !window.echarts || !$("btPath")) return;
    var b = (S.bt.summary || {}).bullish, s = (S.bt.summary || {}).bearish;
    if (!b && !s) return;
    var x = [];
    for (var i = -5; i <= 10; i++) x.push(i > 0 ? "+" + i : String(i));
    var chart = echarts.init($("btPath"));
    chart.setOption({
      backgroundColor: "transparent",
      grid: { left: 46, right: 16, top: 18, bottom: 26 },
      tooltip: { trigger: "axis", backgroundColor: "#fff", borderColor: "#e3e6ea", borderWidth: 1, textStyle: { color: "#101418", fontSize: 11 }, extraCssText: "box-shadow:0 8px 24px rgba(16,20,24,.12);", valueFormatter: function (v) { return (v == null ? "–" : v.toFixed(2) + "%"); } },
      xAxis: { type: "category", data: x, boundaryGap: false, axisLabel: { color: "#98a2ad", fontSize: 10 }, axisLine: { lineStyle: { color: "#e3e6ea" } }, axisTick: { show: false } },
      yAxis: { type: "value", axisLabel: { color: "#98a2ad", fontSize: 10, formatter: "{value}%" }, splitLine: { lineStyle: { color: "#eef1f4" } } },
      series: [
        { name: "看涨异动", type: "line", data: b ? b.path : [], smooth: true, symbol: "none", lineStyle: { color: "#c8322b", width: 2.2 } },
        { name: "看跌异动", type: "line", data: s ? s.path : [], smooth: true, symbol: "none", lineStyle: { color: "#1f8a5f", width: 2.2 } },
        { name: "零基准", type: "line", data: x.map(function () { return 0; }), symbol: "none", lineStyle: { color: "#98a2ad", width: 1, type: "dashed" } }
      ]
    });
    window.addEventListener("resize", function () { chart.resize(); });
  }

  /* -------------------------------------------------------------- about */
  function renderAbout() {
    var hk = S.uni.filter(function (x) { return x.market === "HK" && x.kind === "stock"; });
    var us = S.uni.filter(function (x) { return x.market === "US"; });
    $("aboutUniverse").innerHTML =
      kv("港股个股期权", hk.length + " 个（港交所全部股票期权类别，不含指数期权）") +
      kv("美股中概股", us.length + " 个（有期权且市值 ≥ 5 亿美元）") +
      kv("每日异动数量", "只保留评分最高的 3–5 个（评分门槛 4.8 / 10，不足 3 个时按排名补足）") +
      kv("合约乘数", "港股取港交所公布值（如腾讯 100 股/张、阿里 500 股/张）；美股 100 股/张") +
      '<div class="note">标的清单每日随数据重建：港股来自港交所“可交易股票期权类别”表与当日日报中的实际类别；美股来自 Nasdaq 中概/香港 ADR 筛选器（市值 ≥ 5 亿美元）并与期权链可用性取交集。</div>';

    var u = S.meta.update || {};
    $("aboutTiming").innerHTML =
      kv("更新时点", u.policy || "每天 08:00（UTC+8）检查一次") +
      kv("本次检查时间", (u.checked_at || "–").replace("T", " ").slice(0, 16)) +
      kv("美股期权数据日期", S.meta.us_trade_date || "–") +
      kv("美股数据是否已更新至上一交易日", u.us_fresh === true ? "是" : u.us_fresh === false ? "否（等待后 30 分钟执行）" : "–") +
      '<div class="note">美股期权成交量与未平仓量由 OCC 在收盘后清算，次日早晨才对外发布，Nasdaq 等公开源通常在美东时间清晨（北京时间 20:00 前后）完成刷新，' +
      "个别日子会延后。因此流程是：每天北京时间 08:00 先探测数据是否已更新到上一交易日；已更新则立即构建，未更新则持续轮询，" +
      "在检测到数据刷新后等待 30 分钟再构建，避免拿到半成品数据。构建时间与判定结果都会写入页面底部。</div>";
  }

  function renderAboutMethod() { /* filled by renderAbout on demand */ }

  document.addEventListener("DOMContentLoaded", function () {
    init();
    // method text is static
    var m = $("aboutMethod");
    if (m) m.innerHTML =
      kv("单张合约评分", "成交量/未平仓比（0.5×，上限 12）、名义成交额（1.3×log10，统一折算美元）、绝对成交量（0.6×）、IV 高于 ATM（最多 +1.0）、价外 3%–18% 的方向性押注（+0.45）、当日新增持仓占 OI>15%（+0.5），并对“成交量小于持仓量 60%”的换手扣除 0.8") +
      kv("标的异动评分（0–10）", "60% 强度（前 5 张合约平均分 / 4，上限 1）+ 40% 规模（log10 名义额 / 2.5，上限 1），强度与规模均折算美元，港股与美股可直接比较") +
      kv("入选规则", "港股单合约名义额 ≥ 150 万港元、成交量 ≥ 300 张；美股单合约 ≥ 25 万美元、≥ 500 张；标的当日异动名义额 ≥ 500 万港元 / 50 万美元；再按评分排序取前 5 名、门槛 4.8 分，不足 3 名时按排名补足") +
      kv("方向", "全链看涨名义额与看跌名义额之差，净偏向超过 12% 才判定方向，否则记为混合") +
      kv("两周预测", "方向来自资金流，涨跌幅度与概率来自回测的条件分布（按方向 × 评分分组，向基准收缩 35%）；波动区间用 20 日 ATR × √10 并以 IV 溢价修正") +
      kv("关键价位", "Max Pain 为最近到期日使期权买方总赔付最小的行权价；Gamma 墙为最近到期日未平仓量最大的行权价") +
      '<div class="note">评分与概率是横截面排序工具，不是收益率保证。历史校准见“历史回测”页。</div>';

    var s = $("aboutSrc");
    if (s) s.innerHTML =
      kv("港股期权", "港交所每日衍生品报告 dqeYYMMDD.zip（股票期权，含逐张合约成交价、成交量、未平仓量、OI 变化、IV）") +
      kv("美股期权", "Nasdaq 公开期权链接口，逐张合约的最新价、买卖价、成交量、未平仓量；IV 由中间价用 Black-Scholes 反解") +
      kv("行情", "腾讯财经实时报价与日线（港股，前复权）；Nasdaq 历史日线（美股）") +
      kv("合约乘数", "港交所《可交易股票期权类别》官方表") +
      '<div class="note">所有数据在构建时落盘为静态 JSON，页面为纯前端，无第三方脚本与追踪。</div>';
  });

})();
