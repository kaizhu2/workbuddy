/* 右上角「更新」：触发 GitHub Actions 全量重新抓取汽车数据
 * （品牌销量 → 乘联分会月度 → 周度 → 周订单 → auto/data/*.js）。
 * 数据与页面分离，触发 workflow 后等它跑完、拿到新 data.js 再自动刷新页面。
 */
(function () {
  var OWNER = 'kaizhu2', REPO = 'workbuddy', WF = 'auto-data-update.yml', BRANCH = 'main';
  /* GitHub Token 仅保存在本机 localStorage；未配置时不提交，云端 Actions 会定时兜底 */
  var PAT_KEY = 'wb_gh_pat';
  function getPat() {
    try { return localStorage.getItem(PAT_KEY) || localStorage.getItem('longshort_gh_token') || localStorage.getItem('stock_gh_token') || ''; }
    catch (e) { return ''; }
  }
  var API = 'https://api.github.com/repos/' + OWNER + '/' + REPO;
  var LS = 'autoUpdRun';

  var btn = document.getElementById('refreshBtn');
  var msg = document.getElementById('updMsg');
  var stamp = document.getElementById('updStamp');
  if (!btn) return;

  var busy = false, timer = null;

  function meta() { return (window.BRAND_DATA && window.BRAND_DATA.meta) || {}; }

  function showStamp() {
    var m = meta();
    if (!stamp) return;
    var g = (m.generated_at || '').slice(0, 16);
    var d = m.data_date || '—';
    stamp.innerHTML = '数据 <b>' + d + '</b>' + (g ? ' · 生成 ' + g.slice(5) : '');
  }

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
    var tk = getPat();
    if (!tk) { var e = new Error('未配置 GitHub Token'); e.status = 401; return Promise.reject(e); }
    opt = opt || {};
    opt.headers = Object.assign({
      'Authorization': 'Bearer ' + getPat(),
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

  /* 跑完后 data.js 还要等 Pages 部署，这里轮询直到拿到新的 generated_at 再刷新；
     若 90 秒内一直没变，说明本次数据源没出新数据（无增量），不必刷新 */
  function waitFresh(prev, t0, tries) {
    fetch('./data/brand_data.js?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (txt) {
      var m = /"generated_at":"([^"]+)"/.exec(txt);
      if (m && prev && m[1] !== prev) {
        say('<div class="hd2">数据已更新</div>用时 ' + elapsed(t0) + '，正在刷新页面…');
        setTimeout(reloadFresh, 700);
        return;
      }
      if (tries <= 0) {
        say('<div class="hd2">已是最新</div>用时 ' + elapsed(t0) + '，数据源暂无新增（无增量），页面无需刷新。');
        setTimeout(hide, 6000);
        return;
      }
      say('<div class="hd2">数据已更新</div>等待 Pages 部署 · 已 ' + elapsed(t0) +
        '<br><span style="color:#8b949e">通常 30–60 秒，拿到新文件后自动刷新</span>');
      setTimeout(function () { waitFresh(prev, t0, tries - 1); }, 15000);
    }).catch(function () { setTimeout(reloadFresh, 800); });
  }

  function finish(ok, run, t0) {
    clearTimeout(timer); timer = null;
    localStorage.removeItem(LS);
    setBusy(false);
    if (ok) {
      waitFresh(meta().generated_at || '', t0, 6);
    } else {
      say('<div class="hd2">更新失败</div>GitHub Actions 执行未通过，' +
        (run ? '<a href="' + run.html_url + '" target="_blank" rel="noopener">查看日志</a>' : '请稍后重试') + '。');
    }
  }

  function poll(runId, t0) {
    api('/actions/runs/' + runId).then(function (r) {
      if (r.status === 'completed') return finish(r.conclusion === 'success', r, t0);
      say('<div class="hd2">正在更新</div>' + (r.status === 'queued' ? '排队中' : '抓取与计算中') +
        ' · 已 ' + elapsed(t0) + '<br><span style="color:#8b949e">重新抓取全部汽车数据（品牌/乘联会/中汽协/保有量/出口/车型/备案），通常 3–8 分钟</span>');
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
    if (!getPat()) {
      var v = window.prompt('请输入 GitHub Personal Access Token（需 Actions: write 权限，仅保存在本机浏览器）：');
      if (v && v.trim()) { try { localStorage.setItem(PAT_KEY, v.trim()); } catch (e) {} }
      else { say('<div class="hd2">需要 Token</div>请配置 GitHub Token 后再更新。', 'err'); setTimeout(hide, 6000); return; }
    }
    var last = +(localStorage.getItem('autoUpdAt') || 0);
    if (Date.now() - last < 90000) {
      say('<div class="hd2">刚刚已提交</div>一次更新正在进行，请等它跑完再点。', 'err');
      setTimeout(hide, 4000);
      return;
    }
    localStorage.setItem('autoUpdAt', Date.now());
    var t0 = Date.now();
    setBusy(true, '提交中…');
    say('<div class="hd2">正在提交</div>向 GitHub Actions 发起一次数据刷新…');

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
            localStorage.setItem(LS, JSON.stringify({ id: run.id, t0: t0 }));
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
      localStorage.removeItem('autoUpdAt');
      if (e.status === 401 || e.status === 403) {
        try { localStorage.removeItem(PAT_KEY); } catch (e2) {}
        say('<div class="hd2">无权限</div>token 失效或没有 workflow 权限（需要 Actions: write）。', 'err');
      } else if (e.status === 404) {
        say('<div class="hd2">找不到工作流</div>确认 ' + WF + ' 已合并到 ' + BRANCH + ' 分支。', 'err');
      } else {
        say('<div class="hd2">提交失败</div>' + e.message, 'err');
      }
    });
  }

  btn.addEventListener('click', trigger);

  /* 刷新页面时若上一次更新还在跑，继续显示进度 */
  (function resume() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) {}
    if (!s || !s.id || Date.now() - s.t0 > 45 * 60000) { localStorage.removeItem(LS); return; }
    setBusy(true, '更新中…');
    poll(s.id, s.t0);
  })();

  showStamp();
  document.addEventListener('click', function (e) {
    if (msg && msg.classList.contains('on') && !msg.contains(e.target) && e.target !== btn && !btn.contains(e.target)) hide();
  });
})();
