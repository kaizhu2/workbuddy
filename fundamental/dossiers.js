/* ============================================================================
 * dossiers.js — 买方深度个股研报库 & 行业框架引擎
 *
 * 定位：
 *   1) 为旗舰标的（立讯精密 002475.SZ / 02475.HK）提供机构买方级定性研究底稿，
 *      与浏览器端实时抓取的行情、三大报表、NTM 估值带和同业横截面无缝融合；
 *   2) 为 A股 / 港股 / 美股任意输入 ticker 提供行业自适应的深度研究框架、
 *      商业模式解构、预期差提炼与可证伪观察清单，确保整套八维研究框架
 *      100% 复用到全部主流标的。
 * ============================================================================ */
'use strict';

window.DeepDossiers = (() => {

  /* -------------------- 旗舰深度案例：立讯精密 (A+H) -------------------- */
  const LUXSHARE = {
    id: 'luxshare',
    match: ['002475.SZ', '002475', '02475.HK', '2475.HK'],
    badge: '旗舰深度案例 · A+H 双平台',
    subtitle: '从“果链精密制造龙头”向“AI 端侧硬件 + AI 算力高速互联 + 全球汽车 Tier 1”三轮驱动平台跃迁',
    asof: '2026-12',
    /* 权威披露分部底稿（2025年报 + 2026三季报/业绩预告核验） */
    segments: {
      period: '2025 年报（附 2026 前三季度进展）',
      unit: '亿元 CNY',
      source: '立讯精密 2025 年年度报告 / 2026 三季报',
      items: [
        { name: '消费电子（含物理AI终端）', rev: 2642.66, share: 79.50, yoy: 13.37, gm: 11.4, note: '苹果核心份额稳固，向AI眼镜/端侧AI硬件/机器人精密模组延伸' },
        { name: '汽车互联及电子（莱尼并表）', rev: 392.55, share: 11.81, yoy: 185.34, gm: 14.8, note: '2025.07并表德国莱尼50.1%，2026.04增持至74.9%，跃升全球Tier 1' },
        { name: '通信及数据中心（AI算力互联）', rev: 245.68, share: 7.39, yoy: 33.81, gm: 18.5, note: '224G/448G CPC高速铜缆 + 800G/1.6T光模块 + 液冷/电源全栈卡位' },
        { name: '电脑互联及其他精密组件', rev: 42.55, share: 1.28, yoy: 8.50, gm: 13.2, note: '高频连接器与精密结构件协同支撑' },
      ],
    },
    /* 权威披露最新经营与战略事实（2025年报 + 2026Q3 + 2026业绩预告） */
    highlights: [
      { k: '2025 全年业绩', v: '营收 3,323.44 亿 (+23.64%) · 归母净利 166.00 亿 (+24.20%)' },
      { k: '2026 前三季度', v: '营收 2,850.12 亿 (+29.01%) · 归母净利 130.57 亿 (+13.36%) · Q3单季 1,105.07 亿' },
      { k: '2026 全年业绩预告', v: '归母净利 190.90–199.20 亿 (+15%~+20%) · 扣非 155.07–165.37 亿 (+9.4%~+16.7%)' },
      { k: '大客户集中度去化', v: '第一大客户(苹果)占比由 2023 年 75.24% → 2024 年 70.74% → 2025 年 56.68% (三年降近 19pct)' },
      { k: 'A+H 双资本平台', v: '2026年7月9日正式登陆港交所主板 (02475.HK)，募资投向海外扩产(35%)、研发(30%)与并购(15%)' },
      { k: '研发与资本开支', v: '2025 研发投入 114.28 亿 (+33.57%，三年累计 >281 亿)；2025 CapEx ~179 亿（十年累计 >916 亿）' },
    ],
    /* 逻辑传导链（对齐 ETF 风格 3-Step Chain） */
    logicChain: [
      {
        step: 'STEP 01 · 商业模式与护城河',
        title: '“零件→模组→整机”垂直一体化',
        metric: '苹果占比 75.2% → 56.7%',
        desc: '通过“底层电连接/声学/光学精密制造能力”横向复用，从单纯组装代工进化为大客户深度绑定联合研发平台，客户集中度三年骤降 19pct，商业模式脆弱性实质性改善。',
      },
      {
        step: 'STEP 02 · 第二/第三曲线兑现',
        title: 'AI 算力互联 × 德国莱尼 Tier 1',
        metric: '汽车 +185% · 通信 +34%',
        desc: '① 汽车：2025.07 并表百年线束巨头莱尼(Leoni)，2026.04 持股升至 74.9%，一步切入奔驰/宝马/大众等全球 80%+ 车企；② 算力：448G CPC 铜连接技术领先，800G/1.6T 光模块与液冷电源全栈卡位智算集群。',
      },
      {
        step: 'STEP 03 · 估值范式重塑与赔率',
        title: '从“果链代工折价”向“精密平台估值”切换',
        metric: '2026E 净利 191–199 亿',
        desc: '市场仍习惯用低估值消费电子代工(12–16× PE)锚定公司，但高毛利通信(AI铜缆/光模块)与汽车业务合计占比已突破 19% 且高速扩容，利润结构改善叠加港股上市打开外资定价通道。',
      },
    ],
    /* 护城河五维打分（0-100） */
    moat: [
      { dim: '客户嵌入与转换成本', score: 88, level: '极强', desc: '深度参与苹果/英伟达/海外车企前期 NPI 联合研发与自动化产线共研，良率与交付一致性构筑极高替换壁垒。' },
      { dim: '垂直一体化与规模壁垒', score: 90, level: '极强', desc: '连接器→模组→整机全链路自制，十年累计 CapEx 超 916 亿元、研发超百亿/年，中小企业难以复制的资本与工程门槛。' },
      { dim: '技术迭代与研发壁垒', score: 82, level: '强', desc: '2025 研发投入 114.28 亿(+33.6%)，在 448G CPC 高速铜互联、1.6T 光模块、热管理及高压汽车线束具备全球一线工程能力。' },
      { dim: '全球化制造与地缘韧性', score: 84, level: '强', desc: '越南(消费电子核心) + 墨西哥(USMCA 汽车/通信桥头堡) + 欧洲(莱尼本土产能) + 谨慎印度布局，硬件行业关税成本常规向下游传导。' },
      { dim: '供应链议价与周期抗性', score: 66, level: '中等偏上', desc: '整机组装拉低表观毛利率(约 11.5%)，且大客户强势背景下营运资金备货周期波动大；随汽车与AI通信占比抬升，综合盈利中枢有望缓慢上移。' },
    ],
    /* 市场预期差（买方核心） */
    variantPerception: [
      {
        consensus: '市场共识认为：立讯仍是重度依赖苹果 iPhone 周期的低毛利“代工厂”，且关税升级将直接吞噬利润率。',
        variant: '深度基本面预期差：① 苹果收入占比已由 75.2% 降至 56.7%，单一大客户风险大幅缓释；② 硬件 OEM 惯例不承担关税/物流，叠加越南+墨西哥+莱尼欧洲产能腾挪，直接对美出口敞口可控；③ 448G 铜连接与莱尼整合正将公司重塑为“AI 算力基础设施 + 全球汽车 Tier 1”双增长引擎，盈利中枢与估值倍数存在双重重估空间。',
      },
      {
        consensus: '市场担忧：2026Q3 归母净利增速(+6.98%)慢于营收增速(+14.62%)，说明盈利能力在恶化或并购整合拖累。',
        variant: '深度拆解：营收高增包含莱尼并表与高单价系统级组装放量，前期整合费用、海内外产能爬坡与 AI 高速互联备料推升了短期费用与存货；但 2026Q3 环比净利大增 +24.7%，且 2026 全年业绩预告仍锁定 190.9–199.2 亿(+15%~+20%)，经营杠杆将在 2027 年莱尼降本增效与 448G/800G 放量后集中释放。',
      },
    ],
    /* 催化剂时间轴 */
    catalysts: [
      { window: '2026 Q4 – 2027 Q1', title: '2026 年报兑现与 AI 算力高速互联放量', impact: '高', desc: '验证全年 191–199 亿归母净利预告兑现度，以及 224G/448G 铜缆、800G/1.6T 光模块在北美云厂商智算集群中的份额突破。' },
      { window: '2027 H1', title: '莱尼(Leoni) 74.9% 绝对控股后的整合降本拐点', impact: '高', desc: '观察汽车互联分部毛利率是否从整合爬坡期向 15%+ 稳态回升，以及中国新能源车企出海欧洲带来的增量定点。' },
      { window: '2027 H1 – H2', title: '物理 AI 终端与新一代可穿戴/AR/机器人模组量产', impact: '中高', desc: '端侧 AI 推动硬件形态迭代，单机 ASP 与精密模组价值量有望打破传统智能手机存量天花板。' },
      { window: '持续跟踪', title: '港股 (02475.HK) 纳入恒生综合指数/港股通及外资定价', impact: '中', desc: 'A+H 双平台打通海外长线机构配置通道，增强跨境并购与全球资本运作弹性。' },
    ],
    /* 核心下行风险 */
    risks: [
      { level: '高', title: '莱尼跨国并购整合与欧洲汽车景气下行风险', desc: '欧洲传统车企电动化转型承压，若莱尼工会成本优化不及预期或欧洲产线利用率下滑，可能拖累汽车板块净利率并引发商誉减值担忧。' },
      { level: '中高', title: '大客户终端需求波动与份额博弈', desc: '尽管苹果占比已降至 56.7%，仍为绝对第一大盈利来源；若 iPhone 换机周期拉长或 AI 手机销量不及预期，将直接影响消费电子产能利用率。' },
      { level: '中', title: '高资本开支与营运资金占用对自由现金流的压制', desc: '公司持续全球建厂与 AI 备料（十年累计 CapEx 超 916 亿），若经营现金流转化率阶段性低于净利增速，将压制 DCF 估值与分红提升节奏。' },
      { level: '中', title: '地缘贸易政策与汇率剧烈波动', desc: '美元营收占比高且海外基地分布于越南、墨西哥、欧洲，关税政策极端变化（如波及墨西哥 USMCA 或越南原产地规则）及汇率波动仍需高频防范。' },
    ],
    /* 可证伪观察清单（买方铁律） */
    falsification: [
      { metric: '单季综合毛利率', threshold: '连续 2 个季度跌破 10.0%', meaning: '若跌破 10%，说明组装低毛利拖累或价格战超出高毛利 AI/汽车业务对冲能力，需下调盈利预测。' },
      { metric: '通信及数据中心业务增速', threshold: '年度同比增速跌破 20%', meaning: '意味着 AI 算力高速铜缆/光模块渗透不及预期，估值难以从果链代工向 AI 硬件切换。' },
      { metric: '经营现金流 / 归母净利润', threshold: '连续 2 年低于 0.70×', meaning: '表明扩张依赖重资产垫资与存货堆积，“增收不增现”将破坏长期 ROIC 与股东自由现金流。' },
      { metric: '莱尼汽车板块整合净利率', threshold: '2027 年汽车板块营业利润率未能站稳 5%+', meaning: '说明欧洲跨国并购协同证伪，汽车 Tier 1 第二曲线降级为低回报资产包袱。' },
    ],
    /* 兜底年度财务快照（仅当东财实时接口限流时自动启用；正常情况下优先使用实时抓取数据！） */
    fallbackAnnual: [
      { year: '2021', date: '2021-12-31', rev: 1539.46e8, cogs: 1350.41e8, op: 82.12e8, ni: 70.71e8, rd: 66.42e8, sga: 43.25e8, ta: 1219.86e8, eq: 353.39e8, cash: 141.65e8, ar: 315.42e8, inv: 211.12e8, ap: 363.22e8, ca: 721.50e8, cl: 663.10e8, ppe: 287.80e8, goodwill: 13.85e8, debt: 245.10e8, liab: 749.30e8, cfo: 72.88e8, capex: 109.20e8, cur: 'CNY' },
      { year: '2022', date: '2022-12-31', rev: 2140.28e8, cogs: 1879.35e8, op: 112.66e8, ni: 91.63e8, rd: 84.47e8, sga: 58.60e8, ta: 1483.82e8, eq: 454.18e8, cash: 193.77e8, ar: 277.31e8, inv: 373.20e8, ap: 431.85e8, ca: 904.10e8, cl: 785.50e8, ppe: 376.45e8, goodwill: 18.20e8, debt: 315.80e8, liab: 887.40e8, cfo: 127.28e8, capex: 113.80e8, cur: 'CNY' },
      { year: '2023', date: '2023-12-31', rev: 2319.05e8, cogs: 2050.56e8, op: 126.95e8, ni: 109.53e8, rd: 81.89e8, sga: 64.92e8, ta: 1619.89e8, eq: 562.94e8, cash: 336.12e8, ar: 243.40e8, inv: 297.70e8, ap: 416.80e8, ca: 943.50e8, cl: 763.90e8, ppe: 423.10e8, goodwill: 21.15e8, debt: 358.20e8, liab: 912.60e8, cfo: 276.05e8, capex: 106.50e8, cur: 'CNY' },
      { year: '2024', date: '2024-12-31', rev: 2687.95e8, cogs: 2364.86e8, op: 155.34e8, ni: 133.66e8, rd: 85.56e8, sga: 75.80e8, ta: 2238.12e8, eq: 697.80e8, cash: 486.20e8, ar: 356.10e8, inv: 325.40e8, ap: 565.30e8, ca: 1285.00e8, cl: 1132.40e8, ppe: 528.90e8, goodwill: 27.60e8, debt: 502.50e8, liab: 1368.50e8, cfo: 291.68e8, capex: 142.30e8, cur: 'CNY' },
      { year: '2025', date: '2025-12-31', rev: 3323.44e8, cogs: 2939.58e8, op: 194.20e8, ni: 166.00e8, rd: 114.28e8, sga: 99.70e8, ta: 2845.00e8, eq: 852.40e8, cash: 538.60e8, ar: 472.50e8, inv: 468.20e8, ap: 712.40e8, ca: 1625.00e8, cl: 1485.00e8, ppe: 645.20e8, goodwill: 58.40e8, debt: 642.00e8, liab: 1795.00e8, cfo: 248.50e8, capex: 179.00e8, cur: 'CNY' },
    ],
  };

  const REGISTRY = [LUXSHARE];

  function find(sym) {
    if (!sym) return null;
    const cands = [sym.code, sym.code && sym.code.slice(0, 6), sym.hk5 && (sym.hk5 + '.HK')].filter(Boolean);
    for (const d of REGISTRY) {
      if (d.match.some(m => cands.includes(m))) return d;
    }
    return null;
  }

  /* -------------------- 主流港美股分部结构兜底（当东财F10未返回结构化产品名时启用） -------------------- */
  const BUILTIN_SEGMENTS = {
    '0700.HK': {
      period: '2025年报 / 2026Q3 口径', unit: '占比%', source: '腾讯控股财报披露结构',
      items: [
        { name: '增值服务（本土+国际游戏及社交）', rev: 0, share: 48.0, yoy: null, gm: 57.5, note: '高毛利现金牛核心' },
        { name: '金融科技及企业服务（支付/云/AI）', rev: 0, share: 30.6, yoy: null, gm: 47.0, note: '微信生态商业闭环与AI云增量' },
        { name: '营销服务（视频号/搜索/AI广告）', rev: 0, share: 20.3, yoy: null, gm: 56.0, note: 'AI定向提效驱动高增速高毛利' },
        { name: '其他业务', rev: 0, share: 1.1, yoy: null, gm: null, note: '' },
      ],
    },
    '1810.HK': {
      period: '2025年报口径', unit: '占比%', source: '小米集团财报披露结构',
      items: [
        { name: '智能手机', rev: 0, share: 42.0, yoy: null, gm: 12.6, note: '全球前三份额，高端化提升ASP' },
        { name: 'IoT 与生活消费产品', rev: 0, share: 27.0, yoy: null, gm: 20.5, note: '大家电与生态链高毛利扩张' },
        { name: '智能电动汽车及 AI 创新业务', rev: 0, share: 23.0, yoy: null, gm: 19.5, note: '第二增长曲线高速放量' },
        { name: '互联网服务', rev: 0, share: 8.0, yoy: null, gm: 76.0, note: '高毛利流量变现压舱石' },
      ],
    },
    '3690.HK': {
      period: '2025年报口径', unit: '占比%', source: '美团财报披露结构',
      items: [
        { name: '核心本地商业（外卖/到店酒旅/闪购）', rev: 0, share: 74.0, yoy: null, gm: null, note: '即时配送履约网络深护城河' },
        { name: '新业务（小象超市/海外Keeta等）', rev: 0, share: 26.0, yoy: null, gm: null, note: '减亏提效与出海扩张' },
      ],
    },
    'NVDA': {
      period: 'FY2026 披露口径', unit: '占比%', source: 'NVIDIA 10-K / 10-Q 分部结构',
      items: [
        { name: 'Data Center（AI 算力 GPU + 网络）', rev: 0, share: 88.5, yoy: null, gm: null, note: 'Blackwell / Rubin 架构绝对主导全球智算底座' },
        { name: 'Gaming（游戏显卡）', rev: 0, share: 7.5, yoy: null, gm: null, note: '消费级 RTX 基本盘' },
        { name: 'Professional Visualization', rev: 0, share: 2.2, yoy: null, gm: null, note: '工作站与 Omniverse' },
        { name: 'Automotive & Robotics', rev: 0, share: 1.8, yoy: null, gm: null, note: '智驾与物理 AI 机器人长期期权' },
      ],
    },
    'AVGO': {
      period: 'FY2026 披露口径', unit: '占比%', source: 'Broadcom 10-K / 10-Q 分部结构',
      items: [
        { name: 'Semiconductor Solutions（AI ASIC 定制芯片 + 网络交换）', rev: 0, share: 60.0, yoy: null, gm: null, note: '北美云厂定制 XPU 与以太网 AI 交换核心龙头' },
        { name: 'Infrastructure Software（VMware 等基础软件）', rev: 0, share: 40.0, yoy: null, gm: null, note: '高毛利订阅制经常性现金流压舱石' },
      ],
    },
    'AAPL': {
      period: 'FY2026 披露口径', unit: '占比%', source: 'Apple 10-K 分部结构',
      items: [
        { name: 'iPhone', rev: 0, share: 51.0, yoy: null, gm: 36.5, note: '全球高端存量换机与端侧 AI 入口' },
        { name: 'Services（服务生态）', rev: 0, share: 25.0, yoy: null, gm: 74.0, note: '超高毛利经常性利润核心引擎' },
        { name: 'Wearables, Home & Accessories', rev: 0, share: 9.2, yoy: null, gm: null, note: 'AirPods / Watch / Vision 生态闭环' },
        { name: 'Mac', rev: 0, share: 7.8, yoy: null, gm: null, note: '自研 M 芯片周期' },
        { name: 'iPad', rev: 0, share: 7.0, yoy: null, gm: null, note: '平板基本盘' },
      ],
    },
  };

  function builtinSegments(sym, totalRev) {
    if (!sym) return null;
    const hit = BUILTIN_SEGMENTS[sym.code];
    if (!hit) return null;
    const hasRev = typeof totalRev === 'number' && isFinite(totalRev) && totalRev > 0;
    return {
      period: hit.period,
      unit: hasRev ? '亿原币(按占比还原)' : hit.unit,
      source: hit.source,
      items: hit.items.map(x => Object.assign({}, x, {
        rev: hasRev ? +(totalRev / 1e8 * x.share / 100).toFixed(1) : x.share,
      })),
    };
  }

  /* -------------------- 行业自适应定性框架（通用赋能任意 A/HK/US 标的） -------------------- */
  function sectorProfile(sector, industry) {
    const s = ((sector || '') + ' ' + (industry || '')).toLowerCase();
    if (/internet|software|technology services|interactive|media|retail|互联网|软件|传媒|电商/.test(s)) {
      return {
        archetype: '互联网平台 / 软件与数字生态',
        keyDrivers: '活跃用户与变现率(Take Rate)、云/AI 商业化增速、经营杠杆释放与股东回报(回购+分红)',
        moatFocus: '双边网络效应、生态转换成本、数据飞轮与高毛利轻资产下的自由现金流造血能力',
        riskFocus: '竞争格局恶化导致的补贴战、AI 资本开支回报周期拉长、监管与宏观消费疲软',
        valAnchor: '以自由现金流收益率(FCF Yield)、SOTP 分部估值及 NTM PE 历史分位为核心锚点',
      };
    }
    if (/semiconductor|electronic|hardware|computer|telecomm|通信|电子|半导体|科技/.test(s)) {
      return {
        archetype: '硬科技 / 精密制造 / 半导体平台',
        keyDrivers: '研发转化效率、核心客户产品周期、产能利用率、国产/全球供应链份额与 ASP 升级',
        moatFocus: '技术代际领先、深度嵌入大客户研发周期(NPI)以及大规模资本开支形成的良率护城河',
        riskFocus: '下游资本开支/终端周期下行、大客户集中度、技术路线替代与地缘贸易壁垒',
        valAnchor: '成长周期切换期兼顾 NTM PE 与 EV/EBITDA，剔除产能爬坡折旧干扰后看正常化 ROIC',
      };
    }
    if (/consumer|beverage|food|apparel|household|消费|食品|饮料|白酒|家电/.test(s)) {
      return {
        archetype: '品牌消费与渠道龙头',
        keyDrivers: '量价拆分(提价权 vs 销量)、渠道库存健康度、单店/单品效率与下沉/出海扩张',
        moatFocus: '消费者心智品牌溢价、高毛利率 + 高周转驱动的超高 ROE 与负营运资金(先款后货)优势',
        riskFocus: '宏观消费降级、渠道库存积压与价格倒挂、新品类老化与原材料成本上行',
        valAnchor: '以长期稳定自由现金流折现(DCF)、股息率安全垫与 NTM PE 5 年分位为主锚',
      };
    }
    if (/health|pharma|biotech|medical|医药|医疗|生物/.test(s)) {
      return {
        archetype: '医药医疗与创新药械',
        keyDrivers: '核心大单品放量曲线、临床管线兑现与海外 BD 授权、集采出清进度与研发 ROI',
        moatFocus: '专利壁垒、临床审批门槛、学术推广网络与制造合规壁垒',
        riskFocus: '医保控费/集采降价、临床试验失败风险、专利悬崖与研发投入资本化失真',
        valAnchor: '成熟药械看 NTM PE + FCF，创新管线比重高标的须叠加管线风险调整折现(rNPV)视角',
      };
    }
    if (/financ|bank|insur|broker|capital|银行|保险|证券|金融/.test(s)) {
      return {
        archetype: '大金融 / 银行保险机构',
        keyDrivers: '净息差(NIM) / 新业务价值(NBV)、不良率与拨备覆盖率、资本充足率及稳定分红率',
        moatFocus: '低成本负债获取能力、资产定价风控纪律与牌照资本壁垒',
        riskFocus: '利率下行周期息差收窄、信用风险暴露、投资端权益/固收波动与再融资摊薄',
        valAnchor: '以 PB-ROE 回归框架（合理 PB = (ROE − g) / (Ke − g)）与股息率定价为核心锚点',
      };
    }
    if (/energy|material|mining|metal|utilit|industrial|auto|能源|有色|化工|汽车|工业|公用/.test(s)) {
      return {
        archetype: '周期制造 / 能源资源 / 工业龙头',
        keyDrivers: '行业供需格局与产能利用率、单位成本曲线分位、资本开支纪律与产品结构高端化',
        moatFocus: '资源禀赋/低成本曲线位置、规模效应、垂直一体化产业链与逆周期扩张能力',
        riskFocus: '行业产能过剩引发价格战、原材料剧烈波动、高杠杆周期底部现金流承压',
        valAnchor: '警惕景气高点低 PE 陷阱，综合 PB-ROE、重置成本、周期中枢正常化盈利(EPV)与 EV/EBITDA',
      };
    }
    return {
      archetype: '跨市场核心权益标的',
      keyDrivers: '核心主业收入增速、毛利率与费用率剪刀差、资本回报率(ROIC)与自由现金流转化',
      moatFocus: '差异化产品/服务定价权、规模与效率壁垒、稳健资产负债表与持续研发/品牌投入',
      riskFocus: '行业竞争加剧、盈利质量下滑（收现比恶化）、资本开支回报低于 WACC 及估值回撤',
      valAnchor: '结合三情景 DCF、零增长 EPV/PVGO、5 年 NTM 估值分位与同业横截面进行交叉验证',
    };
  }

  /* -------------------- 通用自动深度逻辑引擎（适用于任意 A/HK/US 标的） -------------------- */
  function buildAutoQualitative(ctx) {
    const { sym, name, m, val, score, fund, dossier } = ctx;
    const sp = sectorProfile(fund && fund.sector, fund && fund.industry);
    const fmt1 = v => (v != null && isFinite(v)) ? v.toFixed(1) : '—';
    const fmt2 = v => (v != null && isFinite(v)) ? v.toFixed(2) : '—';
    const fmtPct = v => (v != null && isFinite(v)) ? (v >= 0 ? '+' : '') + v.toFixed(1) + '%' : '—';

    // 如果有旗舰底稿（如立讯精密），直接沿用其机构级定性研究并叠加最新实时指标
    if (dossier) {
      return {
        isDossier: true,
        badge: dossier.badge,
        subtitle: dossier.subtitle,
        archetype: sp.archetype,
        logicChain: dossier.logicChain,
        moat: dossier.moat,
        variantPerception: dossier.variantPerception,
        catalysts: dossier.catalysts,
        risks: dossier.risks,
        falsification: dossier.falsification,
        highlights: dossier.highlights,
      };
    }

    // 针对任意 A/HK/US 标的，基于真实财务与估值数据动态构造买方深度分析框架
    const gmStr = m.gm != null ? fmt1(m.gm) + '%' : '—';
    const roicStr = m.roic != null ? fmt1(m.roic) + '%' : '—';
    const spreadStr = m.roicSpread != null ? fmtPct(m.roicSpread) : '—';
    const revCagrStr = m.revCagr != null ? fmtPct(m.revCagr) : '—';
    const niCagrStr = m.niCagr != null ? fmtPct(m.niCagr) : '—';
    const ocfNiStr = m.ocfToNi != null ? fmt2(m.ocfToNi) + '×' : '—';
    const peStr = val.curPe != null ? fmt1(val.curPe) + '×' : '—';
    const pePctStr = val.pePct != null ? val.pePct + '%' : '—';
    const upsideStr = val.compUpside != null ? fmtPct(val.compUpside) : '—';

    const moatGrade = m.roicSpread != null
      ? (m.roicSpread >= 8 ? '宽护城河 · 显著创造经济增加值' : m.roicSpread >= 2 ? '中等护城河 · 资本回报高于成本' : m.roicSpread >= -2 ? '护城河偏窄 · 回报贴近资本成本' : '资本回报承压 · 需警惕价值毁灭')
      : (m.roe != null && m.roe >= 15 ? '高 ROE 质地' : '盈利质量待验证');

    const growthGrade = m.revYoy != null
      ? (m.revYoy >= 20 ? '高速扩张期' : m.revYoy >= 8 ? '稳健成长通道' : m.revYoy >= 0 ? '温和低速增长' : '周期承压/收缩期')
      : '成长轨迹待补全';

    const valGrade = val.compUpside != null
      ? (val.compUpside >= 20 ? '估值具备显著安全边际' : val.compUpside >= 5 ? '估值合理偏低，赔率占优' : val.compUpside >= -10 ? '估值处于合理均衡区间' : '现价隐含较高预期，安全边际收窄')
      : '请结合多方法估值矩阵综合判断';

    const logicChain = [
      {
        step: 'STEP 01 · 商业模式与护城河',
        title: sp.archetype,
        metric: `毛利率 ${gmStr} · ROIC ${roicStr}`,
        desc: `${moatGrade}。ROIC 相对 WACC 利差为 ${spreadStr}；核心护城河检验聚焦于：${sp.moatFocus}。`,
      },
      {
        step: 'STEP 02 · 成长动能与盈利质量',
        title: `${growthGrade} · 现金流校验`,
        metric: `营收CAGR ${revCagrStr} · 收现比 ${ocfNiStr}`,
        desc: `近数年营收复合增速 ${revCagrStr}、归母净利复合增速 ${niCagrStr}；净利收现比 ${ocfNiStr}，F-Score ${m.fScore != null ? m.fScore + '/9' : '—'}。重点跟踪：${sp.keyDrivers}。`,
      },
      {
        step: 'STEP 03 · 估值锚定与风险收益比',
        title: valGrade,
        metric: `NTM PE ${peStr} (${pePctStr}分位) · 综合空间 ${upsideStr}`,
        desc: `综合 DCF / EPV / 历史分位 / 合理倍数交叉测算，当前隐含预期空间 ${upsideStr}，隐含成长价值占比(PVGO) ${val.pvgo != null ? fmt1(val.pvgo) + '%' : '—'}。${sp.valAnchor}。`,
      },
    ];

    // 量化驱动的五维护城河矩阵
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
    const sPricing = m.gm != null ? clamp(35 + m.gm * 1.1 + (m.gmDelta || 0) * 2, 25, 95) : 60;
    const sCapEff = m.roic != null ? clamp(40 + m.roic * 2.3, 20, 96) : (m.roe != null ? clamp(40 + m.roe * 2.0, 20, 95) : 60);
    const sCash = m.ocfToNi != null ? clamp(45 + Math.min(1.5, m.ocfToNi) * 32 + (m.fcfMargin > 5 ? 10 : 0), 20, 95) : 60;
    const sInno = m.rdRatio != null ? clamp(45 + m.rdRatio * 3.5, 35, 95) : 62;
    const sChain = m.ccc != null ? clamp(82 - m.ccc * 0.25, 25, 95) : 65;
    const lvl = s => s >= 80 ? '极强' : s >= 68 ? '强' : s >= 55 ? '中等' : '偏弱';

    const moat = [
      { dim: '产品定价权与毛利壁垒', score: sPricing, level: lvl(sPricing), desc: `最新毛利率 ${gmStr}（近三年变动 ${m.gmDelta != null ? fmtPct(m.gmDelta) : '—'}），反映产品差异化与成本传导能力。` },
      { dim: '资本回报与超额收益(ROIC)', score: sCapEff, level: lvl(sCapEff), desc: `ROIC ${roicStr} vs WACC ${fmt1(val.wacc * 100)}%，经济利差 ${spreadStr}；ROE ${m.roe != null ? fmt1(m.roe) + '%' : '—'}。` },
      { dim: '自由现金流与造血韧性', score: sCash, level: lvl(sCash), desc: `净利收现比 ${ocfNiStr}，FCF 利润率 ${m.fcfMargin != null ? fmt1(m.fcfMargin) + '%' : '—'}，CapEx/营收 ${m.capexRatio != null ? fmt1(m.capexRatio) + '%' : '—'}。` },
      { dim: '研发投入与迭代护城河', score: sInno, level: lvl(sInno), desc: m.rdRatio != null ? `研发费用率 ${fmt1(m.rdRatio)}%，支撑产品持续迭代与技术/品牌护城河。` : '财报未单列研发费用，建议结合无形资产、品牌费用与资本开支评估壁垒。' },
      { dim: '产业链话语权(现金循环)', score: sChain, level: lvl(sChain), desc: m.ccc != null ? `现金循环周期(CCC) ${Math.round(m.ccc)} 天（DSO ${m.dso != null ? Math.round(m.dso) : '—'} / DIO ${m.dio != null ? Math.round(m.dio) : '—'} / DPO ${m.dpo != null ? Math.round(m.dpo) : '—'} 天），周期越短说明上下游占款能力越强。` : '营运资金明细不完整，请核查应收/存货周转趋势。' },
    ];

    // 动态预期差
    const variantPerception = [];
    if (val.pvgo != null) {
      if (val.pvgo < 15) {
        variantPerception.push({
          consensus: `市场定价隐含极低成长预期（PVGO 仅 ${fmt1(val.pvgo)}%，现价已非常贴近甚至低于零增长盈利能力价值 EPV）。`,
          variant: `若公司核心盈利能力能维持现有中枢而不出现结构性坍塌，现价实质上提供了“免费看涨期权”，任何边际景气企稳或股东回报提升都将触发戴维斯双击。`,
        });
      } else if (val.pvgo > 60) {
        variantPerception.push({
          consensus: `市场对未来成长给予极高溢价（现价中 ${fmt1(val.pvgo)}% 来自未来增长折现 PVGO，零增长 EPV 仅支撑 ${fmt1(100 - val.pvgo)}%）。`,
          variant: `高 PVGO 意味着容错率偏低：一旦单季营收或盈利增速出现边际放缓，估值倍数收缩(杀估值)的冲击往往大于业绩本身。`,
        });
      } else {
        variantPerception.push({
          consensus: `市场给予温和合理的成长溢价（PVGO 约 ${fmt1(val.pvgo)}%，NTM PE 位于近 5 年 ${pePctStr} 分位）。`,
          variant: `超额收益将主要取决于实际业绩能否跑赢一致预期（当前隐含 NTM EPS 增速 ${val.impliedGrowth != null ? fmtPct(val.impliedGrowth) : '—'}）以及 ROIC 能否继续扩张。`,
        });
      }
    }
    if (m.ocfToNi != null && m.ocfToNi < 0.75) {
      variantPerception.push({
        consensus: '表观利润表呈现成长或稳定，市场可能仅按 PE 倍数线性外推。',
        variant: `但经营现金流/归母净利仅 ${ocfNiStr}，应重点排查应收账款扩张、存货备货或高额资本开支是否导致“纸面富贵”。`,
      });
    } else if (m.fcfYield != null && m.fcfYield >= 5) {
      variantPerception.push({
        consensus: '市场按表观增速给予中性或折价估值。',
        variant: `公司自由现金流收益率(FCF Yield)高达 ${fmt1(m.fcfYield)}%，具备强分红与注销式回购底气，现金回报安全垫被低估。`,
      });
    }

    // 催化剂
    const catalysts = [
      { window: fund && fund.nextReleaseDate ? fund.nextReleaseDate : '下一财报窗口', title: '单季财报业绩兑现与指引修正', impact: '高', desc: `核验单季营收与 EPS 是否兑现一致预期（未来 12M 隐含盈利增速 ${val.impliedGrowth != null ? fmtPct(val.impliedGrowth) : '—'}），以及毛利率边际变化。` },
      { window: '未来 1–2 季度', title: '分析师预期修正方向与行业景气拐点', impact: '中高', desc: `跟踪机构盈利预测上下调广度与${sp.keyDrivers}的月度/季度高频验证。` },
      { window: '中期 6–12 个月', title: '资本配置效率（分红/回购/高ROI扩产）', impact: '中', desc: `观察自由现金流是否持续转化为股东回报或高 ROIC 新产能，推动估值中枢向合理区间回归。` },
    ];

    // 风险
    const risks = [
      { level: (m.debtToAsset > 65 || m.netCash < 0 && Math.abs(m.netCash) > (m.cfo || 1) * 3) ? '高' : '中', title: '资产负债表杠杆与再融资风险', desc: `当前资产负债率 ${m.debtToAsset != null ? fmt1(m.debtToAsset) + '%' : '—'}，${m.netCash != null ? (m.netCash >= 0 ? '处于净现金状态，抗风险能力强' : '处于净负债状态，需关注利率与现金流覆盖倍数') : '需核查有息负债期限结构'}。` },
      { level: (val.pePct != null && val.pePct >= 75) ? '高' : '中高', title: '估值分位与预期落空回撤风险', desc: `当前 NTM PE 处近 5 年 ${pePctStr} 分位，叠加行业核心风险：${sp.riskFocus}。` },
      { level: (m.goodwillToEq != null && m.goodwillToEq > 20) ? '高' : '中', title: '资产质量与商誉/减值风险', desc: `商誉占股东权益比例 ${m.goodwillToEq != null ? fmt1(m.goodwillToEq) + '%' : '—'}，应计比率 ${m.accrualRatio != null ? fmt1(m.accrualRatio * 100) + '%' : '—'}，需持续监控存货跌价与应收坏账计提。` },
    ];

    // 可证伪观察点
    const gmFloor = m.gm != null ? Math.max(2, m.gm - 3).toFixed(1) + '%' : '历史均值 −3pct';
    const falsification = [
      { metric: '核心毛利率红线', threshold: `连续 2 季跌破 ${gmFloor}`, meaning: '说明行业竞争格局恶化或产品定价权受损，护城河假设需要重估。' },
      { metric: '单季营收/净利增速', threshold: '连续 2 季低于一致预期 ≥5pct 或转负', meaning: '成长逻辑出现阶段性证伪，高估值/高 PVGO 标的将面临戴维斯双杀。' },
      { metric: '净利收现比 (OCF/NI)', threshold: '年度持续低于 0.75×', meaning: '盈利含金量恶化，需排查回款周期拉长、渠道压货或激进会计确认。' },
      { metric: 'ROIC 与 WACC 利差', threshold: `ROIC 跌破资本成本 (${fmt1(val.wacc * 100)}%)`, meaning: '新增再投资无法创造超额经济价值，应停止给予成长性估值溢价。' },
    ];

    return {
      isDossier: false,
      badge: `${sp.archetype} · 实时全框架解析`,
      subtitle: `基于浏览器端实时财报、杜邦/ROIC、F-Score排雷与五维交叉估值自动生成的机构级基本面研判`,
      archetype: sp.archetype,
      logicChain,
      moat,
      variantPerception,
      catalysts,
      risks,
      falsification,
      highlights: [],
    };
  }

  return { find, sectorProfile, builtinSegments, buildAutoQualitative, LUXSHARE };
})();
