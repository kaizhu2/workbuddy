/* 复现 workbuddy/macro 页的日历规则：宏观(中美两星及以上) + 指数调整(调整日/生效日) + 港股通 */
"use strict";
process.env.TZ = "Asia/Shanghai"; // 浏览器端本地时区即北京时间，脚本保持一致
const fs = require("fs");
// TODAY 可由第一个参数覆盖（格式 YYYY-MM-DD），否则取当天北京时间
function todayBJ() {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const g = {}; p.forEach(x => g[x.type] = x.value);
  return g.year + "-" + g.month + "-" + g.day;
}
const TODAY = /^\d{4}-\d{2}-\d{2}$/.test(process.argv[2] || "") ? process.argv[2] : todayBJ();
const OUTFILE = process.argv[3] || "macro_index.json";
const WIN_START = TODAY;
// 未来 150 天窗口，确保覆盖到 2027 Q2 的指数季检
const winEndDate = new Date(TODAY + "T00:00:00"); winEndDate.setDate(winEndDate.getDate() + 150);
const WIN_END = fmt(winEndDate);

function fmt(d){ return d.getFullYear()+"-"+p2c(d.getMonth()+1)+"-"+p2c(d.getDate()); }
function p2c(n){ return (n<10?"0":"")+n; }
function calValid(y,m,d){ return d <= new Date(y,m,0).getDate(); }
function usDST(y,m,d){
  if(m>3&&m<11) return true; if(m<3||m>11) return false;
  const firstSun = 1 + ((7 - new Date(y,m-1,1).getDay())%7);
  return m===3 ? d>=firstSun+7 : d<firstSun;
}
function etToBj(y,m,d,hh,mi){
  const t=new Date(Date.UTC(y,m-1,d,hh,mi));
  t.setUTCHours(t.getUTCHours()+(usDST(y,m,d)?12:13));
  return new Date(t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate(),t.getUTCHours(),t.getUTCMinutes());
}
function usHoliday(y,m,d){
  if((m===1&&d===1)||(m===6&&d===19)||(m===7&&d===4)||(m===11&&d===11)||(m===12&&d===25)) return true;
  const mon=[]; for(let i=1;i<=31;i++) if(calValid(y,m,i)&&new Date(y,m-1,i).getDay()===1) mon.push(i);
  if(m===1&&mon.length>=3&&d===mon[2]) return true;
  if(m===2&&mon.length>=3&&d===mon[2]) return true;
  if(m===5&&mon.length&&d===mon[mon.length-1]) return true;
  if(m===9&&mon.length&&d===mon[0]) return true;
  if(m===10&&mon.length>=2&&d===mon[1]) return true;
  if(m===11){ const ths=[]; for(let i=1;i<=30;i++) if(calValid(y,11,i)&&new Date(y,10,i).getDay()===3) ths.push(i); if(ths.length>=4&&d===ths[3]) return true; }
  return false;
}
function cnHoliday(y,m,d){ return (m===1&&d===1)||(m===5&&d<=5)||(m===10&&d<=7); }
function nextBday(y,m,d,us,cn){
  let dt=new Date(y,m-1,d);
  for(;;){ const wd=dt.getDay(),yy=dt.getFullYear(),mm=dt.getMonth()+1,dd=dt.getDate();
    let ok=wd>=1&&wd<=5; if(ok&&us&&usHoliday(yy,mm,dd)) ok=false; if(ok&&cn&&cnHoliday(yy,mm,dd)) ok=false;
    if(ok) return dt; dt.setDate(dt.getDate()+1); }
}
function nthBday(y,m,n,us){
  let dt=new Date(y,m-1,1),c=0;
  for(;;){ const wd=dt.getDay(),yy=dt.getFullYear(),mm=dt.getMonth()+1,dd=dt.getDate();
    if(wd>=1&&wd<=5&&!(us&&usHoliday(yy,mm,dd))){ c++; if(c===n) return dt; } dt.setDate(dt.getDate()+1); }
}
function lastBday(y,m){ let dt=new Date(y,m,0); while(dt.getDay()===0||dt.getDay()===6) dt.setDate(dt.getDate()-1); return dt; }
function firstWD(y,m,wd){ return 1+((wd-new Date(y,m-1,1).getDay())%7); }
function nthWD(y,m,wd,n){ const d=firstWD(y,m,wd)+(n-1)*7; return calValid(y,m,d)?d:null; }

const EV=[];
function add(dateObj, region, star, title, note, kind){
  const ds=fmt(dateStrToDate(dateObj));
  if(ds<WIN_START||ds>WIN_END) return;
  const time = ("0"+dateObj.getHours()).slice(-2)+":"+("0"+dateObj.getMinutes()).padStart(2,"0");
  EV.push({date:ds, time:(region==="美国"? bjTimeLabel(dateObj):time), region, star, title, note:note||"", kind:kind||"macro"});
}
function dateStrToDate(s){ return new Date(s+"T00:00:00"); }
function bjTimeString(d){
  // 美东换算后的 Date 的本地字段即北京时间墙上时间
  return String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");
}
// 重写 add：time 由调用处传入北京时间字符串
function addEv(y,m,d,hh,mi,region,star,title,note,kind,timeLabel){
  const ds = y+"-"+p2c(m)+"-"+p2c(d);
  if(ds<WIN_START||ds>WIN_END) return;
  const time = timeLabel(timeLabelFromArgs(y,m,d,hh,mi));
  EV.push({date:ds, time:time, region, star, title, note:note||"", kind:kind||"macro"});
}
function dateStr(y,m,d){ return y+"-"+p2c(m)+"-"+p2c(d); }
function dateStrWithTime(y,m,d,hh,mi){ return fmt(new Date(y,m-1,d,hh,mi)); }
// 美东事件转换为北京日期（etToBj 返回本地字段=北京墙上时间）
function et(y,m,d,hh,mi){ const b=etToBj(y,m,d,hh,mi); return [b.getFullYear(),b.getMonth()+1,b.getDate(),b.getHours(),b.getMinutes()]; }
function addET(y,m,d,hh,mi,region,star,title,note,kind){
  const b=etToBj(y,m,d,hh,mi);
  const t=p2c(b.getHours())+":"+p2c(b.getMinutes());
  const ds=fmt(b);
  push(ds,t,region,star,title,note||"",kind||"macro");
}
function push(ds,time,region,star,title,note,kind){
  if(ds<WIN_START||ds>WIN_END) return;
  EV.push({date:ds,time:time||"",region,star,title,note:note||"",kind:kind||"macro"});
}

/* ---------- 指数调整规则（与 macro idxReviewsOfMonth 完全一致） ---------- */
function idxReviewsOfMonth(y,m){
  const out=[];
  const bdOf=(yy,mm,dd,us,cn)=>{ const t=nextBday(yy,mm,dd,us,cn); return [t.getFullYear(),t.getMonth()+1,t.getDate()]; };
  const bdOff=(a,off,us,cn)=>{ const t=new Date(a[0],a[1]-1,a[2]); t.setDate(t.getDate()+off); return bdOf(t.getFullYear(),t.getMonth()+1,t.getDate(),us,cn); };
  if(m===6||m===12){
    const d2=nthWD(y,m,5,2);
    if(d2){ const eff=bdOf(y,m,d2+1,false,true); const adj=bdOff(eff,-14,false,true);
      [["沪深300",3],["中证500",2],["中证1000",2],["上证50",2]].forEach(it=>out.push({
        idx:it[0],region:"中国",cycle:m+"月半年度检讨",star:it[1],adj:adj,eff:eff,
        mech:"中证指数公司于第二个周五收盘后公布样本调整名单，约生效前 2 周",
        effNote:"第二个周五后的下一交易日开盘实施，被动资金尾盘再平衡"}));
    }
  }
  if(m===3||m===6||m===9||m===12){
    const d1=nthWD(y,m,5,1);
    if(d1){ const eff=bdOf(y,m,d1,false,false); const pm=m===1?12:m-1,py=m===1?y-1:y; const pl=lastBday(py,pm); const adj=[pl.getFullYear(),pl.getMonth()+1,pl.getDate()];
      ["恒生指数","恒生科技指数","恒生中国企业指数"].forEach(nm=>out.push({
        idx:nm,region:"港股",cycle:m+"月季度检讨",star:2,adj:adj,eff:eff,
        mech:"恒生指数公司于检讨月前一个月末公告成分股与权重变动",
        effNote:"季月第一个周五收盘后实施，下一交易日反映在指数与被动 ETF"}));
    }
  }
  if(m===3||m===6||m===9||m===12){
    const d3=nthWD(y,m,5,3);
    if(d3){ const adj=bdOff([y,m,d3],-7,true,false);
      [["标普500",3],["纳斯达克100",2]].forEach(it=>out.push({
        idx:it[0],region:"美国",cycle:m+"月季度再平衡",star:it[1],adj:adj,eff:[y,m,d3],
        mech:"S&P DJI / Nasdaq 于生效前约 1 周公告调整名单",
        effNote:"第三个周五（四巫日）收盘后实施，尾盘成交与波动显著放大"}));
    }
  }
  if(m===3||m===6||m===9||m===12){
    const d1=nthWD(y,m,5,1),d3=nthWD(y,m,5,3);
    if(d1&&d3){ const adj=[y,m,d1],eff=[y,m,d3];
      if(m===3||m===9) out.push({idx:"富时罗素 GEIS 全球指数",region:"指数",cycle:m+"月半年度检讨",star:2,adj:adj,eff:eff,
        mech:"富时罗素于检讨月第一个周五公布 GEIS 检讨结果（含新兴市场 / 中国纳入因子，预计）",effNote:"第三个周五收盘后实施，全球被动资金同步调仓"});
      out.push({idx:"富时中国A50指数",region:"指数",cycle:m+"月季度检讨",star:2,adj:adj,eff:eff,
        mech:"富时罗素于检讨月第一个周五公布 A50 成分调整（新加坡 A50 期货标的，预计）",effNote:"第三个周五收盘后实施，A50 期货与相关 ETF 调仓"});
    }
  }
  if(m===2||m===5||m===8||m===11){
    const lb=lastBday(y,m); const eff=[lb.getFullYear(),lb.getMonth()+1,lb.getDate()];
    const a=new Date(eff[0],eff[1]-1,eff[2]); a.setDate(a.getDate()-12); while(a.getDay()!==2) a.setDate(a.getDate()-1);
    const adj=[a.getFullYear(),a.getMonth()+1,a.getDate()];
    ["MSCI 中国指数","MSCI 新兴市场指数","MSCI 全球(ACWI)指数"].forEach(nm=>out.push({
      idx:nm,region:"指数",cycle:m+"月季度检讨",star:2,adj:adj,eff:eff,
      mech:"MSCI 于生效前约两周（月中）公布检讨结果，含纳入剔除与自由流通市值调整（预计）",effNote:"月末最后一个交易日收盘后实施，跟踪资金尾盘集中成交"}));
  }
  return out;
}
function nextBday2(a,us,cn){ const t=new Date(a[0],a[1]-1,a[2]); const x=nextBday(t.getFullYear(),t.getMonth()+1,t.getDate(),us,cn); return [x.getFullYear(),x.getMonth()+1,x.getDate()]; }

function firstWDdate(y,m,wd){ const d=firstWD(y,m,wd); return new Date(y,m-1,d); }

let EV_MACRO=[]; let EV_IDX=[];
function buildYearMonth(y,m){
  const dm=m===1?12:m-1, dmy=m===1?y-1:y;
  // ===== 宏观（中美 star>=2） =====
  // 美国每周：周三EIA、周四初请（star2 例行，但过于频繁且参考页 overflow，保留 star>=2）
  for(let th=1;th<=31;th++){
    if(!calValid(y,m,th)) break;
    const wd=new Date(y,m-1,th).getDay();
    if(wd===3){ addET(y,m,th+(usHoliday(y,m,th)?1:0),10,30,"美国",2,"美国EIA商业原油库存周变化(万桶)","周度例行 · 每周三 10:30 美东 · EIA 官网","macro"); }
    else if(wd===4){ addET(y,m,th+(usHoliday(y,m,th)?1:0),8,30,"美国",2,"美国初请失业金人数(万人)","周度例行 · 每周四 8:30 美东","macro"); }
  }
  let ff=firstWD(y,m,5); if(usHoliday(y,m,ff)) ff+=7;
  // 非农 / 失业率（star3）
  addET(y,m,ff,8,30,"美国",3,"美国"+dm+"月非农就业人数变动(万人)","每月第一个周五 8:30 美东 · 就业报告","macro");
  addET(y,m,ff,8,30,"美国",3,"美国"+dm+"月失业率(%)","与非农同场发布","macro");
  addET(y,m,12,8,30,"美国",3,"美国"+dm+"月CPI同比(%)","预计日期 · 以 BLS 排期为准","macro");
  addET(y,m,12,8,30,"美国",2,"美国"+dm+"月核心CPI同比(%)","预计日期 · 与 CPI 同场","macro");
  addET(y,m,13,8,30,"美国",2,"美国"+dm+"月PPI同比(%)","预计日期 · 通常在 CPI 次日","macro");
  addET(y,m,16,8,30,"美国",2,"美国"+dm+"月零售销售环比(%)","预计日期 · 月中发布","macro");
  addET(y,m,26,8,30,"美国",3,"美国"+dm+"月PCE物价同比(%)","预计日期 · 月末个人收支报告","macro");
  addET(y,m,26,8,30,"美国",2,"美国"+dm+"月核心PCE物价同比(%)","预计日期 · 美联储通胀锚","macro");
  const d1=nthBday(y,m,1,true),d3=nthBday(y,m,3,true);
  // ISM/JOLTS：原页面直接用北京时间 22:00 构造
  push(dateStr(d1.getFullYear(),d1.getMonth()+1,d1.getDate()),"22:00","美国",2,"美国"+dm+"月ISM制造业PMI","第 1 个工作日 10:00 美东","macro");
  push(dateStr(d3.getFullYear(),d3.getMonth()+1,d3.getDate()),"22:00","美国",2,"美国"+dm+"月ISM服务业PMI","第 3 个工作日 10:00 美东","macro");
  push(dateStr(d1.getFullYear(),d1.getMonth()+1,d1.getDate()),"22:00","美国",2,"美国"+dm+"月JOLTS职位空缺(万人)","预计日期 · 领先非农 1-2 个月","macro");
  const mich=firstWD(y,m,5)+7;
  addET(y,m,mich,10,0,"美国",2,"美国"+m+"月密歇根大学消费者信心初值","第 2 个周五 10:00 美东","macro");
  if(m===1||m===4||m===7||m===10){
    const q={1:"四季度",4:"一季度",7:"二季度",10:"三季度"}[m];
    addET(y,m,28,8,30,"美国",3,"美国"+(m===1?y-1:y)+"年"+q+"实际GDP年化季率(初值)(%)","预计日期 · BEA 首轮发布","macro");
  }
  // 中国 star>=2
  const lb=lastBday(y,m);
  push(dateStr(lb.getFullYear(),lb.getMonth()+1,lb.getDate()),"09:30","中国",3,"中国"+m+"月官方制造业PMI","每月最后一个工作日 9:30 · 统计局","macro");
  push(dateStr(lb.getFullYear(),lb.getMonth()+1,lb.getDate()),"09:30","中国",2,"中国"+m+"月非制造业PMI","与制造业 PMI 同场","macro");
  const nb=nextBday(y,m,1,false,true);
  push(dateStr(nb.getFullYear(),nb.getMonth()+1,nb.getDate()),"09:45","中国",2,"中国"+m+"月财新制造业PMI","第 1 个工作日 9:45 · 财新/标普","macro");
  const t7=nextBday(y,m,7,false,true);
  push(dateStr(t7.getFullYear(),t7.getMonth()+1,t7.getDate()),"10:00","中国",2,"中国"+dm+"月出口金额同比(%)","预计日期 · 海关总署","macro");
  const t9=nextBday(y,m,9,false,true);
  push(dateStr(t9.getFullYear(),t9.getMonth()+1,t9.getDate()),"09:30","中国",3,"中国"+dm+"月CPI同比(%)","预计日期 · 统计局","macro");
  push(dateStr(t9.getFullYear(),t9.getMonth()+1,t9.getDate()),"09:30","中国",3,"中国"+dm+"月PPI同比(%)","与 CPI 同场发布","macro");
  const t11=nextBday(y,m,11,false,true);
  push(dateStr(t11.getFullYear(),t11.getMonth()+1,t11.getDate()),"10:00","中国",3,"中国"+dm+"月社会融资规模增量(亿元)","预计日期 · 央行金融统计数据","macro");
  push(dateStr(t11.getFullYear(),t11.getMonth()+1,t11.getDate()),"10:00","中国",2,"中国"+dm+"月M2同比(%)","与社融同场","macro");
  push(dateStr(t11.getFullYear(),t11.getMonth()+1,t11.getDate()),"10:00","中国",2,"中国"+dm+"月新增人民币贷款(亿元)","与社融同场","macro");
  const t15=nextBday(y,m,15,false,true);
  push(dateStr(t15.getFullYear(),t15.getMonth()+1,t15.getDate()),"10:00","中国",2,"中国"+dm+"月工业增加值同比(%)","预计日期 · 统计局经济运行数据","macro");
  push(dateStr(t15.getFullYear(),t15.getMonth()+1,t15.getDate()),"10:00","中国",2,"中国"+dm+"月社会消费品零售同比(%)","与工业增加值同场","macro");
  const lp=nextBday(y,m,20,false,true);
  push(dateStr(lp.getFullYear(),lp.getMonth()+1,lp.getDate()),"09:30","中国",3,"中国"+m+"月LPR报价(1Y/5Y)(%)","每月 20 日（节假日顺延）9:30","macro");
  if(m===1||m===4||m===7||m===10){
    const q={1:"四季度",4:"一季度",7:"二季度",10:"三季度"}[m]; const gy=m===1?y-1:y;
    const tg=nextBday(y,m,17,false,true);
    push(dateStr(tg.getFullYear(),tg.getMonth()+1,tg.getDate()),"10:00","中国",3,"中国"+gy+"年"+q+"GDP同比(%)","预计日期 · 统计局季度发布","macro");
  }
  // ===== 指数调整：调整日(公布名单) + 生效日(实施) =====
  idxReviewsOfMonth(y,m).forEach(r=>{
    const adj=r.adj, eff=r.eff;
    push(dateStr(adj[0],adj[1],adj[2]),"18:00",r.region,2,"【调整日】"+r.idx+" · 公布调整名单",r.mech+"（"+r.cycle+"）","index");
    push(dateStr(eff[0],eff[1],eff[2]),"09:30",r.region,r.star,"【生效日】"+r.idx+" · 调整正式实施",r.effNote+"（"+r.cycle+"）","index");
  });
  // ===== 港股通名单调整（随恒生综合指数季检，与恒指季检同步） =====
  if(m===3||m===6||m===9||m===12){
    const d1=nthWD(y,m,5,1);
    if(d1){ const eff=bdOfLocal(y,m,d1,false,false); const pm=m===1?12:m-1,py=m===1?y-1:y; const pl=lastBday(py,pm);
      push(dateStr(pl.getFullYear(),pl.getMonth()+1,pl.getDate()),"18:00","港股",2,"【调整日】港股通名单 · 随恒生综合指数季检公布",'港股通名单随恒生综合指数季度检讨同步调整（'+m+'月季度检讨），以港交所/恒指公司公告为准',"connect");
      push(dateStr(eff[0],eff[1],eff[2]),"09:30","港股",2,"【生效日】港股通名单 · 调整正式生效",'随恒生综合指数季检生效，南下资金可交易标的同步更新（'+m+'月季度检讨）',"connect");
    }
  }
}
function bdOfLocal(y,m,d,us,cn){ const t=nextBday(y,m,d,us,cn); return [t.getFullYear(),t.getMonth()+1,t.getDate()]; }

const sy=Number(WIN_START.slice(0,4)),sm=Number(WIN_START.slice(5,7));
const ey=Number(WIN_END.slice(0,4)),em=Number(WIN_END.slice(5,7));
for(let y=sy;y<=ey;y++) for(let m=1;m<=12;m++){
  if((y<sy||(y===sy&&m<sm))||(y>ey||(y===ey&&m>em))) continue;
  buildYearMonth(y,m);
}

// FOMC 官方日程
const FOMC=[["2026-01-28",0],["2026-03-18",1],["2026-04-29",0],["2026-06-17",1],["2026-07-29",0],["2026-09-16",1],["2026-10-28",0],["2026-12-09",1],
  ["2027-01-27",0],["2027-03-17",1],["2027-04-28",0],["2027-06-09",1],["2027-07-28",0],["2027-09-15",1],["2027-10-27",0],["2027-11-17",1]];
FOMC.forEach(it=>{
  const p=it[0].split("-").map(Number);
  addET(p[0],p[1],p[2],14,0,"美国",3,"美国FOMC利率决议","官方日程 · 声明 14:00 美东（北京次日凌晨）","macro");
  if(it[1]) addET(p[0],p[1],p[2],14,0,"美国",2,"美国FOMC经济预测摘要(SEP)","与决议同场（季度会议发布点阵图）","macro");
});

// 分离宏观与指数/港股通
const macroEvents=EV.filter(e=>e.kind==="macro");
const indexEvents=EV.filter(e=>e.kind==="index"||e.kind==="connect");
// 去重（同日期同标题）
function dedup(arr){ const s=new Set(),o=[]; arr.forEach(e=>{const k=e.date+"|"+e.title; if(!s.has(k)){s.add(k);o.push(e);}}); return o; }
function nowBJ() {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
  const g = {}; p.forEach(x => g[x.type] = x.value);
  return g.year + "-" + g.month + "-" + g.day + " " + g.hour + ":" + g.minute;
}
const out={
  generated_at:nowBJ(), today:TODAY, window:{start:WIN_START,end:WIN_END},
  macro:dedup(macroEvents).sort((a,b)=>a.date.localeCompare(b.date)||b.star-a.star),
  index:dedup(indexEvents).sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title))
};
fs.writeFileSync(OUTFILE, JSON.stringify(out,null,2));
console.log("macro events:",out.macro.length,"index events:",out.index.length,"window",WIN_START,"->",WIN_END);
console.log("macro sample:",JSON.stringify(out.macro.slice(0,3),null,1));
console.log("index sample:",JSON.stringify(out.index.slice(0,4),null,1));
