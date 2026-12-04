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

/* ---------- 查询状态持久化: 刷新/重开后恢复上次查询 ---------- */
function saveState() {
  if (!stateReady) return;
  try {
    const ds = allDates();
    const ids = ["showRatio", "showPrice", "showVal", "showFlow", "showOwn"];
    localStorage.setItem(SKEY, JSON.stringify({
      picked,
      secs: [...sectorsSel], inds: [...industriesSel],
      d0: ds[+$("dStart").value] || null, d1: ds[+$("dEnd").value] || null,
      tg: ids.map(id => $(id) ? $(id).checked : true),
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

/* ---------- 时间滑块 ---------- */
function initSliders() {
  const n = allDates().length - 1;
  $("dStart").max = n; $("dEnd").max = n;
  $("dEnd").value = n;
  $("dStart").oninput = syncSliders; $("dEnd").oninput = syncSliders;
  syncSliders();
}
function syncSliders() {
  const n = allDates().length - 1;
  let a = +$("dStart").value, b = +$("dEnd").value;
  if (a > b) { [a, b] = [b, a]; $("dStart").value = a; $("dEnd").value = b; }
  $("dStartLabel").textContent = allDates()[a];
  $("dEndLabel").textContent = allDates()[b];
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
  if (!chart) chart = echarts.init($("chart"));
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
    renderSelTable();
    return;
  }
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
  renderSelTable();
}

/* ---------- 所选个股统计表 ---------- */
function renderSelTable() {
  if (!picked.length) { $("selTable").innerHTML = ""; return; }
  const ds = allDates(), n = ds.length;
  const head = "<tr><th>代码</th><th>名称</th><th>分类</th><th>最新持仓比例</th><th>Δ1日</th><th>Δ5日</th><th>Δ30日</th><th>Δ90日</th><th>最新价</th></tr>";
  const rows = picked.map(c => {
    const m = metaFor(c) || {}, s = seriesFor(c);
    const r = s.ratio, p = s.close;
    const last = r[n - 1];
    const d = k => { const j = n - 1 - k; return (last !== null && r[j] !== null && last !== undefined && r[j] !== undefined) ? +(last - r[j]).toFixed(2) : null; };
    return `<tr><td>${c}</td><td>${m.n || ""}</td><td>${m.s || ""} / ${m.i === "ETF" ? "ETF" : (m.i || "")}</td>
      <td>${fmtN(last)}%</td>
      <td class="${cls(d(1))}">${d(1) !== null ? (d(1) > 0 ? "+" : "") + d(1) + "pp" : "—"}</td>
      <td class="${cls(d(5))}">${d(5) !== null ? (d(5) > 0 ? "+" : "") + d(5) + "pp" : "—"}</td>
      <td class="${cls(d(30))}">${d(30) !== null ? (d(30) > 0 ? "+" : "") + d(30) + "pp" : "—"}</td>
      <td class="${cls(d(90))}">${d(90) !== null ? (d(90) > 0 ? "+" : "") + d(90) + "pp" : "—"}</td>
      <td>${fmtN(p[n - 1], 2)}</td></tr>`;
  }).join("");
  $("selTable").innerHTML = `<table class="itab">${head}${rows}</table>`;
}

/* ---------- 板块意义表 ---------- */
function renderSig() {
  if (!ANA || !ANA.significance) return;
  const rows = ANA.significance.map(r => {
    const g = r.grade === "显著" ? "g3" : r.grade === "中等" ? "g2" : "g1";
    return `<tr><td><b>${r.i}</b></td><td>${r.sector}</td><td>${r.n}</td>
      <td>${fmtN(r.own)}%</td><td>${r.cov}</td><td>${fmtN(r.val, 0)}</td>
      <td class="${cls(r.flow20)}">${fmtN(r.flow20, 1)}</td>
      <td>${r.corr === null ? "—" : fmtN(r.corr, 3)}</td>
      <td><span class="tag ${g}">${r.grade}</span></td></tr>`;
  }).join("");
  $("sigTable").innerHTML = `<thead><tr><th>二级行业 (GICS口径)</th><th>一级</th><th>个股数</th><th>平均持仓比例</th><th>覆盖(>1%)</th><th>持仓市值(亿)</th><th>近20日净流入(亿)</th><th>信号-收益相关</th><th>评级</th></tr></thead><tbody>${rows}</tbody>`;
  const strong = ANA.significance.filter(r => r.grade === "显著").slice(0, 6).map(r => r.i);
  const weak = ANA.significance.filter(r => r.grade === "较弱").slice(0, 6).map(r => r.i);
  $("sigNote").innerHTML = `<b>结论：</b>南向数据定价意义更显著的板块：<b>${strong.join("、") || "—"}</b>（南向持仓占比高、覆盖个股多，且增减持信号与后续收益有稳定关联——正相关为正向跟随，负相关为反向修正）。
    ${weak.length ? `参考意义不大的板块：<b>${weak.join("、")}</b> 等——南向占比低、覆盖个股少，或增减持与股价缺乏稳定联动，其定价更多由外资（国际中介）与公司行为主导。` : ""}
    <br>相关系数为行业内个股「5日增减持 vs 未来20日收益」的混合相关，事件重叠会抬高显著性，|相关|越大说明南向流向信息含量越高，方向正负均可使用。`;
}

/* ---------- 策略与回测 ---------- */
const SIGNAME = { r1: "1日相对增减持", r5: "5日相对增减持", r30: "30日相对增减持", r90: "90日相对增减持",
  a1: "1日增减持", a5: "5日增减持", a30: "30日增减持", a90: "90日增减持" };
const FWDNAME = { f10: "未来10日", f20: "未来20日", f40: "未来40日" };
function renderStrategy() {
  if (!ANA) return;
  const rows = ANA.picks.map((p, k) => {
    return `<tr><td>${k + 1}</td><td><b>${p.c}</b> ${p.n}</td><td>${p.s} / ${p.i === "ETF" ? "ETF" : (p.i || "")}</td>
      <td>${fmtN(p.r)}%</td>
      <td class="${cls(p.a1)}">${(p.a1 > 0 ? "+" : "") + fmtN(p.a1)}pp</td>
      <td class="${cls(p.a5)}">${(p.a5 > 0 ? "+" : "") + fmtN(p.a5)}pp</td>
      <td class="${cls(p.a30)}">${(p.a30 > 0 ? "+" : "") + fmtN(p.a30)}pp</td>
      <td class="${cls(p.a90)}">${(p.a90 > 0 ? "+" : "") + fmtN(p.a90)}pp</td>
      <td class="${cls(p.a5)}">${(p.a5 < 0 ? "减持" : "增持")}${fmtN(Math.abs(p.r5) / 10, 1)}成</td>
      <td><b>${p.hold}</b></td>
      <td>${p.exp === null || p.exp === undefined ? "—" : (p.exp > 0 ? "+" : "") + fmtN(p.exp) + "%"}</td>
      <td>${p.win === null || p.win === undefined ? "—" : fmtN(p.win, 1) + "%"}</td></tr>`;
  }).join("");
  $("pickTable").innerHTML = `<thead><tr><th>#</th><th>标的</th><th>分类</th><th>当前持仓比例</th><th>Δ1日</th><th>Δ5日</th><th>Δ30日</th><th>Δ90日</th><th>信号强度</th><th>建议持仓期限</th><th>回测预期收益</th><th>回测胜率(置信)</th></tr></thead><tbody>${rows}</tbody>`;
  $("pickNote").innerHTML = `<b>策略逻辑（反向）：</b>对 13 万+ 样本的事件研究显示，南向资金<b>大幅增持</b>的个股未来 20 日平均偏弱（追高效应，最增持十分位 −0.71% vs 全样本 −0.11%），而<b>大幅减持</b>后的个股偏强（最减持十分位 +0.54%，胜率 48.5% vs 全样本 45.7%）。
    因此建议按「反向综合 Z 分」排序：Z = 0.6×(−5日相对增减持) + 0.25×(−30日) + 0.15×(−90日)，只选南向持仓市值 ≥10 亿港元的标的。预期收益/胜率 = 该标的 5 日增减持落入的回测分位桶均值/胜率，<b>为历史统计而非预测</b>，置信度中等；建议配合止损（−8%）与分散（单票 ≤10% 仓位）。`;

  // 回测曲线
  const cv = ANA.curve;
  const bt = echarts.init($("btChart"));
  bt.setOption({
    backgroundColor: "transparent", animation: false,
    tooltip: { trigger: "axis" },
    legend: { top: 0, textStyle: { fontSize: 11 } },
    grid: { left: 52, right: 20, top: 30, bottom: 40 },
    xAxis: { type: "category", data: cv.dates, axisLabel: { fontSize: 10 } },
    yAxis: { type: "value", axisLabel: { formatter: v => (v * 100 - 100).toFixed(0) + "%" } },
    series: [
      { name: "信号组合(反向Top10%)", type: "line", data: cv.top, symbol: "none", lineStyle: { width: 1.8, color: "#c8322b" }, itemStyle: { color: "#c8322b" } },
      { name: "可比样本等权基准", type: "line", data: cv.bench, symbol: "none", lineStyle: { width: 1.4, color: "#6b7580" }, itemStyle: { color: "#6b7580" } },
    ],
  });
  const a = cv.top[cv.top.length - 1], b = cv.bench[cv.bench.length - 1];
  $("btStatV").textContent = `${((a - 1) * 100).toFixed(1)}% vs ${((b - 1) * 100).toFixed(1)}%`;
  $("btStatV").className = "v " + (a > b ? "up" : "down");
  $("btStatS").textContent = `满仓路径回测（每 20 个交易日按 5 日反向信号调仓、持有 20 日、Top10% 等权、样本为南向持仓 ≥10 亿港元个股）。路径波动大、单一路径未必体现长样本优势，以事件研究分位表为准。`;

  // 分位表 (最优组合 r5 × f20)
  const st = ANA.backtest["r5_f20"];
  const tr = st.buckets.map((b, i) => `<tr><td>D${i + 1}${i === 0 ? " (大幅增持)" : i === 9 ? " (大幅减持)" : ""}</td>
    <td>${fmtN(b.lo, 2)} ~ ${fmtN(b.hi, 2)}</td><td>${b.n}</td>
    <td class="${cls(b.mean)}">${(b.mean > 0 ? "+" : "") + fmtN(b.mean)}%</td>
    <td>${fmtN(b.med, 2)}%</td><td>${fmtN(b.win, 1)}%</td></tr>`).join("");
  $("btTable").innerHTML = `<thead><tr><th>十分位</th><th>5日相对增减持区间%</th><th>样本数</th><th>未来20日均值</th><th>中位数</th><th>胜率</th></tr></thead><tbody>${tr}</tbody>
    <tfoot><tr><td colspan="2">全样本</td><td>${st.n}</td><td>${st.all_mean}%</td><td>—</td><td>${st.all_win}%</td></tr></tfoot>`;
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
    initSliders(); renderKPI(); renderChart();
    log.push("✅ 更新完成，已写入本地缓存");
  } catch (e) {
    log.push("❌ 更新失败: " + e.message);
  }
  $("updLog").innerHTML = log.map(l => `<div>${l}</div>`).join("");
  $("updLog").classList.add("open");
  btn.disabled = false; btn.textContent = "↻ 抓取最新数据";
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

/* ---------- 启动 ---------- */
(async function main() {
  $("btnUpdate").onclick = doUpdate;
  $("updFold").onclick = () => $("updLog").classList.toggle("open");
  ["showRatio", "showPrice", "showVal", "showFlow", "showOwn"].forEach(id => $(id).onchange = () => { renderChart(); saveState(); });
  window.addEventListener("resize", () => chart && chart.resize());
  await loadAll();
  initStockInput(); initCategoryChecks(); initSliders(); initNav();
  const restored = restoreState();
  stateReady = true; saveState();
  renderKPI(); renderSig(); renderStrategy(); renderChart();
  if (restored) toast("已恢复上次的查询内容");
})();
