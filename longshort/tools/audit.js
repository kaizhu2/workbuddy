#!/usr/bin/env node
/* ============================================================================
 * audit.js — 全站数据一致性审计
 *
 * 用法：node tools/audit.js [data.js 路径]
 *
 * 检查项（任一失败即视为 bug）：
 *   1. 基础完整性：asof / px / universe 覆盖率，数值无 NaN
 *   2. 配对池：两腿不同、层级与 GICS 分类一致、闸门与 z/alpha 阈值自洽
 *   3. 今日清单：两腿不同、闸门通过、同行业≤2 对、同股不重复、上限 12
 *   4. 做多榜：每板块 ≤3 只、代码不重复、权重合计 ≈ 100%
 *   5. 实盘台账：开仓两腿不同、仓位合计、收益字段有限、平仓行有日期与原因
 *   6. 存量多空图谱：配对两腿不同且同板块、FS/FL 标签互斥
 * ==========================================================================*/
"use strict";
const fs = require("fs");
const path = require("path");

const file = process.argv[2] || path.join(__dirname, "..", "data.js");
global.window = {};
require(path.resolve(file));
const D = window.MN_DATA;

let fails = 0, warns = 0, checks = 0;
function ok(cond, msg) {
  checks++;
  if (!cond) { fails++; console.log("✗ " + msg); }
}
function warn(cond, msg) {
  if (!cond) { warns++; console.log("⚠ " + msg); }
}
const num = v => v == null || !isFinite(v);
const SECS = ["Communication Services", "Consumer Discretionary", "Consumer Staples", "Energy",
  "Financials", "Health Care", "Industrials", "Information Technology", "Materials",
  "Real Estate", "Utilities"];

console.log("审计对象: " + path.resolve(file) + " · asof=" + D.asof);

/* ---------- 1. 基础完整性 ---------- */
const uniCodes = Object.keys(D.universe);
ok(uniCodes.length > 400, "universe 数量异常: " + uniCodes.length);
ok(!!D.asof, "缺少 asof");
let pxMiss = uniCodes.filter(c => num(D.px[c]));
ok(pxMiss.length === 0, "px 缺失 " + pxMiss.length + " 只: " + pxMiss.slice(0, 6).join(","));
let badSec = uniCodes.filter(c => SECS.indexOf(D.universe[c][2]) < 0);
ok(badSec.length === 0, "非标准 GICS 板块: " + badSec.slice(0, 6).join(","));

/* ---------- 2. 配对池 ---------- */
const COL = ["idx", "target", "other", "level", "note", "group", "ind_a", "ind_b", "sec_a", "sec_b",
  "rho", "adf", "hl", "beta", "z", "z_pct", "dirn", "score", "parts", "expect", "adv",
  "gate_ok", "hist_n", "hist_win", "hist_avg", "long_code", "short_code", "alpha"];
const scols = D.shape.scols;
let nPairs = 0, badLegs = 0, badLevel = 0, badGate = 0, badTarget = 0;
const ex = { legs: [], level: [], gate: [], target: [] };
for (const c in D.pairs) {
  const ent = D.pairs[c];
  ["long", "short"].forEach(side => {
    ent[side].forEach(a => {
      nPairs++;
      const o = {}; COL.forEach((k, i) => o[k] = a[i]);
      const tgt = o.long_code, oth = o.short_code;        // 多腿/空腿
      if (!D.universe[tgt] || !D.universe[oth]) {
        badLegs++; if (ex.legs.length < 8) ex.legs.push("不在 universe: " + (!D.universe[tgt] ? tgt : oth));
        return;
      }
      if (tgt === oth) { badLegs++; ex.legs.push(c + ":" + tgt); }
      if (side === "long" && tgt !== c) { badTarget++; ex.target.push(c + "→" + tgt); }
      if (side === "short" && oth !== c) { badTarget++; ex.target.push(c + "←" + oth); }
      const indA = D.universe[tgt][1], indB = D.universe[oth][1];
      const secA = D.universe[tgt][2], secB = D.universe[oth][2];
      const lv = o.level;
      const lvOK = lv === "L1" ? indA === indB
        : lv === "L2" ? (secA === secB && indA !== indB)
        : lv === "L3" ? secA !== secB
        : (lv === "L1N" || lv === "L1S");
      if (!lvOK) { badLevel++; if (ex.level.length < 6) ex.level.push(`${c}|${tgt}/${oth} ${lv} ${indA}|${indB}`); }
      // 闸门自洽
      const zmin = (lv === "L1N" || lv === "L1S") ? 1.6 : 1.5;
      const amin = lv === "L3" ? 1.0 : 0.30;
      /* 闸门 = |z| 达标 且 alpha 达标 且 两腿都可融券（uni[code][6]）。
         少了「可融券」这一项会误报：例如 03328 BANKCOMM 无券，z/alpha 再好也不可执行。 */
      const shortable = D.universe[o.long_code] && D.universe[o.short_code] &&
        D.universe[o.long_code][6] !== 0 && D.universe[o.short_code][6] !== 0;
      /* 闸门是「严格阈值」判断，而数据里 z 保留 2 位、alpha 保留 3 位：
         alpha 原值 0.2996 会显示成 0.3，此时 gate=false 是正确的（确实 < 0.30）。
         因此不用等值比较，而是「带死区的双向校验」：
           · 明确达标（高于阈值一个取整单位）→ gate 必须为 true
           · 明确不达标（低于阈值一个取整单位）或不可融券 → gate 必须为 false
         阈值附近的灰色地带不判错。 */
      /* 定向配对：仅当 z <= -zmin（多腿相对低估）且 alpha 达标且两腿可融券时才允许开闸 */
      const mustGate = o.z <= -(zmin + 0.005) && o.alpha != null &&
        o.alpha >= amin + 5e-4 && shortable;
      const mustNot = o.z > -(zmin - 0.005) ||
        (o.alpha != null && o.alpha < amin - 5e-4) || !shortable;
      if (mustGate && !o.gate_ok) {
        badGate++; if (ex.gate.length < 6) ex.gate.push(`${c}|${tgt}/${oth} 达标却未开闸 z=${o.z} a=${o.alpha}`);
      }
      if (mustNot && o.gate_ok) {
        badGate++; if (ex.gate.length < 6) ex.gate.push(`${c}|${tgt}/${oth} 不达标却开闸 z=${o.z} a=${o.alpha}`);
      }
      if (num(o.alpha) && o.gate_ok) { badGate++; if (ex.gate.length < 6) ex.gate.push(`${c} alpha 缺失却 gate=true`); }
    });
  });
}
ok(badLegs === 0, `配对两腿相同 ${badLegs} 条: ` + ex.legs.slice(0, 6).join(","));
ok(badTarget === 0, `配对目标与腿不匹配 ${badTarget} 条: ` + ex.target.slice(0, 6).join(","));
ok(badLevel === 0, `层级与分类不符 ${badLevel} 条: ` + ex.level.join(" ; "));
ok(badGate === 0, `闸门与阈值不自洽 ${badGate} 条: ` + ex.gate.join(" ; "));

/* ---------- 3. 今日清单 ---------- */
const T = D.today || {};
const tp = T.pairs || [];
ok(tp.length <= 12, "今日配对超过 12 对: " + tp.length);
const tKeys = {}, tSec = {}, tStock = {};
let tBad = 0, tDup = 0;
tp.forEach(p => {
  if (p.long_code === p.short_code) { tBad++; console.log("  ✗ 今日配对两腿相同 " + p.long_code); }
  const k = p.long_code + "|" + p.short_code;
  if (tKeys[k]) tDup++;
  tKeys[k] = 1;
  [p.long_code, p.short_code].forEach(c2 => { if (tStock[c2]) tBad++; tStock[c2] = 1; });
  tSec[p.long_sec] = (tSec[p.long_sec] || 0) + 1;
  if (p.alpha != null && p.alpha < 0.30) { tBad++; console.log("  ✗ 今日配对 alpha 低于门槛 " + k + " " + p.alpha); }
  if (!(p.z < 0 && p.move > 0)) { tBad++; console.log("  ✗ 今日配对方向反向 " + k + " z=" + p.z + " move=" + p.move); }
});
ok(tBad === 0, "今日配对异常 " + tBad + " 处");
ok(tDup === 0, "今日配对重复 " + tDup + " 条");
Object.keys(tSec).forEach(s => ok(tSec[s] <= 2, `今日配对同行业超限 ${s}=${tSec[s]}`));

/* ---------- 3b. 索引与曲线一致性 ---------- */
let badIdx = 0;
for (const c in D.pairs) ["long", "short"].forEach(side => {
  D.pairs[c][side].forEach(a => { if (!(a[0] >= 0 && a[0] < D.shape.rows.length)) badIdx++; });
});
ok(badIdx === 0, "配对 idx 越界 " + badIdx + " 条");
ok(D.shape.rows.length > 0 && D.shape.axis.length > 0, "shape 为空");
if (D.shape.axis.length) {
  let unsorted = 0;
  for (let i = 1; i < D.shape.axis.length; i++) if (D.shape.axis[i] <= D.shape.axis[i - 1]) unsorted++;
  ok(unsorted === 0, "交易日轴非递增 " + unsorted + " 处");
}

const NP = T.newpicks || [];
let npBad = 0;
NP.forEach(p => {
  if (p.long_code === p.short_code) npBad++;
  if (p.alpha != null && p.alpha < 0.30) npBad++;
});
ok(npBad === 0, "次新股配对异常 " + npBad + " 处");

if (D.pos && D.pos.curve) {
  const C2 = D.pos.curve;
  ok(C2.LS.days.length === C2.LS.eq.length && C2.LO.days.length === C2.LO.eq.length, "净值曲线长度不一致");
  ok(C2.LS.days.length === C2.LO.days.length, "LS/LO 曲线点数不同");
  let badEq = 0, badDay = 0;
  ["LS", "LO"].forEach(k => {
    C2[k].eq.forEach(v => { if (num(v)) badEq++; });
    C2[k].days.forEach((d, i) => { if (i && d <= C2[k].days[i - 1]) badDay++; });
  });
  ok(badEq === 0, "净值曲线含非法值 " + badEq + " 点");
  ok(badDay === 0, "净值曲线日期非递增 " + badDay + " 处");
  ["LS", "LO"].forEach(k => {
    const eq = C2[k].eq, st = D.pos.stats[k];
    if (eq.length && st.cum != null) {
      const diff = Math.abs((eq[eq.length - 1] - 1) - st.cum);
      ok(diff < 0.002, `${k} 累计收益与曲线末值不符 (diff=${diff.toFixed(4)})`);
    }
  });
}

/* 在场仓位记录的板块是否仍与最新分类一致（分类修正后可能过期，仅提示） */
if (D.pos) {
  const C3 = D.pos.cols;
  let staleSec = 0;
  D.pos.rows.forEach(r => {
    const o = {}; C3.forEach((k, i) => o[k] = r[i]);
    if (o.op !== 1) return;
    const u = D.universe[o.lc];
    if (u && o.sec && u[2] !== o.sec) staleSec++;
  });
  warn(staleSec === 0, "在场仓位板块标签与最新分类不一致 " + staleSec + " 笔（历史开仓时点记录，不影响风控）");
}

/* ---------- 4. 做多榜 ---------- */
const lo = T.longonly || [];
ok(lo.length === 11, "今日做多榜应为 11 个板块，实为 " + lo.length);
const loCodes = new Set();
lo.forEach(p => { if (loCodes.has(p.code)) { fails++; console.log("  ✗ 做多榜重复代码 " + p.code); } loCodes.add(p.code); });
const loW = lo.reduce((a, p) => a + (p.weight || 0), 0);
ok(Math.abs(loW - 1) < 0.02, "今日做多权重合计 " + loW.toFixed(4) + " 偏离 1");

let lonlyBad = 0;
SECS.forEach(s => {
  const arr = D.lonly[s] || [];
  if (arr.length > 3) lonlyBad++;
  const seen = {};
  const siMax = ((D.pos || {}).params || {}).si_max;
  const d2cMax = ((D.pos || {}).params || {}).d2c_max;
  arr.forEach(p => {
    if (seen[p.code]) lonlyBad++;
    if (siMax != null && p.si_pct != null && p.si_pct > siMax) lonlyBad++;
    if (d2cMax != null && p.d2c != null && p.d2c > d2cMax) lonlyBad++;
    seen[p.code] = 1;
  });
});
ok(lonlyBad === 0, "做多榜板块内超过 3 只或重复");

/* ---------- 5. 实盘台账 ---------- */
const P = D.pos;
ok(!!P, "缺少 pos");
if (P) {
  const C = P.cols, rows = P.rows.map(r => { const o = {}; C.forEach((k, i) => o[k] = r[i]); return o; });
  const open = rows.filter(r => r.op === 1), closed = rows.filter(r => r.op === 0);
  const dupLeg = open.filter(r => r.lc === r.sc);
  ok(dupLeg.length === 0, "开仓两腿相同 " + dupLeg.length + " 笔");
  const key = {}, dupKey = open.filter(r => { const k = r.st + "|" + r.lc + "|" + (r.sc || ""); if (key[k]) return true; key[k] = 1; return false; });
  ok(dupKey.length === 0, "同标的重复开仓 " + dupKey.length + " 笔");
  const badRet = open.filter(r => num(r.ret));
  ok(badRet.length === 0, "开仓浮动收益非法 " + badRet.length + " 笔");
  const badClosed = closed.filter(r => !r.xd || !r.xr);
  ok(badClosed.length === 0, "平仓行缺日期或原因 " + badClosed.length + " 笔");
  const lsW = open.filter(r => r.st === 0).reduce((a, r) => a + (r.wt || 0), 0);
  ok(lsW <= 1.01, "LS 敞口超 100%: " + lsW.toFixed(3));
  const loW2 = open.filter(r => r.st === 1).reduce((a, r) => a + (r.wt || 0), 0);
  ok(loW2 <= 1.01 && (open.filter(r => r.st === 1).length === 0 || loW2 > 0.9),
    "LO 敞口异常: " + loW2.toFixed(3));
  ok(P.stats.LS.n_open === open.filter(r => r.st === 0).length, "LS 在场计数与明细不符");
  ok(P.stats.LO.n_open === open.filter(r => r.st === 1).length, "LO 在场计数与明细不符");
  const openLegs = open.filter(r => r.lc === r.sc);
  ok(openLegs.length === 0, "在场仓位自配对 " + openLegs.length + " 笔");
}

/* ---------- 6. 存量多空图谱 ---------- */
const FL = D.flow;
if (FL) {
  const dupC = {};
  let dup = 0;
  (FL.stocks || []).forEach(x => { if (dupC[x.code]) dup++; dupC[x.code] = 1; });
  ok(dup === 0, "flow 股票重复 " + dup + " 条");
  let pBad = 0, pCross = 0, pEx = [], pDupRole = 0;
  (FL.sectors || []).forEach(s => {
    const seen = {};
    (s.pairs || []).forEach(p => {
      if (p.lc === p.sc) { pBad++; if (pEx.length < 6) pEx.push(s.sec + ":" + p.lc); }
      [p.lc, p.sc].forEach(c2 => { if (seen[c2]) { pDupRole++; if (pEx.length < 8) pEx.push(s.sec + " 重复出现 " + c2); } seen[c2] = 1; });
      const sa = D.universe[p.lc] && D.universe[p.lc][2], sb = D.universe[p.sc] && D.universe[p.sc][2];
      if (sa !== sb || sa !== s.sec) { pCross++; if (pEx.length < 6) pEx.push(s.sec + " 跨板块 " + p.lc + "/" + p.sc); }
    });
    ok((s.pairs || []).length <= 3, s.sec + " 配对数超过 3");
  });
  ok(pBad === 0, "flow 自配对 " + pBad + " 条: " + pEx.join(","));
  ok(pDupRole === 0, "flow 同一板块内同一只股票重复出现 " + pDupRole + " 次: " + pEx.join(","));
  ok(pCross === 0, "flow 配对跨板块 " + pCross + " 条: " + pEx.join(","));
  const both = (FL.stocks || []).filter(x => x.lab === "FS" && x.lp >= 0.8);
  ok(both.length === 0, "flow 标签同时 FS/FL " + both.length + " 只");
  ok((FL.market || {}).n_fs != null, "flow.market 缺少 n_fs");
}

console.log(`\n检查项 ${checks} · 失败 ${fails} · 警告 ${warns}`);
process.exit(fails ? 1 : 0);
