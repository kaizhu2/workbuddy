/* 港股通持股看板 */
// GitHub 更新触发: token 仅存于当前会话(sessionStorage), 不明文写入代码
const GH_TOKEN = () => { try { return sessionStorage.getItem("hk_gh_token") || ""; } catch (e) { return ""; } };
const UPDATE_API = "https://api.github.com/repos/kaizhu2/workbuddy/actions/workflows/hkconnect-update.yml/dispatches";
const $ = id => document.getElementById(id);
const fmtN = (v, d = 2) => (v === null || v === undefined || isNaN(v)) ? "—" :
  Number(v).toLocaleString("zh-CN", { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtPct = v => (v === null || v === undefined || isNaN(v)) ? "—" :
  (v > 0 ? "+" : "") + fmtN(v, 2) + "%";
const cls = v => (v > 0 ? "up" : v < 0 ? "down" : "");
const PALETTE = ["#2b5f8a", "#c8322b", "#a9812f", "#5b4a8a", "#1f8a5f", "#b0553a", "#3a7a8c", "#7a3a5c"];
/* 拆合股/供股保护的日净流入计算(亿港元), 与 build_data.py 严格一致 */
function hkFlowDelta(sh, r, p, i) {
  if (!sh || !p || i < 1 || !sh[i] || !p[i] || sh[i - 1] === null || sh[i - 1] === undefined || sh[i - 1] <= 0) return 0;
  const shRatio = sh[i] / sh[i - 1];
  if ((shRatio <= 0.55 || shRatio >= 1.8) && r && r[i] > 0 && r[i - 1] > 0 && Math.abs(r[i] - r[i - 1]) < 5) {
    return ((r[i] - r[i - 1]) / r[i]) * sh[i] * p[i] / 1e8;
  }
  return (sh[i] - sh[i - 1]) * p[i] / 1e8;
}
window.hkFlowDelta = hkFlowDelta;

let META = null, SERIES = null, SECTOR = null, ANA = null;
let dates = [], stockMeta = [], byCode = {};
let picked = [];            // 选中个股 code 数组 (≤5)
let updCache = null;        // localStorage 增量 {dates:[...], ratio:{}, shares:{}, close:{}, meta:[...]}
const SKEY = "hkconnect_ui_v1";   // 查询状态持久化 key
let stateReady = false;           // 恢复完成前不写入，避免初始化覆盖已存状态

/* ---------- 层级/筛选控件状态 ---------- */
function flowLvl() { const r = document.querySelector('input[name="flowLvl"]:checked'); return r ? +r.value : 2; }
function sigLvl() { const r = document.querySelector('input[name="sigLvl"]:checked'); return r ? +r.value : 2; }
function sigFilter() { return [...document.querySelectorAll("#sigFilters input:checked")].map(x => x.dataset.g); }

/* ---------- 查询状态持久化: 刷新/重开后恢复上次查询 ---------- */
function saveState() {
  if (!stateReady) return;
  try {
    if (document.body.dataset.page === "strategy") {
      // 交易策略页: 只保存板块意义层级/筛选
      const st = JSON.parse(localStorage.getItem(SKEY) || "{}");
      st.sl = sigLvl(); st.sf = sigFilter();
      localStorage.setItem(SKEY, JSON.stringify(st));
      return;
    }
    const ds = allDates();
    const ids = ["showRatio", "showPrice", "normPrice", "showVal", "showFlow", "showOwn"];
    localStorage.setItem(SKEY, JSON.stringify({
      picked,
      secs: [...sectorsSel], inds: [...industriesSel],
      d0: ds[+$("dStart").value] || null, d1: ds[+$("dEnd").value] || null,
      tg: ids.map(id => $(id) ? $(id).checked : true),
      fl: flowLvl(), sl: sigLvl(), sf: sigFilter(),
    }));
  } catch (e) { }
}
function restoreState() {
  let st = null;
  try { st = JSON.parse(localStorage.getItem(SKEY) || "null"); } catch (e) { }
  if (!st) return false;
  picked = (st.picked || []).filter(c => metaFor(c)).slice(0, 5);
  // 恢复后必须重绘个股标签, 否则 picked 有值但 chips 为空 → 看不到、无法清空、且分类模式被个股模式抢占
  renderChips();
  // 个股与分类互斥: 旧状态若两者都有, 以个股为准, 不恢复分类勾选
  if (!picked.length) {
    (st.secs || []).forEach(s => { if (s !== "其他") sectorsSel.add(s); });
    (st.inds || []).forEach(v => { const k = normIndKey(v); if (k && k !== "其他" && !k.startsWith("其他|")) industriesSel.add(k); });
  }
  // 同步勾选框 UI
  document.querySelectorAll("#sectorChecks input").forEach(cb => { if (sectorsSel.has(cb.dataset.sec)) cb.checked = true; });
  document.querySelectorAll("#industryChecks input").forEach(cb => { if (industriesSel.has(cb.dataset.key)) cb.checked = true; });
  // 显示开关
  const ids = ["showRatio", "showPrice", "normPrice", "showVal", "showFlow", "showOwn"];
  (st.tg || []).forEach((v, k) => { if (ids[k] && $(ids[k])) $(ids[k]).checked = !!v; });
  // 行业层级 / 评级筛选
  if (st.fl) { const r = document.querySelector(`input[name="flowLvl"][value="${st.fl}"]`); if (r) r.checked = true; }
  if (st.sl) { const r = document.querySelector(`input[name="sigLvl"][value="${st.sl}"]`); if (r) r.checked = true; }
  if (Array.isArray(st.sf) && st.sf.length) document.querySelectorAll("#sigFilters input").forEach(x => { x.checked = st.sf.includes(x.dataset.g); });
  // 滑块按日期字符串定位（数据更新后索引会漂移，用日期更稳）
  const ds = allDates();
  const idx = d => ds.indexOf(d);
  const a = idx(st.d0), b = idx(st.d1);
  if (a >= 0) $("dStart").value = a;
  if (b >= 0) $("dEnd").value = b;
  syncSliders();
  return picked.length > 0 || sectorsSel.size > 0 || industriesSel.size > 0;
}

function allDates() {
  const base = dates;
  return updCache && updCache.dates.length ? base.concat(updCache.dates) : base;
}
function mergeArr(key, code) {
  const base = (SERIES[key] && SERIES[key][code]) || [];
  if (updCache && updCache[key] && updCache[key][code]) return base.concat(updCache[key][code]);
  return base;
}
function seriesFor(code) {
  return { ratio: mergeArr("ratio", code), shares: mergeArr("shares", code), close: mergeArr("close", code) };
}
function metaFor(code) {
  return (updCache && updCache.meta.find(m => m.c === code)) || byCode[code];
}

/* ---------- 数据加载 ---------- */
async function loadAll() {
  const [m, s, sec, a] = await Promise.all([
    fetch("data/meta.json").then(r => r.json()),
    fetch("data/series.json").then(r => r.json()),
    fetch("data/sector.json").then(r => r.json()),
    fetch("data/analysis.json").then(r => r.json()),
  ]);
  META = m; SERIES = s; SECTOR = sec; ANA = a;
  dates = s.dates; stockMeta = m.stocks;
  stockMeta.forEach(x => byCode[x.c] = x);
  try { updCache = JSON.parse(localStorage.getItem("hkconnect_upsert") || "null"); } catch (e) { updCache = null; }
  // 本地增量里的新标的并入 byCode, 保证恢复的选股可解析
  if (updCache && updCache.meta) updCache.meta.forEach(x => { if (!byCode[x.c]) byCode[x.c] = x; });
}

/* ---------- KPI ---------- */
function renderKPI() {
  const ds = allDates(), n = ds.length;
  let totVal = 0, totDen = 0;
  const vals = {};   // 上次值
  stockMeta.forEach(m => {
    const s = mergeArr("shares", m.c), p = mergeArr("close", m.c), r = mergeArr("ratio", m.c);
    const v = s[n - 1], pr = p[n - 1];
    if (v && pr) {
      totVal += v * pr / 1e8;
      if (r[n - 1]) totDen += v * pr / (r[n - 1] / 100) / 1e8;
    }
  });
  // 全市场近N日净流入: 直接取 sector.json 中的全口径 ALL.flow (修复原遍历全部一/二级键导致重复统计~3倍的bug)
  function allMarketFlow(k) {
    const fl = (SECTOR && SECTOR.sector && SECTOR.sector.ALL && SECTOR.sector.ALL.flow) || [];
    let f = 0;
    for (let i = Math.max(1, fl.length - k); i < fl.length; i++) f += fl[i] || 0;
    return f;
  }
  const f5 = allMarketFlow(5), f30 = allMarketFlow(30);
  const nStock = stockMeta.filter(m => m.t === "stock").length;
  const nEtf = stockMeta.filter(m => m.t === "etf").length;
  const ownPct = totDen > 0 ? totVal / totDen * 100 : null;
  $("kpis").innerHTML = [
    ["港股通持仓总额", fmtN(totVal, 0) + " 亿", "全量口径 · 最新交易日", ""],
    ["整体南向占比", fmtN(ownPct, 2) + "%", "Σ(南向市值)/Σ(全市值)", ""],
    ["近5日净流入", fmtN(f5, 0) + " 亿", cls(f5) ? "南向资金动能" : "", cls(f5)],
    ["近30日净流入", fmtN(f30, 0) + " 亿", "月度资金方向", cls(f30)],
    ["覆盖标的", `${nStock} 股 + ${nEtf} ETF`, `区间 ${ds[0]} ~ ${ds[n - 1]}`, ""],
  ].map(k => `<div class="kpi"><div class="l">${k[0]}</div><div class="v ${k[3]}">${k[1]}</div><div class="s">${k[2]}</div></div>`).join("");
  $("hdmeta").innerHTML = `数据区间<br><b class="num">${ds[0]} ~ ${ds[n - 1]}</b>${updCache ? "<br>含本地增量" : ""}`;
}

/* ---------- 个股选择 ---------- */
function initStockInput() {
  const inp = $("stockInput");
  const dl = $("stockList");
  dl.innerHTML = stockMeta.map(m => `<option value="${m.c}">${m.n} · ${m.s}</option>`).join("");
  inp.addEventListener("change", () => {
    const q = inp.value.trim();
    if (!q) return;
    let c = null;
    const digits = q.replace(/\D/g, "");
    if (digits) {
      const p5 = digits.padStart(5, "0");
      if (byCode[p5]) c = p5;
    }
    if (!c) {
      const m = stockMeta.find(x => x.n === q) || stockMeta.find(x => x.n.includes(q));
      if (m) c = m.c;
    }
    if (!c) { inp.value = ""; return; }
    addPick(c); inp.value = "";
  });
  renderChips();
}
function addPick(c) {
  if (picked.includes(c)) return;
  if (picked.length >= 5) { toast("最多同时选择 5 个代码"); return; }
  // 个股与分类两种模式互斥: 添加个股时清空已勾选的行业
  sectorsSel.clear(); industriesSel.clear();
  document.querySelectorAll("#sectorChecks input, #industryChecks input").forEach(x => x.checked = false);
  picked.push(c);
  renderChips(); renderChart(); saveState();
}
function renderChips() {
  $("stockChips").innerHTML = picked.map(c => {
    const m = byCode[c];
    return `<span class="chip">${c} ${m ? m.n : ""}<span class="x" data-c="${c}">✕</span></span>`;
  }).join("");
  $("stockChips").querySelectorAll(".x").forEach(x => x.onclick = () => {
    picked = picked.filter(k => k !== x.dataset.c); renderChips(); renderChart(); saveState();
  });
}
function toast(msg) {
  const el = $("live");
  el.textContent = msg;
  setTimeout(() => { if (el.textContent === msg) el.textContent = ""; }, 2600);
}

/* ---------- 分类勾选 ---------- */
let sectorsSel = new Set(), industriesSel = new Set();
function initCategoryChecks() {
  const secOrder = [], secMap = {};
  stockMeta.forEach(m => {
    if (m.t === "etf" || m.s === "其他") return;  // "其他"不作为可勾选分类
    if (!secMap[m.s]) { secMap[m.s] = []; secOrder.push(m.s); }
    secMap[m.s].push(m.i || "未细分");
  });
  const secHtml = secOrder.sort().map(s =>
    `<label class="ck"><input type="checkbox" data-sec="${s}"> ${s}</label>`).join("");
  $("sectorChecks").innerHTML = secHtml +
    `<label class="ck"><input type="checkbox" data-sec="ETF"> ETF</label>`;
  // 二级分类: 按一级排序列出; 勾选状态用「一级|二级」复合键, 同名二级行业(如 Textiles 同时属于可选消费与工业)不会互相干扰
  const indList = [];
  secOrder.sort().forEach(s => {
    [...new Set(secMap[s])].sort().forEach(i => indList.push({ s, i }));
  });
  $("industryChecks").innerHTML = indList.map(x =>
    `<label class="ck"><input type="checkbox" data-key="${x.s}|${x.i}" data-ind="${x.i}" data-parent="${x.s}"> ${x.i}</label>`).join("") +
    `<label class="ck"><input type="checkbox" data-key="ETF" data-ind="ETF" data-parent="ETF"> ETF</label>`;

  $("sectorChecks").querySelectorAll("input").forEach(cb => cb.onchange = () => {
    const s = cb.dataset.sec;
    // 勾选分类即切到分类模式: 清掉个股, 避免个股模式抢占导致行业数据不显示
    if (cb.checked && picked.length) { picked = []; renderChips(); }
    if (s === "ETF") { cb.checked ? sectorsSel.add("ETF") : sectorsSel.delete("ETF"); }
    else {
      if (cb.checked) {
        sectorsSel.add(s);
        $("industryChecks").querySelectorAll(`input[data-parent="${s}"]`).forEach(x => { x.checked = true; industriesSel.add(x.dataset.key); });
      } else {
        sectorsSel.delete(s);
        $("industryChecks").querySelectorAll(`input[data-parent="${s}"]`).forEach(x => { x.checked = false; industriesSel.delete(x.dataset.key); });
      }
    }
    renderChart(); saveState();
  });
  $("industryChecks").querySelectorAll("input").forEach(cb => cb.onchange = () => {
    const k = cb.dataset.key;
    // 勾选分类即切到分类模式: 清掉个股, 避免个股模式抢占导致行业数据不显示
    if (cb.checked && picked.length) { picked = []; renderChips(); }
    cb.checked ? industriesSel.add(k) : industriesSel.delete(k);
    renderChart(); saveState();
  });
}
/* 同名二级行业集合(出现在多个一级之下), 图表聚合键需带一级前缀 */
function dupIndustries() {
  const seen = {};
  stockMeta.forEach(m => { if (m.t === "stock" && m.i) (seen[m.i] = seen[m.i] || new Set()).add(m.s); });
  return new Set(Object.keys(seen).filter(i => seen[i].size > 1));
}
function splitKey(k) { const p = k.split("|"); return [p[0], p.slice(1).join("|")]; }
/* 旧版状态(纯行业名)迁移为复合键; 同名行业无法判属, 丢弃 */
function normIndKey(v) {
  if (!v || v === "ETF" || v.includes("|")) return v;
  const ss = new Set(stockMeta.filter(m => m.t === "stock" && m.i === v).map(m => m.s));
  return ss.size === 1 ? [...ss][0] + "|" + v : null;
}
function selectedGroups() {
  const dup = dupIndustries();
  let g = [...sectorsSel];
  industriesSel.forEach(k => {
    if (k === "ETF") { if (!g.includes("ETF")) g.push("ETF"); return; }
    const [s, i] = splitKey(k);
    if (!s || !i || sectorsSel.has(s)) return;   // 已勾选一级时由一级组展示
    g.push(dup.has(i) ? `${s}|${i}` : i);        // 重名行业用带前缀的聚合键, 其余用行业名
  });
  return g.slice(0, 6);
}

/* ---------- 时间滑块 (上下两组联动, 每组一条双端滑块) ---------- */
function initSliders() {
  const n = allDates().length - 1;
  [["dStart", "dEnd"], ["dStart2", "dEnd2"]].forEach(([s, e]) => {
    $(s).max = n; $(e).max = n;
    // 两端不可交叉: 拖动时把越界的一端夹回另一端
    $(s).oninput = () => { if (+$(s).value > +$(e).value) $(s).value = $(e).value; syncSliders(s); };
    $(e).oninput = () => { if (+$(e).value < +$(s).value) $(e).value = $(s).value; syncSliders(e); };
  });
  $("dEnd").value = n; $("dEnd2").value = n;
  syncSliders();
}

// 更新一条双端滑块的选中区间高亮与手柄层级
function paintDual(sId, eId, a, b, n) {
  const wrap = $(sId) && $(sId).closest(".dual-range");
  if (!wrap) return;
  const fill = wrap.querySelector(".track-fill");
  fill.style.left = (n ? (a / n) * 100 : 0) + "%";
  fill.style.right = (n ? (1 - b / n) * 100 : 0) + "%";
  // 起始端进入右半区时置于上层, 保证两端手柄始终可抓到
  $(sId).style.zIndex = a > n / 2 ? 5 : 3;
  $(eId).style.zIndex = 4;
}

function syncSliders(srcId) {
  const n = allDates().length - 1;
  // 正在拖动的一组为准 (第二组在净流入图下方); 未指定时回退到焦点/默认主图组
  const src2 = typeof srcId === "string" ? /2$/.test(srcId)
    : !!(document.activeElement && /^(dStart|dEnd)2$/.test(document.activeElement.id));
  let a = +(src2 ? $("dStart2").value : $("dStart").value);
  let b = +(src2 ? $("dEnd2").value : $("dEnd").value);
  if (a > b) { [a, b] = [b, a]; }
  a = Math.max(0, Math.min(n, a)); b = Math.max(0, Math.min(n, b));
  $("dStart").value = a; $("dEnd").value = b;
  $("dStart2").value = a; $("dEnd2").value = b;
  paintDual("dStart", "dEnd", a, b, n);
  paintDual("dStart2", "dEnd2", a, b, n);
  const ds = allDates();
  $("dStartLabel").textContent = ds[a];
  $("dEndLabel").textContent = ds[b];
  $("dStartLabel2").textContent = ds[a];
  $("dEndLabel2").textContent = ds[b];
  renderFlow();
  renderTopFlow();
  saveState();
}
function dateWindow() {
  return [Math.min(+$("dStart").value, +$("dEnd").value), Math.max(+$("dStart").value, +$("dEnd").value)];
}

/* ---------- 图表 ---------- */
let chart = null;
function renderChart() {
  const [i0, i1] = dateWindow();
  const ds = allDates();
  const x = ds.slice(i0, i1 + 1);
  if (!chart) chart = getChart($("chart"));
  if (!chart) return;
  const legend = [], series = [], yaxes = [];
  const wantRatio = $("showRatio").checked, wantPrice = $("showPrice").checked;
  const wantVal = $("showVal").checked, wantFlow = $("showFlow").checked, wantOwn = $("showOwn").checked;

  if (picked.length) {
    if (wantRatio) yaxes.push({ type: "value", name: "持仓比例 %", position: "left", axisLabel: { formatter: "{value}%" }, splitLine: { show: true, lineStyle: { color: "#eef1f4" } } });
    if (wantPrice) yaxes.push({ type: "value", name: $("normPrice") && $("normPrice").checked ? "均一化股价(起点=1)" : "股价(前复权)", position: "right", scale: true, splitLine: { show: false } });
    let li = 0;
    picked.forEach(c => {
      const s = seriesFor(c), m = metaFor(c) || {};
      const col = PALETTE[li++ % PALETTE.length];
      if (wantRatio && s.ratio.length) {
        series.push({ name: `${c} ${m.n || ""} 持仓%`, type: "line", data: s.ratio.slice(i0, i1 + 1), yAxisIndex: 0,
          symbol: "none", lineStyle: { width: 1.6, color: col }, itemStyle: { color: col }, connectNulls: true });
        legend.push(`${c} 持仓%`);
      }
      if (wantPrice && s.close.length) {
        let pdata = s.close.slice(i0, i1 + 1);
        const wantNorm = $("normPrice") && $("normPrice").checked;
        if (wantNorm) {
          // 均一化: 以滑块起始时间点为 1 (起点无数据时取窗口内首个有效值), 显示相对起点的累计涨跌
          let base = null;
          for (const v of pdata) { if (v !== null && v !== undefined) { base = v; break; } }
          if (base > 0) pdata = pdata.map(v => (v === null || v === undefined) ? null : +(v / base).toFixed(4));
        }
        series.push({ name: `${c} ${m.n || ""} 股价`, type: "line", data: pdata, yAxisIndex: yaxes.length - 1,
          symbol: "none", lineStyle: { width: 1.2, type: "dashed", color: col }, itemStyle: { color: col }, connectNulls: true,
          tooltip: { valueFormatter: v => v == null ? "—" : (wantNorm ? `${((v - 1) * 100).toFixed(2)}% (×${v.toFixed(3)})` : v) } });
        legend.push(`${c} 股价`);
      }
    });
    const normOn = $("normPrice") && $("normPrice").checked;
    $("chartNote").innerHTML = normOn
      ? `个股模式：实线=港股通持仓比例，虚线=<b>均一化股价</b>（滑块起始时间点=1，右轴为相对起点的倍数，tooltip 显示累计涨跌%）。所有股票在窗口起点均=1，拖动滑块后自动以新起点重新归一。`
      : `个股模式：实线=港股通持仓比例（占已发行股份%），虚线=股价（前复权，右轴）。${yaxes.length ? "" : "请在上方勾选要显示的曲线。"}`;
  } else if (selectedGroups().length) {
    const gs = selectedGroups();
    yaxes.push({ type: "value", name: "持仓市值(亿)", position: "left", scale: true, splitLine: { show: true, lineStyle: { color: "#eef1f4" } } });
    if (wantFlow || wantOwn) yaxes.push({ type: "value", name: "净流入(亿) / 占比%", position: "right", splitLine: { show: false } });
    let li = 0;
    gs.forEach(g => {
      const agg = SECTOR.sector[g];
      if (!agg) return;
      const lb = g.includes("|") ? g.replace("|", "·") : g;   // 重名行业带一级前缀展示
      const col = PALETTE[li++ % PALETTE.length];
      const v = agg.val.slice(i0, i1 + 1);
      const f = (agg.flow || []).slice(i0, i1 + 1);
      const own = v.map((x, k) => agg.den[i0 + k] ? x / agg.den[i0 + k] * 100 : null);
      if (wantVal) series.push({ name: `${lb} 持仓市值`, type: "line", data: v, yAxisIndex: 0, symbol: "none",
        lineStyle: { width: 1.8, color: col }, itemStyle: { color: col } }), legend.push(`${lb} 市值`);
      if (wantFlow) series.push({ name: `${lb} 净流入`, type: "bar", data: f, yAxisIndex: yaxes.length - 1,
        itemStyle: { color: col, opacity: 0.45 }, barMaxWidth: 6 }), legend.push(`${lb} 净流入`);
      if (wantOwn) series.push({ name: `${lb} 占比%`, type: "line", data: own.map(x => x && +x.toFixed(2)), yAxisIndex: yaxes.length - 1,
        symbol: "none", lineStyle: { width: 1.2, type: "dashed", color: col }, itemStyle: { color: col } }), legend.push(`${lb} 占比%`);
    });
    $("chartNote").innerHTML = `分类模式：实线=港股通持仓市值（亿港元，左轴），柱=日净流入（右轴），虚线=市值加权持仓比例。分组上限 6 个（先勾选优先）。`;
  } else {
    $("chartNote").textContent = "在上方输入个股代码或勾选分类后显示图表。";
    chart.clear();
    renderSelTable();
    return;
  }
  chart.setOption({
    backgroundColor: "transparent",
    animation: false,
    tooltip: { trigger: "axis", confine: true },
    legend: { type: "scroll", top: 0, textStyle: { fontSize: 11 } },
    grid: { left: 16, right: 18, top: 38, bottom: 24, containLabel: true },
    xAxis: { type: "category", data: x, boundaryGap: picked.length ? false : true, axisLabel: { fontSize: 10 } },
    yAxis: yaxes,
    dataZoom: [{ type: "inside" }],
    series,
  }, true);
  renderSelTable();
}

/* ---------- 所选个股统计表 ---------- */
function renderSelTable() {
  if (!picked.length) { $("selTable").innerHTML = ""; return; }
  const ds = allDates(), n = ds.length;
  const [i0, i1] = dateWindow();
  const head = "<tr><th>代码</th><th>名称</th><th>分类</th><th>最新持仓比例</th><th>Δ1日</th><th>Δ5日</th><th>Δ30日</th><th>Δ90日</th><th>窗口累计净流入(亿)</th><th>最新价</th></tr>";
  const rows = picked.map(c => {
    const m = metaFor(c) || {}, s = seriesFor(c);
    const r = s.ratio, p = s.close, sh = s.shares;
    const last = r[n - 1];
    const d = k => { const j = n - 1 - k; return (last !== null && r[j] !== null && last !== undefined && r[j] !== undefined) ? +(last - r[j]).toFixed(2) : null; };
    // 窗口累计净流入 = Σ Δ持股数 × 当日收盘价（L1 公司行为复权：识别拆合股/供股导致的总股本跳变，改用持仓比例变动还原真实净流入）
    let wf = 0;
    for (let i = Math.max(1, i0); i <= i1; i++) wf += hkFlowDelta(sh, r, p, i);
    return `<tr><td>${c}</td><td>${m.n || ""}</td><td>${m.s || ""} / ${m.i === "ETF" ? "ETF" : (m.i || "")}</td>
      <td>${fmtN(last)}%</td>
      <td class="${cls(d(1))}">${d(1) !== null ? (d(1) > 0 ? "+" : "") + d(1) + "pp" : "—"}</td>
      <td class="${cls(d(5))}">${d(5) !== null ? (d(5) > 0 ? "+" : "") + d(5) + "pp" : "—"}</td>
      <td class="${cls(d(30))}">${d(30) !== null ? (d(30) > 0 ? "+" : "") + d(30) + "pp" : "—"}</td>
      <td class="${cls(d(90))}">${d(90) !== null ? (d(90) > 0 ? "+" : "") + d(90) + "pp" : "—"}</td>
      <td class="${cls(wf)}"><b>${(wf > 0 ? "+" : "") + fmtN(wf, 1)}</b></td>
      <td>${fmtN(p[n - 1], 2)}</td></tr>`;
  }).join("");
  $("selTable").innerHTML = `<table class="itab">${head}${rows}</table>`;
}

/* ---------- 南向整体净流入 (柱=每日, 线=累计, 跟随滑块窗口) ---------- */
function padFlow(f) {
  const ds = allDates();
  f = f || [];
  if (f.length < ds.length) f = f.concat(Array(ds.length - f.length).fill(null));
  return f;
}
function getChart(el) {
  if (typeof echarts === "undefined") { el.innerHTML = '<div class="note-box">图表库 (ECharts) 加载失败，请检查网络或刷新页面。</div>'; return null; }
  return echarts.getInstanceByDom(el) || echarts.init(el);
}
let flowChartInst = null;
function renderFlow() {
  if (!SECTOR || !SECTOR.sector.ALL) return;
  const [i0, i1] = dateWindow();
  const ds = allDates();
  const flow = padFlow(SECTOR.sector.ALL.flow);
  const w = flow.slice(i0, i1 + 1);
  // 累计线自窗口起点归零: 在首日前插入 0 基准点
  const lead = i0 > 0 ? ds[i0 - 1] : "";
  const x = [lead, ...ds.slice(i0, i1 + 1)];
  let cum = 0;
  const cumArr = [0];
  w.forEach(v => { cum += (v || 0); cumArr.push(+cum.toFixed(1)); });
  const fc = getChart($("flowChart"));
  if (fc) fc.setOption({
    backgroundColor: "transparent", animation: false,
    tooltip: { trigger: "axis", confine: true },
    legend: { top: 0, textStyle: { fontSize: 11 } },
    grid: { left: 16, right: 18, top: 36, bottom: 24, containLabel: true },
    xAxis: { type: "category", data: x, axisLabel: { fontSize: 10 } },
    yAxis: [
      { type: "value", name: "日净流入(亿)", splitLine: { show: true, lineStyle: { color: "#eef1f4" } } },
      { type: "value", name: "累计(亿)", splitLine: { show: false } },
    ],
    dataZoom: [{ type: "inside" }],
    series: [
      { name: "每日净流入", type: "bar", data: [null, ...w.map(v => v === null ? null : +v.toFixed(2))],
        itemStyle: { color: p => (p.value > 0 ? "#c8322b" : p.value < 0 ? "#1f8a5f" : "#9aa4ad"), borderRadius: [2, 2, 0, 0] }, barMaxWidth: 5 },
      { name: "累计净流入", type: "line", data: cumArr, yAxisIndex: 1, symbol: "none",
        lineStyle: { width: 2, color: "#2b5f8a" }, itemStyle: { color: "#2b5f8a" },
        areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: "rgba(43,95,138,0.14)" }, { offset: 1, color: "rgba(43,95,138,0.01)" }]) } },
    ],
  }, true);
  // 汇总指标
  const valid = w.map((v, k) => ({ d: x[k], v })).filter(o => o.v !== null && o.v !== undefined);
  if (!valid.length) { $("flowTable").innerHTML = ""; return; }
  const total = valid.reduce((a, o) => a + o.v, 0);
  const inDays = valid.filter(o => o.v > 0).length;
  // GICS 行业累计净流入表 (一级/二级可切换, 从多到少, 点击展开成分股)
  const IND2SEC = {};
  META.stocks.forEach(m => { if (m.i) IND2SEC[m.i] = m.s || "其他"; });
  const lvl = flowLvl();
  const known = SECTOR.sectors.concat(["ALL", "ETF"]);
  let groups;
  if (lvl === 1) {
    groups = SECTOR.sectors.filter(s => SECTOR.sector[s]).concat(SECTOR.sector["ETF"] ? ["ETF"] : []);
  } else {
    groups = Object.keys(SECTOR.sector).filter(k => !known.includes(k));
  }
  const list = groups.map(k => {
    const g = SECTOR.sector[k] || {};
    const f = padFlow(g.flow).slice(i0, i1 + 1);
    const icum = f.reduce((a, b) => a + (b || 0), 0);
    const ir5 = f.slice(-5).reduce((a, b) => a + (b || 0), 0);
    const ival = (g.val || [])[Math.min(i1, (g.val || []).length - 1)];
    const sec = k === "ETF" ? "—" : (k.includes("|") ? splitKey(k)[0] : (IND2SEC[k] || "其他"));
    return { k, nm: k.includes("|") ? splitKey(k)[1] : k, sec, icum, ir5, ival };
  }).filter(o => (o.ival || 0) > 0 || Math.abs(o.icum) > 0.5);
  list.sort((a, b) => b.icum - a.icum);
  const parts = [];
  list.forEach(o => {
    const exp = expandedInds.has(o.k);
    parts.push(`<tr><td><b class="indlink" data-k="${o.k}">${o.nm}</b> <span class="arr">${exp ? "▾" : "▸"}</span></td><td>${o.sec}</td>
    <td class="${cls(o.icum)}"><b>${(o.icum > 0 ? "+" : "") + fmtN(o.icum, 1)} 亿</b></td>
    <td>${fmtN(total ? o.icum / total * 100 : 0, 1)}%</td>
    <td class="${cls(o.ir5)}">${(o.ir5 > 0 ? "+" : "") + fmtN(o.ir5, 1)} 亿</td>
    <td>${fmtN(o.ival, 0)}</td>
    <td class="${cls(o.icum)}">${o.icum > 0 ? "净流入" : o.icum < 0 ? "净流出" : "持平"}</td></tr>`);
    parts.push(`<tr class="subrow" data-for="${o.k}" style="display:${exp ? "" : "none"}"><td colspan="7"><div class="subwrap">${exp ? subHtml(o, lvl, i0, i1) : ""}</div></td></tr>`);
  });
  $("flowTable").innerHTML = `<table class="itab"><thead><tr><th>${lvl === 2 ? "GICS 二级行业" : "GICS 一级行业"}</th><th>一级</th><th>窗口累计净流入</th><th>占全体比例</th><th>近5日净流入</th><th>期末持仓市值(亿)</th><th>方向</th></tr></thead><tbody>${parts.join("")}</tbody>
    <tfoot><tr><td colspan="2">全体合计（${list.length} 个${lvl === 2 ? "二级" : "一级"}行业${lvl === 1 ? " + ETF" : ""}）</td><td class="${cls(total)}"><b>${(total > 0 ? "+" : "") + fmtN(total, 0)} 亿</b></td><td>100%</td><td colspan="3">窗口 ${x[0]} ~ ${x[x.length - 1]} · 净流入天数 ${fmtN(inDays / valid.length * 100, 0)}%</td></tr></tfoot></table>`;
}

/* ---------- 行业展开: 成分明股明细 ---------- */
const expandedInds = new Set();
function industryStocks(level, key, i0, i1) {
  // key 可为一级名、二级名, 或重名行业的限定键「一级|二级」
  const q = key.includes("|") ? splitKey(key) : null;
  const arr = [];
  stockMeta.forEach(m => {
    const hit = level === 1 ? m.s === key
      : q ? (m.i === q[1] && m.s === q[0]) : m.i === key;
    if (!hit) return;
    const r = mergeArr("ratio", m.c), s = mergeArr("shares", m.c), p = mergeArr("close", m.c);
    let ri = null, si = null;
    for (let j = Math.min(i1, r.length - 1); j >= 0; j--) {
      if (r[j] !== null && r[j] !== undefined) { ri = r[j]; si = s[j]; break; }
    }
    const pi = p[Math.min(i1, p.length - 1)];
    let mc = null, held = null;
    if (si && pi) {
      held = si * pi / 1e8;
      if (ri > 0) mc = held / (ri / 100);   // 总市值 = 南向持股/持仓比例 × 价格
    }
    // 窗口累计净流入 = Σ Δ持股数 × 当日收盘价 (与全市场口径一致)
    let wf = 0;
    for (let i = Math.max(1, i0); i <= i1; i++) wf += hkFlowDelta(s, r, p, i);
    arr.push({ c: m.c, n: m.n, r: ri, mc, held, wf });
  });
  arr.sort((a, b) => (b.mc === null ? -1 : b.mc) - (a.mc === null ? -1 : a.mc));
  return arr;
}
function subHtml(o, level, i0, i1) {
  const stocks = industryStocks(level, o.k, i0, i1);
  if (!stocks.length) return '<span class="hint">无成分股</span>';
  return `<table class="itab"><thead><tr><th>简称</th><th>代码</th><th>港股通持仓比例</th><th>窗口累计净流入(亿)</th><th>总市值(亿港元)</th><th>持仓市值(亿)</th></tr></thead><tbody>` +
    stocks.map(x => `<tr><td>${x.n}</td><td class="num">${x.c}</td><td>${x.r === null ? "—" : fmtN(x.r, 2) + "%"}</td><td class="${cls(x.wf)}"><b>${(x.wf > 0 ? "+" : "") + fmtN(x.wf, 1)}</b></td><td>${x.mc === null ? "—" : fmtN(x.mc, 0)}</td><td>${x.held === null ? "—" : fmtN(x.held, 1)}</td></tr>`).join("") +
    `</tbody></table>`;
}

/* ---------- 窗口资金流向 Top20 (净流入/净流出, 不含 ETF) ---------- */
function renderTopFlow() {
  if (!SECTOR || !stockMeta.length || !$("topFlowIn")) return;
  const [i0, i1] = dateWindow();
  const rows = [];
  stockMeta.forEach(m => {
    if (m.t === "etf") return;
    const r = mergeArr("ratio", m.c), sh = mergeArr("shares", m.c), p = mergeArr("close", m.c);
    if (!r || !r.length) return;
    let re = null, rs = null;
    for (let j = Math.min(i1, r.length - 1); j >= 0; j--) { if (r[j] !== null && r[j] !== undefined) { re = r[j]; break; } }
    for (let j = Math.min(i0, r.length - 1); j >= 0; j--) { if (r[j] !== null && r[j] !== undefined) { rs = r[j]; break; } }
    let wf = 0, has = false;
    for (let i = Math.max(1, i0); i <= i1; i++) {
      if (sh[i] && p[i] && sh[i - 1] !== null && sh[i - 1] !== undefined && sh[i - 1] > 0) { wf += hkFlowDelta(sh, r, p, i); has = true; }
    }
    if (!has) return;
    rows.push({ c: m.c, n: m.n, s: m.s || "", i: m.i || "", re, d: (re !== null && rs !== null) ? +(re - rs).toFixed(2) : null, wf });
  });
  rows.sort((a, b) => b.wf - a.wf);
  const mk = list => `<table class="itab"><thead><tr><th>#</th><th>代码</th><th>名称</th><th>一级 / 二级</th><th>期末持仓比例</th><th>变动(pp)</th><th>窗口累计净流入(亿)</th></tr></thead><tbody>` +
    list.map((x, k) => `<tr><td>${k + 1}</td><td class="num"><a class="stock-detail-link" data-stock="${x.c}" title="查看个股详情" style="color:#2b5f8a;cursor:pointer;text-decoration:underline dotted">${x.c}</a></td><td><b>${x.n}</b></td><td>${x.s} / ${x.i}</td><td>${x.re === null ? "—" : fmtN(x.re, 2) + "%"}</td><td class="${cls(x.d)}">${x.d === null ? "—" : (x.d > 0 ? "+" : "") + x.d}</td><td class="${cls(x.wf)}"><b>${(x.wf > 0 ? "+" : "") + fmtN(x.wf, 1)}</b></td></tr>`).join("") +
    `</tbody></table>`;
  $("topFlowIn").innerHTML = mk(rows.slice(0, 20));
  $("topFlowOut").innerHTML = mk(rows.slice(-20).reverse());
}

/* ---------- 板块意义表 ---------- */
// lvl=1 时覆盖/市值/事件数用下辖二级行业的平均值计分 (与二级阈值同一量纲, 防止聚合求和导致体量分自动满分)
function gradeJS(r, lvl) {
  let sc = 0;
  if (r.own >= 10) sc += 2; else if (r.own >= 5) sc += 1;
  const cov = lvl === 1 ? (r.covMean ?? r.cov) : r.cov;
  const val = lvl === 1 ? (r.valMean ?? r.val) : r.val;
  const nev = lvl === 1 ? (r.nevMean ?? r.nev) : (r.nev || 0);
  if (cov >= 8) sc += 1;
  if (r.corr !== null && Math.abs(r.corr) > 0.10) sc += 3;
  else if (r.corr !== null && Math.abs(r.corr) > 0.05) sc += 2;
  else if (r.corr !== null && Math.abs(r.corr) > 0.02) sc += 1;
  if (val >= 500) sc += 1;
  if (nev >= 400) sc += 1;
  return sc >= 6 ? "显著" : (sc >= 3 ? "中等" : "较弱");
}
function renderSig() {
  if (!ANA || !ANA.significance) return;
  const lvl = sigLvl();
  let list;
  if (lvl === 2) {
    list = ANA.significance.map(r => ({ ...r }));
  } else {
    // 一级行业: 二级聚合 (IC 按事件数加权; 评级用二级均值口径, 避免求和送分)
    const bySec = {};
    ANA.significance.forEach(r => {
      const g = bySec[r.sector] || (bySec[r.sector] = { i: r.sector, n: 0, cov: 0, val: 0, nev: 0, flow20: 0, _wo: 0, _ic: [], _m: 0 });
      g.n += r.n; g.cov += r.cov; g.val += r.val; g.nev += r.nev; g.flow20 += r.flow20;
      g._wo += r.own * (r.val || 0); g._m += 1;
      if (r.corr !== null && r.corr !== undefined) g._ic.push([r.corr, r.nev || 1]);
    });
    list = Object.values(bySec).map(g => {
      const wsum = g._ic.reduce((a, x) => a + x[0] * x[1], 0), wtot = g._ic.reduce((a, x) => a + x[1], 0);
      const r = { i: g.i, sector: "", n: g.n, cov: g.cov, val: g.val, nev: g.nev, flow20: g.flow20,
        own: g.val ? g._wo / g.val : 0, corr: wtot ? wsum / wtot : null,
        covMean: g._m ? g.cov / g._m : 0, valMean: g._m ? g.val / g._m : 0, nevMean: g._m ? g.nev / g._m : 0 };
      r.grade = gradeJS(r, 1);
      return r;
    });
  }
  const allow = sigFilter();
  list = list.filter(r => allow.includes(r.grade));
  // 默认排序: 信号-收益相关强度 |IC| 从大到小, 其次持仓占比
  list.sort((a, b) => {
    const ca = a.corr === null ? -9 : Math.abs(a.corr), cb = b.corr === null ? -9 : Math.abs(b.corr);
    return cb - ca || b.own - a.own;
  });
  const rows = list.map(r => {
    const g = r.grade === "显著" ? "g3" : r.grade === "中等" ? "g2" : "g1";
    return `<tr><td><b>${r.i}</b></td><td>${lvl === 2 ? r.sector : "—"}</td><td>${r.n}</td>
      <td>${fmtN(r.own)}%</td><td>${r.cov}</td><td>${fmtN(r.val, 0)}</td>
      <td>${r.nev === undefined ? "—" : fmtN(r.nev, 0)}</td>
      <td class="${cls(r.flow20)}">${fmtN(r.flow20, 1)}</td>
      <td>${r.corr === null ? "—" : fmtN(r.corr, 3)}</td>
      <td><span class="tag ${g}">${r.grade}</span></td></tr>`;
  }).join("");
  $("sigTable").innerHTML = `<thead><tr><th>${lvl === 2 ? "二级行业 (GICS口径)" : "一级行业 (二级聚合)"}</th><th>一级</th><th>个股数</th><th>平均持仓比例</th><th>覆盖(>1%)</th><th>持仓市值(亿)</th><th>事件数</th><th>近20日净流入(亿)</th><th>行业模型样本外IC</th><th>评级</th></tr></thead><tbody>${rows}</tbody>`;
  const strong = ANA.significance.filter(r => r.grade === "显著").slice(0, 6).map(r => r.i);
  const weak = ANA.significance.filter(r => r.grade === "较弱").slice(0, 6).map(r => r.i);
  const lvlNote = lvl === 1 ? `<br><b>一级视角：</b>指标由下辖二级行业聚合（持仓市值加权平均持仓比例、事件数加权平均 IC、个股数/市值/净流入求和）；
    <b>评级改用二级均值口径计分</b>（覆盖/市值/事件数取下辖二级行业的平均值），避免一级求和后体量分自动满格导致全员「显著」。` : "";
  $("sigNote").innerHTML = `<b>重估方法：</b>每个二级行业用<b>板块自身事件数据</b>训练岭回归模型（特征=持仓比例、持仓市值、1/5/30/90日相对增减持、5/20/60日价格动量；目标=未来20日收益），
    按 50/50 与 66/34 两折做时间序列交叉验证，取样本外预测 IC（ Spearman 秩相关）作为南向数据在该板块的<b>信息含量</b>度量。|IC| 越大说明南向持仓/流向数据对该板块未来收益的定价贡献越可预测。
    <br><b>结论：</b>显著板块：<b>${strong.join("、") || "—"}</b>（持仓占比高、覆盖广、行业模型样本外 IC 大——南向数据的预测价值真实存在）。
    ${weak.length ? `较弱板块：<b>${weak.join("、")}</b> 等——南向占比低或事件样本少，行业模型样本外 IC ≈ 0，其定价更多由外资与公司行为主导，南向数据参考意义不大。` : ""}
    <br>IC 正负均可使用（正=顺势可预测，负=反向可预测）；小行业 IC 波动大，评级同时要求覆盖与事件数。${lvlNote}`;
}

/* ---------- 策略与回测 (v3 截面多因子岭回归 + 非重叠10日回测) ---------- */
function renderStrategy() {
  if (!ANA || !ANA.smeta) return;
  const sm = ANA.smeta, sb = ANA.sbt, cv = ANA.scurve;
  const isV3 = sm.model_ver === "v3_cs";
  const lsCum = ((cv.ls[cv.ls.length - 1] - 1) * 100);
  const lsNetCum = cv.ls_net ? ((cv.ls_net[cv.ls_net.length - 1] - 1) * 100) : null;
  const longCum = ((cv.long[cv.long.length - 1] - 1) * 100);
  const benchCum = ((cv.bench[cv.bench.length - 1] - 1) * 100);
  const rebalDays = sm.rebal || 10;

  $("pickNote").innerHTML = `<b>方法（${isV3 ? "全市场截面多因子岭回归 v3" : "个股专属多因子模型 v2"}）：</b>在全部高流动性港股通标的（持仓市值 ≥ 10 亿、持仓比例 ≥ 1%，最新入池 <b>${sm.covered}</b> 只）上做<b>滚动截面岭回归</b>（λ=${fmtN(sm.lam, 1)}），因子经截面秩归一化，预测未来 ${sm.fwd} 交易日截面超额收益。<br>
    <b>本轮最优组合：</b><b>${sm.combo}</b>（特征 = ${(sm.flabel || []).join("、")}）。<br>
    <b>严防前视与泄露：</b>T 日信号仅用 T-1 收盘可得数据（${sm.data_align || "无前视对齐"}），训练集截止到调仓日前 ${rebalDays} 交易日（Purge 隔离窗）；回测采用<b>非重叠 ${rebalDays} 日真实收益</b>复利（消除重叠复利偏差），并按实际换手率扣除双边成本（${sm.cost_bps || 30} bps/侧）。<br>
    <b>回测结果：</b>多空对冲累计 <b class="${cls(lsCum)}">${(lsCum > 0 ? "+" : "") + fmtN(lsCum, 1)}%</b>${lsNetCum !== null ? `（扣成本净值 <b class="${cls(lsNetCum)}">${(lsNetCum > 0 ? "+" : "") + fmtN(lsNetCum, 1)}%</b>）` : ""}、年化夏普 <b>${fmtN(sm.bt_sharpe, 2)}</b>、截面平均 IC <b>${fmtN(sm.bt_ic, 4)}</b>、期胜率 <b>${fmtN(sm.ls_win, 1)}%</b>；多头相对全池基准超额 <b class="${cls(longCum - benchCum)}">${(longCum - benchCum > 0 ? "+" : "") + fmtN(longCum - benchCum, 1)}pp</b>。
    覆盖沽空 ${sm.short_days} 日（截至 ${sm.short_asof || "—"}）、淡仓 ${sm.si_weeks} 周（截至 ${sm.si_asof || "—"}）。`;

  // 最新截面因子权重条
  const ww = $("weightWrap");
  if (ww && sm.weights && sm.weights.length) {
    ww.innerHTML = `<div style="font-size:12px;color:var(--ink3);font-weight:600;margin-top:12px">最新截面因子权重（正=偏好高值，负=偏好低值 / 逆向）：</div>
      <div class="wchips">${sm.weights.map(x => `<span class="wchip"><span class="wk">${x.label}</span><span class="wv ${cls(x.w)}">${(x.w > 0 ? "+" : "") + fmtN(x.w, 2)}</span></span>`).join("")}</div>`;
  }

  const rowHtml = (p, k, tag, tagcls) => `<tr><td>${k + 1}</td><td><b>${p.c}</b> ${p.n || ""}</td><td class="wrap-cell">${p.s || ""} / ${p.i || ""}</td>
    <td class="${cls(p.beta)}">${(p.beta > 0 ? "+" : "") + fmtN(p.beta, 2)}</td>
    <td>${p.vol20 == null ? "—" : fmtN(p.vol20, 1) + "%"}</td>
    <td class="${cls(p.infl30)}">${p.infl30 == null ? "—" : (p.infl30 > 0 ? "+" : "") + fmtN(p.infl30, 1)}</td>
    <td class="${cls(p.p30)}">${p.p30 == null ? "—" : (p.p30 > 0 ? "+" : "") + fmtN(p.p30, 1) + "%"}</td>
    <td>${fmtN(p.r)}%</td><td>${fmtN(p.v, 0)}</td>
    <td class="${cls(p.score)}"><b>${(p.score > 0 ? "+" : "") + fmtN(p.score)}%</b></td>
    <td><span class="tag ${tagcls}">${tag}</span></td></tr>`;
  const head = `<thead><tr><th>#</th><th>标的</th><th>分类</th><th>流向贡献</th><th>20日年化波动</th><th>30日流入(亿)</th><th>30日涨跌</th><th>持仓%</th><th>市值(亿)</th><th>预期超额</th><th>建议</th></tr></thead>`;
  const rows = (ANA.spicks || []).map((p, k) => rowHtml(p, k, "做多", "lo")).join("");
  $("pickTable").innerHTML = `${head}<tbody>${rows}</tbody>`;

  // 调参对比表
  if (sm.tune && sm.tune.length && $("tuneTable")) {
    const tr = sm.tune.map(t => `<tr${t.combo === sm.combo && Math.abs(t.lam - sm.lam) < 1e-6 ? ' style="background:#eef4f9"' : ''}>
      <td><b>${t.combo}</b></td><td>${fmtN(t.lam, 1)}</td>
      <td class="${cls(t.ic)}">${(t.ic > 0 ? "+" : "") + fmtN(t.ic, 4)}</td>
      <td class="${cls(t.long)}">${(t.long > 0 ? "+" : "") + fmtN(t.long, 2)}%</td>
      <td class="${cls(t.ls)}"><b>${(t.ls > 0 ? "+" : "") + fmtN(t.ls, 2)}%</b></td>
      <td class="${cls(t.sharpe)}">${t.sharpe == null ? "—" : fmtN(t.sharpe, 2)}</td>
      <td>${t.n}</td></tr>`).join("");
    $("tuneTable").innerHTML = `<thead><tr><th>特征组合</th><th>岭系数 λ</th><th>样本外截面IC</th><th>多头期均收益</th><th>多空期均收益</th><th>多空夏普</th><th>期数</th></tr></thead><tbody>${tr}</tbody>`;
  }

  if (ANA.savoids && ANA.savoids.length) {
    const ar = ANA.savoids.map((p, k) => rowHtml(p, k, "回避/做空", "sh")).join("");
    $("longTable").innerHTML = `${head}<tbody>${ar}</tbody>`;
    $("longWrap").style.display = "";
  } else if ($("longWrap")) $("longWrap").style.display = "none";

  // 回测曲线: 多空毛净值 / 含成本净值 / 做多Top10 / 基准
  const btc = getChart($("btChart"));
  const btSeries = [
    {
      name: "多空对冲(L/S)", type: "line", data: cv.ls, symbol: "none",
      lineStyle: { width: 2.2, color: "#c8322b" }, itemStyle: { color: "#c8322b" },
      areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: "rgba(200,50,43,0.13)" }, { offset: 1, color: "rgba(200,50,43,0.01)" }]) },
      markLine: { silent: true, symbol: "none", lineStyle: { color: "#9aa4ad", type: "dashed" }, data: [{ yAxis: 1 }], label: { formatter: "0%", position: "insideEndTop" } },
    },
  ];
  if (cv.ls_net && cv.ls_net.length) {
    btSeries.push({
      name: `多空扣成本(-${sm.cost_bps || 30}bps/侧)`, type: "line", data: cv.ls_net, symbol: "none",
      lineStyle: { width: 1.7, type: "dotted", color: "#a9812f" }, itemStyle: { color: "#a9812f" },
    });
  }
  btSeries.push(
    { name: "做多Top10", type: "line", data: cv.long, symbol: "none", lineStyle: { width: 1.6, color: "#2b5f8a" }, itemStyle: { color: "#2b5f8a" } },
    { name: "全池等权基准", type: "line", data: cv.bench, symbol: "none", lineStyle: { width: 1.3, color: "#6b7580", type: "dashed" }, itemStyle: { color: "#6b7580" } }
  );
  btc.setOption({
    backgroundColor: "transparent", animation: false,
    tooltip: {
      trigger: "axis", confine: true,
      valueFormatter: v => v == null ? "—" : (((v - 1) * 100) > 0 ? "+" : "") + ((v - 1) * 100).toFixed(1) + "%"
    },
    legend: { top: 0, textStyle: { fontSize: 11 } },
    grid: { left: 14, right: 16, top: 36, bottom: 24, containLabel: true },
    xAxis: { type: "category", data: cv.dates, boundaryGap: false, axisLabel: { fontSize: 10 } },
    yAxis: { type: "value", scale: true, axisLabel: { formatter: v => ((v - 1) * 100).toFixed(0) + "%" }, splitLine: { lineStyle: { color: "#eef1f4" } } },
    series: btSeries,
  }, true);

  $("btStatV").textContent = `L/S ${(lsCum > 0 ? "+" : "") + lsCum.toFixed(1)}%${lsNetCum !== null ? `（扣费 ${(lsNetCum > 0 ? "+" : "") + lsNetCum.toFixed(1)}%）` : ""}`;
  $("btStatV").className = "v " + (lsCum > 0 ? "up" : "down");
  $("btStatS").innerHTML = `区间：${cv.dates[0]} ~ ${cv.dates[cv.dates.length - 1]}（共 ${sm.bt_periods} 期，非重叠 ${rebalDays} 日调仓）<br>
    做多 Top10：<b>${(longCum > 0 ? "+" : "") + longCum.toFixed(1)}%</b> vs 全池基准 <b>${(benchCum > 0 ? "+" : "") + benchCum.toFixed(1)}%</b>（多头超额 <b>${(longCum - benchCum > 0 ? "+" : "") + (longCum - benchCum).toFixed(1)}pp</b>）<br>
    年化夏普：<b>${fmtN(sm.bt_sharpe, 2)}</b>${sm.bt_sharpe_net != null ? `（扣费 ${fmtN(sm.bt_sharpe_net, 2)}）` : ""} · 最大回撤：L/S <b>-${fmtN(sm.bt_mdd_ls, 1)}%</b> / 多头 <b>-${fmtN(sm.bt_mdd_long, 1)}%</b><br>
    截面平均 IC：<b>${fmtN(sm.bt_ic, 4)}</b> · 多空期胜率：<b>${sm.ls_win === null ? "—" : sm.ls_win + "%"}</b>`;

  // 各期明细
  const tr = sb.periods.map(x => `<tr><td>${x.d}${x.xd ? " ~ " + x.xd : ""}</td><td>${x.n}</td>
    <td class="${cls(x.long)}">${(x.long > 0 ? "+" : "") + fmtN(x.long)}%</td>
    <td class="${cls(x.short)}">${(x.short > 0 ? "+" : "") + fmtN(x.short)}%</td>
    <td class="${cls(x.bench)}">${(x.bench > 0 ? "+" : "") + fmtN(x.bench)}%</td>
    <td class="${cls(x.ls)}"><b>${(x.ls > 0 ? "+" : "") + fmtN(x.ls)}%</b></td>
    <td class="${cls(x.ls_net)}">${x.ls_net == null ? "—" : (x.ls_net > 0 ? "+" : "") + fmtN(x.ls_net) + "%"}</td></tr>`).join("");
  $("btTable").innerHTML = `<thead><tr><th>调仓区间</th><th>入池数</th><th>做多Top10</th><th>做空Bottom10</th><th>全池基准</th><th>多空(毛)</th><th>多空(扣费)</th></tr></thead><tbody>${tr}</tbody>`;
}

/* ---------- 更新按钮 (修复轮询误判旧完成任务) ---------- */
async function doUpdate() {
  const btn = $("btnUpdate");
  const logEl = $("updLog");
  const log = [];
  const say = (m) => { log.push(m); if (logEl) { logEl.innerHTML = log.map(x => `<div>${x}</div>`).join(""); logEl.classList.add("open"); } toast(m); };
  btn.disabled = true; btn.textContent = "更新中…";
  try {
    let tok = GH_TOKEN();
    if (!tok) {
      tok = (window.prompt("请输入 GitHub Personal Access Token（仅需一次，仅保存在当前浏览器会话，用于触发数据更新任务）：\n\n可在 https://github.com/settings/tokens 生成，需 Repo/Actions 权限。", "") || "").trim();
      if (!tok) {
        say("未输入 Token，已改为就地刷新到最新已发布数据。");
        try { localStorage.removeItem("hkconnect_upsert"); } catch (e) { }
        setTimeout(() => { btn.disabled = false; btn.textContent = "更新"; location.reload(); }, 800);
        return;
      }
      try { sessionStorage.setItem("hk_gh_token", tok); } catch (e) { }
    }
    const dispatchTime = Date.now();
    const H = { "Authorization": "Bearer " + tok, "Accept": "application/vnd.github+json", "Content-Type": "application/json" };
    say("提交数据更新任务…");
    const resp = await fetch(UPDATE_API, { method: "POST", headers: H, body: JSON.stringify({ ref: "main" }) });
    if (!resp.ok && resp.status !== 204) throw new Error("触发失败 HTTP " + resp.status + "（请检查 Token 权限）");
    say("✅ 已提交，GitHub 正在抓取港股通/前复权股价/沽空/淡仓并重建策略与台账…");
    say("预计 2–6 分钟，完成后页面将自动刷新到最新数据。");
    while (Date.now() - dispatchTime < 8 * 60 * 1000) {
      await new Promise(r => setTimeout(r, 15000));
      const runs = await (await fetch(
        "https://api.github.com/repos/kaizhu2/workbuddy/actions/workflows/hkconnect-update.yml/runs?per_page=3",
        { headers: { "Authorization": "Bearer " + tok, "Accept": "application/vnd.github+json" } }
      )).json();
      const run = (runs.workflow_runs || []).find(x => new Date(x.created_at).getTime() >= dispatchTime - 15000);
      if (run) {
        if (run.status === "completed") {
          say(run.conclusion === "success" ? "✅ 数据更新完成，正在刷新…" : "⚠️ 任务结束(" + run.conclusion + ")，尝试刷新");
          break;
        }
        toast(`⏳ 后台任务运行中（${run.status}）…已耗时 ${Math.round((Date.now() - dispatchTime) / 1000)} 秒`);
      }
    }
    try { localStorage.removeItem("hkconnect_upsert"); } catch (e) { }
    setTimeout(() => location.reload(), 1200);
  } catch (e) {
    say("❌ 更新失败: " + e.message + "（数据仍可每日盘前自动更新）");
    btn.disabled = false; btn.textContent = "更新";
  }
}

/* ---------- nav 高亮 ---------- */
function initNav() {
  const links = [...document.querySelectorAll("#nav a")];
  window.addEventListener("scroll", () => {
    const y = window.scrollY + 120;
    let cur = links[0].getAttribute("href");
    links.forEach(a => { const el = document.querySelector(a.getAttribute("href")); if (el && el.offsetTop <= y) cur = a.getAttribute("href"); });
    links.forEach(a => a.classList.toggle("on", a.getAttribute("href") === cur));
  });
}

/* ---------- 启动 (双页分流: 南向数据 index / 交易策略 strategy) ---------- */
(async function main() {
  const isStrategy = document.body.dataset.page === "strategy";
  const btnUpd = $("btnUpdate");
  if (btnUpd) btnUpd.onclick = doUpdate;
  const fold = $("updFold");
  if (fold) fold.onclick = () => $("updLog").classList.toggle("open");
  window.addEventListener("resize", () => {
    if (typeof echarts === "undefined") return;
    ["chart", "flowChart", "btChart"].forEach(id => {
      const el = $(id);
      if (!el) return;
      const inst = echarts.getInstanceByDom(el);
      if (inst) inst.resize();
    });
  });
  await loadAll();
  if (isStrategy) {
    // 交易策略页: 策略与回测 + 板块意义评估
    const ds = allDates();
    $("hdmeta").innerHTML = `数据区间<br><b class="num">${ds[0]} ~ ${ds[ds.length - 1]}</b>${updCache ? "<br>含本地增量" : ""}`;
    // 恢复板块意义层级/筛选偏好
    try {
      const st = JSON.parse(localStorage.getItem(SKEY) || "null");
      if (st) {
        if (st.sl) { const rr = document.querySelector(`input[name="sigLvl"][value="${st.sl}"]`); if (rr) rr.checked = true; }
        if (Array.isArray(st.sf) && st.sf.length) document.querySelectorAll("#sigFilters input").forEach(x => { x.checked = st.sf.includes(x.dataset.g); });
      }
    } catch (e) { }
    stateReady = true;
    document.querySelectorAll('input[name="sigLvl"]').forEach(r => r.onchange = () => { renderSig(); saveState(); });
    document.querySelectorAll("#sigFilters input").forEach(x => x.onchange = () => { renderSig(); saveState(); });
    renderStrategy();
    renderSig();
    return;
  }
  // 南向数据页
  ["showRatio", "showPrice", "normPrice", "showVal", "showFlow", "showOwn"].forEach(id => $(id).onchange = () => { renderChart(); saveState(); });
  document.querySelectorAll('input[name="flowLvl"]').forEach(r => r.onchange = () => { renderFlow(); saveState(); });
  // 行业名称点击展开/收起成分股
  $("flowTable").addEventListener("click", e => {
    const el = e.target.closest(".indlink");
    if (!el) return;
    const k = el.dataset.k;
    expandedInds.has(k) ? expandedInds.delete(k) : expandedInds.add(k);
    renderFlow();
  });
  initStockInput(); initCategoryChecks(); initSliders();
  const restored = restoreState();
  stateReady = true; saveState();
  renderKPI(); renderChart(); renderFlow();
  if (restored) toast("已恢复上次的查询内容");
})();
