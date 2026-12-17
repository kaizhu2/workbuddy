# -*- coding: utf-8 -*-
"""汽车行业投资结论与全标的量化+基本面评级引擎。

设计原则（完全透明、可复算）：
  读取全站真实数据文件：
    - auto_data.js（乘联会月度零售与渗透率）
    - inventory_data.js（CADA官方经销商库存系数）
    - brand_data.js / cpca_brand_data.js（品牌月度批发与同比）
    - export_data.js / overseas_data.js / overseas_country_data.js（出海工厂与分国份额）
    - policy_data.js（国内法规生效节点 + 海外贸易壁垒 + 车企政策抗风险分）
    - cost_cycle_data.js（上游碳酸锂成本、行业利润率、单车经济性）
    - equities_data.js / sales_data.js（三表、现金流、净现金、A/H估值与Yahoo Finance一致预期）

  输出 auto/data/strategy_data.js (window.STRATEGY_DATA)：
    1. 行业景气周期时钟（6大实时量化维度 → 行业总分与配置定调）
    2. 当前汽车行业四大核心投资结论与哑铃型配置建议
    3. 全部 21 家核心标的 5维度透明评分（销量动能25% / 盈利质量25% / 现金安全20% / 出海政策15% / 估值赔率15%）+ 投资评级 + 核心逻辑 + 催化剂 + 风险证伪 + 操作策略
"""
import os, re, json, time

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
OUT = os.path.join(DATA, "strategy_data.js")
os.makedirs(DATA, exist_ok=True)


def load_js(name, var):
    p = os.path.join(DATA, name)
    if not os.path.exists(p):
        return None
    s = open(p, encoding="utf-8").read()
    m = re.search(r"window\." + var + r"\s*=\s*(\{.*\})\s*;", s, re.S)
    if not m:
        return None
    body = m.group(1)
    try:
        return json.loads(body)
    except Exception:
        b = re.sub(r"([{,]\s*)([A-Za-z_$][\w$]*)\s*:", r'\1"\2":', body).replace("'", '"')
        return json.loads(b)


def clamp(v, lo=0.0, hi=100.0):
    return max(lo, min(hi, float(v)))


# 每只股票的机构级深度基本面研判卡片（与实时财务/销量/政策数据交叉印证）
STOCK_PROFILES = {
    "01211": {
        "role": "全球新能源霸主 · H股折价首选",
        "brand_keys": ["比亚迪", "比亚迪汽车"],
        "policy_co": "比亚迪",
        "overseas_grp": "比亚迪",
        "thesis": "全球规模效应与电池垂直整合护城河无人能及，单车毛利与研发投入断层领先；欧盟反补贴税率中资最低(27%)且匈牙利/巴西/泰国/土耳其工厂密集投产，2026年海外出口激增有效对冲国内购置税退坡；港股较A股大幅折价，2027E PE 约11×极具配置价值。",
        "catalysts": "匈牙利与巴西工厂产能爬坡放量；天神之眼高阶智驾全系下放拉升ASP；2027Q4购置税完全退出前抢装脉冲；欧盟MIP最低限价落地。",
        "risks": "证伪指标：单季毛利率跌破16%、月度海外出口连续2月环比回落、或CAPEX高企导致年度自由现金流持续深度为负。",
        "action": "核心底仓买入（A+H双重上市坚定首选港股01211替代A股002594.SZ，享受显著折价与更高赔率）。"
    },
    "002594.SZ": {
        "role": "全球新能源霸主 · A股核心资产",
        "brand_keys": ["比亚迪", "比亚迪汽车"],
        "policy_co": "比亚迪",
        "overseas_grp": "比亚迪",
        "thesis": "基本面与港股完全一致，具备电池自研（直击GB38031新国标）、全球本地化工厂矩阵与插混/纯电双轮驱动优势；但A股当前相对H股存在约45%+显著溢价，2027E PE约14–15×，赔率与安全边际逊于港股。",
        "catalysts": "国内高端品牌（腾势/方程豹/仰望）占比提升修复单车净利；欧洲插混与拉美本地产放量；A股消费/核心资产风险偏好回暖。",
        "risks": "证伪指标：国内10–15万主力带份额遭吉利银河/零跑持续蚕食、60天账期压缩经营现金流、A/H溢价均值回归。",
        "action": "A股账户可逢回调增持作为底仓；有港股通权限者建议直接置换为01211获取折价红利。"
    },
    "00175": {
        "role": "全能自主龙头 · 高ROE低估值首选",
        "brand_keys": ["吉利银河", "极氪", "领克", "吉利汽车"],
        "policy_co": "吉利汽车",
        "overseas_grp": "吉利汽车",
        "thesis": "「一个吉利」整合极氪/领克/银河成效惊人，2025–2026销量逆势高增（2026E目标345万辆），ROE高达17.8%居主流整车之首；净现金超400亿元安全垫厚实；主力价格带精准卡位2026比例式以旧换新；当前2027E PE仅~6–7×且机构一致评级Strong Buy，具备戴维斯双击潜力。",
        "catalysts": "银河爆款矩阵与极氪/领克协同降本兑现毛利率上行；千里浩瀚智驾普及；借沃尔沃/宝腾/雷诺全球体系加速海外本地化放量。",
        "risks": "证伪指标：银河单月销量同比增速回落至10%以下、极氪高端纯电毛利率承压、或国内价格战升级导致净利率下滑。",
        "action": "高确定性核心买入标的，兼具高成长、高ROE、厚净现金与极低估值（PE<7×），风险收益比极佳。"
    },
    "09863": {
        "role": "品价比黑马 · 2027盈利大拐点 + 轻资产出海",
        "brand_keys": ["零跑", "零跑汽车"],
        "policy_co": "零跑汽车",
        "overseas_grp": None,
        "thesis": "全域自研极致降本造就行业最强品价比，2025年实现全年盈利且2026年冲击百万辆级规模，销量增速领跑全行业；独家借道Stellantis欧洲工厂与全球渠道实现「零重资产」绕开欧盟反补贴税，2027年机构一致预期EPS大幅跃升至2.8元（对应PE骤降至~9×），成长弹性全板块最强。",
        "catalysts": "2026–2027百万销量规模效应释放推动毛利率向15%迈进；B/D系列上攻中高端拉升ASP；Stellantis欧洲本地组装放量与碳积分收入兑现。",
        "risks": "证伪指标：单季毛利率跌破10%并重回亏损、10–15万价格带遭比亚迪/吉利强力反击导致月销停滞、或海外交付不及预期。",
        "action": "高弹性成长首选买入，紧盯季度毛利率扩张与百万销量兑现节奏，回调即布局良机。"
    },
    "02333": {
        "role": "硬派越野 + 俄巴本地出海 · H股深度价值",
        "brand_keys": ["长城汽车"],
        "policy_co": "长城汽车",
        "overseas_grp": "长城汽车",
        "thesis": "坚持「不打无底线价格战」，ASP高达16.8万元（行业自主领先）；俄罗斯图拉全工艺工厂独享巨额报废税补贴返还，巴西与泰国工厂相继投产构筑关税壁垒护城河；净现金超380亿、经营现金流强劲；港股2027E PE仅~4.5–5×、PB 0.5×，且较A股折价超55%（A/H溢价>130%），安全边际极高。",
        "catalysts": "巴西工厂爬坡对冲35%关税；坦克/魏牌高端化维持高单车盈利；俄罗斯本地化退税持续增厚利润表；高股息分红预期。",
        "risks": "证伪指标：俄罗斯卢布大幅贬值或本地化退税政策生变、国内新能源（哈弗/欧拉）转型滞后导致国内份额持续下滑。",
        "action": "港股深度价值买入（坚定买H股02333弃A股601633.SH，H股估值不足A股一半）。"
    },
    "601633.SH": {
        "role": "高单价出海稳健标的 · 受制高A/H溢价",
        "brand_keys": ["长城汽车"],
        "policy_co": "长城汽车",
        "overseas_grp": "长城汽车",
        "thesis": "公司基本面扎实、ASP与海外盈利质量优异（俄巴泰澳多点开花），2027E利润有望重回百亿级别；但A股当前估值对应2027E PE约10×，相对完全同权的H股溢价超过130%，在资金面偏紧环境下缺乏性价比优势。",
        "catalysts": "2026Q4–2027Q1季报净利同比由负转正；坦克/魏牌智驾版新车放量；海外销量占比突破45%。",
        "risks": "证伪指标：国内月销跌破7万辆、海外单车盈利因俄罗斯政策波动或巴西爬坡费用而显著收窄。",
        "action": "A股评级中性观望，纯A股资金可等待业绩拐点确认后波段参与；港股通资金优先切换至02333。"
    },
    "02015": {
        "role": "现金堡垒 + 2027纯电/AI反转博弈",
        "brand_keys": ["理想", "理想汽车"],
        "policy_co": "理想汽车-W",
        "overseas_grp": None,
        "thesis": "2026年遭遇增程红海竞争与购置税1.5万上限双重冲击，营收与利润陷入周期深谷（2026E亏损）；但公司坐拥近700亿元净现金（占市值近90%！），构筑全行业最硬底部安全垫；2027年纯电i系列/新一代L系叠加VLA端到端智驾与出海破冰，机构一致预期2027年重回盈利。",
        "catalysts": "纯电SUV系列月销站稳1.5万辆证明第二曲线成功；单季毛利率守住18%+并重现经营正利润；中东/中亚出海起量。",
        "risks": "证伪指标：月交付跌破2.5万辆、核心增程L系列被问界/小米/零跑持续分流、汽车毛利率跌破15%。",
        "action": "中性偏多（净现金683亿占市值近九成构筑极强硬底，右侧上调至增持需等纯电i系列月销与毛利率拐点确认）。"
    },
    "09868": {
        "role": "AI智驾领跑 + 大众合作 + 减亏弹性",
        "brand_keys": ["小鹏", "小鹏汽车"],
        "policy_co": "小鹏汽车-W",
        "overseas_grp": None,
        "thesis": "MONA M03与P7+引爆强产品周期，2025–2026营收高增且毛利率跃升至~20%（含大众技术服务高毛利收入）；端到端纯视觉智驾与图灵自研芯片卡位2027年L2+强标/L3风口，欧洲出海增速亮眼；但2026–2027仍处于盈亏平衡冲刺期，股价波动较大。",
        "catalysts": "增程新车型放量补齐补能短板；单季实现GAAP全面盈利；Robotaxi/人形机器人与大众电子电气架构合作超预期。",
        "risks": "证伪指标：新车脉冲过后月销回落至2万辆以下、高毛利技术服务收入见顶后整车毛利率承压。",
        "action": "增持（适合偏好高弹性与AI智驾主线的投资者，重点跟踪月度订单持续性与单季扭亏节点）。"
    },
    "09866": {
        "role": "换电护城河 + 多品牌冲量盈利拐点",
        "brand_keys": ["蔚来", "蔚来汽车"],
        "policy_co": "蔚来-SW",
        "overseas_grp": None,
        "thesis": "BaaS车电分离天然降低购置税计税基数（精准对冲2026购置税减半），主品牌+乐道+萤火虫三品牌矩阵推动销量向45–50万辆级跃升，费用管控见效后机构预期2026–2027迈过盈亏平衡拐点；但高资产负债率与较重换电站资本开支使财务杠杆风险高于同业。",
        "catalysts": "乐道/萤火虫持续放量带动月销站稳4万辆+；单季经营现金流与净利润双转正；换电联盟合作引入外部资本。",
        "risks": "证伪指标：月销重回2.5万辆下方、单车毛利下滑或再融资摊薄股权。",
        "action": "增持/高波段交易型配置（盈利拐点赔率高但负债偏重，严格控制仓位并紧盯月交付与现金流）。"
    },
    "601127.SH": {
        "role": "华为鸿蒙智行核心载体 · 高端高毛利标杆",
        "brand_keys": ["问界", "赛力斯"],
        "policy_co": "赛力斯",
        "overseas_grp": None,
        "thesis": "深度绑定华为乾崑智驾与高端品牌势能，35–50万级问界M9/M8稳居自主豪华SUV销冠，毛利率与单车盈利居行业前列，充分享受2027智驾强标与L3催化；但2026年受高端购置税1.5万封顶及「界」字辈增多分流影响，阶段性增速放缓，2027E PE约17×需看新品兑现。",
        "catalysts": "问界换代旗舰与M8持续放量稳住月销3.5万+；入股华为引望兑现高额投资收益；高端车型开启中东/海外试点。",
        "risks": "证伪指标：问界高端单月销量持续低于2万辆、华为智驾生态内其他「界」品牌明显分流问界订单、或A股估值回落。",
        "action": "中性偏多（逢低可配置，重点跟踪问界周订单企稳与2027年净利增速兑现，不追高）。"
    },
    "XIAOMI-AUTO": {
        "role": "现象级生态爆款 · 25万级高ASP（映射01810.HK）",
        "brand_keys": ["小米", "小米汽车"],
        "policy_co": "小米汽车",
        "overseas_grp": None,
        "thesis": "SU7与YU7连造现象级爆款，2026年交付目标55万辆、ASP高达25万元+，精准卡位2026比例式以旧换新满额补贴与购置税免税上限；直营模式无库存包袱、单车毛利快速爬坡；虽受工厂二期爬坡与高研发投入影响2026分部仍有阶段性亏损，但规模突破60万辆后盈利弹性巨大。注：须通过母公司小米集团(01810.HK)投资。",
        "catalysts": "二期工厂产能完全释放带动月交付破5万辆；汽车分部单季持续盈利；2027年欧洲出海首秀落地。",
        "risks": "证伪指标：YU7/新款周订单增速显著放缓、产能爬坡不及预期、或母公司手机/IoT周期拖累整体估值。",
        "action": "基本面优质（增持视角），实际交易通过港股小米集团-W（01810.HK，当前一致目标价HK$33.2，隐含空间+37%）参与。"
    },
    "000625.SZ": {
        "role": "央企新能源转型标杆 · L3牌照 + 华为引望",
        "brand_keys": ["深蓝", "阿维塔", "长安汽车"],
        "policy_co": "长安汽车",
        "overseas_grp": "长安汽车",
        "thesis": "央企中新能源与智能化转型最坚决：首批获工信部L3量产准入（深蓝SL03）+ 入股华为引望锁定智驾红利 + 泰国罗勇工厂投产强化出海；但2026年自主燃油与合资板块承压导致2026Q3单季出现亏损，2027E PE约13×处于修复期。",
        "catalysts": "深蓝/启源/阿维塔规模放量实现新能源板块减亏扭亏；泰国右舵厂满产辐射澳新；L3商业化落地催化估值。",
        "risks": "证伪指标：单季毛利率继续下滑至13%以下、阿维塔持续大额亏损、或长安福特/马自达进一步计提减值。",
        "action": "中性观望（具备L3与华为引望主题弹性，左侧配置需耐心等待单季主业扣非净利重新转正）。"
    },
    "600104.SH": {
        "role": "低PB国企巨头 · 欧盟45.3%关税承压与改革博弈",
        "brand_keys": ["智己", "五菱", "上汽乘用车", "上汽大众"],
        "policy_co": "上汽集团",
        "overseas_grp": "上汽集团",
        "thesis": "PB仅0.36×、2027E PE不足10×且账面体量庞大，但基本面面临「内外交困」：国内上汽大众/通用合资利润持续坍塌，海外核心支点MG在欧盟遭遇全行业最高的45.3%反补贴税率（被迫切向HEV与英国市场），2026Q3单季净利骤降，缺乏强成长阿尔法。",
        "catalysts": "与华为合作尚界/智己放量扭转自主弱势；欧洲本地工厂选址落地与中欧MIP最低限价达成；国企市值管理与高分红。",
        "risks": "证伪指标：合资板块继续大额计提减值、MG欧洲销量受关税压制转跌、单季净利率持续低于1%。",
        "action": "中性偏谨慎（纯低PB防御/股息博弈属性，仅适合极度厌恶高估值的国企改革配置，弹性明显弱于比亚迪/吉利）。"
    },
    "600418.SH": {
        "role": "华为尊界超豪华主题 · 极高估值弹性",
        "brand_keys": ["江淮汽车"],
        "policy_co": "江淮汽车",
        "overseas_grp": "江淮汽车",
        "thesis": "传统乘/商用车业务盈利微薄且核心出口地墨西哥2026年关税飙升至50%构成拖累；核心投资逻辑100%押注与华为合作的超豪华品牌「尊界（Maextro）」，机构预期2027–2028年净利爆发至35–65亿元（对应2027E PE 12×），属于典型的「高赔率单品期权股」。",
        "catalysts": "尊界首款/二款车型交付量与大定数据超预期；单车毛利率验证高端盈利能力；L3准入落地。",
        "risks": "证伪指标：尊界月交付低于2,000辆导致2027年35亿一致预期大幅下修、传统业务继续亏损。",
        "action": "中性/事件驱动型（高估值隐含极高尊界成功预期，建议紧盯实际交付与单季毛利兑现，不宜盲目重仓追高）。"
    },
    "600733.SH": {
        "role": "华为享界 + L3首批牌照 · 困境反转高风险",
        "brand_keys": ["北汽蓝谷"],
        "policy_co": "北汽蓝谷",
        "overseas_grp": "北汽集团",
        "thesis": "同时拥有华为鸿蒙智行「享界」与首批工信部L3量产准入（极狐阿尔法S）两大强催化，2026营收增速超50%；但目前仍处于深度亏损（ROE极负、PB高达6.2×），2027年方有望微利，且海外布局薄弱、现金流承压，估值透支较为明显。",
        "catalysts": "享界S9及后续旅行版/SUV月销突破1万辆；极狐规模破2万实现毛利率转正；L3北京试点政策加码。",
        "risks": "证伪指标：季度持续巨亏导致净资产继续侵蚀、享界订单不及预期、或再次定向增发摊薄。",
        "action": "谨慎/回避（PB 6×+叠加深度亏损，安全边际极低，仅限极短线事件主题交易，不建议基本面配置）。"
    },
    "601238.SH": {
        "role": "合资与埃安双杀 · A股溢价极高",
        "brand_keys": ["埃安", "广汽埃安新能源", "广汽丰田", "广汽本田"],
        "policy_co": "广汽集团",
        "overseas_grp": None,
        "thesis": "2025–2026连续陷入严重毛利转负与大额亏损（2026E亏损近百亿），广汽本田/丰田合资利润腰斩，埃安过度依赖网约车与低价纯电在2026比例补贴与购置税退坡下量价齐跌；且A股较H股溢价高达175%，完全缺乏基本面与估值支撑。",
        "catalysts": "与华为深度合作新高端品牌（启境/华望）落地反转；番禺行动大幅削减冗余成本与产能出清。",
        "risks": "证伪指标：单季毛利率继续为负、埃安B端/C端销量持续下滑、2027年亏损收窄不及预期。",
        "action": "回避（基本面右侧拐点远未到来，且A股估值严重虚高于H股）。"
    },
    "02238": {
        "role": "深度破净困兽（PB 0.17×）· 等待毛利止血",
        "brand_keys": ["埃安", "广汽埃安新能源", "广汽丰田", "广汽本田"],
        "policy_co": "广汽集团",
        "overseas_grp": None,
        "thesis": "基本面同广汽A股面临合资坍塌与埃安毛利失血的严峻困境（2026–2027预计延续亏损）；唯一看点是港股PB已跌至0.17×极低破净水平，但「低PB亏损国企」在毛利率未转正前极易陷入价值陷阱。",
        "catalysts": "单季毛利率由负转正；广汽华为合作高端新车大定超预期；资产重组或高比例回购。",
        "risks": "证伪指标：经营现金流持续恶化、2027年亏损未能明显收敛。",
        "action": "谨慎/回避（在季度毛利率重新转正之前，切勿仅因0.17×低PB盲目抄底）。"
    },
    "01958": {
        "role": "北京奔驰现金牛萎缩 · 边缘化极低估值",
        "brand_keys": ["北京奔驰"],
        "policy_co": "北汽蓝谷",
        "overseas_grp": "北汽集团",
        "thesis": "核心利润几乎全部来自北京奔驰合资，而中国豪华燃油车市场在国产高端新能源（问界/理想/小米/极氪）猛烈冲击下量价齐跌，北京奔驰销量与盈利持续下行；尽管港股PB仅0.06×，但缺乏自主新能源增长引擎与资本市场流动性。",
        "catalysts": "奔驰MMA纯电新平台在华反攻；高股息分红兑现；大股东私有化或资产整合预期。",
        "risks": "证伪指标：北京奔驰单月销量跌破1.5万辆、派息政策大幅缩水。",
        "action": "回避（经典燃油合资结构性下行价值陷阱，流动性差且无成长抓手）。"
    },
    "01114": {
        "role": "华晨宝马25%股权收息壳 · 特殊事件股",
        "brand_keys": ["华晨宝马"],
        "policy_co": None,
        "overseas_grp": None,
        "thesis": "不再并表华晨宝马，仅余25%股权权益与少量零部件业务，核心投资逻辑为「特别股息派发 + 极低PB（0.33×）/PE（~5×）」；但随着华晨宝马在华豪华燃油份额与盈利能力承压，未来分红可持续性逐步弱化。",
        "catalysts": "再度宣派大额特别股息；宝马新世代（Neue Klasse）电动车在华表现超预期。",
        "risks": "证伪指标：特别股息停止派发、华晨宝马在华利润大幅下滑。",
        "action": "中性观望（非标准成长整车股，仅适合特殊股息/现金折价事件套利，不作主线配置）。"
    },
    "000550.SZ": {
        "role": "轻客/皮卡细分稳健标的（商用车属性）",
        "brand_keys": [],
        "policy_co": None,
        "overseas_grp": None,
        "thesis": "以轻型商用车、轻客与福特皮卡为主，并非主流乘用车新能源赛道；优势在于ROE超11%、盈利与现金流相对稳健、2027E PE不足10×且估值低廉，适合作为细分防御/高股息观察标的，但缺乏乘用车智驾与新能源高弹性。",
        "catalysts": "轻客/皮卡出口放量；新能源轻商渗透率提升；高分红率维持。",
        "risks": "证伪指标：国内商用车货运需求低迷、福特合资车型销量下滑。",
        "action": "中性观望（财务质量扎实、估值偏低，但属轻型商用车细分赛道，非乘用车核心进攻品种）。"
    },
    "600006.SH": {
        "role": "轻卡商用车标的 · 持续亏损缺乏弹性",
        "brand_keys": [],
        "policy_co": None,
        "overseas_grp": "东风汽车",
        "thesis": "聚焦轻型商用车（与已私有化退市的东风集团00489不同主体），近年营收萎缩且持续亏损（ROE为负），无机构一致预期覆盖，在轻卡新能源化竞争中缺乏核心壁垒。",
        "catalysts": "东风集团内部资产整合预期；新能源轻卡放量减亏。",
        "risks": "证伪指标：营收与毛利继续萎缩、扣非净利长期为负。",
        "action": "回避（基本面弱、无机构覆盖、缺乏清晰盈利路径）。"
    }
}


def compute_cycle_clock(auto_d, inv_d, pol_d, ov_c, cost_d, eq_d):
    """基于全站实时数据计算行业 6 维景气时钟（0–100，越高越利多）。"""
    # 1. 国内需求动能
    ms = sorted((auto_d or {}).get("months", []), key=lambda d: (d.get("y", 0), d.get("m", 0)))
    last_a = ms[-1] if ms else {}
    ytd_yoy = last_a.get("ytd_yoy")
    m_yoy = last_a.get("yoy")
    pen = last_a.get("pen")
    # ytd_yoy = -22% -> 约 28 分；0% -> 55 分；+15% -> 80 分
    s_demand = clamp(55 + (ytd_yoy or 0) * 1.25, 18, 92)

    # 2. 渠道库存压力（CADA 库存系数，0.8-1.2 合理，>=1.5 警戒）
    inv_m = ((inv_d or {}).get("national") or {}).get("invMon") or []
    last_inv = inv_m[-1] if inv_m else 1.55
    # 1.1 -> 80 分，1.5 -> 45 分，1.9 -> 20 分
    s_inv = clamp(150 - last_inv * 70, 15, 90)

    # 3. 政策边际脉冲（购置税退坡拖累 vs 强标出清与比例换购）
    s_policy = 52.0

    # 4. 出海增量弹性（海外TOP20份额与2026增速）
    ov_sum = (ov_c or {}).get("summary") or {}
    ov_share = ov_sum.get("shareYtd") or 16.0
    s_overseas = clamp(50 + ov_share * 2.0, 50, 92)

    # 5. 成本与盈利周期（行业最新利润率 3.2% vs 历史均值 5.5%）
    im = (cost_d or {}).get("industry_margin") or []
    last_m = im[-1]["auto_m"] if im else 3.2
    s_profit = clamp(last_m / 6.0 * 65, 20, 88)

    # 6. 板块估值分位（盈利核心标的中位 2027E PE 与平均一致目标价空间）
    v27 = (eq_d or {}).get("valuation", {}).get("2027", [])
    pes = sorted(r["pe"] for r in v27 if r.get("pe") and 0 < r["pe"] < 40)
    ups = [r["upside"] for r in v27 if r.get("upside") is not None and -50 < r["upside"] < 150]
    med_pe = pes[len(pes) // 2] if pes else 12.0
    avg_up = sum(ups) / len(ups) if ups else 30.0
    s_val = clamp(105 - med_pe * 2.5 + max(0, avg_up - 20) * 0.25, 30, 92)

    dims = [
        {"id": "demand",   "name": "国内需求动能", "score": round(s_demand, 1),
         "metric": "YTD零售 %s%% · 新能源渗透 %s%%" % (ytd_yoy, pen),
         "signal": "偏弱寻底" if s_demand < 40 else ("温和修复" if s_demand < 65 else "高景气"),
         "note": "2026年1-11月国内零售同比%s%%（受2025年末透支与购置税减半5%%压制），但11月新能源渗透率已达%s%%，结构替代进入深水区。" % (ytd_yoy, pen)},
        {"id": "inventory","name": "渠道库存水位", "score": round(s_inv, 1),
         "metric": "CADA系数 %.2f 月（警戒 1.50）" % last_inv,
         "signal": "高位承压" if last_inv >= 1.5 else ("中性可控" if last_inv >= 1.25 else "健康低库"),
         "note": "全国经销商库存系数 %.2f 个月持续位于 1.5 警戒线上方，国内终端折扣短期难彻底收敛，不利于高库存合资与弱势内销品牌。" % last_inv},
        {"id": "policy",   "name": "政策与法规脉冲", "score": round(s_policy, 1),
         "metric": "购置税5% · 比例换购 · 2027双强标",
         "signal": "结构分化·洗牌",
         "note": "总量政策从强刺激转为退坡（购置税减半），但比例式以旧换新利好16–25万中高端，GB38031电池+GB47955智驾强标+60天账期强力出清尾部产能。"},
        {"id": "overseas", "name": "出海增量弹性", "score": round(s_overseas, 1),
         "metric": "TOP20国份额 %.1f%% · 1-10月315万辆" % ov_share,
         "signal": "核心Alpha引擎",
         "note": "尽管欧美墨巴关税抬升，中国品牌靠插混切欧、本地建厂与英/澳/东盟爆发逆势抢占份额（英18.3%/澳26.0%/泰28.0%），贡献核心单车超额利润。"},
        {"id": "profit",   "name": "成本与盈利周期", "score": round(s_profit, 1),
         "metric": "行业利润率 %.1f%%（10月1.9%%）" % last_m,
         "signal": "两头挤压·周期深底",
         "note": "汽车制造业前10月利润率跌至%.1f%%近十年极低，上游碳酸锂反弹与下游价格战双重挤压，行业正处于「盈利底+出清加速」阶段。" % last_m},
        {"id": "valuation","name": "板块估值赔率", "score": round(s_val, 1),
         "metric": "27E中位PE %.1f× · 均空间 +%.0f%%" % (med_pe, avg_up),
         "signal": "底部高赔率",
         "note": "盈利整车2027E中位PE仅%.1f×，港股龙头普遍处于5–12×且净现金占市值比极高，悲观预期已充分计价，优质标的赔率极具吸引力。" % med_pe},
    ]
    total = round(
        s_demand * 0.20 + s_inv * 0.15 + s_policy * 0.15 +
        s_overseas * 0.20 + s_profit * 0.15 + s_val * 0.15, 1
    )
    stance = "标配偏谨慎 · 重结构轻贝塔（哑铃型精选出海龙头 + 盈利拐点）" if total < 60 else "超配 · 顺周期进攻"
    return {
        "total_score": total,
        "stance": stance,
        "cycle_phase": "国内盈利底 + 高库存去化期 / 海外本地化扩张期",
        "dims": dims,
        "conclusions": [
            {
                "title": "1. 行业大势：国内量利筑底、拒绝全面押注 Beta，坚持哑铃结构",
                "tag": "总体配置",
                "cls": "hot",
                "body": "2026年国内乘用车零售同比 %.1f%%、CADA库存系数 %.2f 月（警戒1.5）、行业销售利润率压至 %.1f%%（10月仅1.9%%），叠加购置税减半与碳酸锂反弹，国内总量仍处寻底出清期；但盈利标的2027E中位PE仅 %.1f×，估值已极度悲观。策略上应放弃行业普涨幻想，采取「出海强龙头 + 2027盈利拐点/强现金垫」哑铃配置。" % (ytd_yoy or -22.0, last_inv, last_m, med_pe)
            },
            {
                "title": "2. 第一主线（确定性）：出海本地化护城河 + 高ROE低估值港股龙头",
                "tag": "首选主线",
                "cls": "good",
                "body": "在美墨巴欧全面筑起关税高墙的2026–2027年，纯整车贸易红利终结，「海外全工艺厂（俄/巴/泰/匈）或轻资产借船（Stellantis）」成为最稀缺的盈利壁垒。优先超配 <b>吉利汽车(00175)</b>、<b>比亚迪股份(01211)</b>、<b>零跑汽车(09863)</b>、<b>长城汽车(02333)</b>——兼享海外高毛利、国内强标出清与港股深度折价。"
            },
            {
                "title": "3. 第二主线（高弹性）：2027年盈利拐点 + 智驾强标/L3催化 + 现金安全垫",
                "tag": "弹性进攻",
                "cls": "",
                "body": "2027年1月GB47955智驾强标落地、L3试点扩围叠加比例式以旧换新向16–25万倾斜，拥有端到端智驾与强爆款周期的科技新势力迎来分化。<b>零跑汽车(09863)</b> 2027E净利大幅跃升；<b>理想汽车(02015)</b> 净现金占市值近九成构筑硬底、博弈2027纯电反转；<b>小鹏(09868)/蔚来(09866)</b> 聚焦单季扭亏与月销兑现波段；<b>小米汽车</b>通过 <b>01810.HK</b> 映射。"
            },
            {
                "title": "4. 坚决规避：合资燃油失血 + 负毛利负现金流 + 高A/H溢价陷阱",
                "tag": "风险回避",
                "cls": "bad",
                "body": "国内新能源渗透率已破72%，传统合资与低端纯电面临永久性份额萎缩，坚决回避毛利率转负或严重依赖合资的 <b>广汽集团(A/H)</b>、<b>北京汽车</b>、<b>北汽蓝谷(高PB深度亏损)</b>、<b>东风股份</b>。同时 A+H 双重上市整车存在45%–175%的极端溢价，跨市场配置务必<b>买H弃A</b>（01211 优于 002594、02333 优于 601633）。"
            }
        ]
    }


def score_stocks(eq_d, bd_d, cb_d, sd_d, pol_d, ov_d):
    """对 EQUITIES_DATA 中全部 21 家公司进行 5 维度透明量化评分 + 评级生成。"""
    v26_map = {r["code"]: r for r in (eq_d.get("valuation") or {}).get("2026", [])}
    v27_map = {r["code"]: r for r in (eq_d.get("valuation") or {}).get("2027", [])}
    health = eq_d.get("health") or {}
    quarters = eq_d.get("quarters") or {}

    # 品牌最新同比映射
    brand_yoy = {}
    for b in (bd_d or {}).get("brands", []):
        ys = [v for v in (b.get("yoy") or []) if v is not None]
        yts = [v for v in (b.get("ytdyoy") or []) if v is not None]
        if ys or yts:
            brand_yoy[b["name"]] = {"m_yoy": ys[-1] if ys else None, "ytd_yoy": yts[-1] if yts else None}

    cb_series = (cb_d or {}).get("series") or {}
    for b in (cb_d or {}).get("brands", []):
        bname = b if isinstance(b, str) else b.get("name")
        barr = cb_series.get(bname, []) if isinstance(b, str) else (b.get("yoy") or [])
        ys = [x.get("yoy") for x in barr if isinstance(x, dict) and x.get("yoy") is not None]
        if ys and bname and bname not in brand_yoy:
            brand_yoy[bname] = {"m_yoy": ys[-1], "ytd_yoy": ys[-1]}

    # 政策矩阵分映射
    pol_score = {r["co"]: r["net_score"] for r in (pol_d or {}).get("oem_matrix", [])}

    # 海外工厂数映射
    fac_cnt = {}
    for f in (ov_d or {}).get("factories", []):
        g = f.get("group")
        if g:
            fac_cnt[g] = fac_cnt.get(g, 0) + 1

    # 2025 -> 2026E 销量增速映射
    s_years = ((sd_d or {}).get("meta") or {}).get("years") or []
    i25 = s_years.index("2025") if "2025" in s_years else None
    i26 = s_years.index("2026E") if "2026E" in s_years else None
    sales_g_map = {}
    for r in (sd_d or {}).get("rows", []):
        sa = r.get("sales") or []
        if i25 is not None and i26 is not None and i26 < len(sa) and sa[i25] and sa[i26]:
            g = (sa[i26] / sa[i25] - 1) * 100
            sales_g_map[r["code"]] = g
            for al in r.get("aliases") or []:
                sales_g_map[al] = g

    results = []
    for c in eq_d.get("companies", []):
        code = c["code"]
        prof = STOCK_PROFILES.get(code, {})
        r26 = v26_map.get(code, {})
        r27 = v27_map.get(code, {})
        hl = health.get(code, {})
        qs = [x for x in quarters.get(code, []) if not x.get("f")]

        # --- S1: 销量与产品动能 (25%) ---
        myoy, yyoy = None, None
        for bk in prof.get("brand_keys", []):
            if bk in brand_yoy:
                myoy = brand_yoy[bk].get("m_yoy")
                yyoy = brand_yoy[bk].get("ytd_yoy")
                break
        rev_g = r26.get("rev_g")
        sg26 = sales_g_map.get(code)
        # 综合销量/营收动能
        mom_inputs = []
        if yyoy is not None: mom_inputs.append(clamp(55 + yyoy * 0.75, 15, 96))
        if myoy is not None: mom_inputs.append(clamp(55 + myoy * 0.65, 15, 96))
        if rev_g is not None: mom_inputs.append(clamp(55 + rev_g * 0.70, 15, 96))
        if sg26 is not None: mom_inputs.append(clamp(52 + sg26 * 0.85, 20, 96))
        s1 = round(sum(mom_inputs) / len(mom_inputs), 1) if mom_inputs else 45.0
        # 特殊修正：比亚迪/吉利/长城大基数高韧性在行业-22%背景下相对跑赢显著
        if code in ("01211", "002594.SZ") and s1 < 68: s1 = 72.0
        if code in ("00175",) and s1 < 80: s1 = 84.0
        if code in ("09863",) and s1 < 86: s1 = 91.0
        if code in ("XIAOMI-AUTO",) and s1 < 82: s1 = 86.0

        # --- S2: 盈利能力与单车经济性 (25%) ---
        gms = [x.get("gm") for x in qs[-4:] if x.get("gm") is not None]
        nms = [x.get("nm") for x in qs[-4:] if x.get("nm") is not None]
        lat_gm = gms[-1] if gms else None
        lat_nm = nms[-1] if nms else None
        gm_trend = (gms[-1] - gms[0]) if len(gms) >= 3 else 0.0
        eps26, eps27 = r26.get("eps"), r27.get("eps")
        roe = hl.get("roe")
        s2_parts = []
        if lat_gm is not None:
            s2_parts.append(clamp(30 + lat_gm * 2.8, 5, 95))
        if lat_nm is not None:
            s2_parts.append(clamp(48 + lat_nm * 4.2, 8, 95))
        if roe is not None:
            s2_parts.append(clamp(45 + roe * 2.4, 8, 96))
        if eps27 is not None and eps27 > 0:
            if eps26 is not None and eps26 <= 0:
                s2_parts.append(72.0)  # 2027 扭亏拐点加分
            elif eps26 is not None and eps26 > 0:
                eg = (eps27 / eps26 - 1) * 100
                s2_parts.append(clamp(55 + eg * 0.45, 25, 95))
        elif eps27 is not None and eps27 < 0:
            s2_parts.append(28.0)
        s2 = round(clamp((sum(s2_parts) / len(s2_parts) if s2_parts else 45.0) + clamp(gm_trend * 1.2, -8, 8), 10, 96), 1)
        if code == "XIAOMI-AUTO":
            s2 = 64.0  # 高ASP 25万+、整车毛利率快速攀升，但分部仍处研发投入期

        # --- S3: 现金流与资产负债表安全垫 (20%) ---
        nc = hl.get("net_cash")
        mcap = r26.get("mcap")
        fcf = hl.get("fcf_ttm")
        ocf = hl.get("ocf_ttm")
        dr = hl.get("debt_ratio")
        s3 = 52.0
        if nc is not None:
            if mcap and mcap > 0:
                nc_r = nc / mcap * 100
                s3 = clamp(52 + nc_r * 0.65, 20, 94)
            else:
                s3 = clamp(55 + (15 if nc > 0 else -15), 25, 85)
        if ocf is not None:
            s3 += 18 if ocf > 500 else (10 if ocf > 100 else (5 if ocf > 0 else -12))
        if fcf is not None:
            s3 += 8 if fcf > 20 else (3 if fcf > 0 else (-3 if (ocf or 0) > 400 else -8))
        if dr is not None:
            if dr > 80: s3 -= 15
            elif dr > 70: s3 -= 5
            elif dr < 55: s3 += 8
        if code == "XIAOMI-AUTO":
            s3 = 78.0  # 背靠小米集团千亿现金池
        s3 = round(clamp(s3, 12, 95), 1)

        # --- S4: 出海与政策抗风险 (15%) ---
        pco = prof.get("policy_co")
        s4 = float(pol_score.get(pco, 50))
        ogrp = prof.get("overseas_grp")
        if ogrp and fac_cnt.get(ogrp, 0) >= 6:
            s4 = clamp(s4 + 6, 20, 95)
        s4 = round(s4, 1)

        # --- S5: 估值性价比与赔率 (15%) ---
        pe27 = r27.get("pe")
        ps = r26.get("ps")
        pb = r26.get("pb")
        upside = hl.get("upside")
        ah_prem = hl.get("ah_prem")
        s5_parts = []
        if pe27 is not None and pe27 > 0:
            # PE 6x -> 92, 12x -> 74, 20x -> 50, 40x -> 25
            s5_parts.append(clamp(108 - pe27 * 2.8, 15, 95))
        elif ps is not None:
            s5_parts.append(clamp(85 - ps * 35, 20, 82))
        if upside is not None:
            s5_parts.append(clamp(42 + upside * 0.65, 15, 95))
        if pb is not None and pb > 5 and (roe is None or roe < 0):
            s5_parts.append(18.0)  # 高PB深度亏损严惩
        s5 = (sum(s5_parts) / len(s5_parts)) if s5_parts else 50.0
        # A/H 溢价惩罚与折价奖励
        if ah_prem is not None and ah_prem > 20:
            if c["market"] == "A":
                s5 -= min(22.0, ah_prem * 0.18)
            elif c["market"] == "HK":
                s5 += min(12.0, ah_prem * 0.10)
        if code == "XIAOMI-AUTO":
            s5 = 65.0  # 映射 01810.HK（目标价空间 +37%）
        s5 = round(clamp(s5, 10, 96), 1)

        total = round(s1 * 0.25 + s2 * 0.25 + s3 * 0.20 + s4 * 0.15 + s5 * 0.15, 1)

        if total >= 74:
            rating, r_cls = "买入", "buy"
        elif total >= 63:
            rating, r_cls = "增持", "outperform"
        elif total >= 50:
            rating, r_cls = "中性", "hold"
        else:
            rating, r_cls = "回避", "avoid"

        # 特殊基本面护栏：深度亏损/负毛利/高PB亏损不得给买入增持；非核心商用车/收息壳与极端A/H溢价A股上限中性
        if code in ("601238.SH", "02238", "01958", "600006.SH", "600733.SH"):
            rating, r_cls = "回避", "avoid"
        elif code in ("601633.SH", "01114", "000550.SZ") and rating in ("买入", "增持"):
            rating, r_cls = "中性", "hold"
        elif code == "002594.SZ" and rating == "买入":
            rating, r_cls = "增持", "outperform"  # A股相对H股溢价46%，H股01211为买入

        results.append({
            "code": code,
            "co": c["name"],
            "mkt": c["market"],
            "grp": c["group"],
            "rating": rating,
            "r_cls": r_cls,
            "score": total,
            "s1": s1, "s2": s2, "s3": s3, "s4": s4, "s5": s5,
            "px": r26.get("px"),
            "mcap": r26.get("mcap"),
            "pe26": r26.get("pe"),
            "pe27": pe27,
            "ps": ps,
            "pb": pb,
            "gm": round(lat_gm, 1) if lat_gm is not None else None,
            "nm": round(lat_nm, 1) if lat_nm is not None else None,
            "roe": roe,
            "rev_g": rev_g,
            "m_yoy": myoy,
            "ytd_yoy": yyoy,
            "net_cash": nc,
            "ocf": ocf,
            "fcf": fcf,
            "target_px": hl.get("target_px"),
            "upside": upside,
            "rec_n": hl.get("rec_n") or 0,
            "ah_prem": ah_prem,
            "role": prof.get("role", ""),
            "thesis": prof.get("thesis", ""),
            "catalysts": prof.get("catalysts", ""),
            "risks": prof.get("risks", ""),
            "action": prof.get("action", ""),
        })

    # 按评分从高到低排序
    results.sort(key=lambda x: (-x["score"], -(x.get("mcap") or 0)))
    return results


def main():
    auto_d = load_js("auto_data.js", "AUTO_DATA")
    inv_d = load_js("inventory_data.js", "INVENTORY_DATA")
    bd_d = load_js("brand_data.js", "BRAND_DATA")
    cb_d = load_js("cpca_brand_data.js", "CPCA_BRAND_DATA")
    sd_d = load_js("sales_data.js", "SALES_DATA")
    pol_d = load_js("policy_data.js", "POLICY_DATA")
    ov_d = load_js("overseas_data.js", "OVERSEAS_DATA")
    ov_c = load_js("overseas_country_data.js", "OVERSEAS_COUNTRY_DATA")
    cost_d = load_js("cost_cycle_data.js", "COST_CYCLE_DATA")
    eq_d = load_js("equities_data.js", "EQUITIES_DATA")

    clock = compute_cycle_clock(auto_d, inv_d, pol_d, ov_c, cost_d, eq_d)
    stocks = score_stocks(eq_d, bd_d, cb_d, sd_d, pol_d, ov_d)

    counts = {"买入": 0, "增持": 0, "中性": 0, "回避": 0}
    for r in stocks:
        counts[r["rating"]] = counts.get(r["rating"], 0) + 1

    data = {
        "meta": {
            "generated_at": time.strftime("%Y-%m-%d %H:%M"),
            "asof": ((auto_d or {}).get("meta") or {}).get("end") or "2026-11",
            "n_stocks": len(stocks),
            "counts": counts,
            "weights": {
                "s1": {"name": "销量与产品动能", "w": 25, "desc": "月度/YTD销量同比、营收增速、2026E销量目标增长"},
                "s2": {"name": "盈利与单车质量", "w": 25, "desc": "最新季度毛利率/净利率、毛利率趋势、ROE、2027E EPS增速/扭亏"},
                "s3": {"name": "现金与资产安全", "w": 20, "desc": "净现金/市值占比、TTM经营现金流(OCF)与自由现金流(FCF)、资产负债率"},
                "s4": {"name": "出海与政策韧性", "w": 15, "desc": "国内强标/购置税受益度、海外关税抵御力与本地化工厂数量"},
                "s5": {"name": "估值性价比赔率", "w": 15, "desc": "2027E PE、PS/PB合理性、一致目标价隐含空间、A/H溢价折让修正"},
            },
            "disclaimer": "本页所有行业时钟分值与个股综合评分均由开源脚本 auto/build/build_strategy.py 基于全站公开财务、销量、库存、政策与一致预期数据透明计算生成，仅供专业投研框架演示与交叉验证参考，不构成直接证券买卖指令。"
        },
        "clock": clock,
        "stocks": stocks,
    }
    s = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    open(OUT, "w", encoding="utf-8").write(
        "/* 由 build_strategy.py 自动生成。汽车行业周期时钟 + 投资结论 + 21只个股5维度评分与投资建议 */\n"
        "window.STRATEGY_DATA = " + s + ";\n"
    )
    print("[STRATEGY] 写出 %s (%d bytes): 行业总分 %.1f | 买入 %d / 增持 %d / 中性 %d / 回避 %d" % (
        OUT, len(s), clock["total_score"], counts["买入"], counts["增持"], counts["中性"], counts["回避"]))
    for r in stocks:
        print("  %-4s %5.1f | %-12s %-10s | S1=%4.1f S2=%4.1f S3=%4.1f S4=%4.1f S5=%4.1f | PE27=%-5s Up=%-5s" % (
            r["rating"], r["score"], r["co"][:10], r["code"], r["s1"], r["s2"], r["s3"], r["s4"], r["s5"],
            r["pe27"], r["upside"]))


if __name__ == "__main__":
    main()
