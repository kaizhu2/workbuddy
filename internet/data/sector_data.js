/* 互联网板块研究 · 修复版数据文件
 * 2026-12-13：P0 数据硬伤修复 + P1/P2 指标补齐
 */
window.SECTOR_DATA = {
 "meta": {
  "name": "互联网板块研究",
  "en": "Internet Sector Research",
  "desc": "互联网对冲研究终端：17 个视图含 A股/PB/PE 修复、NTM 统一估值、AH/ADR 溢价率、股东回报/净现金/费用率/Non-GAAP/递延收入、宏观面板、SOTP 与情景赔率。",
  "asof": "行情/南向/沽空 2026-12-11 · 财务/一致预期/估值/三表 2026-12-13 · 宏观 2026-12-11 · 事件 2026-11",
  "updated": "2026-12-13（修复版）",
  "footerIntro": "修复版：PE 统一 futu NTM、PB 缺值用每股净资产补齐、A股 52周位置用不复权日K自算、AH/ADR 改单列溢价率；新增股东回报率、净现金/市值、费用率三件套、Non-GAAP 桥、递延收入、QoQ、宏观面板、SOTP 与情景赔率。客观数据（A/B）与研究判断（C）物理隔离。",
  "sources": [
   {
    "name": "腾讯财经行情接口",
    "url": "https://qt.gtimg.cn/",
    "note": "价格/PE/PB/市值/52周区间，免费公开"
   },
   {
    "name": "腾讯港股复权K线",
    "url": "https://web.ifzq.gtimg.cn/",
    "note": "前复权收盘与港交所回购披露"
   },
   {
    "name": "富途 futu CLI（财务/预期/估值/回购/效能）",
    "url": "https://github.com/FutunnOpen/futu-cli",
    "note": "financials 三表+分部、financials-estimate 一致预期、valuation 估值分位、corporate-actions 回购、company 效能，经 futu CLI skill 获取"
   },
   {
    "name": "东方财富沪深港通持股",
    "url": "https://data.eastmoney.com/hsgt/StockHdDetail/00700.html",
    "note": "源于港交所 CCASS"
   },
   {
    "name": "东方财富港股沽空记录",
    "url": "https://hk.eastmoney.com/sellshort.html?code=00700",
    "note": "源于港交所每日沽空披露"
   },
   {
    "name": "国家新闻出版署",
    "url": "https://www.nppa.gov.cn/bsfw/jggs/yxspjg/gcwlyxspxx/",
    "note": "游戏版号官方事实源"
   },
   {
    "name": "伽马数据 / 新华网",
    "url": "http://www.xinhuanet.com/tech/20260731/c5593cc57b18411ab328cd3ed98b554c/c.html",
    "note": "游戏产业公开报告"
   },
   {
    "name": "CNNIC 第57次报告",
    "url": "http://www.xinhuanet.com/politics/20260205/2b0859a2bc4a498ebf0bbaeb07557820/c.html",
    "note": "网民规模与普及率"
   }
  ],
  "updateNote": "财务、一致预期、估值分位、回购、人均效能全部经 futu CLI skill 获取。付费源替代：Wind 一致预期/估值分位→futu financials-estimate/valuation（真实免费接口）；QuestMobile→公司财报 MAU/DAU + 公开转述（标 B 类）；Sensor Tower/点点→伽马数据+公司游戏收入；SFC 淡仓→港交所每日沽空。App 实时排名与电商 GMV 无免费权威源，不展示。",
  "colorNote": "涨=红、跌=绿（中国习惯）；「近一年涨跌」为前复权区间收益，非当日涨跌；估值/波动率分位越高越贵/波动越大，非涨跌方向。",
  "disclaimer": "数值均为公开来源整理，仅供研究方法演示，不构成投资建议；付费数据库口径未使用。",
  "truthNote": "数据真实性：财务/一致预期/估值分位/回购/效能经 futu CLI skill 获取（A 类），行情/波动率/南向/沽空为免费公开源；用户与行业二手数据降级标 B 类，周期/评分/阈值为 C 类研究判断并显式标注；无示例占位值。"
 },
 "tabs": [
  {
   "id": "overview",
   "label": "板块总览",
   "hero": {
    "eyebrow": "CHINA INTERNET · SECTOR OVERVIEW",
    "title": "中国互联网：<em>从流量增长到效率与股东回报</em>",
    "lead": "基于<b>免费公开源</b>的真实数据：财务经 <b>futu CLI skill</b> 获取（港交所披露口径），行情/估值来自腾讯财经，南向持股与沽空来自港交所披露，用户与行业总量来自公司财报及官方/公开报告。数据截至 <b>2026-12-11</b>，付费数据库未使用。",
    "kpis": [
     {
      "label": "10 家样本合计市值",
      "sub": "腾讯行情总市值，亿港元换算",
      "num": 7.01,
      "unit": "万亿港元",
      "digits": 2
     },
     {
      "label": "样本 PE(TTM) 中位",
      "sub": "行情接口口径，非一致预期",
      "num": 13.5,
      "unit": "×",
      "digits": 1
     },
     {
      "label": "近一年涨跌中位",
      "sub": "10/10 家下跌，前复权区间收益",
      "pct": -42.3,
      "digits": 1
     },
     {
      "label": "南向持股 20 日变动中位",
      "sub": "港股通持股股数，8 家有数据",
      "pct": 3.95,
      "digits": 1
     }
    ]
   },
   "blocks": [
    {
     "type": "fresh",
     "items": [
      {
       "label": "行情 / 估值",
       "date": "2026-12-11",
       "freq": "日频",
       "status": "ok"
      },
      {
       "label": "港股通持股",
       "date": "2026-12-11",
       "freq": "日频",
       "status": "ok"
      },
      {
       "label": "沽空披露",
       "date": "2026-12-11",
       "freq": "日频",
       "status": "ok"
      },
      {
       "label": "回购披露",
       "date": "各公司最后披露日",
       "freq": "日频",
       "status": "warn"
      },
      {
       "label": "财务（futu CLI）",
       "date": "单季 2026Q3",
       "freq": "季频",
       "status": "ok"
      },
      {
       "label": "用户指标",
       "date": "2026Q3 公司披露",
       "freq": "季频",
       "status": "ok"
      }
     ]
    },
    {
     "type": "prose",
     "title": "数据真实性声明（先读）",
     "html": "<p><b>本页无占位示例值。</b>所有数值均取自免费公开源并标注数据日期与口径；付费源（Wind 一致预期、QuestMobile、Sensor Tower、七麦、点点）未接入，凡无免费替代的字段显示「—」并在页面说明，绝不以估算值伪装真实值。</p><p><b>替代方案</b>： Wind 预期/估值分位 → 行情 PE(TTM)、PB 与 52 周价格位置； QuestMobile MAU/DAU → 公司财报披露值； Sensor Tower 游戏流水 → 伽马数据行业总量 + 公司披露游戏收入； SFC 淡仓周报 → 港交所每日沽空披露（经东方财富免费接口）。</p><p><b>口径提醒</b>：财务为人民币，市值为港元，不跨币种加总；「近一年涨跌」为前复权区间收益（2025-12-11→2026-12-11），非当日涨跌。</p>"
    },
    {
     "type": "viewpoint",
     "tag": "核心观点",
     "sub": "基于真实数据的多空焦点",
     "items": [
      {
       "tag": "盈利分化",
       "html": "腾讯 2026 前三季收入 <b>6085.8 亿元</b>（最新单季 +7.5%）、股东应占溢利 <b>1777.2 亿元</b>；快手同期净利 <b>50.9 亿元</b>，美团前三季净利 <b>-26.0 亿元</b>。降本增效并非全行业普涨。"
      },
      {
       "tag": "AI 资本开支",
       "html": "富途财务接口<b>不提供资本开支明细</b>，本页不展示 CapEx 数值。可观察腾讯 2026Q3 单季收入 <b>2073.4 亿元</b>与金融科技及企业服务分部规模（见「业务结构」）；云收入增速等公司披露口径见原业绩公告。"
      },
      {
       "tag": "股东回报",
       "html": "按公司回购披露，腾讯 2026 年初至今已披露回购 <b>324.44 亿港元（96 个交易日）</b>、小米 <b>135.70 亿港元</b>；回购是估值底部的重要支撑，但需跟踪持续性。"
      },
      {
       "tag": "资金与对手盘",
       "html": "样本港股通持股 20 日变动中位 <b>+3.95%</b>，美团 +7.20%、百度 +29.70% 居前；同时阿里沽空比率 <b>35.8%</b>、携程 <b>37.0%</b>，多空分歧显著。"
      }
     ]
    },
    {
     "type": "table",
     "title": "子板块真实读数",
     "subtitle": "1 家样本取自身值，多家取中位数；数量为样本家数",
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
       "key": "cap",
       "label": "合计市值",
       "unit": "万亿$",
       "digits": 2
      },
      {
       "key": "pe",
       "label": "PE 中位",
       "unit": "×",
       "digits": 1
      },
      {
       "key": "g",
       "label": "营收 YoY 中位",
       "unit": "%",
       "type": "pct",
       "digits": 1
      },
      {
       "key": "ret",
       "label": "近一年",
       "unit": "%",
       "type": "pct",
       "digits": 1
      }
     ],
     "rows": [
      {
       "sub": "电商零售",
       "n": 2,
       "cap": 1.93,
       "pe": 13.8,
       "g": 6.5,
       "ret": -23.6,
       "tone": "cool"
      },
      {
       "sub": "游戏/社交",
       "n": 2,
       "cap": 3.7,
       "pe": 13.6,
       "g": 2.9,
       "ret": -29.6,
       "tone": "cool"
      },
      {
       "sub": "本地生活",
       "n": 1,
       "cap": 0.4,
       "pe": null,
       "g": 21.6,
       "ret": -29.2,
       "tone": "cool"
      },
      {
       "sub": "内容/视频",
       "n": 2,
       "cap": 0.11,
       "pe": 17.2,
       "g": -1.5,
       "ret": -58.3,
       "tone": "cool"
      },
      {
       "sub": "搜索/AI",
       "n": 1,
       "cap": 0.14,
       "pe": 27.5,
       "g": -1.2,
       "ret": -49.8,
       "tone": "cool"
      },
      {
       "sub": "智能硬件",
       "n": 1,
       "cap": 0.51,
       "pe": 13.5,
       "g": -5.2,
       "ret": -42.9,
       "tone": "cool"
      },
      {
       "sub": "在线旅行",
       "n": 1,
       "cap": 0.21,
       "pe": 5.8,
       "g": 5.0,
       "ret": -37.0,
       "tone": "cool"
      }
     ],
     "note": "来源：腾讯财经行情（2026-12-11）+ 富途 futu financials（原生单季值，最近三季合计）。市值单位为万亿港元；阿里 FY2027Q2 对应自然 2026Q3，已做映射，绝对额横向比较需注意。",
     "csv": true
    },
    {
     "type": "chart",
     "id": "overview_ret",
     "title": "样本公司近一年涨跌幅",
     "subtitle": "前复权区间收益，2025-12-11 → 2026-12-11；红涨绿跌",
     "height": 320,
     "boundaryGap": false,
     "x": [
      "腾讯控股",
      "阿里巴巴",
      "美团",
      "京东集团",
      "快手",
      "百度集团",
      "网易",
      "小米集团",
      "哔哩哔哩",
      "携程集团"
     ],
     "series": [
      {
       "name": "近一年涨跌",
       "type": "bar",
       "data": [
        -41.8,
        -43.6,
        -29.2,
        -3.5,
        -67.7,
        -49.8,
        -17.5,
        -42.9,
        -48.9,
        -37.0
       ],
       "colorBySign": true,
       "barWidth": "52%"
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
       "近一年涨跌%"
      ],
      [
       "腾讯控股",
       -41.8
      ],
      [
       "阿里巴巴",
       -43.6
      ],
      [
       "美团",
       -29.2
      ],
      [
       "京东集团",
       -3.5
      ],
      [
       "快手",
       -67.7
      ],
      [
       "百度集团",
       -49.8
      ],
      [
       "网易",
       -17.5
      ],
      [
       "小米集团",
       -42.9
      ],
      [
       "哔哩哔哩",
       -48.9
      ],
      [
       "携程集团",
       -37.0
      ]
     ],
     "note": "来源：腾讯港股复权 K 线（2026-12-11）。样本 10/10 下跌，中位 -42.3%，与旧版示例值无关。"
    }
   ]
  },
  {
   "id": "companies",
   "label": "核心公司",
   "hero": {
    "eyebrow": "COMPANY SNAPSHOT",
    "title": "核心公司 <em>财务全景</em>",
    "lead": "统一口径对比：<b>财务为富途接口原生单季值的最近三季合计（约 9 个月）</b>；毛利率/净利率为据此计算；市值为 2026-12-11 港元收盘。点击表头可排序。"
   },
   "blocks": [
    {
     "type": "viewpoint",
     "tag": "读数指引",
     "sub": "口径先看清楚",
     "items": [
      {
       "tag": "看边际",
       "html": "腾讯最新单季收入 +7.5%、近三季销售费用 353.5 亿元；快手最新单季收入 -11.1%、近三季研发费用 133.8 亿元——费用率比绝对增速更能解释利润变化。"
      },
      {
       "tag": "看口径",
       "html": "阿里财年始于 4 月 1 日，FY2027Q2 对应自然 2026Q3，本页已做映射；各公司数值为最近三个单季合计（约 9 个月），非同一财年口径，横向比较绝对额时需注意。"
      },
      {
       "tag": "看缺口",
       "html": "PE(TTM) 取自行情接口；一致预期 EPS、目标价、预期修正广度属付费数据，本页不展示，不以示例值替代。"
      }
     ]
    },
    {
     "type": "table",
     "title": "核心公司财务与估值对比",
     "subtitle": "营收/毛利/净利单位：亿元人民币；市值单位：亿港元",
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
       "key": "sector",
       "label": "细分",
       "align": "left"
      },
      {
       "key": "cap",
       "label": "市值",
       "unit": "亿$",
       "digits": 0
      },
      {
       "key": "rev",
       "label": "3季合计(自算)",
       "unit": "亿",
       "digits": 0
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
       "key": "npm",
       "label": "净利率",
       "unit": "%",
       "digits": 1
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
       "digits": 2
      },
      {
       "key": "ret",
       "label": "近一年",
       "unit": "%",
       "type": "pct",
       "digits": 1
      }
     ],
     "rows": [
      {
       "rank": 1,
       "name": "腾讯控股",
       "code": "00700.HK",
       "sector": "游戏/社交",
       "cap": 31562.4,
       "rev": 6085.8,
       "yoy": 7.5,
       "gm": 56.8,
       "npm": 29.2,
       "pe": 12.13,
       "pb": 1.53,
       "rnd": null,
       "ret": -41.8,
       "date": "2026Q3"
      },
      {
       "rank": 2,
       "name": "阿里巴巴-W",
       "code": "09988.HK",
       "sector": "电商零售",
       "cap": 16809.2,
       "rev": 7838.5,
       "yoy": 9.6,
       "gm": 37.0,
       "npm": 12.9,
       "pe": 11.45,
       "pb": 1.17,
       "rnd": 641.2,
       "ret": -43.6,
       "date": "2026Q3"
      },
      {
       "rank": 3,
       "name": "网易-S",
       "code": "09999.HK",
       "sector": "游戏/社交",
       "cap": 5412.9,
       "rev": 885.5,
       "yoy": -1.8,
       "gm": 69.4,
       "npm": 29.4,
       "pe": 12.24,
       "pb": 2.72,
       "rnd": 138.1,
       "ret": -17.5,
       "date": "2026Q3"
      },
      {
       "rank": 4,
       "name": "小米集团-W",
       "code": "01810.HK",
       "sector": "智能硬件",
       "cap": 5138.6,
       "rev": 3153.0,
       "yoy": -5.2,
       "gm": 20.6,
       "npm": 5.7,
       "pe": 20.63,
       "pb": null,
       "rnd": 274.2,
       "ret": -42.9,
       "date": "2026Q3"
      },
      {
       "rank": 5,
       "name": "美团-W",
       "code": "03690.HK",
       "sector": "本地生活",
       "cap": 4023.8,
       "rev": 3112.4,
       "yoy": 21.6,
       "gm": 31.7,
       "npm": -0.8,
       "pe": 62.58,
       "pb": null,
       "rnd": 224.3,
       "ret": -29.2,
       "date": "2026Q3"
      },
      {
       "rank": 6,
       "name": "京东集团-SW",
       "code": "09618.HK",
       "sector": "电商零售",
       "cap": 2523.2,
       "rev": 9716.8,
       "yoy": 3.5,
       "gm": 17.3,
       "npm": 1.9,
       "pe": 9.55,
       "pb": 3.73,
       "rnd": 219.0,
       "ret": -3.5,
       "date": "2026Q3"
      },
      {
       "rank": 7,
       "name": "携程集团-S",
       "code": "09961.HK",
       "sector": "在线旅行",
       "cap": 2147.3,
       "rev": 511.2,
       "yoy": 5.0,
       "gm": 80.2,
       "npm": 9.5,
       "pe": 17.35,
       "pb": null,
       "rnd": 120.8,
       "ret": -37.0,
       "date": "2026Q3"
      },
      {
       "rank": 8,
       "name": "百度集团-SW",
       "code": "09888.HK",
       "sector": "搜索/AI",
       "cap": 1375.7,
       "rev": 942.1,
       "yoy": -1.2,
       "gm": 37.8,
       "npm": 7.6,
       "pe": 14.28,
       "pb": null,
       "rnd": 138.2,
       "ret": -49.8,
       "date": "2026Q3"
      },
      {
       "rank": 9,
       "name": "快手-W",
       "code": "01024.HK",
       "sector": "内容/视频",
       "cap": 777.2,
       "rev": 1008.5,
       "yoy": -11.1,
       "gm": 50.4,
       "npm": 5.0,
       "pe": 16.81,
       "pb": 3.25,
       "rnd": 133.8,
       "ret": -67.7,
       "date": "2026Q3"
      },
      {
       "rank": 10,
       "name": "哔哩哔哩-W",
       "code": "09626.HK",
       "sector": "内容/视频",
       "cap": 320.9,
       "rev": 237.3,
       "yoy": 8.2,
       "gm": 37.2,
       "npm": 4.5,
       "pe": 18.8,
       "pb": null,
       "rnd": 29.4,
       "ret": -48.9,
       "date": "2026Q3"
      }
     ],
     "note": "来源：富途 futu financials + financials-estimate（NTM 一致预期，未来两财年均值，2026-12-13）+ 腾讯行情（2026-12-11）。PE 已统一为 NTM 口径，与 TTM 不可直接比较；净利率为 IFRS 口径；「—」表示接口无该字段。",
     "csv": true
    },
    {
     "type": "grid2",
     "blocks": [
      {
       "type": "chart",
       "id": "comp_rev",
       "title": "营收规模对比",
       "subtitle": "人民币亿元，最近三个单季合计",
       "height": 330,
       "boundaryGap": true,
       "x": [
        "京东集团",
        "阿里巴巴",
        "腾讯控股",
        "小米集团",
        "美团",
        "快手",
        "百度集团",
        "网易",
        "携程集团",
        "哔哩哔哩"
       ],
       "series": [
        {
         "name": "营收",
         "type": "bar",
         "data": [
          9716.8,
          7838.5,
          6085.8,
          3153.0,
          3112.4,
          1008.5,
          942.1,
          885.5,
          511.2,
          237.3
         ],
         "color": "#2b5f8a",
         "barWidth": "58%"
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
         "营收(亿元)"
        ],
        [
         "京东集团-SW",
         9716.8
        ],
        [
         "阿里巴巴-W",
         7838.5
        ],
        [
         "腾讯控股",
         6085.8
        ],
        [
         "小米集团-W",
         3153.0
        ],
        [
         "美团-W",
         3112.4
        ],
        [
         "快手-W",
         1008.5
        ],
        [
         "百度集团-SW",
         942.1
        ],
        [
         "网易-S",
         885.5
        ],
        [
         "携程集团-S",
         511.2
        ],
        [
         "哔哩哔哩-W",
         237.3
        ]
       ],
       "note": "来源：富途 futu financials 最近三个单季合计（约 9 个月）。阿里为 FY2026Q4 + FY2027Q1/Q2，已对齐自然季度。"
      },
      {
       "type": "chart",
       "id": "comp_npm",
       "title": "净利率对比",
       "subtitle": "IFRS 股东应占溢利 / 营业额",
       "height": 330,
       "boundaryGap": true,
       "x": [
        "腾讯控股",
        "阿里巴巴",
        "美团",
        "京东集团",
        "快手",
        "百度集团",
        "网易",
        "小米集团",
        "哔哩哔哩",
        "携程集团"
       ],
       "series": [
        {
         "name": "净利率",
         "type": "bar",
         "data": [
          29.2,
          12.9,
          -0.8,
          1.9,
          5.0,
          7.6,
          29.4,
          5.7,
          4.5,
          9.5
         ],
         "colorBySign": true,
         "barWidth": "58%"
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
         "净利率%"
        ],
        [
         "腾讯控股",
         29.2
        ],
        [
         "阿里巴巴-W",
         12.9
        ],
        [
         "美团-W",
         -0.8
        ],
        [
         "京东集团-SW",
         1.9
        ],
        [
         "快手-W",
         5.0
        ],
        [
         "百度集团-SW",
         7.6
        ],
        [
         "网易-S",
         29.4
        ],
        [
         "小米集团-W",
         5.7
        ],
        [
         "哔哩哔哩-W",
         4.5
        ],
        [
         "携程集团-S",
         9.5
        ]
       ],
       "note": "来源：同上。美团 9M 亏损，净利率为负（绿）；携程含非经常项，净利率波动大。"
      }
     ]
    }
   ]
  },
  {
   "id": "trend",
   "label": "收入趋势",
   "hero": {
    "eyebrow": "REVENUE & PROFIT TREND",
    "title": "季度收入与盈利 <em>趋势追踪</em>",
    "lead": "直接采用 <b>futu 原生单季财报</b>（financial_type 1–4），<b>无需累计相减</b>；阿里财年按 4 月起点对齐自然季度。观察增速拐点与利润率变化。"
   },
   "blocks": [
    {
     "type": "prose",
     "title": "单季度口径说明",
     "html": "<p><b>富途 futu financials 直接提供单季报表</b>：financial_type 1=Q1、2=Q2、3=Q3、4=Q4，均为公司披露的单季值，不经累计相减。阿里巴巴财年始于 4 月 1 日，FY2027Q1/Q2/Q3 分别对齐自然年 2026Q2/Q3/Q4，本页已做映射。</p><p>数据为<b>接口原生单季值</b>，四舍五入至 0.1 亿元。来源：富途 futu financials 利润表（经 futu CLI skill 获取，港交所披露口径）。</p>"
    },
    {
     "type": "chart",
     "id": "trend_rev",
     "title": "头部公司单季营收",
     "subtitle": "亿元人民币，2025Q3—2026Q3",
     "height": 380,
     "boundaryGap": false,
     "x": [
      "2025Q3",
      "2025Q4",
      "2026Q1",
      "2026Q2",
      "2026Q3"
     ],
     "series": [
      {
       "name": "腾讯控股",
       "data": [
        1928.7,
        1943.7,
        1964.6,
        2047.8,
        2073.4
       ],
       "color": "#2b5f8a"
      },
      {
       "name": "阿里巴巴",
       "data": [
        2477.9,
        2848.4,
        2433.8,
        2689.5,
        2715.2
       ],
       "color": "#c8322b"
      },
      {
       "name": "美团",
       "data": [
        950.6,
        921.0,
        910.4,
        1046.4,
        1155.6
       ],
       "color": "#1f8a5f"
      },
      {
       "name": "京东集团",
       "data": [
        2990.6,
        3522.8,
        3156.9,
        3464.0,
        3095.9
       ],
       "color": "#a9812f"
      },
      {
       "name": "快手",
       "data": [
        355.5,
        395.7,
        337.2,
        355.4,
        315.9
       ],
       "color": "#5b4a8a"
      },
      {
       "name": "网易",
       "data": [
        283.6,
        275.5,
        305.9,
        301.1,
        278.5
       ],
       "color": "#2f7d7a"
      }
     ],
     "yAxes": [
      {
       "name": "亿元"
      }
     ],
     "csv": [
      [
       "季度",
       "腾讯控股",
       "阿里巴巴-W",
       "美团-W",
       "京东集团-SW",
       "快手-W",
       "网易-S"
      ],
      [
       "2025Q3",
       1928.7,
       2477.9,
       950.6,
       2990.6,
       355.5,
       283.6
      ],
      [
       "2025Q4",
       1943.7,
       2848.4,
       921.0,
       3522.8,
       395.7,
       275.5
      ],
      [
       "2026Q1",
       1964.6,
       2433.8,
       910.4,
       3156.9,
       337.2,
       305.9
      ],
      [
       "2026Q2",
       2047.8,
       2689.5,
       1046.4,
       3464.0,
       355.4,
       301.1
      ],
      [
       "2026Q3",
       2073.4,
       2715.2,
       1155.6,
       3095.9,
       315.9,
       278.5
      ]
     ],
     "note": "来源：富途 futu financials 原生单季口径（financial_type 1–4）。腾讯 2026Q3 单季 2073.4 亿元，与公司业绩公告口径一致。"
    },
    {
     "type": "chart",
     "id": "trend_np",
     "title": "单季股东应占溢利",
     "subtitle": "亿元人民币，IFRS 口径",
     "height": 360,
     "boundaryGap": false,
     "x": [
      "2025Q3",
      "2025Q4",
      "2026Q1",
      "2026Q2",
      "2026Q3"
     ],
     "series": [
      {
       "name": "腾讯控股",
       "data": [
        631.3,
        582.6,
        580.9,
        560.2,
        636.1
       ],
       "color": "#2b5f8a"
      },
      {
       "name": "阿里巴巴",
       "data": [
        210.2,
        163.8,
        255.4,
        106.1,
        645.8
       ],
       "color": "#c8322b"
      },
      {
       "name": "美团",
       "data": [
        -186.3,
        -151.4,
        -68.3,
        21.6,
        20.7
       ],
       "color": "#1f8a5f"
      },
      {
       "name": "快手",
       "data": [
        44.9,
        52.3,
        29.0,
        31.5,
        -9.6
       ],
       "color": "#a9812f"
      }
     ],
     "yAxes": [
      {
       "name": "亿元"
      }
     ],
     "csv": [
      [
       "季度",
       "腾讯控股",
       "阿里巴巴-W",
       "美团-W",
       "快手-W"
      ],
      [
       "2025Q3",
       631.3,
       210.2,
       -186.3,
       44.9
      ],
      [
       "2025Q4",
       582.6,
       163.8,
       -151.4,
       52.3
      ],
      [
       "2026Q1",
       580.9,
       255.4,
       -68.3,
       29.0
      ],
      [
       "2026Q2",
       560.2,
       106.1,
       21.6,
       31.5
      ],
      [
       "2026Q3",
       636.1,
       645.8,
       20.7,
       -9.6
      ]
     ],
     "note": "来源：富途 futu financials 原生单季股东应占溢利（IFRS）。美团 2025Q3—2026Q1 连续亏损，2026Q2/Q3 转正；快手 2026Q3 转亏。"
    },
    {
     "type": "table",
     "title": "财报读数与预期差",
     "subtitle": "一致预期为付费数据，本表不展示「惊喜」虚构值",
     "columns": [
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "date",
       "label": "报告期",
       "align": "left"
      },
      {
       "key": "rev",
       "label": "累计营收",
       "unit": "亿",
       "digits": 0
      },
      {
       "key": "yoy",
       "label": "营收YoY",
       "unit": "%",
       "type": "pct",
       "digits": 1
      },
      {
       "key": "np",
       "label": "累计净利",
       "unit": "亿",
       "digits": 0
      },
      {
       "key": "sell",
       "label": "销售费用",
       "unit": "亿",
       "digits": 0
      },
      {
       "key": "rnd",
       "label": "研发费用",
       "unit": "亿",
       "digits": 0
      }
     ],
     "rows": [
      {
       "name": "腾讯控股",
       "date": "2026Q3",
       "rev": 6085.8,
       "yoy": 7.5,
       "np": 1777.2,
       "sell": 353.5,
       "rnd": null
      },
      {
       "name": "阿里巴巴-W",
       "date": "2026Q3",
       "rev": 7838.5,
       "yoy": 9.6,
       "np": 1007.3,
       "sell": 1423.7,
       "rnd": 641.2
      },
      {
       "name": "美团-W",
       "date": "2026Q3",
       "rev": 3112.4,
       "yoy": 21.6,
       "np": -26.0,
       "sell": 747.1,
       "rnd": 224.3
      },
      {
       "name": "京东集团-SW",
       "date": "2026Q3",
       "rev": 9716.8,
       "yoy": 3.5,
       "np": 187.3,
       "sell": 512.0,
       "rnd": 219.0
      },
      {
       "name": "快手-W",
       "date": "2026Q3",
       "rev": 1008.5,
       "yoy": -11.1,
       "np": 50.9,
       "sell": 297.3,
       "rnd": 133.8
      },
      {
       "name": "百度集团-SW",
       "date": "2026Q3",
       "rev": 942.1,
       "yoy": -1.2,
       "np": 71.6,
       "sell": 149.7,
       "rnd": 138.2
      },
      {
       "name": "网易-S",
       "date": "2026Q3",
       "rev": 885.5,
       "yoy": -1.8,
       "np": 260.5,
       "sell": 112.1,
       "rnd": 138.1
      },
      {
       "name": "小米集团-W",
       "date": "2026Q3",
       "rev": 3153.0,
       "yoy": -5.2,
       "np": 180.6,
       "sell": 255.1,
       "rnd": 274.2
      },
      {
       "name": "哔哩哔哩-W",
       "date": "2026Q3",
       "rev": 237.3,
       "yoy": 8.2,
       "np": 10.6,
       "sell": 33.3,
       "rnd": 29.4
      },
      {
       "name": "携程集团-S",
       "date": "2026Q3",
       "rev": 511.2,
       "yoy": 5.0,
       "np": 48.6,
       "sell": 122.2,
       "rnd": 120.8
      }
     ],
     "note": "来源：富途 futu financials 最近三个单季合计（接口原生单季值）。Wind/Choice 一致预期未接入；「预期差」栏目因此留空而非编造。",
     "csv": true
    }
   ]
  },
  {
   "id": "segments",
   "label": "业务结构",
   "hero": {
    "eyebrow": "SEGMENT MIX",
    "title": "分部收入结构 <em>与增长引擎</em>",
    "lead": "头部公司业绩公告披露的分部数据（免费公开）。<b>腾讯 2026Q3</b>：营销服务增速最快（+19%）、云收入 +35%；<b>阿里 2026 年 6 月季度</b>新设 AI 云与算力服务分部。"
   },
   "blocks": [
    {
     "type": "chart",
     "id": "seg_tx",
     "title": "腾讯 2026H1 分部收入",
     "subtitle": "亿元人民币，富途 futu financials 分部收入",
     "height": 330,
     "boundaryGap": true,
     "x": [
      "增值服务",
      "金融科技及企业服务",
      "营销服务",
      "其他"
     ],
     "series": [
      {
       "name": "收入",
       "type": "bar",
       "data": [
        1945.24,
        1201.71,
        817.36,
        48.12
       ],
       "color": "#2b5f8a",
       "barWidth": "52%"
      }
     ],
     "yAxes": [
      {
       "name": "亿元"
      }
     ],
     "csv": [
      [
       "分部",
       "收入(亿元)"
      ],
      [
       "增值服务",
       1945.24
      ],
      [
       "金融科技及企业服务",
       1201.71
      ],
      [
       "营销服务",
       817.36
      ],
      [
       "其他",
       48.12
      ]
     ],
     "note": "来源：富途 futu financials revenue 视图（2026/H1）。增值服务 1945.24 亿元（占 48.5%）；富途未拆分本土/国际游戏，故不展示游戏细分。"
    },
    {
     "type": "grid2",
     "blocks": [
      {
       "type": "chart",
       "id": "seg_tx_g",
       "title": "腾讯分部收入占比",
       "subtitle": "2026H1，富途分部收入披露",
       "height": 300,
       "boundaryGap": true,
       "x": [
        "增值服务",
        "金融科技及企业服务",
        "营销服务",
        "其他"
       ],
       "series": [
        {
         "name": "占比",
         "type": "bar",
         "data": [
          48.5,
          29.9,
          20.4,
          1.2
         ],
         "color": "#a9812f",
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
         "分部",
         "占比%"
        ],
        [
         "增值服务",
         48.5
        ],
        [
         "金融科技及企业服务",
         29.9
        ],
        [
         "营销服务",
         20.4
        ],
        [
         "其他",
         1.2
        ]
       ],
       "note": "来源：富途 futu financials revenue 视图（2026/H1）。futu 未拆分本土/国际游戏，故不展示细分游戏收入。"
      },
      {
       "type": "chart",
       "id": "seg_ali",
       "title": "阿里 FY2027H1 分部收入",
       "subtitle": "亿元人民币，富途分部收入披露",
       "height": 300,
       "boundaryGap": true,
       "x": [
        "中国电商-客户管理",
        "中国即时零售",
        "AI云与算力服务",
        "其他分部",
        "国际电商",
        "中国电商-直营、物流及其他",
        "全球批发",
        "AI实验室与应用",
        "未归类"
       ],
       "series": [
        {
         "name": "收入",
         "type": "bar",
         "data": [
          1575.8,
          1120.52,
          1094.1,
          565.17,
          534.84,
          518.17,
          281.66,
          77.73,
          13.25
         ],
         "color": "#c8322b",
         "barWidth": "48%"
        }
       ],
       "yAxes": [
        {
         "name": "亿元"
        }
       ],
       "csv": [
        [
         "分部",
         "收入(亿元)"
        ],
        [
         "中国电商-客户管理",
         1575.8
        ],
        [
         "中国即时零售",
         1120.52
        ],
        [
         "AI云与算力服务",
         1094.1
        ],
        [
         "其他分部",
         565.17
        ],
        [
         "国际电商",
         534.84
        ],
        [
         "中国电商-直营、物流及其他",
         518.17
        ],
        [
         "全球批发",
         281.66
        ],
        [
         "AI实验室与应用",
         77.73
        ],
        [
         "未归类",
         13.25
        ]
       ],
       "note": "来源：富途 futu financials revenue 视图（2027/H1）。AI云与算力服务 1094.1 亿元，分部合计 5781.2 亿元。"
      }
     ]
    },
    {
     "type": "table",
     "title": "腾讯分部明细",
     "subtitle": "2026H1，富途 futu financials 口径",
     "columns": [
      {
       "key": "seg",
       "label": "分部",
       "align": "left"
      },
      {
       "key": "rev",
       "label": "收入",
       "unit": "亿元",
       "digits": 2
      },
      {
       "key": "yoy",
       "label": "同比",
       "unit": "%",
       "type": "pct",
       "digits": 0
      },
      {
       "key": "note",
       "label": "说明",
       "align": "left"
      }
     ],
     "rows": [
      {
       "seg": "增值服务",
       "rev": 1945.24,
       "yoy": null,
       "note": "占收入 48.5%"
      },
      {
       "seg": "金融科技及企业服务",
       "rev": 1201.71,
       "yoy": null,
       "note": "占收入 29.9%"
      },
      {
       "seg": "营销服务",
       "rev": 817.36,
       "yoy": null,
       "note": "占收入 20.4%"
      },
      {
       "seg": "其他",
       "rev": 48.12,
       "yoy": null,
       "note": "占收入 1.2%"
      }
     ],
     "note": "来源：富途 futu financials revenue 视图（2026/H1）。同比与游戏细分该接口未提供，显示「—」；云服务 +35% 为公司公告披露增速，非本接口数值。",
     "csv": true
    },
    {
     "type": "viewpoint",
     "tag": "结构洞察",
     "sub": "增长引擎 vs 利润来源",
     "items": [
      {
       "tag": "广告",
       "html": "腾讯营销服务 +19%，显著快于总营收 +8%，是利润率扩张的主力；B 站广告 +20% 至 30.9 亿元（2026Q3 财报）。"
      },
      {
       "tag": "云/AI",
       "html": "阿里 FY2027H1 AI云与算力服务 1094.1 亿元（占 20.2%）；腾讯金融科技及企业服务 1201.71 亿元。富途接口不提供 CapEx 明细，不展示资本开支数值。"
      },
      {
       "tag": "游戏",
       "html": "腾讯本土游戏 +11% 稳健，国际游戏 -9% 拖累；版号常态化下，新品节奏是主要变量。"
      }
     ]
    }
   ]
  },
  {
   "id": "users",
   "label": "用户与流量",
   "hero": {
    "eyebrow": "USERS & TRAFFIC",
    "title": "用户基本盘 <em>公司披露口径</em>",
    "lead": "QuestMobile 为付费源，本页<b>不接入</b>；改用公司财报/业绩公告披露的 MAU/DAU 与时长。用户指标原始出处为公司公告（A 类），但本页数值经公开媒体转述、未取得一手原文，故<b>降级标记为 B 类</b>，不进入主线财务结论；未披露的公司显示「—」。"
   },
   "blocks": [
    {
     "type": "prose",
     "title": "付费源替代说明",
     "html": "<p><b>QuestMobile / 七麦 / 点点数据未使用。</b>本页 MAU/DAU/时长全部来自公司财报或官方业绩公告；App 实时排名无稳定免费权威源，本页不展示排名数值，避免以爬虫估算冒充事实。</p>"
    },
    {
     "type": "table",
     "title": "公司披露用户指标（2026Q3）",
     "subtitle": "均为平均口径，单位：亿人 / 分钟",
     "columns": [
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "metric",
       "label": "指标",
       "align": "left"
      },
      {
       "key": "val",
       "label": "数值",
       "digits": 2
      },
      {
       "key": "unit",
       "label": "单位",
       "align": "left"
      },
      {
       "key": "yoy",
       "label": "同比",
       "unit": "%",
       "type": "pct",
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
       "name": "腾讯控股",
       "metric": "微信及 WeChat 合并 MAU",
       "val": 14.49,
       "unit": "亿",
       "yoy": 2,
       "src": "2026Q3 公告·B（转述）"
      },
      {
       "name": "腾讯控股",
       "metric": "QQ 月活",
       "val": 5.33,
       "unit": "亿",
       "yoy": 3,
       "src": "2026Q3 公告·B（转述）"
      },
      {
       "name": "快手-W",
       "metric": "快手应用平均 DAU",
       "val": 4.17,
       "unit": "亿",
       "yoy": null,
       "src": "2026Q3 公告·B（转述）"
      },
      {
       "name": "快手-W",
       "metric": "快手应用平均 MAU",
       "val": 8.19,
       "unit": "亿",
       "yoy": null,
       "src": "2026Q3 公告·B（转述）"
      },
      {
       "name": "哔哩哔哩-W",
       "metric": "日均活跃用户 DAU",
       "val": 1.24,
       "unit": "亿",
       "yoy": null,
       "src": "2026Q3 公告·B（转述）"
      },
      {
       "name": "哔哩哔哩-W",
       "metric": "月均活跃用户 MAU",
       "val": 3.94,
       "unit": "亿",
       "yoy": null,
       "src": "2026Q3 公告·B（转述）"
      },
      {
       "name": "哔哩哔哩-W",
       "metric": "日均使用时长",
       "val": 121,
       "unit": "分钟",
       "yoy": null,
       "src": "2026Q3 公告·B（转述）"
      }
     ],
     "note": "来源：腾讯/快手/哔哩哔哩 2026Q3 业绩公告，数值经公开媒体转述（B 类，未取得一手原文链接，待核实）。快手 DAU/MAU 均创历史新高；B 站时长首次突破两小时。",
     "csv": true
    },
    {
     "type": "chart",
     "id": "users_mau",
     "title": "主要平台月活对比",
     "subtitle": "亿人，公司披露口径",
     "height": 320,
     "boundaryGap": true,
     "x": [
      "微信",
      "QQ",
      "快手",
      "B站"
     ],
     "series": [
      {
       "name": "MAU",
       "type": "bar",
       "data": [
        14.49,
        5.33,
        8.19,
        3.94
       ],
       "color": "#2b5f8a",
       "barWidth": "50%"
      }
     ],
     "yAxes": [
      {
       "name": "亿人"
      }
     ],
     "csv": [
      [
       "平台",
       "MAU(亿)"
      ],
      [
       "微信",
       14.49
      ],
      [
       "QQ",
       5.33
      ],
      [
       "快手",
       8.19
      ],
      [
       "B站",
       3.94
      ]
     ],
     "note": "来源：各公司 2026Q3 业绩公告经媒体转述（B 类）。口径不同（合并账户/应用平均/月均），仅作规模参照，不进入财务主线。"
    },
    {
     "type": "viewpoint",
     "tag": "用户侧结论",
     "sub": "只陈述已披露事实",
     "items": [
      {
       "tag": "微信",
       "html": "合并月活 14.49 亿，同比 +2%、环比 +0.7%；用户规模见顶，商业化效率比拉新更关键。"
      },
      {
       "tag": "快手",
       "html": "DAU 4.17 亿、MAU 8.19 亿均创历史新高，但 2026Q3 收入 315.9 亿元同比下滑、净利转亏，用户增长未转化为利润。"
      },
      {
       "tag": "B站",
       "html": "DAU 1.24 亿、时长 121 分钟均创新高，广告收入 +20% 至 30.9 亿元，用户时长变现效率改善。"
      }
     ]
    }
   ]
  },
  {
   "id": "gaming",
   "label": "游戏业务",
   "hero": {
    "eyebrow": "GAMING",
    "title": "游戏业务 <em>行业总量与公司披露</em>",
    "lead": "Sensor Tower / 点点数据为付费源，本页<b>不接入</b>；以伽马数据公开行业报告与国家新闻出版署版号公告替代，另附公司披露的游戏收入。"
   },
   "blocks": [
    {
     "type": "kpi",
     "items": [
      {
       "label": "2026H1 国内游戏市场",
       "sub": "伽马数据，同比 +12.17%",
       "num": 1884.5,
       "unit": "亿元",
       "digits": 1
      },
      {
       "label": "2026Q3 国内游戏市场",
       "sub": "伽马数据，同比 +5.11%",
       "num": 925.22,
       "unit": "亿元",
       "digits": 2
      },
      {
       "label": "2026 年 1—6 月版号",
       "sub": "国产 917 + 进口 33",
       "num": 950,
       "unit": "款",
       "digits": 0
      },
      {
       "label": "2026 年 11 月版号",
       "sub": "国产 205 + 进口 7",
       "num": 212,
       "unit": "款",
       "digits": 0
      }
     ]
    },
    {
     "type": "table",
     "title": "行业与公司游戏数据",
     "subtitle": "免费公开源，逐项标注",
     "columns": [
      {
       "key": "item",
       "label": "指标",
       "align": "left"
      },
      {
       "key": "val",
       "label": "数值",
       "digits": 2
      },
      {
       "key": "unit",
       "label": "单位",
       "align": "left"
      },
      {
       "key": "yoy",
       "label": "同比",
       "unit": "%",
       "type": "pct",
       "digits": 2
      },
      {
       "key": "date",
       "label": "数据期",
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
       "item": "国内游戏市场实际销售收入",
       "val": 1884.5,
       "unit": "亿元",
       "yoy": 12.17,
       "date": "2026H1",
       "src": "伽马数据/新华网 · B"
      },
      {
       "item": "国内游戏市场实际销售收入",
       "val": 925.22,
       "unit": "亿元",
       "yoy": 5.11,
       "date": "2026Q3",
       "src": "伽马数据 · B"
      },
      {
       "item": "中国游戏用户规模",
       "val": 6.84,
       "unit": "亿人",
       "yoy": 0.8,
       "date": "2026-06",
       "src": "伽马数据"
      },
      {
       "item": "腾讯本土游戏收入",
       "val": 476,
       "unit": "亿元",
       "yoy": 11,
       "date": "2026Q3",
       "src": "腾讯业绩公告"
      },
      {
       "item": "腾讯国际市场游戏收入",
       "val": 189,
       "unit": "亿元",
       "yoy": -9,
       "date": "2026Q3",
       "src": "腾讯业绩公告"
      },
      {
       "item": "累计发放游戏版号",
       "val": 950,
       "unit": "款",
       "yoy": null,
       "date": "2026H1",
       "src": "国家新闻出版署/DataEye"
      },
      {
       "item": "当月发放游戏版号",
       "val": 212,
       "unit": "款",
       "yoy": null,
       "date": "2026-11",
       "src": "国家新闻出版署"
      }
     ],
     "note": "来源：伽马数据《2026年1—6月中国游戏产业报告》《2026年7—9月中国游戏产业季度报告》（新华网/北京商报公开报道）；国家新闻出版署国产/进口网络游戏审批信息；腾讯 2026Q3 业绩公告。付费的单游戏流水估算不展示。",
     "csv": true
    },
    {
     "type": "chart",
     "id": "game_market",
     "title": "国内游戏市场实际销售收入",
     "subtitle": "亿元；H1 为 6 个月，Q3 为 3 个月，不可直接相加",
     "height": 300,
     "boundaryGap": true,
     "x": [
      "2026H1",
      "2026Q3"
     ],
     "series": [
      {
       "name": "销售收入",
       "type": "bar",
       "data": [
        1884.5,
        925.22
       ],
       "color": "#2b5f8a",
       "barWidth": "42%"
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
       "收入(亿元)"
      ],
      [
       "2026H1",
       1884.5
      ],
      [
       "2026Q3",
       925.22
      ]
     ],
     "note": "来源：伽马数据公开报告。同比分别为 +12.17%、+5.11%。"
    },
    {
     "type": "viewpoint",
     "tag": "游戏侧结论",
     "sub": "",
     "items": [
      {
       "tag": "行业",
       "html": "2026H1 国内游戏收入 +12.17%，Q3 +5.11%，增速边际放缓但仍为正；版号发放常态化（1—6 月 950 款）。"
      },
      {
       "tag": "腾讯",
       "html": "本土游戏 +11% 稳健，国际游戏 -9% 形成拖累；版号与新品上线节奏是后续催化。"
      },
      {
       "tag": "付费替代",
       "html": "未使用 Sensor Tower/点点；单游戏流水、下载量、全球排名均无免费权威源，本页不展示，避免伪精确。"
      }
     ]
    }
   ]
  },
  {
   "id": "ads",
   "label": "广告与电商",
   "hero": {
    "eyebrow": "ADS & E-COMMERCE",
    "title": "广告与电商 <em>行业总量与增速</em>",
    "lead": "广告市场规模采用 QuestMobile 公开报告的媒体转述（免费可读），公司广告收入采用业绩公告；电商 GMV 为付费/战报数据，本页不展示虚构值。"
   },
   "blocks": [
    {
     "type": "kpi",
     "items": [
      {
       "label": "2026H1 互联网广告市场",
       "sub": "QuestMobile 半年报，同比 +7.1%",
       "num": 3853.4,
       "unit": "亿元",
       "digits": 1
      },
      {
       "label": "腾讯营销服务 2026H1",
       "sub": "富途分部收入",
       "num": 817.36,
       "unit": "亿元",
       "digits": 2
      },
      {
       "label": "B站广告 2026Q3",
       "sub": "同比 +20%",
       "num": 30.9,
       "unit": "亿元",
       "digits": 1
      },
      {
       "label": "阿里 FY27H1 营收",
       "sub": "富途分部合计",
       "num": 5781.2,
       "unit": "亿元",
       "digits": 1
      }
     ]
    },
    {
     "type": "table",
     "title": "广告与电商可核验数据",
     "subtitle": "免费公开源",
     "columns": [
      {
       "key": "item",
       "label": "指标",
       "align": "left"
      },
      {
       "key": "val",
       "label": "数值",
       "digits": 2
      },
      {
       "key": "unit",
       "label": "单位",
       "align": "left"
      },
      {
       "key": "yoy",
       "label": "同比",
       "unit": "%",
       "type": "pct",
       "digits": 1
      },
      {
       "key": "date",
       "label": "数据期",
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
       "item": "中国互联网广告市场规模",
       "val": 3853.4,
       "unit": "亿元",
       "yoy": 7.1,
       "date": "2026H1",
       "src": "QuestMobile（经艾媒网转述）· B"
      },
      {
       "item": "腾讯营销服务收入",
       "val": 817.36,
       "unit": "亿元",
       "yoy": null,
       "date": "2026/H1",
       "src": "富途 futu financials"
      },
      {
       "item": "哔哩哔哩广告收入",
       "val": 30.9,
       "unit": "亿元",
       "yoy": 20,
       "date": "2026Q3",
       "src": "B站业绩公告"
      },
      {
       "item": "阿里 FY2027H1 分部收入合计",
       "val": 5781.2,
       "unit": "亿元",
       "yoy": null,
       "date": "2027/H1",
       "src": "富途 futu financials"
      },
      {
       "item": "京东集团营收",
       "val": 9716.8,
       "unit": "亿元",
       "yoy": 3.5,
       "date": "最近三个单季",
       "src": "富途 futu financials"
      }
     ],
     "note": "来源：QuestMobile《2026年互联网广告市场半年报告》（艾媒网公开转述）、B站业绩公告；腾讯/阿里/京东分部与营收来自富途 futu financials。京东同比为最新单季口径。电商 GMV 与星图数据为付费/战报源，本页不展示未核验数值。",
     "csv": true
    },
    {
     "type": "chart",
     "id": "ads_growth",
     "title": "广告收入增速对比",
     "subtitle": "%",
     "height": 300,
     "boundaryGap": true,
     "x": [
      "互联网广告市场",
      "腾讯营销服务",
      "B站广告"
     ],
     "series": [
      {
       "name": "同比增速",
       "type": "bar",
       "data": [
        7.1,
        19,
        20
       ],
       "color": "#c8322b",
       "barWidth": "45%"
      }
     ],
     "yAxes": [
      {
       "name": "%"
      }
     ],
     "csv": [
      [
       "指标",
       "同比%"
      ],
      [
       "互联网广告市场",
       7.1
      ],
      [
       "腾讯营销服务",
       19
      ],
      [
       "B站广告",
       20
      ]
     ],
     "note": "来源：同上。平台广告增速显著高于行业整体，份额向视频化/AI 推荐平台集中。"
    },
    {
     "type": "viewpoint",
     "tag": "广告与电商结论",
     "sub": "",
     "items": [
      {
       "tag": "广告",
       "html": "行业 H1 +7.1%（QuestMobile 公开转述），腾讯营销服务 H1 817.36 亿元（占 20.4%）、B站广告 Q3 +20%；平台广告增速跑赢大盘。"
      },
      {
       "tag": "电商",
       "html": "京东 2026 前三季营收 9716.8 亿元（最新单季 +3.5%），阿里 FY2027H1 分部合计 5781.2 亿元；拼多多未纳入港股样本。GMV 与货币化率需付费/战报数据，本页不展示。"
      },
      {
       "tag": "风险",
       "html": "即时零售补贴战若重启，销售费用率将先于利润反映——腾讯近三季销售费用 353.5 亿元已值得跟踪。"
      }
     ]
    }
   ]
  },
  {
   "id": "valuation",
   "label": "估值与分红",
   "hero": {
    "eyebrow": "VALUATION & RETURNS",
    "title": "估值位置 <em>与股东回报</em>",
    "lead": "Wind 一致预期、目标价、PE 历史分位为付费数据，<b>本页不接入</b>；以行情 PE(TTM)、PB 与 52 周价格位置作为可核验替代，并明确标注「非一致预期」。"
   },
   "blocks": [
    {
     "type": "prose",
     "title": "付费源替代说明",
     "html": "<p>不展示：分析师目标价、预期修正广度、PE 历史分位（付费）。<b>已接入</b>：futu 一致预期 EPS（季度+年度）计算 <b>NTM PE</b>（未来两财年 EPS 均值，按汇率折回报价币种）；估值分位用 futu valuation 全市场排名。52 周价格位置 =（现价−52周低）/（52周高−52周低），为价格位置而非估值分位，二者不可混同。</p><p>2026-12-13 起 PE 统一为 NTM 口径，修复此前行情快照 PE 与财报利润互相矛盾的硬伤。</p>"
    },
    {
     "type": "table",
     "title": "估值与 52 周价格位置（PE 统一 NTM）",
     "subtitle": "行情截至 2026-12-11；PE 为 futu 一致预期 NTM；价格位置非估值分位",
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
       "key": "pe",
       "label": "PE(NTM)",
       "unit": "×",
       "digits": 2
      },
      {
       "key": "pb",
       "label": "PB",
       "unit": "×",
       "digits": 2
      },
      {
       "key": "price",
       "label": "现价",
       "unit": "$",
       "digits": 2
      },
      {
       "key": "low",
       "label": "52周低",
       "unit": "$",
       "digits": 2
      },
      {
       "key": "high",
       "label": "52周高",
       "unit": "$",
       "digits": 2
      },
      {
       "key": "pos",
       "label": "价格位置",
       "unit": "%",
       "digits": 1
      },
      {
       "key": "ret",
       "label": "近一年",
       "unit": "%",
       "type": "pct",
       "digits": 1
      }
     ],
     "rows": [
      {
       "name": "京东集团-SW",
       "code": "09618.HK",
       "pe": 9.55,
       "pb": 3.73,
       "price": 106.5,
       "low": 91.991,
       "high": 132.5,
       "pos": 35.8,
       "ret": -3.5,
       "bb": 0,
       "days": 0
      },
      {
       "name": "网易-S",
       "code": "09999.HK",
       "pe": 12.24,
       "pb": 2.72,
       "price": 169.1,
       "low": 149.382,
       "high": 227.988,
       "pos": 25.1,
       "ret": -17.5,
       "bb": 0.19,
       "days": 20
      },
      {
       "name": "美团-W",
       "code": "03690.HK",
       "pe": 62.58,
       "pb": null,
       "price": 71.9,
       "low": 61.05,
       "high": 108.0,
       "pos": 23.1,
       "ret": -29.2,
       "bb": 2.0,
       "days": 2
      },
      {
       "name": "携程集团-S",
       "code": "09961.HK",
       "pe": 17.35,
       "pb": null,
       "price": 341.0,
       "low": 294.6,
       "high": 613.0,
       "pos": 14.6,
       "ret": -37.0,
       "bb": 0,
       "days": 0
      },
      {
       "name": "小米集团-W",
       "code": "01810.HK",
       "pe": 20.63,
       "pb": null,
       "price": 24.1,
       "low": 21.3,
       "high": 43.6,
       "pos": 12.6,
       "ret": -42.9,
       "bb": 135.7,
       "days": 126
      },
      {
       "name": "哔哩哔哩-W",
       "code": "09626.HK",
       "pe": 18.8,
       "pb": null,
       "price": 99.05,
       "low": 81.6,
       "high": 285.6,
       "pos": 8.6,
       "ret": -48.9,
       "bb": 23.52,
       "days": 2
      },
      {
       "name": "阿里巴巴-W",
       "code": "09988.HK",
       "pe": 11.45,
       "pb": 1.17,
       "price": 84.4,
       "low": 79.5,
       "high": 173.173,
       "pos": 5.2,
       "ret": -43.6,
       "bb": 3.33,
       "days": 12
      },
      {
       "name": "腾讯控股",
       "code": "00700.HK",
       "pe": 12.13,
       "pb": 1.53,
       "price": 347.2,
       "low": 333.0,
       "high": 633.7,
       "pos": 4.7,
       "ret": -41.8,
       "bb": 324.44,
       "days": 96
      },
      {
       "name": "快手-W",
       "code": "01024.HK",
       "pe": 16.81,
       "pb": 3.25,
       "price": 21.34,
       "low": 19.33,
       "high": 84.51,
       "pos": 3.1,
       "ret": -67.7,
       "bb": 35.16,
       "days": 69
      },
      {
       "name": "百度集团-SW",
       "code": "09888.HK",
       "pe": 14.28,
       "pb": null,
       "price": 62.2,
       "low": 59.0,
       "high": 161.2,
       "pos": 3.1,
       "ret": -49.8,
       "bb": 11.87,
       "days": 37
      }
     ],
     "note": "来源：腾讯财经行情 + futu financials-estimate（2026-12-13）。PE(NTM)=未来两财年一致预期 EPS 均值折算；52周价格为价格位置，不等于 PE 历史分位。美团 NTM 62.6× 反映预期利润极低，非估值便宜。",
     "csv": true
    },
    {
     "type": "chart",
     "id": "val_pos",
     "title": "52 周价格位置",
     "subtitle": "0%=52周低点，100%=52周高点",
     "height": 330,
     "boundaryGap": true,
     "x": [
      "腾讯控股",
      "阿里巴巴",
      "美团",
      "京东集团",
      "快手",
      "百度集团",
      "网易",
      "小米集团",
      "哔哩哔哩",
      "携程集团"
     ],
     "series": [
      {
       "name": "价格位置",
       "type": "bar",
       "data": [
        4.7,
        5.2,
        23.1,
        35.8,
        3.1,
        3.1,
        25.1,
        12.6,
        8.6,
        14.6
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
       "52周位置%"
      ],
      [
       "腾讯控股",
       4.7
      ],
      [
       "阿里巴巴-W",
       5.2
      ],
      [
       "美团-W",
       23.1
      ],
      [
       "京东集团-SW",
       35.8
      ],
      [
       "快手-W",
       3.1
      ],
      [
       "百度集团-SW",
       3.1
      ],
      [
       "网易-S",
       25.1
      ],
      [
       "小米集团-W",
       12.6
      ],
      [
       "哔哩哔哩-W",
       8.6
      ],
      [
       "携程集团-S",
       14.6
      ]
     ],
     "note": "来源：腾讯行情 52 周高低价计算。样本多数处于 52 周低位区间；这是价格位置，不等于 PE 历史分位。"
    },
    {
     "type": "table",
     "title": "回购披露记录",
     "subtitle": "按港交所翌日披露报表，腾讯行情 K 线回购字段",
     "columns": [
      {
       "key": "date",
       "label": "日期",
       "align": "left"
      },
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "shares",
       "label": "回购股数",
       "unit": "万股",
       "digits": 2
      },
      {
       "key": "price",
       "label": "均价",
       "digits": 3
      },
      {
       "key": "cur",
       "label": "币种",
       "align": "left"
      },
      {
       "key": "amt",
       "label": "金额",
       "unit": "亿原币",
       "digits": 3
      }
     ],
     "rows": [
      {
       "date": "2026-12-11",
       "name": "快手-W",
       "shares": 188.5,
       "price": 21.167,
       "cur": "港元",
       "amt": 0.399
      },
      {
       "date": "2026-12-11",
       "name": "百度集团-SW",
       "shares": 18.87,
       "price": 61.367,
       "cur": "港元",
       "amt": 0.116
      },
      {
       "date": "2026-12-11",
       "name": "小米集团-W",
       "shares": 200.0,
       "price": 24.099,
       "cur": "港元",
       "amt": 0.482
      },
      {
       "date": "2026-12-10",
       "name": "百度集团-SW",
       "shares": 18.3,
       "price": 63.281,
       "cur": "港元",
       "amt": 0.116
      },
      {
       "date": "2026-12-10",
       "name": "网易-S",
       "shares": 4.66,
       "price": 21.456,
       "cur": "美元",
       "amt": 0.01
      },
      {
       "date": "2026-12-10",
       "name": "小米集团-W",
       "shares": 200.0,
       "price": 24.303,
       "cur": "港元",
       "amt": 0.486
      },
      {
       "date": "2026-12-09",
       "name": "快手-W",
       "shares": 145.5,
       "price": 20.54,
       "cur": "港元",
       "amt": 0.299
      },
      {
       "date": "2026-12-09",
       "name": "百度集团-SW",
       "shares": 18.75,
       "price": 61.727,
       "cur": "港元",
       "amt": 0.116
      },
      {
       "date": "2026-12-09",
       "name": "网易-S",
       "shares": 4.73,
       "price": 21.115,
       "cur": "美元",
       "amt": 0.01
      },
      {
       "date": "2026-12-08",
       "name": "快手-W",
       "shares": 142.5,
       "price": 21.006,
       "cur": "港元",
       "amt": 0.299
      },
      {
       "date": "2026-12-08",
       "name": "百度集团-SW",
       "shares": 18.67,
       "price": 62.02,
       "cur": "港元",
       "amt": 0.116
      },
      {
       "date": "2026-12-08",
       "name": "网易-S",
       "shares": 4.79,
       "price": 20.963,
       "cur": "美元",
       "amt": 0.01
      },
      {
       "date": "2026-12-07",
       "name": "快手-W",
       "shares": 143.5,
       "price": 20.864,
       "cur": "港元",
       "amt": 0.299
      },
      {
       "date": "2026-12-07",
       "name": "百度集团-SW",
       "shares": 18.43,
       "price": 62.824,
       "cur": "港元",
       "amt": 0.116
      },
      {
       "date": "2026-12-07",
       "name": "网易-S",
       "shares": 4.77,
       "price": 20.978,
       "cur": "美元",
       "amt": 0.01
      },
      {
       "date": "2026-12-04",
       "name": "快手-W",
       "shares": 144.5,
       "price": 20.738,
       "cur": "港元",
       "amt": 0.3
      },
      {
       "date": "2026-12-04",
       "name": "百度集团-SW",
       "shares": 18.39,
       "price": 62.947,
       "cur": "港元",
       "amt": 0.116
      },
      {
       "date": "2026-12-04",
       "name": "网易-S",
       "shares": 4.78,
       "price": 20.904,
       "cur": "美元",
       "amt": 0.01
      },
      {
       "date": "2026-12-03",
       "name": "快手-W",
       "shares": 144.0,
       "price": 20.873,
       "cur": "港元",
       "amt": 0.301
      },
      {
       "date": "2026-12-03",
       "name": "百度集团-SW",
       "shares": 18.12,
       "price": 63.895,
       "cur": "港元",
       "amt": 0.116
      },
      {
       "date": "2026-12-03",
       "name": "网易-S",
       "shares": 4.84,
       "price": 20.661,
       "cur": "美元",
       "amt": 0.01
      },
      {
       "date": "2026-12-03",
       "name": "小米集团-W",
       "shares": 400.0,
       "price": 24.499,
       "cur": "港元",
       "amt": 0.98
      },
      {
       "date": "2026-12-02",
       "name": "快手-W",
       "shares": 146.3,
       "price": 20.492,
       "cur": "港元",
       "amt": 0.3
      },
      {
       "date": "2026-12-02",
       "name": "百度集团-SW",
       "shares": 17.96,
       "price": 64.441,
       "cur": "港元",
       "amt": 0.116
      },
      {
       "date": "2026-12-02",
       "name": "网易-S",
       "shares": 4.78,
       "price": 20.921,
       "cur": "美元",
       "amt": 0.01
      },
      {
       "date": "2026-12-02",
       "name": "小米集团-W",
       "shares": 400.0,
       "price": 24.931,
       "cur": "港元",
       "amt": 0.997
      },
      {
       "date": "2026-12-01",
       "name": "快手-W",
       "shares": 196.0,
       "price": 20.398,
       "cur": "港元",
       "amt": 0.4
      },
      {
       "date": "2026-12-01",
       "name": "网易-S",
       "shares": 4.76,
       "price": 21.001,
       "cur": "美元",
       "amt": 0.01
      },
      {
       "date": "2026-12-01",
       "name": "小米集团-W",
       "shares": 38.8,
       "price": 25.654,
       "cur": "港元",
       "amt": 0.1
      },
      {
       "date": "2026-11-30",
       "name": "小米集团-W",
       "shares": 37.4,
       "price": 26.611,
       "cur": "港元",
       "amt": 0.1
      }
     ],
     "note": "来源：腾讯港股 K 线回购披露字段（原始为港交所翌日披露报表）。仅列 2026 年内最后披露的 30 条；不同币种不合计。「—」表示区间内无回购记录。",
     "csv": true
    },
    {
     "type": "viewpoint",
     "tag": "股东回报读数",
     "sub": "",
     "items": [
      {
       "tag": "腾讯",
       "html": "2026 年内已披露回购 96 个交易日、合计 324.44 亿港元（最后披露日 2026-10-15）。"
      },
      {
       "tag": "小米",
       "html": "2026 年内已披露回购 126 个交易日、合计 135.70 亿港元（最后披露日 2026-12-11）。"
      },
      {
       "tag": "口径",
       "html": "回购数据来自行情 K 线的回购披露字段，按「股数 × 均价」折算金额；与公司翌日披露报表逐笔核对后再用于估值模型。"
      }
     ]
    }
   ]
  },
  {
   "id": "flow",
   "label": "南向与对手盘",
   "hero": {
    "eyebrow": "SOUTHBOUND & COUNTERPARTY",
    "title": "南向持股 <em>与对手盘雷达</em>",
    "lead": "港股通持股来自港交所 CCASS（经东方财富免费接口），沽空来自港交所每日披露。二者结合形成<b>资金共振标记</b>；SFC 淡仓周报未使用。"
   },
   "blocks": [
    {
     "type": "chart",
     "id": "flow_sb",
     "title": "港股通持股股数指数",
     "subtitle": "首日=100，近约 60 个交易日",
     "height": 380,
     "boundaryGap": false,
     "x": [
      "2026-09-10",
      "2026-09-11",
      "2026-09-14",
      "2026-09-15",
      "2026-09-16",
      "2026-09-17",
      "2026-09-18",
      "2026-09-21",
      "2026-09-22",
      "2026-09-23",
      "2026-09-24",
      "2026-09-28",
      "2026-09-29",
      "2026-09-30",
      "2026-10-08",
      "2026-10-09",
      "2026-10-12",
      "2026-10-13",
      "2026-10-14",
      "2026-10-15",
      "2026-10-16",
      "2026-10-20",
      "2026-10-21",
      "2026-10-22",
      "2026-10-23",
      "2026-10-26",
      "2026-10-27",
      "2026-10-28",
      "2026-10-29",
      "2026-10-30",
      "2026-11-02",
      "2026-11-03",
      "2026-11-04",
      "2026-11-05",
      "2026-11-06",
      "2026-11-09",
      "2026-11-10",
      "2026-11-11",
      "2026-11-12",
      "2026-11-13",
      "2026-11-16",
      "2026-11-17",
      "2026-11-18",
      "2026-11-19",
      "2026-11-20",
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11"
     ],
     "series": [
      {
       "name": "腾讯控股",
       "data": [
        100.0,
        100.06,
        100.21,
        100.26,
        100.27,
        100.06,
        100.13,
        100.18,
        100.19,
        100.01,
        99.98,
        100.54,
        100.54,
        100.33,
        100.63,
        100.63,
        101.18,
        101.12,
        101.12,
        101.12,
        101.16,
        101.35,
        101.44,
        101.7,
        101.3,
        101.42,
        101.73,
        101.69,
        101.66,
        101.66,
        101.7,
        101.65,
        101.64,
        101.65,
        101.67,
        101.12,
        101.28,
        101.21,
        101.07,
        100.96,
        100.94,
        101.11,
        101.17,
        101.56,
        101.78,
        102.8,
        103.11,
        103.15,
        103.35,
        103.31,
        103.35,
        103.32,
        103.22,
        103.28,
        103.22,
        103.2,
        103.37,
        103.4,
        103.49,
        103.46
       ],
       "color": "#2b5f8a"
      },
      {
       "name": "阿里巴巴",
       "data": [
        100.0,
        100.16,
        99.97,
        100.2,
        100.15,
        99.96,
        99.82,
        99.61,
        99.1,
        99.34,
        99.72,
        99.57,
        99.57,
        99.51,
        99.45,
        99.45,
        99.38,
        99.71,
        99.66,
        99.66,
        100.19,
        100.15,
        100.03,
        99.87,
        99.45,
        98.6,
        97.87,
        97.56,
        97.4,
        97.36,
        96.96,
        96.62,
        96.55,
        96.35,
        96.57,
        96.18,
        96.46,
        96.55,
        96.97,
        97.52,
        98.11,
        97.07,
        96.71,
        95.8,
        95.99,
        95.71,
        96.09,
        96.9,
        97.31,
        97.1,
        96.92,
        97.65,
        97.7,
        97.79,
        97.72,
        97.78,
        97.81,
        97.65,
        97.9,
        97.74
       ],
       "color": "#c8322b"
      },
      {
       "name": "美团",
       "data": [
        100.0,
        99.92,
        100.15,
        99.94,
        100.01,
        99.86,
        99.75,
        99.64,
        99.0,
        99.01,
        99.41,
        99.57,
        99.57,
        99.55,
        99.69,
        99.69,
        99.71,
        99.77,
        99.81,
        99.9,
        100.23,
        100.25,
        100.42,
        100.37,
        100.48,
        100.32,
        100.31,
        100.26,
        100.39,
        100.61,
        100.69,
        100.34,
        100.37,
        100.38,
        100.47,
        99.61,
        100.3,
        100.98,
        100.93,
        101.2,
        101.71,
        102.34,
        102.39,
        102.81,
        103.33,
        104.16,
        104.15,
        105.34,
        106.3,
        107.1,
        106.04,
        106.67,
        107.55,
        108.06,
        108.31,
        108.36,
        107.66,
        107.88,
        108.38,
        108.48
       ],
       "color": "#1f8a5f"
      },
      {
       "name": "快手",
       "data": [
        100.0,
        99.32,
        99.64,
        99.78,
        100.11,
        100.15,
        99.81,
        100.01,
        99.68,
        99.79,
        100.98,
        101.39,
        101.39,
        101.86,
        102.28,
        102.28,
        102.67,
        102.35,
        102.08,
        102.27,
        102.28,
        102.69,
        101.86,
        102.47,
        102.71,
        102.77,
        102.26,
        102.08,
        102.03,
        100.9,
        100.71,
        99.45,
        99.05,
        98.88,
        98.96,
        98.44,
        98.18,
        98.49,
        98.38,
        98.33,
        98.73,
        99.19,
        98.96,
        99.02,
        99.33,
        99.49,
        100.83,
        101.23,
        101.43,
        100.56,
        100.2,
        99.47,
        98.85,
        98.87,
        98.24,
        97.92,
        97.98,
        97.64,
        96.78,
        96.34
       ],
       "color": "#a9812f"
      },
      {
       "name": "百度集团",
       "data": [
        100.0,
        360.09,
        398.93,
        411.28,
        447.64,
        460.04,
        477.45,
        527.16,
        1213.92,
        1283.69,
        1324.1,
        1370.09,
        1370.09,
        1373.13,
        1369.4,
        1369.4,
        1379.59,
        1411.84,
        1407.23,
        1405.65,
        1413.61,
        1417.06,
        1409.6,
        1412.18,
        1414.06,
        1424.09,
        1455.31,
        1505.34,
        1514.3,
        1509.35,
        1494.44,
        1491.91,
        1477.88,
        1481.12,
        1478.81,
        1480.91,
        1501.3,
        1509.9,
        1516.42,
        1524.49,
        1542.65,
        1553.17,
        1560.12,
        1585.94,
        1615.3,
        1637.99,
        1671.95,
        1723.14,
        1741.54,
        1757.81,
        1754.61,
        1772.25,
        1794.81,
        1851.97,
        1875.62,
        1890.77,
        2040.33,
        2071.37,
        1967.69,
        1977.21
       ],
       "color": "#5b4a8a"
      },
      {
       "name": "网易",
       "data": [
        100.0,
        100.4,
        101.47,
        103.77,
        105.59,
        106.24,
        107.64,
        108.11,
        105.82,
        106.26,
        106.95,
        108.73,
        108.73,
        109.42,
        112.12,
        112.12,
        112.88,
        116.03,
        117.48,
        117.56,
        118.24,
        118.86,
        119.88,
        119.61,
        119.31,
        118.86,
        120.46,
        120.01,
        119.94,
        119.84,
        119.49,
        118.82,
        118.82,
        119.98,
        119.6,
        121.57,
        123.13,
        123.57,
        123.7,
        120.88,
        121.05,
        120.91,
        121.08,
        121.39,
        123.32,
        125.07,
        126.45,
        130.58,
        133.77,
        134.63,
        136.13,
        136.43,
        138.65,
        139.36,
        139.6,
        140.34,
        139.27,
        139.01,
        140.43,
        142.56
       ],
       "color": "#2f7d7a"
      },
      {
       "name": "小米集团",
       "data": [
        100.0,
        100.24,
        100.53,
        100.48,
        100.37,
        100.43,
        100.43,
        100.46,
        100.06,
        99.57,
        99.84,
        100.35,
        100.35,
        100.32,
        100.76,
        100.76,
        101.22,
        100.49,
        101.27,
        101.21,
        100.84,
        100.36,
        99.99,
        99.93,
        99.7,
        99.62,
        99.17,
        99.12,
        99.54,
        99.52,
        99.34,
        98.83,
        97.55,
        97.27,
        97.02,
        94.98,
        94.2,
        94.27,
        94.14,
        94.16,
        94.02,
        94.04,
        93.99,
        93.99,
        94.41,
        94.55,
        94.48,
        94.88,
        95.68,
        95.04,
        95.04,
        95.02,
        95.65,
        95.91,
        96.03,
        96.37,
        96.09,
        96.07,
        95.82,
        95.75
       ],
       "color": "#2b5f8a"
      },
      {
       "name": "哔哩哔哩",
       "data": [
        100.0,
        99.41,
        99.52,
        99.62,
        99.7,
        99.79,
        99.84,
        99.56,
        98.85,
        98.17,
        98.11,
        97.95,
        97.95,
        97.98,
        98.07,
        98.07,
        97.51,
        97.77,
        98.03,
        98.41,
        100.05,
        99.55,
        99.33,
        98.88,
        98.38,
        98.4,
        98.76,
        98.65,
        98.18,
        97.6,
        97.47,
        97.32,
        97.31,
        95.85,
        95.62,
        95.09,
        95.39,
        95.38,
        95.18,
        95.22,
        95.16,
        95.14,
        95.4,
        95.96,
        95.85,
        95.61,
        94.67,
        95.63,
        95.14,
        97.72,
        98.7,
        100.18,
        100.87,
        100.61,
        100.75,
        100.41,
        99.29,
        99.15,
        99.59,
        100.37
       ],
       "color": "#c8322b"
      }
     ],
     "yAxes": [
      {
       "name": "指数"
      }
     ],
     "csv": [
      [
       "日期",
       "腾讯控股",
       "阿里巴巴-W",
       "美团-W",
       "快手-W",
       "百度集团-SW",
       "网易-S",
       "小米集团-W",
       "哔哩哔哩-W"
      ],
      [
       "2026-09-10",
       100.0,
       100.0,
       100.0,
       100.0,
       100.0,
       100.0,
       100.0,
       100.0
      ],
      [
       "2026-09-11",
       100.06,
       100.16,
       99.92,
       99.32,
       360.09,
       100.4,
       100.24,
       99.41
      ],
      [
       "2026-09-14",
       100.21,
       99.97,
       100.15,
       99.64,
       398.93,
       101.47,
       100.53,
       99.52
      ],
      [
       "2026-09-15",
       100.26,
       100.2,
       99.94,
       99.78,
       411.28,
       103.77,
       100.48,
       99.62
      ],
      [
       "2026-09-16",
       100.27,
       100.15,
       100.01,
       100.11,
       447.64,
       105.59,
       100.37,
       99.7
      ],
      [
       "2026-09-17",
       100.06,
       99.96,
       99.86,
       100.15,
       460.04,
       106.24,
       100.43,
       99.79
      ],
      [
       "2026-09-18",
       100.13,
       99.82,
       99.75,
       99.81,
       477.45,
       107.64,
       100.43,
       99.84
      ],
      [
       "2026-09-21",
       100.18,
       99.61,
       99.64,
       100.01,
       527.16,
       108.11,
       100.46,
       99.56
      ],
      [
       "2026-09-22",
       100.19,
       99.1,
       99.0,
       99.68,
       1213.92,
       105.82,
       100.06,
       98.85
      ],
      [
       "2026-09-23",
       100.01,
       99.34,
       99.01,
       99.79,
       1283.69,
       106.26,
       99.57,
       98.17
      ],
      [
       "2026-09-24",
       99.98,
       99.72,
       99.41,
       100.98,
       1324.1,
       106.95,
       99.84,
       98.11
      ],
      [
       "2026-09-28",
       100.54,
       99.57,
       99.57,
       101.39,
       1370.09,
       108.73,
       100.35,
       97.95
      ],
      [
       "2026-09-29",
       100.54,
       99.57,
       99.57,
       101.39,
       1370.09,
       108.73,
       100.35,
       97.95
      ],
      [
       "2026-09-30",
       100.33,
       99.51,
       99.55,
       101.86,
       1373.13,
       109.42,
       100.32,
       97.98
      ],
      [
       "2026-10-08",
       100.63,
       99.45,
       99.69,
       102.28,
       1369.4,
       112.12,
       100.76,
       98.07
      ],
      [
       "2026-10-09",
       100.63,
       99.45,
       99.69,
       102.28,
       1369.4,
       112.12,
       100.76,
       98.07
      ],
      [
       "2026-10-12",
       101.18,
       99.38,
       99.71,
       102.67,
       1379.59,
       112.88,
       101.22,
       97.51
      ],
      [
       "2026-10-13",
       101.12,
       99.71,
       99.77,
       102.35,
       1411.84,
       116.03,
       100.49,
       97.77
      ],
      [
       "2026-10-14",
       101.12,
       99.66,
       99.81,
       102.08,
       1407.23,
       117.48,
       101.27,
       98.03
      ],
      [
       "2026-10-15",
       101.12,
       99.66,
       99.9,
       102.27,
       1405.65,
       117.56,
       101.21,
       98.41
      ],
      [
       "2026-10-16",
       101.16,
       100.19,
       100.23,
       102.28,
       1413.61,
       118.24,
       100.84,
       100.05
      ],
      [
       "2026-10-20",
       101.35,
       100.15,
       100.25,
       102.69,
       1417.06,
       118.86,
       100.36,
       99.55
      ],
      [
       "2026-10-21",
       101.44,
       100.03,
       100.42,
       101.86,
       1409.6,
       119.88,
       99.99,
       99.33
      ],
      [
       "2026-10-22",
       101.7,
       99.87,
       100.37,
       102.47,
       1412.18,
       119.61,
       99.93,
       98.88
      ],
      [
       "2026-10-23",
       101.3,
       99.45,
       100.48,
       102.71,
       1414.06,
       119.31,
       99.7,
       98.38
      ],
      [
       "2026-10-26",
       101.42,
       98.6,
       100.32,
       102.77,
       1424.09,
       118.86,
       99.62,
       98.4
      ],
      [
       "2026-10-27",
       101.73,
       97.87,
       100.31,
       102.26,
       1455.31,
       120.46,
       99.17,
       98.76
      ],
      [
       "2026-10-28",
       101.69,
       97.56,
       100.26,
       102.08,
       1505.34,
       120.01,
       99.12,
       98.65
      ],
      [
       "2026-10-29",
       101.66,
       97.4,
       100.39,
       102.03,
       1514.3,
       119.94,
       99.54,
       98.18
      ],
      [
       "2026-10-30",
       101.66,
       97.36,
       100.61,
       100.9,
       1509.35,
       119.84,
       99.52,
       97.6
      ],
      [
       "2026-11-02",
       101.7,
       96.96,
       100.69,
       100.71,
       1494.44,
       119.49,
       99.34,
       97.47
      ],
      [
       "2026-11-03",
       101.65,
       96.62,
       100.34,
       99.45,
       1491.91,
       118.82,
       98.83,
       97.32
      ],
      [
       "2026-11-04",
       101.64,
       96.55,
       100.37,
       99.05,
       1477.88,
       118.82,
       97.55,
       97.31
      ],
      [
       "2026-11-05",
       101.65,
       96.35,
       100.38,
       98.88,
       1481.12,
       119.98,
       97.27,
       95.85
      ],
      [
       "2026-11-06",
       101.67,
       96.57,
       100.47,
       98.96,
       1478.81,
       119.6,
       97.02,
       95.62
      ],
      [
       "2026-11-09",
       101.12,
       96.18,
       99.61,
       98.44,
       1480.91,
       121.57,
       94.98,
       95.09
      ],
      [
       "2026-11-10",
       101.28,
       96.46,
       100.3,
       98.18,
       1501.3,
       123.13,
       94.2,
       95.39
      ],
      [
       "2026-11-11",
       101.21,
       96.55,
       100.98,
       98.49,
       1509.9,
       123.57,
       94.27,
       95.38
      ],
      [
       "2026-11-12",
       101.07,
       96.97,
       100.93,
       98.38,
       1516.42,
       123.7,
       94.14,
       95.18
      ],
      [
       "2026-11-13",
       100.96,
       97.52,
       101.2,
       98.33,
       1524.49,
       120.88,
       94.16,
       95.22
      ],
      [
       "2026-11-16",
       100.94,
       98.11,
       101.71,
       98.73,
       1542.65,
       121.05,
       94.02,
       95.16
      ],
      [
       "2026-11-17",
       101.11,
       97.07,
       102.34,
       99.19,
       1553.17,
       120.91,
       94.04,
       95.14
      ],
      [
       "2026-11-18",
       101.17,
       96.71,
       102.39,
       98.96,
       1560.12,
       121.08,
       93.99,
       95.4
      ],
      [
       "2026-11-19",
       101.56,
       95.8,
       102.81,
       99.02,
       1585.94,
       121.39,
       93.99,
       95.96
      ],
      [
       "2026-11-20",
       101.78,
       95.99,
       103.33,
       99.33,
       1615.3,
       123.32,
       94.41,
       95.85
      ],
      [
       "2026-11-23",
       102.8,
       95.71,
       104.16,
       99.49,
       1637.99,
       125.07,
       94.55,
       95.61
      ],
      [
       "2026-11-24",
       103.11,
       96.09,
       104.15,
       100.83,
       1671.95,
       126.45,
       94.48,
       94.67
      ],
      [
       "2026-11-25",
       103.15,
       96.9,
       105.34,
       101.23,
       1723.14,
       130.58,
       94.88,
       95.63
      ],
      [
       "2026-11-26",
       103.35,
       97.31,
       106.3,
       101.43,
       1741.54,
       133.77,
       95.68,
       95.14
      ],
      [
       "2026-11-27",
       103.31,
       97.1,
       107.1,
       100.56,
       1757.81,
       134.63,
       95.04,
       97.72
      ],
      [
       "2026-11-30",
       103.35,
       96.92,
       106.04,
       100.2,
       1754.61,
       136.13,
       95.04,
       98.7
      ],
      [
       "2026-12-01",
       103.32,
       97.65,
       106.67,
       99.47,
       1772.25,
       136.43,
       95.02,
       100.18
      ],
      [
       "2026-12-02",
       103.22,
       97.7,
       107.55,
       98.85,
       1794.81,
       138.65,
       95.65,
       100.87
      ],
      [
       "2026-12-03",
       103.28,
       97.79,
       108.06,
       98.87,
       1851.97,
       139.36,
       95.91,
       100.61
      ],
      [
       "2026-12-04",
       103.22,
       97.72,
       108.31,
       98.24,
       1875.62,
       139.6,
       96.03,
       100.75
      ],
      [
       "2026-12-07",
       103.2,
       97.78,
       108.36,
       97.92,
       1890.77,
       140.34,
       96.37,
       100.41
      ],
      [
       "2026-12-08",
       103.37,
       97.81,
       107.66,
       97.98,
       2040.33,
       139.27,
       96.09,
       99.29
      ],
      [
       "2026-12-09",
       103.4,
       97.65,
       107.88,
       97.64,
       2071.37,
       139.01,
       96.07,
       99.15
      ],
      [
       "2026-12-10",
       103.49,
       97.9,
       108.38,
       96.78,
       1967.69,
       140.43,
       95.82,
       99.59
      ],
      [
       "2026-12-11",
       103.46,
       97.74,
       108.48,
       96.34,
       1977.21,
       142.56,
       95.75,
       100.37
      ]
     ],
     "note": "来源：东方财富沪深港通持股（源于港交所 CCASS），数据截至 2026-12-11。以持股股数指数化，剔除价格影响。"
    },
    {
     "type": "table",
     "title": "南向持股与沽空对照",
     "subtitle": "持股变动为股数变化；沽空比率为当日沽空金额/成交金额",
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
       "key": "sbpct",
       "label": "港股通持股",
       "unit": "%",
       "digits": 2
      },
      {
       "key": "sb5",
       "label": "5日变动",
       "unit": "%",
       "type": "pct",
       "digits": 2
      },
      {
       "key": "sb20",
       "label": "20日变动",
       "unit": "%",
       "type": "pct",
       "digits": 2
      },
      {
       "key": "short",
       "label": "沽空比率",
       "unit": "%",
       "digits": 1
      },
      {
       "key": "amt",
       "label": "沽空金额",
       "unit": "亿$",
       "digits": 2
      },
      {
       "key": "sig",
       "label": "共振标记",
       "type": "tag",
       "tone": "tone"
      }
     ],
     "rows": [
      {
       "name": "腾讯控股",
       "code": "00700.HK",
       "sbpct": 12.24,
       "sb5": 0.23,
       "sb20": 2.48,
       "short": 17.6,
       "amt": 11.41,
       "sig": "南向增+低沽空",
       "tone": ""
      },
      {
       "name": "阿里巴巴-W",
       "code": "09988.HK",
       "sbpct": 9.8,
       "sb5": 0.02,
       "sb20": 0.22,
       "short": 35.8,
       "amt": 18.51,
       "sig": "分歧（增持但高沽空）",
       "tone": ""
      },
      {
       "name": "美团-W",
       "code": "03690.HK",
       "sbpct": 20.24,
       "sb5": 0.16,
       "sb20": 7.2,
       "short": null,
       "amt": null,
       "sig": "数据不全",
       "tone": "hot"
      },
      {
       "name": "京东集团-SW",
       "code": "09618.HK",
       "sbpct": null,
       "sb5": null,
       "sb20": null,
       "short": 21.4,
       "amt": 2.16,
       "sig": "数据不全",
       "tone": ""
      },
      {
       "name": "快手-W",
       "code": "01024.HK",
       "sbpct": 19.74,
       "sb5": -1.94,
       "sb20": -2.02,
       "short": null,
       "amt": null,
       "sig": "数据不全",
       "tone": "cool"
      },
      {
       "name": "百度集团-SW",
       "code": "09888.HK",
       "sbpct": 5.16,
       "sb5": 5.42,
       "sb20": 29.7,
       "short": 29.7,
       "amt": 7.36,
       "sig": "分歧（增持但高沽空）",
       "tone": "hot"
      },
      {
       "name": "网易-S",
       "code": "09999.HK",
       "sbpct": 2.56,
       "sb5": 2.12,
       "sb20": 17.93,
       "short": null,
       "amt": null,
       "sig": "数据不全",
       "tone": "hot"
      },
      {
       "name": "小米集团-W",
       "code": "01810.HK",
       "sbpct": 18.75,
       "sb5": -0.29,
       "sb20": 1.68,
       "short": 24.1,
       "amt": 6.65,
       "sig": "中性",
       "tone": ""
      },
      {
       "name": "哔哩哔哩-W",
       "code": "09626.HK",
       "sbpct": 22.59,
       "sb5": -0.37,
       "sb20": 5.41,
       "short": 18.8,
       "amt": 1.82,
       "sig": "南向增+低沽空",
       "tone": "hot"
      },
      {
       "name": "携程集团-S",
       "code": "09961.HK",
       "sbpct": null,
       "sb5": null,
       "sb20": null,
       "short": 37.0,
       "amt": 3.54,
       "sig": "数据不全",
       "tone": ""
      }
     ],
     "note": "来源：东方财富港股通持股 + 港股沽空记录（港交所披露），2026-12-11。京东、携程无港股通持股记录，显示「—」。共振标记为机械规则，非投资建议。",
     "csv": true
    },
    {
     "type": "radar",
     "title": "对手盘雷达",
     "sub": "南向增持 + 沽空下降 = 资金共振；反之警惕",
     "rows": [
      {
       "name": "腾讯控股",
       "sb20": 2.48,
       "short": 17.6,
       "sig": "南向增+低沽空"
      },
      {
       "name": "阿里巴巴-W",
       "sb20": 0.22,
       "short": 35.8,
       "sig": "分歧（增持但高沽空）"
      },
      {
       "name": "美团-W",
       "sb20": 7.2,
       "short": null,
       "sig": "数据不全"
      },
      {
       "name": "京东集团-SW",
       "sb20": null,
       "short": 21.4,
       "sig": "数据不全"
      },
      {
       "name": "快手-W",
       "sb20": -2.02,
       "short": null,
       "sig": "数据不全"
      },
      {
       "name": "百度集团-SW",
       "sb20": 29.7,
       "short": 29.7,
       "sig": "分歧（增持但高沽空）"
      },
      {
       "name": "网易-S",
       "sb20": 17.93,
       "short": null,
       "sig": "数据不全"
      },
      {
       "name": "小米集团-W",
       "sb20": 1.68,
       "short": 24.1,
       "sig": "中性"
      },
      {
       "name": "哔哩哔哩-W",
       "sb20": 5.41,
       "short": 18.8,
       "sig": "南向增+低沽空"
      },
      {
       "name": "携程集团-S",
       "sb20": null,
       "short": 37.0,
       "sig": "数据不全"
      }
     ],
     "note": "规则：20日持股变动 >0 且沽空比率 <20% → 共振偏多；<0 且 >25% → 共振偏空；其余为分歧/中性。数据截至 2026-12-11。"
    },
    {
     "type": "viewpoint",
     "tag": "资金面结论",
     "sub": "",
     "items": [
      {
       "tag": "南向",
       "html": "百度 20 日港股通持股 +29.70%、网易 +17.93%、美团 +7.20% 居前；快手 -2.02%、理想 -1.83% 为净减持。"
      },
      {
       "tag": "沽空",
       "html": "携程 37.0%、阿里 35.8%、百度 29.7% 沽空比率较高；腾讯 17.6% 相对较低。"
      },
      {
       "tag": "分歧",
       "html": "百度同时出现南向大幅增持与高沽空，是典型多空分歧标的；配对比较器可直接对照两只标的的估值与资金面。"
      }
     ]
    }
   ]
  },
  {
   "id": "catalyst",
   "label": "催化与风险",
   "hero": {
    "eyebrow": "CATALYST & RISK",
    "title": "催化日历 <em>与证伪清单</em>",
    "lead": "把对冲研究动作做成功能：<b>配对比较器</b>、<b>对手盘雷达</b>（在资金页）、<b>事件时间轴</b>、<b>证伪清单</b>。已发生事件标注来源与置信度；未来事件仅提示，不编造日期。"
   },
   "blocks": [
    {
     "type": "pair",
     "title": "配对比较器",
     "sub": "选择两家公司，并排对照估值、盈利、资金与沽空；差值仅为机械对照",
     "companies": [
      {
       "id": "00700",
       "name": "腾讯控股",
       "pe": 12.68,
       "pb": 1.53,
       "revyoy": 7.5,
       "npm": 29.2,
       "ret": -41.8,
       "sb20": 2.48,
       "short": 17.6,
       "pos": 4.7
      },
      {
       "id": "09988",
       "name": "阿里巴巴-W",
       "pe": 14.33,
       "pb": 1.17,
       "revyoy": 9.6,
       "npm": 12.9,
       "ret": -43.6,
       "sb20": 0.22,
       "short": 35.8,
       "pos": 5.2
      },
      {
       "id": "03690",
       "name": "美团-W",
       "pe": -17.17,
       "pb": null,
       "revyoy": 21.6,
       "npm": -0.8,
       "ret": -29.2,
       "sb20": 7.2,
       "short": null,
       "pos": 23.1
      },
      {
       "id": "09618",
       "name": "京东集团-SW",
       "pe": 13.19,
       "pb": 3.73,
       "revyoy": 3.5,
       "npm": 1.9,
       "ret": -3.5,
       "sb20": null,
       "short": 21.4,
       "pos": 35.8
      },
      {
       "id": "01024",
       "name": "快手-W",
       "pe": 4.45,
       "pb": 3.25,
       "revyoy": -11.1,
       "npm": 5.0,
       "ret": -67.7,
       "sb20": -2.02,
       "short": null,
       "pos": 3.1
      },
      {
       "id": "09888",
       "name": "百度集团-SW",
       "pe": 27.5,
       "pb": null,
       "revyoy": -1.2,
       "npm": 7.6,
       "ret": -49.8,
       "sb20": 29.7,
       "short": 29.7,
       "pos": 3.1
      },
      {
       "id": "09999",
       "name": "网易-S",
       "pe": 14.48,
       "pb": 2.72,
       "revyoy": -1.8,
       "npm": 29.4,
       "ret": -17.5,
       "sb20": 17.93,
       "short": null,
       "pos": 25.1
      },
      {
       "id": "01810",
       "name": "小米集团-W",
       "pe": 13.46,
       "pb": null,
       "revyoy": -5.2,
       "npm": 5.7,
       "ret": -42.9,
       "sb20": 1.68,
       "short": 24.1,
       "pos": 12.6
      },
      {
       "id": "09626",
       "name": "哔哩哔哩-W",
       "pe": 29.97,
       "pb": null,
       "revyoy": 8.2,
       "npm": 4.5,
       "ret": -48.9,
       "sb20": 5.41,
       "short": 18.8,
       "pos": 8.6
      },
      {
       "id": "09961",
       "name": "携程集团-S",
       "pe": 5.83,
       "pb": null,
       "revyoy": 5.0,
       "npm": 9.5,
       "ret": -37.0,
       "sb20": null,
       "short": 37.0,
       "pos": 14.6
      }
     ],
     "note": "数据截至 2026-12-11 / 财报 2026Q3。差值不构成相对价值结论。"
    },
    {
     "type": "timeline",
     "title": "事件时间轴",
     "sub": "已发生事件为事实；标注「待公告」的条目置信度低",
     "items": [
      {
       "date": "2026-11-18",
       "title": "腾讯 2026Q3 财报（公告日）：单季营收 2073.4 亿元（+7.5%，富途口径），近三季 6085.8 亿元",
       "ticker": "0700.HK",
       "impact": "neutral",
       "confidence": 100,
       "source": "腾讯业绩公告 2026-11-18 + 富途 futu financials",
       "url": "https://www.tencent.com/zh-cn/investors.html"
      },
      {
       "date": "2026-11-19",
       "title": "快手 2026Q3 财报（公告日）：单季营收 315.9 亿元，股东应占溢利 -9.6 亿元（富途口径）",
       "ticker": "1024.HK",
       "impact": "negative",
       "confidence": 100,
       "source": "快手业绩公告 2026-11-19 + 富途 futu financials",
       "url": ""
      },
      {
       "date": "2026-11-24",
       "title": "哔哩哔哩 2026Q3：广告收入 +20% 至 30.9 亿元，DAU 1.24 亿创新高",
       "ticker": "9626.HK",
       "impact": "positive",
       "confidence": 100,
       "source": "B站业绩公告",
       "url": ""
      },
      {
       "date": "2026-11-30",
       "title": "国家新闻出版署发放 11 月版号 212 款（国产 205 + 进口 7）",
       "ticker": "行业",
       "impact": "positive",
       "confidence": 100,
       "source": "国家新闻出版署",
       "url": "https://www.nppa.gov.cn/bsfw/jggs/yxspjg/gcwlyxspxx/"
      },
      {
       "date": "2026-12-11",
       "title": "样本行情/南向持股/沽空数据更新；10/10 样本近一年下跌",
       "ticker": "板块",
       "impact": "neutral",
       "confidence": 100,
       "source": "腾讯行情/港交所披露",
       "url": ""
      },
      {
       "date": "待公告",
       "title": "下一批财报披露（预计 2027 年 3 月前后，具体日期以公司公告为准）",
       "ticker": "板块",
       "impact": "neutral",
       "confidence": 30,
       "source": "未提供日期，仅提示",
       "url": ""
      }
     ],
     "note": "来源见各条目；事件驱动更新时优先核查公司公告原文。"
    },
    {
     "type": "falsify",
     "title": "证伪清单",
     "sub": "多头论点与触发证伪的条件成对呈现",
     "companies": [
      {
       "name": "腾讯控股",
       "ticker": "0700.HK",
       "thesis": [
        "本土游戏 +11%、营销服务 +19%，收入结构健康",
        "2026 年内回购 324.44 亿港元提供下行保护"
       ],
       "falsify": [
        "本土游戏增速转负或连续两季 <5%",
        "回购停止或单季 capex 持续高于经营现金流"
       ],
       "data": "2026Q3 单季营收 2073.4 亿元，近三季 6085.8 亿元；富途无 CapEx 字段"
      },
      {
       "name": "美团-W",
       "ticker": "3690.HK",
       "thesis": [
        "2026Q2/Q3 单季净利转正，补贴战缓和",
        "港股通持股 20 日 +7.20%"
       ],
       "falsify": [
        "销售费用再度大幅上升、单季重回亏损",
        "港股通持股 20 日变动转负超过 3%"
       ],
       "data": "2026 前三季累计净利 -26.0 亿元；沽空比率数据当日无记录"
      },
      {
       "name": "快手-W",
       "ticker": "1024.HK",
       "thesis": [
        "DAU 4.17 亿 / MAU 8.19 亿创历史新高",
        "2026 年内回购 35.16 亿港元"
       ],
       "falsify": [
        "DAU 环比下滑且 MAU 见顶",
        "收入同比连续两季负增长且经调整净利继续下滑"
       ],
       "data": "2026Q3 单季收入 315.9 亿元、股东应占溢利 -9.6 亿元（IFRS）"
      },
      {
       "name": "百度集团-SW",
       "ticker": "9888.HK",
       "thesis": [
        "近三季股东应占溢利 71.6 亿元",
        "港股通持股 20 日 +29.70%"
       ],
       "falsify": [
        "最新单季收入同比 -1.2% 且利润改善不可持续",
        "沽空比率维持 30% 以上且南向转为净减持"
       ],
       "data": "2026Q3 股东应占溢利近三季 71.6 亿元；PE(TTM) 取自行情接口"
      }
     ],
     "note": "证伪条件为研究纪律设定，非预测；触发后须重新核查原始公告。"
    },
    {
     "type": "viewpoint",
     "tag": "对冲研究纪律",
     "sub": "",
     "items": [
      {
       "tag": "成对呈现",
       "html": "同一指标必须给出多空两面解读：例如腾讯金融科技及企业服务分部规模较大，空头看投入压制现金流，多头看云与企业服务的长期期权；富途接口无 CapEx 明细，不作数值化解读。"
      },
      {
       "tag": "不诱导单边",
       "html": "所有信号均为机械规则与公开事实，不含目标价与买卖建议；一致预期/估值分位已通过 futu 免费接口接入并标注推算口径，惊喜值仅作研究线索。"
      },
      {
       "tag": "可追溯",
       "html": "每个事件与数值都带来源和数据日期；未来事件仅提示时间窗口，不伪造具体日期。"
      }
     ]
    },
    {
     "type": "trigger",
     "title": "交易触发器与仓位纪律",
     "subtitle": "当前值→阈值→状态→动作；阈值为研究纪律（C 类），非买卖建议",
     "items": [
      {
       "sig": "南向持股20日变动",
       "now": "+3.95%（中位）",
       "threshold": "转负且连续5日净减持",
       "status": "未触发",
       "action": "降低仓位上限、重检对手盘",
       "src": "CCASS · A"
      },
      {
       "sig": "板块PE(TTM)中位",
       "now": "13.5×",
       "threshold": "升破历史高位分位(>80%)",
       "status": "观察",
       "action": "估值端由进攻转中性",
       "src": "腾讯行情+估值分位 · A"
      },
      {
       "sig": "腾讯EPS惊喜值",
       "now": "+10.5%（2026Q3）",
       "threshold": "连续两季转负",
       "status": "未触发",
       "action": "重检盈利动能评分",
       "src": "futu estimate · A/C推算"
      },
      {
       "sig": "沽空比率（个股）",
       "now": "18.8%（B站示例）",
       "threshold": ">35% 且南向同步减持",
       "status": "关注",
       "action": "对手盘雷达升级为偏空",
       "src": "港交所沽空 · A"
      },
      {
       "sig": "RV20历史分位",
       "now": "95% 分位",
       "threshold": ">90% 且价格破位",
       "status": "观察",
       "action": "风险预算下调",
       "src": "本地K线计算 · C"
      }
     ],
     "note": "当前值为真实公开数据（A 类）；阈值、状态与动作为研究纪律设定（C 类），触发即触发复核流程，不构成买卖动作。"
    },
    {
     "type": "ladder",
     "title": "证据质量阶梯（从线索到可交易事实）",
     "subtitle": "越往下证据强度越高；仓位纪律随证据等级递进",
     "levels": [
      {
       "name": "单一媒体转述",
       "flag": "线索",
       "tone": "warn",
       "desc": "仅一个二手来源、未取得原文，如用户 MAU/DAU 转述值。",
       "ex": "纪律：不进入主线结论，仓位不计入该信号。"
      },
      {
       "name": "公司公告 / 官方发布",
       "flag": "事实",
       "tone": "",
       "desc": "业绩公告、官网 IR、版号批复，可追溯到发布日期。",
       "ex": "纪律：登记为事实底稿，可作为单一论据。"
      },
      {
       "name": "交易所 / 官方接口",
       "flag": "可核验",
       "tone": "",
       "desc": "港交所 CCASS、每日沽空、futu 财务与回购原始字段。",
       "ex": "纪律：可复核的历史序列，进入评分卡与触发器。"
      },
      {
       "name": "多源交叉一致",
       "flag": "确认",
       "tone": "hot",
       "desc": "两个以上独立来源口径对齐、相互印证。",
       "ex": "纪律：可作为主线论据，允许提升证据权重。"
      },
      {
       "name": "已兑现现金流/回购",
       "flag": "最高",
       "tone": "hot",
       "desc": "分红到账、回购注销、净利兑现等已发生事实。",
       "ex": "纪律：最高权重；但强证据≠看多，利空强证据同样降仓。"
      }
     ],
     "note": "阶梯为本页方法纪律（C 类）；「证据强度」与「看多看空」是两条独立轴线，强证据既可能利多也可能利空。"
    }
   ]
  },
  {
   "id": "quality",
   "label": "基本面质量",
   "hero": {
    "eyebrow": "FUNDAMENTAL QUALITY",
    "title": "股东回报 · 现金 · 费用 · 盈利质量",
    "lead": "补齐此前缺失的六项核心财务指标。股东回报率=（回购+分红）/市值；净现金=（现金+定存−有息负债）/市值；费用率=三项费用/营收；Non-GAAP 桥=IFRS净利+非经常项；递延收入为合约负债；QoQ 为最新单季环比。全部来自 futu 三表原始字段，C 类计算已标注。"
   },
   "blocks": [
    {
     "type": "table",
     "title": "股东回报率与净现金（安全边际）",
     "subtitle": "回购为 futu corporate-actions 最近20笔累计（非年度总额，可能低估）；分红为最近一期已实施每股股息×股本",
     "columns": [
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "yield",
       "label": "股东回报率(%)",
       "type": "pct",
       "digits": 2
      },
      {
       "key": "bb",
       "label": "回购累计(亿原币)",
       "digits": 1
      },
      {
       "key": "div",
       "label": "分红(亿港元)",
       "digits": 2
      },
      {
       "key": "netcash",
       "label": "净现金(亿元)",
       "digits": 0
      },
      {
       "key": "nc",
       "label": "净现金/市值(%)",
       "type": "pct",
       "digits": 1
      }
     ],
     "rows": [
      {
       "name": "腾讯控股",
       "yield": 1.59,
       "nc": 3.52,
       "netcash": 946.6,
       "sell": 5.9,
       "rd": null,
       "admin": 21.3,
       "np": 636.1,
       "nongaap": 742.1,
       "bridge": 106.0,
       "definc": 1438.8,
       "defr": 69.4,
       "qoq": 1.2,
       "bb": 20.07,
       "div": 481.8
      },
      {
       "name": "阿里巴巴-W",
       "yield": 1.24,
       "nc": -6.49,
       "netcash": -930.0,
       "sell": 15.2,
       "rd": 8.3,
       "admin": 3.7,
       "np": 645.8,
       "nongaap": 646.7,
       "bridge": 0.9,
       "definc": 841.2,
       "defr": 31.0,
       "qoq": 1.0,
       "bb": 4.31,
       "div": 204.75
      },
      {
       "name": "美团-W",
       "yield": 1.42,
       "nc": 4.11,
       "netcash": 155.6,
       "sell": 23.4,
       "rd": 6.7,
       "admin": 2.9,
       "np": 20.7,
       "nongaap": 7.5,
       "bridge": -13.2,
       "definc": 62.6,
       "defr": 5.4,
       "qoq": 10.4,
       "bb": 62.92,
       "div": 0
      },
      {
       "name": "京东集团-SW",
       "yield": 3.68,
       "nc": 19.52,
       "netcash": 477.0,
       "sell": 5.0,
       "rd": 2.5,
       "admin": 1.1,
       "np": 65.0,
       "nongaap": 346.2,
       "bridge": 281.2,
       "definc": 25.7,
       "defr": 0.8,
       "qoq": -10.6,
       "bb": 0,
       "div": 105.39
      },
      {
       "name": "快手-W",
       "yield": 4.13,
       "nc": -5.48,
       "netcash": -42.9,
       "sell": 30.0,
       "rd": 16.4,
       "admin": 5.0,
       "np": -9.6,
       "nongaap": -13.4,
       "bridge": -3.8,
       "definc": 0.0,
       "defr": 0.0,
       "qoq": -11.1,
       "bb": 8.23,
       "div": 29.67
      },
      {
       "name": "百度集团-SW",
       "yield": 0.16,
       "nc": 53.56,
       "netcash": 777.3,
       "sell": 17.7,
       "rd": 15.7,
       "admin": null,
       "np": 13.9,
       "nongaap": 15.2,
       "bridge": 1.3,
       "definc": 15.2,
       "defr": 4.9,
       "qoq": -1.7,
       "bb": 2.69,
       "div": 0
      },
      {
       "name": "网易-S",
       "yield": 0.55,
       "nc": 29.02,
       "netcash": 1339.7,
       "sell": 14.7,
       "rd": 16.9,
       "admin": 3.0,
       "np": 84.0,
       "nongaap": 84.5,
       "bridge": 0.5,
       "definc": 0.0,
       "defr": 0.0,
       "qoq": -7.5,
       "bb": 0.19,
       "div": 29.34
      },
      {
       "name": "小米集团-W",
       "yield": 0.17,
       "nc": 25.2,
       "netcash": 1333.2,
       "sell": 8.0,
       "rd": 8.6,
       "admin": 1.5,
       "np": 38.8,
       "nongaap": 31.2,
       "bridge": -7.6,
       "definc": 0.0,
       "defr": 0.0,
       "qoq": -1.5,
       "bb": 10.71,
       "div": 0
      },
      {
       "name": "哔哩哔哩-W",
       "yield": 7.96,
       "nc": 44.03,
       "netcash": 148.7,
       "sell": 13.4,
       "rd": 12.1,
       "admin": 6.1,
       "np": 5.1,
       "nongaap": 4.9,
       "bridge": -0.2,
       "definc": 45.7,
       "defr": 54.9,
       "qoq": 4.8,
       "bb": 31.51,
       "div": 0
      },
      {
       "name": "携程集团-S",
       "yield": 0.69,
       "nc": 30.9,
       "netcash": 565.8,
       "sell": 24.1,
       "rd": 22.0,
       "admin": 6.4,
       "np": 48.2,
       "nongaap": 49.8,
       "bridge": 1.6,
       "definc": 0.0,
       "defr": 0.0,
       "qoq": 22.9,
       "bb": 0,
       "div": 14.8
      }
     ],
     "note": "来源：futu corporate-actions 回购/分红 + financials 资产负债表（2026-12-13）+ 腾讯行情（2026-12-11）。净现金含现金、定存，扣减银行借款、长期借款、可转债、租赁负债；负值=净负债。股东回报率因回购仅取最近20笔，为下限估计。"
    },
    {
     "type": "table",
     "title": "费用率三件套与 QoQ（经营杠杆）",
     "subtitle": "销售/研发/管理费用 ÷ 最近单季营收；QoQ 为最新单季营收环比",
     "columns": [
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "sell",
       "label": "销售费用率(%)",
       "type": "pct",
       "digits": 1
      },
      {
       "key": "rd",
       "label": "研发费用率(%)",
       "type": "pct",
       "digits": 1
      },
      {
       "key": "admin",
       "label": "管理费用率(%)",
       "type": "pct",
       "digits": 1
      },
      {
       "key": "qoq",
       "label": "营收QoQ(%)",
       "type": "pct",
       "digits": 1
      }
     ],
     "rows": [
      {
       "name": "腾讯控股",
       "yield": 1.59,
       "nc": 3.52,
       "netcash": 946.6,
       "sell": 5.9,
       "rd": null,
       "admin": 21.3,
       "np": 636.1,
       "nongaap": 742.1,
       "bridge": 106.0,
       "definc": 1438.8,
       "defr": 69.4,
       "qoq": 1.2,
       "bb": 20.07,
       "div": 481.8
      },
      {
       "name": "阿里巴巴-W",
       "yield": 1.24,
       "nc": -6.49,
       "netcash": -930.0,
       "sell": 15.2,
       "rd": 8.3,
       "admin": 3.7,
       "np": 645.8,
       "nongaap": 646.7,
       "bridge": 0.9,
       "definc": 841.2,
       "defr": 31.0,
       "qoq": 1.0,
       "bb": 4.31,
       "div": 204.75
      },
      {
       "name": "美团-W",
       "yield": 1.42,
       "nc": 4.11,
       "netcash": 155.6,
       "sell": 23.4,
       "rd": 6.7,
       "admin": 2.9,
       "np": 20.7,
       "nongaap": 7.5,
       "bridge": -13.2,
       "definc": 62.6,
       "defr": 5.4,
       "qoq": 10.4,
       "bb": 62.92,
       "div": 0
      },
      {
       "name": "京东集团-SW",
       "yield": 3.68,
       "nc": 19.52,
       "netcash": 477.0,
       "sell": 5.0,
       "rd": 2.5,
       "admin": 1.1,
       "np": 65.0,
       "nongaap": 346.2,
       "bridge": 281.2,
       "definc": 25.7,
       "defr": 0.8,
       "qoq": -10.6,
       "bb": 0,
       "div": 105.39
      },
      {
       "name": "快手-W",
       "yield": 4.13,
       "nc": -5.48,
       "netcash": -42.9,
       "sell": 30.0,
       "rd": 16.4,
       "admin": 5.0,
       "np": -9.6,
       "nongaap": -13.4,
       "bridge": -3.8,
       "definc": 0.0,
       "defr": 0.0,
       "qoq": -11.1,
       "bb": 8.23,
       "div": 29.67
      },
      {
       "name": "百度集团-SW",
       "yield": 0.16,
       "nc": 53.56,
       "netcash": 777.3,
       "sell": 17.7,
       "rd": 15.7,
       "admin": null,
       "np": 13.9,
       "nongaap": 15.2,
       "bridge": 1.3,
       "definc": 15.2,
       "defr": 4.9,
       "qoq": -1.7,
       "bb": 2.69,
       "div": 0
      },
      {
       "name": "网易-S",
       "yield": 0.55,
       "nc": 29.02,
       "netcash": 1339.7,
       "sell": 14.7,
       "rd": 16.9,
       "admin": 3.0,
       "np": 84.0,
       "nongaap": 84.5,
       "bridge": 0.5,
       "definc": 0.0,
       "defr": 0.0,
       "qoq": -7.5,
       "bb": 0.19,
       "div": 29.34
      },
      {
       "name": "小米集团-W",
       "yield": 0.17,
       "nc": 25.2,
       "netcash": 1333.2,
       "sell": 8.0,
       "rd": 8.6,
       "admin": 1.5,
       "np": 38.8,
       "nongaap": 31.2,
       "bridge": -7.6,
       "definc": 0.0,
       "defr": 0.0,
       "qoq": -1.5,
       "bb": 10.71,
       "div": 0
      },
      {
       "name": "哔哩哔哩-W",
       "yield": 7.96,
       "nc": 44.03,
       "netcash": 148.7,
       "sell": 13.4,
       "rd": 12.1,
       "admin": 6.1,
       "np": 5.1,
       "nongaap": 4.9,
       "bridge": -0.2,
       "definc": 45.7,
       "defr": 54.9,
       "qoq": 4.8,
       "bb": 31.51,
       "div": 0
      },
      {
       "name": "携程集团-S",
       "yield": 0.69,
       "nc": 30.9,
       "netcash": 565.8,
       "sell": 24.1,
       "rd": 22.0,
       "admin": 6.4,
       "np": 48.2,
       "nongaap": 49.8,
       "bridge": 1.6,
       "definc": 0.0,
       "defr": 0.0,
       "qoq": 22.9,
       "bb": 0,
       "div": 14.8
      }
     ],
     "note": "来源：futu financials 利润表原生单季值（2026Q3/阿里FY27Q2）。销售费用率=销售费用/营收；研发费用率=研发费用/营收；「—」表示接口未按该科目披露（腾讯研发费用并入行政开支，未单列）。"
    },
    {
     "type": "table",
     "title": "Non-GAAP 桥与递延收入（盈利质量与蓄水池）",
     "subtitle": "Non-GAAP = IFRS 归母净利 + 税前特殊项 + 经营特殊项；递延收入=流动+非流动合约负债",
     "columns": [
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "np",
       "label": "IFRS净利(亿)",
       "digits": 1
      },
      {
       "key": "nongaap",
       "label": "Non-GAAP(亿)",
       "digits": 1
      },
      {
       "key": "bridge",
       "label": "桥接差额(亿)",
       "digits": 1
      },
      {
       "key": "definc",
       "label": "递延收入(亿)",
       "digits": 0
      },
      {
       "key": "defr",
       "label": "递延/营收(%)",
       "type": "pct",
       "digits": 1
      }
     ],
     "rows": [
      {
       "name": "腾讯控股",
       "yield": 1.59,
       "nc": 3.52,
       "netcash": 946.6,
       "sell": 5.9,
       "rd": null,
       "admin": 21.3,
       "np": 636.1,
       "nongaap": 742.1,
       "bridge": 106.0,
       "definc": 1438.8,
       "defr": 69.4,
       "qoq": 1.2,
       "bb": 20.07,
       "div": 481.8
      },
      {
       "name": "阿里巴巴-W",
       "yield": 1.24,
       "nc": -6.49,
       "netcash": -930.0,
       "sell": 15.2,
       "rd": 8.3,
       "admin": 3.7,
       "np": 645.8,
       "nongaap": 646.7,
       "bridge": 0.9,
       "definc": 841.2,
       "defr": 31.0,
       "qoq": 1.0,
       "bb": 4.31,
       "div": 204.75
      },
      {
       "name": "美团-W",
       "yield": 1.42,
       "nc": 4.11,
       "netcash": 155.6,
       "sell": 23.4,
       "rd": 6.7,
       "admin": 2.9,
       "np": 20.7,
       "nongaap": 7.5,
       "bridge": -13.2,
       "definc": 62.6,
       "defr": 5.4,
       "qoq": 10.4,
       "bb": 62.92,
       "div": 0
      },
      {
       "name": "京东集团-SW",
       "yield": 3.68,
       "nc": 19.52,
       "netcash": 477.0,
       "sell": 5.0,
       "rd": 2.5,
       "admin": 1.1,
       "np": 65.0,
       "nongaap": 346.2,
       "bridge": 281.2,
       "definc": 25.7,
       "defr": 0.8,
       "qoq": -10.6,
       "bb": 0,
       "div": 105.39
      },
      {
       "name": "快手-W",
       "yield": 4.13,
       "nc": -5.48,
       "netcash": -42.9,
       "sell": 30.0,
       "rd": 16.4,
       "admin": 5.0,
       "np": -9.6,
       "nongaap": -13.4,
       "bridge": -3.8,
       "definc": 0.0,
       "defr": 0.0,
       "qoq": -11.1,
       "bb": 8.23,
       "div": 29.67
      },
      {
       "name": "百度集团-SW",
       "yield": 0.16,
       "nc": 53.56,
       "netcash": 777.3,
       "sell": 17.7,
       "rd": 15.7,
       "admin": null,
       "np": 13.9,
       "nongaap": 15.2,
       "bridge": 1.3,
       "definc": 15.2,
       "defr": 4.9,
       "qoq": -1.7,
       "bb": 2.69,
       "div": 0
      },
      {
       "name": "网易-S",
       "yield": 0.55,
       "nc": 29.02,
       "netcash": 1339.7,
       "sell": 14.7,
       "rd": 16.9,
       "admin": 3.0,
       "np": 84.0,
       "nongaap": 84.5,
       "bridge": 0.5,
       "definc": 0.0,
       "defr": 0.0,
       "qoq": -7.5,
       "bb": 0.19,
       "div": 29.34
      },
      {
       "name": "小米集团-W",
       "yield": 0.17,
       "nc": 25.2,
       "netcash": 1333.2,
       "sell": 8.0,
       "rd": 8.6,
       "admin": 1.5,
       "np": 38.8,
       "nongaap": 31.2,
       "bridge": -7.6,
       "definc": 0.0,
       "defr": 0.0,
       "qoq": -1.5,
       "bb": 10.71,
       "div": 0
      },
      {
       "name": "哔哩哔哩-W",
       "yield": 7.96,
       "nc": 44.03,
       "netcash": 148.7,
       "sell": 13.4,
       "rd": 12.1,
       "admin": 6.1,
       "np": 5.1,
       "nongaap": 4.9,
       "bridge": -0.2,
       "definc": 45.7,
       "defr": 54.9,
       "qoq": 4.8,
       "bb": 31.51,
       "div": 0
      },
      {
       "name": "携程集团-S",
       "yield": 0.69,
       "nc": 30.9,
       "netcash": 565.8,
       "sell": 24.1,
       "rd": 22.0,
       "admin": 6.4,
       "np": 48.2,
       "nongaap": 49.8,
       "bridge": 1.6,
       "definc": 0.0,
       "defr": 0.0,
       "qoq": 22.9,
       "bb": 0,
       "div": 14.8
      }
     ],
     "note": "来源：futu financials 利润表/资产负债表（2026-12-13）。桥接差额基于「Special Items of Pretax Income」+「Other Operating Expenses - Special Items」，为近似口径（C 类），非公司披露的 Non-IFRS 净利；腾讯 2026Q3 桥接差额 +106 亿，需以公司业绩公告原文交叉核对。递延收入为合约负债，游戏/订阅公司的收入蓄水池。"
    }
   ]
  },
  {
   "id": "method",
   "label": "方法论与分级",
   "hero": {
    "eyebrow": "METHODOLOGY & DATA GRADE",
    "title": "研究纪律 <em>与数据可靠度分级</em>",
    "lead": "采用与 metals / semiconductor 板块一致的方法论骨架：<b>A/B/C 数据分级</b>、<b>事实与推演分层</b>、<b>逐数标记</b>。事实为 A/B 类可作为底稿；评分、阈值、预测为 C 类研究判断，<b>不进入主线结论</b>。"
   },
   "blocks": [
    {
     "type": "gradebox",
     "title": "数据可靠度分级（A/B/C）",
     "subtitle": "每个关键数字都带分级；与港股研究终端其它板块统一",
     "grades": [
      {
       "level": "A",
       "name": "一手 / 官方",
       "desc": "港交所披露原文、公司财报与公告、futu CLI 原始财务字段、官方统计。可直接引用为事实底稿。",
       "ex": "futu financials 利润表/分部收入、港交所每日沽空、CCASS 持股、腾讯行情接口"
      },
      {
       "level": "B",
       "name": "二手机构 / 媒体转述",
       "desc": "研究机构数据经媒体或第三方转述；可引用但须标来源与「二手」，关键结论尽量找一手交叉。",
       "ex": "伽马数据游戏收入（新华网转述）、QuestMobile 广告规模（艾媒网转述）、公司业绩公告 MAU/DAU 经媒体转述"
      },
      {
       "level": "C",
       "name": "框架推演 / 线索",
       "desc": "框架自建评分、阈值、周期定位、概率、单源口述。只作机制示意与观察清单，不作事实、不进主线。",
       "ex": "周期温度评分、评分卡分值、交易触发器阈值、证伪状态、产业链传导角色"
      }
     ],
     "marks": [
      {
       "t": "作者推算",
       "k": "p",
       "d": "由已引数据做的算术推导，推导式写在旁边，非来源原话（如\"3季合计(自算)\"）。"
      },
      {
       "t": "待核实",
       "k": "w",
       "d": "来源存在但未取得一手原文，或口径存疑，不进主线结论（如用户 MAU/DAU 转述值）。"
      },
      {
       "t": "单一来源",
       "k": "a",
       "d": "仅一个来源支持，未找到第二独立来源，先标注再引用。"
      },
      {
       "t": "作者观点",
       "k": "w",
       "d": "材料作者的评级/目标价/概率，仅登记不采纳。"
      },
      {
       "t": "非来自材料",
       "k": "o",
       "d": "框架判断或常识性描述，用于机制说明（如传导链角色标注）。"
      }
     ],
     "note": "分级体系迁移自本终端 metals / semiconductor 板块统一框架。本站对每个视图的数据来源条给出可靠度；对评分卡、阈值与周期定位显式标注「研究判断 / C 类」。"
    },
    {
     "type": "sourcebar",
     "title": "本页主要数据来源与可靠度",
     "subtitle": "逐项标注来源、级别与数据日期",
     "items": [
      {
       "label": "财务三表/分部/一致预期/估值分位",
       "src": "富途 futu CLI skill",
       "level": "official",
       "date": "财务 2026Q3；估值 2026-12-13"
      },
      {
       "label": "行情 / PE / PB / 市值 / 52周",
       "src": "腾讯财经行情接口",
       "level": "free",
       "date": "2026-12-11"
      },
      {
       "label": "已实现波动率 RV20/RV60",
       "src": "腾讯日K线本地计算",
       "level": "free",
       "date": "2026-12-11"
      },
      {
       "label": "南向持股",
       "src": "东方财富沪深港通（源于港交所 CCASS）",
       "level": "free",
       "date": "2026-12-11"
      },
      {
       "label": "每日沽空",
       "src": "东方财富（源于港交所沽空披露）",
       "level": "free",
       "date": "2026-12-11"
      },
      {
       "label": "官方回购",
       "src": "富途 corporate-actions（港交所披露）",
       "level": "official",
       "date": "最新 2026-10"
      },
      {
       "label": "用户 MAU/DAU",
       "src": "公司公告经媒体转述",
       "level": "proxy",
       "date": "2026Q3"
      },
      {
       "label": "行业游戏/广告规模",
       "src": "伽马数据/QuestMobile 经媒体转述",
       "level": "proxy",
       "date": "2026H1"
      },
      {
       "label": "周期温度/评分卡/触发器",
       "src": "本页框架设定",
       "level": "judge",
       "date": "2026-12"
      }
     ],
     "note": "标注说明：<span class=\"lv lv-free\">免费真实</span>/<span class=\"lv lv-proxy\">代理口径</span>/<span class=\"lv lv-judge\">研究判断</span>；「一手/官方」按免费真实同级处理。付费未接入项（Wind 一致预期原始库、QuestMobile 原始库、七麦/Sensor Tower）不展示未核验数值。"
    },
    {
     "type": "prose",
     "title": "事实与推演的分层原则",
     "html": "<p>本页所有视图遵循一条纪律：<b>客观数据（A/B 类）与研究判断（C 类）物理隔离</b>。表格与图表中的数值均为可核验数据并标注来源日期；周期定位仪、评分卡、触发器、证伪状态、传导链角色均为<b>框架推演（C 类）</b>，在其标题或注释中显式标注，<b>不作为事实、不构成投资建议</b>。</p><p>「3季合计(自算)」为由 futu 原生单季值相加的派生值（作者推算标记），非财报直接披露的 9 个月累计；因口径差异与东财累计值存在差距，已在相应视图标注。</p>"
    }
   ]
  },
  {
   "id": "macro",
   "label": "宏观与指引",
   "hero": {
    "eyebrow": "MACRO & GUIDANCE",
    "title": "利率 · 汇率 · 社零 · 管理层指引",
    "lead": "互联网是长久期资产，贴现率与汇率决定估值分母。本页接入 FRED 10年期美债、ECB 汇率、国家统计局社零、恒生科技/KWEB/QQQ 行情；Guidance 以 futu 一致预期作为可核验替代，不编造电话会原文。"
   },
   "blocks": [
    {
     "type": "table",
     "title": "利率与汇率面板（估值分母）",
     "subtitle": "US10Y 为成长股贴现率基准；USD/CNH 影响中概盈利折算与外资配置",
     "columns": [
      {
       "key": "k",
       "label": "指标",
       "align": "left"
      },
      {
       "key": "v",
       "label": "数值",
       "digits": 2
      },
      {
       "key": "d",
       "label": "日期",
       "align": "left"
      },
      {
       "key": "s",
       "label": "来源",
       "align": "left"
      }
     ],
     "rows": [
      {
       "k": "10年期美债收益率(%)",
       "v": 4.93,
       "d": "2026-12-10",
       "s": "FRED DGS10"
      },
      {
       "k": "一年前 US10Y(%)",
       "v": 4.0,
       "d": "—",
       "s": "FRED DGS10"
      },
      {
       "k": "USD/CNY",
       "v": 6.6806,
       "d": "2026-12-11",
       "s": "Frankfurter/ECB"
      },
      {
       "k": "USD/HKD",
       "v": 7.8328,
       "d": "2026-12-11",
       "s": "Frankfurter/ECB"
      },
      {
       "k": "HKD/CNY",
       "v": 0.8529,
       "d": "2026-12-11",
       "s": "自算(USDCNY/USDHKD)"
      }
     ],
     "note": "来源：FRED（DGS10）+ Frankfurter/ECB 汇率，日期见各行。US10Y 4.93% 较一年前 4.00% 上行约 93bp，对长久期成长股估值构成压制；汇率用于 AH/ADR 折算与盈利换算。"
    },
    {
     "type": "table",
     "title": "板块指数与 ETF 资金面",
     "subtitle": "指数点位与 52 周位置；KWEB/QQQ 为资金流向代理",
     "columns": [
      {
       "key": "k",
       "label": "标的",
       "align": "left"
      },
      {
       "key": "v",
       "label": "现价",
       "digits": 2
      },
      {
       "key": "pct",
       "label": "当日(%)",
       "type": "pct",
       "digits": 2
      },
      {
       "key": "lo",
       "label": "52周低",
       "digits": 2
      },
      {
       "key": "hi",
       "label": "52周高",
       "digits": 2
      },
      {
       "key": "pos",
       "label": "52周位置(%)",
       "digits": 1
      }
     ],
     "rows": [
      {
       "k": "恒生科技指数",
       "v": 3560.25,
       "pct": 0.31,
       "lo": 3367.15,
       "hi": 6001.02,
       "pos": 7.3
      },
      {
       "k": "中国海外互联网ETF-KraneShares",
       "v": 22.39,
       "pct": 3.27,
       "lo": 20.44,
       "hi": 37.73,
       "pos": 11.3
      },
      {
       "k": "纳指100ETF-Invesco",
       "v": 640.57,
       "pct": 1.26,
       "lo": 554.43,
       "hi": 762.86,
       "pos": 41.3
      }
     ],
     "note": "来源：腾讯行情（2026-12-11）。恒生科技指数 52 周位置约 8%、KWEB 约 11%，板块处深度低位；QQQ 位置约 34%。资金流数据（申赎）需用付费源，本页以价格位置代理。"
    },
    {
     "type": "table",
     "title": "社会消费品零售总额（宏观消费）",
     "subtitle": "月度社零与网上零售；消费是广告/电商变现的起点",
     "columns": [
      {
       "key": "m",
       "label": "月份",
       "align": "left"
      },
      {
       "key": "v",
       "label": "当月(亿元)",
       "digits": 1
      },
      {
       "key": "yoy",
       "label": "当月同比(%)",
       "type": "pct",
       "digits": 1
      },
      {
       "key": "cum",
       "label": "累计(亿元)",
       "digits": 1
      },
      {
       "key": "cump",
       "label": "累计同比(%)",
       "type": "pct",
       "digits": 1
      }
     ],
     "rows": [
      {
       "m": "2026年10月份",
       "v": 46462.5,
       "yoy": 0.4,
       "cum": 416463.8,
       "cump": 1.0
      },
      {
       "m": "2026年09月份",
       "v": 42432.5,
       "yoy": 1.1,
       "cum": 370001.3,
       "cump": 1.1
      },
      {
       "m": "2026年08月份",
       "v": 39824.4,
       "yoy": 0.4,
       "cum": 327568.8,
       "cump": 1.1
      },
      {
       "m": "2026年07月份",
       "v": 39022.3,
       "yoy": 0.6,
       "cum": 287744.4,
       "cump": 1.2
      },
      {
       "m": "2026年06月份",
       "v": 42690.7,
       "yoy": 1.0,
       "cum": 248722.1,
       "cump": 1.3
      },
      {
       "m": "2026年05月份",
       "v": 41090.0,
       "yoy": -0.6,
       "cum": 206031.4,
       "cump": 1.4
      },
      {
       "m": "2026年04月份",
       "v": 37246.5,
       "yoy": 0.2,
       "cum": 164941.5,
       "cump": 1.9
      },
      {
       "m": "2026年03月份",
       "v": 41616.0,
       "yoy": 1.7,
       "cum": 127694.9,
       "cump": 2.4
      }
     ],
     "note": "来源：国家统计局（经 akshare macro_china_consumer_goods_retail 免费接口，2026-12-13 取数）。2026年10月社零同比 +0.4%、累计 +1.0%，消费复苏偏弱，与互联网广告 H1 +7.1% 的结构性增长并存；网上零售额细分需国家统计局月度新闻稿，付费终端未接入。"
    },
    {
     "type": "table",
     "title": "管理层指引 · 一致预期替代（可核验）",
     "subtitle": "futu 年度一致预期 EPS（未来三个财年）；无电话会原文的免费稳定源，故不编造 Guidance",
     "columns": [
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "cur",
       "label": "币种",
       "align": "left"
      },
      {
       "key": "y1",
       "label": "FY+1 EPS",
       "digits": 2
      },
      {
       "key": "y2",
       "label": "FY+2 EPS",
       "digits": 2
      },
      {
       "key": "y3",
       "label": "FY+3 EPS",
       "digits": 2
      },
      {
       "key": "n",
       "label": "分析师数",
       "digits": 0
      }
     ],
     "rows": [
      {
       "name": "腾讯控股",
       "cur": "CNY",
       "y1": 24.633,
       "y2": 24.2069,
       "y3": 26.9295,
       "n": 26
      },
      {
       "name": "阿里巴巴-W",
       "cur": "CNY",
       "y1": 5.6712,
       "y2": 6.9046,
       "y3": null,
       "n": 11
      },
      {
       "name": "美团-W",
       "cur": "CNY",
       "y1": -0.5079,
       "y2": 2.4678,
       "y3": 4.6209,
       "n": 19
      },
      {
       "name": "京东集团-SW",
       "cur": "HKD",
       "y1": 8.7217,
       "y2": 13.5909,
       "y3": 15.9655,
       "n": 6
      },
      {
       "name": "快手-W",
       "cur": "CNY",
       "y1": 1.1034,
       "y2": 1.0626,
       "y3": 1.25,
       "n": 17
      },
      {
       "name": "百度集团-SW",
       "cur": "CNY",
       "y1": 3.5387,
       "y2": 3.8938,
       "y3": 4.6981,
       "n": 7
      }
     ],
     "note": "来源：futu financials-estimate --period-type ANNUAL（2026-12-13）。本表为分析师一致预期，非公司官方 Guidance；公司电话会纪要与管理层指引原文需付费终端或 IR 原文，本页不编造。NTM PE 用 FY+1/FY+2 均值计算。"
    }
   ]
  },
  {
   "id": "scenario",
   "label": "情景与赔率",
   "hero": {
    "eyebrow": "SCENARIO & ODDS",
    "title": "三情景估值 · 概率加权 · 赔率表",
    "lead": "以 NTM EPS 为锚，给出悲观/中性/乐观三档 PE（相对当前 NTM 的 0.65×/1.0×/1.5×），叠加主观概率得期望估值。全部为 C 类研究判断（阈值与概率由框架设定），不构成投资建议。"
   },
   "blocks": [
    {
     "type": "table",
     "title": "SOTP 分部估值（示意框架）",
     "subtitle": "按分部收入 × 同业 PS 区间；不含投资组合与净现金加回，仅示意方法",
     "columns": [
      {
       "key": "co",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "seg",
       "label": "分部",
       "align": "left"
      },
      {
       "key": "rev",
       "label": "分部收入(亿元)",
       "digits": 1
      },
      {
       "key": "ps",
       "label": "PS区间(×)",
       "align": "left"
      },
      {
       "key": "lo",
       "label": "估值下限(亿元)",
       "digits": 0
      },
      {
       "key": "hi",
       "label": "估值上限(亿元)",
       "digits": 0
      }
     ],
     "rows": [
      {
       "co": "腾讯控股",
       "seg": "Value-added services",
       "rev": 1945.2,
       "ps": "2–6",
       "lo": 3890.0,
       "hi": 11671.0
      },
      {
       "co": "腾讯控股",
       "seg": "Financial technology and corporate services",
       "rev": 1201.7,
       "ps": "2–6",
       "lo": 2403.0,
       "hi": 7210.0
      },
      {
       "co": "腾讯控股",
       "seg": "Marketing service",
       "rev": 817.4,
       "ps": "2–6",
       "lo": 1635.0,
       "hi": 4904.0
      },
      {
       "co": "腾讯控股",
       "seg": "Other",
       "rev": 48.1,
       "ps": "2–6",
       "lo": 96.0,
       "hi": 289.0
      },
      {
       "co": "阿里巴巴-W",
       "seg": "中国电商-客户管理",
       "rev": 1575.8,
       "ps": "2–6",
       "lo": 3152.0,
       "hi": 9455.0
      },
      {
       "co": "阿里巴巴-W",
       "seg": "中国即时零售",
       "rev": 1120.5,
       "ps": "2–6",
       "lo": 2241.0,
       "hi": 6723.0
      },
      {
       "co": "阿里巴巴-W",
       "seg": "AI云与算力服务",
       "rev": 1094.1,
       "ps": "2–6",
       "lo": 2188.0,
       "hi": 6565.0
      },
      {
       "co": "阿里巴巴-W",
       "seg": "All other",
       "rev": 565.2,
       "ps": "2–6",
       "lo": 1130.0,
       "hi": 3391.0
      },
      {
       "co": "阿里巴巴-W",
       "seg": "国际电商",
       "rev": 534.8,
       "ps": "2–6",
       "lo": 1070.0,
       "hi": 3209.0
      },
      {
       "co": "阿里巴巴-W",
       "seg": "中国电商-直营、物流及其他",
       "rev": 518.2,
       "ps": "2–6",
       "lo": 1036.0,
       "hi": 3109.0
      },
      {
       "co": "阿里巴巴-W",
       "seg": "全球批发",
       "rev": 281.7,
       "ps": "2–6",
       "lo": 563.0,
       "hi": 1690.0
      },
      {
       "co": "阿里巴巴-W",
       "seg": "AI实验室与应用",
       "rev": 77.7,
       "ps": "2–6",
       "lo": 155.0,
       "hi": 466.0
      }
     ],
     "note": "来源：futu financials revenue 分部收入（2026-12-13）；PS 倍数区间为本框架假设（C 类，非市场共识）。<b>正式 SOTP 需对成熟业务用 PE、高增长业务用 PS、投资组合按市值折价、净现金加回</b>；本表仅展示方法骨架，不可直接用于目标价。"
    },
    {
     "type": "table",
     "title": "三情景 PE 与概率加权",
     "subtitle": "悲观=当前NTM×0.65、中性=当前NTM、乐观=当前NTM×1.5；概率为研究判断（C类）",
     "columns": [
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "pe",
       "label": "当前NTM PE",
       "digits": 1
      },
      {
       "key": "bear",
       "label": "悲观PE",
       "digits": 1
      },
      {
       "key": "base",
       "label": "中性PE",
       "digits": 1
      },
      {
       "key": "bull",
       "label": "乐观PE",
       "digits": 1
      },
      {
       "key": "p",
       "label": "悲观概率",
       "type": "pct",
       "digits": 0
      }
     ],
     "rows": [
      {
       "name": "腾讯控股",
       "pe": 12.13,
       "bear": 7.9,
       "base": 12.13,
       "bull": 18.2,
       "p": 0.25
      },
      {
       "name": "阿里巴巴-W",
       "pe": 11.45,
       "bear": 7.4,
       "base": 11.45,
       "bull": 17.2,
       "p": 0.25
      },
      {
       "name": "美团-W",
       "pe": 62.58,
       "bear": 40.7,
       "base": 62.58,
       "bull": 93.9,
       "p": 0.2
      },
      {
       "name": "京东集团-SW",
       "pe": 9.55,
       "bear": 6.2,
       "base": 9.55,
       "bull": 14.3,
       "p": 0.2
      },
      {
       "name": "快手-W",
       "pe": 16.81,
       "bear": 10.9,
       "base": 16.81,
       "bull": 25.2,
       "p": 0.15
      },
      {
       "name": "百度集团-SW",
       "pe": 14.28,
       "bear": 9.3,
       "base": 14.28,
       "bull": 21.4,
       "p": 0.2
      },
      {
       "name": "网易-S",
       "pe": 12.24,
       "bear": 8.0,
       "base": 12.24,
       "bull": 18.4,
       "p": 0.2
      },
      {
       "name": "小米集团-W",
       "pe": 20.63,
       "bear": 13.4,
       "base": 20.63,
       "bull": 30.9,
       "p": 0.2
      }
     ],
     "note": "情景倍数与概率均为框架假设（C 类），用于展示赔率计算方法，不代表对未来价格的预测。实际使用需以公司 IR 原文、行业增速与宏观贴现率校准。"
    },
    {
     "type": "viewpoint",
     "tag": "使用纪律",
     "sub": "赔率不是方向",
     "items": [
      {
       "tag": "赔率优先",
       "html": "先算「下行空间/上行空间」，再决定是否进入；赔率 <0.5 的标的即使看多也不追。"
      },
      {
       "tag": "证伪绑定",
       "html": "每个情景必须绑定一个可观测的证伪信号（见「催化与风险」页），信号触发即重估概率。"
      },
      {
       "tag": "C类隔离",
       "html": "本页全部倍数与概率为研究判断，不与客观数据混排；不得作为事实引用。"
      }
     ]
    }
   ]
  },
  {
   "id": "cycle",
   "label": "周期定位",
   "hero": {
    "eyebrow": "CYCLE POSITIONING",
    "title": "景气周期 <em>定位与持续性评分</em>",
    "lead": "用可核验的领先/同步指标做<b>周期温度定位</b>，用<b>评分卡</b>评估景气持续性。温度位置与分值均为<b>研究判断（C 类）</b>；信号数值为真实数据并标注来源。"
   },
   "blocks": [
    {
     "type": "cyclegauge",
     "position": 2,
     "score": 56,
     "asof": "2026-12-13",
     "labels": [
      "底部",
      "复苏",
      "上行中后段",
      "顶部"
     ],
     "color": "#c8322b",
     "signals": [
      {
       "name": "头部收入增速",
       "value": "+7.5%（腾讯Q3单季）",
       "dir": "up",
       "src": "futu financials · A"
      },
      {
       "name": "行业广告增速",
       "value": "+7.1%（2026H1）",
       "dir": "up",
       "src": "QuestMobile 转述 · B"
      },
      {
       "name": "游戏市场增速",
       "value": "+12.2%（2026H1）",
       "dir": "up",
       "src": "伽马数据转述 · B"
      },
      {
       "name": "板块近一年收益",
       "value": "-42.3%（中位）",
       "dir": "down",
       "src": "腾讯行情 · A"
      },
      {
       "name": "南向20日持股",
       "value": "+3.95%（中位）",
       "dir": "up",
       "src": "CCASS · A"
      }
     ],
     "note": "周期位置「上行中后段」与温度 56/100 为<b>研究判断（C 类）</b>：盈利与广告/游戏增速仍向上，但板块近一年收益为负、估值处历史偏低分位，呈现「基本面改善、估值未修复」的错位。信号数值为真实数据（A/B 类）。判断日期 2026-12-13。"
    },
    {
     "type": "scorecard",
     "title": "景气持续性评分卡",
     "subtitle": "6 维各 0/0.5/1 分、满分 6｜框架作者量化（C 类，示意，不作排序）",
     "max": 1,
     "items": [
      {
       "name": "盈利动能",
       "score": 1,
       "evidence": "头部公司最新单季收入正增长，腾讯 +7.5%、阿里分部稳健",
       "counter": "快手/美团利润波动，增长质量分化",
       "observe": "下一季收入与净利同比"
      },
      {
       "name": "广告景气",
       "score": 1,
       "evidence": "行业 2026H1 +7.1%，腾讯营销服务、B站广告增速跑赢",
       "counter": "宏观消费疲弱可能压制 Q4 投放",
       "observe": "季度广告收入增速"
      },
      {
       "name": "游戏供给",
       "score": 1,
       "evidence": "版号常态化发放（11月 212 款），行业 H1 +12.2%",
       "counter": "头部依赖长线产品，新游不确定性",
       "observe": "版号数量与头部新游流水"
      },
      {
       "name": "资金面",
       "score": 1,
       "evidence": "南向持股 20 日中位 +4.0%，持续净增持",
       "counter": "沽空比率个别公司偏高",
       "observe": "南向持股与沽空比率"
      },
      {
       "name": "估值修复",
       "score": 0.5,
       "evidence": "PE(TTM) 中位 13.5×、全市场估值分位偏低",
       "counter": "估值低位反映增长预期下修，非必然修复",
       "observe": "PE 分位与一致预期修正"
      },
      {
       "name": "资本开支/AI",
       "score": 0.5,
       "evidence": "AI 投入打开云与企业服务长期期权",
       "counter": "futu 无 CapEx 明细，无法量化自由现金流压力",
       "observe": "公司公告 CapEx 与云收入增速"
      }
     ],
     "total": 5,
     "note": "分值为框架作者量化（C 类），非事实、非预测，不做买卖排序。关键不确定处：AI 资本开支缺少免费量化字段，仅能定性；一致预期修正广度未接入原始库。"
    },
    {
     "type": "flowchain",
     "title": "传导链：宏观消费 → 平台流量 → 广告/电商/游戏变现 → 利润与股东回报",
     "subtitle": "环节角色为框架判断（C 类）；数据锚点为真实公开数据（A/B 类）",
     "nodes": [
      {
       "name": "宏观消费与广告预算",
       "role": "",
       "desc": "消费需求与广告主预算是互联网变现的起点；消费复苏先反映为广告与电商 GMV 预期。",
       "data": "互联网广告 2026H1 约 3853 亿元（+7.1%）",
       "src": "QuestMobile 转述 · B"
      },
      {
       "name": "平台流量（MAU/DAU/时长）",
       "role": "kpi",
       "desc": "用户规模见顶后，时长与变现效率比拉新更关键；快手/B站时长创新高但利润分化。",
       "data": "微信 MAU 14.49 亿、快手 DAU 4.17 亿",
       "src": "公司公告转述 · B"
      },
      {
       "name": "变现（广告/电商/游戏）",
       "role": "kpi",
       "desc": "广告增速、游戏版号与电商竞争决定收入弹性；即时零售补贴战会先抬升销售费用。",
       "data": "游戏 H1 +12.2%、腾讯金融科技及企服 H1 1201.7 亿",
       "src": "伽马数据/富途 · B/A"
      },
      {
       "name": "利润与利润率",
       "role": "",
       "desc": "降本增效后利润分化：腾讯稳健、美团扭亏、快手转亏；费用率比绝对增速更解释利润。",
       "data": "腾讯近三季归母净利 1777.2 亿元",
       "src": "富途 financials · A"
      },
      {
       "name": "股东回报（回购+分红）",
       "role": "acc",
       "desc": "回购与分红是估值底部的重要支撑；官方回购累计占比可用 futu corporate-actions 核验。",
       "data": "腾讯回购累计占比 0.55%（官方，2026-10）",
       "src": "futu corporate-actions · A"
      }
     ],
     "note": "环节角色与机制链条为框架判断（C 类，非事实）；每个节点下方数据锚点为真实公开数据并标来源与可靠度。「KPI变量」=决定下游变现效率的关键观测项。"
    }
   ]
  },
  {
   "id": "consensus",
   "label": "预期与估值分位",
   "hero": {
    "eyebrow": "CONSENSUS & VALUATION PERCENTILE",
    "title": "预期差 <em>与估值分位</em>",
    "lead": "补齐此前最大数据缺口：通过 futu CLI 免费获取<b>分析师一致预期 EPS</b>（实际 vs 预期惊喜值）与<b>真实估值分位</b>（全市场/所在板块排名），替代付费 Wind 一致预期。分析师数少或接口无数据的公司标注「—」，不编造。"
   },
   "blocks": [
    {
     "type": "sourcebar",
     "title": "付费源替代说明",
     "subtitle": "Wind 一致预期/估值分位 → futu 免费接口",
     "items": [
      {
       "label": "一致预期 EPS",
       "src": "futu financials-estimate（分析师一致预期均值）",
       "level": "official",
       "date": "2026-12-13"
      },
      {
       "label": "实际 vs 预期惊喜",
       "src": "由上项实际值/一致预期均值计算（作者推算）",
       "level": "judge",
       "date": "2026-12-13"
      },
      {
       "label": "估值分位",
       "src": "futu valuation（全市场/板块 PE 排名）",
       "level": "official",
       "date": "2026-12-13"
      },
      {
       "label": "Wind/Choice 原始库",
       "src": "付费，未接入",
       "level": "pay",
       "date": "—"
      }
     ],
     "note": "「惊喜值」为作者按 (实际/一致预期−1) 计算的派生指标（C 类推算），非 futu 原始字段；分析师数 < 3 的样本惊喜值波动大，仅作观察。估值分位为 futu 原始排名衍生（百分位越高=估值越贵）。"
    },
    {
     "type": "table",
     "title": "最新一期 EPS 惊喜值与估值分位",
     "subtitle": "惊喜值=(实际−一致预期)/一致预期；分位越高越贵；分析师数<3 的样本仅作观察",
     "columns": [
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "period",
       "label": "报告期",
       "align": "left"
      },
      {
       "key": "analysts",
       "label": "分析师数",
       "digits": 0
      },
      {
       "key": "actual",
       "label": "实际EPS",
       "digits": 2
      },
      {
       "key": "consensus",
       "label": "一致预期",
       "digits": 2
      },
      {
       "key": "surprise",
       "label": "惊喜值",
       "unit": "%",
       "type": "heat",
       "digits": 1
      },
      {
       "key": "mktpct",
       "label": "全市场分位",
       "unit": "%",
       "digits": 0
      },
      {
       "key": "plate",
       "label": "所在板块",
       "align": "left"
      },
      {
       "key": "platepct",
       "label": "板块分位",
       "unit": "%",
       "digits": 0
      }
     ],
     "rows": [
      {
       "name": "腾讯控股",
       "ticker": "00700",
       "analysts": 7,
       "period": "2026/Q3",
       "actual": 6.947,
       "consensus": 6.2873,
       "surprise": 10.5,
       "mktpct": 44.7,
       "plate": "数码解决方案服务",
       "platepct": 70.0
      },
      {
       "name": "阿里巴巴-W",
       "ticker": "09988",
       "analysts": 2,
       "period": "2027/Q2",
       "actual": 3.24,
       "consensus": 1.1831,
       "surprise": 173.9,
       "mktpct": 40.6,
       "plate": "线上零售商",
       "platepct": 42.0
      },
      {
       "name": "快手-W",
       "ticker": "01024",
       "analysts": 1,
       "period": "2026/Q3",
       "actual": -0.22,
       "consensus": -0.0449,
       "surprise": 390.0,
       "mktpct": 62.9,
       "plate": "互动媒体及服务",
       "platepct": 79.0
      },
      {
       "name": "百度集团-SW",
       "ticker": "09888",
       "analysts": 1,
       "period": "2026/Q2",
       "actual": 0.72,
       "consensus": 1.15,
       "surprise": -37.4,
       "mktpct": 30.0,
       "plate": "互动媒体及服务",
       "platepct": 43.0
      },
      {
       "name": "网易-S",
       "ticker": "09999",
       "analysts": 2,
       "period": "2026/Q3",
       "actual": 2.61,
       "consensus": 3.164,
       "surprise": -17.5,
       "mktpct": 34.4,
       "plate": "游戏软件",
       "platepct": 29.0
      },
      {
       "name": "小米集团-W",
       "ticker": "01810",
       "analysts": 6,
       "period": "2026/Q3",
       "actual": 0.15,
       "consensus": 0.1495,
       "surprise": 0.3,
       "mktpct": 22.3,
       "plate": "消费性电讯设备及零件",
       "platepct": 23.0
      },
      {
       "name": "哔哩哔哩-W",
       "ticker": "09626",
       "analysts": 2,
       "period": "2026/Q3",
       "actual": 1.14,
       "consensus": 1.0796,
       "surprise": 5.6,
       "mktpct": 22.5,
       "plate": "互动媒体及服务",
       "platepct": 21.0
      },
      {
       "name": "携程集团-S",
       "ticker": "09961",
       "analysts": 2,
       "period": "2026/Q3",
       "actual": 7.54,
       "consensus": 7.1351,
       "surprise": 5.7,
       "mktpct": null,
       "plate": null,
       "platepct": null
      }
     ],
     "note": "来源：富途 futu financials-estimate / valuation（2026-12-13，A 类）。惊喜值为作者推算（C 类）；分位=1−排名/总数，越高越贵。阿里 FY 口径按 4 月财年；分析师数少（如 2 位）时惊喜值代表性有限。",
     "csv": true
    },
    {
     "type": "table",
     "title": "机构与基金持股结构（futu 股东穿透）",
     "subtitle": "持股占比%；取占比最高的前 3 类；数据日期 2026-12-13",
     "columns": [
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "date",
       "label": "日期",
       "align": "left"
      },
      {
       "key": "top1",
       "label": "第一大类",
       "align": "left"
      },
      {
       "key": "top2",
       "label": "第二大类",
       "align": "left"
      },
      {
       "key": "top3",
       "label": "第三大类",
       "align": "left"
      }
     ],
     "rows": [
      {
       "name": "腾讯控股",
       "date": "2026-12-13",
       "top1": "Other 45.51%",
       "top2": "VC/PE Fund 23.2%",
       "top3": "Mutual Fund 21.56%",
       "inst_cnt": 5
      },
      {
       "name": "阿里巴巴-W",
       "date": "2026-12-13",
       "top1": "Other 56.37%",
       "top2": "Mutual Fund 32.11%",
       "top3": "Public Company 4.72%",
       "inst_cnt": 7
      },
      {
       "name": "美团-W",
       "date": "2026-12-13",
       "top1": "Other 57.26%",
       "top2": "Mutual Fund 29.9%",
       "top3": "Individual/Insider 11.06%",
       "inst_cnt": 4
      },
      {
       "name": "京东集团-SW",
       "date": "2026-12-13",
       "top1": "Other 47.22%",
       "top2": "Mutual Fund 33.52%",
       "top3": "Individual/Insider 12.33%",
       "inst_cnt": 7
      },
      {
       "name": "快手-W",
       "date": "2026-12-13",
       "top1": "Other 43.06%",
       "top2": "Mutual Fund 25.69%",
       "top3": "Individual/Insider 19.31%",
       "inst_cnt": 5
      },
      {
       "name": "百度集团-SW",
       "date": "2026-12-13",
       "top1": "Mutual Fund 37.81%",
       "top2": "Other 34.83%",
       "top3": "Individual/Insider 20.55%",
       "inst_cnt": 7
      },
      {
       "name": "网易-S",
       "date": "2026-12-13",
       "top1": "Individual/Insider 45.31%",
       "top2": "Mutual Fund 31.59%",
       "top3": "Other 20.63%",
       "inst_cnt": 4
      },
      {
       "name": "小米集团-W",
       "date": "2026-12-13",
       "top1": "Other 45.37%",
       "top2": "Individual/Insider 32.58%",
       "top3": "Mutual Fund 19.52%",
       "inst_cnt": 5
      },
      {
       "name": "哔哩哔哩-W",
       "date": "2026-12-13",
       "top1": "Mutual Fund 38.18%",
       "top2": "Individual/Insider 20.31%",
       "top3": "Public Company 15.96%",
       "inst_cnt": 7
      },
      {
       "name": "携程集团-S",
       "date": "2026-12-13",
       "top1": "Mutual Fund 48.15%",
       "top2": "Other 43.86%",
       "top3": "Hedge Fund 1.7%",
       "inst_cnt": 8
      }
     ],
     "note": "来源：富途 futu shareholders 股东穿透（A 类，2026-12-13）。「VC/PE、共同基金、个人/内部人」为 futu 分类口径；「其他」占比高表示穿透未完全归类，非单一股东。",
     "csv": true
    },
    {
     "type": "table",
     "title": "官方回购交叉验证（futu corporate-actions）",
     "subtitle": "累计占比=回购股数/总股本；近12笔合计金额供交叉验证",
     "columns": [
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "cum_pct",
       "label": "累计占比",
       "unit": "%",
       "digits": 2
      },
      {
       "key": "sum12",
       "label": "近12笔合计",
       "digits": 2
      },
      {
       "key": "cur",
       "label": "币种",
       "align": "left"
      },
      {
       "key": "lots",
       "label": "披露笔数",
       "digits": 0
      },
      {
       "key": "latest",
       "label": "最新一笔",
       "align": "left"
      }
     ],
     "rows": [
      {
       "name": "腾讯控股",
       "cum_pct": 0.55,
       "sum12": 10.01,
       "cur": "HKD",
       "latest": "2026-10-15",
       "lots": 10
      },
      {
       "name": "阿里巴巴-W",
       "cum_pct": 0.16,
       "sum12": 3.45,
       "cur": "USD",
       "latest": "2026-07-09",
       "lots": 10
      },
      {
       "name": "美团-W",
       "cum_pct": 0.05,
       "sum12": 23.82,
       "cur": "HKD",
       "latest": "2026-06-30",
       "lots": 10
      },
      {
       "name": "京东集团-SW",
       "cum_pct": null,
       "sum12": null,
       "cur": "HKD",
       "latest": "—",
       "lots": 0
      },
      {
       "name": "快手-W",
       "cum_pct": 1.65,
       "sum12": 4.4,
       "cur": "HKD",
       "latest": "2026-12-11",
       "lots": 10
      },
      {
       "name": "百度集团-SW",
       "cum_pct": 0.63,
       "sum12": 1.18,
       "cur": "HKD",
       "latest": "2026-12-11",
       "lots": 10
      },
      {
       "name": "网易-S",
       "cum_pct": 0.03,
       "sum12": 0.1,
       "cur": "USD",
       "latest": "2026-12-10",
       "lots": 10
      },
      {
       "name": "小米集团-W",
       "cum_pct": 0.68,
       "sum12": 5.15,
       "cur": "HKD",
       "latest": "2026-12-11",
       "lots": 10
      },
      {
       "name": "哔哩哔哩-W",
       "cum_pct": null,
       "sum12": 31.52,
       "cur": "HKD",
       "latest": "2026-11-04",
       "lots": 10
      },
      {
       "name": "携程集团-S",
       "cum_pct": null,
       "sum12": null,
       "cur": "HKD",
       "latest": "—",
       "lots": 0
      }
     ],
     "note": "来源：富途 futu corporate-actions --type buybacks（A 类，港交所回购披露）。「累计占比」为官方口径；「近12笔合计」仅为最近 12 条记录金额之和，非年度总额，勿与 K 线解析的年内累计金额直接相加。",
     "csv": true
    },
    {
     "type": "falsify",
     "title": "预期差观察清单",
     "subtitle": "一致预期修正方向是研究线索（C 类），非买卖信号",
     "companies": [
      {
       "name": "腾讯控股",
       "ticker": "0700.HK",
       "thesis": [
        "2026Q3 EPS 实际 6.947 vs 一致预期 6.287，惊喜 +10.5%",
        "7 位分析师覆盖，样本代表性较好",
        "未来 2026Q4 一致预期 EPS 5.18"
       ],
       "falsify": [
        "后续季度惊喜值转负且连续两季低于一致预期",
        "分析师数下降或一致预期被下调",
        "全市场估值分位升至历史高位"
       ],
       "data": "futu financials-estimate：2026Q3 实际/预期=6.947/6.2873，7 位分析师；valuation 全市场分位 44.7%"
      },
      {
       "name": "阿里巴巴-W",
       "ticker": "9988.HK",
       "thesis": [
        "FY 口径惊喜值波动大（+173.9%/−68.8%）",
        "仅 2 位分析师覆盖，代表性有限",
        "全市场估值分位 40.6%"
       ],
       "falsify": [
        "分析师数长期偏低导致一致预期失真",
        "惊喜值口径受财年错位影响",
        "需以公司公告原文交叉核对"
       ],
       "data": "futu financials-estimate：仅 2 位分析师；valuation 全市场分位 40.6%（A 类，但样本小）"
      }
     ],
     "note": "一致预期原始库为付费数据，本站以 futu 免费接口替代；惊喜值为推算（C 类），仅作研究线索，不构成买卖建议。"
    }
   ]
  },
  {
   "id": "crossmarket",
   "label": "跨市场与波动率",
   "hero": {
    "eyebrow": "CROSS-MARKET & VOLATILITY",
    "title": "跨市场对照 <em>与风险温度</em>",
    "lead": "把样本从 10 家扩到 <b>29 家</b>（港股/美股 ADR/A 股），做 AH/ADR 估值对照；用免费日K线<b>本地计算</b>已实现波动率 RV20/RV60 与历史分位，并用 futu 披露的<b>人均效能</b>观察组织效率。"
   },
   "blocks": [
    {
     "type": "table",
     "title": "跨市场样本行情与估值（PE 统一 NTM / PB 已补齐）",
     "subtitle": "29 家；PE 为 futu 一致预期 NTM（未来两财年均值，按汇率折回报价币种），A股为行情动态PE；PB 缺失用 futu 每股净资产自算；52周位置 A股用不复权日K自算",
     "columns": [
      {
       "key": "code",
       "label": "代码",
       "align": "left"
      },
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "market",
       "label": "市场",
       "align": "left"
      },
      {
       "key": "grp",
       "label": "分组",
       "align": "left"
      },
      {
       "key": "price",
       "label": "现价",
       "digits": 2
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
       "digits": 2
      },
      {
       "key": "pos",
       "label": "52周位置",
       "unit": "%",
       "digits": 0
      },
      {
       "key": "mktpct",
       "label": "全市场分位",
       "unit": "%",
       "digits": 0
      }
     ],
     "rows": [
      {
       "code": "HK.00700",
       "name": "腾讯控股",
       "market": "HK",
       "grp": "游戏社交",
       "price": 347.2,
       "pct": -0.63,
       "pe": 12.13,
       "pb": 1.53,
       "cap": 31562.4,
       "pos": 4.7,
       "mktpct": 45.0,
       "mkt_of": 1505,
       "time": "2026/12/11 16:08:42"
      },
      {
       "code": "HK.09988",
       "name": "阿里巴巴-W",
       "market": "HK",
       "grp": "电商",
       "price": 84.4,
       "pct": -1.06,
       "pe": 11.45,
       "pb": 1.17,
       "cap": 16809.2,
       "pos": 5.2,
       "mktpct": 41.0,
       "mkt_of": 1505,
       "time": "2026/12/11 16:08:42"
      },
      {
       "code": "HK.03690",
       "name": "美团-W",
       "market": "HK",
       "grp": "本地生活",
       "price": 71.9,
       "pct": 6.13,
       "pe": 62.58,
       "pb": 2.23,
       "cap": 4440.2,
       "pos": 23.1,
       "mktpct": null,
       "mkt_of": 1505,
       "time": "2026/12/11 16:08:41"
      },
      {
       "code": "HK.09618",
       "name": "京东集团-SW",
       "market": "HK",
       "grp": "电商",
       "price": 106.5,
       "pct": 1.04,
       "pe": 9.55,
       "pb": 3.73,
       "cap": 2865.9,
       "pos": 35.8,
       "mktpct": 32.0,
       "mkt_of": 1505,
       "time": "2026/12/11 16:08:39"
      },
      {
       "code": "HK.01024",
       "name": "快手-W",
       "market": "HK",
       "grp": "内容视频",
       "price": 21.34,
       "pct": 1.72,
       "pe": 16.81,
       "pb": 3.25,
       "cap": 917.7,
       "pos": 3.1,
       "mktpct": 63.0,
       "mkt_of": 1505,
       "time": "2026/12/11 16:08:42"
      },
      {
       "code": "HK.09888",
       "name": "百度集团-SW",
       "market": "HK",
       "grp": "搜索AI",
       "price": 62.2,
       "pct": -0.96,
       "pe": 14.28,
       "pb": 0.49,
       "cap": 1701.6,
       "pos": 3.1,
       "mktpct": 30.0,
       "mkt_of": 1505,
       "time": "2026/12/11 16:08:42"
      },
      {
       "code": "HK.09999",
       "name": "网易-S",
       "market": "HK",
       "grp": "游戏社交",
       "price": 169.1,
       "pct": 0.18,
       "pe": 12.24,
       "pb": 2.72,
       "cap": 5412.9,
       "pos": 25.1,
       "mktpct": 34.0,
       "mkt_of": 1505,
       "time": "2026/12/11 16:08:42"
      },
      {
       "code": "HK.01810",
       "name": "小米集团-W",
       "market": "HK",
       "grp": "智能硬件",
       "price": 24.1,
       "pct": -0.74,
       "pe": 20.63,
       "pb": 1.77,
       "cap": 6203.6,
       "pos": 12.6,
       "mktpct": 22.0,
       "mkt_of": 1505,
       "time": "2026/12/11 16:08:40"
      },
      {
       "code": "HK.09626",
       "name": "哔哩哔哩-W",
       "market": "HK",
       "grp": "内容视频",
       "price": 99.05,
       "pct": 3.23,
       "pe": 18.8,
       "pb": 2.03,
       "cap": 396.0,
       "pos": 8.6,
       "mktpct": 22.0,
       "mkt_of": 1505,
       "time": "2026/12/11 16:08:42"
      },
      {
       "code": "HK.09961",
       "name": "携程集团-S",
       "market": "HK",
       "grp": "在线旅行",
       "price": 341.0,
       "pct": 0.24,
       "pe": 17.35,
       "pb": 1.11,
       "cap": 2147.3,
       "pos": 14.6,
       "mktpct": 24.0,
       "mkt_of": 1505,
       "time": "2026/12/11 16:08:42"
      },
      {
       "code": "HK.09899",
       "name": "网易云音乐",
       "market": "HK",
       "grp": "内容视频",
       "price": 95.45,
       "pct": 2.47,
       "pe": 6.6,
       "pb": 1.24,
       "cap": 200.8,
       "pos": 12.3,
       "mktpct": 49.0,
       "mkt_of": 1505,
       "time": "2026/12/11 16:08:42"
      },
      {
       "code": "HK.02015",
       "name": "理想汽车-W",
       "market": "HK",
       "grp": "智能汽车",
       "price": 43.66,
       "pct": 4.95,
       "pe": 67.9,
       "pb": 1.02,
       "cap": 845.3,
       "pos": 9.2,
       "mktpct": null,
       "mkt_of": 1505,
       "time": "2026/12/11 16:08:40"
      },
      {
       "code": "HK.00268",
       "name": "金蝶国际",
       "market": "HK",
       "grp": "SaaS",
       "price": 8.15,
       "pct": 1.43,
       "pe": 278.44,
       "pb": 2.72,
       "cap": 286.4,
       "pos": 22.0,
       "mktpct": 5.0,
       "mkt_of": 1505,
       "time": "2026/12/11 16:08:36"
      },
      {
       "code": "HK.03888",
       "name": "金山软件",
       "market": "HK",
       "grp": "软件",
       "price": 20.56,
       "pct": 0.39,
       "pe": 12.73,
       "pb": 0.64,
       "cap": 282.6,
       "pos": 5.5,
       "mktpct": 51.0,
       "mkt_of": 1505,
       "time": "2026/12/11 16:08:42"
      },
      {
       "code": "HK.02618",
       "name": "京东物流",
       "market": "HK",
       "grp": "电商",
       "price": 8.895,
       "pct": -0.22,
       "pe": 8.02,
       "pb": null,
       "cap": 589.8,
       "pos": 5.9,
       "mktpct": 66.0,
       "mkt_of": 1505,
       "time": "2026/12/11 16:08:39"
      },
      {
       "code": "HK.09903",
       "name": "网龙",
       "market": "HK",
       "grp": "游戏社交",
       "price": 57.95,
       "pct": 2.93,
       "pe": -42.11,
       "pb": 4.34,
       "cap": 468.0,
       "pos": 6.5,
       "mktpct": null,
       "mkt_of": 1505,
       "time": "2026/12/11 16:08:42"
      },
      {
       "code": "US.BABA",
       "name": "阿里巴巴",
       "market": "US",
       "grp": "电商",
       "price": 87.22,
       "pct": 2.26,
       "pe": 10.89,
       "pb": 1.24,
       "cap": 2171.4,
       "pos": 6.3,
       "mktpct": 66.0,
       "mkt_of": 2995,
       "time": "2026-12-11 16:04:12"
      },
      {
       "code": "US.JD",
       "name": "京东",
       "market": "US",
       "grp": "电商",
       "price": 27.25,
       "pct": 3.3,
       "pe": 9.16,
       "pb": 1.1,
       "cap": 368.0,
       "pos": 34.7,
       "mktpct": 54.0,
       "mkt_of": 2995,
       "time": "2026-12-11 16:00:02"
      },
      {
       "code": "US.BIDU",
       "name": "百度",
       "market": "US",
       "grp": "搜索AI",
       "price": 65.84,
       "pct": 6.94,
       "pe": 14.94,
       "pb": 0.55,
       "cap": 223.7,
       "pos": 5.4,
       "mktpct": 47.0,
       "mkt_of": 2995,
       "time": "2026-12-11 16:00:02"
      },
      {
       "code": "US.NTES",
       "name": "网易",
       "market": "US",
       "grp": "游戏社交",
       "price": 110.24,
       "pct": 3.08,
       "pe": 12.33,
       "pb": 2.73,
       "cap": 708.0,
       "pos": 25.0,
       "mktpct": 58.0,
       "mkt_of": 2995,
       "time": "2026-12-11 16:00:02"
      },
      {
       "code": "US.BILI",
       "name": "哔哩哔哩",
       "market": "US",
       "grp": "内容视频",
       "price": 12.77,
       "pct": 3.4,
       "pe": 19.46,
       "pb": 2.43,
       "cap": 50.4,
       "pos": 10.5,
       "mktpct": 36.0,
       "mkt_of": 2995,
       "time": "2026-12-11 16:00:02"
      },
      {
       "code": "US.PDD",
       "name": "拼多多",
       "market": "US",
       "grp": "电商",
       "price": 91.52,
       "pct": 4.64,
       "pe": 9.81,
       "pb": 1.84,
       "cap": 1302.7,
       "pos": 36.7,
       "mktpct": 77.0,
       "mkt_of": 2995,
       "time": "2026-12-11 16:00:02"
      },
      {
       "code": "US.TCOM",
       "name": "携程",
       "market": "US",
       "grp": "在线旅行",
       "price": 44.26,
       "pct": 3.87,
       "pe": 18.54,
       "pb": 1.18,
       "cap": 278.7,
       "pos": 16.1,
       "mktpct": 43.0,
       "mkt_of": 2995,
       "time": "2026-12-11 16:00:02"
      },
      {
       "code": "US.YMM",
       "name": "满帮",
       "market": "US",
       "grp": "物流",
       "price": 9.56,
       "pct": 3.69,
       "pe": 13.93,
       "pb": 1.62,
       "cap": 99.2,
       "pos": 49.7,
       "mktpct": null,
       "mkt_of": null,
       "time": "2026-12-11 16:04:12"
      },
      {
       "code": "US.BEKE",
       "name": "贝壳",
       "market": "US",
       "grp": "房产",
       "price": 19.16,
       "pct": 1.91,
       "pe": 23.27,
       "pb": 2.12,
       "cap": 209.8,
       "pos": 89.8,
       "mktpct": null,
       "mkt_of": null,
       "time": "2026-12-11 16:04:12"
      },
      {
       "code": "SH.688111",
       "name": "金山办公",
       "market": "CN",
       "grp": "软件",
       "price": 210.0,
       "pct": -3.67,
       "pe": 27.71,
       "pb": 6.43,
       "cap": 974.4,
       "pos": 6.2,
       "mktpct": 55.0,
       "mkt_of": 3913,
       "time": "20261211161448"
      },
      {
       "code": "SZ.300059",
       "name": "东方财富",
       "market": "CN",
       "grp": "金融科技",
       "price": 18.17,
       "pct": -0.82,
       "pe": 18.11,
       "pb": 2.81,
       "cap": 2874.9,
       "pos": 11.5,
       "mktpct": null,
       "mkt_of": null,
       "time": "20261211161415"
      },
      {
       "code": "SZ.002027",
       "name": "分众传媒",
       "market": "CN",
       "grp": "广告",
       "price": 5.66,
       "pct": 1.07,
       "pe": 13.7,
       "pb": 5.59,
       "cap": 817.4,
       "pos": 34.8,
       "mktpct": null,
       "mkt_of": null,
       "time": "20261211161436"
      },
      {
       "code": "SH.601360",
       "name": "三六零",
       "market": "CN",
       "grp": "安全",
       "price": 8.26,
       "pct": -1.31,
       "pe": 133.8,
       "pb": 2.06,
       "cap": 578.2,
       "pos": 17.1,
       "mktpct": null,
       "mkt_of": null,
       "time": "20261211161459"
      }
     ],
     "note": "来源：腾讯财经行情（2026-12-11）+ futu financials-estimate / valuation（2026-12-13）。NTM PE 口径统一；不同市场会计准则不同，PE/PB 仅作同市场内对照；「—」表示接口无数据。A股 PB 取行情字段 f46，美股 PB 取 f51（f47 为误导字段）。",
     "csv": true
    },
    {
     "type": "table",
     "title": "AH / ADR 溢价率与 NTM 估值对照",
     "subtitle": "ADR 折算价 = ADR价(USD) × USDHKD ÷ ADS比例；溢价率 = ADR折算港元价 / H股价 − 1；PE 统一 NTM",
     "columns": [
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "hk",
       "label": "H股价(HKD)",
       "digits": 2
      },
      {
       "key": "adr",
       "label": "ADR价(USD)",
       "digits": 2
      },
      {
       "key": "ratio",
       "label": "ADS比例",
       "align": "left"
      },
      {
       "key": "adr_hkd",
       "label": "ADR折港元",
       "digits": 2
      },
      {
       "key": "premium",
       "label": "ADR溢价率(%)",
       "type": "pct",
       "digits": 2
      },
      {
       "key": "hk_pe",
       "label": "H股NTM PE(×)",
       "digits": 1
      },
      {
       "key": "us_pe",
       "label": "ADR NTM PE(×)",
       "digits": 1
      },
      {
       "key": "spread",
       "label": "PE差(×)",
       "digits": 1
      }
     ],
     "rows": [
      {
       "name": "阿里巴巴",
       "hk": 84.4,
       "adr": 87.22,
       "ratio": "1:8",
       "adr_hkd": 85.4,
       "premium": 1.18,
       "hk_pe": 11.45,
       "us_pe": 10.89,
       "spread": 0.6
      },
      {
       "name": "京东",
       "hk": 106.5,
       "adr": 27.25,
       "ratio": "1:2",
       "adr_hkd": 106.72,
       "premium": 0.21,
       "hk_pe": 9.55,
       "us_pe": 9.16,
       "spread": 0.4
      },
      {
       "name": "百度",
       "hk": 62.2,
       "adr": 65.84,
       "ratio": "1:8",
       "adr_hkd": 64.46,
       "premium": 3.64,
       "hk_pe": 14.28,
       "us_pe": 14.94,
       "spread": -0.7
      },
      {
       "name": "网易",
       "hk": 169.1,
       "adr": 110.24,
       "ratio": "1:5",
       "adr_hkd": 172.7,
       "premium": 2.13,
       "hk_pe": 12.24,
       "us_pe": 12.33,
       "spread": -0.1
      },
      {
       "name": "哔哩哔哩",
       "hk": 99.05,
       "adr": 12.77,
       "ratio": "1:1",
       "adr_hkd": 100.02,
       "premium": 0.98,
       "hk_pe": 18.8,
       "us_pe": 19.46,
       "spread": -0.7
      },
      {
       "name": "携程",
       "hk": 341.0,
       "adr": 44.26,
       "ratio": "1:1",
       "adr_hkd": 346.68,
       "premium": 1.67,
       "hk_pe": 17.35,
       "us_pe": 18.54,
       "spread": -1.2
      }
     ],
     "note": "来源：腾讯行情（2026-12-11）+ futu 一致预期（2026-12-13）+ Frankfurter/ECB 汇率（2026-12-11，USDHKD=7.8328）。溢价率反映跨市场流动性/汇率差，PE 差反映两地预期口径差异；同公司可转换，价差理论上应趋近于0。",
     "csv": true
    },
    {
     "type": "table",
     "title": "已实现波动率横向对比（本地计算）",
     "subtitle": "RV20/RV60 为年化已实现波动率；分位=RV20 在近 2 年滚动分布中的位置",
     "columns": [
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "rv20",
       "label": "RV20",
       "unit": "%",
       "digits": 1
      },
      {
       "key": "rv60",
       "label": "RV60",
       "unit": "%",
       "digits": 1
      },
      {
       "key": "park",
       "label": "Parkinson20",
       "unit": "%",
       "digits": 1
      },
      {
       "key": "pct",
       "label": "RV20历史分位",
       "unit": "%",
       "digits": 0
      },
      {
       "key": "date",
       "label": "数据日期",
       "align": "left"
      }
     ],
     "rows": [
      {
       "name": "腾讯控股",
       "rv20": 36.6,
       "rv60": 35.5,
       "park": 30.3,
       "pct": 71.0,
       "vmin": 15.3,
       "vmax": 58.2,
       "date": "2026-12-11"
      },
      {
       "name": "阿里巴巴-W",
       "rv20": 43.0,
       "rv60": 44.9,
       "park": 36.4,
       "pct": 51.0,
       "vmin": 21.6,
       "vmax": 86.8,
       "date": "2026-12-11"
      },
      {
       "name": "美团-W",
       "rv20": 52.2,
       "rv60": 44.9,
       "park": 47.7,
       "pct": 75.0,
       "vmin": 18.8,
       "vmax": 105.9,
       "date": "2026-12-11"
      },
      {
       "name": "京东集团-SW",
       "rv20": 42.4,
       "rv60": 35.6,
       "park": 31.4,
       "pct": 61.0,
       "vmin": 14.2,
       "vmax": 106.4,
       "date": "2026-12-11"
      },
      {
       "name": "快手-W",
       "rv20": 55.9,
       "rv60": 47.1,
       "park": 50.4,
       "pct": 64.0,
       "vmin": 26.6,
       "vmax": 93.5,
       "date": "2026-12-11"
      },
      {
       "name": "百度集团-SW",
       "rv20": 41.3,
       "rv60": 35.4,
       "park": 39.5,
       "pct": 45.0,
       "vmin": 20.3,
       "vmax": 80.3,
       "date": "2026-12-11"
      },
      {
       "name": "网易-S",
       "rv20": 75.2,
       "rv60": 54.4,
       "park": 35.3,
       "pct": 95.0,
       "vmin": 16.8,
       "vmax": 87.5,
       "date": "2026-12-11"
      },
      {
       "name": "小米集团-W",
       "rv20": 38.2,
       "rv60": 49.1,
       "park": 44.1,
       "pct": 49.0,
       "vmin": 21.8,
       "vmax": 108.7,
       "date": "2026-12-11"
      },
      {
       "name": "哔哩哔哩-W",
       "rv20": 60.2,
       "rv60": 47.3,
       "park": 53.0,
       "pct": 80.0,
       "vmin": 23.7,
       "vmax": 143.0,
       "date": "2026-12-11"
      },
      {
       "name": "携程集团-S",
       "rv20": 41.2,
       "rv60": 37.5,
       "park": 34.0,
       "pct": 69.0,
       "vmin": 12.7,
       "vmax": 87.1,
       "date": "2026-12-11"
      }
     ],
     "note": "来源：腾讯港股前复权日K线，本地计算已实现波动率（作者推算，A 类数据+C 类计算）：RV=日收益标准差×√252；Parkinson=ln(高/低) 估计量×√252；分位为 RV20 在滚动历史序列中的位置。波动率高=风险大，非涨跌方向。",
     "csv": true
    },
    {
     "type": "table",
     "title": "组织效能：人均创收与人均利润",
     "subtitle": "来自 futu company efficiency 年度披露；人均单位：万元",
     "columns": [
      {
       "key": "name",
       "label": "公司",
       "align": "left"
      },
      {
       "key": "year",
       "label": "年度",
       "align": "left"
      },
      {
       "key": "emp",
       "label": "员工数",
       "digits": 0
      },
      {
       "key": "empyoy",
       "label": "员工同比",
       "unit": "%",
       "type": "pct",
       "digits": 1
      },
      {
       "key": "revper",
       "label": "人均创收",
       "unit": "万",
       "digits": 1
      },
      {
       "key": "npper",
       "label": "人均利润",
       "unit": "万",
       "digits": 1
      }
     ],
     "rows": [
      {
       "name": "腾讯控股",
       "year": "2025/FY",
       "emp": 115849,
       "empyoy": 4.8,
       "revper": 648.9,
       "npper": 198.4
      },
      {
       "name": "阿里巴巴-W",
       "year": "2026/FY",
       "emp": 131462,
       "empyoy": 5.7,
       "revper": 778.7,
       "npper": 77.7
      },
      {
       "name": "美团-W",
       "year": "2025/FY",
       "emp": 111298,
       "empyoy": 1.9,
       "revper": 327.8,
       "npper": -21.0
      },
      {
       "name": "京东集团-SW",
       "year": "2025/FY",
       "emp": 642940,
       "empyoy": 38.1,
       "revper": 203.6,
       "npper": 3.6
      },
      {
       "name": "快手-W",
       "year": "2025/FY",
       "emp": 24202,
       "empyoy": -2.1,
       "revper": 589.9,
       "npper": 77.0
      },
      {
       "name": "百度集团-SW",
       "year": "2025/FY",
       "emp": 33500,
       "empyoy": -6.7,
       "revper": 385.3,
       "npper": 16.3
      },
      {
       "name": "网易-S",
       "year": "2025/FY",
       "emp": 25382,
       "empyoy": -2.5,
       "revper": 443.7,
       "npper": 137.1
      },
      {
       "name": "小米集团-W",
       "year": "2025/FY",
       "emp": 56531,
       "empyoy": 29.4,
       "revper": 808.9,
       "npper": 73.5
      },
      {
       "name": "哔哩哔哩-W",
       "year": "2025/FY",
       "emp": 8423,
       "empyoy": 4.1,
       "revper": 360.3,
       "npper": 14.1
      },
      {
       "name": "携程集团-S",
       "year": "2025/FY",
       "emp": 43574,
       "empyoy": 6.1,
       "revper": 143.2,
       "npper": 76.6
      }
     ],
     "note": "来源：富途 futu company --view efficiency（A 类，年度数据，最新 FY2025）。人均效能反映组织效率，跨业务结构（平台/硬件/内容）差异大，仅作同类型公司对照。",
     "csv": true
    },
    {
     "type": "viewpoint",
     "tag": "跨市场与风险结论",
     "sub": "只陈述已核验事实",
     "items": [
      {
       "tag": "样本扩容",
       "html": "覆盖 29 家（港股 16 / ADR 9 / A股 4），管理层与业务结构差异大，估值对照须在同市场内进行。"
      },
      {
       "tag": "波动率",
       "html": "RV20 历史分位最高：网易-S（95% 分位）；分位高=当前波动高于自身历史多数时间，提示风险温度偏高，非涨跌方向。"
      },
      {
       "tag": "组织效率",
       "html": "人均创收最高：小米集团-W（809 万元）；人均效能受业务模式影响，不构成效率优劣的绝对结论。"
      }
     ]
    }
   ]
  }
 ]
};
