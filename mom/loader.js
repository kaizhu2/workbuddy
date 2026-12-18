/* 统一共享导航栏、上传弹窗与无缓存数据加载器 (mom/loader.js) */
(function () {
  'use strict';

  var page = document.body.getAttribute('data-page') || 'overview';

  var NAV_ITEMS = [
    { id: 'overview', href: './index.html',    label: '总览与业绩' },
    { id: 'risk',     href: './risk.html',     label: '风险与效率' },
    { id: 'holdings', href: './holdings.html', label: '持仓与重合度' },
    { id: 'trades',   href: './trades.html',   label: '交易明细' },
    { id: 'managers', href: './managers.html', label: '管理人透视' }
  ];

  // 注入统一顶栏
  var headerHost = document.getElementById('appHeader');
  if (headerHost) {
    headerHost.innerHTML =
      '<div class="hd">' +
        '<a class="logo" href="../index.html" title="返回主页"><i></i>HK RESEARCH DESK <span>MoM 投研监控看板</span></a>' +
        '<nav id="nav">' +
          NAV_ITEMS.map(function (it) {
            return '<a href="' + it.href + '"' + (it.id === page ? ' class="on"' : '') + '>' + it.label + '</a>';
          }).join('') +
        '</nav>' +
        '<div class="sp"></div>' +
        '<div class="hd-ctrl">' +
          '<label style="font-size:11.5px;color:var(--ink3);font-weight:600">截面日期</label>' +
          '<select id="globalDate" class="sel" title="切换查看的业绩与持仓截面日期"></select>' +
          '<button id="openUploadBtn" class="btn-upload" title="上传 Excel 至 GitHub 自动更新对应日期数据">↑ 上传 Excel 更新</button>' +
        '</div>' +
      '</div>';
  }

  // 注入统一上传弹窗
  var modalHost = document.getElementById('uploadModalHost');
  if (modalHost) {
    modalHost.innerHTML =
      '<div class="modal-mask" id="uploadModal">' +
        '<div class="modal">' +
          '<div class="modal-hd">' +
            '<h3>上传每日 Excel · 自动推送至 GitHub 更新</h3>' +
            '<button class="modal-close" id="closeUploadBtn">×</button>' +
          '</div>' +
          '<div class="modal-bd">' +
            '<div>支持同时拖入多份同格式日报 Excel（批量打包为单次提交）：</div>' +
            '<ul style="margin:6px 0 10px;padding-left:18px">' +
              '<li><b>1号组合</b>（平安量化 / Invesco / BNP / 富国）：命名为 <code>YYYYMMDD.xlsx</code></li>' +
              '<li><b>2号组合</b>（平安资管 / CICC / 大成 / 汇添富 / MSAM）：命名为 <code>YYYYMMDD.hk2.xlsx</code></li>' +
            '</ul>' +
            '<div style="margin-bottom:10px">' +
              '<label style="font-size:11.5px;font-weight:600;color:var(--ink3);display:block;margin-bottom:4px">GitHub Token（仅保存在本机浏览器 localStorage，不写入代码库）</label>' +
              '<div style="display:flex;gap:6px">' +
                '<input id="ghTokenInp" class="inp" type="password" placeholder="粘贴 GitHub Token" style="flex:1">' +
                '<button id="saveTokenBtn" class="btn-sec" type="button">保存 Token</button>' +
              '</div>' +
            '</div>' +
            '<div class="dropzone" id="dropzone">' +
              '<div style="font-weight:700;font-size:13.5px;color:var(--ink)">点击选择或拖拽 Excel 文件到此处</div>' +
              '<div style="font-size:11.5px;color:var(--ink3);margin-top:4px">例如：20261218.xlsx、20261218.hk2.xlsx</div>' +
              '<input id="fileInput" type="file" accept=".xlsx" multiple style="display:none">' +
            '</div>' +
            '<div class="file-list" id="fileList"></div>' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:10px">' +
              '<a href="https://github.com/kaizhu2/workbuddy/upload/main/mom/raw" target="_blank" rel="noopener" style="font-size:12px;font-weight:600">↗ 或直接打开 GitHub 网页端上传目录</a>' +
              '<div style="display:flex;gap:8px">' +
                '<button id="triggerWfBtn" class="btn-sec" type="button" title="手动触发 mom-data-update.yml 重新构建">↻ 仅触发重建</button>' +
                '<button id="startUploadBtn" class="btn" type="button" disabled>上传并自动更新</button>' +
              '</div>' +
            '</div>' +
            '<div class="upload-log" id="uploadLog"></div>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  // 注入统一页脚
  var footHost = document.getElementById('appFooter');
  if (footHost) {
    footHost.innerHTML =
      '<div><b>MoM 投研监控看板</b> · 数据源：<code>mom/raw/YYYYMMDD.xlsx</code>（1号组合）与 <code>mom/raw/YYYYMMDD.hk2.xlsx</code>（2号组合）。' +
      '向 GitHub <code>mom/raw/</code> 上传同格式 Excel 后，Actions（<code>mom-data-update.yml</code>）自动合并刷新。</div>' +
      '<div id="footMeta" style="margin-top:6px"></div>';
  }

  // 无缓存加载 data.json -> 再加载 app.js & upload.js
  var bust = '?v=' + Date.now();
  function loadScripts() {
    ['./app.js', './upload.js'].forEach(function (src) {
      var s = document.createElement('script');
      s.src = src + bust;
      s.async = false;
      document.body.appendChild(s);
    });
  }
  fetch('./data.json' + bust, { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) { window.MOM_DATA = d; loadScripts(); })
    .catch(function () {
      var s = document.createElement('script');
      s.src = './data.js' + bust;
      s.onload = loadScripts;
      document.body.appendChild(s);
    });
})();
