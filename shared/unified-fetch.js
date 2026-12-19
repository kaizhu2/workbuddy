/**
 * WorkBuddy Unified Frontend Data Fetcher (shared/unified-fetch.js)
 * Standardizes browser-side JSON fetching, ordered fallback chains,
 * ETag/304-friendly caching, localStorage stale-while-revalidate caching,
 * canonical A/HK/US ticker normalization, and L1 FX conversion.
 */
(function (global) {
  'use strict';

  var CACHE_PREFIX = 'wb_fetch_v1_';
  var _scriptSrc = (global.document && global.document.currentScript && global.document.currentScript.src) || '';
  var _sharedBase = _scriptSrc ? _scriptSrc.replace(/unified-fetch\.js(\?.*)?$/, '') : '';

  function normCode(raw) {
    var s = String(raw || '').trim().toUpperCase();
    s = s.replace(/^(HK|SH|SZ|SS|US):/, '').replace(/\.(HK|SH|SZ|SS|US)$/, '');
    if (/^\d{1,5}$/.test(s)) {
      while (s.length < 5) s = '0' + s;
    }
    return s;
  }

  function readCache(cacheKey) {
    if (!cacheKey) return null;
    try {
      var raw = localStorage.getItem(CACHE_PREFIX + cacheKey);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return (parsed && parsed.data) ? parsed.data : null;
    } catch (e) {
      return null;
    }
  }

  function fetchWithTimeout(url, timeoutMs, cacheMode) {
    var ms = timeoutMs || 15000;
    var mode = cacheMode || 'no-cache';
    if (typeof AbortController === 'undefined') {
      return fetch(url, { cache: mode });
    }
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, ms);
    return fetch(url, { cache: mode, signal: ctrl.signal }).finally(function () {
      clearTimeout(timer);
    });
  }

  /**
   * Ordered multi-source JSON fetch with ETag/304 validation and localStorage fallback.
   * @param {string|string[]} urls - Primary URL or ordered array [primary, fallback1, ...]
   * @param {object} opts - { timeoutMs, cacheKey, bust }
   */
  function fetchJSON(urls, opts) {
    opts = opts || {};
    var list = Array.isArray(urls) ? urls.slice() : [urls];
    var cacheKey = opts.cacheKey ? (CACHE_PREFIX + opts.cacheKey) : null;
    var cacheMode = opts.bust ? 'no-store' : 'no-cache';

    function tryIndex(i) {
      if (i >= list.length) {
        if (cacheKey) {
          var cached = readCache(opts.cacheKey);
          if (cached) return Promise.resolve(cached);
        }
        return Promise.reject(new Error('All fetch sources failed'));
      }
      var u = list[i];
      var reqUrl = u;
      if (opts.bust) {
        var sep = u.indexOf('?') >= 0 ? '&' : '?';
        reqUrl = u + sep + '_t=' + Date.now();
      }
      return fetchWithTimeout(reqUrl, opts.timeoutMs || 15000, cacheMode)
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(function (data) {
          if (cacheKey) {
            try {
              var s = JSON.stringify({ ts: Date.now(), data: data });
              if (s.length < 1800000) localStorage.setItem(cacheKey, s);
            } catch (e) {}
          }
          return data;
        })
        .catch(function () {
          return tryIndex(i + 1);
        });
    }

    return tryIndex(0);
  }

  var _fxPromise = null;
  function getFX() {
    if (_fxPromise) return _fxPromise;
    var govUrl = _sharedBase ? (_sharedBase + 'l1-governance.json') : './shared/l1-governance.json';
    _fxPromise = fetchJSON(govUrl, { cacheKey: 'l1_gov', timeoutMs: 8000 })
      .then(function (d) { return (d && d.fx) || { USDCNY: 6.70, HKDCNY: 0.856, USDHKD: 7.82 }; })
      .catch(function () { return { USDCNY: 6.70, HKDCNY: 0.856, USDHKD: 7.82 }; });
    return _fxPromise;
  }

  global.WBFetch = {
    normCode: normCode,
    readCache: readCache,
    fetchJSON: fetchJSON,
    getFX: getFX
  };
})(window);
