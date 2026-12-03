/* ============================================================================
 * technical/rank.js — 得分排名页
 *
 * 数据来自 scores.json（构建时算好、随仓库提交）。页面本身不做任何计算：
 * 只负责排序、筛选、渲染。点「刷新行情」会重新 fetch 一次 scores.json，
 * 并绕过 HTTP 缓存；如果部署环境没有重新生成，这里会明确告诉用户。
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
    sort: "comp",
    dir: -1,
    filter: "all",
    mvFloor: 300,
    stale: null
  };

  var KEY = "hktech.rank.v1";

  // ------------------------------------------------------------------- 列定义
  // k=字段名，t=表头，s=可排序，w=列宽样式
  var COLS = [
    { k: "_rk", t: "#" },
    { k: "code", t: "代码" },
    { k: "name", t: "名称" },
    { k: "mv", t: "市值<br><span style='font-weight:400'>亿港元</span>", s: true, num: true },
    { k: "close", t: "收盘", num: true },
    { k: "chg_pct", t: "日涨跌", s: true, num: true },
    { k: "ret_YTD", t: "YTD", s: true, num: true },
    { k: "from_52h", t: "距52周高", s: true, num: true },
    { k: "rsi", t: "RSI", s: true, num: true },
    { k: "adx", t: "ADX", s: true, num: true },
    { k: "ma20_dist", t: "MA20", s: true, num: true },
    { k: "ma60_dist", t: "MA60", s: true, num: true },
    { k: "comp", t: "评分", s: true, num: true },
    { k: "rank_pct", t: "分位", s: true, num: true },
    { k: "state", t: "状态", s: true, num: true },
    { k: "chip_profit", t: "获利盘", s: true, num: true },
    { k: "sharpe_hold", t: "Sharpe<br><span style='font-weight:400'>多·2025→</span>", s: true, num: true },
    { k: "sharpe_ls_hold", t: "Sharpe<br><span style='font-weight:400'>空·2025→</span>", s: true, num: true },
    { k: "sharpe_is", t: "Sharpe<br><span style='font-weight:400'>多·IS</span>", s: true, num: true },
    { k: "sharpe_ls_is", t: "Sharpe<br><span style='font-weight:400'>空·IS</span>", s: true, num: true },
    { k: "ic_hold", t: "IC<br><span style='font-weight:400'>5·2025→</span>", s: true, num: true },
    { k: "last_date", t: "行情日", num: true }
  ];

  // ------------------------------------------------------------------ 排序值
  function val(r, k) {
    if (k === "state") {                       // 状态按强弱给分，便于排序
      var m = { "多头": 2, "偏多": 1, "中性": 0, "偏空": -1, "空头": -2 };
      return m[r.state] != null ? m[r.state] : null;
    }
    if (k === "name") return r.name || "";
    if (k === "code") return r.code || "";
    if (k === "mv") return N(r.mv) ? r.mv : null;
    if (k === "last_date") return r.last_date || "";
    return N(r[k]) ? r[k] : null;
  }

  function stateTag(st) {
    if (!st) return '<span class="tag neu">—</span>';
    var k = /多/.test(st) ? "buy" : /空/.test(st) ? "sell" : "neu";
    return '<span class="tag ' + k + '">' + st + "</span>";
  }

  // ------------------------------------------------------------------ 筛选
  function passes(r) {
    if (N(r.mv) && r.mv < S.mvFloor) return false;
    var f = S.filter;
    if (f === "all") return true;
    var st = r.state || "";
    if (f === "buy") return st === "偏多" || st === "多头";
    if (f === "sell") return st === "偏空" || st === "空头";
    if (f === "mid") return st === "中性" || st === "";
    return true;
  }

  // ------------------------------------------------------------------ 渲染
  function renderKpis(rows) {
    var n = rows.length;
    var multi = rows.filter(function (r) { return r.state === "多头" || r.state === "偏多"; }).length;
    var short = rows.filter(function (r) { return r.state === "空头" || r.state === "偏空"; }).length;
    var comps = rows.map(function (r) { return r.comp; }).filter(N);
    var avg = comps.length ? comps.reduce(function (a, b) { return a + b; }, 0) / comps.length : null;
    var pos = comps.filter(function (x) { return x > 0; }).length;
    var hi = rows.slice().sort(function (a, b) { return (b.mv || 0) - (a.mv || 0); })[0];
    var sh = rows.map(function (r) { return r.sharpe_hold; }).filter(N);
    var shAvg = sh.length ? sh.reduce(function (a, b) { return a + b; }, 0) / sh.length : null;

    // 最弱评分 / 最空情绪（当前筛选后）
    var worst = rows.slice().sort(function (a, b) {
      return (a.comp == null ? 9 : a.comp) - (b.comp == null ? 9 : b.comp);
    })[0];

    var cards = [
      ["样本", n + " 只", "市值 ≥ " + S.mvFloor + " 亿"],
      ["偏多以上", multi + " 只", "占 " + (n ? Math.round(multi / n * 100) : 0) + "%"],
      ["偏空以下", short + " 只", "占 " + (n ? Math.round(short / n * 100) : 0) + "%"],
      ["平均评分", (avg == null ? "—" : (avg > 0 ? "+" : "") + avg.toFixed(3)),
        (comps.length ? pos + "/" + comps.length + " 只为正" : "—")],
      ["Sharpe 多·2025→ 均值", fmt(shAvg, 2), sh.length + " 只可算"],
      ["最弱评分", worst && N(worst.comp) ? worst.comp.toFixed(2) : "—",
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
    var comps = rows.map(function (r) { return r.comp; }).filter(N);
    var avgComp = avg(comps);
    var multi = rows.filter(function (r) { return r.state === "多头" || r.state === "偏多"; }).length;
    var short = rows.filter(function (r) { return r.state === "空头" || r.state === "偏空"; }).length;
    var sh = rows.map(function (r) { return r.sharpe_hold; }).filter(N);
    var ytd = rows.map(function (r) { return r.ret_YTD; }).filter(N);
    var avgSh = avg(sh), avgYtd = avg(ytd);

    // 板块聚合
    var groups = {};
    rows.forEach(function (r) {
      var sec = r.sector || "其他";
      if (!groups[sec]) groups[sec] = [];
      groups[sec].push(r);
    });
    var secs = Object.keys(groups).map(function (sec) {
      var g = groups[sec];
      var cps = g.map(function (r) { return r.comp; }).filter(N);
      var shs = g.map(function (r) { return r.sharpe_hold; }).filter(N);
      var ytds = g.map(function (r) { return r.ret_YTD; }).filter(N);
      var mu = g.filter(function (r) { return r.state === "多头" || r.state === "偏多"; }).length;
      return {
        name: sec, n: g.length,
        avg: avg(cps), bull: mu / g.length,
        sharpe: avg(shs), ytd: avg(ytds)
      };
    }).filter(function (s) { return s.n >= 3; })
      .sort(function (a, b) { return (b.avg || -9) - (a.avg || -9); });

    var txt = "样本共 <b>" + n + "</b> 只市值 ≥ " + S.mvFloor + " 亿港元的港股。" +
      "当前平均评分 <b>" + (avgComp == null ? "—" : (avgComp > 0 ? "+" : "") + avgComp.toFixed(3)) + "</b>，" +
      "偏多以上 <b>" + multi + "</b> 只（" + (n ? Math.round(multi / n * 100) : 0) + "%），" +
      "偏空以下 <b>" + short + "</b> 只（" + (n ? Math.round(short / n * 100) : 0) + "%）。" +
      "2025 以来策略 Sharpe 均值 <b>" + fmt(avgSh, 2) + "</b>，YTD 均值 <b>" + pctf(avgYtd, 1) + "</b>。";
    $("summarytxt").innerHTML = txt;

    // 投资建议
    var advice = "";
    var best = secs.length ? secs[0] : null;
    var worstSec = secs.length ? secs[secs.length - 1] : null;
    if (n === 0) {
      advice = "当前筛选无标的，建议放宽条件。";
    } else if (avgComp > 0.10 && pctPos(comps) > 0.5) {
      advice = "<b>整体偏多。</b>技术面多头占优，可关注评分靠前、Sharpe·2025→ 为正的个股；高 RSI/高获利盘标的注意分批。";
    } else if (avgComp < -0.05 || short > multi) {
      advice = "<b>整体偏空/谨慎。</b>空头信号占优，建议控制仓位、以防御性板块为主，等待评分转强后再加仓。";
    } else {
      advice = "<b>结构分化。</b>多空力量均衡，建议按板块择优：关注评分高、Sharpe·2025→ 为正的龙头；回避最弱评分板块。";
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
    $("sectable").innerHTML = "<thead><tr><th>板块</th><th>只数</th><th>平均评分</th><th>偏多占比</th><th>Sharpe 多·25→</th><th>YTD</th></tr></thead><tbody>" +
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
        "当前筛选条件下没有标的。试试把市值门槛调回 ≥300 亿，或切到「全部」。</td></tr></tbody>";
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

    var maxAbs = 0.001;
    rows.forEach(function (r) { if (N(r.comp)) maxAbs = Math.max(maxAbs, Math.abs(r.comp)); });

    var body = rows.map(function (r, i) {
      var barW = N(r.comp) ? Math.abs(r.comp) / maxAbs * 100 : 0;
      var bar = N(r.comp) && r.comp !== 0
        ? '<span class="bar"><i class="' + (r.comp < 0 ? "neg" : "") + '" style="' +
          (r.comp < 0 ? "right:50%;width:" + (barW / 2) + "%" : "left:50%;width:" + (barW / 2) + "%") +
          '"></i></span>'
        : "";
      return '<tr data-code="' + r.code + '"' + (r.state === "多头" || r.state === "偏多" ? ' class="top"' : "") + ">" +
        '<td class="rk">' + (i + 1) + "</td>" +
        '<td class="cd">' + r.code +
          '<a class="rd" href="./index.html?c=' + r.code + '" title="在实时分析页重算这只" onclick="event.stopPropagation()">↗</a></td>' +
        '<td class="nm" title="' + (r.name || "") + '">' + (r.name || "—") + "</td>" +
        '<td class="num">' + fmt(r.mv, 0) + "</td>" +
        '<td class="num">' + fmt(r.close, 2) + "</td>" +
        '<td class="num ' + cls(r.chg_pct) + '">' + pctf(r.chg_pct, 2) + "</td>" +
        '<td class="num ' + cls(r.ret_YTD) + '">' + pctf(r.ret_YTD, 1) + "</td>" +
        '<td class="num ' + cls(r.from_52h) + '">' + pctf(r.from_52h, 1) + "</td>" +
        '<td class="num">' + fmt(r.rsi, 1) + "</td>" +
        '<td class="num">' + fmt(r.adx, 1) + "</td>" +
        '<td class="num ' + cls(r.ma20_dist) + '">' + pctf(r.ma20_dist, 1) + "</td>" +
        '<td class="num ' + cls(r.ma60_dist) + '">' + pctf(r.ma60_dist, 1) + "</td>" +
        '<td class="num comp ' + cls(r.comp) + '">' + bar +
          (N(r.comp) ? (r.comp > 0 ? "+" : "") + r.comp.toFixed(2) : "—") + "</td>" +
        '<td class="num">' + (N(r.rank_pct) ? r.rank_pct.toFixed(1) : "—") + "</td>" +
        "<td>" + stateTag(r.state) + "</td>" +
        '<td class="num ' + (N(r.chip_profit) ? (r.chip_profit > 50 ? "up" : "down") : "") + '">' +
          (N(r.chip_profit) ? Math.round(r.chip_profit) + "%" : "—") + "</td>" +
        '<td class="num ' + cls(r.sharpe_hold) + '">' + fmt(r.sharpe_hold, 2) + "</td>" +
        '<td class="num ' + cls(r.sharpe_ls_hold) + '">' + fmt(r.sharpe_ls_hold, 2) + "</td>" +
        '<td class="num ' + cls(r.sharpe_is) + '">' + fmt(r.sharpe_is, 2) + "</td>" +
        '<td class="num ' + cls(r.sharpe_ls_is) + '">' + fmt(r.sharpe_ls_is, 2) + "</td>" +
        '<td class="num ' + cls(r.ic_hold) + '">' + fmt(r.ic_hold, 3) + "</td>" +
        '<td class="num" style="color:var(--dim);font-size:11px">' + (r.last_date || "—") + "</td>" +
        "</tr>";
    }).join("");

    tb.innerHTML = head + "<tbody>" + body + "</tbody>";

    // 表头点击排序
    Array.prototype.forEach.call(tb.querySelectorAll("th.s"), function (th) {
      th.onclick = function () {
        var k = th.dataset.k;
        if (S.sort === k) S.dir = -S.dir;
        else { S.sort = k; S.dir = (k === "rsi" || k === "from_52h" || k === "code" || k === "name") ? 1 : -1; }
        save();
        renderTable();
      };
    });
  }

  function renderBar() {
    Array.prototype.forEach.call(document.querySelectorAll("#ctrls .tab"), function (b) {
      if (b.dataset.sort) b.classList.toggle("on", b.dataset.sort === S.sort);
      if (b.dataset.filter) b.classList.toggle("on", b.dataset.filter === S.filter);
      if (b.dataset.mvf) b.classList.toggle("on", +b.dataset.mvf === S.mvFloor);
    });
  }

  function renderAll() {
    var rows = S.rows.filter(passes);
    renderBar();
    renderTable();
    renderKpis(rows);
    renderSummary(rows);
  }

  // ------------------------------------------------------------------ 存储
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        sort: S.sort, dir: S.dir, filter: S.filter, mvFloor: S.mvFloor
      }));
    } catch (e) { /* 忽略 */ }
  }
  function load() {
    try {
      var st = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!st) return;
      if (st.sort) S.sort = st.sort;
      if (st.dir) S.dir = st.dir;
      if (st.filter) S.filter = st.filter;
      if (st.mvFloor) S.mvFloor = st.mvFloor;
    } catch (e) { /* 忽略 */ }
  }

  // ------------------------------------------------------------------ 载入
  function setStatus(txt) { $("asof").innerHTML = txt; }

  function loadData(bust) {
    setStatus("正在读取 scores.json …");
    var url = "scores.json" + (bust ? "?t=" + Date.now() : "");
    return fetch(url, bust ? { cache: "reload" } : { cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (d) {
        if (!d || !d.rows || !d.rows.length) throw new Error("scores.json 为空");
        S.rows = d.rows;
        S.meta = d;
        S.stale = null;
        $("meta").innerHTML = "<b>" + d.n + "</b> 只 · 行情至 <b>" + (d.asof || "—") +
          "</b><br>快照 " + (d.generated || "—");
        setStatus("行情至 " + (d.asof || "—") + " · 生成于 " + (d.generated || "—"));
        $("footstat").textContent =
          "样本 " + d.n + " 只（扫描 " + d.n_scanned + " 只报价，" +
          (d.n_pool || "—") + " 只市值达标，跳过 " + (d.n_skip || 0) + " 只历史不足 300 根）；" +
          "数据文件 scores.json，构建脚本 tools/build_scores.py。" + (d.note || "");
        renderAll();
        if (bust) checkStale(d);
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

  /**
   * 点「刷新行情」后 fetch 到了同一份快照 → 说明静态站没人重新生成文件。
   * 这里不能假装刷新成功：明确说明需要重跑构建脚本，并给出命令。
   */
  function checkStale(d) {
    var gen = d.generated || "";
    var age = 0;
    var t = Date.parse(gen.replace(" ", "T") + ":00");
    if (isFinite(t)) age = (Date.now() - t) / 86400000;
    if (age > 1) {
      var msg = '<div class="note" style="border-left-color:#c8322b;margin:12px 0 0">' +
        "<b>没有更新的快照可用。</b>scores.json 生成于 " + gen + "（约 " + age.toFixed(1) + " 天前），" +
        "静态站不会在服务端重算，所以这里拿到的还是同一份。<br>" +
        "要更新，请在仓库根目录重新跑构建（约 25 秒，需联网）：<br>" +
        '<code style="display:block;margin-top:6px;background:#f4f6f8;padding:7px 10px;border-radius:5px;font-size:12px">' +
        "python3 tools/build_scores.py &amp;&amp; git add github_site/technical/scores.json &amp;&amp; git commit -m 'scores: refresh' &amp;&amp; git push</code>" +
        "<br>推送后 CDN 约 40 秒生效，再回到本页刷新即可。</div>";
      var old = document.getElementById("stalenote");
      if (old) old.remove();
      var div = document.createElement("div");
      div.id = "stalenote";
      div.innerHTML = msg;
      $("ctrls").parentNode.insertBefore(div, $("ctrls"));
      setStatus("快照未更新（" + gen + "）");
    } else {
      setStatus("已刷新 · 行情至 " + (d.asof || "—"));
    }
  }

  // ------------------------------------------------------------------ 事件
  Array.prototype.forEach.call(document.querySelectorAll("#ctrls .tab"), function (b) {
    b.onclick = function () {
      if (b.dataset.sort) {
        var k = b.dataset.sort;
        if (S.sort === k) S.dir = -S.dir; else { S.sort = k; S.dir = -1; }
      } else if (b.dataset.filter) {
        S.filter = b.dataset.filter;
      } else if (b.dataset.mvf) {
        S.mvFloor = +b.dataset.mvf;
      }
      save();
      renderAll();
    };
  });

  $("rkrefresh").onclick = function () {
    var d = $("rkrefresh");
    d.disabled = true;
    var old = document.getElementById("stalenote");
    if (old) old.remove();
    loadData(true).catch(function () {}).then(function () { d.disabled = false; });
  };

  load();
  loadData(false).catch(function () {});
})();
