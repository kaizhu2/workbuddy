/* ============================================================================
 * live_update.js — 「更新数据」按钮的编排层
 *
 * 点击后：
 *   1. 取最新台账（localStorage vs 仓库 ledger.json，较新者）
 *   2. 在线抓取全部 universe 的日线 + 实时快照（腾讯接口，CORS 直连）
 *   3. 浏览器现算全站数据（做多推荐 / 多空推荐 / 存量多空 / 今日建议 / 台账）
 *      每天第一次点击会自动执行台账维护：先平仓判断，再建仓今日的
 *      Long-Only 与 Long-Short 交易，并重算净值与收益率
 *   4. 结果写入 localStorage（本机立即可见），并（若配置了 GitHub Token）
 *      提交 data.js + ledger.json 回仓库 → Pages 重新部署 → 全站更新
 *   5. 刷新页面加载新数据
 * 回测数据（bt）保持冻结，不参与更新。
 * ==========================================================================*/
(function () {
  "use strict";

  var REPO = "kaizhu2/workbuddy";
  var DIR = "stock";
  var LS_TOKEN = "stock_gh_token";
  var running = false;

  /* ------------------------------------------------------------- UI */
  function ensureOverlay() {
    var ov = document.getElementById("live-upd-ov");
    if (ov) return ov;
    ov = document.createElement("div");
    ov.id = "live-upd-ov";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(16,20,24,.55);z-index:9999;" +
      "display:none;align-items:center;justify-content:center";
    ov.innerHTML = '<div style="background:#fff;border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.3);' +
      'width:min(560px,92vw);padding:26px 28px;font:14px/1.7 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif">' +
      '<div style="font-weight:700;font-size:16px;margin-bottom:6px">在线更新数据</div>' +
      '<div id="up-st" style="color:#3d4750;margin-bottom:10px">准备中…</div>' +
      '<div style="background:#eef1f4;border-radius:6px;height:10px;overflow:hidden">' +
      '<div id="up-bar" style="width:0%;height:100%;background:#101418;transition:width .2s"></div></div>' +
      '<div id="up-log" style="margin-top:12px;max-height:180px;overflow:auto;font-family:ui-monospace,Menlo,monospace;' +
      'font-size:11.5px;color:#6b7580;white-space:pre-wrap"></div>' +
      '<div id="up-act" style="margin-top:14px;text-align:right"></div></div>';
    document.body.appendChild(ov);
    return ov;
  }
  function showOv() { ensureOverlay().style.display = "flex"; }
  function hideOv() { ensureOverlay().style.display = "none"; }
  function setBar(p, msg) {
    var b = document.getElementById("up-bar");
    if (b) b.style.width = Math.round(p * 100) + "%";
    var s = document.getElementById("up-st");
    if (s && msg) s.innerHTML = msg;
  }
  function log(line) {
    var l = document.getElementById("up-log");
    if (l) { l.textContent += line + "\n"; l.scrollTop = l.scrollHeight; }
  }
  function done(msg, ok) {
    var a = document.getElementById("up-act");
    if (a) a.innerHTML = '<button id="up-close" style="border:1px solid #e3e6ea;background:#101418;color:#fff;' +
      'border-radius:8px;padding:8px 18px;font:inherit;font-weight:600;cursor:pointer">' + (ok ? "完成，刷新页面" : "关闭") + "</button>";
    var s = document.getElementById("up-st");
    if (s) s.innerHTML = msg;
    var btn = document.getElementById("up-close");
    if (btn) btn.onclick = function () {
      hideOv();
      if (ok) location.reload();
    };
  }

  /* ------------------------------------------------------- GitHub 提交 */
  function getToken() {
    return localStorage.getItem(LS_TOKEN) || "";
  }
  function b64(str) {
    return btoa(unescape(encodeURIComponent(str)));
  }
  function ghGetSha(path, token) {
    return fetch("https://api.github.com/repos/" + REPO + "/contents/" + path, {
      headers: { Authorization: "token " + token, Accept: "application/vnd.github+json" }
    }).then(function (r) {
      if (r.status === 200) return r.json().then(function (j) { return j.sha; });
      if (r.status === 404) return null;
      throw new Error("GitHub GET " + r.status);
    });
  }
  function ghPut(path, content, message, token) {
    return ghGetSha(path, token).then(function (sha) {
      var body = { message: message, content: b64(content) };
      if (sha) body.sha = sha;
      return fetch("https://api.github.com/repos/" + REPO + "/contents/" + path, {
        method: "PUT",
        headers: { Authorization: "token " + token, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
        body: JSON.stringify(body)
      }).then(function (r) {
        if (!r.ok) return r.json().then(function (j) { throw new Error("GitHub PUT " + r.status + " " + (j.message || "")); });
        return true;
      });
    });
  }

  /* ------------------------------------------------------------ 主流程 */
  function run() {
    if (running) return;
    running = true;
    showOv();
    setBar(0.02, "读取台账…");
    log("步骤 1/6 读取实盘台账");

    var cfg = window.STOCK_CFG;
    if (!cfg || !window.LiveData || !window.LiveEngine) {
      done("脚本未就绪", false); running = false; return;
    }
    var localLed = LiveData.loadLedgerLocal();
    var mergedLed = null;
    LiveData.loadLedgerRemote().then(function (remoteLed) {
      mergedLed = LiveData.newerLedger(localLed, remoteLed);
      var codes = Object.keys(cfg.uni);
      if (mergedLed && mergedLed.trades) {
        mergedLed.trades.forEach(function (t) {
          if (codes.indexOf(t.lc) < 0) codes.push(t.lc);
          if (t.sc && codes.indexOf(t.sc) < 0) codes.push(t.sc);
        });
      }
      log("台账：" + (mergedLed && mergedLed.trades ? mergedLed.trades.length + " 笔（开仓 " + mergedLed.trades.filter(function (t) { return t.op === 1; }).length + "）" : "空账"));
      log("步骤 2/6 在线抓取 " + codes.length + " 只港股日线（腾讯财经）…");
      setBar(0.05, "在线抓取 " + codes.length + " 只标的的日线与实时快照…");

      return LiveData.fetchAll(codes, {
        concurrency: 12,
        onProgress: function (d, n, phase) {
          if (phase === "K线") setBar(0.05 + 0.7 * d / n, "抓取日线 " + d + " / " + n + " …");
        }
      });
    }).then(function (data) {
      var bars = data.bars, quotes = data.quotes;
      var got = Object.keys(bars).length;
      log("日线到手 " + got + " 只" + (data.fail.length ? "，失败 " + data.fail.length + " 只：" + data.fail.slice(0, 8).join(",") : ""));
      if (got < 30) throw new Error("抓取到的行情太少（" + got + " 只），请稍后重试");
      setBar(0.8, "浏览器现算全站数据…");
      log("步骤 3/6 计算因子 / 配对统计 / 评分 …");

      // 交易日轴 = 全部标的日期并集
      var dset = {};
      for (var c in bars) for (var i = 0; i < bars[c].d.length; i++) dset[bars[c].d[i]] = 1;
      var axis = Object.keys(dset).sort();
      var ldate = axis[axis.length - 1];
      log("最新交易日 " + ldate);

      var led = mergedLed;
      var first = !led || led.last_update_date !== ldate;
      log(first ? "今日首次更新：将执行台账维护（先平仓判断 → 再建仓今日 LO / LS）" : "今日已维护过：仅刷新数据（幂等，不重复建仓）");
      if (!led) {
        led = {
          version: 1, start_date: ldate, first_batch: ldate, n_batches: 0,
          last_update_date: "", trades: [],
          curve: { LS: { days: [], eq: [] }, LO: { days: [], eq: [] } },
          ls_days: 0, lo_days: 0
        };
      }

      var mn = LiveEngine.computeAll({
        cfg: cfg, bars: bars, quotes: quotes,
        ledger: led, ldate: ldate, axis: axis
      });

      setBar(0.9, "写入本地…");
      log("步骤 4/6 保存结果");
      LiveData.saveMNLocal(mn);
      LiveData.saveLedgerLocal(led);          // 引擎在原对象上维护，直接保存
      log("更新完成：asof=" + mn.asof + " · 台账最后更新 " + led.last_update_date);

      var token = getToken();
      if (!token) {
        askToken(function (t) {
          if (t) { localStorage.setItem(LS_TOKEN, t); commit(mn, led); }
          else finishLocal();
        });
      } else {
        commit(mn, led);
      }
      running = false;
    }).catch(function (e) {
      console.error(e);
      log("出错：" + (e && e.message ? e.message : e));
      done("更新失败：" + (e && e.message ? e.message : e), false);
      running = false;
    });
  }

  function commit(mn, led) {
    setBar(0.93, "提交到 GitHub（Pages 将在 1~2 分钟后自动部署）…");
    log("步骤 5/6 提交 data.js / ledger.json 到 " + REPO);
    var dataJs = "window.MN_DATA=" + JSON.stringify(mn) + ";\n";
    var ledgerJson = JSON.stringify(led);
    var msg = "live update " + mn.asof + " (browser pipeline)";
    Promise.all([
      ghPut(DIR + "/data.js", dataJs, msg, getToken()),
      ghPut(DIR + "/ledger.json", ledgerJson, msg, getToken())
    ]).then(function () {
      log("步骤 6/6 提交成功 ✓  GitHub Pages 正在重新部署（约 1~2 分钟）。");
      log("本机已立即生效（localStorage），刷新页面即可看到最新数据。");
      done("已提交到 GitHub，全站更新中；本机已即时生效。", true);
    }).catch(function (e) {
      log("提交失败：" + e.message + "（本机数据已生效，稍后可重试提交）");
      done("本机已更新；GitHub 提交失败：" + e.message, true);
    });
  }

  function finishLocal() {
    log("未配置 GitHub Token：本机已生效（刷新页面可见），全站（GitHub Pages）暂不更新。");
    done("本机已更新。", true);
  }

  function askToken(cb) {
    var a = document.getElementById("up-act");
    var s = document.getElementById("up-st");
    if (s) s.innerHTML = "数据已算好。要更新到 GitHub Pages（全站生效）请粘贴 Token（需要 repo 写权限）；跳过则仅本机生效。";
    if (a) {
      a.innerHTML = '<input id="up-tok" type="password" placeholder="ghp_…" style="flex:1;border:1px solid #e3e6ea;border-radius:8px;padding:8px 12px;font:inherit;width:60%">' +
        '<button id="up-skip" style="border:1px solid #e3e6ea;background:#fff;border-radius:8px;padding:8px 14px;font:inherit;cursor:pointer;margin-left:8px">跳过</button>' +
        '<button id="up-go" style="border:0;background:#101418;color:#fff;border-radius:8px;padding:8px 14px;font:inherit;font-weight:600;cursor:pointer;margin-left:8px">提交</button>';
      document.getElementById("up-skip").onclick = function () { cb(null); };
      document.getElementById("up-go").onclick = function () { cb(document.getElementById("up-tok").value.trim()); };
    }
  }

  /* ------------------------------------------------------------ 按钮注入 */
  function injectButtons() {
    var mk = function (small) {
      var b = document.createElement("button");
      b.className = "live-upd-btn";
      b.textContent = small ? "⟳ 更新" : "⟳ 更新数据";
      b.style.cssText = "border:1px solid #e3e6ea;background:#fff;border-radius:8px;" +
        "padding:" + (small ? "4px 12px" : "7px 14px") + ";font:inherit;font-size:" + (small ? "12px" : "13px") + ";" +
        "font-weight:600;color:#101418;cursor:pointer;white-space:nowrap";
      b.onmouseover = function () { b.style.background = "#101418"; b.style.color = "#fff"; };
      b.onmouseout = function () { b.style.background = "#fff"; b.style.color = "#101418"; };
      b.onclick = run;
      return b;
    };
    // 头部（每一页都可见）
    var asof = document.querySelector(".asof");
    if (asof) asof.insertBefore(mk(false), asof.firstChild);
    // 每个页面各自的 h1 旁
    document.querySelectorAll(".page").forEach(function (pg) {
      var h1 = pg.querySelector("h1");
      if (!h1) return;
      var wrap = document.createElement("span");
      wrap.style.cssText = "float:right;margin-left:12px";
      wrap.appendChild(mk(true));
      h1.insertBefore(wrap, h1.firstChild);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectButtons);
  } else injectButtons();

  window.LiveUpdate = { run: run };
})();
