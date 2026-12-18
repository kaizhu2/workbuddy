/* 财经日历 · Financial Calendar — app.js */
(function () {
  "use strict";

  var DATA = null;
  var FILTER = { type: "all", market: "all", range: "future", starOnly: false };
  var SEARCH = "";
  var MONTH_OFF = 0;          // 月历相对当前月的偏移
  var MONTH_FILTER = null;    // 月历选中的具体日期 (YYYY-MM-DD)
  var PAGE_LIMIT = 25;        // 渐进分页显示条数
  var WD = ["日", "一", "二", "三", "四", "五", "六"];
  var TYPE_ORDER = ["macro", "index", "connect", "lockup", "ipo", "earnings", "holiday"];
  var TYPE_COLOR = {
    macro: "macro", index: "index", connect: "connect",
    lockup: "lockup", ipo: "ipo", earnings: "earnings", holiday: "holiday"
  };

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
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function anchorToday() {
    var rt = realTodayISO();
    return (DATA && DATA.meta && DATA.meta.today && DATA.meta.today > rt) ? DATA.meta.today : rt;
  }
  function daysUntil(s) { return Math.round((parse(s) - parse(anchorToday())) / 86400000); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function typeTag(t) {
    return el("span", { cls: "tg tg-" + (TYPE_COLOR[t] || "macro"), text: (DATA.types && DATA.types[t]) || "其他" });
  }
  function marketOf(e) {
    if (e.market) return e.market;
    if (e.region === "美国") return "美股";
    if (e.region === "中国") return "A股";
    if (e.region === "港股") return "港股";
    return "全球";
  }
  /* ---------- 过滤规则：隐藏 A 股解禁金额 < 10 亿元 ---------- */
  function aShareLockupYi(e) {
    if (e.type !== "lockup" || marketOf(e) !== "A股") return null;
    if (typeof e.mcapYi === "number") return e.mcapYi;
    var arr = e.metrics || [];
    for (var i = 0; i < arr.length; i++) {
      var m = String(arr[i]).match(/市值\s*([\d.]+)\s*亿元/);
      if (m) return parseFloat(m[1]);
    }
    var m2 = String(e.note || "").match(/(?:解禁)?市值[约\s]*([\d.]+)\s*亿元/);
    return m2 ? parseFloat(m2[1]) : null;
  }
  function isHiddenEvent(e) {
    var yi = aShareLockupYi(e);
    return yi !== null && yi < 10;
  }

  function confClass(c) {
    if (!c) return "cf-est";
    if (c === "确定") return "cf-sure";
    if (c === "预约" || c.indexOf("申购确定") >= 0) return "cf-book";
    return "cf-est";
  }

  /* ---------- 顶部 ---------- */
  function drawHead() {
    var m = DATA.meta;
    window.CAL_DATA = DATA;
    if (typeof window.CALStamp === "function") window.CALStamp();
    $("footerText").textContent = "数据来源：" + m.sources.join("；") + "。日期与预测仅供研究跟踪参考，请以公司、交易所与指数编制方公告为准，不构成投资建议。";
    var srcEl = $("sources");
    srcEl.innerHTML = "";
    var sh = el("div");
    m.sources.forEach(function (s) { sh.appendChild(el("div", { text: s })); });
    srcEl.appendChild(sh);
  }

  /* ---------- KPI 与 7 天重点提醒（支持点击联动筛选） ---------- */
  function drawKpis() {
    var K = $("kpis"); K.innerHTML = "";
    function kpi(label, val, sub, color, dotCls, isActive, onClick) {
      var x = el("button", { cls: "kpi" + (isActive ? " active" : "") });
      x.type = "button";
      var kl = el("span", { cls: "k" });
      if (dotCls) kl.appendChild(el("i", { cls: dotCls }));
      kl.appendChild(document.createTextNode(label));
      x.appendChild(kl);
      var v = el("span", { cls: "v", text: String(val) });
      if (color) v.style.color = color;
      x.appendChild(v);
      x.appendChild(el("span", { cls: "s", text: sub }));
      if (onClick) x.addEventListener("click", onClick);
      K.appendChild(x);
    }

    var n7 = DATA.events.filter(function (e) { var d = daysUntil(e.date); return d >= 0 && d <= 7; }).length;
    var n7Star = DATA.events.filter(function (e) { var d = daysUntil(e.date); return d >= 0 && d <= 7 && (e.star || 0) >= 3; }).length;
    kpi("未来 7 天", n7, "其中三星重要 " + n7Star + " 项", n7 ? "var(--long)" : null, null,
      FILTER.range === "7d" && FILTER.type === "all",
      function () {
        FILTER.type = "all";
        FILTER.range = (FILTER.range === "7d") ? "future" : "7d";
        MONTH_FILTER = null; PAGE_LIMIT = 25; draw();
      });

    TYPE_ORDER.forEach(function (t) {
      var n30 = DATA.events.filter(function (e) { var d = daysUntil(e.date); return e.type === t && d >= 0 && d <= 30; }).length;
      var total = DATA.stats.byType[t] || 0;
      kpi((DATA.types[t] || t) + " · 30天", n30, "全窗口 " + total + " 项", null, "b-" + t,
        FILTER.type === t,
        function () {
          FILTER.type = (FILTER.type === t) ? "all" : t;
          MONTH_FILTER = null; PAGE_LIMIT = 25; draw();
        });
    });

    // 未来 7 天重点提醒：指数调整 / 港股通 / IPO / 业绩 / 三星宏观 / 三星大额解禁 / 三星休市交割
    var A = $("alert"); A.innerHTML = "";
    var urgentAll = DATA.events.filter(function (e) {
      var d = daysUntil(e.date);
      if (d < 0 || d > 7) return false;
      if (["index", "connect", "ipo"].indexOf(e.type) >= 0) return true;
      if (e.type === "earnings") return true;
      return (e.star || 0) >= 3;
    });
    if (urgentAll.length) {
      var a = el("div", { cls: "alert" });
      var hd = el("div", { cls: "alert-hd" });
      hd.appendChild(el("span", { cls: "alert-ico", text: "◆" }));
      hd.appendChild(el("b", { text: "未来 7 天重点提醒" }));
      hd.appendChild(el("span", { cls: "alert-sub", text: "点击卡片定位当日" }));
      hd.appendChild(el("span", { cls: "alert-cnt", text: urgentAll.length + " 项" }));
      a.appendChild(hd);
      var grid = el("div", { cls: "alert-grid" });
      urgentAll.slice(0, 8).forEach(function (e) {
        var d = daysUntil(e.date);
        var card = el("div", { cls: "acard" });
        card.title = e.title + (e.note ? " — " + e.note : "");
        var dd = el("div", { cls: "acard-d" });
        dd.appendChild(el("b", { text: e.date.slice(5, 7) + "/" + e.date.slice(8) }));
        dd.appendChild(el("span", { text: d === 0 ? "今天" : (d === 1 ? "明天" : d + " 天后") }));
        card.appendChild(dd);
        var body = el("div", { cls: "acard-body" });
        var top = el("div", { cls: "acard-top" });
        top.appendChild(typeTag(e.type));
        var mk = marketOf(e);
        if (mk) top.appendChild(el("span", { cls: "mtag", text: mk }));
        body.appendChild(top);
        body.appendChild(el("div", { cls: "acard-title", text: e.title }));
        card.appendChild(body);
        card.addEventListener("click", function () {
          MONTH_FILTER = e.date;
          var targetDt = parse(e.date), t0 = parse(anchorToday());
          MONTH_OFF = (targetDt.getFullYear() - t0.getFullYear()) * 12 + (targetDt.getMonth() - t0.getMonth());
          FILTER.type = "all"; FILTER.market = "all"; PAGE_LIMIT = 25;
          draw();
          var listEl = $("list");
          if (listEl) listEl.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        grid.appendChild(card);
      });
      a.appendChild(grid);
      A.appendChild(a);
    }
  }

  /* ---------- 过滤核心 ---------- */
  function matchRange(e) {
    if (MONTH_FILTER) return true; // 点选月历具体日期时，不受未来/已过范围遮挡
    var d = daysUntil(e.date);
    if (FILTER.range === "7d") return d >= 0 && d <= 7;
    if (FILTER.range === "30d") return d >= 0 && d <= 30;
    if (FILTER.range === "future") return d >= 0;
    if (FILTER.range === "past") return d < 0;
    return true;
  }
  function matchSearch(e) {
    if (!SEARCH) return true;
    var hay = [e.title, e.stock, e.code, e.note, marketOf(e), (e.indices || []).join(" "), (e.metrics || []).join(" ")].join(" ").toLowerCase();
    return hay.indexOf(SEARCH.toLowerCase()) >= 0;
  }
  function filteredEvents(ignoreType) {
    return DATA.events.filter(function (e) {
      if (!ignoreType && FILTER.type !== "all" && e.type !== FILTER.type) return false;
      if (FILTER.market !== "all" && marketOf(e) !== FILTER.market) return false;
      if (FILTER.starOnly && (e.star || 0) < 3) return false;
      if (!matchRange(e)) return false;
      if (MONTH_FILTER && e.date !== MONTH_FILTER) return false;
      if (!matchSearch(e)) return false;
      return true;
    });
  }

  /* ---------- 筛选器（类型计数动态跟随当前范围/市场/重要度） ---------- */
  function drawFilters() {
    var baseForCounts = filteredEvents(true);
    var cntByType = {};
    baseForCounts.forEach(function (e) { cntByType[e.type] = (cntByType[e.type] || 0) + 1; });

    var tc = $("typeChips"); tc.innerHTML = "";
    var types = ["all"].concat(TYPE_ORDER.filter(function (t) { return DATA.stats.byType[t]; }));
    types.forEach(function (t) {
      var n = t === "all" ? baseForCounts.length : (cntByType[t] || 0);
      var b = el("button", { cls: "chip" + (FILTER.type === t ? " on" : "") });
      b.appendChild(document.createTextNode(t === "all" ? "全部" : (DATA.types[t] || t)));
      b.appendChild(el("span", { cls: "cn", text: "" + n }));
      b.addEventListener("click", function () { FILTER.type = t; PAGE_LIMIT = 25; draw(); });
      tc.appendChild(b);
    });

    var mc = $("mktChips"); mc.innerHTML = "";
    ["all", "A股", "港股", "美股", "全球"].forEach(function (mk) {
      var b = el("button", { cls: "chip" + (FILTER.market === mk ? " on" : ""), text: mk === "all" ? "全部市场" : mk });
      b.addEventListener("click", function () { FILTER.market = mk; PAGE_LIMIT = 25; draw(); });
      mc.appendChild(b);
    });

    var rc = $("rangeChips"); rc.innerHTML = "";
    [["7d", "未来7天"], ["30d", "未来30天"], ["future", "未来全部"], ["all", "全部"], ["past", "已过"]].forEach(function (r) {
      var b = el("button", { cls: "chip" + (!MONTH_FILTER && FILTER.range === r[0] ? " on" : ""), text: r[1] });
      b.addEventListener("click", function () { FILTER.range = r[0]; MONTH_FILTER = null; PAGE_LIMIT = 25; draw(); });
      rc.appendChild(b);
    });

    var sb = $("starOnlyBtn");
    if (sb) sb.classList.toggle("on", FILTER.starOnly);
    $("search").value = SEARCH;
  }

  /* ---------- 事件列表（按周分组 + 渐进分页） ---------- */
  function drawList() {
    var evs = filteredEvents(false);
    var L = $("eventList"); L.innerHTML = "";
    $("resultCount").textContent = "共 " + evs.length + " 项";
    if (MONTH_FILTER) {
      var clr = el("button", { cls: "morebtn", text: "当前仅看日期：" + MONTH_FILTER + "（点击清除 ×）" });
      clr.style.marginBottom = "8px";
      clr.addEventListener("click", function () { MONTH_FILTER = null; PAGE_LIMIT = 25; draw(); });
      L.appendChild(clr);
    }
    if (!evs.length) { L.appendChild(el("div", { cls: "placeholder", text: "当前筛选下暂无事件" })); return; }

    var total = evs.length;
    var shown = evs.slice(0, PAGE_LIMIT);
    var lastWk = null;
    var lastDate = null;
    var t0 = parse(anchorToday());
    var thisWk = ymd(weekStart(t0));
    var nextWkDate = weekStart(t0); nextWkDate.setDate(nextWkDate.getDate() + 7);
    var nextWk = ymd(nextWkDate);

    // 预统计每周事件数
    var wkCounts = {};
    shown.forEach(function (e) {
      var wk = ymd(weekStart(parse(e.date)));
      wkCounts[wk] = (wkCounts[wk] || 0) + 1;
    });

    shown.forEach(function (e) {
      var dt = parse(e.date), wk = ymd(weekStart(dt));
      if (wk !== lastWk) {
        var label = wk === thisWk ? "本周" : (wk === nextWk ? "下周" : (wk.slice(5) + " 当周"));
        var wEl = el("div", { cls: "wk" });
        wEl.appendChild(document.createTextNode(label));
        wEl.appendChild(el("small", { text: wkCounts[wk] + " 项" }));
        L.appendChild(wEl);
        lastWk = wk;
        lastDate = null;
      }
      var d = daysUntil(e.date);
      var dateChanged = e.date !== lastDate;
      var rowCls = "ev" + (d < 0 ? " past" : (d === 0 ? " today-row" : (d <= 7 ? " soon" : "")));
      if (dateChanged && lastDate !== null) rowCls += " daysep";
      var row = el("div", { cls: rowCls });
      lastDate = e.date;

      var ed = el("span", { cls: "ed" });
      ed.appendChild(document.createTextNode(e.date.slice(5) + " 周" + WD[dt.getDay()]));
      if (e.time) ed.appendChild(el("small", { text: e.time }));
      row.appendChild(ed);

      var tg = el("span", { cls: "etag" });
      tg.appendChild(typeTag(e.type));
      var mk = marketOf(e);
      if (mk) tg.appendChild(el("span", { cls: "mtag", text: mk }));
      row.appendChild(tg);

      var t = el("span", { cls: "etitle" });
      t.appendChild(el("span", { cls: "nm", text: e.title }));
      if (e.code) t.appendChild(el("span", { cls: "code", text: e.code }));

      // 结构化指标徽章（前值/预期、盘前/盘后/EPS、ADT倍数、超购倍数、指数归属）
      var hasMetrics = (e.metrics && e.metrics.length) || (e.indices && e.indices.length);
      if (hasMetrics) {
        var mr = el("div", { cls: "emetric-row" });
        (e.indices || []).forEach(function (ix) {
          mr.appendChild(el("span", { cls: "emetric idx", text: ix }));
        });
        (e.metrics || []).forEach(function (m) {
          var isWarn = (e.type === "lockup" && (e.star || 0) >= 3);
          mr.appendChild(el("span", { cls: "emetric" + (isWarn ? " warn" : ""), text: m }));
        });
        t.appendChild(mr);
      }
      if (e.note) t.appendChild(el("small", { cls: "enote", text: e.note }));
      row.appendChild(t);

      var cf = el("span", { cls: "ecf" });
      var cfTop = el("span", { cls: "ecf-top" });
      if (e.star) cfTop.appendChild(el("span", { cls: "star", text: "★".repeat(e.star) }));
      if (e.confidence) cfTop.appendChild(el("span", { cls: "cf-badge " + confClass(e.confidence), text: e.confidence }));
      cf.appendChild(cfTop);
      cf.appendChild(el("span", { cls: "days", text: d < 0 ? (-d) + " 天前" : (d === 0 ? "今天" : d + " 天后") }));
      row.appendChild(cf);

      L.appendChild(row);
    });

    if (total > PAGE_LIMIT) {
      var bar = el("div", { cls: "morebar" });
      var nextStep = Math.min(total - PAGE_LIMIT, 40);
      var more1 = el("button", { cls: "morebtn", text: "加载更多 (+" + nextStep + " 项)" });
      more1.addEventListener("click", function () { PAGE_LIMIT += 40; drawList(); });
      var moreAll = el("button", { cls: "morebtn", text: "展开全部 " + total + " 项 ▾" });
      moreAll.addEventListener("click", function () { PAGE_LIMIT = total; drawList(); });
      bar.appendChild(more1);
      bar.appendChild(moreAll);
      L.appendChild(bar);
    } else if (total > 25) {
      var less = el("button", { cls: "morebtn", text: "收起至前 25 项 ▴" });
      less.style.marginTop = "10px";
      less.addEventListener("click", function () { PAGE_LIMIT = 25; drawList(); });
      L.appendChild(less);
    }
  }

  /* ---------- 月历 ---------- */
  function barClass(t) { return "b-" + (TYPE_COLOR[t] || "macro"); }

  function drawMonth() {
    var t0 = parse(anchorToday());
    var base = new Date(t0.getFullYear(), t0.getMonth() + MONTH_OFF, 1);
    $("calName").textContent = base.getFullYear() + " 年 " + (base.getMonth() + 1) + " 月";
    $("calNav").innerHTML = "";
    [["本月", 0], ["下月", 1], ["后月", 2]].forEach(function (x) {
      var b = el("button", { cls: "chip" + (MONTH_OFF === x[1] ? " on" : ""), text: x[0] });
      b.addEventListener("click", function () { MONTH_OFF = x[1]; MONTH_FILTER = null; PAGE_LIMIT = 25; draw(); });
      $("calNav").appendChild(b);
    });

    var monthEvents = DATA.events.filter(function (e) {
      if (FILTER.type !== "all" && e.type !== FILTER.type) return false;
      if (FILTER.market !== "all" && marketOf(e) !== FILTER.market) return false;
      if (FILTER.starOnly && (e.star || 0) < 3) return false;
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
      var dayList = byDate[key] || [];
      var cell = el("div", { cls: "mcell" + (o ? " o" : "") + (key === anchorToday() ? " today" : "") + (key === MONTH_FILTER ? " sel" : "") });
      var ctop = el("div", { cls: "mcell-top" });
      ctop.appendChild(el("span", { cls: "num", text: String(day.getDate()) }));
      if (!o && dayList.length) ctop.appendChild(el("span", { cls: "cnt", text: String(dayList.length) }));
      cell.appendChild(ctop);

      var bars = el("div", { cls: "bars" });
      // 每类去重色条优先展示不同类型，避免同一天 10 条业绩挤掉宏观色条
      var seenTypes = [];
      dayList.forEach(function (e) {
        if (seenTypes.indexOf(e.type) < 0) seenTypes.push(e.type);
      });
      seenTypes.slice(0, 6).forEach(function (tp) {
        var bar = el("i", { cls: barClass(tp) });
        bar.title = DATA.types[tp] || tp;
        bars.appendChild(bar);
      });
      cell.appendChild(bars);
      if (!o) {
        (function (kk) {
          cell.addEventListener("click", function () {
            MONTH_FILTER = (MONTH_FILTER === kk ? null : kk);
            PAGE_LIMIT = 25;
            draw();
          });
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
    list.slice(0, 20).forEach(function (e) {
      var r = el("div", { cls: "dayrow" });
      var g = el("span", { cls: "dtg" }); g.appendChild(typeTag(e.type)); r.appendChild(g);
      var tt = el("span", { cls: "dtt" });
      var mk = marketOf(e);
      tt.appendChild(document.createTextNode(e.title + (mk ? "（" + mk + "）" : "")));
      if (e.note) tt.appendChild(el("small", { text: e.note }));
      r.appendChild(tt);
      host.appendChild(r);
    });
    if (list.length > 20) {
      host.appendChild(el("div", { cls: "mut", text: "另有 " + (list.length - 20) + " 项，请查看左侧完整列表" }));
    }
  }

  /* ---------- ICS 导出 ---------- */
  function exportICS() {
    var evs = filteredEvents(false).slice(0, 300);
    if (!evs.length) { alert("当前筛选下没有可导出的事件"); return; }
    function icsEsc(s) { return String(s || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;"); }
    var lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//HK Research Desk//Financial Calendar//CN", "CALSCALE:GREGORIAN"];
    evs.forEach(function (e, idx) {
      var d0 = e.date.replace(/-/g, "");
      var dtNext = parse(e.date); dtNext.setDate(dtNext.getDate() + 1);
      var d1 = ymd(dtNext).replace(/-/g, "");
      var desc = [
        (DATA.types[e.type] || e.type) + " | " + marketOf(e),
        e.metrics ? e.metrics.join(" · ") : "",
        e.note || ""
      ].filter(Boolean).join("\\n");
      lines.push("BEGIN:VEVENT");
      lines.push("UID:cal-" + d0 + "-" + idx + "@workbuddy");
      lines.push("DTSTART;VALUE=DATE:" + d0);
      lines.push("DTEND;VALUE=DATE:" + d1);
      lines.push("SUMMARY:" + icsEsc("[" + (DATA.types[e.type] || e.type) + "] " + e.title));
      lines.push("DESCRIPTION:" + icsEsc(desc));
      lines.push("END:VEVENT");
    });
    lines.push("END:VCALENDAR");
    var blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "financial-calendar-" + anchorToday() + ".ics";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ---------- 主绘制 ---------- */
  function draw() {
    drawKpis();
    drawFilters();
    drawList();
    drawMonth();
  }

  /* ---------- 事件绑定 ---------- */
  function bind() {
    $("prevM").addEventListener("click", function () { MONTH_OFF--; MONTH_FILTER = null; PAGE_LIMIT = 25; draw(); });
    $("nextM").addEventListener("click", function () { MONTH_OFF++; MONTH_FILTER = null; PAGE_LIMIT = 25; draw(); });
    var si = $("search");
    si.addEventListener("input", function () { SEARCH = si.value.trim(); PAGE_LIMIT = 25; drawFilters(); drawList(); });
    var sb = $("starOnlyBtn");
    if (sb) {
      sb.addEventListener("click", function () { FILTER.starOnly = !FILTER.starOnly; PAGE_LIMIT = 25; draw(); });
    }
    var icsBtn = $("exportIcsBtn");
    if (icsBtn) icsBtn.addEventListener("click", exportICS);
  }

  /* ---------- 启动 ---------- */
  fetch("./data/calendar_data.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (d) {
      DATA = d;
      DATA.events = (DATA.events || []).filter(function (e) { return !isHiddenEvent(e); });
      var byType = {};
      DATA.events.forEach(function (e) { byType[e.type] = (byType[e.type] || 0) + 1; });
      DATA.stats = Object.assign({}, DATA.stats, { total: DATA.events.length, byType: byType });
      drawHead();
      bind();
      draw();
    })
    .catch(function (e) {
      $("eventList").innerHTML = '<div class="placeholder">数据加载失败：' + esc(e.message) + '</div>';
    });
})();
