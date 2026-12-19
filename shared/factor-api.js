/**
 * WorkBuddy Multi-Card Unified PIT Scoring Browser API (shared/factor-api.js)
 * Exposes window.WorkBuddyFactorAPI:
 *   - loadSummary()
 *   - getScore(ticker, date)   // async, strict PIT <= date
 *   - getHistory(ticker)       // async, returns 3-year weekly series for all applicable dimensions
 *   - normalizeCode(code)
 */
(function (global) {
  'use strict';

  var _faSrc = (global.document && global.document.currentScript && global.document.currentScript.src) || '';
  var _faRoot = _faSrc ? _faSrc.replace(/shared\/factor-api\.js(\?.*)?$/, '') : '';

  function basePath() {
    if (_faRoot) return _faRoot + 'conclusion/data/';
    var path = (global.location && global.location.pathname) || '';
    if (/\/(conclusion|ticker|brief|portfolio)(\/|$)/.test(path)) {
      return '../conclusion/data/';
    }
    return './conclusion/data/';
  }

  function normalizeCode(raw) {
    if (global.WBFetch && typeof global.WBFetch.normCode === 'function') {
      return global.WBFetch.normCode(raw);
    }
    var s = String(raw || '').trim().toUpperCase();
    s = s.replace(/^(HK|SH|SZ|SS|US):/, '').replace(/\.(HK|SH|SZ|SS|US)$/, '');
    if (/^\d{1,5}$/.test(s)) {
      while (s.length < 5) s = '0' + s;
    }
    return s;
  }

  var _summaryPromise = null;
  var _summaryData = null;
  var _stockMap = {};
  var _histPromises = {};

  function loadSummary() {
    if (_summaryData) return Promise.resolve(_summaryData);
    if (_summaryPromise) return _summaryPromise;
    var summaryUrl = basePath() + 'summary.json';
    _summaryPromise = (global.WBFetch
      ? global.WBFetch.fetchJSON(summaryUrl, { cacheKey: 'factor_summary', timeoutMs: 25000 })
      : fetch(summaryUrl + '?v=' + Date.now().toString().slice(0, -5)).then(function (r) {
          if (!r.ok) throw new Error('summary.json HTTP ' + r.status);
          return r.json();
        }))
      .then(function (d) {
        _summaryData = d;
        _stockMap = {};
        (d.stocks || []).forEach(function (st) {
          _stockMap[st.c] = st;
          if (st.dc) _stockMap[st.dc.toUpperCase()] = st;
        });
        return d;
      }).catch(function (err) {
        _summaryPromise = null;
        throw err;
      });
    return _summaryPromise;
  }

  function loadMarketHist(mkt) {
    var mk = String(mkt || '').toUpperCase();
    if (!_histPromises[mk]) {
      var hUrl = basePath() + 'hist_' + mk.toLowerCase() + '.json';
      var relUrl = './data/hist_' + mk.toLowerCase() + '.json';
      var fetchDirect = function (u) {
        return fetch(u, { cache: 'default' }).then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status + ' (' + u + ')');
          return r.json();
        });
      };
      _histPromises[mk] = fetchDirect(hUrl)
        .catch(function () { return fetchDirect(relUrl); })
        .catch(function (err) {
          _histPromises[mk] = null;
          throw err;
        });
    }
    return _histPromises[mk];
  }

  function findAsOfIndex(dates, targetDate) {
    if (!dates || !dates.length) return -1;
    if (!targetDate) return dates.length - 1;
    var td = String(targetDate).slice(0, 10);
    var lo = 0, hi = dates.length - 1, ans = -1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (dates[mid] <= td) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return ans;
  }

  function getStockMeta(ticker) {
    return loadSummary().then(function () {
      var cid = normalizeCode(ticker);
      return _stockMap[cid] || _stockMap[String(ticker || '').trim().toUpperCase()] || null;
    });
  }

  function getHistory(ticker, optMeta, optDims) {
    if (optMeta && optMeta.m && optMeta.c) {
      return loadMarketHist(optMeta.m).then(function (hist) {
        return {
          meta: optMeta,
          dimensions: optDims || (_summaryData && _summaryData.dimensions) || [],
          dates: hist.dates || [],
          series: (hist.stocks && hist.stocks[optMeta.c]) || {}
        };
      });
    }
    return loadSummary().then(function (summ) {
      var cid = normalizeCode(ticker);
      var meta = _stockMap[cid];
      if (!meta) return null;
      return loadMarketHist(meta.m).then(function (hist) {
        return {
          meta: meta,
          dimensions: summ.dimensions,
          dates: hist.dates || [],
          series: (hist.stocks && hist.stocks[meta.c]) || {}
        };
      });
    });
  }

  function getScore(ticker, date) {
    return getHistory(ticker).then(function (h) {
      if (!h) return null;
      var idx = findAsOfIndex(h.dates, date);
      if (idx < 0) return null;
      var dimMap = {};
      (h.dimensions || []).forEach(function (d) { dimMap[d.key] = d; });
      var scores = {};
      Object.keys(h.series || {}).forEach(function (dk) {
        if (dk === 'comp') return;
        var v = h.series[dk][idx];
        if (v !== null && v !== undefined) {
          scores[dk] = {
            score: v,
            name: (dimMap[dk] && dimMap[dk].name) || dk,
            card: (dimMap[dk] && dimMap[dk].card) || '',
            freq: (dimMap[dk] && dimMap[dk].freq) || '',
            lag: (dimMap[dk] && dimMap[dk].lag) || ''
          };
        }
      });
      return {
        ticker: h.meta.c,
        display_code: h.meta.dc,
        name: h.meta.n,
        market: h.meta.m,
        sector: h.meta.s,
        pit_asof_date: h.dates[idx],
        composite_score: h.series.comp ? h.series.comp[idx] : h.meta.sc,
        rating: h.meta.rt,
        rating_key: h.meta.rk,
        bull: h.meta.bull || [],
        bear: h.meta.bear || [],
        scores: scores
      };
    });
  }

  global.WorkBuddyFactorAPI = {
    normalizeCode: normalizeCode,
    loadSummary: loadSummary,
    getStockMeta: getStockMeta,
    loadMarketHist: loadMarketHist,
    getHistory: getHistory,
    getScore: getScore
  };
})(window);
