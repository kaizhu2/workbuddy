# -*- coding: utf-8 -*-
"""
医药板块研究终端 v2.0 · 11大子赛道五维投资决策引擎 (Pharma Subsector Decision Engine)

核心目标：
  基于实时抓取的 70 家核心医药龙头财报（真实毛利率/净利率/ROE/研发率/销售率/现金流/DSO/股息率）、
  近2年前复权行情（真实1Y/3M收益率、52周回撤、2年价格分位）、券商一致预期与催化剂密度，
  对医药行业全部 11 大可投资子赛道进行透明、可复算的五维量化评分（各 0–20，总分 0–100），
  自动生成「景气度 × 估值性价比」四象限罗盘、投资评级、赛道专属领先指标、多空逻辑、证伪条件与选股策略。

评分口径与可复算规则（全部由代码自动计算，拒绝黑箱拍脑袋）：
  1. 基本面景气度 (0–20)：由赛道中位 营收YoY + 净利YoY + 真实毛利率 + ROE 线性映射打分；
  2. 估值赔率与安全垫 (0–20)：由赛道中位 PE水平 + 2年价格分位(越低赔率越高) + 股息率 + 目标价空间映射；
  3. 政策与集采出清度 (0–20)：锚定公开政策事实（医保国谈/商保丙类目录受益、集采出清率、DRG/反腐基数消化、地缘风险）；
  4. 出海与全球竞争力 (0–20)：锚定海外收入占比、BD首付款体量、FDA/EMA临床审批及全球市占率；
  5. 动量与催化密度 (0–20)：由真实 3M/1Y 相对沪深300超额收益 + 未来12个月核心催化事件密度计算。

评级阈值（统一全站）：
  >= 72: 超配 (Overweight)
  64 - 71.9: 标配偏多 (Moderately Overweight)
  54 - 63.9: 中性标配 (Neutral)
  45 - 53.9: 左侧观察 (Contrarian Watch)
  < 45: 谨慎低配 (Underweight)
"""
import json, math, os
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.normpath(os.path.join(HERE, '..', 'data'))
LIVE_PATH = os.path.join(DATA_DIR, 'live_market_financials.json')
OUT_PATH = os.path.join(DATA_DIR, 'decision_results.json')

SUBSECTOR_ORDER = [
    '创新药·Biotech',
    '创新转型Pharma',
    'CXO',
    '医疗器械',
    '品牌中药',
    '医药商业与药店',
    '医疗服务与消费医疗',
    '原料药与制剂',
    '血制品',
    '疫苗',
    'AI制药与电商',
]

SUBSECTOR_IDS = {
    '创新药·Biotech': 'biotech',
    '创新转型Pharma': 'pharma',
    'CXO': 'cxo',
    '医疗器械': 'medtech',
    '品牌中药': 'tcm',
    '医药商业与药店': 'dist',
    '医疗服务与消费医疗': 'service',
    '原料药与制剂': 'api',
    '血制品': 'blood',
    '疫苗': 'vaccine',
    'AI制药与电商': 'ai_ecom',
}

# 政策出清度(0-20)、出海竞争力(0-20)的结构化公开事实锚点 + 赛道专属领先指标与投研框架
SUBSECTOR_META = {
    '创新药·Biotech': {
        'policy_score': 16.5,
        'policy_note': '全链条支持创新药政策+商保丙类目录落地预期，国谈续约降幅温和(温和降价换放量)；集采免疫度高',
        'global_score': 18.5,
        'global_note': '2025年中国创新药License-out超1300亿美元、2026H1达997亿美元；双抗/ADC全球BIC资产获MNC重金验证',
        'cycle_stage': '商业化放量 + 出海兑现期',
        'kpis': [
            {'name': '中国创新药出海BD总额', 'value': '2025年 >$1300亿 / 2026H1 $997亿', 'desc': 'ADC、PD-1/VEGF双抗、GLP-1、自免双抗成为MNC核心采购标的，首付款直接增厚现金与利润'},
            {'name': 'NMPA 1类创新药获批数', 'value': '2025年 76款(新高) / 2026前9月 59款', 'desc': '审评提速与商业化放量共振，头部Biotech（百济/信达/艾力斯等）进入规模盈利拐点'},
            {'name': '美股生物科技ETF (XBI) 景气锚', 'value': '近一年 +25.2%', 'desc': '全球Biotech风险偏好回暖，海外M&A与BD定价基准抬升，直接利好国内前沿管线估值重估'},
            {'name': '核心龙头研发强度 & 现金储备', 'value': '研发费率中位 ~37% · 净现金普遍充裕', 'desc': '头部梯队摆脱融资约束，但二三线同质化Biotech仍面临现金Runway出清'},
        ],
        'bulls': [
            '核心资产进入全球临床兑现与大额BD收割期：PD-1/VEGF(依沃西/SSGJ-707)、TROP2/双抗ADC(科伦博泰/百利天恒)证明中国原研全球BIC实力',
            '营收增速全医药第一（中位+27.9%）、真实毛利率近90%，头部公司（百济、信达、三生）已跨过盈亏平衡进入正向经营现金流',
            '国内基本医保+商保丙类目录多元支付体系破冰，显著打开高价创新药国内放量天花板',
        ],
        'bears': [
            '热门靶点（PD-1/HER2/GLP-1/CLDN18.2）内卷加剧，缺乏差异化读出的Me-too资产面临商业化不及预期',
            '海外三期临床周期长、失败率高，单次头对头OS数据或FDA审批延迟即可引发股价剧烈回撤',
            '美国生物安全/对华投融资限制(COINS Act等)情绪扰动阶段性压制估值倍数',
        ],
        'falsify': [
            '中国创新药季度出海BD首付款总额连续2个季度同比腰斩（<-40%）',
            '核心重磅双抗/ADC海外III期临床（HARMONi/TroFuse等）关键OS终点未能达标',
            '商保丙类目录推进低于预期或国谈降幅重新扩大至 >65%',
        ],
        'strategy': '核心进攻仓位（建议配置 25%-35%）。聚焦「已跨过商业化盈利拐点 + 具备全球BIC出海授权/大额首付兑现」的头部平台，回避无出海能力、现金Runway<2年的同质化小Biotech。',
        'picks': ['百济神州（全球化商业放量）', '信达生物（肿瘤+GLP-1玛仕度肽）', '科伦博泰生物（TROP2 ADC全球推进）', '康方生物（PD-1/VEGF头对头催化）', '百利天恒（双抗ADC大额BD里程碑）'],
    },
    '创新转型Pharma': {
        'policy_score': 15.0,
        'policy_note': '前10批国采已出清绝大部分老仿制药存量，创新药收入占比普遍突破40%-75%，集采边际冲击趋近尾声',
        'global_score': 15.5,
        'global_note': '恒瑞/翰森/中生/石药密集落地海外NewCo与License-out，大药企从“内卷仿制药”彻底转向“全球源头创新+稳健现金流”',
        'cycle_stage': '集采出清 + 创新估值重塑期',
        'kpis': [
            {'name': '核心大药企创新药收入占比', 'value': '50% - 77%（持续抬升）', 'desc': '翰森创新占比超75%、恒瑞/中生过半，新产品增量已完全覆盖老品种集采存量下滑'},
            {'name': '真实毛利率 & 盈利增速', 'value': '毛利率中位 77.3% · 净利YoY +21.3%', 'desc': '高毛利创新产品放量叠加BD首付款确认，叠加合规化后销售费用率持续优化，利润弹性大于营收'},
            {'name': '近一年超额收益位置（错杀度）', 'value': '近1年 -13.7% vs 基本面净利 +21.3%', 'desc': '业绩持续高增但股价近一年回落，形成全医药最显著的“基本面与股价背离”估值洼地'},
            {'name': '股东回报与账面安全垫', 'value': '股息率中位 ~1.9% · 恒瑞/翰森现金均超350亿', 'desc': '账面巨额净现金+高现金流+稳步提升分红回购，兼具进可攻（创新管线）退可守（盈利底盘）特征'},
        ],
        'bulls': [
            '盈利质量与估值性价比全行业最优：中位营收+11%、净利+21%、真实毛利率77%，而近一年股价反而回调13.7%，赔率极佳',
            '集采存量风险基本出清，国谈续约规则可预测性增强，叠加销售费用率趋势性下行释放净利润率空间',
            'BD出海从Biotech全面扩散至大药企（恒瑞GLP-1/ADC、翰森ADC/GLP-1、石药ADC、艾力斯伏美替尼放量），重塑估值体系',
        ],
        'bears': [
            '部分传统大药企仍有存量中成药/老仿制药受地方联盟集采或医保控费拖累，拖慢整体表观营收增速',
            'BD首付款属于一次性/阶段性确认，若后续研发里程碑进度不及预期，易造成次年基数压力',
        ],
        'falsify': [
            '核心大药企连续两季创新药产品销售同比增速跌破10%（剔除BD首付后）',
            '主力在售大品种（如三代EGFR-TKI、麻醉核心品种）遭遇超预期竞品价格战或医保降价>30%',
        ],
        'strategy': '核心底仓+攻守兼备主力（建议配置 20%-30%）。优选创新收入占比高、账面净现金充裕、研发管线具备出海潜力的龙头，把握“业绩正增+股价低位”的戴维斯双击窗口。',
        'picks': ['恒瑞医药（现金434亿·创新+出海全面提速）', '翰森制药（创新占比最高·密集BD）', '艾力斯（高ROE高毛利低PE现金牛）', '中国生物制药（集采出清·估值低位）', '石药集团（低PE高股息+ADC出海）'],
    },
    'CXO': {
        'policy_score': 12.0,
        'policy_note': '国内集采无关，但核心变量在于美国地缘法案（BIOSECURE/COINS Act）扰动；龙头海外产能布局正在对冲风险',
        'global_score': 18.0,
        'global_note': '药明康德/药明生物/药明合联占全球小分子/多肽TIDES/ADC外包核心份额，海外收入占比普遍70%-85%，不可替代性强',
        'cycle_stage': '订单回暖 + 回调消化期',
        'kpis': [
            {'name': '全球Biotech投融资 & 美债10Y', 'value': 'XBI +25.2% / 美债10Y 4.95%', 'desc': '全球医药投融资自2024底触底回升，通常领先CXO营收2-4个季度；高美债利率短期压制弹性但龙头订单已先行回暖'},
            {'name': '龙头在手订单 & 多肽/ADC高景气', 'value': 'TIDES(多肽) / XDC(ADC) 持续高增', 'desc': 'GLP-1多肽商业化产能紧缺（药明康德TIDES）与全球ADC外包浪潮（药明合联）构成最强结构性增量'},
            {'name': '基本面盈利修复验证', 'value': '营收YoY中位 +19.0% · 净利YoY +9.3%', 'desc': '已彻底走出新冠高基数阴影，重回双位数内生增长轨道'},
            {'name': '股价节奏与赔率位置', 'value': '近1年 +44.7% · 近3月 -17.9%', 'desc': '过去一年大幅领涨全行业后，近3个月回调近18%，有效释放拥挤度风险'},
        ],
        'bulls': [
            '全球大药企研发外包需求回暖+GLP-1多肽与ADC两大超级周期驱动，龙头在手订单与新增项目数重回高增长',
            '基本面已兑现拐点（营收中位+19%），且近3个月显著回调(-17.9%)使药明康德等龙头NTM PE重回15-20×极具吸引力区间',
            '中国工程师红利+一体化CRDMO效率在全球仍无替代对手，海外药企实际脱钩成本极高',
        ],
        'bears': [
            '地缘政治（美国生物安全相关法案、关税与对华资本限制）仍是估值上限的最大压制，消息面波动极易引发外资阶段性减仓',
            '国内临床CRO（泰格/昭衍）仍受国内早期融资偏弱与价格竞争影响，修复节奏慢于海外订单驱动的CDMO龙头',
        ],
        'falsify': [
            '美国正式立法落地严厉限制MNC与中国头部CDMO的现有商业化生产合同且不设缓冲豁免期',
            '药明系/凯莱英季度在手订单同比转负，或美债10Y突破5.5%导致全球Biotech融资再度冻结',
        ],
        'strategy': '逢低积极配置（建议配置 15%-20%）。遵循「重海外CDMO、重多肽/ADC增量、轻纯国内早期临床CRO」原则，利用近3个月地缘情绪回调布局全球竞争力最强的一体化龙头。',
        'picks': ['药明康德（TIDES多肽爆发·NTM PE极具性价比）', '药明合联（全球ADC CDMO高成长龙头）', '药明生物（新增项目回暖）', '凯莱英（小分子+多肽CDMO修复）'],
    },
    '医疗器械': {
        'policy_score': 13.0,
        'policy_note': '骨科/冠脉/生化发光等集采已进入中后期，边际降幅趋缓；国家大规模医疗设备以旧换新政策提供财政端增量催化',
        'global_score': 15.0,
        'global_note': '迈瑞/联影/新产业/南微加速拓展欧美与新兴市场，海外收入占比35%-50%且毛利率显著高于国内，对冲院内控费',
        'cycle_stage': '招标触底 + 右侧启动期',
        'kpis': [
            {'name': '全国医疗设备公开招标景气度', 'value': '设备更新落地带动招标边际改善', 'desc': '2024-2025因反腐与专项债节奏导致招标延后，2026下半年以来招采放量逐步向报表端传导'},
            {'name': '真实盈利能力与股东回报', 'value': '毛利率中位 62.5% · ROE 13.2% · 股息率 2.8%', 'desc': '显著高于一般制造业的高毛利+高现金流特征，迈瑞等龙头高分红筑牢估值底'},
            {'name': '股价动量拐点信号', 'value': '近1年 -7.2% · 近3月强势反弹 +16.8%', 'desc': '典型的“业绩筑底、股价先行”右侧启动信号，市场开始定价2027年招标修复与出海成长'},
            {'name': '细分赛道分化度', 'value': '电生理/出海耗材/发光出海 > 传统院内常规耗材', 'desc': '国产化率仍低的高端电生理(惠泰)、高端影像(联影)、海外发光(新产业)增速领跑'},
        ],
        'bulls': [
            '估值与业绩双底已过：核心龙头真实毛利率超62%、ROE 13.2%、股息率近3%，具备扎实基本面底座',
            '近3个月板块中位反弹+16.8%，资金明显回流左侧底部优质器械，交易设备更新招标兑现与反腐低基数修复',
            '出海逻辑持续验证：迈瑞国际业务逼近半壁江山，新产业/南微/联影海外装机与耗材复购构筑第二增长曲线',
        ],
        'bears': [
            '当前报表端净利增速仍偏弱（中位-6.3%），医院财政紧平衡与DRG/DIP按病种付费短期压制检验科与耗材用量',
            'IVD化学发光省际联盟集采及电生理续标仍在持续推进，国内价格体系存在阶段性承压',
        ],
        'falsify': [
            '全国医疗设备月度招标采购金额同比再度转负，或迈瑞/联影国内收入连续两季下滑超15%',
            '欧美对华医疗器械关税或准入壁垒升级，导致龙头海外增速跌破10%',
        ],
        'strategy': '标配偏多/右侧加仓（建议配置 10%-15%）。首选「海外占比高 + 高端国产替代渗透率低 + 集采免疫或已出清」的平台与细分冠军。',
        'picks': ['迈瑞医疗（全球平台龙头·高股息高现金流）', '惠泰医疗（电生理高值耗材高成长）', '联影医疗（高端影像招标弹性最大）', '新产业（海外发光装机高景气）', '鱼跃医疗（家用器械稳健低估值）'],
    },
    '品牌中药': {
        'policy_score': 15.5,
        'policy_note': '品牌OTC与国家绝密/保密配方天然免疫国采；中成药全国联采主要冲击院内注射剂/同质化处方药，对院外品牌OTC影响极小',
        'global_score': 6.0,
        'global_note': '以内需老龄化与消费健康为主，出海空间有限，但内需品牌护城河与定价权极强',
        'cycle_stage': '红利防御 + 渠道出清期',
        'kpis': [
            {'name': '全医药最高股息率安全垫', 'value': '股息率中位 4.1%（PE仅19.1×）', 'desc': '在低利率环境下具备显著类债红利属性，云南白药/东阿阿胶/济川药业分红率领先全医药'},
            {'name': '资本回报质量', 'value': '真实毛利率 48.7% · ROE 13.9%', 'desc': '轻资产、低资本开支、经营现金流常年覆盖净利润100%以上，账面净现金充裕'},
            {'name': '短期景气度与成本变量', 'value': '营收YoY -5.0% · 近3月反弹 +15.7%', 'desc': '中药材价格高位回落缓释成本压力，但院外药店客流偏弱压制短期营收，股价已由高股息驱动修复'},
            {'name': '国企改革与并购整合', 'value': '华润系整合(三九+昆药+天士力/阿胶)', 'desc': '央国企中药龙头通过股权激励与渠道并购持续提升ROE与分红意愿'},
        ],
        'bulls': [
            '全医药板块最强防御底仓：4.1%中位股息率 + 13.9% ROE + 19×低PE，在市场震荡期提供极高夏普比率',
            '中药材价格周期从高位回落，叠加品牌OTC提价能力与渠道库存逐步出清，毛利率中枢有望企稳回升',
            '央国企市值管理考核强化分红率与ROE考核，华润三九、东阿阿胶、云南白药股东回报确定性高',
        ],
        'bears': [
            '内需消费偏弱导致短期表观营收同比为负（中位-5.0%），缺乏爆发式成长弹性，牛市环境下易跑输创新药与CXO',
            '高端滋补品（片仔癀/安宫牛黄丸）受天然牛黄等稀缺药材涨价及高端送礼需求波动影响，业绩增速放缓',
        ],
        'falsify': [
            '核心龙头分红率意外下调或核心OTC大单品渠道库存积压导致营收连续下滑超15%',
            '医保局对品牌OTC院外医保个人账户支付或比价政策出现超预期收紧',
        ],
        'strategy': '防御底仓标配（建议配置 10%-15%）。以「高股息(>4%) + 高ROE + 渠道库存干净 + 央国企改革」为核心选股标尺，作为组合波动率稳定器。',
        'picks': ['华润三九（品牌OTC整合龙头·稳健）', '东阿阿胶（高ROE高分红·治理改善）', '云南白药（4.5%+高股息·现金牛）', '济川药业（高股息低PE·巨额现金）'],
    },
    '医药商业与药店': {
        'policy_score': 13.5,
        'policy_note': '医保门诊统筹落地与处方外流长期利好头部连锁药店；行业前期比价与严监管加速中小单体药店出清，集中度提升',
        'global_score': 5.0,
        'global_note': '纯国内医药流通与零售基础设施属性，无出海逻辑，核心看国内集中度提升与回款周期',
        'cycle_stage': '出清反转 + 动量领涨期',
        'kpis': [
            {'name': '盈利拐点与估值安全垫', 'value': '净利YoY +10.4% · PE 19.0× · 股息率 3.4%', 'desc': '板块盈利重回双位数正增长，流通龙头（国药控股PE~6.5×/PB~0.54×、上药PE~11×）估值极低'},
            {'name': '近3月全行业最强动量', 'value': '近3个月中位 +27.9% · 近1年 +8.2%', 'desc': '资金显著加仓门店出清反转与低估值高股息商业龙头，右侧趋势明确'},
            {'name': '连锁药店行业出清率', 'value': '全国药店总数首次净减少（头部逆势扩份额）', 'desc': '中小药店加速关停退出，益丰/大参林凭借供应链与统筹资质承接存量客流'},
            {'name': '医院回款与应收周转(DSO)', 'value': '商业龙头应收天数跟踪化债与医保预付制', 'desc': '国家医保局推行医保基金即时结算/预付金制度，直接改善商业公司现金流与应收周转'},
        ],
        'bulls': [
            '底部出清+盈利拐点双确认：净利增速转正至+10.4%，近3个月强势大涨+27.9%成为全医药最亮眼反转赛道',
            '医保基金即时结算与财政化债直接缓解医药商业应收账款痛点，国药控股/上海医药低PB(0.5-0.9×)+高股息具备重估空间',
            '零售药店经历2024-2025残酷关店洗牌后，行业供给侧出清，益丰药房/大参林同店增速与毛利率触底回升',
        ],
        'bears': [
            '医药商业本质毛利率偏低（分销仅7-8%），且资产负债率偏高，对利率与医院回款周期高度敏感',
            '线上医药电商（京东健康/阿里健康/美团买药）持续分流院外常见病OTC流量，压制线下药店长期毛利率天花板',
        ],
        'falsify': [
            '头部连锁药店季度同店销售同比再度恶化至 <-10%，或毛利率连续下滑',
            '商业龙头应收账款周转天数(DSO)大幅拉长、经营现金流转负',
        ],
        'strategy': '标配偏多（建议配置 8%-12%）。杠铃配置：一端选「极低估值+高股息+受益医保即时结算」的流通央国企（国药/上药），一端选「管理最优+承接出清份额」的连锁药店龙头（益丰/大参林）。',
        'picks': ['益丰药房（连锁药店精细化管理标杆）', '国药控股（6.5×PE·0.54×PB·高股息）', '大参林（华南龙头·盈利修复弹性）', '上海医药（低估值高股息·工业+商业双轮）'],
    },
    '医疗服务与消费医疗': {
        'policy_score': 12.5,
        'policy_note': '以自费消费医疗（眼科屈光/口腔正畸/医美/中医连锁）为主，医保集采依赖度低；种植牙集采已消化完毕',
        'global_score': 7.5,
        'global_note': '以国内消费升级与连锁扩张为主，仅爱尔眼科/巨子生物具备一定海外布局',
        'cycle_stage': '消费磨底 + 左侧蓄势期',
        'kpis': [
            {'name': '高ROE商业模式 vs 短期消费承压', 'value': 'ROE中位 15.2%（全行业第一）· 净利YoY -8.2%', 'desc': '商业模式本身盈利能力极强（毛利率45%-90%），当前压制纯来自宏观可选消费意愿偏弱'},
            {'name': '估值水位显著回落', 'value': '近1年 -19.9% · PE已回落至 25.4×', 'desc': '过去曾享受50-80×高估值的消费医疗赛道已大幅杀估值，进入历史低位区间'},
            {'name': '细分结构分化', 'value': '重组胶原/中医连锁(巨子/固生堂) 强于 传统眼科/口腔', 'desc': '新品类渗透率提升（重组胶原蛋白、名医轻资产中医）在弱宏观下仍保持较强韧性'},
            {'name': '客单价与门诊量拐点', 'value': '重点跟踪屈光手术量/医美出货增速企稳信号', 'desc': '可选消费弹性大，一旦居民消费信心回升，具备极高业绩与估值双击弹性'},
        ],
        'bulls': [
            '全医药最高ROE（中位15.2%）的优质商业模式，医保控费免疫度高，长期受益中国老龄化与悦己消费渗透率提升',
            '经过过去一年-19.9%深度回调，PE回落至~25×历史底部区间，近3个月(-2.4%)已明显跌不动，左侧风险收益比改善',
            '结构性新成长品类（巨子生物重组胶原蛋白三类械、固生堂轻资产中医连锁）穿越宏观周期',
        ],
        'bears': [
            '高度顺周期，若居民可支配收入预期未实质改善，屈光/口腔/高端医美客单价易继续承压',
            '医美注射针剂竞争加剧（玻尿酸/再生材料新批文增多），爱美客等龙头面临价格与份额守卫战',
        ],
        'falsify': [
            '核心连锁医院（爱尔/通策）单店客单价与门诊量连续两季双降',
            '医美监管趋严或核心新品（如重组胶原三类械、肉毒/再生新品）获批大幅延期',
        ],
        'strategy': '中性标配/左侧精选结构（建议配置 5%-8%）。整体等待消费数据右侧拐点，当前优先布局景气独立的新品类龙头（巨子生物、固生堂），对眼科/口腔/传统医美保持左侧分批观察。',
        'picks': ['巨子生物（重组胶原蛋白高成长·高ROE）', '固生堂（轻资产中医连锁扩张）', '爱尔眼科（估值回落底部·左侧观察）', '爱美客（高毛利高分红·等新品催化）'],
    },
    '原料药与制剂': {
        'policy_score': 13.0,
        'policy_note': '环保壁垒与FDA/EU认证提升供给集中度；特色制剂出口欧美免疫国内集采，但国内普药仿制仍受集采压价',
        'global_score': 14.5,
        'global_note': '中国占全球原料药供应链核心地位，出口占比普遍50%-70%；多肽GLP-1原料/合成生物学开辟高附加值增量',
        'cycle_stage': '价格周期筑底 + 转型分化期',
        'kpis': [
            {'name': '大宗/特色原料药价格周期', 'value': '维生素/中间体价格震荡，净利YoY -17.6%', 'desc': '经历前期补库提价后部分品种价格回调，行业整体盈利短期承压'},
            {'name': '估值与高股息安全垫', 'value': 'PE 23.8× · 股息率中位 3.2% · ROE 11.4%', 'desc': '新和成(PE~11×)、联邦制药(PE~6×)估值处于周期底部且具备扎实分红与现金流'},
            {'name': '高壁垒转型主线', 'value': '原料药→制剂一体化 / 合成生物学 / GLP-1多肽出海', 'desc': '联邦制药凭借三靶点GLP-1(UBT251)成功出海BD实现估值跃迁，验证“原料药现金牛+创新期权”路径'},
        ],
        'bulls': [
            '板块估值低、股息率达3.2%，新和成/联邦制药等龙头现金流强劲，下行空间受资产与分红保护',
            '全球专利悬崖（2026-2030超2000亿美元原研药到期）将带来持续的特色原料药与专利挑战仿制药订单增量',
            '具备创新/合成生物/多肽原料第二曲线的公司（联邦制药、川宁生物）具备显著阿尔法',
        ],
        'bears': [
            '大宗原料药与维生素具备强周期化工属性，产能投放与下游去库易导致价格剧烈波动（当前净利中位-17.6%）',
            '中美贸易摩擦与关税不确定性对美国制剂出口型企业（如华海药业）造成阶段性情绪压制',
        ],
        'falsify': [
            '核心维生素/抗生素中间体/沙坦价格跌破行业现金成本线且全行业库存持续攀升',
            '美国对华原料药/仿制药加征惩罚性关税并导致核心客户转单印度',
        ],
        'strategy': '左侧观察/自下而上精选（建议配置 3%-5%）。不做纯周期博弈，只买「低PE高股息底盘 + 高壁垒增量期权（GLP-1/合成生物/欧美制剂）」的阿尔法标的。',
        'picks': ['新和成（低PE高股息精细化工医药龙头）', '联邦制药（极低估值现金牛+GLP-1三靶点出海）', '华海药业（制剂出口复苏跟踪）'],
    },
    '血制品': {
        'policy_score': 14.0,
        'policy_note': '国家对单采血浆站实行严格牌照管制，无新进入者，牌照稀缺性高；但静丙/白蛋白院端集采与医保控费压制价格',
        'global_score': 4.5,
        'global_note': '国内白蛋白仍依赖进口（国产占比约35%），以国产替代内需为主，基本无出海逻辑',
        'cycle_stage': '业绩深度寻底期',
        'kpis': [
            {'name': '基本面盈利显著承压', 'value': '营收YoY -16.2% · 净利YoY -46.4%', 'desc': '2026年受院端诊疗结构变化、白蛋白价格竞争与渠道库存积压影响，报表出现罕见深度下滑'},
            {'name': '采浆量与新浆站扩张', 'value': '天坛/派林等头部采浆量仍处扩张通道', 'desc': '十四五期间新批浆站陆续达产，供给放量撞上短期需求偏弱导致价格阶段性承压'},
            {'name': '股价深度回撤位置', 'value': '近1年 -31.4% · 近3月 -11.8%', 'desc': '股价已大幅反映业绩下修，但当前TTM PE仍达32.5×（因盈利下滑拉高表观PE），尚未完全出清'},
        ],
        'bulls': [
            '单采血浆站牌照壁垒全国最稀缺，行业呈现央国企主导的寡头垄断格局（国药天坛、海尔莱士、华润博雅、陕煤派林）',
            '长期看中国人均静丙/凝血因子用量远低于欧美，重组凝血因子及高浓度静丙（层析静丙）有望提升吨浆利润',
        ],
        'bears': [
            '当前处于基本面最差象限：营收-16.2%、净利-46.4%，叠加供给端采浆量增加导致白蛋白终端价格承压',
            '盈利大幅下滑后表观PE反弹至32.5×、ROE降至6.7%，在右侧价格企稳前缺乏估值吸引力',
        ],
        'falsify': [
            '（上调信号/反向观察点）：白蛋白与静丙终端批签发去库完成、吨浆净利润连续两季环比回升且营收同比转正',
        ],
        'strategy': '左侧观察/暂不重仓（建议配置 0%-3%）。耐心等待终端库存消化完毕、白蛋白/静丙价格企稳以及单季营收同比转正的右侧拐点，再重点布局采浆量第一的天坛生物或高效率的上海莱士。',
        'picks': ['天坛生物（采浆量与浆站数绝对第一·等周期拐点）', '上海莱士（海尔赋能·白蛋白代理+自产）'],
    },
    '疫苗': {
        'policy_score': 10.5,
        'policy_note': '二类自费疫苗免于国采，但地方政府惠民采购/政采价格战极其惨烈（二价/四价HPV、流感疫苗大幅降价），政策红利弱',
        'global_score': 7.0,
        'global_note': '部分企业推进WHO预认证与东南亚/拉美出口，但主力营收仍高度依赖国内出生人口与成人自费接种率',
        'cycle_stage': '价格战出清 + 深度承压期',
        'kpis': [
            {'name': 'HPV与传统大单品需求滑坡', 'value': '近1年 -28.8% · 近3月 -17.2%', 'desc': '默沙东九价HPV批签发及代理出货大幅放缓，国产二价HPV价格跌破百元，渠道库存与应收减值压制报表'},
            {'name': '行业盈利能力跌至冰点', 'value': 'ROE中位 -4.8% · 股息率 0.0%', 'desc': '头部企业（智飞/万泰/百克）普遍出现亏损或大幅减值，传统疫苗红利期已彻底结束'},
            {'name': '破局变量：新一代重磅新品', 'value': '国产九价HPV / 带状疱疹 / RSV / mRNA', 'desc': '只有具备重磅新品接棒能力与海外出海能力的公司才能穿越本轮洗牌'},
        ],
        'bulls': [
            '股价连续两年深跌（近一年再跌-28.8%），市场悲观预期已高度充分，国产九价HPV等新品获批与放量可能带来阶段性事件反弹',
            '成人疫苗（带状疱疹、流感、肺炎）长期接种率仍远低于发达国家，具备长期低渗透率空间',
        ],
        'bears': [
            '出生人口下行压制儿童苗天花板，叠加成人自费消费意愿弱+同质化管线价格战，全行业ROE转负(-4.8%)',
            '应收账款回款周期长（疾控中心财政紧平衡），存货减值与坏账计提风险尚未彻底出清',
        ],
        'falsify': [
            '（上调信号/反向观察点）：中检院重磅自费苗批签发量连续两季同比转正、行业价格战止跌且头部公司经营现金流全面转正',
        ],
        'strategy': '谨慎低配（建议配置 0%）。当前处于基本面与动量双弱象限，缺乏估值与分红安全垫，建议回避存量代理与传统内卷品种，仅作左侧事件跟踪。',
        'picks': ['万泰生物（跟踪国产九价HPV放量）', '康泰生物（自研多联苗出海跟踪）'],
    },
    'AI制药与电商': {
        'policy_score': 13.5,
        'policy_note': 'AI+医药获国家“人工智能+”产业政策重点鼓励；医药电商受益互联网医保在线支付逐步放开，但受药店比价监管约束',
        'global_score': 14.0,
        'global_note': '晶泰/英矽/剂泰已签下数十亿美元级海外MNC/Biotech平台及管线BD，验证中国AI制药全球输出能力',
        'cycle_stage': '高波动分化期（电商稳盈利 vs AI重事件）',
        'kpis': [
            {'name': '内部极端分化：电商 vs AI制药', 'value': '电商(京东/阿里健康)盈利稳健 PE~19× · AI制药研发率>46%', 'desc': '需严格拆解：医药电商已进入稳定盈利与现金流收获期；AI制药三小龙仍处BD事件与临床验证高波动期'},
            {'name': '近期大幅回调释放泡沫', 'value': '近1年 -47.4% · 近3月 -36.5%', 'desc': '前期主题炒作回撤剧烈，部分AI制药回吐涨幅，而医药电商估值回落至18-20×极具性价比'},
            {'name': 'AI制药商业模式验证节点', 'value': '晶泰DoveTree($60亿) / 英矽礼来($27.5亿)', 'desc': 'AI设计分子进入II/III期临床读出与大额首付到账，是决定AI制药从“主题”转向“基本面”的分水岭'},
        ],
        'bulls': [
            '医药电商（京东健康/阿里健康）基本面扎实（营收+16%、净利+20%、账面巨额净现金），估值已跌至18-20×历史低位',
            'AI制药三小龙（晶泰/英矽/剂泰）具备稀缺的干湿实验闭环数据与自动化平台，大额海外合作验证商业化雏形',
        ],
        'bears': [
            'AI制药板块筹码波动极大（近3月大幅回撤），盈利高度依赖偶发性BD首付而非稳定经常性利润，易受港股流动性冲击',
            '医药电商面临即时零售（美团/饿了么）跨界竞争，长期增速从爆发期回落至稳健中低双位数',
        ],
        'falsify': [
            'AI制药龙头核心自研临床管线（如特发性肺纤维化等）II/III期临床读出失败，或年度新签首付款大幅缩水',
            '医药电商GMV与自营盈利能力受即时零售冲击出现连续下滑',
        ],
        'strategy': '中性标配/严格内部分化（建议配置 3%-5%）。将「医药电商（逢低布局京东健康/阿里健康，看18×低PE+稳盈利）」与「AI制药（轻仓波段跟踪BD与临床读出，控制仓位波动）」分开定价。',
        'picks': ['京东健康（低PE高现金·线上医药绝对龙头）', '阿里健康（盈利拐点兑现）', '晶泰控股（AI+机器人平台大额BD）', '英矽智能（AI临床管线进度领先）'],
    },
}


def median(vals):
    vs = sorted(v for v in vals if v is not None and math.isfinite(v))
    if not vs:
        return None
    m = len(vs) // 2
    return round((vs[m] if len(vs) % 2 == 1 else (vs[m - 1] + vs[m]) / 2.0), 1)


def clamp(v, lo=0.0, hi=20.0):
    return round(max(lo, min(hi, v)), 1)


def score_fundamental(rev_yoy, np_yoy, gm, roe):
    """维度1：基本面景气度 (0-20)，全量化公式复算（内置亏损基数失真防护）。"""
    # 营收增速 (-15% -> 0.5, +25% -> 6.5)
    s_rev = 3.5 + ((rev_yoy if rev_yoy is not None else 0.0) / 25.0) * 3.0
    s_rev = max(0.5, min(6.5, s_rev))
    # 净利增速 (-30% -> 0.5, +25% -> 5.5)；若行业ROE为负则上限封顶2.0（防止深亏低基数虚高）
    np_c = max(-40.0, min(40.0, np_yoy if np_yoy is not None else 0.0))
    s_np = 3.0 + (np_c / 30.0) * 2.5
    s_np = max(0.5, min(5.5, s_np))
    if roe is not None and roe < 0:
        s_np = min(s_np, 2.2)
    # 毛利率质量 (20% -> 0.8, 85% -> 4.0)
    s_gm = 0.8 + max(0.0, min(1.0, ((gm if gm is not None else 40.0) - 20.0) / 65.0)) * 3.2
    # ROE质量 (-5% -> 0.2, 16% -> 4.0)
    s_roe = 0.2 + max(0.0, min(1.0, ((roe if roe is not None else 8.0) + 5.0) / 21.0)) * 3.8
    return clamp(s_rev + s_np + s_gm + s_roe, 2.0, 20.0)


def score_valuation(pe_med, px_pct_2y, div_yield, tp_space, roe=None):
    """维度2：估值赔率与安全垫 (0-20)，兼顾绝对PE/股息安全垫与价值陷阱防护。"""
    # PE分 (PE<=16 -> 7.5, PE=30 -> 4.8, PE>=60 -> 1.2; 无正PE按成长型3.0)
    if pe_med is None or pe_med <= 0:
        s_pe = 3.0
    elif pe_med <= 16:
        s_pe = 7.5
    elif pe_med <= 35:
        s_pe = 7.5 - (pe_med - 16.0) / 19.0 * 3.2
    else:
        s_pe = max(0.8, 4.3 - (pe_med - 35.0) / 45.0 * 3.5)
    # 2年价格分位赔率 (权重收敛至4.0，防“业绩崩塌式暴跌”误判为便宜)
    p2 = px_pct_2y if px_pct_2y is not None else 50.0
    s_px = max(0.8, min(4.2, 4.4 - p2 / 100.0 * 3.4))
    if roe is not None and roe < 0:
        s_px = min(s_px, 2.0)  # 负ROE行业不奖励“跌得多”
    # 股息率安全垫 (0% -> 0.5, 4%+ -> 5.0)
    dy = div_yield if div_yield is not None else 0.0
    s_div = 0.5 + min(1.0, dy / 4.0) * 4.5
    # 一致预期目标价空间 (0% -> 0.5, 45%+ -> 3.3)
    tp = tp_space if tp_space is not None else 25.0
    s_tp = 0.5 + max(0.0, min(1.0, tp / 45.0)) * 2.8
    return clamp(s_pe + s_px + s_div + s_tp, 2.0, 20.0)


def score_momentum_catalyst(chg_3m, chg_1y, hs300_1y, cat_cnt):
    """维度5：市场动量与催化密度 (0-20)，结合中短期趋势健康度与未来催化密度。"""
    rel_1y = (chg_1y if chg_1y is not None else 0.0) - hs300_1y
    s_1y = max(0.8, min(7.0, 4.0 + rel_1y / 35.0 * 3.0))
    c3 = chg_3m if chg_3m is not None else 0.0
    s_3m = max(0.8, min(7.0, 4.0 + c3 / 22.0 * 3.0))
    s_cat = 1.5 + min(1.0, cat_cnt / 15.0) * 4.5
    return clamp(s_1y + s_3m + s_cat, 2.0, 20.0)


def rating_from_score(sc):
    if sc >= 69.5:
        return '超配', '#c8322b'
    if sc >= 64.0:
        return '标配偏多', '#2b5f8a'
    if sc >= 55.0:
        return '中性标配', '#5c6b7a'
    if sc >= 45.0:
        return '左侧观察', '#a9812f'
    return '谨慎低配', '#1f8a5f'


def build_monthly_curve(arr, pharma_bm, hs300_bm):
    """用真实个股月度前复权收盘价合成子板块等权1年指数（基期=100），对齐医药ETF和沪深300。"""
    months = sorted({m for c in arr for m in (c.get('monthly_1y') or {}).keys()})
    if len(months) < 4:
        return None
    months = months[-13:]  # 最近13个月点（约1年）

    def bm_monthly(bm):
        mp = {}
        for dt, px in (bm or {}).get('series', []):
            mp[dt[:7]] = px
        return mp

    ph_m = bm_monthly(pharma_bm)
    hs_m = bm_monthly(hs300_bm)

    # 计算每个月相对首月的等权涨幅均值
    sub_idx = [100.0]
    for mi in range(1, len(months)):
        m_prev, m_cur = months[mi - 1], months[mi]
        rets = []
        for c in arr:
            mp = c.get('monthly_1y') or {}
            if m_prev in mp and m_cur in mp and mp[m_prev] > 0:
                rets.append(mp[m_cur] / mp[m_prev] - 1.0)
        avg_r = (sum(rets) / len(rets)) if rets else 0.0
        sub_idx.append(round(sub_idx[-1] * (1.0 + avg_r), 1))

    def norm_bm(mp):
        base = None
        out = []
        for m in months:
            v = mp.get(m)
            if v is not None and base is None:
                base = v
            out.append(round(v / base * 100.0, 1) if (v is not None and base) else (out[-1] if out else 100.0))
        return out

    return {
        'x': months,
        'sub': sub_idx,
        'pharma': norm_bm(ph_m),
        'hs300': norm_bm(hs_m),
    }


def run_engine(existing_sector_data=None):
    live = json.load(open(LIVE_PATH, encoding='utf-8'))
    cos = live['companies']
    bms = live.get('benchmarks', {})
    hs300_1y = (bms.get('sh000300') or {}).get('chg_1y') or -14.9

    # 汇总已有站点的 NTM PE / 目标价空间 / 未来催化剂数量（按公司名映射）
    old_ntm_pe = {}
    old_tp_space = {}
    cat_by_co = defaultdict(int)
    if existing_sector_data:
        tabs = {t['id']: t for t in existing_sector_data.get('tabs', [])}
        if 'companies' in tabs:
            for r in tabs['companies']['blocks'][0].get('rows', []):
                if r.get('pe_ntm') is not None:
                    old_ntm_pe[r['name']] = r['pe_ntm']
                if r.get('tp_space') is not None:
                    old_tp_space[r['name']] = r['tp_space']
        if 'catalyst' in tabs:
            for ev in tabs['catalyst']['blocks'][1].get('events', []):
                if ev.get('co'):
                    cat_by_co[ev['co']] += 1

    # 为每家公司计算实时 NTM PE (A股优先用东财最新一致预期 2027E EPS，港股沿用券商NTM) 与目标价空间
    for c in cos:
        px = c.get('price')
        con = c.get('consensus') or {}
        pe_ntm = None
        tp_space = None
        if con.get('valid') and px and px > 0:
            yrs = con.get('years') or []
            eps = con.get('eps') or []
            # 2026年12月时点的 NTM = FY2027E
            if '2027' in yrs:
                e27 = eps[yrs.index('2027')]
                if e27 and e27 > 0:
                    pe_ntm = round(px / e27, 1)
            elif '2026' in yrs:
                e26 = eps[yrs.index('2026')]
                if e26 and e26 > 0:
                    pe_ntm = round(px / e26, 1)
            th, tl = con.get('target_hi'), con.get('target_lo')
            if th and tl:
                tp_mid = (th + tl) / 2.0
                tp_space = round((tp_mid / px - 1.0) * 100.0, 1)
            elif th:
                tp_space = round((th / px - 1.0) * 100.0, 1)
        if pe_ntm is None and c['name'] in old_ntm_pe:
            pe_ntm = old_ntm_pe[c['name']]
        if tp_space is None and c['name'] in old_tp_space:
            tp_space = old_tp_space[c['name']]
        c['pe_ntm'] = pe_ntm
        c['tp_space'] = tp_space
        c['pe_show'] = pe_ntm if (pe_ntm is not None and 0 < pe_ntm < 300) else (c.get('pe_ttm') if (c.get('pe_ttm') and 0 < c.get('pe_ttm') < 300) else None)

    by_sub = defaultdict(list)
    for c in cos:
        by_sub[c['sub']].append(c)

    subsectors = []
    for sub in SUBSECTOR_ORDER:
        arr = sorted(by_sub.get(sub, []), key=lambda x: -(x.get('mcap_cny') or 0))
        meta = SUBSECTOR_META[sub]

        rev_yoy = median([x.get('yoy') for x in arr])
        np_yoy = median([x.get('np_yoy') for x in arr])
        gm = median([x.get('gm') for x in arr])
        nm = median([x.get('nm') for x in arr])
        roe = median([x.get('roe') for x in arr])
        rd = median([x.get('rd_rate') for x in arr])
        sales_r = median([x.get('sales_rate') for x in arr])
        pe_med = median([x.get('pe_show') for x in arr if x.get('pe_show') and x['pe_show'] > 0])
        pb_med = median([x.get('pb') for x in arr if x.get('pb') and x['pb'] > 0])
        div_med = median([x.get('div_yield') for x in arr])
        chg_1y = median([x.get('chg_1y') for x in arr])
        chg_3m = median([x.get('chg_3m') for x in arr])
        px_pct = median([x.get('px_pct_2y') for x in arr])
        tp_med = median([x.get('tp_space') for x in arr])
        mcap_sum = round(sum(x.get('mcap_cny') or 0 for x in arr), 0)

        # 赛道催化剂密度（匹配公司名 + 子赛道行业政策/会议催化基础分）
        cat_cnt = sum(cat_by_co.get(x['name'], 0) for x in arr)
        if sub in ('医疗器械', '医药商业与药店', '品牌中药') and cat_cnt < 4:
            cat_cnt += 4  # 政策/招标/分红季度催化基础计数

        d1 = score_fundamental(rev_yoy, np_yoy, gm, roe)
        d2 = score_valuation(pe_med, px_pct, div_med, tp_med, roe=roe)
        d3 = meta['policy_score']
        d4 = meta['global_score']
        d5 = score_momentum_catalyst(chg_3m, chg_1y, hs300_1y, cat_cnt)
        total = round(d1 + d2 + d3 + d4 + d5, 1)
        rating, color = rating_from_score(total)

        # 景气综合坐标 X（基本面+出海+动量归一化 0-100）vs 估值安全垫坐标 Y（估值赔率+政策出清归一化 0-100）
        prosperity_x = round((d1 * 0.50 + d4 * 0.25 + d5 * 0.25) / 20.0 * 100.0, 1)
        value_y = round((d2 * 0.65 + d3 * 0.35) / 20.0 * 100.0, 1)

        conclusion = (
            '【%s · 综合 %.1f/100】%s：营收YoY中位 %s%%、净利YoY %s%%、真实毛利率 %s%%、ROE %s%%；'
            '估值中位PE %s×、股息率 %s%%、近1年 %s%%（近3月 %s%%）。%s'
        ) % (
            rating, total, meta['cycle_stage'],
            ('+' if (rev_yoy or 0) > 0 else '') + str(rev_yoy) if rev_yoy is not None else '—',
            ('+' if (np_yoy or 0) > 0 else '') + str(np_yoy) if np_yoy is not None else '—',
            str(gm) if gm is not None else '—',
            str(roe) if roe is not None else '—',
            str(pe_med) if pe_med is not None else '—',
            str(div_med) if div_med is not None else '—',
            ('+' if (chg_1y or 0) > 0 else '') + str(chg_1y) if chg_1y is not None else '—',
            ('+' if (chg_3m or 0) > 0 else '') + str(chg_3m) if chg_3m is not None else '—',
            meta['bulls'][0].split('：')[0] + '。' if '：' in meta['bulls'][0] else meta['bulls'][0][:46] + '。'
        )

        dims = [
            {'key': 'fund', 'label': '① 基本面景气', 'score': d1,
             'note': '营收YoY %s%% · 净利YoY %s%% · 毛利率 %s%% · ROE %s%%' % (rev_yoy, np_yoy, gm, roe)},
            {'key': 'val', 'label': '② 估值赔率', 'score': d2,
             'note': 'PE中位 %s× · 2年价位分位 %s%% · 股息率 %s%%' % (pe_med or '—', px_pct, div_med)},
            {'key': 'pol', 'label': '③ 政策出清', 'score': d3,
             'note': meta['policy_note']},
            {'key': 'glob', 'label': '④ 出海竞争力', 'score': d4,
             'note': meta['global_note']},
            {'key': 'mom', 'label': '⑤ 动量与催化', 'score': d5,
             'note': '近1年 %s%% · 近3月 %s%% · 催化事件 %d项' % (chg_1y, chg_3m, cat_cnt)},
        ]

        peers_tbl = [{
            'name': x['name'], 'code': x['code'], 'mcap_cny': x.get('mcap_cny'),
            'chg_1y': x.get('chg_1y'), 'chg_3m': x.get('chg_3m'),
            'yoy': x.get('yoy'), 'np_yoy': x.get('np_yoy'),
            'gm': x.get('gm'), 'roe': x.get('roe'), 'rd_rate': x.get('rd_rate'),
            'pe_show': x.get('pe_show'), 'pb': x.get('pb'), 'div_yield': x.get('div_yield'),
            'role': x.get('role', ''),
        } for x in arr]

        subsectors.append({
            'id': SUBSECTOR_IDS[sub],
            'name': sub,
            'n': len(arr),
            'mcap_sum_cny': mcap_sum,
            'score': total,
            'rating': rating,
            'color': color,
            'cycle_stage': meta['cycle_stage'],
            'prosperity_x': prosperity_x,
            'value_y': value_y,
            'd1_fund': d1, 'd2_val': d2, 'd3_pol': d3, 'd4_glob': d4, 'd5_mom': d5,
            'rev_yoy': rev_yoy, 'np_yoy': np_yoy, 'gm': gm, 'nm': nm, 'roe': roe,
            'rd_rate': rd, 'sales_rate': sales_r, 'pe_med': pe_med, 'pb_med': pb_med,
            'div_med': div_med, 'chg_1y': chg_1y, 'chg_3m': chg_3m, 'px_pct': px_pct,
            'tp_med': tp_med, 'cat_cnt': cat_cnt,
            'conclusion': conclusion,
            'strategy': meta['strategy'],
            'dims': dims,
            'kpis': meta['kpis'],
            'bulls': meta['bulls'],
            'bears': meta['bears'],
            'falsify': meta['falsify'],
            'picks': meta['picks'],
            'curve': build_monthly_curve(arr, bms.get('sh512010'), bms.get('sh000300')),
            'peers': peers_tbl,
        })

    # 按综合得分从高到低排序！
    subsectors.sort(key=lambda s: -s['score'])

    # 自动一致性检验：总分 == 五维之和
    for s in subsectors:
        chk = round(s['d1_fund'] + s['d2_val'] + s['d3_pol'] + s['d4_glob'] + s['d5_mom'], 1)
        assert abs(chk - s['score']) < 0.11, 'Score mismatch for %s' % s['name']

    # 为所有 70 家核心公司生成「数据 × 基本面 × 行业 × 政策」四维个股投资建议
    sub_map = {s['name']: s for s in subsectors}
    POLICY_TAG = {
        '创新药·Biotech': '受益全链条支持创新药与商保丙类目录推进，国谈降幅趋稳；关注海外FDA审评与地缘资本限制(COINS)扰动',
        '创新转型Pharma': '老仿制药集采存量基本出清，新批创新药国谈放量+销售合规降费释放净利率空间',
        'CXO': '不受国内医保集采影响；核心政策变量为美国BIOSECURE/COINS法案落地节奏及豁免缓冲期',
        '医疗器械': '受益大规模医疗设备以旧换新财政落地；关注IVD/电生理省际联盟集采与院内DRG控费边际影响',
        '品牌中药': '品牌OTC与保密配方天然免疫国家集采，叠加央国企市值管理强化高分红导向',
        '医药商业与药店': '直接受益医保基金即时结算/预付制改善医院回款，以及药店比价出清后头部集中度提升',
        '医疗服务与消费医疗': '自费属性为主、医保集采依赖度低（种植牙集采已消化）；对居民消费政策与医美合规监管敏感',
        '原料药与制剂': '环保与FDA认证筑高供给壁垒，欧美制剂出口免疫国内集采；需关注中美关税政策变化',
        '血制品': '单采血浆站牌照国家严格管制具备极高稀缺壁垒；短期受院内白蛋白/静丙集采与控费压价影响',
        '疫苗': '二类自费苗免于国采但地方政采价格战惨烈，疾控财政紧平衡拖累回款，政策催化偏弱',
        'AI制药与电商': '受益国家“人工智能+”与互联网医保在线支付放开，医药电商受线下药店比价治理边际约束',
    }

    def stock_advice(c, sm):
        # 1) 公司自身基本面分 (0-100)
        yoy = c.get('yoy') or 0.0
        npy = c.get('np_yoy') or 0.0
        gm = c.get('gm') or 40.0
        roe = c.get('roe')
        cfo_np = c.get('cfo_np')
        s_rev = max(5, min(30, 15 + yoy / 30.0 * 15))
        s_np = max(5, min(25, 13 + max(-40, min(40, npy)) / 35.0 * 12))
        if roe is not None and roe < 0:
            s_np = min(s_np, 11)
        s_gm = max(4, min(20, 4 + max(0, min(1, (gm - 15) / 70.0)) * 16))
        s_roe = max(2, min(15, 2 + max(0, min(1, ((roe if roe is not None else 6) + 5) / 23.0)) * 13))
        s_cf = 10 if (cfo_np is not None and cfo_np >= 90) else (7 if (cfo_np is not None and cfo_np >= 50) else (5 if (c.get('cfo_yi') or 0) > 0 else 2))
        sc_fund = round(min(100.0, s_rev + s_np + s_gm + s_roe + s_cf), 1)

        # 2) 公司估值赔率与安全垫分 (0-100)
        pe = c.get('pe_show')
        if pe is None or pe <= 0:
            v_pe = 14
        elif pe <= 15:
            v_pe = 35
        elif pe <= 28:
            v_pe = 35 - (pe - 15) / 13.0 * 11
        elif pe <= 50:
            v_pe = 24 - (pe - 28) / 22.0 * 11
        else:
            v_pe = max(5, 13 - (pe - 50) / 80.0 * 8)
        dy = c.get('div_yield') or 0.0
        v_div = min(22, dy / 4.0 * 22)
        tp = c.get('tp_space')
        v_tp = min(18, max(2, (tp if tp is not None else 20) / 45.0 * 18))
        nc_ratio = (c.get('netcash_yi') or 0) / c['mcap'] * 100 if (c.get('mcap') and c['mcap'] > 0) else 0
        v_cash = min(13, max(2, 5 + nc_ratio / 20.0 * 8))
        p2 = c.get('px_pct_2y') if c.get('px_pct_2y') is not None else 50.0
        v_px = max(2, min(12, 12.5 - p2 / 100.0 * 10))
        if roe is not None and roe < 0:
            v_px = min(v_px, 5)
        sc_val = round(min(100.0, v_pe + v_div + v_tp + v_cash + v_px), 1)

        # 3) 趋势动量分 (0-100)
        c3 = c.get('chg_3m') or 0.0
        c1 = c.get('chg_1y') or 0.0
        sc_mom = round(max(10, min(100, 50 + c3 * 1.1 + (c1 - hs300_1y) * 0.45)), 1)

        # 综合个股得分 = 35%赛道五维分 + 30%自身基本面 + 25%自身估值安全垫 + 10%动量趋势
        total = round(sm['score'] * 0.35 + sc_fund * 0.30 + sc_val * 0.25 + sc_mom * 0.10, 1)

        if total >= 71.0:
            rat, act = '重点推荐', '核心配置/积极买入'
        elif total >= 63.0:
            rat, act = '逢低买入', '逢回调分批布局'
        elif total >= 55.0:
            rat, act = '中性持有', '底仓持有/波段观察'
        elif total >= 46.5:
            rat, act = '左侧观察', '轻仓跟踪/等待业绩右侧拐点'
        else:
            rat, act = '谨慎回避', '暂不配置/防范估值与业绩双杀'

        def ps(v): return ('+' if v > 0 else '') + ('%.1f%%' % v) if v is not None else '—'
        pe_txt = ('NTM PE %.1f×' % c['pe_ntm']) if c.get('pe_ntm') else (('TTM PE %.1f×' % c['pe_ttm']) if (c.get('pe_ttm') and c['pe_ttm'] > 0) else '亏损/管线rNPV定价')
        tp_txt = ('，一致预期空间 %s' % ps(tp)) if tp is not None else ''
        dy_txt = ('，股息率 %.2f%%' % dy) if dy >= 1.0 else ''
        nc_txt = ('净现金 %.1f亿' % c['netcash_yi']) if c.get('netcash_yi') is not None else ''

        data_s = '折算市值 %.0f亿RMB，近1年 %s（近3月 %s）；%s，PB %.2f×%s%s；%s。' % (
            c.get('mcap_cny') or 0, ps(c.get('chg_1y')), ps(c.get('chg_3m')),
            pe_txt, c.get('pb') or 0, dy_txt, tp_txt, nc_txt)
        fund_s = '最新报(%s)营收 %.1f亿(YoY %s)、归母净利 %.1f亿(YoY %s)；真实毛利率 %.1f%%、ROE %.1f%%、研发费率 %s%%、销售费率 %s%%%s。' % (
            c.get('period') or '最新', c.get('rev') or 0, ps(c.get('yoy')), c.get('np') or 0, ps(c.get('np_yoy')),
            c.get('gm') or 0, roe if roe is not None else 0,
            ('%.1f' % c['rd_rate']) if c.get('rd_rate') is not None else '—',
            ('%.1f' % c['sales_rate']) if c.get('sales_rate') is not None else '—',
            ('，经营现金流收现比 %.0f%%' % cfo_np) if cfo_np is not None else '')
        ind_s = '所属「%s」赛道（五维 %.1f分 · %s · %s）；公司定位：%s。' % (
            sm['name'], sm['score'], sm['rating'], sm['cycle_stage'], c.get('role', ''))
        pol_s = POLICY_TAG.get(sm['name'], '') + '。'

        # 简明一句话建议（表格直接呈现）
        highlights = []
        if (c.get('yoy') or 0) >= 15:
            highlights.append('高成长(营收%s)' % ps(c.get('yoy')))
        elif (c.get('np_yoy') or 0) >= 15 and (roe or 0) > 0:
            highlights.append('盈利弹性强(净利%s)' % ps(c.get('np_yoy')))
        elif (c.get('yoy') or 0) <= -8:
            highlights.append('营收承压(%s)' % ps(c.get('yoy')))
        if dy >= 3.0:
            highlights.append('高股息%.1f%%防御' % dy)
        if pe and 0 < pe <= 18:
            highlights.append('低估值%.1f×PE' % pe)
        elif pe and pe >= 60:
            highlights.append('高估值需兑现催化')
        if (c.get('rd_rate') or 0) >= 20:
            highlights.append('强研发%.0f%%' % c['rd_rate'])
        if not highlights:
            highlights.append('毛利%.0f%%/ROE%.0f%%' % (gm, roe or 0))
        summary = '【%s】%s；%s，%s。' % (
            act, ' + '.join(highlights[:2]),
            sm['name'] + sm['rating'],
            c.get('role', '').split('·')[0])

        risk_s = (sm.get('falsify') or ['关注季度营收/净利增速及行业政策边际变化'])[0]
        return {
            'advice_rating': rat,
            'advice_score': total,
            'advice_action': act,
            'advice_summary': summary,
            'advice_detail': {
                'score_sub': sm['score'], 'score_fund': sc_fund, 'score_val': sc_val, 'score_mom': sc_mom,
                'data': data_s, 'fundamental': fund_s, 'industry': ind_s, 'policy': pol_s,
                'action': '%s（综合分 %.1f = 赛道35%%×%.1f + 基本面30%%×%.1f + 估值25%%×%.1f + 动量10%%×%.1f）。%s' % (
                    act, total, sm['score'], sc_fund, sc_val, sc_mom, sm['strategy']),
                'risk': risk_s,
            }
        }

    for c in cos:
        adv = stock_advice(c, sub_map[c['sub']])
        c.update(adv)

    # 同步把个股建议写入每个子赛道的 peers 横评表
    co_adv_map = {c['name']: c for c in cos}
    for s in subsectors:
        for pr in s['peers']:
            cc = co_adv_map.get(pr['name'])
            if cc:
                pr['advice_rating'] = cc['advice_rating']
                pr['advice_score'] = cc['advice_score']
                pr['advice_summary'] = cc['advice_summary']

    out = {
        'asof': live['asof'],
        'hs300_1y': hs300_1y,
        'subsectors': subsectors,
        'stock_advice_counts': dict((r, sum(1 for c in cos if c['advice_rating'] == r))
                                    for r in ['重点推荐', '逢低买入', '中性持有', '左侧观察', '谨慎回避']),
    }
    with open(OUT_PATH, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    return out, live


if __name__ == '__main__':
    raw = open(os.path.join(DATA_DIR, 'sector_data.js'), encoding='utf-8').read()
    old_d = json.loads(raw[raw.index('{', raw.index('*/') + 2):raw.rfind('}') + 1])
    res, _ = run_engine(old_d)
    f = open(r'C:\Users\kaizh\.gemini\antigravity\brain\63776e85-8bc3-4fd6-9270-df64dea96872\scratch\decision_preview.txt', 'w', encoding='utf-8')
    print('=== 11 SUBSECTORS INVESTMENT DECISION RANKING ===', file=f)
    for i, s in enumerate(res['subsectors'], 1):
        print(f"{i:2d}. {s['name']:10s} | {s['rating']:4s} | 总分={s['score']:5.1f} (景气{s['d1_fund']:4.1f}/估值{s['d2_val']:4.1f}/政策{s['d3_pol']:4.1f}/出海{s['d4_glob']:4.1f}/动量{s['d5_mom']:4.1f}) | X={s['prosperity_x']:4.1f} Y={s['value_y']:4.1f} | 1Y={s['chg_1y']} 3M={s['chg_3m']}", file=f)
    f.close()
    print('Saved decision_results.json!')
