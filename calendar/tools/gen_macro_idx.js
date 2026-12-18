/* 财经日历规则引擎：宏观与央行(中美+BOJ/ECB+中国重磅政策) + 指数调整 + 港股通 + 休市与衍生品交割 */
"use strict";
process.env.TZ = "Asia/Shanghai";
const fs = require("fs");

function todayBJ() {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const g = {}; p.forEach(x => g[x.type] = x.value);
  return g.year + "-" + g.month + "-" + g.day;
}

const TODAY = /^\d{4}-\d{2}-\d{2}$/.test(process.argv[2] || "") ? process.argv[2] : todayBJ();
const OUTFILE = process.argv[3] || "macro_index.json";
const WIN_START = TODAY;
const winEndDate = new Date(TODAY + "T00:00:00");
winEndDate.setDate(winEndDate.getDate() + 150);
const WIN_END = fmt(winEndDate);

function p2(n) { return (n < 10 ? "0" : "") + n; }
function fmt(d) { return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
function dateStr(y, m, d) { return y + "-" + p2(m) + "-" + p2(d); }
function calValid(y, m, d) { return d >= 1 && d <= new Date(y, m, 0).getDate(); }

// 修复：JS 负数取模必须 +7 再 %7，避免某月 1 号在目标星期之后时返回 0 甚至负数
function firstWD(y, m, wd) {
  const dow1 = new Date(y, m - 1, 1).getDay();
  return 1 + (((wd - dow1) % 7 + 7) % 7);
}
function nthWD(y, m, wd, n) {
  const d = firstWD(y, m, wd) + (n - 1) * 7;
  return calValid(y, m, d) ? d : null;
}

function usDST(y, m, d) {
  if (m > 3 && m < 11) return true;
  if (m < 3 || m > 11) return false;
  const firstSun = firstWD(y, m, 0);
  return m === 3 ? d >= firstSun + 7 : d < firstSun;
}
function etToBj(y, m, d, hh, mi) {
  const t = new Date(Date.UTC(y, m - 1, d, hh, mi));
  t.setUTCHours(t.getUTCHours() + (usDST(y, m, d) ? 12 : 13));
  return new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), t.getUTCHours(), t.getUTCMinutes());
}
function euDST(y, m, d) {
  if (m > 3 && m < 10) return true;
  if (m < 3 || m > 10) return false;
  // 欧洲夏令时：3月最后一个周日 ~ 10月最后一个周日
  let lastSun = new Date(y, m, 0).getDate();
  while (new Date(y, m - 1, lastSun).getDay() !== 0) lastSun--;
  return m === 3 ? d >= lastSun : d < lastSun;
}
function cetToBj(y, m, d, hh, mi) {
  const t = new Date(Date.UTC(y, m - 1, d, hh, mi));
  t.setUTCHours(t.getUTCHours() + (euDST(y, m, d) ? 6 : 7));
  return new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), t.getUTCHours(), t.getUTCMinutes());
}

// 2026-2027 三地交易所精确休市表（含春节、复活节、调休）
const CN_HOLIDAYS = new Set([
  "2026-01-01","2026-01-02","2026-02-16","2026-02-17","2026-02-18","2026-02-19","2026-02-20","2026-02-23",
  "2026-04-06","2026-05-01","2026-05-04","2026-05-05","2026-06-19","2026-09-25",
  "2026-10-01","2026-10-02","2026-10-05","2026-10-06","2026-10-07",
  "2027-01-01",
  "2027-02-05","2027-02-08","2027-02-09","2027-02-10","2027-02-11","2027-02-12",
  "2027-04-05","2027-05-03","2027-05-04","2027-05-05","2027-06-09","2027-09-15",
  "2027-10-01","2027-10-04","2027-10-05","2027-10-06","2027-10-07",
]);
const HK_HOLIDAYS = new Set([
  "2026-01-01","2026-02-17","2026-02-18","2026-02-19","2026-04-03","2026-04-06","2026-04-07",
  "2026-05-01","2026-05-25","2026-06-19","2026-07-01","2026-09-26","2026-10-01","2026-10-19","2026-12-25",
  "2027-01-01","2027-02-08","2027-02-09","2027-03-26","2027-03-29","2027-04-05",
  "2027-05-03","2027-05-13","2027-06-09","2027-07-01","2027-09-16","2027-10-01","2027-10-08","2027-12-27",
]);
const US_SPECIAL_HOLIDAYS = new Set([
  "2026-04-03","2026-07-03","2026-12-25",
  "2027-01-01","2027-03-26","2027-06-18","2027-07-05","2027-12-24",
]);

function usHoliday(y, m, d) {
  const ds = dateStr(y, m, d);
  if (US_SPECIAL_HOLIDAYS.has(ds)) return true;
  if ((m === 1 && d === 1) || (m === 6 && d === 19) || (m === 7 && d === 4) || (m === 12 && d === 25)) return true;
  const mon = [];
  for (let i = 1; i <= 31; i++) if (calValid(y, m, i) && new Date(y, m - 1, i).getDay() === 1) mon.push(i);
  if (m === 1 && mon.length >= 3 && d === mon[2]) return true; // MLK Day
  if (m === 2 && mon.length >= 3 && d === mon[2]) return true; // Presidents' Day
  if (m === 5 && mon.length && d === mon[mon.length - 1]) return true; // Memorial Day
  if (m === 9 && mon.length && d === mon[0]) return true; // Labor Day
  // 修复：感恩节是 11 月第 4 个周四 (getDay()===4)，原代码误写为 ===3 (周三)
  if (m === 11) {
    const thu = [];
    for (let i = 1; i <= 30; i++) if (new Date(y, 10, i).getDay() === 4) thu.push(i);
    if (thu.length >= 4 && d === thu[3]) return true;
  }
  return false;
}

function cnHoliday(y, m, d) {
  const ds = dateStr(y, m, d);
  if (CN_HOLIDAYS.has(ds)) return true;
  if (y > 2027) return (m === 1 && d === 1) || (m === 5 && d <= 5) || (m === 10 && d <= 7);
  return false;
}

function hkHoliday(y, m, d) {
  const ds = dateStr(y, m, d);
  if (HK_HOLIDAYS.has(ds)) return true;
  if (y > 2027) return (m === 1 && d === 1) || (m === 7 && d === 1) || (m === 10 && d === 1) || (m === 12 && d === 25);
  return false;
}

function isBday(dt, us, cn, hk) {
  const wd = dt.getDay();
  if (wd === 0 || wd === 6) return false;
  const y = dt.getFullYear(), m = dt.getMonth() + 1, d = dt.getDate();
  if (us && usHoliday(y, m, d)) return false;
  if (cn && cnHoliday(y, m, d)) return false;
  if (hk && hkHoliday(y, m, d)) return false;
  return true;
}

function nextBday(y, m, d, us, cn, hk) {
  const dt = new Date(y, m - 1, d);
  while (!isBday(dt, us, cn, hk)) dt.setDate(dt.getDate() + 1);
  return dt;
}

function prevBday(y, m, d, us, cn, hk) {
  const dt = new Date(y, m - 1, d);
  while (!isBday(dt, us, cn, hk)) dt.setDate(dt.getDate() - 1);
  return dt;
}

function nthBday(y, m, n, us, cn, hk) {
  const dt = new Date(y, m - 1, 1);
  let c = 0;
  for (;;) {
    if (isBday(dt, us, cn, hk)) {
      c++;
      if (c === n) return dt;
    }
    dt.setDate(dt.getDate() + 1);
  }
}

function lastBday(y, m, us, cn, hk) {
  const dt = new Date(y, m, 0);
  while (!isBday(dt, us, cn, hk)) dt.setDate(dt.getDate() - 1);
  return dt;
}

function secondLastBday(y, m, us, cn, hk) {
  const dt = lastBday(y, m, us, cn, hk);
  dt.setDate(dt.getDate() - 1);
  while (!isBday(dt, us, cn, hk)) dt.setDate(dt.getDate() - 1);
  return dt;
}

const EV = [];
function push(ds, time, region, market, star, title, note, kind, confidence) {
  if (ds < WIN_START || ds > WIN_END) return;
  EV.push({
    date: ds,
    time: time || "",
    region,
    market,
    star,
    title,
    note: note || "",
    kind: kind || "macro",
    confidence: confidence || "推算",
  });
}

function addET(y, m, d, hh, mi, region, market, star, title, note, kind, confidence) {
  const b = etToBj(y, m, d, hh, mi);
  const t = p2(b.getHours()) + ":" + p2(b.getMinutes());
  push(fmt(b), t, region, market, star, title, note, kind, confidence);
}

function addETDateObj(dt, hh, mi, region, market, star, title, note, kind, confidence) {
  addET(dt.getFullYear(), dt.getMonth() + 1, dt.getDate(), hh, mi, region, market, star, title, note, kind, confidence);
}

/* ---------- 指数调整规则（明确区分市场，修复日期与生效日逻辑） ---------- */
function idxReviewsOfMonth(y, m) {
  const out = [];
  const bdOf = (yy, mm, dd, us, cn, hk) => {
    const t = nextBday(yy, mm, dd, us, cn, hk);
    return [t.getFullYear(), t.getMonth() + 1, t.getDate()];
  };
  const bdOff = (a, off, us, cn, hk) => {
    const t = new Date(a[0], a[1] - 1, a[2]);
    t.setDate(t.getDate() + off);
    return bdOf(t.getFullYear(), t.getMonth() + 1, t.getDate(), us, cn, hk);
  };

  // 中证指数（6月、12月半年度检讨）
  if (m === 6 || m === 12) {
    const d2 = nthWD(y, m, 5, 2);
    if (d2) {
      const eff = bdOf(y, m, d2 + 1, false, true, false); // 第二个周五后的下一交易日（周一）开盘生效
      const adj = bdOff(eff, -14, false, true, false);
      [["沪深300", 3], ["中证500", 2], ["中证1000", 2], ["上证50", 2]].forEach(it => out.push({
        idx: it[0], region: "中国", market: "A股", cycle: m + "月半年度检讨", star: it[1], adj, eff,
        effTime: "09:30",
        mech: "中证指数公司于生效前约 2 周收盘后公布样本调整名单",
        effNote: "第二个周五后的下一交易日开盘实施，被动资金于前一交易日尾盘集中调仓"
      }));
    }
  }

  // 恒生系列指数（3/6/9/12 月季度检讨：前月第三个周五左右公布，季月第一个周五收盘后调仓、下周一开盘生效）
  if (m === 3 || m === 6 || m === 9 || m === 12) {
    const d1 = nthWD(y, m, 5, 1);
    if (d1) {
      const eff = bdOf(y, m, d1 + 1, false, false, true); // 第一个周五收盘后实施，下周一开盘生效
      const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
      const d3prev = nthWD(py, pm, 5, 3) || lastBday(py, pm, false, false, true).getDate();
      const adjDt = prevBday(py, pm, d3prev, false, false, true);
      const adj = [adjDt.getFullYear(), adjDt.getMonth() + 1, adjDt.getDate()];
      ["恒生指数", "恒生科技指数", "恒生中国企业指数"].forEach(nm => out.push({
        idx: nm, region: "港股", market: "港股", cycle: m + "月季度检讨", star: nm === "恒生指数" ? 3 : 2, adj, eff,
        effTime: "09:30",
        mech: "恒生指数公司于检讨月前一个月中旬（通常第三个周五收盘后）公告成分股与权重变动",
        effNote: "季月第一个周五收盘后调仓，下周一开盘正式生效（周五尾盘被动资金集中成交）"
      }));
    }
  }

  // 标普500 / 纳斯达克100（3/6/9/12 月第三个周五四巫日收盘后调仓、下周一开盘生效）
  if (m === 3 || m === 6 || m === 9 || m === 12) {
    const d3 = nthWD(y, m, 5, 3);
    if (d3) {
      const rebDt = prevBday(y, m, d3, true, false, false);
      const reb = [rebDt.getFullYear(), rebDt.getMonth() + 1, rebDt.getDate()];
      const adj = bdOff(reb, -7, true, false, false);
      [["标普500", 3], ["纳斯达克100", 2]].forEach(it => out.push({
        idx: it[0], region: "美国", market: "美股", cycle: m + "月季度再平衡", star: it[1], adj, eff: reb,
        effTime: "美东盘后",
        mech: "S&P DJI / Nasdaq 于生效前约 1–2 周公告权重/成分调整名单",
        effNote: "第三个周五（四巫日）美东收盘后调仓、下周一开盘生效，尾盘成交显著放大"
      }));
    }
  }

  // 富时罗素：富时中国A50（归类 A股）、富时罗素 GEIS（归类 全球）
  if (m === 3 || m === 6 || m === 9 || m === 12) {
    const d1 = nthWD(y, m, 5, 1), d3 = nthWD(y, m, 5, 3);
    if (d1 && d3) {
      const adj = [y, m, d1], eff = [y, m, d3];
      if (m === 3 || m === 9) {
        out.push({
          idx: "富时罗素 GEIS 全球指数", region: "全球", market: "全球", cycle: m + "月半年度检讨", star: 2, adj, eff,
          effTime: "尾盘调仓",
          mech: "富时罗素于检讨月第一个周五公布 GEIS 检讨结果（含新兴市场 / 中国纳入因子）",
          effNote: "第三个周五收盘后调仓、下周一开盘生效，全球被动资金同步再平衡"
        });
      }
      out.push({
        idx: "富时中国A50指数", region: "中国", market: "A股", cycle: m + "月季度检讨", star: 2, adj, eff,
        effTime: "尾盘调仓",
        mech: "富时罗素于检讨月第一个周五公布 A50 成分调整（新加坡 A50 期货标的）",
        effNote: "第三个周五收盘后实施、下周一开盘生效，A50 期货与相关 ETF 尾盘调仓"
      });
    }
  }

  // MSCI（2/5/8/11 月季度/半年度检讨）
  if (m === 2 || m === 5 || m === 8 || m === 11) {
    const lb = lastBday(y, m, true, false, false);
    const eff = [lb.getFullYear(), lb.getMonth() + 1, lb.getDate()];
    const a = new Date(eff[0], eff[1] - 1, eff[2]);
    a.setDate(a.getDate() - 14);
    while (a.getDay() !== 2) a.setDate(a.getDate() - 1);
    const adj = [a.getFullYear(), a.getMonth() + 1, a.getDate()];
    [
      ["MSCI 中国指数", "港股", "港股", 3],
      ["MSCI 新兴市场指数", "全球", "全球", 2],
      ["MSCI 全球(ACWI)指数", "全球", "全球", 2],
    ].forEach(it => out.push({
      idx: it[0], region: it[1], market: it[2], cycle: (m === 5 || m === 11 ? m + "月半年度检讨" : m + "月季度检讨"),
      star: it[3], adj, eff,
      effTime: "尾盘调仓",
      mech: "MSCI 于生效前约两周公布检讨结果（含纳入剔除与自由流通市值权重调整）",
      effNote: "月末最后一个交易日收盘后实施，跟踪资金尾盘集中调仓"
    }));
  }
  return out;
}

function buildYearMonth(y, m) {
  const dm = m === 1 ? 12 : m - 1;
  const dm2 = m <= 2 ? m + 10 : m - 2; // 滞后 2 个月（JOLTS）

  // ===== 1. 美国宏观事件（全部校准至美国工作日 + 自动换算冬夏令时） =====
  for (let day = 1; day <= 31; day++) {
    if (!calValid(y, m, day)) break;
    const wd = new Date(y, m - 1, day).getDay();
    if (wd === 3) {
      const dt = nextBday(y, m, day, true, false, false);
      addETDateObj(dt, 10, 30, "美国", "美股", 2, "美国EIA商业原油库存周变化(万桶)", "周度例行 · 每周三 10:30 美东（遇节假日顺延）· EIA 官网", "macro", "确定");
    } else if (wd === 4) {
      const dt = nextBday(y, m, day, true, false, false);
      addETDateObj(dt, 8, 30, "美国", "美股", 2, "美国初请失业金人数(万人)", "周度例行 · 每周四 8:30 美东（遇节假日调整）· 美国劳工部", "macro", "确定");
    }
  }

  // 非农就业 & 失业率（每月第一个周五，若遇节假日顺延至第二个周五）
  let ff = firstWD(y, m, 5);
  if (usHoliday(y, m, ff)) ff += 7;
  addET(y, m, ff, 8, 30, "美国", "美股", 3, "美国" + dm + "月非农就业人数变动(万人)", "每月第一个周五 8:30 美东 · BLS 就业报告", "macro", "推算");
  addET(y, m, ff, 8, 30, "美国", "美股", 3, "美国" + dm + "月失业率(%)", "与非农就业报告同场发布 · BLS", "macro", "推算");

  // CPI / 核心 CPI（每月 12 日左右顺延至美国工作日）
  const cpiDt = nextBday(y, m, 12, true, false, false);
  addETDateObj(cpiDt, 8, 30, "美国", "美股", 3, "美国" + dm + "月CPI同比(%)", "预计日期 · 已避开美国周末/节假日，以 BLS 排期为准", "macro", "推算");
  addETDateObj(cpiDt, 8, 30, "美国", "美股", 2, "美国" + dm + "月核心CPI同比(%)", "与 CPI 同场发布 · BLS", "macro", "推算");

  // PPI（通常在 CPI 后 1 个美国工作日）
  const ppiBase = new Date(cpiDt); ppiBase.setDate(ppiBase.getDate() + 1);
  const ppiDt = nextBday(ppiBase.getFullYear(), ppiBase.getMonth() + 1, ppiBase.getDate(), true, false, false);
  addETDateObj(ppiDt, 8, 30, "美国", "美股", 2, "美国" + dm + "月PPI同比(%)", "预计日期 · 通常在 CPI 后 1 个工作日 · BLS", "macro", "推算");

  // 零售销售（每月 15 日左右顺延至美国工作日）
  const retDt = nextBday(y, m, 15, true, false, false);
  addETDateObj(retDt, 8, 30, "美国", "美股", 2, "美国" + dm + "月零售销售环比(%)", "预计日期 · 月中发布 · 美国商务部", "macro", "推算");

  // PCE / 核心 PCE（通常在每月最后一个美国工作日，避开周六/周日！）
  const pceDt = lastBday(y, m, true, false, false);
  addETDateObj(pceDt, 8, 30, "美国", "美股", 3, "美国" + dm + "月PCE物价同比(%)", "预计日期 · 月末个人收支报告 · BEA", "macro", "推算");
  addETDateObj(pceDt, 8, 30, "美国", "美股", 3, "美国" + dm + "月核心PCE物价同比(%)", "美联储核心通胀锚 · 与 PCE 同场发布 · BEA", "macro", "推算");

  // ISM 制造业/服务业 PMI & JOLTS（修复：改用 addET 自动处理冬令时 23:00 / 夏令时 22:00）
  const d1 = nthBday(y, m, 1, true, false, false);
  const d3 = nthBday(y, m, 3, true, false, false);
  addETDateObj(d1, 10, 0, "美国", "美股", 2, "美国" + dm + "月ISM制造业PMI", "每月第 1 个美国工作日 10:00 美东（自动换算冬夏令时）", "macro", "推算");
  addETDateObj(d3, 10, 0, "美国", "美股", 2, "美国" + dm + "月ISM服务业PMI", "每月第 3 个美国工作日 10:00 美东（自动换算冬夏令时）", "macro", "推算");
  // JOLTS：通常在每月第一个周二发布 2 个月前数据
  const firstTue = nextBday(y, m, firstWD(y, m, 2), true, false, false);
  addETDateObj(firstTue, 10, 0, "美国", "美股", 2, "美国" + dm2 + "月JOLTS职位空缺(万人)", "预计日期 · 滞后 2 个月，领先非农指标 · BLS", "macro", "推算");

  // 密歇根消费者信心初值（第 2 个周五）
  const michDay = nthWD(y, m, 5, 2);
  if (michDay) {
    const michDt = prevBday(y, m, michDay, true, false, false);
    addETDateObj(michDt, 10, 0, "美国", "美股", 2, "美国" + m + "月密歇根大学消费者信心初值", "每月第 2 个周五 10:00 美东", "macro", "推算");
  }

  // 美国季度 GDP 初值（1/4/7/10 月下旬周四）
  if (m === 1 || m === 4 || m === 7 || m === 10) {
    const q = { 1: "四季度", 4: "一季度", 7: "二季度", 10: "三季度" }[m];
    const gdpDt = prevBday(y, m, 29, true, false, false);
    addETDateObj(gdpDt, 8, 30, "美国", "美股", 3, "美国" + (m === 1 ? y - 1 : y) + "年" + q + "实际GDP年化季率(初值)(%)", "预计日期 · BEA 首轮发布", "macro", "推算");
  }

  // ===== 2. 中国宏观事件（修复春节假期顺延、财新PMI月份错位、1-2月合并数据、LPR 09:00） =====
  const lb = lastBday(y, m, false, true, false);
  push(fmt(lb), "09:30", "中国", "A股", 3, "中国" + m + "月官方制造业PMI", "每月月末 09:30 · 国家统计局", "macro", "推算");
  push(fmt(lb), "09:30", "中国", "A股", 2, "中国" + m + "月官方非制造业PMI", "与制造业 PMI 同场 · 国家统计局", "macro", "推算");

  // 修复：每月第 1 个工作日发布的是「上月(dm)」财新制造业 PMI，不是本月(m)
  const nb = nextBday(y, m, 1, false, true, false);
  push(fmt(nb), "09:45", "中国", "A股", 2, "中国" + dm + "月财新制造业PMI", "每月第 1 个工作日 09:45 · 财新/标普全球", "macro", "推算");

  // 海关进出口：2月不单独发1月，3月7日发1-2月合并
  if (m !== 2) {
    const t7 = nextBday(y, m, 7, false, true, false);
    const lbl = m === 3 ? "1-2月累计" : (dm + "月");
    push(fmt(t7), "10:00", "中国", "A股", 2, "中国" + lbl + "出口金额同比(%)", "预计日期 · 海关总署" + (m === 3 ? "（1-2月合并发布）" : ""), "macro", "推算");
  }

  // CPI / PPI（每月 9 日左右，遇春节顺延）
  const t9 = nextBday(y, m, 9, false, true, false);
  push(fmt(t9), "09:30", "中国", "A股", 3, "中国" + dm + "月CPI同比(%)", "预计日期 · 国家统计局（遇节假日顺延）", "macro", "推算");
  push(fmt(t9), "09:30", "中国", "A股", 3, "中国" + dm + "月PPI同比(%)", "与 CPI 同场发布 · 国家统计局", "macro", "推算");

  // 社融 / M2 / 新增贷款（每月 11-15 日，遇春节顺延）
  const t12 = nextBday(y, m, m === 2 ? 14 : 12, false, true, false);
  push(fmt(t12), "10:00", "中国", "A股", 3, "中国" + dm + "月社会融资规模增量(亿元)", "预计日期 · 央行金融统计数据（通常 10-15 日发布）", "macro", "推算");
  push(fmt(t12), "10:00", "中国", "A股", 2, "中国" + dm + "月M2同比(%)", "与社融同场发布 · 中国人民银行", "macro", "推算");
  push(fmt(t12), "10:00", "中国", "A股", 2, "中国" + dm + "月新增人民币贷款(亿元)", "与社融同场发布 · 中国人民银行", "macro", "推算");

  // 工业增加值 & 社零：2月不单独发1月，3月中旬发1-2月合并
  if (m !== 2) {
    const t15 = nextBday(y, m, 15, false, true, false);
    const lbl = m === 3 ? "1-2月累计" : (dm + "月");
    push(fmt(t15), "10:00", "中国", "A股", 2, "中国" + lbl + "工业增加值同比(%)", "预计日期 · 国家统计局国民经济运行数据", "macro", "推算");
    push(fmt(t15), "10:00", "中国", "A股", 2, "中国" + lbl + "社会消费品零售同比(%)", "与工业增加值同场发布 · 国家统计局", "macro", "推算");
  }

  // LPR：每月 20 日（遇节假日顺延）09:00（央行自 2024 年 8 月起调整为 09:00 发布）
  const lp = nextBday(y, m, 20, false, true, false);
  push(fmt(lp), "09:00", "中国", "A股", 3, "中国" + m + "月LPR报价(1Y/5Y)(%)", "官方规则 · 每月 20 日 09:00（节假日顺延）· 央行授权全国银行间同业拆借中心", "macro", "确定");

  // 中国季度 GDP（1/4/7/10 月中旬）
  if (m === 1 || m === 4 || m === 7 || m === 10) {
    const q = { 1: "四季度", 4: "一季度", 7: "二季度", 10: "三季度" }[m];
    const gy = m === 1 ? y - 1 : y;
    const tg = nextBday(y, m, 17, false, true, false);
    push(fmt(tg), "10:00", "中国", "A股", 3, "中国" + gy + "年" + q + "GDP同比(%)", "预计日期 · 国家统计局季度新闻发布会", "macro", "推算");
  }

  // 中国重磅政策会议窗口（全国两会、政治局会议）
  if (m === 3) {
    push(dateStr(y, 3, 5), "09:00", "中国", "A股", 3, "全国人大会议开幕 · 政府工作报告", "年度 GDP 目标、赤字率与宏观政策定调（通常 3 月 5 日开幕）", "macro", "确定");
  }
  if (m === 4 || m === 7 || m === 12) {
    const pz = prevBday(y, m, m === 12 ? 11 : 29, false, true, false);
    push(fmt(pz), "", "中国", "A股", 3, "中央政治局会议（经济工作窗口）", "每年 4 月底 / 7 月底 / 12 月中旬召开，定调下阶段宏观政策与资本市场基调（窗口推算）", "macro", "推算");
  }

  // ===== 3. 指数调整（调整日 + 生效日） =====
  idxReviewsOfMonth(y, m).forEach(r => {
    push(dateStr(r.adj[0], r.adj[1], r.adj[2]), "18:00", r.region, r.market, 2,
      "【调整日】" + r.idx + " · 公布调整名单", r.mech + "（" + r.cycle + "）", "index", "推算");
    push(dateStr(r.eff[0], r.eff[1], r.eff[2]), r.effTime || "09:30", r.region, r.market, r.star,
      "【生效日】" + r.idx + " · 调整正式实施", r.effNote + "（" + r.cycle + "）", "index", "推算");
  });

  // ===== 4. 港股通名单调整（区分 3/9 月半年常规检讨 vs 6/12 月季度快速纳入） =====
  if (m === 3 || m === 6 || m === 9 || m === 12) {
    const d1 = nthWD(y, m, 5, 1);
    if (d1) {
      const eff = nextBday(y, m, d1 + 1, false, false, true);
      const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
      const d3prev = nthWD(py, pm, 5, 3) || lastBday(py, pm, false, false, true).getDate();
      const adjDt = prevBday(py, pm, d3prev, false, false, true);
      const isSemi = (m === 3 || m === 9);
      const cycleLbl = isSemi ? (m + "月半年度常规检讨") : (m + "月季度快速纳入检讨");
      const star = isSemi ? 3 : 2;
      push(fmt(adjDt), "18:00", "港股", "港股", star,
        "【调整日】港股通名单 · " + (isSemi ? "半年常规检讨公布" : "季度检讨公布"),
        "随恒生综合指数" + cycleLbl + "同步调整，以港交所/上深交所公告为准", "connect", "推算");
      push(fmt(eff), "09:30", "港股", "港股", star,
        "【生效日】港股通名单 · " + (isSemi ? "半年常规调整生效" : "季度调整生效"),
        "随恒生综合指数" + cycleLbl + "下周一开盘生效，南下资金可交易标的同步更新", "connect", "推算");
    }
  }

  // ===== 5. 衍生品交割/结算日（新增 holiday 分类：休市与交割） =====
  // 港股期指/期权月度结算日：每月倒数第二个香港交易日
  const hkExp = secondLastBday(y, m, false, false, true);
  push(fmt(hkExp), "16:00", "港股", "港股", 2,
    "港股期指/期权月度结算日（" + m + "月合约）",
    "每月倒数第二个香港交易日 · 恒指/恒科期货与股票期权结算，尾盘波动易放大", "holiday", "确定");

  // A股股指期货交割日：每月第三个周五
  const cnExpDay = nthWD(y, m, 5, 3);
  if (cnExpDay) {
    const cnExp = nextBday(y, m, cnExpDay, false, true, false);
    push(fmt(cnExp), "15:00", "中国", "A股", 1,
      "A股股指期货交割日（IF/IH/IC/IM）",
      "每月第三个周五（遇节假日顺延）· 中金所股指期货交割", "holiday", "确定");
  }

  // 美股四巫日：3/6/9/12 月第三个周五
  if (m === 3 || m === 6 || m === 9 || m === 12) {
    const qwDay = nthWD(y, m, 5, 3);
    if (qwDay) {
      const qw = prevBday(y, m, qwDay, true, false, false);
      push(fmt(qw), "美东全天", "美国", "美股", 3,
        "美股四巫日（Quadruple Witching）",
        "股指期货、股指期权、个股期权与单股期货同日到期，成交量与尾盘波动显著放大", "holiday", "确定");
    }
  }
}

const sy = Number(WIN_START.slice(0, 4)), sm = Number(WIN_START.slice(5, 7));
const ey = Number(WIN_END.slice(0, 4)), em = Number(WIN_END.slice(5, 7));
for (let y = sy; y <= ey; y++) {
  for (let m = 1; m <= 12; m++) {
    if ((y < sy || (y === sy && m < sm)) || (y > ey || (y === ey && m > em))) continue;
    buildYearMonth(y, m);
  }
}

// ===== 官方央行议息日程（FOMC / BOJ / ECB） =====
// 美联储 FOMC（含 2026-11-12 美联储最新修订的 2027 年日程：10月为策略讨论无决议，12月改为11月17日）
const FOMC = [
  ["2026-12-09", 1, true],
  ["2027-01-27", 0, true], ["2027-03-17", 1, true], ["2027-04-28", 0, true],
  ["2027-06-09", 1, true], ["2027-07-28", 0, true], ["2027-09-15", 1, true],
  ["2027-10-27", 0, false], ["2027-11-17", 1, true],
];
FOMC.forEach(([ds, hasSep, hasDecision]) => {
  const p = ds.split("-").map(Number);
  if (hasDecision) {
    addET(p[0], p[1], p[2], 14, 0, "美国", "美股", 3, "美联储 FOMC 利率决议",
      "官方日程 · 声明 14:00 美东（北京次日凌晨），14:30 主席发布会", "macro", "确定");
    if (hasSep) {
      addET(p[0], p[1], p[2], 14, 0, "美国", "美股", 2, "美联储 FOMC 经济预测摘要(SEP/点阵图)",
        "与利率决议同场发布（季度经济预测与利率点阵图）", "macro", "确定");
    }
  } else {
    addET(p[0], p[1], p[2], 14, 0, "美国", "美股", 2, "美联储 FOMC 货币政策策略会议（无利率决议）",
      "官方修订日程 · 专项讨论货币政策框架策略，不作利率决议", "macro", "确定");
  }
});

// 日本央行 BOJ 官方议息日程（东京时间约 11:30–12:00，即北京时间约 10:30–11:00）
const BOJ = [
  ["2026-12-18", false],
  ["2027-01-22", true], ["2027-03-18", false], ["2027-04-28", true],
  ["2027-06-11", false], ["2027-07-22", true], ["2027-09-22", false],
  ["2027-10-29", true], ["2027-12-17", false],
];
BOJ.forEach(([ds, outlook]) => {
  push(ds, "11:00", "日本", "全球", 3,
    "日本央行 (BOJ) 利率决议" + (outlook ? "及展望报告" : ""),
    "官方日程 · 东京时间午间公布（无固定分钟），牵动日元套息交易与亚太风险偏好", "macro", "确定");
});

// 欧洲央行 ECB 官方利率决议（中欧时间 14:15，自动换算冬夏令时 -> 北京 21:15 / 20:15）
const ECB = [
  "2026-12-17",
  "2027-02-04", "2027-03-18", "2027-04-29", "2027-06-10",
  "2027-07-22", "2027-09-09", "2027-10-28", "2027-12-16",
];
ECB.forEach(ds => {
  const p = ds.split("-").map(Number);
  const b = cetToBj(p[0], p[1], p[2], 14, 15);
  push(fmt(b), p2(b.getHours()) + ":" + p2(b.getMinutes()), "欧元区", "全球", 2,
    "欧洲央行 (ECB) 利率决议",
    "官方日程 · 欧洲中部时间 14:15 公布利率决议，14:45 行长新闻发布会", "macro", "确定");
});

// ===== 三地休市与港股通关闭重要节点 =====
const MAJOR_HOLIDAYS = [
  ["2026-12-25", "港股", "港股", 2, "港股/美股休市 · 圣诞节（港股通关闭）", "港交所与美股全天休市，南向/北向港股通同步暂停服务"],
  ["2027-01-01", "全球", "全球", 2, "三地全天休市 · 元旦假期", "A股、港股、美股及港股通均全天休市"],
  ["2027-01-18", "美国", "美股", 1, "美股休市 · 马丁·路德·金纪念日", "NYSE / Nasdaq 全天休市"],
  ["2027-02-05", "中国", "A股", 3, "A股休市 · 春节假期开启（2/5–2/12，港股通关闭）", "A股 2月5日(除夕)至2月12日休市，期间南向港股通同步关闭；港股2月5日下午半日市"],
  ["2027-02-08", "港股", "港股", 2, "港股休市 · 农历新年假期（2/8–2/9）", "港交所 2月8日–9日全天休市，2月10日复市（南向港股通仍随A股休市至2月12日）"],
  ["2027-02-15", "美国", "美股", 1, "美股休市 · 总统日", "NYSE / Nasdaq 全天休市"],
  ["2027-03-26", "港股", "港股", 2, "港股/美股休市 · 耶稣受难日（港股通关闭）", "港交所（3/26–3/29 复活节长假）与美股（3/26）休市，港股通关闭"],
  ["2027-03-29", "港股", "港股", 2, "港股休市 · 复活节星期一（港股通关闭）", "港交所全天休市，港股通关闭；美股正常交易"],
  ["2027-04-05", "中国", "A股", 2, "A股/港股休市 · 清明节（港股通关闭）", "沪深京交易所与港交所全天休市"],
  ["2027-05-03", "中国", "A股", 2, "A股/港股休市 · 劳动节假期（A股 5/3–5/5）", "A股 5月3日–5日休市（港股通关闭），港股 5月3日补假休市、5月4日复市"],
  ["2027-05-13", "港股", "港股", 1, "港股休市 · 佛诞（港股通关闭）", "港交所全天休市，港股通关闭；A股正常交易"],
  ["2027-05-31", "美国", "美股", 1, "美股休市 · 阵亡将士纪念日", "NYSE / Nasdaq 全天休市"],
  ["2027-06-09", "中国", "A股", 2, "A股/港股休市 · 端午节（港股通关闭）", "沪深京交易所与港交所全天休市"],
];
MAJOR_HOLIDAYS.forEach(([ds, region, market, star, title, note]) => {
  push(ds, "全天", region, market, star, title, note, "holiday", "确定");
});

// 去重（同日期同标题）
function dedup(arr) {
  const s = new Set(), o = [];
  arr.forEach(e => {
    const k = e.date + "|" + e.title;
    if (!s.has(k)) { s.add(k); o.push(e); }
  });
  return o;
}
function nowBJ() {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false
  }).formatToParts(new Date());
  const g = {}; p.forEach(x => g[x.type] = x.value);
  return g.year + "-" + g.month + "-" + g.day + " " + g.hour + ":" + g.minute;
}

const macroEvents = dedup(EV.filter(e => e.kind === "macro")).sort((a, b) => a.date.localeCompare(b.date) || b.star - a.star);
const indexEvents = dedup(EV.filter(e => e.kind === "index" || e.kind === "connect")).sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
const holidayEvents = dedup(EV.filter(e => e.kind === "holiday")).sort((a, b) => a.date.localeCompare(b.date) || b.star - a.star);

const out = {
  generated_at: nowBJ(),
  today: TODAY,
  window: { start: WIN_START, end: WIN_END },
  macro: macroEvents,
  index: indexEvents,
  holiday: holidayEvents,
};
fs.writeFileSync(OUTFILE, JSON.stringify(out, null, 2));
console.log("macro:", macroEvents.length, "index/connect:", indexEvents.length, "holiday:", holidayEvents.length, "window:", WIN_START, "->", WIN_END);
