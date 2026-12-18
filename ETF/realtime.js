/* A股指数 ETF 日内资金流 · 实时对比
   数据源：腾讯行情快照 qt.gtimg.cn（盘中每笔更新，CORS 允许）
   口径：与站点一致 —— 净流入 = 成交额 × (2×现价 − 最高 − 最低) ÷ (最高 − 最低)
   单位：亿元；历史 20 日均值由 data.js 中 A股各类别 flows 按日加总得到 */
(function(){
  var el = document.getElementById('rtChart');
  if (!el || !window.ETF_DATA) return;

  var D = window.ETF_DATA, ALL = D.cats;
  var UP=window.WB.upColor(), DOWN=window.WB.downColor(), INK='#101418', INK3='#6b7580', LINE='#e3e6ea';
  var A = ALL.filter(function(c){return c.mkt==='CN';});

  // A股全部 ETF 代码（去重）
  var codes = [];
  A.forEach(function(c){ c.funds.forEach(function(f){ if (codes.indexOf(f.code)<0) codes.push(f.code); }); });
  var LABEL = {};
  A.forEach(function(c){ c.funds.forEach(function(f){ LABEL[f.code]=f.label; }); });

  // 历史每日 A股合计净流入（按日期对齐）
  var byDate = {};
  A.forEach(function(c){
    for (var i=0;i<c.dates.length;i++){
      var d = c.dates[i];
      byDate[d] = (byDate[d]||0) + (c.flows[i]||0);
    }
  });
  var dates = Object.keys(byDate).sort();
  var hist = dates.map(function(d){ return +byDate[d].toFixed(2); });
  var last20 = hist.slice(-20);
  var d20 = dates.slice(-20);
  var avg20 = last20.reduce(function(a,b){return a+b;},0)/last20.length;

  function signed(x,d){ d=(d===undefined?1:d);
    return (x>=0?'+':'-') + Math.abs(x).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}); }
  var sgn = signed;
  function cls(x){ return x>0?'up':(x<0?'down':'flat'); }
  function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }

  var chart = echarts.init(el, null, {renderer:'canvas'});
  var liveVal = null, liveTs = '';

  function option(){
    var cats = d20.slice(), vals = last20.slice(), colors = vals.map(function(v){return v>=0?UP:DOWN;});
    cats.push('今日(实时)');
    vals.push(liveVal==null?0:+liveVal.toFixed(2));
    colors.push(liveVal==null?'#9aa4ae':(liveVal>=0?'rgba(200,50,43,.92)':'rgba(31,138,95,.92)'));
    return {
      grid:{left:56,right:22,top:46,bottom:48},
      tooltip:{trigger:'axis', axisPointer:{type:'shadow'}, textStyle:{fontSize:11.5},
        formatter:function(p){
          var i=p[0].dataIndex;
          return '<b>'+cats[i]+'</b><br>净流入 <b>'+signed(vals[i],2)+' 亿元</b>'+
            (i===d20.length?'<br><span style="color:#6b7580">盘中实时估算 · '+esc(liveTs)+'</span>':''); }},
      legend:{show:false},
      xAxis:{type:'category', data:cats, axisLine:{lineStyle:{color:LINE}}, axisTick:{show:false},
        axisLabel:{color:INK3, fontSize:10, interval:0, rotate:32,
          formatter:function(v){ return v==='今日(实时)'?v:v.slice(5); }}},
      yAxis:{type:'value', axisLabel:{color:INK3,fontSize:10,formatter:'{value}'},
        splitLine:{lineStyle:{color:'#f0f2f5'}}},
      series:[{
        type:'bar', barMaxWidth:26,
        data: vals.map(function(v,i){ return {value:v, itemStyle:{color:colors[i], borderRadius:v>=0?[3,3,0,0]:[0,0,3,3]}}; }),
        markLine:{silent:true, symbol:'none',
          label:{formatter:'20日均值 '+signed(avg20,1)+'亿', color:INK3, fontSize:10.5, position:'insideEndTop'},
          lineStyle:{color:'#a9812f', type:'dashed', width:1.4},
          data:[{yAxis:avg20}]}
      }]
    };
  }
  chart.setOption(option());

  // ---------- 实时抓取 ----------
  function decodeGBK(buf){
    try { return new TextDecoder('gb18030').decode(buf); }
    catch(e){ return new TextDecoder('utf-8').decode(buf); }
  }
  function fetchQuotes(){
    var url = 'https://qt.gtimg.cn/q=' + codes.join(',') + '&_=' + Date.now();
    return fetch(url, {cache:'no-store'}).then(function(r){ return r.arrayBuffer(); })
      .then(function(buf){ return decodeGBK(buf); });
  }
  function parseQuotes(text){
    var re = /v_([a-z0-9]+)="([^"]*)"/g, m, sum=0, n=0, ts='', pxmin=1e9, pxmax=0;
    while ((m = re.exec(text))){
      var code=m[1], f=m[2].split('~');
      if (f.length < 38) continue;
      var px=parseFloat(f[3]), hi=parseFloat(f[33]), lo=parseFloat(f[34]), amt=parseFloat(f[37]); // amt 万元
      if (!isFinite(px)||!isFinite(hi)||!isFinite(lo)||!isFinite(amt)) continue;
      var clv = (hi!==lo) ? (2*px-hi-lo)/(hi-lo) : 0;
      sum += (amt/1e4) * clv;   // 万元 -> 亿元
      n++;
      if (f[30] && f[30].length>=14 && f[30].indexOf(':')<0) ts=f[30];
      if (px>0){ pxmin=Math.min(pxmin,px); pxmax=Math.max(pxmax,px); }
    }
    return {sum:sum, n:n, ts:ts};
  }
  function fmtTs(ts){
    if (!ts || ts.length<14) return D.meta.generated_at||'—';
    return ts.slice(0,4)+'-'+ts.slice(4,6)+'-'+ts.slice(6,8)+' '+ts.slice(8,10)+':'+ts.slice(10,12)+':'+ts.slice(12,14);
  }
  function marketState(ts){
    if (!ts || ts.length<14) return {open:false,label:'非交易时段'};
    var h=+ts.slice(8,10), mi=+ts.slice(10,12), dow=new Date(+ts.slice(0,4),+ts.slice(4,6)-1,+ts.slice(6,8)).getDay();
    var t=h*60+mi;
    var open = dow>=1 && dow<=5 && ((t>=570&&t<=690)||(t>=780&&t<=900));
    return {open:open,label:open?'盘中实时':'已收盘 / 盘前'};
  }
  function paint(){
    var diff = liveVal==null?0:(liveVal-avg20);
    var pct = avg20!==0 ? (diff/Math.abs(avg20)*100) : 0;
    document.getElementById('rtNow').innerHTML =
      (liveVal==null?'—':signed(liveVal,1)) + '<small>亿元</small>';
    document.getElementById('rtNow').className = 'v '+cls(liveVal==null?0:liveVal);
    document.getElementById('rtAvg').innerHTML = signed(avg20,1) + '<small>亿元</small>';
    document.getElementById('rtAvg').className = 'v '+cls(avg20);
    document.getElementById('rtDiff').innerHTML = signed(diff,1) + '<small>亿元</small>';
    document.getElementById('rtDiff').className = 'v '+cls(diff);
    document.getElementById('rtPct').innerHTML =
      '较 20 日均值 <b class="'+cls(diff)+'">'+signed(pct,1)+'%</b>　·　'+ (liveVal!=null&&liveVal>avg20?'资金较常态加速流入':'资金较常态放缓/流出');
    document.getElementById('rtStamp').innerHTML =
      '<span class="rt-badge '+(marketState(liveTs).open?'':'closed')+'"><i></i>'+marketState(liveTs).label+'</span>'+
      '<span class="rt-stamp">样本 '+codes.length+' 只 A股 ETF · 快照 '+esc(fmtTs(liveTs))+'</span>';
    chart.setOption(option(), true);
  }

  function update(){
    var btn=document.getElementById('rtUpdate');
    btn.disabled=true; btn.textContent='更新中…';
    fetchQuotes().then(function(text){
      var q=parseQuotes(text);
      if (q.n===0) throw new Error('no data');
      liveVal=q.sum; liveTs=q.ts;
      paint();
      btn.textContent='↻ 更新实时';
    }).catch(function(){
      btn.textContent='更新失败，重试';
    }).then(function(){ btn.disabled=false; });
  }

  document.getElementById('rtUpdate').addEventListener('click', update);
  window.addEventListener('resize', function(){ chart.resize(); });
  paint();
  update();
  // 盘中每 60 秒自动刷新
  setInterval(function(){ if (marketState(liveTs).open) update(); }, 60000);
})();
