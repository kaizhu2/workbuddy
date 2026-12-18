/* ============ 数据层：三市场年报+季报抓取、扩展指标与造假路径评分 ============ */
const API = "https://datacenter.eastmoney.com/securities/api/data/v1/get";

/* ---------- 请求：CORS 优先，失败回退 JSONP ---------- */
let cbSeq = 0;
function jsonp(params) {
  return new Promise((resolve, reject) => {
    const cb = "emcb_" + (++cbSeq) + "_" + Date.now();
    const url = API + "?" + new URLSearchParams({ ...params, callback: cb }).toString();
    const s = document.createElement("script");
    const t = setTimeout(() => { cleanup(); reject(new Error("timeout")); }, 18000);
    function cleanup() { clearTimeout(t); s.remove(); delete window[cb]; }
    window[cb] = (d) => { cleanup(); resolve(d); };
    s.onerror = () => { cleanup(); reject(new Error("script error")); };
    s.src = url;
    document.head.appendChild(s);
  });
}
async function emGet(params) {
  try {
    const url = API + "?" + new URLSearchParams(params).toString();
    const r = await fetch(url, { mode: "cors" });
    if (!r.ok) throw new Error("http " + r.status);
    return await r.json();
  } catch (e) {
    return await jsonp(params);
  }
}

/* ---------- 代码解析 ---------- */
function parseCode(raw) {
  let s = (raw || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!s) return null;
  let m;
  // 显式带市场后缀：港股 1-5 位补齐 5 位（支持 5 / 700 / 00700）
  if ((m = s.match(/^(\d{1,5})\.HK$/))) return { market: "HK", code: m[1].padStart(5, "0") };
  if ((m = s.match(/^HK[:.]?(\d{1,5})$/))) return { market: "HK", code: m[1].padStart(5, "0" ) };
  // A 股 6 位（带或不带交易所前缀）
  if ((m = s.match(/^(\d{6})\.(SH|SZ|BJ)$/))) return { market: "A", code: m[1] };
  if ((m = s.match(/^(SH|SZ|BJ)(\d{6})$/))) return { market: "A", code: m[2] };
  if ((m = s.match(/^(\d{6})$/))) return { market: "A", code: m[1] };
  // 纯数字：6 位=A 股；1-5 位=港股（补齐到 5 位，如 5→00005、700→00700）
  if ((m = s.match(/^(\d{6})$/))) return { market: "A", code: m[1] };
  if ((m = s.match(/^(\d{1,5})$/))) return { market: "HK", code: m[1].padStart(5, "0") };
  // 字母：美股（允许 . 和 -，如 BRK.B）
  if ((m = s.match(/^([A-Z][A-Z.\-]{0,6})$/))) return { market: "US", code: m[1] };
  return null;
}
const aSuffix = (c) => (c[0] === "6" ? "SH" : c[0] === "0" || c[0] === "3" ? "SZ" : "BJ");

/* ---------- 原始行 -> 标准字段 ---------- */
const nz = (x) => (typeof x === "number" && isFinite(x) ? x : (x == null ? null : Number(x) || null));
function mapA(b, i, c) {
  const g = (d, k) => nz(d && d[k]);
  const shortDebt = ["SHORT_LOAN","SHORT_BOND_PAYABLE","NONCURRENT_LIAB_1YEAR","SHORT_FIN_PAYABLE"]
    .reduce((s, k) => s + (g(b, k) || 0), 0);
  const debt = shortDebt + ["LONG_LOAN","BOND_PAYABLE","LEASE_LIAB"]
    .reduce((s, k) => s + (g(b, k) || 0), 0);
  const retained = (g(b,"UNASSIGN_RPOFIT") || 0) + (g(b,"SURPLUS_RESERVE") || 0);
  const hasRetained = (g(b,"UNASSIGN_RPOFIT") != null || g(b,"SURPLUS_RESERVE") != null);
  return {
    ta:g(b,"TOTAL_ASSETS"), ca:g(b,"TOTAL_CURRENT_ASSETS"), cl:g(b,"TOTAL_CURRENT_LIAB"),
    ppe:g(b,"FIXED_ASSET"), cash:g(b,"MONETARYFUNDS"), ar:g(b,"ACCOUNTS_RECE"), inv:g(b,"INVENTORY"),
    ap:g(b,"ACCOUNTS_PAYABLE"), equity:g(b,"TOTAL_EQUITY"), liab:g(b,"TOTAL_LIABILITIES"),
    goodwill:g(b,"GOODWILL"), shares:g(b,"SHARE_CAPITAL"), otherRec:g(b,"TOTAL_OTHER_RECE"),
    contractAsset:g(b,"CONTRACT_ASSET"), contractLiab:g(b,"CONTRACT_LIAB"), prepay:g(b,"PREPAYMENT"),
    cip:g(b,"CIP"), longPrepaid:g(b,"LONG_PREPAID_EXPENSE"),
    bioAsset:(g(b,"PRODUCTIVE_BIOLOGY_ASSET")||0)+(g(b,"CONSUMPTIVE_BIOLOGICAL_ASSET")||0),
    develop:g(b,"DEVELOP_EXPENSE"), debt, shortDebt: shortDebt>0?shortDebt:null, retained: hasRetained?retained:null,
    rev:g(i,"OPERATE_INCOME"), cogs:g(i,"OPERATE_COST"),
    sga:(g(i,"SALE_EXPENSE")||0)+(g(i,"MANAGE_EXPENSE")||0), rd:g(i,"RESEARCH_EXPENSE"),
    ni:g(i,"PARENT_NETPROFIT"), deduct:g(i,"DEDUCT_PARENT_NETPROFIT"), tax:g(i,"INCOME_TAX"),
    pretax:g(i,"TOTAL_PROFIT"), intinc:g(i,"FE_INTEREST_INCOME"), intexp:g(i,"FE_INTEREST_EXPENSE"),
    nonop:g(i,"NONBUSINESS_INCOME"), investInc:g(i,"INVEST_INCOME"),
    assetImp:(g(i,"ASSET_IMPAIRMENT_INCOME")||0)+(g(i,"CREDIT_IMPAIRMENT_INCOME")||0),
    cfo:g(c,"NETCASH_OPERATE"), capex:g(c,"CONSTRUCT_LONG_ASSET"),
    dep:g(c,"FA_IR_DEPR") || g(c,"IR_DEPR"), taxPaid:g(c,"PAY_ALL_TAX"), staffPay:g(c,"PAY_STAFF_CASH"),
    opinion:(typeof (b.OPINION_TYPE||i.OPINION_TYPE)==="string"?(b.OPINION_TYPE||i.OPINION_TYPE):null),
    notice:(typeof (b.NOTICE_DATE||i.NOTICE_DATE)==="string"?(b.NOTICE_DATE||i.NOTICE_DATE):null)
  };
}
function mapLong(bb, ii, cc) {
  const g = (o, ...ks) => { for (const k of ks) { const v = nz(o && o[k]); if (v != null) return v; } return null; };
  const rev = g(ii,"营业收入","营业额","主营收入","Revenue");
  const gp = g(ii,"毛利","毛利额","Gross Profit");
  return {
    ta:g(bb,"总资产","资产总计"), ca:g(bb,"流动资产合计","流动资产"), cl:g(bb,"流动负债合计","流动负债"),
    ppe:g(bb,"物业、厂房及设备","固定资产","物业厂房及设备"),
    cash:(g(bb,"现金及现金等价物","现金及等价物")||0)+(g(bb,"短期投资","短期存款")||0),
    ar:g(bb,"应收账款","应收帐款","accountsReceivable"), inv:g(bb,"存货"), ap:g(bb,"应付账款","应付帐款"),
    equity:g(bb,"股东权益合计","股东权益"), liab:g(bb,"总负债","负债合计"),
    goodwill:g(bb,"商誉"), shares:g(bb,"普通股","股本"), otherRec:g(bb,"其他应收账款","其他应收款"),
    contractLiab:g(bb,"递延收入","合约负债","合同负债"), contractAsset:g(bb,"合同资产"),
    prepay:g(bb,"预付款项","预付账款"), cip:g(bb,"在建工程"),
    shortDebt:(g(bb,"短期债务","短期贷款","短期借款","一年内到期的非流动负债")||0)||null,
    retained:g(bb,"留存收益","保留溢利","未分配利润","储备及盈余"),
    debt:(g(bb,"短期债务","短期贷款","短期借款")||0)+(g(bb,"长期负债","长期贷款","长期借款")||0),
    rev, cogs:(rev!=null&&gp!=null)?rev-gp:g(ii,"营业成本","主营成本"),
    sga:(g(ii,"营销费用","销售及分销费用")||0)+(g(ii,"营业费用","行政开支","管理费用")||0),
    rd:g(ii,"研发费用","研究及开发费用"), ni:g(ii,"净利润","股东应占溢利","归属于普通股股东净利润"),
    tax:g(ii,"所得税","税项"), pretax:g(ii,"持续经营税前利润","除税前溢利"),
    intinc:g(ii,"利息收入"), intexp:g(ii,"利息支出","融资成本"),
    cfo:g(cc,"经营活动产生的现金流量净额","经营业务现金净额"), capex:g(cc,"购买固定资产","购建固定资产"),
    dep:g(cc,"折旧及摊销","加:折旧及摊销"), taxPaid:g(cc,"支付的各项税费","已付税项"),
    staffPay:g(cc,"支付给职工以及为职工支付的现金","雇员福利开支"), opinion:null, notice:null
  };
}

/* 报告期短标签：半年报口径用「中报」，不再用 H1/Q1 这类季度词指代半年报 */
const Q_SHORT = { Q1:"Q1", Q2:"Q2", Q3:"Q3", H1:"中报", FY:"年报" };

/* ---------- A股：年报 + 季报（每种 REPORT_TYPE 分开请求再合并） ---------- */
async function fetchA(code, kind) {
  const sec = code + "." + aSuffix(code);
  const reports = { bal:"RPT_F10_FINANCE_GBALANCE", inc:"RPT_F10_FINANCE_GINCOME", cf:"RPT_F10_FINANCE_GCASHFLOW" };
  const types = kind === "annual" ? ["年报"] : ["中报","一季报","三季报"];
  const byDate = {};
  const jobs = [];
  for (const rt of types) for (const [k, rn] of Object.entries(reports)) {
    jobs.push((async () => {
      const j = await emGet({ reportName:rn, columns:"ALL", pageSize:"300", pageNumber:"1",
        source:"F10", client:"PC", filter:`(SECUCODE="${sec}")(REPORT_TYPE="${rt}")` });
      const rows=((j.result||{}).data||[]);
      for(const r of rows){ const d=(r.REPORT_DATE||"").slice(0,10); if(!d) continue; (byDate[d]=byDate[d]||{})[k]=r; }
    })());
  }
  await Promise.all(jobs);
  const res = {};
  for (const [d, v] of Object.entries(byDate)) {
    if (!v.bal || !v.inc) continue;
    const rt = v.bal.REPORT_TYPE || v.inc.REPORT_TYPE || "";
    const q = rt.indexOf("一季报")>=0?"Q1":rt.indexOf("三季报")>=0?"Q3":rt.indexOf("中报")>=0?"H1":"FY";
    res[d] = Object.assign(mapA(v.bal, v.inc, v.cf||{}), { date:d, label:d.slice(0,4)+" "+(Q_SHORT[q]||q), q });
  }
  return res;
}

/* ---------- 港股 / 美股 长表 ---------- */
async function fetchLong(reportName, secucode, source, extra) {
  const j = await emGet({ reportName, columns:"ALL", pageSize:"1500", pageNumber:"1",
    source:source||"F10", client:"PC", sortColumns:"REPORT_DATE", sortTypes:"-1",
    filter:`(SECUCODE="${secucode}")`+(extra||"") });
  const rows = (j.result||{}).data||[];
  const byDate = {};
  for (const r of rows) {
    const d=(r.REPORT_DATE||"").slice(0,10), nm=r.STD_ITEM_NAME||r.ITEM_NAME, v=r.AMOUNT;
    if (!d||!nm||v==null) continue;
    (byDate[d]=byDate[d]||{})[nm]=v;
  }
  return byDate;
}
async function fetchHK(code, kind) {
  const sec = code.padStart(5,"0")+".HK";
  const dts = kind === "annual" ? ["001"] : ["002","003","004"]; // 年报 / 中报+一季报+三季报
  const reps = { bal:"RPT_HKF10_FN_BALANCE_PC", inc:"RPT_HKF10_FN_INCOME_PC", cf:"RPT_HKF10_FN_CASHFLOW_PC" };
  const maps = {bal:{},inc:{},cf:{}};
  const jobs=[];
  for(const dt of dts) for(const [k,rn] of Object.entries(reps)){
    jobs.push((async()=>{ const m=await fetchLong(rn,sec,"F10",`(DATE_TYPE_CODE="${dt}")`);
      Object.assign(maps[k],m); })());
  }
  await Promise.all(jobs);
  // 港股财年截止日不一定是 12-31（如 3 月年结）。抓年报期确定财年截止月，
  // 据此把报告期正确判定为 一季报(Q1) / 中报(H1) / 三季报(Q3)，避免把半年报错标成 Q1。
  let fyMonths = null;
  if (kind !== "annual") {
    try {
      const am = await fetchLong("RPT_HKF10_FN_BALANCE_PC", sec, "F10", `(DATE_TYPE_CODE="001")`);
      const months = Object.keys(am).map(d=>Number(d.slice(5,7))).filter(Boolean);
      fyMonths = [...new Set(months)];
    } catch(e){}
  }
  const mdOf = (d) => {
    const m = Number(d.slice(5,7));
    if (fyMonths && fyMonths.length) {
      for (const fy of fyMonths) {
        const off = (m - fy + 12) % 12;
        if (off === 3) return "Q1";
        if (off === 6) return "H1";
        if (off === 9) return "Q3";
      }
    }
    return (d.slice(5)==="12-31")?"FY":(d.slice(5)==="06-30")?"H1":"Q1";
  };
  const dates = Object.keys(maps.bal).filter(d=>maps.bal[d]&&maps.bal[d]["总资产"]!=null).sort();
  const res = {};
  for (const d of dates) {
    const md = kind==="annual" ? "FY" : mdOf(d);
    res[d]=Object.assign(mapLong(maps.bal[d],maps.inc[d]||{},maps.cf[d]||{}),{date:d,label:d.slice(0,4)+" "+(Q_SHORT[md]||md),q:md});
  }
  return res;
}
async function fetchUS(code, kind) {
  const suffixes = code.includes(".")?[""]:[".O",".N",".A"];
  const dts = kind==="annual"?["001"]:["003","004","002"]; // Q1,Q2累计,Q3累计
  const reps={bal:"RPT_USF10_FN_BALANCE",inc:"RPT_USF10_FN_INCOME",cf:"RPT_USSK_FN_CASHFLOW"};
  let maps=null, usedSuf=null;
  for (const suf of suffixes) {
    try {
      const m={bal:{},inc:{},cf:{}};
      const jobs=[];
      for(const dt of dts) for(const [k,rn] of Object.entries(reps)){
        jobs.push((async()=>{const mm=await fetchLong(rn,code+suf,"SECURITIES",`(DATE_TYPE_CODE="${dt}")`);Object.assign(m[k],mm);})());
      }
      await Promise.all(jobs);
      if (Object.keys(m.bal).length) { maps=m; usedSuf=suf; break; }
    } catch(e){}
  }
  if (!maps) throw new Error("美股接口未返回数据");
  // 美股财年截止日不一定是 9 月（如 NVDA/HD 1 月年结）。抓年报期确定财年截止月，
  // 据此正确编号 Q1/Q2/Q3，避免非 9 月年结公司全部落成模糊的 "Q"。
  let fyMonths = null;
  if (kind !== "annual" && usedSuf != null) {
    try {
      const am = await fetchLong("RPT_USF10_FN_BALANCE", code + usedSuf, "SECURITIES", `(DATE_TYPE_CODE="001")`);
      const months = Object.keys(am).map(d=>Number(d.slice(5,7))).filter(Boolean);
      fyMonths = [...new Set(months)];
    } catch(e){}
  }
  const qOf = (d) => {
    const m = Number(d.slice(5,7));
    if (fyMonths && fyMonths.length) {
      for (const fy of fyMonths) {
        const off = (m - fy + 12) % 12;
        if (off === 3) return "Q1";
        if (off === 6) return "Q2";
        if (off === 9) return "Q3";
      }
    }
    // 兜底：财年 9 月结束的老映射
    return ({ "12":"Q1","03":"Q2","06":"Q3","09":"FY" }[d.slice(5,7)]||"Q");
  };
  const dates=Object.keys(maps.bal).filter(d=>maps.bal[d]&&maps.bal[d]["总资产"]!=null).sort();
  const res={};
  for (const d of dates) {
    const md = kind==="annual" ? "FY" : qOf(d);
    res[d]=Object.assign(mapLong(maps.bal[d],maps.inc[d]||{},maps.cf[d]||{}),{date:d,label:d.slice(0,4)+" "+(Q_SHORT[md]||md),q:md,_suf:usedSuf});
  }
  return res;
}
async function fetchAll(market, code, kind) {
  if (market==="A") return fetchA(code, kind);
  if (market==="HK") return fetchHK(code, kind);
  return fetchUS(code, kind);
}

/* ---------- 指标计算 ---------- */
const dv=(a,b)=>(a==null||b==null||b===0?null:a/b);
const cl=(x,lo,hi)=>(x==null||!isFinite(x)?null:Math.max(lo,Math.min(hi,x)));
function computeAt(t,p) {
  if (!t||!p) return null;
  const ta=t.ta, pta=p.ta;
  if (!ta||!pta) return null;
  const rev=t.rev,prev=p.rev;
  const gm=dv((rev!=null&&t.cogs!=null)?rev-t.cogs:null,rev);
  const gmp=dv((prev!=null&&p.cogs!=null)?prev-p.cogs:null,prev);
  const lev=dv(t.debt,ta), levp=dv(p.debt,pta);
  const lvgi=(lev!=null&&levp!=null&&levp>0.005)?cl(lev/levp,0.5,2):1;
  const ars=dv(t.ar,rev), arsp=dv(p.ar,prev);
  const dsri=(ars!=null&&arsp!=null&&ars>0.005&&arsp>0.005)?cl(ars/arsp,0.5,2):1;
  const gmi=cl(dv(gmp,gm),0.5,2);
  const aq=(ta&&t.ca!=null&&t.ppe!=null)?1-(t.ca+t.ppe)/ta:null;
  const aqp=(pta&&p.ca!=null&&p.ppe!=null)?1-(p.ca+p.ppe)/pta:null;
  const aqi=(aq!=null&&aqp!=null&&aqp>0.005)?cl(aq/aqp,0.5,2):1;
  const sgi=cl(dv(rev,prev),0.5,4);
  const depR=(t.dep!=null&&t.ppe!=null&&(t.dep+t.ppe)>0)?t.dep/(t.dep+t.ppe):null;
  const depRp=(p.dep!=null&&p.ppe!=null&&(p.dep+p.ppe)>0)?p.dep/(p.dep+p.ppe):null;
  const depi=(depR!=null&&depRp!=null&&depR>0.005&&depRp>0.005)?cl(depRp/depR,0.5,2):1;
  const sgai=cl(dv(dv(t.sga,rev),dv(p.sga,prev)),0.5,2);
  const tata=cl(ta?((t.ni||0)-(t.cfo||0))/ta:null,-0.5,0.5);
  const roa=dv(t.ni,ta), roap=dv(p.ni,pta), croa=dv(t.cfo,ta);
  const cr=dv(t.ca,t.cl), crp=dv(p.ca,p.cl);
  const at=dv(rev,ta), atp=dv(prev,pta);
  // 修复：Beneish (1999) 最后一项为 -0.327 * LVGI（非原始杠杆率 lev）
  const M=-4.84+0.920*(dsri||1)+0.528*(gmi||1)+0.404*(aqi||1)+0.892*(sgi||1)
    +0.115*(depi||1)-0.172*(sgai||1)+4.679*(tata||0)-0.327*(lvgi||1);
  const f=[(roa||0)>0?1:0,(t.cfo||0)>0?1:0,roa!=null&&roap!=null&&roa>roap?1:0,
    croa!=null&&roa!=null&&croa>roa?1:0,lev!=null&&levp!=null&&lev<levp?1:0,
    cr!=null&&crp!=null&&cr>crp?1:0,
    t.shares!=null&&p.shares!=null&&t.shares<=p.shares*1.001?1:0,
    gm!=null&&gmp!=null&&gm>gmp?1:0,at!=null&&atp!=null&&at>atp?1:0];
  // 两张表扩展指标
  const avgTa=(ta+pta)/2, avgCash=((t.cash||0)+(p.cash||0))/2;
  const accrual=dv((t.ni||0)-(t.cfo||0),avgTa);
  const cfoNi=(t.ni&&t.ni>0)?dv(t.cfo,t.ni):null;
  const fcf=(t.cfo!=null)?(t.cfo-Math.abs(t.capex||0)):null;
  const arG=dv(t.ar,p.ar), revG=dv(rev,prev);
  const arGap=(arG!=null&&revG!=null)?arG-revG:null;
  const dedRatio=(t.ni&&t.ni>0)?dv(t.deduct,t.ni):null;
  const taxRate=dv(t.tax,t.pretax);
  const intYield=dv(t.intinc,avgCash);
  const cashTa=dv(t.cash,ta), debtTa=dv(t.debt,ta);
  const otherRecTa=dv(t.otherRec,ta), prepayTa=dv(t.prepay,ta), cipTa=dv(t.cip,ta);
  const caTa=dv(t.contractAsset,ta), gwEq=dv(t.goodwill,t.equity);
  const invDays=dv(t.inv,t.cogs)!=null?(t.inv/t.cogs)*365:null;
  const apDays=dv(t.ap,t.cogs)!=null?(t.ap/t.cogs)*365:null;
  const taxPaidRev=dv(t.taxPaid,rev), staffPayRev=dv(t.staffPay,rev);
  const rdSum=(t.rd||0)+(t.develop||0);
  const rdCapRate=rdSum>0?dv(t.develop,rdSum):null;
  const depRate=dv(t.dep,p.ppe);
  let noticeLag=null;
  if (t.notice&&t.notice.length>=10){
    const [ny,nm,nd]=t.notice.slice(0,10).split("-").map(Number);
    const [ry,rm,rd]=(t.date||"").slice(0,10).split("-").map(Number);
    if(ny&&nm&&nd&&ry&&rm&&rd){ const a=Date.UTC(ry,rm-1,rd), b=Date.UTC(ny,nm-1,nd); noticeLag=Math.round((b-a)/86400000); }
  }
  // 三维财务健康补充指标：Altman Z''-Score（账面权益通用版，适用非制造/跨市场）
  const ebit = (t.pretax != null) ? (t.pretax + Math.abs(t.intexp || 0)) : null;
  const x1 = (t.ca != null && t.cl != null && ta) ? (t.ca - t.cl) / ta : null;
  const x2 = (t.retained != null && ta) ? t.retained / ta : null;
  const x3 = (ebit != null && ta) ? ebit / ta : null;
  const x4 = (t.equity != null && t.liab != null && t.liab > 0) ? t.equity / t.liab : null;
  const zScore = (x1 != null && x3 != null && x4 != null)
    ? cl(6.56 * x1 + 3.26 * (x2 || 0) + 6.72 * x3 + 1.05 * x4, -20, 30)
    : null;
  const cashShortDebt = (t.cash != null && t.shortDebt != null && t.shortDebt > 0) ? dv(t.cash, t.shortDebt) : null;
  const intCov = (ebit != null && t.intexp != null && Math.abs(t.intexp) > 0) ? cl(ebit / Math.abs(t.intexp), -50, 200) : null;
  const cfoLiab = (t.cfo != null && t.liab != null && t.liab > 0) ? dv(t.cfo, t.liab) : null;
  // 现金转化周期 CCC = DSO + DIO - DPO
  const dsoVal = dv(t.ar, rev) != null ? (t.ar / rev) * 365 : null;
  const ccc = (dsoVal != null && invDays != null && apDays != null) ? (dsoVal + invDays - apDays)
            : (dsoVal != null && apDays != null ? (dsoVal - apDays) : null);
  const cashTaxRate = (t.taxPaid != null && t.pretax != null && t.pretax > 0) ? cl(t.taxPaid / t.pretax, -1, 2) : null;
  const roe = (t.ni != null && t.equity != null && t.equity > 0) ? dv(t.ni, t.equity) : null;
  const eqMult = (ta != null && t.equity != null && t.equity > 0) ? dv(ta, t.equity) : null;
  return {
    date:t.date, label:t.label, year:Number(t.date.slice(0,4)), q:t.q, raw:t,
    ebit, z_score:zScore, cash_short_debt:cashShortDebt, int_cov:intCov, cfo_liab:cfoLiab,
    ccc, cash_tax_rate:cashTaxRate, roe, asset_turn:at, eq_mult:eqMult,
    m:{dsri,gmi,aqi,sgi,depi,sgai,lvgi,tata,total:M},
    f:{items:f,total:f.reduce((a,b)=>a+b,0)},
    roa,cfo_ta:croa,cash_ta:cashTa,debt_ta:debtTa,gw_eq:gwEq,curr:cr,
    net_margin:dv(t.ni,rev),rev_g:revG,ar_days:dv(t.ar,rev)!=null?(t.ar/rev)*365:null,
    inv_days:invDays,log_ta:ta>0?Math.log(ta):null,neg_eq:(t.equity!=null&&t.equity<0)?1:0,
    accrual,cfo_ni:cfoNi,fcf,fcf_ta:dv(fcf,ta),ar_gap:arGap,gm,ded_ratio:dedRatio,tax_rate:taxRate,
    int_yield:intYield,other_rec_ta:otherRecTa,prepay_ta:prepayTa,cip_ta:cipTa,
    contract_asset_ta:caTa,contract_liab_rev:dv(t.contractLiab,rev),ap_days:apDays,
    tax_paid_rev:taxPaidRev,staff_pay_rev:staffPayRev,rd_cap_rate:rdCapRate,dep_rate:depRate,
    longPrepaidRatio:dv(t.longPrepaid,ta),bioAssetRatio:dv(t.bioAsset,ta),
    nonstd:(t.opinion&&(/无法表示|否定意见|带强调事项|带持续经营|非标准/.test(t.opinion)||/保留意见/.test(t.opinion)&&!/无保留/.test(t.opinion)))?1:(t.opinion?0:null),
    notice_lag:noticeLag
  };
}
/* 年度序列：每年一条，用上一年度做同比 */
function buildAnnual(byDate, maxN) {
  const keys=Object.keys(byDate).filter(d=>byDate[d]&&byDate[d].q==="FY").sort();
  const out=[];
  for(let k=1;k<keys.length;k++){
    const o=computeAt(byDate[keys[k]],byDate[keys[k-1]]);
    if(o&&o.raw.ta) out.push(o);
  }
  return maxN?out.slice(-maxN):out;
}
/* 季度序列：按报告期排序，同比用"去年同季度"；若不足则用上一期 */
function buildQuarter(byDate, maxN) {
  const keys=Object.keys(byDate).sort();
  const out=[];
  for(const d of keys){
    const t=byDate[d]; if(!t||!t.ta) continue;
    // 找去年同期（同一 q，年份-1）
    const ly=Number(d.slice(0,4))-1;
    const cand=keys.find(k=>k!==d && Number(k.slice(0,4))===ly && byDate[k].q===t.q);
    const p=cand?byDate[cand]:null;
    const o=computeAt(t,p);
    if(o) out.push(o);
  }
  return maxN?out.slice(-maxN):out;
}

/* ---------- 造假路径 + 治理红旗评分 ---------- */
function flag(v, op, thr){ return v!=null&&isFinite(v)?(op(v,thr)?1:0):0; }
function fraudScore(t, peers) {
  const med = (key)=>{ const a=peers.map(x=>x[key]).filter(v=>v!=null&&isFinite(v)).sort((x,y)=>x-y);
    if(!a.length) return null; return a.length%2?a[(a.length-1)/2]:(a[a.length/2-1]+a[a.length/2])/2; };
  const peerMedGm=med("gm"), peerMedInv=med("inv_days"), peerMedAr=med("ar_days");
  // 路径A：虚增利润
  const A={};
  A['应收/合同资产异常']=Math.max(flag(t.ar_gap,(v,x)=>v>x,0.15), flag(t.contract_asset_ta,(v,x)=>v>x,0.05),
    (peerMedAr&&t.ar_days!=null&&t.ar_days>peerMedAr*1.3)?1:0);
  A['毛利率偏离同业']=(peerMedGm!=null&&t.gm!=null&&t.gm-peerMedGm>0.05)?1:0;
  A['存货周转异常']=(peerMedInv&&t.inv_days!=null&&t.inv_days>peerMedInv*1.3)?1:0;
  A['费用资本化']=Math.max(flag(t.rd_cap_rate,(v,x)=>v>x,0.5), flag(t.cip_ta,(v,x)=>v>x,0.15),
    flag(t.longPrepaidRatio,(v,x)=>v>x,0.05));
  // 路径B：虚增资产
  const B={};
  B['存贷双高']=(t.cash_ta>0.25&&t.debt_ta>0.20)?1:0;
  B['利息收入不匹配']=(t.cash_ta>0.15&&t.int_yield!=null&&t.int_yield<0.01)?1:0;
  B['其他应收/预付偏高']=Math.max(flag(t.other_rec_ta,(v,x)=>v>x,0.05), flag(t.prepay_ta,(v,x)=>v>x,0.10));
  B['在建工程偏高']=flag(t.cip_ta,(v,x)=>v>x,0.20);
  B['商誉与并购']=flag(t.gw_eq,(v,x)=>v>x,0.30);
  B['生物资产/存货难盘点']=flag(t.bioAssetRatio,(v,x)=>v>x,0.05);
  // 治理红旗
  const G={};
  G['非标审计意见']=t.nonstd===1?1:0;
  G['披露时滞>120天']=flag(t.notice_lag,(v,x)=>v>x,120);
  G['扣非占比过低']=flag(t.ded_ratio,(v,x)=>v<x,0.7);
  G['应计利润过高']=flag(t.accrual,(v,x)=>v>x,0.10);
  G['现金转化过弱']=flag(t.cfo_ni,(v,x)=>v<x,0.8);
  const avail={
    '应收/合同资产异常':(t.ar_gap!=null||t.contract_asset_ta!=null||(peerMedAr!=null&&t.ar_days!=null)),
    '毛利率偏离同业':(peerMedGm!=null&&t.gm!=null),
    '存货周转异常':(peerMedInv!=null&&t.inv_days!=null),
    '费用资本化':(t.rd_cap_rate!=null||t.cip_ta!=null||t.longPrepaidRatio!=null),
    '存贷双高':(t.cash_ta!=null&&t.debt_ta!=null),
    '利息收入不匹配':(t.cash_ta!=null&&t.int_yield!=null),
    '其他应收/预付偏高':(t.other_rec_ta!=null||t.prepay_ta!=null),
    '在建工程偏高':(t.cip_ta!=null),
    '商誉与并购':(t.gw_eq!=null),
    '生物资产/存货难盘点':(t.bioAssetRatio!=null&&t.bioAssetRatio>0),
    '非标审计意见':(t.nonstd!=null),
    '披露时滞>120天':(t.notice_lag!=null),
    '扣非占比过低':(t.ded_ratio!=null),
    '应计利润过高':(t.accrual!=null),
    '现金转化过弱':(t.cfo_ni!=null)
  };
  const sub=(o)=>{const v=Object.values(o);return v.length?v.reduce((a,b)=>a+b,0):0;};
  const a=sub(A),b=sub(B),g=sub(G);
  const maxAll=Object.keys(A).length+Object.keys(B).length+Object.keys(G).length;
  const applicable=Math.max(1, Object.values(avail).filter(Boolean).length);
  return {A,B,G,avail,a,b,g,total:a+b+g,max:maxAll,applicable,
    score:Math.round((a+b+g)/applicable*100)};
}

/* ---------- 模型打分 ---------- */
let MODEL=null;
const GET={ mscore:x=>x.m.total,fscore:x=>x.f.total,tata:x=>x.accrual,dsri:x=>x.m.dsri,sgi:x=>x.m.sgi,
  lvgi:x=>x.m.lvgi,cash_ta:x=>x.cash_ta,debt_ta:x=>x.debt_ta,gw_eq:x=>x.gw_eq,roa:x=>x.roa,
  rev_g:x=>x.rev_g,log_ta:x=>x.log_ta,neg_eq:x=>x.neg_eq,ar_days:x=>x.ar_days,cfo_ta:x=>x.cfo_ta,
  cfo_ni:x=>x.cfo_ni,fcf_ta:x=>x.fcf_ta,ar_gap:x=>x.ar_gap,int_yield:x=>x.int_yield,
  ded_ratio:x=>x.ded_ratio,tax_rate:x=>x.tax_rate,other_rec_ta:x=>x.other_rec_ta,prepay_ta:x=>x.prepay_ta,
  cip_ta:x=>x.cip_ta,inv_days:x=>x.inv_days,ap_days:x=>x.ap_days,rd_cap_rate:x=>x.rd_cap_rate,
  nonstd:x=>x.nonstd,notice_lag:x=>x.notice_lag };
function modelScore(m,market){
  const cfg=MODEL&&MODEL[market];
  if(!cfg||!m) return null;
  let z=cfg.intercept; const drivers=[];
  cfg.features.forEach((name,i)=>{
    let v=(GET[name]||(x=>x[name]))(m);
    if(v==null||!isFinite(v)) v=cfg.median[i];
    const cp=cfg.clip[name]||[-Infinity,Infinity];
    v=Math.max(cp[0],Math.min(cp[1],v));
    const x=(v-cfg.mean[i])/cfg.std[i];
    z+=cfg.coef[i]*x;
    drivers.push({name:(cfg.nice&&cfg.nice[i])||name,contrib:cfg.coef[i]*x,value:v});
  });
  const prior=cfg.base_rate;
  const p=1/(1+Math.exp(-(z+Math.log(prior/(1-prior)))));
  drivers.sort((a,b)=>Math.abs(b.contrib)-Math.abs(a.contrib));
  return {prob:p,score:Math.round(p*1000)/10,drivers};
}

/* ---------- 同业 ---------- */
let PEERS=null, SECTORMAP=null;
async function loadPeers(){ if(PEERS)return PEERS; PEERS=await(await fetch("peers.json")).json(); return PEERS; }
async function loadSectorMap(){ if(SECTORMAP)return SECTORMAP; try{SECTORMAP=await(await fetch("stock_sector.json")).json();}catch(e){SECTORMAP={};} return SECTORMAP; }
function pickPeers(market,code,industry,mcap){
  const list=(PEERS[market]||[]).filter(x=>x.code!==code&&(!industry||x.industry===industry));
  if(!list.length)return[];
  if(mcap)list.sort((a,b)=>Math.abs(a.mcap-mcap)-Math.abs(b.mcap-mcap)); else list.sort((a,b)=>b.mcap-a.mcap);
  return list.slice(0,5);
}
