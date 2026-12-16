/* 财经日历「更新」：触发 GitHub Actions 重算日历数据（与全站 WBUpdate 同一套视觉与 Token 机制）
 * 数据为离线快照 calendar/data/calendar_data.json，点更新触发 workflow，跑完等 Pages 部署后自动刷新。
 * Token 走全站 localStorage 键 wb_gh_pat（兼容历史键），不在源码中硬编码明文 PAT。
 */
(function () {
  var OWNER = 'kaizhu2', REPO = 'workbuddy', WF = 'calendar-data-update.yml', BRANCH = 'main';
  function getTok() {
    try {
      return localStorage.getItem('wb_gh_pat') ||
             localStorage.getItem('longshort_gh_token') ||
             localStorage.getItem('stock_gh_token') || '';
    } catch (e) { return ''; }
  }
  var API = 'https://api.github.com/repos/' + OWNER + '/' + REPO;
  var LS = 'calUpdRun';

  var btn = document.getElementById('refreshBtn');
  var msg = document.getElementById('updMsg');
  var stamp = document.getElementById('updStamp');
  if (!btn) return;

  var busy = false, timer = null;

  function meta() { return (window.CAL_DATA && window.CAL_DATA.meta) || {}; }

  function showStamp() {
    if (!stamp) return;
    var g = (meta().generated_at || '').slice(0, 16);
    var today = meta().today || '';
    if (!today && !g) { stamp.textContent = ''; return; }
    stamp.innerHTML = '数据 <b>' + today + '</b>' + (g ? ' · 更新 ' + g.slice(5) : '');
  }
  window.CALStamp = showStamp;

  function say(html, kind) {
    if (!msg) return;
    msg.className = 'upd-msg on' + (kind ? ' ' + kind : '');
    msg.innerHTML = html;
  }
  function hide() { if (msg) msg.className = 'upd-msg'; }

  function setBusy(b, label) {
    busy = b;
    btn.disabled = b;
    btn.classList.toggle('busy', b);
    btn.querySelector('.tx').textContent = b ? (label || '更新中…') : '更新';
  }

  function api(path, opt) {
    opt = opt || {};
    var tok = getTok();
    if (!tok) {
      var e = new Error('未配置 GitHub Token'); e.status = 401;
      return Promise.reject(e);
    }
    opt.headers = Object.assign({
      'Authorization': 'Bearer ' + tok,
      'Accept': 'application/vnd.github+json'
    }, opt.headers || {});
    return fetch(API + path, opt).then(function (r) {
      if (r.status === 204) return null;
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error((j && j.message) || ('HTTP ' + r.status)); e.status = r.status; throw e; }
        return j;
      });
    });
  }

  function elapsed(t0) {
    var s = Math.max(0, Math.round((Date.now() - t0) / 1000));
    var m = Math.floor(s / 60);
    return m ? m + ' 分 ' + (s % 60) + ' 秒' : s + ' 秒';
  }

  function reloadFresh() { location.replace(location.pathname + '?fresh=' + Date.now()); }

  function waitFresh(prev, t0, tries) {
    fetch('./data/calendar_data.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var g = (j && j.meta && j.meta.generated_at) || '';
        if (g && prev && g !== prev) {
          say('<div class="hd2">数据已更新</div>用时 ' + elapsed(t0) + '，正在刷新页面…');
          setTimeout(reloadFresh, 700);
          return;
        }
        if (tries <= 0) {
          say('<div class="hd2">已是最新</div>用时 ' + elapsed(t0) + '，数据源暂无新增，无需刷新。');
          setTimeout(hide, 6000);
          return;
        }
        say('<div class="hd2">数据已更新</div>等待 Pages 部署 · 已 ' + elapsed(t0) +
          '<br><span style="opacity:.7">通常 30–90 秒，拿到新文件后自动刷新</span>');
        setTimeout(function () { waitFresh(prev, t0, tries - 1); }, 15000);
      })
      .catch(function () { setTimeout(reloadFresh, 800); });
  }

  function finish(ok, run, t0) {
    clearTimeout(timer); timer = null;
    try { localStorage.removeItem(LS); } catch (e) {}
    setBusy(false);
    if (ok) {
      waitFresh(meta().generated_at || '', t0, 6);
    } else {
      say('<div class="hd2">更新失败</div>GitHub Actions 执行未通过，' +
        (run ? '<a href="' + run.html_url + '" target="_blank" rel="noopener">查看日志</a>' : '请稍后重试') + '。', 'err');
    }
  }

  function poll(runId, t0) {
    api('/actions/runs/' + runId).then(function (r) {
      if (r.status === 'completed') return finish(r.conclusion === 'success', r, t0);
      say('<div class="hd2">正在更新</div>' + (r.status === 'queued' ? '排队中' : '抓取与计算中') +
        ' · 已 ' + elapsed(t0) + '<br><span style="opacity:.7">重新推算宏观 / 指数 / 解禁 / IPO / 业绩事件</span>');
      timer = setTimeout(function () { poll(runId, t0); }, 10000);
    }).catch(function (e) {
      say('<div class="hd2">状态查询失败</div>' + e.message + '（可稍后在 Actions 页查看）', 'err');
      timer = setTimeout(function () { poll(runId, t0); }, 20000);
    });
  }

  function findRun(t0) {
    return api('/actions/runs?per_page=20').then(function (j) {
      var runs = (j.workflow_runs || []).filter(function (r) {
        return r.path && r.path.indexOf(WF) >= 0 && r.head_branch === BRANCH;
      });
      for (var i = 0; i < runs.length; i++) {
        var c = Date.parse(runs[i].created_at || runs[i].run_started_at || 0);
        if (c >= t0 - 120000) return runs[i];
      }
      return null;
    });
  }

  function trigger() {
    if (busy) return;
    if (!getTok()) {
      var tok = (window.prompt('配置 GitHub Token 以更新数据（仅需一次，浏览器本地保存，全站通用）：\n\n在 https://github.com/settings/tokens 生成，需 repo + workflow 权限。', '') || '').trim();
      if (!tok) { say('<div class="hd2">未配置 Token</div>已取消。', 'err'); return; }
      try { localStorage.setItem('wb_gh_pat', tok); } catch (e) {}
    }
    var last = 0;
    try { last = +(localStorage.getItem('calUpdAt') || 0); } catch (e) {}
    if (Date.now() - last < 90000) {
      say('<div class="hd2">刚刚已提交</div>一次更新正在进行，请等它跑完再点。', 'err');
      setTimeout(hide, 4000);
      return;
    }
    try { localStorage.setItem('calUpdAt', Date.now()); } catch (e) {}
    var t0 = Date.now();
    setBusy(true, '提交中…');
    say('<div class="hd2">正在提交</div>向 GitHub Actions 发起一次日历数据刷新…');

    api('/actions/workflows/' + WF + '/dispatches', {
      method: 'POST',
      body: JSON.stringify({ ref: BRANCH })
    }).then(function () {
      setBusy(true, '排队中…');
      say('<div class="hd2">已提交</div>等待 GitHub 分配执行机…');
      var tries = 0;
      (function wait() {
        findRun(t0).then(function (run) {
          if (run) {
            try { localStorage.setItem(LS, JSON.stringify({ id: run.id, t0: t0 })); } catch (e) {}
            setBusy(true, '更新中…');
            poll(run.id, t0);
          } else if (++tries < 12) {
            timer = setTimeout(wait, 5000);
          } else {
            finish(false, null, t0);
          }
        }).catch(function (e) {
          finish(false, null, t0);
          say('<div class="hd2">提交后查询失败</div>' + e.message, 'err');
        });
      })();
    }).catch(function (e) {
      setBusy(false);
      try { localStorage.removeItem('calUpdAt'); } catch (err) {}
      if (e.status === 401 || e.status === 403) {
        say('<div class="hd2">无权限</div>token 失效或没有 workflow 权限（需要 Actions: write）。', 'err');
      } else if (e.status === 404) {
        say('<div class="hd2">找不到工作流</div>确认 ' + WF + ' 已合并到 ' + BRANCH + ' 分支。', 'err');
      } else {
        say('<div class="hd2">提交失败</div>' + e.message, 'err');
      }
    });
  }

  btn.addEventListener('click', trigger);

  (function resume() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) {}
    if (!s || !s.id || Date.now() - s.t0 > 45 * 60000) { try { localStorage.removeItem(LS); } catch (e) {} return; }
    setBusy(true, '更新中…');
    poll(s.id, s.t0);
  })();

  showStamp();
  document.addEventListener('click', function (e) {
    if (msg && msg.classList.contains('on') && !msg.contains(e.target) && e.target !== btn && !btn.contains(e.target)) hide();
  });
})();
