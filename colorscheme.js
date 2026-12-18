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

  function isHomePage() {
    return !!(document.body && document.body.getAttribute('data-color-control') === '1');
  }

  function inject() {
    if (!isHomePage()) return;
    if (document.getElementById('updownToggle')) return;
    var header = document.querySelector('header .hd') || document.querySelector('header') || document.body;

    // 右侧开关容器：把夜间开关与本开关收纳在一起，作为不可收缩的整体靠右，避免 flex-wrap 换行。
    var box = document.getElementById('deskToggles');
    if (!box) {
      box = document.createElement('div');
      box.id = 'deskToggles';
      box.style.cssText = 'margin-left:auto;display:inline-flex;align-items:center;gap:8px;' +
        'flex-shrink:0;white-space:nowrap';
      // 把右侧原有的 .asof（提示 + 恢复默认）与夜间开关一并收纳，整体靠右，避免各行散落。
      var asof = header.querySelector('.asof');
      var themeBtn0 = document.getElementById('themeToggle');
      var anchor = asof || themeBtn0;
      if (anchor && anchor.parentNode) {
        header.insertBefore(box, anchor);
        if (themeBtn0 && themeBtn0.parentNode === header) {
          themeBtn0.style.marginLeft = '0';   // 清掉原先的 margin-left:auto
          box.appendChild(themeBtn0);
        }
      } else {
        header.appendChild(box);
      }
      if (asof && asof.parentNode === header) box.insertBefore(asof, box.firstChild);
    }

    var btn = document.createElement('button');
    btn.id = 'updownToggle';
    btn.type = 'button';
    btn.style.cssText = 'display:inline-flex;align-items:center;gap:5px;' +
      'background:transparent;border:1px solid var(--line,#dde3e9);border-radius:8px;' +
      'padding:5px 9px;font-size:13px;line-height:1;cursor:pointer;color:var(--ink,#333);' +
      'white-space:nowrap;transition:background .15s';
    function render() {
      var m = mode();
      btn.innerHTML = m === 'hk'
        ? '<span style="color:#12874a;display:inline">●</span><span style="display:inline">港美色·绿涨</span>'
        : '<span style="color:#c8322b;display:inline">●</span><span style="display:inline">A股色·红涨</span>';
      btn.title = m === 'hk' ? '当前港美色（绿涨红跌），点击切换为 A股色（红涨绿跌）'
                             : '当前 A股色（红涨绿跌），点击切换为 港美色（绿涨红跌）';
    }
    render();
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var next = mode() === 'cn' ? 'hk' : 'cn';
      try { localStorage.setItem(KEY, next); } catch (err) {}
      apply(next);
      render();
      var p = palette(next);
      window.dispatchEvent(new CustomEvent('desk-updown-change', {
        detail: { mode: next, up: p.up, down: p.down }
      }));
    });
    box.appendChild(btn);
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
