/* ETF 高级分析实验室：历史面板 / 信号 / 回测 / 时间机器 / 预警 / 对比 / 导出
 * 依赖：data.js (window.ETF_DATA) + echarts + app.js 暴露的 mk/n/sgn/cls 风格（此处自带一份）
 * 只在总览页加载（index.html）。所有计算基于 244 个交易日的行情与资金流重建。 */
(function(){
  'use strict';
  var D = window.ETF_DATA; if (!D) return;
  var C = D.cats, M = D.meta, W = (M.combo&&M.combo.weights) || {m20:.35,m5:.25,fi:-.10,dev:.40};
  var S = D.summary||{}, ST = D.state_team||{}, FD = D.feeders||{};
  var UP=window.WB.upColor(), DOWN=window.WB.downColor(), INK='#101418', INK2='#3d4750', INK3='#6b7580', LINE='#e3e6ea';
  var PURPLE='#5b3fa8', GOLD='#a9812f';
  var charts = [];
  function n(x,d){ d=(d===undefined)?1:d; return (x>=0?'':'-')+Math.abs(x).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}); }
  function sgn(x,d){ return (x>0?'+':'')+n(x,d); }
  function cls(x){ return x>0?'up':(x<0?'down':'flat'); }
  function $(id){ return document.getElementById(id); }
  function mk(el,opt){ if(!el) return null; var c=(echarts.getInstanceByDom(el)||echarts.init(el,null,{renderer:'canvas'})); c.setOption(opt); charts.push(c); return c; }
  var AX={axisLine:{lineStyle:{color:LINE}},axisTick:{show:false},axisLabel:{color:INK3,fontSize:10.5},splitLine:{lineStyle:{color:'#f0f2f5'}}};

  /* ============ 1. 历史面板：统一交易日轴 + 前值填充 + 截面因子 ============ */
  var keys = C.map(function(c){return c.key;}), byk = {}, panel = {}, PX_DATES = [];
  C.forEach(function(c){ byk[c.key]=c; });
  (function buildPanel(){
    var allp = {};
    C.forEach(function(c){ (c.benches&&c.benches[0]?c.benches[0].series:[]).forEach(function(x){ allp[x[0]]=1; }); });
    var allDates = Object.keys(allp).sort();
    PX_DATES = allDates.filter(function(d){
      return C.filter(function(c){ return (c.benches&&c.benches[0]?c.benches[0].series:[]).some(function(x){return x[0]===d;}); }).length >= Math.max(6, Math.floor(C.length / 2));
    });
    C.forEach(function(c){
      var raw = {};
      (c.benches&&c.benches[0]?c.benches[0].series:[]).forEach(function(x){ raw[x[0]]=x[1]; });
      var fl = {}; c.dates.forEach(function(d,i){ fl[d]=c.flows[i]; });
      var px = {}, last = null;
      PX_DATES.forEach(function(d){ if(raw[d]!==undefined) last=raw[d]; px[d]=last; });
      panel[c.key] = {px:px, fl:fl, amt:c.amt_daily||1};
    });
  })();

  function zrank(d){
    var ks=Object.keys(d), N=ks.length; if(N<2){var z={};ks.forEach(function(k){z[k]=0;});return z;}
    var idx=ks.map(function(k,i){return {v:d[k],i:i};}).sort(function(a,b){return a.v-b.v;});
    var r={}; idx.forEach(function(x,j){ r[x.i]=j; });
    var o={}; ks.forEach(function(k,i){ o[k]=r[i]/(N-1)*2-1; }); return o;
  }
  function factorsAt(i){
    var out={};
    keys.forEach(function(k){
      var v=panel[k], d0=PX_DATES[i], p0=v.px[d0], p20=v.px[PX_DATES[i-20]], p5=v.px[PX_DATES[i-5]];
      if(!(p0&&p20&&p5)) return;
      var fls=[]; for(var j=i-19;j<=i;j++) fls.push(v.fl[PX_DATES[j]]||0);
      var ma=[], p60=v.px[PX_DATES[i-60]];
      for(var j=i-59;j<=i;j++){ var x=v.px[PX_DATES[j]]; if(x) ma.push(x); }
      var dev = (p60 && ma.length) ? p0/(ma.reduce(function(a,b){return a+b;},0)/ma.length)-1 : 0;
      out[k]={ m20:p0/p20-1, m5:p0/p5-1, fi:fls.reduce(function(a,b){return a+b;},0)/(v.amt*20)*100, dev:dev };
    });
    return out;
  }
  function scoreAt(i){
    var f=factorsAt(i), ks=Object.keys(f);
    function zr(get){ var d={}; ks.forEach(function(k){d[k]=get(f[k]);}); return zrank(d); }
    var a=zr(function(x){return x.m20;}), b=zr(function(x){return x.m5;}),
        c=zr(function(x){return x.fi;}), e=zr(function(x){return x.dev;});
    var s={}; ks.forEach(function(k){ s[k]=W.m20*a[k]+W.m5*b[k]+W.fi*c[k]+W.dev*e[k]; });
    return s;
  }
  // 预计算每天截面评分与因子（供回测/时间机器复用）
  var SCORES=[], FACTS=[];
  for(var i=0;i<PX_DATES.length;i++){
    var f=factorsAt(i), ks=Object.keys(f);
    FACTS.push(f);
    if(ks.length>=Math.max(6, Math.floor(C.length / 2))){
      var a=zrank({}),b=zrank({}),c=zrank({}),e=zrank({});
      ks.forEach(function(k){a[k]=f[k].m20;b[k]=f[k].m5;c[k]=f[k].fi;e[k]=f[k].dev;});
      a=zrank(a);b=zrank(b);c=zrank(c);e=zrank(e);
      var s={}; ks.forEach(function(k){s[k]=W.m20*a[k]+W.m5*b[k]+W.fi*c[k]+W.dev*e[k];});
      SCORES.push(s);
    } else SCORES.push(null);
  }

  /* ============ 2. 组件：区块标题 / KPI 小卡 ============ */
  function sectionHead(en,zh){ return '<div class="sh"><span class="en">'+en+'</span><h2>'+zh+'</h2><div class="line"></div></div>'; }
  function sigCard(o){
    return '<div class="sg-card '+(o.tone||'flat')+'"><div class="sg-top"><span class="sg-nm">'+o.name+'</span><span class="sg-tag">'+o.tag+'</span></div>'+
      '<div class="sg-big">'+o.big+'</div><div class="sg-desc">'+o.desc+'</div></div>';
  }

  /* ============ 3. 加速度 / 持续性 信号 ============ */
  // accel<0 且 pos_days 低 → 卖压加速；accel>0 且 pos_days 低 → 卖压衰竭；等等
  function buildSignals(){
    var el=$('sigCards'); if(!el) return;
    var defs = [
      {key:'国家队载体', sub:(ST.n||21)+' 只宽基合计', f20:ST.f20, f5:ST.f5, f1:ST.f1, accel:null, pos:null},
      {key:'A股大盘', sub:'配置型资金', f20:null, f5:null, f1:null, accel:null, pos:null},
      {key:'美股宽基', sub:'Top50核心', f20:null, f5:null, f1:null, accel:null, pos:null},
      {key:'美股黄金', sub:'全球避险锚', f20:null, f5:null, f1:null, accel:null, pos:null},
      {key:'比特币ETF', sub:'加密风险偏好', f20:null, f5:null, f1:null, accel:null, pos:null}
    ];
    var pick = function(key){ return byk[key]; };
    defs[1].c=pick('a_large'); defs[2].c=pick('us_core'); defs[3].c=pick('us_gold'); defs[4].c=pick('us_btc');
    var cards = defs.map(function(x){
      var c=x.c;
      var f20 = c?c.f20:(x.f20||0), f5=c?c.f5:(x.f5||0), f1=c?c.f1:(x.f1||0);
      var accel = c?c.accel:null, pos = c?c.pos_days:null;
      var tag, big, desc, tone;
      if(accel===null){ // 国家队：用 5日 vs 20日均值方向推断
        var slope = f5/5 - f20/20;
        accel = slope*5;
        pos = null;
      }
      if(f20<0 && accel>0){ tag='卖压衰竭'; big='流出减速'; tone='warn';
        desc='20 日仍净流出 '+n(Math.abs(f20),0)+' 亿，但流出速度在放缓'+(pos!==null?'（'+pos+'/20 日为正）':'')+'——抛压接近耗尽，是筑底的早期信号，但尚未反转。'; }
      else if(f20<0 && accel<=0){ tag='加速流出'; big='卖压加剧'; tone='down';
        desc='20 日净流出 '+n(Math.abs(f20),0)+' 亿且仍在加速'+(pos!==null?'（仅 '+pos+'/20 日为正）':'')+'——下跌动能未衰，不要急着抄底。'; }
      else if(f20>=0 && accel>0){ tag='动能延续'; big='资金加速流入'; tone='up';
        desc='20 日净流入 '+n(f20,0)+' 亿且仍在加速'+(pos!==null?'（'+pos+'/20 日为正）':'')+'——趋势资金正在强化，可顺势跟踪。'; }
      else { tag='动能衰减'; big='流入减速'; tone='warn';
        desc='20 日净流入 '+n(f20,0)+' 亿，但流入速度放缓'+(pos!==null?'（'+pos+'/20 日为正）':'')+'——追高风险上升，关注是否转负。'; }
      return {name:x.key, sub:x.sub, tag:tag, big:big, desc:desc, tone:tone};
    });
    el.innerHTML = cards.map(sigCard).join('');
  }

  /* ============ 4. 资金持续性图（pos_days） ============ */
  function buildPersist(){
    var el=$('chartPersist'); if(!el) return;
    var list=C.slice().sort(function(a,b){return b.pos_days-a.pos_days;});
    mk(el,{
      grid:{left:88,right:44,top:14,bottom:24},
      tooltip:{trigger:'item',formatter:function(p){var c=list[p.dataIndex];
        return '<b>'+c.short+'</b><br>近 20 日中 '+c.pos_days+' 日净流入<br>资金强度 '+sgn(c.intensity20,1)+'%';}},
      xAxis:Object.assign({},AX,{type:'value',max:20,interval:5,axisLabel:{color:INK3,fontSize:10}}),
      yAxis:{type:'category',data:list.map(function(c){return c.short;}),axisLine:{show:false},axisTick:{show:false},
        axisLabel:{color:INK2,fontSize:11,fontWeight:600}},
      series:[{type:'bar',barWidth:'56%',data:list.map(function(c){
          var v=c.pos_days, col=v>=12?UP:(v<=6?DOWN:'#9aa3ad');
          return {value:v,itemStyle:{color:col,borderRadius:[0,4,4,0]}};}),
        label:{show:true,position:'right',fontSize:10,color:INK3,formatter:'{c}/20'}}]
    });
  }

  /* ============ 5. 多空净值回测曲线 ============ */
  function buildBacktest(){
    var el=$('chartBacktest'); if(!el) return;
    var H=10, nav={hi:[100],lo:[100],mid:[100],ls:[100]}, ds=[PX_DATES[60]];
    for(var i=60;i+H<PX_DATES.length;i+=H){
      var s=SCORES[i]; if(!s){continue;}
      var ks=Object.keys(s).sort(function(a,b){return s[b]-s[a];});
      var seg=Math.max(1,Math.floor(ks.length/3)), top=ks.slice(0,seg), bot=ks.slice(-seg);
      function ret(group){var r=0,cnt=0;group.forEach(function(k){var a=panel[k].px[PX_DATES[i]],b=panel[k].px[PX_DATES[i+H]];if(a&&b){r+=b/a-1;cnt++;}});return cnt?r/cnt:0;}
      var rh=ret(top),rl=ret(bot),rm=ret(ks);
      nav.hi.push(nav.hi[nav.hi.length-1]*(1+rh));
      nav.lo.push(nav.lo[nav.lo.length-1]*(1+rl));
      nav.mid.push(nav.mid[nav.mid.length-1]*(1+rm));
      nav.ls.push(nav.ls[nav.ls.length-1]*(1+rh-rl));
      ds.push(PX_DATES[i+H]);
    }
    var lab=$('btLabel'); if(lab) lab.innerHTML='样本内净值：多空 <b class="'+cls(nav.ls[nav.ls.length-1]-100)+'">'+n(nav.ls[nav.ls.length-1],1)+'</b> · 多头 '+n(nav.hi[nav.hi.length-1],1)+' · 空头 '+n(nav.lo[nav.lo.length-1],1)+'（起点 100，'+(nav.hi.length-1)+' 次调仓，每 '+H+' 日）';
    mk(el,{
      grid:{left:52,right:20,top:38,bottom:40},
      legend:{data:['多头(评分高1/3)','空头(评分低1/3)','等权基准','多空组合'],top:0,left:0,itemWidth:12,itemHeight:8,textStyle:{color:INK3,fontSize:10.5}},
      tooltip:{trigger:'axis',textStyle:{fontSize:11.5},formatter:function(ps){var s='<b>'+ps[0].axisValue+'</b>';ps.forEach(function(p){s+='<br>'+p.marker+p.seriesName+' '+n(p.value,1);});return s;}},
      xAxis:Object.assign({},AX,{type:'category',data:ds,boundaryGap:false,axisLabel:{color:INK3,fontSize:10,interval:Math.max(0,Math.floor(ds.length/6)-1),formatter:function(v){return v.slice(2,7);}}}),
      yAxis:Object.assign({},AX,{type:'value',scale:true,axisLabel:{color:INK3,fontSize:10}}),
      series:[
        {name:'多头(评分高1/3)',type:'line',data:nav.hi,symbol:'none',lineStyle:{color:UP,width:2}},
        {name:'空头(评分低1/3)',type:'line',data:nav.lo,symbol:'none',lineStyle:{color:DOWN,width:2}},
        {name:'等权基准',type:'line',data:nav.mid,symbol:'none',lineStyle:{color:INK3,width:1.4,type:'dashed'}},
        {name:'多空组合',type:'line',data:nav.ls,symbol:'none',lineStyle:{color:PURPLE,width:2.2},
          areaStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:'rgba(91,63,168,.14)'},{offset:1,color:'rgba(91,63,168,0)'}])},
          markLine:{silent:true,symbol:'none',label:{show:false},lineStyle:{color:'#cfd6de',width:1},data:[{yAxis:100}]}}
      ]
    });
  }

  /* ============ 6. 时间机器 ============ */
  var tmIdx = PX_DATES.length-1, tmChart=null;
  function tmSnapshot(i){
    var s=SCORES[i]||{}, ks=Object.keys(s).sort(function(a,b){return s[b]-s[a];});
    // 当日各类的 20日资金强度：用 20 日净流入/(amt*20)
    return ks.map(function(k){
      var c=byk[k], v=panel[k], d0=PX_DATES[i], fls=[];
      for(var j=i-19;j<=i;j++) fls.push(v.fl[PX_DATES[j]]||0);
      var f20=fls.reduce(function(a,b){return a+b;},0);
      var p0=v.px[d0], p20=v.px[PX_DATES[i-20]];
      return {key:k,short:c.short,score:s[k],f20:f20,inten:v.amt?f20/(v.amt*20)*100:0,ret20:p0&&p20?p0/p20-1:0};
    });
  }
  function drawTM(){
    var el=$('chartTM'); if(!el) return;
    var snap=tmSnapshot(tmIdx);
    var date=PX_DATES[tmIdx];
    var lab=$('tmDate'); if(lab) lab.textContent=date;
    var info=$('tmInfo'); if(info){
      var top3=snap.slice(0,3).map(function(x){return x.short;}).join(' / ');
      var bot=snap[snap.length-1];
      info.innerHTML='当日评分前三：<b>'+top3+'</b>　·　评分最低：<b>'+bot.short+'</b>（'+sgn(bot.score,2)+'）　·　样本内回测，非实盘';
    }
    if(!tmChart){ tmChart=(echarts.getInstanceByDom(el)||echarts.init(el,null,{renderer:'canvas'})); charts.push(tmChart); }
    tmChart.setOption({
      animationDuration:300,
      grid:{left:92,right:60,top:30,bottom:34},
      legend:{data:['资金强度','20日涨跌'],top:0,left:0,itemWidth:11,itemHeight:8,textStyle:{color:INK3,fontSize:10.5}},
      tooltip:{trigger:'axis',axisPointer:{type:'shadow'},textStyle:{fontSize:11.5},
        formatter:function(ps){var x=snap[ps[0].dataIndex];return '<b>'+x.short+'</b><br>评分 '+sgn(x.score,2)+'<br>20日强度 '+sgn(x.inten,1)+'%<br>20日涨跌 '+sgn(x.ret20*100,2)+'%';}},
      xAxis:[{type:'value',position:'bottom',axisLabel:{color:INK3,fontSize:10,formatter:'{value}%'},splitLine:{lineStyle:{color:'#f2f4f7'}},axisLine:{show:false}},
             {type:'value',position:'top',axisLabel:{color:INK3,fontSize:10,formatter:'{value}%'},splitLine:{show:false},axisLine:{show:false}}],
      yAxis:{type:'category',data:snap.map(function(x){return x.short;}),axisLine:{show:false},axisTick:{show:false},axisLabel:{color:INK2,fontSize:11,fontWeight:600}},
      series:[
        {name:'资金强度',type:'bar',data:snap.map(function(x){return {value:+x.inten.toFixed(1),itemStyle:{color:x.inten>=0?'rgba(200,50,43,.72)':'rgba(31,138,95,.72)',borderRadius:2}};})},
        {name:'20日涨跌',type:'scatter',yAxisIndex:0,xAxisIndex:1,symbolSize:9,data:snap.map(function(x){return +(x.ret20*100).toFixed(2);}),itemStyle:{color:GOLD}}
      ]
    },true);
  }
  function initTM(){
    var slider=$('tmSlider'); if(!slider) return;
    slider.min=60; slider.max=PX_DATES.length-1; slider.value=tmIdx;
    // 填充 datalist 刻度
    var dl=$('tmTicks'); if(dl){ dl.innerHTML=''; [60,100,150,200,PX_DATES.length-1].forEach(function(i){ if(i<PX_DATES.length){var o=document.createElement('option');o.value=i;dl.appendChild(o);} }); }
    slider.addEventListener('input',function(){ tmIdx=+this.value; drawTM(); });
    var prev=$('tmPrev'), next=$('tmNext');
    if(prev) prev.addEventListener('click',function(){ tmIdx=Math.max(60,tmIdx-1);slider.value=tmIdx;drawTM();});
    if(next) next.addEventListener('click',function(){ tmIdx=Math.min(PX_DATES.length-1,tmIdx+1);slider.value=tmIdx;drawTM();});
    var play=$('tmPlay'), playing=false, timer=null;
    if(play) play.addEventListener('click',function(){
      playing=!playing; this.textContent=playing?'⏸ 暂停':'▶ 播放';
      if(playing){ timer=setInterval(function(){ if(tmIdx>=PX_DATES.length-1){tmIdx=60;}else{tmIdx++;} slider.value=tmIdx;drawTM(); },280); }
      else clearInterval(timer);
    });
    drawTM();
  }

  /* ============ 7. 对比模式 ============ */
  var cmpA=null, cmpB=null, cmpChart=null;
  function cmpOption(aKey,bKey,mode){
    var a=panel[aKey], b=panel[bKey], dates=PX_DATES.slice(-90);
    var na=[], nb=[];
    // 可选：累计资金流 or 归一化价格
    if(mode==='price'){
      var pa=dates.map(function(d){return a.px[d];}), pb=dates.map(function(d){return b.px[d];});
      var fa=pa[0], fb=pb[0];
      na=pa.map(function(x){return x&&fa?+(x/fa*100).toFixed(2):null;});
      nb=pb.map(function(x){return x&&fb?+(x/fb*100).toFixed(2):null;});
    } else {
      var sa=0,sb=0;
      na=dates.map(function(d){sa+=(a.fl[d]||0);return +sa.toFixed(1);});
      nb=dates.map(function(d){sb+=(b.fl[d]||0);return +sb.toFixed(1);});
    }
    return {
      grid:{left:56,right:22,top:38,bottom:46},
      legend:{data:[byk[aKey].short,byk[bKey].short],top:0,left:0,itemWidth:12,itemHeight:8,textStyle:{color:INK3,fontSize:10.5}},
      tooltip:{trigger:'axis',textStyle:{fontSize:11.5},formatter:function(ps){var s='<b>'+ps[0].axisValue+'</b>';ps.forEach(function(p){s+='<br>'+p.marker+p.seriesName+' '+(p.value===null?'—':n(p.value,1));});return s;}},
      xAxis:Object.assign({},AX,{type:'category',data:dates,boundaryGap:false,axisLabel:{color:INK3,fontSize:10,interval:Math.floor(dates.length/6),formatter:function(v){return v.slice(5);}}}),
      yAxis:Object.assign({},AX,{type:'value',scale:true,axisLabel:{color:INK3,fontSize:10,formatter:mode==='price'?'{value}':'{value}'}}),
      series:[
        {name:byk[aKey].short,type:'line',data:na,symbol:'none',smooth:true,lineStyle:{color:UP,width:2}},
        {name:byk[bKey].short,type:'line',data:nb,symbol:'none',smooth:true,lineStyle:{color:'#2b5f8a',width:2}},
        {type:'line',data:dates.map(function(){return mode==='price'?100:0;}),symbol:'none',silent:true,lineStyle:{color:'#cfd6de',width:1,type:'dashed'}}
      ]
    };
  }
  function initCompare(){
    var sa=$('cmpA'), sb=$('cmpB'); if(!sa||!sb) return;
    C.forEach(function(c){
      var o1=document.createElement('option');o1.value=c.key;o1.textContent=c.short;sa.appendChild(o1);
      var o2=document.createElement('option');o2.value=c.key;o2.textContent=c.short;sb.appendChild(o2);
    });
    sa.value='a_large'; sb.value='a_chinext'; cmpA=sa.value; cmpB=sb.value;
    var mode='flow';
    function redraw(){ cmpChart=cmpChart||echarts.getInstanceByDom($('chartCmp'))||echarts.init($('chartCmp')); charts.push(cmpChart); cmpChart.setOption(cmpOption(cmpA,cmpB,mode),true); }
    sa.addEventListener('change',function(){cmpA=this.value;redraw();});
    sb.addEventListener('change',function(){cmpB=this.value;redraw();});
    var rt=$('cmpMode'); if(rt) rt.addEventListener('click',function(e){
      var b=e.target.closest('button'); if(!b)return;
      rt.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b);});
      mode=b.dataset.m;redraw();
    });
    redraw();
  }

  /* ============ 8. 自定义预警 ============ */
  var LS_ALERT='etfAlerts_v1';
  function loadAlerts(){ try{return JSON.parse(localStorage.getItem(LS_ALERT)||'[]');}catch(e){return [];} }
  function saveAlerts(a){ localStorage.setItem(LS_ALERT,JSON.stringify(a)); }
  function metricValue(c,metric){
    if(metric==='i5') return c.intensity5;
    if(metric==='i20') return c.intensity20;
    if(metric==='f5') return c.f5;
    if(metric==='f20') return c.f20;
    if(metric==='accel') return c.accel;
    if(metric==='pos') return c.pos_days;
    return 0;
  }
  function evalAlerts(){
    var list=loadAlerts(), hits=[], el=$('alertList'); if(!el) return;
    if(!list.length){ el.innerHTML='<div class="al-empty">还没有设置预警。添加一条，例如「创业板 5 日资金强度 &gt; 0」。</div>'; return; }
    list.forEach(function(r,idx){
      var c=byk[r.cat]; if(!c)return;
      var v=metricValue(c,r.metric), op=r.op, th=+r.th, ok=false;
      if(op==='>') ok=v>th; else if(op==='<') ok=v<th;
      if(ok) hits.push(r);
    });
    el.innerHTML=list.map(function(r,idx){
      var c=byk[r.cat], v=metricValue(c,r.metric);
      var met={i5:'5日强度',i20:'20日强度',f5:'5日净流入',f20:'20日净流入',accel:'加速度',pos:'正流入天数'}[r.metric];
      var active=(function(){var op=r.op,th=+r.th;return op==='>'?v>th:(v<th);})();
      return '<div class="al-item '+(active?'hit':'')+'"><div class="al-t"><b>'+c.short+'</b> · '+met+' '+r.op+' '+r.th+
        ' <span class="al-now">当前 '+n(v,1)+'</span></div><div class="al-h">'+(active?'✓ 条件已满足':'未触发')+
        '</div><button class="al-del" data-i="'+idx+'">删除</button></div>';
    }).join('')+(hits.length?'<div class="al-sum">⚠ '+hits.length+' 条预警已触发</div>':'');
    if(hits.length && window.Notification && Notification.permission==='granted'){
      try{ new Notification('ETF 预警触发',{body:hits.map(function(r){return byk[r.cat].short+' '+r.metric+' '+r.op+' '+r.th;}).join('\n')}); }catch(e){}
    }
  }
  function initAlerts(){
    var form=$('alertForm'); if(!form) return;
    var sel=$('alCat'), met=$('alMetric'), op=$('alOp'), th=$('alTh');
    C.forEach(function(c){var o=document.createElement('option');o.value=c.key;o.textContent=c.short;sel.appendChild(o);});
    sel.value='a_chinext';
    form.addEventListener('submit',function(e){
      e.preventDefault();
      var list=loadAlerts();
      list.push({cat:sel.value,metric:met.value,op:op.value,th:parseFloat(th.value)||0});
      saveAlerts(list); th.value=''; evalAlerts();
    });
    $('alertList').addEventListener('click',function(e){
      var b=e.target.closest('.al-del'); if(!b)return;
      var list=loadAlerts(); list.splice(+b.dataset.i,1); saveAlerts(list); evalAlerts();
    });
    var nb=$('alNotify'); if(nb) nb.addEventListener('click',function(){
      if(!window.Notification){ this.textContent='浏览器不支持通知'; return; }
      Notification.requestPermission().then(function(p){ nb.textContent=p==='granted'?'✓ 已开启桌面通知':'未授权'; });
    });
    evalAlerts();
  }

  /* ============ 9. 一键导出 ============ */
  function download(name,content,type){
    var blob=new Blob([content],{type:type||'text/plain;charset=utf-8'}), url=URL.createObjectURL(blob);
    var a=document.createElement('a'); a.href=url;a.download=name;document.body.appendChild(a);a.click();
    document.body.removeChild(a); setTimeout(function(){URL.revokeObjectURL(url);},1000);
  }
  function exportCSV(){
    var head=['类别','市场','1日净流入(亿)','5日净流入(亿)','20日净流入(亿)','60日净流入(亿)','1日强度%','5日强度%','20日强度%','加速度','正流入天数','20日涨跌%','评分'];
    var rows=C.map(function(c){return [c.short,({US:'美股',CN:'A股',HK:'港股',GOLD:'黄金',BTC:'BTC'}[c.mkt]||c.mkt),c.f1,c.f5,c.f20,c.f60,c.intensity1,c.intensity5,c.intensity20,c.accel,c.pos_days,c.bench.r20,c.score].join(',');});
    download('ETF资金流向_'+M.data_date+'.csv','\ufeff'+head.join(',')+'\n'+rows.join('\n'),'text/csv;charset=utf-8');
  }
  function drawDailyImage(){
    // 用 canvas 绘制一张 1080 宽的日报长图（可直接分享），避免多文件下载被拦截
    var W=1080, dpr=2, pad=48;
    var groups=[
      {name:'A股 ETF', mkt:'CN', color:'#2b5f8a'},
      {name:'港股 ETF', mkt:'HK', color:'#1f7f7a'},
      {name:'美股股票 ETF', mkt:'US', color:'#5b4a8a'},
      {name:'黄金 ETF', mkt:'GOLD', color:'#a9812f'},
      {name:'比特币 ETF', mkt:'BTC', color:'#c9701c'}
    ];
    function agg(g){
      var o={f1:0,f5:0,f20:0};
      C.forEach(function(c){
        if(g.mkt ? c.mkt!==g.mkt : c.key!==g.key) return;
        o.f1+=c.f1||0; o.f5+=c.f5||0; o.f20+=c.f20||0;
      });
      return o;
    }
    var rows=groups.map(function(g){ return {name:g.name, color:g.color, d:agg(g)}; });
    var top3=C.slice().sort(function(a,b){return b.score-a.score;}).slice(0,3);
    var Hmax=1100;   // 先画在足够高的画布，最后按实际内容裁剪
    var cv=document.createElement('canvas'); cv.width=W*dpr; cv.height=Hmax*dpr;
    var x=cv.getContext('2d'); x.scale(dpr,dpr);
    var F='"PingFang SC","Microsoft YaHei","Hiragino Sans GB",sans-serif';
    function font(w,s){ x.font=w+' '+s+'px '+F; }
    function text(s,px,py,color,align){ x.fillStyle=color||INK; x.textAlign=align||'left'; x.fillText(s,px,py); }
    x.fillStyle='#ffffff'; x.fillRect(0,0,W,Hmax);
    x.fillStyle=INK; x.fillRect(0,0,W,8);
    var y=54;
    font(800,34); text('ETF 资金流向日报', pad, y, INK);
    font(500,15); text(M.data_date+' 收盘 · 生成 '+M.generated_at, W-pad, y, INK3, 'right');
    y+=18; x.strokeStyle='#e3e6ea'; x.lineWidth=1; x.beginPath(); x.moveTo(pad,y); x.lineTo(W-pad,y); x.stroke();
    // KPI 三块
    y+=44;
    var kpis=[['最新交易日',S.total_f1],['近 5 日',S.total_f5],['近 20 日',S.total_f20]];
    var kw=(W-pad*2)/3;
    kpis.forEach(function(k,i){
      var px=pad+kw*i;
      font(600,14); text(k[0], px, y, INK3);
      font(800,40); text(sgn(k[1],1)+' 亿', px, y+46, k[1]>=0?UP:DOWN);
      font(600,14); text(k[1]>=0?'净流入':'净流出', px, y+70, INK3);
    });
    y+=118;
    // 四类资金表
    font(800,20); text('五大板块资金（亿元）', pad, y, INK); y+=30;
    font(600,14); text('类别', pad, y, INK3);
    text('1 日', pad+kw*0.9, y, INK3, 'right');
    text('5 日', pad+kw*1.7, y, INK3, 'right');
    text('20 日', pad+kw*2.5, y, INK3, 'right');
    y+=10; x.strokeStyle='#eef1f4'; x.beginPath(); x.moveTo(pad,y); x.lineTo(W-pad,y); x.stroke();
    rows.forEach(function(r){
      y+=40;
      x.fillStyle=r.color; x.fillRect(pad, y-13, 4, 18);
      font(700,16); text(r.name, pad+14, y, INK);
      font(700,16);
      text(sgn(r.d.f1,1), pad+kw*0.9, y, r.d.f1>=0?UP:DOWN, 'right');
      text(sgn(r.d.f5,1), pad+kw*1.7, y, r.d.f5>=0?UP:DOWN, 'right');
      text(sgn(r.d.f20,1), pad+kw*2.5, y, r.d.f20>=0?UP:DOWN, 'right');
      y+=6; x.strokeStyle='#f2f4f7'; x.beginPath(); x.moveTo(pad,y); x.lineTo(W-pad,y); x.stroke();
    });
    y+=46;
    // 评分前三
    font(800,20); text('模型评分前三', pad, y, INK); y+=28;
    top3.forEach(function(c,i){
      y+=34;
      font(700,15); text('#'+(i+1), pad, y, INK3);
      font(700,16); text(c.short, pad+42, y, INK);
      font(500,14); text('评分 '+c.score.toFixed(2)+' · '+c.verdict+' · 20 日强度 '+sgn(c.intensity20,1)+'%', pad+160, y, INK2);
      font(700,14); text('20 日 '+(c.f20>=0?'+':'')+n(c.f20,0)+' 亿', W-pad, y, c.f20>=0?UP:DOWN, 'right');
    });
    y+=40;
    // 国家队
    x.fillStyle='#f7f5fd'; x.fillRect(pad, y-18, W-pad*2, 42);
    font(700,15); text('国家队常用载体（'+(ST.n||21)+' 只宽基）', pad+14, y+8, '#5b3fa8');
    font(700,15); text('20 日 '+(ST.f20>=0?'+':'')+n(ST.f20,0)+' 亿 · 5 日 '+(ST.f5>=0?'+':'')+n(ST.f5,0)+' 亿', W-pad-14, y+8, '#5b3fa8', 'right');
    y+=64;
    // 脚注
    font(500,12);
    x.fillStyle=INK3; x.textAlign='left';
    x.fillText('资金流为成交额方向估算（Chaikin），非真实申赎；美股/港股按汇率折算人民币；不构成投资建议。', pad, y);
    x.fillText('数据源：ETF 资金流向看板 · '+location.host+'/workbuddy/ETF/', pad, y+20);
    // 按实际内容高度裁剪，去掉底部空白
    var finalH = y + 44;
    var cv2=document.createElement('canvas'); cv2.width=W*dpr; cv2.height=finalH*dpr;
    cv2.getContext('2d').drawImage(cv, 0, 0, W*dpr, finalH*dpr, 0, 0, W*dpr, finalH*dpr);
    var url=cv2.toDataURL('image/png');
    var a=document.createElement('a'); a.href=url; a.download='ETF日报长图_'+M.data_date+'.png';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  }
  function exportDaily(){
    // 纯文本日报（可粘贴到备忘录 / 分享）
    var lines=['【ETF 资金流向日报】'+M.data_date,''];
    lines.push('■ 总览');
    lines.push('最新交易日净流入 '+sgn(S.total_f1,1)+' 亿 · 5 日 '+sgn(S.total_f5,1)+' 亿 · 20 日 '+sgn(S.total_f20,1)+' 亿');
    lines.push('');
    lines.push('■ 五大板块资金（1/5/20 日，亿元）');
    [['A股',C.filter(function(c){return c.mkt==='CN';})],['港股',C.filter(function(c){return c.mkt==='HK';})],
     ['美股股票',C.filter(function(c){return c.mkt==='US';})],['黄金',C.filter(function(c){return c.mkt==='GOLD';})],['比特币',C.filter(function(c){return c.mkt==='BTC';})]].forEach(function(g){
      var f=[0,0,0],k=['f1','f5','f20'];
      g[1].forEach(function(c){k.forEach(function(kk,j){f[j]+=c[kk]||0;});});
      lines.push(g[0]+'：'+f.map(function(x){return sgn(x,1);}).join(' / '));
    });
    lines.push('');
    lines.push('■ 评分前三');
    C.slice().sort(function(a,b){return b.score-a.score;}).slice(0,3).forEach(function(c,i){
      lines.push((i+1)+'. '+c.short+' 评分 '+c.score.toFixed(2)+' · '+c.verdict+' · 20日强度 '+sgn(c.intensity20,1)+'%');
    });
    lines.push('');
    lines.push('■ 国家队载体（'+(ST.n||21)+' 只）20 日 '+sgn(ST.f20,0)+' 亿 · 5 日 '+sgn(ST.f5,0)+' 亿');
    lines.push('');
    lines.push('数据源：ETF 资金流向看板 · '+location.href);
    lines.push('（资金流为成交额方向估算，非真实申赎；不构成投资建议）');
    download('ETF日报_'+M.data_date+'.txt',lines.join('\n'),'text/plain;charset=utf-8');
  }
  function initExport(){
    var b1=$('expCsv'), b2=$('expPng'), b3=$('expDaily');
    if(b1) b1.addEventListener('click',exportCSV);
    if(b2) b2.addEventListener('click',drawDailyImage);
    if(b3) b3.addEventListener('click',exportDaily);
  }

  /* ============ 10. 规则化研判文案（覆盖 app.js 的静态文案） ============ */
  function ruleText(){
    var el=$('overviewText'); if(!el) return;
    var f1=S.total_f1||0, f5=S.total_f5||0, f20=S.total_f20||0;
    var out=C.slice().sort(function(a,b){return a.intensity20-b.intensity20;});
    var ins=C.slice().sort(function(a,b){return b.intensity20-a.intensity20;});
    var worst=out.slice(0,3), best=ins[0];
    var st20=ST.f20||0, st5=ST.f5||0;
    var p=[];
    p.push('<p><b>过去 20 个交易日，11 类合计'+(f20>=0?'净流入':'净流出')+' '+n(Math.abs(f20),0)+' 亿元；最近 5 日'+
      (f5>=0?'转为净流入 '+n(f5,0):'仍净流出 '+n(Math.abs(f5),0))+' 亿元。</b>'+
      (f20<0&&f5>=0?'“中期失血、短期回补”的组合，通常出现在一轮调整的尾部——卖压暂时耗尽，但还不是趋势反转。':
       f20<0&&f5<0?'中期和短期同向失血，卖压还没释放完，谈底部为时过早。':
       f20>=0&&f5>=0?'中期与短期同步净流入，资金面处于扩张阶段，趋势相对健康。':
       '中期净流入但短期回吐，属于上涨途中的正常震荡，关注 5 日是否重新转正。')+'</p>');
    p.push('<p><b>资金强度最弱的三类：'+worst.map(function(c){return c.short+'（'+sgn(c.intensity20,1)+'%）';}).join('、')+'。</b>'+
      '它们 20 日净流出分别为 '+worst.map(function(c){return n(Math.abs(c.f20),0);}).join(' / ')+' 亿元。'+
      '最强的是 <b>'+best.short+'</b>（强度 '+sgn(best.intensity20,1)+'%，20 日'+(best.f20>=0?'净流入':'净流出')+' '+n(Math.abs(best.f20),0)+' 亿）。</p>');
    p.push('<p><b>国家队常用载体（19 只宽基）近 20 日'+(st20>=0?'净流入':'净流出')+' '+n(Math.abs(st20),0)+' 亿元、近 5 日'+
      (st5>=0?'净流入':'净流出')+' '+n(Math.abs(st5),0)+' 亿元。</b>'+
      (st5>0&&st20<0?'短期转为流入而中期仍流出，是典型的“托底”迹象，但尚不构成增量趋势。':
       st5<0&&st20<0?'短中期同步流出，托底力量暂时缺位。':
       st5>0&&st20>0?'短中期同步流入，配置型资金持续进场。':'中期流入、短期回吐，属于高位震荡。')+
      ' 注：持有人身份不公开，只能通过载体份额与放量间接推断。</p>');
    if(FD.cats){
      var scale=0,q=0,nn=0;
      Object.keys(FD.cats).forEach(function(k){var c=FD.cats[k];scale+=c.scale;q+=c.qflow;nn+=c.n;});
      p.push('<p><b>场外联接基金（'+nn+' 只、规模 '+n(scale,0)+' 亿元）最近季度净申购 '+sgn(q,1)+' 亿元。</b>'+
        '场外是真实申赎、场内是成交方向估算，两者背离时应读成“场内卖压由场外承接”，而非“场外也在跑”。</p>');
    }
    el.innerHTML=p.join('');

    var ol=$('outlook'); if(!ol) return;
    var grow=C.filter(function(c){return ['a_chinext','a_star','a_tech'].indexOf(c.key)>=0;});
    var grow5=grow.reduce(function(a,c){return a+(c.f5||0);},0);
    var useq=C.filter(function(c){return c.mkt==='US';});
    var useq20=useq.reduce(function(a,c){return a+(c.f20||0);},0);
    var gold=C.filter(function(c){return c.mkt==='GOLD';});
    var gold20=gold.reduce(function(a,c){return a+(c.f20||0);},0);
    var btc=C.filter(function(c){return c.mkt==='BTC';});
    var btc20=btc.reduce(function(a,c){return a+(c.f20||0);},0);
    var hk=C.filter(function(c){return c.mkt==='HK';});
    var hk20=hk.reduce(function(a,c){return a+(c.f20||0);},0);
    var o=[];
    o.push('<h3>主线一：A股成长与国家队联动（成长'+(grow5>=0?'获得资金回补':'仍在失血')+'）</h3>'+
      '<p>A股创业板/科创板/科技芯片 5 日合计'+(grow5>=0?'净流入 '+n(grow5,0):'净流出 '+n(Math.abs(grow5),0))+
      ' 亿元，同期国家队 21 只宽基 5 日'+sgn(st5,0)+' 亿元。'+(grow5>=0?'弹性方向已获短线回补，需以 MA20 与宽基托底持续性确认右侧。':'成长类尚未获得增量资金，建议先以红利低波或大盘宽基防守。')+'</p>');
    o.push('<h3>主线二：美股前 50 大股票 ETF（'+(useq20>=0?'核心承接稳健':'高位去杠杆')+'）</h3>'+
      '<p>美股五大类 50 只股票 ETF 20 日合计'+(useq20>=0?'净流入':'净流出')+' '+n(Math.abs(useq20),0)+
      ' 亿元。通过拆解「核心宽基 → 科技成长 vs 价值红利 → 中小盘广度 → 非美全球」，可判断美股是健康扩散还是巨头抱团（详见<a href="./us.html">美股 ETF 页</a>）。</p>');
    o.push('<h3>主线三：中美黄金（'+(gold20>=0?'避险共振':'拥挤出清')+'）与 BTC（'+(btc20>=0?'机构增配':'通道失血')+'）</h3>'+
      '<p>中美黄金 ETF 20 日合计'+(gold20>=0?'净流入':'净流出')+' '+n(Math.abs(gold20),0)+' 亿元，现货 BTC ETF 20 日'+
      (btc20>=0?'净流入':'净流出')+' '+n(Math.abs(btc20),0)+' 亿元（详见<a href="./gold.html">黄金页</a>与<a href="./btc.html">BTC 页</a>）。</p>');
    o.push('<h3>主线四：港股（'+(hk20<0?'流动性承压':'资金回流')+'）</h3>'+
      '<p>港股四大类（含按 HKD/CNY 折算的本地 ETF）20 日合计'+(hk20>=0?'净流入':'净流出')+' '+n(Math.abs(hk20),0)+
      ' 亿元。'+(hk20<0?'缺少增量资金是核心掣肘，优先以港股通红利防守，待恒生科技收复 MA20 再加弹性。':'资金回流带动估值修复，关注恒生科技持续性。')+'</p>');
    o.push('<h3>未来 2–4 周情景推演</h3><ul>'+
      '<li><b>基准情景：</b>A股成长接棒、指数震荡。资金已'+(grow5>=0?'连续回补成长类':'在成长类观望')+'，若持续 2 周以上，科创 50 有望挑战 20 日高点。</li>'+
      '<li><b>乐观情景：</b>全球风险偏好修复，港股补涨。触发条件是恒生科技收复 MA20 且南向连续净买入。</li>'+
      '<li><b>风险情景：</b>美股继续去杠杆。若 BTC 失守 20 日低点，风险资产二次探底，A股反弹可能夭折。</li></ul>');
    o.push('<h3>一句话操作纪律</h3><p>资金流是<b>确认工具</b>而非预测工具（见 IC 表）。用评分选方向，用 MA20 与 20 日高低点定纪律：<span class="hl">在 MA20 上方做多强势类别，跌破就走；不要在资金已“买满”的类别追高</span>。</p>');
    ol.innerHTML='<div class="prose">'+o.join('')+'</div>';
  }

  /* ============ 启动 ============ */
  function boot(){
    buildSignals(); buildPersist(); buildBacktest();
    initTM(); initCompare(); initAlerts(); initExport(); ruleText();
    window.addEventListener('resize',function(){ charts.forEach(function(c){try{c.resize();}catch(e){}}); });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot); else boot();
})();
