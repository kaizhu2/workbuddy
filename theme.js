/*!
 * theme.js — 全站夜间模式全局开关（主页唯一控制，全站自动跟随）
 *
 * 引入（每个页面 <head>，尽早执行防闪屏）:
 *   <link rel="stylesheet" href="【相对】theme-dark.css">
 *   <script src="【相对】theme.js?v=3"></script>
 *
 * 约束:
 *   - 仅在站点首页（<body data-theme-control="1">）显示/绑定切换开关 #themeToggle；
 *   - 所有子页面严禁显示切换开关，严格跟随主页保存的 localStorage['desk_theme']；
 *   - 监听跨标签页 storage 事件，主页切换时已打开的子页面实时同步并派发 desk-theme-change。
 */
(function () {
  'use strict';
  var KEY = 'desk_theme';

  function stored() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  function systemDark() {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function currentMode() {
    var saved = stored();
    return (saved === 'dark' || saved === 'light') ? saved : (systemDark() ? 'dark' : 'light');
  }
  function apply(mode) {
    try { document.documentElement.setAttribute('data-theme', mode); } catch (e) {}
  }

  // 尽早应用主题，避免首屏闪烁
  apply(currentMode());

  function isHomePage() {
    return !!(document.body && document.body.getAttribute('data-theme-control') === '1');
  }

  function renderBtn(btn) {
    if (!btn) return;
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    btn.innerHTML = dark ? '\u2600 \u65E5\u95F4' : '\u263D \u591C\u95F4';
    btn.title = dark ? '切换到日间模式' : '切换到夜间模式';
  }

  function bind(btn) {
    if (!btn || btn.dataset.bound === '1') return;
    btn.dataset.bound = '1';
    btn.type = 'button';
    btn.setAttribute('aria-label', '切换夜间/日间模式');
    renderBtn(btn);
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      apply(next);
      try { localStorage.setItem(KEY, next); } catch (err) {}
      renderBtn(btn);
      window.dispatchEvent(new CustomEvent('desk-theme-change', { detail: { theme: next } }));
    });
  }

  function initDom() {
    var existing = document.getElementById('themeToggle');
    if (!isHomePage()) {
      // 子页面一律不显示任何夜间模式开关
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      return;
    }
    if (existing) { bind(existing); return; }
    var header = document.querySelector('header .hd') || document.querySelector('header') || document.body;
    var btn = document.createElement('button');
    btn.id = 'themeToggle';
    btn.style.cssText = 'margin-left:auto;display:inline-flex;align-items:center;gap:5px;' +
      'background:transparent;border:1px solid var(--line,#dde3e9);border-radius:8px;' +
      'padding:5px 9px;font-size:13px;line-height:1;cursor:pointer;color:var(--ink,#333);' +
      'white-space:nowrap;transition:background .15s';
    bind(btn);
    header.appendChild(btn);
  }

  // 跨标签页实时同步：在主页切换夜间模式时，已打开的子页面立即跟随
  window.addEventListener('storage', function (e) {
    if (e && e.key === KEY) {
      var next = currentMode();
      apply(next);
      renderBtn(document.getElementById('themeToggle'));
      window.dispatchEvent(new CustomEvent('desk-theme-change', { detail: { theme: next } }));
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDom);
  } else {
    initDom();
  }
})();
