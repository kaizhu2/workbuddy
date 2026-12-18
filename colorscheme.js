/*!
 * colorscheme.js — 全站涨跌配色统一开关（A股红涨 / 港美绿涨）
 *
 * 设计与 theme.js 一致：主页持有唯一开关，所有子页面自动跟随、严禁显示独立按钮。
 *
 * 状态: localStorage['desk_updown'] = 'cn' | 'hk'
 *   cn = A股色：涨红跌绿（日间 #c8322b / #1f8a5f，夜间 #e0534b / #3fbc86）
 *   hk = 港美色：涨绿跌红（日间 #12874a / #c8362b，夜间 #3fbc86 / #e0534b）
 */
(function () {
  'use strict';
  var KEY = 'desk_updown';
  var PALETTE = {
    light: {
      cn: { up: '#c8322b', down: '#1f8a5f' },
      hk: { up: '#12874a', down: '#c8362b' }
    },
    dark: {
      cn: { up: '#e0534b', down: '#3fbc86' },
      hk: { up: '#3fbc86', down: '#e0534b' }
    }
  };

  function stored() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  function mode() {
    return stored() === 'hk' ? 'hk' : 'cn';
  }
  function isDark() {
    try { return document.documentElement.getAttribute('data-theme') === 'dark'; } catch (e) { return false; }
  }
  function palette(m) {
    var theme = isDark() ? 'dark' : 'light';
    return PALETTE[theme][m === 'hk' ? 'hk' : 'cn'];
  }
  function apply(m) {
    var p = palette(m);
    try {
      var r = document.documentElement;
      r.style.setProperty('--up', p.up);
      r.style.setProperty('--down', p.down);
      r.style.setProperty('--long', p.up);
      r.style.setProperty('--short', p.down);
      r.setAttribute('data-updown', m);
      r.setAttribute('data-color-mode', m);
    } catch (e) {}
  }

  // 尽早应用（脚本在 head 执行时 documentElement 已存在）
  apply(mode());

  // 暴露给图表脚本读取当前色值
  window.WB = window.WB || {};
  window.WB.upColor = function () { return palette(mode()).up; };
  window.WB.downColor = function () { return palette(mode()).down; };
  window.WB.updownMode = mode;

  // 统一状态桥接：保持旧键 hkdesk.colorMode / desk_color_mode 与主页 desk_updown 严格一致
  function syncLegacy(m, broadcast) {
    try {
      localStorage.setItem('hkdesk.colorMode', m);
      localStorage.setItem('desk_color_mode', m);
    } catch (e) {}
    if (broadcast) {
      try {
        window.dispatchEvent(new CustomEvent('hkdesk:colormode', { detail: { mode: m } }));
      } catch (e) {}
    }
  }
  syncLegacy(mode(), false);

  window.addEventListener('desk-updown-change', function (e) {
    var m = (e && e.detail && e.detail.mode) || mode();
    apply(m);
    syncLegacy(m, true);
  });

  // 夜间模式切换时同步刷新暗色亮度下的涨跌色
  window.addEventListener('desk-theme-change', function () {
    apply(mode());
  });

  // 跨标签页实时同步：在主页切换涨跌色时，已打开的子页面立即跟随
  window.addEventListener('storage', function (e) {
    if (e && e.key === KEY) {
      var m = mode();
      var p = palette(m);
      apply(m);
      syncLegacy(m, true);
      try {
        window.dispatchEvent(new CustomEvent('desk-updown-change', {
          detail: { mode: m, up: p.up, down: p.down }
        }));
      } catch (err) {}
    }
  });

  function isHomePage() {
    return !!(document.body && document.body.getAttribute('data-color-control') === '1');
  }

  function bind(btn) {
    if (!btn) return;
    btn.type = 'button';
    function render() {
      var m = mode();
      btn.setAttribute('data-updown', m);
      btn.innerHTML = m === 'hk'
        ? '<span style="color:#12874a;display:inline">●</span><span style="display:inline">港美色·绿涨</span>'
        : '<span style="color:#c8322b;display:inline">●</span><span style="display:inline">A股色·红涨</span>';
      btn.title = m === 'hk' ? '当前港美色（绿涨红跌），点击切换为 A股色（红涨绿跌）'
                             : '当前 A股色（红涨绿跌），点击切换为 港美色（绿涨红跌）';
    }
    render();
    if (btn.dataset.udBound === '1') return;
    btn.dataset.udBound = '1';
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var next = mode() === 'cn' ? 'hk' : 'cn';
      try { localStorage.setItem(KEY, next); } catch (err) {}
      apply(next);
      render();
      btn.classList.remove('flash');
      void btn.offsetWidth;
      btn.classList.add('flash');
      var p = palette(next);
      window.dispatchEvent(new CustomEvent('desk-updown-change', {
        detail: { mode: next, up: p.up, down: p.down }
      }));
    });
  }

  function initDom() {
    apply(mode());
    var existing = document.getElementById('updownToggle');
    if (!isHomePage()) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      document.querySelectorAll('.l1-color-btn').forEach(function (el) { el.remove(); });
      return;
    }
    if (existing) { bind(existing); return; }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDom);
  } else {
    initDom();
  }
})();
