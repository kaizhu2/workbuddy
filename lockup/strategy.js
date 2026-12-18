/* 解禁交易策略页 */
const $ = s => document.querySelector(s);
const fmtPct = v => v == null ? "—" : (v > 0 ? "+" : "") + v.toFixed(2) + "%";
const cls = v => v == null ? "" : (v < 0 ? "down" : "up");
const MKT = { a: "A股", hk: "港股", us: "美股" };
let D = null, chart = null;

async function boot() {
  try {
    D = await (await fetch("./data/strategy-data.json?v=" + Date.now(), { cache: "no-store" })).json();
  } catch (e) {
    try {
      D = JSON.parse(localStorage.getItem("lockup_strategy_cache") || "null");
    } catch (_) {}
  }
  if (!D) {
    $("#live").innerHTML = `<span class="mut">策略数据加载失败，请点击右上角「⟳ 更新数据」重试</span>`;
    return;
  }
  try { localStorage.setItem("lockup_strategy_cache", JSON.stringify(D)); } catch (_) {}
  renderKpis();
  initCurve();
  renderCurve();
  renderGroups();
  renderStrats();
  renderUpcoming();
  $("#hdmeta").innerHTML = `回测区间 ${D.meta?.period || "—"}<br>样本 A ${D.meta?.samples?.a || 0} · 港 ${D.meta?.samples?.hk || 0} · 美 ${D.meta?.samples?.us || 0}`;
  $("#btnUpdate").addEventListener("click", update);
}

async function update() {
  const b = $("#btnUpdate");
  b.disabled = true; b.textContent = "⟳ 更新中…";
  try {
    D = await (await fetch("./data/strategy-data.json?v=" + Date.now(), { cache: "no-store" })).json();
    localStorage.setItem("lockup_strategy_cache", JSON.stringify(D));
    renderKpis(); renderCurve(); renderGroups(); renderStrats(); renderUpcoming();
    b.textContent = "✓ 已更新 " + new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  } catch (e) { b.textContent = "✗ 更新失败"; }
  b.disabled = false;
  setTimeout(() => b.textContent = "⟳ 更新数据", 3000);
}

function renderKpis() {
  const s = D.meta.samples, best = D.strategies.filter(x => x.t > 2);
  const mktBest = {};
  for (const m of ["a", "hk", "us"]) {
    const c = D.curves[m]?.all;
    mktBest[m] = c ? c.avg[46] : null;   // T+40
  }
  const kpis = [
    { t: "回测样本", v: `${s.a + s.hk + s.us}`, d: `A股 ${s.a} · 港股 ${s.hk} · 美股 ${s.us}` },
    { t: "有效策略", v: `${D.strategies.length}`, d: `t>2 的强显著策略 ${best.length} 个` },
    { t: "解禁后20日平均超额", v: fmtPct(avgD20()), d: "T-1→T+20, 含解禁当日", c: avgD20() < 0 ? "down" : "up" },
    { t: "未来一周解禁", v: `${D.upcoming.length}`, d: "已套用最优策略给出判断" },
  ];
  $("#kpis").innerHTML = kpis.map(k => `
    <div class="kpi"><div class="kt">${k.t}</div>
    <div class="kv ${k.c || ""}">${k.v}</div><div class="kd">${k.d}</div></div>`).join("");
}
function avgD20() {
  let xs = [];
  for (const m of ["a", "hk", "us"]) {
    const g = (D.groups || []).find(g => g.market === m && g.catKey === "all" && g.factor === "all");
    if (g && g.avgD20 != null) xs.push(g.avgD20 * g.n);
  }
  const tot = (D.groups || []).filter(g => g.market && g.catKey === "all" && g.factor === "all").reduce((s, g) => s + g.n, 0);
  return tot ? xs.reduce((a, b) => a + b, 0) / tot : null;
}

function initCurve() {
  chart = echarts.init($("#chartCurve"));
  window.addEventListener("resize", () => chart.resize());
  // 类型下拉
  const sel = $("#selType");
  const cks = new Set();
  for (const m of ["a", "hk", "us"])
    for (const k of Object.keys(D.curves[m] || {})) if (k !== "labels" && k !== "n" && k !== "all") cks.add(k);
  sel.innerHTML = '<option value="all">全部</option>' + [...cks].map(k => `<option value="${k}">${k}</option>`).join("");
}

function renderCurve() {
  const m = $("#selMarket").value, ty = $("#selType").value;
  const c = D.curves[m], key = ty === "all" ? "all" : ty;
  const series = c && c[key] ? c[key] : c?.all;
  $("#curveNote").textContent = series ? `样本 ${series.n} 条事件` : "该组合样本不足";
  if (!series) return;
  const mk = "同池等权基准";
  const dark = document.documentElement.dataset.theme === "dark";
  const txtCol = dark ? "#9aa4ae" : "#6b7580";
  const spCol = dark ? "#262c33" : "#eef1f4";
  chart.setOption({
    backgroundColor: "transparent",
    grid: { left: 52, right: 20, top: 36, bottom: 28 },
    tooltip: { trigger: "axis", confine: true, valueFormatter: v => v == null ? "—" : (Number(v) > 0 ? "+" : "") + Number(v).toFixed(2) + "%" },
    legend: { top: 2, textStyle: { fontSize: 12, color: txtCol } },
    xAxis: { type: "category", data: c.labels.map(x => "T" + (x > 0 ? "+" : "") + x),
             axisLabel: { interval: 4, fontSize: 11, color: txtCol } },
    yAxis: { type: "value", axisLabel: { formatter: "{value}%", fontSize: 11, color: txtCol }, splitLine: { lineStyle: { color: spCol } } },
    series: [
      { name: "平均超额收益", type: "line", data: series.avg, showSymbol: false, lineStyle: { width: 2.4, color: "#c0392b" }, itemStyle: { color: "#c0392b" },
        areaStyle: { color: "rgba(192,57,43,.06)" },
        markLine: { silent: true, symbol: "none",
          data: [
            { xAxis: c.labels.indexOf(0), label: { formatter: "解禁日 T0", fontSize: 10, color: "#a9812f", position: "insideEndTop" }, lineStyle: { color: "#a9812f", type: "dashed", width: 1 } },
            { yAxis: 0, label: { show: false }, lineStyle: { color: dark ? "#4a5562" : "#bcc5cf", type: "dashed", width: 1 } },
          ] } },
      { name: "中位数", type: "line", data: series.med, showSymbol: false, lineStyle: { width: 1.4, type: "dashed", color: "#7f8c9b" }, itemStyle: { color: "#7f8c9b" } },
      { name: "P25~P75下沿", type: "line", data: series.p25, showSymbol: false, lineStyle: { opacity: .5, width: 1, color: "#2980b9" }, itemStyle: { color: "#2980b9" } },
      { name: "P75上沿", type: "line", data: series.p75, showSymbol: false, lineStyle: { opacity: .5, width: 1, color: "#27ae60" }, itemStyle: { color: "#27ae60" } },
    ],
  }, true);
}

function renderGroups() {
  const m = $("#selFacMkt").value, f = $("#selFac").value;
  const rows = (D.groups || []).filter(g => g.market === m && (f === "all" ? g.factor === "all" : g.factor === f));
  const tb = $("#facTable tbody");
  tb.innerHTML = rows.sort((a, b) => (a.avgD20 ?? 0) - (b.avgD20 ?? 0)).map(g => `
    <tr>
      <td>${g.catKey === "all" && g.factor === "all" ? MKT[g.market] + "全部" : g.label}${g.catKey && g.catKey !== "all" && g.factor === "all" ? ` <span class="mut">(${g.catKey})</span>` : ""}</td>
      <td>${g.n}</td>
      <td class="${(g.winD20 ?? 50) > 55 ? "down" : ""}">${g.winD20 == null ? "—" : g.winD20 + "%"}</td>
      <td class="${cls(g.avgD0)}">${fmtPct(g.avgD0)}</td>
      <td class="${cls(g.avgD20)}">${fmtPct(g.avgD20)}</td>
      <td class="${cls(g.medD20)}">${fmtPct(g.medD20)}</td>
      <td class="mono">${g.p25D20 == null ? "—" : g.p25D20 + "% ~ " + g.p75D20 + "%"}</td>
      <td class="${cls(g.avgDD20)}">${fmtPct(g.avgDD20)}</td>
      <td>${g.tD20 ?? "—"}${Math.abs(g.tD20 || 0) > 1.96 ? " *" : ""}</td>
    </tr>`).join("") || `<tr><td colspan="9" class="empty">该分组样本不足</td></tr>`;
}

function renderStrats() {
  const cards = (D.strategies || []).slice(0, 12).map(s => {
    const dirCls = s.direction.includes("买入") || s.direction.includes("抄底") ? "up" : "down";
    return `<div class="scard">
      <div class="scard-top">
        <span class="stag">${s.mktName}</span>
        <span class="stag g">${s.segment === "all" ? "全部类型" : s.segment.replace("|", " · ")}</span>
        <span class="sdir ${dirCls}">${s.direction}</span>
      </div>
      <div class="scard-name">${s.name}</div>
      <div class="scard-rule">${s.rule}</div>
      <div class="scard-stats">
        <div><i>单次平均</i><b class="${cls(s.avgRet)}">${fmtPct(s.avgRet)}</b></div>
        <div><i>胜率</i><b>${s.winRate}%</b></div>
        <div><i>中位数</i><b class="${cls(s.medRet)}">${fmtPct(s.medRet)}</b></div>
        <div><i>样本</i><b>${s.n}</b></div>
        <div><i>t值</i><b>${s.t}</b></div>
      </div>
      ${s.note ? `<div class="mut" style="font-size:11.5px;margin-top:6px">⚠ ${s.note}</div>` : ""}
    </div>`;
  }).join("");
  $("#stratCards").innerHTML = cards || `<div class="empty">暂无显著策略（样本或信号不足）</div>`;
}

function renderUpcoming() {
  const tb = $("#upTable tbody");
  tb.innerHTML = (D.upcoming || []).map(u => {
    const dr = u.dropRange ? `${u.dropRange[0]}% ~ ${u.dropRange[1]}%` : "—";
    const impCls = u.impact.includes("负面") ? "down" : "";
    return `<tr>
      <td class="mono">${u.date}</td>
      <td><b>${u.name}</b> <span class="mut">${u.code}</span></td>
      <td>${MKT[u.market] || u.market}</td>
      <td>${u.cat || ""}</td>
      <td class="mono">${u.sizeRatio != null ? u.sizeRatio + "%" : "—"}</td>
      <td class="${impCls}">${u.impact}${u.segAvgD20 != null ? ` <span class="mut">(历史均值${fmtPct(u.segAvgD20)})</span>` : ""}</td>
      <td class="mono ${u.dropRange && u.dropRange[0] < 0 ? "down" : ""}">${dr}</td>
      <td><b>${u.direction}</b></td>
      <td>${u.hold}</td>
      <td>${u.confidence}${u.segN ? ` <span class="mut">n=${u.segN}</span>` : ""}</td>
    </tr>`;
  }).join("") || `<tr><td colspan="10" class="empty">未来7天无解禁事件</td></tr>`;
}

boot();

document.addEventListener("desk-theme-change", () => { if (D) renderCurve(); });
window.addEventListener("themechange", () => { if (D) renderCurve(); });
