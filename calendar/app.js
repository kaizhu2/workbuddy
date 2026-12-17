/* 财经日历 · Financial Calendar — app.js */
(function () {
  "use strict";

  var DATA = null;
  var FILTER = { type: "all", market: "all", range: "future" };
  var SEARCH = "";
  var MONTH_OFF = 0;          // 月历相对当前月的偏移
  var MONTH_FILTER = null;    // 月历选中的具体日期 (YYYY-MM-DD)
  var LIST_OPEN = false;
  var WD = ["日", "一", "二", "三", "四", "五", "六"];
  var TYPE_ORDER = ["macro", "index", "connect", "lockup", "ipo", "earnings"];
  var TYPE_COLOR = { macro: "macro", index: "index", connect: "connect", lockup: "lockup", ipo: "ipo", earnings: "earnings" };

  function $(id) { return document.getElementById(id); }
  function el(tag, opt) {
    var e = document.createElement(tag);
    opt = opt || {};
    if (opt.cls) e.className = opt.cls;
    if (opt.text != null) e.textContent = opt.text;
    if (opt.html != null) e.innerHTML = opt.html;
    return e;
  }
  function parse(s) { var p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function ymd(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function weekStart(dt) { var x = new Date(dt); var w = (x.getDay() + 6) % 7; x.setDate(x.getDate() - w); return x; }
    function realTodayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function anchorToday() {
    var rt = realTodayISO();
    return (DATA && DATA.meta && DATA.meta.today && DATA.meta.today > rt) ? DATA.meta.today : rt;
  }
  function daysUntil(s) { return Math.round((parse(s) - parse(anchorToday())) / 86400000); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function typeTag(t) {
    var s = el("span", { cls: "tg tg-" + TYPE_COLOR[t], text: DATA.types[t] || "其他" });
    return s;
  }
  function marketOf(e) {
    if (e.market) return e.market;
    if (e.region === "美国") return "美股";
    if (e.region === "中国") return "A股";
    if (e.region === "港股" || e.region === "指数") return "港股";
    return "其他";
  }

  /* ---------- 顶部 ---------- */
  function drawHead() {
    var m = DATA.meta;
    window.CAL_DATA = DATA; // 供 update.js 读取 meta.generated_at
    if (typeof window.CALStamp === "function") window.CALStamp();
    $("footerText").textContent = "数据来源：" + m.sources.join("；") + "。日期与预测仅供研究跟踪参考，请以公司、交易所与指数编制方公告为准，不构成投资建议。";
    var sh = el("div");
    DATA.meta.sources.forEach(function (s) { sh.appendChild(el("div", { text: s })); });
    $("sources").appendChild(sh);
  }

  /* ---------- KPI 与提醒 ---------- */
  function drawKpis() {
    var K = $("kpis"); K.innerHTML = "";
    function kpi(label, val, sub, color) {
      var x = el("div", { cls: "kpi" });
      x.appendChild(el("span", { cls: "k", text: label }));
      var v = el("span", { cls: "v", text: String(val) });
      if (color) v.style.color = color;
      x.appendChild(v);
      x.appendChild(el("span", { cls: "s", text: sub }));
      K.appendChild(x);
    }
    var n7 = DATA.events.filter(function (e) { var d = daysUntil(e.date); return d >= 0 && d <= 7; }).length;
    kpi("未来 7 天", n7, "项事件", n7 ? "var(--up)" : null);
    TYPE_ORDER.forEach(function (t) {
      var n = DATA.events.filter(function (e) { var d = daysUntil(e.date); return e.type === t && d >= 0 && d <= 30; }).length;
      kpi(DATA.types[t] + " · 30天", n, "累计 " + (DATA.stats.byType[t] || 0));
    });

    // 7 天内提醒：高优先级事件（指数调整 / 港股通 / IPO / 业绩 / 三星宏观）
    var A = $("alert"); A.innerHTML = "";
    var urgentAll = DATA.events.filter(function (e) {
      var d = daysUntil(e.date);
      if (d < 0 || d > 7) return false;
      if (["index", "connect", "ipo", "earnings"].indexOf(e.type) >= 0) return true;
      return e.type === "macro" && e.star >= 3;
    });
    if (urgentAll.length) {
      var a = el("div", { cls: "alert" });
      var hd = el("div", { cls: "alert-hd" });
      hd.appendChild(el("span", { cls: "alert-ico", text: "◆" }));
      hd.appendChild(el("b", { text: "未来 7 天重点提醒" }));
      hd.appendChild(el("span", { cls: "alert-cnt", text: urgentAll.length + " 项" }));
      a.appendChild(hd);
      var grid = el("div", { cls: "alert-grid" });
      urgentAll.slice(0, 8).forEach(function (e) {
        var d = daysUntil(e.date);
        var card = el("div", { cls: "acard" });
        var dd = el("div", { cls: "acard-d" });
        dd.appendChild(el("b", { text: e.date.slice(5, 7) + "/" + e.date.slice(8) }));
        dd.appendChild(el("span", { text: d === 0 ? "今天" : (d === 1 ? "明天" : d + " 天后") }));
        card.appendChild(dd);
        var body = el("div", { cls: "acard-body" });
        var top = el("div", { cls: "acard-top" });
        top.appendChild(typeTag(e.type));
        if (e.market) top.appendChild(el("span", { cls: "mtag", text: e.market }));
        body.appendChild(top);
        body.appendChild(el("div", { cls: "acard-title", text: e.title }));
        card.appendChild(body);
        grid.appendChild(card);
      });
      a.appendChild(grid);
      A.appendChild(a);
    }
  }

  /* ---------- 筛选器 ---------- */
  function drawFilters() {
    // 类型
    var tc = $("typeChips"); tc.innerHTML = ""; tc.appendChild(document.createTextNode(""));
    var types = ["all"].concat(TYPE_ORDER.filter(function (t) { return DATA.stats.byType[t]; }));
    types.forEach(function (t) {
      var n = t === "all" ? DATA.events.length : (DATA.stats.byType[t] || 0);
      var b = el("button", { cls: "chip" + (FILTER.type === t ? " on" : "") });
      b.appendChild(document.createTextNode(t === "all" ? "全部" : DATA.types[t]));
      b.appendChild(el("span", { cls: "cn", text: "" + n }));
      b.addEventListener("click", function () { FILTER.type = t; LIST_OPEN = false; draw(); });
      tc.appendChild(b);
    });
    // 市场
    var mc = $("mktChips"); mc.innerHTML = "";
    ["all", "A股", "港股", "美股"].forEach(function (mk) {
      var b = el("button", { cls: "chip" + (FILTER.market === mk ? " on" : ""), text: mk === "all" ? "全部市场" : mk });
      b.addEventListener("click", function () { FILTER.market = mk; LIST_OPEN = false; draw(); });
      mc.appendChild(b);
    });
    // 范围
    var rc = $("rangeChips"); rc.innerHTML = "";
    [["future", "未来"], ["all", "全部"], ["past", "已过"]].forEach(function (r) {
      var b = el("button", { cls: "chip" + (FILTER.range === r[0] ? " on" : ""), text: r[1] });
      b.addEventListener("click", function () { FILTER.range = r[0]; LIST_OPEN = false; draw(); });
      rc.appendChild(b);
    });
    $("search").value = SEARCH;
  }

  function filteredEvents() {
    return DATA.events.filter(function (e) {
      if (FILTER.type !== "all" && e.type !== FILTER.type) return false;
      if (FILTER.market !== "all" && marketOf(e) !== FILTER.market) return false;
      var d = daysUntil(e.date);
      if (FILTER.range === "future" && d < 0) return false;
      if (FILTER.range === "past" && d >= 0) return false;
      if (MONTH_FILTER && e.date !== MONTH_FILTER) return false;
      if (SEARCH) {
        var hay = [e.title, e.stock, e.code, e.note, (e.indices || []).join(" ")].join(" ").toLowerCase();
        if (hay.indexOf(SEARCH.toLowerCase()) < 0) return false;
      }
      return true;
    });
  }

  /* ---------- 事件列表（按周分组） ---------- */
  function drawList() {
    var evs = filteredEvents();
    var L = $("eventList"); L.innerHTML = "";
    $("resultCount").textContent = "共 " + evs.length + " 项";
    if (MONTH_FILTER) {
      var clr = el("button", { cls: "morebtn", text: "清除日期筛选：" + MONTH_FILTER + " ×" });
      clr.addEventListener("click", function () { MONTH_FILTER = null; draw(); });
      L.appendChild(clr);
    }
    if (!evs.length) { L.appendChild(el("div", { cls: "placeholder", text: "当前筛选下暂无事件" })); return; }

    var total = evs.length;
    var shown = (LIST_OPEN || total <= 20) ? evs : evs.slice(0, 16);
    var lastWk = null;
    var lastDate = null;
    var t0 = parse(anchorToday());
    var thisWk = ymd(weekStart(t0));
    var nextWkDate = weekStart(t0); nextWkDate.setDate(nextWkDate.getDate() + 7);
    var nextWk = ymd(nextWkDate);

    shown.forEach(function (e) {
      var dt = parse(e.date), wk = ymd(weekStart(dt));
      if (wk !== lastWk) {
        var label = wk === thisWk ? "本周" : (wk === nextWk ? "下周" : (wk.slice(5) + " 当周"));
        L.appendChild(el("div", { cls: "wk", text: label }));
        lastWk = wk;
        lastDate = null; // 新周由周标题承担分隔，周内首日不再加分割线
      }
      var d = daysUntil(e.date);
      var dateChanged = e.date !== lastDate;
      var rowCls = "ev" + (d < 0 ? " past" : (d <= 7 ? " soon" : ""));
      if (dateChanged && lastDate !== null) rowCls += " daysep";
      var row = el("div", { cls: rowCls });
      lastDate = e.date;

      var ed = el("span", { cls: "ed" });
      ed.appendChild(document.createTextNode(e.date.slice(5) + " 周" + WD[dt.getDay()]));
      if (e.time) ed.appendChild(el("small", { text: e.time }));
      row.appendChild(ed);

      var tg = el("span", { cls: "etag" });
      tg.appendChild(typeTag(e.type));
      if (e.market) tg.appendChild(el("span", { cls: "mtag", text: e.market }));
      row.appendChild(tg);

      var t = el("span", { cls: "etitle" });
      t.appendChild(el("span", { cls: "nm", text: e.title }));
      if (e.note) t.appendChild(el("small", { cls: "enote", text: e.note }));
      row.appendChild(t);

      var cf = el("span", { cls: "ecf" });
      if (e.star) cf.appendChild(el("span", { cls: "star", text: "★".repeat(e.star) }));
      if (e.confidence) cf.appendChild(document.createTextNode((e.star ? " " : "") + e.confidence));
      cf.appendChild(el("span", { cls: "days", text: d < 0 ? (-d) + " 天前" : (d === 0 ? "今天" : d + " 天后") }));
      row.appendChild(cf);

      L.appendChild(row);
    });

    if (total > 20) {
      var more = el("button", { cls: "morebtn", text: LIST_OPEN ? "收起" : ("展开全部 " + total + " 项 ▾") });
      more.addEventListener("click", function () { LIST_OPEN = !LIST_OPEN; drawList(); });
      L.appendChild(more);
    }
  }

  /* ---------- 月历 ---------- */
  function barClass(t) { return { macro: "b-macro", index: "b-index", connect: "b-connect", lockup: "b-lockup", ipo: "b-ipo", earnings: "b-earnings" }[t] || "b-macro"; }

  function drawMonth() {
    var t0 = parse(anchorToday());
    var base = new Date(t0.getFullYear(), t0.getMonth() + MONTH_OFF, 1);
    $("calName").textContent = base.getFullYear() + " 年 " + (base.getMonth() + 1) + " 月";
    $("calNav").innerHTML = "";
    [["本月", 0]].forEach(function (x) {
      var b = el("button", { cls: "chip" + (MONTH_OFF === 0 ? " on" : ""), text: x[0] });
      b.addEventListener("click", function () { MONTH_OFF = 0; MONTH_FILTER = null; draw(); });
      $("calNav").appendChild(b);
    });

    // 该月的事件（遵循 type/market 过滤，但忽略日期范围与月历点选）
    var monthEvents = DATA.events.filter(function (e) {
      if (FILTER.type !== "all" && e.type !== FILTER.type) return false;
      if (FILTER.market !== "all" && marketOf(e) !== FILTER.market) return false;
      var d = parse(e.date);
      return d.getFullYear() === base.getFullYear() && d.getMonth() === base.getMonth();
    });
    var byDate = {};
    monthEvents.forEach(function (e) { (byDate[e.date] = byDate[e.date] || []).push(e); });

    var G = el("div", { cls: "mgrid" });
    ["一", "二", "三", "四", "五", "六", "日"].forEach(function (w) { G.appendChild(el("div", { cls: "h", text: w })); });
    var start = weekStart(base);
    for (var i = 0; i < 42; i++) {
      var day = new Date(start); day.setDate(start.getDate() + i);
      if (i >= 35 && day.getMonth() !== base.getMonth()) break;
      var key = ymd(day);
      var o = day.getMonth() !== base.getMonth();
      var cell = el("div", { cls: "mcell" + (o ? " o" : "") + (key === anchorToday() ? " today" : "") + (key === MONTH_FILTER ? " sel" : "") });
      cell.appendChild(el("span", { cls: "num", text: String(day.getDate()) }));
      var bars = el("div", { cls: "bars" });
      (byDate[key] || []).slice(0, 8).forEach(function (e) {
        var bar = el("i", { cls: barClass(e.type) });
        bar.title = e.title;
        bars.appendChild(bar);
      });
      cell.appendChild(bars);
      if (!o) {
        (function (kk) {
          cell.addEventListener("click", function () { MONTH_FILTER = (MONTH_FILTER === kk ? null : kk); LIST_OPEN = false; draw(); });
        })(key);
      }
      G.appendChild(cell);
    }
    $("monthGrid").innerHTML = "";
    $("monthGrid").appendChild(G);
    drawDayEvents(monthEvents);
  }

  function drawDayEvents(monthEvents) {
    var host = $("dayEvents"); host.innerHTML = "";
    var tip = $("calTip");
    if (!MONTH_FILTER) { tip.innerHTML = '<span class="mut">点击日期查看当日事件</span>'; return; }
    var list = monthEvents.filter(function (e) { return e.date === MONTH_FILTER; });
    tip.innerHTML = "";
    tip.appendChild(el("b", { text: MONTH_FILTER + " · " + list.length + " 项" }));
    if (!list.length) { host.appendChild(el("div", { cls: "placeholder", text: "当日无符合筛选的事件" })); return; }
    list.forEach(function (e) {
      var r = el("div", { cls: "dayrow" });
      var g = el("span", { cls: "dtg" }); g.appendChild(typeTag(e.type)); r.appendChild(g);
      var tt = el("span", { cls: "dtt" });
      tt.appendChild(document.createTextNode(e.title + (e.market ? "（" + e.market + "）" : "")));
      if (e.note) tt.appendChild(el("small", { text: e.note }));
      r.appendChild(tt);
      host.appendChild(r);
    });
  }

  /* ---------- 主绘制 ---------- */
  function draw() {
    drawFilters();
    drawList();
    drawMonth();
  }

  /* ---------- 事件绑定 ---------- */
  function bind() {
    $("prevM").addEventListener("click", function () { MONTH_OFF--; MONTH_FILTER = null; draw(); });
    $("nextM").addEventListener("click", function () { MONTH_OFF++; MONTH_FILTER = null; draw(); });
    var si = $("search");
    si.addEventListener("input", function () { SEARCH = si.value.trim(); LIST_OPEN = false; drawList(); });
    // 导航高亮
    document.querySelectorAll("#nav a").forEach(function (a) {
      a.addEventListener("click", function () {
        document.querySelectorAll("#nav a").forEach(function (x) { x.classList.remove("on"); });
        a.classList.add("on");
      });
    });
  }

  /* ---------- 启动 ---------- */
  fetch("./data/calendar_data.json")
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (d) {
      DATA = d;
      drawHead();
      drawKpis();
      bind();
      draw();
    })
    .catch(function (e) {
      $("eventList").innerHTML = '<div class="placeholder">数据加载失败：' + esc(e.message) + '</div>';
    });
})();
