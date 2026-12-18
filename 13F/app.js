/* 13F Flow Desk — 机构持仓分析交互 */
(function(){
'use strict';
var D=window.F13_DATA;
if(!D){document.body.insertAdjacentHTML('afterbegin','<div style="padding:30px;color:#c8322b">数据未加载，请刷新页面。</div>');return;}
var UP=window.WB.upColor(),DOWN=window.WB.downColor(),INK='#101418',INK2='#3d4750',INK3='#6b7580',LINE='#e3e6ea',BLUE='#2b5f8a',GOLD='#a9812f';
var Q=D.meta.quarters, LQ=D.meta.latestQ, PQ=D.meta.prevQ;
var FUNDS=D.funds, TICK=D.tickers||{};

/* ---------- helpers ---------- */
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function fmt(x,d){d=d===undefined?1:d; if(x==null||isNaN(x))return '—';
  return Number(x).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});}
function signed(x,d){d=(d===undefined?1:d); if(x==null||isNaN(x))return '—';
  return (x>0?'+':'')+fmt(x,d);}
function cls(x){return x>0?'up':(x<0?'down':'flat');}
function color(x){return x>0?UP:(x<0?DOWN:INK3);}
function qidx(q){return Q.indexOf(q);}
function tickObj(t){return TICK[t]||{name:t,sector:'其他',cn:0};}
function isETF(t){return !!tickObj(t).etf;}
function isCN(t){var o=tickObj(t);return !!(o.cn||o.cnType);}
function cnTag(t){var o=tickObj(t);
  if(o.cnType==='A')return '<span class="tag2 warn">A股</span>';
  if(o.cnType==='HK')return '<span class="tag2 warn">港股</span>';
  if(o.cnType||o.cn)return '<span class="tag2 warn">中概</span>';
  return '';}
function sectorName(s){return s||'其他';}

/* ---------- localStorage star/pin ---------- */
var LS_KEY='hkrd13f.v1';
var state={stars:{},order:[],tab:'all',fundShow:20,stockShow:60,stockSort:'value',stockDir:-1,
  fundSort:'date',chinaSort:'value',sectorTrendMode:'pct'};
try{var sv=JSON.parse(localStorage.getItem(LS_KEY)||'{}');if(sv&&typeof sv==='object')Object.assign(state,sv);}catch(e){}
function save(){try{localStorage.setItem(LS_KEY,JSON.stringify(state));}catch(e){}}
function isStar(id){return !!state.stars[id];}
function toggleStar(id){state.stars[id]=!state.stars[id];if(state.stars[id])state.order.push(id);save();renderFunds();}

/* ---------- derived data ---------- */
// aggregate all funds' latest & prev holdings -> ticker level
var AGG={};
function ensure(t){if(!AGG[t])AGG[t]={t:t,name:tickObj(t).name||t,sector:tickObj(t).sector||'其他',
  cur:{v:0,s:0,n:0},prev:{v:0,s:0,n:0}};return AGG[t];}
FUNDS.forEach(function(f){
  (f.holdings||[]).forEach(function(h){var a=ensure(h.t);a.cur.v+=h.v;a.cur.s+=h.s;a.cur.n++;});
  (f.hprev||[]).forEach(function(h){var a=ensure(h.t);a.prev.v+=h.v;a.prev.s+=h.s;a.prev.n++;});
});
Object.keys(AGG).forEach(function(t){var a=AGG[t];
  a.chgV=a.cur.v-a.prev.v; a.chgPct=a.prev.v>0?a.chgV/a.prev.v*100:(a.cur.v>0?100:0);
  a.chgN=a.cur.n-a.prev.n; a.weight=D.meta.totalValue?a.cur.v/D.meta.totalValue*100:0;
  // 股数变动 × 季末股价 = 纯调仓带来的市值变动（剔除价格涨跌影响）
  a.chgS=a.cur.s-a.prev.s;
  var px=(D.priceQ&&D.priceQ[t])||[]; var p1=px.length?px[px.length-1]:null;
  var implied=a.cur.s>0?a.cur.v/a.cur.s:null; // 13F 申报隐含季末价
  // 价格一致性校验：与 Nasdaq 季末收盘价偏离超 15% 时以申报口径为准，避免错配价格放大市值
  if(implied>0){if(!(p1>0)||implied/p1<0.85||implied/p1>1.15)p1=implied;}
  else p1=implied;
  a.chgSV=(p1>0&&isFinite(p1))?a.chgS*p1:0;});
var STOCKS=Object.keys(AGG).map(function(t){return AGG[t];});

/* fund aggregate metrics */
FUNDS.forEach(function(f){
  f.nav=f.nav||[];
  f.lastNav=f.nav[f.nav.length-1]||0;
  f.prevNav=f.nav[f.nav.length-2]||0;
  f.navChg=f.prevNav?(f.lastNav-f.prevNav)/f.prevNav*100:(f.lastNav?100:0);
  f.value=f.lastNav;
});

/* ---------- KPIs ---------- */
function renderKPIs(){
  var totalCN=STOCKS.filter(function(a){return isCN(a.t);});
  var cnVal=totalCN.reduce(function(s,a){return s+a.cur.v;},0);
  var up=STOCKS.filter(function(a){return a.chgV>0;}).length;
  var dn=STOCKS.filter(function(a){return a.chgV<0;}).length;
  var items=[
    {k:'覆盖基金',v:FUNDS.length+' 家',s:'用户提供 '+FUNDS.filter(function(f){return f.source==='provided';}).length+' · Top '+FUNDS.filter(function(f){return f.source==='top'||f.source==='whalewisdom_top';}).length},
    {k:'最新季度总持仓',v:fmt(D.meta.totalValue/100000000,0)+' 亿$',s:LQ+' · 上季 '+fmt(D.meta.prevTotalValue/100000000,0)+' 亿$'},
    {k:'本季加仓 / 减仓',v:'<span class="up">'+up+'</span> / <span class="down">'+dn+'</span>',s:'个股数量（按市值变动）'},
    {k:'中概股持仓',v:fmt(cnVal/100000000,1)+' 亿$',s:totalCN.length+' 只 · 占比 '+fmt(cnVal/D.meta.totalValue*100,2)+'%'}
  ];
  function setHTML(id,html){var el=document.getElementById(id);if(el)el.innerHTML=html;}
  function setTxt(id,t){var el=document.getElementById(id);if(el)el.textContent=t;}
  var kpiHTML=function(list){return list.map(function(x){
    return '<div class="kpi"><div class="k">'+x.k+'</div><div class="v">'+x.v+'</div><div class="s">'+x.s+'</div></div>';}).join('');};
  setHTML('kpis',kpiHTML(items));
  setTxt('nFunds',FUNDS.length);
  setTxt('hdmeta','13F · '+LQ);
  var sb=document.querySelector('.upd-stamp b');if(sb)sb.textContent=D.meta.generated_at||'—';
  setTxt('genAt',D.meta.generated_at||'—');
  setTxt('dataAt',LQ+'（'+D.meta.qdates[D.meta.qdates.length-1]+'）');
  setTxt('cntAll',FUNDS.length);
  setTxt('cntStar',FUNDS.filter(function(f){return isStar(f.id);}).length);
  // 列表页 KPI
  setHTML('listKpis',kpiHTML([
    {k:'覆盖基金',v:FUNDS.length+' 家',s:'用户提供 '+FUNDS.filter(function(f){return f.source==='provided';}).length+' · Top '+FUNDS.filter(function(f){return f.source==='top'||f.source==='whalewisdom_top';}).length},
    {k:'中国相关股票',v:totalCN.length+' 只',s:'持仓 '+fmt(cnVal/100000000,1)+' 亿$ · 占比 '+fmt(cnVal/D.meta.totalValue*100,2)+'%'},
    {k:'全部持仓股票',v:STOCKS.length+' 只',s:LQ+' · 三个列表均可排序'}
  ]));
}

/* ---------- fund list ---------- */
var fundChart={};
function sortedFunds(){
  var arr=FUNDS.slice();
  var tab=state.tab;
  if(tab==='star')arr=arr.filter(function(f){return isStar(f.id);});
  else if(tab==='provided'||tab==='top')arr=arr.filter(function(f){return tab==='provided'?f.source==='provided':(f.source==='top'||f.source==='whalewisdom_top');});
  if(window._fundQuery){var q=window._fundQuery.toLowerCase();
    arr=arr.filter(function(f){return (f.name+' '+(f.sec||'')+' '+f.tags).toLowerCase().indexOf(q)>=0;});}
  var fs=state.fundSort||'date';
  if(fs!=='date'){
    // 显式排序口径：全局按该口径排序
    function fval(f){
      if(fs==='value')return f.lastNav;
      if(fs==='navchg')return f.navChg;
      if(fs==='holdings')return (f.holdings||[]).length;
      if(fs==='period')return f.period||'';
      if(fs==='top10'){var h=f.holdings||[];var t10=h.slice(0,10).reduce(function(s,x){return s+x.v;},0);return f.lastNav?t10/f.lastNav:0;}
      if(fs==='name')return f.name||'';
      return f.date||'';
    }
    arr.sort(function(a,b){
      var va=fval(a),vb=fval(b);
      if(typeof va==='string')return va.localeCompare(vb);
      return vb-va;
    });
    return arr;
  }
  // 默认：星标 & 自定义顺序置顶，其余按申报更新时间
  var stars=arr.filter(function(f){return isStar(f.id);});
  var rank={};state.order.forEach(function(id,i){rank[id]=i;});
  stars.sort(function(a,b){return (rank[a.id]===undefined?999:rank[a.id])-(rank[b.id]===undefined?999:rank[b.id]);});
  var others=arr.filter(function(f){return !isStar(f.id);});
  others.sort(function(a,b){return (b.date||'').localeCompare(a.date||'');});
  return stars.concat(others);
}
var openFunds={};
function fth(k,label){
  var on=state.fundSort===k;
  return '<th class="s'+(on?' on':'')+'" data-k="'+k+'" title="点击排序">'+label+(on?' ▾':'')+'</th>';
}
function renderFunds(){
  var el=document.getElementById('fundList');
  if(!el)return;
  var arr=sortedFunds();
  var cntStarEl=document.getElementById('cntStar');
  if(cntStarEl)cntStarEl.textContent=FUNDS.filter(function(f){return isStar(f.id);}).length;
  var show=arr.slice(0,state.fundShow);
  var head='<thead><tr><th style="width:36px">★</th>'+fth('name','基金名称')+
    fth('value','持仓市值(亿$)')+fth('period','报告期')+fth('date','更新时间')+
    fth('holdings','持仓数量')+fth('top10','前10仓位%')+'</tr></thead>';
  var html=show.map(function(f){
    var st=isStar(f.id);
    var h=f.holdings||[];
    var top10=h.slice(0,10).reduce(function(s,x){return s+x.v;},0);
    var conc=f.lastNav?top10/f.lastNav*100:0;
    var row='<tr class="fundrow'+(st?' starred':'')+'" data-id="'+f.id+'">'+
      '<td><span class="star'+(st?' on':'')+'" data-star="'+f.id+'" title="星标置顶">'+(st?'★':'☆')+'</span></td>'+
      '<td style="text-align:left"><span class="fn" data-fund="'+f.id+'">'+esc(f.name)+'</span>'+
        '<div class="mut" style="font-size:10.5px">'+esc(f.sec||('CIK '+f.cik))+'</div></td>'+
      '<td>'+fmt(f.lastNav/100000000,1)+'</td>'+
      '<td class="num">'+esc(f.period||'—')+'</td>'+
      '<td class="num">'+esc(f.date||'—')+'</td>'+
      '<td>'+h.length+'</td>'+
      '<td>'+fmt(conc,1)+'%</td></tr>';
    if(openFunds[f.id])row+='<tr class="frow" data-for="'+f.id+'"><td colspan="7">'+fundDetail(f)+'</td></tr>';
    return row;
  }).join('');
  el.innerHTML='<div class="tblwrap"><div class="tw"><table class="tbl" id="fundTable">'+head+'<tbody>'+
    (html||'<tr><td colspan="7" class="empty" style="text-align:center;padding:14px;color:var(--ink3)">没有符合条件的基金</td></tr>')+
    '</tbody></table></div></div>';
  document.getElementById('fundMore').style.display=arr.length>state.fundShow?'inline-block':'none';
  document.getElementById('fundMore').textContent='展开更多（剩余 '+(arr.length-state.fundShow)+' 家）▾';
  // bindings
  el.querySelectorAll('.star').forEach(function(s){
    s.addEventListener('click',function(e){e.stopPropagation();toggleStar(this.getAttribute('data-star'));});
  });
  el.querySelectorAll('tr.fundrow').forEach(function(tr){
    tr.addEventListener('click',function(){
      var id=this.getAttribute('data-id');
      openFunds[id]=!openFunds[id];
      renderFunds();
    });
  });
  el.querySelectorAll('th.s').forEach(function(t){
    t.addEventListener('click',function(){state.fundSort=this.getAttribute('data-k');save();renderFunds();});
  });
  var fsSel=document.getElementById('fundSort');
  if(fsSel&&fsSel.value!==(state.fundSort||'date'))fsSel.value=state.fundSort||'date';
  if(pinMode)initDrag();
  Object.keys(openFunds).forEach(function(id){
    if(openFunds[id])setTimeout(function(){drawNav(id);},40);
  });
}
function fundDetail(f){
  var hs=(f.holdings||[]).slice().sort(function(a,b){return b.v-a.v;});
  var prev={};(f.hprev||[]).forEach(function(x){prev[x.t]=x;});
  var nav=f.lastNav||1;
  var prevNav=(Q.length>=2&&f.nav[Q.length-2])?f.nav[Q.length-2]:nav;
  var s='<div style="padding:12px 16px 16px;background:#fbfcfd">';
  s+='<div class="navwrap"><div class="navchart" id="nav_'+f.id+'"></div><div class="navstats">'+
    '<div class="nbox"><div class="l">最新持仓总市值</div><div class="v">'+fmt(f.lastNav/100000000,2)+' 亿$</div>'+
      '<div class="s">'+LQ+'（SEC 13F 披露）</div></div>'+
    '<div class="nbox"><div class="l">最近季度市值变动</div><div class="v '+cls(f.navChg)+'">'+signed(f.navChg,2)+'%</div>'+
      '<div class="s">'+(Q.length>1?Q[Q.length-2]+' → '+Q[Q.length-1]:'—')+'</div></div>'+
    '<div class="nbox"><div class="l">近 12 季末总持仓(亿$)</div><div class="v" style="font-size:13px">'+
      f.nav.map(function(v){return fmt(v/100000000,1);}).join(' · ')+'</div></div>'+
    '</div></div>';
  s+='<table class="subtab"><thead><tr><th>#</th><th>股票</th><th>市场</th><th>占比%</th><th>Δpp</th><th>持股万股</th><th>Δ万股</th><th>市值(亿$)</th></tr></thead><tbody>';
  if(!hs.length)s+='<tr><td colspan="8" style="text-align:center;color:var(--ink3)">无持仓明细</td></tr>';
  hs.forEach(function(x,i){
    var o=tickObj(x.t);
    var p=prev[x.t];
    var pct=x.v/nav*100;
    var pctP=p&&prevNav?p.v/prevNav*100:null;
    var ds=p?x.s-p.s:null;
    s+='<tr><td>'+(i+1)+'</td><td style="text-align:left"><b>'+esc(o.name||x.t)+'</b> <span class="mut num">'+esc(x.t)+'</span></td>'+
      '<td><span class="mkt '+(o.cn?'CN':'US')+'">'+(o.cn?'中概':'美股')+'</span></td>'+
      '<td>'+fmt(pct,2)+'</td><td>'+(pctP===null?'<span class="up">新进</span>':signed(pct-pctP,2))+'</td>'+
      '<td>'+fmt(x.s/10000,1)+'</td><td>'+(ds===null?'<span class="up">新进</span>':signed(ds/10000,1))+'</td>'+
      '<td>'+fmt(x.v/100000000,2)+'</td></tr>';
  });
  Object.keys(prev).forEach(function(t){
    if(hs.some(function(x){return x.t===t;}))return;
    var o=tickObj(t);
    var p=prev[t];
    var pctP=prevNav?p.v/prevNav*100:0;
    s+='<tr style="opacity:.65"><td>—</td><td style="text-align:left">'+esc(o.name||t)+' <span class="mut num">'+esc(t)+'</span></td>'+
      '<td><span class="mkt '+(o.cn?'CN':'US')+'">'+(o.cn?'中概':'美股')+'</span></td>'+
      '<td>'+fmt(pctP,2)+'</td><td><span class="down">'+signed(-pctP,2)+'</span></td>'+
      '<td>'+fmt(p.s/10000,1)+'</td><td><span class="down">'+signed(-p.s/10000,1)+'</span></td><td>—</td></tr>';
  });
  s+='</tbody></table></div>';
  return s;
}
function drawNav(id){
  var f=FUNDS.filter(function(x){return x.id===id;})[0];if(!f)return;
  var el=document.getElementById('nav_'+id);if(!el)return;
  var ch=echarts.getInstanceByDom(el)||echarts.init(el);
  var vals=f.nav.map(function(v){return +(v/100000000).toFixed(2);});
  ch.setOption({animation:false,grid:{left:48,right:12,top:14,bottom:22},
    tooltip:{trigger:'axis',textStyle:{fontSize:11},formatter:function(p){return Q[p[0].dataIndex]+'<br>持仓 <b>'+fmt(p[0].value,2)+' 亿$</b>';}},
    xAxis:{type:'category',data:Q,axisLabel:{fontSize:9,interval:2,color:INK3},axisLine:{lineStyle:{color:LINE}}},
    yAxis:{type:'value',scale:true,splitLine:{lineStyle:{color:'#f0f2f4'}},axisLabel:{fontSize:9,color:INK3}},
    series:[{type:'line',data:vals,smooth:true,symbol:'circle',symbolSize:4,lineStyle:{color:BLUE,width:2},itemStyle:{color:BLUE},
      areaStyle:{color:'rgba(43,95,138,.08)'}}]});
}

/* pin drag */
var pinMode=false;
function initDrag(){
  var list=document.getElementById('fundList');
  if(!list)return;
  list.querySelectorAll('tr.fundrow.starred').forEach(function(card){
    card.draggable=true;
    card.ondragstart=function(e){e.dataTransfer.setData('text/plain',card.dataset.id);card.classList.add('dragging');};
    card.ondragend=function(){card.classList.remove('dragging');list.querySelectorAll('.dropzone').forEach(function(x){x.classList.remove('dropzone');});};
    card.ondragover=function(e){e.preventDefault();card.classList.add('dropzone');};
    card.ondragleave=function(){card.classList.remove('dropzone');};
    card.ondrop=function(e){
      e.preventDefault();card.classList.remove('dropzone');
      var src=e.dataTransfer.getData('text/plain');if(!src||src===card.dataset.id)return;
      var order=state.order.filter(function(x){return x!==src;});
      var target=card.dataset.id;var ti=order.indexOf(target);
      if(ti<0)order.push(src);else order.splice(ti,0,src);
      state.order=order;save();renderFunds();
    };
  });
}

/* ---------- overview ---------- */
var SECTORS=[];
function renderOverview(){
  // sector aggregation
  var sec={};
  STOCKS.forEach(function(a){var s=a.sector||'其他';if(!sec[s])sec[s]={s:s,cur:0,prev:0,n:0};sec[s].cur+=a.cur.v;sec[s].prev+=a.prev.v;sec[s].n++;});
  SECTORS=Object.keys(sec).map(function(s){var o=sec[s];o.chg=o.cur-o.prev;return o;}).sort(function(a,b){return b.cur-a.cur;});
  // sector bar
  var el=document.getElementById('chartSector');var ch=echarts.init(el);
  var arr=SECTORS.slice().sort(function(a,b){return a.chg-b.chg;});
  ch.setOption({animation:false,grid:{left:8,right:56,top:12,bottom:24,containLabel:true},
    tooltip:{trigger:'axis',axisPointer:{type:'shadow'},textStyle:{fontSize:11},formatter:function(p){
      var o=arr[p[0].dataIndex];return o.s+'<br>本季 '+fmt(o.cur/100000000,1)+' 亿$<br>变动 <b>'+signed(o.chg/100000000,1)+' 亿$</b>';}},
    xAxis:{type:'value',axisLabel:{fontSize:10,color:INK3,formatter:function(v){return fmt(v/100000000,0);}},splitLine:{lineStyle:{color:'#f0f2f4'}}},
    yAxis:{type:'category',data:arr.map(function(o){return o.s;}),axisLabel:{fontSize:10.5,color:INK2,width:150,overflow:'truncate'},axisLine:{lineStyle:{color:LINE}}},
    series:[{type:'bar',data:arr.map(function(o){return {value:o.chg,itemStyle:{color:color(o.chg)}};}),barWidth:'58%',
      label:{show:true,position:'right',fontSize:10,formatter:function(p){return signed(p.value/100000000,1);},color:function(p){return color(p.value);}}}]});
  // pie
  var pe=document.getElementById('chartPie');var pc=echarts.init(pe);
  var pie=SECTORS.slice(0,10).map(function(o){return {name:o.s,value:+(o.cur/100000000).toFixed(2)};});
  pc.setOption({animation:false,tooltip:{trigger:'item',textStyle:{fontSize:11},formatter:function(p){return p.name+'<br>'+fmt(p.value,1)+' 亿$ ('+p.percent+'%)';}},
    legend:{orient:'vertical',right:0,top:'center',textStyle:{fontSize:10.5},itemWidth:10,itemHeight:10},
    series:[{type:'pie',radius:['42%','72%'],center:['34%','50%'],data:pie,label:{show:false},
      itemStyle:{borderColor:'#fff',borderWidth:2}}]});

  // sector attribution: value change = share (net trading) effect + price effect
  renderSectorAttr();
  // add / trim tables (expandable: top-20 funds by abs value change)
  function fundDetailRows(t){
    var list=FUNDS.map(function(f){
      var c=(f.holdings||[]).filter(function(h){return h.t===t;})[0];
      var p=(f.hprev||[]).filter(function(h){return h.t===t;})[0];
      if(!c&&!p)return null;
      var chg=(c?c.v:0)-(p?p.v:0), chgS=(c?c.s:0)-(p?p.s:0);
      return {name:f.name,date:f.date,cur:c?c.v:0,chg:chg,chgS:chgS,act:!p?'新建仓':(!c?'清仓':(chgS>0?'加仓':(chgS<0?'减仓':'不变')))};
    }).filter(Boolean);
    list.sort(function(a,b){return Math.abs(b.chgS)-Math.abs(a.chgS);});
    list=list.slice(0,20);
    if(!list.length)return '<div class="empty" style="padding:10px">无基金持仓明细</div>';
    return '<div class="topdetail-box"><div class="tdtitle">持股变动绝对值最大的前 20 只基金 · '+esc(t)+'</div>'+
      '<table class="tbl tdtable"><thead><tr><th>基金</th><th>日期</th><th>操作</th><th>市值(亿$)</th><th>市值变动(亿$)</th><th>持股变动(万股)</th></tr></thead><tbody>'+
      list.map(function(x){
        return '<tr><td class="nm" title="'+esc(x.name)+'">'+esc(x.name)+'</td><td class="num">'+esc(x.date)+'</td>'+
          '<td class="'+cls(x.chgS)+'">'+x.act+'</td>'+
          '<td>'+fmt(x.cur/100000000,2)+'</td><td class="'+cls(x.chg)+'">'+fmt(x.chg/100000000,2)+'</td>'+
          '<td class="'+cls(x.chgS)+'">'+fmt(x.chgS/10000,1)+'</td></tr>';}).join('')+'</tbody></table></div>';
  }
  function fillTable(id,rows){
    var tb=document.querySelector('#'+id+' tbody');
    tb.innerHTML=rows.map(function(a,i){
      return '<tr class="toprow" data-t="'+esc(a.t)+'"><td class="num">'+(i+1)+'</td>'+
        '<td class="nm" title="'+esc(a.name)+'">'+esc(a.name)+cnTag(a.t)+'</td><td class="tk">'+esc(a.t)+'</td>'+
        '<td>'+fmt(a.cur.v/100000000,2)+'</td>'+
        '<td class="'+cls(a.chgSV)+'">'+signed(a.chgSV/100000000,2)+'</td><td>'+a.cur.n+' <span class="chev">▶</span></td></tr>'+
        '<tr class="topdetail" style="display:none"><td colspan="6"></td></tr>';}).join('');
    tb.querySelectorAll('tr.toprow').forEach(function(tr){
      tr.addEventListener('click',function(){
        var detail=this.nextElementSibling;
        var open=this.classList.toggle('open');
        detail.style.display=open?'':'none';
        if(open&&!detail.firstElementChild.innerHTML)detail.firstElementChild.innerHTML=fundDetailRows(this.dataset.t);
      });
    });
  }
  var exETF=STOCKS.filter(function(a){return !isETF(a.t);});
  fillTable('addTable',exETF.slice().sort(function(a,b){return b.chgSV-a.chgSV;}).slice(0,30));
  fillTable('trimTable',exETF.slice().sort(function(a,b){return a.chgSV-b.chgSV;}).slice(0,30));
  // narrative
  var adds=SECTORS.filter(function(o){return o.chg>0;}).sort(function(a,b){return b.chg-a.chg;});
  var trims=SECTORS.filter(function(o){return o.chg<0;}).sort(function(a,b){return a.chg-b.chg;});
  var topAdd=exETF.slice().sort(function(a,b){return b.chgSV-a.chgSV;}).slice(0,5);
  var topTrim=exETF.slice().sort(function(a,b){return a.chgSV-b.chgSV;}).slice(0,5);
  var txt='<p>本季度（<b>'+LQ+'</b>）全部 '+FUNDS.length+' 家基金合计持仓 <b>'+fmt(D.meta.totalValue/100000000,0)+' 亿美元</b>，'+
    '上季度为 '+fmt(D.meta.prevTotalValue/100000000,0)+' 亿美元，整体'+(D.meta.totalValue>=D.meta.prevTotalValue?'<b class="up">增加</b>':'<b class="down">减少</b>')+' '+
    fmt(Math.abs(D.meta.totalValue-D.meta.prevTotalValue)/100000000,0)+' 亿美元。</p>';
  txt+='<p>行业层面，加仓最明显的是 <b>'+adds.slice(0,3).map(function(o){return o.s+'（+'+fmt(o.chg/100000000,1)+'亿$）';}).join('、')+
    '</b>；减仓主要集中在 <b>'+trims.slice(0,3).map(function(o){return o.s+'（'+fmt(o.chg/100000000,1)+'亿$）';}).join('、')+'</b>。</p>';
  txt+='<p>个股层面，按持股数变动 × 季末股价折算，主流基金净加仓 <b>'+topAdd.map(function(a){return (a.name||a.t)+'（+'+fmt(a.chgSV/100000000,2)+'亿$）';}).join('、')+
    '</b>，净减仓 <b>'+topTrim.map(function(a){return (a.name||a.t)+'（'+fmt(a.chgSV/100000000,2)+'亿$）';}).join('、')+'</b>。</p>';
  var B=(D.analytics&&D.analytics.buys20)||[];
  if(B.length){
    var avgQ=B.reduce(function(s,x){return s+x.perfQ;},0)/B.length;
    var avgS=B.reduce(function(s,x){return s+x.perfSince;},0)/B.length;
    txt+='<p>按占上市公司总股本比例看，最近一季基金加仓最集中的是 <b>'+B.slice(0,5).map(function(x){
      return (tickObj(x.t).name||x.t)+'（'+fmt(x.ratio,2)+'%）';}).join('、')+
      '</b>；这 20 只股票上一季平均'+(avgQ>=0?'上涨':'下跌')+' <b class="'+cls(avgQ)+'">'+fmt(Math.abs(avgQ),1)+'%</b>，'+
      '季末至今平均'+(avgS>=0?'上涨':'下跌')+' <b class="'+cls(avgS)+'">'+fmt(Math.abs(avgS),1)+'%</b>。</p>';
  }
  txt+='<p class="mut">提示：13F 仅披露美股多头持仓且有 45 天申报滞后；行业口径的总市值变动含价格影响，个股加/减仓榜为持股数变动 × 季末股价，已剔除价格涨跌本身的影响，不等同于主动交易意图。</p>';
  var ot=document.getElementById('overviewText');if(ot)ot.innerHTML=txt;
  renderSectorTrend();
  renderAnalytics();
}
/* ---------- 行业变动归因：增持效应 vs 价格效应 ---------- */
var attrMode='abs';
function renderSectorAttr(){
  var el=document.getElementById('chartSectorAttr');if(!el)return;
  var junkSet={};(D.meta.junk||[]).forEach(function(t){junkSet[t]=1;});
  var PQ_=D.priceQ||{},AT={};
  STOCKS.forEach(function(a){
    if(junkSet[a.t])return;
    var px=PQ_[a.t]||[],P0=px[px.length-2],P1=px[px.length-1];
    if(P0==null||P1==null)return;
    var pE=a.prev.v>0?a.prev.v*(P1/P0-1):0;
    var sE=a.chgV-pE;
    var s=a.sector||'其他';
    var o=AT[s]||(AT[s]={s:s,dv:0,pE:0,sE:0,n:0});
    o.dv+=a.chgV;o.pE+=pE;o.sE+=sE;o.n++;
  });
  var arr=Object.keys(AT).map(function(k){return AT[k];}).sort(function(a,b){return Math.abs(b.dv)-Math.abs(a.dv);});
  var ch=echarts.getInstanceByDom(el)||echarts.init(el);
  function draw(){
    var S1=arr.map(function(o){return +(o.sE/100000000).toFixed(2);});
    var P1=arr.map(function(o){return +(o.pE/100000000).toFixed(2);});
    if(attrMode==='pct'){
      S1=arr.map(function(o){return o.dv?+(o.sE/Math.abs(o.dv)*100).toFixed(1):0;});
      P1=arr.map(function(o){return o.dv?+(o.pE/Math.abs(o.dv)*100).toFixed(1):0;});
    }
    ch.setOption({animation:false,
      tooltip:{trigger:'axis',axisPointer:{type:'shadow'},textStyle:{fontSize:11},formatter:function(ps){
        var o=arr[ps[0].dataIndex];
        var lines=[o.s+'（'+o.n+' 只标的）','市值变动 <b>'+signed(o.dv/100000000,1)+' 亿$</b>'];
        ps.forEach(function(p){lines.push(p.seriesName+' <b>'+signed(p.value,1)+(attrMode==='pct'?'%':' 亿$')+'</b>');});
        return lines.join('<br>');}},
      legend:{top:0,textStyle:{fontSize:11}},grid:{left:8,right:44,top:30,bottom:22,containLabel:true},
      xAxis:{type:'value',axisLabel:{fontSize:10,color:INK3},splitLine:{lineStyle:{color:'#f0f2f4'}}},
      yAxis:{type:'category',data:arr.map(function(o){return o.s;}),axisLabel:{fontSize:11,color:INK2,width:150,overflow:'truncate'},axisLine:{lineStyle:{color:LINE}}},
      series:[
        {name:'增持效应',type:'bar',stack:'a',data:S1,itemStyle:{color:'#2b5f8a'},barWidth:'55%'},
        {name:'价格效应',type:'bar',stack:'a',data:P1,itemStyle:{color:'#e8973a'}}
      ]},true);
  }
  draw();
  var seg=document.getElementById('attrMode');
  if(seg&&!seg._bound){
    seg._bound=1;
    seg.addEventListener('click',function(e){
      var b=e.target.closest('button');if(!b)return;
      attrMode=b.dataset.m;
      this.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b);});
      draw();
    });
  }
  window.addEventListener('resize',function(){ch.resize();});
}
/* ---------- 分析模块：调仓最准基金 / 高比例加建仓 ---------- */
function skillDetail(id,an){
  var f=FUNDS.filter(function(x){return x.id===id;})[0];
  if(!f)return '<div class="empty" style="padding:10px">无基金明细</div>';
  var out='';
  // 逐季分解：持仓表现 / 调仓收益 / 综合（含时间衰减权重）
  if(an&&an.perq&&an.perq.length){
    out+='<div class="skilldetail-box"><div class="tdtitle">逐季分解（验证季度 · 衰减权重 w · 持仓表现 h / 调仓收益 t / 综合）· '+esc(f.name)+'</div>'+
      '<div style="display:flex;flex-wrap:wrap;gap:5px;margin:4px 0 10px">'+
      an.perq.map(function(q){
        return '<span style="display:inline-block;border:1px solid var(--line2);border-radius:6px;padding:3px 7px;font-size:10.5px;white-space:nowrap;background:'+(q.now?'#fff7ed':'#fff')+'">'+
          '<span class="mut">'+esc(q.q)+'</span> <span class="mut">w'+q.w+'</span> '+
          '<span class="'+cls(q.h)+'">h '+signed(q.h,1)+'%</span> '+
          '<span class="'+cls(q.t)+'">t '+signed(q.t,1)+'%</span> '+
          '<b class="'+cls(q.c)+'">'+signed(q.c,1)+'%</b></span>';
      }).join('')+'</div></div>';
  }
  var prev={};(f.hprev||[]).forEach(function(h){prev[h.t]=h;});
  var ops=(f.holdings||[]).map(function(h){
    var p=prev[h.t],ds=h.s-(p?p.s:0),dv=h.v-(p?p.v:0);
    return {t:h.t,v:h.v,ds:ds,dv:dv};
  }).filter(function(x){return x.ds!==0;}).sort(function(a,b){return Math.abs(b.dv)-Math.abs(a.dv);}).slice(0,20);
  if(!ops.length)return out+'<div class="empty" style="padding:10px">最新季度无变动</div>';
  return out+'<div class="skilldetail-box"><div class="tdtitle">最新操作（市值变动绝对值前 20）· '+esc(f.name)+' · '+LQ+'</div>'+
    '<table class="tbl tdtable"><thead><tr><th>股票</th><th>代码</th><th>市值(亿$)</th><th>市值变动(亿$)</th><th>持股变动(万股)</th></tr></thead><tbody>'+
    ops.map(function(x){
      var o=tickObj(x.t);
      return '<tr><td class="nm" title="'+esc(o.name||x.t)+'">'+esc(o.name||x.t)+'</td><td class="tk">'+esc(x.t)+'</td>'+
        '<td>'+fmt(x.v/100000000,2)+'</td><td class="'+cls(x.dv)+'">'+fmt(x.dv/100000000,2)+'</td>'+
        '<td class="'+cls(x.ds)+'">'+fmt(x.ds/10000,1)+'</td></tr>';}).join('')+'</tbody></table></div>';
}
function renderAnalytics(){
  var A=D.analytics||{},f20=A.funds20||[],b20=A.buys20||[],s20=A.sells20||[];
  var NON_FUND_13F = {'NVIDIA CORP':1,'ALPHABET INC':1,'MICROSOFT CORP':1,'APPLE INC':1,'AMAZON COM INC':1,'META PLATFORMS INC':1,'INTEL CORP':1,'ARM HOLDINGS':1,'QUALCOMM INC':1,'SOFTBANK GROUP CORP':1};
  if (A && A.funds) {
    A.funds = A.funds.filter(function(x){
      var nm = String(x.name || '').toUpperCase().trim();
      for (var k in NON_FUND_13F) { if (nm.indexOf(k) === 0) return false; }
      return true;
    }).map(function(x, i){ return Object.assign({}, x, { rank: i + 1 }); });
  }
  var ftb=document.querySelector('#skillTable tbody');
  if(ftb){
    var A_BY_ID={};(A.funds20||[]).forEach(function(x){A_BY_ID[x.id]=x;});
    ftb.innerHTML=f20.map(function(x){
      return '<tr class="skillrow" data-id="'+esc(x.id)+'"><td class="num">'+x.rank+'</td>'+
        '<td class="nm">'+esc(x.name)+'<span class="chev">▶</span></td>'+
        '<td class="'+cls(x.holdRet)+'">'+signed(x.holdRet*100,1)+'%</td>'+
        '<td class="'+cls(x.tradeRet)+'">'+signed(x.tradeRet*100,1)+'%</td>'+
        '<td class="'+cls(x.ret)+'"><b>'+signed(x.ret*100,1)+'%</b></td>'+
        '<td>'+fmt(x.gross/100000000,0)+'</td><td>'+x.nq+'</td><td>'+x.nops+'</td></tr>'+
        '<tr class="skilldetail" style="display:none"><td colspan="8"></td></tr>';
    }).join('')||'<tr><td colspan="8" class="empty">暂无数据</td></tr>';
    ftb.querySelectorAll('tr.skillrow').forEach(function(tr){
      tr.addEventListener('click',function(){
        var detail=this.nextElementSibling,open=this.classList.toggle('open');
        detail.style.display=open?'':'none';
        if(open&&!detail.firstElementChild.innerHTML)detail.firstElementChild.innerHTML=skillDetail(this.dataset.id,A_BY_ID[this.dataset.id]);
      });
    });
  }
  function fillRatio(tbody,rows){
    if(!tbody)return;
    tbody.innerHTML=rows.filter(function(x){return !isETF(x.t);}).map(function(x){
      var o=tickObj(x.t);
      var shAdd=x.addShares;
      if(shAdd==null){var px=(D.priceQ&&D.priceQ[x.t])||[];var p1=px[px.length-1];shAdd=(p1>0&&x.buy!=null)?x.buy/p1:null;}
      return '<tr><td class="num">'+x.rank+'</td>'+
        '<td class="nm" title="'+esc(o.name||x.t)+'">'+esc(o.name||x.t)+cnTag(x.t)+'</td>'+
        '<td class="tk">'+esc(x.t)+'</td><td>'+fmt(shAdd==null?null:Math.abs(shAdd)/10000,1)+'</td>'+
        '<td>'+fmt(x.ratio,2)+'%</td>'+
        '<td class="'+cls(x.perfQ)+'">'+signed(x.perfQ,1)+'%</td>'+
        '<td class="'+cls(x.perfSince)+'">'+signed(x.perfSince,1)+'%</td></tr>';
    }).join('')||'<tr><td colspan="7" class="empty">暂无数据</td></tr>';
  }
  fillRatio(document.querySelector('#buyRatioTable tbody'),b20);
  fillRatio(document.querySelector('#sellRatioTable tbody'),s20);
  var asof=document.getElementById('skillAsOf');
  if(asof)asof.textContent=A.priceDate?('行情截至 '+A.priceDate):'';
  document.querySelectorAll('.q-latest').forEach(function(el){el.textContent=A.lastQ||LQ;});
}
/* GICS 一级行业 12 季度配置趋势折线图 */
var TREND_PAL=['#c8322b','#2b5f8a','#a9812f','#1f8a5f','#5b4a8a','#2f7d7a','#d4703a','#6b7580','#b0497a','#3a7d9e','#8a7b3a','#7a5b3a'];
var trendChart=null;
function renderSectorTrend(){
  var el=document.getElementById('chartSectorTrend');if(!el)return;
  var H=D.sectorHistory||{};
  var names=Object.keys(H).sort(function(a,b){return (H[b][Q.length-1]||0)-(H[a][Q.length-1]||0);});
  if(!names.length){el.innerHTML='<div class="empty">暂无行业历史数据</div>';return;}
  var mode=state.sectorTrendMode||'pct';
  var isPct=mode==='pct';
  var series=names.map(function(s,i){
    var arr=H[s]||[];
    var data=Q.map(function(q,j){
      var v=arr[j]||0;
      return isPct?(D.meta.qTotal&&D.meta.qTotal[j]?+(v/D.meta.qTotal[j]*100).toFixed(2):0):+(v/100000000).toFixed(1);
    });
    var col=TREND_PAL[i%TREND_PAL.length];
    return {name:s,type:'line',data:data,smooth:true,symbol:'circle',symbolSize:4,showSymbol:false,
      lineStyle:{color:col,width:1.8},itemStyle:{color:col},emphasis:{focus:'series'}};
  });
  if(trendChart&&trendChart.getDom()!==el){trendChart.dispose();trendChart=null;}
  if(!trendChart)trendChart=echarts.init(el);
  trendChart.setOption({
    animation:false,color:TREND_PAL,
    tooltip:{trigger:'axis',textStyle:{fontSize:11},formatter:function(ps){
      var out=ps[0].axisValue+'<br>';
      ps.forEach(function(p){out+=p.marker+' '+p.seriesName+' <b>'+fmt(p.value,isPct?2:1)+(isPct?'%':' 亿$')+'</b><br>';});
      return out;}},
    legend:{type:'scroll',bottom:0,itemWidth:12,itemHeight:8,textStyle:{fontSize:10.5,color:INK2},pageTextStyle:{fontSize:10,color:INK3}},
    grid:{left:58,right:20,top:20,bottom:56},
    xAxis:{type:'category',boundaryGap:false,data:Q,axisLabel:{fontSize:10.5,color:INK3},axisLine:{lineStyle:{color:LINE}}},
    yAxis:{type:'value',name:isPct?'占全部持仓 %':'持仓市值 亿$',nameTextStyle:{fontSize:10,color:INK3},
      axisLabel:{fontSize:10,color:INK3},splitLine:{lineStyle:{color:'#f0f2f4'}}},
    series:series
  },true);
}
/* ---------- master stock table ---------- */
function renderStocks(){
  var secs={};STOCKS.forEach(function(a){secs[a.sector]=1;});
  var sel=document.getElementById('sectorFilter');
  sel.innerHTML='<option value="">全部行业</option>'+Object.keys(secs).sort().map(function(s){return '<option value="'+esc(s)+'">'+esc(s)+'</option>';}).join('');
  sel.onchange=function(){state.stockShow=60;renderStockRows();};
  document.getElementById('countryFilter').onchange=function(){state.stockShow=60;renderStockRows();};
  document.getElementById('stockSearch').oninput=function(){window._stockQuery=this.value.trim().toLowerCase();state.stockShow=60;renderStockRows();};
  document.querySelectorAll('#masterTable th').forEach(function(th){
    th.onclick=function(){var k=this.dataset.k;if(!k)return;
      if(state.stockSort===k)state.stockDir*=-1;else{state.stockSort=k;state.stockDir=-1;}
      document.querySelectorAll('#masterTable th').forEach(function(x){x.classList.remove('sorted');});
      this.classList.add('sorted');renderStockRows();};
  });
  renderStockRows();
}
function renderStockRows(){
  var q=window._stockQuery||'',sf=document.getElementById('sectorFilter').value,cf=document.getElementById('countryFilter').value;
  var arr=STOCKS.filter(function(a){
    if(q&&(a.t+' '+(a.name||'')).toLowerCase().indexOf(q)<0)return false;
    if(sf&&a.sector!==sf)return false;
    if(cf==='china'&&!isCN(a.t))return false;
    return true;});
  var k=state.stockSort,dir=state.stockDir;
  arr.sort(function(a,b){
    var va=k==='chgPct'?a.chgPct:(k==='chgValue'?a.chgV:(k==='chgFunds'?a.chgN:(k==='weight'?a.weight:(k==='name'?a.name:(k==='sector'?a.sector:(k==='ticker'?a.t:a[k==='value'?'cur':k]))))));
    var vb=k==='chgPct'?b.chgPct:(k==='chgValue'?b.chgV:(k==='chgFunds'?b.chgN:(k==='weight'?b.weight:(k==='name'?b.name:(k==='sector'?b.sector:(k==='ticker'?b.t:b[k==='value'?'cur':k]))))));
    if(k==='cur'||k==='shares'||k==='value'){va=a.cur[k==='shares'?'s':'v'];vb=b.cur[k==='shares'?'s':'v'];}
    if(typeof va==='string')return va.localeCompare(vb)*dir;
    return (va-vb)*dir;});
  document.getElementById('stockCount').textContent='共 '+arr.length+' 只股票';
  var show=arr.slice(0,state.stockShow);
  document.querySelector('#masterTable tbody').innerHTML=show.map(function(a){
    return '<tr><td class="nm">'+esc(a.name||a.t)+cnTag(a.t)+'</td><td class="tk">'+esc(a.t)+'</td>'+
      '<td>'+esc(a.sector)+'</td><td>'+fmt(a.cur.v/100000000,2)+'</td><td>'+fmt(a.cur.s/10000,1)+'</td>'+
      '<td>'+a.cur.n+'</td><td>'+fmt(a.weight,2)+'%</td>'+
      '<td class="'+cls(a.chgV)+'">'+signed(a.chgV/100000000,2)+'</td>'+
      '<td class="'+cls(a.chgPct)+'">'+signed(a.chgPct,1)+'%</td>'+
      '<td class="'+cls(a.chgN)+'">'+signed(a.chgN,0)+'</td></tr>';}).join('')||'<tr><td colspan="10" class="empty">无结果</td></tr>';
  document.getElementById('stockMore').style.display=arr.length>state.stockShow?'inline-block':'none';
  document.getElementById('stockMore').textContent='显示更多（剩余 '+(arr.length-state.stockShow)+' 只）▾';
}

/* ---------- ticker search ---------- */
var searchChart=null;
function doSearch(t){
  t=(t||'').trim().toUpperCase().replace(/\//g,'.');if(!t)return;
  var st=document.getElementById('tickerStatus');
  var a=AGG[t];
  if(!a){var alt=t.replace(/-/g,'.');if(alt!==t&&AGG[alt]){t=alt;a=AGG[alt];}}
  if(!a){var sug=Object.keys(AGG).filter(function(k){return k.indexOf(t)===0;}).sort(function(x,y){
    return (AGG[y].cur?AGG[y].cur.v:0)-(AGG[x].cur?AGG[x].cur.v:0);}).slice(0,5);
    if(sug.length){st.innerHTML='<span class="mut">未找到 '+esc(t)+'，相近代码：'+sug.map(function(k){return '<a href="javascript:void(0)" onclick="window.__f13search(\''+k+'\')">'+esc(k)+'</a>';}).join(' · ')+'</span>';}
    else{st.innerHTML='<span class="down">未找到 '+esc(t)+' 的 13F 持仓</span>';}
    document.getElementById('searchResult').innerHTML='';return;}
  st.innerHTML='找到 <b>'+esc(t)+'</b> · '+esc(a.name||tickObj(t).name||'');
  var o=tickObj(t);
  var q=D.stockQ[t]||[];
  var px=D.priceQ[t]||[];
  var fundList=FUNDS.map(function(f){
    var c=(f.holdings||[]).filter(function(h){return h.t===t;})[0];
    var p=(f.hprev||[]).filter(function(h){return h.t===t;})[0];
    if(!c&&!p)return null;
    var chg=(c?c.v:0)-(p?p.v:0), chgS=(c?c.s:0)-(p?p.s:0);
    return {name:f.name,date:f.date,source:f.source,c:c,p:p,chg:chg,chgS:chgS,nav:f.lastNav,
      act:!p?'新建仓':(!c?'清仓':(chgS>0?'加仓':(chgS<0?'减仓':'不变')))};
  }).filter(Boolean).sort(function(x,y){return Math.abs(y.chgS)-Math.abs(x.chgS);});
  var kpi=[
    {l:'最新持仓市值',v:fmt(a.cur.v/100000000,2)+' 亿$',c:''},
    {l:'季度市值变动',v:signed(a.chgV/100000000,2)+' 亿$',c:cls(a.chgV)},
    {l:'持股数变动',v:signed((a.cur.s-a.prev.s)/10000,1)+' 万股',c:cls(a.cur.s-a.prev.s)},
    {l:'持仓基金数',v:a.cur.n+' 家 ('+signed(a.chgN,0)+')',c:cls(a.chgN)}
  ];
  var html='<div class="sr-head"><span class="t">'+esc(t)+'</span><span class="n">'+esc(a.name||'')+' · '+esc(o.sector||'其他')+cnTag(t)+'</span></div>';
  html+='<div class="sr-kpis">'+kpi.map(function(x){return '<div class="sr-kpi"><div class="l">'+x.l+'</div><div class="v '+x.c+'">'+x.v+'</div></div>';}).join('')+'</div>';
  html+='<div id="srChart" class="sr-chart"></div>';
  html+='<p class="ptitle">持仓基金明细（'+fundList.length+' 家 · 含建仓/退出）· 按持股变动绝对值排序</p>';
  html+='<div class="tw" style="max-height:420px;overflow:auto"><table class="tbl"><thead><tr><th>基金</th><th>日期</th><th>操作</th><th>持股数(万股)</th><th>市值(亿$)</th><th>占基金比</th><th>市值变动(亿$)</th><th>持股变动(万股)</th></tr></thead><tbody>'+
    fundList.map(function(x){
      var w=(x.c&&x.nav)?x.c.v/x.nav*100:0;
      return '<tr><td class="nm">'+esc(x.name)+'</td><td class="num">'+esc(x.date)+'</td>'+
        '<td class="'+cls(x.chgS)+'">'+x.act+'</td>'+
        '<td>'+(x.c?fmt(x.c.s/10000,1):'—')+'</td><td>'+(x.c?fmt(x.c.v/100000000,2):'—')+'</td><td>'+(x.c?fmt(w,2)+'%':'—')+'</td>'+
        '<td class="'+cls(x.chg)+'">'+fmt(x.chg/100000000,2)+'</td><td class="'+cls(x.chgS)+'">'+fmt(x.chgS/10000,1)+'</td></tr>';}).join('')+'</tbody></table></div>';
  document.getElementById('searchResult').innerHTML=html;
  setTimeout(function(){
    var el=document.getElementById('srChart');if(!el)return;
    if(searchChart){searchChart.dispose();searchChart=null;}
    searchChart=echarts.init(el);
    var series=[{name:'合计持股数(万股)',type:'bar',data:q.map(function(v){return +(v/10000).toFixed(1);}),
      itemStyle:{color:'rgba(43,95,138,.75)'},yAxisIndex:0}];
    if(px&&px.length){
      series.push({name:'季度末股价($)',type:'line',data:px,yAxisIndex:1,smooth:true,
        lineStyle:{color:UP,width:2},itemStyle:{color:UP},symbolSize:5});
    }
    searchChart.setOption({animation:false,
      tooltip:{trigger:'axis',textStyle:{fontSize:11}},
      legend:{data:series.map(function(s){return s.name;}),top:0,textStyle:{fontSize:11}},
      grid:{left:56,right:62,top:36,bottom:30},
      xAxis:{type:'category',data:Q,axisLabel:{fontSize:10,color:INK3}},
      yAxis:[{type:'value',name:'万股',nameTextStyle:{fontSize:10,color:INK3},axisLabel:{fontSize:10,color:INK3},splitLine:{lineStyle:{color:'#f0f2f4'}}},
        {type:'value',name:'股价$',nameTextStyle:{fontSize:10,color:INK3},axisLabel:{fontSize:10,color:UP},splitLine:{show:false}}],
      series:series});
  },40);
}

/* ---------- china ---------- */
function renderChina(){
  var cn=STOCKS.filter(function(a){return isCN(a.t);});
  var cs=state.chinaSort||'value';
  cn.sort(function(a,b){
    var va,vb;
    if(cs==='chgV'){va=a.chgV;vb=b.chgV;}
    else if(cs==='chgS'){va=a.cur.s-a.prev.s;vb=b.cur.s-b.prev.s;}
    else if(cs==='funds'){va=a.cur.n;vb=b.cur.n;}
    else if(cs==='name'){va=a.name||a.t;vb=b.name||b.t;}
    else if(cs==='ticker'){va=a.t;vb=b.t;}
    else{va=a.cur.v;vb=b.cur.v;}
    if(typeof va==='string')return va.localeCompare(vb);
    return vb-va;
  });
  var cc=document.getElementById('chinaCount');
  if(cc)cc.textContent='共 '+cn.length+' 只中国相关股票（A股 / 港股 / 中概股 ADR）';
  if(!cn.length){document.getElementById('chinaList').innerHTML='<div class="empty">暂无中国相关持仓</div>';return;}
  document.getElementById('chinaList').innerHTML=cn.map(function(a,i){
    var o=tickObj(a.t);var typ=o.cnType||(o.cn?'CHN':'');
    var tag=typ==='A'?'A股':(typ==='HK'?'港股':'中概ADR');
    return '<div class="china-item" data-t="'+esc(a.t)+'">'+
      '<div class="china-head"><span class="tag2 warn">'+tag+'</span>'+
        '<span class="china-name">'+esc(a.name||a.t)+' <span class="tk">'+esc(a.t)+'</span></span>'+
        '<span class="fund-meta"><span>持仓 '+fmt(a.cur.v/100000000,2)+' 亿$</span>'+
        '<span class="fund-chg '+cls(a.chgV)+'">'+signed(a.chgV/100000000,2)+' 亿$</span>'+
        '<span>'+a.cur.n+' 家基金</span></span><span class="fund-chev">▼</span></div>'+
      '<div class="china-body"><div id="cnDetail_'+i+'"></div></div></div>';
  }).join('');
  var items=document.querySelectorAll('#chinaList .china-item');
  items.forEach(function(item){
    item.querySelector('.china-head').addEventListener('click',function(){
      item.classList.toggle('open');
      if(item.classList.contains('open')){
        var t=item.dataset.t;
        var html='<table class="tbl"><thead><tr><th>基金</th><th>日期</th><th>持股数(万股)</th><th>市值(亿$)</th><th>市值变动(亿$)</th><th>操作</th></tr></thead><tbody>';
        FUNDS.forEach(function(f){
          var c=(f.holdings||[]).filter(function(h){return h.t===t;})[0];
          var p=(f.hprev||[]).filter(function(h){return h.t===t;})[0];
          if(!c&&!p)return;
          var chg=(c?c.v:0)-(p?p.v:0);
          var act=!p?'新建仓':(!c?'清仓':(chg>0?'加仓':(chg<0?'减仓':'不变')));
          html+='<tr><td class="nm">'+esc(f.name)+'</td><td class="num">'+esc(f.date)+'</td>'+
            '<td>'+fmt((c?c.s:0)/10000,1)+'</td><td>'+fmt((c?c.v:0)/100000000,2)+'</td>'+
            '<td class="'+cls(chg)+'">'+fmt(chg/100000000,2)+'</td><td class="'+cls(chg)+'">'+act+'</td></tr>';
        });
        html+='</tbody></table>';
        item.querySelector('.china-body').innerHTML=html;
      }
    });
  });
}

/* ---------- update button ---------- */
function bindUpdate(){
  var ud=document.getElementById('hdUpd');if(!ud)return;
  ud.addEventListener('click',function(){
    if(ud.disabled)return;
    ud.disabled=true;ud.textContent='检查中…';
    var prevGen='';
    try{prevGen=localStorage.getItem('wb_report_gen_13f')||'';}catch(e){}
    WBUpdate.checkSEC(FUNDS,function(res){
      ud.disabled=false;ud.textContent='更新';
      var ups=res.updated||[];
      var starred=ups.filter(function(x){return isStar(x.id);});
      var others=ups.length-starred.length;
      if(!ups.length){
        WBUpdate.dialog('<b>数据已是最新</b><div style="color:#5a6b7d;margin-top:4px">已核对 '+res.checked+' 家基金的 SEC 申报，无新的季度披露。</div>',12000);
        return;
      }
      var h='<b>检测到 '+ups.length+' 家基金有新披露</b><div style="margin-top:6px">';
      if(starred.length){
        h+='<div style="margin-bottom:4px">其中 <b>'+starred.length+'</b> 只为星标基金：</div>';
        starred.slice(0,10).forEach(function(u){
          h+='<div style="padding:2px 0"><span style="color:#d4a017">★</span> '+esc(u.name)+
            ' <span style="color:#8a97a3">→ '+u.qlabel+'（'+u.filing+'）</span></div>';
        });
        if(starred.length>10)h+='<div style="color:#8a97a3">… 等 '+starred.length+' 只</div>';
      }else{
        h+='<div>不含你的星标基金。</div>';
      }
      if(others)h+='<div style="color:#8a97a3;margin-top:4px">另有 '+others+' 只非星标基金。</div>';
      h+='<div style="margin-top:8px;color:#5a6b7d">正在触发站点数据更新…</div></div>';
      WBUpdate.dialog(h,20000);
      WBUpdate.dispatch('update-13f.yml',function(ok,msg){
        if(!ok){
          WBUpdate.dialog('<b>站点数据未自动更新</b><div style="color:#5a6b7d;margin-top:4px">'+esc(msg||'')+
            '。可稍后重试「更新」按钮。</div>',15000);
          return;
        }
        WBUpdate.dialog('<b>更新已启动</b><div style="color:#5a6b7d;margin-top:4px">GitHub Actions 正在抓取新申报并重建数据，预计 5-10 分钟，完成后页面自动刷新。</div>',15000);
        WBUpdate.pollRun('update-13f.yml',function(conclusion){
          if(conclusion!=='success'){
            WBUpdate.dialog('<b>更新任务结束：'+esc(conclusion)+'</b><div style="color:#5a6b7d;margin-top:4px">请稍后重试。</div>',15000);
            return;
          }
          WBUpdate.waitReport('./update_report.json',prevGen,function(report){
            if(report)try{localStorage.setItem('wb_report_gen_13f',report.generated_at);}catch(e){}
            WBUpdate.finish('f13',report||{updated:[]});
          });
        });
      });
    });
  });
}

/* ---------- init ---------- */
function seedTopStars(){
  // 「调仓最准基金 TOP20」自动加星：未显式取消过的默认点亮
  var changed=false;
  (D.analytics&&D.analytics.funds20||[]).forEach(function(x){
    if(!(x.id in state.stars)){state.stars[x.id]=true;changed=true;}
  });
  if(changed)save();
}
function showBootReport(){
  WBUpdate.showStoredReport('f13',function(u){return isStar(u.id);});
}
function init(){
  seedTopStars();
  renderKPIs();
  showBootReport();
  // 顶部导航为两个页面切换；按 data-page 标记当前页
  var nav=document.getElementById('nav');
  if(nav){
    var page=nav.getAttribute('data-page')||'';
    nav.querySelectorAll('a').forEach(function(a){a.classList.toggle('on',a.getAttribute('href').indexOf('./'+page+'.html')>=0);});
  }
  // ===== 列表页：基金列表 =====
  if(document.getElementById('fundList')){
    var fundTabs=document.getElementById('fundTabs');
    fundTabs.addEventListener('click',function(e){
      var b=e.target.closest('.tab');if(!b)return;
      state.tab=b.dataset.tab;save();
      this.querySelectorAll('.tab').forEach(function(x){x.classList.toggle('on',x===b);});
      state.fundShow=20;renderFunds();
    });
    document.getElementById('fundSearch').addEventListener('input',function(){window._fundQuery=this.value.trim();state.fundShow=20;renderFunds();});
    var fsSel=document.getElementById('fundSort');
    if(fsSel){fsSel.value=state.fundSort||'date';fsSel.onchange=function(){state.fundSort=this.value;save();renderFunds();};}
    document.getElementById('fundMore').addEventListener('click',function(){state.fundShow+=30;renderFunds();});
    document.getElementById('resetStar').addEventListener('click',function(){
      if(confirm('清除所有星标与置顶顺序？')){state.stars={};state.order=[];save();renderFunds();}
    });
    document.getElementById('pinMode').addEventListener('click',function(){
      pinMode=!pinMode;document.body.classList.toggle('pinmode',pinMode);
      this.classList.toggle('on',pinMode);this.textContent=pinMode?'完成排序':'置顶管理';renderFunds();
    });
    renderFunds();
  }
  // ===== 总览页：行业变化 + 趋势图 + TOP30 =====
  if(document.getElementById('chartSector')){
    var tm=document.getElementById('trendMode');
    if(tm){
      tm.querySelectorAll('button').forEach(function(b){b.classList.toggle('on',b.dataset.m===(state.sectorTrendMode||'pct'));});
      tm.addEventListener('click',function(e){
        var b=e.target.closest('button');if(!b)return;
        state.sectorTrendMode=b.dataset.m;save();
        tm.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b);});
        renderSectorTrend();
      });
    }
    renderOverview();
  }
  // ===== 列表页：全部股票总表（列头点击排序） =====
  if(document.getElementById('masterTable')){
    renderStocks();
    document.getElementById('stockMore').addEventListener('click',function(){state.stockShow+=60;renderStockRows();});
  }
  // ===== 总览页：个股检索 =====
  var qt=document.getElementById('quickTickers');
  if(qt){
    var quick=['AAPL','NVDA','MSFT','GOOGL','BRK.B','BABA','PDD','TSLA','META','AMZN'];
    qt.innerHTML=quick.map(function(t){return '<button data-t="'+t+'">'+t+'</button>';}).join('');
    qt.addEventListener('click',function(e){
      var b=e.target.closest('button');if(!b)return;
      document.getElementById('tickerInput').value=b.dataset.t;doSearch(b.dataset.t);
    });
    document.getElementById('tickerGo').addEventListener('click',function(){doSearch(document.getElementById('tickerInput').value);});
    document.getElementById('tickerInput').addEventListener('keydown',function(e){if(e.key==='Enter')doSearch(this.value);});
  }
  // ===== 列表页：中国相关股票列表 =====
  if(document.getElementById('chinaList')){
    var csSel=document.getElementById('chinaSort');
    if(csSel){csSel.value=state.chinaSort||'value';csSel.onchange=function(){state.chinaSort=this.value;save();renderChina();};}
    renderChina();
  }
  bindUpdate();
  window.addEventListener('resize',function(){
    if(searchChart)searchChart.resize();
    if(trendChart)trendChart.resize();
    Object.keys(fundChart).forEach(function(k){if(fundChart[k])fundChart[k].resize();});
  });
}
window.__f13search=doSearch;
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
