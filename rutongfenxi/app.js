/* 港股通入通分析 - 交互逻辑 */
(function(){
  const D = window.RT_DATA;
  const $ = id => document.getElementById(id);
  if(!D){ console.error('data not loaded'); return; }

  /* 行情数据懒加载：kline.js 约 10MB，首次查询时加载 */
  let KL=null, klLoading=false, klCbs=[];
  function ensureKL(cb){
    if(window.RT_KLINE){ KL=window.RT_KLINE; cb(); return; }
    klCbs.push(cb);
    if(klLoading) return;
    klLoading=true;
    const sc=document.createElement('script');
    sc.src='./kline.js?v=5y';
    sc.onload=()=>{ KL=window.RT_KLINE; klLoading=false; const q=klCbs; klCbs=[]; q.forEach(f=>{try{f()}catch(e){console.error(e)}}); };
    sc.onerror=()=>{ klLoading=false; klCbs=[]; $('skOut').innerHTML='<div class="empty">行情数据加载失败，请检查网络后刷新重试。</div>'; };
    document.head.appendChild(sc);
  }

  const UP='#c8322b', DOWN='#1f8a5f', BLUE='#2b5f8a', PURPLE='#5b4a8a', GOLD='#a9812f';
  const fmt=(v,d=1)=> (v==null||isNaN(v))?'—':Number(v).toFixed(d);

  /* ---------- KPI ---------- */
  function renderKPI(){
    $('asof').textContent = D.asof;
    const t=D.threshold, k=D.kpi;
    const cards=[
      {k:'纳入门槛（规则 / 实际）',v:`${t.entry_rule} / ${t.entry_dyn}亿`,s:'港元 · 12月均市值',c:''},
      {k:'剔除门槛（规则 / 实际）',v:`${t.exit_rule} / ${t.exit_dyn}亿`,s:'港元 · 缓冲机制',c:''},
      {k:'市值达标候选',v:k.n_entry,s:'12月均市值≥93亿',c:'hl'},
      {k:'市值接近候选',v:k.n_near,s:'50-93亿 · 需观察',c:''},
      {k:'IPO入通前 / 后',v:`${k.ipo_pre>0?'+':''}${k.ipo_pre}% / ${k.ipo_post}%`,s:`前30日 / 后60日 · ${k.ipo_n}只`,c:'gn'},
      {k:'剔除后60日',v:`${k.exit_post>0?'+':''}${k.exit_post}%`,s:'平均涨跌幅',c:'gn'},
    ];
    $('kpis').innerHTML = cards.map(c=>`<div class="kpi ${c.c}"><div class="k">${c.k}</div><div class="v">${c.v}</div><div class="s">${c.s}</div></div>`).join('');
    $('keyFind').innerHTML = `<b>关键发现：</b>① 规则下限纳入50亿/调出40亿，但实际门槛随恒生综指95%覆盖率浮动至约<b class="up">93亿/62亿</b>；A+H股不受40亿调出限制，W股首次纳入需183日日均≥200亿+成交≥60亿。② 2024年8月新规将市值计算改为「每日市值均值」，堵住月末突击。③ IPO新股入通前30日平均<b class="up">+${k.ipo_pre}%</b>（炒预期），入通后60日平均<b class="down">${k.ipo_post}%</b>，<b>${k.ipo_n}只样本全部下跌</b>（利好兑现）。④ 剔除后60日平均<b class="down">${k.exit_post}%</b>，被动资金撤离效应显著。`;
  }

  /* ---------- 散点图: 纳入候选 ---------- */
  function chartEntry(){
    const el=$('chartEntry'); const chart=echarts.init(el);
    const cats={'达标':'达标(≥93亿)','接近':'接近(50-93亿)','W股':'W股限制','市值不足':'市值不足'};
    const color={'达标':UP,'接近':'#e8833a','W股':PURPLE,'市值不足':'#9aa2aa'};
    const groups={};
    D.entry.forEach(r=>{
      let g='达标';
      if(r.flag.indexOf('W股')>=0) g='W股';
      else if(r.flag.indexOf('接近')>=0) g='接近';
      (groups[g]=groups[g]||[]).push(r);
    });
    const series=Object.keys(groups).map(g=>({
      name:cats[g],type:'scatter',
      data:groups[g].map(r=>[r.avg,r.amt,r.name,r.code]),
      symbolSize:v=>Math.max(8,Math.min(22,Math.log10(v[0]+1)*6)),
      itemStyle:{color:color[g],opacity:.82,borderColor:'#fff',borderWidth:.5},
      emphasis:{focus:'series',scale:1.3,label:{show:true,formatter:p=>p.data[2],position:'top',fontSize:10,fontWeight:'bold',color:'#101418'}},
      animationDelay:idx=>idx*8,
      animationEasing:'elasticOut'
    }));
    chart.setOption({
      tooltip:{trigger:'item',formatter:p=>`<b>${p.data[2]} (${p.data[3]})</b><br>12月均市值: ${fmt(p.data[0])}亿<br>成交额: ${fmt(p.data[1],3)}亿`},
      legend:{top:0,textStyle:{fontSize:10,color:'#6b7580'}},
      grid:{left:52,right:14,top:30,bottom:34},
      xAxis:{type:'log',name:'市值(亿)',nameLocation:'middle',nameGap:22,min:20,max:250,
        axisLabel:{fontSize:9,color:'#6b7580',formatter:v=>v},splitLine:{lineStyle:{color:'#eef1f4'}},axisLine:{lineStyle:{color:'#e3e6ea'}}},
      yAxis:{type:'log',name:'成交额(亿)',min:.0005,max:2,axisLabel:{fontSize:9,color:'#6b7580',formatter:v=>v},splitLine:{lineStyle:{color:'#eef1f4'}}},
      series,
      animation:true,animationDuration:900,animationEasing:'cubicOut'
    });
    // 门槛线
    chart.setOption({series:series.concat([
      {type:'line',data:[[93,.0005],[93,2]],symbol:'none',lineStyle:{color:UP,type:'dashed',width:1},silent:true,tooltip:{show:false}},
      {type:'line',data:[[50,.0005],[50,2]],symbol:'none',lineStyle:{color:'#e8833a',type:'dashed',width:1},silent:true,tooltip:{show:false}}
    ])});
    window.addEventListener('resize',()=>chart.resize());
  }

  /* ---------- 剔除候选图 ---------- */
  function chartExit(){
    const el=$('chartExit'); const chart=echarts.init(el);
    const hi=D.exit.filter(r=>r.risk.indexOf('高')>=0), mid=D.exit.filter(r=>r.risk.indexOf('中')>=0);
    chart.setOption({
      tooltip:{trigger:'item',formatter:p=>`<b>${p.data[2]}</b><br>12月均市值: ${fmt(p.data[0])}亿<br>${p.data[1]}`},
      legend:{top:0,textStyle:{fontSize:10,color:'#6b7580'}},
      grid:{left:100,right:16,top:30,bottom:34},
      xAxis:{type:'value',name:'市值(亿)',min:30,max:70,nameLocation:'middle',nameGap:22,axisLabel:{fontSize:9,color:'#6b7580'},splitLine:{lineStyle:{color:'#eef1f4'}}},
      yAxis:{type:'category',data:[],axisLabel:{fontSize:9,color:'#6b7580'}},
      series:[
        {name:'高风险(<40亿)',type:'scatter',data:hi.map(r=>[r.avg,'高风险',r.name]),symbolSize:14,itemStyle:{color:UP}},
        {name:'中风险(40-62亿)',type:'scatter',data:mid.map(r=>[r.avg,'中风险',r.name]),symbolSize:10,itemStyle:{color:'#e8833a',opacity:.8}}
      ]
    });
    // 用自定义y分布: 改为散点在x轴抖动
    const all=D.exit.slice().sort((a,b)=>a.avg-b.avg);
    const data=all.map((r,i)=>[r.avg, i%2===0?1:2, r.name, r.risk]);
    chart.setOption({
      yAxis:{type:'value',min:0,max:3,show:false},
      series:[
        {name:'高风险(<40亿)',type:'scatter',symbolSize:13,itemStyle:{color:UP},data:all.filter(r=>r.risk.indexOf('高')>=0).map((r,i)=>[r.avg,1,r.name])},
        {name:'中风险(40-62亿)',type:'scatter',symbolSize:9,itemStyle:{color:'#e8833a',opacity:.8},data:all.filter(r=>r.risk.indexOf('中')>=0).map((r,i)=>[r.avg,2,r.name])},
        {type:'line',data:[[40,0],[40,3]],symbol:'none',lineStyle:{color:UP,type:'dashed',width:1},silent:true,tooltip:{show:false}},
        {type:'line',data:[[62,0],[62,3]],symbol:'none',lineStyle:{color:'#e8833a',type:'dashed',width:1},silent:true,tooltip:{show:false}}
      ]
    });
    window.addEventListener('resize',()=>chart.resize());
  }

  /* ---------- 表格 ---------- */
  function renderTables(){
    // 纳入
    let h='<table><thead><tr><th>代码</th><th>名称</th><th>12月均市值</th><th>当前市值</th><th>成交额</th><th>判定</th></tr></thead><tbody>';
    D.entry.sort((a,b)=>b.avg-a.avg).forEach(r=>{
      const cls=r.flag.indexOf('达标')>=0?'t-red':'t-org';
      h+=`<tr><td class="num">${r.code}</td><td class="nm">${r.name}</td><td class="num">${fmt(r.avg)}亿</td><td class="num">${fmt(r.cur)}亿</td><td class="num">${fmt(r.amt,3)}亿</td><td><span class="tag ${cls}">${r.flag}</span></td></tr>`;
    });
    $('tblEntry').innerHTML=h+'</tbody></table>';
    // 剔除
    h='<table><thead><tr><th>代码</th><th>名称</th><th>A+H</th><th>12月均市值</th><th>当前市值</th><th>风险</th></tr></thead><tbody>';
    D.exit.sort((a,b)=>a.avg-b.avg).forEach(r=>{
      const cls=r.risk.indexOf('高')>=0?'t-red':'t-org';
      h+=`<tr><td class="num">${r.code}</td><td class="nm">${r.name}</td><td>${r.ah?'是':'—'}</td><td class="num">${fmt(r.avg)}亿</td><td class="num">${fmt(r.cur)}亿</td><td><span class="tag ${cls}">${r.risk}</span></td></tr>`;
    });
    $('tblExit').innerHTML=h+'</tbody></table>';
    // 时间线
    h='<table><thead><tr><th>生效日</th><th>类型</th><th>调入</th><th>调出</th><th>说明</th></tr></thead><tbody>';
    D.timeline.forEach(t=>{
      let inc=(t['纳入']||[]).slice(0,5).join('、')||'—';
      let exc=(t['剔除']||[]).slice(0,5).join('、')||'—';
      if(t['纳入数']> (t['纳入']||[]).length) inc+=` 等${t['纳入数']}只`;
      if(t['剔除数']> (t['剔除']||[]).length) exc+=` 等${t['剔除数']}只`;
      const cls=(t['类型'].indexOf('检讨')>=0||t['类型'].indexOf('定期')>=0)?'t-grn':'t-blu';
      h+=`<tr><td class="num">${t['生效日']}</td><td><span class="tag ${cls}">${t['类型']}</span></td><td class="up">${inc}</td><td class="down">${exc}</td><td style="color:#888;font-size:11px">${t['备注']||''}</td></tr>`;
    });
    $('tblTimeline').innerHTML=h+'</tbody></table>';
  }

  /* ---------- 展望 ---------- */
  function renderForecast(){
    const names=D.entry.filter(r=>r.flag.indexOf('达标')>=0).slice(0,8).map(r=>r.name).join('、');
    const near=D.entry.filter(r=>r.flag.indexOf('接近')>=0).slice(0,8).map(r=>r.name).join('、');
    $('forecastBox').innerHTML=`
      <h3>关键调整窗口</h3>
      <ul>
        <li><b>2027年3月9日前后</b>（数据截止 2026-12-31，2027年2月下旬公布）：重点关注当前市值达标且流动性改善的候选。</li>
        <li><b>2027年6月8日前后</b>（数据截止 2027-03-31，5月下旬公布）：结合一季度市值与新股表现。</li>
        <li><b>快速纳入</b>：大型新股上市首日市值排名前10%者，上市后第10个交易日即可纳入指数；A+H股稳价期后+A股上市满10日自动调入。</li>
      </ul>
      <h3>重点候选跟踪</h3>
      <ul>
        <li>🟢 <b>市值达标（高确定性，仍须满足恒生综指成份股+流动性）</b>：${names}</li>
        <li>🟡 <b>市值接近（额外标注）</b>：${near} —— 若股价上涨或成交放大有望达标</li>
        <li>🟣 <b>W股</b>：需183日日均≥200亿+成交≥60亿，当前候选暂不满足</li>
      </ul>
      <div class="callout" style="margin-top:12px"><b>提示：</b>市值为必要条件非充分条件，实际入通需同时满足恒生综指成份股身份（95%覆盖率+流动性测试）及交易所特殊情形排除条款。</div>`;
  }

  /* ---------- 个股查询 ---------- */
  let curEvents=[], curChart=null, selTypes=new Set();
  function resolveCode(q){
    q=q.trim();
    if(/^\d{5}$/.test(q)) return q;
    // 数字不足5位补零
    if(/^\d{1,4}$/.test(q)) return q.padStart(5,'0');
    // 名称搜索
    for(const [c,n] of Object.entries(D.names)){
      if(n===q) return c;
    }
    return null;
  }
  function suggest(q){
    q=q.trim().toLowerCase();
    const box=$('skSuggest');
    if(!q){box.classList.remove('on');return;}
    let opts=[];
    // 代码匹配
    for(const c of D.klineCodes){
      const n=D.names[c]||'';
      if(c.indexOf(q)>=0 || n.toLowerCase().indexOf(q)>=0){
        opts.push({c,n});
        if(opts.length>=12) break;
      }
    }
    if(!opts.length){box.classList.remove('on');return;}
    box.innerHTML=opts.map(o=>`<div class="opt" data-code="${o.c}"><span>${o.n||'—'}</span><span class="c">${o.c}</span></div>`).join('');
    box.classList.add('on');
    box.querySelectorAll('.opt').forEach(el=>{
      el.onclick=()=>{ $('skInput').value=el.dataset.code; box.classList.remove('on'); doLookup(); };
    });
  }
  $('skInput').addEventListener('input',e=>suggest(e.target.value));
  $('skInput').addEventListener('keydown',e=>{if(e.key==='Enter')doLookup();});
  $('skBtn').onclick=doLookup;
  document.querySelectorAll('.chip[data-sk]').forEach(b=>b.onclick=()=>{ $('skInput').value=b.dataset.sk; doLookup(); });
  document.addEventListener('click',e=>{ if(!e.target.closest('.sk-field')) $('skSuggest').classList.remove('on'); });

  function doLookup(){
    const code=resolveCode($('skInput').value);
    const out=$('skOut');
    if(!code || !(D.klineCodes||[]).includes(code)){
      out.innerHTML='<div class="empty">未找到该代码的行情数据，请尝试其他代码或名称。</div>';
      $('evFilter').style.display='none';
      return;
    }
    if(!window.RT_KLINE){
      out.innerHTML='<div class="empty">正在加载 '+(D.klineCodes.length)+' 只个股 5 年行情数据（约 10MB），首次加载约需数秒…</div>';
      ensureKL(doLookup);
      return;
    }
    KL=window.RT_KLINE;
    curEvents=(D.events[code]||[]).slice();
    const name=D.names[code]||code;
    // 事件筛选器
    if(curEvents.length){
      selTypes=new Set(curEvents.map(e=>e.type));
      const types=[...new Set(curEvents.map(e=>e.type))];
      if(types.length>1){
        $('evFilter').style.display='flex';
        $('evFilter').innerHTML='<span style="color:#888;font-size:12px">事件类型：</span>'+types.map(t=>`<label class="on" data-type="${t}"><input type="checkbox" checked style="display:none">${t==='纳入'?'⬆ 入通':'⬇ 剔除'} (${curEvents.filter(e=>e.type===t).length})</label>`).join('');
        $('evFilter').querySelectorAll('label').forEach(l=>{
          l.onclick=()=>{
            const t=l.dataset.type;
            if(selTypes.has(t)){selTypes.delete(t);l.classList.remove('on');}
            else{selTypes.add(t);l.classList.add('on');}
            if(selTypes.size===0){selTypes.add(t);l.classList.add('on');}
            drawStock(code,name);
          };
        });
      }else{
        $('evFilter').style.display='none';
      }
    }else{
      $('evFilter').style.display='none';
    }
    drawStock(code,name);
  }

  function drawStock(code,name){
    const kl=KL[code];
    const evs=curEvents.filter(e=>selTypes.has(e.type));
    const dates=kl.map(r=>r[0]);
    const closes=kl.map(r=>+r[1]);
    const vols=kl.map(r=>+r[2]);
    // 颜色: 红涨绿跌
    const colors=closes.map((c,i)=> i===0 ? (c>=closes[0]?UP:DOWN) : (c>=closes[i-1]?UP:DOWN));
    const volData=vols.map((v,i)=>({value:v,itemStyle:{color:colors[i]}}));
    // 事件日吸附到最近的数据点（早期为周线）
    const snapDate=ds=>{
      if(dates.indexOf(ds)>=0) return ds;
      let best=dates[0], bd=Infinity;
      const t0=new Date(ds).getTime();
      for(const d of dates){ const diff=Math.abs(new Date(d).getTime()-t0); if(diff<bd){bd=diff;best=d;} }
      return best;
    };
    // markLine事件日
    const markLines=evs.map(e=>({
      xAxis:snapDate(e.date),
      lineStyle:{color:e.type==='纳入'?UP:DOWN,type:'dashed',width:1.5},
      label:{formatter:`${e.type==='纳入'?'⬆入通':'⬇剔除'}\n${e.date.slice(0,7)}`,fontSize:10,fontWeight:'bold',color:e.type==='纳入'?UP:DOWN,position:'insideEndTop',backgroundColor:'rgba(255,255,255,.85)',padding:[3,5],borderRadius:3}
    }));
    // 事件点在价格线上的标记
    const evtPoints=evs.map(e=>{
      let idx=dates.indexOf(e.date);
      if(idx<0){ // 找最近交易日
        for(let i=0;i<dates.length;i++){if(dates[i]>=e.date){idx=i;break;}}
      }
      return idx>=0?{coord:[idx,closes[idx]],value:e.type==='纳入'?'入':'出',itemStyle:{color:e.type==='纳入'?UP:DOWN}}:null;
    }).filter(Boolean);
    const out=$('skOut');
    const meta=`<div class="stock-meta"><span><b>${name}</b> (${code})</span><span>数据区间 <b>${dates[0]}</b> ~ <b>${dates[dates.length-1]}</b></span><span>共 <b>${kl.length}</b> 个数据点（近一年日线 / 更早周线）</span><span>事件 <b>${evs.length}</b> 个</span></div>`;
    out.innerHTML=meta+'<div id="stockChart" class="stock-chart"></div>';
    if(curChart){curChart.dispose();curChart=null;}
    curChart=echarts.init($('stockChart'));
    const opt={
      animation:true,
      tooltip:{trigger:'axis',axisPointer:{type:'cross'},confine:true,formatter:p=>{
        const d=p[0].axisValue;
        let h=`<b>${d}</b><br>`;
        p.forEach(pi=>{ if(pi.seriesType==='scatter')return; h+=`${pi.marker}${pi.seriesName}: ${pi.value!=null?Number(pi.value).toLocaleString():''}<br>`; });
        return h;
      }},
      legend:{data:['收盘价','成交量'],top:0,textStyle:{fontSize:11,color:'#6b7580'}},
      grid:[{left:56,right:18,top:28,height:'54%'},{left:56,right:18,top:'72%',height:'18%'}],
      xAxis:[
        {type:'category',data:dates,gridIndex:0,axisLabel:{show:false},axisLine:{lineStyle:{color:'#e3e6ea'}}},
        {type:'category',data:dates,gridIndex:1,axisLabel:{fontSize:9,color:'#6b7580',formatter:v=>v.slice(0,7)},axisLine:{lineStyle:{color:'#e3e6ea'}}}
      ],
      yAxis:[
        {scale:true,gridIndex:0,axisLabel:{fontSize:9,color:'#6b7580'},splitLine:{lineStyle:{color:'#eef1f4'}}},
        {scale:true,gridIndex:1,axisLabel:{fontSize:9,color:'#6b7580',formatter:v=>(v/1e6).toFixed(0)+'M'},splitLine:{show:false}}
      ],
      dataZoom:[{type:'inside',xAxisIndex:[0,1],start:0,end:100},{type:'slider',xAxisIndex:[0,1],bottom:0,height:16}],
      series:[
        {name:'收盘价',type:'line',data:closes,xAxisIndex:0,yAxisIndex:0,showSymbol:false,smooth:true,
          lineStyle:{color:BLUE,width:1.8},areaStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:'rgba(43,95,138,.22)'},{offset:1,color:'rgba(43,95,138,0)'}])},
          markLine:{silent:true,symbol:'none',data:markLines},
          markPoint:{symbol:'circle',symbolSize:26,data:evtPoints,label:{fontSize:10,color:'#fff',fontWeight:'bold'},tooltip:{show:false}}},
        {name:'成交量',type:'bar',data:volData,xAxisIndex:1,yAxisIndex:1}
      ]
    };
    curChart.setOption(opt);
    setTimeout(()=>curChart.resize(),50);
  }

  /* ---------- tabs ---------- */
  document.querySelectorAll('#screenTabs .tab').forEach(t=>{
    t.onclick=()=>{
      document.querySelectorAll('#screenTabs .tab').forEach(x=>x.classList.remove('on'));
      t.classList.add('on');
      const tab=t.dataset.tab;
      $('tblEntry').style.display=tab==='entry'?'block':'none';
      $('tblExit').style.display=tab==='exit'?'block':'none';
    };
  });

  /* ---------- nav scroll ---------- */
  const secs=[...document.querySelectorAll('section[id], .hero[id]')];
  window.addEventListener('scroll',()=>{
    let cur='core';
    secs.forEach(s=>{ if(window.scrollY+120>=s.offsetTop) cur=s.id; });
    document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('on',a.getAttribute('href')==='#'+cur));
  });

  /* ---------- init ---------- */
  renderKPI();
  chartEntry();
  chartExit();
  renderTables();
  renderForecast();
})();
