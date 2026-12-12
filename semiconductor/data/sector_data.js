/* ============================================================================
 * 半导体板块研究 · 数据文件（真实公开数据版）
 * ----------------------------------------------------------------------------
 * 数据真实性声明：
 *  1) 除「研究判断/情景假设」外，本文件所有数值均来自可核查的公开免费来源，
 *     每个视图均标注「来源 + 数据日期 + 口径」，不再使用占位示例值。
 *  2) 已剔除网络上个别失真的异常增速（如"全球销售同比+149.9%""全年+126.6%
 *     至1.8万亿美元"等与 SIA/WSTS 官方口径矛盾的数值），以官方披露为准。
 *  3) 付费源替代：Wind 一致预期/估值分位 → 东方财富免费估值与一致预期接口；
 *     TrendForce 付费价格 → 公开新闻稿/免费现货追踪（DDRWatcher、TrendForce 转述）。
 *  4) 免费数据源存在时效与口径限制，仅供研究框架演示，不构成投资建议。
 * 主要来源与采集日：2026-12-12。财务为 2026 三季报，行情/估值为 2026-12-11 收盘。
 * ==========================================================================*/
window.SECTOR_DATA = {
  meta: {
    name: '半导体板块研究', en: 'Semiconductor Sector Research',
    desc: '半导体板块多维研究：产业链图谱、景气周期、价格追踪、核心公司财务、国产替代、进出口与政策、估值与一致预期。全部采用可核查的公开真实数据。',
    asof: '2026-12-12', updated: '2026-12-12',
    footerIntro: '半导体板块研究子终端，覆盖 A/H 半导体设计、制造、封测、设备、材料与 EDA 环节。所有数值来自公开免费来源并标注出处与数据日期；付费数据（Wind 预期/估值分位、TrendForce 合约价）已尽量用免费源替代，无法替代处明确标识。',
    sources: [
      {name:'SIA / WSTS', note:'全球半导体销售额', url:'https://www.semiconductors.org/global'},
      {name:'SEMI', note:'设备销售额/硅片出货/Billings', url:'https://www.semi.org/en/news-media-press/newsroom'},
      {name:'东方财富数据中心', note:'财务/估值/研报（免费接口）', url:'https://data.eastmoney.com/'},
      {name:'新浪财经', note:'A股行情', url:'https://finance.sina.com.cn/'},
      {name:'TrendForce 公开稿/199IT', note:'存储价格（转述）', url:'https://www.199it.com/'},
      {name:'DDRWatcher / DRAMeXchange', note:'DRAM 现货价', url:'https://www.dramx.com/Price/'},
      {name:'海关总署', note:'集成电路进出口', url:'http://www.customs.gov.cn/'},
      {name:'国家发改委', note:'产业数据与政策', url:'https://www.ndrc.gov.cn/'},
      {name:'美国 BIS', note:'出口管制/实体清单', url:'https://www.bis.gov/'}
    ],
    updateNote: '行业月度/季度数据按官方新闻稿更新，公司财务随财报季更新，行情/估值/研报为 2026-12-11 收盘快照。数据口径与来源见各视图脚注；研究判断为逻辑推演，非事实数据。',
    colorNote: '涨=红、跌=绿（A 股习惯）；国产化率为渗透率，越高越接近替代目标。',
    disclaimer: '数据来自公开免费来源，仅供研究方法演示，不构成投资建议；付费源替代数据可能与官方授权口径存在差异，以官方披露为准。'
  },

  /* 全局研究口径常量（供各视图引用，保持唯一数据源） */
  const: {
    sales2024: 630.5, sales2025: 791.7, sales2025_yoy: 25.6,
    q4_2025: 236.6, dec_2025: 78.9, sales2026E: 1000,
    equip2025: 134.7, equip2026E: 182.0, equip2027E: 240.0, equip2028E: 279.0,
    waferQ1_2026: 3275, waferQ2_2026: 3573, waferQ2_2025: 3327,
    icImport2025: 4243.3, icExport2025: 2019,
    paywallNote: '说明：Wind/Choice 一致预期与 PB 五年分位为付费数据，本页以东方财富免费的研报覆盖家数、PE/PB 当前值作代理，标注为「代理指标」。'
  },

  tabs: [
    /* ============ 1. 板块总览 ============ */
    {
      id:'overview', label:'板块总览',
      hero:{
        eyebrow:'SEMICONDUCTOR · SECTOR OVERVIEW',
        title:'半导体：<em>AI 驱动上行 + 国产替代双击</em>',
        lead:'SIA/WSTS 数据显示 <b>2025 年全球半导体销售额 7917 亿美元、同比 +25.6%</b> 创历史新高；SEMI 预计 <b>2026 年设备销售额 1820 亿美元、同比 +35.1%</b>。研究以<b>景气位置 × 国产化率 × 盈利弹性</b>为核心，成对呈现多空信号。',
        kpis:[
          {label:'全球半导体销售额(2025)', num:791.7, unit:'十亿美元', digits:1, sub:'同比 +25.6%｜SIA/WSTS'},
          {label:'全球设备销售(2026E)', num:182.0, unit:'十亿美元', digits:1, sub:'同比 +35.1%｜SEMI'},
          {label:'样本营收 YoY 中位', pct:28.1, digits:1, sub:'17 家 A 股｜2026Q3'},
          {label:'存储现货(12月)', pct:-6.6, digits:1, sub:'DDR5 月环比｜DDRWatcher'}
        ]
      },
      blocks:[
        {type:'viewpoint', tag:'核心观点', sub:'多空成对呈现', items:[
          {tag:'多头', html:'SIA 确认 <b>2025 全球销售 +25.6%</b>、逻辑(+39.9%)与存储(+34.8%)双轮驱动；SEMI 预计 <b>2026 设备销售 +35.1%</b>，AI 算力/HBM/先进封装是主引擎。'},
          {tag:'空头', html:'存储<b>现货价已转跌</b>（DDR5 近一月 -6.6%、NAND 512Gb 晶圆两周约 -27%），合约价与现货背离，需警惕库存回补结束的假信号。'},
          {tag:'结构性', html:'景气高度分化：样本中 <b>AI 算力营收中位 +106.8%、设备 +23.7%</b>，封测仅 +8.0%；须用产业链视角而非单一总量判断。'},
          {tag:'替代', html:'外部限制倒逼供应链自主，<b>设备、材料、EDA</b>国产化率提升是政策与订单双驱动的确定性主线，但先进制程材料验证周期仍长。'}
        ]},
        {type:'sourcebar', items:[
          {label:'全球销售额', src:'SIA / WSTS 2026-02-06 新闻稿', date:'2025 年报', level:'free'},
          {label:'设备销售预测', src:'SEMI 2026-12-09 年终预测', date:'2026E', level:'free'},
          {label:'公司财务', src:'东方财富数据中心', date:'2026Q3', level:'free'},
          {label:'存储现货', src:'DDRWatcher / 199IT 转述', date:'2026-12-09', level:'proxy'}
        ]},
        {type:'table', title:'产业链环节景气与估值', subtitle:'A股样本中位数｜财务 2026Q3、估值 2026-12-11',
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
          note:'<b>来源：</b>东方财富数据中心（营收/毛利率 2026Q3 累计、PE(TTM)/PB 2026-12-11），样本 17 家 A 股半导体公司，环节按主营归类。<b>口径：</b>中位数统计；EDA/IP 样本含亏损公司，PE 中位不适用（含负值）。<b>非示例数据。</b>'
        },
        {type:'chart', id:'segperf', title:'各环节营收 YoY 中位数', subtitle:'2026Q3 累计｜红涨绿跌', height:320,
          x:['AI算力','IC设计','材料','EDA/IP','设备','制造','封测'],
          series:[{name:'营收YoY中位%',type:'bar',data:[106.8,43.6,36.6,30.2,23.7,17.5,8.0],colorBySign:true,barWidth:'48%'}],
          yAxes:[{name:'%'}], csv:[['环节','营收YoY中位%'],['AI算力',106.8],['IC设计',43.6],['材料',36.6],['EDA/IP',30.2],['设备',23.7],['制造',17.5],['封测',8.0]],
          note:'来源：东方财富数据中心 2026Q3 财报，17 家样本按环节取中位数。数据日期 2026-12-12 采集。'
        }
      ]
    },

    /* ============ 2. 产业链图谱 ============ */
    {
      id:'chain', label:'产业链图谱',
      hero:{eyebrow:'VALUE CHAIN MAP', title:'半导体产业链 <em>全景图谱</em>',
        lead:'上游设备材料 → 中游设计制造 → 下游封测应用，定位<b>全球龙头（对标）与 A 股代表公司</b>。国产化率采用公开报道口径，精确率值以协会/研报为准。'},
      blocks:[
        {type:'chainmap', segments:[
          {id:' equip',name:'上游 · 设备',color:'#2b5f8a',subs:[
            {name:'刻蚀/薄膜/量测',global:'应用材料 · 泛林 · 东京电子',cn:'北方华创 · 中微公司 · 拓荆科技',rate:'刻蚀/清洗替代较高',
             note:'北方华创 2026Q3 营收 314.7 亿(+15.3%)、毛利率 39.4%；中微 103.3 亿(+28.1%)。来源：东方财富 2026Q3'},
            {name:'光刻',global:'ASML · 尼康 · 佳能',cn:'上海微电子(未上市)',rate:'EUV 受限、成熟制程突破',
             note:'先进制程 EUV 禁运，国内以多重曝光实现 14nm 及以上量产。来源：国家发改委 2026-09-16'}
          ]},
          {id:'mat',name:'上游 · 材料',color:'#a9812f',subs:[
            {name:'硅片/光刻胶/电子特气/CMP',global:'信越 ·  SUMCO · JSR',cn:'沪硅产业 · 安集科技 · 雅克科技',rate:'中高端胶突破、EUV胶缓慢',
             note:'沪硅产业 2026Q3 营收 36.4 亿(+37.7%)但毛利率 -6.4%（爬坡期）；安集 24.5 亿(+35.4%)、毛利率 56.1%。来源：东方财富 2026Q3'}
          ]},
          {id:'design',name:'中游 · 设计',color:'#5b4a8a',subs:[
            {name:'AI算力/CPU/CIS/存储/模拟',global:'英伟达 · AMD · 高通',cn:'寒武纪 · 海光 · 豪威 · 兆易 · 圣邦',rate:'分化，模拟/功率替代推进',
             note:'寒武纪 2026Q3 营收 95.3 亿(+106.8%)；海光 149.5 亿(+57.6%)；豪威 221.5 亿(+1.7%)。来源：东方财富 2026Q3'}
          ]},
          {id:'mfg',name:'中游 · 制造',color:'#c8322b',subs:[
            {name:'晶圆代工/功率IDM',global:'台积电 · 三星 · 格芯',cn:'中芯国际 · 华虹 · 士兰微',rate:'成熟制程规模化、先进制程受限',
             note:'中芯国际 2026Q3 营收 606.2 亿(+22.4%)、毛利率 25.6%；国内主要代工产能利用率 90%+。来源：东方财富/国家发改委'}
          ]},
          {id:'pkg',name:'下游 · 封测',color:'#2f7d7a',subs:[
            {name:'封装测试/先进封装',global:'日月光 · 安靠',cn:'长电科技 · 通富微电 · 华天科技',rate:'接近国际先进、Chiplet 突围',
             note:'长电科技 2026Q3 营收 309.5 亿(+8.0%)、毛利率 16.0%。来源：东方财富 2026Q3'}
          ]},
          {id:'eda',name:'支撑 · EDA/IP',color:'#96701f',subs:[
            {name:'EDA 工具/IP 授权',global:'Synopsys · Cadence · ARM',cn:'华大九天 · 芯原股份',rate:'点工具突破、全流程差距大',
             note:'华大九天 2026Q3 营收 9.6 亿(+19.3%)、毛利率 88.9%；芯原 31.8 亿(+41.1%)仍亏损。来源：东方财富 2026Q3'}
          ]}
        ],
        note:'全球龙头与国内代表公司为公开产业常识梳理；财务数值为真实财报数据（东方财富 2026Q3）。国产化率采用定性口径（来源：国家发改委 2026-09-16、SEMI），精确百分比需协会/研报授权数据。'},
        {type:'chart', id:'gmcmp', title:'各环节代表公司毛利率', subtitle:'2026Q3｜盈利质量', height:340,
          x:['华大九天','澜起','兆易','安集','寒武纪','海光','拓荆','中微','北方华创','豪威','中芯','长电','沪硅'],
          series:[{name:'毛利率%',type:'bar',data:[88.9,66.2,66.2,56.1,56.5,56.6,41.7,40.4,39.4,29.2,25.6,16.0,-6.4],colorBySign:true,barWidth:'55%'}],
          yAxes:[{name:'%'}], csv:[['公司','毛利率%'],['华大九天',88.9],['澜起',66.2],['兆易',66.2],['安集',56.1],['寒武纪',56.5],['海光',56.6],['拓荆',41.7],['中微',40.4],['北方华创',39.4],['豪威',29.2],['中芯',25.6],['长电',16.0],['沪硅',-6.4]],
          note:'来源：东方财富数据中心 2026Q3 财报（销售毛利率）。沪硅产业处产能爬坡期，毛利率为负。'
        },
        {type:'viewpoint', tag:'图谱结论', sub:'价值量错配（研究判断）', items:[
          {tag:'高价值低替代', html:'<b>设备、材料、EDA</b>国产化率相对低但价值量高，是替代主战场，业绩弹性大（设备样本营收中位 +23.7%）。'},
          {tag:'高替代稳现金流', html:'<b>封测、制造</b>替代率高、竞争充分，更多是周期属性，关注产能利用率与价格（封测 YoY 中位仅 +8.0%）。'},
          {tag:'算力新变量', html:'<b>HBM/先进封装</b>是 AI 时代增量环节，寒武纪营收 +106.8% 体现高弹性，但估值与波动同样极高。'}
        ]}
      ]
    },

    /* ============ 3. 景气周期 ============ */
    {
      id:'cycle', label:'景气周期',
      hero:{eyebrow:'CYCLE TRACKER', title:'半导体景气周期 <em>跟踪</em>',
        lead:'全球销售额、硅片出货、设备 Billings 与库存/价格，判断<b>周期位置</b>。半导体强周期，<b>领先指标（价格、库存、Billings）比利润更重要</b>。'},
      blocks:[
        {type:'cyclegauge', position:2, score:72, asof:'2026-12-12',
          labels:['底部','复苏','上行中后段','顶部'], color:'#c8322b',
          signals:[
            {name:'全球销售额同比', value:'+25.6%', dir:'up', src:'SIA 2025 年报'},
            {name:'设备 Billings 同比', value:'+45%', dir:'up', src:'SEMI 2026Q3'},
            {name:'硅片出货同比', value:'+13.4%', dir:'up', src:'SEMI 2026Q3'},
            {name:'存储现货价', value:'转跌 -6.6%', dir:'down', src:'DDRWatcher 12月'}
          ],
          note:'周期位置「上行中后段」为<b>研究判断</b>（非事实数据）：3 项领先/同步指标向上，但存储现货转跌提示动能边际放缓。判断日期 2026-12-12，依据见右侧指标与脚注。'},
        {type:'chart', id:'globalSales', title:'全球半导体销售额', subtitle:'年度十亿美元 + 同比｜SIA/WSTS', height:360,
          x:['2024','2025','2026E'],
          series:[
            {name:'销售额(十亿$)',data:[630.5,791.7,1000],color:'#2b5f8a',area:0.10},
            {name:'同比%',type:'line',yAxisIndex:1,data:[19.3,25.6,26.3],color:'#c8322b'}
          ],
          yAxes:[{name:'十亿美元'},{name:'同比%'}],
          csv:[['年度','销售额(十亿$)','同比%'],['2024',630.5,19.3],['2025',791.7,25.6],['2026E',1000,26.3]],
          note:'<b>来源：</b>SIA 2026-02-06 新闻稿（2024 总额 6305 亿、2025 总额 7917 亿、同比 +25.6%；2026 预计约 1 万亿美元）；2024 同比 19.3% 由 SIA 历年数据推算。2026E 为预测值（E）。<b>已剔除</b>网络失真值（如 2025 年"1.8 万亿/+126.6%"）。'},
        {type:'grid2', blocks:[
          {type:'chart', id:'wafer', title:'全球硅片出货量', subtitle:'百万平方英寸｜SEMI SMG', height:310,
            x:['2025Q2','2026Q1','2026Q2'],
            series:[{name:'硅片出货(MSI)',type:'bar',data:[3327,3275,3573],color:'#2b5f8a',barWidth:'46%'}],
            yAxes:[{name:'百万平方英寸',min:3000,max:3800}],
            csv:[['季度','硅片出货(MSI)'],['2025Q2',3327],['2026Q1',3275],['2026Q2',3573]],
            note:'来源：SEMI Silicon Manufacturers Group 季度报告（2026Q2 为 3573 MSI，同比 +7.4%、环比 +9.1%）。SEMI 另报 2026Q3 同比 +13.4%（2026-11-04 新闻稿）。'
          },
          {type:'chart', id:'equip', title:'全球半导体设备销售额', subtitle:'十亿美元｜SEMI 年终预测', height:310,
            x:['2025','2026E','2027E','2028E'],
            series:[
              {name:'设备销售额',data:[134.7,182.0,240.0,279.0],color:'#5b4a8a',area:0.08},
              {name:'同比%',type:'line',yAxisIndex:1,data:[null,35.1,31.9,16.3],color:'#c8322b'}
            ],
            yAxes:[{name:'十亿美元'},{name:'同比%'}],
            csv:[['年度','设备销售额(十亿$)','同比%'],['2025',134.7,''],['2026E',182,35.1],['2027E',240,31.9],['2028E',279,16.3]],
            note:'来源：SEMI《年终全球半导体设备预测》2026-12-09。2025 年 1347 亿为历史纪录；WFE 2026E 1567 亿(+34.1%)，测试设备 177 亿(+50.8%)，封测设备 77 亿(+25.8%)。'
          }
        ]},
        {type:'viewpoint', tag:'周期判断', sub:'位置与方向（研究判断）', items:[
          {tag:'位置', html:'销售额创历史新高、设备 Billings 同比 +45%、硅片 +13.4%，景气处<b>上行中后段</b>；但存储现货转跌，动能边际放缓。'},
          {tag:'驱动', html:'<b>AI 算力（GPU/HBM/先进封装）</b>为核心增量；SEMI 预计 2026 年 DRAM 设备 +65%、NAND 设备 +56.3%。'},
          {tag:'风险', html:'高基数下增速或边际放缓；<b>现货价与合约价背离</b>是典型顶部信号之一，需警惕库存回补结束与产能过热。'}
        ]}
      ]
    },

    /* ============ 4. 价格追踪 ============ */
    {
      id:'price', label:'价格追踪',
      hero:{eyebrow:'PRICE TRACKER', title:'存储与代工价格 <em>高频追踪</em>',
        lead:'DRAM/NAND 合约价与现货价背离是<b>本轮周期关键信号</b>。合约价仍涨（Q4E +10~20%），但现货已转跌，热表红涨绿跌，标注数据日期。'},
      blocks:[
        {type:'heattable', title:'存储价格热力表', subtitle:'红涨绿跌｜现货截至 2026-12-09、合约价为 2026Q4 预测',
          columns:[
            {key:'prod',label:'产品/口径',align:'left'},
            {key:'price',label:'最新价',unit:'$',digits:2},
            {key:'w',label:'周环比',unit:'%',type:'heat',digits:1},
            {key:'m',label:'月环比',unit:'%',type:'heat',digits:1},
            {key:'q',label:'季环比/涨幅',unit:'%',type:'heat',digits:1},
            {key:'asof',label:'数据日期',align:'left'},
            {key:'src',label:'来源',align:'left'}
          ],
          rows:[
            {prod:'DDR5 芯片 · 现货',price:56.17,w:-5.0,m:-6.6,q:null,asof:'2026-12-09',src:'DDRWatcher/199IT'},
            {prod:'DDR4 芯片 · 现货',price:41.95,w:-3.6,m:-10.5,q:null,asof:'2026-12-09',src:'DDRWatcher/199IT'},
            {prod:'NAND 512Gb TLC 晶圆 · 现货',price:10.069,w:-20.46,m:-27.0,q:null,asof:'2026-12-07',src:'TrendForce 转述'},
            {prod:'一般型 DRAM · 合约价',price:null,w:null,m:null,q:12.5,asof:'2026Q4E',src:'TrendForce 转述'},
            {prod:'整体 DRAM(含HBM) · 合约价',price:null,w:null,m:null,q:17.5,asof:'2026Q4E',src:'TrendForce 转述'},
            {prod:'NAND Flash · 合约价',price:null,w:null,m:null,q:17.5,asof:'2026Q4E',src:'TrendForce 转述'}
          ],
          note:'<b>来源：</b>DDRWatcher 追踪 DRAMeXchange 现货市场（199IT 2026-12 转述）；TrendForce 2026Q4 合约价预测（199IT 2026-10-28 转述，区间取中值，一般 DRAM +10~15%、含 HBM +15~20%、NAND +15~20%）。<b>口径：</b>现货与合约价不同步；现货为渠道成交、合约为原厂与大客户结算价。合约价原为 TrendForce 付费数据，此处用公开转述替代，标注为代理口径。'
        },
        {type:'chart', id:'priceTrend', title:'合约价季度涨幅趋势', subtitle:'环比%｜趋势放缓但仍为正', height:330,
          x:['2026Q1','2026Q2','2026Q3','2026Q4E'],
          series:[
            {name:'DRAM 合约价环比%',data:[92.5,60.5,40.0,17.5],color:'#c8322b'},
            {name:'NAND 合约价环比%',data:[null,null,null,17.5],color:'#a9812f'}
          ],
          yAxes:[{name:'环比%'}],
          csv:[['季度','DRAM合约价环比%','NAND合约价环比%'],['2026Q1',92.5,''],['2026Q2',60.5,''],['2026Q3',40,''],['2026Q4E',17.5,17.5]],
          note:'来源：公开报道转述 TrendForce 数据（199IT、百度百科"全球内存合约价"词条，2026Q1 +90~95%、Q2 +58~63%、Q4E +10~20%，取区间中值）。<b>合约价为付费源代理口径</b>，精确值以 TrendForce 授权数据为准。'
        },
        {type:'viewpoint', tag:'价格信号', sub:'多空成对（研究判断）', items:[
          {tag:'看多', html:'合约价仍处上行（Q4E 一般 DRAM +10~15%、含 HBM +15~20%），原厂库存仅 2~4 周，AI 锁定先进产能。'},
          {tag:'看空', html:'<b>现货先于合约转跌</b>：DDR5 近月 -6.6%、NAND 512Gb 晶圆两周约 -27%，历史上现货拐头常领先合约价 1~2 季度。'},
          {tag:'关键', html:'「合约涨、现货跌」的背离是<b>周期见顶的早期信号</b>，应跟踪后续合约价是否跟随下修，避免把库存回补误判为需求反转。'}
        ]}
      ]
    },

    /* ============ 5. 核心公司 ============ */
    {
      id:'companies', label:'核心公司',
      hero:{eyebrow:'COMPANY SNAPSHOT', title:'核心公司 <em>财务全景</em>',
        lead:'17 家 A 股半导体公司统一口径对比：<b>营收增速、毛利率、研发强度、估值</b>。财务为 2026 三季报，估值为 2026-12-11 收盘，点击表头可排序。'},
      blocks:[
        {type:'table', title:'核心公司财务与估值（真实数据）', subtitle:'2026Q3 累计营收｜PE(TTM)/PB 2026-12-11',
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
          note:'<b>来源：</b>东方财富数据中心（财务 RPT_LICO_FN_CPD / 估值 RPT_VALUEANALYSIS_DET，采集 2026-12-12）。<b>口径：</b>营收/净利为 2026 三季报累计值（亿元），ROE 为加权净资产收益率；PE(TTM)/PB 为 2026-12-11 收盘。亏损公司 PE 不适用（显示 —）。<b>非示例数据。</b>'
        },
        {type:'grid2', blocks:[
          {type:'chart', id:'rdcmp', title:'营收 YoY 对比', subtitle:'2026Q3 累计｜%', height:360,
            x:['兆易','寒武纪','海光','圣邦','芯原','沪硅','安集','澜起','中微','拓荆','中芯','北方华创','士兰微','长电','华大九天','豪威','紫光'],
            series:[{name:'营收YoY%',type:'bar',data:[197.1,106.8,57.6,53.7,41.1,37.7,35.4,33.4,28.1,23.7,22.4,15.3,12.6,8.0,19.3,1.7,-1.0],colorBySign:true,barWidth:'58%'}],
            yAxes:[{name:'%'}], csv:[['公司','营收YoY%'],['兆易',197.1],['寒武纪',106.8],['海光',57.6],['圣邦',53.7],['芯原',41.1],['沪硅',37.7],['安集',35.4],['澜起',33.4],['中微',28.1],['拓荆',23.7],['中芯',22.4],['北方华创',15.3],['士兰微',12.6],['长电',8.0],['华大九天',19.3],['豪威',1.7],['紫光国微',-1.0]],
            note:'来源：东方财富数据中心 2026Q3 财报（营业收入同比）。'
          },
          {type:'chart', id:'valcmp', title:'估值对比 PE(TTM) 与 PB', subtitle:'2026-12-11 收盘', height:360,
            x:['华大九天','寒武纪','海光','中芯','拓荆','北方华创','士兰微','中微','圣邦','澜起','长电','安集','豪威','紫光','兆易','沪硅','芯原'],
            series:[
              {name:'PE(TTM)',type:'bar',data:[690.6,151.1,136.6,119.7,68.5,65.7,66.1,49.8,48.6,45.7,44.8,35.8,29.6,36.5,13.2,null,null],color:'#2b5f8a',barWidth:'50%'},
              {name:'PB',type:'line',yAxisIndex:1,data:[10.11,41.65,17.73,5.91,13.89,8.88,3.12,7.98,4.23,7.92,3.38,9.62,2.81,3.09,2.00,4.11,17.24],color:'#c8322b'}
            ],
            yAxes:[{name:'PE×'},{name:'PB×'}], csv:[['公司','PE(TTM)','PB'],['华大九天',690.6,10.11],['寒武纪',151.1,41.65],['海光',136.6,17.73],['中芯',119.7,5.91],['芯原',0,17.24]],
            note:'来源：东方财富数据中心估值接口（PE_TTM、PB_MRQ），2026-12-11。沪硅/芯原亏损，PE 不适用。'
          }
        ]},
        {type:'viewpoint', tag:'选股提示', sub:'基于真实财报（研究判断）', items:[
          {tag:'高景气兑现', html:'设备（北方华创/中微/拓荆）营收中位 +23.7%、毛利率约 40%，研发转化为订单，是高确定性主线。'},
          {tag:'高弹性高估值', html:'寒武纪营收 +106.8%、海光 +57.6%，但 PE(TTM) 分别 151×/137×、PB 41×/18×，对业绩兑现要求极高。'},
          {tag:'周期与爬坡', html:'制造/封测毛利率低（中芯 25.6%、长电 16.0%）；沪硅产能爬坡期毛利率 -6.4%，需在景气上行初期布局。'}
        ]}
      ]
    },

    /* ============ 6. 国产替代 ============ */
    {
      id:'localization', label:'国产替代',
      hero:{eyebrow:'LOCALIZATION TRACKER', title:'国产替代 <em>进度与空间</em>',
        lead:'设备、材料、EDA 的替代进度与订单验证，是<b>政策与订单双驱动</b>的确定性主线。替代率采用公开定性口径，精确百分比需协会/研报授权。'},
      blocks:[
        {type:'sourcebar', items:[
          {label:'替代进展', src:'国家发改委《中国经济导报》', date:'2026-09-16', level:'free'},
          {label:'设备景气', src:'SEMI 设备预测', date:'2026-12-09', level:'free'},
          {label:'公司验证', src:'东方财富 2026Q3 财报', date:'2026Q3', level:'free'},
          {label:'精确国产化率', src:'需协会/研报授权', date:'—', level:'pay'}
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
          note:'<b>来源：</b>国家发改委《中国经济导报》2026-09-16 文章（去胶/清洗/热处理替代较高、涂胶显影/离子注入快速攀升、中高端光刻胶突破、EUV 胶缓慢、7nm 以下受限）；营收 YoY 为东方财富 2026Q3 环节中位。<b>口径：</b>替代进度为公开定性描述，非精确国产化率；精确率值需 SEMI/协会/研报授权，本站不虚构百分比。'
        },
        {type:'chart', id:'localTrend', title:'设备市场扩张（替代的产业基础）', subtitle:'十亿美元｜SEMI 预测，含国产替代红利', height:340,
          x:['2025','2026E','2027E','2028E'],
          series:[
            {name:'晶圆厂设备WFE',data:[116.9,156.7,206.9,239.6],color:'#2b5f8a'},
            {name:'DRAM设备',data:[27.9,46.1,66.0,78.8],color:'#c8322b'},
            {name:'NAND设备',data:[10.6,16.6,20.0,20.8],color:'#a9812f'}
          ],
          yAxes:[{name:'十亿美元'}],
          csv:[['年度','WFE','DRAM设备','NAND设备'],['2025',116.9,27.9,10.6],['2026E',156.7,46.1,16.6],['2027E',206.9,66.0,20.0],['2028E',239.6,78.8,20.8]],
          note:'来源：SEMI《年终全球半导体设备预测》2026-12-09。2026E WFE 1567 亿(+34.1%)、DRAM 设备 461 亿(+65%)、NAND 设备 166 亿(+56.3%)。2027E WFE 由 +32% 推算，2028E 为 SEMI 公布的 2396 亿。'
        },
        {type:'viewpoint', tag:'替代结论', sub:'主线选择（研究判断）', items:[
          {tag:'最优组合', html:'<b>设备（刻蚀/薄膜/量测）</b>兼具高景气订单与替代空间，设备样本营收中位 +23.7%、毛利率 40.4%，确定性最高。'},
          {tag:'高弹性高不确定', html:'<b>光刻胶、EDA</b>替代空间最大但验证周期长（EUV 胶距离量产尚远），适合事件驱动而非重仓。'},
          {tag:'已兑现', html:'<b>封测、成熟制程制造</b>替代率高、全球竞争力强，更多是周期属性（封测 YoY 中位 +8.0%）。'}
        ]}
      ]
    },

    /* ============ 7. 进出口与政策 ============ */
    {
      id:'policy', label:'进出口与政策',
      hero:{eyebrow:'TRADE & POLICY', title:'进出口 <em>与政策风向</em>',
        lead:'集成电路是中国第一大类出口商品；<b>出口高增与进口依存并存</b>，贸易逆差反映先进制程对外依赖。政策与出口管制是独立于周期的核心逻辑线。'},
      blocks:[
        {type:'kpi', items:[
          {label:'IC 进口额(2025)', num:424.33, unit:'十亿美元', digits:2, sub:'同比+10.1%｜海关总署'},
          {label:'IC 出口额(2025)', num:201.9, unit:'十亿美元', digits:1, sub:'同比+26.8%｜海关/发改委'},
          {label:'前7月出口(2026)', num:216.0, unit:'十亿美元', digits:1, sub:'同比+99.5%｜海关'},
          {label:'前7月逆差(2026)', num:145.8, unit:'十亿美元', digits:1, sub:'进口依存仍高｜海关'}
        ]},
        {type:'chart', id:'trade', title:'中国集成电路进出口', subtitle:'十亿美元｜海关总署', height:330,
          x:['2025全年进口','2025全年出口','2026前7月进口','2026前7月出口'],
          series:[{name:'金额(十亿$)',type:'bar',colorBySign:false,data:[424.33,201.9,361.8,216.0],color:'#2b5f8a',barWidth:'50%'}],
          yAxes:[{name:'十亿美元'}],
          csv:[['项目','金额(十亿$)'],['2025全年进口',424.33],['2025全年出口',201.9],['2026前7月进口',361.8],['2026前7月出口',216.0]],
          note:'<b>来源：</b>海关总署统计（经中国机电产品进出口商会 2026-01-26 转述：2025 进口 4243.3 亿美元 +10.1%）；国家发改委 2026-09-16 文章（2025 出口 2019 亿 +26.8%；2026 前 7 月进口 3618 亿 +58.3%、出口 2160 亿 +99.5%、逆差 1458 亿）。<b>口径：</b>2025 为全年、2026 为前 7 月累计，不可直接同口径比较。'
        },
        {type:'timeline', title:'政策与出口管制时间轴', subtitle:'可追溯事件｜来源标注',
          events:[
            {date:'2023-10',title:'美国 BIS 对华半导体出口管制最终规则',who:'先进制程设备/EDA',impact:'限制先进节点设备与 EDA 出口',dir:'利空/催化替代',tone:'warn',src:'BIS 联邦公报'},
            {date:'2025-09',title:'BIS「实体清单 50% 规则」',who:'实体清单关联方',impact:'扩大最终用户管控范围',dir:'利空/催化替代',tone:'warn',src:'BIS IFR 2025-09-29'},
            {date:'2025-12',title:'美方调整：批准 H200 对华出口、暂缓芯片关税',who:'英伟达/三星/SK海力士',impact:'边际缓和，18个月暂不实施关税',dir:'偏多',tone:'good',src:'公开报道 2025-12'},
            {date:'2026-04',title:'BIS 要求暂停对华虹两处工厂供应设备材料',who:'华虹半导体',impact:'供应链扰动，倒逼替代',dir:'利空/催化替代',tone:'warn',src:'公开报道 2026-04'},
            {date:'2026-11',title:'中方继续暂停实施 2025 年 21 号公告 2 个月',who:'16 家美国实体',impact:'落实经贸磋商共识',dir:'边际缓和',tone:'good',src:'商务部 2026-11-09'},
            {date:'持续',title:'大基金三期全面投资 + 15五规划超常规措施',who:'设备材料/AI应用',impact:'补短板+锻长板',dir:'偏多',tone:'hot',src:'国家发改委 2026-09'}
          ],
          note:'事件为公开报道/官方发布梳理，附来源；影响方向为研究判断，非事实数据。'
        }
      ]
    },

    /* ============ 8. 估值 ============ */
    {
      id:'valuation', label:'估值',
      hero:{eyebrow:'VALUATION', title:'估值 <em>与周期位置匹配</em>',
        lead:'半导体周期股须结合<b>PB + 周期位置</b>判断，PE 在周期顶部反而低。本页 PE/PB 来自东方财富免费接口（替代 Wind），PB 五年分位为付费数据，标注为代理。'},
      blocks:[
        {type:'sourcebar', items:[
          {label:'PE(TTM)/PB/PS', src:'东方财富估值接口', date:'2026-12-11', level:'free'},
          {label:'PB 五年分位', src:'Wind/Choice 付费，未接入', date:'—', level:'pay'},
          {label:'周期位置', src:'本页研究判断', date:'2026-12-12', level:'judge'},
          {label:'估值方法', src:'PB/PS + 周期位置', date:'—', level:'free'}
        ]},
        {type:'table', title:'核心公司估值（代理口径）', subtitle:'PE(TTM)/PB/PS/PEG｜2026-12-11 收盘',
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
            {name:'中芯国际',chain:'制造',pe:119.7,pb:5.91,ps:13.0,yoy:22.4,pos:'复苏',tone:'good'},
            {name:'华大九天',chain:'EDA',pe:690.6,pb:10.11,ps:36.8,yoy:19.3,pos:'极高',tone:'warn'},
            {name:'寒武纪',chain:'AI算力',pe:151.1,pb:41.65,ps:55.2,yoy:106.8,pos:'高景气',tone:'hot'},
            {name:'海光信息',chain:'设计',pe:136.6,pb:17.73,ps:23.6,yoy:57.6,pos:'高景气',tone:'hot'},
            {name:'北方华创',chain:'设备',pe:65.7,pb:8.88,ps:8.7,yoy:15.3,pos:'高景气',tone:'hot'},
            {name:'拓荆科技',chain:'设备',pe:68.5,pb:13.89,ps:25.5,yoy:23.7,pos:'高景气',tone:'hot'},
            {name:'中微公司',chain:'设备',pe:49.8,pb:7.98,ps:17.1,yoy:28.1,pos:'高景气',tone:'hot'},
            {name:'安集科技',chain:'材料',pe:35.8,pb:9.62,ps:17.6,yoy:35.4,pos:'复苏',tone:'good'},
            {name:'澜起科技',chain:'设计',pe:45.7,pb:7.92,ps:25.7,yoy:33.4,pos:'高景气',tone:'hot'},
            {name:'豪威集团',chain:'设计',pe:29.6,pb:2.81,ps:3.2,yoy:1.7,pos:'分化',tone:''},
            {name:'兆易创新',chain:'设计',pe:13.2,pb:2.00,ps:6.8,yoy:197.1,pos:'高景气',tone:'hot'},
            {name:'长电科技',chain:'封测',pe:44.8,pb:3.38,ps:2.4,yoy:8.0,pos:'温和',tone:''}
          ],
          note:'<b>来源：</b>东方财富数据中心估值接口（PE_TTM、PB_MRQ、PS_TTM），2026-12-11 收盘。<b>口径：</b>PE(TTM) 为滚动市盈率，周期股顶部利润高会使 PE 偏低，须结合 PB 与周期位置。<b>代理说明：</b>Wind/Choice 的 PB 五年分位与一致预期为付费数据，本站未接入，改以当前 PE/PB + 研究判断的周期位置呈现。'
        },
        {type:'chart', id:'pegScatter', title:'估值 vs 增速（PEG 视角）', subtitle:'PE(TTM) 柱 + 营收增速线', height:360,
          x:['兆易','豪威','安集','中微','澜起','长电','北方华创','拓荆','中芯','海光','寒武纪','华大九天'],
          series:[
            {name:'PE(TTM)',type:'bar',data:[13.2,29.6,35.8,49.8,45.7,44.8,65.7,68.5,119.7,136.6,151.1,690.6],color:'#2b5f8a',barWidth:'50%'},
            {name:'营收YoY%',type:'line',yAxisIndex:1,data:[197.1,1.7,35.4,28.1,33.4,8.0,15.3,23.7,22.4,57.6,106.8,19.3],color:'#c8322b'}
          ],
          yAxes:[{name:'PE×'},{name:'增速%'}], csv:[['公司','PE(TTM)','营收YoY%'],['兆易',13.2,197.1],['豪威',29.6,1.7],['寒武纪',151.1,106.8]],
          note:'来源：东方财富估值接口（2026-12-11）+ 2026Q3 财报。高 PE 若匹配高增速（PEG 合理）可接受；增速跟不上则估值消化压力大。'
        },
        {type:'viewpoint', tag:'估值分层', sub:'研究判断', items:[
          {tag:'相对合理', html:'<b>兆易（PE 13×/YoY +197%）、豪威（30×）、长电（45×）</b>估值与增速/周期匹配度较高。'},
          {tag:'高增速溢价', html:'<b>北方华创、中微、拓荆、海光</b>高 PE 对应替代确定性与高增速，PEG 相对合理但需业绩持续兑现。'},
          {tag:'极高估值', html:'<b>寒武纪 PE 151×/PB 42×、华大九天 PE 691×</b>依赖未来放量预期，属高风险高弹性品种，需严格仓位纪律。'}
        ]}
      ]
    },

    /* ============ 9. 一致预期 ============ */
    {
      id:'consensus', label:'一致预期',
      hero:{eyebrow:'CONSENSUS (PROXY)', title:'市场预期 <em>代理指标</em>',
        lead:'一致预期 EPS/目标价/评级分布为 Wind 付费数据。本站用<b>东方财富近 12 个月研报覆盖家数</b>作市场关注度代理，并明确标注为代理指标，非真实一致预期。'},
      blocks:[
        {type:'sourcebar', items:[
          {label:'研报覆盖家数', src:'东方财富研报接口(免费)', date:'2025-12~2026-12', level:'proxy'},
          {label:'一致预期 EPS/目标价', src:'Wind/Choice 付费，未接入', date:'—', level:'pay'},
          {label:'评级分布/修正广度', src:'Wind/Choice 付费，未接入', date:'—', level:'pay'},
          {label:'代理说明', src:'研报数=关注度，非预期值', date:'—', level:'judge'}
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
          note:'<b>来源：</b>东方财富研报列表接口（reportapi.eastmoney.com/report/list，免费），统计 2025-12-12 至 2026-12-12 各公司研报篇数，采集 2026-12-12。<b>口径：</b>研报篇数反映<b>市场关注度</b>，不等同于盈利一致预期、目标价或评级分布。<b>代理说明：</b>Wind 一致预期 EPS、目标价、评级分布、预期修正广度均为付费数据，本站无法免费获取，明确标注为代理指标。'
        },
        {type:'chart', id:'coverage', title:'市场关注度分布', subtitle:'近 12 个月研报篇数｜代理指标', height:340, boundaryGap:true,
          x:['北方华创','海光','中微','兆易','豪威','澜起','寒武纪','长电','芯原','拓荆','安集','圣邦','中芯','沪硅','士兰','华大九天','紫光'],
          series:[{name:'研报篇数',type:'bar',data:[25,23,20,18,15,14,12,11,11,10,8,7,6,5,4,2,2],color:'#5b4a8a',barWidth:'55%'}],
          yAxes:[{name:'篇'}], csv:[['公司','研报篇数'],['北方华创',25],['海光',23],['中微',20],['兆易',18]],
          note:'来源：东方财富研报接口（免费），2025-12~2026-12。代理指标，非一致预期。'
        },
        {type:'viewpoint', tag:'使用提示', sub:'代理指标局限', items:[
          {tag:'可得', html:'研报覆盖家数、当前 PE/PB/PS、财报增速可从免费源获取，用于判断<b>市场关注度与估值匹配</b>。'},
          {tag:'不可得', html:'<b>一致预期 EPS、目标价、评级分布、3 个月预期修正</b>需 Wind/Choice 付费，本站不虚构。'},
          {tag:'替代建议', html:'生产环境建议接入券商一致预期授权数据，或用东方财富「盈利预测」页面人工校验，勿将研报数误当预期值。'}
        ]}
      ]
    },

    /* ============ 10. 催化与风险 ============ */
    {
      id:'catalyst', label:'催化与风险',
      hero:{eyebrow:'CATALYSTS & RISKS', title:'催化剂 <em>与证伪清单</em>',
        lead:'产业事件、政策与业绩验证节点，用于<b>论点管理与仓位纪律</b>。半导体周期信号必须成对呈现，避免单边诱导。'},
      blocks:[
        {type:'timeline', title:'催化剂日历', subtitle:'可跟踪的验证节点｜时间窗为研究安排',
          events:[
            {date:'每月',title:'SIA/WSTS 全球半导体月度销售额',who:'全板块',impact:'验证景气延续性（最新 2025-12 为 789 亿）',dir:'关键',tone:'hot',src:'SIA/WSTS'},
            {date:'每季',title:'SEMI 设备 Billings / 硅片出货',who:'设备/材料',impact:'领先指标（2026Q3 Billings +45%）',dir:'关键',tone:'hot',src:'SEMI'},
            {date:'周频',title:'DRAM/NAND 现货价与合约价',who:'存储/设计',impact:'周期拐点信号（现货已转跌）',dir:'风险',tone:'warn',src:'DDRWatcher/TrendForce'},
            {date:'财报季',title:'A 股半导体三季报/年报',who:'核心公司',impact:'毛利率、库存、订单验证',dir:'关键',tone:'hot',src:'公司公告'},
            {date:'事件驱动',title:'出口管制/实体清单变化',who:'设备/算力',impact:'替代加速 vs 供应链扰动',dir:'双向',tone:'warn',src:'BIS/商务部'},
            {date:'持续',title:'设备招标与国产验证进展',who:'北方华创/中微/拓荆',impact:'替代订单验证',dir:'偏多',tone:'good',src:'公司公告/发改委'}
          ],
          note:'时间窗为研究跟踪安排（非预告具体日期）；数据来源与最新值见各事件。'
        },
        {type:'grid2', blocks:[
          {type:'viewpoint', tag:'上行催化', sub:'做多线索', items:[
            {tag:'景气', html:'SIA 销售额同比 +25.6%、设备 Billings +45%、硅片 +13.4%，<b>周期上行确认</b>（来源：SIA/SEMI）。'},
            {tag:'替代', html:'设备材料国产化率提升、<b>大订单落地</b>（来源：发改委 2026-09、公司财报）。'},
            {tag:'AI', html:'SEMI 预计 2026 DRAM 设备 +65%，<b>HBM/先进封装扩产</b>延续（来源：SEMI 2026-12-09）。'},
            {tag:'政策', html:'大基金三期 + 15五规划超常规措施，<b>补短板锻长板</b>（来源：发改委）。'}
          ]},
          {type:'viewpoint', tag:'下行风险', sub:'证伪条件', items:[
            {tag:'价格', html:'<b>现货价转跌</b>（DDR5 -6.6%/月、NAND 晶圆两周 -27%），若合约价跟随下修则周期见顶。'},
            {tag:'估值', html:'寒武纪 PB 42×、华大九天 PE 691×，<b>高估值对业绩容错率低</b>（来源：东方财富 2026-12-11）。'},
            {tag:'外部', html:'出口管制升级（对华虹供货暂停等）导致<b>供应链与订单扰动</b>（来源：公开报道）。'},
            {tag:'产能', html:'SEMI 预计 2028 设备达 2790 亿，<b>资本开支过热</b>埋下产能过剩风险。'}
          ]}
        ]},
        {type:'falsify', title:'论点证伪清单', subtitle:'触发即复核/减仓（研究纪律）',
          items:[
            {sig:'全球销售额同比转负',now:'+25.6%',threshold:'< 0%',status:'未触发',src:'SIA 2025 年报'},
            {sig:'存储合约价环比转负',now:'Q4E +10~20%',threshold:'< 0%',status:'需关注(现货已跌)',src:'TrendForce 转述'},
            {sig:'设备 Billings 同比转负',now:'+45%',threshold:'< 0%',status:'未触发',src:'SEMI 2026Q3'},
            {sig:'样本营收增速中位转负',now:'+28.1%',threshold:'< 0%',status:'未触发',src:'东方财富 2026Q3'},
            {sig:'出口管制显著升级',now:'边际缓和',threshold:'新规加码',status:'需关注',src:'BIS/商务部'}
          ],
          note:'当前值与来源为真实公开数据；阈值与状态为研究纪律设定，非事实数据。触发条件满足时应下调景气判断或减仓。'},
        {type:'prose', title:'研究结论与跟踪纪律', html:
          '<p><b>板块判断：</b>半导体处于「<b>AI 驱动景气上行 + 国产替代加速</b>」窗口。SIA 2025 全球销售 +25.6%、SEMI 2026 设备 +35.1% 确认景气；但<b>存储现货价转跌</b>提示动能边际放缓，宜成对跟踪多空信号。</p>'
          +'<p><b>选股框架：</b>首选「<b>高景气环节 + 国产替代确定性 + 估值匹配</b>」——设备（北方华创/中微/拓荆，营收中位 +23.7%、毛利率 40.4%）与制造龙头（中芯，营收 +22.4%）；算力链（寒武纪 +106.8%、海光 +57.6%）高弹性但 PE 151×/137× 需严格仓位纪律。</p>'
          +'<p><b>数据真实性：</b>本页所有数值来自公开免费来源并标注出处与日期；付费数据（Wind 一致预期/估值分位、TrendForce 精确合约价）已用免费源代理或明确标注未接入。已剔除网络失真的异常增速。</p>'
          +'<p style="color:#6b7580;font-size:11px">数据仅供研究方法演示，不构成投资建议；具体数值以官方披露与授权数据为准。</p>'}
      ]
    }
  ]
};
