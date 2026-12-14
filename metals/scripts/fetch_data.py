#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""有色金属研究终端 · 真实行情抓取
数据源：腾讯 qt.gtimg.cn（A/HK/US 实时快照）、东方财富 push2his（A股日K）、新浪 hq.sinajs.cn（外盘/内盘期货快照）
输出：data/market.json
"""
import json, os, re, time, datetime, urllib.request, urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', 'data', 'market.json'))
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36'}

# (name, market, code, metal, tx_symbol, em_secid)
UNIVERSE = [
    # 黄金
    ('紫金矿业','A','601899','金','sh601899','1.601899'),
    ('山东黄金','A','600547','金','sh600547','1.600547'),
    ('中金黄金','A','600489','金','sh600489','1.600489'),
    ('赤峰黄金','A','600988','金','sh600988','1.600988'),
    ('山金国际','A','000975','金','sz000975','0.000975'),
    ('湖南黄金','A','002155','金','sz002155','0.002155'),
    ('紫金矿业','HK','02899','金','hk02899',None),
    ('山东黄金','HK','01787','金','hk01787',None),
    ('招金矿业','HK','01818','金','hk01818',None),
    ('中国黄金国际','HK','02099','金','hk02099',None),
    ('Newmont','US','NEM','金','usNEM',None),
    ('Barrick Mining','US','B','金','usB',None),
    ('Agnico Eagle','US','AEM','金','usAEM',None),
    ('Franco-Nevada','US','FNV','金','usFNV',None),
    # 铜
    ('洛阳钼业','A','603993','铜','sh603993','1.603993'),
    ('江西铜业','A','600362','铜','sh600362','1.600362'),
    ('铜陵有色','A','000630','铜','sz000630','0.000630'),
    ('西部矿业','A','601168','铜','sh601168','1.601168'),
    ('金诚信','A','603979','铜','sh603979','1.603979'),
    ('洛阳钼业','HK','03993','铜','hk03993',None),
    ('江西铜业','HK','00358','铜','hk00358',None),
    ('中国有色矿业','HK','01258','铜','hk01258',None),
    ('Freeport-McMoRan','US','FCX','铜','usFCX',None),
    ('Southern Copper','US','SCCO','铜','usSCCO',None),
    ('Ivanhoe Mines','US','IVPAF','铜','usIVPAF',None),
    # 铝
    ('中国铝业','A','601600','铝','sh601600','1.601600'),
    ('云铝股份','A','000807','铝','sz000807','0.000807'),
    ('神火股份','A','000933','铝','sz000933','0.000933'),
    ('天山铝业','A','002532','铝','sz002532','0.002532'),
    ('南山铝业','A','600219','铝','sh600219','1.600219'),
    ('中国铝业','HK','02600','铝','hk02600',None),
    ('中国宏桥','HK','01378','铝','hk01378',None),
    ('Alcoa','US','AA','铝','usAA',None),
    ('Rio Tinto','US','RIO','铝','usRIO',None),
    # 锂
    ('赣锋锂业','A','002460','锂','sz002460','0.002460'),
    ('天齐锂业','A','002466','锂','sz002466','0.002466'),
    ('盐湖股份','A','000792','锂','sz000792','0.000792'),
    ('中矿资源','A','002738','锂','sz002738','0.002738'),
    ('永兴材料','A','002756','锂','sz002756','0.002756'),
    ('赣锋锂业','HK','01772','锂','hk01772',None),
    ('天齐锂业','HK','09696','锂','hk09696',None),
    ('Albemarle','US','ALB','锂','usALB',None),
    ('SQM','US','SQM','锂','usSQM',None),
    # 钨
    ('厦门钨业','A','600549','钨','sh600549','1.600549'),
    ('中钨高新','A','000657','钨','sz000657','0.000657'),
    ('章源钨业','A','002378','钨','sz002378','0.002378'),
    ('翔鹭钨业','A','002842','钨','sz002842','0.002842'),
    # 稀土
    ('北方稀土','A','600111','稀土','sh600111','1.600111'),
    ('中国稀土','A','000831','稀土','sz000831','0.000831'),
    ('金力永磁','A','300748','稀土','sz300748','0.300748'),
    ('中科三环','A','000970','稀土','sz000970','0.000970'),
    ('宁波韵升','A','600366','稀土','sh600366','1.600366'),
    ('金力永磁','HK','06680','稀土','hk06680',None),
    ('MP Materials','US','MP','稀土','usMP',None),
]

SINA_FUT = {
    'hf_GC':'COMEX黄金', 'hf_CAD':'LME铜', 'hf_ALI':'LME铝',
    'nf_AU2612':'沪金', 'nf_CU2612':'沪铜', 'nf_AL2612':'沪铝',
    'nf_LC2701':'碳酸锂', 'nf_AG2612':'沪银',
}

def get(url, headers=None, decode='utf-8', tries=3):
    h = dict(UA); h.update(headers or {})
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=h)
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.read().decode(decode, 'ignore')
        except Exception as e:
            if i == tries - 1:
                print('  FAIL', url[:70], str(e)[:60]); return None
            time.sleep(1 + i)

def fetch_tx():
    out = {}
    syms = [u[4] for u in UNIVERSE]
    for i in range(0, len(syms), 30):
        chunk = syms[i:i+30]
        txt = get('https://qt.gtimg.cn/q=' + ','.join(chunk), decode='gbk')
        if not txt: continue
        for line in txt.split('\n'):
            m = re.match(r'v_([A-Za-z0-9._]+)="([^"]*)"', line.strip())
            if not m: continue
            f = m.group(2).split('~')
            if len(f) < 34: continue
            try:
                px = float(f[3]); chg = float(f[32])
            except Exception: continue
            if px <= 0: continue
            rec = {'px': px, 'chg': chg}
            # 字段索引随市场不同：A股 f[45]=流通市值 f[46]=总市值 f[39]=PE f[38]=? ; 港股 f[39]=PE f[46]=总市值; 美股 f[39]=PE
            for idx, key in [(39,'pe'),(46,'mcap'),(38,'pe2'),(45,'floatcap')]:
                try: rec[key] = float(f[idx])
                except Exception: pass
            try: rec['amp'] = float(f[43])
            except Exception: pass
            try: rec['turn'] = float(f[38])
            except Exception: pass
            try: rec['hi'] = float(f[33]); rec['lo'] = float(f[34])
            except Exception: pass
            rec['ts'] = f[30] if len(f) > 30 else ''
            out[m.group(1)] = rec
        time.sleep(0.2)
    return out

def fetch_sina():
    txt = get('https://hq.sinajs.cn/list=' + ','.join(SINA_FUT.keys()),
              headers={'Referer':'https://finance.sina.com.cn'}, decode='gbk')
    out = {}
    if not txt: return out
    for line in txt.split('\n'):
        m = re.match(r'var hq_str_(\w+)="([^"]*)"', line.strip())
        if not m: continue
        code, raw = m.group(1), m.group(2)
        if not raw: continue
        f = raw.split(',')
        try:
            if code.startswith('hf_'):
                # 外盘: 当前价,,买,卖,高,低,时间,昨收,开盘,...,日期,名称
                last, prev = float(f[0]), float(f[7]); hi, lo = float(f[4]), float(f[5])
                chg = (last/prev-1)*100 if prev else 0
                date = f[12] if len(f)>12 else ''
                out[code] = {'name':SINA_FUT[code],'px':last,'chg':round(chg,2),'hi':hi,'lo':lo,'date':date}
            else:
                # 内盘: 名称,时间,开,高,低,昨结,买,卖,最新,结算,昨收,...,日期
                # f[2]=开 f[3]=高 f[4]=低；最高/最低须取 f[3]/f[4]，勿用开盘价充当最高价
                last, prev = float(f[8]), float(f[10]); hi, lo = float(f[3]), float(f[4])
                chg = (last/prev-1)*100 if prev else 0
                date = f[17] if len(f)>17 else ''
                out[code] = {'name':SINA_FUT[code],'px':last,'chg':round(chg,2),'hi':hi,'lo':lo,'date':date}
        except Exception as e:
            print('  sina parse', code, str(e)[:40])
    return out

def fetch_kline(secid, beg='20251201'):
    url = ('https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=' + secid +
           '&ut=fa5fd1943c7b386f172d6893dbfba10b&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58&klt=101&fqt=1&beg=' + beg + '&end=20500101&lmt=400')
    txt = get(url, headers={'Referer':'https://quote.eastmoney.com/'})
    if not txt: return []
    try:
        d = json.loads(txt)
        kl = (d.get('data') or {}).get('klines') or []
        out = []
        for row in kl:
            p = row.split(',')
            out.append({'d':p[0], 'o':float(p[1]), 'c':float(p[2]), 'h':float(p[3]), 'l':float(p[4])})
        return out
    except Exception as e:
        print('  kline', secid, str(e)[:50]); return []

def main():
    print('抓取腾讯行情...')
    tx = fetch_tx()
    print('  抓取到', len(tx), '只标的')
    print('抓取新浪期货...')
    fut = fetch_sina()
    print('  抓取到', len(fut), '个期货')
    print('抓取A股日K线...')
    kl = {}
    for name, mkt, code, metal, sym, secid in UNIVERSE:
        if not secid: continue
        k = fetch_kline(secid)
        if k: kl[sym] = k
        time.sleep(0.15)
    print('  抓取到', len(kl), '条日K序列')
    result = {
        'meta': {'asof': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
                 'note': '腾讯qt.gtimg.cn实时快照/东方财富日K/新浪外盘内盘期货；行情仅供研究演示'},
        'quotes': tx, 'futures': fut, 'klines': kl,
        'universe': [{'n':u[0],'m':u[1],'c':u[2],'metal':u[3],'tx':u[4]} for u in UNIVERSE]
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(result, open(OUT,'w',encoding='utf-8'), ensure_ascii=False, separators=(',',':'))
    print('写入', OUT, os.path.getsize(OUT), 'bytes')

if __name__ == '__main__':
    main()
