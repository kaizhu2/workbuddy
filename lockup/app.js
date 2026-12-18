/* 解禁日历 · Lockup Calendar — app.js */
(function(){
"use strict";
const FX_HKD = (window.L1Gov && window.L1Gov.fx && window.L1Gov.fx.HKDCNY) || 0.8563, FX_USD = (window.L1Gov && window.L1Gov.fx && window.L1Gov.fx.USDCNY) || 6.7017; // L1 统一汇率口径
const DATA_URL = "./data/lockup-data.json";
const LS_KEY = "lockup_data_v1";
const DAY = 86400000;

let DATA = null;
let mktFilter = "all", catFilter = "all", pastMkt = "all";
let sortKey = "date", sortDir = 1;
let lastRenderDate = null;

/* ---------- utils ---------- */
const $ = id => document.getElementById(id);
function today() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function iso(d){ return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }
function todayISO(){ return iso(today()); }
function daysUntil(dateStr){ return Math.round((new Date(dateStr+"T00:00:00") - today()) / DAY); }
function fmtNum(n, d){ if(n==null||isNaN(n)) return "—"; return Number(n).toLocaleString("zh-CN",{maximumFractionDigits:d==null?1:d, minimumFractionDigits:0}); }
function cnYi(wan){ return wan!=null ? (wan/10000) : null; }   // 万→亿

function adtBadge(e){
  if(e.adtMult==null || !isFinite(e.adtMult)) return "";
  const cls = e.adtMult >= 10 ? "hot" : (e.adtMult >= 3 ? "warm" : "cool");
  return `<span class="adt-tag ${cls}" title="解禁市值 / 20日日均成交额 = 需${e.adtMult}个交易日成交额消化">${e.adtMult}×ADT</span>`;
}
function fmtMcap(e){
  if(e.mcapWan==null) return "—";
  const c = currencyOf(e);
  if(e.mcapWan >= 10000) return c + fmtNum(e.mcapWan/10000,1) + "亿";
  return c + fmtNum(e.mcapWan,0) + "万";
}
function currencyOf(e){ return e.market==="a" ? "¥" : (e.market==="hk" ? "HK$" : "$"); }
function mcapRmbYi(e){ return e.mcapWan!=null ? e.mcapWan/10000 * (e.market==="a"?1:(e.market==="hk"?FX_HKD:FX_USD)) : null; }

function allEvents(){
  if(!DATA) return [];
  const evs = [];
  (DATA.a||[]).forEach(e=>{ e.market="a"; e.marketGroup="a"; evs.push(e); });
  (DATA.hk||[]).forEach(e=>{ e.market=e.market||"hk"; e.marketGroup="hk"; evs.push(e); });
  (DATA.us||[]).forEach(e=>{ e.market=e.market||"us"; e.marketGroup="us"; evs.push(e); });
  return evs;
}
function catKeyOf(e){
  const k = e.catKey||"other";
  if(k==="ipo_place") return "ipo_corner";
  if(["ipo_corner","ipo_holder","pe_place","incentive"].includes(k)) return k;
  return "other";
}
const CAT_SHORT = {ipo_corner:"基石/战配", ipo_holder:"控股/PE", pe_place:"定增/配售", incentive:"股权激励", other:"其他", mixed:"多类"};
function shortCat(e){
  const full = e.cat || CAT_NAME[catKeyOf(e)] || "";
  if(!full) return "—";
  const kw = [["基石","基石"],["战略配售","战配"],["机构配售","配售"],["定增","定增"],["配售","配售"],
              ["股权激励","激励"],["控股股东","控股"],["Pre-IPO","PreIPO"],["股东","股东"],
              ["锁定期","锁定期"],["追加承诺","承诺"],["激励","激励"]];
  const parts = full.split("+").map(p=>{
    for(const kv of kw) if(p.indexOf(kv[0]) >= 0) return kv[1];
    return p.replace(/解禁|\s/g,"").slice(0,5);
  });
  return [...new Set(parts)].join("+") || full.slice(0,6);
}
const CAT_NAME = {ipo_corner:"IPO基石/战略配售", ipo_holder:"控股股东/PE股东", pe_place:"定增/PE配售", incentive:"股权激励", other:"其他", mixed:"多类合并"};

/* ---------- data loading (增量: 页面缓存 + 每次拉最新) ---------- */
async function loadData(force){
  // 1) 先用缓存即时渲染
  try { const c = localStorage.getItem(LS_KEY); if(c){ DATA = JSON.parse(c); render(); } } catch(e){}
  // 2) 拉取最新 (5分钟浏览器缓存粒度, force 时强制绕过)
  const t = Math.floor(Date.now()/300000); const bust = force ? Date.now() : t;
  try {
    const r = await fetch(DATA_URL + (DATA_URL.includes("?") ? "&" : "?") + "v=" + bust, {cache: force ? "no-cache" : "default"});
    if(r.ok){
      const fresh = await r.json();
      const old = DATA ? JSON.stringify(DATA) : "";
      DATA = fresh;
      try { localStorage.setItem(LS_KEY, JSON.stringify(DATA)); } catch(e){}
      if(JSON.stringify(DATA) !== old || !lastRenderDate) render();
    }
  } catch(e){ console.warn("数据拉取失败，使用本地缓存", e); }
  if(!DATA) { $("mainRows").innerHTML = `<tr><td colspan="10" class="empty">数据加载失败，请点击右上角「⟳ 更新数据」重试</td></tr>`; }
}

/* ---------- countdown (每天自动重算) ---------- */
function cdBadge(e){
  const d = daysUntil(e.date);
  let cls, txt;
  if(d === 0){ cls="today"; txt="今日解禁"; }
  else if(d < 0){ cls="cool"; txt="已过期"; }
  else { cls = d<=3 ? "hot" : (d<=7 ? "warm" : "cool"); txt = "T-"+d+"天"; }
  return `<span class="cd ${cls}">${txt}</span>`;
}

/* ---------- KPI ---------- */
function render(){
  const evs = allEvents().filter(e=>daysUntil(e.date)>=0);
  const t0 = todayISO();
  const week = evs.filter(e=>e.date <= addDaysISO(t0,7));
  const horizon = evs;   // data window is 70 days > 2 months
  lastRenderDate = t0;

  // KPIs
  const wkCap = week.reduce((s,e)=>s+(mcapRmbYi(e)||0),0);
  const allCap = horizon.reduce((s,e)=>s+(mcapRmbYi(e)||0),0);
  const top = horizon.slice().sort((a,b)=>(mcapRmbYi(b)||0)-(mcapRmbYi(a)||0))[0];
  $("kpis").innerHTML = [
    ["未来 7 天解禁", week.length, "家", "up"],
    ["未来 7 天解禁市值", fmtNum(wkCap,0), "亿元(折RMB)", "up"],
    ["未来 2 个月解禁", horizon.length, "家（全窗口）", ""],
    ["未来 2 个月解禁市值", fmtNum(allCap,0), "亿元(折RMB)", ""],
  ].map(x=>`<div class="kpi"><div class="k">${x[0]}</div><div class="v ${x[3]}">${x[1]}<span style="font-size:12px;font-weight:500;color:var(--ink3)"> ${x[2]}</span></div><div class="s">${x[0].includes("市值")?"解禁股数×现价，汇率近似":""}</div></div>`).join("");

  // live strip: 各市场未来最近一次解禁
  $("live").innerHTML = ["a","hk","us"].map(m=>{
    const list = horizon.filter(e=>e.marketGroup===m);
    const next = list[0];
    const cap = list.reduce((s,e)=>s+(mcapRmbYi(e)||0),0);
    const nm = m==="a"?"A股(全市场)":(m==="hk"?"港股(港股通+新股)":"美股(近年IPO)");
    return `<div class="it"><div class="n">${nm} · ${list.length} 笔</div><div class="p">${next?next.date+" "+cdBadge(next):"—"}</div><div class="c">${next?"最近："+fmtCn(next.name)+"("+currencyOf(next)+fmtNum(cnYi(next.mcapWan),1)+"亿)":"—"} · 2个月合计折${fmtNum(cap,0)}亿RMB</div></div>`;
  }).join("") + `<div class="it"><div class="n">最大单笔解禁</div><div class="p up">${top?fmtCn(top.name):"—"}</div><div class="c">${top?top.date+" · "+currencyOf(top)+fmtNum(cnYi(top.mcapWan),1)+"亿 · "+(top.cat||""):""}</div></div>`;

  $("hdmeta").innerHTML = "";   // header 覆盖说明已移除
  const _stp = document.querySelector("header .upd-stamp b");
  if (_stp) _stp.textContent = (DATA.meta?.generatedAt || "—").slice(0, 16).replace("T", " ");
  $("genAt").textContent = DATA.meta?.generatedAt||"—";
  $("dataAt").textContent = DATA.meta?.generatedDate||"—";
  $("lastRefresh").textContent = new Date().toLocaleString("zh-CN");

  renderWeek(week);
  const fRows = filtered();
  renderTable(fRows);
  renderChart(fRows);
  renderPast();
}

function addDaysISO(isoStr, n){ const d = new Date(isoStr+"T00:00:00"); d.setDate(d.getDate()+n); return iso(d); }
function fmtCn(s){ return s && s.length>9 ? s.slice(0,9)+"…" : (s||"—"); }

/* ---------- week highlight cards ----------
   高亮预警保留最重要的 12 笔, 排成两行(每行6个):
     · A股  : 3 天内(T-3) 且 解禁占总股本 > 1%
     · 美股 : 解禁市值 ≥ 5 亿美元 (mcapWan 单位为万美元, 5亿=50000)
     · 港股 : 不设额外门槛
   符合条件者按解禁日期升序(今日解禁最前), 同日按解禁市值(折人民币)降序, 取前 12。 */
function renderWeek(week){
  const end = addDaysISO(todayISO(),7);
  $("weekRange").textContent = `${todayISO()} → ${end}`;
  const hits = week.filter(e=>{
    if(e.marketGroup==="a") return daysUntil(e.date)<=3 && (e.ratioTotal!=null && e.ratioTotal>1);
    if(e.marketGroup==="us") return (e.mcapWan||0) >= 50000;   // ≥5亿美元
    return true;
  });
  hits.sort((a,b)=>{
    if(a.date!==b.date) return a.date<b.date?-1:1;             // 日期升序, 今日最前
    return (mcapRmbYi(b)||0)-(mcapRmbYi(a)||0);                // 同日市值降序
  });
  const picks = hits.slice(0,12);
  if(!picks.length){ $("weekCards").innerHTML = `<div class="empty">未来一周无符合高亮条件的解禁事件 ✓</div>`; return; }
  $("weekCards").innerHTML = `<div class="wgrid">` + picks.map(e=>`
    <div class="wcard sk-jump" data-code="${e.code}" data-mkt="${e.marketGroup}" title="点击查看该股完整解禁时间表与走势">
      ${e.est?'<span class="estmark">估算</span>':""}
      <div class="d">${cdBadge(e)}<span class="nm mk-${e.marketGroup}">${e.name||e.code}</span><span class="co">${e.code}</span></div>
      <div class="row"><span class="l">市场 / 类型</span><span class="v">${{a:"A股",hk:"港股",us:"美股"}[e.marketGroup]} · ${CAT_NAME[catKeyOf(e)]||e.cat||""}</span></div>
      <div class="row"><span class="l">解禁股数</span><span class="v">${e.sharesWan!=null?(e.sharesWan>=10000?fmtNum(e.sharesWan/10000,2)+"亿股":fmtNum(e.sharesWan,0)+"万股"):"—"}</span></div>
      <div class="row"><span class="l">占总股本</span><span class="v">${e.ratioTotal!=null?e.ratioTotal+"%":(e.est?"估算":"—")}</span></div>
      <div class="row"><span class="l">解禁市值</span><span class="v up">${currencyOf(e)}${e.mcapWan!=null?fmtNum(cnYi(e.mcapWan),1)+"亿":"—"} ${adtBadge(e)}</span></div>
    </div>`).join("") + `</div>`;
}

/* ---------- main table ---------- */
function filtered(){
  let evs = allEvents().filter(e=>daysUntil(e.date)>=0);
  if(mktFilter!=="all") evs = evs.filter(e=>e.marketGroup===mktFilter);
  if(catFilter!=="all") evs = evs.filter(e=>catKeyOf(e)===catFilter);
  evs.sort((a,b)=>{
    let va,vb;
    if(sortKey==="date"){ va=a.date; vb=b.date; }
    else if(sortKey==="mcap"){
      va=mcapRmbYi(a)||0; vb=mcapRmbYi(b)||0;
    } else {
      const f = sortKey==="shares"?"sharesWan":"ratioTotal";
      va=a[f]||0; vb=b[f]||0;
    }
    return (va<vb?-1:va>vb?1:0)*sortDir;
  });
  return evs;
}
function renderTable(evs){
  const rows = Array.isArray(evs) ? evs : filtered();
  if(!rows.length){ $("mainRows").innerHTML = `<tr><td colspan="10" class="empty">当前筛选条件下无解禁事件</td></tr>`; return; }
  const mc = $("mainCount");
  if(mc) mc.textContent = `共 ${rows.length} 条 · 表格区域可上下滚动查看全部，表头保持吸顶`;
  $("mainRows").innerHTML = rows.map(e=>{
    const cat = catKeyOf(e);
    const typCls = {ipo_corner:"corner",ipo_holder:"holder",pe_place:"place",incentive:"incentive",other:"",mixed:""}[cat]||"";
    return `<tr class="${daysUntil(e.date)<=7?'soon':''}">
      <td><div class="dt">${e.date}</div>${cdBadge(e)}</td>
      <td><span class="mtag ${e.marketGroup}">${{a:"A股",hk:"港股",us:"美股"}[e.marketGroup]}</span></td>
      <td><a href="#stock" class="sk-link sk-jump" data-code="${e.code}" data-mkt="${e.marketGroup}" title="点击查看完整解禁时间表"><b>${e.name||e.code}</b></a> <span class="cd2">${e.code}</span></td>
      <td><span class="ttag ${typCls}" title="${(e.cat||CAT_NAME[cat]||"").replace(/"/g,"&quot;")}">${shortCat(e)}</span></td>
      <td>${e.sharesWan!=null?(e.sharesWan>=10000?fmtNum(e.sharesWan/10000,2)+"亿股":fmtNum(e.sharesWan,0)+"万股"):"—"}</td>
      <td>${e.ratioTotal!=null?e.ratioTotal+"%":(e.est?'<span style="color:var(--gold)">est</span>':"—")}</td>
      <td><b>${fmtMcap(e)}</b>${e.est?'<span style="color:var(--gold);font-size:10px"> 估</span>':""}${e.adtMult!=null?'<br>'+adtBadge(e):""}</td>
      <td>${currencyOf(e)}${fmtNum(e.price,2)}</td>
      <td class="spk" style="text-align:left">${sparkSVG(e.spark, e.date, 100, 30)}</td>
      <td class="nt" style="font-size:11px;color:var(--ink3);text-align:left"><div class="notecell" title="${(e.note||(e.listDate?"上市日 "+e.listDate:"")||"").replace(/"/g,"&quot;")}">${e.note||(e.listDate?"上市日 "+e.listDate:"")}${e.source?'<br>来源: '+e.source:""}</div></td>
    </tr>`;
  }).join("");
}

/* ---------- 过去一个月解禁 · 走势复盘 ---------- */
function sparkSVG(spark, lockDate, w, h){
  if(!spark || spark.length < 2) return `<span style="color:var(--ink3);font-size:11px">暂无走势</span>`;
  const pad = 3;
  const cs = spark.map(p=>p[1]);
  const mn = Math.min(...cs), mx = Math.max(...cs);
  const X = i => pad + i*(w-2*pad)/(spark.length-1);
  const Y = v => mx===mn ? h/2 : (h-pad) - (v-mn)/(mx-mn)*(h-2*pad);
  const pts = spark.map((p,i)=>X(i).toFixed(1)+","+Y(p[1]).toFixed(1)).join(" ");
  const up = cs[cs.length-1] >= cs[0];
  const col = up ? "var(--up)" : "var(--down)";
  const li = spark.findIndex(p=>p[0] >= lockDate);
  const mark = li>=0 ? `<line x1="${X(li).toFixed(1)}" y1="1" x2="${X(li).toFixed(1)}" y2="${h-1}" stroke="#a9812f" stroke-width="1" stroke-dasharray="2 2"/>` : "";
  const dot = `<circle cx="${X(spark.length-1).toFixed(1)}" cy="${Y(cs[cs.length-1]).toFixed(1)}" r="1.9" fill="${col}"/>`;
  const areaPts = `${X(0).toFixed(1)},${h-1} ${pts} ${X(spark.length-1).toFixed(1)},${h-1}`;
  const fillCol = up ? "rgba(200,50,43,0.09)" : "rgba(27,138,90,0.09)";
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="vertical-align:middle;display:block">
    <polygon points="${areaPts}" fill="${fillCol}"/>${mark}<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>${dot}</svg>`;
}

function renderPast(){
  const box = $("pastRows"); if(!box) return;
  const t = todayISO(), from = addDaysISO(t, -31);
  $("pastRange").textContent = `${from} → ${t}`;
  let evs = allEvents().filter(e=>e.date < t && e.date >= from);
  if(pastMkt !== "all") evs = evs.filter(e=>e.marketGroup === pastMkt);
  evs.sort((a,b)=> a.date < b.date ? 1 : a.date > b.date ? -1 : (b.mcapWan||0)-(a.mcapWan||0));
  if(!evs.length){ box.innerHTML = `<tr><td colspan="11" class="empty">过去一个月无解禁记录</td></tr>`; return; }
  const pc = $("pastCount");
  if(pc) pc.textContent = `共 ${evs.length} 条 · 近 30 个交易日收盘走势（金色虚线＝解禁日）· 表格可上下滚动`;
  box.innerHTML = evs.map(e=>{
    const cat = catKeyOf(e);
    const typCls = {ipo_corner:"corner",ipo_holder:"holder",pe_place:"place",incentive:"incentive",other:"",mixed:""}[cat]||"";
    let ret = e.retLock;
    if(ret == null && e.spark && e.spark.length > 1){
      // 兜底: 基准 = 解禁前一交易日收盘(解禁当日有行情时 li>0)
      const li = e.spark.findIndex(p=>p[0] >= e.date);
      if(li > 0) ret = (e.spark[e.spark.length-1][1] / e.spark[li-1][1] - 1) * 100;
    }
    const retTip = `解禁前一日收盘${e.px0!=null?(" "+e.px0):""} → 最新收盘${e.retD0!=null?("；解禁当日 "+(e.retD0>=0?"+":"")+e.retD0+"%"):""}`;
    const retTxt = ret==null ? `<span style="color:var(--ink3)">—</span>`
      : `<b class="${ret>=0?'up':'down'}" title="${retTip}">${ret>=0?"+":""}${ret.toFixed(1)}%</b>`;
    const days = -daysUntil(e.date);
    return `<tr>
      <td><div class="dt">${e.date}</div><span class="cd cool">${days===0?"今日":days+"天前"}</span></td>
      <td><span class="mtag ${e.marketGroup}">${{a:"A股",hk:"港股",us:"美股"}[e.marketGroup]}</span></td>
      <td><a href="#stock" class="sk-link sk-jump" data-code="${e.code}" data-mkt="${e.marketGroup}" title="点击查看完整解禁时间表"><b>${e.name||e.code}</b></a> <span class="cd2">${e.code}</span></td>
      <td><span class="ttag ${typCls}" title="${(e.cat||CAT_NAME[cat]||"").replace(/"/g,"&quot;")}">${shortCat(e)}</span></td>
      <td>${e.sharesWan!=null?(e.sharesWan>=10000?fmtNum(e.sharesWan/10000,2)+"亿股":fmtNum(e.sharesWan,0)+"万股"):"—"}</td>
      <td>${e.ratioTotal!=null?e.ratioTotal+"%":(e.est?'<span style="color:var(--gold)">est</span>':"—")}</td>
      <td><b>${fmtMcap(e)}</b>${e.est?'<span style="color:var(--gold);font-size:10px"> 估</span>':""}${e.adtMult!=null?'<br>'+adtBadge(e):""}</td>
      <td>${currencyOf(e)}${fmtNum(e.price,2)}</td>
      <td>${retTxt}</td>
      <td class="spk" style="text-align:left">${sparkSVG(e.spark, e.date, 100, 30)}</td>
      <td class="nt" style="text-align:left"><div class="notecell" title="${(e.note||"").replace(/"/g,"&quot;")}">${e.note||(e.listDate?"上市日 "+e.listDate:"")}${e.source?'<br>来源: '+e.source:""}</div></td>
    </tr>`;
  }).join("");
}

let chart = null, lastChartEvs = [];
function renderChart(evs){
  const el = $("calChart");
  if(!window.echarts || !el) return;
  lastChartEvs = evs || [];
  if(!chart) chart = echarts.init(el);
  const dark = document.documentElement.dataset.theme === "dark";
  const txtCol = dark ? "#9aa4ae" : "#6b7580";
  const axCol = dark ? "#3a424b" : "#e3e6ea";
  const spCol = dark ? "#262c33" : "#eef1f4";
  const days = {};
  lastChartEvs.forEach(e=>{
    if(!days[e.date]) days[e.date] = {a:0,hk:0,us:0,items:[]};
    const v = mcapRmbYi(e)||0;
    days[e.date][e.marketGroup]+=v;
    days[e.date].items.push(e);
  });
  const ds = Object.keys(days).sort();
  const wkEnd = addDaysISO(todayISO(), 7);
  const wkLastIdx = ds.reduce((acc, d, idx) => d <= wkEnd ? idx : acc, -1);
  const wkArea = wkLastIdx >= 0 ? {
    silent: true,
    itemStyle: { color: dark ? "rgba(200,50,43,0.10)" : "rgba(200,50,43,0.055)" },
    label: { show: true, position: "insideTop", fontSize: 10, color: "#c8322b", formatter: "未来7天预警窗" },
    data: [[{ xAxis: ds[0] }, { xAxis: ds[wkLastIdx] }]]
  } : undefined;
  chart.setOption({
    backgroundColor: "transparent",
    tooltip:{
      trigger:"axis", confine:true,
      axisPointer:{type:"shadow", shadowStyle:{color: dark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.03)"}},
      formatter(p){
        if(!p || !p.length) return "";
        const d = p[0].axisValue; const dd = days[d];
        if(!dd) return "";
        const tot = dd.a + dd.hk + dd.us;
        let html = `<div style="min-width:210px"><b>${d}</b> · 合计 <b>${tot.toFixed(1)}亿元</b>（${dd.items.length}笔）<br>`;
        p.forEach(pi=>{ if(pi.value > 0) html += `${pi.marker}${pi.seriesName}: <b>${pi.value.toFixed(1)}亿元</b><br>`; });
        const topItems = dd.items.slice().sort((a,b)=>(mcapRmbYi(b)||0)-(mcapRmbYi(a)||0));
        html += `<div style="margin-top:5px;padding-top:4px;border-top:1px dashed ${dark?"#3a424b":"#e3e6ea"};font-size:11px;color:${txtCol}">`;
        topItems.slice(0,5).forEach(e=>{
          const rStr = e.ratioTotal!=null ? ` 占${e.ratioTotal}%` : "";
          const adtStr = e.adtMult!=null ? ` · ${e.adtMult}×ADT` : "";
          html += `<div>${e.name} <span style="opacity:.75">(${{a:"A",hk:"港",us:"美"}[e.marketGroup]})</span> <b>${fmtMcap(e)}</b>${rStr}${adtStr}</div>`;
        });
        if(dd.items.length>5) html += `<div style="opacity:.7">… 等共 ${dd.items.length} 笔</div>`;
        return html + `</div></div>`;
      }
    },
    legend:{top:0, icon:"roundRect", itemWidth:10, itemHeight:10, textStyle:{fontSize:11, color:txtCol}},
    grid:{left:50,right:14,top:34,bottom:26},
    xAxis:{type:"category", data:ds, axisTick:{alignWithLabel:true}, axisLabel:{fontSize:10, color:txtCol, formatter:v=>v.slice(5)}, axisLine:{lineStyle:{color:axCol}}},
    yAxis:{type:"value", name:"亿元(折RMB)", nameTextStyle:{fontSize:10,color:txtCol}, axisLabel:{fontSize:10,color:txtCol}, splitLine:{lineStyle:{color:spCol, type:"dashed"}}},
    series:[
      {name:"A股", type:"bar", stack:"s", barMaxWidth:20, data:ds.map(d=>+days[d].a.toFixed(2)), itemStyle:{color:"#c8322b", borderRadius:[1,1,0,0]}, markArea: wkArea},
      {name:"港股", type:"bar", stack:"s", barMaxWidth:20, data:ds.map(d=>+days[d].hk.toFixed(2)), itemStyle:{color:"#6c5ce7", borderRadius:[1,1,0,0]}},
      {name:"美股", type:"bar", stack:"s", barMaxWidth:20, data:ds.map(d=>+days[d].us.toFixed(2)), itemStyle:{color:"#2b6cb0", borderRadius:[3,3,0,0]}},
    ]
  }, true);
}
window.addEventListener("resize", ()=>{ if(chart) chart.resize(); });
const _redrawCal = ()=>{ if(chart && lastChartEvs) renderChart(lastChartEvs); };
document.addEventListener("desk-theme-change", _redrawCal);
window.addEventListener("themechange", _redrawCal);

// 点击预警卡片或表格标的，自动跳转并展开顶部个股解禁时间表
document.addEventListener("click", e=>{
  const el = e.target.closest(".sk-jump");
  if(!el) return;
  const code = el.dataset.code, mkt = el.dataset.mkt;
  if(!code) return;
  if(window.LockupStock && typeof window.LockupStock.show === "function"){
    e.preventDefault();
    window.LockupStock.show(code, mkt);
    const sec = document.getElementById("stock");
    if(sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
  }
});

/* ---------- chart ---------- */
/* ---------- interactions ---------- */
$("mktChips").addEventListener("click", e=>{
  const b = e.target.closest(".chip"); if(!b) return;
  [...$("mktChips").children].forEach(x=>x.classList.remove("on")); b.classList.add("on");
  mktFilter = b.dataset.mkt; render();
});
$("catChips").addEventListener("click", e=>{
  const b = e.target.closest(".chip"); if(!b) return;
  [...$("catChips").children].forEach(x=>x.classList.remove("on")); b.classList.add("on");
  catFilter = b.dataset.cat; render();
});
const _pc = $("pastChips");
if(_pc) _pc.addEventListener("click", e=>{
  const b = e.target.closest(".chip"); if(!b) return;
  [..._pc.children].forEach(x=>x.classList.remove("on")); b.classList.add("on");
  pastMkt = b.dataset.mkt; renderPast();
});
document.querySelectorAll("th.sortable").forEach(th=>{
  th.addEventListener("click", ()=>{
    document.querySelectorAll("th.sortable").forEach(x=>x.classList.remove("on"));
    th.classList.add("on");
    if(sortKey===th.dataset.sort){ sortDir*=-1; } else { sortKey=th.dataset.sort; sortDir= th.dataset.sort==="date"?1:-1; }
    render();
  });
});
$("btnUpdate").addEventListener("click", async ()=>{
  const btn = $("btnUpdate");
  btn.disabled = true; btn.textContent = "更新中…";
  await loadData(true);
  btn.textContent = "更新";
  btn.disabled = false;
  const _s = document.querySelector("header .upd-stamp b");
  if (_s) { const d = new Date(), p = n => String(n).padStart(2,"0");
    _s.textContent = d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())+" "+p(d.getHours())+":"+p(d.getMinutes()); }
});

/* ---------- 每天自动重算剩余时间 ---------- */
setInterval(()=>{
  const t = todayISO();
  if(t !== lastRenderDate){ render(); }        // 跨天自动刷新倒计时
  else {
    // 同一天内只更新倒计时徽章(轻量)
    document.querySelectorAll(".cd").forEach(()=>{});
  }
}, 60000);

/* ---------- boot ---------- */
loadData(false);
})();
