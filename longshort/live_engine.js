/* ============================================================================
 * live_engine.js — 全部信号在浏览器里从网页抓取的行情现算，零快照依赖
 *
 * 输入：LiveData.fetchAll() 的结果 + STOCK_CFG（策略配置）+ 实盘台账
 * 输出：与旧版 data.js 完全同构的 window.MN_DATA 对象
 *       （回测 bt / lsfac·lofac 研究面板按配置冻结，其余全部现算）
 *
 * 口径（与旧版一致）：
 *   - 配对：价格水平 β、形成期 z（次新股自适应窗口）、ADF、半衰期、
 *     历史触发统计（样本<3 时向 0.55 贝叶斯收缩）、开仓 |z|≥1.5（次新 1.6）、
 *     平仓 z≤0.5 / 止损 -6% / 最长 15 日
 *   - 配对 alpha：lsfac 训练段 IC_IR 权重（配置冻结）
 *   - Long-only：lofac.deploy 13 因子 IC 加权（配置冻结），score = 20·z_factor，
 *     跌破 60 日线扣 6 分；每板块前 3、共 33 只、两层权重、单只 1.52%~6.06%
 * ==========================================================================*/
(function (root) {
  "use strict";

  /* ------------------------------------------------------------ 基础统计 */
  function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s / (a.length || 1); }
  function std(a) {
    var m = mean(a), s = 0;
    for (var i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m);
    return Math.sqrt(s / (a.length - 1 || 1));
  }
  function corr(a, b) {
    var n = Math.min(a.length, b.length); if (n < 3) return 0;
    var ma = 0, mb = 0, i;
    for (i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
    ma /= n; mb /= n;
    var sab = 0, sa = 0, sb = 0;
    for (i = 0; i < n; i++) { var x = a[i] - ma, y = b[i] - mb; sab += x * y; sa += x * x; sb += y * y; }
    return (sa > 0 && sb > 0) ? sab / Math.sqrt(sa * sb) : 0;
  }
  function olsBeta(x, y) {
    var n = Math.min(x.length, y.length); if (n < 10) return 1;
    var mx = 0, my = 0, i;
    for (i = 0; i < n; i++) { mx += x[i]; my += y[i]; }
    mx /= n; my /= n;
    var sxy = 0, sxx = 0;
    for (i = 0; i < n; i++) { var dx = x[i] - mx, dy = y[i] - my; sxy += dx * dy; sxx += dx * dx; }
    return sxx > 0 ? sxy / sxx : 1;
  }
  function pctRank(v, arr) {
    if (!arr.length) return 0.5;
    var c = 0;
    for (var i = 0; i < arr.length; i++) if (arr[i] <= v) c++;
    return c / arr.length;
  }
  function zscore(v, arr) {
    var s = std(arr); if (!(s > 1e-12)) return 0;
    return (v - mean(arr)) / s;
  }
  /** 稳健 z：(v-med)/(0.7413·IQR)，截断 ±3 */
  function rZ(v, sample) {
    var a = sample.filter(function (x) { return isFinite(x); }).slice().sort(function (p, q) { return p - q; });
    var n = a.length; if (n < 5) return 0;
    var med = a[Math.floor(n / 2)];
    var q1 = a[Math.floor(n * 0.25)], q3 = a[Math.floor(n * 0.75)];
    var iqr = (q3 - q1) * 0.7413;
    if (!(iqr > 1e-9)) return 0;
    return Math.max(-3, Math.min(3, (v - med) / iqr));
  }
  function median(a) {
    var b = a.filter(isFinite).slice().sort(function (p, q) { return p - q; });
    return b.length ? b[Math.floor(b.length / 2)] : 0;
  }
  function quartile(arr, q) {
    var a = arr.filter(function (x) { return isFinite(x); }).slice().sort(function (p, r) { return p - r; });
    return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * q))] : 0;
  }
  function nowStr() {
    /* 统一按北京时间输出：CI 跑在 UTC runner 上，若用本地时间，
       页面会显示成「UTC 时间但标注为最近更新」，看起来像少更新了 8 小时 */
    var d = new Date();
    var b = new Date(d.getTime() + (d.getTimezoneOffset() + 480) * 60000);
    var p = function (x) { return (x < 10 ? "0" : "") + x; };
    return b.getFullYear() + "-" + p(b.getMonth() + 1) + "-" + p(b.getDate()) + " " + p(b.getHours()) + ":" + p(b.getMinutes());
  }
  function r1(x) { return x == null || !isFinite(x) ? null : Math.round(x * 10) / 10; }
  function r2(x) { return x == null || !isFinite(x) ? null : Math.round(x * 100) / 100; }
  function r3(x) { return x == null || !isFinite(x) ? null : Math.round(x * 1000) / 1000; }
  /** 价差对冲组合按总名义 (|P_L| + β·|P_S|) 归一的真实收益率 */
  function pairRet(pxl, epl, pxs, eps, beta) {
    var nom = Math.abs(epl) + beta * Math.abs(eps);
    if (!(nom > 0)) return 0;
    return ((pxl - epl) - beta * (pxs - eps)) / nom;
  }
  /** 缺失项按剩余权重重归一的线性合成（至少覆盖 minCov 权重，防止单因子放大至 ±3σ） */
  function weightedSum(items, minCov) {
    var num = 0, den = 0;
    for (var i = 0; i < items.length; i++) {
      var w = items[i][0], v = items[i][1];
      if (v != null && isFinite(v)) { num += w * v; den += Math.abs(w); }
    }
    if (!(den > 0)) return 0;
    return den >= (minCov || 0.5) ? num / den : num;
  }

  /* ------------------------------------------------------- 技术指标（个股） */
  function rets(c) { var r = []; for (var i = 1; i < c.length; i++) r.push(c[i] / c[i - 1] - 1); return r; }
  function maVal(c, n) { if (c.length < n) return null; var s = 0; for (var i = c.length - n; i < c.length; i++) s += c[i]; return s / n; }

  function adx14(df) {
    var n = df.c.length;
    if (n < 30) return null;
    var trS = 0, pS = 0, mS = 0, dxs = [];
    for (var i = 1; i < n; i++) {
      var up = df.h[i] - df.h[i - 1], dn = df.l[i - 1] - df.l[i];
      var tr = Math.max(df.h[i] - df.l[i], Math.abs(up), Math.abs(dn));
      if (i <= 14) { trS += tr; pS += (up > dn && up > 0) ? up : 0; mS += (dn > up && dn > 0) ? dn : 0; continue; }
      trS = trS - trS / 14 + tr;
      pS = pS - pS / 14 + ((up > dn && up > 0) ? up : 0);
      mS = mS - mS / 14 + ((dn > up && dn > 0) ? dn : 0);
      var pdi = trS > 0 ? 100 * pS / trS : 0, mdi = trS > 0 ? 100 * mS / trS : 0;
      var dx = (pdi + mdi) > 0 ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0;
      if (i > 27) dxs.push(dx);
    }
    return dxs.length ? mean(dxs) : null;
  }

  function stockFactors(df) {
    var c = df.c, n = c.length, last = c[n - 1];
    var r = rets(c);
    function mom(k) { return n > k ? (last / c[n - 1 - k] - 1) * 100 : null; }
    function rv(k) { var t = r.slice(-k); return std(t) * Math.sqrt(252) * 100; }
    var adv = 0, advN = Math.min(20, n);
    for (var i = n - advN; i < n; i++) adv += c[i] * df.v[i];
    adv = adv / advN;
    var atr = 0, an = Math.min(14, n - 1);
    for (var j = n - an; j < n; j++) {
      atr += Math.max(df.h[j] - df.l[j], Math.abs(df.h[j] - c[j - 1]), Math.abs(df.l[j] - c[j - 1]));
    }
    atr = atr / an;
    var up = 0, dn = 0, rn = Math.min(14, n - 1);
    for (var k2 = n - rn; k2 < n; k2++) { var d0 = c[k2] - c[k2 - 1]; if (d0 > 0) up += d0; else dn -= d0; }
    var rsi = dn === 0 ? 100 : 100 - 100 / (1 + (up / rn) / (dn / rn));
    var mPos = 0, mNeg = 0;
    for (var m2 = n - rn; m2 < n; m2++) {
      var tp1 = (df.h[m2] + df.l[m2] + c[m2]) / 3;
      var tp0 = (df.h[m2 - 1] + df.l[m2 - 1] + c[m2 - 1]) / 3;
      var mf = tp1 * (df.v[m2] || 0);
      if (tp1 > tp0) mPos += mf; else if (tp1 < tp0) mNeg += mf;
    }
    var mfi14 = (mPos + mNeg) > 0 ? (mNeg === 0 ? 100 : 100 - 100 / (1 + mPos / mNeg)) : 50;
    var adx = adx14(df);
    var amArr = [];
    for (var i3 = Math.max(1, n - 120); i3 < n; i3++) {
      var amt = c[i3] * df.v[i3];
      if (amt > 0) amArr.push(Math.abs(r[i3 - 1]) / amt * 1e8);
    }
    var am20 = median(amArr.slice(-20)), am120 = median(amArr);
    var m60 = mean(r.slice(-60)), r60 = r.slice(-60), s60 = std(r60);
    var sk = 0;
    if (r60.length > 5 && s60 > 0) {
      var s3 = 0;
      for (var i4 = 0; i4 < r60.length; i4++) s3 += Math.pow((r60[i4] - m60) / s60, 3);
      sk = s3 / r60.length;
    }
    var dnvArr = r60.filter(function (x) { return x < 0; });
    var dnvol60 = dnvArr.length ? Math.sqrt(mean(dnvArr.map(function (x) { return x * x; }))) * Math.sqrt(252) * 100 : 0;
    var ma60 = maVal(c, 60), ma120 = maVal(c, 120);
    var c250 = c.slice(-Math.min(250, n));
    var hi52 = Math.max.apply(null, c250), lo52 = Math.min.apply(null, c250);
    return {
      last: last, prev: n > 1 ? c[n - 2] : last,
      ret20: mom(20), ret60: mom(60), ret250: mom(250), ret5: mom(5),
      mom12_1: (n > 252) ? (c[n - 1 - 21] / c[n - 1 - 252] - 1) * 100 : null,
      rv20: rv(20), rv60: rv(60),
      atr_pct: last > 0 ? atr / last * 100 : null,
      rsi: rsi, mfi14: mfi14, adx: adx,
      pos52: hi52 > lo52 ? (last - lo52) / (hi52 - lo52) : 0.5,
      above60: ma60 != null && last >= ma60, above120: ma120 != null && last >= ma120,
      ma60: ma60, ma120: ma120,
      distma: ma60 ? (last / ma60 - 1) * 100 : 0,
      adv: adv,
      amihud: am20, illiq_shock: am120 > 0 ? am20 / am120 - 1 : 0,
      maxret20: r20max(r), skew60: sk, dnvol60: dnvol60
    };
    function r20max(rr) { var t = rr.slice(-20); return t.length ? Math.max.apply(null, t) * 100 : 0; }
  }

  /* ----------------------------------------------------------- 配对统计 */
  function pairStats(pa, pb, level, cfgP) {
    var mapB = {}, i;
    for (i = 0; i < pb.d.length; i++) mapB[pb.d[i]] = pb.c[i];
    var d = [], ca = [], cb = [];
    for (i = 0; i < pa.d.length; i++) {
      var dt = pa.d[i];
      if (mapB[dt] !== undefined) { d.push(dt); ca.push(pa.c[i]); cb.push(mapB[dt]); }
    }
    var N = d.length;
    if (N < 60) return null;
    var W = Math.min(N, level === "L1S" ? 120 : 250);
    if (W < 60) return null;
    var fi = N - W;
    var beta = olsBeta(cb.slice(fi), ca.slice(fi));
    if (!(beta > 0.05)) beta = 0.05;
    var spread = [];
    for (i = fi; i < N; i++) spread.push(ca[i] - beta * cb[i]);
    var mu = mean(spread), sd = std(spread);
    if (!(sd > 1e-6)) return null;
    var zAll = [];
    for (i = fi; i < N; i++) zAll.push((ca[i] - beta * cb[i] - mu) / sd);
    var z = zAll[zAll.length - 1];
    var ra = [], rb = [];
    for (i = fi + 1; i < N; i++) { ra.push(ca[i] / ca[i - 1] - 1); rb.push(cb[i] / cb[i - 1] - 1); }
    var rho = corr(ra, rb);
    var adf = adfStat(spread);
    // 半衰期：AR(1)，Δs 对 s 回归斜率 = φ-1
    var s0 = [], ds = [];
    for (i = 1; i < spread.length; i++) { s0.push(spread[i - 1]); ds.push(spread[i] - spread[i - 1]); }
    var sl_ = olsBeta(s0, ds);
    var phi = sl_ + 1;
    var hl = (phi > 0 && phi < 1) ? -Math.log(2) / Math.log(phi) : 999;
    if (!isFinite(hl)) hl = 999;
    var azs = zAll.map(function (x) { return Math.abs(x); });
    var zPct = pctRank(Math.abs(z), azs);
    var trig = histTriggers(zAll, beta, ca, cb, fi, cfgP);
    function zAt(k) { var idx = zAll.length - 1 - k; return idx >= 0 ? zAll[idx] : zAll[0]; }
    var zChg5 = z - zAt(5), zChg10 = z - zAt(10);
    var cl = ca[N - 1], cs = cb[N - 1];
    var dS = mu - spread[spread.length - 1];
    var nom = Math.abs(cl) + beta * Math.abs(cs);
    var moveL = nom > 0 ? dS / nom * 100 : 0;
    var moveS = nom > 0 ? -dS / nom * 100 : 0;
    var expPct = nom > 0 ? Math.abs(dS) / nom * 100 : 0;
    return {
      d: d, beta: beta, rho: rho, adf: adf, hl: Math.min(hl, 999),
      z: z, zAll: zAll, z_pct: zPct, mu: mu, sd: sd,
      hn: trig.n, hw: trig.win, ha: trig.avg,
      zChg5: zChg5, zChg10: zChg10,
      moveL: moveL, moveS: moveS, expPct: expPct,
      cl: cl, cs: cs, N: N, W: W
    };
  }

  function adfStat(s) {
    var n = s.length; if (n < 30) return 0;
    var x = [], y = [];
    for (var i = 1; i < n; i++) { x.push(s[i - 1]); y.push(s[i] - s[i - 1]); }
    var mx = mean(x), my = mean(y);
    var sxy = 0, sxx = 0, sse = 0;
    for (var i2 = 0; i2 < x.length; i2++) { sxy += (x[i2] - mx) * (y[i2] - my); sxx += (x[i2] - mx) * (x[i2] - mx); }
    var b = sxx > 0 ? sxy / sxx : 0;
    var a = my - b * mx;
    for (var i3 = 0; i3 < x.length; i3++) { var e = y[i3] - a - b * x[i3]; sse += e * e; }
    var se = sxx > 0 && x.length > 2 ? Math.sqrt(sse / (x.length - 2) / sxx) : 0;
    return se > 0 ? b / se : 0;
  }

  /** z 全序列上回放触发 → {n, win, avg}；样本<3 时胜率向 0.55 收缩 */
  function histTriggers(zAll, beta, ca, cb, fi, cfgP) {
    var entry = cfgP.entry_z, exit = cfgP.exit_z, sl = cfgP.ls_sl, mh = cfgP.ls_maxhold;
    var n = 0, wins = 0, retsSum = 0, holdSum = 0, inPos = 0, dirn = 0, hold = 0, hold0 = 0;
    for (var i = 1; i < zAll.length; i++) {
      var z = zAll[i];
      if (inPos) {
        hold++;
        var il = fi + i, i0 = fi + hold0;
        var ret = dirn * pairRet(ca[il], ca[i0], cb[il], cb[i0], beta);
        var exitNow = false;
        /* dirn > 0 为 z <= -entry 建多价差，需等待 z 向上回归至 >= -exit；
           dirn < 0 为 z >= +entry 建空价差，需等待 z 向下回归至 <= +exit */
        if (dirn > 0 && z >= -exit) exitNow = true;
        if (dirn < 0 && z <= exit) exitNow = true;
        if (ret <= -sl) exitNow = true;
        if (hold >= mh) exitNow = true;
        if (exitNow) {
          n++; retsSum += ret; holdSum += hold; if (ret > 0) wins++;
          inPos = 0;
        }
      } else if (Math.abs(z) >= entry) {
        inPos = 1; dirn = z < 0 ? 1 : -1; hold = 0; hold0 = i;
      }
    }
    var avg = n ? retsSum / n * 100 : 0;
    var hwRaw = n ? wins / n : 0.55;
    var hw = n >= 3 ? hwRaw : (hwRaw * n + 0.55 * 5) / (n + 5);
    return { n: n, win: hw, avg: avg };
  }

  /* ======================================================================
   * computeAll — 主入口
   * ====================================================================*/
  function computeAll(env) {
    var cfg = env.cfg, bars = env.bars, quotes = env.quotes || {};
    var P = cfg.params;
    var ldate = env.ldate, axis = env.axis;
    var uni = cfg.uni, pool = cfg.pool;

    /* ---------- 1. 个股因子 ---------- */
    var F = {};
    for (var c in bars) {
      var df = bars[c];
      if (!df || df.n < 30) continue;
      F[c] = stockFactors(df);
      F[c].d = df.d; F[c].c = df.c;
    }
    // 全池等权基准
    var retMap = {};
    for (c in F) {
      var cc = F[c].c;
      for (var i = 1; i < cc.length; i++) {
        var dt = F[c].d[i];
        (retMap[dt] = retMap[dt] || []).push(cc[i] / cc[i - 1] - 1);
      }
    }
    var bDates = Object.keys(retMap).sort();
    var bench = { d: [], v: [] }, bv = 1, base = null;
    var benchRet = {};
    bDates.forEach(function (dt) {
      var mr = mean(retMap[dt]);
      benchRet[dt] = mr;
      bv *= (1 + mr);
      if (base === null) base = bv;
      bench.d.push(dt); bench.v.push(bv / base);
    });
    // 60 日特质波动率 idiovol60：个股日收益对全池等权基准 OLS 残差的年化标准差
    for (c in F) {
      var cc2 = F[c].c, dd2 = F[c].d, xs = [], ys = [];
      for (var i5 = Math.max(1, cc2.length - 60); i5 < cc2.length; i5++) {
        var mr2 = benchRet[dd2[i5]];
        if (mr2 != null && isFinite(mr2)) { xs.push(mr2); ys.push(cc2[i5] / cc2[i5 - 1] - 1); }
      }
      if (xs.length >= 20) {
        var bM = olsBeta(xs, ys), aM = mean(ys) - bM * mean(xs), res = [];
        for (var i6 = 0; i6 < xs.length; i6++) res.push(ys[i6] - aM - bM * xs[i6]);
        F[c].idiovol60 = std(res) * Math.sqrt(252) * 100;
      } else {
        F[c].idiovol60 = F[c].rv60;
      }
    }

    /* ---------- 2. Long-only 模型打分 ---------- */
    var loPool = [];
    for (c in uni) if (F[c]) loPool.push(c);

    function fval(code, f) {
      var x = F[code], cr = cfg.crowd[code] || [];
      switch (f) {
        case "rv60": return x.rv60;
        case "rv20": return x.rv20;
        case "idiovol60": return x.idiovol60 != null ? x.idiovol60 : x.rv60;
        case "si_pct": return cr[0];
        case "maxret20": return x.maxret20;
        case "atr_pct": return x.atr_pct;
        case "skew60": return x.skew60;
        case "dnvol60": return x.dnvol60;
        case "si_chg4w": return cr[3];
        case "mom12_1": return x.mom12_1;
        case "amihud": return x.amihud;
        case "illiq_shock": return x.illiq_shock;
        case "nsf4w": return cr[2];
        case "adx14": return x.adx;
        case "pos52": return x.pos52;
        case "distma": return x.distma;
        default: return null;
      }
    }
    var zmap = {};
    cfg.loFactors.forEach(function (fo) {
      var vals = loPool.map(function (k) { return fval(k, fo.f); });
      var fin = vals.filter(function (x) { return x != null && isFinite(x); });
      for (var i = 0; i < loPool.length; i++) {
        var z = (vals[i] != null && isFinite(vals[i])) ? fo.sign * zscore(vals[i], fin) : 0;
        (zmap[loPool[i]] = zmap[loPool[i]] || {})[fo.f] = z;
      }
    });
    var wSum = 0;
    cfg.loFactors.forEach(function (fo) { wSum += fo.w; });
    var grpT = ["adx14", "pos52", "distma"], grpV = ["amihud", "illiq_shock", "mom12_1"],
        grpR = ["rv60", "rv20", "maxret20", "atr_pct", "skew60", "dnvol60"],
        grpI = ["si_pct", "si_chg4w", "nsf4w"];
    function grpZ(code, list) {
      var s = 0, k = 0;
      list.forEach(function (f) {
        var val = zmap[code] ? zmap[code][f] : null;
        if (val == null) return;
        s += val; k++;
      });
      return k ? s / k : 0;
    }
    function fundZ(code, idx, invert) {
      var fd = cfg.fund[code] || [];
      var vals = [], valsAll = [];
      loPool.forEach(function (k) { var x = (cfg.fund[k] || [])[idx]; if (x != null && isFinite(x)) valsAll.push(invert ? -x : x); });
      var x0 = fd[idx];
      if (x0 == null || !isFinite(x0) || valsAll.length < 10) return 0;
      return zscore(invert ? -x0 : x0, valsAll);
    }
    var LO = {};
    loPool.forEach(function (code) {
      var x = F[code];
      var zf = 0;
      cfg.loFactors.forEach(function (fo) { zf += fo.w * zmap[code][fo.f]; });
      zf /= wSum;
      var scT = grpZ(code, grpT), scV = grpZ(code, grpV), scR = grpZ(code, grpR), scI = grpZ(code, grpI);
      var scF = (fundZ(code, 2, false) + fundZ(code, 3, false) + fundZ(code, 4, false)
        + fundZ(code, 5, true) + fundZ(code, 1, true)) / 5;
      var sc = 0.25 * scT + 0.2 * scV + 0.25 * scR + 0.2 * scF + 0.1 * scI;
      var score = 20 * zf - (!x.above60 ? 6 : 0);
      var cr = cfg.crowd[code] || [], fd = cfg.fund[code] || [];
      LO[code] = {
        code: code, name: uni[code][0], industry: uni[code][1], sector: uni[code][2],
        score: r1(score), sc: r3(sc), scT: r2(scT), scV: r2(scV), scR: r2(scR), scF: r2(scF), scI: r2(scI),
        z_factor: r2(zf), rsi: r1(x.rsi), adx: x.adx != null ? r1(x.adx) : null,
        pos52: r2(x.pos52), rv20: r2(x.rv20 / 100), ret20: r1(x.ret20), ret60: r1(x.ret60),
        above60: !!x.above60, above120: !!x.above120,
        pe: (quotes[code] && quotes[code].pe != null) ? quotes[code].pe : fd[0],
        pb: fd[1], roe: fd[2], gm: fd[3], dy: fd[4],
        pe_fwd: fd[5], pe_pct: fd[6], em: fd[7], dte: fd[8],
        si_pct: cr[0] != null ? cr[0] : null, d2c: cr[1] != null ? cr[1] : null,
        nsf4w: cr[2] != null ? cr[2] : null,
        adv: x.adv, mcap: (quotes[code] && quotes[code].mcap) || null,
        sec_mom60: null, sec_mom250: null, rs_pct: null
      };
    });

    /* ---------- 3. 板块强度 ---------- */
    var secCodes = {}, secList = [];
    for (c in uni) { secCodes[uni[c][2]] = secCodes[uni[c][2]] || []; secCodes[uni[c][2]].push(c); }
    Object.keys(secCodes).forEach(function (s) {
      var r60 = [], r250 = [];
      secCodes[s].forEach(function (code) {
        if (F[code]) {
          if (F[code].ret60 != null) r60.push(F[code].ret60);
          if (F[code].ret250 != null) r250.push(F[code].ret250);
        }
      });
      secList.push({ sec: s, mom60: mean(r60), mom250: mean(r250) });
    });
    var m60s = secList.map(function (x) { return x.mom60; });
    secList.forEach(function (x) { x.rs_pct = pctRank(x.mom60, m60s); });

    /* ---------- 4. 配对全量统计 ---------- */
    var pairIndex = {}, shapeRows = [], evalSet = [], poolRecs = {};
    for (c in pool) {
      var ent = pool[c], rec = { long: [], short: [], lt: [], st: [] };
      ["long", "short"].forEach(function (dirn) {
        ent[dirn].forEach(function (e) {
          var target = e[0], other = e[1];
          if (!F[target] || !F[other]) return;
          var lc = dirn === "long" ? target : other;
          var sc2 = dirn === "long" ? other : target;
          var ps = pairStats({ d: F[lc].d, c: F[lc].c }, { d: F[sc2].d, c: F[sc2].c }, e[2], P);
          if (!ps) return;
          var o = buildPair(dirn, e, lc, sc2, ps);
          rec[dirn].push(o);
          evalSet.push(o);
          pairIndex[lc + "|" + sc2] = o;
        });
      });
      ent.lt.forEach(function (a) { rec.lt.push([a[0], a[1]]); });
      ent.st.forEach(function (a) { rec.st.push([a[0], a[1]]); });
      poolRecs[c] = rec;
    }

    function legRow0(code) {
      var cr = cfg.crowd[code] || [], fd = cfg.fund[code] || [], f = F[code], q = quotes[code];
      return [code, uni[code][0], uni[code][1], uni[code][2],
        r2(grpZ(code, grpT)), r2(grpZ(code, grpV)), r2(grpZ(code, grpR)), r2(scFof(code)), r2(grpZ(code, grpI)),
        LO[code] ? LO[code].sc : 0,
        r1(f.rsi), f.adx != null ? r1(f.adx) : null, r2(f.pos52), r2(f.rv20),
        f.ret20 != null ? r3(f.ret20 / 100) : null, f.ret60 != null ? r3(f.ret60 / 100) : null,
        fd[1], (q && q.pe != null) ? q.pe : fd[0], fd[2], fd[3], fd[4],
        (q && q.mcap) || null, cr[0] != null ? cr[0] : null, cr[1] != null ? cr[1] : null,
        cr[4] != null ? cr[4] : null, null, r1(f.mfi14),
        r2(f.adv), uni[code][6] !== 0];
    }

    function scFof(code) {
      return (fundZ(code, 2, false) + fundZ(code, 3, false) + fundZ(code, 4, false) + fundZ(code, 5, true) + fundZ(code, 1, true)) / 5;
    }

    function buildPair(dirn, e, lc, sc2, ps) {
      var level = e[2], note = e[3], group = e[4], indA = e[5], indB = e[6], secA = e[7], secB = e[8];
      var zTail = ps.zAll.slice(-90);
      var dTail = ps.d.slice(-90);
      var axisIdx = {};
      for (var ai = 0; ai < axis.length; ai++) axisIdx[axis[ai]] = ai;
      var lday = dTail.map(function (dt) { return axisIdx[dt] != null ? axisIdx[dt] : 0; });
      var row = [zTail.map(r2), lday, legRow0(lc), legRow0(sc2),
        r2(ps.z), r3(ps.z_pct), r3(ps.rho), r2(ps.adf), r1(ps.hl), r2(ps.expPct),
        true, ps.hn, r3(ps.hw), r2(ps.ha), r2(ps.expPct), null];
      var o = {
        idx: shapeRows.length, dirn: dirn, level: level, note: note, group: group,
        indA: indA, indB: indB, secA: secA, secB: secB,
        lc: lc, sc2: sc2, ps: ps, row: row, alpha: null
      };
      shapeRows.push(row);
      return o;
    }
    /* ---------- 5. 配对 alpha（lsfac IC 权重） ---------- */
    var LW = cfg.lsfac.weights, LSGN = cfg.lsfac.sign;
    function pairFacVal(o, f) {
      var ps = o.ps, crA = cfg.crowd[o.lc] || [], crB = cfg.crowd[o.sc2] || [];
      var fa = F[o.lc], fb = F[o.sc2];
      switch (f) {
        case "inv_hl": return ps.hl > 0 && ps.hl < 900 ? 1 / ps.hl : 0;
        case "neg_adf": return -ps.adf;
        case "beta": return ps.beta;
        case "exp_ret": return ps.expPct;
        case "az": return Math.abs(ps.z);
        case "z_chg10": return ps.zChg10;
        case "z_chg5": return ps.zChg5;
        case "d_sc": return (LO[o.sc2] ? LO[o.sc2].sc : 0) - (LO[o.lc] ? LO[o.lc].sc : 0);
        case "d_mfi": return (fb.mfi14 != null ? fb.mfi14 : 50) - (fa.mfi14 != null ? fa.mfi14 : 50);
        case "d_ret20": return (fb.ret20 || 0) - (fa.ret20 || 0);
        case "d_rv20": return (fb.rv20 || 0) - (fa.rv20 || 0);
        case "d_distma": return (fb.distma || 0) - (fa.distma || 0);
        case "d_ret5": return (fb.ret5 || 0) - (fa.ret5 || 0);
        case "d_adx": return (fb.adx || 0) - (fa.adx || 0);
        case "d_ret60": return (fb.ret60 || 0) - (fa.ret60 || 0);
        case "d_si": return (crB[0] || 0) - (crA[0] || 0);
        default: return 0;
      }
    }
    var facSig = {};
    Object.keys(LW).forEach(function (f) {
      facSig[f] = evalSet.map(function (o) { return pairFacVal(o, f); }).filter(isFinite);
    });
    var wSum2 = 0;
    Object.keys(LW).forEach(function (f) { wSum2 += LW[f]; });
    evalSet.forEach(function (o) {
      var a = 0;
      Object.keys(LW).forEach(function (f) {
        var val = pairFacVal(o, f);
        a += LW[f] * (isFinite(val) ? LSGN[f] * zscore(val, facSig[f]) : 0);
      });
      o.alpha = a / wSum2;
    });

    /* ---------- 6. 五维 parts / 总分 / 开仓闸门 ---------- */
    function advOf(code) { return F[code] ? F[code].adv : 0; }
    evalSet.forEach(function (o) {
      var ps = o.ps;
      var pZ = Math.min(100, Math.abs(ps.z) / 2.5 * 100);
      var rhoQ = Math.max(0, Math.min(1, (ps.rho - 0.2) / 0.7));
      var adfQ = Math.max(0, Math.min(1, (-ps.adf - 1) / 2.5));
      var hlQ = Math.max(0, Math.min(1, 1 - (ps.hl - 5) / 50));
      var pQ = 100 * (0.4 * rhoQ + 0.35 * adfQ + 0.25 * hlQ);
      var pF = Math.max(0, Math.min(100, 50 + 50 * (o.alpha / 2)));
      var pH = ps.hw * 100 * (ps.hn >= 3 ? 1 : 0.75);
      var pC = Math.max(0, Math.min(100, ps.expPct / 15 * 100));
      var liq = advOf(o.lc) > 5e7 && advOf(o.sc2) > 5e7;
      var pE = (liq ? 60 : 25) + ((uni[o.lc][6] && uni[o.sc2][6]) ? 20 : 0) + (o.level === "L1" ? 20 : 10);
      var parts = [pZ, pQ, pF, pH, pC, Math.min(100, pE)].map(Math.round);
      var score = 0, KW = ["z", "quality", "factor", "hist", "converge", "exec"];
      KW.forEach(function (k, i2) { score += cfg.fname[k][1] * parts[i2]; });
      o.parts = parts;
      o.score = r1(score);
      /* 定向配对 (lc 做多 / sc2 做空)：价差 = lc - β·sc2，仅当 z <= -entryZ（多腿相对低估）时顺向开仓 */
      var entryZ = (o.level === "L1N" || o.level === "L1S") ? 1.6 : P.entry_z;
      o.gate = ps.z <= -entryZ
        && o.alpha != null && o.alpha >= (o.level === "L3" ? 1.0 : 0.30)
        && uni[o.lc][6] !== 0 && uni[o.sc2][6] !== 0;
      o.idxArr = [o.idx, o.lc, o.sc2, o.level, o.note, o.group, o.indA, o.indB, o.secA, o.secB,
        r3(ps.rho), r2(ps.adf), r1(Math.min(ps.hl, 99)), r3(ps.beta), r2(ps.z), r3(ps.z_pct),
        o.dirn === "long" ? 1 : -1, o.score, o.parts, r2(ps.expPct), r2(Math.min(advOf(o.lc), advOf(o.sc2)) / 1e8),
        o.gate, ps.hn, r3(ps.hw), r2(ps.ha), o.lc, o.sc2, o.alpha != null ? r3(o.alpha) : null];
      o.row[4] = r2(ps.z); o.row[5] = r3(ps.z_pct); o.row[6] = r3(ps.rho);
      o.row[7] = r2(ps.adf); o.row[8] = r1(Math.min(ps.hl, 99)); o.row[9] = r2(ps.expPct);
      o.row[10] = o.gate; o.row[11] = ps.hn; o.row[12] = r3(ps.hw); o.row[13] = r2(ps.ha);
      o.row[14] = r2(ps.expPct); o.row[15] = o.alpha != null ? r3(o.alpha) : null;
    });
    // 五维/alpha 算完后才生成 28 字段条目
    var pairsOut = {};
    for (c in poolRecs) {
      var rec2 = poolRecs[c];
      pairsOut[c] = {
        long: rec2.long.map(function (o) { return o.idxArr; }),
        short: rec2.short.map(function (o) { return o.idxArr; }),
        lt: rec2.lt, st: rec2.st
      };
    }

    /* ---------- 7. 板块做多榜 ---------- */
    var advFloor = 1e8;
    var lonly = {}, secPicks = {}, picksBySector = {};
    secList.forEach(function (sx) {
      var s = sx.sec;
      var poolS = (secCodes[s] || []).filter(function (code) {
        if (!LO[code] || F[code].adv < advFloor || bars[code].n < 120) return false;
        var cr = cfg.crowd[code] || [];
        if (P.si_max != null && cr[0] != null && cr[0] > P.si_max) return false;
        if (P.d2c_max != null && cr[1] != null && cr[1] > P.d2c_max) return false;
        return true;
      });
      var ranked = poolS.slice().sort(function (a, b) { return LO[b].score - LO[a].score; });
      secPicks[s] = ranked;
      picksBySector[s] = ranked.slice(0, 3);
      var picks = ranked.slice(0, 3).map(function (code) {
        var p = Object.assign({}, LO[code]);
        p.sec_mom60 = r1(sx.mom60); p.sec_mom250 = r1(sx.mom250); p.rs_pct = r3(sx.rs_pct);
        return p;
      });
      lonly[s] = picks;
      var scores = poolS.map(function (code) { return LO[code].score; });
      lonly[s + "__meta"] = {
        n: poolS.length, med_score: r1(median(scores)),
        top_score: scores.length ? r1(Math.max.apply(null, scores)) : 0,
        adv_floor: advFloor, rs_pct: r3(sx.rs_pct), mom60: r1(sx.mom60), mom250: r1(sx.mom250)
      };
    });

    /* ---------- 8. LO 两层权重 ---------- */
    function loWeights(picksBySectorMap) {
      var secAvg = {}, secListK = [];
      Object.keys(picksBySectorMap).forEach(function (s) {
        var arr = picksBySectorMap[s];
        if (!arr || !arr.length) return;
        var ms = 0;
        arr.forEach(function (code) { ms += LO[code] ? LO[code].score : 0; });
        secAvg[s] = ms / arr.length;
        secListK.push(s);
      });
      var avgs = secListK.map(function (s) { return secAvg[s]; });
      var secW = {}, tot = 0;
      secListK.forEach(function (s) { secW[s] = 0.3 + pctRank(secAvg[s], avgs); tot += secW[s]; });
      var out = {}, tilt = P.lo_tilt;
      secListK.forEach(function (s) {
        var sw = secW[s] / tot;
        var codes = picksBySectorMap[s], n = codes.length;
        var vols = codes.map(function (code) {
          var rv = F[code] && F[code].rv20 > 0 ? F[code].rv20 : 30;
          return 1 / rv;
        });
        var vs = vols.reduce(function (a, b) { return a + b; }, 0);
        var rawW = codes.map(function (code, i2) {
          var invv = vols[i2] / vs;                                    // 板块内逆波动
          var tiltF = n > 1 ? 1 + tilt * (0.5 - i2 / (n - 1)) : 1;     // 对称名次微调 ±tilt/2
          return invv * tiltF;
        });
        var rawSum = rawW.reduce(function (a, b) { return a + b; }, 0) || 1;
        codes.forEach(function (code, i2) {
          out[code] = sw * (rawW[i2] / rawSum);
        });
      });
      var keys = Object.keys(out), mn = P.lo_w_min, mx = P.lo_w_max;
      for (var it = 0; it < 20; it++) {
        var changed = false;
        keys.forEach(function (k) {
          if (out[k] < mn - 1e-12) { out[k] = mn; changed = true; }
          if (out[k] > mx + 1e-12) { out[k] = mx; changed = true; }
        });
        var s2 = keys.reduce(function (a, k) { return a + out[k]; }, 0);
        keys.forEach(function (k) { out[k] /= s2; });
        if (!changed) break;
      }
      keys.forEach(function (k) { out[k] = Math.max(mn, Math.min(mx, out[k])); });
      var s3 = keys.reduce(function (a, k) { return a + out[k]; }, 0);
      keys.forEach(function (k) { out[k] /= s3; });
      return out;
    }

    /* ---------- 9. 今日建仓 ---------- */
    var execPairs = evalSet.filter(function (o) { return o.gate; })
      .sort(function (a, b) { return b.alpha - a.alpha; });
    var secCnt = {}, stockUsed = {}, todayPairs = [];
    for (var ti = 0; ti < execPairs.length && todayPairs.length < 12; ti++) {
      var o = execPairs[ti];
      if ((secCnt[o.secA] || 0) >= 2) continue;
      if (stockUsed[o.lc] || stockUsed[o.sc2]) continue;
      secCnt[o.secA] = (secCnt[o.secA] || 0) + 1;
      stockUsed[o.lc] = stockUsed[o.sc2] = 1;
      var ps = o.ps;
      var clp = (quotes[o.lc] && quotes[o.lc].px) || ps.cl;
      var csp = (quotes[o.sc2] && quotes[o.sc2].px) || ps.cs;
      var crS = cfg.crowd[o.sc2] || [];
      todayPairs.push({
        long_code: o.lc, short_code: o.sc2,
        long_name: uni[o.lc][0], short_name: uni[o.sc2][0],
        long_sec: uni[o.lc][2], short_sec: uni[o.sc2][2],
        long_ind: uni[o.lc][1], short_ind: uni[o.sc2][1],
        level: o.level, note: o.note, group: o.group,
        z: r2(ps.z), beta: r3(ps.beta), notional_ratio: r2(clp > 0 ? ps.beta * csp / clp : 1),
        adv: r2((LO[o.lc] ? LO[o.lc].sc : 0) - (LO[o.sc2] ? LO[o.sc2].sc : 0)),
        alpha: r2(o.alpha), rho: r3(ps.rho), adf: r2(ps.adf), hl: r1(ps.hl),
        px_long: r2(clp), px_short: r2(csp),
        tgt_long: r2(clp * (1 + ps.moveL / 100)), tgt_short: r2(csp * (1 + ps.moveS / 100)),
        move: r1(ps.moveL), move_short: r1(ps.moveS),
        expect: r1(ps.expPct),
        stop_long: r2(clp * (1 - (Math.max(0, ps.moveL) + P.ls_sl * 100) / 100)),
        hold: P.ls_maxhold,
        sc_long: LO[o.lc] ? LO[o.lc].sc : null, sc_short: LO[o.sc2] ? LO[o.sc2].sc : null,
        si_short: crS[0] != null ? crS[0] : null,
        d2c_short: crS[1] != null ? crS[1] : null,
        nsf_short: crS[2] != null ? crS[2] : null,
        pe_long: (quotes[o.lc] && quotes[o.lc].pe) || (cfg.fund[o.lc] || [])[0] || null,
        pe_short: (quotes[o.sc2] && quotes[o.sc2].pe) || (cfg.fund[o.sc2] || [])[0] || null,
        _key: o.lc + "|" + o.sc2
      });
    }
    var picksW = loWeights(picksBySector);
    var todayLO = [];
    secList.forEach(function (sx) {
      var picks = lonly[sx.sec];
      if (picks && picks.length) {
        var p = Object.assign({}, picks[0]);
        var secSum = 0;
        (picksBySector[sx.sec] || []).forEach(function (code) { secSum += picksW[code] || 0; });
        p.weight = secSum > 0 ? r3(secSum) : null;
        todayLO.push(p);
      }
    });
    var newpicks = execPairs.filter(function (o) { return o.level === "L1N" || o.level === "L1S"; })
      .slice(0, 8).map(function (o) {
        var p2 = o.ps;
        var clp = (quotes[o.lc] && quotes[o.lc].px) || p2.cl;
        var csp = (quotes[o.sc2] && quotes[o.sc2].px) || p2.cs;
        return {
          new_code: o.dirn === "long" ? o.sc2 : o.lc,
          new_name: uni[o.dirn === "long" ? o.sc2 : o.lc][0],
          long_code: o.lc, short_code: o.sc2,
          long_name: uni[o.lc][0], short_name: uni[o.sc2][0],
          level: o.level, z: r2(p2.z), alpha: r2(o.alpha), hl: r1(p2.hl),
          rho: r3(p2.rho), adf: r2(p2.adf),
          px_long: r2(clp), px_short: r2(csp),
          tgt_long: r2(clp * (1 + p2.moveL / 100)), tgt_short: r2(csp * (1 + p2.moveS / 100)),
          move: r1(p2.moveL), move_short: r1(p2.moveS),
          hold: P.ls_maxhold, n_obs: p2.N, _key: o.lc + "|" + o.sc2
        };
      });

    /* ---------- 10. 实盘台账维护 ---------- */
    var ledger = Ledger.maintain(env, {
      F: F, LO: LO, secPicks: secPicks, secCodes: secCodes, pairIndex: pairIndex,
      todayPairs: todayPairs, axis: axis, ldate: ldate, loWeights: loWeights,
      quotes: quotes, uni: uni, cfg: cfg, bars: bars, evalPairs: execPairs
    });

    /* ---------- 11. 存量多空图谱（flow） ---------- */
    var covered = {};
    Object.keys(cfg.crowd).forEach(function (k) { covered[k] = 1; });
    for (c in pool) covered[c] = 1;
    var fCodes = Object.keys(covered).filter(function (k) { return F[k]; });
    var fsec = {}, flowStocks = [];
    fCodes.forEach(function (k) {
      var cr = cfg.crowd[k] || [], sec = uni[k][2];
      var G = (fsec[sec] = fsec[sec] || { si: [], d2c: [], nsf: [], sichg: [], r20: [], sb: [] });
      if (cr[0] != null) G.si.push(cr[0]);
      if (cr[1] != null) G.d2c.push(cr[1]);
      if (cr[2] != null) G.nsf.push(cr[2]);
      if (cr[3] != null) G.sichg.push(cr[3]);
      if (F[k].ret20 != null) G.r20.push(F[k].ret20);
      if (cr[4] != null) G.sb.push(cr[4]);
    });
    fCodes.forEach(function (k) {
      var cr = cfg.crowd[k] || [], x = F[k], G = fsec[uni[k][2]];
      var sp = weightedSum([
        [0.35, cr[0] != null ? rZ(cr[0], G.si) : null],
        [0.20, cr[1] != null ? rZ(cr[1], G.d2c) : null],
        [0.25, cr[2] != null ? rZ(cr[2], G.nsf) : null],
        [0.20, cr[3] != null ? rZ(cr[3], G.sichg) : null]
      ]);
      var lp = weightedSum([
        [0.35, cr[4] != null ? rZ(cr[4], G.sb) : null],
        [0.30, x.ret20 != null ? rZ(x.ret20, G.r20) : null],
        [-0.20, cr[2] != null ? rZ(cr[2], G.nsf) : null],
        [-0.15, cr[3] != null ? rZ(cr[3], G.sichg) : null]
      ]);
      var q = quotes[k] || {};
      flowStocks.push({
        code: k, name: uni[k][0], ind: uni[k][1], sec: uni[k][2],
        sp: r2(sp), lp: r2(lp),
        si: cr[0] != null ? cr[0] : null, d2c: cr[1] != null ? cr[1] : null,
        nsf: cr[2] != null ? cr[2] : null, sichg: cr[3] != null ? cr[3] : null,
        sb: cr[4] != null ? cr[4] : null,
        r20: r1(x.ret20), r60: r1(x.ret60),
        pe: (q.pe != null ? q.pe : (cfg.fund[k] || [])[0]),
        adv: r2(x.adv / 1e8), ok: uni[k][6] !== 0,
        lab: (cr[0] != null || cr[2] != null || cr[4] != null)
          ? ((sp >= 0.8 && lp < 0.8) ? "FS" : ((lp >= 0.8 && sp < 0.8) ? "FL" : "")) : "",
        battle: (cr[0] != null || cr[2] != null || cr[4] != null) && (sp >= 0.8 && lp >= 0.8)
      });
    });
    var flowSectors = secList.map(function (sx, i) {
      var s = sx.sec, G = fsec[s] || { si: [], nsf: [], r20: [] };
      var shorts = flowStocks.filter(function (x) { return x.sec === s && x.si != null; })
        .sort(function (a, b) { return b.sp - a.sp; }).slice(0, 3);
      var longs = flowStocks.filter(function (x) { return x.sec === s; })
        .sort(function (a, b) { return b.lp - a.lp; }).slice(0, 3);
      var pairsF = [], used = {};
      /* 多腿与空腿各自按 LP / SP 取 Top3，但同一只股票在一个板块内只能出现一次：
         SP 与 LP 共享「净做空流量 / 淡仓变动」两项（符号相反），极端标的会同时挤进
         两侧榜单（例如 PING AN 既是最被做空、也是最多头压力），若按名次各自对拉，
         会出现「自己做空自己」或「同一只股票既当多腿又当空腿」的伪配对。
         这里按 SP 名次遍历空腿，为每个空腿挑一只 LP 最高、且全板块未被占用过的多腿。 */
      for (var si = 0; si < shorts.length; si++) {
        var S2 = shorts[si];
        if (used[S2.code]) continue;
        var L2 = null;
        for (var li = 0; li < longs.length; li++) {
          var cand = longs[li];
          if (cand.code === S2.code || used[cand.code]) continue;
          L2 = cand; break;
        }
        if (!L2) continue;
        used[L2.code] = 1; used[S2.code] = 1;
        pairsF.push({
          lc: L2.code, ln: L2.name, lind: L2.ind, lsi: L2.si, ld2c: L2.d2c, lnsf: L2.nsf,
          lr20: L2.r20, lpe: L2.pe, lsb: L2.sb, ladv: L2.adv,
          sc: S2.code, sn: S2.name, sind: S2.ind, ssi: S2.si, sd2c: S2.d2c, snsf: S2.nsf,
          sr20: S2.r20, spe: S2.pe, ssb: S2.sb, sadv: S2.adv, sok: S2.ok,
          strength: r2((L2.lp || 0) + (S2.sp || 0))
        });
      }
      var crowdN = fCodes.filter(function (k2) { return uni[k2][2] === s && cfg.crowd[k2]; }).length;
      return {
        sec: s, rank: i + 1, n: crowdN,
        si_med: r2(median(G.si)), nsf_med: r2(median(G.nsf)), r20_med: r1(median(G.r20)),
        pairs: pairsF
      };
    }).filter(function (sx) { return sx.n > 0; })
      .sort(function (a, b) { return b.n - a.n; })
      .map(function (sx, i) { sx.rank = i + 1; return sx; });
    var siFin = [], nsfFin = [], sbFin = [];
    fCodes.forEach(function (k) {
      var cr = cfg.crowd[k] || [];
      if (cr[0] != null) siFin.push(cr[0]);
      if (cr[2] != null) nsfFin.push(cr[2]);
      if (cr[4] != null) sbFin.push(cr[4]);
    });
    var flowMarket = {
      si_med: r2(median(siFin)), si_p90: r2(quartile(siFin, 0.9)),
      nsf_neg_share: r3(nsfFin.filter(function (x) { return x < 0; }).length / Math.max(1, nsfFin.length)),
      sb_cov: r3(sbFin.length / Math.max(1, fCodes.filter(function (k) { return cfg.crowd[k]; }).length)),
      n_fs: flowStocks.filter(function (x) { return x.lab === "FS"; }).length,
      n_fl: flowStocks.filter(function (x) { return x.lab === "FL"; }).length,
      n_battle: flowStocks.filter(function (x) { return x.battle; }).length
    };

    /* ---------- 12. regime ---------- */
    var maCurve = [];
    for (var bi = 0; bi < bench.v.length; bi++) {
      if (bi >= 200) {
        var s4 = 0;
        for (var bj = bi - 200; bj < bi; bj++) s4 += bench.v[bj];
        maCurve.push(s4 / 200);
      } else maCurve.push(null);
    }
    var curV = bench.v[bench.v.length - 1];
    var curM = maCurve[maCurve.length - 1];
    var regime = {
      risk_on: curM == null ? true : curV >= curM,
      bench: r3(curV), ma: r3(curM),
      gap: r1((curV / curM - 1) * 100),
      curve: [], ma_curve: []
    };
    var TAIL = Math.min(300, bench.d.length);
    for (var ci = bench.d.length - TAIL; ci < bench.d.length; ci++) {
      regime.curve.push([bench.d[ci], r3(bench.v[ci])]);
      regime.ma_curve.push([bench.d[ci], maCurve[ci] != null ? r3(maCurve[ci]) : null]);
    }

    /* ---------- 13. 汇总 ---------- */
    var px = {};
    for (c in F) px[c] = r2(F[c].last);
    var mn = {
      asof: ldate,
      generated: nowStr(),
      fname: cfg.fname,
      meta: cfg.meta,
      shape: {
        cols: ["lp", "lday", "lg", "sh", "z", "zp", "rho", "adf", "hl", "adv", "gate", "hn", "hw", "ha", "exp", "al"],
        scols: ["code", "name", "ind", "sec", "scT", "scV", "scR", "scF", "scI", "sc", "rsi", "adx", "pos52", "rv", "ret20", "ret60", "pb", "pe", "roe", "gm", "dy", "mcap", "short", "d2c", "sb20", "pcr", "mfi", "adv", "short_ok"],
        axis: axis,
        rows: shapeRows
      },
      pairs: pairsOut,
      universe: uni,
      px: px,
      lonly: lonly,
      today: { pairs: todayPairs, longonly: todayLO, newpicks: newpicks },
      pos: Ledger.toMN(ledger, P, cfg),
      flow: {
        asof: ldate, sfc_date: cfg.crowd_date,
        n: flowStocks.filter(function (x) { return x.si != null; }).length,
        min_adv: 5e7, market: flowMarket, sectors: flowSectors, stocks: flowStocks
      },
      lofac: Object.assign({}, cfg.lofac_research, { regime: regime }),
      lsfac: cfg.lsfac_research,
      bt: cfg.bt
    };
    return mn;
  }

  /* ======================================================================
   * Ledger — 实盘台账：先平后开、幂等、曲线由台账+行情完全可重建
   * ====================================================================*/
  var Ledger = {};

  Ledger.maintain = function (env, ctx) {
    var cfg = ctx.cfg, P = cfg.params;
    var led = env.ledger;
    if (!led) {
      led = {
        version: 1, start_date: ctx.ldate, first_batch: ctx.ldate, n_batches: 0,
        last_update_date: "", trades: [],
        curve: { LS: { days: [], eq: [] }, LO: { days: [], eq: [] } },
        ls_days: 0, lo_days: 0
      };
    }
    if (!led.trades) led.trades = [];
    var T = led.trades;
    var axis = ctx.axis, ldate = ctx.ldate;
    var axisIdx = {};
    axis.forEach(function (d, i) { axisIdx[d] = i; });
    function held(d1, d2) {
      var i1 = axisIdx[d1], i2 = axisIdx[d2];
      return (i1 != null && i2 != null) ? i2 - i1 : 0;
    }
    function closeOf(code, d) {
      var f = ctx.F[code];
      if (!f) return null;
      var i = f.d.indexOf(d);
      return i >= 0 ? f.c[i] : null;
    }
    function hlc3Of(code, d) {
      var df = ctx.bars[code];
      if (!df) return null;
      var i = df.d.indexOf(d);
      if (i < 0) return null;
      return (df.h[i] + df.l[i] + df.c[i]) / 3;
    }
    var isFirstToday = led.last_update_date !== ldate;
    var wd = new Date(ldate + "T04:00:00Z").getUTCDay();

    if (isFirstToday) {
      /* ---- ① 平仓 ---- */
      for (var i = 0; i < T.length; i++) {
        var t = T[i];
        if (t.op !== 1) continue;
        var clc = closeOf(t.lc, ldate);
        if (clc != null) t.pxl = r3(clc);
        t.hd = held(t.od, ldate);
        if (t.st === 0) {
          var pcs = closeOf(t.sc, ldate);
          if (pcs != null) t.pxs = r3(pcs);
          if (t.pxl != null && t.pxs != null && t.epl > 0 && t.eps > 0) {
            t.ret = pairRet(t.pxl, t.epl, t.pxs, t.eps, t.beta);
          }
          var pk = ctx.pairIndex[t.lc + "|" + t.sc];
          var z = pk ? pk.ps.z : null;
          var reason = null;
          if (t.ret != null && t.ret <= -P.ls_sl) reason = "STOPLOSS";
          else if (z != null && ((t.ze != null && t.ze < 0) ? z >= -P.exit_z : Math.abs(z) <= P.exit_z)) reason = "TARGET";
          else if (z != null && Math.abs(z) >= 2 && ((t.ze != null && t.ze < 0 && z > 0) || (t.ze != null && t.ze > 0 && z < 0))) reason = "REVERSE";
          else if (t.hd >= P.ls_maxhold) reason = "TIME";
          if (reason) {
            if (t.ret != null && P.cost) t.ret = t.ret - P.cost;
            t.op = 0; t.xd = ldate; t.xr = reason;
          }
        } else {
          if (t.pxl != null && t.epl > 0) t.ret = t.pxl / t.epl - 1;
          var reason2 = null;
          if (t.ret != null && t.ret <= -P.lo_sl) reason2 = "STOPLOSS";
          else if (t.hd >= P.lo_maxhold) reason2 = "TIME";
          else if (t.sec && ctx.secPicks[t.sec]) {
            var rk = ctx.secPicks[t.sec].indexOf(t.lc);
            var nS = ctx.secPicks[t.sec].length;
            if (rk >= 0 && nS >= 9 && rk >= Math.ceil(nS / 3)) reason2 = "SCORE_DROP";
            else if (wd === 1 && rk >= 3) {
              var third = ctx.secPicks[t.sec][2];
              if (ctx.LO[third] && ctx.LO[t.lc] && ctx.LO[third].score > ctx.LO[t.lc].score + 1) reason2 = "REPLACE";
            }
          }
          if (reason2) {
            if (t.ret != null && P.cost) t.ret = t.ret - P.cost;
            t.op = 0; t.xd = ldate; t.xr = reason2;
          }
        }
      }
      /* ---- ② 开仓：Long-Short（当日榜单前 5 对，幂等：同标的在场不重复） ---- */
      var openLS = T.filter(function (t) { return t.op === 1 && t.st === 0; });
      var heldKeys = {};
      openLS.forEach(function (t) { heldKeys[t.lc + "|" + t.sc] = 1; });
      var lsSecCnt = {};
      openLS.forEach(function (t) { lsSecCnt[t.sec] = (lsSecCnt[t.sec] || 0) + 1; });
      var sigd = axis[axis.length - 2] || ldate;
      var added = 0;
      for (var pi = 0; pi < ctx.todayPairs.length && added < 5 && openLS.length < 20; pi++) {
        var p = ctx.todayPairs[pi];
        if (heldKeys[p._key]) continue;
        if ((lsSecCnt[p.long_sec] || 0) >= 2) continue;
        var epl = hlc3Of(p.long_code, ldate), eps = hlc3Of(p.short_code, ldate);
        if (epl == null || eps == null) continue;
        var pk2 = ctx.pairIndex[p._key];
        var nt = {
          st: 0, od: ldate, lc: p.long_code, ln: p.long_name,
          sc: p.short_code, sn: p.short_name, sec: p.long_sec, lvl: p.level,
          beta: p.beta, ze: p.z, wt: P.ls_w, epl: r3(epl), eps: r3(eps),
          pxl: r3(epl), pxs: r3(eps), op: 1, hd: 0, ret: 0, xd: null, xr: null,
          score: pk2 ? pk2.score : null, dirn: p.z < 0 ? 1 : -1,
          sis: p.si_short, d2cs: p.d2c_short, nsfs: p.nsf_short,
          sigl: p.alpha, sigd: sigd, wl: P.ls_w
        };
        T.push(nt); openLS.push(nt); heldKeys[p._key] = 1; added++;
        lsSecCnt[p.long_sec] = (lsSecCnt[p.long_sec] || 0) + 1;
      }
      /* ---- ③ 开仓/调仓：Long-Only（每板块前 3，共 33，幂等） ---- */
      var picksBySector = {};
      Object.keys(ctx.secPicks).forEach(function (s) {
        picksBySector[s] = ctx.secPicks[s].slice(0, 3);
      });
      var target = [];
      Object.keys(picksBySector).forEach(function (s) {
        picksBySector[s].forEach(function (code) { target.push(code); });
      });
      T.forEach(function (t) {
        if (t.op !== 1 || t.st !== 1) return;
        if (target.indexOf(t.lc) < 0) {
          if (wd === 1 && ctx.secPicks[t.sec]) {
            var rk2 = ctx.secPicks[t.sec].indexOf(t.lc);
            if (rk2 >= 3 || rk2 < 0) {
              t.op = 0; t.xd = ldate; t.xr = "REPLACE";
              if (t.pxl != null && t.epl > 0) t.ret = t.pxl / t.epl - 1;
            }
          }
        }
      });
      var kept = {};
      var nLO = 0;
      T.forEach(function (t) { if (t.op === 1 && t.st === 1) { kept[t.lc] = t; nLO++; } });
      Object.keys(picksBySector).forEach(function (s) {
        picksBySector[s].forEach(function (code) {
          if (kept[code]) return;
          if (nLO >= P.lo_n) return;
          var secN = T.filter(function (t) { return t.op === 1 && t.st === 1 && t.sec === s; }).length;
          if (secN >= 3) return;
          var epl2 = hlc3Of(code, ldate);
          if (epl2 == null) return;
          T.push({
            st: 1, od: ldate, lc: code, ln: ctx.uni[code][0], sc: null, sn: null,
            sec: s, lvl: "", beta: null, ze: null,
            wt: 1 / P.lo_n, epl: r3(epl2), eps: null, pxl: r3(epl2), pxs: null,
            op: 1, hd: 0, ret: 0, xd: null, xr: null,
            score: ctx.LO[code] ? ctx.LO[code].score : null, dirn: 0,
            sis: null, d2cs: null, nsfs: null,
            sigl: ctx.LO[code] ? ctx.LO[code].score : null, sigd: sigd, wl: 1 / P.lo_n
          });
          kept[code] = 1; nLO++;
        });
      });
      led.n_batches++;
    }

    /* ---- ④ 权重重算（在场 LO 整体两层归一） ---- */
    var picksNow = {};
    var openLO = T.filter(function (t) { return t.op === 1 && t.st === 1; });
    Object.keys(ctx.secPicks).forEach(function (s) {
      var arr = openLO.filter(function (t) { return t.sec === s; }).map(function (t) { return t.lc; });
      if (arr.length) picksNow[s] = arr;
    });
    var wMap = ctx.loWeights(picksNow);
    openLO.forEach(function (t) {
      if (wMap[t.lc] != null) { t.wt = r3(wMap[t.lc]); t.wl = r3(wMap[t.lc]); }
    });

    /* ---- ⑤ 净值曲线重建（台账 + 行情 ⇒ 全曲线） ---- */
    var startDate = led.start_date || led.first_batch || ctx.ldate;
    var si0 = axisIdx[startDate] != null ? axisIdx[startDate] : Math.max(0, axis.length - 60);
    var days = axis.slice(si0);
    var eqLS = [], eqLO = [], dOK = [];
    days.forEach(function (d) {
      var sLS = 0, sLO = 0;
      T.forEach(function (t) {
        if (t.od > d) return;
        var r;
        /* 仅当平仓日 xd <= d 时使用已实现收益，避免平仓前交易日泄漏未来平仓盈亏 */
        if (t.op === 0 && t.xd && d >= t.xd) {
          r = t.ret != null ? t.ret : 0;
        } else {
          var cl = closeOf(t.lc, d);
          if (cl == null) r = t.ret != null ? t.ret : 0;
          else if (t.st === 0) {
            var cs = closeOf(t.sc, d);
            r = (cs != null && t.epl > 0 && t.eps > 0) ? pairRet(cl, t.epl, cs, t.eps, t.beta) : (t.ret || 0);
          } else r = t.epl > 0 ? cl / t.epl - 1 : (t.ret || 0);
        }
        if (t.st === 0) sLS += t.wt * r; else sLO += t.wt * r;
      });
      dOK.push(d); eqLS.push(r3(1 + sLS)); eqLO.push(r3(1 + sLO));
    });
    led.curve = { LS: { days: dOK, eq: eqLS }, LO: { days: dOK, eq: eqLO } };
    led.ls_days = days.length;
    led.lo_days = days.length;
    led.last_update_date = ctx.ldate;
    led.updated_at = nowStr();
    return led;
  };

  /** 台账 → MN_DATA.pos（28 列，与旧版同构） */
  Ledger.toMN = function (led, P, cfg) {
    var COLS = ["st", "od", "lc", "ln", "sc", "sn", "sec", "lvl", "beta", "ze", "wt", "epl", "eps", "pxl", "pxs", "op", "hd", "ret", "xd", "xr", "score", "dirn", "sis", "d2cs", "nsfs", "sigl", "sigd", "wl"];
    var rows = led.trades.map(function (t) {
      return COLS.map(function (k) { return t[k] !== undefined ? t[k] : null; });
    });
    function stat(st) {
      var open = led.trades.filter(function (t) { return t.op === 1 && t.st === st; });
      var closed = led.trades.filter(function (t) { return t.op === 0 && t.st === st; });
      var curve = led.curve[st === 0 ? "LS" : "LO"];
      var eq = curve.eq, days = eq.length;
      var cum = eq.length ? eq[eq.length - 1] - 1 : 0;
      var retsD = [];
      for (var i = 1; i < eq.length; i++) retsD.push(eq[i] / eq[i - 1] - 1);
      var sdD = retsD.length > 5 ? std(retsD) : null;
      var vol = sdD != null ? sdD * Math.sqrt(252) : null;
      var sharpe = sdD != null && sdD > 0 ? mean(retsD) / sdD * Math.sqrt(252) : null;
      var mdd = 0, peak = 1;
      eq.forEach(function (x) { if (x > peak) peak = x; var dd = x / peak - 1; if (dd < mdd) mdd = dd; });
      var wsum = open.reduce(function (a, t) { return a + t.wt; }, 0);
      var unreal = open.reduce(function (a, t) { return a + t.wt * (t.ret || 0); }, 0);
      var crets = closed.map(function (t) { return t.ret; });
      var wins = crets.filter(function (x) { return x > 0; }).length;
      var reasons = {};
      closed.forEach(function (t) {
        var k = t.xr || "OTHER";
        reasons[k] = reasons[k] || { n: 0, win: 0, avg: 0 };
        reasons[k].n++;
        reasons[k].win += t.ret > 0 ? 1 : 0;
        reasons[k].avg += t.ret;
      });
      Object.keys(reasons).forEach(function (k) {
        reasons[k].win = r3(reasons[k].win / reasons[k].n);
        reasons[k].avg = r3(reasons[k].avg / reasons[k].n);
      });
      var enough = days >= (P.min_days || 20);
      return {
        n_closed: closed.length, n_open: open.length,
        win_rate: closed.length ? wins / closed.length : null,
        avg_ret: closed.length ? r3(mean(crets)) : null,
        med_ret: closed.length ? r3(median(crets)) : null,
        best: closed.length ? Math.max.apply(null, crets) : null,
        worst: closed.length ? Math.min.apply(null, crets) : null,
        avg_hold: closed.length ? r1(mean(closed.map(function (t) { return t.hd; }))) : null,
        cum: r3(cum),
        ann: enough && cum > -1 ? Math.pow(1 + cum, 252 / Math.max(1, days)) - 1 : null,
        vol: enough ? vol : null, sharpe: enough ? sharpe : null,
        mdd: r3(mdd), unreal: r3(unreal), gross: r3(wsum),
        days: days, active_days: days, enough: enough, reasons: reasons
      };
    }
    var openLO = led.trades.filter(function (t) { return t.op === 1 && t.st === 1; });
    var secAgg = {};
    openLO.forEach(function (t) {
      secAgg[t.sec] = secAgg[t.sec] || [];
      secAgg[t.sec].push(t.wt);
    });
    var secRows = Object.keys(secAgg).map(function (s) {
      return [s, r3(secAgg[s].reduce(function (a, b) { return a + b; }, 0))];
    }).sort(function (a, b) { return b[1] - a[1]; });
    var wts = openLO.map(function (t) { return t.wt; });
    var loW = {
      n: openLO.length, gross: r3(wts.reduce(function (a, b) { return a + b; }, 0)),
      mn: wts.length ? Math.min.apply(null, wts) : 0,
      mx: wts.length ? Math.max.apply(null, wts) : 0,
      med: wts.length ? r3(median(wts)) : 0,
      eq: openLO.length ? r3(1 / openLO.length) : 0,
      sec: secRows
    };
    return {
      cols: COLS, rows: rows, stats: { LS: stat(0), LO: stat(1) },
      curve: led.curve, params: Object.assign({}, P), lo_w: loW,
      asof: led.last_update_date, generated: led.updated_at || nowStr(),
      live: true, start_date: led.start_date, n_batches: led.n_batches,
      first_batch: led.first_batch
    };
  };

  root.LiveEngine = { computeAll: computeAll, Ledger: Ledger };
})(typeof window !== "undefined" ? window : this);
