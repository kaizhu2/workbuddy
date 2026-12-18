/* 做空数据分析 · Short Interest Desk — front-end engine */
(function(){
'use strict';
var $=function(s,r){return (r||document).querySelector(s);};
var $$=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s));};
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function fx(n,d){if(n==null||isNaN(n))return '—';return Number(n).toFixed(d==null?2:d);}
function signed(n,d,suf){if(n==null||isNaN(n))return '—';var v=Number(n);return (v>0?'+':'')+v.toFixed(d==null?2:d)+(suf||'');}
function cls(v){return v>0?'up':(v<0?'down':'flat');}
// 港股数字代码补零到5位：9903 -> 09903；美股字母代码原样返回。
function normCode(s,m){
  var c=String(s==null?'':s).trim().toUpperCase();
  if(!c)return c;
  if(/^\d+$/.test(c)&&c.length<5&&m==='hk')c=('00000'+c).slice(-5);
  if(m==='cn')c=c.replace(/\D/g,'').slice(0,6);
  return c;
}
function fmtBig(n){if(n==null)return '—';n=Number(n);if(Math.abs(n)>=1e12)return (n/1e12).toFixed(2)+'万亿';if(Math.abs(n)>=1e8)return (n/1e8).toFixed(1)+'亿';if(Math.abs(n)>=1e4)return (n/1e4).toFixed(1)+'万';return n.toFixed(0);}

// ---------- 股价复权：识别合股/拆股跳变并做前复权 ----------
// 免费行情源(qfq)未对部分个股的合股/拆股回溯调整历史价，导致个股透视出现虚假跳变。
// 依据：相邻两日价格比接近 1/N(拆股) 或 N(合股)、N 为常见整数比、且成交额未同比例异常放大。
// 从最新往前累计复权因子，使历史价格与当前价格连续（前复权，最新价保持不变）。
var SPLIT_FACTORS=[2,3,4,5,6,7,8,9,10,12,15,16,20,25];
function snapFactor(f){
  var best=null,bd=9;
  for(var i=0;i<SPLIT_FACTORS.length;i++){var d=Math.abs(f-SPLIT_FACTORS[i])/SPLIT_FACTORS[i];if(d<bd){bd=d;best=SPLIT_FACTORS[i];}}
  return {n:best,dev:bd};
}
function detectSplits(rows){
  // rows: [[price,short,turnover,connect,si],...] -> [{i,n,type}]  i 为跳变发生的下标
  var ev=[];
  for(var i=1;i<rows.length;i++){
    var p0=rows[i-1][0],p1=rows[i][0],t0=rows[i-1][2],t1=rows[i][2];
    if(!(p0&&p1&&p0>0))continue;
    var r=p1/p0, isSplit=r<=0.45, isCons=r>=2.2;
    if(!isSplit&&!isCons)continue;
    var f=isSplit?1/r:r;
    var s=snapFactor(f);
    if(s.dev>0.07)continue;
    var tr=(t0&&t1&&t0>0)?(t1/t0):1; // 成交额比值，过滤异常放量
    if(tr<0.05||tr>20)continue;
    // 稳定性校验：真实合股/拆股后价格应在新价位企稳，而非次日大幅回补（投机脉冲）
    var p2=(i+1<rows.length)?rows[i+1][0]:null;
    if(p2!=null&&p2>0){
      var stick=p2/p1;
      if(isSplit&&stick>1.25)continue;   // 拆股后不应立刻翻倍弹回
      if(isCons&&stick<0.82)continue;    // 合股后不应立刻回落
    }
    ev.push({i:i,n:s.n,type:isSplit?'split':'cons'});
  }
  return ev;
}
function adjPriceSeries(rows){
  // 返回与 rows 等长的前复权价格数组
  var n=rows.length, out=new Array(n), cum=1;
  var ev=detectSplits(rows);
  var byIdx={};ev.forEach(function(e){byIdx[e.i]=e;});
  // 从最新往前：遇到跳变点，跳变点之前的所有价格乘以对应因子
  // split(拆股,价格跌到1/N): 历史价 /N ; cons(合股,价格涨N倍): 历史价 *N
  for(var i=n-1;i>=0;i--){out[i]=rows[i][0]!=null?+(rows[i][0]*cum).toFixed(4):null;
    if(byIdx[i]){var e=byIdx[i];cum=cum*(e.type==='split'?(1/e.n):e.n);}
  }
  return {prices:out,events:ev};
}
function maN(arr,n){
  // n 日简单移动平均，遇 null 跳过（用最近 n 个有效值）
  var out=new Array(arr.length),buf=[];
  for(var i=0;i<arr.length;i++){var v=arr[i];if(v!=null&&!isNaN(v))buf.push(+v);if(buf.length>n)buf.shift();
    out[i]=buf.length?+(buf.reduce(function(a,b){return a+b;},0)/buf.length).toFixed(3):null;}
  return out;
}

var DATA={hk:null,us:null}, CN_DATA=null, CHART_PROM={hk:null,us:null}, mkt='hk', charts={}, HALF=null;
var COL={up:'#c8322b',down:'#1f8a5f',blue:'#2b5f8a',gold:'#a9812f',purple:'#5b4a8a',ink:'#101418',ink3:'#6b7580',line:'#e3e6ea',grid:'#f0f2f5'};

/* ---------- echarts helpers ---------- */
function tipAxis(fmt){return {trigger:'axis',backgroundColor:'rgba(255,255,255,.98)',borderColor:COL.line,borderWidth:1,
  padding:[10,12],textStyle:{color:COL.ink,fontSize:11.5},extraCssText:'box-shadow:0 8px 24px rgba(16,20,24,.10);border-radius:10px;',
  axisPointer:{type:'line',lineStyle:{color:'#c4ccd6',type:'dashed'}},formatter:fmt};}
function ax(o){return Object.assign({axisLine:{show:false},axisTick:{show:false},axisLabel:{color:COL.ink3,fontSize:10},splitLine:{lineStyle:{color:COL.grid}}},o||{});}
function mkChart(id,opt){var el=document.getElementById(id);if(!el)return null;var c=echarts.getInstanceByDom(el)||echarts.init(el);c.setOption(opt,true);charts[id]=c;return c;}
function resizeAll(){Object.keys(charts).forEach(function(k){try{charts[k].resize();}catch(e){}});}
window.addEventListener('resize',resizeAll);

/* ---------- data load ---------- */
function loadData(cb){
  // 极速首屏：先拉轻量摘要 JSON（hk_summary 112KB + us_summary 55KB + cn_margin 193KB），个股 chart 仅在查询时按需懒加载
  var left=4;
  function done(){if(--left===0)cb();}
  fetch('./data/hk_summary.json',{cache:'no-cache'}).then(function(r){if(!r.ok)throw 0;return r.json();})
    .catch(function(){return fetch('./data/hk.json',{cache:'no-cache'}).then(function(r){return r.json();});})
    .then(function(d){DATA.hk=d;done();}).catch(function(e){console.error(e);done();});
  fetch('./data/us_summary.json',{cache:'no-cache'}).then(function(r){if(!r.ok)throw 0;return r.json();})
    .catch(function(){return fetch('./data/us.json',{cache:'no-cache'}).then(function(r){return r.json();});})
    .then(function(d){DATA.us=d;done();}).catch(function(e){console.error(e);done();});
  fetch('./data/halfday.json?_='+Date.now()).then(function(r){return r.json();}).then(function(d){HALF=d;done();}).catch(function(e){done();});
  fetch('./data/cn_margin.json',{cache:'no-cache'}).then(function(r){if(!r.ok)throw 0;return r.json();})
    .then(function(d){CN_DATA=d;done();}).catch(function(){done();});
}
function ensureChartData(m, cb){
  if(m!=='hk'&&m!=='us'){if(cb)cb();return;}
  if(DATA[m]&&DATA[m].chart&&DATA[m].chart_dates){if(cb)cb();return;}
  if(!CHART_PROM[m]){
    CHART_PROM[m]=fetch('./data/'+m+'.json',{cache:'no-cache'}).then(function(r){return r.json();}).then(function(full){
      DATA[m]=Object.assign(DATA[m]||{}, full);
      return DATA[m];
    }).catch(function(e){CHART_PROM[m]=null;console.error(e);return DATA[m];});
  }
  CHART_PROM[m].then(function(){if(cb)cb();});
}

/* 按钮刷新：绕过缓存直取线上最新 JSON，就地重渲染，不跳转 GitHub */
function refreshData(which, cb){
  var bust='?_=' + Date.now();
  var jobs=[];
  function j(url, set){
    jobs.push(fetch(url).then(function(r){
      if(!r.ok)throw new Error(r.status);
      return r.json();
    }).then(function(d){set(d);return d;}).catch(function(e){console.error(url,e);return null;}));
  }
  if(which==='half'){
    j('./data/halfday.json'+bust, function(d){HALF=d;});
  }else{
    j('./data/hk_summary.json'+bust, function(d){DATA.hk=Object.assign(DATA.hk||{},d);});
    j('./data/us_summary.json'+bust, function(d){DATA.us=Object.assign(DATA.us||{},d);});
    j('./data/cn_margin.json'+bust, function(d){CN_DATA=d;});
    CHART_PROM.hk=null; CHART_PROM.us=null;
  }
  return Promise.all(jobs).then(function(rs){
    var ok=rs.some(function(x){return x;});
    if(ok){
      try{renderP1();renderP2();}catch(e){console.error(e);}
      var hm=$('#hdmeta');
      if(hm&&DATA.hk&&DATA.us)hm.innerHTML='<b>做空数据分析</b> · Short Interest Desk · 数据截至 '+DATA.hk.asof_si+' / '+DATA.us.asof_si;
    }
    return ok;
  });
}

/* ---------- nav / page tabs ---------- */
function showPage(p){
  if(p!=='p1'&&p!=='p2')return;
  $$('#pagetabs button').forEach(function(x){x.classList.toggle('on',x.getAttribute('data-page')===p);});
  $$('.page').forEach(function(x){x.classList.toggle('on',x.id===p);});
  $$('#nav a').forEach(function(a){a.classList.toggle('on',a.getAttribute('href')==='#'+p);});
  setTimeout(resizeAll,30);
}
function initNav(){
  $$('#pagetabs button').forEach(function(b){
    b.addEventListener('click',function(){
      var p=b.getAttribute('data-page');
      showPage(p);
      if(location.hash!=='#'+p) history.replaceState(null,'','#'+p);
    });
  });
  $$('#nav a[href^="#"]').forEach(function(a){
    a.addEventListener('click',function(){
      var p=a.getAttribute('href').slice(1);
      showPage(p);
      if(location.hash!=='#'+p) history.replaceState(null,'','#'+p);
    });
  });
  // 支持直接访问 #p1 / #p2 定位到对应页
  var h0=(location.hash||'').replace('#','');
  if(h0==='p1'||h0==='p2') showPage(h0);
  window.addEventListener('hashchange',function(){
    var h=(location.hash||'').replace('#','');
    if(h==='p1'||h==='p2') showPage(h);
  });
  ['#mktSwitch1','#mktSwitch2'].forEach(function(sel){
    $$(sel+' button').forEach(function(b){
      b.addEventListener('click',function(){setMkt(b.getAttribute('data-mkt'));});
    });
  });
}
function setMkt(m){
  mkt=m;
  ['#mktSwitch1','#mktSwitch2'].forEach(function(sel){
    $$(sel+' button').forEach(function(b){b.classList.toggle('on',b.getAttribute('data-mkt')===m);});
  });
  renderP1();
  renderP2();
}

/* ---------- tables ---------- */
function tableHTML(rows,cols){
  if(!rows||!rows.length)return '<div class="empty">暂无数据</div>';
  var h='<table class="itab"><thead><tr>'+cols.map(function(c){return '<th>'+c.t+'</th>';}).join('')+'</tr></thead><tbody>';
  rows.forEach(function(r){
    h+='<tr>';
    cols.forEach(function(c){
      var v=c.f(r);
      var cl=c.cls?c.cls(r):'';
      h+='<td class="'+cl+'">'+v+'</td>';
    });
    h+='</tr>';
  });
  return h+'</tbody></table>';
}
function codeCell(r){return '<span class="code" data-code="'+esc(r.c)+'">'+esc(r.c)+'</span>';}
function nameCell(r){return '<span class="nm" title="'+esc(r.n)+'">'+esc(r.n)+'</span>';}
function bindCodes(root){
  $$('.code:not(.cn-code), .cd',root||document).forEach(function(el){
    el.onclick=function(){
      var c=el.getAttribute('data-code');
      if(!c)return;
      if(mkt==='cn'){
        if($('#stockInput2'))$('#stockInput2').value=c;
        drawPage2();
        var t2=$('#chartArea2')||$('#stockInput2');
        if(t2&&t2.scrollIntoView)t2.scrollIntoView({behavior:'smooth',block:'center'});
        return;
      }
      $('#stockInput').value=c; $('#stockInput2').value=c;
      drawPage1(); drawPage2();
      var onP2=$('#p2')&&$('#p2').classList.contains('on');
      var tgt=onP2?($('#chartArea2')||$('#stockInput2')):($('#chartArea')||$('#stockInput'));
      if(tgt&&tgt.scrollIntoView)tgt.scrollIntoView({behavior:'smooth',block:'center'});
    };
  });
}

var DAILY_COLS=[
  {t:'代码',f:codeCell},{t:'名称',f:nameCell},
  {t:'沽空占比%',f:function(r){return fx(r.r,2);}},
  {t:'较前日',f:function(r){return signed(r.chg,2,'pp');},cls:function(r){return cls(r.chg);}},
  {t:'较20日均',f:function(r){var v=(r.vsma!=null&&r.vsma!==0)?r.vsma:((r.r!=null&&r.ma!=null)?+(r.r-r.ma).toFixed(2):r.vsma);return signed(v,2,'pp');},cls:function(r){var v=(r.vsma!=null&&r.vsma!==0)?r.vsma:((r.r!=null&&r.ma!=null)?r.r-r.ma:0);return cls(v);}},
  {t:'20日均%',f:function(r){return fx(r.ma,2);}}
];
var HALF_COLS=[
  {t:'代码',f:codeCell},{t:'名称',f:nameCell},
  {t:'半日沽空%',f:function(r){return fx(r.r,2);}},
  {t:'较前日',f:function(r){return signed(r.chg,2,'pp');},cls:function(r){return cls(r.chg);}},
  {t:'较20日均',f:function(r){var v=(r.vsma!=null&&r.vsma!==0)?r.vsma:((r.r!=null&&r.ma!=null)?+(r.r-r.ma).toFixed(2):r.vsma);return signed(v,2,'pp');},cls:function(r){var v=(r.vsma!=null&&r.vsma!==0)?r.vsma:((r.r!=null&&r.ma!=null)?r.r-r.ma:0);return cls(v);}},
  {t:'综合变动',f:function(r){return signed(r.score,2,'pp');},cls:function(r){return cls(r.score);}}
];
function renderHalf(){
  var sec=$('#halfdaySec'), sum=$('#hdSummary');
  if(!sec||!sum)return;
  var up=HALF&&HALF.up?liquid(HALF.up):[], dn=HALF&&HALF.dn?liquid(HALF.dn):[];
  if(mkt!=='hk'||!up.length){
    sec.style.display='none';
    var nxt=sec.nextElementSibling;
    while(nxt&&(nxt.classList.contains('hdsummary')||nxt.classList.contains('sub')||nxt.classList.contains('twocol'))){nxt.style.display='none';nxt=nxt.nextElementSibling;}
    return;
  }
  sec.style.display='';
  var nxt=sec.nextElementSibling;
  while(nxt&&(nxt.classList.contains('hdsummary')||nxt.classList.contains('sub')||nxt.classList.contains('twocol'))){nxt.style.display='';nxt=nxt.nextElementSibling;}
  $('#date_half').innerHTML='上午收市 <b>'+esc(HALF.asof)+'</b>';
  var mpct=HALF.market_pct!=null?fx(HALF.market_pct,0)+'%':'—';
  var mtot=HALF.market_total!=null?fmtBig(HALF.market_total):'—';
  sum.innerHTML=
    '<div class="hs"><div class="k">市场半日沽空占比</div><div class="v big">'+mpct+'</div></div>'+
    '<div class="hs"><div class="k">市场总成交</div><div class="v">'+mtot+'</div></div>'+
    '<div class="hs"><div class="k">有效个股</div><div class="v">'+(HALF.n||up.length)+'</div></div>';
  $('#t_half_up').innerHTML=tableHTML(up,HALF_COLS);
  $('#t_half_dn').innerHTML=tableHTML(dn,HALF_COLS);
  bindCodes();
}
function calcDTC(code, siShares){
  if(!siShares) return null;
  var d=DATA[mkt]; if(!d||!d.chart||!d.chart[code]) return null;
  var arr=d.chart[code];
  if(mkt!=='hk'){
    // 美股 chart 第2列本身为成交股数，直接取近20日均成交股数
    var vs=[];
    for(var i=arr.length-1;i>=0&&vs.length<20;i--){ if(arr[i][2]!=null&&arr[i][2]>0) vs.push(arr[i][2]); }
    if(!vs.length) return null;
    var avgSh=vs.reduce(function(a,b){return a+b;},0)/vs.length;
    return avgSh>0 ? siShares/avgSh : null;
  }
  var px=(d.pxlast&&d.pxlast[code])||null;
  if(!(px>0)){
    for(var j=arr.length-1;j>=0;j--){ if(arr[j][0]!=null&&arr[j][0]>0){ px=arr[j][0]; break; } }
  }
  var avgT=avgTurn20(code);
  if(!avgT||!(px>0)) return null;
  var avgVol=avgT/px;
  return avgVol>0 ? siShares/avgVol : null;
}
var SI_COLS=[
  {t:'代码',f:codeCell},{t:'名称',f:nameCell},
  {t:'结算日',f:function(r){return esc(r.d);}},
  {t:'淡仓(万股)',f:function(r){return r.si?fx(r.si/1e4,0):'—';}},
  {t:'SI%',f:function(r){return r.sipct!=null?fx(r.sipct,2):'—';}},
  {t:'SI%变动',f:function(r){return r.sipct_chg!=null?signed(r.sipct_chg,3,'pp'):'—';},cls:function(r){return cls(r.sipct_chg);}},
  {t:'DTC(天)',f:function(r){var v=r.dtc!=null?r.dtc:calcDTC(r.c,r.si);return v!=null?fx(v,1):'—';},cls:function(r){var v=r.dtc!=null?r.dtc:calcDTC(r.c,r.si);return v!=null&&v>=10?'up':'';}}
];
var MV_COLS=[
  {t:'代码',f:codeCell},{t:'名称',f:nameCell},
  {t:'结算日',f:function(r){return esc(r.d);}},
  {t:'较上期股数变化(万股)',f:function(r){return r.delta!=null?fx(r.delta/1e4,0):'—';},cls:function(r){return cls(r.delta);}},
  {t:'较上期市值变化(百万)',f:function(r){return signed(r.dval,1);},cls:function(r){return cls(r.dval);}},
  {t:'发行市值(十亿)',f:function(r){return fx(r.mcap,1);}}
];

function rankCard(label,rows,valFn,colorCls){
  var items=(rows||[]).slice(0,3).map(function(r,i){
    return '<div class="r"><span class="no'+(i===0?' n1':'')+'">'+(i+1)+'</span>'+
      '<span class="cd" data-code="'+esc(r.c)+'" title="'+esc(r.c)+'">'+esc(r.n||r.c)+'</span>'+
      '<span class="val '+colorCls(r)+'">'+valFn(r)+'</span></div>';
  }).join('');
  return '<div class="kpi"><div class="l">'+label+'</div><div class="rank">'+items+'</div></div>';
}
// 近20个交易日日均成交额(本币)；数据不足返回 null。用于过滤流动性过低的股票。
// 港股 chart 第2列本身就是成交额(港元)；美股第2列是成交股数，需乘以收盘价还原成交额(美元)。
function avgTurn20(code){
  var d=DATA[mkt];if(!d||!d.chart||!d.chart[code])return null;
  var arr=d.chart[code],a=[];
  for(var i=arr.length-1;i>=0&&a.length<20;i--){
    var v=arr[i][2];if(v==null)continue;
    if(mkt!=='hk'){var p=arr[i][0];if(p==null)continue;v=p*v;} // 美股: 价×量 = 成交额
    a.push(v);
  }
  if(!a.length)return null;
  return a.reduce(function(x,y){return x+y;},0)/a.length;
}
var MIN_TURN=1e7; // 1000万（本币）
// 榜单已在数据端「先过滤流动性再取TOP10」，此处再过滤仅作兜底，正常情况下不会减少行数。
function liquid(rows){
  if(!rows)return [];
  return rows.filter(function(r){var t=avgTurn20(r.c);return t==null||t>=MIN_TURN;});
}

/* ---------- 多维做空雷达（温度计 / Funding Short&Long / 行业热力 / 逼空象限 / 持续异动 / 港股南向背离） ---------- */
function renderRadar(d){
  var rad = d && d.radar;
  if(!rad) return;

  // 1. 全市场做空温度计
  var mt = rad.mkt_trend || {};
  if(mt.dates && mt.dates.length){
    mkChart('ecMktTrend',{
      animationDuration:350,
      grid:{left:46,right:48,top:30,bottom:28},
      tooltip:tipAxis(),
      legend:{top:0,right:0,itemWidth:14,itemHeight:2,textStyle:{color:COL.ink3,fontSize:10.5},
        data:['全市场中位沽空占比%','极端高沽空股占比%(≥'+(mt.ext_thr||25)+'%)']},
      xAxis:ax({type:'category',data:mt.dates,boundaryGap:false,axisLabel:{color:COL.ink3,fontSize:9.5,formatter:function(v){return v.slice(5);}}}),
      yAxis:[
        ax({type:'value',scale:true,axisLabel:{color:COL.ink3,fontSize:10,formatter:function(v){return v+'%';}}}),
        ax({type:'value',scale:true,splitLine:{show:false},axisLabel:{color:COL.ink3,fontSize:10,formatter:function(v){return v+'%';}}})
      ],
      series:[
        {name:'极端高沽空股占比%(≥'+(mt.ext_thr||25)+'%)',type:'line',yAxisIndex:1,data:mt.extreme_pct,showSymbol:false,smooth:true,
          lineStyle:{width:1.4,color:COL.up,opacity:.7},areaStyle:{color:'rgba(200,50,43,.10)'}},
        {name:'全市场中位沽空占比%',type:'line',yAxisIndex:0,data:mt.median_sr,showSymbol:false,smooth:true,
          lineStyle:{width:2.2,color:COL.blue},itemStyle:{color:COL.blue}}
      ]
    });
  }

  // 2. Funding Short / Funding Long & De-grossing
  var fd = rad.funding || {};
  var dg = fd.degross || {};
  var dbar = $('#degrossBar');
  if(dbar && dg.regime){
    dbar.className = 'degross-bar ' + (dg.cls || 'flat');
    dbar.innerHTML =
      '<span class="dg-pill">' + esc(dg.regime) + '</span>' +
      '<span class="dg-kv">Funding Short 篮子(5日)<b class="' + cls(dg.fs_ret5d) + '">' + signed(dg.fs_ret5d, 2, '%') + '</b></span>' +
      '<span class="dg-kv">Funding Long 篮子(5日)<b class="' + cls(dg.fl_ret5d) + '">' + signed(dg.fl_ret5d, 2, '%') + '</b></span>' +
      '<span class="dg-kv">空−多 5日差<b class="' + cls(dg.spread5) + '">' + signed(dg.spread5, 2, 'pp') + '</b></span>' +
      '<span class="dg-desc">' + esc(dg.desc || '') + '</span>';
  }
  var FUND_COLS = [
    {t:'代码',f:codeCell},{t:'名称',f:nameCell},
    {t:'行业',f:function(r){return esc(r.sec||'—');}},
    {t:'SI%',f:function(r){return fx(r.si,2);}},
    {t:'60日动量',f:function(r){return signed(r.mom60,1,'%');},cls:function(r){return cls(r.mom60);}},
    {t:'5日涨跌',f:function(r){return signed(r.ret5d,1,'%');},cls:function(r){return cls(r.ret5d);}},
    {t:'评分',f:function(r){return fx(r.fscore,1);}}
  ];
  if($('#t_fund_short')) $('#t_fund_short').innerHTML = tableHTML(fd.short10 || [], FUND_COLS);
  if($('#t_fund_long')) $('#t_fund_long').innerHTML = tableHTML(fd.long10 || [], FUND_COLS);

  // 3. 行业做空集中度
  var secs = (rad.sectors || []).slice().reverse();
  if(secs.length){
    mkChart('ecSector',{
      animationDuration:350,
      grid:{left:78,right:48,top:14,bottom:24},
      tooltip:{trigger:'axis',axisPointer:{type:'shadow'},backgroundColor:'rgba(16,20,24,.92)',borderWidth:0,textStyle:{color:'#fff',fontSize:11.5},
        formatter:function(ps){
          var idx=ps[0].dataIndex, it=secs[idx];
          return '<b>'+esc(it.sec)+'</b>（'+it.n+' 只）<br>中位淡仓 SI%：<b>'+fx(it.med_si,2)+'%</b><br>中位日频沽空：<b>'+fx(it.med_sr,1)+'%</b>（较20日均 '+signed(it.vs_ma20,2,'pp')+'）<br>最高淡仓代表：'+esc(it.top_n)+'（'+esc(it.top_c)+'，SI '+fx(it.top_si,2)+'%）';
        }},
      xAxis:ax({type:'value',axisLabel:{color:COL.ink3,fontSize:10,formatter:function(v){return v+'%';}}}),
      yAxis:ax({type:'category',data:secs.map(function(s){return s.sec;}),splitLine:{show:false},axisLabel:{color:COL.ink2,fontSize:11}}),
      series:[{
        name:'中位 SI%',type:'bar',barMaxWidth:16,
        data:secs.map(function(s){return {value:s.med_si||0,itemStyle:{color:(s.vs_ma20>0?'rgba(200,50,43,.78)':'rgba(43,95,138,.72)'),borderRadius:[0,4,4,0]}};}),
        label:{show:true,position:'right',fontSize:10,color:COL.ink3,formatter:function(p){var it=secs[p.dataIndex];return fx(it.med_si,2)+'% ('+it.n+')';}}
      }]
    });
  }

  // 4. 逼空风险象限图（点击气泡跳转个股透视）
  var sq = rad.squeeze_pts || [];
  if(sq.length){
    var sqChart = mkChart('ecSqueeze',{
      animationDuration:350,
      grid:{left:46,right:20,top:24,bottom:34},
      tooltip:{trigger:'item',backgroundColor:'rgba(16,20,24,.92)',borderWidth:0,textStyle:{color:'#fff',fontSize:11.5},
        formatter:function(p){
          var x=p.data.raw;
          return '<b>'+esc(x.n)+' ('+esc(x.c)+')</b> · '+esc(x.sec)+
            '<br>淡仓 SI%：<b>'+fx(x.si,2)+'%</b> · DTC：<b>'+fx(x.dtc,1)+' 天</b>'+(x.dtc_est?'(估)':'')+
            '<br>近5日涨跌：<b>'+signed(x.ret5d,2,'%')+'</b> · 最新沽空：'+fx(x.sr,1)+'%<br><span style="opacity:.7">点击气泡查看个股走势</span>';
        }},
      xAxis:ax({type:'value',name:'SI%',nameGap:4,axisLabel:{color:COL.ink3,fontSize:10,formatter:function(v){return v+'%';}}}),
      yAxis:ax({type:'value',name:'DTC(天)',axisLabel:{color:COL.ink3,fontSize:10}}),
      series:[{
        type:'scatter',
        symbolSize:function(val,p){var t=(p.data.raw&&p.data.raw.turn20m)||20;return Math.max(8,Math.min(24,Math.sqrt(t)*0.9));},
        data:sq.map(function(x){
          var c = x.ret5d > 1.5 ? 'rgba(200,50,43,.78)' : (x.ret5d < -1.5 ? 'rgba(31,138,95,.75)' : 'rgba(169,129,47,.72)');
          return {value:[x.si, x.dtc], raw:x, itemStyle:{color:c, borderColor:'#fff', borderWidth:1}};
        })
      }]
    });
    if(sqChart){
      sqChart.off('click');
      sqChart.on('click',function(p){
        if(p&&p.data&&p.data.raw&&p.data.raw.c){
          var code=p.data.raw.c;
          $('#stockInput').value=code; $('#stockInput2').value=code;
          drawPage1(); drawPage2();
          var el=$('#chartArea')||$('#stockInput');
          if(el&&el.scrollIntoView) el.scrollIntoView({behavior:'smooth',block:'center'});
        }
      });
    }
  }

  // 5. 持续异动榜
  var pr = rad.persist || {};
  var PSR_COLS = [
    {t:'代码',f:codeCell},{t:'名称',f:nameCell},
    {t:'连高天数',f:function(r){return r.streak+' 天';},cls:function(){return 'up';}},
    {t:'最新沽空%',f:function(r){return fx(r.sr,1);}},
    {t:'20日均%',f:function(r){return fx(r.ma,1);}},
    {t:'平均超额',f:function(r){return signed(r.ex,1,'pp');},cls:function(r){return cls(r.ex);}},
    {t:'5日涨跌',f:function(r){return signed(r.ret5d,1,'%');},cls:function(r){return cls(r.ret5d);}}
  ];
  var PSI_COLS = [
    {t:'代码',f:codeCell},{t:'名称',f:nameCell},
    {t:'最新SI%',f:function(r){return fx(r.si,2);}},
    {t:'40日ΔSI',f:function(r){return signed(r.chg40,2,'pp');},cls:function(r){return cls(r.chg40);}},
    {t:'DTC(天)',f:function(r){return r.dtc!=null?fx(r.dtc,1):'—';}},
    {t:'5日涨跌',f:function(r){return signed(r.ret5d,1,'%');},cls:function(r){return cls(r.ret5d);}}
  ];
  if($('#t_pers_sr')) $('#t_pers_sr').innerHTML = tableHTML(pr.sr || [], PSR_COLS);
  if($('#t_pers_si')) $('#t_pers_si').innerHTML = tableHTML(pr.si || [], PSI_COLS);

  // 6. 港股专属：外资淡仓 vs 南向资金背离
  var dw = $('#hkDivWrap');
  if(dw){
    if(mkt === 'hk' && rad.hk_div){
      dw.style.display = '';
      var DIV_COLS = [
        {t:'代码',f:codeCell},{t:'名称',f:nameCell},
        {t:'淡仓SI%',f:function(r){return fx(r.si,2);}},
        {t:'南向持股%',f:function(r){return fx(r.conn,2);}},
        {t:'南向20日变',f:function(r){return signed(r.conn_chg20,2,'pp');},cls:function(r){return cls(r.conn_chg20);}},
        {t:'5日涨跌',f:function(r){return signed(r.ret5d,1,'%');},cls:function(r){return cls(r.ret5d);}}
      ];
      $('#t_hk_battle').innerHTML = tableHTML(rad.hk_div.battle || [], DIV_COLS);
      $('#t_hk_bear').innerHTML = tableHTML(rad.hk_div.bear || [], DIV_COLS);
    } else {
      dw.style.display = 'none';
    }
  }
}

function renderP1(){
  var hp=$('#hkusPanel'), cp=$('#cnPanel');
  if(mkt==='cn'){
    if(hp) hp.style.display='none';
    if(cp) cp.style.display='';
    renderCN();
    return;
  }
  if(hp) hp.style.display='';
  if(cp) cp.style.display='none';
  var d=DATA[mkt];if(!d)return;
  $('#asof1').innerHTML='<b>'+d.market+'</b> · 覆盖 '+d.n+' 只 · 日频截至 '+d.asof_daily+' · 淡仓截至 '+d.asof_si+(d.si_basis?' · '+d.si_basis:'');if(window.DeskHeader&&d.asof_daily){try{DeskHeader.init({asof:d.asof_daily});}catch(e){}}
  // 表格标题日期
  $('#date_daily').innerHTML='交易日 <b>'+esc(d.asof_daily)+'</b>';
  $('#date_si').innerHTML='结算日 <b>'+esc(d.asof_si)+'</b>';
  $('#date_mv').innerHTML='结算日 <b>'+esc(d.asof_si)+'</b>';
  var k=d.kpi||{};
  $('#kpis1').innerHTML=
    rankCard('沽空占比 TOP3',k.ratio,function(r){return fx(r.r,2)+'%';},function(){return '';})+
    rankCard('SI% 升幅 TOP3',k.si_up,function(r){return signed(r.sipct_chg,3,'pp');},function(r){return cls(r.sipct_chg);})+
    rankCard('SI% 降幅 TOP3',k.si_dn,function(r){return signed(r.sipct_chg,3,'pp');},function(r){return cls(r.sipct_chg);})+
    rankCard('淡仓市值增加 TOP3',k.mv_up,function(r){return signed(r.dval,1)+'M';},function(r){return cls(r.dval);})+
    rankCard('淡仓市值减少 TOP3',k.mv_dn,function(r){return signed(r.dval,1)+'M';},function(r){return cls(r.dval);});
  $('#t_daily_up').innerHTML=tableHTML(liquid(d.daily_up),DAILY_COLS);
  $('#t_daily_dn').innerHTML=tableHTML(liquid(d.daily_dn),DAILY_COLS);
  $('#t_si_up').innerHTML=tableHTML(d.si_up,SI_COLS);
  $('#t_si_dn').innerHTML=tableHTML(d.si_dn,SI_COLS);
  $('#t_mv_up').innerHTML=tableHTML(d.mv_up,MV_COLS);
  $('#t_mv_dn').innerHTML=tableHTML(d.mv_dn,MV_COLS);
  renderHalf();
  renderRadar(d);
  bindCodes();
  buildCodeLists();
  // redraw if currently shown
  if($('#chartArea').style.display!=='none')drawPage1();
}
function kpi(l,v,s){return '<div class="kpi"><div class="l">'+l+'</div><div class="v">'+v+'</div><div class="s">'+s+'</div></div>';}
function buildCodeLists(){
  if(mkt==='cn'){
    var nm=(CN_DATA&&CN_DATA.bt&&CN_DATA.bt.names)||{};
    var optsCN=Object.keys(nm).map(function(c){return '<option value="'+esc(c)+'">'+esc(c)+' '+esc(nm[c])+'</option>';}).join('');
    if($('#codeList2'))$('#codeList2').innerHTML=optsCN;
    return;
  }
  var d=DATA[mkt];if(!d)return;
  var codes=Object.keys(d.names);
  var opts=codes.map(function(c){return '<option value="'+esc(c)+'">'+esc(c)+' '+esc(d.names[c])+'</option>';}).join('');
  $('#codeList').innerHTML=opts; $('#codeList2').innerHTML=opts;
  // quick chips
  var quick=(d.bt&&d.bt.top10||[]).slice(0,5).map(function(x){return x.code;});
  $('#quickChips').innerHTML=quick.map(function(c){return '<span class="chip" data-code="'+esc(c)+'">'+esc(c)+'</span>';}).join('');
  $$('#quickChips .chip').forEach(function(el){el.onclick=function(){$('#stockInput').value=el.getAttribute('data-code');drawPage1();};});
}

/* ---------- PAGE 1 charts ---------- */
function setupRange(sel,cb){
  var rs=$(sel+' input[type=range]:first-of-type'), re=$(sel+' input[type=range]:last-of-type'), fill=$(sel+' .track-fill');
  function upd(){
    var a=+rs.value,b=+re.value;if(a>b){if(document.activeElement===rs)a=b;else b=a;}
    fill.style.left=a+'%';fill.style.width=(b-a)+'%';cb(a,b);
  }
  rs.oninput=upd;re.oninput=upd;upd();
}
// 沽空占比(列1)首个有效数据点位置(百分比)，作为图表默认起点。
// 这样默认只显示有沽空数据的区间(当前约近一年)；以后每日积累数据后起点自动前移、范围自动延长。
function shortStartPct(arr){
  if(!arr||!arr.length)return 0;
  for(var i=0;i<arr.length;i++){if(arr[i][1]!=null&&arr[i][1]!=='')return +(i/(arr.length-1)*100).toFixed(2);}
  return 0;
}
function drawPage1(){
  if(mkt==='cn')return;
  var d=DATA[mkt],code=normCode($('#stockInput').value,mkt);
  $('#stockInput').value=code;
  if(!d||!code){$('#chartEmpty').style.display='';$('#chartArea').style.display='none';$('#chartEmpty').textContent='输入代码后显示个股图表';return;}
  if(!d.chart){
    $('#chartEmpty').style.display='';$('#chartArea').style.display='none';
    $('#chartEmpty').textContent='正在按需加载个股历史走势数据…';
    ensureChartData(mkt, drawPage1);
    return;
  }
  if(!d.chart[code]){$('#chartEmpty').style.display='';$('#chartArea').style.display='none';$('#chartEmpty').textContent=d&&code?('未找到 '+code+' 的数据，请检查代码'):'输入代码后显示个股图表';return;}
  $('#chartEmpty').style.display='none';$('#chartArea').style.display='';
  $('#ctPrice').textContent=code+' '+(d.names[code]||'')+' · 股价走势';
  var arr1=d.chart[code], adjObj1=adjPriceSeries(arr1);
  if(adjObj1.events.length)$('#ctPrice').textContent+='（已自动前复权）';
  window._p1={code:code,arr:arr1,dates:d.chart_dates,adj:adjObj1.prices};
  var sp1=shortStartPct(arr1);
  $('#rsP1').value=sp1; $('#reP1').value=100;
  setupRange('#rangeP1',function(a,b){
    if(!window._p1)return;
    renderP1Charts(a,b);
  });
  renderP1Charts(+$('#rsP1').value,+$('#reP1').value);
}
function sliceRange(arr,dates,a,b){
  var n=dates.length,i0=Math.floor(a/100*(n-1)),i1=Math.ceil(b/100*(n-1));
  return {dates:dates.slice(i0,i1+1),rows:arr.slice(i0,i1+1),i0:i0,i1:i1};
}
function renderP1Charts(a,b){
  var p=window._p1;if(!p)return;
  var s=sliceRange(p.arr,p.dates,a,b);
  $('#rStart').textContent=s.dates[0]||'—';$('#rEnd').textContent=s.dates[s.dates.length-1]||'—';
  // 股价使用前复权序列（对全序列复权后再按区间切片，保证区间内连续）
  var price=(p.adj||s.rows.map(function(r){return r[0];})).slice(s.i0,s.i1+1);
  var shorts=s.rows.map(function(r){return r[1];});
  var ma5=maN(shorts,5);
  var vols=s.rows.map(function(r){return r[2];});
  mkChart('ecPrice',{
    animationDuration:400,grid:{left:52,right:18,top:34,bottom:34},
    tooltip:tipAxis(),legend:null,
    xAxis:ax({type:'category',data:s.dates,boundaryGap:false}),
    yAxis:ax({type:'value',scale:true}),
    series:[{name:'前复权收盘价',type:'line',data:price,showSymbol:false,smooth:true,connectNulls:true,lineStyle:{width:2,color:COL.blue},areaStyle:{color:'rgba(43,95,138,.08)'}}]
  });
  var isHK=mkt==='hk';
  // 说明：yAxis.name 与 legend 同置于右上角时会重叠，故移除 name，改由 legend 全权标注。
  mkChart('ecShort',{
    animationDuration:400,grid:{left:48,right:64,top:34,bottom:34},
    tooltip:tipAxis(),
    legend:{top:0,right:0,itemWidth:14,itemHeight:2,textStyle:{color:COL.ink3,fontSize:10},data:[
      {name:'沽空占比%',icon:'roundRect',itemStyle:{color:COL.up}},
      {name:'5日均线',icon:'roundRect',itemStyle:{color:COL.gold}},
      {name:'成交额'+(isHK?'(港元)':'(股数)'),icon:'roundRect',itemStyle:{color:'rgba(169,129,47,.55)'}}
    ]},
    xAxis:ax({type:'category',data:s.dates,boundaryGap:false}),
    yAxis:[ax({type:'value',scale:true,axisLabel:{color:COL.ink3,fontSize:10,formatter:function(v){return v+'%';}}}),ax({type:'value',splitLine:{show:false},axisLabel:{color:COL.ink3,fontSize:10,formatter:function(v){return v>=1e8?(v/1e8).toFixed(1)+'亿':(v>=1e4?(v/1e4).toFixed(0)+'万':v);}}})],
    series:[
      {name:'成交额'+(isHK?'(港元)':'(股数)'),type:'bar',yAxisIndex:1,data:vols,itemStyle:{color:'rgba(169,129,47,.30)'},barMaxWidth:6,z:1},
      {name:'沽空占比%',type:'line',yAxisIndex:0,data:shorts,showSymbol:false,smooth:true,lineStyle:{width:1.4,color:COL.up,opacity:.55},itemStyle:{color:COL.up},z:2},
      {name:'5日均线',type:'line',yAxisIndex:0,data:ma5,showSymbol:false,smooth:true,connectNulls:true,lineStyle:{width:2.2,color:COL.gold},itemStyle:{color:COL.gold},z:3}
    ]
  });
}

/* ---------- PAGE 2 (v2 三市场多因子模型与滚动回测) ---------- */
var FEAT_LABEL={
  si_pct:'淡仓占股本 SI%',d_si:'淡仓4周变动',d_si_4w:'淡仓4周变动',sr:'沽空占比%',sr_ma20:'20日均沽空占比',
  d_sr:'沽空占比变化',sr_shock:'沽空短期脉冲',sr_std20:'沽空占比波动率',d2c:'空头回补天数 DTC',
  conn:'港股通持股%',conn_chg20:'南向20日流向',mom:'动量20周',mom_12w_s1:'风控动量 12W-1W',
  vol:'波动率',vol_20d:'20日波动率',down_vol:'下行波动率',log_turn:'流动性规模',
  high60_prox:'60日高点回撤比',rev_1w:'1周短期反转',opt:'期权综合信号',
  sec_si_pct:'融券占流通%(SI%)',d_sec_4w:'融券4周增速',fin_flow_4w:'融资4周增速',
  fin_turn_4w:'融资4周换手热度',fin_ratio:'融资占流通市值%'
};
var OPT_LABEL={iv_skew_25d:'IV偏斜25Δ',term_slope:'期限结构',pcr_vol:'P/C成交比',pcr_oi:'P/C持仓比',pcr_doi:'P/C持仓变化',pcr_oi_delta:'Δ加权P/C',gex_per_oi:'单位GEX'};

function getP2Data(){
  if(mkt==='cn') return CN_DATA;
  return DATA[mkt];
}
function getP2Name(d, c){
  if(mkt==='cn') return (d&&d.bt&&d.bt.names&&d.bt.names[c]) || c;
  return (d&&d.names&&d.names[c]) || c;
}
function featLabel(bt, f){
  if(bt&&bt.feat_meta&&bt.feat_meta[f]&&bt.feat_meta[f].label) return bt.feat_meta[f].label;
  return FEAT_LABEL[f] || f;
}

function renderP2(){
  var d=getP2Data();
  if(!d||!d.bt){
    if($('#kpis2')) $('#kpis2').innerHTML=kpi('模型状态','加载中','请稍候或刷新数据');
    return;
  }
  var bt=d.bt;
  var mktTitle = mkt==='cn' ? 'A股' : (d.market || (mkt==='hk'?'港股':'美股'));
  var cfg = bt.cost_cfg || {cost_bps:20, borrow_ann:1.5, pct:10};
  $('#asof2').innerHTML='<b>'+esc(mktTitle)+'</b> · '+bt.n_codes+' 只活跃样本 · '+bt.n_weeks+' 周 · v2 零前视滚动回测';

  // 顶部 4 KPI（A股突出多头增强超额 + 多空胜率；港美股突出毛/净年化 + 夏普）
  var te=bt.test||{}, tr=bt.train||{};
  if(mkt==='cn'){
    var qSpread = (te.quintiles&&te.quintiles.length===5) ? (te.quintiles[4]-te.quintiles[0]) : 0;
    $('#kpis2').innerHTML=
      kpi('样本外多头增强',signed(te.excess_ann,1,'%'),'夏普 '+fx(te.excess_sharpe,2)+' · 回撤 '+fx(te.excess_mdd,1)+'%')+
      kpi('多空毛年化',signed(te.ann_return,1,'%'),'夏普 '+fx(te.sharpe,2)+' · 胜率 '+fx(te.win_rate,1)+'%')+
      kpi('周均单边换手',fx(te.avg_turn,1)+'%','含缓冲带降换手 · '+te.periods+' 期')+
      kpi('Q5−Q1 五分位差',signed(qSpread,2,'pp'),'市值+波动率双中性化');
  } else {
    $('#kpis2').innerHTML=
      kpi('样本外毛 / 净年化',signed(te.ann_return,1,'%')+' / '+signed(te.ann_net,1,'%'),'扣 '+cfg.cost_bps+'bp + '+cfg.borrow_ann+'%借券')+
      kpi('样本外毛 / 净夏普',fx(te.sharpe,2)+' / '+fx(te.sharpe_net,2),'最大回撤 '+fx(te.max_dd,1)+'%')+
      kpi('样本外胜率 / 换手',fx(te.win_rate,1)+'% / '+fx(te.avg_turn,1)+'%','滚动 '+te.periods+' 周 · 前'+cfg.pct+'%对冲')+
      kpi('多头增强超额',signed(te.excess_ann,1,'%'),'夏普 '+fx(te.excess_sharpe,2)+' · 相对等权');
  }

  // 净值曲线：训练期 + 样本外（连续拼接，展示毛净值、扣费净值、多头增强超额）
  function joinCurve(a, b){
    var x=(a||[]).slice(), y=(b||[]).slice();
    var base=x.length?x[x.length-1]:1;
    return x.concat(y.slice(1).map(function(v){return +(v*base).toFixed(4);}));
  }
  var cGross = joinCurve(tr.curve, te.curve);
  var cNet   = joinCurve(tr.curve_net, te.curve_net);
  var cEx    = joinCurve(tr.curve_excess, te.curve_excess);
  var splitIdx = (tr.curve||[]).length - 1;
  var wd = bt.wdates || [];
  var sp = bt.split_idx != null ? bt.split_idx : Math.floor(wd.length * 0.55);
  var xData = [];
  var trN = (tr.curve||[]).length;
  var teN = Math.max(0, (te.curve||[]).length - 1);
  for(var i=0;i<trN;i++) xData.push(wd[i]!=null?wd[i]:('第'+(i+1)+'期'));
  for(var j=0;j<teN;j++) xData.push(wd[sp+j]!=null?wd[sp+j]:('样'+(j+1)));
  while(xData.length<cGross.length) xData.push('第'+(xData.length+1)+'期');
  xData = xData.slice(0, cGross.length);

  var series = [
    {name:'多空毛净值',type:'line',data:cGross,showSymbol:false,smooth:true,lineStyle:{width:mkt==='cn'?1.8:2.2,color:COL.blue},areaStyle:mkt==='cn'?undefined:{color:'rgba(43,95,138,.07)'},
     markLine:{silent:true,symbol:'none',data:[{xAxis:splitIdx,label:{formatter:'样本外起点',fontSize:10,color:COL.ink3,position:'insideEndTop'},lineStyle:{color:COL.gold,type:'dashed',width:1.5}}]}},
    {name:'扣费净值',type:'line',data:cNet,showSymbol:false,smooth:true,lineStyle:{width:1.6,color:COL.down}},
    {name:'多头增强超额',type:'line',data:cEx,showSymbol:false,smooth:true,lineStyle:{width:mkt==='cn'?2.4:1.6,color:COL.gold,type:mkt==='cn'?'solid':'dashed'},areaStyle:mkt==='cn'?{color:'rgba(169,129,47,.09)'}:undefined}
  ];
  mkChart('ecBT',{
    animationDuration:380,grid:{left:52,right:22,top:34,bottom:44},
    tooltip:tipAxis(),
    legend:{top:0,right:0,itemWidth:14,itemHeight:2,textStyle:{color:COL.ink3,fontSize:10},data:['多空毛净值','扣费净值','多头增强超额']},
    xAxis:ax({type:'category',data:xData,boundaryGap:false,axisLabel:{color:COL.ink3,fontSize:9,interval:Math.max(0,Math.floor(xData.length/8)),showMinLabel:true,showMaxLabel:true,formatter:function(v){return v&&v.length>=10?v.slice(2):v;}}}),
    yAxis:ax({type:'value',scale:true,name:'净值'}),
    series:series
  });

  // Q1–Q5 五分位单调性展示条
  var qBar=$('#quintileBar');
  if(qBar){
    var qs = te.quintiles || [];
    if(qs.length===5){
      qBar.innerHTML='<div style="font-size:11.5px;color:var(--ink2);background:var(--bg2,rgba(128,128,128,.06));padding:8px 12px;border-radius:8px;display:flex;flex-wrap:wrap;gap:10px;align-items:center">'
        +'<b>样本外五分位周均收益（Q1最看空 → Q5最看好）：</b>'
        +qs.map(function(v,idx){return '<span>Q'+(idx+1)+' <b class="'+cls(v)+'">'+signed(v,2,'%')+'</b></span>';}).join(' · ')
        +'</div>';
    } else {
      qBar.innerHTML='';
    }
  }

  function statHTML(s){return [
    ['多空毛年化',signed(s.ann_return,1,'%')],
    ['扣费净年化',signed(s.ann_net,1,'%')],
    ['毛 / 净夏普',fx(s.sharpe,2)+' / '+fx(s.sharpe_net,2)],
    ['胜率 / 换手',fx(s.win_rate,1)+'% / '+fx(s.avg_turn,1)+'%'],
    ['最大回撤',signed(s.max_dd,1,'%')],
    ['多头增强年化',signed(s.excess_ann,1,'%')],
    ['增强夏普',fx(s.excess_sharpe,2)],
    ['周均多 / 空',signed(s.avg_long,2,'%')+' / '+signed(s.avg_short,2,'%')]
  ].map(function(x){
    var c0 = x[1].indexOf('-')===0?-1:(x[1].indexOf('+')===0?1:0);
    return '<div class="stat"><span class="k">'+x[0]+'</span><span class="v '+cls(c0)+'">'+x[1]+'</span></div>';
  }).join('');}
  $('#btTrain').innerHTML=statHTML(tr);
  $('#btTest').innerHTML=statHTML(te);

  // 因子 IC 与权重表（增加训练IC、样本外IC、年化IR）
  var feats=bt.feats||Object.keys(bt.ic||{});
  var rows=feats.map(function(f){
    return {f:f, tic:(bt.train_ic||{})[f], eic:(bt.test_ic||{})[f], ir:(bt.ic_ir||{})[f], w:(bt.weights||{})[f]};
  });
  $('#icTable').innerHTML='<div class="ct" style="font-size:11.5px;font-weight:700;color:var(--ink2);margin-bottom:6px">因子 Rank IC（训练 / 样本外）与最新权重</div>'+
    tableHTML(rows,[
      {t:'因子',f:function(r){return esc(featLabel(bt,r.f));}},
      {t:'训练IC',f:function(r){return signed(r.tic,3);},cls:function(r){return cls(r.tic);}},
      {t:'样本外IC',f:function(r){return signed(r.eic,3);},cls:function(r){return cls(r.eic);}},
      {t:'年化IR',f:function(r){return signed(r.ir,2);},cls:function(r){return cls(r.ir);}},
      {t:'权重',f:function(r){return signed(r.w,3);},cls:function(r){return cls(r.w);}}
    ]);

  var noteMap = {
    hk: '<b>港股 v2 模型说明：</b>覆盖近 20 日日均成交额 ≥1000 万港币的 '+bt.n_codes+' 只港股，淡仓 SI% 已按 H 股流通股本校准，修复了原版空头回补天数（DTC）缺失问题，并用南向 20 日流向与风控动量（12W剔除近1W）替代原始噪音因子。Rank-Gaussian 标准化 + 扩展窗口收缩 IC_IR + 缓冲带将周均单边换手压至 '+fx(te.avg_turn,1)+'%，扣 25bp 交易成本与 1.5% 借券费后样本外净夏普仍达 '+fx(te.sharpe_net,2)+'。',
    us: '<b>美股 v2 模型说明：</b>覆盖 '+bt.n_codes+' 只高流动性标普500∪纳指100 成分股。针对美股 FINRA Short Volume 由做市商流动性提供主导的特性，引入沽空占比均值/波动率、流动性规模、60日高点回撤比与下行波动率，样本外五分位（Q1→Q5）严格单调递增，样本外夏普较旧版（0.29）提升至 '+fx(te.sharpe,2)+'，最大回撤收窄一半以上。',
    cn: '<b>A 股两融 v2 模型说明：</b>基于近 2 年（'+bt.n_weeks+' 周）东财全市场前 350 活跃两融纯股票（剔除 ETF）点时间截面构建。通过「融资余额 / 融资占流通市值%」反推时点流通市值，构造 <b>A 股版 SI%（融券占流通市值%）</b>、融券 4 周增速、融资 4 周增速、融资 4 周换手热度等 6 个因子，并进行 <b>Barra 市值 + 波动率双中性化</b>以剥离大小盘与风格 beta。6 个因子样本内外方向 100% 一致；鉴于 A 股个股融券券源有限，实盘更推荐看<b>多头增强超额（样本外年化 '+signed(te.excess_ann,1,'%')+'，夏普 '+fx(te.excess_sharpe,2)+'）</b>。'
  };
  $('#btNote').innerHTML = (noteMap[mkt] || '') + '<div class="l1-banner" style="margin-top:8px"><b>风控提示：</b>当前样本外周期约 9–10 个月（'+te.periods+' 周），已扣除双边交易成本（'+cfg.cost_bps+'bp）与空头借券年化费率（'+cfg.borrow_ann+'%），但实盘仍需关注极端逼空与涨跌停流动性冲击。</div>';

  // ===== 期权因子历史训练与回测（仅港/美股显示） =====
  var optWrap=$('#optSecWrap');
  if(optWrap){
    if(mkt==='cn'){
      optWrap.style.display='none';
    } else {
      optWrap.style.display='';
      var om=bt.opt_meta||{};
      var ob=d.opt_bt||{};
      var ofacs=om.factors||Object.keys(om.ic||{});
      var orows=ofacs.map(function(f){return {f:f,ic:(om.ic||{})[f],tic:(om.train_ic||{})[f],w:(om.weights||{})[f]};});
      var OLABEL={iv_skew_25d:'IV 偏斜(25Δ RR)',term_slope:'期限结构斜率',pcr_vol:'P/C 成交比',pcr_oi:'P/C 持仓比',pcr_doi:'P/C 持仓变化',pcr_oi_delta:'Δ加权 P/C OI',gex_per_oi:'单位持仓 GEX'};
      $('#optFactorTable').innerHTML='<div class="ct" style="font-size:11.5px;font-weight:700;color:var(--ink2);margin-bottom:6px">期权因子 · 样本内/外 IC 与信号权重</div>'+
        tableHTML(orows,[
          {t:'因子',f:function(r){return esc(OLABEL[r.f]||r.f);}},
          {t:'训练IC',f:function(r){return signed(r.tic,3);},cls:function(r){return cls(r.tic);}},
          {t:'样本外IC',f:function(r){return signed(r.ic,3);},cls:function(r){return cls(r.ic);}},
          {t:'信号权重',f:function(r){return signed(r.w,3);},cls:function(r){return cls(r.w);}}
        ]);
      var oc=ob.curve||[];
      var odates=ob.dates||oc.map(function(_,i){return '第'+(i+1)+'期';});
      mkChart('ecOptBT',{
        animationDuration:380,grid:{left:52,right:18,top:30,bottom:44},
        tooltip:tipAxis(),
        xAxis:ax({type:'category',data:odates,boundaryGap:false,axisLabel:{color:COL.ink3,fontSize:9,interval:Math.max(0,Math.floor(odates.length/6)),showMinLabel:true,showMaxLabel:true,formatter:function(v){return v&&v.length>=10?v.slice(2):v;}}}),
        yAxis:ax({type:'value',scale:true,name:'净值'}),
        series:[{name:'期权信号净值',type:'line',data:oc,showSymbol:false,smooth:true,lineStyle:{width:2.2,color:COL.purple},areaStyle:{color:'rgba(91,74,138,.08)'}}]
      });
      $('#optStat').innerHTML='<div class="scorerow" style="grid-template-columns:repeat(4,1fr)">'+
        '<div class="stat"><span class="k">历史事件</span><span class="v">'+fx(ob.n_events,0)+'</span></div>'+
        '<div class="stat"><span class="k">滚动胜率</span><span class="v '+cls((ob.win_rate||0)-50)+'">'+fx(ob.win_rate,1)+'%</span></div>'+
        '<div class="stat"><span class="k">年化收益</span><span class="v '+cls(ob.ann_return)+'">'+signed(ob.ann_return,1,'%')+'</span></div>'+
        '<div class="stat"><span class="k">夏普</span><span class="v">'+fx(ob.sharpe,2)+'</span></div></div>';
      var bk=ob.buckets||[];
      var bkHTML=bk.length?('<div style="font-size:11px;color:var(--ink3);margin-top:8px">按期权信号分五档的 10 日平均收益（Q1 最低 → Q5 最高）： '+bk.map(function(b){return 'Q'+b.q+' <b class="'+cls(b.avg_r10)+'">'+signed(b.avg_r10,2,'%')+'</b>';}).join(' · ')+'</div>'):'';
      $('#optNote').innerHTML='<b>数据与训练：</b>港股使用 HKEX 每日衍生品报告的历史期权链，逐日提取行权价、到期日、未平仓量、隐含波动率与期限结构，计算 25Δ 风险反转、P/C 比与 GEX（'+fx(om.n_train||726,0)+' 训练 + '+fx(om.n_test||312,0)+' 样本外事件）；当前实盘截面以 15% 权重融入综合评分。'+bkHTML;
    }
  }

  // TOP10 / BOT10（按当前市场展示权重最大的 3 个核心因子 Z 分）
  var topFeats = feats.slice().sort(function(a,b){return Math.abs((bt.weights||{})[b]||0)-Math.abs((bt.weights||{})[a]||0);}).slice(0,3);
  function scoreCols(){
    var cols = [
      {t:'代码',f:codeCell},{t:'名称',f:nameCell},
      {t:'综合分',f:function(r){return signed(r.score,3);},cls:function(r){return cls(r.score);}}
    ];
    topFeats.forEach(function(fk){
      var lbl = featLabel(bt, fk).replace(/（.*?）|\(.*?\)/g,'').slice(0,7);
      var wSign = ((bt.weights||{})[fk]||0) >= 0 ? 1 : -1;
      cols.push({
        t: lbl+'Z',
        f: function(r){return (r.z&&r.z[fk]!=null)?signed(r.z[fk],2):'—';},
        cls: function(r){return (r.z&&r.z[fk]!=null)?cls(r.z[fk]*wSign):'';}
      });
    });
    return cols;
  }
  function decorate(x){var o=Object.assign({},x);o.c=x.code;o.n=getP2Name(d,x.code);return o;}
  $('#t_top').innerHTML=tableHTML((bt.top10||[]).map(decorate),scoreCols());
  $('#t_bot').innerHTML=tableHTML((bt.bot10||[]).map(decorate),scoreCols());
  bindCodes($('#p2'));
  buildCodeLists();
  if($('#chartArea2').style.display!=='none') drawPage2();

  if(window.L2Cost&&document.getElementById('l2CostShort')){
    var gAnn = mkt==='cn' ? (te.excess_ann||10) : ((te&&isFinite(te.ann_return))?Math.min(Math.max(te.ann_return,-50),120):20);
    var mTurn = Math.round((te.avg_turn||20) * 4.33);
    window.L2Cost.mountCalculator('l2CostShort',{market:mkt==='cn'?'a':mkt,grossAnnPct:gAnn,grossVolPct:14,monthlyTurnoverPct:mTurn,shortWeight:mkt==='cn'?0.5:1.0});
  }
}

function drawPage2(){
  var d=getP2Data();
  var code=normCode($('#stockInput2').value,mkt);
  $('#stockInput2').value=code;
  if(!d||!code){
    $('#chartEmpty2').style.display='';$('#chartArea2').style.display='none';
    $('#chartEmpty2').textContent='输入代码后显示个股图表与逐因子评分';
    return;
  }
  // A股 Page 2 个股评分透视：直连东财画近120日走势 + 展示全部 6 因子打分
  if(mkt==='cn'){
    $('#chartEmpty2').style.display='none'; $('#chartArea2').style.display='';
    if($('#rangeP2Wrap')) $('#rangeP2Wrap').style.display='none';
    renderScoreDetail(code, d);
    var nm = getP2Name(d, code);
    $('#ctP2Price').textContent = code + ' ' + nm + ' · 近 120 日收盘价（实时）';
    $('#ctP2Data').textContent = code + ' ' + nm + ' · 融资余额（亿）与融券余额（千万）';
    var url = 'https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPTA_WEB_RZRQ_GGMX&columns=SCODE,SECNAME,DATE,RZYE,RQYE,SPJ&pageSize=120&pageNumber=1&sortColumns=DATE&sortTypes=-1&source=WEB&filter=(SCODE=%22'+code+'%22)';
    fetch(url).then(function(r){return r.json();}).then(function(j){
      var rows = ((j&&j.result&&j.result.data)||[]).slice().reverse();
      if(!rows.length) return;
      var dts = rows.map(function(r){return (r.DATE||'').slice(0,10);});
      mkChart('ecP2Price',{
        animationDuration:350,grid:{left:50,right:16,top:28,bottom:30},tooltip:tipAxis(),
        xAxis:ax({type:'category',data:dts,boundaryGap:false}),yAxis:ax({type:'value',scale:true}),
        series:[{name:'收盘价',type:'line',data:rows.map(function(r){return r.SPJ!=null?+r.SPJ:null;}),showSymbol:false,smooth:true,lineStyle:{width:2,color:COL.blue},areaStyle:{color:'rgba(43,95,138,.08)'}}]
      });
      mkChart('ecP2Data',{
        animationDuration:350,grid:{left:48,right:48,top:34,bottom:30},tooltip:tipAxis(),
        legend:{top:0,right:0,itemWidth:14,itemHeight:2,textStyle:{color:COL.ink3,fontSize:10},data:['融资余额(亿)','融券余额(千万)']},
        xAxis:ax({type:'category',data:dts,boundaryGap:false}),
        yAxis:[ax({type:'value',name:'融资(亿)',scale:true}),ax({type:'value',name:'融券(千万)',scale:true,splitLine:{show:false}})],
        series:[
          {name:'融资余额(亿)',type:'line',yAxisIndex:0,data:rows.map(function(r){return r.RZYE!=null?+(r.RZYE/1e8).toFixed(2):null;}),showSymbol:false,smooth:true,lineStyle:{width:2,color:COL.up}},
          {name:'融券余额(千万)',type:'line',yAxisIndex:1,data:rows.map(function(r){return r.RQYE!=null?+(r.RQYE/1e7).toFixed(2):null;}),showSymbol:false,smooth:true,lineStyle:{width:1.6,color:COL.purple,type:'dashed'}}
        ]
      });
    }).catch(function(){});
    return;
  }

  if($('#rangeP2Wrap')) $('#rangeP2Wrap').style.display='';
  if(!d.chart){
    $('#chartEmpty2').style.display='';$('#chartArea2').style.display='none';
    $('#chartEmpty2').textContent='正在按需加载个股历史走势数据…';
    ensureChartData(mkt, drawPage2);
    return;
  }
  if(!d.chart[code]){$('#chartEmpty2').style.display='';$('#chartArea2').style.display='none';$('#chartEmpty2').textContent='未找到 '+code;return;}
  $('#chartEmpty2').style.display='none';$('#chartArea2').style.display='';
  var arr2=d.chart[code];
  window._p2={code:code,arr:arr2,dates:d.chart_dates,adj:adjPriceSeries(arr2).prices};
  var sp2=shortStartPct(arr2);
  $('#rsP2').value=sp2; $('#reP2').value=100;
  setupRange('#rangeP2',function(a,b){renderP2Charts(a,b);});
  renderP2Charts(+$('#rsP2').value,+$('#reP2').value);
  renderScoreDetail(code,d);
}

function renderP2Charts(a,b){
  var p=window._p2;if(!p)return;
  var s=sliceRange(p.arr,p.dates,a,b);
  $('#rStart2').textContent=s.dates[0]||'—';$('#rEnd2').textContent=s.dates[s.dates.length-1]||'—';
  var price=(p.adj||s.rows.map(function(r){return r[0];})).slice(s.i0,s.i1+1);
  var shorts=s.rows.map(function(r){return r[1];});
  var conn=s.rows.map(function(r){return r[3];});
  var siarr=s.rows.map(function(r){return r[4];});
  var isHK=mkt==='hk';
  var series=[
    {name:'沽空占比%',type:'line',yAxisIndex:0,data:shorts,showSymbol:false,smooth:true,lineStyle:{width:1.6,color:COL.up},itemStyle:{color:COL.up}}
  ];
  var lnames=[{name:'沽空占比%',icon:'roundRect',itemStyle:{color:COL.up}}];
  if(isHK){series.push({name:'港股通持股%',type:'line',yAxisIndex:1,data:conn,showSymbol:false,smooth:true,lineStyle:{width:1.6,color:COL.gold},itemStyle:{color:COL.gold}});lnames.push({name:'港股通持股%',icon:'roundRect',itemStyle:{color:COL.gold}});}
  series.push({name:'淡仓占比SI%',type:'line',yAxisIndex:0,data:siarr,showSymbol:false,smooth:true,lineStyle:{width:1.6,color:COL.purple,type:'dashed'},itemStyle:{color:COL.purple}});
  lnames.push({name:'淡仓占比SI%',icon:'roundRect',itemStyle:{color:COL.purple}});
  $('#ctP2Price').textContent=p.code+' '+getP2Name(DATA[mkt],p.code)+' · 前复权收盘价';
  mkChart('ecP2Price',{
    animationDuration:380,grid:{left:50,right:16,top:30,bottom:30},tooltip:tipAxis(),
    xAxis:ax({type:'category',data:s.dates,boundaryGap:false}),yAxis:ax({type:'value',scale:true}),
    series:[{name:'收盘价',type:'line',data:price,showSymbol:false,smooth:true,connectNulls:true,lineStyle:{width:2,color:COL.blue},areaStyle:{color:'rgba(43,95,138,.08)'}}]
  });
  var opt=(DATA[mkt]&&DATA[mkt].options||{})[p.code];
  var tail=opt?(' · 期权 P/C='+opt.pcr+' · ΔOI 偏斜='+opt.doi):'';
  $('#ctP2Data').textContent=p.code+' · 核心指标走势'+(isHK?'（沽空占比 / 港股通持股 / 淡仓SI）':'（沽空占比 / 淡仓SI）')+tail;
  mkChart('ecP2Data',{
    animationDuration:380,grid:{left:48,right:48,top:34,bottom:30},tooltip:tipAxis(),
    legend:{top:0,right:0,itemWidth:14,itemHeight:2,textStyle:{color:COL.ink3,fontSize:10},data:lnames},
    xAxis:ax({type:'category',data:s.dates,boundaryGap:false}),
    yAxis:[ax({type:'value',name:'沽空%',scale:true}),ax({type:'value',name:'港股通%',scale:true,splitLine:{show:false}})],
    series:series
  });
}

function renderScoreDetail(code,d){
  var bt=d&&d.bt;
  var box=$('#scoreDetail');
  if(!bt){box.innerHTML='';return;}
  var item=null;
  ((bt.top10||[]).concat(bt.bot10||[])).forEach(function(x){if(x.code===code)item=x;});
  // 若不在 TOP10/BOT10，从全市场 scores_map 中恢复完整逐因子分数！
  var feats = bt.feats || [];
  if(!item && bt.scores_map && bt.scores_map[code]){
    var sm = bt.scores_map[code];
    var zObj = {};
    feats.forEach(function(f, idx){ zObj[f] = (sm[1] && idx < sm[1].length) ? sm[1][idx] : null; });
    item = {code: code, score: sm[0], z: zObj, opt_detail: {}};
  }
  if(!item){
    box.innerHTML='<div class="note">该代码不在当前流动性达标模型样本内（港美股要求近 20 日均成交额 ≥1000 万本币，A股覆盖两融活跃前 350 纯股票）。</div>';
    return;
  }
  var rows = feats.map(function(f){ return {f:f, z:(item.z||{})[f]}; });
  var om = bt.opt_meta || {};
  var optDetail = item.opt_detail || {};
  if(mkt!=='cn' && optDetail && Object.keys(optDetail).length){
    var s=0, wt=0;
    Object.keys(optDetail).forEach(function(f){
      var z=optDetail[f]; if(z==null)return;
      var w=(om.weights||{})[f]||0; s+=w*z; wt+=Math.abs(w);
    });
    rows.push({f:'opt', z: wt ? s/wt : null});
  }
  var mktTag = mkt==='cn' ? 'A股两融 v2（市值+波动率双中性）' : (mkt==='hk' ? '港股 v2（H股流通股本校准）' : '美股 v2');
  var html='<div class="sh" style="margin:6px 0"><span class="en">Factor Score</span><h2 style="font-size:15px">'+esc(code)+' '+esc(getP2Name(d,code))+' · 因子打分</h2><div class="line"></div></div>';
  html+='<div style="display:flex;align-items:center;gap:14px;margin-bottom:10px"><div><div class="l" style="font-size:11px;color:var(--ink3)">综合分数</div><div style="font-size:26px;font-weight:700" class="'+cls(item.score)+'">'+signed(item.score,3)+'</div></div>'+
    '<div style="flex:1"><div class="tagline">'+esc(mktTag)+' · 正分偏多、负分偏空 · Rank-Z × 收缩滚动 IC_IR 权重</div></div></div>';
  html+=tableHTML(rows,[
    {t:'因子',f:function(r){return esc(featLabel(bt,r.f));}},
    {t:'Rank-Z 分数',f:function(r){return r.z==null?'—':signed(r.z,3);},cls:function(r){return cls(r.z);}},
    {t:'模型权重',f:function(r){return signed((bt.weights||{})[r.f],3);},cls:function(r){return cls((bt.weights||{})[r.f]);}},
    {t:'得分贡献',f:function(r){var w=(bt.weights||{})[r.f]||0;var v=r.z==null?null:w*r.z;return v==null?'—':signed(v,3);},cls:function(r){var w=(bt.weights||{})[r.f]||0;return cls(w*(r.z||0));}}
  ]);
  if(mkt!=='cn' && optDetail && Object.keys(optDetail).length){
    var ofs=Object.keys(optDetail).map(function(f){return {f:f,z:optDetail[f],w:(om.weights||{})[f]||0};});
    html+='<div class="sh" style="margin:14px 0 4px"><span class="en">Options Breakdown</span><h2 style="font-size:13px">期权因子明细（样本外 IC 加权）</h2><div class="line"></div></div>';
    html+=tableHTML(ofs,[
      {t:'期权因子',f:function(r){return esc(OPT_LABEL[r.f]||r.f);}},
      {t:'Z 分数',f:function(r){return r.z==null?'—':signed(r.z,3);},cls:function(r){return cls(r.z);}},
      {t:'IC 权重',f:function(r){return signed(r.w,3);},cls:function(r){return cls(r.w);}},
      {t:'贡献',f:function(r){return r.z==null?'—':signed(r.w*r.z,3);},cls:function(r){return cls(r.w*(r.z||0));}}
    ]);
  }
  box.innerHTML=html;
}


/* ---------- A股 融资融券全景（参考 margin.html 核心内容 + 融券直接空头 + 任意个股实时透视） ---------- */
function renderCN(){
  var d = CN_DATA;
  if(!d || !d.market){
    if($('#cnLead')) $('#cnLead').innerHTML = '<span class="dg-desc">A 股两融数据加载中或暂不可用…</span>';
    return;
  }
  var m = d.market;
  $('#asof1').innerHTML = '<b>A股两融</b> · 数据截至 ' + esc(m.date || '') + ' · 更新 ' + esc((d.generated_at || '').slice(5));

  // 1. 5 张核心 KPI 卡
  $('#cnKpis').innerHTML =
    kpi('两融余额', fx(m.total, 0) + '亿', '3年分位 ' + (m.pct != null ? m.pct + '%' : '—')) +
    kpi('融资 / 融券余额', fx(m.fin, 0) + ' / ' + fx(m.sec, 1) + '亿', '融券占两融 ' + (m.total ? fx(m.sec / m.total * 100, 2) + '%' : '—')) +
    kpi('融资 / 流通市值', m.fin_ratio != null ? fx(m.fin_ratio, 2) + '%' : '—', '3年分位 ' + (m.ratio_pct != null ? m.ratio_pct + '%' : '—')) +
    kpi('最新一日净买入', signed(m.net1, 1, '亿'), '融资买入 ' + fx(m.buy, 0) + '亿') +
    kpi('5日 / 20日净买入', signed(m.net5, 0) + ' / ' + signed(m.net20, 0) + '亿', '融资余额边际变动');

  // 2. 自动摘要条
  var inds = (d.industry || []).filter(function(r){ return r.net5 != null; }).slice().sort(function(a,b){ return b.net5 - a.net5; });
  var leadParts = [];
  if(m.net5 != null) leadParts.push('近 5 日融资' + (m.net5 >= 0 ? '净买入 ' : '净卖出 ') + fx(Math.abs(m.net5), 0) + ' 亿元，20 日' + (m.net20 >= 0 ? '净买入 ' : '净卖出 ') + fx(Math.abs(m.net20 || 0), 0) + ' 亿元');
  if(inds.length >= 6){
    leadParts.push('加仓最多行业：' + inds.slice(0,3).map(function(r){ return r.name + '(' + signed(r.net5,1) + '亿)'; }).join('、'));
    leadParts.push('减仓最多行业：' + inds.slice(-3).reverse().map(function(r){ return r.name + '(' + signed(r.net5,1) + '亿)'; }).join('、'));
  }
  var levCls = (m.ratio_pct != null && m.ratio_pct >= 80) ? 'up' : ((m.net5 || 0) < -50 ? 'down' : 'flat');
  var levTag = (m.ratio_pct != null && m.ratio_pct >= 80) ? '杠杆偏高' : ((m.net5 || 0) >= 50 ? '杠杆加仓' : ((m.net5 || 0) <= -50 ? '杠杆撤退' : '两融平稳'));
  $('#cnLead').className = 'degross-bar ' + levCls;
  $('#cnLead').innerHTML = '<span class="dg-pill">' + levTag + '</span><span class="dg-desc">' + esc(leadParts.join('；') + '。') + '</span>';

  // 3. 三大全市场图表
  if(m.dates && m.dates.length){
    mkChart('ecCnTotal',{
      animationDuration:350, grid:{left:54,right:50,top:30,bottom:28}, tooltip:tipAxis(),
      legend:{top:0,right:0,itemWidth:14,itemHeight:2,textStyle:{color:COL.ink3,fontSize:10.5},data:['两融余额(亿)','沪深300']},
      xAxis:ax({type:'category',data:m.dates,boundaryGap:false,axisLabel:{color:COL.ink3,fontSize:9.5,formatter:function(v){return v.slice(2);}}}),
      yAxis:[ax({type:'value',scale:true,axisLabel:{color:COL.ink3,fontSize:10}}),ax({type:'value',scale:true,splitLine:{show:false},axisLabel:{color:COL.ink3,fontSize:10}})],
      series:[
        {name:'两融余额(亿)',type:'line',yAxisIndex:0,data:m.total_s,showSymbol:false,smooth:true,lineStyle:{width:2.2,color:COL.up},areaStyle:{color:'rgba(200,50,43,.08)'}},
        {name:'沪深300',type:'line',yAxisIndex:1,data:m.idx_s,showSymbol:false,smooth:true,lineStyle:{width:1.6,color:COL.ink3,type:'dashed'}}
      ]
    });
    var n120 = Math.min(120, m.dates.length);
    var netSlice = (m.net_s || []).slice(-n120);
    mkChart('ecCnNet',{
      animationDuration:350, grid:{left:46,right:16,top:20,bottom:28}, tooltip:tipAxis(),
      xAxis:ax({type:'category',data:m.dates.slice(-n120),axisLabel:{color:COL.ink3,fontSize:9.5,formatter:function(v){return v.slice(5);}}}),
      yAxis:ax({type:'value',scale:true}),
      series:[{name:'融资净买入(亿)',type:'bar',barMaxWidth:7,
        data:netSlice.map(function(v){return {value:v,itemStyle:{color:v>=0?'rgba(200,50,43,.78)':'rgba(31,138,95,.75)'}};})}]
    });
    mkChart('ecCnRatio',{
      animationDuration:350, grid:{left:44,right:46,top:28,bottom:28}, tooltip:tipAxis(),
      legend:{top:0,right:0,itemWidth:14,itemHeight:2,textStyle:{color:COL.ink3,fontSize:10},data:['融资/流通市值%','融券余额(亿)']},
      xAxis:ax({type:'category',data:m.dates,boundaryGap:false,axisLabel:{color:COL.ink3,fontSize:9.5,formatter:function(v){return v.slice(2);}}}),
      yAxis:[ax({type:'value',scale:true,axisLabel:{color:COL.ink3,fontSize:10,formatter:function(v){return v+'%';}}}),ax({type:'value',scale:true,splitLine:{show:false},axisLabel:{color:COL.ink3,fontSize:10}})],
      series:[
        {name:'融资/流通市值%',type:'line',yAxisIndex:0,data:m.ratio_s,showSymbol:false,smooth:true,lineStyle:{width:2,color:COL.blue}},
        {name:'融券余额(亿)',type:'line',yAxisIndex:1,data:m.sec_s,showSymbol:false,smooth:true,lineStyle:{width:1.6,color:COL.purple,type:'dashed'}}
      ]
    });
  }

  // 4. 分市场表
  $('#t_cn_mkt').innerHTML = tableHTML(d.by_market || [], [
    {t:'市场',f:function(r){return '<b>'+esc(r.name)+'</b>';}},
    {t:'融资余额(亿)',f:function(r){return fx(r.fin,0);}},
    {t:'融券余额(亿)',f:function(r){return fx(r.sec,1);}},
    {t:'占流通市值%',f:function(r){return r.ratio!=null?fx(r.ratio,2)+'%':'—';}},
    {t:'最新融资买入(亿)',f:function(r){return fx(r.buy,0);}},
    {t:'近5日变动(亿)',f:function(r){return signed(r.chg5,1);},cls:function(r){return cls(r.chg5);}}
  ]);

  // 5. 行业融资净买入（柱状图 + 表）
  var indTop = inds.slice().reverse();
  if(indTop.length){
    mkChart('ecCnInd',{
      animationDuration:350, grid:{left:76,right:44,top:10,bottom:22},
      tooltip:{trigger:'axis',axisPointer:{type:'shadow'},backgroundColor:'rgba(16,20,24,.92)',borderWidth:0,textStyle:{color:'#fff',fontSize:11.5}},
      xAxis:ax({type:'value',axisLabel:{color:COL.ink3,fontSize:10}}),
      yAxis:ax({type:'category',data:indTop.map(function(x){return x.name;}),splitLine:{show:false},axisLabel:{color:COL.ink2,fontSize:10.5}}),
      series:[{name:'5日净买入(亿)',type:'bar',barMaxWidth:10,
        data:indTop.map(function(x){return {value:x.net5,itemStyle:{color:x.net5>=0?'rgba(200,50,43,.80)':'rgba(31,138,95,.75)',borderRadius:x.net5>=0?[0,3,3,0]:[3,0,0,3]}};})}]
    });
  }
  $('#t_cn_ind').innerHTML = tableHTML(inds, [
    {t:'行业',f:function(r){return esc(r.name);}},
    {t:'融资余额(亿)',f:function(r){return fx(r.fin,0);}},
    {t:'融券(亿)',f:function(r){return fx(r.sec,1);}},
    {t:'占流通%',f:function(r){return fx(r.ratio,2);}},
    {t:'5日净买',f:function(r){return signed(r.net5,1);},cls:function(r){return cls(r.net5);}},
    {t:'20日净买',f:function(r){return signed(r.net20,1);},cls:function(r){return cls(r.net20);}}
  ]);

  // 6. 概念板块（支持搜索过滤）
  function drawConcepts(q){
    var all = (d.concept || []).filter(function(r){ return r.net5 != null && (!q || String(r.name||'').indexOf(q) >= 0); });
    var up = all.slice().sort(function(a,b){return b.net5 - a.net5;}).slice(0,12);
    var dn = all.slice().sort(function(a,b){return a.net5 - b.net5;}).slice(0,12);
    var cols = [
      {t:'概念板块',f:function(r){return esc(r.name);}},
      {t:'融资余额(亿)',f:function(r){return fx(r.fin,0);}},
      {t:'占流通%',f:function(r){return fx(r.ratio,2);}},
      {t:'5日净买',f:function(r){return signed(r.net5,1);},cls:function(r){return cls(r.net5);}},
      {t:'20日净买',f:function(r){return signed(r.net20,1);},cls:function(r){return cls(r.net20);}}
    ];
    $('#t_cn_con_up').innerHTML = tableHTML(up, cols);
    $('#t_cn_con_dn').innerHTML = tableHTML(dn, cols);
    $('#cnConceptInfo').textContent = '匹配 ' + all.length + ' 个概念';
  }
  drawConcepts(($('#cnConceptSearch') && $('#cnConceptSearch').value.trim()) || '');
  if($('#cnConceptSearch')) $('#cnConceptSearch').oninput = function(){ drawConcepts(this.value.trim()); };

  // 7. A股核心科技股 + 4 张个股多空榜
  function cnCodeCell(r){
    var c6 = String(r.code || '').replace(/\D/g, '').slice(0,6);
    return '<span class="code cn-code" data-cncode="'+esc(c6)+'">'+esc(c6)+'</span>';
  }
  $('#t_cn_tech').innerHTML = tableHTML(d.tech || [], [
    {t:'代码',f:cnCodeCell},{t:'名称',f:function(r){return esc(r.name);}},
    {t:'细分',f:function(r){return esc(r.sub||'—');}},
    {t:'融资余额(亿)',f:function(r){return fx(r.fin,1);}},
    {t:'融券(亿)',f:function(r){return fx(r.sec,2);}},
    {t:'占流通%',f:function(r){return fx(r.ratio,2);}},
    {t:'5日净买',f:function(r){return signed(r.net5,2);},cls:function(r){return cls(r.net5);}},
    {t:'20日余额%',f:function(r){return signed(r.chg20,1,'%');},cls:function(r){return cls(r.chg20);}},
    {t:'5日涨跌',f:function(r){return signed(r.ret5,1,'%');},cls:function(r){return cls(r.ret5);}}
  ]);

  var rank = d.rank || {};
  var BUY_COLS = [
    {t:'代码',f:cnCodeCell},{t:'名称',f:function(r){return esc(r.name);}},
    {t:'融资余额(亿)',f:function(r){return fx(r.fin,1);}},
    {t:'占流通%',f:function(r){return r.ratio!=null?fx(r.ratio,2):'—';}},
    {t:'5日净买(亿)',f:function(r){return signed(r.net5,2);},cls:function(r){return cls(r.net5);}},
    {t:'5日涨跌',f:function(r){return signed(r.ret5,1,'%');},cls:function(r){return cls(r.ret5);}}
  ];
  $('#t_cn_buy').innerHTML = tableHTML(rank.buy_stock || rank.buy || [], BUY_COLS);
  $('#t_cn_sell').innerHTML = tableHTML(rank.sell_stock || rank.sell || [], BUY_COLS);

  var SEC_COLS = [
    {t:'代码',f:cnCodeCell},{t:'名称',f:function(r){return esc(r.name);}},
    {t:'融券余额(亿)',f:function(r){return fx(r.sec,2);},cls:function(){return 'up';}},
    {t:'融资余额(亿)',f:function(r){return fx(r.fin,1);}},
    {t:'融资占流通%',f:function(r){return r.ratio!=null?fx(r.ratio,2):'—';}},
    {t:'当日净买(亿)',f:function(r){return signed(r.net1,2);},cls:function(r){return cls(r.net1);}}
  ];
  $('#t_cn_sec').innerHTML = tableHTML(rank.top_sec || [], SEC_COLS);
  $('#t_cn_ratio').innerHTML = tableHTML(rank.top_ratio || [], [
    {t:'代码',f:cnCodeCell},{t:'名称',f:function(r){return esc(r.name);}},
    {t:'融资占流通%',f:function(r){return fx(r.ratio,2)+'%';},cls:function(){return 'up';}},
    {t:'融资余额(亿)',f:function(r){return fx(r.fin,1);}},
    {t:'融券(亿)',f:function(r){return fx(r.sec,2);}},
    {t:'当日净买(亿)',f:function(r){return signed(r.net1,2);},cls:function(r){return cls(r.net1);}}
  ]);

  // A 股个股透视快捷按钮（取核心科技或模型前 5）
  if($('#cnQuickChips')){
    var qCodes = (d.bt && d.bt.top10 && d.bt.top10.length)
      ? d.bt.top10.slice(0,5).map(function(x){return x.code;})
      : ['300308','600519','300750','688981','002475'];
    $('#cnQuickChips').innerHTML = qCodes.map(function(c){
      return '<span class="chip" data-cncode="'+esc(c)+'">'+esc(c)+'</span>';
    }).join('');
    $$('#cnQuickChips .chip').forEach(function(el){
      el.onclick = function(){
        var c = el.getAttribute('data-cncode');
        if($('#cnStockInput')) $('#cnStockInput').value = c;
        drawCNStock(c);
      };
    });
  }
  // 绑定 A 股代码点击
  $$('#cnPanel .cn-code').forEach(function(el){
    el.onclick = function(){
      var c = el.getAttribute('data-cncode');
      if($('#cnStockInput')) $('#cnStockInput').value = c;
      drawCNStock(c);
      var box = $('#cnChartArea') || $('#cnStockInput');
      if(box && box.scrollIntoView) box.scrollIntoView({behavior:'smooth',block:'center'});
    };
  });
}

function drawCNStock(rawCode){
  var c6 = String(rawCode || ($('#cnStockInput') && $('#cnStockInput').value) || '').replace(/\D/g,'').slice(0,6);
  if(!c6 || c6.length !== 6){
    $('#cnChartEmpty').style.display=''; $('#cnChartArea').style.display='none';
    $('#cnChartEmpty').textContent='请输入 6 位 A 股代码（如 300308 / 600519）';
    return;
  }
  // 1. 先查内嵌 21 只科技股缓存（毫秒级）
  var hit = (CN_DATA && CN_DATA.tech || []).find(function(x){ return String(x.code||'').indexOf(c6)===0; });
  if(hit && hit.dates && hit.fin_s){
    $('#cnChartEmpty').style.display='none'; $('#cnChartArea').style.display='';
    $('#ctCnStock').textContent = c6 + ' ' + hit.name + ' · 融资余额走势（亿元 · 近 250 日）';
    mkChart('ecCnStock',{
      animationDuration:350, grid:{left:52,right:24,top:28,bottom:28}, tooltip:tipAxis(),
      xAxis:ax({type:'category',data:hit.dates,boundaryGap:false,axisLabel:{color:COL.ink3,fontSize:9.5,formatter:function(v){return v.slice(2);}}}),
      yAxis:ax({type:'value',scale:true,name:'亿元'}),
      series:[{name:'融资余额(亿)',type:'line',data:hit.fin_s,showSymbol:false,smooth:true,lineStyle:{width:2.2,color:COL.up},areaStyle:{color:'rgba(200,50,43,.09)'}}]
    });
    return;
  }
  // 2. 任意 A 股直连东财 RPTA_WEB_RZRQ_GGMX 实时抓取近 120 日融资+融券+股价
  $('#cnChartEmpty').style.display=''; $('#cnChartArea').style.display='none';
  $('#cnChartEmpty').textContent='正在直连东方财富查询 ' + c6 + ' 近 120 日两融走势…';
  var url = 'https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPTA_WEB_RZRQ_GGMX&columns=SCODE,SECNAME,DATE,RZYE,RQYE,SPJ&pageSize=120&pageNumber=1&sortColumns=DATE&sortTypes=-1&source=WEB&filter=(SCODE=%22'+c6+'%22)';
  fetch(url).then(function(r){return r.json();}).then(function(j){
    var rows = ((j&&j.result&&j.result.data)||[]).slice().reverse();
    if(!rows.length){ $('#cnChartEmpty').textContent='未查到 '+c6+' 的两融记录（可能非两融标的）'; return; }
    var nm = rows[rows.length-1].SECNAME || c6;
    $('#cnChartEmpty').style.display='none'; $('#cnChartArea').style.display='';
    $('#ctCnStock').textContent = c6 + ' ' + nm + ' · 融资余额(左) vs 股价(右) · 实时抓取';
    mkChart('ecCnStock',{
      animationDuration:350, grid:{left:52,right:50,top:30,bottom:28}, tooltip:tipAxis(),
      legend:{top:0,right:0,itemWidth:14,itemHeight:2,textStyle:{color:COL.ink3,fontSize:10},data:['融资余额(亿)','融券余额(千万)','收盘价']},
      xAxis:ax({type:'category',data:rows.map(function(r){return (r.DATE||'').slice(0,10);}),boundaryGap:false,axisLabel:{color:COL.ink3,fontSize:9.5,formatter:function(v){return v.slice(5);}}}),
      yAxis:[ax({type:'value',scale:true,name:'融资(亿)'}),ax({type:'value',scale:true,splitLine:{show:false},name:'股价'})],
      series:[
        {name:'融资余额(亿)',type:'line',yAxisIndex:0,data:rows.map(function(r){return r.RZYE!=null?+(r.RZYE/1e8).toFixed(2):null;}),showSymbol:false,smooth:true,lineStyle:{width:2.2,color:COL.up},areaStyle:{color:'rgba(200,50,43,.08)'}},
        {name:'融券余额(千万)',type:'line',yAxisIndex:0,data:rows.map(function(r){return r.RQYE!=null?+(r.RQYE/1e7).toFixed(2):null;}),showSymbol:false,smooth:true,lineStyle:{width:1.4,color:COL.purple,type:'dashed'}},
        {name:'收盘价',type:'line',yAxisIndex:1,data:rows.map(function(r){return r.SPJ!=null?+r.SPJ:null;}),showSymbol:false,smooth:true,lineStyle:{width:1.8,color:COL.blue}}
      ]
    });
  }).catch(function(e){
    $('#cnChartEmpty').textContent='查询失败：'+e.message;
  });
}

/* ---------- init ---------- */
function init(){
  initNav();
  $('#drawBtn').addEventListener('click',drawPage1);
  $('#drawBtn2').addEventListener('click',drawPage2);
  $('#stockInput').addEventListener('keydown',function(e){if(e.key==='Enter')drawPage1();});
  $('#stockInput2').addEventListener('keydown',function(e){if(e.key==='Enter')drawPage2();});
  if($('#cnDrawBtn'))$('#cnDrawBtn').addEventListener('click',function(){drawCNStock();});
  if($('#cnStockInput'))$('#cnStockInput').addEventListener('keydown',function(e){if(e.key==='Enter')drawCNStock();});
  function getGhTok(){
    try{return localStorage.getItem('wb_gh_pat')||localStorage.getItem('longshort_gh_token')||localStorage.getItem('stock_gh_token')||'';}catch(e){return '';}
  }
  function triggerWorkflow(wf){
    var tok=getGhTok(); if(!tok) return Promise.resolve(false);
    return fetch('https://api.github.com/repos/kaizhu2/workbuddy/actions/workflows/'+wf+'/dispatches',{
      method:'POST',
      headers:{'Authorization':'Bearer '+tok,'Accept':'application/vnd.github+json','Content-Type':'application/json'},
      body:JSON.stringify({ref:'main'})
    }).then(function(r){return r.status===204;}).catch(function(){return false;});
  }
  var ub=$('#updateBtn');
  if(ub)ub.addEventListener('click',function(){
    var btn=this;
    btn.classList.add('busy');
    btn.innerHTML='<span class="dot"></span>刷新中…';
    Promise.all([refreshData('daily'), triggerWorkflow('short-update.yml')]).then(function(rs){
      var ok=rs[0], dispatched=rs[1];
      btn.classList.remove('busy');
      btn.classList.add(ok?'done':'err');
      btn.innerHTML=ok
        ?'<span class="dot"></span>已刷新 HK '+((DATA.hk&&DATA.hk.asof_daily)||'')+' · US '+((DATA.us&&DATA.us.asof_daily)||'')+(dispatched?'（已触发后台重算）':'')
        :'<span class="dot"></span>刷新失败，请重试';
      setTimeout(function(){btn.classList.remove('done','err');btn.innerHTML='<span class="dot"></span>更新数据';},4500);
    });
  });
  var hb=$('#updateHalfBtn');
  if(hb)hb.addEventListener('click',function(){
    var btn=this;
    btn.classList.add('busy');
    btn.innerHTML='<span class="dot"></span>刷新中…';
    Promise.all([refreshData('half'), triggerWorkflow('short-halfday.yml')]).then(function(rs){
      var ok=rs[0], dispatched=rs[1];
      btn.classList.remove('busy');
      btn.classList.add(ok?'done':'err');
      btn.innerHTML=ok
        ?'<span class="dot"></span>已刷新至 '+((HALF&&HALF.asof)||'')+(dispatched?'（已触发后台重算）':'')
        :'<span class="dot"></span>刷新失败，请重试';
      setTimeout(function(){btn.classList.remove('done','err');btn.innerHTML='<span class="dot"></span>更新半日数据';},4500);
    });
  });
  loadData(function(){
    $('#hdmeta').innerHTML='<b>做空数据分析</b> · Short Interest Desk · 数据截至 '+DATA.hk.asof_si+' / '+DATA.us.asof_si;
    renderP1(); renderP2();
  });
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
