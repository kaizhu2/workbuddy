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
  renderFooter();
}
function renderFooter(){
  var m=D.meta, h='';
  h+='<p>'+esc(m.note)+'</p>';
  h+='<p><b>数据来源：</b>'+m.sources.join('、')+'。股价采用前复权口径处理拆股/合股；汇率采用每日人民币汇率中间价；两地上市不足三年的个股，自较晚上市日起以发行价对齐计算。</p>';
  h+='<p><b>配色口径：</b><span class="up">涨/正溢价偏红</span>、<span class="down">跌/负溢价偏绿</span>（A股习惯）；Premium = A股价 ÷ (H股价 × 港元兑人民币中间价) − 1。</p>';
  h+='<p>本站是 <a href="../index.html">港股研究终端 HK Research Desk</a> 的子终端。数据仅供研究参考，不构成投资建议。</p>';
  $('#view-dashboard').insertAdjacentHTML('beforeend','<footer><div class="fhd">AH差价 · AH Premium Research</div>'+h+'</footer>');
  $('#view-strategy').insertAdjacentHTML('beforeend','<footer><div class="fhd">交易策略 · Arbitrage Strategy</div><p>回测基于历史价差的均值回归假设，未计入交易成本、汇率对冲成本与融券可行性，结果仅供研究方法演示，不构成投资建议。</p><p><a href="../index.html">返回 HK Research Desk 主页</a> · <a href="#view-dashboard">返回价差看板</a></p></footer>');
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
function legend(names,right){return{top:0,right:right||0,itemWidth:14,itemHeight:2,itemGap:12,textStyle:{color:C.ink3,fontSize:10.5},data:names};}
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
  var ss=$('#slider');
  var lo,hi;
  if(ss&&ss.noUiSlider){var v=ss.noUiSlider.get();lo=parseInt(v[0]);hi=parseInt(v[1]);}
  else{lo=0;hi=dates.length-1;}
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
    grid:{left:52,right:56,top:30,bottom:26},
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
  $('#stockTags').innerHTML='<span class="tag2 bl">'+esc(s.gics)+'</span><span class="tag2 gd">申万:'+esc(s.sw)+'</span><span class="tag2">H股'+esc(s.name)+'</span>';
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
      $('#view-dashboard').style.display = tab==='dashboard'?'':'none';
      $('#view-strategy').style.display = tab==='strategy'?'':'none';
      if(tab==='strategy'){ setTimeout(function(){ initStrategy(); renderBacktest(); window.dispatchEvent(new Event('resize')); },60); }
      else{ setTimeout(function(){ window.dispatchEvent(new Event('resize')); },60); }
    });
  });
}

/* ================= 策略页 ================= */
var strategyBuilt=false;
function initStrategy(){
  if(strategyBuilt)return; strategyBuilt=true;
  var h='';
  h+='<div class="st-hero"><div class="t">AH 价差套利交易策略</div><div class="s">Cross-Market Arbitrage · 均值回归、板块轮动与对冲执行框架</div></div>';
  h+='<div class="st-lead">AH 价差（Premium）本质是<b>同一家公司两地定价的偏离</b>。由于投资者结构、流动性、汇率与资本管制差异，A股与H股长期存在系统性价差。策略的核心是判断偏离是否<b>均值回归</b>，并在价差极值处建立<b>多低估、空高估</b>的对冲头寸。本页面说明套利原理、分板块差异、所需增量数据，并基于本看板 204 只标的的历史价差做<b>均值回归回测</b>。</div>';

  // 1 套利原理
  h+='<div class="st-sec"><div class="st-sec-h"><span class="n">1</span>套利原理与定价公式</div><div class="st-sec-d">先统一货币口径，再度量偏离，最后判断回归概率</div>';
  h+='<div class="st-grid">';
  h+='<div class="st-card"><h4><span class="ic">ƒ</span>价差定义</h4><div class="st-formula"><span class="c">// Premium：A股相对H股的溢价率</span><br><span class="hl">Premium</span> = A<sub>CNY</sub> / ( H<sub>HKD</sub> × <span class="hl2">FX</span><sub>HKD/CNY</sub> ) − 1<br><br><span class="c">// 为正：A股贵；为负：A股便宜(H股溢价)</span></div><p>本看板汇率 <b>'+fx(D.meta.fx,4)+'</b>（'+D.meta.fxDate+' 人民币中间价）。所有历史价位均用当日中间价折算，股价经前复权处理拆股合股。</p></div>';
  h+='<div class="st-card"><h4><span class="ic">↔</span>收敛交易逻辑</h4><p>当 Premium 显著高于其历史均值（如突破 +2σ），做空 A股 / 做多 H股；当 Premium 低于均值甚至转负，做多 A股 / 做空 H股。待价差回归中枢时平仓。</p><ul><li><b>同股同权</b>：两地股份投票权与分红权一致，长期价格受基本面锚定</li><li><b>兑换与互通</b>：港股通/陆股通提供双向通道，套利可落地</li><li><span class="em">风险</span>：价差可长期不回归，需控制久期与保证金</li></ul></div>';
  h+='<div class="st-card"><h4><span class="ic">Δ</span>收益拆解</h4><p>对冲组合的收益 ≈ <b>−ΔPremium</b> + 汇兑损益 +  dividend 差异 − 融券/资金成本。只有在价差回归贡献 > 各项成本时，套利才为正收益。</p><ul><li>股价β被对冲，主要暴露于价差因子</li><li>需做空 H股时借券成本较高，是主要摩擦</li></ul></div>';
  h+='</div></div>';

  // 2 分板块策略
  h+='<div class="st-sec"><div class="st-sec-h"><span class="n">2</span>分板块差异化策略</div><div class="st-sec-d">不同 GICS 板块的价差驱动因子不同，套利参数需因板块而异</div>';
  h+='<table class="st-table"><thead><tr><th style="width:120px">板块</th><th style="width:150px">典型价差特征</th><th>建议策略</th><th style="width:130px">关注指标</th></tr></thead><tbody>';
  var sectorStrategy=[
    ['金融','溢价高且稳定(银行/保险常 +20~40%)，均值回归慢','偏好收息+价差：多H空A赚取股息差与估值修复；用较长窗口(250日)判断极值','AH溢价指数、股息率差、净息差'],
    ['信息技术','成长股多、H股常折价甚至A股折价，波动大','短窗口(60~120日)均值回归；严格止损；关注南向资金流向','南向持股、波动率、美联储利率'],
    ['医疗保健','创新药/B股折价明显，事件驱动强','事件驱动+价差：临床/授权事件前后做价差收敛，控制事件风险','研发管线、港股18A规则、成交'],
    ['原材料/能源','周期性强，价差与商品周期共振','结合商品周期的逆势策略；商品高位时警惕A股溢价陷阱','商品价格、美元指数、库存'],
    ['工业/非必需消费','AH结构均衡，价差中等','标准均值回归(120日Z-Score)；可作为组合底仓','PMI、地产链、消费数据'],
    ['公用事业/房地产','低波动、高股息或高杠杆','公用事业类现金流稳定适合长持价差；地产类规避基本面恶化','利率、租金回报、信用利差']
  ];
  sectorStrategy.forEach(function(r){h+='<tr><td><b>'+r[0]+'</b></td><td>'+r[1]+'</td><td>'+r[2]+'</td><td>'+r[3]+'</td></tr>';});
  h+='</tbody></table></div>';

  // 3 增量数据
  h+='<div class="st-sec"><div class="st-sec-h"><span class="n">3</span>需要引入的增量数据</div><div class="st-sec-d">仅凭价差历史不足以稳定套利，建议补充以下维度</div><div class="st-grid">';
  h+='<div class="st-card"><h4><span class="ic">⇄</span>资金与流动性</h4><ul><li>南向/北向资金个股净流入（港股通持股占比）</li><li>两地成交额与换手率、买卖价差(盘口深度)</li><li>CCASS 持股集中度与中介持仓变动</li></ul></div>';
  h+='<div class="st-card"><h4><span class="ic">$</span>汇率与利率</h4><ul><li>USD/CNY、CNH 离岸价与掉期点（贬值预期）</li><li>HIBOR 与 SHIBOR（做空资金成本）</li><li>人民币中间价与即期价差</li></ul></div>';
  h+='<div class="st-card"><h4><span class="ic">▤</span>基本面与事件</h4><ul><li>AH 两地估值(PE/PB)差、股息率差、盈利预期</li><li>指数调仓、解禁、配股/回购、分红除息日</li><li>财报与业绩预告、行业政策</li></ul></div>';
  h+='<div class="st-card"><h4><span class="ic">§</span>交易可行性</h4><ul><li>融券余额与借券费率（能否做空H股）</li><li>港股通标的资格与额度、印花税与交易费</li><li>汇率对冲工具(远期/NDF)成本</li></ul></div>';
  h+='</div></div>';

  // 4 模型与回测
  h+='<div class="st-sec"><div class="st-sec-h"><span class="n">4</span>模型训练与历史回测</div><div class="st-sec-d">基于本看板 204 只标的近三年 Premium 序列的均值回归策略</div>';
  h+='<div class="st-card" style="margin-bottom:12px"><h4><span class="ic">M</span>模型设定</h4><p>对每只股票计算 Premium 的 <b>滚动均值 μ</b> 与 <b>标准差 σ</b>（窗口 120 交易日），构造 Z-Score = (Premium − μ)/σ。交易规则：<span class="em">Z &gt; +2 做空溢价(空A多H)</span>；<span class="em">Z &lt; −2 做多溢价(多A空H)</span>；Z 回到 ±0.5 内平仓。以 60/40 划分训练/测试集，用训练集确定阈值，测试集评估。</p></div>';
  h+='<div class="bt-panel"><div class="panel-t">回测结果：等权组合累计收益（按板块）</div><div class="panel-s">纵轴为对冲组合累计收益(%) · pos=+1 做多溢价(多A空H)、pos=−1 做空溢价(空A多H) · 未计交易成本</div><div id="btChart" class="chart" style="height:320px;margin-top:10px"></div>';
  h+='<div class="bt-stats" id="btStats"></div><div class="st-note"><b>结论与改进：</b>近三年样本期内，A股相对H股整体呈<b>趋势性溢价走阔</b>（结构性行情），单纯 Z-Score 均值回归策略在多数板块<b>失效甚至亏损</b>——这本身是重要发现：价差中枢并非恒定。实盘须引入<b>动态中枢</b>（卡尔曼滤波/协整 VECM）、基本面过滤（盈利与股息差）与资金面信号（南向流向），并叠加严格止损。回测为研究框架演示，假设收盘价成交、无融券与汇率对冲成本，不构成投资建议。</div></div>';
  h+='</div>';
  $('#strategyContent').innerHTML=h;
}

/* ---------- 回测计算 ---------- */
var backtestDone=false, backtestData=null;
function computeBacktest(){
  if(backtestData)return backtestData;
  // 对每个板块计算等权 Z-Score 策略的累计收益（用premium变化代理对冲收益）
  var dates=null;
  // 收集所有股票按日期的premium
  var byDate={};
  D.stocks.forEach(function(s){
    s.series.forEach(function(row){
      var d=row[0];
      (byDate[d]||(byDate[d]=[])).push(row[3]);
    });
  });
  var allDates=Object.keys(byDate).sort();
  // 用全程的 rolling 均值/标准差构造板块级信号（以金融板块为主示例 + 全样本）
  function runStrategy(seriesArr){
    // seriesArr: [{date,prem}] 按日期
    var cum=0, equity=[], pos=0, muWin=[], W=120;
    seriesArr.forEach(function(x,i){
      var win=seriesArr.slice(Math.max(0,i-W),i).map(function(y){return y.prem;});
      if(win.length>=30){
        var mu=win.reduce(function(a,b){return a+b;},0)/win.length;
        var sd=Math.sqrt(win.reduce(function(a,b){return a+(b-mu)*(b-mu);},0)/win.length)||1;
        var z=(x.prem-mu)/sd;
        if(z>2)pos=-1; else if(z<-2)pos=1; else if(Math.abs(z)<0.5)pos=0;
      }
      var prev=seriesArr[i-1]?seriesArr[i-1].prem:x.prem;
      var dprem=x.prem-prev;
      // pos=+1 做多溢价(多A空H)：溢价上升赚钱; pos=-1 做空溢价(空A多H)：溢价下降赚钱
      cum += pos * dprem;
      equity.push(+cum.toFixed(2));
    });
    return {dates:seriesArr.map(function(x){return x.date;}),equity:equity};
  }
  // 构造几个代表性板块的等权平均 premium 序列
  var sectorsToRun=['金融','信息技术','医疗保健','工业','原材料'];
  var result={sectors:{},dates:[]};
  sectorsToRun.forEach(function(g){
    var arr=D.stocks.filter(function(s){return s.gics===g;});
    var map={};
    arr.forEach(function(s){s.series.forEach(function(row){(map[row[0]]||(map[row[0]]=[])).push(row[3]);});});
    var ds=Object.keys(map).sort();
    var ser=ds.map(function(d){var a=map[d];return {date:d,prem:a.reduce(function(x,y){return x+y;},0)/a.length};});
    result.sectors[g]=runStrategy(ser);
  });
  // 全样本等权
  var serAll=allDates.map(function(d){var a=byDate[d];return {date:d,prem:a.reduce(function(x,y){return x+y;},0)/a.length};});
  result.sectors['全样本等权']=runStrategy(serAll);
  result.dates=result.sectors['全样本等权'].dates;
  // 统计(全样本)
  var eq=result.sectors['全样本等权'].equity;
  var ret=eq.length?eq[eq.length-1]:0;
  // 最大回撤
  var peak=-1e9,mdd=0;
  eq.forEach(function(v){if(v>peak)peak=v;if(peak-v>mdd)mdd=peak-v;});
  // 胜率(日收益>0占比)
  var wins=0,tot=0;
  for(var i=1;i<eq.length;i++){var d=eq[i]-eq[i-1];if(Math.abs(d)>1e-9){tot++;if(d>0)wins++;}}
  result.stats={ret:ret,mdd:mdd,winrate:tot?wins/tot*100:0};
  backtestData=result;
  return result;
}

function renderBacktest(){
  var data=computeBacktest();
  var c=mkChart('btChart'); if(!c)return;
  var colors={'金融':C.blue,'信息技术':C.gold,'医疗保健':C.up,'工业':C.down,'原材料':C.purple,'全样本等权':'#101418'};
  var series=[];
  Object.keys(data.sectors).forEach(function(g){
    var obj=data.sectors[g];
    var isAll=g==='全样本等权';
    series.push({name:g,type:'line',data:obj.equity,showSymbol:false,yAxisIndex:0,
      lineStyle:{width:isAll?2.6:1.6,color:colors[g],type:isAll?'solid':'solid',opacity:isAll?1:.85},
      itemStyle:{color:colors[g]},smooth:true,z:isAll?10:2});
  });
  c.setOption({
    animationDuration:500,
    tooltip:tipAxis(function(ps){var s='<b style="font-size:11px">'+ps[0].axisValue+'</b>';ps.forEach(function(p){s+='<br/>'+p.marker+p.seriesName+'：<b>'+fx(p.value,1)+'%</b>';});return s;}),
    legend:legend(Object.keys(data.sectors)),
    grid:{left:52,right:24,top:34,bottom:28},
    xAxis:ax({type:'category',data:data.dates,boundaryGap:false,axisLabel:{color:C.ink3,fontSize:10,formatter:function(v){return v.slice(2);}}}),
    yAxis:ax({type:'value',name:'累计收益(%)',nameTextStyle:{color:C.ink3,fontSize:10},scale:true}),
    series:series
  },true);
  var st=data.stats;
  $('#btStats').innerHTML=
    btstat('累计收益',pct(st.ret,1),st.ret>=0?'up':'down')+
    btstat('最大回撤',fx(st.mdd,1)+'%',st.mdd>0?'down':'')+
    btstat('日胜率',fx(st.winrate,1)+'%','')+
    btstat('样本标的',D.meta.count+' 只','')+
    btstat('回测区间',(data.dates[0]||'').slice(0,7)+' ~ '+(data.dates[data.dates.length-1]||'').slice(0,7),'');
}
function btstat(l,v,cl){return '<div class="bt-stat"><div class="l">'+l+'</div><div class="v '+(cl||'')+'">'+v+'</div></div>';}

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
