#!/usr/bin/env node
/* ============================================================================
 * technical/tools/build_ledger.js — 新模型(29因子)实盘台账离线构建
 *
 * 策略（与实时分析页「执行假设」同口径）：
 *   - 信号：新模型每日横截面综合评分 comp（panel/v2_series.json，训练快照日之前为
 *     离线管线真实序列；快照日之后为合成口径——技术信号实时算分 + 量价/横截面因子
 *     冻结快照分，按权重合成，并用每只个股快照日前 60 日的偏差做水平校准）。
 *   - 做多实盘(LO)：前一日收盘 评分>0 的股票，当日 (H+L+C)/3 均价开仓；
 *     评分≤0 平仓。组合内等权。
 *   - 多空实盘(LS)：评分>+0.10 做多、<−0.10 做空（多空两组各 50% 资金、组内等权）、
 *     其间平仓。
 *   - 成本：单边 8bp，按换手权重计提；先平后开。
 *   - 只记实盘、不含历史回填：开账日 = 固定锚点 START_DATE（首次上线日），
 *     之后每个交易日按前一收盘信号更新。开账日一旦确定不再随运行日滚动。
 *
 * 累积口径（关键）：信号对任意历史日都是确定性的（v2 真实序列 + 快照后合成），
 *   因此每次重建都从固定开账日 START_DATE 重放到最新交易日：已记账的历史日
 *   数值稳定不变，新交易日自然追加，净值曲线逐日增长。绝不能用"最近 N 天"
 *   作为窗口——那会让台账每天重置、累计收益永远只是最近两天的收益。
 *
 * 用法：node technical/tools/build_ledger.js   （CI 每天收盘后随 scores.json 一起重建）
 *   可用环境变量 LEDGER_START=YYYY-MM-DD 覆盖开账锚点（仅模型换口径时手工调整）。
 * ==========================================================================*/
"use strict";
const path = require("path");
const fs = require("fs");
const DIR = path.join(__dirname, "..");
global.window = {};
require(path.join(DIR, "data.js"));
require(path.join(DIR, "engine.js"));
require(path.join(DIR, "analyze.js"));
const LD = global.window.LiveData;
const E = global.LiveEngine || global.window.LiveEngine;
const A = global.window.LiveAnalyze;

const OUT = path.join(DIR, "ledger.json");
// 固定开账锚点：台账首次上线日。重建时从这里累积重放，不随运行日滚动。
// 只有模型口径整体更换时才需要手工覆盖（LEDGER_START=YYYY-MM-DD）。
const START_DATE = process.env.LEDGER_START || "2026-12-02";
const V2 = JSON.parse(fs.readFileSync(path.join(DIR, "panel", "v2_series.json"), "utf8"));
const PATCH = JSON.parse(fs.readFileSync(path.join(DIR, "panel", "scores_v2_patch.json"), "utf8")).patch;
const SCORES = fs.existsSync(path.join(DIR, "scores.json"))
  ? JSON.parse(fs.readFileSync(path.join(DIR, "scores.json"), "utf8")) : null;

const N_BARS = 640;
const CONC = 10;
const COST = 8e-4;                 // 单边 8bp
const LS_BAND = 0.10;
const TECH_BAND = 0.08;            // 纯技术核心 7 因子做多入场阈值（与统一 5 档「偏多」阈值一致）
const OVERLAP_N = 60;              // 合成口径的水平校准窗口
const MAX_TRADES = 4000;           // 已平交易保留上限（最新优先）

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function NUM(x) { return typeof x === "number" && isFinite(x); }
function fromISO(d, years) { const x = new Date(d); x.setFullYear(x.getFullYear() - years); return x.toISOString().slice(0, 10); }

const NAMES = {};
if (SCORES && SCORES.rows) SCORES.rows.forEach((r) => { NAMES[r.code] = r.name || r.code; });

// ---- 因子权重（技术 = A.W_V2 的 19 项；离线 = A.W_OFF 的 10 项）-------------
const TECH_W = {}; let TECH_W_SUM = 0;
for (const k in A.W_V2) { TECH_W[k] = A.W_V2[k]; if (A.W_V2[k] > 0) TECH_W_SUM += A.W_V2[k]; }
let OFF_W_SUM = 0;
for (const k in A.W_OFF) if (A.W_OFF[k].w > 0) OFF_W_SUM += A.W_OFF[k].w;

const CODES = Object.keys(V2.series);
const V2_DATES = V2.dates;
const ASOF = V2.asof;
const V2_IDX = {}; V2_DATES.forEach((d, i) => { V2_IDX[d] = i; });
console.log(`v2 series: ${CODES.length} stocks, ${V2_DATES.length} days, asof=${ASOF}`);

// ---- 拉取 K 线并计算 19 项技术信号 -----------------------------------------
async function mapConc(items, conc, fn) {
  const results = new Array(items.length);
  let cur = 0;
  async function worker() { while (cur < items.length) { const i = cur++; results[i] = await fn(items[i], i); } }
  await Promise.all(Array.from({ length: Math.min(conc, items.length) }, worker));
  return results;
}

let benchDf = null;
const STOCK = {};   // code -> {df, avg:{date:px}, close:{date:px}, sig:{name:[...]}, bias}
let nFail = 0;

async function buildOne(code) {
  const sym = "hk" + code;
  let rows = null;
  for (let t = 0; t < 3 && !rows; t++) {
    try { rows = await LD.fullHistory(sym, fromISO(new Date(), 3.6)); }
    catch (e) { await sleep(800 * (t + 1)); }
  }
  if (!rows || !rows.length) throw new Error("no bars");
  const df = LD.repair(rows.slice(-N_BARS));
  if (df.n < 300) throw new Error("bars<300");
  const benchClose = LD.alignBench(benchDf, df.index);
  const o = E.prep(df, benchClose);
  const sig = {};
  for (const nm in E.SIGNALS) sig[nm] = E.scoreSeries(o, E.SIGNALS[nm][1]);
  const avg = {}, close = {};
  for (let i = 0; i < df.n; i++) {
    const d = df.index[i];
    if (NUM(df.high[i]) && NUM(df.low[i]) && NUM(df.close[i])) avg[d] = (df.high[i] + df.low[i] + df.close[i]) / 3;
    if (NUM(df.close[i])) close[d] = df.close[i];
  }
  STOCK[code] = { df, sig, avg, close };
}

// ---- 合成评分（快照日之后）：技术实时 + 离线冻结，按权重合成 ---------------
function fdOf(code) { return (PATCH[code] && PATCH[code].f_detail) || null; }

function blendRaw(code, date) {
  const st = STOCK[code];
  if (!st) return null;
  const di = st.df.index.indexOf(date);
  if (di < 0) return null;
  let num = 0, wsum = 0;
  for (const nm in TECH_W) {
    const w = TECH_W[nm];
    if (!NUM(w) || w === 0) continue;
    const v = st.sig[nm] ? st.sig[nm][di] : NaN;
    if (!NUM(v)) return null;          // 技术信号缺失(数据太短等) → 该股当日不入信号集
    num += v * w; wsum += Math.abs(w);
  }
  const fd = fdOf(code);
  if (fd) {
    for (const nm in A.W_OFF) {
      const m = A.W_OFF[nm];
      if (!NUM(m.w) || m.w === 0) continue;
      const v = fd[nm];
      if (!NUM(v)) continue;           // 快照未含明细的因子跳过(分子分母同减)
      num += v * m.w; wsum += Math.abs(m.w);
    }
  }
  return wsum > 0 ? num / wsum : null;
}

function compAt(code, date) {
  // 优先用离线真实序列
  const vi = V2_IDX[date];
  if (vi != null) {
    const arr = V2.series[code];
    if (arr && NUM(arr[vi])) return arr[vi];
    return null;                        // 快照序列里有这一天但该股无值(上市晚等) → 不入集
  }
  // 快照日之后：合成口径 − 个股水平偏差校准
  const st = STOCK[code];
  if (!st) return null;
  const b = blendRaw(code, date);
  if (b == null) return null;
  return b + (st.bias || 0);  // 修复校准符号：bias = mean(arr - b)，故重建应为 b + bias
}

// ---- 独立纯技术核心 7 因子实时评分（100% 源自日线 OHLCV，零快照滞后）--------
function techCompAt(code, date) {
  const st = STOCK[code];
  if (!st || !A.W_TECH_CORE) return null;
  const di = st.df.index.indexOf(date);
  if (di < 0) return null;
  let num = 0, wsum = 0;
  for (const nm in A.W_TECH_CORE) {
    const w = A.W_TECH_CORE[nm];
    if (!NUM(w) || w === 0) continue;
    const v = st.sig[nm] ? st.sig[nm][di] : NaN;
    if (!NUM(v)) continue;
    num += v * w;
    wsum += Math.abs(w);
  }
  return wsum >= 0.5 ? num / wsum : null;
}

function calibrate(code) {
  const st = STOCK[code];
  if (!st) return null;
  const arr = V2.series[code];
  if (!arr) return null;
  const n = V2_DATES.length;
  const diffs = [];
  for (let k = Math.max(0, n - OVERLAP_N); k < n; k++) {
    const d = V2_DATES[k];
    if (!NUM(arr[k])) continue;
    const b = blendRaw(code, d);
    if (b == null) continue;
    diffs.push(arr[k] - b);
  }
  if (diffs.length < 20) { st.bias = 0; return null; }
  st.bias = diffs.reduce((a, b) => a + b, 0) / diffs.length;
  return st.bias;
}

// ---- 相关性校验（合成 vs 真实, 快照日前 60 日）-----------------------------
function corr(a, b) {
  const n = Math.min(a.length, b.length);
  const xs = a.slice(a.length - n), ys = b.slice(b.length - n);
  let mx = 0, my = 0, c = 0;
  for (let i = 0; i < n; i++) { if (NUM(xs[i]) && NUM(ys[i])) { mx += xs[i]; my += ys[i]; c++; } }
  if (c < 10) return null;
  mx /= c; my /= c;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    if (!NUM(xs[i]) || !NUM(ys[i])) continue;
    const dx = xs[i] - mx, dy = ys[i] - my;
    sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
  }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}

// ---- 台账模拟 ---------------------------------------------------------------
// 主日历 = v2 日期(≤asof) ∪ 基准(HSTECH)日期(>asof)
function masterDates(benchDates) {
  const out = V2_DATES.slice();
  const set = new Set(V2_DATES);
  for (const d of benchDates) if (!set.has(d) && d > ASOF) { out.push(d); set.add(d); }
  return out.sort();
}

function simulate(acct, dates) {
  // dates: 主日历; dates[0]=首个信号日, dates[1]=首个成交日
  const sigFn = (cd, dt) => acct === "TECH_LO" ? techCompAt(cd, dt) : compAt(cd, dt);
  const dirOf = (v) => acct === "TECH_LO" ? (v > TECH_BAND ? 1 : 0)
    : acct === "LO" ? (v > 0 ? 1 : 0) : (v > LS_BAND ? 1 : v < -LS_BAND ? -1 : 0);
  const exitReason = {
    TECH_LO: { 0: "纯技术评分跌出偏多带", 1: "纯技术评分跌出偏多带" },
    LO: { 0: "评分转负", 1: "评分转负" },
    LS: { 0: "评分回到中性带", "-1": "评分升出空头带", 1: "评分跌出多头带" }
  };
  const nav = [{ d: dates[0], v: 1 }];
  const rets = [];
  const trades = [];
  let held = {};           // code -> {dir, od, opx, j0, w}
  for (let j = 1; j < dates.length; j++) {
    const d = dates[j], dp = dates[j - 1];
    // 1) 上一持仓区间 [dp均价, d均价] 的收益（持仓集合 = j-1 日调仓后的在场仓位）
    let pr = 0;
    {
      const codes = Object.keys(held);
      let s = 0, c = 0;
      for (const cd of codes) {
        const p = STOCK[cd]; if (!p) continue;
        const a0 = p.avg[dp], a1 = p.avg[d];
        if (!NUM(a0) || !NUM(a1) || a0 <= 0) continue;
        let r = a1 / a0 - 1;
        if (held[cd].dir === -1) r = -r;
        s += r * held[cd].w; c++;
      }
      pr = s;              // 个别股缺价时权重缺口视为现金(收益0)
    }
    // 2) 当日 d 调仓（先平后开，按 d 日均价），基于 dp 收盘信号
    //    先算全目标集, 再等权归一（分母=目标持仓总数, 含持续在场者）
    const newHeld = {};
    const weight = (acct === "LO" || acct === "TECH_LO") ? 1 : 0.5;
    let nLo = 0, nSh = 0;
    for (const cd of CODES) {
      const sig = sigFn(cd, dp);
      const p = STOCK[cd];
      if (!p) continue;
      if (!NUM(sig)) { if (held[cd]) { newHeld[cd] = held[cd]; nLo += held[cd].dir === 1 ? 1 : 0; nSh += held[cd].dir === -1 ? 1 : 0; } continue; }   // 信号缺失: 保留原仓
      const want = dirOf(sig);
      const px = p.avg[d];
      const cur = held[cd];
      // 当日无成交均价（停牌/无数据）：无法执行任何买卖，原仓顺延。
      // 必须在 want===0 的平仓分支之前判断，否则 px.toFixed 会因缺价崩溃。
      if (!NUM(px)) { if (cur) { newHeld[cd] = cur; nLo += cur.dir === 1 ? 1 : 0; nSh += cur.dir === -1 ? 1 : 0; } continue; }
      if (want === 0) {
        if (cur) {
          trades.push({ a: acct, c: cd, n: NAMES[cd] || cd, dir: cur.dir === 1 ? "多" : "空",
            od: cur.od, opx: +cur.opx.toFixed(3), xd: d, xpx: +px.toFixed(3),
            ret: +((cur.dir === 1 ? (px / cur.opx - 1) : (1 - px / cur.opx)) * 100).toFixed(2),
            days: j - cur.j0, why: exitReason[acct][String(cur.dir)] });
        }
        continue;
      }
      if (cur && cur.dir === want) { newHeld[cd] = cur; nLo += want === 1 ? 1 : 0; nSh += want === -1 ? 1 : 0; continue; }   // 持续在场
      if (cur && cur.dir !== want) {
        trades.push({ a: acct, c: cd, n: NAMES[cd] || cd, dir: cur.dir === 1 ? "多" : "空",
          od: cur.od, opx: +cur.opx.toFixed(3), xd: d, xpx: +px.toFixed(3),
          ret: +((cur.dir === 1 ? (px / cur.opx - 1) : (1 - px / cur.opx)) * 100).toFixed(2),
          days: j - cur.j0, why: exitReason[acct][String(cur.dir)] });
      }
      newHeld[cd] = { dir: want, od: d, opx: px, j0: j, w: 0 };
      nLo += want === 1 ? 1 : 0; nSh += want === -1 ? 1 : 0;
    }
    // 3) 等权归一 + 换手成本
    let turn = 0;
    for (const cd of CODES) {
      let nw = 0;
      if (newHeld[cd]) nw = newHeld[cd].dir === 1 ? weight / Math.max(1, nLo) : weight / Math.max(1, nSh);
      const ow = held[cd] ? held[cd].w : 0;
      turn += Math.abs(nw - ow);
      if (newHeld[cd]) newHeld[cd].w = nw;
    }
    const dayRet = pr - turn * COST;
    rets.push(dayRet);
    nav.push({ d, v: +(nav[nav.length - 1].v * (1 + dayRet)).toFixed(6) });
    held = newHeld;
  }
  return { nav, rets, trades, held };
}

const MIN_DAYS_FOR_RATE = 60;   // 少于该交易日数时，年化/Sharpe 样本不足，不输出误导性数值
function statsOf(nav, rets, trades, held) {
  const cum = (nav[nav.length - 1].v - 1) * 100;
  const days = rets.length;
  const years = days / 244;
  const enough = days >= MIN_DAYS_FOR_RATE;
  const ann = enough && nav[0].v > 0 ? (Math.pow(nav[nav.length - 1].v, 1 / years) - 1) * 100 : null;
  const mean = rets.reduce((a, b) => a + b, 0) / Math.max(1, rets.length);
  const sd = rets.length > 1 ? Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1)) : null;
  const sharpe = enough && sd ? mean / sd * Math.sqrt(244) : null;
  let peak = -1, mdd = 0;
  for (const x of nav) { peak = Math.max(peak, x.v); if (peak > 0) mdd = Math.max(mdd, (peak - x.v) / peak); }
  const closed = trades.length;
  const wins = trades.filter(t => t.ret > 0).length;
  const heldCodes = Object.keys(held);
  let unreal = 0, wsum = 0, best = null, worst = null;
  const lastD = nav[nav.length - 1].d;
  for (const cd of heldCodes) {
    const p = STOCK[cd]; if (!p) continue;
    const px = p.close[lastD] || p.avg[lastD];
    if (!NUM(px)) continue;
    const h = held[cd];
    const r = h.dir === 1 ? (px / h.opx - 1) : (1 - px / h.opx);
    unreal += r * h.w; wsum += h.w;
    best = best == null ? r : Math.max(best, r);
    worst = worst == null ? r : Math.min(worst, r);
  }
  const retsT = trades.map(t => t.ret);
  retsT.sort((a, b) => a - b);
  return {
    cum: +cum.toFixed(2), ann: ann == null ? null : +ann.toFixed(2),
    sharpe: sharpe == null ? null : +sharpe.toFixed(2), mdd: +(mdd * 100).toFixed(2),
    days, n_closed: closed, win_rate: closed ? +(wins / closed * 100).toFixed(1) : null,
    avg_ret: closed ? +(trades.reduce((a, b) => a + b.ret, 0) / closed).toFixed(2) : null,
    med_ret: retsT.length ? retsT[Math.floor(retsT.length / 2)] : null,
    avg_hold: closed ? +(trades.reduce((a, b) => a + b.days, 0) / closed).toFixed(1) : null,
    n_open: heldCodes.length,
    unreal: wsum ? +(unreal * 100).toFixed(2) : 0,
    gross: +(wsum * 100).toFixed(0),
    best: best == null ? null : +(best * 100).toFixed(2),
    worst: worst == null ? null : +(worst * 100).toFixed(2)
  };
}

// ---- 主流程 -----------------------------------------------------------------
(async () => {
  const t0 = Date.now();
  console.log("fetching benchmark (HSTECH) …");
  benchDf = await LD.bench();
  console.log(`fetching klines for ${CODES.length} stocks (conc=${CONC}) …`);
  await mapConc(CODES, CONC, async (code) => {
    try { await buildOne(code); } catch (e) { nFail++; }
  });
  console.log(`klines ok: ${CODES.length - nFail}/${CODES.length} (fail ${nFail})`);

  // 校准 + 校验
  let cors = [];
  for (const code of CODES) {
    calibrate(code);
    const st = STOCK[code];
    if (!st || !V2.series[code]) continue;
    const n = V2_DATES.length;
    const act = [], blend = [];
    for (let k = Math.max(0, n - OVERLAP_N); k < n; k++) {
      if (!NUM(V2.series[code][k])) continue;
      const b = blendRaw(code, V2_DATES[k]);
      if (b == null) continue;
      act.push(V2.series[code][k]); blend.push(b + (st.bias || 0));
    }
    if (act.length >= 20) { const c = corr(act, blend); if (c != null) cors.push(c); }
  }
  const corrMean = cors.length ? +(cors.reduce((a, b) => a + b, 0) / cors.length).toFixed(3) : null;
  console.log(`blend calibration: corr(mean)=${corrMean} over ${cors.length} stocks`);

  const bdates = benchDf.index;
  const M = masterDates(bdates);
  // 开账日 = 固定锚点，定位到主日历；若锚点早于可用数据则取首个可用交易日。
  // 每次重建从开账日累积重放到最新交易日，历史净值稳定、新交易日追加。
  const anchorIdx = M.indexOf(START_DATE);
  const startIdx = anchorIdx >= 0 ? anchorIdx : 0;
  const win = M.slice(startIdx);
  if (win.length < 2) throw new Error("台账窗口不足 2 个交易日，无法计算收益");
  console.log(`ledger window (fixed anchor ${START_DATE}): ${win[0]} → ${win[win.length - 1]} (${win.length} days)`);

  const lo = simulate("LO", win);
  const ls = simulate("LS", win);
  const techLo = simulate("TECH_LO", win);
  const keep = (t) => t.slice(-MAX_TRADES);
  const loTrades = keep(lo.trades), lsTrades = keep(ls.trades), techTrades = keep(techLo.trades);

  // 当前持仓 + 下次更新预览（最新收盘信号）
  const lastD = win[win.length - 1];
  function openView(acct, held) {
    const out = [];
    for (const cd of Object.keys(held)) {
      const h = held[cd];
      const p = STOCK[cd]; if (!p) continue;
      const px = p.close[lastD] || p.avg[lastD];
      const unrl = NUM(px) ? +((h.dir === 1 ? (px / h.opx - 1) : (1 - px / h.opx)) * 100).toFixed(2) : null;
      const sig = acct === "TECH_LO" ? techCompAt(cd, lastD) : compAt(cd, lastD);
      out.push({ a: acct, c: cd, n: NAMES[cd] || cd, dir: h.dir === 1 ? "多" : "空", od: h.od,
        opx: +h.opx.toFixed(3), px: NUM(px) ? +px.toFixed(2) : null, unrl, w: +(h.w * 100).toFixed(2),
        sig: NUM(sig) ? +sig.toFixed(4) : null });
    }
    out.sort((x, y) => y.w - x.w);
    return out;
  }
  function preview(acct, held) {
    // 下一交易日动作: 以最新收盘信号对比当前在场
    const open = [], close = [];
    for (const cd of CODES) {
      const sig = acct === "TECH_LO" ? techCompAt(cd, lastD) : compAt(cd, lastD);
      if (!NUM(sig)) continue;
      const p = STOCK[cd]; if (!p) continue;
      const dirOf = acct === "TECH_LO" ? (sig > TECH_BAND ? 1 : 0)
        : acct === "LO" ? (sig > 0 ? 1 : 0) : (sig > LS_BAND ? 1 : sig < -LS_BAND ? -1 : 0);
      const cur = held[cd];
      if (dirOf === 0 && cur) close.push({ c: cd, n: NAMES[cd] || cd, dir: cur.dir === 1 ? "多" : "空", sig: +sig.toFixed(4) });
      if (dirOf !== 0 && (!cur || cur.dir !== dirOf)) open.push({ c: cd, n: NAMES[cd] || cd, dir: dirOf === 1 ? "多" : "空", sig: +sig.toFixed(4) });
    }
    return { signal_date: lastD, exec_note: "下一交易日开盘前执行，按当日 (H+L+C)/3 均价成交", open, close };
  }

  const ledger = {
    version: 1,
    generated: new Date().toISOString().replace("T", " ").slice(0, 16),
    signal_source: "科学ICIR模型(41因子：19技术+5量价+5横截面+12基本面)每日横截面评分 panel/v2_series.json",
    signal_asof: ASOF,
    ext_note: `快照日(${ASOF})之后为合成口径：19 项技术信号实时算分 + 量价/横截面/基本面因子冻结快照分按权重合成，并用快照前 ${OVERLAP_N} 日的个股水平偏差校准（校准后合成序列与真实序列的相关系数均值 ${corrMean}）。`,
    start_date: win[0],
    first_batch: win[1] || win[0],
    pool: CODES.length,
    cost_bp: 8,
    accounts: {
      TECH_LO: { nav: techLo.nav, stats: statsOf(techLo.nav, techLo.rets, techTrades, techLo.held) },
      LO: { nav: lo.nav, stats: statsOf(lo.nav, lo.rets, loTrades, lo.held) },
      LS: { nav: ls.nav, stats: statsOf(ls.nav, ls.rets, lsTrades, ls.held) }
    },
    trades: { TECH_LO: techTrades, LO: loTrades, LS: lsTrades },
    open: { TECH_LO: openView("TECH_LO", techLo.held), LO: openView("LO", lo.held), LS: openView("LS", ls.held) },
    next: { TECH_LO: preview("TECH_LO", techLo.held), LO: preview("LO", lo.held), LS: preview("LS", ls.held) }
  };
  // 基准曲线（HSTECH 收盘归一）
  (function () {
    let base = null;
    const arr = [];
    for (const d of bdates) {
      if (d < win[0]) continue;
      const c = benchDf.close[bdates.indexOf(d)];
      if (!NUM(c)) continue;
      if (base == null) base = c;
      arr.push({ d, v: +(c / base).toFixed(4) });
    }
    ledger.bench = arr;
  })();

  fs.writeFileSync(OUT, JSON.stringify(ledger, null, 1));
  console.log(`saved ledger.json: TECH_LO cum=${ledger.accounts.TECH_LO.stats.cum}% (open ${ledger.accounts.TECH_LO.stats.n_open}), LO cum=${ledger.accounts.LO.stats.cum}% (open ${ledger.accounts.LO.stats.n_open}), ` +
    `LS cum=${ledger.accounts.LS.stats.cum}% (open ${ledger.accounts.LS.stats.n_open}), ` +
    `trades LO=${loTrades.length}/LS=${lsTrades.length}, ${(Date.now() - t0) / 1000}s`);
})().catch((e) => {
  // CI 每天与 scores.json 一起重建台账；台账依赖外部行情接口，偶发网络失败
  // 不应导致整个 daily-scores-update workflow 失败（否则 scores.json 的每日
  // 推送会被一并跳过）。失败时保留上一版 ledger.json，正常退出让评分照常推送。
  console.error("WARN ledger build failed, keeping previous ledger.json:", e && e.message ? e.message : e);
  if (!fs.existsSync(OUT)) {
    // 仓库中通常已有 ledger.json；极端情况下首次构建即失败仍以 0 退出，
    // 由 workflow 的 git add 决定是否纳入提交。
    console.error("WARN no existing ledger.json to keep");
  }
  process.exit(0);
});
