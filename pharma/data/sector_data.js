/* 医药板块研究 · V2 真实数据文件
 * 覆盖A股+港股百亿市值以上全部医药公司；深化管线/BD；新增美股并购与行业新闻。
 * 所有事实型数值来自公开/免费源并标注日期；FIC/BIC与商业化空间为研判并标注。
 * 生成日期：2026-12-12
 */
window.SECTOR_DATA = {
 "meta": {
  "name": "医药板块研究",
  "en": "Pharma & Healthcare Sector Research",
  "desc": "A股+港股百亿市值以上全部医药公司研究终端：全市场财务行情、深度管线、出海BD里程碑、美股并购与行业新闻，付费数据全部免费源替代。",
  "asof": "行情 2026-12-11 · 财报 2026Q3/2026H1 · 事件 2026-12-12",
  "updated": "2026-12-12",
  "footerIntro": "医药研究子终端。覆盖A股+港股总市值≥100亿的全部医药公司（113家）。所有数值来自可核验公开/免费源并标注日期；不接入Wind/医药魔方/米内/PDB等付费库。",
  "sources": [
   {
    "name": "腾讯财经行情API",
    "url": "https://qt.gtimg.cn/",
    "note": "价格/PE/市值，免费公开接口，全市场批量查询"
   },
   {
    "name": "东方财富F10财务分析",
    "url": "https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/Index?type=web&code=SH600276",
    "note": "营收/毛利率/净利，免费网页"
   },
   {
    "name": "ClinicalTrials.gov API",
    "url": "https://clinicaltrials.gov/api/v2/studies",
    "note": "临床登记/阶段/主要完成日，官方开放API"
   },
   {
    "name": "国家药监局NMPA",
    "url": "https://www.nmpa.gov.cn/yaopin/ypjgdt/index.html",
    "note": "创新药获批事实源"
   },
   {
    "name": "中国政府网/新华社",
    "url": "https://www.gov.cn/",
    "note": "BD总量、审批与创新药政策"
   },
   {
    "name": "公司公告/权威媒体",
    "url": "https://www.cninfo.com.cn/",
    "note": "BD首付款与里程碑节点拆解"
   }
  ],
  "updateNote": "付费源替代：医药魔方/Insight→ClinicalTrials.gov+NMPA+公告；米内/PDB→公司财报产品收入；Wind一致预期→不展示未核验值，改用行情PE/PB与财报。新增全市场公司清单、深度管线（适应症/进度/读出/FIC-BIC/BD潜力/商业化空间）、BD里程碑节点、美股并购与行业新闻。",
  "colorNote": "涨=红、跌=绿（A股习惯）；「近一年涨跌」为前复权区间收益，非当日涨跌。市值A股=人民币亿元、港股=港元亿元，不跨币种加总。",
  "disclaimer": "数值均为公开来源整理，仅供研究方法演示，不构成投资建议；FIC/BIC、BD潜力、商业化空间为基于公开资料的研究研判，非公司披露，已明确标注。",
  "truthNote": "数据真实性：全部数值取自免费公开源并标注日期，事实型字段（临床阶段/NCT/读出时间/交易金额）可核验；FIC-BIC/BD潜力/商业化空间为研判并标注；无示例占位值。"
 },
 "tabs": [
  {
   "id": "overview",
   "label": "板块总览",
   "hero": {
    "eyebrow": "PHARMA · SECTOR OVERVIEW",
    "title": "医药：<em>全市场覆盖 × 管线 × 出海 × 政策</em>",
    "lead": "覆盖<b>A股+港股总市值≥100亿的全部113家医药公司</b>。以<b>研发管线 × 出海BD × 政策集采</b>为框架，全部数字来自免费公开源：行情腾讯财经、财报交易所披露、临床ClinicalTrials.gov、审批NMPA、BD公司公告。",
    "kpis": [
     {
      "label": "覆盖公司(≥100亿)",
      "num": 113,
      "unit": "家",
      "sub": "A股80+港股33"
     },
     {
      "label": "2025创新药获批",
      "num": 76,
      "unit": "个",
      "sub": "国家药监局，创历史新高"
     },
     {
      "label": "2025 License-out总额",
      "raw": ">1300 <span class=\"u\">亿美元</span>",
      "sub": "中国政府网，超150笔"
     },
     {
      "label": "2026前三季License-out",
      "raw": "~1300 <span class=\"u\">亿美元</span>",
      "sub": "国家发改委，接近2025全年"
     }
    ]
   },
   "blocks": [
    {
     "type": "prose",
     "title": "数据真实性声明",
     "html": "<p><b>范围扩大</b>：本次将研究范围扩展至A股与港股<b>总市值≥100亿元/港元以上的全部医药公司（113家）</b>，按子板块归类，可按子板块筛选与排序。付费源（Wind/医药魔方/米内/PDB/Insight）未使用。</p><p><b>口径说明</b>：A股财务2026Q3累计、港股2026H1；行情2026-12-11收盘；市值A股为人民币亿元、港股为港元亿元，不跨币种加总。FIC/BIC、BD潜力、商业化空间为研究研判，均标注「研判」。</p>"
    },
    {
     "type": "viewpoint",
     "tag": "核心观点",
     "sub": "管线 × 出海 × 政策",
     "items": [
      {
       "tag": "出海",
       "html": "2025年中国创新药对外授权总额<b>超1300亿美元、超150笔</b>，占全球49%首超美国；2026前三季度约1300亿美元（国家发改委）。"
      },
      {
       "tag": "审批",
       "html": "2025年批准1类创新药<b>76个</b>（2024年48个）；2026年59个创新药+51个器械获批，其中13个首创新药（NMPA）。"
      },
      {
       "tag": "管线",
       "html": "深度分析18个重点资产：依沃西头对头K药OS 30.8 vs 22.6月（FIC），芦康沙妥珠TROP2 ADC、SSGJ-707 PD-1/VEGF双抗等各有差异化定位。"
      },
      {
       "tag": "风险",
       "html": "美国10月拟限制对华生物医药投资（COINS Act），PhRMA反对；<b>同靶点拥挤+临床失败</b>仍是管线估值主要证伪点。"
      }
     ]
    },
    {
     "type": "table",
     "title": "子板块真实读数（12家核心样本）",
     "subtitle": "按子板块取中位数",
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
     "note": "来源：腾讯财经行情 qt.gtimg.cn，收盘2026-12-11；市值单位A股=人民币亿元、港股=港元亿元；东方财富F10/新浪财经财报，经akshare免费接口提取；A股2026Q3、港股2026H1。"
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
    "lead": "12家A/H龙头统一口径对比：<b>营收增速、毛利率、净利率、估值与近一年收益</b>。全市场清单见「全市场公司」。"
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
     "note": "财务：东方财富F10/新浪财经财报，经akshare免费接口提取；A股2026Q3、港股2026H1；行情/PE/市值：腾讯财经行情 qt.gtimg.cn，收盘2026-12-11；市值单位A股=人民币亿元、港股=港元亿元。PE为负表示亏损。"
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
       "html": "创新药当期利润波动大，<b>临床阶段与适应症空间</b>比单季利润更重要；详见「管线深度分析」。"
      },
      {
       "tag": "看出海",
       "html": "BD首付款与里程碑须以<b>公司公告</b>为准；详见「出海BD」的里程碑节点拆解。"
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
   "id": "universe",
   "label": "全市场公司",
   "hero": {
    "eyebrow": "FULL UNIVERSE · A+H SHARE",
    "title": "全市场医药公司 <em>百亿市值以上全覆盖</em>",
    "lead": "A股+港股总市值<b>≥100亿的全部医药公司（113家）</b>，含创新药、CXO、器械、中药、疫苗、商业等子板块。按子板块筛选、按任意列排序，市值A股=人民币亿元、港股=港元亿元。",
    "kpis": [
     {
      "label": "覆盖公司",
      "num": 113,
      "unit": "家",
      "sub": "总市值≥100亿"
     },
     {
      "label": "A股",
      "num": 80,
      "unit": "家",
      "sub": "沪深"
     },
     {
      "label": "港股",
      "num": 33,
      "unit": "家",
      "sub": "H股"
     },
     {
      "label": "子板块",
      "num": 14,
      "unit": "类",
      "sub": "创新药/CXO/器械/中药等"
     }
    ]
   },
   "blocks": [
    {
     "type": "searchtable",
     "id": "universeTbl",
     "title": "全市场公司清单（113家）",
     "subtitle": "子板块筛选 + 关键词搜索 + 点击表头排序",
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
     "searchKeys": [
      "name",
      "code",
      "sub"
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
       "mcap": 5553.2,
       "price": 184.2,
       "chg": -0.32,
       "pe": 26.13,
       "ccy": "HKD"
      },
      {
       "rank": 2,
       "name": "百济神州",
       "code": "688235.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 4503.5,
       "price": 292.0,
       "chg": -2.26,
       "pe": 70.62,
       "ccy": "CNY"
      },
      {
       "rank": 3,
       "name": "药明康德",
       "code": "603259.SH",
       "market": "A",
       "sub": "CXO",
       "mcap": 4495.3,
       "price": 148.12,
       "chg": 0.64,
       "pe": 16.98,
       "ccy": "CNY"
      },
      {
       "rank": 4,
       "name": "百济神州",
       "code": "06160.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 4090.1,
       "price": 265.2,
       "chg": -0.15,
       "pe": 183.18,
       "ccy": "HKD"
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
       "ccy": "CNY"
      },
      {
       "rank": 6,
       "name": "迈瑞医疗",
       "code": "300760.SZ",
       "market": "A",
       "sub": "器械",
       "mcap": 2267.2,
       "price": 187.09,
       "chg": 1.14,
       "pe": 29.25,
       "ccy": "CNY"
      },
      {
       "rank": 7,
       "name": "翰森制药",
       "code": "03692.HK",
       "market": "HK",
       "sub": "创新药/化药",
       "mcap": 2195.2,
       "price": 36.2,
       "chg": -0.93,
       "pe": 35.69,
       "ccy": "HKD"
      },
      {
       "rank": 8,
       "name": "药明生物",
       "code": "02269.HK",
       "market": "HK",
       "sub": "CXO",
       "mcap": 1855.4,
       "price": 45.06,
       "chg": -1.44,
       "pe": 34.14,
       "ccy": "HKD"
      },
      {
       "rank": 9,
       "name": "信达生物",
       "code": "01801.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 1605.8,
       "price": 91.85,
       "chg": -1.08,
       "pe": 178.27,
       "ccy": "HKD"
      },
      {
       "rank": 10,
       "name": "京东健康",
       "code": "06618.HK",
       "market": "HK",
       "sub": "医药电商",
       "mcap": 1156.9,
       "price": 36.26,
       "chg": 1.68,
       "pe": 19.44,
       "ccy": "HKD"
      },
      {
       "rank": 11,
       "name": "中国生物制药",
       "code": "01177.HK",
       "market": "HK",
       "sub": "创新药/化药",
       "mcap": 1126.6,
       "price": 6.03,
       "chg": 0.5,
       "pe": 43.42,
       "ccy": "HKD"
      },
      {
       "rank": 12,
       "name": "科伦博泰生物",
       "code": "06990.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 1114.8,
       "price": 466.4,
       "chg": -1.6,
       "pe": -263.61,
       "ccy": "HKD"
      },
      {
       "rank": 13,
       "name": "百利天恒",
       "code": "688506.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 1083.8,
       "price": 262.5,
       "chg": 0.57,
       "pe": -85.74,
       "ccy": "CNY"
      },
      {
       "rank": 14,
       "name": "云南白药",
       "code": "000538.SZ",
       "market": "A",
       "sub": "中药",
       "mcap": 1029.2,
       "price": 57.68,
       "chg": -0.33,
       "pe": 19.8,
       "ccy": "CNY"
      },
      {
       "rank": 15,
       "name": "联影医疗",
       "code": "688271.SH",
       "market": "A",
       "sub": "器械",
       "mcap": 984.1,
       "price": 119.41,
       "chg": 3.11,
       "pe": 55.16,
       "ccy": "CNY"
      },
      {
       "rank": 16,
       "name": "石药集团",
       "code": "01093.HK",
       "market": "HK",
       "sub": "创新药/化药",
       "mcap": 974.2,
       "price": 8.455,
       "chg": -1.05,
       "pe": 22.67,
       "ccy": "HKD"
      },
      {
       "rank": 17,
       "name": "爱尔眼科",
       "code": "300015.SZ",
       "market": "A",
       "sub": "医疗服务",
       "mcap": 861.3,
       "price": 9.28,
       "chg": 0.98,
       "pe": 35.54,
       "ccy": "CNY"
      },
      {
       "rank": 18,
       "name": "片仔癀",
       "code": "600436.SH",
       "market": "A",
       "sub": "中药",
       "mcap": 848.3,
       "price": 140.61,
       "chg": -2.22,
       "pe": 64.42,
       "ccy": "CNY"
      },
      {
       "rank": 19,
       "name": "康方生物",
       "code": "09926.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 816.9,
       "price": 86.8,
       "chg": -1.59,
       "pe": -66.29,
       "ccy": "HKD"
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
       "ccy": "CNY"
      },
      {
       "rank": 21,
       "name": "新 和 成",
       "code": "002001.SZ",
       "market": "A",
       "sub": "原料药/制剂",
       "mcap": 783.1,
       "price": 25.48,
       "chg": 1.03,
       "pe": 10.71,
       "ccy": "CNY"
      },
      {
       "rank": 22,
       "name": "科伦药业",
       "code": "002422.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 721.4,
       "price": 45.35,
       "chg": -2.12,
       "pe": 36.65,
       "ccy": "CNY"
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
       "ccy": "CNY"
      },
      {
       "rank": 24,
       "name": "上海医药",
       "code": "601607.SH",
       "market": "A",
       "sub": "医药商业",
       "mcap": 609.6,
       "price": 16.44,
       "chg": 0.92,
       "pe": 11.81,
       "ccy": "CNY"
      },
      {
       "rank": 25,
       "name": "康龙化成",
       "code": "03759.HK",
       "market": "HK",
       "sub": "CXO",
       "mcap": 575.6,
       "price": 31.36,
       "chg": -2.37,
       "pe": 31.24,
       "ccy": "HKD"
      },
      {
       "rank": 26,
       "name": "复星医药",
       "code": "600196.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 571.7,
       "price": 21.41,
       "chg": 0.71,
       "pe": 16.27,
       "ccy": "CNY"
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
       "ccy": "CNY"
      },
      {
       "rank": 28,
       "name": "凯莱英",
       "code": "002821.SZ",
       "market": "A",
       "sub": "CXO",
       "mcap": 510.4,
       "price": 141.0,
       "chg": -2.18,
       "pe": 43.09,
       "ccy": "CNY"
      },
      {
       "rank": 29,
       "name": "华润三九",
       "code": "000999.SZ",
       "market": "A",
       "sub": "中药",
       "mcap": 449.3,
       "price": 27.0,
       "chg": 0.71,
       "pe": 13.93,
       "ccy": "CNY"
      },
      {
       "rank": 30,
       "name": "阿里健康(五百)",
       "code": "00241.HK",
       "market": "HK",
       "sub": "医药电商",
       "mcap": 441.6,
       "price": 2.73,
       "chg": 0.74,
       "pe": 20.14,
       "ccy": "HKD"
      },
      {
       "rank": 31,
       "name": "惠泰医疗",
       "code": "688617.SH",
       "market": "A",
       "sub": "器械",
       "mcap": 431.4,
       "price": 304.83,
       "chg": -0.99,
       "pe": 42.48,
       "ccy": "CNY"
      },
      {
       "rank": 32,
       "name": "华东医药",
       "code": "000963.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 430.0,
       "price": 24.52,
       "chg": -0.89,
       "pe": 12.51,
       "ccy": "CNY"
      },
      {
       "rank": 33,
       "name": "诺诚健华",
       "code": "688428.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 419.9,
       "price": 23.73,
       "chg": -2.67,
       "pe": 30.82,
       "ccy": "CNY"
      },
      {
       "rank": 34,
       "name": "凯莱英",
       "code": "06821.HK",
       "market": "HK",
       "sub": "CXO",
       "mcap": 410.4,
       "price": 113.4,
       "chg": -1.31,
       "pe": 32.73,
       "ccy": "HKD"
      },
      {
       "rank": 35,
       "name": "甘李药业",
       "code": "603087.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 382.4,
       "price": 64.01,
       "chg": -0.36,
       "pe": 32.32,
       "ccy": "CNY"
      },
      {
       "rank": 36,
       "name": "艾力斯",
       "code": "688578.SH",
       "market": "A",
       "sub": "创新药/化药",
       "mcap": 371.3,
       "price": 82.52,
       "chg": 1.4,
       "pe": 12.78,
       "ccy": "CNY"
      },
      {
       "rank": 37,
       "name": "三生制药",
       "code": "01530.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 365.8,
       "price": 14.55,
       "chg": -3.45,
       "pe": 3.9,
       "ccy": "HKD"
      },
      {
       "rank": 38,
       "name": "荣昌生物",
       "code": "09995.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 352.6,
       "price": 62.45,
       "chg": -1.42,
       "pe": 44.88,
       "ccy": "HKD"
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
       "ccy": "CNY"
      },
      {
       "rank": 40,
       "name": "泰格医药",
       "code": "300347.SZ",
       "market": "A",
       "sub": "CXO",
       "mcap": 347.9,
       "price": 40.68,
       "chg": -2.56,
       "pe": -85.98,
       "ccy": "CNY"
      },
      {
       "rank": 41,
       "name": "东阿阿胶",
       "code": "000423.SZ",
       "market": "A",
       "sub": "中药",
       "mcap": 343.9,
       "price": 53.75,
       "chg": -0.65,
       "pe": 19.16,
       "ccy": "CNY"
      },
      {
       "rank": 42,
       "name": "同仁堂",
       "code": "600085.SH",
       "market": "A",
       "sub": "中药",
       "mcap": 339.9,
       "price": 24.78,
       "chg": -0.64,
       "pe": 38.73,
       "ccy": "CNY"
      },
      {
       "rank": 43,
       "name": "智飞生物",
       "code": "300122.SZ",
       "market": "A",
       "sub": "疫苗",
       "mcap": 328.9,
       "price": 13.74,
       "chg": -4.98,
       "pe": -2.34,
       "ccy": "CNY"
      },
      {
       "rank": 44,
       "name": "白云山",
       "code": "600332.SH",
       "market": "A",
       "sub": "中药",
       "mcap": 319.1,
       "price": 19.63,
       "chg": 0.67,
       "pe": 14.74,
       "ccy": "CNY"
      },
      {
       "rank": 45,
       "name": "鱼跃医疗",
       "code": "002223.SZ",
       "market": "A",
       "sub": "器械",
       "mcap": 306.1,
       "price": 30.77,
       "chg": 4.52,
       "pe": 26.68,
       "ccy": "CNY"
      },
      {
       "rank": 46,
       "name": "上海莱士",
       "code": "002252.SZ",
       "market": "A",
       "sub": "血制品",
       "mcap": 304.6,
       "price": 4.62,
       "chg": -0.43,
       "pe": 28.07,
       "ccy": "CNY"
      },
      {
       "rank": 47,
       "name": "信立泰",
       "code": "002294.SZ",
       "market": "A",
       "sub": "创新药/化药",
       "mcap": 299.2,
       "price": 26.84,
       "chg": 0.26,
       "pe": 41.85,
       "ccy": "CNY"
      },
      {
       "rank": 48,
       "name": "济川药业",
       "code": "600566.SH",
       "market": "A",
       "sub": "中药",
       "mcap": 289.9,
       "price": 31.43,
       "chg": -3.68,
       "pe": 15.96,
       "ccy": "CNY"
      },
      {
       "rank": 49,
       "name": "长春高新",
       "code": "000661.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 288.1,
       "price": 70.63,
       "chg": -1.64,
       "pe": -67.99,
       "ccy": "CNY"
      },
      {
       "rank": 50,
       "name": "先声药业",
       "code": "02096.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 279.9,
       "price": 10.9,
       "chg": 0.09,
       "pe": 18.81,
       "ccy": "HKD"
      },
      {
       "rank": 51,
       "name": "三生国健",
       "code": "688336.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 279.2,
       "price": 31.07,
       "chg": -1.71,
       "pe": 9.04,
       "ccy": "CNY"
      },
      {
       "rank": 52,
       "name": "昭衍新药",
       "code": "603127.SH",
       "market": "A",
       "sub": "CXO",
       "mcap": 278.8,
       "price": 37.2,
       "chg": -2.85,
       "pe": 24.31,
       "ccy": "CNY"
      },
      {
       "rank": 53,
       "name": "大参林",
       "code": "603233.SH",
       "market": "A",
       "sub": "医药商业",
       "mcap": 278.1,
       "price": 23.56,
       "chg": 0.94,
       "pe": 19.51,
       "ccy": "CNY"
      },
      {
       "rank": 54,
       "name": "君实生物-U",
       "code": "688180.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 277.4,
       "price": 27.02,
       "chg": -1.85,
       "pe": -64.71,
       "ccy": "CNY"
      },
      {
       "rank": 55,
       "name": "爱美客",
       "code": "300896.SZ",
       "market": "A",
       "sub": "器械",
       "mcap": 268.5,
       "price": 88.74,
       "chg": 0.29,
       "pe": 27.15,
       "ccy": "CNY"
      },
      {
       "rank": 56,
       "name": "丽珠集团",
       "code": "000513.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 266.5,
       "price": 30.01,
       "chg": -0.07,
       "pe": 17.11,
       "ccy": "CNY"
      },
      {
       "rank": 57,
       "name": "复宏汉霖",
       "code": "02696.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 258.6,
       "price": 47.42,
       "chg": -8.98,
       "pe": 28.24,
       "ccy": "HKD"
      },
      {
       "rank": 58,
       "name": "以岭药业",
       "code": "002603.SZ",
       "market": "A",
       "sub": "中药",
       "mcap": 256.8,
       "price": 15.37,
       "chg": 1.45,
       "pe": 18.58,
       "ccy": "CNY"
      },
      {
       "rank": 59,
       "name": "华海药业",
       "code": "600521.SH",
       "market": "A",
       "sub": "原料药/制剂",
       "mcap": 248.2,
       "price": 16.55,
       "chg": -0.78,
       "pe": 26.24,
       "ccy": "CNY"
      },
      {
       "rank": 60,
       "name": "万泰生物",
       "code": "603392.SH",
       "market": "A",
       "sub": "疫苗",
       "mcap": 248.1,
       "price": 19.62,
       "chg": -1.8,
       "pe": -54.45,
       "ccy": "CNY"
      },
      {
       "rank": 61,
       "name": "泰格医药",
       "code": "03347.HK",
       "market": "HK",
       "sub": "CXO",
       "mcap": 247.3,
       "price": 28.92,
       "chg": -0.96,
       "pe": 25.16,
       "ccy": "HKD"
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
       "pe": -17.69,
       "ccy": "HKD"
      },
      {
       "rank": 63,
       "name": "康诺亚-B",
       "code": "02162.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 227.8,
       "price": 76.25,
       "chg": -0.26,
       "pe": -39.37,
       "ccy": "HKD"
      },
      {
       "rank": 64,
       "name": "天士力",
       "code": "600535.SH",
       "market": "A",
       "sub": "中药",
       "mcap": 224.7,
       "price": 15.04,
       "chg": 0.2,
       "pe": 18.37,
       "ccy": "CNY"
      },
      {
       "rank": 65,
       "name": "康哲药业",
       "code": "00867.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 224.1,
       "price": 9.215,
       "chg": 0.99,
       "pe": 13.59,
       "ccy": "HKD"
      },
      {
       "rank": 66,
       "name": "乐普医疗",
       "code": "300003.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 216.8,
       "price": 11.76,
       "chg": -0.76,
       "pe": 32.93,
       "ccy": "CNY"
      },
      {
       "rank": 67,
       "name": "泽璟制药-U",
       "code": "688266.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 209.1,
       "price": 79.0,
       "chg": -1.56,
       "pe": 36.77,
       "ccy": "CNY"
      },
      {
       "rank": 68,
       "name": "丽珠医药",
       "code": "01513.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 205.1,
       "price": 23.1,
       "chg": 1.76,
       "pe": 9.16,
       "ccy": "HKD"
      },
      {
       "rank": 69,
       "name": "华大智造",
       "code": "688114.SH",
       "market": "A",
       "sub": "器械",
       "mcap": 204.2,
       "price": 49.03,
       "chg": -2.21,
       "pe": -107.62,
       "ccy": "CNY"
      },
      {
       "rank": 70,
       "name": "和黄医药",
       "code": "00013.HK",
       "market": "HK",
       "sub": "中药",
       "mcap": 202.9,
       "price": 23.26,
       "chg": -1.52,
       "pe": 5.71,
       "ccy": "HKD"
      },
      {
       "rank": 71,
       "name": "华兰生物",
       "code": "002007.SZ",
       "market": "A",
       "sub": "血制品",
       "mcap": 199.7,
       "price": 10.94,
       "chg": 0.18,
       "pe": 34.05,
       "ccy": "CNY"
      },
      {
       "rank": 72,
       "name": "康弘药业",
       "code": "002773.SZ",
       "market": "A",
       "sub": "创新药/化药",
       "mcap": 194.9,
       "price": 21.16,
       "chg": 2.37,
       "pe": 21.33,
       "ccy": "CNY"
      },
      {
       "rank": 73,
       "name": "诺诚健华",
       "code": "09969.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 189.8,
       "price": 10.74,
       "chg": -0.92,
       "pe": 26.68,
       "ccy": "HKD"
      },
      {
       "rank": 74,
       "name": "贝达药业",
       "code": "300558.SZ",
       "market": "A",
       "sub": "创新药/化药",
       "mcap": 186.3,
       "price": 44.0,
       "chg": -2.22,
       "pe": 69.85,
       "ccy": "CNY"
      },
      {
       "rank": 75,
       "name": "健康元",
       "code": "600380.SH",
       "market": "A",
       "sub": "中药/化药",
       "mcap": 185.1,
       "price": 10.12,
       "chg": 0.4,
       "pe": 16.37,
       "ccy": "CNY"
      },
      {
       "rank": 76,
       "name": "美年健康",
       "code": "002044.SZ",
       "market": "A",
       "sub": "医疗服务",
       "mcap": 183.6,
       "price": 4.69,
       "chg": 0.64,
       "pe": 55.65,
       "ccy": "CNY"
      },
      {
       "rank": 77,
       "name": "皓元医药",
       "code": "688131.SH",
       "market": "A",
       "sub": "CXO",
       "mcap": 181.3,
       "price": 85.01,
       "chg": -4.04,
       "pe": 58.11,
       "ccy": "CNY"
      },
      {
       "rank": 78,
       "name": "众生药业",
       "code": "002317.SZ",
       "market": "A",
       "sub": "中药",
       "mcap": 173.1,
       "price": 20.36,
       "chg": -3.74,
       "pe": 85.77,
       "ccy": "CNY"
      },
      {
       "rank": 79,
       "name": "特宝生物",
       "code": "688278.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 171.9,
       "price": 41.93,
       "chg": -2.22,
       "pe": 20.41,
       "ccy": "CNY"
      },
      {
       "rank": 80,
       "name": "华熙生物",
       "code": "688363.SH",
       "market": "A",
       "sub": "医美/生物材料",
       "mcap": 160.1,
       "price": 33.24,
       "chg": -0.03,
       "pe": 70.92,
       "ccy": "CNY"
      },
      {
       "rank": 81,
       "name": "步长制药",
       "code": "603858.SH",
       "market": "A",
       "sub": "中药",
       "mcap": 157.6,
       "price": 14.94,
       "chg": 0.81,
       "pe": 55.9,
       "ccy": "CNY"
      },
      {
       "rank": 82,
       "name": "沃森生物",
       "code": "300142.SZ",
       "market": "A",
       "sub": "疫苗",
       "mcap": 157.1,
       "price": 9.82,
       "chg": -1.01,
       "pe": 719.27,
       "ccy": "CNY"
      },
      {
       "rank": 83,
       "name": "纳微科技",
       "code": "688690.SH",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 153.5,
       "price": 38.01,
       "chg": 0.74,
       "pe": 61.46,
       "ccy": "CNY"
      },
      {
       "rank": 84,
       "name": "南微医学",
       "code": "688029.SH",
       "market": "A",
       "sub": "器械",
       "mcap": 152.4,
       "price": 81.14,
       "chg": 0.91,
       "pe": 31.95,
       "ccy": "CNY"
      },
      {
       "rank": 85,
       "name": "远大医药",
       "code": "00512.HK",
       "market": "HK",
       "sub": "原料药/制剂",
       "mcap": 148.2,
       "price": 4.175,
       "chg": -0.71,
       "pe": 11.94,
       "ccy": "HKD"
      },
      {
       "rank": 86,
       "name": "健帆生物",
       "code": "300529.SZ",
       "market": "A",
       "sub": "器械",
       "mcap": 147.6,
       "price": 18.48,
       "chg": 0.43,
       "pe": 22.56,
       "ccy": "CNY"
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
       "ccy": "CNY"
      },
      {
       "rank": 88,
       "name": "华润江中",
       "code": "600750.SH",
       "market": "A",
       "sub": "中药",
       "mcap": 145.6,
       "price": 22.9,
       "chg": -0.48,
       "pe": 17.32,
       "ccy": "CNY"
      },
      {
       "rank": 89,
       "name": "华大基因",
       "code": "300676.SZ",
       "market": "A",
       "sub": "器械/基因",
       "mcap": 145.6,
       "price": 34.81,
       "chg": 0.49,
       "pe": -26.72,
       "ccy": "CNY"
      },
      {
       "rank": 90,
       "name": "君实生物",
       "code": "01877.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 141.7,
       "price": 13.8,
       "chg": -1.92,
       "pe": -15.22,
       "ccy": "HKD"
      },
      {
       "rank": 91,
       "name": "时代天使",
       "code": "06699.HK",
       "market": "HK",
       "sub": "器械",
       "mcap": 140.5,
       "price": 81.55,
       "chg": 6.12,
       "pe": 63.51,
       "ccy": "HKD"
      },
      {
       "rank": 92,
       "name": "康希诺",
       "code": "688185.SH",
       "market": "A",
       "sub": "疫苗",
       "mcap": 139.5,
       "price": 56.31,
       "chg": -1.71,
       "pe": 469.42,
       "ccy": "CNY"
      },
      {
       "rank": 93,
       "name": "博腾股份",
       "code": "300363.SZ",
       "market": "A",
       "sub": "CXO",
       "mcap": 138.5,
       "price": 25.8,
       "chg": -0.23,
       "pe": -144.65,
       "ccy": "CNY"
      },
      {
       "rank": 94,
       "name": "联邦制药",
       "code": "03933.HK",
       "market": "HK",
       "sub": "原料药/制剂",
       "mcap": 137.0,
       "price": 6.955,
       "chg": 3.11,
       "pe": 5.93,
       "ccy": "HKD"
      },
      {
       "rank": 95,
       "name": "九洲药业",
       "code": "603456.SH",
       "market": "A",
       "sub": "CXO",
       "mcap": 136.8,
       "price": 15.62,
       "chg": -0.83,
       "pe": 22.82,
       "ccy": "CNY"
      },
      {
       "rank": 96,
       "name": "金域医学",
       "code": "603882.SH",
       "market": "A",
       "sub": "医疗服务",
       "mcap": 135.6,
       "price": 29.28,
       "chg": 1.35,
       "pe": 48.46,
       "ccy": "CNY"
      },
      {
       "rank": 97,
       "name": "康臣药业",
       "code": "01681.HK",
       "market": "HK",
       "sub": "创新药/化药",
       "mcap": 133.6,
       "price": 15.93,
       "chg": 0.13,
       "pe": 11.2,
       "ccy": "HKD"
      },
      {
       "rank": 98,
       "name": "国药一致",
       "code": "000028.SZ",
       "market": "A",
       "sub": "医药商业",
       "mcap": 129.4,
       "price": 21.13,
       "chg": -0.56,
       "pe": 11.43,
       "ccy": "CNY"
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
       "pe": -13.4,
       "ccy": "CNY"
      },
      {
       "rank": 100,
       "name": "老百姓",
       "code": "603883.SH",
       "market": "A",
       "sub": "医药商业",
       "mcap": 126.7,
       "price": 16.52,
       "chg": -0.42,
       "pe": 26.9,
       "ccy": "CNY"
      },
      {
       "rank": 101,
       "name": "安科生物",
       "code": "300009.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 124.0,
       "price": 7.42,
       "chg": 0.13,
       "pe": 19.02,
       "ccy": "CNY"
      },
      {
       "rank": 102,
       "name": "可孚医疗",
       "code": "301087.SZ",
       "market": "A",
       "sub": "器械",
       "mcap": 122.7,
       "price": 52.09,
       "chg": 0.64,
       "pe": 29.44,
       "ccy": "CNY"
      },
      {
       "rank": 103,
       "name": "康泰生物",
       "code": "300601.SZ",
       "market": "A",
       "sub": "疫苗",
       "mcap": 119.3,
       "price": 10.68,
       "chg": -0.47,
       "pe": 102.37,
       "ccy": "CNY"
      },
      {
       "rank": 104,
       "name": "马应龙",
       "code": "600993.SH",
       "market": "A",
       "sub": "中药",
       "mcap": 117.7,
       "price": 27.3,
       "chg": -0.4,
       "pe": 19.78,
       "ccy": "CNY"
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
       "ccy": "CNY"
      },
      {
       "rank": 106,
       "name": "百普赛斯",
       "code": "301080.SZ",
       "market": "A",
       "sub": "创新药/生物药",
       "mcap": 117.2,
       "price": 69.92,
       "chg": -2.26,
       "pe": 60.21,
       "ccy": "CNY"
      },
      {
       "rank": 107,
       "name": "兴齐眼药",
       "code": "300573.SZ",
       "market": "A",
       "sub": "创新药/化药",
       "mcap": 117.1,
       "price": 32.85,
       "chg": 0.18,
       "pe": 14.6,
       "ccy": "CNY"
      },
      {
       "rank": 108,
       "name": "微创医疗",
       "code": "00853.HK",
       "market": "HK",
       "sub": "器械",
       "mcap": 116.5,
       "price": 6.075,
       "chg": 0.0,
       "pe": 30.85,
       "ccy": "HKD"
      },
      {
       "rank": 109,
       "name": "亚盛医药",
       "code": "06855.HK",
       "market": "HK",
       "sub": "创新药/生物药",
       "mcap": 116.5,
       "price": 31.06,
       "chg": -1.65,
       "pe": -8.46,
       "ccy": "HKD"
      },
      {
       "rank": 110,
       "name": "中慧生物-B",
       "code": "02627.HK",
       "market": "HK",
       "sub": "疫苗",
       "mcap": 115.4,
       "price": 29.32,
       "chg": 0.0,
       "pe": -41.29,
       "ccy": "HKD"
      },
      {
       "rank": 111,
       "name": "迪安诊断",
       "code": "300244.SZ",
       "market": "A",
       "sub": "医疗服务",
       "mcap": 112.8,
       "price": 18.05,
       "chg": -0.77,
       "pe": 24.03,
       "ccy": "CNY"
      },
      {
       "rank": 112,
       "name": "平安好医生",
       "code": "01833.HK",
       "market": "HK",
       "sub": "医药电商",
       "mcap": 104.2,
       "price": 4.82,
       "chg": 1.15,
       "pe": 24.79,
       "ccy": "HKD"
      },
      {
       "rank": 113,
       "name": "三诺生物",
       "code": "300298.SZ",
       "market": "A",
       "sub": "器械",
       "mcap": 100.6,
       "price": 18.06,
       "chg": 5.55,
       "pe": 39.71,
       "ccy": "CNY"
      }
     ],
     "csv": true,
     "note": "来源：腾讯财经行情API批量查询（2026-12-11收盘）。总市值≥100亿筛选；A股=人民币亿元、港股=港元亿元。子板块按申万医药分类与公司主营归类，个别跨界公司以主营为准。"
    },
    {
     "type": "chart",
     "id": "subcount",
     "title": "各子板块公司数量",
     "subtitle": "总市值≥100亿分布",
     "height": 320,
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
     "note": "来源：腾讯财经行情 + 申万医药子板块归类。"
    },
    {
     "type": "viewpoint",
     "tag": "覆盖说明",
     "sub": "口径与局限",
     "items": [
      {
       "tag": "筛选",
       "html": "以腾讯行情总市值字段（亿）≥100为门槛；<b>A股按人民币、港股按港元</b>，未跨币种折算。"
      },
      {
       "tag": "归类",
       "html": "子板块依申万医药生物分类并结合主营，个别综合药企按收入主体归类；创新药/生物药与创新药/化药分列。"
      },
      {
       "tag": "补充",
       "html": "核心12家另有财务深度数据（营收/毛利率/净利率）；全表以行情估值为主，财务深度可扩展。"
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
    "lead": "以<b>ClinicalTrials.gov官方API</b>登记研究数替代商业管线库；每药给出精确总数与按阶段登记研究数。深度研判见「管线深度分析」。"
   },
   "blocks": [
    {
     "type": "chart",
     "id": "pipefunnel",
     "title": "重点品种临床登记阶段分布",
     "subtitle": "ClinicalTrials.gov登记研究数（项）",
     "height": 380,
     "x": [
      "替雷利珠单抗(百济)",
      "卡瑞利珠单抗(恒瑞)",
      "信迪利单抗(信达)",
      "安罗替尼(中国生物制药)",
      "阿得贝利单抗(恒瑞)",
      "依沃西单抗(康方)",
      "芦康沙妥珠单抗(科伦博泰)",
      "HRS-9531(恒瑞)",
      "SSGJ-707(三生制药)"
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
        0,
        0,
        0,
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
        23,
        1,
        15,
        0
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
        101,
        11,
        10,
        4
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
        10,
        3,
        9,
        1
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
        0,
        0,
        0,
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
       "total": 881,
       "p1": 123,
       "p2": 466,
       "p3": 88,
       "p4": 11,
       "last": "2023-04-01"
      },
      {
       "drug": "卡瑞利珠单抗(恒瑞)",
       "total": 658,
       "p1": 48,
       "p2": 319,
       "p3": 59,
       "p4": 2,
       "last": "2025-08-16"
      },
      {
       "drug": "信迪利单抗(信达)",
       "total": 790,
       "p1": 81,
       "p2": 412,
       "p3": 66,
       "p4": 5,
       "last": "2021-06-20"
      },
      {
       "drug": "安罗替尼(中国生物制药)",
       "total": 535,
       "p1": 69,
       "p2": 354,
       "p3": 50,
       "p4": 18,
       "last": "2017-04"
      },
      {
       "drug": "阿得贝利单抗(恒瑞)",
       "total": 315,
       "p1": 43,
       "p2": 224,
       "p3": 21,
       "p4": 1,
       "last": "2030-10"
      },
      {
       "drug": "依沃西单抗(康方)",
       "total": 145,
       "p1": 23,
       "p2": 101,
       "p3": 10,
       "p4": 0,
       "last": "2030-05"
      },
      {
       "drug": "芦康沙妥珠单抗(科伦博泰)",
       "total": 70,
       "p1": 1,
       "p2": 11,
       "p3": 3,
       "p4": 0,
       "last": "2031-11-17"
      },
      {
       "drug": "HRS-9531(恒瑞)",
       "total": 34,
       "p1": 15,
       "p2": 10,
       "p3": 9,
       "p4": 0,
       "last": "2027-10-31"
      },
      {
       "drug": "SSGJ-707(三生制药)",
       "total": 11,
       "p1": 0,
       "p2": 4,
       "p3": 1,
       "p4": 0,
       "last": "2026-02-01"
      }
     ],
     "note": "来源：ClinicalTrials.gov API v2（AREA[InterventionName]检索），检索日期2026-12-12。末列为该药检索结果中首项III期研究主要完成日期。"
    },
    {
     "type": "viewpoint",
     "tag": "管线评估",
     "sub": "价值判断框架",
     "items": [
      {
       "tag": "拥挤度",
       "html": "登记研究数反映同靶点竞争强度：<b>替雷利珠881项、信迪利790项、卡瑞利珠658项</b>，PD-1赛道高度拥挤。"
      },
      {
       "tag": "差异化",
       "html": "依沃西（PD-1/VEGF双抗）登记145项、III期10项；头对头K药OS阳性，是差异化管线代表。"
      },
      {
       "tag": "风险",
       "html": "临床登记数≠成功概率；<b>III期读出失败</b>会直接证伪管线估值。"
      }
     ]
    }
   ]
  },
  {
   "id": "pipedeep",
   "label": "管线深度分析",
   "hero": {
    "eyebrow": "DEEP PIPELINE ANALYSIS",
    "title": "重点管线 <em>逐资产深度分析</em>",
    "lead": "18个重点资产逐个分析：<b>适应症、临床进度、关键数据读出时间、FIC/BIC、BD潜力、商业化空间</b>。事实型字段来自ClinicalTrials.gov与公司公告；<b>FIC/BIC、BD潜力、商业化空间为研究研判并标注</b>。"
   },
   "blocks": [
    {
     "type": "cardgrid",
     "title": "重点资产深度卡片",
     "subtitle": "适应症/进度/读出/NCT可核验，FIC-BIC与商业化空间为研判观点",
     "cards": [
      {
       "title": "依沃西单抗(AK112)",
       "subtitle": "康方生物 · PD-1/VEGF 双抗",
       "tone": "核心资产，国产FIC出海标杆",
       "fields": [
        {
         "k": "适应症",
         "v": "一线PD-L1+非小细胞肺癌；肺鳞癌；头颈鳞癌；胰腺癌；结直肠癌等"
        },
        {
         "k": "临床进度",
         "v": "上市(SNSCLC一线)+全球III期多适应症（P3，登记145项 / III期10项）"
        },
        {
         "k": "关键数据读出",
         "v": "HARMONi-2 OS已于2026-09 WCLC读出；HARMONi-3肺鳞癌PFS 2026-11读出(10.4 vs 6.4月)；国际HARMONi-7主要完成2028-04；未来III期：2027-05 Non-Small Cell Lung Ca；2027-05-14 Pancreatic Cancer；2028-04 Non-Small Cell Lung Ca"
        },
        {
         "k": "FIC/BIC研判",
         "v": "FIC（全球首个PD-1/VEGF双抗）。头对头K药：mOS 30.8 vs 22.6月，HR=0.73，P=0.009；3项头对头III期PFS/OS双阳性"
        },
        {
         "k": "BD潜力/交易",
         "v": "已授权Summit(美国/欧美)，首付款5亿美元、总额50亿美元；2026年HARMONi-3阳性触发海外价值重估"
        },
        {
         "k": "商业化空间（研判）",
         "v": "PD-1+VEGF双抗潜在覆盖PD-1两大适应症市场；K药全球年销超300亿美元，为对标天花板（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06767514"
        },
        {
         "k": "结论",
         "v": "核心资产，国产FIC出海标杆"
        },
        {
         "k": "来源",
         "v": "康方公告/WCLC 2026/柳叶刀/ClinicalTrials.gov｜置信度100%"
        }
       ]
      },
      {
       "title": "芦康沙妥珠单抗(SKB264/sac-TMT)",
       "subtitle": "科伦博泰 · TROP2 ADC",
       "tone": "ADC平台核心资产",
       "fields": [
        {
         "k": "适应症",
         "v": "晚期三阴乳腺癌、非小细胞肺癌、HR+乳腺癌等"
        },
        {
         "k": "临床进度",
         "v": "已上市(TNBC)+多项III期（P3，登记70项 / III期3项）"
        },
        {
         "k": "关键数据读出",
         "v": "多个III期主要完成日集中在2029-2031；已获批TNBC适应症；未来III期：2029-01-12 Non-small Cell Lung Ca；2030-03-30 Adjuvant Drug Therapy；2031-11-17 Bladder Cancer"
        },
        {
         "k": "FIC/BIC研判",
         "v": "BIC潜力：TROP2 ADC赛道全球首个获批肺癌适应症之一；与吉利德Trodelvy、第一三共Dato-DXd同台竞争（研判）"
        },
        {
         "k": "BD潜力/交易",
         "v": "已授权默沙东，首付款约1.75亿美元(早期)+后续里程碑，总额超百亿美元；默沙东主导全球开发"
        },
        {
         "k": "商业化空间（研判）",
         "v": "TROP2 ADC全球峰值销售预期数十亿美元级；乳腺癌+肺癌双大适应症（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06081920"
        },
        {
         "k": "结论",
         "v": "ADC平台核心资产"
        },
        {
         "k": "来源",
         "v": "科伦博泰公告/默沙东/ClinicalTrials.gov｜置信度100%"
        }
       ]
      },
      {
       "title": "HRS-9531",
       "subtitle": "恒瑞医药 · GLP-1/GIP 双激动剂",
       "tone": "代谢管线重磅储备",
       "fields": [
        {
         "k": "适应症",
         "v": "肥胖/体重管理、2型糖尿病"
        },
        {
         "k": "临床进度",
         "v": "III期（P3，登记34项 / III期9项）"
        },
        {
         "k": "关键数据读出",
         "v": "多项III期主要完成2026-12至2027-10；减重数据读出为关键催化；未来III期：2026-01-21 Diabetes Mellitus, Typ；2026-07-18 Type 2 Diabetes；2026-12 Bstructive Sleep Apnea"
        },
        {
         "k": "FIC/BIC研判",
         "v": "me-better定位：对标礼来替尔泊肽(Mounjaro/Zepbound)，差异化在给药便利性与耐受性（研判）"
        },
        {
         "k": "BD潜力/交易",
         "v": "GLP-1赛道MNC争抢；恒瑞HRS系列已多次授权(诺和HRS-1596 3亿首付)，9531具备出海潜力但未授权（研判）"
        },
        {
         "k": "商业化空间（研判）",
         "v": "全球减重市场规模预期超千亿美元；GLP-1/GIP双靶为核心赛道（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06976608"
        },
        {
         "k": "结论",
         "v": "代谢管线重磅储备"
        },
        {
         "k": "来源",
         "v": "恒瑞公告/ClinicalTrials.gov｜置信度90%"
        }
       ]
      },
      {
       "title": "SSGJ-707",
       "subtitle": "三生制药/三生国健 · PD-1/VEGF 双抗",
       "tone": "BD价值已兑现， awaiting全球III期",
       "fields": [
        {
         "k": "适应症",
         "v": "一线PD-L1+非小细胞肺癌、结直肠癌、小细胞肺癌、肝癌、尿路上皮癌"
        },
        {
         "k": "临床进度",
         "v": "III期(全球多中心)（P3，登记11项 / III期1项）"
        },
        {
         "k": "关键数据读出",
         "v": "辉瑞已启动9项国际多中心III期；NSCLC/CRC两项III期2025-10启动；未来III期：2026-02-01 Advanced Non-Small Cel"
        },
        {
         "k": "FIC/BIC研判",
         "v": "全球第二款进入III期的PD-1/VEGF双抗，获CDE突破性疗法认定+FDA IND；与依沃西同赛道竞速（研判）"
        },
        {
         "k": "BD潜力/交易",
         "v": "已授权辉瑞：首付12.5亿美元+1亿股权+最高48亿里程碑，总额超60亿美元，创国产出海纪录；辉瑞启动9项全球III期"
        },
        {
         "k": "商业化空间（研判）",
         "v": "同PD-1/VEGF赛道，与依沃西共享百亿美元级市场想象空间（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06867262"
        },
        {
         "k": "结论",
         "v": "BD价值已兑现， awaiting全球III期"
        },
        {
         "k": "来源",
         "v": "三生公告/辉瑞/百度百科/ClinicalTrials.gov｜置信度100%"
        }
       ]
      },
      {
       "title": "泽布替尼(百悦泽)",
       "subtitle": "百济神州 · BTK 抑制剂",
       "tone": "国产创新药商业化天花板",
       "fields": [
        {
         "k": "适应症",
         "v": "慢性淋巴细胞白血病(CLL)、套细胞淋巴瘤(MCL)等B细胞肿瘤"
        },
        {
         "k": "临床进度",
         "v": "全球上市，多适应症III期扩展（P3，登记246项 / III期18项）"
        },
        {
         "k": "关键数据读出",
         "v": "2026H1全球销售161.27亿元(+28.7%)；2026Q2全球BTK份额34.06%首超伊布替尼；未来III期：2026-12-31 B-cell Malignancies；2027-10 Primary Membranous Nep；2028-08-31 Mantle Cell Lymphoma"
        },
        {
         "k": "FIC/BIC研判",
         "v": "BIC：头对头击败伊布替尼(ALPINE)，全球BTK份额第一；已验证的全球化商业资产"
        },
        {
         "k": "BD潜力/交易",
         "v": "自主全球化标杆：美国市场113.9亿元(2026H1)；无需BD，自建海外商业团队"
        },
        {
         "k": "商业化空间（研判）",
         "v": "2025全年全球销售280.67亿元；BTK全球市场超百亿美元，仍在放量（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06844122"
        },
        {
         "k": "结论",
         "v": "国产创新药商业化天花板"
        },
        {
         "k": "来源",
         "v": "百济财报/ClinicalTrials.gov｜置信度100%"
        }
       ]
      },
      {
       "title": "舒沃替尼",
       "subtitle": "迪哲医药 · EGFR exon20 插入突变抑制剂",
       "tone": "FIC细分市场龙头",
       "fields": [
        {
         "k": "适应症",
         "v": "EGFR exon20插入突变非小细胞肺癌"
        },
        {
         "k": "临床进度",
         "v": "已上市(中国/美国)+III期（P3，登记17项 / III期2项）"
        },
        {
         "k": "关键数据读出",
         "v": "一线适应症III期主要完成2026-01/2029-09；美国已获批；未来III期：2026-01-16 Non-small Cell Lung Ca；2029-09 Non-Small Cell Lung Ca"
        },
        {
         "k": "FIC/BIC研判",
         "v": "FIC潜力：全球首个获批治疗EGFR exon20插入NSCLC的口服TKI（研判）"
        },
        {
         "k": "BD潜力/交易",
         "v": "美国自主获批，海外商业化已启动；BD潜力取决于一线数据"
        },
        {
         "k": "商业化空间（研判）",
         "v": "EGFR exon20为差异化细分市场，全球峰值数亿美元级（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06857878"
        },
        {
         "k": "结论",
         "v": "FIC细分市场龙头"
        },
        {
         "k": "来源",
         "v": "迪哲公告/ClinicalTrials.gov｜置信度90%"
        }
       ]
      },
      {
       "title": "戈利昔替尼",
       "subtitle": "迪哲医药 · JAK1 抑制剂",
       "tone": "FIC罕见病资产",
       "fields": [
        {
         "k": "适应症",
         "v": "外周T细胞淋巴瘤(PTCL)等"
        },
        {
         "k": "临床进度",
         "v": "已上市+III期扩展（P3，登记42项 / III期5项）"
        },
        {
         "k": "关键数据读出",
         "v": "III期主要完成2027-11至2028-12；未来III期：2026-06-27 Lymphohistiocytosis, H；2027-01-01 Lymphohistiocytosis；2027-11-30 Peripheral T-cell Lymp"
        },
        {
         "k": "FIC/BIC研判",
         "v": "FIC：全球首个获批PTCL的JAK1抑制剂（研判）"
        },
        {
         "k": "BD潜力/交易",
         "v": "海外权益合作潜力；PTCL为罕见病，BD吸引力取决于适应症扩展"
        },
        {
         "k": "商业化空间（研判）",
         "v": "PTCL市场规模有限，扩展至自免等领域才有更大空间（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06261236"
        },
        {
         "k": "结论",
         "v": "FIC罕见病资产"
        },
        {
         "k": "来源",
         "v": "迪哲公告/ClinicalTrials.gov｜置信度90%"
        }
       ]
      },
      {
       "title": "奥雷巴替尼",
       "subtitle": "亚盛医药 · BCR-ABL 三代TKI",
       "tone": "出海验证的三代TKI",
       "fields": [
        {
         "k": "适应症",
         "v": "慢性粒细胞白血病(CML，含T315I突变)"
        },
        {
         "k": "临床进度",
         "v": "已上市+全球III期（P3，登记39项 / III期5项）"
        },
        {
         "k": "关键数据读出",
         "v": "全球III期主要完成2027-03至2029-12；未来III期：2027-03-31 GIST；2027-06-30 Chronic Myeloid Leukem；2027-12-31 Ph+ ALL"
        },
        {
         "k": "FIC/BIC研判",
         "v": "BIC潜力：三代TKI，对T315I突变有效；已授权武田海外权益"
        },
        {
         "k": "BD潜力/交易",
         "v": "已授权武田(总额超10亿美元)；2026年亚盛市值过百亿，管线受认可"
        },
        {
         "k": "商业化空间（研判）",
         "v": "CML市场稳定，三代TKI为刚性需求（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06679458"
        },
        {
         "k": "结论",
         "v": "出海验证的三代TKI"
        },
        {
         "k": "来源",
         "v": "亚盛公告/ClinicalTrials.gov｜置信度90%"
        }
       ]
      },
      {
       "title": "伏美替尼",
       "subtitle": "艾力斯 · EGFR 三代TKI",
       "tone": "盈利型单品龙头",
       "fields": [
        {
         "k": "适应症",
         "v": "EGFR突变非小细胞肺癌(一线/二线)；exon20插入"
        },
        {
         "k": "临床进度",
         "v": "已上市+III期扩展（P3，登记83项 / III期6项）"
        },
        {
         "k": "关键数据读出",
         "v": "多项III期主要完成2026-10至2026-12；未来III期：2026-10-06 Metastatic Non-Small C；2026-12 Non-small Cell Lung Ca；2026-12-31 Advanced or Metastatic"
        },
        {
         "k": "FIC/BIC研判",
         "v": "me-better：三代EGFR TKI，脑转移疗效突出（研判）"
        },
        {
         "k": "BD潜力/交易",
         "v": "艾力斯凭伏美替尼2025年归母净利超20亿元；海外授权潜力待观察"
        },
        {
         "k": "商业化空间（研判）",
         "v": "EGFR突变NSCLC为大适应症；2025年销售额量级数十亿元（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06706848"
        },
        {
         "k": "结论",
         "v": "盈利型单品龙头"
        },
        {
         "k": "来源",
         "v": "艾力斯财报/ClinicalTrials.gov｜置信度90%"
        }
       ]
      },
      {
       "title": "阿美替尼",
       "subtitle": "豪森药业(翰森) · EGFR 三代TKI",
       "tone": "三代EGFR先发者",
       "fields": [
        {
         "k": "适应症",
         "v": "EGFR突变非小细胞肺癌"
        },
        {
         "k": "临床进度",
         "v": "已上市+多项III期（P3，登记92项 / III期18项）"
        },
        {
         "k": "关键数据读出",
         "v": "III期主要完成2026-05至2032-11；未来III期：2026-05 Non-small Cell Lung Ca；2028-12-31 Brain Metastases；2032-11 Non-small Cell Lung Ca"
        },
        {
         "k": "FIC/BIC研判",
         "v": "国产首个三代EGFR TKI；me-too/me-better（研判）"
        },
        {
         "k": "BD潜力/交易",
         "v": "翰森制药管线出海活跃；阿美替尼海外拓展潜力"
        },
        {
         "k": "商业化空间（研判）",
         "v": "EGFR NSCLC大市场，国内放量为主（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06807423"
        },
        {
         "k": "结论",
         "v": "三代EGFR先发者"
        },
        {
         "k": "来源",
         "v": "翰森公告/ClinicalTrials.gov｜置信度90%"
        }
       ]
      },
      {
       "title": "CM310(司普奇拜单抗)",
       "subtitle": "康诺亚 · IL-4Rα 单抗",
       "tone": "自免重磅炸弹候选",
       "fields": [
        {
         "k": "适应症",
         "v": "中重度特应性皮炎、哮喘、慢性鼻窦炎伴鼻息肉"
        },
        {
         "k": "临床进度",
         "v": "已上市(AD)+III期扩展（P3，登记31项 / III期7项）"
        },
        {
         "k": "关键数据读出",
         "v": "III期主要完成2026-08至2032-05；未来III期：2026-08-30 Atopic Dermatitis；2032-04-29 Chronic Obstructive Pu；2032-05 Moderate to Severe Ast"
        },
        {
         "k": "FIC/BIC研判",
         "v": "国产首个IL-4Rα单抗，对标赛诺菲度普利尤单抗(达必妥)；me-better定价优势（研判）"
        },
        {
         "k": "BD潜力/交易",
         "v": "自免大单品，海外权益合作潜力高"
        },
        {
         "k": "商业化空间（研判）",
         "v": "度普利尤单抗全球年销超百亿美元；IL-4Rα为中国自免最大单品赛道（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06172940"
        },
        {
         "k": "结论",
         "v": "自免重磅炸弹候选"
        },
        {
         "k": "来源",
         "v": "康诺亚公告/ClinicalTrials.gov｜置信度90%"
        }
       ]
      },
      {
       "title": "RC148",
       "subtitle": "荣昌生物 · PD-1/VEGF 双抗(疑)",
       "tone": "BD驱动扭亏的新资产",
       "fields": [
        {
         "k": "适应症",
         "v": "实体瘤(具体适应症以临床登记为准)"
        },
        {
         "k": "临床进度",
         "v": "I/II期为主，含III期（P3，登记10项 / III期4项）"
        },
        {
         "k": "关键数据读出",
         "v": "III期主要完成2027-12至2031-04；未来III期：2027-05-12 Colorectal (Colon or R；2027-12-31 Non-Small Cell Lung Ca；2030-04-30 Advanced Gastric or Ga"
        },
        {
         "k": "FIC/BIC研判",
         "v": "早期资产，FIC/BIC待数据验证（研判）"
        },
        {
         "k": "BD潜力/交易",
         "v": "2026年已授权艾伯维，技术授权收入大幅增加，助荣昌前三季度扭亏为盈"
        },
        {
         "k": "商业化空间（研判）",
         "v": "双抗赛道拥挤，价值取决于差异化数据（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06856418"
        },
        {
         "k": "结论",
         "v": "BD驱动扭亏的新资产"
        },
        {
         "k": "来源",
         "v": "荣昌三季报/ClinicalTrials.gov｜置信度85%"
        }
       ]
      },
      {
       "title": "替雷利珠单抗(百泽安)",
       "subtitle": "百济神州 · PD-1 单抗",
       "tone": "成熟PD-1现金牛",
       "fields": [
        {
         "k": "适应症",
         "v": "多适应症(肺癌、肝癌、胃癌等)"
        },
        {
         "k": "临床进度",
         "v": "全球上市，广泛III期（P3，登记881项 / III期88项）"
        },
        {
         "k": "关键数据读出",
         "v": "登记881项研究、III期88项；适应症持续扩展；未来III期：2027-01-30 Lung Cancer (NSCLC)；2028-10 Head and Neck Squamous；2030-12 Advanced or Metastatic"
        },
        {
         "k": "FIC/BIC研判",
         "v": "me-too PD-1，差异化在海外获批广度；已授权诺华海外权益"
        },
        {
         "k": "BD潜力/交易",
         "v": "2021年授权诺华，首付6.5亿美元；海外多适应症获批"
        },
        {
         "k": "商业化空间（研判）",
         "v": "PD-1赛道高度拥挤，国内价格战压力；海外分成提供增量（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06763449"
        },
        {
         "k": "结论",
         "v": "成熟PD-1现金牛"
        },
        {
         "k": "来源",
         "v": "百济财报/ClinicalTrials.gov｜置信度100%"
        }
       ]
      },
      {
       "title": "信迪利单抗(达伯舒)",
       "subtitle": "信达生物 · PD-1 单抗",
       "tone": "成熟PD-1+平台型BD",
       "fields": [
        {
         "k": "适应症",
         "v": "多适应症(肺癌、肝癌、胃癌等)"
        },
        {
         "k": "临床进度",
         "v": "已上市，广泛III期（P3，登记790项 / III期66项）"
        },
        {
         "k": "关键数据读出",
         "v": "登记790项研究、III期66项；III期主要完成2026-06至2027-12；未来III期：2026-06-01 Gastric Neoplasm；2027-12 Locally Advanced Gastr；2027-12-31 Early Low Rectal Cance"
        },
        {
         "k": "FIC/BIC研判",
         "v": "me-too PD-1，医保准入领先；与礼来合作历史"
        },
        {
         "k": "BD潜力/交易",
         "v": "早期授权礼来；信达2026年与礼来88.5亿美元早期研发合作、与武田114亿美元Co-Co合作"
        },
        {
         "k": "商业化空间（研判）",
         "v": "PD-1国内价格承压；信达靠管线组合+BD驱动（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06712042"
        },
        {
         "k": "结论",
         "v": "成熟PD-1+平台型BD"
        },
        {
         "k": "来源",
         "v": "信达公告/ClinicalTrials.gov｜置信度100%"
        }
       ]
      },
      {
       "title": "卡瑞利珠单抗(艾瑞卡)",
       "subtitle": "恒瑞医药 · PD-1 单抗",
       "tone": "成熟PD-1现金牛",
       "fields": [
        {
         "k": "适应症",
         "v": "多适应症(肝癌、肺癌、食管癌等)"
        },
        {
         "k": "临床进度",
         "v": "已上市，广泛III期（P3，登记658项 / III期59项）"
        },
        {
         "k": "关键数据读出",
         "v": "登记658项研究、III期59项；III期主要完成2026-03至2027-05；未来III期：2026-03-01 Non-Small-Cell Lung Ca；2026-06-30 Unresectable Hepatocel；2026-07-01 Hepatocellular Carcino"
        },
        {
         "k": "FIC/BIC研判",
         "v": "me-too PD-1，肝细胞癌一线优势；RCCEP反应性皮肤毛细血管增生为特色不良事件（研判）"
        },
        {
         "k": "BD潜力/交易",
         "v": "未单独出海；恒瑞以平台BD为主(BMS 152亿、GSK 125亿)"
        },
        {
         "k": "商业化空间（研判）",
         "v": "PD-1国内价格战；恒瑞靠创新药组合+BD对冲（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06654413"
        },
        {
         "k": "结论",
         "v": "成熟PD-1现金牛"
        },
        {
         "k": "来源",
         "v": "恒瑞公告/ClinicalTrials.gov｜置信度100%"
        }
       ]
      },
      {
       "title": "安罗替尼(福可维)",
       "subtitle": "中国生物制药(正大天晴) · 多靶点VEGFR/FGFR/PDGFR TKI",
       "tone": "成熟多靶点TKI",
       "fields": [
        {
         "k": "适应症",
         "v": "非小细胞肺癌、软组织肉瘤、甲状腺癌等"
        },
        {
         "k": "临床进度",
         "v": "已上市，广泛III期联合治疗（P3，登记535项 / III期50项）"
        },
        {
         "k": "关键数据读出",
         "v": "登记535项研究、III期50项；联合免疫治疗为扩展方向；未来III期：2026-09 Small Cell Lung Cancer；2032-12-31 Nasopharyngeal Carcino"
        },
        {
         "k": "FIC/BIC研判",
         "v": "多靶点抗血管生成TKI，联合PD-1策略独特（研判）"
        },
        {
         "k": "BD潜力/交易",
         "v": "未单独出海；中国生物制药管线以国内为主"
        },
        {
         "k": "商业化空间（研判）",
         "v": "多适应症放量，集采/医保谈判价格压力（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06725901"
        },
        {
         "k": "结论",
         "v": "成熟多靶点TKI"
        },
        {
         "k": "来源",
         "v": "中国生物制药财报/ClinicalTrials.gov｜置信度100%"
        }
       ]
      },
      {
       "title": "阿得贝利单抗(艾瑞利)",
       "subtitle": "恒瑞医药 · PD-L1 单抗",
       "tone": "SCLC差异化PD-L1",
       "fields": [
        {
         "k": "适应症",
         "v": "广泛期小细胞肺癌一线等"
        },
        {
         "k": "临床进度",
         "v": "已上市+III期（P3，登记315项 / III期21项）"
        },
        {
         "k": "关键数据读出",
         "v": "登记315项研究、III期21项；III期主要完成2029-2030；未来III期：2026-10 Advanced Hepatocellula；2026-10-15 Neoadjuvant Therapy；2027-08-01 Limited Stage Small Ce"
        },
        {
         "k": "FIC/BIC研判",
         "v": "国产PD-L1，SCLC一线差异化（研判）"
        },
        {
         "k": "BD潜力/交易",
         "v": "未单独出海；恒瑞平台BD为主"
        },
        {
         "k": "商业化空间（研判）",
         "v": "PD-L1市场小于PD-1，SCLC细分差异化（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06648681"
        },
        {
         "k": "结论",
         "v": "SCLC差异化PD-L1"
        },
        {
         "k": "来源",
         "v": "恒瑞公告/ClinicalTrials.gov｜置信度90%"
        }
       ]
      },
      {
       "title": "多纳非尼(泽普生)",
       "subtitle": "泽璟制药 · 多靶点VEGFR/PDGFR TKI",
       "tone": "肝癌一线me-better",
       "fields": [
        {
         "k": "适应症",
         "v": "肝细胞癌一线等"
        },
        {
         "k": "临床进度",
         "v": "已上市（P3，登记77项 / III期4项）"
        },
        {
         "k": "关键数据读出",
         "v": "登记77项研究、III期4项；未来III期：—"
        },
        {
         "k": "FIC/BIC研判",
         "v": "me-better索拉非尼(DFL)，肝癌一线国产（研判）"
        },
        {
         "k": "BD潜力/交易",
         "v": "未出海；泽璟2026前三季度扭亏为盈(BD收入+商业化)"
        },
        {
         "k": "商业化空间（研判）",
         "v": "肝癌一线市场竞争激烈(仑伐替尼/信迪利+贝伐)（研判）"
        },
        {
         "k": "代表NCT",
         "v": "NCT06245001"
        },
        {
         "k": "结论",
         "v": "肝癌一线me-better"
        },
        {
         "k": "来源",
         "v": "泽璟财报/ClinicalTrials.gov｜置信度85%"
        }
       ]
      }
     ],
     "note": "来源：ClinicalTrials.gov API、公司公告、WCLC/柳叶刀/学术会议；研判字段为基于公开资料的分析，非公司披露，不构成投资建议。"
    },
    {
     "type": "table",
     "title": "管线关键指标速览",
     "subtitle": "登记数与III期读出（真实数据）",
     "columns": [
      {
       "key": "drug",
       "label": "资产",
       "align": "left"
      },
      {
       "key": "co",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "phase",
       "label": "阶段",
       "align": "left"
      },
      {
       "key": "ct_total",
       "label": "登记总数",
       "unit": "项"
      },
      {
       "key": "ct_phase3",
       "label": "III期",
       "unit": "项"
      },
      {
       "key": "next",
       "label": "最近III期读出",
       "align": "left"
      },
      {
       "key": "verdict",
       "label": "研判结论",
       "align": "left"
      }
     ],
     "rows": [
      {
       "drug": "依沃西单抗(AK112)",
       "co": "康方生物",
       "phase": "P3",
       "ct_total": 145,
       "ct_phase3": 10,
       "next": "2027-05 Non-Small Cell Lung ",
       "verdict": "核心资产，国产FIC出海标杆"
      },
      {
       "drug": "芦康沙妥珠单抗(SKB264/sac-TMT)",
       "co": "科伦博泰",
       "phase": "P3",
       "ct_total": 70,
       "ct_phase3": 3,
       "next": "2029-01-12 Non-small Cell Lung ",
       "verdict": "ADC平台核心资产"
      },
      {
       "drug": "HRS-9531",
       "co": "恒瑞医药",
       "phase": "P3",
       "ct_total": 34,
       "ct_phase3": 9,
       "next": "2026-01-21 Diabetes Mellitus, T",
       "verdict": "代谢管线重磅储备"
      },
      {
       "drug": "SSGJ-707",
       "co": "三生制药/三生国健",
       "phase": "P3",
       "ct_total": 11,
       "ct_phase3": 1,
       "next": "2026-02-01 Advanced Non-Small C",
       "verdict": "BD价值已兑现， awaiting全球III期"
      },
      {
       "drug": "泽布替尼(百悦泽)",
       "co": "百济神州",
       "phase": "P3",
       "ct_total": 246,
       "ct_phase3": 18,
       "next": "2026-12-31 B-cell Malignancies",
       "verdict": "国产创新药商业化天花板"
      },
      {
       "drug": "舒沃替尼",
       "co": "迪哲医药",
       "phase": "P3",
       "ct_total": 17,
       "ct_phase3": 2,
       "next": "2026-01-16 Non-small Cell Lung ",
       "verdict": "FIC细分市场龙头"
      },
      {
       "drug": "戈利昔替尼",
       "co": "迪哲医药",
       "phase": "P3",
       "ct_total": 42,
       "ct_phase3": 5,
       "next": "2026-06-27 Lymphohistiocytosis,",
       "verdict": "FIC罕见病资产"
      },
      {
       "drug": "奥雷巴替尼",
       "co": "亚盛医药",
       "phase": "P3",
       "ct_total": 39,
       "ct_phase3": 5,
       "next": "2027-03-31 GIST",
       "verdict": "出海验证的三代TKI"
      },
      {
       "drug": "伏美替尼",
       "co": "艾力斯",
       "phase": "P3",
       "ct_total": 83,
       "ct_phase3": 6,
       "next": "2026-10-06 Metastatic Non-Small",
       "verdict": "盈利型单品龙头"
      },
      {
       "drug": "阿美替尼",
       "co": "豪森药业(翰森)",
       "phase": "P3",
       "ct_total": 92,
       "ct_phase3": 18,
       "next": "2026-05 Non-small Cell Lung ",
       "verdict": "三代EGFR先发者"
      },
      {
       "drug": "CM310(司普奇拜单抗)",
       "co": "康诺亚",
       "phase": "P3",
       "ct_total": 31,
       "ct_phase3": 7,
       "next": "2026-08-30 Atopic Dermatitis",
       "verdict": "自免重磅炸弹候选"
      },
      {
       "drug": "RC148",
       "co": "荣昌生物",
       "phase": "P3",
       "ct_total": 10,
       "ct_phase3": 4,
       "next": "2027-05-12 Colorectal (Colon or",
       "verdict": "BD驱动扭亏的新资产"
      },
      {
       "drug": "替雷利珠单抗(百泽安)",
       "co": "百济神州",
       "phase": "P3",
       "ct_total": 881,
       "ct_phase3": 88,
       "next": "2027-01-30 Lung Cancer (NSCLC)",
       "verdict": "成熟PD-1现金牛"
      },
      {
       "drug": "信迪利单抗(达伯舒)",
       "co": "信达生物",
       "phase": "P3",
       "ct_total": 790,
       "ct_phase3": 66,
       "next": "2026-06-01 Gastric Neoplasm",
       "verdict": "成熟PD-1+平台型BD"
      },
      {
       "drug": "卡瑞利珠单抗(艾瑞卡)",
       "co": "恒瑞医药",
       "phase": "P3",
       "ct_total": 658,
       "ct_phase3": 59,
       "next": "2026-03-01 Non-Small-Cell Lung ",
       "verdict": "成熟PD-1现金牛"
      },
      {
       "drug": "安罗替尼(福可维)",
       "co": "中国生物制药(正大天晴)",
       "phase": "P3",
       "ct_total": 535,
       "ct_phase3": 50,
       "next": "2026-09 Small Cell Lung Canc",
       "verdict": "成熟多靶点TKI"
      },
      {
       "drug": "阿得贝利单抗(艾瑞利)",
       "co": "恒瑞医药",
       "phase": "P3",
       "ct_total": 315,
       "ct_phase3": 21,
       "next": "2026-10 Advanced Hepatocellu",
       "verdict": "SCLC差异化PD-L1"
      },
      {
       "drug": "多纳非尼(泽普生)",
       "co": "泽璟制药",
       "phase": "P3",
       "ct_total": 77,
       "ct_phase3": 4,
       "next": "—",
       "verdict": "肝癌一线me-better"
      }
     ],
     "note": "来源：ClinicalTrials.gov API v2，检索2026-12-12。读出时间为登记的主要完成日，可能调整。"
    },
    {
     "type": "viewpoint",
     "tag": "研判框架",
     "sub": "如何评估管线价值",
     "items": [
      {
       "tag": "FIC/BIC",
       "html": "<b>FIC</b>=first-in-class首创新药（如依沃西全球首个PD-1/VEGF双抗）；<b>BIC</b>=best-in-class同类最优。需以头对头数据与同类竞品比较验证，研判不等于已证实。"
      },
      {
       "tag": "读出时间",
       "html": "以ClinicalTrials.gov「主要完成日」为数据读出线索，<b>非确定日期</b>，会因入组/调整变更；以公司公告最终确认为准。"
      },
      {
       "tag": "商业化空间",
       "html": "以对标品种全球销售额与适应症人群估算，为研判值；峰值销售×成功概率×折现为rNPV框架，本站不编造NPV数值。"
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
    "lead": "审批数据取自NMPA官网原始条目；行业统计取自国家药监局/新华社/中国政府网。"
   },
   "blocks": [
    {
     "type": "table",
     "title": "创新药获批与行业统计（官方口径）",
     "subtitle": "2024-2026",
     "columns": [
      {
       "key": "item",
       "label": "指标",
       "align": "left"
      },
      {
       "key": "value",
       "label": "数值",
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
       "item": "2024年1类创新药获批",
       "value": "48个",
       "src": "国家药监局"
      },
      {
       "item": "2025年1类创新药获批",
       "value": "76个（47化药+23生物制品+6中药）",
       "src": "国家药监局/中国政府网"
      },
      {
       "item": "2025年获批化药中国产占比",
       "value": "80.85%（38/47）",
       "src": "国家药监局"
      },
      {
       "item": "2026年创新药获批",
       "value": "59个（截至9月）",
       "src": "国家药监局 2026-09-14"
      },
      {
       "item": "2026年创新医疗器械获批",
       "value": "51个",
       "src": "国家药监局 2026-09-14"
      },
      {
       "item": "2026年首创新药（新机制/新靶点）",
       "value": "13个",
       "src": "国家药监局"
      },
      {
       "item": "2025年CDE受理注册申请",
       "value": "20149件（+3%）",
       "src": "2025年度药品审评报告"
      }
     ],
     "note": "来源：NMPA官网、中国政府网、新华社；均为公开统计。"
    },
    {
     "type": "grid2",
     "blocks": [
      {
       "type": "chart",
       "id": "approve",
       "title": "中国创新药获批数量",
       "subtitle": "2024/2025/2026(截至9月)",
       "height": 340,
       "x": [
        "2024",
        "2025",
        "2026(至9月)"
       ],
       "series": [
        {
         "name": "1类创新药获批",
         "type": "bar",
         "data": [
          48,
          76,
          59
         ],
         "color": "#c8322b",
         "barWidth": "46%"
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
         "2026至9月",
         59
        ]
       ],
       "note": "来源：中国政府网/人民日报（2025年76、2024年48）；NMPA（2026年59个）。"
      },
      {
       "type": "viewpoint",
       "tag": "审批研判",
       "sub": "从数量到质量",
       "items": [
        {
         "tag": "审评加速",
         "html": "2026年59个创新药+51个器械获批，审评改革加快上市速度（NMPA 2026-09-14）。"
        },
        {
         "tag": "首创新药",
         "html": "2026年13个新机制新靶点首创新药、一批全球首发产品，创新质量提升（NMPA）。"
        },
        {
         "tag": "出海关联",
         "html": "获批创新药中2025年超一半授权时处于临床前/I期，早期资产受MNC青睐（新华社）。"
        }
       ]
      }
     ]
    },
    {
     "type": "prose",
     "title": "审批数据源说明（免费源口径）",
     "html": "<p>FDA PDUFA目标日需逐笔核对<a href=\"https://www.accessdata.fda.gov/scripts/cder/daf/\" target=\"_blank\" rel=\"noopener\">Drugs@FDA</a>审评文件；本站<b>不填入未核验的示例PDUFA日期</b>。</p><p>付费审批数据库（医药魔方/Insight）已由NMPA官网+ClinicalTrials.gov+公司公告替代。</p>"
    }
   ]
  },
  {
   "id": "bd",
   "label": "出海BD",
   "hero": {
    "eyebrow": "LICENSE-OUT TRACKER",
    "title": "创新药出海 <em>BD授权与里程碑拆解</em>",
    "lead": "交易来自<b>公司公告或权威媒体转引公告</b>，首付款/里程碑为美元。<b>每笔交易拆解首付款、研发/销售里程碑与关键节点状态</b>；传闻一律不录入。"
   },
   "blocks": [
    {
     "type": "chart",
     "id": "bdupfront",
     "title": "代表性交易首付款",
     "subtitle": "亿美元，公司公告口径",
     "height": 340,
     "x": [
      "石药集团",
      "恒瑞医药",
      "三生制药/三生国健",
      "康方生物",
      "恒瑞医药",
      "科伦博泰",
      "百利天恒/SystImmune",
      "信达生物",
      "信达生物",
      "信达生物",
      "恒瑞医药",
      "舶望制药",
      "石药集团"
     ],
     "series": [
      {
       "name": "首付款",
       "type": "bar",
       "data": [
        12.0,
        6.0,
        12.5,
        5.0,
        3.0,
        1.75,
        8.0,
        0,
        0,
        6.5,
        5.0,
        3.45,
        0.3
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
       "石药集团",
       12.0
      ],
      [
       "恒瑞医药",
       6.0
      ],
      [
       "三生制药/三生国健",
       12.5
      ],
      [
       "康方生物",
       5.0
      ],
      [
       "恒瑞医药",
       3.0
      ],
      [
       "科伦博泰",
       1.75
      ],
      [
       "百利天恒/SystImmune",
       8.0
      ],
      [
       "信达生物",
       null
      ],
      [
       "信达生物",
       null
      ],
      [
       "信达生物",
       6.5
      ],
      [
       "恒瑞医药",
       5.0
      ],
      [
       "舶望制药",
       3.45
      ],
      [
       "石药集团",
       0.3
      ]
     ],
     "note": "来源：公司公告/权威媒体；单位：亿美元；未披露首付款的交易按0展示，详见表格。"
    },
    {
     "type": "milestone",
     "title": "BD交易里程碑节点拆解",
     "subtitle": "首付款 → 研发里程碑 → 销售里程碑 → 销售提成；含节点状态与置信度",
     "deals": [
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
       "conf": 100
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
       "conf": 100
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
       "conf": 100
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
       "conf": 100
      },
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
       "conf": 100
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
       "conf": 100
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
       "conf": 85
      }
     ],
     "note": "来源：公司公告/新华社/经济观察报/观察者网。里程碑金额为潜在上限，需按临床/审批/销售进度兑现；未披露金额者留空，不臆测。"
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
      }
     ],
     "rows": [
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
       "conf": 100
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
       "conf": 100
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
       "conf": 100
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
       "conf": 100
      },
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
       "conf": 100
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
       "conf": 100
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
       "conf": 85
      }
     ],
     "note": "来源：公司公告/权威媒体。未披露字段留空（显示—）。Total为潜在上限，非已实现收入。"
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
       "html": "首付款是真金白银：石药12亿美元(2026-05-29到账)、三生12.5亿美元、百利天恒8亿美元，均来自公告。"
      },
      {
       "tag": "里程碑",
       "html": "潜在总额需按临床/销售进度兑现；石药185亿美元中研发里程碑35亿、销售里程碑138亿，节点拆解见上。"
      },
      {
       "tag": "行业量级",
       "html": "2025年License-out总额超<b>1300亿美元/超150笔</b>（中国政府网），占全球49%首超美国。"
      }
     ]
    }
   ]
  },
  {
   "id": "usma",
   "label": "美股并购",
   "hero": {
    "eyebrow": "US PHARMA M&A / BD",
    "title": "美股医药板块 <em>大型BD与收购</em>",
    "lead": "2025年全球医药并购支出同比<b>+99%至2570亿美元</b>，9笔超百亿美元（IQVIA）。专利悬崖（2030年前约3000亿美元药品失去保护）驱动MNC以并购补管线，为中国创新药BD提供持续需求端支撑。"
   },
   "blocks": [
    {
     "type": "chart",
     "id": "usma",
     "title": "2025年大型并购交易金额",
     "subtitle": "亿美元，公告口径",
     "height": 380,
     "x": [
      "默克",
      "强生",
      "辉瑞",
      "赛默飞",
      "诺华",
      "Genmab",
      "罗氏",
      "赛诺菲",
      "默克",
      "GSK",
      "艾伯维",
      "礼来",
      "默克",
      "阿斯利康",
      "Jazz",
      "诺华",
      "强生",
      "罗氏",
      "Novo"
     ],
     "series": [
      {
       "name": "交易金额",
       "type": "bar",
       "data": [
        92.0,
        30.5,
        100.0,
        94.0,
        120.0,
        80.0,
        35.0,
        95.0,
        100.0,
        20.0,
        21.0,
        13.0,
        39.0,
        10.0,
        9.35,
        31.0,
        146.0,
        15.0,
        165.0
       ],
       "color": "#8a4a8a",
       "barWidth": "52%"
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
       "Genmab",
       80.0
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
     "note": "来源：科学网《2025医药与生物科技并购盘点》/IQVIA；金额为公告口径（含CVR/Earn-out上限）。"
    },
    {
     "type": "table",
     "title": "2025-2026美股医药大型收购",
     "subtitle": "按金额排序的研发导向并购",
     "columns": [
      {
       "key": "date",
       "label": "公告日期",
       "align": "left"
      },
      {
       "key": "acq",
       "label": "收购方",
       "align": "left"
      },
      {
       "key": "target",
       "label": "被收购方",
       "align": "left"
      },
      {
       "key": "amount",
       "label": "交易金额",
       "unit": "亿$",
       "digits": 1
      },
      {
       "key": "asset",
       "label": "核心资产",
       "align": "left"
      },
      {
       "key": "focus",
       "label": "领域",
       "align": "left"
      }
     ],
     "rows": [
      {
       "date": "2024-12",
       "acq": "Novo Holdings",
       "target": "Catalent",
       "amount": 165.0,
       "asset": "CDMO生产设施",
       "focus": "CXO/产能",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-01-13",
       "acq": "强生 J&J",
       "target": "Intra-Cellular Therapies",
       "amount": 146.0,
       "asset": "Caplyta(lumateperone,精神分裂症)",
       "focus": "神经/精神",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-10-26",
       "acq": "诺华 Novartis",
       "target": "Avidity Biosciences",
       "amount": 120.0,
       "asset": "RNA疗法(罕见神经肌肉病)",
       "focus": "罕见病/RNA",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-11-07",
       "acq": "辉瑞 Pfizer",
       "target": "Metsera",
       "amount": 100.0,
       "asset": "早期GLP-1/amylin(肥胖)",
       "focus": "减重",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-07-09",
       "acq": "默克 Merck & Co.",
       "target": "Verona Pharma",
       "amount": 100.0,
       "asset": "Ohtuvayre(ensifentrine,COPD)",
       "focus": "呼吸",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-07-18",
       "acq": "赛诺菲 Sanofi",
       "target": "Blueprint Medicines",
       "amount": 95.0,
       "asset": "Ayvakit(avapritinib,GIST)",
       "focus": "罕见病/肿瘤",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-10-29",
       "acq": "赛默飞 Thermo Fisher",
       "target": "Clario Holdings",
       "amount": 94.0,
       "asset": "临床试验终点数据分析服务",
       "focus": "CRO/数字化",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-11-19",
       "acq": "默克 Merck",
       "target": "Cidara Therapeutics",
       "amount": 92.0,
       "asset": "CD388(流感抗病毒,晚期)",
       "focus": "抗感染",
       "conf": 100,
       "src": "科学网2025并购盘点"
      },
      {
       "date": "2025-09-29",
       "acq": "Genmab",
       "target": "Merus",
       "amount": 80.0,
       "asset": "petosemtamab(EGFR×LGR5双抗,头颈癌)",
       "focus": "肿瘤/双抗",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-04-28",
       "acq": "默克 KGaA",
       "target": "SpringWorks Therapeutics",
       "amount": 39.0,
       "asset": "Ogsiveo(nirogacestat,罕见癌)",
       "focus": "罕见肿瘤",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-09-18",
       "acq": "罗氏 Roche",
       "target": "89bio",
       "amount": 35.0,
       "asset": "pegozafermin(MASH)",
       "focus": "代谢肝病",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-02-11",
       "acq": "诺华 Novartis",
       "target": "Anthos Therapeutics",
       "amount": 31.0,
       "asset": "心血管抗凝(中风预防)",
       "focus": "心血管",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-11-17",
       "acq": "强生 J&J",
       "target": "Halda Therapeutics",
       "amount": 30.5,
       "asset": "HLD-0915(RIPTAC,mCRPC)",
       "focus": "肿瘤/前列腺癌",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-06-30",
       "acq": "艾伯维 AbbVie",
       "target": "Capstan Therapeutics",
       "amount": 21.0,
       "asset": "tLNP平台/CPTX2309(CD19 CAR-T)",
       "focus": "自免/CAR-T",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-07-07",
       "acq": "GSK",
       "target": "Efimosfermin Alfa",
       "amount": 20.0,
       "asset": "FGF21(MASH)",
       "focus": "代谢肝病",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-01-08",
       "acq": "罗氏 Roche",
       "target": "Poseida Therapeutics",
       "amount": 15.0,
       "asset": "CAR-T(血液肿瘤)",
       "focus": "细胞疗法",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-06-17",
       "acq": "礼来 Lilly",
       "target": "Verve Therapeutics",
       "amount": 13.0,
       "asset": "VERVE-102(PCSK9基因编辑)",
       "focus": "心血管/基因编辑",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-03-17",
       "acq": "阿斯利康 AZ",
       "target": "EsoBiotec",
       "amount": 10.0,
       "asset": "体内CAR-T技术",
       "focus": "细胞疗法",
       "conf": 100,
       "src": "科学网2025-12"
      },
      {
       "date": "2025-03-05",
       "acq": "Jazz Pharmaceuticals",
       "target": "Chimerix",
       "amount": 9.35,
       "asset": "dordaviprone(罕见脑瘤)",
       "focus": "肿瘤",
       "conf": 100,
       "src": "科学网2025-12"
      }
     ],
     "note": "来源：科学网转载xtalks《Pharma and Biotech M&As in 2025 Roundup》。金额为公告口径，可能含或有价值权(CVR)。"
    },
    {
     "type": "viewpoint",
     "tag": "并购研判",
     "sub": "对中国的启示",
     "items": [
      {
       "tag": "需求端",
       "html": "MNC专利悬崖压力（2030年前3000亿美元药品到期）驱动外部补管线，<b>中国已成为全球重要授权来源</b>（天风证券）。"
      },
      {
       "tag": "赛道",
       "html": "2025并购聚焦肿瘤、神经、减重、RNA、细胞疗法；减重领域辉瑞100亿收购Metsera、罗氏35亿收购89bio。"
      },
      {
       "tag": "对比",
       "html": "美股并购以<b>收购公司</b>获取成熟/晚期资产为主；中国药企以<b>License-out早期管线</b>为主，交易结构演进至Co-Co/NewCo。"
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
       "date": "2025-10-27",
       "title": "第十一批集采开标",
       "desc": "遵循\"稳临床、保质量、防围标、反内卷\"",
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
       "desc": "新增药品谈判平均降价超60%",
       "impact": "以价换量",
       "conf": 90,
       "src": "中国政府网"
      },
      {
       "date": "2026-09-05",
       "title": "2026年医保谈判竞价启动",
       "desc": "基本医保+商保创新药双目录协商",
       "impact": "关键",
       "conf": 100,
       "src": "国家医保局/央视"
      },
      {
       "date": "2026-10-22",
       "title": "美国COINS Act拟限制对华生物医药投资",
       "desc": "拟纳入生物科技；12-7意见期结束；PhRMA反对",
       "impact": "出海不确定性",
       "conf": 100,
       "src": "美国财政部/观察者网"
      },
      {
       "date": "2026-11-14",
       "title": "2026版医保目录公布",
       "desc": "2027-01-01执行；药品总数3331个",
       "impact": "利好创新药",
       "conf": 100,
       "src": "国家医保局/央广网"
      },
      {
       "date": "2027-01-01",
       "title": "2026版医保目录执行（未来）",
       "desc": "新版目录正式生效",
       "impact": "待观察",
       "conf": 100,
       "src": "国家医保局"
      }
     ],
     "note": "来源：国家医保局官网、中国政府网、央广网、美国财政部；均为公开文件。"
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
     "type": "viewpoint",
     "tag": "政策研判",
     "sub": "从压制到中性偏暖",
     "items": [
      {
       "tag": "集采",
       "html": "第十一批集采规则强调<b>\"稳临床、保质量、防围标、反内卷\"</b>，价格压力趋于温和，但仿制药仍承压。"
      },
      {
       "tag": "医保",
       "html": "2025版新增114种、其中50种1类创新药；2026版已公布并将于2027-01-01执行，<b>创新药准入节奏稳定</b>。"
      },
      {
       "tag": "地缘",
       "html": "美国COINS Act拟限制对华生物医药投资，但PhRMA与患者组织反对；<b>已签约BD影响有限，NewCo模式中小Biotech承压</b>。"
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
    "lead": "米内/PDB为付费终端数据库，本站以<b>上市公司财报披露的产品收入</b>替代（免费、可核验），口径为公开财报，非样本医院推算。"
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
       "period": "2025全年",
       "co": "百济神州",
       "product": "泽布替尼全球",
       "sales": 280.67,
       "yoy": null,
       "scope": "公司财报"
      },
      {
       "period": "2026前三季",
       "co": "恒瑞医药",
       "product": "对外许可确认收入",
       "sales": 27.81,
       "yoy": 31.12,
       "scope": "公司三季报"
      }
     ],
     "note": "来源：百济神州/恒瑞财报公开报道；同比为公告披露值。"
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
     "note": "来源：百济神州半年报公开报道；2026Q2全球BTK份额34.06%，首超伊布替尼30.87%。"
    },
    {
     "type": "prose",
     "title": "付费源替代说明",
     "html": "<p>原规格中的<b>米内/PDB终端销售数据</b>为付费库。本站改用<b>上市公司财报披露的产品收入</b>（免费、可追溯至公告），并以公司整体营收/毛利率交叉验证。</p><p>局限：财报口径不提供样本医院市场份额与竞品份额堆叠；如需该颗粒度，请自行接入授权数据源。本站不以估算值冒充真实值。</p>"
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
     "title": "12家核心公司估值锚点",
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
       "html": "PE为负时估值失效，应转向<b>管线rNPV框架</b>：峰值销售×成功概率×折现；本站提供临床登记、深度管线与BD交易作为输入，不编造NPV数值。"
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
   "id": "news",
   "label": "行业新闻",
   "hero": {
    "eyebrow": "INDUSTRY NEWS",
    "title": "医药行业 <em>重要新闻</em>",
    "lead": "近期行业重要新闻：<b>地缘政策、出海数据、临床读出、BD交易、并购与业绩兑现</b>。每条附来源与日期，均为公开报道。"
   },
   "blocks": [
    {
     "type": "newscard",
     "title": "重要新闻速览",
     "subtitle": "按日期排序，含影响研判",
     "items": [
      {
       "date": "2026-12-11",
       "tag": "政策/地缘",
       "title": "美国拟限制对华生物医药投资，PhRMA与患者组织反对",
       "summary": "美国财政部10月22日发布COINS Act拟议规则，拟将生物科技(单抗、疫苗、细胞基因疗法等)纳入对外投资限制，12月7日公众意见期结束。PhRMA(辉瑞/强生/默沙东/BMS/礼来/诺华等)12月8日声明称过宽限制将阻碍美国获取中国科研成果、削弱竞争力；ACS CAN指出中国占全球在研创新药23%、2010年以来临床试验增长172%。默沙东CEO同期访华。",
       "impact": "对头部已签约BD影响有限，依赖NewCo出海的中小Biotech融资与全球化压力上升",
       "conf": 100,
       "src": "观察者网 2026-12-11"
      },
      {
       "date": "2026-11-18",
       "tag": "行业数据",
       "title": "2026年中国License-out逼近1300亿美元，首付款超2025全年",
       "summary": "据华福证券，截至2026-09-30中国License-out达156起、首付款74亿美元(超2025全年)、总额接近2025全年。医药魔方预测2026全年有望超1800亿美元。2025年首付款约70亿美元，超国内一级融资320亿元+IPO约300亿元，成创新药研发最大资金来源。",
       "impact": "BD现金流成为创新药业绩核心驱动，头部企业进入盈利兑现期",
       "conf": 100,
       "src": "时代周报/华福证券"
      },
      {
       "date": "2026-09-15",
       "tag": "临床数据",
       "title": "依沃西HARMONi-2头对头K药OS数据阳性：mOS 30.8 vs 22.6个月",
       "summary": "WCLC 2026公布：依沃西组mOS 30.8个月 vs 帕博利珠单抗22.6个月，HR=0.73，P=0.009；3年OS率45.0% vs 33.1%。11月HARMONi-3肺鳞癌PFS 10.4 vs 6.4个月。累计3项头对头III期PFS/OS双阳性。",
       "impact": "国产FIC双抗全球竞争力验证，康方/Summit海外价值重估",
       "conf": 100,
       "src": "南方都市报/WCLC 2026"
      },
      {
       "date": "2026-11-14",
       "tag": "政策",
       "title": "2026版国家医保目录公布，2027-01-01执行",
       "summary": "2026版医保目录公布，药品总数3331个，自2027-01-01执行。基本医保+商保创新药双目录协同，创新药准入节奏稳定。",
       "impact": "创新药以价换量确定性提升，商保为高价创新药提供支付补充",
       "conf": 100,
       "src": "国家医保局/央广网"
      },
      {
       "date": "2026-09-14",
       "tag": "审批",
       "title": "2026年59个创新药+51个创新器械获批，13个为首创新药",
       "summary": "国家药监局：2026年以来59个创新药、51个创新医疗器械获批上市，其中13个为新机制新靶点首创新药，一批重磅产品实现全球首发。",
       "impact": "审评加速+创新质量提升，利好管线兑现",
       "conf": 100,
       "src": "国家药监局/时代周报"
      },
      {
       "date": "2026-05-12",
       "tag": "BD",
       "title": "恒瑞与BMS达成152亿美元全球战略合作",
       "summary": "13款早期项目(4恒瑞肿瘤血液+4BMS免疫+5共研)；首付6亿美元+两笔周年付款3.5亿美元，潜在总额约152亿美元，2026Q3交割。恒瑞三季报确认对外许可收入27.81亿元(+31.12%)，收到现金43.43亿元。",
       "impact": "平台型BD成为恒瑞业绩第二增长曲线",
       "conf": 100,
       "src": "恒瑞公告/新华网"
      },
      {
       "date": "2026-01-30",
       "tag": "BD",
       "title": "石药与阿斯利康185亿美元长效多肽合作，创首付纪录",
       "summary": "首付12亿美元(创国产出海纪录)+研发里程碑35亿+销售里程碑138亿，含SYH2082(GLP-1/GIPR)等8个减重项目。5月29日首付到账；石药2025Q1收入-21.9%，恩必普专利悬崖倒逼转型。",
       "impact": "技术平台输出模式升级，石药创新转型获资金与时间窗口",
       "conf": 100,
       "src": "石药公告/每日经济新闻"
      },
      {
       "date": "2025-12",
       "tag": "BD",
       "title": "2025年中国创新药License-out占全球49%，首次超越美国",
       "summary": "2025年中国License-out总包1402.74亿美元(2017年仅25.62亿)，占全球49%首超美国登顶。麦肯锡：全球前十大MNC源自中国的授权交易比例从2023年15%升至2026H1约50%。",
       "impact": "中国成为全球创新药BD核心策源地",
       "conf": 100,
       "src": "经济观察报/麦肯锡"
      },
      {
       "date": "2025-12-09",
       "tag": "并购",
       "title": "2025全球医药并购总额2570亿美元，同比+99%，9笔超百亿",
       "summary": "IQVIA：2025年M&A支出激增99%至2570亿美元，9笔收购超100亿美元。代表：J&J 146亿收购Intra-Cellular、诺华120亿收购Avidity、辉瑞100亿收购Metsera、默克100亿收购Verona。专利悬崖(2030年前3000亿美元药品失去保护)驱动。",
       "impact": "MNC补管线需求旺盛，为中国创新药BD提供持续需求端支撑",
       "conf": 100,
       "src": "IQVIA/科学网"
      },
      {
       "date": "2026-Q3",
       "tag": "业绩",
       "title": "BD收入驱动创新药企扭亏：荣昌/石药创新/泽璟制药盈利",
       "summary": "2026前三季度，荣昌生物(艾伯维RC148授权)、石药创新(AZ多肽确认2.94亿美元)、泽璟制药等扭亏为盈；海思科、三生国健、诺诚健华营收净利快速增长。恒瑞对外许可确认收入27.81亿元(+31.12%)。",
       "impact": "BD收入+商业化落地双轮驱动，创新药进入业绩兑现期",
       "conf": 100,
       "src": "时代周报/公司三季报"
      }
     ],
     "note": "来源见每条新闻；影响研判为基于公开信息的分析，非投资建议。"
    },
    {
     "type": "viewpoint",
     "tag": "主线梳理",
     "sub": "新闻背后的三条主线",
     "items": [
      {
       "tag": "出海",
       "html": "2025年BD总额超1300亿美元占全球49%；2026前三季度约1300亿美元；恒瑞BMS 152亿、石药AZ 185亿等大单频发。"
      },
      {
       "tag": "临床",
       "html": "依沃西头对头K药OS阳性（30.8 vs 22.6月）、HARMONi-3肺鳞癌PFS阳性，国产FIC双抗获得高级别证据。"
      },
      {
       "tag": "地缘",
       "html": "美国COINS Act拟限制对华生医投资，PhRMA/患者组织反对；头部已签约BD影响有限，NewCo出海模式承压。"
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
       "title": "石药与阿斯利康签署185亿美元合作",
       "desc": "首付12亿美元，研发+销售里程碑173亿",
       "impact": "利好",
       "conf": 100,
       "src": "公司公告"
      },
      {
       "date": "2026-02",
       "title": "信达与礼来/辉瑞大额合作",
       "desc": "礼来最高88.5亿、辉瑞105亿(首付6.5亿)",
       "impact": "利好",
       "conf": 100,
       "src": "公司公告/新华社"
      },
      {
       "date": "2026-05-12",
       "title": "恒瑞与BMS达成152亿美元合作",
       "desc": "13款早期项目，首付6亿美元",
       "impact": "利好",
       "conf": 100,
       "src": "恒瑞公告"
      },
      {
       "date": "2026-05-29",
       "title": "石药收到12亿美元首付款",
       "desc": "AZ战略合作首付款到账",
       "impact": "现金兑现",
       "conf": 100,
       "src": "公司公告/证券时报"
      },
      {
       "date": "2026-09-15",
       "title": "WCLC 2026依沃西OS数据读出",
       "desc": "HARMONi-2 mOS 30.8 vs K药22.6月",
       "impact": "管线重估",
       "conf": 100,
       "src": "WCLC/南方都市报"
      },
      {
       "date": "2026-09-29",
       "title": "恒瑞HRS-1596授权诺和诺德",
       "desc": "首付3亿美元，总额最高26亿美元",
       "impact": "利好",
       "conf": 100,
       "src": "公司公告"
      },
      {
       "date": "2026-10-22",
       "title": "美国COINS Act拟限制对华生医投资",
       "desc": "12-7意见期结束，PhRMA反对",
       "impact": "出海不确定性",
       "conf": 100,
       "src": "美国财政部/观察者网"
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
       "date": "2026-11-30",
       "title": "HARMONi-3肺鳞癌PFS读出",
       "desc": "依沃西联合化疗10.4 vs K药6.4月",
       "impact": "管线重估",
       "conf": 100,
       "src": "Summit/行业报道"
      },
      {
       "date": "2026-12-11",
       "title": "PhRMA反对美国对华生医投资限制",
       "desc": "默沙东CEO同期访华",
       "impact": "边际缓和",
       "conf": 100,
       "src": "观察者网"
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
       "date": "2027-01",
       "title": "J.P. Morgan医疗健康大会(JPM 2027)",
       "desc": "1月中旬旧金山；BD密集窗口",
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
       "html": "III期主要终点达到/未达到，即时更新管线状态；以ClinicalTrials.gov与会议摘要为准。"
      },
      {
       "tag": "审批结果",
       "html": "NMPA/FDA获批或CRL当天更新；本站以NMPA官方条目为准。"
      },
      {
       "tag": "BD交易",
       "html": "公告发布即解析首付款/里程碑与节点；传闻不录入。"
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
         "html": "大额首付款兑现（石药12亿美元、三生12.5亿美元、百利天恒8亿美元），验证全球价值。"
        },
        {
         "tag": "临床",
         "html": "差异化管线阳性：依沃西HARMONi-2 OS 30.8 vs 22.6月、HARMONi-3 PFS 10.4 vs 6.4月。"
        },
        {
         "tag": "医保",
         "html": "2026版目录2027-01-01执行，创新药准入节奏稳定。"
        },
        {
         "tag": "审批",
         "html": "NMPA 2026年59个创新药+13个首创新药获批，审评加速。"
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
         "html": "关键III期读出失败，管线估值大幅下修；登记数≠成功概率。"
        },
        {
         "tag": "BD落空",
         "html": "里程碑未达成或合作终止，出海逻辑证伪；总额为潜在上限，需折现。"
        },
        {
         "tag": "地缘",
         "html": "美国COINS Act限制对华生医投资，NewCo出海中小Biotech融资承压。"
        },
        {
         "tag": "集采/价格",
         "html": "集采扩围与医保谈判压价，仿制药与高价创新药价格承压。"
        }
       ]
      }
     ]
    },
    {
     "type": "comparator",
     "id": "cmp",
     "title": "标的并排比较器",
     "subtitle": "选择两家公司，对比真实财务与行情指标",
     "note": "数据来自「核心公司」「估值」页；下拉框切换，无模拟数值。"
    },
    {
     "type": "prose",
     "title": "研究结论与跟踪纪律",
     "html": "<p><b>板块判断：</b>医药处于\"创新出海+政策出清\"再定价阶段。真实数据支持三条主线：①创新药出海（2025年超1300亿美元、2026前三季度约1300亿美元）；②CXO复苏（药明康德2026Q3营收+38.6%）；③器械国产替代（迈瑞/联影）。仿制药与疫苗承压。</p><p><b>证伪条件：</b>若出现①关键临床失败、②BD里程碑落空、③集采降价超预期、④地缘限制落地，应下调对应论点；创新药以组合化管线分散单一事件风险。</p><p><b>数据纪律：</b>本页所有数值标注来源与数据日期；付费数据（Wind/魔方/米内/PDB）已用免费源替代，未核验预期值一律留空而非编造；FIC/BIC、BD潜力、商业化空间为研判并标注。</p><p style=\"color:#6b7580;font-size:11px\">数据仅供研究方法演示，不构成投资建议。</p>"
    }
   ]
  }
 ]
};
