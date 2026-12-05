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

/* ---------- 主流程 ---------- */
async function analyze(raw) {
  const p = parseCode(raw);
  if (!p) { setStatus("无法识别代码。A 股 6 位数字、港股 4–5 位（可加 .HK）、美股字母代码。", true); return; }
  $("#result").classList.add("hide");
  $("#intro").classList.add("hide");
  $("#go").disabled = true;
  setStatus(`正在抓取 ${p.code} 的年报与季报…`);
  try {
    if (!PEERS) await loadPeers();
    const both = await loadBoth(p.market, p.code);
    const secCode = p.market==="US"?p.code+".O":p.market==="HK"?p.code+".HK":null;
    const prof = await getProfile(p.market, p.code, secCode);
    const peerList = pickPeers(p.market, p.code, prof.industry, prof.mcap);
    setStatus(`已取到 ${both.annual.length} 期年报、${both.quarter.length} 期季报，正在抓取 ${peerList.length} 家可比公司…`);
    const peers = [];
    await Promise.all(peerList.map(async (x) => {
      try {
        const b = await loadBoth(p.market, x.code);
        peers.push({ code:x.code, name:x.name, mcap:x.mcap, annual:b.annual, quarter:b.quarter });
      } catch (e) {}
    }));
    peers.sort((a,b)=>Math.abs((a.mcap||0)-(prof.mcap||0))-Math.abs((b.mcap||0)-(prof.mcap||0)));
    render(p, prof, both, peers);
    setStatus(null);
    $("#result").scrollIntoView({ behavior:"smooth", block:"start" });
  } catch (e) {
    console.error(e);
    setStatus("抓取失败："+(e.message||e)+"。可能是代码不存在、接口限流或网络问题，稍后重试。", true);
  } finally { $("#go").disabled = false; }
}

/* ---------- 结论 ---------- */
function render(p, prof, both, peers) {
  const series = both.annual, quarter = both.quarter;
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
  const pct = peerMnow.length?Math.round(peerMnow.filter(v=>v>t.m.total).length/peerMnow.length*100):null;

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
        <span>最新季报 <b class="num">${quarter.length?quarter[quarter.length-1].label:"—"}</b></span>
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

  /* ---- 关键发现 ---- */
  const fnd = buildFindings(t, series, peers, medM, medF, years, fs);
  html += `<section>
    <div class="sh"><span class="en">Findings</span><h2>关键发现</h2><div class="line"></div></div>
    <p class="sub">每条都对应一个可复核的报表事实或趋势判断，按风险优先级排序。</p>
    <ul class="findings">${fnd.map(x=>`<li class="${x[0]}">${x[1]}</li>`).join("")}</ul>
  </section>`;

  /* ---- 造假路径与治理红旗 ---- */
  html += fraudPanel(fs, t, p);

  /* ---- M-score 趋势（年度） ---- */
  html += `<section>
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
  html += `<section>
    <div class="sh"><span class="en">M-score · Quarterly</span><h2>Beneish M-score · 最近 ${quarter.length} 个季报</h2><div class="line"></div></div>
    <p class="sub">季报口径：流量项用<b>年初至今累计</b>、同比对齐去年同一季报类型，TATA 按当期累计/总资产。<b>年度与季报 M-score 不可直接比绝对值</b>，季报看的是拐点与方向。阈值 −1.78 仅作参考线。</p>
    <div class="panel pad">
      ${tstatStrip([
        ["最新季",fmtNum(quarter.length?quarter[quarter.length-1].m.total:null),null],
        ["近4季斜率",fmtSgn(slope(quarter.slice(-4).map(s=>s.m.total)),3),null],
        ["同业中位(最新)",fmtNum(medMQ[medMQ.length-1]),null],
        ["越阈值季数",quarter.filter(s=>s.m.total>-1.78).length+"/"+quarter.length,null]
      ])}
      <div id="mqChart" class="chart"></div>
    </div>
    ${quarterMTable(quarter, peers, prof, p)}
  </section>`;

  /* ---- F-score 趋势（年度） ---- */
  html += `<section>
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

  /* ---- 同业对比 ---- */
  const all = [{code:p.code,name:prof.name,annual:series,self:true,mcap:prof.mcap}].concat(peers);
  html += `<section>
    <div class="sh"><span class="en">Peers</span><h2>同业对比</h2><div class="line"></div></div>
    <p class="sub">按行业相同、市值最接近选取 5 家。变化列为首期到最新的差值，用来区分“行业一起变差”和“只有它在变差”。</p>
    <div class="panel pad">
      <div class="tw"><table>
        <thead><tr><th>公司</th><th>代码</th><th>市值</th><th>M-score</th><th>M 变化</th><th>F-score</th><th>F 变化</th><th>风险分</th><th>判断</th></tr></thead>
        <tbody>${all.map(c=>{
          const s=c.annual[c.annual.length-1], f0=c.annual[0];
          const dM=s.m.total!=null&&f0.m.total!=null?s.m.total-f0.m.total:null;
          const dF=s.f.total!=null&&f0.f.total!=null?s.f.total-f0.f.total:null;
          const rk=c.self?composite:(modelScore(s,p.market)||{}).score;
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
    html += `<section>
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
}

function firstLastDelta(arr){const v=arr.filter(x=>x!=null&&isFinite(x));return v.length>=2?v[v.length-1]-v[0]:null;}
function avg(a){const b=a.filter(v=>v!=null);return b.length?b.reduce((x,y)=>x+y,0)/b.length:null;}
function tstatStrip(items){return `<div class="tstats">${items.map(([k,v,cls])=>`<div class="it"><div class="n">${k}</div><div class="p ${cls||""}">${v}</div></div>`).join("")}</div>`;}
function verdictTag(s){if(s.m.total>-1.78&&s.f.total<=3)return"双弱";if(s.m.total>-1.78)return"M 越线";if(s.f.total<=3)return"基本面弱";if(s.f.total>=7)return"稳健";return"中性";}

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
  return `<section>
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

/* ---------- 季度 M-score 表（标的+同业） ---------- */
function quarterMTable(quarter, peers, prof, p) {
  const all=[{name:prof.name,code:p.code,series:quarter,self:true}].concat(peers.map(x=>({name:x.name,code:x.code,series:x.quarter})));
  const labels=quarter.map(s=>s.label);
  return `<div class="tbl-wrap"><div class="tbl-title">季度 M-score 对照 <span>标的 + ${peers.length} 家同业 · 最近 8 季</span></div>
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
  if(isM){lo=Math.max(Math.floor(lo*4)/4,-6);hi=Math.min(Math.ceil(hi*4)/4,thr+1.5);}else{lo=0;hi=9;}
  c.setOption({
    animationDuration:400,
    grid:{left:46,right:18,top:26,bottom:32},
    tooltip:{trigger:"axis",backgroundColor:"rgba(16,20,24,.92)",borderWidth:0,textStyle:{color:"#fff",fontSize:11.5},
      formatter:(ps)=>{const rows=ps.filter(p=>p.value!=null).sort((a,b)=>a.value-b.value);return `<b>${ps[0].axisValue}</b><br>`+rows.map(p=>`${p.marker}${p.seriesName} <b style="float:right;margin-left:14px">${p.value==null?"—":p.value.toFixed(2)}</b>`).join("<br>");}},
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

/* ============ 回测区（保留） ============ */
let BT=null,btMk="A",btSig="main";
const SIGNAL={main:"综合得分",mscore:"M-score 单用",fscore:"F-score 单用",fraud:"造假路径分"};
const SIGCOLOR={main:"#2b5f8a",mscore:"#a9812f",fscore:"#2f7d7a",fraud:"#5b4a8a"};

function renderBacktest(){
  if(!BT)return;
  const keys=["A","HK","US"].filter(k=>BT[k]&&BT[k].main);
  if(!keys.length)return;
  $("#btN").textContent=keys.reduce((s,k)=>s+BT[k].n_obs,0).toLocaleString();
  const cards=keys.map(k=>{const m=BT[k].main;return `<div class="kpi"><div class="k">${MKNAME[k]} · 综合得分 Q1（最低风险）</div>
    <div class="v ${m.q1_exc>0?"up":"down"}">${fmtSgn(m.q1_exc,1)}<span style="font-size:13px">%</span></div>
    <div class="s">年化超额 vs 同市场 · Q1−Q5 ${fmtSgn(m.spread_mkt,1)}pct · t ${fmtNum(m.spread_t,2)}</div></div>`;});
  const aF=BT.A&&BT.A.fraud;
  cards.push(`<div class="kpi"><div class="k">A 股 · 造假路径分 Q1</div>
    <div class="v ${aF&&aF.q1_exc>0?"up":"down"}">${aF?fmtSgn(aF.q1_exc,1):"—"}<span style="font-size:13px">%</span></div>
    <div class="s">三市场中最稳的正向信号 · IC t ${aF?fmtNum(aF.ic_t,2):"—"}</div></div>`);
  $("#btKpis").innerHTML=cards.join("");
  $("#btHead").innerHTML=buildBtHead();
  buildBtControls();
  drawAll();
}
function buildBtHead(){
  const A=BT.A&&BT.A.main,H=BT.HK&&BT.HK.main,U=BT.US&&BT.US.main;
  const AM=BT.A&&BT.A.mscore, AF=BT.A&&BT.A.fraud, UF=BT.US&&BT.US.fraud;
  const neg=[A,H,U].filter(x=>x&&x.spread_mkt<0).length;
  const q1s=[["A 股",A],["港股",H],["美股",U]].filter(x=>x[1]).map(([n,m])=>`${n} ${fmtSgn(m.q1_exc,1)}%`).join("、");
  let p1=`<p style="margin:0"><b>结论一：把全部指标塞进一个困境模型，反而选不出赢家。</b>
    三市场最低风险组（Q1）年化超额 ${q1s}，${neg} 个市场为负——按综合分挑“报表最干净”的一批，长期并不跑赢。
    模型的重心落在盈利能力与规模上，把 M-score 的信号盖了过去。</p>`;
  let p2="";
  if(AF){
    p2=`<p style="margin:8px 0 0"><b>结论二：真正有效的是“造假路径分”——三市场全部正向且单调。</b>
      A 股 Q1 年化超额 <b>${fmtSgn(AF.q1_exc,1)}%</b>、Q1−Q5 价差 <b>${fmtSgn(AF.spread_mkt,1)}</b> 个百分点（t ${fmtNum(AF.spread_t,2)}，IC t ${fmtNum(AF.ic_t,2)}，五组${isMono(AF.quint_mkt)?"单调":"接近单调"}），
      港股 ${fmtSgn(BT.HK&&BT.HK.fraud?BT.HK.fraud.q1_exc:null,1)}%、美股 ${fmtSgn(UF?UF.q1_exc:null,1)}% 同向。
      应计、应收增速差、存贷结构这些“排雷”指标分开看，比揉进一个概率更有排序力。</p>`;
  }
  let p3="";
  if(AM){
    p3=`<p style="margin:8px 0 0"><b>结论三：M-score 单用在 A 股仍有效，越洋越弱。</b>
      A 股 Q1 年化超额 <b>${fmtSgn(AM.q1_exc,1)}%</b>（t ${fmtNum(AM.spread_t,2)}，IC t ${fmtNum(AM.ic_t,2)}），港股同向但更弱，美股基本无效——
      与 Beneish 原样本为美国制造业、对轻资产与高增长失效的结论一致。F-score 识别“变差”而非“造假”，单用几乎没有选股力。</p>`;
  }
  const p4=`<p style="margin:8px 0 0">正确用法：<b>用造假路径分做行业内的正向筛选，用 M-score 辅助，综合概率只用来排除尾部风险</b>。
    回测为长周期统计结论，样本为仍上市公司的公司-年度，存在幸存者偏差； IC 的绝对值不大，看方向与单调性，别迷信小数点。</p>`;
  const box=(k,v,s2)=>`<div class="it"><div class="k">${k}</div><div class="v">${v}</div><div class="k" style="font-weight:500;margin-top:2px">${s2}</div></div>`;
  const row=`<div class="row">
    ${box("造假路径分 · A 股 Q1−Q5",AF?fmtSgn(AF.spread_mkt,1)+"pct":"—",AF?"t "+fmtNum(AF.spread_t,2):"")}
    ${box("造假路径分 · 美股 Q1−Q5",UF?fmtSgn(UF.spread_mkt,1)+"pct":"—",UF?"IC t "+fmtNum(UF.ic_t,2):"")}
    ${box("M-score · A 股 Q1−Q5",AM?fmtSgn(AM.spread_mkt,1)+"pct":"—",AM?"IC t "+fmtNum(AM.ic_t,2):"")}
    ${box("综合得分 · A 股 Q1−Q5",A?fmtSgn(A.spread_mkt,1)+"pct":"—",A?"t "+fmtNum(A.spread_t,2):"")}
  </div>`;
  return `<div class="bt-head">${p1}${p2}${p3}${p4}${row}</div>`;
}
function buildBtControls(){
  const bar=$("#btCtl");if(!bar)return;
  bar.innerHTML=`<span class="lb">市场</span>`+["A","HK","US"].map(k=>`<button class="chip" data-mk="${k}">${MKNAME[k]}</button>`).join("")+
    `<span class="lb" style="margin-left:14px">信号</span>`+Object.keys(SIGNAL).map(k=>`<button class="chip" data-sig="${k}">${SIGNAL[k]}</button>`).join("");
  bar.querySelectorAll("[data-mk]").forEach(b=>b.addEventListener("click",()=>{btMk=b.dataset.mk;drawAll();}));
  bar.querySelectorAll("[data-sig]").forEach(b=>b.addEventListener("click",()=>{btSig=b.dataset.sig;drawAll();}));
}
function drawAll(){
  document.querySelectorAll("[data-mk]").forEach(b=>b.classList.toggle("on",b.dataset.mk===btMk));
  document.querySelectorAll("[data-sig]").forEach(b=>b.classList.toggle("on",b.dataset.sig===btSig));
  const sigName=SIGNAL[btSig],mkName=MKNAME[btMk];
  const tag=$("#cumMk");if(tag)tag.textContent=mkName+" · "+sigName;
  drawQuint();drawCum();drawIC();renderFactorTable();renderBtNote();
}
function cur(){return BT[btMk]&&BT[btMk][btSig];}
function drawQuint(){
  const c=mkChart("qChart");const m=cur();if(!c||!m)return;
  const col=SIGCOLOR[btSig]||"#2b5f8a";
  c.setOption({grid:{left:50,right:16,top:24,bottom:34},
    tooltip:{trigger:"axis",axisPointer:{type:"shadow"},backgroundColor:"rgba(16,20,24,.92)",borderWidth:0,textStyle:{color:"#fff",fontSize:11.5},
      formatter:(ps)=>{const i=ps[0].dataIndex;const ind=m.quint_ind?m.quint_ind[i]:null;return `<b>Q${i+1}${i===0?"（最优质）":i===4?"（最差）":""}</b><br>`+`对市场 <b>${ps[0].value>0?"+":""}${ps[0].value}%</b>`+(ind==null?"":`<br>对行业 <b>${ind>0?"+":""}${ind}%</b>`);}},
    xAxis:{type:"category",data:["Q1","Q2","Q3","Q4","Q5"],axisLine:{lineStyle:{color:"#e3e6ea"}},axisTick:{show:false},axisLabel:{fontSize:11,color:"#6b7580"}},
    yAxis:{type:"value",name:"年化超额 %",nameTextStyle:{fontSize:10,color:"#9aa4ae"},splitLine:{lineStyle:{color:"#eef1f4"}},axisLabel:{fontSize:10.5,color:"#6b7580"}},
    series:[{type:"bar",barMaxWidth:46,data:m.quint_mkt.map(v=>({value:v,itemStyle:{color:v>=0?col:"#b9c2cb",borderRadius:v>=0?[4,4,0,0]:[0,0,4,4]}})),
      label:{show:true,position:"top",fontSize:10.5,color:"#3d4750",formatter:p=>(p.value>0?"+":"")+p.value+"%"},
      markLine:{silent:true,symbol:"none",label:{show:false},lineStyle:{color:"#c9d0d8",width:1},data:[{yAxis:0}]}}]},true);c.resize();
}
function drawCum(){
  const c=mkChart("cumChart");const m=cur();if(!c||!m||!m.cum)return;
  const yrs=["起点",...m.cum.years.map(String)];const pad=a=>[1,...a];const col=SIGCOLOR[btSig]||"#2b5f8a";
  c.setOption({grid:{left:48,right:16,top:30,bottom:26},
    tooltip:{trigger:"axis",backgroundColor:"rgba(16,20,24,.92)",borderWidth:0,textStyle:{color:"#fff",fontSize:11.5},valueFormatter:v=>(v==null?"—":v.toFixed(2)+"×")},
    legend:{top:0,right:0,itemWidth:12,itemHeight:2,textStyle:{fontSize:11,color:"#6b7580"}},
    xAxis:{type:"category",data:yrs,boundaryGap:false,axisLine:{lineStyle:{color:"#e3e6ea"}},axisTick:{show:false},axisLabel:{fontSize:10.5,color:"#6b7580"}},
    yAxis:{type:"value",scale:true,splitLine:{lineStyle:{color:"#eef1f4"}},axisLabel:{fontSize:10.5,color:"#6b7580",formatter:"{value}×"}},
    series:[{name:"Q1 最优质",type:"line",data:pad(m.cum.top),symbol:"none",smooth:true,lineStyle:{width:2.4,color:col},itemStyle:{color:col},
      areaStyle:{color:{type:"linear",x:0,y:0,x2:0,y2:1,colorStops:[{offset:0,color:col+"26"},{offset:1,color:col+"00"}]}}},
      {name:"市场等权",type:"line",data:pad(m.cum.mkt),symbol:"none",smooth:true,lineStyle:{width:1.6,color:"#8b98a5"},itemStyle:{color:"#8b98a5"}},
      {name:"Q5 最差",type:"line",data:pad(m.cum.bot),symbol:"none",smooth:true,lineStyle:{width:1.6,color:"#c9a3a0",type:"dashed"},itemStyle:{color:"#c9a3a0"}}]},true);c.resize();
}
function drawIC(){
  const c=mkChart("icChart");const m=cur();if(!c||!m)return;
  const col=SIGCOLOR[btSig]||"#2b5f8a";
  c.setOption({grid:{left:42,right:12,top:18,bottom:30},
    tooltip:{trigger:"axis",axisPointer:{type:"shadow"},backgroundColor:"rgba(16,20,24,.92)",borderWidth:0,textStyle:{color:"#fff",fontSize:11.5},valueFormatter:v=>(v==null?"—":v.toFixed(3))},
    xAxis:{type:"category",data:m.ic.map(x=>String(x[0])),axisLine:{lineStyle:{color:"#e3e6ea"}},axisTick:{show:false},axisLabel:{fontSize:10,color:"#6b7580",interval:0,rotate:m.ic.length>8?45:0}},
    yAxis:{type:"value",splitLine:{lineStyle:{color:"#eef1f4"}},axisLabel:{fontSize:10.5,color:"#6b7580"}},
    series:[{type:"bar",barMaxWidth:18,data:m.ic.map(x=>({value:x[1],itemStyle:{color:x[1]>=0?col:"#c9a3a0",borderRadius:x[1]>=0?[3,3,0,0]:[0,0,3,3]}}))}]},true);c.resize();
}
function renderFactorTable(){
  const tb=$("#fTable tbody");if(!tb)return;
  const rows=Object.keys(SIGNAL).map(k=>{const m=BT[btMk]&&BT[btMk][k];if(!m)return"";
    const on=k===btSig;return `<tr class="${on?"self":""}"><td>${SIGNAL[k]}</td>
      <td class="${m.q1_exc>0?"up":"down"}">${fmtSgn(m.q1_exc,1)}%</td>
      <td>${fmtSgn(m.spread_mkt,1)}</td><td>${m.spread_t==null?"—":fmtNum(m.spread_t,2)}</td>
      <td>${fmtNum(m.ic_mean,3)}</td><td>${m.ic_t==null?"—":fmtNum(m.ic_t,2)}</td>
      <td>${(m.win_q1*100).toFixed(0)}%</td></tr>`;}).join("");
  tb.innerHTML=rows;
}
function renderBtNote(){
  const el=$("#btNote");const m=cur();if(!el||!m)return;
  const mk=MKNAME[btMk],sig=SIGNAL[btSig];
  const mono=m.spread_mkt>0?isMono(m.quint_mkt):isMonoUp(m.quint_mkt);
  let txt;
  if(m.spread_mkt>0&&Math.abs(m.spread_t||0)>1.7){txt=`<b>${mk}：${sig}在样本内是有效信号。</b>Q1 比 Q5 每年多 ${fmtSgn(m.spread_mkt,1)} 个百分点，分组${mono?"单调":"基本单调"}，t 值 ${fmtNum(m.spread_t,2)}。`;}
  else if(m.spread_mkt>0){txt=`<b>${mk}：${sig}方向对，但不够硬。</b>Q1 比 Q5 多 ${fmtSgn(m.spread_mkt,1)} 个百分点，t 值只有 ${fmtNum(m.spread_t,2)}。`;}
  else{txt=`<b>${mk}：${sig}是反向或无效的。</b>Q1 相对 Q5 ${fmtSgn(m.spread_mkt,1)} 个百分点，分组${mono?"从 Q1 到 Q5 逐级变好，方向相反":"没有单调性"}，t 值 ${fmtNum(m.spread_t,2)}。`;}
  txt+=` 样本 ${m.n} 个公司-年度观测，${m.years[0]}–${m.years[m.years.length-1]} 年，${m.ic.length} 个年度截面。`;
  el.innerHTML=txt;
}
function isMono(a){return a&&a.every((v,i)=>i===0||v<=a[i-1]+0.4);}
function isMonoUp(a){return a&&a.every((v,i)=>i===0||v>=a[i-1]-0.4);}

/* ---------- 事件 ---------- */
document.addEventListener("DOMContentLoaded",async()=>{
  $("#genAt").textContent=new Date().toLocaleString("zh-CN",{hour12:false}).slice(0,16);
  try{MODEL=await(await fetch("model.json")).json();}catch(e){console.warn("model.json",e);}
  try{PEERS=await(await fetch("peers.json")).json();}catch(e){console.warn("peers.json",e);}
  try{BT=await(await fetch("bt.json")).json();renderBacktest();}catch(e){console.warn("bt.json",e);}
  $("#go").addEventListener("click",()=>analyze($("#code").value));
  $("#code").addEventListener("keydown",e=>{if(e.key==="Enter")analyze($("#code").value);});
  document.querySelectorAll(".examples a").forEach(a=>a.addEventListener("click",()=>{$("#code").value=a.dataset.c;analyze(a.dataset.c);}));
  const q=new URLSearchParams(location.search).get("code");if(q){$("#code").value=q;analyze(q);}
});
window.addEventListener("resize",()=>{Object.values(charts).forEach(c=>{try{c.resize();}catch(e){}});});
