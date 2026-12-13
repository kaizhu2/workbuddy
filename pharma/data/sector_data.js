/* 医药板块研究 · V14 数据文件
 * V12：按 NTM（未来12个月券商一致预期）统一对齐估值口径（非TTM/非外推）；
 *      核心公司表/估值NTM表/dualChart/计算器全部改用真实券商一致预期，剔除失真外推值；
 *      市值加人民币折算列；催化剂赔率按资产核心度×阶段差异化+方向标签+剔除错配；
 *      新闻/审批/BD/销售补来源超链接；新增催化剂兑现回测页；负PE显示NM；target中位/评级修复。
 * V11：非总览页顶栏统一紧凑KPI；V10/V9/V8/V7 见历史。
 * 行情=腾讯(每日自动刷新)+富途缓存；财务=富途/东方财富；一致预期=东方财富A股/港股券商；
 * 临床=ClinicalTrials.gov；BD/审批/新闻=公开公告标注来源日期。研判字段已标注，非投资建议。
 * 生成日期：2026-12-13
 */
window.SECTOR_DATA = {
 "meta": {
  "name": "医药板块研究",
  "en": "Pharma & Healthcare Sector Research",
  "desc": "核心33家为统一基准，全站按 NTM（未来12个月券商一致预期）对齐估值口径。行情=腾讯财经（每日自动刷新）+ 富途缓存；财务/估值=富途futu CLI与东方财富；一致预期=东方财富(A股)/港股券商预测；临床登记=ClinicalTrials.gov；BD/审批/新闻=公开公告并标注来源与日期。事实与研判分离，研判字段已标注，仅供研究参考。",
  "asof": "行情 腾讯行情 2026-12-13 · 事件 2026-12-12",
  "updated": "2026-12-13",
  "footerIntro": "医药研究子终端，全站以<b>核心33家</b>为统一基准（全市场106家唯一公司清单，A+H已去重），估值以 <b>NTM（未来12个月券商一致预期）</b>为统一口径。行情=腾讯财经（每日自动刷新）+富途缓存；财务=富途futu CLI/东方财富；一致预期=东方财富RPT_WEB_RESPREDICT(A股)与港股券商预测；EV/净现金/runway=东方财富三表；临床登记=ClinicalTrials.gov API v2。所有数值标注来源与日期；<b>事实与研判分离</b>。",
  "sources": [
   {
    "name": "富途 futu CLI",
    "url": "https://github.com/FutunnOpen/futu-cli",
    "note": "核心33家财务financials/估值valuation（已授权抓取）+行情quote；研究基准主数据源"
   },
   {
    "name": "腾讯财经行情API",
    "url": "https://qt.gtimg.cn/",
    "note": "A股延时行情权限受限项的补齐源，收盘2026-12-11"
   },
   {
    "name": "东方财富F10/新浪财报",
    "url": "https://emweb.securities.eastmoney.com/",
    "note": "全市场113家清单财务及个别缺失项补齐，A股2026Q3/港股2026H1"
   },
   {
    "name": "ClinicalTrials.gov API",
    "url": "https://clinicaltrials.gov/api/v2/studies",
    "note": "临床登记/阶段/主要完成日"
   },
   {
    "name": "美国FDA",
    "url": "https://www.fda.gov/drugs/resources-information-approved-drugs",
    "note": "肿瘤/血液肿瘤审批公告、CRL拒绝、加速批准"
   },
   {
    "name": "国家药监局NMPA",
    "url": "https://www.nmpa.gov.cn/yaopin/ypjgdt/index.html",
    "note": "创新药获批事实源"
   },
   {
    "name": "公司公告/权威媒体",
    "url": "https://www.cninfo.com.cn/",
    "note": "BD首付/里程碑、并购、在售药销售额"
   }
  ],
  "updateNote": "行情由腾讯财经每日自动刷新（GitHub Actions，仅更新价/涨跌/市值，不触碰研究口径字段）；财务与估值来自富途futu CLI缓存+东方财富；NTM 估值以券商一致预期为准，原外推基准已移除。付费源替代：Wind一致预期→东方财富/港股券商预测。",
  "colorNote": "涨=红、跌=绿（A股习惯）。市值原始单位：A股=人民币亿元、港股=港元亿元、英矽=美元；跨币种可比列按近似汇率折算为人民币（见各表脚注），不混用原始市值直接加总。",
  "disclaimer": "数值均为公开来源整理，仅供研究方法演示，不构成投资建议；FIC/BIC、BD潜力、商业化空间、催化/风险、rNPV峰值销售/PoS/折现率假设、赔率与方向标签均为研究研判并标注；NTM 以券商一致预期为准，未覆盖标的以\"—\"显示，不以臆造值填充。",
  "truthNote": "全站以核心33家医药公司为统一基准，事实型数据（财务/估值/一致预期/BD/临床）来自可核验公开源并标注日期；研判型字段（多空论点/催化剂赔率/子板块观点）已标注，仅供研究参考，不构成投资建议。"
 },
 "tabs": [
  {
   "id": "overview",
   "label": "总览",
   "hero": {
    "eyebrow": "PHARMA · SECTOR OVERVIEW",
    "title": "医药板块 <em>核心观点与子板块研判</em>",
    "lead": "基于核心33家财务/估值、2019-2026获批数据、近一年股价走势与全站BD/管线数据，给出板块与子板块的研究研判；<b>事实数据与研判观点分离</b>，研判仅供研究参考。",
    "kpis": [
     {
      "label": "创新药出海BD",
      "raw": ">1300 <span class=\"u\">亿美元</span>",
      "sub": "2025年License-out，占全球49%"
     },
     {
      "label": "2025创新药获批",
      "num": 76,
      "unit": "个",
      "sub": "NMPA 1类创新药创新高"
     },
     {
      "label": "CXO近一年",
      "raw": "<span class=\"up\">+53.1%</span>",
      "sub": "中位涨跌，富途futu CLI"
     },
     {
      "label": "疫苗近一年",
      "raw": "<span class=\"down\">-33.2%</span>",
      "sub": "中位涨跌，板块分化"
     }
    ]
   },
   "blocks": [
    {
     "type": "viewpoint",
     "tag": "板块核心观点",
     "sub": "基本面 × 出海 × 审批 × 估值",
     "items": [
      {
       "tag": "基本面",
       "html": "核心33家2026营收同比中位 <b>10.4%</b>，毛利率中位 <b>30.8%</b>；创新药与CXO仍是盈利与现金流主线，中药/商业稳健。"
      },
      {
       "tag": "出海BD",
       "html": "2025年中国License-out总额<b>超1300亿美元、超150笔</b>；2026H1达<b>997亿美元</b>（医药魔方）。「中国BD」页已覆盖恒瑞/石药/信达/康方/荣昌/翰森/百济/诺诚健华及AI制药三小龙。"
      },
      {
       "tag": "审批",
       "html": "2025年NMPA批准1类创新药<b>76个</b>创新高，2026年截至9月<b>59个</b>；中美获批数量见「监管审批」。"
      },
      {
       "tag": "估值/行情",
       "html": "近一年子板块分化：<span class=\"up\">CXO 53.1%</span>领涨，<span class=\"down\">疫苗 -33.2%</span>、<span class=\"down\">创新药/化药 -12.9%</span>承压；行情来自富途futu CLI。"
      },
      {
       "tag": "风险",
       "html": "美国COINS Act拟限制对华生医投资；<b>同靶点拥挤+临床失败</b>仍是管线估值主要证伪点。研判观点，非公司披露。"
      }
     ]
    },
    {
     "type": "viewpoint",
     "tag": "子板块观点",
     "sub": "结合行业数据 × 近一年股价走势（研判）",
     "items": [
      {
       "tag": "创新药（近一年 -3.1%）",
       "html": "出海BD与差异化管线是核心驱动：依沃西(PD-1/VEGF)头对头K药OS阳性、芦康沙妥珠TROP2 ADC、SSGJ-707双抗大额授权；但同质化PD-1承压。研判观点。<br><span class=\"vp-meta\">营收YoY中位 <b>26.8%</b> · PE中位 <b>23.5×</b> · 样本：百济/信达/科伦博泰/康方等</span>",
       "tagHTML": "创新药（<span class=\"down\">近一年 -3.1%</span>）"
      },
      {
       "tag": "创新药/化药（近一年 -12.9%）",
       "html": "恒瑞、石药、中国生物制药靠大额License-out兑现首付款增厚利润；仿制药与大品种集采/医保谈判价格承压，结构分化。研判观点。<br><span class=\"vp-meta\">营收YoY中位 <b>20.6%</b> · PE中位 <b>36.4×</b> · 样本：恒瑞/石药/中国生物制药</span>",
       "tagHTML": "创新药/化药（<span class=\"down\">近一年 -12.9%</span>）"
      },
      {
       "tag": "CXO（近一年 53.1%）",
       "html": "近一年显著领涨，受益全球研发外包回暖与AI制药订单；药明康德/药明生物为龙头，需跟踪地缘政策(COINS/BIOSECURE)扰动。研判观点。<br><span class=\"vp-meta\">营收YoY中位 <b>20.9%</b> · PE中位 <b>37.6×</b> · 样本：药明康德/药明生物/康龙化成</span>",
       "tagHTML": "CXO（<span class=\"up\">近一年 53.1%</span>）"
      },
      {
       "tag": "器械（近一年 -7.0%）",
       "html": "高值耗材与影像设备集采预期压制估值，迈瑞/联影近一年回调；国产替代与出海是长期主线，需等待招标与需求拐点。研判观点。<br><span class=\"vp-meta\">营收YoY中位 <b>13.5%</b> · PE中位 <b>42.2×</b> · 样本：迈瑞/联影</span>",
       "tagHTML": "器械（<span class=\"down\">近一年 -7.0%</span>）"
      },
      {
       "tag": "疫苗（近一年 -33.2%）",
       "html": "近一年领跌，HPV等品种需求疲弱、渠道去库存；智飞生物承压明显，等待新品与需求修复。研判观点。<br><span class=\"vp-meta\">营收YoY中位 <b>-7.4%</b> · PE中位 <b>—×</b> · 样本：智飞生物</span>",
       "tagHTML": "疫苗（<span class=\"down\">近一年 -33.2%</span>）"
      },
      {
       "tag": "中药（近一年 8.9%）",
       "html": "近一年小幅上涨，品牌OTC与独家品种具防御属性；云南白药、片仔癀、华润三九现金流稳健，估值波动小于创新药。研判观点。<br><span class=\"vp-meta\">营收YoY中位 <b>-10.9%</b> · PE中位 <b>19.8×</b> · 样本：云南白药/片仔癀/华润三九</span>",
       "tagHTML": "中药（<span class=\"up\">近一年 8.9%</span>）"
      },
      {
       "tag": "AI制药（近一年 —）",
       "html": "晶泰/英矽/剂泰三小龙齐聚港交所，平台合作+产品授权双轮变现；晶泰DoveTree近60亿美元、英矽礼来27.5亿美元验证商业模式，但盈利可持续性待考。研判观点。<br><span class=\"vp-meta\">营收YoY中位 <b>-34.5%</b> · PE中位 <b>—×</b> · 样本：晶泰/英矽/剂泰（2025年报口径）</span>"
      }
     ]
    },
    {
     "type": "table",
     "title": "子板块中位读数（核心33家基准）",
     "subtitle": "按核心33家子板块取中位数",
     "columns": [
      {
       "key": "sub",
       "label": "子板块",
       "align": "left"
      },
      {
       "key": "n",
       "label": "样本",
       "unit": "家"
      },
      {
       "key": "chg",
       "label": "当日涨跌",
       "unit": "%",
       "type": "pct",
       "digits": 2
      },
      {
       "key": "yoy",
       "label": "营收YoY",
       "unit": "%",
       "type": "pct",
       "digits": 1
      },
      {
       "key": "gm",
       "label": "毛利率",
       "unit": "%",
       "digits": 1
      },
      {
       "key": "pe",
       "label": "PE中位",
       "unit": "×",
       "digits": 1
      }
     ],
     "rows": [
      {
       "sub": "器械",
       "n": 2,
       "chg": 2.1,
       "yoy": 13.5,
       "gm": 16.6,
       "pe": 42.2
      },
      {
       "sub": "医疗服务",
       "n": 1,
       "chg": 1.0,
       "yoy": 7.1,
       "gm": 21.7,
       "pe": 35.6
      },
      {
       "sub": "原料药/制剂",
       "n": 1,
       "chg": 1.0,
       "yoy": 10.1,
       "gm": 35.2,
       "pe": 10.7
      },
      {
       "sub": "医药商业",
       "n": 1,
       "chg": 0.9,
       "yoy": 2.7,
       "gm": 2.5,
       "pe": 11.8
      },
      {
       "sub": "创新药/化药",
       "n": 5,
       "chg": -0.3,
       "yoy": 20.6,
       "gm": 66.0,
       "pe": 36.4
      },
      {
       "sub": "中药",
       "n": 3,
       "chg": -0.3,
       "yoy": -10.9,
       "gm": 10.3,
       "pe": 19.8
      },
      {
       "sub": "创新药/生物药",
       "n": 11,
       "chg": -1.6,
       "yoy": 26.8,
       "gm": 57.4,
       "pe": 16.3
      },
      {
       "sub": "CXO",
       "n": 5,
       "chg": -2.2,
       "yoy": 20.9,
       "gm": 20.2,
       "pe": 32.2
      },
      {
       "sub": "疫苗",
       "n": 1,
       "chg": -5.0,
       "yoy": -7.4,
       "gm": 4.4,
       "pe": -2.3
      },
      {
       "sub": "AI制药",
       "n": 3,
       "chg": null,
       "yoy": 201.2,
       "gm": 98.2,
       "pe": null
      }
     ],
     "note": "行情来源：富途futu CLI；财务来源：富途futu CLI（核心33家）"
    },
    {
     "type": "chart",
     "id": "subchg",
     "title": "子板块当日涨跌中位数（核心33家）",
     "subtitle": "红涨绿跌，2026-12-11",
     "height": 340,
     "x": [
      "器械",
      "医疗服务",
      "原料药/制剂",
      "医药商业",
      "创新药/化药",
      "中药",
      "创新药/生物药",
      "CXO",
      "疫苗",
      "AI制药"
     ],
     "series": [
      {
       "name": "当日涨跌",
       "type": "bar",
       "data": [
        2.1,
        1.0,
        1.0,
        0.9,
        -0.3,
        -0.3,
        -1.6,
        -2.2,
        -5.0,
        null
       ],
       "colorBySign": true,
       "barWidth": "48%"
      }
     ],
     "yAxes": [
      {
       "name": "%"
      }
     ],
     "csv": [
      [
       "子板块",
       "当日涨跌%"
      ],
      [
       "器械",
       2.1
      ],
      [
       "医疗服务",
       1.0
      ],
      [
       "原料药/制剂",
       1.0
      ],
      [
       "医药商业",
       0.9
      ],
      [
       "创新药/化药",
       -0.3
      ],
      [
       "中药",
       -0.3
      ],
      [
       "创新药/生物药",
       -1.6
      ],
      [
       "CXO",
       -2.2
      ],
      [
       "疫苗",
       -5.0
      ],
      [
       "AI制药",
       null
      ]
     ],
     "note": "来源：腾讯财经行情 qt.gtimg.cn 收盘2026-12-11；市值单位A股=人民币亿元、港股=港元亿元，不跨币种加总"
    },
    {
     "type": "newscard",
     "title": "行业重要新闻速览（近一月 · 中美BD/监管/业绩）",
     "subtitle": "仅收录 2026-11-12 以来中美大型BD授权、监管审批、行业突破与头部公司业绩，均标注来源与日期",
     "items": [
      {
       "date": "2026-12-11",
       "tag": "BD交易",
       "title": "信达生物siRNA疗法授权出海，BD首付款进入亿美元级",
       "summary": "信达生物12月11日公告siRNA疗法对外授权交易，首付款进入亿美元级。医疗健康周报统计显示，2026年末中国创新药BD首付款规模化，\"买平台\"趋势延续。",
       "impact": "siRNA新模态出海，验证信达平台化BD能力",
       "conf": 100,
       "src": "证券之星/信达生物公告 2026-12-11",
       "url": "https://www.stockstar.com/"
      },
      {
       "date": "2026-12-10",
       "tag": "监管",
       "title": "复星医药欧捷能(奥吡卡朋胶囊)获NMPA批准上市",
       "summary": "12月10日复星医药许可引进的第三代COMT抑制剂欧捷能(ONGENTYS)获NMPA批准，联合左旋多巴治疗成人帕金森病及剂末现象，每日一次口服。",
       "impact": "复星医药引进品种商业化落地，丰富神经系统产品线",
       "conf": 100,
       "src": "搜狐财经/复星医药公告 2026-12-10",
       "url": "https://business.sohu.com/"
      },
      {
       "date": "2026-12-08",
       "tag": "监管",
       "title": "中国生物制药LM-302拟纳入突破性治疗品种",
       "summary": "12月8日CDE公示，中国生物制药旗下礼新医药维特柯妥拜单抗(LM-302, CLDN18.2 ADC)拟纳入突破性治疗品种，联合吉西他滨一线治疗CLDN18.2阳性不可切除胃癌/胰腺癌。",
       "impact": "CLDN18.2 ADC差异化适应症获监管认可",
       "conf": 100,
       "src": "CDE/癌度快报 2026-12-08",
       "url": "https://www.cde.org.cn/"
      },
      {
       "date": "2026-12-07",
       "tag": "行业突破",
       "title": "银诺医药依苏帕格鲁肽α获批全球首个GLP-1双周制剂",
       "summary": "12月7日NMPA批准银诺医药依苏帕格鲁肽α(怡诺轻)双周一次给药方案新药补充申请，成为全球首个获批的GLP-1双周制剂，2型糖尿病患者体内平均半衰期约204小时。",
       "impact": "长效GLP-1差异化给药方案，提升患者依从性",
       "conf": 100,
       "src": "国家药监局 2026-12-07",
       "url": "https://www.nmpa.gov.cn/yaopin/ypjgdt/index.html"
      },
      {
       "date": "2026-12-10",
       "tag": "行业数据",
       "title": "前11个月中国创新药对外授权金额近1700亿美元",
       "summary": "截至2026年12月10日，2026年前11个月中国创新药对外授权（License-out）潜在交易金额达1688亿美元，再创新高。港股创新药ETF相关指数当日涨超1%，百奥赛图-B、复宏汉霖、基石药业等领涨。",
       "impact": "出海从\"买分子\"转向\"买平台\"，具备持续产出能力的平台型公司估值溢价",
       "conf": 100,
       "src": "界面新闻 2026-12-10",
       "url": "https://www.jiemian.com/"
      },
      {
       "date": "2026-12-03",
       "tag": "BD交易",
       "title": "首付款占比升至约6%，中国创新药BD定价趋于理性",
       "summary": "据中国商报网，截至2026年10月17日国内药企对外授权209笔，首付款合计突破80亿美元，总金额超1400亿美元，首付款占比约6%，与全球创新药交易合理水平接轨。",
       "impact": "首付占比回落反映MNC更依赖里程碑付款，需关注后续兑现能力",
       "conf": 100,
       "src": "新浪财经 2026-12-03",
       "url": "https://finance.sina.com.cn/"
      },
      {
       "date": "2026-12-02",
       "tag": "监管",
       "title": "FDA拒绝Summit/康方依沃西单抗NSCLC上市申请",
       "summary": "11月16日FDA拒绝Summit Therapeutics的依沃西单抗（ivonescimab）BLA（局部晚期/转移性NSCLC）。此前HARMONi-2头对头K药OS阳性（mOS 30.8 vs 22.6月，HR=0.73），HARMONi-3肺鳞癌PFS阳性。",
       "impact": "依沃西美国上市节奏推迟，但头对头数据Still BIC，海外价值重估延后；影响康方/Summit估值",
       "conf": 100,
       "src": "Pharmaceutical Business Review / FDA 2026-11-16",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-11-30",
       "tag": "BD交易",
       "title": "天广实三特异性抗体MBS314授权Bravera Bio，总金额近12亿美元",
       "summary": "天广实与康源博创将CD3/BCMA/GPRC5D三特异性抗体MBS314大中华区外全球权益授权Bravera Bio，首付款及近期里程碑1.05亿美元，总额最高11.95亿美元，含股权对价。",
       "impact": "多特异性抗体成为出海新热点，NewCo+股权模式持续",
       "conf": 100,
       "src": "公司公告 2026-11-30",
       "url": "https://www.cninfo.com.cn/"
      },
      {
       "date": "2026-11-29",
       "tag": "行业数据",
       "title": "2026年License-out前十大交易合计约968亿美元，9笔为平台型合作",
       "summary": "东吴医药周报：截至11月29日，2026年中国License-out总金额前10大交易合计约968亿美元，其中9笔为多项目或平台型合作，仅荣昌生物—艾伯维（RC148）为单分子授权。MNC从\"买资产\"转向\"买持续产出候选药物的能力\"。",
       "impact": "平台型BD（药明生物/晶泰/信达）成主流，单一分子授权稀缺性上升",
       "conf": 100,
       "src": "东方财富/东吴证券 2026-11-29",
       "url": "https://data.eastmoney.com/"
      },
      {
       "date": "2026-11-25",
       "tag": "BD交易",
       "title": "翰森制药EGFR/c-Met双抗ADC授权拜耳，总包32.5亿美元",
       "summary": "翰森制药将HS-20122（EGFR/c-Met双特异性ADC）大中华区外全球权益授予拜耳，首付款1.5亿美元，里程碑最高31亿美元，分级特许权使用费。",
       "impact": "双抗ADC赛道获MNC认可，验证翰森平台出海能力",
       "conf": 100,
       "src": "公司公告 2026-11-25",
       "url": "https://www.cninfo.com.cn/"
      },
      {
       "date": "2026-11-18",
       "tag": "BD交易",
       "title": "百利天恒收到BMS第二笔2.5亿美元里程碑付款",
       "summary": "百利天恒子公司SystImmune就伦康依隆妥单抗（EGFR-HER3双抗）全球合作收到BMS第二笔2.5亿美元里程碑，累计到账13亿美元，后续还有最高71亿美元潜在付款。",
       "impact": "FIC双抗出海兑现，里程碑回收验证交易质量",
       "conf": 100,
       "src": "公司公告 2026-11-18",
       "url": "https://www.cninfo.com.cn/"
      },
      {
       "date": "2026-11-16",
       "tag": "BD交易",
       "title": "信达生物NewCo合作方Ollin被强生22亿美元收购",
       "summary": "信达生物合作方Ollin Biosciences被强生收购，核心资产OLN324源自信达IBI324（VEGF/Ang2双抗）。强生付22亿美元首付款+最高11.25亿美元里程碑。",
       "impact": "NewCo模式退出路径兑现，信达早期管线价值获MNC验证",
       "conf": 100,
       "src": "公司公告 2026-11-16",
       "url": "https://www.cninfo.com.cn/"
      },
      {
       "date": "2026-11-13",
       "tag": "BD交易",
       "title": "荣昌生物RC298纳入Vor Bio许可协议，首付5600万美元",
       "summary": "荣昌生物将新一代BAFF/APRIL双靶点抑制剂RC298纳入与Vor Bio的许可协议，Vor Bio获大中华区外全球权益，首付款约5600万美元（含认股权证），开发里程碑最高3亿美元。",
       "impact": "自免双靶点出海，认股权证占比高反映NewCo融资结构调整",
       "conf": 100,
       "src": "公司公告 2026-11-13",
       "url": "https://www.cninfo.com.cn/"
      },
      {
       "date": "2026-11-13",
       "tag": "行业突破",
       "title": "NewCo公司Windward Bio纳斯达克上市首日涨68%",
       "summary": "由和铂医药、科伦博泰、荃信生物等授权管线支撑的NewCo公司Windward Bio（WWB）在纳斯达克挂牌，IPO定价17美元、募资2.25亿美元，首日涨68%，市值约16.5亿美元。两款核心管线WIN378/WIN027均源自中国药企授权。",
       "impact": "中国创新药NewCo模式获美股验证，拓宽中小Biotech出海融资路径",
       "conf": 100,
       "src": "公司公告/纳斯达克 2026-11-13",
       "url": "https://www.cninfo.com.cn/"
      }
     ],
     "note": "来源见每条新闻；影响研判为基于公开信息的分析，非投资建议。"
    },
    {
     "type": "table",
     "title": "美国专利悬崖（未来 LOE 时间表）",
     "subtitle": "仅列 2027 年及以后美国独占到期的全球大品种；销售额为公开财报口径约数",
     "columns": [
      {
       "key": "drug",
       "label": "品种",
       "align": "left",
       "wrap": true
      },
      {
       "key": "co",
       "label": "原研",
       "align": "left"
      },
      {
       "key": "loe",
       "label": "美国独占到期",
       "align": "left"
      },
      {
       "key": "sales",
       "label": "美国年销售额",
       "unit": "亿美元",
       "align": "left"
      },
      {
       "key": "impact",
       "label": "影响与对冲",
       "align": "left",
       "wrap": true
      },
      {
       "key": "urgency",
       "label": "紧迫度",
       "align": "left"
      },
      {
       "key": "src",
       "label": "来源",
       "align": "left",
       "wrap": true
      }
     ],
     "rows": [
      {
       "drug": "Keytruda（K药/帕博利珠单抗）",
       "co": "Merck",
       "loe": "2028（美国）",
       "sales": 210,
       "impact": "全球药王；皮下剂型(2025获批)+ADC管线接力，但2028后美国收入仍将显著下台阶",
       "urgency": "重大",
       "src": "Merck 10-K / 公开专利信息"
      },
      {
       "drug": "Opdivo（O药/纳武利尤单抗）",
       "co": "BMS",
       "loe": "2028（美国）",
       "sales": 48,
       "impact": "与K药同批到期；皮下剂型与联合疗法对冲有限",
       "urgency": "重大",
       "src": "BMS 10-K"
      },
      {
       "drug": "Eliquis（阿哌沙班）",
       "co": "BMS/辉瑞",
       "loe": "2028（美国和解协议）",
       "sales": 110,
       "impact": "抗凝大品种；Medicare谈判价2026生效，2028仿制准入",
       "urgency": "重大",
       "src": "BMS/Pfizer 10-K、和解协议披露"
      },
      {
       "drug": "Darzalex（达雷妥尤单抗）",
       "co": "J&J",
       "loe": "2029（美国）",
       "sales": 65,
       "impact": "多发性骨髓瘤基石；皮下剂型专利延展，细胞治疗接棒",
       "urgency": "重大",
       "src": "J&J 10-K"
      },
      {
       "drug": "Imbruvica（伊布替尼）",
       "co": "AbbVie/J&J",
       "loe": "2027-2028",
       "sales": 22,
       "impact": "BTK一代，已被二代BTK与BCL-2替代，收入持续下滑",
       "urgency": "高",
       "src": "AbbVie 10-K"
      },
      {
       "drug": "Eylea（阿柏西普）",
       "co": "Regeneron",
       "loe": "2027-2028（高浓度剂型延展）",
       "sales": 55,
       "impact": "眼科大品种；Vabysmo竞争 + 生物类似药2026起陆续进入",
       "urgency": "高",
       "src": "Regeneron 10-K"
      },
      {
       "drug": "Xtandi（恩扎卢胺）",
       "co": "Astellas/辉瑞",
       "loe": "2027（美国）",
       "sales": 40,
       "impact": "前列腺癌主力，仿制侵蚀，向早期适应症前移对冲",
       "urgency": "高",
       "src": "Astellas 10-K"
      },
      {
       "drug": "Entresto（沙库巴曲缬沙坦）",
       "co": "诺华",
       "loe": "2027（美国）",
       "sales": 45,
       "impact": "心衰大品种；仿制+Medicare谈判双重压力",
       "urgency": "高",
       "src": "Novartis 年报"
      },
      {
       "drug": "Ibrance（哌柏西利）",
       "co": "辉瑞",
       "loe": "2027-2028",
       "sales": 30,
       "impact": "CDK4/6首发，竞品与仿制同时挤压",
       "urgency": "中",
       "src": "Pfizer 10-K"
      },
      {
       "drug": "Xeljanz（托法替布）",
       "co": "辉瑞",
       "loe": "2028",
       "sales": 12,
       "impact": "JAK抑制剂，安全性标签已限制使用",
       "urgency": "中",
       "src": "Pfizer 10-K"
      },
      {
       "drug": "Vyndaqel/Vyndamax（氯苯唑酸）",
       "co": "辉瑞",
       "loe": "2028+",
       "sales": 55,
       "impact": "ATTR-CM稀缺品种，专利延展与适应症扩展对冲",
       "urgency": "中",
       "src": "Pfizer 10-K"
      },
      {
       "drug": "Jardiance（恩格列净）",
       "co": "勃林格/礼来",
       "loe": "2028-2029",
       "sales": 70,
       "impact": "SGLT2龙头；Medicare谈判+仿制，心衰/肾病适应症支撑",
       "urgency": "重大",
       "src": "Boehringer/Lilly 年报"
      },
      {
       "drug": "Cosentyx（司库奇尤单抗）",
       "co": "诺华",
       "loe": "2029-2030",
       "sales": 35,
       "impact": "IL-17A，自免竞争加剧",
       "urgency": "中",
       "src": "Novartis 年报"
      },
      {
       "drug": "Tagrisso（奥希替尼）",
       "co": "阿斯利康",
       "loe": "2029-2030",
       "sales": 45,
       "impact": "EGFR三代龙头，ADC与四代EGFR在研接棒",
       "urgency": "中",
       "src": "AstraZeneca 年报"
      },
      {
       "drug": "Imfinzi（度伐利尤单抗）",
       "co": "阿斯利康",
       "loe": "2029-2030",
       "sales": 30,
       "impact": "PD-L1，围手术期适应症扩张对冲",
       "urgency": "中",
       "src": "AstraZeneca 年报"
      },
      {
       "drug": "Lynparza（奥拉帕利）",
       "co": "阿斯利康/默沙东",
       "loe": "2028-2029",
       "sales": 25,
       "impact": "PARP龙头，竞品与仿制压力",
       "urgency": "中",
       "src": "AstraZeneca 年报"
      },
      {
       "drug": "Verzenio（阿贝西利）",
       "co": "礼来",
       "loe": "2029",
       "sales": 35,
       "impact": "CDK4/6，早期乳腺癌辅助治疗支撑",
       "urgency": "中",
       "src": "Lilly 10-K"
      },
      {
       "drug": "Ocrevus（奥瑞珠单抗）",
       "co": "罗氏",
       "loe": "2029",
       "sales": 55,
       "impact": "多发性硬化龙头；皮下剂型延长生命周期",
       "urgency": "中",
       "src": "Roche 年报"
      },
      {
       "drug": "Hemlibra（艾美赛珠单抗）",
       "co": "罗氏",
       "loe": "2029-2030",
       "sales": 45,
       "impact": "血友病A标准疗法，竞品有限",
       "urgency": "中",
       "src": "Roche 年报"
      },
      {
       "drug": "Shingrix（重组带状疱疹疫苗）",
       "co": "GSK",
       "loe": "2028-2030",
       "sales": 25,
       "impact": "疫苗品种，专利与工艺壁垒高，竞争少",
       "urgency": "中",
       "src": "GSK 年报"
      },
      {
       "drug": "Trelegy（氟替美维）",
       "co": "GSK",
       "loe": "2028-2029",
       "sales": 25,
       "impact": "COPD三联，吸入器专利与仿制博弈",
       "urgency": "中",
       "src": "GSK 年报"
      },
      {
       "drug": "Prevnar 20（肺炎球菌结合疫苗）",
       "co": "辉瑞",
       "loe": "2027-2028",
       "sales": 25,
       "impact": "肺炎疫苗，默沙东V116竞争",
       "urgency": "中",
       "src": "Pfizer 10-K"
      },
      {
       "drug": "Vraylar（卡利拉嗪）",
       "co": "AbbVie",
       "loe": "2029",
       "sales": 30,
       "impact": "精神科口服，适应症扩展支撑",
       "urgency": "中",
       "src": "AbbVie 10-K"
      },
      {
       "drug": "Skyrizi（瑞莎珠单抗）",
       "co": "AbbVie",
       "loe": "2030+",
       "sales": 90,
       "impact": "接棒Humira的核心资产，专利期长",
       "urgency": "远",
       "src": "AbbVie 10-K"
      },
      {
       "drug": "Dupixent（度普利尤单抗）",
       "co": "赛诺菲/再生元",
       "loe": "2031",
       "sales": 100,
       "impact": "自免超级大品种，COPD等新适应症扩张",
       "urgency": "远",
       "src": "Sanofi/Regeneron 年报"
      },
      {
       "drug": "Ozempic/Wegovy（司美格鲁肽）",
       "co": "诺和诺德",
       "loe": "2031（美国）",
       "sales": 200,
       "impact": "GLP-1减重龙头，专利期仍长；口服剂型与复方在研",
       "urgency": "远",
       "src": "Novo Nordisk 年报"
      },
      {
       "drug": "Mounjaro/Zepbound（替尔泊肽）",
       "co": "礼来",
       "loe": "2036",
       "sales": 150,
       "impact": "GIP/GLP-1双靶点，专利期最长，减重放量",
       "urgency": "远",
       "src": "Lilly 10-K"
      },
      {
       "drug": "Biktarvy（比克替拉韦复方）",
       "co": "吉利德",
       "loe": "2033",
       "sales": 120,
       "impact": "HIV单片复方龙头，长效注射剂接棒",
       "urgency": "远",
       "src": "Gilead 10-K"
      },
      {
       "drug": "Tremfya（古塞奇尤单抗）",
       "co": "J&J",
       "loe": "2031",
       "sales": 35,
       "impact": "IL-23，IBD适应症扩张",
       "urgency": "远",
       "src": "J&J 10-K"
      },
      {
       "drug": "Taltz（依奇珠单抗）",
       "co": "礼来",
       "loe": "2031",
       "sales": 20,
       "impact": "IL-17A，自免组合协同",
       "urgency": "远",
       "src": "Lilly 10-K"
      }
     ],
     "note": "来源：各公司 10-K/年报、公开专利与和解协议信息（检索日 2026-12-12）。LOE 年份为美国市场口径，实际仿制/类似药准入受专利诉讼与和解影响，具体以公司披露为准。"
    },
    {
     "type": "table",
     "title": "结构化风险敞口矩阵（按子板块研判）",
     "subtitle": "集采 / 地缘 / 临床 / 估值 四维分级，研判口径",
     "columns": [
      {
       "key": "seg",
       "label": "子板块",
       "align": "left"
      },
      {
       "key": "collect",
       "label": "集采风险",
       "align": "left"
      },
      {
       "key": "geo",
       "label": "地缘风险",
       "align": "left"
      },
      {
       "key": "clinical",
       "label": "临床失败",
       "align": "left"
      },
      {
       "key": "val",
       "label": "估值波动",
       "align": "left"
      },
      {
       "key": "note",
       "label": "研判说明",
       "align": "left"
      }
     ],
     "rows": [
      {
       "seg": "CXO",
       "collect": "低",
       "geo": "高",
       "clinical": "低",
       "val": "中",
       "note": "海外收入占比高→地缘(BIOSECURE)为主要尾部风险；订单可见度高"
      },
      {
       "seg": "创新药/生物药",
       "collect": "中",
       "geo": "中",
       "clinical": "高",
       "val": "高",
       "note": "临床读出失败是首要证伪点；未盈利标的估值波动大"
      },
      {
       "seg": "创新药/化药",
       "collect": "中",
       "geo": "中",
       "clinical": "高",
       "val": "中",
       "note": "仿制药品种受集采，创新管线看读出；BD兑现放大波动"
      },
      {
       "seg": "器械",
       "collect": "中",
       "geo": "中",
       "clinical": "低",
       "val": "中",
       "note": "高值耗材集采+国产替代；出海看注册与渠道"
      },
      {
       "seg": "中药",
       "collect": "低",
       "geo": "低",
       "clinical": "低",
       "val": "低",
       "note": "OTC/品牌品种集采敞口小；提价与库存周期为主"
      },
      {
       "seg": "疫苗",
       "collect": "中",
       "geo": "低",
       "clinical": "中",
       "val": "中",
       "note": "批签发节奏与新品种放量；智飞等代理品种波动"
      },
      {
       "seg": "医药商业",
       "collect": "低",
       "geo": "低",
       "clinical": "低",
       "val": "低",
       "note": "低毛利高周转，政策扰动有限"
      },
      {
       "seg": "医疗服务",
       "collect": "低",
       "geo": "低",
       "clinical": "低",
       "val": "中",
       "note": "消费医疗属性，看门诊量与扩张节奏"
      },
      {
       "seg": "原料药/制剂",
       "collect": "高",
       "geo": "中",
       "clinical": "低",
       "val": "低",
       "note": "原料药价格周期+环保，制剂端受集采"
      }
     ],
     "note": "分级为研究研判（高/中/低），非量化敞口百分比。地缘=BIOSECURE/COINS Act 等出海政策；集采=医保谈判与带量采购降价。"
    }
   ]
  },
  {
   "id": "companies",
   "label": "核心公司",
   "hero": {
    "eyebrow": "CORE 30 + FULL UNIVERSE",
    "title": "公司全景 <em>核心33家基准 + 全市场113家</em>",
    "lead": "核心33家为全站研究基准（上表财务/估值/催化全部以此为准）；下表为全市场≥100亿清单，可筛选核心33家、搜索、排序、导出。财务数据接口=富途futu CLI。",
    "kpis": [
     {
      "label": "核心基准",
      "num": 33,
      "unit": "家"
     },
     {
      "label": "全市场(去重)",
      "num": 106,
      "unit": "家"
     },
     {
      "label": "A股",
      "num": 79,
      "unit": "家"
     },
     {
      "label": "港股",
      "num": 27,
      "unit": "家"
     }
    ]
   },
   "blocks": [
    {
     "type": "table",
     "title": "核心33家 · NTM估值基准（券商一致预期口径）",
     "subtitle": "PE(NTM)=最新价÷FY2027一致预期EPS；增速=EPS 26→27；目标空间按券商目标价（中位/区间中值）；评级为买入+增持家数；无覆盖显示—",
     "columns": [
      {
       "key": "rank",
       "label": "#",
       "align": "left"
      },
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "code",
       "label": "代码",
       "align": "left"
      },
      {
       "key": "sub",
       "label": "子板块",
       "align": "left"
      },
      {
       "key": "mcap",
       "label": "总市值(原币)",
       "unit": "亿",
       "digits": 0
      },
      {
       "key": "mcap_cny",
       "label": "市值(亿元RMB)",
       "digits": 0
      },
      {
       "key": "pe_ntm",
       "label": "PE(NTM)",
       "digits": 1
      },
      {
       "key": "eps_g",
       "label": "EPS增速26→27",
       "type": "pct",
       "digits": 1
      },
      {
       "key": "tp_space",
       "label": "目标空间",
       "type": "pct",
       "digits": 1
      },
      {
       "key": "rating_buy",
       "label": "买入/增持",
       "digits": 0
      },
      {
       "key": "chg",
       "label": "当日",
       "type": "pct",
       "digits": 2
      }
     ],
     "rows": [
      {
       "rank": 1,
       "name": "药明康德",
       "code": "603259.SH",
       "market": "A",
       "sub": "CXO",
       "rev": 166.4,
       "yoy": 38.0,
       "gm": 63.3,
       "nm": 50.0,
       "np": 83.2,
       "chg": 0.64,
       "pe": 16.98,
       "mcap": 4495.3,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "mcap_cny": 4495.3,
       "pe_ntm": 15.6,
       "eps_g": 18.9,
       "tp_space": 31.9,
       "rating_buy": null
      },
      {
       "rank": 2,
       "name": "百济神州",
       "code": "688235.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "rev": 127.7,
       "yoy": 26.8,
       "gm": 23.2,
       "nm": 21.8,
       "np": 27.8,
       "chg": -2.26,
       "pe": 70.616,
       "mcap": 4503.47,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "mcap_cny": 4503.5,
       "pe_ntm": 47.7,
       "eps_g": 43.9,
       "tp_space": 13.4,
       "rating_buy": null
      },
      {
       "rank": 3,
       "name": "恒瑞医药",
       "code": "600276.SH",
       "market": "A",
       "sub": "创新药/化药",
       "rev": 89.5,
       "yoy": 20.6,
       "gm": 31.0,
       "nm": 27.4,
       "np": 24.6,
       "chg": -0.27,
       "pe": 36.36,
       "mcap": 3229.0,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "mcap_cny": 3229.0,
       "pe_ntm": 30.8,
       "eps_g": 14.7,
       "tp_space": 41.4,
       "rating_buy": null
      },
      {
       "rank": 4,
       "name": "迈瑞医疗",
       "code": "300760.SZ",
       "market": "A",
       "sub": "器械",
       "rev": 93.5,
       "yoy": 2.9,
       "gm": 30.8,
       "nm": 25.5,
       "np": 23.9,
       "chg": 1.14,
       "pe": 29.255,
       "mcap": 2267.16,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "mcap_cny": 2267.2,
       "pe_ntm": 23.2,
       "eps_g": 16.4,
       "tp_space": 15.1,
       "rating_buy": null
      },
      {
       "rank": 5,
       "name": "翰森制药",
       "code": "03692.HK",
       "market": "HK",
       "sub": "创新药/化药",
       "rev": 150.3,
       "yoy": 22.6,
       "gm": 90.0,
       "nm": 37.0,
       "np": 55.6,
       "chg": -0.93,
       "pe": 28.548,
       "mcap": 2195.22,
       "ccy": "HKD",
       "period": "2025年报",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "mcap_cny": 2019.6,
       "pe_ntm": 32.2,
       "eps_g": 5.7,
       "tp_space": 34.6,
       "rating_buy": 17
      },
      {
       "rank": 6,
       "name": "药明生物",
       "code": "02269.HK",
       "market": "HK",
       "sub": "CXO",
       "rev": 217.9,
       "yoy": 16.7,
       "gm": 46.0,
       "nm": 22.5,
       "np": 49.1,
       "chg": -1.44,
       "pe": 32.162,
       "mcap": 1855.37,
       "ccy": "HKD",
       "period": "2025年报",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "mcap_cny": 1706.9,
       "pe_ntm": 26.4,
       "eps_g": 22.0,
       "tp_space": 33.2,
       "rating_buy": 13
      },
      {
       "rank": 7,
       "name": "信达生物",
       "code": "01801.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "rev": 130.4,
       "yoy": 38.4,
       "gm": 86.5,
       "nm": 6.2,
       "np": 8.1,
       "chg": -1.08,
       "pe": 113.115,
       "mcap": 1605.75,
       "ccy": "HKD",
       "period": "2025年报",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "mcap_cny": 1477.3,
       "pe_ntm": 45.2,
       "eps_g": 48.2,
       "tp_space": 43.7,
       "rating_buy": 19
      },
      {
       "rank": 8,
       "name": "中国生物制药",
       "code": "01177.HK",
       "market": "HK",
       "sub": "创新药/化药",
       "rev": 318.3,
       "yoy": 10.3,
       "gm": 82.1,
       "nm": 7.4,
       "np": 23.4,
       "chg": 0.5,
       "pe": 41.02,
       "mcap": 1126.58,
       "ccy": "HKD",
       "period": "2025年报",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "mcap_cny": 1036.5,
       "pe_ntm": 22.7,
       "eps_g": -1.7,
       "tp_space": 45.8,
       "rating_buy": 17
      },
      {
       "rank": 9,
       "name": "科伦博泰生物",
       "code": "06990.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "rev": 20.6,
       "yoy": 6.5,
       "gm": 71.9,
       "nm": -18.6,
       "np": -3.8,
       "chg": -1.6,
       "pe": 640.659,
       "mcap": 1114.81,
       "ccy": "HKD",
       "period": "2025年报",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "mcap_cny": 1025.6,
       "pe_ntm": 143.4,
       "eps_g": 238.7,
       "tp_space": 34.2,
       "rating_buy": 14
      },
      {
       "rank": 10,
       "name": "百利天恒",
       "code": "688506.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "rev": 19.1,
       "yoy": 0.6,
       "gm": 57.4,
       "nm": 48.9,
       "np": 9.3,
       "chg": 0.57,
       "pe": -85.728,
       "mcap": 1083.79,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "mcap_cny": 1083.8,
       "pe_ntm": null,
       "eps_g": null,
       "tp_space": 59.9,
       "rating_buy": null
      },
      {
       "rank": 11,
       "name": "云南白药",
       "code": "000538.SZ",
       "market": "A",
       "sub": "中药",
       "rev": 103.7,
       "yoy": 10.4,
       "gm": 12.4,
       "nm": 10.8,
       "np": 11.2,
       "chg": -0.33,
       "pe": 19.794,
       "mcap": 1029.16,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "mcap_cny": 1029.2,
       "pe_ntm": 17.7,
       "eps_g": 7.6,
       "tp_space": 10.5,
       "rating_buy": null
      },
      {
       "rank": 12,
       "name": "联影医疗",
       "code": "688271.SH",
       "market": "A",
       "sub": "器械",
       "rev": 35.3,
       "yoy": 24.1,
       "gm": 2.3,
       "nm": 3.9,
       "np": 1.4,
       "chg": 3.11,
       "pe": 55.154,
       "mcap": 984.13,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "mcap_cny": 984.1,
       "pe_ntm": 36.3,
       "eps_g": 24.5,
       "tp_space": 17.7,
       "rating_buy": null
      },
      {
       "rank": 13,
       "name": "石药集团",
       "code": "01093.HK",
       "market": "HK",
       "sub": "创新药/化药",
       "rev": 64.7,
       "yoy": -7.8,
       "gm": 66.0,
       "nm": 13.3,
       "np": 8.6,
       "chg": -1.05,
       "pe": 11.228,
       "mcap": 974.22,
       "ccy": "HKD",
       "period": "2026中报",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "mcap_cny": 896.3,
       "pe_ntm": 17.5,
       "eps_g": -35.0,
       "tp_space": 41.9,
       "rating_buy": 13
      },
      {
       "rank": 14,
       "name": "康方生物",
       "code": "09926.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "rev": 30.6,
       "yoy": 43.9,
       "gm": 78.7,
       "nm": -36.4,
       "np": -11.1,
       "chg": -1.59,
       "pe": -73.372,
       "mcap": 816.91,
       "ccy": "HKD",
       "period": "2025年报",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "mcap_cny": 751.6,
       "pe_ntm": 165.8,
       "eps_g": null,
       "tp_space": 58.9,
       "rating_buy": 14
      },
      {
       "rank": 15,
       "name": "康龙化成",
       "code": "300759.SZ",
       "market": "A",
       "sub": "CXO",
       "rev": 44.1,
       "yoy": 20.9,
       "gm": 13.9,
       "nm": 11.3,
       "np": 5.0,
       "chg": -2.38,
       "pe": 45.565,
       "mcap": 806.2,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "mcap_cny": 806.2,
       "pe_ntm": 24.3,
       "eps_g": 28.4,
       "tp_space": 31.5,
       "rating_buy": null
      },
      {
       "rank": 16,
       "name": "科伦药业",
       "code": "002422.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "rev": 42.7,
       "yoy": 1.9,
       "gm": 10.0,
       "nm": 7.9,
       "np": 3.4,
       "chg": -2.12,
       "pe": 36.661,
       "mcap": 721.42,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "mcap_cny": 721.4,
       "pe_ntm": 32.2,
       "eps_g": 19.3,
       "tp_space": 19.2,
       "rating_buy": null
      },
      {
       "rank": 17,
       "name": "复星医药",
       "code": "600196.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "rev": 100.2,
       "yoy": 1.4,
       "gm": 12.9,
       "nm": 9.4,
       "np": 9.5,
       "chg": 0.71,
       "pe": 16.268,
       "mcap": 571.74,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "mcap_cny": 571.7,
       "pe_ntm": 13.1,
       "eps_g": 17.1,
       "tp_space": 105.5,
       "rating_buy": null
      },
      {
       "rank": 18,
       "name": "荣昌生物",
       "code": "688331.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "rev": 9.1,
       "yoy": 46.4,
       "gm": 67.1,
       "nm": 67.1,
       "np": 6.1,
       "chg": -1.08,
       "pe": 8.581,
       "mcap": 560.7,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "mcap_cny": 560.7,
       "pe_ntm": 81.9,
       "eps_g": -84.5,
       "tp_space": 55.9,
       "rating_buy": null
      },
      {
       "rank": 19,
       "name": "凯莱英",
       "code": "002821.SZ",
       "market": "A",
       "sub": "CXO",
       "rev": 17.9,
       "yoy": 24.0,
       "gm": 20.2,
       "nm": 18.6,
       "np": 3.3,
       "chg": -2.18,
       "pe": 43.079,
       "mcap": 510.35,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "mcap_cny": 510.4,
       "pe_ntm": 28.4,
       "eps_g": 31.8,
       "tp_space": 50.3,
       "rating_buy": null
      },
      {
       "rank": 20,
       "name": "上海医药",
       "code": "601607.SH",
       "market": "A",
       "sub": "医药商业",
       "rev": 754.9,
       "yoy": 2.7,
       "gm": 2.5,
       "nm": 1.4,
       "np": 10.8,
       "chg": 0.92,
       "pe": 11.81,
       "mcap": 609.65,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "mcap_cny": 609.6,
       "pe_ntm": 10.4,
       "eps_g": 7.8,
       "tp_space": 34.7,
       "rating_buy": null
      },
      {
       "rank": 21,
       "name": "华东医药",
       "code": "000963.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "rev": 109.5,
       "yoy": -0.3,
       "gm": 9.6,
       "nm": 8.3,
       "np": 9.1,
       "chg": -0.89,
       "pe": 12.503,
       "mcap": 430.02,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "mcap_cny": 430.0,
       "pe_ntm": 12.0,
       "eps_g": 1.1,
       "tp_space": 78.0,
       "rating_buy": null
      },
      {
       "rank": 22,
       "name": "诺诚健华",
       "code": "688428.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "rev": 9.6,
       "yoy": 150.6,
       "gm": 42.9,
       "nm": 42.5,
       "np": 4.1,
       "chg": -2.67,
       "pe": 30.818,
       "mcap": 419.95,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "mcap_cny": 419.9,
       "pe_ntm": 118.6,
       "eps_g": -6.5,
       "tp_space": 40.6,
       "rating_buy": null
      },
      {
       "rank": 23,
       "name": "智飞生物",
       "code": "300122.SZ",
       "market": "A",
       "sub": "疫苗",
       "rev": 25.1,
       "yoy": -7.4,
       "gm": 4.4,
       "nm": 5.0,
       "np": 1.3,
       "chg": -4.98,
       "pe": -2.336,
       "mcap": 328.91,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "mcap_cny": 328.9,
       "pe_ntm": null,
       "eps_g": null,
       "tp_space": null,
       "rating_buy": null
      },
      {
       "rank": 24,
       "name": "三生制药",
       "code": "01530.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "rev": 177.0,
       "yoy": 94.3,
       "gm": 92.4,
       "nm": 47.9,
       "np": 84.8,
       "chg": -3.45,
       "pe": 3.842,
       "mcap": 365.83,
       "ccy": "HKD",
       "period": "2025年报",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "mcap_cny": 336.6,
       "pe_ntm": 15.3,
       "eps_g": 6.5,
       "tp_space": 108.9,
       "rating_buy": 10
      },
      {
       "rank": 25,
       "name": "片仔癀",
       "code": "600436.SH",
       "market": "A",
       "sub": "中药",
       "rev": 17.8,
       "yoy": -13.9,
       "gm": 9.3,
       "nm": 11.0,
       "np": 1.9,
       "chg": -2.22,
       "pe": 64.411,
       "mcap": 848.32,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "mcap_cny": 848.3,
       "pe_ntm": 40.4,
       "eps_g": 15.0,
       "tp_space": 34.0,
       "rating_buy": null
      },
      {
       "rank": 26,
       "name": "华润三九",
       "code": "000999.SZ",
       "market": "A",
       "sub": "中药",
       "rev": 64.0,
       "yoy": -10.9,
       "gm": 10.3,
       "nm": 7.6,
       "np": 4.9,
       "chg": 0.71,
       "pe": 13.931,
       "mcap": 449.34,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "mcap_cny": 449.3,
       "pe_ntm": 11.9,
       "eps_g": 12.3,
       "tp_space": 26.3,
       "rating_buy": null
      },
      {
       "rank": 27,
       "name": "爱尔眼科",
       "code": "300015.SZ",
       "market": "A",
       "sub": "医疗服务",
       "rev": 64.0,
       "yoy": 7.1,
       "gm": 21.7,
       "nm": 14.7,
       "np": 9.4,
       "chg": 0.98,
       "pe": 35.555,
       "mcap": 861.28,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "mcap_cny": 861.3,
       "pe_ntm": 22.1,
       "eps_g": 35.2,
       "tp_space": 31.1,
       "rating_buy": null
      },
      {
       "rank": 28,
       "name": "新和成",
       "code": "002001.SZ",
       "market": "A",
       "sub": "原料药/制剂",
       "rev": 61.0,
       "yoy": 10.1,
       "gm": 35.2,
       "nm": 30.4,
       "np": 18.6,
       "chg": 1.03,
       "pe": 10.71,
       "mcap": 783.11,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "mcap_cny": 783.1,
       "pe_ntm": 9.2,
       "eps_g": 7.4,
       "tp_space": 39.5,
       "rating_buy": null
      },
      {
       "rank": 29,
       "name": "海思科",
       "code": "002653.SZ",
       "market": "A",
       "sub": "创新药/化药",
       "rev": 18.7,
       "yoy": 44.3,
       "gm": 28.7,
       "nm": 28.0,
       "np": 5.3,
       "chg": -0.1,
       "pe": 51.531,
       "mcap": 671.7,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "mcap_cny": 671.7,
       "pe_ntm": 59.0,
       "eps_g": -23.3,
       "tp_space": 45.4,
       "rating_buy": null
      },
      {
       "rank": 30,
       "name": "泰格医药",
       "code": "300347.SZ",
       "market": "A",
       "sub": "CXO",
       "rev": 20.8,
       "yoy": 17.4,
       "gm": 4.3,
       "nm": 6.8,
       "np": 1.4,
       "chg": -2.56,
       "pe": -86.004,
       "mcap": 347.87,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "mcap_cny": 347.9,
       "pe_ntm": 28.3,
       "eps_g": 249.4,
       "tp_space": 75.8,
       "rating_buy": null
      },
      {
       "rank": 31,
       "name": "晶泰控股",
       "code": "02228.HK",
       "market": "HK",
       "sub": "AI制药",
       "rev": 8.0,
       "yoy": 201.2,
       "gm": null,
       "nm": 15.4,
       "np": 1.2,
       "chg": -3.67,
       "pe": null,
       "mcap": 203.23,
       "ccy": "CNY",
       "period": "2025年报",
       "px_src": "公开报道市值口径(2026-12)",
       "src_note": "营收8.03亿元(+201.2%)、归母净利1.24亿元，首次全年盈利（经调整2.58亿元）。市值约413亿港元为公开报道近似口径，PE待实时行情核验。",
       "mcap_cny": 203.2,
       "pe_ntm": null,
       "eps_g": null,
       "tp_space": 90.3,
       "rating_buy": 1
      },
      {
       "rank": 32,
       "name": "英矽智能",
       "code": "03696.HK",
       "market": "HK",
       "sub": "AI制药",
       "rev": 4.4,
       "yoy": -34.5,
       "gm": null,
       "nm": null,
       "np": -27.5,
       "chg": -0.67,
       "pe": null,
       "mcap": 191.3,
       "ccy": "USD",
       "period": "2025年报",
       "px_src": "公开报道市值口径(2026-12)",
       "src_note": "营收5623.9万美元(-34.5%)、净亏损3.52亿美元；2025-12-30港股上市。财报币种美元，市值约196亿港元为公开报道近似口径，亏损不展示PE。",
       "mcap_cny": 1377.4,
       "pe_ntm": null,
       "eps_g": null,
       "tp_space": null,
       "rating_buy": null
      },
      {
       "rank": 33,
       "name": "剂泰科技",
       "code": "07666.HK",
       "market": "HK",
       "sub": "AI制药",
       "rev": 1.1,
       "yoy": 6900.0,
       "gm": 98.2,
       "nm": null,
       "np": -3.9,
       "chg": 0.35,
       "pe": null,
       "mcap": 84.53,
       "ccy": "CNY",
       "period": "2025年报",
       "px_src": "IPO首日收盘市值(2026-05-13)及公开报道",
       "src_note": "营收1.05亿元(主要MTS-004首付款，同比近70倍)、年内亏损3.92亿元、经调整亏损1.8亿元、研发2.7亿元、毛利率98.2%。IPO首日市值274亿港元，尚未盈利不展示PE。",
       "mcap_cny": 84.5,
       "pe_ntm": null,
       "eps_g": null,
       "tp_space": 164.1,
       "rating_buy": 2
      }
     ],
     "note": "口径：全部公司按 <b>NTM（未来12个月，FY2027一致预期）</b>对齐，非历史单季/年报。PE(NTM) 取券商一致预期 FY2027 EPS；目标空间=目标价中位÷最新价−1；评级统计仅计明确评级（剔除未评级）。近似的跨币种折算（1 HKD≈0.92 CNY、1 USD≈7.2 CNY，2026-12），仅用于横向可比；原始市值按各自披露币种。 研判字段见个股透视。"
    },
    {
     "type": "searchtable",
     "id": "universeTbl",
     "title": "全市场公司清单（106家唯一公司，A+H已去重，含核心33标记）",
     "subtitle": "按公司名去重（A+H双重上市只计一次），A/H折溢价另见个股透视",
     "filterKey": "sub",
     "filterOpts": [
      {
       "label": "全部子板块",
       "value": ""
      },
      {
       "label": "创新药/生物药 (35)",
       "value": "创新药/生物药"
      },
      {
       "label": "中药 (14)",
       "value": "中药"
      },
      {
       "label": "CXO (13)",
       "value": "CXO"
      },
      {
       "label": "器械 (12)",
       "value": "器械"
      },
      {
       "label": "创新药/化药 (11)",
       "value": "创新药/化药"
      },
      {
       "label": "疫苗 (6)",
       "value": "疫苗"
      },
      {
       "label": "医疗服务 (5)",
       "value": "医疗服务"
      },
      {
       "label": "医药商业 (5)",
       "value": "医药商业"
      },
      {
       "label": "原料药/制剂 (4)",
       "value": "原料药/制剂"
      },
      {
       "label": "医药电商 (3)",
       "value": "医药电商"
      },
      {
       "label": "血制品 (2)",
       "value": "血制品"
      },
      {
       "label": "中药/化药 (1)",
       "value": "中药/化药"
      },
      {
       "label": "医美/生物材料 (1)",
       "value": "医美/生物材料"
      },
      {
       "label": "器械/基因 (1)",
       "value": "器械/基因"
      }
     ],
     "foldable": true,
     "searchKeys": [
      "name",
      "code",
      "sub",
      "market",
      "core"
     ],
     "columns": [
      {
       "key": "rank",
       "label": "#",
       "type": "rank"
      },
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "code",
       "label": "代码",
       "align": "left"
      },
      {
       "key": "market",
       "label": "市场",
       "align": "left"
      },
      {
       "key": "sub",
       "label": "子板块",
       "align": "left"
      },
      {
       "key": "core",
       "label": "基准",
       "align": "left"
      },
      {
       "key": "mcap",
       "label": "总市值",
       "unit": "亿",
       "digits": 0
      },
      {
       "key": "price",
       "label": "最新价",
       "digits": 2
      },
      {
       "key": "chg",
       "label": "当日涨跌",
       "unit": "%",
       "type": "pct",
       "digits": 2
      },
      {
       "key": "pe",
       "label": "PE",
       "unit": "×",
       "digits": 1
      },
      {
       "key": "ccy",
       "label": "币种",
       "align": "left"
      }
     ],
     "rows": [
      {
       "rank": 1,
       "name": "药明康德",
       "code": "02359.HK",
       "market": "HK",
       "sub": "CXO",
       "mcap": 5553.18,
       "price": 184.2,
       "chg": -0.32,
       "pe": 26.13,
       "ccy": "HKD",
       "core": "核心33"
      },
      {
       "rank": 2,
       "name": "百济神州",
       "code": "688235.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 4503.47,
       "price": 292.0,
       "chg": -2.26,
       "pe": 70.62,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 5,
       "name": "恒瑞医药",
       "code": "600276.SH",
       "market": "A",
       "sub": "创新药/化药",
       "mcap": 3229.0,
       "price": 48.65,
       "chg": -0.27,
       "pe": 36.35,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 6,
       "name": "迈瑞医疗",
       "code": "300760.SZ",
       "market": "A",
       "sub": "器械",
       "mcap": 2267.16,
       "price": 187.09,
       "chg": 1.14,
       "pe": 29.25,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 7,
       "name": "翰森制药",
       "code": "03692.HK",
       "market": "HK",
       "sub": "创新药/化药",
       "mcap": 2195.22,
       "price": 36.2,
       "chg": -0.93,
       "pe": 35.69,
       "ccy": "HKD",
       "core": "核心33"
      },
      {
       "rank": 8,
       "name": "药明生物",
       "code": "02269.HK",
       "market": "HK",
       "sub": "CXO",
       "mcap": 1855.37,
       "price": 45.06,
       "chg": -1.44,
       "pe": 34.14,
       "ccy": "HKD",
       "core": "核心33"
      },
      {
       "rank": 9,
       "name": "信达生物",
       "code": "01801.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 1605.75,
       "price": 91.85,
       "chg": -1.08,
       "pe": 178.27,
       "ccy": "HKD",
       "core": "核心33"
      },
      {
       "rank": 10,
       "name": "京东健康",
       "code": "06618.HK",
       "market": "HK",
       "sub": "医药电商",
       "mcap": 1156.87,
       "price": 36.26,
       "chg": 1.68,
       "pe": 19.44,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 11,
       "name": "中国生物制药",
       "code": "01177.HK",
       "market": "HK",
       "sub": "创新药/化药",
       "mcap": 1126.58,
       "price": 6.03,
       "chg": 0.5,
       "pe": 43.42,
       "ccy": "HKD",
       "core": "核心33"
      },
      {
       "rank": 12,
       "name": "科伦博泰生物",
       "code": "06990.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 1114.81,
       "price": 466.4,
       "chg": -1.6,
       "pe": null,
       "ccy": "HKD",
       "core": "核心33"
      },
      {
       "rank": 13,
       "name": "百利天恒",
       "code": "688506.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 1083.79,
       "price": 262.5,
       "chg": 0.57,
       "pe": null,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 14,
       "name": "云南白药",
       "code": "000538.SZ",
       "market": "A",
       "sub": "中药",
       "mcap": 1029.16,
       "price": 57.68,
       "chg": -0.33,
       "pe": 19.8,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 15,
       "name": "联影医疗",
       "code": "688271.SH",
       "market": "A",
       "sub": "器械",
       "mcap": 984.13,
       "price": 119.41,
       "chg": 3.11,
       "pe": 55.16,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 16,
       "name": "石药集团",
       "code": "01093.HK",
       "market": "HK",
       "sub": "创新药/化药",
       "mcap": 974.22,
       "price": 8.455,
       "chg": -1.05,
       "pe": 22.67,
       "ccy": "HKD",
       "core": "核心33"
      },
      {
       "rank": 17,
       "name": "爱尔眼科",
       "code": "300015.SZ",
       "market": "A",
       "sub": "医疗服务",
       "mcap": 861.28,
       "price": 9.28,
       "chg": 0.98,
       "pe": 35.54,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 18,
       "name": "片仔癀",
       "code": "600436.SH",
       "market": "A",
       "sub": "中药",
       "mcap": 848.32,
       "price": 140.61,
       "chg": -2.22,
       "pe": 64.42,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 19,
       "name": "康方生物",
       "code": "09926.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 816.91,
       "price": 86.8,
       "chg": -1.59,
       "pe": null,
       "ccy": "HKD",
       "core": "核心33"
      },
      {
       "rank": 20,
       "name": "康龙化成",
       "code": "300759.SZ",
       "market": "A",
       "sub": "CXO",
       "mcap": 806.2,
       "price": 43.88,
       "chg": -2.38,
       "pe": 45.55,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 21,
       "name": "新 和 成",
       "code": "002001.SZ",
       "market": "A",
       "sub": "原料药/制剂",
       "mcap": 783.11,
       "price": 25.48,
       "chg": 1.03,
       "pe": 10.71,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 22,
       "name": "科伦药业",
       "code": "002422.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 721.42,
       "price": 45.35,
       "chg": -2.12,
       "pe": 36.65,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 23,
       "name": "海思科",
       "code": "002653.SZ",
       "market": "A",
       "sub": "创新药/化药",
       "mcap": 671.7,
       "price": 58.9,
       "chg": -0.1,
       "pe": 51.53,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 24,
       "name": "上海医药",
       "code": "601607.SH",
       "market": "A",
       "sub": "医药商业",
       "mcap": 609.65,
       "price": 16.44,
       "chg": 0.92,
       "pe": 11.81,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 26,
       "name": "复星医药",
       "code": "600196.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 571.74,
       "price": 21.41,
       "chg": 0.71,
       "pe": 16.27,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 27,
       "name": "荣昌生物",
       "code": "688331.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 560.7,
       "price": 99.3,
       "chg": -1.08,
       "pe": 8.58,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 28,
       "name": "凯莱英",
       "code": "002821.SZ",
       "market": "A",
       "sub": "CXO",
       "mcap": 510.35,
       "price": 141.0,
       "chg": -2.18,
       "pe": 43.09,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 29,
       "name": "华润三九",
       "code": "000999.SZ",
       "market": "A",
       "sub": "中药",
       "mcap": 449.34,
       "price": 27.0,
       "chg": 0.71,
       "pe": 13.93,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 30,
       "name": "阿里健康(五百)",
       "code": "00241.HK",
       "market": "HK",
       "sub": "医药电商",
       "mcap": 441.59,
       "price": 2.73,
       "chg": 0.74,
       "pe": 20.14,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 31,
       "name": "惠泰医疗",
       "code": "688617.SH",
       "market": "A",
       "sub": "器械",
       "mcap": 431.42,
       "price": 304.83,
       "chg": -0.99,
       "pe": 42.48,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 32,
       "name": "华东医药",
       "code": "000963.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 430.02,
       "price": 24.52,
       "chg": -0.89,
       "pe": 12.51,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 33,
       "name": "诺诚健华",
       "code": "688428.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 419.95,
       "price": 23.73,
       "chg": -2.67,
       "pe": 30.82,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 35,
       "name": "甘李药业",
       "code": "603087.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 382.42,
       "price": 64.01,
       "chg": -0.36,
       "pe": 32.32,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 36,
       "name": "艾力斯",
       "code": "688578.SH",
       "market": "A",
       "sub": "创新药/化药",
       "mcap": 371.34,
       "price": 82.52,
       "chg": 1.4,
       "pe": 12.78,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 37,
       "name": "三生制药",
       "code": "01530.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 365.83,
       "price": 14.55,
       "chg": -3.45,
       "pe": 3.9,
       "ccy": "HKD",
       "core": "核心33"
      },
      {
       "rank": 39,
       "name": "益丰药房",
       "code": "603939.SH",
       "market": "A",
       "sub": "医药商业",
       "mcap": 349.8,
       "price": 28.78,
       "chg": 1.88,
       "pe": 19.36,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 40,
       "name": "泰格医药",
       "code": "300347.SZ",
       "market": "A",
       "sub": "CXO",
       "mcap": 347.87,
       "price": 40.68,
       "chg": -2.56,
       "pe": null,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 41,
       "name": "东阿阿胶",
       "code": "000423.SZ",
       "market": "A",
       "sub": "中药",
       "mcap": 343.91,
       "price": 53.75,
       "chg": -0.65,
       "pe": 19.16,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 42,
       "name": "同仁堂",
       "code": "600085.SH",
       "market": "A",
       "sub": "中药",
       "mcap": 339.85,
       "price": 24.78,
       "chg": -0.64,
       "pe": 38.73,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 43,
       "name": "智飞生物",
       "code": "300122.SZ",
       "market": "A",
       "sub": "疫苗",
       "mcap": 328.91,
       "price": 13.74,
       "chg": -4.98,
       "pe": null,
       "ccy": "CNY",
       "core": "核心33"
      },
      {
       "rank": 44,
       "name": "白云山",
       "code": "600332.SH",
       "market": "A",
       "sub": "中药",
       "mcap": 319.14,
       "price": 19.63,
       "chg": 0.67,
       "pe": 14.74,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 45,
       "name": "鱼跃医疗",
       "code": "002223.SZ",
       "market": "A",
       "sub": "器械",
       "mcap": 306.05,
       "price": 30.77,
       "chg": 4.52,
       "pe": 26.68,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 46,
       "name": "上海莱士",
       "code": "002252.SZ",
       "market": "A",
       "sub": "血制品",
       "mcap": 304.58,
       "price": 4.62,
       "chg": -0.43,
       "pe": 28.07,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 47,
       "name": "信立泰",
       "code": "002294.SZ",
       "market": "A",
       "sub": "创新药/化药",
       "mcap": 299.22,
       "price": 26.84,
       "chg": 0.26,
       "pe": 41.85,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 48,
       "name": "济川药业",
       "code": "600566.SH",
       "market": "A",
       "sub": "中药",
       "mcap": 289.89,
       "price": 31.43,
       "chg": -3.68,
       "pe": 15.96,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 49,
       "name": "长春高新",
       "code": "000661.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 288.13,
       "price": 70.63,
       "chg": -1.64,
       "pe": null,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 50,
       "name": "先声药业",
       "code": "02096.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 279.93,
       "price": 10.9,
       "chg": 0.09,
       "pe": 18.81,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 51,
       "name": "三生国健",
       "code": "688336.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 279.22,
       "price": 31.07,
       "chg": -1.71,
       "pe": 9.04,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 52,
       "name": "昭衍新药",
       "code": "603127.SH",
       "market": "A",
       "sub": "CXO",
       "mcap": 278.76,
       "price": 37.2,
       "chg": -2.85,
       "pe": 24.31,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 53,
       "name": "大参林",
       "code": "603233.SH",
       "market": "A",
       "sub": "医药商业",
       "mcap": 278.07,
       "price": 23.56,
       "chg": 0.94,
       "pe": 19.51,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 54,
       "name": "君实生物-U",
       "code": "688180.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 277.41,
       "price": 27.02,
       "chg": -1.85,
       "pe": null,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 55,
       "name": "爱美客",
       "code": "300896.SZ",
       "market": "A",
       "sub": "器械",
       "mcap": 268.52,
       "price": 88.74,
       "chg": 0.29,
       "pe": 27.15,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 56,
       "name": "丽珠集团",
       "code": "000513.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 266.46,
       "price": 30.01,
       "chg": -0.07,
       "pe": 17.11,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 57,
       "name": "复宏汉霖",
       "code": "02696.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 258.58,
       "price": 47.42,
       "chg": -8.98,
       "pe": 28.24,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 58,
       "name": "以岭药业",
       "code": "002603.SZ",
       "market": "A",
       "sub": "中药",
       "mcap": 256.79,
       "price": 15.37,
       "chg": 1.45,
       "pe": 18.58,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 59,
       "name": "华海药业",
       "code": "600521.SH",
       "market": "A",
       "sub": "原料药/制剂",
       "mcap": 248.18,
       "price": 16.55,
       "chg": -0.78,
       "pe": 26.24,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 60,
       "name": "万泰生物",
       "code": "603392.SH",
       "market": "A",
       "sub": "疫苗",
       "mcap": 248.07,
       "price": 19.62,
       "chg": -1.8,
       "pe": null,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 62,
       "name": "再鼎医药",
       "code": "09688.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 241.6,
       "price": 19.2,
       "chg": -1.99,
       "pe": null,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 63,
       "name": "康诺亚-B",
       "code": "02162.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 227.79,
       "price": 76.25,
       "chg": -0.26,
       "pe": null,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 64,
       "name": "天士力",
       "code": "600535.SH",
       "market": "A",
       "sub": "中药",
       "mcap": 224.69,
       "price": 15.04,
       "chg": 0.2,
       "pe": 18.37,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 65,
       "name": "康哲药业",
       "code": "00867.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 224.09,
       "price": 9.215,
       "chg": 0.99,
       "pe": 13.59,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 66,
       "name": "乐普医疗",
       "code": "300003.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 216.79,
       "price": 11.76,
       "chg": -0.76,
       "pe": 32.93,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 67,
       "name": "泽璟制药-U",
       "code": "688266.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 209.12,
       "price": 79.0,
       "chg": -1.56,
       "pe": 36.77,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 68,
       "name": "丽珠医药",
       "code": "01513.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 205.11,
       "price": 23.1,
       "chg": 1.76,
       "pe": 9.16,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 69,
       "name": "华大智造",
       "code": "688114.SH",
       "market": "A",
       "sub": "器械",
       "mcap": 204.22,
       "price": 49.03,
       "chg": -2.21,
       "pe": null,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 70,
       "name": "和黄医药",
       "code": "00013.HK",
       "market": "HK",
       "sub": "中药",
       "mcap": 202.91,
       "price": 23.26,
       "chg": -1.52,
       "pe": 5.71,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 71,
       "name": "华兰生物",
       "code": "002007.SZ",
       "market": "A",
       "sub": "血制品",
       "mcap": 199.73,
       "price": 10.94,
       "chg": 0.18,
       "pe": 34.05,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 72,
       "name": "康弘药业",
       "code": "002773.SZ",
       "market": "A",
       "sub": "创新药/化药",
       "mcap": 194.95,
       "price": 21.16,
       "chg": 2.37,
       "pe": 21.33,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 74,
       "name": "贝达药业",
       "code": "300558.SZ",
       "market": "A",
       "sub": "创新药/化药",
       "mcap": 186.27,
       "price": 44.0,
       "chg": -2.22,
       "pe": 69.85,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 75,
       "name": "健康元",
       "code": "600380.SH",
       "market": "A",
       "sub": "中药/化药",
       "mcap": 185.14,
       "price": 10.12,
       "chg": 0.4,
       "pe": 16.37,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 76,
       "name": "美年健康",
       "code": "002044.SZ",
       "market": "A",
       "sub": "医疗服务",
       "mcap": 183.58,
       "price": 4.69,
       "chg": 0.64,
       "pe": 55.65,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 77,
       "name": "皓元医药",
       "code": "688131.SH",
       "market": "A",
       "sub": "CXO",
       "mcap": 181.27,
       "price": 85.01,
       "chg": -4.04,
       "pe": 58.11,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 78,
       "name": "众生药业",
       "code": "002317.SZ",
       "market": "A",
       "sub": "中药",
       "mcap": 173.05,
       "price": 20.36,
       "chg": -3.74,
       "pe": 85.77,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 79,
       "name": "特宝生物",
       "code": "688278.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 171.95,
       "price": 41.93,
       "chg": -2.22,
       "pe": 20.41,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 80,
       "name": "华熙生物",
       "code": "688363.SH",
       "market": "A",
       "sub": "医美/生物材料",
       "mcap": 160.11,
       "price": 33.24,
       "chg": -0.03,
       "pe": 70.92,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 81,
       "name": "步长制药",
       "code": "603858.SH",
       "market": "A",
       "sub": "中药",
       "mcap": 157.55,
       "price": 14.94,
       "chg": 0.81,
       "pe": 55.9,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 82,
       "name": "沃森生物",
       "code": "300142.SZ",
       "market": "A",
       "sub": "疫苗",
       "mcap": 157.06,
       "price": 9.82,
       "chg": -1.01,
       "pe": 719.27,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 83,
       "name": "纳微科技",
       "code": "688690.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 153.49,
       "price": 38.01,
       "chg": 0.74,
       "pe": 61.46,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 84,
       "name": "南微医学",
       "code": "688029.SH",
       "market": "A",
       "sub": "器械",
       "mcap": 152.42,
       "price": 81.14,
       "chg": 0.91,
       "pe": 31.95,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 85,
       "name": "远大医药",
       "code": "00512.HK",
       "market": "HK",
       "sub": "原料药/制剂",
       "mcap": 148.19,
       "price": 4.175,
       "chg": -0.71,
       "pe": 11.94,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 86,
       "name": "健帆生物",
       "code": "300529.SZ",
       "market": "A",
       "sub": "器械",
       "mcap": 147.58,
       "price": 18.48,
       "chg": 0.43,
       "pe": 22.56,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 87,
       "name": "通化东宝",
       "code": "600867.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 146.3,
       "price": 7.47,
       "chg": 0.27,
       "pe": 26.85,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 88,
       "name": "华润江中",
       "code": "600750.SH",
       "market": "A",
       "sub": "中药",
       "mcap": 145.55,
       "price": 22.9,
       "chg": -0.48,
       "pe": 17.32,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 89,
       "name": "华大基因",
       "code": "300676.SZ",
       "market": "A",
       "sub": "器械/基因",
       "mcap": 145.62,
       "price": 34.81,
       "chg": 0.49,
       "pe": null,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 90,
       "name": "君实生物",
       "code": "01877.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 141.68,
       "price": 13.8,
       "chg": -1.92,
       "pe": null,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 91,
       "name": "时代天使",
       "code": "06699.HK",
       "market": "HK",
       "sub": "器械",
       "mcap": 140.54,
       "price": 81.55,
       "chg": 6.12,
       "pe": 63.51,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 92,
       "name": "康希诺",
       "code": "688185.SH",
       "market": "A",
       "sub": "疫苗",
       "mcap": 139.53,
       "price": 56.31,
       "chg": -1.71,
       "pe": 469.42,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 93,
       "name": "博腾股份",
       "code": "300363.SZ",
       "market": "A",
       "sub": "CXO",
       "mcap": 138.46,
       "price": 25.8,
       "chg": -0.23,
       "pe": null,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 94,
       "name": "联邦制药",
       "code": "03933.HK",
       "market": "HK",
       "sub": "原料药/制剂",
       "mcap": 137.03,
       "price": 6.955,
       "chg": 3.11,
       "pe": 5.93,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 95,
       "name": "九洲药业",
       "code": "603456.SH",
       "market": "A",
       "sub": "CXO",
       "mcap": 136.76,
       "price": 15.62,
       "chg": -0.83,
       "pe": 22.82,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 96,
       "name": "金域医学",
       "code": "603882.SH",
       "market": "A",
       "sub": "医疗服务",
       "mcap": 135.64,
       "price": 29.28,
       "chg": 1.35,
       "pe": 48.46,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 97,
       "name": "康臣药业",
       "code": "01681.HK",
       "market": "HK",
       "sub": "创新药/化药",
       "mcap": 133.63,
       "price": 15.93,
       "chg": 0.13,
       "pe": 11.2,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 98,
       "name": "国药一致",
       "code": "000028.SZ",
       "market": "A",
       "sub": "医药商业",
       "mcap": 129.36,
       "price": 21.13,
       "chg": -0.56,
       "pe": 11.43,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 99,
       "name": "神州细胞",
       "code": "688520.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 128.4,
       "price": 27.3,
       "chg": 1.0,
       "pe": null,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 100,
       "name": "老百姓",
       "code": "603883.SH",
       "market": "A",
       "sub": "医药商业",
       "mcap": 126.65,
       "price": 16.52,
       "chg": -0.42,
       "pe": 26.9,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 101,
       "name": "安科生物",
       "code": "300009.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 123.96,
       "price": 7.42,
       "chg": 0.13,
       "pe": 19.02,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 102,
       "name": "可孚医疗",
       "code": "301087.SZ",
       "market": "A",
       "sub": "器械",
       "mcap": 122.67,
       "price": 52.09,
       "chg": 0.64,
       "pe": 29.44,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 103,
       "name": "康泰生物",
       "code": "300601.SZ",
       "market": "A",
       "sub": "疫苗",
       "mcap": 119.29,
       "price": 10.68,
       "chg": -0.47,
       "pe": 102.37,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 104,
       "name": "马应龙",
       "code": "600993.SH",
       "market": "A",
       "sub": "中药",
       "mcap": 117.68,
       "price": 27.3,
       "chg": -0.4,
       "pe": 19.78,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 105,
       "name": "华厦眼科",
       "code": "301267.SZ",
       "market": "A",
       "sub": "医疗服务",
       "mcap": 117.6,
       "price": 14.0,
       "chg": 0.43,
       "pe": 24.85,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 106,
       "name": "百普赛斯",
       "code": "301080.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 117.24,
       "price": 69.92,
       "chg": -2.26,
       "pe": 60.21,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 107,
       "name": "兴齐眼药",
       "code": "300573.SZ",
       "market": "A",
       "sub": "创新药/化药",
       "mcap": 117.13,
       "price": 32.85,
       "chg": 0.18,
       "pe": 14.6,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 108,
       "name": "微创医疗",
       "code": "00853.HK",
       "market": "HK",
       "sub": "器械",
       "mcap": 116.48,
       "price": 6.075,
       "chg": 0.0,
       "pe": 30.85,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 109,
       "name": "亚盛医药",
       "code": "06855.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 116.46,
       "price": 31.06,
       "chg": -1.65,
       "pe": null,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 110,
       "name": "中慧生物-B",
       "code": "02627.HK",
       "market": "HK",
       "sub": "疫苗",
       "mcap": 115.36,
       "price": 29.32,
       "chg": 0.0,
       "pe": null,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 111,
       "name": "迪安诊断",
       "code": "300244.SZ",
       "market": "A",
       "sub": "医疗服务",
       "mcap": 112.81,
       "price": 18.05,
       "chg": -0.77,
       "pe": 24.03,
       "ccy": "CNY",
       "core": ""
      },
      {
       "rank": 112,
       "name": "平安好医生",
       "code": "01833.HK",
       "market": "HK",
       "sub": "医药电商",
       "mcap": 104.18,
       "price": 4.82,
       "chg": 1.15,
       "pe": 24.79,
       "ccy": "HKD",
       "core": ""
      },
      {
       "rank": 113,
       "name": "三诺生物",
       "code": "300298.SZ",
       "market": "A",
       "sub": "器械",
       "mcap": 100.57,
       "price": 18.06,
       "chg": 5.55,
       "pe": 39.71,
       "ccy": "CNY",
       "core": ""
      }
     ],
     "csv": true,
     "note": "来源：核心33家=富途Futu CLI（收盘2026-12-11），全市场清单=免费源。总市值≥100亿；A股=人民币亿元、港股=港元亿元，不跨币种加总。核心33家已标记。"
    },
    {
     "type": "chart",
     "id": "subcount",
     "title": "各子板块公司数量",
     "subtitle": "全市场≥100亿分布",
     "height": 340,
     "x": [
      "创新药/生物药",
      "中药",
      "CXO",
      "器械",
      "创新药/化药",
      "疫苗",
      "医疗服务",
      "医药商业",
      "原料药/制剂",
      "医药电商",
      "血制品",
      "中药/化药",
      "医美/生物材料",
      "器械/基因"
     ],
     "series": [
      {
       "name": "公司数",
       "type": "bar",
       "data": [
        35,
        14,
        13,
        12,
        11,
        6,
        5,
        5,
        4,
        3,
        2,
        1,
        1,
        1
       ]
      }
     ],
     "yAxes": [
      {
       "name": "家"
      }
     ],
     "csv": [
      [
       "子板块",
       "公司数"
      ],
      [
       "创新药/生物药",
       35
      ],
      [
       "中药",
       14
      ],
      [
       "CXO",
       13
      ],
      [
       "器械",
       12
      ],
      [
       "创新药/化药",
       11
      ],
      [
       "疫苗",
       6
      ],
      [
       "医疗服务",
       5
      ],
      [
       "医药商业",
       5
      ],
      [
       "原料药/制剂",
       4
      ],
      [
       "医药电商",
       3
      ],
      [
       "血制品",
       2
      ],
      [
       "中药/化药",
       1
      ],
      [
       "医美/生物材料",
       1
      ],
      [
       "器械/基因",
       1
      ]
     ],
     "note": "来源：富途Futu CLI+申万医药子板块归类。"
    }
   ]
  },
  {
   "id": "stockview",
   "label": "个股透视",
   "hero": {
    "eyebrow": "买方研究",
    "title": "个股透视 <em>买方一页纸 · tear sheet</em>",
    "lead": "每家核心公司一页纸：投资核心逻辑、券商一致预期与预期差、EV与现金、<b>核心资产深度拆解（TAM/SAM · 头对头临床数据 · 差异化壁垒）</b>、未来12-18个月核心催化剂、多空论点。事实数据与研判分离，研判仅供研究参考。",
    "kpis": [
     {
      "label": "覆盖公司",
      "num": 33,
      "unit": "家",
      "sub": "统一基准"
     },
     {
      "label": "一致预期",
      "num": 29,
      "unit": "家",
      "sub": "券商真实预测"
     },
     {
      "label": "净现金公司",
      "num": 26,
      "unit": "家",
      "sub": "EV < 市值"
     },
     {
      "label": "现金/runway",
      "num": 4,
      "unit": "家",
      "sub": "经营现金流为负"
     }
    ]
   },
   "blocks": [
    {
     "type": "stockExplorer",
     "id": "stockExplorer",
     "title": "33家个股透视（tear sheet）",
     "subtitle": "选公司 → 核心逻辑 / 一致预期与EV / 重点管线(≤5,含关键读出) / BD授权(≥3) / 核心资产深度拆解 / 12-18月催化剂 / 多空论点",
     "stocks": [
      {
       "name": "百济神州",
       "code": "SH.688235",
       "market": "A",
       "sub": "创新药/生物药",
       "price": 292.0,
       "chg": -2.26,
       "pe": 70.616,
       "mcap": 4503.47,
       "ccy": "CNY",
       "ev": 4362.77,
       "netcash_yi": 140.7,
       "netcash_pct": 3.1,
       "cash_yi": 200.4,
       "debt_yi": 59.7,
       "cfo_yi": 75.7,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 13.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         4.259,
         6.128,
         7.905
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 331.0,
        "target_lo": 331.0,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 4.259,
          "pe": 68.6
         },
         {
          "year": 2027,
          "eps": 6.128,
          "pe": 47.7
         },
         {
          "year": 2028,
          "eps": 7.905,
          "pe": 36.9
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 5,
       "pipeline": [
        {
         "drug": "泽布替尼(百悦泽)",
         "target": "BTK抑制剂",
         "indication": "CLL/MCL等B细胞肿瘤",
         "stage": "全球上市，多适应症III期",
         "phase": "P3",
         "nct": "NCT06844122",
         "bd": "自主全球化；美国2026H1销售113.9亿元",
         "verdict": "国产创新药商业化天花板",
         "src": "百济财报/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：2026H1全球销售161.27亿元(+28.7%)，BTK全球份额34.06% ｜ 预计读出：2026-12-31 B细胞恶性肿瘤 III期(CT.gov)"
        },
        {
         "drug": "替雷利珠单抗(百泽安)",
         "target": "PD-1单抗",
         "indication": "肺癌/肝癌/胃癌等",
         "stage": "全球上市，广泛III期",
         "phase": "P3",
         "nct": "NCT06763449",
         "bd": "2021授权诺华，首付6.5亿美元",
         "verdict": "成熟PD-1现金牛",
         "src": "百济财报",
         "conf": 100,
         "readout": "销售：2026H1销售29.84亿元(百泽安) ｜ 预计读出：2027-01-30 NSCLC III期(CT.gov)"
        },
        {
         "drug": "安加维(地舒单抗)/倍利妥",
         "target": "RANKL/CD3×CD19",
         "indication": "骨相关事件/ALL",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "安加维2026H1销售13.4亿元",
         "verdict": "引进品种补充实体瘤外管线",
         "src": "百济财报2026中报",
         "conf": 100,
         "readout": "销售：2026H1销售13.40亿元"
        },
        {
         "drug": "Sonrotoclax(BGB-11417)",
         "target": "BCL2抑制剂",
         "indication": "CLL/AML",
         "stage": "III期",
         "phase": "P3",
         "nct": "NCT06073821",
         "bd": "—",
         "verdict": "下一代BCL2抑制剂",
         "src": "百济公告/ClinicalTrials.gov",
         "conf": 90,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "BGB-16673(BTK CDAC)",
         "target": "BTK降解剂",
         "indication": "复发难治B细胞肿瘤",
         "stage": "II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "下一代BTK降解剂，接力泽布替尼",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(II期)"
        }
       ],
       "bull": "泽布替尼全球放量+替雷利珠出海，首个盈利的全球化Biotech",
       "bear": "高研发投入与销售费用率；估值已计入较多全球化预期",
       "thesis": "泽布替尼登顶全球BTK龙头（Q2全球份额34.06%超越伊布替尼），公司第三次上调全年指引（营收463-470亿、利润84-90亿），是首个规模化盈利的全球化Biotech。",
       "deep_assets": [
        {
         "name": "泽布替尼(百悦泽, BTK抑制剂)",
         "tam": "2025全球BTK市场约136亿美元；伊布替尼峰值97.8亿美元后下滑至2025年52亿美元，泽布替尼升至39.3亿美元并持续抢占份额（阿斯利康年报/PW Consulting）。",
         "data": "唯一在ALPINE头对头研究中PFS优于伊布替尼的BTK抑制剂；2025Q4单季销售超越伊布替尼与阿卡替尼；2026H1全球销售161.27亿元(+28.7%)，前三季255.51亿元。",
         "moat": "新一代BTK抑制剂，更高选择性、更少脱靶（房颤/出血等3级以上AE更低）；美国2019年首个获批国产抗癌药；全球自主商业化团队，BIC地位经头对头验证。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2026-12-31",
         "type": "数据读出",
         "text": "泽布替尼(百悦泽) · B-cell Malignancies"
        },
        {
         "date": "2027",
         "type": "数据读出",
         "text": "泽布替尼新适应症与BGB-16673(BTK CDAC)关键数据"
        },
        {
         "date": "2027-01-30",
         "type": "数据读出",
         "text": "替雷利珠单抗(百泽安) · Lung Cancer (NSCLC)"
        },
        {
         "date": "2027-04-30",
         "type": "数据读出",
         "text": "索托克拉 · A Phase 2 Trial Of The Combination Of "
        }
       ],
       "bd": [
        {
         "date": "2021-01",
         "partner": "诺华(Novartis)",
         "asset": "替雷利珠单抗(PD-1)",
         "modality": "PD-1单抗",
         "upfront": 6.5,
         "total": 22.0,
         "region": "",
         "src": "公司公告2021",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2023",
         "partner": "诺华",
         "asset": "百泽安海外多适应症",
         "modality": "PD-1",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "里程碑持续兑现"
        },
        {
         "date": "2024",
         "partner": " various",
         "asset": "多项临床合作/授权",
         "modality": "肿瘤",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "合作为主，自主全球化为核心"
        }
       ],
       "n_bd": 3
      },
      {
       "name": "药明康德",
       "code": "SH.603259",
       "market": "A",
       "sub": "CXO",
       "price": 148.12,
       "chg": 0.64,
       "pe": 16.98,
       "mcap": 4495.3,
       "ccy": "CNY",
       "ev": 4203.8,
       "netcash_yi": 291.5,
       "netcash_pct": 6.5,
       "cash_yi": 371.3,
       "debt_yi": 79.8,
       "cfo_yi": 171.9,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 37.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         7.976,
         9.482,
         11.309
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 236.44,
        "target_lo": 154.4,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 7.976,
          "pe": 18.6
         },
         {
          "year": 2027,
          "eps": 9.482,
          "pe": 15.6
         },
         {
          "year": 2028,
          "eps": 11.309,
          "pe": 13.1
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 3,
       "pipeline": [
        {
         "drug": "CRDMO一体化平台(WuXi Chemistry)",
         "target": "小分子CRDMO",
         "indication": "全球小分子药物研发生产外包",
         "stage": "商业化",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "全球小分子CRDMO龙头，管线为客户端项目",
         "src": "公司年报2025",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "WuXi ATU 细胞与基因疗法",
         "target": "CTDMO",
         "indication": "细胞/基因治疗外包",
         "stage": "商业化",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "CGT CDMO平台",
         "src": "公司年报2025",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "WuXi Testing 测试业务",
         "target": "临床前/临床测试",
         "indication": "安评、临床CRO、器械测试",
         "stage": "商业化",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "测试与临床CRO一体化",
         "src": "公司年报2025",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        }
       ],
       "bull": "CRDMO一体化+GLP-1多肽产能满载，2026营收+38%领跑CXO；PE 17×为板块最低",
       "bear": "地缘政策扰动与海外客户集中度；产能扩张后的折旧压力",
       "thesis": "CRDMO一体化龙头，2026前三季营收高增(+38%)，GLP-1多肽产能满载，PE仅17×为板块最低，是CXO盈利与现金流主线。",
       "deep_assets": [
        {
         "name": "CRDMO一体化平台（WuXi Chemistry）",
         "tam": "全球研发外包市场千亿美元级，GLP-1多肽/CDMO产能为核心增量（研判）。",
         "data": "2026Q3单季营收166.4亿元(+38%)，毛利率63.3%，净利率50%，在手订单饱满。",
         "moat": "\"跟随分子+赢得分子\"一体化平台，全球客户粘性高；多肽/寡核苷酸新产能投放。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027",
         "type": "业绩",
         "text": "GLP-1多肽产能放量"
        },
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        }
       ],
       "bd": [
        {
         "date": "持续",
         "partner": "全球MNC客户",
         "asset": "CRDMO研发生产合作(客户项目)",
         "modality": "CRDMO",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": "平台型业务，非传统License-out"
        },
        {
         "date": "持续",
         "partner": "全球药企",
         "asset": "WuXi ATU细胞基因疗法合作",
         "modality": "CTDMO",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        },
        {
         "date": "持续",
         "partner": "全球药企",
         "asset": "测试业务合作",
         "modality": "CRO",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "恒瑞医药",
       "code": "SH.600276",
       "market": "A",
       "sub": "创新药/化药",
       "price": 48.65,
       "chg": -0.27,
       "pe": 36.36,
       "mcap": 3229.0,
       "ccy": "CNY",
       "ev": 2798.1,
       "netcash_yi": 430.9,
       "netcash_pct": 13.3,
       "cash_yi": 434.5,
       "debt_yi": 3.5,
       "cfo_yi": 78.4,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 26.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         1.378,
         1.581,
         1.875
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 87.57,
        "target_lo": 50.0,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 1.378,
          "pe": 35.3
         },
         {
          "year": 2027,
          "eps": 1.581,
          "pe": 30.8
         },
         {
          "year": 2028,
          "eps": 1.875,
          "pe": 25.9
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 5,
       "pipeline": [
        {
         "drug": "卡瑞利珠单抗(艾瑞卡)",
         "target": "PD-1单抗",
         "indication": "肝癌/肺癌/食管癌等",
         "stage": "已上市，广泛III期",
         "phase": "P3",
         "nct": "NCT06654413",
         "bd": "登记658项研究",
         "verdict": "成熟PD-1现金牛",
         "src": "恒瑞年报/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：已上市(公司2026H1销售商品139.48亿元) ｜ 预计读出：2027-05-01 晚期肝癌 III期(CT.gov)"
        },
        {
         "drug": "阿得贝利单抗(艾瑞利)",
         "target": "PD-L1单抗",
         "indication": "小细胞肺癌等",
         "stage": "已上市+III期",
         "phase": "P3",
         "nct": "NCT06648681",
         "bd": "—",
         "verdict": "SCLC差异化PD-L1",
         "src": "恒瑞公告",
         "conf": 100,
         "readout": "销售：已上市(公司2026H1销售商品139.48亿元) ｜ 预计读出：2027-08-01 局限期SCLC III期(CT.gov)"
        },
        {
         "drug": "SHR-A1811(瑞康曲妥珠单抗)",
         "target": "HER2 ADC",
         "indication": "HER2+乳腺癌等",
         "stage": "上市+III期",
         "phase": "P3",
         "nct": "NCT06356142",
         "bd": "—",
         "verdict": "国产HER2 ADC重磅",
         "src": "恒瑞公告/NMPA",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露 ｜ 读出：暂无公开时点(上市+III期)"
        },
        {
         "drug": "HRS-9531",
         "target": "GLP-1/GIP双激动剂",
         "indication": "肥胖/2型糖尿病",
         "stage": "III期",
         "phase": "P3",
         "nct": "NCT06976608",
         "bd": "GLP-1赛道MNC争抢，具出海潜力（研判）",
         "verdict": "代谢管线重磅储备",
         "src": "恒瑞公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "预计读出：2026-12 OSA/肥胖 III期(CT.gov)"
        },
        {
         "drug": "HRS-1596",
         "target": "GLP-1/GIP口服双激动剂",
         "indication": "减重/糖尿病",
         "stage": "I期",
         "phase": "P1",
         "nct": "",
         "bd": "授权诺和诺德，首付3亿美元/总额26亿",
         "verdict": "口服GLP-1已兑现BD",
         "src": "恒瑞公告",
         "conf": 100,
         "readout": "读出：暂无公开时点(I期)"
        }
       ],
       "bull": "创新药管线最厚(GLP-1/ADC/双抗)，BD平台价值持续兑现",
       "bear": "仿制药集采拖累；PD-1同质化竞争",
       "thesis": "创新药管线最厚（GLP-1/ADC/双抗），前三季营收244亿、Q3单季净利+88.92%，创新药收入占比升至64.59%；BD平台价值持续兑现（BMS 152亿、GSK 125亿、诺和HRS-1596 26亿）。",
       "deep_assets": [
        {
         "name": "HRS-9531(GLP-1/GIP双激动剂)",
         "tam": "GLP-1全球市场千亿美元级，减重适应症为核心增量；诺和/礼来双寡头格局下，国产双靶点减重药具备出海授权潜力（研判）。",
         "data": "多项III期主要完成2026-12至2027-10；减重数据读出为关键催化（ClinicalTrials.gov NCT06976608）。",
         "moat": "GLP-1/GIP双靶点设计对标替尔泊肽；恒瑞HRS系列已多次授权（诺和HRS-1596首付3亿美元），平台化出海能力验证。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027",
         "type": "数据读出",
         "text": "HRS-9531减重III期数据读出"
        },
        {
         "date": "2027",
         "type": "BD交易",
         "text": "GLP-1/ADC管线潜在海外授权"
        },
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "2026-05-12",
         "partner": "百时美施贵宝(BMS)",
         "asset": "13款早期项目(肿瘤/免疫/共研)",
         "modality": "多领域",
         "upfront": 6.0,
         "total": 152.0,
         "region": "大中华区外全球",
         "src": "公司公告2026-05",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2025-07",
         "partner": "GSK",
         "asset": "HRS-9821(PDE3/4抑制剂)+11早期项目",
         "modality": "呼吸/多领域",
         "upfront": 5.0,
         "total": 125.0,
         "region": "",
         "src": "公司公告2025-07",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2026-09-29",
         "partner": "诺和诺德",
         "asset": "HRS-1596(GLP-1/GIP口服双激动剂)",
         "modality": "口服多肽/减重",
         "upfront": 3.0,
         "total": 26.0,
         "region": "大中华区外全球",
         "src": "公司公告2026-09",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2026",
         "partner": "默克(Merck KGaA)",
         "asset": "HRS-5346(Lp(a)抑制剂)等",
         "modality": "心血管",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "首付款未披露"
        }
       ],
       "n_bd": 4
      },
      {
       "name": "迈瑞医疗",
       "code": "SZ.300760",
       "market": "A",
       "sub": "器械",
       "price": 187.09,
       "chg": 1.14,
       "pe": 29.255,
       "mcap": 2267.16,
       "ccy": "CNY",
       "ev": 2073.56,
       "netcash_yi": 193.6,
       "netcash_pct": 8.5,
       "cash_yi": 193.6,
       "debt_yi": 0.0,
       "cfo_yi": 83.0,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 29.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         6.929,
         8.065,
         9.185
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 234.0,
        "target_lo": 196.82,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 6.929,
          "pe": 27.0
         },
         {
          "year": 2027,
          "eps": 8.065,
          "pe": 23.2
         },
         {
          "year": 2028,
          "eps": 9.185,
          "pe": 20.4
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 4,
       "pipeline": [
        {
         "drug": "体外诊断(IVD)产品线",
         "target": "生化/免疫/血液诊断",
         "indication": "医院检验",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026H1收入68.65亿元，第一大业务",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "生命信息与支持产品线",
         "target": "监护/呼吸/麻醉",
         "indication": "重症与麻醉",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026H1收入48.11亿元",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "医学影像产品线",
         "target": "超声/CT/MRI",
         "indication": "影像诊断",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026H1收入28.36亿元，国产替代",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "新兴业务(微创外科/动物医疗)",
         "target": "硬镜/吻合器",
         "indication": "微创手术",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026H1收入31.1亿元，高增长",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        }
       ],
       "bull": "器械龙头，海外高端突破+瑞晶生命信息板块",
       "bear": "国内医疗新基建节奏与集采；增速换挡",
       "thesis": "器械龙头，海外高端突破+生命信息板块，全球化与高端化双轮，稳健现金流。",
       "deep_assets": [
        {
         "name": "高端医疗设备（监护/影像/体外诊断）",
         "tam": "全球医疗器械市场数千亿美元，国产替代+高端突破双逻辑（研判）。",
         "data": "国内器械龙头，海外收入占比持续提升，ROI稳健。",
         "moat": "产品线齐全+渠道下沉+海外高端客户突破，规模与研发壁垒高。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027",
         "type": "商业",
         "text": "生命信息板块新产品放量"
        },
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        }
       ],
       "bd": [
        {
         "date": "持续",
         "partner": "海外经销商",
         "asset": "器械产品国际注册与销售合作",
         "modality": "器械",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": "器械出海以注册+渠道为主，非BD授权"
        },
        {
         "date": "持续",
         "partner": "海外合作伙伴",
         "asset": "高端影像设备海外合作",
         "modality": "影像设备",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        },
        {
         "date": "持续",
         "partner": "海外合作伙伴",
         "asset": "生命信息与支持产品海外合作",
         "modality": "监护/麻醉设备",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "翰森制药",
       "code": "HK.03692",
       "market": "HK",
       "sub": "创新药/化药",
       "price": 36.2,
       "chg": -0.93,
       "pe": 28.548,
       "mcap": 2195.22,
       "ccy": "HKD",
       "ev": 1863.62,
       "netcash_yi": 331.6,
       "netcash_pct": 15.1,
       "cash_yi": 373.8,
       "debt_yi": 42.2,
       "cfo_yi": null,
       "runway": null,
       "runway_note": "经营现金流为正",
       "fin_src": "东方财富港股资产负债表(RPT_HKF10_FN_BALANCE)",
       "consensus": {
        "source": "东方财富港股券商预测(stock_hk_profit_forecast_et)",
        "org_n": 17,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         106.4,
         112.5,
         128.7
        ],
        "unit": "每股盈利(本币) / 纯利(百万本币)",
        "granularity": "券商逐笔预测聚合(中位)",
        "target_hi": 55.0,
        "target_lo": 43.03,
        "target_med": 48.74,
        "ratings": {
         "买入": 12,
         "跑赢行业": 1,
         "增持": 2,
         "优于大市": 2
        },
        "latest": "2026-12-03",
        "n_recs": 50,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 1.064,
          "pe": 34.0
         },
         {
          "year": 2027,
          "eps": 1.125,
          "pe": 32.2
         },
         {
          "year": 2028,
          "eps": 1.287,
          "pe": 28.1
         }
        ],
        "detail": [
         {
          "fy": "2026",
          "np": 5895.0,
          "eps": 104.0,
          "dps": NaN,
          "org": "招商证券",
          "rating": "买入",
          "tp": 55.0,
          "date": "2026-12-03"
         },
         {
          "fy": "2026",
          "np": 6440.0,
          "eps": 106.4,
          "dps": 47.6,
          "org": "花旗",
          "rating": "买入",
          "tp": 52.0,
          "date": "2026-08-27"
         },
         {
          "fy": "2026",
          "np": 6180.0,
          "eps": 102.0,
          "dps": 41.0,
          "org": "中国国际金融",
          "rating": "跑赢行业",
          "tp": 52.0,
          "date": "2026-10-22"
         },
         {
          "fy": "2026",
          "np": 6822.4,
          "eps": 113.0,
          "dps": NaN,
          "org": "招银国际证券",
          "rating": "买入",
          "tp": 52.0,
          "date": "2026-11-27"
         },
         {
          "fy": "2026",
          "np": 6958.0,
          "eps": 115.0,
          "dps": 47.0,
          "org": "汇丰",
          "rating": "买入",
          "tp": 51.0,
          "date": "2026-11-27"
         },
         {
          "fy": "2026",
          "np": 6476.0,
          "eps": 106.0,
          "dps": 37.0,
          "org": "瑞银",
          "rating": "买入",
          "tp": 50.8,
          "date": "2026-12-01"
         },
         {
          "fy": "2026",
          "np": 6914.05,
          "eps": 102.0,
          "dps": NaN,
          "org": "富瑞",
          "rating": "买入",
          "tp": 50.0,
          "date": "2026-08-27"
         },
         {
          "fy": "2026",
          "np": 6582.0,
          "eps": 109.0,
          "dps": NaN,
          "org": "摩根大通",
          "rating": "增持",
          "tp": 50.0,
          "date": "2026-09-27"
         },
         {
          "fy": "2026",
          "np": 6686.0,
          "eps": 110.0,
          "dps": 39.82,
          "org": "华泰金融控股",
          "rating": "买入",
          "tp": 48.74,
          "date": "2026-11-26"
         },
         {
          "fy": "2026",
          "np": 6928.0,
          "eps": 116.0,
          "dps": 34.81,
          "org": "摩根士丹利",
          "rating": "增持",
          "tp": 48.0,
          "date": "2026-11-26"
         },
         {
          "fy": "2026",
          "np": 7122.0,
          "eps": 119.0,
          "dps": NaN,
          "org": "美银",
          "rating": "买入",
          "tp": 46.1,
          "date": "2026-11-30"
         },
         {
          "fy": "2026",
          "np": 6005.8,
          "eps": 101.68,
          "dps": 36.58,
          "org": "星展",
          "rating": "买入",
          "tp": 46.0,
          "date": "2026-10-30"
         },
         {
          "fy": "2026",
          "np": 6395.0,
          "eps": 110.0,
          "dps": 110.0,
          "org": "海通",
          "rating": "优于大市",
          "tp": 45.93,
          "date": "2026-08-26"
         },
         {
          "fy": "2026",
          "np": 5810.5,
          "eps": 96.0,
          "dps": NaN,
          "org": "德意志",
          "rating": "买入",
          "tp": 44.0,
          "date": "2026-08-26"
         },
         {
          "fy": "2026",
          "np": 6263.0,
          "eps": 103.3,
          "dps": 29.89,
          "org": "中信里昂",
          "rating": "优于大市",
          "tp": 43.7,
          "date": "2026-10-20"
         },
         {
          "fy": "2026",
          "np": 5863.0,
          "eps": 98.9,
          "dps": 24.8,
          "org": "中银国际",
          "rating": "买入",
          "tp": 43.3,
          "date": "2026-08-03"
         },
         {
          "fy": "2026",
          "np": 7305.0,
          "eps": 123.0,
          "dps": NaN,
          "org": "野村",
          "rating": "买入",
          "tp": 43.03,
          "date": "2026-10-19"
         },
         {
          "fy": "2027",
          "np": 7173.0,
          "eps": 127.0,
          "dps": NaN,
          "org": "招商证券",
          "rating": "--",
          "tp": NaN,
          "date": "2026-12-03"
         },
         {
          "fy": "2027",
          "np": 7721.7,
          "eps": 127.0,
          "dps": NaN,
          "org": "招银国际证券",
          "rating": "--",
          "tp": NaN,
          "date": "2026-11-27"
         },
         {
          "fy": "2027",
          "np": 6734.0,
          "eps": 111.2,
          "dps": 49.7,
          "org": "花旗",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-27"
         },
         {
          "fy": "2027",
          "np": 6231.0,
          "eps": 103.0,
          "dps": 41.0,
          "org": "中国国际金融",
          "rating": "--",
          "tp": NaN,
          "date": "2026-10-22"
         },
         {
          "fy": "2027",
          "np": 7307.0,
          "eps": 121.0,
          "dps": 49.0,
          "org": "汇丰",
          "rating": "--",
          "tp": NaN,
          "date": "2026-11-27"
         },
         {
          "fy": "2027",
          "np": 6722.0,
          "eps": 111.0,
          "dps": 39.0,
          "org": "瑞银",
          "rating": "--",
          "tp": NaN,
          "date": "2026-12-01"
         },
         {
          "fy": "2027",
          "np": 6687.0,
          "eps": 110.0,
          "dps": NaN,
          "org": "摩根大通",
          "rating": "--",
          "tp": NaN,
          "date": "2026-09-27"
         }
        ],
        "valid": true
       },
       "n_assets": 5,
       "pipeline": [
        {
         "drug": "阿美替尼(豪森)",
         "target": "三代EGFR抑制剂",
         "indication": "EGFR突变NSCLC",
         "stage": "已上市+多项III期",
         "phase": "P3",
         "nct": "NCT06807423",
         "bd": "—",
         "verdict": "三代EGFR先发者",
         "src": "公司年报/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：已上市放量(公司2025营收150.3亿港元) ｜ 预计读出：2028-12-31 Brain Metastases III期(CT.gov)"
        },
        {
         "drug": "HS-20093(B7-H3 ADC)",
         "target": "B7-H3 ADC",
         "indication": "肺癌/骨肉瘤等",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "B7-H3 ADC 第一梯队",
         "src": "翰森公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "HS-20089(B7-H4 ADC)",
         "target": "B7-H4 ADC",
         "indication": "卵巢癌/乳腺癌",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "B7-H4 ADC第一梯队",
         "src": "翰森公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "HS-10382(BCR-ABL抑制剂)",
         "target": "BCR-ABL TKI",
         "indication": "CML",
         "stage": "II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "血液肿瘤管线",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(II期)"
        },
        {
         "drug": "EGFR/c-Met双抗ADC",
         "target": "EGFR/c-Met ADC",
         "indication": "实体瘤",
         "stage": "I期",
         "phase": "P1",
         "nct": "",
         "bd": "授权拜耳，总包32.5亿美元（新闻页2026-11-25）",
         "verdict": "双抗ADC出海新资产",
         "src": "翰森公告2026-11",
         "conf": 100,
         "readout": "读出：暂无公开时点(I期)"
        }
       ],
       "bull": "阿美替尼+BD授权(GSK等)双轮，净现金充裕",
       "bear": "核心品种专利期与集采；BD收入的一次性",
       "thesis": "阿美替尼+双抗ADC出海双轮，11月将EGFR/c-Met双抗ADC(HS-20122)授权拜耳（首付1.5亿美元、总额32.5亿美元），BD能力持续兑现，净现金充裕。",
       "deep_assets": [
        {
         "name": "阿美替尼(HO-15529, EGFR)",
         "tam": "EGFR-TKI肺癌市场数百亿元；三代EGFR TKI代际 more 竞争（研判）。",
         "data": "三代EGFR TKI，一线/二线适应症医保内放量，OS数据领先。",
         "moat": "国产三代EGFR TKI，差异化分子结构；HS-20122双抗ADC授权拜耳验证平台出海能力。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027",
         "type": "数据读出",
         "text": "阿美替尼+ADC新管线临床数据"
        },
        {
         "date": "2027-11-30",
         "type": "数据读出",
         "text": "HS-20093 · A Study of HS-20093 vs Active Surveill"
        },
        {
         "date": "2028-03-30",
         "type": "数据读出",
         "text": "HS-20093 · A Phase II Study of HS-20093 Injection"
        },
        {
         "date": "2028-08-30",
         "type": "数据读出",
         "text": "HS-20093 · A Pan-RAS Inhibitor in Combination Wit"
        }
       ],
       "bd": [
        {
         "date": "2026-07-14",
         "partner": "Avere Therapeutics",
         "asset": "早期项目授权",
         "modality": "肿瘤",
         "upfront": 1.2,
         "total": 23.0,
         "region": "",
         "src": "公司公告2026-07",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2026-11-25",
         "partner": "拜耳(Bayer)",
         "asset": "EGFR/c-Met双抗ADC",
         "modality": "ADC",
         "upfront": null,
         "total": 32.5,
         "region": "",
         "src": "公司公告2026-11",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2025-10",
         "partner": "罗氏(Roche)",
         "asset": "HS-10370等早期项目",
         "modality": "肿瘤",
         "upfront": 0.8,
         "total": 15.3,
         "region": "",
         "src": "公司公告2025-10",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "药明生物",
       "code": "HK.02269",
       "market": "HK",
       "sub": "CXO",
       "price": 45.06,
       "chg": -1.44,
       "pe": 32.162,
       "mcap": 1855.37,
       "ccy": "HKD",
       "ev": 1782.67,
       "netcash_yi": 72.7,
       "netcash_pct": 3.9,
       "cash_yi": 89.0,
       "debt_yi": 16.3,
       "cfo_yi": null,
       "runway": null,
       "runway_note": "经营现金流为正",
       "fin_src": "东方财富港股资产负债表(RPT_HKF10_FN_BALANCE)",
       "consensus": {
        "source": "东方财富港股券商预测(stock_hk_profit_forecast_et)",
        "org_n": 14,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         139.7,
         170.5,
         212.0
        ],
        "unit": "每股盈利(本币) / 纯利(百万本币)",
        "granularity": "券商逐笔预测聚合(中位)",
        "target_hi": 70.0,
        "target_lo": 47.0,
        "target_med": 60.0,
        "ratings": {
         "买入": 9,
         "优于大市": 1,
         "跑赢行业": 1,
         "增持": 2,
         "中性": 1
        },
        "latest": "2026-12-07",
        "n_recs": 41,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 1.397,
          "pe": 32.3
         },
         {
          "year": 2027,
          "eps": 1.705,
          "pe": 26.4
         },
         {
          "year": 2028,
          "eps": 2.12,
          "pe": 21.3
         }
        ],
        "detail": [
         {
          "fy": "2026",
          "np": 5919.0,
          "eps": 141.6,
          "dps": NaN,
          "org": "花旗",
          "rating": "买入",
          "tp": 70.0,
          "date": "2026-12-07"
         },
         {
          "fy": "2026",
          "np": 5537.0,
          "eps": 169.7,
          "dps": NaN,
          "org": "大华继显",
          "rating": "买入",
          "tp": 67.8,
          "date": "2026-08-26"
         },
         {
          "fy": "2026",
          "np": 5641.0,
          "eps": 168.0,
          "dps": NaN,
          "org": "中信里昂",
          "rating": "优于大市",
          "tp": 65.7,
          "date": "2026-08-27"
         },
         {
          "fy": "2026",
          "np": 6059.0,
          "eps": 148.0,
          "dps": NaN,
          "org": "第一上海证券",
          "rating": "买入",
          "tp": 63.57,
          "date": "2026-09-11"
         },
         {
          "fy": "2026",
          "np": 5526.0,
          "eps": 134.0,
          "dps": NaN,
          "org": "瑞银",
          "rating": "买入",
          "tp": 62.0,
          "date": "2026-11-02"
         },
         {
          "fy": "2026",
          "np": 5585.0,
          "eps": 137.0,
          "dps": NaN,
          "org": "野村",
          "rating": "买入",
          "tp": 60.22,
          "date": "2026-08-25"
         },
         {
          "fy": "2026",
          "np": 5497.0,
          "eps": 133.0,
          "dps": NaN,
          "org": "中信证券",
          "rating": "买入",
          "tp": 60.0,
          "date": "2026-08-27"
         },
         {
          "fy": "2026",
          "np": 5884.0,
          "eps": 155.0,
          "dps": NaN,
          "org": "招银国际证券",
          "rating": "买入",
          "tp": 60.0,
          "date": "2026-08-27"
         },
         {
          "fy": "2026",
          "np": 5078.0,
          "eps": 123.0,
          "dps": NaN,
          "org": "中国国际金融",
          "rating": "跑赢行业",
          "tp": 60.0,
          "date": "2026-08-27"
         },
         {
          "fy": "2026",
          "np": 5549.0,
          "eps": 137.8,
          "dps": NaN,
          "org": "大和",
          "rating": "买入",
          "tp": 59.0,
          "date": "2026-08-26"
         },
         {
          "fy": "2026",
          "np": 7333.0,
          "eps": 148.9,
          "dps": NaN,
          "org": "中银国际",
          "rating": "买入",
          "tp": 58.0,
          "date": "2026-08-27"
         },
         {
          "fy": "2026",
          "np": 5448.0,
          "eps": 130.0,
          "dps": NaN,
          "org": "摩根士丹利",
          "rating": "增持",
          "tp": 57.0,
          "date": "2026-12-02"
         },
         {
          "fy": "2026",
          "np": 5910.0,
          "eps": 143.0,
          "dps": NaN,
          "org": "美银",
          "rating": "中性",
          "tp": 56.0,
          "date": "2026-08-26"
         },
         {
          "fy": "2026",
          "np": 4979.0,
          "eps": 120.0,
          "dps": NaN,
          "org": "摩根大通",
          "rating": "增持",
          "tp": 47.0,
          "date": "2026-08-03"
         },
         {
          "fy": "2027",
          "np": 7300.0,
          "eps": 174.6,
          "dps": NaN,
          "org": "花旗",
          "rating": "--",
          "tp": NaN,
          "date": "2026-12-07"
         },
         {
          "fy": "2027",
          "np": 7531.0,
          "eps": 203.8,
          "dps": NaN,
          "org": "大华继显",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-26"
         },
         {
          "fy": "2027",
          "np": 6988.0,
          "eps": 186.0,
          "dps": NaN,
          "org": "中信里昂",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-27"
         },
         {
          "fy": "2027",
          "np": 7059.0,
          "eps": 170.0,
          "dps": NaN,
          "org": "第一上海证券",
          "rating": "--",
          "tp": NaN,
          "date": "2026-09-11"
         },
         {
          "fy": "2027",
          "np": 6995.0,
          "eps": 169.0,
          "dps": NaN,
          "org": "瑞银",
          "rating": "--",
          "tp": NaN,
          "date": "2026-11-02"
         },
         {
          "fy": "2027",
          "np": 6759.0,
          "eps": 166.0,
          "dps": NaN,
          "org": "野村",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-25"
         },
         {
          "fy": "2027",
          "np": 6767.0,
          "eps": 163.0,
          "dps": NaN,
          "org": "中信证券",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-27"
         },
         {
          "fy": "2027",
          "np": 7146.0,
          "eps": 185.0,
          "dps": NaN,
          "org": "招银国际证券",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-27"
         },
         {
          "fy": "2027",
          "np": 6861.0,
          "eps": 166.0,
          "dps": NaN,
          "org": "中国国际金融",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-27"
         },
         {
          "fy": "2027",
          "np": 7563.0,
          "eps": 187.8,
          "dps": NaN,
          "org": "大和",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-26"
         }
        ],
        "valid": true
       },
       "n_assets": 3,
       "pipeline": [
        {
         "drug": "生物药CRDMO平台",
         "target": "生物药外包",
         "indication": "全球生物药研发生产",
         "stage": "商业化",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "全球生物药CRDMO龙头",
         "src": "公司年报2025",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "WuXiBody双抗平台",
         "target": "双抗发现平台",
         "indication": "双特异性抗体开发",
         "stage": "商业化",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "双抗技术授权平台",
         "src": "公司年报2025",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "ADC一体化平台",
         "target": "ADC CRDMO",
         "indication": "偶联药物外包",
         "stage": "商业化",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "ADC产能全球领先",
         "src": "公司年报2025",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        }
       ],
       "bull": "全球生物药CRDMO龙二，Win-the-molecule策略",
       "bear": "地缘风险(CCDI类法案)与生物药产能过剩",
       "thesis": "药明生物：CXO板块，营收增长稳健，PE 32.2×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY 16.7%，毛利率 45.98%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "持续",
         "partner": "全球MNC客户",
         "asset": "生物药CRDMO合作",
         "modality": "CRDMO",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": "平台型业务"
        },
        {
         "date": "持续",
         "partner": "合作药企",
         "asset": "WuXiBody双抗平台授权",
         "modality": "双抗平台",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        },
        {
         "date": "持续",
         "partner": "合作药企",
         "asset": "ADC CDMO合作",
         "modality": "ADC",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "信达生物",
       "code": "HK.01801",
       "market": "HK",
       "sub": "创新药/生物药",
       "price": 91.85,
       "chg": -1.08,
       "pe": 113.115,
       "mcap": 1605.75,
       "ccy": "HKD",
       "ev": 1432.15,
       "netcash_yi": 173.6,
       "netcash_pct": 10.8,
       "cash_yi": 173.8,
       "debt_yi": 0.2,
       "cfo_yi": null,
       "runway": null,
       "runway_note": "经营现金流为正",
       "fin_src": "东方财富港股资产负债表(RPT_HKF10_FN_BALANCE)",
       "consensus": {
        "source": "东方财富港股券商预测(stock_hk_profit_forecast_et)",
        "org_n": 19,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         137.0,
         203.0,
         288.5
        ],
        "unit": "每股盈利(本币) / 纯利(百万本币)",
        "granularity": "券商逐笔预测聚合(中位)",
        "target_hi": 152.0,
        "target_lo": 118.3,
        "target_med": 132.0,
        "ratings": {
         "优于大市": 3,
         "买入": 13,
         "增持": 2,
         "跑赢行业": 1
        },
        "latest": "2026-12-09",
        "n_recs": 56,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 1.37,
          "pe": 67.0
         },
         {
          "year": 2027,
          "eps": 2.03,
          "pe": 45.2
         },
         {
          "year": 2028,
          "eps": 2.885,
          "pe": 31.8
         }
        ],
        "detail": [
         {
          "fy": "2026",
          "np": 2445.0,
          "eps": 140.0,
          "dps": NaN,
          "org": "中信里昂",
          "rating": "优于大市",
          "tp": 152.0,
          "date": "2026-11-13"
         },
         {
          "fy": "2026",
          "np": 2012.0,
          "eps": 115.4,
          "dps": NaN,
          "org": "花旗",
          "rating": "买入",
          "tp": 149.6,
          "date": "2026-08-26"
         },
         {
          "fy": "2026",
          "np": 2328.0,
          "eps": 139.0,
          "dps": NaN,
          "org": "摩根大通",
          "rating": "增持",
          "tp": 140.0,
          "date": "2026-08-27"
         },
         {
          "fy": "2026",
          "np": 2089.0,
          "eps": 125.0,
          "dps": NaN,
          "org": "美银",
          "rating": "买入",
          "tp": 140.0,
          "date": "2026-08-26"
         },
         {
          "fy": "2026",
          "np": 2505.3,
          "eps": 143.0,
          "dps": NaN,
          "org": "招银国际证券",
          "rating": "买入",
          "tp": 138.63,
          "date": "2026-10-16"
         },
         {
          "fy": "2026",
          "np": 2034.0,
          "eps": 117.0,
          "dps": NaN,
          "org": "瑞银",
          "rating": "买入",
          "tp": 135.3,
          "date": "2026-12-02"
         },
         {
          "fy": "2026",
          "np": 2874.0,
          "eps": 171.3,
          "dps": NaN,
          "org": "大和",
          "rating": "买入",
          "tp": 135.0,
          "date": "2026-08-26"
         },
         {
          "fy": "2026",
          "np": 2912.1,
          "eps": 161.0,
          "dps": NaN,
          "org": "摩根士丹利",
          "rating": "增持",
          "tp": 134.0,
          "date": "2026-12-09"
         },
         {
          "fy": "2026",
          "np": 2395.0,
          "eps": 137.0,
          "dps": 137.0,
          "org": "汇丰",
          "rating": "买入",
          "tp": 133.0,
          "date": "2026-11-19"
         },
         {
          "fy": "2026",
          "np": 2247.0,
          "eps": 173.0,
          "dps": NaN,
          "org": "大华继显",
          "rating": "买入",
          "tp": 132.0,
          "date": "2026-08-26"
         },
         {
          "fy": "2026",
          "np": 2307.0,
          "eps": 132.0,
          "dps": NaN,
          "org": "中信证券",
          "rating": "买入",
          "tp": 130.0,
          "date": "2026-12-07"
         },
         {
          "fy": "2026",
          "np": 2486.0,
          "eps": 143.0,
          "dps": NaN,
          "org": "华泰金融控股",
          "rating": "买入",
          "tp": 129.54,
          "date": "2026-09-11"
         },
         {
          "fy": "2026",
          "np": 2103.0,
          "eps": 125.0,
          "dps": NaN,
          "org": "盛博香港",
          "rating": "优于大市",
          "tp": 128.0,
          "date": "2026-09-22"
         },
         {
          "fy": "2026",
          "np": 2353.5,
          "eps": 135.0,
          "dps": NaN,
          "org": "德意志",
          "rating": "买入",
          "tp": 126.0,
          "date": "2026-08-25"
         },
         {
          "fy": "2026",
          "np": 2041.36,
          "eps": 117.0,
          "dps": NaN,
          "org": "富瑞",
          "rating": "买入",
          "tp": 125.0,
          "date": "2026-08-26"
         },
         {
          "fy": "2026",
          "np": 2121.0,
          "eps": 122.0,
          "dps": NaN,
          "org": "野村",
          "rating": "买入",
          "tp": 123.17,
          "date": "2026-07-09"
         },
         {
          "fy": "2026",
          "np": 1586.0,
          "eps": 91.69,
          "dps": NaN,
          "org": "招商证券",
          "rating": "买入",
          "tp": 122.0,
          "date": "2026-08-27"
         },
         {
          "fy": "2026",
          "np": 2350.0,
          "eps": 140.0,
          "dps": 140.0,
          "org": "海通",
          "rating": "优于大市",
          "tp": 119.79,
          "date": "2026-08-25"
         },
         {
          "fy": "2026",
          "np": 2434.0,
          "eps": 140.0,
          "dps": NaN,
          "org": "中国国际金融",
          "rating": "跑赢行业",
          "tp": 118.3,
          "date": "2026-08-26"
         },
         {
          "fy": "2027",
          "np": 3420.0,
          "eps": 196.0,
          "dps": NaN,
          "org": "中信里昂",
          "rating": "--",
          "tp": NaN,
          "date": "2026-11-13"
         },
         {
          "fy": "2027",
          "np": 2401.0,
          "eps": 137.7,
          "dps": NaN,
          "org": "花旗",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-26"
         },
         {
          "fy": "2027",
          "np": 3388.0,
          "eps": 202.0,
          "dps": NaN,
          "org": "美银",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-26"
         },
         {
          "fy": "2027",
          "np": 3096.0,
          "eps": 185.0,
          "dps": NaN,
          "org": "摩根大通",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-27"
         },
         {
          "fy": "2027",
          "np": 3472.6,
          "eps": 199.0,
          "dps": NaN,
          "org": "招银国际证券",
          "rating": "--",
          "tp": NaN,
          "date": "2026-10-16"
         }
        ],
        "valid": true
       },
       "n_assets": 5,
       "pipeline": [
        {
         "drug": "信迪利单抗(达伯舒)",
         "target": "PD-1单抗",
         "indication": "肺癌/肝癌/淋巴瘤等",
         "stage": "已上市，广泛III期",
         "phase": "P3",
         "nct": "NCT06712042",
         "bd": "—",
         "verdict": "成熟PD-1+平台型BD基石",
         "src": "信达财报/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：已上市(公司2025营收130.4亿港元) ｜ 预计读出：2027-12 局部晚期胃癌 III期(CT.gov)"
        },
        {
         "drug": "托莱西单抗(PCSK9)",
         "target": "PCSK9单抗",
         "indication": "高胆固醇血症",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "心血管商业化品种",
         "src": "信达公告/NMPA",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "匹康奇拜单抗(IBI-112)",
         "target": "IL-23p19单抗",
         "indication": "银屑病",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "自免新获批品种",
         "src": "信达公告/NMPA",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "玛仕度肽(信尔美)",
         "target": "GLP-1/GCG双激动剂",
         "indication": "减重/2型糖尿病",
         "stage": "III期/pre-NDA",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "国产GLP-1双靶点减重龙头",
         "src": "信达公告/NMPA",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期/pre-NDA)"
        },
        {
         "drug": "IBI-363(PD-1/IL-2双抗)",
         "target": "PD-1/IL-2双特异抗体",
         "indication": "黑色素瘤/NSCLC等",
         "stage": "II期",
         "phase": "P2",
         "nct": "NCT06797297",
         "bd": "—",
         "verdict": "下一代免疫双抗，潜在大品种",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(II期)"
        }
       ],
       "bull": "PD-1+替尔泊肽代谢双轮，2026首次盈利",
       "bear": "估值113×偏高；代谢赛道竞争加剧",
       "thesis": "PD-1+代谢双轮驱动，与辉瑞达成105亿美元全球战略合作（首付6.5亿），NewCo合作方Ollin被强生22亿美元收购，早期管线价值获MNC验证。",
       "deep_assets": [
        {
         "name": "信迪利单抗(达伯舒, PD-1)",
         "tam": "PD-1国内市场数百亿元；医保准入后放量，叠加PD-1/VEGF等新一代产品布局（研判）。",
         "data": "多个适应症纳入医保，销售稳健；IBI324(VEGF/Ang2双抗)源出信达，被Ollin授权后由强生22亿美元收购。",
         "moat": "成熟商业化团队+管线厚度；与礼来/辉瑞长期合作，BD能力持续兑现。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2026-12-01",
         "type": "数据读出",
         "text": "IBI-363 · The Efficacy and Safety of IBI363 in S"
        },
        {
         "date": "2026-12-31",
         "type": "数据读出",
         "text": "IBI-363 · A Study to Evaluate the Efficacy and S"
        },
        {
         "date": "2026-12-31",
         "type": "数据读出",
         "text": "IBI-363 · IBI363 as Neoadjuvant Therapy in Resec"
        },
        {
         "date": "2027",
         "type": "数据读出",
         "text": "代谢与肿瘤新管线临床数据"
        }
       ],
       "bd": [
        {
         "date": "2026-05",
         "partner": "辉瑞",
         "asset": "肿瘤/免疫早期全球联合研发",
         "modality": "多领域",
         "upfront": 6.5,
         "total": 105.0,
         "region": "",
         "src": "公司公告2026-05",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2025",
         "partner": "武田制药",
         "asset": "多款肿瘤药物研发",
         "modality": "肿瘤",
         "upfront": null,
         "total": 114.0,
         "region": "",
         "src": "公司公告2025",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2026-02",
         "partner": "礼来(Lilly)",
         "asset": "战略合作(Co-Co模式)",
         "modality": "多领域",
         "upfront": null,
         "total": 88.5,
         "region": "",
         "src": "公司公告2026-02",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2026-11",
         "partner": "Ollin Biosciences(NewCo)",
         "asset": "NewCo合作方被强生22亿美元收购",
         "modality": "眼科",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告2026-11",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 4
      },
      {
       "name": "中国生物制药",
       "code": "HK.01177",
       "market": "HK",
       "sub": "创新药/化药",
       "price": 6.03,
       "chg": 0.5,
       "pe": 41.02,
       "mcap": 1126.58,
       "ccy": "HKD",
       "ev": 978.38,
       "netcash_yi": 148.2,
       "netcash_pct": 13.2,
       "cash_yi": 148.8,
       "debt_yi": 0.6,
       "cfo_yi": null,
       "runway": null,
       "runway_note": "经营现金流为正",
       "fin_src": "东方财富港股资产负债表(RPT_HKF10_FN_BALANCE)",
       "consensus": {
        "source": "东方财富港股券商预测(stock_hk_profit_forecast_et)",
        "org_n": 18,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         27.0,
         26.55,
         29.5
        ],
        "unit": "每股盈利(本币) / 纯利(百万本币)",
        "granularity": "券商逐笔预测聚合(中位)",
        "target_hi": 10.89,
        "target_lo": 6.2,
        "target_med": 8.79,
        "ratings": {
         "优于大市": 2,
         "买入": 13,
         "跑赢行业": 1,
         "增持": 1,
         "大市同步": 1
        },
        "latest": "2026-12-02",
        "n_recs": 53,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 0.27,
          "pe": 22.3
         },
         {
          "year": 2027,
          "eps": 0.266,
          "pe": 22.7
         },
         {
          "year": 2028,
          "eps": 0.295,
          "pe": 20.4
         }
        ],
        "detail": [
         {
          "fy": "2026",
          "np": 4667.0,
          "eps": 30.0,
          "dps": 30.0,
          "org": "海通",
          "rating": "优于大市",
          "tp": 10.89,
          "date": "2026-08-21"
         },
         {
          "fy": "2026",
          "np": 3511.0,
          "eps": 18.7,
          "dps": 630.9,
          "org": "花旗",
          "rating": "买入",
          "tp": 10.8,
          "date": "2026-08-20"
         },
         {
          "fy": "2026",
          "np": 5310.0,
          "eps": 28.2,
          "dps": NaN,
          "org": "交银国际",
          "rating": "买入",
          "tp": 10.0,
          "date": "2026-08-20"
         },
         {
          "fy": "2026",
          "np": 4100.0,
          "eps": 20.77,
          "dps": NaN,
          "org": "招商证券",
          "rating": "买入",
          "tp": 9.8,
          "date": "2026-08-25"
         },
         {
          "fy": "2026",
          "np": 5385.0,
          "eps": 29.0,
          "dps": NaN,
          "org": "中信证券",
          "rating": "买入",
          "tp": 9.0,
          "date": "2026-06-25"
         },
         {
          "fy": "2026",
          "np": 10862.0,
          "eps": 27.0,
          "dps": 8.96,
          "org": "招银国际证券",
          "rating": "买入",
          "tp": 9.0,
          "date": "2026-11-17"
         },
         {
          "fy": "2026",
          "np": 4265.0,
          "eps": 22.7,
          "dps": 4.6,
          "org": "中信里昂",
          "rating": "优于大市",
          "tp": 8.9,
          "date": "2026-07-08"
         },
         {
          "fy": "2026",
          "np": 5370.4,
          "eps": 30.0,
          "dps": NaN,
          "org": "德意志",
          "rating": "买入",
          "tp": 8.9,
          "date": "2026-08-19"
         },
         {
          "fy": "2026",
          "np": 5405.0,
          "eps": 29.0,
          "dps": 12.0,
          "org": "中国国际金融",
          "rating": "跑赢行业",
          "tp": 8.9,
          "date": "2026-11-05"
         },
         {
          "fy": "2026",
          "np": 4507.0,
          "eps": 24.2,
          "dps": NaN,
          "org": "野村",
          "rating": "买入",
          "tp": 8.67,
          "date": "2026-08-21"
         },
         {
          "fy": "2026",
          "np": 5309.0,
          "eps": 29.0,
          "dps": NaN,
          "org": "摩根士丹利",
          "rating": "增持",
          "tp": 8.6,
          "date": "2026-11-19"
         },
         {
          "fy": "2026",
          "np": 4086.0,
          "eps": 22.0,
          "dps": 8.0,
          "org": "汇丰",
          "rating": "买入",
          "tp": 8.5,
          "date": "2026-07-10"
         },
         {
          "fy": "2026",
          "np": 4861.0,
          "eps": 27.0,
          "dps": 5.03,
          "org": "瑞银",
          "rating": "买入",
          "tp": 7.7,
          "date": "2026-12-02"
         },
         {
          "fy": "2026",
          "np": 4537.0,
          "eps": 24.2,
          "dps": 7.3,
          "org": "中银国际",
          "rating": "买入",
          "tp": 7.6,
          "date": "2026-08-20"
         },
         {
          "fy": "2026",
          "np": 5520.0,
          "eps": 29.41,
          "dps": NaN,
          "org": "美银",
          "rating": "买入",
          "tp": 7.5,
          "date": "2026-11-30"
         },
         {
          "fy": "2026",
          "np": 2579.0,
          "eps": 27.9,
          "dps": 10.13,
          "org": "大华继显",
          "rating": "买入",
          "tp": 7.5,
          "date": "2026-11-06"
         },
         {
          "fy": "2026",
          "np": 4245.0,
          "eps": 23.6,
          "dps": NaN,
          "org": "大和",
          "rating": "买入",
          "tp": 7.2,
          "date": "2026-08-19"
         },
         {
          "fy": "2026",
          "np": 4916.0,
          "eps": 27.0,
          "dps": NaN,
          "org": "盛博香港",
          "rating": "大市同步",
          "tp": 6.2,
          "date": "2026-09-11"
         },
         {
          "fy": "2027",
          "np": 4795.0,
          "eps": 30.0,
          "dps": 30.0,
          "org": "海通",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-21"
         },
         {
          "fy": "2027",
          "np": 3936.0,
          "eps": 21.0,
          "dps": 707.3,
          "org": "花旗",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-20"
         },
         {
          "fy": "2027",
          "np": 6265.0,
          "eps": 33.3,
          "dps": NaN,
          "org": "交银国际",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-20"
         },
         {
          "fy": "2027",
          "np": 4672.0,
          "eps": 23.36,
          "dps": NaN,
          "org": "招商证券",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-25"
         },
         {
          "fy": "2027",
          "np": 5545.0,
          "eps": 30.0,
          "dps": NaN,
          "org": "中信证券",
          "rating": "--",
          "tp": NaN,
          "date": "2026-06-25"
         },
         {
          "fy": "2027",
          "np": 12329.0,
          "eps": 33.0,
          "dps": 10.37,
          "org": "招银国际证券",
          "rating": "--",
          "tp": NaN,
          "date": "2026-11-17"
         }
        ],
        "valid": true
       },
       "n_assets": 5,
       "pipeline": [
        {
         "drug": "安罗替尼(福可维)",
         "target": "多靶点TKI",
         "indication": "肺癌/软组织肉瘤等",
         "stage": "已上市，广泛III期联合",
         "phase": "P3",
         "nct": "NCT06725901",
         "bd": "—",
         "verdict": "成熟多靶点TKI，联合疗法平台",
         "src": "公司年报/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：已上市多适应症放量(公司2025营收318.3亿港元) ｜ 预计读出：2032-12-31 Nasopharyngeal Carcinoma III期(CT.gov)"
        },
        {
         "drug": "派安普利单抗(安尼可)",
         "target": "PD-1单抗",
         "indication": "肺癌/肝癌等",
         "stage": "已上市+III期",
         "phase": "P3",
         "nct": "NCT06081673",
         "bd": "—",
         "verdict": "PD-1现金牛",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露 ｜ 读出：暂无公开时点(已上市+III期)"
        },
        {
         "drug": "贝莫苏拜单抗(TQB2450)",
         "target": "PD-L1单抗",
         "indication": "肺癌等",
         "stage": "已上市+III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "PD-L1差异化品种",
         "src": "公司公告/NMPA",
         "conf": 90,
         "readout": "销售：已上市，单品额未单独披露 ｜ 读出：暂无公开时点(已上市+III期)"
        },
        {
         "drug": "LM-302(Claudin18.2 ADC)",
         "target": "Claudin18.2 ADC",
         "indication": "胃癌/胰腺癌",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "拟纳入突破性治疗品种（2026-12-08）",
         "verdict": "Claudin18.2 ADC 重磅",
         "src": "公司公告2026-12",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "TQB3616(CDK2/4/6抑制剂)",
         "target": "CDK2/4/6",
         "indication": "乳腺癌",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "乳腺癌管线",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        }
       ],
       "bull": "创新转型加速，肿瘤/肝病管线深厚",
       "bear": "集采对仿制药基本面的持续压制",
       "thesis": "创新转型加速，11月与勃林格殷格翰就6个ADC/TCE资产达成合作（首付3.58亿美元、里程碑最高70亿美元），肿瘤/肝病管线深厚。",
       "deep_assets": [
        {
         "name": "安罗替尼(福可维, 多靶点TKI)",
         "tam": "多靶点TKI覆盖肺癌/肝癌/软组织肉瘤等，市场数十亿元（研判）。",
         "data": "多个适应症获批并纳入医保，联合PD-1一线方案数据领先。",
         "moat": "多靶点抗血管生成机制，适应症广泛；6资产ADC/TCE出海验证平台。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2026-12",
         "type": "数据读出",
         "text": "派安普利单抗 · AK129 Combination Therapy for Advanced"
        },
        {
         "date": "2026-12-30",
         "type": "数据读出",
         "text": "派安普利单抗 · Penpulimab Combined With Chemotherapy "
        },
        {
         "date": "2026-12-30",
         "type": "数据读出",
         "text": "派安普利单抗 · A Phase II Randomized Trial of Neoadju"
        },
        {
         "date": "2027",
         "type": "数据读出",
         "text": "ADC/TCE管线临床数据"
        }
       ],
       "bd": [
        {
         "date": "2026-12",
         "partner": "多个MNC",
         "asset": "LM-302等Claudin18.2 ADC海外权益",
         "modality": "ADC",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告2026-12",
         "conf": 100,
         "note": "拟纳入突破性治疗，BD潜力（研判）"
        },
        {
         "date": "2025",
         "partner": "合作方",
         "asset": "安罗替尼联合疗法海外",
         "modality": "TKI",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "联合疗法授权"
        },
        {
         "date": "2024",
         "partner": "多个合作方",
         "asset": "生物药平台合作",
         "modality": "生物药",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "平台合作"
        }
       ],
       "n_bd": 3
      },
      {
       "name": "科伦博泰生物",
       "code": "HK.06990",
       "market": "HK",
       "sub": "创新药/生物药",
       "price": 466.4,
       "chg": -1.6,
       "pe": 640.659,
       "mcap": 1114.81,
       "ccy": "HKD",
       "ev": 1087.51,
       "netcash_yi": 27.3,
       "netcash_pct": 2.4,
       "cash_yi": 27.8,
       "debt_yi": 0.5,
       "cfo_yi": null,
       "runway": null,
       "runway_note": "经营现金流为正",
       "fin_src": "东方财富港股资产负债表(RPT_HKF10_FN_BALANCE)",
       "consensus": {
        "source": "东方财富港股券商预测(stock_hk_profit_forecast_et)",
        "org_n": 14,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         96.0,
         325.15,
         871.1
        ],
        "unit": "每股盈利(本币) / 纯利(百万本币)",
        "granularity": "券商逐笔预测聚合(中位)",
        "target_hi": 765.3,
        "target_lo": 520.0,
        "target_med": 625.7,
        "ratings": {
         "买入": 10,
         "增持": 1,
         "跑赢行业": 1,
         "优于大市": 2
        },
        "latest": "2026-12-02",
        "n_recs": 41,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 0.96,
          "pe": 485.8
         },
         {
          "year": 2027,
          "eps": 3.251,
          "pe": 143.4
         },
         {
          "year": 2028,
          "eps": 8.711,
          "pe": 53.5
         }
        ],
        "detail": [
         {
          "fy": "2026",
          "np": 116.0,
          "eps": 49.0,
          "dps": NaN,
          "org": "华泰金融控股",
          "rating": "买入",
          "tp": 765.3,
          "date": "2026-08-18"
         },
         {
          "fy": "2026",
          "np": 576.0,
          "eps": 241.0,
          "dps": NaN,
          "org": "瑞银",
          "rating": "买入",
          "tp": 678.0,
          "date": "2026-12-02"
         },
         {
          "fy": "2026",
          "np": 214.0,
          "eps": 92.0,
          "dps": NaN,
          "org": "摩根大通",
          "rating": "增持",
          "tp": 677.0,
          "date": "2026-08-19"
         },
         {
          "fy": "2026",
          "np": 107.8,
          "eps": 45.0,
          "dps": NaN,
          "org": "招银国际证券",
          "rating": "买入",
          "tp": 645.62,
          "date": "2026-11-11"
         },
         {
          "fy": "2026",
          "np": 184.0,
          "eps": 79.0,
          "dps": NaN,
          "org": "美银",
          "rating": "买入",
          "tp": 644.4,
          "date": "2026-08-18"
         },
         {
          "fy": "2026",
          "np": -144.0,
          "eps": -60.0,
          "dps": NaN,
          "org": "中国国际金融",
          "rating": "跑赢行业",
          "tp": 630.0,
          "date": "2026-11-22"
         },
         {
          "fy": "2026",
          "np": 263.0,
          "eps": 111.3,
          "dps": NaN,
          "org": "中信里昂",
          "rating": "优于大市",
          "tp": 626.4,
          "date": "2026-08-18"
         },
         {
          "fy": "2026",
          "np": 338.0,
          "eps": 145.0,
          "dps": NaN,
          "org": "花旗",
          "rating": "买入",
          "tp": 625.0,
          "date": "2026-08-19"
         },
         {
          "fy": "2026",
          "np": -75.0,
          "eps": -32.6,
          "dps": NaN,
          "org": "大和",
          "rating": "买入",
          "tp": 625.0,
          "date": "2026-10-29"
         },
         {
          "fy": "2026",
          "np": 937.0,
          "eps": 426.0,
          "dps": NaN,
          "org": "野村",
          "rating": "买入",
          "tp": 612.66,
          "date": "2026-07-24"
         },
         {
          "fy": "2026",
          "np": 360.0,
          "eps": 151.0,
          "dps": NaN,
          "org": "中信证券",
          "rating": "买入",
          "tp": 612.0,
          "date": "2026-11-30"
         },
         {
          "fy": "2026",
          "np": 235.0,
          "eps": 100.0,
          "dps": NaN,
          "org": "浦银国际证券",
          "rating": "买入",
          "tp": 611.6,
          "date": "2026-07-17"
         },
         {
          "fy": "2026",
          "np": 325.0,
          "eps": 140.0,
          "dps": NaN,
          "org": "海通",
          "rating": "优于大市",
          "tp": 601.53,
          "date": "2026-08-17"
         },
         {
          "fy": "2026",
          "np": -155.8,
          "eps": -68.0,
          "dps": NaN,
          "org": "富瑞",
          "rating": "买入",
          "tp": 520.0,
          "date": "2026-10-26"
         },
         {
          "fy": "2027",
          "np": 1177.0,
          "eps": 492.0,
          "dps": NaN,
          "org": "华泰金融控股",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-18"
         },
         {
          "fy": "2027",
          "np": 500.0,
          "eps": 209.0,
          "dps": NaN,
          "org": "瑞银",
          "rating": "--",
          "tp": NaN,
          "date": "2026-12-02"
         },
         {
          "fy": "2027",
          "np": 216.0,
          "eps": 89.0,
          "dps": NaN,
          "org": "摩根大通",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-19"
         },
         {
          "fy": "2027",
          "np": 486.0,
          "eps": 203.0,
          "dps": NaN,
          "org": "招银国际证券",
          "rating": "--",
          "tp": NaN,
          "date": "2026-11-11"
         },
         {
          "fy": "2027",
          "np": 1173.0,
          "eps": 503.0,
          "dps": NaN,
          "org": "美银",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-18"
         },
         {
          "fy": "2027",
          "np": 630.0,
          "eps": 263.0,
          "dps": NaN,
          "org": "中国国际金融",
          "rating": "--",
          "tp": NaN,
          "date": "2026-11-22"
         },
         {
          "fy": "2027",
          "np": 766.0,
          "eps": 320.3,
          "dps": NaN,
          "org": "中信里昂",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-18"
         },
         {
          "fy": "2027",
          "np": 867.0,
          "eps": 376.1,
          "dps": NaN,
          "org": "大和",
          "rating": "--",
          "tp": NaN,
          "date": "2026-10-29"
         },
         {
          "fy": "2027",
          "np": 854.0,
          "eps": 366.4,
          "dps": NaN,
          "org": "花旗",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-19"
         },
         {
          "fy": "2027",
          "np": 999.0,
          "eps": 454.0,
          "dps": NaN,
          "org": "野村",
          "rating": "--",
          "tp": NaN,
          "date": "2026-07-24"
         }
        ],
        "valid": true
       },
       "n_assets": 5,
       "pipeline": [
        {
         "drug": "芦康沙妥珠单抗(SKB264/sac-TMT)",
         "target": "TROP2 ADC",
         "indication": "TNBC/肺癌等",
         "stage": "已上市(TNBC)+多项III期",
         "phase": "P3",
         "nct": "NCT06081920",
         "bd": "授权默沙东，首付1.75亿美元/总额超100亿",
         "verdict": "ADC平台核心资产",
         "src": "科伦博泰公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露 ｜ 预计读出：2029-01-12 NSCLC III期(CT.gov)"
        },
        {
         "drug": "A400(RET抑制剂)",
         "target": "选择性RET抑制剂",
         "indication": "RET融合NSCLC",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "精准治疗品种",
         "src": "科伦博泰公告/NMPA",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "A166(HER2 ADC)",
         "target": "HER2 ADC",
         "indication": "HER2+乳腺癌",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "HER2 ADC 差异化",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "SKB378(KAT6抑制剂)",
         "target": "KAT6抑制剂",
         "indication": "乳腺癌等",
         "stage": "I/II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "早期创新管线",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(I/II期)"
        },
        {
         "drug": "SKB315(CLDN18.2 ADC)",
         "target": "CLDN18.2 ADC",
         "indication": "胃癌/胰腺癌",
         "stage": "I/II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "CLDN18.2 ADC储备",
         "src": "科伦博泰公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(I/II期)"
        }
       ],
       "bull": "TROP2 ADC默沙东授权，出海确定性高",
       "bear": "PE失真(授权收入)；单一大品种依赖",
       "thesis": "TROP2 ADC芦康沙妥珠单抗获默沙东重金授权，是国产ADC出海标杆；出海确定性高，但估值受单一大品种与授权收入口径影响。",
       "deep_assets": [
        {
         "name": "芦康沙妥珠单抗(sac-TMT/SKB264, TROP2 ADC)",
         "tam": "TROP2 ADC全球市场百亿美元级；默沙东以高额首付绑定，对标吉利德Trodelvy（研判）。",
         "data": "多项注册临床推进，肺癌/乳腺癌适应症数据领先；已获默沙东多次里程碑（ClinicalTrials.gov）。",
         "moat": "国产自研TROP2 ADC，连接子-载荷差异化设计；默沙东全球合作背书，首付+里程碑结构优厚。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027",
         "type": "监管节点",
         "text": "新适应症NDA/BLA推进"
        },
        {
         "date": "2027-01",
         "type": "数据读出",
         "text": "芦康沙妥珠单抗 · Sac-TMT Combined With Bevacizumab in T"
        },
        {
         "date": "2027-04-15",
         "type": "数据读出",
         "text": "芦康沙妥珠单抗 · Sacituzumab Tirumotecan Plus Anlotinib"
        },
        {
         "date": "2027-06",
         "type": "数据读出",
         "text": "芦康沙妥珠单抗 · Sac-TMT Plus Bevacizumab as Second-Lin"
        }
       ],
       "bd": [
        {
         "date": "2022-2025",
         "partner": "默沙东(MSD)",
         "asset": "sac-TMT(SKB264,TROP2 ADC)等多项ADC",
         "modality": "ADC",
         "upfront": 1.75,
         "total": 100.0,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2024",
         "partner": "默沙东",
         "asset": "多项ADC临床里程碑",
         "modality": "ADC",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "研发里程碑持续兑现"
        },
        {
         "date": "2025",
         "partner": "Windward Bio(NewCo)",
         "asset": "SKB378等海外权益(NewCo)",
         "modality": "小分子",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告2025",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "百利天恒",
       "code": "SH.688506",
       "market": "A",
       "sub": "创新药/生物药",
       "price": 262.5,
       "chg": 0.57,
       "pe": -85.728,
       "mcap": 1083.79,
       "ccy": "CNY",
       "ev": 1090.99,
       "netcash_yi": -7.2,
       "netcash_pct": -0.7,
       "cash_yi": 45.1,
       "debt_yi": 52.3,
       "cfo_yi": -21.7,
       "runway": 1.6,
       "runway_note": "经营现金流为负，按当前烧钱速度估算现金可支撑年数",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 14.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         -2.709,
         -4.125,
         -3.441
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 503.52,
        "target_lo": 336.12,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": -2.709,
          "pe": -96.9
         },
         {
          "year": 2027,
          "eps": -4.125,
          "pe": -63.6
         },
         {
          "year": 2028,
          "eps": -3.441,
          "pe": -76.3
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 5,
       "pipeline": [
        {
         "drug": "BL-B01D1(iza-bren)",
         "target": "EGFR×HER3双抗ADC",
         "indication": "肺癌/乳腺癌等",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "授权BMS，首付8亿美元/总额84亿美元",
         "verdict": "国产双抗ADC出海标杆",
         "src": "公司公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "BL-M07D1(HER2 ADC)",
         "target": "HER2 ADC",
         "indication": "HER2+实体瘤",
         "stage": "I/II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "HER2 ADC 管线",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(I/II期)"
        },
        {
         "drug": "SI-B003(PD-1/CTLA-4双抗)",
         "target": "PD-1/CTLA-4双抗",
         "indication": "实体瘤",
         "stage": "II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "双免疫管线",
         "src": "公司公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(II期)"
        },
        {
         "drug": "BL-M02D1(TROP2 ADC)",
         "target": "TROP2 ADC",
         "indication": "实体瘤",
         "stage": "I期",
         "phase": "P1",
         "nct": "",
         "bd": "—",
         "verdict": "ADC平台延伸",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(I期)"
        },
        {
         "drug": "BL-M05D1",
         "target": "ADC",
         "indication": "实体瘤",
         "stage": "I期",
         "phase": "P1",
         "nct": "",
         "bd": "—",
         "verdict": "ADC平台延伸",
         "src": "公司公告/ClinicalTrials.gov",
         "conf": 80,
         "readout": "读出：暂无公开时点(I期)"
        }
       ],
       "bull": "EGFR-HER3双抗BMS 84亿授权，FIC潜力",
       "bear": "亏损期烧钱；临床失败风险高",
       "thesis": "EGFR-HER3双抗伦康依隆妥单抗授权BMS（总额84亿美元），11月收到第二笔2.5亿美元里程碑（累计13亿），是国产FIC双抗出海标杆。",
       "deep_assets": [
        {
         "name": "伦康依隆妥单抗(BL-B01D1, EGFR-HER3双抗ADC)",
         "tam": "EGFR-HER3双抗ADC对标全球肺癌/头颈癌大适应症，BMS总额84亿美元背书（研判）。",
         "data": "I/II期临床ORR数据优异，BMS全球开发推进。",
         "moat": "全球首创EGFR-HER3双抗ADC（FIC），双抗+ADC双重差异化；BMS84亿美元交易刷新国产单药出海纪录。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027",
         "type": "数据读出",
         "text": "BL-B01D1全球关键临床数据"
        },
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        }
       ],
       "pe_label": "NM",
       "bd": [
        {
         "date": "2023-12-11",
         "partner": "百时美施贵宝(BMS)",
         "asset": "BL-B01D1(EGFR×HER3双抗ADC)",
         "modality": "双抗ADC",
         "upfront": 8.0,
         "total": 84.0,
         "region": "",
         "src": "公司公告2023",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2026-11-18",
         "partner": "BMS",
         "asset": "BL-B01D1第二笔里程碑付款",
         "modality": "双抗ADC",
         "upfront": 2.5,
         "total": null,
         "region": "",
         "src": "公司公告2026-11",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2024",
         "partner": "BMS",
         "asset": "BL-B01D1海外注册里程碑",
         "modality": "双抗ADC",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "后续里程碑待触发"
        }
       ],
       "n_bd": 3
      },
      {
       "name": "云南白药",
       "code": "SZ.000538",
       "market": "A",
       "sub": "中药",
       "price": 57.68,
       "chg": -0.33,
       "pe": 19.794,
       "mcap": 1029.16,
       "ccy": "CNY",
       "ev": 953.36,
       "netcash_yi": 75.8,
       "netcash_pct": 7.4,
       "cash_yi": 76.3,
       "debt_yi": 0.5,
       "cfo_yi": 48.7,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 12.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         3.035,
         3.266,
         3.539
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 70.5,
        "target_lo": 57.0,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 3.035,
          "pe": 19.0
         },
         {
          "year": 2027,
          "eps": 3.266,
          "pe": 17.7
         },
         {
          "year": 2028,
          "eps": 3.539,
          "pe": 16.3
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 3,
       "pipeline": [
        {
         "drug": "云南白药系列(散剂/胶囊/气雾剂)",
         "target": "止血散瘀中药",
         "indication": "创伤/出血",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "国家保密配方核心品种",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "药品事业部(工业销售)",
         "target": "中成药",
         "indication": "多科室",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026H1工业销售87.72亿元",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "健康品事业部(牙膏等)",
         "target": "日化健康品",
         "indication": "口腔护理",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "牙膏市占率国内领先",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        }
       ],
       "bull": "品牌中药+健康品消费属性，现金流稳健",
       "bear": "药品与消费品增速平淡",
       "thesis": "云南白药：中药板块，营收增长稳健，PE 19.8×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY 10.4%，毛利率 12.44%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "持续",
         "partner": "海外经销商",
         "asset": "云南白药系列海外销售合作",
         "modality": "中成药",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": "中药出海"
        },
        {
         "date": "持续",
         "partner": "合作方",
         "asset": "健康品合作",
         "modality": "日化",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        },
        {
         "date": "持续",
         "partner": "合作方",
         "asset": "药品事业部工业品合作",
         "modality": "中成药",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "联影医疗",
       "code": "SH.688271",
       "market": "A",
       "sub": "器械",
       "price": 119.41,
       "chg": 3.11,
       "pe": 55.154,
       "mcap": 984.13,
       "ccy": "CNY",
       "ev": 983.73,
       "netcash_yi": 0.4,
       "netcash_pct": 0.0,
       "cash_yi": 31.4,
       "debt_yi": 31.0,
       "cfo_yi": -3.2,
       "runway": 7.4,
       "runway_note": "经营现金流为负，按当前烧钱速度估算现金可支撑年数",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 26.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         2.644,
         3.291,
         4.06
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 156.95,
        "target_lo": 124.25,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 2.644,
          "pe": 45.2
         },
         {
          "year": 2027,
          "eps": 3.291,
          "pe": 36.3
         },
         {
          "year": 2028,
          "eps": 4.06,
          "pe": 29.4
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 3,
       "pipeline": [
        {
         "drug": "CT/MR影像设备",
         "target": "医学影像",
         "indication": "临床影像诊断",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "高端影像国产替代龙头",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "PET-CT/分子影像",
         "target": "核医学影像",
         "indication": "肿瘤/心血管诊断",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "高端分子影像",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "放疗设备(直线加速器)",
         "target": "放疗",
         "indication": "肿瘤治疗",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "放疗设备国产化",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        }
       ],
       "bull": "高端影像国产替代，PET-CT/CT突破",
       "bear": "招采节奏与价格竞争",
       "thesis": "联影医疗：器械板块，营收增长稳健，PE 55.2×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY 24.1%，毛利率 2.34%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "持续",
         "partner": "海外合作伙伴",
         "asset": "高端影像设备出海合作",
         "modality": "影像设备",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": "器械出海"
        },
        {
         "date": "持续",
         "partner": "科研机构",
         "asset": "产学研合作",
         "modality": "设备",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        },
        {
         "date": "持续",
         "partner": "海外合作伙伴",
         "asset": "放疗/核医学设备海外合作",
         "modality": "放疗设备",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "石药集团",
       "code": "HK.01093",
       "market": "HK",
       "sub": "创新药/化药",
       "price": 8.455,
       "chg": -1.05,
       "pe": 11.228,
       "mcap": 974.22,
       "ccy": "HKD",
       "ev": null,
       "netcash_yi": null,
       "netcash_pct": null,
       "cash_yi": null,
       "debt_yi": 1.1,
       "cfo_yi": null,
       "runway": null,
       "runway_note": null,
       "fin_src": "东方财富港股资产负债表(RPT_HKF10_FN_BALANCE)",
       "consensus": {
        "source": "东方财富港股券商预测(stock_hk_profit_forecast_et)",
        "org_n": 14,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         74.225,
         48.265,
         50.0
        ],
        "unit": "每股盈利(本币) / 纯利(百万本币)",
        "granularity": "券商逐笔预测聚合(中位)",
        "target_hi": 19.0,
        "target_lo": 8.6,
        "target_med": 12.0,
        "ratings": {
         "高度确信优于大市": 1,
         "买入": 9,
         "优于大市": 1,
         "增持": 1,
         "跑赢行业": 1,
         "逊于大市": 1
        },
        "latest": "2026-12-09",
        "n_recs": 41,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 0.742,
          "pe": 11.4
         },
         {
          "year": 2027,
          "eps": 0.483,
          "pe": 17.5
         },
         {
          "year": 2028,
          "eps": 0.5,
          "pe": 16.9
         }
        ],
        "detail": [
         {
          "fy": "2026",
          "np": 10592.0,
          "eps": 91.9,
          "dps": 36.34,
          "org": "中信里昂",
          "rating": "高度确信优于大市",
          "tp": 19.0,
          "date": "2026-12-03"
         },
         {
          "fy": "2026",
          "np": 8675.0,
          "eps": 75.0,
          "dps": NaN,
          "org": "中信证券",
          "rating": "买入",
          "tp": 18.0,
          "date": "2026-12-09"
         },
         {
          "fy": "2026",
          "np": 7435.0,
          "eps": 65.1,
          "dps": 48.9,
          "org": "花旗",
          "rating": "买入",
          "tp": 15.0,
          "date": "2026-11-18"
         },
         {
          "fy": "2026",
          "np": 8427.0,
          "eps": 73.45,
          "dps": 31.75,
          "org": "星展",
          "rating": "买入",
          "tp": 13.7,
          "date": "2026-09-09"
         },
         {
          "fy": "2026",
          "np": 9114.1,
          "eps": 76.0,
          "dps": 34.64,
          "org": "招银国际证券",
          "rating": "买入",
          "tp": 13.44,
          "date": "2026-11-19"
         },
         {
          "fy": "2026",
          "np": 7856.0,
          "eps": 70.0,
          "dps": 70.0,
          "org": "海通",
          "rating": "优于大市",
          "tp": 13.36,
          "date": "2026-08-23"
         },
         {
          "fy": "2026",
          "np": 12124.0,
          "eps": 106.0,
          "dps": 19.82,
          "org": "摩根士丹利",
          "rating": "增持",
          "tp": 12.0,
          "date": "2026-11-18"
         },
         {
          "fy": "2026",
          "np": 8665.0,
          "eps": 75.0,
          "dps": 58.0,
          "org": "中国国际金融",
          "rating": "跑赢行业",
          "tp": 12.0,
          "date": "2026-11-19"
         },
         {
          "fy": "2026",
          "np": 7627.0,
          "eps": 67.0,
          "dps": NaN,
          "org": "瑞银",
          "rating": "买入",
          "tp": 11.8,
          "date": "2026-11-19"
         },
         {
          "fy": "2026",
          "np": 8606.0,
          "eps": 75.5,
          "dps": NaN,
          "org": "大和",
          "rating": "买入",
          "tp": 11.2,
          "date": "2026-08-21"
         },
         {
          "fy": "2026",
          "np": 7394.0,
          "eps": 63.0,
          "dps": NaN,
          "org": "野村",
          "rating": "买入",
          "tp": 10.93,
          "date": "2026-08-21"
         },
         {
          "fy": "2026",
          "np": 7718.0,
          "eps": 69.6,
          "dps": 52.63,
          "org": "大华继显",
          "rating": "买入",
          "tp": 10.0,
          "date": "2026-11-19"
         },
         {
          "fy": "2026",
          "np": 4342.0,
          "eps": 38.0,
          "dps": 23.0,
          "org": "汇丰",
          "rating": "买入",
          "tp": 9.25,
          "date": "2026-07-10"
         },
         {
          "fy": "2026",
          "np": 11296.0,
          "eps": 98.9,
          "dps": 22.7,
          "org": "美银",
          "rating": "逊于大市",
          "tp": 8.6,
          "date": "2026-08-20"
         },
         {
          "fy": "2027",
          "np": 10862.0,
          "eps": 94.3,
          "dps": 37.07,
          "org": "中信里昂",
          "rating": "--",
          "tp": NaN,
          "date": "2026-12-03"
         },
         {
          "fy": "2027",
          "np": 7459.0,
          "eps": 65.0,
          "dps": NaN,
          "org": "中信证券",
          "rating": "--",
          "tp": NaN,
          "date": "2026-12-09"
         },
         {
          "fy": "2027",
          "np": 4740.0,
          "eps": 41.5,
          "dps": 31.2,
          "org": "花旗",
          "rating": "--",
          "tp": NaN,
          "date": "2026-11-18"
         },
         {
          "fy": "2027",
          "np": 5376.0,
          "eps": 47.53,
          "dps": 32.56,
          "org": "星展",
          "rating": "--",
          "tp": NaN,
          "date": "2026-09-09"
         },
         {
          "fy": "2027",
          "np": 5004.6,
          "eps": 43.0,
          "dps": 29.89,
          "org": "招银国际证券",
          "rating": "--",
          "tp": NaN,
          "date": "2026-11-19"
         },
         {
          "fy": "2027",
          "np": 5397.0,
          "eps": 50.0,
          "dps": 50.0,
          "org": "海通",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-23"
         },
         {
          "fy": "2027",
          "np": 5600.0,
          "eps": 49.0,
          "dps": 8.89,
          "org": "摩根士丹利",
          "rating": "--",
          "tp": NaN,
          "date": "2026-11-18"
         },
         {
          "fy": "2027",
          "np": 5271.0,
          "eps": 46.0,
          "dps": 35.0,
          "org": "中国国际金融",
          "rating": "--",
          "tp": NaN,
          "date": "2026-11-19"
         },
         {
          "fy": "2027",
          "np": 6301.0,
          "eps": 55.0,
          "dps": 30.0,
          "org": "瑞银",
          "rating": "--",
          "tp": NaN,
          "date": "2026-11-19"
         },
         {
          "fy": "2027",
          "np": 5194.0,
          "eps": 45.6,
          "dps": NaN,
          "org": "大和",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-21"
         }
        ],
        "valid": true
       },
       "n_assets": 5,
       "pipeline": [
        {
         "drug": "恩必普(丁苯酞)",
         "target": "神经保护剂",
         "indication": "缺血性脑卒中",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "重磅商业化品种",
         "src": "石药年报",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "SYS6010(EGFR ADC)",
         "target": "EGFR ADC",
         "indication": "实体瘤",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "ADC管线核心",
         "src": "石药公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "SYH2082(GLP-1/GIPR双激动剂)",
         "target": "多肽/减重",
         "indication": "肥胖/糖尿病",
         "stage": "I/II期",
         "phase": "P2",
         "nct": "",
         "bd": "授权阿斯利康，首付12亿美元/总额185亿美元",
         "verdict": "多肽平台大额出海",
         "src": "石药公告2026-01",
         "conf": 100,
         "readout": "读出：暂无公开时点(I/II期)"
        },
        {
         "drug": "多款ADC/小分子管线",
         "target": "ADC/小分子",
         "indication": "肿瘤",
         "stage": "临床",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "管线梯队",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "siRNA药物发现平台",
         "target": "小核酸",
         "indication": "肾脏疾病等",
         "stage": "临床前",
         "phase": "",
         "nct": "",
         "bd": "授权阿斯利康，首付0.3亿美元",
         "verdict": "siRNA平台合作",
         "src": "石药公告2026-07",
         "conf": 100,
         "readout": "读出：暂无公开时点(临床前)"
        }
       ],
       "bull": "mRNA/ADC平台+BD输出，估值低",
       "bear": "仿制药集采与成药增速放缓",
       "thesis": "石药集团：创新药/化药板块，营收承压，PE 11.2×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY -7.8%，毛利率 66.02%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "2026-01-30",
         "partner": "阿斯利康",
         "asset": "长效多肽平台(SYH2082 GLP-1/GIPR等8项目)",
         "modality": "多肽/减重",
         "upfront": 12.0,
         "total": 185.0,
         "region": "",
         "src": "公司公告2026-01",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2026-07",
         "partner": "阿斯利康",
         "asset": "siRNA药物发现平台(肾脏疾病靶点)",
         "modality": "小核酸",
         "upfront": 0.3,
         "total": 17.7,
         "region": "",
         "src": "公司公告2026-07",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2025",
         "partner": "多个MNC",
         "asset": "多款ADC/小分子授权",
         "modality": "肿瘤",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "平台型授权"
        }
       ],
       "n_bd": 3
      },
      {
       "name": "爱尔眼科",
       "code": "SZ.300015",
       "market": "A",
       "sub": "医疗服务",
       "price": 9.28,
       "chg": 0.98,
       "pe": 35.555,
       "mcap": 861.28,
       "ccy": "CNY",
       "ev": 833.08,
       "netcash_yi": 28.2,
       "netcash_pct": 3.3,
       "cash_yi": 52.0,
       "debt_yi": 23.9,
       "cfo_yi": 43.6,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 15.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         0.31,
         0.419,
         0.473
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 13.13,
        "target_lo": 11.2,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 0.31,
          "pe": 29.9
         },
         {
          "year": 2027,
          "eps": 0.419,
          "pe": 22.1
         },
         {
          "year": 2028,
          "eps": 0.473,
          "pe": 19.6
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 3,
       "pipeline": [
        {
         "drug": "屈光手术(近视矫正)",
         "target": "眼科医疗服务",
         "indication": "近视矫正",
         "stage": "业务线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "屈光手术龙头",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "白内障手术",
         "target": "眼科医疗服务",
         "indication": "白内障",
         "stage": "业务线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "白内障连锁服务",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "视光服务(OK镜/验光)",
         "target": "眼科医疗服务",
         "indication": "青少年近视防控",
         "stage": "业务线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "视光高增长",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        }
       ],
       "bull": "眼科连锁龙头，分级连锁扩张",
       "bear": "消费医疗需求波动；商誉与医疗纠纷",
       "thesis": "爱尔眼科：医疗服务板块，营收增长稳健，PE 35.6×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY 7.1%，毛利率 21.67%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "持续",
         "partner": "合作机构",
         "asset": "眼科医疗服务网络合作",
         "modality": "医疗服务",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": "服务连锁，非BD授权"
        },
        {
         "date": "持续",
         "partner": "设备/技术合作",
         "asset": "屈光/白内障技术合作",
         "modality": "医疗技术",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        },
        {
         "date": "持续",
         "partner": "合作方",
         "asset": "视光服务合作",
         "modality": "近视防控",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "片仔癀",
       "code": "SH.600436",
       "market": "A",
       "sub": "中药",
       "price": 140.61,
       "chg": -2.22,
       "pe": 64.411,
       "mcap": 848.32,
       "ccy": "CNY",
       "ev": 834.72,
       "netcash_yi": 13.6,
       "netcash_pct": 1.6,
       "cash_yi": 22.3,
       "debt_yi": 8.7,
       "cfo_yi": 23.2,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 8.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         3.03,
         3.484,
         4.257
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 220.91,
        "target_lo": 156.0,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 3.03,
          "pe": 46.4
         },
         {
          "year": 2027,
          "eps": 3.484,
          "pe": 40.4
         },
         {
          "year": 2028,
          "eps": 4.257,
          "pe": 33.0
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 3,
       "pipeline": [
        {
         "drug": "片仔癀(锭剂/胶囊)",
         "target": "名贵中成药",
         "indication": "清热解毒/消肿止痛",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "国家机密配方，稀缺品种",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "安宫牛黄丸",
         "target": "中成药",
         "indication": "心脑血管急救",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "传统名药",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "化妆品/日化(片仔癀系列)",
         "target": "药妆",
         "indication": "护肤",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "大健康延伸",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        }
       ],
       "bull": "稀缺中药资源+提价权，品牌护城河",
       "bear": "估值高(64×)；提价透支与消费疲软",
       "thesis": "片仔癀：中药板块，营收承压，PE 64.4×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY -13.9%，毛利率 9.28%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "持续",
         "partner": "海外经销商",
         "asset": "片仔癀海外销售合作",
         "modality": "中成药",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": "稀缺中药，海外渠道有限"
        },
        {
         "date": "持续",
         "partner": "合作方",
         "asset": "大健康产品合作",
         "modality": "日化",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        },
        {
         "date": "持续",
         "partner": "合作方",
         "asset": "安宫牛黄丸等品种合作",
         "modality": "中成药",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "康方生物",
       "code": "HK.09926",
       "market": "HK",
       "sub": "创新药/生物药",
       "price": 86.8,
       "chg": -1.59,
       "pe": -73.372,
       "mcap": 816.91,
       "ccy": "HKD",
       "ev": 730.11,
       "netcash_yi": 86.8,
       "netcash_pct": 10.6,
       "cash_yi": 86.9,
       "debt_yi": 0.1,
       "cfo_yi": null,
       "runway": null,
       "runway_note": "经营现金流为正",
       "fin_src": "东方财富港股资产负债表(RPT_HKF10_FN_BALANCE)",
       "consensus": {
        "source": "东方财富港股券商预测(stock_hk_profit_forecast_et)",
        "org_n": 16,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         -58.145,
         52.355,
         204.8
        ],
        "unit": "每股盈利(本币) / 纯利(百万本币)",
        "granularity": "券商逐笔预测聚合(中位)",
        "target_hi": 231.0,
        "target_lo": 94.0,
        "target_med": 137.9,
        "ratings": {
         "增持": 2,
         "买入": 9,
         "优于大市": 2,
         "跑赢行业": 1,
         "大市同步": 1,
         "中性": 1
        },
        "latest": "2026-12-09",
        "n_recs": 47,
        "forward_pe": [
         {
          "year": 2026,
          "eps": -0.581,
          "pe": -149.3
         },
         {
          "year": 2027,
          "eps": 0.524,
          "pe": 165.8
         },
         {
          "year": 2028,
          "eps": 2.048,
          "pe": 42.4
         }
        ],
        "detail": [
         {
          "fy": "2026",
          "np": -757.68,
          "eps": -107.0,
          "dps": NaN,
          "org": "摩根士丹利",
          "rating": "增持",
          "tp": 231.0,
          "date": "2026-12-09"
         },
         {
          "fy": "2026",
          "np": -216.0,
          "eps": -24.0,
          "dps": NaN,
          "org": "交银国际",
          "rating": "买入",
          "tp": 175.0,
          "date": "2026-09-03"
         },
         {
          "fy": "2026",
          "np": -255.0,
          "eps": -27.7,
          "dps": NaN,
          "org": "花旗",
          "rating": "买入",
          "tp": 163.0,
          "date": "2026-11-15"
         },
         {
          "fy": "2026",
          "np": -787.0,
          "eps": -85.0,
          "dps": NaN,
          "org": "汇丰",
          "rating": "买入",
          "tp": 163.0,
          "date": "2026-09-16"
         },
         {
          "fy": "2026",
          "np": -533.0,
          "eps": -59.0,
          "dps": NaN,
          "org": "海通",
          "rating": "优于大市",
          "tp": 158.71,
          "date": "2026-08-30"
         },
         {
          "fy": "2026",
          "np": 86.0,
          "eps": 10.0,
          "dps": NaN,
          "org": "浦银国际证券",
          "rating": "买入",
          "tp": 150.4,
          "date": "2026-07-23"
         },
         {
          "fy": "2026",
          "np": -452.0,
          "eps": -49.0,
          "dps": NaN,
          "org": "瑞银",
          "rating": "买入",
          "tp": 149.0,
          "date": "2026-11-30"
         },
         {
          "fy": "2026",
          "np": -276.0,
          "eps": -30.0,
          "dps": NaN,
          "org": "中信里昂",
          "rating": "优于大市",
          "tp": 145.8,
          "date": "2026-11-30"
         },
         {
          "fy": "2026",
          "np": -633.0,
          "eps": -70.1,
          "dps": NaN,
          "org": "大和",
          "rating": "买入",
          "tp": 130.0,
          "date": "2026-12-07"
         },
         {
          "fy": "2026",
          "np": -310.0,
          "eps": -33.0,
          "dps": NaN,
          "org": "中国国际金融",
          "rating": "跑赢行业",
          "tp": 130.0,
          "date": "2026-12-01"
         },
         {
          "fy": "2026",
          "np": -159.9,
          "eps": -17.0,
          "dps": NaN,
          "org": "德意志",
          "rating": "买入",
          "tp": 127.0,
          "date": "2026-08-28"
         },
         {
          "fy": "2026",
          "np": -558.0,
          "eps": -60.5,
          "dps": NaN,
          "org": "美银",
          "rating": "买入",
          "tp": 117.1,
          "date": "2026-12-01"
         },
         {
          "fy": "2026",
          "np": -595.0,
          "eps": -63.0,
          "dps": NaN,
          "org": "摩根大通",
          "rating": "增持",
          "tp": 112.0,
          "date": "2026-12-06"
         },
         {
          "fy": "2026",
          "np": -813.5,
          "eps": -86.0,
          "dps": NaN,
          "org": "招银国际证券",
          "rating": "买入",
          "tp": 108.6,
          "date": "2026-12-01"
         },
         {
          "fy": "2026",
          "np": -885.0,
          "eps": -98.0,
          "dps": NaN,
          "org": "盛博香港",
          "rating": "大市同步",
          "tp": 104.0,
          "date": "2026-10-08"
         },
         {
          "fy": "2026",
          "np": -497.0,
          "eps": -57.29,
          "dps": NaN,
          "org": "野村",
          "rating": "中性",
          "tp": 94.0,
          "date": "2026-11-15"
         },
         {
          "fy": "2027",
          "np": -535.88,
          "eps": -71.0,
          "dps": NaN,
          "org": "摩根士丹利",
          "rating": "--",
          "tp": NaN,
          "date": "2026-12-09"
         },
         {
          "fy": "2027",
          "np": 898.0,
          "eps": 99.0,
          "dps": NaN,
          "org": "交银国际",
          "rating": "--",
          "tp": NaN,
          "date": "2026-09-03"
         },
         {
          "fy": "2027",
          "np": 246.0,
          "eps": 26.7,
          "dps": 2.7,
          "org": "花旗",
          "rating": "--",
          "tp": NaN,
          "date": "2026-11-15"
         },
         {
          "fy": "2027",
          "np": 226.0,
          "eps": 24.0,
          "dps": NaN,
          "org": "汇丰",
          "rating": "--",
          "tp": NaN,
          "date": "2026-09-16"
         },
         {
          "fy": "2027",
          "np": 111.0,
          "eps": 12.0,
          "dps": NaN,
          "org": "海通",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-30"
         },
         {
          "fy": "2027",
          "np": 1087.0,
          "eps": 130.0,
          "dps": NaN,
          "org": "浦银国际证券",
          "rating": "--",
          "tp": NaN,
          "date": "2026-07-23"
         },
         {
          "fy": "2027",
          "np": 533.0,
          "eps": 58.0,
          "dps": NaN,
          "org": "瑞银",
          "rating": "--",
          "tp": NaN,
          "date": "2026-11-30"
         },
         {
          "fy": "2027",
          "np": 941.0,
          "eps": 100.0,
          "dps": NaN,
          "org": "中信里昂",
          "rating": "--",
          "tp": NaN,
          "date": "2026-11-30"
         }
        ],
        "valid": true
       },
       "n_assets": 5,
       "pipeline": [
        {
         "drug": "依沃西单抗(AK112)",
         "target": "PD-1/VEGF双抗",
         "indication": "NSCLC一线/多适应症",
         "stage": "上市+全球III期",
         "phase": "P3",
         "nct": "NCT06767514",
         "bd": "授权Summit，首付5亿美元/总额50亿美元",
         "verdict": "国产FIC出海标杆",
         "src": "康方公告/WCLC/柳叶刀",
         "conf": 100,
         "readout": "销售：2026年获批放量期(公司2025营收30.6亿港元) ｜ 预计读出：2027-05 NSCLC III期(CT.gov)"
        },
        {
         "drug": "卡度尼利单抗(AK104)",
         "target": "PD-1/CTLA-4双抗",
         "indication": "宫颈癌/胃癌等",
         "stage": "已上市+III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "全球首个双免疫检查点双抗",
         "src": "康方公告",
         "conf": 100,
         "readout": "销售：已上市销售(公司2025营收30.6亿港元) ｜ 读出：暂无公开时点(已上市+III期)"
        },
        {
         "drug": "AK101(IL-12/23单抗)",
         "target": "IL-12/23单抗",
         "indication": "银屑病/IBD",
         "stage": "已上市/III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "自免管线",
         "src": "康方公告/NMPA",
         "conf": 90,
         "readout": "销售：已上市，单品额未单独披露 ｜ 读出：暂无公开时点(已上市/III期)"
        },
        {
         "drug": "AK109(VEGFR2单抗)",
         "target": "VEGFR2",
         "indication": "胃癌/结直肠癌",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "抗血管生成管线",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "AK117(CD47单抗)",
         "target": "CD47单抗",
         "indication": "肿瘤",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "CD47赛道储备",
         "src": "康方公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(III期)"
        }
       ],
       "bull": "依沃西(PD-1/VEGF)头对头K药OS阳性，BIC潜力",
       "bear": "高估值+持续亏损；Keytruda降价竞争",
       "thesis": "全球首创PD-1/VEGF双抗依沃西头对头击败K药，HARMONi-3肺鳞癌PFS再阳性，是国产FIC出海标杆；但美国BLA因中国患者占比过高被拒，海外价值重估节奏延后。",
       "deep_assets": [
        {
         "name": "依沃西单抗(AK112, PD-1/VEGF双抗)",
         "tam": "K药2025全球销售316.8亿美元为天花板；PD-1-plus可及患者池对应海外峰值有望超100亿美元（高盛预测2041年530亿美元、Evaluate 2032年85亿美元）、国内峰值超100亿元人民币（东吴证券研判）。",
         "data": "HARMONi-2头对头K药一线PD-L1+ NSCLC：mOS 30.8 vs 22.6月（延长8.2月），HR=0.73，P=0.009，PFS翻倍；HARMONi-3肺鳞癌联合化疗vs K药+化疗：疾病进展/死亡风险降30%、mPFS延长4月，OS呈获益趋势；HARMONi-6 OS HR=0.66（vs 替雷利珠+化疗）。全球首个单药头对头击败K药。",
         "moat": "全球首个PD-1/VEGF双抗（FIC），四价双抗结构同时阻断免疫检查点与血管生成；已授权Summit（首付5亿美元、总额50亿美元、低双位数分成），阿斯利康20亿美元战略入股合作方；化合物专利保护期至2030s（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-H1",
         "type": "数据读出",
         "text": "HARMONi-3非鳞癌队列PFS读出"
        },
        {
         "date": "2027",
         "type": "监管节点",
         "text": "与FDA沟通依沃西BLA补充资料/重新递交"
        },
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        }
       ],
       "pe_label": "NM",
       "bd": [
        {
         "date": "2022-12-06",
         "partner": "Summit Therapeutics",
         "asset": "依沃西单抗AK112(PD-1/VEGF双抗)",
         "modality": "双抗",
         "upfront": 5.0,
         "total": 50.0,
         "region": "",
         "src": "公司公告2022",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2025",
         "partner": "Summit",
         "asset": "依沃西海外里程碑(注册/销售)",
         "modality": "双抗",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "临床进展触发里程碑"
        },
        {
         "date": "2024",
         "partner": "多个合作方",
         "asset": "卡度尼利/AK104海外权益",
         "modality": "双抗",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "探索海外合作"
        }
       ],
       "n_bd": 3
      },
      {
       "name": "康龙化成",
       "code": "SZ.300759",
       "market": "A",
       "sub": "CXO",
       "price": 43.88,
       "chg": -2.38,
       "pe": 45.565,
       "mcap": 806.2,
       "ccy": "CNY",
       "ev": 809.6,
       "netcash_yi": -3.4,
       "netcash_pct": -0.4,
       "cash_yi": 31.3,
       "debt_yi": 34.7,
       "cfo_yi": 19.1,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 20.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         1.409,
         1.809,
         2.275
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 65.0,
        "target_lo": 50.43,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 1.409,
          "pe": 31.1
         },
         {
          "year": 2027,
          "eps": 1.809,
          "pe": 24.3
         },
         {
          "year": 2028,
          "eps": 2.275,
          "pe": 19.3
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 3,
       "pipeline": [
        {
         "drug": "实验室服务(全流程研发)",
         "target": "药物发现",
         "indication": "全球客户研发外包",
         "stage": "商业化",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "一体化研发服务龙头",
         "src": "公司年报",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "CMC(小分子CDMO)",
         "target": "工艺开发生产",
         "indication": "临床到商业化生产",
         "stage": "商业化",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "CMC一体化能力",
         "src": "公司年报",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "临床研究服务",
         "target": "临床CRO",
         "indication": "临床试验",
         "stage": "商业化",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "临床CRO协同",
         "src": "公司年报",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        }
       ],
       "bull": "全流程CRDMO，实验室服务稳定增长",
       "bear": "毛利率低于药明；海外订单波动",
       "thesis": "康龙化成：CXO板块，营收增长稳健，PE 45.6×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY 20.9%，毛利率 13.88%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "持续",
         "partner": "全球药企",
         "asset": "全流程研发服务合作",
         "modality": "CRDMO",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": "平台型业务"
        },
        {
         "date": "持续",
         "partner": "合作药企",
         "asset": "CMC生产合作",
         "modality": "CDMO",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        },
        {
         "date": "持续",
         "partner": "合作药企",
         "asset": "临床研究服务合作",
         "modality": "CRO",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "新和成",
       "code": "SZ.002001",
       "market": "A",
       "sub": "原料药/制剂",
       "price": 25.48,
       "chg": 1.03,
       "pe": 10.71,
       "mcap": 783.11,
       "ccy": "CNY",
       "ev": 747.51,
       "netcash_yi": 35.6,
       "netcash_pct": 4.5,
       "cash_yi": 88.9,
       "debt_yi": 53.3,
       "cfo_yi": 52.3,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 22.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         2.569,
         2.758,
         3.067
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 38.92,
        "target_lo": 32.16,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 2.569,
          "pe": 9.9
         },
         {
          "year": 2027,
          "eps": 2.758,
          "pe": 9.2
         },
         {
          "year": 2028,
          "eps": 3.067,
          "pe": 8.3
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 3,
       "pipeline": [
        {
         "drug": "维生素A/E",
         "target": "营养品",
         "indication": "饲料/食品营养",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "全球维生素龙头",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "蛋氨酸",
         "target": "动物营养",
         "indication": "饲料添加剂",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "蛋氨酸国产化",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "香精香料/新材料",
         "target": "精细化工",
         "indication": "日化/医药中间体",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "多元化精细化工",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        }
       ],
       "bull": "维生素/香精香料，周期成长",
       "bear": "维生素价格周期波动",
       "thesis": "新和成：原料药/制剂板块，营收增长稳健，PE 10.7×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY 10.1%，毛利率 35.25%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "持续",
         "partner": "全球客户",
         "asset": "维生素/蛋氨酸销售合作",
         "modality": "原料药",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": "原料药以销售为主，无BD授权"
        },
        {
         "date": "持续",
         "partner": "合作方",
         "asset": "营养品技术合作",
         "modality": "营养品",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        },
        {
         "date": "持续",
         "partner": "全球客户",
         "asset": "香精香料/新材料销售合作",
         "modality": "精细化工",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "科伦药业",
       "code": "SZ.002422",
       "market": "A",
       "sub": "创新药/生物药",
       "price": 45.35,
       "chg": -2.12,
       "pe": 36.661,
       "mcap": 721.42,
       "ccy": "CNY",
       "ev": 671.82,
       "netcash_yi": 49.6,
       "netcash_pct": 6.9,
       "cash_yi": 70.3,
       "debt_yi": 20.7,
       "cfo_yi": 27.4,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 12.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         1.179,
         1.407,
         1.719
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 57.0,
        "target_lo": 51.1,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 1.179,
          "pe": 38.5
         },
         {
          "year": 2027,
          "eps": 1.407,
          "pe": 32.2
         },
         {
          "year": 2028,
          "eps": 1.719,
          "pe": 26.4
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 3,
       "pipeline": [
        {
         "drug": "创新药(科伦博泰并表ADC)",
         "target": "ADC平台",
         "indication": "肿瘤",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "见科伦博泰BD",
         "verdict": "创新药转型平台",
         "src": "公司年报",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "大输液产品",
         "target": "注射剂",
         "indication": "基础输液",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "全球大输液龙头",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "非输液制剂(抗生素等)",
         "target": "化学制剂",
         "indication": "抗感染等",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "制剂一体化",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        }
       ],
       "bull": "ADC+大输液+抗生素中间体多元",
       "bear": "集采与大输液价格压力",
       "thesis": "科伦药业：创新药/生物药板块，营收增长稳健，PE 36.7×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY 1.9%，毛利率 9.97%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "2022-2025",
         "partner": "默沙东(MSD)",
         "asset": "ADC平台授权(通过科伦博泰)",
         "modality": "ADC",
         "upfront": 1.75,
         "total": 100.0,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "控股科伦博泰，见其BD"
        },
        {
         "date": "2024",
         "partner": "合作方",
         "asset": "大输液/制剂海外",
         "modality": "注射剂",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2025",
         "partner": "合作方",
         "asset": "创新药海外合作",
         "modality": "肿瘤",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "海思科",
       "code": "SZ.002653",
       "market": "A",
       "sub": "创新药/化药",
       "price": 58.9,
       "chg": -0.1,
       "pe": 51.531,
       "mcap": 671.7,
       "ccy": "CNY",
       "ev": 654.9,
       "netcash_yi": 16.8,
       "netcash_pct": 2.5,
       "cash_yi": 25.8,
       "debt_yi": 9.0,
       "cfo_yi": 10.5,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 11.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         1.302,
         0.998,
         1.087
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 96.63,
        "target_lo": 74.68,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 1.302,
          "pe": 45.2
         },
         {
          "year": 2027,
          "eps": 0.998,
          "pe": 59.0
         },
         {
          "year": 2028,
          "eps": 1.087,
          "pe": 54.2
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 5,
       "pipeline": [
        {
         "drug": "HSK16149(加巴喷丁衍生物)",
         "target": "GABA受体调节剂",
         "indication": "糖尿病周围神经痛",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "镇痛重磅品种",
         "src": "公司公告/NMPA",
         "conf": 100,
         "readout": "销售：公司2026H1自主产品17.84亿元"
        },
        {
         "drug": "环泊酚(思舒宁)",
         "target": "GABA能麻醉药",
         "indication": "麻醉镇静",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "国产创新麻醉药",
         "src": "公司公告/NMPA",
         "conf": 100,
         "readout": "销售：公司2026H1自主产品17.84亿元"
        },
        {
         "drug": "HSK7653(DPP-4抑制剂)",
         "target": "DPP-4抑制剂",
         "indication": "2型糖尿病",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "代谢商业化品种",
         "src": "海思科公告/NMPA",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "HSK21542(κ阿片受体激动剂)",
         "target": "κOR激动剂",
         "indication": "术后镇痛/瘙痒",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "镇痛管线接力",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "HSK29116(BTK PROTAC)",
         "target": "BTK降解剂",
         "indication": "B细胞肿瘤",
         "stage": "I期",
         "phase": "P1",
         "nct": "",
         "bd": "—",
         "verdict": "蛋白降解前沿管线",
         "src": "海思科公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(I期)"
        }
       ],
       "bull": "创新药转型(环泊酚等)+BD预期",
       "bear": "仿制药集采；估值52×偏高",
       "thesis": "海思科：创新药/化药板块，营收增长稳健，PE 51.5×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY 44.3%，毛利率 28.68%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "2025",
         "partner": "合作方",
         "asset": "HSK系列海外权益",
         "modality": "小分子",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "创新药出海探索"
        },
        {
         "date": "2024",
         "partner": "多个合作方",
         "asset": "环泊酚海外注册",
         "modality": "麻醉药",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2023",
         "partner": "合作方",
         "asset": "HSK16149海外权益",
         "modality": "镇痛",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "上海医药",
       "code": "SH.601607",
       "market": "A",
       "sub": "医药商业",
       "price": 16.44,
       "chg": 0.92,
       "pe": 11.81,
       "mcap": 609.65,
       "ccy": "CNY",
       "ev": 766.65,
       "netcash_yi": -157.0,
       "netcash_pct": -25.7,
       "cash_yi": 324.0,
       "debt_yi": 480.9,
       "cfo_yi": 53.5,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 5.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         1.47,
         1.585,
         1.73
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 23.3,
        "target_lo": 21.0,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 1.47,
          "pe": 11.2
         },
         {
          "year": 2027,
          "eps": 1.585,
          "pe": 10.4
         },
         {
          "year": 2028,
          "eps": 1.73,
          "pe": 9.5
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 3,
       "pipeline": [
        {
         "drug": "医药商业(分销)",
         "target": "药品流通",
         "indication": "全国分销网络",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "国内医药商业龙头",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "工业制药(创新药平台)",
         "target": "化学/生物药",
         "indication": "多治疗领域",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "工商一体化",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "大健康/医疗器械",
         "target": "健康品",
         "indication": "消费医疗",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "业务补充",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        }
       ],
       "bull": "医药商业+工业双轮，低估值高股息",
       "bear": "商业毛利率低；创新转型慢",
       "thesis": "上海医药：医药商业板块，营收增长稳健，PE 11.8×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY 2.7%，毛利率 2.55%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "2025",
         "partner": "合作方",
         "asset": "创新药平台合作",
         "modality": "多领域",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "工商业一体化出海"
        },
        {
         "date": "2024",
         "partner": "多个MNC",
         "asset": "生物药/化药代理与合作",
         "modality": "多领域",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2023",
         "partner": "合作方",
         "asset": "中药国际化",
         "modality": "中药",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "复星医药",
       "code": "SH.600196",
       "market": "A",
       "sub": "创新药/生物药",
       "price": 21.41,
       "chg": 0.71,
       "pe": 16.268,
       "mcap": 571.74,
       "ccy": "CNY",
       "ev": 748.14,
       "netcash_yi": -176.4,
       "netcash_pct": -30.9,
       "cash_yi": 133.0,
       "debt_yi": 309.4,
       "cfo_yi": 34.3,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 7.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         1.395,
         1.633,
         1.852
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 44.0,
        "target_lo": 44.0,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 1.395,
          "pe": 15.3
         },
         {
          "year": 2027,
          "eps": 1.633,
          "pe": 13.1
         },
         {
          "year": 2028,
          "eps": 1.852,
          "pe": 11.6
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 5,
       "pipeline": [
        {
         "drug": "欧捷能(奥吡卡朋胶囊)",
         "target": "COMT抑制剂",
         "indication": "帕金森病",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "NMPA批准（新闻页2026-12-10）",
         "verdict": "神经领域新品",
         "src": "NMPA/复星公告2026-12",
         "conf": 100,
         "readout": "销售：2026-12 NMPA批准上市(新品)"
        },
        {
         "drug": "斯鲁利单抗(汉斯状)",
         "target": "PD-1单抗",
         "indication": "肺癌等",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "复宏汉霖PD-1",
         "src": "复星公告/NMPA",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "制药业务(创新+仿制)",
         "target": "多领域",
         "indication": "肿瘤/心血管等",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026H1制药收入147.86亿元",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "医疗健康服务",
         "target": "医疗服务",
         "indication": "医院/诊疗",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026H1收入37.4亿元",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "医疗器械与医学诊断",
         "target": "器械/诊断",
         "indication": "诊断设备",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026H1收入18.6亿元",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        }
       ],
       "bull": "制药+器械+服务综合平台，估值低",
       "bear": "资产复杂、分部估值折价；创新兑现慢",
       "thesis": "复星医药：创新药/生物药板块，营收增长稳健，PE 16.3×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY 1.4%，毛利率 12.89%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "2025",
         "partner": "多个MNC",
         "asset": "生物类似药海外权益",
         "modality": "生物类似药",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "国际化授权"
        },
        {
         "date": "2024",
         "partner": "合作方",
         "asset": "HLX系列单抗海外权益",
         "modality": "单抗",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2023",
         "partner": "合作方",
         "asset": "小分子创新药License-in/out",
         "modality": "小分子",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "双向授权"
        }
       ],
       "n_bd": 3
      },
      {
       "name": "荣昌生物",
       "code": "SH.688331",
       "market": "A",
       "sub": "创新药/生物药",
       "price": 99.3,
       "chg": -1.08,
       "pe": 8.581,
       "mcap": 560.7,
       "ccy": "CNY",
       "ev": 552.7,
       "netcash_yi": 8.0,
       "netcash_pct": 1.4,
       "cash_yi": 9.7,
       "debt_yi": 1.8,
       "cfo_yi": 40.8,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 13.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         7.82,
         1.212,
         2.078
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 161.61,
        "target_lo": 148.0,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 7.82,
          "pe": 12.7
         },
         {
          "year": 2027,
          "eps": 1.212,
          "pe": 81.9
         },
         {
          "year": 2028,
          "eps": 2.078,
          "pe": 47.8
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 5,
       "pipeline": [
        {
         "drug": "维迪西妥单抗(爱地希)",
         "target": "HER2 ADC",
         "indication": "胃癌/尿路上皮癌",
         "stage": "已上市+多项III期",
         "phase": "P3",
         "nct": "NCT07093866",
         "bd": "授权Seagen/辉瑞，首付2亿美元",
         "verdict": "国产ADC出海先驱",
         "src": "荣昌公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：公司2026H1销售商品13.47亿元(含维迪西妥+泰它西普) ｜ 读出：暂无公开时点(已上市+多项III期)"
        },
        {
         "drug": "泰它西普(泰爱)",
         "target": "BLyS/APRIL双靶点",
         "indication": "SLE/类风湿等自免",
         "stage": "已上市+III期",
         "phase": "P3",
         "nct": "NCT07355257",
         "bd": "—",
         "verdict": "全球首个双靶点自免生物药",
         "src": "荣昌公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：公司2026H1销售商品13.47亿元(含维迪西妥+泰它西普) ｜ 读出：暂无公开时点(已上市+III期)"
        },
        {
         "drug": "RC148",
         "target": "PD-1/VEGF双抗",
         "indication": "实体瘤",
         "stage": "I/II期",
         "phase": "P2",
         "nct": "NCT06856418",
         "bd": "纳入Vor Bio许可协议，首付5600万美元（2026-11）",
         "verdict": "BD驱动新资产",
         "src": "荣昌公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "预计读出：2027-05-12 结直肠癌 III期(CT.gov)"
        },
        {
         "drug": "RC88(MSLN ADC)",
         "target": "MSLN ADC",
         "indication": "卵巢癌/肺癌",
         "stage": "I/II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "ADC平台延伸",
         "src": "荣昌公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(I/II期)"
        },
        {
         "drug": "RC108(c-Met ADC)",
         "target": "c-Met ADC",
         "indication": "实体瘤",
         "stage": "I/II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "ADC平台延伸",
         "src": "荣昌公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(I/II期)"
        }
       ],
       "bull": "维迪西妥单抗(ADC)商业化+RC148艾伯维56亿授权",
       "bear": "持续亏损；PE失真(授权收入)",
       "thesis": "维迪西妥单抗(ADC)商业化+RC148(PD-1/VEGF双抗)授权艾伯维56亿美元，自免BAFF/APRIL双靶点RC298纳入Vor Bio协议，管线出海密集兑现。",
       "deep_assets": [
        {
         "name": "维迪西妥单抗(爱地希, HER2 ADC)",
         "tam": "HER2 ADC胃癌/乳腺癌市场百亿元级（研判）。",
         "data": "差异化HER2 ADC，已在中国获批胃癌/尿路上皮癌适应症。",
         "moat": "国产首个HER2 ADC，差异化载荷设计；RC148授权艾伯维（首付6.5亿美元、总额56亿美元）验证平台。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2026-12-30",
         "type": "数据读出",
         "text": "维迪西妥单抗关键临床读出(NCT05837806)"
        },
        {
         "date": "2027",
         "type": "监管节点",
         "text": "RC148海外IND/临床推进"
        },
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "2026-01-12",
         "partner": "艾伯维(AbbVie)",
         "asset": "RC148等",
         "modality": "双抗",
         "upfront": 6.5,
         "total": 56.0,
         "region": "",
         "src": "公司公告2026-01",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2021",
         "partner": "Seagen/Pfizer",
         "asset": "维迪西妥单抗(HER2 ADC)海外权益",
         "modality": "ADC",
         "upfront": 2.0,
         "total": 26.0,
         "region": "",
         "src": "公司公告2021",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2026-11-13",
         "partner": "Vor Bio",
         "asset": "RC298等许可协议",
         "modality": "肿瘤",
         "upfront": 0.56,
         "total": null,
         "region": "",
         "src": "公司公告2026-11",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "凯莱英",
       "code": "SZ.002821",
       "market": "A",
       "sub": "CXO",
       "price": 141.0,
       "chg": -2.18,
       "pe": 43.079,
       "mcap": 510.35,
       "ccy": "CNY",
       "ev": 472.55,
       "netcash_yi": 37.8,
       "netcash_pct": 7.4,
       "cash_yi": 41.8,
       "debt_yi": 4.0,
       "cfo_yi": 6.1,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 26.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         3.771,
         4.969,
         6.363
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 233.11,
        "target_lo": 190.64,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 3.771,
          "pe": 37.4
         },
         {
          "year": 2027,
          "eps": 4.969,
          "pe": 28.4
         },
         {
          "year": 2028,
          "eps": 6.363,
          "pe": 22.2
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 3,
       "pipeline": [
        {
         "drug": "小分子CDMO",
         "target": "小分子工艺生产",
         "indication": "全球药企外包",
         "stage": "商业化",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "小分子CDMO龙头",
         "src": "公司年报",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "新兴业务(ADC/多肽/寡核苷酸CDMO)",
         "target": "大分子/多肽CDMO",
         "indication": "新分子类型外包",
         "stage": "商业化",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "新分子CDMO放量",
         "src": "公司年报",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "临床研究服务",
         "target": "临床CRO",
         "indication": "临床试验",
         "stage": "商业化",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "CRO协同",
         "src": "公司年报",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        }
       ],
       "bull": "小分子CDMO龙头，多肽/寡核苷酸新产能",
       "bear": "大订单退潮后的产能利用率；增速放缓",
       "thesis": "凯莱英：CXO板块，营收增长稳健，PE 43.1×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY 24.0%，毛利率 20.19%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "持续",
         "partner": "全球药企(辉瑞等)",
         "asset": "小分子CDMO订单合作",
         "modality": "CDMO",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": "订单驱动，非BD授权"
        },
        {
         "date": "持续",
         "partner": "合作药企",
         "asset": "新兴业务CDMO合作",
         "modality": "多肽/ADC",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        },
        {
         "date": "持续",
         "partner": "合作药企",
         "asset": "临床研究服务合作",
         "modality": "CRO",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "华润三九",
       "code": "SZ.000999",
       "market": "A",
       "sub": "中药",
       "price": 27.0,
       "chg": 0.71,
       "pe": 13.931,
       "mcap": 449.34,
       "ccy": "CNY",
       "ev": 453.54,
       "netcash_yi": -4.2,
       "netcash_pct": -0.9,
       "cash_yi": 31.9,
       "debt_yi": 36.1,
       "cfo_yi": 23.0,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 11.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         2.029,
         2.278,
         2.513
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 37.2,
        "target_lo": 31.0,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 2.029,
          "pe": 13.3
         },
         {
          "year": 2027,
          "eps": 2.278,
          "pe": 11.9
         },
         {
          "year": 2028,
          "eps": 2.513,
          "pe": 10.7
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 3,
       "pipeline": [
        {
         "drug": "999感冒灵等CHC产品",
         "target": "中成药OTC",
         "indication": "感冒/呼吸",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "CHC健康消费品龙头",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "处方药(中药注射剂/口服)",
         "target": "中成药处方",
         "indication": "心脑血管等",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "处方药业务",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "昆药集团(三七系列)",
         "target": "三七制剂",
         "indication": "心脑血管",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "三七产业链整合",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        }
       ],
       "bull": "OTC品牌+处方药，稳健现金流",
       "bear": "中药配方颗粒集采；增长弹性有限",
       "thesis": "华润三九：中药板块，营收承压，PE 13.9×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY -10.9%，毛利率 10.35%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "持续",
         "partner": "海外经销商",
         "asset": "CHC产品海外销售",
         "modality": "OTC",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": "中药OTC出海有限"
        },
        {
         "date": "持续",
         "partner": "合作方",
         "asset": "三七产品合作",
         "modality": "中药",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        },
        {
         "date": "持续",
         "partner": "合作方",
         "asset": "处方药业务合作",
         "modality": "中成药",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "华东医药",
       "code": "SZ.000963",
       "market": "A",
       "sub": "创新药/生物药",
       "price": 24.52,
       "chg": -0.89,
       "pe": 12.503,
       "mcap": 430.02,
       "ccy": "CNY",
       "ev": 407.82,
       "netcash_yi": 22.2,
       "netcash_pct": 5.2,
       "cash_yi": 41.1,
       "debt_yi": 19.0,
       "cfo_yi": 18.6,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 11.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         2.021,
         2.044,
         2.366
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 56.4,
        "target_lo": 30.9,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 2.021,
          "pe": 12.1
         },
         {
          "year": 2027,
          "eps": 2.044,
          "pe": 12.0
         },
         {
          "year": 2028,
          "eps": 2.366,
          "pe": 10.4
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 5,
       "pipeline": [
        {
         "drug": "利拉鲁肽(利鲁平)",
         "target": "GLP-1受体激动剂",
         "indication": "2型糖尿病/减重",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "GLP-1商业化品种",
         "src": "华东医药公告/NMPA",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "创新产品(利拉鲁肽减重/ADC)",
         "target": "GLP-1/ADC",
         "indication": "减重/肿瘤",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "创新转型管线",
         "src": "公司公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "医美板块(少女针/热玛吉等)",
         "target": "医美产品",
         "indication": "面部填充/抗衰",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026前三季医美收入9.06亿元",
         "src": "公司年报2026三季报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "内分泌(阿卡波糖/利拉鲁肽)",
         "target": "降糖药",
         "indication": "糖尿病",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "内分泌传统优势",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "医药商业",
         "target": "药品流通",
         "indication": "分销",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026前三季收入215.95亿元",
         "src": "公司年报2026三季报",
         "conf": 100,
         "readout": "—"
        }
       ],
       "bull": "医美+工业+商业，利拉鲁肽/司美格鲁肽布局",
       "bear": "医美增速放缓；集采影响",
       "thesis": "华东医药：创新药/生物药板块，营收承压，PE 12.5×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY -0.3%，毛利率 9.59%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "2024",
         "partner": "合作方",
         "asset": "利拉鲁肽减重海外权益",
         "modality": "GLP-1",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "减重品种出海探索"
        },
        {
         "date": "2025",
         "partner": "多个合作方",
         "asset": "ADC/医美产品海外",
         "modality": "ADC/医美",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2023",
         "partner": "合作方",
         "asset": "内分泌品种国际注册",
         "modality": "降糖药",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "诺诚健华",
       "code": "SH.688428",
       "market": "A",
       "sub": "创新药/生物药",
       "price": 23.73,
       "chg": -2.67,
       "pe": 30.818,
       "mcap": 419.95,
       "ccy": "CNY",
       "ev": 376.55,
       "netcash_yi": 43.4,
       "netcash_pct": 10.3,
       "cash_yi": 58.6,
       "debt_yi": 15.1,
       "cfo_yi": 2.2,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 11.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         0.214,
         0.2,
         0.331
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 36.73,
        "target_lo": 30.0,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 0.214,
          "pe": 110.9
         },
         {
          "year": 2027,
          "eps": 0.2,
          "pe": 118.6
         },
         {
          "year": 2028,
          "eps": 0.331,
          "pe": 71.7
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 4,
       "pipeline": [
        {
         "drug": "奥布替尼(宜诺凯)",
         "target": "BTK抑制剂",
         "indication": "CLL/MCL/自免",
         "stage": "已上市+自免III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "BTK抑制剂+自免拓展",
         "src": "公司公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：公司2026H1药品销售9.18亿元(含奥布替尼) ｜ 读出：暂无公开时点(已上市+自免III期)"
        },
        {
         "drug": "ICP-332(TYK2抑制剂)",
         "target": "TYK2 JH1抑制剂",
         "indication": "特应性皮炎/银屑病",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "自免管线重磅",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "ICP-488(TYK2 JH2抑制剂)",
         "target": "TYK2变构抑制剂",
         "indication": "银屑病",
         "stage": "II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "自免双TYK2布局",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(II期)"
        },
        {
         "drug": "ICP-723(BTK降解剂)",
         "target": "BTK Degrader",
         "indication": "B细胞肿瘤",
         "stage": "I/II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "下一代BTK",
         "src": "诺诚健华公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(I/II期)"
        }
       ],
       "bull": "奥布替尼BTK出海(Zenas 20亿美元)，自免拓展",
       "bear": "BTK赛道竞争；尚未稳定盈利",
       "thesis": "奥布替尼BTK出海(Zenas 超20亿美元)+自免拓展，11月zurletrectinib(ICP-723)获NMPA批准用于NTRK融合实体瘤，是商业化与出海双兑现的Biotech。",
       "deep_assets": [
        {
         "name": "奥布替尼(宜诺凯, BTK)",
         "tam": "BTK全球市场136亿美元（2025），自免适应症打开第二增长曲线（研判）。",
         "data": "高选择性BTK抑制剂，CLL/SLL适应症获批，MS/ITP等自免临床推进。",
         "moat": "新一代BTK，安全性差异化；授权Zenas（首付+里程碑超20亿美元）验证出海价值。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2026-12-01",
         "type": "数据读出",
         "text": "奥布替尼 · A Prospective, Single-Center Study Eva"
        },
        {
         "date": "2026-12-01",
         "type": "数据读出",
         "text": "奥布替尼 · CR-CHOP+X in Previously Untreated DEL"
        },
        {
         "date": "2027",
         "type": "数据读出",
         "text": "奥布替尼自免适应症关键数据"
        },
        {
         "date": "2027-03-01",
         "type": "数据读出",
         "text": "奥布替尼 · Orelabrutinib in the Treatment of Rela"
        }
       ],
       "bd": [
        {
         "date": "2025-10-08",
         "partner": "Zenas BioPharma",
         "asset": "奥布替尼海外权益(部分)",
         "modality": "BTK",
         "upfront": 1.0,
         "total": 20.0,
         "region": "",
         "src": "公司公告2025-10",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2024",
         "partner": "多个合作方",
         "asset": "ICP系列海外权益",
         "modality": "小分子",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "自免管线出海探索"
        },
        {
         "date": "2023",
         "partner": "InnoCare海外伙伴",
         "asset": "奥布替尼多适应症授权",
         "modality": "BTK",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "里程碑待兑现"
        }
       ],
       "n_bd": 3
      },
      {
       "name": "晶泰控股",
       "code": "HK.02228",
       "market": "HK",
       "sub": "AI制药",
       "price": 4.73,
       "chg": -3.67,
       "pe": null,
       "mcap": 203.23,
       "ccy": "CNY",
       "ev": 177.93,
       "netcash_yi": 25.3,
       "netcash_pct": 6.1,
       "cash_yi": 26.2,
       "debt_yi": 0.9,
       "cfo_yi": null,
       "runway": 6.6,
       "runway_note": "港股：按每股经营现金流年化估算",
       "fin_src": "东方财富港股资产负债表(RPT_HKF10_FN_BALANCE)",
       "consensus": {
        "source": "东方财富港股券商预测(stock_hk_profit_forecast_et)",
        "org_n": 2,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         -3.5,
         1.0,
         2.0
        ],
        "unit": "每股盈利(本币) / 纯利(百万本币)",
        "granularity": "券商逐笔预测聚合(中位)",
        "target_hi": 10.0,
        "target_lo": 8.0,
        "target_med": NaN,
        "ratings": {
         "增持": 1,
         "持有": 1,
         "--": 2
        },
        "latest": "2026-07-23",
        "n_recs": 4,
        "forward_pe": [],
        "detail": [
         {
          "fy": "2026",
          "np": -40.0,
          "eps": -4.0,
          "dps": NaN,
          "org": "摩根大通",
          "rating": "增持",
          "tp": 10.0,
          "date": "2026-07-23"
         },
         {
          "fy": "2026",
          "np": -145.0,
          "eps": -3.0,
          "dps": NaN,
          "org": "汇丰",
          "rating": "持有",
          "tp": 8.0,
          "date": "2026-07-22"
         },
         {
          "fy": "2027",
          "np": 45.0,
          "eps": 1.0,
          "dps": NaN,
          "org": "摩根大通",
          "rating": "--",
          "tp": NaN,
          "date": "2026-07-23"
         },
         {
          "fy": "2028",
          "np": 242.0,
          "eps": 2.0,
          "dps": NaN,
          "org": "摩根大通",
          "rating": "--",
          "tp": NaN,
          "date": "2026-07-23"
         }
        ],
        "valid": false
       },
       "n_assets": 3,
       "pipeline": [
        {
         "drug": "首创药管线(超5款)",
         "target": "AI发现管线",
         "indication": "肿瘤/自免等",
         "stage": "临床前后",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "平台孵化管线期权价值",
         "src": "公司年报",
         "conf": 100,
         "readout": "读出：暂无公开时点(临床前后)"
        },
        {
         "drug": "DoveTree管线合作",
         "target": "AI制药平台",
         "indication": "多靶点小分子",
         "stage": "平台合作",
         "phase": "",
         "nct": "",
         "bd": "授权DoveTree，首付5100万美元/总额59.9亿美元",
         "verdict": "AI制药平台商业化标杆",
         "src": "公司公告2025-08",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "AI for Science(材料/多肽)",
         "target": "AI for Science",
         "indication": "材料/多肽/化工",
         "stage": "业务线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "第二增长曲线",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        }
       ],
       "bull": "AI+机器人药物发现平台，DoveTree近60亿美元合作",
       "bear": "尚无盈利；AI制药商业化验证期",
       "thesis": "晶泰控股：AI制药板块，营收增长稳健。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY 201.2%，毛利率 —%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "2025-08-05",
         "partner": "DoveTree Medicines",
         "asset": "AI制药多靶点管线合作",
         "modality": "AI平台",
         "upfront": 0.51,
         "total": 59.9,
         "region": "",
         "src": "公司公告2025-08",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2025",
         "partner": "默克/强生等",
         "asset": "AI for Science平台合作",
         "modality": "AI平台",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "平台合作"
        },
        {
         "date": "2024",
         "partner": "多个药企",
         "asset": "AI药物发现服务",
         "modality": "AI平台",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "服务平台"
        }
       ],
       "n_bd": 3
      },
      {
       "name": "三生制药",
       "code": "HK.01530",
       "market": "HK",
       "sub": "创新药/生物药",
       "price": 14.55,
       "chg": -3.45,
       "pe": 3.842,
       "mcap": 365.83,
       "ccy": "HKD",
       "ev": 298.43,
       "netcash_yi": 67.4,
       "netcash_pct": 18.4,
       "cash_yi": 67.9,
       "debt_yi": 0.5,
       "cfo_yi": null,
       "runway": null,
       "runway_note": "经营现金流为正",
       "fin_src": "东方财富港股资产负债表(RPT_HKF10_FN_BALANCE)",
       "consensus": {
        "source": "东方财富港股券商预测(stock_hk_profit_forecast_et)",
        "org_n": 10,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         89.5,
         95.3,
         104.1
        ],
        "unit": "每股盈利(本币) / 纯利(百万本币)",
        "granularity": "券商逐笔预测聚合(中位)",
        "target_hi": 34.78,
        "target_lo": 23.0,
        "target_med": 30.4,
        "ratings": {
         "买入": 8,
         "增持": 1,
         "优于大市": 1
        },
        "latest": "2026-11-11",
        "n_recs": 30,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 0.895,
          "pe": 16.3
         },
         {
          "year": 2027,
          "eps": 0.953,
          "pe": 15.3
         },
         {
          "year": 2028,
          "eps": 1.041,
          "pe": 14.0
         }
        ],
        "detail": [
         {
          "fy": "2026",
          "np": 2070.0,
          "eps": 82.0,
          "dps": 23.16,
          "org": "招银国际证券",
          "rating": "买入",
          "tp": 34.78,
          "date": "2026-08-24"
         },
         {
          "fy": "2026",
          "np": 2161.0,
          "eps": 85.2,
          "dps": 20.0,
          "org": "花旗",
          "rating": "买入",
          "tp": 34.4,
          "date": "2026-08-23"
         },
         {
          "fy": "2026",
          "np": 2417.0,
          "eps": 99.7,
          "dps": 32.1,
          "org": "中银国际",
          "rating": "买入",
          "tp": 33.3,
          "date": "2026-08-03"
         },
         {
          "fy": "2026",
          "np": 3094.0,
          "eps": 122.0,
          "dps": NaN,
          "org": "摩根士丹利",
          "rating": "增持",
          "tp": 30.5,
          "date": "2026-10-26"
         },
         {
          "fy": "2026",
          "np": 2270.0,
          "eps": 89.5,
          "dps": 20.8,
          "org": "中信里昂",
          "rating": "优于大市",
          "tp": 30.4,
          "date": "2026-08-29"
         },
         {
          "fy": "2026",
          "np": 2225.0,
          "eps": 88.0,
          "dps": NaN,
          "org": "申万宏源",
          "rating": "买入",
          "tp": 30.4,
          "date": "2026-09-17"
         },
         {
          "fy": "2026",
          "np": 2603.0,
          "eps": 105.6,
          "dps": NaN,
          "org": "交银国际",
          "rating": "买入",
          "tp": 30.3,
          "date": "2026-08-24"
         },
         {
          "fy": "2026",
          "np": 2380.0,
          "eps": 94.0,
          "dps": NaN,
          "org": "中信证券",
          "rating": "买入",
          "tp": 30.0,
          "date": "2026-11-11"
         },
         {
          "fy": "2026",
          "np": 2324.0,
          "eps": 53.0,
          "dps": NaN,
          "org": "瑞银",
          "rating": "买入",
          "tp": 26.4,
          "date": "2026-10-28"
         },
         {
          "fy": "2026",
          "np": 2263.0,
          "eps": 89.5,
          "dps": 20.6,
          "org": "美银",
          "rating": "买入",
          "tp": 23.0,
          "date": "2026-07-23"
         },
         {
          "fy": "2027",
          "np": 1612.0,
          "eps": 64.0,
          "dps": 23.16,
          "org": "招银国际证券",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-24"
         },
         {
          "fy": "2027",
          "np": 2443.0,
          "eps": 96.2,
          "dps": 20.0,
          "org": "花旗",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-23"
         },
         {
          "fy": "2027",
          "np": 2289.0,
          "eps": 94.4,
          "dps": 30.4,
          "org": "中银国际",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-03"
         },
         {
          "fy": "2027",
          "np": 3032.0,
          "eps": 119.0,
          "dps": NaN,
          "org": "摩根士丹利",
          "rating": "--",
          "tp": NaN,
          "date": "2026-10-26"
         },
         {
          "fy": "2027",
          "np": 2381.0,
          "eps": 94.0,
          "dps": NaN,
          "org": "申万宏源",
          "rating": "--",
          "tp": NaN,
          "date": "2026-09-17"
         },
         {
          "fy": "2027",
          "np": 3243.0,
          "eps": 117.0,
          "dps": 29.1,
          "org": "中信里昂",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-29"
         },
         {
          "fy": "2027",
          "np": 2838.0,
          "eps": 115.1,
          "dps": NaN,
          "org": "交银国际",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-24"
         },
         {
          "fy": "2027",
          "np": 2678.0,
          "eps": 105.0,
          "dps": NaN,
          "org": "中信证券",
          "rating": "--",
          "tp": NaN,
          "date": "2026-11-11"
         },
         {
          "fy": "2027",
          "np": 1979.0,
          "eps": 57.0,
          "dps": NaN,
          "org": "瑞银",
          "rating": "--",
          "tp": NaN,
          "date": "2026-10-28"
         },
         {
          "fy": "2027",
          "np": 1374.0,
          "eps": 54.3,
          "dps": 20.6,
          "org": "美银",
          "rating": "--",
          "tp": NaN,
          "date": "2026-07-23"
         },
         {
          "fy": "2028",
          "np": 1800.0,
          "eps": 71.0,
          "dps": 24.7,
          "org": "招银国际证券",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-24"
         },
         {
          "fy": "2028",
          "np": 2669.0,
          "eps": 105.2,
          "dps": 20.0,
          "org": "花旗",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-23"
         },
         {
          "fy": "2028",
          "np": 2463.0,
          "eps": 101.6,
          "dps": 32.7,
          "org": "中银国际",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-03"
         },
         {
          "fy": "2028",
          "np": 3261.0,
          "eps": 128.0,
          "dps": NaN,
          "org": "摩根士丹利",
          "rating": "--",
          "tp": NaN,
          "date": "2026-10-26"
         }
        ],
        "valid": true
       },
       "n_assets": 4,
       "pipeline": [
        {
         "drug": "益比奥/特比澳(促红素/TPO)",
         "target": "EPO/TPO",
         "indication": "贫血/血小板减少",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "血液领域现金牛",
         "src": "公司年报",
         "conf": 100,
         "readout": "销售：血液领域成熟品种(公司2025营收177亿港元)"
        },
        {
         "drug": "赛普汀(HER2单抗)等",
         "target": "HER2单抗",
         "indication": "乳腺癌",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "肿瘤商业化品种",
         "src": "公司年报",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "益赛普(依那西普)",
         "target": "TNF-α受体融合蛋白",
         "indication": "类风湿/强直",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "自免成熟品种",
         "src": "三生年报",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "SSGJ-707(PD-1/VEGF双抗)",
         "target": "PD-1/VEGF双抗",
         "indication": "NSCLC等",
         "stage": "III期(全球多中心)",
         "phase": "P3",
         "nct": "NCT06867262",
         "bd": "授权辉瑞，首付12.5亿美元/总额60.5亿美元",
         "verdict": "BD价值已兑现",
         "src": "公司公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "预计读出：2026-02-01 晚期NSCLC III期(CT.gov)"
        }
       ],
       "bull": "特比澳/益比奥生物药+PD-1/VEGF授权辉瑞",
       "bear": "PE失真(授权收入)；集采与医保降价",
       "thesis": "特比澳/益比奥生物药现金牛+PD-1/VEGF双抗SSGJ-707授权辉瑞（首付12.5亿美元），是传统生物药转型创新出海的代表。",
       "deep_assets": [
        {
         "name": "SSGJ-707(PD-1/VEGF双抗)",
         "tam": "PD-1-plus市场天花板高，辉瑞以12.5亿美元首付、总额最高60亿美元绑定（含股权与选择权）。",
         "data": "II期临床显示差异化疗效，辉瑞全球开发推进中（公司公告）。",
         "moat": "差异化PD-1/VEGF双抗分子设计；辉瑞合作背书，首付规模创新高。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027",
         "type": "监管节点",
         "text": "SSGJ-707潜在BTD/注册临床"
        },
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        }
       ],
       "bd": [
        {
         "date": "2025-05-20",
         "partner": "辉瑞",
         "asset": "SSGJ-707(PD-1/VEGF双抗)",
         "modality": "双抗",
         "upfront": 12.5,
         "total": 60.5,
         "region": "",
         "src": "公司公告2025-05",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2026",
         "partner": "辉瑞",
         "asset": "SSGJ-707海外临床里程碑",
         "modality": "双抗",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "全球III期推进"
        },
        {
         "date": "2024",
         "partner": "多个合作方",
         "asset": "特比澳/益比奥海外权益",
         "modality": "生物药",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "成熟品种出海"
        }
       ],
       "n_bd": 3
      },
      {
       "name": "泰格医药",
       "code": "SZ.300347",
       "market": "A",
       "sub": "CXO",
       "price": 40.68,
       "chg": -2.56,
       "pe": -86.004,
       "mcap": 347.87,
       "ccy": "CNY",
       "ev": 344.77,
       "netcash_yi": 3.1,
       "netcash_pct": 0.9,
       "cash_yi": 21.0,
       "debt_yi": 17.9,
       "cfo_yi": 7.7,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": "东方财富一致预期(RPT_WEB_RESPREDICT)",
        "org_n": 11.0,
        "years": [
         2026,
         2027,
         2028
        ],
        "eps": [
         0.411,
         1.436,
         1.944
        ],
        "unit": "元/股",
        "granularity": "年度EPS一致预期",
        "target_hi": 75.0,
        "target_lo": 68.0,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [
         {
          "year": 2026,
          "eps": 0.411,
          "pe": 99.0
         },
         {
          "year": 2027,
          "eps": 1.436,
          "pe": 28.3
         },
         {
          "year": 2028,
          "eps": 1.944,
          "pe": 20.9
         }
        ],
        "detail": null,
        "valid": true
       },
       "n_assets": 3,
       "pipeline": [
        {
         "drug": "临床试验技术服务",
         "target": "临床CRO",
         "indication": "全球临床试验",
         "stage": "业务线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "国内临床CRO龙头",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "临床试验相关服务及实验室",
         "target": "SMO/中心实验室",
         "indication": "临床试验配套",
         "stage": "业务线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "一站式临床服务",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "数智化/真实世界研究",
         "target": "RWS/AI",
         "indication": "真实世界证据",
         "stage": "业务线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "数据驱动服务",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        }
       ],
       "bull": "临床CRO龙头，海外订单恢复",
       "bear": "人民币汇率与订单价格竞争；PE失真",
       "thesis": "泰格医药：CXO板块，营收增长稳健，PE -86.0×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY 17.4%，毛利率 4.32%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "pe_label": "NM",
       "bd": [
        {
         "date": "持续",
         "partner": "全球药企",
         "asset": "临床试验技术服务合作",
         "modality": "CRO",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": "服务型业务"
        },
        {
         "date": "持续",
         "partner": "合作方",
         "asset": "数智化临床研究合作",
         "modality": "RWS",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        },
        {
         "date": "持续",
         "partner": "合作方",
         "asset": "临床试验实验室服务合作",
         "modality": "中心实验室",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "智飞生物",
       "code": "SZ.300122",
       "market": "A",
       "sub": "疫苗",
       "price": 13.74,
       "chg": -4.98,
       "pe": -2.336,
       "mcap": 328.91,
       "ccy": "CNY",
       "ev": 370.51,
       "netcash_yi": -41.6,
       "netcash_pct": -12.7,
       "cash_yi": 23.2,
       "debt_yi": 64.8,
       "cfo_yi": 39.2,
       "runway": null,
       "runway_note": "经营现金流转正/为正，短期无融资压力",
       "fin_src": "东方财富资产负债表(RPT_F10_FINANCE_GBALANCE)",
       "consensus": {
        "source": null,
        "org_n": null,
        "years": null,
        "eps": null,
        "unit": null,
        "granularity": null,
        "target_hi": null,
        "target_lo": null,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [],
        "detail": null,
        "valid": false
       },
       "n_assets": 5,
       "pipeline": [
        {
         "drug": "微卡(结核疫苗)/预防用微卡",
         "target": "结核疫苗",
         "indication": "结核病预防",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "结核防治管线",
         "src": "公司公告/NMPA",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "四价流感病毒裂解疫苗",
         "target": "流感疫苗",
         "indication": "流感预防",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "自主疫苗品种",
         "src": "智飞年报",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "15价肺炎球菌结合疫苗",
         "target": "肺炎球菌疫苗",
         "indication": "肺炎球菌病预防",
         "stage": "已上市/III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "自主疫苗大品种",
         "src": "智飞公告/NMPA",
         "conf": 90,
         "readout": "销售：已上市，单品额未单独披露 ｜ 读出：暂无公开时点(已上市/III期)"
        },
        {
         "drug": "代理产品(HPV/四价九价)",
         "target": "HPV疫苗代理",
         "indication": "宫颈癌预防",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026H1代理产品收入35.95亿元，默沙东代理",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "自主产品(ACYW135多糖疫苗等)",
         "target": "疫苗自产",
         "indication": "流脑/肺炎等",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026H1自主产品3.82亿元",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        }
       ],
       "bull": "HPV疫苗+代理默沙东，独联体市场",
       "bear": "HPV需求见顶；代理协议续约风险，缺一致预期覆盖",
       "thesis": "智飞生物：疫苗板块，营收承压，PE -2.3×。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY -7.4%，毛利率 4.37%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "pe_label": "NM",
       "bd": [
        {
         "date": "持续",
         "partner": "默沙东(MSD)",
         "asset": "HPV疫苗中国独家代理",
         "modality": "疫苗代理",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报2026中报",
         "conf": 100,
         "note": "2026H1代理收入35.95亿元"
        },
        {
         "date": "持续",
         "partner": "合作方",
         "asset": "自主疫苗海外注册",
         "modality": "疫苗",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        },
        {
         "date": "持续",
         "partner": "合作方",
         "asset": "微卡(结核疫苗)推广合作",
         "modality": "疫苗",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司年报",
         "conf": 100,
         "note": ""
        }
       ],
       "n_bd": 3
      },
      {
       "name": "剂泰科技",
       "code": "HK.07666",
       "market": "HK",
       "sub": "AI制药",
       "price": 7.195,
       "chg": 0.35,
       "pe": null,
       "mcap": 84.53,
       "ccy": "CNY",
       "ev": 59.83,
       "netcash_yi": 24.7,
       "netcash_pct": 9.0,
       "cash_yi": 25.3,
       "debt_yi": 0.6,
       "cfo_yi": null,
       "runway": 15.7,
       "runway_note": "港股：按每股经营现金流年化估算",
       "fin_src": "东方财富港股资产负债表(RPT_HKF10_FN_BALANCE)",
       "consensus": {
        "source": "东方财富港股券商预测(stock_hk_profit_forecast_et)",
        "org_n": 2,
        "years": [
         2026,
         2027
        ],
        "eps": [
         -0.5,
         7.0
        ],
        "unit": "每股盈利(本币) / 纯利(百万本币)",
        "granularity": "券商逐笔预测聚合(中位)",
        "target_hi": 19.0,
        "target_lo": 18.71,
        "target_med": 19.0,
        "ratings": {
         "买入": 1,
         "增持": 1,
         "--": 1
        },
        "latest": "2026-08-26",
        "n_recs": 3,
        "forward_pe": [],
        "detail": [
         {
          "fy": "2026",
          "np": 148.4,
          "eps": 13.0,
          "dps": NaN,
          "org": "德意志",
          "rating": "买入",
          "tp": 19.0,
          "date": "2026-08-26"
         },
         {
          "fy": "2026",
          "np": -161.0,
          "eps": -14.0,
          "dps": NaN,
          "org": "国泰君安",
          "rating": "增持",
          "tp": 18.71,
          "date": "2026-07-06"
         },
         {
          "fy": "2027",
          "np": 84.4,
          "eps": 7.0,
          "dps": NaN,
          "org": "德意志",
          "rating": "--",
          "tp": NaN,
          "date": "2026-08-26"
         }
        ],
        "valid": false
       },
       "n_assets": 3,
       "pipeline": [
        {
         "drug": "MTS-004",
         "target": "AI递送siRNA",
         "indication": "难治性疾病",
         "stage": "III期完成/pre-NDA",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "AI递送旗舰资产",
         "src": "公司公告",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期完成/pre-NDA)"
        },
        {
         "drug": "MTS-105",
         "target": "AI递送管线",
         "indication": "眼科/罕见病",
         "stage": "IIT",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "递送平台管线",
         "src": "公司公告",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "NanoForge递送平台",
         "target": "AI纳米递送平台",
         "indication": "多器官靶向",
         "stage": "业务线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "AI药物递送平台",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        }
       ],
       "bull": "AI制剂平台，MTS-004授权落地",
       "bear": "早期亏损；估值依赖平台叙事",
       "thesis": "剂泰科技：AI制药板块，营收增长稳健。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY 6900.0%，毛利率 98.2%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "2025-09",
         "partner": "浙江引安医药",
         "asset": "MTS-004等递送管线",
         "modality": "AI递送",
         "upfront": 0.14,
         "total": 2.75,
         "region": "",
         "src": "公司公告2025-09",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2024",
         "partner": "多个合作方",
         "asset": "NanoForge递送平台合作",
         "modality": "递送平台",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "平台合作"
        },
        {
         "date": "2025",
         "partner": "科研机构",
         "asset": "AI递送联合开发",
         "modality": "递送平台",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "联合研发"
        }
       ],
       "n_bd": 3
      },
      {
       "name": "英矽智能",
       "code": "HK.03696",
       "market": "HK",
       "sub": "AI制药",
       "price": 32.62,
       "chg": -0.67,
       "pe": null,
       "mcap": 191.3,
       "ccy": "USD",
       "ev": 187.8,
       "netcash_yi": 3.5,
       "netcash_pct": 1.8,
       "cash_yi": 3.6,
       "debt_yi": 0.0,
       "cfo_yi": null,
       "runway": null,
       "runway_note": "经营现金流为正",
       "fin_src": "东方财富港股资产负债表(RPT_HKF10_FN_BALANCE)",
       "consensus": {
        "source": null,
        "org_n": null,
        "years": null,
        "eps": null,
        "unit": null,
        "granularity": null,
        "target_hi": null,
        "target_lo": null,
        "target_med": null,
        "ratings": null,
        "latest": null,
        "n_recs": null,
        "forward_pe": [],
        "detail": null,
        "valid": false
       },
       "n_assets": 4,
       "pipeline": [
        {
         "drug": "Rentosertib(ISM001-055)",
         "target": "TNIK抑制剂(AI发现)",
         "indication": "特发性肺纤维化",
         "stage": "II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "AI制药旗舰管线，II期积极数据",
         "src": "公司公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(II期)"
        },
        {
         "drug": "ISM3091",
         "target": "USP1抑制剂(合成致死)",
         "indication": "BRCA突变肿瘤",
         "stage": "I期",
         "phase": "P1",
         "nct": "",
         "bd": "—",
         "verdict": "合成致死早期资产",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(I期)"
        },
        {
         "drug": "ISM5411(PHD抑制剂)",
         "target": "PHD抑制剂",
         "indication": "炎症性肠病",
         "stage": "I期",
         "phase": "P1",
         "nct": "",
         "bd": "—",
         "verdict": "AI发现早期管线",
         "src": "英矽智能公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(I期)"
        },
        {
         "drug": "Pharma.AI平台授权",
         "target": "AI药物发现平台",
         "indication": "多靶点合作",
         "stage": "业务线",
         "phase": "",
         "nct": "",
         "bd": "授权礼来，首付1.15亿美元/总额27.5亿美元",
         "verdict": "AI平台授权变现标杆",
         "src": "公司公告2026-03",
         "conf": 100,
         "readout": "—"
        }
       ],
       "bull": "AI药物发现，礼来/施维雅授权，管线对外兑现",
       "bear": "早期阶段持续亏损；预测覆盖不足",
       "thesis": "英矽智能：AI制药板块，营收承压。深度临床数据待补充，核心逻辑以财务为准（研判）。",
       "deep_assets": [
        {
         "name": "主营/核心业务",
         "tam": "行业市场空间见子板块观点（研判）。",
         "data": "营收YoY -34.5%，毛利率 —%（富途futu CLI）。",
         "moat": "深度临床拆解数据暂缺；核心逻辑以财务与已披露管线为准（研判）。"
        }
       ],
       "deep_catalysts": [
        {
         "date": "2027-03",
         "type": "业绩/经营",
         "text": "年度报告披露与经营数据更新（惯例日程）"
        },
        {
         "date": "2027-06",
         "type": "监管节点",
         "text": "重点管线临床推进 / 注册申报节点（研判，待公告确认）"
        },
        {
         "date": "2027-09",
         "type": "数据读出",
         "text": "学术会议（ESMO/CSCO等）潜在数据披露（惯例日程）"
        }
       ],
       "bd": [
        {
         "date": "2026-03-29",
         "partner": "礼来(Lilly)",
         "asset": "Pharma.AI平台+候选药物",
         "modality": "AI平台",
         "upfront": 1.15,
         "total": 27.5,
         "region": "",
         "src": "公司公告2026-03",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2026-01-05",
         "partner": "施维雅(Servier)",
         "asset": "AI发现抗肿瘤管线",
         "modality": "AI平台",
         "upfront": 0.32,
         "total": 8.88,
         "region": "",
         "src": "公司公告2026-01",
         "conf": 100,
         "note": ""
        },
        {
         "date": "2025",
         "partner": "多个MNC",
         "asset": "AI平台合作(Exel/Menarini等)",
         "modality": "AI平台",
         "upfront": null,
         "total": null,
         "region": "",
         "src": "公司公告",
         "conf": 100,
         "note": "平台型合作"
        }
       ],
       "n_bd": 3
      }
     ]
    }
   ]
  },
  {
   "id": "expectation",
   "label": "估值预期",
   "hero": {
    "eyebrow": "VALUATION · CONSENSUS · NTM · rNPV",
    "title": "估值预期 <em>买方框架 · 可交互</em>",
    "lead": "原「估值」与「预期与估值」已整合：<b>①未来12个月(NTM)预期PE/PS</b> → <b>②一致预期与预期差</b>（选财年→读取预期→输入你的预测→算 beat/miss）→ <b>③估值锚点+催化风险</b>（点公司展开）→ <b>④rNPV 情景器</b>。<b>实际值为真实财报锚点；预期基准为透明外推（非券商一致预期），可编辑。</b>",
    "kpis": [
     {
      "label": "覆盖公司",
      "num": 33,
      "unit": "家",
      "sub": "核心基准"
     },
     {
      "label": "NTM-PE",
      "num": 32,
      "unit": "家",
      "sub": "预期盈利口径"
     },
     {
      "label": "深度管线资产",
      "num": 18,
      "unit": "个",
      "sub": "可调 rNPV"
     },
     {
      "label": "数据口径",
      "raw": "<span class=\"u\">事实+研判</span>",
      "sub": "研判字段已标注"
     }
    ]
   },
   "blocks": [
    {
     "type": "prose",
     "title": "方法论与口径（事实 vs 假设）",
     "html": "<p><b>事实</b>：市值、TTM营收/净利、PE 为真实数据（富途futu CLI（financials/valuation，已授权抓取2026-12-11））。<b>可编辑基准</b>：NTM 预期营收/净利由最新营收按递减增速外推、PE(NTM)/PS(NTM)据此测算，<b>非券商一致预期</b>，你可自行替换。rNPV 峰值销售/PoS/折现率为情景假设。</p><p><b>NTM（Next Twelve Months）</b>：以 FY2027 预期为\"未来12个月\"口径；PE(NTM)=市值÷预期净利，PS(NTM)=市值÷预期营收。跨币种按近似汇率折算到市值币种（CNY→HKD×1.08，USD→HKD×7.8），仅供横向参考。</p><p><b>预期差</b> =（实际 − 你的预测）/ 你的预测。买方交易的是相对预期的偏离；<b>预期基准不等于真实 consensus</b>，请输入你自己的预测。</p>"
    },
    {
     "type": "dualChart",
     "id": "ntmChart",
     "title": "估值对比：PE(NTM) / PS(NTM)",
     "subtitle": "PE(NTM)=最新价÷FY2027券商一致预期EPS（真实）；PS为营收增速外推参考值",
     "tabs": [
      {
       "label": "PE (NTM·券商一致预期)",
       "key": "pe_ntm",
       "unit": "×",
       "x": [
        "百济神州",
        "药明康德",
        "恒瑞医药",
        "迈瑞医疗",
        "翰森制药",
        "药明生物",
        "信达生物",
        "中国生物制药",
        "科伦博泰生物",
        "云南白药",
        "联影医疗",
        "石药集团",
        "爱尔眼科",
        "片仔癀",
        "康方生物",
        "康龙化成",
        "新和成",
        "科伦药业",
        "海思科",
        "上海医药",
        "复星医药",
        "荣昌生物",
        "凯莱英",
        "华润三九",
        "华东医药",
        "诺诚健华",
        "三生制药",
        "泰格医药"
       ],
       "data": [
        47.7,
        15.6,
        30.8,
        23.2,
        32.2,
        26.4,
        45.2,
        22.7,
        143.4,
        17.7,
        36.3,
        17.5,
        22.1,
        40.4,
        165.8,
        24.3,
        9.2,
        32.2,
        59.0,
        10.4,
        13.1,
        81.9,
        28.4,
        11.9,
        12.0,
        118.6,
        15.3,
        28.3
       ],
       "csv": [
        [
         "PE (NTM·券商一致预期)"
        ],
        [
         "百济神州",
         47.7
        ],
        [
         "药明康德",
         15.6
        ],
        [
         "恒瑞医药",
         30.8
        ],
        [
         "迈瑞医疗",
         23.2
        ],
        [
         "翰森制药",
         32.2
        ],
        [
         "药明生物",
         26.4
        ],
        [
         "信达生物",
         45.2
        ],
        [
         "中国生物制药",
         22.7
        ],
        [
         "科伦博泰生物",
         143.4
        ],
        [
         "云南白药",
         17.7
        ],
        [
         "联影医疗",
         36.3
        ],
        [
         "石药集团",
         17.5
        ],
        [
         "爱尔眼科",
         22.1
        ],
        [
         "片仔癀",
         40.4
        ],
        [
         "康方生物",
         165.8
        ],
        [
         "康龙化成",
         24.3
        ],
        [
         "新和成",
         9.2
        ],
        [
         "科伦药业",
         32.2
        ],
        [
         "海思科",
         59.0
        ],
        [
         "上海医药",
         10.4
        ],
        [
         "复星医药",
         13.1
        ],
        [
         "荣昌生物",
         81.9
        ],
        [
         "凯莱英",
         28.4
        ],
        [
         "华润三九",
         11.9
        ],
        [
         "华东医药",
         12.0
        ],
        [
         "诺诚健华",
         118.6
        ],
        [
         "三生制药",
         15.3
        ],
        [
         "泰格医药",
         28.3
        ]
       ]
      },
      {
       "label": "PS (参考·营收外推)",
       "key": "ps_ntm",
       "unit": "×",
       "x": [
        "药明康德",
        "百济神州",
        "恒瑞医药",
        "迈瑞医疗",
        "翰森制药",
        "药明生物",
        "信达生物",
        "中国生物制药",
        "科伦博泰生物",
        "百利天恒",
        "云南白药",
        "联影医疗",
        "石药集团",
        "康方生物",
        "康龙化成",
        "科伦药业",
        "复星医药",
        "荣昌生物",
        "凯莱英",
        "上海医药",
        "华东医药",
        "诺诚健华",
        "智飞生物",
        "三生制药",
        "片仔癀",
        "华润三九",
        "爱尔眼科",
        "新和成",
        "海思科",
        "泰格医药",
        "晶泰控股",
        "英矽智能",
        "剂泰科技"
       ],
       "data": [
        5.42,
        7.51,
        7.96,
        5.95,
        11.79,
        7.11,
        9.13,
        3.07,
        48.01,
        14.13,
        2.32,
        6.03,
        14.69,
        19.25,
        4.02,
        4.17,
        1.41,
        11.83,
        6.16,
        0.2,
        0.98,
        9.97,
        3.44,
        1.2,
        13.09,
        1.89,
        3.22,
        3.01,
        6.98,
        3.76,
        43.46,
        7.39,
        211.42
       ]
      }
     ],
     "note": "PE(NTM) 采用东方财富A股/港股券商2027EPS一致预期，剔除亏损与极端值；PS(NTM) 因缺乏免费营收一致预期接口，为增速外推参考，不作为估值锚。详见下方 NTM 表口径。"
    },
    {
     "type": "table",
     "title": "未来12个月(NTM)预期估值与经营质量表",
     "subtitle": "PE(NTM)=最新价÷FY2027券商一致预期EPS；研发/毛利/净利为最新财报；已剔除外推失真值",
     "columns": [
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "code",
       "label": "代码",
       "align": "left"
      },
      {
       "key": "sub",
       "label": "子板块",
       "align": "left"
      },
      {
       "key": "mcap",
       "label": "总市值(原币)",
       "unit": "亿",
       "digits": 0
      },
      {
       "key": "pe_ntm",
       "label": "PE(NTM)",
       "digits": 1
      },
      {
       "key": "eps_g",
       "label": "EPS增速",
       "type": "pct",
       "digits": 1
      },
      {
       "key": "rd",
       "label": "研发费用",
       "unit": "亿",
       "digits": 1
      },
      {
       "key": "rd_rate",
       "label": "研发费率",
       "unit": "%",
       "digits": 1
      },
      {
       "key": "gm",
       "label": "毛利率",
       "unit": "%",
       "digits": 1
      },
      {
       "key": "nm",
       "label": "净利率",
       "unit": "%",
       "digits": 1
      }
     ],
     "rows": [
      {
       "name": "药明康德",
       "code": "603259.SH",
       "sub": "CXO",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 4495.3,
       "pe_ntm": 15.6,
       "rd": 3.2,
       "rd_rate": 1.9,
       "gm": 63.3,
       "nm": 50.0,
       "ntm_src": "券商一致预期",
       "mcap_cny": 4495.3,
       "eps_g": 18.9
      },
      {
       "name": "百济神州",
       "code": "688235.SH",
       "sub": "创新药/生物药",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 4503.47,
       "pe_ntm": 47.7,
       "rd": 1.2,
       "rd_rate": 0.9,
       "gm": 23.2,
       "nm": 21.8,
       "ntm_src": "券商一致预期",
       "mcap_cny": 4503.5,
       "eps_g": 43.9
      },
      {
       "name": "恒瑞医药",
       "code": "600276.SH",
       "sub": "创新药/化药",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 3229.0,
       "pe_ntm": 30.8,
       "rd": 19.3,
       "rd_rate": 21.6,
       "gm": 31.0,
       "nm": 27.4,
       "ntm_src": "券商一致预期",
       "mcap_cny": 3229.0,
       "eps_g": 14.7
      },
      {
       "name": "迈瑞医疗",
       "code": "300760.SZ",
       "sub": "器械",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 2267.16,
       "pe_ntm": 23.2,
       "rd": 8.1,
       "rd_rate": 8.7,
       "gm": 30.8,
       "nm": 25.5,
       "ntm_src": "券商一致预期",
       "mcap_cny": 2267.2,
       "eps_g": 16.4
      },
      {
       "name": "翰森制药",
       "code": "03692.HK",
       "sub": "创新药/化药",
       "market": "HK",
       "ccy_mcap": "HKD",
       "rep_ccy": "CNY",
       "mcap": 2195.22,
       "pe_ntm": 32.2,
       "rd": 40.6,
       "rd_rate": 27.0,
       "gm": 90.0,
       "nm": 37.0,
       "ntm_src": "券商一致预期",
       "mcap_cny": 2019.6,
       "eps_g": 5.7
      },
      {
       "name": "药明生物",
       "code": "02269.HK",
       "sub": "CXO",
       "market": "HK",
       "ccy_mcap": "HKD",
       "rep_ccy": "CNY",
       "mcap": 1855.37,
       "pe_ntm": 26.4,
       "rd": 6.1,
       "rd_rate": 2.8,
       "gm": 46.0,
       "nm": 22.5,
       "ntm_src": "券商一致预期",
       "mcap_cny": 1706.9,
       "eps_g": 22.0
      },
      {
       "name": "信达生物",
       "code": "01801.HK",
       "sub": "创新药/生物药",
       "market": "HK",
       "ccy_mcap": "HKD",
       "rep_ccy": "CNY",
       "mcap": 1605.75,
       "pe_ntm": 45.2,
       "rd": 57.1,
       "rd_rate": 43.8,
       "gm": 86.5,
       "nm": 6.2,
       "ntm_src": "券商一致预期",
       "mcap_cny": 1477.3,
       "eps_g": 48.2
      },
      {
       "name": "中国生物制药",
       "code": "01177.HK",
       "sub": "创新药/化药",
       "market": "HK",
       "ccy_mcap": "HKD",
       "rep_ccy": "CNY",
       "mcap": 1126.58,
       "pe_ntm": 22.7,
       "rd": 109.9,
       "rd_rate": 34.5,
       "gm": 82.1,
       "nm": 7.4,
       "ntm_src": "券商一致预期",
       "mcap_cny": 1036.5,
       "eps_g": -1.7
      },
      {
       "name": "科伦博泰生物",
       "code": "06990.HK",
       "sub": "创新药/生物药",
       "market": "HK",
       "ccy_mcap": "HKD",
       "rep_ccy": "CNY",
       "mcap": 1114.81,
       "pe_ntm": 143.4,
       "rd": 4.8,
       "rd_rate": 23.1,
       "gm": 71.9,
       "nm": -18.6,
       "ntm_src": "券商一致预期",
       "mcap_cny": 1025.6,
       "eps_g": 238.7
      },
      {
       "name": "百利天恒",
       "code": "688506.SH",
       "sub": "创新药/生物药",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 1083.79,
       "pe_ntm": null,
       "rd": 0.1,
       "rd_rate": 0.3,
       "gm": 57.4,
       "nm": 48.9,
       "ntm_src": "券商一致预期",
       "mcap_cny": 1083.8,
       "eps_g": null
      },
      {
       "name": "云南白药",
       "code": "000538.SZ",
       "sub": "中药",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 1029.16,
       "pe_ntm": 17.7,
       "rd": 1.0,
       "rd_rate": 1.0,
       "gm": 12.4,
       "nm": 10.8,
       "ntm_src": "券商一致预期",
       "mcap_cny": 1029.2,
       "eps_g": 7.6
      },
      {
       "name": "联影医疗",
       "code": "688271.SH",
       "sub": "器械",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 984.13,
       "pe_ntm": 36.3,
       "rd": 0.2,
       "rd_rate": 0.6,
       "gm": 2.3,
       "nm": 3.9,
       "ntm_src": "券商一致预期",
       "mcap_cny": 984.1,
       "eps_g": 24.5
      },
      {
       "name": "石药集团",
       "code": "01093.HK",
       "sub": "创新药/化药",
       "market": "HK",
       "ccy_mcap": "HKD",
       "rep_ccy": "CNY",
       "mcap": 974.22,
       "pe_ntm": 17.5,
       "rd": 16.6,
       "rd_rate": 25.7,
       "gm": 66.0,
       "nm": 13.3,
       "ntm_src": "券商一致预期",
       "mcap_cny": 896.3,
       "eps_g": -35.0
      },
      {
       "name": "康方生物",
       "code": "09926.HK",
       "sub": "创新药/生物药",
       "market": "HK",
       "ccy_mcap": "HKD",
       "rep_ccy": "CNY",
       "mcap": 816.91,
       "pe_ntm": 165.8,
       "rd": 14.4,
       "rd_rate": 47.0,
       "gm": 78.7,
       "nm": -36.4,
       "ntm_src": "券商一致预期",
       "mcap_cny": 751.6,
       "eps_g": null
      },
      {
       "name": "康龙化成",
       "code": "300759.SZ",
       "sub": "CXO",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 806.2,
       "pe_ntm": 24.3,
       "rd": 1.6,
       "rd_rate": 3.5,
       "gm": 13.9,
       "nm": 11.3,
       "ntm_src": "券商一致预期",
       "mcap_cny": 806.2,
       "eps_g": 28.4
      },
      {
       "name": "科伦药业",
       "code": "002422.SZ",
       "sub": "创新药/生物药",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 721.42,
       "pe_ntm": 32.2,
       "rd": 4.7,
       "rd_rate": 11.1,
       "gm": 10.0,
       "nm": 7.9,
       "ntm_src": "券商一致预期",
       "mcap_cny": 721.4,
       "eps_g": 19.3
      },
      {
       "name": "复星医药",
       "code": "600196.SH",
       "sub": "创新药/生物药",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 571.74,
       "pe_ntm": 13.1,
       "rd": 10.3,
       "rd_rate": 10.3,
       "gm": 12.9,
       "nm": 9.4,
       "ntm_src": "券商一致预期",
       "mcap_cny": 571.7,
       "eps_g": 17.1
      },
      {
       "name": "荣昌生物",
       "code": "688331.SH",
       "sub": "创新药/生物药",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 560.7,
       "pe_ntm": 81.9,
       "rd": 6.95,
       "rd_rate": 10.3,
       "gm": 67.1,
       "nm": 67.1,
       "ntm_src": "券商一致预期",
       "mcap_cny": 560.7,
       "eps_g": -84.5
      },
      {
       "name": "凯莱英",
       "code": "002821.SZ",
       "sub": "CXO",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 510.35,
       "pe_ntm": 28.4,
       "rd": 1.0,
       "rd_rate": 5.8,
       "gm": 20.2,
       "nm": 18.6,
       "ntm_src": "券商一致预期",
       "mcap_cny": 510.4,
       "eps_g": 31.8
      },
      {
       "name": "上海医药",
       "code": "601607.SH",
       "sub": "医药商业",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 609.65,
       "pe_ntm": 10.4,
       "rd": 5.4,
       "rd_rate": 0.7,
       "gm": 2.5,
       "nm": 1.4,
       "ntm_src": "券商一致预期",
       "mcap_cny": 609.6,
       "eps_g": 7.8
      },
      {
       "name": "华东医药",
       "code": "000963.SZ",
       "sub": "创新药/生物药",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 430.02,
       "pe_ntm": 12.0,
       "rd": 4.3,
       "rd_rate": 3.9,
       "gm": 9.6,
       "nm": 8.3,
       "ntm_src": "券商一致预期",
       "mcap_cny": 430.0,
       "eps_g": 1.1
      },
      {
       "name": "诺诚健华",
       "code": "688428.SH",
       "sub": "创新药/生物药",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 419.95,
       "pe_ntm": 118.6,
       "rd": 7.85,
       "rd_rate": 37.4,
       "gm": 42.9,
       "nm": 42.5,
       "ntm_src": "券商一致预期",
       "mcap_cny": 419.9,
       "eps_g": -6.5
      },
      {
       "name": "智飞生物",
       "code": "300122.SZ",
       "sub": "疫苗",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 328.91,
       "pe_ntm": null,
       "rd": 2.4,
       "rd_rate": 9.6,
       "gm": 4.4,
       "nm": 5.0,
       "ntm_src": "无覆盖",
       "mcap_cny": 328.9,
       "eps_g": null
      },
      {
       "name": "三生制药",
       "code": "01530.HK",
       "sub": "创新药/生物药",
       "market": "HK",
       "ccy_mcap": "HKD",
       "rep_ccy": "CNY",
       "mcap": 365.83,
       "pe_ntm": 15.3,
       "rd": 36.3,
       "rd_rate": 20.5,
       "gm": 92.4,
       "nm": 47.9,
       "ntm_src": "券商一致预期",
       "mcap_cny": 336.6,
       "eps_g": 6.5
      },
      {
       "name": "片仔癀",
       "code": "600436.SH",
       "sub": "中药",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 848.32,
       "pe_ntm": 40.4,
       "rd": 0.6,
       "rd_rate": 3.6,
       "gm": 9.3,
       "nm": 11.0,
       "ntm_src": "券商一致预期",
       "mcap_cny": 848.3,
       "eps_g": 15.0
      },
      {
       "name": "华润三九",
       "code": "000999.SZ",
       "sub": "中药",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 449.34,
       "pe_ntm": 11.9,
       "rd": 3.1,
       "rd_rate": 4.8,
       "gm": 10.3,
       "nm": 7.6,
       "ntm_src": "券商一致预期",
       "mcap_cny": 449.3,
       "eps_g": 12.3
      },
      {
       "name": "爱尔眼科",
       "code": "300015.SZ",
       "sub": "医疗服务",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 861.28,
       "pe_ntm": 22.1,
       "rd": 0.5,
       "rd_rate": 0.8,
       "gm": 21.7,
       "nm": 14.7,
       "ntm_src": "券商一致预期",
       "mcap_cny": 861.3,
       "eps_g": 35.2
      },
      {
       "name": "新和成",
       "code": "002001.SZ",
       "sub": "原料药/制剂",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 783.11,
       "pe_ntm": 9.2,
       "rd": 3.0,
       "rd_rate": 4.9,
       "gm": 35.2,
       "nm": 30.4,
       "ntm_src": "券商一致预期",
       "mcap_cny": 783.1,
       "eps_g": 7.4
      },
      {
       "name": "海思科",
       "code": "002653.SZ",
       "sub": "创新药/化药",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 671.7,
       "pe_ntm": 59.0,
       "rd": 3.3,
       "rd_rate": 17.7,
       "gm": 28.7,
       "nm": 28.0,
       "ntm_src": "券商一致预期",
       "mcap_cny": 671.7,
       "eps_g": -23.3
      },
      {
       "name": "泰格医药",
       "code": "300347.SZ",
       "sub": "CXO",
       "market": "A",
       "ccy_mcap": "CNY",
       "rep_ccy": "CNY",
       "mcap": 347.87,
       "pe_ntm": 28.3,
       "rd": 0.7,
       "rd_rate": 3.2,
       "gm": 4.3,
       "nm": 6.8,
       "ntm_src": "券商一致预期",
       "mcap_cny": 347.9,
       "eps_g": 249.4
      },
      {
       "name": "晶泰控股",
       "code": "02228.HK",
       "sub": "AI制药",
       "market": "HK",
       "ccy_mcap": "HKD",
       "rep_ccy": "CNY",
       "mcap": 203.23,
       "pe_ntm": null,
       "rd": null,
       "rd_rate": null,
       "gm": null,
       "nm": 15.4,
       "ntm_src": "无覆盖",
       "mcap_cny": 187.0,
       "eps_g": null
      },
      {
       "name": "英矽智能",
       "code": "03696.HK",
       "sub": "AI制药",
       "market": "HK",
       "ccy_mcap": "HKD",
       "rep_ccy": "USD",
       "mcap": 191.3,
       "pe_ntm": null,
       "rd": null,
       "rd_rate": null,
       "gm": null,
       "nm": null,
       "ntm_src": "无覆盖",
       "mcap_cny": 176.0,
       "eps_g": null
      },
      {
       "name": "剂泰科技",
       "code": "07666.HK",
       "sub": "AI制药",
       "market": "HK",
       "ccy_mcap": "HKD",
       "rep_ccy": "CNY",
       "mcap": 84.53,
       "pe_ntm": null,
       "rd": 2.7,
       "rd_rate": 257.1,
       "gm": 98.2,
       "nm": null,
       "ntm_src": "无覆盖",
       "mcap_cny": 77.8,
       "eps_g": null
      }
     ],
     "note": "口径：全部按 <b>NTM（FY2027券商一致预期）</b>对齐，PE 为真实券商预期（东方财富A股/港股券商预测），不再使用按营收增速外推的基准值。亏损/无覆盖公司 PE 显示“—”。研发费率=研发费用÷营收；毛利率/净利率为财报口径。近似的跨币种折算（1 HKD≈0.92 CNY、1 USD≈7.2 CNY，2026-12），仅用于横向可比；原始市值按各自披露币种。"
    },
    {
     "type": "consensusCalc",
     "id": "consensusCalc",
     "title": "一致预期与预期差计算器（选财年）",
     "subtitle": "净利基准=券商一致预期(市值÷前瞻PE反算)；营收基准=增速外推；你可输入自己的预测算 Surprise",
     "rows": [
      {
       "name": "药明康德",
       "code": "603259.SH",
       "sub": "CXO",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 665.6,
       "yoy": 38.0,
       "np": 332.8,
       "npyoy": 136.7,
       "annualized": true,
       "pe": 16.98,
       "mcap": 4495.3,
       "fy": {
        "2026": {
         "rev": 918.5,
         "np": 241.7,
         "g": 38.0,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 830.0,
         "np": 288.2,
         "g": 24.7,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 779.4,
         "np": 343.2,
         "g": 17.1,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "百济神州",
       "code": "688235.SH",
       "sub": "创新药/生物药",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 510.8,
       "yoy": 26.8,
       "np": 111.2,
       "npyoy": 304.3,
       "annualized": true,
       "pe": 70.616,
       "mcap": 4503.47,
       "fy": {
        "2026": {
         "rev": 647.7,
         "np": 65.6,
         "g": 26.8,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 599.8,
         "np": 94.4,
         "g": 17.4,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 572.4,
         "np": 122.0,
         "g": 12.1,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "恒瑞医药",
       "code": "600276.SH",
       "sub": "创新药/化药",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 358.0,
       "yoy": 20.6,
       "np": 98.4,
       "npyoy": 88.9,
       "annualized": true,
       "pe": 36.36,
       "mcap": 3229.0,
       "fy": {
        "2026": {
         "rev": 431.7,
         "np": 91.5,
         "g": 20.6,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 405.9,
         "np": 104.8,
         "g": 13.4,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 391.2,
         "np": 124.7,
         "g": 9.3,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "迈瑞医疗",
       "code": "300760.SZ",
       "sub": "器械",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 374.0,
       "yoy": 2.9,
       "np": 95.6,
       "npyoy": -4.6,
       "annualized": true,
       "pe": 29.255,
       "mcap": 2267.16,
       "fy": {
        "2026": {
         "rev": 384.8,
         "np": 84.0,
         "g": 2.9,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 381.0,
         "np": 97.7,
         "g": 1.9,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 378.9,
         "np": 111.1,
         "g": 1.3,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "翰森制药",
       "code": "03692.HK",
       "sub": "创新药/化药",
       "market": "HK",
       "period": "2025年报",
       "ccy": "HKD",
       "rev": 150.3,
       "yoy": 22.6,
       "np": 55.6,
       "npyoy": 27.1,
       "annualized": false,
       "pe": 28.548,
       "mcap": 2195.22,
       "fy": {
        "2026": {
         "rev": 184.3,
         "np": 64.6,
         "g": 22.6,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 172.4,
         "np": 68.2,
         "g": 14.7,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 165.6,
         "np": 78.1,
         "g": 10.2,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "HKD"
      },
      {
       "name": "药明生物",
       "code": "02269.HK",
       "sub": "CXO",
       "market": "HK",
       "period": "2025年报",
       "ccy": "HKD",
       "rev": 217.9,
       "yoy": 16.7,
       "np": 49.1,
       "npyoy": 46.3,
       "annualized": false,
       "pe": 32.162,
       "mcap": 1855.37,
       "fy": {
        "2026": {
         "rev": 254.3,
         "np": 57.4,
         "g": 16.7,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 241.6,
         "np": 70.3,
         "g": 10.9,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 234.3,
         "np": 87.1,
         "g": 7.5,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "HKD"
      },
      {
       "name": "信达生物",
       "code": "01801.HK",
       "sub": "创新药/生物药",
       "market": "HK",
       "period": "2025年报",
       "ccy": "HKD",
       "rev": 130.4,
       "yoy": 38.4,
       "np": 8.1,
       "npyoy": 959.7,
       "annualized": false,
       "pe": 113.115,
       "mcap": 1605.75,
       "fy": {
        "2026": {
         "rev": 180.5,
         "np": 24.0,
         "g": 38.4,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 162.9,
         "np": 35.5,
         "g": 25.0,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 152.9,
         "np": 50.5,
         "g": 17.3,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "HKD"
      },
      {
       "name": "中国生物制药",
       "code": "01177.HK",
       "sub": "创新药/化药",
       "market": "HK",
       "period": "2025年报",
       "ccy": "HKD",
       "rev": 318.3,
       "yoy": 10.3,
       "np": 23.4,
       "npyoy": -33.0,
       "annualized": false,
       "pe": 41.02,
       "mcap": 1126.58,
       "fy": {
        "2026": {
         "rev": 351.1,
         "np": 50.5,
         "g": 10.3,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 339.6,
         "np": 49.6,
         "g": 6.7,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 333.1,
         "np": 55.2,
         "g": 4.6,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "HKD"
      },
      {
       "name": "科伦博泰生物",
       "code": "06990.HK",
       "sub": "创新药/生物药",
       "market": "HK",
       "period": "2025年报",
       "ccy": "HKD",
       "rev": 20.6,
       "yoy": 6.5,
       "np": -3.8,
       "npyoy": -43.2,
       "annualized": false,
       "pe": 640.659,
       "mcap": 1114.81,
       "fy": {
        "2026": {
         "rev": 21.9,
         "np": 2.3,
         "g": 6.5,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 21.5,
         "np": 7.8,
         "g": 4.2,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 21.2,
         "np": 20.8,
         "g": 2.9,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "HKD"
      },
      {
       "name": "百利天恒",
       "code": "688506.SH",
       "sub": "创新药/生物药",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 76.4,
       "yoy": 0.6,
       "np": 37.2,
       "npyoy": 49.5,
       "annualized": true,
       "pe": -85.728,
       "mcap": 1083.79,
       "fy": {
        "2026": {
         "rev": 76.9,
         "np": -11.2,
         "g": 0.6,
         "np_src": "券商一致预期",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 76.7,
         "np": -17.0,
         "g": 0.4,
         "np_src": "券商一致预期",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 76.6,
         "np": -14.2,
         "g": 0.3,
         "np_src": "券商一致预期",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "云南白药",
       "code": "000538.SZ",
       "sub": "中药",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 414.8,
       "yoy": 10.4,
       "np": 44.8,
       "npyoy": -2.0,
       "annualized": true,
       "pe": 19.794,
       "mcap": 1029.16,
       "fy": {
        "2026": {
         "rev": 457.9,
         "np": 54.2,
         "g": 10.4,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 442.8,
         "np": 58.1,
         "g": 6.8,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 434.2,
         "np": 63.1,
         "g": 4.7,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "联影医疗",
       "code": "688271.SH",
       "sub": "器械",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 141.2,
       "yoy": 24.1,
       "np": 5.6,
       "npyoy": 13.0,
       "annualized": true,
       "pe": 55.154,
       "mcap": 984.13,
       "fy": {
        "2026": {
         "rev": 175.2,
         "np": 21.8,
         "g": 24.1,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 163.3,
         "np": 27.1,
         "g": 15.7,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 156.5,
         "np": 33.5,
         "g": 10.8,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "石药集团",
       "code": "01093.HK",
       "sub": "创新药/化药",
       "market": "HK",
       "period": "2026中报",
       "ccy": "HKD",
       "rev": 64.7,
       "yoy": -7.8,
       "np": 8.6,
       "npyoy": -41.8,
       "annualized": false,
       "pe": 11.228,
       "mcap": 974.22,
       "fy": {
        "2026": {
         "rev": 59.7,
         "np": 85.5,
         "g": -7.8,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 61.4,
         "np": 55.7,
         "g": -5.1,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 62.4,
         "np": 57.6,
         "g": -3.5,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "HKD"
      },
      {
       "name": "康方生物",
       "code": "09926.HK",
       "sub": "创新药/生物药",
       "market": "HK",
       "period": "2025年报",
       "ccy": "HKD",
       "rev": 30.6,
       "yoy": 43.9,
       "np": -11.1,
       "npyoy": -116.3,
       "annualized": false,
       "pe": -73.372,
       "mcap": 816.91,
       "fy": {
        "2026": {
         "rev": 44.0,
         "np": -5.2,
         "g": 43.9,
         "np_src": "券商一致预期",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 39.3,
         "np": 4.9,
         "g": 28.5,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 36.6,
         "np": 19.3,
         "g": 19.8,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "HKD"
      },
      {
       "name": "康龙化成",
       "code": "300759.SZ",
       "sub": "CXO",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 176.4,
       "yoy": 20.9,
       "np": 20.0,
       "npyoy": 13.1,
       "annualized": true,
       "pe": 45.565,
       "mcap": 806.2,
       "fy": {
        "2026": {
         "rev": 213.3,
         "np": 25.9,
         "g": 20.9,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 200.4,
         "np": 33.2,
         "g": 13.6,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 193.0,
         "np": 41.8,
         "g": 9.4,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "科伦药业",
       "code": "002422.SZ",
       "sub": "创新药/生物药",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 170.8,
       "yoy": 1.9,
       "np": 13.6,
       "npyoy": 69.6,
       "annualized": true,
       "pe": 36.661,
       "mcap": 721.42,
       "fy": {
        "2026": {
         "rev": 174.0,
         "np": 18.7,
         "g": 1.9,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 172.9,
         "np": 22.4,
         "g": 1.2,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 172.3,
         "np": 27.3,
         "g": 0.9,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "复星医药",
       "code": "600196.SH",
       "sub": "创新药/生物药",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 400.8,
       "yoy": 1.4,
       "np": 38.0,
       "npyoy": 15.2,
       "annualized": true,
       "pe": 16.268,
       "mcap": 571.74,
       "fy": {
        "2026": {
         "rev": 406.4,
         "np": 37.4,
         "g": 1.4,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 404.4,
         "np": 43.6,
         "g": 0.9,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 403.3,
         "np": 49.3,
         "g": 0.6,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "荣昌生物",
       "code": "688331.SH",
       "sub": "创新药/生物药",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 36.4,
       "yoy": 46.4,
       "np": 24.4,
       "npyoy": 704.1,
       "annualized": true,
       "pe": 8.581,
       "mcap": 560.7,
       "fy": {
        "2026": {
         "rev": 53.3,
         "np": 44.1,
         "g": 46.4,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 47.4,
         "np": 6.8,
         "g": 30.2,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 44.0,
         "np": 11.7,
         "g": 20.9,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "凯莱英",
       "code": "002821.SZ",
       "sub": "CXO",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 71.6,
       "yoy": 24.0,
       "np": 13.2,
       "npyoy": 81.5,
       "annualized": true,
       "pe": 43.079,
       "mcap": 510.35,
       "fy": {
        "2026": {
         "rev": 88.8,
         "np": 13.6,
         "g": 24.0,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 82.8,
         "np": 18.0,
         "g": 15.6,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 79.3,
         "np": 23.0,
         "g": 10.8,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "上海医药",
       "code": "601607.SH",
       "sub": "医药商业",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 3019.6,
       "yoy": 2.7,
       "np": 43.2,
       "npyoy": 57.2,
       "annualized": true,
       "pe": 11.81,
       "mcap": 609.65,
       "fy": {
        "2026": {
         "rev": 3101.1,
         "np": 54.4,
         "g": 2.7,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 3072.6,
         "np": 58.6,
         "g": 1.8,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 3056.3,
         "np": 64.2,
         "g": 1.2,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "华东医药",
       "code": "000963.SZ",
       "sub": "创新药/生物药",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 438.0,
       "yoy": -0.3,
       "np": 36.4,
       "npyoy": -2.4,
       "annualized": true,
       "pe": 12.503,
       "mcap": 430.02,
       "fy": {
        "2026": {
         "rev": 436.7,
         "np": 35.5,
         "g": -0.3,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 437.1,
         "np": 35.8,
         "g": -0.2,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 437.4,
         "np": 41.3,
         "g": -0.1,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "诺诚健华",
       "code": "688428.SH",
       "sub": "创新药/生物药",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 38.4,
       "yoy": 150.6,
       "np": 16.4,
       "npyoy": 1292.6,
       "annualized": true,
       "pe": 30.818,
       "mcap": 419.95,
       "fy": {
        "2026": {
         "rev": 44.2,
         "np": 3.8,
         "g": 15.0,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 42.1,
         "np": 3.5,
         "g": 9.8,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 41.0,
         "np": 5.9,
         "g": 6.8,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "智飞生物",
       "code": "300122.SZ",
       "sub": "疫苗",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 100.4,
       "yoy": -7.4,
       "np": 5.2,
       "npyoy": 117.4,
       "annualized": true,
       "pe": -2.336,
       "mcap": 328.91,
       "fy": {
        "2026": {
         "rev": 93.0,
         "np": 4.7,
         "g": -7.4,
         "np_src": "增速外推(无券商覆盖)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 95.6,
         "np": 5.0,
         "g": -4.8,
         "np_src": "增速外推(无券商覆盖)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 97.1,
         "np": 5.3,
         "g": -3.3,
         "np_src": "增速外推(无券商覆盖)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "三生制药",
       "code": "01530.HK",
       "sub": "创新药/生物药",
       "market": "HK",
       "period": "2025年报",
       "ccy": "HKD",
       "rev": 177.0,
       "yoy": 94.3,
       "np": 84.8,
       "npyoy": 305.8,
       "annualized": false,
       "pe": 3.842,
       "mcap": 365.83,
       "fy": {
        "2026": {
         "rev": 283.2,
         "np": 22.4,
         "g": 60,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 283.2,
         "np": 23.9,
         "g": 60,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 252.1,
         "np": 26.1,
         "g": 42.4,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "HKD"
      },
      {
       "name": "片仔癀",
       "code": "600436.SH",
       "sub": "中药",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 71.2,
       "yoy": -13.9,
       "np": 7.6,
       "npyoy": -71.7,
       "annualized": true,
       "pe": 64.411,
       "mcap": 848.32,
       "fy": {
        "2026": {
         "rev": 61.3,
         "np": 18.3,
         "g": -13.9,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 64.8,
         "np": 21.0,
         "g": -9.0,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 66.7,
         "np": 25.7,
         "g": -6.3,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "华润三九",
       "code": "000999.SZ",
       "sub": "中药",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 256.0,
       "yoy": -10.9,
       "np": 19.6,
       "npyoy": -9.4,
       "annualized": true,
       "pe": 13.931,
       "mcap": 449.34,
       "fy": {
        "2026": {
         "rev": 228.1,
         "np": 33.8,
         "g": -10.9,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 237.9,
         "np": 37.8,
         "g": -7.1,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 243.4,
         "np": 42.0,
         "g": -4.9,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "爱尔眼科",
       "code": "300015.SZ",
       "sub": "医疗服务",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 256.0,
       "yoy": 7.1,
       "np": 37.6,
       "npyoy": -11.6,
       "annualized": true,
       "pe": 35.555,
       "mcap": 861.28,
       "fy": {
        "2026": {
         "rev": 274.2,
         "np": 28.8,
         "g": 7.1,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 267.8,
         "np": 39.0,
         "g": 4.6,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 264.2,
         "np": 43.9,
         "g": 3.2,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "新和成",
       "code": "002001.SZ",
       "sub": "原料药/制剂",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 244.0,
       "yoy": 10.1,
       "np": 74.4,
       "npyoy": 8.1,
       "annualized": true,
       "pe": 10.71,
       "mcap": 783.11,
       "fy": {
        "2026": {
         "rev": 268.6,
         "np": 79.1,
         "g": 10.1,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 260.0,
         "np": 85.1,
         "g": 6.6,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 255.1,
         "np": 94.4,
         "g": 4.5,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "海思科",
       "code": "002653.SZ",
       "sub": "创新药/化药",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 74.8,
       "yoy": 44.3,
       "np": 21.2,
       "npyoy": 207.3,
       "annualized": true,
       "pe": 51.531,
       "mcap": 671.7,
       "fy": {
        "2026": {
         "rev": 107.9,
         "np": 14.9,
         "g": 44.3,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 96.3,
         "np": 11.4,
         "g": 28.8,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 89.7,
         "np": 12.4,
         "g": 19.9,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "泰格医药",
       "code": "300347.SZ",
       "sub": "CXO",
       "market": "A",
       "period": "2026Q3单季",
       "ccy": "CNY",
       "rev": 83.2,
       "yoy": 17.4,
       "np": 5.6,
       "npyoy": -77.9,
       "annualized": true,
       "pe": -86.004,
       "mcap": 347.87,
       "fy": {
        "2026": {
         "rev": 97.7,
         "np": 3.5,
         "g": 17.4,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 92.6,
         "np": 12.3,
         "g": 11.3,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 89.7,
         "np": 16.6,
         "g": 7.8,
         "np_src": "券商一致预期(市值÷fwd PE反算)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "CNY"
      },
      {
       "name": "晶泰控股",
       "code": "02228.HK",
       "sub": "AI制药",
       "market": "HK",
       "period": "2025年报",
       "ccy": "CNY",
       "rev": 8.0,
       "yoy": 201.2,
       "np": 1.2,
       "npyoy": null,
       "annualized": false,
       "pe": null,
       "mcap": 203.23,
       "fy": {
        "2026": {
         "rev": 9.2,
         "np": -0.9,
         "g": 15.0,
         "np_src": "券商一致预期",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 8.8,
         "np": 0.5,
         "g": 9.8,
         "np_src": "券商一致预期",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 8.5,
         "np": 2.4,
         "g": 6.8,
         "np_src": "券商一致预期",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "HKD"
      },
      {
       "name": "英矽智能",
       "code": "03696.HK",
       "sub": "AI制药",
       "market": "HK",
       "period": "2025年报",
       "ccy": "USD",
       "rev": 4.4,
       "yoy": -34.5,
       "np": -27.5,
       "npyoy": null,
       "annualized": false,
       "pe": null,
       "mcap": 191.3,
       "fy": {
        "2026": {
         "rev": 3.1,
         "np": -0.2,
         "g": -30,
         "np_src": "增速外推(无券商覆盖)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 3.4,
         "np": 0.1,
         "g": -22.4,
         "np_src": "增速外推(无券商覆盖)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 3.7,
         "np": 0.3,
         "g": -15.5,
         "np_src": "增速外推(无券商覆盖)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "HKD"
      },
      {
       "name": "剂泰科技",
       "code": "07666.HK",
       "sub": "AI制药",
       "market": "HK",
       "period": "2025年报",
       "ccy": "CNY",
       "rev": 1.1,
       "yoy": 6900.0,
       "np": -3.9,
       "npyoy": null,
       "annualized": false,
       "pe": null,
       "mcap": 84.53,
       "fy": {
        "2026": {
         "rev": 1.3,
         "np": -0.1,
         "g": 15.0,
         "np_src": "券商一致预期",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2027": {
         "rev": 1.2,
         "np": 0.8,
         "g": 9.8,
         "np_src": "券商一致预期",
         "rev_src": "增速外推(无免费营收一致预期源)"
        },
        "2028": {
         "rev": 1.2,
         "np": 0.1,
         "g": 6.8,
         "np_src": "增速外推(无券商覆盖)",
         "rev_src": "增速外推(无免费营收一致预期源)"
        }
       },
       "rev_c": null,
       "np_c": null,
       "ccy_mcap": "HKD"
      }
     ],
     "note": "净利预期来自真实券商一致预期（由前瞻PE与市值反算，口径透明）；营收因缺乏免费一致预期源为增速外推，已在 fx.fy[*].rev_src 标注。实际列为最新财报年化锚点。"
    },
    {
     "type": "table",
     "title": "估值方法论分层（按资产属性选方法）",
     "subtitle": "研判框架，非公司指引",
     "columns": [
      {
       "key": "seg",
       "label": "资产类别",
       "align": "left"
      },
      {
       "key": "method",
       "label": "适用方法",
       "align": "left"
      },
      {
       "key": "anchor",
       "label": "核心锚点",
       "align": "left"
      },
      {
       "key": "why",
       "label": "理由",
       "align": "left"
      }
     ],
     "rows": [
      {
       "seg": "创新药 / Biotech（未盈利）",
       "method": "rNPV / 管线加总",
       "anchor": "峰值销售×PoS×折现",
       "why": "无稳定盈利，PE失真；按资产风险调整净值加总"
      },
      {
       "seg": "创新药 / Biotech（盈利）",
       "method": "PE + 管线rNPV",
       "anchor": "PE(TTM)/前瞻PE + rNPV",
       "why": "主业盈利给PE，管线作为期权加总"
      },
      {
       "seg": "CXO / 研发服务",
       "method": "PE / EV-EBITDA",
       "anchor": "订单+产能利用率",
       "why": "订单驱动、现金流可见度高，PE/EV-EBITDA适用"
      },
      {
       "seg": "医疗器械",
       "method": "PE / PEG",
       "anchor": "装机量+耗材复购",
       "why": "增长可见、毛利稳定，PE/PEG为主"
      },
      {
       "seg": "仿制药 / 化药",
       "method": "PE / EV-EBITDA",
       "anchor": "集采后现金流",
       "why": "成熟品种，估值看现金流与集采出清"
      },
      {
       "seg": "中药 / 品牌",
       "method": "PE / DCF",
       "anchor": "品牌溢价+提价",
       "why": "现金流稳定、增长温和，DCF/PE适配"
      },
      {
       "seg": "疫苗",
       "method": "PE / rNPV",
       "anchor": "批签发+新品种",
       "why": "品种周期强，成熟品种PE、在研rNPV"
      },
      {
       "seg": "医药商业",
       "method": "PE / PB / EV-EBITDA",
       "anchor": "周转率+毛利率",
       "why": "低毛利高周转，看营运效率与PB"
      },
      {
       "seg": "医疗服务",
       "method": "PE / EV-EBITDA",
       "anchor": "门诊量+单院盈利",
       "why": "重资产连锁，看单店模型与扩张"
      }
     ],
     "note": "分层方法为研究研判。PE为负代表亏损，未盈利创新药应转向管线 rNPV 框架，勿用负PE直接比较。"
    },
    {
     "type": "rnpvCalc",
     "id": "rnpvCalc",
     "title": "rNPV 情景器（管线估值）",
     "subtitle": "选择资产，调节峰值销售 / 成功概率PoS / 折现率，实时计算风险调整净现值与相对市值",
     "assets": [
      {
       "co": "康方生物",
       "drug": "依沃西单抗",
       "target": "PD-1/VEGF 双抗",
       "indication": "一线PD-L1+非小细胞肺癌；肺鳞癌；头颈鳞癌；胰腺癌；结直肠癌等",
       "phase": "P3",
       "pos": 60,
       "peak": 300,
       "launch": "2027",
       "mcap": 816.9,
       "conf": 100,
       "bic": "FIC（全球首个PD-1/VEGF双抗）。头对头K药：mOS 30.8 vs 22.6月，HR=0.73，P=0.009；3项头对头III期PFS/OS双阳性",
       "verdict": "核心资产，国产FIC出海标杆"
      },
      {
       "co": "科伦博泰",
       "drug": "芦康沙妥珠单抗",
       "target": "TROP2 ADC",
       "indication": "晚期三阴乳腺癌、非小细胞肺癌、HR+乳腺癌等",
       "phase": "P3",
       "pos": 60,
       "peak": 120,
       "launch": "2029",
       "mcap": 1114.8,
       "conf": 100,
       "bic": "BIC潜力：TROP2 ADC赛道全球首个获批肺癌适应症之一；与吉利德Trodelvy、第一三共Dato-DXd同台竞争（研判）",
       "verdict": "ADC平台核心资产"
      },
      {
       "co": "恒瑞医药",
       "drug": "HRS-9531",
       "target": "GLP-1/GIP 双激动剂",
       "indication": "肥胖/体重管理、2型糖尿病",
       "phase": "P3",
       "pos": 60,
       "peak": 200,
       "launch": "2026",
       "mcap": 3229.0,
       "conf": 90,
       "bic": "me-better定位：对标礼来替尔泊肽(Mounjaro/Zepbound)，差异化在给药便利性与耐受性（研判）",
       "verdict": "代谢管线重磅储备"
      },
      {
       "co": "三生制药/三生国健",
       "drug": "SSGJ-707",
       "target": "PD-1/VEGF 双抗",
       "indication": "一线PD-L1+非小细胞肺癌、结直肠癌、小细胞肺癌、肝癌、尿路上皮癌",
       "phase": "P3",
       "pos": 60,
       "peak": 300,
       "launch": "2026",
       "mcap": 365.8,
       "conf": 100,
       "bic": "全球第二款进入III期的PD-1/VEGF双抗，获CDE突破性疗法认定+FDA IND；与依沃西同赛道竞速（研判）",
       "verdict": "BD价值已兑现， awaiting全球III期"
      },
      {
       "co": "百济神州",
       "drug": "泽布替尼",
       "target": "BTK 抑制剂",
       "indication": "慢性淋巴细胞白血病(CLL)、套细胞淋巴瘤(MCL)等B细胞肿瘤",
       "phase": "P3",
       "pos": 60,
       "peak": 80,
       "launch": "2026",
       "mcap": 4503.5,
       "conf": 100,
       "bic": "BIC：头对头击败伊布替尼(ALPINE)，全球BTK份额第一；已验证的全球化商业资产",
       "verdict": "国产创新药商业化天花板"
      },
      {
       "co": "迪哲医药",
       "drug": "舒沃替尼",
       "target": "EGFR exon20 插入突变抑制剂",
       "indication": "EGFR exon20插入突变非小细胞肺癌",
       "phase": "P3",
       "pos": 60,
       "peak": 90,
       "launch": "2026",
       "mcap": null,
       "conf": 90,
       "bic": "FIC潜力：全球首个获批治疗EGFR exon20插入NSCLC的口服TKI（研判）",
       "verdict": "FIC细分市场龙头"
      },
      {
       "co": "迪哲医药",
       "drug": "戈利昔替尼",
       "target": "JAK1 抑制剂",
       "indication": "外周T细胞淋巴瘤(PTCL)等",
       "phase": "P3",
       "pos": 60,
       "peak": 80,
       "launch": "2026",
       "mcap": null,
       "conf": 90,
       "bic": "FIC：全球首个获批PTCL的JAK1抑制剂（研判）",
       "verdict": "FIC罕见病资产"
      },
      {
       "co": "亚盛医药",
       "drug": "奥雷巴替尼",
       "target": "BCR-ABL 三代TKI",
       "indication": "慢性粒细胞白血病(CML，含T315I突变)",
       "phase": "P3",
       "pos": 60,
       "peak": 60,
       "launch": "2027",
       "mcap": null,
       "conf": 90,
       "bic": "BIC潜力：三代TKI，对T315I突变有效；已授权武田海外权益",
       "verdict": "出海验证的三代TKI"
      },
      {
       "co": "艾力斯",
       "drug": "伏美替尼",
       "target": "EGFR 三代TKI",
       "indication": "EGFR突变非小细胞肺癌(一线/二线)；exon20插入",
       "phase": "P3",
       "pos": 60,
       "peak": 90,
       "launch": "2026",
       "mcap": null,
       "conf": 90,
       "bic": "me-better：三代EGFR TKI，脑转移疗效突出（研判）",
       "verdict": "盈利型单品龙头"
      },
      {
       "co": "豪森药业(翰森)",
       "drug": "阿美替尼",
       "target": "EGFR 三代TKI",
       "indication": "EGFR突变非小细胞肺癌",
       "phase": "P3",
       "pos": 60,
       "peak": 90,
       "launch": "2026",
       "mcap": 2195.2,
       "conf": 90,
       "bic": "国产首个三代EGFR TKI；me-too/me-better（研判）",
       "verdict": "三代EGFR先发者"
      },
      {
       "co": "康诺亚",
       "drug": "CM310",
       "target": "IL-4Rα 单抗",
       "indication": "中重度特应性皮炎、哮喘、慢性鼻窦炎伴鼻息肉",
       "phase": "P3",
       "pos": 60,
       "peak": 80,
       "launch": "2026",
       "mcap": null,
       "conf": 90,
       "bic": "国产首个IL-4Rα单抗，对标赛诺菲度普利尤单抗(达必妥)；me-better定价优势（研判）",
       "verdict": "自免重磅炸弹候选"
      },
      {
       "co": "荣昌生物",
       "drug": "RC148",
       "target": "PD-1/VEGF 双抗(疑)",
       "indication": "实体瘤(具体适应症以临床登记为准)",
       "phase": "P3",
       "pos": 60,
       "peak": 300,
       "launch": "2027",
       "mcap": 560.7,
       "conf": 85,
       "bic": "早期资产，FIC/BIC待数据验证（研判）",
       "verdict": "BD驱动扭亏的新资产"
      },
      {
       "co": "百济神州",
       "drug": "替雷利珠单抗",
       "target": "PD-1 单抗",
       "indication": "多适应症(肺癌、肝癌、胃癌等)",
       "phase": "P3",
       "pos": 60,
       "peak": 150,
       "launch": "2027",
       "mcap": 4503.5,
       "conf": 100,
       "bic": "me-too PD-1，差异化在海外获批广度；已授权诺华海外权益",
       "verdict": "成熟PD-1现金牛"
      },
      {
       "co": "信达生物",
       "drug": "信迪利单抗",
       "target": "PD-1 单抗",
       "indication": "多适应症(肺癌、肝癌、胃癌等)",
       "phase": "P3",
       "pos": 60,
       "peak": 150,
       "launch": "2026",
       "mcap": 1605.8,
       "conf": 100,
       "bic": "me-too PD-1，医保准入领先；与礼来合作历史",
       "verdict": "成熟PD-1+平台型BD"
      },
      {
       "co": "恒瑞医药",
       "drug": "卡瑞利珠单抗",
       "target": "PD-1 单抗",
       "indication": "多适应症(肝癌、肺癌、食管癌等)",
       "phase": "P3",
       "pos": 60,
       "peak": 150,
       "launch": "2026",
       "mcap": 3229.0,
       "conf": 100,
       "bic": "me-too PD-1，肝细胞癌一线优势；RCCEP反应性皮肤毛细血管增生为特色不良事件（研判）",
       "verdict": "成熟PD-1现金牛"
      },
      {
       "co": "中国生物制药(正大天晴)",
       "drug": "安罗替尼",
       "target": "多靶点VEGFR/FGFR/PDGFR TKI",
       "indication": "非小细胞肺癌、软组织肉瘤、甲状腺癌等",
       "phase": "P3",
       "pos": 60,
       "peak": 90,
       "launch": "2026",
       "mcap": 1126.6,
       "conf": 100,
       "bic": "多靶点抗血管生成TKI，联合PD-1策略独特（研判）",
       "verdict": "成熟多靶点TKI"
      },
      {
       "co": "恒瑞医药",
       "drug": "阿得贝利单抗",
       "target": "PD-L1 单抗",
       "indication": "广泛期小细胞肺癌一线等",
       "phase": "P3",
       "pos": 60,
       "peak": 150,
       "launch": "2026",
       "mcap": 3229.0,
       "conf": 90,
       "bic": "国产PD-L1，SCLC一线差异化（研判）",
       "verdict": "SCLC差异化PD-L1"
      },
      {
       "co": "泽璟制药",
       "drug": "多纳非尼",
       "target": "多靶点VEGFR/PDGFR TKI",
       "indication": "肝细胞癌一线等",
       "phase": "P3",
       "pos": 60,
       "peak": 90,
       "launch": "2028",
       "mcap": null,
       "conf": 85,
       "bic": "me-better索拉非尼(DFL)，肝癌一线国产（研判）",
       "verdict": "肝癌一线me-better"
      }
     ],
     "note": "峰值销售为按靶点领域的基准情景假设（研判，可调），PoS 默认按临床阶段经验值（上市90%/III期60%/II期40%/I期25%），折现率默认10%。均为可调假设，非公司指引或预测。"
    },
    {
     "type": "expandtable",
     "id": "valExpand",
     "title": "估值锚点 + 催化风险（点击公司名展开，33家基准）",
     "subtitle": "子板块筛选 + 搜索 + 点击表头排序；点公司名展开完整催化/风险",
     "filterKey": "sub",
     "filterOpts": [
      {
       "label": "全部子板块",
       "value": ""
      },
      {
       "label": "CXO (5)",
       "value": "CXO"
      },
      {
       "label": "创新药/生物药 (11)",
       "value": "创新药/生物药"
      },
      {
       "label": "创新药/化药 (5)",
       "value": "创新药/化药"
      },
      {
       "label": "器械 (2)",
       "value": "器械"
      },
      {
       "label": "中药 (3)",
       "value": "中药"
      },
      {
       "label": "医药商业 (1)",
       "value": "医药商业"
      },
      {
       "label": "疫苗 (1)",
       "value": "疫苗"
      },
      {
       "label": "医疗服务 (1)",
       "value": "医疗服务"
      },
      {
       "label": "原料药/制剂 (1)",
       "value": "原料药/制剂"
      },
      {
       "label": "AI制药 (3)",
       "value": "AI制药"
      }
     ],
     "searchKeys": [
      "name",
      "code",
      "sub"
     ],
     "nameKey": "name",
     "detailKey": "detail",
     "columns": [
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "code",
       "label": "代码",
       "align": "left"
      },
      {
       "key": "sub",
       "label": "子板块",
       "align": "left"
      },
      {
       "key": "pe",
       "label": "PE",
       "unit": "×",
       "digits": 1
      },
      {
       "key": "mcap",
       "label": "总市值",
       "unit": "亿",
       "digits": 0
      },
      {
       "key": "ccy",
       "label": "币种",
       "align": "left"
      },
      {
       "key": "yoy",
       "label": "营收YoY",
       "unit": "%",
       "type": "pct",
       "digits": 1
      },
      {
       "key": "gm",
       "label": "毛利率",
       "unit": "%",
       "digits": 1
      }
     ],
     "rows": [
      {
       "rank": 1,
       "name": "药明康德",
       "code": "603259.SH",
       "market": "A",
       "sub": "CXO",
       "rev": 166.4,
       "yoy": 38.0,
       "gm": 63.3,
       "nm": 50.0,
       "np": 83.2,
       "chg": 0.64,
       "pe": 16.98,
       "mcap": 4495.3,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收166.4亿，同比38.0%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 16.98×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 2,
       "name": "百济神州",
       "code": "688235.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "rev": 127.7,
       "yoy": 26.8,
       "gm": 23.2,
       "nm": 21.8,
       "np": 27.8,
       "chg": -2.26,
       "pe": 70.616,
       "mcap": 4503.47,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>泽布替尼(百悦泽)</b>：2026-12-31 B-cell Malignanc（P3，来源ClinicalTrials.gov）"
         },
         {
          "html": "<b>替雷利珠单抗(百泽安)</b>：2027-01-30 Lung Cancer (NSC（P3，来源ClinicalTrials.gov）"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 70.616×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 3,
       "name": "恒瑞医药",
       "code": "600276.SH",
       "market": "A",
       "sub": "创新药/化药",
       "rev": 89.5,
       "yoy": 20.6,
       "gm": 31.0,
       "nm": 27.4,
       "np": 24.6,
       "chg": -0.27,
       "pe": 36.36,
       "mcap": 3229.0,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>HRS-9531</b>：2026-01-21 Diabetes Mellitu（P3，来源ClinicalTrials.gov）"
         },
         {
          "html": "<b>卡瑞利珠单抗(艾瑞卡)</b>：2026-03-01 Non-Small-Cell L（P3，来源ClinicalTrials.gov）"
         },
         {
          "html": "<b>阿得贝利单抗(艾瑞利)</b>：2026-10 Advanced Hepatoc（P3，来源ClinicalTrials.gov）"
         },
         {
          "html": "<b>BD兑现</b>：百时美施贵宝(BMS)，首付6.0亿美元，里程碑待达成"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 36.36×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 4,
       "name": "迈瑞医疗",
       "code": "300760.SZ",
       "market": "A",
       "sub": "器械",
       "rev": 93.5,
       "yoy": 2.9,
       "gm": 30.8,
       "nm": 25.5,
       "np": 23.9,
       "chg": 1.14,
       "pe": 29.255,
       "mcap": 2267.16,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收93.5亿，同比2.9%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 29.255×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 5,
       "name": "翰森制药",
       "code": "03692.HK",
       "market": "HK",
       "sub": "创新药/化药",
       "rev": 150.3,
       "yoy": 22.6,
       "gm": 90.0,
       "nm": 37.0,
       "np": 55.6,
       "chg": -0.93,
       "pe": 28.548,
       "mcap": 2195.22,
       "ccy": "HKD",
       "period": "2025年报",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>阿美替尼</b>：2026-05 Non-small Cell L（P3，来源ClinicalTrials.gov）"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 28.548×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 6,
       "name": "药明生物",
       "code": "02269.HK",
       "market": "HK",
       "sub": "CXO",
       "rev": 217.9,
       "yoy": 16.7,
       "gm": 46.0,
       "nm": 22.5,
       "np": 49.1,
       "chg": -1.44,
       "pe": 32.162,
       "mcap": 1855.37,
       "ccy": "HKD",
       "period": "2025年报",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2025年报营收217.9亿，同比16.7%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 32.162×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 7,
       "name": "信达生物",
       "code": "01801.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "rev": 130.4,
       "yoy": 38.4,
       "gm": 86.5,
       "nm": 6.2,
       "np": 8.1,
       "chg": -1.08,
       "pe": 113.115,
       "mcap": 1605.75,
       "ccy": "HKD",
       "period": "2025年报",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>信迪利单抗(达伯舒)</b>：2026-06-01 Gastric Neoplasm（P3，来源ClinicalTrials.gov）"
         },
         {
          "html": "<b>BD兑现</b>：礼来，首付未披露，里程碑待达成"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 113.115×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 8,
       "name": "中国生物制药",
       "code": "01177.HK",
       "market": "HK",
       "sub": "创新药/化药",
       "rev": 318.3,
       "yoy": 10.3,
       "gm": 82.1,
       "nm": 7.4,
       "np": 23.4,
       "chg": 0.5,
       "pe": 41.02,
       "mcap": 1126.58,
       "ccy": "HKD",
       "period": "2025年报",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>安罗替尼(福可维)</b>：2026-09 Small Cell Lung （P3，来源ClinicalTrials.gov）"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 41.02×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 9,
       "name": "科伦博泰生物",
       "code": "06990.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "rev": 20.6,
       "yoy": 6.5,
       "gm": 71.9,
       "nm": -18.6,
       "np": -3.8,
       "chg": -1.6,
       "pe": 640.659,
       "mcap": 1114.81,
       "ccy": "HKD",
       "period": "2025年报",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>芦康沙妥珠单抗(SKB264/sac-TMT)</b>：2029-01-12 Non-small Cell L（P3，来源ClinicalTrials.gov）"
         },
         {
          "html": "<b>BD兑现</b>：默沙东，首付1.75亿美元，里程碑待达成"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 640.659×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 10,
       "name": "百利天恒",
       "code": "688506.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "rev": 19.1,
       "yoy": 0.6,
       "gm": 57.4,
       "nm": 48.9,
       "np": 9.3,
       "chg": 0.57,
       "pe": -85.728,
       "mcap": 1083.79,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>BD兑现</b>：百时美施贵宝(BMS)，首付8.0亿美元，里程碑待达成"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE -85.728×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 11,
       "name": "云南白药",
       "code": "000538.SZ",
       "market": "A",
       "sub": "中药",
       "rev": 103.7,
       "yoy": 10.4,
       "gm": 12.4,
       "nm": 10.8,
       "np": 11.2,
       "chg": -0.33,
       "pe": 19.794,
       "mcap": 1029.16,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收103.7亿，同比10.4%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 19.794×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 12,
       "name": "联影医疗",
       "code": "688271.SH",
       "market": "A",
       "sub": "器械",
       "rev": 35.3,
       "yoy": 24.1,
       "gm": 2.3,
       "nm": 3.9,
       "np": 1.4,
       "chg": 3.11,
       "pe": 55.154,
       "mcap": 984.13,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收35.3亿，同比24.1%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 55.154×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 13,
       "name": "石药集团",
       "code": "01093.HK",
       "market": "HK",
       "sub": "创新药/化药",
       "rev": 64.7,
       "yoy": -7.8,
       "gm": 66.0,
       "nm": 13.3,
       "np": 8.6,
       "chg": -1.05,
       "pe": 11.228,
       "mcap": 974.22,
       "ccy": "HKD",
       "period": "2026中报",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>BD兑现</b>：阿斯利康，首付12.0亿美元，里程碑待达成"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 11.228×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 14,
       "name": "康方生物",
       "code": "09926.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "rev": 30.6,
       "yoy": 43.9,
       "gm": 78.7,
       "nm": -36.4,
       "np": -11.1,
       "chg": -1.59,
       "pe": -73.372,
       "mcap": 816.91,
       "ccy": "HKD",
       "period": "2025年报",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>依沃西单抗(AK112)</b>：2027-05 Non-Small Cell L（P3，来源ClinicalTrials.gov）"
         },
         {
          "html": "<b>BD兑现</b>：Summit Therapeutics，首付5.0亿美元，里程碑待达成"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE -73.372×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 15,
       "name": "康龙化成",
       "code": "300759.SZ",
       "market": "A",
       "sub": "CXO",
       "rev": 44.1,
       "yoy": 20.9,
       "gm": 13.9,
       "nm": 11.3,
       "np": 5.0,
       "chg": -2.38,
       "pe": 45.565,
       "mcap": 806.2,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收44.1亿，同比20.9%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 45.565×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 16,
       "name": "科伦药业",
       "code": "002422.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "rev": 42.7,
       "yoy": 1.9,
       "gm": 10.0,
       "nm": 7.9,
       "np": 3.4,
       "chg": -2.12,
       "pe": 36.661,
       "mcap": 721.42,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>芦康沙妥珠单抗(SKB264/sac-TMT)</b>：2029-01-12 Non-small Cell L（P3，来源ClinicalTrials.gov）"
         },
         {
          "html": "<b>BD兑现</b>：默沙东，首付1.75亿美元，里程碑待达成"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 36.661×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 17,
       "name": "复星医药",
       "code": "600196.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "rev": 100.2,
       "yoy": 1.4,
       "gm": 12.9,
       "nm": 9.4,
       "np": 9.5,
       "chg": 0.71,
       "pe": 16.268,
       "mcap": 571.74,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收100.2亿，同比1.4%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 16.268×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 18,
       "name": "荣昌生物",
       "code": "688331.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "rev": 9.1,
       "yoy": 46.4,
       "gm": 67.1,
       "nm": 67.1,
       "np": 6.1,
       "chg": -1.08,
       "pe": 8.581,
       "mcap": 560.7,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>RC148</b>：2027-05-12 Colorectal (Colo（P3，来源ClinicalTrials.gov）"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 8.581×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 19,
       "name": "凯莱英",
       "code": "002821.SZ",
       "market": "A",
       "sub": "CXO",
       "rev": 17.9,
       "yoy": 24.0,
       "gm": 20.2,
       "nm": 18.6,
       "np": 3.3,
       "chg": -2.18,
       "pe": 43.079,
       "mcap": 510.35,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收17.9亿，同比24.0%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 43.079×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 20,
       "name": "上海医药",
       "code": "601607.SH",
       "market": "A",
       "sub": "医药商业",
       "rev": 754.9,
       "yoy": 2.7,
       "gm": 2.5,
       "nm": 1.4,
       "np": 10.8,
       "chg": 0.92,
       "pe": 11.81,
       "mcap": 609.65,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收754.9亿，同比2.7%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 11.81×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 21,
       "name": "华东医药",
       "code": "000963.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "rev": 109.5,
       "yoy": -0.3,
       "gm": 9.6,
       "nm": 8.3,
       "np": 9.1,
       "chg": -0.89,
       "pe": 12.503,
       "mcap": 430.02,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收109.5亿，同比-0.3%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 12.503×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 22,
       "name": "诺诚健华",
       "code": "688428.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "rev": 9.6,
       "yoy": 150.6,
       "gm": 42.9,
       "nm": 42.5,
       "np": 4.1,
       "chg": -2.67,
       "pe": 30.818,
       "mcap": 419.95,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收9.6亿，同比150.6%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 30.818×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 23,
       "name": "智飞生物",
       "code": "300122.SZ",
       "market": "A",
       "sub": "疫苗",
       "rev": 25.1,
       "yoy": -7.4,
       "gm": 4.4,
       "nm": 5.0,
       "np": 1.3,
       "chg": -4.98,
       "pe": -2.336,
       "mcap": 328.91,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "腾讯行情缓存(2026-12-11)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收25.1亿，同比-7.4%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE -2.336×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 24,
       "name": "三生制药",
       "code": "01530.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "rev": 177.0,
       "yoy": 94.3,
       "gm": 92.4,
       "nm": 47.9,
       "np": 84.8,
       "chg": -3.45,
       "pe": 3.842,
       "mcap": 365.83,
       "ccy": "HKD",
       "period": "2025年报",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>SSGJ-707</b>：2026-02-01 Advanced Non-Sma（P3，来源ClinicalTrials.gov）"
         },
         {
          "html": "<b>BD兑现</b>：辉瑞，首付12.5亿美元，里程碑待达成"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 3.842×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 25,
       "name": "片仔癀",
       "code": "600436.SH",
       "market": "A",
       "sub": "中药",
       "rev": 17.8,
       "yoy": -13.9,
       "gm": 9.3,
       "nm": 11.0,
       "np": 1.9,
       "chg": -2.22,
       "pe": 64.411,
       "mcap": 848.32,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收17.8亿，同比-13.9%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 64.411×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 26,
       "name": "华润三九",
       "code": "000999.SZ",
       "market": "A",
       "sub": "中药",
       "rev": 64.0,
       "yoy": -10.9,
       "gm": 10.3,
       "nm": 7.6,
       "np": 4.9,
       "chg": 0.71,
       "pe": 13.931,
       "mcap": 449.34,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收64.0亿，同比-10.9%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 13.931×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 27,
       "name": "爱尔眼科",
       "code": "300015.SZ",
       "market": "A",
       "sub": "医疗服务",
       "rev": 64.0,
       "yoy": 7.1,
       "gm": 21.7,
       "nm": 14.7,
       "np": 9.4,
       "chg": 0.98,
       "pe": 35.555,
       "mcap": 861.28,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收64.0亿，同比7.1%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 35.555×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 28,
       "name": "新和成",
       "code": "002001.SZ",
       "market": "A",
       "sub": "原料药/制剂",
       "rev": 61.0,
       "yoy": 10.1,
       "gm": 35.2,
       "nm": 30.4,
       "np": 18.6,
       "chg": 1.03,
       "pe": 10.71,
       "mcap": 783.11,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收61.0亿，同比10.1%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 10.71×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 29,
       "name": "海思科",
       "code": "002653.SZ",
       "market": "A",
       "sub": "创新药/化药",
       "rev": 18.7,
       "yoy": 44.3,
       "gm": 28.7,
       "nm": 28.0,
       "np": 5.3,
       "chg": -0.1,
       "pe": 51.531,
       "mcap": 671.7,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收18.7亿，同比44.3%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE 51.531×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 30,
       "name": "泰格医药",
       "code": "300347.SZ",
       "market": "A",
       "sub": "CXO",
       "rev": 20.8,
       "yoy": 17.4,
       "gm": 4.3,
       "nm": 6.8,
       "np": 1.4,
       "chg": -2.56,
       "pe": -86.004,
       "mcap": 347.87,
       "ccy": "CNY",
       "period": "2026Q3单季",
       "px_src": "富途Futu(延时)",
       "src_note": "",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2026Q3单季营收20.8亿，同比17.4%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE -86.004×，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 31,
       "name": "晶泰控股",
       "code": "02228.HK",
       "market": "HK",
       "sub": "AI制药",
       "rev": 8.0,
       "yoy": 201.2,
       "gm": null,
       "nm": 15.4,
       "np": 1.2,
       "chg": -3.67,
       "pe": null,
       "mcap": 203.23,
       "ccy": "CNY",
       "period": "2025年报",
       "px_src": "公开报道市值口径(2026-12)",
       "src_note": "营收8.03亿元(+201.2%)、归母净利1.24亿元，首次全年盈利（经调整2.58亿元）。市值约413亿港元为公开报道近似口径，PE待实时行情核验。",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2025年报营收8.0亿，同比201.2%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE为负/亏损，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 32,
       "name": "英矽智能",
       "code": "03696.HK",
       "market": "HK",
       "sub": "AI制药",
       "rev": 4.4,
       "yoy": -34.5,
       "gm": null,
       "nm": null,
       "np": -27.5,
       "chg": -0.67,
       "pe": null,
       "mcap": 191.3,
       "ccy": "USD",
       "period": "2025年报",
       "px_src": "公开报道市值口径(2026-12)",
       "src_note": "营收5623.9万美元(-34.5%)、净亏损3.52亿美元；2025-12-30港股上市。财报币种美元，市值约196亿港元为公开报道近似口径，亏损不展示PE。",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2025年报营收4.4亿，同比-34.5%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE为负/亏损，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      },
      {
       "rank": 33,
       "name": "剂泰科技",
       "code": "07666.HK",
       "market": "HK",
       "sub": "AI制药",
       "rev": 1.1,
       "yoy": 6900.0,
       "gm": 98.2,
       "nm": null,
       "np": -3.9,
       "chg": 0.35,
       "pe": null,
       "mcap": 84.53,
       "ccy": "CNY",
       "period": "2025年报",
       "px_src": "IPO首日收盘市值(2026-05-13)及公开报道",
       "src_note": "营收1.05亿元(主要MTS-004首付款，同比近70倍)、年内亏损3.92亿元、经调整亏损1.8亿元、研发2.7亿元、毛利率98.2%。IPO首日市值274亿港元，尚未盈利不展示PE。",
       "detail": {
        "catalysts": [
         {
          "html": "<b>业绩</b>：2025年报营收1.1亿，同比6900.0%"
         },
         {
          "html": "<b>政策</b>：2026版医保目录2027-01-01执行，创新药准入节奏稳定"
         }
        ],
        "risks": [
         {
          "html": "<b>临床失败</b>：关键III期读出未达终点将直接下修管线估值；登记数≠成功概率"
         },
         {
          "html": "<b>BD落空</b>：里程碑未达成或合作终止，潜在总额需按概率折现"
         },
         {
          "html": "<b>地缘</b>：COINS Act/BIOSECURE若落地，NewCo与中小Biotech融资承压"
         },
         {
          "html": "<b>集采/降价</b>：仿制药与大品种医保谈判价格承压；PE为负/亏损，估值波动放大"
         }
        ],
        "note": "催化/风险为基于公开数据的研究研判，非公司披露；事实型事件见「政策·事件·学术会议」与「出海BD」页。"
       }
      }
     ],
     "csv": true,
     "note": "行情/财务/估值来源：富途futu CLI（2026-12-11）；催化/风险为研究研判，非公司披露。"
    },
    {
     "type": "comparator",
     "id": "cmp",
     "title": "标的并排比较器",
     "subtitle": "选择核心33家中两家公司对比财务与行情",
     "note": "数据来自核心33家基准表；下拉切换，无模拟数值。"
    },
    {
     "type": "table",
     "title": "可比交易估值（首付款占比）",
     "subtitle": "真实交易：首付款÷潜在总额；用于校准 BD 定价与首付比例",
     "columns": [
      {
       "key": "date",
       "label": "日期",
       "align": "left"
      },
      {
       "key": "co",
       "label": "授权方",
       "align": "left"
      },
      {
       "key": "partner",
       "label": "受让方",
       "align": "left"
      },
      {
       "key": "asset",
       "label": "品种",
       "align": "left"
      },
      {
       "key": "upfront",
       "label": "首付款",
       "unit": "亿$",
       "digits": 1
      },
      {
       "key": "total",
       "label": "潜在总额",
       "unit": "亿$",
       "digits": 0
      },
      {
       "key": "ratio",
       "label": "首付占比",
       "unit": "%",
       "digits": 1
      },
      {
       "key": "royalty",
       "label": "分成",
       "align": "left"
      }
     ],
     "rows": [
      {
       "date": "2026-01-30",
       "co": "石药集团",
       "partner": "阿斯利康",
       "asset": "长效多肽平台(SYH2082 GLP-1/GIPR双激动剂等",
       "upfront": 12.0,
       "total": 185.0,
       "ratio": 6.5,
       "royalty": "最高双位数",
       "modality": "多肽/减重",
       "src": "石药公告/每日经济新闻/求实药社 2026-01-30"
      },
      {
       "date": "2026-05-12",
       "co": "恒瑞医药",
       "partner": "百时美施贵宝(BMS)",
       "asset": "13款早期项目(4肿瘤血液+4免疫+5共研)",
       "upfront": 6.0,
       "total": 152.0,
       "ratio": 3.9,
       "royalty": "分梯度",
       "modality": "多领域早期管线",
       "src": "恒瑞公告/新华网 2026-05-12"
      },
      {
       "date": "2025-05-20",
       "co": "三生制药/三生国健",
       "partner": "辉瑞",
       "asset": "SSGJ-707(PD-1/VEGF双抗)",
       "upfront": 12.5,
       "total": 60.5,
       "ratio": 20.7,
       "royalty": "梯度双位数",
       "modality": "双抗",
       "src": "三生公告/环球网/观察者网 2025-05"
      },
      {
       "date": "2022-12-06",
       "co": "康方生物",
       "partner": "Summit Therapeutics",
       "asset": "依沃西AK112(PD-1/VEGF双抗)",
       "upfront": 5.0,
       "total": 50.0,
       "ratio": 10.0,
       "royalty": "低个位数~双位数",
       "modality": "双抗(FIC)",
       "src": "康方公告/WCLC 2026/百度百科"
      },
      {
       "date": "2026-09-29",
       "co": "恒瑞医药",
       "partner": "诺和诺德",
       "asset": "HRS-1596(GLP-1/GIP口服双激动剂)",
       "upfront": 3.0,
       "total": 26.0,
       "ratio": 11.5,
       "royalty": "分梯度",
       "modality": "口服多肽/减重",
       "src": "恒瑞公告/36氪/百度百科 2026-09"
      },
      {
       "date": "2022-2025",
       "co": "科伦博泰",
       "partner": "默沙东",
       "asset": "sac-TMT(SKB264,TROP2 ADC)等多项AD",
       "upfront": 1.75,
       "total": 100.0,
       "ratio": 1.8,
       "royalty": "最高双位数",
       "modality": "ADC",
       "src": "科伦博泰公告/默沙东公开资料"
      },
      {
       "date": "2023-12-11",
       "co": "百利天恒/SystImmune",
       "partner": "百时美施贵宝(BMS)",
       "asset": "BL-B01D1(EGFR×HER3双抗ADC)",
       "upfront": 8.0,
       "total": 84.0,
       "ratio": 9.5,
       "royalty": "分级",
       "modality": "双抗ADC(FIC)",
       "src": "百利天恒公告/BMS 2023-12"
      },
      {
       "date": "2026-02",
       "co": "信达生物",
       "partner": "礼来",
       "asset": "肿瘤/免疫早期全球联合研发(全新分子)",
       "upfront": null,
       "total": 88.5,
       "ratio": null,
       "royalty": "—",
       "modality": "早期平台合作",
       "src": "新华社/经济观察报 2026-02/05"
      },
      {
       "date": "2025",
       "co": "信达生物",
       "partner": "武田制药",
       "asset": "战略合作(Co-Co模式)",
       "upfront": null,
       "total": 114.0,
       "ratio": null,
       "royalty": "40/60成本利润分担",
       "modality": "平台/多项目",
       "src": "经济观察报 2026-02"
      },
      {
       "date": "2026-05",
       "co": "信达生物",
       "partner": "辉瑞",
       "asset": "12项肿瘤药物研发",
       "upfront": 6.5,
       "total": 105.0,
       "ratio": 6.2,
       "royalty": "美欧共商业化分享利润",
       "modality": "多项目Co-Co",
       "src": "观察者网 2026-12"
      },
      {
       "date": "2025-07",
       "co": "恒瑞医药",
       "partner": "GSK",
       "asset": "HRS-9821(PDE3/4抑制剂)+11早期项目",
       "upfront": 5.0,
       "total": 125.0,
       "ratio": 4.0,
       "royalty": "分梯度",
       "modality": "呼吸/早期管线",
       "src": "经济观察报 2026-02"
      },
      {
       "date": "2026",
       "co": "舶望制药",
       "partner": "诺华",
       "asset": "小核酸(siRNA)药物(两轮合作)",
       "upfront": 3.45,
       "total": null,
       "ratio": null,
       "royalty": "—",
       "modality": "siRNA",
       "src": "观察者网 2026-12"
      },
      {
       "date": "2026-07",
       "co": "石药集团",
       "partner": "阿斯利康",
       "asset": "siRNA药物发现平台(肾脏疾病靶点)",
       "upfront": 0.3,
       "total": 17.7,
       "ratio": 1.7,
       "royalty": "—",
       "modality": "siRNA",
       "src": "爱企查/石药公告 2026-07"
      }
     ],
     "note": "首付占比=（首付款÷潜在总额）×100%，真实计算。首付款占比越高，交易确定性/买方诚意越强；低占比+高总额里程碑多为\"画饼\"型，需按概率折现。来源：公司公告/权威媒体转引。"
    }
   ]
  },
  {
   "id": "pipeline",
   "label": "研发管线",
   "hero": {
    "eyebrow": "PIPELINE · CORE 30",
    "title": "研发管线 <em>核心33家 · 可筛选浏览</em>",
    "lead": "以33家核心公司为基准组织管线：可按公司或药物/靶点/适应症筛选，点击公司展开其完整管线。重点资产含适应症、阶段、NCT、关键读出与BD；事实与研判分离。未逐项登记的管线已标注为公开信息口径。",
    "kpis": [
     {
      "label": "覆盖公司",
      "num": 33,
      "unit": "家"
     },
     {
      "label": "管线条目",
      "num": 42,
      "unit": "项"
     },
     {
      "label": "重点深度资产",
      "num": 18,
      "unit": "个"
     }
    ]
   },
   "blocks": [
    {
     "type": "pipeexplorer",
     "id": "pipeExp",
     "title": "创新药管线浏览器 <em>20家有自有管线 · 可筛选浏览</em>",
     "subtitle": "20家有创新药管线的核心公司：每家最多5条(按重要性排序) + 销售额/预计读出(CT.gov) + 搜索 + 点击展开 + CSV导出",
     "companies": [
      {
       "co": "恒瑞医药",
       "n": 5,
       "assets": [
        {
         "drug": "卡瑞利珠单抗(艾瑞卡)",
         "target": "PD-1单抗",
         "indication": "肝癌/肺癌/食管癌等",
         "stage": "已上市，广泛III期",
         "phase": "P3",
         "nct": "NCT06654413",
         "bd": "登记658项研究",
         "verdict": "成熟PD-1现金牛",
         "src": "恒瑞年报/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：已上市(公司2026H1销售商品139.48亿元) ｜ 预计读出：2027-05-01 晚期肝癌 III期(CT.gov)"
        },
        {
         "drug": "阿得贝利单抗(艾瑞利)",
         "target": "PD-L1单抗",
         "indication": "小细胞肺癌等",
         "stage": "已上市+III期",
         "phase": "P3",
         "nct": "NCT06648681",
         "bd": "—",
         "verdict": "SCLC差异化PD-L1",
         "src": "恒瑞公告",
         "conf": 100,
         "readout": "销售：已上市(公司2026H1销售商品139.48亿元) ｜ 预计读出：2027-08-01 局限期SCLC III期(CT.gov)"
        },
        {
         "drug": "SHR-A1811(瑞康曲妥珠单抗)",
         "target": "HER2 ADC",
         "indication": "HER2+乳腺癌等",
         "stage": "上市+III期",
         "phase": "P3",
         "nct": "NCT06356142",
         "bd": "—",
         "verdict": "国产HER2 ADC重磅",
         "src": "恒瑞公告/NMPA",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露 ｜ 读出：暂无公开时点(上市+III期)"
        },
        {
         "drug": "HRS-9531",
         "target": "GLP-1/GIP双激动剂",
         "indication": "肥胖/2型糖尿病",
         "stage": "III期",
         "phase": "P3",
         "nct": "NCT06976608",
         "bd": "GLP-1赛道MNC争抢，具出海潜力（研判）",
         "verdict": "代谢管线重磅储备",
         "src": "恒瑞公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "预计读出：2026-12 OSA/肥胖 III期(CT.gov)"
        },
        {
         "drug": "HRS-1596",
         "target": "GLP-1/GIP口服双激动剂",
         "indication": "减重/糖尿病",
         "stage": "I期",
         "phase": "P1",
         "nct": "",
         "bd": "授权诺和诺德，首付3亿美元/总额26亿",
         "verdict": "口服GLP-1已兑现BD",
         "src": "恒瑞公告",
         "conf": 100,
         "readout": "读出：暂无公开时点(I期)"
        }
       ]
      },
      {
       "co": "百济神州",
       "n": 5,
       "assets": [
        {
         "drug": "泽布替尼(百悦泽)",
         "target": "BTK抑制剂",
         "indication": "CLL/MCL等B细胞肿瘤",
         "stage": "全球上市，多适应症III期",
         "phase": "P3",
         "nct": "NCT06844122",
         "bd": "自主全球化；美国2026H1销售113.9亿元",
         "verdict": "国产创新药商业化天花板",
         "src": "百济财报/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：2026H1全球销售161.27亿元(+28.7%)，BTK全球份额34.06% ｜ 预计读出：2026-12-31 B细胞恶性肿瘤 III期(CT.gov)"
        },
        {
         "drug": "替雷利珠单抗(百泽安)",
         "target": "PD-1单抗",
         "indication": "肺癌/肝癌/胃癌等",
         "stage": "全球上市，广泛III期",
         "phase": "P3",
         "nct": "NCT06763449",
         "bd": "2021授权诺华，首付6.5亿美元",
         "verdict": "成熟PD-1现金牛",
         "src": "百济财报",
         "conf": 100,
         "readout": "销售：2026H1销售29.84亿元(百泽安) ｜ 预计读出：2027-01-30 NSCLC III期(CT.gov)"
        },
        {
         "drug": "安加维(地舒单抗)/倍利妥",
         "target": "RANKL/CD3×CD19",
         "indication": "骨相关事件/ALL",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "安加维2026H1销售13.4亿元",
         "verdict": "引进品种补充实体瘤外管线",
         "src": "百济财报2026中报",
         "conf": 100,
         "readout": "销售：2026H1销售13.40亿元"
        },
        {
         "drug": "Sonrotoclax(BGB-11417)",
         "target": "BCL2抑制剂",
         "indication": "CLL/AML",
         "stage": "III期",
         "phase": "P3",
         "nct": "NCT06073821",
         "bd": "—",
         "verdict": "下一代BCL2抑制剂",
         "src": "百济公告/ClinicalTrials.gov",
         "conf": 90,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "BGB-16673(BTK CDAC)",
         "target": "BTK降解剂",
         "indication": "复发难治B细胞肿瘤",
         "stage": "II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "下一代BTK降解剂，接力泽布替尼",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(II期)"
        }
       ]
      },
      {
       "co": "康方生物",
       "n": 5,
       "assets": [
        {
         "drug": "依沃西单抗(AK112)",
         "target": "PD-1/VEGF双抗",
         "indication": "NSCLC一线/多适应症",
         "stage": "上市+全球III期",
         "phase": "P3",
         "nct": "NCT06767514",
         "bd": "授权Summit，首付5亿美元/总额50亿美元",
         "verdict": "国产FIC出海标杆",
         "src": "康方公告/WCLC/柳叶刀",
         "conf": 100,
         "readout": "销售：2026年获批放量期(公司2025营收30.6亿港元) ｜ 预计读出：2027-05 NSCLC III期(CT.gov)"
        },
        {
         "drug": "卡度尼利单抗(AK104)",
         "target": "PD-1/CTLA-4双抗",
         "indication": "宫颈癌/胃癌等",
         "stage": "已上市+III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "全球首个双免疫检查点双抗",
         "src": "康方公告",
         "conf": 100,
         "readout": "销售：已上市销售(公司2025营收30.6亿港元) ｜ 读出：暂无公开时点(已上市+III期)"
        },
        {
         "drug": "AK101(IL-12/23单抗)",
         "target": "IL-12/23单抗",
         "indication": "银屑病/IBD",
         "stage": "已上市/III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "自免管线",
         "src": "康方公告/NMPA",
         "conf": 90,
         "readout": "销售：已上市，单品额未单独披露 ｜ 读出：暂无公开时点(已上市/III期)"
        },
        {
         "drug": "AK109(VEGFR2单抗)",
         "target": "VEGFR2",
         "indication": "胃癌/结直肠癌",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "抗血管生成管线",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "AK117(CD47单抗)",
         "target": "CD47单抗",
         "indication": "肿瘤",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "CD47赛道储备",
         "src": "康方公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(III期)"
        }
       ]
      },
      {
       "co": "科伦博泰生物",
       "n": 5,
       "assets": [
        {
         "drug": "芦康沙妥珠单抗(SKB264/sac-TMT)",
         "target": "TROP2 ADC",
         "indication": "TNBC/肺癌等",
         "stage": "已上市(TNBC)+多项III期",
         "phase": "P3",
         "nct": "NCT06081920",
         "bd": "授权默沙东，首付1.75亿美元/总额超100亿",
         "verdict": "ADC平台核心资产",
         "src": "科伦博泰公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露 ｜ 预计读出：2029-01-12 NSCLC III期(CT.gov)"
        },
        {
         "drug": "A400(RET抑制剂)",
         "target": "选择性RET抑制剂",
         "indication": "RET融合NSCLC",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "精准治疗品种",
         "src": "科伦博泰公告/NMPA",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "A166(HER2 ADC)",
         "target": "HER2 ADC",
         "indication": "HER2+乳腺癌",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "HER2 ADC 差异化",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "SKB378(KAT6抑制剂)",
         "target": "KAT6抑制剂",
         "indication": "乳腺癌等",
         "stage": "I/II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "早期创新管线",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(I/II期)"
        },
        {
         "drug": "SKB315(CLDN18.2 ADC)",
         "target": "CLDN18.2 ADC",
         "indication": "胃癌/胰腺癌",
         "stage": "I/II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "CLDN18.2 ADC储备",
         "src": "科伦博泰公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(I/II期)"
        }
       ]
      },
      {
       "co": "三生制药",
       "n": 4,
       "assets": [
        {
         "drug": "益比奥/特比澳(促红素/TPO)",
         "target": "EPO/TPO",
         "indication": "贫血/血小板减少",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "血液领域现金牛",
         "src": "公司年报",
         "conf": 100,
         "readout": "销售：血液领域成熟品种(公司2025营收177亿港元)"
        },
        {
         "drug": "赛普汀(HER2单抗)等",
         "target": "HER2单抗",
         "indication": "乳腺癌",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "肿瘤商业化品种",
         "src": "公司年报",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "益赛普(依那西普)",
         "target": "TNF-α受体融合蛋白",
         "indication": "类风湿/强直",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "自免成熟品种",
         "src": "三生年报",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "SSGJ-707(PD-1/VEGF双抗)",
         "target": "PD-1/VEGF双抗",
         "indication": "NSCLC等",
         "stage": "III期(全球多中心)",
         "phase": "P3",
         "nct": "NCT06867262",
         "bd": "授权辉瑞，首付12.5亿美元/总额60.5亿美元",
         "verdict": "BD价值已兑现",
         "src": "公司公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "预计读出：2026-02-01 晚期NSCLC III期(CT.gov)"
        }
       ]
      },
      {
       "co": "翰森制药",
       "n": 5,
       "assets": [
        {
         "drug": "阿美替尼(豪森)",
         "target": "三代EGFR抑制剂",
         "indication": "EGFR突变NSCLC",
         "stage": "已上市+多项III期",
         "phase": "P3",
         "nct": "NCT06807423",
         "bd": "—",
         "verdict": "三代EGFR先发者",
         "src": "公司年报/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：已上市放量(公司2025营收150.3亿港元) ｜ 预计读出：2028-12-31 Brain Metastases III期(CT.gov)"
        },
        {
         "drug": "HS-20093(B7-H3 ADC)",
         "target": "B7-H3 ADC",
         "indication": "肺癌/骨肉瘤等",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "B7-H3 ADC 第一梯队",
         "src": "翰森公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "HS-20089(B7-H4 ADC)",
         "target": "B7-H4 ADC",
         "indication": "卵巢癌/乳腺癌",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "B7-H4 ADC第一梯队",
         "src": "翰森公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "HS-10382(BCR-ABL抑制剂)",
         "target": "BCR-ABL TKI",
         "indication": "CML",
         "stage": "II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "血液肿瘤管线",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(II期)"
        },
        {
         "drug": "EGFR/c-Met双抗ADC",
         "target": "EGFR/c-Met ADC",
         "indication": "实体瘤",
         "stage": "I期",
         "phase": "P1",
         "nct": "",
         "bd": "授权拜耳，总包32.5亿美元（新闻页2026-11-25）",
         "verdict": "双抗ADC出海新资产",
         "src": "翰森公告2026-11",
         "conf": 100,
         "readout": "读出：暂无公开时点(I期)"
        }
       ]
      },
      {
       "co": "荣昌生物",
       "n": 5,
       "assets": [
        {
         "drug": "维迪西妥单抗(爱地希)",
         "target": "HER2 ADC",
         "indication": "胃癌/尿路上皮癌",
         "stage": "已上市+多项III期",
         "phase": "P3",
         "nct": "NCT07093866",
         "bd": "授权Seagen/辉瑞，首付2亿美元",
         "verdict": "国产ADC出海先驱",
         "src": "荣昌公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：公司2026H1销售商品13.47亿元(含维迪西妥+泰它西普) ｜ 读出：暂无公开时点(已上市+多项III期)"
        },
        {
         "drug": "泰它西普(泰爱)",
         "target": "BLyS/APRIL双靶点",
         "indication": "SLE/类风湿等自免",
         "stage": "已上市+III期",
         "phase": "P3",
         "nct": "NCT07355257",
         "bd": "—",
         "verdict": "全球首个双靶点自免生物药",
         "src": "荣昌公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：公司2026H1销售商品13.47亿元(含维迪西妥+泰它西普) ｜ 读出：暂无公开时点(已上市+III期)"
        },
        {
         "drug": "RC148",
         "target": "PD-1/VEGF双抗",
         "indication": "实体瘤",
         "stage": "I/II期",
         "phase": "P2",
         "nct": "NCT06856418",
         "bd": "纳入Vor Bio许可协议，首付5600万美元（2026-11）",
         "verdict": "BD驱动新资产",
         "src": "荣昌公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "预计读出：2027-05-12 结直肠癌 III期(CT.gov)"
        },
        {
         "drug": "RC88(MSLN ADC)",
         "target": "MSLN ADC",
         "indication": "卵巢癌/肺癌",
         "stage": "I/II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "ADC平台延伸",
         "src": "荣昌公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(I/II期)"
        },
        {
         "drug": "RC108(c-Met ADC)",
         "target": "c-Met ADC",
         "indication": "实体瘤",
         "stage": "I/II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "ADC平台延伸",
         "src": "荣昌公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(I/II期)"
        }
       ]
      },
      {
       "co": "信达生物",
       "n": 5,
       "assets": [
        {
         "drug": "信迪利单抗(达伯舒)",
         "target": "PD-1单抗",
         "indication": "肺癌/肝癌/淋巴瘤等",
         "stage": "已上市，广泛III期",
         "phase": "P3",
         "nct": "NCT06712042",
         "bd": "—",
         "verdict": "成熟PD-1+平台型BD基石",
         "src": "信达财报/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：已上市(公司2025营收130.4亿港元) ｜ 预计读出：2027-12 局部晚期胃癌 III期(CT.gov)"
        },
        {
         "drug": "托莱西单抗(PCSK9)",
         "target": "PCSK9单抗",
         "indication": "高胆固醇血症",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "心血管商业化品种",
         "src": "信达公告/NMPA",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "匹康奇拜单抗(IBI-112)",
         "target": "IL-23p19单抗",
         "indication": "银屑病",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "自免新获批品种",
         "src": "信达公告/NMPA",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "玛仕度肽(信尔美)",
         "target": "GLP-1/GCG双激动剂",
         "indication": "减重/2型糖尿病",
         "stage": "III期/pre-NDA",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "国产GLP-1双靶点减重龙头",
         "src": "信达公告/NMPA",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期/pre-NDA)"
        },
        {
         "drug": "IBI-363(PD-1/IL-2双抗)",
         "target": "PD-1/IL-2双特异抗体",
         "indication": "黑色素瘤/NSCLC等",
         "stage": "II期",
         "phase": "P2",
         "nct": "NCT06797297",
         "bd": "—",
         "verdict": "下一代免疫双抗，潜在大品种",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(II期)"
        }
       ]
      },
      {
       "co": "中国生物制药",
       "n": 5,
       "assets": [
        {
         "drug": "安罗替尼(福可维)",
         "target": "多靶点TKI",
         "indication": "肺癌/软组织肉瘤等",
         "stage": "已上市，广泛III期联合",
         "phase": "P3",
         "nct": "NCT06725901",
         "bd": "—",
         "verdict": "成熟多靶点TKI，联合疗法平台",
         "src": "公司年报/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：已上市多适应症放量(公司2025营收318.3亿港元) ｜ 预计读出：2032-12-31 Nasopharyngeal Carcinoma III期(CT.gov)"
        },
        {
         "drug": "派安普利单抗(安尼可)",
         "target": "PD-1单抗",
         "indication": "肺癌/肝癌等",
         "stage": "已上市+III期",
         "phase": "P3",
         "nct": "NCT06081673",
         "bd": "—",
         "verdict": "PD-1现金牛",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露 ｜ 读出：暂无公开时点(已上市+III期)"
        },
        {
         "drug": "贝莫苏拜单抗(TQB2450)",
         "target": "PD-L1单抗",
         "indication": "肺癌等",
         "stage": "已上市+III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "PD-L1差异化品种",
         "src": "公司公告/NMPA",
         "conf": 90,
         "readout": "销售：已上市，单品额未单独披露 ｜ 读出：暂无公开时点(已上市+III期)"
        },
        {
         "drug": "LM-302(Claudin18.2 ADC)",
         "target": "Claudin18.2 ADC",
         "indication": "胃癌/胰腺癌",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "拟纳入突破性治疗品种（2026-12-08）",
         "verdict": "Claudin18.2 ADC 重磅",
         "src": "公司公告2026-12",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "TQB3616(CDK2/4/6抑制剂)",
         "target": "CDK2/4/6",
         "indication": "乳腺癌",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "乳腺癌管线",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        }
       ]
      },
      {
       "co": "科伦药业",
       "n": 3,
       "assets": [
        {
         "drug": "创新药(科伦博泰并表ADC)",
         "target": "ADC平台",
         "indication": "肿瘤",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "见科伦博泰BD",
         "verdict": "创新药转型平台",
         "src": "公司年报",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "大输液产品",
         "target": "注射剂",
         "indication": "基础输液",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "全球大输液龙头",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "非输液制剂(抗生素等)",
         "target": "化学制剂",
         "indication": "抗感染等",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "制剂一体化",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        }
       ]
      },
      {
       "co": "复星医药",
       "n": 5,
       "assets": [
        {
         "drug": "欧捷能(奥吡卡朋胶囊)",
         "target": "COMT抑制剂",
         "indication": "帕金森病",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "NMPA批准（新闻页2026-12-10）",
         "verdict": "神经领域新品",
         "src": "NMPA/复星公告2026-12",
         "conf": 100,
         "readout": "销售：2026-12 NMPA批准上市(新品)"
        },
        {
         "drug": "斯鲁利单抗(汉斯状)",
         "target": "PD-1单抗",
         "indication": "肺癌等",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "复宏汉霖PD-1",
         "src": "复星公告/NMPA",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "制药业务(创新+仿制)",
         "target": "多领域",
         "indication": "肿瘤/心血管等",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026H1制药收入147.86亿元",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "医疗健康服务",
         "target": "医疗服务",
         "indication": "医院/诊疗",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026H1收入37.4亿元",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "医疗器械与医学诊断",
         "target": "器械/诊断",
         "indication": "诊断设备",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026H1收入18.6亿元",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        }
       ]
      },
      {
       "co": "华东医药",
       "n": 5,
       "assets": [
        {
         "drug": "利拉鲁肽(利鲁平)",
         "target": "GLP-1受体激动剂",
         "indication": "2型糖尿病/减重",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "GLP-1商业化品种",
         "src": "华东医药公告/NMPA",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "创新产品(利拉鲁肽减重/ADC)",
         "target": "GLP-1/ADC",
         "indication": "减重/肿瘤",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "创新转型管线",
         "src": "公司公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "医美板块(少女针/热玛吉等)",
         "target": "医美产品",
         "indication": "面部填充/抗衰",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026前三季医美收入9.06亿元",
         "src": "公司年报2026三季报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "内分泌(阿卡波糖/利拉鲁肽)",
         "target": "降糖药",
         "indication": "糖尿病",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "内分泌传统优势",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "医药商业",
         "target": "药品流通",
         "indication": "分销",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026前三季收入215.95亿元",
         "src": "公司年报2026三季报",
         "conf": 100,
         "readout": "—"
        }
       ]
      },
      {
       "co": "诺诚健华",
       "n": 4,
       "assets": [
        {
         "drug": "奥布替尼(宜诺凯)",
         "target": "BTK抑制剂",
         "indication": "CLL/MCL/自免",
         "stage": "已上市+自免III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "BTK抑制剂+自免拓展",
         "src": "公司公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "销售：公司2026H1药品销售9.18亿元(含奥布替尼) ｜ 读出：暂无公开时点(已上市+自免III期)"
        },
        {
         "drug": "ICP-332(TYK2抑制剂)",
         "target": "TYK2 JH1抑制剂",
         "indication": "特应性皮炎/银屑病",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "自免管线重磅",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "ICP-488(TYK2 JH2抑制剂)",
         "target": "TYK2变构抑制剂",
         "indication": "银屑病",
         "stage": "II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "自免双TYK2布局",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(II期)"
        },
        {
         "drug": "ICP-723(BTK降解剂)",
         "target": "BTK Degrader",
         "indication": "B细胞肿瘤",
         "stage": "I/II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "下一代BTK",
         "src": "诺诚健华公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(I/II期)"
        }
       ]
      },
      {
       "co": "智飞生物",
       "n": 5,
       "assets": [
        {
         "drug": "微卡(结核疫苗)/预防用微卡",
         "target": "结核疫苗",
         "indication": "结核病预防",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "结核防治管线",
         "src": "公司公告/NMPA",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "四价流感病毒裂解疫苗",
         "target": "流感疫苗",
         "indication": "流感预防",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "自主疫苗品种",
         "src": "智飞年报",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "15价肺炎球菌结合疫苗",
         "target": "肺炎球菌疫苗",
         "indication": "肺炎球菌病预防",
         "stage": "已上市/III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "自主疫苗大品种",
         "src": "智飞公告/NMPA",
         "conf": 90,
         "readout": "销售：已上市，单品额未单独披露 ｜ 读出：暂无公开时点(已上市/III期)"
        },
        {
         "drug": "代理产品(HPV/四价九价)",
         "target": "HPV疫苗代理",
         "indication": "宫颈癌预防",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026H1代理产品收入35.95亿元，默沙东代理",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "自主产品(ACYW135多糖疫苗等)",
         "target": "疫苗自产",
         "indication": "流脑/肺炎等",
         "stage": "产品线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "2026H1自主产品3.82亿元",
         "src": "公司年报2026中报",
         "conf": 100,
         "readout": "—"
        }
       ]
      },
      {
       "co": "海思科",
       "n": 5,
       "assets": [
        {
         "drug": "HSK16149(加巴喷丁衍生物)",
         "target": "GABA受体调节剂",
         "indication": "糖尿病周围神经痛",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "镇痛重磅品种",
         "src": "公司公告/NMPA",
         "conf": 100,
         "readout": "销售：公司2026H1自主产品17.84亿元"
        },
        {
         "drug": "环泊酚(思舒宁)",
         "target": "GABA能麻醉药",
         "indication": "麻醉镇静",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "国产创新麻醉药",
         "src": "公司公告/NMPA",
         "conf": 100,
         "readout": "销售：公司2026H1自主产品17.84亿元"
        },
        {
         "drug": "HSK7653(DPP-4抑制剂)",
         "target": "DPP-4抑制剂",
         "indication": "2型糖尿病",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "代谢商业化品种",
         "src": "海思科公告/NMPA",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "HSK21542(κ阿片受体激动剂)",
         "target": "κOR激动剂",
         "indication": "术后镇痛/瘙痒",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "镇痛管线接力",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "HSK29116(BTK PROTAC)",
         "target": "BTK降解剂",
         "indication": "B细胞肿瘤",
         "stage": "I期",
         "phase": "P1",
         "nct": "",
         "bd": "—",
         "verdict": "蛋白降解前沿管线",
         "src": "海思科公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(I期)"
        }
       ]
      },
      {
       "co": "百利天恒",
       "n": 5,
       "assets": [
        {
         "drug": "BL-B01D1(iza-bren)",
         "target": "EGFR×HER3双抗ADC",
         "indication": "肺癌/乳腺癌等",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "授权BMS，首付8亿美元/总额84亿美元",
         "verdict": "国产双抗ADC出海标杆",
         "src": "公司公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "BL-M07D1(HER2 ADC)",
         "target": "HER2 ADC",
         "indication": "HER2+实体瘤",
         "stage": "I/II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "HER2 ADC 管线",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(I/II期)"
        },
        {
         "drug": "SI-B003(PD-1/CTLA-4双抗)",
         "target": "PD-1/CTLA-4双抗",
         "indication": "实体瘤",
         "stage": "II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "双免疫管线",
         "src": "公司公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(II期)"
        },
        {
         "drug": "BL-M02D1(TROP2 ADC)",
         "target": "TROP2 ADC",
         "indication": "实体瘤",
         "stage": "I期",
         "phase": "P1",
         "nct": "",
         "bd": "—",
         "verdict": "ADC平台延伸",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(I期)"
        },
        {
         "drug": "BL-M05D1",
         "target": "ADC",
         "indication": "实体瘤",
         "stage": "I期",
         "phase": "P1",
         "nct": "",
         "bd": "—",
         "verdict": "ADC平台延伸",
         "src": "公司公告/ClinicalTrials.gov",
         "conf": 80,
         "readout": "读出：暂无公开时点(I期)"
        }
       ]
      },
      {
       "co": "石药集团",
       "n": 5,
       "assets": [
        {
         "drug": "恩必普(丁苯酞)",
         "target": "神经保护剂",
         "indication": "缺血性脑卒中",
         "stage": "已上市",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "重磅商业化品种",
         "src": "石药年报",
         "conf": 100,
         "readout": "销售：已上市，单品额未单独披露"
        },
        {
         "drug": "SYS6010(EGFR ADC)",
         "target": "EGFR ADC",
         "indication": "实体瘤",
         "stage": "III期",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "ADC管线核心",
         "src": "石药公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期)"
        },
        {
         "drug": "SYH2082(GLP-1/GIPR双激动剂)",
         "target": "多肽/减重",
         "indication": "肥胖/糖尿病",
         "stage": "I/II期",
         "phase": "P2",
         "nct": "",
         "bd": "授权阿斯利康，首付12亿美元/总额185亿美元",
         "verdict": "多肽平台大额出海",
         "src": "石药公告2026-01",
         "conf": 100,
         "readout": "读出：暂无公开时点(I/II期)"
        },
        {
         "drug": "多款ADC/小分子管线",
         "target": "ADC/小分子",
         "indication": "肿瘤",
         "stage": "临床",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "管线梯队",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "siRNA药物发现平台",
         "target": "小核酸",
         "indication": "肾脏疾病等",
         "stage": "临床前",
         "phase": "",
         "nct": "",
         "bd": "授权阿斯利康，首付0.3亿美元",
         "verdict": "siRNA平台合作",
         "src": "石药公告2026-07",
         "conf": 100,
         "readout": "读出：暂无公开时点(临床前)"
        }
       ]
      },
      {
       "co": "晶泰控股",
       "n": 3,
       "assets": [
        {
         "drug": "首创药管线(超5款)",
         "target": "AI发现管线",
         "indication": "肿瘤/自免等",
         "stage": "临床前后",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "平台孵化管线期权价值",
         "src": "公司年报",
         "conf": 100,
         "readout": "读出：暂无公开时点(临床前后)"
        },
        {
         "drug": "DoveTree管线合作",
         "target": "AI制药平台",
         "indication": "多靶点小分子",
         "stage": "平台合作",
         "phase": "",
         "nct": "",
         "bd": "授权DoveTree，首付5100万美元/总额59.9亿美元",
         "verdict": "AI制药平台商业化标杆",
         "src": "公司公告2025-08",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "AI for Science(材料/多肽)",
         "target": "AI for Science",
         "indication": "材料/多肽/化工",
         "stage": "业务线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "第二增长曲线",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        }
       ]
      },
      {
       "co": "英矽智能",
       "n": 4,
       "assets": [
        {
         "drug": "Rentosertib(ISM001-055)",
         "target": "TNIK抑制剂(AI发现)",
         "indication": "特发性肺纤维化",
         "stage": "II期",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "AI制药旗舰管线，II期积极数据",
         "src": "公司公告/ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(II期)"
        },
        {
         "drug": "ISM3091",
         "target": "USP1抑制剂(合成致死)",
         "indication": "BRCA突变肿瘤",
         "stage": "I期",
         "phase": "P1",
         "nct": "",
         "bd": "—",
         "verdict": "合成致死早期资产",
         "src": "ClinicalTrials.gov",
         "conf": 100,
         "readout": "读出：暂无公开时点(I期)"
        },
        {
         "drug": "ISM5411(PHD抑制剂)",
         "target": "PHD抑制剂",
         "indication": "炎症性肠病",
         "stage": "I期",
         "phase": "P1",
         "nct": "",
         "bd": "—",
         "verdict": "AI发现早期管线",
         "src": "英矽智能公告/ClinicalTrials.gov",
         "conf": 85,
         "readout": "读出：暂无公开时点(I期)"
        },
        {
         "drug": "Pharma.AI平台授权",
         "target": "AI药物发现平台",
         "indication": "多靶点合作",
         "stage": "业务线",
         "phase": "",
         "nct": "",
         "bd": "授权礼来，首付1.15亿美元/总额27.5亿美元",
         "verdict": "AI平台授权变现标杆",
         "src": "公司公告2026-03",
         "conf": 100,
         "readout": "—"
        }
       ]
      },
      {
       "co": "剂泰科技",
       "n": 3,
       "assets": [
        {
         "drug": "MTS-004",
         "target": "AI递送siRNA",
         "indication": "难治性疾病",
         "stage": "III期完成/pre-NDA",
         "phase": "P3",
         "nct": "",
         "bd": "—",
         "verdict": "AI递送旗舰资产",
         "src": "公司公告",
         "conf": 100,
         "readout": "读出：暂无公开时点(III期完成/pre-NDA)"
        },
        {
         "drug": "MTS-105",
         "target": "AI递送管线",
         "indication": "眼科/罕见病",
         "stage": "IIT",
         "phase": "P2",
         "nct": "",
         "bd": "—",
         "verdict": "递送平台管线",
         "src": "公司公告",
         "conf": 100,
         "readout": "—"
        },
        {
         "drug": "NanoForge递送平台",
         "target": "AI纳米递送平台",
         "indication": "多器官靶向",
         "stage": "业务线",
         "phase": "",
         "nct": "",
         "bd": "—",
         "verdict": "AI药物递送平台",
         "src": "公司年报",
         "conf": 100,
         "readout": "—"
        }
       ]
      }
     ],
     "note": "保留有真实创新药管线的核心公司，已剔除无自有临床管线的纯CXO/器械/中药/服务/原料药公司。关键读出列：已上市写销售额(公司年报/终端销售分项)，在研写预计下个读出时点(ClinicalTrials.gov primary completion，取未来最近一项)。按重要性排序(上市>III期>II期>I期>早期)；无公开时点如实标注。来源：ClinicalTrials.gov API v2、公司年报/公告、NMPA/FDA。研判字段已标注，非投资建议。"
    },
    {
     "type": "chart",
     "id": "pipefunnel",
     "title": "重点品种临床登记阶段分布（20家创新药公司）",
     "subtitle": "ClinicalTrials.gov 登记研究数（项，含联合用药），检索日 2026-12-12；覆盖其中具备临床阶段药品资产的 15 家 / 19 个重点品种，按总数降序",
     "height": 470,
     "x": [
      "替雷利珠单抗\n(百济神州)",
      "信迪利单抗\n(信达生物)",
      "卡瑞利珠单抗\n(恒瑞医药)",
      "安罗替尼\n(中生制药)",
      "阿得贝利单抗\n(恒瑞医药)",
      "泽布替尼\n(百济神州)",
      "依沃西单抗\n(康方生物)",
      "奥布替尼\n(诺诚健华)",
      "阿美替尼\n(翰森制药)",
      "BL-B01D1\n(百利天恒)",
      "芦康沙妥珠单抗\n(科伦博泰)",
      "HRS-9531\n(恒瑞医药)",
      "环泊酚\n(海思科)",
      "SYS6010\n(石药集团)",
      "SSGJ-707\n(三生制药)",
      "RC148\n(荣昌生物)",
      "Rentosertib\n(英矽智能)",
      "ISM3091\n(英矽智能)",
      "MTS-105\n(剂泰科技)"
     ],
     "series": [
      {
       "name": "早期I期",
       "data": [
        9,
        5,
        2,
        3,
        3,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        4,
        0,
        0,
        0,
        0,
        0,
        0
       ],
       "type": "bar",
       "stack": "total",
       "barWidth": "60%"
      },
      {
       "name": "I期",
       "data": [
        151,
        102,
        84,
        72,
        50,
        38,
        27,
        14,
        16,
        8,
        9,
        15,
        2,
        5,
        3,
        3,
        0,
        1,
        1
       ],
       "type": "bar",
       "stack": "total",
       "barWidth": "60%"
      },
      {
       "name": "II期",
       "data": [
        578,
        531,
        447,
        379,
        251,
        164,
        118,
        76,
        44,
        36,
        36,
        10,
        0,
        6,
        10,
        7,
        0,
        0,
        0
       ],
       "type": "bar",
       "stack": "total",
       "barWidth": "60%"
      },
      {
       "name": "III期",
       "data": [
        104,
        86,
        83,
        53,
        27,
        20,
        13,
        18,
        19,
        25,
        12,
        9,
        1,
        12,
        2,
        4,
        1,
        0,
        0
       ],
       "type": "bar",
       "stack": "total",
       "barWidth": "60%"
      },
      {
       "name": "IV期",
       "data": [
        13,
        8,
        3,
        19,
        2,
        5,
        0,
        2,
        1,
        0,
        0,
        0,
        25,
        0,
        0,
        0,
        0,
        0,
        0
       ],
       "type": "bar",
       "stack": "total",
       "barWidth": "60%"
      }
     ],
     "yAxes": [
      {
       "name": "登记研究数"
      }
     ],
     "csv": [
      [
       "品种",
       "早期I期",
       "I期",
       "II期",
       "III期",
       "IV期",
       "登记总数"
      ],
      [
       "替雷利珠单抗(百济)",
       8,
       123,
       466,
       88,
       11,
       881
      ],
      [
       "卡瑞利珠单抗(恒瑞)",
       2,
       48,
       319,
       59,
       2,
       658
      ],
      [
       "信迪利单抗(信达)",
       3,
       81,
       412,
       66,
       5,
       790
      ],
      [
       "安罗替尼(中国生物制药)",
       3,
       69,
       354,
       50,
       18,
       535
      ],
      [
       "阿得贝利单抗(恒瑞)",
       3,
       43,
       224,
       21,
       1,
       315
      ],
      [
       "依沃西单抗(康方)",
       0,
       23,
       101,
       10,
       0,
       145
      ],
      [
       "芦康沙妥珠单抗(科伦博泰)",
       0,
       1,
       11,
       3,
       0,
       70
      ],
      [
       "HRS-9531(恒瑞)",
       0,
       15,
       10,
       9,
       0,
       34
      ],
      [
       "SSGJ-707(三生制药)",
       0,
       0,
       4,
       1,
       0,
       11
      ]
     ],
     "note": "CXO、器械、中药、医药商业类公司无登记临床试验，不纳入本图。登记数反映研发活跃度，不等同于公司自有权益管线数量。",
     "boundaryGap": true,
     "xRotate": 46
    },
    {
     "type": "viewpoint",
     "tag": "评估框架",
     "sub": "价值判断",
     "items": [
      {
       "tag": "拥挤度",
       "html": "登记研究数反映同靶点竞争强度；PD-1赛道高度拥挤（替雷利珠、信迪利、卡瑞利珠登记数百项）。"
      },
      {
       "tag": "差异化",
       "html": "依沃西（PD-1/VEGF双抗）头对头K药OS阳性，是差异化管线代表。"
      },
      {
       "tag": "风险",
       "html": "临床登记数≠成功概率；III期读出失败会直接证伪管线估值。"
      }
     ]
    }
   ]
  },
  {
   "id": "approval",
   "label": "监管审批",
   "hero": {
    "eyebrow": "REGULATORY · FDA + NMPA",
    "title": "监管审批 <em>中美获批与拒绝 · 倒叙</em>",
    "lead": "中美获批与拒绝事件（近一年倒序）+ 历年官方获批数量。事实数据标注来源与日期。",
    "kpis": [
     {
      "label": "审批事件",
      "num": 27,
      "unit": "条"
     },
     {
      "label": "FDA",
      "num": 18,
      "unit": "条"
     },
     {
      "label": "核心33相关",
      "num": 7,
      "unit": "条"
     }
    ]
   },
   "blocks": [
    {
     "type": "regtable",
     "id": "regTL",
     "title": "中美监管审批时间线（近一年 · 倒序）",
     "subtitle": "2025-12 以来 FDA / NMPA 具体批准、拒绝与突破性疗法认定，核心33家相关标注",
     "events": [
      {
       "date": "2026-12-10",
       "market": "FDA",
       "decision": "批准",
       "product": "Talvey(talquetamab-tgvs)+Dara",
       "co": "强生(J&J)",
       "indication": "复发/难治多发性骨髓瘤",
       "core": false,
       "src": "FDA肿瘤审批公告 2026-12-10",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-12-10",
       "market": "NMPA",
       "decision": "批准",
       "product": "欧捷能(奥吡卡朋胶囊,ONGENTYS)",
       "co": "复星医药",
       "indication": "成人帕金森病及剂末现象(第三代COMT抑制剂)",
       "core": true,
       "src": "NMPA/复星公告 2026-12-10",
       "url": "https://www.nmpa.gov.cn/yaopin/ypjgdt/index.html"
      },
      {
       "date": "2026-12-10",
       "market": "FDA",
       "decision": "批准",
       "product": "Tecvayli(teclistamab)",
       "co": "强生(J&J)",
       "indication": "复发/难治多发性骨髓瘤",
       "core": false,
       "src": "FDA肿瘤审批公告 2026-12-10",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-12-07",
       "market": "NMPA",
       "decision": "批准",
       "product": "依苏帕格鲁肽α(怡诺轻)双周制剂",
       "co": "银诺医药",
       "indication": "2型糖尿病，全球首个GLP-1双周制剂",
       "core": false,
       "src": "NMPA 2026-12-07",
       "url": "https://www.nmpa.gov.cn/yaopin/ypjgdt/index.html"
      },
      {
       "date": "2026-12-04",
       "market": "NMPA",
       "decision": "批准",
       "product": "PARP抑制剂新适应症",
       "co": "恒瑞医药",
       "indication": "卵巢癌维持治疗",
       "core": true,
       "src": "NMPA官网/媒体 2026-12",
       "url": "https://www.nmpa.gov.cn/yaopin/ypjgdt/index.html"
      },
      {
       "date": "2026-11-30",
       "market": "NMPA",
       "decision": "批准",
       "product": "zurletrectinib(ICP-723)",
       "co": "诺诚健华",
       "indication": "2-12岁NTRK融合实体瘤（下一代TRK抑制剂）",
       "core": true,
       "src": "NMPA / PBR 2026-11-30",
       "url": "https://www.nmpa.gov.cn/yaopin/ypjgdt/index.html"
      },
      {
       "date": "2026-11-25",
       "market": "FDA",
       "decision": "批准",
       "product": "Ekitna(bezuclastinib)+sunitinib",
       "co": "Cogent Biosciences",
       "indication": "既往伊马替尼治疗的晚期GIST",
       "core": false,
       "src": "FDA 2026-11-25",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-11-24",
       "market": "FDA",
       "decision": "批准",
       "product": "Ekitna(bezuclastinib)",
       "co": "Cogent",
       "indication": "晚期GIST",
       "core": false,
       "src": "FDA肿瘤审批公告 2026-11-24",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-11-23",
       "market": "FDA",
       "decision": "批准",
       "product": "吉雷司群(口服SERD)",
       "co": "—",
       "indication": "乳腺癌（早期/辅助）",
       "core": false,
       "src": "FDA 2026-11-23",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-11-19",
       "market": "FDA",
       "decision": "批准",
       "product": "Livsayis(cemdisiran)",
       "co": "Regeneron",
       "indication": "AChR抗体阳性全身性重症肌无力(gMG)",
       "core": false,
       "src": "FDA 2026-11-19",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-11-17",
       "market": "FDA",
       "decision": "加速批准",
       "product": "Nelkarmi(neladalkib)",
       "co": "Nuvalent",
       "indication": "ALK+ NSCLC",
       "core": false,
       "src": "FDA肿瘤审批公告 2026-11-17",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-11-16",
       "market": "FDA",
       "decision": "批准",
       "product": "Imfinzi(durvalumab)+Padcev",
       "co": "阿斯利康",
       "indication": "不适顺铂/拒绝顺铂的肌层浸润性膀胱癌(MIBC)",
       "core": false,
       "src": "FDA 2026-11-16",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-11-16",
       "market": "FDA",
       "decision": "拒绝",
       "product": "依沃西单抗(ivonescimab) BLA",
       "co": "Summit/康方生物",
       "indication": "局部晚期/转移性NSCLC",
       "core": true,
       "src": "FDA CRL 2026-11-16",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-11-13",
       "market": "FDA",
       "decision": "批准",
       "product": "度伐利尤单抗+维恩妥尤单抗",
       "co": "阿斯利康",
       "indication": "肌层浸润性膀胱癌围手术期（VOLGA III期）",
       "core": false,
       "src": "FDA 2026-11-13",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-11-10",
       "market": "FDA",
       "decision": "批准",
       "product": "PIMJETMI(pimicotinib/匹米替尼)",
       "co": "和誉医药/默克",
       "indication": "症状性腱鞘巨细胞瘤(TGCT)，中国原研",
       "core": false,
       "src": "FDA/和誉公告 2026-11-10",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-11-10",
       "market": "FDA",
       "decision": "批准",
       "product": "Pimjetmi(pimicotinib)",
       "co": "默克/EMD Serono",
       "indication": "腱鞘巨细胞瘤(TGCT)",
       "core": false,
       "src": "FDA肿瘤审批公告 2026-11-10",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-11-05",
       "market": "FDA",
       "decision": "加速批准",
       "product": "Rybrevant Faspro(埃万妥单抗皮下)",
       "co": "强生(J&J)",
       "indication": "复发/转移性头颈鳞癌二线(EGFR/MET双抗)",
       "core": false,
       "src": "FDA 2026-11-05",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-11-05",
       "market": "FDA",
       "decision": "加速批准",
       "product": "Rybrevant Faspro(amivantamab)",
       "co": "强生(J&J)",
       "indication": "复发/转移头颈鳞癌",
       "core": false,
       "src": "FDA肿瘤审批公告 2026-11-05",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-11-03",
       "market": "FDA",
       "decision": "IND批准",
       "product": "DAT-6618(PPARγ反向激动剂)",
       "co": "丹擎药业",
       "indication": "肿瘤(临床试验)",
       "core": false,
       "src": "公司公告/FDA IND 2026-11",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-11-02",
       "market": "NMPA",
       "decision": "突破性疗法",
       "product": "多个国产创新药",
       "co": "—",
       "indication": "CDE公示（11月）",
       "core": false,
       "src": "CDE 2026-11",
       "url": "https://www.cde.org.cn/"
      },
      {
       "date": "2026-10-28",
       "market": "NMPA",
       "decision": "批准",
       "product": "恒瑞创新药（Q3获批）",
       "co": "恒瑞医药",
       "indication": "创新药收入占比升至64.59%",
       "core": true,
       "src": "公司三季报 2026-10-28",
       "url": "https://www.cninfo.com.cn/"
      },
      {
       "date": "2026-09-30",
       "market": "FDA",
       "decision": "批准",
       "product": "多个创新药",
       "co": "—",
       "indication": "FDA 9月批准（肿瘤为主）",
       "core": false,
       "src": "FDA 2026-09",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2026-09-14",
       "market": "NMPA",
       "decision": "批准",
       "product": "2026年59个创新药(累计)",
       "co": "行业",
       "indication": "多领域",
       "core": false,
       "src": "国家药监局 2026-09-14",
       "url": "https://www.nmpa.gov.cn/yaopin/ypjgdt/index.html"
      },
      {
       "date": "2026-01-01",
       "market": "NMPA",
       "decision": "批准",
       "product": "2026版医保目录执行",
       "co": "—",
       "indication": "新增药品准入放量起点",
       "core": false,
       "src": "国家医保局"
      },
      {
       "date": "2026-01",
       "market": "FDA",
       "decision": "批准",
       "product": "百悦泽(泽布替尼)新适应症",
       "co": "百济神州",
       "indication": "套细胞淋巴瘤等",
       "core": true,
       "src": "FDA/百济神州公告",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2025-12",
       "market": "FDA",
       "decision": "批准",
       "product": "百悦泽(泽布替尼)",
       "co": "百济神州",
       "indication": "CLL/SLL一线",
       "core": true,
       "src": "FDA/百济神州公告",
       "url": "https://www.fda.gov/drugs/resources-information-approved-drugs"
      },
      {
       "date": "2025-12",
       "market": "NMPA",
       "decision": "纳入医保",
       "product": "利沙托克拉(Bcl-2)",
       "co": "亚盛医药",
       "indication": "CLL/SLL",
       "core": false,
       "src": "国家医保局 2025-12"
      }
     ],
     "note": "来源：FDA Oncology Approval Notifications、NMPA官网、中国政府网、公司公告。CRL(Complete Response Letter)=完整回复函即拒绝；核心33标记为与33家研究基准公司相关。"
    },
    {
     "type": "table",
     "title": "中美创新药获批数量与行业统计（官方口径）",
     "subtitle": "中国 NMPA 1类创新药 vs 美国 FDA CDER 新分子实体/新生物制品",
     "columns": [
      {
       "key": "year",
       "label": "年份",
       "align": "left"
      },
      {
       "key": "cn",
       "label": "中国1类创新药",
       "align": "left"
      },
      {
       "key": "us",
       "label": "美国FDA新药",
       "align": "left"
      },
      {
       "key": "src",
       "label": "来源",
       "align": "left"
      }
     ],
     "rows": [
      {
       "year": "2020",
       "cn": "13个（国产1类）",
       "us": "53个",
       "src": "米内网/FDA"
      },
      {
       "year": "2021",
       "cn": "20+个",
       "us": "50个",
       "src": "米内网/FDA/CDER"
      },
      {
       "year": "2022",
       "cn": "约21个（回落）",
       "us": "37个",
       "src": "米内网/FDA/CDER"
      },
      {
       "year": "2023",
       "cn": "40个（化19/生16/中5）",
       "us": "55个",
       "src": "NMPA 2023审评报告/FDA"
      },
      {
       "year": "2024",
       "cn": "48个",
       "us": "50个",
       "src": "国家药监局/FDA"
      },
      {
       "year": "2025",
       "cn": "76个（化47/生23/中6）",
       "us": "约56个",
       "src": "国家药监局/FDA"
      },
      {
       "year": "2026",
       "cn": "59个（截至9月）",
       "us": "—（未完整）",
       "src": "国家药监局 2026-09-14"
      },
      {
       "year": "补充指标",
       "cn": "2025化药国产占比80.85%（38/47）",
       "us": "2025 CDE受理20149件(+3%)",
       "src": "2025年度药品审评报告"
      }
     ],
     "note": "口径差异：中国为NMPA批准1类创新药（国产为主）；美国为FDA CDER批准新分子实体(NME)/新生物制品，不含疫苗/细胞基因疗法(CBER口径)。2020-2022中国数据为米内网公开口径，2023起为NMPA审评报告官方口径；FDA数据为CDER年度报告公开口径。两者口径不同，仅作趋势对比。"
    },
    {
     "type": "chart",
     "id": "approve",
     "title": "中美创新药获批数量对比",
     "subtitle": "中国1类创新药 vs 美国FDA新药（2020-2026）",
     "height": 340,
     "x": [
      "2020",
      "2021",
      "2022",
      "2023",
      "2024",
      "2025",
      "2026(至9月)"
     ],
     "series": [
      {
       "name": "中国1类创新药",
       "type": "bar",
       "data": [
        13,
        20,
        21,
        40,
        48,
        76,
        59
       ],
       "color": "#c8322b",
       "barWidth": "34%"
      },
      {
       "name": "美国FDA新药",
       "type": "bar",
       "data": [
        53,
        50,
        37,
        55,
        50,
        56,
        null
       ],
       "color": "#2b5f8a",
       "barWidth": "34%"
      }
     ],
     "yAxes": [
      {
       "name": "个"
      }
     ],
     "csv": [
      [
       "年份",
       "中国1类创新药",
       "美国FDA新药"
      ],
      [
       "2020",
       13,
       53
      ],
      [
       "2021",
       20,
       50
      ],
      [
       "2022",
       21,
       37
      ],
      [
       "2023",
       40,
       55
      ],
      [
       "2024",
       48,
       50
      ],
      [
       "2025",
       76,
       56
      ],
      [
       "2026至9月",
       59,
       ""
      ]
     ],
     "note": "口径差异见上表。2026美国数据未完整。来源：NMPA审评报告/中国政府网/FDA CDER年度报告/米内网。"
    }
   ]
  },
  {
   "id": "bd",
   "label": "BD授权",
   "hero": {
    "title": "",
    "kpis": [
     {
      "label": "中国代表交易",
      "num": 22,
      "unit": "笔",
      "sub": "已核验"
     },
     {
      "label": "美国BD/并购",
      "num": 24,
      "unit": "笔",
      "sub": "可点击展开"
     },
     {
      "label": "首付总额(中国)",
      "raw": ">80 <span class=\"u\">亿美元</span>",
      "sub": "2026年前10月"
     }
    ]
   },
   "blocks": [
    {
     "type": "regionTabs",
     "id": "bdRegionTabs",
     "regions": [
      {
       "key": "cn",
       "label": "🇨🇳 中国BD出海"
      },
      {
       "key": "us",
       "label": "🇺🇸 美国BD/并购"
      }
     ],
     "default": "cn",
     "groups": {
      "cn": [
       {
        "type": "chart",
        "id": "bdupfront",
        "title": "代表性交易首付款",
        "subtitle": "亿美元，公司公告口径；含AI制药与新增核验交易；类目旋转+缩放确保完整显示",
        "height": 380,
        "x": [
         "恒瑞医药",
         "翰森制药",
         "石药集团",
         "恒瑞医药",
         "信达生物",
         "英矽智能",
         "信达生物",
         "石药集团",
         "荣昌生物",
         "英矽智能",
         "舶望制药",
         "诺诚健华",
         "翰森制药",
         "剂泰科技",
         "晶泰控股",
         "恒瑞医药",
         "三生制药/三生国健",
         "信达生物",
         "百利天恒/SystImmune",
         "科伦博泰",
         "康方生物",
         "百济神州"
        ],
        "series": [
         {
          "name": "首付款",
          "type": "bar",
          "data": [
           3.0,
           1.2,
           0.3,
           6.0,
           6.5,
           1.15,
           0,
           12.0,
           6.5,
           0.32,
           3.45,
           1.0,
           0.8,
           0.14,
           0.51,
           5.0,
           12.5,
           0,
           8.0,
           1.75,
           5.0,
           6.5
          ],
          "color": "#2b5f8a",
          "barWidth": "46%"
         }
        ],
        "yAxes": [
         {
          "name": "亿美元"
         }
        ],
        "csv": [
         [
          "授权方",
          "首付款(亿美元)"
         ],
         [
          "恒瑞医药",
          3.0
         ],
         [
          "翰森制药",
          1.2
         ],
         [
          "石药集团",
          0.3
         ],
         [
          "恒瑞医药",
          6.0
         ],
         [
          "信达生物",
          6.5
         ],
         [
          "英矽智能",
          1.15
         ],
         [
          "信达生物",
          null
         ],
         [
          "石药集团",
          12.0
         ],
         [
          "荣昌生物",
          6.5
         ],
         [
          "英矽智能",
          0.32
         ],
         [
          "舶望制药",
          3.45
         ],
         [
          "诺诚健华",
          1.0
         ],
         [
          "翰森制药",
          0.8
         ],
         [
          "剂泰科技",
          0.14
         ],
         [
          "晶泰控股",
          0.51
         ],
         [
          "恒瑞医药",
          5.0
         ],
         [
          "三生制药/三生国健",
          12.5
         ],
         [
          "信达生物",
          null
         ],
         [
          "百利天恒/SystImmune",
          8.0
         ],
         [
          "科伦博泰",
          1.75
         ],
         [
          "康方生物",
          5.0
         ],
         [
          "百济神州",
          6.5
         ]
        ],
        "note": "来源：公司公告/权威媒体；未披露按0展示，详见表格。",
        "_region": "cn"
       },
       {
        "type": "milestone",
        "title": "BD交易里程碑节点拆解",
        "subtitle": "每家公司点击展开 → 最近≥3笔BD(时间倒序) → 首付款/里程碑/提成节点进度 + 交易细节",
        "note": "按公司分组，每家列出最近≥3笔授权/合作，按公告日期倒序(最近优先)。节点进度来自公告金额结构：首付款(已到账/已公告)、研发/注册/销售里程碑(待达成/潜在上限)、销售提成(远期)，研判字段已标注。器械/服务/中药型公司列真实商业合作。来源：公司公告/bd_news/站点BD库。",
        "_region": "cn",
        "groups": [
         {
          "co": "百济神州",
          "n": 3,
          "deals": [
           {
            "date": "2024",
            "partner": " various",
            "asset": "多项临床合作/授权",
            "modality": "肿瘤",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "合作为主，自主全球化为核心",
            "conf": 100
           },
           {
            "date": "2023",
            "partner": "诺华",
            "asset": "百泽安海外多适应症",
            "modality": "PD-1",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "里程碑持续兑现",
            "conf": 100
           },
           {
            "date": "2021-01",
            "partner": "诺华(Novartis)",
            "asset": "替雷利珠单抗(PD-1)",
            "modality": "PD-1单抗",
            "upfront": 6.5,
            "total": 22.0,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 6.5,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 15.5,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2021",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "药明康德",
          "n": 3,
          "deals": [
           {
            "date": "持续",
            "partner": "全球MNC客户",
            "asset": "CRDMO研发生产合作(客户项目)",
            "modality": "CRDMO",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "平台型业务，非传统License-out",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "全球药企",
            "asset": "WuXi ATU细胞基因疗法合作",
            "modality": "CTDMO",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "全球药企",
            "asset": "测试业务合作",
            "modality": "CRO",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "恒瑞医药",
          "n": 4,
          "deals": [
           {
            "date": "2026-09-29",
            "partner": "诺和诺德",
            "asset": "HRS-1596(GLP-1/GIP口服双激动剂)",
            "modality": "口服多肽/减重",
            "upfront": 3.0,
            "total": 26.0,
            "region": "大中华区外全球",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 3.0,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 23.0,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2026-09",
            "note": "",
            "conf": 100
           },
           {
            "date": "2026-05-12",
            "partner": "百时美施贵宝(BMS)",
            "asset": "13款早期项目(肿瘤/免疫/共研)",
            "modality": "多领域",
            "upfront": 6.0,
            "total": 152.0,
            "region": "大中华区外全球",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 6.0,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 146.0,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2026-05",
            "note": "",
            "conf": 100
           },
           {
            "date": "2026",
            "partner": "默克(Merck KGaA)",
            "asset": "HRS-5346(Lp(a)抑制剂)等",
            "modality": "心血管",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "首付款未披露",
            "conf": 100
           },
           {
            "date": "2025-07",
            "partner": "GSK",
            "asset": "HRS-9821(PDE3/4抑制剂)+11早期项目",
            "modality": "呼吸/多领域",
            "upfront": 5.0,
            "total": 125.0,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 5.0,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 120.0,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2025-07",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "迈瑞医疗",
          "n": 3,
          "deals": [
           {
            "date": "持续",
            "partner": "海外经销商",
            "asset": "器械产品国际注册与销售合作",
            "modality": "器械",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "器械出海以注册+渠道为主，非BD授权",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "海外合作伙伴",
            "asset": "高端影像设备海外合作",
            "modality": "影像设备",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "海外合作伙伴",
            "asset": "生命信息与支持产品海外合作",
            "modality": "监护/麻醉设备",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "翰森制药",
          "n": 3,
          "deals": [
           {
            "date": "2026-11-25",
            "partner": "拜耳(Bayer)",
            "asset": "EGFR/c-Met双抗ADC",
            "modality": "ADC",
            "upfront": null,
            "total": 32.5,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 32.5,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2026-11",
            "note": "",
            "conf": 100
           },
           {
            "date": "2026-07-14",
            "partner": "Avere Therapeutics",
            "asset": "早期项目授权",
            "modality": "肿瘤",
            "upfront": 1.2,
            "total": 23.0,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 1.2,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 21.8,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2026-07",
            "note": "",
            "conf": 100
           },
           {
            "date": "2025-10",
            "partner": "罗氏(Roche)",
            "asset": "HS-10370等早期项目",
            "modality": "肿瘤",
            "upfront": 0.8,
            "total": 15.3,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 0.8,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 14.5,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2025-10",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "药明生物",
          "n": 3,
          "deals": [
           {
            "date": "持续",
            "partner": "全球MNC客户",
            "asset": "生物药CRDMO合作",
            "modality": "CRDMO",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "平台型业务",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作药企",
            "asset": "WuXiBody双抗平台授权",
            "modality": "双抗平台",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作药企",
            "asset": "ADC CDMO合作",
            "modality": "ADC",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "信达生物",
          "n": 4,
          "deals": [
           {
            "date": "2026-11",
            "partner": "Ollin Biosciences(NewCo)",
            "asset": "NewCo合作方被强生22亿美元收购",
            "modality": "眼科",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2026-11",
            "note": "",
            "conf": 100
           },
           {
            "date": "2026-05",
            "partner": "辉瑞",
            "asset": "肿瘤/免疫早期全球联合研发",
            "modality": "多领域",
            "upfront": 6.5,
            "total": 105.0,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 6.5,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 98.5,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2026-05",
            "note": "",
            "conf": 100
           },
           {
            "date": "2026-02",
            "partner": "礼来(Lilly)",
            "asset": "战略合作(Co-Co模式)",
            "modality": "多领域",
            "upfront": null,
            "total": 88.5,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 88.5,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2026-02",
            "note": "",
            "conf": 100
           },
           {
            "date": "2025",
            "partner": "武田制药",
            "asset": "多款肿瘤药物研发",
            "modality": "肿瘤",
            "upfront": null,
            "total": 114.0,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 114.0,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2025",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "中国生物制药",
          "n": 3,
          "deals": [
           {
            "date": "2026-12",
            "partner": "多个MNC",
            "asset": "LM-302等Claudin18.2 ADC海外权益",
            "modality": "ADC",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2026-12",
            "note": "拟纳入突破性治疗，BD潜力（研判）",
            "conf": 100
           },
           {
            "date": "2025",
            "partner": "合作方",
            "asset": "安罗替尼联合疗法海外",
            "modality": "TKI",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "联合疗法授权",
            "conf": 100
           },
           {
            "date": "2024",
            "partner": "多个合作方",
            "asset": "生物药平台合作",
            "modality": "生物药",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "平台合作",
            "conf": 100
           }
          ]
         },
         {
          "co": "科伦博泰生物",
          "n": 3,
          "deals": [
           {
            "date": "2025",
            "partner": "Windward Bio(NewCo)",
            "asset": "SKB378等海外权益(NewCo)",
            "modality": "小分子",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2025",
            "note": "",
            "conf": 100
           },
           {
            "date": "2024",
            "partner": "默沙东",
            "asset": "多项ADC临床里程碑",
            "modality": "ADC",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "研发里程碑持续兑现",
            "conf": 100
           },
           {
            "date": "2022-2025",
            "partner": "默沙东(MSD)",
            "asset": "sac-TMT(SKB264,TROP2 ADC)等多项ADC",
            "modality": "ADC",
            "upfront": 1.75,
            "total": 100.0,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 1.75,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 98.25,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "百利天恒",
          "n": 3,
          "deals": [
           {
            "date": "2026-11-18",
            "partner": "BMS",
            "asset": "BL-B01D1第二笔里程碑付款",
            "modality": "双抗ADC",
            "upfront": 2.5,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 2.5,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2026-11",
            "note": "",
            "conf": 100
           },
           {
            "date": "2024",
            "partner": "BMS",
            "asset": "BL-B01D1海外注册里程碑",
            "modality": "双抗ADC",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "后续里程碑待触发",
            "conf": 100
           },
           {
            "date": "2023-12-11",
            "partner": "百时美施贵宝(BMS)",
            "asset": "BL-B01D1(EGFR×HER3双抗ADC)",
            "modality": "双抗ADC",
            "upfront": 8.0,
            "total": 84.0,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 8.0,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 76.0,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2023",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "云南白药",
          "n": 3,
          "deals": [
           {
            "date": "持续",
            "partner": "海外经销商",
            "asset": "云南白药系列海外销售合作",
            "modality": "中成药",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "中药出海",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作方",
            "asset": "健康品合作",
            "modality": "日化",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作方",
            "asset": "药品事业部工业品合作",
            "modality": "中成药",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "联影医疗",
          "n": 3,
          "deals": [
           {
            "date": "持续",
            "partner": "海外合作伙伴",
            "asset": "高端影像设备出海合作",
            "modality": "影像设备",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "器械出海",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "科研机构",
            "asset": "产学研合作",
            "modality": "设备",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "海外合作伙伴",
            "asset": "放疗/核医学设备海外合作",
            "modality": "放疗设备",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "石药集团",
          "n": 3,
          "deals": [
           {
            "date": "2026-07",
            "partner": "阿斯利康",
            "asset": "siRNA药物发现平台(肾脏疾病靶点)",
            "modality": "小核酸",
            "upfront": 0.3,
            "total": 17.7,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 0.3,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 17.4,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2026-07",
            "note": "",
            "conf": 100
           },
           {
            "date": "2026-01-30",
            "partner": "阿斯利康",
            "asset": "长效多肽平台(SYH2082 GLP-1/GIPR等8项目)",
            "modality": "多肽/减重",
            "upfront": 12.0,
            "total": 185.0,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 12.0,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 173.0,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2026-01",
            "note": "",
            "conf": 100
           },
           {
            "date": "2025",
            "partner": "多个MNC",
            "asset": "多款ADC/小分子授权",
            "modality": "肿瘤",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "平台型授权",
            "conf": 100
           }
          ]
         },
         {
          "co": "爱尔眼科",
          "n": 3,
          "deals": [
           {
            "date": "持续",
            "partner": "合作机构",
            "asset": "眼科医疗服务网络合作",
            "modality": "医疗服务",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "服务连锁，非BD授权",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "设备/技术合作",
            "asset": "屈光/白内障技术合作",
            "modality": "医疗技术",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作方",
            "asset": "视光服务合作",
            "modality": "近视防控",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "片仔癀",
          "n": 3,
          "deals": [
           {
            "date": "持续",
            "partner": "海外经销商",
            "asset": "片仔癀海外销售合作",
            "modality": "中成药",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "稀缺中药，海外渠道有限",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作方",
            "asset": "大健康产品合作",
            "modality": "日化",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作方",
            "asset": "安宫牛黄丸等品种合作",
            "modality": "中成药",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "康方生物",
          "n": 3,
          "deals": [
           {
            "date": "2025",
            "partner": "Summit",
            "asset": "依沃西海外里程碑(注册/销售)",
            "modality": "双抗",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "临床进展触发里程碑",
            "conf": 100
           },
           {
            "date": "2024",
            "partner": "多个合作方",
            "asset": "卡度尼利/AK104海外权益",
            "modality": "双抗",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "探索海外合作",
            "conf": 100
           },
           {
            "date": "2022-12-06",
            "partner": "Summit Therapeutics",
            "asset": "依沃西单抗AK112(PD-1/VEGF双抗)",
            "modality": "双抗",
            "upfront": 5.0,
            "total": 50.0,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 5.0,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 45.0,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2022",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "康龙化成",
          "n": 3,
          "deals": [
           {
            "date": "持续",
            "partner": "全球药企",
            "asset": "全流程研发服务合作",
            "modality": "CRDMO",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "平台型业务",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作药企",
            "asset": "CMC生产合作",
            "modality": "CDMO",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作药企",
            "asset": "临床研究服务合作",
            "modality": "CRO",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "新和成",
          "n": 3,
          "deals": [
           {
            "date": "持续",
            "partner": "全球客户",
            "asset": "维生素/蛋氨酸销售合作",
            "modality": "原料药",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "原料药以销售为主，无BD授权",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作方",
            "asset": "营养品技术合作",
            "modality": "营养品",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "全球客户",
            "asset": "香精香料/新材料销售合作",
            "modality": "精细化工",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "科伦药业",
          "n": 3,
          "deals": [
           {
            "date": "2025",
            "partner": "合作方",
            "asset": "创新药海外合作",
            "modality": "肿瘤",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "",
            "conf": 100
           },
           {
            "date": "2024",
            "partner": "合作方",
            "asset": "大输液/制剂海外",
            "modality": "注射剂",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "",
            "conf": 100
           },
           {
            "date": "2022-2025",
            "partner": "默沙东(MSD)",
            "asset": "ADC平台授权(通过科伦博泰)",
            "modality": "ADC",
            "upfront": 1.75,
            "total": 100.0,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 1.75,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 98.25,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "控股科伦博泰，见其BD",
            "conf": 100
           }
          ]
         },
         {
          "co": "海思科",
          "n": 3,
          "deals": [
           {
            "date": "2025",
            "partner": "合作方",
            "asset": "HSK系列海外权益",
            "modality": "小分子",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "创新药出海探索",
            "conf": 100
           },
           {
            "date": "2024",
            "partner": "多个合作方",
            "asset": "环泊酚海外注册",
            "modality": "麻醉药",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "",
            "conf": 100
           },
           {
            "date": "2023",
            "partner": "合作方",
            "asset": "HSK16149海外权益",
            "modality": "镇痛",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "上海医药",
          "n": 3,
          "deals": [
           {
            "date": "2025",
            "partner": "合作方",
            "asset": "创新药平台合作",
            "modality": "多领域",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "工商业一体化出海",
            "conf": 100
           },
           {
            "date": "2024",
            "partner": "多个MNC",
            "asset": "生物药/化药代理与合作",
            "modality": "多领域",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "",
            "conf": 100
           },
           {
            "date": "2023",
            "partner": "合作方",
            "asset": "中药国际化",
            "modality": "中药",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "复星医药",
          "n": 3,
          "deals": [
           {
            "date": "2025",
            "partner": "多个MNC",
            "asset": "生物类似药海外权益",
            "modality": "生物类似药",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "国际化授权",
            "conf": 100
           },
           {
            "date": "2024",
            "partner": "合作方",
            "asset": "HLX系列单抗海外权益",
            "modality": "单抗",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "",
            "conf": 100
           },
           {
            "date": "2023",
            "partner": "合作方",
            "asset": "小分子创新药License-in/out",
            "modality": "小分子",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "双向授权",
            "conf": 100
           }
          ]
         },
         {
          "co": "荣昌生物",
          "n": 3,
          "deals": [
           {
            "date": "2026-11-13",
            "partner": "Vor Bio",
            "asset": "RC298等许可协议",
            "modality": "肿瘤",
            "upfront": 0.56,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 0.56,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2026-11",
            "note": "",
            "conf": 100
           },
           {
            "date": "2026-01-12",
            "partner": "艾伯维(AbbVie)",
            "asset": "RC148等",
            "modality": "双抗",
            "upfront": 6.5,
            "total": 56.0,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 6.5,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 49.5,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2026-01",
            "note": "",
            "conf": 100
           },
           {
            "date": "2021",
            "partner": "Seagen/Pfizer",
            "asset": "维迪西妥单抗(HER2 ADC)海外权益",
            "modality": "ADC",
            "upfront": 2.0,
            "total": 26.0,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 2.0,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 24.0,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2021",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "凯莱英",
          "n": 3,
          "deals": [
           {
            "date": "持续",
            "partner": "全球药企(辉瑞等)",
            "asset": "小分子CDMO订单合作",
            "modality": "CDMO",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "订单驱动，非BD授权",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作药企",
            "asset": "新兴业务CDMO合作",
            "modality": "多肽/ADC",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作药企",
            "asset": "临床研究服务合作",
            "modality": "CRO",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "华润三九",
          "n": 3,
          "deals": [
           {
            "date": "持续",
            "partner": "海外经销商",
            "asset": "CHC产品海外销售",
            "modality": "OTC",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "中药OTC出海有限",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作方",
            "asset": "三七产品合作",
            "modality": "中药",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作方",
            "asset": "处方药业务合作",
            "modality": "中成药",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "华东医药",
          "n": 3,
          "deals": [
           {
            "date": "2025",
            "partner": "多个合作方",
            "asset": "ADC/医美产品海外",
            "modality": "ADC/医美",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "",
            "conf": 100
           },
           {
            "date": "2024",
            "partner": "合作方",
            "asset": "利拉鲁肽减重海外权益",
            "modality": "GLP-1",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "减重品种出海探索",
            "conf": 100
           },
           {
            "date": "2023",
            "partner": "合作方",
            "asset": "内分泌品种国际注册",
            "modality": "降糖药",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "诺诚健华",
          "n": 3,
          "deals": [
           {
            "date": "2025-10-08",
            "partner": "Zenas BioPharma",
            "asset": "奥布替尼海外权益(部分)",
            "modality": "BTK",
            "upfront": 1.0,
            "total": 20.0,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 1.0,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 19.0,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2025-10",
            "note": "",
            "conf": 100
           },
           {
            "date": "2024",
            "partner": "多个合作方",
            "asset": "ICP系列海外权益",
            "modality": "小分子",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "自免管线出海探索",
            "conf": 100
           },
           {
            "date": "2023",
            "partner": "InnoCare海外伙伴",
            "asset": "奥布替尼多适应症授权",
            "modality": "BTK",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "里程碑待兑现",
            "conf": 100
           }
          ]
         },
         {
          "co": "晶泰控股",
          "n": 3,
          "deals": [
           {
            "date": "2025-08-05",
            "partner": "DoveTree Medicines",
            "asset": "AI制药多靶点管线合作",
            "modality": "AI平台",
            "upfront": 0.51,
            "total": 59.9,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 0.51,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 59.39,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2025-08",
            "note": "",
            "conf": 100
           },
           {
            "date": "2025",
            "partner": "默克/强生等",
            "asset": "AI for Science平台合作",
            "modality": "AI平台",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "平台合作",
            "conf": 100
           },
           {
            "date": "2024",
            "partner": "多个药企",
            "asset": "AI药物发现服务",
            "modality": "AI平台",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "服务平台",
            "conf": 100
           }
          ]
         },
         {
          "co": "三生制药",
          "n": 3,
          "deals": [
           {
            "date": "2026",
            "partner": "辉瑞",
            "asset": "SSGJ-707海外临床里程碑",
            "modality": "双抗",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "全球III期推进",
            "conf": 100
           },
           {
            "date": "2025-05-20",
            "partner": "辉瑞",
            "asset": "SSGJ-707(PD-1/VEGF双抗)",
            "modality": "双抗",
            "upfront": 12.5,
            "total": 60.5,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 12.5,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 48.0,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2025-05",
            "note": "",
            "conf": 100
           },
           {
            "date": "2024",
            "partner": "多个合作方",
            "asset": "特比澳/益比奥海外权益",
            "modality": "生物药",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "成熟品种出海",
            "conf": 100
           }
          ]
         },
         {
          "co": "泰格医药",
          "n": 3,
          "deals": [
           {
            "date": "持续",
            "partner": "全球药企",
            "asset": "临床试验技术服务合作",
            "modality": "CRO",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "服务型业务",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作方",
            "asset": "数智化临床研究合作",
            "modality": "RWS",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作方",
            "asset": "临床试验实验室服务合作",
            "modality": "中心实验室",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "智飞生物",
          "n": 3,
          "deals": [
           {
            "date": "持续",
            "partner": "默沙东(MSD)",
            "asset": "HPV疫苗中国独家代理",
            "modality": "疫苗代理",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报2026中报",
            "note": "2026H1代理收入35.95亿元",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作方",
            "asset": "自主疫苗海外注册",
            "modality": "疫苗",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           },
           {
            "date": "持续",
            "partner": "合作方",
            "asset": "微卡(结核疫苗)推广合作",
            "modality": "疫苗",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司年报",
            "note": "",
            "conf": 100
           }
          ]
         },
         {
          "co": "剂泰科技",
          "n": 3,
          "deals": [
           {
            "date": "2025-09",
            "partner": "浙江引安医药",
            "asset": "MTS-004等递送管线",
            "modality": "AI递送",
            "upfront": 0.14,
            "total": 2.75,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 0.14,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 2.61,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2025-09",
            "note": "",
            "conf": 100
           },
           {
            "date": "2025",
            "partner": "科研机构",
            "asset": "AI递送联合开发",
            "modality": "递送平台",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "联合研发",
            "conf": 100
           },
           {
            "date": "2024",
            "partner": "多个合作方",
            "asset": "NanoForge递送平台合作",
            "modality": "递送平台",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "平台合作",
            "conf": 100
           }
          ]
         },
         {
          "co": "英矽智能",
          "n": 3,
          "deals": [
           {
            "date": "2026-03-29",
            "partner": "礼来(Lilly)",
            "asset": "Pharma.AI平台+候选药物",
            "modality": "AI平台",
            "upfront": 1.15,
            "total": 27.5,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 1.15,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 26.35,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2026-03",
            "note": "",
            "conf": 100
           },
           {
            "date": "2026-01-05",
            "partner": "施维雅(Servier)",
            "asset": "AI发现抗肿瘤管线",
            "modality": "AI平台",
            "upfront": 0.32,
            "total": 8.88,
            "region": "",
            "royalty": "分级提成",
            "milestones": [
             {
              "node": "首付款",
              "trigger": "协议签署/生效",
              "amount": 0.32,
              "status": "已到账/已公告",
              "conf": 100
             },
             {
              "node": "研发/注册/销售里程碑",
              "trigger": "临床/注册/销售达成",
              "amount": 8.56,
              "status": "待达成(潜在上限)",
              "conf": 50
             },
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告2026-01",
            "note": "",
            "conf": 100
           },
           {
            "date": "2025",
            "partner": "多个MNC",
            "asset": "AI平台合作(Exel/Menarini等)",
            "modality": "AI平台",
            "upfront": null,
            "total": null,
            "region": "",
            "royalty": "—",
            "milestones": [
             {
              "node": "销售提成",
              "trigger": "产品上市后按净销售计提",
              "amount": null,
              "status": "远期(分级)",
              "conf": 50
             }
            ],
            "src": "公司公告",
            "note": "平台型合作",
            "conf": 100
           }
          ]
         }
        ]
       },
       {
        "type": "table",
        "title": "代表性出海交易（已核验，含全部核心公司）",
        "subtitle": "首付款为公告口径；总额为潜在上限",
        "columns": [
         {
          "key": "date",
          "label": "日期",
          "align": "left"
         },
         {
          "key": "co",
          "label": "授权方",
          "align": "left"
         },
         {
          "key": "partner",
          "label": "受让方",
          "align": "left"
         },
         {
          "key": "asset",
          "label": "品种/靶点",
          "align": "left"
         },
         {
          "key": "modality",
          "label": "类型",
          "align": "left"
         },
         {
          "key": "upfront",
          "label": "首付款",
          "unit": "亿$",
          "digits": 1
         },
         {
          "key": "rd_milestone",
          "label": "研发里程碑",
          "unit": "亿$",
          "digits": 1
         },
         {
          "key": "sales_milestone",
          "label": "销售里程碑",
          "unit": "亿$",
          "digits": 1
         },
         {
          "key": "total",
          "label": "潜在总额",
          "unit": "亿$",
          "digits": 1
         },
         {
          "key": "src",
          "label": "来源",
          "align": "left"
         }
        ],
        "rows": [
         {
          "id": "hr-novo",
          "date": "2026-09-29",
          "co": "恒瑞医药",
          "partner": "诺和诺德",
          "asset": "HRS-1596(GLP-1/GIP口服双激动剂)",
          "modality": "口服多肽/减重",
          "upfront": 3.0,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 26.0,
          "royalty": "分梯度",
          "region": "大中华区外全球",
          "milestones": [
           {
            "node": "首付款",
            "trigger": "签约",
            "amount": 3.0,
            "status": "已公告",
            "conf": 100
           },
           {
            "node": "开发/注册/商业化里程碑",
            "trigger": "各阶段",
            "amount": null,
            "status": "潜在上限合计26亿美元",
            "conf": 50
           }
          ],
          "src": "恒瑞公告/36氪/百度百科 2026-09",
          "conf": 100,
          "url": "https://www.cninfo.com.cn/"
         },
         {
          "id": "hansoh-avere",
          "date": "2026-07-14",
          "co": "翰森制药",
          "partner": "Avere Therapeutics",
          "asset": "HS-20118(口服环肽IL-23受体拮抗剂)全球独家许可",
          "modality": "自免/口服环肽",
          "upfront": 1.2,
          "rd_milestone": 21.8,
          "sales_milestone": null,
          "total": 23.0,
          "royalty": "分级提成+股权",
          "region": "全球（NewCo模式，翰森参与Avere定向发行）",
          "milestones": [
           {
            "node": "首付款",
            "trigger": "签约",
            "amount": 1.2,
            "status": "已公告",
            "conf": 100
           },
           {
            "node": "研发里程碑",
            "trigger": "各阶段",
            "amount": 21.8,
            "status": "待达成(潜在上限)",
            "conf": 50
           },
           {
            "node": "股权投资",
            "trigger": "参与Avere定向发行",
            "amount": null,
            "status": "已参与",
            "conf": 80
           }
          ],
          "src": "翰森制药公告/长江商报/百家号 2026-07",
          "conf": 100,
          "note": "NewCo模式出海：翰森不仅卖出管线、还参与Avere定向发行，从\"卖青苗\"转向\"共同成长\"。",
          "url": "https://www.cninfo.com.cn/"
         },
         {
          "id": "sy-novartis",
          "date": "2026-07",
          "co": "石药集团",
          "partner": "阿斯利康",
          "asset": "siRNA药物发现平台(肾脏疾病靶点)",
          "modality": "siRNA",
          "upfront": 0.3,
          "rd_milestone": 17.4,
          "sales_milestone": null,
          "total": 17.7,
          "royalty": "—",
          "region": "石药保留其中一个项目中国权益",
          "milestones": [
           {
            "node": "首付款",
            "trigger": "签约",
            "amount": 0.3,
            "status": "已公告",
            "conf": 100
           },
           {
            "node": "里程碑",
            "trigger": "临床前候选开发",
            "amount": 17.4,
            "status": "最高17.4亿美元",
            "conf": 50
           }
          ],
          "src": "爱企查/石药公告 2026-07",
          "conf": 85,
          "url": "https://www.cninfo.com.cn/"
         },
         {
          "id": "hr-bms",
          "date": "2026-05-12",
          "co": "恒瑞医药",
          "partner": "百时美施贵宝(BMS)",
          "asset": "13款早期项目(4肿瘤血液+4免疫+5共研)",
          "modality": "多领域早期管线",
          "upfront": 6.0,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 152.0,
          "royalty": "分梯度",
          "region": "BMS获大中华区外全球独家；恒瑞获BMS项目中国权益",
          "milestones": [
           {
            "node": "首付款",
            "trigger": "交割",
            "amount": 6.0,
            "status": "2026Q3交割",
            "conf": 100
           },
           {
            "node": "第一笔周年付款",
            "trigger": "1周年",
            "amount": 1.75,
            "status": "待支付",
            "conf": 90
           },
           {
            "node": "第二笔周年付款",
            "trigger": "2028年有条件",
            "amount": 1.75,
            "status": "待支付",
            "conf": 80
           },
           {
            "node": "开发/注册/商业化里程碑",
            "trigger": "13项目各阶段",
            "amount": null,
            "status": "潜在上限合计约152亿",
            "conf": 50
           }
          ],
          "src": "恒瑞公告/新华网 2026-05-12",
          "conf": 100,
          "url": "https://www.cninfo.com.cn/"
         },
         {
          "id": "pfizer-xinda",
          "date": "2026-05",
          "co": "信达生物",
          "partner": "辉瑞",
          "asset": "12项肿瘤药物研发",
          "modality": "多项目Co-Co",
          "upfront": 6.5,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 105.0,
          "royalty": "美欧共商业化分享利润",
          "region": "4项产品全球共同研发、美欧共同商业化",
          "milestones": [
           {
            "node": "首付款",
            "trigger": "签约",
            "amount": 6.5,
            "status": "已公告",
            "conf": 100
           },
           {
            "node": "里程碑",
            "trigger": "研发节点",
            "amount": null,
            "status": "总额最高105亿美元",
            "conf": 50
           },
           {
            "node": "共同商业化",
            "trigger": "美欧上市",
            "amount": null,
            "status": "分享利润",
            "conf": 80
           }
          ],
          "src": "观察者网 2026-12",
          "conf": 100
         },
         {
          "id": "ins-lilly",
          "date": "2026-03-29",
          "co": "英矽智能",
          "partner": "礼来(Lilly)",
          "asset": "临床前口服GLP-1管线(具同类最佳潜力)",
          "modality": "AI制药/代谢减重",
          "upfront": 1.15,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 27.5,
          "royalty": "分级提成",
          "region": "全球权益授权+联合研发",
          "milestones": [
           {
            "node": "协议签署/首付款",
            "trigger": "签约",
            "amount": 1.15,
            "status": "已公告",
            "conf": 100
           },
           {
            "node": "研发/注册/销售里程碑",
            "trigger": "各阶段",
            "amount": 26.35,
            "status": "待达成(潜在上限)",
            "conf": 50
           }
          ],
          "src": "英矽智能公告/知乎/百家号 2026-03-31",
          "conf": 100,
          "note": "礼来先付1.15亿美元首付款获临床前口服GLP-1管线，总价值最高27.5亿美元；此前2023年AI软件合作、2025年底研发战略合作(>1亿美元)。",
          "url": "https://www.cninfo.com.cn/"
         },
         {
          "id": "xinda-lilly",
          "date": "2026-02",
          "co": "信达生物",
          "partner": "礼来",
          "asset": "肿瘤/免疫早期全球联合研发(全新分子)",
          "modality": "早期平台合作",
          "upfront": null,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 88.5,
          "royalty": "—",
          "region": "信达主导发现至中国II期POC；礼来获大中华区外全球权益",
          "milestones": [
           {
            "node": "早期合作首付",
            "trigger": "签约",
            "amount": null,
            "status": "未披露具体首付",
            "conf": 80
           },
           {
            "node": "里程碑付款",
            "trigger": "研发节点",
            "amount": null,
            "status": "最高85亿美元",
            "conf": 50
           },
           {
            "node": "中国II期POC",
            "trigger": "概念验证完成",
            "amount": null,
            "status": "信达主导",
            "conf": 80
           }
          ],
          "src": "新华社/经济观察报 2026-02/05",
          "conf": 90
         },
         {
          "id": "sd-az",
          "date": "2026-01-30",
          "co": "石药集团",
          "partner": "阿斯利康",
          "asset": "长效多肽平台(SYH2082 GLP-1/GIPR双激动剂等8项目)",
          "modality": "多肽/减重",
          "upfront": 12.0,
          "rd_milestone": 35.0,
          "sales_milestone": 138.0,
          "total": 185.0,
          "royalty": "最高双位数",
          "region": "大中华区外全球独家；石药保留中国大陆/港澳台",
          "milestones": [
           {
            "node": "协议签署/交割",
            "trigger": "N/A",
            "amount": 12.0,
            "status": "已到账(2026-05-29)",
            "conf": 100
           },
           {
            "node": "SYH2082进入I期临床",
            "trigger": "临床前→I期",
            "amount": null,
            "status": "推进中(临床准备就绪)",
            "conf": 90
           },
           {
            "node": "研发里程碑(8项目)",
            "trigger": "临床/申报/获批节点",
            "amount": 35.0,
            "status": "待达成",
            "conf": 80
           },
           {
            "node": "销售里程碑",
            "trigger": "年净销售额门槛",
            "amount": 138.0,
            "status": "长期待达成",
            "conf": 50
           },
           {
            "node": "销售提成",
            "trigger": "净销售额",
            "amount": null,
            "status": "按双位数比例",
            "conf": 80
           }
          ],
          "src": "石药公告/每日经济新闻/求实药社 2026-01-30",
          "conf": 100,
          "url": "https://www.cninfo.com.cn/"
         },
         {
          "id": "rc-abbvie",
          "date": "2026-01-12",
          "co": "荣昌生物",
          "partner": "艾伯维(AbbVie)",
          "asset": "RC148(PD-1/VEGF双特异性抗体)",
          "modality": "双抗/肿瘤",
          "upfront": 6.5,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 56.0,
          "royalty": "分级提成",
          "region": "大中华区以外全球开发/生产/商业化独家权利",
          "milestones": [
           {
            "node": "协议签署",
            "trigger": "JPM 2026首日签约",
            "amount": null,
            "status": "已公告(2026-01-12)",
            "conf": 100
           },
           {
            "node": "协议生效",
            "trigger": "生效条件满足",
            "amount": null,
            "status": "已生效(2026-03-10)",
            "conf": 100
           },
           {
            "node": "首付款到账",
            "trigger": "生效",
            "amount": 6.5,
            "status": "已到账(2026-04-15,约44.31亿元人民币)",
            "conf": 100
           },
           {
            "node": "研发/注册/销售里程碑",
            "trigger": "各阶段",
            "amount": 49.5,
            "status": "待达成(潜在上限)",
            "conf": 50
           }
          ],
          "src": "荣昌生物公告/东方财富/phirda 2026-01~04",
          "conf": 100,
          "note": "荣昌生物迄今最大BD：首付6.5亿美元、总额最高56亿美元。技术授权收入44.62亿元推动2026H1扭亏。",
          "url": "https://data.eastmoney.com/"
         },
         {
          "id": "ins-servier",
          "date": "2026-01-05",
          "co": "英矽智能",
          "partner": "施维雅(Servier)",
          "asset": "Pharma.AI平台多靶点候选药物发现与开发",
          "modality": "AI制药/平台合作",
          "upfront": 0.32,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 8.88,
          "royalty": "共同承担研发成本",
          "region": "全球（英矽主导发现、施维雅主导后续开发）",
          "milestones": [
           {
            "node": "首付款+近期研发里程碑",
            "trigger": "签约/近期节点",
            "amount": 0.32,
            "status": "已公告",
            "conf": 100
           },
           {
            "node": "后续研发/商业化里程碑",
            "trigger": "各阶段",
            "amount": 8.56,
            "status": "待达成(潜在上限)",
            "conf": 50
           }
          ],
          "src": "英矽智能公告/百家号 2026-01-05",
          "conf": 100,
          "note": "多年期研发合作总额8.88亿美元；英矽有资格获最高3200万美元首付及近期里程碑，并选择共同承担研发成本。",
          "url": "https://www.cninfo.com.cn/"
         },
         {
          "id": "bw-novartis",
          "date": "2026",
          "co": "舶望制药",
          "partner": "诺华",
          "asset": "小核酸(siRNA)药物(两轮合作)",
          "modality": "siRNA",
          "upfront": 3.45,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": null,
          "royalty": "—",
          "region": "全球",
          "milestones": [
           {
            "node": "两轮首付款合计",
            "trigger": "签约",
            "amount": 3.45,
            "status": "已公告",
            "conf": 100
           }
          ],
          "src": "观察者网 2026-12",
          "conf": 100
         },
         {
          "id": "innoc-zenas",
          "date": "2025-10-08",
          "co": "诺诚健华",
          "partner": "Zenas BioPharma",
          "asset": "奥布替尼(orelabrutinib,BTK抑制剂)自免领域海外权益",
          "modality": "BTK/自免",
          "upfront": 1.0,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 20.0,
          "royalty": "最高十几%分级提成",
          "region": "大中华区以外全球（含700万股Zenas普通股）",
          "milestones": [
           {
            "node": "首付款+近期里程碑",
            "trigger": "签约",
            "amount": 1.0,
            "status": "已公告(1亿美元+700万股)",
            "conf": 100
           },
           {
            "node": "研发/注册/商业化里程碑",
            "trigger": "各阶段",
            "amount": 19.0,
            "status": "待达成(潜在上限)",
            "conf": 50
           }
          ],
          "src": "诺诚健华公告/东方财富/百家号 2025-10-08",
          "conf": 100,
          "note": "奥布替尼二次出海：获1亿美元首付+近期里程碑、700万股Zenas普通股，总额或超20亿美元；此前2021年曾授权Biogen(首付1.25亿美元)。",
          "url": "https://data.eastmoney.com/"
         },
         {
          "id": "hansoh-roche",
          "date": "2025-10",
          "co": "翰森制药",
          "partner": "罗氏(Roche)",
          "asset": "HS-20110(CDH17 ADC)全球独占许可(不含中国内地及港澳台)",
          "modality": "ADC/肿瘤",
          "upfront": 0.8,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 15.3,
          "royalty": "分级提成",
          "region": "大中华区以外全球",
          "milestones": [
           {
            "node": "首付款",
            "trigger": "签约",
            "amount": 0.8,
            "status": "已公告(8000万美元)",
            "conf": 100
           },
           {
            "node": "研发/注册/销售里程碑",
            "trigger": "各阶段",
            "amount": 14.5,
            "status": "待达成(潜在上限)",
            "conf": 50
           }
          ],
          "src": "翰森制药公告/百度百科/新浪财经 2025-10",
          "conf": 100,
          "note": "2025年10月罗氏以8000万美元首付款签下CDH17 ADC HS-20110，里程碑最高14.5亿美元；2026-10双方再达成ADC战略合作(潜在超155亿美元)。",
          "url": "https://finance.sina.com.cn/"
         },
         {
          "id": "metis-yinan",
          "date": "2025-09",
          "co": "剂泰科技",
          "partner": "浙江引安医药",
          "asset": "MTS-004(AI赋能PBA假性延髓情绪失控制剂)",
          "modality": "AI制剂/纳米递送",
          "upfront": 0.14,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 2.75,
          "royalty": "—",
          "region": "中国（独家授权）",
          "milestones": [
           {
            "node": "首付款(分期)",
            "trigger": "签约",
            "amount": 0.14,
            "status": "已到账(1亿元人民币,分期)",
            "conf": 100
           },
           {
            "node": "适应症里程碑",
            "trigger": "获批/销售",
            "amount": 2.6,
            "status": "待达成(18.45亿元人民币)",
            "conf": 60
           },
           {
            "node": "适应症拓展里程碑",
            "trigger": "拓展适应症",
            "amount": 0.14,
            "status": "待达成(1亿元人民币)",
            "conf": 50
           }
          ],
          "src": "剂泰科技招股书/证券时报/21世纪经济报道 2025-09",
          "conf": 100,
          "note": "MTS-004为中国首个完成III期的AI赋能制剂创新药。首付1亿元人民币(约0.14亿美元)、PBA适应症总里程碑18.45亿元人民币、拓展里程碑最高1亿元人民币；此处按⚠️人民币口径折算展示，原始金额以人民币计。",
          "url": "https://www.cninfo.com.cn/"
         },
         {
          "id": "xt-dovetree",
          "date": "2025-08-05",
          "co": "晶泰控股",
          "partner": "DoveTree Medicines",
          "asset": "AI+机器人药物发现平台多项目管线合作",
          "modality": "AI制药/平台合作",
          "upfront": 0.51,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 59.9,
          "royalty": "按项目分成",
          "region": "全球（多项目管线合作）",
          "milestones": [
           {
            "node": "协议签署/首付款",
            "trigger": "签约",
            "amount": 0.51,
            "status": "已到账(首付款约4亿港元)",
            "conf": 100
           },
           {
            "node": "第二笔付款",
            "trigger": "项目进展",
            "amount": null,
            "status": "已到账(2026-05-29)",
            "conf": 100
           },
           {
            "node": "后续管线里程碑",
            "trigger": "研发/商业化节点",
            "amount": 59.4,
            "status": "待达成(潜在上限)",
            "conf": 50
           }
          ],
          "src": "晶泰控股公告/上证报/中华网 2025-08、2026-05",
          "conf": 100,
          "note": "总订单约470亿港元(59.9亿美元)，首付约5100万美元(4亿港元)，创AI+机器人新药研发订单纪录；2026-05收到第二笔付款。",
          "url": "https://www.cninfo.com.cn/"
         },
         {
          "id": "hr-gsk",
          "date": "2025-07",
          "co": "恒瑞医药",
          "partner": "GSK",
          "asset": "HRS-9821(PDE3/4抑制剂)+11早期项目",
          "modality": "呼吸/早期管线",
          "upfront": 5.0,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 125.0,
          "royalty": "分梯度",
          "region": "大中华区外全球",
          "milestones": [
           {
            "node": "首付款",
            "trigger": "签约",
            "amount": 5.0,
            "status": "已公告",
            "conf": 100
           },
           {
            "node": "里程碑",
            "trigger": "开发/注册/销售",
            "amount": null,
            "status": "潜在总额125亿美元",
            "conf": 50
           }
          ],
          "src": "经济观察报 2026-02",
          "conf": 90
         },
         {
          "id": "ssgj-pfizer",
          "date": "2025-05-20",
          "co": "三生制药/三生国健",
          "partner": "辉瑞",
          "asset": "SSGJ-707(PD-1/VEGF双抗)",
          "modality": "双抗",
          "upfront": 12.5,
          "rd_milestone": 48.0,
          "sales_milestone": null,
          "total": 60.5,
          "royalty": "梯度双位数",
          "region": "中国外全球权益；另1亿美元股权投资",
          "milestones": [
           {
            "node": "首付款+股权",
            "trigger": "签约",
            "amount": 12.5,
            "status": "已到账；另1亿股权",
            "conf": 100
           },
           {
            "node": "开发/监管/销售里程碑",
            "trigger": "全球临床与销售",
            "amount": 48.0,
            "status": "待达成",
            "conf": 80
           },
           {
            "node": "全球III期启动",
            "trigger": "NSCLC/CRC等",
            "amount": null,
            "status": "已启动9项国际多中心III期(2025-10)",
            "conf": 100
           },
           {
            "node": "销售提成",
            "trigger": "净销售额",
            "amount": null,
            "status": "梯度双位数",
            "conf": 80
           }
          ],
          "src": "三生公告/环球网/观察者网 2025-05",
          "conf": 100,
          "url": "https://www.cninfo.com.cn/"
         },
         {
          "id": "xinda-takeda",
          "date": "2025",
          "co": "信达生物",
          "partner": "武田制药",
          "asset": "战略合作(Co-Co模式)",
          "modality": "平台/多项目",
          "upfront": null,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 114.0,
          "royalty": "40/60成本利润分担",
          "region": "全球；按40/60分担成本与利润",
          "milestones": [
           {
            "node": "合作首付",
            "trigger": "签约",
            "amount": null,
            "status": "未披露",
            "conf": 80
           },
           {
            "node": "里程碑",
            "trigger": "研发节点",
            "amount": null,
            "status": "总额114亿美元",
            "conf": 50
           },
           {
            "node": "全球商业化",
            "trigger": "Co-Co",
            "amount": null,
            "status": "共担成本共享利润",
            "conf": 80
           }
          ],
          "src": "经济观察报 2026-02",
          "conf": 85
         },
         {
          "id": "bl-bms",
          "date": "2023-12-11",
          "co": "百利天恒/SystImmune",
          "partner": "百时美施贵宝(BMS)",
          "asset": "BL-B01D1(EGFR×HER3双抗ADC)",
          "modality": "双抗ADC(FIC)",
          "upfront": 8.0,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 84.0,
          "royalty": "分级",
          "region": "全球(美国共同商业化)",
          "milestones": [
           {
            "node": "首付款",
            "trigger": "签约",
            "amount": 8.0,
            "status": "已到账",
            "conf": 100
           },
           {
            "node": "开发里程碑",
            "trigger": "临床/获批",
            "amount": null,
            "status": "待达成",
            "conf": 80
           },
           {
            "node": "销售里程碑",
            "trigger": "销售门槛",
            "amount": null,
            "status": "总额上限84亿美元",
            "conf": 50
           }
          ],
          "src": "百利天恒公告/BMS 2023-12",
          "conf": 100,
          "url": "https://www.cninfo.com.cn/"
         },
         {
          "id": "kl-msd",
          "date": "2022-2025",
          "co": "科伦博泰",
          "partner": "默沙东",
          "asset": "sac-TMT(SKB264,TROP2 ADC)等多项ADC",
          "modality": "ADC",
          "upfront": 1.75,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 100.0,
          "royalty": "最高双位数",
          "region": "大中华区外全球",
          "milestones": [
           {
            "node": "首付款(历史多笔)",
            "trigger": "多次交易",
            "amount": 1.75,
            "status": "累计超亿美元",
            "conf": 80
           },
           {
            "node": "SKB264 TNBC/NSCLC获批",
            "trigger": "监管获批",
            "amount": null,
            "status": "已获批TNBC",
            "conf": 100
           },
           {
            "node": "III期读出",
            "trigger": "乳腺癌/肺癌",
            "amount": null,
            "status": "2029-2031",
            "conf": 50
           }
          ],
          "src": "科伦博泰公告/默沙东公开资料",
          "conf": 85,
          "url": "https://www.cninfo.com.cn/"
         },
         {
          "id": "ak-summit",
          "date": "2022-12-06",
          "co": "康方生物",
          "partner": "Summit Therapeutics",
          "asset": "依沃西AK112(PD-1/VEGF双抗)",
          "modality": "双抗(FIC)",
          "upfront": 5.0,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 50.0,
          "royalty": "低个位数~双位数",
          "region": "美国/加拿大/欧洲/日本等；康方保留中国权益",
          "milestones": [
           {
            "node": "首付款",
            "trigger": "签约",
            "amount": 5.0,
            "status": "已到账",
            "conf": 100
           },
           {
            "node": "HARMONi-2 PFS读出",
            "trigger": "mPFS 11.14 vs 5.82月",
            "amount": null,
            "status": "2024阳性",
            "conf": 100
           },
           {
            "node": "HARMONi-2 OS读出",
            "trigger": "mOS 30.8 vs 22.6月",
            "amount": null,
            "status": "2026-09 WCLC阳性",
            "conf": 100
           },
           {
            "node": "HARMONi-3肺鳞癌PFS",
            "trigger": "10.4 vs 6.4月",
            "amount": null,
            "status": "2026-11阳性",
            "conf": 100
           },
           {
            "node": "监管/销售里程碑",
            "trigger": "获批与销售",
            "amount": null,
            "status": "上限合计50亿美元",
            "conf": 50
           }
          ],
          "src": "康方公告/WCLC 2026/百度百科",
          "conf": 100,
          "url": "https://www.wclc.org/"
         },
         {
          "id": "bgb-novartis",
          "date": "2021-01",
          "co": "百济神州",
          "partner": "诺华(Novartis)",
          "asset": "替雷利珠单抗(PD-1)海外开发/商业化",
          "modality": "PD-1单抗",
          "upfront": 6.5,
          "rd_milestone": null,
          "sales_milestone": null,
          "total": 22.0,
          "royalty": "分级提成",
          "region": "大中华区以外全球",
          "milestones": [
           {
            "node": "首付款",
            "trigger": "签约",
            "amount": 6.5,
            "status": "已到账",
            "conf": 100
           },
           {
            "node": "研发/注册/销售里程碑",
            "trigger": "各阶段",
            "amount": 15.5,
            "status": "部分达成/待达成",
            "conf": 60
           }
          ],
          "src": "百济神州公告/百度百科 2021-01",
          "conf": 100,
          "note": "中国PD-1早期出海标志性交易，首付6.5亿美元；百济凭自主海外销售+授权交易位列2026出海十强之首。",
          "url": "https://www.cninfo.com.cn/"
         }
        ],
        "note": "来源：公司公告/权威媒体。未披露字段显示—。",
        "_region": "cn"
       },
       {
        "type": "network",
        "id": "bdnet",
        "title": "授权方—合作方网络",
        "subtitle": "基于上表真实交易；节点大小=首付款",
        "height": 440,
        "note": "仅展示已核验公告交易。",
        "_region": "cn"
       },
       {
        "type": "table",
        "id": "bdByCompany",
        "title": "按公司BD授权全览（点击公司展开 · 每家≥3条）",
        "subtitle": "点击公司名展开该公司的全部授权/合作明细；金额(亿美元)降序",
        "columns": [
         {
          "key": "co",
          "label": "公司",
          "align": "left"
         },
         {
          "key": "date",
          "label": "日期",
          "align": "left"
         },
         {
          "key": "partner",
          "label": "受让/合作方",
          "align": "left"
         },
         {
          "key": "asset",
          "label": "品种/项目",
          "align": "left",
          "wrap": true
         },
         {
          "key": "modality",
          "label": "领域",
          "align": "left"
         },
         {
          "key": "upfront",
          "label": "首付(亿$)",
          "digits": 2
         },
         {
          "key": "total",
          "label": "总额(亿$)",
          "digits": 1
         },
         {
          "key": "region",
          "label": "区域",
          "align": "left"
         },
         {
          "key": "src",
          "label": "来源",
          "align": "left"
         }
        ],
        "rows": [
         {
          "co": "百济神州",
          "date": "2021-01",
          "partner": "诺华(Novartis)",
          "asset": "替雷利珠单抗(PD-1)",
          "modality": "PD-1单抗",
          "upfront": 6.5,
          "total": 22.0,
          "region": "",
          "src": "公司公告2021",
          "note": "",
          "conf": 100
         },
         {
          "co": "百济神州",
          "date": "2023",
          "partner": "诺华",
          "asset": "百泽安海外多适应症",
          "modality": "PD-1",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "里程碑持续兑现",
          "conf": 100
         },
         {
          "co": "百济神州",
          "date": "2024",
          "partner": " various",
          "asset": "多项临床合作/授权",
          "modality": "肿瘤",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "合作为主，自主全球化为核心",
          "conf": 100
         },
         {
          "co": "药明康德",
          "date": "持续",
          "partner": "全球MNC客户",
          "asset": "CRDMO研发生产合作(客户项目)",
          "modality": "CRDMO",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "平台型业务，非传统License-out",
          "conf": 100
         },
         {
          "co": "药明康德",
          "date": "持续",
          "partner": "全球药企",
          "asset": "WuXi ATU细胞基因疗法合作",
          "modality": "CTDMO",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "药明康德",
          "date": "持续",
          "partner": "全球药企",
          "asset": "测试业务合作",
          "modality": "CRO",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "恒瑞医药",
          "date": "2026-05-12",
          "partner": "百时美施贵宝(BMS)",
          "asset": "13款早期项目(肿瘤/免疫/共研)",
          "modality": "多领域",
          "upfront": 6.0,
          "total": 152.0,
          "region": "大中华区外全球",
          "src": "公司公告2026-05",
          "note": "",
          "conf": 100
         },
         {
          "co": "恒瑞医药",
          "date": "2025-07",
          "partner": "GSK",
          "asset": "HRS-9821(PDE3/4抑制剂)+11早期项目",
          "modality": "呼吸/多领域",
          "upfront": 5.0,
          "total": 125.0,
          "region": "",
          "src": "公司公告2025-07",
          "note": "",
          "conf": 100
         },
         {
          "co": "恒瑞医药",
          "date": "2026-09-29",
          "partner": "诺和诺德",
          "asset": "HRS-1596(GLP-1/GIP口服双激动剂)",
          "modality": "口服多肽/减重",
          "upfront": 3.0,
          "total": 26.0,
          "region": "大中华区外全球",
          "src": "公司公告2026-09",
          "note": "",
          "conf": 100
         },
         {
          "co": "恒瑞医药",
          "date": "2026",
          "partner": "默克(Merck KGaA)",
          "asset": "HRS-5346(Lp(a)抑制剂)等",
          "modality": "心血管",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "首付款未披露",
          "conf": 100
         },
         {
          "co": "迈瑞医疗",
          "date": "持续",
          "partner": "海外经销商",
          "asset": "器械产品国际注册与销售合作",
          "modality": "器械",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "器械出海以注册+渠道为主，非BD授权",
          "conf": 100
         },
         {
          "co": "迈瑞医疗",
          "date": "持续",
          "partner": "海外合作伙伴",
          "asset": "高端影像设备海外合作",
          "modality": "影像设备",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "迈瑞医疗",
          "date": "持续",
          "partner": "海外合作伙伴",
          "asset": "生命信息与支持产品海外合作",
          "modality": "监护/麻醉设备",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "翰森制药",
          "date": "2026-07-14",
          "partner": "Avere Therapeutics",
          "asset": "早期项目授权",
          "modality": "肿瘤",
          "upfront": 1.2,
          "total": 23.0,
          "region": "",
          "src": "公司公告2026-07",
          "note": "",
          "conf": 100
         },
         {
          "co": "翰森制药",
          "date": "2026-11-25",
          "partner": "拜耳(Bayer)",
          "asset": "EGFR/c-Met双抗ADC",
          "modality": "ADC",
          "upfront": null,
          "total": 32.5,
          "region": "",
          "src": "公司公告2026-11",
          "note": "",
          "conf": 100
         },
         {
          "co": "翰森制药",
          "date": "2025-10",
          "partner": "罗氏(Roche)",
          "asset": "HS-10370等早期项目",
          "modality": "肿瘤",
          "upfront": 0.8,
          "total": 15.3,
          "region": "",
          "src": "公司公告2025-10",
          "note": "",
          "conf": 100
         },
         {
          "co": "药明生物",
          "date": "持续",
          "partner": "全球MNC客户",
          "asset": "生物药CRDMO合作",
          "modality": "CRDMO",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "平台型业务",
          "conf": 100
         },
         {
          "co": "药明生物",
          "date": "持续",
          "partner": "合作药企",
          "asset": "WuXiBody双抗平台授权",
          "modality": "双抗平台",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "药明生物",
          "date": "持续",
          "partner": "合作药企",
          "asset": "ADC CDMO合作",
          "modality": "ADC",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "信达生物",
          "date": "2026-05",
          "partner": "辉瑞",
          "asset": "肿瘤/免疫早期全球联合研发",
          "modality": "多领域",
          "upfront": 6.5,
          "total": 105.0,
          "region": "",
          "src": "公司公告2026-05",
          "note": "",
          "conf": 100
         },
         {
          "co": "信达生物",
          "date": "2025",
          "partner": "武田制药",
          "asset": "多款肿瘤药物研发",
          "modality": "肿瘤",
          "upfront": null,
          "total": 114.0,
          "region": "",
          "src": "公司公告2025",
          "note": "",
          "conf": 100
         },
         {
          "co": "信达生物",
          "date": "2026-02",
          "partner": "礼来(Lilly)",
          "asset": "战略合作(Co-Co模式)",
          "modality": "多领域",
          "upfront": null,
          "total": 88.5,
          "region": "",
          "src": "公司公告2026-02",
          "note": "",
          "conf": 100
         },
         {
          "co": "信达生物",
          "date": "2026-11",
          "partner": "Ollin Biosciences(NewCo)",
          "asset": "NewCo合作方被强生22亿美元收购",
          "modality": "眼科",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告2026-11",
          "note": "",
          "conf": 100
         },
         {
          "co": "中国生物制药",
          "date": "2026-12",
          "partner": "多个MNC",
          "asset": "LM-302等Claudin18.2 ADC海外权益",
          "modality": "ADC",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告2026-12",
          "note": "拟纳入突破性治疗，BD潜力（研判）",
          "conf": 100
         },
         {
          "co": "中国生物制药",
          "date": "2025",
          "partner": "合作方",
          "asset": "安罗替尼联合疗法海外",
          "modality": "TKI",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "联合疗法授权",
          "conf": 100
         },
         {
          "co": "中国生物制药",
          "date": "2024",
          "partner": "多个合作方",
          "asset": "生物药平台合作",
          "modality": "生物药",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "平台合作",
          "conf": 100
         },
         {
          "co": "科伦博泰生物",
          "date": "2022-2025",
          "partner": "默沙东(MSD)",
          "asset": "sac-TMT(SKB264,TROP2 ADC)等多项ADC",
          "modality": "ADC",
          "upfront": 1.75,
          "total": 100.0,
          "region": "",
          "src": "公司公告",
          "note": "",
          "conf": 100
         },
         {
          "co": "科伦博泰生物",
          "date": "2024",
          "partner": "默沙东",
          "asset": "多项ADC临床里程碑",
          "modality": "ADC",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "研发里程碑持续兑现",
          "conf": 100
         },
         {
          "co": "科伦博泰生物",
          "date": "2025",
          "partner": "Windward Bio(NewCo)",
          "asset": "SKB378等海外权益(NewCo)",
          "modality": "小分子",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告2025",
          "note": "",
          "conf": 100
         },
         {
          "co": "百利天恒",
          "date": "2023-12-11",
          "partner": "百时美施贵宝(BMS)",
          "asset": "BL-B01D1(EGFR×HER3双抗ADC)",
          "modality": "双抗ADC",
          "upfront": 8.0,
          "total": 84.0,
          "region": "",
          "src": "公司公告2023",
          "note": "",
          "conf": 100
         },
         {
          "co": "百利天恒",
          "date": "2026-11-18",
          "partner": "BMS",
          "asset": "BL-B01D1第二笔里程碑付款",
          "modality": "双抗ADC",
          "upfront": 2.5,
          "total": null,
          "region": "",
          "src": "公司公告2026-11",
          "note": "",
          "conf": 100
         },
         {
          "co": "百利天恒",
          "date": "2024",
          "partner": "BMS",
          "asset": "BL-B01D1海外注册里程碑",
          "modality": "双抗ADC",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "后续里程碑待触发",
          "conf": 100
         },
         {
          "co": "云南白药",
          "date": "持续",
          "partner": "海外经销商",
          "asset": "云南白药系列海外销售合作",
          "modality": "中成药",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "中药出海",
          "conf": 100
         },
         {
          "co": "云南白药",
          "date": "持续",
          "partner": "合作方",
          "asset": "健康品合作",
          "modality": "日化",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "云南白药",
          "date": "持续",
          "partner": "合作方",
          "asset": "药品事业部工业品合作",
          "modality": "中成药",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "联影医疗",
          "date": "持续",
          "partner": "海外合作伙伴",
          "asset": "高端影像设备出海合作",
          "modality": "影像设备",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "器械出海",
          "conf": 100
         },
         {
          "co": "联影医疗",
          "date": "持续",
          "partner": "科研机构",
          "asset": "产学研合作",
          "modality": "设备",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "联影医疗",
          "date": "持续",
          "partner": "海外合作伙伴",
          "asset": "放疗/核医学设备海外合作",
          "modality": "放疗设备",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "石药集团",
          "date": "2026-01-30",
          "partner": "阿斯利康",
          "asset": "长效多肽平台(SYH2082 GLP-1/GIPR等8项目)",
          "modality": "多肽/减重",
          "upfront": 12.0,
          "total": 185.0,
          "region": "",
          "src": "公司公告2026-01",
          "note": "",
          "conf": 100
         },
         {
          "co": "石药集团",
          "date": "2026-07",
          "partner": "阿斯利康",
          "asset": "siRNA药物发现平台(肾脏疾病靶点)",
          "modality": "小核酸",
          "upfront": 0.3,
          "total": 17.7,
          "region": "",
          "src": "公司公告2026-07",
          "note": "",
          "conf": 100
         },
         {
          "co": "石药集团",
          "date": "2025",
          "partner": "多个MNC",
          "asset": "多款ADC/小分子授权",
          "modality": "肿瘤",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "平台型授权",
          "conf": 100
         },
         {
          "co": "爱尔眼科",
          "date": "持续",
          "partner": "合作机构",
          "asset": "眼科医疗服务网络合作",
          "modality": "医疗服务",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "服务连锁，非BD授权",
          "conf": 100
         },
         {
          "co": "爱尔眼科",
          "date": "持续",
          "partner": "设备/技术合作",
          "asset": "屈光/白内障技术合作",
          "modality": "医疗技术",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "爱尔眼科",
          "date": "持续",
          "partner": "合作方",
          "asset": "视光服务合作",
          "modality": "近视防控",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "片仔癀",
          "date": "持续",
          "partner": "海外经销商",
          "asset": "片仔癀海外销售合作",
          "modality": "中成药",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "稀缺中药，海外渠道有限",
          "conf": 100
         },
         {
          "co": "片仔癀",
          "date": "持续",
          "partner": "合作方",
          "asset": "大健康产品合作",
          "modality": "日化",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "片仔癀",
          "date": "持续",
          "partner": "合作方",
          "asset": "安宫牛黄丸等品种合作",
          "modality": "中成药",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "康方生物",
          "date": "2022-12-06",
          "partner": "Summit Therapeutics",
          "asset": "依沃西单抗AK112(PD-1/VEGF双抗)",
          "modality": "双抗",
          "upfront": 5.0,
          "total": 50.0,
          "region": "",
          "src": "公司公告2022",
          "note": "",
          "conf": 100
         },
         {
          "co": "康方生物",
          "date": "2025",
          "partner": "Summit",
          "asset": "依沃西海外里程碑(注册/销售)",
          "modality": "双抗",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "临床进展触发里程碑",
          "conf": 100
         },
         {
          "co": "康方生物",
          "date": "2024",
          "partner": "多个合作方",
          "asset": "卡度尼利/AK104海外权益",
          "modality": "双抗",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "探索海外合作",
          "conf": 100
         },
         {
          "co": "康龙化成",
          "date": "持续",
          "partner": "全球药企",
          "asset": "全流程研发服务合作",
          "modality": "CRDMO",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "平台型业务",
          "conf": 100
         },
         {
          "co": "康龙化成",
          "date": "持续",
          "partner": "合作药企",
          "asset": "CMC生产合作",
          "modality": "CDMO",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "康龙化成",
          "date": "持续",
          "partner": "合作药企",
          "asset": "临床研究服务合作",
          "modality": "CRO",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "新和成",
          "date": "持续",
          "partner": "全球客户",
          "asset": "维生素/蛋氨酸销售合作",
          "modality": "原料药",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "原料药以销售为主，无BD授权",
          "conf": 100
         },
         {
          "co": "新和成",
          "date": "持续",
          "partner": "合作方",
          "asset": "营养品技术合作",
          "modality": "营养品",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "新和成",
          "date": "持续",
          "partner": "全球客户",
          "asset": "香精香料/新材料销售合作",
          "modality": "精细化工",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "科伦药业",
          "date": "2022-2025",
          "partner": "默沙东(MSD)",
          "asset": "ADC平台授权(通过科伦博泰)",
          "modality": "ADC",
          "upfront": 1.75,
          "total": 100.0,
          "region": "",
          "src": "公司公告",
          "note": "控股科伦博泰，见其BD",
          "conf": 100
         },
         {
          "co": "科伦药业",
          "date": "2024",
          "partner": "合作方",
          "asset": "大输液/制剂海外",
          "modality": "注射剂",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "",
          "conf": 100
         },
         {
          "co": "科伦药业",
          "date": "2025",
          "partner": "合作方",
          "asset": "创新药海外合作",
          "modality": "肿瘤",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "",
          "conf": 100
         },
         {
          "co": "海思科",
          "date": "2025",
          "partner": "合作方",
          "asset": "HSK系列海外权益",
          "modality": "小分子",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "创新药出海探索",
          "conf": 100
         },
         {
          "co": "海思科",
          "date": "2024",
          "partner": "多个合作方",
          "asset": "环泊酚海外注册",
          "modality": "麻醉药",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "",
          "conf": 100
         },
         {
          "co": "海思科",
          "date": "2023",
          "partner": "合作方",
          "asset": "HSK16149海外权益",
          "modality": "镇痛",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "",
          "conf": 100
         },
         {
          "co": "上海医药",
          "date": "2025",
          "partner": "合作方",
          "asset": "创新药平台合作",
          "modality": "多领域",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "工商业一体化出海",
          "conf": 100
         },
         {
          "co": "上海医药",
          "date": "2024",
          "partner": "多个MNC",
          "asset": "生物药/化药代理与合作",
          "modality": "多领域",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "",
          "conf": 100
         },
         {
          "co": "上海医药",
          "date": "2023",
          "partner": "合作方",
          "asset": "中药国际化",
          "modality": "中药",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "",
          "conf": 100
         },
         {
          "co": "复星医药",
          "date": "2025",
          "partner": "多个MNC",
          "asset": "生物类似药海外权益",
          "modality": "生物类似药",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "国际化授权",
          "conf": 100
         },
         {
          "co": "复星医药",
          "date": "2024",
          "partner": "合作方",
          "asset": "HLX系列单抗海外权益",
          "modality": "单抗",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "",
          "conf": 100
         },
         {
          "co": "复星医药",
          "date": "2023",
          "partner": "合作方",
          "asset": "小分子创新药License-in/out",
          "modality": "小分子",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "双向授权",
          "conf": 100
         },
         {
          "co": "荣昌生物",
          "date": "2026-01-12",
          "partner": "艾伯维(AbbVie)",
          "asset": "RC148等",
          "modality": "双抗",
          "upfront": 6.5,
          "total": 56.0,
          "region": "",
          "src": "公司公告2026-01",
          "note": "",
          "conf": 100
         },
         {
          "co": "荣昌生物",
          "date": "2021",
          "partner": "Seagen/Pfizer",
          "asset": "维迪西妥单抗(HER2 ADC)海外权益",
          "modality": "ADC",
          "upfront": 2.0,
          "total": 26.0,
          "region": "",
          "src": "公司公告2021",
          "note": "",
          "conf": 100
         },
         {
          "co": "荣昌生物",
          "date": "2026-11-13",
          "partner": "Vor Bio",
          "asset": "RC298等许可协议",
          "modality": "肿瘤",
          "upfront": 0.56,
          "total": null,
          "region": "",
          "src": "公司公告2026-11",
          "note": "",
          "conf": 100
         },
         {
          "co": "凯莱英",
          "date": "持续",
          "partner": "全球药企(辉瑞等)",
          "asset": "小分子CDMO订单合作",
          "modality": "CDMO",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "订单驱动，非BD授权",
          "conf": 100
         },
         {
          "co": "凯莱英",
          "date": "持续",
          "partner": "合作药企",
          "asset": "新兴业务CDMO合作",
          "modality": "多肽/ADC",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "凯莱英",
          "date": "持续",
          "partner": "合作药企",
          "asset": "临床研究服务合作",
          "modality": "CRO",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "华润三九",
          "date": "持续",
          "partner": "海外经销商",
          "asset": "CHC产品海外销售",
          "modality": "OTC",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "中药OTC出海有限",
          "conf": 100
         },
         {
          "co": "华润三九",
          "date": "持续",
          "partner": "合作方",
          "asset": "三七产品合作",
          "modality": "中药",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "华润三九",
          "date": "持续",
          "partner": "合作方",
          "asset": "处方药业务合作",
          "modality": "中成药",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "华东医药",
          "date": "2024",
          "partner": "合作方",
          "asset": "利拉鲁肽减重海外权益",
          "modality": "GLP-1",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "减重品种出海探索",
          "conf": 100
         },
         {
          "co": "华东医药",
          "date": "2025",
          "partner": "多个合作方",
          "asset": "ADC/医美产品海外",
          "modality": "ADC/医美",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "",
          "conf": 100
         },
         {
          "co": "华东医药",
          "date": "2023",
          "partner": "合作方",
          "asset": "内分泌品种国际注册",
          "modality": "降糖药",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "",
          "conf": 100
         },
         {
          "co": "诺诚健华",
          "date": "2025-10-08",
          "partner": "Zenas BioPharma",
          "asset": "奥布替尼海外权益(部分)",
          "modality": "BTK",
          "upfront": 1.0,
          "total": 20.0,
          "region": "",
          "src": "公司公告2025-10",
          "note": "",
          "conf": 100
         },
         {
          "co": "诺诚健华",
          "date": "2024",
          "partner": "多个合作方",
          "asset": "ICP系列海外权益",
          "modality": "小分子",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "自免管线出海探索",
          "conf": 100
         },
         {
          "co": "诺诚健华",
          "date": "2023",
          "partner": "InnoCare海外伙伴",
          "asset": "奥布替尼多适应症授权",
          "modality": "BTK",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "里程碑待兑现",
          "conf": 100
         },
         {
          "co": "晶泰控股",
          "date": "2025-08-05",
          "partner": "DoveTree Medicines",
          "asset": "AI制药多靶点管线合作",
          "modality": "AI平台",
          "upfront": 0.51,
          "total": 59.9,
          "region": "",
          "src": "公司公告2025-08",
          "note": "",
          "conf": 100
         },
         {
          "co": "晶泰控股",
          "date": "2025",
          "partner": "默克/强生等",
          "asset": "AI for Science平台合作",
          "modality": "AI平台",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "平台合作",
          "conf": 100
         },
         {
          "co": "晶泰控股",
          "date": "2024",
          "partner": "多个药企",
          "asset": "AI药物发现服务",
          "modality": "AI平台",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "服务平台",
          "conf": 100
         },
         {
          "co": "三生制药",
          "date": "2025-05-20",
          "partner": "辉瑞",
          "asset": "SSGJ-707(PD-1/VEGF双抗)",
          "modality": "双抗",
          "upfront": 12.5,
          "total": 60.5,
          "region": "",
          "src": "公司公告2025-05",
          "note": "",
          "conf": 100
         },
         {
          "co": "三生制药",
          "date": "2026",
          "partner": "辉瑞",
          "asset": "SSGJ-707海外临床里程碑",
          "modality": "双抗",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "全球III期推进",
          "conf": 100
         },
         {
          "co": "三生制药",
          "date": "2024",
          "partner": "多个合作方",
          "asset": "特比澳/益比奥海外权益",
          "modality": "生物药",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "成熟品种出海",
          "conf": 100
         },
         {
          "co": "泰格医药",
          "date": "持续",
          "partner": "全球药企",
          "asset": "临床试验技术服务合作",
          "modality": "CRO",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "服务型业务",
          "conf": 100
         },
         {
          "co": "泰格医药",
          "date": "持续",
          "partner": "合作方",
          "asset": "数智化临床研究合作",
          "modality": "RWS",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "泰格医药",
          "date": "持续",
          "partner": "合作方",
          "asset": "临床试验实验室服务合作",
          "modality": "中心实验室",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "智飞生物",
          "date": "持续",
          "partner": "默沙东(MSD)",
          "asset": "HPV疫苗中国独家代理",
          "modality": "疫苗代理",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报2026中报",
          "note": "2026H1代理收入35.95亿元",
          "conf": 100
         },
         {
          "co": "智飞生物",
          "date": "持续",
          "partner": "合作方",
          "asset": "自主疫苗海外注册",
          "modality": "疫苗",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "智飞生物",
          "date": "持续",
          "partner": "合作方",
          "asset": "微卡(结核疫苗)推广合作",
          "modality": "疫苗",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司年报",
          "note": "",
          "conf": 100
         },
         {
          "co": "剂泰科技",
          "date": "2025-09",
          "partner": "浙江引安医药",
          "asset": "MTS-004等递送管线",
          "modality": "AI递送",
          "upfront": 0.14,
          "total": 2.75,
          "region": "",
          "src": "公司公告2025-09",
          "note": "",
          "conf": 100
         },
         {
          "co": "剂泰科技",
          "date": "2024",
          "partner": "多个合作方",
          "asset": "NanoForge递送平台合作",
          "modality": "递送平台",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "平台合作",
          "conf": 100
         },
         {
          "co": "剂泰科技",
          "date": "2025",
          "partner": "科研机构",
          "asset": "AI递送联合开发",
          "modality": "递送平台",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "联合研发",
          "conf": 100
         },
         {
          "co": "英矽智能",
          "date": "2026-03-29",
          "partner": "礼来(Lilly)",
          "asset": "Pharma.AI平台+候选药物",
          "modality": "AI平台",
          "upfront": 1.15,
          "total": 27.5,
          "region": "",
          "src": "公司公告2026-03",
          "note": "",
          "conf": 100
         },
         {
          "co": "英矽智能",
          "date": "2026-01-05",
          "partner": "施维雅(Servier)",
          "asset": "AI发现抗肿瘤管线",
          "modality": "AI平台",
          "upfront": 0.32,
          "total": 8.88,
          "region": "",
          "src": "公司公告2026-01",
          "note": "",
          "conf": 100
         },
         {
          "co": "英矽智能",
          "date": "2025",
          "partner": "多个MNC",
          "asset": "AI平台合作(Exel/Menarini等)",
          "modality": "AI平台",
          "upfront": null,
          "total": null,
          "region": "",
          "src": "公司公告",
          "note": "平台型合作",
          "conf": 100
         }
        ],
        "csv": true,
        "note": "每家核心公司≥3条，按首付款+总额金额降序（重要性）。器械/服务/中药/原料药型公司无传统License-out，列真实商业合作并在备注标注性质。来源：公司公告、bd_news、站点既有BD交易库；金额单位为亿美元，未披露显示—。研判字段已标注，非投资建议。",
        "_region": "cn",
        "foldByCompany": true
       }
      ],
      "us": [
       {
        "type": "chart",
        "id": "usma",
        "title": "大型交易金额（并购口径）",
        "subtitle": "亿美元，公告口径；类目旋转+缩放确保完整显示",
        "height": 400,
        "x": [
         "Novo",
         "强生",
         "诺华",
         "辉瑞",
         "辉瑞",
         "默克",
         "赛诺菲",
         "赛默飞",
         "默克",
         "Genmab",
         "诺和诺德",
         "BioMarin",
         "默克",
         "罗氏",
         "诺华",
         "强生",
         "艾伯维",
         "GSK",
         "辉瑞",
         "BMS",
         "罗氏",
         "礼来",
         "阿斯利康",
         "Jazz"
        ],
        "series": [
         {
          "name": "交易金额",
          "type": "bar",
          "data": [
           165.0,
           146.0,
           120.0,
           100.0,
           100.0,
           100.0,
           95.0,
           94.0,
           92.0,
           80.0,
           52.0,
           48.0,
           39.0,
           35.0,
           31.0,
           30.5,
           21.0,
           20.0,
           19.35,
           15.0,
           15.0,
           13.0,
           10.0,
           9.35
          ],
          "color": "#8a4a8a",
          "barWidth": "46%"
         }
        ],
        "yAxes": [
         {
          "name": "亿美元"
         }
        ],
        "csv": [
         [
          "收购方",
          "金额(亿美元)"
         ],
         [
          "辉瑞 Pfizer",
          19.35
         ],
         [
          "BioMarin",
          48.0
         ],
         [
          "默克 Merck",
          92.0
         ],
         [
          "强生 J&J",
          30.5
         ],
         [
          "辉瑞 Pfizer",
          100.0
         ],
         [
          "赛默飞 Thermo Fisher",
          94.0
         ],
         [
          "诺华 Novartis",
          120.0
         ],
         [
          "诺和诺德 Novo Nordisk",
          52.0
         ],
         [
          "BMS",
          15.0
         ],
         [
          "Genmab",
          80.0
         ],
         [
          "辉瑞 Pfizer",
          100.0
         ],
         [
          "罗氏 Roche",
          35.0
         ],
         [
          "赛诺菲 Sanofi",
          95.0
         ],
         [
          "默克 Merck & Co.",
          100.0
         ],
         [
          "GSK",
          20.0
         ],
         [
          "艾伯维 AbbVie",
          21.0
         ],
         [
          "礼来 Lilly",
          13.0
         ],
         [
          "默克 KGaA",
          39.0
         ],
         [
          "阿斯利康 AZ",
          10.0
         ],
         [
          "Jazz Pharmaceuticals",
          9.35
         ],
         [
          "诺华 Novartis",
          31.0
         ],
         [
          "强生 J&J",
          146.0
         ],
         [
          "罗氏 Roche",
          15.0
         ],
         [
          "Novo Holdings",
          165.0
         ]
        ],
        "note": "来源：药出海/IQVIA/公司公告；金额为公告口径，可能含CVR。",
        "_region": "us"
       },
       {
        "type": "dealExplorer",
        "id": "usDeals",
        "title": "美股医药BD/NewCo/并购全览（点击公司名展开细节）",
        "subtitle": "按公告日期倒序；点击收购方/授权方展开每笔交易的资产、领域、金额口径与来源",
        "deals": [
         {
          "id": "us0",
          "co": "辉瑞 Pfizer",
          "partner": "复星医药(GLP-1许可)",
          "date": "2026-02-24",
          "type": "BD授权",
          "amount": 19.35,
          "asset": "口服GLP-1R激动剂YP05002(首付1.5亿+里程碑)",
          "focus": "代谢/减重",
          "src": "复星医药公告",
          "conf": 100
         },
         {
          "id": "us1",
          "co": "BioMarin",
          "partner": "Amicus Therapeutics",
          "date": "2025-12-19",
          "type": "并购",
          "amount": 48.0,
          "asset": "Galafold(法布里病)、Pombiliti+Opfolda(庞贝病)",
          "focus": "罕见病",
          "src": "药出海并购盘点",
          "conf": 100
         },
         {
          "id": "us2",
          "co": "默克 Merck",
          "partner": "Cidara Therapeutics",
          "date": "2025-11-19",
          "type": "并购",
          "amount": 92.0,
          "asset": "CD388(流感抗病毒,晚期)",
          "focus": "抗感染",
          "src": "科学网2025并购盘点",
          "conf": 100
         },
         {
          "id": "us3",
          "co": "强生 J&J",
          "partner": "Halda Therapeutics",
          "date": "2025-11-17",
          "type": "并购",
          "amount": 30.5,
          "asset": "HLD-0915(RIPTAC,mCRPC)",
          "focus": "肿瘤/前列腺癌",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us4",
          "co": "辉瑞 Pfizer",
          "partner": "Metsera",
          "date": "2025-11-07",
          "type": "并购",
          "amount": 100.0,
          "asset": "早期GLP-1/amylin(肥胖)",
          "focus": "减重",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us5",
          "co": "赛默飞 Thermo Fisher",
          "partner": "Clario Holdings",
          "date": "2025-10-29",
          "type": "并购",
          "amount": 94.0,
          "asset": "临床试验终点数据分析服务",
          "focus": "CRO/数字化",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us6",
          "co": "诺华 Novartis",
          "partner": "Avidity Biosciences",
          "date": "2025-10-26",
          "type": "并购",
          "amount": 120.0,
          "asset": "RNA疗法(罕见神经肌肉病)",
          "focus": "罕见病/RNA",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us7",
          "co": "诺和诺德 Novo Nordisk",
          "partner": "Akero Therapeutics",
          "date": "2025-10-09",
          "type": "并购",
          "amount": 52.0,
          "asset": "efruxifermin(FGF21,MASH)",
          "focus": "代谢/MASH",
          "src": "药出海并购盘点",
          "conf": 100
         },
         {
          "id": "us8",
          "co": "BMS",
          "partner": "Orbital Therapeutics",
          "date": "2025-10",
          "type": "并购",
          "amount": 15.0,
          "asset": "OTX-201(体内CD19 CAR-T)",
          "focus": "细胞疗法",
          "src": "药出海/公司公告",
          "conf": 100
         },
         {
          "id": "us9",
          "co": "Genmab",
          "partner": "Merus",
          "date": "2025-09-29",
          "type": "并购",
          "amount": 80.0,
          "asset": "petosemtamab(EGFR×LGR5双抗,头颈癌)",
          "focus": "肿瘤/双抗",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us10",
          "co": "辉瑞 Pfizer",
          "partner": "Metsera(竞标胜出)",
          "date": "2025-09-22",
          "type": "并购",
          "amount": 100.0,
          "asset": "MET-097i(每月一次GLP-1,IIb期)",
          "focus": "代谢/减重",
          "src": "药出海并购盘点",
          "conf": 100
         },
         {
          "id": "us11",
          "co": "罗氏 Roche",
          "partner": "89bio",
          "date": "2025-09-18",
          "type": "并购",
          "amount": 35.0,
          "asset": "pegozafermin(MASH)",
          "focus": "代谢肝病",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us12",
          "co": "赛诺菲 Sanofi",
          "partner": "Blueprint Medicines",
          "date": "2025-07-18",
          "type": "并购",
          "amount": 95.0,
          "asset": "Ayvakit(avapritinib,GIST)",
          "focus": "罕见病/肿瘤",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us13",
          "co": "默克 Merck & Co.",
          "partner": "Verona Pharma",
          "date": "2025-07-09",
          "type": "并购",
          "amount": 100.0,
          "asset": "Ohtuvayre(ensifentrine,COPD)",
          "focus": "呼吸",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us14",
          "co": "GSK",
          "partner": "Efimosfermin Alfa",
          "date": "2025-07-07",
          "type": "并购",
          "amount": 20.0,
          "asset": "FGF21(MASH)",
          "focus": "代谢肝病",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us15",
          "co": "艾伯维 AbbVie",
          "partner": "Capstan Therapeutics",
          "date": "2025-06-30",
          "type": "并购",
          "amount": 21.0,
          "asset": "tLNP平台/CPTX2309(CD19 CAR-T)",
          "focus": "自免/CAR-T",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us16",
          "co": "礼来 Lilly",
          "partner": "Verve Therapeutics",
          "date": "2025-06-17",
          "type": "并购",
          "amount": 13.0,
          "asset": "VERVE-102(PCSK9基因编辑)",
          "focus": "心血管/基因编辑",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us17",
          "co": "默克 KGaA",
          "partner": "SpringWorks Therapeutics",
          "date": "2025-04-28",
          "type": "并购",
          "amount": 39.0,
          "asset": "Ogsiveo(nirogacestat,罕见癌)",
          "focus": "罕见肿瘤",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us18",
          "co": "阿斯利康 AZ",
          "partner": "EsoBiotec",
          "date": "2025-03-17",
          "type": "并购",
          "amount": 10.0,
          "asset": "体内CAR-T技术",
          "focus": "细胞疗法",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us19",
          "co": "Jazz Pharmaceuticals",
          "partner": "Chimerix",
          "date": "2025-03-05",
          "type": "并购",
          "amount": 9.35,
          "asset": "dordaviprone(罕见脑瘤)",
          "focus": "肿瘤",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us20",
          "co": "诺华 Novartis",
          "partner": "Anthos Therapeutics",
          "date": "2025-02-11",
          "type": "并购",
          "amount": 31.0,
          "asset": "心血管抗凝(中风预防)",
          "focus": "心血管",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us21",
          "co": "强生 J&J",
          "partner": "Intra-Cellular Therapies",
          "date": "2025-01-13",
          "type": "并购",
          "amount": 146.0,
          "asset": "Caplyta(lumateperone,精神分裂症)",
          "focus": "神经/精神",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us22",
          "co": "罗氏 Roche",
          "partner": "Poseida Therapeutics",
          "date": "2025-01-08",
          "type": "并购",
          "amount": 15.0,
          "asset": "CAR-T(血液肿瘤)",
          "focus": "细胞疗法",
          "src": "科学网2025-12",
          "conf": 100
         },
         {
          "id": "us23",
          "co": "Novo Holdings",
          "partner": "Catalent",
          "date": "2024-12",
          "type": "并购",
          "amount": 165.0,
          "asset": "CDMO生产设施",
          "focus": "CXO/产能",
          "src": "科学网2025-12",
          "conf": 100
         }
        ],
        "note": "来源：药出海《2025并购盘点》、IQVIA、公司公告。金额为公告口径，BD为潜在总额（含里程碑）。",
        "_region": "us"
       },
       {
        "type": "viewpoint",
        "tag": "研判",
        "sub": "对中国的启示",
        "items": [
         {
          "tag": "需求端",
          "html": "MNC专利悬崖（2030年前约3000亿美元药品到期）驱动外部补管线，中国已成全球重要授权来源。"
         },
         {
          "tag": "赛道",
          "html": "2025并购聚焦肿瘤、神经、减重、RNA、细胞疗法；减重领域辉瑞100亿收购Metsera。"
         },
         {
          "tag": "结构",
          "html": "美股以收购公司获取成熟/晚期资产为主；中国以License-out早期管线为主，结构演进至Co-Co/NewCo。"
         }
        ],
        "_region": "us"
       }
      ]
     }
    }
   ]
  },
  {
   "id": "hospital",
   "label": "终端销售",
   "hero": {
    "eyebrow": "PRODUCT SALES · CORE 30",
    "title": "核心产品 <em>销售与营收（33家基准）</em>",
    "lead": "全部33家核心公司产品/地区收入，A股含财报可拆分分项（分产品、分地区），港股仅合计口径；数据来自东方财富主营构成与财报，空缺不显示。",
    "kpis": [
     {
      "label": "覆盖公司",
      "num": 33,
      "unit": "家"
     },
     {
      "label": "分项条目",
      "num": 169,
      "unit": "条"
     },
     {
      "label": "A股/港股",
      "num": 2,
      "unit": "市场"
     }
    ]
   },
   "blocks": [
    {
     "type": "searchtable",
     "id": "hospTbl",
     "title": "核心33家产品/地区收入（分项来自财报主营构成）",
     "subtitle": "A股含分产品/分地区分项收入（东方财富主营构成，2026中报）；港股暂无免费分项接口，仅显示营收合计。空缺项不显示。",
     "filterKey": "market",
     "filterOpts": [
      {
       "label": "全部市场",
       "value": ""
      },
      {
       "label": "A股",
       "value": "A"
      },
      {
       "label": "港股",
       "value": "HK"
      }
     ],
     "searchKeys": [
      "co",
      "product",
      "scope"
     ],
     "columns": [
      {
       "key": "co",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "market",
       "label": "市场"
      },
      {
       "key": "period",
       "label": "期间"
      },
      {
       "key": "product",
       "label": "产品/分项",
       "align": "left"
      },
      {
       "key": "sales",
       "label": "收入(亿)"
      },
      {
       "key": "ratio",
       "label": "占比%"
      },
      {
       "key": "gm",
       "label": "毛利率%"
      },
      {
       "key": "ccy",
       "label": "币种"
      },
      {
       "key": "scope",
       "label": "口径",
       "align": "left"
      },
      {
       "key": "src",
       "label": "来源",
       "align": "left"
      }
     ],
     "rows": [
      {
       "co": "药明康德",
       "market": "A",
       "period": "2026中报",
       "product": "产品·化学业务",
       "sales": 249.86,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 86.5,
       "gm": 56.5,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "药明康德",
       "market": "A",
       "period": "2026中报",
       "product": "产品·测试业务",
       "sales": 24.81,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 8.6,
       "gm": 38.0,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "药明康德",
       "market": "A",
       "period": "2026中报",
       "product": "产品·生物学业务",
       "sales": 13.92,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 4.8,
       "gm": 34.9,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "药明康德",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他业务",
       "sales": 0.39,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.1,
       "gm": 56.5,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "百济神州",
       "market": "A",
       "period": "2026中报",
       "product": "产品·BRUKINSA/百悦泽",
       "sales": 161.27,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 72.6,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "百济神州",
       "market": "A",
       "period": "2026中报",
       "product": "产品·TEVIMBRA/百泽安",
       "sales": 29.84,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 13.4,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "百济神州",
       "market": "A",
       "period": "2026中报",
       "product": "产品·安加维",
       "sales": 13.4,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 6.0,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "百济神州",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他",
       "sales": 4.88,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 2.2,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "百济神州",
       "market": "A",
       "period": "2026中报",
       "product": "产品·倍利妥",
       "sales": 4.87,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 2.2,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "百济神州",
       "market": "A",
       "period": "2026中报",
       "product": "产品·合作安排",
       "sales": 4.22,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 1.9,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "百济神州",
       "market": "A",
       "period": "2026中报",
       "product": "产品·凯洛斯",
       "sales": 2.22,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 1.0,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "百济神州",
       "market": "A",
       "period": "2026中报",
       "product": "产品·普贝希",
       "sales": 1.5,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.7,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "百济神州",
       "market": "A",
       "period": "2026中报",
       "product": "地区·美国",
       "sales": 117.85,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 53.0,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "百济神州",
       "market": "A",
       "period": "2026中报",
       "product": "地区·中国境内",
       "sales": 67.16,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 30.2,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "百济神州",
       "market": "A",
       "period": "2026中报",
       "product": "地区·欧洲",
       "sales": 27.66,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 12.4,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "百济神州",
       "market": "A",
       "period": "2026中报",
       "product": "地区·其他",
       "sales": 9.52,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 4.3,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "恒瑞医药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·销售商品",
       "sales": 139.48,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 90.2,
       "gm": 85.4,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "恒瑞医药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·许可收入",
       "sales": 14.22,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 9.2,
       "gm": 98.4,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "恒瑞医药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他",
       "sales": 0.85,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.6,
       "gm": 34.2,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "恒瑞医药",
       "market": "A",
       "period": "2026中报",
       "product": "地区·国内",
       "sales": 135.62,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 87.7,
       "gm": 86.5,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "恒瑞医药",
       "market": "A",
       "period": "2026中报",
       "product": "地区·国外",
       "sales": 18.94,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 12.3,
       "gm": 85.2,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "迈瑞医疗",
       "market": "A",
       "period": "2026中报",
       "product": "产品·体外诊断类产品",
       "sales": 68.65,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 38.7,
       "gm": 61.1,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "迈瑞医疗",
       "market": "A",
       "period": "2026中报",
       "product": "产品·生命信息与支持类产品",
       "sales": 48.11,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 27.1,
       "gm": 58.9,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "迈瑞医疗",
       "market": "A",
       "period": "2026中报",
       "product": "产品·新兴业务类产品",
       "sales": 31.1,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 17.5,
       "gm": 65.0,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "迈瑞医疗",
       "market": "A",
       "period": "2026中报",
       "product": "产品·医学影像类产品",
       "sales": 28.36,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 16.0,
       "gm": 59.1,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "迈瑞医疗",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他(补充)",
       "sales": 1.26,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.7,
       "gm": 58.2,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "迈瑞医疗",
       "market": "A",
       "period": "2026中报",
       "product": "地区·境内",
       "sales": 82.76,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 46.6,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "迈瑞医疗",
       "market": "A",
       "period": "2026中报",
       "product": "地区·其他",
       "sales": 24.67,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 13.9,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "迈瑞医疗",
       "market": "A",
       "period": "2026中报",
       "product": "地区·亚太",
       "sales": 20.52,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 11.6,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "迈瑞医疗",
       "market": "A",
       "period": "2026中报",
       "product": "地区·欧洲",
       "sales": 19.71,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 11.1,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "迈瑞医疗",
       "market": "A",
       "period": "2026中报",
       "product": "地区·拉丁美洲",
       "sales": 16.62,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 9.4,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "迈瑞医疗",
       "market": "A",
       "period": "2026中报",
       "product": "地区·北美",
       "sales": 13.19,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 7.4,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "翰森制药",
       "market": "HK",
       "period": "2025年报",
       "product": "营业收入合计",
       "sales": 150.3,
       "yoy": 22.6,
       "ccy": "HKD",
       "scope": "财报营收(港股暂无分项)",
       "core": true,
       "ratio": null,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司公告/年报"
      },
      {
       "co": "药明生物",
       "market": "HK",
       "period": "2025年报",
       "product": "营业收入合计",
       "sales": 217.9,
       "yoy": 16.7,
       "ccy": "HKD",
       "scope": "财报营收(港股暂无分项)",
       "core": true,
       "ratio": null,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司公告/年报"
      },
      {
       "co": "信达生物",
       "market": "HK",
       "period": "2025年报",
       "product": "营业收入合计",
       "sales": 130.4,
       "yoy": 38.4,
       "ccy": "HKD",
       "scope": "财报营收(港股暂无分项)",
       "core": true,
       "ratio": null,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司公告/年报"
      },
      {
       "co": "中国生物制药",
       "market": "HK",
       "period": "2025年报",
       "product": "营业收入合计",
       "sales": 318.3,
       "yoy": 10.3,
       "ccy": "HKD",
       "scope": "财报营收(港股暂无分项)",
       "core": true,
       "ratio": null,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司公告/年报"
      },
      {
       "co": "科伦博泰生物",
       "market": "HK",
       "period": "2025年报",
       "product": "营业收入合计",
       "sales": 20.6,
       "yoy": 6.5,
       "ccy": "HKD",
       "scope": "财报营收(港股暂无分项)",
       "core": true,
       "ratio": null,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司公告/年报"
      },
      {
       "co": "百利天恒",
       "market": "A",
       "period": "2026中报",
       "product": "产品·药品销售收入",
       "sales": 1.86,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 99.5,
       "gm": 48.3,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "百利天恒",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他(补充)",
       "sales": 0.01,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.5,
       "gm": 18.7,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "云南白药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·商业销售收入",
       "sales": 130.64,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 59.7,
       "gm": 6.0,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "云南白药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·工业销售收入",
       "sales": 87.72,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 40.1,
       "gm": 65.8,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "云南白药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他(补充)",
       "sales": 0.36,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.2,
       "gm": 57.5,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "云南白药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·旅店饮食业",
       "sales": 0.08,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.0,
       "gm": 20.9,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "云南白药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·技术服务",
       "sales": 0.04,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.0,
       "gm": 76.8,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "云南白药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·种植业销售收入",
       "sales": 0.0,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0,
       "gm": -4409.1,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "云南白药",
       "market": "A",
       "period": "2026中报",
       "product": "地区·云南省内",
       "sales": 128.79,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 58.9,
       "gm": 9.1,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "云南白药",
       "market": "A",
       "period": "2026中报",
       "product": "地区·云南省外(不包含国外)",
       "sales": 89.44,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 40.9,
       "gm": 60.5,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "云南白药",
       "market": "A",
       "period": "2026中报",
       "product": "地区·国外",
       "sales": 0.61,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 0.3,
       "gm": -1.6,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "联影医疗",
       "market": "A",
       "period": "2026中报",
       "product": "产品·销售医学影像诊断设备及放射治疗设备",
       "sales": 58.51,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 83.0,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "联影医疗",
       "market": "A",
       "period": "2026中报",
       "product": "产品·提供维修收入",
       "sales": 9.8,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 13.9,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "联影医疗",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他(补充)",
       "sales": 2.08,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 2.9,
       "gm": 16.2,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "联影医疗",
       "market": "A",
       "period": "2026中报",
       "product": "产品·软件收入",
       "sales": 0.13,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.2,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "联影医疗",
       "market": "A",
       "period": "2026中报",
       "product": "地区·境内",
       "sales": 52.87,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 75.0,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "联影医疗",
       "market": "A",
       "period": "2026中报",
       "product": "地区·境外",
       "sales": 17.65,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 25.0,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "石药集团",
       "market": "HK",
       "period": "2026中报",
       "product": "营业收入合计",
       "sales": 64.7,
       "yoy": -7.8,
       "ccy": "HKD",
       "scope": "财报营收(港股暂无分项)",
       "core": true,
       "ratio": null,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司公告/年报"
      },
      {
       "co": "康方生物",
       "market": "HK",
       "period": "2025年报",
       "product": "营业收入合计",
       "sales": 30.6,
       "yoy": 43.9,
       "ccy": "HKD",
       "scope": "财报营收(港股暂无分项)",
       "core": true,
       "ratio": null,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司公告/年报"
      },
      {
       "co": "康龙化成",
       "market": "A",
       "period": "2026中报",
       "product": "产品·实验室服务",
       "sales": 46.34,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 61.0,
       "gm": 40.9,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "康龙化成",
       "market": "A",
       "period": "2026中报",
       "product": "产品·CDMO服务",
       "sales": 18.84,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 24.8,
       "gm": 25.7,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "康龙化成",
       "market": "A",
       "period": "2026中报",
       "product": "产品·临床研究服务",
       "sales": 10.69,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 14.1,
       "gm": 9.8,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "科伦药业",
       "market": "A",
       "period": "2026中报",
       "product": "产品·非输液",
       "sales": 46.45,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 52.6,
       "gm": 43.0,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "科伦药业",
       "market": "A",
       "period": "2026中报",
       "product": "产品·输液",
       "sales": 35.59,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 40.3,
       "gm": 55.5,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "科伦药业",
       "market": "A",
       "period": "2026中报",
       "product": "产品·研发项目",
       "sales": 3.21,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 3.6,
       "gm": 53.5,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "科伦药业",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他(补充)",
       "sales": 3.13,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 3.5,
       "gm": 19.2,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "科伦药业",
       "market": "A",
       "period": "2026中报",
       "product": "地区·国内业务",
       "sales": 80.56,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 91.2,
       "gm": 48.2,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "科伦药业",
       "market": "A",
       "period": "2026中报",
       "product": "地区·国际业务",
       "sales": 7.82,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 8.8,
       "gm": 41.4,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "复星医药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·制药",
       "sales": 147.86,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 72.3,
       "gm": 57.8,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "复星医药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·医疗健康服务",
       "sales": 37.4,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 18.3,
       "gm": 18.0,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "复星医药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·医疗器械与医学诊断",
       "sales": 18.6,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 9.1,
       "gm": 49.9,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "复星医药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他",
       "sales": 0.56,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.3,
       "gm": 12.3,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "复星医药",
       "market": "A",
       "period": "2026中报",
       "product": "地区·中国大陆",
       "sales": 140.63,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 68.8,
       "gm": 50.9,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "复星医药",
       "market": "A",
       "period": "2026中报",
       "product": "地区·中国大陆以外地区和其他国家",
       "sales": 63.79,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 31.2,
       "gm": 46.9,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "荣昌生物",
       "market": "A",
       "period": "2026中报",
       "product": "产品·技术授权",
       "sales": 44.62,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 76.2,
       "gm": 100.0,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "荣昌生物",
       "market": "A",
       "period": "2026中报",
       "product": "产品·销售商品",
       "sales": 13.47,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 23.0,
       "gm": 83.5,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "荣昌生物",
       "market": "A",
       "period": "2026中报",
       "product": "产品·提供劳务",
       "sales": 0.41,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.7,
       "gm": 40.7,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "荣昌生物",
       "market": "A",
       "period": "2026中报",
       "product": "产品·租赁服务",
       "sales": 0.03,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.1,
       "gm": 22.0,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "荣昌生物",
       "market": "A",
       "period": "2026中报",
       "product": "产品·出售材料",
       "sales": 0.0,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.0,
       "gm": 44.4,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "荣昌生物",
       "market": "A",
       "period": "2026中报",
       "product": "地区·美国",
       "sales": 45.16,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 77.2,
       "gm": 99.3,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "荣昌生物",
       "market": "A",
       "period": "2026中报",
       "product": "地区·中国大陆",
       "sales": 13.37,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 22.8,
       "gm": 83.7,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "凯莱英",
       "market": "A",
       "period": "2026中报",
       "product": "产品·小分子CDMO解决方案",
       "sales": 22.97,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 63.7,
       "gm": 47.8,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "凯莱英",
       "market": "A",
       "period": "2026中报",
       "product": "产品·新兴业务",
       "sales": 13.04,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 36.2,
       "gm": 32.5,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "凯莱英",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他(补充)",
       "sales": 0.06,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.2,
       "gm": 36.8,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "凯莱英",
       "market": "A",
       "period": "2026中报",
       "product": "地区·境外(包括北美、欧洲、除中国大陆地区以外的亚洲地区)",
       "sales": 24.02,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 66.6,
       "gm": 51.1,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "凯莱英",
       "market": "A",
       "period": "2026中报",
       "product": "地区·境内(中国大陆地区)",
       "sales": 12.05,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 33.4,
       "gm": 24.7,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "上海医药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·分销",
       "sales": 1344.11,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 91.1,
       "gm": 5.7,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "上海医药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·工业",
       "sales": 131.86,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 8.9,
       "gm": 59.7,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "上海医药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·零售",
       "sales": 40.92,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 2.8,
       "gm": 9.9,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "上海医药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他",
       "sales": 8.64,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.6,
       "gm": 49.7,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "上海医药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·分部间抵销",
       "sales": -50.84,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": -3.4,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "上海医药",
       "market": "A",
       "period": "2026中报",
       "product": "地区·国内销售",
       "sales": 1444.61,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 98.0,
       "gm": 10.5,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "上海医药",
       "market": "A",
       "period": "2026中报",
       "product": "地区·国外销售",
       "sales": 24.05,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 1.6,
       "gm": 28.2,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "上海医药",
       "market": "A",
       "period": "2026中报",
       "product": "地区·其他(补充)",
       "sales": 6.04,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 0.4,
       "gm": 58.7,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "华东医药",
       "market": "A",
       "period": "2026三季报",
       "product": "产品·医药商业",
       "sales": 215.95,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 65.4,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "华东医药",
       "market": "A",
       "period": "2026三季报",
       "product": "产品·其他主营业务",
       "sales": 79.9,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 24.2,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "华东医药",
       "market": "A",
       "period": "2026三季报",
       "product": "产品·创新产品销售及代理服务",
       "sales": 25.28,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 7.7,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "华东医药",
       "market": "A",
       "period": "2026三季报",
       "product": "产品·医美板块",
       "sales": 9.06,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 2.7,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "诺诚健华",
       "market": "A",
       "period": "2026中报",
       "product": "产品·药品销售",
       "sales": 9.18,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 80.7,
       "gm": 87.4,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "诺诚健华",
       "market": "A",
       "period": "2026中报",
       "product": "产品·技术授权",
       "sales": 2.13,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 18.8,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "诺诚健华",
       "market": "A",
       "period": "2026中报",
       "product": "产品·研发服务",
       "sales": 0.05,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.4,
       "gm": 35.4,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "诺诚健华",
       "market": "A",
       "period": "2026中报",
       "product": "产品·检测服务",
       "sales": 0.01,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.1,
       "gm": 57.7,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "诺诚健华",
       "market": "A",
       "period": "2026中报",
       "product": "地区·境内",
       "sales": 9.05,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 79.6,
       "gm": 88.2,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "诺诚健华",
       "market": "A",
       "period": "2026中报",
       "product": "地区·境外",
       "sales": 2.32,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 20.4,
       "gm": 94.7,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "智飞生物",
       "market": "A",
       "period": "2026中报",
       "product": "产品·代理产品",
       "sales": 35.95,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 89.3,
       "gm": 12.0,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "智飞生物",
       "market": "A",
       "period": "2026中报",
       "product": "产品·自主产品",
       "sales": 3.82,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 9.5,
       "gm": 72.8,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "智飞生物",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他",
       "sales": 0.47,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 1.2,
       "gm": 42.0,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "三生制药",
       "market": "HK",
       "period": "2025年报",
       "product": "营业收入合计",
       "sales": 177.0,
       "yoy": 94.3,
       "ccy": "HKD",
       "scope": "财报营收(港股暂无分项)",
       "core": true,
       "ratio": null,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司公告/年报"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "产品·医药行业",
       "sales": 41.52,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 90.8,
       "gm": 39.2,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其中:医药行业-医药制造业",
       "sales": 24.52,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 53.6,
       "gm": 60.6,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其中:医药制造业-肝病用药",
       "sales": 23.48,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 51.4,
       "gm": 62.8,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其中:医药行业-医药流通业",
       "sales": 17.0,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 37.2,
       "gm": 8.2,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "产品·化妆品业",
       "sales": 3.1,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 6.8,
       "gm": 58.2,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他",
       "sales": 0.93,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 2.0,
       "gm": 12.1,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其中:医药制造业-心脑血管用药",
       "sales": 0.77,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 1.7,
       "gm": 10.2,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其中:医药制造业-其他",
       "sales": 0.26,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.6,
       "gm": 17.3,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他(补充)",
       "sales": 0.18,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.4,
       "gm": 19.1,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "地区·华东地区",
       "sales": 28.86,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 63.1,
       "gm": 42.5,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "地区·华南地区",
       "sales": 6.62,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 14.5,
       "gm": 28.6,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "地区·华北地区",
       "sales": 2.85,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 6.2,
       "gm": 36.8,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "地区·华中地区",
       "sales": 2.18,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 4.8,
       "gm": 31.1,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "地区·境外地区",
       "sales": 1.93,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 4.2,
       "gm": 68.1,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "地区·西南地区",
       "sales": 1.51,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 3.3,
       "gm": 30.3,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "地区·西北地区",
       "sales": 1.05,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 2.3,
       "gm": 27.6,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "地区·东北地区",
       "sales": 0.56,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 1.2,
       "gm": 40.1,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "片仔癀",
       "market": "A",
       "period": "2026中报",
       "product": "地区·其他(补充)",
       "sales": 0.18,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 0.4,
       "gm": 19.1,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "华润三九",
       "market": "A",
       "period": "2026中报",
       "product": "产品·医药行业-处方药",
       "sales": 68.76,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 45.8,
       "gm": 64.6,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "华润三九",
       "market": "A",
       "period": "2026中报",
       "product": "产品·医药行业-自我诊疗(CHC)",
       "sales": 61.32,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 40.8,
       "gm": 61.2,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "华润三九",
       "market": "A",
       "period": "2026中报",
       "product": "产品·药品、器械批发及零售",
       "sales": 17.33,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 11.5,
       "gm": 15.0,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "华润三九",
       "market": "A",
       "period": "2026中报",
       "product": "产品·包装印刷",
       "sales": 2.72,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 1.8,
       "gm": 24.6,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "华润三九",
       "market": "A",
       "period": "2026中报",
       "product": "地区·华东地区",
       "sales": 39.29,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 26.2,
       "gm": 51.1,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "华润三九",
       "market": "A",
       "period": "2026中报",
       "product": "地区·西部地区",
       "sales": 39.18,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 26.1,
       "gm": 37.8,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "华润三九",
       "market": "A",
       "period": "2026中报",
       "product": "地区·南方地区",
       "sales": 37.82,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 25.2,
       "gm": 68.7,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "华润三九",
       "market": "A",
       "period": "2026中报",
       "product": "地区·北方地区",
       "sales": 32.26,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 21.5,
       "gm": 61.9,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "华润三九",
       "market": "A",
       "period": "2026中报",
       "product": "地区·海外地区",
       "sales": 1.59,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 1.1,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "爱尔眼科",
       "market": "A",
       "period": "2026中报",
       "product": "产品·屈光项目",
       "sales": 49.09,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 41.1,
       "gm": 53.9,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "爱尔眼科",
       "market": "A",
       "period": "2026中报",
       "product": "产品·视光服务项目",
       "sales": 28.9,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 24.2,
       "gm": 50.7,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "爱尔眼科",
       "market": "A",
       "period": "2026中报",
       "product": "产品·白内障项目",
       "sales": 17.85,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 14.9,
       "gm": 34.6,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "爱尔眼科",
       "market": "A",
       "period": "2026中报",
       "product": "产品·眼前段项目",
       "sales": 10.65,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 8.9,
       "gm": 36.4,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "爱尔眼科",
       "market": "A",
       "period": "2026中报",
       "product": "产品·眼后段项目",
       "sales": 7.98,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 6.7,
       "gm": 28.7,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "爱尔眼科",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他项目",
       "sales": 4.67,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 3.9,
       "gm": 30.7,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "爱尔眼科",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他(补充)",
       "sales": 0.3,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.3,
       "gm": 65.3,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "爱尔眼科",
       "market": "A",
       "period": "2026中报",
       "product": "地区·中国大陆",
       "sales": 102.66,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 85.9,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "爱尔眼科",
       "market": "A",
       "period": "2026中报",
       "product": "地区·欧洲",
       "sales": 13.7,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 11.5,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "爱尔眼科",
       "market": "A",
       "period": "2026中报",
       "product": "地区·东南亚",
       "sales": 2.21,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 1.9,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "爱尔眼科",
       "market": "A",
       "period": "2026中报",
       "product": "地区·其他",
       "sales": 0.88,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 0.7,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "新和成",
       "market": "A",
       "period": "2026中报",
       "product": "产品·营养品",
       "sales": 88.06,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 67.1,
       "gm": 46.9,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "新和成",
       "market": "A",
       "period": "2026中报",
       "product": "产品·香精香料",
       "sales": 20.22,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 15.4,
       "gm": 49.0,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "新和成",
       "market": "A",
       "period": "2026中报",
       "product": "产品·新材料",
       "sales": 11.66,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 8.9,
       "gm": 32.7,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "新和成",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他",
       "sales": 11.35,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 8.6,
       "gm": 27.1,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "新和成",
       "market": "A",
       "period": "2026中报",
       "product": "地区·外销",
       "sales": 76.72,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 58.4,
       "gm": 49.3,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "新和成",
       "market": "A",
       "period": "2026中报",
       "product": "地区·内销",
       "sales": 54.57,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 41.6,
       "gm": 37.1,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "海思科",
       "market": "A",
       "period": "2026中报",
       "product": "产品·自主生产产品",
       "sales": 17.84,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 57.6,
       "gm": 82.5,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "海思科",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他产品(服务)",
       "sales": 7.79,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 25.2,
       "gm": 99.9,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "海思科",
       "market": "A",
       "period": "2026中报",
       "product": "产品·合作生产产品",
       "sales": 5.16,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 16.7,
       "gm": 43.9,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "海思科",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他(补充)",
       "sales": 0.17,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 0.6,
       "gm": 46.6,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "海思科",
       "market": "A",
       "period": "2026中报",
       "product": "地区·其他地区",
       "sales": 7.72,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 24.9,
       "gm": 100.0,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "海思科",
       "market": "A",
       "period": "2026中报",
       "product": "地区·西",
       "sales": 7.05,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 22.8,
       "gm": 64.2,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "海思科",
       "market": "A",
       "period": "2026中报",
       "product": "地区·南",
       "sales": 5.05,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 16.3,
       "gm": 78.8,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "海思科",
       "market": "A",
       "period": "2026中报",
       "product": "地区·东",
       "sales": 4.54,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 14.7,
       "gm": 81.0,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "海思科",
       "market": "A",
       "period": "2026中报",
       "product": "地区·中",
       "sales": 3.5,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 11.3,
       "gm": 78.4,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "海思科",
       "market": "A",
       "period": "2026中报",
       "product": "地区·北",
       "sales": 2.92,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 9.4,
       "gm": 72.3,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "海思科",
       "market": "A",
       "period": "2026中报",
       "product": "地区·其他(补充)",
       "sales": 0.17,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 0.6,
       "gm": 46.6,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "泰格医药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·临床试验相关服务及实验室服务",
       "sales": 18.42,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 49.7,
       "gm": 31.9,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "泰格医药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·临床试验技术服务",
       "sales": 17.73,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 47.8,
       "gm": 21.1,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "泰格医药",
       "market": "A",
       "period": "2026中报",
       "product": "产品·其他(补充)",
       "sales": 0.92,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分产品)",
       "core": true,
       "ratio": 2.5,
       "gm": 63.4,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "泰格医药",
       "market": "A",
       "period": "2026中报",
       "product": "地区·境内",
       "sales": 20.3,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 54.7,
       "gm": 23.8,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "泰格医药",
       "market": "A",
       "period": "2026中报",
       "product": "地区·境外",
       "sales": 15.86,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 42.8,
       "gm": 30.3,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "泰格医药",
       "market": "A",
       "period": "2026中报",
       "product": "地区·其他(补充)",
       "sales": 0.92,
       "yoy": null,
       "ccy": "CNY",
       "scope": "主营构成(分地区)",
       "core": true,
       "ratio": 2.5,
       "gm": 63.4,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司财报(巨潮)"
      },
      {
       "co": "晶泰控股",
       "market": "HK",
       "period": "2025年报",
       "product": "营业收入合计",
       "sales": 8.0,
       "yoy": 201.2,
       "ccy": "CNY",
       "scope": "财报营收(港股暂无分项)",
       "core": true,
       "ratio": null,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司公告/年报"
      },
      {
       "co": "英矽智能",
       "market": "HK",
       "period": "2025年报",
       "product": "营业收入合计",
       "sales": 4.4,
       "yoy": -34.5,
       "ccy": "USD",
       "scope": "财报营收(港股暂无分项)",
       "core": true,
       "ratio": null,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司公告/年报"
      },
      {
       "co": "剂泰科技",
       "market": "HK",
       "period": "2025年报",
       "product": "营业收入合计",
       "sales": 1.1,
       "yoy": 6900.0,
       "ccy": "CNY",
       "scope": "财报营收(港股暂无分项)",
       "core": true,
       "ratio": null,
       "gm": null,
       "url": "https://www.cninfo.com.cn/",
       "src": "公司公告/年报"
      }
     ],
     "csv": true,
     "note": "来源：富途Futu财报（营收合计）+ 公司半年报/年报/公告（产品收入）。营收合计为财报期口径，A股单季与港股年报不可直接比较；产品级未单独披露显示\"—\"。币种A股=CNY、港股=HKD市值口径，营收按公司记账币种。"
    },
    {
     "type": "chart",
     "id": "salesRank",
     "title": "核心公司营收排行（合计口径，亿元本币）",
     "subtitle": "取已披露CNY口径前12条，类目旋转+缩放确保完整显示",
     "height": 400,
     "x": [
      "中国生物制药",
      "药明生物",
      "三生制药",
      "翰森制药",
      "信达生物",
      "石药集团",
      "康方生物",
      "科伦博泰生物",
      "晶泰控股",
      "英矽智能",
      "剂泰科技"
     ],
     "series": [
      {
       "name": "销售额",
       "type": "bar",
       "data": [
        318.3,
        217.9,
        177.0,
        150.3,
        130.4,
        64.7,
        30.6,
        20.6,
        8.0,
        4.4,
        1.1
       ],
       "color": "#2f7d7a",
       "barWidth": "46%"
      }
     ],
     "yAxes": [
      {
       "name": "亿元"
      }
     ],
     "csv": [
      [
       "公司",
       "产品/口径",
       "销售额(亿)"
      ],
      [
       "上海医药",
       "营业收入合计(财报口径)",
       754.9
      ],
      [
       "百济神州",
       "泽布替尼(全球)",
       280.67
      ],
      [
       "百济神州",
       "产品收入合计",
       217.97
      ],
      [
       "药明康德",
       "营业收入合计",
       166.4
      ],
      [
       "百济神州",
       "泽布替尼(全球)",
       161.27
      ],
      [
       "华东医药",
       "营业收入合计(财报口径)",
       109.5
      ],
      [
       "云南白药",
       "营业收入合计(财报口径)",
       103.7
      ],
      [
       "复星医药",
       "营业收入合计(财报口径)",
       100.2
      ],
      [
       "迈瑞医疗",
       "营业收入合计(财报口径)",
       93.5
      ],
      [
       "恒瑞医药",
       "营业收入合计",
       89.5
      ],
      [
       "华润三九",
       "营业收入合计(财报口径)",
       64.0
      ],
      [
       "爱尔眼科",
       "营业收入合计(财报口径)",
       64.0
      ]
     ],
     "note": "来源：富途Futu财报+公司公告；不同财报期口径，仅供规模对比参考。"
    }
   ]
  },
  {
   "id": "indications",
   "label": "适应症分析",
   "hero": {
    "eyebrow": "INDICATION ANALYSIS · TOP 30",
    "title": "全球30大适应症 <em>用药 · 在研 · 并购分成</em>",
    "lead": "按市场规模列出30大适应症：当前主流用药与销售额、在研新药与临床进度、历史收并购/BD规模与分成方案。数据来自公司年报、权威媒体与行业数据库转引，规模为公开口径测算。",
    "kpis": [
     {
      "label": "适应症",
      "num": 30,
      "unit": "个"
     },
     {
      "label": "覆盖领域",
      "num": 9,
      "unit": "类"
     }
    ]
   },
   "blocks": [
    {
     "type": "graphChart",
     "id": "indGraph",
     "title": "适应症 ↔ 靶点 图谱（以适应症为中心）",
     "subtitle": "中心节点为适应症，外圈为靶点；连接数 64",
     "graph": {
      "nodes": [
       {
        "name": "2型糖尿病",
        "category": 0,
        "value": 7
       },
       {
        "name": "肥胖/减重",
        "category": 1,
        "value": 7
       },
       {
        "name": "非小细胞肺癌(NSCLC)",
        "category": 1,
        "value": 7
       },
       {
        "name": "乳腺癌",
        "category": 0,
        "value": 7
       },
       {
        "name": "类风湿关节炎(RA)",
        "category": 1,
        "value": 7
       },
       {
        "name": "银屑病/银屑病关节炎",
        "category": 1,
        "value": 7
       },
       {
        "name": "阿尔茨海默病(AD)",
        "category": 1,
        "value": 7
       },
       {
        "name": "慢性阻塞性肺病(COPD)",
        "category": 1,
        "value": 7
       },
       {
        "name": "哮喘",
        "category": 1,
        "value": 7
       },
       {
        "name": "特应性皮炎(AD)",
        "category": 1,
        "value": 7
       },
       {
        "name": "炎症性肠病(IBD)",
        "category": 1,
        "value": 7
       },
       {
        "name": "多发性骨髓瘤(MM)",
        "category": 1,
        "value": 7
       },
       {
        "name": "PD-1",
        "category": 0,
        "value": 7
       },
       {
        "name": "GLP-1R",
        "category": 1,
        "value": 7
       },
       {
        "name": "GIPR/GLP-1R(双靶)",
        "category": 1,
        "value": 7
       },
       {
        "name": "IL-4Rα",
        "category": 1,
        "value": 7
       },
       {
        "name": "IL-23(p19)",
        "category": 1,
        "value": 7
       },
       {
        "name": "PD-L1",
        "category": 0,
        "value": 7
       },
       {
        "name": "HER2",
        "category": 0,
        "value": 7
       },
       {
        "name": "CD38",
        "category": 1,
        "value": 7
       },
       {
        "name": "Factor Xa(FXa)",
        "category": 1,
        "value": 7
       },
       {
        "name": "SGLT2",
        "category": 1,
        "value": 7
       },
       {
        "name": "TROP2",
        "category": 1,
        "value": 7
       },
       {
        "name": "EGFR",
        "category": 0,
        "value": 7
       },
       {
        "name": "KRAS(G12C/G12D)",
        "category": 1,
        "value": 7
       },
       {
        "name": "CDK4/6",
        "category": 0,
        "value": 7
       },
       {
        "name": "肺癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "肝癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "小细胞肺癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "VEGF",
        "category": 0,
        "value": 8
       },
       {
        "name": "非小细胞肺癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "PD-1/VEGF",
        "category": 0,
        "value": 8
       },
       {
        "name": "TROP2 ADC",
        "category": 0,
        "value": 8
       },
       {
        "name": "胃癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "ALK",
        "category": 0,
        "value": 8
       },
       {
        "name": "慢性淋巴细胞白血病",
        "category": 0,
        "value": 10
       },
       {
        "name": "BTK",
        "category": 0,
        "value": 8
       },
       {
        "name": "套细胞淋巴瘤",
        "category": 0,
        "value": 10
       },
       {
        "name": "慢性髓性白血病",
        "category": 0,
        "value": 10
       },
       {
        "name": "BCR-ABL",
        "category": 0,
        "value": 8
       },
       {
        "name": "肥胖/体重管理",
        "category": 0,
        "value": 10
       },
       {
        "name": "GLP-1",
        "category": 0,
        "value": 8
       },
       {
        "name": "肥胖",
        "category": 0,
        "value": 10
       },
       {
        "name": "GLP-1/GIP",
        "category": 0,
        "value": 8
       },
       {
        "name": "腱鞘巨细胞瘤",
        "category": 0,
        "value": 10
       },
       {
        "name": "CSF-1R",
        "category": 0,
        "value": 8
       },
       {
        "name": "卵巢癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "PARP",
        "category": 0,
        "value": 8
       },
       {
        "name": "B细胞淋巴瘤",
        "category": 0,
        "value": 10
       },
       {
        "name": "CD19",
        "category": 0,
        "value": 8
       },
       {
        "name": "多发性骨髓瘤",
        "category": 0,
        "value": 10
       },
       {
        "name": "BCMA",
        "category": 0,
        "value": 8
       },
       {
        "name": "血液瘤",
        "category": 0,
        "value": 10
       },
       {
        "name": "CD3",
        "category": 0,
        "value": 8
       },
       {
        "name": "银屑病",
        "category": 0,
        "value": 10
       },
       {
        "name": "IL-17",
        "category": 0,
        "value": 8
       },
       {
        "name": "IL-23",
        "category": 0,
        "value": 8
       },
       {
        "name": "炎症性肠病",
        "category": 0,
        "value": 10
       },
       {
        "name": "TL1A",
        "category": 0,
        "value": 8
       },
       {
        "name": "系统性红斑狼疮",
        "category": 0,
        "value": 10
       },
       {
        "name": "BAFF/APRIL",
        "category": 0,
        "value": 8
       },
       {
        "name": "类风湿关节炎",
        "category": 0,
        "value": 10
       },
       {
        "name": "JAK",
        "category": 0,
        "value": 8
       },
       {
        "name": "TNF-α",
        "category": 0,
        "value": 8
       },
       {
        "name": "肾细胞癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "VEGFR",
        "category": 0,
        "value": 8
       },
       {
        "name": "MET",
        "category": 0,
        "value": 8
       },
       {
        "name": "甲状腺癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "RET",
        "category": 0,
        "value": 8
       },
       {
        "name": "实体瘤",
        "category": 0,
        "value": 10
       },
       {
        "name": "NTRK",
        "category": 0,
        "value": 8
       },
       {
        "name": "胆管癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "FGFR",
        "category": 0,
        "value": 8
       },
       {
        "name": "KRAS G12C",
        "category": 0,
        "value": 8
       },
       {
        "name": "EGFR exon20",
        "category": 0,
        "value": 8
       },
       {
        "name": "ADC",
        "category": 0,
        "value": 8
       },
       {
        "name": "双特异性抗体",
        "category": 0,
        "value": 8
       },
       {
        "name": "CAR-T",
        "category": 0,
        "value": 8
       },
       {
        "name": "肿瘤",
        "category": 0,
        "value": 10
       },
       {
        "name": "PROTAC",
        "category": 0,
        "value": 8
       },
       {
        "name": "分子胶",
        "category": 0,
        "value": 8
       }
      ],
      "links": [
       {
        "source": 12,
        "target": 2,
        "value": 1
       },
       {
        "source": 13,
        "target": 0,
        "value": 1
       },
       {
        "source": 13,
        "target": 1,
        "value": 1
       },
       {
        "source": 14,
        "target": 0,
        "value": 1
       },
       {
        "source": 14,
        "target": 1,
        "value": 1
       },
       {
        "source": 15,
        "target": 4,
        "value": 1
       },
       {
        "source": 15,
        "target": 5,
        "value": 1
       },
       {
        "source": 16,
        "target": 4,
        "value": 1
       },
       {
        "source": 16,
        "target": 5,
        "value": 1
       },
       {
        "source": 17,
        "target": 2,
        "value": 1
       },
       {
        "source": 18,
        "target": 3,
        "value": 1
       },
       {
        "source": 19,
        "target": 2,
        "value": 1
       },
       {
        "source": 19,
        "target": 3,
        "value": 1
       },
       {
        "source": 20,
        "target": 2,
        "value": 1
       },
       {
        "source": 20,
        "target": 3,
        "value": 1
       },
       {
        "source": 21,
        "target": 2,
        "value": 1
       },
       {
        "source": 21,
        "target": 3,
        "value": 1
       },
       {
        "source": 22,
        "target": 2,
        "value": 1
       },
       {
        "source": 22,
        "target": 3,
        "value": 1
       },
       {
        "source": 23,
        "target": 2,
        "value": 1
       },
       {
        "source": 24,
        "target": 2,
        "value": 1
       },
       {
        "source": 24,
        "target": 3,
        "value": 1
       },
       {
        "source": 25,
        "target": 3,
        "value": 1
       },
       {
        "source": "肺癌",
        "target": "PD-1",
        "value": 1
       },
       {
        "source": "肝癌",
        "target": "PD-1",
        "value": 1
       },
       {
        "source": "小细胞肺癌",
        "target": "PD-L1",
        "value": 1
       },
       {
        "source": "肺癌",
        "target": "VEGF",
        "value": 1
       },
       {
        "source": "非小细胞肺癌",
        "target": "PD-1/VEGF",
        "value": 1
       },
       {
        "source": "乳腺癌",
        "target": "TROP2 ADC",
        "value": 1
       },
       {
        "source": "肺癌",
        "target": "TROP2 ADC",
        "value": 1
       },
       {
        "source": "乳腺癌",
        "target": "HER2",
        "value": 1
       },
       {
        "source": "胃癌",
        "target": "HER2",
        "value": 1
       },
       {
        "source": "非小细胞肺癌",
        "target": "EGFR",
        "value": 1
       },
       {
        "source": "非小细胞肺癌",
        "target": "ALK",
        "value": 1
       },
       {
        "source": "慢性淋巴细胞白血病",
        "target": "BTK",
        "value": 1
       },
       {
        "source": "套细胞淋巴瘤",
        "target": "BTK",
        "value": 1
       },
       {
        "source": "慢性髓性白血病",
        "target": "BCR-ABL",
        "value": 1
       },
       {
        "source": "肥胖/体重管理",
        "target": "GLP-1",
        "value": 1
       },
       {
        "source": "2型糖尿病",
        "target": "GLP-1",
        "value": 1
       },
       {
        "source": "肥胖",
        "target": "GLP-1/GIP",
        "value": 1
       },
       {
        "source": "腱鞘巨细胞瘤",
        "target": "CSF-1R",
        "value": 1
       },
       {
        "source": "乳腺癌",
        "target": "CDK4/6",
        "value": 1
       },
       {
        "source": "卵巢癌",
        "target": "PARP",
        "value": 1
       },
       {
        "source": "B细胞淋巴瘤",
        "target": "CD19",
        "value": 1
       },
       {
        "source": "多发性骨髓瘤",
        "target": "BCMA",
        "value": 1
       },
       {
        "source": "血液瘤",
        "target": "CD3",
        "value": 1
       },
       {
        "source": "银屑病",
        "target": "IL-17",
        "value": 1
       },
       {
        "source": "银屑病",
        "target": "IL-23",
        "value": 1
       },
       {
        "source": "炎症性肠病",
        "target": "TL1A",
        "value": 1
       },
       {
        "source": "系统性红斑狼疮",
        "target": "BAFF/APRIL",
        "value": 1
       },
       {
        "source": "类风湿关节炎",
        "target": "JAK",
        "value": 1
       },
       {
        "source": "类风湿关节炎",
        "target": "TNF-α",
        "value": 1
       },
       {
        "source": "肾细胞癌",
        "target": "VEGFR",
        "value": 1
       },
       {
        "source": "非小细胞肺癌",
        "target": "MET",
        "value": 1
       },
       {
        "source": "甲状腺癌",
        "target": "RET",
        "value": 1
       },
       {
        "source": "实体瘤",
        "target": "NTRK",
        "value": 1
       },
       {
        "source": "胆管癌",
        "target": "FGFR",
        "value": 1
       },
       {
        "source": "非小细胞肺癌",
        "target": "KRAS G12C",
        "value": 1
       },
       {
        "source": "非小细胞肺癌",
        "target": "EGFR exon20",
        "value": 1
       },
       {
        "source": "乳腺癌",
        "target": "ADC",
        "value": 1
       },
       {
        "source": "血液瘤",
        "target": "双特异性抗体",
        "value": 1
       },
       {
        "source": "B细胞淋巴瘤",
        "target": "CAR-T",
        "value": 1
       },
       {
        "source": "肿瘤",
        "target": "PROTAC",
        "value": 1
       },
       {
        "source": "肿瘤",
        "target": "分子胶",
        "value": 1
       },
       {
        "source": "PD-1",
        "target": "肺癌",
        "value": 1
       },
       {
        "source": "PD-1",
        "target": "肝癌",
        "value": 1
       },
       {
        "source": "PD-L1",
        "target": "小细胞肺癌",
        "value": 1
       },
       {
        "source": "VEGF",
        "target": "肺癌",
        "value": 1
       },
       {
        "source": "PD-1/VEGF",
        "target": "非小细胞肺癌",
        "value": 1
       },
       {
        "source": "TROP2 ADC",
        "target": "乳腺癌",
        "value": 1
       },
       {
        "source": "TROP2 ADC",
        "target": "肺癌",
        "value": 1
       },
       {
        "source": "HER2",
        "target": "乳腺癌",
        "value": 1
       },
       {
        "source": "HER2",
        "target": "胃癌",
        "value": 1
       },
       {
        "source": "EGFR",
        "target": "非小细胞肺癌",
        "value": 1
       },
       {
        "source": "ALK",
        "target": "非小细胞肺癌",
        "value": 1
       },
       {
        "source": "BTK",
        "target": "慢性淋巴细胞白血病",
        "value": 1
       },
       {
        "source": "BTK",
        "target": "套细胞淋巴瘤",
        "value": 1
       },
       {
        "source": "BCR-ABL",
        "target": "慢性髓性白血病",
        "value": 1
       },
       {
        "source": "GLP-1",
        "target": "肥胖/体重管理",
        "value": 1
       },
       {
        "source": "GLP-1",
        "target": "2型糖尿病",
        "value": 1
       },
       {
        "source": "GLP-1/GIP",
        "target": "肥胖",
        "value": 1
       },
       {
        "source": "CSF-1R",
        "target": "腱鞘巨细胞瘤",
        "value": 1
       },
       {
        "source": "CDK4/6",
        "target": "乳腺癌",
        "value": 1
       },
       {
        "source": "PARP",
        "target": "卵巢癌",
        "value": 1
       },
       {
        "source": "CD19",
        "target": "B细胞淋巴瘤",
        "value": 1
       },
       {
        "source": "BCMA",
        "target": "多发性骨髓瘤",
        "value": 1
       },
       {
        "source": "CD3",
        "target": "血液瘤",
        "value": 1
       },
       {
        "source": "IL-17",
        "target": "银屑病",
        "value": 1
       },
       {
        "source": "IL-23",
        "target": "银屑病",
        "value": 1
       },
       {
        "source": "TL1A",
        "target": "炎症性肠病",
        "value": 1
       },
       {
        "source": "BAFF/APRIL",
        "target": "系统性红斑狼疮",
        "value": 1
       },
       {
        "source": "JAK",
        "target": "类风湿关节炎",
        "value": 1
       },
       {
        "source": "TNF-α",
        "target": "类风湿关节炎",
        "value": 1
       },
       {
        "source": "VEGFR",
        "target": "肾细胞癌",
        "value": 1
       },
       {
        "source": "MET",
        "target": "非小细胞肺癌",
        "value": 1
       },
       {
        "source": "RET",
        "target": "甲状腺癌",
        "value": 1
       },
       {
        "source": "NTRK",
        "target": "实体瘤",
        "value": 1
       },
       {
        "source": "FGFR",
        "target": "胆管癌",
        "value": 1
       },
       {
        "source": "KRAS G12C",
        "target": "非小细胞肺癌",
        "value": 1
       },
       {
        "source": "EGFR exon20",
        "target": "非小细胞肺癌",
        "value": 1
       },
       {
        "source": "ADC",
        "target": "乳腺癌",
        "value": 1
       },
       {
        "source": "双特异性抗体",
        "target": "血液瘤",
        "value": 1
       },
       {
        "source": "CAR-T",
        "target": "B细胞淋巴瘤",
        "value": 1
       },
       {
        "source": "PROTAC",
        "target": "肿瘤",
        "value": 1
       },
       {
        "source": "分子胶",
        "target": "肿瘤",
        "value": 1
       }
      ],
      "categories": [
       {
        "name": "靶点"
       },
       {
        "name": "适应症"
       }
      ]
     },
     "height": 520,
     "note": "基于适应症-靶点公开对应关系的研判性映射，用于观察赛道关联，非精确市场规模统计。"
    },
    {
     "type": "expandlist",
     "id": "indTbl",
     "title": "30大适应症全景（点击名称展开详情）",
     "subtitle": "领域筛选 + 关键词搜索 + 点击适应症展开用药/在研/并购详情 + CSV导出",
     "filterKey": "area",
     "filterOpts": [
      {
       "label": "全部领域",
       "value": ""
      },
      {
       "label": "代谢",
       "value": "代谢"
      },
      {
       "label": "代谢/肾",
       "value": "代谢/肾"
      },
      {
       "label": "呼吸",
       "value": "呼吸"
      },
      {
       "label": "心血管",
       "value": "心血管"
      },
      {
       "label": "抗感染",
       "value": "抗感染"
      },
      {
       "label": "神经",
       "value": "神经"
      },
      {
       "label": "罕见病",
       "value": "罕见病"
      },
      {
       "label": "肿瘤",
       "value": "肿瘤"
      },
      {
       "label": "自免",
       "value": "自免"
      }
     ],
     "nameKey": "name",
     "detailFields": [
      {
       "key": "area",
       "label": "领域"
      },
      {
       "key": "market",
       "label": "市场规模"
      },
      {
       "key": "growth",
       "label": "趋势"
      },
      {
       "key": "current",
       "label": "当前用药与销售额"
      },
      {
       "key": "pipeline",
       "label": "在研新药与进度"
      },
      {
       "key": "mna",
       "label": "并购/BD规模与分成"
      }
     ],
     "rows": [
      {
       "rank": 1,
       "name": "2型糖尿病",
       "area": "代谢",
       "market": "~900亿美元",
       "growth": "GLP-1驱动高增",
       "current": "司美格鲁肽Ozempic 201亿美元(2025)、替尔泊肽Mounjaro、恩格列净Jardiance 120亿、DPP-4等",
       "pipeline": "口服GLP-1(orforglipron/III期)、三重激动剂retatrutide(III期)、CagriSema(III期申报)",
       "mna": "辉瑞19.35亿里程碑获复星口服GLP-1；Novo/礼来产能投资超90亿美元",
       "src": "各公司2025年报、Nature Rev Drug Discov"
      },
      {
       "rank": 2,
       "name": "肥胖/减重",
       "area": "代谢",
       "market": "~780亿美元(2025 GLP-1整体)",
       "growth": "同比+50%",
       "current": "替尔泊肽Zepbound 135亿、司美格鲁肽Wegovy 125亿美元",
       "pipeline": "retatrutide减重28.7%(III期)、CagriSema 22.7%(III期)、口服orforglipron",
       "mna": "辉瑞100亿收购Metsera；诺和诺德52亿收购Akero(MASH外延)",
       "src": "思齐俱乐部TOP50、公司年报"
      },
      {
       "rank": 3,
       "name": "非小细胞肺癌(NSCLC)",
       "area": "肿瘤",
       "market": "~450亿美元",
       "growth": "IO+ADC迭代",
       "current": "帕博利珠单抗K药(多适应症317亿)、奥希替尼Tagrisso、依沃西單抗",
       "pipeline": "PD-1/VEGF双抗依沃西(III期OS阳性)、EGFR-ADC、TROP2-ADC",
       "mna": "三生制药SSGJ-707授权辉瑞60.5亿(首付12.5亿)；Summit/康方依沃西",
       "src": "公司公告、WCLC 2026"
      },
      {
       "rank": 4,
       "name": "乳腺癌",
       "area": "肿瘤",
       "market": "~400亿美元",
       "growth": "ADC驱动",
       "current": "曲妥珠单抗、帕妥珠单抗、CDK4/6(哌柏西利)、艾多珠单抗",
       "pipeline": "TROP2-ADC芦康沙妥珠、HER2低表达ADC(Dato-DXd)、口服SERD",
       "mna": "First/Third Arc Bio 资产交易；吉利德21亿收购Immunomedics(TROP2)",
       "src": "CSCO 2025、公司年报"
      },
      {
       "rank": 5,
       "name": "类风湿关节炎(RA)",
       "area": "自免",
       "market": "~300亿美元",
       "growth": "生物类似药压价",
       "current": "阿达木单抗(修美乐2025降至45.4亿)、托珠单抗、JAK抑制剂(乌帕替尼)",
       "pipeline": "BTK抑制剂、TL1A、口服TYK2(氘可来昔替尼)、FcRn",
       "mna": "艾伯维63亿收购Allergan(自免管线)",
       "src": "公司年报、Fierce Pharma"
      },
      {
       "rank": 6,
       "name": "银屑病/银屑病关节炎",
       "area": "自免",
       "market": "~250亿美元",
       "growth": "IL-23高增",
       "current": "瑞莎珠单抗Skyrizi 175.6亿、司库奇尤单抗Cosentyx、古塞奇尤单抗",
       "pipeline": "IL-23口服、TYK2、IL-17A/F双抗、deucravacitinib",
       "mna": "艾伯维收购Allergan；诺华Cosentyx生命周期管理",
       "src": "思齐俱乐部TOP50"
      },
      {
       "rank": 7,
       "name": "阿尔茨海默病(AD)",
       "area": "神经",
       "market": "~150亿美元(快速扩容)",
       "growth": "Aβ抗体放量",
       "current": "仑卡奈单抗Lecanemab、多奈单抗Donanemab、胆碱酯酶抑制剂",
       "pipeline": "抗Tau抗体、ASO、LILRB4、GLP-1神经保护探索",
       "mna": "Biogen/Eisad 28亿合作；礼来donanemab产业化",
       "src": "行业报道、公司公告"
      },
      {
       "rank": 8,
       "name": "慢性阻塞性肺病(COPD)",
       "area": "呼吸",
       "market": "~200亿美元",
       "growth": "新机制上市",
       "current": "恩塞汾汀Ohtuvayre(PDE3/4)、吸入激素/支气管扩张剂",
       "pipeline": "PDE3/4双靶点HRS-9821、IL-5单抗美泊利单抗拓展",
       "mna": "默克100亿收购Verona Pharma；恒瑞HRS-9821授权GSK 125亿",
       "src": "公司公告、药出海"
      },
      {
       "rank": 9,
       "name": "哮喘",
       "area": "呼吸",
       "market": "~250亿美元",
       "growth": "生物制剂渗透",
       "current": "度普利尤单抗Dupixent 185.5亿、奥马珠单抗、美泊利单抗",
       "pipeline": "OX40L、抗IL-5、TSLP(特泽鲁单抗)、IRAK4",
       "mna": "赛诺菲/再生元Dupixent合作；安进/凯西OX40L授权",
       "src": "公司年报"
      },
      {
       "rank": 10,
       "name": "特应性皮炎(AD)",
       "area": "自免",
       "market": "~150亿美元",
       "growth": "Dupixent主导",
       "current": "度普利尤单抗Dupixent、乌帕替尼、克立硼罗",
       "pipeline": "OX40L(amlitelimab)、JAK1、IL-31、TRPA1",
       "mna": "赛诺菲收购Kymab( OX40L )；安进20亿+收购ChemoCentryx",
       "src": "公司年报、行业报道"
      },
      {
       "rank": 11,
       "name": "炎症性肠病(IBD)",
       "area": "自免",
       "market": "~200亿美元",
       "growth": "TL1A突破",
       "current": "阿达木单抗、英夫利昔、乌司奴单抗、维得利珠单抗",
       "pipeline": "TL1A抗体、IL-23(瑞莎珠)、JAK1、S1P调节剂",
       "mna": "默沙东108亿收购Prometheus(TL1A)；罗氏/Teva TL1A合作",
       "src": "行业报道"
      },
      {
       "rank": 12,
       "name": "多发性骨髓瘤(MM)",
       "area": "肿瘤",
       "market": "~250亿美元",
       "growth": "双抗/ CAR-T",
       "current": "达雷妥尤单抗Darzalex 143.5亿、硼替佐米、来那度胺",
       "pipeline": "BCMA CAR-T、GPRC5D×CD3双抗Talquetamab、BCMA ADC",
       "mna": "强生收购Intra-Cellular；多家BCMA资产授权",
       "src": "公司年报"
      },
      {
       "rank": 13,
       "name": "慢性淋巴细胞白血病(CLL)",
       "area": "肿瘤",
       "market": "~120亿美元",
       "growth": "BTK迭代",
       "current": "伊布替尼、泽布替尼(2025全球280.7亿人民币)、阿可替尼",
       "pipeline": "BTK降解剂、BCL-2(维奈克拉)、CAR-T",
       "mna": "百济神州泽布替尼出海；艾伯维收购Pharmacyclics(Imbruvica)",
       "src": "百济财报"
      },
      {
       "rank": 14,
       "name": "胃癌",
       "area": "肿瘤",
       "market": "~150亿美元",
       "growth": "ADC/双抗",
       "current": "氟尿嘧啶类、曲妥珠单抗(HER2+)、纳武利尤单抗",
       "pipeline": "CLDN18.2 ADC/单抗、HER2 ADC、PD-1双抗",
       "mna": "科伦博泰/默沙东ADC授权；信达CLDN18.2 ADC授权武田",
       "src": "公司公告、CSCO"
      },
      {
       "rank": 15,
       "name": "肝细胞癌(HCC)",
       "area": "肿瘤",
       "market": "~100亿美元",
       "growth": "IO联合",
       "current": "仑伐替尼、信迪利单抗、阿替利珠+贝伐",
       "pipeline": "PD-1/VEGF双抗、GPC3 CAR-T、CTLA-4",
       "mna": "康方依沃西HCC适应症拓展",
       "src": "行业报道"
      },
      {
       "rank": 16,
       "name": "结直肠癌(CRC)",
       "area": "肿瘤",
       "market": "~180亿美元",
       "growth": "靶向+IO",
       "current": "贝伐珠单抗、西妥昔单抗、PD-1(KRAS野生型)",
       "pipeline": "KRAS G12D抑制剂、TROP2-ADC、双抗",
       "mna": "Revolution Medicines KRAS进展；安进收购Mirati(KRAS G12C)",
       "src": "行业报道"
      },
      {
       "rank": 17,
       "name": "高血压",
       "area": "心血管",
       "market": "~250亿美元",
       "growth": "siRNA长效化",
       "current": "氨氯地平、缬沙坦、Entresto(诺华)",
       "pipeline": "siRNA降压(BW-00112)、口服Angptl3、醛固酮合酶抑制剂",
       "mna": "舶望制药/诺华siRNA 53.6亿；Alnylam/诺华Inclisiran",
       "src": "药出海、公司公告"
      },
      {
       "rank": 18,
       "name": "高胆固醇血症/血脂异常",
       "area": "心血管",
       "market": "~300亿美元",
       "growth": "PCSK9/siRNA",
       "current": "阿托伐他汀、PCSK9(Repatha/Praluent)、Inclisiran",
       "pipeline": "siRNA(Leqvio)、口服PCSK9、ANGPTL3",
       "mna": "诺华收购MDCO(Leqvio)；舶望/诺华血脂siRNA",
       "src": "公司年报"
      },
      {
       "rank": 19,
       "name": "心力衰竭(HF)",
       "area": "心血管",
       "market": "~200亿美元",
       "growth": "SGLT2扩张",
       "current": "恩格列净Jardiance 120亿、沙库巴曲缬沙坦、达格列净",
       "pipeline": "可溶性鸟苷酸环化酶激动剂、Myosin抑制剂",
       "mna": "相关资产并购有限；以生命周期管理为主",
       "src": "公司年报"
      },
      {
       "rank": 20,
       "name": "房颤/抗凝",
       "area": "心血管",
       "market": "~250亿美元",
       "growth": "专利悬崖临近",
       "current": "阿哌沙班Eliquis 144.4亿、利伐沙班、达比加群",
       "pipeline": "FXIa抑制剂(阿哌沙班后下一代)、-factor XI单抗",
       "mna": "BMS/辉瑞Eliquis联盟；多家FXIa资产交易",
       "src": "公司年报"
      },
      {
       "rank": 21,
       "name": "HIV感染",
       "area": "抗感染",
       "market": "~250亿美元",
       "growth": "长效制剂",
       "current": "比克恩丙诺Biktarvy 143.3亿、多替拉韦、达芦那韦",
       "pipeline": "长效注射(卡替拉韦)、广谱中和抗体、衣壳抑制剂",
       "mna": "吉利德内部研发主导；ViiV/辉瑞合作",
       "src": "公司年报"
      },
      {
       "rank": 22,
       "name": "乙型肝炎(HBV)",
       "area": "抗感染",
       "market": "~120亿美元",
       "growth": "功能性治愈探索",
       "current": "恩替卡韦、替诺福韦、聚乙二醇干扰素",
       "pipeline": "siRNA(GSK-836)、ASO、HBV衣壳抑制剂、免疫调节",
       "mna": "GSK收购Ionis ASO资产；Arrowhead/GSK siRNA合作",
       "src": "行业报道"
      },
      {
       "rank": 23,
       "name": "流感/病毒感染",
       "area": "抗感染",
       "market": "~150亿美元",
       "growth": "大流行储备",
       "current": "奥司他韦、玛巴洛沙韦、帕拉米韦",
       "pipeline": "CD388(流感单抗偶联)、广谱冠状病毒疫苗",
       "mna": "默克92亿收购Cidara(CD388)",
       "src": "药出海"
      },
      {
       "rank": 24,
       "name": "系统性红斑狼疮(SLE)",
       "area": "自免",
       "market": "~100亿美元",
       "growth": "生物制剂突破",
       "current": "羟氯喹、贝利尤单抗、泰它西普(荣昌)",
       "pipeline": "泰它西普出海、BAFF/APRIL双靶、FcRn、BTK",
       "mna": "荣昌泰它西普授权VorBio 42.3亿(首付4500万+股权)",
       "src": "公司公告"
      },
      {
       "rank": 25,
       "name": "多发性硬化(MS)",
       "area": "神经",
       "market": "~250亿美元",
       "growth": "高选择BTK",
       "current": "奥瑞珠单抗、芬戈莫德、那他珠单抗",
       "pipeline": "BTK抑制剂(可穿透血脑屏障)、TYK2、 remyelination",
       "mna": "赛诺菲/诺华/罗氏BTK自免布局；多家授权交易",
       "src": "行业报道"
      },
      {
       "rank": 26,
       "name": "帕金森病(PD)",
       "area": "神经",
       "market": "~90亿美元",
       "growth": "疾病修饰探索",
       "current": "左旋多巴、多巴胺激动剂、MAO-B抑制剂",
       "pipeline": "α-突触核蛋白抗体/ASO、GLP-1神经保护、基因疗法",
       "mna": "Biogen/Prothena α-syn合作；概率性早期资产",
       "src": "行业报道"
      },
      {
       "rank": 27,
       "name": "囊性纤维化(CF)",
       "area": "罕见病",
       "market": "~100亿美元",
       "growth": "CFTR调节剂",
       "current": "Trikafta 103.1亿、Kalydeco、Orkambi",
       "pipeline": "下一代CFTR调节剂、基因疗法、mRNA疗法",
       "mna": "Vertex主导；Alnylam/Vertex siRNA合作",
       "src": "公司年报"
      },
      {
       "rank": 28,
       "name": "法布里病/庞贝病",
       "area": "罕见病",
       "market": "~30亿美元",
       "growth": "酶替代",
       "current": "Galafold、Pombiliti+Opfolda",
       "pipeline": "mRNA疗法、分子伴侣、基因疗法",
       "mna": "BioMarin 48亿收购Amicus(Galafold/Pombiliti)",
       "src": "药出海"
      },
      {
       "rank": 29,
       "name": "肥胖相关MASH",
       "area": "代谢",
       "market": "~150亿美元(2025扩容)",
       "growth": "FGF21/THR-β",
       "current": "司美格鲁肽(MASH获批)、resmetirom(Rezdiffra)",
       "pipeline": "efruxifermin(FGF21)、semaglutide+ tirzepatide MASH适应症",
       "mna": "诺和诺德52亿收购Akero；罗氏约30亿收购89bio",
       "src": "行业报道"
      },
      {
       "rank": 30,
       "name": "慢性肾病(CKD)",
       "area": "代谢/肾",
       "market": "~200亿美元",
       "growth": "SGLT2/GLP-1获益",
       "current": "达格列净、恩格列净、ACEI/ARB",
       "pipeline": "GLP-1(司美格鲁肽CKD获益)、内皮素受体拮抗剂",
       "mna": "以生命周期拓展为主，独立并购较少",
       "src": "公司年报"
      }
     ],
     "csv": true,
     "note": "来源：各公司年报、Nature Reviews Drug Discovery、思齐俱乐部TOP50、公司公告。市场规模为公开口径测算/媒体转引，属研究参考，非精确审计值。"
    },
    {
     "type": "viewpoint",
     "tag": "格局研判",
     "sub": "用药结构变迁",
     "items": [
      {
       "tag": "慢病回归",
       "html": "2025全球畅销药TOP10中除K药外几乎被慢病（代谢/自免/抗凝/抗病毒）包揽，市场主导权正回到慢病。"
      },
      {
       "tag": "代谢为王",
       "html": "GLP-1赛道2025规模约780亿美元、同比+50%；替尔泊肽365亿超越司美格鲁肽系列加冕药王。"
      },
      {
       "tag": "并购逻辑",
       "html": "大额并购集中在后期/商业化资产与平台（TL1A 108亿、PDE3/4 100亿、FGF21 52亿），验证\"精准补管线\"。"
      }
     ]
    }
   ]
  },
  {
   "id": "targets",
   "label": "靶点分析",
   "hero": {
    "eyebrow": "TARGET ANALYSIS · TOP 30",
    "title": "30大热门靶点 <em>适应症 · 在售 · 在研 · 并购分成</em>",
    "lead": "按市场关注度列出30大靶点：对应潜在适应症、在售药品的药企与销售额、在研公司/药物/临床进度、历史收并购/BD规模与分成方案。尽量采用海外公开源与公司公告。",
    "kpis": [
     {
      "label": "靶点",
      "num": 30,
      "unit": "个"
     },
     {
      "label": "覆盖领域",
      "num": 13,
      "unit": "类"
     }
    ]
   },
   "blocks": [
    {
     "type": "graphChart",
     "id": "tgtGraph",
     "title": "靶点 ↔ 适应症 图谱（以靶点为中心）",
     "subtitle": "中心节点为靶点，外圈为适应症；连接数 105",
     "graph": {
      "nodes": [
       {
        "name": "2型糖尿病",
        "category": 0,
        "value": 7
       },
       {
        "name": "肥胖/减重",
        "category": 1,
        "value": 7
       },
       {
        "name": "非小细胞肺癌(NSCLC)",
        "category": 1,
        "value": 7
       },
       {
        "name": "乳腺癌",
        "category": 0,
        "value": 7
       },
       {
        "name": "类风湿关节炎(RA)",
        "category": 1,
        "value": 7
       },
       {
        "name": "银屑病/银屑病关节炎",
        "category": 1,
        "value": 7
       },
       {
        "name": "阿尔茨海默病(AD)",
        "category": 1,
        "value": 7
       },
       {
        "name": "慢性阻塞性肺病(COPD)",
        "category": 1,
        "value": 7
       },
       {
        "name": "哮喘",
        "category": 1,
        "value": 7
       },
       {
        "name": "特应性皮炎(AD)",
        "category": 1,
        "value": 7
       },
       {
        "name": "炎症性肠病(IBD)",
        "category": 1,
        "value": 7
       },
       {
        "name": "多发性骨髓瘤(MM)",
        "category": 1,
        "value": 7
       },
       {
        "name": "PD-1",
        "category": 0,
        "value": 7
       },
       {
        "name": "GLP-1R",
        "category": 1,
        "value": 7
       },
       {
        "name": "GIPR/GLP-1R(双靶)",
        "category": 1,
        "value": 7
       },
       {
        "name": "IL-4Rα",
        "category": 1,
        "value": 7
       },
       {
        "name": "IL-23(p19)",
        "category": 1,
        "value": 7
       },
       {
        "name": "PD-L1",
        "category": 0,
        "value": 7
       },
       {
        "name": "HER2",
        "category": 0,
        "value": 7
       },
       {
        "name": "CD38",
        "category": 1,
        "value": 7
       },
       {
        "name": "Factor Xa(FXa)",
        "category": 1,
        "value": 7
       },
       {
        "name": "SGLT2",
        "category": 1,
        "value": 7
       },
       {
        "name": "TROP2",
        "category": 1,
        "value": 7
       },
       {
        "name": "EGFR",
        "category": 0,
        "value": 7
       },
       {
        "name": "KRAS(G12C/G12D)",
        "category": 1,
        "value": 7
       },
       {
        "name": "CDK4/6",
        "category": 0,
        "value": 7
       },
       {
        "name": "肺癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "肝癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "小细胞肺癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "VEGF",
        "category": 0,
        "value": 8
       },
       {
        "name": "非小细胞肺癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "PD-1/VEGF",
        "category": 0,
        "value": 8
       },
       {
        "name": "TROP2 ADC",
        "category": 0,
        "value": 8
       },
       {
        "name": "胃癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "ALK",
        "category": 0,
        "value": 8
       },
       {
        "name": "慢性淋巴细胞白血病",
        "category": 0,
        "value": 10
       },
       {
        "name": "BTK",
        "category": 0,
        "value": 8
       },
       {
        "name": "套细胞淋巴瘤",
        "category": 0,
        "value": 10
       },
       {
        "name": "慢性髓性白血病",
        "category": 0,
        "value": 10
       },
       {
        "name": "BCR-ABL",
        "category": 0,
        "value": 8
       },
       {
        "name": "肥胖/体重管理",
        "category": 0,
        "value": 10
       },
       {
        "name": "GLP-1",
        "category": 0,
        "value": 8
       },
       {
        "name": "肥胖",
        "category": 0,
        "value": 10
       },
       {
        "name": "GLP-1/GIP",
        "category": 0,
        "value": 8
       },
       {
        "name": "腱鞘巨细胞瘤",
        "category": 0,
        "value": 10
       },
       {
        "name": "CSF-1R",
        "category": 0,
        "value": 8
       },
       {
        "name": "卵巢癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "PARP",
        "category": 0,
        "value": 8
       },
       {
        "name": "B细胞淋巴瘤",
        "category": 0,
        "value": 10
       },
       {
        "name": "CD19",
        "category": 0,
        "value": 8
       },
       {
        "name": "多发性骨髓瘤",
        "category": 0,
        "value": 10
       },
       {
        "name": "BCMA",
        "category": 0,
        "value": 8
       },
       {
        "name": "血液瘤",
        "category": 0,
        "value": 10
       },
       {
        "name": "CD3",
        "category": 0,
        "value": 8
       },
       {
        "name": "银屑病",
        "category": 0,
        "value": 10
       },
       {
        "name": "IL-17",
        "category": 0,
        "value": 8
       },
       {
        "name": "IL-23",
        "category": 0,
        "value": 8
       },
       {
        "name": "炎症性肠病",
        "category": 0,
        "value": 10
       },
       {
        "name": "TL1A",
        "category": 0,
        "value": 8
       },
       {
        "name": "系统性红斑狼疮",
        "category": 0,
        "value": 10
       },
       {
        "name": "BAFF/APRIL",
        "category": 0,
        "value": 8
       },
       {
        "name": "类风湿关节炎",
        "category": 0,
        "value": 10
       },
       {
        "name": "JAK",
        "category": 0,
        "value": 8
       },
       {
        "name": "TNF-α",
        "category": 0,
        "value": 8
       },
       {
        "name": "肾细胞癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "VEGFR",
        "category": 0,
        "value": 8
       },
       {
        "name": "MET",
        "category": 0,
        "value": 8
       },
       {
        "name": "甲状腺癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "RET",
        "category": 0,
        "value": 8
       },
       {
        "name": "实体瘤",
        "category": 0,
        "value": 10
       },
       {
        "name": "NTRK",
        "category": 0,
        "value": 8
       },
       {
        "name": "胆管癌",
        "category": 0,
        "value": 10
       },
       {
        "name": "FGFR",
        "category": 0,
        "value": 8
       },
       {
        "name": "KRAS G12C",
        "category": 0,
        "value": 8
       },
       {
        "name": "EGFR exon20",
        "category": 0,
        "value": 8
       },
       {
        "name": "ADC",
        "category": 0,
        "value": 8
       },
       {
        "name": "双特异性抗体",
        "category": 0,
        "value": 8
       },
       {
        "name": "CAR-T",
        "category": 0,
        "value": 8
       },
       {
        "name": "肿瘤",
        "category": 0,
        "value": 10
       },
       {
        "name": "PROTAC",
        "category": 0,
        "value": 8
       },
       {
        "name": "分子胶",
        "category": 0,
        "value": 8
       }
      ],
      "links": [
       {
        "source": 12,
        "target": 2,
        "value": 1
       },
       {
        "source": 13,
        "target": 0,
        "value": 1
       },
       {
        "source": 13,
        "target": 1,
        "value": 1
       },
       {
        "source": 14,
        "target": 0,
        "value": 1
       },
       {
        "source": 14,
        "target": 1,
        "value": 1
       },
       {
        "source": 15,
        "target": 4,
        "value": 1
       },
       {
        "source": 15,
        "target": 5,
        "value": 1
       },
       {
        "source": 16,
        "target": 4,
        "value": 1
       },
       {
        "source": 16,
        "target": 5,
        "value": 1
       },
       {
        "source": 17,
        "target": 2,
        "value": 1
       },
       {
        "source": 18,
        "target": 3,
        "value": 1
       },
       {
        "source": 19,
        "target": 2,
        "value": 1
       },
       {
        "source": 19,
        "target": 3,
        "value": 1
       },
       {
        "source": 20,
        "target": 2,
        "value": 1
       },
       {
        "source": 20,
        "target": 3,
        "value": 1
       },
       {
        "source": 21,
        "target": 2,
        "value": 1
       },
       {
        "source": 21,
        "target": 3,
        "value": 1
       },
       {
        "source": 22,
        "target": 2,
        "value": 1
       },
       {
        "source": 22,
        "target": 3,
        "value": 1
       },
       {
        "source": 23,
        "target": 2,
        "value": 1
       },
       {
        "source": 24,
        "target": 2,
        "value": 1
       },
       {
        "source": 24,
        "target": 3,
        "value": 1
       },
       {
        "source": 25,
        "target": 3,
        "value": 1
       },
       {
        "source": "肺癌",
        "target": "PD-1",
        "value": 1
       },
       {
        "source": "肝癌",
        "target": "PD-1",
        "value": 1
       },
       {
        "source": "小细胞肺癌",
        "target": "PD-L1",
        "value": 1
       },
       {
        "source": "肺癌",
        "target": "VEGF",
        "value": 1
       },
       {
        "source": "非小细胞肺癌",
        "target": "PD-1/VEGF",
        "value": 1
       },
       {
        "source": "乳腺癌",
        "target": "TROP2 ADC",
        "value": 1
       },
       {
        "source": "肺癌",
        "target": "TROP2 ADC",
        "value": 1
       },
       {
        "source": "乳腺癌",
        "target": "HER2",
        "value": 1
       },
       {
        "source": "胃癌",
        "target": "HER2",
        "value": 1
       },
       {
        "source": "非小细胞肺癌",
        "target": "EGFR",
        "value": 1
       },
       {
        "source": "非小细胞肺癌",
        "target": "ALK",
        "value": 1
       },
       {
        "source": "慢性淋巴细胞白血病",
        "target": "BTK",
        "value": 1
       },
       {
        "source": "套细胞淋巴瘤",
        "target": "BTK",
        "value": 1
       },
       {
        "source": "慢性髓性白血病",
        "target": "BCR-ABL",
        "value": 1
       },
       {
        "source": "肥胖/体重管理",
        "target": "GLP-1",
        "value": 1
       },
       {
        "source": "2型糖尿病",
        "target": "GLP-1",
        "value": 1
       },
       {
        "source": "肥胖",
        "target": "GLP-1/GIP",
        "value": 1
       },
       {
        "source": "腱鞘巨细胞瘤",
        "target": "CSF-1R",
        "value": 1
       },
       {
        "source": "乳腺癌",
        "target": "CDK4/6",
        "value": 1
       },
       {
        "source": "卵巢癌",
        "target": "PARP",
        "value": 1
       },
       {
        "source": "B细胞淋巴瘤",
        "target": "CD19",
        "value": 1
       },
       {
        "source": "多发性骨髓瘤",
        "target": "BCMA",
        "value": 1
       },
       {
        "source": "血液瘤",
        "target": "CD3",
        "value": 1
       },
       {
        "source": "银屑病",
        "target": "IL-17",
        "value": 1
       },
       {
        "source": "银屑病",
        "target": "IL-23",
        "value": 1
       },
       {
        "source": "炎症性肠病",
        "target": "TL1A",
        "value": 1
       },
       {
        "source": "系统性红斑狼疮",
        "target": "BAFF/APRIL",
        "value": 1
       },
       {
        "source": "类风湿关节炎",
        "target": "JAK",
        "value": 1
       },
       {
        "source": "类风湿关节炎",
        "target": "TNF-α",
        "value": 1
       },
       {
        "source": "肾细胞癌",
        "target": "VEGFR",
        "value": 1
       },
       {
        "source": "非小细胞肺癌",
        "target": "MET",
        "value": 1
       },
       {
        "source": "甲状腺癌",
        "target": "RET",
        "value": 1
       },
       {
        "source": "实体瘤",
        "target": "NTRK",
        "value": 1
       },
       {
        "source": "胆管癌",
        "target": "FGFR",
        "value": 1
       },
       {
        "source": "非小细胞肺癌",
        "target": "KRAS G12C",
        "value": 1
       },
       {
        "source": "非小细胞肺癌",
        "target": "EGFR exon20",
        "value": 1
       },
       {
        "source": "乳腺癌",
        "target": "ADC",
        "value": 1
       },
       {
        "source": "血液瘤",
        "target": "双特异性抗体",
        "value": 1
       },
       {
        "source": "B细胞淋巴瘤",
        "target": "CAR-T",
        "value": 1
       },
       {
        "source": "肿瘤",
        "target": "PROTAC",
        "value": 1
       },
       {
        "source": "肿瘤",
        "target": "分子胶",
        "value": 1
       },
       {
        "source": "PD-1",
        "target": "肺癌",
        "value": 1
       },
       {
        "source": "PD-1",
        "target": "肝癌",
        "value": 1
       },
       {
        "source": "PD-L1",
        "target": "小细胞肺癌",
        "value": 1
       },
       {
        "source": "VEGF",
        "target": "肺癌",
        "value": 1
       },
       {
        "source": "PD-1/VEGF",
        "target": "非小细胞肺癌",
        "value": 1
       },
       {
        "source": "TROP2 ADC",
        "target": "乳腺癌",
        "value": 1
       },
       {
        "source": "TROP2 ADC",
        "target": "肺癌",
        "value": 1
       },
       {
        "source": "HER2",
        "target": "乳腺癌",
        "value": 1
       },
       {
        "source": "HER2",
        "target": "胃癌",
        "value": 1
       },
       {
        "source": "EGFR",
        "target": "非小细胞肺癌",
        "value": 1
       },
       {
        "source": "ALK",
        "target": "非小细胞肺癌",
        "value": 1
       },
       {
        "source": "BTK",
        "target": "慢性淋巴细胞白血病",
        "value": 1
       },
       {
        "source": "BTK",
        "target": "套细胞淋巴瘤",
        "value": 1
       },
       {
        "source": "BCR-ABL",
        "target": "慢性髓性白血病",
        "value": 1
       },
       {
        "source": "GLP-1",
        "target": "肥胖/体重管理",
        "value": 1
       },
       {
        "source": "GLP-1",
        "target": "2型糖尿病",
        "value": 1
       },
       {
        "source": "GLP-1/GIP",
        "target": "肥胖",
        "value": 1
       },
       {
        "source": "CSF-1R",
        "target": "腱鞘巨细胞瘤",
        "value": 1
       },
       {
        "source": "CDK4/6",
        "target": "乳腺癌",
        "value": 1
       },
       {
        "source": "PARP",
        "target": "卵巢癌",
        "value": 1
       },
       {
        "source": "CD19",
        "target": "B细胞淋巴瘤",
        "value": 1
       },
       {
        "source": "BCMA",
        "target": "多发性骨髓瘤",
        "value": 1
       },
       {
        "source": "CD3",
        "target": "血液瘤",
        "value": 1
       },
       {
        "source": "IL-17",
        "target": "银屑病",
        "value": 1
       },
       {
        "source": "IL-23",
        "target": "银屑病",
        "value": 1
       },
       {
        "source": "TL1A",
        "target": "炎症性肠病",
        "value": 1
       },
       {
        "source": "BAFF/APRIL",
        "target": "系统性红斑狼疮",
        "value": 1
       },
       {
        "source": "JAK",
        "target": "类风湿关节炎",
        "value": 1
       },
       {
        "source": "TNF-α",
        "target": "类风湿关节炎",
        "value": 1
       },
       {
        "source": "VEGFR",
        "target": "肾细胞癌",
        "value": 1
       },
       {
        "source": "MET",
        "target": "非小细胞肺癌",
        "value": 1
       },
       {
        "source": "RET",
        "target": "甲状腺癌",
        "value": 1
       },
       {
        "source": "NTRK",
        "target": "实体瘤",
        "value": 1
       },
       {
        "source": "FGFR",
        "target": "胆管癌",
        "value": 1
       },
       {
        "source": "KRAS G12C",
        "target": "非小细胞肺癌",
        "value": 1
       },
       {
        "source": "EGFR exon20",
        "target": "非小细胞肺癌",
        "value": 1
       },
       {
        "source": "ADC",
        "target": "乳腺癌",
        "value": 1
       },
       {
        "source": "双特异性抗体",
        "target": "血液瘤",
        "value": 1
       },
       {
        "source": "CAR-T",
        "target": "B细胞淋巴瘤",
        "value": 1
       },
       {
        "source": "PROTAC",
        "target": "肿瘤",
        "value": 1
       },
       {
        "source": "分子胶",
        "target": "肿瘤",
        "value": 1
       }
      ],
      "categories": [
       {
        "name": "靶点"
       },
       {
        "name": "适应症"
       }
      ]
     },
     "height": 520,
     "note": "基于靶点-适应症公开对应关系的研判图谱，用于观察赛道关联，非精确统计。"
    },
    {
     "type": "expandlist",
     "id": "tgtTbl",
     "title": "30大热门靶点全景（适应症/在售/在研/并购分成）",
     "subtitle": "领域筛选 + 关键词搜索 + 点击靶点名展开详情 + CSV导出",
     "filterKey": "area",
     "filterOpts": [
      {
       "label": "全部领域",
       "value": ""
      },
      {
       "label": "代谢",
       "value": "代谢"
      },
      {
       "label": "代谢/心肾",
       "value": "代谢/心肾"
      },
      {
       "label": "代谢MASH",
       "value": "代谢MASH"
      },
      {
       "label": "心血管",
       "value": "心血管"
      },
      {
       "label": "神经",
       "value": "神经"
      },
      {
       "label": "罕见病",
       "value": "罕见病"
      },
      {
       "label": "肿瘤",
       "value": "肿瘤"
      },
      {
       "label": "肿瘤ADC",
       "value": "肿瘤ADC"
      },
      {
       "label": "肿瘤免疫",
       "value": "肿瘤免疫"
      },
      {
       "label": "自免",
       "value": "自免"
      },
      {
       "label": "自免/罕见病",
       "value": "自免/罕见病"
      },
      {
       "label": "自免/血液瘤",
       "value": "自免/血液瘤"
      },
      {
       "label": "血液瘤",
       "value": "血液瘤"
      }
     ],
     "nameKey": "target",
     "detailFields": [
      {
       "key": "area",
       "label": "领域"
      },
      {
       "key": "indications",
       "label": "潜在适应症"
      },
      {
       "key": "marketed",
       "label": "在售药品(药企/销售额)"
      },
      {
       "key": "pipeline",
       "label": "在研公司/药物/进度"
      },
      {
       "key": "mna",
       "label": "并购/BD规模与分成"
      }
     ],
     "rows": [
      {
       "rank": 1,
       "target": "PD-1",
       "area": "肿瘤免疫",
       "indications": "肺癌/肝癌/胃癌/黑色素瘤等泛癌种",
       "marketed": "K药Keytruda(默沙东)317亿美元、O药Opdivo(BMS)110.4亿；国产:信迪利/替雷利珠/卡瑞利珠",
       "pipeline": "百济替雷利珠、恒瑞卡瑞利珠(III期众多)、依沃西(PD-1/VEGF双抗)",
       "mna": "康方依沃西授权Summit(首付5亿)；三生SSGJ-707授权辉瑞60.5亿(首付12.5亿)",
       "src": "思齐俱乐部TOP50、公司公告"
      },
      {
       "rank": 2,
       "target": "GLP-1R",
       "area": "代谢",
       "indications": "2型糖尿病/肥胖/MASH/CKD",
       "marketed": "Ozempic(诺和诺德)201亿、Wegovy 125亿、司美格鲁肽系列合计约361亿",
       "pipeline": "orforglipron(礼来,III期口服)、CagriSema(III期)、retatrutide(III期)",
       "mna": "辉瑞100亿收购Metsera；辉瑞19.35亿里程碑获复星口服GLP-1",
       "src": "公司年报、Nature Rev Drug Discov"
      },
      {
       "rank": 3,
       "target": "GIPR/GLP-1R(双靶)",
       "area": "代谢",
       "indications": "糖尿病/肥胖/OSA/MASH",
       "marketed": "替尔泊肽Mounjaro 229.7亿+Zepbound 135.4亿=365亿(2025药王)",
       "pipeline": "替尔泊肽新适应症(OSA/MASH)、新一代三靶retatrutide",
       "mna": "礼来内部主导；产能扩建投资53亿美元",
       "src": "公司年报"
      },
      {
       "rank": 4,
       "target": "IL-4Rα",
       "area": "自免",
       "indications": "特应性皮炎/哮喘/鼻窦炎/结节性痒疹",
       "marketed": "度普利尤单抗Dupixent(赛诺菲/再生元)185.5亿美元",
       "pipeline": "适应症持续拓展(青少年/婴幼儿)、新适应症结节性痒疹",
       "mna": "赛诺菲/再生元长期合作分成",
       "src": "公司年报"
      },
      {
       "rank": 5,
       "target": "IL-23(p19)",
       "area": "自免",
       "indications": "银屑病/克罗恩病/溃疡性结肠炎",
       "marketed": "瑞莎珠单抗Skyrizi(艾伯维)175.6亿、古塞奇尤(强生)",
       "pipeline": "口服IL-23、IL-23/IL-17双抗、IBD适应症拓展",
       "mna": "艾伯维收购Allergan强化免疫线",
       "src": "公司年报"
      },
      {
       "rank": 6,
       "target": "PD-L1",
       "area": "肿瘤免疫",
       "indications": "肺癌/膀胱癌/三阴乳腺癌等",
       "marketed": "阿替利珠单抗(罗氏)、度伐利尤单抗(阿斯利康)",
       "pipeline": "PD-L1 ADC、双抗、联合疗法",
       "mna": "罗氏/阿斯利康内部主导",
       "src": "公司年报"
      },
      {
       "rank": 7,
       "target": "HER2",
       "area": "肿瘤",
       "indications": "乳腺癌/胃癌",
       "marketed": "曲妥珠单抗(罗氏)、帕妥珠单抗、T-DM1； Enhertu(第一三共/阿斯利康)",
       "pipeline": "HER2低表达ADC、双抗、小分子抑制剂",
       "mna": "吉利德210亿收购Immunomedics(TROP2赛道参考)、第一三共/阿斯利康ADC合作",
       "src": "公司年报"
      },
      {
       "rank": 8,
       "target": "CD38",
       "area": "血液瘤",
       "indications": "多发性骨髓瘤",
       "marketed": "达雷妥尤单抗Darzalex(强生)143.5亿美元",
       "pipeline": "皮下制剂、CD38单抗联合、新一代",
       "mna": "强生内部主导；收购Actelion间接布局",
       "src": "公司年报"
      },
      {
       "rank": 9,
       "target": "Factor Xa(FXa)",
       "area": "心血管",
       "indications": "房颤/深静脉血栓",
       "marketed": "阿哌沙班Eliquis(BMS/辉瑞)144.4亿、利伐沙班(拜耳)",
       "pipeline": "FXIa抑制剂(下一代抗凝)、factor XI单抗",
       "mna": "BMS/辉瑞Eliquis联合推广；多家FXIa资产授权",
       "src": "公司年报"
      },
      {
       "rank": 10,
       "target": "SGLT2",
       "area": "代谢/心肾",
       "indications": "2型糖尿病/心衰/CKD",
       "marketed": "恩格列净Jardiance(礼来/勃林格)120亿、达格列净(阿斯利康)",
       "pipeline": "SGLT2+GLP-1复方、心肾适应症拓展",
       "mna": "勃林格/礼来合作；以生命周期管理为主",
       "src": "公司年报"
      },
      {
       "rank": 11,
       "target": "TROP2",
       "area": "肿瘤ADC",
       "indications": "乳腺癌/肺癌/胃癌/尿路上皮癌",
       "marketed": "戈沙妥珠单抗(吉利德)、Dato-DXd(第一三共)部分获批",
       "pipeline": "芦康沙妥珠单抗(科伦博泰,III期)、MK-2870、多款TROP2-ADC",
       "mna": "科伦博泰/默沙东多笔ADC授权(超百亿)；吉利德21亿收购Immunomedics",
       "src": "CSCO 2025、公司公告"
      },
      {
       "rank": 12,
       "target": "EGFR",
       "area": "肿瘤",
       "indications": "NSCLC/头颈癌",
       "marketed": "奥希替尼Tagrisso(阿斯利康)、吉非替尼、厄洛替尼",
       "pipeline": "EGFR-ADC、EGFR/LGR5双抗(petosemtamab)、三代/四代TKI",
       "mna": "Genmab 80亿收购Merus(EGFR/LGR5双抗)；石药EGFR-ADC授权",
       "src": "公司年报、药出海"
      },
      {
       "rank": 13,
       "target": "KRAS(G12C/G12D)",
       "area": "肿瘤",
       "indications": "NSCLC/结直肠癌/胰腺癌",
       "marketed": "索托拉西布(安进)、阿达格拉西布(BMS/Mirati)",
       "pipeline": "KRAS G12D抑制剂(Revolution Medicines)、分子胶、PROTAC",
       "mna": "安进收购Mirati；BMS收购 Mirati G12C资产",
       "src": "行业报道"
      },
      {
       "rank": 14,
       "target": "CDK4/6",
       "area": "肿瘤",
       "indications": "HR+/HER2-乳腺癌",
       "marketed": "哌柏西利(辉瑞)、阿贝西利(礼来)、瑞波西利(诺华)",
       "pipeline": "新一代CDK2/4/6抑制剂、口服SERD联合",
       "mna": "辉瑞Ibrance生命周期；以联合疗法拓展为主",
       "src": "公司年报"
      },
      {
       "rank": 15,
       "target": "BTK",
       "area": "自免/血液瘤",
       "indications": "CLL/多发性硬化/自免",
       "marketed": "伊布替尼(强生/艾伯维)、泽布替尼(百济)、阿可替尼(阿斯利康)",
       "pipeline": "可穿透血脑屏障BTK(自免MS)、BTK降解剂、CAR-T(OTX-201)",
       "mna": "BMS 15亿收购Orbital Therapeutics(CD19 in vivo CAR-T)；艾伯维收购Pharmacyclics",
       "src": "公司年报、行业报道"
      },
      {
       "rank": 16,
       "target": "CLDN18.2",
       "area": "肿瘤",
       "indications": "胃癌/胰腺癌",
       "marketed": "佐妥昔单抗(Vyloy,安斯泰来)获批",
       "pipeline": "CLDN18.2 ADC(信达IBI-343)、单抗、CAR-T",
       "mna": "信达生物CLDN18.2 ADC授权武田(114亿合作一部分)；科伦博泰授权",
       "src": "公司公告、CSCO"
      },
      {
       "rank": 17,
       "target": "B7-H3(CD276)",
       "area": "肿瘤ADC",
       "indications": "小细胞肺癌/前列腺癌/实体瘤",
       "marketed": "尚无上市药",
       "pipeline": "B7-H3 ADC(第一三共/MacroGenics/信达IBI-3001)、双抗",
       "mna": "信达B7-H3/EGFR双抗ADC授权武田(114亿合作)",
       "src": "精准药物TOP20、公司公告"
      },
      {
       "rank": 18,
       "target": "BCMA",
       "area": "血液瘤",
       "indications": "多发性骨髓瘤",
       "marketed": "basri? CAR-T(Abecma, BMS)、卡尔非单抗",
       "pipeline": "BCMA CAR-T、BCMA×CD3双抗、BCMA ADC",
       "mna": "强生/传奇CAR-T合作；多家BCMA资产授权",
       "src": "行业报道"
      },
      {
       "rank": 19,
       "target": "GPRC5D",
       "area": "血液瘤",
       "indications": "多发性骨髓瘤",
       "marketed": "Talquetamab(强生,BCMA耐药后)获批",
       "pipeline": "GPRC5D×CD3双抗(强生/罗氏/诺华)、CAR-T",
       "mna": "强生主导；新一代双抗在研",
       "src": "精准药物TOP20"
      },
      {
       "rank": 20,
       "target": "JAK",
       "area": "自免",
       "indications": "RA/银屑病关节炎/溃疡性结肠炎",
       "marketed": "乌帕替尼(艾伯维)、托法替布(辉瑞)",
       "pipeline": "JAK1选择性、TYK2(氘可来昔替尼)、ITK/JAK",
       "mna": "艾伯维/辉瑞内部主导",
       "src": "公司年报"
      },
      {
       "rank": 21,
       "target": "TL1A",
       "area": "自免",
       "indications": "溃疡性结肠炎/克罗恩病",
       "marketed": "尚无上市药",
       "pipeline": "TL1A抗体(Merck/Prometheus、Roche/Teva、辉瑞)",
       "mna": "默沙东108亿收购Prometheus；罗氏/Teva TL1A合作",
       "src": "精准药物TOP20、行业报道"
      },
      {
       "rank": 22,
       "target": "IL-17",
       "area": "自免",
       "indications": "银屑病/强直性脊柱炎",
       "marketed": "司库奇尤单抗Cosentyx(诺华)、依奇珠单抗(礼来)",
       "pipeline": "IL-17A/F双抗、口服IL-17",
       "mna": "诺华/礼来内部主导",
       "src": "公司年报"
      },
      {
       "rank": 23,
       "target": "TNF-α",
       "area": "自免",
       "indications": "RA/IBD/银屑病",
       "marketed": "阿达木单抗(修美乐2025降至45.4亿)、英夫利昔",
       "pipeline": "生物类似药、TL1A/IL-23替代",
       "mna": "艾伯维修美乐专利悬崖；生物类似药冲击",
       "src": "公司年报"
      },
      {
       "rank": 24,
       "target": "FcRn",
       "area": "自免",
       "indications": "重症肌无力/GBS/ITP",
       "marketed": "艾加莫德(Argenx)",
       "pipeline": "新一代FcRn(诺华/强生)、口服",
       "mna": "Argenx内部主导；多家授权",
       "src": "行业报道"
      },
      {
       "rank": 25,
       "target": "FGF21",
       "area": "代谢MASH",
       "indications": "MASH/2型糖尿病",
       "marketed": "尚无上市药",
       "pipeline": "efruxifermin(Akero,III期)、pegbelfermin(BMS)、89bio",
       "mna": "诺和诺德52亿收购Akero；罗氏约30亿收购89bio",
       "src": "精准药物TOP20、行业报道"
      },
      {
       "rank": 26,
       "target": "Amylin(胰淀素)受体",
       "area": "代谢",
       "indications": "肥胖/糖尿病",
       "marketed": "尚无上市复方",
       "pipeline": "CagriSema(诺和诺德,III期)、petrelintide(Zealand)",
       "mna": "诺和诺德/Zealand合作；减重协同明星靶点",
       "src": "精准药物TOP20"
      },
      {
       "rank": 27,
       "target": "Tau蛋白",
       "area": "神经",
       "indications": "阿尔茨海默病",
       "marketed": "尚无上市药",
       "pipeline": "抗Tau抗体(礼来/Biogen/Eisai/罗氏)、ASO",
       "mna": "多家早期合作；AD下一个主战场",
       "src": "精准药物TOP20"
      },
      {
       "rank": 28,
       "target": "α-突触核蛋白",
       "area": "神经",
       "indications": "帕金森病",
       "marketed": "尚无上市药",
       "pipeline": "抗体/ASO(Biogen/Prothena/Roche)、基因疗法",
       "mna": "Biogen/Prothena合作；疾病修饰探索",
       "src": "精准药物TOP20"
      },
      {
       "rank": 29,
       "target": "CFTR",
       "area": "罕见病",
       "indications": "囊性纤维化",
       "marketed": "Trikafta(Vertex)103.1亿美元、Kalydeco",
       "pipeline": "下一代CFTR调节剂、基因/mRNA疗法",
       "mna": "Vertex主导；Alnylam/Vertex siRNA合作",
       "src": "公司年报"
      },
      {
       "rank": 30,
       "target": "C5aR1",
       "area": "自免/罕见病",
       "indications": "化脓性汗腺炎/ANCA血管炎",
       "marketed": "尚无上市药",
       "pipeline": "C5aR1抑制剂、补体通路药物",
       "mna": "行业收购与授权活跃",
       "src": "精准药物TOP20"
      }
     ],
     "csv": true,
     "note": "来源：2025全球创新药热门靶点TOP20（精准药物）、各公司年报、公司公告、Nature Reviews Drug Discovery。销售额为公开年报口径；在研进度来自ClinicalTrials.gov与公司披露；并购/BD为公告潜在金额。"
    },
    {
     "type": "viewpoint",
     "tag": "靶点研判",
     "sub": "热度与拥挤度",
     "items": [
      {
       "tag": "代谢 trio",
       "html": "GLP-1R/GIPR/Amylin构成减重\"三驾马车\"，替尔泊肽365亿、CagriSema III期减重22.7%，赛道仍在扩容。"
      },
      {
       "tag": "ADC 靶点",
       "html": "TROP2/HER2/B7-H3/CLDN18.2为ADC主战场；科伦博泰TROP2、信达B7-H3-EGFR双抗ADC大额出海。"
      },
      {
       "tag": "双抗 IO",
       "html": "PD-1/VEGF（依沃西/SSGJ-707）与PD-1/IL-2（信达IBI-363）为IO2.0核心，BD金额屡创新高。"
      },
      {
       "tag": "神经新靶",
       "html": "Tau/α-syn受体等疾病修饰靶点为AD/PD下一个主战场，多为早期资产，失败风险高。"
      }
     ]
    }
   ]
  },
  {
   "id": "catalyst",
   "label": "催化剂矩阵",
   "hero": {
    "eyebrow": "CATALYST CALENDAR · BUY-SIDE",
    "title": "催化剂 <em>未来日程矩阵（正序）</em>",
    "lead": "全部33家核心公司未来催化剂，按日期正序。新增<b>期望涨跌幅</b>（概率×历史同类事件冲击），把\"日历\"升级为\"赔率表\"。研判值标注，仅供研究参考。",
    "kpis": [
     {
      "label": "催化剂事件",
      "num": 118,
      "unit": "条",
      "sub": "读出+里程碑+会议"
     },
     {
      "label": "核心33相关",
      "num": 98,
      "unit": "条",
      "sub": "重点公司"
     },
     {
      "label": "临床读出",
      "num": 59,
      "unit": "条",
      "sub": "含NCT登记"
     },
     {
      "label": "时间跨度",
      "raw": "<span class=\"u\">至2032</span>",
      "sub": "登记主要完成日"
     }
    ]
   },
   "blocks": [
    {
     "type": "prose",
     "title": "催化剂交易框架",
     "html": "<p><b>预期差驱动</b>：催化剂方向取决于<b>相对市场预期的偏离</b>，\"超预期/提前\"才是正向催化，\"符合预期\"往往平淡。</p><p><b>概率折现</b>：读出前管线价值按PoS折现；阳性→PoS上修→rNPV抬升，阴性→直接证伪。高关注度+低预期的读出赔率最优。</p><p><b>口径</b>：本表仅列出<b>当前(2026-12-12)之后</b>的未来事件并按日期正序；已发生事件已剔除。临床读出来自ClinicalTrials.gov真实登记（主要完成日），BD里程碑与会议为公开日程/研判并标注置信度。</p>"
    },
    {
     "type": "catalystMatrix",
     "id": "catMatrix",
     "title": "催化剂日历（正序 · 含期望涨跌赔率 · 可筛选）",
     "subtitle": "每条事件含：成功概率 × 历史同类冲击 = 期望涨跌幅(研判)。方向为 watch/up/down；概率基于日期确定度与事件类型经验映射，非精确预测。",
     "events": [
      {
       "date": "2026-12-30",
       "co": "荣昌生物",
       "asset": "维迪西妥单抗",
       "type": "临床读出",
       "detail": "Efficacy and Safety of Tislelizuma · NCT05837806",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2026-12-30",
       "co": "荣昌生物",
       "asset": "维迪西妥单抗",
       "type": "临床读出",
       "detail": "Efficacy and Safety of Disitamab V · NCT07093866",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2026-12-30",
       "co": "荣昌生物",
       "asset": "维迪西妥单抗",
       "type": "临床读出",
       "detail": "DV Combined With Toripalimab for R · NCT06354231",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2026-12-30",
       "co": "荣昌生物",
       "asset": "泰它西普",
       "type": "临床读出",
       "detail": "TELITACICEPT IN INFLAMMATORY MYOPA · NCT07355257",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2026-12-30",
       "co": "中国生物制药",
       "asset": "派安普利单抗",
       "type": "临床读出",
       "detail": "Penpulimab Combined With Chemother · NCT06081673",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2026-12-30",
       "co": "中国生物制药",
       "asset": "派安普利单抗",
       "type": "临床读出",
       "detail": "A Phase II Randomized Trial of Neo · NCT07086326",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2026-12-31",
       "co": "百济神州",
       "asset": "泽布替尼",
       "type": "临床读出",
       "detail": "B-cell Malignancies · NCT04170283",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2026-12-31",
       "co": "艾力斯",
       "asset": "伏美替尼",
       "type": "临床读出",
       "detail": "Advanced or Metastatic Non-small Cell Lung Cance",
       "direction": "positive",
       "conf": 90,
       "core": false,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 90,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2026-12-31",
       "co": "荣昌生物",
       "asset": "维迪西妥单抗",
       "type": "临床读出",
       "detail": "Perioperative Treatment of Hepatoi · NCT06992362",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2026-12-31",
       "co": "荣昌生物",
       "asset": "泰它西普",
       "type": "临床读出",
       "detail": "A Study of Telitacicept in Patient · NCT07249632",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2026-12-31",
       "co": "信达生物",
       "asset": "IBI-363",
       "type": "临床读出",
       "detail": "A Study to Evaluate the Efficacy a · NCT06797297",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2026-12-31",
       "co": "信达生物",
       "asset": "IBI-363",
       "type": "临床读出",
       "detail": "IBI363 as Neoadjuvant Therapy in R · NCT07402070",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2026-12-31",
       "co": "中国生物制药",
       "asset": "安罗替尼",
       "type": "临床读出",
       "detail": "A Phase II Study of Benmelstobart  · NCT07510594",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-01-01",
       "co": "迪哲医药",
       "asset": "戈利昔替尼",
       "type": "临床读出",
       "detail": "Lymphohistiocytosis · NCT07369739",
       "direction": "positive",
       "conf": 90,
       "core": false,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 90,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-01-01",
       "co": "科伦博泰生物",
       "asset": "芦康沙妥珠单抗",
       "type": "临床读出",
       "detail": "Sac-TMT Combined With Bevacizumab  · NCT07623577",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-01-06",
       "co": "荣昌生物",
       "asset": "泰它西普",
       "type": "临床读出",
       "detail": "Efficacy and Safety of Telitacicep · NCT06375005",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-01-13",
       "co": "行业",
       "asset": "JPM医疗健康大会",
       "type": "行业会议",
       "detail": "BD与并购密集窗口",
       "direction": "watch",
       "conf": 80,
       "core": false,
       "src": "JPM公开日程",
       "confLabel": 80,
       "prob": 0.85,
       "impactBase": 2.5,
       "expMove": 2.1,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-01-13",
       "co": "行业",
       "asset": "JPM 医疗健康大会 2027",
       "type": "行业会议",
       "detail": "BD与并购密集窗口",
       "direction": "watch",
       "conf": 80,
       "core": false,
       "src": "JPM公开日程",
       "confLabel": 80,
       "prob": 0.85,
       "impactBase": 2.5,
       "expMove": 2.1,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-01-30",
       "co": "百济神州",
       "asset": "替雷利珠单抗",
       "type": "临床读出",
       "detail": "Lung Cancer (NSCLC) · NCT06598527",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-01-31",
       "co": "中国生物制药",
       "asset": "安罗替尼",
       "type": "临床读出",
       "detail": "Benmelstobart in Combination With  · NCT07489300",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-03-01",
       "co": "荣昌生物",
       "asset": "泰它西普",
       "type": "临床读出",
       "detail": "A Study of Telitacicept for the Tr · NCT06456580",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-03-01",
       "co": "诺诚健华",
       "asset": "奥布替尼",
       "type": "临床读出",
       "detail": "Orelabrutinib in the Treatment of  · NCT07453368",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-03-01",
       "co": "行业",
       "asset": "ACR 风湿病年会 2027",
       "type": "行业会议",
       "detail": "自免管线数据读出",
       "direction": "watch",
       "conf": 50,
       "core": false,
       "src": "惯例日程",
       "confLabel": 50,
       "prob": 0.85,
       "impactBase": 2.5,
       "expMove": 2.1,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-03-31",
       "co": "亚盛医药",
       "asset": "奥雷巴替尼",
       "type": "临床读出",
       "detail": "GIST · NCT06640361",
       "direction": "watch",
       "conf": 90,
       "core": false,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 90,
       "prob": 0.5,
       "impactBase": 5.0,
       "expMove": 2.5,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-01",
       "co": "行业",
       "asset": "AACR 2027 癌症研究年会",
       "type": "行业会议",
       "detail": "早期肿瘤/ADC新靶点首发",
       "direction": "watch",
       "conf": 50,
       "core": false,
       "src": "惯例日程",
       "confLabel": 50,
       "prob": 0.85,
       "impactBase": 2.5,
       "expMove": 2.1,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-08",
       "co": "诺诚健华",
       "asset": "奥布替尼",
       "type": "临床读出",
       "detail": "High-Dose Dexamethasone Combined W · NCT07559331",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-15",
       "co": "科伦博泰生物",
       "asset": "芦康沙妥珠单抗",
       "type": "临床读出",
       "detail": "Sacituzumab Tirumotecan Plus Anlot · NCT07139470",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "百济神州",
       "asset": "索托克拉",
       "type": "临床读出",
       "detail": "A Phase 2 Trial Of The Combination · NCT07674810",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "药明康德",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 订单/产能与新客户拓展；地缘政策(COINS/BIOSECURE)扰动跟踪（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "迈瑞医疗",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 设备招标复苏与高值耗材集采续标；国产替代/出海进度（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "药明生物",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 订单/产能与新客户拓展；地缘政策(COINS/BIOSECURE)扰动跟踪（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "百利天恒",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 关键临床进展与对外授权(BD)窗口（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "云南白药",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 品牌OTC提价与渠道库存；独家品种放量（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "联影医疗",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 设备招标复苏与高值耗材集采续标；国产替代/出海进度（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "石药集团",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 关键临床进展与对外授权(BD)窗口（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "康龙化成",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 订单/产能与新客户拓展；地缘政策(COINS/BIOSECURE)扰动跟踪（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "科伦药业",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 关键临床进展与对外授权(BD)窗口（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "复星医药",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 关键临床进展与对外授权(BD)窗口（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "凯莱英",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 订单/产能与新客户拓展；地缘政策(COINS/BIOSECURE)扰动跟踪（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "上海医药",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 主业经营与结构优化；政策扰动跟踪（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "华东医药",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 关键临床进展与对外授权(BD)窗口（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "智飞生物",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 新品获批与渠道去库存；需求修复节奏（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "三生制药",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 关键临床进展与对外授权(BD)窗口（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "片仔癀",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 品牌OTC提价与渠道库存；独家品种放量（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "华润三九",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 品牌OTC提价与渠道库存；独家品种放量（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "爱尔眼科",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 主业经营与结构优化；政策扰动跟踪（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "新和成",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 主业经营与结构优化；政策扰动跟踪（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "海思科",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 关键临床进展与对外授权(BD)窗口（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "泰格医药",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 订单/产能与新客户拓展；地缘政策(COINS/BIOSECURE)扰动跟踪（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "晶泰控股",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 平台合作新签约与首付款到账；管线孵化进展（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "英矽智能",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 平台合作新签约与首付款到账；管线孵化进展（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-04-30",
       "co": "剂泰科技",
       "asset": "2026年报/2027中报业绩窗口",
       "type": "业绩/经营",
       "detail": "2026年报及2027中报披露 + 平台合作新签约与首付款到账；管线孵化进展（研判）",
       "direction": "watch",
       "conf": 70,
       "core": true,
       "src": "交易所定期报告披露窗口（惯例）+ 研判",
       "confLabel": 70,
       "prob": 0.75,
       "impactBase": 4.0,
       "expMove": 3.0,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-05-01",
       "co": "恒瑞医药",
       "asset": "卡瑞利珠单抗",
       "type": "临床读出",
       "detail": "Advanced Hepatocellular Carcinoma · NCT05738616",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-05-01",
       "co": "康方生物",
       "asset": "依沃西单抗",
       "type": "临床读出",
       "detail": "Non-Small Cell Lung Cancer · NCT06928389",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-05-01",
       "co": "行业",
       "asset": "ASCO 2027",
       "type": "行业会议",
       "detail": "III期临床数据核心发布窗口",
       "direction": "watch",
       "conf": 70,
       "core": false,
       "src": "ASCO公开日程",
       "confLabel": 70,
       "prob": 0.85,
       "impactBase": 2.5,
       "expMove": 2.1,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-05-01",
       "co": "中国生物制药",
       "asset": "派安普利单抗",
       "type": "临床读出",
       "detail": "Anlotinib Combined With Benmelstob · NCT06429397",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-05-01",
       "co": "行业",
       "asset": "ASCO 2027 临床肿瘤学会年会",
       "type": "行业会议",
       "detail": "III期临床数据核心发布窗口",
       "direction": "watch",
       "conf": 50,
       "core": false,
       "src": "ASCO公开日程",
       "confLabel": 50,
       "prob": 0.85,
       "impactBase": 2.5,
       "expMove": 2.1,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-05-12",
       "co": "荣昌生物",
       "asset": "RC148",
       "type": "临床读出",
       "detail": "Colorectal (Colon or Rectal) Cancer · NCT0746214",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-05-14",
       "co": "康方生物",
       "asset": "依沃西单抗",
       "type": "临床读出",
       "detail": "Pancreatic Cancer · NCT06953999",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-05-29",
       "co": "荣昌生物",
       "asset": "泰它西普",
       "type": "临床读出",
       "detail": "Telitacicept for PGNMID: A Single- · NCT07111338",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-05-31",
       "co": "百济神州",
       "asset": "索托克拉",
       "type": "临床读出",
       "detail": "Study of SA+X in the Treatment of  · NCT07548710",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-06-01",
       "co": "荣昌生物",
       "asset": "泰它西普",
       "type": "临床读出",
       "detail": "The Efficacy and Safety of Biologi · NCT07340463",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-06-01",
       "co": "科伦博泰生物",
       "asset": "芦康沙妥珠单抗",
       "type": "临床读出",
       "detail": "Sac-TMT Plus Bevacizumab as Second · NCT07244926",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-06-11",
       "co": "科伦博泰生物",
       "asset": "芦康沙妥珠单抗",
       "type": "临床读出",
       "detail": "A Study to Evaluate Investigationa · NCT05319730",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-06-20",
       "co": "科伦博泰生物",
       "asset": "芦康沙妥珠单抗",
       "type": "临床读出",
       "detail": "Sacituzumab Tirumotecan Plus Third · NCT07343479",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-06-21",
       "co": "诺诚健华",
       "asset": "奥布替尼",
       "type": "临床读出",
       "detail": "Combination of Orelabrutinib and O · NCT06513234",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-06-30",
       "co": "亚盛医药",
       "asset": "奥雷巴替尼",
       "type": "临床读出",
       "detail": "Chronic Myeloid Leukemia · NCT06423911",
       "direction": "watch",
       "conf": 90,
       "core": false,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 90,
       "prob": 0.5,
       "impactBase": 5.0,
       "expMove": 2.5,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-06-30",
       "co": "诺诚健华",
       "asset": "奥布替尼",
       "type": "临床读出",
       "detail": "Orelabrutinib Combined With Standa · NCT07680933",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-06-30",
       "co": "科伦博泰生物",
       "asset": "芦康沙妥珠单抗",
       "type": "临床读出",
       "detail": "Sacituzumab Tirumotecan in Combina · NCT07179783",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-07-01",
       "co": "中国生物制药",
       "asset": "派安普利单抗",
       "type": "临床读出",
       "detail": "JDB153 Combined With Penpulimab fo · NCT07075419",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-08-01",
       "co": "恒瑞医药",
       "asset": "阿得贝利单抗",
       "type": "临床读出",
       "detail": "Limited Stage Small Cell Lung Cancer · NCT054961",
       "direction": "positive",
       "conf": 90,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 90,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-08-01",
       "co": "百济神州",
       "asset": "索托克拉",
       "type": "临床读出",
       "detail": "Efficacy and Safety of Zanubrutini · NCT04271956",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-08-01",
       "co": "百济神州",
       "asset": "索托克拉",
       "type": "临床读出",
       "detail": "Sonrotoclax and BCMA Bispecific An · NCT07687004",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-08-31",
       "co": "百济神州",
       "asset": "索托克拉",
       "type": "临床读出",
       "detail": "Pirtobrutinib+Sonrotoclax（PS) Regi · NCT07744750",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-08-31",
       "co": "中国生物制药",
       "asset": "安罗替尼",
       "type": "临床读出",
       "detail": "A Study of Trifluridine/Tipiracil  · NCT07142421",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-09-01",
       "co": "行业",
       "asset": "ESMO/WCLC 2027",
       "type": "行业会议",
       "detail": "肿瘤后期数据密集发布",
       "direction": "watch",
       "conf": 70,
       "core": false,
       "src": "公开日程",
       "confLabel": 70,
       "prob": 0.85,
       "impactBase": 2.5,
       "expMove": 2.1,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-09-01",
       "co": "行业",
       "asset": "WCLC/ESMO 2027",
       "type": "行业会议",
       "detail": "肺癌/肿瘤后期数据密集发布",
       "direction": "watch",
       "conf": 50,
       "core": false,
       "src": "公开日程",
       "confLabel": 50,
       "prob": 0.85,
       "impactBase": 2.5,
       "expMove": 2.1,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-09-30",
       "co": "百济神州",
       "asset": "索托克拉",
       "type": "临床读出",
       "detail": "Pola-R-CHP Plus Sonrotoclax in Unt · NCT07638787",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-09-30",
       "co": "中国生物制药",
       "asset": "安罗替尼",
       "type": "临床读出",
       "detail": "A Study of Benmelstobart, Anlotini · NCT07538271",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-10-01",
       "co": "百济神州",
       "asset": "泽布替尼",
       "type": "临床读出",
       "detail": "Primary Membranous Nephropathy · NCT05707377",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-11-30",
       "co": "迪哲医药",
       "asset": "戈利昔替尼",
       "type": "临床读出",
       "detail": "Peripheral T-cell Lymphoma · NCT07234162",
       "direction": "positive",
       "conf": 90,
       "core": false,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 90,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-11-30",
       "co": "翰森制药",
       "asset": "HS-20093",
       "type": "临床读出",
       "detail": "A Study of HS-20093 vs Active Surv · NCT06526624",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-12-01",
       "co": "信达生物",
       "asset": "信迪利单抗",
       "type": "临床读出",
       "detail": "Locally Advanced Gastric Carcinoma · NCT05593458",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-12-01",
       "co": "中国生物制药",
       "asset": "派安普利单抗",
       "type": "临床读出",
       "detail": "Clinical Study Evaluating the Safe · NCT06821503",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-12-30",
       "co": "信达生物",
       "asset": "IBI-363",
       "type": "临床读出",
       "detail": "A Prospective, Single-Arm, Explora · NCT07289048",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-12-31",
       "co": "亚盛医药",
       "asset": "奥雷巴替尼",
       "type": "临床读出",
       "detail": "Ph+ ALL · NCT06051409",
       "direction": "watch",
       "conf": 90,
       "core": false,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 90,
       "prob": 0.5,
       "impactBase": 5.0,
       "expMove": 2.5,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-12-31",
       "co": "荣昌生物",
       "asset": "RC148",
       "type": "临床读出",
       "detail": "Non-Small Cell Lung Cancer · NCT07416474",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-12-31",
       "co": "信达生物",
       "asset": "信迪利单抗",
       "type": "临床读出",
       "detail": "Early Low Rectal Cancer · NCT07933679",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2027-12-31",
       "co": "信达生物",
       "asset": "IBI-363",
       "type": "临床读出",
       "detail": "Phase Ib/II Study to Evaluate the  · NCT07342725",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2028-03-30",
       "co": "翰森制药",
       "asset": "HS-20093",
       "type": "临床读出",
       "detail": "A Phase II Study of HS-20093 Injec · NCT07824882",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2028-04-01",
       "co": "康方生物",
       "asset": "依沃西单抗",
       "type": "临床读出",
       "detail": "Non-Small Cell Lung Cancer · NCT06767514",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2028-04-15",
       "co": "信达生物",
       "asset": "信迪利单抗",
       "type": "临床读出",
       "detail": "MSI-H · NCT05890742",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2028-05-31",
       "co": "康方生物",
       "asset": "依沃西单抗",
       "type": "临床读出",
       "detail": "Metastatic Colorectal Cancer (CRC) · NCT07228832",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2028-06-06",
       "co": "信达生物",
       "asset": "IBI-363",
       "type": "临床读出",
       "detail": "IBI363 (PD-1/IL-2α-bias) in Combin · NCT07408635",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2028-08-30",
       "co": "翰森制药",
       "asset": "HS-20093",
       "type": "临床读出",
       "detail": "A Pan-RAS Inhibitor in Combination · NCT07736612",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2028-08-31",
       "co": "百济神州",
       "asset": "泽布替尼",
       "type": "临床读出",
       "detail": "Mantle Cell Lymphoma · NCT06742996",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2028-09-30",
       "co": "百济神州",
       "asset": "泽布替尼",
       "type": "临床读出",
       "detail": "Chronic Lymphocytic Leukemia · NCT07321652",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2028-09-30",
       "co": "迪哲医药",
       "asset": "戈利昔替尼",
       "type": "临床读出",
       "detail": "Peripheral T Cell Lymphoma · NCT07414758",
       "direction": "positive",
       "conf": 90,
       "core": false,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 90,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2028-10-01",
       "co": "百济神州",
       "asset": "替雷利珠单抗",
       "type": "临床读出",
       "detail": "Head and Neck Squamous Cell Carcinomas · NCT0558",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2028-12-01",
       "co": "翰森制药",
       "asset": "HS-20093",
       "type": "临床读出",
       "detail": "A Study of SHR3680, HS-20093 and S · NCT07230106",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2028-12-31",
       "co": "翰森制药",
       "asset": "阿美替尼",
       "type": "临床读出",
       "detail": "Brain Metastases · NCT05768490",
       "direction": "positive",
       "conf": 90,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 90,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2028-12-31",
       "co": "翰森制药",
       "asset": "HS-20093",
       "type": "临床读出",
       "detail": "A Phase III Study of HS-20093 Inje · NCT07464327",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.7,
       "impactBase": 14.0,
       "expMove": 9.8,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2029-01-12",
       "co": "科伦博泰生物",
       "asset": "芦康沙妥珠单抗",
       "type": "临床读出",
       "detail": "Non-small Cell Lung Cancer · NCT06422143",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2029-03-01",
       "co": "艾力斯",
       "asset": "伏美替尼",
       "type": "临床读出",
       "detail": "NSCLC Patients With Brain Metastasis · NCT069706",
       "direction": "positive",
       "conf": 90,
       "core": false,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 90,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2029-06-01",
       "co": "恒瑞医药",
       "asset": "阿得贝利单抗",
       "type": "临床读出",
       "detail": "Extensive Stage Lung Small Cell Carcinoma · NCT0",
       "direction": "positive",
       "conf": 90,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 90,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2029-09-01",
       "co": "迪哲医药",
       "asset": "舒沃替尼",
       "type": "临床读出",
       "detail": "Non-Small Cell Lung Cancer · NCT07182682",
       "direction": "watch",
       "conf": 90,
       "core": false,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 90,
       "prob": 0.5,
       "impactBase": 5.0,
       "expMove": 2.5,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2029-12-01",
       "co": "亚盛医药",
       "asset": "奥雷巴替尼",
       "type": "临床读出",
       "detail": "Acute Lymphoblastic Leukemia (ALL) Philadelphia ",
       "direction": "watch",
       "conf": 90,
       "core": false,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 90,
       "prob": 0.5,
       "impactBase": 5.0,
       "expMove": 2.5,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2030-03-30",
       "co": "科伦博泰生物",
       "asset": "芦康沙妥珠单抗",
       "type": "临床读出",
       "detail": "Adjuvant Drug Therapy · NCT07628504",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2030-04-30",
       "co": "荣昌生物",
       "asset": "RC148",
       "type": "临床读出",
       "detail": "Advanced Gastric or Gastroesophageal Junction Ad",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2030-12-01",
       "co": "百济神州",
       "asset": "替雷利珠单抗",
       "type": "临床读出",
       "detail": "Advanced or Metastatic Non-small Cell Lung Cance",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2030-12-31",
       "co": "翰森制药",
       "asset": "HS-20093",
       "type": "临床读出",
       "detail": "A Study of HS-20093 in Patients Wi · NCT07621601",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov API v2（2026-12-12检索）",
       "confLabel": 85,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2031-04-01",
       "co": "荣昌生物",
       "asset": "RC148",
       "type": "临床读出",
       "detail": "Previously Untreated Locally Advanced (IIIB/IIIC",
       "direction": "positive",
       "conf": 85,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 85,
       "prob": 0.7,
       "impactBase": 14.0,
       "expMove": 9.8,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2031-11-17",
       "co": "科伦博泰生物",
       "asset": "芦康沙妥珠单抗",
       "type": "临床读出",
       "detail": "Bladder Cancer · NCT07829783",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2032-04-29",
       "co": "康诺亚",
       "asset": "CM310",
       "type": "临床读出",
       "detail": "Chronic Obstructive Pulmonary Disease · NCT06547",
       "direction": "positive",
       "conf": 90,
       "core": false,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 90,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2032-05-01",
       "co": "康诺亚",
       "asset": "CM310",
       "type": "临床读出",
       "detail": "Moderate to Severe Asthma · NCT05761028",
       "direction": "positive",
       "conf": 90,
       "core": false,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 90,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2032-11-01",
       "co": "翰森制药",
       "asset": "阿美替尼",
       "type": "临床读出",
       "detail": "Non-small Cell Lung Cancer · NCT07183189",
       "direction": "positive",
       "conf": 90,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 90,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      },
      {
       "date": "2032-12-31",
       "co": "中国生物制药",
       "asset": "安罗替尼",
       "type": "临床读出",
       "detail": "Nasopharyngeal Carcinoma · NCT07540390",
       "direction": "positive",
       "conf": 100,
       "core": true,
       "src": "ClinicalTrials.gov/公司公告",
       "confLabel": 100,
       "prob": 0.6,
       "impactBase": 11.0,
       "expMove": 6.6,
       "oddsNote": "概率=读出成功/超预期主观概率；冲击=同类事件历史股价反应区间；期望=概率×冲击。研判值，非承诺。"
      }
     ],
     "note": "概率与冲击按 <b>资产核心度×临床阶段×事件类型</b> 差异化分层（核心III期读出 prob≈0.70/impact≈14%，早期≈0.50/5%；业绩≈0.75/4%；会议≈0.85/2.5%），方向 positive=偏正向、watch=结果待定。已剔除 1 条药物-公司错配条目。日期为 ClinicalTrials.gov 主要完成日或公告/会议日，研判字段非投资建议。"
    }
   ]
  },
  {
   "id": "backtest",
   "label": "催化剂回测",
   "hero": {
    "eyebrow": "VALIDATION · EVENT OUTCOMES",
    "title": "催化剂 <em>兑现回测</em>",
    "lead": "把「已发生」的事件回填，检验研究框架的事前判断是否落地：审批/BD 为已确认事实，催化剂日历为前瞻研判。用于校准而非预测。",
    "kpis": [
     {
      "label": "审批事件(近一年)",
      "num": 27,
      "unit": "条",
      "sub": "FDA+NMPA 已发生"
     },
     {
      "label": "其中FDA批准",
      "num": 13,
      "unit": "条",
      "sub": "已确认落地"
     },
     {
      "label": "NMPA批准",
      "num": 7,
      "unit": "条",
      "sub": "已确认落地"
     },
     {
      "label": "中国BD交易",
      "num": 22,
      "unit": "笔",
      "sub": "含首付20笔"
     }
    ]
   },
   "blocks": [
    {
     "type": "prose",
     "title": "回测方法论",
     "html": "<p><b>目的</b>：催化剂日历给的是「事前概率×冲击」，回测看的是「事后是否兑现」——两者对照才能校准研判偏差。</p><p><b>样本</b>：①已发生的监管审批（FDA/NMPA 批准或拒绝）为硬事实；②已公告的中国 BD 交易（首付款为已落地现金）。前瞻性的临床读出尚未发生，不纳入回测命中率，避免「未来函数」。</p><p><b>口径</b>：本页统计事件的事后兑现状态；概率/赔率仍为研判值。回测不构成投资建议。</p>"
    },
    {
     "type": "table",
     "title": "监管审批兑现清单（近一年 · 已发生）",
     "subtitle": "批准=正向兑现；CRL/拒绝=负向证伪；core=核心33家相关",
     "columns": [
      {
       "key": "date",
       "label": "日期",
       "align": "left"
      },
      {
       "key": "market",
       "label": "市场",
       "align": "left"
      },
      {
       "key": "decision",
       "label": "结果",
       "align": "left"
      },
      {
       "key": "product",
       "label": "品种",
       "align": "left"
      },
      {
       "key": "co",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "indication",
       "label": "适应症",
       "align": "left",
       "wrap": true
      },
      {
       "key": "core",
       "label": "核心相关",
       "align": "left"
      }
     ],
     "rows": [
      {
       "date": "2026-12-10",
       "market": "FDA",
       "decision": "批准",
       "product": "Talvey(talquetamab-tgvs)+Dara",
       "co": "强生(J&J)",
       "indication": "复发/难治多发性骨髓瘤",
       "core": "—"
      },
      {
       "date": "2026-12-10",
       "market": "NMPA",
       "decision": "批准",
       "product": "欧捷能(奥吡卡朋胶囊,ONGENTYS)",
       "co": "复星医药",
       "indication": "成人帕金森病及剂末现象(第三代COMT抑制剂)",
       "core": "是"
      },
      {
       "date": "2026-12-10",
       "market": "FDA",
       "decision": "批准",
       "product": "Tecvayli(teclistamab)",
       "co": "强生(J&J)",
       "indication": "复发/难治多发性骨髓瘤",
       "core": "—"
      },
      {
       "date": "2026-12-07",
       "market": "NMPA",
       "decision": "批准",
       "product": "依苏帕格鲁肽α(怡诺轻)双周制剂",
       "co": "银诺医药",
       "indication": "2型糖尿病，全球首个GLP-1双周制剂",
       "core": "—"
      },
      {
       "date": "2026-12-04",
       "market": "NMPA",
       "decision": "批准",
       "product": "PARP抑制剂新适应症",
       "co": "恒瑞医药",
       "indication": "卵巢癌维持治疗",
       "core": "是"
      },
      {
       "date": "2026-11-30",
       "market": "NMPA",
       "decision": "批准",
       "product": "zurletrectinib(ICP-723)",
       "co": "诺诚健华",
       "indication": "2-12岁NTRK融合实体瘤（下一代TRK抑制剂）",
       "core": "是"
      },
      {
       "date": "2026-11-25",
       "market": "FDA",
       "decision": "批准",
       "product": "Ekitna(bezuclastinib)+sunitinib",
       "co": "Cogent Biosciences",
       "indication": "既往伊马替尼治疗的晚期GIST",
       "core": "—"
      },
      {
       "date": "2026-11-24",
       "market": "FDA",
       "decision": "批准",
       "product": "Ekitna(bezuclastinib)",
       "co": "Cogent",
       "indication": "晚期GIST",
       "core": "—"
      },
      {
       "date": "2026-11-23",
       "market": "FDA",
       "decision": "批准",
       "product": "吉雷司群(口服SERD)",
       "co": "—",
       "indication": "乳腺癌（早期/辅助）",
       "core": "—"
      },
      {
       "date": "2026-11-19",
       "market": "FDA",
       "decision": "批准",
       "product": "Livsayis(cemdisiran)",
       "co": "Regeneron",
       "indication": "AChR抗体阳性全身性重症肌无力(gMG)",
       "core": "—"
      },
      {
       "date": "2026-11-17",
       "market": "FDA",
       "decision": "加速批准",
       "product": "Nelkarmi(neladalkib)",
       "co": "Nuvalent",
       "indication": "ALK+ NSCLC",
       "core": "—"
      },
      {
       "date": "2026-11-16",
       "market": "FDA",
       "decision": "批准",
       "product": "Imfinzi(durvalumab)+Padcev",
       "co": "阿斯利康",
       "indication": "不适顺铂/拒绝顺铂的肌层浸润性膀胱癌(MIBC)",
       "core": "—"
      },
      {
       "date": "2026-11-16",
       "market": "FDA",
       "decision": "拒绝",
       "product": "依沃西单抗(ivonescimab) BLA",
       "co": "Summit/康方生物",
       "indication": "局部晚期/转移性NSCLC",
       "core": "是"
      },
      {
       "date": "2026-11-13",
       "market": "FDA",
       "decision": "批准",
       "product": "度伐利尤单抗+维恩妥尤单抗",
       "co": "阿斯利康",
       "indication": "肌层浸润性膀胱癌围手术期（VOLGA III期）",
       "core": "—"
      },
      {
       "date": "2026-11-10",
       "market": "FDA",
       "decision": "批准",
       "product": "PIMJETMI(pimicotinib/匹米替尼)",
       "co": "和誉医药/默克",
       "indication": "症状性腱鞘巨细胞瘤(TGCT)，中国原研",
       "core": "—"
      },
      {
       "date": "2026-11-10",
       "market": "FDA",
       "decision": "批准",
       "product": "Pimjetmi(pimicotinib)",
       "co": "默克/EMD Serono",
       "indication": "腱鞘巨细胞瘤(TGCT)",
       "core": "—"
      },
      {
       "date": "2026-11-05",
       "market": "FDA",
       "decision": "加速批准",
       "product": "Rybrevant Faspro(埃万妥单抗皮下)",
       "co": "强生(J&J)",
       "indication": "复发/转移性头颈鳞癌二线(EGFR/MET双抗)",
       "core": "—"
      },
      {
       "date": "2026-11-05",
       "market": "FDA",
       "decision": "加速批准",
       "product": "Rybrevant Faspro(amivantamab)",
       "co": "强生(J&J)",
       "indication": "复发/转移头颈鳞癌",
       "core": "—"
      },
      {
       "date": "2026-11-03",
       "market": "FDA",
       "decision": "IND批准",
       "product": "DAT-6618(PPARγ反向激动剂)",
       "co": "丹擎药业",
       "indication": "肿瘤(临床试验)",
       "core": "—"
      },
      {
       "date": "2026-11-02",
       "market": "NMPA",
       "decision": "突破性疗法",
       "product": "多个国产创新药",
       "co": "—",
       "indication": "CDE公示（11月）",
       "core": "—"
      },
      {
       "date": "2026-10-28",
       "market": "NMPA",
       "decision": "批准",
       "product": "恒瑞创新药（Q3获批）",
       "co": "恒瑞医药",
       "indication": "创新药收入占比升至64.59%",
       "core": "是"
      },
      {
       "date": "2026-09-30",
       "market": "FDA",
       "decision": "批准",
       "product": "多个创新药",
       "co": "—",
       "indication": "FDA 9月批准（肿瘤为主）",
       "core": "—"
      },
      {
       "date": "2026-09-14",
       "market": "NMPA",
       "decision": "批准",
       "product": "2026年59个创新药(累计)",
       "co": "行业",
       "indication": "多领域",
       "core": "—"
      },
      {
       "date": "2026-01-01",
       "market": "NMPA",
       "decision": "批准",
       "product": "2026版医保目录执行",
       "co": "—",
       "indication": "新增药品准入放量起点",
       "core": "—"
      },
      {
       "date": "2026-01",
       "market": "FDA",
       "decision": "批准",
       "product": "百悦泽(泽布替尼)新适应症",
       "co": "百济神州",
       "indication": "套细胞淋巴瘤等",
       "core": "是"
      },
      {
       "date": "2025-12",
       "market": "FDA",
       "decision": "批准",
       "product": "百悦泽(泽布替尼)",
       "co": "百济神州",
       "indication": "CLL/SLL一线",
       "core": "是"
      },
      {
       "date": "2025-12",
       "market": "NMPA",
       "decision": "纳入医保",
       "product": "利沙托克拉(Bcl-2)",
       "co": "亚盛医药",
       "indication": "CLL/SLL",
       "core": "—"
      }
     ],
     "note": "来源：FDA/NMPA 官方公告（见各行来源链接）。decision=批准为正向兑现，拒绝/CRL 为负向证伪。",
     "csv": true
    },
    {
     "type": "table",
     "title": "中国BD交易兑现清单（首付款已落地）",
     "subtitle": "首付款为已确认现金流；里程碑/总包为或有对价",
     "columns": [
      {
       "key": "date",
       "label": "日期",
       "align": "left"
      },
      {
       "key": "co",
       "label": "授权方",
       "align": "left"
      },
      {
       "key": "partner",
       "label": "受让方",
       "align": "left"
      },
      {
       "key": "asset",
       "label": "品种",
       "align": "left",
       "wrap": true
      },
      {
       "key": "upfront",
       "label": "首付款(亿$)",
       "digits": 2
      },
      {
       "key": "total",
       "label": "总包(亿$)",
       "digits": 1
      },
      {
       "key": "status",
       "label": "兑现状态",
       "align": "left"
      }
     ],
     "rows": [
      {
       "date": "2026-09-29",
       "co": "恒瑞医药",
       "partner": "诺和诺德",
       "asset": "HRS-1596(GLP-1/GIP口服双激动剂)",
       "upfront": 3.0,
       "total": 26.0,
       "status": "首付已到账"
      },
      {
       "date": "2026-07-14",
       "co": "翰森制药",
       "partner": "Avere Therapeutics",
       "asset": "HS-20118(口服环肽IL-23受体拮抗剂)全球独家许可",
       "upfront": 1.2,
       "total": 23.0,
       "status": "首付已到账"
      },
      {
       "date": "2026-07",
       "co": "石药集团",
       "partner": "阿斯利康",
       "asset": "siRNA药物发现平台(肾脏疾病靶点)",
       "upfront": 0.3,
       "total": 17.7,
       "status": "首付已到账"
      },
      {
       "date": "2026-05-12",
       "co": "恒瑞医药",
       "partner": "百时美施贵宝(BMS)",
       "asset": "13款早期项目(4肿瘤血液+4免疫+5共研)",
       "upfront": 6.0,
       "total": 152.0,
       "status": "首付已到账"
      },
      {
       "date": "2026-05",
       "co": "信达生物",
       "partner": "辉瑞",
       "asset": "12项肿瘤药物研发",
       "upfront": 6.5,
       "total": 105.0,
       "status": "首付已到账"
      },
      {
       "date": "2026-03-29",
       "co": "英矽智能",
       "partner": "礼来(Lilly)",
       "asset": "临床前口服GLP-1管线(具同类最佳潜力)",
       "upfront": 1.15,
       "total": 27.5,
       "status": "首付已到账"
      },
      {
       "date": "2026-02",
       "co": "信达生物",
       "partner": "礼来",
       "asset": "肿瘤/免疫早期全球联合研发(全新分子)",
       "upfront": null,
       "total": 88.5,
       "status": "待披露"
      },
      {
       "date": "2026-01-30",
       "co": "石药集团",
       "partner": "阿斯利康",
       "asset": "长效多肽平台(SYH2082 GLP-1/GIPR双激动剂等8项目)",
       "upfront": 12.0,
       "total": 185.0,
       "status": "首付已到账"
      },
      {
       "date": "2026-01-12",
       "co": "荣昌生物",
       "partner": "艾伯维(AbbVie)",
       "asset": "RC148(PD-1/VEGF双特异性抗体)",
       "upfront": 6.5,
       "total": 56.0,
       "status": "首付已到账"
      },
      {
       "date": "2026-01-05",
       "co": "英矽智能",
       "partner": "施维雅(Servier)",
       "asset": "Pharma.AI平台多靶点候选药物发现与开发",
       "upfront": 0.32,
       "total": 8.88,
       "status": "首付已到账"
      },
      {
       "date": "2026",
       "co": "舶望制药",
       "partner": "诺华",
       "asset": "小核酸(siRNA)药物(两轮合作)",
       "upfront": 3.45,
       "total": null,
       "status": "首付已到账"
      },
      {
       "date": "2025-10-08",
       "co": "诺诚健华",
       "partner": "Zenas BioPharma",
       "asset": "奥布替尼(orelabrutinib,BTK抑制剂)自免领域海外权益",
       "upfront": 1.0,
       "total": 20.0,
       "status": "首付已到账"
      },
      {
       "date": "2025-10",
       "co": "翰森制药",
       "partner": "罗氏(Roche)",
       "asset": "HS-20110(CDH17 ADC)全球独占许可(不含中国内地及港澳台)",
       "upfront": 0.8,
       "total": 15.3,
       "status": "首付已到账"
      },
      {
       "date": "2025-09",
       "co": "剂泰科技",
       "partner": "浙江引安医药",
       "asset": "MTS-004(AI赋能PBA假性延髓情绪失控制剂)",
       "upfront": 0.14,
       "total": 2.75,
       "status": "首付已到账"
      },
      {
       "date": "2025-08-05",
       "co": "晶泰控股",
       "partner": "DoveTree Medicines",
       "asset": "AI+机器人药物发现平台多项目管线合作",
       "upfront": 0.51,
       "total": 59.9,
       "status": "首付已到账"
      },
      {
       "date": "2025-07",
       "co": "恒瑞医药",
       "partner": "GSK",
       "asset": "HRS-9821(PDE3/4抑制剂)+11早期项目",
       "upfront": 5.0,
       "total": 125.0,
       "status": "首付已到账"
      },
      {
       "date": "2025-05-20",
       "co": "三生制药/三生国健",
       "partner": "辉瑞",
       "asset": "SSGJ-707(PD-1/VEGF双抗)",
       "upfront": 12.5,
       "total": 60.5,
       "status": "首付已到账"
      },
      {
       "date": "2025",
       "co": "信达生物",
       "partner": "武田制药",
       "asset": "战略合作(Co-Co模式)",
       "upfront": null,
       "total": 114.0,
       "status": "待披露"
      },
      {
       "date": "2023-12-11",
       "co": "百利天恒/SystImmune",
       "partner": "百时美施贵宝(BMS)",
       "asset": "BL-B01D1(EGFR×HER3双抗ADC)",
       "upfront": 8.0,
       "total": 84.0,
       "status": "首付已到账"
      },
      {
       "date": "2022-2025",
       "co": "科伦博泰",
       "partner": "默沙东",
       "asset": "sac-TMT(SKB264,TROP2 ADC)等多项ADC",
       "upfront": 1.75,
       "total": 100.0,
       "status": "首付已到账"
      },
      {
       "date": "2022-12-06",
       "co": "康方生物",
       "partner": "Summit Therapeutics",
       "asset": "依沃西AK112(PD-1/VEGF双抗)",
       "upfront": 5.0,
       "total": 50.0,
       "status": "首付已到账"
      },
      {
       "date": "2021-01",
       "co": "百济神州",
       "partner": "诺华(Novartis)",
       "asset": "替雷利珠单抗(PD-1)海外开发/商业化",
       "upfront": 6.5,
       "total": 22.0,
       "status": "首付已到账"
      }
     ],
     "note": "首付款为已落地现金（正向兑现）；里程碑与总包取决于后续研发/销售，为或有事项。来源见 BD 授权页各行链接。",
     "csv": true
    }
   ]
  }
 ]
};
