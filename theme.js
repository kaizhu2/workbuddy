/*!
 * theme.js — 全站夜间模式全局开关
 *
 * 引入（每个页面）:
 *   <head> ... <link rel="stylesheet" href="【相对】theme-dark.css">
 *          <script src="【相对】theme.js"></script>   ← 放 head 尽早执行，防闪屏
 *   开关按钮自动注入到 <header> 右侧，无需页面改动。
 *
 * 状态: localStorage['desk_theme'] = 'dark' | 'light'，默认跟随系统 prefers-color-scheme。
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
  function apply(mode) {
    try { document.documentElement.setAttribute('data-theme', mode); } catch (e) {}
  }
  var saved = stored();
  apply(saved === 'dark' || saved === 'light' ? saved : (systemDark() ? 'dark' : 'light'));

  // 仅在站点首页显示开关；子页面仍应用主题但不显示按钮。
  // 以 <body data-theme-control="1"> 显式标记为准（与部署路径无关）。
  function isHomePage() {
    return !!(document.body && document.body.getAttribute('data-theme-control') === '1');
  }

  // 绑定按钮行为（静态按钮或动态创建的按钮都走这里）
  function bind(btn) {
    if (!btn || btn.dataset.bound === '1') return;
    btn.dataset.bound = '1';
    btn.type = 'button';
    btn.setAttribute('aria-label', '切换夜间/日间模式');
    function render() {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      btn.innerHTML = dark ? '\u2600 \u65E5\u95F4' : '\u263D \u591C\u95F4';
      btn.title = dark ? '切换到日间模式' : '切换到夜间模式';
    }
    render();
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      apply(next);
      try { localStorage.setItem(KEY, next); } catch (err) {}
      render();
      window.dispatchEvent(new CustomEvent('desk-theme-change', { detail: { theme: next } }));
    });
  }

  // 按钮注入（DOM 就绪后）：优先复用 HTML 里已有的静态按钮，找不到再动态创建（兼容其它页面）
  function inject() {
    var existing = document.getElementById('themeToggle');
    if (existing) { bind(existing); return; }
    if (!isHomePage()) return;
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
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inject);
  } else {
    inject();
  }
})();
