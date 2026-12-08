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
  /* 安全：GitHub Token 绝不硬编码在公开仓库（等于把写权限敞开）。
     首次使用时弹窗让用户粘贴 classic token（勾 repo 权限），仅存本机 localStorage。 */
  var running = false;
  var AUTO = false;          // 自动更新模式：不弹模态框，只在右下角显示轻提示
  var LS_AUTO = "stock_auto_upd_";   // 每个交易日只自动跑一次的锁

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

  /* 右下角轻提示（自动更新时用，不遮挡页面） */
  function toast(msg, sticky) {
    var t = document.getElementById("live-upd-toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "live-upd-toast";
      t.style.cssText = "position:fixed;right:18px;bottom:18px;z-index:9998;background:#101418;color:#fff;" +
        "border-radius:10px;padding:11px 15px;font:12.5px/1.6 -apple-system,BlinkMacSystemFont,\"PingFang SC\"," +
        "\"Microsoft YaHei\",sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.28);max-width:min(420px,86vw)";
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.style.display = "block";
    if (t._h) clearTimeout(t._h);
    if (!sticky) t._h = setTimeout(function () { t.style.display = "none"; }, 6000);
  }

  function setBar(p, msg) {
    var b = document.getElementById("up-bar");
    if (b) b.style.width = Math.round(p * 100) + "%";
    var s = document.getElementById("up-st");
    if (s && msg) s.innerHTML = msg;
    if (AUTO && msg) toast(msg, true);
  }
  function log(line) {
    var l = document.getElementById("up-log");
    if (l) { l.textContent += line + "\n"; l.scrollTop = l.scrollHeight; }
  }
  function done(msg, ok) {
    if (AUTO) {
      toast(msg, true);
      setTimeout(function () { location.reload(); }, ok ? 1200 : 4000);
      return;
    }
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
    try { return localStorage.getItem(LS_TOKEN) || ""; } catch (e) { return ""; }
  }

  /* Token 输入弹窗：仅在需要提交且本机未配置时弹出，粘贴后存 localStorage。
     复用本文件的 overlay 结构，不引入额外依赖。 */
  function askToken() {
    return new Promise(function (resolve) {
      var ov = ensureOverlay();
      var card = ov.firstChild;
      ov.style.display = "flex";
      card.innerHTML =
        '<div style="font-weight:700;font-size:16px;margin-bottom:6px">配置 GitHub Token</div>' +
        '<div style="color:#3d4750;margin-bottom:10px">浏览器提交更新需要一个 classic token（勾选 <b>repo</b> 权限）。' +
        '仅保存在本机浏览器，不会上传到任何服务器。可在 ' +
        '<a href="https://github.com/settings/tokens" target="_blank" rel="noopener">github.com/settings/tokens</a> 生成。</div>' +
        '<input id="up-tok" type="password" placeholder="ghp_…" autocomplete="off" ' +
        'style="width:100%;box-sizing:border-box;border:1px solid #e3e6ea;border-radius:8px;padding:8px 10px;font:inherit;font-size:13px;margin-bottom:12px">' +
        '<div style="text-align:right;display:flex;gap:8px;justify-content:flex-end">' +
        '<button id="up-tok-cancel" style="border:1px solid #e3e6ea;background:#fff;color:#3d4750;border-radius:8px;padding:7px 16px;font:inherit;cursor:pointer">取消</button>' +
        '<button id="up-tok-save" style="border:0;background:#101418;color:#fff;border-radius:8px;padding:7px 16px;font:inherit;font-weight:600;cursor:pointer">保存并继续</button></div>';
      var inp = document.getElementById("up-tok");
      function close(v) { ov.style.display = "none"; resolve(v || ""); }
      document.getElementById("up-tok-cancel").onclick = function () { close(""); };
      document.getElementById("up-tok-save").onclick = function () {
        var v = inp.value.trim();
        if (!/^ghp_|^github_pat_/.test(v)) {
          inp.style.borderColor = "#c8322b";
          return;
        }
        try { localStorage.setItem(LS_TOKEN, v); } catch (e) {}
        close(v);
      };
      inp.onkeydown = function (e) { if (e.key === "Enter") document.getElementById("up-tok-save").click(); };
      setTimeout(function () { inp.focus(); }, 30);
    });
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
  /* 提交单个文件。并发场景（另一个客户端/定时任务刚提交过）会返回 409/422：
     「is at <sha> but expected <sha>」——重新读取最新 sha 后重试，最多 3 轮。 */
  function ghPut(path, content, message, token, attempt) {
    attempt = attempt || 0;
    return ghGetSha(path, token).then(function (sha) {
      var body = { message: message, content: b64(content) };
      if (sha) body.sha = sha;
      return fetch("https://api.github.com/repos/" + REPO + "/contents/" + path, {
        method: "PUT",
        headers: { Authorization: "token " + token, Accept: "application/vnd.github+json", "Content-Type": "application/json" },
        body: JSON.stringify(body)
      }).then(function (r) {
        if (r.ok) return true;
        return r.json().then(function (j) {
          var msg = j && j.message ? j.message : "";
          var conflict = (r.status === 409 || r.status === 422) || /is at .* but expected/i.test(msg);
          if (conflict && attempt < 2) {
            return new Promise(function (res) { setTimeout(res, 600 + attempt * 900); })
              .then(function () { return ghPut(path, content, message, token, attempt + 1); });
          }
          throw new Error("GitHub PUT " + r.status + " " + msg);
        });
      });
    });
  }

  /* ------------------------------------------------------------ 主流程 */
  function run(opts) {
    opts = opts || {};
    AUTO = !!opts.auto;
    if (running) return;
    running = true;
    if (AUTO) {
      toast("数据不是最新收盘：正在自动抓取并更新…", true);
    } else {
      showOv();
    }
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

      /* 回测证据只读：沿用页面上已发布的 bt，绝不重算、不随更新变化
         （每日更新只覆盖信号 / 配对 / 持仓 / 净值） */
      if (window.MN_DATA && window.MN_DATA.bt) mn.bt = window.MN_DATA.bt;

      setBar(0.9, "写入本地…");
      log("步骤 4/6 保存结果");
      LiveData.saveMNLocal(mn);
      LiveData.saveLedgerLocal(led);          // 引擎在原对象上维护，直接保存
      log("更新完成：asof=" + mn.asof + " · 台账最后更新 " + led.last_update_date);

      commit(mn, led);
      running = false;
    }).catch(function (e) {
      console.error(e);
      log("出错：" + (e && e.message ? e.message : e));
      done("更新失败：" + (e && e.message ? e.message : e), false);
      running = false;
    });
  }

  function commit(mn, led) {
    var dataJs = "window.MN_DATA=" + JSON.stringify(mn) + ";\n";
    var ledgerJson = JSON.stringify(led);
    var msg = "live update " + mn.asof + " (browser pipeline)";
    function push(token) {
      setBar(0.93, "提交到 GitHub（Pages 将在 1~2 分钟后自动部署）…");
      log("步骤 5/6 提交 data.js / ledger.json 到 " + REPO);
      Promise.all([
        ghPut(DIR + "/data.js", dataJs, msg, token),
        ghPut(DIR + "/ledger.json", ledgerJson, msg, token)
      ]).then(function () {
        log("步骤 6/6 提交成功 ✓  GitHub Pages 正在重新部署（约 1~2 分钟）。");
        log("本机已立即生效（localStorage），刷新页面即可看到最新数据。");
        done("已提交到 GitHub，全站更新中；本机已即时生效。", true);
      }).catch(function (e) {
        var hint = /401|403/.test(e.message) ? "（Token 无效或权限不足，请在更新弹窗重新配置）" : "";
        log("提交失败：" + e.message + "（本机数据已生效，稍后可重试提交）" + hint);
        if (/401|403/.test(e.message)) { try { localStorage.removeItem(LS_TOKEN); } catch (err) {} }
        done("本机已更新；GitHub 提交失败：" + e.message, true);
      });
    }
    var tok = getToken();
    if (tok) { push(tok); return; }
    if (AUTO) {
      // 后台自动更新不弹窗打扰用户；本机已生效，云端交给每日定时任务
      log("本机未配置 Token，自动更新仅在本机生效（云端由每日定时任务更新）。");
      done("本机已更新（未配置 Token，未提交到 GitHub）。", true);
      return;
    }
    // 手动点击且无 token：引导用户配置（仅本机保存），取消则仅本机生效
    log("本机未配置 GitHub Token，弹出配置框…");
    askToken().then(function (t) {
      if (t) push(t);
      else {
        log("未配置 Token：数据已在本机生效，但未提交到 GitHub（站点由每日定时任务更新）。");
        done("本机已更新；未提交到 GitHub（可点击更新并配置 Token 以同步全站）。", true);
      }
    });
  }

  /* ------------------------------------------------------------ 按钮注入 */
  function injectButtons() {
    // 头部按钮由 header.js 统一渲染（id="stockUpd"），此处只补绑事件，不再自建按钮
    var b = document.getElementById("stockUpd");
    if (b && !b.dataset.bound) {
      b.dataset.bound = "1";
      b.addEventListener("click", run);
    }
  }

  /* --------------------------------------------------- 自动更新（加载即检查）
     不依赖 GitHub Actions 的 schedule：本仓库的定时任务实测常延迟 5~8 小时，
     甚至整天不触发。因此打开任意页面时，若线上数据不是「最新已收盘交易日」，
     就在后台自动跑一次抓取+现算+提交。同一交易日只自动跑一次，失败不循环重试。 */
  function autoMaybe() {
    try {
      if (!window.LiveData || !window.MN_DATA) return;
      var need = window.LiveData.lastClosedSession();
      var cur = String(window.MN_DATA.asof || "");
      if (!cur || cur >= need) return;
      var key = LS_AUTO + need;
      var n = parseInt(localStorage.getItem(key) || "0", 10) || 0;
      if (n >= 2) return;                       // 同一收盘日最多自动尝试 2 次（失败不无限重试）
      localStorage.setItem(key, String(n + 1));
      setTimeout(function () { run({ auto: true }); }, 1500);
    } catch (e) { }
  }

  function boot() {
    injectButtons();
    setTimeout(autoMaybe, 1200);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else boot();

  window.LiveUpdate = { run: run, auto: autoMaybe };
})();
