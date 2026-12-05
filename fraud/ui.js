/* ============ 界面编排与渲染 ============ */
const F_LABELS = [
  ["ROA > 0", "资产回报为正"],
  ["CFO > 0", "经营现金流为正"],
  ["ΔROA > 0", "ROA 同比改善"],
  ["CFO > ROA", "现金流优于账面利润"],
  ["Δ杠杆 < 0", "杠杆下降"],
  ["Δ流动比率 > 0", "流动性改善"],
  ["未增发", "未稀释股本"],
  ["Δ毛利率 > 0", "毛利率提升"],
  ["Δ资产周转 > 0", "周转效率提升"]
];
const M_LABELS = [
  ["dsri", "DSRI", "应收账款指数", "应收增速快于收入 → 可能提前确认"],
  ["gmi", "GMI", "毛利率指数", "毛利率恶化 → 盈利质量下滑"],
  ["aqi", "AQI", "资产质量指数", "非流动资产占比上升 → 可能资本化费用"],
  ["sgi", "SGI", "销售增长指数", "高增长本身会推高 M 值（误报来源）"],
  ["depi", "DEPI", "折旧指数", "折旧率下降 → 可能延长年限"],
  ["sgai", "SGAI", "费用指数", "销售管理费用率上升"],
  ["lvgi", "LVGI", "杠杆指数", "杠杆上升"],
  ["tata", "TATA", "总应计/总资产", "利润未转化为现金（权重最高）"]
];

const fmtPct = (x, d = 1) => (x == null || !isFinite(x) ? "—" : (x * 100).toFixed(d) + "%");
const fmtNum = (x, d = 2) => (x == null || !isFinite(x) ? "—" : x.toFixed(d));
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function setStatus(msg, isErr) {
  const el = $("#status");
  if (!msg) { el.classList.add("hidden"); return; }
  el.className = "status" + (isErr ? " err" : "");
  el.innerHTML = isErr ? esc(msg) : `<span class="dot"></span>${esc(msg)}`;
}

async function getProfile(market, code, secCode) {
  const idx = (PEERS[market] || []).find(x => x.code === code);
  let industry = idx ? idx.industry : null, mcap = idx ? idx.mcap : null, name = idx ? idx.name : code;
  try {
    if (market === "HK") {
      const j = await emGet({ reportName: "RPT_HKF10_INFO_ORGPROFILE", columns: "ALL", pageSize: "1", pageNumber: "1", source: "F10", client: "PC", filter: `(SECUCODE="${code}.HK")` });
      const r = ((j.result || {}).data || [])[0];
      if (r) { industry = r.BELONG_INDUSTRY || industry; name = r.SECURITY_NAME_ABBR || name; }
    } else if (market === "US") {
      const j = await emGet({ reportName: "RPT_USF10_INFO_ORGPROFILE", columns: "ALL", pageSize: "1", pageNumber: "1", source: "SECURITIES", client: "PC", filter: `(SECUCODE="${secCode}")` });
      const r = ((j.result || {}).data || [])[0];
      if (r) { industry = r.BELONG_INDUSTRY || industry; name = r.SECURITY_NAME_ABBR || name; }
    }
  } catch (e) { /* 行业信息拿不到不影响主流程 */ }
  return { name, industry, mcap };
}

async function loadOne(market, code) {
  let years;
  if (market === "A") years = await fetchA(code);
  else if (market === "HK") years = await fetchHK(code);
  else years = await fetchUS(code);
  if (!years || Object.keys(years).length < 2) throw new Error("未取到足够的年报数据（需要至少两期）");
  return computeAll(years);
}

async function analyze(raw) {
  const p = parseCode(raw);
  if (!p) { setStatus("无法识别代码，请输入 6 位 A 股代码、4–5 位港股代码（可加 .HK）或美股代码", true); return; }
  $("#result").classList.add("hidden");
  $("#intro").classList.add("hidden");
  $("#go").disabled = true;
  setStatus(`正在抓取 ${p.code} 的年报数据…`);

  try {
    if (!PEERS) await loadPeers();
    const tgt = await loadOne(p.market, p.code);
    const secCode = p.market === "US" ? p.code + ".O" : null;
    const prof = await getProfile(p.market, p.code, secCode);
    const peerList = pickPeers(p.market, p.code, prof.industry, prof.mcap);
    setStatus(`已取到 ${tgt.year} 年报，正在抓取 ${peerList.length} 家可比公司…`);

    const peers = [];
    await Promise.all(peerList.map(async (x) => {
      try {
        const m = await loadOne(p.market, x.code);
        peers.push({ code: x.code, name: x.name, mcap: x.mcap, m });
      } catch (e) { }
    }));
    peers.sort((a, b) => Math.abs((a.mcap || 0) - (prof.mcap || 0)) - Math.abs((b.mcap || 0) - (prof.mcap || 0)));

    render(p, prof, tgt, peers);
    setStatus(null);
  } catch (e) {
    console.error(e);
    setStatus("抓取失败：" + (e.message || e) + "。可能是代码不存在、接口限流或网络问题，请稍后重试。", true);
  } finally {
    $("#go").disabled = false;
  }
}

function severityOf(m, ms) {
  const flags = [];
  if (m.m.total > -1.78) flags.push(["risk", "M-score 超阈值"]);
  if (m.f.total <= 3) flags.push(["warn", "F-score 偏弱"]);
  if (m.accrual != null && m.accrual > 0.10) flags.push(["risk", "应计偏高"]);
  if (m.cash_ta != null && m.cash_ta > 0.25 && m.debt_ta != null && m.debt_ta > 0.20) flags.push(["risk", "存贷双高"]);
  if (m.int_yield != null && m.int_yield < 0.01 && m.cash_ta != null && m.cash_ta > 0.15) flags.push(["risk", "利息不匹配"]);
  if (m.gw_eq != null && m.gw_eq > 0.30) flags.push(["warn", "商誉偏高"]);
  if (m.neg_eq) flags.push(["risk", "净资产为负"]);
  if (flags.some(f => f[0] === "risk")) return "risk";
  if (flags.length) return "warn";
  return "ok";
}

function render(p, prof, t, peers) {
  const ms = modelScore(t, p.market);
  const risk = ms ? ms.score : null;
  const quality = Math.round(
    0.55 * (t.f.total / 9 * 100) +
    0.25 * Math.max(0, Math.min(1, (t.cfo_ni == null ? 0.6 : t.cfo_ni) / 1.2)) * 100 +
    0.20 * (100 - Math.min(1, Math.abs(t.accrual || 0) / 0.15) * 100)
  );
  const peerM = peers.map(x => x.m.m.total).filter(v => isFinite(v)).sort((a, b) => a - b);
  const pct = peerM.length ? Math.round(peerM.filter(v => v > t.m.total).length / peerM.length * 100) : null;
  const level = risk == null ? "—" : risk >= 12 ? "高" : risk >= 3 ? "中" : "低";
  const levelCls = risk == null ? "" : risk >= 12 ? "hi" : risk >= 3 ? "md" : "lo";

  const badge = { A: ["a", "A 股"], HK: ["hk", "港股"], US: ["us", "美股"] }[p.market];
  const allCols = [{ code: p.code, name: prof.name, m: t, self: true }].concat(peers);

  let html = `
  <div class="co-head">
    <div>
      <div class="co-name">${esc(prof.name)}</div>
      <div class="co-meta">
        <span class="badge ${badge[0]}">${badge[1]}</span>
        <span>${esc(p.code)}</span>
        ${prof.industry ? `<span>行业：${esc(prof.industry)}</span>` : ""}
        <span>财年：${esc(t.year)}</span>
        ${prof.mcap ? `<span>市值：${esc(prof.mcap)}${p.market === "A" ? " 亿元" : p.market === "HK" ? " 亿港元" : " 亿美元"}</span>` : ""}
      </div>
    </div>
    <div class="verdict">
      <div class="lbl">综合判断</div>
      <div class="val ${levelCls}">${level === "—" ? "数据不足" : "报表风险 " + level}</div>
    </div>
  </div>

  <div class="scores">
    <div class="sc"><div class="k">报表质量分</div><div class="v ${quality >= 70 ? "lo" : quality >= 45 ? "md" : "hi"}">${quality}</div>
      <div class="d">F-score ${t.f.total}/9 · 现金转化 ${t.cfo_ni == null ? "—" : t.cfo_ni.toFixed(2)}</div>
      <div class="bar"><i style="width:${quality}%;background:${quality >= 70 ? "#1d6b45" : quality >= 45 ? "#c08a1e" : "#b3261e"}"></i></div></div>
    <div class="sc"><div class="k">模型风险分</div><div class="v ${levelCls}">${risk == null ? "—" : risk}</div>
      <div class="d">校准后一年内困境概率 ${ms ? (ms.prob * 100).toFixed(2) + "%" : "—"}</div>
      <div class="bar"><i style="width:${Math.min(100, (risk || 0) * 4)}%;background:${risk >= 12 ? "#b3261e" : risk >= 3 ? "#c08a1e" : "#1d6b45"}"></i></div></div>
    <div class="sc"><div class="k">M-score</div><div class="v ${t.m.total > -1.78 ? "hi" : "lo"}">${fmtNum(t.m.total)}</div>
      <div class="d">阈值 −1.78 ${t.m.total > -1.78 ? "· 已越线" : "· 未越线"}</div>
      <div class="bar"><i style="width:${Math.max(4, Math.min(100, (t.m.total + 4) / 6 * 100))}%;background:${t.m.total > -1.78 ? "#b3261e" : "#1d6b45"}"></i></div></div>
    <div class="sc"><div class="k">同业分位</div><div class="v">${pct == null ? "—" : pct + "%"}</div>
      <div class="d">M-score 优于同业的比例（越高越好）</div>
      <div class="bar"><i style="width:${pct || 0}%;background:#1d4e79"></i></div></div>
  </div>`;

  /* ---- 结论 ---- */
  const fnd = buildFindings(t, peers, prof);
  html += `<section class="block"><h2>关键发现</h2><p class="hint">按风险优先级排序，每条都对应一个可复核的报表事实。</p>
    <ul class="findings">${fnd.map(x => `<li class="${x[0]}">${x[1]}</li>`).join("")}</ul></section>`;

  /* ---- M-score 表 ---- */
  html += `<section class="block"><h2>Beneish M-score 同业对比</h2>
    <p class="hint">8 个变量加权而成，数值越大越可疑；> −1.78 视为存在盈余操纵迹象。同行列按市值最接近选取。</p>
    <div class="tbl-wrap"><table><thead><tr><th>变量 / 公司</th>${allCols.map(c => `<th>${esc((c.name || c.code).slice(0, 12))}<br><span class="small">${esc(c.code)}</span></th>`).join("")}</tr></thead><tbody>`;
  M_LABELS.forEach(([k, code, cn, why]) => {
    html += `<tr><td><b>${code}</b> ${cn}<div class="small">${why}</div></td>` +
      allCols.map(c => `<td class="${c.self ? "self" : ""}">${fmtNum(c.m.m[k])}</td>`).join("") + `</tr>`;
  });
  html += `<tr class="total"><td>M-score 合计</td>` + allCols.map(c => {
    const v = c.m.m.total; const cls = v > -1.78 ? "bad" : "good";
    return `<td class="${cls} ${c.self ? "self" : ""}">${fmtNum(v)}</td>`;
  }).join("") + `</tr></tbody></table></div></section>`;

  /* ---- F-score 表 ---- */
  html += `<section class="block"><h2>Piotroski F-score 同业对比</h2>
    <p class="hint">9 项二元检验，每满足一项得 1 分。8–9 分基本面强劲，0–3 分走弱。</p>
    <div class="tbl-wrap"><table><thead><tr><th>检验项</th>${allCols.map(c => `<th>${esc((c.name || c.code).slice(0, 12))}<br><span class="small">${esc(c.code)}</span></th>`).join("")}</tr></thead><tbody>`;
  F_LABELS.forEach(([en, cn], i) => {
    html += `<tr><td>${cn}<div class="small">${en}</div></td>` +
      allCols.map(c => `<td class="${c.self ? "self" : ""}">${c.m.f.items[i] ? '<span class="pill p1">1</span>' : '<span class="pill p0">0</span>'}</td>`).join("") + `</tr>`;
  });
  html += `<tr class="total"><td>F-score 合计</td>` + allCols.map(c => {
    const v = c.m.f.total; const cls = v >= 7 ? "good" : v <= 3 ? "bad" : "mid";
    return `<td class="${cls} ${c.self ? "self" : ""}">${v} / 9</td>`;
  }).join("") + `</tr></tbody></table></div></section>`;

  /* ---- 模型解释 ---- */
  if (ms) {
    const cfg = MODEL[p.market];
    const drv = ms.drivers.slice(0, 5);
    html += `<section class="block"><h2>模型是怎么判的</h2>
      <p class="hint">逻辑回归，训练样本 ${cfg.n_train} 个公司-年度观测，测试集 AUC ${cfg.auc_test}。正贡献推高风险，负贡献拉低风险。</p>
      <div class="grid2">
        <div class="drv">${drv.map(d => `<div class="row"><span>${esc(d.name)} <span class="small">= ${fmtNum(d.value)}</span></span>
          <span class="v ${d.contrib > 0 ? "hi" : "lo"}">${d.contrib > 0 ? "+" : ""}${d.contrib.toFixed(2)}</span></div>`).join("")}</div>
        <div class="metrics">
          <div><span>训练样本</span><span>${cfg.n_train}</span></div>
          <div><span>正样本率</span><span>${(cfg.base_rate * 100).toFixed(1)}%</span></div>
          <div><span>测试集 AUC</span><span>${cfg.auc_test}</span></div>
          <div><span>测试集 KS</span><span>${cfg.ks_test}</span></div>
          <div><span>Top10% 命中率</span><span>${(cfg.prec10 * 100).toFixed(1)}%</span></div>
          <div><span>Top10% 提升</span><span>${cfg.lift10}×</span></div>
        </div>
      </div></section>`;
  }

  $("#result").innerHTML = html;
  $("#result").classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function buildFindings(t, peers, prof) {
  const out = [];
  const medM = peers.length ? median(peers.map(x => x.m.m.total)) : null;
  const medF = peers.length ? median(peers.map(x => x.m.f.total)) : null;

  if (t.m.total > -1.78) {
    const culprits = M_LABELS.map(([k, c]) => [c, t.m[k]]).filter(x => x[1] != null)
      .sort((a, b) => Math.abs(b[1] - 1) - Math.abs(a[1] - 1)).slice(0, 2).map(x => x[0]);
    out.push(["risk", `<b>M-score 为 ${fmtNum(t.m.total)}，高于 −1.78 阈值。</b>偏离主要来自 ${culprits.join(" 与 ")}，说明应计或应收端的异常最突出，需要回到附注核对收入确认与坏账计提。`]);
  } else {
    out.push(["ok", `<b>M-score 为 ${fmtNum(t.m.total)}，未越过 −1.78。</b>${medM != null ? `同业中位数 ${fmtNum(medM)}，处于${t.m.total < medM ? "更稳健" : "略高"}的位置。` : ""}`]);
  }

  if (medF != null) {
    out.push([t.f.total < medF ? "warn" : "ok",
      `<b>F-score ${t.f.total}/9，同业中位数 ${medF}。</b>${t.f.total >= 7 ? "基本面指标全面向好。" : t.f.total <= 3 ? "盈利、现金流、杠杆多项同时走弱，属于典型的基本面恶化组合。" : "部分指标改善、部分恶化，需结合行业周期判断。"}`]);
  } else {
    out.push([t.f.total <= 3 ? "warn" : "ok", `<b>F-score ${t.f.total}/9。</b>${t.f.total >= 7 ? "基本面强劲。" : t.f.total <= 3 ? "多项指标同时走弱。" : "基本面中性。"}`]);
  }

  if (t.accrual != null && t.accrual > 0.10) out.push(["risk", `<b>应计利润占总资产 ${fmtPct(t.accrual)}。</b>净利润中有相当部分没有现金支撑，是盈余质量最直接的减分项。`]);
  if (t.cash_ta != null && t.cash_ta > 0.25 && t.debt_ta != null && t.debt_ta > 0.20)
    out.push(["risk", `<b>存贷双高：货币资金占总资产 ${fmtPct(t.cash_ta)}，同时有息负债占 ${fmtPct(t.debt_ta)}。</b>要么资金被占用/受限，要么存款不真实，必须查受限资金明细。`]);
  if (t.int_yield != null && t.int_yield < 0.01 && t.cash_ta != null && t.cash_ta > 0.15)
    out.push(["risk", `<b>利息收益率仅 ${fmtPct(t.int_yield, 2)}，而现金占比 ${fmtPct(t.cash_ta)}。</b>存款规模与利息收入不匹配，是存款真实性的经典证伪点。`]);
  if (t.gw_eq != null && t.gw_eq > 0.30) out.push(["warn", `<b>商誉占净资产 ${fmtPct(t.gw_eq)}。</b>一旦并购标的业绩不达预期，减值会直接冲击利润。`]);
  if (t.neg_eq) out.push(["risk", `<b>净资产为负。</b>持续经营能力存疑，任何估值指标都失去意义。`]);
  if (t.cfo_ni != null && t.cfo_ni < 0.8) out.push(["warn", `<b>经营现金流 / 净利润 = ${t.cfo_ni.toFixed(2)}。</b>利润的现金含量偏低。`]);
  if (t.tax_rate != null && t.tax_rate < 0.05) out.push(["warn", `<b>有效税率仅 ${fmtPct(t.tax_rate)}。</b>需确认是否依赖不可持续的税收优惠或递延税资产。`]);

  if (!out.some(x => x[0] === "risk") && !out.some(x => x[0] === "warn"))
    out.push(["ok", "各项检验均未触发明显异常，报表在会计层面是干净的。这不排除经营层面的问题，但至少没有典型的操纵痕迹。"]);
  return out.slice(0, 5);
}
function median(a) { const b = a.filter(v => isFinite(v)).sort((x, y) => x - y); return b.length ? (b.length % 2 ? b[(b.length - 1) / 2] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2) : null; }

/* ---- 事件 ---- */
document.addEventListener("DOMContentLoaded", async () => {
  try { MODEL = await (await fetch("model.json")).json(); } catch (e) { console.warn("model.json 加载失败", e); }
  try { PEERS = await (await fetch("peers.json")).json(); } catch (e) { console.warn("peers.json 加载失败", e); }
  const tb = document.querySelector("#mstats tbody");
  if (tb && MODEL) {
    const nm = { A: "A 股", HK: "港股", US: "美股" };
    tb.innerHTML = Object.keys(nm).filter(k => MODEL[k]).map(k => {
      const c = MODEL[k];
      return `<tr><td>${nm[k]}</td><td>${c.n_train}</td><td>${(c.base_rate * 100).toFixed(1)}%</td>
        <td>${c.auc_test}</td><td>${c.ks_test}</td><td>${(c.prec10 * 100).toFixed(0)}%</td><td>${c.lift10}×</td></tr>`;
    }).join("");
  }
  $("#go").addEventListener("click", () => analyze($("#code").value));
  $("#code").addEventListener("keydown", e => { if (e.key === "Enter") analyze($("#code").value); });
  const q = new URLSearchParams(location.search).get("code");
  if (q) { $("#code").value = q; analyze(q); }
  document.querySelectorAll(".examples a").forEach(a => a.addEventListener("click", () => {
    $("#code").value = a.dataset.c; analyze(a.dataset.c);
  }));
});
