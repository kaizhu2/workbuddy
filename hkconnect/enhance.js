/* ============================================================
 * hkconnect 增强模块: 个股详情抽屉 / 行业资金轮动 / CSV 导出
 * 依赖 app.js 的全局: META, SERIES, SECTOR, byCode, dates, mergeArr, fmtN, cls
 * 以独立脚本引入, 不改动原有逻辑, 失败不影响主页面。
 * ============================================================ */
(function () {
  "use strict";

  // 台账页不加载 app.js, 这些 let 变量不存在 -> 用 typeof 保护, 避免 ReferenceError
  const HAS_APP = (typeof SERIES !== "undefined" && typeof dates !== "undefined" && typeof byCode !== "undefined");
  function ready() {
    return HAS_APP && !!(SERIES && dates && dates.length && byCode && Object.keys(byCode).length);
  }

  /* ---------- 通用: 取个股数组 ---------- */
  function arr(code, key) {
    if (typeof mergeArr === "function") return mergeArr(key, code);
    if (HAS_APP && SERIES && SERIES[key] && SERIES[key][code]) return SERIES[key][code];
    return null;
  }
  function nfmt(v, d) { return (typeof fmtN === "function") ? fmtN(v, d) : (v == null || isNaN(v) ? "—" : (+v).toFixed(d || 2)); }
  function clsv(v) { return (typeof cls === "function") ? cls(v) : (v > 0 ? "up" : v < 0 ? "down" : ""); }

  /* ---------- 合股事件检测(前端简化版, 用于详情图标注) ---------- */
  function detectSplit(close) {
    const ev = [];
    for (let i = 1; i < close.length; i++) {
      const p0 = close[i - 1], p1 = close[i];
      if (!p0 || !p1 || p0 <= 0) continue;
      const r = p1 / p0;
      if (r < 1.8) continue;
      const k = Math.round(r);
      if (k < 2 || Math.abs(r - k) / k > 0.15) continue;
      const post = close.slice(i, Math.min(close.length, i + 4)).filter(x => x);
      if (post.length < 3) continue;
      if (Math.max(...post.map(x => Math.abs(x / p1 - 1))) > 0.30) continue;
      ev.push({ date: dates[i], ratio: k });
    }
    return ev;
  }

  /* ---------- 个股详情抽屉 ---------- */
  let detailChart = null;
  function openDetail(code) {
    if (!HAS_APP) return;
    const m = byCode[code] || {};
    const box = document.getElementById("detailDrawer");
    if (!box) return;
    document.getElementById("detailTitle").textContent = `${code} ${m.n || ""} · 个股详情`;
    document.getElementById("detailMeta").textContent = `一级：${m.s || "—"}　二级：${m.i || "—"}　类型：${m.t === "etf" ? "ETF" : "股票"}`;

    const ratio = arr(code, "ratio") || [];
    const shares = arr(code, "shares") || [];
    const close = arr(code, "close") || [];
    const mkt = dates.map((_, i) => (shares[i] && close[i]) ? shares[i] * close[i] / 1e8 : null);
    const events = detectSplit(close);

    // 区间统计(全区间末值 & 20日净流入)
    let lastR = null; for (let i = ratio.length - 1; i >= 0; i--) { if (ratio[i] != null) { lastR = ratio[i]; break; } }
    let lastMkt = null; for (let i = mkt.length - 1; i >= 0; i--) { if (mkt[i]) { lastMkt = mkt[i]; break; } }
    let flow20 = 0;
    const j = Math.max(1, shares.length - 20);
    for (let i = j; i < shares.length; i++) if (shares[i] && close[i]) flow20 += (shares[i] - (shares[i - 1] || 0)) * close[i] / 1e8;
    document.getElementById("detailStats").innerHTML = `
      <div class="ibox"><div class="l">期末持仓比例</div><div class="v">${lastR == null ? "—" : nfmt(lastR, 2) + "%"}</div></div>
      <div class="ibox"><div class="l">期末持仓市值</div><div class="v">${lastMkt == null ? "—" : nfmt(lastMkt, 1) + "亿"}</div></div>
      <div class="ibox"><div class="l">近20日净流入</div><div class="v ${clsv(flow20)}">${(flow20 > 0 ? "+" : "") + nfmt(flow20, 1) + "亿"}</div></div>
      <div class="ibox"><div class="l">合股事件</div><div class="v">${events.length} 次</div></div>`;
    document.getElementById("detailEvents").innerHTML = events.length
      ? "合股标注：" + events.map(e => `${e.date} (${e.ratio}:1)`).join("、") + "（历史价已前复权对齐）"
      : "区间内无检测到合股事件。";

    box.classList.add("open");
    const maskEl = document.getElementById("detailMask");
    if (maskEl) maskEl.classList.add("open");
    if (!window.echarts) return;
    setTimeout(() => {
      if (!detailChart) detailChart = echarts.init(document.getElementById("detailChart"));
      detailChart.resize();
      detailChart.setOption({
        backgroundColor: "transparent", animation: false,
        tooltip: { trigger: "axis" },
        legend: { top: 0, textStyle: { fontSize: 11 }, data: ["持仓比例%", "股价(前复权)", "持仓市值(亿)"] },
        grid: { left: 50, right: 56, top: 34, bottom: 60 },
        xAxis: { type: "category", data: dates, axisLabel: { fontSize: 10 } },
        yAxis: [
          { type: "value", name: "% / 亿", axisLabel: { fontSize: 10 }, splitLine: { lineStyle: { color: "#eef1f4" } } },
          { type: "value", name: "股价", axisLabel: { fontSize: 10 }, splitLine: { show: false } },
        ],
        dataZoom: [{ type: "inside" }, { type: "slider", height: 16, bottom: 6 }],
        series: [
          { name: "持仓比例%", type: "line", data: ratio, symbol: "none", lineStyle: { width: 1.6, color: "#2b5f8a" }, itemStyle: { color: "#2b5f8a" } },
          { name: "持仓市值(亿)", type: "line", data: mkt, symbol: "none", lineStyle: { width: 1.2, color: "#a9812f" }, itemStyle: { color: "#a9812f" } },
          { name: "股价(前复权)", type: "line", yAxisIndex: 1, data: close, symbol: "none", lineStyle: { width: 1, color: "#1f8a5f" }, itemStyle: { color: "#1f8a5f" } },
        ],
      });
    }, 30);
  }

  function bindDetailLinks() {
    document.addEventListener("click", function (e) {
      const a = e.target.closest(".stock-detail-link");
      if (a) { e.preventDefault(); openDetail(a.dataset.stock); }
    });
    const closeDetail = () => {
      const d = document.getElementById("detailDrawer"); if (d) d.classList.remove("open");
      const mk = document.getElementById("detailMask"); if (mk) mk.classList.remove("open");
    };
    const closeBtn = document.getElementById("detailClose");
    if (closeBtn) closeBtn.onclick = closeDetail;
    const mask = document.getElementById("detailMask");
    if (mask) mask.onclick = closeDetail;
    document.addEventListener("keydown", e => { if (e.key === "Escape") closeDetail(); });
  }

  /* ---------- 行业资金轮动 ---------- */
  function renderRotation() {
    const host = document.getElementById("rotationWrap");
    if (!host || !HAS_APP || !dates || !stockMeta || !stockMeta.length) return;
    const n = dates.length;
    const s1 = Math.max(0, n - 20);
    // 按个股所属 GICS 一级行业聚合近20日净流入(Σ Δ持股数×收盘价), 口径与页面 Top 榜一致
    const agg = {};
    (stockMeta || []).forEach(m => {
      if (m.t === "etf" || !m.s) return;
      const sh = arr(m.c, "shares"), p = arr(m.c, "close");
      if (!sh || !p) return;
      let f = 0;
      for (let i = Math.max(1, s1); i < n; i++) {
        if (sh[i] && p[i] && sh[i - 1] != null) f += (sh[i] - sh[i - 1]) * p[i] / 1e8;
      }
      if (!agg[m.s]) agg[m.s] = { flow: 0, codes: 0 };
      agg[m.s].flow += f; agg[m.s].codes++;
    });
    const rows = Object.keys(agg).map(k => ({ k, flow: agg[k].flow, val: agg[k].codes }))
      .sort((a, b) => b.flow - a.flow);
    if (!rows.length) { host.innerHTML = '<div class="note-box">暂无行业资金数据。</div>'; return; }
    const maxAbs = Math.max(1, ...rows.map(r => Math.abs(r.flow)));
    const bar = r => {
      const w = Math.abs(r.flow) / maxAbs * 100;
      const c = r.flow >= 0 ? "#c8322b" : "#1f8a5f";
      return `<div style="display:flex;align-items:center;gap:8px;margin:3px 0">
        <span style="width:96px;font-size:11px;text-align:right;color:#4a5560">${r.k}</span>
        <div style="flex:1;background:#f2f4f6;border-radius:3px;height:14px;position:relative">
          <div style="position:absolute;left:50%;top:0;height:14px;width:1px;background:#ccd2d8"></div>
          <div style="position:absolute;${r.flow >= 0 ? "left:50%" : "right:50%"};top:0;height:14px;width:${w / 2}%;background:${c};border-radius:2px"></div>
        </div>
        <span style="width:76px;font-size:11px" class="${clsv(r.flow)}">${(r.flow > 0 ? "+" : "") + nfmt(r.flow, 0)}亿</span>
      </div>`;
    };
    const half = Math.ceil(rows.length / 2);
    host.innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:18px">
      <div><div style="font-weight:600;color:#c8322b;margin-bottom:6px">▲ 资金流入领先</div>${rows.slice(0, half).map(bar).join("")}</div>
      <div><div style="font-weight:600;color:#1f8a5f;margin-bottom:6px">▼ 资金流出领先</div>${rows.slice(-half).reverse().map(bar).join("")}</div>
    </div><div class="note-box" style="margin-top:8px">按 GICS 一级行业汇总近 20 个交易日港股通净流入（亿元）。红=净流入，绿=净流出。</div>`;
  }

  /* ---------- CSV 导出 ---------- */
  function exportTable(tableId, filename) {
    const t = document.getElementById(tableId);
    if (!t) return;
    const rows = [];
    t.querySelectorAll("tr").forEach(tr => {
      const cells = [];
      tr.querySelectorAll("th,td").forEach(td => cells.push('"' + (td.textContent || "").trim().replace(/"/g, '""') + '"'));
      rows.push(cells.join(","));
    });
    const blob = new Blob(["\ufeff" + rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function bindExport() {
    document.addEventListener("click", e => {
      const b = e.target.closest("[data-export]");
      if (b) { e.preventDefault(); exportTable(b.dataset.export, (b.dataset.name || "export") + ".csv"); }
    });
  }

  /* ---------- 初始化 ---------- */
  function init() {
    bindDetailLinks();
    bindExport();
    // 等主数据加载完成后渲染行业轮动
    let tries = 0;
    const t = setInterval(() => {
      if (ready()) { clearInterval(t); renderRotation(); }
      else if (++tries > 60) clearInterval(t);
    }, 300);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
  window.HKEnhance = { openDetail, renderRotation, exportTable };
})();
