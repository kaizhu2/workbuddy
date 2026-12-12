/* ============================================================================
 * 半导体板块研究 · 数据文件（框架增强版 v2）
 * ----------------------------------------------------------------------------
 * 本版在「真实公开数据版」基础上，融合两份研究框架做系统性增强：
 *   ①《IO资本·2027 中国半导体投资深度分析与展望》—— AI 算力链主题、资本开支传导、
 *      光互连/电源/先进封装、一级市场融资与并购。
 *   ②《美股硬件分析框架 v3》—— 来源分级与标记体系、裁决规则、终局分层传导链、
 *      供需位元对账与满足率、周期削弱度评分卡、订单质量阶梯、证伪五元组、
 *      按盈利形态选估值方法。
 *
 * 数据真实性纪律（首要原则）：
 *  1) 事实数字均来自可核查免费公开源，逐条标注「来源 + 日期 + 口径 + 可靠度」。
 *     可靠度：A=一手（协会/公司公告/官方统计）；B=二手机构转述；C=框架推演/线索。
 *  2) 框架方法推演、情景假设、研究判断一律显式标注，绝不与事实混写。
 *  3) 已剔除网络失真异常增速（如「+149.9%」「+126.6% 至 1.8 万亿美元」）。
 *  4) 付费源（Wind 一致预期/PB 分位、TrendForce 合约价）用免费源代理或明确标注未接入。
 *  5) 同一事实出现口径冲突时，按「裁决规则」默认取保守档并写明翻转条件，禁止相加。
 *
 * 主要来源与采集日：2026-12-12。财务为 2026 三季报，行情/估值为 2026-12-11 收盘。
 * 仅供研究框架演示，不构成投资建议。
 * ==========================================================================*/
window.SECTOR_DATA = {
  meta: {
    name: '半导体板块研究', en: 'Semiconductor Sector Research',
    desc: '融合两份研究框架的多维研究终端：研究方法与数据可信度、AI 算力传导链、供需对账、订单质量与证伪，叠加产业链、景气、价格、公司、国产替代、政策、估值与一致预期。全部数值来自可核查公开源并标注可靠度。',
    asof: '2026-12-12', updated: '2026-12-12',
    footerIntro: '半导体板块研究子终端，覆盖 A 股半导体设计、制造、封测、设备、材料与 EDA 环节，并以全球 AI 硬件链（GPU/HBM/存储/光互连/电源/先进封装）为对照。所有数值标注来源、日期、口径与可靠度（A 一手 / B 二手 / C 推演）；付费数据已用免费源代理或明确标注未接入。',
    sources: [
      {name:'SIA / WSTS', note:'全球半导体销售额（一手）', url:'https://www.semiconductors.org/global'},
      {name:'SEMI', note:'设备/硅片出货/Billings（一手）', url:'https://www.semi.org/en/news-media-press/newsroom'},
      {name:'TrendForce', note:'代工/存储/eSSD 新闻稿（一手）', url:'https://www.trendforce.com/presscenter/news/'},
      {name:'Counterpoint', note:'DRAM/HBM 份额（经媒体转述，二手）', url:'https://www.counterpointresearch.com/'},
      {name:'东方财富数据中心', note:'财务/估值/研报（免费接口，一手财报）', url:'https://data.eastmoney.com/'},
      {name:'新浪财经', note:'A 股行情（一手行情）', url:'https://finance.sina.com.cn/'},
      {name:'DDRWatcher / DRAMeXchange', note:'DRAM 现货价（转述，二手）', url:'https://www.dramx.com/Price/'},
      {name:'海关总署 / 发改委', note:'集成电路进出口与产业政策（一手）', url:'https://www.ndrc.gov.cn/'},
      {name:'美国 BIS', note:'出口管制/实体清单（一手）', url:'https://www.bis.gov/'},
      {name:'研究框架（内部材料）', note:'IO资本2027展望 / 美股硬件框架v3（方法，非事实源）', url:''}
    ],
    updateNote: '行业月度/季度数据按官方新闻稿更新，公司财务随财报季更新，行情/估值/研报为 2026-12-11 收盘快照。每个视图脚注给出来源、日期与口径；「研究判断/框架推演」为逻辑演绎，非事实数据。口径冲突默认取保守档。',
    colorNote: '涨=红、跌=绿（A 股习惯）；可靠度 A=一手、B=二手、C=框架推演/线索；国产化率为渗透率，越高越接近替代目标。',
    disclaimer: '数据来自公开免费来源，仅供研究方法演示，不构成投资建议；付费源替代数据可能与官方授权口径存在差异，以官方披露为准。框架中的评分、阈值、概率均为「作者设定/示意」，不是统计结论或买卖建议。'
  },

  /* 全局口径常量（唯一数据源；口径冲突时并列登记，禁止相加） */
  const: {
    sales2024: 630.5, sales2025: 791.7, sales2025_yoy: 25.6,
    q4_2025: 236.6, dec_2025: 78.9, sales2026E: 1000,
    logic2025: 301.9, logic2025_yoy: 39.9, mem2025: 223.1, mem2025_yoy: 34.8,
    equip2025: 134.7, equip2026E: 182.0, equip2027E: 240.0, equip2028E: 279.0,
    waferQ1_2026: 3275, waferQ2_2026: 3573, waferQ2_2025: 3327,
    icImport2025: 4243.3, icExport2025: 2019,
    /* AI 资本开支：不同口径并列，禁止混用（裁决规则示例） */
    cspCapex2024: 272, cspCapex2025: 465, cspCapex2026E: 957, cspCapex2027E: 1531,
    aiServerShip2026E: 32.2, aiServerShip2027E: 36,
    paywallNote: '说明：Wind/Choice 一致预期与 PB 五年分位为付费数据，本页以东方财富免费研报覆盖家数、PE/PB 当前值作代理，标注「代理指标」。'
  },

  tabs: [
    /* ============ 1. 研究方法（框架新增 · 系统性思考的基石） ============ */
    {
      id:'method', label:'研究方法',
      hero:{eyebrow:'RESEARCH METHOD · RELIABILITY DISCIPLINE',
        title:'先判机制与来源，<em>再看数字</em>',
        lead:'本页把两份研究框架的<em>纪律</em>前置：每个数字都要有<b>来源、日期、口径、可靠度</b>；证据冲突时按<b>裁决规则</b>取默认保守档并写明翻转条件；打分只作证据整理，不给评级、目标价与买卖建议。'},
      blocks:[
        {type:'viewpoint', tag:'十条纪律', sub:'框架共识 · 先记录不判定', items:[
          {tag:'定位', html:'这是<b>研究框架而非投资建议</b>。全文不含目标价、评级、买卖与配置建议；卖方评级/概率仅登记为「作者观点」，不进入结论。'},
          {tag:'可靠度', html:'一手（协会/公司公告/SEC/电话会原文）＞二手机构转述（TrendForce/Counterpoint）＞管理层口径经整理＞第三方线索。同一事实先判断是否同源，再谈「印证」。'},
          {tag:'标记', html:'每个关键数字带标记：<b>【作者推算】【待核实】【单一来源】【非来自材料】【作者观点】</b>；无出处的数字不写，或标【待核实】。'},
          {tag:'裁决', html:'证据冲突且短期无法一手核实时，取<b>默认保守档</b>（更不利于「周期被削弱/缺口扩大」的一档），翻转必须是可观察事件，不能用更多同源二手或观点充当翻转。'},
          {tag:'情景', html:'可写牛/中/熊情景与触发/认错条件，<b>不给概率加权价</b>；打分表每次财报后重填并保留上一版，标注「关键不确定处」。'}
        ]},
        {type:'gradebox',
          grades:[
            {level:'A',name:'一手 / 官方',desc:'行业协会原始新闻稿、公司公告与财报、政府统计、交易所行情。可直接引用为事实底稿。',ex:'SIA/WSTS 销售、SEMI 设备预测、TrendForce 官方稿、东方财富财报原始字段、海关进出口'},
            {level:'B',name:'二手机构转述',desc:'研究机构数据经媒体或第三方转述、卖方研报。可引用但须标来源与「二手」，关键结论尽量找一手交叉。',ex:'Counterpoint 份额经媒体转述、DDRWatcher 现货、大摩/美银 Capex 预测、IO資本整理的市场规模'},
            {level:'C',name:'框架推演 / 线索',desc:'框架自建评分、阈值、概率、单源口述与市场传闻。只作机制示意与观察清单，不作事实，不进入主线结论。',ex:'周期削弱度评分、满足率水分敏感性、2027E 单机 ASP 点估计、结构性短缺推演'}
          ],
          marks:[
            {t:'作者推算',k:'p',d:'由已引数据做的算术推导，推导式写在旁边，非来源原话。'},
            {t:'待核实',k:'w',d:'来源存在但未取得一手原文，或口径存疑，不进主线结论。'},
            {t:'单一来源',k:'a',d:'仅一个来源支持，未找到第二独立来源，先标注再引用。'},
            {t:'作者观点',k:'w',d:'材料作者的评级/目标价/概率，仅登记不采纳。'},
            {t:'非来自材料',k:'o',d:'框架判断或常识性描述，用于机制说明。'}
          ],
          note:'分级与标记体系迁移自《美股硬件分析框架 v3》0.2 与 A25。本站对每个视图的数据来源条给出可靠度；对评分卡、阈值与预测显式标注「框架/研究判断」。'},
        {type:'table', title:'一页纸流程：拿到一个子行业问题的九步', subtitle:'先判断机制 → 再看订单质量 → 再看物理约束 → 最后才谈估值',
          columns:[
            {key:'step',label:'步',align:'left'},
            {key:'q',label:'要回答的问题',align:'left'},
            {key:'ch',label:'本站对应',align:'left'},
            {key:'out',label:'产出',align:'left'},
            {key:'stop',label:'停止/退回条件',align:'left'}
          ],
          rows:[
            {step:'1',q:'时点与来源是否清楚？',ch:'研究方法 · 数据来源条',out:'来源—日期—可靠度清单',stop:'仅单一线索级来源→标【待核实】，不进结论'},
            {step:'2',q:'是「配件」还是「KPI 变量」？',ch:'AI 传导链',out:'规格是否决定客户 token 成本的一句话',stop:'纯配件→退回传统周期框架'},
            {step:'3',q:'价格怎么定？有无长约/预付？',ch:'价格追踪 · 供需对账',out:'现货/合约/长约三层价格 + 五要素',stop:'价格机制说不清→后续章节不读'},
            {step:'4',q:'供需账对得上吗？',ch:'供需对账',out:'按年对齐的对账表 + 裁决分歧年',stop:'任一年供给增速≥需求→周期命题弱化'},
            {step:'5',q:'订单处于质量阶梯哪一级？',ch:'订单与盈利质量',out:'backlog→合同→RPO→预付款的位置',stop:'RPO 收敛或预付款返还→回到第 3 步'},
            {step:'6',q:'壁垒/景气度/基本面信号？',ch:'产业链图谱 · 核心公司',out:'壁垒五问 + 景气面板各一段',stop:'认证体系被打破或客户即裁判→回到第 5 步'},
            {step:'7',q:'盈利质量如何？',ch:'订单与盈利质量',out:'经营现金流→净利桥 + 融资时间线',stop:'差距与股价正相关→必须单列'},
            {step:'8',q:'最能推翻结论的证据？',ch:'催化与证伪',out:'触发信号→被推翻命题→重做章节',stop:'触发信号出现→逐章重做，不写买卖动作'},
            {step:'9',q:'记录与更新',ch:'各视图脚注',out:'打分/日历/缺口落档，保留上一版',stop:'每次财报后整页重做'}
          ],
          note:'流程迁移自框架 0.3，章节名替换为本网站对应视图。'},
        {type:'prose', title:'30 秒自检（读完任一结论后问自己）', html:
          '<p>（1）这个数字有没有第二个独立来源？（2）这是<b>价格水平</b>还是<b>价格变化率</b>？（3）这是订单、合同还是已收现金？（4）这份利润有多少来自一次性收益、摊销或税？（5）如果最不利的证据明天出现，我需要重做哪一章？</p>'
          +'<p style="color:#6b7580;font-size:11px">本页为研究方法说明，不含任何事实行情数字；所有具体数值见后续视图，均带来源与可靠度标注。</p>'}
      ]
    },

    /* ============ 2. 板块总览 ============ */
    {
      id:'overview', label:'板块总览',
      hero:{
        eyebrow:'SEMICONDUCTOR · SECTOR OVERVIEW',
        title:'半导体：<em>AI 驱动上行 + 国产替代双击</em>',
        lead:'SIA/WSTS 数据显示 <b>2025 年全球半导体销售额 7917 亿美元、同比 +25.6%</b> 创历史新高；TrendForce 将 <b>2026 年九大云厂商资本开支上修至 9570 亿美元、同比 +106%</b>。研究以<b>景气位置 × 国产化率 × 盈利质量</b>为核心，成对呈现多空信号。',
        kpis:[
          {label:'全球半导体销售额(2025)', num:791.7, unit:'十亿美元', digits:1, sub:'同比 +25.6%｜SIA/WSTS · A'},
          {label:'设备销售(2026E)', num:182.0, unit:'十亿美元', digits:1, sub:'同比 +35.1%｜SEMI · A'},
          {label:'九大CSP资本开支(2026E)', num:957, unit:'十亿美元', digits:0, sub:'同比 +106%｜TrendForce · B'},
          {label:'存储现货(12月)', pct:-6.6, digits:1, sub:'DDR5 月环比｜DDRWatcher · B'}
        ]
      },
      blocks:[
        {type:'viewpoint', tag:'核心观点', sub:'多空成对呈现（研究判断）', items:[
          {tag:'多头', html:'SIA 确认 <b>2025 全球销售 +25.6%</b>、逻辑(+39.9%)与存储(+34.8%)双轮驱动；SEMI 预计 <b>2026 设备销售 +35.1%</b>，AI 算力/HBM/先进封装是主引擎（来源：SIA 2026-02-06、SEMI 2026-12-09）。'},
          {tag:'空头', html:'存储<b>现货价已转跌</b>（DDR5 近一月 -6.6%），而 3Q26 企业级 SSD 合约价仍环比 +20%——合约与现货背离；TrendForce 提示 4Q26 中国需求走弱、AI 服务器出货增速(+32%)显著低于 Capex 金额增速(+106%)，含价格通胀成分。'},
          {tag:'结构性', html:'Counterpoint 3Q26 DRAM 营收同比 +369%，HBM 份额 SK 44%/三星 35%/美光 21%（三星持续追赶）；代工台积电份额升至 74%，环节高度分化，须用产业链视角而非单一总量判断。'},
          {tag:'替代', html:'外部限制倒逼供应链自主，<b>设备、材料、EDA</b>国产化率提升是政策与订单双驱动主线；中芯 3Q26 代工份额 5.1%、长鑫 DRAM 份额 9%（来源：TrendForce/Counterpoint 转述）。'}
        ]},
        {type:'sourcebar', items:[
          {label:'全球销售额', src:'SIA / WSTS 2026-02-06 新闻稿', date:'2025 年报', level:'free', grade:'A'},
          {label:'设备销售预测', src:'SEMI 2026-12-09 年终预测', date:'2026E', level:'free', grade:'A'},
          {label:'CSP资本开支', src:'TrendForce 2026-10（经格隆汇/金融界转述）', date:'2026E', level:'proxy', grade:'B'},
          {label:'DRAM/HBM份额', src:'Counterpoint 2026-12-10（经媒体转述）', date:'3Q26', level:'proxy', grade:'B'},
          {label:'公司财务', src:'东方财富数据中心', date:'2026Q3', level:'free', grade:'A'},
          {label:'存储现货', src:'DDRWatcher / 199IT 转述', date:'2026-12-09', level:'proxy', grade:'B'}
        ]},
        {type:'table', title:'产业链环节景气与估值', subtitle:'A股样本中位数｜财务 2026Q3、估值 2026-12-11 · 一手财报',
          columns:[
            {key:'seg',label:'环节',align:'left'},
            {key:'n',label:'样本',unit:'家'},
            {key:'yoy',label:'营收YoY中位',unit:'%',type:'pct',digits:1},
            {key:'gm',label:'毛利率中位',unit:'%',digits:1},
            {key:'pe',label:'PE(TTM)中位',unit:'×',digits:1},
            {key:'pb',label:'PB中位',unit:'×',digits:2},
            {key:'view',label:'景气',type:'tag',tone:'tone'}
          ],
          rows:[
            {seg:'AI算力/先进封装',n:1,yoy:106.8,gm:56.5,pe:151.1,pb:41.65,view:'高景气',tone:'hot'},
            {seg:'IC设计',n:6,yoy:43.6,gm:55.2,pe:41.1,pb:3.66,view:'分化',tone:'good'},
            {seg:'半导体材料',n:2,yoy:36.6,gm:24.8,pe:35.8,pb:6.86,view:'复苏',tone:'good'},
            {seg:'EDA/IP',n:2,yoy:30.2,gm:59.5,pe:null,pb:13.68,view:'亏损/高估',tone:'warn'},
            {seg:'半导体设备',n:3,yoy:23.7,gm:40.4,pe:65.7,pb:8.88,view:'高景气',tone:'hot'},
            {seg:'晶圆制造',n:2,yoy:17.5,gm:21.9,pe:92.9,pb:4.51,view:'复苏',tone:'good'},
            {seg:'封测',n:1,yoy:8.0,gm:16.0,pe:44.8,pb:3.38,view:'温和',tone:''}
          ],
          note:'<b>来源：</b>东方财富数据中心（营收/毛利率 2026Q3 累计、PE(TTM)/PB 2026-12-11），17 家 A 股样本按主营归类，可靠度 A。<b>口径：</b>中位数统计；EDA/IP 含亏损公司，PE 中位不适用。<b>非示例数据。</b>'},
        {type:'chart', id:'segperf', title:'各环节营收 YoY 中位数', subtitle:'2026Q3 累计｜红涨绿跌｜东方财富 · A', height:320,
          x:['AI算力','IC设计','材料','EDA/IP','设备','制造','封测'],
          series:[{name:'营收YoY中位%',type:'bar',data:[106.8,43.6,36.6,30.2,23.7,17.5,8.0],colorBySign:true,barWidth:'48%'}],
          yAxes:[{name:'%'}], csv:[['环节','营收YoY中位%'],['AI算力',106.8],['IC设计',43.6],['材料',36.6],['EDA/IP',30.2],['设备',23.7],['制造',17.5],['封测',8.0]],
          note:'来源：东方财富 2026Q3 财报，17 家样本按环节取中位数。数据日期 2026-12-12 采集。'}
      ]
    },

    /* ============ 3. AI算力传导链（框架新增） ============ */
    {
      id:'aitrans', label:'AI算力传导链',
      hero:{eyebrow:'AI SEMI ENDGAME · TRANSMISSION CHAIN',
        title:'从 token 需求到<em>利润池</em>的传导链',
        lead:'融合《IO资本2027》算力链与《美股硬件框架》终局分层：判断一个环节是「<b>KPI 变量</b>」（规格直接决定 token 成本、可收租）还是「<b>配件</b>」（退回传统周期）。每一环配上可核查的真实数据锚点。'},
      blocks:[
        {type:'flowchain', title:'传导链：需求 → 芯片 → 存储 → 互连 → 电力 → 利润池', subtitle:'角色标注为框架判断；数据锚点为真实公开数据',
          nodes:[
            {name:'token / Agent需求',role:'kpi',desc:'推理调用量与 Agent 渗透是一切算力的起点；价格下行但调用量上升时，硬件需求仍可上行（杰文斯式机制类比，非必然律）。',data:'AI服务器出货 2026E +32.2%、2027E +36%',src:'TrendForce 2026-10 · B'},
            {name:'GPU / ASIC',role:'kpi',desc:'平台方是「客户即裁判」，同时认证多家供应；毛利率与代际规格是护城河观察点。',data:'台积电 3Q26 代工份额 74%、营收 $46.7B(+16.2% QoQ)',src:'TrendForce 2026-12-10 · A'},
            {name:'HBM',role:'kpi',desc:'token 吞吐 ≈ HBM 容量 × 带宽，规格直接改变客户 token/s，是最典型的 KPI 变量；但「难替代」不等于「厂商收走租金」。',data:'3Q26 HBM 份额：SK 44%/三星 35%/美光 21%',src:'Counterpoint 2026-12-10 · B'},
            {name:'DRAM / NAND·eSSD',role:'kpi',desc:'KV cache 卸载推动企业级 SSD；存储位元供给受 HBM「位元税」挤压，价格不能孤立看。',data:'3Q26 DRAM 营收 +369% YoY；eSSD Top5 营收 $55.69B(+48.2% QoQ)',src:'Counterpoint / TrendForce · B/A'},
            {name:'光互连 / 网络',role:'kpi',desc:'Scale-up 柜内偏铜、Scale-out 光电，CPO 分层推进；规格升级决定集群有效带宽。',data:'网络侧光进铜退（IO资本主题，规模预测为二手）',src:'IO资本2027 · C（预测）'},
            {name:'电力 / 散热',role:'kpi',desc:'并网与配电是硬天花板；有芯片无电则产能闲置。800V HVDC/SST 价值量随架构变化。',data:'AI 数据中心电力约束为主题判断（框架 A21/B12）',src:'研究框架 · C（推演）'},
            {name:'利润池分配',role:'acc',desc:'价格上行≠利润上移：中游集成/光模块承担成本，上游存储与核心元器件获得收入；买方 FCF 恶化是隐性杠杆。',data:'Meta 3Q26 FCF -$21.2 亿（上市首次转负）',src:'Meta 财报经媒体转述 2026-10 · B'}
          ],
          note:'「角色」标签与机制链条为框架判断（C 类，非事实）；每个节点下方数据锚点为真实公开数据并标来源与可靠度。KPI 变量=规格决定客户 token 成本；配件=可被替代且不改变 token 成本时退回传统周期。'},
        {type:'chart', id:'cspCapex', title:'九大 CSP 资本开支（金额口径）', subtitle:'十亿美元｜2024-2025 Actual、2026-2027 Forecast｜TrendForce · B', height:340,
          x:['2024','2025','2026E','2027E'],
          series:[
            {name:'资本开支(十亿$)',data:[272,465,957,1531],color:'#2b5f8a',area:0.10},
            {name:'同比%',type:'line',yAxisIndex:1,data:[null,70.96,105.81,60.0],color:'#c8322b'}
          ],
          yAxes:[{name:'十亿美元'},{name:'同比%'}],
          csv:[['年份','资本开支(十亿$)','同比%'],['2024',272,''],['2025',465,70.96],['2026E',957,105.81],['2027E',1531,60.0]],
          note:'<b>来源：</b>TrendForce 2026-10 报告（经格隆汇/金融界 2026-10-27 转述，可靠度 B）：九大 CSP 2024=$272B、2025=$465B、2026E=$957B(+106%)、2027E=$1.531T(+60%)。<b>口径警示：</b>此为「金额」口径，同期 AI 服务器「出货量」增速仅 +32.2%/+36%，约 70pp 差额来自价格通胀与单机配置提升，<b>不可把金额增速当作算力实物量增速</b>。'},
        {type:'grid2', blocks:[
          {type:'viewpoint', tag:'双市场定价', sub:'框架 A13.8 · 机制判断', items:[
            {tag:'市场A', html:'<b>AI 服务价</b>（API token/订阅）：模型竞争下 token 价格趋下行，可用 $/百万 token 观察。'},
            {tag:'市场B', html:'<b>算力设施价</b>（GPU/HBM/封装/电力）：紧缺时租金与组件价可坚挺，与 token 价<b>可以分叉</b>，不必同向。'},
            {tag:'证伪', html:'若 token 指数与固定口径 GPU 租金同步下行、且利用率/合同毛利走弱，则「分叉」命题弱化，需重做传导链。'}
          ]},
          {type:'viewpoint', tag:'需求真 ≠ 付得起', sub:'框架 A8.8 · 机制判断', items:[
            {tag:'信号', html:'Meta 3Q26 营收 $646 亿(+26%)但 <b>FCF -21.2 亿</b>（首次转负），随后筹措 $950 亿融资；谷歌长期债务 $465 亿→$982 亿。'},
            {tag:'含义', html:'扩张由经营现金流转向外部债务/股权融资；「卖方出资协助买方筹资」（NVDA/AMD/AVGO 各认购至多 $50 亿）在以往周期罕见。'},
            {tag:'纪律', html:'需求真实与买方能否按旧融资成本扩容是<b>两条独立观察线</b>，禁止用一条恶化单独翻转另一条。'}
          ]}
        ]},
        {type:'sourcebar', items:[
          {label:'CSP资本开支', src:'TrendForce 2026-10（媒体转述）', date:'2026E/2027E', level:'proxy', grade:'B'},
          {label:'代工份额', src:'TrendForce 2026-12-10 新闻稿', date:'3Q26', level:'free', grade:'A'},
          {label:'DRAM/HBM份额', src:'Counterpoint 2026-12-10（媒体转述）', date:'3Q26', level:'proxy', grade:'B'},
          {label:'传导链机制', src:'美股硬件框架v3 A13/A8.8 + IO资本2027', date:'方法', level:'judge', grade:'C'}
        ]}
      ]
    },

    /* ============ 4. 产业链图谱 ============ */
    {
      id:'chain', label:'产业链图谱',
      hero:{eyebrow:'VALUE CHAIN MAP', title:'半导体产业链 <em>全景图谱</em>',
        lead:'上游设备材料 → 中游设计制造 → 下游封测应用，定位<b>全球龙头（对标）与 A 股代表公司</b>。财务为真实财报，全球龙头为公开产业常识梳理；国产化率为公开定性口径。'},
      blocks:[
        {type:'chainmap', segments:[
          {id:'equip',name:'上游 · 设备',color:'#2b5f8a',subs:[
            {name:'刻蚀/薄膜/量测',global:'应用材料 · 泛林 · 东京电子',cn:'北方华创 · 中微公司 · 拓荆科技',rate:'刻蚀/清洗替代较高',
             note:'北方华创 2026Q3 营收 314.7 亿(+15.3%)、毛利率 39.4%；中微 103.3 亿(+28.1%)。来源：东方财富 2026Q3 · A'},
            {name:'光刻',global:'ASML · 尼康 · 佳能',cn:'上海微电子(未上市)',rate:'EUV 受限、成熟制程突破',
             note:'先进制程 EUV 禁运，国内以多重曝光实现 14nm 及以上量产。来源：国家发改委 2026-09-16 · A'}
          ]},
          {id:'mat',name:'上游 · 材料',color:'#a9812f',subs:[
            {name:'硅片/光刻胶/电子特气/CMP',global:'信越 · SUMCO · JSR',cn:'沪硅产业 · 安集科技 · 雅克科技',rate:'中高端胶突破、EUV胶缓慢',
             note:'沪硅产业 2026Q3 营收 36.4 亿(+37.7%)但毛利率 -6.4%（爬坡期）；安集 24.5 亿(+35.4%)、毛利率 56.1%。来源：东方财富 2026Q3 · A'}
          ]},
          {id:'design',name:'中游 · 设计',color:'#5b4a8a',subs:[
            {name:'AI算力/CPU/CIS/存储/模拟',global:'英伟达 · AMD · 高通',cn:'寒武纪 · 海光 · 豪威 · 兆易 · 圣邦',rate:'分化，模拟/功率替代推进',
             note:'寒武纪 2026Q3 营收 95.3 亿(+106.8%)；海光 149.5 亿(+57.6%)；豪威 221.5 亿(+1.7%)。来源：东方财富 2026Q3 · A'}
          ]},
          {id:'mfg',name:'中游 · 制造',color:'#c8322b',subs:[
            {name:'晶圆代工/功率IDM',global:'台积电 · 三星 · 格芯',cn:'中芯国际 · 华虹 · 士兰微',rate:'成熟制程规模化、先进制程受限',
             note:'中芯 3Q26 全球代工份额 5.1%(TrendForce)；2026Q3 营收 606.2 亿(+22.4%)、毛利率 25.6%(东方财富)。'}
          ]},
          {id:'pkg',name:'下游 · 封测',color:'#2f7d7a',subs:[
            {name:'封装测试/先进封装',global:'日月光 · 安靠',cn:'长电科技 · 通富微电 · 华天科技',rate:'接近国际先进、Chiplet 突围',
             note:'长电科技 2026Q3 营收 309.5 亿(+8.0%)、毛利率 16.0%。先进封装为 IO资本2027 主线（Yole 规模预测属二手，见「硬件主题」）。来源：东方财富 · A'}
          ]},
          {id:'eda',name:'支撑 · EDA/IP',color:'#96701f',subs:[
            {name:'EDA 工具/IP 授权',global:'Synopsys · Cadence · ARM',cn:'华大九天 · 芯原股份',rate:'点工具突破、全流程差距大',
             note:'华大九天 2026Q3 营收 9.6 亿(+19.3%)、毛利率 88.9%；芯原 31.8 亿(+41.1%)仍亏损。来源：东方财富 2026Q3 · A'}
          ]}
        ],
        note:'全球龙头与国内代表公司为公开产业常识梳理；财务数值为真实财报（东方财富 2026Q3 · A）。国产化率采用定性口径（发改委 2026-09-16、SEMI），精确百分比需协会/研报授权，本站不虚构。'},
        {type:'chart', id:'gmcmp', title:'各环节代表公司毛利率', subtitle:'2026Q3｜盈利质量｜东方财富 · A', height:340,
          x:['华大九天','澜起','兆易','安集','寒武纪','海光','拓荆','中微','北方华创','豪威','中芯','长电','沪硅'],
          series:[{name:'毛利率%',type:'bar',data:[88.9,66.2,66.2,56.1,56.5,56.6,41.7,40.4,39.4,29.2,25.6,16.0,-6.4],colorBySign:true,barWidth:'55%'}],
          yAxes:[{name:'%'}], csv:[['公司','毛利率%'],['华大九天',88.9],['澜起',66.2],['兆易',66.2],['安集',56.1],['寒武纪',56.5],['海光',56.6],['拓荆',41.7],['中微',40.4],['北方华创',39.4],['豪威',29.2],['中芯',25.6],['长电',16.0],['沪硅',-6.4]],
          note:'来源：东方财富 2026Q3 财报（销售毛利率）。沪硅产业处产能爬坡期，毛利率为负。'},
        {type:'viewpoint', tag:'图谱结论', sub:'价值量错配（研究判断 · C）', items:[
          {tag:'高价值低替代', html:'<b>设备、材料、EDA</b>国产化率相对低但价值量高，是替代主战场，业绩弹性大（设备样本营收中位 +23.7%）。'},
          {tag:'高替代稳现金流', html:'<b>封测、制造</b>替代率高、竞争充分，更多是周期属性，关注产能利用率与价格（封测 YoY 中位 +8.0%）。'},
          {tag:'算力新变量', html:'<b>HBM/先进封装</b>是 AI 时代增量环节；但需区分「技术难替代」与「厂商能收租」，后者取决于客户议价（框架 A13.7 警示）。'}
        ]}
      ]
    },

    /* ============ 5. 景气周期 ============ */
    {
      id:'cycle', label:'景气周期',
      hero:{eyebrow:'CYCLE TRACKER', title:'半导体景气周期 <em>跟踪</em>',
        lead:'全球销售额、硅片出货、设备 Billings 与库存/价格，判断<b>周期位置</b>。半导体强周期，<b>领先指标（价格、库存、Billings）比利润更重要</b>。周期位置为研究判断，非事实。'},
      blocks:[
        {type:'cyclegauge', position:2, score:72, asof:'2026-12-12',
          labels:['底部','复苏','上行中后段','顶部'], color:'#c8322b',
          signals:[
            {name:'全球销售额同比', value:'+25.6%', dir:'up', src:'SIA 2025 年报 · A'},
            {name:'设备 Billings 同比', value:'+45%', dir:'up', src:'SEMI 2026Q3 · A'},
            {name:'硅片出货同比', value:'+13.4%', dir:'up', src:'SEMI 2026Q3 · A'},
            {name:'存储现货价', value:'转跌 -6.6%', dir:'down', src:'DDRWatcher 12月 · B'}
          ],
          note:'周期位置「上行中后段」为<b>研究判断</b>（C 类，非事实数据）：3 项领先/同步指标向上，但存储现货转跌提示动能边际放缓。判断日期 2026-12-12。'},
        {type:'chart', id:'globalSales', title:'全球半导体销售额', subtitle:'年度十亿美元 + 同比｜SIA/WSTS · A', height:360,
          x:['2024','2025','2026E'],
          series:[
            {name:'销售额(十亿$)',data:[630.5,791.7,1000],color:'#2b5f8a',area:0.10},
            {name:'同比%',type:'line',yAxisIndex:1,data:[19.3,25.6,26.3],color:'#c8322b'}
          ],
          yAxes:[{name:'十亿美元'},{name:'同比%'}],
          csv:[['年度','销售额(十亿$)','同比%'],['2024',630.5,19.3],['2025',791.7,25.6],['2026E',1000,26.3]],
          note:'<b>来源：</b>SIA 2026-02-06 新闻稿（2024 总额 6305 亿、2025 总额 7917 亿 +25.6%；2026 预计约 1 万亿美元）；2024 同比 19.3% 由历年数据推算【作者推算】。2026E 为预测值。<b>已剔除</b>网络失真值。'},
        {type:'grid2', blocks:[
          {type:'chart', id:'wafer', title:'全球硅片出货量', subtitle:'百万平方英寸｜SEMI SMG · A', height:310,
            x:['2025Q2','2026Q1','2026Q2'],
            series:[{name:'硅片出货(MSI)',type:'bar',data:[3327,3275,3573],color:'#2b5f8a',barWidth:'46%'}],
            yAxes:[{name:'百万平方英寸',min:3000,max:3800}],
            csv:[['季度','硅片出货(MSI)'],['2025Q2',3327],['2026Q1',3275],['2026Q2',3573]],
            note:'来源：SEMI Silicon Manufacturers Group 季报（2026Q2 = 3573 MSI，同比 +7.4%、环比 +9.1%；2026Q3 同比 +13.4%）。'
          },
          {type:'chart', id:'equip', title:'全球半导体设备销售额', subtitle:'十亿美元｜SEMI 年终预测 · A', height:310,
            x:['2025','2026E','2027E','2028E'],
            series:[
              {name:'设备销售额',data:[134.7,182.0,240.0,279.0],color:'#5b4a8a',area:0.08},
              {name:'同比%',type:'line',yAxisIndex:1,data:[null,35.1,31.9,16.3],color:'#c8322b'}
            ],
            yAxes:[{name:'十亿美元'},{name:'同比%'}],
            csv:[['年度','设备销售额(十亿$)','同比%'],['2025',134.7,''],['2026E',182,35.1],['2027E',240,31.9],['2028E',279,16.3]],
            note:'来源：SEMI《年终全球半导体设备预测》2026-12-09。2025 年 1347 亿创纪录；WFE 2026E 1567 亿(+34.1%)、测试设备 177 亿(+50.8%)。'
          }
        ]},
        {type:'viewpoint', tag:'周期判断', sub:'位置与方向（研究判断 · C）', items:[
          {tag:'位置', html:'销售额创历史新高、设备 Billings 同比 +45%、硅片 +13.4%，景气处<b>上行中后段</b>；但存储现货转跌、CSP Capex 金额与出货量增速背离，动能边际放缓。'},
          {tag:'驱动', html:'<b>AI 算力（GPU/HBM/先进封装）</b>为核心增量；SEMI 预计 2026 年 DRAM 设备 +65%、NAND 设备 +56.3%。'},
          {tag:'风险', html:'高基数下增速或边际放缓；<b>现货与合约价背离</b>是典型顶部信号之一，需警惕库存回补结束与产能过热（框架 A8.7「生产性泡沫」观察项）。'}
        ]}
      ]
    },

    /* ============ 6. 供需对账（框架新增） ============ */
    {
      id:'balance', label:'供需对账',
      hero:{eyebrow:'SUPPLY / DEMAND RECONCILIATION',
        title:'存储供需账与<em>周期削弱度</em>',
        lead:'框架 A14 的核心工具：把位元供给（晶圆增量 × 位元密度增量 − HBM 位元税）与分项需求放进同一张表，用<b>满足率</b>代替价格斜率做景气先行指标。本节的数据锚点为真实公开数据，评分卡与阈值标注为框架推演。'},
      blocks:[
        {type:'viewpoint', tag:'读本节前', sub:'事实与推演分开', items:[
          {tag:'事实锚点', html:'Counterpoint 3Q26 DRAM 营收 <b>+369% YoY / +26% QoQ</b>；份额三星 38%、SK 29%、美光 21%、长鑫 9%；HBM 份额 SK 44%、三星 35%、美光 21%（媒体转述，B）。'},
          {tag:'口径警示', html:'框架原文提示：份额须拆「HBM 总体 vs HBM4」「收入 vs 出货 vs 位元」「季度 vs 年度」，口径不可混用；已撤回「CPU 侧 DRAM 80EB」等无一手出处的外推。'},
          {tag:'推演部分', html:'下方评分卡分值、满足率水分敏感性均为<b>框架作者设定（C 类，示意）</b>，不是统计结论，用于组织证据，不用于排序买卖。'}
        ]},
        {type:'table', title:'位元供需对账框架（示例口径）', subtitle:'供给=晶圆×密度−HBM位元税；框架推演部分标 C，真实锚点标 A/B',
          columns:[
            {key:'item',label:'项目',align:'left'},
            {key:'side',label:'侧',align:'left'},
            {key:'val',label:'值/口径',align:'left'},
            {key:'src',label:'来源',align:'left'},
            {key:'grade',label:'可靠度',type:'tag',tone:'tone'}
          ],
          rows:[
            {item:'DRAM 营收增速(3Q26)',side:'需求侧',val:'+369% YoY / +26% QoQ',src:'Counterpoint 2026-12-10 转述',grade:'二手',tone:''},
            {item:'DRAM 行业位元增速',side:'供给侧',val:'约 24%（晶圆~14% × 密度~9%）',src:'框架memory_topdown（无一手出处）',grade:'推演',tone:'warn'},
            {item:'HBM 位元税',side:'供给侧',val:'HBM3E ~3×、HBM4 ~4× 晶圆',src:'框架多源转述（独立来源数 3，均无原始出处）',grade:'推演',tone:'warn'},
            {item:'企业级 SSD 合约价(3Q26)',side:'价格',val:'环比 +约 20%',src:'TrendForce 2026-12-07 新闻稿',grade:'一手',tone:'hot'},
            {item:'满足率（名义）',side:'景气指标',val:'原厂 50–70%、HBM 约 60%',src:'框架 samsung_ir / skhynix_deep（管理层口径）',grade:'推演',tone:'warn'},
            {item:'满足率（JPM 隐含）',side:'景气指标',val:'缺口 -20%/-19%/-16% → 约 80–84% 满足',src:'框架引 JPM 卖方研报（C 级）',grade:'推演',tone:'warn'},
            {item:'长鑫 DRAM 份额(3Q26)',side:'供给侧',val:'9%（去年同期 5%）',src:'Counterpoint 2026-12-10 转述',grade:'二手',tone:''}
          ],
          note:'<b>裁决：</b>名义满足率 50–70% 与 JPM 隐含 80–84% 差约 20pp，框架默认「承认重复下单水分、真实满足率可能仍 <85%」，周期长度用区间而非点估计；翻转条件=厂商披露去重方法或 JPM 公开需求定义可与厂商口径对齐。'},
        {type:'scorecard', title:'周期削弱度评分卡', subtitle:'四条件各 0/0.5/1 分、满分 4｜框架作者量化（C 类，示意，不作排序）', max:4,
          items:[
            {name:'HBM · 3.5/4',score:3.5,evidence:'60–70% 产能入 LTA、有预付款；规格按客户定制（定制化✓/结构性✓/迭代✓/扩产难度✓）',counter:'价格带下限条款弱、客户可延迟提货',observe:'LTA 覆盖比例、预付款、退出条款'},
            {name:'DRAM · 2.5/4',score:2.5,evidence:'token×渗透带来结构性需求；每代规格提升',counter:'2028 新厂产能集中释放挑战供给难度（扩产难度项给低分）',observe:'位元对账表、新厂日历、CXMT 产能'},
            {name:'NAND · 1.4/4',score:1.4,evidence:'企业级 SSD 受 Agentic AI 推理驱动',counter:'客户端商品化、周期性更强',observe:'eSSD vs client 合约价分列'},
            {name:'用途限制',score:0,evidence:'评分只用于「正常化净利率」一臂',counter:'不得再输入稳态倍数（切断循环，A6.v2）',observe:'正常化利润率敏感性表'}
          ],
          note:'分值迁移自框架 A14.5（memory_topdown 量化：HBM 3.5、DRAM 2.5、NAND 1.4），为框架作者量化，非事实、非预测，不做加总排序；末项「用途限制」为方法纪律说明（不计分）。<b>关键不确定处：</b>去周期依赖 CXMT 受限等政策假设；框架 v3 已把总分用途限定为「正常化净利率一臂」。'},
        {type:'grid2', blocks:[
          {type:'chart', id:'hbmShare', title:'HBM 营收份额（3Q26）', subtitle:'%｜Counterpoint 经媒体转述 · B', height:300,
            x:['SK海力士','三星','美光'],
            series:[{name:'HBM份额%',type:'bar',data:[44,35,21],color:'#5b4a8a',barWidth:'46%'}],
            yAxes:[{name:'%'}], csv:[['厂商','HBM份额%'],['SK海力士',44],['三星',35],['美光',21]],
            note:'来源：Counterpoint 2026-12-10（经 17173 等媒体转述，B）。三星份额自去年同期 23% 升至 35%，一家独大格局削弱；三家均已产生 HBM4 收入。'},
          {type:'chart', id:'dramShare', title:'DRAM 营收份额（3Q26）', subtitle:'%｜含 HBM｜Counterpoint 经媒体转述 · B', height:300,
            x:['三星','SK海力士','美光','长鑫','南亚科','其他'],
            series:[{name:'DRAM份额%',type:'bar',data:[38,29,21,9,2,2],color:'#2b5f8a',barWidth:'46%'}],
            yAxes:[{name:'%'}], csv:[['厂商','DRAM份额%'],['三星',38],['SK海力士',29],['美光',21],['长鑫',9],['南亚科',2],['其他',2]],
            note:'来源：Counterpoint 2026-12-10（媒体转述，B）。长鑫存储 9%（环比 10%、同比 5%）——国产存储份额提升的公开锚点。'}
        ]},
        {type:'sourcebar', items:[
          {label:'DRAM/HBM份额', src:'Counterpoint 2026-12-10（媒体转述）', date:'3Q26', level:'proxy', grade:'B'},
          {label:'eSSD合约价', src:'TrendForce 2026-12-07 新闻稿', date:'3Q26', level:'free', grade:'A'},
          {label:'位元对账/满足率', src:'美股硬件框架v3 A14（作者推算/单源）', date:'方法', level:'judge', grade:'C'}
        ]}
      ]
    },

    /* ============ 7. 价格追踪 ============ */
    {
      id:'price', label:'价格追踪',
      hero:{eyebrow:'PRICE TRACKER', title:'存储与代工价格 <em>高频追踪</em>',
        lead:'DRAM/NAND 现货与合约价背离是<b>本轮周期关键信号</b>。合约价仍涨（3Q26 eSSD 合约环比 +20%），但现货已转跌；热表红涨绿跌，标注日期与可靠度。'},
      blocks:[
        {type:'heattable', title:'存储价格热力表', subtitle:'红涨绿跌｜现货截至 2026-12-09、合约价为公开转述口径',
          columns:[
            {key:'prod',label:'产品/口径',align:'left'},
            {key:'price',label:'最新价',unit:'$',digits:2},
            {key:'w',label:'周环比',unit:'%',type:'heat',digits:1},
            {key:'m',label:'月环比',unit:'%',type:'heat',digits:1},
            {key:'q',label:'季环比/涨幅',unit:'%',type:'heat',digits:1},
            {key:'asof',label:'数据日期',align:'left'},
            {key:'src',label:'来源/可靠度',align:'left'}
          ],
          rows:[
            {prod:'DDR5 芯片 · 现货',price:56.17,w:-5.0,m:-6.6,q:null,asof:'2026-12-09',src:'DDRWatcher/199IT · B'},
            {prod:'DDR4 芯片 · 现货',price:41.95,w:-3.6,m:-10.5,q:null,asof:'2026-12-09',src:'DDRWatcher/199IT · B'},
            {prod:'NAND 512Gb TLC 晶圆 · 现货',price:10.069,w:-20.46,m:-27.0,q:null,asof:'2026-12-07',src:'TrendForce 转述 · B'},
            {prod:'企业级 SSD · 合约价',price:null,w:null,m:null,q:20.0,asof:'3Q26',src:'TrendForce 12-07 · A'},
            {prod:'一般型 DRAM · 合约价',price:null,w:null,m:null,q:12.5,asof:'2026Q4E',src:'TrendForce 转述 · B'},
            {prod:'整体 DRAM(含HBM) · 合约价',price:null,w:null,m:null,q:17.5,asof:'2026Q4E',src:'TrendForce 转述 · B'},
            {prod:'NAND Flash · 合约价',price:null,w:null,m:null,q:17.5,asof:'2026Q4E',src:'TrendForce 转述 · B'}
          ],
          note:'<b>来源：</b>DDRWatcher 追踪 DRAMeXchange 现货（199IT 转述）；TrendForce 3Q26 企业级 SSD 合约价环比近 +20%（2026-12-07 官方新闻稿，A）；Q4E 合约价为公开转述取区间中值（B，付费源代理）。<b>口径：</b>现货与合约不同步；合约价为原厂与大客户结算价。'},
        {type:'chart', id:'priceTrend', title:'合约价季度涨幅趋势', subtitle:'环比%｜趋势放缓但仍为正｜付费源代理口径', height:330,
          x:['2026Q1','2026Q2','2026Q3','2026Q4E'],
          series:[
            {name:'DRAM 合约价环比%',data:[92.5,60.5,40.0,17.5],color:'#c8322b'},
            {name:'NAND 合约价环比%',data:[null,null,null,17.5],color:'#a9812f'}
          ],
          yAxes:[{name:'环比%'}],
          csv:[['季度','DRAM合约价环比%','NAND合约价环比%'],['2026Q1',92.5,''],['2026Q2',60.5,''],['2026Q3',40,''],['2026Q4E',17.5,17.5]],
          note:'来源：公开报道转述 TrendForce 数据（付费源代理口径，B）；精确值以 TrendForce 授权数据为准。3Q26 企业级 SSD 合约价 +20% 为官方稿（A）。'},
        {type:'viewpoint', tag:'价格信号', sub:'多空成对（研究判断 · C）', items:[
          {tag:'看多', html:'合约价仍处上行（3Q26 eSSD 合约 +20%），TrendForce 称原厂库存紧张、HPC 订单使先进制程满载、8 英寸产能结构性短缺。'},
          {tag:'看空', html:'<b>现货先于合约转跌</b>：DDR5 近月 -6.6%、NAND 512Gb 晶圆两周约 -27%；TrendForce 预计 4Q26 中国市场 eSSD 需求明显下滑。'},
          {tag:'关键', html:'「合约涨、现货跌」的背离是<b>周期见顶的早期信号</b>之一；框架裁决：现货拐头是观察信号，翻转需合约价环比转负 + 满足率回升 >80% 同时出现。'}
        ]}
      ]
    },

    /* ============ 8. 核心公司 ============ */
    {
      id:'companies', label:'核心公司',
      hero:{eyebrow:'COMPANY SNAPSHOT', title:'核心公司 <em>财务全景</em>',
        lead:'17 家 A 股半导体公司统一口径对比：<b>营收增速、毛利率、估值</b>。财务为 2026 三季报（一手），估值为 2026-12-11 收盘，点击表头可排序。'},
      blocks:[
        {type:'table', title:'核心公司财务与估值（真实数据）', subtitle:'2026Q3 累计营收｜PE(TTM)/PB 2026-12-11｜东方财富 · A',
          columns:[
            {key:'rank',label:'#',type:'rank'},
            {key:'name',label:'公司',align:'left'},
            {key:'code',label:'代码',align:'left'},
            {key:'chain',label:'环节',align:'left'},
            {key:'rev',label:'营收',unit:'亿',digits:1},
            {key:'yoy',label:'营收YoY',unit:'%',type:'pct',digits:1},
            {key:'np',label:'净利',unit:'亿',digits:2},
            {key:'gm',label:'毛利率',unit:'%',digits:1},
            {key:'roe',label:'ROE',unit:'%',digits:1},
            {key:'pe',label:'PE(TTM)',unit:'×',digits:1},
            {key:'pb',label:'PB',unit:'×',digits:2}
          ],
          rows:[
            {rank:1,name:'中芯国际',code:'688981',chain:'制造',rev:606.2,yoy:22.4,np:73.14,gm:25.6,roe:4.6,pe:119.7,pb:5.91},
            {rank:2,name:'北方华创',code:'002371',chain:'设备',rev:314.7,yoy:15.3,np:53.92,gm:39.4,roe:13.4,pe:65.7,pb:8.88},
            {rank:3,name:'长电科技',code:'600584',chain:'封测',rev:309.5,yoy:8.0,np:16.17,gm:16.0,roe:5.5,pe:44.8,pb:3.38},
            {rank:4,name:'豪威集团',code:'603501',chain:'设计(CIS)',rev:221.5,yoy:1.7,np:22.99,gm:29.2,roe:7.0,pe:29.6,pb:2.81},
            {rank:5,name:'兆易创新',code:'603986',chain:'设计(存储)',rev:203.0,yoy:197.1,np:110.66,gm:66.2,roe:22.1,pe:13.2,pb:2.00},
            {rank:6,name:'海光信息',code:'688041',chain:'设计(CPU)',rev:149.5,yoy:57.6,np:28.47,gm:56.6,roe:11.6,pe:136.6,pb:17.73},
            {rank:7,name:'士兰微',code:'600460',chain:'制造(功率)',rev:109.4,yoy:12.6,np:5.34,gm:18.2,roe:4.4,pe:66.1,pb:3.12},
            {rank:8,name:'中微公司',code:'688012',chain:'设备',rev:103.3,yoy:28.1,np:41.34,gm:40.4,roe:16.4,pe:49.8,pb:7.98},
            {rank:9,name:'寒武纪',code:'688256',chain:'AI算力',rev:95.3,yoy:106.8,np:37.15,gm:56.5,roe:27.7,pe:151.1,pb:41.65},
            {rank:10,name:'澜起科技',code:'688008',chain:'设计(互连)',rev:54.1,yoy:33.4,np:32.37,gm:66.2,roe:16.3,pe:45.7,pb:7.92},
            {rank:11,name:'拓荆科技',code:'688072',chain:'设备',rev:52.2,yoy:23.7,np:24.31,gm:41.7,roe:25.8,pe:68.5,pb:13.89},
            {rank:12,name:'紫光国微',code:'002049',chain:'设计',rev:48.6,yoy:-1.0,np:10.45,gm:53.9,roe:7.4,pe:36.5,pb:3.09},
            {rank:13,name:'圣邦股份',code:'300661',chain:'设计(模拟)',rev:43.0,yoy:53.7,np:7.39,gm:51.8,roe:10.2,pe:48.6,pb:4.23},
            {rank:14,name:'沪硅产业',code:'688126',chain:'材料',rev:36.4,yoy:37.7,np:-7.28,gm:-6.4,roe:-4.0,pe:null,pb:4.11},
            {rank:15,name:'芯原股份',code:'688521',chain:'IP/设计',rev:31.8,yoy:41.1,np:-8.69,gm:30.2,roe:-28.1,pe:null,pb:17.24},
            {rank:16,name:'安集科技',code:'688019',chain:'材料',rev:24.5,yoy:35.4,np:13.74,gm:56.1,roe:28.7,pe:35.8,pb:9.62},
            {rank:17,name:'华大九天',code:'301269',chain:'EDA',rev:9.6,yoy:19.3,np:0.27,gm:88.9,roe:0.5,pe:690.6,pb:10.11}
          ],
          note:'<b>来源：</b>东方财富数据中心（财务 RPT_LICO_FN_CPD / 估值 RPT_VALUEANALYSIS_DET，采集 2026-12-12，可靠度 A）。<b>口径：</b>营收/净利为 2026 三季报累计（亿元），ROE 加权净资产收益率；PE(TTM)/PB 为 2026-12-11 收盘。亏损公司 PE 不适用。'},
        {type:'grid2', blocks:[
          {type:'chart', id:'rdcmp', title:'营收 YoY 对比', subtitle:'2026Q3 累计｜%｜东方财富 · A', height:360,
            x:['兆易','寒武纪','海光','圣邦','芯原','沪硅','安集','澜起','中微','拓荆','中芯','北方华创','士兰微','长电','华大九天','豪威','紫光'],
            series:[{name:'营收YoY%',type:'bar',data:[197.1,106.8,57.6,53.7,41.1,37.7,35.4,33.4,28.1,23.7,22.4,15.3,12.6,8.0,19.3,1.7,-1.0],colorBySign:true,barWidth:'58%'}],
            yAxes:[{name:'%'}], csv:[['公司','营收YoY%'],['兆易',197.1],['寒武纪',106.8],['海光',57.6],['紫光国微',-1.0]],
            note:'来源：东方财富 2026Q3 财报（营业收入同比）。'},
          {type:'chart', id:'valcmp', title:'估值对比 PE(TTM) 与 PB', subtitle:'2026-12-11 收盘｜东方财富 · A', height:360,
            x:['华大九天','寒武纪','海光','中芯','拓荆','北方华创','士兰微','中微','圣邦','澜起','长电','安集','豪威','紫光','兆易','沪硅','芯原'],
            series:[
              {name:'PE(TTM)',type:'bar',data:[690.6,151.1,136.6,119.7,68.5,65.7,66.1,49.8,48.6,45.7,44.8,35.8,29.6,36.5,13.2,null,null],color:'#2b5f8a',barWidth:'50%'},
              {name:'PB',type:'line',yAxisIndex:1,data:[10.11,41.65,17.73,5.91,13.89,8.88,3.12,7.98,4.23,7.92,3.38,9.62,2.81,3.09,2.00,4.11,17.24],color:'#c8322b'}
            ],
            yAxes:[{name:'PE×'},{name:'PB×'}], csv:[['公司','PE(TTM)','PB'],['华大九天',690.6,10.11],['寒武纪',151.1,41.65],['海光',136.6,17.73],['中芯',119.7,5.91]],
            note:'来源：东方财富估值接口（PE_TTM、PB_MRQ），2026-12-11。沪硅/芯原亏损，PE 不适用。'}
        ]},
        {type:'viewpoint', tag:'选股提示', sub:'基于真实财报（研究判断 · C）', items:[
          {tag:'高景气兑现', html:'设备（北方华创/中微/拓荆）营收中位 +23.7%、毛利率约 40%，研发转化为订单，是高确定性主线。'},
          {tag:'高弹性高估值', html:'寒武纪营收 +106.8%、海光 +57.6%，但 PE(TTM) 分别 151×/137×、PB 41×/18×，对业绩兑现要求极高。'},
          {tag:'周期与爬坡', html:'制造/封测毛利率低（中芯 25.6%、长电 16.0%）；沪硅产能爬坡期毛利率 -6.4%，需在景气上行初期布局。'}
        ]}
      ]
    },

    /* ============ 9. 订单与盈利质量（框架新增） ============ */
    {
      id:'quality', label:'订单与盈利质量',
      hero:{eyebrow:'ORDER QUALITY · EARNINGS BRIDGE',
        title:'订单质量阶梯与<em>盈利质量桥</em>',
        lead:'同样叫「订单」，收入转化概率可差一个数量级。本节用框架 A16 五级阶梯拆解「订单质量」，并用真实财报数据（经营现金流/净利、应收/营收、存货/营收、资本开支强度）做盈利质量对账——数据来自东方财富一手财报字段。'},
      blocks:[
        {type:'ladder', title:'订单质量阶梯（框架 A16）', subtitle:'从营销话术到已收现金，共五级；越往下收入转化确定性越高',
          levels:[
            {name:'营销 backlog / 管道',flag:'最弱',tone:'warn',desc:'公司口径、无合同约束；可能含选择权、税收抵免预期、可随时终止条款。',ex:'框架例：某 200 亿「积压订单」vs 经审计 RPO 约 4.93 亿（约 40 倍差距）——仅作方法示例。'},
            {name:'有约束力合同',flag:'可终止',tone:'warn',desc:'有合同但可便利终止，未完成尽调与预付款。',ex:'观察：合同是否含 minimum purchase 与违约条款。'},
            {name:'不可撤销合同',flag:'含违约金',tone:'',desc:'含违约金/预付款，take-or-pay；客户存款到账。',ex:'框架例：美光 16 份 SCA、客户存款约 $22B（管理层口径）。'},
            {name:'经审计 RPO',flag:'财报披露',tone:'hot',desc:'10-K/10-Q 披露的剩余履约义务，含「预计确认期限」。',ex:'A 股当前不强制按 RPO 口径披露，本站以合同负债/预收代理（见下表备注）。'},
            {name:'已收预付款 / 客户存款',flag:'现金到账',tone:'hot',desc:'现金已到账，质量最高；但需核对是否计入 FCF、可否退还。',ex:'框架警示：LTA 保证金「某些条件下可退还」，不确认为经营现金流。'}
          ],
          note:'阶梯为框架 A16 方法；括号内数字为框架材料示例（C 类，非本站标的），仅用于说明「同名订单质量可差一个数量级」。'},
        {type:'table', title:'A股样本盈利质量对账（真实财报）', subtitle:'2026Q3 累计｜经营现金流/净利、应收/营收、存货/营收、资本开支/营收｜东方财富 · A',
          columns:[
            {key:'name',label:'公司',align:'left'},
            {key:'chain',label:'环节',align:'left'},
            {key:'rev',label:'营收',unit:'亿',digits:1},
            {key:'np',label:'净利',unit:'亿',digits:2},
            {key:'ocf',label:'经营现金流',unit:'亿',digits:1},
            {key:'ratio',label:'OCF/净利',unit:'×',digits:2},
            {key:'ar',label:'应收/营收',unit:'%',digits:0},
            {key:'inv',label:'存货/营收',unit:'%',digits:0},
            {key:'capex',label:'Capex/营收',unit:'%',digits:0}
          ],
          rows:[
            {name:'中芯国际',chain:'制造',rev:606.2,np:73.14,ocf:286.3,ratio:3.91,ar:11,inv:54,capex:48},
            {name:'兆易创新',chain:'设计(存储)',rev:203.0,np:110.66,ocf:101.2,ratio:0.91,ar:3,inv:31,capex:7},
            {name:'澜起科技',chain:'设计(互连)',rev:54.1,np:32.37,ocf:29.0,ratio:0.90,ar:10,inv:22,capex:7},
            {name:'北方华创',chain:'设备',rev:314.7,np:53.92,ocf:55.9,ratio:1.04,ar:29,inv:108,capex:3},
            {name:'长电科技',chain:'封测',rev:309.5,np:16.17,ocf:43.0,ratio:2.66,ar:20,inv:20,capex:29},
            {name:'圣邦股份',chain:'设计(模拟)',rev:43.0,np:7.39,ocf:7.9,ratio:1.07,ar:11,inv:42,capex:9},
            {name:'安集科技',chain:'材料',rev:24.5,np:13.74,ocf:6.2,ratio:0.45,ar:28,inv:56,capex:17},
            {name:'中微公司',chain:'设备',rev:103.3,np:41.34,ocf:-1.1,ratio:-0.03,ar:36,inv:88,capex:9},
            {name:'寒武纪',chain:'AI算力',rev:95.3,np:37.15,ocf:2.3,ratio:0.06,ar:10,inv:122,capex:8},
            {name:'海光信息',chain:'设计(CPU)',rev:149.5,np:28.47,ocf:-24.4,ratio:-0.86,ar:40,inv:60,capex:10},
            {name:'拓荆科技',chain:'设备',rev:52.2,np:24.31,ocf:-0.4,ratio:-0.01,ar:22,inv:180,capex:7},
            {name:'沪硅产业',chain:'材料',rev:36.4,np:-7.28,ocf:-1.0,ratio:null,ar:31,inv:59,capex:107}
          ],
          note:'<b>来源：</b>东方财富资产负债表/现金流量表接口（ACCOUNTS_RECE、INVENTORY、NETCASH_OPERATE、CONSTRUCT_LONG_ASSET），2026Q3，可靠度 A，采集 2026-12-12。<b>口径：</b>比值为 2026Q3 累计口径；OCF/净利为经营现金流净额÷归母净利，亏损公司不适用。<b>注意：</b>设备/算力公司存货/营收偏高含「发出商品未验收」的确认节奏因素，须结合合同负债与验收周期判断，不可单看数值定性。'},
        {type:'grid2', blocks:[
          {type:'viewpoint', tag:'财报雷点桥', sub:'框架 A22/A10 · 方法', items:[
            {tag:'拆开看', html:'GAAP 与经常性、内部代工与外部客户、营销 backlog 与审计 RPO——三组必须分开，不可混写。'},
            {tag:'现金流', html:'经营现金流/净利长期显著低于 1，提示利润含金量问题；但高存货设备股可能因验收节奏滞后，需结合订单质量阶梯。'},
            {tag:'资本强度', html:'Capex/营收高（如中芯 48%、沪硅 107%）意味着折旧压力与产能兑现风险，估值宜用 EV/EBITDA 而非单一 PE（见「估值」页）。'}
          ]},
          {type:'viewpoint', tag:'观察清单', sub:'框架 A16 证伪条件', items:[
            {tag:'利好', html:'RPO 与营销 backlog 差距收敛，说明订单转为合同；预付款/合同负债净增加。'},
            {tag:'利空', html:'预付款返还、客户重谈价格带、延迟提货——合同不可执行的领先信号。'},
            {tag:'A股口径', html:'A 股不完全披露 RPO，可用合同负债/预收 + 经营现金流作代理，并与公司电话会「在手订单」定义交叉核对。'}
          ]}
        ]},
        {type:'sourcebar', items:[
          {label:'财务字段', src:'东方财富资产负债表/现金流量表接口', date:'2026Q3', level:'free', grade:'A'},
          {label:'阶梯方法', src:'美股硬件框架v3 A16/A22', date:'方法', level:'judge', grade:'C'}
        ]}
      ]
    },

    /* ============ 10. 国产替代 ============ */
    {
      id:'localization', label:'国产替代',
      hero:{eyebrow:'LOCALIZATION TRACKER', title:'国产替代 <em>进度与空间</em>',
        lead:'设备、材料、EDA 的替代进度与订单验证，是<b>政策与订单双驱动</b>的确定性主线。替代率采用公开定性口径，精确百分比需协会/研报授权，本站不虚构。'},
      blocks:[
        {type:'sourcebar', items:[
          {label:'替代进展', src:'国家发改委《中国经济导报》', date:'2026-09-16', level:'free', grade:'A'},
          {label:'设备景气', src:'SEMI 设备预测', date:'2026-12-09', level:'free', grade:'A'},
          {label:'公司验证', src:'东方财富 2026Q3 财报', date:'2026Q3', level:'free', grade:'A'},
          {label:'份额锚点', src:'Counterpoint/TrendForce 转述', date:'3Q26', level:'proxy', grade:'B'},
          {label:'精确国产化率', src:'需协会/研报授权', date:'—', level:'pay', grade:'—'}
        ]},
        {type:'table', title:'关键环节国产替代进度', subtitle:'定性口径 + 代表公司财务验证',
          columns:[
            {key:'seg',label:'环节',align:'left'},
            {key:'level',label:'替代进度',type:'tag',tone:'tone'},
            {key:'desc',label:'公开口径描述',align:'left'},
            {key:'cn',label:'代表公司',align:'left'},
            {key:'yoy',label:'营收YoY',unit:'%',type:'pct',digits:1},
            {key:'src',label:'来源',align:'left'}
          ],
          rows:[
            {seg:'去胶/清洗/热处理设备',level:'较高',tone:'good',desc:'已实现较高比例替代',cn:'北方华创 · 中微',yoy:23.7,src:'发改委2026-09'},
            {seg:'涂胶显影/离子注入',level:'快速攀升',tone:'hot',desc:'国产化率快速攀升',cn:'北方华创 · 拓荆',yoy:23.7,src:'发改委2026-09'},
            {seg:'刻蚀/薄膜设备',level:'高景气',tone:'hot',desc:'在手订单饱满，验证加速',cn:'中微 · 拓荆',yoy:28.1,src:'公司2026Q3'},
            {seg:'中高端光刻胶',level:'突破中',tone:'good',desc:'中高端已实现突破',cn:'雅克科技等',yoy:null,src:'发改委2026-09'},
            {seg:'EUV 光刻胶',level:'缓慢',tone:'warn',desc:'验证进度缓慢，距量产尚远',cn:'—',yoy:null,src:'发改委2026-09'},
            {seg:'大尺寸硅片',level:'爬坡',tone:'good',desc:'产能爬坡，良率提升中',cn:'沪硅产业',yoy:37.7,src:'公司2026Q3'},
            {seg:'先进制程(≤7nm)',level:'受限',tone:'warn',desc:'受光刻机禁运，突破难度大',cn:'中芯国际',yoy:22.4,src:'发改委2026-09'},
            {seg:'EDA 全流程',level:'点突破',tone:'warn',desc:'点工具突破，全流程差距大',cn:'华大九天',yoy:19.3,src:'公司2026Q3'}
          ],
          note:'<b>来源：</b>国家发改委《中国经济导报》2026-09-16；营收 YoY 为东方财富 2026Q3 环节中位。<b>口径：</b>替代进度为公开定性描述，非精确国产化率；精确率值需授权数据，本站不虚构。'},
        {type:'chart', id:'localTrend', title:'设备市场扩张（替代的产业基础）', subtitle:'十亿美元｜SEMI 预测 · A', height:340,
          x:['2025','2026E','2027E','2028E'],
          series:[
            {name:'晶圆厂设备WFE',data:[116.9,156.7,206.9,239.6],color:'#2b5f8a'},
            {name:'DRAM设备',data:[27.9,46.1,66.0,78.8],color:'#c8322b'},
            {name:'NAND设备',data:[10.6,16.6,20.0,20.8],color:'#a9812f'}
          ],
          yAxes:[{name:'十亿美元'}],
          csv:[['年度','WFE','DRAM设备','NAND设备'],['2025',116.9,27.9,10.6],['2026E',156.7,46.1,16.6],['2027E',206.9,66.0,20.0],['2028E',239.6,78.8,20.8]],
          note:'来源：SEMI《年终全球半导体设备预测》2026-12-09。2026E WFE 1567 亿(+34.1%)、DRAM 设备 461 亿(+65%)、NAND 设备 166 亿(+56.3%)。'},
        {type:'viewpoint', tag:'替代结论', sub:'主线选择（研究判断 · C）', items:[
          {tag:'最优组合', html:'<b>设备（刻蚀/薄膜/量测）</b>兼具高景气订单与替代空间，设备样本营收中位 +23.7%、毛利率 40.4%，确定性最高。'},
          {tag:'高弹性高不确定', html:'<b>光刻胶、EDA</b>替代空间最大但验证周期长（EUV 胶距量产尚远），适合事件驱动而非重仓。'},
          {tag:'份额锚点', html:'3Q26 长鑫 DRAM 份额升至 9%（Counterpoint 转述，B），中芯全球代工份额 5.1%（TrendForce，A）——国产份额提升有公开数据支撑，但先进制程仍受限。'}
        ]}
      ]
    },

    /* ============ 11. 进出口与政策 ============ */
    {
      id:'policy', label:'进出口与政策',
      hero:{eyebrow:'TRADE & POLICY', title:'进出口 <em>与政策风向</em>',
        lead:'集成电路是中国第一大类出口商品；<b>出口高增与进口依存并存</b>，贸易逆差反映先进制程对外依赖。政策与出口管制是独立于周期的核心逻辑线。'},
      blocks:[
        {type:'kpi', items:[
          {label:'IC 进口额(2025)', num:424.33, unit:'十亿美元', digits:2, sub:'同比+10.1%｜海关 · A'},
          {label:'IC 出口额(2025)', num:201.9, unit:'十亿美元', digits:1, sub:'同比+26.8%｜海关/发改委 · A'},
          {label:'前7月出口(2026)', num:216.0, unit:'十亿美元', digits:1, sub:'同比+99.5%｜海关 · A'},
          {label:'前7月逆差(2026)', num:145.8, unit:'十亿美元', digits:1, sub:'进口依存仍高｜海关 · A'}
        ]},
        {type:'chart', id:'trade', title:'中国集成电路进出口', subtitle:'十亿美元｜海关总署 · A', height:330,
          x:['2025全年进口','2025全年出口','2026前7月进口','2026前7月出口'],
          series:[{name:'金额(十亿$)',type:'bar',colorBySign:false,data:[424.33,201.9,361.8,216.0],color:'#2b5f8a',barWidth:'50%'}],
          yAxes:[{name:'十亿美元'}],
          csv:[['项目','金额(十亿$)'],['2025全年进口',424.33],['2025全年出口',201.9],['2026前7月进口',361.8],['2026前7月出口',216.0]],
          note:'<b>来源：</b>海关总署统计（经机电产品进出口商会 2026-01-26 转述：2025 进口 4243.3 亿美元 +10.1%）；发改委 2026-09-16（2025 出口 2019 亿 +26.8%；2026 前 7 月进口 3618 亿 +58.3%、出口 2160 亿 +99.5%、逆差 1458 亿）。<b>口径：</b>2025 为全年、2026 为前 7 月累计，不可直接同口径比较。'},
        {type:'timeline', title:'政策与出口管制时间轴', subtitle:'可追溯事件｜来源标注',
          events:[
            {date:'2023-10',title:'美国 BIS 对华半导体出口管制最终规则',who:'先进制程设备/EDA',impact:'限制先进节点设备与 EDA 出口',dir:'利空/催化替代',tone:'warn',src:'BIS 联邦公报 · A'},
            {date:'2025-09',title:'BIS「实体清单 50% 规则」',who:'实体清单关联方',impact:'扩大最终用户管控范围',dir:'利空/催化替代',tone:'warn',src:'BIS IFR 2025-09-29 · A'},
            {date:'2025-12',title:'美方调整：批准 H200 对华出口、暂缓芯片关税',who:'英伟达/三星/SK海力士',impact:'边际缓和，18个月暂不实施关税',dir:'偏多',tone:'good',src:'公开报道 2025-12 · B'},
            {date:'2026-04',title:'BIS 要求暂停对华虹两处工厂供应设备材料',who:'华虹半导体',impact:'供应链扰动，倒逼替代',dir:'利空/催化替代',tone:'warn',src:'公开报道 2026-04 · B'},
            {date:'2026-11',title:'中方继续暂停实施 2025 年 21 号公告 2 个月',who:'16 家美国实体',impact:'落实经贸磋商共识',dir:'边际缓和',tone:'good',src:'商务部 2026-11-09 · A'},
            {date:'持续',title:'大基金三期全面投资 + 15五规划超常规措施',who:'设备材料/AI应用',impact:'补短板+锻长板',dir:'偏多',tone:'hot',src:'国家发改委 2026-09 · A'}
          ],
          note:'事件为公开报道/官方发布梳理，附来源与可靠度；影响方向为研究判断（C），非事实数据。'}
      ]
    },

    /* ============ 12. 估值（框架 A6：按盈利形态选方法） ============ */
    {
      id:'valuation', label:'估值',
      hero:{eyebrow:'VALUATION · METHOD BY EARNINGS SHAPE', title:'估值 <em>与周期位置/盈利形态匹配</em>',
        lead:'框架 A6 核心：<b>按盈利形态选估值方法，而不是统一用 PE</b>。强周期用正常化盈利/PB、成长用 Forward PE、资本品用周期 EPS+WFE 弹性、重资产用 EV/EBITDA。本站 PE/PB 来自东方财富免费接口。'},
      blocks:[
        {type:'sourcebar', items:[
          {label:'PE(TTM)/PB/PS', src:'东方财富估值接口', date:'2026-12-11', level:'free', grade:'A'},
          {label:'PB 五年分位', src:'Wind/Choice 付费，未接入', date:'—', level:'pay', grade:'—'},
          {label:'周期位置/方法', src:'本页研究判断 + 框架 A6', date:'2026-12-12', level:'judge', grade:'C'}
        ]},
        {type:'table', title:'按盈利形态选估值方法（框架 A6）', subtitle:'同一「半导体」标签下，定价机制不同，不能用同一把尺子',
          columns:[
            {key:'shape',label:'盈利形态',align:'left'},
            {key:'sub',label:'适用子行业',align:'left'},
            {key:'method',label:'主用方法',align:'left'},
            {key:'trap',label:'主要陷阱',align:'left'}
          ],
          rows:[
            {shape:'强周期·价格主导',sub:'存储(DRAM/NAND)',method:'正常化盈利 / P/B / 峰谷 EPS',trap:'用峰值 EPS × 平均 PE，或用短期 EPS 外推稳态'},
            {shape:'成长·订单可见',sub:'GPU/ASIC/AI算力',method:'Forward PE / EV/Sales vs 增速',trap:'只看 forward PE，忽略一次性收益与股权激励'},
            {shape:'资本品周期',sub:'半导体设备',method:'周期 EPS、WFE 份额、服务收入占比',trap:'用当年 WFE 增速直接外推'},
            {shape:'重资产·规模经济',sub:'晶圆代工/封测',method:'EV/EBITDA、Capex/折旧、产能利用率',trap:'忽略折旧压力（Capex/营收高的公司尤其）'},
            {shape:'稳态现金流',sub:'模拟/MCU',method:'PE、FCF yield、库存周期',trap:'上行初期「高 PE 低 EPS」误判为贵'}
          ],
          note:'方法迁移自框架 A6。本站 PE(TTM) 为滚动口径，周期股顶部利润高会使 PE 偏低，须结合 PB 与周期位置；付费的 PB 五年分位与一致预期未接入，明确标注。'},
        {type:'table', title:'核心公司估值（代理口径）', subtitle:'PE(TTM)/PB/PS｜2026-12-11 收盘｜东方财富 · A',
          columns:[
            {key:'name',label:'公司',align:'left'},
            {key:'chain',label:'环节',align:'left'},
            {key:'pe',label:'PE(TTM)',unit:'×',digits:1},
            {key:'pb',label:'PB',unit:'×',digits:2},
            {key:'ps',label:'PS(TTM)',unit:'×',digits:1},
            {key:'yoy',label:'营收YoY',unit:'%',type:'pct',digits:1},
            {key:'pos',label:'周期/景气',type:'tag',tone:'tone'}
          ],
          rows:[
            {name:'中芯国际',chain:'制造(重资产)',pe:119.7,pb:5.91,ps:13.0,yoy:22.4,pos:'复苏',tone:'good'},
            {name:'华大九天',chain:'EDA(成长)',pe:690.6,pb:10.11,ps:36.8,yoy:19.3,pos:'极高',tone:'warn'},
            {name:'寒武纪',chain:'AI算力(成长)',pe:151.1,pb:41.65,ps:55.2,yoy:106.8,pos:'高景气',tone:'hot'},
            {name:'海光信息',chain:'设计(成长)',pe:136.6,pb:17.73,ps:23.6,yoy:57.6,pos:'高景气',tone:'hot'},
            {name:'北方华创',chain:'设备(资本品)',pe:65.7,pb:8.88,ps:8.7,yoy:15.3,pos:'高景气',tone:'hot'},
            {name:'拓荆科技',chain:'设备(资本品)',pe:68.5,pb:13.89,ps:25.5,yoy:23.7,pos:'高景气',tone:'hot'},
            {name:'中微公司',chain:'设备(资本品)',pe:49.8,pb:7.98,ps:17.1,yoy:28.1,pos:'高景气',tone:'hot'},
            {name:'安集科技',chain:'材料',pe:35.8,pb:9.62,ps:17.6,yoy:35.4,pos:'复苏',tone:'good'},
            {name:'澜起科技',chain:'设计(稳态)',pe:45.7,pb:7.92,ps:25.7,yoy:33.4,pos:'高景气',tone:'hot'},
            {name:'豪威集团',chain:'设计(稳态)',pe:29.6,pb:2.81,ps:3.2,yoy:1.7,pos:'分化',tone:''},
            {name:'兆易创新',chain:'设计(存储/周期)',pe:13.2,pb:2.00,ps:6.8,yoy:197.1,pos:'高景气',tone:'hot'},
            {name:'长电科技',chain:'封测(重资产)',pe:44.8,pb:3.38,ps:2.4,yoy:8.0,pos:'温和',tone:''}
          ],
          note:'<b>来源：</b>东方财富估值接口（PE_TTM、PB_MRQ、PS_TTM），2026-12-11。<b>代理说明：</b>Wind/Choice 的 PB 五年分位与一致预期为付费数据，本站未接入，改以当前 PE/PB + 研究判断的周期位置呈现。'},
        {type:'chart', id:'pegScatter', title:'估值 vs 增速（PEG 视角）', subtitle:'PE(TTM) 柱 + 营收增速线｜东方财富 · A', height:360,
          x:['兆易','豪威','安集','中微','澜起','长电','北方华创','拓荆','中芯','海光','寒武纪','华大九天'],
          series:[
            {name:'PE(TTM)',type:'bar',data:[13.2,29.6,35.8,49.8,45.7,44.8,65.7,68.5,119.7,136.6,151.1,690.6],color:'#2b5f8a',barWidth:'50%'},
            {name:'营收YoY%',type:'line',yAxisIndex:1,data:[197.1,1.7,35.4,28.1,33.4,8.0,15.3,23.7,22.4,57.6,106.8,19.3],color:'#c8322b'}
          ],
          yAxes:[{name:'PE×'},{name:'增速%'}], csv:[['公司','PE(TTM)','营收YoY%'],['兆易',13.2,197.1],['豪威',29.6,1.7],['寒武纪',151.1,106.8]],
          note:'来源：东方财富估值接口（2026-12-11）+ 2026Q3 财报。高 PE 若匹配高增速（PEG 合理）可接受；增速跟不上则估值消化压力大。'},
        {type:'viewpoint', tag:'估值分层', sub:'研究判断 · C', items:[
          {tag:'相对合理', html:'<b>兆易（PE 13×/YoY +197%）、豪威（30×）、长电（45×）</b>估值与增速/周期匹配度较高；但存储股须用正常化盈利校验。'},
          {tag:'高增速溢价', html:'<b>北方华创、中微、拓荆、海光</b>高 PE 对应替代确定性与高增速，PEG 相对合理但需业绩持续兑现。'},
          {tag:'极高估值', html:'<b>寒武纪 PE 151×/PB 42×、华大九天 PE 691×</b>依赖未来放量预期，属高风险高弹性品种，需严格仓位纪律。'}
        ]}
      ]
    },

    /* ============ 13. 一致预期 ============ */
    {
      id:'consensus', label:'一致预期',
      hero:{eyebrow:'CONSENSUS (PROXY)', title:'市场预期 <em>代理指标</em>',
        lead:'一致预期 EPS/目标价/评级分布为 Wind 付费数据。本站用<b>东方财富近 12 个月研报覆盖家数</b>作市场关注度代理，明确标注为代理指标，非真实一致预期。'},
      blocks:[
        {type:'sourcebar', items:[
          {label:'研报覆盖家数', src:'东方财富研报接口(免费)', date:'2025-12~2026-12', level:'proxy', grade:'A'},
          {label:'一致预期 EPS/目标价', src:'Wind/Choice 付费，未接入', date:'—', level:'pay', grade:'—'},
          {label:'评级分布/修正广度', src:'Wind/Choice 付费，未接入', date:'—', level:'pay', grade:'—'},
          {label:'代理说明', src:'研报数=关注度，非预期值', date:'—', level:'judge', grade:'C'}
        ]},
        {type:'table', title:'研报覆盖家数（一致预期代理）', subtitle:'近 12 个月研报篇数｜2025-12-12 ~ 2026-12-12',
          columns:[
            {key:'rank',label:'#',type:'rank'},
            {key:'name',label:'公司',align:'left'},
            {key:'code',label:'代码',align:'left'},
            {key:'chain',label:'环节',align:'left'},
            {key:'n',label:'研报数',unit:'篇'},
            {key:'heat',label:'关注度',unit:'篇',type:'bar',max:25,digits:0,color:'blue'},
            {key:'yoy',label:'营收YoY',unit:'%',type:'pct',digits:1}
          ],
          rows:[
            {rank:1,name:'北方华创',code:'002371',chain:'设备',n:25,heat:25,yoy:15.3},
            {rank:2,name:'海光信息',code:'688041',chain:'设计',n:23,heat:23,yoy:57.6},
            {rank:3,name:'中微公司',code:'688012',chain:'设备',n:20,heat:20,yoy:28.1},
            {rank:4,name:'兆易创新',code:'603986',chain:'设计',n:18,heat:18,yoy:197.1},
            {rank:5,name:'豪威集团',code:'603501',chain:'设计',n:15,heat:15,yoy:1.7},
            {rank:6,name:'澜起科技',code:'688008',chain:'设计',n:14,heat:14,yoy:33.4},
            {rank:7,name:'寒武纪',code:'688256',chain:'AI算力',n:12,heat:12,yoy:106.8},
            {rank:8,name:'长电科技',code:'600584',chain:'封测',n:11,heat:11,yoy:8.0},
            {rank:9,name:'芯原股份',code:'688521',chain:'IP',n:11,heat:11,yoy:41.1},
            {rank:10,name:'拓荆科技',code:'688072',chain:'设备',n:10,heat:10,yoy:23.7},
            {rank:11,name:'安集科技',code:'688019',chain:'材料',n:8,heat:8,yoy:35.4},
            {rank:12,name:'圣邦股份',code:'300661',chain:'设计',n:7,heat:7,yoy:53.7},
            {rank:13,name:'中芯国际',code:'688981',chain:'制造',n:6,heat:6,yoy:22.4},
            {rank:14,name:'沪硅产业',code:'688126',chain:'材料',n:5,heat:5,yoy:37.7},
            {rank:15,name:'士兰微',code:'600460',chain:'制造',n:4,heat:4,yoy:12.6},
            {rank:16,name:'华大九天',code:'301269',chain:'EDA',n:2,heat:2,yoy:19.3},
            {rank:17,name:'紫光国微',code:'002049',chain:'设计',n:2,heat:2,yoy:-1.0}
          ],
          note:'<b>来源：</b>东方财富研报列表接口（免费，A），统计 2025-12-12 至 2026-12-12 各公司研报篇数。<b>口径：</b>研报篇数反映<b>市场关注度</b>，不等同于盈利一致预期、目标价或评级分布。Wind 一致预期等为付费数据，本站不虚构。'},
        {type:'chart', id:'coverage', title:'市场关注度分布', subtitle:'近 12 个月研报篇数｜代理指标', height:340, boundaryGap:true,
          x:['北方华创','海光','中微','兆易','豪威','澜起','寒武纪','长电','芯原','拓荆','安集','圣邦','中芯','沪硅','士兰','华大九天','紫光'],
          series:[{name:'研报篇数',type:'bar',data:[25,23,20,18,15,14,12,11,11,10,8,7,6,5,4,2,2],color:'#5b4a8a',barWidth:'55%'}],
          yAxes:[{name:'篇'}], csv:[['公司','研报篇数'],['北方华创',25],['海光',23],['中微',20],['兆易',18]],
          note:'来源：东方财富研报接口（免费），2025-12~2026-12。代理指标，非一致预期。'},
        {type:'viewpoint', tag:'使用提示', sub:'代理指标局限', items:[
          {tag:'可得', html:'研报覆盖家数、当前 PE/PB/PS、财报增速可从免费源获取，用于判断<b>市场关注度与估值匹配</b>。'},
          {tag:'不可得', html:'<b>一致预期 EPS、目标价、评级分布、3 个月预期修正</b>需 Wind/Choice 付费，本站不虚构。'},
          {tag:'替代建议', html:'生产环境建议接入券商一致预期授权数据，或用东方财富「盈利预测」页面人工校验，勿将研报数误当预期值。'}
        ]}
      ]
    },

    /* ============ 14. 硬件主题（IO资本新增） ============ */
    {
      id:'themes', label:'硬件主题',
      hero:{eyebrow:'AI HARDWARE THEMES · IO CAPITAL 2027',
        title:'AI 硬件投资的<em>五条主题线</em>',
        lead:'提炼《IO资本·2027 中国半导体投资深度分析与展望》的主题：光互连/CPO、电源与 800V HVDC、先进封装/CoWoS、端侧 AI、RISC-V 与天基算力。市场规模多为机构预测（可靠度 C/二手），用作观察方向，不作事实。'},
      blocks:[
        {type:'viewpoint', tag:'主题清单', sub:'方向性观察 · 含预测（C/二手）', items:[
          {tag:'光互连', html:'网络侧「光进铜退」；LightCounting 预计 2025–2030 全球光模块市场 CAGR 约 22%、2031 年接近 600 亿美元（二手预测）。A股映射：中际旭创 2026H1 营收 417.78 亿(+182.49%)、归母净利 136.51 亿(+241.70%)（公司公告，A）。'},
          {tag:'电源/供电', html:'单机柜功率成倍增长，供电架构转向 800V DC；IO资本引 Semianalysis 预计 2030 年 SST TAM 约 320 亿美元（二手预测）。属于框架识别的「电力=硬约束」环节。'},
          {tag:'先进封装', html:'Yole 预计全球先进封装市场 2023 年 43 亿→2029 年 280 亿美元、CAGR 约 37%（二手预测）；CoWoS 产能紧张驱动扩产。真实锚点：台积电 3Q26 先进制程满载（TrendForce，A）。'},
          {tag:'端侧/RISC-V', html:'生成式 AI 手机/AI PC 渗透率提升；RISC-V 基金会称 2026 年全球 RISC-V 处理器核心出货有望突破 300 亿颗、占比 20%（机构口径，二手预测）。'}
        ]},
        {type:'table', title:'主题 → 可核查锚点 → 数据性质', subtitle:'把「故事」拆成可验证命题（框架纪律）',
          columns:[
            {key:'theme',label:'主题',align:'left'},
            {key:'claim',label:'框架/机构主张',align:'left'},
            {key:'anchor',label:'可核查锚点',align:'left'},
            {key:'nature',label:'数据性质',type:'tag',tone:'tone'},
            {key:'falsify',label:'证伪/观察点',align:'left'}
          ],
          rows:[
            {theme:'光模块高增',claim:'2025-2030 CAGR ~22%',anchor:'中际旭创 2026H1 营收 +182.49%（公司公告）',nature:'预测+事实',tone:'good',falsify:'北美云厂 Capex 下修或 1.6T 供给明显缓和'},
            {theme:'先进封装扩张',claim:'2023-2029 CAGR ~37%',anchor:'台积电 3Q26 先进制程满载、AI 外围 IC 订单强劲（TrendForce）',nature:'预测+事实',tone:'good',falsify:'CoWoS 报价下行或缺口收窄'},
            {theme:'800V HVDC 电源',claim:'2030 SST TAM ~320 亿美元',anchor:'AI 机柜功率上升为产业趋势（框架 A21/B12 推演）',nature:'预测+推演',tone:'warn',falsify:'参考设计拓扑改用两级架构、单机柜功率增速放缓'},
            {theme:'存储超级周期',claim:'结构性短缺延续至 2028',anchor:'3Q26 DRAM 营收 +369% YoY、eSSD 合约 +20%（Counterpoint/TrendForce）',nature:'事实+预测',tone:'hot',falsify:'合约价环比转负 + 满足率回升 >80%'},
            {theme:'端侧 AI',claim:'AI PC 2027 出货占比过半',anchor:'端侧渗透为机构预测，暂无一手出货验证',nature:'预测',tone:'warn',falsify:'AI PC/手机单机 DRAM 容量与出货不及预期'}
          ],
          note:'<b>数据性质：</b>「预测/推演」列为机构或框架主张（C/二手），「事实」列有公开一手或转述锚点。<b>纪律：</b>主题只是可被证伪的命题，须配观察点与数据源，不能当作确定性结论；规模数字以授权研报为准。'},
        {type:'sourcebar', items:[
          {label:'主题与规模预测', src:'IO资本2027（引 Yole/LightCounting/Semianalysis 等）', date:'预测', level:'judge', grade:'C'},
          {label:'中际旭创业绩', src:'公司 2026 半年报（经媒体转述）', date:'2026H1', level:'proxy', grade:'B/A'},
          {label:'先进制程满载', src:'TrendForce 2026-12-10 新闻稿', date:'3Q26', level:'free', grade:'A'}
        ]},
        {type:'prose', title:'主题投资的边界', html:
          '<p>IO资本报告中的 2027E/2030E 市场规模、CAGR 与渗透率，大多来自券商与研究机构的<b>预测</b>（可靠度 C 或二手），不同机构口径差异大。本站把它们作为「方向性观察 + 可证伪命题」，而非事实底稿。</p>'
          +'<p>用法：每个主题都配一个可核查锚点（财报/官方新闻稿）与一个证伪观察点；当证伪信号出现时，回到对应章节重做，而不是简单加仓或减仓。</p>'}
      ]
    },

    /* ============ 15. 催化与证伪（框架增强：裁决规则 + 五元组） ============ */
    {
      id:'catalyst', label:'催化与证伪',
      hero:{eyebrow:'CATALYSTS · FALSIFICATION · ARBITRATION',
        title:'催化剂 <em>与证伪/裁决纪律</em>',
        lead:'产业事件、政策与业绩验证节点，用于<b>论点管理与跟踪</b>。每个命题写成「可打分五元组」（命题/信号/阈值窗口/数据源/重做章节）；证据冲突时按裁决规则取默认档。半导体周期信号必须成对呈现。'},
      blocks:[
        {type:'timeline', title:'催化剂日历', subtitle:'可跟踪的验证节点｜时间窗为研究安排',
          events:[
            {date:'每月',title:'SIA/WSTS 全球半导体月度销售额',who:'全板块',impact:'验证景气延续性（最新 2025-12 为 789 亿）',dir:'关键',tone:'hot',src:'SIA/WSTS · A'},
            {date:'每季',title:'SEMI 设备 Billings / 硅片出货',who:'设备/材料',impact:'领先指标（2026Q3 Billings +45%）',dir:'关键',tone:'hot',src:'SEMI · A'},
            {date:'每季',title:'TrendForce 代工/存储/eSSD 份额与合约价',who:'存储/代工',impact:'3Q26 代工 $60.94B +13.9%、eSSD 合约 +20%',dir:'关键',tone:'hot',src:'TrendForce · A'},
            {date:'周频',title:'DRAM/NAND 现货价与合约价',who:'存储/设计',impact:'周期拐点信号（现货已转跌）',dir:'风险',tone:'warn',src:'DDRWatcher/TrendForce · B'},
            {date:'财报季',title:'A 股半导体三季报/年报',who:'核心公司',impact:'毛利率、经营现金流、存货与合同负债验证',dir:'关键',tone:'hot',src:'公司公告 · A'},
            {date:'事件驱动',title:'出口管制/实体清单变化',who:'设备/算力',impact:'替代加速 vs 供应链扰动',dir:'双向',tone:'warn',src:'BIS/商务部 · A'}
          ],
          note:'时间窗为研究跟踪安排（非预告具体日期）；数据来源与最新值见各事件。'},
        {type:'grid2', blocks:[
          {type:'viewpoint', tag:'上行催化', sub:'做多线索', items:[
            {tag:'景气', html:'SIA 销售额 +25.6%、设备 Billings +45%、硅片 +13.4%，<b>周期上行确认</b>（SIA/SEMI · A）。'},
            {tag:'份额', html:'长鑫 DRAM 份额升至 9%、中芯代工 5.1%，<b>国产份额有公开锚点</b>（Counterpoint/TrendForce · B/A）。'},
            {tag:'AI', html:'九大 CSP 2026 资本开支 $957B(+106%)、3Q26 eSSD 合约 +20%，<b>HBM/先进封装扩产延续</b>。'},
            {tag:'政策', html:'大基金三期 + 15五规划超常规措施，<b>补短板锻长板</b>（发改委 · A）。'}
          ]},
          {type:'viewpoint', tag:'下行风险', sub:'证伪条件', items:[
            {tag:'价格', html:'<b>现货价转跌</b>（DDR5 -6.6%/月、NAND 晶圆两周 -27%）；若合约价跟随转负则周期见顶。'},
            {tag:'量价背离', html:'CSP Capex 金额 +106% vs AI 服务器出货 +32.2%，差额主要是价格通胀；<b>实物量增速没那么高</b>。'},
            {tag:'买方信用', html:'Meta FCF 首次转负、谷歌债务上升，<b>融资依赖度提高</b>是隐性杠杆（框架 A8.8）。'},
            {tag:'估值/产能', html:'寒武纪 PB 42×、华大九天 PE 691×，容错率低；SEMI 预计 2028 设备达 2790 亿，<b>资本开支过热</b>埋过剩风险。'}
          ]}
        ]},
        {type:'table', title:'可打分证伪五元组（框架 A23.1）', subtitle:'命题/信号/阈值与窗口/数据源等级/触发后重做章节｜阈值均为研究设定（C）',
          columns:[
            {key:'claim',label:'命题（有方向）',align:'left'},
            {key:'sig',label:'观察指标/信号',align:'left'},
            {key:'th',label:'阈值与窗口',align:'left'},
            {key:'src',label:'数据源/等级',align:'left'},
            {key:'redo',label:'触发后重做',align:'left'}
          ],
          rows:[
            {claim:'存储价格仍在上行',sig:'DRAM/NAND 合约价环比；满足率',th:'合约价环比转负 且 满足率 >80%（连续两季）',src:'TrendForce（A/B）；原厂电话会（A）',redo:'价格追踪、供需对账'},
            {claim:'AI 算力需求真实且付得起',sig:'CSP 官方 Capex 指引；买方 FCF/债息',th:'多家 CSP 下修 Capex 或买方 FCF 连续两季恶化且有订单延期',src:'公司财报/电话会（A）',redo:'AI传导链、催化与风险'},
            {claim:'周期削弱成立（HBM/存储）',sig:'LTA 覆盖、预付款、位元对账',th:'位元对账显示 2027-28 非 HBM 供给增速≥需求 ≥5pp',src:'公司公告（A）；位元表（C 推演）',redo:'供需对账、估值'},
            {claim:'国产替代持续推进',sig:'设备订单/验证、公司份额',th:'份额连续两季回落或验证进度显著延迟',src:'Counterpoint/TrendForce（B/A）；公司公告（A）',redo:'国产替代、产业链图谱'},
            {claim:'高估值可被业绩消化',sig:'营收/净利增速 vs PE',th:'连续两季增速显著低于估值隐含且现金流恶化',src:'东方财富财报（A）',redo:'估值、核心公司'},
            {claim:'出口管制催化替代（非断供）',sig:'BIS 规则、供货暂停与恢复',th:'新规加码且关键设备供货实质中断',src:'BIS/商务部（A）',redo:'进出口与政策、国产替代'}
          ],
          note:'五元组迁移自框架 A23.1（Tetlock 事前可打分）：每条含方向、指标、阈值窗口、数据源等级、重做章节；<b>阈值为研究设定，不是统计结论</b>，事后按 ✓/✗/数据不足 打分并保留上一版。'},
        {type:'table', title:'证据冲突裁决（框架 A28）', subtitle:'默认取保守档；翻转必须是可观察事件，不能用更多同源二手或观点',
          columns:[
            {key:'issue',label:'争议议题',align:'left'},
            {key:'default',label:'默认裁决（保守）',align:'left'},
            {key:'flip',label:'翻转条件（任一满足）',align:'left'},
            {key:'status',label:'当前状态',align:'left'}
          ],
          rows:[
            {issue:'CSP Capex 口径',default:'并列登记 TrendForce $957B 与 IO资本 $806B，禁止相加；量价分开看',flip:'取得一手 10-Q 分季资本开支与硬件到货口径',status:'并列登记（保守）'},
            {issue:'存储 2028 是否过剩',default:'按「供给增速可能≥需求」处理，不把「周期已消灭」写入主线',flip:'位元对账显示 2027-28 供给持续低于需求 ≥5pp；或原厂指引产能售罄且 LTA/预付上升',status:'保守默认'},
            {issue:'满足率 50-70% vs 隐含 80-84%',default:'承认重复下单水分，周期长度用区间而非点估计',flip:'厂商披露去重方法，或 JPM 需求定义可与厂商口径对齐',status:'中性偏保守'},
            {issue:'现货跌 vs 合约涨',default:'现货拐头仅作观察信号，不改「价格仍上行」主线',flip:'合约价环比转负 且 满足率回升 >80%',status:'观察中'},
            {issue:'HBM 份额口径',default:'营收份额以 Counterpoint 3Q26（SK44/三星35/美光21）为准；位元口径待核实',flip:'取得 HBM4 位元口径一手份额',status:'营收口径已核'}
          ],
          note:'裁决规则迁移自框架 A28：默认档=更不利于「周期被削弱/缺口扩大」的一档；仅出现更多同源二手、作者观点或未核录音，不构成翻转。'},
        {type:'falsify', title:'论点证伪清单（快速版）', subtitle:'触发即复核（研究纪律，非买卖动作）',
          items:[
            {sig:'全球销售额同比转负',now:'+25.6%',threshold:'< 0%',status:'未触发',src:'SIA 2025 年报 · A'},
            {sig:'存储合约价环比转负',now:'3Q26 eSSD +20%',threshold:'< 0%（且满足率>80%）',status:'需关注(现货已跌)',src:'TrendForce · A/B'},
            {sig:'设备 Billings 同比转负',now:'+45%',threshold:'< 0%',status:'未触发',src:'SEMI 2026Q3 · A'},
            {sig:'CSP Capex 官方下修',now:'2026E +106%',threshold:'多家下修且订单延期',status:'需关注(量价背离)',src:'TrendForce/公司 · B/A'},
            {sig:'出口管制显著升级',now:'边际缓和',threshold:'新规加码',status:'需关注',src:'BIS/商务部 · A'}
          ],
          note:'当前值与来源为真实公开数据；阈值与状态为研究纪律设定（C），非事实数据，也不构成买卖动作。'},
        {type:'prose', title:'研究结论与跟踪纪律', html:
          '<p><b>板块判断：</b>半导体处于「<b>AI 驱动景气上行 + 国产替代加速</b>」窗口，但需警惕量价背离与买方信用。SIA 2025 全球销售 +25.6%、SEMI 2026 设备 +35.1% 确认景气；CSP 资本开支金额 +106% 远高于服务器出货 +32.2%，含价格通胀；存储现货转跌提示动能边际放缓（研究判断 · C）。</p>'
          +'<p><b>框架化选股：</b>按盈利形态选估值方法——设备（北方华创/中微/拓荆）用资本品框架、存储/制造用 PB+正常化盈利、AI 算力用 Forward PE/PEG；订单质量与经营现金流是财报验证的关键桥。</p>'
          +'<p><b>数据真实性：</b>所有数值标注来源、日期、口径与可靠度（A/B/C）；付费数据用免费源代理或标注未接入；口径冲突默认取保守档并写明翻转条件；已剔除网络失真异常增速。框架评分/阈值/概率均为作者设定，不构成投资建议。</p>'
          +'<p style="color:#6b7580;font-size:11px">数据仅供研究方法演示，不构成投资建议；具体数值以官方披露与授权数据为准。</p>'}
      ]
    }
  ]
};
