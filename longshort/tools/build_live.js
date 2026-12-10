/* 全量构建：抓取整个 universe → 引擎计算 → 写出 data.js / ledger.json
 * （与浏览器「更新数据」按钮完全相同的路径，用于首次部署与 CI 校验） */
"use strict";
const path = require("path");
const DIR = path.join(__dirname, "..");
global.window = {};
require(path.join(DIR, "live_config.js"));
const CFG = window.STOCK_CFG;
require(path.join(DIR, "live_data.js"));
const LD = window.LiveData;
require(path.join(DIR, "live_engine.js"));
const LE = window.LiveEngine;
const fs = require("fs");

const ledger = JSON.parse(fs.readFileSync(path.join(DIR, "ledger.json"), "utf8"));

(async () => {
  const codes = Object.keys(CFG.uni);
  ledger.trades.forEach(t => { if (!codes.includes(t.lc)) codes.push(t.lc); if (t.sc && !codes.includes(t.sc)) codes.push(t.sc); });
  console.log("universe:", codes.length);
  const t0 = Date.now();
  const data = await LD.fetchAll(codes, { concurrency: 12, onProgress: (d, n) => process.stdout.write(`\rK线 ${d}/${n}   `) });
  console.log("\n抓取", Object.keys(data.bars).length, "只，失败", data.fail.length, `${((Date.now() - t0) / 1000).toFixed(1)}s`);
  if (data.fail.length) console.log("失败:", data.fail.join(","));

  const dset = {};
  for (const c in data.bars) for (const d of data.bars[c].d) dset[d] = 1;
  const axis = Object.keys(dset).sort();
  const ldate = axis[axis.length - 1];
  console.log("最新交易日:", ldate);

  const mn = LE.computeAll({ cfg: CFG, bars: data.bars, quotes: data.quotes, ledger, ldate, axis });

  /* 实盘打分配置指纹：lsfac 权重 / loFactors 变化必须触发重算，
     否则同日构建会因幂等跳过，导致页面分数仍用旧配置（与研究面板不一致）。 */
  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  }
  mn.meta.score_cfg = hashStr(JSON.stringify([CFG.lsfac.weights, CFG.lsfac.sign, CFG.loFactors]));

  /* 回测证据只读：一律沿用已发布 data.js 里的 bt，绝不重算、也不随 live_config 改动而变化。
     （每天更新只覆盖信号 / 配对 / 持仓 / 净值；回测页是固定基准） */
  let prevData = null;
  try {
    const s = fs.readFileSync(path.join(DIR, "data.js"), "utf8");
    prevData = JSON.parse(s.slice(s.indexOf("=") + 1).trim().replace(/;\s*$/, ""));
  } catch (e) { }
  if (prevData && prevData.bt) {
    mn.bt = prevData.bt;
  }

  // shape.axis 只保留尾部 300 根以控制体积（lday 索引基于全轴，需同步平移）
  const TRIM = 300;
  if (mn.shape.axis.length > TRIM) {
    const off = mn.shape.axis.length - TRIM;
    mn.shape.axis = mn.shape.axis.slice(off);
    mn.shape.rows.forEach(r => { r[1] = r[1].map(i => i - off); });
  }
  const dataJs = "window.MN_DATA=" + JSON.stringify(mn) + ";\n";

  /* 幂等：同一天、同一个收盘日、台账也没变，就不重写（避免一天多次运行刷出无意义提交） */
  let skip = false;
  try {
    const prev = prevData;
    const bj = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
    const sameDay = prev.asof === mn.asof;
    const sameBuildDay = String(prev.generated || "").slice(0, 10) === bj;
    const sameLedger = prev.pos && mn.pos &&
      prev.pos.rows.length === mn.pos.rows.length && prev.pos.asof === mn.pos.asof;
    /* 淡仓/南向参考表刷新（crowd_date / fund_date）也要触发写盘，
       否则同日刷新了 crowd 却因 asof 未变被幂等跳过。 */
    const sameCrowd = prev.flow && mn.flow &&
      prev.flow.sfc_date === mn.flow.sfc_date;
    /* 研究面板（lsfac/lofac IC、权重）变更也要触发写盘，否则同日重算因子会被幂等跳过 */
    const sameResearch = JSON.stringify(prev.lsfac && prev.lsfac.ic) === JSON.stringify(mn.lsfac && mn.lsfac.ic) &&
      JSON.stringify(prev.lofac && prev.lofac.ic) === JSON.stringify(mn.lofac && mn.lofac.ic) &&
      JSON.stringify(prev.lsfac && prev.lsfac.weights) === JSON.stringify(mn.lsfac && mn.lsfac.weights);
    const sameScoreCfg = prev.meta && prev.meta.score_cfg === mn.meta.score_cfg;
    if (sameDay && sameBuildDay && sameLedger && sameCrowd && sameResearch && sameScoreCfg) skip = true;
    if (process.env.LONGSHORT_FORCE_BUILD === "1") skip = false;
  } catch (e) { }

  if (skip) {
    console.log("无新收盘日（asof=" + mn.asof + "），跳过写盘");
    return;
  }
  fs.writeFileSync(path.join(DIR, "data.js"), dataJs);
  fs.writeFileSync(path.join(DIR, "ledger.json"), JSON.stringify(ledger));
  console.log("data.js", (dataJs.length / 1024).toFixed(0) + "KB, ledger trades:", ledger.trades.length,
    "open:", ledger.trades.filter(t => t.op === 1).length);
  console.log("today:", mn.today.pairs.length, "对 /", mn.today.longonly.length, "只 /", mn.today.newpicks.length, "次新");
  console.log("台账: LS cum", mn.pos.stats.LS.cum, "LO cum", mn.pos.stats.LO.cum, "曲线点", mn.pos.curve.LS.days.length);
})().catch(e => { console.error("FATAL", e); process.exit(1); });
