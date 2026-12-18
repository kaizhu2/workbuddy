/* ivfactors.js — browser-side mirror of scripts/ivfactors.py.
 *
 * Shared by live.js (real-time chains) and app.js (chain visual charts) so
 * factor cards, IV surface, GEX profile, walls and implied move match the
 * backend calculations.
 * Exposes window.IVF with pure functions over the dict-row format:
 *   {exp, strike, cp:'C'|'P', last, vol, oi, doi, iv}
 */
window.IVF = (function () {
  "use strict";

  var FX_HKD = 7.8;
  function rf(market) { return market === "HK" ? 0.035 : 0.04; }
  function fx(market) { return market === "HK" ? FX_HKD : 1.0; }
  function npdf(x) { return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI); }
  function cdf(x) { return 0.5 * (1 + erf(x / Math.SQRT2)); }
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
  function impliedForward(er, spot, T, r) {
    if (!(spot > 0 && T > 0 && er && er.length)) return spot * Math.exp(r * T);
    var byK = {};
    er.forEach(function (x) {
      var px = (x.bid > 0 && x.ask > 0) ? 0.5 * (x.bid + x.ask) : (x.last || 0);
      if (px > 0) {
        if (!byK[x.strike]) byK[x.strike] = {};
        byK[x.strike][x.cp] = px;
      }
    });
    var best = null;
    Object.keys(byK).forEach(function (ks) {
      var d = byK[ks], k = +ks;
      if (d.C && d.P && Math.abs(k / spot - 1) <= 0.08) {
        var dist = Math.abs(k / spot - 1);
        if (!best || dist < best.dist) best = { dist: dist, k: k, c: d.C, p: d.P };
      }
    });
    if (!best) return spot * Math.exp(r * T);
    var F = best.k + Math.exp(r * T) * (best.c - best.p);
    return (F >= 0.88 * spot && F <= 1.12 * spot) ? F : spot * Math.exp(r * T);
  }
  function greeks(S, K, T, iv, cp, r, F) {
    if (!(S > 0 && K > 0 && T > 0 && iv > 0)) return null;
    r = r == null ? 0.04 : r;
    var v = iv, sT = Math.sqrt(T);
    if (F != null && F > 0) {
      var q = r - Math.log(F / S) / T;
      var dq = Math.exp(-q * T);
      var d1f = (Math.log(F / K) + 0.5 * v * v * T) / (v * sT);
      return {
        delta: cp === "C" ? dq * cdf(d1f) : dq * (cdf(d1f) - 1),
        gamma: dq * npdf(d1f) / (S * v * sT)
      };
    }
    var d1 = (Math.log(S / K) + (r + 0.5 * v * v) * T) / (v * sT);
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
  function atmIvForExp(er, spot) {
    if (!er.length || !spot) return null;
    var bestK = er[0].strike, bestD = Math.abs(bestK / spot - 1);
    er.forEach(function (x) {
      var d = Math.abs(x.strike / spot - 1);
      if (d < bestD) { bestD = d; bestK = x.strike; }
    });
    var sum = 0, cnt = 0;
    er.forEach(function (x) { if (x.strike === bestK && x.iv > 0) { sum += x.iv; cnt++; } });
    return cnt ? sum / cnt : null;
  }
  function rrBf25(rows, spot, asof, r, tol) {
    tol = tol || 0.15;
    if (!spot || !rows.length) return { rr: null, bf: null };
    var exps = [];
    rows.forEach(function (x) { if (x.iv > 0 && exps.indexOf(x.exp) < 0) exps.push(x.exp); });
    exps.sort();
    for (var j = 0; j < exps.length; j++) {
      var exp = exps[j], dd = dte(exp, asof);
      if (dd < 3) continue;
      var T = dd / 365;
      var er = rows.filter(function (x) { return x.exp === exp && x.iv > 0; });
      var F = impliedForward(er, spot, T, r);
      var calls = [], puts = [];
      er.forEach(function (x) {
        var g = greeks(spot, x.strike, T, x.iv, x.cp, r, F);
        if (!g) return;
        if (x.cp === "C" && g.delta > 0 && g.delta < 0.5) calls.push([Math.abs(g.delta - 0.25), x.iv]);
        else if (x.cp === "P" && g.delta < 0 && g.delta > -0.5) puts.push([Math.abs(g.delta + 0.25), x.iv]);
      });
      if (!calls.length || !puts.length) continue;
      calls.sort(function (a, b) { return a[0] - b[0]; });
      puts.sort(function (a, b) { return a[0] - b[0]; });
      if (calls[0][0] <= tol && puts[0][0] <= tol) {
        var rr = puts[0][1] - calls[0][1];
        var atm = atmIvForExp(er, spot);
        var bf = atm ? 0.5 * (puts[0][1] + calls[0][1]) - atm : null;
        return { rr: rr, bf: bf };
      }
    }
    return { rr: null, bf: null };
  }
  function rr25(rows, spot, asof, tol) { return rrBf25(rows, spot, asof, 0.04, tol).rr; }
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
      var iv = atmIvForExp(er, spot);
      if (iv != null) pts.push([dd, iv, exp]);
    });
    if (pts.length < 2) return null;
    var near = pts[0], far = pts[pts.length - 1];
    return { near_dte: near[0], near_iv: near[1], far_dte: far[0], far_iv: far[1],
      slope_30d: (far[1] - near[1]) / Math.max(far[0] - near[0], 1) * 30,
      curve: pts };
  }
  function impliedMove(rows, spot, asof, minDte) {
    minDte = minDte || 3;
    if (!spot || !rows.length) return null;
    var exps = [];
    rows.forEach(function (r) { if (exps.indexOf(r.exp) < 0) exps.push(r.exp); });
    exps.sort();
    for (var j = 0; j < exps.length; j++) {
      var exp = exps[j], dd = dte(exp, asof);
      if (dd < minDte) continue;
      var byK = {};
      rows.forEach(function (r) {
        if (r.exp !== exp) return;
        var px = (r.bid > 0 && r.ask > 0) ? 0.5 * (r.bid + r.ask) : (r.last || 0);
        if (px > 0) { if (!byK[r.strike]) byK[r.strike] = {}; byK[r.strike][r.cp] = px; }
      });
      var best = null;
      Object.keys(byK).forEach(function (ks) {
        var d = byK[ks], k = +ks;
        if (d.C && d.P) {
          var dist = Math.abs(k / spot - 1);
          if (!best || dist < best.dist) best = { dist: dist, c: d.C, p: d.P };
        }
      });
      if (best && best.dist <= 0.10) {
        var mv = 0.85 * (best.c + best.p);
        return { pct: +(mv / spot * 100).toFixed(2), abs: +mv.toFixed(3), exp: exp, dte: dd };
      }
    }
    return null;
  }
  function walls(rows, spot, asof, minDte) {
    minDte = minDte || 5;
    if (!rows.length) return null;
    var exps = [];
    rows.forEach(function (r) { if (r.oi > 0 && exps.indexOf(r.exp) < 0) exps.push(r.exp); });
    exps.sort();
    var target = exps.filter(function (e) { return dte(e, asof) >= minDte; });
    if (!target.length) target = exps.filter(function (e) { return dte(e, asof) > 0; });
    if (!target.length) return null;
    var exp = target[0], cw = null, pw = null;
    rows.forEach(function (r) {
      if (r.exp !== exp || !(r.oi > 0)) return;
      if (r.cp === "C" && (!cw || r.oi > cw.oi)) cw = r;
      if (r.cp === "P" && (!pw || r.oi > pw.oi)) pw = r;
    });
    if (!cw && !pw) return null;
    return { exp: exp, dte: dte(exp, asof),
      call_wall: cw ? cw.strike : null, call_wall_oi: cw ? cw.oi : 0,
      put_wall: pw ? pw.strike : null, put_wall_oi: pw ? pw.oi : 0 };
  }
  function pcr(rows, asof, spot, r) {
    var cv = 0, pv = 0, co = 0, po = 0, cd = 0, pd = 0;
    rows.forEach(function (x) {
      if (asof && dte(x.exp, asof) < 3) return;
      if (x.cp === "C") { cv += x.vol || 0; co += x.oi || 0; cd += x.doi || 0; }
      else { pv += x.vol || 0; po += x.oi || 0; pd += x.doi || 0; }
    });
    var out = { pcr_vol: cv ? pv / cv : null, pcr_oi: co ? po / co : null,
      pcr_doi: cd ? pd / cd : null };
    if (spot) {
      var wco = 0, wpo = 0;
      rows.forEach(function (x) {
        if (asof && dte(x.exp, asof) < 3) return;
        var dd = dte(x.exp, asof);
        var g = greeks(spot, x.strike, dd / 365, x.iv, x.cp, r);
        if (!g) return;
        var w = Math.abs(g.delta) * (x.oi || 0);
        if (x.cp === "C") wco += w; else wpo += w;
      });
      out.pcr_oi_delta = wco ? wpo / wco : null;
    }
    return out;
  }
  function gex(rows, spot, asof, mult, market) {
    mult = mult || 100;
    var r = rf(market), f = fx(market);
    if (!spot || !rows.length) return null;
    var total = 0, cg = 0, pg = 0, oi = 0, n = 0, byK = {}, active = [];
    rows.forEach(function (x) {
      if (!(x.iv > 0 && x.oi > 0)) return;
      var dd = dte(x.exp, asof);
      if (dd < 1) return;
      var g = greeks(spot, x.strike, dd / 365, x.iv, x.cp, r);
      if (!g) return;
      var c = (x.cp === "C" ? 1 : -1) * g.gamma * x.oi * mult * spot * spot * 0.01 / f;
      total += c;
      if (x.cp === "C") cg += c; else pg += c;
      byK[x.strike] = (byK[x.strike] || 0) + c;
      active.push(x);
      oi += x.oi; n++;
    });
    if (!n) return null;
    var byStrike = Object.keys(byK).map(function (k) { return [+k, +byK[k].toFixed(2)]; })
      .sort(function (a, b) { return a[0] - b[0]; });
    var flip = null;
    if (active.length >= 4) {
      var grid = [], vals = [];
      for (var i = 0; i < 17; i++) {
        var se = spot * (0.80 + 0.025 * i), tot = 0;
        active.forEach(function (x) {
          var dd = dte(x.exp, asof);
          var g = greeks(se, x.strike, dd / 365, x.iv, x.cp, r);
          if (g) tot += (x.cp === "C" ? 1 : -1) * g.gamma * x.oi * mult * se * se * 0.01 / f;
        });
        grid.push(se); vals.push(tot);
      }
      var bestC = null;
      for (var j = 0; j < grid.length - 1; j++) {
        var v0 = vals[j], v1 = vals[j + 1], cand = null;
        if (v0 === 0) cand = grid[j];
        else if ((v0 < 0 && v1 > 0) || (v0 > 0 && v1 < 0)) {
          cand = grid[j] + (grid[j + 1] - grid[j]) * Math.abs(v0) / (Math.abs(v0) + Math.abs(v1));
        }
        if (cand != null && (bestC == null || Math.abs(cand - spot) < Math.abs(bestC - spot))) bestC = cand;
      }
      if (bestC != null) flip = +bestC.toFixed(2);
    }
    return { gex: total, call_gex: cg, put_gex: pg,
      gex_per_oi: oi ? total / oi : null, gamma_flip: flip,
      by_strike: byStrike, contracts: n };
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
      var cc = {}, pc = {};
      rows.forEach(function (r) {
        if (r.exp !== exp || !(r.iv > 0)) return;
        var k = r.strike / spot;
        var b = buckets.reduce(function (x, y) { return Math.abs(y - k) < Math.abs(x - k) ? y : x; });
        if (Math.abs(b - k) > 0.03) return;
        if (r.cp === "C") cc[b] = r.iv; else pc[b] = r.iv;
      });
      out.push({ exp: exp, dte: dd,
        ivs: buckets.map(function (b) {
          var cv = cc[b], pv = pc[b];
          if (Math.abs(b - 1.0) <= 0.015 && cv != null && pv != null) return 0.5 * (cv + pv);
          if (b < 1.0) return pv != null ? pv : (cv != null ? cv : null);
          return cv != null ? cv : (pv != null ? pv : null);
        }) });
    });
    return { moneyness: buckets, expiries: out };
  }
  function snapshot(rows, spot, asof, mult, market) {
    var r = rf(market);
    var rb = rrBf25(rows, spot, asof, r);
    var rr = rb.rr != null ? rb.rr : skewOtm(rows, spot, asof);
    var p = pcr(rows, asof, spot, r), t = term(rows, spot, asof), g = gex(rows, spot, asof, mult, market);
    var im = impliedMove(rows, spot, asof), wl = walls(rows, spot, asof);
    return {
      iv_skew_25d: rr, bf_25d: rb.bf,
      term_slope: t ? t.slope_30d : null,
      term_near_iv: t ? t.near_iv : null,
      term_far_iv: t ? t.far_iv : null,
      term_curve: t ? t.curve : null,
      pcr_vol: p.pcr_vol, pcr_oi: p.pcr_oi, pcr_doi: p.pcr_doi,
      pcr_oi_delta: p.pcr_oi_delta,
      gex: g ? g.gex : null, gex_per_oi: g ? g.gex_per_oi : null,
      gex_call: g ? g.call_gex : null, gex_put: g ? g.put_gex : null,
      gamma_flip: g ? g.gamma_flip : null,
      implied_move_pct: im ? im.pct : null,
      implied_move_exp: im ? im.exp : null,
      implied_move_dte: im ? im.dte : null,
      call_wall: wl ? wl.call_wall : null, call_wall_oi: wl ? wl.call_wall_oi : null,
      put_wall: wl ? wl.put_wall : null, put_wall_oi: wl ? wl.put_wall_oi : null,
      wall_exp: wl ? wl.exp : null
    };
  }
  return { unpack: unpack, greeks: greeks, rr25: rr25, rrBf25: rrBf25, skewOtm: skewOtm,
    term: term, impliedMove: impliedMove, walls: walls, pcr: pcr, gex: gex,
    surface: surface, snapshot: snapshot };
})();
