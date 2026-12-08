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
      {k:'纳入门槛（规则 / 实算）',v:`${t.entry_rule} / ${t.entry_dyn}亿`,s:'港元 · 12月均市值',c:''},
      {k:'剔除门槛（规则 / 实算）',v:`${t.exit_rule} / ${t.exit_dyn}亿`,s:'港元 · 缓冲机制',c:''},
      {k:'市值达标候选',v:k.n_entry,s:'12月均市值≥'+D.threshold.entry_dyn+'亿',c:'hl'},
      {k:'市值接近候选',v:k.n_near,s:D.threshold.entry_rule+'-'+D.threshold.entry_dyn+'亿 · 需观察',c:''},
      {k:'IPO入通前 / 后',v:`${k.ipo_pre>0?'+':''}${k.ipo_pre}% / ${k.ipo_post}%`,s:`前30日 / 后60日 · ${k.ipo_n}只`,c:'gn'},
      {k:'剔除后60日',v:`${k.exit_post>0?'+':''}${k.exit_post}%`,s:'平均涨跌幅',c:'gn'},
    ];
    $('kpis').innerHTML = cards.map(c=>`<div class="kpi ${c.c}"><div class="k">${c.k}</div><div class="v">${c.v}</div><div class="s">${c.s}</div></div>`).join('');
    $('keyFind').innerHTML = `<b>关键发现：</b>① 规则下限纳入50亿/调出40亿，但按恒生综指累计市值覆盖率边界（新进入94% / 退出96%）以过去12个月日均市值实算的当前门槛约<b class="up">${t.entry_dyn}亿/${t.exit_dyn}亿</b>；A+H股不受40亿调出限制，W股首次纳入需183日日均≥200亿+成交≥60亿。② 2024年8月新规将市值计算改为「每日市值均值」，堵住月末突击。③ IPO新股入通前30日平均<b class="up">+${k.ipo_pre}%</b>（炒预期），入通后60日平均<b class="down">${k.ipo_post}%</b>，<b>${k.ipo_n}只样本全部下跌</b>（利好兑现）。④ 剔除后60日平均<b class="down">${k.exit_post}%</b>，被动资金撤离效应显著。`;
  }

  /* ---------- 散点图: 纳入候选 ---------- */
  function chartEntry(){
    const el=$('chartEntry'); const chart=echarts.init(el);
    const cats={'达标':'达标(≥'+D.threshold.entry_dyn+'亿)','接近':'接近('+D.threshold.entry_rule+'-'+D.threshold.entry_dyn+'亿)','W股':'W股限制','市值不足':'市值不足'};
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
      {type:'line',data:[[D.threshold.entry_dyn,.0005],[D.threshold.entry_dyn,2]],symbol:'none',lineStyle:{color:UP,type:'dashed',width:1},silent:true,tooltip:{show:false}},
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
        {name:'中风险('+D.threshold.exit_rule+'-'+D.threshold.exit_dyn+'亿)',type:'scatter',data:mid.map(r=>[r.avg,'中风险',r.name]),symbolSize:10,itemStyle:{color:'#e8833a',opacity:.8}}
      ]
    });
    // 用自定义y分布: 改为散点在x轴抖动
    const all=D.exit.slice().sort((a,b)=>a.avg-b.avg);
    const data=all.map((r,i)=>[r.avg, i%2===0?1:2, r.name, r.risk]);
    chart.setOption({
      yAxis:{type:'value',min:0,max:3,show:false},
      series:[
        {name:'高风险(<40亿)',type:'scatter',symbolSize:13,itemStyle:{color:UP},data:all.filter(r=>r.risk.indexOf('高')>=0).map((r,i)=>[r.avg,1,r.name])},
        {name:'中风险('+D.threshold.exit_rule+'-'+D.threshold.exit_dyn+'亿)',type:'scatter',symbolSize:9,itemStyle:{color:'#e8833a',opacity:.8},data:all.filter(r=>r.risk.indexOf('中')>=0).map((r,i)=>[r.avg,2,r.name])},
        {type:'line',data:[[40,0],[40,3]],symbol:'none',lineStyle:{color:UP,type:'dashed',width:1},silent:true,tooltip:{show:false}},
        {type:'line',data:[[D.threshold.exit_dyn,0],[D.threshold.exit_dyn,3]],symbol:'none',lineStyle:{color:'#e8833a',type:'dashed',width:1},silent:true,tooltip:{show:false}}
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
  }

  /* ---------- 调整时间表：可展开完整名单 ---------- */
  function renderTimeline(){
    const box=$('timelineList');
    if(!box||!D.timeline) return;
    // 已按生效日倒序（gen_data 保证）
    const nm=D.names||{};
    const chip=(item,cls)=>`<span class="tl-name ${cls}">${item.n||'—'}${item.c?`<span class="cd">${item.c}</span>`:''}</span>`;
    box.innerHTML=D.timeline.map((t,i)=>{
      const cls=t.itype==='定期'?'t-grn':'t-blu';
      const incs=(t.inc||[]), excs=(t.exc||[]);
      const incShort=incs.slice(0,4).map(x=>x.n).join('、')||'—';
      const excShort=excs.slice(0,3).map(x=>x.n).join('、')||'—';
      const incHtml=incs.length?incs.map(x=>chip(x,'inc')).join(''):'<span style="color:#aaa;font-size:11.5px">无</span>';
      const excHtml=excs.length?excs.map(x=>chip(x,'exc')).join(''):'<span style="color:#aaa;font-size:11.5px">无</span>';
      return `<div class="tl-item${i===0?' open':''}">
        <div class="tl-head" data-i="${i}">
          <div class="tl-date">${t.eff}<small>公布 ${t.date}</small></div>
          <div class="tl-type"><span class="tag ${cls}">${t.type}</span></div>
          <div class="tl-summary"><span class="up">▲入 ${incs.length}</span> · <span class="down">▼出 ${excs.length}</span>　${incShort}${excs.length?' / 出:'+excShort:''}</div>
          <div class="tl-toggle"><span class="arw">▶</span> 展开名单</div>
        </div>
        <div class="tl-body">
          <div class="tl-cols">
            <div class="tl-col"><h4>▲ 调入 <span style="color:var(--up)">${incs.length}</span> 只</h4><div class="tl-names">${incHtml}</div></div>
            <div class="tl-col"><h4>▼ 调出 <span style="color:var(--down)">${excs.length}</span> 只</h4><div class="tl-names">${excHtml}</div></div>
          </div>
          ${t.note?`<div class="tl-note">${t.note}</div>`:''}
        </div>
      </div>`;
    }).join('');
    box.querySelectorAll('.tl-head').forEach(hd=>{
      hd.onclick=()=>{
        const item=hd.parentElement;
        item.classList.toggle('open');
        hd.querySelector('.tl-toggle').childNodes[1].textContent=item.classList.contains('open')?' 收起名单':' 展开名单';
      };
    });
  }

  /* ---------- 未来可确定的进通时间表 ---------- */
  function renderFuture(){
    const box=$('futureGrid');
    if(!box||!D.future) return;
    box.innerHTML=D.future.map(f=>{
      if(f.kind==='ah'){
        const rules=(f.rule||[]).map(r=>`<div class="fc-row" style="margin:7px 0"><span class="ah-tag ${r.tag}">${r.t}</span><span style="display:block;margin-top:3px;line-height:1.6">${r.d}</span></div>`).join('');
        const cases=(f.cases||[]).map(x=>`<span class="fc-chip ah">${x.n} <span style="opacity:.6">${x.g}</span></span>`).join('');
        const planned=(f.planned||[]).map(x=>`<span class="fc-chip near">${x.n}</span>`).join('');
        return `<div class="fcard ah-card">
          <div class="fc-date">${f.date}</div>
          <div class="fc-label">${f.label}</div>
          ${rules}
          <div class="fc-row"><b>已落地案例（弃绿鞋·首日入通，7 家）</b></div>
          <div class="fc-cands">${cases}</div>
          <div class="fc-row"><b>拟采用（观察）</b></div>
          <div class="fc-cands">${planned}</div>
          <div class="fc-note">${f.note}</div>
        </div>`;
      }
      const cand=(f.cands||[]).map(x=>`<span class="fc-chip">${x.n} <span style="opacity:.6">${x.avg}亿</span></span>`).join('');
      const near=(f.near||[]).map(x=>`<span class="fc-chip near">${x.n}</span>`).join('');
      return `<div class="fcard">
        <div class="fc-date">${f.date} <span style="font-size:11px;font-weight:400;color:var(--ink3)">生效窗口</span></div>
        <div class="fc-label">${f.label}</div>
        <div class="fc-row"><b>数据截止</b> ${f.dataCut}　<b>公布</b> ${f.announce}</div>
        <div class="fc-row"><b>可能标的 · 市值达标（${(f.cands||[]).length} 只，按12月均市值）</b></div>
        <div class="fc-cands">${cand}</div>
        <div class="fc-row"><b>接近门槛（观察）</b></div>
        <div class="fc-cands">${near}</div>
        <div class="fc-note">${f.note}</div>
      </div>`;
    }).join('')+`<div class="fcard" style="border-left-color:var(--blue)">
        <div class="fc-date" style="color:var(--blue)">随时 · 快速纳入通道</div>
        <div class="fc-label">规则确定、时间不定</div>
        <div class="fc-note" style="border-color:var(--line)">
          <b>大型新股</b>：上市首日市值进入恒生综指前10%，快速纳入指数与港股通。<br>
          <b>A+H 股</b>：H股价格稳定期结束，且对应A股上市满10个交易日 → 自动调入（如牧原股份、大族数控、景旺电子等）。<br>
          <b>主要上市转换</b>：第二上市转主要/双重主要上市，满足条件后快速纳入（如阿里巴巴 2024-09）。<br>
          此类窗口<b>无法提前锁定具体日期</b>，但触发条件由规则明确定义。
        </div>
      </div>`;
  }

  /* ---------- 整体入通/剔除前后走势 ---------- */
  let curveChart=null;
  function renderCurve(key){
    if(!D.curve||!D.curve.series) return;
    const s=D.curve.series[key]||D.curve.series.allin;
    const el=$('curveChart');
    if(!s||!s.curve||!el) return;
    $('curveMeta').innerHTML=`样本 <b>${s.n}</b> 只 · 事件日=0 · 前30日 / 后60日等权重平均累计涨跌幅`+(s.desc?` · <span style="color:var(--purple)">${s.desc}</span>`:'');
    if(curveChart){curveChart.dispose();curveChart=null;}
    curveChart=echarts.init(el);
    const x=D.curve.x;
    const up=key==='exit'?DOWN:UP;
    curveChart.setOption({
      animation:true,
      grid:{left:52,right:18,top:24,bottom:34},
      tooltip:{trigger:'axis',formatter:p=>`第 ${p[0].axisValue} 交易日<br><b>${p[0].value>0?'+':''}${p[0].value}%</b>`},
      xAxis:{type:'category',data:x,axisLabel:{fontSize:9,color:'#6b7580',interval:9,formatter:v=>(v>0?'+':'')+v},axisLine:{lineStyle:{color:'#e3e6ea'}}},
      yAxis:{type:'value',axisLabel:{fontSize:9,color:'#6b7580',formatter:v=>v+'%'},splitLine:{lineStyle:{color:'#eef1f4'}}},
      series:[{
        type:'line',data:s.curve,showSymbol:false,smooth:true,
        lineStyle:{color:up,width:2.2},
        areaStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:key==='exit'?'rgba(31,138,95,.22)':'rgba(200,50,43,.22)'},{offset:1,color:'rgba(255,255,255,0)'}])},
        markLine:{silent:true,symbol:'none',data:[{xAxis:30,lineStyle:{color:'#888',type:'dashed',width:1},label:{formatter:'事件日',fontSize:10,color:'#666',position:'insideEndTop'}}]},
        markPoint:{symbol:'circle',symbolSize:8,data:[
          {coord:[30,s.curve[30]],itemStyle:{color:up},label:{show:false}},
          {coord:[90,s.curve[90]],itemStyle:{color:up},label:{show:true,formatter:`${s.curve[90]}%`,position:'right',fontSize:10,color:up,fontWeight:'bold'}}
        ]}
      }]
    });
    setTimeout(()=>curveChart.resize(),50);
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
    // 事件点在价格线上的标记（与虚线使用相同的吸附逻辑，避免停牌股错位）
    const evtPoints=evs.map(e=>{
      const idx=dates.indexOf(snapDate(e.date));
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

  /* ---------- nav: 仅保留"总览"(返回本页顶部)，无需滚动高亮 ---------- */
  const navHome=document.querySelector('#nav a');
  if(navHome) navHome.addEventListener('click',e=>{e.preventDefault();window.scrollTo({top:0,behavior:'smooth'});});

  /* ---------- 整体走势标签切换 ---------- */
  document.querySelectorAll('#curveTabs .ctab').forEach(b=>{
    b.onclick=()=>{
      document.querySelectorAll('#curveTabs .ctab').forEach(x=>x.classList.remove('on'));
      b.classList.add('on');
      renderCurve(b.dataset.curve);
    };
  });
  window.addEventListener('resize',()=>{if(curveChart)curveChart.resize();});

  /* ---------- init ---------- */
  renderKPI();
  chartEntry();
  chartExit();
  renderTables();
  renderTimeline();
  renderFuture();
  renderCurve('allin');
})();
