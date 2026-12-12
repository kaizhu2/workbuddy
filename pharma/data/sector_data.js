/* 医药板块研究 · 数据文件（研究框架示例数据）
 * 财务/管线数据为公开量级的示例/演示值，用于框架演示。 */
window.SECTOR_DATA = {
  meta: {
    name: '医药板块研究', en: 'Pharma & Healthcare Sector Research',
    desc: '医药板块多维度研究：创新药/CXO/器械/中药子板块、核心公司财务、研发投入、出海BD与政策。',
    asof: '2026Q3', updated: '2026-12-12',
    footerIntro: '医药板块研究子终端，覆盖创新药、CXO、医疗器械、中药与疫苗子板块，从研发管线、出海授权、盈利质量与政策影响四维拆解。',
    sources: [
      {name:'公司财报与公告（港交所/交易所）', note:'营收/研发/管线'},
      {name:'NMPA 国家药监局 / FDA', note:'获批与临床'},
      {name:'医保局', note:'医保谈判与集采'},
      {name:'医药魔方 / 丁香园', note:'BD交易与管线数据库'},
      {name:'东方财富 / Wind', note:'行情与估值'}
    ],
    updateNote: '研发、管线与财务数据为公开量级示例值，用于研究框架演示；生产环境请接入财报、NMPA/FDA、医保局与实时行情数据源。',
    colorNote: '涨红跌绿（A 股习惯）；出海 BD 金额与研发强度为正向指标。',
    disclaimer: '示例数据仅供研究方法演示，不构成投资建议。'
  },
  tabs: [
    /* ============ 1. 板块总览 ============ */
    {
      id:'overview', label:'板块总览',
      hero:{
        eyebrow:'PHARMA & HEALTHCARE · SECTOR OVERVIEW',
        title:'医药：<em>创新出海与政策出清后的再定价</em>',
        lead:'集采与医保谈判冲击边际减弱，<b>创新药出海 BD</b>成为核心催化；CXO 订单触底、器械国产替代延续。研究以<b>管线价值 + 出海兑现 + 盈利质量</b>为核心。',
        kpis:[
          {label:'样本公司合计市值', num:3.6, unit:'万亿港元', digits:2, sub:'12 家龙头'},
          {label:'创新药 BD 总额', num:142, unit:'亿美元', digits:0, sub:'示例，近12个月'},
          {label:'近一年板块涨跌', pct:16.8, digits:1, sub:'等权'},
          {label:'研发费用率中位', num:18.5, unit:'%', digits:1, sub:'创新药样本'}
        ]
      },
      blocks:[
        {type:'viewpoint', tag:'核心观点', sub:'出海 + 出清', items:[
          {tag:'主线', html:'<b>创新药出海</b>是最大变量：license-out 首付款与里程碑兑现，验证了国产创新的全球价值，带来估值体系重估。'},
          {tag:'政策', html:'集采进入<b>常态化和温和区间</b>，医保谈判对创新药降价更趋理性，政策预期从压制转为中性偏暖。'},
          {tag:'结构', html:'子板块显著分化：<b>创新药与出海 CXO 高景气</b>，仿制药承压、器械国产替代延续、中药品牌放量。'},
          {tag:'风险', html:'管线<b>临床失败率高</b>、BD 里程碑不确定，估值对单一事件敏感；需以组合化管线分散风险。'}
        ]},
        {type:'table', title:'子板块表现与估值', subtitle:'创新药/CXO/器械/中药/疫苗',
          columns:[
            {key:'sub',label:'子板块',align:'left'},
            {key:'n',label:'样本',unit:'家'},
            {key:'chg',label:'近一年',unit:'%',type:'pct',digits:1},
            {key:'rd',label:'研发费率',unit:'%',digits:1},
            {key:'pe',label:'前瞻PE',unit:'×',digits:1},
            {key:'view',label:'景气',type:'tag',tone:'tone'}
          ],
          rows:[
            {sub:'创新药',n:4,chg:38.6,rd:32.5,pe:42.0,view:'高景气',tone:'hot'},
            {sub:'CXO(出海)',n:2,chg:22.4,rd:8.2,pe:26.0,view:'复苏',tone:'good'},
            {sub:'医疗器械',n:3,chg:12.8,rd:11.6,pe:28.5,view:'国产替代',tone:'good'},
            {sub:'中药品牌',n:2,chg:9.6,rd:3.8,pe:19.0,view:'稳健',tone:''},
            {sub:'疫苗',n:2,chg:-8.4,rd:15.2,pe:22.0,view:'承压',tone:'cool'}
          ],
          note:'示例数据。景气标签基于订单、管线进展与政策环境的综合判断。'
        },
        {type:'chart', id:'subperf', title:'子板块近一年涨跌幅', subtitle:'等权平均，红涨绿跌', height:320,
          x:['创新药','CXO(出海)','医疗器械','中药品牌','疫苗'],
          series:[{name:'近一年涨跌',type:'bar',data:[38.6,22.4,12.8,9.6,-8.4],colorBySign:true,barWidth:'48%'}],
          yAxes:[{name:'%'}], csv:[['子板块','近一年涨跌%'],['创新药',38.6],['CXO(出海)',22.4],['医疗器械',12.8],['中药品牌',9.6],['疫苗',-8.4]]
        }
      ]
    },

    /* ============ 2. 核心公司 ============ */
    {
      id:'companies', label:'核心公司',
      hero:{eyebrow:'COMPANY SNAPSHOT', title:'核心公司 <em>财务全景</em>',
        lead:'统一口径对比 12 家龙头：<b>收入增速、毛利率、研发强度与估值</b>；点击表头可排序。'},
      blocks:[
        {type:'table', title:'核心公司财务与估值', subtitle:'最新季度 + 2026E 前瞻',
          columns:[
            {key:'rank',label:'#',type:'rank'},
            {key:'name',label:'公司',align:'left'},
            {key:'code',label:'代码',align:'left'},
            {key:'sub',label:'子板块',align:'left'},
            {key:'rev',label:'单季营收',unit:'亿',digits:1},
            {key:'yoy',label:'营收YoY',unit:'%',type:'pct',digits:1},
            {key:'gm',label:'毛利率',unit:'%',digits:1},
            {key:'rd',label:'研发费率',unit:'%',digits:1},
            {key:'pe',label:'前瞻PE',unit:'×',digits:1},
            {key:'yf',label:'近一年',unit:'%',type:'pct',digits:1}
          ],
          rows:[
            {rank:1,name:'恒瑞医药',code:'600276.SH',sub:'创新药',rev:78.5,yoy:22.4,gm:84.2,rd:26.5,pe:45.0,yf:28.6},
            {rank:2,name:'百济神州',code:'688235.SH',sub:'创新药',rev:92.8,yoy:38.6,gm:82.4,rd:58.0,pe:0,yf:42.3},
            {rank:3,name:'药明康德',code:'603259.SH',sub:'CXO',rev:96.4,yoy:12.8,gm:41.2,rd:4.2,pe:22.0,yf:18.4},
            {rank:4,name:'迈瑞医疗',code:'300760.SZ',sub:'器械',rev:86.2,yoy:8.6,gm:64.5,rd:10.2,pe:26.5,yf:6.8},
            {rank:5,name:'信达生物',code:'1801.HK',sub:'创新药',rev:32.4,yoy:45.2,gm:86.5,rd:52.0,pe:0,yf:56.8},
            {rank:6,name:'康方生物',code:'9926.HK',sub:'创新药',rev:18.6,yoy:112.0,gm:88.2,rd:62.0,pe:0,yf:78.4},
            {rank:7,name:'中国生物制药',code:'1177.HK',sub:'创新药',rev:72.8,yoy:14.6,gm:80.4,rd:18.6,pe:28.0,yf:16.2},
            {rank:8,name:'石药集团',code:'1093.HK',sub:'创新药',rev:68.4,yoy:6.2,gm:72.5,rd:20.4,pe:16.0,yf:8.4},
            {rank:9,name:'药明生物',code:'2269.HK',sub:'CXO',rev:58.6,yoy:16.8,gm:44.8,rd:5.6,pe:30.0,yf:24.6},
            {rank:10,name:'联影医疗',code:'688271.SH',sub:'器械',rev:28.4,yoy:18.2,gm:48.6,rd:16.8,pe:42.0,yf:12.8},
            {rank:11,name:'云南白药',code:'000538.SZ',sub:'中药',rev:62.5,yoy:4.8,gm:27.4,rd:1.2,pe:19.0,yf:5.6},
            {rank:12,name:'智飞生物',code:'300122.SZ',sub:'疫苗',rev:42.8,yoy:-18.6,gm:28.5,rd:6.4,pe:14.0,yf:-12.4}
          ],
          note:'示例数据：营收为最近单季人民币口径；PE=0 表示示例期内尚未盈利（创新药常见）。'
        },
        {type:'grid2', blocks:[
          {type:'chart', id:'rdchart', title:'研发费用率对比', subtitle:'研发/营收，创新药投入强度高', height:360,
            x:['康方','百济','信达','恒瑞','中生制药','石药','联影','迈瑞','药明生物','药明康德','智飞','云南白药'],
            series:[{name:'研发费率',type:'bar',data:[62,58,52,26.5,18.6,20.4,16.8,10.2,5.6,4.2,6.4,1.2],color:'#5b4a8a',barWidth:'55%'}],
            yAxes:[{name:'%'}], csv:[['公司','研发费率%'],['康方',62],['百济',58],['信达',52],['恒瑞',26.5],['中生制药',18.6],['石药',20.4],['联影',16.8],['迈瑞',10.2],['药明生物',5.6],['药明康德',4.2],['智飞',6.4],['云南白药',1.2]]
          },
          {type:'chart', id:'gmchart', title:'毛利率对比', subtitle:'创新药/器械毛利率高', height:360,
            x:['康方','信达','恒瑞','百济','中生制药','石药','迈瑞','联影','药明生物','药明康德','智飞','云南白药'],
            series:[{name:'毛利率',type:'bar',data:[88.2,86.5,84.2,82.4,80.4,72.5,64.5,48.6,44.8,41.2,28.5,27.4],color:'#2b5f8a',barWidth:'55%'}],
            yAxes:[{name:'%'}], csv:[['公司','毛利率%'],['康方',88.2],['信达',86.5],['恒瑞',84.2],['百济',82.4],['中生制药',80.4],['石药',72.5],['迈瑞',64.5],['联影',48.6],['药明生物',44.8],['药明康德',41.2],['智飞',28.5],['云南白药',27.4]]
          }
        ]},
        {type:'viewpoint', tag:'读数指引', sub:'医药特殊性', items:[
          {tag:'看管线', html:'创新药当期财务常亏损，<b>管线价值（临床阶段+适应症空间）</b>比利润更重要。'},
          {tag:'看出海', html:'license-out 的<b>首付款与里程碑</b>是管线价值的外部验证，也是现金流来源。'},
          {tag:'看兑现', html:'CXO/器械看<b>订单与产能利用率</b>；仿制药/疫苗看集采与价格触底信号。'}
        ]}
      ]
    },

    /* ============ 3. 研发管线 ============ */
    {
      id:'pipeline', label:'研发管线',
      hero:{eyebrow:'PIPELINE TRACKER', title:'创新药研发管线 <em>与临床进展</em>',
        lead:'管线数量、临床阶段分布与重磅品种，是创新药企的<b>核心价值来源</b>；关注临床读出与获批节点。'},
      blocks:[
        {type:'chart', id:'pipestage', title:'头部创新药企管线阶段分布', subtitle:'示例，按临床阶段（堆叠加总）', height:360,
          x:['百济神州','恒瑞医药','信达生物','中国生物制药','康方生物','石药集团'],
          series:[
            {name:'临床前/IND',type:'bar',stack:'a',data:[38,52,30,40,22,35],color:'#c7d3de'},
            {name:'临床I期',type:'bar',stack:'a',data:[26,34,22,28,16,24],color:'#8aa9c4'},
            {name:'临床II期',type:'bar',stack:'a',data:[18,22,16,18,12,16],color:'#4a7fa8'},
            {name:'临床III期',type:'bar',stack:'a',data:[12,14,10,12,9,10],color:'#2b5f8a'},
            {name:'已上市/申报',type:'bar',stack:'a',data:[16,20,12,15,8,14],color:'#c8322b'}
          ],
          yAxes:[{name:'管线数'}], csv:[['公司','临床前','I期','II期','III期','上市/申报'],['百济神州',38,26,18,12,16],['恒瑞医药',52,34,22,14,20],['信达生物',30,22,16,10,12],['中生制药',40,28,18,12,15],['康方生物',22,16,12,9,8],['石药集团',35,24,16,10,14]],
          note:'示例数据。管线数量为演示值，实际以公司披露为准。'
        },
        {type:'table', title:'重磅在研/上市品种', subtitle:'示例管线（靶点/适应症/进展）',
          columns:[
            {key:'drug',label:'品种',align:'left'},
            {key:'co',label:'公司',align:'left'},
            {key:'target',label:'靶点/机制',align:'left'},
            {key:'ind',label:'适应症',align:'left'},
            {key:'stage',label:'阶段',align:'left'},
            {key:'peak',label:'峰值销售',unit:'亿$',digits:1}
          ],
          rows:[
            {drug:'PD-1（替雷利珠）',co:'百济神州',target:'PD-1',ind:'多癌种',stage:'已上市',peak:28.0},
            {drug:'依沃西单抗',co:'康方生物',target:'PD-1/VEGF',ind:'NSCLC',stage:'III期',peak:35.0},
            {drug:'信迪利单抗',co:'信达生物',target:'PD-1',ind:'多癌种',stage:'已上市',peak:18.0},
            {drug:'HER2 ADC',co:'恒瑞医药',target:'HER2 ADC',ind:'乳腺癌',stage:'III期',peak:12.0},
            {drug:'CAR-T（阿基仑赛类）',co:'复星医药',target:'CD19 CAR-T',ind:'血液瘤',stage:'已上市',peak:6.5},
            {drug:'GLP-1 类似物',co:'信达生物',target:'GLP-1',ind:'减重/糖尿病',stage:'II期',peak:22.0},
            {drug:'BTK 抑制剂',co:'百济神州',target:'BTK',ind:'CLL',stage:'已上市',peak:15.0}
          ],
          note:'示例数据，靶点与适应症为演示用途，不构成对具体管线的判断。'
        },
        {type:'viewpoint', tag:'管线评估', sub:'价值判断框架', items:[
          {tag:'市场空间', html:'优先<b>大适应症 + 高未满足需求</b>（肿瘤、自免、代谢），峰值销售天花板高。'},
          {tag:'竞争格局', html:'同靶点拥挤度决定<b>商业化成功率</b>；me-better/best-in-class 更优。'},
          {tag:'临床风险', html:'II/III 期读出是关键节点，<b>失败率高</b>，需用多管线组合分散。'}
        ]}
      ]
    },

    /* ============ 4. 出海BD ============ */
    {
      id:'bd', label:'出海BD',
      hero:{eyebrow:'LICENSE-OUT TRACKER', title:'创新药出海 <em>BD 授权</em>',
        lead:'license-out 首付款与里程碑金额，是国产创新全球价值的<b>外部验证</b>，也是估值重估的核心催化。'},
      blocks:[
        {type:'chart', id:'bdtrend', title:'中国创新药 license-out 金额', subtitle:'示例，亿美元/年', height:350,
          x:['2020','2021','2022','2023','2024','2025','2026E'],
          series:[
            {name:'交易总额',type:'bar',data:[35,58,82,118,156,205,240],color:'#2b5f8a',barWidth:'50%'},
            {name:'首付款',type:'line',data:[3,5,8,12,18,26,32],color:'#c8322b'}
          ],
          yAxes:[{name:'亿美元'}], csv:[['年份','交易总额(亿$)','首付款(亿$)'],['2020',35,3],['2021',58,5],['2022',82,8],['2023',118,12],['2024',156,18],['2025',205,26],['2026E',240,32]],
          note:'示例数据。首付款占比通常仅 5–15%，里程碑款需按临床/销售进度兑现。'
        },
        {type:'table', title:'代表性出海交易', subtitle:'示例，首付款/里程碑',
          columns:[
            {key:'date',label:'时间',align:'left'},
            {key:'co',label:'授权方',align:'left'},
            {key:'partner',label:'受让方',align:'left'},
            {key:'asset',label:'品种/靶点',align:'left'},
            {key:'upfront',label:'首付款',unit:'亿$',digits:2},
            {key:'total',label:'总额',unit:'亿$',digits:1}
          ],
          rows:[
            {date:'2026Q2',co:'康方生物',partner:'海外MNC',asset:'PD-1/VEGF 双抗',upfront:5.0,total:50.0},
            {date:'2026Q1',co:'信达生物',partner:'海外MNC',asset:'GLP-1 类似物',upfront:3.5,total:42.0},
            {date:'2025Q4',co:'百济神州',partner:'海外MNC',asset:'BTK 抑制剂',upfront:2.8,total:28.0},
            {date:'2025Q3',co:'恒瑞医药',partner:'海外MNC',asset:'HER2 ADC',upfront:2.0,total:25.0},
            {date:'2025Q2',co:'石药集团',partner:'海外MNC',asset:'小分子抑制剂',upfront:1.6,total:18.0}
          ],
          note:'示例数据，交易方与金额为演示用途。'
        },
        {type:'viewpoint', tag:'BD 研判', sub:'如何看出海价值', items:[
          {tag:'首付款', html:'<b>首付款是真金白银</b>，反映 MNC 对管线的初始认可；占比越高含金量越高。'},
          {tag:'里程碑', html:'总额中的里程碑款需<b>临床与销售达成</b>才兑现，折现后价值远低于名义总额。'},
          {tag:'风险', html:'BD 后<b>临床失败或合作终止</b>会导致里程碑落空，需跟踪海外临床进展。'}
        ]}
      ]
    },

    /* ============ 5. 政策与集采 ============ */
    {
      id:'policy', label:'政策与集采',
      hero:{eyebrow:'POLICY & REIMBURSEMENT', title:'政策环境 <em>与集采医保</em>',
        lead:'集采、医保谈判与药审政策是医药板块的<b>核心外生变量</b>；政策预期从压制转向中性偏暖。'},
      blocks:[
        {type:'chart', id:'policyimpact', title:'政策对各子板块影响方向', subtitle:'示例打分，正=利好，负=利空', height:340,
          x:['创新药','CXO','器械','中药','疫苗','仿制药'],
          series:[{name:'政策净影响',type:'bar',data:[6.5,3.2,2.4,1.8,-1.5,-4.2],colorBySign:true,barWidth:'48%'}],
          yAxes:[{name:'分'}], csv:[['子板块','政策净影响'],['创新药',6.5],['CXO',3.2],['器械',2.4],['中药',1.8],['疫苗',-1.5],['仿制药',-4.2]]
        },
        {type:'table', title:'关键政策与影响', subtitle:'常态化政策环境',
          columns:[
            {key:'policy',label:'政策',align:'left'},
            {key:'scope',label:'范围',align:'left'},
            {key:'trend',label:'趋势',align:'left'},
            {key:'impact',label:'影响',align:'left'}
          ],
          rows:[
            {policy:'药品集采',scope:'仿制药/高值耗材',trend:'常态化、规则温和',impact:'价格压力边际减弱'},
            {policy:'医保谈判',scope:'创新药',trend:'对创新更友好',impact:'降价理性、放量加快'},
            {policy:'医保目录调整',scope:'创新药/独家品种',trend:'annual，节奏稳定',impact:'纳入即放量'},
            {policy:'审评审批改革',scope:'创新药/器械',trend:'加速通道',impact:'上市周期缩短'},
            {policy:'出海支持',scope:'创新药',trend:'鼓励国际化',impact:'BD 与海外临床加速'}
          ],
          note:'政策方向为研究框架示例，具体以官方文件为准。'
        },
        {type:'viewpoint', tag:'政策研判', sub:'从压制到中性', items:[
          {tag:'积极', html:'医保谈判对创新药更趋理性，<b>创新药放量环境改善</b>；审评加速利好管线兑现。'},
          {tag:'中性', html:'集采常态化后<b>预期已充分反映</b>，仿制药最差阶段或已过去。'},
          {tag:'关注', html:'器械集采（关节/脊柱/介入）仍在进行，需<b>逐品种跟踪</b>降价与放量。'}
        ]}
      ]
    },

    /* ============ 6. 估值 ============ */
    {
      id:'valuation', label:'估值',
      hero:{eyebrow:'VALUATION', title:'估值分位 <em>与盈利匹配</em>',
        lead:'创新药多用管线估值（rNPV），CXO/器械/中药用 PE；需按<b>子板块特性</b>选择估值方法。'},
      blocks:[
        {type:'chart', id:'valpe', title:'前瞻 PE 与近五年分位', subtitle:'PE 柱（左）+ 分位线（右）', height:360,
          x:['石药','智飞','药明康德','迈瑞','中生制药','药明生物','恒瑞','联影','云南白药'],
          series:[
            {name:'前瞻PE',type:'bar',data:[16,14,22,26.5,28,30,45,42,19],color:'#2b5f8a',barWidth:'46%'},
            {name:'5年分位',type:'line',yAxisIndex:1,data:[28,12,35,42,40,46,62,55,30],color:'#c8322b'}
          ],
          yAxes:[{name:'PE×'},{name:'分位%',min:0,max:100}], csv:[['公司','前瞻PE','5年分位%'],['石药',16,28],['智飞',14,12],['药明康德',22,35],['迈瑞',26.5,42],['中生制药',28,40],['药明生物',30,46],['恒瑞',45,62],['联影',42,55],['云南白药',19,30]],
          note:'示例数据。创新药（百济/信达/康方）未盈利，采用管线 rNPV 估值，不在此 PE 图内。'
        },
        {type:'viewpoint', tag:'估值分层', sub:'按子板块方法', items:[
          {tag:'管线估值', html:'未盈利创新药用 <b>rNPV/管线加总</b>，核心变量是峰值销售、成功概率与折现率，对临床事件高度敏感。'},
          {tag:'PE 估值', html:'<b>石药、智飞、药明康德、迈瑞</b>估值处历史中低分位，业绩可测性强。'},
          {tag:'溢价品种', html:'<b>恒瑞、联影</b>估值分位偏高，依赖创新管线与国产替代逻辑持续兑现。'}
        ]}
      ]
    },

    /* ============ 7. 催化与风险 ============ */
    {
      id:'catalyst', label:'催化与风险',
      hero:{eyebrow:'CATALYSTS & RISKS', title:'催化剂 <em>与风险清单</em>',
        lead:'临床读出、BD 授权、医保谈判与业绩节点，是医药板块的主要催化与证伪点。'},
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
            {date:'2026-12',event:'医保谈判结果',who:'创新药企',impact:'纳入与降价幅度影响放量',dir:'关键',tone:'hot'},
            {date:'2027-01',event:'JPM 医疗大会 / BD 授权',who:'创新药企',impact:'出海交易密集窗口',dir:'偏多',tone:'good'},
            {date:'2027-02',event:'关键临床数据读出',who:'百济/康方/信达',impact:'管线价值验证',dir:'关键',tone:'hot'},
            {date:'2027-03',event:'年报业绩与管线更新',who:'全板块',impact:'盈利兑现与管线进展',dir:'关键',tone:'hot'},
            {date:'持续',event:'集采批次与规则',who:'仿制药/器械',impact:'价格压力与放量',dir:'风险',tone:'warn'},
            {date:'持续',event:'FDA/NMPA 获批',who:'创新药',impact:'商业化起点',dir:'偏多',tone:'good'}
          ],
          note:'事件为研究框架示例，具体时间以官方与公司公告为准。'
        },
        {type:'grid2', blocks:[
          {type:'viewpoint', tag:'上行催化', sub:'做多线索', items:[
            {tag:'出海', html:'大额 <b>license-out 首付款</b>兑现，验证全球价值。'},
            {tag:'临床', html:'关键 III 期数据阳性，<b>管线价值重估</b>。'},
            {tag:'医保', html:'创新药纳入医保，<b>以价换量</b>快速放量。'},
            {tag:'政策', html:'审评加速与出海支持，<b>估值中枢抬升</b>。'}
          ]},
          {type:'viewpoint', tag:'下行风险', sub:'证伪条件', items:[
            {tag:'临床失败', html:'关键管线临床失败，<b>估值大幅下修</b>。'},
            {tag:'BD 落空', html:'里程碑款未达成或合作终止，<b>出海逻辑证伪</b>。'},
            {tag:'集采', html:'器械/仿制药集采超预期降价，<b>盈利承压</b>。'},
            {tag:'估值', html:'高估值管线股对<b>单一事件极度敏感</b>。'}
          ]}
        ]},
        {type:'prose', title:'研究结论与跟踪纪律', html:
          '<p><b>板块判断：</b>医药板块在集采出清与政策转暖后进入<b>创新驱动的再定价</b>阶段，创新药出海是最强主线，CXO 复苏、器械替代、中药稳健构成多层次的组合机会。</p>'
          +'<p><b>选股框架：</b>创新药看「<b>大适应症管线 + 出海兑现 + 临床节点</b>」（百济/康方/信达/恒瑞）；CXO 看出海订单与产能（药明康德/药明生物）；器械看国产替代（迈瑞/联影）；中药看品牌与放量（云南白药）。</p>'
          +'<p><b>证伪条件：</b>若出现①关键临床失败、②BD 里程碑落空、③集采降价超预期、④医保谈判大幅压价，应下调对应标的论点或减仓；创新药以<b>组合化管线</b>分散单一事件风险。</p>'
          +'<p style="color:#6b7580;font-size:11px">示例数据仅供研究方法演示，不构成投资建议。</p>'}
      ]
    }
  ]
};
