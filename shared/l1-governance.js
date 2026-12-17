/*!
 * l1-governance.js — HK Research Desk L1 数据治理共享库 (Single Source of Truth)
 * 提供全站统一的：
 *   1. 官方基准汇率 (USDCNY / HKDCNY / USDHKD) 及币种换算
 *   2. 统一涨跌配色规范 (hk 绿涨红跌 / cn 红涨绿跌，支持全局切换与持久化)
 *   3. 主数据名称与代码清洗 (13F/期权/基金/港股通实体映射纠偏)
 *   4. 数据完整性门禁 (crowding 盘中残缺快照过滤等)
 *   5. 全站 28 模块数据健康度清单 (health manifest)
 */
(function (global) {
  'use strict';

  var DEFAULT_GOV = {
    schema_version: '1.0.0',
    fx: { USDCNY: 6.675, HKDCNY: 0.856, USDHKD: 7.7979, asof: '2026-12-16' },
    color_convention: { default_mode: 'hk' },
    master_entities: {
      ticker_fixes: {
        'ELECTRONIC ARTS INC': 'EA',
        'ELECTRONIC ARTS': 'EA',
        'SK HYNIX INC.': '000660.KS',
        'SK HYNIX INC': '000660.KS'
      },
      name_fixes: {
        '02943': '并行交易临时柜台(02943)',
        '01548': '金斯瑞生物科技',
        '01548.HK': '金斯瑞生物科技'
      },
      non_fund_13f_entities: [
        'NVIDIA CORP', 'ALPHABET INC', 'MICROSOFT CORP', 'APPLE INC',
        'AMAZON COM INC', 'META PLATFORMS INC', 'INTEL CORP',
        'ARM HOLDINGS', 'QUALCOMM INC', 'SOFTBANK GROUP CORP'
      ],
      non_ndx100_option_exclusions: ['ANT', 'SPCX']
    },
    data_quality_gates: {
      crowding_min_turnover_ratio_vs_20d: 0.50,
      stale_warn_days: 2,
      stale_critical_days: 7
    },
    health: {}
  };

  function resolveBasePath() {
    var scripts = document.getElementsByTagName('script');
    for (var i = scripts.length - 1; i >= 0; i--) {
      var src = scripts[i].getAttribute('src') || '';
      if (src.indexOf('l1-governance.js') !== -1) {
        return src.replace(/l1-governance\.js(\?.*)?$/, '');
      }
    }
    return './shared/';
  }

  var base = resolveBasePath();
  var state = DEFAULT_GOV;
  var listeners = [];

  function notify() {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](state); } catch (e) {}
    }
  }

  function load() {
    if (typeof fetch !== 'function') return Promise.resolve(state);
    return fetch(base + 'l1-governance.json?v=' + Math.floor(Date.now() / 60000), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.fx) {
          state = d;
          notify();
        }
        return state;
      })
      .catch(function () { return state; });
  }

  function toCNY(val, ccy) {
    var n = Number(val);
    if (!isFinite(n)) return null;
    var c = String(ccy || 'CNY').toUpperCase();
    var fx = state.fx || DEFAULT_GOV.fx;
    if (c === 'CNY' || c === 'RMB') return n;
    if (c === 'HKD' || c === 'HK$') return n * (fx.HKDCNY || 0.856);
    if (c === 'USD' || c === '$') return n * (fx.USDCNY || 6.675);
    return n;
  }

  function cleanTicker(ticker, name) {
    var t = String(ticker || '').trim();
    var nm = String(name || '').trim().toUpperCase();
    var fixes = (state.master_entities && state.master_entities.ticker_fixes) || {};
    if (fixes[nm]) return fixes[nm];
    if (t === 'BYDIF' && nm.indexOf('ELECTRONIC ARTS') !== -1) return 'EA';
    return t;
  }

  function cleanName(code, name) {
    var c = String(code || '').trim();
    var s = String(name || '').trim();
    var fixes = (state.master_entities && state.master_entities.name_fixes) || {};
    if (fixes[c]) return fixes[c];
    if (!s || s === c) return fixes[c] || c;
    s = s.replace(/-一千$/g, '').replace(/\s+港股$/g, '').trim();
    return s || c;
  }

  function isNonFund13F(fundName) {
    var u = String(fundName || '').trim().toUpperCase();
    var list = (state.master_entities && state.master_entities.non_fund_13f_entities) || [];
    for (var i = 0; i < list.length; i++) {
      if (u === list[i] || u.indexOf(list[i]) === 0) return true;
    }
    return false;
  }

  function isExcludedOptionTicker(ticker) {
    var u = String(ticker || '').trim().toUpperCase();
    var list = (state.master_entities && state.master_entities.non_ndx100_option_exclusions) || [];
    return list.indexOf(u) !== -1;
  }

  function checkTurnoverCompleteness(todayAmt, avg20Amt) {
    var ratio = (state.data_quality_gates && state.data_quality_gates.crowding_min_turnover_ratio_vs_20d) || 0.50;
    if (!isFinite(todayAmt) || !isFinite(avg20Amt) || avg20Amt <= 0) return { ok: true, ratio: 1 };
    var r = todayAmt / avg20Amt;
    return { ok: r >= ratio, ratio: r, threshold: ratio };
  }

  function getColorMode() {
    try {
      var m = localStorage.getItem('desk_color_mode');
      if (m === 'hk' || m === 'cn') return m;
    } catch (e) {}
    return (state.color_convention && state.color_convention.default_mode) || 'hk';
  }

  function setColorMode(mode) {
    if (mode !== 'hk' && mode !== 'cn') return;
    try { localStorage.setItem('desk_color_mode', mode); } catch (e) {}
    applyColorConvention(mode);
  }

  function applyColorConvention(mode) {
    var m = mode || getColorMode();
    if (document && document.documentElement) {
      document.documentElement.setAttribute('data-color-mode', m);
    }
    return m;
  }

  var readyPromise = load();

  global.L1Gov = {
    get state() { return state; },
    get fx() { return state.fx || DEFAULT_GOV.fx; },
    get health() { return state.health || {}; },
    ready: readyPromise,
    onReady: function (fn) {
      if (typeof fn === 'function') {
        listeners.push(fn);
        readyPromise.then(fn);
      }
    },
    toCNY: toCNY,
    cleanTicker: cleanTicker,
    cleanName: cleanName,
    isNonFund13F: isNonFund13F,
    isExcludedOptionTicker: isExcludedOptionTicker,
    checkTurnoverCompleteness: checkTurnoverCompleteness,
    getColorMode: getColorMode,
    setColorMode: setColorMode,
    applyColorConvention: applyColorConvention
  };
})(window);
