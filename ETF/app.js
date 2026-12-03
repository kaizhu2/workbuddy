(function(){
  var D = window.ETF_DATA, M = D.meta, S = D.summary;
  var MARKET = document.body.getAttribute('data-market') || 'ALL';   // ALL / US / CN / HK
  var C = MARKET==='ALL' ? D.cats : D.cats.filter(function(c){return c.mkt===MARKET;});
  var ALL = D.cats;
  var UP='#c8322b', DOWN='#1f8a5f', INK='#101418', INK2='#3d4750', INK3='#6b7580', LINE='#e3e6ea';
  var charts = [];
  function n(x,d){ d = d===undefined?1:d;
    return (x>=0?'':'-') + Math.abs(x).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}); }
  function sgn(x,d){ return (x>0?'+':'') + n(x,d); }
  function cls(x){ return x>0?'up':(x<0?'down':'flat'); }
  function mk(el, opt){ var c = echarts.init(el, null, {renderer:'canvas'}); c.setOption(opt); charts.push(c); return c; }
  var AX = {axisLine:{lineStyle:{color:LINE}}, axisTick:{show:false},
            axisLabel:{color:INK3, fontSize:10.5}, splitLine:{lineStyle:{color:'#f0f2f5'}}};

  var DATA_DATE = M.data_date || C[0].bench.last_date;
  document.getElementById('hdmeta').innerHTML =
    '数据截至 <b class="num">' + DATA_DATE + '</b> 收盘<br>页面生成 ' + M.generated_at;
  document.getElementById('genAt').textContent = M.generated_at;
  document.getElementById('dataAt').textContent = DATA_DATE + ' 收盘';

  /* ---------- KPI ---------- */
  var LS = {total_f1:0,total_f5:0,total_f20:0};
  C.forEach(function(c){ LS.total_f1+=c.f1; LS.total_f5+=c.f5; LS.total_f20+=c.f20; });
  var best = C.slice().sort(function(a,b){return b.intensity20-a.intensity20;})[0];
  var kpi = [
    {k:'今日合计净流入', v:sgn(LS.total_f1,1), u:'亿元', s:(MARKET==='ALL'?'11 类 ETF 加总':'本市场 '+C.length+' 类 ETF 加总')+' · 完整交易日', c:cls(LS.total_f1)},
    {k:'近 5 日合计', v:sgn(LS.total_f5,1), u:'亿元', s:'短期边际方向', c:cls(LS.total_f5)},
    {k:'近 20 日合计', v:sgn(LS.total_f20,1), u:'亿元', s:'中期资金水位', c:cls(LS.total_f20)},
    {k:'20 日资金强度第一', v:best.short, u:'', s:'强度 '+best.intensity20.toFixed(1)+'% · '+sgn(best.f20,0)+' 亿元', c:cls(best.intensity20)}
  ];
  document.getElementById('kpis').innerHTML = kpi.map(function(x){
    return '<div class="kpi"><div class="k">'+x.k+'</div><div class="v '+x.c+'">'+x.v+
      (x.u?'<span style="font-size:12px;font-weight:600;color:#6b7580;margin-left:3px">'+x.u+'</span>':'')+
      '</div><div class="s">'+x.s+'</div></div>';
  }).join('');

  /* ---------- live ---------- */
  var LV = [['sh000001','上证指数'],['sh000300','沪深300'],['sz399006','创业板指'],['sh000688','科创50'],
            ['hkHSI','恒生指数'],['hkHSTECH','恒生科技'],['BTCUSDT','BTC/USDT'],['usIBIT','IBIT']];
  document.getElementById('live').innerHTML = LV.map(function(p){
    var d = (M.live||{})[p[0]]; if(!d) return '';
    var pct = parseFloat(d.pct||0), px = parseFloat(d.px||0);
    return '<div class="it"><div class="n">'+p[1]+' <span style="color:#b3bcc5">· 实时</span></div>'+
      '<div class="p">'+(px?px.toLocaleString('en-US',{maximumFractionDigits:2}):'-')+'</div>'+
      '<div class="c '+cls(pct)+'">'+sgn(pct,2)+'%</div></div>';
  }).join('');

  /* ---------- 排名条形图 ---------- */
  var rk = C.slice().sort(function(a,b){return a.intensity20-b.intensity20;});
  mk(document.getElementById('chartRank'), {
    grid:{left:78,right:64,top:10,bottom:22},
    tooltip:{trigger:'axis',axisPointer:{type:'shadow'},
      formatter:function(p){var c=rk[p[0].dataIndex];
        return '<b>'+c.short+'</b><br>20 日强度 '+c.intensity20.toFixed(1)+'%<br>20 日净流入 '+sgn(c.f20,0)+' 亿元<br>20 日涨跌 '+sgn(c.bench.r20,2)+'%';}},
    xAxis:Object.assign({type:'value', axisLabel:{color:INK3,fontSize:10.5,formatter:'{value}%'},
      splitLine:{lineStyle:{color:'#f0f2f5'}}}, {axisLine:{show:false}}),
    yAxis:{type:'category', data:rk.map(function(c){return c.short;}),
      axisLine:{lineStyle:{color:LINE}}, axisTick:{show:false}, axisLabel:{color:INK2,fontSize:11.5,fontWeight:600}},
    series:[{type:'bar', data:rk.map(function(c){return {value:c.intensity20, itemStyle:{color:c.intensity20>=0?UP:DOWN, borderRadius:[0,3,3,0]}};}),
      barWidth:'58%',
      label:{show:true, position:'right', fontSize:10.5, color:INK3,
        formatter:function(p){return sgn(rk[p.dataIndex].f20,0)+'亿';}}}]
  });

  /* ---------- 四象限 ---------- */
  var maxAmt = Math.max.apply(null, C.map(function(c){return c.amt_daily;}));
  mk(document.getElementById('chartQuad'), {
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
    }],

  });

  /* ---------- 总览文字 ---------- */
  var inC = S.top_in, outC = S.top_out;
  var usF20 = S.by_mkt.US.f20, cnF20 = S.by_mkt.CN.f20, hkF20 = S.by_mkt.HK.f20;
  document.getElementById('overviewText').innerHTML =
    '<p><b>过去 20 个交易日，钱在整体离场，但最近 5 天掉头了。</b>11 类合计 20 日净流出 <b>'+n(Math.abs(S.total_f20),0)+' 亿元</b>，'+
    '而近 5 日转为净流入 <b>'+sgn(S.total_f5,0)+' 亿元</b>。这种“中期失血、短期回补”的组合，通常出现在一轮调整的尾部——不是趋势已经反转，而是卖压暂时耗尽。</p>'+
    '<p><b>流出的主力是美股（'+sgn(usF20,0)+' 亿）和港股（'+sgn(hkF20,0)+' 亿）。</b>'+
    '其中 <b>'+outC[0].short+'</b> 20 日净流出 <b>'+n(Math.abs(outC[0].f20),0)+' 亿</b>（强度 '+outC[0].i20.toFixed(1)+'%）、'+
    '<b>'+outC[1].short+'</b> 流出 '+n(Math.abs(outC[1].f20),0)+' 亿，是全场最坚决的减仓方向；<b>'+outC[2].short+'</b> 也流出 '+n(Math.abs(outC[2].f20),0)+' 亿。'+
    '贵金属与加密这两个 2026 年最拥挤的交易，正在被系统性降低仓位。</p>'+
    '<p><b>唯一持续吸金的是 A股大盘（'+sgn(S.top_in[0].f20,0)+' 亿，强度 +'+S.top_in[0].i20.toFixed(1)+'%）。</b>'+
    '它也是 11 类里唯一 20 日、5 日、60 日三个窗口<b>全部为正</b>的类别——说明这不是短线脉冲，而是有持续性的配置型资金（大概率来自宽基 ETF 的机构申赎）。'+
    '与之对照，创业板 5 日吸金 '+sgn(ALL.filter(function(x){return x.key==='a_chinext';})[0].f5,0)+' 亿、科创板 '+sgn(ALL.filter(function(x){return x.key==='a_star';})[0].f5,0)+' 亿，'+
    '但 20 日仍是净流出，属于<b>急跌后的抢反弹</b>，不是趋势资金。</p>';

  /* ---------- 更新时间表 ---------- */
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

  /* ---------- 分类卡片 ---------- */
  var curRange = 60;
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

  var list = document.getElementById('catList');
  C.forEach(function(c, i){
    var b = c.bench;
    var div = document.createElement('div');
    div.className = 'cat'; div.id = 'cat-'+c.key; div.dataset.mkt = c.mkt;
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
            c.funds.map(function(f){return '<tr><td style="text-align:left">'+f.label+'</td><td>'+f.px+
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

  /* range 切换 */
  list.addEventListener('click', function(e){
    var btn = e.target.closest('button'); if (!btn) return;
    var rt = e.target.closest('[data-rt]');
    if (rt){
      var key = rt.dataset.rt, c = ALL.filter(function(x){return x.key===key;})[0];
      rt.querySelectorAll('button').forEach(function(b){b.classList.toggle('on', b===btn);});
      c._flow.setOption(flowOption(c, +btn.dataset.r), true);
    }
    var bs = e.target.closest('[data-bsel]');
    if (bs){
      var k2 = bs.dataset.bsel, c2 = ALL.filter(function(x){return x.key===k2;})[0];
      bs.querySelectorAll('button').forEach(function(b){b.classList.toggle('on', b===btn);});
      c2._px.setOption(priceOption(c2, +btn.dataset.b), true);
    }
  });

  /* 市场筛选 */
  var fdefs = MARKET==='ALL' ? [['ALL','全部 '+C.length+' 类'],['CN','A股'],['HK','港股'],['US','美股']]
    : [[MARKET, ({CN:'A股',HK:'港股',US:'美股'}[MARKET])+' · '+C.length+' 类']];
  document.getElementById('filters').innerHTML = fdefs.map(function(f,i){
    return '<span class="chip'+(i===0?' on':'')+'" data-f="'+f[0]+'">'+f[1]+'</span>';}).join('');
  document.getElementById('filters').addEventListener('click', function(e){
    var ch = e.target.closest('.chip'); if(!ch) return;
    this.querySelectorAll('.chip').forEach(function(x){x.classList.toggle('on', x===ch);});
    var f = ch.dataset.f;
    C.forEach(function(c){
      var show = (f==='ALL' || c.mkt===f);
      var el = document.getElementById('cat-'+c.key);
      el.style.display = show ? '' : 'none';
      if (show){ c._flow.resize(); c._px.resize(); }
    });
  });

  /* ---------- 展望 ---------- */
  var bull = S.bull, bear = S.bear;
  document.getElementById('outlook').innerHTML =
    '<div class="prose">'+
    '<h3>主线一：A股内部的“大盘防守 → 成长进攻”切换已经发生</h3>'+
    '<p>20 日维度上，<b>A股大盘</b>吸金 '+sgn(ALL.filter(function(x){return x.key==='a_large';})[0].f20,0)+' 亿，是全场唯一的持续净流入；'+
    '但 5 日维度上，钱明显改道：<b>创业板 '+sgn(ALL.filter(function(x){return x.key==='a_chinext';})[0].f5,0)+' 亿</b>、'+
    '<b>科创板 '+sgn(ALL.filter(function(x){return x.key==='a_star';})[0].f5,0)+' 亿</b>、'+
    '<b>A股芯片 '+sgn(ALL.filter(function(x){return x.key==='a_tech';})[0].f5,0)+' 亿</b>，'+
    '三个成长类合计吃下 '+sgn(ALL.filter(function(x){return ['a_chinext','a_star','a_tech'].indexOf(x.key)>=0;}).reduce(function(a,x){return a+x.f5;},0),0)+' 亿。'+
    '价格上创业板指 5 日已 '+sgn(ALL.filter(function(x){return x.key==='a_chinext';})[0].bench.r5,2)+'%、科创 50 '+sgn(ALL.filter(function(x){return x.key==='a_star';})[0].bench.r5,2)+'%，'+
    '弹性已经打出来了，但两者都还在 MA60 下方（偏离 '+ALL.filter(function(x){return x.key==='a_chinext';})[0].dev60.toFixed(1)+'% / '+ALL.filter(function(x){return x.key==='a_star';})[0].dev60.toFixed(1)+'%），'+
    '属于<b>超跌反弹的第一段</b>，还不是趋势。</p>'+
    '<h3>主线二：贵金属与加密的“拥挤交易”正在瓦解</h3>'+
    '<p><b>美股黄金</b> 20 日净流出 '+n(Math.abs(ALL.filter(function(x){return x.key==='us_gold';})[0].f20),0)+' 亿（强度 '+ALL.filter(function(x){return x.key==='us_gold';})[0].intensity20.toFixed(1)+'%），'+
    '<b>美股 BTC</b> 净流出 '+n(Math.abs(ALL.filter(function(x){return x.key==='us_btc';})[0].f20),0)+' 亿，BTC 20 日 '+sgn(ALL.filter(function(x){return x.key==='us_btc';})[0].bench.r20,2)+'%，'+
    '已跌破 MA60 '+ALL.filter(function(x){return x.key==='us_btc';})[0].dev60.toFixed(1)+'%。'+
    '注意细节：黄金 5 日已转为净流入 '+sgn(ALL.filter(function(x){return x.key==='us_gold';})[0].f5,0)+' 亿、价格 5 日 '+sgn(ALL.filter(function(x){return x.key==='us_gold';})[0].bench.r5,2)+'%，'+
    '是<b>止跌而非反转</b>——真正的反转需要看到 20 日资金强度由负转正，目前还差得远。</p>'+
    '<h3>主线三：港股的杀跌还没结束</h3>'+
    '<p><b>港股指数</b> 20 日净流出 '+n(Math.abs(ALL.filter(function(x){return x.key==='hk_index';})[0].f20),0)+' 亿、'+
    '<b>港股科技</b> 净流出 '+n(Math.abs(ALL.filter(function(x){return x.key==='hk_tech';})[0].f20),0)+' 亿，恒生科技 20 日 '+sgn(ALL.filter(function(x){return x.key==='hk_tech';})[0].bench.r20,2)+'%。'+
    '5 日虽有 '+sgn(ALL.filter(function(x){return x.key==='hk_index';})[0].f5,0)+' 亿回流，但价格只在 MA20 下方 '+Math.abs(ALL.filter(function(x){return x.key==='hk_index';})[0].bench.dev20).toFixed(1)+'% 处挣扎，'+
    '属于空头趋势里的技术性修复。港股的问题是<b>缺少增量资金</b>，而不是估值太贵——这类下跌通常以时间换空间，不会 V 型。</p>'+
    '<h3>未来 2–4 周的情景推演</h3>'+
    '<ul>'+
      '<li><b>基准情景（概率最高）：A股成长接棒，指数级别震荡向上。</b>资金已连续 5 日回流创业板/科创板/芯片，若这一节奏能维持 2 周以上，'+
      '科创 50 有望挑战 '+ALL.filter(function(x){return x.key==='a_star';})[0].bench.hi20.toLocaleString('en-US',{maximumFractionDigits:2})+'（20 日高点）；'+
      'A股大盘则因资金已经“买满”，弹性反而最小，更适合做底仓而不是进攻。</li>'+
      '<li><b>乐观情景：全球风险偏好修复，港股补涨。</b>触发条件是恒生科技收复 '+ALL.filter(function(x){return x.key==='hk_tech';})[0].bench.ma20.toLocaleString('en-US',{maximumFractionDigits:2})+'（MA20）并且南向资金连续 5 日净买入。'+
      '此时港股科技的弹性会大于 A股，因为它的空头回补空间更大。</li>'+
      '<li><b>风险情景：美股继续去杠杆，拖累全球。</b>美股 BTC 已跌破 MA60、黄金同步走弱，如果 BTC 失守 '+ALL.filter(function(x){return x.key==='us_btc';})[0].bench.lo20.toLocaleString('en-US',{maximumFractionDigits:0})+'（20 日低点），'+
      '风险资产会二次探底，A股成长的这波反弹大概率在半途夭折——这是当前最需要盯的一个位置。</li>'+
    '</ul>'+
    '<h3>一句话操作纪律</h3>'+
    '<p>资金流是<b>确认工具</b>，不是<b>预测工具</b>（下面这张表会告诉你为什么）。用评分选方向，用 MA20 和 20 日高低点定纪律：'+
    '<span class="hl">在 MA20 上方做多强势类别，跌破就走；不要在资金已经“买满”的类别里追高</span>。</p>'+
    '</div>';

  /* ---------- IC 表 ---------- */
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

  /* ---------- 排名表 ---------- */
  var rk2 = C.slice().sort(function(a,b){return b.score-a.score;});
  document.querySelector('#rankTable tbody').innerHTML = rk2.map(function(c,i){
    return '<tr><td>'+(i+1)+'</td><td style="text-align:left"><b>'+c.short+'</b></td>'+
      '<td class="'+cls(c.f20)+'">'+sgn(c.f20,0)+'</td><td class="'+cls(c.bench.r20)+'">'+sgn(c.bench.r20,2)+'%</td>'+
      '<td>'+c.score.toFixed(2)+'</td><td><span class="vd '+c.tone+'" style="font-size:11px;padding:2px 8px">'+c.verdict+'</span></td></tr>';
  }).join('');

  /* resize */
  window.addEventListener('resize', function(){ charts.forEach(function(c){ c.resize(); }); });
  setTimeout(function(){ charts.forEach(function(c){ c.resize(); }); }, 300);
})();
