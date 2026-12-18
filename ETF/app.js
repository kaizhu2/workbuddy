(function(){
  var D = window.ETF_DATA, C = D.cats, M = D.meta, S = D.summary, I = D.intraday_cn || {};
  var ST = D.state_team || {};                    // 国家队载体独立口径
  var ST_CODES = (ST.codes||[]).map(function(x){return x.code;});
  var UP=window.WB.upColor(), DOWN=window.WB.downColor(), INK='#101418', INK2='#3d4750', INK3='#6b7580', LINE='#e3e6ea';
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


  /* ---------- 场外联接基金（A股/港股头部 ETF 的场外入口） ---------- */
  var FD = D.feeders || {};
  var FD_C = ['#cbd8e6', '#9fb6cd', '#6f8dae', '#3f6288'];   // 场外专属蓝系（4 个季度由浅到深）

  function fdScope(){ return (window.MKT === 'CN' || window.MKT === 'HK' || window.MKT === 'GOLD') ? window.MKT : 'ALL'; }
  function fdMktOf(k){ return k.indexOf('hk') === 0 ? 'HK' : (k.indexOf('_gold') > 0 ? 'GOLD' : 'CN'); }
  function fdAgg(scope){
    var o = {scale:0, qflow:0, qflow_prev:0, n:0, cats:[], fdq:0, etfq:0, qdays:0};
    if (!FD.cats) return o;
    Object.keys(FD.cats).forEach(function(k){
      if (scope !== 'ALL' && fdMktOf(k) !== scope) return;
      var c = FD.cats[k];
      o.scale += c.scale; o.qflow += c.qflow; o.qflow_prev += c.qflow_prev; o.n += c.n;
      o.fdq += c.qflow; o.etfq += c.etf_qflow; o.qdays = Math.max(o.qdays, c.qdays);
      o.cats.push(c);
    });
    return o;
  }

  /* 每个类别卡片里的场外明细块 */
  function fdBlock(c){
    var lag = FD.lag || 0;
    var lagTxt = lag > 0 ? '滞后场内 ' + lag + ' 个交易日' : '与场内同日';
    var rows = c.funds.map(function(f){
      return '<tr><td style="text-align:left">' + f.name +
        '</td><td>' + f.nav.toFixed(4) + '</td>' +
        '<td class="' + cls(f.chg1) + '">' + sgn(f.chg1, 2) + '%</td>' +
        '<td>' + n(f.scale, 2) + '</td>' +
        '<td class="' + cls(f.qflow) + '">' + sgn(f.qflow, 2) + '</td>' +
        '<td class="' + cls(f.qflow_prev) + '">' + sgn(f.qflow_prev, 2) + '</td>' +
        '<td>' + n(f.total_share, 2) + '</td></tr>';
    }).join('');
    return '<div class="fdrow">' +
      '<div class="fdhd"><b>场外联接基金</b>' +
        '<span>' + c.n + ' 只 · 场外规模 <b>' + n(c.scale, 1) + ' 亿</b>（季报 ' + c.scale_date + '）' +
        ' · 最近季度净申购 <b>' + sgn(c.qflow, 1) + ' 亿</b>' +
        ' · 净值截至 ' + c.nav_date + '（' + lagTxt + '）</span>' +
        '<span class="d">T+1 口径</span></div>' +
      '<div class="tw"><table class="itab fdtab"><thead><tr><th>联接基金</th><th>单位净值</th><th>当日</th>' +
        '<th>规模(亿)</th><th>季度净申购(亿)</th><th>上季度(亿)</th><th>份额(亿份)</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div style="font-size:11px;color:#8b949e;margin-top:6px">季度净申购 =（期间申购 − 期间赎回）× 期末净值；' +
        '净值涨跌与对应 ETF <b>同一交易日</b> 配对，当前偏离 ' + sgn(c.dev1, 0) + 'bp（' + c.chg1.toFixed(2) + '% vs 场内 ' +
        c.etf_chg1.toFixed(2) + '%），差异来自联接基金不满仓与现金拖累。</div>' +
      '</div>';
  }

  if ($('fdCards')){
    var scope = fdScope(), A = fdAgg(scope);
    var lag = FD.lag || 0;
    var lagTxt = lag > 0 ? ('场外净值较场内滞后 ' + lag + ' 个交易日') : '场外净值已与场内同日';
    var cards;
    if (scope === 'ALL'){
      var cnA = fdAgg('CN'), hkA = fdAgg('HK');
      var qLbl = FD.q_end ? ('Q' + Math.ceil(parseInt(FD.q_end.slice(5,7), 10) / 3)) : '季报';
      cards = [
        {l:'场外联接规模合计', v:n(A.scale, 1), u:'亿元', s:A.n + ' 只 · 季报 ' + FD.q_end, c:''},
        {l:'最近季度净申购', v:sgn(A.qflow, 1), u:'亿元', s:'上季度 ' + sgn(A.qflow_prev, 1) + ' 亿 · ' + (A.qflow >= 0 ? '场外转为净申购' : '场外仍在净赎回'), c:cls(A.qflow)},
        {l:'A股场外', v:n(cnA.scale, 1), u:'亿元', s:qLbl + ' 净申购 ' + sgn(cnA.qflow, 1) + ' 亿 · ' + cnA.n + ' 只', c:''},
        {l:'港股场外', v:n(hkA.scale, 1), u:'亿元', s:qLbl + ' 净申购 ' + sgn(hkA.qflow, 1) + ' 亿 · ' + hkA.n + ' 只', c:''}
      ];
    } else {
      var fdq = A.qflow / (A.qdays || 60), etfq = A.etfq / (A.qdays || 60);
      cards = [
        {l:'场外联接规模', v:n(A.scale, 1), u:'亿元', s:A.n + ' 只 · 季报 ' + FD.q_end, c:''},
        {l:'最近季度净申购', v:sgn(A.qflow, 1), u:'亿元', s:'上季度 ' + sgn(A.qflow_prev, 1) + ' 亿', c:cls(A.qflow)},
        {l:'场外日均净申购', v:sgn(fdq, 2), u:'亿/日', s:'按 ' + (A.qdays || 60) + ' 个交易日摊薄', c:cls(fdq)},
        {l:'同季度场内日均', v:sgn(etfq, 2), u:'亿/日', s:(fdq >= 0) === (etfq >= 0) ? '与场外同向' : '与场外背离', c:cls(etfq)}
      ];
    }
    $('fdCards').innerHTML = cards.map(function(x){
      return '<div class="fdbox"><div class="l">' + x.l + '</div>' +
        '<div class="v ' + x.c + '">' + x.v +
        (x.u ? '<span style="font-size:11.5px;font-weight:600;color:#7d8b99;margin-left:3px">' + x.u + '</span>' : '') +
        '</div><div class="s">' + x.s + '</div></div>';
    }).join('');

    /* 季度净申购：类别 × 4 个季度 */
    if ($('fdChart') && FD.cats){
      var cats = Object.keys(FD.cats).filter(function(k){ return scope === 'ALL' || fdMktOf(k) === scope; })
        .sort(function(a, b){
          function last(k){ var t = FD.cats[k].qtrend; return t.length ? t[t.length - 1][1] : 0; }
          return last(b) - last(a);
        });
      var qs = (FD.cats[cats[0]] || {qtrend:[]}).qtrend.map(function(x){ return x[0]; });
      var series = qs.map(function(q, i){
        return {name: q.slice(0, 7), type:'bar', barMaxWidth: cats.length <= 4 ? 24 : 13, barGap:'14%',
          itemStyle:{color: FD_C[i] || FD_C[3], borderRadius:[2,2,0,0]},
          data: cats.map(function(k){
            var t = FD.cats[k].qtrend.filter(function(x){ return x[0] === q; })[0];
            return t ? t[1] : null;
          })};
      });
      mk($('fdChart'), {
        grid:{left:56, right:16, top:34, bottom:56},
        legend:{data:qs.map(function(q){return q.slice(0,7);}), left:0, top:0, itemWidth:9, itemHeight:9,
          itemGap:14, textStyle:{color:INK3, fontSize:10.5}},
        tooltip:{trigger:'axis', axisPointer:{type:'shadow', shadowStyle:{color:'rgba(63,98,136,.06)'}},
          backgroundColor:'rgba(255,255,255,.98)', borderColor:'#e3e6ea', borderWidth:1, padding:[9,11],
          textStyle:{color:INK, fontSize:11.5}, extraCssText:'box-shadow:0 8px 24px rgba(16,20,24,.10);border-radius:9px;',
          formatter:function(ps){
            var s = '<b>' + FD.cats[cats[ps[0].dataIndex]].short + '</b>';
            ps.forEach(function(p){ if (p.value !== null) s += '<br>' + p.marker + p.seriesName + ' 季 ' + sgn(p.value, 1) + ' 亿'; });
            return s;
          }},
        xAxis:{type:'category', data:cats.map(function(k){ return FD.cats[k].short; }),
          axisLine:{lineStyle:{color:LINE}}, axisTick:{show:false},
          axisLabel:{color:INK3, fontSize:10.5, interval:0, rotate: cats.length > 5 ? 32 : 0}},
        yAxis:{type:'value', axisLabel:{color:INK3, fontSize:10, formatter:'{value}'},
          splitLine:{lineStyle:{color:'#f2f4f7'}}},
        series:series
      });
    }
  }

  /* 场外净值 vs 场内 ETF 曲线（仅总览） */
  if ($('fdCurve') && FD.curves && FD.curves.CN){
    var cv = FD.curves, md = cv.CN.dates.map(function(d){ return d.slice(5).replace('-', '/'); });
    function line(name, arr, color, dash){
      return {name:name, type:'line', data:arr, symbol:'none', smooth:false, connectNulls:true,
        lineStyle:{color:color, width:dash ? 1.2 : 2, type:dash ? 'dashed' : 'solid', opacity:dash ? .85 : 1},
        itemStyle:{color:color}};
    }
    mk($('fdCurve'), {
      grid:{left:48, right:18, top:36, bottom:44},
      legend:{left:0, top:0, itemWidth:14, itemHeight:8, itemGap:14, textStyle:{color:INK3, fontSize:10.5}},
      tooltip:{trigger:'axis', textStyle:{color:INK, fontSize:11.5},
        backgroundColor:'rgba(255,255,255,.98)', borderColor:'#e3e6ea', borderWidth:1,
        extraCssText:'box-shadow:0 8px 24px rgba(16,20,24,.10);border-radius:9px;',
        formatter:function(ps){
          var s = '<b>' + ps[0].axisValue + '</b>';
          ps.forEach(function(p){ s += '<br>' + p.marker + p.seriesName + ' ' + (p.value === null ? '—' : p.value.toFixed(2)); });
          return s;
        }},
      xAxis:{type:'category', data:md, boundaryGap:false, axisLine:{lineStyle:{color:LINE}},
        axisTick:{show:false}, axisLabel:{color:INK3, fontSize:10, interval: Math.max(0, Math.floor(md.length / 6) - 1)}},
      yAxis:{type:'value', scale:true, axisLabel:{color:INK3, fontSize:10}, splitLine:{lineStyle:{color:'#f2f4f7'}}},
      series:[
        line('A股 场外净值', cv.CN.nav, '#3f6288', false),
        line('A股 场内 ETF', cv.CN.etf, '#8ba3bd', true),
        cv.HK ? line('港股 场外净值', cv.HK.nav, '#1f7f7a', false) : null,
        cv.HK ? line('港股 场内 ETF', cv.HK.etf, '#7fb3ae', true) : null
      ].filter(Boolean)
    });
  }

  /* 场外 ↔ 场内 同季度对照表（仅总览） */
  if ($('fdTable') && FD.cats){
    var keys = Object.keys(FD.cats).sort(function(a, b){ return FD.cats[b].scale - FD.cats[a].scale; });
    var tot = {scale:0, qflow:0, qflow_prev:0, n:0};
    var body = keys.map(function(k){
      var c = FD.cats[k];
      tot.scale += c.scale; tot.qflow += c.qflow; tot.qflow_prev += c.qflow_prev; tot.n += c.n;
      return '<tr><td><b>' + c.short + '</b> <span class="tag ' + (fdMktOf(k) === 'HK' ? 'bl' : (fdMktOf(k) === 'GOLD' ? 'gd' : 'up')) + '">' +
        (fdMktOf(k) === 'HK' ? '港股' : (fdMktOf(k) === 'GOLD' ? '黄金' : 'A股')) + '</span></td>' +
        '<td>' + c.n + ' 只</td><td>' + n(c.scale, 1) + '</td>' +
        '<td class="' + cls(c.qflow) + '">' + sgn(c.qflow, 1) + '</td>' +
        '<td class="' + cls(c.qflow_prev) + '">' + sgn(c.qflow_prev, 1) + '</td>' +
        '<td class="' + cls(c.fd_qdaily) + '">' + sgn(c.fd_qdaily, 2) + '</td>' +
        '<td class="' + cls(c.etf_qdaily) + '">' + sgn(c.etf_qdaily, 2) + '</td>' +
        '<td><span class="dir ' + (c.same_dir ? 'same' : 'opp') + '">' + (c.same_dir ? '同向' : '背离') + '</span></td></tr>';
    }).join('');
    body += '<tr class="fdh"><td><b>合计</b></td><td>' + tot.n + ' 只</td><td>' + n(tot.scale, 1) + '</td>' +
      '<td class="' + cls(tot.qflow) + '">' + sgn(tot.qflow, 1) + '</td>' +
      '<td class="' + cls(tot.qflow_prev) + '">' + sgn(tot.qflow_prev, 1) + '</td>' +
      '<td colspan="3" style="text-align:right;color:#8b949e">场外口径：季报申赎 · 场内口径：成交方向估算</td></tr>';
    document.querySelector('#fdTable tbody').innerHTML = body;
  }

  if ($('fdNote')){
    var lag2 = FD.lag || 0;
    $('fdNote').innerHTML =
      '<b>为什么场外要单独算，不能直接加进日频资金流：</b>联接基金是<b>场外</b>基金，交易所不披露它的成交量，' +
      '基金公司只在<b>季报</b>里公布“期间申购 / 期间赎回 / 期末份额”，所以场外资金流最细只能到<b>季度</b>；' +
      '把它摊进日频会把一个季度的钱压到某一天，反而失真。' +
      '<br><br><b>T+1 怎么对齐：</b>场外净值要等收盘后清算才出，港股 QDII 联接通常 <b>T+1</b> 才公布 T 日净值。' +
      '所以这里所有日频比较都按<b>净值日期与 ETF 交易日严格 join</b>，绝不“各取最后一根”直接相减——' +
      '那等于拿 T-1 的场外涨跌去比 T 的场内涨跌，必然错。当前场外净值截至 <b>' + (FD.asof || '—') + '</b>，' +
      (lag2 > 0 ? '较场内滞后 <b>' + lag2 + '</b> 个交易日。' : '与场内最新交易日一致。') +
      '<br><br><b>口径差异：</b>场外是<b>真实申赎份额</b>，场内是<b>成交额 × 收盘位置</b>的估算“资金流”，两者不是同一个东西。' +
      '方向一致时结论更硬；背离时通常意味着<b>场外的散户在申购、场内的机构在减仓</b>（或反之），本身就是一条信息。' +
      '<br><br><b>覆盖范围：</b>A股 + 港股 + 中国黄金头部 ETF 的场外联接基金（以 A 类份额为主，C/E/I 类不重复计入）。' +
      '美股 ETF 无对应场外联接，故不覆盖。';
  }

  /* ---------- header / footer meta ---------- */
  if ($('hdmeta')) $('hdmeta').innerHTML =
    '数据截至 <b class="num">' + DATA_DATE + '</b> 收盘<br>页面生成 ' + M.generated_at;
  if ($('genAt')) $('genAt').textContent = M.generated_at;
  if ($('dataAt')) $('dataAt').textContent = DATA_DATE + ' 收盘';

  /* ---------- KPI：A股 / 港股 / 黄金 / 比特币 四类分别呈现各自 1/5/20 日 ---------- */
  if ($('kpis')){
    function aggGroup(pred){
      var o = {f1:0, f5:0, f20:0, t1:0, t5:0, t20:0, n:0};
      C.forEach(function(c){
        if (!pred(c)) return;
        o.f1 += c.f1||0;  o.f5 += c.f5||0;  o.f20 += c.f20||0;
        o.t1 += c.turn1||0; o.t5 += c.turn5||0; o.t20 += c.turn20||0;
        o.n++;
      });
      // 强度 = 净流入 ÷ 同期成交额；分组用汇总额重算，与单类别口径一致
      o.i1  = o.t1  ? o.f1/o.t1*100   : 0;
      o.i5  = o.t5  ? o.f5/o.t5*100   : 0;
      o.i20 = o.t20 ? o.f20/o.t20*100 : 0;
      return o;
    }
    var GROUPS = [
      {name:'A股 ETF',     badge:'A',  color:'#2b5f8a', desc:'宽基 · 成长 · 红利 · 行业', href:'./cn.html',   d:aggGroup(function(c){ return c.mkt === 'CN'; })},
      {name:'港股 ETF',    badge:'港', color:'#1f7f7a', desc:'指数 · 科技 · 红利 · 医药', href:'./hk.html',   d:aggGroup(function(c){ return c.mkt === 'HK'; })},
      {name:'美股股票 ETF', badge:'美', color:'#5b4a8a', desc:'Top50 宽基 · 成长 · 价值',  href:'./us.html',   d:aggGroup(function(c){ return c.mkt === 'US'; })},
      {name:'黄金 ETF',    badge:'金', color:'#a9812f', desc:'中国 + 美国双市场黄金',     href:'./gold.html', d:aggGroup(function(c){ return c.mkt === 'GOLD'; })},
      {name:'比特币 ETF',  badge:'₿',  color:'#c9701c', desc:'美股现货比特币 ETF',        href:'./btc.html',  d:aggGroup(function(c){ return c.mkt === 'BTC'; })}
    ];
    function mcCell(label, f, i){
      return '<div class="mc-cell">' +
        '<div class="mc-lbl">' + label + '</div>' +
        '<div class="mc-num">' +
          '<div class="mc-val ' + cls(f) + '">' + sgn(f,1) + '<span class="mc-u">亿</span></div>' +
          '<div class="mc-int ' + cls(i) + '">强度 ' + sgn(i,1) + '%</div>' +
        '</div>' +
      '</div>';
    }
    $('kpis').innerHTML = GROUPS.map(function(g){
      var d = g.d;
      return '<a class="mkt-card" href="' + g.href + '" style="--ac:' + g.color + ';display:block;text-decoration:none;color:inherit">' +
        '<div class="mc-hd"><span class="mc-badge">' + g.badge + '</span>' +
        '<span class="mc-name">' + g.name + '</span>' +
        '<span class="mc-cnt">' + d.n + ' 类</span></div>' +
        '<div class="mc-desc">' + g.desc + '</div>' +
        '<div class="mc-grid">' +
          mcCell('1 日',  d.f1,  d.i1) +
          mcCell('5 日',  d.f5,  d.i5) +
          mcCell('20 日', d.f20, d.i20) +
        '</div>' +
      '</a>';
    }).join('');
  }

  
  /* ---------- 市场投资逻辑传导链与结论 ---------- */
  if ($('mktChain') && D.market_conclusions){
    var mKey = window.MKT || 'ALL';
    var mc = D.market_conclusions[mKey] || D.market_conclusions.ALL;
    if (mc){
      $('mktChain').innerHTML =
        '<div class="chain-card">' +
          '<div class="chain-hd">' +
            '<span class="chain-title">数据 → 逻辑传导 → 投资结论</span>' +
            '<span class="vd ' + (mc.tone||'flat') + '">' + mc.stance + '</span>' +
          '</div>' +
          '<div class="chain-steps">' +
            (mc.steps||[]).map(function(st){
              return '<div class="chain-step">' +
                '<div class="ck">' + st.k + '</div>' +
                '<div class="ct">' + st.t + '</div>' +
                '<div class="cv">' + st.v + '</div>' +
                '<div class="cd">' + st.d + '</div>' +
              '</div>';
            }).join('') +
          '</div>' +
          '<div class="chain-concl ' + (mc.tone||'') + '"><b>投资结论：</b>' + mc.conclusion + '</div>' +
        '</div>';
    }
  }

  /* ---------- live strip ---------- */
  if ($('live')){
    var LV = [['sh000001','上证指数'],['sh000300','沪深300'],['sz399006','创业板指'],['sh000688','科创50'],
              ['hkHSI','恒生指数'],['hkHSTECH','恒生科技'],['usSPY','标普500 SPY'],['usQQQ','纳指100 QQQ'],['PAXGUSDT','黄金现货'],['BTCUSDT','BTC/USDT']];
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

  /* ---------- 总览文字：由 lab.js 的 ruleText() 规则化生成，随数据自适应 ---------- */
  /* ---------- 更新时间表 ---------- */
  if ($('updTable')){
    var rows = [
      ['美股（US）','22:30 – 05:00（次日，冬令时）','07:00 – 09:00（次日）','美东交易日 16:00 收盘，EOD 日线当晚入库',
        DATA_DATE,'Yahoo Finance + Nasdaq 双源'],
      ['港股（HK）','09:30 – 16:00（收市竞价至 16:10）','16:20 – 17:30','港股交易日，收盘后结算',
        DATA_DATE,'腾讯财经日线'],
      ['A股（CN）','09:30 – 15:00','15:05 – 15:40','A股交易日；盘中为半成品 K 线',
        DATA_DATE,'腾讯财经日线'],
      ['加密（BTC）','7×24 无休','实时（秒级）','UTC 0 点 = 北京 08:00 切日',
        M.btc_date,'Binance K 线'],
      ['场外联接（CN/HK）','无交易所收盘（按净值确认）','T 日 21:00 – T+1 晚间','场外无成交量；净值 T 日盘后清算，港股 QDII 联接常 T+1 才披露；份额按季报',
        (D.feeders||{}).asof || '—','天天基金 净值 / 季报'],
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
    if ($('catCount')) $('catCount').textContent = cats.length;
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
          '<div><h3>'+c.name+' <span class="mkt '+c.mkt+'">'+({US:'美股',HK:'港股',CN:'A股',GOLD:'黄金',BTC:'BTC'}[c.mkt] || c.mkt)+'</span></h3>'+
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
              (c.mkt==='BTC'||c.mkt==='GOLD'?'标的价格':'对应指数')+'</p>'+bsel+'</div>'+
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
      var fc = FD.cats && FD.cats[c.key];
      if (fc) div.querySelector('.cbody').insertAdjacentHTML('beforeend', fdBlock(fc));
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

  /* ---------- 展望：由 lab.js 的 ruleText() 规则化生成，随数据自适应 ---------- */
  /* ---------- IC 表 ---------- */
  if ($('icCatN')) $('icCatN').textContent = C.length;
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

  /* ---------- A股指数 ETF 日内分时资金流 · 实时 ---------- */
  if ($('iChart') && I.codes){
    var codes = I.codes.map(function(x){return x.code;});
    var catOf = {}; I.codes.forEach(function(x){ catOf[x.code]=x.cat; });
    var iChart = echarts.init($('iChart'));
    charts.push(iChart);
    var btn = $('iRefresh'), stat = $('iStat');
    var STC = '#5b3fa8', GOLD = '#d08a2c';
    var MIN = I.minute || null;                       // 国家队 20 日分时均值（build 预计算）
    var VIEW = 'minute';                              // 'minute' | 'daily'
    var TODAY = null;                                 // 今日分时累计资金流（国家队 21 只）
    var QUOTE_DATE = '';
    var timer = null;

    function pad2(x){ return x < 10 ? '0'+x : ''+x; }
    function dkey(d){ return String(d||'').replace(/-/g,''); }
    function idxOf(t){
      t = String(t||'');
      var h, m;
      if (t.indexOf(':') >= 0){
        var parts = t.split(':'); h = parseInt(parts[0],10); m = parseInt(parts[1],10);
      } else {
        h = parseInt(t.slice(0,2),10); m = parseInt(t.slice(2,4),10);
      }
      if (isNaN(h) || isNaN(m)) return -1;
      if (h < 12) { var i = (h-9)*60 + m - 30; return (i>=0 && i<=120) ? i : -1; }
      var j = 120 + (h-13)*60 + m; return (j>=121 && j<=240) ? j : -1;
    }
    // 交易分钟轴：09:30~11:30 (121) + 13:01~15:00 (120) = 241 点
    var AXIS = (function(){
      var a = [];
      for (var h=9; h<=11; h++) for (var m=0; m<60; m++){
        if (h===9 && m<30) continue; if (h===11 && m>30) continue;
        a.push(pad2(h)+':'+pad2(m));
      }
      for (var h2=13; h2<=15; h2++) for (var m2=0; m2<60; m2++){
        if (h2===13 && m2<1) continue; if (h2===15 && m2>0) continue;
        a.push(pad2(h2)+':'+pad2(m2));
      }
      return a;
    })();
    // 把 48 个 5 分钟点线性插值到 241 个分钟点
    function interpMinute(vals, times){
      var out = new Array(AXIS.length).fill(null);
      if (!vals || !times || !vals.length) return out;
      var pts = [];
      for (var i=0; i<times.length && i<vals.length; i++){
        var k = idxOf(times[i]);
        if (k>=0 && k<AXIS.length) pts.push({k:k, v:vals[i]});
      }
      if (!pts.length) return out;
      var p = 0;
      for (var k2=0; k2<AXIS.length; k2++){
        while (p < pts.length-1 && pts[p+1].k <= k2) p++;
        if (k2 < pts[0].k){ out[k2] = pts[0].v; continue; }
        if (p >= pts.length-1){ out[k2] = pts[pts.length-1].v; continue; }
        var a = pts[p], b = pts[p+1];
        out[k2] = a.v + (b.v-a.v) * (k2-a.k) / (b.k-a.k || 1);
      }
      return out;
    }
    var AVG20 = MIN ? interpMinute(MIN.avg, MIN.times) : null;
    var ST_NAMES = {};
    (ST.codes||[]).forEach(function(x){ ST_NAMES[x.code]=x.label||x.code; });

    /* --- 快照行情（腾讯 qt，用于指标卡与明细表） --- */
    function fetchQuotes(){
      var old = document.getElementById('iquote');
      if (old) old.parentNode.removeChild(old);
      var sc = document.createElement('script');
      sc.id = 'iquote'; sc.charset = 'gbk';
      sc.src = 'https://qt.gtimg.cn/q=' + codes.join(',') + '&t=' + Date.now();
      sc.onerror = function(){ statQuote = '快照接口暂时不可达'; updateStat(''); };
      sc.onload = function(){ setTimeout(parseQuotes, 60); };
      document.body.appendChild(sc);
    }
    function parseQuotes(){
      var rows = [], t = null;
      codes.forEach(function(code){
        var raw = window['v_' + code]; if (!raw) return;
        var f = raw.split('~');
        var px = parseFloat(f[3]), prev = parseFloat(f[4]), high = parseFloat(f[33]),
            low = parseFloat(f[34]), amtYi = parseFloat(f[37]) / 10000, pct = parseFloat(f[32]);
        if (isNaN(px) || isNaN(amtYi)) return;
        var flow;
        if (high > low) flow = amtYi * ((px - low) - (high - px)) / (high - low);
        else flow = (isNaN(prev) || px >= prev ? 1 : -1) * amtYi;
        // 与日频/分时保持完全一致的纯 Chaikin 公式，不再乘 0.4 折扣
        if (!t) t = f[30];
        if (!QUOTE_DATE && t && String(t).length >= 8)
          QUOTE_DATE = String(t).slice(0,4)+'-'+String(t).slice(4,6)+'-'+String(t).slice(6,8);
        rows.push({code:code, name:f[1], px:px, pct:pct, amt:amtYi, flow:+flow.toFixed(2)});
      });
      if (!rows.length) return;
      var sum = rows.reduce(function(a,r){return a + r.flow;}, 0);
      var amtSum = rows.reduce(function(a,r){return a + r.amt;}, 0);
      var stRows = rows.filter(function(r){ return ST_CODES.indexOf(r.code) >= 0; });
      var stSum = stRows.reduce(function(a,r){return a + r.flow;}, 0);
      var stAmt = stRows.reduce(function(a,r){return a + r.amt;}, 0);
      var lv = $('iLive').querySelector('.v');
      lv.className = 'v ' + cls(sum); lv.textContent = sgn(sum,1);
      var maNow = I.mean20;
      var dv = $('iDiff').querySelector('.v');
      dv.className = 'v ' + cls(sum - maNow); dv.textContent = sgn(sum - maNow,1);
      if ($('iSTLive')){
        var sl = $('iSTLive').querySelector('.v');
        sl.className = 'v st ' + cls(stSum); sl.textContent = sgn(stSum,1);
        var sd = stSum - (ST.mean20||0);
        var sdv = $('iSTDiff').querySelector('.v');
        sdv.className = 'v st ' + cls(sd); sdv.textContent = sgn(sd,1);
        var sdd = $('iSTDiff').querySelector('.s');
        if (sdd) sdd.innerHTML = '差值（亿元）· 对比其自身 20 日均值 '+sgn(ST.mean20||0,1)+' 亿';
      }
      renderRows(rows, stRows);
      statQuote = '快照 ' + rows.length + '/' + codes.length + ' 只 · 成交额 ' + n(amtSum,1) + ' 亿';
      updateStat('');
    }

    /* --- 国家队分时（新浪 5 分钟 K 线 JSONP，浏览器可用，盘中实时更新） --- */
    var fetching = false, jsonpSeq = 0;
    function fetchOneMinute(code){
      return new Promise(function(resolve){
        var cb = '__etfmin' + (++jsonpSeq) + '_' + Date.now();
        var sc = document.createElement('script');
        var timer = setTimeout(function(){ cleanup(); resolve(null); }, 12000);
        function cleanup(){
          clearTimeout(timer);
          window[cb] = function(){};   // 保留 noop，避免残留调用报 is not defined
          if (sc.parentNode) sc.parentNode.removeChild(sc);
        }
        window[cb] = function(j){
          cleanup();
          try{
            var data = j && j.result && j.result.data;
            if (!data || data.length < 2){ resolve(null); return; }
            // 最新交易日（盘中即当日）
            var latest = '';
            data.forEach(function(r){ if (r.day && r.day.slice(0,10) > latest) latest = r.day.slice(0,10); });
            var recs = [];
            data.forEach(function(r){
              if (!r || !r.day || r.day.slice(0,10) !== latest) return;
              var t = r.day.slice(11,16);
              var p = parseFloat(r.close), a = parseFloat(r.amount),
                  hi = parseFloat(r.high), lo = parseFloat(r.low);
              if (!isNaN(p) && !isNaN(a)) recs.push({t:t, p:p, a:a,
                hi:isNaN(hi)?p:hi, lo:isNaN(lo)?p:lo});
            });
            resolve(recs.length >= 2 ? recs : null);
          }catch(e){ resolve(null); }
        };
        sc.onerror = function(){ cleanup(); resolve(null); };
        sc.src = 'https://quotes.sina.cn/cn/api/openapi.php/CN_MarketDataService.getKLineData'
          + '?symbol=' + code + '&scale=5&ma=no&datalen=90&callback=' + cb;
        document.body.appendChild(sc);
      });
    }
    function recsToAcc(recs){
      // 与 intraday_avg.py 同口径：使用截至当前时刻的滚动最高/最低（running H/L），无前视偏差
      var H = -1e9, L = 1e9, pts = [], cumAmt = 0;
      for (var i=0; i<recs.length; i++){
        var hi = (recs[i].hi !== undefined ? recs[i].hi : recs[i].p);
        var lo = (recs[i].lo !== undefined ? recs[i].lo : recs[i].p);
        if (hi > H) H = hi; if (lo < L) L = lo;
        var rng = H - L;
        cumAmt += recs[i].a / 1e8; // 新浪 amount 是每 5 分钟段成交额，累加得累计成交额（亿元）
        var mfm = rng > 0 ? (2*recs[i].p - H - L) / rng : 0;
        var flow = cumAmt * Math.max(-1, Math.min(1, mfm));
        var k = idxOf(recs[i].t);
        if (k >= 0) pts.push({k:k, v:flow});
      }
      var acc = new Array(AXIS.length).fill(0), last = 0, p = 0;
      for (var k2=0; k2<AXIS.length; k2++){
        while (p < pts.length && pts[p].k <= k2){ last = pts[p].v; p++; }
        acc[k2] = last;
      }
      return acc;
    }
    function fetchMinute(){
      if (fetching) return;
      fetching = true;
      statMinute = '分时抓取中…'; updateStat('');
      // 分批（每批 5 只，批间 400ms），避免 21 并发被限流
      var all = [], i = 0;
      function nextBatch(){
        var batch = ST_CODES.slice(i, i+5);
        i += 5;
        Promise.all(batch.map(fetchOneMinute)).then(function(recs){
          recs.forEach(function(r){ if (r) all.push(r); });
          if (i < ST_CODES.length){ setTimeout(nextBatch, 400); return; }
          finish(recs.length);
        });
      }
      function finish(ok){
        fetching = false;
        if (!all.length){
          statMinute = '分时接口暂时不可用（0/' + ST_CODES.length + '），60 秒后重试';
          updateStat(''); return;
        }
        var next = new Array(AXIS.length).fill(0);
        all.forEach(function(recs){
          var acc = recsToAcc(recs);
          for (var j=0;j<AXIS.length;j++) next[j] += acc[j];
        });
        for (var j2=0;j2<AXIS.length;j2++) next[j2] = Math.round(next[j2]*1000)/1000;
        TODAY = next;
        draw();
        statMinute = '分时 ' + all.length + '/' + ST_CODES.length + ' 只 · 今日累计 ' +
          sgn(TODAY[AXIS.length-1],1) + ' 亿 · 每 60 秒刷新';
        updateStat('');
      }
      nextBatch();
    }

    var statQuote = '', statMinute = '';
    function updateStat(extra){
      var now = new Date();
      stat.innerHTML = statQuote + (statQuote && statMinute ? '<br>' : '') + statMinute +
        '<br>更新于 ' + now.toTimeString().slice(0,8) +
        ' · 数据源：新浪财经分时 / 腾讯财经快照 · 口径：成交额方向估算（Chaikin）';
    }

    function renderRows(rows, stRows){
      var maxAbs = Math.max.apply(null, rows.map(function(r){return Math.abs(r.flow);})) || 1;
      rows.sort(function(a,b){return b.flow - a.flow;});
      var isSt = function(c){ return ST_CODES.indexOf(c) >= 0; };
      var avgOf = {};
      C.forEach(function(c){ (c.funds||[]).forEach(function(f){ avgOf[f.code] = f.flow20avg; }); });
      (ST.codes||[]).forEach(function(x){ if (avgOf[x.code]===undefined) avgOf[x.code] = x.flow20avg; });
      var body = rows.map(function(r){
        var w = Math.max(3, Math.round(Math.abs(r.flow)/maxAbs*100));
        var bar = '<span class="fbar" style="width:'+w+'%;max-width:110px;background:'+
          (r.flow>=0?'rgba(200,50,43,.75)':'rgba(31,138,95,.75)')+'"></span>';
        var av = avgOf[r.code];
        return '<tr class="'+(isSt(r.code)?'strow':'')+'"><td>'+r.name+
          '<span style="color:#9aa4ae;font-size:10.5px"> '+r.code.replace(/^sh|^sz/,'')+
          '</span> <span class="tag" style="font-size:9.5px">'+catOf[r.code]+'</span>'+
          (isSt(r.code)?' <span class="tag st" style="font-size:9.5px">国家队</span>':'')+'</td>'+
          '<td>'+r.px.toFixed(3)+'</td><td class="'+cls(r.pct)+'">'+sgn(r.pct,2)+'%</td>'+
          '<td>'+n(r.amt,2)+'</td><td class="'+cls(r.flow)+'"><b>'+sgn(r.flow,2)+'</b> '+bar+'</td>'+
          '<td class="'+(av!==undefined?cls(av):'')+'">'+(av!==undefined?sgn(av,1):'—')+'</td></tr>';
      }).join('');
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

    /* --- 绘图：分时 / 近 20 日柱状 --- */
    function drawMinute(){
      var series = [
        {name:'今日实时 · 国家队', type:'line', data:TODAY, showSymbol:false, smooth:0.15, z:5,
          lineStyle:{color:STC, width:2.6},
          areaStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[
            {offset:0,color:'rgba(107,79,179,.22)'},{offset:1,color:'rgba(107,79,179,.01)'}])},
          markLine:{silent:true, symbol:'none', label:{show:false},
            lineStyle:{color:'#cfd6de', width:1}, data:[{yAxis:0}]}},
        {name:'20 日均值 · 国家队', type:'line', data:AVG20, showSymbol:false, smooth:0.15, z:4,
          lineStyle:{color:GOLD, width:2, type:'dashed'}}
      ];
      iChart.setOption({
        grid:{left:62,right:24,top:44,bottom:40},
        legend:{data:['今日实时 · 国家队','20 日均值 · 国家队'], left:0, top:0,
          icon:'roundRect', itemWidth:10, itemHeight:9, itemGap:16, textStyle:{color:INK3,fontSize:10.5}},
        tooltip:{trigger:'axis', backgroundColor:'rgba(255,255,255,.98)', borderColor:'#e3e6ea',
          borderWidth:1, padding:[10,12], textStyle:{color:INK,fontSize:11.5},
          extraCssText:'box-shadow:0 8px 24px rgba(16,20,24,.10);border-radius:10px;',
          axisPointer:{type:'line', lineStyle:{color:'#c9d2dc', type:'dashed'}},
          formatter:function(ps){
            var i0 = ps[0].dataIndex;
            var out = '<b>' + AXIS[i0] + '</b>';
            ps.forEach(function(p){
              if (p.value === null || p.value === undefined) return;
              var col = p.seriesIndex === 0 ? STC : GOLD;
              out += '<br><span style="display:inline-block;width:7px;height:7px;border-radius:2px;background:'+col+'"></span> '+
                p.seriesName + ' <b>' + sgn(p.value,2) + '</b> 亿';
            });
            if (TODAY && AVG20 && TODAY[i0]!=null && AVG20[i0]!=null)
              out += '<br>差值 <b>' + sgn(TODAY[i0]-AVG20[i0],2) + '</b> 亿';
            return out;
          }},
        xAxis:Object.assign({}, AX, {type:'category', data:AXIS, boundaryGap:false,
          axisLabel:{color:'#8b949e', fontSize:10, interval:23, margin:10, hideOverlap:true},
          axisTick:{show:false}, axisLine:{lineStyle:{color:'#e6eaee'}}}),
        yAxis:Object.assign({}, AX, {type:'value', name:'累计净流入（亿元）', scale:true,
          min:function(v){ var lo=Math.min(0, v.min); return Math.floor(lo*1.12); },
          max:function(v){ var hi=Math.max(0, v.max); return Math.ceil(hi*1.12); },
          nameTextStyle:{color:'#9aa3ad',fontSize:10,padding:[0,0,0,30]},
          axisLabel:{color:'#8b949e',fontSize:10, formatter:function(v){return Math.abs(v)>=1000?(v/1000).toFixed(1)+'k':v;}},
          splitLine:{lineStyle:{color:'#f2f4f7'}}}),
        series:series
      }, true);
    }
    function drawDaily(){
      var B = I.bars || {dates:[],total:[],st:[],other:[],ma20:[]};
      var dates = B.dates.slice(), tot = B.total.slice(), stv = B.st.slice(),
          oth = B.other.slice(), ma = B.ma20.slice();
      var md = dates.map(function(d){ return d.slice(5).replace('-','/'); });
      function vgrad(c1,c2){ return new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:c1},{offset:1,color:c2}]); }
      iChart.setOption({
        grid:{left:56,right:26,top:46,bottom:44},
        legend:{data:['国家队载体','其余指数 ETF','20 日均线'], left:0, top:0,
          icon:'roundRect', itemWidth:9, itemHeight:9, itemGap:16, textStyle:{color:INK3,fontSize:10.5}},
        tooltip:{trigger:'axis', axisPointer:{type:'shadow',shadowStyle:{color:'rgba(91,63,168,.05)'}},
          backgroundColor:'rgba(255,255,255,.98)', borderColor:'#e3e6ea', borderWidth:1,
          padding:[10,12], textStyle:{color:INK,fontSize:11.5},
          extraCssText:'box-shadow:0 8px 24px rgba(16,20,24,.10);border-radius:10px;',
          formatter:function(ps){
            var i0 = ps[0].dataIndex, out = '<b>'+dates[i0]+'</b>';
            out += '<br><span style="display:inline-block;width:7px;height:7px;border-radius:2px;background:'+STC+'"></span> 国家队载体 '+sgn(stv[i0],1)+' 亿';
            out += '<br><span style="display:inline-block;width:7px;height:7px;border-radius:2px;background:#b9c5d3"></span> 其余指数 ETF '+sgn(oth[i0],1)+' 亿';
            out += '<br><b>合计 '+sgn(tot[i0],1)+' 亿</b>';
            out += '<br><span style="display:inline-block;width:12px;height:2px;background:'+GOLD+';vertical-align:middle"></span> 20 日均线 '+sgn(ma[i0],1)+' 亿';
            return out;
          }},
        xAxis:Object.assign({}, AX, {type:'category', data:md,
          axisLabel:{color:'#8b949e',fontSize:10,interval:1,rotate:md.length>16?40:0,margin:10,hideOverlap:true}}),
        yAxis:Object.assign({}, AX, {type:'value',
          axisLabel:{color:'#8b949e',fontSize:10,formatter:function(v){return v>=1000?(v/1000).toFixed(1)+'k':v;}},
          splitLine:{lineStyle:{color:'#f2f4f7'}}}),
        series:[
          {name:'国家队载体',type:'bar',stack:'flow',barWidth:'52%',itemStyle:{color:'#6a4fb3'},
            data:stv.map(function(v){return {value:v,itemStyle:{color:vgrad('#8b6fd6','#5b3fa8')}};})},
          {name:'其余指数 ETF',type:'bar',stack:'flow',itemStyle:{color:'#bcc8d6'},
            data:oth.map(function(v){return {value:v,itemStyle:{color:vgrad('#d3dce6','#b6c3d2'),
              borderRadius:v>=0?[4,4,0,0]:[0,0,4,4]}};})},
          {name:'20 日均线',type:'line',symbol:'circle',symbolSize:5,data:ma,z:6,smooth:false,
            lineStyle:{color:GOLD,width:2},itemStyle:{color:'#fff',borderColor:GOLD,borderWidth:2},
            markLine:{silent:true,symbol:'none',label:{show:false},lineStyle:{color:'#cfd6de',width:1},data:[{yAxis:0}]}}
        ]
      }, true);
    }
    function draw(){ if (VIEW === 'minute') drawMinute(); else drawDaily(); }

    /* --- 初始化 --- */
    if ($('iN')) $('iN').textContent = codes.length;
    if ($('iSTN')) $('iSTN').textContent = ST_CODES.length;
    if ($('iSTN2')) $('iSTN2').textContent = ST_CODES.length;
    if ($('iFold')) $('iFold').textContent = '展开 ' + codes.length + ' 只成分 ETF 的流入明细 ▾';
    if ($('iView')) $('iView').querySelectorAll('button').forEach(function(b){
      b.addEventListener('click', function(){
        VIEW = b.getAttribute('data-v');
        $('iView').querySelectorAll('button').forEach(function(x){ x.classList.toggle('on', x===b); });
        var t = $('iChartTitle');
        if (t) t.textContent = VIEW==='minute'
          ? '国家队载体 · 今日分时累计净流入 vs 20 日均值'
          : '近 20 日每日净流入 · 国家队拆分';
        draw();
      });
    });
    btn.addEventListener('click', function(){
      btn.disabled = true; stat.innerHTML = '刷新中…';
      fetchQuotes(); fetchMinute();
      setTimeout(function(){ btn.disabled=false; }, 1500);
    });
    if ($('iFold')) $('iFold').addEventListener('click', function(){
      var d = $('iDetail'); d.classList.toggle('open');
      this.textContent = d.classList.contains('open') ? '收起明细 ▴' : '展开 ' + codes.length + ' 只成分 ETF 的流入明细 ▾';
      if (d.classList.contains('open')) setTimeout(function(){charts.forEach(function(c){c.resize();});}, 50);
    });
    drawMinute();
    if (!MIN){ statMinute = '20 日分时均值数据缺失，仅显示今日实时曲线'; updateStat(''); }
    timer = setInterval(function(){ fetchQuotes(); fetchMinute(); }, 60000);
    fetchQuotes(); fetchMinute();
  }
  /* ---------- resize ---------- */
  window.addEventListener('resize', function(){ charts.forEach(function(c){ c.resize(); }); });
  setTimeout(function(){ charts.forEach(function(c){ c.resize(); }); }, 300);
})();
