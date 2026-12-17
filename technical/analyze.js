/* ============================================================================
 * live/analyze.js — turns a raw {df, bench} into the full display payload.
 *
 * Mirrors pipe/final_pipeline.analyse() + bt2.run() exactly, but runs entirely
 * client-side on freshly fetched data. No precomputation.
 * ==========================================================================*/
(function (root) {
  "use strict";

  var E = root.LiveEngine || (typeof globalThis !== "undefined" ? globalThis.LiveEngine : null);

  // ---- AI 产业链权重（来自 pipe/w_ai.json，合计 1.002）----------------------
  // 19 项信号里只有 16 项获得非零权重；其余 3 项权重为 0，仍参与展示。
  var W_AI = {
    "Trend — MA structure (multi-MA)":     0.028,
    "Trend — MA20/60 cross regime":        0.021,
    "Momentum — MACD (12/26/9)":           0.031,
    "Breakout — Keltner (20,2ATR)":        0.122,
    "Breakout — Donchian 20D":             0.034,
    "Volume — OBV trend":                  0.024,
    "Volume — MFI (14)":                   0.095,
    "Momentum — RSI 14 (mean-rev)":        0.051,
    "Momentum — RSI 14 (trend-regime)":    0.146,
    "Momentum — Stochastic (14,3)":        0.160,
    "Momentum — Williams %R (14)":         0.054,
    "Vol regime — ATR squeeze breakout":   0.019,
    "Trend — Ichimoku (9/26/52)":          0.015,
    "Trend — Aroon (25)":                  0.032,
    "Rel. strength vs HSTECH (20D)":       0.094,
    "Volume — Up/Down volume ratio":       0.076
    // Trend — ADX/DMI (14), Mean-rev — Bollinger %B (20,2), Momentum — CCI (20)
    // 三项在 AI 组训练中权重收敛到 0，仍参与展示但贡献为 0。
  };

  // ---- 精选核心 7 纯技术因子（v5 实时纯技术模型，ICIR 收缩加权）--------------
  // 严格在 2019–2024（150 只港股通高流动性标的）上筛选全正正交纯技术因子，
  // 2025–2026 锁定样本外测试：做多 Sharpe +1.79（5日）/ +2.13（10日缓冲），
  // 最大回撤由旧版 -19.4% 降至 -10.2% / -5.3%。全部 7 项浏览器实时计算，零快照滞后。
  var W_TECH_CORE = {
    "Mom — 52W High Proximity":               0.19193,
    "Trend — MA structure (multi-MA)":        0.17907,
    "VP — Close Location Value (20D)":        0.15953,
    "Vol — Low Volatility (60D)":             0.15027,
    "Mom — Risk-Adj Momentum (60D, skip 5D)": 0.13917,
    "Breakout — Keltner (20,2ATR)":           0.10092,
    "Rev — Short-Term Reversal (5D)":         0.07910
  };

  // ---- 新模型（41 因子：19技术 + 5量价 + 5横截面 + 12基本面）权重 --------------
  // 与 panel/weights_v2.json 逐项同步（含负权重方向对齐，权重绝对值和=1.000）
  var W_V2 = {
    "Trend — MA structure (multi-MA)": 0.02077,
    "Trend — MA20/60 cross regime": 0.01784,
    "Momentum — MACD (12/26/9)": 0.02179,
    "Trend — ADX/DMI (14)": 0.01785,
    "Mean-rev — Bollinger %B (20,2)": 0.01252,
    "Breakout — Keltner (20,2ATR)": 0.02614,
    "Breakout — Donchian 20D": 0.02445,
    "Volume — OBV trend": 0.02117,
    "Volume — MFI (14)": 0.01321,
    "Momentum — RSI 14 (mean-rev)": 0.01371,
    "Momentum — RSI 14 (trend-regime)": 0.02194,
    "Momentum — Stochastic (14,3)": 0.00713,
    "Momentum — Williams %R (14)": 0.00721,
    "Vol regime — ATR squeeze breakout": 0.02407,
    "Trend — Ichimoku (9/26/52)": 0.01963,
    "Trend — Aroon (25)": 0.01869,
    "Momentum — CCI (20)": 0.01047,
    "Rel. strength vs HSTECH (20D)": 0.02374,
    "Volume — Up/Down volume ratio": 0.02096
  };

  var CAT_ORDER = ["趋势", "动量", "均值回归", "突破", "量能", "波动率", "相对强弱", "量价", "横截面", "基本面"];

  // ---- 离线横截面/量价/基本面因子（41 因子模型中的 22 项离线因子）-------------
  // 与 panel/weights_v2.json 逐项同步；因子分来自 scores.json f_detail，显示标「快照」。
  var W_OFF = {
    "VP — Volume surge (20D)": { w: 0.01596, cat: "量价", cn: "量价 — 放量强度（20日）" },
    "VP — Price-volume divergence (20D)": { w: -0.00437, cat: "量价", cn: "量价 — 量价背离（20日）" },
    "VP — Turnover stability (60D)": { w: 0.01917, cat: "量价", cn: "量价 — 换手稳定性（60日）" },
    "VP — Close location value (20D)": { w: 0.03317, cat: "量价", cn: "量价 — 收盘位置（20日）" },
    "VP — Amihud illiquidity (20D)": { w: 0.07724, cat: "量价", cn: "量价 — Amihud 非流动性（20日）" },
    "CS — Size factor (cap percentile)": { w: -0.02437, cat: "横截面", cn: "横截面 — 市值因子（小市值偏好）" },
    "CS — Sector momentum (20D)": { w: 0.02506, cat: "横截面", cn: "横截面 — 板块动量（20日）" },
    "CS — Style rotation momentum": { w: 0.01593, cat: "横截面", cn: "横截面 — 风格轮动动量" },
    "CS — Style rotation volatility": { w: 0.02267, cat: "横截面", cn: "横截面 — 风格轮动波动" },
    "CS — Cross-sectional momentum rank": { w: 0.01877, cat: "横截面", cn: "横截面 — 横截面动量排名" },
    "基本面·ROE平均": { w: 0.03155, cat: "基本面", cn: "基本面 — ROE 平均" },
    "基本面·ROE年化": { w: 0.03204, cat: "基本面", cn: "基本面 — ROE 年化" },
    "基本面·毛利率": { w: 0.01821, cat: "基本面", cn: "基本面 — 毛利率" },
    "基本面·净利率": { w: 0.04572, cat: "基本面", cn: "基本面 — 净利率" },
    "基本面·营收同比": { w: 0.00535, cat: "基本面", cn: "基本面 — 营收同比" },
    "基本面·归母净利同比": { w: 0.01355, cat: "基本面", cn: "基本面 — 归母净利同比" },
    "基本面·经营现金流/营收": { w: 0.06171, cat: "基本面", cn: "基本面 — 经营现金流/营收" },
    "基本面·资产负债率": { w: 0.01870, cat: "基本面", cn: "基本面 — 资产负债率" },
    "基本面·EPS_TTM": { w: 0.04106, cat: "基本面", cn: "基本面 — EPS (TTM)" },
    "基本面·每股净资产": { w: 0.07639, cat: "基本面", cn: "基本面 — 每股净资产" },
    "基本面·BP_pointintime": { w: 0.02742, cat: "基本面", cn: "基本面 — 账面市值比 BP" },
    "基本面·EP_pointintime": { w: 0.02829, cat: "基本面", cn: "基本面 — 盈利收益率 EP" }
  };

  // ---- 统一 5 档结论阈值（realtime / rank / build_scores 共用，杜绝跨页结论不一致）----
  function stateOfScore(v) {
    if (!NUM(v)) return "中性";
    if (v >= 0.25) return "多头";
    if (v > 0.08) return "偏多";
    if (v >= -0.08) return "中性";
    if (v > -0.25) return "偏空";
    return "空头";
  }

  // ---- 执行假设（与离线管线完全一致）--------------------------------------
  var EXEC = {
    fill: "t+1 VWAP proxy (H+L+C)/3",
    cost_bp: 8,
    long_band: 0.0,
    ls_band: 0.10,
    eq_window: "trailing 3 years"
  };

  var IS_START = "2019-01-01", IS_END = "2024-12-31", HOLD_START = "2025-01-01";

  // ---------------------------------------------------------------- utilities
  var nan = NaN;
  function NUM(x) { return typeof x === "number" && isFinite(x); }
  function rnd(x, d) {
    if (!NUM(x)) return null;
    var p = Math.pow(10, d === undefined ? 4 : d);
    return Math.round(x * p) / p;
  }
  function idxOfDate(dates, target) {          // first index with date >= target
    var lo = 0, hi = dates.length;
    while (lo < hi) { var m = (lo + hi) >> 1; if (dates[m] < target) lo = m + 1; else hi = m; }
    return lo;
  }
  function lastIdxOnOrBefore(dates, target) {  // last index with date <= target
    var lo = 0, hi = dates.length;
    while (lo < hi) { var m = (lo + hi) >> 1; if (dates[m] <= target) lo = m + 1; else hi = m; }
    return lo - 1;
  }

  // -------------------------------------------------------------- signal cache
  function scoreAll(o) {
    var cache = {}, names = [];
    for (var name in E.SIGNALS) {
      if (!Object.prototype.hasOwnProperty.call(E.SIGNALS, name)) continue;
      names.push(name);
      cache[name] = E.scoreSeries(o, E.SIGNALS[name][1]);
    }
    return { cache: cache, names: names };
  }

  function composite(cache, w) {
    var n = 0;
    for (var k in cache) if (cache[k].length > n) n = cache[k].length;
    var tot = new Array(n).fill(0), ws = new Array(n).fill(0);
    for (var name in w) {
      var wt = w[name];
      if (!NUM(wt) || wt === 0) continue;
      var aw = Math.abs(wt);
      var s = cache[name];
      for (var i = 0; i < n; i++) {
        var v = s ? s[i] : nan;
        if (NUM(v)) { tot[i] += v * wt; ws[i] += aw; }
      }
    }
    return tot.map(function (x, i) { return ws[i] > 0 ? x / ws[i] : nan; });
  }

  // ------------------------------------------------------------- percentile
  /** Percentile rank of the last value within its full history (0..100). */
  function pctileOfLast(arr) {
    var cur = arr[arr.length - 1];
    if (!NUM(cur)) return null;
    var less = 0, tot = 0;
    for (var i = 0; i < arr.length; i++) {
      var v = arr[i];
      if (!NUM(v)) continue;
      tot++;
      if (v < cur) less++;
    }
    return tot ? (less / tot) * 100 : null;
  }

  // ---------------------------------------------------------------- IC helper
  function icAll(o, df, comp, dates, from, to, h) {
    var a = idxOfDate(dates, from), b = lastIdxOnOrBefore(dates, to);
    if (a < 0 || b < 0 || b <= a) return null;
    var v = E.icOf(comp, df, a, b, h, o._bench);
    return NUM(v) ? v : null;
  }

  // ============================================================== main entry
  /**
   * @param {object} df     {index,open,high,low,close,volume,n}
   * @param {number[]} benchClose aligned HSTECH closes (same length as df)
   * @param {object} meta   {code,name,bars,from,to}
   * @param {object} v2info 可选：新模型评分序列 {dates:[...], series:{code:[...]}}
   */
  function analyse(df, benchClose, meta, v2info) {
    var o = E.prep(df, benchClose);
    var sa = scoreAll(o);
    var techComp = composite(sa.cache, W_TECH_CORE);
    var fallbackComp = techComp;

    var n = df.close.length, last = n - 1;
    var dates = df.index;

    // ---- 综合评分：优先用新模型(29因子)每日横截面评分，按日期对齐到个股日线 ----
    var comp = fallbackComp, v2Aligned = false;
    if (v2info && v2info.dates && v2info.series) {
      var arr = v2info.series[meta.code] || v2info.series[("00000" + meta.code).slice(-5)];
      if (arr) {
        var vmap = {};
        for (var vi = 0; vi < v2info.dates.length; vi++) {
          if (arr[vi] != null) vmap[v2info.dates[vi]] = arr[vi];
        }
        var aligned = new Array(n);
        var covered = 0;
        var lastValid = nan;
        for (var di = 0; di < n; di++) {
          var dv = vmap[dates[di]];
          if (dv != null) {
            aligned[di] = dv; covered++; lastValid = dv;
          } else {
            // 快照截止日之后可能还有更新的交易日：沿用最后一个有效评分，
            // 避免末位为 NaN 导致 comp=null（实时页渲染会崩）。
            aligned[di] = NUM(lastValid) ? lastValid : nan;
          }
        }
        // 需要足够覆盖度才用真评分（否则个股上市太晚/不在样本内）
        if (covered >= Math.min(120, n * 0.3)) {
          comp = aligned;
          v2Aligned = true;
        }
      }
    }

    // ---- date windows -----------------------------------------------------
    var lastDate = dates[last];
    var d1y = shiftYear(lastDate, -1);
    var yStart = idxOfDate(dates, d1y);

    var isA = idxOfDate(dates, IS_START), isB = lastIdxOnOrBefore(dates, IS_END);
    var hA = idxOfDate(dates, HOLD_START), hB = last;

    // ---- backtests --------------------------------------------------------
    function bt(a, b, mode, band) {
      if (b <= a) return null;
      var r = E.run(comp, df, a, b, mode, band, EXEC.cost_bp);
      if (!r) return null;
      var out = {};
      for (var k in r) out[k] = rnd(r[k], 2);
      return out;
    }

    var btLong = { IS: bt(isA, isB, "long", EXEC.long_band), HOLD: bt(hA, hB, "long", EXEC.long_band) };
    var btLS   = { IS: bt(isA, isB, "longshort", EXEC.ls_band), HOLD: bt(hA, hB, "longshort", EXEC.ls_band) };

    // ---- equity curves (trailing 3 years for the chart) -------------------
    var eA = Math.max(0, idxOfDate(dates, shiftYear(lastDate, -3)));
    var eq = equityCurves(o, df, comp, eA, last);

    // ---- IC ---------------------------------------------------------------
    var ic = { all: icAll(o, df, comp, dates, IS_START, lastDate, 5),
               is: icAll(o, df, comp, dates, IS_START, IS_END, 5),
               hold: icAll(o, df, comp, dates, HOLD_START, lastDate, 5) };

    // ---- YTD excess -------------------------------------------------------
    var ytd = ytdStats(o, df, comp, dates, last);

    // ---- indicator cards --------------------------------------------------
    // 1) 纯技术核心 7 因子实时分解（零快照滞后，始终按最新日线计算）
    var techCards = [];
    for (var tnm in W_TECH_CORE) {
      if (!Object.prototype.hasOwnProperty.call(W_TECH_CORE, tnm)) continue;
      var tw = W_TECH_CORE[tnm];
      var ts = sa.cache[tnm];
      var tsc = ts ? ts[last] : nan;
      var tcat = E.SIGNALS[tnm] ? E.SIGNALS[tnm][0] : "momentum";
      techCards.push({
        name: E.CN[tnm] || tnm, raw: tnm, cat: E.CAT_CN[tcat] || tcat,
        w: rnd(tw * 100, 2), wr: tw, src: "live",
        score: NUM(tsc) ? rnd(tsc, 3) : null,
        pctl: ts ? pctileOfLast(ts) : null,
        contrib: NUM(tsc) ? rnd(tsc * tw, 3) : null,
        state: !NUM(tsc) ? "—" : tsc > 0.15 ? "多" : tsc < -0.15 ? "空" : "中"
      });
    }
    techCards.sort(function (a, b) { return Math.abs(b.wr) - Math.abs(a.wr); });

    // 2) 全模型因子明细：v2Aligned 时展示 41 因子（19实时技术 + 22离线快照），否则展示 7 核心纯技术
    var W_USE = v2Aligned ? W_V2 : W_TECH_CORE;
    var cards = [];
    for (var i = 0; i < sa.names.length; i++) {
      var nm = sa.names[i];
      if (!Object.prototype.hasOwnProperty.call(W_USE, nm)) continue;
      var wtVal = W_USE[nm] || 0;
      var s = sa.cache[nm];
      var sc = s[last];
      var catRaw = E.SIGNALS[nm][0];
      cards.push({
        name: E.CN[nm] || nm,
        raw: nm,
        cat: E.CAT_CN[catRaw] || catRaw,
        w: rnd(wtVal * 100, 2),
        wr: wtVal,
        src: "live",
        score: NUM(sc) ? rnd(sc, 3) : null,
        pctl: pctileOfLast(s),
        contrib: NUM(sc) ? rnd(sc * wtVal, 3) : null,
        state: !NUM(sc) ? "—" : sc > 0.15 ? "多" : sc < -0.15 ? "空" : "中"
      });
    }
    // 离线量价/横截面/基本面因子（41 因子模型中的 22 项离线因子，与 weights_v2.json 同步）
    var fdetail = v2info && v2info.detail ? (v2info.detail[meta.code] || v2info.detail[("00000" + meta.code).slice(-5)]) : null;
    if (v2Aligned) {
      for (var onm in W_OFF) {
        if (!Object.prototype.hasOwnProperty.call(W_OFF, onm)) continue;
        var om = W_OFF[onm];
        var osv = fdetail ? fdetail[onm] : null;
        // 离线量价 CLV 若快照未含明细，直接用实时计算值补齐
        var isLiveFallback = (osv == null && onm === "VP — Close location value (20D)" && sa.cache["VP — Close Location Value (20D)"]);
        if (isLiveFallback) osv = sa.cache["VP — Close Location Value (20D)"][last];
        cards.push({
          name: om.cn, raw: onm, cat: om.cat,
          w: rnd(om.w * 100, 2), wr: om.w, src: isLiveFallback ? "live" : "snap",
          score: NUM(osv) ? rnd(osv, 3) : null,
          pctl: null,
          contrib: NUM(osv) ? rnd(osv * om.w, 3) : null,
          state: !NUM(osv) ? "—" : (osv * (om.w < 0 ? -1 : 1)) > 0.15 ? "多" : (osv * (om.w < 0 ? -1 : 1)) < -0.15 ? "空" : "中"
        });
      }
    }
    cards.sort(function (a, b) { return Math.abs(b.wr) - Math.abs(a.wr); });

    var compNow = comp[last];
    var compP = pctileOfLast(comp);
    var techNow = techComp[last];
    var techP = pctileOfLast(techComp);

    // ---- state（统一 5 档结论阈值）-----------------------------------------
    var st = stateOfScore(compNow);
    var techSt = stateOfScore(techNow);

    // ---- chips ------------------------------------------------------------
    var chip = E.chipStructure(df, 500, 48);

    // ---- single values ----------------------------------------------------
    var s = {
      Close: o.Close[last], High: o.High[last], Low: o.Low[last],
      Open: o.Open[last], Volume: o.Volume[last]
    };
    var prevClose = last > 0 ? o.Close[last - 1] : nan;

    var yr1 = { hi: -Infinity, hiD: null, lo: Infinity, loD: null };
    for (var j = yStart; j <= last; j++) {
      if (o.High[j] > yr1.hi) { yr1.hi = o.High[j]; yr1.hiD = dates[j]; }
      if (o.Low[j] < yr1.lo)  { yr1.lo = o.Low[j];  yr1.loD = dates[j]; }
    }
    var ath = -Infinity, athD = null;
    for (var g = 0; g <= last; g++) if (o.High[g] > ath) { ath = o.High[g]; athD = dates[g]; }

    function retOver(k) {
      if (last - k < 0) return null;
      var base = o.Close[last - k];
      return NUM(base) && base !== 0 ? rnd((s.Close / base - 1) * 100, 1) : null;
    }
    function retYTD() {
      // last close of the previous calendar year
      var yrs = +lastDate.slice(0, 4);
      var cut = (yrs - 1) + "-12-31";
      var k = lastIdxOnOrBefore(dates, cut);
      if (k < 0) return null;
      return NUM(o.Close[k]) && o.Close[k] !== 0 ? rnd((s.Close / o.Close[k] - 1) * 100, 1) : null;
    }

    var maDist = function (p) {
      var m = o["ma" + p][last];
      return NUM(m) && m !== 0 ? rnd((s.Close / m - 1) * 100, 1) : null;
    };

    var obvStd = stdOfRange(o.obv, Math.max(0, last - 59), last);
    var obvMa30 = o.obv_ma30 ? o.obv_ma30[last] : nan;
    var obvZ = NUM(o.obv[last]) && NUM(obvMa30) && obvStd ? (o.obv[last] - obvMa30) / obvStd : null;

    // ---- levels -----------------------------------------------------------
    var ATR = o.atr14[last];
    var levels = {
      pivot: rnd((o.High[last] + o.Low[last] + o.Close[last]) / 3, 3),
      r1: null, s1: null, r2: null, s2: null,
      don_hi20: o.don_hi20 ? rnd(o.don_hi20[last], 3) : null,
      don_lo20: o.don_lo20 ? rnd(o.don_lo20[last], 3) : null,
      don_hi55: o.don_hi55 ? rnd(o.don_hi55[last], 3) : null,
      don_lo55: o.don_lo55 ? rnd(o.don_lo55[last], 3) : null,
      cloud_a: o.cloud_a ? rnd(o.cloud_a[last], 3) : null,
      cloud_b: o.cloud_b ? rnd(o.cloud_b[last], 3) : null,
      bb_up: rnd(o.bb_up[last], 3), bb_lo: rnd(o.bb_lo[last], 3)
    };
    var P = levels.pivot;
    if (NUM(P) && NUM(ATR)) {
      levels.r1 = rnd(P + 1.0 * ATR, 3); levels.s1 = rnd(P - 1.0 * ATR, 3);
      levels.r2 = rnd(P + 2.0 * ATR, 3); levels.s2 = rnd(P - 2.0 * ATR, 3);
    }

    // ---- relative performance --------------------------------------------
    var rel = [];
    [["1W", 5], ["1M", 21], ["3M", 63], ["6M", 126]].forEach(function (p) {
      var k = p[1];
      if (last - k < 0) return;
      var sc0 = o.Close[last - k], b0 = o._bench[last - k], b1 = o._bench[last];
      if (!NUM(sc0) || !NUM(b0) || !NUM(b1) || b0 === 0 || sc0 === 0) return;
      var v = ((s.Close / sc0 - 1) - (b1 / b0 - 1)) * 100;
      rel.push({ p: p[0], v: rnd(v, 1) });
    });

    // ---- beta / corr ------------------------------------------------------
    var bc = { beta250: beta(o.Close, o._bench, last, 250), corr60: corr(o.Close, o._bench, last, 60) };

    var benchStart = o._bench[0], benchNow = o._bench[last];
    var benchRet = NUM(benchStart) && NUM(benchNow) && benchStart !== 0 ? rnd((benchNow / benchStart - 1) * 100, 1) : null;

    return {
      ticker: meta.code + ".HK",
      code: meta.code,
      name_cn: meta.name,
      bars: meta.bars,
      start: meta.from,
      last_date: lastDate,
      close: rnd(s.Close, 3),
      chg_pct: NUM(prevClose) && prevClose !== 0 ? rnd((s.Close / prevClose - 1) * 100, 2) : null,
      w52_high: rnd(yr1.hi, 3), w52_low: rnd(yr1.lo, 3),
      w52_high_date: yr1.hiD, w52_low_date: yr1.loD,
      ath: rnd(ath, 3), ath_date: athD,
      from_ath: rnd((s.Close / ath - 1) * 100, 1),
      from_52h: NUM(yr1.hi) ? rnd((s.Close / yr1.hi - 1) * 100, 1) : null,
      from_52l: NUM(yr1.lo) ? rnd((s.Close / yr1.lo - 1) * 100, 1) : null,
      rsi: rnd(o.rsi14[last], 1), atrp: rnd(o.atrp[last], 2), hv20: rnd(o.hv20[last], 1),
      macd_hist: rnd(o.macd_hist[last], 3), adx: rnd(o.adx[last], 1),
      pdi: rnd(o.pdi[last], 1), mdi: rnd(o.mdi[last], 1),
      vol_ratio: rnd(o.relvol ? o.relvol[last] : null, 2),
      mfi: rnd(o.mfi[last], 1), atr: rnd(o.atr14[last], 3),
      pctb: rnd(o.pctb[last], 2), stoch_k: rnd(o.stoch_k[last], 1),
      willr: rnd(o.willr[last], 1), cci: rnd(o.cci[last], 1),
      obv_z: rnd(obvZ, 2),
      ret_1W: retOver(5), ret_1M: retOver(21), ret_3M: retOver(63), ret_6M: retOver(126),
      ret_YTD: retYTD(),
      ma5: rnd(o.ma5[last], 3), ma5_dist: maDist(5),
      ma20: rnd(o.ma20[last], 3), ma20_dist: maDist(20),
      ma60: rnd(o.ma60[last], 3), ma60_dist: maDist(60),
      ma120: rnd(o.ma120[last], 3), ma120_dist: maDist(120),
      ma250: rnd(o.ma250[last], 3), ma250_dist: maDist(250),
      ma20_slope: rnd(o.ma20_slope[last], 2), ma60_slope: rnd(o.ma60_slope[last], 2),
      stack: o.ma_bull_stack[last] ? "bull" : o.ma_bear_stack[last] ? "bear" : "mixed",
      levels: levels,
      beta250: rnd(bc.beta250, 2), corr60: rnd(bc.corr60, 2),
      ret_total: rnd((s.Close / o.Close[0] - 1) * 100, 1),
      bench_HSTECH: benchRet,
      rel_perf: rel,
      comp: rnd(compNow, 4),
      comp_tech: rnd(techNow, 4),
      tech_pctile: techP === null ? null : rnd(techP, 0),
      tech_state: techSt,
      tech_cards: techCards,
      score_model: v2Aligned ? "v2" : "fallback",
      f_detail: v2info && v2info.detail ? v2info.detail[meta.code] : null,
      snap_asof: (v2info && v2info.asof) || null,
      model: (function () {
        var act = cards.filter(function (c) { return Math.abs(c.wr) > 0; });
        return { n_total: cards.length, n_active: act.length,
                 n_live: act.filter(function (c) { return c.src === "live"; }).length,
                 n_snap: act.filter(function (c) { return c.src === "snap"; }).length,
                 n_snap_missing: act.filter(function (c) { return c.src === "snap" && c.score == null; }).length };
      })(),
      comp_pctile: compP === null ? null : rnd(compP, 0),
      comp_20d_ago: last >= 20 ? rnd(comp[last - 20], 4) : null,
      comp_60d_ago: last >= 60 ? rnd(comp[last - 60], 4) : null,
      ic_all: rnd(ic.all, 4), ic_is: rnd(ic.is, 4), ic_hold: rnd(ic.hold, 4),
      ex_ytd_long: ytd.exLong, ytd_long: ytd.long, bh_ytd: ytd.bh,
      ex_ytd_ls: ytd.exLs, ytd_ls: ytd.ls,
      bt: btLong, btLS: btLS,
      eq_curve: eq,
      cards: cards,
      state: st,
      chart: chartSeries(o, comp, dates, Math.max(0, last - 520), last),
      chip: chip,
      _comp: comp, _o: o, _dates: dates
    };
  }

  // --------------------------------------------------------------- sub-helpers
  function shiftYear(dateStr, delta) {
    var y = +dateStr.slice(0, 4) + delta;
    var md = dateStr.slice(5);
    // clamp Feb-29
    if (md === "02-29" && !isLeap(y)) md = "02-28";
    return y + "-" + md;
  }
  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }

  function stdOfRange(a, i0, i1) {
    var m = 0, c = 0;
    for (var i = i0; i <= i1; i++) if (NUM(a[i])) { m += a[i]; c++; }
    if (c < 2) return null;
    m /= c;
    var ss = 0;
    for (var j = i0; j <= i1; j++) if (NUM(a[j])) ss += (a[j] - m) * (a[j] - m);
    return Math.sqrt(ss / (c - 1));
  }

  function beta(px, bm, last, win) {
    var i0 = Math.max(1, last - win + 1);
    var xs = [], ys = [];
    for (var i = i0; i <= last; i++) {
      if (!NUM(px[i]) || !NUM(px[i - 1]) || !NUM(bm[i]) || !NUM(bm[i - 1])) continue;
      if (px[i - 1] === 0 || bm[i - 1] === 0) continue;
      xs.push(px[i] / px[i - 1] - 1); ys.push(bm[i] / bm[i - 1] - 1);
    }
    if (xs.length < 20) return null;
    var mx = mean(xs), my = mean(ys), sxy = 0, sxx = 0;
    for (var k = 0; k < xs.length; k++) { sxy += (xs[k] - mx) * (ys[k] - my); sxx += (xs[k] - mx) * (xs[k] - mx); }
    return sxx ? sxy / sxx : null;
  }
  function corr(px, bm, last, win) {
    var i0 = Math.max(1, last - win + 1);
    var xs = [], ys = [];
    for (var i = i0; i <= last; i++) {
      if (!NUM(px[i]) || !NUM(px[i - 1]) || !NUM(bm[i]) || !NUM(bm[i - 1])) continue;
      if (px[i - 1] === 0 || bm[i - 1] === 0) continue;
      xs.push(px[i] / px[i - 1] - 1); ys.push(bm[i] / bm[i - 1] - 1);
    }
    if (xs.length < 20) return null;
    var mx = mean(xs), my = mean(ys), sxy = 0, sxx = 0, syy = 0;
    for (var k = 0; k < xs.length; k++) {
      var a = xs[k] - mx, b = ys[k] - my; sxy += a * b; sxx += a * a; syy += b * b;
    }
    return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
  }
  function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s / a.length; }

  // ---- equity curves -------------------------------------------------------
  function equityCurves(o, df, comp, a, b) {
    if (b <= a) return null;
    var rL = E.run(comp, df, a, b, "long", 0.0, EXEC.cost_bp);
    var rS = E.run(comp, df, a, b, "longshort", EXEC.ls_band, EXEC.cost_bp);
    // rebuild daily paths (E.run returns scalars only, so recompute here)
    var path = buildPaths(comp, df, a, b);
    return {
      d: o.index.slice(a, b + 1),
      s: path.long,
      ls: path.ls,
      b: path.bh,
      span: rL ? o.index[a] + "~" + o.index[b] : null
    };
  }

  function buildPaths(comp, df, a, b) {
    var n = df.close.length, vw = E.vwapProxy(df);
    var px = vw.map(function (x, i) { return i + 1 < n ? vw[i + 1] : nan; });
    function posOf(mode, band) {
      var p = new Array(n).fill(0);
      for (var i = 0; i < n; i++) {
        var c = comp[i];
        if (!NUM(c)) continue;
        if (c > band) p[i] = 1;
        else if (mode === "longshort" && c < -band) p[i] = -1;
      }
      return p;
    }
    function pathFrom(pos) {
      var held = pos.map(function (p, i) { return i > 0 ? pos[i - 1] : 0; });
      var eq = 1, out = [];
      for (var i = a; i <= b; i++) {
        var x = px[i], y = px[i + 1];
        var fwd = NUM(x) && NUM(y) && x !== 0 ? y / x - 1 : 0;
        var turn = i > 0 ? Math.abs(held[i] - held[i - 1]) : Math.abs(held[i]);
        eq *= 1 + held[i] * fwd - turn * (EXEC.cost_bp / 1e4);
        out.push(+eq.toFixed(4));
      }
      return out;
    }
    var bh = [], beq = 1, first = true;
    for (var i = a; i <= b; i++) {
      if (first) { bh.push(1); first = false; continue; }
      var x = px[i], y = px[i + 1];
      var r = NUM(x) && NUM(y) && x !== 0 ? y / x - 1 : 0;
      beq *= 1 + r; bh.push(+beq.toFixed(4));
    }
    return { long: pathFrom(posOf("long", 0.0)), ls: pathFrom(posOf("longshort", EXEC.ls_band)), bh: bh };
  }

  // ---- YTD stats -----------------------------------------------------------
  function ytdStats(o, df, comp, dates, last) {
    var lastDate = dates[last];
    var yrs = +lastDate.slice(0, 4);
    var yStartDate = yrs + "-01-01";
    var a = idxOfDate(dates, yStartDate), b = last;
    if (b <= a) return { long: null, ls: null, bh: null, exLong: null, exLs: null };
    var rL = E.run(comp, df, a, b, "long", 0.0, EXEC.cost_bp);
    var rS = E.run(comp, df, a, b, "longshort", EXEC.ls_band, EXEC.cost_bp);
    if (!rL) return { long: null, ls: null, bh: null, exLong: null, exLs: null };
    var longR = rnd((rL.CAGR || 0), 2);  // short window: report cumulative-equivalent via curve below
    // use actual cumulative return over the window instead of CAGR
    var p = buildPaths(comp, df, a, b);
    var cumLong = (p.long[p.long.length - 1] - 1) * 100;
    var cumLs = (p.ls[p.ls.length - 1] - 1) * 100;
    var cumBh = (p.bh[p.bh.length - 1] - 1) * 100;
    return {
      long: rnd(cumLong, 2), ls: rnd(cumLs, 2), bh: rnd(cumBh, 2),
      exLong: rnd(cumLong - cumBh, 2), exLs: rnd(cumLs - cumBh, 2)
    };
  }

  // ---- chart series --------------------------------------------------------
  function chartSeries(o, comp, dates, a, b) {
    var pick = function (arr) { return arr.slice(a, b + 1).map(function (x) { return NUM(x) ? +x.toFixed(4) : null; }); };
    return {
      d: dates.slice(a, b + 1),
      o: pick(o.Open), h: pick(o.High), l: pick(o.Low), c: pick(o.Close),
      ma20: pick(o.ma20), ma60: pick(o.ma60), ma250: pick(o.ma250),
      vol: pick(o.Volume), rsi: pick(o.rsi14), hist: pick(o.macd_hist),
      comp: pick(comp)
    };
  }

  root.LiveAnalyze = { analyse: analyse, W_AI: W_AI, W_V2: W_V2, W_OFF: W_OFF, W_TECH_CORE: W_TECH_CORE,
                       stateOfScore: stateOfScore, EXEC: EXEC, CAT_ORDER: CAT_ORDER,
                       IS_START: IS_START, IS_END: IS_END, HOLD_START: HOLD_START };
})(typeof window !== "undefined" ? window : this);
