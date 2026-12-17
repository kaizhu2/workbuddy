/* ============================================================================
 * technical/tools/build_scores.js — 全市场得分排名离线构建
 *
 * 流程（与实时分析页完全同一套引擎）：
 *   1) 股票池：HKEX「List of Securities」Equity 行（或 --pool 指定的 JSON）
 *   2) 腾讯批量行情 qt.gtimg.cn：中文名 + 总市值（亿港元），过滤 ≥300 亿
 *   3) 每只抓未复权日线（取最近 640 根），data.js.repair() 修复除权断层
 *   4) engine.js：19 项信号 × AI 权重 → comp；IS/HOLD 多空回测；筹码获利盘
 *   5) 写 technical/scores.json（GitHub Actions 每天早上 4:07 北京时间自动推送）
 *
 * 用法：
 *   python3 tools/pool_hkex.py            # 先生成 pool.json（可选，失败则回退）
 *   node tools/build_scores.js            # 全量构建
 *   node tools/build_scores.js --limit 5  # 只算前 5 只（调试）
 * ==========================================================================*/
"use strict";
const path = require("path");
const fs = require("fs");
const DIR = path.join(__dirname, "..");
global.window = {};                      // 各模块通过 window 挂载（与 build_live.js 同法）
require(path.join(DIR, "data.js"));
require(path.join(DIR, "engine.js"));
require(path.join(DIR, "analyze.js"));
const LD = global.window.LiveData;
const E = global.LiveEngine || global.window.LiveEngine;   // engine.js 挂在 globalThis 上
const A = global.window.LiveAnalyze;

const OUT = path.join(DIR, "scores.json");
const MV_FLOOR = 300;                    // 亿港元（默认；港股通模式可关闭）
const N_BARS = 640;                      // 与原快照一致的窗口
const CONC = 10;                         // 并发数
const QURL = "https://qt.gtimg.cn/q=";
const POOL_DEFAULT = path.join(__dirname, "pool.json");
const POOL_HK = path.join(__dirname, "pool_hkconnect.json");
// 港股通模式：股票池=港股通全部(排除ETF)，取消市值≥300亿门槛；默认开启。
const HK_MODE = process.env.HK_MODE !== "0";
const MV_FLOOR_ACTIVE = process.env.NO_MV_FLOOR === "1" ? 0 : (HK_MODE ? 0 : MV_FLOOR);

const args = process.argv.slice(2);
function argVal(k) { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; }
const LIMIT = argVal("--limit") ? +argVal("--limit") : 0;
const OUTPATH = argVal("--out") || OUT;
// 每日只更新行情/评分数据时可跳过历史回测（Sharpe/IC），沿用上次 scores.json 里的回测字段
const SKIP_BACKTEST = process.env.SKIP_BACKTEST === "1" || args.includes("--no-backtest");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJSON(url, tries = 3) {
  for (let t = 0; t < tries; t++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } catch (e) { if (t === tries - 1) throw e; await sleep(1200 * (t + 1)); }
  }
}

/* ---------- 1) 股票池 ---------- */
function loadPool() {
  // 港股通模式优先：pool_hkconnect.json（港股通全部股票，排除 ETF）
  if (HK_MODE && fs.existsSync(POOL_HK)) {
    const j = JSON.parse(fs.readFileSync(POOL_HK, "utf8"));
    if (Array.isArray(j.codes) && j.codes.length > 100) {
      console.log("pool: pool_hkconnect.json", j.codes.length, "只（港股通）");
      return j.codes;
    }
  }
  // 其次用 pool.json（由 pool_hkex.py 从 HKEX 列表生成）
  if (fs.existsSync(POOL_DEFAULT)) {
    const j = JSON.parse(fs.readFileSync(POOL_DEFAULT, "utf8"));
    if (Array.isArray(j.codes) && j.codes.length > 100) {
      console.log("pool: pool.json", j.codes.length, "只");
      return j.codes;
    }
  }
  // 回退：沿用现有 scores.json 的代码（保证构建不因列表源失败而中断）
  if (fs.existsSync(OUTPATH)) {
    const j = JSON.parse(fs.readFileSync(OUTPATH, "utf8"));
    const codes = j.rows.map((r) => r.code);
    console.log("pool: 回退到现有 scores.json", codes.length, "只（HKEX 列表不可用时请重跑 pool_hkex.py）");
    return codes;
  }
  throw new Error("没有可用股票池：先跑 python3 tools/pool_hkex.py 生成 pool.json");
}

/* ---------- 2) 批量行情：名称 + 总市值 ---------- */
async function fetchQuotes(codes) {
  const out = {};
  for (let i = 0; i < codes.length; i += 60) {
    const batch = codes.slice(i, i + 60);
    let txt = null;
    for (let t = 0; t < 3 && !txt; t++) {
      try {
        const r = await fetch(QURL + batch.map((c) => "hk" + c).join(","), { headers: { "User-Agent": "Mozilla/5.0" } });
        const buf = Buffer.from(await r.arrayBuffer());
        txt = new TextDecoder("gbk").decode(buf);   // 腾讯行情返回 GBK
        if (!txt.includes("~")) txt = null;
      } catch (e) { await sleep(1000 * (t + 1)); }
    }
    if (!txt) continue;
    for (const line of txt.split(";")) {
      const m = line.match(/v_hk(\d{5})="([^"]*)"/);
      if (!m) continue;
      const f = m[2].split("~");
      // f[1]=中文名 f[3]=现价 f[45]=总市值(亿港元)
      const mv = parseFloat(f[45]);
      out[m[1]] = { name: f[1] || "", price: parseFloat(f[3]), mv: isFinite(mv) ? +mv.toFixed(4) : null };
    }
    if ((i / 60) % 10 === 9) process.stdout.write(`  行情 ${Math.min(i + 60, codes.length)}/${codes.length}\n`);
  }
  return out;
}

/* ---------- 3) K线（未复权，最近 N_BARS 根） ---------- */
function fromISO(d, years) {
  const x = new Date(d);
  x.setFullYear(x.getFullYear() - years);
  return x.toISOString().slice(0, 10);
}

async function mapConc(items, conc, fn) {
  const results = new Array(items.length);
  let cur = 0;
  async function worker() {
    while (cur < items.length) {
      const i = cur++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(conc, items.length) }, worker));
  return results;
}

/* ---------- 4) 单只计算（与 analyze.js 相同口径） ---------- */
function NUM(x) { return typeof x === "number" && isFinite(x); }
function rnd(x, d = 4) { return NUM(x) ? Math.round(x * 10 ** d) / 10 ** d : null; }
function idxOfDate(dates, t) { let lo = 0, hi = dates.length; while (lo < hi) { const m = (lo + hi) >> 1; if (dates[m] < t) lo = m + 1; else hi = m; } return lo; }
function lastIdxOnOrBefore(dates, t) { let lo = 0, hi = dates.length; while (lo < hi) { const m = (lo + hi) >> 1; if (dates[m] <= t) lo = m + 1; else hi = m; } return lo - 1; }
function pctileOfLast(arr) {
  const cur = arr[arr.length - 1];
  if (!NUM(cur)) return null;
  let less = 0, tot = 0;
  for (const v of arr) { if (!NUM(v)) continue; tot++; if (v < cur) less++; }
  return tot ? (less / tot) * 100 : null;
}

let benchCache = null;
async function getBench() {
  if (!benchCache) {
    const bdf = await LD.bench();
    benchCache = bdf;
  }
  return benchCache;
}

const KEY_EXEC = A.EXEC;

async function buildOne(code, q, bdf, prevRow) {
  const sym = "hk" + code;
  const raw = await LD.fullHistory(sym, fromISO(new Date(), 3.6));
  if (!raw || !raw.length) throw new Error("no bars");
  const rows = raw.slice(-N_BARS);
  const df = LD.repair(rows);
  if (df.n < 300) throw new Error("bars<300");

  const benchClose = LD.alignBench(bdf, df.index);
  const o = E.prep(df, benchClose);
  const last = df.n - 1;
  const dates = df.index;

  // ---- 核心 7 纯技术因子 × ICIR 收缩权重 → comp（全实时无滞后）----
  const cache = {};
  for (const nm in E.SIGNALS) cache[nm] = E.scoreSeries(o, E.SIGNALS[nm][1]);
  const comp = (function () {
    const n = o.Close.length;
    const tot = new Array(n).fill(0), ws = new Array(n).fill(0);
    for (const nm in A.W_TECH_CORE) {
      const wt = A.W_TECH_CORE[nm];
      if (!NUM(wt) || wt === 0) continue;
      const aw = Math.abs(wt);
      const s = cache[nm];
      for (let i = 0; i < n; i++) if (s && NUM(s[i])) { tot[i] += s[i] * wt; ws[i] += aw; }
    }
    return tot.map((x, i) => (ws[i] > 0 ? x / ws[i] : NaN));
  })();

  // ---- 回测窗口（SKIP_BACKTEST=1 时跳过，沿用上次结果；新股无旧值则留空，绝不重跑）----
  let btLong = { IS: null, HOLD: null }, btLS = { IS: null, HOLD: null }, icHold = null;
  if (SKIP_BACKTEST) {
    const P = prevRow || {};
    btLong = {
      IS: P.sharpe_is == null ? null : { Sharpe: P.sharpe_is },
      HOLD: P.sharpe_hold == null ? null : { Sharpe: P.sharpe_hold, CAGR: P.cagr_hold, MaxDD: P.mdd_hold }
    };
    btLS = {
      IS: P.sharpe_ls_is == null ? null : { Sharpe: P.sharpe_ls_is },
      HOLD: P.sharpe_ls_hold == null ? null : { Sharpe: P.sharpe_ls_hold }
    };
    icHold = P.ic_hold == null ? null : P.ic_hold;
  } else {
    const isA = idxOfDate(dates, A.IS_START), isB = lastIdxOnOrBefore(dates, A.IS_END);
    const hA = idxOfDate(dates, A.HOLD_START), hB = last;
    const bt = (a, b, mode, band) => {
      if (b <= a) return null;
      const r = E.run(comp, df, a, b, mode, band, KEY_EXEC.cost_bp);
      if (!r) return null;
      const out = {};
      for (const k in r) out[k] = rnd(r[k], 2);
      return out;
    };
    btLong = { IS: bt(isA, isB, "long", KEY_EXEC.long_band), HOLD: bt(hA, hB, "long", KEY_EXEC.long_band) };
    btLS = { IS: bt(isA, isB, "longshort", KEY_EXEC.ls_band), HOLD: bt(hA, hB, "longshort", KEY_EXEC.ls_band) };
    const v = E.icOf(comp, df, hA, hB, 5, o._bench);
    icHold = NUM(v) ? rnd(v, 4) : null;
  }

  // ---- 状态（统一 5 档结论阈值）----
  const compNow = comp[last];
  const st = A.stateOfScore(compNow);

  // ---- 常规指标 ----
  const close = o.Close[last];
  const prev = last > 0 ? o.Close[last - 1] : NaN;
  const yrs = +dates[last].slice(0, 4);
  const cut = (yrs - 1) + "-12-31";
  const k0 = lastIdxOnOrBefore(dates, cut);
  const retYTD = k0 >= 0 && NUM(o.Close[k0]) && o.Close[k0] !== 0 ? rnd((close / o.Close[k0] - 1) * 100, 1) : null;
  const maDist = (p) => { const m = o["ma" + p][last]; return NUM(m) && m !== 0 ? rnd((close / m - 1) * 100, 1) : null; };
  // 52 周高点（保留在 JSON 里，页面上不再展示该列）
  let hi52 = -Infinity;
  const yA = idxOfDate(dates, (yrs - 1) + "-" + dates[last].slice(5));
  for (let j = Math.max(0, yA); j <= last; j++) if (o.High[j] > hi52) hi52 = o.High[j];
  let chipProfit = null;
  try { chipProfit = E.chipStructure(df, 500, 48).profit_ratio; } catch (e) { /* 极端分布时置空 */ }

  return {
    code,
    name: q.name || code,
    mv: q.mv,
    close: rnd(close, 2),
    chg_pct: NUM(prev) && prev !== 0 ? rnd((close / prev - 1) * 100, 2) : null,
    ret_YTD: retYTD,
    from_52h: NUM(hi52) && hi52 !== 0 ? rnd((close / hi52 - 1) * 100, 1) : null,
    rsi: rnd(o.rsi14[last], 1),
    adx: rnd(o.adx[last], 1),
    ma20_dist: maDist(20),
    ma60_dist: maDist(60),
    comp: rnd(compNow, 4),
    comp_tech: rnd(compNow, 4),
    tech_state: st,
    comp_pctile: (() => { const p = pctileOfLast(comp); return p == null ? null : rnd(p, 0); })(),
    state: st,
    chip_profit: NUM(chipProfit) ? chipProfit : null,
    sharpe_is: btLong.IS ? btLong.IS.Sharpe : null,
    sharpe_ls_is: btLS.IS ? btLS.IS.Sharpe : null,
    sharpe_hold: btLong.HOLD ? btLong.HOLD.Sharpe : null,
    sharpe_ls_hold: btLS.HOLD ? btLS.HOLD.Sharpe : null,
    cagr_hold: btLong.HOLD ? btLong.HOLD.CAGR : null,
    mdd_hold: btLong.HOLD ? btLong.HOLD.MaxDD : null,
    ic_hold: icHold,
    last_date: dates[last],
    bars: df.n,
    sector: null          // 由主流程按名称/沿用旧值填充
  };
}

/* ---------- 板块分类：沿用旧值 → 关键词启发 → 其他 ---------- */
function classify(code, name, prevMap) {
  if (prevMap[code]) return prevMap[code];
  const s = name || "";
  if (/银行/.test(s)) return "银行";
  if (/保险/.test(s)) return "保险";
  if (/证券|国泰君安|海通|招商证券|中信|华泰|广发|中金|金融|资本|投资/.test(s)) return "综合金融";
  if (/药|医|生物|健康|保健|制药|医疗/.test(s)) return "医药";
  if (/电讯|电信|通讯|通信|移动|联通|电信/.test(s)) return "电讯";
  if (/科技|软件|信息|数据|网络|互联网|云|半导体|电子|智能/.test(s)) return "科技/互联网";
  if (/地产|置业|房产|土地|建设|基建|物业/.test(s)) return "地产/收租";
  if (/汽车|工业|机械|重工|制造|零部件/.test(s)) return "汽车/工业";
  if (/石油|能源|煤|矿|黄金|金属|钢|铝|铜|有色|资源|化工/.test(s)) return "能源/资源";
  if (/零售|百货|消费|食品|饮品|啤酒|乳|超市|餐饮|体育|服饰|品牌/.test(s)) return "消费/零售";
  if (/公路|交通|机场|港口|铁路|航空|航运|电力|燃气|水务|公用|环保|电能|发电/.test(s)) return "公用/交通";
  return "其他";
}

/* ---------- main ---------- */
(async () => {
  const t0 = Date.now();
  // 上次结果始终读真实的 scores.json（即使本次 --out 到别处），用于沿用回测字段/板块
  const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : null;
  const prevSector = {}, prevByCode = {};
  if (prev) prev.rows.forEach((r) => { if (r.sector) prevSector[r.code] = r.sector; prevByCode[r.code] = r; });

  let codes = loadPool();
  console.log("抓取批量行情 …");
  const quotes = await fetchQuotes(codes);
  const scanned = Object.keys(quotes).length;
  // 港股通模式：只要能拉到日线的都纳入（不按市值剔除）；否则沿用市值门槛
  const pool = Object.keys(quotes)
    .filter((c) => MV_FLOOR_ACTIVE <= 0 ? true : (quotes[c].mv && quotes[c].mv >= MV_FLOOR_ACTIVE))
    .sort((a, b) => (quotes[b].mv || 0) - (quotes[a].mv || 0));
  console.log(`行情 ${scanned} 只，${MV_FLOOR_ACTIVE > 0 ? '市值 ≥ ' + MV_FLOOR_ACTIVE + ' 亿：' : '港股通全部：'}${pool.length} 只`);

  const bdf = await getBench();
  const target = LIMIT ? pool.slice(0, LIMIT) : pool;
  const rows = [], skipped = [];
  let done = 0;
  await mapConc(target, CONC, async (code) => {
    try {
      const row = await buildOne(code, quotes[code], bdf, prevByCode[code]);
      row.sector = classify(code, row.name, prevSector);
      rows.push(row);
    } catch (e) {
      skipped.push({ code, why: String(e.message || e).slice(0, 40) });
    }
    done++;
    if (done % 25 === 0 || done === target.length)
      process.stdout.write(`\r计算 ${done}/${target.length}（跳过 ${skipped.length}）`);
  });
  console.log("");

  // rank_pct：在本表样本内的评分百分位
  const comps = rows.map((r) => r.comp);
  rows.forEach((r) => {
    if (!NUM(r.comp)) { r.rank_pct = null; return; }
    const below = rows.filter((x) => NUM(x.comp) && x.comp < r.comp).length;
    r.rank_pct = +(below / rows.length * 100).toFixed(1);
  });
  rows.sort((a, b) => (b.comp || -9) - (a.comp || -9));

  const asof = rows.map((r) => r.last_date).sort().pop();
  const now = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false
  }).format(new Date());

  const out = {
    generated: now,
    asof,
    mv_floor: MV_FLOOR_ACTIVE * 1e8,
    mv_floor_yi: MV_FLOOR_ACTIVE,
    universe: HK_MODE ? "hkconnect-stock" : "hkex-all",
    n_scanned: scanned,
    n_pool: pool.length,
    n: rows.length,
    n_skip: skipped.length,
    note: HK_MODE
      ? "股票池=港股通全部股票（排除 ETF），来自港股通持股看板；由 GitHub Actions 每日收盘后自动构建推送。综合评分 comp_v2 为 41 因子科学 ICIR 模型快照（港股通全样本基准）；回测字段沿用上次结果，不重跑。"
      : "由 GitHub Actions 每天早上 4:07（北京时间）自动构建并推送；市值取自腾讯行情总市值字段（亿港元）；日线为未复权 640 根，走与实时分析页相同的复权修复与 19 项信号权重。",
    skipped,
    rows
  };
  fs.writeFileSync(OUTPATH, JSON.stringify(out));
  console.log(`完成：${rows.length} 只 · 行情至 ${asof} · ${((Date.now() - t0) / 1000).toFixed(0)}s → ${path.basename(OUTPATH)}`);
  if (skipped.length) console.log("跳过:", skipped.map((s) => s.code + "(" + s.why + ")").join(", "));
})().catch((e) => { console.error("FATAL", e); process.exit(1); });
