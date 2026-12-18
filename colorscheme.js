/*!
 * colorscheme.js — 全站涨跌配色统一开关（A股红涨 / 港美绿涨）
 *
 * 设计参照 theme.js（夜间模式）：主页持有开关，子页面只应用不显示。
 *
 * 引入（每个页面 <head>，尽早执行以防闪色）:
 *   <script src="【相对】colorscheme.js"></script>
 *
 * 开关按钮只显示在首页：以 <body data-color-control="1"> 显式标记为准。
 *
 * 状态: localStorage['desk_updown'] = 'cn' | 'hk'
 *   cn = A股色：涨红跌绿（--up:#c8322b / --down:#1f8a5f），默认
 *   hk = 港美色：涨绿跌红（--up:#12874a / --down:#c8362b）
 *
 * 实现方式：在 document.documentElement 上以 inline style 设置 --up/--down，
 * 优先级高于各页面 CSS :root 里写死的值，从而实现「主页一处切换、全站跟随」。
 *
 * 供 JS 图表读取当前色值（因部分图表用 canvas/ECharts 常量而非 CSS 变量）:
 *   window.WB.upColor()   -> '#c8322b' / '#12874a'
 *   window.WB.downColor() -> '#1f8a5f' / '#c8362b'
 * 切换时派发 window 事件 'desk-updown-change'，detail = { mode, up, down }。
 */
(function () {
  'use strict';
  var KEY = 'desk_updown';
  var CN = { up: '#c8322b', down: '#1f8a5f' };  // A股：红涨绿跌
  var HK = { up: '#12874a', down: '#c8362b' };  // 港美：绿涨红跌

  function stored() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  function mode() {
    return stored() === 'hk' ? 'hk' : 'cn';
  }
  function palette(m) {
    return m === 'hk' ? HK : CN;
  }
  function apply(m) {
    var p = palette(m);
    try {
      var r = document.documentElement;
      r.style.setProperty('--up', p.up);
      r.style.setProperty('--down', p.down);
      r.setAttribute('data-updown', m);
    } catch (e) {}
  }

  // 尽早应用（脚本在 head 执行时 documentElement 已存在）
  apply(mode());

  // 暴露给图表脚本读取当前色值
  window.WB = window.WB || {};
  window.WB.upColor = function () { return palette(mode()).up; };
  window.WB.downColor = function () { return palette(mode()).down; };
  window.WB.updownMode = mode;

  // ---------- 统一状态桥接 ----------
  // 站内还存在一套旧的涨跌色状态 hkdesk.colorMode（unified-echarts.js 图表取色、
  // 各页 hkdesk:colormode 重绘监听）。主页开关是唯一入口，这里把 desk_updown
  // 同步到旧状态键并派发事件，确保硬编码颜色的 ECharts 图表与重绘逻辑一并跟随。
  function syncLegacy(m, broadcast) {
    try { localStorage.setItem('hkdesk.colorMode', m); } catch (e) {}
    if (broadcast) {
      try {
        window.dispatchEvent(new CustomEvent('hkdesk:colormode', { detail: { mode: m } }));
      } catch (e) {}
    }
  }
  // 初始化即对齐一次，让以旧状态键取色的图表读到的值与主页一致
  syncLegacy(mode(), false);
  // 主页开关切换时同步旧状态 + 通知图表重绘
  window.addEventListener('desk-updown-change', function (e) {
    var m = (e && e.detail && e.detail.mode) || mode();
    syncLegacy(m, true);
  });

  function isHomePage() {
    return !!(document.body && document.body.getAttribute('data-color-control') === '1');
  }

  // 绑定按钮行为（静态按钮或动态创建的按钮都走这里）
  // 用独立的 click handler 记录标记，支持脚本被重复加载时重新绑定，避免"按钮在但点不动"。
  function bind(btn) {
    if (!btn) return;
    btn.type = 'button';
    function render() {
      var m = mode();
      btn.setAttribute('data-updown', m);   // 驱动按钮底色
      btn.innerHTML = m === 'hk'
        ? '<span style="color:#12874a;display:inline">●</span><span style="display:inline">港美色·绿涨</span>'
        : '<span style="color:#c8322b;display:inline">●</span><span style="display:inline">A股色·红涨</span>';
      btn.title = m === 'hk' ? '当前港美色（绿涨红跌），点击切换为 A股色（红涨绿跌）'
                             : '当前 A股色（红涨绿跌），点击切换为 港美色（绿涨红跌）';
    }
    render();
    // 若已绑定过则不再重复挂载，避免多次触发
    if (btn.dataset.udBound === '1') return;
    btn.dataset.udBound = '1';
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var next = mode() === 'cn' ? 'hk' : 'cn';
      try { localStorage.setItem(KEY, next); } catch (err) {}
      apply(next);
      render();
      // 点击反馈：短暂高亮动画
      btn.classList.remove('flash');
      void btn.offsetWidth;
      btn.classList.add('flash');
      var p = palette(next);
      window.dispatchEvent(new CustomEvent('desk-updown-change', {
        detail: { mode: next, up: p.up, down: p.down }
      }));
    });
  }

  function inject() {
    // 优先复用 HTML 里的静态按钮（固定位于夜间开关旁），只绑定事件。
    var existing = document.getElementById('updownToggle');
    if (existing) { bind(existing); return; }

    if (!isHomePage()) return;
    // 兼容：若某些页面没有静态按钮，则动态创建并紧邻夜间开关放置。
    var header = document.querySelector('header .hd') || document.querySelector('header') || document.body;
    var btn = document.createElement('button');
    btn.id = 'updownToggle';
    btn.style.cssText = 'display:inline-flex;align-items:center;gap:5px;' +
      'background:transparent;border:1px solid var(--line,#dde3e9);border-radius:8px;' +
      'padding:5px 9px;font-size:13px;line-height:1;cursor:pointer;color:var(--ink,#333);' +
      'white-space:nowrap;transition:background .15s';
    bind(btn);
    var themeBtn = document.getElementById('themeToggle');
    var box = document.getElementById('deskToggles');
    if (box) box.appendChild(btn);
    else if (themeBtn && themeBtn.parentNode) themeBtn.parentNode.insertBefore(btn, themeBtn.nextSibling);
    else header.appendChild(btn);
  }

  function deferInject() {
    // 延后一拍，确保 theme.js 的 DCL 回调（先注册）已把夜间开关注入，便于一并收纳。
    setTimeout(inject, 0);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', deferInject);
  } else {
    deferInject();
  }
})();
