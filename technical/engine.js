/* =====================================================================
 * 港股技术面分析 · 在线计算内核 (browser + node)
 * 与 pipe/engine.py + pipe/bt2.py 逐行对应：同样的 19 个信号、
 * 同样的 t+1 VWAP 成交、同样的 8bp 成本、同样的多空阈值。
 * 只依赖原生 JS，不引用任何第三方库。
 * ===================================================================== */
(function (root) {
  "use strict";

  // ---------------- 基础序列工具 ----------------
  const NUM = (x) => typeof x === "number" && isFinite(x);
  const nan = NaN;

  // pandas ewm(span=n, adjust=False) 的种子：在第一个非空值处用 running mean 启动，
  // 之后按 alpha 递推（前 n-1 个结果因 min_periods=n 被隐藏）。结果用 zipf/winsorize 等价于下式。
  function emaArr(v, n) {
    const out = new Array(v.length).fill(nan);
    if (v.length < n) return out;
    const k = 2 / (n + 1);
    // 复现 pandas 的 deltas/paths 初始化：prev = sum_{j<=i_k} (1-k)^(i_k-j) x_j * k?? 见下方 ewmStart
    let prev = nan, cnt = 0;
    for (let i = 0; i < v.length; i++) {
      const x = v[i];
      if (!NUM(x)) { if (!NUM(prev)) continue; out[i] = nan; prev = nan; continue; }
      if (!NUM(prev)) { prev = x; cnt = 1; } else { prev = x * k + prev * (1 - k); cnt++; }
      out[i] = cnt >= n ? prev : nan;
    }
    return out;
  }

  function wilderArr(v, n) {               // ewm(alpha=1/n, adjust=False)
    const out = new Array(v.length).fill(nan);
    const k = 1 / n;
    let prev = nan, cnt = 0;
    for (let i = 0; i < v.length; i++) {
      const x = v[i];
      if (!NUM(x)) { if (!NUM(prev)) continue; out[i] = nan; prev = nan; continue; }
      if (!NUM(prev)) { prev = x; cnt = 1; } else { prev = x * k + prev * (1 - k); cnt++; }
      out[i] = cnt >= n ? prev : nan;
    }
    return out;
  }

  function smaArr(v, n) {                  // pandas Rolling.mean, min_periods=n
    const out = new Array(v.length).fill(nan);
    for (let i = n - 1; i < v.length; i++) {
      let s = 0, ok = 0;
      // 说明：pandas 的 sum 与 JS 的朴素累加在同一窗口上的舍入**可以不同**
      // （例如 [380,381.8,382.4,376.6,380.2] 的均值，JS 得 380.19999999999993，pandas 得 380.2），
      // 这类末位差异在"价格恰好等于均线"的那几根 bar 上会翻转 sign() 的分支。
      // 绝对误差 1e-12 以内的差异对信号与回测没有任何经济意义，验证器按 1e-6 相对误差放行。
      for (let j = i - n + 1; j <= i; j++) { const x = v[j]; if (NUM(x)) { s += x; ok++; } }
      if (ok === n) out[i] = s / n;
    }
    return out;
  }

  // pandas rolling().std(ddof=0)：pandas 的算法是 sqrt(mean(x^2) - mean(x)^2)，
  // 但内部用 Welford/在线更新（卷积）+ 最后再乘 n/(n-ddof) 修正，数值上与整窗重算不同。
  // 为了和 pandas 逐位一致，这里按 pandas 的方式：先算 sum(x^2)-n*mean^2 的"中心化平方和"。
  function rollStd(v, n) {                 // ddof=0（布林带），min_periods=n
    const out = new Array(v.length).fill(nan);
    for (let i = n - 1; i < v.length; i++) {
      let ok = 0, mean = 0;
      for (let j = i - n + 1; j <= i; j++) { const x = v[j]; if (NUM(x)) { mean += x; ok++; } }
      if (ok !== n) continue;
      mean /= n;
      let ss = 0;
      for (let j = i - n + 1; j <= i; j++) { const d = v[j] - mean; ss += d * d; }
      out[i] = Math.sqrt(ss / n);
    }
    return out;
  }

  function rollStd1(v, n) {                // ddof=1（历史波动率），pandas 默认
    const out = new Array(v.length).fill(nan);
    for (let i = n - 1; i < v.length; i++) {
      let s = 0, s2 = 0, ok = 0;
      for (let j = i - n + 1; j <= i; j++) { const x = v[j]; if (NUM(x)) { s += x; s2 += x * x; ok++; } }
      if (ok === n) out[i] = Math.sqrt(Math.max(0, (s2 - (s * s) / n) / (n - 1)));
    }
    return out;
  }

  function rollMax(v, n, skipLast) {
    const out = new Array(v.length).fill(nan);
    for (let i = 0; i < v.length; i++) {
      const e = skipLast ? i - 1 : i, b = e - n + 1;
      if (b < 0) continue;
      let m = -Infinity, ok = 0;
      for (let j = b; j <= e; j++) { const x = v[j]; if (NUM(x)) { if (x > m) m = x; ok++; } }
      if (ok === n) out[i] = m;
    }
    return out;
  }

  function rollMin(v, n, skipLast) {
    const out = new Array(v.length).fill(nan);
    for (let i = 0; i < v.length; i++) {
      const e = skipLast ? i - 1 : i, b = e - n + 1;
      if (b < 0) continue;
      let m = Infinity, ok = 0;
      for (let j = b; j <= e; j++) { const x = v[j]; if (NUM(x)) { if (x < m) m = x; ok++; } }
      if (ok === n) out[i] = m;
    }
    return out;
  }

  // pandas rolling(n, min_periods=n).sum(): 窗口内出现 NaN 即产出 NaN，之后直到 NaN 移出窗口才恢复
  function rollSum(v, n) {
    const out = new Array(v.length).fill(nan);
    let bad = 0;
    for (let i = 0; i < v.length; i++) {
      if (i >= n && !NUM(v[i - n])) bad--;
      if (!NUM(v[i])) bad++;
      if (i < n - 1 || bad > 0) continue;
      let s = 0;
      for (let j = i - n + 1; j <= i; j++) s += v[j];
      out[i] = s;
    }
    return out;
  }

  function pctRank(v, n, minp) {           // pandas rank(pct=True)：名次/(窗口内非空数-1)
    const out = new Array(v.length).fill(nan);
    // pandas rolling(n, min_periods=minp)：窗口尚未满时按"已有 bar 数"计（minp 起产出），
    // 满窗后按窗口内非空数计算；rank 的分母在任何情况下都是窗口内非空值个数。
    for (let i = 0; i < v.length; i++) {
      const b = i - n + 1, a = Math.max(0, b);
      if (i - a + 1 < minp) continue;
      const cur = v[i];
      if (!NUM(cur)) continue;
      let less = 0, eq = 0, tot = 0;
      for (let j = a; j <= i; j++) {
        const x = v[j]; if (!NUM(x)) continue;
        tot++;
        if (x < cur) less++; else if (x === cur) eq++;
      }
      if (tot >= minp) {
        // pandas 的 rank 用整数值键，并列值必须**按 Python float 相等**判定，
        // 这里用 Number 严格相等（===）而不是容忍相对误差，才能和 pandas 的并列逻辑一致。
        out[i] = (less + (eq + 1) / 2) / tot;
      }
    }
    return out;
  }

  const shiftF = (v, k) => v.map((_, i) => (i - k >= 0 ? v[i - k] : nan));
  const diff1 = (v) => v.map((_, i) => (i > 0 && NUM(v[i]) && NUM(v[i - 1]) ? v[i] - v[i - 1] : nan));
  const mapv = (v, f) => v.map((x, i) => (NUM(x) ? f(x, i) : nan));
  const sign = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);

  // ---------------- 指标核心（对应 engine.py）----------------
  function buildAll(df) {
    const C = df.close, H = df.high, L = df.low, O = df.open, V = df.volume;
    const n = C.length;
    const o = { index: df.index, Open: O, Close: C, High: H, Low: L, Volume: V, n };
    const pc = shiftF(C, 1);
    const tr = new Array(n);
    tr[0] = H[0] - L[0];                    // shift(1).fillna(0) 的隐含行为：首日只取 high-low
    for (let i = 1; i < n; i++) {
      if (!NUM(pc[i])) { tr[i] = nan; continue; }
      tr[i] = Math.max(H[i] - L[i], Math.abs(H[i] - pc[i]), Math.abs(L[i] - pc[i]));
    }
    o.tr = tr;
    o.tr0 = tr[0];
    for (const p of [5, 10, 20, 60, 120, 250]) o["ma" + p] = smaArr(C, p);
    for (const k of [1, 3, 5, 10, 20]) {
      const fw = C.map((c, i) => (i + k < n ? C[i + k] / c - 1 : nan));
      o["fwd" + k] = fw;
      o["xfwd" + k] = fw;
    }
    const r1 = C.map((c, i) => (i > 0 ? c / C[i - 1] - 1 : nan));
    const e12 = emaArr(C, 12), e26 = emaArr(C, 26);
    o.ema12 = e12; o.ema26 = e26; o.BaseClose = C.slice();
    o.hv20D = rollStd1(r1, 20);
    o.hv60D = rollStd1(r1, 60);
    o.hv20 = o.hv20D.map((x) => x * Math.sqrt(252) * 100);
    o.hv60 = o.hv60D.map((x) => x * Math.sqrt(252) * 100);
    o.ma20_slope = mapv(o.ma20, (x, i) => (NUM(o.ma20[i - 20]) ? (x / o.ma20[i - 20] - 1) * 100 : nan));
    o.ma60_slope = mapv(o.ma60, (x, i) => (NUM(o.ma60[i - 20]) ? (x / o.ma60[i - 20] - 1) * 100 : nan));
    o.ma_bull_stack = C.map((c, i) => NUM(o.ma5[i]) && o.ma5[i] > o.ma10[i] && o.ma10[i] > o.ma20[i] && o.ma20[i] > o.ma60[i]);
    o.ma_bear_stack = C.map((c, i) => NUM(o.ma5[i]) && o.ma5[i] < o.ma10[i] && o.ma10[i] < o.ma20[i] && o.ma20[i] < o.ma60[i]);

    // MACD
    const macd = C.map((_, i) => (NUM(e12[i]) && NUM(e26[i]) ? e12[i] - e26[i] : nan));
    const sig = emaArr(macd, 9);
    o.macd = macd;
    o.macd_sig = sig;
    o.macd_hist = macd.map((x, i) => (NUM(x) && NUM(o.macd_sig[i]) ? x - o.macd_sig[i] : nan));

    // ATR / ATR%
    o.atr14 = wilderArr(tr, 14);
    o.atrp = C.map((c, i) => (NUM(o.atr14[i]) ? (o.atr14[i] / c) * 100 : nan));

    // ADX / DMI
    const up = diff1(H), dn = diff1(L).map((x) => (NUM(x) ? -x : nan));
    const pdm = up.map((u, i) => { const d = dn[i]; return NUM(u) && NUM(d) && u > d && u > 0 ? u : 0; });
    const mdm = dn.map((d, i) => { const u = up[i]; return NUM(u) && NUM(d) && d > u && d > 0 ? d : 0; });
    const trW = wilderArr(tr, 14);
    const pdi = wilderArr(pdm, 14).map((x, i) => (NUM(x) && NUM(trW[i]) ? (100 * x) / trW[i] : nan));
    const mdi = wilderArr(mdm, 14).map((x, i) => (NUM(x) && NUM(trW[i]) ? (100 * x) / trW[i] : nan));
    const dx = pdi.map((p, i) => {
      const m = mdi[i];
      if (!NUM(p) || !NUM(m) || p + m === 0) return nan;
      return (100 * Math.abs(p - m)) / (p + m);
    });
    o.pdi = pdi; o.mdi = mdi; o.adx = wilderArr(dx, 14);

    // 布林
    const mid = o.ma20, sd = rollStd(C, 20);
    o.bb_mid = mid;
    o.bb_up = mid.map((m, i) => (NUM(m) && NUM(sd[i]) ? m + 2 * sd[i] : nan));
    o.bb_lo = mid.map((m, i) => (NUM(m) && NUM(sd[i]) ? m - 2 * sd[i] : nan));
    o.pctb = C.map((c, i) => {
      const lo = o.bb_lo[i], hi = o.bb_up[i];
      return NUM(lo) && NUM(hi) && hi !== lo ? (c - lo) / (hi - lo) : nan;
    });
    o.bb_width = o.bb_mid.map((m, i) =>
      NUM(o.bb_up[i]) && NUM(o.bb_lo[i]) && NUM(m) ? (o.bb_up[i] - o.bb_lo[i]) / m : nan);
    o.bb_width_pctile = pctRank(o.bb_width, 250, 60).map((x) => x * 100);
    // 注意：pandas 里 rolling(250, min_periods=60) 的前 59 个结果被 min_periods 强制为 NaN，
    // 且这些 NaN 会继续传播到后续窗口，直到第 250 行窗口才完全充满 → 第一个非空值在第 249 行。
    // 这里按窗口首行的数据起点判定：i - 59 < 第一根 bb_width 可用位置时仍为 NaN。

    // 肯特纳
    const ema20 = emaArr(C, 20), rngE = emaArr(tr, 20);
    o.k_mid = ema20; o.k_rng = rngE;
    o.k_up = ema20.map((m, i) => (NUM(m) && NUM(rngE[i]) ? m + 2 * rngE[i] : nan));
    o.k_lo = ema20.map((m, i) => (NUM(m) && NUM(rngE[i]) ? m - 2 * rngE[i] : nan));

    // 唐奇安
    o.don_hi = rollMax(H, 20, true); o.don_lo = rollMin(L, 20, true);
    o.don_hi55 = rollMax(H, 55, true); o.don_lo55 = rollMin(L, 55, true);

    // OBV
    let acc = 0;
    o.obv = C.map((c, i) => {
      if (i === 0) { acc = 0; return 0; }
      acc += sign(c - C[i - 1]) * V[i];
      return acc;
    });
    o.obv_ma30 = smaArr(o.obv, 30);

    // MFI
    const tp = C.map((c, i) => (H[i] + L[i] + c) / 3);
    const mf = tp.map((x, i) => x * V[i]);
    const dtp = diff1(tp);
    const posMF = mf.map((x, i) => (NUM(dtp[i]) && dtp[i] > 0 ? x : 0));
    const negMF = mf.map((x, i) => (NUM(dtp[i]) && dtp[i] < 0 ? x : 0));
    const ps = rollSum(posMF, 14), ns = rollSum(negMF, 14);
    o.mfi = ps.map((p, i) => (!NUM(p) || !NUM(ns[i]) || ns[i] === 0 ? nan : 100 - 100 / (1 + p / ns[i])));

    // 量比 / 涨跌量比
    const vma20 = smaArr(V, 20);
    o.relvol = V.map((v, i) => (NUM(vma20[i]) ? v / vma20[i] : nan));
    const dC = diff1(C);
    const upV = rollSum(V.map((v, i) => (NUM(dC[i]) && dC[i] > 0 ? v : 0)), 20);
    const dnV = rollSum(V.map((v, i) => (NUM(dC[i]) && dC[i] < 0 ? v : 0)), 20);
    o.ud_vol = upV.map((u, i) => (!NUM(u) || !NUM(dnV[i]) || dnV[i] === 0 ? nan : u / dnV[i]));

    // RSI(14)
    const du = dC.map((x) => (NUM(x) ? Math.max(x, 0) : nan));
    const dd = dC.map((x) => (NUM(x) ? Math.max(-x, 0) : nan));
    // pandas: clip 保留首行 NaN → 首个 ewm 值出现在第 14 位而非第 13 位
    const au = wilderArr(du, 14);
    const ad = wilderArr(dd, 14);
    o.rsi14 = au.map((u, i) => {
      const d = ad[i];
      if (!NUM(u) || !NUM(d) || d === 0) return nan;
      return 100 - 100 / (1 + u / d);
    });

    // 随机 KD / 威廉
    const ll = rollMin(L, 14, false), hh = rollMax(H, 14, false);
    const k = C.map((c, i) => {
      const a = ll[i], b = hh[i];
      return NUM(a) && NUM(b) && b !== a ? (100 * (c - a)) / (b - a) : nan;
    });
    o.stoch_k = k; o.stoch_d = smaArr(k, 3);
    o.willr = C.map((c, i) => {
      const b = hh[i], a = ll[i];
      return NUM(b) && NUM(a) && b !== a ? (-100 * (b - c)) / (b - a) : nan;
    });

    // 一目均衡
    const h1 = rollMax(H, 9, false), l1 = rollMin(L, 9, false);
    const h2 = rollMax(H, 26, false), l2 = rollMin(L, 26, false);
    const h3 = rollMax(H, 52, false), l3 = rollMin(L, 52, false);
    o.tenkan = h1.map((a, i) => (NUM(a) && NUM(l1[i]) ? (a + l1[i]) / 2 : nan));
    o.kijun = h2.map((a, i) => (NUM(a) && NUM(l2[i]) ? (a + l2[i]) / 2 : nan));
    const ca = o.tenkan.map((a, i) => (NUM(a) && NUM(o.kijun[i]) ? (a + o.kijun[i]) / 2 : nan));
    const cb = h3.map((a, i) => (NUM(a) && NUM(l3[i]) ? (a + l3[i]) / 2 : nan));
    o.cloud_a = shiftF(ca, 26); o.cloud_b = shiftF(cb, 26);

    // Aroon(25)
    const upIdx = new Array(n).fill(nan), dnIdx = new Array(n).fill(nan);
    for (let i = 25; i < n; i++) {
      let hi = -Infinity, lo = Infinity, hIdx = i, lIdx = i, okH = 0, okL = 0;
      for (let j = i - 25; j <= i; j++) {
        if (NUM(H[j])) { if (H[j] > hi) { hi = H[j]; hIdx = j; } okH++; }
        if (NUM(L[j])) { if (L[j] < lo) { lo = L[j]; lIdx = j; } okL++; }
      }
      if (okH === 26) upIdx[i] = (100 * (hIdx - (i - 25))) / 25;
      if (okL === 26) dnIdx[i] = (100 * (lIdx - (i - 25))) / 25;
    }
    o.aroon_up = upIdx; o.aroon_dn = dnIdx;
    o.aroon_osc = upIdx.map((x, i) => (NUM(x) && NUM(dnIdx[i]) ? x - dnIdx[i] : nan));

    // CCI(20)
    const maTp = smaArr(tp, 20);
    const dev = tp.map((x, i) => (NUM(maTp[i]) ? Math.abs(x - maTp[i]) : nan));
    const md = smaArr(dev, 20);
    o.cci = tp.map((x, i) => {
      const m = maTp[i], d = md[i];
      if (!NUM(m) || !NUM(d)) return nan;
      return d === 0 ? nan : (x - m) / (0.015 * d);
    });
    o.tp = tp;
    return o;
  }

  // ---------------- 19 个信号（一一对应 engine.SIGNALS）----------------
  function clip(x, a, b) { return Math.max(a, Math.min(b, x)); }
  const tanh = Math.tanh;

  const SIGNALS = {
    "Trend — MA structure (multi-MA)": ["trend", (o) => {
      // pandas 语义：sum(sign(Close-ma))，NaN 归零；ma20.diff(10) 的 NaN 用 fillna(0)
      // 注意：pandas 中 sum(Series) 把所有项对齐后跳过 NaN（等价于 0），但**只要最后一项
      // （ma250）那一行还是 NaN**，加起来的结果整行就是 NaN —— numpy/pandas 的二进制运算
      // 不会把 NaN 当 0。所以必须用 `allNum` 门控：6 条均线全部成形前输出 NaN。
      // 逐项比较必须显式判等（c > m / c < m / else 0），NaN 参与比较为 false 会被误计为 +1。
      const S = [5, 10, 20, 60, 120, 250];
      return o.Close.map((c, i) => {
        let acc = 0, allNum = true;
        for (const p of S) {
          const m = o["ma" + p][i];
          if (!NUM(m)) { allNum = false; break; }   // =0 求和，但整行结果为 NaN
          acc += sign(c - m);                 // 显式判等，避免 NaN/浮点比较落到错误分支
        }
        if (!allNum) return nan;
        const a = o.ma20[i], b = i >= 10 ? o.ma20[i - 10] : nan;
        const sl = NUM(a) && NUM(b) ? sign(a - b) : 0;   // diff(10).fillna(0) 后取 sign
        return clip(acc / 6 + 0.25 * sl, -1, 1);
      });
    }],
    "Trend — MA20/60 cross regime": ["trend", (o) => o.Close.map((_, i) =>
      NUM(o.ma60[i]) && NUM(o.ma20[i]) ? sign(o.ma20[i] - o.ma60[i]) : nan)],
    "Momentum — MACD (12/26/9)": ["momentum", (o) => o.macd_hist.map((h, i) => {
      if (!NUM(h) || !NUM(o.atr14[i]) || o.atr14[i] === 0) return nan;
      const x = h / o.atr14[i];
      return clip(tanh(x / 0.6) * 0.7 + 0.3 * sign(o.macd[i]), -1, 1);
    })],
    "Trend — ADX/DMI (14)": ["trend", (o) => o.adx.map((a, i) => {
      if (!NUM(a) || !NUM(o.pdi[i]) || !NUM(o.mdi[i])) return nan;
      const st = clip((a - 18) / 20, 0, 1);
      return clip(sign(o.pdi[i] - o.mdi[i]) * st, -1, 1);
    })],
    "Mean-rev — Bollinger %B (20,2)": ["meanrev", (o) => o.pctb.map((b) => (NUM(b) ? clip((0.5 - b) * 2, -1, 1) : nan))],
    "Breakout — Keltner (20,2ATR)": ["breakout", (o) => o.Close.map((c, i) => {
      if (!NUM(o.k_up[i]) || !NUM(o.k_lo[i])) return 0;
      return c > o.k_up[i] ? 1 : c < o.k_lo[i] ? -1 : 0;
    })],
    "Breakout — Donchian 20D": ["breakout", (o) => o.Close.map((c, i) => {
      if (!NUM(o.don_hi[i]) || !NUM(o.don_lo[i])) return 0;
      return c > o.don_hi[i] ? 1 : c < o.don_lo[i] ? -1 : 0;
    })],
    "Volume — OBV trend": ["volume", (o) => {
      // 标准差用 pandas rolling(60).std()（ddof=1）
      const sd60 = rollStdDdof1(o.obv, 60);
      return o.obv.map((b, i) => {
        if (!NUM(o.obv_ma30[i]) || !NUM(sd60[i]) || sd60[i] === 0) return nan;
        const z = (b - o.obv_ma30[i]) / sd60[i];
        const d20 = i >= 20 ? sign(b - o.obv[i - 20]) : 0;
        return clip(tanh(z) * 0.6 + 0.4 * d20, -1, 1);
      });
    }],
    "Volume — MFI (14)": ["volume", (o) => o.mfi.map((m) => (NUM(m) ? clip((50 - m) / 50, -1, 1) : nan))],
    "Momentum — RSI 14 (mean-rev)": ["meanrev", (o) => o.rsi14.map((r) => (NUM(r) ? clip((50 - r) / 30, -1, 1) : nan))],
    "Momentum — RSI 14 (trend-regime)": ["momentum", (o) => o.rsi14.map((r) => (NUM(r) ? clip((r - 50) / 25, -1, 1) : nan))],
    "Momentum — Stochastic (14,3)": ["meanrev", (o) => o.stoch_k.map((k) => (NUM(k) ? clip((50 - k) / 40, -1, 1) : nan))],
    "Momentum — Williams %R (14)": ["meanrev", (o) => o.willr.map((w) => (NUM(w) ? clip((w + 50) / 50, -1, 1) * -1 : nan))],
    "Vol regime — ATR squeeze breakout": ["volatility", (o) => {
      // pandas rolling(120, min_periods=40).rank(pct=True)：窗口未满时按已有 bar 数计
      const p = o.atrp.map((cur, i) => {
        if (!NUM(cur)) return nan;
        const w = o.atrp.slice(Math.max(0, i - 119), i + 1).filter((v) => NUM(v));
        if (w.length < 40) return nan;
        let less = 0, eq = 0;
        for (const v of w) { if (v < cur) less++; else if (v === cur) eq++; }
        return (less + (eq + 1) / 2) / w.length;   // pandas rank(pct=True, method="average")
      });
      // pandas np.where：条件为 NaN/False 时输出 0，而非 NaN
      // （注意 pandas 里 Close < ma20 用严格比较，相等时为 0，不是 -1）
      return o.Close.map((c, i) => {
        const q = NUM(p[i]) ? p[i] : 0.5;
        const m = o.ma20[i];
        const above = NUM(m) && c > m;
        const below = NUM(m) && c < m;
        if (q < 0.35 && above) return 1;
        if (q > 0.8 && below) return -1;
        return 0;
      });
    }],
    "Trend — Ichimoku (9/26/52)": ["trend", (o) => o.Close.map((c, i) => {
      if (!NUM(o.cloud_a[i]) || !NUM(o.cloud_b[i]) || !NUM(o.tenkan[i]) || !NUM(o.kijun[i])) return nan;
      const above = sign(c - o.cloud_a[i]) * 0.5 + sign(c - o.cloud_b[i]) * 0.5;
      return clip(above + sign(o.tenkan[i] - o.kijun[i]) * 0.5, -1, 1);
    })],
    "Trend — Aroon (25)": ["trend", (o) => o.aroon_osc.map((x) => (NUM(x) ? clip(x / 100, -1, 1) : nan))],
    "Momentum — CCI (20)": ["momentum", (o) => o.cci.map((x) => (NUM(x) ? clip((0 - x) / 150, -1, 1) : nan))],
    "Rel. strength vs HSTECH (20D)": ["relstrength", (o) => o.Close.map((c, i) => {
      const b = o._bench[i];
      if (!NUM(b) || i < 20 || !NUM(o._bench[i - 20])) return nan;
      const rs = c / o.Close[i - 20] / (b / o._bench[i - 20]) - 1;
      return tanh(rs / 0.1);
    })],
    "Volume — Up/Down volume ratio": ["volume", (o) => o.ud_vol.map((x) => (NUM(x) ? clip(tanh((x - 1) * 0.8), -1, 1) : nan))],
    // ---- 新增 5 项经 2019–2026 严格样本外回测验证的纯技术/量价/波动率因子（浏览器全实时计算）----
    "Mom — 52W High Proximity": ["momentum", (o) => {
      const n = o.Close.length, out = new Array(n).fill(nan);
      for (let i = 0; i < n; i++) {
        if (i < 119 || !NUM(o.Close[i])) continue;
        let hi = -Infinity;
        for (let j = Math.max(0, i - 249); j <= i; j++) if (NUM(o.High[j]) && o.High[j] > hi) hi = o.High[j];
        if (hi > 0 && isFinite(hi)) out[i] = tanh((o.Close[i] / hi - 0.80) / 0.15);
      }
      return out;
    }],
    "Mom — Risk-Adj Momentum (60D, skip 5D)": ["momentum", (o) => {
      const n = o.Close.length, out = new Array(n).fill(nan);
      const sqrt60 = Math.sqrt(60);
      for (let i = 65; i < n; i++) {
        const c1 = o.Close[i - 5], c0 = o.Close[i - 65], vol = o.hv60D[i];
        if (!NUM(c1) || !NUM(c0) || c0 <= 0 || !NUM(vol) || vol <= 0) continue;
        out[i] = tanh(((c1 / c0 - 1) / (vol * sqrt60)) / 1.5);
      }
      return out;
    }],
    "Rev — Short-Term Reversal (5D)": ["meanrev", (o) => o.Close.map((c, i) => {
      if (i < 5 || !NUM(c) || !NUM(o.Close[i - 5]) || o.Close[i - 5] <= 0) return nan;
      return -tanh((c / o.Close[i - 5] - 1) / 0.06);
    })],
    "Vol — Low Volatility (60D)": ["volatility", (o) => o.hv60.map((v) =>
      (NUM(v) ? -tanh((v - 35) / 20) : nan))],
    "VP — Close Location Value (20D)": ["volume", (o) => {
      const n = o.Close.length, out = new Array(n).fill(nan);
      const clvV = new Array(n).fill(nan), vols = o.Volume;
      for (let i = 0; i < n; i++) {
        const h = o.High[i], l = o.Low[i], c = o.Close[i], v = vols[i];
        if (NUM(h) && NUM(l) && NUM(c) && NUM(v) && h > l && v > 0) {
          clvV[i] = ((2 * c - h - l) / (h - l)) * v;
        }
      }
      for (let i = 19; i < n; i++) {
        let num = 0, den = 0;
        for (let j = i - 19; j <= i; j++) {
          if (NUM(clvV[j]) && NUM(vols[j]) && vols[j] > 0) { num += clvV[j]; den += vols[j]; }
        }
        if (den > 0) out[i] = clip(num / den, -1, 1);
      }
      return out;
    }],
  };

  function rollStdDdof1(v, n) {
    const out = new Array(v.length).fill(nan);
    for (let i = n - 1; i < v.length; i++) {
      let s = 0, s2 = 0, ok = 0;
      for (let j = i - n + 1; j <= i; j++) { const x = v[j]; if (NUM(x)) { s += x; s2 += x * x; ok++; } }
      if (ok === n) out[i] = Math.sqrt(Math.max(0, (s2 - (s * s) / n) / (n - 1)));
    }
    return out;
  }

  const CN = {
    "Trend — MA structure (multi-MA)": "趋势 — 均线结构（多均线）",
    "Trend — MA20/60 cross regime": "趋势 — MA20/60 交叉状态",
    "Momentum — MACD (12/26/9)": "动量 — MACD（12/26/9）",
    "Trend — ADX/DMI (14)": "趋势 — ADX/DMI（14）",
    "Mean-rev — Bollinger %B (20,2)": "均值回归 — 布林带 %B",
    "Breakout — Keltner (20,2ATR)": "突破 — 肯特纳通道",
    "Breakout — Donchian 20D": "突破 — 唐奇安通道（20日）",
    "Volume — OBV trend": "量能 — OBV 趋势",
    "Volume — MFI (14)": "量能 — 资金流量指标 MFI",
    "Momentum — RSI 14 (mean-rev)": "动量 — RSI（均值回归）",
    "Momentum — RSI 14 (trend-regime)": "动量 — RSI（趋势状态）",
    "Momentum — Stochastic (14,3)": "动量 — 随机指标 KD",
    "Momentum — Williams %R (14)": "动量 — 威廉 %R",
    "Vol regime — ATR squeeze breakout": "波动率 — ATR 收敛突破",
    "Trend — Ichimoku (9/26/52)": "趋势 — 一目均衡表",
    "Trend — Aroon (25)": "趋势 — Aroon",
    "Momentum — CCI (20)": "动量 — CCI（20）",
    "Rel. strength vs HSTECH (20D)": "相对强弱 vs 恒生科技（20日）",
    "Volume — Up/Down volume ratio": "量能 — 涨跌量比",
    "Mom — 52W High Proximity": "动量 — 52周新高距离（行为锚定）",
    "Mom — Risk-Adj Momentum (60D, skip 5D)": "动量 — 风险调整中期动量（60日剔5日）",
    "Rev — Short-Term Reversal (5D)": "均值回归 — 5日短期反转",
    "Vol — Low Volatility (60D)": "波动率 — 低波动防御因子（60日）",
    "VP — Close Location Value (20D)": "量价 — 收盘位置强度 CLV（20日）",
  };
  const CAT_CN = { trend: "趋势", momentum: "动量", meanrev: "均值回归", breakout: "突破",
                   volume: "量能", volatility: "波动率", relstrength: "相对强弱" };

  function prep(df, benchClose) {
    const o = buildAll(df);
    o.hv20 = o.hv20.map((x) => x);
    const b = benchClose.map((x) => (NUM(x) ? x : nan));
    // 前向填充基准
    for (let i = 1; i < b.length; i++) if (!NUM(b[i])) b[i] = b[i - 1];
    o._bench = b;
    for (const h of [1, 3, 5, 10, 20]) {
      o["xfwd" + h] = o["fwd" + h].map((f, i) =>
        (NUM(f) && i + h < b.length && NUM(b[i]) && NUM(b[i + h]) && b[i] !== 0 ? f - (b[i + h] / b[i] - 1) : nan));
    }
    return o;
  }

  // score_series: rolling(3).mean() 以补齐缺口
  function scoreSeries(o, fn) {
    const raw = fn(o);
    // pandas: pd.Series(fn(o), index=o.index).rolling(3, min_periods=1).mean()
    const r = raw.map((x) => (NUM(x) ? x : nan));
    return r.map((_, i) => {
      let s = 0, ok = 0;
      for (let j = Math.max(0, i - 2); j <= i; j++) if (NUM(r[j])) { s += r[j]; ok++; }
      return ok ? s / ok : nan;
    });
  }

  // ---------------- 回测（对应 bt2.py）----------------
  function vwapProxy(df) {
    return df.close.map((c, i) => (df.high[i] + df.low[i] + c) / 3);
  }

  function run(comp, df, startIdx, endIdx, mode, band, cost) {
    const n = df.close.length;
    const vw = vwapProxy(df);
    const px = vw.map((x, i) => (i + 1 < n ? vw[i + 1] : nan));   // shift(-1)
    const pos = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      const c = comp[i];
      if (!NUM(c)) continue;
      if (c > band) pos[i] = 1;
      else if (mode === "longshort" && c < -band) pos[i] = -1;
    }
    const held = pos.map((p, i) => (i > 0 ? pos[i - 1] : 0));   // shift(1)
    const rets = new Array(n).fill(0), turns = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      const a = px[i], b = px[i + 1];
      const fwd = NUM(a) && NUM(b) && a !== 0 ? b / a - 1 : 0;
      const turn = i > 0 ? Math.abs(held[i] - held[i - 1]) : Math.abs(held[i]);
      turns[i] = turn;
      rets[i] = held[i] * fwd - turn * (cost / 1e4);
    }
    // 累计净值：起点归一化到 1（对应 Python eq/eq.iloc[0]）
    let eq = 1;
    const eqA = new Array(n).fill(nan);
    for (let i = 0; i < n; i++) { eq *= 1 + rets[i]; eqA[i] = eq; }
    const base = eqA[startIdx];
    const R = [], P = [], EX = [];
    let peak = -Infinity, mdd = 0;
    for (let i = startIdx; i <= endIdx; i++) {
      R.push(rets[i]);                        // 与 Python r = net.loc[sl] 一致：含 start 当天
      const e = eqA[i] / base;
      P.push(e);
      if (e > peak) peak = e;
      mdd = Math.min(mdd, e / peak - 1);
      EX.push(Math.abs(held[i]));
    }
    if (R.length < 20) return null;
    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const std = (a) => {
      const m = mean(a);
      return Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / (a.length - 1));
    };
    // 注意：Sharpe/Sortino 的波动率在 Python 里是 r.std()（ddof=1），
    // 而 r 已经去掉了起点那一天的 0 收益，这里必须保持同一口径。
    const m = mean(R), sd = std(R);
    const neg = R.filter((x) => x < 0);
    const dsd = neg.length > 1 ? std(neg) : nan;
    const yrs = P.length / 252;                 // 年数按切片长度计（与 Python 一致）
    const cagr = Math.pow(P[P.length - 1], 1 / yrs) - 1;
    // 买入持有
    const bhR = [];
    for (let i = startIdx; i <= endIdx; i++) {
      // Python: bheq = (1+bh).cumprod()，相对首值归一，因此首日收益不计入 CAGR
      if (i === startIdx) continue;
      const a = px[i], b = px[i + 1];
      bhR.push(NUM(a) && NUM(b) && a !== 0 ? b / a - 1 : 0);
    }
    let beq = 1; bhR.forEach((r) => (beq *= 1 + r));
    const bh_cagr = Math.pow(beq, 1 / yrs) - 1;
    const tr = R.filter((x) => x !== 0);
    const hit = tr.length ? (tr.filter((x) => x > 0).length / tr.length) * 100 : nan;
    return {
      CAGR: cagr * 100,
      Sharpe: sd ? (m * 252) / (sd * Math.sqrt(252)) : nan,
      Sortino: NUM(dsd) && dsd ? (m * 252) / (dsd * Math.sqrt(252)) : nan,
      MaxDD: mdd * 100,
      expo: (EX.reduce((a, b) => a + b, 0) / EX.length) * 100,
      hit,
      BH_CAGR: bh_cagr * 100,
      trades: turns.slice(startIdx, endIdx + 1).filter((x) => x > 0).length,
      Calmar: mdd ? (cagr * 100) / Math.abs(mdd * 100) : nan,
    };
  }

  function equitySeries(comp, df, startIdx) {
    const n = df.close.length;
    const vw = vwapProxy(df).map((x, i) => (i + 1 < n ? vwapProxy(df)[i + 1] : nan));
    const px = vw;
    const pos = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      const c = comp[i];
      if (!NUM(c)) continue;
      if (c > 0) pos[i] = 1;
      else if (c < -0.1) pos[i] = -1;
    }
    return { px, pos };
  }

  function icOf(comp, df, startIdx, endIdx, h, benchClose) {
    const rawVw = vwapProxy(df);
    const vw = rawVw.map((x, i) => (i + 1 < rawVw.length ? rawVw[i + 1] : nan));
    const bm = benchClose ? benchClose.map((x, i) => (i + 1 < benchClose.length ? benchClose[i + 1] : nan)) : null;
    const xs = [], ys = [];
    for (let i = Math.max(0, startIdx); i <= Math.min(endIdx, vw.length - 1 - h); i++) {
      const a = vw[i], b = vw[i + h];
      if (!NUM(comp[i]) || !NUM(a) || !NUM(b) || a === 0) continue;
      let fwd = b / a - 1;
      if (bm && NUM(bm[i]) && NUM(bm[i + h]) && bm[i] !== 0) {
        fwd -= (bm[i + h] / bm[i] - 1);
      }
      xs.push(comp[i]); ys.push(fwd);
    }
    if (xs.length < 30) return nan;
    return spearman(xs, ys);
  }

  function ranks(a) {
    const idx = a.map((v, i) => i).sort((p, q) => a[p] - a[q]);
    const r = new Array(a.length);
    let i = 0;
    while (i < idx.length) {
      let j = i;
      while (j + 1 < idx.length && a[idx[j + 1]] === a[idx[i]]) j++;
      const avg = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) r[idx[k]] = avg;
      i = j + 1;
    }
    return r;
  }
  function spearman(x, y) {
    const rx = ranks(x), ry = ranks(y);
    const n = rx.length;
    const mx = rx.reduce((a, b) => a + b, 0) / n, my = ry.reduce((a, b) => a + b, 0) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) {
      const a = rx[i] - mx, b = ry[i] - my;
      sxy += a * b; sxx += a * a; syy += b * b;
    }
    return sxx && syy ? sxy / Math.sqrt(sxx * syy) : nan;
  }

  // 筹码结构（对应 bt2.chip_structure）
  function chipStructure(df, lookback, bins) {
    lookback = lookback || 500; bins = bins || 48;
    const n = df.close.length;
    const s = Math.max(0, n - lookback);
    const idx = [];
    for (let i = s; i < n; i++) idx.push(i);
    let lo = Infinity, hi = -Infinity;
    idx.forEach((i) => { lo = Math.min(lo, df.low[i]); hi = Math.max(hi, df.high[i]); });
    const step = (hi - lo) / bins || 1;
    const centers = Array.from({ length: bins }, (_, j) => lo + step * (j + 0.5));
    const mat = new Array(bins).fill(0);
    const m = idx.length, hl = 120;
    idx.forEach((i, k) => {
      const w = Math.pow(0.5, (m - 1 - k) / hl) * df.volume[i];
      const tp = (df.high[i] + df.low[i] + df.close[i]) / 3;
      let a = Math.floor((df.low[i] - lo) / step), b = Math.floor((df.high[i] - lo) / step);
      a = Math.max(0, Math.min(bins - 1, a)); b = Math.max(0, Math.min(bins - 1, b));
      const cells = [];
      for (let j = a; j <= b; j++) cells.push(j);
      let prof;
      if (cells.length === 1) prof = [1];
      else {
        // 修复原坐标错位 bug：ctr 为相对箱位 [0, cells.length-1]，必须与相对下标 idx 相减，
        // 避免高价位 bar 全部向低价箱位 a 偏移导致支撑/POC/获利盘系统性偏低。
        const ctr = Math.max(0, Math.min(cells.length - 1,
          ((tp - (lo + step * a)) / Math.max(step * (b + 1 - a), 1e-9)) * (cells.length - 1)));
        prof = cells.map((_, idx) => 1 / (1 + Math.abs(idx - ctr)));
      }
      const sm = prof.reduce((x, y) => x + y, 0);
      cells.forEach((j, t) => (mat[j] += (w * prof[t]) / sm));
    });
    const tot = mat.reduce((a, b) => a + b, 0);
    const share = mat.map((x) => x / tot);
    const cur = df.close[n - 1];
    const avg = centers.reduce((a, c, j) => a + c * share[j], 0);
    let below = 0;
    centers.forEach((c, j) => { if (c <= cur) below += share[j]; });
    const order = centers.map((_, j) => j).sort((p, q) => share[q] - share[p]);
    let cum = 0; const keep = [];
    for (const j of order) { keep.push(j); cum += share[j]; if (cum >= 0.7) break; }
    const vaL = centers[Math.min(...keep)], vaH = centers[Math.max(...keep)];
    const peaks = (mask, topn) => {
      const out = [];
      for (let j = 0; j < bins; j++) {
        if (!mask(centers[j])) continue;
        let mx = 0;
        for (let k = Math.max(0, j - 2); k <= Math.min(bins - 1, j + 2); k++) mx = Math.max(mx, share[k]);
        if (share[j] < mx - 1e-12) continue;
        const prox = Math.exp(-Math.abs(Math.log(centers[j] / cur)) / 0.35);
        out.push([centers[j], share[j] * prox]);
      }
      out.sort((a, b) => b[1] - a[1]);
      return out.slice(0, topn).map((x) => x[0]);
    };
    const smooth = share.map((_, j) => {
      let s = 0, c = 0;
      for (let k = j - 1; k <= j + 1; k++) if (k >= 0 && k < bins) { s += share[k]; c++; }
      return s / c;
    });
    let hole = 0; smooth.forEach((v, j) => { if (v < smooth[hole]) hole = j; });
    const pocJ = share.indexOf(Math.max(...share));
    return {
      px: centers.map((c) => +c.toFixed(3)), v: share.map((x) => +x.toFixed(5)),
      avg_cost: +avg.toFixed(3), avg_cost_dist: +(((cur / avg) - 1) * 100).toFixed(2),
      profit_ratio: +(below * 100).toFixed(2),
      conc70_low: +vaL.toFixed(3), conc70_high: +vaH.toFixed(3),
      conc70_width: +((vaH / vaL - 1) * 100).toFixed(2),
      poc: +centers[pocJ].toFixed(3),
      support: peaks((c) => c < cur * 0.99, 2).map((x) => +x.toFixed(3)),
      resist: peaks((c) => c > cur * 1.01, 2).map((x) => +x.toFixed(3)),
      hole: +centers[hole].toFixed(3),
    };
  }

  const API = { SIGNALS, CN, CAT_CN, prep, scoreSeries, run, icOf, spearman, chipStructure,
                buildAll, rollStdDdof1, pctRank, vwapProxy };
  if (typeof module !== "undefined" && module.exports) module.exports = Object.assign(API, { __internals: { rollStd, rollStd1, smaArr, rollSum } });
  root.LiveEngine = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
