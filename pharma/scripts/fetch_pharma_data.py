# -*- coding: utf-8 -*-
"""
医药板块研究终端 v2.0 · 公开行情/财报/一致预期/全球对标数据抓取器
数据来源（100% 免费公开源，可复算）：
  1. 腾讯财经行情 API (qt.gtimg.cn) & 前复权日K (web.ifzq.gtimg.cn)：
     实时价格、涨跌幅、总市值、PE/PB/股息率、近2年前复权K线及1M/3M/1Y/2Y真实收益率
  2. 东方财富 F10 财报接口 (emweb.securities.eastmoney.com & datacenter-web.eastmoney.com)：
     A股三季报/年报 + 港股中报/年报：真实毛利率、净利率、ROE、研发费用率、销售费用率、
     经营现金流、收现比、应收账款周转天数(DSO)、资产负债率、现金与有息负债、净现金与EV
  3. 东方财富券商一致预期 (RPT_WEB_RESPREDICT)：
     覆盖券商家数、买入/增持评级、FY2025A/26E/27E/28E EPS、目标价区间
  4. Yahoo Finance Chart API (query1.finance.yahoo.com)：
     美国生物科技ETF(XBI/IBB)、美债10Y收益率(^TNX)、全球医药/器械/CXO龙头(LLY/NVO/AZN/MRK/ISRG/TMO等)

输出：pharma/data/live_market_financials.json
"""
import json, os, re, sys, time, math, ssl, urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.normpath(os.path.join(HERE, '..', 'data'))
OUT_PATH = os.path.join(DATA_DIR, 'live_market_financials.json')
CTX = ssl._create_unverified_context()
CST = timezone(timedelta(hours=8))
TODAY = datetime.now(CST).strftime('%Y-%m-%d')

# ==============================================================================
# 70 家核心基准公司清单（完整覆盖医药行业 11 大可投资子赛道，杜绝“1家公司代表一个行业”）
# tuple: (name, std_code, subsector, sub_role)
# ==============================================================================
CORE_UNIVERSE = [
    # 1. 创新药 · Biotech (11家)
    ('百济神州', '688235.SH', '创新药·Biotech', '全球化血液瘤/实体瘤龙头'),
    ('信达生物', '01801.HK', '创新药·Biotech', '肿瘤+代谢(玛仕度肽)+自免商业化龙头'),
    ('科伦博泰生物', '06990.HK', '创新药·Biotech', 'TROP2 ADC(默沙东合作)平台龙头'),
    ('百利天恒', '688506.SH', '创新药·Biotech', 'EGFR/HER3双抗ADC(BMS 84亿美元BD)'),
    ('康方生物', '09926.HK', '创新药·Biotech', 'PD-1/VEGF双抗依沃西头对头K药'),
    ('荣昌生物', '688331.SH', '创新药·Biotech', '自免泰它西普+HER2 ADC商业化'),
    ('诺诚健华', '688428.SH', '创新药·Biotech', '奥布替尼血液瘤+自免管线'),
    ('三生制药', '01530.HK', '创新药·Biotech', '特比澳现金牛+PD-1/VEGF双抗出海'),
    ('迪哲医药', '688192.SH', '创新药·Biotech', '源头创新舒沃替尼/戈利昔替尼'),
    ('康诺亚', '02162.HK', '创新药·Biotech', 'IL-4R自免新锐+ADC/双抗出海'),
    ('亚盛医药', '06855.HK', '创新药·Biotech', '细胞凋亡(Bcl-2/BCR-ABL)武田合作'),

    # 2. 创新转型大药企 · Pharma (10家)
    ('恒瑞医药', '600276.SH', '创新转型Pharma', '国内创新药一哥·肿瘤/代谢/自免全矩阵'),
    ('翰森制药', '03692.HK', '创新转型Pharma', '创新占比超75%·ADC/GLP-1密集BD出海'),
    ('中国生物制药', '01177.HK', '创新转型Pharma', '正大天晴·集采基本出清+创新管线兑现'),
    ('石药集团', '01093.HK', '创新转型Pharma', '现金流稳健·高股息+EGFR/ROR1 ADC出海'),
    ('海思科', '002653.SZ', '创新转型Pharma', '麻醉镇痛(环泊酚)放量+创新药转型'),
    ('艾力斯', '688578.SH', '创新转型Pharma', '伏美替尼三代EGFR-TKI高速放量现金牛'),
    ('信立泰', '002294.SZ', '创新转型Pharma', '慢病心血管创新管线(信立坦/S086)转型'),
    ('科伦药业', '002422.SZ', '创新转型Pharma', '输液现金牛+抗生素中间体+控股科伦博泰'),
    ('华东医药', '000963.SZ', '创新转型Pharma', '医药工业+商业+医美+GLP-1/ADC管线'),
    ('复星医药', '600196.SH', '创新转型Pharma', '制药+器械+复宏汉霖生物类似药出海'),

    # 3. CXO与科研服务 (7家)
    ('药明康德', '603259.SH', 'CXO', '全球一体化CRDMO+多肽TIDES绝对龙头'),
    ('药明生物', '02269.HK', 'CXO', '全球生物药CDMO龙头·新增项目数回暖'),
    ('药明合联', '02268.HK', 'CXO', '全球ADC/XDC偶联药物CDMO高成长龙头'),
    ('康龙化成', '300759.SZ', 'CXO', '实验室服务+CMC一体化·海外客户占比高'),
    ('凯莱英', '002821.SZ', 'CXO', '小分子+多肽/寡核苷酸CDMO龙头'),
    ('泰格医药', '300347.SZ', 'CXO', '国内临床CRO龙头·高度敏感于投融资周期'),
    ('昭衍新药', '603127.SH', 'CXO', '安评龙头·强周期对标实验猴与新药IND'),

    # 4. 医疗器械 (8家：设备+IVD+高值耗材+家用)
    ('迈瑞医疗', '300760.SZ', '医疗器械', '医疗设备+IVD+超声出海平台绝对龙头'),
    ('联影医疗', '688271.SH', '医疗器械', '高端影像设备(CT/MR/PET-CT)国产替代'),
    ('惠泰医疗', '688617.SH', '医疗器械', '电生理与血管介入高值耗材(迈瑞赋能)'),
    ('新产业', '300832.SZ', '医疗器械', '化学发光IVD出海与高速机装机龙头'),
    ('安图生物', '603658.SH', '医疗器械', 'IVD化学发光+流水线+微生物综合龙头'),
    ('南微医学', '688029.SH', '医疗器械', '内镜诊疗耗材出海+海外毛利率领先'),
    ('鱼跃医疗', '002223.SZ', '医疗器械', '家用器械(呼吸机/CGM血糖)品牌现金牛'),
    ('威高股份', '01066.HK', '医疗器械', '医院基础耗材+介入/骨科出清低估值'),

    # 5. 品牌中药与OTC (6家)
    ('云南白药', '000538.SZ', '品牌中药', '伤科/牙膏消费品底盘+高分红低波动'),
    ('片仔癀', '600436.SH', '品牌中药', '稀缺绝密配方·提价与天然牛黄成本博弈'),
    ('华润三九', '000999.SZ', '品牌中药', 'CHC品牌OTC整合龙头·并购昆药/天士力'),
    ('东阿阿胶', '000423.SZ', '品牌中药', '华润赋能·渠道出清后高ROE高分红成长'),
    ('同仁堂', '600085.SH', '品牌中药', '百年老字号·安宫牛黄丸核心心脑血管大单品'),
    ('济川药业', '600566.SH', '品牌中药', '儿科/消化/呼吸现金牛·高账面现金高股息'),

    # 6. 血制品 (4家)
    ('天坛生物', '600161.SH', '血制品', '国药系血制品龙头·采浆量与新浆站第一'),
    ('上海莱士', '002252.SZ', '血制品', '海尔入主+基立福白蛋白代理·吨浆效率高'),
    ('华兰生物', '002007.SZ', '血制品', '血制品稳健+流感疫苗弹性'),
    ('派林生物', '000403.SZ', '血制品', '陕煤入主赋能·采浆量增速领先梯队'),

    # 7. 医疗服务与消费医疗 (6家)
    ('爱尔眼科', '300015.SZ', '医疗服务与消费医疗', '全球最大眼科连锁·屈光/白内障周期修复'),
    ('通策医疗', '600763.SH', '医疗服务与消费医疗', '口腔医疗连锁龙头·种植牙集采后以量补价'),
    ('海吉亚医疗', '06078.HK', '医疗服务与消费医疗', '肿瘤专科医院连锁·自建+并购爬坡'),
    ('固生堂', '02273.HK', '医疗服务与消费医疗', '中医连锁诊疗龙头·轻资产名医复制'),
    ('爱美客', '300896.SZ', '医疗服务与消费医疗', '医美注射针剂龙头·高毛利+新品管线'),
    ('巨子生物', '02367.HK', '医疗服务与消费医疗', '重组胶原蛋白功效护肤+医美三类械成长'),

    # 8. 医药商业与连锁药店 (5家)
    ('国药控股', '01099.HK', '医药商业与药店', '全国药品分销龙头·低PE低PB高股息'),
    ('上海医药', '601607.SH', '医药商业与药店', '华东商业龙头+工业研发稳健分红'),
    ('益丰药房', '603939.SH', '医药商业与药店', '精细化管理标杆连锁药店·逆势市占扩张'),
    ('大参林', '603233.SH', '医药商业与药店', '华南连锁药店龙头·高毛利参茸与处方外流'),
    ('老百姓', '603883.SH', '医药商业与药店', '加盟+直营全国化连锁·门店出清后修复'),

    # 9. 疫苗 (4家)
    ('智飞生物', '300122.SZ', '疫苗', '默沙东HPV/带状疱疹代理+自研转型阵痛'),
    ('万泰生物', '603392.SH', '疫苗', '国产九价HPV获批预期+IVD底盘'),
    ('康泰生物', '300601.SZ', '疫苗', '四联苗/13价肺炎/人二倍体狂苗自研矩阵'),
    ('百克生物', '688276.SH', '疫苗', '国产带状疱疹疫苗+水痘疫苗龙头'),

    # 10. 原料药与特色制剂 (4家)
    ('新和成', '002001.SZ', '原料药与制剂', '维生素/营养品/蛋氨酸全球精细化工龙头'),
    ('华海药业', '600521.SH', '原料药与制剂', '沙坦普利原料药+美国仿制药制剂一体化'),
    ('川宁生物', '301301.SZ', '原料药与制剂', '抗生素中间体龙头+合成生物学拓展'),
    ('联邦制药', '03933.HK', '原料药与制剂', '胰岛素+中间体现金牛+三靶点GLP-1出海BD'),

    # 11. AI制药与医药电商 (5家：前沿科技与数字渠道专题)
    ('晶泰控股', '02228.HK', 'AI制药与电商', 'AI+机器人药物发现·DoveTree大额合作'),
    ('英矽智能', '03696.HK', 'AI制药与电商', 'AI驱动临床管线+礼来/复星大额BD合作'),
    ('剂泰科技', '07666.HK', 'AI制药与电商', 'AI纳米递送(LNP)与小分子精准制剂平台'),
    ('京东健康', '06618.HK', 'AI制药与电商', '线上医药零售与B2C医疗健康绝对龙头'),
    ('阿里健康', '00241.HK', 'AI制药与电商', '天猫医药平台+自营药房·盈利拐点兑现'),
]

GLOBAL_PEERS = [
    ('LLY', '礼来 Eli Lilly', 'GLP-1代谢/阿尔茨海默/肿瘤'),
    ('NVO', '诺和诺德 Novo Nordisk', 'GLP-1司美格鲁肽全球双寡头'),
    ('AZN', '阿斯利康 AstraZeneca', '肿瘤ADC/呼吸自免·中国BD大买家'),
    ('MRK', '默沙东 Merck', 'K药/ADC合作大买家(科伦博泰等)'),
    ('ABBV', '艾伯维 AbbVie', '自免(Skyrizi/Rinvoq)+ADC'),
    ('JNJ', '强生 Johnson & Johnson', '制药+高端器械综合锚'),
    ('ISRG', '直觉外科 Intuitive Surgical', '手术机器人全球器械估值锚'),
    ('TMO', '赛默飞 Thermo Fisher', '生命科学工具与CDMO全球锚'),
    ('REGN', '再生元 Regeneron', 'Biotech研发典范(Dupixent/Eylea)'),
]

MACRO_BENCHMARKS = [
    ('XBI', 'SPDR美股生物科技ETF (XBI)', 'XBI'),
    ('IBB', '纳斯达克生物科技ETF (IBB)', 'IBB'),
    ('^TNX', '美国10年期国债收益率(%)', '^TNX'),
    ('sh512010', 'A股医药ETF (512010)', '512010.SS'),
    ('sh512170', 'A股医疗ETF (512170)', '512170.SS'),
    ('sz159992', 'A股创新药ETF (159992)', '159992.SZ'),
    ('sh513120', '港股创新药ETF (513120)', '513120.SS'),
    ('sh560080', 'A股中药ETF (560080)', '560080.SS'),
    ('sh000300', '沪深300ETF (510300)', '510300.SS'),
]


def fnum(x):
    try:
        if x is None or x == '' or x == '-':
            return None
        v = float(x)
        return v if math.isfinite(v) else None
    except Exception:
        return None


def std_to_tx(std):
    num, mkt = std.split('.')
    return {'SH': 'sh', 'SZ': 'sz', 'HK': 'hk'}[mkt] + num


def std_to_em_secid(std):
    num, mkt = std.split('.')
    return {'SH': '1', 'SZ': '0', 'HK': '116'}[mkt] + '.' + num


def fetch_url(url, encoding='utf-8', retries=2, timeout=8):
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Connection': 'close',
    }
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers=headers)
            data = urllib.request.urlopen(req, timeout=timeout, context=CTX).read()
            return data.decode(encoding, 'ignore')
        except Exception:
            if i == retries - 1:
                return None
            time.sleep(0.25 * (i + 1))
    return None


def fetch_json(url, retries=2, timeout=8):
    txt = fetch_url(url, 'utf-8', retries=retries, timeout=timeout)
    if not txt:
        return None
    try:
        return json.loads(txt)
    except Exception:
        return None


def fetch_tencent_quotes(std_codes):
    """批量抓取腾讯行情：现价、当日涨跌、总市值、PE、PB、股息率(A股)。"""
    tx_map = {std_to_tx(c): c for c in std_codes}
    keys = list(tx_map.keys())
    out = {}
    for i in range(0, len(keys), 40):
        batch = keys[i:i + 40]
        txt = fetch_url('https://qt.gtimg.cn/q=' + ','.join(batch), encoding='gbk')
        if not txt:
            continue
        for line in txt.split(';'):
            m = re.search(r'v_([a-z]{2}\d{4,6})="([^"]*)"', line)
            if not m:
                continue
            tc, payload = m.group(1), m.group(2)
            std = tx_map.get(tc)
            if not std:
                continue
            f = payload.split('~')
            if len(f) < 48:
                continue
            mkt = std.split('.')[1]
            rec = {
                'price': fnum(f[3]),
                'chg_1d': fnum(f[32]),
                'mcap': fnum(f[45]),
                'ccy': 'HKD' if mkt == 'HK' else 'CNY',
            }
            if mkt in ('SH', 'SZ'):
                rec['pe_ttm'] = fnum(f[39])
                rec['pb'] = fnum(f[46])
                rec['pe_static'] = fnum(f[53]) if len(f) > 53 else None
                rec['div_yield'] = fnum(f[64]) if len(f) > 64 else None
            else:
                rec['pe_ttm'] = fnum(f[57]) if len(f) > 57 else fnum(f[39])
                rec['pb'] = fnum(f[58]) if len(f) > 58 else None
                rec['div_yield'] = fnum(f[47]) if len(f) > 47 else None
                # 港股 f[47] 若明显异常(>25) 则置空，由后续财报/分红校正
                if rec['div_yield'] is not None and (rec['div_yield'] < 0 or rec['div_yield'] > 25):
                    rec['div_yield'] = None
            out[std] = rec
        time.sleep(0.12)
    return out


def std_to_yf(std):
    num, mkt = std.split('.')
    if mkt == 'SH':
        return num + '.SS'
    if mkt == 'SZ':
        return num + '.SZ'
    if mkt == 'HK':
        return str(int(num)).zfill(4) + '.HK'
    return std


def fetch_yf_kline(std):
    """通过 Yahoo Finance 抓取近2年前复权周K线（稳定快速，无腾讯限流问题）。"""
    sym = std_to_yf(std)
    url = 'https://query1.finance.yahoo.com/v8/finance/chart/%s?range=2y&interval=1wk' % sym
    j = fetch_json(url, retries=2, timeout=10)
    if not j or not (j.get('chart') or {}).get('result'):
        return {}
    r = j['chart']['result'][0]
    ts = r.get('timestamp') or []
    q = ((r.get('indicators') or {}).get('quote') or [{}])[0]
    closes = q.get('close') or []
    vols = q.get('volume') or []
    pts = []
    for t, c, v in zip(ts, closes, vols):
        if c is not None and math.isfinite(c) and c > 0:
            dt = datetime.fromtimestamp(t, timezone.utc).strftime('%Y-%m-%d')
            pts.append([dt, round(float(c), 3), round(float(v or 0) / 100.0, 1)])
    if len(pts) < 4:
        return {}
    last_dt, last_px = pts[-1][0], pts[-1][1]

    def ret_w(w):
        idx = max(0, len(pts) - 1 - w)
        p0 = pts[idx][1]
        return round((last_px / p0 - 1) * 100, 1) if p0 > 0 else None

    pts_1y = pts[-53:] if len(pts) >= 53 else pts
    hi52 = max(x[1] for x in pts_1y)
    hi2y = max(x[1] for x in pts)
    lo2y = min(x[1] for x in pts)
    monthly = {}
    for dt, px, _ in pts_1y:
        monthly[dt[:7]] = px
    return {
        'chg_1m': ret_w(4),
        'chg_3m': ret_w(13),
        'chg_6m': ret_w(26),
        'chg_1y': ret_w(52) if len(pts) >= 45 else ret_w(len(pts) - 1),
        'chg_2y': round((last_px / pts[0][1] - 1) * 100, 1),
        'dd_52w': round((last_px / hi52 - 1) * 100, 1) if hi52 > 0 else 0.0,
        'px_pct_2y': round((last_px - lo2y) / (hi2y - lo2y) * 100, 1) if hi2y > lo2y else 50.0,
        'px_date_start': pts[0][0],
        'px_date_end': last_dt,
        'px_series': [[x[0], x[1]] for x in pts],
        'vol_series': [[x[0], x[2]] for x in pts],
        'monthly_1y': monthly,
    }


def fetch_tx_kline(tx_code, count=520):
    """抓取腾讯前复权日K线（约2年），返回 [[date, close, vol], ...]。"""
    url = 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=%s,day,,,%d,qfq' % (tx_code, count)
    j = fetch_json(url, retries=3, timeout=15)
    if not j or not j.get('data'):
        return []
    node = j['data'].get(tx_code) or {}
    rows = node.get('qfqday') or node.get('day') or []
    out = []
    for r in rows:
        if len(r) >= 6:
            dt = str(r[0])[:10]
            cl = fnum(r[2])
            vol = fnum(r[5])
            if cl is not None and cl > 0:
                out.append([dt, round(cl, 3), round(vol or 0, 1)])
    return out


def calc_kline_metrics(kl):
    """从前复权日K计算 1M/3M/6M/1Y/2Y 收益率、52周回撤、2年价格分位、以及降采样曲线。"""
    if not kl or len(kl) < 5:
        return {}
    last_dt, last_px = kl[-1][0], kl[-1][1]

    def ret_back(days):
        idx = max(0, len(kl) - 1 - days)
        p0 = kl[idx][1]
        return round((last_px / p0 - 1) * 100, 1) if p0 and p0 > 0 else None

    # 交易日近似：1M=21, 3M=63, 6M=126, 1Y=245
    kl_1y = kl[-250:] if len(kl) >= 250 else kl
    hi_52w = max(x[1] for x in kl_1y)
    lo_52w = min(x[1] for x in kl_1y)
    hi_2y = max(x[1] for x in kl)
    lo_2y = min(x[1] for x in kl)
    px_pct_2y = round((last_px - lo_2y) / (hi_2y - lo_2y) * 100, 1) if hi_2y > lo_2y else 50.0
    dd_52w = round((last_px / hi_52w - 1) * 100, 1) if hi_52w > 0 else 0.0

    # 按周采样（约100点）给前端走势图，保持 sector_data.js 精简
    step = max(1, len(kl) // 100)
    sampled = kl[::step]
    if sampled[-1][0] != kl[-1][0]:
        sampled.append(kl[-1])

    # 按月收盘（用于合成子板块等权1年指数曲线）
    monthly = {}
    for dt, px, _ in kl_1y:
        monthly[dt[:7]] = px

    return {
        'chg_1m': ret_back(21) if len(kl) > 22 else None,
        'chg_3m': ret_back(63) if len(kl) > 64 else None,
        'chg_6m': ret_back(126) if len(kl) > 127 else None,
        'chg_1y': ret_back(245) if len(kl) > 200 else ret_back(len(kl) - 1),
        'chg_2y': round((last_px / kl[0][1] - 1) * 100, 1) if kl[0][1] > 0 else None,
        'dd_52w': dd_52w,
        'px_pct_2y': px_pct_2y,
        'px_date_start': kl[0][0],
        'px_date_end': last_dt,
        'px_series': [[x[0], x[1]] for x in sampled],
        'vol_series': [[x[0], x[2]] for x in sampled],
        'monthly_1y': monthly,
    }


def fetch_ashare_financials(std_code):
    """抓取A股最新财报核心指标 + 研发/销售费用 + 现金流 + 资产负债表 + 一致预期。"""
    num, mkt = std_code.split('.')
    em_code = mkt + num
    res = {'fin_src': '东方财富F10财报'}

    # 1) 主要财务指标 ZYZBAjaxNew（失败则自动 fallback 到 RPT_F10_FINANCE_MAINFINADATA）
    j1 = fetch_json('https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/ZYZBAjaxNew?type=0&code=%s' % em_code)
    rows = (j1 or {}).get('data') or []
    if not rows:
        jf = fetch_json('https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_F10_FINANCE_MAINFINADATA&columns=ALL&filter=(SECUCODE%%3D%%22%s%%22)&sortColumns=REPORT_DATE&sortTypes=-1&pageSize=6' % std_code)
        rows = ((jf or {}).get('result') or {}).get('data') or []
    latest = rows[0] if rows else {}
    fy_row = next((r for r in rows if str(r.get('REPORT_DATE', '')).startswith('2025-12-31')), None)
    if not fy_row:
        fy_row = next((r for r in rows if '-12-31' in str(r.get('REPORT_DATE', ''))), None)

    if latest:
        rep_date = str(latest.get('REPORT_DATE', ''))[:10]
        res['period'] = latest.get('REPORT_DATE_NAME') or rep_date
        res['report_date'] = rep_date
        rev_raw = fnum(latest.get('TOTALOPERATEREVE'))
        np_raw = fnum(latest.get('PARENTNETPROFIT'))
        res['rev'] = round(rev_raw / 1e8, 2) if rev_raw is not None else None
        res['yoy'] = round(fnum(latest.get('TOTALOPERATEREVETZ')), 1) if fnum(latest.get('TOTALOPERATEREVETZ')) is not None else None
        res['np'] = round(np_raw / 1e8, 2) if np_raw is not None else None
        res['np_yoy'] = round(fnum(latest.get('PARENTNETPROFITTZ')), 1) if fnum(latest.get('PARENTNETPROFITTZ')) is not None else None
        res['gm'] = round(fnum(latest.get('XSMLL')), 1) if fnum(latest.get('XSMLL')) is not None else None
        res['nm'] = round(fnum(latest.get('XSJLL')), 1) if fnum(latest.get('XSJLL')) is not None else None
        res['debt_ratio'] = round(fnum(latest.get('ZCFZL')), 1) if fnum(latest.get('ZCFZL')) is not None else None
        res['dso'] = round(fnum(latest.get('YSZKZZTS')), 1) if fnum(latest.get('YSZKZZTS')) is not None else None
        # ROE 优先取完整年报 FY2025，避免三季报未年化 ROE 偏低；若无年报则按季年化
        roe_fy = fnum(fy_row.get('ROEJQ')) if fy_row else None
        roe_cur = fnum(latest.get('ROEJQ'))
        if roe_fy is not None:
            res['roe'] = round(roe_fy, 1)
            res['roe_note'] = str(fy_row.get('REPORT_DATE_NAME', '年报'))
        elif roe_cur is not None:
            mult = 4/3 if '-09-30' in rep_date else (2.0 if '-06-30' in rep_date else (4.0 if '-03-31' in rep_date else 1.0))
            res['roe'] = round(roe_cur * mult, 1)
            res['roe_note'] = res['period'] + '年化'
        # 完整年报营收/净利（用于真实年化锚点，杜绝单季×4失真）
        if fy_row:
            fy_rev = fnum(fy_row.get('TOTALOPERATEREVE'))
            fy_np = fnum(fy_row.get('PARENTNETPROFIT'))
            res['rev_fy25'] = round(fy_rev / 1e8, 2) if fy_rev is not None else None
            res['np_fy25'] = round(fy_np / 1e8, 2) if fy_np is not None else None
            res['fy_period'] = fy_row.get('REPORT_DATE_NAME') or '2025年报'

    # 2) 利润表（研发费用、销售费用）
    if res.get('report_date'):
        dates_q = res['report_date']
        if fy_row and str(fy_row.get('REPORT_DATE', ''))[:10] != dates_q:
            dates_q += ',' + str(fy_row.get('REPORT_DATE', ''))[:10]
        j2 = fetch_json('https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/lrbAjaxNew?companyType=4&reportDateType=0&reportType=1&dates=%s&code=%s' % (dates_q, em_code))
        lrb = ((j2 or {}).get('data') or [None])[0]
        if lrb:
            inc = fnum(lrb.get('TOTAL_OPERATE_INCOME')) or fnum(lrb.get('OPERATE_INCOME'))
            rd = fnum(lrb.get('RESEARCH_EXPENSE'))
            sale = fnum(lrb.get('SALE_EXPENSE'))
            if inc and inc > 0:
                if rd is not None:
                    res['rd_yi'] = round(rd / 1e8, 2)
                    res['rd_rate'] = round(rd / inc * 100, 1)
                if sale is not None:
                    res['sales_yi'] = round(sale / 1e8, 2)
                    res['sales_rate'] = round(sale / inc * 100, 1)

    # 3) 现金流量表（最新经营现金流）
    j3 = fetch_json('https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_DMSK_FN_CASHFLOW&columns=REPORT_DATE,NETCASH_OPERATE&filter=(SECUCODE%%3D%%22%s%%22)&sortColumns=REPORT_DATE&sortTypes=-1&pageSize=2' % std_code)
    cf_rows = ((j3 or {}).get('result') or {}).get('data') or []
    if cf_rows:
        cfo = fnum(cf_rows[0].get('NETCASH_OPERATE'))
        if cfo is not None:
            res['cfo_yi'] = round(cfo / 1e8, 2)
            if res.get('np') and res['np'] > 0.5:
                res['cfo_np'] = round(res['cfo_yi'] / res['np'] * 100, 0)

    # 4) 资产负债表（现金与有息负债 -> 净现金，优先 RPT_DMSK_FN_BALANCE，缺失则 fallback zcfzbAjaxNew）
    j4 = fetch_json('https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_DMSK_FN_BALANCE&columns=REPORT_DATE,MONETARYFUNDS,SHORT_LOAN,LONG_LOAN,BOND_PAYABLE,NONCURRENT_LIAB_1YEAR&filter=(SECUCODE%%3D%%22%s%%22)&sortColumns=REPORT_DATE&sortTypes=-1&pageSize=1' % std_code)
    bs_rows = ((j4 or {}).get('result') or {}).get('data') or []
    if not bs_rows:
        jb = fetch_json('https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/zcfzbAjaxNew?companyType=4&reportDateType=0&reportType=1&dates=2026-09-30,2026-06-30,2025-12-31&code=%s' % em_code)
        bs_rows = (jb or {}).get('data') or []
    if bs_rows:
        b = bs_rows[0]
        cash = (fnum(b.get('MONETARYFUNDS')) or 0.0) + (fnum(b.get('TRADE_FINASSET_NOTFVTPL')) or 0.0)
        debt = sum(fnum(b.get(k)) or 0.0 for k in ('SHORT_LOAN', 'LONG_LOAN', 'BOND_PAYABLE', 'NONCURRENT_LIAB_1YEAR'))
        res['cash_yi'] = round(cash / 1e8, 1)
        res['debt_yi'] = round(debt / 1e8, 1)
        res['netcash_yi'] = round((cash - debt) / 1e8, 1)

    # 5) 券商一致预期 (RPT_WEB_RESPREDICT)
    j5 = fetch_json('https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_WEB_RESPREDICT&columns=ALL&filter=(SECURITY_CODE%%3D%%22%s%%22)&pageSize=1' % num)
    con_rows = ((j5 or {}).get('result') or {}).get('data') or []
    if con_rows:
        c = con_rows[0]
        yrs, eps_list = [], []
        for idx in (1, 2, 3, 4):
            y = c.get('YEAR%d' % idx)
            e = fnum(c.get('EPS%d' % idx))
            if y and e is not None:
                yrs.append(str(int(y)))
                eps_list.append(round(e, 3))
        res['consensus'] = {
            'valid': len(eps_list) >= 2,
            'source': '东方财富券商一致预期',
            'org_n': int(fnum(c.get('RATING_ORG_NUM')) or 0) or None,
            'rating_buy': int(fnum(c.get('RATING_BUY_NUM')) or 0),
            'rating_add': int(fnum(c.get('RATING_ADD_NUM')) or 0),
            'rating_neutral': int(fnum(c.get('RATING_NEUTRAL_NUM')) or 0),
            'target_hi': fnum(c.get('DEC_AIMPRICEMAX')),
            'target_lo': fnum(c.get('DEC_AIMPRICEMIN')),
            'years': yrs,
            'eps': eps_list,
        }
    return res


def fetch_hk_financials(std_code):
    """抓取港股最新财报主要指标 + 利润表(研发/销售) + 现金流 + 资产负债表。"""
    num, _ = std_code.split('.')
    res = {'fin_src': '东方财富港股F10'}

    # 1) 港股主要财务指标
    j1 = fetch_json('https://datacenter.eastmoney.com/securities/api/data/v1/get?reportName=RPT_HKF10_FN_MAININDICATOR&columns=ALL&filter=(SECURITY_CODE%%3D%%22%s%%22)&sortColumns=REPORT_DATE&sortTypes=-1&pageSize=6' % num)
    rows = ((j1 or {}).get('result') or {}).get('data') or []
    if rows:
        latest = rows[0]
        fy_row = next((r for r in rows if str(r.get('DATE_TYPE_CODE', '')) == '001' or '-12-31' in str(r.get('REPORT_DATE', ''))), None)
        rep_date = str(latest.get('REPORT_DATE', ''))[:10]
        dt_code = str(latest.get('DATE_TYPE_CODE', ''))
        yr = rep_date[:4]
        res['period'] = (yr + '年报') if dt_code == '001' or '-12-31' in rep_date else (yr + '中报' if '-06-30' in rep_date else rep_date)
        res['report_date'] = rep_date
        rev_raw = fnum(latest.get('OPERATE_INCOME'))
        np_raw = fnum(latest.get('HOLDER_PROFIT'))
        res['rev'] = round(rev_raw / 1e8, 2) if rev_raw is not None else None
        res['yoy'] = round(fnum(latest.get('OPERATE_INCOME_YOY')), 1) if fnum(latest.get('OPERATE_INCOME_YOY')) is not None else None
        res['np'] = round(np_raw / 1e8, 2) if np_raw is not None else None
        res['np_yoy'] = round(fnum(latest.get('HOLDER_PROFIT_YOY')), 1) if fnum(latest.get('HOLDER_PROFIT_YOY')) is not None else None
        res['gm'] = round(fnum(latest.get('GROSS_PROFIT_RATIO')), 1) if fnum(latest.get('GROSS_PROFIT_RATIO')) is not None else None
        res['nm'] = round(fnum(latest.get('NET_PROFIT_RATIO')), 1) if fnum(latest.get('NET_PROFIT_RATIO')) is not None else None
        res['debt_ratio'] = round(fnum(latest.get('DEBT_ASSET_RATIO')), 1) if fnum(latest.get('DEBT_ASSET_RATIO')) is not None else None
        roe_fy = fnum(fy_row.get('ROE_AVG')) if fy_row else None
        roe_cur = fnum(latest.get('ROE_AVG'))
        if roe_fy is not None:
            res['roe'] = round(roe_fy, 1)
            res['roe_note'] = str(fy_row.get('REPORT_DATE', ''))[:4] + '年报'
        elif roe_cur is not None:
            res['roe'] = round(roe_cur * (2.0 if '-06-30' in rep_date else 1.0), 1)
            res['roe_note'] = res['period'] + '年化'
        if fy_row:
            fy_rev = fnum(fy_row.get('OPERATE_INCOME'))
            fy_np = fnum(fy_row.get('HOLDER_PROFIT'))
            res['rev_fy25'] = round(fy_rev / 1e8, 2) if fy_rev is not None else None
            res['np_fy25'] = round(fy_np / 1e8, 2) if fy_np is not None else None
            res['fy_period'] = str(fy_row.get('REPORT_DATE', ''))[:4] + '年报'
        div_ttm = fnum(latest.get('DIVIDEND_TTM'))
        if div_ttm is not None and div_ttm > 0:
            res['div_ps_ttm'] = div_ttm

    # 2) 港股利润表（研发/销售费用）
    j2 = fetch_json('https://datacenter.eastmoney.com/securities/api/data/v1/get?reportName=RPT_HKF10_FN_INCOME_PC&columns=REPORT_DATE,STD_ITEM_NAME,AMOUNT&filter=(SECURITY_CODE%%3D%%22%s%%22)&sortColumns=REPORT_DATE&sortTypes=-1&pageSize=35' % num)
    inc_rows = ((j2 or {}).get('result') or {}).get('data') or []
    if inc_rows:
        dt0 = inc_rows[0].get('REPORT_DATE')
        items = {x.get('STD_ITEM_NAME'): fnum(x.get('AMOUNT')) for x in inc_rows if x.get('REPORT_DATE') == dt0}
        rev_v = items.get('营业额') or items.get('营运收入') or (res.get('rev') * 1e8 if res.get('rev') else None)
        rd_v = items.get('研发费用') or items.get('研发开支')
        sale_v = items.get('销售及分销费用') or items.get('销售费用') or items.get('分销成本')
        if rev_v and rev_v > 0:
            if rd_v is not None:
                res['rd_yi'] = round(abs(rd_v) / 1e8, 2)
                res['rd_rate'] = round(abs(rd_v) / rev_v * 100, 1)
            if sale_v is not None:
                res['sales_yi'] = round(abs(sale_v) / 1e8, 2)
                res['sales_rate'] = round(abs(sale_v) / rev_v * 100, 1)

    # 3) 港股现金流量表
    j3 = fetch_json('https://datacenter.eastmoney.com/securities/api/data/v1/get?reportName=RPT_HKF10_FN_CASHFLOW_PC&columns=REPORT_DATE,STD_ITEM_NAME,AMOUNT&filter=(SECURITY_CODE%%3D%%22%s%%22)&sortColumns=REPORT_DATE&sortTypes=-1&pageSize=30' % num)
    cf_rows = ((j3 or {}).get('result') or {}).get('data') or []
    if cf_rows:
        dt0 = cf_rows[0].get('REPORT_DATE')
        items = {x.get('STD_ITEM_NAME'): fnum(x.get('AMOUNT')) for x in cf_rows if x.get('REPORT_DATE') == dt0}
        cfo = items.get('经营业务现金净额') or items.get('经营产生现金')
        if cfo is not None:
            res['cfo_yi'] = round(cfo / 1e8, 2)
            if res.get('np') and res['np'] > 0.5:
                res['cfo_np'] = round(res['cfo_yi'] / res['np'] * 100, 0)

    # 4) 港股资产负债表（现金/有息债/应收账款）
    j4 = fetch_json('https://datacenter.eastmoney.com/securities/api/data/v1/get?reportName=RPT_HKF10_FN_BALANCE_PC&columns=REPORT_DATE,STD_ITEM_NAME,AMOUNT&filter=(SECURITY_CODE%%3D%%22%s%%22)&sortColumns=REPORT_DATE&sortTypes=-1&pageSize=45' % num)
    bs_rows = ((j4 or {}).get('result') or {}).get('data') or []
    if bs_rows:
        dt0 = bs_rows[0].get('REPORT_DATE')
        items = {x.get('STD_ITEM_NAME'): fnum(x.get('AMOUNT')) for x in bs_rows if x.get('REPORT_DATE') == dt0}
        cash = (items.get('现金及等价物') or 0.0) + (items.get('中长期存款') or 0.0) + (items.get('受限制存款及现金') or 0.0)
        debt = (items.get('短期贷款') or 0.0) + (items.get('长期贷款') or 0.0) + (items.get('银行贷款') or 0.0) + (items.get('应付债券') or 0.0)
        if cash > 0:
            res['cash_yi'] = round(cash / 1e8, 1)
            res['debt_yi'] = round(debt / 1e8, 1)
            res['netcash_yi'] = round((cash - debt) / 1e8, 1)
        ar = items.get('应收帐款') or items.get('应收账款')
        if ar is not None and res.get('rev') and res['rev'] > 0:
            days_in_period = 182.5 if '-06-30' in str(res.get('report_date', '')) else 365.0
            res['dso'] = round((ar / 1e8) / res['rev'] * days_in_period, 1)

    return res


def fetch_yf_series(symbol, range_='2y', interval='1wk'):
    url = 'https://query1.finance.yahoo.com/v8/finance/chart/%s?range=%s&interval=%s' % (urllib.request.quote(symbol), range_, interval)
    j = fetch_json(url, retries=3, timeout=15)
    if not j or not (j.get('chart') or {}).get('result'):
        return None
    r = j['chart']['result'][0]
    meta = r.get('meta') or {}
    ts = r.get('timestamp') or []
    closes = ((r.get('indicators') or {}).get('quote') or [{}])[0].get('close') or []
    pts = []
    for t, c in zip(ts, closes):
        if c is not None and math.isfinite(c):
            dt = datetime.fromtimestamp(t, timezone.utc).strftime('%Y-%m-%d')
            pts.append([dt, round(float(c), 2)])
    if not pts:
        return None
    px = meta.get('regularMarketPrice') or pts[-1][1]
    p_1y = pts[-53][1] if len(pts) >= 53 else pts[0][1]
    p_3m = pts[-14][1] if len(pts) >= 14 else pts[0][1]
    return {
        'symbol': symbol,
        'price': round(float(px), 2),
        'chg_3m': round((px / p_3m - 1) * 100, 1) if p_3m else None,
        'chg_1y': round((px / p_1y - 1) * 100, 1) if p_1y else None,
        'chg_2y': round((px / pts[0][1] - 1) * 100, 1) if pts[0][1] else None,
        'series': pts,
    }


def main():
    old_co_map = {}
    old_gp = {}
    old_bm = {}
    if os.path.exists(OUT_PATH):
        try:
            old_d = json.load(open(OUT_PATH, encoding='utf-8'))
            old_co_map = {c['code']: c for c in old_d.get('companies', []) if c.get('code')}
            old_gp = old_d.get('global_peers') or {}
            old_bm = old_d.get('benchmarks') or {}
        except Exception:
            pass

    print('[1/5] Fetching Tencent live quotes for %d core companies...' % len(CORE_UNIVERSE), flush=True)
    std_codes = [x[1] for x in CORE_UNIVERSE]
    quotes = fetch_tencent_quotes(std_codes)
    print('  -> Quotes fetched: %d / %d' % (len(quotes), len(std_codes)), flush=True)

    print('[2/5] Fetching 2-year qfq K-lines (Yahoo Finance + Tencent fallback) for 70 core companies...', flush=True)
    klines = {}
    def _kl(code):
        km = fetch_yf_kline(code)
        if not km:
            km = calc_kline_metrics(fetch_tx_kline(std_to_tx(code), count=520))
        return code, km
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = [ex.submit(_kl, x[1]) for x in CORE_UNIVERSE]
        for done_i, fut in enumerate(as_completed(futs), 1):
            code, km = fut.result()
            klines[code] = km
            if done_i % 20 == 0 or done_i == len(CORE_UNIVERSE):
                print('  -> K-lines progress: %d / %d' % (done_i, len(CORE_UNIVERSE)), flush=True)

    print('[3/5] Fetching Eastmoney F10 financials & consensus for 70 core companies...', flush=True)
    financials = {}
    def _fin(item):
        name, code, sub, role = item
        mkt = code.split('.')[1]
        fin = fetch_ashare_financials(code) if mkt in ('SH', 'SZ') else fetch_hk_financials(code)
        return code, name, fin
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = [ex.submit(_fin, x) for x in CORE_UNIVERSE]
        for done_i, fut in enumerate(as_completed(futs), 1):
            code, name, fin = fut.result()
            financials[code] = fin
            if done_i % 15 == 0 or done_i == len(CORE_UNIVERSE):
                print('  -> Financials progress: %d / %d (%s: gm=%s, roe=%s, rd=%s)' % (
                    done_i, len(CORE_UNIVERSE), name, fin.get('gm'), fin.get('roe'), fin.get('rd_rate')), flush=True)

    print('[4/5] Fetching global pharma peers & macro benchmarks (Yahoo Finance)...', flush=True)
    global_peers = dict(old_gp)
    def _gp(item):
        sym, label, desc = item
        d = fetch_yf_series(sym, '2y', '1wk')
        if d:
            d['name'] = label
            d['desc'] = desc
        return sym, d
    with ThreadPoolExecutor(max_workers=5) as ex:
        for sym, d in ex.map(_gp, GLOBAL_PEERS):
            if d:
                global_peers[sym] = d

    benchmarks = dict(old_bm)
    def _bm(item):
        key, label, yf_sym = item
        d = fetch_yf_series(yf_sym, '2y', '1wk')
        if d:
            d['symbol'] = yf_sym
            d['name'] = label
        return key, d
    with ThreadPoolExecutor(max_workers=5) as ex:
        for key, d in ex.map(_bm, MACRO_BENCHMARKS):
            if d:
                benchmarks[key] = d

    print('[5/5] Merging (with fallback protection) and saving live_market_financials.json...', flush=True)
    companies = []
    FX_TO_CNY = {'CNY': 1.0, 'HKD': 0.92, 'USD': 7.2}
    for name, code, sub, role in CORE_UNIVERSE:
        prev = old_co_map.get(code, {})
        q = quotes.get(code, {})
        km = klines.get(code, {})
        fin = financials.get(code, {})
        ccy = q.get('ccy') or prev.get('ccy') or ('HKD' if code.endswith('.HK') else 'CNY')
        mcap = q.get('mcap') if q.get('mcap') is not None else prev.get('mcap')
        mcap_cny = round(mcap * FX_TO_CNY.get(ccy, 1.0), 1) if mcap is not None else prev.get('mcap_cny')
        price = q.get('price') if q.get('price') is not None else prev.get('price')
        # 港股股息率补算（若腾讯无值且财报有每股TTM派息）
        div_yield = q.get('div_yield')
        if div_yield is None and fin.get('div_ps_ttm') and price and price > 0:
            dy = fin['div_ps_ttm'] / price * 100
            if 0 < dy < 20:
                div_yield = round(dy, 2)
        if div_yield is None:
            div_yield = prev.get('div_yield')

        # 以旧快照为底座，新抓到的非空字段逐一覆盖，防止单次接口抖动丢字段
        rec = dict(prev)
        rec.update({
            'name': name, 'code': code, 'market': 'HK' if code.endswith('.HK') else 'A',
            'sub': sub, 'role': role, 'ccy': ccy,
            'price': price,
            'chg_1d': q.get('chg_1d') if q.get('chg_1d') is not None else prev.get('chg_1d'),
            'mcap': round(mcap, 2) if mcap is not None else None,
            'mcap_cny': mcap_cny,
            'pe_ttm': round(q['pe_ttm'], 1) if q.get('pe_ttm') is not None else prev.get('pe_ttm'),
            'pb': round(q['pb'], 2) if q.get('pb') is not None else prev.get('pb'),
            'div_yield': round(div_yield, 2) if div_yield is not None else None,
        })
        for k, v in km.items():
            if v is not None:
                rec[k] = v
        for k, v in fin.items():
            if v is not None:
                rec[k] = v
        if rec.get('mcap') is not None and rec.get('netcash_yi') is not None:
            rec['ev'] = round(rec['mcap'] - rec['netcash_yi'], 1)
        companies.append(rec)

    payload = {
        'asof': TODAY,
        'generated_at': datetime.now(CST).strftime('%Y-%m-%d %H:%M:%S CST'),
        'core_count': len(companies),
        'companies': companies,
        'global_peers': global_peers,
        'benchmarks': benchmarks,
    }
    with open(OUT_PATH, 'w', encoding='utf-8') as f:
        json.dump(payload, f, ensure_ascii=False, indent=1)
    print('DONE! Saved %s (%d companies, %d global peers, %d benchmarks)' % (
        OUT_PATH, len(companies), len(global_peers), len(benchmarks)), flush=True)


if __name__ == '__main__':
    main()
