(function(){
  var D = window.ETF_DATA, C = D.cats, M = D.meta, S = D.summary, I = D.intraday_cn || {};
  var ST = D.state_team || {};                    // 国家队载体独立口径
  var ST_CODES = (ST.codes||[]).map(function(x){return x.code;});
  var UP='#c8322b', DOWN='#1f8a5f', INK='#101418', INK2='#3d4750', INK3='#6b7580', LINE='#e3e6ea';
  var charts = [];
  function n(x,d){ d = d===undefined?1:d;
    return (x>=0?'':'-') + Math.abs(x).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}); }
  function sgn(x,d){ return (x>0?'+':'') + n(x,d); }
  function cls(x){ return x>0?'up':(x<0?'down':'flat'); }
  function mk(el, opt){ var c = echarts.init(el, null, {renderer:'canvas'}); c.setOption(opt); charts.push(c); return c; }
  var AX = {axisLine:{lineStyle:{color:LINE}}, axisTick:{show:false},
            axisLabel:{color:INK3, fontSize:10.5}, splitLine:{lineStyle:{color:'#f0f2f5'}}};
  var $ = function(id){ return document.getElementById(id); };
  var DATA_DATE = M.data_date || C[0].bench.last_date;
  if ($('fundCount')) $('fundCount').textContent = C.reduce(function(a,c){return a+c.funds.length;}, 0);

  /* ---------- 国家队载体口径 ---------- */
  var stAll = [];
  C.forEach(function(c){ (c.st_funds||[]).forEach(function(f){ stAll.push(f); }); });
  var STATE_N = stAll.length;
  var STATE_F20 = stAll.reduce(function(a,f){return a + f.f20;}, 0);
  var STATE_F5 = stAll.reduce(function(a,f){return a + f.f5;}, 0);


  /* ---------- header / footer meta ---------- */
  if ($('hdmeta')) $('hdmeta').innerHTML =
    '数据截至 <b class="num">' + DATA_DATE + '</b> 收盘<br>页面生成 ' + M.generated_at;
  if ($('genAt')) $('genAt').textContent = M.generated_at;
  if ($('dataAt')) $('dataAt').textContent = DATA_DATE + ' 收盘';

  /* ---------- KPI ---------- */
  if ($('kpis')){
    var best = C.slice().sort(function(a,b){return b.intensity20-a.intensity20;})[0];
    var kpi = [
      {k:'最新交易日净流入', v:sgn(S.total_f1,1), u:'亿元', s:'各市场最近完整交易日加总', c:cls(S.total_f1)},
      {k:'近 5 日合计', v:sgn(S.total_f5,1), u:'亿元', s:'短期边际方向', c:cls(S.total_f5)},
      {k:'近 20 日合计', v:sgn(S.total_f20,1), u:'亿元', s:'中期资金水位', c:cls(S.total_f20)},
      {k:'20 日资金强度第一', v:best.short, u:'', s:'强度 '+best.intensity20.toFixed(1)+'% · '+sgn(best.f20,0)+' 亿元', c:cls(best.intensity20)}
    ];
    $('kpis').innerHTML = kpi.map(function(x){
      return '<div class="kpi"><div class="k">'+x.k+'</div><div class="v '+x.c+'">'+x.v+
        (x.u?'<span style="font-size:12px;font-weight:600;color:#6b7580;margin-left:3px">'+x.u+'</span>':'')+
        '</div><div class="s">'+x.s+'</div></div>';
    }).join('');
  }

  /* ---------- live strip ---------- */
  if ($('live')){
    var LV = [['sh000001','上证指数'],['sh000300','沪深300'],['sz399006','创业板指'],['sh000688','科创50'],
              ['hkHSI','恒生指数'],['hkHSTECH','恒生科技'],['BTCUSDT','BTC/USDT'],['usIBIT','IBIT']];
    $('live').innerHTML = LV.map(function(p){
      var d = (M.live||{})[p[0]]; if(!d) return '';
      var pct = parseFloat(d.pct||0), px = parseFloat(d.px||0);
      return '<div class="it"><div class="n">'+p[1]+' <span style="color:#b3bcc5">· 实时</span></div>'+
        '<div class="p">'+(px?px.toLocaleString('en-US',{maximumFractionDigits:2}):'-')+'</div>'+
        '<div class="c '+cls(pct)+'">'+sgn(pct,2)+'%</div></div>';
    }).join('');
  }

  /* ---------- 强度排名条形图（通用） ---------- */
  var STC = '#5b3fa8', STC_L = '#b7a4ec';                 // 国家队专属高亮（与涨跌红绿区分）
  function barGrad(v, isSt){
    var dark, light;
    if (isSt){ dark = STC; light = STC_L; }
    else if (v >= 0){ dark = '#c0392b'; light = '#efb6b0'; }
    else { dark = '#177a52'; light = '#a9d9c1'; }
    return new echarts.graphic.LinearGradient(0, 0, 1, 0, v >= 0
      ? [{offset:0, color:light}, {offset:1, color:dark}]     // 正值：零点浅、末端深
      : [{offset:0, color:dark},  {offset:1, color:light}]);  // 负值：末端（左）深
  }
  function niceB(v, up){                                   // 坐标轴取整：±5/10/20 的整数倍
    var a = Math.abs(v), step = a > 60 ? 20 : (a > 25 ? 10 : 5);
    var r = up ? Math.ceil(v/step)*step : Math.floor(v/step)*step;
    return r || 0;
  }
  function rankChart(id, key, flowKey){
    var el = $(id); if (!el) return;
    var rk = C.slice();
    if (ST.n && ST[key] !== undefined){
      rk.push({short:'国家队载体', st:true, n:ST.n, bench:ST.bench||{r20:0},
               f1:ST.f1, f5:ST.f5, f20:ST.f20, turn1:ST.turn1, turn5:ST.turn5, turn20:ST.turn20});
      rk[rk.length-1][key] = ST[key];
    }
    // 严格按数值升序（最小的在最下方），保证条形长度与排序一致
    rk.sort(function(a,b){ var x=+a[key]||0, y=+b[key]||0; return x-y; });
    var turnKey = key === 'intensity1' ? 'turn1' : (key === 'intensity5' ? 'turn5' : 'turn20');
    var names = rk.map(function(c){ return c.short; });
    mk(el, {
      animationDuration:600,
      grid:{left:156,right:86,top:16,bottom:26},
      tooltip:{trigger:'item',
        backgroundColor:'rgba(255,255,255,.98)',borderColor:'#e3e6ea',borderWidth:1,
        padding:[10,12],textStyle:{color:INK,fontSize:11.5},
        extraCssText:'box-shadow:0 8px 24px rgba(16,20,24,.10);border-radius:10px;',
        formatter:function(p){
          var c = rk[p.dataIndex], tk = turnKey;
          return '<b>'+c.short+(c.st?'（'+c.n+' 只合计）':'')+'</b>'+
            '<br><span style="color:'+(c.st?STC:INK3)+'">资金强度 '+sgn(c[key],1)+'%</span>'+
            '<br>净流入 '+sgn(c[flowKey],1)+' 亿元'+
            '<br>同期成交额 '+n(c[tk],0)+' 亿元'+
            (c.st?'<br><span style="color:'+STC+'">国家队常用宽基载体合计</span>':'')+
            '<br><span style="color:'+INK3+'">标的 20 日涨跌 '+sgn(c.bench?c.bench.r20:0,2)+'%</span>';}},
      xAxis:{type:'value', axisLine:{show:false}, axisTick:{show:false},
        axisLabel:{color:'#9aa3ad', fontSize:10, formatter:'{value}%'},
        splitLine:{lineStyle:{color:'#f2f4f7'}},
        min:function(v){ return Math.min(0, niceB(v.min, false)); },
        max:function(v){ return Math.max(0, niceB(v.max, true)); }},
      yAxis:[
        {type:'category', data:names, axisLine:{show:false}, axisTick:{show:false},
         axisLabel:{margin:10,
           formatter:function(v,i){
             var c = rk[i];
             var ns = c.st ? 'nst' : 'n';
             var vs = c.st ? 'vst' : ((c[key]||0) >= 0 ? 'vup' : 'vdn');
             return '{'+ns+'|'+v+'}{'+vs+'|'+sgn(c[key]||0,1)+'%}';
           },
           rich:{
             n:{color:INK2, fontSize:11.5, fontWeight:600, width:62, align:'right'},
             nst:{color:STC, fontSize:10, fontWeight:700, width:62, align:'center',
                  backgroundColor:'#f3eefc', borderColor:'#ded2f7', borderWidth:1,
                  borderRadius:10, padding:[4,0,4,0]},
             vup:{color:'#c0392b', fontSize:11, fontWeight:800, width:56, align:'right'},
             vdn:{color:'#177a52', fontSize:11, fontWeight:800, width:56, align:'right'},
             vst:{color:STC, fontSize:11, fontWeight:800, width:56, align:'right'}
           }}},
        {type:'category', data:names, position:'right', axisLine:{show:false}, axisTick:{show:false},
         axisLabel:{margin:6, color:'#a2abb5', fontSize:10.5,
           formatter:function(v,i){ return sgn(rk[i][flowKey]||0,0)+'亿'; }}}
      ],
      series:[{type:'bar', yAxisIndex:0, barWidth:'54%',
        data:rk.map(function(c){
          var v = c[key]||0;
          return {value:v, itemStyle:{
            color:barGrad(v, c.st),
            borderRadius: v >= 0 ? [0,5,5,0] : [5,0,0,5],
            shadowBlur: c.st ? 10 : 0, shadowColor:'rgba(91,63,168,.22)'}};}),
        markLine:{silent:true, symbol:'none', label:{show:false},
          lineStyle:{color:'#c4ccd6', width:1, type:'dashed'}, data:[{xAxis:0}]}
      }],
      media:[{query:{maxWidth:520}, option:{
        grid:{left:108, right:58},
        xAxis:{splitNumber:4, axisLabel:{fontSize:9.5}},
        yAxis:[
          {axisLabel:{rich:{
            n:{width:50, fontSize:10.5},
            nst:{width:50, fontSize:9, padding:[3,0,3,0]},
            vup:{width:42, fontSize:10}, vdn:{width:42, fontSize:10}, vst:{width:42, fontSize:10}
          }}},
          {axisLabel:{fontSize:9.5}}
        ]
      }},{query:{maxWidth:400}, option:{xAxis:{splitNumber:3}}}]
    });
  }
  rankChart('chartRank','intensity20','f20');
  rankChart('chartRank1','intensity1','f1');
  rankChart('chartRank5','intensity5','f5');

  /* ---------- 四象限 ---------- */
  if ($('chartQuad')){
    var maxAmt = Math.max.apply(null, C.map(function(c){return c.amt_daily;}));
    mk($('chartQuad'), {
      grid:{left:52,right:26,top:24,bottom:40},
      tooltip:{formatter:function(p){var c=p.data.c;
        return '<b>'+c.short+'</b><br>20 日强度 '+c.intensity20.toFixed(1)+'%<br>20 日涨跌 '+sgn(c.bench.r20,2)+'%<br>日均成交额 '+n(c.amt_daily,1)+' 亿<br>评分 '+c.score.toFixed(2)+' · '+c.verdict;}},
      xAxis:Object.assign({}, AX, {type:'value', axisLabel:{color:INK3,fontSize:10.5,formatter:'{value}%'}}),
      yAxis:Object.assign({}, AX, {type:'value', axisLabel:{color:INK3,fontSize:10.5,formatter:'{value}%'}}),
      series:[{type:'scatter',
        data:C.map(function(c){return {value:[c.intensity20, c.bench.r20], c:c,
          symbolSize: 14 + 30*Math.sqrt(c.amt_daily/maxAmt),
          itemStyle:{color: c.score>0.15?'rgba(200,50,43,.72)':(c.score<-0.15?'rgba(31,138,95,.72)':'rgba(107,117,128,.55)'),
            borderColor:'#fff', borderWidth:1.5}};}),
        label:{show:true, position:'top', fontSize:10.5, color:INK2, fontWeight:600,
          formatter:function(p){return p.data.c.short;}},
        labelLayout:{hideOverlap:true, moveOverlap:'shiftY'},
        markLine:{silent:true, symbol:'none', lineStyle:{color:'#dfe4e9',type:'dashed'},
          data:[{xAxis:0},{yAxis:0}]}
      }]
    });
  }

  /* ---------- 总览文字 ---------- */
  if ($('overviewText')){
    var inC = S.top_in, outC = S.top_out;
    var usF20 = S.by_mkt.US.f20, cnF20 = S.by_mkt.CN.f20, hkF20 = S.by_mkt.HK.f20;
    function fw(v){ return v >= 0 ? '净流入' : '净流出'; }
    function av(v,d){ return n(Math.abs(v), d===undefined?0:d); }
    var f5up = S.total_f5 >= 0;
    var al = C.filter(function(x){return x.key==='a_large';})[0];
    var alAll = al.f20 > 0 && al.f5 > 0 && al.f60 > 0;
    var g = ['a_chinext','a_star','a_tech'].map(function(k){ return C.filter(function(x){return x.key===k;})[0]; });
    $('overviewText').innerHTML =
      '<p><b>过去 20 个交易日，钱在整体离场'+(f5up?'，最近 5 天开始回补':'，最近 5 天也没能止血')+'。</b>'+
      '11 类合计 20 日净流出 <b>'+av(S.total_f20)+' 亿元</b>，近 5 日'+
      (f5up
        ? '转为净流入 <b>'+sgn(S.total_f5,0)+' 亿元</b>。这种“中期失血、短期回补”的组合，通常出现在一轮调整的尾部——不是趋势已经反转，而是卖压暂时耗尽。'
        : '仍<b>净流出 '+av(S.total_f5)+' 亿元</b>。中期和短期同向失血，说明卖压还没释放完，现在谈底部为时过早。')+'</p>'+
      '<p><b>流出的主力是美股（'+sgn(usF20,0)+' 亿）和港股（'+sgn(hkF20,0)+' 亿）。</b>'+
      '按资金强度排出逃最狠的三类：<b>'+outC[0].short+'</b>（20 日净流出 '+av(outC[0].f20)+' 亿、强度 '+outC[0].i20.toFixed(1)+'%）、'+
      '<b>'+outC[1].short+'</b>（'+av(outC[1].f20)+' 亿、'+outC[1].i20.toFixed(1)+'%）、'+
      '<b>'+outC[2].short+'</b>（'+av(outC[2].f20)+' 亿、'+outC[2].i20.toFixed(1)+'%）。'+
      (outC.filter(function(x){return x.short.indexOf('BTC')>=0 || x.short.indexOf('黄金')>=0;}).length
        ? '贵金属与加密这两个 2026 年最拥挤的交易，正在被系统性降低仓位。'
        : '')+'</p>'+
      '<p><b>'+(al.f20>=0?'唯一持续吸金的是 A股大盘':'流出最轻的是 A股大盘')+'（'+sgn(al.f20,0)+' 亿，强度 '+sgn(al.intensity20,1)+'%）。</b>'+
      (alAll
        ? '它也是 11 类里唯一 20 日、5 日、60 日三个窗口<b>全部为正</b>的类别——说明这不是短线脉冲，而是有持续性的配置型资金（大概率来自宽基 ETF 的机构申赎）。'
        : '它在 11 类里 20 日强度排第一，是“卖压最轻”的一档；但三个窗口仍是净流出，属于<b>相对抗跌</b>，还不是增量资金进场。')+
      '与之对照，创业板 5 日'+fw(g[0].f5)+' '+av(g[0].f5)+' 亿、科创板'+fw(g[1].f5)+' '+av(g[1].f5)+' 亿、芯片'+fw(g[2].f5)+' '+av(g[2].f5)+' 亿，'+
      '20 日口径则仍全部为净流出，属于<b>急跌后的抢反弹</b>，不是趋势资金。</p>'+
      '<p><b>国家队常用载体也在同步看：</b>看板已覆盖 <b>'+STATE_N+
      '</b> 只国家队历史上最常操作的宽基 ETF（沪深300 四只、上证50、上证综指、A500 两只、中证500 四只、中证1000 两只、创业板、科创50 三只、科创综指一只），'+
      '它们近 20 日合计'+fw(STATE_F20)+' <b>'+av(STATE_F20)+' 亿元</b>（强度 '+(ST.intensity20!==undefined?ST.intensity20.toFixed(1):'—')+'%）、近 5 日'+fw(STATE_F5)+' <b>'+av(STATE_F5)+' 亿元</b>、最近交易日'+fw(ST.f1)+' <b>'+av(ST.f1)+' 亿元</b>。'+
      '三张资金强度排名图里紫色高亮的 <b>★国家队载体</b> 就是这批标的的合计口径，可直接与其他 11 类横向比较。'+
      '注意：ETF 持有人身份不公开，公开数据无法直接确认“国家队买卖”，只能靠这些载体的<b>份额变化与异常放量</b>来间接推断。</p>';
  }

  /* ---------- 更新时间表 ---------- */
  if ($('updTable')){
    var rows = [
      ['美股（US）','22:30 – 05:00（次日，冬令时）','07:00 – 09:00（次日）','美东交易日 16:00 收盘，EOD 日线当晚入库',
        DATA_DATE,'Nasdaq 官方历史行情'],
      ['港股（HK）','09:30 – 16:00（收市竞价至 16:10）','16:20 – 17:30','港股交易日，收盘后结算',
        DATA_DATE,'腾讯财经日线'],
      ['A股（CN）','09:30 – 15:00','15:05 – 15:40','A股交易日；盘中为半成品 K 线',
        DATA_DATE,'腾讯财经日线'],
      ['加密（BTC）','7×24 无休','实时（秒级）','UTC 0 点 = 北京 08:00 切日',
        M.btc_date,'Binance K 线'],
    ];
    document.querySelector('#updTable tbody').innerHTML = rows.map(function(r){
      return '<tr><td><b>'+r[0]+'</b></td><td>'+r[1]+'</td><td>'+r[2]+'</td><td style="text-align:left">'+r[3]+
        '</td><td><b>'+r[4]+'</b></td><td style="text-align:left;color:#6b7580">'+r[5]+'</td></tr>';
    }).join('');
  }

  /* ---------- 分类卡片（市场子页） ---------- */
  function flowOption(c, npts){
    var dates = c.dates.slice(-npts), fl = c.flows.slice(-npts);
    var cum = [], s = 0;
    for (var i=0;i<fl.length;i++){ s += fl[i]; cum.push(+s.toFixed(2)); }
    return {
      grid:{left:52,right:52,top:36,bottom:44},
      tooltip:{trigger:'axis', axisPointer:{type:'shadow'}, textStyle:{fontSize:11.5},
        formatter:function(p){
          var i = p[0].dataIndex;
          return '<b>'+dates[i]+'</b><br>当日净流入 <b>'+sgn(fl[i],2)+' 亿</b><br>区间累计 '+sgn(cum[i],1)+' 亿';}},
      legend:{data:['当日净流入','累计净流入'], left:0, top:0, itemWidth:10, itemHeight:8,
        itemGap:12, textStyle:{color:INK3, fontSize:10.5}},
      xAxis:{type:'category', data:dates, axisLine:{lineStyle:{color:LINE}}, axisTick:{show:false},
        axisLabel:{color:INK3, fontSize:10, interval: Math.max(0, Math.floor(dates.length/6)-1),
          formatter:function(v){return v.slice(5);}}},
      yAxis:[
        {type:'value', axisLabel:{color:INK3,fontSize:10},
         splitLine:{lineStyle:{color:'#f2f4f6'}}},
        {type:'value', axisLabel:{color:'#9aa4ae',fontSize:10}, splitLine:{show:false}}
      ],
      series:[
        {name:'当日净流入', type:'bar', data:fl.map(function(v){return {value:+v.toFixed(2),
          itemStyle:{color:v>=0?'rgba(200,50,43,.78)':'rgba(31,138,95,.78)', borderRadius:v>=0?[2,2,0,0]:[0,0,2,2]}};}),
         barMaxWidth:12},
        {name:'累计净流入', type:'line', yAxisIndex:1, data:cum, smooth:true, symbol:'none',
         lineStyle:{color:INK, width:1.6}, areaStyle:{color:'rgba(16,20,24,.04)'}}
      ]
    };
  }
  function priceOption(c, idx){
    var b = c.benches[idx] || c.benches[0];
    var xs = b.series.map(function(x){return x[0];}), ys = b.series.map(function(x){return x[1];});
    var ma = [], w = 20;
    for (var i=0;i<ys.length;i++){
      if (i < w-1) { ma.push('-'); continue; }
      var s=0; for (var j=i-w+1;j<=i;j++) s+=ys[j];
      ma.push(+(s/w).toFixed(2));
    }
    return {
      grid:{left:56,right:20,top:26,bottom:44},
      tooltip:{trigger:'axis', textStyle:{fontSize:11.5},
        formatter:function(p){ return '<b>'+p[0].axisValue+'</b><br>'+b.label+' <b>'+
          Number(p[0].data).toLocaleString('en-US',{maximumFractionDigits:2})+'</b>'+
          (p[1]&&p[1].data!=='-'?'<br>MA20 '+p[1].data:''); }},
      legend:{data:[b.label,'MA20'], right:0, top:0, itemWidth:10, itemHeight:8, textStyle:{color:INK3,fontSize:10.5}},
      xAxis:{type:'category', data:xs, boundaryGap:false, axisLine:{lineStyle:{color:LINE}}, axisTick:{show:false},
        axisLabel:{color:INK3, fontSize:10, interval: Math.max(0, Math.floor(xs.length/6)-1),
          formatter:function(v){return v.slice(2,7);}}},
      yAxis:{type:'value', scale:true, axisLabel:{color:INK3,fontSize:10,
        formatter:function(v){return v>=10000? (v/10000).toFixed(1)+'万':v;}},
        splitLine:{lineStyle:{color:'#f2f4f6'}}},
      series:[
        {name:b.label, type:'line', data:ys, symbol:'none', smooth:false,
         lineStyle:{color:'#2b5f8a', width:1.8},
         areaStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[
           {offset:0,color:'rgba(43,95,138,.16)'},{offset:1,color:'rgba(43,95,138,0)'}])}},
        {name:'MA20', type:'line', data:ma, symbol:'none',
         lineStyle:{color:'#a9812f', width:1.2, type:'dashed'}}
      ]
    };
  }

  if ($('catList')){
    var mkt = window.MKT || 'ALL';
    var list = $('catList');
    var cats = C.filter(function(c){ return mkt==='ALL' || c.mkt===mkt; });
    cats.forEach(function(c, i){
      var b = c.bench;
      var div = document.createElement('div');
      div.className = 'cat'; div.id = 'cat-'+c.key;
      var bsel = c.benches.length > 1
        ? '<div class="rt" data-bsel="'+c.key+'">'+c.benches.map(function(x,k){
            return '<button class="'+(k===0?'on':'')+'" data-b="'+k+'">'+x.label+'</button>';}).join('')+'</div>'
        : '';
      div.innerHTML =
        '<div class="ch">'+
          '<div class="no">'+String(i+1).padStart(2,'0')+'</div>'+
          '<div><h3>'+c.name+' <span class="mkt '+c.mkt+'">'+({US:'美股',HK:'港股',CN:'A股'}[c.mkt])+'</span></h3>'+
            '<div style="font-size:11.5px;color:#6b7580;margin-top:2px;max-width:760px">'+c.desc+
            '　<span style="color:#b3bcc5">|</span>　'+c.funds.length+' 只 ETF　<span style="color:#b3bcc5">|</span>　标的：'+
            c.benches.map(function(x){return x.label;}).join(' / ')+'</div></div>'+
          '<div class="badge"><span class="conf">置信度 '+c.conf+'%'+
            '<span class="confbar"><i style="width:'+c.conf+'%"></i></span></span>'+
            '<span class="vd '+c.tone+'">'+c.verdict+'</span></div>'+
        '</div>'+
        '<div class="kgrid">'+
          '<div class="k"><div class="l">今日净流入</div><div class="v '+cls(c.f1)+'">'+sgn(c.f1,1)+'</div></div>'+
          '<div class="k"><div class="l">近 5 日</div><div class="v '+cls(c.f5)+'">'+sgn(c.f5,1)+'</div></div>'+
          '<div class="k"><div class="l">近 20 日</div><div class="v '+cls(c.f20)+'">'+sgn(c.f20,1)+'</div></div>'+
          '<div class="k"><div class="l">近 60 日</div><div class="v '+cls(c.f60)+'">'+sgn(c.f60,1)+'</div></div>'+
          '<div class="k"><div class="l">20 日资金强度</div><div class="v '+cls(c.intensity20)+'">'+sgn(c.intensity20,1)+'%</div></div>'+
          '<div class="k"><div class="l">标的 20 日涨跌</div><div class="v '+cls(b.r20)+'">'+sgn(b.r20,2)+'%</div></div>'+
        '</div>'+
        '<div class="cbody">'+
          '<div class="grid2">'+
            '<div><div style="display:flex;align-items:center;gap:8px"><p class="ptitle" style="margin:0">每日资金净流入</p>'+
              '<div class="rt" data-rt="'+c.key+'"><button data-r="20">20日</button><button class="on" data-r="60">60日</button><button data-r="120">120日</button></div></div>'+
              '<p class="psub">柱＝当日净流入，线＝区间累计（右轴）</p>'+
              '<div class="chart sm" id="flow-'+c.key+'"></div></div>'+
            '<div><div style="display:flex;align-items:center;gap:8px"><p class="ptitle" style="margin:0">'+
              (c.key==='us_btc'||c.key==='us_gold'?'标的价格':'对应指数')+'</p>'+bsel+'</div>'+
              '<p class="psub">'+c.benches[0].label+' · 近 250 个交易日</p>'+
              '<div class="chart sm" id="px-'+c.key+'"></div></div>'+
          '</div>'+
          '<div class="cfoot">'+
            '<div><div class="notes">'+c.notes.map(function(t){return '<p>'+t+'</p>';}).join('')+
              '<p style="color:#6b7580">模型评分 <b>'+c.score.toFixed(2)+'</b>（11 类中排名 #'+c.srank+'），判断为 <b>'+c.verdict+'</b>。</p></div></div>'+
            '<div>'+
              '<div class="levels">'+
                '<div class="lv '+((Math.abs(c.score)>0.4 && c.score<0)?'dn':'up')+'"><div class="t">'+
                  (Math.abs(c.score)>0.4 ? (c.score>0?'上行目标位':'下行目标位') : '区间观察位')+'</div>'+c.target+'</div>'+
                '<div class="lv dn"><div class="t">失效 / 风险位</div>'+c.risk+'</div>'+
              '</div>'+
              '<div class="tw"><table class="mini"><thead><tr><th>ETF</th><th>价格</th><th>今日</th><th>20日净流入</th></tr></thead><tbody>'+
              c.funds.map(function(f){return '<tr><td style="text-align:left">'+f.label+
                (f.st?' <span class="tag st" title="国家队常用宽基操作载体">国家队</span>':'')+
                '</td><td>'+f.px+
                '</td><td class="'+cls(f.chg1)+'">'+sgn(f.chg1,2)+'%</td><td class="'+cls(f.f20)+'">'+sgn(f.f20,1)+'</td></tr>';}).join('')+
              '</tbody></table></div>'+
            '</div>'+
          '</div>'+
        '</div>';
      list.appendChild(div);
      c._flow = mk(div.querySelector('#flow-'+c.key), flowOption(c, 60));
      c._px = mk(div.querySelector('#px-'+c.key), priceOption(c, 0));
      c._pxIdx = 0;
    });
    list.addEventListener('click', function(e){
      var btn = e.target.closest('button'); if (!btn) return;
      var rt = e.target.closest('[data-rt]');
      if (rt){
        var key = rt.dataset.rt, c = C.filter(function(x){return x.key===key;})[0];
        rt.querySelectorAll('button').forEach(function(b){b.classList.toggle('on', b===btn);});
        c._flow.setOption(flowOption(c, +btn.dataset.r), true);
      }
      var bs = e.target.closest('[data-bsel]');
      if (bs){
        var k2 = bs.dataset.bsel, c2 = C.filter(function(x){return x.key===k2;})[0];
        bs.querySelectorAll('button').forEach(function(b){b.classList.toggle('on', b===btn);});
        c2._px.setOption(priceOption(c2, +btn.dataset.b), true);
      }
    });
  }

  /* ---------- 展望 ---------- */
  if ($('outlook')){
    document.getElementById('outlook').innerHTML =
      '<div class="prose">'+
      '<h3>主线一：A股内部的“大盘防守 → 成长进攻”切换已经发生</h3>'+
      '<p>20 日维度上，<b>A股大盘</b>'+(C.filter(function(x){return x.key==='a_large';})[0].f20>=0?'吸金 ':'仍净流出 ')+n(Math.abs(C.filter(function(x){return x.key==='a_large';})[0].f20),0)+' 亿，是 11 类里资金强度最高的一档；'+
      '但 5 日维度上，钱明显改道：<b>创业板 '+sgn(C.filter(function(x){return x.key==='a_chinext';})[0].f5,0)+' 亿</b>、'+
      '<b>科创板 '+sgn(C.filter(function(x){return x.key==='a_star';})[0].f5,0)+' 亿</b>、'+
      '<b>A股芯片 '+sgn(C.filter(function(x){return x.key==='a_tech';})[0].f5,0)+' 亿</b>，'+
      '三个成长类合计吃下 '+sgn(C.filter(function(x){return ['a_chinext','a_star','a_tech'].indexOf(x.key)>=0;}).reduce(function(a,x){return a+x.f5;},0),0)+' 亿。'+
      '价格上创业板指 5 日已 '+sgn(C.filter(function(x){return x.key==='a_chinext';})[0].bench.r5,2)+'%、科创 50 '+sgn(C.filter(function(x){return x.key==='a_star';})[0].bench.r5,2)+'%，'+
      '弹性已经打出来了，但两者都还在 MA60 下方（偏离 '+C.filter(function(x){return x.key==='a_chinext';})[0].dev60.toFixed(1)+'% / '+C.filter(function(x){return x.key==='a_star';})[0].dev60.toFixed(1)+'%），'+
      '属于<b>超跌反弹的第一段</b>，还不是趋势。</p>'+
      '<h3>主线二：贵金属与加密的“拥挤交易”正在瓦解</h3>'+
      '<p><b>美股黄金</b> 20 日净流出 '+n(Math.abs(C.filter(function(x){return x.key==='us_gold';})[0].f20),0)+' 亿（强度 '+C.filter(function(x){return x.key==='us_gold';})[0].intensity20.toFixed(1)+'%），'+
      '<b>美股 BTC</b> 净流出 '+n(Math.abs(C.filter(function(x){return x.key==='us_btc';})[0].f20),0)+' 亿，BTC 20 日 '+sgn(C.filter(function(x){return x.key==='us_btc';})[0].bench.r20,2)+'%，'+
      '已跌破 MA60 '+C.filter(function(x){return x.key==='us_btc';})[0].dev60.toFixed(1)+'%。'+
      '注意细节：黄金 5 日'+(C.filter(function(x){return x.key==='us_gold';})[0].f5>=0?'已转为净流入 ':'仍是净流出 ')+n(Math.abs(C.filter(function(x){return x.key==='us_gold';})[0].f5),0)+' 亿、价格 5 日 '+sgn(C.filter(function(x){return x.key==='us_gold';})[0].bench.r5,2)+'%，'+
      '是<b>止跌而非反转</b>——真正的反转需要看到 20 日资金强度由负转正，目前还差得远。</p>'+
      '<h3>主线三：港股的杀跌还没结束</h3>'+
      '<p><b>港股指数</b> 20 日净流出 '+n(Math.abs(C.filter(function(x){return x.key==='hk_index';})[0].f20),0)+' 亿、'+
      '<b>港股科技</b> 净流出 '+n(Math.abs(C.filter(function(x){return x.key==='hk_tech';})[0].f20),0)+' 亿，恒生科技 20 日 '+sgn(C.filter(function(x){return x.key==='hk_tech';})[0].bench.r20,2)+'%。'+
      '5 日虽有 '+sgn(C.filter(function(x){return x.key==='hk_index';})[0].f5,0)+' 亿回流，但价格只在 MA20 下方 '+Math.abs(C.filter(function(x){return x.key==='hk_index';})[0].bench.dev20).toFixed(1)+'% 处挣扎，'+
      '属于空头趋势里的技术性修复。港股的问题是<b>缺少增量资金</b>，而不是估值太贵——这类下跌通常以时间换空间，不会 V 型。</p>'+
      '<h3>未来 2–4 周的情景推演</h3>'+
      '<ul>'+
        '<li><b>基准情景（概率最高）：A股成长接棒，指数级别震荡向上。</b>资金已连续 5 日回流创业板/科创板/芯片，若这一节奏能维持 2 周以上，'+
        '科创 50 有望挑战 '+C.filter(function(x){return x.key==='a_star';})[0].bench.hi20.toLocaleString('en-US',{maximumFractionDigits:2})+'（20 日高点）；'+
        'A股大盘是权重底仓，弹性天然最小，适合做底仓而不是进攻。</li>'+
        '<li><b>乐观情景：全球风险偏好修复，港股补涨。</b>触发条件是恒生科技收复 '+C.filter(function(x){return x.key==='hk_tech';})[0].bench.ma20.toLocaleString('en-US',{maximumFractionDigits:2})+'（MA20）并且南向资金连续 5 日净买入。'+
        '此时港股科技的弹性会大于 A股，因为它的空头回补空间更大。</li>'+
        '<li><b>风险情景：美股继续去杠杆，拖累全球。</b>美股 BTC 已跌破 MA60、黄金同步走弱，如果 BTC 失守 '+C.filter(function(x){return x.key==='us_btc';})[0].bench.lo20.toLocaleString('en-US',{maximumFractionDigits:0})+'（20 日低点），'+
        '风险资产会二次探底，A股成长的这波反弹大概率在半途夭折——这是当前最需要盯的一个位置。</li>'+
      '</ul>'+
      '<h3>一句话操作纪律</h3>'+
      '<p>资金流是<b>确认工具</b>，不是<b>预测工具</b>（下面这张表会告诉你为什么）。用评分选方向，用 MA20 和 20 日高低点定纪律：'+
      '<span class="hl">在 MA20 上方做多强势类别，跌破就走；不要在资金已经“买满”的类别里追高</span>。</p>'+
      '</div>';
  }

  /* ---------- IC 表 ---------- */
  if ($('icTable')){
    var F = M.factors, fk = Object.keys(F);
    document.querySelector('#icTable tbody').innerHTML = fk.map(function(k){
      var x = F[k];
      return '<tr><td>'+k+'</td><td class="'+(x.ic>0?'up':'down')+'">'+x.ic.toFixed(3)+'</td>'+
        '<td>'+x.win+'%</td><td style="text-align:left">'+x.terc.map(function(v){return sgn(v,2);}).join(' → ')+'</td>'+
        '<td class="'+(x.spread>0?'up':'down')+'">'+sgn(x.spread,2)+'%</td></tr>';
    }).join('');
    var cb = M.combo;
    document.getElementById('icNote').innerHTML =
      '<b>结论有点反直觉，但必须说清楚：</b>在本样本里，<b>“20 日资金强度”对未来 20 日收益几乎没有解释力</b>（截面 IC '+
      F['20日资金强度'].ic.toFixed(3)+'，三分组价差 '+sgn(F['20日资金强度'].spread,2)+'%，甚至是负的）。'+
      '真正有预测力的是<b>趋势位置</b>（偏离 MA60，IC '+F['偏离MA60'].ic.toFixed(3)+'）和<b>动量</b>（IC '+F['20日动量'].ic.toFixed(3)+'）。'+
      '换句话说：<b>钱流向哪里，不等于价格会涨向哪里</b>——资金强度更多是“已经发生的事”的记录。'+
      '所以本页的评分把资金强度降级为拥挤度扣分项（权重 −0.10），主力权重给了动量与位置；组合三分组价差 '+
      sgn(cb.spread,2)+'%（' + cb.periods + ' 期，样本内）。';
  }

  /* ---------- 排名表 ---------- */
  if ($('rankTable')){
    var rk2 = C.slice().sort(function(a,b){return b.score-a.score;});
    var html2 = rk2.map(function(c,i){
      return '<tr><td>'+(i+1)+'</td><td style="text-align:left"><b>'+c.short+'</b></td>'+
        '<td class="'+cls(c.f20)+'">'+sgn(c.f20,0)+'</td><td class="'+cls(c.bench.r20)+'">'+sgn(c.bench.r20,2)+'%</td>'+
        '<td>'+c.score.toFixed(2)+'</td><td><span class="vd '+c.tone+'" style="font-size:11px;padding:2px 8px">'+c.verdict+'</span></td></tr>';
    }).join('');
    if (ST.n){
      html2 += '<tr class="sumrow st"><td>★</td><td style="text-align:left"><b>国家队载体合计（'+ST.n+' 只）</b></td>'+
        '<td class="'+cls(ST.f20)+'">'+sgn(ST.f20,0)+'</td><td class="'+cls(ST.bench?ST.bench.r20:0)+'">'+sgn(ST.bench?ST.bench.r20:0,2)+'%</td>'+
        '<td>—</td><td><span class="vd flat" style="font-size:11px;padding:2px 8px">配置型资金</span></td></tr>';
    }
    document.querySelector('#rankTable tbody').innerHTML = html2;
  }

  /* ---------- A股指数 ETF 日内实时流向 ---------- */
  if ($('iChart') && I.codes){
    var codes = I.codes.map(function(x){return x.code;});
    var catOf = {}; I.codes.forEach(function(x){ catOf[x.code]=x.cat; });
    var iChart = echarts.init($('iChart'));
    charts.push(iChart);
    var btn = $('iRefresh'), stat = $('iStat');
    var timer = null;
    var QUOTE_DATE = '';
    function round2(x){ return Math.round(x*100)/100; }
    function dkey(d){ return String(d||'').replace(/-/g,''); }

    function fetchQuotes(){
      var old = document.getElementById('iquote');
      if (old) old.parentNode.removeChild(old);
      var sc = document.createElement('script');
      sc.id = 'iquote';
      sc.charset = 'gbk';
      sc.src = 'https://qt.gtimg.cn/q=' + codes.join(',') + '&t=' + Date.now();
      sc.onerror = function(){ stat.innerHTML = '<span class="down">刷新失败：行情接口暂时不可达，稍后自动重试</span>'; };
      sc.onload = function(){ setTimeout(parse, 60); };
      document.body.appendChild(sc);
    }

    function parse(){
      var rows = [], t = null;
      codes.forEach(function(code){
        var raw = window['v_' + code];
        if (!raw) return;
        var f = raw.split('~');
        var px = parseFloat(f[3]), prev = parseFloat(f[4]), high = parseFloat(f[33]),
            low = parseFloat(f[34]), amtYi = parseFloat(f[37]) / 10000, pct = parseFloat(f[32]);
        if (isNaN(px) || isNaN(amtYi)) return;
        var flow;
        if (high > low){
          flow = amtYi * ((px - low) - (high - px)) / (high - low);
        } else {
          flow = (isNaN(prev) || px >= prev ? 1 : -1) * amtYi;   // 涨停/跌停一价板
        }
        if (!isNaN(pct) && Math.abs(pct) > 0.001 && flow !== 0 &&
            (pct > 0 ? 1 : -1) !== (flow > 0 ? 1 : -1)){
          flow *= 0.4;   // 收盘位置加权方向与涨跌方向矛盾时，打折处理
        }
        if (!t) t = f[30];
        if (!QUOTE_DATE && t && String(t).length >= 8) QUOTE_DATE = String(t).slice(0,4)+'-'+String(t).slice(4,6)+'-'+String(t).slice(6,8);
        rows.push({code:code, name:f[1], px:px, pct:pct, amt:amtYi, flow:+flow.toFixed(2)});
      });
      if (!rows.length){ stat.innerHTML = '<span class="down">刷新失败：未取到行情数据</span>'; return; }
      var sum = rows.reduce(function(a,r){return a + r.flow;}, 0);
      var amtSum = rows.reduce(function(a,r){return a + r.amt;}, 0);
      // 国家队载体实时合计（19 只，全部落在 A股指数 ETF 口径内）
      var stRows = rows.filter(function(r){ return ST_CODES.indexOf(r.code) >= 0; });
      var stSum = stRows.reduce(function(a,r){return a + r.flow;}, 0);
      var stAmt = stRows.reduce(function(a,r){return a + r.amt;}, 0);
      todayV = sum;
      var BB = buildBars(sum, stSum);
      draw(BB);
      var lv = $('iLive').querySelector('.v');
      lv.className = 'v ' + cls(sum); lv.textContent = sgn(sum,1);
      var maNow = BB.ma.length ? BB.ma[BB.ma.length-1] : I.mean20;
      var diff = sum - maNow;
      var dv = $('iDiff').querySelector('.v');
      dv.className = 'v ' + cls(diff); dv.textContent = sgn(diff,1);
      if ($('iSTLive')){
        var sl = $('iSTLive').querySelector('.v');
        sl.className = 'v st ' + cls(stSum); sl.textContent = sgn(stSum,1);
        var sd = stSum - (ST.mean20||0);
        var sdv = $('iSTDiff').querySelector('.v');
        sdv.className = 'v st ' + cls(sd); sdv.textContent = sgn(sd,1);
        var sdd = $('iSTDiff').querySelector('.s');
        if (sdd) sdd.innerHTML = '差值（亿元）· 对比其自身 20 日均值 '+sgn(ST.mean20||0,1)+' 亿';
      }
      var now = new Date();
      stat.innerHTML = '行情时间 <b>'+t+'</b>（'+rows.length+'/'+codes.length+' 只） · 快照成交额合计 <b>'+n(amtSum,1)+'</b> 亿<br>'+
        '更新于 '+now.toTimeString().slice(0,8)+' · 每 60 秒自动刷新 · 数据源：腾讯财经实时快照';
      renderRows(rows, stRows);
    }

    var STC = '#5b3fa8';
    var B = I.bars || {dates:[], total:[], st:[], other:[], ma20:[]};
    // 组装柱状图数据：今日盘中用实时值替换/追加最后一根，MA20 同步重算
    function buildBars(sum, stSum){
      var dates = B.dates.slice();
      var tot = B.total.slice();
      var stv = B.st.slice();
      var oth = B.other.slice();
      var ma = B.ma20.slice();
      var qk = dkey(QUOTE_DATE), lk = dkey(dates[dates.length-1]);
      var isToday = false;
      if (qk){
        if (qk === lk){
          isToday = true;
          var prev19a = tot.slice(-20,-1);            // 前 19 个完整交易日
          tot[tot.length-1] = sum; stv[stv.length-1] = stSum;
          oth[oth.length-1] = round2(sum - stSum);
          ma[ma.length-1] = round2((sum + prev19a.reduce(function(a,x){return a+x;},0)) / 20);
        } else if (qk > lk){
          isToday = true;
          var prev19 = tot.slice(-19);                 // push 之前取，避免把今日算两遍
          var prevMa = prev19.length === 19
            ? round2((sum + prev19.reduce(function(a,x){return a+x;},0)) / 20)
            : ma[ma.length-1];
          dates.push(QUOTE_DATE); tot.push(sum); stv.push(stSum);
          oth.push(round2(sum - stSum)); ma.push(prevMa);
        }
      }
      return {dates:dates, tot:tot, stv:stv, oth:oth, ma:ma, isToday:isToday};
    }
    function draw(BB){
      var dates = BB.dates, tot = BB.tot, stv = BB.stv, oth = BB.oth, ma = BB.ma;
      var isToday = BB.isToday;
      var md = dates.map(function(d){ return d.slice(5).replace('-','/'); });
      function vgrad(c1,c2){
        return new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:c1},{offset:1,color:c2}]);
      }
      iChart.setOption({
        grid:{left:56,right:26,top:46,bottom:44},
        legend:{data:['国家队载体','其余指数 ETF','20 日均线'], left:0, top:0,
          icon:'roundRect', itemWidth:9, itemHeight:9, itemGap:16,
          textStyle:{color:INK3, fontSize:10.5}},
        tooltip:{trigger:'axis', axisPointer:{type:'shadow', shadowStyle:{color:'rgba(91,63,168,.05)'}},
          backgroundColor:'rgba(255,255,255,.98)', borderColor:'#e3e6ea', borderWidth:1,
          padding:[10,12], textStyle:{color:INK, fontSize:11.5},
          extraCssText:'box-shadow:0 8px 24px rgba(16,20,24,.10);border-radius:10px;',
          formatter:function(ps){
            var i0 = ps[0].dataIndex;
            var isLast = (i0 === tot.length-1);
            var out = '<b>'+dates[i0]+'</b>'+(isLast&&isToday?' <span style="color:#5b3fa8">· 今日盘中</span>':'');
            out += '<br><span style="display:inline-block;width:7px;height:7px;border-radius:2px;background:'+STC+'"></span> 国家队载体 '+sgn(stv[i0],1)+' 亿';
            out += '<br><span style="display:inline-block;width:7px;height:7px;border-radius:2px;background:#b9c5d3"></span> 其余指数 ETF '+sgn(oth[i0],1)+' 亿';
            out += '<br><b>合计 '+sgn(tot[i0],1)+' 亿</b>';
            out += '<br><span style="display:inline-block;width:12px;height:2px;background:#d08a2c;vertical-align:middle"></span> 20 日均线 '+sgn(ma[i0],1)+' 亿';
            return out;
          }},
        xAxis:Object.assign({}, AX, {type:'category', data:md,
          axisLabel:{color:'#8b949e', fontSize:10, interval:1, rotate:md.length>16?40:0,
            margin:10, hideOverlap:true}}),
        yAxis:Object.assign({}, AX, {type:'value',
          axisLabel:{color:'#8b949e',fontSize:10, formatter:function(v){return v>=1000?(v/1000).toFixed(1)+'k':v;}},
          splitLine:{lineStyle:{color:'#f2f4f7'}}}),
        series:[
          {name:'国家队载体', type:'bar', stack:'flow', barWidth:'52%',
            itemStyle:{color:'#6a4fb3'},
            data:stv.map(function(v,k){
              return {value:v, itemStyle:(isToday && k===stv.length-1)
                ? {color:vgrad('#8b6fd6','#5b3fa8'), borderColor:'#3f2a78', borderWidth:1.2}
                : {color:vgrad('#8b6fd6','#5b3fa8')}};
            })},
          {name:'其余指数 ETF', type:'bar', stack:'flow',
            itemStyle:{color:'#bcc8d6'},
            data:oth.map(function(v,k){
              return {value:v, itemStyle:{
                color:vgrad('#d3dce6','#b6c3d2'),
                borderRadius: v>=0 ? [4,4,0,0] : [0,0,4,4],
                borderColor:(isToday && k===oth.length-1)?'#8d99a8':'transparent',
                borderWidth:(isToday && k===oth.length-1)?1:0}};
            })},
          {name:'20 日均线', type:'line', symbol:'circle', symbolSize:5,
            data:ma, z:6, smooth:false,
            lineStyle:{color:'#d08a2c', width:2},
            itemStyle:{color:'#fff', borderColor:'#d08a2c', borderWidth:2},
            markLine:{silent:true, symbol:'none', label:{show:false},
              lineStyle:{color:'#cfd6de', width:1}, data:[{yAxis:0}]}}
        ]
      }, true);
    }

    function renderRows(rows, stRows){
      var maxAbs = Math.max.apply(null, rows.map(function(r){return Math.abs(r.flow);})) || 1;
      rows.sort(function(a,b){return b.flow - a.flow;});
      var isSt = function(c){ return ST_CODES.indexOf(c) >= 0; };
      var avgOf = {};                                     // code -> 该 ETF 近 20 日日均资金流
      C.forEach(function(c){ (c.funds||[]).forEach(function(f){ avgOf[f.code] = f.flow20avg; }); });
      (ST.codes||[]).forEach(function(x){ if (avgOf[x.code]===undefined) avgOf[x.code] = x.flow20avg; });
      var body = rows.map(function(r){
        var w = Math.max(3, Math.round(Math.abs(r.flow)/maxAbs*100));
        var bar = '<span class="fbar" style="width:'+w+'%;max-width:110px;background:'+(r.flow>=0?'rgba(200,50,43,.75)':'rgba(31,138,95,.75)')+'"></span>';
        var av = avgOf[r.code];
        return '<tr class="'+(isSt(r.code)?'strow':'')+'"><td>'+r.name+
          '<span style="color:#9aa4ae;font-size:10.5px"> '+r.code.replace(/^sh|^sz/,'')+
          '</span> <span class="tag" style="font-size:9.5px">'+catOf[r.code]+'</span>'+
          (isSt(r.code)?' <span class="tag st" style="font-size:9.5px">国家队</span>':'')+'</td>'+
          '<td>'+r.px.toFixed(3)+'</td><td class="'+cls(r.pct)+'">'+sgn(r.pct,2)+'%</td>'+
          '<td>'+n(r.amt,2)+'</td><td class="'+cls(r.flow)+'"><b>'+sgn(r.flow,2)+'</b> '+bar+'</td>'+
          '<td class="'+(av!==undefined?cls(av):'')+'">'+(av!==undefined?sgn(av,1):'—')+'</td></tr>';
      }).join('');
      // 合计行：总计 + 国家队合计
      var sumAll = rows.reduce(function(a,r){return a+r.flow;}, 0);
      var amtAll = rows.reduce(function(a,r){return a+r.amt;}, 0);
      var sumSt = stRows.reduce(function(a,r){return a+r.flow;}, 0);
      var amtSt = stRows.reduce(function(a,r){return a+r.amt;}, 0);
      var foot = '<tr class="sumrow"><td>合计 · 全部 '+rows.length+' 只指数 ETF</td><td>—</td><td>—</td>'+
                 '<td>'+n(amtAll,2)+'</td><td class="'+cls(sumAll)+'"><b>'+sgn(sumAll,2)+'</b></td>'+
                 '<td class="'+cls(I.mean20)+'">'+sgn(I.mean20,1)+'</td></tr>'+
                 '<tr class="sumrow st"><td>★ 合计 · 国家队载体 '+stRows.length+' 只</td><td>—</td><td>—</td>'+
                 '<td>'+n(amtSt,2)+'</td><td class="'+cls(sumSt)+'"><b>'+sgn(sumSt,2)+'</b></td>'+
                 '<td class="'+cls(ST.mean20||0)+'">'+sgn(ST.mean20||0,1)+'</td></tr>';
      document.getElementById('iRows').innerHTML = body + foot;
    }

    if ($('iN')) $('iN').textContent = codes.length;
    if ($('iFold')) $('iFold').textContent = '展开 ' + codes.length + ' 只成分 ETF 的流入明细 ▾';
    btn.addEventListener('click', function(){ btn.disabled = true;
      stat.innerHTML = '刷新中…'; fetchQuotes(); setTimeout(function(){btn.disabled=false;}, 1200); });
    if ($('iFold')) $('iFold').addEventListener('click', function(){
      var d = $('iDetail'); d.classList.toggle('open');
      this.textContent = d.classList.contains('open') ? '收起明细 ▴' : '展开 ' + codes.length + ' 只成分 ETF 的流入明细 ▾';
      if (d.classList.contains('open')) setTimeout(function(){charts.forEach(function(c){c.resize();});}, 50);
    });
    timer = setInterval(fetchQuotes, 60000);
    fetchQuotes();
  }

  /* ---------- resize ---------- */
  window.addEventListener('resize', function(){ charts.forEach(function(c){ c.resize(); }); });
  setTimeout(function(){ charts.forEach(function(c){ c.resize(); }); }, 300);
})();
