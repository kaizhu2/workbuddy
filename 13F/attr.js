/* attr.js — 13F 加仓/减仓归因拆分（attribution.html 专用） */
(function(){
'use strict';
var D=window.F13_DATA,TICK=D.tickers||{},Q=D.meta.quarters,LQ=Q[Q.length-1],PQ=Q[Q.length-2];
var FUNDS=D.funds,PRICE=D.priceQ||{};
var JUNK= ["AVD", "BNCWW", "SBFMW", "MBBC", "CRE", "AAME", "ENVB", "AHT", "PCSA", "DAVI", "SRTS", "PFAI", "VRCA", "AFCG", "MKDWW", "HUBC", "BSIN", "XXI", "IPDN", "PZG", "FDBC", "CABO", "OGGWZ", "WNEB", "PROV", "HNNA", "OVLY", "GSBD", "GCTS", "FFAI", "EYPT", "DTSS", "STRA", "SION", "CNTN", "LODE", "JHI", "BAERW", "ABOS", "STKE", "PBMWW", "PARAW", "ON", "MOLN", "BFRGW", "ADGM", "SQNS", "SLND.WS", "OPTT", "FMBM", "BCAL", "VRRM", "OFS", "MDRR", "INV", "IEP", "FSI", "FNUC", "CTVA", "CCOI", "CAPR", "BURU", "BKT", "ABR", "XRX", "WT", "VWAV", "UPLD", "UPB", "THRY", "TGE", "TENX", "TE", "TCPC", "STRO", "SOC", "OPEN", "MARA", "IHRT", "IBCP", "HAIN", "GUTS", "FMC", "FMBH", "EVF", "ENVX", "CLSK", "BSBK", "BIOX", "ASUR", "AIFC", "VNET", "VISN", "UCTT", "TVRD", "TNXP", "TDUP", "TCRX", "STRL", "SSTK", "SNWV", "SNDK", "SHAZ", "SEDG", "RUN", "RCAT", "RC", "PVLA", "PCT", "NTIC", "MSGE", "MNRO", "MMLP", "LENZ", "KEEL", "JUNS", "JELD", "IREN", "ICHR", "ICE", "HIMS", "HGBL", "FTHM", "EOSE", "ENPH", "EHTH", "CVRX", "CVI", "CSIQ", "CSAI", "CRBU", "CORZ", "CODX", "CMTV", "CIFR", "CDRO", "CDLX", "CATX", "BTDR", "AXG", "AVXL", "ARTV", "AESI"] ;
var SECN={'Information Technology':'信息技术','Communication Services':'通信服务','Consumer Discretionary':'可选消费','Consumer Staples':'必需消费','Financials':'金融','Health Care':'医疗保健','Industrials':'工业','Energy':'能源','Materials':'原材料','Real Estate':'房地产','Utilities':'公用事业','其他':'其他'};
function secCN(s){return SECN[s]||s;}
function fmt(n,d){d=d===undefined?1:d;var s=Math.abs(n).toFixed(d).replace(/\B(?=(\d{3})+(?!\d))/g,',');return (n<0?'-':'')+s;}
function cls(n){return n>1e-7?'up':(n<-1e-7?'down':'mut');}
function signed(n,d){return (n>0?'+':'')+fmt(n,d);}
function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}

/* aggregate ticker-level reported value */
var AGG={};
function ensure(t){if(!AGG[t])AGG[t]={t:t,name:(TICK[t]||{}).name||t,sector:(TICK[t]||{}).sector||'其他',secCN:secCN((TICK[t]||{}).sector||'其他'),cur:0,prev:0};return AGG[t];}
FUNDS.forEach(function(f){
  (f.holdings||[]).forEach(function(h){ensure(h.t).cur+=h.v||0;});
  (f.hprev||[]).forEach(function(h){ensure(h.t).prev+=h.v||0;});
});

/* decompose */
var stocks=[],noPrice=0,noPriceV=0,junkN=0,junkV=0;
var JUNKSET={};JUNK.forEach(function(t){JUNKSET[t]=1;});
Object.keys(AGG).forEach(function(t){
  var a=AGG[t];a.dv=a.cur-a.prev;
  if(Math.abs(a.dv)<1&&Math.abs(a.cur)<1)return;
  if(JUNKSET[t]){junkN++;junkV+=a.dv;return;}
  var px=PRICE[t]||[],P0=px[px.length-2],P1=px[px.length-1];
  a.pE=null;
  if(P0!=null&&P1!=null&&a.prev>0){a.pE=a.prev*(P1/P0-1);}
  else if(P0!=null&&P1!=null&&a.prev===0&&a.cur>0){a.pE=0;}
  if(a.pE===null){noPrice++;noPriceV+=a.dv;return;}
  a.sE=a.dv-a.pE;
  stocks.push(a);
});
var tot={dv:0,sE:0,pE:0};
stocks.forEach(function(a){tot.dv+=a.dv;tot.sE+=a.sE;tot.pE+=a.pE;});

/* KPIs */
function kpi(k,v,s){return '<div class="kpi"><div class="k">'+k+'</div><div class="v">'+v+'</div><div class="s">'+s+'</div></div>';}
document.getElementById('attrKpis').innerHTML=
  kpi('可拆分标的市值变动',signed(tot.dv/1e8,1)+' 亿$','可拆分 '+stocks.length+' 只 · 无法拆分 '+noPrice+' 只 · 异常剔除 '+junkN+' 只')+
  kpi('增持效应（净交易）','<span class="'+cls(tot.sE)+'">'+signed(tot.sE/1e8,1)+' 亿$</span>',fmt(Math.abs(tot.sE)/Math.max(1,Math.abs(tot.dv))*100,1)+'% of 总变动 · '+PQ+' → '+LQ)+
  kpi('价格效应（价格变动）','<span class="'+cls(tot.pE)+'">'+signed(tot.pE/1e8,1)+' 亿$</span>',fmt(Math.abs(tot.pE)/Math.max(1,Math.abs(tot.dv))*100,1)+'% of 总变动')+
  kpi('数据异常已剔除',signed(junkV/1e8,1)+' 亿$',junkN+' 只持仓值超过公司总市值（数据源错误）');

/* sector chart */
var secMap={};
stocks.forEach(function(a){
  var s=secMap[a.sector]||(secMap[a.sector]={s:a.sector,dv:0,sE:0,pE:0,n:0});
  s.dv+=a.dv;s.sE+=a.sE;s.pE+=a.pE;s.n++;
});
var sectors=Object.keys(secMap).map(function(k){return secMap[k];}).sort(function(a,b){return Math.abs(b.dv)-Math.abs(a.dv);});
var secMode='abs';
var sc=echarts.init(document.getElementById('secChart'));
function renderSec(){
  var arr=sectors.slice();
  var names=arr.map(function(o){return secCN(o.s);});
  var S1=arr.map(function(o){return +(o.sE/1e8).toFixed(2);});
  var P1=arr.map(function(o){return +(o.pE/1e8).toFixed(2);});
  if(secMode==='pct'){
    S1=arr.map(function(o){return o.dv?+(o.sE/Math.abs(o.dv)*100).toFixed(1):0;});
    P1=arr.map(function(o){return o.dv?+(o.pE/Math.abs(o.dv)*100).toFixed(1):0;});
  }
  sc.setOption({animation:false,
    tooltip:{trigger:'axis',axisPointer:{type:'shadow'},textStyle:{fontSize:11},
      formatter:function(ps){
        var o=arr[ps[0].dataIndex];
        var lines=[secCN(o.s)+'（'+o.n+' 只标的）','市值变动 <b>'+signed(o.dv/1e8,1)+' 亿$</b>'];
        ps.forEach(function(p){lines.push(p.seriesName+' <b>'+signed(p.value,1)+(secMode==='pct'?'%':' 亿$')+'</b>');});
        return lines.join('<br>');}},
    legend:{top:0,textStyle:{fontSize:11}},grid:{left:8,right:40,top:30,bottom:20,containLabel:true},
    xAxis:{type:'value',axisLabel:{fontSize:10,color:'#8fa0b0'},splitLine:{lineStyle:{color:'#f0f2f4'}}},
    yAxis:{type:'category',data:names,axisLabel:{fontSize:11,color:'#5a6b7d',width:150,overflow:'truncate'},axisLine:{lineStyle:{color:'#e5e9ee'}}},
    series:[
      {name:'增持效应',type:'bar',stack:'a',data:S1,itemStyle:{color:'#2b5f8a'},barWidth:'55%'},
      {name:'价格效应',type:'bar',stack:'a',data:P1,itemStyle:{color:'#e8973a'}}
    ]},true);
}
renderSec();
document.querySelectorAll('#secTgl button').forEach(function(b){
  b.addEventListener('click',function(){
    document.querySelectorAll('#secTgl button').forEach(function(x){x.classList.remove('on');});
    b.classList.add('on');secMode=b.dataset.m;renderSec();
  });
});

/* stock table */
var sortKey='dv',query='';
var keys=['name','cur','dv','sE','pE','pratio'];
function val(a,k){
  if(k==='dv')return Math.abs(a.dv);
  if(k==='cur')return a.cur;
  if(k==='pratio')return a.dv?Math.abs(a.pE/a.dv):0;
  return Math.abs(a[k]);
}
function renderTbl(){
  var list=stocks.filter(function(a){
    if(!query)return true;
    return (a.t+' '+a.name+' '+a.sector+' '+a.secCN).toLowerCase().indexOf(query)>=0;
  });
  list.sort(function(x,y){return val(y,sortKey)-val(x,sortKey);});
  list=list.slice(0,120);
  var tb=document.querySelector('#attrTbl tbody');
  tb.innerHTML=list.map(function(a){
    var parts=[[a.sE,'#2b5f8a','增持'],[a.pE,'#e8973a','价格']];
    var maxAbs=Math.max.apply(null,parts.map(function(p){return Math.abs(p[0]);}).concat([1]));
    var bar=parts.map(function(p){
      var w=Math.abs(p[0])/maxAbs*50;
      if(w<0.4)return '';
      return '<span style="'+(p[0]>=0?'left:50%':'right:50%')+';width:'+w+'%;background:'+p[1]+';opacity:.85" title="'+p[2]+' '+signed(p[0]/1e8,2)+' 亿$"></span>';
    }).join('');
    var pr=a.dv?fmt(a.pE/a.dv*100,0)+'%':'—';
    return '<tr><td><b>'+esc(a.name)+'</b> <span class="mut num">'+a.t+'</span><span class="sector-tag">'+esc(a.secCN)+'</span></td>'+
      '<td class="num">'+fmt(a.cur/1e8,2)+'</td>'+
      '<td class="num '+cls(a.dv)+'">'+signed(a.dv/1e8,2)+'</td>'+
      '<td class="num '+cls(a.sE)+'">'+signed(a.sE/1e8,2)+'</td>'+
      '<td class="num '+cls(a.pE)+'">'+signed(a.pE/1e8,2)+'</td>'+
      '<td class="num mut">'+pr+'</td>'+
      '<td><span class="bar">'+bar+'</span></td></tr>';
  }).join('');
}
renderTbl();
document.querySelectorAll('#attrTbl th').forEach(function(th,i){
  if(th.classList.contains('noSort'))return;
  th.addEventListener('click',function(){sortKey=keys[i]||'dv';renderTbl();});
});
document.getElementById('attrQ').addEventListener('input',function(){query=this.value.trim().toLowerCase();renderTbl();});
window.addEventListener('resize',function(){sc.resize();});
})();
