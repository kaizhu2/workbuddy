# -*- coding: utf-8 -*-
"""派生统一财务模型：以真实一致预期 EPS/净利为锚，按行业净利率推导营收(标注为C类测算)。"""
import json, math
from universe import ALL

q=json.load(open('consumer_build/quotes.json'))
fc=json.load(open('consumer_build/forecast.json'))
try: AB=json.load(open('consumer_build/abstract.json'))
except: AB={}

# 行业归一化净利率（C类测算锚，用于由一致预期净利反推营收；仅用于演示框架）
SECTOR_NM={
 '食品饮料':0.20,'农林牧渔':0.05,'化妆品':0.12,'商贸零售':0.025,
 '家用电器':0.08,'纺织服装':0.07,'社会服务':0.08,'轻工制造':0.06,
}

# 个股净利率覆盖（基于公司公开财报常见水平，用于 C 类营收测算锚；仅对偏离行业均值较大的龙头设定）
STOCK_NM={
 'hk09992':0.22,'hk09896':0.12,'hk02020':0.09,'hk02331':0.08,'hk02313':0.12,
 'hk09633':0.20,'hk00291':0.10,'hk02319':0.05,'hk00322':0.04,'hk06186':0.12,
 'hk06862':0.06,'hk09987':0.10,'hk09961':0.20,'hk00780':0.15,'hk01179':0.12,
 'hk00300':0.08,'hk06690':0.05,'hk01999':0.10,'hk01880':0.03,'hk02689':0.03,
 'sh600519':0.49,'sz000858':0.35,'sz000568':0.38,'sh600809':0.30,'sz002304':0.20,
 'sh603288':0.22,'sh600887':0.06,'sh605499':0.20,'sz002714':0.05,'sz300498':0.04,
 'sh603605':0.14,'sz300957':0.12,'sh688363':0.10,'sz300979':0.12,'sz002832':0.18,
 'sh601888':0.05,'sz300144':0.25,'sh600690':0.06,'sz000333':0.09,'sz000651':0.08,
 'sh601933':0.01,'sh600415':0.15,'sh600612':0.03,'hk03690':0.05,'hk09988':0.10,
 'hk09618':0.03,'hk01929':0.05,'sh603899':0.08,'sz002078':0.05,'sh603195':0.20,
}

# A股/港股汇率（用于跨市场展示，不跨币种加总）
def shares_yi(mcap, price):
    """总股本(亿股) = 市值(亿元) / 价格"""
    if not mcap or not price: return None
    return mcap/price

def derive():
    out={}
    for s in ALL:
        code=s['code']; mkt=s['market']; sec=s['sector']
        qq=q.get(code,{})
        price=qq.get('price'); mcap=qq.get('mcap'); pe_ttm=qq.get('pe_ttm')
        sh=shares_yi(mcap,price)
        f=fc.get(code) or {}
        rec={'code':code,'name':s['name'],'market':mkt,'sector':sec,
             'price':price,'chg':qq.get('chg'),'mcap':mcap,'pe_ttm':pe_ttm,
             'pb':qq.get('pb'),'high52':qq.get('high52'),'low52':qq.get('low52'),
             'shares':round(sh,2) if sh else None,'years':{}}
        nm_anchor=SECTOR_NM[sec]
        # 若摘要有真实净利率，优先用之（更严谨）
        ab=AB.get(code,{})
        if code in STOCK_NM: nm_anchor=STOCK_NM[code]
        elif ab.get('nm') and 0<ab['nm']<0.6: nm_anchor=round(ab['nm'],4)
        for yr in ['2026','2027','2028']:
            y=f.get(yr) or {}
            eps=y.get('eps')
            if eps is None:
                # 港股用 eps_mean 兜底
                eps=y.get('eps_mean')
            ni=None; rev=None; pe=None; ps=None; pb=None; eps_used=eps
            if mkt=='A':
                # 一致预期 EPS(元)；净利(亿元)=EPS*股本(亿股)
                if eps is not None and sh:
                    ni=round(eps*sh,2)
                    pe=round(price/eps,1) if price and eps>0 else (None if eps<=0 else None)
                # 营收 = 净利/净利率（C类测算）
                if ni is not None and nm_anchor and ni>0:
                    rev=round(ni/nm_anchor,1)
                pb=qq.get('pb')
            else:
                # 港股 EPS 单位是"元"(ET接口已是港元元,非分)，ni_median 单位百万港元
                ni_m=y.get('ni_median')
                if ni_m is not None and ni_m>0:
                    ni=round(ni_m/100,2)  # 百万 -> 亿
                # 港股 EPS 单位为分(港仙)，转换为港元：eps_hkd=eps/100
                eps_hkd = eps/100 if isinstance(eps,(int,float)) else None
                if eps_hkd and price and eps_hkd>0:
                    pe=round(price/eps_hkd,1)
                if ni is not None and nm_anchor and ni>0:
                    rev=round(ni/nm_anchor,1)
                pb=qq.get('pb')
            if rev and mcap: ps=round(mcap/rev,2)
            eps_out = (eps/100 if mkt=='HK' and isinstance(eps,(int,float)) else eps)
            rec['years'][yr]={'eps':round(eps_out,3) if isinstance(eps_out,(int,float)) else None,
                              'ni':ni,'rev':rev,'pe':pe,'ps':ps,'pb':pb,
                              'n':y.get('n'),'src':'A股:同花顺一致预期' if mkt=='A' else '港股:券商预测(ET)'}
        out[code]=rec
    return out

if __name__=='__main__':
    d=derive()
    json.dump(d,open('consumer_build/financials.json','w'),ensure_ascii=False,indent=1)
    print('derived',len(d))
    for c in ['sh600519','sz000858','hk09633','hk09992','sz002714','sh600690']:
        print(c,json.dumps(d[c]['years'],ensure_ascii=False))
