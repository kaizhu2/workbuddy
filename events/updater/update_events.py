#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""事件数据增量更新器 (GitHub Actions 运行)

从仓库内 announcement/data/feed.jsonl.gz 提取三地最新公告, 增量补充:
  - 配售股票 / 发行CB / 发行公开债 (融资事件)
  - 宣布特别股息 (标题明确含特别股息)
并合并进 events/data.js 的 events 字段(按 d+t+st 去重), 更新 asof。
不重算行情/曲线, 只增补事件, 秒级完成。
"""
import json, gzip, os, re, sys, urllib.request, urllib.parse, datetime
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # repo root
DATA_JS = os.path.join(ROOT, 'events', 'data.js')
FEED = os.path.join(ROOT, 'announcement', 'data', 'feed.jsonl.gz')
CUT = '2021-01-01'
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}
UA_EM = {'User-Agent': 'Mozilla/5.0', 'Referer': 'https://data.eastmoney.com/'}

# ---------- 现有 data.js (支持分片透明读写) ----------
import sys as _sys_se
from pathlib import Path as _Path_se
_se_dir = os.path.dirname(os.path.abspath(__file__))
if _se_dir not in _sys_se.path:
    _sys_se.path.insert(0, _se_dir)
import shard_events as _se
D = _se.load_full_event_data(_Path_se(DATA_JS).parent)
EV = D['events']
NAMES = D['names']; MARKETS = D['markets']
CODES = set(NAMES)
before = sum(len(v.get('ev', [])) for v in EV.values())

# ---------- 公告流 ----------
if not os.path.exists(FEED):
    print('feed 不存在, 跳过', FEED); sys.exit(0)
feed = []
with gzip.open(FEED, 'rt', encoding='utf-8') as f:
    for line in f:
        try: feed.append(json.loads(line))
        except Exception: pass
print('feed', len(feed), flush=True)

NOISE_BASE = ['付息','派息','兑付','兑息','摘牌','到期兑付','本息','转股价格调整','转股价调整',
              '转股情况','转股结果','转股暨','持有人会议','跟踪评级','评级报告','受托管理',
              '核查意见','问询函','反馈意见','补充公告','補充公告','補充公佈','修訂','修订说明',
              '失效','终止','中止','撤回','注销','账户','募集资金专户','专项账户','结项',
              '节余募集资金','永久补充流动资金','稳定价格','超额配股权','行使超额','一般性授权',
              '股东会通告','股东大会通知','预案披露的提示']

# 与主管道 prepare_data.py 口径一致:
#   - 「配售完成」已按需求删除, 不再注入;
#   - 「供股」拆分为「宣布供股」(董事会建议/首次公告) 与「正式供股」(结果/章程/配发实施);
#   - 噪声标题(代表委任/股东大会/通函等程序性公告)不视作供股事件。
_SUP_FORMAL = re.compile(r'(结果|章程|暂定配额|配发|接纳|未获认购|补缴|上市|开始|缴款|除权|除净|配售|结果公告)')
_SUP_NOISE = re.compile(r'(代表委任|委任表格|股东特别大会|股東特別大會|股东大会|股東大會|股东周年|股東週年|通函|时间表|時間表|补充|補充|延迟|延遲|修订|修訂|更改每手|包销协议|包銷協議|关连交易|關連交易|补偿安排|補償安排|不获认购|不獲認購|申请认购|申請認購|承购|承購)')
def _rights_sub(t):
    if _SUP_NOISE.search(t): return None
    return '正式供股' if _SUP_FORMAL.search(t) else '宣布供股'

def classify_place(t, mkt):
    if mkt == 'A':
        land = '向特定对象发行股票' in t or '非公开发行股票' in t or '配股说明书' in t or '配股說明書' in t or '公开增发' in t
        land = land and any(k in t for k in ['发行情况报告书','上市公告书','发行结果','发行完成','股本变动','配股说明书','配股說明書','公开增发股票发行公告'])
        return ('配售股票','增发/配股落地') if land else None
    if mkt == 'US':
        tl = t.lower()
        return ('配售股票','增发注册') if any(k in tl for k in ['增发注册','s-3','follow-on','secondary offering','placement','registered direct']) else None
    POS = ['配售新股份','配售新股','配售新H股','配售新b类股份','配售現有股份','配售现有股份','先旧后新','先舊後新','供股','配售股份','配售新B類股份','配售新H股','根据一般授权配售','根據一般授權配售','根据特别授权配售','根據特別授權配售','配售H股','認購新股份','认购新股份']
    if any(k in t for k in POS):
        # 供股单独按标题拆分(宣布/正式), 过滤程序性噪声
        if '供股' in t:
            rs = _rights_sub(t)
            return ('配售股票', rs) if rs else None
        # 「配售完成」已删除: 完成/交割类公告不再注入
        if any(k in t for k in ['完成','交割']): return None
        if '先旧后新' in t or '先舊後新' in t: sub='先旧后新配售'
        else: sub='配售公告'
        return ('配售股票', sub)
    return None

def classify_cb(t, mkt):
    NOISE = NOISE_BASE + ['赎回','贖回','提前赎回','转换价调整','調整','调整于','转换价','轉股','转股','悉数转换','撤銷上市','撤销上市','上市公告','上市通告']
    if any(k in t for k in NOISE): return None
    if mkt == 'A':
        if '可交换' in t or '可转换公司债券' not in t and '可转债' not in t: return None
        POS = ['发行可转换公司债券','发行可转换债券','可转换公司债券发行','可转债发行','向不特定对象发行可转换公司债券','发行结果公告','募集说明书','公开发行可转换公司债券']
        if any(k in t for k in POS):
            if '发行结果' in t: sub='可转债发行完成'
            elif '募集说明书' in t: sub='可转债募集说明书'
            else: sub='可转债发行'
            return ('发行CB', sub)
        return None
    if mkt == 'HK':
        POS = ['可转换债券','可換股債券','可转换债','可轉債','convertible bond','convertible note']
        if any(k in t for k in POS) and any(k in t for k in ['发行','發行','认购','認購','完成','定价','定價']):
            return ('发行CB','可转换债券发行')
    if mkt == 'US' and any(k in t.lower() for k in ['convertible note','convertible bond']):
        return ('发行CB','可转换债券发行')
    return None

def classify_bond(t, mkt):
    NOISE = NOISE_BASE + ['上市之通告','上市的公告','在深圳证券交易所上市','在上海证券交易所上市','转股','转换','建议注册','建议註冊','通告','提示性公告','预案','预案披露']
    if any(k in t for k in NOISE): return None
    if mkt == 'A':
        if '可交换' in t or '可转换' in t or '可转债' in t: return None
        POS = ['公开发行公司债券','面向专业投资者公开发行','发行公司债券','公司债券发行','企业债券发行','公开发行短期公司债券','发行结果公告','中期票据','定向发行债券']
        if any(k in t for k in POS) and any(k in t for k in ['发行','發行']):
            return ('发行公开债','债券发行完成' if '发行结果' in t else '债券发行')
        return None
    if mkt == 'HK':
        POS = ['中期票据计划','全球中期票据','发行票据','發行票據','票据进行定价','票据進行定價','完成发行','完成發行','发行债券','發行債券','债务融资工具']
        if any(k in t for k in POS):
            return ('发行公开债','债券发行完成' if '完成' in t else ('债券定价' if ('定价' in t or '定價' in t) else '债券发行'))
    if mkt == 'US' and any(k in t.lower() for k in ['senior note','bond offering','debt offering','notes offering']):
        return ('发行公开债','债券发行')
    return None

# ---------- 增量收集 ----------
def infer_tm(mk, dtfull):
    """按公告时刻推断时段:
    - A股巨潮 T00:00 为法定公告日(前一日盘后上传、次日法定披露, 开盘前已公开) -> 盘前(当日反应, 基准=前收);
      有真实盘中/盘后时间戳(mins > 0)则按 09:30 / 15:00 切分。
    - 港股按 09:30 / 16:00 HKT 切分。
    - 美股 feed 中占位 T16:00 按盘后保守口径。"""
    tm = None
    if 'T' in dtfull and len(dtfull) >= 16:
        try:
            h = int(dtfull[11:13]); mi = int(dtfull[14:16]); mins = h*60 + mi
            if mk == 'HK': tm = '盘前' if mins < 570 else ('盘中' if mins < 960 else '盘后')
            elif mk == 'A': tm = '盘前' if mins == 0 else ('盘前' if mins < 570 else ('盘中' if mins < 900 else '盘后'))
            else: tm = '盘后'
        except Exception: pass
    return tm

# ---------- 减持其他公司: 上市公司出售所持其他公司股份/股票资产/参股股权 ----------
_RO_OBJ = re.compile(r'(参股公司|參股公司|参股上市公司|參股上市公司|参股企业|參股企業|股票资产|股票資產|证券资产|證券資產|金融资产|金融資產|交易性金融资产|其他上市公司|其他公司股份|所持.{0,15}(股票|股份|股權|股权)|持有的?.{0,10}(股票|股份)|部分股票|上市公司股份|参股.{0,6}股权|參股.{0,6}股權|参股股权|參股股權)', re.I)
_RO_ACT = re.compile(r'(减持|出售|转让|減持|出售|轉讓|择机出售|择機出售|适时出售|適時出售|公开挂牌|公開掛牌|协议转让|協議轉讓)', re.I)
_RO_SNOISE = re.compile(r'(控股股东.{0,6}(持有|减持|出售|減持|出售).{0,6}股份|股东所持.{0,6}公司股份|股东.{0,4}减持计划|5%以上股东|一致行动人.{0,8}内部转让|同一控制下.{0,6}转让|员工持股计划|員工持股計劃|不减持|不減持|未减持|未減持|承诺不|承諾不|自愿承诺|自願承諾|不减持承诺|回购专户|回購專戶|一名控股股东|實際控制人的一致行動人|实际控制人的一致行动人)', re.I)
_RO_NOISE = re.compile(r'(放弃.{0,8}优先|放棄.{0,8}優先|优先购买权|優先購買權|优先认购|優先認購|业绩承诺|業績承諾|担保|擔保|财务资助|財務資助|核查意见|核查意見|评估报告|評估報告|承诺函|承諾函|问询函|問詢函|反馈意见|反饋意見|期限届满|期限屆滿|终止|終止|完成工商变更|完成工商變更|被动形成|被動形成|出售完毕|出售完畢)', re.I)
def classify_reduce_other(t):
    if _RO_SNOISE.search(t) or _RO_NOISE.search(t): return None
    if not _RO_OBJ.search(t) or not _RO_ACT.search(t): return None
    if re.search(r'股票资产|股票Assets|股票資產|证券资产|證券資產|金融资产|金融資產|部分股票|所持.{0,10}股票|上市公司股份|参股.{0,4}股票|參股.{0,4}股票', t):
        return '减持所持股票/金融资产'
    return '减持参股公司股权'

# ---------- 增持其他公司: 上市公司增持/收购/增资其他公司股权 (与减持对称) ----------
_IO_BAD_SUBJ = re.compile(r'(持股5%以上股东|5%以上股东|持股5%以上股東|控股股东|實際控制人|实际控制人|一致行动人|一致行動人|主要股东|主要股東|董事|监事|監事|高级管理人员|高級管理人員|高管|董事长|董事長|总经理|總經理|员工持股|員工持股|單一最大股东|单一最大股东)', re.I)
_IO_NOISE = re.compile(r'(放弃|放棄|优先购买权|優先購買權|优先认购权|優先認購權|优先认缴|優先認繳|回购|回購|股份购回|股份購回|认购新股份|認購新股份|一般授权|一般授權|先旧后新|先舊後新|配售|发行股份购买资产|發行股份購買資產|发行股份及支付现金购买资产|向特定对象发行|向特定對象發行|募集配套资金|募集配套資金|核查意见|核查意見|评估报告|評估報告|审计报告|審計報告|问询函|問詢函|反馈意见|反饋意見|独立财务顾问|獨立財務顧問|法律意见|法律意見|工作函|监管工作函|修訂稿|修订稿|修订说明|修訂說明|报告书|報告書|草案|申报稿|申報稿|延迟寄发|延遲寄發|寄发通函|寄發通函|通函|回复|回覆|补充公告|補充公告|補充公佈|补充公佈|业绩承诺|業績承諾|担保|擔保|财务资助|財務資助|承诺函|承諾函|期限届满|期限屆滿|终止|終止|完成工商变更|完成工商變更|被动形成|被動形成|要约收购公司股份|要約收購公司股份|要约收购本公司|要約收購本公司|收购本公司|收購本公司|收购本公司的|收購本公司的|不增持|未增持|承诺不|承諾不|视作出售|視作出售|股東特別大會|股东特别大会|股东会通告|股東大會通告|表決結果|表决结果|核销|核銷|过户表格|過戶表格|接納及|獲准開業|获准开业|批准開業|批准开业|涉及诉讼|涉及訴訟|涉訴|涉诉|不競爭|不竞争|独立意见|獨立意見|独立董事|獨立董事)', re.I)
_IO_OBJ = re.compile(r'(参股公司|參股公司|参股企业|參股企業|参股上市公司|參股上市公司|其他上市公司|其他公司股份|其他公司股权|其他公司股權|目标公司|目標公司|标的公司|標的公司|控制权|控制權|少数股东股权|少數股東股權|少数股权|少數股權|少数股份|少數股份|公司股权|公司股權|公司股份|子公司股权|子公司股權|子公司股份|合营公司|合營公司|合资公司|合資公司|所持.{0,15}(股权|股份|股票|股權|股本)|持有的?.{0,12}(股权|股份|股票|股權|股本)|部分股权|部分股權|部分股份|部分股本|部分股票|股票资产|股票資產|金融资产|金融資產|证券资产|證券資產|交易性金融资产|交易性金融資產|上市公司股份|股本权益|股本權益|已发行股本|已發行股本)', re.I)
_IO_ACT = re.compile(r'(增持|收购|收購|受让|受讓|增资|增資|战略投资|戰略投資|战略入股|戰略入股|竞拍|競拍|竞价|競價|买入|買入|购入|購入|购买|購買|认购|認購|投资|投資)', re.I)
_IO_STOCK = re.compile(r'(股票资产|股票資產|金融资产|金融資產|证券资产|證券資產|交易性金融资产|交易性金融資產|部分股票|所持.{0,10}股票|上市公司股份|股票)', re.I)
def classify_increase_other(t):
    if _IO_NOISE.search(t): return None
    if re.search(r'增持(本公司|公司|本公司的)(股份|股票|股权|股權|H股|A股)', t): return None
    if _IO_BAD_SUBJ.search(t) and ('增持' in t): return None
    if re.search(r'(控股股东|實際控制人|实际控制人|持股5%以上股东|5%以上股东|股东).{0,12}(公开征集|公開徵集|协议转让|協議轉讓).{0,12}公司.{0,6}(股份|股权|股權)', t): return None
    if not (_IO_OBJ.search(t) and _IO_ACT.search(t)): return None
    if re.search(r'(出售|減持|减持|轉讓所持|转让所持)', t) and not re.search(r'(收购|收購|买入|買入|购入|購入|增资|增資|增持)', t): return None
    if _IO_STOCK.search(t): return '增持/买入股票金融资产'
    return '增持/收购参股公司股权'

# ---------- 收购要约 / 被要约收购: 方向识别 ----------
_OFF_SIGNAL = re.compile(r'(要约收购|要約收購|要约收購|要約收購|公开要约|公開要約|自愿.{0,4}要约|自願.{0,4}要約|部分要约|部分要約|全面要约|全面要約|现金要约|現金要約|要約人|要约人|收购要约|收購要約|私有化)', re.I)
_OFF_NOISE = re.compile(r'(每月更新|每月資料|每月资料|每月最新|寄发|寄發|回应文件|回應文件|要约文件|要約文件|综合文件|綜合文件|延迟寄发|延遲寄發|进一步延迟|進一步延遲|独立财务顾问|獨立財務顧問|持续督导|持續督導|督导意见|督導意見|总结报告|總結報告|季度|半年度|年度|核查意见|核查意見|豁免要约|豁免要約|免于要约|免於要約|免于发出|免於發出)', re.I)
_OFF_SELF_SHARE = re.compile(r'(要约收购|要約收購|收购|收購|要约|要約).{0,10}(公司股份|公司股本|公司全部股份|公司已发行股份|公司已發行股份|公司股权|公司股權)', re.I)
_OFF_SELF_WORD = re.compile(r'(收购|收購|要约|要約|私有化).{0,15}本公司|本公司.{0,8}(全部已发行股份|全部已發行股份|已发行股本|已發行股本|所有已发行股份|股份|股本)', re.I)
_OFF_TRAD = str.maketrans({'寿':'壽','园':'園','国':'國','际':'際','团':'團','药':'藥','医':'醫','业':'業','发':'發','兴':'興','华':'華','钢':'鋼','铁':'鐵'})
def _off_core(nm):
    s = re.sub(r'[-－][A-Za-z]$', '', nm or '')
    s = re.sub(r'(股份有限公司|有限责任公司|有限公司|控股有限公司|国际控股|國際控股|集团|集團|科技|实业|實業|股份|控股)', '', s)
    return s if len(s) >= 2 else (nm or '')
def classify_offer(t, nm):
    """返回 (方向, 细分): 方向 in {'收购要约其他公司','被其他公司要约收购'} 或 None"""
    if not _OFF_SIGNAL.search(t) or _OFF_NOISE.search(t): return None
    core = _off_core(nm); trad = core.translate(_OFF_TRAD)
    name_hit = (len(core) >= 2 and core in t) or (len(trad) >= 2 and trad in t)
    rep_offer = re.search(r'(代表|為及代表|为及代表)要约人', t) and not re.search(r'代表本公司|代表.{0,6}子公司', t)
    clear_acq = (not rep_offer) and bool(
        re.search(r'(全资子公司|全資子公司|对外投资|對外投資|本公司).{0,15}(要约收购|要約收購|公开要约|公開要約|发起|發起)', t)
        or re.search(r'(向|對|对).{0,30}(作出|发起|發起|提出).{0,10}(公开收购要约|公開收購要約|收购要约|收購要約|要约收购|要約收購)', t)
        or re.search(r'(拟公开要约|擬公開要約|公开要约一家|公開要約一家)', t))
    if _OFF_SELF_SHARE.search(t) or _OFF_SELF_WORD.search(t) or name_hit:
        # 被收购: 细分
        if re.search(r'(私有化|协议安排|计划安排|撤销.{0,4}上市|撤銷.{0,4}上市)', t, re.I): sub = '私有化/协议安排'
        elif re.search(r'(强制性|強制性|无条件强制|無條件強制)', t, re.I): sub = '强制性全面要约'
        elif re.search(r'(控制权.{0,4}变更|控制權.{0,4}變更|完成过户|完成過戶)', t): sub = '要约致控制权变更'
        elif re.search(r'(自愿|自願|部分要约|部分要約)', t, re.I): sub = '自愿/部分要约'
        else: sub = '要约收购其他'
        return ('被其他公司要约收购', sub)
    if clear_acq:
        return ('收购要约其他公司', '收购要约其他公司')
    return None

# ---------- 股权激励/员工持股 / 业绩预告 / 控制权变更 ----------
_EI_SIGNAL = re.compile(r'(股权激励|股權激勵|限制性股票.{0,8}激励|股票期权激励|股票期權激勵|员工持股计划|員工持股計劃|激励计划|激勵計劃)', re.I)
_EI_NOISE = re.compile(r'(考核管理办法|考核管理辦法|自查表|自查报告|自查報告|核查意见|核查意見|激励对象名单|激勵對象名單|授予名单|公示情况|公示情況|調整.{0,8}授予价格|调整.{0,8}授予价格|调整.{0,8}行权价格|注销.{0,8}期权|註銷.{0,8}期權|内幕信息知情人|內幕信息知情|实施考核|實施考核|决议公告|決議公告|法律意见|法律意見|独立财务顾问|獨立財務顧問|解除限售|解锁|解鎖|行权结果|行權結果|归属期|歸屬期|回购注销|回購註銷)', re.I)
_EI_KEY = re.compile(r'(激励计划.{0,10}草案|激勵計劃.{0,10}草案|员工持股计划.{0,10}草案|員工持股計劃.{0,10}草案|首次授予|授予限制性股票|授予股票期权|非交易过户完成|非交易過戶完成|计划.{0,6}实施进展|計劃.{0,6}實施進展)', re.I)
def classify_incentive(t):
    if not _EI_SIGNAL.search(t) or _EI_NOISE.search(t) or not _EI_KEY.search(t): return None
    if re.search(r'员工持股|員工持股', t): return '员工持股计划'
    if re.search(r'股票期权|股票期權|期权激励|期權激勵', t): return '股票期权激励'
    return '限制性股票激励'

_EA_SIGNAL = re.compile(r'(业绩预告|業績預告|业绩预增|業績預增|业绩预减|業績預減|盈喜|盈警|盈利警告|正面盈利预告|正面盈利預告|盈利预告|盈利預告)', re.I)
_EA_NOISE = re.compile(r'(快报|快報|补充公告|補充公告|修正公告|修正|提示性公告|更正公告|更正|问询函|問詢函|回复|回覆)', re.I)
def classify_preannounce(t):
    if not _EA_SIGNAL.search(t) or _EA_NOISE.search(t): return None
    if re.search(r'(盈利警告|盈警|预减|預減|虧损|亏损)', t): return '负面预警'
    if re.search(r'(业绩预增|業績預增|正面盈利|盈喜|预增|預增)', t): return '正面预增'
    return '业绩预告'

_CT_SIGNAL = re.compile(r'(控制权变更|控制權變更|控制权发生变更|控制權發生變更|控制权拟发生变更|控制權擬發生變更|实际控制人变更|實際控制人變更|实控人变更|控股股东变更|控股股東变更|控股股东.{0,4}实际控制人.{0,4}变更|筹划控制权|籌劃控制權|控制权转让|控制權轉讓|无偿划转|無償劃轉|协议转让.{0,6}控制权|协议转让.{0,10}控股股东)', re.I)
_CT_NOISE = re.compile(r'(变更名称|變更名稱|变更住所|變更住所|工商变更|工商變更|工商信息|名稱及住所|同业竞争承诺|同業競爭承諾|法律意见书|法律意見書|日常关联交易|日常關聯交易|增加.*交易主体|增加.*交易主體)', re.I)
def classify_control(t):
    if not _CT_SIGNAL.search(t) or _CT_NOISE.search(t): return None
    if re.search(r'(变更完成|變更完成|完成过户|完成過戶|控制权发生变更|控制權發生變更|实际控制人变更|實際控制人變更)', t): return '变更完成'
    if re.search(r'(进展|進展|复牌|復牌|批复|批復|合规性确认|合規性確認|过户登记|過戶登記)', t): return '变更进展'
    if re.search(r'(筹划|籌劃|停牌|签署.*协议|簽署.*協議|拟发生变更|擬發生變更|无偿划转|無償劃轉|提示性公告)', t): return '筹划/拟变更'
    return '控制权变更其他'

# 定增/引入战投 (核心节点, 剔除流程稿)
_PL_SIGNAL = re.compile(r'(向特定对象发行|向特定對象發行|非公开发行股票|非公開發行股票|定向增发|定向增發|引入.{0,8}战略投资者|引入.{0,8}戰略投資者)', re.I)
_PL_NOISE = re.compile(r'(问询函回复|問詢函回覆|审核问询|審核問詢|反馈意见|反饋意見|法律意见|法律意見|论证分析|論證分析|可行性分析|募集说明书|募集說明書|书面审核|書面審核|独立财务顾问|獨立財務顧問|核查意见|核查意見|不存在.{0,20}情形|保荐书|保薦書|上市保荐|摊薄|攤薄|即期回报|即期回報|填补措施|填補措施|补充流动资金|補充流動資金|节余募集|節餘募集|募投项目结项|可交换|可交換|公司债券|公司債券|本息兑付|本息兌付|修订稿|修訂稿|修订说明|修訂說明|提交.{0,10}申请文件|申请文件更新|审核中心审核通过|同意注册批复|受理的公告|获受理|獲受理|进展公告|進展公告|预案披露的提示|调整.{0,6}发行方案)', re.I)
def classify_placement(t):
    if not _PL_SIGNAL.search(t) or _PL_NOISE.search(t): return None
    if re.search(r'(发行情况报告书|发行結果|发行结果|发行完成|上市公告书|发行成功)', t): return '定增发行完成'
    if re.search(r'(发行对象|认购对象|获配|获配对象|申购|合规性)', t): return '定增发行对象'
    if re.search(r'(预案|預案|引入.{0,8}战投|引入.{0,8}戰投|战略投资者|戰略投資者|发行方案)', t): return '定增预案/引入战投'
    return None

added = defaultdict(list)
today = datetime.date.today().isoformat()
for r in feed:
    code = r.get('c'); mk = r.get('mk')
    if code not in CODES: continue
    dtfull = str(r.get('dt') or '')
    dt = dtfull[:10]
    if dt < CUT or dt > today: continue
    t = str(r.get('t', ''))
    got = classify_place(t, mk) or classify_cb(t, mk) or classify_bond(t, mk)
    tm = infer_tm(mk, dtfull)
    _x = {'src':'ann','u':r.get('u','')}
    if tm: _x['tm'] = tm
    if got:
        big, sub = got
        added[code].append({'d': dt, 't': big, 'st': sub, 'desc': t, 'x': _x})
    # 减持其他公司: 与融资/特别股息独立, 同一公告可同时命中(一般不会)
    _ro_sub = classify_reduce_other(t)
    if _ro_sub:
        added[code].append({'d': dt, 't': '减持其他公司', 'st': _ro_sub, 'desc': t, 'x': dict(_x)})
    # 增持其他公司: 与减持/融资/特别股息独立, 同一公告可同时命中(一般不会)
    _io_sub = classify_increase_other(t)
    if _io_sub:
        added[code].append({'d': dt, 't': '增持其他公司', 'st': _io_sub, 'desc': t, 'x': dict(_x)})
    # 收购要约 / 被要约收购: 方向识别(本公司是收购方还是被收购标的)
    _of = classify_offer(t, NAMES.get(code, ''))
    if _of:
        _o_dir, _o_sub = _of
        added[code].append({'d': dt, 't': _o_dir, 'st': _o_sub, 'desc': t, 'x': dict(_x)})
    # 股权激励/员工持股
    _ei_sub = classify_incentive(t)
    if _ei_sub:
        added[code].append({'d': dt, 't': '股权激励/员工持股', 'st': _ei_sub, 'desc': t, 'x': dict(_x)})
    # 业绩预告/盈喜盈警
    _ea_sub = classify_preannounce(t)
    if _ea_sub:
        added[code].append({'d': dt, 't': '业绩预告/盈喜盈警', 'st': _ea_sub, 'desc': t, 'x': dict(_x)})
    # 控制权变更
    _ct_sub = classify_control(t)
    if _ct_sub:
        added[code].append({'d': dt, 't': '控制权变更', 'st': _ct_sub, 'desc': t, 'x': dict(_x)})
    # 定增/引入战投
    _pl_sub = classify_placement(t)
    if _pl_sub:
        added[code].append({'d': dt, 't': '定增/引入战投', 'st': _pl_sub, 'desc': t, 'x': dict(_x)})
    # 特别股息: 标题明确
    if any(k in t for k in ['特别股息','特別股息','特殊股息']):
        _x2 = {'src':'ann'}
        if tm: _x2['tm'] = tm
        added[code].append({'d': dt, 't':'宣布特别股息', 'st':'特别股息公告', 'desc': t, 'x': _x2})

# A股 CB 结构化补漏
def em_get(filt, pageSize=500):
    p={'reportName':'RPT_BOND_CB_LIST','columns':'ALL','filter':filt,'source':'SECURITIES','client':'PC','pageSize':str(pageSize),'sortColumns':'PUBLIC_START_DATE','sortTypes':'-1'}
    url='https://datacenter.eastmoney.com/securities/api/data/v1/get?'+urllib.parse.urlencode(p)
    try:
        d=json.loads(urllib.request.urlopen(urllib.request.Request(url,headers=UA_EM),timeout=20).read().decode('utf-8','ignore'))
        return (d.get('result') or {}).get('data') or []
    except Exception: return []
for r in em_get("(PUBLIC_START_DATE>='%s')"%CUT):
    code = str(r.get('CONVERT_STOCK_CODE') or '').strip()
    pub = (str(r.get('PUBLIC_START_DATE') or ''))[:10]
    if not code or code not in CODES or not pub or pub < CUT: continue
    scale = r.get('ACTUAL_ISSUE_SCALE')
    desc = '发行可转债「%s」' % (r.get('SECURITY_NAME_ABBR') or '')
    if scale: desc += ' · 规模%s亿元' % scale
    added[code].append({'d':pub,'t':'发行CB','st':'可转债发行','desc':desc,'x':{'src':'cb_list','bond':str(r.get('SECURITY_CODE') or ''),'scale':scale}})

def _pdate(s):
    y, m, d = map(int, str(s)[:10].split('-'))
    return datetime.date(y, m, d)

# ---------- 增量聚类: 同大类+细分 21 天内视作同一事件(与主管道一致) ----------
clustered = defaultdict(list)
for code, evs in added.items():
    bysub = defaultdict(list)
    for e in evs: bysub[(e['t'], e['st'])].append(e)
    out = []
    for key, lst in bysub.items():
        lst.sort(key=lambda x: x['d'])
        last = None
        for e in lst:
            if last:
                d0 = _pdate(last); d1 = _pdate(e['d'])
                if (d1 - d0).days <= 21: continue
            out.append(e); last = e['d']
    clustered[code] = out

# ---------- 合并进 EV (d+t+st 去重) ----------
n_new = 0
for code, evs in clustered.items():
    node = EV.setdefault(code, {'n': NAMES.get(code, code), 'mkt': MARKETS.get(code, ''), 'ev': []})
    seen = set((e.get('d'), e.get('t'), e.get('st')) for e in node['ev'])
    # 已有事件按 大类+细分 记录最近日期, 避免重复补入近 21 天的同类
    last_by_sub = {}
    for e in node['ev']:
        kk = (e.get('t'), e.get('st')); dd = e.get('d', '')
        if kk not in last_by_sub or dd > last_by_sub[kk]: last_by_sub[kk] = dd
    for e in evs:
        k = (e.get('d'), e.get('t'), e.get('st'))
        if k in seen: continue
        kk = (e['t'], e['st'])
        if kk in last_by_sub:
            d0 = _pdate(last_by_sub[kk]); d1 = _pdate(e['d'])
            if abs((d1 - d0).days) <= 21: continue
        seen.add(k); node['ev'].append(e); n_new += 1
        last_by_sub[kk] = e['d']
    node['ev'].sort(key=lambda x: x.get('d', ''))

# 同步事件计数(用于研究区标签显示), 按各市场重新统计
if 'eventCounts' in D:
    ec = {}
    for t in D.get('types', []):
        cnt = {'all': 0, 'a': 0, 'hk': 0, 'us': 0}
        for _code, _v in EV.items():
            for _e in _v.get('ev', []):
                if _e.get('t') == t:
                    cnt['all'] += 1
                    if _v.get('mkt') in cnt: cnt[_v['mkt']] += 1
        ec[t] = cnt
    D['eventCounts'] = ec

D['asof'] = today
out = prefix + json.dumps(D, ensure_ascii=False, separators=(',', ':')) + ';\n'
_se.write_sharded_event_data(_Path_se(DATA_JS).parent, D)
after = sum(len(v.get('ev', [])) for v in EV.values())
print('新增 %d 条事件, 总计 %d -> %d, asof=%s' % (n_new, before, after, today), flush=True)
