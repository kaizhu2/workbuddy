/* 医药板块研究 · 真实数据文件
 * 所有数值来自公开/免费来源并标注数据日期；付费数据已用免费源替代。
 * 生成日期：2026-12-12
 */
window.SECTOR_DATA = {
 "meta": {
  "name": "医药板块研究",
  "en": "Pharma & Healthcare Sector Research",
  "desc": "面向多空对冲研究员的医药行业研究终端：真实财报、行情、临床登记、审批、出海BD与政策，付费数据全部以免费源替代。",
  "asof": "行情 2026-12-11 · 财报 2026Q3/2026H1 · 事件 2026-12-12",
  "updated": "2026-12-12",
  "footerIntro": "医药研究子终端。所有数值均来自可核验的公开/免费来源并标注数据日期；不接入Wind、医药魔方、米内、PDB等付费库，以官方与公开接口替代。",
  "sources": [
   {
    "name": "腾讯财经行情API",
    "url": "https://qt.gtimg.cn/",
    "note": "价格/PE/PB/市值，免费公开接口"
   },
   {
    "name": "东方财富F10财务分析",
    "url": "https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/Index?type=web&code=SH600276",
    "note": "营收/毛利率/净利，免费网页"
   },
   {
    "name": "ClinicalTrials.gov API",
    "url": "https://clinicaltrials.gov/api/v2/studies",
    "note": "临床登记与阶段，官方开放API"
   },
   {
    "name": "国家药监局NMPA",
    "url": "https://www.nmpa.gov.cn/yaopin/ypjgdt/index.html",
    "note": "创新药获批事实源"
   },
   {
    "name": "国家医保局/中国政府网",
    "url": "https://www.nhsa.gov.cn/",
    "note": "医保目录与集采政策"
   }
  ],
  "updateNote": "付费源替代：医药魔方/Insight→ClinicalTrials.gov+NMPA+公告；米内/PDB→公司财报产品收入；Wind一致预期→不展示未核验值，改用行情PE/PB与财报。事件日历为最高频刷新对象。",
  "colorNote": "涨=红、跌=绿（A股习惯）；「近一年涨跌」为前复权区间收益，非当日涨跌。",
  "disclaimer": "数值均为公开来源整理，仅供研究方法演示，不构成投资建议；付费数据库口径未使用。",
  "truthNote": "数据真实性：字段口径真实、数值全部取自免费公开源并标注日期；无示例占位值。未来事件标注置信度。"
 },
 "tabs": [
  {
   "id": "overview",
   "label": "板块总览",
   "hero": {
    "eyebrow": "PHARMA · SECTOR OVERVIEW",
    "title": "医药：<em>管线、出海与政策的三因素定价</em>",
    "lead": "以<b>研发管线 × 出海BD × 政策集采</b>为框架。所有数字来自免费公开源：行情来自腾讯财经、财报来自交易所披露、临床来自ClinicalTrials.gov、审批来自NMPA、政策来自医保局。",
    "kpis": [
     {
      "label": "2025创新药获批",
      "num": 76,
      "unit": "个",
      "sub": "国家药监局，创历史新高"
     },
     {
      "label": "2025 License-out总额",
      "raw": ">1300 <span class=\"u\">亿美元</span>",
      "sub": "中国政府网/人民日报"
     },
     {
      "label": "2026H1 License-out",
      "raw": "81 <span class=\"u\">笔 / 约1100亿美元</span>",
      "sub": "科技部，创历史新高"
     },
     {
      "label": "12家样本近一年涨跌中位",
      "pct": -0.9,
      "digits": 1,
      "sub": "腾讯财经前复权，等权中位"
     }
    ]
   },
   "blocks": [
    {
     "type": "prose",
     "title": "数据真实性声明",
     "html": "<p><b>字段/口径/数据源真实</b>：本页所有数值均来自可核验免费源并标注数据日期；无占位示例值。付费源（Wind/医药魔方/米内/PDB/Insight）未使用，已按可行性报告要求以免费源替代。</p><p><b>口径说明</b>：A股财务为2026Q3累计、港股为2026H1；行情为2026-12-11收盘，涨跌为近一年前复权区间收益；市值A股为人民币亿元、港股为港元亿元，不跨币种加总。</p>"
    },
    {
     "type": "viewpoint",
     "tag": "核心观点",
     "sub": "管线 × 出海 × 政策",
     "items": [
      {
       "tag": "出海",
       "html": "2025年中国创新药对外授权总额<b>超1300亿美元、超150笔</b>；2026H1达81笔、约1100亿美元（科技部）。头部交易首付款以公司公告为准。"
      },
      {
       "tag": "审批",
       "html": "2025年批准1类创新药<b>76个</b>（2024年48个），2026上半年批准38个、其中11个新靶点/新机制均为国产（国家药监局/新华社）。"
      },
      {
       "tag": "政策",
       "html": "2026版医保目录2026-11-14公布、<b>2027-01-01执行</b>；第十一批集采55种药品2025-10-27开标，前10批累计覆盖435种。"
      },
      {
       "tag": "风险",
       "html": "临床登记显示热点靶点高度拥挤（如替雷利珠单抗863项研究），<b>同靶点竞争与临床失败</b>是管线估值主要证伪点。"
      }
     ]
    },
    {
     "type": "table",
     "title": "子板块真实读数",
     "subtitle": "按子板块取样本中位数；替代原示例涨跌幅",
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
       "label": "近一年涨跌",
       "unit": "%",
       "type": "pct",
       "digits": 1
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
       "sub": "CXO",
       "n": 2,
       "chg": 53.1,
       "yoy": 28.5,
       "gm": 50.2,
       "pe": 25.6
      },
      {
       "sub": "中药",
       "n": 1,
       "chg": 8.9,
       "yoy": 5.2,
       "gm": 29.1,
       "pe": 19.8
      },
      {
       "sub": "器械",
       "n": 2,
       "chg": -7.0,
       "yoy": 12.1,
       "gm": 53.6,
       "pe": 42.2
      },
      {
       "sub": "创新药",
       "n": 6,
       "chg": -8.0,
       "yoy": 27.4,
       "gm": 84.0,
       "pe": 39.9
      },
      {
       "sub": "疫苗",
       "n": 1,
       "chg": -33.2,
       "yoy": -14.5,
       "gm": 24.6,
       "pe": -2.3
      }
     ],
     "note": "来源：腾讯财经行情 qt.gtimg.cn，收盘2026-12-11；市值单位A股=人民币亿元、港股=港元亿元；东方财富F10/新浪财经财报，经akshare免费接口提取；A股2026Q3、港股2026H1。景气判断请以自身研究为准。"
    },
    {
     "type": "chart",
     "id": "subchg",
     "title": "子板块近一年涨跌中位数",
     "subtitle": "红涨绿跌，腾讯财经前复权",
     "height": 320,
     "x": [
      "CXO",
      "中药",
      "器械",
      "创新药",
      "疫苗"
     ],
     "series": [
      {
       "name": "近一年涨跌",
       "type": "bar",
       "data": [
        53.1,
        8.9,
        -7.0,
        -8.0,
        -33.2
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
       "近一年涨跌%"
      ],
      [
       "CXO",
       53.1
      ],
      [
       "中药",
       8.9
      ],
      [
       "器械",
       -7.0
      ],
      [
       "创新药",
       -8.0
      ],
      [
       "疫苗",
       -33.2
      ]
     ],
     "note": "来源：腾讯财经行情 qt.gtimg.cn，收盘2026-12-11；市值单位A股=人民币亿元、港股=港元亿元"
    }
   ]
  },
  {
   "id": "companies",
   "label": "核心公司",
   "hero": {
    "eyebrow": "COMPANY SNAPSHOT",
    "title": "核心公司 <em>财务与行情全景</em>",
    "lead": "12家A/H龙头统一口径对比：<b>营收增速、毛利率、净利率、估值与近一年收益</b>。点击表头排序。"
   },
   "blocks": [
    {
     "type": "table",
     "title": "核心公司财务与估值（真实数据）",
     "subtitle": "A股=2026Q3累计/人民币；港股=2026H1/人民币；市值按标注币种",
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
       "key": "sub",
       "label": "子板块",
       "align": "left"
      },
      {
       "key": "rev",
       "label": "营收",
       "unit": "亿",
       "digits": 1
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
       "key": "nm",
       "label": "净利率",
       "unit": "%",
       "digits": 1
      },
      {
       "key": "np",
       "label": "归母净利",
       "unit": "亿",
       "digits": 1
      },
      {
       "key": "chg",
       "label": "近一年",
       "unit": "%",
       "type": "pct",
       "digits": 1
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
      }
     ],
     "rows": [
      {
       "rank": 1,
       "name": "恒瑞医药",
       "code": "600276.SH",
       "sub": "创新药",
       "rev": 244.1,
       "yoy": 5.3,
       "gm": 86.8,
       "nm": 28.4,
       "np": 69.2,
       "chg": -21.2,
       "pe": 36.35,
       "pb": 4.83,
       "mcap": 3229.0,
       "ccy": "CNY"
      },
      {
       "rank": 2,
       "name": "百济神州",
       "code": "688235.SH",
       "sub": "创新药",
       "rev": 349.9,
       "yoy": 26.8,
       "gm": 89.6,
       "nm": 17.3,
       "np": 60.6,
       "chg": 1.39,
       "pe": 70.62,
       "pb": 11.41,
       "mcap": 4503.47,
       "ccy": "CNY"
      },
      {
       "rank": 3,
       "name": "药明康德",
       "code": "603259.SH",
       "sub": "CXO",
       "rev": 455.4,
       "yoy": 38.6,
       "gm": 54.2,
       "nm": 42.8,
       "np": 194.0,
       "chg": 64.19,
       "pe": 16.98,
       "pb": 4.64,
       "mcap": 4495.3,
       "ccy": "CNY"
      },
      {
       "rank": 4,
       "name": "迈瑞医疗",
       "code": "300760.SZ",
       "sub": "器械",
       "rev": 271.0,
       "yoy": 4.9,
       "gm": 61.0,
       "nm": 27.9,
       "np": 71.8,
       "chg": -5.24,
       "pe": 29.25,
       "pb": 5.72,
       "mcap": 2267.16,
       "ccy": "CNY"
      },
      {
       "rank": 5,
       "name": "联影医疗",
       "code": "688271.SH",
       "sub": "器械",
       "rev": 105.8,
       "yoy": 19.4,
       "gm": 46.2,
       "nm": 9.6,
       "np": 10.4,
       "chg": -8.84,
       "pe": 55.16,
       "pb": 4.46,
       "mcap": 984.13,
       "ccy": "CNY"
      },
      {
       "rank": 6,
       "name": "云南白药",
       "code": "000538.SZ",
       "sub": "中药",
       "rev": 322.6,
       "yoy": 5.2,
       "gm": 29.1,
       "nm": 14.9,
       "np": 48.2,
       "chg": 8.91,
       "pe": 19.8,
       "pb": 2.56,
       "mcap": 1029.16,
       "ccy": "CNY"
      },
      {
       "rank": 7,
       "name": "智飞生物",
       "code": "300122.SZ",
       "sub": "疫苗",
       "rev": 65.4,
       "yoy": -14.5,
       "gm": 24.6,
       "nm": -10.8,
       "np": -6.8,
       "chg": -33.17,
       "pe": -2.34,
       "pb": 2.17,
       "mcap": 328.91,
       "ccy": "CNY"
      },
      {
       "rank": 8,
       "name": "信达生物",
       "code": "1801.HK",
       "sub": "创新药",
       "rev": 86.2,
       "yoy": 44.8,
       "gm": 85.0,
       "nm": 14.5,
       "np": 12.5,
       "chg": -3.11,
       "pe": 178.27,
       "pb": null,
       "mcap": 1605.7523,
       "ccy": "HKD"
      },
      {
       "rank": 9,
       "name": "康方生物",
       "code": "9926.HK",
       "sub": "创新药",
       "rev": 18.1,
       "yoy": 27.9,
       "gm": 74.2,
       "nm": -23.5,
       "np": -4.2,
       "chg": -28.03,
       "pe": -66.29,
       "pb": null,
       "mcap": 816.9123,
       "ccy": "HKD"
      },
      {
       "rank": 10,
       "name": "中国生物制药",
       "code": "1177.HK",
       "sub": "创新药",
       "rev": 194.4,
       "yoy": 10.6,
       "gm": 83.0,
       "nm": 17.7,
       "np": 34.3,
       "chg": -12.86,
       "pe": 43.42,
       "pb": null,
       "mcap": 1126.582,
       "ccy": "HKD"
      },
      {
       "rank": 11,
       "name": "石药集团",
       "code": "1093.HK",
       "sub": "创新药",
       "rev": 185.9,
       "yoy": 40.1,
       "gm": 76.2,
       "nm": 32.8,
       "np": 60.9,
       "chg": 7.71,
       "pe": 22.67,
       "pb": null,
       "mcap": 974.2233,
       "ccy": "HKD"
      },
      {
       "rank": 12,
       "name": "药明生物",
       "code": "2269.HK",
       "sub": "CXO",
       "rev": 117.9,
       "yoy": 18.4,
       "gm": 46.2,
       "nm": 20.7,
       "np": 24.4,
       "chg": 42.06,
       "pe": 34.14,
       "pb": null,
       "mcap": 1855.3697,
       "ccy": "HKD"
      }
     ],
     "note": "财务：东方财富F10/新浪财经财报，经akshare免费接口提取；A股2026Q3、港股2026H1；行情/PE/市值：腾讯财经行情 qt.gtimg.cn，收盘2026-12-11；市值单位A股=人民币亿元、港股=港元亿元。PE为负表示亏损；港股营收为人民币口径。"
    },
    {
     "type": "grid2",
     "blocks": [
      {
       "type": "chart",
       "id": "revgrowth",
       "title": "营收同比增速",
       "subtitle": "2026Q3(A)/2026H1(HK)，真实值",
       "height": 360,
       "x": [
        "恒瑞医药",
        "百济神州",
        "药明康德",
        "迈瑞医疗",
        "联影医疗",
        "云南白药",
        "智飞生物",
        "信达生物",
        "康方生物",
        "中国生物制药",
        "石药集团",
        "药明生物"
       ],
       "series": [
        {
         "name": "营收YoY",
         "type": "bar",
         "data": [
          5.3,
          26.8,
          38.6,
          4.9,
          19.4,
          5.2,
          -14.5,
          44.8,
          27.9,
          10.6,
          40.1,
          18.4
         ],
         "colorBySign": true,
         "barWidth": "55%"
        }
       ],
       "yAxes": [
        {
         "name": "%"
        }
       ],
       "csv": [
        [
         "公司",
         "营收YoY%"
        ],
        [
         "恒瑞医药",
         5.3
        ],
        [
         "百济神州",
         26.8
        ],
        [
         "药明康德",
         38.6
        ],
        [
         "迈瑞医疗",
         4.9
        ],
        [
         "联影医疗",
         19.4
        ],
        [
         "云南白药",
         5.2
        ],
        [
         "智飞生物",
         -14.5
        ],
        [
         "信达生物",
         44.8
        ],
        [
         "康方生物",
         27.9
        ],
        [
         "中国生物制药",
         10.6
        ],
        [
         "石药集团",
         40.1
        ],
        [
         "药明生物",
         18.4
        ]
       ],
       "note": "来源：东方财富F10/新浪财经财报，经akshare免费接口提取；A股2026Q3、港股2026H1"
      },
      {
       "type": "chart",
       "id": "gm",
       "title": "毛利率对比",
       "subtitle": "创新药/器械普遍较高，真实值",
       "height": 360,
       "x": [
        "恒瑞医药",
        "百济神州",
        "药明康德",
        "迈瑞医疗",
        "联影医疗",
        "云南白药",
        "智飞生物",
        "信达生物",
        "康方生物",
        "中国生物制药",
        "石药集团",
        "药明生物"
       ],
       "series": [
        {
         "name": "毛利率",
         "type": "bar",
         "data": [
          86.8,
          89.6,
          54.2,
          61.0,
          46.2,
          29.1,
          24.6,
          85.0,
          74.2,
          83.0,
          76.2,
          46.2
         ],
         "color": "#2b5f8a",
         "barWidth": "55%"
        }
       ],
       "yAxes": [
        {
         "name": "%"
        }
       ],
       "csv": [
        [
         "公司",
         "毛利率%"
        ],
        [
         "恒瑞医药",
         86.8
        ],
        [
         "百济神州",
         89.6
        ],
        [
         "药明康德",
         54.2
        ],
        [
         "迈瑞医疗",
         61.0
        ],
        [
         "联影医疗",
         46.2
        ],
        [
         "云南白药",
         29.1
        ],
        [
         "智飞生物",
         24.6
        ],
        [
         "信达生物",
         85.0
        ],
        [
         "康方生物",
         74.2
        ],
        [
         "中国生物制药",
         83.0
        ],
        [
         "石药集团",
         76.2
        ],
        [
         "药明生物",
         46.2
        ]
       ],
       "note": "来源：东方财富F10/新浪财经财报，经akshare免费接口提取；A股2026Q3、港股2026H1"
      }
     ]
    },
    {
     "type": "viewpoint",
     "tag": "读数指引",
     "sub": "医药特殊性",
     "items": [
      {
       "tag": "看管线",
       "html": "创新药当期利润波动大，<b>临床阶段与适应症空间</b>比单季利润更重要；详见「研发管线」页真实ClinicalTrials.gov登记数据。"
      },
      {
       "tag": "看出海",
       "html": "BD首付款与里程碑须以<b>公司公告</b>为准；详见「出海BD」页，已剔除传闻项。"
      },
      {
       "tag": "看口径",
       "html": "A股累计vs港股半年报不可直接同比；PE为负代表亏损，创新药亏损期应看管线而非PE。"
      }
     ]
    }
   ]
  },
  {
   "id": "pipeline",
   "label": "研发管线",
   "hero": {
    "eyebrow": "PIPELINE TRACKER",
    "title": "研发管线 <em>与临床登记</em>",
    "lead": "以<b>ClinicalTrials.gov官方开放API</b>的登记研究数替代商业管线库；每药给出精确总数与按阶段登记研究数（检索2026-12-12）。"
   },
   "blocks": [
    {
     "type": "chart",
     "id": "pipefunnel",
     "title": "重点品种临床登记阶段分布",
     "subtitle": "ClinicalTrials.gov登记研究数（项），真实值",
     "height": 380,
     "x": [
      "替雷利珠单抗(百济)",
      "卡瑞利珠单抗(恒瑞)",
      "信迪利单抗(信达)",
      "安罗替尼(正大天晴)",
      "阿得贝利单抗(恒瑞)",
      "依沃西单抗(康方)"
     ],
     "series": [
      {
       "name": "早期I期",
       "type": "bar",
       "stack": "p",
       "data": [
        8,
        2,
        3,
        3,
        3,
        0
       ],
       "color": "#c7d3de"
      },
      {
       "name": "I期",
       "type": "bar",
       "stack": "p",
       "data": [
        123,
        48,
        81,
        69,
        43,
        23
       ],
       "color": "#8aa9c4"
      },
      {
       "name": "II期",
       "type": "bar",
       "stack": "p",
       "data": [
        466,
        319,
        412,
        354,
        224,
        101
       ],
       "color": "#4a7fa8"
      },
      {
       "name": "III期",
       "type": "bar",
       "stack": "p",
       "data": [
        88,
        59,
        66,
        50,
        21,
        10
       ],
       "color": "#2b5f8a"
      },
      {
       "name": "IV期",
       "type": "bar",
       "stack": "p",
       "data": [
        11,
        2,
        5,
        18,
        1,
        0
       ],
       "color": "#c8322b"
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
       863
      ],
      [
       "卡瑞利珠单抗(恒瑞)",
       2,
       48,
       319,
       59,
       2,
       646
      ],
      [
       "信迪利单抗(信达)",
       3,
       81,
       412,
       66,
       5,
       776
      ],
      [
       "安罗替尼(正大天晴)",
       3,
       69,
       354,
       50,
       18,
       528
      ],
      [
       "阿得贝利单抗(恒瑞)",
       3,
       43,
       224,
       21,
       1,
       312
      ],
      [
       "依沃西单抗(康方)",
       0,
       23,
       101,
       10,
       0,
       144
      ]
     ],
     "note": "来源：ClinicalTrials.gov API v2（AREA[InterventionName]检索），检索日期2026-12-12。阶段可能重叠计数，总数以精确检索为准。"
    },
    {
     "type": "table",
     "title": "重点在研品种登记与阶段",
     "subtitle": "总数=精确检索；各阶段=按阶段过滤精确计数",
     "columns": [
      {
       "key": "drug",
       "label": "品种/归属",
       "align": "left"
      },
      {
       "key": "total",
       "label": "登记总数",
       "unit": "项"
      },
      {
       "key": "p1",
       "label": "I期",
       "unit": "项"
      },
      {
       "key": "p2",
       "label": "II期",
       "unit": "项"
      },
      {
       "key": "p3",
       "label": "III期",
       "unit": "项"
      },
      {
       "key": "p4",
       "label": "IV期",
       "unit": "项"
      },
      {
       "key": "last",
       "label": "首项III期主要完成日",
       "align": "left"
      }
     ],
     "rows": [
      {
       "drug": "替雷利珠单抗(百济)",
       "total": 863,
       "p1": 123,
       "p2": 466,
       "p3": 88,
       "p4": 11,
       "last": "2023-04-01"
      },
      {
       "drug": "卡瑞利珠单抗(恒瑞)",
       "total": 646,
       "p1": 48,
       "p2": 319,
       "p3": 59,
       "p4": 2,
       "last": "2025-08-16"
      },
      {
       "drug": "信迪利单抗(信达)",
       "total": 776,
       "p1": 81,
       "p2": 412,
       "p3": 66,
       "p4": 5,
       "last": "2021-06-20"
      },
      {
       "drug": "安罗替尼(正大天晴)",
       "total": 528,
       "p1": 69,
       "p2": 354,
       "p3": 50,
       "p4": 18,
       "last": "2017-04"
      },
      {
       "drug": "阿得贝利单抗(恒瑞)",
       "total": 312,
       "p1": 43,
       "p2": 224,
       "p3": 21,
       "p4": 1,
       "last": "2027-07-31"
      },
      {
       "drug": "依沃西单抗(康方)",
       "total": 144,
       "p1": 23,
       "p2": 101,
       "p3": 10,
       "p4": 0,
       "last": "2028-05-31"
      }
     ],
     "note": "来源：ClinicalTrials.gov API v2（AREA[InterventionName]检索），检索日期2026-12-12。末列为该药检索结果中首项III期研究的主要完成日期。"
    },
    {
     "type": "table",
     "title": "代表性III期研究（真实NCT编号）",
     "subtitle": "来自ClinicalTrials.gov，含申办方与状态",
     "columns": [
      {
       "key": "nct",
       "label": "NCT编号",
       "align": "left"
      },
      {
       "key": "drug",
       "label": "药物",
       "align": "left"
      },
      {
       "key": "sponsor",
       "label": "申办方",
       "align": "left"
      },
      {
       "key": "status",
       "label": "状态",
       "align": "left"
      },
      {
       "key": "date",
       "label": "主要完成日",
       "align": "left"
      }
     ],
     "rows": [
      {
       "nct": "NCT07076693",
       "drug": "依沃西单抗(康方)",
       "sponsor": "Shanghai Chest Hospital",
       "status": "进行中(不招募)",
       "date": "2028-05-31"
      },
      {
       "nct": "NCT07264075",
       "drug": "依沃西单抗(康方)",
       "sponsor": "Groupe Oncologie Radiother",
       "status": "招募中",
       "date": "2030-05"
      },
      {
       "nct": "NCT07829783",
       "drug": "芦康沙妥珠单抗(科伦博泰)",
       "sponsor": "Merck Sharp & Dohme LLC",
       "status": "招募中",
       "date": "2031-11-17"
      },
      {
       "nct": "NCT06459180",
       "drug": "芦康沙妥珠单抗(科伦博泰)",
       "sponsor": "Merck Sharp & Dohme LLC",
       "status": "进行中(不招募)",
       "date": "2028-06-15"
      },
      {
       "nct": "NCT07670884",
       "drug": "HRS-9531(恒瑞)",
       "sponsor": "Fujian Shengdi Pharmaceuti",
       "status": "进行中(不招募)",
       "date": "2027-10-31"
      },
      {
       "nct": "NCT06650007",
       "drug": "HRS-9531(恒瑞)",
       "sponsor": "Fujian Shengdi Pharmaceuti",
       "status": "已完成",
       "date": "2026-01-21"
      },
      {
       "nct": "NCT06980272",
       "drug": "SSGJ-707(三生制药)",
       "sponsor": "Shenyang Sunshine Pharmace",
       "status": "终止",
       "date": "2026-02-01"
      },
      {
       "nct": "NCT07392892",
       "drug": "SSGJ-707(三生制药)",
       "sponsor": "Pfizer",
       "status": "招募中",
       "date": "2031-07-22"
      }
     ],
     "note": "来源：https://clinicaltrials.gov/api/v2/studies ，检索日期2026-12-12。"
    },
    {
     "type": "viewpoint",
     "tag": "管线评估",
     "sub": "价值判断框架",
     "items": [
      {
       "tag": "拥挤度",
       "html": "登记研究数反映同靶点竞争强度：<b>替雷利珠863项、信迪利776项、卡瑞利珠646项</b>，PD-1赛道高度拥挤。"
      },
      {
       "tag": "差异化",
       "html": "依沃西（PD-1/VEGF双抗）登记144项、III期10项；2026世界肺癌大会披露HARMONi-2头对头OS数据，是差异化管线代表。"
      },
      {
       "tag": "风险",
       "html": "临床登记数≠成功概率；<b>III期读出失败</b>会直接证伪管线估值，需以事件驱动更新。"
      }
     ]
    }
   ]
  },
  {
   "id": "approval",
   "label": "监管审批",
   "hero": {
    "eyebrow": "REGULATORY APPROVAL",
    "title": "监管审批 <em>与获批事实</em>",
    "lead": "审批数据直接取自<b>NMPA官网「药品监管工作」栏目</b>原始条目；行业统计取自国家药监局/新华社/中国政府网。"
   },
   "blocks": [
    {
     "type": "table",
     "title": "NMPA近期创新药获批（官方条目）",
     "subtitle": "2026-11月，附官方链接",
     "columns": [
      {
       "key": "date",
       "label": "日期",
       "align": "left"
      },
      {
       "key": "drug",
       "label": "药品",
       "align": "left"
      },
      {
       "key": "co",
       "label": "申报企业",
       "align": "left"
      },
      {
       "key": "ind",
       "label": "适应症/类别",
       "align": "left"
      },
      {
       "key": "link",
       "label": "来源",
       "align": "left"
      }
     ],
     "rows": [
      {
       "date": "2026-11-26",
       "drug": "氘玛巴洛沙韦片(先林达)",
       "co": "嘉兴安帝康生物",
       "ind": "1类创新药，12岁+单纯甲乙型流感",
       "link": "NMPA官网"
      },
      {
       "date": "2026-11-26",
       "drug": "利奈昔巴特片",
       "co": "见官网原文",
       "ind": "创新药获批",
       "link": "NMPA官网"
      },
      {
       "date": "2026-11-26",
       "drug": "注射用乙磷康替唑胺钠",
       "co": "见官网原文",
       "ind": "创新药获批",
       "link": "NMPA官网"
      },
      {
       "date": "2026-11-26",
       "drug": "贝普若韦生钠注射液",
       "co": "见官网原文",
       "ind": "创新药获批",
       "link": "NMPA官网"
      },
      {
       "date": "2026-11-23",
       "drug": "醋酸索乐匹尼布片",
       "co": "见官网原文",
       "ind": "创新药获批",
       "link": "NMPA官网"
      },
      {
       "date": "2026-11-12",
       "drug": "芪秦通痹片",
       "co": "见官网原文",
       "ind": "中药创新药",
       "link": "NMPA官网"
      },
      {
       "date": "2026-11-12",
       "drug": "注射用亚胺西福",
       "co": "见官网原文",
       "ind": "创新药获批",
       "link": "NMPA官网"
      },
      {
       "date": "2026-11-12",
       "drug": "芮弗西拜单抗注射液(皮下)",
       "co": "见官网原文",
       "ind": "创新药获批",
       "link": "NMPA官网"
      },
      {
       "date": "2026-11-06",
       "drug": "泊基奥仑赛注射液(赛泊华)",
       "co": "北京艺妙神州生物",
       "ind": "CAR-T，复发难治大B细胞淋巴瘤",
       "link": "NMPA官网"
      },
      {
       "date": "2026-11-05",
       "drug": "小儿连花感冒颗粒",
       "co": "见官网原文",
       "ind": "中药创新药",
       "link": "NMPA官网"
      }
     ],
     "note": "来源：https://www.nmpa.gov.cn/yaopin/ypjgdt/index.html ，抓取日期2026-12-12；未展开企业名者请以官方原文为准。"
    },
    {
     "type": "grid2",
     "blocks": [
      {
       "type": "chart",
       "id": "approve",
       "title": "中国创新药获批数量",
       "subtitle": "2024/2025/2026H1，官方口径",
       "height": 340,
       "x": [
        "2024",
        "2025",
        "2026H1"
       ],
       "series": [
        {
         "name": "1类创新药获批",
         "type": "bar",
         "data": [
          48,
          76,
          38
         ],
         "color": "#c8322b",
         "barWidth": "48%"
        }
       ],
       "yAxes": [
        {
         "name": "个"
        }
       ],
       "csv": [
        [
         "期间",
         "创新药获批数"
        ],
        [
         "2024",
         48
        ],
        [
         "2025",
         76
        ],
        [
         "2026H1",
         38
        ]
       ],
       "note": "来源：中国政府网/人民日报（2025年76个、2024年48个）；新华社（2026上半年38个）。"
      },
      {
       "type": "viewpoint",
       "tag": "审批读数",
       "sub": "事实与催化",
       "items": [
        {
         "tag": "2025",
         "html": "批准1类创新药<b>76个</b>：47化药+23生物制品+6中药；化药中国产38个(80.85%)。"
        },
        {
         "tag": "2026H1",
         "html": "批准创新药<b>38个</b>，其中11个新靶点/新机制药品<b>均为国产</b>（新华社2026-07-13）。"
        },
        {
         "tag": "审评",
         "html": "2025年CDE受理各类注册申请<b>20149件</b>，同比+3%（2025年度药品审评报告）。"
        }
       ]
      }
     ]
    },
    {
     "type": "prose",
     "title": "PDUFA / 审批日历说明（免费源口径）",
     "html": "<p>FDA PDUFA目标日需逐笔核对<a href=\"https://www.accessdata.fda.gov/scripts/cder/daf/\" target=\"_blank\" rel=\"noopener\">Drugs@FDA</a>审评文件；本站<b>不填入未核验的示例PDUFA日期</b>。已核验审批事件见上方NMPA官方条目与「事件日历」页。</p><p>付费审批数据库（医药魔方/Insight）已由NMPA官网+ClinicalTrials.gov+公司公告替代。</p>"
    }
   ]
  },
  {
   "id": "bd",
   "label": "出海BD",
   "hero": {
    "eyebrow": "LICENSE-OUT TRACKER",
    "title": "创新药出海 <em>BD授权</em>",
    "lead": "交易全部来自<b>公司公告或权威媒体转引公告</b>，首付款/总额为美元；传闻项一律不录入。合作方网络与首付款柱均基于下表真实交易。"
   },
   "blocks": [
    {
     "type": "chart",
     "id": "bdupfront",
     "title": "代表性交易首付款",
     "subtitle": "亿美元，公司公告口径",
     "height": 340,
     "x": [
      "恒瑞医药",
      "思璞锐医药",
      "石药集团",
      "三生制药",
      "康方生物",
      "百济神州"
     ],
     "series": [
      {
       "name": "首付款",
       "type": "bar",
       "data": [
        3.0,
        4.0,
        12.0,
        12.5,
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
       "思璞锐医药",
       4.0
      ],
      [
       "石药集团",
       12.0
      ],
      [
       "三生制药",
       12.5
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
     "note": "来源：公司公告/权威媒体；单位：亿美元。"
    },
    {
     "type": "table",
     "title": "代表性出海交易（已核验）",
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
       "key": "type",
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
       "key": "total",
       "label": "潜在总额",
       "unit": "亿$",
       "digits": 1
      },
      {
       "key": "conf",
       "label": "置信度",
       "unit": "%"
      }
     ],
     "rows": [
      {
       "date": "2026-09-29",
       "co": "恒瑞医药",
       "partner": "诺和诺德",
       "asset": "HRS-1596(GLP-1/GIP口服双激动剂)",
       "type": "License-out",
       "upfront": 3.0,
       "total": 26.0,
       "conf": 100
      },
      {
       "date": "2026-09-28",
       "co": "思璞锐医药",
       "partner": "默沙东",
       "asset": "SPR2015(口服KRAS G12D抑制剂)",
       "type": "License-out",
       "upfront": 4.0,
       "total": 21.3,
       "conf": 90
      },
      {
       "date": "2026-01-30",
       "co": "石药集团",
       "partner": "阿斯利康",
       "asset": "长效多肽平台(AI发现+缓释)",
       "type": "License-out",
       "upfront": 12.0,
       "total": 185.0,
       "conf": 100
      },
      {
       "date": "2025-05-20",
       "co": "三生制药",
       "partner": "辉瑞",
       "asset": "SSGJ-707(PD-1/VEGF双抗)",
       "type": "License-out",
       "upfront": 12.5,
       "total": 60.5,
       "conf": 100
      },
      {
       "date": "2022-12-06",
       "co": "康方生物",
       "partner": "Summit",
       "asset": "依沃西AK112(PD-1/VEGF双抗)",
       "type": "License-out",
       "upfront": 5.0,
       "total": 50.0,
       "conf": 100
      },
      {
       "date": "2021-01",
       "co": "百济神州",
       "partner": "诺华",
       "asset": "替雷利珠单抗(PD-1)",
       "type": "License-out",
       "upfront": 6.5,
       "total": null,
       "conf": 100
      }
     ],
     "note": "来源：36氪/每日经济新闻/证券时报/东方财富等转引公司公告。百济-诺华总额未核验故留空。"
    },
    {
     "type": "network",
     "id": "bdnet",
     "title": "授权方—合作方网络",
     "subtitle": "基于上表真实交易；节点大小为首付款",
     "height": 420,
     "note": "来源：同上表。仅展示已核验公告交易，不包含传闻。"
    },
    {
     "type": "viewpoint",
     "tag": "BD研判",
     "sub": "如何看出海价值",
     "items": [
      {
       "tag": "首付款",
       "html": "首付款是真金白银：石药12亿美元(2026-05-29已到账)、三生12.5亿美元、康方5亿美元，均来自公告。"
      },
      {
       "tag": "里程碑",
       "html": "潜在总额需按临床/销售进度兑现；石药185亿美元中研发里程碑35亿、销售里程碑138亿。"
      },
      {
       "tag": "行业量级",
       "html": "2025年License-out总额超<b>1300亿美元/超150笔</b>（中国政府网）；2026H1为81笔、约1100亿美元（科技部）。"
      }
     ]
    }
   ]
  },
  {
   "id": "policy",
   "label": "政策与集采",
   "hero": {
    "eyebrow": "POLICY & REIMBURSEMENT",
    "title": "政策环境 <em>与集采医保</em>",
    "lead": "政策原文取自<b>国家医保局、中国政府网</b>。以官方文件替代行业解读与付费政策库。"
   },
   "blocks": [
    {
     "type": "timeline",
     "id": "policytl",
     "title": "政策时间轴（真实事件）",
     "subtitle": "2025-2027，按日期排序",
     "events": [
      {
       "date": "2025-07-15",
       "title": "第十一批集采品种清单亮相",
       "desc": "初定55种药品；前10批已覆盖435种",
       "impact": "中性",
       "conf": 100,
       "src": "中国政府网"
      },
      {
       "date": "2025-09-20",
       "title": "第十一批集采文件发布",
       "desc": "国联采办发布GY-YD2025-1采购文件",
       "impact": "中性",
       "conf": 100,
       "src": "国家医保局"
      },
      {
       "date": "2025-10-27",
       "title": "第十一批集采开标",
       "desc": "遵循“稳临床、保质量、防围标、反内卷”",
       "impact": "偏利空仿制",
       "conf": 100,
       "src": "国家医保局/央视"
      },
      {
       "date": "2025-12-07",
       "title": "2025版医保目录+首版商保创新药目录公布",
       "desc": "新增114种，其中50种1类创新药；调出29种",
       "impact": "利好创新药",
       "conf": 100,
       "src": "中国政府网"
      },
      {
       "date": "2026-01-01",
       "title": "2025版医保目录执行",
       "desc": "新增药品谈判平均降价超60%（地方政府披露）",
       "impact": "以价换量",
       "conf": 90,
       "src": "中国政府网/重庆市"
      },
      {
       "date": "2026-09-05",
       "title": "2026年医保谈判竞价启动",
       "desc": "基本医保+商保创新药双目录协商，为期约4-5天",
       "impact": "关键",
       "conf": 100,
       "src": "国家医保局/央视"
      },
      {
       "date": "2026-11-14",
       "title": "2026版医保目录公布",
       "desc": "自2027-01-01执行；药品总数3331个",
       "impact": "利好创新药",
       "conf": 100,
       "src": "国家医保局/央广网"
      },
      {
       "date": "2027-01-01",
       "title": "2026版医保目录执行（未来）",
       "desc": "新版目录正式生效，等待细则落地",
       "impact": "待观察",
       "conf": 100,
       "src": "国家医保局"
      }
     ],
     "note": "来源：国家医保局官网、中国政府网、央广网；均为公开文件。"
    },
    {
     "type": "chart",
     "id": "nrdrug",
     "title": "医保目录新增药品数",
     "subtitle": "2025版114种 / 2026版107种",
     "height": 320,
     "x": [
      "2025版目录",
      "2026版目录"
     ],
     "series": [
      {
       "name": "新增药品",
       "type": "bar",
       "data": [
        114,
        107
       ],
       "color": "#5b4a8a",
       "barWidth": "46%"
      }
     ],
     "yAxes": [
      {
       "name": "种"
      }
     ],
     "csv": [
      [
       "目录",
       "新增药品数"
      ],
      [
       "2025版",
       114
      ],
      [
       "2026版",
       107
      ]
     ],
     "note": "来源：中国政府网（2025版新增114种）；2026版新增107种据公开报道，以医保局原文为准。"
    },
    {
     "type": "table",
     "title": "政策要点与影响",
     "subtitle": "全部为官方文件口径",
     "columns": [
      {
       "key": "policy",
       "label": "政策/事件",
       "align": "left"
      },
      {
       "key": "date",
       "label": "日期",
       "align": "left"
      },
      {
       "key": "scope",
       "label": "范围",
       "align": "left"
      },
      {
       "key": "detail",
       "label": "关键数字",
       "align": "left"
      },
      {
       "key": "impact",
       "label": "影响判断",
       "align": "left"
      }
     ],
     "rows": [
      {
       "policy": "第十一批国家药品集采",
       "date": "2025-10-27",
       "scope": "55种药品",
       "detail": "前10批累计435种",
       "impact": "仿制药价格承压"
      },
      {
       "policy": "2025版医保目录",
       "date": "2025-12-07",
       "scope": "新增114种",
       "detail": "50种1类创新药，调出29种",
       "impact": "创新药以价换量"
      },
      {
       "policy": "首版商保创新药目录",
       "date": "2025-12-07",
       "scope": "商保支付",
       "detail": "与基本医保双目录协同",
       "impact": "支付端补充"
      },
      {
       "policy": "2026年医保谈判",
       "date": "2026-09-05",
       "scope": "基本医保+商保",
       "detail": "9月5日启动，约4-5天",
       "impact": "创新药定价关键"
      },
      {
       "policy": "2026版医保目录",
       "date": "2026-11-14",
       "scope": "药品总数3331",
       "detail": "2027-01-01执行",
       "impact": "政策预期落地"
      }
     ],
     "note": "来源：国家医保局、中国政府网、央视新闻、央广网。"
    },
    {
     "type": "viewpoint",
     "tag": "政策研判",
     "sub": "从压制到中性偏暖",
     "items": [
      {
       "tag": "集采",
       "html": "第十一批集采规则强调<b>“稳临床、保质量、防围标、反内卷”</b>，价格压力趋于温和，但仿制药仍承压。"
      },
      {
       "tag": "医保",
       "html": "2025版新增114种、其中50种1类创新药；2026版已公布并将于2027-01-01执行，<b>创新药准入节奏稳定</b>。"
      },
      {
       "tag": "商保",
       "html": "首版商保创新药目录落地并形成双目录协同，为高价创新药提供<b>基本医保之外的支付补充</b>。"
      }
     ]
    }
   ]
  },
  {
   "id": "hospital",
   "label": "终端销售",
   "hero": {
    "eyebrow": "PRODUCT SALES",
    "title": "核心产品 <em>销售放量</em>",
    "lead": "米内网/PDB为付费终端数据库，本站以<b>上市公司财报披露的产品收入</b>替代（免费、可核验），口径为公开财报，非样本医院推算。"
   },
   "blocks": [
    {
     "type": "table",
     "title": "核心产品公开财报收入",
     "subtitle": "人民币亿元，来自公司公告/权威媒体转引",
     "columns": [
      {
       "key": "period",
       "label": "期间",
       "align": "left"
      },
      {
       "key": "co",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "product",
       "label": "产品/口径",
       "align": "left"
      },
      {
       "key": "sales",
       "label": "销售额",
       "unit": "亿",
       "digits": 2
      },
      {
       "key": "yoy",
       "label": "同比",
       "unit": "%",
       "type": "pct",
       "digits": 1
      },
      {
       "key": "scope",
       "label": "口径",
       "align": "left"
      }
     ],
     "rows": [
      {
       "period": "2026H1",
       "co": "百济神州",
       "product": "产品收入合计",
       "sales": 217.97,
       "yoy": 25.6,
       "scope": "公司财报"
      },
      {
       "period": "2026H1",
       "co": "百济神州",
       "product": "泽布替尼(百悦泽)全球",
       "sales": 161.27,
       "yoy": 28.7,
       "scope": "公司财报"
      },
      {
       "period": "2026H1",
       "co": "百济神州",
       "product": "泽布替尼—美国市场",
       "sales": 113.9,
       "yoy": 27.2,
       "scope": "公司财报"
      },
      {
       "period": "2025H1",
       "co": "百济神州",
       "product": "泽布替尼全球",
       "sales": 125.27,
       "yoy": 56.2,
       "scope": "公司财报"
      },
      {
       "period": "2025H1",
       "co": "恒瑞医药",
       "product": "创新药销售+许可收入",
       "sales": 95.61,
       "yoy": null,
       "scope": "公司财报"
      },
      {
       "period": "2025全年",
       "co": "百济神州",
       "product": "泽布替尼全球",
       "sales": 280.67,
       "yoy": null,
       "scope": "公司财报"
      }
     ],
     "note": "来源：百济神州2026半年报（广州日报/医药经济报转引）、恒瑞2025半年报公开报道；同比为公告披露值。"
    },
    {
     "type": "chart",
     "id": "zsales",
     "title": "泽布替尼半年度全球销售额",
     "subtitle": "人民币亿元，公司财报口径",
     "height": 320,
     "x": [
      "2025H1",
      "2026H1"
     ],
     "series": [
      {
       "name": "销售额",
       "type": "bar",
       "data": [
        125.27,
        161.27
       ],
       "color": "#2f7d7a",
       "barWidth": "44%"
      }
     ],
     "yAxes": [
      {
       "name": "亿元"
      }
     ],
     "csv": [
      [
       "期间",
       "销售额(亿元)"
      ],
      [
       "2025H1",
       125.27
      ],
      [
       "2026H1",
       161.27
      ]
     ],
     "note": "来源：百济神州半年报公开报道；2026Q2全球BTK份额34.06%，首次超过伊布替尼30.87%。"
    },
    {
     "type": "prose",
     "title": "付费源替代说明",
     "html": "<p>原规格中的<b>米内网/PDB终端销售数据</b>为付费库。本站改用<b>上市公司财报披露的产品收入</b>（免费、可追溯至公告），并以公司整体营收/毛利率交叉验证。</p><p>局限：财报口径不提供样本医院市场份额与竞品份额堆叠；如需该颗粒度，请自行接入授权数据源。本站不以估算值冒充真实值。</p>"
    }
   ]
  },
  {
   "id": "valuation",
   "label": "估值",
   "hero": {
    "eyebrow": "VALUATION",
    "title": "估值 <em>与可核验锚点</em>",
    "lead": "Wind一致预期/目标价为付费数据，本站<b>不展示任何未经核验的预期值</b>；改用免费行情的PE/PB/市值与财报毛利率作为可核验估值锚。"
   },
   "blocks": [
    {
     "type": "table",
     "title": "估值锚点（真实行情数据）",
     "subtitle": "PE/PB/市值来自腾讯财经；营收增速/毛利率来自财报",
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
       "key": "pb",
       "label": "PB",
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
       "name": "恒瑞医药",
       "code": "600276.SH",
       "sub": "创新药",
       "pe": 36.35,
       "pb": 4.83,
       "mcap": 3229.0,
       "ccy": "CNY",
       "yoy": 5.3,
       "gm": 86.8
      },
      {
       "name": "百济神州",
       "code": "688235.SH",
       "sub": "创新药",
       "pe": 70.62,
       "pb": 11.41,
       "mcap": 4503.47,
       "ccy": "CNY",
       "yoy": 26.8,
       "gm": 89.6
      },
      {
       "name": "药明康德",
       "code": "603259.SH",
       "sub": "CXO",
       "pe": 16.98,
       "pb": 4.64,
       "mcap": 4495.3,
       "ccy": "CNY",
       "yoy": 38.6,
       "gm": 54.2
      },
      {
       "name": "迈瑞医疗",
       "code": "300760.SZ",
       "sub": "器械",
       "pe": 29.25,
       "pb": 5.72,
       "mcap": 2267.16,
       "ccy": "CNY",
       "yoy": 4.9,
       "gm": 61.0
      },
      {
       "name": "联影医疗",
       "code": "688271.SH",
       "sub": "器械",
       "pe": 55.16,
       "pb": 4.46,
       "mcap": 984.13,
       "ccy": "CNY",
       "yoy": 19.4,
       "gm": 46.2
      },
      {
       "name": "云南白药",
       "code": "000538.SZ",
       "sub": "中药",
       "pe": 19.8,
       "pb": 2.56,
       "mcap": 1029.16,
       "ccy": "CNY",
       "yoy": 5.2,
       "gm": 29.1
      },
      {
       "name": "智飞生物",
       "code": "300122.SZ",
       "sub": "疫苗",
       "pe": -2.34,
       "pb": 2.17,
       "mcap": 328.91,
       "ccy": "CNY",
       "yoy": -14.5,
       "gm": 24.6
      },
      {
       "name": "信达生物",
       "code": "1801.HK",
       "sub": "创新药",
       "pe": 178.27,
       "pb": null,
       "mcap": 1605.7523,
       "ccy": "HKD",
       "yoy": 44.8,
       "gm": 85.0
      },
      {
       "name": "康方生物",
       "code": "9926.HK",
       "sub": "创新药",
       "pe": -66.29,
       "pb": null,
       "mcap": 816.9123,
       "ccy": "HKD",
       "yoy": 27.9,
       "gm": 74.2
      },
      {
       "name": "中国生物制药",
       "code": "1177.HK",
       "sub": "创新药",
       "pe": 43.42,
       "pb": null,
       "mcap": 1126.582,
       "ccy": "HKD",
       "yoy": 10.6,
       "gm": 83.0
      },
      {
       "name": "石药集团",
       "code": "1093.HK",
       "sub": "创新药",
       "pe": 22.67,
       "pb": null,
       "mcap": 974.2233,
       "ccy": "HKD",
       "yoy": 40.1,
       "gm": 76.2
      },
      {
       "name": "药明生物",
       "code": "2269.HK",
       "sub": "CXO",
       "pe": 34.14,
       "pb": null,
       "mcap": 1855.3697,
       "ccy": "HKD",
       "yoy": 18.4,
       "gm": 46.2
      }
     ],
     "note": "来源：腾讯财经行情 qt.gtimg.cn，收盘2026-12-11；市值单位A股=人民币亿元、港股=港元亿元；东方财富F10/新浪财经财报，经akshare免费接口提取；A股2026Q3、港股2026H1。PE为负表示亏损；港股无PB字段故留空。"
    },
    {
     "type": "chart",
     "id": "pechart",
     "title": "PE（TTM）对比",
     "subtitle": "负值=亏损，腾讯财经2026-12-11",
     "height": 360,
     "x": [
      "恒瑞医药",
      "百济神州",
      "药明康德",
      "迈瑞医疗",
      "联影医疗",
      "云南白药",
      "智飞生物",
      "信达生物",
      "康方生物",
      "中国生物制药",
      "石药集团",
      "药明生物"
     ],
     "series": [
      {
       "name": "PE",
       "type": "bar",
       "data": [
        36.35,
        70.62,
        16.98,
        29.25,
        55.16,
        19.8,
        -2.34,
        178.27,
        -66.29,
        43.42,
        22.67,
        34.14
       ],
       "colorBySign": true,
       "barWidth": "48%"
      }
     ],
     "yAxes": [
      {
       "name": "×"
      }
     ],
     "csv": [
      [
       "公司",
       "PE"
      ],
      [
       "恒瑞医药",
       36.35
      ],
      [
       "百济神州",
       70.62
      ],
      [
       "药明康德",
       16.98
      ],
      [
       "迈瑞医疗",
       29.25
      ],
      [
       "联影医疗",
       55.16
      ],
      [
       "云南白药",
       19.8
      ],
      [
       "智飞生物",
       -2.34
      ],
      [
       "信达生物",
       178.27
      ],
      [
       "康方生物",
       -66.29
      ],
      [
       "中国生物制药",
       43.42
      ],
      [
       "石药集团",
       22.67
      ],
      [
       "药明生物",
       34.14
      ]
     ],
     "note": "来源：腾讯财经行情 qt.gtimg.cn，收盘2026-12-11；市值单位A股=人民币亿元、港股=港元亿元。"
    },
    {
     "type": "viewpoint",
     "tag": "估值方法",
     "sub": "免费源口径",
     "items": [
      {
       "tag": "盈利公司",
       "html": "CXO/器械/中药可用<b>PE/PB</b>（腾讯财经实时行情）+营收增速/毛利率（财报）交叉验证。"
      },
      {
       "tag": "未盈利创新药",
       "html": "PE为负时估值失效，应转向<b>管线rNPV框架</b>：峰值销售×成功概率×折现；本站提供临床登记与BD交易作为输入，不编造NPV数值。"
      },
      {
       "tag": "预期修正",
       "html": "Wind/Choice一致预期与评级分布为付费数据，本站<b>不展示</b>；以正式财报与公告替代。"
      }
     ]
    }
   ]
  },
  {
   "id": "calendar",
   "label": "事件日历",
   "hero": {
    "eyebrow": "EVENT CALENDAR",
    "title": "事件日历 <em>与催化剂</em>",
    "lead": "事件驱动是医药研究核心。已发生事件全部附官方/公告来源；未来事件标注置信度（确定/惯例/待核验）。"
   },
   "blocks": [
    {
     "type": "timeline",
     "id": "eventcal",
     "title": "事件时间轴（近期+未来）",
     "subtitle": "按日期排序，含影响方向与置信度",
     "events": [
      {
       "date": "2025-12-07",
       "title": "2025版医保目录+商保目录公布",
       "desc": "新增114种，50种1类创新药",
       "impact": "利好创新药",
       "conf": 100,
       "src": "中国政府网"
      },
      {
       "date": "2026-01-30",
       "title": "石药集团与阿斯利康签署185亿美元合作",
       "desc": "首付12亿美元，研发+销售里程碑最高173亿",
       "impact": "利好",
       "conf": 100,
       "src": "公司公告"
      },
      {
       "date": "2026-05-20",
       "title": "三生制药SSGJ-707授权辉瑞",
       "desc": "首付12.5亿美元，总额60.5亿美元",
       "impact": "利好",
       "conf": 100,
       "src": "公司公告"
      },
      {
       "date": "2026-05-29",
       "title": "石药收到12亿美元首付款",
       "desc": "AZ战略合作协议首付款到账",
       "impact": "现金兑现",
       "conf": 100,
       "src": "公司公告/证券时报"
      },
      {
       "date": "2026-07-10",
       "title": "石药收到2500万美元研发里程碑",
       "desc": "BD进入兑现期",
       "impact": "利好",
       "conf": 100,
       "src": "证券时报"
      },
      {
       "date": "2026-09-05",
       "title": "2026年医保谈判竞价启动",
       "desc": "基本医保+商保创新药目录",
       "impact": "关键",
       "conf": 100,
       "src": "国家医保局/央视"
      },
      {
       "date": "2026-09-12",
       "title": "2026世界肺癌大会(WCLC)",
       "desc": "依沃西HARMONi-2头对头OS数据披露",
       "impact": "管线重估",
       "conf": 90,
       "src": "行业会议公开报道"
      },
      {
       "date": "2026-09-29",
       "title": "恒瑞HRS-1596授权诺和诺德",
       "desc": "首付3亿美元，总额最高26亿美元",
       "impact": "利好",
       "conf": 100,
       "src": "公司公告/36氪"
      },
      {
       "date": "2026-11-14",
       "title": "2026版医保目录公布",
       "desc": "2027-01-01执行，药品总数3331",
       "impact": "政策落地",
       "conf": 100,
       "src": "国家医保局"
      },
      {
       "date": "2026-11-26",
       "title": "NMPA批准多款创新药上市",
       "desc": "含氘玛巴洛沙韦片等4药",
       "impact": "获批催化",
       "conf": 100,
       "src": "NMPA官网"
      },
      {
       "date": "2027-01-01",
       "title": "2026版医保目录正式执行",
       "desc": "新增药品准入与放量起点",
       "impact": "待观察",
       "conf": 100,
       "src": "国家医保局"
      },
      {
       "date": "2027-01-11",
       "title": "J.P. Morgan医疗健康大会(JPM 2027)",
       "desc": "1月11-14日旧金山；BD密集窗口",
       "impact": "偏多",
       "conf": 80,
       "src": "大会公开日程"
      },
      {
       "date": "2027-03~04",
       "title": "2026年报披露季（预计）",
       "desc": "按上市公司法定披露期限惯例",
       "impact": "关键",
       "conf": 50,
       "src": "惯例推测，待公告核验"
      }
     ],
     "note": "来源见每条事件；置信度100=官方/公告已确认，80=公开日程，50=惯例推测（非事实，以后续公告为准）。"
    },
    {
     "type": "viewpoint",
     "tag": "事件驱动纪律",
     "sub": "催化与证伪",
     "items": [
      {
       "tag": "临床读出",
       "html": "III期主要终点达到/未达到，即时更新管线状态与观点卡；以ClinicalTrials.gov与会议摘要为准。"
      },
      {
       "tag": "审批结果",
       "html": "NMPA/FDA获批或CRL当天更新审批表；本站以NMPA官方条目为准。"
      },
      {
       "tag": "BD交易",
       "html": "公告发布即解析首付款/里程碑并标注置信度；传闻不录入。"
      }
     ]
    }
   ]
  },
  {
   "id": "catalyst",
   "label": "催化与风险",
   "hero": {
    "eyebrow": "CATALYSTS & RISKS",
    "title": "催化剂 <em>与风险清单</em>",
    "lead": "多空对冲研究视角：列出催化剂、证伪条件与跟踪纪律；所有信号均可回溯至本站真实数据页。"
   },
   "blocks": [
    {
     "type": "grid2",
     "blocks": [
      {
       "type": "viewpoint",
       "tag": "上行催化",
       "sub": "做多线索",
       "items": [
        {
         "tag": "出海BD",
         "html": "大额首付款兑现（石药12亿美元已到账、三生12.5亿美元），验证全球价值。"
        },
        {
         "tag": "临床",
         "html": "差异化管线头对头数据阳性：依沃西HARMONi-2 OS 30.8个月 vs K药22.6个月（WCLC 2026披露）。"
        },
        {
         "tag": "医保",
         "html": "2026版目录2027-01-01执行，创新药准入节奏稳定，以价换量。"
        },
        {
         "tag": "审批",
         "html": "NMPA 2026-11密集批准创新药，审评加速利好管线兑现。"
        }
       ]
      },
      {
       "type": "viewpoint",
       "tag": "下行风险",
       "sub": "证伪条件",
       "items": [
        {
         "tag": "临床失败",
         "html": "关键III期读出失败，管线估值大幅下修；临床登记数≠成功概率。"
        },
        {
         "tag": "BD落空",
         "html": "里程碑未达成或合作终止，出海逻辑证伪；总额为潜在上限，需折现。"
        },
        {
         "tag": "集采",
         "html": "第十一批集采扩围，仿制药/器械价格承压；规则虽温和但压力仍在。"
        },
        {
         "tag": "估值",
         "html": "高估值标的对单一事件极敏感；智飞生物2026Q3亏损、康方近一年-28%，需警惕双杀。"
        }
       ]
      }
     ]
    },
    {
     "type": "comparator",
     "id": "cmp",
     "title": "管线/标的并排比较器",
     "subtitle": "选择两家公司，对比真实财务与行情指标",
     "note": "数据来自「核心公司」「估值」页；下拉框切换，无模拟数值。"
    },
    {
     "type": "prose",
     "title": "研究结论与跟踪纪律",
     "html": "<p><b>板块判断：</b>医药板块处于“创新出海+政策出清”的再定价阶段。真实数据支持三条主线：①创新药出海（2025年License-out超1300亿美元、2026H1约1100亿美元）；②CXO复苏（药明康德2026Q3营收+38.6%、药明生物近一年+42.1%）；③器械国产替代（迈瑞/联影）。仿制药与疫苗承压（智飞生物2026Q3营收-14.5%、亏损）。</p><p><b>证伪条件：</b>若出现①关键临床失败、②BD里程碑落空、③集采降价超预期、④医保谈判大幅压价，应下调对应论点；创新药以组合化管线分散单一事件风险。</p><p><b>数据纪律：</b>本页所有数值均标注来源与数据日期；付费数据（Wind/魔方/米内/PDB）已用免费源替代，未核验的预期值一律留空而非编造。</p><p style=\"color:#6b7580;font-size:11px\">数据仅供研究方法演示，不构成投资建议。</p>"
    }
   ]
  }
 ]
};
