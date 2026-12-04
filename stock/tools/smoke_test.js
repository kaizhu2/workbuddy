/* Node 冒烟测试：真实抓取样本数据 → 引擎全流程 → 校验 MN 结构与数值合理性 */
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

// 样本代码集：台账代码 + 芯片股 + 若干配对对腿（覆盖各板块）
const codes = new Set();
ledger.trades.forEach(t => { codes.add(t.lc); if (t.sc) codes.add(t.sc); });
["00700", "09633", "02318", "00883", "09988", "01299", "02382", "02400", "01347", "00981", "01810", "03690"].forEach(c => codes.add(c));
// 各板块挑一些
const bySec = {};
for (const [c, u] of Object.entries(CFG.uni)) { (bySec[u[2]] = bySec[u[2]] || []).push(c); }
for (const [sec, list] of Object.entries(bySec)) {
  list.slice(0, 6).forEach(c => codes.add(c));
}
// 若干配对（两腿都要）
let pairN = 0;
for (const [c, p] of Object.entries(CFG.pool)) {
  for (const e of [...p.long, ...p.short]) {
    codes.add(e[0]); codes.add(e[1]); pairN++;
    if (pairN > 60) break;
  }
  if (pairN > 60) break;
}
const list = [...codes];
console.log("样本代码数:", list.length);

(async () => {
  const t0 = Date.now();
  const data = await LD.fetchAll(list, { concurrency: 8, onProgress: (d, n) => process.stdout.write(`\rK线 ${d}/${n}   `) });
  console.log("\n抓取完成", Object.keys(data.bars).length, "只, 失败:", data.fail.length, `${((Date.now() - t0) / 1000).toFixed(1)}s`);
  if (data.fail.length) console.log("失败列表:", data.fail.join(","));

  // 交易日轴
  const dset = {};
  for (const c in data.bars) for (const d of data.bars[c].d) dset[d] = 1;
  const axis = Object.keys(dset).sort();
  const ldate = axis[axis.length - 1];
  console.log("最新交易日:", ldate);

  const mn = LE.computeAll({ cfg: CFG, bars: data.bars, quotes: data.quotes, ledger, ldate, axis });

  /* ---------------- 校验 ---------------- */
  const P = [];
  const ok = (name, cond, extra) => { P.push([name, cond, extra]); };
  ok("asof", mn.asof === ldate, mn.asof);
  ok("shape.rows 非空", mn.shape.rows.length > 20, String(mn.shape.rows.length));
  ok("shape.scols 29 列", mn.shape.scols.length === 29);
  ok("pairs 索引数", Object.keys(mn.pairs).length > 40, String(Object.keys(mn.pairs).length));
  const q0 = mn.pairs["00700"];
  ok("00700 有配对", q0 && (q0.long.length || q0.short.length), JSON.stringify((q0.long[0] || q0.short[0] || []).slice(0, 6)));
  const pkLens = new Set();
  for (const c in mn.pairs) for (const k of ["long", "short"]) mn.pairs[c][k].forEach(e => pkLens.add(e.length));
  ok("配对条目 28 字段", [...pkLens].every(l => l === 28), [...pkLens].join(","));
  // shape 行结构
  const r0 = mn.shape.rows[0];
  ok("shape 行 16 列", r0.length === 16);
  ok("lp 是 z 序列(≥60点)", Array.isArray(r0[0]) && r0[0].length >= 60, String(r0[0].length));
  ok("lg 行 29 列", r0[2].length === 29);
  ok("sc 在合理范围", Math.abs(r0[2][9]) < 5, String(r0[2][9]));
  // today
  ok("today.pairs 有候选", mn.today.pairs.length > 0, JSON.stringify(mn.today.pairs[0] ? [mn.today.pairs[0].long_code, mn.today.pairs[0].short_code, mn.today.pairs[0].z, mn.today.pairs[0].alpha] : []));
  ok("today.longonly ≈11 板块", mn.today.longonly.length >= 8, String(mn.today.longonly.length));
  ok("today.longonly 权重和", Math.abs(mn.today.longonly.reduce((a, p) => a + (p.weight || 0), 0) - 1) < 0.2);
  ok("newpicks 结构", mn.today.newpicks.every(x => x.long_code && x.short_code));
  // lonly
  const secs = Object.keys(mn.lonly).filter(k => !k.includes("__"));
  ok("lonly 11 板块", secs.length === 11, secs.join(","));
  const meta0 = mn.lonly[secs[0] + "__meta"];
  ok("lonly meta", meta0 && meta0.n > 0, JSON.stringify(meta0));
  const pick0 = mn.lonly[secs[0]][0];
  ok("lonly pick 字段", pick0 && pick0.code && pick0.name && pick0.score != null && pick0.rsi != null, `${pick0.code} ${pick0.name} score=${pick0.score}`);
  // pos
  ok("pos 28 列", mn.pos.cols.length === 28);
  ok("pos.rows 非空", mn.pos.rows.length > 0, String(mn.pos.rows.length));
  ok("pos 开仓存在", mn.pos.rows.some(r => r[15] === 1), "open=" + mn.pos.rows.filter(r => r[15] === 1).length);
  ok("LS/LO stats", mn.pos.stats.LS && mn.pos.stats.LO && mn.pos.stats.LS.days >= 1, "cumLS=" + mn.pos.stats.LS.cum + " cumLO=" + mn.pos.stats.LO.cum);
  ok("曲线重建", mn.pos.curve.LS.days.length >= 1, "pts=" + mn.pos.curve.LS.days.length + " eq=" + mn.pos.curve.LO.eq.slice(-1)[0]);
  ok("lo_w 板块分布", mn.pos.lo_w.sec.length >= 8, JSON.stringify(mn.pos.lo_w.sec.slice(0, 3)));
  ok("台账幂等(首次维护后 last=ldate)", ledger.last_update_date === ldate, ledger.last_update_date);
  // flow
  ok("flow.stocks", mn.flow.stocks.length > 50, String(mn.flow.stocks.length));
  ok("flow FS/FL 标记", mn.flow.stocks.some(x => x.lab === "FS") && mn.flow.stocks.some(x => x.lab === "FL"), `FS=${mn.flow.market.n_fs} FL=${mn.flow.market.n_fl}`);
  ok("flow.sectors 带配对", mn.flow.sectors.some(s => s.pairs.length > 0));
  // regime
  ok("regime", mn.lofac.regime && mn.lofac.regime.bench > 0, JSON.stringify({ on: mn.lofac.regime.risk_on, bench: mn.lofac.regime.bench, ma: mn.lofac.regime.ma }));
  ok("bt 冻结", mn.bt && mn.bt.perf && mn.bt.perf.total === CFG.bt.perf.total, String(mn.bt.perf.total));
  ok("px 现价", mn.px["00700"] > 10, String(mn.px["00700"]));

  let fail = 0;
  for (const [name, cond, extra] of P) {
    if (!cond) fail++;
    console.log((cond ? " ✓ " : " ✗ ") + name + (extra !== undefined ? "  → " + extra : ""));
  }
  console.log(fail === 0 ? "\n全部通过 ✅" : `\n${fail} 项失败 ❌`);

  // 配对 z 与旧快照的粗对比（00700/02400 L1）
  const pk = LE;
  fs.writeFileSync("/tmp/mn_smoke.json", JSON.stringify({ asof: mn.asof, n_shape: mn.shape.rows.length, today: mn.today.pairs.length, pos: mn.pos.stats }, null, 1));
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.error("FATAL", e); process.exit(2); });
