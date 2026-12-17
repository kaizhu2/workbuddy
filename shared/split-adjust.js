/*!
 * split-adjust.js — 全站统一股价前复权（拆股/合股/送转）检测与资金流修正库
 * 用于检测未复权或部分复权行情中的拆股（1:N）与合股（N:1）价格跳变，并自动前复权。
 */
(function () {
  'use strict';

  var COMMON_FACTORS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 16, 20, 25, 40, 50, 100];

  function snapFactor(f) {
    var best = null, bestDev = 9;
    for (var i = 0; i < COMMON_FACTORS.length; i++) {
      var n = COMMON_FACTORS[i];
      var dev = Math.abs(f - n) / n;
      if (dev < bestDev) { bestDev = dev; best = n; }
    }
    return { factor: best, dev: bestDev };
  }

  /**
   * 检测价格序列中的拆合股跳变并生成前复权序列（最新价保持不变）
   * @param {number[]} prices 收盘价序列
   * @param {number[]=} turnovers 可选成交额序列（用于排除非拆合股的极端放量事件）
   * @returns {{prices: number[], events: Array<{index:number, type:string, factor:number}>}}
   */
  function forwardAdjust(prices, turnovers) {
    if (!Array.isArray(prices) || prices.length < 2) {
      return { prices: (prices || []).slice(), events: [] };
    }
    var events = [];
    for (var i = 1; i < prices.length; i++) {
      var p0 = prices[i - 1], p1 = prices[i];
      if (!(p0 > 0 && p1 > 0)) continue;
      var r = p1 / p0;
      var isSplit = r <= 0.45, isCons = r >= 2.2;
      if (!isSplit && !isCons) continue;
      var snapped = snapFactor(isSplit ? (1 / r) : r);
      if (snapped.dev > 0.07) continue;
      if (turnovers && turnovers[i - 1] > 0 && turnovers[i] > 0) {
        var tr = turnovers[i] / turnovers[i - 1];
        if (tr > 25) continue; // 极端放量异动而非纯技术性拆合股
      }
      events.push({ index: i, type: isSplit ? 'split' : 'consolidation', factor: snapped.factor });
    }
    if (!events.length) return { prices: prices.slice(), events: [] };

    var out = prices.slice();
    for (var e = 0; e < events.length; e++) {
      var ev = events[e];
      var mult = ev.type === 'split' ? (1 / ev.factor) : ev.factor;
      for (var k = 0; k < ev.index; k++) {
        if (out[k] != null) out[k] = +(out[k] * mult).toFixed(4);
      }
    }
    return { prices: out, events: events };
  }

  /**
   * 计算单日持股变动净流入（自动识别拆合股导致的股数跳变，改用持仓比例变动还原）
   */
  function calcAdjustedNetFlowYi(shCur, shPrev, pxCur, ratioCur, ratioPrev) {
    if (!(shCur > 0 && shPrev > 0 && pxCur > 0)) return 0;
    var shRatio = shCur / shPrev;
    var isCorpAction = (shRatio <= 0.45 || shRatio >= 2.2) &&
      ratioCur > 0 && ratioPrev > 0 && Math.abs(ratioCur - ratioPrev) < 5;
    if (isCorpAction) {
      return ((ratioCur - ratioPrev) / ratioCur) * shCur * pxCur / 1e8;
    }
    return (shCur - shPrev) * pxCur / 1e8;
  }

  window.L1SplitAdjust = {
    forwardAdjust: forwardAdjust,
    calcAdjustedNetFlowYi: calcAdjustedNetFlowYi
  };
})();
