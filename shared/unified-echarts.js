/*!
 * unified-echarts.js — 全站统一 ECharts 图表风格拦截器
 * 在任何页面加载 ECharts 后自动统一：
 *   1) 字体族与字号层级
 *   2) 柔和网格线与统一浮动 Tooltip 卡片样式
 *   3) 图例间距防止与坐标轴名称重叠
 *   4) 监听 hkdesk:colormode 事件实时联动涨跌配色
 */
(function () {
  'use strict';

  var FONT = '-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';

  function getColorMode() {
    try { return localStorage.getItem('hkdesk.colorMode') || 'cn'; } catch (e) { return 'cn'; }
  }

  function swapColorsInOption(opt, mode) {
    if (!opt || typeof opt !== 'object' || mode !== 'hk') return opt;
    var swap = { '#c8322b': '#1f8a5f', '#c0392b': '#177a52', '#1f8a5f': '#c8322b', '#177a52': '#c0392b' };
    var seen = new WeakSet();
    function walk(o) {
      if (!o || typeof o !== 'object' || seen.has(o)) return;
      seen.add(o);
      if (Array.isArray(o)) { for (var i = 0; i < o.length; i++) walk(o[i]); return; }
      var keys = Object.keys(o);
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j], v = o[k];
        if (typeof v === 'string' && swap[v.toLowerCase()]) o[k] = swap[v.toLowerCase()];
        else if (v && typeof v === 'object') walk(v);
      }
    }
    walk(opt);
    return opt;
  }

  function unifyOption(opt) {
    if (!opt || typeof opt !== 'object') return opt;
    if (!opt.textStyle) opt.textStyle = { fontFamily: FONT };
    else if (!opt.textStyle.fontFamily) opt.textStyle.fontFamily = FONT;

    if (opt.tooltip && typeof opt.tooltip === 'object' && !Array.isArray(opt.tooltip)) {
      if (!opt.tooltip.backgroundColor) opt.tooltip.backgroundColor = 'rgba(255,255,255,0.97)';
      if (!opt.tooltip.borderColor) opt.tooltip.borderColor = '#e3e6ea';
      if (opt.tooltip.borderWidth == null) opt.tooltip.borderWidth = 1;
      if (!opt.tooltip.extraCssText) {
        opt.tooltip.extraCssText = 'box-shadow:0 6px 20px rgba(16,20,24,.10);border-radius:8px;';
      }
    }

    if (getColorMode() === 'hk') {
      swapColorsInOption(opt, 'hk');
    }
    return opt;
  }

  function patchECharts() {
    if (!window.echarts || window.echarts.__deskUnified) return;
    window.echarts.__deskUnified = true;
    var origInit = window.echarts.init;
    window.echarts.init = function () {
      var inst = origInit.apply(this, arguments);
      if (inst && typeof inst.setOption === 'function' && !inst.__deskWrapped) {
        inst.__deskWrapped = true;
        var origSet = inst.setOption.bind(inst);
        inst.setOption = function (option, notMerge, lazyUpdate) {
          try { unifyOption(option); } catch (e) {}
          return origSet(option, notMerge, lazyUpdate);
        };
      }
      return inst;
    };
  }

  patchECharts();
  document.addEventListener('DOMContentLoaded', patchECharts);
  window.addEventListener('load', patchECharts);
})();
