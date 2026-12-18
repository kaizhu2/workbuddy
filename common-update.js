/* 共享更新组件：临时对话框 + GitHub Actions 触发、精准 RunID 轮询与报告展示 */
window.WBUpdate = (function () {
  var REPO = 'kaizhu2/workbuddy';
  var PAT_KEY = 'wb_gh_pat';
  var dlgTimer = null;

  /* 全站统一 PAT：优先 wb_gh_pat，兼容其他终端存储的 token，避免重复配置 */
  function pat() {
    try {
      return localStorage.getItem(PAT_KEY) ||
        localStorage.getItem('longshort_gh_token') ||
        localStorage.getItem('stock_gh_token') || '';
    } catch (e) { return ''; }
  }

  function ghHeaders(token) {
    var h = { 'Accept': 'application/vnd.github+json' };
    if (token) h['Authorization'] = 'token ' + token;
    return h;
  }

  function ensureDlg() {
    var d = document.getElementById('wbDialog');
    if (!d) {
      d = document.createElement('div');
      d.id = 'wbDialog';
      d.style.cssText = 'position:fixed;top:64px;right:18px;z-index:9999;max-width:400px;background:var(--panel,#fff);' +
        'border:1px solid var(--line,#e2e6ea);border-radius:12px;box-shadow:0 10px 30px rgba(20,30,40,.16);' +
        'padding:14px 16px;font-size:12.5px;color:var(--ink,#1c2b3a);display:none;line-height:1.6';
      document.body.appendChild(d);
    }
    return d;
  }

  function dialog(html, timeout) {
    var d = ensureDlg();
    d.innerHTML = '<div style="display:flex;align-items:flex-start;gap:8px"><div style="flex:1">' + html + '</div>' +
      '<span data-wbdlg-close style="cursor:pointer;color:var(--ink3,#9aa4ae);font-size:15px;line-height:1;padding:0 2px">×</span></div>';
    d.style.display = 'block';
    clearTimeout(dlgTimer);
    if (timeout !== 0) {
      dlgTimer = setTimeout(function () { d.style.display = 'none'; }, timeout || 15000);
    }
    d.querySelector('[data-wbdlg-close]').onclick = function () { clearTimeout(dlgTimer); d.style.display = 'none'; };
    return d;
  }

  /* GitHub PAT 弹窗（一次性输入，仅存本机 localStorage） */
  function patPrompt(cb) {
    var d = ensureDlg();
    clearTimeout(dlgTimer);
    d.style.display = 'block';
    d.innerHTML = '<div style="display:flex;align-items:flex-start;gap:8px"><div style="flex:1">' +
      '<div style="font-weight:700;margin-bottom:6px">配置 GitHub Token 以触发云端更新</div>' +
      '<div style="color:var(--ink3,#5a6b7d);font-size:11.5px;margin-bottom:8px">数据抓取与复权重建由 GitHub Actions 完成，需要一个具备 repo/actions 权限的 Personal Access Token（仅保存在本机浏览器）。</div></div>' +
      '<span data-wbdlg-close style="cursor:pointer;color:var(--ink3,#9aa4ae);font-size:15px;line-height:1">×</span></div>' +
      '<input id="wbPatInp" type="password" placeholder="ghp_… / github_pat_…" style="width:100%;box-sizing:border-box;border:1px solid var(--line,#dfe5ea);background:var(--bg,#fff);color:var(--ink,#101418);border-radius:8px;padding:7px 9px;font-size:12px;margin-bottom:8px">' +
      '<div style="display:flex;gap:8px;justify-content:flex-end"><span id="wbPatSkip" style="cursor:pointer;color:var(--ink3,#9aa4ae);padding:4px 8px">取消</span>' +
      '<button id="wbPatOk" style="cursor:pointer;background:#2b5f8a;color:#fff;border:none;border-radius:8px;padding:6px 14px;font-weight:600">保存并触发</button></div>';
    d.querySelector('[data-wbdlg-close]').onclick = function () { clearTimeout(dlgTimer); d.style.display = 'none'; cb(''); };
    d.querySelector('#wbPatSkip').onclick = function () { d.style.display = 'none'; cb(''); };
    d.querySelector('#wbPatOk').onclick = function () {
      var v = d.querySelector('#wbPatInp').value.trim();
      if (v) { try { localStorage.setItem(PAT_KEY, v); } catch (e) {} }
      d.style.display = 'none'; cb(v);
    };
    d.querySelector('#wbPatInp').focus();
  }

  /* 读取当前最新 run id（用于避免 pollRun 误判上一轮已完成的 run） */
  function latestRunId(file, token, cb) {
    fetch('https://api.github.com/repos/' + REPO + '/actions/workflows/' + file + '/runs?per_page=1&_t=' + Date.now(), {
      headers: ghHeaders(token), cache: 'no-store'
    }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var run = j && j.workflow_runs && j.workflow_runs[0];
        cb(run ? run.id : null);
      }).catch(function () { cb(null); });
  }

  /* 触发 workflow_dispatch */
  function dispatch(file, cb) {
    function go(token) {
      if (!token) { cb(false, '未配置 Token', null); return; }
      latestRunId(file, token, function (prevId) {
        fetch('https://api.github.com/repos/' + REPO + '/actions/workflows/' + file + '/dispatches', {
          method: 'POST',
          headers: Object.assign({ 'Content-Type': 'application/json' }, ghHeaders(token)),
          body: JSON.stringify({ ref: 'main' })
        }).then(function (r) {
          if (r.status === 204) cb(true, '', prevId);
          else if (r.status === 401 || r.status === 403) {
            try { localStorage.removeItem(PAT_KEY); } catch (e) {}
            cb(false, 'Token 无效或缺少 workflow 权限（已清除，可重试）', null);
          } else cb(false, '触发失败 HTTP ' + r.status, null);
        }).catch(function () { cb(false, '网络请求失败，请检查网络', null); });
      });
    }
    if (pat()) go(pat()); else patPrompt(go);
  }

  /* 精准轮询新触发的 run 直到完成（带 Authorization 避免 60/hr 限频） */
  function pollRun(file, onDone, opts) {
    opts = opts || {};
    var prevId = opts.prevId || null;
    var onStatus = opts.onStatus || null;
    var n = opts.tries || 45;
    var token = pat();
    function tick() {
      fetch('https://api.github.com/repos/' + REPO + '/actions/workflows/' + file + '/runs?per_page=3&_t=' + Date.now(), {
        headers: ghHeaders(token), cache: 'no-store'
      }).then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          var runs = (j && j.workflow_runs) || [];
          var run = null;
          for (var i = 0; i < runs.length; i++) {
            if (!prevId || runs[i].id !== prevId) { run = runs[i]; break; }
          }
          if (run) {
            if (onStatus) onStatus(run.status, run.html_url);
            if (run.status === 'completed') { onDone(run.conclusion, run.html_url); return; }
          }
          if (n-- <= 0) { onDone('timeout', run && run.html_url); return; }
          setTimeout(tick, 18000);
        }).catch(function () {
          if (n-- <= 0) { onDone('timeout', null); return; }
          setTimeout(tick, 18000);
        });
    }
    setTimeout(tick, 6000);
  }

  /* 等待 GitHub Pages 发布新 update_report.json（generated_at 变化） */
  function waitReport(path, prevGen, cb) {
    var n = 20;
    function tick() {
      fetch(path + '?t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (j && j.generated_at && (!prevGen || j.generated_at !== prevGen)) { cb(j); return; }
          if (n-- <= 0) { cb(j || null); return; }
          setTimeout(tick, 15000);
        }).catch(function () {
          if (n-- <= 0) { cb(null); return; }
          setTimeout(tick, 15000);
        });
    }
    tick();
  }

  /* 刷新页面（cache-bust）并在新页面弹出报告 */
  function finish(toolKey, report) {
    try { sessionStorage.setItem('wb_report_' + toolKey, JSON.stringify(report || {})); } catch (e) {}
    var qs = location.search.replace(/([?&])wbv=\d+/g, '').replace(/^[?&]+/, '');
    var sep = qs ? '?' + qs + '&' : '?';
    location.replace(location.pathname + sep + 'wbv=' + Date.now() + location.hash);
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
      dialog('<b>云端数据已同步刷新</b><div style="color:var(--ink3,#5a6b7d);margin-top:4px">最新行情与复权统计已重建；本轮无新增季度持仓披露。</div>' +
        (rep.generated_at ? '<div style="color:var(--ink3,#9aa4ae);margin-top:4px">数据时间 ' + rep.generated_at + '</div>' : ''), 12000);
      return;
    }
    var starred = [], other = 0;
    updated.forEach(function (u) {
      if (isStarred && isStarred(u)) starred.push(u); else other++;
    });
    var h = '<b>站点数据已更新</b><div style="margin-top:6px">';
    if (starred.length) {
      h += '<div style="margin-bottom:4px">以下 <b>' + starred.length + '</b> 只星标基金更新了季度数据：</div>';
      starred.slice(0, 12).forEach(function (u) {
        h += '<div style="padding:2px 0"><span style="color:#d4a017">★</span> ' + (u.name || u.code) +
          ' <span style="color:var(--ink3,#8a97a3)">→ ' + (u.qlabel || u.period) + '</span></div>';
      });
      if (starred.length > 12) h += '<div style="color:var(--ink3,#8a97a3)">… 等 ' + starred.length + ' 只</div>';
    } else {
      h += '<div>本次更新了 <b>' + updated.length + '</b> 只基金的季度披露。</div>';
    }
    if (other && starred.length) h += '<div style="color:var(--ink3,#8a97a3);margin-top:4px">另有 ' + other + ' 只非星标基金同步更新。</div>';
    h += '</div><div style="color:var(--ink3,#9aa4ae);margin-top:6px">报告时间 ' + (rep.generated_at || '') + '</div>';
    dialog(h, 25000);
  }

  /* 统一一键触发云端 workflow（13F 与 基金季报共用） */
  function triggerWorkflow(opts) {
    var wf = opts.workflow;
    var toolKey = opts.toolKey;
    var reportPath = opts.reportPath || './update_report.json';
    var prevGen = opts.prevGen || '';
    var label = opts.label || '站点数据';
    var onDone = opts.onDone || function () {};

    dispatch(wf, function (ok, msg, prevId) {
      if (!ok) {
        if (msg && msg !== '未配置 Token') {
          dialog('<b>未能触发云端更新</b><div style="color:var(--ink3,#5a6b7d);margin-top:4px">' + msg + '</div>', 12000);
        }
        onDone(false);
        return;
      }
      dialog('<b>云端更新已启动</b><div style="color:var(--ink3,#5a6b7d);margin-top:4px">GitHub Actions 正在抓取最新' + label +
        '、复权行情并重建数据（预计 2–5 分钟），完成后页面将自动刷新。</div>', 0);
      pollRun(wf, function (conclusion, runUrl) {
        if (conclusion !== 'success') {
          var link = runUrl ? ' <a href="' + runUrl + '" target="_blank">查看日志</a>' : '';
          dialog('<b>云端更新结束：' + conclusion + '</b><div style="color:var(--ink3,#5a6b7d);margin-top:4px">请稍后重试。' + link + '</div>', 18000);
          onDone(false);
          return;
        }
        dialog('<b>数据重建完成，等待 Pages 发布…</b><div style="color:var(--ink3,#5a6b7d);margin-top:4px">即将自动刷新页面展示最新数据。</div>', 0);
        waitReport(reportPath, prevGen, function (report) {
          onDone(true);
          finish(toolKey, report || { updated: [] });
        });
      }, {
        prevId: prevId,
        onStatus: function (st, runUrl) {
          var stTxt = st === 'queued' ? '排队中…' : (st === 'in_progress' ? '正在执行抓取与复权计算…' : st);
          var link = runUrl ? '<div style="margin-top:4px"><a href="' + runUrl + '" target="_blank">查看 GitHub Actions 进度 ↗</a></div>' : '';
          dialog('<b>云端更新进行中</b><div style="color:var(--ink3,#5a6b7d);margin-top:4px">' + stTxt + '</div>' + link, 0);
        }
      });
    });
  }

  /* jijin: 串行轻量检测星标基金是否有新季报（修复并发覆盖全局变量的竞态 bug） */
  function checkPingzhong(funds, onDone) {
    var out = [], checked = 0;
    var queue = (funds || []).slice(0, 15);
    function next() {
      var f = queue.shift();
      if (!f) { onDone({ updated: out, checked: checked }); return; }
      window.Data_assetAllocation = null;
      var sc = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () { fin(); }, 5000);
      function fin() {
        if (done) return; done = true;
        clearTimeout(timer);
        if (sc.parentNode) sc.parentNode.removeChild(sc);
        checked++;
        setTimeout(next, 30);
      }
      sc.onload = function () {
        try {
          var aa = window.Data_assetAllocation;
          var cats = aa && aa.categories;
          if (cats && cats.length) {
            var latest = String(cats[cats.length - 1]).slice(0, 10);
            var cur = String(f.updated || '').slice(0, 10);
            if (/^\d{4}-\d{2}-\d{2}$/.test(latest) && latest > cur) {
              out.push({
                code: f.code, name: f.name, period: latest,
                qlabel: latest.slice(0, 4) + 'Q' + (Math.floor((parseInt(latest.slice(5, 7), 10) - 1) / 3) + 1)
              });
            }
          }
        } catch (e) {}
        fin();
      };
      sc.onerror = fin;
      sc.src = 'https://fund.eastmoney.com/pingzhongdata/' + f.code + '.js?t=' + Date.now();
      document.head.appendChild(sc);
    }
    next();
  }

  return {
    dialog: dialog, pat: pat, patPrompt: patPrompt, dispatch: dispatch,
    pollRun: pollRun, waitReport: waitReport, finish: finish,
    showStoredReport: showStoredReport, triggerWorkflow: triggerWorkflow,
    checkPingzhong: checkPingzhong
  };
})();
