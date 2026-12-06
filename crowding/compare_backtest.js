/* Compare backtest performance: single-dim vs multi-dim crowding.
 * Run: node compare_backtest.js
 * Loads data.js + derived.js + history.js in a VM and runs the three modes.
 */
const fs=require('fs'), vm=require('vm');
const eng=require('./crowding_engine.js');

function loadGlobals(){
  const sb={window:{},console,Math,Date,JSON};
  sb.globalThis=sb; vm.createContext(sb);
  for(const f of ['data.js','derived.js','history.js']){
    vm.runInContext(fs.readFileSync(f,'utf8'),sb,{filename:f});
  }
  return sb;
}
const sb=loadGlobals();
const D=sb.window.CROWD_DATA, DV=sb.window.CROWD_DERIVED, H=sb.window.CROWD_HISTORY;
Object.assign(D,DV);
const dates=D.dates, N=dates.length;
const ret=DV.backtest.ret, eligible=DV.backtest.eligible.filter(i=>ret[i]);
const WARM=Math.max(120,Math.floor(N*0.2));
const SMOOTH=10;

// align history to main date axis
const hIdx={}; (H.dates||[]).forEach((dt,i)=>hIdx[dt]=i);
function align(arr){ return dates.map(dt=>{const j=hIdx[dt]; return (j!==undefined&&arr&&arr[j]!==undefined)?arr[j]:0;}); }

function pctSeries(arr){
  const sm=eng.smooth(arr,SMOOTH), sorted=[], out=new Array(N);
  for(let t=0;t<N;t++){
    const v=sm[t]; let lo=0,hi=sorted.length;
    while(lo<hi){const m=(lo+hi)>>1; if(sorted[m]<=v)lo=m+1;else hi=m;}
    sorted.splice(lo,0,v); out[t]=(lo+1)/sorted.length*100;
  }
  return out;
}

// build pct maps for each dim mode
const pctMaps={single:{},multi:{}};
eligible.forEach(ind=>{
  const r=D.ind[ind].a.map((v,i)=> v/Math.max(1,D.mkt.a[i]));
  pctMaps.single[ind]=pctSeries(r);
  const hi=H.ind[ind];
  if(hi){
    const sn=SMOOTH;
    const comp=eng.compositeCrowding({
      ratio:eng.smooth(align(hi.a),sn),turnover:eng.smooth(align(hi.turn),sn),
      momentum:eng.smooth(align(hi.mom),sn),volatility:eng.smooth(align(hi.vol),sn)
    });
    pctMaps.multi[ind]=comp;
  } else pctMaps.multi[ind]=pctMaps.single[ind];
});

function marketStates(pct){
  const avg=new Array(N).fill(0);
  eligible.forEach(ind=>{for(let t=0;t<N;t++)avg[t]+=pct[ind][t]/eligible.length;});
  const ap=eng.pctRankSeries(avg);
  const disp=new Array(N).fill(0);
  for(let t=0;t<N;t++)disp[t]=eng.std(eligible.map(ind=>pct[ind][t]));
  const dp=eng.pctRankSeries(disp);
  return ap.map((v,t)=>v>=70||dp[t]>=75?'stressed':(v<=35&&dp[t]<=40?'calm':'normal'));
}

function stateSeries(p,cfg,states){
  const st=new Array(N); let s=0;
  for(let t=0;t<N;t++){
    let buy=cfg.buy,sell=cfg.sell;
    if(states){const q=states[t];if(q==='stressed'){buy=Math.max(20,buy-10);sell=Math.min(90,sell+10);}else if(q==='calm'){buy=Math.min(80,buy+5);sell=Math.max(30,sell-5);}}
    if(cfg.dir==='rev'){if(p[t]<=buy)s=1;else if(p[t]>=sell)s=0;}
    else{if(p[t]>=buy)s=1;else if(p[t]<=sell)s=0;}
    st[t]=s;
  }
  return st;
}

function run(pct,cfg,states){
  const st={}; eligible.forEach(ind=>st[ind]=stateSeries(pct[ind],cfg,states));
  let eq=1,bench=1,peak=1,mdd=0,turnSum=0,nSig=0,winSig=0;
  const eqC=new Array(N).fill(NaN),bC=new Array(N).fill(NaN);
  eqC[WARM]=1;bC[WARM]=1;
  for(let t=WARM;t<N-1;t++){
    let sw=0;
    for(const ind of eligible){const before=t>WARM?st[ind][t-1]:0;sw+=Math.abs(st[ind][t]-before);}
    const turn=sw/(2*eligible.length); turnSum+=turn;
    const changed=sw>1e-9; if(changed)nSig++;
    eq*=Math.max(0,1-2*turn*0.001);
    let rs=0,rb=0;
    for(const ind of eligible){const r=ret[ind][t+1]||0,w=st[ind][t]/eligible.length;rs+=w*r;rb+=r;}
    rb/=eligible.length;
    const pS=eq; eq*=(1+rs);bench*=(1+rb);
    eqC[t+1]=eq;bC[t+1]=bench;
    if(eq>peak)peak=eq; mdd=Math.min(mdd,eq/peak-1);
    if(changed&&eq>pS)winSig++;
  }
  const days=N-1-WARM, rets=[];
  for(let i=WARM+1;i<N;i++)rets.push(eqC[i]/eqC[i-1]-1);
  const mu=eng.mean(rets),sd=eng.std(rets);
  return {
    total:eqC[N-1]-1,ann:Math.pow(Math.max(eqC[N-1],1e-6),252/days)-1,
    mdd,sharpe:sd>0?mu/sd*Math.sqrt(252):0,
    win:nSig?winSig/nSig:0,turn:days?turnSum/(days/252):0,nSig
  };
}

const STRATS={
  th_50_55:{buy:50,sell:55,dir:'rev'},
  th_35_65:{buy:35,sell:65,dir:'rev'},
  th_30_70:{buy:30,sell:70,dir:'rev'},
  th_80_95:{buy:80,sell:95,dir:'rev'},
};
console.log(`样本: ${N}日 ${dates[0]}~${dates[-1]} | ${eligible.length}行业 | 平滑${SMOOTH}日 | 成本0.1%`);
console.log('模式'.padEnd(10),'策略'.padEnd(9),'收益'.padStart(8),'年化'.padStart(8),'回撤'.padStart(8),'夏普'.padStart(7),'信号'.padStart(5),'换手'.padStart(8));
for(const [name,cfg] of Object.entries(STRATS)){
  for(const mode of ['single','multi','adaptive']){
    const pct=pctMaps[mode==='single'?'single':'multi'];
    const states=mode==='adaptive'?marketStates(pct):null;
    const r=run(pct,cfg,states);
    const f=v=>(v*100).toFixed(1)+'%';
    console.log(mode.padEnd(10),name.padEnd(9),f(r.total).padStart(8),f(r.ann).padStart(8),f(r.mdd).padStart(8),r.sharpe.toFixed(2).padStart(7),String(r.nSig).padStart(5),f(r.turn).padStart(8));
  }
}
// benchmark
let bEq=1;for(let t=WARM;t<N;t++){for(const ind of eligible)bEq*=(1+(ret[ind][t]||0)/eligible.length);}
console.log('基准等权买入持有 收益',(bEq-1)*100+'%');
