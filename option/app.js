/* Options Flow Radar — client */
(function () {
  "use strict";

  var S = {
    meta: null, uni: [], anom: [], chains: {}, bt: null,
    filter: { m: "all", d: "all", s: "score", g: "all" },
    cur: null, chainCur: null, chainPick: null, ladderMode: "vol", chainGroups: [],
    bust: null, checking: false, lastCheck: null,
    paper: null, paperAt: null, oiDaily: null, oiOpen: null, hist: null, histDate: null, histDay: null, histCur: null, histOiCur: null
  };
  var GROUP_LABEL = { cn: "中国资产", ndx: "纳斯达克100", spx: "美股大市值", idx: "指数" };
  var UI_KEY = "option.ui.v1";

  /* 记住勾选项：分组/市场/方向/排序、期权链成交量/持仓切换、当前标签页。
     这些是纯展示偏好，与实时数据无关，单独存一份 localStorage。 */
  function saveUI() {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify({
        filter: S.filter, ladder: S.ladderMode, tab: S.tab || "radar"
      }));
    } catch (e) {}
  }
  function loadUI() {
    var u;
    try { u = JSON.parse(localStorage.getItem(UI_KEY) || "null"); } catch (e) {}
    if (!u || typeof u !== "object") return;
    var f = u.filter || {};
    if (f.g === "all" || f.g === "cn" || f.g === "ndx") S.filter.g = f.g;
    if (f.m === "all" || f.m === "HK" || f.m === "US") S.filter.m = f.m;
    if (f.d === "all" || f.d === "bullish" || f.d === "bearish") S.filter.d = f.d;
    if (f.s === "score" || f.s === "prem" || f.s === "vol" || f.s === "chg") S.filter.s = f.s;
    if (u.ladder === "oi" || u.ladder === "vol") S.ladderMode = u.ladder;
    if (u.tab === "radar" || u.tab === "chain" || u.tab === "hist" || u.tab === "bt" || u.tab === "about") S.tab = u.tab;
  }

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
      if (a >= 1e3) return "$" + (a >= 1e4 ? (v / 1e3).toFixed(0) : (v / 1e3).toFixed(1)) + "K";
      return "$" + nf(v);
    }
    if (a >= 1e8) return "HK$" + (v / 1e8).toFixed(2) + "亿";
    if (a >= 1e4) {
      var w = v / 1e4;
      return "HK$" + (Math.abs(w) < 100 ? w.toFixed(1) : nf(w, 0)) + "万";
    }
    return "HK$" + nf(v);
  }
  function vol(v) {
    if (v == null) return "–";
    if (v >= 1e6) return (v / 1e6).toFixed(2) + "M";
    if (v >= 1e4) {
      var k = v / 1e3;
      return (k >= 999.95 ? Math.round(k) : k.toFixed(1)) + "K";
    }
    return nf(v);
  }
  function dstr(d) {
    if (!d) return "–";
    var md = d.slice(5).replace("-", "/");
    var y = d.slice(0, 4), now = String(new Date().getFullYear());
    return y === now ? md : y.slice(2) + "/" + md;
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
  function mktBadge(m, kind, group) {
    if (kind === "index") return '<span class="badge idx">指数</span>';
    if (group === "ndx") return '<span class="badge ndx">纳指100</span>';
    if (group === "spx") return '<span class="badge us">美股</span>';
    return m === "US" ? '<span class="badge us">中概</span>' : '<span class="badge hk">港股</span>';
  }
  function getJSON(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(url + " " + r.status);
      return r.json();
    });
  }
  function fmtDate(d) {
    var m = ("0" + (d.getMonth() + 1)).slice(-2), dd = ("0" + d.getDate()).slice(-2);
    return d.getFullYear() + "-" + m + "-" + dd;
  }
  function isNum(v) { return v != null && isFinite(v); }
  function pcText(p, c) {
    if (!p && !c) return { t: "–", c: "dim" };
    if (!c) return { t: "∞", c: "down" };
    var r = p / c;
    return { t: r.toFixed(2), c: r > 1.05 ? "down" : r < 0.95 ? "up" : "dim" };
  }
  function dOI(v) {
    if (!isNum(v) || v === 0) return "–";
    return (v > 0 ? "+" : "") + nf(v);
  }
  /* 美股全称常带 Common Stock / Inc. / Class A 等后缀，表格里只留品牌名。 */
  function shortName(name) {
    if (!name) return "";
    var s = String(name);
    s = s.replace(/\s*\([^)]*\b(?:DE|ADS|ADR)\b[^)]*\)/gi, "");
    s = s.replace(/\s*\b(?:American Depository Shares|American Depositary Shares|Ordinary Shares|Common Shares|Common Stock)\b.*$/i, "");
    s = s.replace(/\s*\bClass\s+[A-Z]\b.*$/i, "");
    s = s.replace(/,?\s*\b(?:Inc\.?|Incorporated|Corporation|Corp\.?|Limited|Ltd\.?|Holdings?|Company|Co\.?|plc)\b\.?/gi, "");
    s = s.replace(/[,\s]+$/g, "").replace(/^\s+/, "");
    return s || name;
  }
  var CHARTS = [];
  function isDark() {
    return document.documentElement.getAttribute("data-theme") === "dark";
  }
  function chartTheme() {
    var d = isDark();
    return {
      dark: d,
      tipBg: d ? "#1b222c" : "#ffffff",
      tipBorder: d ? "#2f3a48" : "#e3e6ea",
      tipText: d ? "#e6edf3" : "#101418",
      axisText: d ? "#8b949e" : "#98a2ad",
      axisLine: d ? "#2f3a48" : "#e3e6ea",
      splitLine: d ? "#212936" : "#eef1f4",
      priceLine: d ? "#58a6ff" : "#2b5f8a",
      priceArea: d ? "rgba(88,166,255,.10)" : "rgba(43,95,138,.06)",
      gold: d ? "#e3b341" : "#a9812f",
      goldFill: d ? "rgba(227,179,65,.18)" : "rgba(169,129,47,.16)",
      up: d ? "#f85149" : "#c8322b",
      down: d ? "#3fb950" : "#1f8a5f"
    };
  }
  function mountChart(dom, option) {
    if (!dom || !window.echarts) return null;
    if (dom.__chart) { try { dom.__chart.dispose(); } catch (e) {} }
    CHARTS = CHARTS.filter(function (c) { return c && !c.isDisposed(); });
    var c = echarts.init(dom);
    c.setOption(option);
    dom.__chart = c;
    CHARTS.push(c);
    return c;
  }
  window.addEventListener("desk-theme-change", function () {
    if (S.bt) { renderBtCharts(); renderPaperChart(); }
    if (S.cur) { var a = S.anom.filter(function (x) { return x.id === S.cur; })[0]; if (a) loadPriceChart(a, a.forecast || {}, $("pxChart")); }
    if (S.chainCur && S.chains[S.chainCur]) openChain(S.chainCur);
  });
  window.addEventListener("resize", function () {
    CHARTS = CHARTS.filter(function (c) { return c && !c.isDisposed(); });
    CHARTS.forEach(function (c) { c.resize(); });
  });

  /* --------------------------------------------------------------- init */
  function dataURL(p) { return S.bust ? p + "?_=" + S.bust : p; }

  function loadAll(bust) {
    if (bust) { S.bust = Date.now(); S.chains = {}; S.hist = null; S.histDay = null; }
    return Promise.all([
      getJSON(dataURL("data/meta.json")),
      getJSON(dataURL("data/universe.json")),
      getJSON(dataURL("data/anomalies.json")),
      fetch(dataURL("data/paper.json"), { cache: "no-store" }).then(function (r) {
        return r.ok ? r.json() : null;
      }).catch(function () { return null; }),
      fetch(dataURL("data/oi_daily.json"), { cache: "no-store" }).then(function (r) {
        return r.ok ? r.json() : null;
      }).catch(function () { return null; })
    ]).then(function (res) {
      S.meta = res[0];
      S.uni = res[1].items || [];
      S.anom = res[2].items || [];
      S.paper = res[3];
      S.oiDaily = res[4];
      S.lastCheck = new Date();
      return res;
    });
  }

  function init() {
    loadUI();
    loadAll().then(function () {
      renderMeta();
      renderMacroBar();
      renderRadar();
      renderAbout();
      bindTabs();
      bindRadarCtrl();
      bindChain();
      bindHist();
      bindUpdate();
      loadBacktest();
      syncRadarChips();                    // restore remembered filter selections
      var h = location.hash.replace("#", "");
      if (h && /^tab-/.test(h)) switchTab(h.slice(4));
      else if (h && /^(HK|US|HKX|USX)_/.test(h)) {
        switchTab("chain");
        openChain(h);
      } else if (h) {
        var cid = resolveCode(h);            // allow #BABA / #00700 shortcuts
        if (cid) { switchTab("chain"); openChain(cid); $("q").value = h; }
      } else if (S.tab && S.tab !== "radar") {
        switchTab(S.tab);                    // remember last tab when no hash
      }
    }).catch(function (e) {
      if ($("hdMeta")) $("hdMeta").innerHTML = '<span class="down">数据加载失败：' + e.message + "</span>";
    });
  }

  function srcTag(live) {
    return live ? ' <span class="badge live">实时</span>' : ' <span class="badge snap">快照</span>';
  }

  function renderMeta() {
    var m = S.meta || {}, c = m.counts || {};
    var t = m.generated_at ? m.generated_at.replace("T", " ").slice(0, 16) : "–";
    var cnN = (c.hk_classes || 0) + (c.us_adr || 0);
    var st = document.querySelector("header .upd-stamp b");
    if (st) st.textContent = m.live ? (m.live_at || t) : t;
    var meta = $("hdMeta");
    if (meta) meta.innerHTML =
      '<span>港股期权 <b>' + (m.hk_trade_date || "–") + '</b></span>' +
      '<span>美股期权 <b>' + (m.us_trade_date || "–") + '</b></span>';
    var anomEl = $("hdAnom");
    if (anomEl) anomEl.textContent = "异动 " + nf(c.anomalies || 0) + " · ";
    var fm = $("footMeta");
    if (fm) fm.textContent = "港股期权 " + (m.hk_trade_date || "–") + " · 美股期权 " +
      (m.us_trade_date || "–") + " · 中国资产 " + nf(cnN) + " 个 / 纳指100 " + nf(c.us_ndx || 0) + " 个";
  }

  function renderMacroBar() {
    var box = $("macroBar");
    if (!box) return;
    var items = (S.meta && S.meta.macro) || [];
    if (!items.length) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = '<div class="macro-lbl">宏观波动与基准</div><div class="macro-list">' +
      items.map(function (it) {
        var clickable = it.id ? ' data-mid="' + it.id + '"' : "";
        var sub = [];
        if (it.iv_atm) sub.push("IV " + (it.iv_atm * 100).toFixed(0) + "%");
        if (it.implied_move_pct) sub.push("±" + it.implied_move_pct.toFixed(1) + "%");
        if (it.pcr_vol != null) sub.push("PCR " + it.pcr_vol.toFixed(2));
        if (it.gex != null) sub.push("GEX " + (it.gex >= 0 ? "+" : "−"));
        return '<div class="macro-item' + (it.id ? " click" : "") + '"' + clickable +
          (it.id ? ' title="点击查看 ' + it.sym + ' 完整期权链"' : "") + '>' +
          '<div class="m-top"><b>' + it.sym + '</b><span>' + it.name + '</span></div>' +
          '<div class="m-px mono">' + nf(it.price, it.price < 100 ? 2 : 0) +
          ' <em class="' + cls(it.chg) + '">' + pct(it.chg, 1) + '</em></div>' +
          (sub.length ? '<div class="m-sub mono">' + sub.join(" · ") + '</div>' : '<div class="m-sub">波动率指数</div>') +
          '</div>';
      }).join("") + '</div>';
    Array.prototype.forEach.call(box.querySelectorAll(".macro-item[data-mid]"), function (el2) {
      el2.onclick = function () {
        switchTab("chain");
        openChain(el2.dataset.mid);
      };
    });
  }

  /* ------------------------------------------------------- update button */
  function setBtn(busy, label) {
    var b = $("updBtn");
    if (!b) return;
    b.classList.toggle("busy", !!busy);
    b.disabled = !!busy;
    b.querySelector("span.t").textContent = busy ? (label || "更新中…") : "更新";
    var ring = b.querySelector(".ring"); if (ring) ring.style.display = busy ? "inline-block" : "none";
  }

  function msg(text, kind) {
    var el2 = $("updMsg");
    if (!el2) return;
    el2.textContent = text;
    el2.className = "updmsg " + (kind || "");
    clearTimeout(msg._t);
    msg._t = setTimeout(function () { el2.className = "updmsg fade"; }, 9000);
  }

  function bindUpdate() {
    $("updBtn").onclick = function () { checkUpdate(true); };
    setInterval(function () {
      if (document.visibilityState === "visible") checkUpdate(false);
    }, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState !== "visible") return;
      if (!S.lastCheck || Date.now() - S.lastCheck.getTime() > 5 * 60 * 1000) checkUpdate(false);
    });
  }

  function checkUpdate(manual) {
    if (S.checking) return;
    return manual ? liveUpdate() : autoCheck();
  }

  /* 自动检查（每 5 分钟）：只比对版本，不抓实时数据 */
  function autoCheck() {
    S.checking = true;
    var stamp = Date.now();
    var firstOfDay = paperDay() !== todayStr();
    fetch("data/meta.json?_=" + stamp, { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (m) {
        var old = S.meta || {};
        var changed = !old.generated_at || m.generated_at !== old.generated_at ||
          m.hk_trade_date !== old.hk_trade_date || m.us_trade_date !== old.us_trade_date;
        S.lastCheck = new Date();
        if (!changed) {
          return firstOfDay ? loadPaper(true).catch(function () { return null; }) : null;
        }
        S.bust = stamp;
        return loadAll(true).then(function () {
          renderMeta(); renderMacroBar(); renderRadar(); renderAbout();
          S.bt = null; loadBacktest();
          if (S.chainCur) openChain(S.chainCur);
          if (S.tab === "hist") openHist(S.histDate);
          return loadPaper(true).catch(function () { return null; });
        });
      })
      .catch(function () { /* 静默 */ })
      .then(function () { S.checking = false; });
  }

  /* --------------------------------------------------------- 实时抓取 */
  var LIVE_LABEL = {
    "hk-report": "港交所日报", "hk-quotes": "港股行情", "hk-index": "指数期权",
    "us-chain": "美股期权链", "score": "重新打分"
  };

  function liveOpen() {
    var bar = $("liveBar");
    if (!bar) return;
    bar.hidden = false;
    $("liveSteps").innerHTML = "";
    $("liveCfg").hidden = true;
    $("liveCfg").onclick = function () { switchTab("about"); liveClose(); };
  }
  function liveClose() {
    var bar = $("liveBar");
    if (bar) bar.hidden = true;
  }
  function liveStep(k, st, txt) {
    var box = $("liveSteps");
    if (!box) return;
    var el2 = box.querySelector('[data-k="' + k + '"]');
    if (!el2) {
      el2 = document.createElement("span");
      el2.dataset.k = k;
      el2.innerHTML = "<b>" + (LIVE_LABEL[k] || k) + "</b><span></span>";
      box.appendChild(el2);
    }
    el2.className = "lb " + (st || "");
    el2.querySelector("span").textContent = txt || "";
  }

  /* 同步服务端已发布的最新数据。服务端（GitHub Actions）每小时直连港交所 /
     Nasdaq 抓取并用与页面相同的规则重建 data/*.json，因此这里只需带 cache-bust
     重新拉取一次即可拿到最新异动，不再依赖浏览器端不可靠的公共 CORS 代理。 */
  function syncPublished(t0, note) {
    return loadAll(true).then(function () {
      S.live = false;
      renderMeta(); renderRadar(); renderAbout();
      if (S.chainCur) openChain(S.chainCur);
      if (S.tab === "hist") openHist(S.histDate);
      S.bt = null; loadBacktest();
      var m = S.meta || {};
      msg("已更新至最新数据（港股 " + (m.hk_trade_date || "–") +
        " · 美股 " + (m.us_trade_date || "–") + " · 异动 " + S.anom.length + " 个）" +
        (note ? "　" + note : "") + "　耗时 " + Math.round((Date.now() - t0) / 1000) + "s", "ok");
      return loadPaper(true).catch(function () { return null; });
    }, function () {
      msg("已保留当前数据，暂时无法获取更新。", "ok");
    });
  }

  function liveUpdate() {
    if (!window.LIVE) { msg("实时引擎未加载（live.js 缺失）", "err"); return; }
    S.checking = true;
    setBtn(true, "更新中…");
    var t0 = Date.now();
    var custom = LIVE.getProxy();

    // 默认：服务端自动更新为主通道，直接同步最新发布数据，不报代理错误。
    if (!custom) {
      return syncPublished(t0, "数据由服务端每小时自动更新").then(function () {
        S.checking = false; setBtn(false);
      });
    }

    // 配置了自定义代理：优先尝试浏览器实时抓取，失败则静默回退快照。
    liveOpen();
    LIVE.run({
      published: { uni: S.uni, anom: S.anom, meta: S.meta },
      calib: (S.bt || {}).calibration
    }, liveStep).then(function (res) {
      var m = res.meta;
      var good = m.hk_live || m.us_live;
      if (good) {
        applyLive(res);
        var head = "港股期权 " + (m.hk_trade_date || "–") + (m.hk_live ? "（实时）" : "（快照）") +
          " · 美股期权 " + (m.us_trade_date || "–") + (m.us_live ? "（实时）" : "（快照）");
        msg("已更新：" + head + "　异动 " + res.anom.length + " 个 · 耗时 " +
          Math.round((Date.now() - t0) / 1000) + "s", "ok");
        setTimeout(liveClose, 6000);
        return loadPaper(true).catch(function () { return null; });
      }
      return syncPublished(t0, "实时通道暂不可用，已用代理通道回退到最新快照");
    }).catch(function () {
      return syncPublished(t0, "实时通道暂不可用，已回退到最新快照");
    }).then(function () {
      liveClose(); S.checking = false; setBtn(false);
    });
  }

  function applyLive(res) {
    S.bust = Date.now();
    S.uni = res.uni || [];
    S.anom = res.anom || [];
    S.chains = res.chains || {};
    S.meta = res.meta || S.meta;
    S.live = true;
    S.lastCheck = new Date();
    S.cur = null;
    renderMeta();
    renderRadar();
    renderAbout();
    if (S.chainCur) openChain(S.chainCur);
    if (S.tab === "hist") openHist(S.histDate);
  }

  function bindTabs() {
    Array.prototype.forEach.call($("tabs").children, function (b) {
      b.onclick = function () { switchTab(b.dataset.tab); };
    });
  }
  function switchTab(name) {
    S.tab = name;
    Array.prototype.forEach.call($("tabs").children, function (b) {
      b.classList.toggle("on", b.dataset.tab === name);
    });
    ["radar", "chain", "hist", "bt", "about"].forEach(function (t) {
      $("tab-" + t).hidden = t !== name;
    });
    if (location.hash !== "tab-" + name) location.hash = "tab-" + name;
    if (name === "hist") openHist(S.histDate);
    if (name === "bt") setTimeout(function () { renderBtCharts(); renderPaperChart(); }, 40);
    saveUI();
  }

  function syncRadarChips() {
    var map = [["g", "data-g"], ["m", "data-f"], ["d", "data-d"], ["s", "data-s"]];
    map.forEach(function (p) {
      Array.prototype.forEach.call($("radarCtrl").querySelectorAll("[" + p[1] + "]"), function (x) {
        x.classList.toggle("on", x.getAttribute(p[1]) === S.filter[p[0]]);
      });
    });
  }

  /* -------------------------------------------------------------- radar */
  function bindRadarCtrl() {
    Array.prototype.forEach.call($("radarCtrl").querySelectorAll("[data-g]"), function (b) {
      b.onclick = function () {
        S.filter.g = b.dataset.g;
        $("radarCtrl").querySelectorAll("[data-g]").forEach(function (x) { x.classList.toggle("on", x === b); });
        saveUI(); renderRadar();
      };
    });
    Array.prototype.forEach.call($("radarCtrl").querySelectorAll("[data-f]"), function (b) {
      b.onclick = function () {
        S.filter.m = b.dataset.f;
        $("radarCtrl").querySelectorAll("[data-f]").forEach(function (x) { x.classList.toggle("on", x === b); });
        saveUI(); renderRadar();
      };
    });
    Array.prototype.forEach.call($("radarCtrl").querySelectorAll("[data-d]"), function (b) {
      b.onclick = function () {
        S.filter.d = b.dataset.d;
        $("radarCtrl").querySelectorAll("[data-d]").forEach(function (x) { x.classList.toggle("on", x === b); });
        saveUI(); renderRadar();
      };
    });
    Array.prototype.forEach.call($("radarCtrl").querySelectorAll("[data-s]"), function (b) {
      b.onclick = function () {
        S.filter.s = b.dataset.s;
        $("radarCtrl").querySelectorAll("[data-s]").forEach(function (x) { x.classList.toggle("on", x === b); });
        saveUI(); renderRadar();
      };
    });
  }

  function inGroup(a) {
    if (S.filter.g === "all") return true;
    if (S.filter.g === "cn") return a.group === "cn";
    return a.group === S.filter.g;
  }

  function filtered() {
    var out = S.anom.filter(function (a) {
      if (!inGroup(a)) return false;
      if (S.filter.m !== "all" && a.market !== S.filter.m) return false;
      if (S.filter.d !== "all" && a.direction !== S.filter.d) return false;
      return true;
    });
    var key = S.filter.s;
    out.sort(function (a, b) {
      if (key === "rvol") return (b.rvol || 0) - (a.rvol || 0);
      if (key === "doi") {
        var da = a.oi_change ? (a.oi_change.fresh || 0) + (a.oi_change.cut || 0) : 0;
        var db = b.oi_change ? (b.oi_change.fresh || 0) + (b.oi_change.cut || 0) : 0;
        return db - da;
      }
      if (key === "prem") return (b.tot_prem || 0) - (a.tot_prem || 0);
      if (key === "vol") return (b.vol || 0) - (a.vol || 0);
      if (key === "chg") return (b.chg || 0) - (a.chg || 0);
      return (b.score || 0) - (a.score || 0);
    });
    return out;
  }

  /* 异动表格的表头（列宽 + 两行式说明），雷达与历史页共用。 */
  function radarTableHead() {
    return ['<table class="radar-tbl"><colgroup>',
      '<col style="width:16%"><col style="width:8%"><col style="width:10%">',
      '<col style="width:8%"><col style="width:6%"><col style="width:12%">',
      '<col style="width:12%"><col style="width:12%"><col style="width:8%">',
      '<col style="width:8%"></colgroup><thead><tr>',
      "<th>代码 / 名称</th><th>现价 / 涨跌</th>",
      '<th title="当日全链期权成交量 ÷ 该标的过去 20 个交易日的成交量中位数">相对放量</th>',
      "<th>异动评分</th>",
      '<th title="v8 统一预测方向：由全量逐日回测校准后的方向价差决定；与当日资金流方向相反（资金流是反向指标）">方向</th>',
      '<th title="Call 当日未平仓净变动：+ 加仓 / − 减仓（相对前一交易日）">Call ΔOI</th>',
      '<th title="Put 当日未平仓净变动：+ 加仓 / − 减仓（相对前一交易日）">Put ΔOI</th>',
      "<th>看涨 / 看跌名义</th><th>最大单笔</th>",
      '<th title="v8 统一算法给出的两周预测（含信号层级、次日开盘基准与扣恒指超额参考），与「方向」列始终一致">两周判断</th>',
      "</tr></thead><tbody>"].join("");
  }

  /* 单行异动表格 HTML：异动雷达与历史数据页共用同一套列与样式。 */
  function anomRowHtml(a, maxDoi, maxScore) {
    var top = (a.contracts || [])[0] || {};
    var big = (a.contracts || []).slice().sort(function (x, y) { return y.prem - x.prem; })[0] || top;
    var oi = a.oi_change || {};
    var cNet = (oi.c_add || 0) - (oi.c_cut || 0);
    var pNet = (oi.p_add || 0) - (oi.p_cut || 0);
    var f = a.forecast || {};
    var prob = f.p_up;
    if (f.label === "看跌" && isNum(prob)) prob = 1 - prob;
    var rv = a.rvol || 0;
    var brief = shortName(a.name);
    return '<tr data-id="' + a.id + '">' +
      '<td class="radname"><span class="code">' + a.code + '</span><span class="nm" title="' + a.name + '">' + brief + "</span>" +
        mktBadge(a.market, a.kind, a.group) +
        (a.live === false ? ' <span class="badge snap" title="实时通道不可达，沿用上次构建的数据">快照</span>' : "") + "</td>" +
      '<td class="mono"><span class="rline">' + nf(a.price, a.price < 10 ? 3 : 2) +
        ' <b class="' + cls(a.chg) + '">' + pct(a.chg) + "</b></span></td>" +
      '<td class="mono num' + (rv >= 3 ? " hot" : "") + '"><b class="' + (rv >= 3 ? "gold" : "") + '">' + rv.toFixed(1) + '×</b>' +
        '<span class="mb"><i style="width:' + Math.min(100, rv / 6 * 100) + '%"></i></span>' +
        '<span class="cp">' + vol(a.vol) + ' 张 / ' + vol(a.base_vol) + "</span></td>" +
      '<td><span class="score">' + (a.score || 0).toFixed(2) + '</span><div class="bar" style="margin-top:3px"><i style="width:' +
      Math.min(100, (a.score || 0) / maxScore * 100) + '%"></i></div></td>' +
      "<td>" + dirBadge(a.direction) + "</td>" +
      doiBarCell(cNet, maxDoi) +
      doiBarCell(pNet, maxDoi) +
      '<td class="mono"><span class="rline up">' + money(f.call_prem_all || a.call_prem, a.market) + "</span>" +
        '<span class="rline down">' + money(f.put_prem_all || a.put_prem, a.market) + "</span></td>" +
      '<td class="mono">' + money(big.prem, a.market) + "</td>" +
      '<td class="mono ' + (f.label === "看涨" ? "up" : f.label === "看跌" ? "down" : "dim") + '" title="' +
      (f.label === "中性" ? "上涨概率 " + ((f.p_up || 0) * 100).toFixed(0) + "%" : "方向命中概率") + '">' +
      (f.label || "–") + (isNum(prob) && (f.label === "看涨" || f.label === "看跌") ? " " + (prob * 100).toFixed(0) + "%" : "") + "</td>" +
      "</tr>";
  }

  function renderRadar() {
    var rows = filtered();
    var pool = S.anom.filter(inGroup);
    var bull = pool.filter(function (a) { return a.direction === "bullish"; }).length;
    var bear = pool.filter(function (a) { return a.direction === "bearish"; }).length;
    var totHK = pool.filter(function (a) { return a.market === "HK"; }).reduce(function (s, a) { return s + a.tot_prem; }, 0);
    var totUS = pool.filter(function (a) { return a.market === "US"; }).reduce(function (s, a) { return s + a.tot_prem; }, 0);
    var maxc = 0, maxcName = "", maxcMkt = "HK";
    pool.forEach(function (a) {
      (a.contracts || []).forEach(function (c) {
        if (c.prem > maxc) {
          maxc = c.prem; maxcMkt = a.market;
          maxcName = a.code + " " + dstr(c.exp) + " " + (c.cp === "C" ? "Call" : "Put") + " " + c.strike;
        }
      });
    });
    var gAll = S.filter.g === "all";
    var hk = S.uni.filter(function (x) { return x.market === "HK" && x.kind === "stock"; }).length;
    var usCn = S.uni.filter(function (x) { return x.group === "cn" && x.market === "US"; }).length;
    var ndx = S.uni.filter(function (x) { return x.group === "ndx"; }).length;
    var uniTxt = gAll ? "港股 " + hk + " · 中概 " + usCn + " · 纳指100 " + ndx
      : S.filter.g === "cn" ? "港股 " + hk + " · 中概美股 " + usCn
      : S.filter.g === "ndx" ? "纳斯达克100 成分股 " + ndx + " 只" : "";
    var uniN = S.filter.g === "cn" ? hk + usCn : S.filter.g === "ndx" ? ndx : hk + usCn + ndx;
    $("radarCards").innerHTML = [
      card("监控标的", nf(uniN), uniTxt),
      card("今日异动标的", nf(pool.length), gAll ? "中国资产 + 纳指100，各取最强" : GROUP_LABEL[S.filter.g] + " 组"),
      card("看涨 / 看跌", '<span class="up">' + bull + '</span> / <span class="down">' + bear + "</span>", "按看涨看跌名义额净差"),
      card("异动合约名义额", money(totHK + totUS * 7.8, "HK"),
        (totHK && totUS ? "港股 " + money(totHK, "HK") + " · 美股 " + money(totUS, "US")
          : totHK ? "港股合计" : "美股合计 " + money(totUS, "US"))),
      card("最大单笔", money(maxc, maxcMkt), maxcName),
      S.paper ? card("模拟盘净值", (S.paper.today || {}).nav != null
        ? S.paper.today.nav.toFixed(2) : "–",
        "今日 " + pct((S.paper.today || {}).day) + " · 持仓 " + ((S.paper.today || {}).open || 0) + " 笔") : ""
    ].join("");

    if (!rows.length) {
      $("radarTbl").innerHTML = '<div class="empty">当前筛选条件下没有异动标的</div>';
      $("radarDetail").innerHTML = "";
      renderOiFlow();
      return;
    }
    var maxScore = 10, maxDoi = 0;
    rows.forEach(function (a) {
      var oi = a.oi_change || {};
      maxDoi = Math.max(maxDoi, Math.abs((oi.c_add || 0) - (oi.c_cut || 0)),
        Math.abs((oi.p_add || 0) - (oi.p_cut || 0)));
    });
    /* 紧凑两行式表头 + 固定列宽：整张表自适应容器宽度，不出现横向滚动条。
       Call / Put 一日净变动 ΔOI 各占一列，用双向数据条（红加仓/绿减仓）。 */
    var h = radarTableHead();
    rows.forEach(function (a) { h += anomRowHtml(a, maxDoi, maxScore); });
    $("radarTbl").innerHTML = h + "</tbody></table>";
    Array.prototype.forEach.call($("radarTbl").querySelectorAll("tbody tr"), function (tr) {
      tr.onclick = function () { openDetail(tr.dataset.id); };
    });
    var want = S.cur && rows.some(function (r) { return r.id === S.cur; }) ? S.cur : rows[0].id;
    renderOiFlow();
    openDetail(want);
  }

  /* 从当前 universe 构造与 scripts/history.py::oi_top 相同的八栏榜单结构：
     group(cn/us) × add/cut(Call ΔOI 排名) + p_add/p_cut(Put ΔOI 排名)。 */
  function oiTopFromUni() {
    var TOPN = 10;
    var cn = S.uni.filter(function (x) { return x.kind === "stock" && x.group === "cn"; });
    var _EXCL_OPT = { ANT: 1, SPCX: 1 };
    var us = S.uni.filter(function (x) { var sym = String(x.sym || x.ticker || x.code || "").toUpperCase(); return x.kind === "stock" && x.market === "US" && x.group !== "cn" && !_EXCL_OPT[sym]; });
    function pick(rows, key, rev) {
      return rows.filter(function (x) { return isNum(x[key]); })
        .sort(function (a, b) { return rev ? b[key] - a[key] : a[key] - b[key]; })
        .slice(0, TOPN);
    }
    function group(rows) {
      return {
        add: pick(rows, "c_doi", true), cut: pick(rows, "c_doi", false),
        p_add: pick(rows, "p_doi", true), p_cut: pick(rows, "p_doi", false)
      };
    }
    return { cn: group(cn), us: group(us) };
  }

  /* 把八栏榜单结构摊平成 oiGridHtml() 需要的四栏 sections。
     kind = "c" → Call 排名（add/cut）；kind = "p" → Put 排名（p_add/p_cut）。 */
  function oiSections(top, kind) {
    var pre = kind === "p" ? "p_" : "";
    var label = kind === "p" ? "Put" : "Call";
    return [
      { t: "中国资产 · " + label + " OI 净增最多", g: "cn", rows: ((top || {}).cn || {})[pre + "add"] || [] },
      { t: "中国资产 · " + label + " OI 净减最多", g: "cn", rows: ((top || {}).cn || {})[pre + "cut"] || [] },
      { t: "美股 · " + label + " OI 净增最多", g: "us", rows: ((top || {}).us || {})[pre + "add"] || [] },
      { t: "美股 · " + label + " OI 净减最多", g: "us", rows: ((top || {}).us || {})[pre + "cut"] || [] }
    ];
  }

  /* 与前一日 OI 边际变动：始终基于全部监测标的，列出 Call 与 Put 各四栏
     TOP10（中国资产 / 美股 × 净增 / 净减），一一对应；每行列同时给出
     Call / Put ΔOI 数据条。不受上方分组 / 市场筛选标签影响。
     八栏每一行均可点击，在榜单下方展开该标的的期权链详情（价格走势 / 每日 ΔOI / 期权链）。 */
  function renderOiFlow() {
    var box = $("oiFlow");
    if (!box) return;
    var top = oiTopFromUni();
    var h = '<div class="box oiflow"><div class="boxhd"><h3>与前一日 OI 边际变动 · Call 净增 / 净减 TOP10</h3>' +
      '<span class="hint">基于全部监测标的排序，不受上方筛选标签影响。相对前一交易日的未平仓净变动；正数为加仓（红向右）、负数为减仓（绿向左）。数据条按中国资产 / 美股各自量级归一，两组可独立比较。点击任一标的展开期权链详情。</span></div>' +
      oiGridHtml(oiSections(top, "c")) + "</div>" +
      '<div class="box oiflow"><div class="boxhd"><h3>与前一日 OI 边际变动 · Put 净增 / 净减 TOP10</h3>' +
      '<span class="hint">按 Put 未平仓净变动排序，四栏与上方 Call 榜单一一对应；每行列仍同时给出 Call / Put ΔOI，便于对照。正数为加仓（红向右）、负数为减仓（绿向左）。点击任一标的展开同一套期权链详情。</span></div>' +
      oiGridHtml(oiSections(top, "p")) + "</div>" +
      '<div class="oi-detail" hidden></div>';
    box.innerHTML = h;
    var det = box.querySelector(".oi-detail");
    Array.prototype.forEach.call(box.querySelectorAll("tr[data-uni]"), function (tr) {
      if (tr.dataset.uni === S.oiOpen) tr.classList.add("on");
      tr.onclick = function () {
        if (S.oiOpen === tr.dataset.uni && !det.hidden) { closeOiDetail(); return; }
        openOiDetail(tr.dataset.uni);
      };
    });
    if (S.oiOpen) openOiDetail(S.oiOpen, true);
  }

  /* 四栏 OI 榜单表格：雷达页与历史数据页共用。sections = [{t, g, rows}]。
     数据条按市场分组各自归一：美股 OI 量级远大于港股，若共用一个 maxAbs
     会让中国资产的数据条几乎不可见，因此 cn / us 各自取本组最大绝对值。 */
  function oiGridHtml(sections) {
    var groupMax = { cn: 0, us: 0 };
    sections.forEach(function (sec) {
      sec.rows.forEach(function (x) {
        groupMax[sec.g] = Math.max(groupMax[sec.g], Math.abs(x.c_doi || 0), Math.abs(x.p_doi || 0));
      });
    });
    var h = '<div class="oi-grid">';
    sections.forEach(function (sec) {
      h += '<div class="oi-col"><div class="oi-hd">' + sec.t + "</div>";
      if (!sec.rows.length) {
        h += '<div class="oi-empty">暂无数据</div></div>';
        return;
      }
      h += '<table class="ctbl oi-tbl"><colgroup><col style="width:42%"><col style="width:29%"><col style="width:29%"></colgroup>' +
        '<thead><tr><th>代码 / 名称</th><th>Call ΔOI</th><th>Put ΔOI</th></tr></thead><tbody>';
      var maxAbs = groupMax[sec.g];
      sec.rows.forEach(function (x) {
        h += '<tr data-uni="' + x.id + '" title="点击展开详情"><td class="name"><span class="code">' + x.code +
          '</span><span class="nm" title="' + x.name + '">' + shortName(x.name) + "</span></td>" +
          doiBarCell(x.c_doi, maxAbs) + doiBarCell(x.p_doi, maxAbs) + "</tr>";
      });
      h += "</tbody></table></div>";
    });
    return h + "</div>";
  }

  function closeOiDetail() {
    S.oiOpen = null;
    var box = $("oiFlow");
    if (!box) return;
    var det = box.querySelector(".oi-detail");
    if (det) { det.hidden = true; det.innerHTML = ""; }
    Array.prototype.forEach.call(box.querySelectorAll("tr[data-uni].on"), function (tr) {
      tr.classList.remove("on");
    });
  }

  /* 用 universe 记录合成一个与异动详情同构的对象：OI 榜单覆盖全部监测标的，
     多数当日并未触发异动，因此不伪造评分与预测，只呈现持仓 / 结构与期权链。 */
  function detailFromUni(x, asof) {
    var m = S.meta || {};
    var cd = Math.abs(x.c_doi || 0);
    return {
      id: x.id, market: x.market, code: x.code, name: x.name, kind: x.kind, group: x.group,
      price: x.price, chg: x.chg,
      asof: asof || (x.market === "HK" ? (m.hk_trade_date || "") : (m.us_trade_date || "")),
      vol: x.vol, oi: x.oi, iv_atm: x.iv_atm, c_doi: x.c_doi, p_doi: x.p_doi,
      contracts: [],
      factors: {
        iv_skew_25d: x.iv_skew_25d, term_slope: x.term_slope, pcr_vol: x.pcr_vol,
        pcr_oi: x.pcr_oi, pcr_oi_delta: x.pcr_oi_delta,
        pcr_doi: cd ? Math.abs(x.p_doi || 0) / cd : null, gex: x.gex
      }
    };
  }

  function openOiDetail(id, keep) {
    var box = $("oiFlow");
    if (!box) return;
    var det = box.querySelector(".oi-detail");
    if (!det) return;
    var x = S.uni.filter(function (u) { return u.id === id; })[0];
    if (!x) { closeOiDetail(); return; }
    S.oiOpen = id;
    var a = detailFromUni(x), f = a.factors || {};
    Array.prototype.forEach.call(box.querySelectorAll("tr[data-uni]"), function (tr) {
      tr.classList.toggle("on", tr.dataset.uni === id);
    });
    det.hidden = false;
    det.innerHTML = '<div class="detail oi-detail-card">' +
      '<div class="dhead">' +
      '<h2>' + a.code + " " + a.name + "</h2>" + mktBadge(a.market, a.kind, a.group) +
      '<span class="px mono">' + nf(a.price, a.price < 10 ? 3 : 2) + "</span>" +
      '<span class="mono ' + cls(a.chg) + '">' + pct(a.chg) + "</span>" +
      '<span class="pill">期权数据 ' + (a.asof || "–") + "</span>" +
      '<span class="pill">Call ΔOI ' + dOI(a.c_doi) + "</span>" +
      '<span class="pill">Put ΔOI ' + dOI(a.p_doi) + "</span>" +
      '<span style="margin-left:auto"><button class="act ghost" data-oic>收起</button></span>' +
      "</div>" +
      '<div class="grid2">' +
        '<div class="box"><h3>持仓与期权结构</h3>' +
          kv("Call / Put 一日 ΔOI", dOI(a.c_doi) + " / " + dOI(a.p_doi) + " 张", cls((a.c_doi || 0) + (a.p_doi || 0))) +
          kv("今日成交量 / 存续持仓", vol(a.vol) + " 张 / " + vol(a.oi) + " 张", "dim") +
          kv("ATM 隐含波动", isNum(a.iv_atm) ? (a.iv_atm * 100).toFixed(1) + "%" : "–", "dim") +
          kv("25Δ 偏斜 / 期限斜率",
            (f.iv_skew_25d == null ? "–" : pct(f.iv_skew_25d * 100, 1)) +
            " / " + (f.term_slope == null ? "–" : (f.term_slope * 100).toFixed(2) + " pt/30d"), "dim") +
          kv("Put/Call 比（成交 / ΔOI）",
            (f.pcr_vol == null ? "–" : f.pcr_vol.toFixed(2)) +
            " / " + (f.pcr_doi == null ? "–" : f.pcr_doi.toFixed(2)), "dim") +
          kv("做市商 Gamma 敞口（推算）",
            f.gex == null ? "–" : money(f.gex, a.market), f.gex == null ? "dim" : cls(-f.gex)) +
          kv("当日是否触发异动",
            S.anom.some(function (y) { return y.id === id; }) ? "是（见异动雷达）" : "否，仅展示期权链", "dim") +
        "</div>" +
        '<div class="box"><h3>价格走势</h3><div class="js-oipx" style="height:270px"></div>' +
          '<div class="hint">近 3 个月收盘价（该标的当日未给出异动预测，故不绘制预测区间）。</div></div>' +
      "</div>" +
      oiHistoryHtml(a) +
      '<div class="sect"><div class="sh"><h3>期权链</h3>' +
        '<span>与“期权链查询”页一致：① 当日变动 ΔOI · ② 当日成交量 · ③ 存续未平仓 · ④ 名义额 Top 10 · ⑤ 完整期权链</span></div>' +
        '<div class="js-chain"></div></div>' +
      "</div>";
    var cb = det.querySelector("[data-oic]");
    if (cb) cb.onclick = function () { closeOiDetail(); };
    loadPriceChart(a, null, det.querySelector(".js-oipx"));
    loadDetailChain(a, det);
    if (!keep) {
      var top = det.getBoundingClientRect().top + window.pageYOffset - 90;
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }
  }

  function card(k, v, n) {
    return '<div class="card"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="n">' + (n || "") + "</div></div>";
  }

  /* Date-keyed OI archive: per-day Call/Put ΔOI for this symbol.  The archive
     keeps one full OI level map per session, so each day's change is diffed
     against the previous recorded day — reproducible and auditable. */
  function oiHistoryHtml(a) {
    var key = a.market + "_" + a.code;
    var d = S.oiDaily && S.oiDaily.by_symbol && S.oiDaily.by_symbol[key];
    if (!d) return "";
    var dates = Object.keys(d).sort();
    if (!dates.length) return "";
    var maxAbs = 1;
    dates.forEach(function (dt) {
      var x = d[dt];
      maxAbs = Math.max(maxAbs, Math.abs(x.c_net || 0), Math.abs(x.p_net || 0));
    });
    function bar(v) {
      var w = Math.round(Math.abs(v) / maxAbs * 100) / 2;   // half-cell width per side
      var c = v > 0 ? "up" : v < 0 ? "down" : "dim";
      return '<span class="mono ' + c + '">' + dOI(v) + "</span>";
    }
    var rows = dates.map(function (dt) {
      var x = d[dt];
      if (x.baseline) {
        return "<tr><td class=\"mono\">" + dt + '</td><td colspan="2" class="dim">档案起始日（无前一日 OI，作为基线）</td></tr>';
      }
      return "<tr><td class=\"mono\">" + dt + "</td><td>" + bar(x.c_net || 0) + "</td><td>" + bar(x.p_net || 0) + "</td></tr>";
    }).join("");
    return '<div class="sect"><div class="sh"><h3>每日 ΔOI 变化（持仓档案回放）</h3>' +
      '<span>Call / Put 当日未平仓净变动 · 相对档案中上一交易日 · 数据源 Nasdaq OI 水平逐日快照</span></div>' +
      '<table class="ctbl oi-tbl"><colgroup><col style="width:34%"><col style="width:33%"><col style="width:33%"></colgroup>' +
      "<thead><tr><th>交易日</th><th>Call ΔOI</th><th>Put ΔOI</th></tr></thead><tbody>" + rows +
      "</tbody></table></div>";
  }

  /* 未来两周走势判断：结论 + 预期区间条 + 口径说明。雷达详情与历史详情共用。 */
  function fcBlock(a) {
    var f = a.forecast || {};
    var px = a.price;
    var lo = f.exp_low, hi = f.exp_high;
    if (!isNum(lo)) lo = px * 0.95;
    if (!isNum(hi)) hi = px * 1.05;
    var d0 = Math.min(lo, px), d1 = Math.max(hi, px);
    var dpad = (d1 - d0) * 0.12 || Math.max(px * 0.01, 0.01);
    var lo0 = d0 - dpad, hi0 = d1 + dpad;
    function ppos(v) { return (v - lo0) / (hi0 - lo0) * 100; }
    var posL = ppos(lo), posR = ppos(hi), posP = ppos(px);
    var labL = Math.max(4, Math.min(96, posL)), labR = Math.max(4, Math.min(96, posR));
    var tier = f.tier || ((a.score >= 6.0 || a.oi_driven) ? "核心信号" : "观察信号");
    var tierBadge = '<span class="badge ' + (tier === "核心信号" ? "gold-b" : "mix") + '" style="margin-left:6px">' + tier + (a.oi_driven ? " · OI驱动" : "") + "</span>";
    var refParts = [];
    if (f.bucket_r10_open != null) refParts.push("次日开盘10日均值 " + pct(f.bucket_r10_open));
    if (f.bucket_alpha10 != null) refParts.push("扣恒指超额 " + pct(f.bucket_alpha10));
    if (a.factors && a.factors.implied_move_pct != null) refParts.push("期权隐含波幅 ±" + a.factors.implied_move_pct.toFixed(1) + "%");
    return '<div class="verdict"><span class="big ' + (f.label === "看涨" ? "up" : f.label === "看跌" ? "down" : "dim") + '">' +
      (f.label || "–") + '</span>' + tierBadge + '<span class="dim" style="margin-left:4px">' +
      (f.label === "看跌" ? "下跌概率" : "上涨概率") + ' <b class="mono">' +
      (((f.label === "看跌" ? 1 - (f.p_up || 0) : (f.p_up || 0)) * 100).toFixed(0)) + "%</b>" +
      '　预期中枢 <b class="mono">' + nf(f.exp_mid, 2) + "</b>" +
      (f.exp_ret != null ? "（" + pct(f.exp_ret) + "）" : "") + "</span></div>" +
      (refParts.length ? '<div class="hint mono" style="margin:-4px 0 8px">' + refParts.join(" · ") + "</div>" : "") +
      '<div class="range"><div class="fill" style="left:' + posL + "%;width:" + Math.max(1.5, posR - posL) + '%"></div>' +
      '<div class="mid" style="left:' + posP + '%"></div>' +
      '<div class="lbl" style="left:' + labL + '%">' + nf(lo, 2) + "</div>" +
      '<div class="lbl" style="left:' + labR + '%">' + nf(hi, 2) + "</div></div>" +
      '<div class="hint" style="margin-bottom:8px">方向与两周判断由 v8 全量逐日回测校准（35/20/10/35 权重 + 全局方向价差 + 1.5× 空头倾斜）给出，与雷达方向始终一致；评分 ≥6.0 或 OI 驱动为核心信号（纳入模拟盘）。区间为未来 10 个交易日的 1 倍 ATR 波动带（按 IV 溢价修正），黑线为现价 ' +
      nf(px, 2) + "。</div>";
  }

  /* 异动详情里的关键指标行（资金流 / 持仓 / 波动 / 结构因子），
     雷达详情与历史详情共用。 */
  function detailKv(a) {
    var f = a.forecast || {};
    return kv("当日资金流向（成交量 + ΔOI）", (f.flow_label || "–") + "　净偏向 " + ((f.flow > 0 ? "+" : "") + (f.flow * 100).toFixed(0)) + "%" +
          '<span class="dim" style="font-weight:400;font-size:11px"> · 原始资金方向，反向指标（与预测方向相反）</span>', f.flow > 0 ? "up" : f.flow < 0 ? "down" : "dim") +
        (a.oi_change
          ? kv("未平仓净变动", "Call " + dOI(a.oi_change.c_add - a.oi_change.c_cut) +
              "　Put " + dOI(a.oi_change.p_add - a.oi_change.p_cut) +
              " 张（加仓 " + vol(a.oi_change.fresh) + " / 减仓 " + vol(a.oi_change.cut) + "）",
              (a.oi_change.net > 0 ? "up" : a.oi_change.net < 0 ? "down" : "dim"))
          : "") +
        kv("相对放量", (a.rvol || 0).toFixed(1) + "×　" + vol(a.vol) + " 张 / 20 日基准 " + vol(a.base_vol), (a.rvol || 0) >= 3 ? "up" : "dim") +
        kv("已剔除近到期合约", (a.n_expiry || 0) + " 个（≤2 日到期且有成交，多为强制平仓）", "dim") +
        (f.basis === "backtest"
          ? kv("历史同类方向超额（10 日）", "n=" + f.bucket_n + "　平均超额 " + pct(f.bucket_excess) +
               (f.bucket_win != null ? "　该方向胜率 " + (f.bucket_win * 100).toFixed(0) + "%" : ""), cls(f.bucket_excess))
          : kv("历史校准", "美股暂无期权历史样本，方向仅来自资金流（未校准）", "dim")) +
        kv("全链看涨 / 看跌名义额", money(f.call_prem_all, a.market) + " / " + money(f.put_prem_all, a.market), "dim") +
        kv("新增持仓偏斜", (f.doi_skew > 0 ? "+" : "") + (f.doi_skew * 100).toFixed(0) + "%", cls(f.doi_skew)) +
        kv("5 日 / 20 日动量",
           '<span class="' + cls(f.mom5) + '">' + pct(f.mom5 * 100) + '</span> / <span class="' + cls(f.mom20) + '">' + pct(f.mom20 * 100) + "</span>", "") +
        kv("ATM 隐含波动 / 20 日已实现", (f.iv_atm * 100).toFixed(1) + "% / " + (f.rv20 * 100).toFixed(1) + "%",
           f.iv_prem > 0.15 ? "up" : "dim") +
        (a.factors && a.factors.implied_move_pct != null
          ? kv("隐含波动幅度（ATM 跨式）", "±" + a.factors.implied_move_pct.toFixed(2) + "%　到期 " + dstr(a.factors.implied_move_exp) + "（" + a.factors.implied_move_dte + "d）", "gold")
          : "") +
        (a.avg_dte != null
          ? kv("主力异动加权期限 / VWAP 行权价", a.avg_dte.toFixed(0) + " 天 · 行权价 " + nf(a.vwap_strike, 2), "dim")
          : "") +
        kv("Max Pain / 零 Gamma 位（Gamma Flip）",
          nf(f.max_pain, 1) + " / " + (f.gamma_flip != null ? nf(f.gamma_flip, 2) : (a.factors && a.factors.gamma_flip != null ? nf(a.factors.gamma_flip, 2) : "–")), "gold") +
        kv("Call 墙 / Put 墙（≥5d 最近到期）",
          (f.call_wall != null ? "C " + nf(f.call_wall, 1) + " (" + vol(f.call_wall_oi) + ")" : "–") + " · " +
          (f.put_wall != null ? "P " + nf(f.put_wall, 1) + " (" + vol(f.put_wall_oi) + ")" : "–") +
          (f.wall_exp ? " · " + dstr(f.wall_exp) : ""), "gold") +
        (a.skew_persist3 != null
          ? kv("方向持续性（近3日同向）", (a.skew_persist3 * 100).toFixed(0) + "%" +
              (a.skew_persist3 >= 0.67 ? " · 已确认" : " · 偏弱"),
              a.skew_persist3 >= 0.67 ? "up" : "dim")
          : "") +
        (a.factors
          ? (a.factors.iv_rank != null
              ? kv("IV Rank / IV 分位", a.factors.iv_rank.toFixed(0) + "% / " + a.factors.iv_pct.toFixed(0) + "%（样本 " + a.factors.iv_obs + " 日）", a.factors.iv_rank >= 70 ? "up" : a.factors.iv_rank <= 30 ? "down" : "dim")
              : "") +
            kv("25Δ 偏斜 / 蝶式曲率 / 期限斜率",
              (a.factors.iv_skew_25d == null ? "–" : pct(a.factors.iv_skew_25d * 100, 1)) + " / " +
              (a.factors.bf_25d == null ? "–" : pct(a.factors.bf_25d * 100, 1)) + " / " +
              (a.factors.term_slope == null ? "–" : (a.factors.term_slope * 100).toFixed(2) + " pt/30d"), "dim") +
            kv("Put/Call 比（成交 / 持仓 / ΔOI）",
              (a.factors.pcr_vol == null ? "–" : a.factors.pcr_vol.toFixed(2)) + " / " +
              (a.factors.pcr_oi == null ? "–" : a.factors.pcr_oi.toFixed(2)) + " / " +
              (a.factors.pcr_doi == null ? "–" : a.factors.pcr_doi.toFixed(2)), "dim") +
            kv("做市商 1% Dollar GEX（USD 推算）",
              a.factors.gex == null ? "–" : (a.factors.gex >= 0 ? "+" : "") + money(a.factors.gex, "US") +
              (a.factors.gex >= 0 ? "（正 Gamma · 抑波）" : "（负 Gamma · 放大波动）"),
              a.factors.gex == null ? "dim" : cls(a.factors.gex))
          : "");
  }

  function openDetail(id) {
    S.cur = id;
    var a = S.anom.filter(function (x) { return x.id === id; })[0];
    if (!a) return;
    var f = a.forecast || {};
    var out = $("radarDetail");

    out.innerHTML = '<div class="detail">' +
      '<div class="dhead">' +
      '<h2>' + a.code + " " + a.name + "</h2>" + mktBadge(a.market, a.kind, a.group) +
      '<span class="px mono">' + nf(a.price, a.price < 10 ? 3 : 2) + '</span>' +
      '<span class="mono ' + cls(a.chg) + '">' + pct(a.chg) + "</span>" +
      '<span class="pill">期权数据 ' + a.asof + "</span>" +
      '<span class="pill">相对放量 ' + (a.rvol || 0).toFixed(1) + "×</span>" +
      '<span class="pill">评分 ' + a.score.toFixed(2) + "</span>" +
      (a.oi_change
        ? '<span class="pill">ΔOI 加仓 ' + vol(a.oi_change.c_add || 0) + " / 减仓 " + vol(a.oi_change.cut || 0) +
          (a.oi_driven ? " · 持仓驱动" : "") + "</span>"
        : "") +
      '<span class="pill">异动合约 ' + a.n_strong + " / 命中 " + a.n_hits + "</span>" +
      '<span style="margin-left:auto"><button class="act ghost" id="toChain">完整期权链 ↗</button></span>' +
      "</div>" +
      '<div class="grid2">' +
        '<div class="box"><h3>未来两周走势判断</h3>' +
          fcBlock(a) +
          detailKv(a) +
        "</div>" +
        '<div class="box"><h3>价格与预测区间</h3><div id="pxChart" style="height:270px"></div>' +
          '<div class="hint">实线为近 3 个月收盘价，金色阴影为未来 10 个交易日的预期波动区间，虚线为预期中枢。</div></div>' +
      "</div>" +
      oiHistoryHtml(a) +
      '<h3 style="margin:18px 0 8px;font-size:12.5px;color:var(--dim);letter-spacing:.04em;text-transform:uppercase">触发异动的期权合约</h3>' +
      contractTable(a) +
      '<div class="sect"><div class="sh"><h3>期权链</h3>' +
        '<span>与“期权链查询”页一致：① 当日变动 ΔOI · ② 当日成交量 · ③ 存续未平仓 · ④ 名义额 Top 10 · ⑤ 完整期权链</span></div>' +
        '<div class="js-chain"></div></div>' +
      "</div>";

    $("toChain").onclick = function () { switchTab("chain"); openChain(a.id); };
    loadPriceChart(a, f);
    loadDetailChain(a);
  }

  function kv(k, v, c) {
    return '<div class="kv"><span>' + k + '</span><span class="mono ' + (c || "") + '">' + v + "</span></div>";
  }

  function kvp(k, v) {
    return '<div class="kvp"><div class="k">' + k + '</div><div class="v">' + v + "</div></div>";
  }

  function contractTable(a) {
    var h = ['<div class="tbl"><table class="ctbl"><thead><tr>',
      "<th>到期日</th><th>行权价</th><th>类型</th><th>成交价</th><th>成交量</th><th>未平仓</th>",
      "<th>ΔOI</th><th>IV</th><th>Vol/OI</th><th>价内外</th><th>预估名义额</th><th>评分</th>",
      "</tr></thead><tbody>"].join("");
    (a.contracts || []).forEach(function (c) {
      var itm = c.cp === "C" ? (a.price > c.strike) : (a.price < c.strike);
      var dist = a.price ? Math.abs(c.strike / a.price - 1) * 100 : 0;
      h += "<tr>" +
        '<td class="mono">' + c.exp + "</td>" +
        '<td class="mono gold">' + nf(c.strike, 1) + "</td>" +
        "<td>" + (c.cp === "C" ? '<span class="badge bull">Call</span>' : '<span class="badge bear">Put</span>') + "</td>" +
        '<td class="mono">' + nf(c.last, 2) + "</td>" +
        '<td class="mono">' + vol(c.vol) + "</td>" +
        '<td class="mono dim">' + vol(c.oi) + "</td>" +
        '<td class="mono ' + cls(c.doi) + '">' + dOI(c.doi) + "</td>" +
        '<td class="mono dim">' + (c.iv ? (c.iv * 100).toFixed(0) + "%" : "–") + "</td>" +
        '<td class="mono">' + (isNum(c.vol_oi) ? c.vol_oi.toFixed(1) : "–") + "</td>" +
        '<td class="mono dim">' + (itm ? "价内 " : "价外 ") + dist.toFixed(1) + "%</td>" +
        '<td class="mono gold">' + money(c.prem, a.market) + "</td>" +
        '<td class="mono">' + (isNum(c.score) ? c.score.toFixed(1) : "–") + "</td>" +
        "</tr>";
    });
    return h + "</tbody></table></div>";
  }

  /* 价格走势图。f 为空对象时绘制「预测区间」；传 null 表示只画收盘价
     （用于 OI 榜单里没有预测数据的标的）。dom 可指定渲染容器。 */
  function loadPriceChart(a, f, dom) {
    dom = dom || $("pxChart");
    if (!dom) return;
    var hasFc = f !== null && f !== undefined;
    f = f || {};
    getChain(a.id).then(function (ch) {
      if (!dom.isConnected) return;
      var hist = (ch.hist || []).slice(-66);
      if (!hist.length) {
        dom.innerHTML = '<div class="empty" style="padding:60px 0">暂无历史行情数据</div>';
        return;
      }
      var dates = hist.map(function (x) { return x.d; });
      var closes = hist.map(function (x) { return x.c; });
      var anchor = closes[closes.length - 1];
      var fwd = [], d = new Date(dates[dates.length - 1] + "T00:00:00");
      while (hasFc && fwd.length < 10) {
        d.setDate(d.getDate() + 1);
        if (d.getDay() !== 0 && d.getDay() !== 6) fwd.push(fmtDate(d));
      }
      var x = dates.concat(fwd);
      var lo = isNum(f.exp_low) ? f.exp_low : anchor * 0.95;
      var hi = isNum(f.exp_high) ? f.exp_high : anchor * 1.05;
      var mid = isNum(f.exp_mid) ? f.exp_mid : anchor;
      if (lo > hi) { var tmp = lo; lo = hi; hi = tmp; }

      var n = fwd.length;
      var lowData = new Array(dates.length - 1).fill(null);
      var bandData = new Array(dates.length - 1).fill(null);
      var midData = new Array(dates.length - 1).fill(null);
      lowData.push(anchor); bandData.push(0); midData.push(anchor);
      for (var i = 0; i < n; i++) {
        var t = (i + 1) / n;
        lowData.push(anchor + (lo - anchor) * t);
        bandData.push((hi - lo) * t);
        midData.push(anchor + (mid - anchor) * t);
      }
      var closeData = closes.concat(fwd.map(function () { return null; }));

      var rng = hasFc ? closes.concat([lo, hi, mid]) : closes;
      var vmin = Math.min.apply(null, rng);
      var vmax = Math.max.apply(null, rng);
      var vpad = (vmax - vmin) * 0.08 || Math.max(anchor * 0.01, 0.01);
      var dec = (vmax - vmin) < 5 ? 2 : (vmax - vmin) < 40 ? 1 : 0;

      var th = chartTheme();
      var mlData = hasFc ? [{ xAxis: dates[dates.length - 1], lineStyle: { color: th.axisLine, type: "dashed", width: 1 }, label: { show: false } }] : [];
      var fac0 = (ch && ch.factors) || a.factors || {};
      var levels = [
        { v: f.call_wall != null ? f.call_wall : fac0.call_wall, lbl: "Call墙", col: th.up },
        { v: f.put_wall != null ? f.put_wall : fac0.put_wall, lbl: "Put墙", col: th.down },
        { v: f.gamma_flip != null ? f.gamma_flip : fac0.gamma_flip, lbl: "Flip", col: th.gold },
        { v: f.max_pain, lbl: "MaxPain", col: th.axisText }
      ];
      levels.forEach(function (lv) {
        if (isNum(lv.v) && lv.v >= vmin - vpad && lv.v <= vmax + vpad) {
          mlData.push({
            yAxis: lv.v,
            lineStyle: { color: lv.col, type: "dotted", width: 1.1, opacity: 0.78 },
            label: { show: true, position: "insideEndTop", formatter: lv.lbl + " " + Number(lv.v).toFixed(dec), color: lv.col, fontSize: 9 }
          });
        }
      });
      mountChart(dom, {
        backgroundColor: "transparent",
        animation: false,
        grid: { left: 48, right: 24, top: 20, bottom: 26 },
        tooltip: {
          trigger: "axis",
          backgroundColor: th.tipBg, borderColor: th.tipBorder, borderWidth: 1,
          textStyle: { color: th.tipText, fontSize: 11 },
          extraCssText: "box-shadow:0 8px 24px rgba(16,20,24,.18);",
          formatter: function (ps) {
            var s = '<b>' + ps[0].axisValue + "</b>";
            ps.forEach(function (p) {
              if (p.value == null) return;
              s += "<br/>" + p.marker + p.seriesName + " <b>" + Number(p.value).toFixed(2) + "</b>";
            });
            return s;
          }
        },
        xAxis: {
          type: "category", data: x, boundaryGap: false,
          axisLabel: {
            color: th.axisText, fontSize: 9,
            interval: Math.max(4, Math.ceil(x.length / 8)),
            showMaxLabel: true, showMinLabel: true,
            formatter: function (v) { return v.slice(5); }
          },
          axisLine: { lineStyle: { color: th.axisLine } }, axisTick: { show: false }
        },
        yAxis: {
          type: "value", scale: true,
          min: +(vmin - vpad).toFixed(2), max: +(vmax + vpad).toFixed(2),
          axisLabel: { color: th.axisText, fontSize: 9, formatter: function (v) { return Number(v).toFixed(dec); } },
          splitLine: { lineStyle: { color: th.splitLine } }
        },
        series: (function () {
          var s = [];
          if (hasFc) {
            s.push({
              name: "区间下沿", type: "line", data: lowData, stack: "band",
              symbol: "none", lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 },
              silent: true, tooltip: { show: false }, z: 1
            }, {
              name: "预测区间", type: "line", data: bandData, stack: "band",
              symbol: "none", lineStyle: { opacity: 0 },
              areaStyle: { color: th.goldFill },
              silent: true, tooltip: { show: false }, z: 1
            });
          }
          s.push({
            name: "收盘价", type: "line", data: closeData, symbol: "none", z: 3,
            lineStyle: { color: th.priceLine, width: 1.8 },
            markArea: hasFc ? {
              silent: true, itemStyle: { color: th.priceArea },
              data: [[{ xAxis: dates[dates.length - 1] }, { xAxis: x[x.length - 1] }]]
            } : undefined,
            markLine: mlData.length ? { silent: true, symbol: "none", data: mlData } : undefined
          });
          if (hasFc) {
            s.push({
              name: "预期中枢", type: "line", data: midData, symbol: "none", z: 2,
              lineStyle: { color: th.gold, width: 1.4, type: "dashed" }
            });
          }
          return s;
        })()
      });
    }).catch(function () {
      if (dom.isConnected) dom.innerHTML = '<div class="empty" style="padding:60px 0">行情数据缺失</div>';
    });
  }

  function loadDetailChain(a, root) {
    root = root || $("radarDetail");
    var box = root.querySelector(".js-chain");
    if (!box) return;
    box.innerHTML = '<div class="hint" style="padding:14px 0">期权链加载中…</div>';
    getChain(a.id).then(function (ch) {
      if (!box.isConnected) return;
      var groups = chainIndex(ch);
      var hitSet = {};
      (a.contracts || []).forEach(function (c) { hitSet[c.exp + "|" + c.strike + "|" + c.cp] = true; });
      box.innerHTML = chainSections(ch, groups);
      bindChainSections(box, ch, groups, hitSet);
    }).catch(function () {
      if (box.isConnected) box.innerHTML = '<div class="empty">该标的的期权链数据缺失</div>';
    });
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
        return '<div data-id="' + x.id + '"' + (i === 0 ? ' class="sel"' : "") + ">" + mktBadge(x.market, x.kind, x.group) +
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
        if (id) openChain(id); else notFound();
      }
    });
    $("go").onclick = function () {
      sug.hidden = true;
      var id = resolveCode(q.value);
      if (id) openChain(id); else notFound();
    };
    document.addEventListener("click", function (e) {
      if (!sug.hidden && !sug.contains(e.target) && e.target !== q) sug.hidden = true;
    });
  }

  var ALIAS = {
    "HSI": "HKX_HSI", "恒指": "HKX_HSI", "恒生指数": "HKX_HSI",
    "MHI": "HKX_MHI", "小型恒指": "HKX_MHI", "小恒指": "HKX_MHI",
    "HSCEI": "HKX_HSCEI", "国企指数": "HKX_HSCEI", "H股指数": "HKX_HSCEI",
    "HSTECH": "HKX_HSTECH", "恒生科技": "HKX_HSTECH", "恒科": "HKX_HSTECH",
    "NDX": "USX_NDX", "纳斯达克100": "USX_NDX", "纳指100": "USX_NDX", "纳指": "USX_NDX"
  };

  function notFound() {
    var n = S.uni.length;
    $("chainOut").innerHTML = '<div class="empty">没有找到该代码。当前已收录 <b>' + n +
      '</b> 个标的与指数：港股全部期权类别、恒指 / 国企指数 / 恒生科技 / 小型恒指，美股中概 ADR、纳斯达克100 全部成分股、美股大市值个股与 NDX 指数期权。<br>' +
      '可输入 00700 / 9988.HK / BABA / NVDA / HSI / NDX 这样的代码或名称。</div>';
  }

  function resolveCode(v) {
    var raw = (v || "").trim();
    var s = raw.toUpperCase();
    if (!s) return null;
    if (ALIAS[raw] && S.chains[ALIAS[raw]] !== null &&
        S.uni.some(function (x) { return x.id === ALIAS[raw]; })) return ALIAS[raw];
    if (ALIAS[s] && S.uni.some(function (x) { return x.id === ALIAS[s]; })) return ALIAS[s];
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
    return getJSON(dataURL("data/chains/" + id + ".json")).then(function (ch) { S.chains[id] = ch; return ch; });
  }

  /* 先试实时抓取，失败/超时再回落到已发布的快照。
   * 公共代理不可达时 chainFor 会逐条代理轮训，可能拖很久；给一个 12 秒上限，
   * 保证查询页始终能快速显示已发布快照，而不是一直停在“正在抓取”。 */
  function getChainLive(id, item) {
    if (S.chains[id]) return Promise.resolve(S.chains[id]);
    var p = (window.LIVE && item)
      ? LIVE.chainFor(item).catch(function () { return null; })
      : Promise.resolve(null);
    var bounded = new Promise(function (resolve) {
      var done = false;
      var finish = function (v) { if (!done) { done = true; resolve(v || null); } };
      p.then(finish, function () { finish(null); });
      setTimeout(function () { finish(null); }, 12000);
    });
    return bounded.then(function (live) {
      if (live) { live.live = true; S.chains[id] = live; return live; }
      return getChain(id);
    });
  }

  function chainIndex(ch) {
    var exps = ch.expiries, out = [], map = {};
    ch.rows.forEach(function (r) {
      var e = exps[r[0]];
      if (!e) return;
      var g = map[e];
      if (!g) {
        g = map[e] = { exp: e, c: { vol: 0, oi: 0, prem: 0, doi: 0 }, p: { vol: 0, oi: 0, prem: 0, doi: 0 }, strikes: {} };
        out.push(g);
      }
      var side = r[2] === 0 ? g.c : g.p;
      side.vol += r[4];
      side.oi += r[5];
      side.doi += r[6] || 0;
      side.prem += r[4] * r[3] * ch.mult;
      var k = r[1];
      if (!g.strikes[k]) g.strikes[k] = {};
      g.strikes[k][r[2] === 0 ? "c" : "p"] = r;
    });
    out.sort(function (x, y) { return x.exp < y.exp ? -1 : x.exp > y.exp ? 1 : 0; });
    return out;
  }

  function barCell(text, ratio, side) {
    var w = Math.max(0, Math.min(100, (ratio || 0) * 100));
    return '<td class="mono cellbar ' + side + '">' +
      (w > 0 ? '<i style="width:' + w.toFixed(1) + '%"></i>' : "") +
      "<b>" + text + "</b></td>";
  }

  /* 双向数据条：中线在中间，正数向右（红/加仓），负数向左（绿/减仓）。 */
  function doiBarCell(v, maxAbs) {
    var mag = Math.abs(v || 0);
    var w = maxAbs ? Math.min(50, mag / maxAbs * 50) : 0;   // 半格宽，各占一侧
    var fill = "";
    if (mag > 0 && w > 0) {
      fill = '<i class="' + (v > 0 ? "pos" : "neg") + '" style="width:' + w.toFixed(1) + '%"></i>';
    }
    return '<td class="mono doiCell ' + cls(v) + '">' +
      '<span class="axis"></span>' + fill + '<b>' + dOI(v) + "</b></td>";
  }

  /* 期权当日变动 · 按到期日
   * Call / Put 净变动 ΔOI 排在最前两列，并用双向数据条显示加减仓长短。
   * 港交所每日报告直接给出 CHANGE IN OI（当日未平仓 − 前一交易日未平仓）；
   * 美股 Nasdaq 只给 OI 水平，ΔOI 由上一份 OI 快照（data/oihist.json）逐合约相减得到。 */
  function expDoiTable(ch, groups) {
    var hasDoi = groups.some(function (g) { return g.c.doi || g.p.doi; });
    var tc = 0, tp = 0, tdc = 0, tdp = 0, maxAbs = 0;
    groups.forEach(function (g) {
      tc += g.c.oi; tp += g.p.oi; tdc += g.c.doi; tdp += g.p.doi;
      maxAbs = Math.max(maxAbs, Math.abs(g.c.doi), Math.abs(g.p.doi));
    });
    var h = '<table class="ctbl doi-tbl"><thead><tr><th>到期日</th>' +
      '<th>Call 净变动 ΔOI</th><th>Put 净变动 ΔOI</th>' +
      '<th>Call 最新未平仓</th><th>Call 前一日</th>' +
      '<th>Put 最新未平仓</th><th>Put 前一日</th>' +
      "<th>净变动合计</th></tr></thead><tbody>";
    if (!hasDoi) {
      h += '<tr><td colspan="8" class="dim" style="text-align:center;padding:18px">' +
        "当前数据源不提供逐合约未平仓净变动（ΔOI）：需先有一份前一交易日 OI 快照才能逐合约相减。港交所标的始终可见完整的当日持仓变动。</td></tr>";
    } else {
      groups.forEach(function (g) {
        if (!g.c.oi && !g.p.oi && !g.c.doi && !g.p.doi) return;
        var cPrev = g.c.oi - g.c.doi, pPrev = g.p.oi - g.p.doi;
        var net = g.c.doi + g.p.doi;
        h += '<tr data-exp="' + g.exp + '">' +
          '<td class="mono">' + g.exp + "</td>" +
          doiBarCell(g.c.doi, maxAbs) +
          doiBarCell(g.p.doi, maxAbs) +
          '<td class="mono">' + vol(g.c.oi) + "</td>" +
          '<td class="mono dim">' + (g.c.doi ? vol(cPrev) : "–") + "</td>" +
          '<td class="mono">' + vol(g.p.oi) + "</td>" +
          '<td class="mono dim">' + (g.p.doi ? vol(pPrev) : "–") + "</td>" +
          '<td class="mono ' + cls(net) + '"><b>' + dOI(net) + "</b></td>" +
          "</tr>";
      });
    }
    h += "</tbody>";
    if (hasDoi) {
      var netAll = tdc + tdp;
      h += "<tfoot><tr><td>合计</td>" +
        doiBarCell(tdc, maxAbs) +
        doiBarCell(tdp, maxAbs) +
        '<td class="mono">' + vol(tc) + "</td>" +
        '<td class="mono dim">' + vol(tc - tdc) + "</td>" +
        '<td class="mono">' + vol(tp) + "</td>" +
        '<td class="mono dim">' + vol(tp - tdp) + "</td>" +
        '<td class="mono ' + cls(netAll) + '"><b>' + dOI(netAll) + "</b></td>" +
        "</tr></tfoot>";
    }
    return h + "</table>";
  }

  function expVolTable(ch, groups) {
    var maxV = 0, tc = 0, tp = 0, tcp = 0, tpp = 0;
    groups.forEach(function (g) {
      maxV = Math.max(maxV, g.c.vol, g.p.vol);
      tc += g.c.vol; tp += g.p.vol; tcp += g.c.prem; tpp += g.p.prem;
    });
    var h = '<table class="ctbl"><thead><tr><th>到期日</th>' +
      '<th>Call 成交量（张）</th><th>Put 成交量（张）</th><th>合计（张）</th><th title="Put 成交量 ÷ Call 成交量">P/C</th>' +
      "<th>Call 名义额</th><th>Put 名义额</th><th>名义合计</th></tr></thead><tbody>";
    var n = 0;
    groups.forEach(function (g) {
      var tot = g.c.vol + g.p.vol;
      if (!tot) return;
      n++;
      var pc = pcText(g.p.vol, g.c.vol);
      h += '<tr data-exp="' + g.exp + '">' +
        '<td class="mono">' + g.exp + "</td>" +
        barCell(vol(g.c.vol), g.c.vol / (maxV || 1), "c") +
        barCell(vol(g.p.vol), g.p.vol / (maxV || 1), "p") +
        '<td class="mono"><b>' + vol(tot) + "</b></td>" +
        '<td class="mono ' + pc.c + '">' + pc.t + "</td>" +
        '<td class="mono dim">' + (g.c.vol ? money(g.c.prem, ch.market) : "–") + "</td>" +
        '<td class="mono dim">' + (g.p.vol ? money(g.p.prem, ch.market) : "–") + "</td>" +
        '<td class="mono">' + money(g.c.prem + g.p.prem, ch.market) + "</td>" +
        "</tr>";
    });
    if (!n) h += '<tr><td colspan="8" class="dim" style="text-align:center;padding:18px">当日无成交</td></tr>';
    var pct2 = pcText(tp, tc);
    h += "</tbody><tfoot><tr>" +
      "<td>合计</td>" +
      '<td class="mono">' + vol(tc) + "</td>" +
      '<td class="mono">' + vol(tp) + "</td>" +
      '<td class="mono"><b>' + vol(tc + tp) + "</b></td>" +
      '<td class="mono ' + pct2.c + '">' + pct2.t + "</td>" +
      '<td class="mono">' + money(tcp, ch.market) + "</td>" +
      '<td class="mono">' + money(tpp, ch.market) + "</td>" +
      '<td class="mono">' + money(tcp + tpp, ch.market) + "</td>" +
      "</tr></tfoot></table>";
    return h;
  }

  function expOiTable(ch, groups) {
    var maxV = 0, tc = 0, tp = 0;
    groups.forEach(function (g) {
      maxV = Math.max(maxV, g.c.oi, g.p.oi);
      tc += g.c.oi; tp += g.p.oi;
    });
    var h = '<table class="ctbl"><thead><tr><th>到期日</th>' +
      '<th>Call 未平仓（张）</th><th>Put 未平仓（张）</th><th>合计（张）</th><th title="Put 未平仓 ÷ Call 未平仓">P/C</th>' +
      '<th>Call 占全链</th><th>Put 占全链</th></tr></thead><tbody>';
    var n = 0;
    groups.forEach(function (g) {
      if (!g.c.oi && !g.p.oi) return;
      n++;
      var pc = pcText(g.p.oi, g.c.oi);
      h += '<tr data-exp="' + g.exp + '">' +
        '<td class="mono">' + g.exp + "</td>" +
        barCell(vol(g.c.oi), g.c.oi / (maxV || 1), "c") +
        barCell(vol(g.p.oi), g.p.oi / (maxV || 1), "p") +
        '<td class="mono"><b>' + vol(g.c.oi + g.p.oi) + "</b></td>" +
        '<td class="mono ' + pc.c + '">' + pc.t + "</td>" +
        '<td class="mono dim">' + (tc ? (g.c.oi / tc * 100).toFixed(1) + "%" : "–") + "</td>" +
        '<td class="mono dim">' + (tp ? (g.p.oi / tp * 100).toFixed(1) + "%" : "–") + "</td>" +
        "</tr>";
    });
    if (!n) h += '<tr><td colspan="7" class="dim" style="text-align:center;padding:18px">无未平仓数据</td></tr>';
    var pct2 = pcText(tp, tc);
    h += "</tbody><tfoot><tr>" +
      "<td>合计</td>" +
      '<td class="mono">' + vol(tc) + "</td>" +
      '<td class="mono">' + vol(tp) + "</td>" +
      '<td class="mono"><b>' + vol(tc + tp) + "</b></td>" +
      '<td class="mono ' + pct2.c + '">' + pct2.t + "</td>" +
      '<td class="mono">' + (tc ? "100.0%" : "–") + "</td>" +
      '<td class="mono">' + (tp ? "100.0%" : "–") + "</td>" +
      "</tr></tfoot></table>";
    return h;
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
      var hasPx = ch.price > 0;
      var itm = hasPx ? (cp === "C" ? ch.price > c.strike : ch.price < c.strike) : false;
      var dist = hasPx ? Math.abs(c.strike / ch.price - 1) * 100 : 0;
      h += "<tr>" +
        '<td class="mono dim">' + (i + 1) + "</td>" +
        '<td class="mono">' + c.exp + "</td>" +
        '<td class="mono ' + (cp === "C" ? "up" : "down") + '">' + nf(c.strike, c.strike < 10 ? 2 : 1) + "</td>" +
        '<td class="mono">' + nf(c.last, 2) + "</td>" +
        '<td class="mono">' + vol(c.vol) + "</td>" +
        '<td class="mono">' + money(c.prem, ch.market) + "</td>" +
        '<td class="mono dim">' + (itm ? "价内 " : "价外 ") + dist.toFixed(1) + "%</td>" +
        "</tr>";
    });
    if (!list.length) h += '<tr><td colspan="7" class="dim" style="text-align:center;padding:18px">当日无成交</td></tr>';
    return h + "</tbody></table>";
  }

  function cell(text, side, itm, barPct, extra) {
    var w = Math.max(0, Math.min(100, (barPct || 0) * 100));
    return '<td class="mono cellbar ' + side + (itm ? " itm" : "") + (extra ? " " + extra : "") + '">' +
      (w > 0 ? '<i style="width:' + w.toFixed(1) + '%"></i>' : "") +
      "<b>" + text + "</b></td>";
  }

  function ladderTable(ch, g, mode, hitSet) {
    if (!g) return '<div class="empty">没有该到期日的数据</div>';
    var strikes = Object.keys(g.strikes).map(Number).sort(function (a, b) { return a - b; });
    if (!strikes.length) return '<div class="empty">该到期日无合约</div>';
    var near = strikes.filter(function (k) { return k >= ch.price * 0.9 && k <= ch.price * 1.1; });
    if (near.length < 8) {
      near = strikes.slice().sort(function (a, b) {
        return Math.abs(a - ch.price) - Math.abs(b - ch.price);
      }).slice(0, 16).sort(function (a, b) { return a - b; });
    } else if (near.length > 30) {
      near = near.slice().sort(function (a, b) {
        return Math.abs(a - ch.price) - Math.abs(b - ch.price);
      }).slice(0, 30).sort(function (a, b) { return a - b; });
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
    var atm = strikes.reduce(function (best, k) {
      return Math.abs(k - ch.price) < Math.abs(best - ch.price) ? k : best;
    }, strikes[0]);
    var hasPx = ch.price > 0;
    var head = mode === "vol"
      ? ["Call 成交价", "Call 成交量", "Call 名义额", "行权价", "Put 名义额", "Put 成交量", "Put 成交价"]
      : ["Call ΔOI", "Call 未平仓", "Call 占比", "行权价", "Put 占比", "Put 未平仓", "Put ΔOI"];
    var h = '<table class="ctbl ladder"><thead><tr>' + head.map(function (t, i) {
      return i === 3 ? '<th class="ctr">' + t + "</th>" : '<th class="r">' + t + "</th>";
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
      var itmC = hasPx && ch.price > k, itmP = hasPx && ch.price < k;
      var cv = c ? (mode === "vol" ? c[4] : c[5]) : 0;
      var pv = p ? (mode === "vol" ? p[4] : p[5]) : 0;
      var kTxt = nf(k, k < 10 ? 2 : 1) + (hasPx && k === atm ? '<span class="atmtag">ATM</span>' : "");
      var kCls = "strike mono" + (hasPx && k === atm ? " atm" : "");
      var row;
      if (mode === "vol") {
        row = cell(c ? nf(c[3], 2) : "–", "c", itmC, 0) +
          cell(vol(cv), "c", itmC, cv / (maxV || 1)) +
          '<td class="mono dim">' + (c && c[4] ? money(c[4] * c[3] * ch.mult, ch.market) : "–") + "</td>" +
          '<td class="' + kCls + '">' + kTxt + "</td>" +
          '<td class="mono dim">' + (p && p[4] ? money(p[4] * p[3] * ch.mult, ch.market) : "–") + "</td>" +
          cell(vol(pv), "p", itmP, pv / (maxV || 1)) +
          cell(p ? nf(p[3], 2) : "–", "p", itmP, 0);
      } else {
        row = cell(c ? dOI(c[6]) : "–", "c", itmC, 0, c ? cls(c[6]) : "") +
          cell(vol(cv), "c", itmC, cv / (maxV || 1)) +
          '<td class="mono dim">' + (totC ? (cv / totC * 100).toFixed(1) + "%" : "–") + "</td>" +
          '<td class="' + kCls + '">' + kTxt + "</td>" +
          '<td class="mono dim">' + (totP ? (pv / totP * 100).toFixed(1) + "%" : "–") + "</td>" +
          cell(vol(pv), "p", itmP, pv / (maxV || 1)) +
          cell(p ? dOI(p[6]) : "–", "p", itmP, 0, p ? cls(p[6]) : "");
      }
      h += "<tr" + (isHit ? ' class="hit"' : "") + ">" + row + "</tr>";
    });
    return h + "</tbody></table>";
  }

  function renderChainViz(root, ch, tab) {
    var dom = root.querySelector(".js-viz-chart");
    if (!dom || !window.echarts) return;
    var th = chartTheme();
    var spot = ch.price || 0;
    var rows = window.IVF ? window.IVF.unpack(ch) : [];
    if (!rows.length || !spot) { dom.innerHTML = '<div class="empty">暂无可视化数据</div>'; return; }

    if (tab === "oi") {
      var byK = {};
      rows.forEach(function (r) {
        if (Math.abs(r.strike / spot - 1) > 0.22) return;
        if (!byK[r.strike]) byK[r.strike] = { cOi: 0, pOi: 0, cDoi: 0, pDoi: 0 };
        if (r.cp === "C") { byK[r.strike].cOi += r.oi || 0; byK[r.strike].cDoi += r.doi || 0; }
        else { byK[r.strike].pOi += r.oi || 0; byK[r.strike].pDoi += r.doi || 0; }
      });
      var ks = Object.keys(byK).map(Number).sort(function (a, b) { return a - b; });
      if (ks.length > 36) {
        var step = Math.ceil(ks.length / 36);
        ks = ks.filter(function (_, i) { return i % step === 0; });
      }
      mountChart(dom, {
        backgroundColor: "transparent", animation: false,
        grid: { left: 52, right: 20, top: 28, bottom: 28 },
        legend: { top: 0, textStyle: { color: th.axisText, fontSize: 11 } },
        tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, backgroundColor: th.tipBg, borderColor: th.tipBorder, textStyle: { color: th.tipText, fontSize: 11 } },
        xAxis: { type: "category", data: ks.map(function (k) { return String(k); }), axisLabel: { color: th.axisText, fontSize: 9 }, axisLine: { lineStyle: { color: th.axisLine } } },
        yAxis: { type: "value", axisLabel: { color: th.axisText, fontSize: 9, formatter: function (v) { return vol(Math.abs(v)); } }, splitLine: { lineStyle: { color: th.splitLine } } },
        series: [
          { name: "Call OI", type: "bar", stack: "oi", data: ks.map(function (k) { return byK[k].cOi; }), itemStyle: { color: th.up, opacity: 0.78 } },
          { name: "Put OI", type: "bar", stack: "oi", data: ks.map(function (k) { return -byK[k].pOi; }), itemStyle: { color: th.down, opacity: 0.78 } }
        ]
      });
    } else if (tab === "iv") {
      var ts = window.IVF.term(rows, spot, ch.asof);
      var pts = (ts && ts.curve) || [];
      if (!pts.length) { dom.innerHTML = '<div class="empty">期限结构数据不足</div>'; return; }
      mountChart(dom, {
        backgroundColor: "transparent", animation: false,
        grid: { left: 48, right: 20, top: 24, bottom: 28 },
        tooltip: { trigger: "axis", backgroundColor: th.tipBg, borderColor: th.tipBorder, textStyle: { color: th.tipText, fontSize: 11 }, valueFormatter: function (v) { return v == null ? "–" : Number(v).toFixed(1) + "%"; } },
        xAxis: { type: "category", data: pts.map(function (p) { return p[0] + "d (" + (p[2] || "").slice(5) + ")"; }), axisLabel: { color: th.axisText, fontSize: 9 }, axisLine: { lineStyle: { color: th.axisLine } } },
        yAxis: { type: "value", scale: true, axisLabel: { color: th.axisText, fontSize: 9, formatter: "{value}%" }, splitLine: { lineStyle: { color: th.splitLine } } },
        series: [{ name: "ATM IV", type: "line", smooth: true, symbolSize: 6, data: pts.map(function (p) { return +(p[1] * 100).toFixed(2); }), lineStyle: { color: th.gold, width: 2.2 }, itemStyle: { color: th.gold }, areaStyle: { color: th.goldFill } }]
      });
    } else if (tab === "gex") {
      var g = window.IVF.gex(rows, spot, ch.asof, ch.mult || 100, ch.market || "US");
      var bs = (g && g.by_strike) || [];
      bs = bs.filter(function (x) { return Math.abs(x[0] / spot - 1) <= 0.22; });
      if (!bs.length) { dom.innerHTML = '<div class="empty">GEX 数据不足</div>'; return; }
      mountChart(dom, {
        backgroundColor: "transparent", animation: false,
        grid: { left: 58, right: 20, top: 24, bottom: 28 },
        tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, backgroundColor: th.tipBg, borderColor: th.tipBorder, textStyle: { color: th.tipText, fontSize: 11 }, valueFormatter: function (v) { return (v >= 0 ? "+" : "") + money(v, "US"); } },
        xAxis: { type: "category", data: bs.map(function (x) { return String(x[0]); }), axisLabel: { color: th.axisText, fontSize: 9 }, axisLine: { lineStyle: { color: th.axisLine } } },
        yAxis: { type: "value", axisLabel: { color: th.axisText, fontSize: 9, formatter: function (v) { return money(v, "US"); } }, splitLine: { lineStyle: { color: th.splitLine } } },
        series: [{
          name: "1% Dollar GEX (USD)", type: "bar",
          data: bs.map(function (x) { return { value: x[1], itemStyle: { color: x[1] >= 0 ? th.priceLine : th.up, opacity: 0.82 } }; })
        }]
      });
    }
  }

  function chainSections(ch, groups) {
    return '<div class="sect"><div class="sh"><h3>0 期权结构可视化</h3>' +
        '<span>行权价持仓墙（上 Call / 下 Put）、ATM IV 期限结构与做市商 1% Dollar GEX 分布</span></div>' +
        '<div class="box chain-viz">' +
        '<div class="seg js-viz-tabs" style="margin-bottom:10px">' +
          '<button data-v="oi" class="on">行权价 OI 分布</button>' +
          '<button data-v="iv">IV 期限结构</button>' +
          '<button data-v="gex">做市商 GEX 分布</button>' +
        '</div>' +
        '<div class="js-viz-chart" style="height:240px"></div></div></div>' +
      '<div class="sect"><div class="sh"><h3>① 期权当日变动 · 按到期日</h3>' +
        '<span>数据日期 <b>' + (ch.asof || "–") + '</b> · ΔOI = 当日未平仓 − 前一交易日未平仓（港交所每日报告直接给出）；正数为加仓、负数为减仓，点击行跳到该到期日的完整期权链</span></div>' +
        '<div class="tbl js-expdoi">' + expDoiTable(ch, groups) + "</div></div>" +
      '<div class="sect"><div class="sh"><h3>② 当日成交量 · 按到期日</h3>' +
        '<span>红色为 Call、绿色为 Put；点击任意行跳到该到期日的完整期权链</span></div>' +
        '<div class="tbl js-expvol">' + expVolTable(ch, groups) + "</div></div>" +
      '<div class="sect"><div class="sh"><h3>③ 存续未平仓量 · 按到期日</h3>' +
        '<span>收盘后的未平仓合约数（美股为上一交易日结算值）；占比按同侧全链计算</span></div>' +
        '<div class="tbl js-expoi">' + expOiTable(ch, groups) + "</div></div>" +
      '<div class="sect"><div class="sh"><h3>④ 名义成交额最大的 10 张合约</h3>' +
        '<span>名义额 = 成交价 × 成交量 × 合约乘数</span></div>' +
        '<div class="two"><div class="tbl"><div class="minihead"><b class="up">Call</b><span>Top 10</span></div>' +
          topPremiumTable(ch, "C") + "</div>" +
        '<div class="tbl"><div class="minihead"><b class="down">Put</b><span>Top 10</span></div>' +
          topPremiumTable(ch, "P") + "</div></div></div>" +
      '<div class="sect"><div class="sh"><h3>⑤ 完整期权链</h3>' +
        '<span>点击到期日切换；行权价取现价 ±10% 区间，最多 30 档</span></div>' +
        '<div class="exps js-expchips"></div>' +
        '<div class="seg js-mode" style="margin-bottom:10px">' +
          '<button data-m="vol">当日成交量</button><button data-m="oi">存续未平仓量</button></div>' +
        '<div class="tbl js-ladder"></div></div>' +
      (ch.surface && ch.surface.expiries && ch.surface.expiries.length
        ? '<div class="sect"><div class="sh"><h3>⑥ IV 曲面 · 偏斜 / 期限结构</h3>' +
          '<span>行 = 到期剩余天数，列 = 行权价 / 现价；颜色越深隐含波动率越高。同一行从左到右看偏斜，同一列从上到下看期限结构</span></div>' +
          ivSurfaceTable(ch.surface) + '</div>'
        : "") +
      '<div class="note">价内合约带浅底色，浅金底纹行为今日触发异动的合约。' +
        "港股成交量与未平仓量来自港交所每日衍生品报告；美股来自 Nasdaq 期权链，IV 由中间价反解。" +
        "IV 曲面、偏斜、期限结构、Put-Call Ratio 与做市商 Gamma 敞口均由当日期权链推算，做市商 Gamma 为行业常用近似模型，非真实持仓数据。</div>";
  }

  /* IV 曲面热力图: moneyness × expiry, cell colour scaled by IV. */
  function ivSurfaceTable(surf) {
    var money = surf.moneyness || [], exps = surf.expiries || [];
    if (!money.length || !exps.length) return '<div class="empty">IV 曲面数据不足</div>';
    var all = [];
    exps.forEach(function (e) {
      (e.ivs || []).forEach(function (v) { if (v != null && isFinite(v)) all.push(v); });
    });
    if (!all.length) return '<div class="empty">IV 曲面数据不足</div>';
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    function cell(v) {
      if (v == null || !isFinite(v)) return '<td class="ivs-cell" title="无有效 IV">·</td>';
      var t = hi > lo ? (v - lo) / (hi - lo) : 0.5;
      var bg = "rgba(214,158,46," + (0.10 + 0.62 * t).toFixed(3) + ")";
      return '<td class="ivs-cell mono" style="background:' + bg + '" title="IV ' +
        (v * 100).toFixed(1) + '%">' + (v * 100).toFixed(0) + "</td>";
    }
    var h = '<div class="tbl ivs"><table><thead><tr><th>到期 / 行权比</th>' +
      money.map(function (m) { return "<th>" + m.toFixed(2) + "</th>"; }).join("") + "</tr></thead><tbody>";
    exps.forEach(function (e) {
      h += "<tr><td class=\"dim\">" + nf(e.dte) + "天 <span class=\"dim\">" + e.exp.slice(5) + "</span></td>" +
        money.map(function (_, i) { return cell((e.ivs || [])[i]); }).join("") + "</tr>";
    });
    return h + "</tbody></table></div>";
  }

  function bindChainSections(root, ch, groups, hitSet) {
    var chips = root.querySelector(".js-expchips");
    var ladder = root.querySelector(".js-ladder");
    var seg = root.querySelector(".js-mode");
    var pick = groups.length ? groups[0].exp : null;
    var mode = S.ladderMode === "oi" ? "oi" : "vol";

    function paintChips() {
      chips.innerHTML = groups.map(function (g) {
        var dd = daysTo(g.exp);
        return '<button class="expchip' + (g.exp === pick ? " on" : "") + '" data-exp="' + g.exp + '">' +
          "<b>" + g.exp + "</b><small>" + (dd >= 0 ? dd + " 天" : "已到期") +
          " · C " + vol(g.c.vol) + " / P " + vol(g.p.vol) + "</small></button>";
      }).join("");
      Array.prototype.forEach.call(chips.children, function (b) {
        b.onclick = function () { pick = b.dataset.exp; paintChips(); paintLadder(); };
      });
    }
    function paintLadder() {
      var g = groups.filter(function (x) { return x.exp === pick; })[0];
      ladder.innerHTML = ladderTable(ch, g, mode, hitSet);
    }
    Array.prototype.forEach.call(seg.querySelectorAll("button"), function (b) {
      b.classList.toggle("on", b.dataset.m === mode);
      b.onclick = function () {
        mode = b.dataset.m;
        S.ladderMode = mode;
        Array.prototype.forEach.call(seg.querySelectorAll("button"), function (x) {
          x.classList.toggle("on", x === b);
        });
        saveUI(); paintLadder();
      };
    });
    Array.prototype.forEach.call(root.querySelectorAll(".js-expdoi tbody tr, .js-expvol tbody tr, .js-expoi tbody tr"), function (tr) {
      tr.onclick = function () {
        if (!tr.dataset.exp) return;
        pick = tr.dataset.exp;
        paintChips();
        paintLadder();
        ladder.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };
    });
    var vtabs = root.querySelector(".js-viz-tabs");
    if (vtabs) {
      var curV = "oi";
      Array.prototype.forEach.call(vtabs.querySelectorAll("button"), function (b) {
        b.onclick = function () {
          curV = b.dataset.v;
          Array.prototype.forEach.call(vtabs.querySelectorAll("button"), function (x) { x.classList.toggle("on", x === b); });
          renderChainViz(root, ch, curV);
        };
      });
      renderChainViz(root, ch, curV);
    }
    paintChips();
    paintLadder();
  }

  function openChain(id) {
    S.chainCur = id;
    var box = $("chainOut");
    var seq = S.chainSeq = (S.chainSeq || 0) + 1;
    var item = S.uni.filter(function (x) { return x.id === id; })[0] || null;
    box.innerHTML = '<div class="empty">' +
      (S.chains[id] ? "加载中…" : "正在抓取 " + (item ? item.code : id) + " 的期权链…") + "</div>";
    getChainLive(id, item).then(function (ch) {
      if (seq !== S.chainSeq) return;
      var a = S.anom.filter(function (x) { return x.id === id; })[0];
      var groups = chainIndex(ch);
      var pcv = ch.call_vol ? ch.put_vol / ch.call_vol : null;
      var pco = ch.call_oi ? ch.put_oi / ch.call_oi : null;
      var fac = ch.factors || {};
      S.chainGroups = groups;
      S.chainPick = groups.length ? groups[0].exp : null;

      box.innerHTML =
        '<div class="cards">' +
        card("现价", nf(ch.price, ch.price < 10 ? 3 : 2), ch.code + " · " + ch.name) +
        card("今日 Call / Put 成交", '<span class="up">' + vol(ch.call_vol) + '</span> / <span class="down">' + vol(ch.put_vol) + "</span>", "合计 " + vol(ch.tot_vol) + " 张") +
        card("存续 Call / Put", '<span class="up">' + vol(ch.call_oi) + '</span> / <span class="down">' + vol(ch.put_oi) + "</span>", "合计 " + vol(ch.tot_oi) + " 张") +
        card("Put/Call 成交比", pcv == null ? "–" : pcv.toFixed(2), pcv == null ? "无 Call 成交" : pcv > 1 ? "偏空" : "偏多") +
        card("Put/Call 持仓比", pco == null ? "–" : pco.toFixed(2), "到期日 " + ch.expiries.length + " 个") +
        card("ATM IV", ch.iv_atm ? (ch.iv_atm * 100).toFixed(1) + "%" : "–", "合约乘数 " + nf(ch.mult)) +
        "</div>" +
        '<div class="cards" style="margin-top:8px">' +
        card("25Δ 偏斜 (RR)", fac.iv_skew_25d == null ? "–" : pct(fac.iv_skew_25d * 100, 1),
             fac.iv_skew_25d == null ? "无 25Δ 合约" : fac.iv_skew_25d > 0 ? "Put 更贵 · 偏空" : "Call 更贵 · 偏多") +
        card("期限结构斜率", fac.term_slope == null ? "–" : (fac.term_slope * 100).toFixed(2) + " pt/30d",
             fac.term_near_iv != null && fac.term_far_iv != null
               ? "近月 " + (fac.term_near_iv * 100).toFixed(1) + "% → 远月 " + (fac.term_far_iv * 100).toFixed(1) + "%"
               : "ATM IV 跨月") +
        card("Put/Call ΔOI 比", fac.pcr_doi == null ? "–" : fac.pcr_doi.toFixed(2),
             fac.pcr_oi != null ? "持仓比 " + fac.pcr_oi.toFixed(2) + " · Δ加权 " + (fac.pcr_oi_delta == null ? "–" : fac.pcr_oi_delta.toFixed(2)) : "按时点") +
        card("做市商 Gamma 敞口", fac.gex == null ? "–" : money(fac.gex, ch.market),
             fac.gex == null ? "数据不足" : fac.gex_per_oi != null ? "每万张 " + (fac.gex_per_oi * 1e4).toFixed(0) + " · 推算" : "模型推算") +
        "</div>" +
        '<div class="hint" style="margin:-6px 0 4px">期权数据 <b>' + (ch.asof || "–") + "</b>" +
          (ch.live ? " · 实时抓取于 " + (window.LIVE ? LIVE.hktStamp() : "") : " · 来自已发布快照（该标的实时通道不可用）") +
          (a ? "　·　今日在异动雷达中：评分 " + a.score.toFixed(2) + " " + dirBadge(a.direction) : "") +
          "</div>" +
        '<div class="js-chain-root"></div>';

      var root = box.querySelector(".js-chain-root");
      var hitSet = {};
      if (a) a.contracts.forEach(function (c) { hitSet[c.exp + "|" + c.strike + "|" + c.cp] = true; });
      root.innerHTML = chainSections(ch, groups);
      bindChainSections(root, ch, groups, hitSet);
    }).catch(function () {
      if (seq === S.chainSeq) {
        box.innerHTML = '<div class="empty">该标的的期权链数据缺失（可能当日无成交或未纳入本次构建）</div>';
      }
    });
  }

  /* ------------------------------------------------------------ history */
  function bindHist() {
    $("histPrev").onclick = function () {
      var d = (S.hist || {}).dates || [], i = d.indexOf(S.histDate);
      if (i >= 0 && i < d.length - 1) openHist(d[i + 1]);
    };
    $("histNext").onclick = function () {
      var d = (S.hist || {}).dates || [], i = d.indexOf(S.histDate);
      if (i > 0) openHist(d[i - 1]);
    };
  }

  function ensureHist() {
    if (S.hist) return Promise.resolve(S.hist);
    return getJSON(dataURL("data/history/index.json")).then(function (idx) {
      S.hist = idx;
      return idx;
    });
  }

  function openHist(date) {
    return ensureHist().then(function (idx) {
      var dates = idx.dates || [];
      if (!dates.length) {
        $("histBody").innerHTML = '<div class="empty">暂无历史数据存档</div>';
        return;
      }
      if (date && dates.indexOf(date) >= 0) S.histDate = date;
      if (!S.histDate || dates.indexOf(S.histDate) < 0) S.histDate = dates[0];
      paintHistDates();
      if (S.histDay && S.histDay.date === S.histDate) { renderHist(); return; }
      $("histBody").innerHTML = '<div class="empty">加载 ' + S.histDate + ' 数据…</div>';
      return getJSON(dataURL("data/history/days/" + S.histDate + ".json")).then(function (rec) {
        if (rec.date !== S.histDate) return;
        S.histDay = rec;
        S.histCur = null;
        S.histOiCur = null;
        renderHist();
      });
    }).catch(function () {
      $("histBody").innerHTML = '<div class="empty">历史数据尚未生成（缺少 data/history/index.json）</div>';
    });
  }

  function paintHistDates() {
    var idx = S.hist || {}, dates = idx.dates || [], days = idx.days || {};
    $("histDates").innerHTML = dates.map(function (d) {
      var x = days[d] || {};
      return '<button class="chip' + (d === S.histDate ? " on" : "") + '" data-d="' + d + '">' +
        '<b class="mono">' + d + "</b><small>异动 " + (x.n_anom == null ? "–" : x.n_anom) +
        (x.n_oi ? " · OI " + x.n_oi : "") + "</small></button>";
    }).join("");
    Array.prototype.forEach.call($("histDates").children, function (b) {
      b.onclick = function () { if (b.dataset.d !== S.histDate) openHist(b.dataset.d); };
    });
    var i = dates.indexOf(S.histDate);
    $("histPrev").disabled = i < 0 || i >= dates.length - 1;
    $("histNext").disabled = i <= 0;
  }

  function renderHist() {
    var rec = S.histDay, items = rec.anomalies || [], top = rec.oi_top || { cn: {}, us: {} };
    var bull = items.filter(function (a) { return a.direction === "bullish"; }).length;
    var bear = items.filter(function (a) { return a.direction === "bearish"; }).length;
    var totPrem = items.reduce(function (s2, a) { return s2 + (a.tot_prem || 0); }, 0);
    var nCn = items.filter(function (a) { return a.group === "cn"; }).length;
    var nNdx = items.filter(function (a) { return a.group === "ndx"; }).length;
    var callSec = oiSections(top, "c"), putSec = oiSections(top, "p");
    function secCount(secs) {
      return secs.reduce(function (s2, sec) { return s2 + sec.rows.length; }, 0);
    }
    var nCall = secCount(callSec), nPut = secCount(putSec), nOi = nCall + nPut;
    $("histBody").innerHTML =
      '<div class="cards">' +
        card("交易日", rec.date, "港股 " + (rec.asof_hk || "–") + " · 美股 " + (rec.asof_us || "–")) +
        card("异动标的", nf(items.length), "中国资产 " + nCn + " · 纳指100 " + nNdx) +
        card("看涨 / 看跌", '<span class="up">' + bull + '</span> / <span class="down">' + bear + "</span>", "按看涨看跌名义额净差") +
        card("异动合约名义额", money(totPrem, "HK"), "中国资产 + 美股按 7.8 折算") +
        card("OI 榜单", nOi ? (nOi + " 条") : "–",
          nOi ? ("Call " + nCall + " · Put " + nPut + " 条（各 4 栏）") : "该日尚未启用 OI 榜单") +
      "</div>" +
      '<div class="tbl scroll" id="histTbl" style="margin-top:12px"></div>' +
      '<div id="histOi" style="margin-top:14px"></div>' +
      '<div id="histDetail"></div>';

    var tbl = $("histTbl");
    if (!items.length) {
      tbl.innerHTML = '<div class="empty">该交易日没有异动标的</div>';
    } else {
      var maxDoi = 0;
      items.forEach(function (a) {
        var oi = a.oi_change || {};
        maxDoi = Math.max(maxDoi, Math.abs((oi.c_add || 0) - (oi.c_cut || 0)),
          Math.abs((oi.p_add || 0) - (oi.p_cut || 0)));
      });
      var h = radarTableHead();
      items.forEach(function (a) { h += anomRowHtml(a, maxDoi, 10); });
      tbl.innerHTML = h + "</tbody></table>";
      Array.prototype.forEach.call(tbl.querySelectorAll("tbody tr"), function (tr) {
        tr.onclick = function () { openHistDetail(tr.dataset.id); };
      });
    }

    function oiBox(label, secs, cnt, more) {
      var empty = "该交易日尚未启用 " + label + " OI 榜单（当时 universe 没有 ΔOI 字段）";
      return '<div class="box oiflow"><div class="boxhd"><h3>' + rec.date +
        ' · 与前一日 OI 边际变动 · ' + label + ' 净增 / 净减 TOP10</h3>' +
        '<span class="hint">' + (cnt ? more : empty) + "</span></div>" +
        (cnt ? oiGridHtml(secs) : '<div class="oi-empty">' + empty + "</div>") + "</div>";
    }
    $("histOi").innerHTML =
      oiBox("Call", callSec, nCall,
        "当日存档的完整榜单（四栏各 10 只，基于全部监测标的）。点击任一标的查看该日持仓与结构摘要。") +
      oiBox("Put", putSec, nPut,
        "按 Put ΔOI 排序，与上方 Call 榜单一一对应；每行列仍同时给出 Call / Put ΔOI。点击任一标的查看该日持仓与结构摘要。") +
      '<div class="oi-detail" id="histOiDetail" hidden></div>';
    Array.prototype.forEach.call($("histOi").querySelectorAll("tr[data-uni]"), function (tr) {
      tr.onclick = function () {
        if (S.histOiCur === tr.dataset.uni && !$("histOiDetail").hidden) {
          S.histOiCur = null;
          $("histOiDetail").hidden = true;
          $("histOiDetail").innerHTML = "";
          tr.classList.remove("on");
          return;
        }
        openHistOiDetail(tr.dataset.uni);
      };
    });
  }

  /* 历史异动详情：完全基于当日存档记录，不加载当前期权链（避免把今天的
     合约快照当成历史）。想看最新期权链可点右上角按钮跳转。 */
  function openHistDetail(id) {
    S.histCur = id;
    var rec = S.histDay || {};
    var a = (rec.anomalies || []).filter(function (x) { return x.id === id; })[0];
    if (!a) return;
    var f = a.forecast || {};
    Array.prototype.forEach.call($("histTbl").querySelectorAll("tbody tr"), function (tr) {
      tr.classList.toggle("on", tr.dataset.id === id);
    });
    var out = $("histDetail");
    out.innerHTML = '<div class="detail">' +
      '<div class="dhead">' +
      '<h2>' + a.code + " " + a.name + "</h2>" + mktBadge(a.market, a.kind, a.group) +
      '<span class="px mono">' + nf(a.price, a.price < 10 ? 3 : 2) + "</span>" +
      '<span class="mono ' + cls(a.chg) + '">' + pct(a.chg) + "</span>" +
      '<span class="pill">期权数据 ' + (a.asof || rec.date) + "</span>" +
      '<span class="pill">相对放量 ' + (a.rvol || 0).toFixed(1) + "×</span>" +
      '<span class="pill">评分 ' + (a.score || 0).toFixed(2) + "</span>" +
      (a.oi_change
        ? '<span class="pill">ΔOI 加仓 ' + vol(a.oi_change.c_add || 0) + " / 减仓 " + vol(a.oi_change.cut || 0) + "</span>"
        : "") +
      '<span class="pill">异动合约 ' + (a.n_strong || 0) + " / 命中 " + (a.n_hits || 0) + "</span>" +
      '<span style="margin-left:auto"><button class="act ghost" id="histToChain">查看当前期权链 ↗</button></span>' +
      "</div>" +
      '<div class="box" style="margin-top:14px"><h3>未来两周走势判断（' + rec.date + " 存档）</h3>" +
        fcBlock(a) + detailKv(a) +
      "</div>" +
      '<h3 style="margin:18px 0 8px;font-size:12.5px;color:var(--dim);letter-spacing:.04em;text-transform:uppercase">触发异动的期权合约（当日存档）</h3>' +
      contractTable(a) +
      '<div class="note" style="margin-top:10px">以上为该交易日的存档快照，逐合约期权链不提供历史回放；价格走势与当前期权链请点击右上角按钮查看。</div>' +
      "</div>";
    $("histToChain").onclick = function () { switchTab("chain"); openChain(a.id); };
    var top = out.getBoundingClientRect().top + window.pageYOffset - 90;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }

  function findOiRow(rec, id) {
    var top = (rec || {}).oi_top || {};
    var hit = null;
    ["cn", "us"].forEach(function (g) {
      ["add", "cut", "p_add", "p_cut"].forEach(function (k) {
        ((top[g] || {})[k] || []).forEach(function (r) { if (r.id === id) hit = r; });
      });
    });
    return hit;
  }

  function openHistOiDetail(id) {
    var rec = S.histDay || {}, box = $("histOiDetail");
    var x = findOiRow(rec, id);
    if (!box || !x) return;
    S.histOiCur = id;
    Array.prototype.forEach.call($("histOi").querySelectorAll("tr[data-uni]"), function (tr) {
      tr.classList.toggle("on", tr.dataset.uni === id);
    });
    var a = detailFromUni(x, x.market === "HK" ? rec.asof_hk : rec.asof_us);
    var f = a.factors || {};
    box.hidden = false;
    box.innerHTML = '<div class="detail oi-detail-card">' +
      '<div class="dhead">' +
      '<h2>' + a.code + " " + a.name + "</h2>" + mktBadge(a.market, a.kind, a.group) +
      '<span class="px mono">' + nf(a.price, a.price < 10 ? 3 : 2) + "</span>" +
      '<span class="mono ' + cls(a.chg) + '">' + pct(a.chg) + "</span>" +
      '<span class="pill">期权数据 ' + (a.asof || rec.date) + "</span>" +
      '<span class="pill">Call ΔOI ' + dOI(a.c_doi) + "</span>" +
      '<span class="pill">Put ΔOI ' + dOI(a.p_doi) + "</span>" +
      '<span style="margin-left:auto"><button class="act ghost" id="histOiToChain">查看当前期权链 ↗</button>' +
        '<button class="act ghost" id="histOiClose" style="margin-left:6px">收起</button></span>' +
      "</div>" +
      '<div class="box" style="margin-top:14px"><h3>当日持仓与结构（' + rec.date + " 存档）</h3>" +
        kv("Call / Put 一日 ΔOI", dOI(a.c_doi) + " / " + dOI(a.p_doi) + " 张", cls((a.c_doi || 0) + (a.p_doi || 0))) +
        kv("今日成交量 / 存续持仓", vol(a.vol) + " 张 / " + vol(a.oi) + " 张", "dim") +
        kv("ATM 隐含波动", isNum(a.iv_atm) ? (a.iv_atm * 100).toFixed(1) + "%" : "–", "dim") +
        kv("25Δ 偏斜 / 期限斜率",
          (f.iv_skew_25d == null ? "–" : pct(f.iv_skew_25d * 100, 1)) +
          " / " + (f.term_slope == null ? "–" : (f.term_slope * 100).toFixed(2) + " pt/30d"), "dim") +
        kv("Put/Call 比（成交 / ΔOI）",
          (f.pcr_vol == null ? "–" : f.pcr_vol.toFixed(2)) +
          " / " + (f.pcr_doi == null ? "–" : f.pcr_doi.toFixed(2)), "dim") +
        kv("做市商 Gamma 敞口（推算）", f.gex == null ? "–" : money(f.gex, a.market),
          f.gex == null ? "dim" : cls(-f.gex)) +
        kv("当日异动雷达", (rec.anomalies || []).some(function (y) { return y.id === id; })
          ? "在榜单内（点击上方异动表可看完整详情）" : "未触发异动", "dim") +
      "</div>" +
      '<div class="note" style="margin-top:10px">该日仅存档榜单排名与持仓 / 结构摘要，逐合约期权链不提供历史回放；如需查看当前期权链请点击右上角按钮。</div>' +
      "</div>";
    $("histOiToChain").onclick = function () { switchTab("chain"); openChain(a.id); };
    $("histOiClose").onclick = function () {
      S.histOiCur = null;
      box.hidden = true;
      box.innerHTML = "";
      Array.prototype.forEach.call($("histOi").querySelectorAll("tr[data-uni].on"), function (tr) {
        tr.classList.remove("on");
      });
    };
  }

  /* ----------------------------------------------------------- backtest */
  function loadV6Research() {
    return getJSON(dataURL("data/v6_research.json")).then(function (d) {
      if (!d) return;
      var v = d.production_decision && d.production_decision.variants || {};
      var LABEL = { A_v5: "A · v5 基线", B_persist_only: "B · 持续性过滤",
        C_atr_only: "C · ATR 止损", D_persist_atr: "D · 持续性+ATR" };
      var h = '<table><thead><tr><th>策略变体（生产模拟盘口径）</th><th>OOS NAV</th>' +
        '<th>交易数</th><th>胜率</th><th>盈亏比</th><th>最大回撤</th></tr></thead><tbody>';
      Object.keys(v).forEach(function (k) {
        var x = v[k] || {};
        h += "<tr><td><b>" + (LABEL[k] || k) + "</b>" +
          (k === (d.production_decision.best) ? ' <span class="pill">最优</span>' : "") + "</td>" +
          '<td class="mono ' + cls((x.nav || 100) - 100) + '">' + (x.nav == null ? "–" : x.nav.toFixed(2)) + "</td>" +
          '<td class="mono dim">' + (x.trades == null ? "–" : x.trades) + "</td>" +
          '<td class="mono">' + (x.win == null ? "–" : (x.win * 100).toFixed(1) + "%") + "</td>" +
          '<td class="mono">' + (x.pf == null ? "–" : x.pf) + "</td>" +
          '<td class="mono down">' + (x.max_dd == null ? "–" : x.max_dd + "%") + "</td></tr>";
      });
      $("v6Research").innerHTML = h + "</tbody></table>" +
        '<div class="note" style="margin-top:8px">' + (d.verdict || "") + "</div>" +
        (d.purged_baseline ? '<div class="note">v5 基线 Purged OOS 价差 ' +
          pct(d.purged_baseline.spread) + '，bootstrap 95% CI [' +
          d.purged_baseline.ci.lo + ', ' + d.purged_baseline.ci.hi + ']：' +
          d.purged_baseline.verdict + "。</div>" : "");
    }).catch(function () {
      $("v6Research").innerHTML = '<div class="empty">v6 研究数据尚未生成</div>';
    });
  }

  function loadStraddleResearch() {
    return getJSON(dataURL("data/straddle_research.json")).then(function (d) {
      if (!d) return;
      var q = d.query || {}, o = d.others || {}, m = d.matched || {};
      var rp = d.replay || {}, bg = d.by_gap || {};
      var h = '<div class="note" style="margin-bottom:8px"><b>锚点</b>：' +
        (q.name || "") + ' ' + (q.code || "") + '（' + (q.date || "") + '，现价 ' + (q.spot || "") + '）在 ' +
        (q.expiry || "") + ' 到期、行权价 ' + (q.c_strike || "") + ' 上 call 与 put <b>各新增 ' +
        (q.c_add || "") + ' 张</b>（均衡度 ' + (q.balance || "") + '）。本次放宽：<b>call/put 行权价可不同、双腿不必等量</b> — 锚点自身仍是最严格的完美对称形态。</div>';
      h += '<table><thead><tr><th>指标（放宽口径 · 其他股票）</th><th>数值</th><th>同日对照超额</th></tr></thead><tbody>';
      function row(name, ov, mv, f, clsM) {
        return "<tr><td>" + name + "</td>" +
          '<td class="mono">' + (ov == null ? "–" : f(ov)) + "</td>" +
          '<td class="mono ' + (clsM ? cls(mv || 0) : "") + '">' + (mv == null ? "–" : f(mv)) + "</td></tr>";
      }
      h += row("样本数（股票-日）", o.n, null, function (x) { return x; });
      h += row("涉及股票数", o.codes, null, function (x) { return x; });
      h += row("10日平均收益 %", o.r10_mean, m.r10_excess, function (x) { return (x > 0 ? "+" : "") + x; }, true);
      h += row("10日胜率 %", o.r10_win, null, function (x) { return x; });
      h += row("10日平均绝对涨跌 %", o.r10_abs, m.r10_abs_excess, function (x) { return x; }, true);
      h += row("波动放大", o.vol_amp_mean, m.vol_amp_excess, function (x) { return x; });
      h += "</tbody></table>";
      h += '<div class="note" style="margin-top:8px">回放 ' + (rp.sessions || "–") + ' 个交易日（' +
        (rp.date_from || "") + ' ~ ' + (rp.date_to || "") + '，共 ' + (rp.total_stock_days || "") +
        ' 个股票-日存在配对）。判定：同一到期日、现价±15% 内 call/put 双向新增，行权价可不同、双腿均衡度 ≥ ' +
        (d.definition ? d.definition["balance>="] : "") + '、每条腿 ≥ ' +
        (d.definition ? d.definition["leg>="] : "") + ' 张。</div>';
      // 按行权价差分层 —— 核心洞察
      h += '<div class="note" style="margin-top:8px"><b>按行权价差分层（同日对照超额）</b>：放宽后样本变大，但波动放大效应集中在同价跨式。</div>';
      h += '<table style="margin-top:6px"><thead><tr><th>形态</th><th>样本</th><th>股票数</th><th>10日收益超额%</th><th>|10日涨跌|超额%</th></tr></thead><tbody>';
      [["same_strike","同价跨式 (Kc=Kp)"],["near_strike","近似跨式 (价差<5%)"],["wide_strangle","宽跨式 (价差≥5%)"]].forEach(function (pair) {
        var g = bg[pair[0]]; if (!g) return;
        h += "<tr><td>" + pair[1] + '</td><td class="mono">' + g.n + '</td><td class="mono">' + g.codes +
          '</td><td class="mono ' + cls(g.r10_excess || 0) + '">' + (g.r10_excess == null ? "–" : (g.r10_excess > 0 ? "+" : "") + g.r10_excess) +
          '</td><td class="mono ' + cls(g.r10_abs_excess || 0) + '">' + (g.r10_abs_excess == null ? "–" : "+" + g.r10_abs_excess) + "</td></tr>";
      });
      h += "</tbody></table>";
      h += '<div class="note">' + (d.verdict || "") + "</div>";
      if (d.examples && d.examples.length) {
        h += '<div class="note" style="margin-top:6px"><b>历史同类案例（双腿规模最大）</b>：</div>';
        h += '<table style="margin-top:6px"><thead><tr><th>日期</th><th>股票</th><th>C/P 行权价</th><th>价差</th><th>C/P 新增</th><th>均衡度</th><th>10日收益%</th></tr></thead><tbody>';
        d.examples.slice(0, 12).forEach(function (e) {
          h += "<tr><td class='mono dim'>" + e.d + "</td><td>" + (e.name || e.code) + "</td>" +
            '<td class="mono">' + e.c_strike + '/' + e.p_strike + '</td><td class="mono">' + e.strike_gap +
            '</td><td class="mono">' + e.c_doi + '/' + e.p_doi + '</td>' +
            '<td class="mono">' + e.balance + '</td>' +
            '<td class="mono ' + cls(e.r10 || 0) + '">' + (e.r10 == null ? "–" : (e.r10 > 0 ? "+" : "") + e.r10) + "</td></tr>";
        });
        h += "</tbody></table>";
      }
      $("straddleResearch").innerHTML = h;
    }).catch(function () {
      $("straddleResearch").innerHTML = '<div class="empty">straddle 研究数据尚未生成</div>';
    });
  }

  function loadV7Research() {
    return getJSON(dataURL("data/v7_research.json")).then(function (d) {
      if (!d) return;
      var h = "";
      var sm = d.sample || {};
      h += '<div class="note" style="margin-bottom:8px"><b>' + (d.headline || "") + '</b> · 样本 ' +
        (sm.events || "–") + ' 事件 / ' + (sm.sessions || "–") +
        ' 交易日（' + (sm.date_from || "") + ' ~ ' + (sm.date_to || "") + '，' +
        (sm.stocks || "–") + ' 只股票）。' + (sm.vs_old || "") + "</div>";
      // 6 dimensions table
      h += '<table><thead><tr><th>数据维度</th><th>特征</th><th>OOS 价差</th><th>bootstrap 95%CI</th><th>结论</th></tr></thead><tbody>';
      var dims = d.dimensions || {};
      Object.keys(dims).forEach(function (dim) {
        dims[dim].forEach(function (r, i) {
          var ok = r.verdict === "PROMOTE";
          var ci = (r.ci_lo == null || r.ci_hi == null) ? "–" : ("[" + r.ci_lo + ", " + r.ci_hi + "]");
          h += "<tr><td>" + (i === 0 ? "<b>" + dim + "</b>" : "") + "</td>" +
            '<td class="dim">' + (r.label || r.key) + "</td>" +
            '<td class="mono ' + cls(r.oos || 0) + '">' + (r.oos == null ? "–" : (r.oos > 0 ? "+" : "") + r.oos) + "</td>" +
            '<td class="mono dim">' + ci + "</td>" +
            "<td>" + (ok ? '<span class="pill">入选</span>' : '<span class="dim">未通过</span>') + "</td></tr>";
        });
      });
      h += "</tbody></table>";
      // calibration walk-forward
      var c = d.calibration || {};
      h += '<div class="note" style="margin-top:8px"><b>关键发现：瓶颈在校准层，不在信号</b>。' +
        'v5 方向信号本身 OOS 有效（调整后 10 日收益 +' + (d.baseline ? d.baseline.adjusted_r10_mean : "–") +
        '%、胜率 ' + (d.baseline ? d.baseline.win : "–") + '%），但原逐 bucket 校准在样本外看涨 bucket 符号翻转。' +
        '改用全局方向价差 + 空头倾斜（落地 ' + (c.bear_tilt || c.chosen_tilt_train_only || "–") +
        'x；训练集内部 CV 选择区间 1.25–2.0 均稳健）：</div>';
      h += '<table style="margin-top:6px"><thead><tr><th>逐月 walk-forward（只用过去重训）</th><th>原 bucket 校准</th><th>稳健校准</th></tr></thead><tbody>';
      var wf = c.wf_monthly || {};
      h += "<tr><td>456 事件样本</td><td class='mono down'>" + wf.bucket_456 + "</td>" +
        "<td class='mono up'>" + wf.spread_tilt_456 + "</td></tr>";
      h += "<tr><td>1863 事件样本</td><td class='mono down'>" + wf.bucket_1863 + "</td>" +
        "<td class='mono up'>" + wf.spread_tilt_1863 + "</td></tr>";
      h += "</tbody></table>";
      h += '<div class="note">' + (c.split_robustness || "") + "。已落地到 backtest.json 的 calibration（保留 calibration_legacy 对照）。</div>";
      // path alignment
      var pa = d.path_alignment || {};
      h += '<div class="note">路径诊断：' + (pa.pct_touch_stop6 || "–") + '% 的事件盘中触及 −6% 止损、' +
        (pa.pct_touch_target8 || "–") + '% 触及 +8% 止盈，而终点胜率仅 ' + (pa.pct_endpoint_positive || "–") +
        '% —— 终点标签与生产止损路径错配，说明 MFE/MAE 标签对齐是下一步方向。</div>';
      h += '<div class="note" style="margin-top:6px"><b>结论</b>：' + (d.verdict || "") + "</div>";
      $("v7Research").innerHTML = h;
    }).catch(function () {
      $("v7Research").innerHTML = '<div class="empty">v7 研究数据尚未生成</div>';
    });
  }

  function loadBacktest() {
    loadFactorResearch();
    loadV6Research();
    loadStraddleResearch();
    loadV7Research();
    return getJSON(dataURL("data/backtest.json")).then(function (bt) {
      S.bt = bt;
      renderBt();
      renderPaper();
    }).catch(function () {
      $("btCards").innerHTML = '<div class="empty">回测数据尚未生成</div>';
      renderPaper();
    });
  }

  function loadFactorResearch() {
    return getJSON(dataURL("data/research_factors.json")).then(function (d) {
      var fs = (d && d.factors && d.factors.factors) || {};
      var keys = Object.keys(fs);
      if (!keys.length) { $("btFactors").innerHTML = '<div class="empty">因子检验数据尚未生成</div>'; return; }
      var LABEL = {
        iv_skew_25d: "25Δ 偏斜 (Put−Call IV)", term_slope: "期限结构斜率 (pt/30d)",
        pcr_vol: "Put/Call 成交比", pcr_oi: "Put/Call 持仓比",
        pcr_doi: "Put/Call ΔOI 比", pcr_oi_delta: "Δ 加权持仓 PCR",
        gex_per_oi: "做市商 Gamma / 持仓 (推算)"
      };
      var h = '<table><thead><tr><th>因子</th><th>训练期 IC</th><th>样本外 IC</th><th>样本外 n</th>' +
        '<th>样本外·低分位收益</th><th>样本外·高分位收益</th><th>样本外价差</th></tr></thead><tbody>';
      keys.forEach(function (k) {
        var f = fs[k] || {}, ts = f.test_spread || {};
        h += "<tr><td><b>" + (LABEL[k] || k) + "</b></td>" +
          '<td class="mono dim">' + (f.train_ic == null ? "–" : f.train_ic) + "</td>" +
          '<td class="mono ' + cls(f.test_ic) + '">' + (f.test_ic == null ? "–" : f.test_ic) + "</td>" +
          '<td class="mono dim">' + (f.test_n || 0) + "</td>" +
          '<td class="mono ' + cls(ts.low_mean) + '">' + (ts.low_mean == null ? "–" : pct(ts.low_mean)) + "</td>" +
          '<td class="mono ' + cls(ts.high_mean) + '">' + (ts.high_mean == null ? "–" : pct(ts.high_mean)) + "</td>" +
          '<td class="mono ' + cls(ts.spread) + '">' + (ts.spread == null ? "–" : pct(ts.spread)) + "</td></tr>";
      });
      $("btFactors").innerHTML = h + "</tbody></table>";
      if (d.incremental && d.incremental.factors) {
        var inc = d.incremental.factors, base = null, anyGain = false;
        Object.keys(inc).forEach(function (k) {
          var a0 = inc[k].a0 && inc[k].a0.test && inc[k].a0.test.spread;
          if (a0 != null) base = a0;
          ["a0.25", "a0.5", "a1.0"].forEach(function (a) {
            var v = inc[k][a] && inc[k][a].test && inc[k][a].test.spread;
            if (v != null && base != null && v > base) anyGain = true;
          });
        });
        $("factorNote").innerHTML +=
          '<div class="note" style="margin-top:8px">' +
          (anyGain
            ? "增量检验：部分因子融入 v5 信号后样本外价差改善，可进一步作为方向输入的候选。"
            : "增量检验：把以上因子按不同权重融入当前 v5 信号后，样本外多空价差均未改善。因此它们目前仅作为独立研究维度与展示指标，未进入雷达评分与方向判断——避免破坏已验证的 v5 模型。") +
          "</div>";
      }
      if (d.generated_at) $("factorNote").innerHTML += "　生成于 " + d.generated_at + "。";
    }).catch(function () {
      $("btFactors").innerHTML = '<div class="empty">因子检验数据尚未生成（需手动运行 research.py）</div>';
    });
  }

  function renderBt() {
    var bt = S.bt, sm = bt.summary || {}, b = sm.bullish || {}, s = sm.bearish || {}, base = bt.baseline || {};
    $("btCards").innerHTML = [
      card("事件样本", nf(bt.sample.events), (bt.sample.start || "") + " → " + (bt.sample.end || "")),
      card("看涨事件 · 10日平均", '<span class="' + cls(b.avg_r10) + '">' + pct(b.avg_r10) + "</span>", "胜率 " + ((b.win_r10 || 0) * 100).toFixed(0) + "% · n=" + (b.n || 0)),
      card("看跌事件 · 10日平均", '<span class="' + cls(s.avg_r10) + '">' + pct(s.avg_r10) + "</span>", "下跌占比 " + ((1 - (s.win_r10 || 0)) * 100).toFixed(0) + "% · n=" + (s.n || 0)),
      card("同期基准（样本窗口）", '<span class="' + cls((S.bt.baseline_same_window || {}).mean) + '">' + pct((S.bt.baseline_same_window || {}).mean) + "</span>",
        "上涨概率 " + (((S.bt.baseline_same_window || {}).up_rate || 0) * 100).toFixed(0) + "% · n=" + nf((S.bt.baseline_same_window || {}).n)),
      card("信号区分度", ((b.avg_r10 || 0) - (s.avg_r10 || 0)).toFixed(2) + " pct", "看涨 − 看跌 的 10 日收益差")
    ].join("");

    var rows = [["全部事件", sm.all, "all"], ["看涨", b, "bull"], ["看跌", s, "bear"],
      ["看涨 · 评分≥7", (sm["bullish|score>=7"] || null), "bull"], ["看涨 · 评分 5.5-7", (sm["bullish|5.5-7"] || null), "bull"],
      ["看跌 · 评分≥7", (sm["bearish|score>=7"] || null), "bear"], ["看跌 · 评分 5.5-7", (sm["bearish|5.5-7"] || null), "bear"]];
    var h = '<table><thead><tr><th>分组</th><th>n</th><th>t+1</th><th>t+3</th><th>t+5</th><th>t+10</th><th title="看涨组为上涨概率，看跌组为下跌概率">10日方向胜率</th><th>最大上行</th><th>最大回撤</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      var g = r[1];
      if (!g) return;
      var wr = g.win_r10 || 0;
      if (r[2] === "bear") wr = 1 - wr;
      h += "<tr><td><b>" + r[0] + "</b></td><td class=\"mono dim\">" + g.n + "</td>" +
        ["avg_r1", "avg_r3", "avg_r5", "avg_r10"].map(function (k) {
          return '<td class="mono ' + cls(g[k]) + '">' + pct(g[k]) + "</td>";
        }).join("") +
        '<td class="mono">' + (wr * 100).toFixed(0) + "%</td>" +
        '<td class="mono ' + cls(g.avg_max_up) + '">' + pct(g.avg_max_up) + "</td>" +
        '<td class="mono ' + cls(g.avg_max_dn) + '">' + pct(g.avg_max_dn) + "</td></tr>";
    });
    $("btGroups").innerHTML = h + "</tbody></table>";

    var ev = (bt.events || []).slice(0, 400);
    var eh = '<table><thead><tr><th>日期</th><th>代码 / 名称</th><th>方向</th><th>评分</th><th>相对放量</th><th>异动名义</th>' +
      "<th>t+1</th><th>t+5</th><th>t+10</th><th>10日内最大上行</th><th>10日内最大回撤</th></tr></thead><tbody>";
    ev.forEach(function (e) {
      eh += "<tr><td class=\"mono dim\">" + e.d + "</td>" +
        '<td><span class="code">' + e.code + '</span><span class="nm">' + e.name + "</span></td>" +
        "<td>" + dirBadge(e.dir) + "</td>" +
        '<td class="mono gold">' + e.score.toFixed(2) + "</td>" +
        '<td class="mono">' + (isNum(e.rvol) ? e.rvol.toFixed(1) + "×" : "–") + "</td>" +
        '<td class="mono">' + money(e.prem, "HK") + "</td>" +
        '<td class="mono ' + cls(e.r1) + '">' + pct(e.r1) + "</td>" +
        '<td class="mono ' + cls(e.r5) + '">' + pct(e.r5) + "</td>" +
        '<td class="mono ' + cls(e.r10) + '">' + pct(e.r10) + "</td>" +
        '<td class="mono ' + cls(e.max_up) + '">' + pct(e.max_up) + "</td>" +
        '<td class="mono ' + cls(e.max_dn) + '">' + pct(e.max_dn) + "</td></tr>";
    });
    $("btEvents").innerHTML = eh + "</tbody></table>";
    $("btNote").textContent = (bt.sample.note || "") +
      " 方向胜率：看涨组为上涨概率，看跌组为下跌概率，全部事件为上涨概率。" +
      " 3 年无条件基准（同批个股全部交易日）10 日平均 " + pct((bt.baseline || {}).mean) +
      "、上涨概率 " + (((bt.baseline || {}).up_rate || 0) * 100).toFixed(0) + "%。" +
      " 表中收益为绝对收益，需与同期基准对比：看涨事件 " + pct(b.avg_r10) + " vs 基准 " +
      pct((bt.baseline_same_window || {}).mean) + "。";
    renderBtCompare();
    renderBtCharts();
  }

  function renderBtCompare() {
    var bt = S.bt || {}, box = $("btCompare");
    if (!box) return;
    var cmp = bt.comparison || {};
    var h = "";
    if (cmp["new"] && cmp.old) {
      function row(name, g, cls2) {
        return '<tr><td><b class="' + (cls2 || "") + '">' + name + "</b></td>" +
          '<td class="mono dim">' + g.events + "</td>" +
          '<td class="mono ' + cls(g.avg_r10) + '">' + pct(g.avg_r10) + "</td>" +
          '<td class="mono">' + ((g.win_r10 || 0) * 100).toFixed(1) + "%</td>" +
          '<td class="mono dim">' + (g.bull_n || 0) + " / " + (g.bear_n || 0) + "</td>" +
          '<td class="mono ' + cls(g.spread) + '">' + (g.spread > 0 ? "+" : "") + g.spread.toFixed(2) + " pct</td></tr>";
      }
      h += '<div class="box"><h3>算法升级前后（同一批 HKEX 日报按时间回放）</h3>' +
        '<div class="tbl"><table><thead><tr><th>版本</th><th>事件数</th><th>10 日平均</th>' +
        '<th>10 日胜率</th><th>看涨 / 看跌事件</th><th>看涨 − 看跌</th></tr></thead><tbody>' +
        row("升级前 · 绝对名义额", cmp.old) +
        row("升级后 · 成交量 + ΔOI", cmp["new"], "gold") +
        (cmp.oi_driven ? row("其中 · OI 持仓驱动", cmp.oi_driven) : "") +
        "</tbody></table></div>" +
        '<div class="hint">v8 全量逐日回测（STEP=1，' + (bt.sample ? bt.sample.scanned_reports + ' 交易日 / ' + bt.sample.events + ' 事件' : '') + '）：港股评分权重升级为 强度35/相对放量20/名义额10/ΔOI35（强化 ΔOI 驱动），美股维持 25/16/14/45。' +
        (bt.calibration && bt.calibration.open_spread != null ? '次日开盘建仓（剥离盘后前视偏差）多空 10 日价差 <b>' + pct(bt.calibration.open_spread) + '</b>；' : '') +
        (bt.calibration && bt.calibration.alpha_spread != null ? '扣除恒生指数 Beta 后的 10 日超额 Alpha 价差 <b>' + pct(bt.calibration.alpha_spread) + '</b>。' : '') +
        '</div></div>';
    }
    var cal = (bt.calibration || {}).buckets || {};
    var baseMean = (bt.calibration || {}).base_mean || 0;
    var hit = 0, n = 0, neu = 0;
    (bt.events || []).forEach(function (e) {
      var bk = e.score >= 7 ? ">=7" : e.score >= 5.5 ? "5.5-7" : "<5.5";
      var c = cal[e.dir + "|" + bk];
      if (!c || e.r10 == null) return;
      var exp = baseMean + c.excess * 0.65;
      if (Math.abs(exp) < 0.5) { neu++; return; }
      n++;
      if ((exp > 0) === (e.r10 > 0)) hit++;
    });
    if (n) {
      h += '<div class="box" style="margin-top:14px"><h3>两周方向预测的命中率</h3>' +
        '<div class="kv"><span>方向性判断命中率（样本内）</span><span class="mono gold">' +
        (hit / n * 100).toFixed(1) + "% · n=" + n + "</span></div>" +
        '<div class="kv"><span>判为中性、不计入</span><span class="mono dim">' + neu + " 个</span></div>" +
        '<div class="hint">原始资金流是反向指标：看涨资金流之后往往跑输，因此预测模型按“方向 × 评分”分组的条件收益做了反向校准。' +
        "该命中率在同一批样本上计算，属于样本内校准，会偏乐观。</div></div>";
    }
    box.innerHTML = h;
  }

  function renderBtCharts() {
    if (!S.bt || !window.echarts || !$("btPath")) return;
    var b = (S.bt.summary || {}).bullish, s = (S.bt.summary || {}).bearish;
    if (!b && !s) return;
    var th = chartTheme();
    var x = [];
    for (var i = -5; i <= 10; i++) x.push(i > 0 ? "+" + i : String(i));
    mountChart($("btPath"), {
      backgroundColor: "transparent",
      animation: false,
      grid: { left: 46, right: 16, top: 24, bottom: 26 },
      tooltip: { trigger: "axis", backgroundColor: th.tipBg, borderColor: th.tipBorder, borderWidth: 1, textStyle: { color: th.tipText, fontSize: 11 }, extraCssText: "box-shadow:0 8px 24px rgba(16,20,24,.18);", valueFormatter: function (v) { return (v == null ? "–" : v.toFixed(2) + "%"); } },
      xAxis: { type: "category", data: x, boundaryGap: false, axisLabel: { color: th.axisText, fontSize: 10 }, axisLine: { lineStyle: { color: th.axisLine } }, axisTick: { show: false } },
      yAxis: { type: "value", axisLabel: { color: th.axisText, fontSize: 10, formatter: "{value}%" }, splitLine: { lineStyle: { color: th.splitLine } } },
      series: [
        { name: "看涨异动", type: "line", data: b ? b.path : [], smooth: true, symbol: "none", lineStyle: { color: th.up, width: 2.2 } },
        { name: "看跌异动", type: "line", data: s ? s.path : [], smooth: true, symbol: "none", lineStyle: { color: th.down, width: 2.2 } },
        { name: "零基准", type: "line", data: x.map(function () { return 0; }), symbol: "none", lineStyle: { color: th.axisText, width: 1, type: "dashed" } }
      ]
    });
    if (window.L2Cost && $("l2CostOpt") && !$("l2CostOpt").dataset.mounted) {
      var ps = (S.bt.paper && S.bt.paper.stats) || {};
      var ln = ps.long_n || 0, sn = ps.short_n || 0;
      var sw = (ln + sn) ? +(sn / (ln + sn)).toFixed(2) : 0.5;
      var simNav = (S.bt.paper && S.bt.paper.nav) || [];
      var ann = simNav.length > 1 ? +((simNav[simNav.length - 1].nav / simNav[0].nav - 1) * 100).toFixed(1) : 4.0;
      $("l2CostOpt").dataset.mounted = "1";
      window.L2Cost.mountCalculator("l2CostOpt", { market: "hk", grossAnnPct: Math.max(ann, 1), grossVolPct: 12, monthlyTurnoverPct: 100, shortWeight: sw });
    }
  }

  /* ----------------------------------------------------------- paper book */
  var PAPER_KEY = "or_paper_day";
  function todayStr() { return fmtDate(new Date()); }
  function paperDay() {
    try { return localStorage.getItem(PAPER_KEY) || ""; } catch (e) { return ""; }
  }
  function setPaperDay(d) {
    try { localStorage.setItem(PAPER_KEY, d); } catch (e) {}
  }

  function loadPaper(force) {
    var url = "data/paper.json" + (force ? "?_=" + Date.now() : (S.bust ? "?_=" + S.bust : ""));
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("paper " + r.status);
      return r.json();
    }).then(function (p) {
      S.paper = p;
      S.paperAt = new Date();
      setPaperDay(todayStr());
      renderPaper();
      renderRadar();
      return p;
    });
  }

  function addBiz(d, n) {
    var x = new Date(d + "T00:00:00");
    while (n > 0) {
      x.setDate(x.getDate() + 1);
      if (x.getDay() !== 0 && x.getDay() !== 6) n--;
    }
    return fmtDate(x);
  }

  function sideBadge(s) {
    return s === "long" ? '<span class="side long">多</span>' : '<span class="side short">空</span>';
  }

  function renderPaper() {
    var box = $("paperCards");
    if (!box) return;
    var p = S.paper;
    if (!p) {
      box.innerHTML = "";
      $("paperStamp").textContent = "尚未生成";
      $("paperPos").innerHTML = '<div class="empty">模拟盘数据缺失：下一次数据构建后自动生成</div>';
      $("paperClosed").innerHTML = "";
      $("paperNote").textContent = "";
      return;
    }
    var t = p.today || {}, st = p.stats || {};
    var base = p.start_nav || 100, nav = t.nav == null ? base : t.nav;
    var simNav = (S.bt && S.bt.paper && S.bt.paper.nav) || [];
    var simSt = (S.bt && S.bt.paper && S.bt.paper.stats) || {};
    var simRet = simNav.length ? (simNav[simNav.length - 1].nav / simNav[0].nav - 1) * 100 : null;
    var sigDays = {};
    (p.signals || []).forEach(function (x) { sigDays[x.d] = 1; });
    $("paperStamp").textContent = "账本日 " + (t.d || "–") + " · 建账 " + (p.created || "–") +
      " · 已记录 " + Object.keys(sigDays).length + " 个交易日 / " + (p.signals || []).length +
      " 条异动信号 · 更新于 " + (p.updated || "").replace("T", " ").slice(0, 16);

    box.innerHTML = [
      card("组合净值", nf(nav, 2), "今日 " + pct(t.day) + " · 起始 " + base.toFixed(2)),
      card("实盘累计收益", '<span class="' + cls(t.ret) + '">' + pct(t.ret) + "</span>",
        "自 " + (p.created || "–") + " 起 · 最大回撤 " + pct(st.max_dd)),
      card("当前持仓", (t.open || 0) + " 笔",
        "多 " + (t.long || 0) + " · 空 " + (t.short || 0) + " · 总仓位 " + (t.gross || 0) + "% · 净敞口 " + pct(t.net, 1)),
      card("已平仓", (st.trades || 0) + " 笔",
        "胜率 " + (st.win == null ? "–" : (st.win * 100).toFixed(0) + "%") +
        " · 盈亏比 " + (st.pf == null ? "–" : st.pf)),
      card("历史回放（滚动样本外）", '<span class="' + cls(simRet) + '">' + pct(simRet) + "</span>",
        simSt.trades ? simSt.trades + " 笔 · 最大回撤 " + pct(simSt.max_dd) : "同一规则在回测样本上的表现")
    ].join("");

    var pos = (p.positions || []).slice().sort(function (a, b) { return (b.w || 0) - (a.w || 0); });
    if (!pos.length) {
      $("paperPos").innerHTML = '<h4 class="sub4">当前持仓</h4>' +
        '<div class="empty">当前空仓，等待下一次异动信号</div>';
    } else {
      var h = '<h4 class="sub4">当前持仓 · ' + pos.length + " 笔</h4>" +
        '<div class="tbl"><table><thead><tr><th>代码 / 名称</th><th>方向</th><th>权重</th>' +
        "<th>建仓价</th><th>最新价</th><th>浮动盈亏</th><th>持有</th>" +
        '<th title="信号分桶的校准 10 日超额收益，决定方向与权重">预期边际</th><th>退出计划</th>' +
        "</tr></thead><tbody>";
      pos.forEach(function (x) {
        h += "<tr>" +
          '<td><span class="code">' + x.code + '</span><span class="nm">' + x.name + "</span></td>" +
          "<td>" + sideBadge(x.side) + "</td>" +
          '<td class="mono">' + ((x.w || 0) * 100).toFixed(1) + "%</td>" +
          '<td class="mono">' + nf(x.entry, 2) + "</td>" +
          '<td class="mono">' + nf(x.last, 2) + "</td>" +
          '<td class="mono ' + cls(x.ret) + '">' + pct((x.ret || 0) * 100) + "</td>" +
          '<td class="mono dim">' + (x.days || 0) + "d</td>" +
          '<td class="mono ' + cls(x.edge) + '">' + pct(x.edge) + "</td>" +
          '<td class="dim" style="font-size:11px">止盈 +8% / 止损 −6% / 到期 ' +
          addBiz(x.open, 10).slice(5) + "</td></tr>";
      });
      $("paperPos").innerHTML = h + "</tbody></table></div>";
    }

    var cl = (p.closed || []).slice(-14).reverse();
    if (!cl.length) {
      $("paperClosed").innerHTML = "";
    } else {
      var c = '<h4 class="sub4">最近平仓</h4><div class="tbl"><table><thead><tr>' +
        "<th>平仓日</th><th>代码 / 名称</th><th>方向</th><th>权重</th><th>收益</th>" +
        "<th>持有</th><th>原因</th></tr></thead><tbody>";
      cl.forEach(function (x) {
        c += '<tr><td class="mono dim">' + (x.exit || "").slice(5) + "</td>" +
          '<td><span class="code">' + x.code + '</span><span class="nm">' + x.name + "</span></td>" +
          "<td>" + sideBadge(x.side) + "</td>" +
          '<td class="mono">' + ((x.w || 0) * 100).toFixed(1) + "%</td>" +
          '<td class="mono ' + cls(x.ret) + '">' + pct((x.ret || 0) * 100) + "</td>" +
          '<td class="mono dim">' + (x.days || 0) + "d</td>" +
          '<td class="dim" style="font-size:11px">' + (x.why || "") + "</td></tr>";
      });
      $("paperClosed").innerHTML = c + "</tbody></table></div>";
    }

    $("paperNote").innerHTML =
      "<b>方向与门槛</b>：仅核心信号（评分 ≥6.0 或 OI 驱动）参与交易；取校准 10 日超额收益决定多空，|超额| < 0.45%（美股 < 0.25%）不入场；" +
      "港股按 65% 收缩，美股无本地期权链历史，沿用港股分桶再打 55% 折扣。" +
      "<b>权重</b>：conviction = |超额| ×（0.55 + 0.45 × min(放量倍数,5)/5），每日总仓位 24%，" +
      "双边各半、单边日 ≤12%，单名 ≤8% 且不超过该侧预算的一半，单组 ≤16%。" +
      "<b>卖出</b>：止损 −6%、止盈 +8%、浮盈 5% 后回撤 3% 移动止盈、持有满 10 个交易日、或出现反向信号。" +
      "成本按港股往返 35bp、美股 12bp 扣除。<br>" +
      "口径：按标的现股计（不含期权杠杆与时间价值），净值 = 起始净值 ×（1 + Σ 权重 × 累计收益），" +
      "权重以建账资金为基准、不做复利再投资；每天只在数据更新后的第一次构建记一笔，重复构建不会重复开仓。" +
      (S.bt && S.bt.calibration && S.bt.calibration.bear_r10 != null ? "样本内看涨资金流之后平均 10 日收益 " + pct(S.bt.calibration.bear_r10) + "（多空价差 " + pct(S.bt.calibration.direction_spread) + "），因此空头腿权重更高，净敞口偏负属正常。" : "样本内看涨资金流之后往往跑输，空头腿权重更高属正常。") +
      "历史回放采用严格滚动样本外（Walk-Forward OOS）：每日仅用 15 日前已到期结算的历史事件重算方向价差，并过滤评分 <6.0 的非 OI 驱动弱信号。<br>" +
      "本账本由每日数据构建推进，不随页面实时抓取变化。";

    renderPaperChart();
  }

  function renderPaperChart() {
    var el = $("paperChart");
    if (!el || !window.echarts || !S.paper) return;
    var sim = (S.bt && S.bt.paper && S.bt.paper.nav) || [];
    var live = S.paper.nav || [];
    var base = S.paper.start_nav || 100;
    var simLast = sim.length ? sim[sim.length - 1].nav : base;
    var seen = {};
    sim.forEach(function (x) { seen[x.d] = 1; });
    var lv = live.filter(function (x) { return !seen[x.d]; });
    var dates = sim.map(function (x) { return x.d; }).concat(lv.map(function (x) { return x.d; }));
    if (!dates.length) { el.innerHTML = ""; return; }
    var dSim = sim.map(function (x) { return +x.nav.toFixed(2); });
    var dLive = dates.map(function (d, i) {
      if (sim.length && lv.length && i === sim.length - 1) return +simLast.toFixed(2); // bridge anchor
      var j = i - sim.length;
      if (j < 0) return null;
      return +(simLast * (lv[j].nav / base)).toFixed(2);
    });
    var th = chartTheme();

    mountChart(el, {
      backgroundColor: "transparent",
      animation: false,
      grid: { left: 46, right: 50, top: 18, bottom: 26 },
      tooltip: {
        trigger: "axis", backgroundColor: th.tipBg, borderColor: th.tipBorder, borderWidth: 1,
        textStyle: { color: th.tipText, fontSize: 11 },
        extraCssText: "box-shadow:0 8px 24px rgba(16,20,24,.18);",
        valueFormatter: function (v) { return v == null ? "–" : Number(v).toFixed(2); }
      },
      xAxis: {
        type: "category", data: dates, boundaryGap: false,
        axisLabel: { color: th.axisText, fontSize: 10, formatter: function (v) { return v.slice(5); } },
        axisLine: { lineStyle: { color: th.axisLine } }, axisTick: { show: false }
      },
      yAxis: { type: "value", scale: true, axisLabel: { color: th.axisText, fontSize: 10 },
        splitLine: { lineStyle: { color: th.splitLine } } },
      series: [
        { name: "历史回放", type: "line", data: dSim, symbol: "none",
          lineStyle: { color: th.axisText, width: 1.6, type: "dashed" },
          markLine: { silent: true, symbol: "none",
            lineStyle: { color: th.axisLine, width: 1, type: "dotted" },
            label: { show: false }, data: [{ yAxis: 100 }] } },
        { name: "实盘模拟", type: "line", data: dLive, symbol: "none",
          lineStyle: { color: th.priceLine, width: 2.4 },
          areaStyle: { color: th.priceArea },
          endLabel: { show: true, color: th.priceLine, fontSize: 11, fontWeight: 600,
            formatter: function (o) { return o.value == null ? "" : Number(o.value).toFixed(1); } } }
      ]
    });
  }

  /* -------------------------------------------------------------- about */
  function renderAbout() {
    var hk = S.uni.filter(function (x) { return x.market === "HK" && x.kind === "stock"; });
    var hkIdx = S.uni.filter(function (x) { return x.market === "HK" && x.kind === "index"; });
    var cn = S.uni.filter(function (x) { return x.group === "cn" && x.market === "US"; });
    var ndx = S.uni.filter(function (x) { return x.group === "ndx"; });
    var spx = S.uni.filter(function (x) { return x.group === "spx"; });
    var usIdx = S.uni.filter(function (x) { return x.market === "US" && x.kind === "index"; });
    $("aboutUniverse").innerHTML =
      kv("第一组 · 中国资产", hk.length + " 个港股个股期权 + " + cn.length + " 个中概/香港 ADR（合计 " + (hk.length + cn.length) + "）") +
      kv("第二组 · 纳斯达克100", ndx.length + " 个成分股期权（与第一组按同一套异动规则独立排序）") +
      kv("指数期权", hkIdx.map(function (x) { return x.code; }).join(" / ") + " ｜ " +
         usIdx.map(function (x) { return x.code; }).join(" / ")) +
      kv("期权链查询范围", "港股 " + (hk.length + hkIdx.length) + " 个 · 美股 " + (cn.length + ndx.length + spx.length + usIdx.length) + " 个（含仅用于查询的美股大市值个股 " + spx.length + " 个）") +
      kv("每日异动数量", "每组各保留评分最高的 3–5 个（评分门槛 4.8 / 10，不足 3 个时按排名补足）") +
      kv("多空模拟盘", "自 2026-12-02 起逐日记录，按校准方向建仓、每日第一次更新时结算；规则与净值见“历史回测”页") +
      kv("合约乘数", "港股个股取港交所公布值（如腾讯 100 股/张、阿里 500 股/张）；港股指数 HK$50/点（小型恒指 HK$10/点）；美股 100 股/张") +
      '<div class="note">标的清单每日随数据重建：港股来自港交所“可交易股票期权类别”表与当日日报中的实际类别；美股来自 Nasdaq 中概/香港 ADR 筛选器（市值 ≥ 5 亿美元）、纳斯达克100 成分股清单、以及市值最大的美股（仅用于期权链查询，不参与异动排名）。</div>';

    if ($("aboutLive")) {
      var px = (window.LIVE && LIVE.getProxy()) || "";
      $("aboutLive").innerHTML =
        kv("港股期权链", "港交所每日衍生品报告（dqe / hsio / hhio / htio / mhio 的 zip），浏览器直接下载并解压，覆盖全部期权类别与四个指数期权") +
        kv("美股期权链", "Nasdaq 公开期权链接口，逐张合约的最新价、买卖价、成交量、未平仓量；IV 由中间价用 Black-Scholes 反解") +
        kv("美股 ΔOI 持仓档案", "Nasdaq 只发布未平仓量水平、不发布日变动。服务端逐交易日保存全链 OI 快照（data/oi_history.json.gz），ΔOI = 当日水平 − 档案中上一交易日水平；快照按日期存档，可回放任意交易日。详情面板“每日 ΔOI 变化”来自该档案") +
        kv("行情", "腾讯财经实时报价（港股与美股现价、涨跌幅），允许跨域，浏览器直连") +
        kv("跨域通道", "港交所与 Nasdaq 均不允许浏览器跨域。默认由服务端每小时直连抓取并发布；浏览器实时抓取为可选增强，需自备代理") +
        '<div class="note">数据更新以服务端为准：GitHub Actions 每小时直连港交所与 Nasdaq 抓取最新报告，用与页面相同的规则重建并发布 data/*.json。' +
        "点击右上角“更新数据”会带缓存破坏参数重新拉取服务端最新发布的数据，通常几秒内完成，无需依赖公共代理。" +
        "若配置了自定义代理，页面会先在浏览器里现抓现算，失败时自动回退到最新快照，不会报代理错误。</div>" +
        '<div class="pxrow"><label>自定义代理（可选，形如 https://your-worker.example.com/?url={url}）</label>' +
        '<input type="text" id="proxyInput" placeholder="留空则使用内置代理列表" value="' + px + '">' +
        '<button class="act" id="proxySave">保存并测试</button><span id="proxyMsg" class="hint"></span></div>' +
        '<details class="wcode"><summary>公共代理不可用时：部署一个自己的转发（免费，约 1 分钟）</summary>' +
        '<div class="note">在 <a href="https://dash.cloudflare.com/?to=/:account/workers-and-pages" target="_blank" rel="noopener">Cloudflare Workers</a> ' +
        "新建一个 Worker，粘贴下面的代码，把生成的地址（形如 https://xxx.workers.dev/）填进上面的输入框即可。它只做一件事：替你取回目标地址并补上跨域头。</div>" +
        '<pre id="workerCode">' + [
          'export default {',
          '  async fetch(req) {',
          '    const target = new URL(req.url).searchParams.get("url");',
          '    if (!target) return new Response("missing url", { status: 400 });',
          '    const r = await fetch(target, {',
          '      headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36",',
          '                 "accept": "application/json, text/plain, */*" }',
          '    });',
          '    const h = new Headers(r.headers);',
          '    h.set("access-control-allow-origin", "*");',
          '    return new Response(r.body, { status: r.status, headers: h });',
          '  }',
          '};'
        ].join("\n") + '</pre>' +
        '<button class="act ghost" id="workerCopy">复制代码</button></details>';
      $("workerCopy").onclick = function () {
        var t = $("workerCode").textContent;
        var done = function () { $("workerCopy").textContent = "已复制"; setTimeout(function () { $("workerCopy").textContent = "复制代码"; }, 1800); };
        if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, done);
        else done();
      };
      $("proxySave").onclick = function () {
        var v = $("proxyInput").value.trim();
        LIVE.setProxy(v);
        $("proxyMsg").textContent = "测试中…";
        LIVE.probe().then(function (r) {
          $("proxyMsg").textContent = "港交所 " + (r.hkex.ok ? "通" : "不通") +
            " · Nasdaq " + (r.nasdaq.ok ? "通" : "不通") + (r.route ? " · 通道 " + r.route : "");
        });
      };
    }

    var m = S.meta || {};
    $("aboutTiming").innerHTML =
      kv("更新方式", "服务端每小时自动抓取发布；点“更新数据”即时拉取服务端最新版。可选：配置自定义代理后在浏览器里实时现抓") +
      kv("港股期权数据日期", (m.hk_trade_date || "–") + (m.live ? (m.hk_live ? "　（本次实时抓取）" : "　（快照）") : "")) +
      kv("美股期权数据日期", (m.us_trade_date || "–") + (m.live ? (m.us_live ? "　（本次实时抓取）" : "　（快照）") : "")) +
      (m.live ? kv("抓取时间", m.live_at + "　耗时 " + Math.round((m.fetch_ms || 0) / 1000) + "s" +
        (m.route ? "　通道 " + m.route : "")) : "") +
      '<div class="note">美股期权成交量与未平仓量由 OCC 在收盘后清算，次日早晨才对外发布，Nasdaq 等公开源通常在美东时间清晨（北京时间 20:00 前后）完成刷新，' +
      "个别日子会延后；港交所每日衍生品报告在收盘后约 21:00（香港时间）发布。因此“今天点更新”拿到的是最近一份已发布的报告，" +
      "页头标注的日期就是那份报告的日期，与仓库最后一次构建无关。</div>" +
      '<div class="note" style="margin-top:10px">多空模拟盘仍由每日数据构建推进（不随页面实时抓取变化），' +
      "因为建仓与结算需要落盘到 <code>data/paper.json</code>；雷达、期权链查询与价格图表则是实时的。</div>";
  }

  function renderAboutMethod() { /* filled by renderAbout on demand */ }

  document.addEventListener("DOMContentLoaded", function () {
    init();
    // method text is static
    var m = $("aboutMethod");
    if (m) m.innerHTML =
      kvp("到期日过滤", "≤2 日到期的合约直接剔除（到期日附近的成交多为指派、平仓与做市对冲，没有方向含义）；3–4 日权重 0.45，5–7 日 0.75，8 日以上 1.0。深度价内（偏离现价 >12%）视为替代持股，权重再乘 0.55") +
      kvp("单张合约评分", "换手率 log2（2.2×，成交量 ÷ max(持仓量, 1% 基准量)）、标的相对放量（1.6×）、名义额 log10（0.9×，仅作辅助）、价外 3%–20%（+0.45）、IV 高于 ATM 20% 以上（最多 +0.8）。两市均计 ΔOI：新开仓按占自身持仓 / 基准量计分（最多 +1.5），平仓减仓同样计分（最多 +1.05，方向与加仓相反）。并对“换手率<0.3 且无新增持仓”的旧仓对倒扣除 0.7") +
      kvp("当日持仓变动（ΔOI）", "港股用港交所每日报告逐合约的 CHANGE IN OI（= 当日未平仓 − 前一交易日未平仓，港交所直接给出）。Nasdaq 只发布 OI 水平、不给逐合约变动，故美股 ΔOI 由本页保存的“上一交易日 OI 快照”（data/oihist.json）逐合约相减得到。加仓与减仓都计分；ΔOI 相对基准足够大时，即使成交量清淡也能入选，标记为“持仓驱动”。无前一交易日快照的标的 ΔOI 记为 0") +
      kvp("标的异动评分（0–10）", "分市场训练权重：港股 强度35% / 相对放量20% / 名义额10% / ΔOI35%（v8 强化 ΔOI 权重）（前 5 张合约平均分 / 3.2；log2(放量倍数)/3；log10/2.5；gross |ΔOI| ÷ 总 OI，10% 即饱和）——walk-forward 网格搜索显示港股的成交量/换手比 ΔOI 更可预测。美股因无历史期权链仍用 v4：25/16/14/45。ΔOI 足够大（占基准≥0.45 且新仓≥4000 张）可豁免相对放量 / 名义额门槛") +
      kvp("相对放量的基准", "该标的过去 20 个交易日的全链期权成交量中位数。港股基准由港交所日报按时间回放生成；美股无公开历史链，自上而累积，不足 20 日时用“持仓量 × 2%”作为先验，并随每日快照逐步替换") +
      kvp("入选规则", "至少 2 张强合约（评分≥2），且满足“≥3 张”或“2 张 + 相对放量≥3.5×”；相对放量≥1.8×，或名义额≥2500 万美元且放量≥1.2×；异动名义额≥80 万港元 / 15 万美元；再按评分取前 5 名、门槛 4.8 分") +
      kvp("为什么旧版会漏掉小盘股", "旧版要求单张合约名义额≥25 万美元、标的当日≥50 万美元。TIGR 这类 4 美元股价、7.8 亿美元市值的标的，全链名义额通常只有几十万美元，单张合约要 4000 张以上才够 25 万美元——散户式的分散放量永远过不了门槛，而大盘股的日常大额成交却长期霸榜") +
      kvp("方向（资金流）", "100% 来自 ΔOI 多空偏斜（新开 call 减新开 put；walk-forward 显示纯 ΔOI 方向最优），只统计过滤后的合约（≥3 日到期、非深度价内）；净偏向超过 12% 才判定方向，否则记为混合。无足够新仓时以权利金流向为准") +
      kvp("两周预测（v7 统一算法）", "期权资金流是反向指标：call-heavy 之后往往跑输，所以预测方向=资金流的反向。雷达“方向”列与“两周判断”由同一套 v7 校准（全局方向价差 + 1.5× 空头倾斜）生成，始终一致；当日原始资金流单独列在详情的“当日资金流向”中，标注为反向指标，与预测方向故意相反。概率为该方向的命中率估计（由校准边际映射）。v7 用全局方向价差替代旧的逐桶校准（旧法在样本外 bullish 桶符号翻转），避免“方向看涨、两周中性”这类矛盾。波动区间用 20 日 ATR × √10 并以 IV 溢价修正") +
      kvp("关键价位", "Max Pain 为最近到期日使期权买方总赔付最小的行权价；Gamma 墙为最近到期日未平仓量最大的行权价") +
      '<div class="note">评分与概率是横截面排序工具，不是收益率保证。历史校准见“历史回测”页。</div>';

    var s = $("aboutSrc");
    if (s) s.innerHTML =
      kv("港股期权", "港交所每日衍生品报告 dqeYYMMDD.zip（股票期权，含逐张合约成交价、成交量、未平仓量、OI 变化、IV）") +
      kv("美股期权", "Nasdaq 公开期权链接口，逐张合约的最新价、买卖价、成交量、未平仓量；IV 由中间价用 Black-Scholes 反解；ΔOI 由上一交易日 OI 快照逐合约相减得到") +
      kv("行情", "腾讯财经实时报价与日线（港股 / 美股，前复权，允许跨域直连）") +
      kv("合约乘数", "港交所《可交易股票期权类别》官方表") +
      kv("实时抓取", "live.js：浏览器端下载港交所日报（zip 本地解压）与 Nasdaq 期权链，用与构建脚本相同的规则重新打分；港交所与 Nasdaq 不允许跨域，故经公共 CORS 代理转发") +
      kv("IV / 偏斜 / PCR / Gamma", "ivfactors.js 从每条期权链自身合约推算：25Δ 偏斜（Put IV−Call IV）、ATM IV 期限结构、Put/Call 比（成交 / 持仓 / ΔOI / Δ 加权）、做市商 Gamma 敞口（Σ 符号×Γ×OI×乘数×现价）。IV 曲面为到期×价内比热力图。港股可跨归档回放，美股为当日快照") +
      '<div class="note">做市商 Gamma 敞口采用行业常用近似假设（做市商空 Call、多 Put），是基于公开期权链的推算值，非真实持仓披露。因子样本外检验与增量检验见“历史回测”页；它们目前仅作研究维度与展示，未进入雷达评分。构建产物（data/*.json）是页面打开时的初始快照；点“更新数据”后全部由浏览器现抓现算。页面为纯前端，无第三方脚本与追踪。</div>';
  });

})();
