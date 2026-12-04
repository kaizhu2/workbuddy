/* 港股通持股看板 */
const $ = id => document.getElementById(id);
const fmtN = (v, d = 2) => (v === null || v === undefined || isNaN(v)) ? "—" :
  Number(v).toLocaleString("zh-CN", { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtPct = v => (v === null || v === undefined || isNaN(v)) ? "—" :
  (v > 0 ? "+" : "") + fmtN(v, 2) + "%";
const cls = v => (v > 0 ? "up" : v < 0 ? "down" : "");
const PALETTE = ["#2b5f8a", "#c8322b", "#a9812f", "#5b4a8a", "#1f8a5f", "#b0553a", "#3a7a8c", "#7a3a5c"];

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
    const ids = ["showRatio", "showPrice", "showVal", "showFlow", "showOwn"];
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
  (st.secs || []).forEach(s => sectorsSel.add(s));
  (st.inds || []).forEach(i => industriesSel.add(i));
  // 同步勾选框 UI
  document.querySelectorAll("#sectorChecks input").forEach(cb => { if (sectorsSel.has(cb.dataset.sec)) cb.checked = true; });
  document.querySelectorAll("#industryChecks input").forEach(cb => { if (industriesSel.has(cb.dataset.ind)) cb.checked = true; });
  // 显示开关
  const ids = ["showRatio", "showPrice", "showVal", "showFlow", "showOwn"];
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
  const _st = document.querySelector("header .upd-stamp b");
  if (_st && s.dates && s.dates.length) _st.textContent = s.dates[s.dates.length - 1];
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
  // 全市场近N日净流入: Σ Δshares×close
  function marketFlow(k) {
    let f = 0;
    for (let i = Math.max(1, n - k); i <= n - 1; i++) {
      stockMeta.forEach(m => {
        const s = mergeArr("shares", m.c), p = mergeArr("close", m.c);
        if (s[i] && s[i - 1] !== null && p[i]) f += (s[i] - (s[i - 1] || 0)) * p[i] / 1e8;
      });
    }
    return f;
  }
  // 大数组循环太慢 => 用 sector.json 汇总(ETF单独在sector里)
  const groups = Object.keys(SECTOR.sector);
  function groupFlow(k) {
    let f = 0;
    groups.forEach(g => {
      const fl = SECTOR.sector[g].flow;
      for (let i = Math.max(1, fl.length - k); i < fl.length; i++) f += fl[i] || 0;
    });
    return f;
  }
  const f5 = groupFlow(5), f30 = groupFlow(30);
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
    if (m.t === "etf") return;
    if (!secMap[m.s]) { secMap[m.s] = []; secOrder.push(m.s); }
    secMap[m.s].push(m.i || "未细分");
  });
  const secHtml = secOrder.sort().map(s =>
    `<label class="ck"><input type="checkbox" data-sec="${s}"> ${s}</label>`).join("");
  $("sectorChecks").innerHTML = secHtml +
    `<label class="ck"><input type="checkbox" data-sec="ETF"> <b>ETF</b></label>`;
  // 二级分类: 按一级排序列出
  const indList = [];
  secOrder.sort().forEach(s => {
    [...new Set(secMap[s])].sort().forEach(i => indList.push({ s, i }));
  });
  $("industryChecks").innerHTML = indList.map(x =>
    `<label class="ck"><input type="checkbox" data-ind="${x.i}" data-parent="${x.s}"> ${x.i}</label>`).join("") +
    `<label class="ck"><input type="checkbox" data-ind="ETF" data-parent="ETF"> ETF</label>`;

  $("sectorChecks").querySelectorAll("input").forEach(cb => cb.onchange = () => {
    const s = cb.dataset.sec;
    if (s === "ETF") { cb.checked ? sectorsSel.add("ETF") : sectorsSel.delete("ETF"); }
    else {
      if (cb.checked) {
        sectorsSel.add(s);
        $("industryChecks").querySelectorAll(`input[data-parent="${s}"]`).forEach(x => { x.checked = true; industriesSel.add(x.dataset.ind); });
      } else {
        sectorsSel.delete(s);
        $("industryChecks").querySelectorAll(`input[data-parent="${s}"]`).forEach(x => { x.checked = false; industriesSel.delete(x.dataset.ind); });
      }
    }
    renderChart(); saveState();
  });
  $("industryChecks").querySelectorAll("input").forEach(cb => cb.onchange = () => {
    const i = cb.dataset.ind;
    cb.checked ? industriesSel.add(i) : industriesSel.delete(i);
    renderChart(); saveState();
  });
}
function selectedGroups() {
  let g = [...sectorsSel];
  industriesSel.forEach(i => { if (!sectorsSel.has(bySectorOf(i)) && i !== "ETF") g.push(i); });
  if (industriesSel.has("ETF") && !g.includes("ETF")) g.push("ETF");
  return g.slice(0, 6);
}
function bySectorOf(ind) {
  const m = stockMeta.find(x => x.i === ind);
  return m ? m.s : ind;
}

/* ---------- 时间滑块 (上下两组联动) ---------- */
function initSliders() {
  const n = allDates().length - 1;
  ["dStart", "dEnd", "dStart2", "dEnd2"].forEach(id => { $(id).max = n; $(id).oninput = syncSliders; });
  $("dEnd").value = n; $("dEnd2").value = n;
  syncSliders();
}
function syncSliders() {
  const n = allDates().length - 1;
  // 正在拖动的一组为准 (第二组在净流入图下方)
  const src2 = document.activeElement && document.activeElement.id &&
    /^(dStart|dEnd)2$/.test(document.activeElement.id);
  const sId = src2 ? "dStart2" : "dStart", eId = src2 ? "dEnd2" : "dEnd";
  let a = +$(sId).value, b = +$(eId).value;
  if (a > b) { [a, b] = [b, a]; }
  a = Math.max(0, Math.min(n, a)); b = Math.max(0, Math.min(n, b));
  $("dStart").value = a; $("dEnd").value = b;
  $("dStart2").value = a; $("dEnd2").value = b;
  $("dStartLabel").textContent = allDates()[a];
  $("dEndLabel").textContent = allDates()[b];
  $("dStartLabel2").textContent = allDates()[a];
  $("dEndLabel2").textContent = allDates()[b];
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
    if (wantPrice) yaxes.push({ type: "value", name: "股价(前复权)", position: "right", scale: true, splitLine: { show: false } });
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
        series.push({ name: `${c} ${m.n || ""} 股价`, type: "line", data: s.close.slice(i0, i1 + 1), yAxisIndex: yaxes.length - 1,
          symbol: "none", lineStyle: { width: 1.2, type: "dashed", color: col }, itemStyle: { color: col }, connectNulls: true });
        legend.push(`${c} 股价`);
      }
    });
    $("chartNote").innerHTML = `个股模式：实线=港股通持仓比例（占已发行股份%），虚线=股价（前复权，右轴）。${yaxes.length ? "" : "请在上方勾选要显示的曲线。"}`;
  } else if (selectedGroups().length) {
    const gs = selectedGroups();
    yaxes.push({ type: "value", name: "持仓市值(亿)", position: "left", scale: true, splitLine: { show: true, lineStyle: { color: "#eef1f4" } } });
    if (wantFlow || wantOwn) yaxes.push({ type: "value", name: "净流入(亿) / 占比%", position: "right", splitLine: { show: false } });
    let li = 0;
    gs.forEach(g => {
      const agg = SECTOR.sector[g];
      if (!agg) return;
      const col = PALETTE[li++ % PALETTE.length];
      const v = agg.val.slice(i0, i1 + 1);
      const f = (agg.flow || []).slice(i0, i1 + 1);
      const own = v.map((x, k) => agg.den[i0 + k] ? x / agg.den[i0 + k] * 100 : null);
      if (wantVal) series.push({ name: `${g} 持仓市值`, type: "line", data: v, yAxisIndex: 0, symbol: "none",
        lineStyle: { width: 1.8, color: col }, itemStyle: { color: col } }), legend.push(`${g} 市值`);
      if (wantFlow) series.push({ name: `${g} 净流入`, type: "bar", data: f, yAxisIndex: yaxes.length - 1,
        itemStyle: { color: col, opacity: 0.45 }, barMaxWidth: 6 }), legend.push(`${g} 净流入`);
      if (wantOwn) series.push({ name: `${g} 占比%`, type: "line", data: own.map(x => x && +x.toFixed(2)), yAxisIndex: yaxes.length - 1,
        symbol: "none", lineStyle: { width: 1.2, type: "dashed", color: col }, itemStyle: { color: col } }), legend.push(`${g} 占比%`);
    });
    $("chartNote").innerHTML = `分类模式：实线=港股通持仓市值（亿港元，左轴），柱=日净流入（右轴），虚线=市值加权持仓比例。分组上限 6 个（先勾选优先）。`;
  } else {
    $("chartNote").textContent = "在上方输入个股代码或勾选分类后显示图表。";
    chart.clear();
    $("chart").classList.add("empty");
    renderSelTable();
    return;
  }
  $("chart").classList.remove("empty");
  chart.setOption({
    backgroundColor: "transparent",
    animation: false,
    tooltip: { trigger: "axis", confine: true },
    legend: { type: "scroll", top: 0, textStyle: { fontSize: 11 } },
    grid: { left: 52, right: 64, top: 34, bottom: 46 },
    xAxis: { type: "category", data: x, boundaryGap: picked.length ? false : true, axisLabel: { fontSize: 10 } },
    yAxis: yaxes,
    dataZoom: [{ type: "inside" }],
    series,
  }, true);
  chart.resize();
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
    // 窗口累计净流入 = Σ Δ持股数 × 当日收盘价 (与全市场口径一致)
    let wf = 0;
    for (let i = Math.max(1, i0); i <= i1; i++) {
      if (sh[i] && p[i] && sh[i - 1] !== null && sh[i - 1] !== undefined) wf += (sh[i] - (sh[i - 1] || 0)) * p[i] / 1e8;
    }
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
    grid: { left: 56, right: 60, top: 30, bottom: 46 },
    xAxis: { type: "category", data: x, axisLabel: { fontSize: 10 } },
    yAxis: [
      { type: "value", name: "日净流入(亿)", splitLine: { show: true, lineStyle: { color: "#eef1f4" } } },
      { type: "value", name: "累计(亿)", splitLine: { show: false } },
    ],
    dataZoom: [{ type: "inside" }],
    series: [
      { name: "每日净流入", type: "bar", data: [null, ...w.map(v => v === null ? null : +v.toFixed(2))],
        itemStyle: { color: p => (p.value > 0 ? "#c8322b" : p.value < 0 ? "#1f8a5f" : "#9aa4ad") }, barMaxWidth: 4 },
      { name: "累计净流入", type: "line", data: cumArr, yAxisIndex: 1, symbol: "none",
        lineStyle: { width: 1.8, color: "#2b5f8a" }, itemStyle: { color: "#2b5f8a" } },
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
    return { k, sec: k === "ETF" ? "—" : (IND2SEC[k] || "其他"), icum, ir5, ival };
  }).filter(o => (o.ival || 0) > 0 || Math.abs(o.icum) > 0.5);
  list.sort((a, b) => b.icum - a.icum);
  const parts = [];
  list.forEach(o => {
    const exp = expandedInds.has(o.k);
    parts.push(`<tr><td><b class="indlink" data-k="${o.k}">${o.k}</b> <span class="arr">${exp ? "▾" : "▸"}</span></td><td>${o.sec}</td>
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
  const arr = [];
  stockMeta.forEach(m => {
    const hit = level === 1 ? m.s === key : m.i === key;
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
    for (let i = Math.max(1, i0); i <= i1; i++) {
      if (s[i] && p[i] && s[i - 1] !== null && s[i - 1] !== undefined) wf += (s[i] - (s[i - 1] || 0)) * p[i] / 1e8;
    }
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
      if (sh[i] && p[i] && sh[i - 1] !== null && sh[i - 1] !== undefined) { wf += (sh[i] - (sh[i - 1] || 0)) * p[i] / 1e8; has = true; }
    }
    if (!has) return;
    rows.push({ c: m.c, n: m.n, s: m.s || "", i: m.i || "", re, d: (re !== null && rs !== null) ? +(re - rs).toFixed(2) : null, wf });
  });
  rows.sort((a, b) => b.wf - a.wf);
  const mk = list => `<table class="itab"><thead><tr><th>#</th><th>代码</th><th>名称</th><th>一级 / 二级</th><th>期末持仓比例</th><th>变动(pp)</th><th>窗口累计净流入(亿)</th></tr></thead><tbody>` +
    list.map((x, k) => `<tr><td>${k + 1}</td><td class="num">${x.c}</td><td><b>${x.n}</b></td><td>${x.s} / ${x.i}</td><td>${x.re === null ? "—" : fmtN(x.re, 2) + "%"}</td><td class="${cls(x.d)}">${x.d === null ? "—" : (x.d > 0 ? "+" : "") + x.d}</td><td class="${cls(x.wf)}"><b>${(x.wf > 0 ? "+" : "") + fmtN(x.wf, 1)}</b></td></tr>`).join("") +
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

/* ---------- 策略与回测 (90天滚动训练模型) ---------- */
function renderStrategy() {
  if (!ANA || !ANA.model) return;
  const mo = ANA.model, bt = ANA.backtest["model_f20"];
  // 模型权重说明
  const wstr = (mo.wlabel || []).map((l, k) => `${l}: <b>${(mo.weights[k] > 0 ? "+" : "") + fmtN(mo.weights[k], 2)}</b>`).join(" · ");
  $("pickNote").innerHTML = `<b>模型：</b>岭回归（λ=${fmtN(mo.ridge, 1)}），特征=${(mo.wlabel || []).join("、")}，目标=未来 ${mo.fwd} 个交易日收益；
    <b>滚动训练</b>——每 ${mo.rebal} 个交易日用最近 ${mo.train_win} 个交易日中收益已实现的样本（${fmtN(mo.train_n, 0)} 条事件）重新估计权重并样本外打分，共 ${mo.rebalances} 次调仓、${fmtN(mo.oos_n, 0)} 条样本外事件。<br>
    <b>最新训练权重：</b>${wstr}<br>
    <b>方向判定：</b>滚动 OOS IC 均值 = <b class="down">${fmtN(mo.ic_mean, 3)}</b>（模型看多侧跑输的比例 ${(100 - (mo.ic_pos || 0)).toFixed(0)}%）——存在<b>南向追高效应</b>，故<b>反向使用模型</b>：做多模型看空侧、回避/做空模型看多侧。
    事件研究（期内归一十分位）显示<b>模型最看多侧 D1 未来 ${mo.fwd} 日平均跑输基准 ${fmtN(Math.abs(bt.buckets[0].ex), 2)}pp</b>；
    <b>多空对冲组合</b>（做多看空侧 + 做空看多侧）每期平均 <b class="up">+${fmtN(bt.ls_mean, 2)}%</b>、胜率 <b class="up">${fmtN(bt.ls_win, 0)}%</b>。
    多头候选（防守型）见下方「多头候选」；本表 10 条为<b>回避/做空候选</b>（模型看多侧）。预期超额与置信度为历史统计而非预测，建议配合止损与分散。`;

  const rows = ANA.picks.map((p, k) => {
    return `<tr><td>${k + 1}</td><td><b>${p.c}</b> ${p.n || ""}</td><td>${p.s} / ${p.i === "ETF" ? "ETF" : (p.i || "")}</td>
      <td><span class="tag ${p.dir === "做多" ? "lo" : "sh"}">${p.dir}</span></td>
      <td>${fmtN(p.r)}%</td>
      <td class="${cls(p.a1)}">${(p.a1 > 0 ? "+" : "") + fmtN(p.a1)}pp</td>
      <td class="${cls(p.a5)}">${(p.a5 > 0 ? "+" : "") + fmtN(p.a5)}pp</td>
      <td class="${cls(p.a30)}">${(p.a30 > 0 ? "+" : "") + fmtN(p.a30)}pp</td>
      <td class="${cls(p.a90)}">${(p.a90 > 0 ? "+" : "") + fmtN(p.a90)}pp</td>
      <td>${fmtN(p.score, 2)}</td>
      <td class="${cls(p.exp)}"><b>${(p.exp > 0 ? "+" : "") + fmtN(p.exp)}pp</b></td>
      <td>${fmtN(p.win, 0)}%</td>
      <td>${p.hold}</td></tr>`;
  }).join("");
  $("pickTable").innerHTML = `<thead><tr><th>#</th><th>标的</th><th>分类</th><th>方向</th><th>当前持仓比例</th><th>Δ1日</th><th>Δ5日</th><th>Δ30日</th><th>Δ90日</th><th>模型评分</th><th>预期超额(${mo.fwd}日)</th><th>置信度(L/S胜率)</th><th>建议持仓期限</th></tr></thead><tbody>${rows}</tbody>`;

  // 多头候选
  if (ANA.longpicks && ANA.longpicks.length) {
    const lr = ANA.longpicks.map(p => `<tr><td><b>${p.c}</b> ${p.n || ""}</td><td>${p.i || ""}</td><td>${fmtN(p.r)}%</td><td>${fmtN(p.v, 0)} 亿</td>
      <td class="${cls(p.exp)}">${(p.exp > 0 ? "+" : "") + fmtN(p.exp)}pp</td><td>${fmtN(p.win, 1)}%</td></tr>`).join("");
    $("longTable").innerHTML = `<thead><tr><th>标的</th><th>二级行业</th><th>持仓比例</th><th>持仓市值</th><th>预期超额(${mo.fwd}日)</th><th>跑赢基准比例</th></tr></thead><tbody>${lr}</tbody>`;
    $("longWrap").style.display = "";
  } else if ($("longWrap")) $("longWrap").style.display = "none";

  // 回测曲线: 反向多头 / 多空对冲 / 基准
  const cv = ANA.curve;
  const btc = getChart($("btChart"));
  btc.setOption({
    backgroundColor: "transparent", animation: false,
    tooltip: { trigger: "axis" },
    legend: { top: 0, textStyle: { fontSize: 11 } },
    grid: { left: 52, right: 20, top: 30, bottom: 40 },
    xAxis: { type: "category", data: cv.dates, axisLabel: { fontSize: 10 } },
    yAxis: { type: "value", axisLabel: { formatter: v => (v * 100 - 100).toFixed(0) + "%" } },
    series: [
      { name: "多空对冲(L/S)", type: "line", data: cv.ls, symbol: "none", lineStyle: { width: 1.8, color: "#c8322b" }, itemStyle: { color: "#c8322b" } },
      { name: "反向多头(看空侧Top10%)", type: "line", data: cv.top, symbol: "none", lineStyle: { width: 1.3, color: "#2b5f8a" }, itemStyle: { color: "#2b5f8a" } },
      { name: "全样本等权基准", type: "line", data: cv.bench, symbol: "none", lineStyle: { width: 1.2, color: "#6b7580", type: "dashed" }, itemStyle: { color: "#6b7580" } },
    ],
  });
  const a = cv.ls[cv.ls.length - 1], b = cv.bench[cv.bench.length - 1], t = cv.top[cv.top.length - 1];
  $("btStatV").textContent = `L/S ${((a - 1) * 100).toFixed(1)}% · 多头 ${((t - 1) * 100).toFixed(1)}% vs 基准 ${((b - 1) * 100).toFixed(1)}%`;
  $("btStatV").className = "v " + (a > 1 ? "up" : "down");
  $("btStatS").textContent = `样本外回测（${cv.dates[1]} ~ ${cv.dates[cv.dates.length - 1]}，每 ${mo.rebal} 个交易日按最近 ${mo.train_win} 日数据重训模型、持有 ${mo.fwd} 日）。多空对冲=做多模型看空侧Top10%+做空看多侧Top10%（等权）；反向多头=仅做多看空侧。未计交易成本与融券费率。`;

  // 十分位表 (期内归一: D1=模型最看多 → D10=最看空)
  const tr = bt.buckets.map((b, i) => `<tr><td>D${i + 1}${i === 0 ? " (模型最看多)" : i === 9 ? " (模型最看空)" : ""}</td>
    <td>${b.n}</td>
    <td class="${cls(b.mean)}">${(b.mean > 0 ? "+" : "") + fmtN(b.mean)}%</td>
    <td class="${cls(b.ex)}">${(b.ex > 0 ? "+" : "") + fmtN(b.ex)}pp</td>
    <td>${fmtN(b.win, 1)}%</td></tr>`).join("");
  $("btTable").innerHTML = `<thead><tr><th>十分位(期内归一)</th><th>样本数</th><th>未来${mo.fwd}日平均收益</th><th>相对基准超额</th><th>跑赢基准比例</th></tr></thead><tbody>${tr}</tbody>
    <tfoot><tr><td>全样本</td><td>${bt.n}</td><td>${bt.all_mean}%</td><td>${bt.all_ex}pp</td><td>—</td></tr></tfoot>`;
}

/* ---------- 更新按钮 ---------- */
async function doUpdate() {
  const btn = $("btnUpdate");
  btn.disabled = true; btn.textContent = "更新中…";
  const log = [];
  const ds = allDates(), lastD = ds[ds.length - 1];
  try {
    // 1) 东方财富: 抓最新交易日全量 (支持CORS)
    const url = "https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_MUTUAL_STOCK_HOLDRANKS&columns=ALL&source=WEB&client=WEB&sortColumns=HOLD_DATE&sortTypes=-1&pageNumber=1&pageSize=500&filter=" +
      encodeURIComponent(`(HOLD_DATE>='${lastD}')`);
    const j = await (await fetch(url)).json();
    const rows = j?.result?.data || [];
    const byDay = {};
    rows.forEach(r => {
      if (r.INTERVAL_TYPE !== "1" || r.MUTUAL_TYPE !== "002") return;
      const d = r.HOLD_DATE.slice(0, 10);
      (byDay[d] = byDay[d] || []).push(r);
    });
    const newDays = Object.keys(byDay).sort().filter(d => d > lastD);
    if (!updCache) updCache = { dates: [], ratio: {}, shares: {}, close: {}, meta: [] };
    newDays.forEach(d => {
      updCache.dates.push(d);
      const di = dates.length + updCache.dates.length - 1;
      byDay[d].forEach(r => {
        const c = r.SECUCODE.slice(0, 5);
        if (!byCode[c] && !updCache.meta.find(m => m.c === c)) {
          const secMap = { "银行": "金融", "保险": "金融", "其他金融": "金融", "地产": "房地产", "软件服务": "信息技术", "半导体": "信息技术", "资讯科技器材": "信息技术", "药品及生物科技": "医疗保健", "其他医疗保健": "医疗保健", "公用事业": "公用事业", "石油及天然气": "能源", "煤炭": "能源", "电讯": "通讯服务", "媒体及娱乐": "通讯服务", "食物饮品": "必需消费", "农业产品": "必需消费", "汽车": "可选消费", "专业零售": "可选消费", "旅游及消闲设施": "可选消费", "纺织及服饰": "可选消费", "家庭电器及用品": "可选消费", "消费者主要零售商": "可选消费" };
          const sec = secMap[r.INDUSTRY] || "其他";
          updCache.meta.push({ c, n: r.SECURITY_NAME_ABBR, t: "stock", s: sec, i: r.INDUSTRY || null });
        }
        (updCache.ratio[c] = updCache.ratio[c] || []).push(r.HOLD_SHARES_RATIO);
        (updCache.shares[c] = updCache.shares[c] || []).push(r.HOLD_SHARES);
        (updCache.close[c] = updCache.close[c] || []).push(r.CLOSE_PRICE);
      });
      log.push(`东方财富: ${d} ${byDay[d].length} 只`);
    });
    if (!newDays.length) log.push("东方财富: 无新增交易日（已是最新）");
    // 2) HKEX 全量最新一日 (经 CORS 代理, 尽力而为)
    try {
      const target = ds[ds.length - 1];
      const px = "https://corsproxy.io/?url=" + encodeURIComponent("https://www3.hkexnews.hk/sdw/search/mutualmarket_c.aspx?t=hk");
      const resp = await fetch(px, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "__EVENTTARGET=btnSearch&__EVENTARGUMENT=&__VIEWSTATEGENERATOR=EC4ACD6F&txtShareholdingDate=" +
          target.replaceAll("-", "/") + "&sortBy=stockcode&sortDirection=asc&originalShareholdingDate=" + target.replaceAll("-", "/"),
      });
      if (resp.ok) {
        const html = await resp.text();
        const doc = new DOMParser().parseFromString(html, "text/html");
        let cnt = 0;
        doc.querySelectorAll("tr").forEach(tr => {
          const tds = tr.querySelectorAll("td");
          if (tds.length >= 4) {
            const get = td => { const m = td.querySelector(".mobile-list-body"); return m ? m.textContent.trim() : ""; };
            const code = get(tds[0]);
            if (/^\d+$/.test(code)) {
              const c = code.padStart(5, "0");
              const shares = parseInt(get(tds[2]).replace(/,/g, ""), 10) || 0;
              const pct = parseFloat(get(tds[3])) || 0;
              // 合并进本地缓存最后一日(若有): 仅在缓存存在时覆盖
              if (updCache.dates.length) {
                const li = dates.length + updCache.dates.length - 1;
                const idx = updCache.dates.length - 1;
                if (!updCache.ratio[c]) { updCache.ratio[c] = Array(updCache.dates.length).fill(null); updCache.shares[c] = Array(updCache.dates.length).fill(null); }
                updCache.ratio[c][idx] = pct; updCache.shares[c][idx] = shares;
                cnt++;
              }
            }
          }
        });
        if (cnt) log.push(`HKEX 全量口径: ${target} ${cnt} 只已并入缓存`);
      } else log.push("HKEX 代理不可用（不影响东财增量）");
    } catch (e) { log.push("HKEX 代理失败: " + e.message); }
    localStorage.setItem("hkconnect_upsert", JSON.stringify(updCache));
    if ($("dStart")) { initSliders(); renderKPI(); renderChart(); renderFlow(); }
    log.push("✅ 更新完成，已写入本地缓存");
  } catch (e) {
    log.push("❌ 更新失败: " + e.message);
  }
  const logEl = $("updLog");
  if (logEl) { logEl.innerHTML = log.map(l => `<div>${l}</div>`).join(""); logEl.classList.add("open"); }
  btn.disabled = false; btn.textContent = "更新";
  {
    const d = new Date(), p = n => String(n).padStart(2, "0");
    const _s = document.querySelector("header .upd-stamp b");
    if (_s) _s.textContent = d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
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
  ["showRatio", "showPrice", "showVal", "showFlow", "showOwn"].forEach(id => $(id).onchange = () => { renderChart(); saveState(); });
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
  stateReady = true;
  // 首次打开（无历史查询）默认加载 00700 腾讯控股，避免图表区空白
  if (!restored && !picked.length && !sectorsSel.size && !industriesSel.size && metaFor("00700")) picked = ["00700"];
  renderChips();
  saveState();
  renderKPI(); renderChart(); renderFlow();
  if (restored) toast("已恢复上次的查询内容");
})();
