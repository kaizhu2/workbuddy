/* ============ 渲染层 ============ */
const $ = (s) => document.querySelector(s);
const MKNAME = { A: "A 股", HK: "港股", US: "美股" };
const MKCOLOR = { A: "#c8322b", HK: "#2b5f8a", US: "#5b4a8a" };
const C_TGT = "#c8322b", C_PEER = "#c9d0d8", C_MED = "#a9812f";

const fmtPct = (x, d = 1) => (x == null || !isFinite(x) ? "—" : (x * 100).toFixed(d) + "%");
const fmtNum = (x, d = 2) => (x == null || !isFinite(x) ? "—" : x.toFixed(d));
const fmtSgn = (x, d = 2) => (x == null || !isFinite(x) ? "—" : (x > 0 ? "+" : "") + x.toFixed(d));
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function setStatus(msg, isErr) {
  const el = $("#status");
  if (!msg) { el.innerHTML = ""; el.className = "status"; return; }
  el.className = "status" + (isErr ? " err" : "");
  el.innerHTML = isErr ? esc(msg) : `<span class="dot"></span>${esc(msg)}`;
}

/* ---------- 工具 ---------- */
const median = (a) => {
  const b = a.filter(v => v != null && isFinite(v)).sort((x, y) => x - y);
  if (!b.length) return null;
  return b.length % 2 ? b[(b.length - 1) / 2] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2;
};
function slope(vals) {
  const pts = vals.map((v, i) => [i, v]).filter(p => p[1] != null && isFinite(p[1]));
  if (pts.length < 3) return null;
  const n = pts.length, sx = pts.reduce((s, p) => s + p[0], 0), sy = pts.reduce((s, p) => s + p[1], 0);
  const sxy = pts.reduce((s, p) => s + p[0] * p[1], 0), sxx = pts.reduce((s, p) => s + p[0] * p[0], 0);
  const den = n * sxx - sx * sx;
  return den === 0 ? null : (n * sxy - sx * sy) / den;
}
function alignSeries(series, labels, key) {
  const m = {};
  series.forEach(s => { m[s.label] = key === "m" ? s.m.total : s.f.total; });
  return labels.map(l => (m[l] == null ? null : Math.round(m[l] * 100) / 100));
}
function seriesMedian(seriesList, labels, key) {
  return labels.map(l => {
    const v = seriesList.map(list => {
      const hit = list.find(s => s.label === l);
      return hit ? (key === "m" ? hit.m.total : hit.f.total) : null;
    });
    return median(v);
  });
}

/* ---------- 数据加载 ---------- */
async function loadBoth(market, code) {
  const [annRaw, qRaw] = await Promise.all([
    fetchAll(market, code, "annual"),
    fetchAll(market, code, "quarter")
  ]);
  if (!annRaw || Object.keys(annRaw).length < 2) throw new Error("未取到足够的年报数据（至少需要两期）");
  const annual = buildAnnual(annRaw, 12);
  if (!annual.length) throw new Error("年报字段不完整，无法计算");
  const quarter = buildQuarter(qRaw, 12);
  return { annual, quarter };
}
async function getProfile(market, code, secCode) {
  const idx = (PEERS[market] || []).find(x => x.code === code);
  let industry = idx ? idx.industry : null, mcap = idx ? idx.mcap : null, name = idx ? idx.name : code;
  try {
    const rn = market === "HK" ? "RPT_HKF10_INFO_ORGPROFILE" : "RPT_USF10_INFO_ORGPROFILE";
    if (market !== "A") {
      const j = await emGet({ reportName:rn, columns:"ALL", pageSize:"1", pageNumber:"1",
        source:market==="HK"?"F10":"SECURITIES", client:"PC", filter:`(SECUCODE="${secCode}")` });
      const r = ((j.result||{}).data||[])[0];
      if (r) { industry = r.BELONG_INDUSTRY || industry; name = r.SECURITY_NAME_ABBR || name; }
    }
  } catch (e) {}
  return { name, industry, mcap };
}


/* ============ 跨模块外部信号印证（short/ 做空 + lockup/ 解禁） ============ */
const SHORT_CACHE = { hk: null, us: null };
let LOCKUP_CACHE = null;
async function loadShortSignal(market, code) {
  if (market === "A") return { market, na: true };
  const key = market === "HK" ? "hk" : "us";
  try {
    if (!SHORT_CACHE[key]) {
      SHORT_CACHE[key] = await (await fetch(`../short/data/${key}.json`)).json();
    }
    const d = SHORT_CACHE[key];
    const c = market === "HK" ? String(code).padStart(5, "0") : String(code).toUpperCase();
    const arr = (d && d.chart && d.chart[c]) || null;
    if (!arr || !arr.length) return { market, found: false };
    const srVals = arr.map(r => r[1]).filter(v => v != null && isFinite(v));
    const latestSr = srVals.length ? srVals[srVals.length - 1] : null;
    const ma20Sr = srVals.length ? srVals.slice(-20).reduce((a, b) => a + b, 0) / Math.min(20, srVals.length) : null;
    const siVals = arr.map(r => r[4]).filter(v => v != null && isFinite(v));
    const latestSi = siVals.length ? siVals[siVals.length - 1] : null;
    const siHit = [].concat(d.si_up || [], d.si_dn || []).find(x => x.c === c);
    return {
      market, found: true, asofDaily: d.asof_daily, asofSi: d.asof_si,
      sr: latestSr, srMa20: ma20Sr, srDiff: (latestSr != null && ma20Sr != null) ? (latestSr - ma20Sr) : null,
      si: latestSi, dtc: siHit ? siHit.dtc : null, siChg: siHit ? siHit.sipct_chg : null
    };
  } catch (e) { return { market, found: false }; }
}
async function loadLockupSignal(market, code) {
  try {
    if (!LOCKUP_CACHE) {
      LOCKUP_CACHE = await (await fetch("../lockup/data/lockup-data.json")).json();
    }
    const key = market === "A" ? "a" : (market === "HK" ? "hk" : "us");
    const c = market === "HK" ? String(code).padStart(5, "0") : String(code).toUpperCase();
    const today = new Date().toISOString().slice(0, 10);
    const hits = (LOCKUP_CACHE[key] || [])
      .filter(x => String(x.code || "").toUpperCase() === c && x.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date));
    return hits.slice(0, 2);
  } catch (e) { return []; }
}

/* ---------- 主流程 ---------- */
async function analyze(raw) {
  const p = parseCode(raw);
  if (!p) { setStatus("无法识别代码。A 股 6 位数字、港股 4–5 位（可加 .HK）、美股字母代码。", true); return; }
  $("#result").classList.add("hide");
  const _intro=$("#intro");if(_intro)_intro.classList.add("hide");
  $("#go").disabled = true;
  setStatus(`正在抓取 ${p.code} 的年报与定期报告…`);
  try {
    if (!PEERS) await loadPeers();
    if (!SECTORMAP) await loadSectorMap();
    const both = await loadBoth(p.market, p.code);
    const usSuf = (both.annual[both.annual.length-1]&&both.annual[both.annual.length-1].raw&&both.annual[both.annual.length-1].raw._suf)||".O";
    const secCode = p.market==="US"?p.code+usSuf:p.market==="HK"?p.code+".HK":null;
    const prof = await getProfile(p.market, p.code, secCode);
    const peerList = pickPeers(p.market, p.code, prof.industry, prof.mcap);
    // 港股部分公司只披露半年报：若季度序列全部为 H1（中报），口径文字整体切换
    const semi = both.quarter.length > 0 && both.quarter.every(s => s.q === "H1");
    setStatus(`已取到 ${both.annual.length} 期年报、${both.quarter.length} 期${semi ? "半年报" : "季报"}，正在抓取 ${peerList.length} 家可比公司…`);
    const peers = [];
    await Promise.all(peerList.map(async (x) => {
      try {
        const b = await loadBoth(p.market, x.code);
        peers.push({ code:x.code, name:x.name, mcap:x.mcap, annual:b.annual, quarter:b.quarter });
      } catch (e) {}
    }));
    peers.sort((a,b)=>Math.abs((a.mcap||0)-(prof.mcap||0))-Math.abs((b.mcap||0)-(prof.mcap||0)));
    const [shortSig, lockupSig] = await Promise.all([
      loadShortSignal(p.market, p.code),
      loadLockupSignal(p.market, p.code)
    ]);
    render(p, prof, both, peers, shortSig, lockupSig);
    setStatus(null);
    $("#result").scrollIntoView({ behavior:"smooth", block:"start" });
  } catch (e) {
    console.error(e);
    setStatus("抓取失败："+(e.message||e)+"。可能是代码不存在、接口限流或网络问题，稍后重试。", true);
  } finally { $("#go").disabled = false; }
}

/* ============ 排雷摘要 / 可信度 / 数据健康度 / 拐点预警 ============ */
// P0-2：分市场信号可信度（来自 walk-forward 回测；造假路径分在三市场最稳）
const MARKET_CRED = {
  A:  { m:"较强", mtxt:"M-score 在 A 股样本上区分度较好，年度序列与越线年份可重点看", auc:"0.79" },
  HK: { m:"偏弱", mtxt:"港股 M-score 区分度偏弱，报表整体较干净、越线样本少，应以造假路径分与趋势拐点为主", auc:"0.86" },
  US: { m:"很弱", mtxt:"美股 M-score 几乎无区分度，季度口径错位、字段覆盖有限，请勿据此下结论；以造假路径分与 F-score 为主", auc:"0.84" }
};
function credibilityBar(p) {
  const c = MARKET_CRED[p.market] || MARKET_CRED.A;
  return `<div class="cred-bar">
    <span class="cred-lb">信号可信度</span>
    <span class="cred-tag">M-score <b>${c.m}</b></span>
    <span class="cred-tag best">造假路径分 <b>三市场最稳</b></span>
    <span class="cred-auc">回测 AUC ${c.auc}（模型，非 M-score）</span>
  </div>
  <p class="cred-note">${c.mtxt}。M-score 是概率代理信号，<b>不是造假认定</b>。</p>`;
}

// P0-3：数据健康度
function dataHealth(p, prof, t, series, quarter, semi) {
  const items=[];
  const nQ=quarter.length, nA=series.length;
  const qFull = nQ>=8?"充足":nQ>=4?"一般":"偏少";
  const qCls  = nQ>=8?"ok":nQ>=4?"warn":"risk";
  items.push(`财报期：年报 ${nA} 期 · ${semi?"半年报":"季报"} ${nQ} 期（<b class="${qCls}">${qFull}</b>）`);
  items.push(`最新口径：年报 <b>${t.label}</b> · ${semi?"中报":"最新季"} <b>${quarter.length?quarter[quarter.length-1].label:"—"}</b>`);
  const op = t.raw && t.raw.opinion;
  if (op) items.push(`审计意见：<b class="${t.nonstd===1?"risk":"ok"}">${esc(op)}</b>${t.nonstd===1?"（非标，红旗已计入）":""}`);
  else items.push(`审计意见：<span class="mut">接口未提供（治理项无法覆盖）</span>`);
  const missing=[];
  if(t.ar_days==null)missing.push("应收"); if(t.inv_days==null)missing.push("存货");
  if(t.gm==null)missing.push("毛利率"); if(t.cfo_ta==null)missing.push("现金流");
  if(missing.length)items.push(`关键字段缺口：<b class="warn">${missing.join("、")}</b>（对应指标已按中性处理）`);
  else items.push(`关键字段：<b class="ok">完整</b>`);
  return `<div class="health-box">
    <div class="hb-ttl">数据健康度 <span>信号建立在什么数据上</span></div>
    <ul>${items.map(x=>`<li>${x}</li>`).join("")}</ul>
  </div>`;
}

// P1-2：异常拐点预警（M 单期跳升、M 与 F 背离、连续越线、同业反向）
function buildAlerts(t, series, quarter, fs, medM, peers) {
  const A=[];
  const lastM=t.m.total;
  // 年度单期跳升
  if(series.length>=2){
    const prev=series[series.length-2].m.total;
    if(lastM!=null&&prev!=null){
      const d=lastM-prev;
      if(d>0.5)A.push(["risk",`年度 M-score 单期跳升 <b>+${d.toFixed(2)}</b>（${series[series.length-2].year}→${t.year}），越过 −1.78 的突然恶化值得回看当年收入确认与应收。`]);
    }
  }
  // 最近一期季度/半年报跳升
  if(quarter.length>=2){
    const lq=quarter[quarter.length-1].m.total, pq=quarter[quarter.length-2].m.total;
    if(lq!=null&&pq!=null&&lq-pq>0.6)A.push(["warn",`最近一期 M-score 较上期跳升 <b>+${(lq-pq).toFixed(2)}</b>（${quarter[quarter.length-1].label}），短期拐点向上。`]);
  }
  // M 与 F 背离
  if(lastM!=null&&lastM>-1.78&&t.f.total>=7)
    A.push(["warn",`<b>M 越线但 F-score ${t.f.total}/9</b>：概率信号与基本面信号背离。基本面强劲时 M 偏高常由高增长（SGI）推动，先看增长是否真实而非直接判异常。`]);
  if(lastM!=null&&lastM<=-1.78&&t.f.total<=3)
    A.push(["warn",`<b>M 未越线但 F-score 仅 ${t.f.total}/9</b>：基本面在走弱，M-score 尚未反映，属于"变差但未越线"的早期状态。`]);
  // 连续越线
  let streak=0; for(let i=series.length-1;i>=0;i--){ if(series[i].m.total>-1.78)streak++; else break; }
  if(streak>=2)A.push([streak>=3?"risk":"warn",`连续 <b>${streak} 年</b> M-score 越过阈值，不是单期波动。`]);
  // 越线期数过半
  const cross=series.filter(s=>s.m.total>-1.78).length;
  if(cross>=Math.ceil(series.length/2)&&streak<2)
    A.push(["warn",`${series.length} 期中 <b>${cross} 期</b>越线，多数年份处于阈值上方。`]);
  // 造假路径高
  if(fs.score>=30)A.push(["risk",`造假路径综合分 <b>${fs.score}/100</b>，多类红旗同时触发，建议逐项核对。`]);
  return A.slice(0,4);
}

// P1-3 + P0-1：排雷摘要卡（把已算好的 pct 同业分位、造假路径、关键发现放一屏）
function digestCard(p, prof, t, fs, composite, level, levelCls, fnd, alerts, pct, peers, segUrl) {
  const top3=fnd.slice(0,3).map(x=>`<li class="${x[0]}">${x[1]}</li>`).join("");
  const alertHtml=alerts.length
    ? `<div class="dg-alerts"><div class="dg-sub">异常拐点预警</div>${alerts.map(x=>`<div class="dg-alert ${x[0]}">${x[1]}</div>`).join("")}</div>` : "";
  const pctTxt=pct==null?"—":`M 高于 <b>${pct}%</b> 同业`;
  return `<div class="digest">
    <div class="dg-top">
      <div class="dg-mm">
        <div class="dg-eyebrow">排雷摘要 · 一屏结论</div>
        <div class="dg-name">${esc(prof.name)} <span class="mkt ${p.market}">${MKNAME[p.market]}</span></div>
        <div class="dg-verdict ${levelCls}">报表风险 ${level}<span>综合风险分 ${composite}</span></div>
      </div>
      <div class="dg-fp">
        <div class="dg-fp-n">造假路径分 <span>三市场回测最稳的信号</span></div>
        <div class="dg-fp-v">${fs.score}<small>/100</small></div>
        <div class="dg-fp-b"><i style="width:${fs.score}%"></i></div>
        <div class="dg-fp-d">命中 ${fs.total}/${fs.applicable||fs.max} 可检验项（A ${fs.a} · B ${fs.b} · 治理 ${fs.g}）</div>
      </div>
      <div class="dg-pct">
        <div class="dg-fp-n">同业分位 <span>${peers.length} 家同业</span></div>
        <div class="dg-fp-v">${pct==null?"—":pct+"<small>%</small>"}</div>
        <div class="dg-fp-b"><i style="width:${pct||0}%"></i></div>
        <div class="dg-fp-d">${pctTxt}（越高越可疑）</div>
      </div>
    </div>
    ${alertHtml}
    <div class="dg-find"><div class="dg-sub">关键发现 · 前 3 条</div><ul class="findings">${top3}</ul></div>
    ${segUrl?`<div class="dg-seg">行业定位：<b>${esc(segUrl.zh)}</b> · M-score 行业内 ${segUrl.rk}/${segUrl.n} <a href="${segUrl.href}" title="跳转行业榜对应行业">查看行业榜 →</a></div>`:""}
    <div class="dg-jump" id="dgJump"></div>
  </div>`;
}

/* ---------- 结论 ---------- */
function render(p, prof, both, peers, shortSig, lockupSig) {
  const series = both.annual, quarter = both.quarter;
  // 半年报口径：季度序列全部为中报（H1）——多见于仅披露中报的港股公司
  const semi = quarter.length > 0 && quarter.every(s => s.q === "H1");
  const t = series[series.length-1];
  const ms = modelScore(t, p.market);
  const years = series.map(s=>s.label);
  const peerAnnual = peers.map(x=>x.annual);
  const medM = seriesMedian(peerAnnual, years, "m");
  const medF = seriesMedian(peerAnnual, years, "f");
  const firstM = t.m.total!=null&&series[0].m.total!=null?t.m.total-series[0].m.total:null;
  const peerFirstM = firstLastDelta(medM);
  const firstF = series[0].f.total!=null?t.f.total-series[0].f.total:null;
  const peerFirstF = firstLastDelta(medF);

  // 造假路径评分（用同业当期做对照）
  const peerNow = peers.map(x=>x.annual[x.annual.length-1]).filter(Boolean);
  const fs = fraudScore(t, peerNow);
  const riskBase = ms?ms.score:null;
  // 综合风险分：模型困境概率 + 造假路径分
  const composite = riskBase==null ? fs.score : Math.round(0.6*riskBase + 0.4*fs.score);
  const level = composite>=12?"高":composite>=4?"中":"低";
  const levelCls = composite>=12?"hi":composite>=4?"md":"lo";

  const quality = Math.round(
    0.55*(t.f.total/9*100) +
    0.25*Math.max(0,Math.min(1,(t.cfo_ni==null?0.6:t.cfo_ni)/1.2))*100 +
    0.20*(100-Math.min(1,Math.abs(t.accrual||0)/0.15)*100)
  );
  const peerMnow = peerNow.map(x=>x.m.total).filter(v=>isFinite(v));
  // 修复：M 高于多少比例同业，应统计同业 M 小于目标公司的比例（v < t.m.total）
  const pct = peerMnow.length?Math.round(peerMnow.filter(v=>v<t.m.total).length/peerMnow.length*100):null;

  /* ---- 关键发现 / 拐点预警（摘要卡需要，提前算） ---- */
  const fnd = buildFindings(t, series, peers, medM, medF, years, fs);
  const alerts = buildAlerts(t, series, quarter, fs, medM, peers);
  const smKey = p.market+":"+p.code;
  const seg = (typeof SECTORMAP!=="undefined" && SECTORMAP && SECTORMAP[smKey])
    ? { zh:SECTORMAP[smKey].zh, en:SECTORMAP[smKey].en, rk:SECTORMAP[smKey].rk, n:SECTORMAP[smKey].n,
        href:"sector.html#sec-"+String(SECTORMAP[smKey].en||"").replace(/\s/g,"") }
    : null;

  $("#asofY").textContent = t.label;
  let html = `
  <div class="co-head">
    <div>
      <div class="co-name">${esc(prof.name)}</div>
      <div class="co-meta">
        <span class="mkt ${p.market}">${MKNAME[p.market]}</span>
        <span class="num">${esc(p.code)}</span>
        ${prof.industry?`<span>行业 <b>${esc(prof.industry)}</b></span>`:""}
        <span>最新年报 <b class="num">${t.label}</b></span>
        <span>${semi?"最新中报":"最新季报"} <b class="num">${quarter.length?quarter[quarter.length-1].label:"—"}</b></span>
        ${prof.mcap?`<span>市值 <b class="num">${esc(prof.mcap)}</b>${p.market==="A"?" 亿元":p.market==="HK"?" 亿港元":" 亿美元"}</span>`:""}
        <span>可比公司 <b class="num">${peers.length}</b> 家</span>
      </div>
    </div>
    <div class="verdict">
      <div class="lbl">综合判断</div>
      <div class="val ${levelCls}">${"报表风险 "+level}</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="k">综合风险分</div>
      <div class="v ${levelCls}">${composite}</div>
      <div class="s">模型 ${riskBase==null?"—":riskBase} · 造假路径 ${fs.score}（0–100）</div></div>
    <div class="kpi"><div class="k">M-score</div>
      <div class="v ${t.m.total>-1.78?"up":"down"}">${fmtNum(t.m.total)}</div>
      <div class="s">${series.length} 期变化 ${fmtSgn(firstM)} · 同业 ${fmtSgn(peerFirstM)}</div></div>
    <div class="kpi"><div class="k">F-score</div>
      <div class="v ${t.f.total>=7?"down":t.f.total<=3?"up":"flat"}">${t.f.total}<span style="font-size:14px;color:#6b7580">/9</span></div>
      <div class="s">${series.length} 期变化 ${fmtSgn(firstF,0)} · 同业 ${fmtSgn(peerFirstF,0)}</div></div>
    <div class="kpi"><div class="k">报表质量分</div>
      <div class="v ${quality>=70?"down":quality>=45?"flat":"up"}">${quality}</div>
      <div class="s">F-score ${t.f.total}/9 · 现金转化 ${t.cfo_ni==null?"—":t.cfo_ni.toFixed(2)}</div></div>
  </div>`;

  // P0-1 排雷摘要卡（一屏结论）
  html += digestCard(p, prof, t, fs, composite, level, levelCls, fnd, alerts, pct, peers, seg);
  // P0-2 分市场可信度 + P0-3 数据健康度
  html += `<div class="ctx-row">
    <div class="ctx-card">${credibilityBar(p)}</div>
    <div class="ctx-card">${dataHealth(p, prof, t, series, quarter, semi)}</div>
  </div>`;

  html += `<section id="sec-findings">
    <div class="sh"><span class="en">Findings</span><h2>关键发现</h2><div class="line"></div></div>
    <p class="sub">每条都对应一个可复核的报表事实或趋势判断，按风险优先级排序。</p>
    <ul class="findings">${fnd.map(x=>`<li class="${x[0]}">${x[1]}</li>`).join("")}</ul>
  </section>`;

  /* ---- 三维财务健康诊断 & 外部信号印证 ---- */
  html += healthPanel(t, series, fs, p, shortSig, lockupSig);

  /* ---- 造假路径与治理红旗 ---- */
  html += fraudPanel(fs, t, p);

  /* ---- M-score 趋势（年度） ---- */
  html += `<section id="sec-mannual">
    <div class="sh"><span class="en">M-score · Annual</span><h2>Beneish M-score · 最近 ${series.length} 个财年</h2><div class="line"></div></div>
    <p class="sub">数值越大越可疑，高于 <b>−1.78</b> 视为存在盈余操纵迹象。实线为 ${esc(prof.name)}，灰线为同行业可比公司，虚线为同业中位数。<b>看斜率，不要只看最新一年</b>。</p>
    <div class="panel pad">
      ${tstatStrip([
        ["最新",fmtNum(t.m.total),t.m.total>-1.78?"up":"down"],
        [`${series.length} 期变化`,fmtSgn(firstM),firstM>0?"up":"down"],
        ["年均斜率",fmtSgn(slope(series.map(s=>s.m.total)),3),null],
        ["同业中位",fmtNum(medM[medM.length-1]),null],
        ["同业斜率",fmtSgn(slope(medM),3),null],
        ["越阈值期数",series.filter(s=>s.m.total>-1.78).length+"/"+series.length,null]
      ])}
      <div id="mChart" class="chart"></div>
    </div>
    ${annualMTable(series, peers, prof, p)}
  </section>`;

  /* ---- 季度 M-score 趋势 ---- */
  const qLabels = quarter.map(s=>s.label);
  const peerQ = peers.map(x=>x.quarter);
  const medMQ = seriesMedian(peerQ, qLabels, "m");
  html += `<section id="sec-mquarter">
    <div class="sh"><span class="en">M-score · ${semi?"Semi-annual":"Quarterly"}</span><h2>Beneish M-score · 最近 ${quarter.length} ${semi?"期半年报":"个季报"}</h2><div class="line"></div></div>
    <p class="sub">${semi?"半年报":"季报"}口径：流量项用<b>年初至今累计</b>、同比对齐去年同一${semi?"半年度":"季报"}类型，TATA 按当期累计/总资产。<b>年度与${semi?"半年报":"季报"} M-score 不可直接比绝对值</b>，${semi?"半年报":"季报"}看的是拐点与方向。阈值 −1.78 仅作参考线。</p>
    <div class="panel pad">
      ${tstatStrip([
        [semi?"最新一期":"最新季",fmtNum(quarter.length?quarter[quarter.length-1].m.total:null),null],
        [semi?"近4期斜率":"近4季斜率",fmtSgn(slope(quarter.slice(-4).map(s=>s.m.total)),3),null],
        ["同业中位(最新)",fmtNum(medMQ[medMQ.length-1]),null],
        [semi?"越阈值期数":"越阈值季数",quarter.filter(s=>s.m.total>-1.78).length+"/"+quarter.length,null]
      ])}
      <div id="mqChart" class="chart"></div>
    </div>
    ${quarterMTable(quarter, peers, prof, p, semi)}
  </section>`;

  /* ---- F-score 趋势（年度） ---- */
  html += `<section id="sec-fscore">
    <div class="sh"><span class="en">F-score Trend</span><h2>Piotroski F-score · 最近 ${series.length} 个财年</h2><div class="line"></div></div>
    <p class="sub">9 项二元检验的合计，衡量基本面在变好还是变差。8–9 分强劲，0–3 分走弱。<b>它识别“变差”，不识别“造假”</b>。</p>
    <div class="panel pad">
      ${tstatStrip([
        ["最新",t.f.total+"/9",t.f.total>=7?"down":t.f.total<=3?"up":"flat"],
        [`${series.length} 期变化`,fmtSgn(firstF,0),firstF>0?"down":firstF<0?"up":null],
        ["年均斜率",fmtSgn(slope(series.map(s=>s.f.total)),2),null],
        ["同业中位",fmtNum(medF[medF.length-1],1),null],
        ["同业斜率",fmtSgn(slope(medF),2),null],
        ["近三年均值",fmtNum(avg(series.slice(-3).map(s=>s.f.total)),1),null]
      ])}
      <div id="fChart" class="chart"></div>
    </div>
  </section>`;

  /* ---- M-score 8因子 & F-score 9项拆解 ---- */
  html += mfBreakdownPanel(t);

  /* ---- 同业对比 ---- */
  const all = [{code:p.code,name:prof.name,annual:series,self:true,mcap:prof.mcap}].concat(peers);
  html += `<section id="sec-peers">
    <div class="sh"><span class="en">Peers</span><h2>同业对比</h2><div class="line"></div></div>
    <p class="sub">按行业相同、市值最接近选取 5 家。变化列为首期到最新的差值，用来区分“行业一起变差”和“只有它在变差”。</p>
    <div class="panel pad">
      <div class="tw"><table>
        <thead><tr><th>公司</th><th>代码</th><th>市值</th><th>M-score</th><th>M 变化</th><th>F-score</th><th>F 变化</th><th>风险分</th><th>判断</th></tr></thead>
        <tbody>${all.map(c=>{
          const s=c.annual[c.annual.length-1], f0=c.annual[0];
          const dM=s.m.total!=null&&f0.m.total!=null?s.m.total-f0.m.total:null;
          const dF=s.f.total!=null&&f0.f.total!=null?s.f.total-f0.f.total:null;
          const pMs=modelScore(s,p.market); const pFs=c.self?fs:fraudScore(s,peerNow);
          const rk=c.self?composite:(pMs?Math.round(0.6*pMs.score+0.4*pFs.score):pFs.score);
          const cls=rk==null?"":rk>=12?"up":rk>=3?"":"down";
          return `<tr class="${c.self?"self":""}">
            <td>${esc((c.name||c.code).slice(0,18))}</td>
            <td class="num">${esc(c.code)}</td>
            <td>${c.mcap?esc(c.mcap):"—"}</td>
            <td class="${s.m.total>-1.78?"up":""}">${fmtNum(s.m.total)}</td>
            <td>${fmtSgn(dM)}</td>
            <td>${s.f.total}/9</td><td>${fmtSgn(dF,0)}</td>
            <td class="${cls}">${rk==null?"—":rk}</td>
            <td class="l"><span class="tag ${s.m.total>-1.78&&s.f.total<=3?"up":s.m.total>-1.78?"gd":"down"}">${verdictTag(s)}</span></td></tr>`;
        }).join("")}</tbody>
      </table></div>
      <div class="note-box">同业名单在构建时按行业与市值生成，<b>财务数据是查询时实时抓取</b>的。M-score 只在同行业内有比较意义。</div>
    </div>
  </section>`;

  /* ---- 模型拆解 ---- */
  if (ms) {
    const cfg=MODEL[p.market];
    html += `<section id="sec-model">
      <div class="sh"><span class="en">Model</span><h2>模型是怎么判的</h2><div class="line"></div></div>
      <p class="sub">逻辑回归，${MKNAME[p.market]}样本 ${cfg.n_train} 个公司-年度观测，时间外推测试 AUC ${cfg.auc_test}，共 ${cfg.features.length} 个特征（含两张表的现金转化、应收增速差、存贷结构等）。正贡献推高风险，负贡献拉低风险。</p>
      <div class="panel pad">
        <div class="grid2">
          <div>${ms.drivers.slice(0,6).map(d=>`<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line2);font-size:12.5px">
            <span>${esc(d.name)} <span class="mut" style="color:var(--ink3)">= ${fmtNum(d.value)}</span></span>
            <span class="num ${d.contrib>0?"up":"down"}">${d.contrib>0?"+":""}${d.contrib.toFixed(2)}</span></div>`).join("")}</div>
          <div class="prose">
            <p>这个分数回答的是：<b>在同样处于“当期健康”的样本里，它的报表特征更像不像一年后陷入困境的那一批</b>。它不回答“有没有造假”。</p>
            <p>概率做过先验校准（训练用平衡权重，输出还原到 ${(cfg.base_rate*100).toFixed(1)}% 的真实基准率），健康公司的分数是个位数。</p>
          </div>
        </div>
      </div>
    </section>`;
  }

  $("#result").innerHTML = html;
  $("#result").classList.remove("hide");
  drawTrend("mChart", years, series, peers, medM, "m", -1.78, "annual");
  drawTrend("mqChart", qLabels, quarter, peers, medMQ, "m", -1.78, "quarter");
  drawTrend("fChart", years, series, peers, medF, "f", 7, "annual");
  drawHealthChart(series);
  setupJumpNav(!!ms, semi);
}

/* ---- 锚点导航 + 详情折叠 ---- */
function setupJumpNav(hasModel, semi){
  const box=document.getElementById("dgJump"); if(!box)return;
  const items=[["sec-findings","关键发现"],["sec-health","三维健康"],["sec-fraud","造假路径"],["sec-mannual","M 年度"],
    ["sec-mquarter",semi?"M 半年报":"M 季报"],["sec-fscore","F-score"],["sec-mfdetail","因子拆解"],["sec-peers","同业对比"],["sec-model","模型拆解"]]
    .filter(x=>hasModel||x[0]!=="sec-model");
  box.innerHTML=`<div class="jump-bar">${items.map((x,i)=>`<a href="#${x[0]}" data-j="${x[0]}" class="${i===0?"on":""}">${x[1]}</a>`).join("")}<button class="fold-all" id="foldAll">折叠详情</button></div>`;
  box.querySelectorAll("a[data-j]").forEach(a=>a.addEventListener("click",()=>{
    box.querySelectorAll("a[data-j]").forEach(x=>x.classList.remove("on")); a.classList.add("on");
  }));
  const fa=document.getElementById("foldAll");
  fa.addEventListener("click",()=>{
    const secs=document.querySelectorAll("#result section[id^=sec-]");
    const fold=fa.textContent==="折叠详情";
    secs.forEach(s=>s.classList.toggle("folded",fold));
    fa.textContent=fold?"展开详情":"折叠详情";
    if(!fold)setTimeout(()=>Object.keys(charts).forEach(k=>charts[k]&&charts[k].resize()),60);
  });
  // 每个 section 标题可点击折叠
  document.querySelectorAll("#result section[id^=sec-] .sh").forEach(sh=>{
    sh.style.cursor="pointer"; sh.title="点击折叠/展开";
    sh.addEventListener("click",()=>sh.parentElement.classList.toggle("folded"));
  });
}

function firstLastDelta(arr){const v=arr.filter(x=>x!=null&&isFinite(x));return v.length>=2?v[v.length-1]-v[0]:null;}
function avg(a){const b=a.filter(v=>v!=null);return b.length?b.reduce((x,y)=>x+y,0)/b.length:null;}
function tstatStrip(items){return `<div class="tstats">${items.map(([k,v,cls])=>`<div class="it"><div class="n">${k}</div><div class="p ${cls||""}">${v}</div></div>`).join("")}</div>`;}
function verdictTag(s){if(s.m.total>-1.78&&s.f.total<=3)return"双弱";if(s.m.total>-1.78)return"M 越线";if(s.f.total<=3)return"基本面弱";if(s.f.total>=7)return"稳健";return"中性";}



/* ---------- 三维财务健康诊断 + 外部信号印证 ---------- */
function healthPanel(t, series, fs, p, shortSig, lockupSig) {
  // 近 3 年累计 FCF / 净利润
  const tail3 = series.slice(-3);
  const sumFcf = tail3.reduce((a, s) => a + (s.fcf != null ? s.fcf : 0), 0);
  const sumNi = tail3.reduce((a, s) => a + (s.raw && s.raw.ni != null ? s.raw.ni : 0), 0);
  const hasFcfNi = tail3.length >= 2 && sumNi > 0;
  const fcfNi3 = hasFcfNi ? sumFcf / sumNi : null;

  // Altman Z''-Score 判定
  const z = t.z_score;
  const zLbl = z == null ? "缺数据" : z > 2.6 ? "安全区" : z >= 1.1 ? "灰区" : "危险区";
  const zCls = z == null ? "" : z > 2.6 ? "down" : z >= 1.1 ? "gd" : "up";

  // CCC 同比变化
  const prev = series.length >= 2 ? series[series.length - 2] : null;
  const dCcc = (t.ccc != null && prev && prev.ccc != null) ? (t.ccc - prev.ccc) : null;

  // 现金税率 vs 名义税率
  const taxGap = (t.tax_rate != null && t.cash_tax_rate != null) ? (t.tax_rate - t.cash_tax_rate) : null;

  const kv = (k, v, cls, sub) => `<div style="display:flex;justify-content:space-between;align-items:baseline;padding:6px 0;border-bottom:1px dashed var(--line2);font-size:12px">
    <span style="color:var(--ink2)">${k}${sub ? ` <small style="color:var(--ink3)">${sub}</small>` : ""}</span>
    <b class="num ${cls || ""}">${v}</b></div>`;

  // 外部信号卡片（short/ + lockup/）
  let extHtml = "";
  if (shortSig && shortSig.na) {
    extHtml += `<div style="font-size:12px;color:var(--ink3);padding:6px 0">做空信号：A 股暂无公开日频沽空统计，建议结合公告问询函与大额解禁核查。</div>`;
  } else if (shortSig && shortSig.found) {
    const srDiff = shortSig.srDiff;
    extHtml += `<div style="display:flex;flex-wrap:wrap;gap:14px;font-size:12px;padding:4px 0">
      <span>最新沽空占比 <b class="num">${shortSig.sr != null ? shortSig.sr.toFixed(1) + "%" : "—"}</b></span>
      <span>较20日均 <b class="num ${srDiff != null && srDiff > 3 ? "up" : ""}">${srDiff != null ? (srDiff > 0 ? "+" : "") + srDiff.toFixed(1) + "pp" : "—"}</b></span>
      <span>淡仓 SI% <b class="num">${shortSig.si != null ? shortSig.si.toFixed(2) + "%" : "—"}</b></span>
      ${shortSig.dtc != null ? `<span>DTC <b class="num ${shortSig.dtc >= 10 ? "up" : ""}">${shortSig.dtc.toFixed(1)} 天</b></span>` : ""}
      <a href="../short/" style="margin-left:auto;font-size:11.5px;color:var(--blue)">查看做空看板 →</a>
    </div>`;
  } else {
    extHtml += `<div style="font-size:12px;color:var(--ink3);padding:6px 0">做空信号：本站做空池暂未覆盖该标的。</div>`;
  }
  if (lockupSig && lockupSig.length) {
    extHtml += `<div style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--line2);font-size:12px">
      <b style="color:var(--gold)">近期解禁提示：</b>` +
      lockupSig.map(lk => `<span style="margin-right:12px">${esc(lk.date)}（${esc(lk.cat || "解禁")}${lk.ratioTotal != null ? " · 占总股本 " + lk.ratioTotal.toFixed(1) + "%" : ""}${lk.mcapWan != null ? " · 约 " + (lk.mcapWan / 10000).toFixed(1) + (p.market === "A" ? "亿" : (p.market === "HK" ? "亿港元" : "亿美元")) : ""}）</span>`).join("") +
      `<a href="../lockup/" style="font-size:11.5px;color:var(--blue)">查看解禁日历 →</a></div>`;
  } else {
    extHtml += `<div style="margin-top:6px;font-size:11.5px;color:var(--ink3)">未来 70 天无记录在案的限售解禁事件。</div>`;
  }

  return `<section id="sec-health">
    <div class="sh"><span class="en">3D Health</span><h2>三维财务健康诊断 & 外部信号印证</h2><div class="line"></div></div>
    <p class="sub">避免单一总分掩盖风险：将报表拆为<b>① 盈余粉饰</b>、<b>② 偿债生存</b>、<b>③ 盈利与现金质量</b>三个独立维度，并联动本站 <b>做空 / 解禁</b> 外部信号做交叉核验。</p>
    <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:12px">
      <div class="panel pad">
        <div class="tbl-title" style="margin:0 0 8px">① 盈余粉饰风险</div>
        ${kv("Beneish M-score", fmtNum(t.m.total), t.m.total > -1.78 ? "up" : "down", t.m.total > -1.78 ? "越线" : "安全")}
        ${kv("造假路径分", fs.score + "/100", fs.score >= 30 ? "up" : fs.score >= 15 ? "" : "down", `${fs.total}/${fs.applicable || fs.max}项`)}
        ${kv("真实现金税率", fmtPct(t.cash_tax_rate), taxGap != null && taxGap > 0.1 ? "up" : "", t.tax_rate != null ? `名义 ${fmtPct(t.tax_rate)}` : "")}
        ${kv("应收−收入增速差", fmtPct(t.ar_gap), t.ar_gap != null && t.ar_gap > 0.15 ? "up" : "")}
      </div>
      <div class="panel pad">
        <div class="tbl-title" style="margin:0 0 8px">② 偿债与生存风险</div>
        ${kv("Altman Z''-Score", fmtNum(z), zCls, zLbl)}
        ${kv("现金短债比", t.cash_short_debt != null ? fmtNum(t.cash_short_debt, 2) + "x" : "—", t.cash_short_debt != null && t.cash_short_debt < 1 ? "up" : "down", "<1x 偏紧")}
        ${kv("利息保障倍数", t.int_cov != null ? fmtNum(t.int_cov, 1) + "x" : "—", t.int_cov != null && t.int_cov < 3 ? "up" : "down", "EBIT/利息")}
        ${kv("CFO / 总负债", fmtPct(t.cfo_liab), t.cfo_liab != null && t.cfo_liab < 0.05 ? "up" : "")}
      </div>
      <div class="panel pad">
        <div class="tbl-title" style="margin:0 0 8px">③ 盈利与现金质量</div>
        ${kv("Piotroski F-score", t.f.total + "/9", t.f.total >= 7 ? "down" : t.f.total <= 3 ? "up" : "")}
        ${kv("现金转化周期 CCC", t.ccc != null ? fmtNum(t.ccc, 0) + " 天" : "—", dCcc != null && dCcc > 15 ? "up" : "", dCcc != null ? `同比 ${fmtSgn(dCcc, 0)}天` : "")}
        ${kv("3年累计 FCF/净利润", fcfNi3 != null ? fmtNum(fcfNi3, 2) + "x" : "—", fcfNi3 != null && fcfNi3 < 0.5 ? "up" : "down")}
        ${kv("杜邦 ROE", fmtPct(t.roe), "", (t.net_margin != null && t.asset_turn != null && t.eq_mult != null) ? `${fmtPct(t.net_margin, 1)}×${fmtNum(t.asset_turn, 2)}×${fmtNum(t.eq_mult, 2)}` : "")}
      </div>
    </div>
    <div class="panel pad" style="margin-bottom:12px">
      <div class="tbl-title" style="margin:0 0 6px">近 ${Math.min(8, series.length)} 期 · Altman Z''-Score 与现金转化周期（CCC）走势</div>
      <div id="healthChart" class="chart" style="height:240px"></div>
      <div class="note-box" style="margin-top:8px">口径提示：此处采用跨市场通用的 <b>Altman Z''-Score（账面权益版）</b> = 6.56·X₁ + 3.26·X₂ + 6.72·X₃ + 1.05·X₄，无需依赖实时股价市值（&gt;2.6 安全区、1.1–2.6 灰区、&lt;1.1 危险区）。</div>
    </div>
    <div class="panel pad">
      <div class="tbl-title" style="margin:0 0 6px">外部市场信号印证（站内联动）</div>
      ${extHtml}
    </div>
  </section>`;
}
function drawHealthChart(series) {
  const c = mkChart("healthChart"); if (!c) return;
  const sub = series.slice(-8);
  const labels = sub.map(s => s.label);
  const zVals = sub.map(s => s.z_score != null ? +s.z_score.toFixed(2) : null);
  const cccVals = sub.map(s => s.ccc != null ? Math.round(s.ccc) : null);
  c.setOption({
    animationDuration: 400,
    grid: { left: 48, right: 52, top: 34, bottom: 28 },
    tooltip: { trigger: "axis", backgroundColor: "rgba(16,20,24,.92)", borderWidth: 0, textStyle: { color: "#fff", fontSize: 11.5 } },
    legend: { top: 0, right: 0, itemWidth: 14, itemHeight: 2, textStyle: { color: "#6b7580", fontSize: 10.5 } },
    xAxis: { type: "category", data: labels, boundaryGap: false, axisLine: { lineStyle: { color: "#e3e6ea" } }, axisLabel: { fontSize: 10, color: "#6b7580" } },
    yAxis: [
      { type: "value", name: "Z''", scale: true, splitLine: { lineStyle: { color: "#eef1f4" } }, axisLabel: { fontSize: 10, color: "#6b7580" } },
      { type: "value", name: "CCC(天)", scale: true, splitLine: { show: false }, axisLabel: { fontSize: 10, color: "#6b7580" } }
    ],
    series: [
      { name: "Altman Z''-Score", type: "line", yAxisIndex: 0, data: zVals, smooth: true, symbol: "circle", symbolSize: 5,
        lineStyle: { width: 2.2, color: "#2b5f8a" }, itemStyle: { color: "#2b5f8a" },
        markLine: { silent: true, symbol: "none", lineStyle: { color: "#c8322b", type: "dashed", width: 1 },
          label: { formatter: "危险线 1.1", fontSize: 9.5, color: "#c8322b" }, data: [{ yAxis: 1.1 }] } },
      { name: "现金转化周期 CCC(天)", type: "bar", yAxisIndex: 1, data: cccVals, barMaxWidth: 18,
        itemStyle: { color: "rgba(169,129,47,.42)", borderRadius: [3, 3, 0, 0] } }
    ]
  }, true);
  c.resize();
}

/* ---------- M-score 8因子 & F-score 9项拆解 ---------- */
function mfBreakdownPanel(t) {
  const m = t.m || {};
  const mRows = [
    ["DSRI", "应收账款天数指数", m.dsri, 0.920, (m.dsri||1)*0.920, "应收占收入比同比变化（>1 提示放宽信用或提前确认）"],
    ["GMI",  "毛利率指数",      m.gmi,  0.528, (m.gmi||1)*0.528,  "上年毛利率/当年毛利率（>1 表示毛利率下滑）"],
    ["AQI",  "资产质量指数",    m.aqi,  0.404, (m.aqi||1)*0.404,  "非流动软资产占比变化（>1 提示费用资本化倾向）"],
    ["SGI",  "营业收入增长指数", m.sgi,  0.892, (m.sgi||1)*0.892,  "当年收入/上年收入（高增长公司会被系统性推高）"],
    ["DEPI", "折旧率指数",      m.depi, 0.115, (m.depi||1)*0.115, "上年折旧率/当年折旧率（>1 提示拉长折旧年限）"],
    ["SGAI", "销管费用率指数",  m.sgai,-0.172, (m.sgai||1)*-0.172,"销管费用占比变化"],
    ["LVGI", "杠杆指数",        m.lvgi,-0.327, (m.lvgi||1)*-0.327,"有息负债率同比变化"],
    ["TATA", "总应计/总资产",   m.tata, 4.679, (m.tata||0)*4.679, "(净利润−经营现金流)/总资产（正值越大纸面利润越多）"]
  ];
  const fLabels = [
    "ROA > 0（盈利为正）", "CFO > 0（经营现金流为正）", "ΔROA > 0（盈利能力改善）",
    "CFO > ROA（现金含量高于账面利润）", "Δ杠杆 < 0（有息负债率下降）", "Δ流动比率 > 0（短期偿债改善）",
    "未增发摊薄（股本未明显扩张）", "Δ毛利率 > 0（毛利率改善）", "Δ资产周转率 > 0（营运效率提升）"
  ];
  const fItems = (t.f && t.f.items) || [];
  return `<section id="sec-mfdetail">
    <div class="sh"><span class="en">Factor Breakdown</span><h2>M-score 八因子与 F-score 九项明细（${esc(t.label)}）</h2><div class="line"></div></div>
    <p class="sub">逐项拆解最新财年 M-score（截距 −4.84 + 各因子加权和 = <b>${fmtNum(m.total)}</b>）与 F-score（<b>${t.f.total}/9</b>），一眼定位驱动异常的具体会计科目。</p>
    <div class="grid2">
      <div class="panel pad">
        <div class="tbl-title" style="margin-top:0">Beneish M-score 八因子贡献</div>
        <div class="tw"><table>
          <thead><tr><th>因子</th><th>数值</th><th>权重</th><th>加权项</th><th>含义</th></tr></thead>
          <tbody>${mRows.map(([k,nm,val,w,c,desc])=>`<tr>
            <td><b>${k}</b></td>
            <td class="num">${fmtNum(val,2)}</td>
            <td class="num">${fmtSgn(w,3)}</td>
            <td class="num ${c>0.9||(k==='TATA'&&c>0.3)?'up':''}">${fmtSgn(c,2)}</td>
            <td class="l" style="font-size:11.5px;color:var(--ink2)">${esc(desc)}</td>
          </tr>`).join("")}</tbody>
        </table></div>
      </div>
      <div class="panel pad">
        <div class="tbl-title" style="margin-top:0">Piotroski F-score 九项二元检验（${t.f.total}/9）</div>
        <div style="display:grid;grid-template-columns:1fr;gap:6px;margin-top:6px">
          ${fLabels.map((lb,i)=>{const ok=fItems[i]===1;return `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 10px;border-radius:6px;background:var(--panel2);border:1px solid var(--line2);font-size:12px">
            <span>${i+1}. ${esc(lb)}</span>
            <b class="${ok?'down':'up'}">${ok?'通过 (+1)':'未过 (0)'}</b>
          </div>`;}).join("")}
        </div>
      </div>
    </div>
  </section>`;
}

/* ---------- 造假路径与治理红旗面板 ---------- */
function fraudPanel(fs, t, p) {
  const row=(title,obj)=>{
    const items=Object.entries(obj);
    return `<div class="fp-grp"><div class="fp-t">${title}</div><div class="fp-items">${items.map(([k,v])=>
      `<div class="fp-it ${v?"hit":""}"><span class="dot"></span>${esc(k)}<b>${v?"触发":"—"}</b></div>`).join("")}</div></div>`;
  };
  const avail = [];
  if (p.market!=="A") avail.push("虚构客户集中度、董监高离职、交易所问询函、股权激励踩线等治理事件无免费接口，需人工查证");
  else avail.push("受限资金、表外负债（担保/明股实债）、客户成立时间与注册地址、董监高变动、问询函等需读附注或公告人工核查");
  const bar = (v,max,color)=>`<div class="fp-bar"><i style="width:${Math.round(v/max*100)}%;background:${color}"></i></div>`;
  return `<section id="sec-fraud">
    <div class="sh"><span class="en">Fraud Path</span><h2>造假路径与治理红旗</h2><div class="line"></div></div>
    <p class="sub">把报表异常按<b>虚增利润（路径 A）</b>、<b>虚增资产（路径 B）</b>、<b>治理红旗</b>三类归集，只计入公开接口可复核的信号；触发越多，越应回到附注与产业链验证。综合分 ${fs.score}/100。</p>
    <div class="panel pad">
      <div class="fp-sum">
        <div class="fp-sc"><div class="n">路径 A · 虚增利润</div><div class="v">${fs.a}<span>/${Object.keys(fs.A).length}</span></div>${bar(fs.a,Object.keys(fs.A).length,"var(--up)")}</div>
        <div class="fp-sc"><div class="n">路径 B · 虚增资产</div><div class="v">${fs.b}<span>/${Object.keys(fs.B).length}</span></div>${bar(fs.b,Object.keys(fs.B).length,"var(--gold)")}</div>
        <div class="fp-sc"><div class="n">治理红旗</div><div class="v">${fs.g}<span>/${Object.keys(fs.G).length}</span></div>${bar(fs.g,Object.keys(fs.G).length,"var(--purple)")}</div>
      </div>
      <div class="fp-grid">
        ${row("A · 虚增利润",fs.A)}
        ${row("B · 虚增资产",fs.B)}
        ${row("治理与盈利质量红旗",fs.G)}
      </div>
      <div class="note-box">${esc(avail[0])}。评分是<b>提问清单</b>，不是造假认定——真正的判断要回到审计意见、关联交易与现金流的逐笔勾稽。</div>
    </div>
  </section>`;
}

/* ---------- 年度 M-score 表（标的+同业） ---------- */
function annualMTable(series, peers, prof, p) {
  const all=[{name:prof.name,code:p.code,series,self:true}].concat(peers.map(x=>({name:x.name,code:x.code,series:x.annual})));
  const years=series.map(s=>s.year);
  return `<div class="tbl-wrap"><div class="tbl-title">年度 M-score 对照 <span>标的 + ${peers.length} 家同业</span></div>
    <div class="tw"><table class="ms-table">
      <thead><tr><th>公司</th>${years.map(y=>`<th>${y}</th>`).join("")}<th>4 年变化</th></tr></thead>
      <tbody>${all.map(c=>{
        const map={}; c.series.forEach(s=>map[s.year]=s.m.total);
        const last4=c.series.slice(-4).map(s=>s.m.total).filter(v=>v!=null);
        const chg=last4.length>=2?last4[last4.length-1]-last4[0]:null;
        return `<tr class="${c.self?"self":""}"><td>${esc((c.name||c.code).slice(0,14))}</td>${
          years.map(y=>{const v=map[y];return `<td class="${v!=null&&v>-1.78?"up":""}">${fmtNum(v)}</td>`;}).join("")
        }<td class="${chg!=null&&chg>0?"up":""}">${fmtSgn(chg)}</td></tr>`;
      }).join("")}</tbody>
    </table></div></div>`;
}

/* ---------- 季度/半年度 M-score 表（标的+同业） ---------- */
function quarterMTable(quarter, peers, prof, p, semi) {
  if (semi == null) semi = quarter.length > 0 && quarter.every(s => s.q === "H1");
  const all=[{name:prof.name,code:p.code,series:quarter,self:true}].concat(peers.map(x=>({name:x.name,code:x.code,series:x.quarter})));
  const labels=quarter.map(s=>s.label);
  return `<div class="tbl-wrap"><div class="tbl-title">${semi?"半年度":"季度"} M-score 对照 <span>标的 + ${peers.length} 家同业 · 最近 8 ${semi?"期":"季"}</span></div>
    <div class="tw"><table class="ms-table">
      <thead><tr><th>公司</th>${labels.slice(-8).map(l=>`<th>${esc(l)}</th>`).join("")}</tr></thead>
      <tbody>${all.map(c=>{
        const map={}; c.series.forEach(s=>map[s.label]=s.m.total);
        return `<tr class="${c.self?"self":""}"><td>${esc((c.name||c.code).slice(0,14))}</td>${
          labels.slice(-8).map(l=>{const v=map[l];return `<td class="${v!=null&&v>-1.78?"up":""}">${fmtNum(v)}</td>`;}).join("")
        }</tr>`;
      }).join("")}</tbody>
    </table></div></div>`;
}

/* ---------- 关键发现：结合趋势 + 造假路径 ---------- */
function buildFindings(t, series, peers, medM, medF, years, fs) {
  const out=[];
  const n=series.length;
  const lastM=t.m.total, firstM=series[0].m.total;
  const dM=lastM!=null&&firstM!=null?lastM-firstM:null;
  const mSlope=slope(series.map(s=>s.m.total));
  const medMSlope=slope(medM);
  const medMnow=medM[medM.length-1];
  const peerNow=peers.map(x=>x.annual[x.annual.length-1]).filter(Boolean);
  const above=peerNow.filter(x=>x.m.total>-1.78).length;
  const crossYears=series.filter(s=>s.m.total>-1.78).map(s=>s.year);

  // 造假路径总述
  if (fs.total>0) {
    const top=[];
    if(fs.a)top.push(`路径A ${fs.a} 项`); if(fs.b)top.push(`路径B ${fs.b} 项`); if(fs.g)top.push(`治理红旗 ${fs.g} 项`);
    out.push([fs.score>=30?"risk":fs.score>=15?"warn":"warn",
      `<b>造假路径综合分 ${fs.score}/100：${top.join("、")}。</b>这些是可复核的报表红旗，触发越多越要回到附注与产业链逐笔验证；它不是造假认定，而是把注意力引向该看的地方。`]);
  }

  /* 1. M-score 水平 + 趋势 */
  if (lastM!=null) {
    const dir=dM==null?"":dM>0.25?"上行":dM<-0.25?"下行":"基本走平";
    const rel=medMSlope!=null&&mSlope!=null?mSlope-medMSlope:null;
    let txt=`<b>M-score ${fmtNum(lastM)}，${lastM>-1.78?"已越过 −1.78 阈值":"仍在阈值之下"}。</b>`;
    if(dM!=null)txt+=`${n} 期（${series[0].year}→${t.year}）${dir} ${fmtSgn(dM)}`;
    if(mSlope!=null)txt+=`，年均斜率 ${fmtSgn(mSlope,3)}`;
    txt+="。";
    if(rel!=null&&Math.abs(rel)>0.04){
      txt+=`同期同业中位数斜率 ${fmtSgn(medMSlope,3)}，${rel>0?"它的斜率更高（M 上升代表变差），相对同业在恶化，不是行业普遍现象":"它的斜率更低，相对同业在改善"}。`;
    } else if(medMnow!=null){ txt+=`同业中位数 ${fmtNum(medMnow)}，${lastM>medMnow?"高于同业中位":"低于同业中位"}。`; }
    const peerDeltas=peers.map(x=>{const arr=x.annual||[];const a=arr.length?arr[0].m.total:null;const b=arr.length?arr[arr.length-1].m.total:null;return a!=null&&b!=null?b-a:null;}).filter(v=>v!=null);
    if(peerDeltas.length>=3){
      const up=peerDeltas.filter(v=>v>0.25).length,dn=peerDeltas.filter(v=>v<-0.25).length;
      txt+=`<span class="tr">${peerDeltas.length} 家可比公司里，${dn} 家同期 M 下行（改善）、${up} 家上行（恶化）、${peerDeltas.length-dn-up} 家基本走平。</span>`;
    }
    if(crossYears.length)txt+=`<span class="tr">越过阈值的年份：${crossYears.join("、")}（共 ${crossYears.length}/${n} 期）</span>`;
    out.push([lastM>-1.78?"risk":dM!=null&&dM>0.5?"warn":"ok",txt]);
  }

  /* 2. F-score */
  const lastF=t.f.total, firstF0=series[0].f.total;
  const dF=firstF0!=null?lastF-firstF0:null;
  const fSlope=slope(series.map(s=>s.f.total));
  const medFSlope=slope(medF);
  {
    let txt=`<b>F-score ${lastF}/9，同业中位数 ${fmtNum(medF[medF.length-1],1)}。</b>`;
    if(dF!=null)txt+=`${n} 期${dF>0?"改善":dF<0?"恶化":"持平"} ${fmtSgn(dF,0)} 分`;
    if(fSlope!=null)txt+=`，年均 ${fmtSgn(fSlope,2)} 分`;
    txt+="。";
    if(fSlope!=null&&medFSlope!=null){
      txt+=`同业同期年均 ${fmtSgn(medFSlope,2)} 分，${fSlope<medFSlope-0.04?"基本面修复落后于同业":fSlope>medFSlope+0.04?"修复快于同业":"与同业基本同步"}。`;
    }
    out.push([lastF<=3?"risk":lastF<=5?"warn":"ok",txt]);
  }

  /* 3. 现金含量 / 现金转化 */
  const acc3=avg(series.slice(-3).map(s=>s.accrual));
  if(t.accrual!=null||t.cfo_ni!=null){
    let txt=`<b>应计利润/总资产 ${fmtPct(t.accrual)}，现金转化率 CFO/净利润 ${t.cfo_ni==null?"—":fmtNum(t.cfo_ni)}。</b>`;
    if(acc3!=null&&acc3>0.10)txt+="近三年应计均值超过 10%，利润长期缺少现金支撑，是盈余质量最直接的减分项。";
    else if(t.cfo_ni!=null&&t.cfo_ni<0.8)txt+="现金转化率低于 0.8，会计利润偏“纸面化”。";
    else txt+="现金含量处于正常区间。";
    out.push([(acc3!=null&&acc3>0.10)||(t.cfo_ni!=null&&t.cfo_ni<0.8)?"risk":"ok",txt]);
  }

  /* 4. 存贷双高 / 利息不匹配 */
  if(t.cash_ta!=null&&t.cash_ta>0.25&&t.debt_ta!=null&&t.debt_ta>0.20){
    out.push(["risk",`<b>存贷双高：货币资金占总资产 ${fmtPct(t.cash_ta)}，有息负债占 ${fmtPct(t.debt_ta)}。</b>要么资金被占用或受限，要么存款不真实，是路径 B 的典型起点。`]);
  } else if(t.int_yield!=null&&t.int_yield<0.01&&t.cash_ta!=null&&t.cash_ta>0.15){
    out.push(["risk",`<b>利息收益率仅 ${fmtPct(t.int_yield,2)}，而货币资金占比 ${fmtPct(t.cash_ta)}。</b>存款规模与利息收入不匹配。注意：集团含财务/租赁子公司时口径会失真，先排除这个解释。`]);
  }

  /* 5. 应收增速差 / 扣非 */
  if(t.ar_gap!=null&&t.ar_gap>0.15){
    out.push(["warn",`<b>应收增速比收入增速高 ${(t.ar_gap*100).toFixed(0)} 个百分点。</b>提前确认或渠道压货的常见迹象，结合 DSRI 一起看。`]);
  }
  if(t.ded_ratio!=null&&t.ded_ratio<0.7){
    out.push(["warn",`<b>扣非净利润仅占净利润 ${fmtPct(t.ded_ratio)}。</b>利润主要由一次性收益撑起，持续性存疑。`]);
  }

  /* 6. 商誉 */
  if(t.gw_eq!=null&&t.gw_eq>0.30){
    const gSlope=slope(series.map(s=>s.gw_eq).filter(v=>v!=null));
    out.push(["warn",`<b>商誉占净资产 ${fmtPct(t.gw_eq)}。</b>${gSlope!=null&&gSlope>0.01?"且占比仍在上升，并购仍在加杠杆。":"占比已趋稳。"}一旦标的业绩不达预期，减值会直接冲击利润。`]);
  }

  /* 7. 兜底 */
  if(!out.some(x=>x[0]==="risk")&&!out.some(x=>x[0]==="warn")){
    out.push(["ok",`<b>各项检验均未触发明显异常。</b>M-score 与 F-score 在 ${n} 期内都没有恶化趋势，同业中也没有形成“集体越线”的格局。这不排除经营层面的问题，但至少没有典型的操纵痕迹。`]);
  }
  return out.slice(0,7);
}

/* ---------- 趋势图 ---------- */
const charts={};
function mkChart(id){const el=document.getElementById(id);if(!el)return null;if(charts[id]){charts[id].dispose();}charts[id]=echarts.init(el,null,{renderer:"canvas"});return charts[id];}
function drawTrend(id, labels, series, peers, medSeries, key, thr, kind) {
  const c=mkChart(id); if(!c)return;
  const tgt=alignSeries(series,labels,key);
  const pSeries=peers.map(p=>({name:(p.name||p.code).slice(0,14),type:"line",data:alignSeries(kind==="annual"?p.annual:p.quarter,labels,key),
    smooth:false,symbol:"none",lineStyle:{width:1,color:C_PEER,opacity:.9},emphasis:{lineStyle:{width:1.6,color:"#8b98a5"}},z:2}));
  const isM=key==="m";
  const flat=[].concat(tgt,medSeries).filter(v=>v!=null&&isFinite(v));
  let lo=Math.min.apply(null,flat.concat([thr]))-0.3;
  let hi=Math.max.apply(null,flat.concat([thr+0.2]));
  if(isM){lo=Math.max(Math.floor(lo*4)/4,-6);hi=Math.min(Math.ceil(hi*4)/4,4);}else{lo=0;hi=9;}
  c.setOption({
    animationDuration:400,
    grid:{left:46,right:18,top:26,bottom:32},
    tooltip:{trigger:"axis",backgroundColor:"rgba(16,20,24,.92)",borderWidth:0,textStyle:{color:"#fff",fontSize:11.5},
      formatter:(ps)=>{if(!ps||!ps.length)return "";const rows=ps.filter(p=>p.value!=null).sort((a,b)=>a.value-b.value);return `<b>${ps[0].axisValue}</b><br>`+rows.map(p=>`${p.marker}${p.seriesName} <b style="float:right;margin-left:14px">${p.value==null?"—":p.value.toFixed(2)}</b>`).join("<br>");}},
    legend:{show:false},
    xAxis:{type:"category",data:labels.map(String),boundaryGap:false,axisLine:{lineStyle:{color:"#e3e6ea"}},axisTick:{show:false},
      axisLabel:{fontSize:10,color:"#6b7580",rotate:kind==="quarter"?30:0,interval:kind==="quarter"?Math.max(0,Math.floor(labels.length/10)):0}},
    yAxis:{type:"value",scale:true,min:lo,max:hi,splitLine:{lineStyle:{color:"#eef1f4"}},axisLabel:{fontSize:10.5,color:"#6b7580"}},
    series:[
      ...pSeries,
      {name:"同业中位",type:"line",data:medSeries,symbol:"none",lineStyle:{width:1.6,color:C_MED,type:"dashed"},z:3,
        markLine:{silent:true,symbol:"none",label:{formatter:isM?"阈值 −1.78":"强势线 7",fontSize:9.5,color:"#9aa4ae",position:"insideEndTop"},
          lineStyle:{color:isM?"#d9a3a0":"#bfd6c8",type:"dashed",width:1},data:[{yAxis:thr}]}},
      {name:"目标公司",type:"line",data:tgt,symbol:"circle",symbolSize:5,lineStyle:{width:2.4,color:C_TGT},itemStyle:{color:C_TGT},z:5,
        markArea:isM?{silent:true,itemStyle:{color:"rgba(200,50,43,.05)"},label:{show:true,position:"insideTopRight",formatter:"可疑区",fontSize:9.5,color:"#c08a8a"},data:[[{yAxis:thr},{yAxis:hi}]]}:{silent:true,itemStyle:{color:"rgba(200,50,43,.05)"},label:{show:false},data:[[{yAxis:0},{yAxis:3}],[{yAxis:7},{yAxis:9,itemStyle:{color:"rgba(31,138,95,.05)"}}]]}}
    ]
  },true);
  c.resize();
}


/* ---------- 事件 ---------- */
document.addEventListener("DOMContentLoaded",async()=>{
  $("#genAt").textContent=new Date().toLocaleString("zh-CN",{hour12:false}).slice(0,16);
  try{MODEL=await(await fetch("model.json")).json();}catch(e){console.warn("model.json",e);}
  try{PEERS=await(await fetch("peers.json")).json();}catch(e){console.warn("peers.json",e);}
  try{
    const bt=await(await fetch("bt.json")).json();
    const box=document.getElementById("btSummaryBox");
    if(box&&bt){
      const mks=[["A","A股"],["HK","港股"],["US","美股"]];
      const rows=mks.map(([k,nm])=>{
        const m=bt[k]&&bt[k].main; if(!m||!m.quint_mkt)return "";
        const q=m.quint_mkt, yrs=m.years||[];
        const spread=(q[4]!=null&&q[0]!=null)?(q[4]-q[0]):null;
        return `<tr><td><b>${nm}</b></td><td class="num">${yrs[0]||""}–${yrs[yrs.length-1]||""}</td><td class="num">${m.n||"—"}</td>`+
          q.map(v=>`<td class="num ${v>0?"down":v<0?"up":""}">${v>0?"+":""}${v.toFixed(2)}%</td>`).join("")+
          `<td class="num ${spread>0?"down":"up"}"><b>${spread>0?"+":""}${spread.toFixed(2)}%</b></td></tr>`;
      }).join("");
      box.innerHTML=`<div class="panel pad" style="margin-top:14px"><div class="tbl-title" style="margin-top:0">历史样本外五分位回测（Q1 最高风险 → Q5 最干净 · 年化市场超额收益）</div>
        <div class="tw"><table><thead><tr><th>市场</th><th>区间</th><th>样本数</th><th>Q1(高危)</th><th>Q2</th><th>Q3</th><th>Q4</th><th>Q5(干净)</th><th>Q5−Q1 多空差</th></tr></thead>
        <tbody>${rows}</tbody></table></div></div>`;
    }
  }catch(e){}
  $("#go").addEventListener("click",()=>analyze($("#code").value));
  $("#code").addEventListener("keydown",e=>{if(e.key==="Enter")analyze($("#code").value);});
  document.querySelectorAll(".examples a").forEach(a=>a.addEventListener("click",()=>{$("#code").value=a.dataset.c;analyze(a.dataset.c);}));
  const q=new URLSearchParams(location.search).get("code");if(q){$("#code").value=q;analyze(q);}
});
window.addEventListener("resize",()=>{Object.values(charts).forEach(c=>{try{c.resize();}catch(e){}});});
