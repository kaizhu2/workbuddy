/* ivfactors.js — browser-side mirror of scripts/ivfactors.py.
 *
 * Shared by live.js (real-time chains) so the factor cards / IV surface are
 * identical whether the data came from a published snapshot or a live fetch.
 * Exposes window.IVF with pure functions over the dict-row format:
 *   {exp, strike, cp:'C'|'P', last, vol, oi, doi, iv}
 */
window.IVF = (function () {
  "use strict";

  var R = 0.04;
  function npdf(x) { return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI); }
  function cdf(x) { return 0.5 * (1 + erf(x / Math.SQRT2)); }
  // Abramowitz-Stegun approximation, ~1e-7 accuracy
  function erf(x) {
    var s = x < 0 ? -1 : 1; x = Math.abs(x);
    var t = 1 / (1 + 0.3275911 * x);
    var y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
  }
  function dte(exp, asof) {
    var a = typeof asof === "string" ? new Date(asof + "T00:00:00Z") : asof;
    var b = new Date(exp + "T00:00:00Z");
    return Math.round((b - a) / 86400000);
  }
  function greeks(S, K, T, iv, cp) {
    if (!(S > 0 && K > 0 && T > 0 && iv > 0)) return null;
    var v = iv, sT = Math.sqrt(T);
    var d1 = (Math.log(S / K) + (R + 0.5 * v * v) * T) / (v * sT);
    var gamma = npdf(d1) / (S * v * sT);
    var delta = cp === "C" ? cdf(d1) : cdf(d1) - 1;
    return { delta: delta, gamma: gamma };
  }
  function unpack(ch) {
    return (ch.rows || []).map(function (r) {
      return { exp: ch.expiries[r[0]], strike: r[1], cp: r[2] === 0 ? "C" : "P",
        last: r[3], vol: r[4], oi: r[5], doi: r[6], iv: r[7] };
    });
  }
  function rr25(rows, spot, asof, tol) {
    tol = tol || 0.15;
    if (!spot || !rows.length) return null;
    var exps = [];
    rows.forEach(function (r) { if (r.iv > 0 && exps.indexOf(r.exp) < 0) exps.push(r.exp); });
    exps.sort();
    for (var j = 0; j < exps.length; j++) {
      var exp = exps[j], dd = dte(exp, asof);
      if (dd < 3) continue;
      var T = dd / 365, calls = [], puts = [];
      rows.forEach(function (r) {
        if (r.exp !== exp || !(r.iv > 0)) return;
        var g = greeks(spot, r.strike, T, r.iv, r.cp);
        if (!g) return;
        if (r.cp === "C" && g.delta > 0 && g.delta < 0.5) calls.push([Math.abs(g.delta - 0.25), r.iv]);
        else if (r.cp === "P" && g.delta < 0 && g.delta > -0.5) puts.push([Math.abs(g.delta + 0.25), r.iv]);
      });
      if (!calls.length || !puts.length) continue;
      calls.sort(function (a, b) { return a[0] - b[0]; });
      puts.sort(function (a, b) { return a[0] - b[0]; });
      if (calls[0][0] <= tol && puts[0][0] <= tol) return puts[0][1] - calls[0][1];
    }
    return null;
  }
  function skewOtm(rows, spot, asof, band) {
    band = band || 0.10;
    if (!spot || !rows.length) return null;
    var exps = [];
    rows.forEach(function (r) { if (r.iv > 0 && exps.indexOf(r.exp) < 0) exps.push(r.exp); });
    exps.sort();
    for (var j = 0; j < exps.length; j++) {
      var exp = exps[j];
      if (dte(exp, asof) < 3) continue;
      var er = rows.filter(function (r) { return r.exp === exp && r.iv > 0; });
      var c = er.filter(function (r) { return r.cp === "C" && r.strike > spot; });
      var p = er.filter(function (r) { return r.cp === "P" && r.strike < spot; });
      if (!c.length || !p.length) continue;
      c.sort(function (a, b) { return Math.abs(a.strike / spot - (1 + band)) - Math.abs(b.strike / spot - (1 + band)); });
      p.sort(function (a, b) { return Math.abs(a.strike / spot - (1 - band)) - Math.abs(b.strike / spot - (1 - band)); });
      return p[0].iv - c[0].iv;
    }
    return null;
  }
  function term(rows, spot, asof, minDte) {
    minDte = minDte || 5;
    if (!spot || !rows.length) return null;
    var exps = [], pts = [];
    rows.forEach(function (r) { if (r.iv > 0 && exps.indexOf(r.exp) < 0) exps.push(r.exp); });
    exps.sort();
    exps.forEach(function (exp) {
      var dd = dte(exp, asof);
      if (dd < minDte) return;
      var er = rows.filter(function (r) { return r.exp === exp && r.iv > 0; });
      if (!er.length) return;
      er.sort(function (a, b) { return Math.abs(a.strike / spot - 1) - Math.abs(b.strike / spot - 1); });
      pts.push([dd, er[0].iv]);
    });
    if (pts.length < 2) return null;
    var near = pts[0], far = pts[pts.length - 1];
    return { near_dte: near[0], near_iv: near[1], far_dte: far[0], far_iv: far[1],
      slope_30d: (far[1] - near[1]) / Math.max(far[0] - near[0], 1) * 30 };
  }
  function pcr(rows, asof, spot) {
    var cv = 0, pv = 0, co = 0, po = 0, cd = 0, pd = 0;
    rows.forEach(function (r) {
      if (asof && dte(r.exp, asof) < 3) return;
      if (r.cp === "C") { cv += r.vol || 0; co += r.oi || 0; cd += r.doi || 0; }
      else { pv += r.vol || 0; po += r.oi || 0; pd += r.doi || 0; }
    });
    var out = { pcr_vol: cv ? pv / cv : null, pcr_oi: co ? po / co : null,
      pcr_doi: cd ? pd / cd : null };
    if (spot) {
      var wco = 0, wpo = 0;
      rows.forEach(function (r) {
        if (asof && dte(r.exp, asof) < 3) return;
        var dd = dte(r.exp, asof);
        var g = greeks(spot, r.strike, dd / 365, r.iv, r.cp);
        if (!g) return;
        var w = Math.abs(g.delta) * (r.oi || 0);
        if (r.cp === "C") wco += w; else wpo += w;
      });
      out.pcr_oi_delta = wco ? wpo / wco : null;
    }
    return out;
  }
  function gex(rows, spot, asof, mult) {
    mult = mult || 100;
    if (!spot || !rows.length) return null;
    var total = 0, cg = 0, pg = 0, oi = 0, n = 0;
    rows.forEach(function (r) {
      if (!(r.iv > 0 && r.oi > 0)) return;
      var dd = dte(r.exp, asof);
      if (dd < 1) return;
      var g = greeks(spot, r.strike, dd / 365, r.iv, r.cp);
      if (!g) return;
      var c = (r.cp === "C" ? -1 : 1) * g.gamma * r.oi * mult * spot;
      total += c;
      if (r.cp === "C") cg += c; else pg += c;
      oi += r.oi; n++;
    });
    if (!n) return null;
    return { gex: total, call_gex: cg, put_gex: pg,
      gex_per_oi: oi ? total / oi : null, contracts: n };
  }
  function surface(rows, spot, asof, maxExp) {
    maxExp = maxExp || 6;
    var buckets = [], m = 0.70;
    while (m <= 1.30 + 1e-9) { buckets.push(Math.round(m * 100) / 100); m += 0.05; }
    var exps = [];
    rows.forEach(function (r) { if (r.iv > 0 && exps.indexOf(r.exp) < 0) exps.push(r.exp); });
    exps.sort();
    var out = [];
    exps.forEach(function (exp) {
      if (out.length >= maxExp) return;
      var dd = dte(exp, asof);
      if (dd < 3) return;
      var cells = {};
      rows.forEach(function (r) {
        if (r.exp !== exp || !(r.iv > 0)) return;
        var k = r.strike / spot;
        var b = buckets.reduce(function (x, y) { return Math.abs(y - k) < Math.abs(x - k) ? y : x; });
        if (Math.abs(b - k) > 0.03) return;
        if (r.cp === "C" || !(b in cells)) cells[b] = r.iv;
      });
      out.push({ exp: exp, dte: dd,
        ivs: buckets.map(function (b) { return b in cells ? cells[b] : null; }) });
    });
    return { moneyness: buckets, expiries: out };
  }
  function snapshot(rows, spot, asof, mult) {
    var rr = rr25(rows, spot, asof);
    if (rr == null) rr = skewOtm(rows, spot, asof);
    var p = pcr(rows, asof, spot), t = term(rows, spot, asof), g = gex(rows, spot, asof, mult);
    return {
      iv_skew_25d: rr,
      term_slope: t ? t.slope_30d : null,
      term_near_iv: t ? t.near_iv : null,
      term_far_iv: t ? t.far_iv : null,
      pcr_vol: p.pcr_vol, pcr_oi: p.pcr_oi, pcr_doi: p.pcr_doi,
      pcr_oi_delta: p.pcr_oi_delta,
      gex: g ? g.gex : null, gex_per_oi: g ? g.gex_per_oi : null,
      gex_call: g ? g.call_gex : null, gex_put: g ? g.put_gex : null
    };
  }
  return { unpack: unpack, greeks: greeks, rr25: rr25, skewOtm: skewOtm,
    term: term, pcr: pcr, gex: gex, surface: surface, snapshot: snapshot };
})();
