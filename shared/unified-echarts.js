/*!
 * unified-echarts.js — 全站统一 ECharts 图表风格、夜间模式、涨跌配色与防重叠拦截器
 * 在任何页面加载 ECharts 后自动统一：
 *   1) 字体族、字号层级与 tabular-nums 对齐
 *   2) 夜间模式全自动适配（坐标轴/图例/标题/网格线/Tooltip/DataZoom 清晰高对比）
 *   3) 涨跌配色严格跟随主页 localStorage['desk_updown']（实时监听跨标签页切换）
 *   4) 防文字重叠与防截断：tooltip.confine / grid.containLabel / axisLabel.hideOverlap /
 *      多图例自动 scroll / 系列 labelLayout.hideOverlap
 */
(function () {
  'use strict';

  var FONT = '-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
  var registry = []; // [{ inst, rawOption }]

  function isDark() {
    try { return document.documentElement.getAttribute('data-theme') === 'dark'; } catch (e) { return false; }
  }

  function getColorMode() {
    try {
      var u = localStorage.getItem('desk_updown');
      if (u === 'hk' || u === 'cn') return u;
      var legacy = localStorage.getItem('hkdesk.colorMode');
      if (legacy === 'hk' || legacy === 'cn') return legacy;
    } catch (e) {}
    return 'cn';
  }

  // 港美色（绿涨红跌）与 A 股色（红涨绿跌）全量色表互换
  var SWAP_HK = {
    '#c8322b': '#12874a', '#c0392b': '#177a52', '#dc2626': '#0d9488',
    '#e0534b': '#3fbc86', '#e5534b': '#3fbc86', '#ef4444': '#22c55e',
    '#d93829': '#12874a', '#c8362b': '#12874a', '#b91c1c': '#15803d',
    '#1f8a5f': '#c8322b', '#177a52': '#c0392b', '#12874a': '#c8322b',
    '#0d9488': '#dc2626', '#16a34a': '#dc2626', '#3fbc86': '#e0534b',
    '#22c55e': '#ef4444', '#10b981': '#e0534b', '#15803d': '#b91c1c'
  };

  function swapColorsInOption(opt, mode) {
    if (!opt || typeof opt !== 'object' || mode !== 'hk') return opt;
    var seen = new WeakSet();
    function walk(o) {
      if (!o || typeof o !== 'object' || seen.has(o)) return;
      seen.add(o);
      if (Array.isArray(o)) { for (var i = 0; i < o.length; i++) walk(o[i]); return; }
      var keys = Object.keys(o);
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j], v = o[k];
        if (typeof v === 'string') {
          var mapped = SWAP_HK[v.toLowerCase()];
          if (mapped) o[k] = mapped;
        } else if (v && typeof v === 'object') {
          walk(v);
        }
      }
    }
    walk(opt);
    return opt;
  }

  function asArr(x) { return Array.isArray(x) ? x : (x ? [x] : []); }

  function patchAxes(axes, dark) {
    asArr(axes).forEach(function (ax) {
      if (!ax || typeof ax !== 'object') return;
      if (!ax.axisLabel) ax.axisLabel = {};
      if (ax.axisLabel.hideOverlap == null) ax.axisLabel.hideOverlap = true;
      if (dark) {
        ax.axisLabel.color = '#9fb0c2';
        if (!ax.nameTextStyle) ax.nameTextStyle = {};
        ax.nameTextStyle.color = '#9fb0c2';
        if (!ax.axisLine) ax.axisLine = {};
        if (!ax.axisLine.lineStyle) ax.axisLine.lineStyle = {};
        ax.axisLine.lineStyle.color = '#334150';
        if (ax.splitLine !== false) {
          if (!ax.splitLine) ax.splitLine = {};
          if (!ax.splitLine.lineStyle) ax.splitLine.lineStyle = {};
          ax.splitLine.lineStyle.color = 'rgba(139,152,166,0.16)';
        }
      }
    });
  }

  function unifyOption(opt) {
    if (!opt || typeof opt !== 'object') return opt;
    var dark = isDark();

    // 1) 全局字体与暗色文字基准
    if (!opt.textStyle) opt.textStyle = { fontFamily: FONT };
    else if (!opt.textStyle.fontFamily) opt.textStyle.fontFamily = FONT;
    if (dark) opt.textStyle.color = '#d0dae5';

    // 2) Tooltip：防溢出截断 + 暗色/亮色自适应
    if (opt.tooltip && typeof opt.tooltip === 'object' && !Array.isArray(opt.tooltip)) {
      if (opt.tooltip.confine == null) opt.tooltip.confine = true;
      if (dark) {
        opt.tooltip.backgroundColor = 'rgba(24,31,38,0.96)';
        opt.tooltip.borderColor = '#334150';
        opt.tooltip.borderWidth = 1;
        opt.tooltip.textStyle = Object.assign({}, opt.tooltip.textStyle || {}, { color: '#e6edf3' });
        opt.tooltip.extraCssText = 'box-shadow:0 8px 24px rgba(0,0,0,.45);border-radius:8px;';
      } else {
        if (!opt.tooltip.backgroundColor) opt.tooltip.backgroundColor = 'rgba(255,255,255,0.97)';
        if (!opt.tooltip.borderColor) opt.tooltip.borderColor = '#e3e6ea';
        if (opt.tooltip.borderWidth == null) opt.tooltip.borderWidth = 1;
        if (!opt.tooltip.extraCssText) {
          opt.tooltip.extraCssText = 'box-shadow:0 6px 20px rgba(16,20,24,.10);border-radius:8px;';
        }
      }
    }

    // 3) Grid：默认 containLabel=true 防止坐标轴文字被裁切
    asArr(opt.grid).forEach(function (g) {
      if (g && typeof g === 'object' && g.containLabel == null) {
        g.containLabel = true;
      }
    });

    // 4) 坐标轴：防标签重叠 + 暗色清晰对比
    patchAxes(opt.xAxis, dark);
    patchAxes(opt.yAxis, dark);

    // 5) 标题与图例：多图例自动滚动防重叠 + 暗色文字清晰
    asArr(opt.title).forEach(function (t) {
      if (!t || typeof t !== 'object') return;
      if (dark) {
        t.textStyle = Object.assign({}, t.textStyle || {}, { color: '#e6edf3' });
        t.subtextStyle = Object.assign({}, t.subtextStyle || {}, { color: '#8b98a6' });
      }
    });
    asArr(opt.legend).forEach(function (lg) {
      if (!lg || typeof lg !== 'object') return;
      if (!lg.type && Array.isArray(lg.data) && lg.data.length >= 7) {
        lg.type = 'scroll';
      }
      if (dark) {
        lg.textStyle = Object.assign({}, lg.textStyle || {}, { color: '#b8c4d0' });
        lg.pageTextStyle = Object.assign({}, lg.pageTextStyle || {}, { color: '#9fb0c2' });
        if (!lg.pageIconColor) lg.pageIconColor = '#9fb0c2';
        if (!lg.pageIconInactiveColor) lg.pageIconInactiveColor = '#475569';
      }
    });

    // 6) DataZoom 暗色适配
    if (dark) {
      asArr(opt.dataZoom).forEach(function (dz) {
        if (!dz || typeof dz !== 'object' || dz.type === 'inside') return;
        dz.borderColor = '#2b3541';
        dz.backgroundColor = 'rgba(24,31,38,0.6)';
        dz.fillerColor = 'rgba(111,168,214,0.22)';
        dz.textStyle = Object.assign({}, dz.textStyle || {}, { color: '#9fb0c2' });
      });
    }

    // 7) 系列数据标签防重叠（ECharts 5 labelLayout）
    asArr(opt.series).forEach(function (s) {
      if (!s || typeof s !== 'object') return;
      if (s.label && s.label.show && !s.labelLayout) {
        s.labelLayout = { hideOverlap: true };
      }
      if (dark && s.type === 'pie' && s.label && !s.label.color) {
        s.label.color = '#d0dae5';
      }
    });

    // 8) 涨跌色严格跟随主页开关
    if (getColorMode() === 'hk') {
      swapColorsInOption(opt, 'hk');
    }
    return opt;
  }

  function cloneSafe(opt) {
    try { return JSON.parse(JSON.stringify(opt)); } catch (e) { return null; }
  }

  function refreshAllCharts() {
    registry = registry.filter(function (entry) {
      try { return entry.inst && !entry.inst.isDisposed(); } catch (e) { return false; }
    });
    registry.forEach(function (entry) {
      if (!entry.rawOption) return;
      try {
        var copy = cloneSafe(entry.rawOption);
        if (copy) entry.inst.__origSetOption(unifyOption(copy), false, false);
      } catch (e) {}
    });
  }

  function patchECharts(ec) {
    var target = ec || window.echarts;
    if (!target || target.__deskUnified || typeof target.init !== 'function') return;
    target.__deskUnified = true;
    var origInit = target.init;
    target.init = function () {
      var inst = origInit.apply(this, arguments);
      if (inst && typeof inst.setOption === 'function' && !inst.__deskWrapped) {
        inst.__deskWrapped = true;
        var origSet = inst.setOption.bind(inst);
        inst.__origSetOption = origSet;
        var rec = { inst: inst, rawOption: null };
        registry.push(rec);
        inst.setOption = function (option, notMerge, lazyUpdate) {
          var snap = cloneSafe(option);
          if (snap) rec.rawOption = snap;
          try { unifyOption(option); } catch (e) {}
          return origSet(option, notMerge, lazyUpdate);
        };
      }
      return inst;
    };
  }

  // 若 echarts.min.js 在 body 末尾才加载，提前挂载 setter 钩子确保首张图表即被拦截
  if (window.echarts) {
    patchECharts(window.echarts);
  } else {
    try {
      var _ecRef;
      Object.defineProperty(window, 'echarts', {
        configurable: true,
        enumerable: true,
        get: function () { return _ecRef; },
        set: function (val) {
          _ecRef = val;
          patchECharts(val);
        }
      });
    } catch (e) {}
  }

  window.addEventListener('desk-theme-change', refreshAllCharts);
  window.addEventListener('desk-updown-change', refreshAllCharts);
  window.addEventListener('hkdesk:colormode', refreshAllCharts);

  document.addEventListener('DOMContentLoaded', function () { patchECharts(); });
  window.addEventListener('load', function () { patchECharts(); });
})();
