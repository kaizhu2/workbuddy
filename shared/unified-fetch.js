/**
 * WorkBuddy Unified Frontend Data Fetcher (shared/unified-fetch.js)
 * Standardizes browser-side JSON fetching, ordered fallback chains,
 * timeout/retry, localStorage stale-while-revalidate caching,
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

  function fetchWithTimeout(url, timeoutMs) {
    var ms = timeoutMs || 10000;
    if (typeof AbortController === 'undefined') {
      return fetch(url, { cache: 'no-store' });
    }
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, ms);
    return fetch(url, { cache: 'no-store', signal: ctrl.signal }).finally(function () {
      clearTimeout(timer);
    });
  }

  /**
   * Ordered multi-source JSON fetch with retry and localStorage fallback.
   * @param {string|string[]} urls - Primary URL or ordered array [primary, fallback1, ...]
   * @param {object} opts - { timeoutMs, cacheKey, noCacheBust }
   */
  function fetchJSON(urls, opts) {
    opts = opts || {};
    var list = Array.isArray(urls) ? urls.slice() : [urls];
    var cacheKey = opts.cacheKey ? (CACHE_PREFIX + opts.cacheKey) : null;

    function tryIndex(i) {
      if (i >= list.length) {
        if (cacheKey) {
          try {
            var raw = localStorage.getItem(cacheKey);
            if (raw) {
              var cached = JSON.parse(raw);
              if (cached && cached.data) return Promise.resolve(cached.data);
            }
          } catch (e) {}
        }
        return Promise.reject(new Error('All fetch sources failed'));
      }
      var u = list[i];
      var reqUrl = u;
      if (!opts.noCacheBust) {
        var sep = u.indexOf('?') >= 0 ? '&' : '?';
        reqUrl = u + sep + '_v=' + Date.now().toString().slice(0, -4);
      }
      return fetchWithTimeout(reqUrl, opts.timeoutMs || 12000)
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(function (data) {
          if (cacheKey) {
            try {
              var s = JSON.stringify({ ts: Date.now(), data: data });
              if (s.length < 1500000) localStorage.setItem(cacheKey, s);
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
    fetchJSON: fetchJSON,
    getFX: getFX
  };
})(window);
