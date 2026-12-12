/* 半导体板块研究 · 数据文件（研究框架示例数据）
 * 财务/景气数据为公开量级的示例/演示值，用于框架演示。 */
window.SECTOR_DATA = {
  meta: {
    name: '半导体板块研究', en: 'Semiconductor Sector Research',
    desc: '半导体板块多维度研究：产业链图谱、核心公司财务、景气周期、国产替代与估值。',
    asof: '2026Q3', updated: '2026-12-12',
    footerIntro: '半导体板块研究子终端，覆盖 A 股/港股半导体设计、制造、封测、设备与材料环节，从产业链、景气周期、国产替代与估值四维拆解。',
    sources: [
      {name:'WSTS 世界半导体贸易统计', note:'全球销售额'},
      {name:'SEMI 国际半导体产业协会', note:'设备出货与硅片'},
      {name:'公司财报与公告', note:'营收/毛利/capex'},
      {name:'东方财富 / Wind', note:'行情与估值'},
      {name:'SIA 美国半导体行业协会', note:'月度销售额'}
    ],
    updateNote: '景气与财务数据为公开量级示例值，用于研究框架演示；生产环境请接入 WSTS/SEMI/公司财报与实时行情，按月/季增量更新。',
    colorNote: '涨红跌绿（A 股习惯）；国产化率为渗透率，越高越接近替代目标。',
    disclaimer: '示例数据仅供研究方法演示，不构成投资建议。'
  },
  tabs: [
    /* ============ 1. 板块总览 ============ */
    {
      id:'overview', label:'板块总览',
      hero:{
        eyebrow:'SEMICONDUCTOR · SECTOR OVERVIEW',
        title:'半导体：<em>周期复苏与国产替代双击</em>',
        lead:'AI 算力驱动<b>先进制程与 HBM</b>景气上行，成熟制程价格触底；设备材料<b>国产替代</b>加速。研究以<b>景气位置 × 国产化率 × 盈利弹性</b>为核心。',
        kpis:[
          {label:'全球半导体销售额', num:68.5, unit:'十亿美元/季', digits:1, sub:'示例，同比 +18%'},
          {label:'板块前瞻 PE 中位', num:38.6, unit:'×', digits:1, sub:'2026E'},
          {label:'近一年板块涨跌', pct:34.2, digits:1, sub:'等权'},
          {label:'设备国产化率', num:24.5, unit:'%', digits:1, sub:'示例，持续提升'}
        ]
      },
      blocks:[
        {type:'viewpoint', tag:'核心观点', sub:'周期 + 替代', items:[
          {tag:'周期', html:'全球半导体销售同比转正并加速，<b>AI 服务器/先进封装</b>是主引擎；成熟制程产能利用率回升，价格触底修复。'},
          {tag:'替代', html:'外部限制倒逼供应链自主，<b>设备、材料、EDA</b>国产化率提升最快，是政策与订单双重驱动的确定性主线。'},
          {tag:'结构性', html:'景气高度分化：<b>算力链（HBM/先进封装/设备）高景气</b>，消费类模拟/分立仍在去库，需用产业链视角而非单一总量判断。'},
          {tag:'风险', html:'板块估值分位普遍偏高（前瞻 PE 中位约 38×），<b>对业绩兑现要求高</b>，一旦景气不及预期回撤弹性大。'}
        ]},
        {type:'table', title:'产业链环节景气与估值', subtitle:'设计/制造/封测/设备/材料',
          columns:[
            {key:'seg',label:'环节',align:'left'},
            {key:'n',label:'样本',unit:'家'},
            {key:'chg',label:'近一年',unit:'%',type:'pct',digits:1},
            {key:'gm',label:'毛利率',unit:'%',digits:1},
            {key:'pe',label:'前瞻PE',unit:'×',digits:1},
            {key:'local',label:'国产化率',unit:'%',digits:0},
            {key:'view',label:'景气',type:'tag',tone:'tone'}
          ],
          rows:[
            {seg:'AI算力/先进封装',n:3,chg:62.4,gm:42.5,pe:56.0,local:18,view:'高景气',tone:'hot'},
            {seg:'半导体设备',n:4,chg:41.2,gm:44.8,pe:42.5,local:25,view:'高景气',tone:'hot'},
            {seg:'晶圆制造',n:2,chg:28.6,gm:21.3,pe:34.0,local:38,view:'复苏',tone:'good'},
            {seg:'半导体材料',n:3,chg:22.8,gm:35.2,pe:46.0,local:15,view:'高景气',tone:'hot'},
            {seg:'IC设计（模拟/数字）',n:4,chg:16.4,gm:38.6,pe:32.0,local:30,view:'分化',tone:''},
            {seg:'封测',n:2,chg:12.1,gm:16.5,pe:26.0,local:55,view:'复苏',tone:'good'}
          ],
          note:'示例数据。国产化率为演示估计值，越高代表替代空间越已被兑现。'
        },
        {type:'chart', id:'segperf', title:'产业链环节近一年涨跌幅', subtitle:'等权平均，红涨绿跌', height:320,
          x:['AI算力/封装','设备','制造','材料','IC设计','封测'],
          series:[{name:'近一年涨跌',type:'bar',data:[62.4,41.2,28.6,22.8,16.4,12.1],colorBySign:true,barWidth:'48%'}],
          yAxes:[{name:'%'}], csv:[['环节','近一年涨跌%'],['AI算力/封装',62.4],['设备',41.2],['制造',28.6],['材料',22.8],['IC设计',16.4],['封测',12.1]]
        }
      ]
    },

    /* ============ 2. 产业链图谱 ============ */
    {
      id:'chain', label:'产业链图谱',
      hero:{eyebrow:'VALUE CHAIN MAP', title:'半导体产业链 <em>全景图谱</em>',
        lead:'从上游设备材料 → 中游设计制造 → 下游封测应用，定位<b>价值量与国产化率</b>的错配机会。'},
      blocks:[
        {type:'prose', title:'产业链环节与代表公司', html:
          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin-top:6px">'
          +'<div style="border:1px solid var(--line);border-radius:10px;padding:12px 14px"><div style="font-weight:700;font-size:13px;color:var(--ink)">上游 · 设备</div><div style="font-size:11.5px;color:var(--ink3);line-height:1.7;margin-top:5px">光刻/刻蚀/薄膜/量测<br>北方华创 · 中微公司 · 拓荆科技 · 华海清科</div><div style="font-size:11px;color:#a9812f;margin-top:6px">国产化率 ≈ 25%</div></div>'
          +'<div style="border:1px solid var(--line);border-radius:10px;padding:12px 14px"><div style="font-weight:700;font-size:13px;color:var(--ink)">上游 · 材料</div><div style="font-size:11.5px;color:var(--ink3);line-height:1.7;margin-top:5px">硅片/光刻胶/电子特气/CMP<br>沪硅产业 · 安集科技 · 雅克科技</div><div style="font-size:11px;color:#a9812f;margin-top:6px">国产化率 ≈ 15%</div></div>'
          +'<div style="border:1px solid var(--line);border-radius:10px;padding:12px 14px"><div style="font-weight:700;font-size:13px;color:var(--ink)">中游 · 设计</div><div style="font-size:11.5px;color:var(--ink3);line-height:1.7;margin-top:5px">CPU/GPU/模拟/存储/功率<br>寒武纪 · 海光信息 · 韦尔股份 · 兆易创新</div><div style="font-size:11px;color:#a9812f;margin-top:6px">国产化率 ≈ 30%</div></div>'
          +'<div style="border:1px solid var(--line);border-radius:10px;padding:12px 14px"><div style="font-weight:700;font-size:13px;color:var(--ink)">中游 · 制造</div><div style="font-size:11.5px;color:var(--ink3);line-height:1.7;margin-top:5px">晶圆代工<br>中芯国际 · 华虹半导体</div><div style="font-size:11px;color:#a9812f;margin-top:6px">国产化率 ≈ 38%</div></div>'
          +'<div style="border:1px solid var(--line);border-radius:10px;padding:12px 14px"><div style="font-weight:700;font-size:13px;color:var(--ink)">下游 · 封测</div><div style="font-size:11.5px;color:var(--ink3);line-height:1.7;margin-top:5px">封装测试/先进封装<br>长电科技 · 通富微电 · 华天科技</div><div style="font-size:11px;color:#a9812f;margin-top:6px">国产化率 ≈ 55%</div></div>'
          +'<div style="border:1px solid var(--line);border-radius:10px;padding:12px 14px"><div style="font-weight:700;font-size:13px;color:var(--ink)">支撑 · EDA/IP</div><div style="font-size:11.5px;color:var(--ink3);line-height:1.7;margin-top:5px">设计工具与 IP 授权<br>华大九天 · 芯原股份</div><div style="font-size:11px;color:#a9812f;margin-top:6px">国产化率 ≈ 12%</div></div>'
          +'</div>'
        },
        {type:'chart', id:'localrate', title:'各环节国产化率', subtitle:'示例估计值，越低替代空间越大', height:330, boundaryGap:true,
          x:['EDA/IP','材料','AI算力','设备','设计','制造','封测'],
          series:[{name:'国产化率',type:'bar',data:[12,15,18,25,30,38,55],color:'#2b5f8a',barWidth:'52%'}],
          yAxes:[{name:'%',max:60}], csv:[['环节','国产化率%'],['EDA/IP',12],['材料',15],['AI算力',18],['设备',25],['设计',30],['制造',38],['封测',55]],
          note:'替代机会通常出现在「国产化率低 + 技术可突破 + 政策/订单驱动」的环节（如设备、材料、EDA）。'
        },
        {type:'viewpoint', tag:'图谱结论', sub:'价值量错配', items:[
          {tag:'高价值低替代', html:'<b>设备、材料、EDA</b>国产化率最低但价值量高，是替代主战场，弹性最大。'},
          {tag:'高替代稳现金流', html:'<b>封测、制造</b>国产化率高， competitive，关注产能利用率与价格周期。'},
          {tag:'算力新变量', html:'<b>HBM/先进封装</b>是 AI 时代增量环节，国产参与方少但成长空间大。'}
        ]}
      ]
    },

    /* ============ 3. 核心公司 ============ */
    {
      id:'companies', label:'核心公司',
      hero:{eyebrow:'COMPANY SNAPSHOT', title:'核心公司 <em>财务全景</em>',
        lead:'统一口径对比 12 家龙头：<b>收入增速、毛利率、研发强度、估值</b>；点击表头可排序。'},
      blocks:[
        {type:'table', title:'核心公司财务与估值', subtitle:'最新季度 + 2026E 前瞻',
          columns:[
            {key:'rank',label:'#',type:'rank'},
            {key:'name',label:'公司',align:'left'},
            {key:'code',label:'代码',align:'left'},
            {key:'chain',label:'环节',align:'left'},
            {key:'rev',label:'单季营收',unit:'亿',digits:1},
            {key:'yoy',label:'营收YoY',unit:'%',type:'pct',digits:1},
            {key:'gm',label:'毛利率',unit:'%',digits:1},
            {key:'rd',label:'研发强度',unit:'%',digits:1},
            {key:'pe',label:'前瞻PE',unit:'×',digits:1},
            {key:'yf',label:'近一年',unit:'%',type:'pct',digits:1}
          ],
          rows:[
            {rank:1,name:'中芯国际',code:'0981.HK',chain:'制造',rev:168.2,yoy:26.4,gm:21.8,rd:9.5,pe:34.0,yf:28.6},
            {rank:2,name:'北方华创',code:'002371.SZ',chain:'设备',rev:92.5,yoy:38.2,gm:45.6,rd:12.8,pe:40.2,yf:41.2},
            {rank:3,name:'寒武纪-U',code:'688256.SH',chain:'AI算力',rev:28.6,yoy:185.0,gm:55.2,rd:38.0,pe:180.0,yf:96.4},
            {rank:4,name:'韦尔股份',code:'603501.SH',chain:'设计(CIS)',rev:65.8,yoy:22.5,gm:34.2,rd:11.2,pe:30.5,yf:18.4},
            {rank:5,name:'中微公司',code:'688012.SH',chain:'设备',rev:31.4,yoy:34.8,gm:43.5,rd:15.6,pe:48.6,yf:36.8},
            {rank:6,name:'海光信息',code:'688041.SH',chain:'设计(CPU)',rev:42.3,yoy:52.6,gm:48.2,rd:22.4,pe:72.0,yf:54.2},
            {rank:7,name:'华虹半导体',code:'1347.HK',chain:'制造',rev:38.6,yoy:12.4,gm:16.8,rd:7.2,pe:28.0,yf:14.6},
            {rank:8,name:'兆易创新',code:'603986.SH',chain:'设计(存储)',rev:20.5,yoy:18.2,gm:38.6,rd:16.5,pe:36.4,yf:12.8},
            {rank:9,name:'长电科技',code:'600584.SH',chain:'封测',rev:92.8,yoy:15.6,gm:16.2,rd:4.8,pe:26.0,yf:11.2},
            {rank:10,name:'沪硅产业',code:'688126.SH',chain:'材料',rev:9.8,yoy:24.6,gm:22.4,rd:14.2,pe:58.0,yf:8.4},
            {rank:11,name:'拓荆科技',code:'688072.SH',chain:'设备',rev:18.6,yoy:45.2,gm:46.8,rd:18.6,pe:52.4,yf:32.6},
            {rank:12,name:'安集科技',code:'688019.SH',chain:'材料',rev:6.2,yoy:32.8,gm:56.4,rd:15.8,pe:44.2,yf:22.8}
          ],
          note:'示例数据：营收为最近单季人民币口径；前瞻估值为演示一致预期。高研发强度是科技属性与国产替代的必要投入。'
        },
        {type:'grid2', blocks:[
          {type:'chart', id:'gmcmp', title:'毛利率对比', subtitle:'盈利质量', height:360,
            x:['寒武纪','安集','海光','拓荆','北方华创','中微','兆易','韦尔','中芯','沪硅','华虹','长电'],
            series:[{name:'毛利率',type:'bar',data:[55.2,56.4,48.2,46.8,45.6,43.5,38.6,34.2,21.8,22.4,16.8,16.2],color:'#a9812f',barWidth:'55%'}],
            yAxes:[{name:'%'}], csv:[['公司','毛利率%'],['寒武纪',55.2],['安集',56.4],['海光',48.2],['拓荆',46.8],['北方华创',45.6],['中微',43.5],['兆易',38.6],['韦尔',34.2],['中芯',21.8],['沪硅',22.4],['华虹',16.8],['长电',16.2]]
          },
          {type:'chart', id:'rdcmp', title:'研发强度对比', subtitle:'研发费用/营收', height:360,
            x:['寒武纪','海光','拓荆','兆易','中微','安集','沪硅','北方华创','韦尔','中芯','华虹','长电'],
            series:[{name:'研发强度',type:'bar',data:[38,22.4,18.6,16.5,15.6,15.8,14.2,12.8,11.2,9.5,7.2,4.8],color:'#5b4a8a',barWidth:'55%'}],
            yAxes:[{name:'%'}], csv:[['公司','研发强度%'],['寒武纪',38],['海光',22.4],['拓荆',18.6],['兆易',16.5],['中微',15.6],['安集',15.8],['沪硅',14.2],['北方华创',12.8],['韦尔',11.2],['中芯',9.5],['华虹',7.2],['长电',4.8]]
          }
        ]},
        {type:'viewpoint', tag:'选股提示', sub:'高研发的两面性', items:[
          {tag:'投入期', html:'高研发强度（寒武纪/海光）短期压制利润，但构筑<b>技术壁垒与国产替代弹性</b>。'},
          {tag:'兑现期', html:'设备龙头（北方华创/中微）研发转化为<b>订单与毛利率</b>，是高确定性主线。'},
          {tag:'周期品', html:'制造/封测毛利率低、周期性强，需<b>在景气上行初期布局</b>，关注产能利用率。'}
        ]}
      ]
    },

    /* ============ 4. 景气周期 ============ */
    {
      id:'cycle', label:'景气周期',
      hero:{eyebrow:'CYCLE TRACKER', title:'半导体景气周期 <em>跟踪</em>',
        lead:'全球销售额、硅片出货与晶圆产能利用率，判断<b>周期位置</b>；半导体是典型强周期行业，位置比估值更重要。'},
      blocks:[
        {type:'chart', id:'globalSales', title:'全球半导体季度销售额', subtitle:'十亿美元，示例', height:360,
          x:['24Q1','24Q2','24Q3','24Q4','25Q1','25Q2','25Q3','25Q4','26Q1','26Q2','26Q3'],
          series:[
            {name:'销售额',data:[58.0,62.4,66.1,69.8,67.2,70.5,74.8,79.2,76.4,81.6,85.3],color:'#2b5f8a',area:0.10},
            {name:'同比',type:'line',yAxisIndex:1,data:[15.2,18.6,22.3,25.8,15.8,13.0,13.2,13.5,13.7,15.7,14.0],color:'#c8322b'}
          ],
          yAxes:[{name:'十亿美元'},{name:'同比%'}], csv:[['季度','销售额(十亿$)','同比%'],['24Q1',58,15.2],['24Q2',62.4,18.6],['24Q3',66.1,22.3],['24Q4',69.8,25.8],['25Q1',67.2,15.8],['25Q2',70.5,13],['25Q3',74.8,13.2],['25Q4',79.2,13.5],['26Q1',76.4,13.7],['26Q2',81.6,15.7],['26Q3',85.3,14]],
          note:'示例数据，量级参考 WSTS/SIA 公开统计。销售额创历史新高，同比维持双位数增长。'
        },
        {type:'grid2', blocks:[
          {type:'chart', id:'wafer', title:'晶圆产能利用率', subtitle:'示例，先进/成熟制程分化', height:310,
            x:['24Q1','24Q2','24Q3','24Q4','25Q1','25Q2','25Q3','25Q4','26Q1','26Q2','26Q3'],
            series:[
              {name:'先进制程',data:[78,80,83,86,85,88,90,92,91,93,94],color:'#c8322b'},
              {name:'成熟制程',data:[62,65,68,72,70,74,78,80,79,82,84],color:'#2b5f8a'}
            ],
            yAxes:[{name:'%',min:50,max:100}], csv:[['季度','先进制程','成熟制程'],['24Q1',78,62],['24Q4',86,72],['25Q2',88,74],['25Q4',92,80],['26Q2',93,82],['26Q3',94,84]]
          },
          {type:'chart', id:'semiCycle', title:'费城半导体指数(SOX)走势', subtitle:'示例，月度', height:310,
            x:['25-01','25-03','25-05','25-07','25-09','25-11','26-01','26-03','26-05','26-07','26-09'],
            series:[{name:'SOX',data:[4900,5100,5350,5600,5450,5900,6200,6500,6350,6900,7200],color:'#1f8a5f',area:0.10}],
            yAxes:[{name:'点'}], csv:[['月份','SOX'],['25-01',4900],['25-05',5350],['25-09',5450],['26-01',6200],['26-05',6350],['26-09',7200]]
          }
        ]},
        {type:'viewpoint', tag:'周期判断', sub:'位置与方向', items:[
          {tag:'位置', html:'全球销售额创历史新高、同比维持双位数，景气处于<b>上行中后段</b>；先进制程明显优于成熟制程。'},
          {tag:'驱动', html:'<b>AI 算力（GPU/HBM/先进封装）</b>是核心增量；消费电子与工业需求温和复苏。'},
          {tag:'风险', html:'高基数下同比增速或边际放缓；需警惕<b>库存回补结束</b>与资本开支过热的产能过剩风险。'}
        ]}
      ]
    },

    /* ============ 5. 国产替代 ============ */
    {
      id:'localization', label:'国产替代',
      hero:{eyebrow:'LOCALIZATION TRACKER', title:'国产替代 <em>进度与空间</em>',
        lead:'设备、材料、EDA 的国产化率与订单验证，是<b>政策与订单双驱动</b>的确定性主线。'},
      blocks:[
        {type:'chart', id:'localTrend', title:'关键环节国产化率趋势', subtitle:'示例估计，逐年提升', height:360,
          x:['2021','2022','2023','2024','2025','2026E'],
          series:[
            {name:'设备',data:[12,16,20,23,25,29],color:'#2b5f8a'},
            {name:'材料',data:[8,10,12,13,15,18],color:'#c8322b'},
            {name:'EDA/IP',data:[6,7,9,10,12,15],color:'#a9812f'},
            {name:'制造',data:[28,30,33,35,38,42],color:'#1f8a5f'}
          ],
          yAxes:[{name:'%'}], csv:[['年份','设备','材料','EDA/IP','制造'],['2021',12,8,6,28],['2022',16,10,7,30],['2023',20,12,9,33],['2024',23,13,10,35],['2025',25,15,12,38],['2026E',29,18,15,42]],
          note:'示例估计值。国产化率提升 = 国内厂商份额上升，是替代主线的量化跟踪指标。'
        },
        {type:'table', title:'国产替代弹性打分', subtitle:'低国产化率 + 技术突破 + 订单验证',
          columns:[
            {key:'seg',label:'环节',align:'left'},
            {key:'local',label:'国产化率',unit:'%',digits:0},
            {key:'space',label:'替代空间',unit:'%',type:'bar',max:100,digits:0,color:'blue'},
            {key:'tech',label:'技术突破',unit:'分',digits:1},
            {key:'order',label:'订单验证',align:'left'},
            {key:'view',label:'优先级',type:'tag',tone:'tone'}
          ],
          rows:[
            {seg:'刻蚀/薄膜设备',local:25,space:75,tech:8.5,order:'在手订单饱满',view:'高',tone:'hot'},
            {seg:'光刻胶',local:8,space:92,tech:5.2,order:'验证中',view:'高',tone:'hot'},
            {seg:'EDA 工具',local:12,space:88,tech:6.0,order:'点工具突破',view:'高',tone:'hot'},
            {seg:'电子特气',local:20,space:80,tech:7.8,order:'批量供货',view:'中高',tone:'good'},
            {seg:'硅片(大尺寸)',local:15,space:85,tech:6.5,order:'产能爬坡',view:'中高',tone:'good'},
            {seg:'封测',local:55,space:45,tech:8.8,order:'全球领先',view:'中',tone:''}
          ],
          note:'替代空间 = 100% − 国产化率（示例）；技术突破为定性打分，订单验证需结合公司公告。'
        },
        {type:'viewpoint', tag:'替代结论', sub:'主线选择', items:[
          {tag:'最优组合', html:'<b>低国产化率 + 高技术突破 + 订单验证</b>三者兼具：刻蚀/薄膜设备、量测设备。'},
          {tag:'高弹性高不确定', html:'光刻胶、EDA 替代空间最大但技术验证周期长，适合<b>事件驱动</b>而非重仓。'},
          {tag:'已兑现', html:'封测国产化率高、全球竞争力强，更多是<b>周期属性</b>而非替代属性。'}
        ]}
      ]
    },

    /* ============ 6. 估值 ============ */
    {
      id:'valuation', label:'估值',
      hero:{eyebrow:'VALUATION', title:'估值分位 <em>与盈利匹配</em>',
        lead:'半导体估值普遍偏高，需用<b>PEG 与景气位置</b>判断是否匹配；高估值需高增速兑现。'},
      blocks:[
        {type:'chart', id:'valpe', title:'前瞻 PE 与盈利增速', subtitle:'PE 柱（左）+ 增速线（右）', height:360,
          x:['中芯','华虹','长电','韦尔','兆易','北方华创','中微','拓荆','安集','海光','寒武纪'],
          series:[
            {name:'前瞻PE',type:'bar',data:[34,28,26,30.5,36.4,40.2,48.6,52.4,44.2,72,180],color:'#2b5f8a',barWidth:'46%'},
            {name:'营收增速',type:'line',yAxisIndex:1,data:[26.4,12.4,15.6,22.5,18.2,38.2,34.8,45.2,32.8,52.6,185],color:'#c8322b'}
          ],
          yAxes:[{name:'PE×'},{name:'增速%'}], csv:[['公司','前瞻PE','营收增速%'],['中芯',34,26.4],['华虹',28,12.4],['长电',26,15.6],['韦尔',30.5,22.5],['兆易',36.4,18.2],['北方华创',40.2,38.2],['中微',48.6,34.8],['拓荆',52.4,45.2],['安集',44.2,32.8],['海光',72,52.6],['寒武纪',180,185]],
          note:'示例数据：高 PE 若匹配高增速（PEG 合理）可接受；增速跟不上则估值消化压力大。'
        },
        {type:'viewpoint', tag:'估值分层', sub:'按 PEG 视角', items:[
          {tag:'相对合理', html:'<b>中芯、华虹、长电、韦尔</b>PE 较低且盈利可测，估值与周期位置匹配度较高。'},
          {tag:'高增速溢价', html:'<b>北方华创、拓荆、中微、海光</b>高 PE 对应高增速与替代确定性，PEG 相对合理。'},
          {tag:'极高估值', html:'<b>寒武纪</b>（PE≈180×）完全依赖 AI 算力放量预期，属于高风险高弹性品种，需严格纪律。'}
        ]}
      ]
    },

    /* ============ 7. 催化与风险 ============ */
    {
      id:'catalyst', label:'催化与风险',
      hero:{eyebrow:'CATALYSTS & RISKS', title:'催化剂 <em>与风险清单</em>',
        lead:'产业事件、政策与业绩验证节点，用于论点管理与仓位纪律。'},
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
            {date:'2026-12',event:'月度全球销售额(WSTS/SIA)',who:'全板块',impact:'验证景气延续性',dir:'关键',tone:'hot'},
            {date:'2027-01',event:'设备招标与订单确认',who:'北方华创/中微/拓荆',impact:'国产替代订单验证',dir:'偏多',tone:'good'},
            {date:'2027-02',event:'AI 芯片新品与 HBM 扩产',who:'寒武纪/海光/封装链',impact:'算力链景气持续',dir:'偏多',tone:'good'},
            {date:'2027-03',event:'年报业绩与 capex 指引',who:'制造/设备',impact:'盈利兑现与资本开支',dir:'关键',tone:'hot'},
            {date:'持续',event:'出口管制与实体清单变化',who:'设备/算力',impact:'替代加速 vs 供应链扰动',dir:'风险',tone:'warn'},
            {date:'持续',event:'成熟制程价格与库存',who:'制造/设计',impact:'周期复苏斜率',dir:'风险',tone:'warn'}
          ],
          note:'事件为研究框架示例，具体以官方发布与公司公告为准。'
        },
        {type:'grid2', blocks:[
          {type:'viewpoint', tag:'上行催化', sub:'做多线索', items:[
            {tag:'景气', html:'全球销售额与产能利用率持续上行，<b>周期复苏确认</b>。'},
            {tag:'替代', html:'设备材料国产化率提升、<b>大订单落地</b>。'},
            {tag:'AI', html:'算力芯片/HBM 需求爆发，<b>先进封装扩产</b>。'},
            {tag:'政策', html:'大基金与产业政策持续加码，<b>估值中枢抬升</b>。'}
          ]},
          {type:'viewpoint', tag:'下行风险', sub:'证伪条件', items:[
            {tag:'估值', html:'高估值对业绩容错率低，<b>增速不及预期即大幅回撤</b>。'},
            {tag:'周期', html:'库存回补结束、<b>成熟制程价格再降</b>。'},
            {tag:'外部', html:'出口管制升级导致<b>供应链与订单扰动</b>。'},
            {tag:'产能', html:'资本开支过热引发<b>产能过剩</b>。'}
          ]}
        ]},
        {type:'prose', title:'研究结论与跟踪纪律', html:
          '<p><b>板块判断：</b>半导体处于「<b>AI 驱动的景气上行 + 国产替代加速</b>」双击窗口，但估值已充分反映乐观预期，需以景气和业绩兑现为核心跟踪变量。</p>'
          +'<p><b>选股框架：</b>首选「<b>高景气环节 + 国产替代确定性 + PEG 合理</b>」的设备（北方华创/中微/拓荆）与制造龙头（中芯）；算力链（寒武纪/海光）高弹性但需严格仓位纪律。</p>'
          +'<p><b>证伪条件：</b>若出现①全球销售额同比转负、②产能利用率见顶回落、③设备订单增速下滑、④出口管制显著升级，应下调景气判断或减仓。</p>'
          +'<p style="color:#6b7580;font-size:11px">示例数据仅供研究方法演示，不构成投资建议。</p>'}
      ]
    }
  ]
};
