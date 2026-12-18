/* live.js — 浏览器端实时数据引擎
 *
 * 直接在浏览器里抓取港交所每日衍生品报告（期权链）与 Nasdaq 公开期权链，
 * 用与 scripts/build.py 完全相同的规则重新打分，然后把结果交给 app.js 渲染。
 * 这样“检查更新”不再依赖仓库里最后一次构建的时间戳。
 *
 * 数据通道：
 *   · 行情（港股 / 美股现价与涨跌幅）  腾讯财经 qt.gtimg.cn，允许跨域，直连
 *   · 港股期权链                       HKEX 日报 zip（dqe / hsio / hhio / htio / mhio），经 CORS 代理
 *   · 美股期权链                       Nasdaq option-chain，经 CORS 代理
 *
 * 代理不可用时逐级降级：港股抓不到就用快照，美股抓不到就用快照，并在页面上写明。
 */
window.LIVE = (function () {
  "use strict";

  var HKEX = "https://www.hkex.com.hk/eng/stat/dmstat/dayrpt/";
  var NDQ = "https://api.nasdaq.com/api/quote/";
  var TX = "https://qt.gtimg.cn/q=";

  var FX_HKD = 7.8;
  var VOL_FLOOR = { US: 200, HK: 500 };
  var SEL_TOP_N = 5, SEL_FLOOR = 4.8, SEL_MIN_KEEP = 3;
  var PROXY_KEY = "or_proxy";
  // Composite-score weights: ΔOI is the dominant factor for both markets.
  var W = { intensity: 0.25, rvol: 0.16, size: 0.14, oi: 0.45 };
  var OI_FLOW_SHARE = 1.0;   // walk-forward: pure OI skew is the best direction input

  var HK_INDEX = [
    { code: "HSI", prefix: "hsio", mult: 50, q: "hkHSI", name: "恒生指数", en: "Hang Seng Index" },
    { code: "MHI", prefix: "mhio", mult: 10, q: "hkHSI", name: "小型恒生指数", en: "Mini-Hang Seng Index" },
    { code: "HSCEI", prefix: "hhio", mult: 50, q: "hkHSCEI", name: "恒生中国企业指数", en: "HSCEI" },
    { code: "HSTECH", prefix: "htio", mult: 50, q: "hkHSTECH", name: "恒生科技指数", en: "Hang Seng TECH" }
  ];

  /* ------------------------------------------------------------ 小工具 */
  function num(x) {
    if (x == null) return 0;
    var s = String(x).replace(/,/g, "").replace(/\$/g, "").replace(/%/g, "").trim();
    if (s === "" || s === "--" || s === "-" || s === "N/A") return 0;
    var v = parseFloat(s);
    return isFinite(v) ? v : 0;
  }
  function round(v, d) { var m = Math.pow(10, d == null ? 2 : d); return Math.round(v * m) / m; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function iso(d) { return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); }
  function parseDay(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
  }
  function daysBetween(a, b) {
    var x = parseDay(a), y = parseDay(b);
    if (!isFinite(x) || !isFinite(y)) return NaN;
    return Math.round((x - y) / 86400000);
  }
  function median(a) {
    if (!a.length) return 0;
    var b = a.slice().sort(function (x, y) { return x - y; });
    var m = b.length >> 1;
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  }
  function hktNow() { return new Date(Date.now() + 8 * 3600e3); }
  function hktStamp() {
    var d = hktNow();
    return iso(d) + " " + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()) + ":" + pad(d.getUTCSeconds());
  }

  var ST = { route: "", hkAt: null, usAt: null, hkOk: null, usOk: null, probe: {} };

  /* --------------------------------------------------------------- 代理
   * 公共 CORS 代理随时可能被限流/关停，这里按可用性排序并保留多条备选。
   * corsproxy.io 的免费通道也已加入（旧版遗漏）。任何一条成功即记住，避免
   * 每次都从头轮一遍死通道。全部失败时不再报错：页面回退到已发布快照。 */
  var PROXIES = [
    ["cors.lol", function (u) { return "https://api.cors.lol/?url=" + encodeURIComponent(u); }],
    ["corsproxy.io", function (u) { return "https://corsproxy.io/?url=" + encodeURIComponent(u); }],
    ["allorigins", function (u) { return "https://api.allorigins.win/raw?url=" + encodeURIComponent(u); }],
    ["codetabs", function (u) { return "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent(u); }],
    ["corsfix", function (u) { return "https://proxy.corsfix.com/?url=" + encodeURIComponent(u); }],
    ["cors.eu.org", function (u) { return "https://cors.eu.org/" + u; }]
  ];
  var good = "";
  try { good = localStorage.getItem("or_proxy_good") || ""; } catch (e) { good = ""; }
  var bad = {};           // 连续失败的代理先冷却 10 分钟
  var BAD_TTL = 600000;

  function customProxy() {
    try { return (localStorage.getItem(PROXY_KEY) || "").trim(); } catch (e) { return ""; }
  }
  function setProxy(v) {
    try { localStorage.setItem(PROXY_KEY, (v || "").trim()); } catch (e) {}
    good = "";
  }
  function getProxy() { return customProxy(); }

  function markBad(name) {
    if (!name) return;
    var b = bad[name] || { n: 0, t: 0 };
    b.n++; b.t = Date.now();
    bad[name] = b;
  }
  function markGood(name) {
    good = name;
    delete bad[name];
    try { localStorage.setItem("or_proxy_good", name); } catch (e) {}
  }
  function proxyList() {
    var now = Date.now();
    var list = PROXIES.filter(function (p) {
      var b = bad[p[0]];
      return !(b && b.n >= 2 && now - b.t < BAD_TTL);
    });
    if (!list.length) list = PROXIES.slice();
    if (good) {
      list.sort(function (a, b) { return (b[0] === good ? 1 : 0) - (a[0] === good ? 1 : 0); });
    }
    var c = customProxy();
    if (c) {
      list.unshift(["自定义", function (u) {
        return c.indexOf("{url}") >= 0 ? c.replace("{url}", encodeURIComponent(u))
          : c + (c.slice(-1) === "=" || c.slice(-1) === "/" ? "" : "") + encodeURIComponent(u);
      }]);
    }
    return list;
  }

  function fetchT(url, opt, ms) {
    opt = opt || {};
    var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 25000);
    var init = { cache: "no-store" };
    if (ctl) init.signal = ctl.signal;
    return fetch(url, init).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) {
        var e = new Error("HTTP " + r.status);
        e.status = r.status;
        throw e;
      }
      return opt.binary ? r.arrayBuffer() : r.text();
    }, function (e) {
      clearTimeout(timer);
      throw e;
    });
  }

  /* 依次尝试代理；404 视为目标不存在，立即停止而不是继续换代理 */
  function viaProxy(url, opt, ms, forced) {
    var list = proxyList();
    if (forced) {
      list = [forced].concat(list.filter(function (p) { return p[0] !== forced[0]; }));
    }
    var i = 0, last = null;
    function next() {
      if (i >= list.length) {
        var why = last && last.message ? "：" + last.message : "";
        var e = new Error("所有 CORS 代理均不可达" + why);
        e.proxies = true;
        throw e;
      }
      var p = list[i++];
      return fetchT(p[1](url), opt, ms).then(function (v) {
        markGood(p[0]);
        ST.route = p[0];
        return v;
      }, function (e) {
        last = e;
        if (e && e.status === 404) throw e;      // 目标不存在：换代理也没用
        markBad(p[0]);
        return next();
      });
    }
    return next();
  }

  /* 并发探测：所有代理同时发一次，取最先成功的那条 */
  function raceProxy(url, ms) {
    var list = proxyList();
    return new Promise(function (resolve, reject) {
      var done = false, fails = 0;
      list.forEach(function (p) {
        fetchT(p[1](url), {}, ms).then(function (v) {
          markGood(p[0]);
          if (done) return;
          done = true;
          resolve({ val: v, proxy: p });
        }, function () {
          markBad(p[0]);
          if (++fails === list.length && !done) { done = true; reject(new Error("所有代理均不可达")); }
        });
      });
    });
  }

  /* 并发执行，保持结果顺序 */
  function seq(items, n, fn) {
    var out = new Array(items.length), i = 0;
    function worker() {
      if (i >= items.length) return Promise.resolve();
      var k = i++;
      return Promise.resolve(fn(items[k], k)).then(function (v) {
        out[k] = v;
        return worker();
      }, function () { return worker(); });
    }
    var ws = [];
    for (var j = 0; j < Math.min(n, items.length); j++) ws.push(worker());
    return Promise.all(ws).then(function () { return out; });
  }

  /* ---------------------------------------------------------------- zip */
  function unzipText(buf) {
    var dv = new DataView(buf);
    var eocd = -1, lo = Math.max(0, buf.byteLength - 66000);
    for (var i = buf.byteLength - 22; i >= lo; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return Promise.reject(new Error("不是有效的 zip 文件"));
    var off = dv.getUint32(eocd + 16, true);
    if (dv.getUint32(off, true) !== 0x02014b50) return Promise.reject(new Error("zip 目录损坏"));
    var method = dv.getUint16(off + 10, true);
    var csize = dv.getUint32(off + 20, true);
    var lho = dv.getUint32(off + 42, true);
    var lnlen = dv.getUint16(lho + 26, true);
    var lelen = dv.getUint16(lho + 28, true);
    var start = lho + 30 + lnlen + lelen;
    var data = new Uint8Array(buf, start, csize);
    if (method === 0) return Promise.resolve(new TextDecoder("utf-8").decode(data));
    if (method !== 8) return Promise.reject(new Error("不支持的压缩方式 " + method));
    if (typeof DecompressionStream === "undefined") {
      return Promise.reject(new Error("浏览器不支持 DecompressionStream，无法解压港交所日报"));
    }
    var s = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Response(s).arrayBuffer().then(function (ab) {
      return new TextDecoder("utf-8").decode(ab);
    });
  }

  function hkReport(prefix, ymd) {
    return viaProxy(HKEX + prefix + ymd + ".zip", { binary: true }, 45000).then(function (buf) {
      return unzipText(buf);
    }).then(function (txt) {
      return txt.split(/\r?\n/);
    }).catch(function (e) {
      if (e && e.status === 404) return null;
      throw e;
    });
  }

  function weekdaysBack(n) {
    var out = [], d = hktNow();
    while (out.length < n) {
      var wd = d.getUTCDay();
      if (wd !== 0 && wd !== 6) out.push(iso(d));
      d = new Date(d.getTime() - 86400e3);
    }
    return out;
  }

  /* 最新一份日报：从最近的工作日往前找 */
  function latestReport(prefix, days) {
    if (prefix === "dqe" && CACHE.dqe && Date.now() - CACHE.dqeAt < 300000) {
      return Promise.resolve(CACHE.dqe);
    }
    var list = days || weekdaysBack(6);
    var i = 0;
    function next() {
      if (i >= list.length) return Promise.resolve(null);
      var d = list[i++];
      return hkReport(prefix, d.replace(/-/g, "").slice(2)).then(function (lines) {
        if (lines && lines.length > 5) {
          if (prefix === "dqe") CACHE.dqeAt = Date.now();
          return { date: d, lines: lines };
        }
        return next();
      }, function (e) {
        if (e && e.status === 404) return next();
        throw e;
      });
    }
    return next();
  }

  /* ------------------------------------------------------------ 解析器 */
  var MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };

  function parseHkExpiry(s) {
    var m = /^(\d{2})([A-Z]{3})(\d{2})$/.exec((s || "").trim());
    if (!m) return null;
    var mon = MONTHS[m[2]];
    if (!mon) return null;
    return (2000 + +m[3]) + "-" + pad(mon) + "-" + m[1];
  }

  function parseMonth(s) {
    var m = /^([A-Z]{3})[- ]?(\d{2})$/.exec((s || "").trim().toUpperCase());
    if (!m) return null;
    var mon = MONTHS[m[1]];
    if (!mon) return null;
    return (2000 + +m[2]) + "-" + pad(mon);
  }

  function csvSplit(s) {
    var out = [], cur = "", q = false;
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (q) {
        if (c === '"') { if (s.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false; }
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === ",") { out.push(cur); cur = ""; }
      else cur += c;
    }
    out.push(cur);
    return out;
  }

  /* 股票期权日报：每个 CLASS 一段，行是合约，段间还有一行类别汇总 */
  function parseDqe(lines) {
    var classes = [], cur = null, summary = {};
    var HDR = /^"CLASS ([A-Z0-9]+) - (.*?)",,,"CLOSING PRICE HK\$\s*([\d.,]+)"/;
    for (var i = 0; i < lines.length; i++) {
      var s = (lines[i] || "").trim();
      if (!s) continue;
      if (s.indexOf('"HKATS CODE"') === 0) continue;
      if (s.indexOf('"CLASS') === 0) {
        var m = HDR.exec(s);
        cur = m ? { ats: m[1], name: m[2], close: num(m[3]), rows: [] } : null;
        if (cur) classes.push(cur);
        continue;
      }
      if (cur && s.charAt(0) !== '"') {
        if (/^\d{2}[A-Z]{3}\d{2},/.test(s)) {
          var p = s.split(",");
          if (p.length >= 12) {
            var exp = parseHkExpiry(p[0]);
            if (exp) {
              cur.rows.push({
                exp: exp, strike: num(p[1]), cp: (p[2] || "").trim().toUpperCase().slice(0, 1),
                last: num(p[6]), chg: num(p[7]), iv: num(p[8]) / 100,
                vol: Math.round(num(p[9])), oi: Math.round(num(p[10])), doi: Math.round(num(p[11]))
              });
            }
          }
        }
        continue;
      }
      if (s.charAt(0) !== '"' && /^[A-Z0-9]{2,5},/.test(s)) {
        var q = csvSplit(s);
        if (q.length >= 10 && /^[A-Z0-9]{2,5}$/.test(q[0])) {
          summary[q[0]] = {
            name: q[1], sehk: (q[2] || "").replace(/[()]/g, ""),
            vol: Math.round(num(q[3])), oi: Math.round(num(q[6])), iv: num(q[9]) / 100
          };
        }
      }
    }
    return { classes: classes, summary: summary };
  }

  /* 指数期权日报 */
  function parseIdx(lines) {
    var rows = [], started = false;
    for (var i = 0; i < lines.length; i++) {
      var s = (lines[i] || "").trim();
      if (!s) continue;
      if (s.indexOf('"CONTRACT MONTH"') === 0) { started = true; continue; }
      if (!started || s.charAt(0) === '"') continue;
      var p = s.split(",");
      if (p.length < 20) continue;
      var mon = parseMonth(p[0]);
      if (!mon) continue;
      rows.push({
        month: mon, strike: num(p[1]), cp: (p[2] || "").trim().toUpperCase().slice(0, 1),
        last: num(p[11]), chg: num(p[12]), iv: num(p[13]) / 100,
        vol: Math.round(num(p[17])), oi: Math.round(num(p[18])), doi: Math.round(num(p[19]))
      });
    }
    return rows;
  }

  /* 指数期权到期日 = 合约月最后一个交易日的前一个交易日 */
  function monthExpiry(month) {
    var y = +month.slice(0, 4), m = +month.slice(5, 7);
    var d = new Date(Date.UTC(y, m, 1) - 86400e3);
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = new Date(d.getTime() - 86400e3);
    d = new Date(d.getTime() - 86400e3);
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = new Date(d.getTime() - 86400e3);
    return iso(d);
  }

  /* -------------------------------------------------------------- 行情 */
  function quotes(codes) {
    var out = {}, chunks = [];
    for (var i = 0; i < codes.length; i += 40) chunks.push(codes.slice(i, i + 40));
    return seq(chunks, 4, function (ch) {
      return fetchT(TX + ch.join(","), { binary: true }, 15000).then(function (buf) {
        var txt = new TextDecoder("gbk").decode(buf);
        txt.split(/\r?\n/).forEach(function (line) {
          if (line.indexOf("~") < 0) return;
          var p = line.split("~");
          if (p.length < 33) return;
          var key = p[0].split("=")[0].replace("v_", "");
          out[key] = { name: p[1], price: num(p[3]), prev: num(p[4]), chg: num(p[32]) };
        });
      }).catch(function () {});
    }).then(function () { return out; });
  }

  /* 日线：腾讯前复权日线，港股与美股都支持，允许跨域 */
  function bars(market, code, n) {
    var sym = market === "HK" ? "hk" + code : "us" + code;
    var kind = market === "HK" ? "hkfqkline" : "usfqkline";
    var url = "https://web.ifzq.gtimg.cn/appstock/app/" + kind +
      "/get?param=" + sym + ",day,,," + (n || 90) + ",qfq";
    return fetchT(url, {}, 12000).then(function (t) {
      var d = (JSON.parse(t).data || {})[sym] || {};
      var arr = d.qfqday || d.day || [];
      var out = [];
      arr.forEach(function (r) {
        var c = +r[2];
        if (!r[0] || !isFinite(c) || !c) return;
        out.push({ d: r[0], o: +r[1], c: c, h: +r[3], l: +r[4], v: +r[5] });
      });
      out.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
      return out.slice(-(n || 90));
    }).catch(function () { return []; });
  }

  /* ---------------------------------------------------------- 美股期权 */
  function parseUs(txt) {
    var d;
    try { d = JSON.parse(txt); } catch (e) { return null; }
    var data = d && d.data;
    if (!data) return null;
    var src = (data.table && data.table.rows) || [];
    var rows = [];
    for (var i = 0; i < src.length; i++) {
      var row = src[i];
      var strike = num(row.strike);
      if (strike <= 0) continue;
      var exp = null;
      var m = /--(\d{6})[cp](\d+)$/.exec(row.drillDownURL || "");
      if (m) {
        var ymd = m[1];
        exp = "20" + ymd.slice(0, 2) + "-" + ymd.slice(2, 4) + "-" + ymd.slice(4, 6);
      } else if (row.expirygroup) {
        var t = Date.parse(row.expirygroup + " UTC");
        if (!isFinite(t)) continue;
        exp = iso(new Date(t));
      } else continue;
      ["C", "P"].forEach(function (cp) {
        var pre = cp === "C" ? "c_" : "p_";
        var vol = Math.round(num(row[pre + "Volume"]));
        var oi = Math.round(num(row[pre + "Openinterest"]));
        var last = num(row[pre + "Last"]);
        var bid = num(row[pre + "Bid"]), ask = num(row[pre + "Ask"]);
        if (!vol && !oi && !last) return;
        rows.push({ exp: exp, strike: strike, cp: cp, last: last, bid: bid, ask: ask,
          vol: vol, oi: oi, doi: 0 });
      });
    }
    return { lastTrade: data.lastTrade || "", rows: rows };
  }

  /* o.only: 只走探测到的那条通道；o.ms: 单次超时 */
  function usChain(sym, assetclass, o) {
    o = o || {};
    var u = NDQ + sym + "/option-chain?assetclass=" + (assetclass || "stocks") +
      "&limit=5000&fromdate=all&todate=all&excode=oprac&callput=callput&money=all&type=all";
    var p = (o.only && ST.usProxy)
      ? fetchT(ST.usProxy[1](u), {}, o.ms || 12000)
      : viaProxy(u, {}, o.ms || 20000, o.forced ? ST.usProxy : null);
    return p.then(parseUs);
  }

  function usDataDate(lt) {
    var m = /AS OF ([A-Z]{3} \d{1,2}, \d{4})/.exec(lt || "");
    if (!m) return null;
    var t = Date.parse(m[1] + " UTC");
    return isFinite(t) ? iso(new Date(t)) : null;
  }
  function usIndexValue(lt) {
    var m = /([\d,]+\.\d+)\s*\(AS OF/.exec(lt || "");
    return m ? num(m[1]) : 0;
  }

  /* ------------------------------------------------------------- 定价 */
  function npdf(x) { return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI); }
  function ncdf(x) {
    // Abramowitz & Stegun 7.1.26
    var t = 1 / (1 + 0.2316419 * Math.abs(x));
    var d = 0.3989423 * Math.exp(-x * x / 2);
    var p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return x > 0 ? 1 - p : p;
  }
  function bsIV(price, S, K, T, cp, r) {
    r = r == null ? 0.04 : r;
    if (!(price > 0 && S > 0 && K > 0 && T > 0)) return null;
    var intrinsic = cp === "C" ? Math.max(0, S - K) : Math.max(0, K - S);
    if (price <= intrinsic * 0.999) return null;
    function theo(v) {
      var d1 = (Math.log(S / K) + (r + 0.5 * v * v) * T) / (v * Math.sqrt(T));
      var d2 = d1 - v * Math.sqrt(T);
      return cp === "C" ? S * ncdf(d1) - K * Math.exp(-r * T) * ncdf(d2)
        : K * Math.exp(-r * T) * ncdf(-d2) - S * ncdf(-d1);
    }
    var lo = 0.02, hi = 4;
    if (theo(lo) > price || theo(hi) < price) return null;
    for (var i = 0; i < 40; i++) {
      var mid = 0.5 * (lo + hi);
      if (theo(mid) > price) hi = mid; else lo = mid;
    }
    return 0.5 * (lo + hi);
  }

  function atmIV(rows, spot) {
    if (!spot) return 0;
    var best = null;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (r.cp !== "C" || !(r.iv > 0)) continue;
      var d = Math.abs(r.strike / spot - 1);
      if (!best || d < best[0]) best = [d, r.iv];
    }
    return best ? best[1] : 0;
  }

  function maxPain(rows) {
    var set = {}, strikes = [];
    rows.forEach(function (r) { if (r.oi > 0 && !set[r.strike]) { set[r.strike] = 1; strikes.push(r.strike); } });
    strikes.sort(function (a, b) { return a - b; });
    if (!strikes.length) return null;
    var best = null, bestVal = null;
    var step = Math.max(1, Math.floor(strikes.length / 60));
    for (var i = 0; i < strikes.length; i += step) {
      var k = strikes[i], pain = 0;
      for (var j = 0; j < rows.length; j++) {
        var r = rows[j];
        if (!(r.oi > 0)) continue;
        if (r.cp === "C" && k > r.strike) pain += (k - r.strike) * r.oi;
        else if (r.cp === "P" && k < r.strike) pain += (r.strike - k) * r.oi;
      }
      if (bestVal == null || pain < bestVal) { best = k; bestVal = pain; }
    }
    return best;
  }

  /* --------------------------------------------------------- 成交量基准 */
  function volPrior(market, totOI) {
    var oi = Math.max(totOI || 0, 0);
    if (market === "US") {
      var t = 0.020 + 0.022 * Math.log10(Math.max(oi, 1) / 1e4);
      return Math.min(Math.max(t, 0.015), 0.11) * oi;
    }
    return 0.025 * oi;
  }

  function histVolumes(vh, market, code, asof, n) {
    var key = market === "HK" ? "hk" : "us";
    var bag = vh[key] || {};
    var days = Object.keys(bag).sort();
    var out = [];
    for (var i = 0; i < days.length; i++) {
      if (days[i] >= asof) break;
      var v = (bag[days[i]] || {})[code];
      if (v != null) out.push(v);
    }
    return out.slice(-(n || 20));
  }

  function baseVolume(vh, market, code, totOI, asof) {
    var prior = volPrior(market, totOI);
    var vals = histVolumes(vh, market, code, asof, 20);
    var base;
    if (vals.length >= 5) base = median(vals);
    else if (vals.length) base = 0.5 * median(vals) + 0.5 * prior;
    else base = prior;
    return Math.max(base, VOL_FLOOR[market] || 200);
  }

  /* ------------------------------------------------------------ 打分器 */
  function expiryWeight(dte) {
    if (dte <= 2) return 0;
    if (dte <= 4) return 0.45;
    if (dte <= 7) return 0.75;
    return 1;
  }

  /* day-over-day open-interest change (HKEX publishes this directly;
     Nasdaq OI is diffed against the previous snapshot in data/oihist.json). */
  function oiChangeStats(rows, totOi) {
    var cAdd = 0, pAdd = 0, cCut = 0, pCut = 0;
    rows.forEach(function (r) {
      var d = r.doi || 0;
      if (r.cp === "C") { if (d > 0) cAdd += d; else cCut -= d; }
      else { if (d > 0) pAdd += d; else pCut -= d; }
    });
    var fresh = cAdd + pAdd, cut = cCut + pCut;
    return { c_add: cAdd, p_add: pAdd, c_cut: cCut, p_cut: pCut,
      fresh: fresh, cut: cut, net: (cAdd - cCut) - (pAdd - pCut), tot_oi: totOi || 0,
      skew: (cAdd - pAdd) / Math.max(fresh, 1) };
  }
  function oiSignal(oi, baseVol) {
    if (!oi) return 0;
    var churn = oi.fresh + oi.cut;
    var totOi = Math.max(oi.tot_oi || 0, 1);
    return Math.min(churn / totOi / 0.10, 1);
  }
  /* direction signal shared with the backtest: premium flow + OI skew */
  function signalFlow(flowPrem, oi) {
    if (oi && oi.fresh >= 400) return (1 - OI_FLOW_SHARE) * flowPrem + OI_FLOW_SHARE * oi.skew;
    return flowPrem;
  }

  function detect(rows, spot, mult, market, asof, baseVol, oi, useOi) {
    var minVol = market === "US" ? 50 : 100;
    var minPrem = market === "US" ? 8e3 : 6e4;
    if (useOi == null) useOi = true;
    if (!oi) oi = oiChangeStats(rows);
    var aiv = atmIV(rows, spot) || 0.35;
    var totVol = 0, totOI = 0;
    rows.forEach(function (r) { totVol += r.vol; totOI += r.oi; });
    if (baseVol == null) baseVol = Math.max(volPrior(market, totOI), VOL_FLOOR[market] || 200);
    var rvolName = totVol / Math.max(baseVol, 1);
    var dtes = {}, hits = [];

    rows.forEach(function (r) {
      var dte = dtes[r.exp];
      if (dte == null) {
        dte = daysBetween(r.exp, asof);
        if (!isFinite(dte)) { dtes[r.exp] = 0; return; }
        dtes[r.exp] = dte;
      }
      var ew = expiryWeight(dte);
      if (ew <= 0) return;
      var doiRaw = r.doi || 0;
      var oiBig = useOi &&
        Math.abs(doiRaw) >= Math.max(0.02 * baseVol, 500);
      if (r.vol < minVol && !oiBig) return;
      var prem = r.vol * r.last * mult;
      if (prem < minPrem && !oiBig) return;
      var money = spot ? r.strike / spot : 1;
      var itm = r.cp === "C" ? spot > r.strike : spot < r.strike;
      if (itm && Math.abs(money - 1) > 0.12) return;
      var volOI = r.vol / Math.max(r.oi, 1);
      var turn = r.vol / Math.max(r.oi, 0.01 * baseVol);
      var premUsd = prem / (market === "HK" ? FX_HKD : 1);
      var s = 0;
      s += Math.min(Math.log2(1 + turn) / 3, 1) * 2.20;
      s += Math.min(Math.log2(Math.max(rvolName, 1)) / 2.5, 1) * 1.60;
      s += Math.min(Math.log10(1 + premUsd / 2e5) / 1.6, 1) * 0.90;
      if (Math.abs(money - 1) >= 0.03 && Math.abs(money - 1) <= 0.20) s += 0.45;
      if (aiv && r.iv > aiv * 1.20) s += Math.min((r.iv / aiv - 1) * 2, 0.8);
      if (useOi) {
        var doi = doiRaw;
        var doiFrac = Math.abs(doi) / Math.max(r.oi, 1);
        var doiVsBase = Math.abs(doi) / Math.max(baseVol, 1);
        if (doi > 0) {
          s += Math.min(Math.log2(1 + doiFrac / 0.10) / 2.5, 1) * 0.85;
          s += Math.min(Math.log2(1 + doiVsBase / 0.04) / 2.0, 1) * 0.65;
        } else if (doi < 0) {
          s += Math.min(Math.log2(1 + doiFrac / 0.12) / 2.5, 1) * 0.60;
          s += Math.min(Math.log2(1 + doiVsBase / 0.05) / 2.0, 1) * 0.45;
        }
      } else if (doiRaw > 0 && doiRaw / Math.max(r.oi, 1) > 0.15) s += 0.40;
      if (turn < 0.3 && doiRaw <= 0) s -= 0.70;
      s *= ew * (itm ? 0.55 : 1);
      hits.push({
        exp: r.exp, strike: r.strike, cp: r.cp, last: r.last, vol: r.vol, oi: r.oi,
        doi: r.doi, iv: round(r.iv, 4), prem: Math.round(prem), vol_oi: round(volOI, 2),
        dte: dte, money: round(money, 3), score: round(s, 2)
      });
    });
    hits.sort(function (a, b) { return b.score - a.score; });
    return hits;
  }

  var W_HK = { intensity: 0.35, rvol: 0.20, size: 0.10, oi: 0.35 };
  var W_US = { intensity: 0.25, rvol: 0.16, size: 0.14, oi: 0.45 };
  function compositeScore(hits, totPrem, market, rvol, oi, baseVol) {
    var W = market === "HK" ? W_HK : W_US;
    var strong = hits.filter(function (h) { return h.score >= 2; }).slice(0, 5);
    if (!strong.length) return 0;
    var intensity = 0;
    strong.forEach(function (h) { intensity += h.score; });
    intensity /= strong.length;
    var usd = totPrem / (market === "HK" ? FX_HKD : 1);
    var premN = Math.min(Math.log10(1 + usd / 1e6) / 2.5, 1);
    var rvolN = Math.min(Math.log2(Math.max(rvol, 1)) / 3, 1);
    var intenN = Math.min(intensity / 3.2, 1);
    if (oi) {
      var oiN = oiSignal(oi, baseVol);
      return round(10 * (W.intensity * intenN + W.rvol * rvolN +
        W.size * premN + W.oi * oiN), 2);
    }
    var volSum = W.intensity + W.rvol + W.size;
    return round(10 * (W.intensity * intenN + W.rvol * rvolN + W.size * premN) / volSum, 2);
  }

  function selectTop(cands) {
    var sorted = cands.slice().sort(function (a, b) { return b.score - a.score; });
    var keep = sorted.filter(function (c) { return c.score >= SEL_FLOOR; }).slice(0, SEL_TOP_N);
    if (keep.length < SEL_MIN_KEEP) keep = sorted.slice(0, SEL_MIN_KEEP);
    return keep;
  }

  function momentum(bars, n) {
    if (bars.length <= n) return 0;
    var a = bars[bars.length - 1].c, b = bars[bars.length - 1 - n].c;
    return b ? a / b - 1 : 0;
  }
  function atrPct(bars, n) {
    n = n || 20;
    if (bars.length < n + 1) return 0.03;
    var sum = 0, cnt = 0;
    for (var i = bars.length - n; i < bars.length; i++) {
      var pc = bars[i - 1].c;
      if (!pc) continue;
      sum += Math.max(bars[i].h - bars[i].l, Math.abs(bars[i].h - pc), Math.abs(bars[i].l - pc)) / pc;
      cnt++;
    }
    return cnt ? sum / cnt : 0.03;
  }
  function realisedVol(bars, n) {
    n = n || 20;
    if (bars.length < n + 1) return 0.35;
    var rets = [];
    for (var i = bars.length - n; i < bars.length; i++) {
      if (bars[i - 1] && bars[i - 1].c) rets.push(Math.log(bars[i].c / bars[i - 1].c));
    }
    if (rets.length < 2) return 0.35;
    var mu = 0;
    rets.forEach(function (x) { mu += x; });
    mu /= rets.length;
    var v = 0;
    rets.forEach(function (x) { v += (x - mu) * (x - mu); });
    v /= rets.length - 1;
    return Math.sqrt(v * 252);
  }

  function forecast(spot, hits, bars, aiv, calib, market, score, flowPrem, oi) {
    var callPrem = 0, putPrem = 0, doiCall = 0, doiPut = 0;
    hits.forEach(function (h) {
      if (h.cp === "C") { callPrem += h.prem; if (h.doi > 0) doiCall += h.doi; }
      else { putPrem += h.prem; if (h.doi > 0) doiPut += h.doi; }
    });
    var flow;
    if (flowPrem) {
      var totAll = flowPrem[0] + flowPrem[1];
      flow = totAll ? (flowPrem[0] - flowPrem[1]) / totAll : 0;
    } else {
      var tot = callPrem + putPrem;
      flow = tot ? (callPrem - putPrem) / tot : 0;
    }
    var doiSkew = (doiCall - doiPut) / Math.max(doiCall + doiPut, 1);
    flow = signalFlow(flow, oi);
    var flowLabel = flow > 0.12 ? "看涨" : flow < -0.12 ? "看跌" : "混合";
    var m5 = momentum(bars, 5), m20 = momentum(bars, 20);
    var rv = realisedVol(bars);
    var volPrem = rv ? (aiv - rv) / rv : 0;
    var atr = atrPct(bars);
    var band = atr * Math.sqrt(10) * (1 + Math.max(Math.min(volPrem, 0.6), -0.3) * 0.35);

    var baseUp = calib && calib.base_up != null ? calib.base_up : 0.5;
    var baseMean = calib && calib.base_mean != null ? calib.base_mean : 0;
    var bkt = score >= 7 ? ">=7" : score >= 5.5 ? "5.5-7" : "<5.5";
    // CONTRARIAN: predicted direction = reverse of raw option flow
    var direction = flow > 0 ? "bearish" : "bullish";
    var buckets = (calib && calib.buckets) || {};
    var cal = buckets[direction + "|" + bkt] || null;
    if (Math.abs(flow) <= 0.12) {
      var other = buckets[(direction === "bullish" ? "bearish" : "bullish") + "|" + bkt];
      if (cal && other) {
        cal = { n: cal.n + other.n, excess: round((cal.excess + other.excess) / 2, 2),
          win: round((cal.win + other.win) / 2, 3) };
      }
    }
    var shrink = 0.65, excess = 0, basis;
    // v7 unified verdict: the calibrated edge sign is the single source of
    // truth for label / direction badge. Keep in lockstep with build.py.
    if (cal && market === "HK") {
      excess = cal.excess * shrink;
      basis = "backtest";
    } else {
      // contrarian prior even without a backtest bucket
      excess = (direction === "bullish" ? 1 : -1) * 0.89 * shrink;
      basis = "flow";
    }
    var expRet = basis === "backtest" ? baseMean + excess : excess;
    var edge = Math.abs(excess);
    var verdict = (flowLabel === "混合" || edge < 0.05) ? "中性"
      : (direction === "bullish" ? "看涨" : "看跌");
    var label = verdict;
    // display probability mapped from the same edge so it agrees with verdict
    var pUp = verdict === "中性" ? 0.5
      : 0.5 + (verdict === "看涨" ? 1 : -1) * Math.min(edge * 0.15, 0.18);
    pUp = Math.min(Math.max(pUp, 0.05), 0.95);
    var mid = spot * (1 + expRet / 100);
    return {
      score: round(excess / 3, 3), label: label, verdict: verdict, flow_label: flowLabel, basis: basis,
      p_up: round(pUp, 3), exp_ret: round(expRet, 2), bucket: direction + "|" + bkt,
      bucket_n: cal ? cal.n : 0, bucket_excess: cal ? cal.excess : 0,
      bucket_win: cal ? cal.win : null,
      call_prem: Math.round(callPrem), put_prem: Math.round(putPrem),
      call_prem_all: Math.round(flowPrem ? flowPrem[0] : callPrem),
      put_prem_all: Math.round(flowPrem ? flowPrem[1] : putPrem),
      flow: round(flow, 3), doi_skew: round(doiSkew, 3),
      mom5: round(m5, 4), mom20: round(m20, 4), iv_atm: round(aiv, 4), rv20: round(rv, 4),
      iv_prem: round(volPrem, 3), band: round(band, 4),
      exp_low: round(mid * (1 - band), 2), exp_high: round(mid * (1 + band), 2),
      exp_mid: round(mid, 2), horizon_days: 10
    };
  }

  function chainPack(id, market, code, name, kind, spot, chg, mult, rows, asof, extra) {
    var exps = [], seen = {};
    rows.forEach(function (r) { if (!seen[r.exp]) { seen[r.exp] = 1; exps.push(r.exp); } });
    exps.sort();
    var ei = {};
    exps.forEach(function (e, i) { ei[e] = i; });
    var packed = rows.map(function (r) {
      return [ei[r.exp], round(r.strike, 3), r.cp === "C" ? 0 : 1, round(r.last, 3),
        r.vol, r.oi, r.doi || 0, round(r.iv || 0, 4)];
    });
    packed.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]; });
    var o = {
      id: id, market: market, code: code, name: name, kind: kind,
      price: round(spot, 3), chg: round(chg, 2), mult: mult, asof: asof,
      expiries: exps, rows: packed,
      tot_vol: rows.reduce(function (s, r) { return s + r.vol; }, 0),
      tot_oi: rows.reduce(function (s, r) { return s + r.oi; }, 0),
      call_vol: rows.filter(function (r) { return r.cp === "C"; }).reduce(function (s, r) { return s + r.vol; }, 0),
      put_vol: rows.filter(function (r) { return r.cp === "P"; }).reduce(function (s, r) { return s + r.vol; }, 0),
      call_oi: rows.filter(function (r) { return r.cp === "C"; }).reduce(function (s, r) { return s + r.oi; }, 0),
      put_oi: rows.filter(function (r) { return r.cp === "P"; }).reduce(function (s, r) { return s + r.oi; }, 0)
    };
    // Factor snapshot (IV skew / term structure / PCR / dealer-gamma proxy)
    // computed with the shared browser engine so live and snapshot paths agree.
    if (window.IVF) {
      var frows = rows;
      o.factors = IVF.snapshot(frows, spot, asof, mult);
      o.surface = IVF.surface(frows, spot, asof);
    }
    if (extra) for (var k in extra) if (extra.hasOwnProperty(k)) o[k] = extra[k];
    return o;
  }

  function unpack(ch) {
    return ch.rows.map(function (r) {
      return { exp: ch.expiries[r[0]], strike: r[1], cp: r[2] === 0 ? "C" : "P",
        last: r[3], vol: r[4], oi: r[5], doi: r[6], iv: r[7] };
    });
  }

  /* ------------------------------------------------------- 抓取主流程 */
  var CACHE = { dqe: null, dqeAt: 0, idx: {}, volhist: null, oihist: null,
    calib: null, quotes: {} };

  function volhist() {
    if (CACHE.volhist) return Promise.resolve(CACHE.volhist);
    return fetchT("data/volhist.json", {}, 15000).then(function (t) {
      CACHE.volhist = JSON.parse(t);
      CACHE.volhist.hk = CACHE.volhist.hk || {};
      CACHE.volhist.us = CACHE.volhist.us || {};
      return CACHE.volhist;
    }).catch(function () { return { hk: {}, us: {} }; });
  }

  /* Previous session's per-contract OI (published snapshot).  Nasdaq only
     publishes the OI level, so US ΔOI = fresh OI − this baseline. */
  function oihist() {
    if (CACHE.oihist) return Promise.resolve(CACHE.oihist);
    return fetchT("data/oihist.json", {}, 15000).then(function (t) {
      CACHE.oihist = JSON.parse(t) || {};
      CACHE.oihist.us = CACHE.oihist.us || {};
      return CACHE.oihist;
    }).catch(function () { return { us: {} }; });
  }

  function applyPrevDoi(rows, prev, asof) {
    if (!prev || !prev.oi) return;
    // Level-based (not date-based), matching build.py: Nasdaq can roll the
    // AS OF date while re-serving the same OI levels.  If almost no contract
    // moved, reuse the published ΔOI; otherwise diff the levels.  Keying off
    // the date alone once zeroed every US ΔOI and poisoned later builds.
    var prevOi = prev.oi || {}, prevDoi = prev.doi || {}, olderOi = prev.prev_oi || {};
    function nchanged(base) {
      var n = 0;
      rows.forEach(function (r) {
        if (!r.oi) return;
        var ck = r.exp + "|" + r.strike + "|" + r.cp;
        if (!(ck in base) || r.oi !== base[ck]) n++;
      });
      return n;
    }
    function diff(base) {
      rows.forEach(function (r) {
        if (!r.oi) { r.doi = 0; return; }
        var ck = r.exp + "|" + r.strike + "|" + r.cp;
        r.doi = r.oi - (base[ck] || 0);
      });
    }
    if (nchanged(prevOi) >= 3) { diff(prevOi); return; }
    if (prevDoi && Object.keys(prevDoi).some(function (k) { return prevDoi[k]; })) {
      rows.forEach(function (r) {
        var ck = r.exp + "|" + r.strike + "|" + r.cp;
        r.doi = prevDoi[ck] || 0;
      });
      return;
    }
    if (Object.keys(olderOi).length && nchanged(olderOi) >= 3) { diff(olderOi); return; }
    rows.forEach(function (r) { r.doi = 0; });
  }

  function calibration(fallback) {
    if (CACHE.calib) return Promise.resolve(CACHE.calib);
    if (fallback && fallback.buckets) { CACHE.calib = fallback; return Promise.resolve(fallback); }
    return fetchT("data/backtest.json", {}, 20000).then(function (t) {
      CACHE.calib = (JSON.parse(t) || {}).calibration || { buckets: {} };
      return CACHE.calib;
    }).catch(function () { return { buckets: {} }; });
  }

  function pubChain(id) {
    return fetchT("data/chains/" + id + ".json", {}, 12000).then(function (t) {
      return JSON.parse(t);
    }).catch(function () { return null; });
  }

  /* 港股：日报 → 每条期权链 */
  function buildHk(step) {
    return latestReport("dqe", weekdaysBack(6)).then(function (rep) {
      if (!rep) throw new Error("港交所日报不可达");
      ST.hkAt = rep.date;
      CACHE.dqe = rep;
      var parsed = parseDqe(rep.lines);
      var classes = parsed.classes.filter(function (c) {
        var s = (parsed.summary[c.ats] || {}).sehk || "";
        return /^\d{5}$/.test(s) && c.rows.length;
      });
      step("hk-report", "ok", rep.date + " · " + classes.length + " 个期权类别");
      var codes = [];
      classes.forEach(function (c) { codes.push("hk" + parsed.summary[c.ats].sehk); });
      HK_INDEX.forEach(function (x) { codes.push(x.q); });
      return quotes(codes).then(function (q) {
        CACHE.quotes = q;
        step("hk-quotes", "ok", Object.keys(q).length + " 个报价");
        return { rep: rep, classes: classes, summary: parsed.summary, q: q };
      });
    });
  }

  /* 港股指数期权 */
  function buildHkIndex(repDate, q, step) {
    var ymd = repDate.replace(/-/g, "").slice(2);
    var out = [];
    return seq(HK_INDEX, 4, function (ix) {
      return hkReport(ix.prefix, ymd).then(function (lines) {
        if (!lines) return null;
        var rows = parseIdx(lines);
        if (!rows.length) return null;
        rows.forEach(function (r) {
          r.exp = monthExpiry(r.month);
          delete r.month;
        });
        rows = rows.filter(function (r) { return r.exp; });
        var qq = q[ix.q] || {};
        var spot = qq.price || 0;
        if (!spot) {
          var best = rows[0];
          rows.forEach(function (r) { if (r.oi > best.oi) best = r; });
          spot = best.strike;
        }
        out.push({ code: ix.code, name: ix.code === "MHI" ? ix.name : (qq.name || ix.name),
          en: ix.en, mult: ix.mult, spot: spot, chg: qq.chg || 0, rows: rows });
        return true;
      }).catch(function () { return null; });
    }).then(function () {
      step("hk-index", "ok", out.map(function (x) { return x.code; }).join(" / ") || "无");
      return out;
    });
  }

  /* 美股：逐个标的抓期权链 */
  function buildUs(targets, step) {
    var ok = [], failed = 0, done = 0, stop = false, only = false;

    function one(t, ms) {
      if (stop) return Promise.resolve(null);
      return usChain(t.code, null, { only: only, ms: ms }).then(function (res) {
        done++;
        if (res && res.rows.length) ok.push({ t: t, res: res }); else failed++;
        if (failed >= 3) only = true;
        if (done % 10 === 0) step("us-chain", "run", done + "/" + targets.length + " · 成功 " + ok.length);
        return null;
      }).catch(function () {
        done++; failed++;
        if (failed >= 3) only = true;
        return null;
      });
    }

    /* 先用 4 个标的确认通道，避免整轮 140 次都卡在死通道上 */
    var head = targets.slice(0, 4), rest = targets.slice(4);
    return seq(head, 4, function (t) { return one(t, 8000); }).then(function () {
      if (ok.length < 2) {
        var e = new Error("美股期权链不可达");
        e.proxies = true;
        throw e;
      }
      step("us-chain", "run", "通道可用，抓取 " + targets.length + " 个标的");
      return seq(rest, 5, function (t) {
        if (failed >= 12 && ok.length * 2 < failed) stop = true;
        return one(t, only ? 10000 : 12000);
      });
    }).then(function () {
      if (!ok.length) {
        var e = new Error("美股期权链不可达");
        e.proxies = true;
        throw e;
      }
      step("us-chain", "ok", ok.length + "/" + targets.length + " 个标的");
      return ok;
    });
  }

  /* 从一条期权链算出候选，返回 candidate 或 null */
  function candidate(ch, rows, vh) {
    var spot = ch.price;
    if (!rows.length || !spot) return null;
    var asof = ch.asof;
    var bv = baseVolume(vh, ch.market, ch.code, ch.tot_oi, asof);
    var rvol = ch.tot_vol / Math.max(bv, 1);
    // ΔOI drives both markets now; US rows carry doi diffed against the
    // previous OI snapshot in buildUs()/chainFor().
    var oi = oiChangeStats(rows, ch.tot_oi);
    var oiN = oiSignal(oi, bv);
    var oiDriven = !!(oi && oiN >= 0.45 && oi.fresh >= 4000);
    var hits = detect(rows, spot, ch.mult, ch.market, asof, bv, oi, true);
    var strong = hits.filter(function (h) { return h.score >= 2; }).slice(0, 12);
    if (oiDriven) { if (strong.length < 1) return null; }
    else if (strong.length < 2 || (strong.length < 3 && rvol < 3.5)) return null;
    var totPrem = 0;
    hits.forEach(function (h) { totPrem += h.prem; });
    var usdPrem = totPrem / (ch.market === "HK" ? FX_HKD : 1);
    if (!oiDriven && rvol < 1.8 && !(usdPrem >= 2.5e7 && rvol >= 1.2)) return null;
    var premFloor = oiDriven ? 0 : (ch.market === "HK" ? 8e5 : 1.5e5);
    if (totPrem < premFloor) return null;
    var score = compositeScore(hits, totPrem, ch.market, rvol, oi, bv);
    var cAll = 0, pAll = 0, nExp = 0;
    rows.forEach(function (r) {
      var dte = daysBetween(r.exp, asof);
      if (!isFinite(dte)) return;
      if (dte <= 2 && r.vol > 0) nExp++;
      if (dte < 3) return;
      var money = spot ? r.strike / spot : 1;
      var itm = r.cp === "C" ? spot > r.strike : spot < r.strike;
      if (itm && Math.abs(money - 1) > 0.12) return;
      if (r.cp === "C") cAll += r.vol * r.last * ch.mult;
      else pAll += r.vol * r.last * ch.mult;
    });
    return { ch: ch, rows: rows, hits: hits, strong: strong, tot_prem: totPrem,
      score: score, flow_prem: [cAll, pAll], rvol: rvol, base_vol: bv, n_expiry: nExp,
      oi: oi, oi_n: oiN, oi_driven: oiDriven };
  }

  function anomalyFrom(cand, hist, calib) {
    var ch = cand.ch, rows = cand.rows, strong = cand.strong;
    var aiv = ch.iv_atm || atmIV(rows, ch.price);
    var fc = forecast(ch.price, strong, hist || [], aiv, calib, ch.market, cand.score,
      cand.flow_prem, cand.oi);
    fc.max_pain = maxPain(rows);
    var nowIso = hktNow().toISOString().slice(0, 10);
    var near = ch.expiries.filter(function (e) { return e >= nowIso; });
    if (near.length) {
      var er = rows.filter(function (r) { return r.exp === near[0] && r.oi > 0; });
      if (er.length) {
        var wall = er[0];
        er.forEach(function (r) { if (r.oi > wall.oi) wall = r; });
        fc.wall_strike = wall.strike;
        fc.wall_oi = wall.oi;
        fc.wall_exp = near[0];
      }
    }
    var callPrem = 0, putPrem = 0;
    strong.forEach(function (h) { if (h.cp === "C") callPrem += h.prem; else putPrem += h.prem; });
    // radar direction badge shares the unified verdict with the two-week label
    var direction = fc.verdict === "看涨" ? "bullish" : fc.verdict === "看跌" ? "bearish" : "mixed";
    return {
      id: ch.id, market: ch.market, code: ch.code, name: ch.name, kind: ch.kind,
      group: ch.group, price: ch.price, chg: ch.chg, mult: ch.mult, asof: ch.asof,
      score: cand.score, direction: direction,
      call_prem: Math.round(callPrem), put_prem: Math.round(putPrem),
      net_prem: Math.round(callPrem - putPrem), tot_prem: Math.round(cand.tot_prem),
      n_hits: cand.hits.length, n_strong: strong.length,
      vol: ch.tot_vol, oi: ch.tot_oi, call_vol: ch.call_vol, put_vol: ch.put_vol,
      iv_atm: round(aiv, 4), rvol: round(cand.rvol, 2), base_vol: Math.round(cand.base_vol),
      n_expiry: cand.n_expiry, oi_change: cand.oi, oi_n: round(cand.oi_n, 3),
      oi_driven: !!cand.oi_driven, contracts: strong, forecast: fc,
      factors: ch.factors || null, live: true
    };
  }

  /* 主入口 ------------------------------------------------------------- */
  function run(opts, step) {
    opts = opts || {};
    step = step || function () {};
    var pub = opts.published || {};
    var uni = pub.uni || [], anom = pub.anom || [];
    var byCode = {}, atsMap = {}, byId = {};
    uni.forEach(function (x) {
      byCode[(x.market === "HK" ? "hk" : "") + x.code] = x;
      byId[x.id] = x;
      if (x.market === "HK" && x.ats) atsMap[x.ats] = x;
    });

    var res = { uni: [], anom: [], chains: {}, meta: {} };
    var t0 = Date.now();
    var hkDate = null, usDate = null, usLive = false, hkLive = false, hkErr = "", usErr = "";

    /* Nasdaq 通道与港股日报并行探测，省掉一段串行等待 */
    var usTargets = uni.filter(function (x) {
      return x.market === "US" && x.kind === "stock" && (x.group === "cn" || x.group === "ndx");
    });
    var probeSym = usTargets.length ? usTargets[0].code : "AAPL";
    var usProbe = raceProxy(NDQ + probeSym + "/option-chain?assetclass=stocks&limit=10", 9000)
      .then(function (r) {
        var res = parseUs(r.val);
        if (!res || !res.rows.length) throw new Error("探测返回空数据");
        ST.usProxy = r.proxy;
        return true;
      })
      .catch(function () { return false; });

    return Promise.all([volhist(), oihist(), calibration(opts.calib)]).then(function (env3) {
      return { vh: env3[0], oih: env3[1], calib: env3[2] };
    }).then(function (env) {
      step("hk-report", "run", "查找最新港交所日报");
      return buildHk(step).then(function (hk) {
        return buildHkIndex(hk.rep.date, hk.q, step).then(function (idx) {
          return { hk: hk, idx: idx };
        });
      }).then(function (r) {
        hkLive = true;
        hkDate = r.hk.rep.date;
        /* --- 港股个股期权链 */
        var chains = {}, uniOut = [];
        r.hk.classes.forEach(function (c) {
          var sm = r.hk.summary[c.ats] || {};
          var sehk = (sm.sehk || "").trim();
          var meta = atsMap[c.ats] || byCode["hk" + sehk] || {};
          var uid = "HK_" + sehk;
          var qq = r.hk.q["hk" + sehk] || {};
          var spot = qq.price || c.close;
          var mult = meta.mult || 1000;
          var name = qq.name || meta.name || (c.name || "").replace(/\b\w/g, function (m) { return m.toUpperCase(); });
          var aiv = sm.iv || atmIV(c.rows, spot);
          chains[uid] = chainPack(uid, "HK", sehk, name, "stock", spot, qq.chg || 0, mult,
            c.rows, hkDate, { group: "cn", ats: c.ats, name_en: (c.name || "").toLowerCase(),
              iv_atm: round(aiv, 4), vol: sm.vol || 0, oi: sm.oi || 0, live: true });
          uniOut.push({ id: uid, market: "HK", code: sehk, ats: c.ats, name: name,
            name_en: meta.name_en || c.name, kind: "stock", group: "cn", radar: true,
            price: round(spot, 3), chg: round(qq.chg || 0, 2), mult: mult,
            iv_atm: round(aiv, 4), vol: sm.vol || 0, oi: sm.oi || 0 });
        });
        /* --- 港股指数期权 */
        r.idx.forEach(function (ix) {
          var uid = "HKX_" + ix.code;
          var aiv = atmIV(ix.rows, ix.spot);
          chains[uid] = chainPack(uid, "HK", ix.code, ix.name, "index", ix.spot, ix.chg,
            ix.mult, ix.rows, hkDate, { group: "idx", name_en: ix.en, iv_atm: round(aiv, 4), live: true });
          uniOut.push({ id: uid, market: "HK", code: ix.code, ats: ix.code, name: ix.name,
            name_en: ix.en, kind: "index", group: "idx", radar: false,
            price: round(ix.spot, 2), chg: round(ix.chg, 2), mult: ix.mult,
            iv_atm: round(aiv, 4),
            vol: ix.rows.reduce(function (s, x) { return s + x.vol; }, 0),
            oi: ix.rows.reduce(function (s, x) { return s + x.oi; }, 0) });
        });
        res.chains = chains;
        res.hkUni = uniOut;
        return null;
      });
    }).catch(function (e) {
      hkLive = false;
      hkErr = e && e.message ? e.message : String(e);
      step("hk-report", "err", hkErr);
      return null;
    }).then(function () {
      /* --- 美股：探路成功才全量抓取 */
      var targets = usTargets;
      step("us-chain", "run", "等待 Nasdaq 通道探测");
      return usProbe.then(function (ok) {
        if (!ok) throw new Error("Nasdaq 通道不可达");
        step("us-chain", "run", "通道可用，开始抓取 " + targets.length + " 个标的");
        return buildUs(targets, step).then(function (list) {
          usLive = true;
          var chains = res.chains;
          var uniOut = res.hkUni || [];
          list.forEach(function (item) {
            var t = item.t, rows = item.res.rows;
            var spot = t.price || 0;
            if (!spot) {
              var best = 0;
              rows.forEach(function (r) { if (r.oi > 0 && r.strike > best) best = r.strike; });
              spot = best;
            }
            if (!spot) return;
            var asof = usDataDate(item.res.lastTrade) || hktNow().toISOString().slice(0, 10);
            var today = parseDay(asof);
            // Derive US ΔOI from the published previous-session OI snapshot.
            var usOih = CACHE.oihist || env.oih || {};
            var prev = (usOih.us || {})[t.code];
            if (prev) applyPrevDoi(rows, prev, asof);
            rows.forEach(function (r) {
              var T = Math.max(daysBetween(r.exp, asof), 0) / 365;
              var mid = r.bid > 0 && r.ask > 0 ? (r.bid + r.ask) / 2 : r.last;
              r.iv = mid > 0 ? (bsIV(mid, spot, r.strike, T, r.cp) || 0) : 0;
            });
            usDate = usDate && usDate > asof ? usDate : asof;
            var uid = "US_" + t.code;
            var aiv = atmIV(rows, spot);
            chains[uid] = chainPack(uid, "US", t.code, t.name, "stock", spot, t.chg || 0, 100,
              rows, asof, { group: t.group, mcap: t.mcap, iv_atm: round(aiv, 4), live: true });
            uniOut.push({ id: uid, market: "US", code: t.code, name: t.name, name_en: t.name,
              kind: "stock", group: t.group, radar: true, price: round(spot, 3),
              chg: round(t.chg || 0, 2), mult: 100, mcap: t.mcap, iv_atm: round(aiv, 4),
              vol: rows.reduce(function (s, r) { return s + r.vol; }, 0),
              oi: rows.reduce(function (s, r) { return s + r.oi; }, 0) });
          });
          res.hkUni = uniOut;
          return null;
        });
      }).catch(function (e) {
        usLive = false;
        usErr = e && e.message ? e.message : String(e);
        step("us-chain", "err", "不可达，美股沿用快照");
        return null;
      });
    }).then(function () {
      /* --- 打分 */
      var vh = CACHE.volhist || { hk: {}, us: {} };
      var calib = CACHE.calib || { buckets: {} };
      var chains = res.chains || {};
      var uniOut = res.hkUni || [];
      var ids = Object.keys(chains);
      step("score", "run", "重新打分 " + ids.length + " 条期权链");

      var cands = [];
      ids.forEach(function (id) {
        var ch = chains[id];
        if (!ch.group || ch.group === "idx") return;       // 指数只做查询，不参与排名
        var c = candidate(ch, unpack(ch), vh);
        if (c) { c.uid = id; cands.push(c); }
      });

      var picked = [];
      ["cn", "ndx"].forEach(function (g) {
        var grp = cands.filter(function (c) { return c.ch.group === g; });
        picked = picked.concat(selectTop(grp));
      });

      var outAnom = [];
      return seq(picked, 5, function (c) {
        return bars(c.ch.market, c.ch.code, 90).then(function (h) {
          if (h.length >= 25) return h;
          return pubChain(c.uid).then(function (old) { return (old && old.hist) || h; });
        }).then(function (hist) {
          hist = hist || [];
          if (hist.length) c.ch.hist = hist.slice(-70).map(function (b) {
            return { d: b.d, c: round(b.c, 3) };
          });
          outAnom.push(anomalyFrom(c, hist, calib));
          return null;
        });
      }).then(function () {
        outAnom.sort(function (a, b) { return b.score - a.score; });
        step("score", "ok", outAnom.length + " 个异动（中国资产 " +
          outAnom.filter(function (a) { return a.group === "cn"; }).length + " · 纳指100 " +
          outAnom.filter(function (a) { return a.group === "ndx"; }).length + "）");
        res.anom = outAnom;
        res.uni = uniOut;
        return null;
      });
    }).then(function () {
      /* --- 合并快照：哪个市场没抓到就补哪个 */
      var chains = res.chains || {};
      var uniOut = res.uni || [];
      var liveIds = {};
      res.anom.forEach(function (a) { liveIds[a.id] = 1; });

      if (!hkLive) {
        uni.filter(function (x) { return x.market === "HK"; }).forEach(function (x) {
          if (!uniOut.some(function (y) { return y.id === x.id; })) uniOut.push(x);
        });
      }
      if (!usLive) {
        uni.filter(function (x) { return x.market === "US"; }).forEach(function (x) {
          if (!uniOut.some(function (y) { return y.id === x.id; })) uniOut.push(x);
        });
        anom.filter(function (a) { return a.market === "US" && !liveIds[a.id]; })
          .forEach(function (a) {
            var copy = {};
            for (var k in a) if (a.hasOwnProperty(k)) copy[k] = a[k];
            copy.live = false;
            res.anom.push(copy);
          });
      }
      /* 每组最多 5 个：实时的优先，快照的按分数补位 */
      var final = [];
      ["cn", "ndx"].forEach(function (g) {
        var grp = res.anom.filter(function (a) { return a.group === g; });
        grp.sort(function (a, b) {
          var la = a.live === false ? 0 : 1, lb = b.live === false ? 0 : 1;
          if (la !== lb) return lb - la;
          return b.score - a.score;
        });
        final = final.concat(grp.slice(0, SEL_TOP_N));
      });
      res.anom = final.sort(function (a, b) { return b.score - a.score; });

      var c = { hk_classes: 0, hk_index: 0, us_adr: 0, us_ndx: 0, us_extra: 0, us_index: 0 };
      uniOut.forEach(function (x) {
        if (x.market === "HK" && x.kind === "stock") c.hk_classes++;
        else if (x.market === "HK" && x.kind === "index") c.hk_index++;
        else if (x.group === "cn" && x.market === "US") c.us_adr++;
        else if (x.group === "ndx") c.us_ndx++;
        else if (x.market === "US" && x.kind === "index") c.us_index++;
        else c.us_extra++;
      });
      c.chains = Object.keys(chains).length + (hkLive ? 0 : 0);
      c.anomalies = res.anom.length;
      c.anomalies_cn = res.anom.filter(function (a) { return a.group === "cn"; }).length;
      c.anomalies_ndx = res.anom.filter(function (a) { return a.group === "ndx"; }).length;

      ST.hkOk = hkLive;
      ST.usOk = usLive;
      res.meta = {
        generated_at: new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 19) + "+08:00",
        live: true,
        live_at: hktStamp(),
        fetch_ms: Date.now() - t0,
        hk_trade_date: hkDate || (pub.meta && pub.meta.hk_trade_date) || null,
        us_trade_date: usDate || (pub.meta && pub.meta.us_trade_date) || null,
        hk_live: hkLive, us_live: usLive,
        hk_err: hkErr, us_err: usErr,
        route: ST.route,
        counts: c,
        sources: {
          hk: "HKEX 每日衍生品报告（浏览器实时抓取）",
          us: usLive ? "Nasdaq 公开期权链（浏览器实时抓取）" : "Nasdaq 期权链快照（上次构建）",
          quotes: "腾讯财经实时行情（浏览器直连）"
        }
      };
      res.uni = uniOut;
      return res;
    });
  }

  /* 单条期权链的实时抓取（期权链查询页用） */
  function chainFor(item) {
    if (!item) return Promise.resolve(null);
    var id = item.id;
    if (/^HK_/.test(id) || /^HKX_/.test(id)) {
      if (ST.hkOk === false) return Promise.resolve(null);
      var ready = CACHE.dqe
        ? Promise.resolve(CACHE.dqe)
        : latestReport("dqe", weekdaysBack(6)).then(function (r) { CACHE.dqe = r; return r; });
      return ready.then(function (rep) {
        if (!rep) return null;
        if (/^HKX_/.test(id)) {
          var ix = null;
          HK_INDEX.forEach(function (x) { if ("HKX_" + x.code === id) ix = x; });
          if (!ix) return null;
          return hkReport(ix.prefix, rep.date.replace(/-/g, "").slice(2)).then(function (lines) {
            if (!lines) return null;
            var rows = parseIdx(lines).map(function (r) {
              r.exp = monthExpiry(r.month); return r;
            }).filter(function (r) { return r.exp; });
            if (!rows.length) return null;
            return quotes([ix.q]).then(function (q) {
              var qq = q[ix.q] || {};
              var spot = qq.price || rows[0].strike;
              return chainPack(id, "HK", ix.code, ix.code === "MHI" ? ix.name : (qq.name || ix.name),
                "index", spot, qq.chg || 0, ix.mult, rows, rep.date,
                { group: "idx", name_en: ix.en, iv_atm: round(atmIV(rows, spot), 4), live: true });
            });
          });
        }
        var parsed = parseDqe(rep.lines);
        var cls = null;
        parsed.classes.forEach(function (c) {
          var s = (parsed.summary[c.ats] || {}).sehk || "";
          if ("HK_" + s === id) cls = c;
        });
        if (!cls || !cls.rows.length) return null;
        var sehk = (parsed.summary[cls.ats] || {}).sehk;
        return quotes(["hk" + sehk]).then(function (q) {
          var qq = q["hk" + sehk] || {};
          var meta = (item.mult && item) || {};
          var spot = qq.price || cls.close;
          return chainPack(id, "HK", sehk, qq.name || item.name, "stock", spot, qq.chg || 0,
            item.mult || 1000, cls.rows, rep.date,
            { group: item.group || "cn", ats: cls.ats, iv_atm: round(atmIV(cls.rows, spot), 4), live: true });
        });
      });
    }
    /* 美股 */
    if (ST.usOk === false) return Promise.resolve(null);
    var sym = item.code;
    var assetclass = item.kind === "index" ? "index" : "stocks";
    return usChain(sym, assetclass, { forced: true, ms: 15000 }).then(function (res) {
      if (!res || !res.rows.length) return null;
      var spot = item.price || 0;
      if (item.kind === "index") spot = usIndexValue(res.lastTrade) || spot;
      if (!spot) {
        res.rows.forEach(function (r) { if (r.oi > 0 && r.strike > spot) spot = r.strike; });
      }
      var asof = usDataDate(res.lastTrade) || hktNow().toISOString().slice(0, 10);
      // US ΔOI: reuse published ΔOI for the same date, else diff vs prior OI.
      return oihist().then(function (oh) {
        var prev = (oh.us || {})[sym];
        if (prev) applyPrevDoi(res.rows, prev, asof);
        res.rows.forEach(function (r) {
          var T = Math.max(daysBetween(r.exp, asof), 0) / 365;
          var mid = r.bid > 0 && r.ask > 0 ? (r.bid + r.ask) / 2 : r.last;
          r.iv = mid > 0 ? (bsIV(mid, spot, r.strike, T, r.cp) || 0) : 0;
        });
        return chainPack(id, "US", sym, item.name, item.kind, spot, item.chg || 0, 100,
          res.rows, asof, { group: item.group, name_en: item.name_en,
            iv_atm: round(atmIV(res.rows, spot), 4), live: true });
      });
    }).catch(function () { return null; });
  }

  function probe() {
    var out = {};
    /* 用上一交易日的日报做探测：当天的报告要等到晚上才发布 */
    var probeDay = weekdaysBack(2)[1] || weekdaysBack(2)[0];
    return viaProxy(HKEX + "dqe" + probeDay.replace(/-/g, "").slice(2) + ".zip",
      { binary: true }, 30000).then(function (b) {
      out.hkex = { ok: true, bytes: b.byteLength, via: ST.route };
      return null;
    }, function (e) { out.hkex = { ok: false, err: e.message }; }).then(function () {
      return viaProxy(NDQ + "AAPL/option-chain?assetclass=stocks&limit=10", {}, 25000).then(function (t) {
        out.nasdaq = { ok: true, bytes: t.length, via: ST.route };
        return null;
      }, function (e) { out.nasdaq = { ok: false, err: e.message }; });
    }).then(function () {
      out.route = ST.route;
      return out;
    });
  }

  function status() {
    return { hkOk: ST.hkOk, usOk: ST.usOk, route: ST.route,
      hasProxy: !!customProxy(), dead: Object.keys(bad) };
  }

  return {
    run: run, chainFor: chainFor, probe: probe, status: status,
    setProxy: setProxy, getProxy: getProxy, state: ST,
    hktStamp: hktStamp
  };
})();
