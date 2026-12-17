/*!
 * header.js — 全站统一的「最近更新 + 更新按钮」
 *
 * 用法（在各页 </body> 前引入）：
 *   <script src="../header.js"></script>
 *   <script>
 *     DeskHeader.init({
 *       asof:    '2026-12-04 06:00:12',   // 数据生成时间（北京时间）
 *       label:   '最近更新',               // 可选，默认「最近更新」
 *       onClick: function (done) { ... }   // 可选，点击「更新」后执行
 *     });
 *   </script>
 *
 * 约定：按钮统一文案「更新」，统一置于页头最右侧、蓝色高亮；
 * 按钮左侧显示「最近更新 YYYY-MM-DD HH:MM」。
 */
(function () {
  'use strict';

  var HOST_SEL = 'header .asof, header .hd-r';

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  /* 支持 'YYYY-MM-DD HH:MM(:SS)' / 'YYYY-MM-DDTHH:MM(:SS)' / Date / 毫秒时间戳 */
  function fmt(v) {
    if (!v) return '—';
    if (v instanceof Date) {
      return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate()) +
        ' ' + pad(v.getHours()) + ':' + pad(v.getMinutes());
    }
    var s = String(v).trim();
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
    if (m) return m[1] + '-' + m[2] + '-' + m[3] + ' ' + m[4] + ':' + m[5];
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    return s;
  }

  function host() {
    var h = document.querySelector('header .asof');
    if (h) return h;
    h = document.querySelector('header .hd-r');
    if (h) return h;
    var hd = document.querySelector('header .hd');
    if (!hd) return null;
    h = document.createElement('div');
    h.className = 'asof';
    hd.appendChild(h);
    return h;
  }

  function init(opt) {
    opt = opt || {};
    var h = host();
    if (!h) return null;
    h.classList.add('asof');

    /* --- 1. 更新时间文本 --- */
    var stamp = h.querySelector('.upd-stamp');
    if (!stamp) {
      stamp = document.createElement('span');
      stamp.className = 'upd-stamp';
      h.appendChild(stamp);
    }
    var label = opt.label || '最近更新';
    var asof = opt.asof || h.getAttribute('data-asof') || '';
    function renderStamp() {
      var bEl = stamp.querySelector('b');
      if (bEl) { bEl.textContent = fmt(asof); if (!stamp.textContent.trim()) stamp.insertBefore(document.createTextNode(label + ' '), bEl); }
      else stamp.innerHTML = label + ' <b>' + fmt(asof) + '</b>';
    }
    renderStamp();

    /* --- 2. 统一按钮：优先复用页面已有按钮，绝不删除页面自身的功能按钮 --- */
    var btn = h.querySelector('.upd-btn, .btn-update, .btn-upd');
    var own = false;
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'upd-btn';
      btn.innerHTML = '<i class="ring" style="display:none"></i><span class="t">更新</span>';
      h.appendChild(btn);
      own = true;
    }
    if (btn.classList.contains('btn-update') || btn.classList.contains('btn-upd')) {
      btn.classList.add('upd-btn');           /* 统一蓝色样式，保留原 class 以兼容页面 JS */
    }

    function busy(on, txt) {
      var ring = btn.querySelector('.ring');
      var t = btn.querySelector('.t') || btn;
      if (ring) ring.style.display = on ? 'inline-block' : 'none';
      btn.classList.toggle('busy', !!on);
      btn.disabled = !!on;
      t.textContent = txt || '更新';
    }

    function setAsof(v) {
      asof = v || asof;
      renderStamp();
    }

    /* 只有本脚本新建的按钮才接管点击；复用的页面按钮绝不覆盖页面已绑定的 onclick */
    if (own && typeof opt.onClick === 'function') {
      btn.onclick = function () {
      busy(true, '更新中');
      var finished = false;
      var timer;
      function done(msg) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        busy(false, '更新');
        if (msg) toast(msg);
      }
      // 兜底：无回调反馈时 60s 后复位
      timer = setTimeout(function () { done(); }, 60000);
      try {
        var r = opt.onClick(done, setAsof);
        if (r && typeof r.then === 'function') {
          r.then(function () { if (!finished) done(); },
                 function () { if (!finished) done(); });
        }
      } catch (e) { done('更新失败：' + e.message); }
      };
    }


    /* --- 3. L1 色系切换按钮（A股红涨绿跌 / 港美绿涨红跌，全站持久化） --- */
    if (!h.querySelector('.l1-color-btn')) {
      var cbtn = document.createElement('button');
      cbtn.type = 'button';
      cbtn.className = 'l1-color-btn';
      cbtn.title = '切换全站涨跌配色（港美股绿涨红跌 / A股红涨绿跌）';
      function getMode() {
        try { return localStorage.getItem('hkdesk.colorMode') || 'cn'; } catch (e) { return 'cn'; }
      }
      function applyMode(m) {
        document.documentElement.setAttribute('data-color-mode', m);
        cbtn.textContent = m === 'hk' ? '港美色(绿涨)' : 'A股色(红涨)';
      }
      function recolorECharts(mode) {
        if (typeof window.echarts === 'undefined' || !window.echarts.getInstanceByDom) return;
        var swap = mode === 'hk'
          ? { '#c8322b': '#1f8a5f', '#c0392b': '#177a52', '#1f8a5f': '#c8322b', '#177a52': '#c0392b' }
          : { '#1f8a5f': '#c8322b', '#177a52': '#c0392b', '#c8322b': '#1f8a5f', '#c0392b': '#177a52' };
        function walk(o) {
          if (!o || typeof o !== 'object') return o;
          if (Array.isArray(o)) return o.map(walk);
          Object.keys(o).forEach(function (k) {
            var v = o[k];
            if (typeof v === 'string' && swap[v.toLowerCase()]) o[k] = swap[v.toLowerCase()];
            else if (v && typeof v === 'object') walk(v);
          });
          return o;
        }
        document.querySelectorAll('[_echarts_instance_]').forEach(function (dom) {
          try {
            var inst = window.echarts.getInstanceByDom(dom);
            if (!inst) return;
            var opt = inst.getOption();
            if (opt) { walk(opt); inst.setOption(opt, false); }
          } catch (e) {}
        });
      }
      applyMode(getMode());
      cbtn.addEventListener('click', function () {
        var next = getMode() === 'hk' ? 'cn' : 'hk';
        try { localStorage.setItem('hkdesk.colorMode', next); } catch (e) {}
        applyMode(next);
        recolorECharts(next);
        window.dispatchEvent(new CustomEvent('hkdesk:colormode', { detail: { mode: next } }));
      });
      h.insertBefore(cbtn, h.firstChild);
    }

    /* --- 4. 轻量提示 --- */
    function toast(msg) {
      var el = document.getElementById('upd-toast');
      if (!el) {
        el = document.createElement('div');
        el.id = 'upd-toast';
        el.style.cssText = 'position:fixed;left:50%;bottom:26px;transform:translateX(-50%);' +
          'z-index:9999;background:rgba(16,20,24,.94);color:#fff;font-size:12.5px;' +
          'line-height:1.6;padding:9px 16px;border-radius:9px;max-width:min(560px,90vw);' +
          'box-shadow:0 10px 30px rgba(16,20,24,.25);opacity:0;transition:opacity .2s;pointer-events:none';
        document.body.appendChild(el);
      }
      el.textContent = msg;
      el.style.opacity = '1';
      clearTimeout(el._t);
      el._t = setTimeout(function () { el.style.opacity = '0'; }, 4000);
    }

    return { setAsof: setAsof, busy: busy, toast: toast, button: btn, stamp: stamp };
  }

  window.DeskHeader = { init: init, fmt: fmt, toast: function (m) { init({}).toast(m); } };
})();
