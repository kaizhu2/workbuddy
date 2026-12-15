/* 做空数据分析 · Short Interest Desk — front-end engine */
(function(){
'use strict';
var $=function(s,r){return (r||document).querySelector(s);};
var $$=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s));};
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function fx(n,d){if(n==null||isNaN(n))return '—';return Number(n).toFixed(d==null?2:d);}
function signed(n,d,suf){if(n==null||isNaN(n))return '—';var v=Number(n);return (v>0?'+':'')+v.toFixed(d==null?2:d)+(suf||'');}
function cls(v){return v>0?'up':(v<0?'down':'flat');}
function fmtBig(n){if(n==null)return '—';n=Number(n);if(Math.abs(n)>=1e12)return (n/1e12).toFixed(2)+'万亿';if(Math.abs(n)>=1e8)return (n/1e8).toFixed(1)+'亿';if(Math.abs(n)>=1e4)return (n/1e4).toFixed(1)+'万';return n.toFixed(0);}

var DATA={hk:null,us:null}, mkt='hk', charts={};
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
  var left=2;
  function done(){if(--left===0)cb();}
  fetch('./data/hk.json').then(function(r){return r.json();}).then(function(d){DATA.hk=d;done();}).catch(function(e){console.error(e);done();});
  fetch('./data/us.json').then(function(r){return r.json();}).then(function(d){DATA.us=d;done();}).catch(function(e){console.error(e);done();});
}

/* ---------- nav / page tabs ---------- */
function initNav(){
  $$('#pagetabs button').forEach(function(b){
    b.addEventListener('click',function(){
      $$('#pagetabs button').forEach(function(x){x.classList.remove('on');});
      b.classList.add('on');
      var p=b.getAttribute('data-page');
      $$('.page').forEach(function(x){x.classList.toggle('on',x.id===p);});
      $$('#nav a').forEach(function(a){a.classList.toggle('on',a.getAttribute('href')==='#'+p);});
      setTimeout(resizeAll,30);
    });
  });
  $$('#nav a[href^="#"]').forEach(function(a){
    a.addEventListener('click',function(){
      var p=a.getAttribute('href').slice(1);
      $$('#pagetabs button').forEach(function(x){x.classList.toggle('on',x.getAttribute('data-page')===p);});
      $$('.page').forEach(function(x){x.classList.toggle('on',x.id===p);});
      $$('#nav a').forEach(function(x){x.classList.toggle('on',x===a);});
    });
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
  renderP1(); renderP2();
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
  $$('.code',root||document).forEach(function(el){
    el.onclick=function(){
      var c=el.getAttribute('data-code');
      $('#stockInput').value=c; $('#stockInput2').value=c;
      drawPage1(); drawPage2();
      window.scrollTo({top:$('#p1').offsetTop+120,behavior:'smooth'});
    };
  });
}

var DAILY_COLS=[
  {t:'代码',f:codeCell},{t:'名称',f:nameCell},
  {t:'沽空占比%',f:function(r){return fx(r.r,2);}},
  {t:'较前日',f:function(r){return signed(r.chg,2,'pp');},cls:function(r){return cls(r.chg);}},
  {t:'较20日均',f:function(r){return signed(r.vsma,2,'pp');},cls:function(r){return cls(r.vsma);}},
  {t:'20日均%',f:function(r){return fx(r.ma,2);}}
];
var SI_COLS=[
  {t:'代码',f:codeCell},{t:'名称',f:nameCell},
  {t:'结算日',f:function(r){return esc(r.d);}},
  {t:'淡仓(万股)',f:function(r){return r.si?fx(r.si/1e4,0):'—';}},
  {t:'SI%',f:function(r){return r.sipct!=null?fx(r.sipct,2):'—';}},
  {t:'SI%变动',f:function(r){return r.sipct_chg!=null?signed(r.sipct_chg,3,'pp'):'—';},cls:function(r){return cls(r.sipct_chg);}}
];
var MV_COLS=[
  {t:'代码',f:codeCell},{t:'名称',f:nameCell},
  {t:'结算日',f:function(r){return esc(r.d);}},
  {t:'淡仓股数变化(万股)',f:function(r){return r.delta!=null?fx(r.delta/1e4,0):'—';},cls:function(r){return cls(r.delta);}},
  {t:'淡仓市值变化(百万)',f:function(r){return signed(r.dval,1);},cls:function(r){return cls(r.dval);}},
  {t:'发行市值(十亿)',f:function(r){return fx(r.mcap,1);}}
];

function renderP1(){
  var d=DATA[mkt];if(!d)return;
  $('#asof1').innerHTML='<b>'+d.market+'</b> · 覆盖 '+d.n+' 只 · 日频截至 '+d.asof_daily+' · 淡仓截至 '+d.asof_si;
  // kpis
  var upCnt=d.daily_up.filter(function(x){return x.chg>0;}).length;
  var avgR=d.daily_up.reduce(function(a,b){return a+b.r;},0)/Math.max(1,d.daily_up.length);
  $('#kpis1').innerHTML=
    kpi('沽空占比榜首',d.daily_up[0]?d.daily_up[0].c:'—','今日升幅 '+(d.daily_up[0]?signed(d.daily_up[0].chg,2,'pp'):'—'))+
    kpi('SI% 升幅榜首',d.si_up[0]?d.si_up[0].c:'—',d.si_up[0]?signed(d.si_up[0].sipct_chg,3,'pp'):'—')+
    kpi('淡仓市值增加榜首',d.mv_up[0]?d.mv_up[0].c:'—',d.mv_up[0]?signed(d.mv_up[0].dval,1)+' 百万':'—')+
    kpi('样本数量',d.n+' 只',d.market+' · 已剔除 ETF');
  $('#t_daily_up').innerHTML=tableHTML(d.daily_up,DAILY_COLS);
  $('#t_daily_dn').innerHTML=tableHTML(d.daily_dn,DAILY_COLS);
  $('#t_si_up').innerHTML=tableHTML(d.si_up,SI_COLS);
  $('#t_si_dn').innerHTML=tableHTML(d.si_dn,SI_COLS);
  $('#t_mv_up').innerHTML=tableHTML(d.mv_up,MV_COLS);
  $('#t_mv_dn').innerHTML=tableHTML(d.mv_dn,MV_COLS);
  bindCodes();
  buildCodeLists();
  // redraw if currently shown
  if($('#chartArea').style.display!=='none')drawPage1();
}
function kpi(l,v,s){return '<div class="kpi"><div class="l">'+l+'</div><div class="v">'+v+'</div><div class="s">'+s+'</div></div>';}
function buildCodeLists(){
  var d=DATA[mkt];if(!d)return;
  var codes=Object.keys(d.names);
  var opts=codes.map(function(c){return '<option value="'+esc(c)+'">'+esc(c)+' '+esc(d.names[c])+'</option>';}).join('');
  $('#codeList').innerHTML=opts; $('#codeList2').innerHTML=opts;
  // quick chips
  var quick=(d.bt.top10||[]).slice(0,5).map(function(x){return x.code;});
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
  rs.addEventListener('input',upd);re.addEventListener('input',upd);upd();
}
function drawPage1(){
  var d=DATA[mkt],code=($('#stockInput').value||'').trim().toUpperCase();
  if(!d||!d.chart[code]){$('#chartEmpty').style.display='';$('#chartArea').style.display='none';$('#chartEmpty').textContent=d&&code?('未找到 '+code+' 的数据，请检查代码'):'输入代码后显示个股图表';return;}
  $('#chartEmpty').style.display='none';$('#chartArea').style.display='';
  $('#ctPrice').textContent=code+' '+(d.names[code]||'')+' · 股价走势';
  window._p1={code:code,arr:d.chart[code],dates:d.chart_dates};
  setupRange('#rangeP1',function(a,b){
    if(!window._p1)return;
    renderP1Charts(a,b);
  });
  renderP1Charts(+$('#rsP1').value,+$('#reP1').value);
}
function sliceRange(arr,dates,a,b){
  var n=dates.length,i0=Math.floor(a/100*(n-1)),i1=Math.ceil(b/100*(n-1));
  return {dates:dates.slice(i0,i1+1),rows:arr.slice(i0,i1+1)};
}
function renderP1Charts(a,b){
  var p=window._p1;if(!p)return;
  var s=sliceRange(p.arr,p.dates,a,b);
  $('#rStart').textContent=s.dates[0]||'—';$('#rEnd').textContent=s.dates[s.dates.length-1]||'—';
  var price=s.rows.map(function(r){return r[0];});
  var shorts=s.rows.map(function(r){return r[1];});
  var vols=s.rows.map(function(r){return r[2];});
  mkChart('ecPrice',{
    animationDuration:400,grid:{left:52,right:18,top:34,bottom:34},
    tooltip:tipAxis(),legend:null,
    xAxis:ax({type:'category',data:s.dates,boundaryGap:false}),
    yAxis:ax({type:'value',scale:true}),
    series:[{name:'收盘价',type:'line',data:price,showSymbol:false,smooth:true,lineStyle:{width:2,color:COL.blue},areaStyle:{color:'rgba(43,95,138,.08)'}}]
  });
  var isHK=mkt==='hk';
  mkChart('ecShort',{
    animationDuration:400,grid:{left:48,right:64,top:34,bottom:34},
    tooltip:tipAxis(),
    legend:{top:0,right:0,itemWidth:14,itemHeight:2,textStyle:{color:COL.ink3,fontSize:10},data:['沽空占比%','成交额'+(isHK?'':' (亿股)')]},
    xAxis:ax({type:'category',data:s.dates,boundaryGap:false}),
    yAxis:[ax({type:'value',name:'沽空占比%',scale:true}),ax({type:'value',name:'成交额',splitLine:{show:false},axisLabel:{color:COL.ink3,fontSize:10,formatter:function(v){return v>=1e8?(v/1e8).toFixed(1)+'亿':(v>=1e4?(v/1e4).toFixed(0)+'万':v);}}})],
    series:[
      {name:'沽空占比%',type:'line',yAxisIndex:0,data:shorts,showSymbol:false,smooth:true,lineStyle:{width:1.8,color:COL.up}},
      {name:'成交额'+(isHK?'':' (亿股)'),type:'bar',yAxisIndex:1,data:vols,itemStyle:{color:'rgba(169,129,47,.35)'},barMaxWidth:6}
    ]
  });
}

/* ---------- PAGE 2 ---------- */
var FEAT_LABEL={si_pct:'淡仓占股本%',d_si:'淡仓4周变动',sr:'沽空占比%',d_sr:'沽空占比变化',d2c:'空头回补天数',conn:'港股通持股%',mom:'动量20周',vol:'波动率'};
function renderP2(){
  var d=DATA[mkt];if(!d)return;var bt=d.bt;
  $('#asof2').innerHTML='<b>'+d.market+'</b> · '+bt.n_codes+' 只样本 · '+bt.n_weeks+' 周 · 样本外滚动回测';
  var ex=bt.test.excess;
  $('#kpis2').innerHTML=
    kpi('样本外年化',signed(bt.test.ann_return,1,'%'),bt.market+' · 市场中性')+
    kpi('样本外胜率',fx(bt.test.win_rate,1)+'%',bt.test.periods+' 个调仓期')+
    kpi('样本外夏普',fx(bt.test.sharpe,2),'最大回撤 '+fx(bt.test.max_dd,1)+'%')+
    kpi('超额收益',signed(ex,2,'pp'),'相对全样本等权');
  // backtest curve
  var tr=bt.train.curve,te=bt.test.curve;
  var joined=tr.concat(te.slice(1));
  var splitIdx=tr.length-1;
  var xData=joined.map(function(_,i){return ''+i;});
  mkChart('ecBT',{
    animationDuration:400,grid:{left:46,right:16,top:34,bottom:30},
    tooltip:tipAxis(),
    legend:{top:0,right:0,itemWidth:14,itemHeight:2,textStyle:{color:COL.ink3,fontSize:10},data:['净值','训练期终点']},
    xAxis:ax({type:'category',data:xData,boundaryGap:false}),
    yAxis:ax({type:'value',scale:true}),
    series:[
      {name:'净值',type:'line',data:joined,showSymbol:false,smooth:true,lineStyle:{width:2,color:COL.blue},areaStyle:{color:'rgba(43,95,138,.08)'},
       markLine:{silent:true,symbol:'none',data:[{xAxis:splitIdx,label:{formatter:'样本外起点',fontSize:10,color:COL.ink3},lineStyle:{color:COL.gold,type:'dashed'}}]}}
    ]
  });
  function statHTML(s){return [
    ['累计收益',signed(s.total_return,1,'%')],['年化收益',signed(s.ann_return,1,'%')],
    ['胜率',fx(s.win_rate,1)+'%'],['夏普',fx(s.sharpe,2)],
    ['最大回撤',signed(s.max_dd,1,'%')],['超额(每期)',signed(s.excess,2,'pp')],
    ['平均多头',signed(s.avg_long,2,'%')],['平均空头',signed(s.avg_short,2,'%')]
  ].map(function(x){return '<div class="stat"><span class="k">'+x[0]+'</span><span class="v '+cls(x[1].indexOf('-')===0?-1:(x[1].indexOf('+')===0?1:0))+'">'+x[1]+'</span></div>';}).join('');}
  $('#btTrain').innerHTML=statHTML(bt.train);
  $('#btTest').innerHTML=statHTML(bt.test);
  // IC table
  var feats=bt.feats||Object.keys(bt.ic);
  var rows=feats.map(function(f){return {f:f,ic:bt.ic[f],w:bt.weights[f]};});
  $('#icTable').innerHTML='<div class="ct" style="font-size:11.5px;font-weight:700;color:var(--ink2);margin-bottom:6px">因子 IC 与权重</div>'+
    tableHTML(rows,[
      {t:'因子',f:function(r){return esc(FEAT_LABEL[r.f]||r.f);}},
      {t:'Rank IC',f:function(r){return signed(r.ic,3);},cls:function(r){return cls(r.ic);}},
      {t:'权重',f:function(r){return signed(r.w,3);},cls:function(r){return cls(r.w);}}
    ]);
  $('#btNote').innerHTML='<b>方法说明：</b>因子包括淡仓占股本比、淡仓周变动、每日沽空占比及其变化、空头回补天数、港股通持股（港股）、20周动量与波动率。'+
    '按周计算截面 Z 分数，权重由扩展窗口的秩 IC 均值/标准差（IC_IR）动态确定，极性随数据自适应。多空各取截面 10%，半仓市场中性复合。'+
    '期权数据（HKEX / Nasdaq 期权链）用于当前截面方向信号，因历史 OI 序列较短，未纳入长期回测因子。';
  // top/bottom
  function scoreCols(){return [
    {t:'代码',f:codeCell},{t:'名称',f:nameCell},
    {t:'综合分',f:function(r){return signed(r.score,3);},cls:function(r){return cls(r.score);}},
    {t:'淡仓Z',f:function(r){return r.z?fx(r.z.si_pct,2):'—';},cls:function(r){return r.z?cls(-(r.z.si_pct||0)):'';}},
    {t:'沽空Z',f:function(r){return r.z?fx(r.z.sr,2):'—';},cls:function(r){return r.z?cls(-(r.z.sr||0)):'';}},
    {t:'动量Z',f:function(r){return r.z?fx(r.z.mom,2):'—';},cls:function(r){return r.z?cls(r.z.mom):'';}}
  ];}
  function decorate(x){var o=Object.assign({},x);o.c=x.code;o.n=d.names[x.code]||'';return o;}
  $('#t_top').innerHTML=tableHTML(bt.top10.map(decorate),scoreCols());
  $('#t_bot').innerHTML=tableHTML(bt.bot10.map(decorate),scoreCols());
  bindCodes();
  buildCodeLists();
  if($('#chartArea2').style.display!=='none')drawPage2();
}

function drawPage2(){
  var d=DATA[mkt],code=($('#stockInput2').value||'').trim().toUpperCase();
  if(!d||!d.chart[code]){$('#chartEmpty2').style.display='';$('#chartArea2').style.display='none';$('#chartEmpty2').textContent=d&&code?('未找到 '+code):'输入代码后显示个股图表与评分';return;}
  $('#chartEmpty2').style.display='none';$('#chartArea2').style.display='';
  window._p2={code:code,arr:d.chart[code],dates:d.chart_dates};
  setupRange('#rangeP2',function(a,b){renderP2Charts(a,b);});
  renderP2Charts(+$('#rsP2').value,+$('#reP2').value);
  renderScoreDetail(code,d);
}
function renderP2Charts(a,b){
  var p=window._p2;if(!p)return;
  var s=sliceRange(p.arr,p.dates,a,b);
  $('#rStart2').textContent=s.dates[0]||'—';$('#rEnd2').textContent=s.dates[s.dates.length-1]||'—';
  var price=s.rows.map(function(r){return r[0];});
  var shorts=s.rows.map(function(r){return r[1];});
  var conn=s.rows.map(function(r){return r[2];});
  var siarr=s.rows.map(function(r){return r[3];});
  var isHK=mkt==='hk';
  var series=[
    {name:'沽空占比%',type:'line',yAxisIndex:0,data:shorts,showSymbol:false,smooth:true,lineStyle:{width:1.6,color:COL.up}}
  ];
  var lnames=['沽空占比%'];
  if(isHK){series.push({name:'港股通持股%',type:'line',yAxisIndex:1,data:conn,showSymbol:false,smooth:true,lineStyle:{width:1.6,color:COL.gold}});lnames.push('港股通持股%');}
  series.push({name:'淡仓占比SI%',type:'line',yAxisIndex:0,data:siarr,showSymbol:false,smooth:true,lineStyle:{width:1.6,color:COL.purple,type:'dashed'}});
  lnames.push('淡仓占比SI%');
  mkChart('ecP2Price',{
    animationDuration:400,grid:{left:50,right:16,top:30,bottom:30},tooltip:tipAxis(),
    xAxis:ax({type:'category',data:s.dates,boundaryGap:false}),yAxis:ax({type:'value',scale:true}),
    series:[{name:'收盘价',type:'line',data:price,showSymbol:false,smooth:true,lineStyle:{width:2,color:COL.blue},areaStyle:{color:'rgba(43,95,138,.08)'}}]
  });
  var opt=(DATA[mkt].options||{})[p.code];
  var tail='';
  if(opt)tail=' · 期权 P/C='+opt.pcr+' · ΔOI 偏斜='+opt.doi;
  $('#ctP2Data').textContent=p.code+' · 四项数据情况'+(isHK?'（沽空占比 / 港股通持股 / 淡仓SI / 期权）':'（沽空占比 / 淡仓SI / 期权 / 动量）')+tail;
  mkChart('ecP2Data',{
    animationDuration:400,grid:{left:48,right:48,top:34,bottom:30},tooltip:tipAxis(),
    legend:{top:0,right:0,itemWidth:14,itemHeight:2,textStyle:{color:COL.ink3,fontSize:10},data:lnames},
    xAxis:ax({type:'category',data:s.dates,boundaryGap:false}),
    yAxis:[ax({type:'value',name:'沽空%',scale:true}),ax({type:'value',name:'港股通%',scale:true,splitLine:{show:false}})],
    series:series
  });
}
function renderScoreDetail(code,d){
  var item=null;
  (d.bt.top10.concat(d.bt.bot10)).forEach(function(x){if(x.code===code)item=x;});
  var box=$('#scoreDetail');
  if(!item){box.innerHTML='<div class="note">该代码当前不在 TOP10 / BOT10 名单内，未缓存逐因子分数。可在上方名单中点击代码查看已计算评分。</div>';return;}
  var feats=Object.keys(item.z||{});
  var rows=feats.map(function(f){return {f:f,z:item.z[f]};});
  var html='<div class="sh" style="margin:6px 0"><span class="en">Factor Score</span><h2 style="font-size:15px">'+esc(code)+' 因子打分</h2><div class="line"></div></div>';
  html+='<div style="display:flex;align-items:center;gap:14px;margin-bottom:10px"><div><div class="l" style="font-size:11px;color:var(--ink3)">综合分数</div><div style="font-size:26px;font-weight:700" class="'+cls(item.score)+'">'+signed(item.score,3)+'</div></div>'+
    '<div style="flex:1"><div class="tagline">'+mkt+' · 正分为偏多、负分为偏空 · 权重由滚动 Rank IC_IR 决定</div></div></div>';
  html+=tableHTML(rows,[
    {t:'因子',f:function(r){return esc(FEAT_LABEL[r.f]||r.f);}},
    {t:'Z 分数',f:function(r){return r.z==null?'—':signed(r.z,3);},cls:function(r){return cls(r.z);}},
    {t:'方向分',f:function(r){var w=d.bt.weights[r.f]||0;var v=r.z==null?null:w*r.z;return v==null?'—':signed(v,3);},cls:function(r){var w=d.bt.weights[r.f]||0;return cls(w*(r.z||0));}},
    {t:'权重',f:function(r){return signed(d.bt.weights[r.f]||0,3);},cls:function(r){return cls(d.bt.weights[r.f]);}}
  ]);
  box.innerHTML=html;
}

/* ---------- init ---------- */
function init(){
  initNav();
  $('#drawBtn').addEventListener('click',drawPage1);
  $('#drawBtn2').addEventListener('click',drawPage2);
  $('#stockInput').addEventListener('keydown',function(e){if(e.key==='Enter')drawPage1();});
  $('#stockInput2').addEventListener('keydown',function(e){if(e.key==='Enter')drawPage2();});
  loadData(function(){
    $('#hdmeta').innerHTML='<b>做空数据分析</b> · Short Interest Desk · 数据截至 '+DATA.hk.asof_si+' / '+DATA.us.asof_si;
    renderP1(); renderP2();
  });
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
