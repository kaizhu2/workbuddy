/* ============================================================================
 * live_data.js — 网页端数据层（不依赖任何本地快照）
 *
 * 全部数据在浏览器里直接从行情接口抓取（与 technical/ 终端同一套接口，
 * 服务端均带 Access-Control-Allow-Origin: *，plain fetch 可用）：
 *   - 日线：web.ifzq.gtimg.cn/appstock/app/kline/kline（未复权 + 在本地做
 *     送转/拆股修复，与 technical/data.js 完全相同的修复规则）
 *   - 实时快照：qt.gtimg.cn（现价 / 昨收 / 市值 / PE / 成交额，批量 50 只/次）
 *
 * 对外接口：
 *   LiveData.fetchAll(codes, {onProgress, concurrency}) -> {bars, quotes, axis}
 *   LiveData.loadLedger() / saveLedger(l)  — localStorage + ledger.json
 * ==========================================================================*/
(function (root) {
  "use strict";

  var KLINE = "https://web.ifzq.gtimg.cn/appstock/app/kline/kline";
  var QUOTE = "https://qt.gtimg.cn/q=";
  var FROM_DEFAULT = "2024-01-01";           // 640 根K线足够覆盖全部因子窗口
  var LS_LEDGER = "longshort_ledger_v1";
  var LS_MN = "longshort_mn_v1";

  /* ------------------------------------------------------------ helpers */

  function pad5(code) {
    var s = String(code).replace(/[^0-9]/g, "");
    while (s.length < 5) s = "0" + s;
    return s;
  }

  function ymd(d) {
    var y = d.getFullYear(), m = "" + (d.getMonth() + 1), dd = "" + d.getDate();
    return y + "-" + (m.length < 2 ? "0" + m : m) + "-" + (dd.length < 2 ? "0" + dd : dd);
  }

  /* --------------------------------------------------- 北京时间 / 交易日历 */
  /** 返回「北京时间」的 Date（本地 getter 直接读到北京墙上时间，与运行机器时区无关） */
  function bjNow() {
    var n = new Date();
    return new Date(n.getTime() + (n.getTimezoneOffset() + 480) * 60000);
  }
  var CLOSE_MIN = 16 * 60 + 10;             // 港股 16:00 收盘 + 10 分钟数据落地
  /** 港股当日是否已收盘（以北京时间 16:10 为界） */
  function sessionClosed() {
    var b = bjNow();
    return b.getHours() * 60 + b.getMinutes() >= CLOSE_MIN;
  }
  /** 此刻「本应拿到」的最新收盘交易日（跳过周末；港股假期由调用方按 asof 判断） */
  function lastClosedSession() {
    var b = bjNow(), d = new Date(b.getTime());
    if (b.getHours() * 60 + b.getMinutes() < CLOSE_MIN) d.setDate(d.getDate() - 1);
    while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1);
    return ymd(d);
  }

  /** 丢掉「当日尚未收盘」的半根日线。
      盘中抓到的当日 bar，其收盘价其实是现价：若直接当收盘价，会把盘中价格
      固化成当日收盘，进而污染因子、配对 z 值、以及台账的建仓/平仓价。 */
  function dropLiveBar(df) {
    if (!df || !df.n || sessionClosed()) return df;
    if (df.d[df.n - 1] !== ymd(bjNow())) return df;
    var cut = df.n - 1;
    df.d = df.d.slice(0, cut); df.o = df.o.slice(0, cut); df.h = df.h.slice(0, cut);
    df.l = df.l.slice(0, cut); df.c = df.c.slice(0, cut); df.v = df.v.slice(0, cut);
    df.n = cut;
    return df;
  }

  /** 并发池：按 limit 并发执行 maker(i) -> Promise */
  function pool(n, limit, maker, onDone) {
    var i = 0, act = 0, done = 0;
    return new Promise(function (resolve, reject) {
      function next() {
        while (act < limit && i < n) {
          (function (k) {
            i++; act++;
            maker(k).then(function (r) {
              done++; act--;
              if (onDone) onDone(done, n);
              if (done === n) resolve();
              else next();
            }).catch(function (e) {
              done++; act--;
              if (onDone) onDone(done, n);
              console.warn("fetch fail", k, e && e.message);
              if (done === n) resolve();
              else next();
            });
          })(i);
        }
        if (n === 0) resolve();
      }
      next();
    });
  }

  /* ------------------------------------------------------------- K线抓取 */

  function klinePage(sym, start, end, n) {
    var param = sym + ",day," + start + "," + end + "," + (n || 640);
    var url = KLINE + "?param=" + encodeURIComponent(param) + "&_var=k" + Math.floor(Math.random() * 1e6);
    return fetch(url, { credentials: "omit" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.text();
    }).then(function (txt) {
      var t = txt.trim();
      var i = t.indexOf("=");
      if (t.charAt(0) !== "{" && i > 0 && i < 40) t = t.slice(i + 1);
      var j;
      try { j = JSON.parse(t); } catch (e) { return []; }
      var d = (j.data || {})[sym] || {};
      return d.day || d.qfqday || [];
    });
  }

  /** 完整历史（从 from 起，向后翻页，一般一页 640 根已够） */
  function fullHistory(sym, from) {
    var end = ymd(new Date());
    var seen = {};
    function step(depth) {
      return klinePage(sym, from, end).then(function (rows) {
        if (!rows.length || depth > 4) return;
        for (var i = 0; i < rows.length; i++) seen[rows[i][0]] = rows[i];
        var first = rows[0][0];
        if (first <= from) return;
        var d = new Date(first + "T00:00:00Z");
        d.setUTCDate(d.getUTCDate() - 1);
        end = ymd(d);
        return step(depth + 1);
      });
    }
    return step(0).then(function () {
      return Object.keys(seen).sort().map(function (k) { return seen[k]; });
    });
  }

  /** 送转/拆股修复：|日收益|>40%（或 >+200%）视为公司行为，此前历史按比例缩放 */
  function repair(rows) {
    var n = rows.length;
    var dt = [], O = [], C = [], H = [], L = [], V = [];
    for (var i = 0; i < n; i++) {
      var a = rows[i], c = +a[2], lo = +a[4];
      if (!(c > 0) || !(lo > 0)) continue;
      dt.push(a[0]); O.push(+a[1]); C.push(c); H.push(+a[3]); L.push(lo); V.push(+a[5]);
    }
    var k = dt.length;
    var adj = new Array(k);
    for (var z = 0; z < k; z++) adj[z] = 1;
    for (var i2 = 1; i2 < k; i2++) {
      if (!C[i2 - 1]) continue;
      var r = C[i2] / C[i2 - 1] - 1;
      if (r < -0.40 || r > 2.0) {
        var ratio = C[i2] / C[i2 - 1];
        for (var j = 0; j < i2; j++) adj[j] *= ratio;
      }
    }
    for (var q = 0; q < k; q++) { O[q] *= adj[q]; C[q] *= adj[q]; H[q] *= adj[q]; L[q] *= adj[q]; }
    return { d: dt, o: O, h: H, l: L, c: C, v: V, n: k };
  }

  /* --------------------------------------------------------- 实时快照抓取 */

  function decodeGBK(buf) {
    try { return new TextDecoder("gbk").decode(buf); }
    catch (e) { return new TextDecoder("utf-8").decode(buf); }
  }

  /** 批量实时快照：{code: {px, prev, open, high, low, vol, amt, pe, mcap, time}} */
  function fetchQuotes(codes, onBatch) {
    var out = {}, batches = [];
    for (var i = 0; i < codes.length; i += 50) batches.push(codes.slice(i, i + 50));
    return pool(batches.length, 4, function (k) {
      var list = batches[k].map(function (c) { return "hk" + pad5(c); }).join(",");
      return fetch(QUOTE + list, { credentials: "omit" })
        .then(function (r) { return r.arrayBuffer(); })
        .then(function (b) { return decodeGBK(b); })
        .then(function (txt) {
          parseQuotes(txt, out);
          if (onBatch) onBatch();
        });
    }).then(function () { return out; });
  }

  function parseQuotes(txt, out) {
    var re = /v_hk(\d{5})="([^"]*)"/g, m;
    while ((m = re.exec(txt)) !== null) {
      var f = m[2].split("~");
      if (f.length < 46) continue;
      var num = function (i) { var v = parseFloat(f[i]); return isFinite(v) ? v : null; };
      out[m[1]] = {
        px: num(3), prev: num(4), open: num(5), vol: num(6),
        high: num(33), low: num(34), amt: num(37),
        pe: num(39), mcap: num(44) != null ? num(44) * 1e8 : null,
        time: f[30] || ""
      };
    }
  }

  /* ----------------------------------------------------------- 并发总入口 */

  /**
   * 抓取全部代码的日线 + 实时快照。
   * @returns Promise<{bars:{code:df}, quotes:{code:q}, ok:[...], fail:[...]}>
   */
  function fetchAll(codes, opts) {
    opts = opts || {};
    var conc = opts.concurrency || 12;
    var from = opts.from || FROM_DEFAULT;
    var bars = {}, fail = [], total = codes.length, done = 0;
    return pool(total, conc, function (k) {
      var code = codes[k];
      return fullHistory("hk" + pad5(code), from).then(function (rows) {
        if (rows.length) bars[code] = dropLiveBar(repair(rows));
        else fail.push(code);
      });
    }, function (d, n) {
      done = d;
      if (opts.onProgress) opts.onProgress(d, n, "K线");
    }).then(function () {
      if (opts.onProgress) opts.onProgress(total, total, "实时快照");
      return fetchQuotes(codes, null);
    }).then(function (quotes) {
      return { bars: bars, quotes: quotes, fail: fail };
    });
  }

  /* --------------------------------------------------------- 台账存取 */

  function loadLedgerLocal() {
    try {
      var t = localStorage.getItem(LS_LEDGER);
      return t ? JSON.parse(t) : null;
    } catch (e) { return null; }
  }

  function saveLedgerLocal(l) {
    try { localStorage.setItem(LS_LEDGER, JSON.stringify(l)); } catch (e) { }
  }

  /** 远端台账（github pages 静态文件），与本地取较新者 */
  function loadLedgerRemote() {
    return fetch("ledger.json", { cache: "no-cache" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  function newerLedger(a, b) {
    if (!a) return b;
    if (!b) return a;
    return String(a.last_update_date || "") >= String(b.last_update_date || "") ? a : b;
  }

  /** 页面引导数据：localStorage 里的实时结果比仓库 data.js 新就用它 */
  function pickBootstrap(RAW) {
    try {
      var t = localStorage.getItem(LS_MN);
      if (!t) return RAW;
      var m = JSON.parse(t);
      if (m && m.generated && RAW && RAW.generated &&
          String(m.generated) > String(RAW.generated)) return m;
    } catch (e) { }
    return RAW;
  }

  function saveMNLocal(mn) {
    try {
      localStorage.setItem(LS_MN, JSON.stringify(mn));
      // 体积保护：localStorage 写失败时清掉旧缓存重试一次
    } catch (e) {
      try { localStorage.removeItem(LS_MN); localStorage.setItem(LS_MN, JSON.stringify(mn)); } catch (e2) { }
    }
  }

  function loadMNLocal() {
    try {
      var t = localStorage.getItem(LS_MN);
      return t ? JSON.parse(t) : null;
    } catch (e) { return null; }
  }

  root.LiveData = {
    pad5: pad5, repair: repair, fetchAll: fetchAll, fetchQuotes: fetchQuotes,
    fullHistory: fullHistory, klinePage: klinePage,
    loadLedgerLocal: loadLedgerLocal, saveLedgerLocal: saveLedgerLocal,
    loadLedgerRemote: loadLedgerRemote, newerLedger: newerLedger,
    pickBootstrap: pickBootstrap, saveMNLocal: saveMNLocal, loadMNLocal: loadMNLocal,
    bjNow: bjNow, sessionClosed: sessionClosed, lastClosedSession: lastClosedSession,
    dropLiveBar: dropLiveBar, ymd: ymd,
    LS_MN: LS_MN, LS_LEDGER: LS_LEDGER
  };
})(typeof window !== "undefined" ? window : this);
