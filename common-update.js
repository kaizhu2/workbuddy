/* 共享更新组件：临时对话框 + SEC/天天基金披露检测 + GitHub Actions 触发与轮询 */
window.WBUpdate = (function () {
  var REPO = 'kaizhu2/workbuddy';
  var PAT_KEY = 'wb_gh_pat';
  var dlgTimer = null;

  /* 全站统一 PAT：优先 wb_gh_pat，兼容 longshort 页的 longshort_gh_token / 旧 stock_gh_token，避免用户重复配置 */
  function pat() {
    try { return localStorage.getItem(PAT_KEY) || localStorage.getItem('longshort_gh_token') || localStorage.getItem('stock_gh_token') || ''; }
    catch (e) { return ''; }
  }

  function ensureDlg() {
    var d = document.getElementById('wbDialog');
    if (!d) {
      d = document.createElement('div');
      d.id = 'wbDialog';
      d.style.cssText = 'position:fixed;top:64px;right:18px;z-index:9999;max-width:380px;background:#fff;border:1px solid #e2e6ea;border-radius:12px;box-shadow:0 10px 30px rgba(20,30,40,.14);padding:14px 16px;font-size:12.5px;color:#1c2b3a;display:none';
      document.body.appendChild(d);
    }
    return d;
  }
  function dialog(html, timeout) {
    var d = ensureDlg();
    d.innerHTML = '<div style="display:flex;align-items:flex-start;gap:8px"><div style="flex:1">' + html + '</div>' +
      '<span data-wbdlg-close style="cursor:pointer;color:#9aa4ae;font-size:14px;line-height:1">×</span></div>';
    d.style.display = 'block';
    clearTimeout(dlgTimer);
    dlgTimer = setTimeout(function () { d.style.display = 'none'; }, timeout || 15000);
    d.querySelector('[data-wbdlg-close]').onclick = function () { clearTimeout(dlgTimer); d.style.display = 'none'; };
    return d;
  }

  /* GitHub PAT 弹窗（一次性输入，存 localStorage） */
  function patPrompt(cb) {
    var d = ensureDlg();
    clearTimeout(dlgTimer);
    d.style.display = 'block';
    d.innerHTML = '<div style="display:flex;align-items:flex-start;gap:8px"><div style="flex:1">' +
      '<div style="font-weight:700;margin-bottom:6px">配置 GitHub Token 以自动更新站点数据</div>' +
      '<div style="color:#5a6b7d;font-size:11.5px;margin-bottom:8px">站点数据更新由 GitHub Actions 完成，需要一个具备 repo 权限的 Personal Access Token（仅保存在本机浏览器）。</div></div>' +
      '<span data-wbdlg-close style="cursor:pointer;color:#9aa4ae;font-size:14px;line-height:1">×</span></div>' +
      '<input id="wbPatInp" type="password" placeholder="ghp_… / github_pat_…" style="width:100%;box-sizing:border-box;border:1px solid #dfe5ea;border-radius:8px;padding:7px 9px;font-size:12px;margin-bottom:8px">' +
      '<div style="display:flex;gap:8px;justify-content:flex-end"><span id="wbPatSkip" style="cursor:pointer;color:#9aa4ae;padding:4px 8px">跳过</span>' +
      '<button id="wbPatOk" style="cursor:pointer;background:#2b5f8a;color:#fff;border:none;border-radius:8px;padding:6px 14px">保存并更新</button></div>';
    d.querySelector('[data-wbdlg-close]').onclick = function () { clearTimeout(dlgTimer); d.style.display = 'none'; };
    d.querySelector('#wbPatSkip').onclick = function () { d.style.display = 'none'; cb(''); };
    d.querySelector('#wbPatOk').onclick = function () {
      var v = d.querySelector('#wbPatInp').value.trim();
      if (v) { try { localStorage.setItem(PAT_KEY, v); } catch (e) {} }
      d.style.display = 'none'; cb(v);
    };
    d.querySelector('#wbPatInp').focus();
  }

  /* 触发 workflow_dispatch */
  function dispatch(file, cb) {
    function go(token) {
      if (!token) { cb(false, '未配置 Token'); return; }
      fetch('https://api.github.com/repos/' + REPO + '/actions/workflows/' + file + '/dispatches', {
        method: 'POST',
        headers: { 'Accept': 'application/vnd.github+json', 'Authorization': 'token ' + token },
        body: JSON.stringify({ ref: 'main' })
      }).then(function (r) {
        if (r.status === 204) cb(true, '');
        else if (r.status === 401 || r.status === 403) { try { localStorage.removeItem(PAT_KEY); } catch (e) {} cb(false, 'Token 无效或无权限（已清除，可重试）'); }
        else cb(false, '触发失败 HTTP ' + r.status);
      }).catch(function (e) { cb(false, '网络错误'); });
    }
    if (pat()) go(pat()); else patPrompt(go);
  }

  /* 轮询最新 run 直到完成 */
  function pollRun(file, onDone, tries) {
    var n = tries || 40;
    function tick() {
      fetch('https://api.github.com/repos/' + REPO + '/actions/workflows/' + file + '/runs?per_page=1')
        .then(function (r) { return r.json(); })
        .then(function (j) {
          var run = j.workflow_runs && j.workflow_runs[0];
          if (run && run.status === 'completed') { onDone(run.conclusion); return; }
          if (n-- <= 0) { onDone('timeout'); return; }
          setTimeout(tick, 20000);
        }).catch(function () {
          if (n-- <= 0) { onDone('timeout'); return; }
          setTimeout(tick, 20000);
        });
    }
    setTimeout(tick, 8000);
  }

  /* 等待 Pages 发布 update_report.json（generated_at 变化） */
  function waitReport(path, prevGen, cb) {
    var n = 30;
    function tick() {
      fetch(path + '?t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j && j.generated_at && j.generated_at !== prevGen) { cb(j); return; }
          if (n-- <= 0) { cb(null); return; }
          setTimeout(tick, 25000);
        }).catch(function () {
          if (n-- <= 0) { cb(null); return; }
          setTimeout(tick, 25000);
        });
    }
    tick();
  }

  /* 刷新页面（cache-bust）并在新页面弹出报告 */
  function finish(toolKey, report) {
    try { sessionStorage.setItem('wb_report_' + toolKey, JSON.stringify(report || {})); } catch (e) {}
    var sep = location.search ? '&' : '?';
    location.replace(location.pathname + location.search + sep + 'wbv=' + Date.now());
  }

  function showStoredReport(toolKey, isStarred) {
    var raw = null;
    try { raw = sessionStorage.getItem('wb_report_' + toolKey); } catch (e) {}
    if (!raw) return;
    try { sessionStorage.removeItem('wb_report_' + toolKey); } catch (e) {}
    var rep;
    try { rep = JSON.parse(raw); } catch (e) { return; }
    var updated = rep.updated || [];
    if (!updated.length) {
      dialog('<b>站点数据检查完成</b><div style="color:#5a6b7d;margin-top:4px">列表内基金无新季度披露，数据已是最新。</div>', 12000);
      return;
    }
    var starred = [], other = 0;
    updated.forEach(function (u) {
      if (isStarred(u)) starred.push(u); else other++;
    });
    var h = '<b>站点数据已更新</b><div style="margin-top:6px">';
    if (starred.length) {
      h += '<div style="margin-bottom:4px">以下 <b>' + starred.length + '</b> 只星标基金更新了季度数据：</div>';
      starred.slice(0, 12).forEach(function (u) {
        h += '<div style="padding:2px 0"><span style="color:#d4a017">★</span> ' + (u.name || u.code) +
          ' <span style="color:#8a97a3">→ ' + (u.qlabel || u.period) + '</span></div>';
      });
      if (starred.length > 12) h += '<div style="color:#8a97a3">… 等 ' + starred.length + ' 只</div>';
    } else {
      h += '<div>本次更新的基金中暂无你的星标基金。</div>';
    }
    if (other) h += '<div style="color:#8a97a3;margin-top:4px">另有 ' + other + ' 只非星标基金同步更新。</div>';
    h += '</div><div style="color:#9aa4ae;margin-top:6px">报告时间 ' + (rep.generated_at || '') + '</div>';
    dialog(h, 25000);
  }

  /* ---- 13F: SEC EDGAR 全量检测（CORS 开放） ---- */
  function checkSEC(funds, onDone) {
    var out = [], checked = 0, failed = 0;
    var queue = funds.slice();
    var CONC = 6;
    function worker() {
      var f = queue.shift();
      if (!f) return;
      fetch('https://data.sec.gov/submissions/CIK' + String(f.cik).padStart(10, '0') + '.json',
        { headers: { 'Accept': 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          var rec = d && d.filings && d.filings.recent;
          if (rec) {
            for (var i = 0; i < rec.form.length; i++) {
              if ((rec.form[i] === '13F-HR' || rec.form[i] === '13F-HR/A') && rec.filingDate[i] > f.date) {
                out.push({ id: f.id, name: f.name, date: f.date, filing: rec.filingDate[i],
                           period: rec.reportDate[i] || '',
                           qlabel: rec.reportDate[i] ? rec.reportDate[i].slice(0, 4) + 'Q' + (Math.floor((parseInt(rec.reportDate[i].slice(5, 7), 10) - 1) / 3) + 1) : '' });
                break;
              }
            }
          }
        }).catch(function () { failed++; })
        .finally(function () {
          checked++;
          if (checked % 20 === 0 && window._wbUpdProg) window._wbUpdProg(checked, funds.length);
          if (queue.length) worker();
          else onDone({ updated: out, failed: failed, checked: checked });
        });
    }
    for (var i = 0; i < Math.min(CONC, queue.length); i++) worker();
  }

  /* ---- jijin: 星标基金 pingzhongdata 轻量检测（JSONP） ---- */
  function checkPingzhong(funds, onDone) {
    var out = [], checked = 0;
    var queue = funds.slice();
    function worker() {
      var f = queue.shift();
      if (!f) return;
      var sc = document.createElement('script');
      var done = false;
      function fin(ok) {
        if (done) return; done = true;
        if (sc.parentNode) sc.parentNode.removeChild(sc);
        checked++;
        if (queue.length) worker();
        else onDone({ updated: out, checked: checked });
      }
      sc.onload = function () {
        try {
          var aa = window.Data_assetAllocation;
          var cats = aa && aa.categories;
          if (cats && cats.length) {
            var latest = String(cats[cats.length - 1]);
            if (latest > String(f.updated || '')) {
              out.push({ code: f.code, name: f.name, period: latest,
                         qlabel: latest.slice(0, 4) + 'Q' + (Math.floor((parseInt(latest.slice(5, 7), 10) - 1) / 3) + 1) });
            }
          }
        } catch (e) {}
        setTimeout(fin, 60);
      };
      sc.onerror = function () { setTimeout(fin, 60); };
      sc.src = 'https://fund.eastmoney.com/pingzhongdata/' + f.code + '.js?t=' + Date.now();
      document.head.appendChild(sc);
    }
    for (var i = 0; i < Math.min(4, queue.length); i++) worker();
  }

  return { dialog: dialog, pat: pat, patPrompt: patPrompt, dispatch: dispatch,
           pollRun: pollRun, waitReport: waitReport, finish: finish,
           showStoredReport: showStoredReport, checkSEC: checkSEC, checkPingzhong: checkPingzhong };
})();
