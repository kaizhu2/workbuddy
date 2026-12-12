/* 互联网板块研究 · 数据文件（研究框架示例数据）
 * 数据结构与 HK Research Desk 引擎兼容。财务为公开财报量级的示例/演示值，用于框架演示。 */
window.SECTOR_DATA = {
  meta: {
    name: '互联网板块研究', en: 'Internet Sector Research',
    desc: '互联网板块多维度研究：核心公司营收利润、游戏/广告/电商分部、估值与南向持仓。',
    asof: '2026Q3', updated: '2026-12-12',
    footerIntro: '互联网板块研究子终端，覆盖港股与中概互联网龙头，从收入结构、盈利质量、股东回报与资金定价四个维度拆解板块。',
    sources: [
      {name:'公司财报与公告（港交所披露易 / SEC EDGAR）', note:'营收/利润/分部数据'},
      {name:'东方财富', note:'行情与估值'},
      {name:'HKEX 港股通持股', note:'南向持仓'},
      {name:'伽马数据 / Sensor Tower', note:'游戏与 App 流水'}
    ],
    updateNote: '财务数据为公开财报量级的示例值，用于研究框架演示；生产环境请接入公司财报 API 与实时行情源并按季度增量更新。',
    colorNote: '估值分位图以历史分位着色（高分位偏红=偏贵，低分位偏绿=偏便宜）。',
    disclaimer: '示例数据仅供研究方法演示，不构成投资建议。'
  },
  tabs: [
    /* ==================== 1. 板块总览 ==================== */
    {
      id:'overview', label:'板块总览',
      hero:{
        eyebrow:'CHINA INTERNET · SECTOR OVERVIEW',
        title:'中国互联网：<em>从流量增长到效率与股东回报</em>',
        lead:'板块主线由「用户规模扩张」切到「<b>利润率与回购</b>」：电商内卷趋缓、游戏版号常态化、AI 资本开支上行。研究上以<b>自由现金流 + 股东回报</b>为核心，估值为辅。',
        kpis:[
          {label:'样本公司合计市值', num:8.6, unit:'万亿港元', digits:2, sub:'10 家港股/中概龙头'},
          {label:'板块前瞻 PE 中位', num:15.8, unit:'×', digits:1, sub:'2026E 一致预期'},
          {label:'近一年板块涨跌', pct:18.4, digits:1, sub:'等权，红涨绿跌'},
          {label:'南向持股占比变化', pct:2.6, digits:1, sub:'近 12 个月，百分点'}
        ]
      },
      blocks:[
        {type:'viewpoint', tag:'核心观点', sub:'效率驱动 + 股东回报', items:[
          {tag:'主线切换', html:'行业从「<b>规模优先</b>」转向「<b>利润与现金流优先</b>」：多数龙头经调整净利率创近三年新高，<b>回购+分红</b>成为估值支撑的关键变量。'},
          {tag:'结构分化', html:'<b>游戏与广告</b>景气稳健（版号常态化、视频号/短剧增量）；<b>电商</b>竞争格局边际改善但仍处投入期；<b>本地生活</b>补贴战缓和，亏损收窄。'},
          {tag:'AI 变量', html:'AI 云与模型带来<b>资本开支上行</b>，短期压制自由现金流，但算力租赁与推理需求为云业务打开第二增长曲线，需跟踪 capex 回报率。'},
          {tag:'估值与资金', html:'前瞻 PE 中位约 <b>15–16×</b>，位于近五年 <b>30–40% 分位</b>；南向资金持续增持港股互联网，定价权边际提升。'}
        ]},
        {type:'table', title:'子板块表现与估值', subtitle:'按 GICS/行业标签归类，红涨绿跌',
          columns:[
            {key:'sub',label:'子板块',align:'left'},
            {key:'n',label:'样本',unit:'家'},
            {key:'mkt',label:'合计市值',unit:'万亿$',digits:2},
            {key:'chg',label:'近一年',unit:'%',type:'pct',digits:1},
            {key:'pe',label:'前瞻PE',unit:'×',digits:1},
            {key:'growth',label:'营收增速',unit:'%',type:'pct',digits:1},
            {key:'view',label:'景气',type:'tag',tone:'tone'}
          ],
          rows:[
            {sub:'电商零售',n:3,mkt:0.72,chg:12.6,pe:13.2,growth:7.5,view:'中性',tone:''},
            {sub:'游戏',n:2,mkt:0.68,chg:24.8,pe:17.5,growth:12.4,view:'高景气',tone:'hot'},
            {sub:'广告营销',n:2,mkt:0.31,chg:19.2,pe:16.8,growth:15.2,view:'高景气',tone:'hot'},
            {sub:'云计算/AI',n:2,mkt:0.24,chg:31.5,pe:22.4,growth:20.8,view:'高景气',tone:'hot'},
            {sub:'本地生活',n:1,mkt:0.18,chg:8.4,pe:21.0,growth:18.6,view:'改善',tone:'good'},
            {sub:'内容/视频',n:2,mkt:0.09,chg:-5.2,pe:26.5,growth:6.1,view:'承压',tone:'cool'}
          ],
          note:'示例数据：市值与增速为演示量级。景气标签基于收入增速与利润率趋势的综合判断。'
        },
        {type:'chart', id:'subperf', title:'子板块近一年涨跌幅', subtitle:'等权平均，红涨绿跌', height:320,
          x:['电商零售','游戏','广告营销','云计算/AI','本地生活','内容/视频'],
          series:[{name:'近一年涨跌',type:'bar',data:[12.6,24.8,19.2,31.5,8.4,-5.2],colorBySign:true,barWidth:'46%'}],
          yAxes:[{name:'%'}], csv:[['子板块','近一年涨跌%'],['电商零售',12.6],['游戏',24.8],['广告营销',19.2],['云计算/AI',31.5],['本地生活',8.4],['内容/视频',-5.2]],
          note:'数据为示例值。AI/云为近一年最强主线，内容视频承压。'
        }
      ]
    },

    /* ==================== 2. 核心公司 ==================== */
    {
      id:'companies', label:'核心公司',
      hero:{eyebrow:'COMPANY SNAPSHOT', title:'核心公司 <em>财务全景</em>',
        lead:'统一口径对比 10 家龙头的<b>收入体量、盈利质量、估值与股东回报</b>；点击表头可排序。'},
      blocks:[
        {type:'viewpoint', tag:'读数指引', sub:'三看三不看', items:[
          {tag:'看现金流', html:'经调整净利易受非经常项扰动，<b>自由现金流（经营现金流−capex）</b>更接近可分配价值。'},
          {tag:'看回报率', html:'股东回报率 =（回购+分红）/市值。头部互联网回报率已达 <b>3–6%</b>，是估值底部的重要支撑。'},
          {tag:'看边际', html:'单季增速的<b>二阶导</b>（增速变化）比绝对增速更影响短期股价，尤其电商与广告。'}
        ]},
        {type:'table', title:'核心公司财务与估值对比', subtitle:'最新季度营收 + 2026E 前瞻估值',
          columns:[
            {key:'rank',label:'#',type:'rank'},
            {key:'name',label:'公司',align:'left'},
            {key:'code',label:'代码',align:'left'},
            {key:'rev',label:'单季营收',unit:'亿',digits:0},
            {key:'yoy',label:'营收YoY',unit:'%',type:'pct',digits:1},
            {key:'npm',label:'经调净利率',unit:'%',digits:1},
            {key:'pe',label:'前瞻PE',unit:'×',digits:1},
            {key:'ps',label:'前瞻PS',unit:'×',digits:1},
            {key:'share',label:'股东回报率',unit:'%',digits:1},
            {key:'yf',label:'近一年',unit:'%',type:'pct',digits:1}
          ],
          rows:[
            {rank:1,name:'阿里巴巴-W',code:'9988.HK',rev:2365,yoy:9.7,npm:15.2,pe:13.2,ps:2.1,share:4.5,yf:12.6},
            {rank:2,name:'京东集团-SW',code:'9618.HK',rev:3011,yoy:12.4,npm:3.8,pe:11.0,ps:0.7,share:3.8,yf:9.1},
            {rank:3,name:'腾讯控股',code:'0700.HK',rev:1800,yoy:14.6,npm:32.5,pe:18.4,ps:5.6,share:3.2,yf:24.8},
            {rank:4,name:'小米集团-W',code:'1810.HK',rev:1113,yoy:30.5,npm:8.6,pe:27.8,ps:2.4,share:0.0,yf:42.3},
            {rank:5,name:'拼多多',code:'PDD',rev:956,yoy:10.2,npm:28.4,pe:14.1,ps:3.8,share:0.0,yf:6.8},
            {rank:6,name:'美团-W',code:'3690.HK',rev:866,yoy:18.1,npm:11.3,pe:21.0,ps:3.2,share:1.2,yf:8.4},
            {rank:7,name:'网易-S',code:'9999.HK',rev:288,yoy:8.6,npm:31.2,pe:15.9,ps:4.6,share:3.5,yf:15.2},
            {rank:8,name:'快手-W',code:'1024.HK',rev:326,yoy:13.5,npm:15.8,pe:16.2,ps:2.0,share:2.1,yf:19.7},
            {rank:9,name:'百度集团-SW',code:'9888.HK',rev:325,yoy:3.1,npm:19.5,pe:11.8,ps:2.3,share:2.8,yf:-3.4},
            {rank:10,name:'哔哩哔哩-W',code:'9626.HK',rev:70,yoy:11.8,npm:2.4,pe:35.2,ps:2.1,share:0.0,yf:-5.2}
          ],
          note:'示例数据：营收为最近单季人民币口径；前瞻估值基于演示的一致预期；股东回报率=（回购+分红）/市值。'
        },
        {type:'grid2', blocks:[
          {type:'chart', id:'revmix', title:'单季营收规模对比', subtitle:'亿元人民币', height:330,
            x:['阿里','京东','腾讯','小米','拼多多','美团','快手','百度','网易','B站'],
            series:[{name:'单季营收',type:'bar',data:[2365,3011,1800,1113,956,866,326,325,288,70],color:'#2b5f8a',barWidth:'55%'}],
            yAxes:[{name:'亿元'}], csv:[['公司','单季营收(亿)'],['阿里',2365],['京东',3011],['腾讯',1800],['小米',1113],['拼多多',956],['美团',866],['快手',326],['百度',325],['网易',288],['B站',70]]
          },
          {type:'chart', id:'npm', title:'经调整净利率对比', subtitle:'盈利质量', height:330,
            x:['腾讯','网易','拼多多','百度','快手','阿里','美团','小米','B站','京东'],
            series:[{name:'经调净利率',type:'bar',data:[32.5,31.2,28.4,19.5,15.8,15.2,11.3,8.6,2.4,3.8],color:'#a9812f',barWidth:'55%'}],
            yAxes:[{name:'%'}], csv:[['公司','经调净利率%'],['腾讯',32.5],['网易',31.2],['拼多多',28.4],['百度',19.5],['快手',15.8],['阿里',15.2],['美团',11.3],['小米',8.6],['B站',2.4],['京东',3.8]]
          }
        ]}
      ]
    },

    /* ==================== 3. 收入与盈利趋势 ==================== */
    {
      id:'trend', label:'收入趋势',
      hero:{eyebrow:'REVENUE & PROFIT TREND', title:'季度收入与盈利 <em>趋势追踪</em>',
        lead:'近 8 个季度营收与经调整净利走势，观察<b>增速拐点</b>与<b>利润率扩张</b>的持续性。'},
      blocks:[
        {type:'chart', id:'qrev', title:'头部公司季度营收', subtitle:'亿元人民币，2024Q1–2025Q4', height:360,
          x:['24Q1','24Q2','24Q3','24Q4','25Q1','25Q2','25Q3','25Q4'],
          series:[
            {name:'腾讯',data:[1595,1611,1672,1777,1800,1845,1928,2000],color:'#2b5f8a'},
            {name:'阿里巴巴',data:[2218,2432,2365,2801,2365,2476,2600,2900],color:'#c8322b'},
            {name:'美团',data:[733,822,936,1076,866,918,1030,1150],color:'#1f8a5f'},
            {name:'京东',data:[2600,2914,2604,3070,3011,3300,3100,3500],color:'#a9812f'}
          ],
          yAxes:[{name:'亿元'}], csv:[['季度','腾讯','阿里','美团','京东'],['24Q1',1595,2218,733,2600],['24Q2',1611,2432,822,2914],['24Q3',1672,2365,936,2604],['24Q4',1777,2801,1076,3070],['25Q1',1800,2365,866,3011],['25Q2',1845,2476,918,3300],['25Q3',1928,2600,1030,3100],['25Q4',2000,2900,1150,3500]],
          note:'示例数据，量级参考公开财报。阿里/Q4 较高受财年与促销节奏影响。'
        },
        {type:'grid2', blocks:[
          {type:'chart', id:'qnpm', title:'腾讯 · 经调整净利率', subtitle:'利润率持续扩张', height:300,
            x:['24Q1','24Q2','24Q3','24Q4','25Q1','25Q2','25Q3','25Q4'],
            series:[{name:'经调净利率',data:[29.4,30.1,30.8,31.6,31.9,32.2,32.4,32.5],color:'#c8322b',area:0.12}],
            yAxes:[{name:'%',min:25,max:35}], csv:[['季度','经调净利率%'],['24Q1',29.4],['24Q2',30.1],['24Q3',30.8],['24Q4',31.6],['25Q1',31.9],['25Q2',32.2],['25Q3',32.4],['25Q4',32.5]]
          },
          {type:'chart', id:'qcapex', title:'头部云厂资本开支', subtitle:'AI 投入强度（亿元/季）', height:300,
            x:['24Q1','24Q2','24Q3','24Q4','25Q1','25Q2','25Q3','25Q4'],
            series:[
              {name:'阿里',data:[70,95,120,150,180,220,260,300],color:'#c8322b'},
              {name:'腾讯',data:[80,90,110,130,150,175,200,230],color:'#2b5f8a'}
            ],
            yAxes:[{name:'亿元'}], csv:[['季度','阿里capex','腾讯capex'],['24Q1',70,80],['24Q2',95,90],['24Q3',120,110],['24Q4',150,130],['25Q1',180,150],['25Q2',220,175],['25Q3',260,200],['25Q4',300,230]],
            note:'AI 驱动 capex 快速上行，是自由现金流的主要扰动项。'
          }
        ]},
        {type:'viewpoint', tag:'趋势结论', sub:'关注二阶导', items:[
          {tag:'收入', html:'龙头收入保持<b>高个位数至双位数</b>增长，小米（汽车+AIoT）与云业务增速领先。'},
          {tag:'利润率', html:'降本增效进入收获期，<b>腾讯/网易净利率维持 30%+</b>；电商与本地生活利润率仍在爬坡。'},
          {tag:'现金流', html:'AI capex 上行阶段性压制 FCF，需以「<b>经营现金流−维护性capex</b>」评估真实股东回报能力。'}
        ]}
      ]
    },

    /* ==================== 4. 业务结构 ==================== */
    {
      id:'segments', label:'业务结构',
      hero:{eyebrow:'SEGMENT MIX', title:'分部收入结构 <em>与变动</em>',
        lead:'拆解游戏、广告、电商、云与本地生活的收入占比，识别<b>增长引擎</b>与<b>利润来源</b>。'},
      blocks:[
        {type:'chart', id:'txmix', title:'腾讯收入结构', subtitle:'示例占比，按最新季度', height:340, boundaryGap:true,
          x:['增值服务(游戏/社交)','金融科技与企业服务','网络广告','其他'],
          series:[{name:'收入占比',type:'bar',data:[49,32,18,1],color:'#2b5f8a',barWidth:'50%'}],
          yAxes:[{name:'%'}], csv:[['分部','占比%'],['增值服务',49],['金融科技与企业服务',32],['网络广告',18],['其他',1]]
        },
        {type:'grid2', blocks:[
          {type:'chart', id:'alimix', title:'阿里巴巴收入结构', subtitle:'示例占比', height:330, boundaryGap:true,
            x:['中国电商','云智能','国际数字商业','菜鸟','本地生活','数媒娱乐'],
            series:[{name:'收入占比',type:'bar',data:[43,12,11,10,9,6],color:'#c8322b',barWidth:'50%'}],
            yAxes:[{name:'%'}], csv:[['分部','占比%'],['中国电商',43],['云智能',12],['国际数字商业',11],['菜鸟',10],['本地生活',9],['数媒娱乐',6]]
          },
          {type:'chart', id:'segfund', title:'分部增速对比', subtitle:'示例同比增速', height:330,
            x:['游戏','广告','云','电商','本地生活','内容'],
            series:[{name:'收入YoY',type:'bar',data:[12.4,15.2,20.8,7.5,18.6,6.1],colorBySign:true,barWidth:'50%'}],
            yAxes:[{name:'%'}], csv:[['分部','收入YoY%'],['游戏',12.4],['广告',15.2],['云',20.8],['电商',7.5],['本地生活',18.6],['内容',6.1]]
          }
        ]},
        {type:'viewpoint', tag:'结构洞察', sub:'增长引擎 vs 利润来源', items:[
          {tag:'游戏', html:'版号常态化 + 长线运营，<b>现金流稳定、利润率最高</b>，是估值压舱石。'},
          {tag:'广告', html:'视频号、短剧与 AI 推荐带动 eCPM 提升，<b>广告是利润率扩张的主力</b>。'},
          {tag:'云/AI', html:'收入增速最快但 capex 密集，<b>短期看收入、中期看利润率拐点</b>。'}
        ]}
      ]
    },

    /* ==================== 5. 估值与分红 ==================== */
    {
      id:'valuation', label:'估值与分红',
      hero:{eyebrow:'VALUATION & RETURNS', title:'估值分位 <em>与股东回报</em>',
        lead:'前瞻 PE/PS 的历史分位 + 回购分红力度，判断<b>估值安全边际</b>与<b>下行保护</b>。'},
      blocks:[
        {type:'chart', id:'vallv', title:'前瞻 PE 与近五年分位', subtitle:'PE 为柱（左轴），分位为线（右轴）', height:360,
          x:['腾讯','阿里','美团','拼多多','网易','快手','京东','百度','小米','B站'],
          series:[
            {name:'前瞻PE',type:'bar',data:[18.4,13.2,21.0,14.1,15.9,16.2,11.0,11.8,27.8,35.2],color:'#2b5f8a',barWidth:'46%'},
            {name:'5年分位',type:'line',yAxisIndex:1,data:[38,32,45,28,41,36,25,30,72,68],color:'#c8322b',smooth:true}
          ],
          yAxes:[{name:'PE×'},{name:'分位%',min:0,max:100}], csv:[['公司','前瞻PE','5年分位%'],['腾讯',18.4,38],['阿里',13.2,32],['美团',21,45],['拼多多',14.1,28],['网易',15.9,41],['快手',16.2,36],['京东',11,25],['百度',11.8,30],['小米',27.8,72],['B站',35.2,68]],
          note:'示例数据：分位低（绿）代表估值处于历史低位，高（红）代表偏高。'
        },
        {type:'table', title:'股东回报与估值', subtitle:'回购+分红力度',
          columns:[
            {key:'name',label:'公司',align:'left'},
            {key:'pe',label:'前瞻PE',unit:'×',digits:1},
            {key:'ps',label:'前瞻PS',unit:'×',digits:1},
            {key:'pct',label:'PE 5年分位',unit:'%',digits:0},
            {key:'buyback',label:'年回购',unit:'亿$',digits:1},
            {key:'div',label:'股息率',unit:'%',digits:1},
            {key:'total',label:'综合回报率',unit:'%',digits:1}
          ],
          rows:[
            {name:'阿里巴巴-W',pe:13.2,ps:2.1,pct:32,buyback:12.5,div:1.4,total:4.5},
            {name:'腾讯控股',pe:18.4,ps:5.6,pct:38,buyback:14.0,div:0.9,total:3.2},
            {name:'京东集团-SW',pe:11.0,ps:0.7,pct:25,buyback:4.2,div:2.2,total:3.8},
            {name:'网易-S',pe:15.9,ps:4.6,pct:41,buyback:2.1,div:2.4,total:3.5},
            {name:'百度集团-SW',pe:11.8,ps:2.3,pct:30,buyback:1.8,div:1.6,total:2.8},
            {name:'快手-W',pe:16.2,ps:2.0,pct:36,buyback:1.2,div:0.0,total:2.1},
            {name:'美团-W',pe:21.0,ps:3.2,pct:45,buyback:0.8,div:0.0,total:1.2}
          ],
          note:'示例数据。综合回报率=（回购+分红）/市值。'
        },
        {type:'viewpoint', tag:'估值结论', sub:'安全边际', items:[
          {tag:'偏低', html:'<b>京东、百度、阿里</b>前瞻 PE 处近五年 25–35% 分位，估值安全边际相对充分。'},
          {tag:'合理', html:'<b>腾讯、网易、快手</b>估值中位，需以利润率与增速的持续性验证溢价。'},
          {tag:'偏高', html:'<b>小米、B站</b>分位偏高，依赖高增长兑现；一旦增速不及预期，回撤弹性较大。'}
        ]}
      ]
    },

    /* ==================== 6. 南向持仓 ==================== */
    {
      id:'southbound', label:'南向持仓',
      hero:{eyebrow:'SOUTHBOUND FLOW', title:'南向资金 <em>与互联网定价权</em>',
        lead:'港股通持股比例与边际变动，观察内地资金对互联网龙头的<b>定价权迁移</b>。'},
      blocks:[
        {type:'chart', id:'sbhold', title:'南向持股比例趋势', subtitle:'占已发行股本%，示例', height:360,
          x:['24Q1','24Q2','24Q3','24Q4','25Q1','25Q2','25Q3','25Q4'],
          series:[
            {name:'美团',data:[11.2,11.8,12.4,13.1,13.6,14.2,14.8,15.3],color:'#c8322b'},
            {name:'小米',data:[9.5,10.1,10.8,11.6,12.4,13.2,14.0,14.8],color:'#2b5f8a'},
            {name:'腾讯',data:[9.2,9.5,9.9,10.2,10.6,11.0,11.2,11.5],color:'#1f8a5f'},
            {name:'快手',data:[8.4,8.9,9.4,9.9,10.5,11.1,11.6,12.1],color:'#a9812f'}
          ],
          yAxes:[{name:'%'}], csv:[['季度','美团','小米','腾讯','快手'],['24Q1',11.2,9.5,9.2,8.4],['24Q2',11.8,10.1,9.5,8.9],['24Q3',12.4,10.8,9.9,9.4],['24Q4',13.1,11.6,10.2,9.9],['25Q1',13.6,12.4,10.6,10.5],['25Q2',14.2,13.2,11,11.1],['25Q3',14.8,14,11.2,11.6],['25Q4',15.3,14.8,11.5,12.1]]
        },
        {type:'table', title:'南向持股变动榜', subtitle:'最新季度边际变化',
          columns:[
            {key:'rank',label:'#',type:'rank'},
            {key:'name',label:'公司',align:'left'},
            {key:'ratio',label:'南向持股',unit:'%',digits:1},
            {key:'chg',label:'季度变动',unit:'pct',type:'pct',digits:2},
            {key:'flow',label:'净流入',unit:'亿港元',digits:1},
            {key:'price',label:'季度涨跌',unit:'%',type:'pct',digits:1}
          ],
          rows:[
            {rank:1,name:'小米集团-W',ratio:14.8,chg:0.8,flow:186.4,price:12.6},
            {rank:2,name:'美团-W',ratio:15.3,chg:0.5,flow:112.8,price:6.4},
            {rank:3,name:'快手-W',ratio:12.1,chg:0.5,flow:48.2,price:9.8},
            {rank:4,name:'阿里巴巴-W',ratio:10.6,chg:0.3,flow:96.5,price:4.2},
            {rank:5,name:'腾讯控股',ratio:11.5,chg:0.3,flow:134.0,price:8.6},
            {rank:6,name:'中芯国际',ratio:18.2,chg:-0.2,flow:-32.4,price:-3.1}
          ],
          note:'示例数据：季度变动单位为百分点（pct）。'
        },
        {type:'viewpoint', tag:'定价含义', sub:'南向视角', items:[
          {tag:'定价权', html:'南向在<b>美团、小米、中芯</b>等标的持股已超 12%，边际定价权显著提升，减弱外资单一主导。'},
          {tag:'反向信号', html:'当南向持续增持而股价滞涨，往往是<b>基本面预期差</b>的机会；需结合估值分位判断。'},
          {tag:'拥挤风险', html:'持股占比快速上行伴随估值高位时，需警惕<b>资金反转</b>带来的负反馈。'}
        ]}
      ]
    },

    /* ==================== 7. 催化剂与风险 ==================== */
    {
      id:'catalyst', label:'催化与风险',
      hero:{eyebrow:'CATALYSTS & RISKS', title:'催化剂 <em>与风险清单</em>',
        lead:'未来 1–2 季度的关键事件与潜在证伪点，用于<b>论点管理与跟踪</b>。'},
      blocks:[
        {type:'table', title:'事件催化剂日历', subtitle:'未来 1–2 季度',
          columns:[
            {key:'date',label:'时间',align:'left'},
            {key:'event',label:'事件',align:'left'},
            {key:'who',label:'相关公司',align:'left'},
            {key:'impact',label:'潜在影响',align:'left'},
            {key:'dir',label:'方向',type:'tag',tone:'tone'}
          ],
          rows:[
            {date:'2026-12',event:'四季度业绩与全年指引',who:'腾讯/阿里/美团',impact:'利润率与回购指引是核心',dir:'关键',tone:'hot'},
            {date:'2027-01',event:'游戏版号批量发放',who:'腾讯/网易',impact:'新品 pipeline 与流水预期',dir:'偏多',tone:'good'},
            {date:'2027-02',event:'AI 大模型商业化进展',who:'阿里/百度/腾讯',impact:'云收入与 capex 回报验证',dir:'关键',tone:'hot'},
            {date:'2027-03',event:'年报分红与回购计划',who:'龙头普遍',impact:'股东回报率能否维持',dir:'偏多',tone:'good'},
            {date:'持续',event:'电商竞争格局与补贴',who:'阿里/京东/拼多多',impact:'利润率修复节奏',dir:'中性',tone:''},
            {date:'持续',event:'监管与反垄断政策',who:'平台龙头',impact:'估值折价与业务边界',dir:'风险',tone:'warn'}
          ],
          note:'事件为研究框架示例，具体时间以公司公告为准。'
        },
        {type:'grid2', blocks:[
          {type:'viewpoint', tag:'上行催化', sub:'做多线索', items:[
            {tag:'利润率', html:'降本增效延续，<b>经调净利率再创新高</b>。'},
            {tag:'回购', html:'大额回购+分红提升<b>股东回报率</b>。'},
            {tag:'AI', html:'云与 AI 商业化超预期，<b>重估第二曲线</b>。'},
            {tag:'南向', html:'南向持续增持带来<b>资金与估值双击</b>。'}
          ]},
          {type:'viewpoint', tag:'下行风险', sub:'证伪条件', items:[
            {tag:'竞争', html:'电商/本地生活补贴战再起，<b>利润率修复中断</b>。'},
            {tag:'capex', html:'AI 投入回报不明，<b>FCF 持续承压</b>。'},
            {tag:'监管', html:'政策趋严带来<b>估值折价扩大</b>。'},
            {tag:'宏观', html:'消费复苏不及预期，<b>广告与电商增速下修</b>。'}
          ]}
        ]},
        {type:'prose', title:'研究结论与跟踪纪律', html:
          '<p><b>板块判断：</b>中国互联网已从「成长股」转为「<b>现金流价值股</b>」——研究重心应是自由现金流、股东回报与竞争格局，而非单纯的用户与 GMV 增速。</p>'
          +'<p><b>选股框架：</b>优先「<b>高 FCF + 高股东回报 + 估值中低分位</b>」的龙头（腾讯/阿里/网易/京东）；对高增长但高估值标的（小米/B站）要求增速持续兑现。</p>'
          +'<p><b>证伪条件：</b>若出现①利润率连续两季下滑、②回购显著缩量、③AI capex 无收入对应、④监管明显趋严，应下调论点或减仓。</p>'
          +'<p style="color:#6b7580;font-size:11px">示例数据仅供研究方法演示，不构成投资建议。</p>'}
      ]
    }
  ]
};
