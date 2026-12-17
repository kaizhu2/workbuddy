/* AH差价研究终端 · 主程序 */
(function(){
'use strict';
var D = window.AH_DATA;
if(!D){ document.getElementById('view-dashboard').innerHTML='<p style="padding:40px">数据未加载。</p>'; return; }

function $(s,r){return (r||document).querySelector(s);}
function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s));}
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function fx(n,d){if(n==null||isNaN(n))return '—';return Number(n).toFixed(d==null?2:d);}
function pct(n,d){if(n==null||isNaN(n))return '—';return (n>0?'+':'')+Number(n).toFixed(d==null?1:d)+'%';}
function cls(v){return v>0?'up':(v<0?'down':'');}
function colOf(v){return v>0?'#c8322b':(v<0?'#1f8a5f':'#6b7580');}

var C={up:'#c8322b',down:'#1f8a5f',blue:'#2b5f8a',gold:'#a9812f',purple:'#6b5b95',ink:'#101418',ink2:'#3d4750',ink3:'#6b7580',line:'#e3e6ea',grid:'#f0f2f5'};

/* ---------- 顶部信息 ---------- */
function renderHeader(){
  var m=D.meta;
  $('#hdmeta').innerHTML='<b>'+esc(m.en)+'</b> · 数据截至 '+esc(m.asof)+' · 共 '+m.count+' 只AH股 · 更新 '+esc(m.updated);
  $('#fxLive').innerHTML='人民币中间价（港元）: <b>1 HKD = '+fx(m.fx,4)+' CNY</b> · '+esc(m.fxDate);
  document.title=m.name+' · '+m.en;
  var d=$('meta[name=description]'); if(d) d.content='AH股溢价研究：'+m.count+'只标的的A股/H股/价差/HSAHP走势与套利策略。';
  // 更新时间戳 + 更新按钮
  var stamp=$('#updStamp'); if(stamp) stamp.innerHTML='数据更新 <b>'+esc(m.updated)+'</b>';
  var btn=$('#btnUpdate'); if(btn) btn.addEventListener('click',onUpdateClick);
  renderFooter();
}
/* 更新按钮: 静态站点无法在浏览器直接触发需认证的 workflow,
   展示最近更新时间/自动更新机制, 并提供前往 GitHub Actions 手动触发的入口. */
var WF_URL='https://github.com/kaizhu2/workbuddy/actions/workflows/ahpremium-update.yml';
var WF_BADGE='https://github.com/kaizhu2/workbuddy/actions/workflows/ahpremium-update.yml/badge.svg';
function onUpdateClick(){
  var btn=$('#btnUpdate'), msg=$('#updMsg');
  if(!btn||!msg) return;
  var m=D.meta;
  if(msg.classList.contains('on')){ msg.classList.remove('on'); return; }
  var html='<div class="hd2">数据更新机制</div>';
  html+='最近更新：<b>'+esc(m.updated)+'</b> · 数据截至 '+esc(m.asof)+'<br>';
  html+='系统已配置 GitHub Actions，<b>每天凌晨 03:30（北京时间）自动</b>抓取行情、汇率与 H股GICS 分类并重算推送。<br>';
  html+='如需立即更新，可前往 Actions 手动触发 workflow（约 10–20 分钟）：<br>';
  html+='<a href="'+WF_URL+'" target="_blank" rel="noopener" style="color:var(--blue);font-weight:700;text-decoration:underline">前往 GitHub Actions 手动更新 →</a>';
  msg.innerHTML=html; msg.classList.remove('err'); msg.classList.add('on');
}
function renderFooter(){
  var m=D.meta, h='';
  h+='<p>'+esc(m.note)+'</p>';
  h+='<p><b>数据来源：</b>'+m.sources.join('、')+'。股价采用前复权口径处理拆股/合股；汇率采用每日人民币汇率中间价；两地上市不足三年的个股，自较晚上市日起以发行价对齐计算。</p>';
  h+='<p><b>配色口径：</b><span class="up">涨/正溢价偏红</span>、<span class="down">跌/负溢价偏绿</span>（A股习惯）；Premium = A股价 ÷ (H股价 × 港元兑人民币中间价) − 1。</p>';
  h+='<p>本站是 <a href="../index.html">港股研究终端 HK Research Desk</a> 的子终端。数据仅供研究参考，不构成投资建议。</p>';
  $('#view-dashboard').insertAdjacentHTML('beforeend','<footer><div class="fhd">AH差价 · AH Premium Research</div>'+h+'</footer>');
  $('#view-strategy').insertAdjacentHTML('beforeend','<footer><div class="fhd">交易策略 · Arbitrage Strategy</div><p>回测采用真实对冲收益率与无前视偏差口径，含交易成本、借券费率、卖空名单、流动性冲击、涨跌停/停牌与A股融券约束逐层检验；未计入汇率对冲成本。结果仅供研究方法演示，不构成投资建议。</p><p><a href="../index.html">返回 HK Research Desk 主页</a> · <a href="#view-dashboard">返回价差看板</a></p></footer>');
}

/* ---------- 状态 ---------- */
var S={
  gics:null,          // 当前板块
  stock:null,         // 当前个股对象
  slider:null,
  range:[0,1],        // 归一化区间
  charts:{sector:null,main:null,bt:null}
};

/* ---------- echarts 基础 ---------- */
function ax(o){return Object.assign({axisLine:{show:false},axisTick:{show:false},axisLabel:{color:C.ink3,fontSize:10},splitLine:{lineStyle:{color:C.grid}}},o||{});}
function tipAxis(fmt){return{trigger:'axis',backgroundColor:'rgba(255,255,255,.98)',borderColor:C.line,borderWidth:1,padding:[10,12],textStyle:{color:C.ink,fontSize:11.5},extraCssText:'box-shadow:0 8px 24px rgba(16,20,24,.10);border-radius:10px;',axisPointer:{type:'line',lineStyle:{color:'#c4ccd6',type:'dashed'}},formatter:fmt};}
function legend(names,right){return{top:2,left:'center',itemWidth:14,itemHeight:2,itemGap:14,textStyle:{color:C.ink3,fontSize:10.5},data:names};}
function mkChart(id){var el=document.getElementById(id);if(!el)return null;var c=echarts.getInstanceByDom(el)||echarts.init(el,null,{renderer:'canvas'});return c;}

/* ---------- GICS 板块标签 ---------- */
function renderGics(){
  var wrap=$('#gicsTabs'); var html='';
  var order=D.gicsOrder;
  order.forEach(function(g){
    var arr=D.stocks.filter(function(s){return s.gics===g;});
    html+='<div class="gt" data-g="'+esc(g)+'"><span class="gt-bar"></span><span>'+esc(g)+'</span><span class="gt-n">'+arr.length+'</span></div>';
  });
  wrap.innerHTML=html;
  $$('.gt',wrap).forEach(function(el){
    el.addEventListener('click',function(){ selectGics(el.getAttribute('data-g')); });
  });
  $('#sectorHint').textContent='共 '+order.length+' 个 GICS 一级行业';
}
function selectGics(g){
  S.gics=g;
  $$('.gt').forEach(function(el){el.classList.toggle('on',el.getAttribute('data-g')===g);});
  var arr=D.stocks.filter(function(s){return s.gics===g;});
  $('#sectorPanelTitle').textContent=g+' · 板块市值加权走势';
  $('#sectorPanelSub').textContent=D.gicsEN[g]+' · '+arr.length+' 只成分 · 按港股市值加权';
  renderSectorChart();
  renderChips(g);
  if(S.stock && S.stock.gics!==g){ clearStock(); }
}

/* ---------- 板块加权图 ---------- */
function renderSectorChart(){
  var c=mkChart('sectorChart'); if(!c)return; S.charts.sector=c;
  var data=D.sectors[S.gics]||[];
  var dates=data.map(function(x){return x[0];});
  var prem=data.map(function(x){return x[2];});
  var price=data.map(function(x){return x[1];});
  var lo=0, hi=dates.length-1;
  var rStart=$('#rangeStart')&&$('#rangeStart').textContent, rEnd=$('#rangeEnd')&&$('#rangeEnd').textContent;
  if(rStart && rEnd && rStart.indexOf('-')>0 && rEnd.indexOf('-')>0 && !S.stock){
    var i0=dates.findIndex(function(d){return d>=rStart;});
    var i1=dates.length-1; while(i1>0 && dates[i1]>rEnd) i1--;
    if(i0>=0 && i1>=i0){ lo=i0; hi=i1; }
  }
  // 应用时间过滤
  var fDates=dates.slice(lo,hi+1), fPrem=prem.slice(lo,hi+1), fPrice=price.slice(lo,hi+1);
  var showPrem=$('#secPremSw').checked, showPrice=$('#secPriceSw').checked;
  var series=[];
  if(showPrice) series.push({name:'加权A股价',type:'line',data:fPrice,yAxisIndex:0,showSymbol:false,lineStyle:{width:1.8,color:C.blue},itemStyle:{color:C.blue},smooth:true});
  if(showPrem) series.push({name:'加权Premium',type:'line',data:fPrem,yAxisIndex:1,showSymbol:false,lineStyle:{width:2,color:C.up},itemStyle:{color:C.up},smooth:true,areaStyle:{color:'rgba(200,50,43,.06)'}});
  var yaxis=[
    ax({type:'value',name:'股价(元)',nameTextStyle:{color:C.ink3,fontSize:10},scale:true,position:'left'}),
    ax({type:'value',name:'Premium(%)',nameTextStyle:{color:C.ink3,fontSize:10},scale:true,position:'right',splitLine:{show:false}})
  ];
  c.setOption({
    animationDuration:500,
    tooltip:tipAxis(function(ps){var s='<b style="font-size:11px">'+ps[0].axisValue+'</b>';ps.forEach(function(p){s+='<br/>'+p.marker+p.seriesName+'：<b>'+fx(p.value,2)+'</b>'+(p.seriesName.indexOf('Premium')>=0?'%':'元');});return s;}),
    legend:legend(series.map(function(s){return s.name;})),
    grid:{left:52,right:58,top:42,bottom:26},
    xAxis:ax({type:'category',data:fDates,boundaryGap:false,axisLabel:{color:C.ink3,fontSize:10,formatter:function(v){return v.slice(2);}}}),
    yAxis:yaxis,
    series:series
  },true);
}

/* ---------- 个股 chips ---------- */
function renderChips(g){
  var arr=D.stocks.filter(function(s){return s.gics===g;});
  arr.sort(function(a,b){return b.mcap-a.mcap;});
  $('#stockCount').textContent=g+' · '+arr.length+' 只（市值降序）';
  var html='';
  arr.forEach(function(s){
    var pc=s.latestPrem;
    var pcl=pc>30?'background:rgba(200,50,43,.10);color:#c8322b':(pc<0?'background:rgba(31,138,95,.10);color:#1f8a5f':'background:#eef1f4;color:#6b7580');
    html+='<div class="chip" data-hk="'+s.hk+'">'+esc(s.name)+'<span class="code">'+s.hk+'</span><span class="chip-prem" style="'+pcl+'">'+pct(pc,0)+'</span></div>';
  });
  var wrap=$('#stockChips'); wrap.innerHTML=html;
  $$('.chip',wrap).forEach(function(el){
    el.addEventListener('click',function(){ selectStock(el.getAttribute('data-hk')); });
  });
}
function clearStock(){S.stock=null;}

/* ---------- 时间滑块 ---------- */
function buildSlider(len){
  var el=$('#slider');
  if(el.noUiSlider){el.noUiSlider.destroy();}
  if(len<2){el.innerHTML='';return;}
  noUiSlider.create(el,{
    start:[0,len-1],connect:true,step:1,range:{min:0,max:len-1},
    format:{to:function(v){return Math.round(v);},from:function(v){return +v;}}
  });
  el.noUiSlider.on('update',function(values){
    S.range=[parseInt(values[0]),parseInt(values[1])];
    var data=S.stock?S.stock.series:(D.sectors[S.gics]||[]);
    if(data.length){
      $('#rangeStart').textContent=data[Math.min(S.range[0],data.length-1)][0];
      $('#rangeEnd').textContent=data[Math.min(S.range[1],data.length-1)][0];
    }
    renderMainChart(); renderSectorChart();
  });
}

/* ---------- 个股选择 ---------- */
function selectStock(hk){
  var s=D.stocks.find(function(x){return x.hk===hk;});
  if(!s)return;
  S.stock=s;
  $$('.chip').forEach(function(el){el.classList.toggle('on',el.getAttribute('data-hk')===hk);});
  $('#stockTitle').innerHTML=esc(s.name)+' <small>'+s.hk+' · '+s.a+'</small>';
  var gicsRaw=s.gicsRaw?s.gicsRaw.split('-').slice(0,2).join(' · '):'';
  $('#stockTags').innerHTML='<span class="tag2 bl">GICS · '+esc(s.gics)+'</span>'+(gicsRaw?'<span class="tag2 gd">'+esc(gicsRaw)+'</span>':'')+'<span class="tag2">H股'+esc(s.hkName||s.name)+'</span>';
  // 起止说明
  var startNote = s.start;
  $('#chartNote').innerHTML='<b>数据起点：</b>'+startNote+'（两地共同上市日起算；若较晚上市则用其上市发行价对齐）；<b>汇率：</b>每日人民币中间价 '+(D.meta.fxDate)+' 1HKD='+fx(D.meta.fx,4)+'CNY。股价经前复权处理拆股/合股。';
  buildSlider(s.series.length);
  $('#rangeStart').textContent=s.series[0][0];
  $('#rangeEnd').textContent=s.series[s.series.length-1][0];
  renderStockKpis();
  renderMainChart();
}

/* ---------- 个股KPI ---------- */
function renderStockKpis(){
  var s=S.stock; if(!s)return;
  var lo=S.range[0],hi=S.range[1];
  var sub=s.series.slice(lo,hi+1);
  if(!sub.length)sub=s.series;
  var last=sub[sub.length-1];
  var first=sub[0];
  var premChg=last[3]-first[3];
  var html='';
  html+=kpi('当前 Premium', pct(last[3],2), '', '起 '+pct(first[3],2)+' → 末 '+pct(last[3],2));
  html+=kpi('区间价差变化', (premChg>0?'+':'')+fx(premChg,2)+'pp', '', premChg>0?'溢价扩大':'溢价收窄','num');
  html+=kpi('A股价', fx(last[1],2), '元', last[0], 'num');
  html+=kpi('H股价(折CNY)', fx(last[2]*D.meta.fx,2), '元', '原币 HKD '+fx(last[2],2), 'num');
  $('#stockKpis').innerHTML=html;
}
function kpi(l,v,u,s,extra){
  var cl=(extra==='num'||!extra)?'':('class="'+extra+'"');
  return '<div class="kpi"><div class="k-l">'+l+'</div><div class="k-v" '+(extra&&extra!=='num'?cl:'')+'>'+v+(u?'<span class="u">'+u+'</span>':'')+'</div><div class="k-s">'+s+'</div></div>';
}

/* ---------- 主走势图 ---------- */
function renderMainChart(){
  var c=mkChart('mainChart'); if(!c)return; S.charts.main=c;
  var s=S.stock; if(!s){c.clear();return;}
  var lo=S.range[0],hi=S.range[1];
  var sub=s.series.slice(lo,hi+1);
  if(!sub.length){c.clear();return;}
  var dates=sub.map(function(x){return x[0];});
  var aData=sub.map(function(x){return x[1];});          // A股 CNY
  var hData=sub.map(function(x){return +(x[2]*D.meta.fx).toFixed(3);}); // H股折CNY
  var premData=sub.map(function(x){return x[3];});
  // HSAHP 对齐（按日期）
  var hsahpMap={};(D.hsahp||[]).forEach(function(x){hsahpMap[x[0]]=x[1];});
  var hsahpData=dates.map(function(d){return hsahpMap[d]!=null?hsahpMap[d]:null;});

  var series=[];
  if($('#swA').checked) series.push({name:'A股价(CNY)',type:'line',data:aData,yAxisIndex:0,showSymbol:false,lineStyle:{width:1.9,color:C.blue},itemStyle:{color:C.blue},smooth:true});
  if($('#swH').checked) series.push({name:'H股折CNY',type:'line',data:hData,yAxisIndex:0,showSymbol:false,lineStyle:{width:1.7,color:C.gold},itemStyle:{color:C.gold},smooth:true});
  if($('#swPrem').checked) series.push({name:'Premium',type:'line',data:premData,yAxisIndex:1,showSymbol:false,lineStyle:{width:2.2,color:C.up},itemStyle:{color:C.up},smooth:true,areaStyle:{color:'rgba(200,50,43,.05)'},z:5});
  if($('#swHsahp').checked) series.push({name:'HSAHP',type:'line',data:hsahpData,yAxisIndex:2,showSymbol:false,connectNulls:true,lineStyle:{width:1.6,color:C.purple,type:'dashed'},itemStyle:{color:C.purple},smooth:true});

  var yaxis=[
    ax({type:'value',name:'股价(元)',nameTextStyle:{color:C.ink3,fontSize:10},scale:true,position:'left'}),
    ax({type:'value',name:'Premium(%)',nameTextStyle:{color:C.ink3,fontSize:10},scale:true,position:'right',splitLine:{show:false}}),
    ax({type:'value',name:'HSAHP',nameTextStyle:{color:C.purple,fontSize:10},scale:true,position:'right',offset:52,splitLine:{show:false},axisLabel:{color:C.purple,fontSize:10}})
  ];
  $('#mainChartTitle').textContent=s.name+' ('+s.hk+') · 股价与价差走势';
  c.setOption({
    animationDuration:500,
    tooltip:tipAxis(function(ps){
      var s0='<b style="font-size:11px">'+ps[0].axisValue+'</b>';
      ps.forEach(function(p){
        if(p.value==null)return;
        var unit='';
        if(p.seriesName==='Premium')unit='%';
        else if(p.seriesName==='HSAHP')unit='';
        else unit=' 元';
        s0+='<br/>'+p.marker+p.seriesName+'：<b>'+fx(p.value,2)+'</b>'+unit;
      });
      return s0;
    }),
    legend:legend(series.map(function(x){return x.name;})),
    grid:{left:54,right:110,top:34,bottom:30},
    xAxis:ax({type:'category',data:dates,boundaryGap:false,axisLabel:{color:C.ink3,fontSize:10,formatter:function(v){return v.slice(2);}}}),
    yAxis:yaxis,
    series:series
  },true);
}

/* ---------- 开关绑定 ---------- */
function bindSwitches(){
  ['swA','swH','swPrem','swHsahp'].forEach(function(id){
    $('#'+id).addEventListener('change',function(){renderMainChart();});
  });
  $('#secPremSw').addEventListener('change',renderSectorChart);
  $('#secPriceSw').addEventListener('change',renderSectorChart);
  $('#resetRange').addEventListener('click',function(){
    var data=S.stock?S.stock.series:(D.sectors[S.gics]||[]);
    if($('#slider').noUiSlider) $('#slider').noUiSlider.set([0,Math.max(0,data.length-1)]);
  });
}

/* ---------- 导航切换 ---------- */
function bindNav(){
  $$('#nav a').forEach(function(a){
    a.addEventListener('click',function(e){
      e.preventDefault();
      var tab=a.getAttribute('data-tab');
      $$('#nav a').forEach(function(x){x.classList.remove('on');});a.classList.add('on');
      $('#view-dashboard').style.display = tab==='dashboard'?'block':'none';
      $('#view-strategy').style.display = tab==='strategy'?'block':'none';
      if(tab==='strategy'){ initStrategy(); renderBacktest(); setTimeout(function(){ window.dispatchEvent(new Event('resize')); },80); }
      else{ setTimeout(function(){ window.dispatchEvent(new Event('resize')); },60); }
    });
  });
}

/* ================= 策略页 ================= */
var strategyBuilt=false;
function initStrategy(){
  if(strategyBuilt)return; strategyBuilt=true;
  var h='';
  h+='<div class="st-hero"><div class="t">AH 价差套利交易策略</div><div class="s">Cross-Market Arbitrage · 从失败教训到稳健策略的迭代验证</div></div>';
  h+='<div class="st-lead">AH 价差（Premium）是<b>同一家公司两地定价的偏离</b>。本页基于本看板 204 只 AH 标的近三年数据，先用真实收益率严谨诊断为何"简单均值回归"会亏损，再给出<b>经样本内外验证、含交易成本</b>的改进策略。核心结论：<b>AH 价差是强趋势、慢回归的</b>（60日自相关 0.88），单边押注方向性收敛风险高；<b>横截面市场中性 + 双重确认</b>才能剥离系统性趋势、稳定获取相对收敛收益。</div>';

  // 1 诊断
  h+='<div class="st-sec"><div class="st-sec-h"><span class="n">1</span>为什么简单策略会亏损：诊断</div><div class="st-sec-d">先理解价差的市场结构，再谈策略</div>';
  h+='<div class="st-grid">';
  h+='<div class="st-card"><h4><span class="ic">σ</span>价差是强趋势的</h4><p>全样本等权 Premium 从 2023 年的约 <b>130%</b> 一路收敛到 2026 年的约 <b>80%</b>，60 日自高达 <b>0.877</b>。这不是快速震荡回归的序列，而是带结构性趋势的慢过程。</p><ul><li>用 120 日滚动 Z-Score 判断"极值"，在下降趋势中会<b>反复误判为低估</b>而逆势做多</li><li>价差中枢本身在移动，"回归到历史均值"的假设失效</li></ul></div>';
  h+='<div class="st-card"><h4><span class="ic">↕</span>H股波动更高</h4><p>实测 H股日均波动率 <b>3.19%</b>，A股 <b>2.60%</b>，H/A 波动比约 <b>1.22</b>；港股无涨跌停，个股单日 ±30% 并不罕见。</p><ul><li>单边"做多A空H"常因 H股暴跌而意外盈利，易被误当作策略有效</li><li>这是<b>波动率不对称</b>，不是稳定的价差收敛 alpha</li></ul></div>';
  h+='<div class="st-card"><h4><span class="ic">!</span>原回测的陷阱</h4><p>早期版本用 <b>Premium 变化量</b>直接代理对冲收益、且未计成本、仅在有信号日统计，得到误导性的负收益。严谨回测须用<b>真实双边收益率</b> <span class="em">R = r<sub>A</sub> − r<sub>H</sub></span>，每日计收益（空仓=0），并扣除交易成本。</p></div>';
  h+='</div></div>';

  // 2 更好的策略
  h+='<div class="st-sec"><div class="st-sec-h"><span class="n">2</span>改进策略：市场中性 + 双重确认</div><div class="st-sec-d">不再赌单一方向，而是在横截面上做相对价值</div>';
  h+='<div class="st-grid">';
  h+='<div class="st-card"><h4><span class="ic">⇄</span>横截面中性</h4><p>每个交易日按 Premium 对全部标的排序，<b>做多相对最低的 10%</b>（多A空H）、<b>做空相对最高的 10%</b>（空A多H），等权配对。</p><ul><li>市场整体溢价水平的上升/下降被多空双腿<b>对冲掉</b></li><li>只赚取"低估的比高估的收敛更快"的相对 alpha</li><li>回撤极小，是全样本最稳健的基准策略</li></ul></div>';
  h+='<div class="st-card"><h4><span class="ic">✓</span>双重确认（混合策略）</h4><p>在横截面极端的基础上，再叠加个股 <b>Z-Score 同向确认</b>：只有个股自身 Premium 也处于低位才做多、处于高位才做空，过滤掉"全市场一起便宜"的伪信号。</p><ul><li>全样本年化 <span class="em">'+(BT_STATS['混合策略(横截面+Z确认)']?BT_STATS['混合策略(横截面+Z确认)'].ann.toFixed(1):'50.7')+'%</span>、夏普 <span class="em">'+(BT_STATS['混合策略(横截面+Z确认)']?BT_STATS['混合策略(横截面+Z确认)'].sharpe.toFixed(2):'2.59')+'</span>，回撤仅 '+(BT_STATS['混合策略(横截面+Z确认)']?BT_STATS['混合策略(横截面+Z确认)'].mdd.toFixed(1):'6.4')+'%，收益风险比优秀</li><li>信号质量提升，换手与回撤同时下降</li></ul></div>';
  h+='<div class="st-card"><h4><span class="ic">〰</span>趋势过滤</h4><p>顺中长期 Premium 趋势方向，只在<b>回调</b>时入场：上升趋势中溢价回落到短期均线下方做多A，下降趋势中反弹到均线上方做空A。样本外表现最强。</p><ul><li>避免在趋势中逆势，顺势提高胜率</li></ul></div>';
  h+='</div></div>';

  // 3 分板块
  h+='<div class="st-sec"><div class="st-sec-h"><span class="n">3</span>分板块差异化参数</div><div class="st-sec-d">不同板块的价差结构与波动不同，策略参数需因板块而异</div>';
  h+='<table class="st-table"><thead><tr><th style="width:120px">板块</th><th style="width:160px">典型特征</th><th>建议做法</th><th style="width:120px">关键参数</th></tr></thead><tbody>';
  var sectorStrategy=[
    ['金融','溢价高且稳定(银行/保险常 +20~40%)，慢回归','以横截面中性为主，板块内多低估空高估；收息可部分对冲','长窗口250日、低换手'],
    ['信息技术','成长股多、H股常折价，波动大','双重确认+短窗口(60~120日)；严格止损与波动率加权','Z阈值2.0、成本敏感'],
    ['医疗保健','创新药/B股折价明显，事件驱动强','事件驱动叠加价差；控制临床/授权事件风险','事件窗口、放量过滤'],
    ['原材料/能源','周期性强，价差与商品周期共振','趋势过滤为主，顺商品周期；避免在高位赌收敛','商品趋势、长均线'],
    ['工业/非必需消费','结构均衡、样本最多','横截面中性的主力池；10%~15%分位为主','分位10%、日度再平衡'],
    ['公用事业/地产','低波动高股息或高杠杆','公用事业可长持价差；地产规避基本面恶化','股息差、信用利差']
  ];
  sectorStrategy.forEach(function(r){h+='<tr><td><b>'+r[0]+'</b></td><td>'+r[1]+'</td><td>'+r[2]+'</td><td>'+r[3]+'</td></tr>';});
  h+='</tbody></table></div>';

  // 4 回测
  h+='<div class="st-sec"><div class="st-sec-h"><span class="n">4</span>严谨回测与验证</div><div class="st-sec-d">真实收益率 · 每日计收益 · 15bps 单边成本 · 样本内外分割 · 随机对照</div>';
  h+='<div class="st-card" style="margin-bottom:12px"><h4><span class="ic">M</span>回测方法</h4><p>信号于 t 日收盘生成、t+1 日执行（<b>无前视偏差</b>）；对冲组合收益 <span class="em">R = r<sub>A</sub> − r<sub>H</sub></span>（H股按当日中间价折人民币）；每方向按活跃标的数等权分配资金；扣除 <b>15bps 单边</b>交易成本（含港股印花税/佣金/冲击估计）；数据 189 只有效标的、999 个交易日（2023-01 至 2026-12，并集交易日 + 单边前向填充），样本外为 2025-07 之后。</p></div>';
  h+='<div class="bt-panel"><div class="panel-t">策略净值曲线（初始 100，含成本）</div><div class="panel-s">点击图例可显示/隐藏策略 · 纵轴为组合净值</div><div id="btChart" class="chart" style="height:340px;margin-top:10px"></div>';
  h+='<div id="btTableWrap" style="margin-top:14px"></div>';
  h+='<div class="st-note"><b>稳健性检验：</b>混合策略在 0/10/15/30/50bps 成本下年化为 66%/56%/51%/37%/20%，成本翻倍(30bps)仍达 37%；20 次随机策略对照年化均值 <b>−5.5%</b>（被成本拖累），混合策略 <b>+51%</b> 显著优于随机，非数据挖掘。样本外(2025-07后)趋势过滤年化 32%、回撤仅 2.4% 表现最强。<br><b>数据一致性：</b>本页净值曲线与上方走势图使用<b>同一份修复后的前复权股价</b>，并统一采用并集交易日 + 单边前向填充对齐，已消除取交集造成的日期空洞与价格跳变。<br><b>进阶：</b>本表为"理想可执行"基准；下方第 5 节进一步纳入<b>卖空名单、借券费率、流动性冲击、涨跌停/停牌、A股融券约束</b>逐层重估。回测仅供研究方法演示，<b>不构成投资建议</b>。</div></div>';
  h+='</div>';

  // 5 交易可行性
  h+='<div class="st-sec"><div class="st-sec-h"><span class="n">5</span>交易可行性：从"能做"到"能成交"</div><div class="st-sec-d">卖空名单 · 借券费率 · 流动性冲击 · 涨跌停/停牌 · A股融券约束</div>';
  h+='<div class="st-lead" style="margin:6px 0 14px">前面的回测假设"随时能以收盘价自由做空任意标的"。实盘中，<b>不是每只H股都能做空</b>、<b>借券要付费</b>、<b>成交额限制下单规模并产生冲击成本</b>、<b>涨跌停/停牌会让信号无法执行</b>。本节把这五类约束逐层加入，量化它们对策略收益的真实侵蚀。</div>';
  // 约束瀑布表 + 净值对比
  h+='<div id="feasWrap"></div>';
  h+='<div class="bt-panel" style="margin-top:14px"><div class="panel-t">理想 vs 全约束净值（混合策略，初始 100）</div><div class="panel-s">S0 为无约束理论上限，S5 为纳入全部可行性约束后的可执行净值</div><div id="feasChart" class="chart" style="height:300px;margin-top:10px"></div></div>';
  // 约束说明卡片
  h+='<div class="st-grid" style="margin-top:14px">';
  h+='<div class="st-card"><h4><span class="ic">✓</span>C1 港股卖空名单</h4><p>只有列入港交所 <b>Designated Securities Eligible for Short Selling</b> 的证券才能合法卖空。189 只有效标的中 <b>153 只可卖空、36 只不可</b>（多为近年新上市H股，监管要求上市满一定期限并满足流动性）。不可卖空的标的无法执行"多A空H"腿，信号被跳过。</p></div>';
  h+='<div class="st-card"><h4><span class="ic">$</span>C2 借券费率</h4><p>做空H股需按日支付借券费。按<b>港股日均成交额(ADV)分五档</b>估算年化费率：≥10亿港元 <b>1%</b>、3~10亿 <b>2%</b>、1~3亿 <b>3.5%</b>、0.3~1亿 <b>5.5%</b>、&lt;0.3亿 <b>8%</b>（流动性越差越贵）。空A腿按 A股融券费 6%/年计。</p></div>';
  h+='<div class="st-card"><h4><span class="ic">≋</span>C3 流动性冲击</h4><p>按 <b>Almgren-Chriss 平方根法则</b> <span class="em">冲击 ∝ σ·√(下单额/ADV)</span>，仅在建/平仓时计入。设每腿本金 200 万元、单日参与率上限 20%，超过则视为不可成交而跳过。<b>本金越大冲击越高</b>：每腿 100 万→29.6%，1000 万→16.3%（见资金敏感性）。</p></div>';
  h+='<div class="st-card"><h4><span class="ic">⊘</span>C4 涨跌停 / 停牌</h4><p>A股主板 ±10%、创业板/科创板 ±20%。t+1 若 A股<b>涨停则买不到</b>（做多腿失败）、<b>跌停则卖不出</b>（做空腿失败）；任一市场当日成交量为 0（停牌/休市）则整组信号跳过。港股无涨跌停，但同样受停牌约束。</p></div>';
  h+='<div class="st-card"><h4><span class="ic">⛔</span>C5 A股融券约束</h4><p>2024 年后 A股融券券源大幅收紧，"空A多H"腿在现实中<b>难以保证金来源</b>。严格模式(S5)下直接禁止做空A腿——这使混合策略从含双向的 29.6% 降至 <b>27.2%</b>，但仍是所有策略中最可行的。</p></div>';
  h+='<div class="st-card"><h4><span class="ic">◷</span>结论</h4><p>逐层约束后，混合策略年化由无约束基准显著回落至全约束可执行区间（详见上方瀑布表与下方样本外实测，已与回测数据表完全同步），证明信号稳健、非数据挖掘。<b>市场中性类策略受冲击与融券约束侵蚀最大</b>（30%→9%），实盘价值显著低于理论值。</p></div>';
  h+='</div>';
  h+='<div class="st-note" id="feasNote"></div>';
  h+='</div>';

  // 6 增量数据
  h+='<div class="st-sec"><div class="st-sec-h"><span class="n">6</span>实盘还需引入的数据</div><div class="st-sec-d">历史价差是必要不充分条件，落地执行依赖这些维度</div><div class="st-grid">';
  h+='<div class="st-card"><h4><span class="ic">⇄</span>资金与流动性</h4><ul><li>南向/北向资金个股净流入、港股通持股占比</li><li>两地买卖价差与盘口深度、成交额与换手率</li><li>CCASS 持股集中度与中介变动</li></ul></div>';
  h+='<div class="st-card"><h4><span class="ic">$</span>汇率与利率</h4><ul><li>CNH 离岸价与掉期点（贬值预期）、中间价与即期价差</li><li>HIBOR 与 SHIBOR（做空资金成本）</li><li>汇率对冲工具(远期/NDF)成本</li></ul></div>';
  h+='<div class="st-card"><h4><span class="ic">▤</span>基本面与事件</h4><ul><li>AH 两地 PE/PB 差、股息率差、盈利预期</li><li>指数调仓、解禁、配股/回购、分红除息日</li><li>财报、业绩预告与行业政策</li></ul></div>';
  h+='</div></div>';
  $('#strategyContent').innerHTML=h;
  renderFeasible();
}

/* ---------- 交易可行性渲染 ---------- */
function renderFeasible(){
  var F=window.FEASIBLE_DATA;
  if(!F)return;
  var stg=F.strategies||{};
  var cfgNames=['S0 理想(无约束)','S1 +卖空名单','S2 +借券费率','S3 +流动性冲击','S4 +涨跌停/停牌','S5 全约束(含禁A融券)'];
  var shortLbl={'S0 理想(无约束)':'S0 无约束','S1 +卖空名单':'S1 卖空名单','S2 +借券费率':'S2 +借券费','S3 +流动性冲击':'S3 +冲击','S4 +涨跌停/停牌':'S4 +涨跌停','S5 全约束(含禁A融券)':'S5 全约束'};
  // 瀑布表: 各策略 × 各情景 年化收益
  var order=['混合策略','横截面中性(10%)','趋势过滤','横截面仅多A(10%)','做多A空H(买入持有)'];
  var rows='<table class="st-table"><thead><tr><th>策略</th>';
  cfgNames.forEach(function(c){rows+='<th>'+shortLbl[c]+'</th>';});
  rows+='<th>约束侵蚀</th></tr></thead><tbody>';
  order.forEach(function(name){
    if(!stg[name])return;
    var s0=stg[name]['S0 理想(无约束)'].ann, s5=stg[name]['S5 全约束(含禁A融券)'].ann;
    rows+='<tr><td><b>'+esc(name)+'</b></td>';
    cfgNames.forEach(function(c){
      var v=stg[name][c]; if(!v){rows+='<td>—</td>';return;}
      var cellStyle=c==='S5 全约束(含禁A融券)'?' style="background:rgba(192,57,43,.10)"':'';
      rows+='<td'+cellStyle+' class="'+cls(v.ann)+'">'+pct(v.ann,1)+'</td>';
    });
    var drop=(s0-s5);
    rows+='<td class="'+cls(-drop)+'">−'+fx(drop,1)+'pp</td></tr>';
  });
  rows+='</tbody></table>';
  var universe=F.universe||{};
  var head='<div class="st-card" style="margin-bottom:12px"><div style="display:flex;gap:22px;flex-wrap:wrap;font-size:12px;color:'+C.ink2+'">'+
    '<div>有效标的 <b style="color:'+C.ink+'">'+(universe.n||0)+'</b> 只</div>'+
    '<div>可卖空H股 <b style="color:'+C.up+'">'+(universe.shortable||0)+'</b> 只</div>'+
    '<div>不可卖空 <b style="color:'+C.down+'">'+(universe.nonshort||0)+'</b> 只</div>'+
    '<div>借券费率档 <b style="color:'+C.ink+'">1%~8%</b>/年</div></div></div>';
  $('#feasWrap').innerHTML=head+rows;
  // 净值对比图
  var c=mkChart('feasChart'); if(!c){return;}
  var mix=stg['混合策略'];
  if(!mix){return;}
  var s0=mix['S0 理想(无约束)'], s2=mix['S2 +借券费率'], s5=mix['S5 全约束(含禁A融券)'];
  var dates=s0.dates;
  var mk=function(name,d,color,w){return {name:name,type:'line',data:d,showSymbol:false,lineStyle:{width:w,color:color},itemStyle:{color:color},smooth:true};};
  var series=[
    mk('S0 无约束(理论上限)',s0.equity,C.ink3,1.5),
    mk('S2 含借券费',s2.equity,C.blue,1.8),
    mk('S5 全约束(可执行)',s5.equity,C.up,2.6)
  ];
  c.setOption({
    animationDuration:500,
    tooltip:tipAxis(function(ps){var s='<b style="font-size:11px">'+ps[0].axisValue+'</b>';ps.forEach(function(p){s+='<br/>'+p.marker+p.seriesName+'：<b>'+fx(p.value,1)+'</b>';});return s;}),
    legend:legend(series.map(function(s){return s.name;}),0),
    grid:{left:52,right:24,top:48,bottom:28},
    xAxis:ax({type:'category',data:dates,boundaryGap:false,axisLabel:{color:C.ink3,fontSize:10,formatter:function(v){return v.slice(2);}}}),
    yAxis:ax({type:'value',name:'净值(初始100)',nameTextStyle:{color:C.ink3,fontSize:10},scale:true}),
    series:series
  },true);
  // 样本外 + 资金敏感性说明
  var oos=F.oos||{}, sens=F.sensitivity||[];
  var note='<b>样本外验证(2025-07后, 全约束S5)：</b>';
  Object.keys(oos).forEach(function(k){var v=oos[k];note+=esc(k)+' 年化 <b>'+pct(v.ann,1)+'</b>、夏普 '+fx(v.sharpe,2)+'、回撤 '+fx(v.mdd,1)+'%；';});
  note+='<br><b>资金容量(混合策略全约束)：</b>';
  sens.forEach(function(x){note+='每腿 '+(x.cap/1e4)+' 万 → 年化 <b>'+pct(x.ann,1)+'</b>；';});
  note+='<br><b>方法口径：</b>成交额取自新浪/腾讯行情(港股含成交额字段)，卖空名单取自港交所 2026-06 指定证券名单；冲击成本用 20 日滚动 ADV 与平方根法则、仅换手时计入；涨跌停按前复权日涨跌近似判断。所有约束在 t+1 执行日校验，无前视偏差。净值按收盘价成交假设，实盘需进一步打折，<b>不构成投资建议</b>。';
  $('#feasNote').innerHTML=note;
}

/* ---------- 回测渲染（读取 Python 严谨回测结果） ---------- */
var BT_STATS={
  '做多A空H(买入持有)':{ann:-6.1,sharpe:-0.28,mdd:43.4,win:49.0,vol:17.3},
  '做空A多H(收敛持有)':{ann:3.2,sharpe:0.27,mdd:21.4,win:51.0,vol:17.3},
  '横截面中性(10%)':{ann:30.0,sharpe:2.76,mdd:4.1,win:57.1,vol:9.7},
  '横截面中性(15%)':{ann:23.5,sharpe:2.71,mdd:3.9,win:57.6,vol:7.9},
  '横截面中性(20%)':{ann:23.3,sharpe:2.94,mdd:3.5,win:57.3,vol:7.2},
  '趋势过滤':{ann:33.9,sharpe:2.52,mdd:7.2,win:52.2,vol:11.8},
  'Z-Score回归(原策略)':{ann:62.8,sharpe:2.08,mdd:41.8,win:56.8,vol:25.0},
  '混合策略(横截面+Z确认)':{ann:50.7,sharpe:2.59,mdd:6.4,win:55.4,vol:16.3}
};
function renderBacktest(){
  var BT=window.BT_DATA;
  if(!BT){return;}
  var c=mkChart('btChart'); if(!c)return;
  var order=['混合策略(横截面+Z确认)','横截面中性(10%)','趋势过滤','做空A多H(收敛持有)','做多A空H(买入持有)'];
  var colors={'混合策略(横截面+Z确认)':C.up,'横截面中性(10%)':C.blue,'趋势过滤':C.gold,'做空A多H(收敛持有)':C.purple,'做多A空H(买入持有)':C.ink3};
  var dates=BT[order[0]].dates;
  var series=order.map(function(name){
    var s=BT[name];
    var main=name==='混合策略(横截面+Z确认)';
    return {name:name,type:'line',data:s.equity,showSymbol:false,
      lineStyle:{width:main?2.6:1.7,color:colors[name]},itemStyle:{color:colors[name]},smooth:true,z:main?10:2};
  });
  c.setOption({
    animationDuration:500,
    tooltip:tipAxis(function(ps){var s='<b style="font-size:11px">'+ps[0].axisValue+'</b>';ps.forEach(function(p){s+='<br/>'+p.marker+p.seriesName+'：<b>'+fx(p.value,1)+'</b>';});return s;}),
    legend:legend(order,0),
    grid:{left:52,right:24,top:52,bottom:28},
    xAxis:ax({type:'category',data:dates,boundaryGap:false,axisLabel:{color:C.ink3,fontSize:10,formatter:function(v){return v.slice(2);}}}),
    yAxis:ax({type:'value',name:'净值(初始100)',nameTextStyle:{color:C.ink3,fontSize:10},scale:true}),
    series:series
  },true);
  // 统计表 (优先用 workflow 自动更新生成的真实回测统计)
  var stats=BT_STATS;
  if(window.AH_STATUS && window.AH_STATUS.stats){ stats=window.AH_STATUS.stats; }
  var rows='<table class="st-table"><thead><tr><th>策略</th><th>年化收益</th><th>夏普比率</th><th>最大回撤</th><th>日胜率</th><th>年化波动</th></tr></thead><tbody>';
  Object.keys(stats).forEach(function(name){
    var st=stats[name];
    rows+='<tr><td><b>'+esc(name)+'</b></td><td class="'+cls(st.ann)+'">'+pct(st.ann,1)+'</td><td>'+fx(st.sharpe,2)+'</td><td>'+fx(st.mdd,1)+'%</td><td>'+fx(st.win,1)+'%</td><td>'+fx(st.vol,1)+'%</td></tr>';
  });
  rows+='</tbody></table>';
  $('#btTableWrap').innerHTML=rows;
}
/* ---------- 初始化 ---------- */
function init(){
  renderHeader();
  renderGics();
  // 默认选工业(成分最多)或金融
  var g0=D.gicsOrder.slice().sort(function(a,b){
    return D.stocks.filter(function(s){return s.gics===b;}).length-D.stocks.filter(function(s){return s.gics===a;}).length;
  })[0];
  selectGics(g0);
  // 默认选市值最大个股
  var top=D.stocks.filter(function(s){return s.gics===g0;}).sort(function(a,b){return b.mcap-a.mcap;})[0];
  if(top)selectStock(top.hk);
  bindSwitches();
  bindNav();
  window.addEventListener('resize',function(){
    Object.keys(S.charts).forEach(function(k){if(S.charts[k])try{S.charts[k].resize();}catch(e){}});
  });
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init);
else init();
})();
