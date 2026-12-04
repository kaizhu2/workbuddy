/*!
 * nav-edit.js — 各子页面顶部导航栏：拖动排序 + 文字就地修改
 * 无需任何依赖，由各页在 </body> 前引入即可。
 * 顺序与文字存在 localStorage，全部页面共享同一份设置。
 */
(function () {
  'use strict';

  var NAV_SEL = 'header nav, header .tabs, header #nav, header #tabs, header #topnav';
  var KSEP = 'hkdesk.navOrder.v2';   // { "<pageId>": ["itemKey", ...] }
  var KTXT = 'hkdesk.navText.v2';    // { "<pageId>": { "<itemKey>": "新名字" } }
  var MAXLEN = 16;

  /* ---------- 由路径推断页面 id，保证跨页共享 ---------- */
  function pageId() {
    var parts = location.pathname.split('/').filter(function (x) { return x; });
    var last = parts[parts.length - 1] || '';
    // 取父目录名；若末段本身就是目录名（无 .html 后缀）则用它
    var seg = /\.html?$/i.test(last) ? (parts[parts.length - 2] || last) : last;
    seg = seg.replace(/\.html?$/i, '');
    if (/^(technical|stock|option|crowding|peband|etf|macro|ccass|announcement|lockup)$/i.test(seg)) return seg.toLowerCase();
    return 'home';
  }

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { return {}; }
  }
  function write(key, obj) {
    try { localStorage.setItem(key, JSON.stringify(obj)); } catch (e) {}
  }

  /* ---------- 导航项标识：优先 href / data-p / data-tab / data-view，否则用原始文字 ---------- */
  function itemKey(el) {
    var k = el.getAttribute('data-navkey');
    if (k) return k;
    k = el.getAttribute('data-p') || el.getAttribute('data-tab') || el.getAttribute('data-view');
    if (k) return k;
    var href = el.getAttribute('href');
    if (href && href !== '#') return 'href:' + href.replace(/^\.\//, '');
    k = 'txt:' + (el.dataset.origText || el.textContent).trim();
    return k;
  }

  /* ---------- 样式 ---------- */
  var css = ''
    + 'header nav{position:relative}'
    + 'header nav .navitem{position:relative;touch-action:none}'
    + 'header nav .navitem.navdrag{opacity:.45}'
    + 'header nav .navitem.navdrop{border-radius:7px;box-shadow:inset 0 0 0 2px rgba(43,95,138,.45)}'
    + 'header nav .navitem.nav-editing{outline:none;border-radius:7px;'
    + '  box-shadow:inset 0 0 0 2px rgba(43,95,138,.55);background:#fff;color:var(--ink)!important}'
    + 'header nav .navitem::after{content:"";position:absolute;left:6px;right:6px;bottom:2px;height:2px;'
    + '  border-radius:2px;background:currentColor;opacity:0;transition:opacity .15s}'
    + 'header nav .navitem.nav-editing::after{opacity:.28}'
    + 'body.navedit-dragging,body.navedit-dragging *{cursor:grabbing!important;user-select:none}'
    + 'body.navedit-hint header nav .navitem{box-shadow:inset 0 0 0 1.5px rgba(43,95,138,.28)}'
    /* 编辑模式提示条 */
    + '.navedit-bar{position:fixed;left:50%;transform:translateX(-50%);bottom:16px;z-index:9999;'
    + '  display:none;align-items:center;gap:10px;padding:8px 14px;border-radius:10px;'
    + '  background:rgba(16,20,24,.92);color:#fff;font:12.5px/1.5 -apple-system,BlinkMacSystemFont,'
    + '  "PingFang SC","Microsoft YaHei",sans-serif;box-shadow:0 8px 26px rgba(16,20,24,.28);'
    + '  backdrop-filter:blur(6px);white-space:nowrap}'
    + '.navedit-bar.on{display:flex}'
    + '.navedit-bar b{font-weight:600;color:#fff}'
    + '.navedit-bar span{color:#b9c2cb}'
    + '.navedit-bar button{font:inherit;font-size:11.5px;font-weight:600;background:transparent;'
    + '  border:1px solid rgba(255,255,255,.28);color:#fff;border-radius:6px;padding:3px 9px;cursor:pointer}'
    + '.navedit-bar button:hover{background:rgba(255,255,255,.14)}';

  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  /* ---------- 找到导航容器 ---------- */
  function findNav() {
    var cands = document.querySelectorAll('header nav, header .tabs');
    for (var i = 0; i < cands.length; i++) {
      var n = cands[i];
      var items = n.querySelectorAll('a, button');
      if (items.length >= 1 && items.length <= 14) return n;
    }
    return null;
  }

  var nav = findNav();
  if (!nav) return;

  var pid = pageId();
  var items = Array.prototype.slice.call(nav.querySelectorAll('a, button'));

  // 记录原始文字，便于恢复默认
  items.forEach(function (el) {
    var clone = el.cloneNode(true);
    // 去掉可能的徽标/图标子节点后的纯文字
    el.dataset.origText = clone.textContent.replace(/\s+/g, ' ').trim();
    if (!el.getAttribute('data-navkey')) el.setAttribute('data-navkey', itemKey(el));
    el.classList.add('navitem');
  });

  /* ---------- 应用已保存的文字与顺序 ---------- */
  function applyText() {
    var map = read(KTXT)[pid] || {};
    items.forEach(function (el) {
      var k = el.getAttribute('data-navkey');
      var v = map[k];
      if (typeof v === 'string' && v.trim()) setLabel(el, v);
      else setLabel(el, el.dataset.origText);
    });
  }
  // 只替换文本节点，保留内部图标（如 svg / i）
  function setLabel(el, text) {
    var tn = null;
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3 && n.nodeValue.trim()) { tn = n; break; }
    }
    if (tn) { tn.nodeValue = (el.firstChild === tn && /^\s/.test(tn.nodeValue) ? ' ' : '') + text; }
    else { el.appendChild(document.createTextNode(text)); }
    el.dataset.curText = text;
  }
  function label(el) { return (el.dataset.curText || el.textContent).trim(); }

  function applyOrder() {
    var order = read(KSEP)[pid];
    if (!order || !order.length) return;
    var map = {};
    items.forEach(function (el) { map[el.getAttribute('data-navkey')] = el; });
    order.forEach(function (k) { if (map[k]) { nav.appendChild(map[k]); delete map[k]; } });
    Object.keys(map).forEach(function (k) { nav.appendChild(map[k]); });
  }

  // 先记住 DOM 中的原始顺序（此时尚未重排），用于“恢复默认”
  items.forEach(function (el, i) { el.dataset.origIdx = i; });

  applyText();
  applyOrder();
  // 重新取一次（顺序变了）
  items = Array.prototype.slice.call(nav.querySelectorAll('a, button'));

  function saveOrder() {
    var order = items.map(function (el) { return el.getAttribute('data-navkey'); });
    var all = read(KSEP); all[pid] = order; write(KSEP, all);
  }
  function saveText(key, val) {
    var all = read(KTXT);
    all[pid] = all[pid] || {};
    if (!val || val === (function(){ var e = items.filter(function(x){return x.getAttribute('data-navkey')===key;})[0]; return e?e.dataset.origText:''; })()) {
      delete all[pid][key];
    } else { all[pid][key] = val; }
    write(KTXT, all);
  }

  /* ---------- 提示条：提示可拖动 + 恢复默认 ---------- */
  var bar = document.createElement('div');
  bar.className = 'navedit-bar';
  bar.innerHTML = '<b>导航栏</b><span>拖动排序 · 双击文字改名</span>'
    + '<button type="button" data-act="reset">恢复默认</button>'
    + '<button type="button" data-act="close">收起</button>';
  document.body.appendChild(bar);

  // 首次访问时提示，之后点击导航栏空白处仍可再次显示
  function showBar() { bar.classList.add('on'); }
  function hideBar() { bar.classList.remove('on'); }

  bar.addEventListener('click', function (e) {
    var b2 = e.target.closest('button');
    if (!b2) return;
    if (b2.dataset.act === 'close') { hideBar(); return; }
    if (b2.dataset.act === 'reset') {
      var o = read(KSEP); delete o[pid]; write(KSEP, o);
      var t = read(KTXT); delete t[pid]; write(KTXT, t);
      // 按 data-orig-index 复原
      items.slice().sort(function (a, b) {
        return (+a.dataset.origIdx) - (+b.dataset.origIdx);
      }).forEach(function (el) { nav.appendChild(el); });
      items.forEach(function (el) { setLabel(el, el.dataset.origText); });
      hideBar();
    }
  });

  /* ---------- 拖动排序 ---------- */
  var dragEl = null, startX = 0, startY = 0, armed = false, pointerId = null;

  function afterEl(x) {
    var list = items.filter(function (el) { return el !== dragEl; });
    var best = null, bestDist = Infinity;
    list.forEach(function (el) {
      var r = el.getBoundingClientRect();
      var d = Math.abs(x - (r.left + r.width / 2));
      if (d < bestDist) { bestDist = d; best = el; }
    });
    if (!best) return null;
    var r = best.getBoundingClientRect();
    return x < r.left + r.width / 2 ? best : best.nextElementSibling;
  }

  nav.addEventListener('pointerdown', function (e) {
    if (e.target.closest('[contenteditable="true"]')) return;
    var el = e.target.closest('.navitem');
    if (!el || e.button !== 0) return;
    dragEl = el; pointerId = e.pointerId;
    startX = e.clientX; startY = e.clientY; armed = false;
    el.setPointerCapture(pointerId);
  });

  nav.addEventListener('pointermove', function (e) {
    if (!dragEl || e.pointerId !== pointerId) return;
    if (!armed) {
      if (Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY) < 6) return;
      armed = true;
      dragEl.classList.add('navdrag');
      document.body.classList.add('navedit-dragging');
      showBar();
    }
    var ref = afterEl(e.clientX);
    var old = nav.querySelector('.navdrop');
    if (old) old.classList.remove('navdrop');
    if (!ref) nav.appendChild(dragEl);
    else if (ref !== dragEl) nav.insertBefore(dragEl, ref);
  });

  function endDrag(e) {
    if (!dragEl || (e && e.pointerId !== pointerId)) return;
    var moved = armed;
    dragEl.classList.remove('navdrag');
    document.body.classList.remove('navedit-dragging');
    Array.prototype.forEach.call(nav.querySelectorAll('.navdrop'), function (el) { el.classList.remove('navdrop'); });
    if (moved) {
      items = Array.prototype.slice.call(nav.querySelectorAll('a, button'));
      saveOrder();
    }
    dragEl = null; pointerId = null; armed = false;
  }
  nav.addEventListener('pointerup', endDrag);
  nav.addEventListener('pointercancel', endDrag);

  // 拖动后抑制一次点击（防止误跳转）
  nav.addEventListener('click', function (e) {
    if (armed) { e.preventDefault(); e.stopPropagation(); }
    // 双击进入改名
    var el = e.target.closest('.navitem');
    if (el && !el.isContentEditable && el.dataset.dbl) {
      e.preventDefault();
      startEdit(el);
    }
  }, true);

  /* ---------- 双击改名 ---------- */
  function startEdit(el) {
    el.dataset.dbl = '';
    el.contentEditable = 'true';
    el.classList.add('nav-editing');
    el.focus();
    var r = document.createRange();
    r.selectNodeContents(el);
    var s = window.getSelection();
    s.removeAllRanges(); s.addRange(r);
    showBar();
  }

  function commit(el) {
    el.contentEditable = 'false';
    el.classList.remove('nav-editing');
    var val = el.textContent.replace(/\s+/g, ' ').trim();
    if (!val) val = el.dataset.origText;
    if (val.length > MAXLEN) val = val.slice(0, MAXLEN);
    el.dataset.dbl = '';
    setLabel(el, val);
    saveText(el.getAttribute('data-navkey'), val);
  }

  nav.addEventListener('dblclick', function (e) {
    var el = e.target.closest('.navitem');
    if (!el || el.isContentEditable) return;
    e.preventDefault(); e.stopPropagation();
    startEdit(el);
  }, true);

  nav.addEventListener('keydown', function (e) {
    var el = e.target.closest('.navitem');
    if (!el || !el.isContentEditable) return;
    if (e.key === 'Enter') { e.preventDefault(); el.blur(); }
    else if (e.key === 'Escape') {
      e.preventDefault();
      el.textContent = el.dataset.curText || el.dataset.origText;
      el.contentEditable = 'false';
      el.classList.remove('nav-editing');
    }
    e.stopPropagation();
  });

  nav.addEventListener('focusout', function (e) {
    var el = e.target.closest('.navitem');
    if (el && el.isContentEditable) commit(el);
  });

  // 编辑时粘贴纯文本
  nav.addEventListener('paste', function (e) {
    var el = e.target.closest('.navitem');
    if (!el || !el.isContentEditable) return;
    e.preventDefault();
    var txt = (e.clipboardData || window.clipboardData).getData('text').replace(/\s+/g, ' ');
    document.execCommand('insertText', false, txt);
  });

  // 有自定义设置时才常驻提示条
  function hasCustom() {
    var o = read(KSEP)[pid], t = read(KTXT)[pid];
    return (o && o.length) || (t && Object.keys(t).length);
  }
  if (hasCustom()) showBar();
})();
