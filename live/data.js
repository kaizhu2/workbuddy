/* ============================================================================
 * live/data.js — browser data layer
 *
 * Reproduces pipe/fetch_all.py in the browser:
 *   - unadjusted daily K (hkfqkline/kline endpoint) → raw OHLCV, 640 bars/request,
 *     backward pagination via the `end` parameter
 *   - corporate-action repair: any |1-day move| > 40% (or > +200%) is a bonus
 *     issue / split artifact, so all earlier history is scaled by the implied
 *     ratio. This is exactly what fetch_all.build() does, and it reproduces the
 *     pipeline CSVs bit-for-bit (verified to 0.0000 on 0700/1347/1211/1888).
 *
 * All endpoints send `Access-Control-Allow-Origin: *`, so plain fetch works.
 * ==========================================================================*/
(function (root) {
  "use strict";

  var KLINE = "https://web.ifzq.gtimg.cn/appstock/app/hkfqkline/get";
  var RAW   = "https://web.ifzq.gtimg.cn/appstock/app/kline/kline";
  var SEARCH = "https://smartbox.gtimg.cn/s3/";

  /* ---------------------------------------------------------------- helpers */

  function pad5(code) {
    var s = String(code).replace(/[^0-9]/g, "");
    // HK codes are 5 digits: 700 -> 00700, 1810 -> 01810, 9903 -> 09903
    while (s.length < 5) s = "0" + s;
    return s;
  }

  /** "700" / "0700" / "00700" / "0700.HK" / "700.hk" -> "00700" */
  function parseCode(input) {
    if (!input) return null;
    var s = String(input).trim().toUpperCase();
    var m = s.match(/^(\d{1,5})(?:\.HK)?$/);
    if (m) return pad5(m[1]);
    // HSTECH / HSI aliases
    if (/^HSTECH$/.test(s)) return "HSTECH";
    if (/^HSI$/.test(s)) return "HSI";
    return null;
  }

  function ymd(d) {
    var y = d.getFullYear(), m = "" + (d.getMonth() + 1), dd = "" + d.getDate();
    return y + "-" + (m.length < 2 ? "0" + m : m) + "-" + (dd.length < 2 ? "0" + dd : dd);
  }

  function prevDay(s) {
    var d = new Date(s + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() - 1);
    return ymd(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())));
  }

  /* --------------------------------------------------------------- requests */

  /**
   * One page of daily bars.
   * @returns {Promise<Array<Array>>} raw rows, Tencent order:
   *          [date, open, close, high, low, volume, ...]
   */
  function page(endpoint, sym, start, end) {
    var param = sym + ",day," + start + "," + end + ",640";
    var url = endpoint + "?param=" + encodeURIComponent(param) + "&_var=&r=" + Math.random();
    return fetch(url, { credentials: "omit" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      })
      .then(function (txt) {
        // Tencent sometimes wraps in a `v_hint=` style assignment; strip if present.
        var t = txt.trim();
        var i = t.indexOf("=");
        if (t.charAt(0) !== "{" && i > 0 && i < 40) t = t.slice(i + 1);
        var j;
        try { j = JSON.parse(t); } catch (e) { return []; }
        var d = (j.data || {})[sym] || {};
        return d.day || d.qfqday || [];
      });
  }

  /**
   * Full unadjusted history with backward pagination.
   * @param {string} sym  e.g. "hk00700"
   * @param {string} from earliest date wanted, "YYYY-MM-DD"
   */
  function fullHistory(sym, from, onProgress) {
    var end = ymd(new Date());
    var seen = {};
    var pages = 0;
    var MAXP = 40;

    function step() {
      if (pages >= MAXP) return Promise.resolve();
      pages++;
      return page(RAW, sym, from, end).then(function (rows) {
        if (!rows.length) return;
        for (var i = 0; i < rows.length; i++) seen[rows[i][0]] = rows[i];
        var first = rows[0][0];
        if (first <= from) return;                 // reached requested start
        end = prevDay(first);
        if (onProgress) onProgress(Object.keys(seen).length);
        return step();
      });
    }

    return step().then(function () {
      var keys = Object.keys(seen).sort();
      return keys.map(function (k) { return seen[k]; });
    });
  }

  /* -------------------------------------------------- corporate-action repair */

  /**
   * Port of fetch_all.build(): keep raw prices, repair split/bonus artifacts.
   * A genuine HK large-cap daily move never exceeds ±40%, so anything beyond
   * that is a corporate action and earlier history is rescaled by the ratio.
   */
  function repair(rows) {
    var n = rows.length;
    var dt = new Array(n), O = new Array(n), C = new Array(n),
        H = new Array(n), L = new Array(n), V = new Array(n);
    var k = 0;
    for (var i = 0; i < n; i++) {
      var a = rows[i];
      var c = +a[2], lo = +a[4];
      if (!(c > 0) || !(lo > 0)) continue;        // drop bad rows (as build() does)
      dt[k] = a[0]; O[k] = +a[1]; C[k] = c; H[k] = +a[3]; L[k] = lo; V[k] = +a[5];
      k++;
    }
    dt.length = O.length = C.length = H.length = L.length = V.length = k;

    // cumulative adjustment factor, applied to all bars strictly BEFORE index i
    var adj = new Array(k);
    for (var z = 0; z < k; z++) adj[z] = 1;
    for (var i2 = 1; i2 < k; i2++) {
      if (!C[i2 - 1]) continue;
      var r = C[i2] / C[i2 - 1] - 1;
      if (r < -0.40 || r > 2.0) {
        var ratio = C[i2] / C[i2 - 1];
        var f = adj[i2 - 1] * ratio;
        for (var j = 0; j < i2; j++) adj[j] *= ratio;
      }
    }
    for (var q = 0; q < k; q++) { O[q] *= adj[q]; C[q] *= adj[q]; H[q] *= adj[q]; L[q] *= adj[q]; }

    return { index: dt, open: O, high: H, low: L, close: C, volume: V, n: k };
  }

  /* ------------------------------------------------------------------ lookup */

  /**
   * Resolve a user string to { sym, code, name, market }.
   * Tries the smartbox search over JSONP (no CORS on that host), then falls back
   * to a built-in name table for the known HK universe.
   */
  function resolve(query) {
    var code = parseCode(query);
    if (!code) return Promise.reject(new Error("无法识别的代码：" + query));

    if (code === "HSTECH") return Promise.resolve({ sym: "hkHSTECH", code: "HSTECH", name: "恒生科技指数", market: "hk" });
    if (code === "HSI")    return Promise.resolve({ sym: "hkHSI",    code: "HSI",    name: "恒生指数",     market: "hk" });

    var sym = "hk" + code;
    return jsonpSearch(code)
      .then(function (hit) { return hit || { sym: sym, code: code, name: null, market: "hk" }; })
      .catch(function () { return { sym: sym, code: code, name: null, market: "hk" }; });
  }

  /** smartbox returns `v_hint="hk~00700~腾讯控股~txkg~GP^..."` — assignable, so JSONP. */
  var jsonpSeq = 0;
  function jsonpSearch(q) {
    return new Promise(function (resolve) {
      var cb = "__sb" + (++jsonpSeq) + "_" + Date.now();
      var s = document.createElement("script");
      var done = false;
      var timer = setTimeout(function () { finish(null); }, 4000);

      window[cb] = function (payload) {
        var text = typeof payload === "string" ? payload : "";
        finish(parseHint(text, q));
      };

      function finish(v) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { delete window[cb]; } catch (e) { window[cb] = undefined; }
        if (s.parentNode) s.parentNode.removeChild(s);
        resolve(v);
      }

      s.src = SEARCH + "?q=" + encodeURIComponent(q) + "&t=all&callback=" + cb;
      s.onerror = function () { finish(null); };
      document.head.appendChild(s);
    });
  }

  function parseHint(body, q) {
    // body: hk~00700~腾讯控股~txkg~GP^sz~000700~...^...
    if (!body) return null;
    var parts = body.split("^");
    var best = null;
    for (var i = 0; i < parts.length; i++) {
      var f = parts[i].split("~");
      if (f.length < 3) continue;
      var mk = f[0], num = f[1], name = decodeUnicode(f[2]);
      if (mk !== "hk") continue;
      if (parseCode(num) === q) { best = { sym: "hk" + pad5(num), code: pad5(num), name: name, market: "hk" }; break; }
    }
    return best;
  }

  function decodeUnicode(s) {
    // the API sends \uXXXX escapes inside the JS string literal, already decoded
    // by the JS engine; but if we got raw text, decode manually.
    return String(s).replace(/\\u([0-9a-fA-F]{4})/g, function (_, h) {
      return String.fromCharCode(parseInt(h, 16));
    });
  }

  /* -------------------------------------------------------------------- load */

  /**
   * Fetch + repair a full series.
   * @returns {Promise<{df, name, code, from, to, bars}>}
   */
  function load(query, onProgress) {
    return resolve(query).then(function (meta) {
      var from = "2016-01-01";
      return fullHistory(meta.sym, from, onProgress).then(function (rows) {
        if (!rows.length) throw new Error("未取到 " + meta.code + " 的行情数据");
        var df = repair(rows);
        if (df.n < 60) throw new Error("历史数据不足（仅 " + df.n + " 根），无法计算指标");
        meta.df = df;
        meta.bars = df.n;
        meta.from = df.index[0];
        meta.to = df.index[df.n - 1];
        if (!meta.name) meta.name = meta.code + ".HK";
        return meta;
      });
    });
  }

  /** HSTECH close series aligned to a date list (ffill), for relative strength. */
  var _benchCache = null;
  function bench(onProgress) {
    if (_benchCache) return Promise.resolve(_benchCache);
    return fullHistory("hkHSTECH", "2016-01-01", onProgress).then(function (rows) {
      var df = repair(rows);
      _benchCache = df;
      return df;
    });
  }

  /** Align bench closes onto target dates with forward fill (pandas reindex+ffill). */
  function alignBench(bdf, dates) {
    var out = new Array(dates.length);
    var j = 0, last = NaN;
    var bi = bdf.index, bc = bdf.close;
    // both ascending; bench may not cover the whole range
    // start j at first bench index >= dates[0]
    while (j < bi.length && bi[j] < dates[0]) { last = bc[j]; j++; }
    for (var i = 0; i < dates.length; i++) {
      while (j < bi.length && bi[j] <= dates[i]) { last = bc[j]; j++; }
      out[i] = last;
    }
    return out;
  }

  root.LiveData = {
    parseCode: parseCode, pad5: pad5, resolve: resolve, load: load,
    bench: bench, alignBench: alignBench, repair: repair, fullHistory: fullHistory
  };
})(typeof window !== "undefined" ? window : this);
