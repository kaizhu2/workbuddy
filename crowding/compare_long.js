const fs=require('fs'),vm=require('vm'),eng=require("./crowding_engine.js");
const sb={window:{},console,Math,Date,JSON};sb.globalThis=sb;vm.createContext(sb);
vm.runInContext(fs.readFileSync('history.js','utf8'),sb,{filename:'history.js'});
const H=sb.window.CROWD_HISTORY, dates=H.dates, N=dates.length;
const eligible=H.eligible.filter(i=>H.ret[i]), ret=H.ret;
const WARM=Math.max(250,Math.floor(N*0.2)), SN=10;
function pctS(arr){const sm=eng.smooth(arr,SN),sorted=[],o=new Array(N);for(let t=0;t<N;t++){const v=sm[t];let lo=0,hi=sorted.length;while(lo<hi){const m=(lo+hi)>>1;if(sorted[m]<=v)lo=m+1;else hi=m;}sorted.splice(lo,0,v);o[t]=(lo+1)/sorted.length*100;}return o;}
// 统一口径：多维也用各维度时间平滑+扩张分位后合成（与单维同样的历史基准）
const maps={single:{},multi:{}};
eligible.forEach(ind=>{
  const h=H.ind[ind];
  maps.single[ind]=pctS(h.a.map((v,i)=>v/Math.max(1,H.mkt.a[i])));
  maps.multi[ind]=eng.compositeCrowding({
    ratio:eng.smooth(h.a,SN),turnover:eng.smooth(h.turn,SN),
    momentum:eng.smooth(h.mom,SN),volatility:eng.smooth(h.vol,SN)
  });
});
function stateSeries(p,cfg,states){const st=new Array(N);let s=0;for(let t=0;t<N;t++){let b=cfg.buy,se=cfg.sell;if(states){const q=states[t];if(q==='stressed'){b=Math.max(20,b-10);se=Math.min(90,se+10);}else if(q==='calm'){b=Math.min(80,b+5);se=Math.max(30,se-5);}}if(cfg.dir==='rev'){if(p[t]<=b)s=1;else if(p[t]>=se)s=0;}else{if(p[t]>=b)s=1;else if(p[t]<=se)s=0;}st[t]=s;}return st;}
function marketStates(pct){const avg=new Array(N).fill(0);eligible.forEach(i=>{for(let t=0;t<N;t++)avg[t]+=pct[i][t]/eligible.length;});const ap=eng.pctRankSeries(avg);const dp=new Array(N).fill(0);for(let t=0;t<N;t++)dp[t]=eng.std(eligible.map(i=>pct[i][t]));const dpp=eng.pctRankSeries(dp);return ap.map((v,t)=>v>=70||dpp[t]>=75?'stressed':(v<=35&&dpp[t]<=40?'calm':'normal'));}
function run(pct,cfg,states){const st={};eligible.forEach(i=>st[i]=stateSeries(pct[i],cfg,states));let eq=1,bench=1,peak=1,mdd=0,ts=0,ns=0,ws=0;const eC=new Array(N).fill(NaN),bC=new Array(N).fill(NaN);eC[WARM]=1;bC[WARM]=1;for(let t=WARM;t<N-1;t++){let sw=0;for(const i of eligible){const b=t>WARM?st[i][t-1]:0;sw+=Math.abs(st[i][t]-b);}const turn=sw/(2*eligible.length);ts+=turn;const ch=sw>1e-9;if(ch)ns++;eq*=Math.max(0,1-2*turn*0.001);let rs=0,rb=0;for(const i of eligible){const r=ret[i][t+1]||0,w=st[i][t]/eligible.length;rs+=w*r;rb+=r;}rb/=eligible.length;const pS=eq;eq*=(1+rs);bench*=(1+rb);eC[t+1]=eq;bC[t+1]=bench;if(eq>peak)peak=eq;mdd=Math.min(mdd,eq/peak-1);if(ch&&eq>pS)ws++;}const days=N-1-WARM,rs=[];for(let i=WARM+1;i<N;i++)rs.push(eC[i]/eC[i-1]-1);const mu=eng.mean(rs),sd=eng.std(rs);return{total:eC[N-1]-1,ann:Math.pow(Math.max(eC[N-1],1e-6),252/days)-1,mdd,sharpe:sd>0?mu/sd*Math.sqrt(252):0,win:ns?ws/ns:0,turn:days?ts/(days/252):0,ns};}
const S={th_50_55:{buy:50,sell:55,dir:'rev'},th_35_65:{buy:35,sell:65,dir:'rev'},th_30_70:{buy:30,sell:70,dir:'rev'},th_80_95:{buy:80,sell:95,dir:'rev'}};
console.log(`【长历史公平对比】${N}日 ${dates[0]}~${dates[N-1]} (${(N/252).toFixed(1)}年) ${eligible.length}行业 平滑${SN}日 成本0.1%`);
console.log('口径'.padEnd(9),'策略'.padEnd(9),'收益'.padStart(8),'年化'.padStart(8),'回撤'.padStart(8),'夏普'.padStart(7),'信号'.padStart(5),'换手'.padStart(8));
for(const[n,c]of Object.entries(S))for(const m of ['single','multi','adaptive']){const pct=m==='single'?maps.single:maps.multi;const st=m==='adaptive'?marketStates(pct):null;const r=run(pct,c,st);const f=v=>(v*100).toFixed(1)+'%';console.log(m.padEnd(9),n.padEnd(9),f(r.total).padStart(8),f(r.ann).padStart(8),f(r.mdd).padStart(8),r.sharpe.toFixed(2).padStart(7),String(r.ns).padStart(5),f(r.turn).padStart(8));}
let b=1;for(let t=WARM;t<N;t++)for(const i of eligible)b*=(1+(ret[i][t]||0)/eligible.length);
console.log('基准等权买入持有 收益',((b-1)*100).toFixed(1)+'%');
