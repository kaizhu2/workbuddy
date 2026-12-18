/* 解禁交易策略页 · strategy.js */
const $ = s => document.querySelector(s);
const fmtPct = v => v == null ? "—" : (v > 0 ? "+" : "") + Number(v).toFixed(2) + "%";
const cls = v => v == null ? "" : (v < 0 ? "down" : "up");
const MKT = { a: "A股", hk: "港股", us: "美股" };
const CAT_LABEL = {
  all: "全部类型", ipo_holder: "控股/PE股东", ipo_corner: "IPO基石/战配",
  pe_place: "定增/配售", incentive: "股权激励", mixed: "多类合并", other: "其他"
};
let D = null, chart = null, facChart = null;

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function fmtSegment(seg) {
  if (!seg || seg === "all") return "全部类型";
  return seg.split("|").map(p => {
    if (p.startsWith("size:")) return "规模 " + p.slice(5);
    if (p.startsWith("preRunup:")) return "T-25~T-5 " + p.slice(9);
    if (p.startsWith("runup:")) return "T-20~T-1 " + p.slice(6);
    return CAT_LABEL[p] || p;
  }).join(" · ");
}

async function boot() {
  try {
    D = await (await fetch("./data/strategy-data.json?v=" + Date.now(), { cache: "no-store" })).json();
  } catch (e) {
    try { D = JSON.parse(localStorage.getItem("lockup_strategy_cache") || "null"); } catch (_) {}
  }
  if (!D) {
    $("#live").innerHTML = `<span class="mut">策略数据加载失败，请点击右上角「更新」重试</span>`;
    return;
  }
  try { localStorage.setItem("lockup_strategy_cache", JSON.stringify(D)); } catch (_) {}
  renderAll();
  $("#btnUpdate").addEventListener("click", update);
}

function renderAll() {
  renderKpis();
  if (!chart) initCurve();
  renderCurve();
  renderGroups();
  renderStrats();
  renderUpcoming();
  const stp = document.querySelector("header .upd-stamp b");
  const gAt = D.meta?.upcomingUpdatedAt || D.meta?.generatedAt;
  if (stp && gAt) stp.textContent = gAt.slice(0, 16).replace("T", " ");
  $("#hdmeta").innerHTML = "";
}

async function update() {
  const b = $("#btnUpdate");
  b.disabled = true; b.textContent = "更新中…";
  try {
    D = await (await fetch("./data/strategy-data.json?v=" + Date.now(), { cache: "no-store" })).json();
    localStorage.setItem("lockup_strategy_cache", JSON.stringify(D));
    renderAll();
    b.textContent = "已更新";
  } catch (e) { b.textContent = "失败"; }
  b.disabled = false;
  setTimeout(() => b.textContent = "更新", 2200);
}

function renderKpis() {
  const s = D.meta.samples || { a: 0, hk: 0, us: 0 };
  const best = (D.strategies || []).filter(x => x.t > 2 && (x.oosAvgRet == null || x.oosAvgRet > 0));
  const d20 = avgD20();
  const kpis = [
    { t: "5年回测样本", v: `${(s.a + s.hk + s.us).toLocaleString("zh-CN")}`, d: `A股 ${s.a} · 港股 ${s.hk} · 美股 ${s.us}` },
    { t: "OOS验证策略", v: `${(D.strategies || []).length}`, d: `t>2 且样本外正超额 ${best.length} 个` },
    { t: "解禁后20日平均超额", v: fmtPct(d20), d: "T-1→T+20（前复权，含解禁当日）", c: d20 < 0 ? "down" : "up" },
    { t: "未来一周解禁", v: `${(D.upcoming || []).length}`, d: `预测更新 ${D.meta?.upcomingDate || D.meta?.generatedDate || "—"}` },
  ];
  $("#kpis").innerHTML = kpis.map(k => `
    <div class="kpi"><div class="kt">${k.t}</div>
    <div class="kv ${k.c || ""}">${k.v}</div><div class="kd">${k.d}</div></div>`).join("");
}

function avgD20() {
  let xs = [], tot = 0;
  for (const m of ["a", "hk", "us"]) {
    const g = (D.groups || []).find(g => g.market === m && g.catKey === "all" && g.factor === "all");
    if (g && g.avgD20 != null) { xs.push(g.avgD20 * g.n); tot += g.n; }
  }
  return tot ? xs.reduce((a, b) => a + b, 0) / tot : null;
}

function initCurve() {
  chart = echarts.init($("#chartCurve"));
  window.addEventListener("resize", () => { if (chart) chart.resize(); if (facChart) facChart.resize(); });
  const sel = $("#selType");
  const cks = new Set();
  for (const m of ["a", "hk", "us"])
    for (const k of Object.keys(D.curves[m] || {})) if (k !== "labels" && k !== "n" && k !== "all") cks.add(k);
  sel.innerHTML = '<option value="all">全部类型</option>' + [...cks].map(k => `<option value="${k}">${CAT_LABEL[k] || k}</option>`).join("");
}

function renderCurve() {
  const m = $("#selMarket").value, ty = $("#selType").value;
  const c = D.curves[m], key = ty === "all" ? "all" : ty;
  const series = c && c[key] ? c[key] : c?.all;
  $("#curveNote").textContent = series ? `样本 ${series.n} 条事件 · 相对同池等权基准 · T-1 归零` : "该组合样本不足";
  if (!series) return;
  const dark = document.documentElement.dataset.theme === "dark";
  const txtCol = dark ? "#9aa4ae" : "#6b7580";
  const axCol = dark ? "#3a424b" : "#e3e6ea";
  const spCol = dark ? "#262c33" : "#eef1f4";
  const bandCol = dark ? "rgba(91,143,249,0.16)" : "rgba(43,108,176,0.10)";
  const p25 = series.p25 || [];
  const p75 = series.p75 || [];
  const bandSpan = p25.map((v, idx) => (v != null && p75[idx] != null) ? +(p75[idx] - v).toFixed(2) : null);

  chart.setOption({
    backgroundColor: "transparent",
    grid: { left: 54, right: 22, top: 42, bottom: 32 },
    tooltip: {
      trigger: "axis", confine: true,
      formatter(ps) {
        if (!ps || !ps.length) return "";
        const idx = ps[0].dataIndex;
        const lbl = ps[0].axisValue;
        const avgV = series.avg[idx], medV = series.med[idx], lo = p25[idx], hi = p75[idx];
        return `<div style="min-width:170px"><b>${lbl}</b>（${MKT[m]} · n=${series.n}）<br>` +
          `<span style="color:#c8322b">●</span> 平均超额: <b>${fmtPct(avgV)}</b><br>` +
          `<span style="color:#7f8c9b">●</span> 中位数: <b>${fmtPct(medV)}</b><br>` +
          `<span style="color:#2b6cb0">■</span> P25~P75: <b>${fmtPct(lo)} ~ ${fmtPct(hi)}</b></div>`;
      }
    },
    legend: {
      top: 4, icon: "roundRect", itemWidth: 12, itemHeight: 8,
      data: ["平均超额收益", "中位数", "P25~P75区间"],
      textStyle: { fontSize: 12, color: txtCol }
    },
    xAxis: {
      type: "category", data: c.labels.map(x => "T" + (x > 0 ? "+" : "") + x),
      axisLabel: { interval: 4, fontSize: 11, color: txtCol },
      axisLine: { lineStyle: { color: axCol } }
    },
    yAxis: {
      type: "value",
      axisLabel: { formatter: "{value}%", fontSize: 11, color: txtCol },
      splitLine: { lineStyle: { color: spCol, type: "dashed" } }
    },
    series: [
      {
        name: "_p25_base", type: "line", stack: "iqr", data: p25,
        showSymbol: false, silent: true, lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 },
        tooltip: { show: false }
      },
      {
        name: "P25~P75区间", type: "line", stack: "iqr", data: bandSpan,
        showSymbol: false, silent: true,
        lineStyle: { opacity: 0 },
        itemStyle: { color: "rgba(43,108,176,0.35)" },
        areaStyle: { color: bandCol }
      },
      {
        name: "平均超额收益", type: "line", data: series.avg, showSymbol: false, smooth: 0.15,
        lineStyle: { width: 2.6, color: "#c8322b" }, itemStyle: { color: "#c8322b" },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: "rgba(200,50,43,0.14)" },
            { offset: 1, color: "rgba(200,50,43,0.0)" }
          ])
        },
        markLine: {
          silent: true, symbol: "none",
          data: [
            {
              xAxis: c.labels.indexOf(0),
              label: {
                formatter: "解禁日 T0", fontSize: 10.5, fontWeight: 600, color: "#a9812f",
                position: "insideEndTop", backgroundColor: dark ? "rgba(20,24,30,0.85)" : "rgba(255,255,255,0.85)",
                padding: [2, 6], borderRadius: 3
              },
              lineStyle: { color: "#a9812f", type: "dashed", width: 1.4 }
            },
            { yAxis: 0, label: { show: false }, lineStyle: { color: dark ? "#4a5562" : "#bcc5cf", type: "solid", width: 1 } }
          ]
        }
      },
      {
        name: "中位数", type: "line", data: series.med, showSymbol: false, smooth: 0.15,
        lineStyle: { width: 1.6, type: "dashed", color: dark ? "#cbd5e1" : "#64748b" },
        itemStyle: { color: dark ? "#cbd5e1" : "#64748b" }
      }
    ]
  }, true);
}

function renderFactorChart(rows) {
  const el = $("#chartFactor");
  if (!el || !window.echarts) return;
  if (!facChart) facChart = echarts.init(el);
  if (!rows.length) { facChart.clear(); return; }
  const dark = document.documentElement.dataset.theme === "dark";
  const txtCol = dark ? "#9aa4ae" : "#6b7580";
  const axCol = dark ? "#3a424b" : "#e3e6ea";
  const spCol = dark ? "#262c33" : "#eef1f4";
  const labels = rows.map(g => g.catKey === "all" && g.factor === "all" ? MKT[g.market] + "全部" : (CAT_LABEL[g.label] || g.label));
  const vals = rows.map(g => ({
    value: g.avgD20 ?? 0,
    itemStyle: {
      color: (g.avgD20 ?? 0) <= -1.5 ? "#c8322b" : ((g.avgD20 ?? 0) < 0 ? "#d97706" : "#1b8a5a"),
      borderRadius: (g.avgD20 ?? 0) >= 0 ? [3, 3, 0, 0] : [0, 0, 3, 3]
    }
  }));
  facChart.setOption({
    backgroundColor: "transparent",
    grid: { left: 50, right: 16, top: 24, bottom: 28 },
    tooltip: {
      trigger: "axis", confine: true,
      formatter(ps) {
        if (!ps || !ps.length) return "";
        const g = rows[ps[0].dataIndex];
        return `<b>${labels[ps[0].dataIndex]}</b>（n=${g.n}）<br>解禁后20日平均超额: <b>${fmtPct(g.avgD20)}</b><br>中位数: <b>${fmtPct(g.medD20)}</b> · 下跌概率: <b>${g.winD20 ?? "—"}%</b> · t=${g.tD20 ?? "—"}`;
      }
    },
    xAxis: { type: "category", data: labels, axisLabel: { fontSize: 11, color: txtCol }, axisLine: { lineStyle: { color: axCol } } },
    yAxis: { type: "value", name: "20日超额(%)", nameTextStyle: { fontSize: 10, color: txtCol }, axisLabel: { formatter: "{value}%", fontSize: 10, color: txtCol }, splitLine: { lineStyle: { color: spCol, type: "dashed" } } },
    series: [{
      type: "bar", barMaxWidth: 36, data: vals,
      label: { show: true, position: "top", fontSize: 10, color: txtCol, formatter: p => fmtPct(p.value) }
    }]
  }, true);
}

function renderGroups() {
  const m = $("#selFacMkt").value, f = $("#selFac").value;
  const rows = (D.groups || []).filter(g => g.market === m && (f === "all" ? g.factor === "all" : g.factor === f))
    .sort((a, b) => (a.avgD20 ?? 0) - (b.avgD20 ?? 0));
  renderFactorChart(rows);
  const tb = $("#facTable tbody");
  tb.innerHTML = rows.map(g => `
    <tr>
      <td>${g.catKey === "all" && g.factor === "all" ? MKT[g.market] + "全部" : (CAT_LABEL[g.label] || g.label)}</td>
      <td>${g.n}</td>
      <td class="${(g.winD20 ?? 50) > 55 ? "down" : ""}">${g.winD20 == null ? "—" : g.winD20 + "%"}</td>
      <td class="${cls(g.avgD0)}">${fmtPct(g.avgD0)}</td>
      <td class="${cls(g.avgD20)}"><b>${fmtPct(g.avgD20)}</b></td>
      <td class="${cls(g.medD20)}">${fmtPct(g.medD20)}</td>
      <td class="mono">${g.p25D20 == null ? "—" : g.p25D20 + "% ~ " + g.p75D20 + "%"}</td>
      <td class="${cls(g.avgDD20)}">${fmtPct(g.avgDD20)}</td>
      <td>${g.tD20 ?? "—"}${Math.abs(g.tD20 || 0) > 1.96 ? " *" : ""}</td>
    </tr>`).join("") || `<tr><td colspan="9" class="empty">该分组样本不足</td></tr>`;
}

function renderStrats() {
  const cards = (D.strategies || []).slice(0, 12).map(s => {
    const dirCls = s.direction.includes("买入") || s.direction.includes("抄底") ? "up" : "down";
    const oosTxt = s.oosAvgRet != null ? `${fmtPct(s.oosAvgRet)} (n=${s.oosN})` : "—";
    return `<div class="scard">
      <div class="scard-top">
        <span class="stag">${s.mktName}</span>
        <span class="stag g">${esc(fmtSegment(s.segment))}</span>
        <span class="sdir ${dirCls}">${s.direction}</span>
      </div>
      <div class="scard-name">${s.name} <span class="oos-badge">OOS ${fmtPct(s.oosAvgRet)}</span></div>
      <div class="scard-rule">${esc(s.rule)}</div>
      <div class="scard-stats">
        <div><i>净超额均值</i><b class="${cls(s.avgRet)}">${fmtPct(s.avgRet)}</b></div>
        <div><i>样本外OOS</i><b class="${cls(s.oosAvgRet)}">${oosTxt}</b></div>
        <div><i>胜率</i><b>${s.winRate}%</b></div>
        <div><i>单笔夏普</i><b>${s.sharpe != null ? s.sharpe : "—"}</b></div>
        <div><i>样本 / t值</i><b>${s.n} / ${s.t}</b></div>
      </div>
      ${s.note ? `<div class="mut" style="font-size:11.5px;margin-top:6px">⚠ ${esc(s.note)}</div>` : ""}
    </div>`;
  }).join("");
  $("#stratCards").innerHTML = cards || `<div class="empty">暂无通过无前视偏差与样本外验证的显著策略</div>`;
}

function renderUpcoming() {
  const tb = $("#upTable tbody");
  tb.innerHTML = (D.upcoming || []).map(u => {
    const dr = u.dropRange ? `${u.dropRange[0]}% ~ ${u.dropRange[1]}%` : "—";
    const impCls = (u.impact || "").includes("负面") ? "down" : "";
    const adtHtml = u.adtMult != null ? ` <span class="adt-tag ${u.adtMult >= 10 ? "hot" : u.adtMult >= 3 ? "warm" : "cool"}" title="解禁市值 / 20日日均成交额">${u.adtMult}×ADT</span>` : "";
    return `<tr title="${esc(u.note || "")}">
      <td class="mono">${u.date}</td>
      <td><b>${esc(u.name)}</b> <span class="mut">${u.code}</span></td>
      <td>${MKT[u.market] || u.market}</td>
      <td>${esc(u.cat || "")}</td>
      <td class="mono">${u.sizeRatio != null ? u.sizeRatio + "%" : "—"}${adtHtml}</td>
      <td class="${impCls}">${esc(u.impact)}${u.segAvgD20 != null ? ` <span class="mut">(历史均值${fmtPct(u.segAvgD20)})</span>` : ""}</td>
      <td class="mono ${u.dropRange && u.dropRange[0] < 0 ? "down" : ""}">${dr}</td>
      <td><b>${esc(u.direction)}</b></td>
      <td>${esc(u.hold)}</td>
      <td>${esc(u.confidence)}${u.segN ? ` <span class="mut">n=${u.segN}</span>` : ""}</td>
    </tr>`;
  }).join("") || `<tr><td colspan="10" class="empty">未来7天无解禁事件</td></tr>`;
}

boot();

document.addEventListener("desk-theme-change", () => { if (D) { renderCurve(); renderGroups(); } });
window.addEventListener("themechange", () => { if (D) { renderCurve(); renderGroups(); } });
