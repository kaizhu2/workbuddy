/* MoM Excel 自动上传与 GitHub Actions 触发接口 (mom/upload.js)
 * 支持：
 *   1) 在页面直接拖拽上传 YYYYMMDD.xlsx / YYYYMMDD.hk2.xlsx 到 kaizhu2/workbuddy/mom/raw/
 *   2) 自动触发 .github/workflows/mom-data-update.yml 并实时轮询构建状态
 *   3) Token 统一读写浏览器 localStorage('wb_gh_pat')，不在源码中硬编码明文 PAT
 */
(function () {
  'use strict';

  var OWNER = 'kaizhu2', REPO = 'workbuddy', BRANCH = 'main', WF = 'mom-data-update.yml';
  var API = 'https://api.github.com/repos/' + OWNER + '/' + REPO;

  var modal = document.getElementById('uploadModal');
  var openBtn = document.getElementById('openUploadBtn');
  var closeBtn = document.getElementById('closeUploadBtn');
  var tokInp = document.getElementById('ghTokenInp');
  var saveTokBtn = document.getElementById('saveTokenBtn');
  var dropzone = document.getElementById('dropzone');
  var fileInput = document.getElementById('fileInput');
  var fileList = document.getElementById('fileList');
  var startBtn = document.getElementById('startUploadBtn');
  var triggerBtn = document.getElementById('triggerWfBtn');
  var logBox = document.getElementById('uploadLog');

  if (!modal || !openBtn) return;

  var pendingFiles = [];

  function getTok() {
    try {
      return localStorage.getItem('wb_gh_pat') ||
             localStorage.getItem('longshort_gh_token') ||
             localStorage.getItem('stock_gh_token') || '';
    } catch (e) { return ''; }
  }
  function setTok(v) {
    try { localStorage.setItem('wb_gh_pat', v.trim()); } catch (e) {}
  }

  function log(msg, isErr) {
    logBox.classList.add('on');
    var div = document.createElement('div');
    div.style.color = isErr ? '#c8322b' : '';
    div.innerHTML = '[' + new Date().toLocaleTimeString('zh-CN', { hour12: false }) + '] ' + msg;
    logBox.appendChild(div);
    logBox.scrollTop = logBox.scrollHeight;
  }

  function validateName(name) {
    return /^\d{8}(\.hk2)?\.xlsx$/i.test(name);
  }

  function renderFileList() {
    if (!pendingFiles.length) {
      fileList.innerHTML = '';
      startBtn.disabled = true;
      return;
    }
    fileList.innerHTML = pendingFiles.map(function (f, idx) {
      var ok = validateName(f.name);
      var badge = ok
        ? (/\.hk2\.xlsx$/i.test(f.name) ? '<span class="tag p2">2号组合</span>' : '<span class="tag p1">1号组合</span>')
        : '<span class="tag warn">命名需为 YYYYMMDD.xlsx 或 YYYYMMDD.hk2.xlsx</span>';
      return '<div class="file-item"><span><b>' + f.name + '</b> (' + (f.size / 1024).toFixed(0) + ' KB) ' + badge + '</span>' +
        '<button type="button" data-i="' + idx + '" style="border:0;background:none;color:var(--ink3);cursor:pointer;font-size:15px">×</button></div>';
    }).join('');
    fileList.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        pendingFiles.splice(Number(b.getAttribute('data-i')), 1);
        renderFileList();
      });
    });
    startBtn.disabled = !pendingFiles.some(function (f) { return validateName(f.name); });
  }

  function addFiles(files) {
    Array.prototype.forEach.call(files, function (f) {
      if (!pendingFiles.some(function (x) { return x.name === f.name; })) pendingFiles.push(f);
    });
    renderFileList();
  }

  function readBase64(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var res = String(reader.result || '');
        resolve(res.slice(res.indexOf(',') + 1));
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function ghFetch(path, opt) {
    var tok = getTok();
    if (!tok) return Promise.reject(new Error('请先输入并保存 GitHub Token'));
    opt = opt || {};
    opt.headers = Object.assign({
      'Authorization': 'Bearer ' + tok,
      'Accept': 'application/vnd.github+json'
    }, opt.headers || {});
    return fetch(API + path, opt).then(function (r) {
      if (r.status === 204) return {};
      return r.json().then(function (j) {
        if (!r.ok) {
          var err = new Error(j && j.message ? j.message : ('HTTP ' + r.status));
          err.status = r.status;
          throw err;
        }
        return j;
      });
    });
  }

  async function uploadSingleFile(file) {
    var path = 'mom/raw/' + file.name;
    var sha = null;
    try {
      var existing = await ghFetch('/contents/' + encodeURIComponent(path).replace(/%2F/g, '/') + '?ref=' + BRANCH);
      sha = existing.sha;
    } catch (e) {
      if (e.status !== 404) throw e;
    }
    var content = await readBase64(file);
    var body = {
      message: 'data(mom): upload ' + file.name,
      content: content,
      branch: BRANCH
    };
    if (sha) body.sha = sha;
    await ghFetch('/contents/' + encodeURIComponent(path).replace(/%2F/g, '/'), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  }

  async function pollWorkflow() {
    log('等待 GitHub Actions (<code>' + WF + '</code>) 自动解析合并…');
    for (var i = 0; i < 30; i++) {
      await new Promise(function (r) { setTimeout(r, 5000); });
      try {
        var res = await ghFetch('/actions/workflows/' + WF + '/runs?branch=' + BRANCH + '&per_page=1');
        var run = res.workflow_runs && res.workflow_runs[0];
        if (!run) continue;
        if (run.status === 'completed') {
          if (run.conclusion === 'success') {
            log('<b>构建成功！</b>GitHub Pages 约 20–40 秒生效，即将自动刷新页面…');
            setTimeout(function () { location.reload(); }, 15000);
          } else {
            log('构建结束但状态为：' + run.conclusion + '（<a href="' + run.html_url + '" target="_blank">查看日志</a>）', true);
          }
          return;
        } else {
          log('Actions 状态：' + run.status + '…');
        }
      } catch (e) {
        log('轮询状态失败：' + e.message, true);
        return;
      }
    }
    log('轮询超时，请稍后手动刷新页面查看最新数据。');
  }

  openBtn.addEventListener('click', function () {
    tokInp.value = getTok();
    modal.classList.add('open');
  });
  closeBtn.addEventListener('click', function () { modal.classList.remove('open'); });
  modal.addEventListener('click', function (e) { if (e.target === modal) modal.classList.remove('open'); });

  saveTokBtn.addEventListener('click', function () {
    setTok(tokInp.value);
    log('GitHub Token 已保存到本机浏览器。');
  });

  dropzone.addEventListener('click', function () { fileInput.click(); });
  fileInput.addEventListener('change', function () { addFiles(this.files); this.value = ''; });
  dropzone.addEventListener('dragover', function (e) { e.preventDefault(); dropzone.classList.add('over'); });
  dropzone.addEventListener('dragleave', function () { dropzone.classList.remove('over'); });
  dropzone.addEventListener('drop', function (e) {
    e.preventDefault();
    dropzone.classList.remove('over');
    addFiles(e.dataTransfer.files);
  });

  startBtn.addEventListener('click', async function () {
    if (tokInp.value.trim()) setTok(tokInp.value);
    var valid = pendingFiles.filter(function (f) { return validateName(f.name); });
    if (!valid.length) return;
    startBtn.disabled = true;
    logBox.innerHTML = '';
    try {
      for (var i = 0; i < valid.length; i++) {
        log('正在上传 <b>' + valid[i].name + '</b> 至 <code>mom/raw/</code>…');
        await uploadSingleFile(valid[i]);
        log('✓ 已上传 <b>' + valid[i].name + '</b>');
      }
      pendingFiles = [];
      renderFileList();
      await pollWorkflow();
    } catch (e) {
      log('上传失败：' + e.message, true);
    } finally {
      startBtn.disabled = !pendingFiles.length;
    }
  });

  triggerBtn.addEventListener('click', async function () {
    if (tokInp.value.trim()) setTok(tokInp.value);
    logBox.innerHTML = '';
    try {
      log('正在触发 <code>' + WF + '</code> 重建数据…');
      await ghFetch('/actions/workflows/' + WF + '/dispatches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: BRANCH })
      });
      await pollWorkflow();
    } catch (e) {
      log('触发失败：' + e.message, true);
    }
  });
})();
