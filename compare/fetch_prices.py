#!/usr/bin/env python3
"""抓取 price-data.json —— 同行业对比页的股价静态数据（前复权到当前股本口径）。

修复记录（P0）：
  旧版直接用腾讯 usfqkline/hkfqkline 的 qfq 复权价，但腾讯 qfq 因子对部分标的
  （HK:2899 / US:FINV / US:LX / US:QFIN）返回污染的复权因子，把历史价压到 0.01~0.5
  并逐日漂移（价格序列多次来回震荡，非拆股台阶），进而污染 valseries 估值序列。
  实测腾讯「不复权」日线对这些标的是干净真实的（FINV 仅 2021-03-11 一次 ADS 台阶），
  污染 100% 来自 qfq 因子。

新策略（数据源优先级）：
  1. 美股/港股：优先东财后复权 fqt=2 归一化到实时价（权威源，peband 同款）；
     东财不可达（限流/IP 被封）时自动降级到：
  2. 腾讯「不复权」日线 + 本地拆股/ADS 检测（识别整齐整数倍台阶，向前重缩放）。
  3. 两路都做参考价 sanity check：任一点 >ref*15 或 <ref/15 判为脏数据整批拒收。
  4. A 股：新浪财经前复权日线（原有逻辑，未变）。

输出：price-data.json  {generated, source, stocks:{ finKey: [[date, close], ...] }}
"""
import json, time, urllib.request, urllib.error, datetime, sys, re, subprocess, statistics

OUT = 'price-data.json'
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'}
UA_B = {'User-Agent': UA['User-Agent'], 'Referer': 'https://quote.eastmoney.com/'}

TX_RAW = 'https://web.ifzq.gtimg.cn/appstock/app/kline/kline?param={p}'
EM_KLINE = 'https://push2his.eastmoney.com/api/qt/stock/kline/get'
SINA = 'https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol={s}&scale=240&ma=no&datalen={n}'
TXQ = 'https://qt.gtimg.cn/q='
REF_RATIO = 15.0     # sanity check：单日价偏离参考价超过 15 倍即拒收
SPLIT_STEP = 1.5     # 相邻比值 >1.5 或 <1/1.5 视为候选拆股/ADS 台阶


def get(url, tries=3, enc='utf-8', hdr=None):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=hdr or UA)
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.read().decode(enc, 'ignore')
        except Exception as e:
            if i == tries - 1:
                print('  FAIL', str(e)[:60], file=sys.stderr)
                return None
            time.sleep(0.8 * (i + 1))
    return None


# ---------- 参考价快照 ----------
def ref_prices(codes):
    """批量查腾讯行情快照参考价。codes: ['FINV.N','00700',...] → {code: price}"""
    out = {}
    for i in range(0, len(codes), 30):
        chunk = codes[i:i + 30]
        txt = get(TXQ + ','.join(chunk), enc='gbk')
        if not txt:
            continue
        for line in txt.split('\n'):
            m = re.match(r'v_([a-zA-Z0-9._]+)="([^"]*)"', line)
            if not m:
                continue
            f = m.group(2).split('~')
            try:
                px = float(f[3])
                if px > 0:
                    out[m.group(1)] = px
            except Exception:
                pass
    return out


def sanity(rows, ref):
    """参考价校验：只校验「最新价」是否与快照参考价吻合（检测接口数量级错位）。
    注意：不能用当前参考价去卡历史价——AMD 从 13 涨到 437、LX 从 14 跌到 0.7
    都是真实走势，全历史卡比例会误杀。历史价的正确性由拆股/ADS 台阶算法保证。"""
    if not rows or not (ref and ref > 0):
        return rows, True
    last = rows[-1][1]
    if last > ref * REF_RATIO or last < ref / REF_RATIO:
        return [], False        # 最新价数量级错位 → 整批拒收（腾讯 qfq 污染即此类）
    return rows, True


# ---------- 腾讯不复权日线（干净主源） ----------
def tx_raw(key, want=2800):
    """腾讯不复权日线，从最新往前翻页。key 如 usFINV.N / hk02899。"""
    all_rows = {}
    end = ''
    for page in range(6):
        take = min(1000, want)
        p = f'{key},day,,{end},{take}'
        txt = get(TX_RAW.format(p=p))
        if not txt:
            break
        try:
            node = (json.loads(txt).get('data') or {}).get(key) or {}
        except Exception:
            break
        arr = node.get('day') or []
        if not arr:
            break
        for x in arr:
            if isinstance(x, list) and len(x) >= 3:
                try:
                    c = float(x[2])
                    if c > 0:
                        all_rows[x[0][:10]] = c
                except Exception:
                    pass
        if len(arr) < take:
            break
        end = arr[0][0]
        time.sleep(0.25)
    return sorted(all_rows.items())


def local_adjust(rows):
    """本地拆股/ADS 台阶检测：识别相邻比值接近整数倍(2~20)的台阶，向前重缩放。
    参照 peband 港股 qfq 比值法与 technical/data.js::repair。
    从新到旧扫描：某日价格相对次日为约 1/N（或 N 倍），则更早历史乘以该比例。"""
    if not rows:
        return rows
    f = 1.0
    out = [(d, c) for d, c in rows]   # new→old 处理在下面按索引
    # 从最新往最早走，遇到台阶就更新累积因子，应用到更早的点
    adj = [0.0] * len(rows)
    adj[-1] = rows[-1][1]
    for i in range(len(rows) - 2, -1, -1):
        a, b = rows[i][1], rows[i + 1][1]   # a=更早, b=更晚
        r = b / a if a > 0 else 1.0
        # 找最接近的整数倍（2~20），容差 12%
        step = 1.0
        for n in range(2, 21):
            if abs(r - n) / n < 0.12:
                step = n
                break
            if abs(r - 1.0 / n) * n < 0.12:
                step = 1.0 / n
                break
        if step != 1.0:
            f *= step
        adj[i] = a * f
    return [(rows[i][0], round(adj[i], 4)) for i in range(len(rows))]


# ---------- 东财后复权（可选优先源） ----------
def em_secid(code, tv):
    """code: 'US:FINV' 等；tv: tvTicker 如 'FINV.N'。返回东财 secid。"""
    mkt, num = code.split(':', 1)
    if mkt == 'US':
        mm = re.match(r'^[A-Z.\-]+\.([A-Z]{1,2})$', tv or '')
        ex = mm.group(1) if mm else ''
        m = 106 if ex == 'N' else 107 if ex == 'AM' else 105
        return f'{m}.{num.replace(".", "_")}'
    if mkt == 'HK':
        return f'116.{num.zfill(5)}'
    return None


def em_kline(secid, want=2800):
    """东财 fqt=2 后复权日线。用 curl -4 规避 IPv6；短超时快速失败以让路给兜底。"""
    all_rows = {}
    end = '20500101'
    for page in range(2):
        u = f'{EM_KLINE}?secid={secid}&klt=101&fqt=2&fields1=f1,f2,f3&fields2=f51,f53&lmt=2000&end={end}'
        try:
            p = subprocess.run(
                ['curl', '-4', '-s', '--max-time', '9', '-A', UA_B['User-Agent'],
                 '-H', 'Referer: https://quote.eastmoney.com/', u],
                capture_output=True, text=True, timeout=12)
            j = json.loads(p.stdout)
            kl = ((j.get('data') or {}).get('klines') or [])
        except Exception:
            return []
        if not kl:
            return []
        rows = []
        for x in kl:
            q = x.split(',')
            try:
                if q[0] and float(q[1]) > 0:
                    rows.append((q[0][:10], float(q[1])))
            except Exception:
                pass
        for d, c in rows:
            all_rows[d] = c
        if len(rows) < 2000:
            break
        end = rows[0][0].replace('-', '')
    return sorted(all_rows.items())


def em_normalize(rows, ref):
    """后复权序列归一化到参考价：最新点锚定为 ref，历史按比例缩放。"""
    if not rows or not (ref and ref > 0):
        return []
    anchor = rows[-1][1]
    k = ref / anchor
    return [(d, round(c * k, 4)) for d, c in rows]


def sina_kline(sym):
    txt = get(SINA.format(s=sym, n=2800))
    if not txt:
        return []
    try:
        arr = json.loads(txt)
    except Exception:
        return []
    return [(r['day'], float(r['close'])) for r in arr
            if r.get('day') and r.get('close') and float(r['close']) > 0]


def tv_tickers(codes):
    """批量查美股 tvTicker 与参考价（一次请求）。"""
    q = ','.join('us' + c for c in codes)
    txt = get(TXQ + q, enc='gbk')
    out = {}
    if not txt:
        return out
    for line in txt.split('\n'):
        m = re.match(r'v_us([A-Z.\-]+)="([^"]*)"', line)
        if not m:
            continue
        f = m.group(2).split('~')
        if len(f) > 3:
            out[m.group(1)] = {'tv': f[2], 'ref': float(f[3]) if _num(f[3]) else None}
    return out


def _num(x):
    try:
        return float(x) > 0
    except Exception:
        return False


def main():
    fin = json.load(open('fin-data.json'))
    stocks = fin['stocks']
    us_codes = [k[3:] for k in stocks if k.startswith('US:')]
    us_info = tv_tickers(us_codes)
    print('美股 tvTicker 数:', len(us_info), file=sys.stderr)

    USE_EM = '--no-em' not in sys.argv   # 默认尝试东财；--no-em 纯腾讯兜底（限流时用）
    out = {}
    total = len(stocks)
    src_stat = {'em': 0, 'tx': 0, 'sina': 0, 'bad': 0}
    for idx, key in enumerate(sorted(stocks.keys()), 1):
        rows, src = [], ''
        ref = None
        if key.startswith('US:'):
            code = key[3:]
            info = us_info.get(code) or {}
            tv = info.get('tv') or code
            ref = info.get('ref')
            qkey = 'us' + tv
            if USE_EM:
                sid = em_secid(key, tv)
                raw = em_kline(sid) if sid else []
                rows, ok = sanity(raw, ref)
                if ok and rows:
                    rows = em_normalize(rows, ref)
                    src = 'em'
            if not rows:
                raw = tx_raw('us' + tv) or tx_raw('us' + code)
                if not raw:               # 临时限流/网络抖动 → 退避后重试一次
                    time.sleep(1.5)
                    raw = tx_raw('us' + tv) or tx_raw('us' + code)
                rows, ok = sanity(raw, ref)
                if ok and rows:
                    rows = local_adjust(rows)
                    src = 'tx'
        elif key.startswith('HK:'):
            num = key[3:].zfill(5)
            r = ref_prices(['hk' + num])
            ref = r.get('hk' + num)
            if USE_EM:
                raw = em_kline(f'116.{num}')
                rows, ok = sanity(raw, ref)
                if ok and rows:
                    rows = em_normalize(rows, ref)
                    src = 'em'
            if not rows:
                raw = tx_raw('hk' + num)
                if not raw:               # 临时限流/网络抖动 → 退避后重试一次
                    time.sleep(1.5)
                    raw = tx_raw('hk' + num)
                rows, ok = sanity(raw, ref)
                if ok and rows:
                    rows = local_adjust(rows)
                    src = 'tx'
        elif key.startswith('A:'):
            num = key[2:]
            sym = ('sh' if num[0] == '6' else 'sz') + num
            rows = sina_kline(sym)
            src = 'sina' if rows else ''

        seen = {}
        for d, c in rows:
            seen[d[:10]] = c
        arr = [[d, seen[d]] for d in sorted(seen)]
        cut = (datetime.date.today() - datetime.timedelta(days=365 * 10 + 20)).isoformat()
        arr = [r for r in arr if r[0] >= cut]
        out[key] = arr
        if arr:
            src_stat['sina' if src == 'sina' else 'em' if src == 'em' else 'tx' if src == 'tx' else 'bad'] += 1
        else:
            src_stat['bad'] += 1
        print(f'[{idx}/{total}] {key:12s} {src:4s} {len(arr):5d} pts  '
              f'{arr[0][0] if arr else "-"}~{arr[-1][0] if arr else "-"}', flush=True)
        time.sleep(0.35)
    result = {
        'generated': datetime.datetime.now().isoformat(timespec='seconds'),
        'source': '东财后复权fqt=2(优先) / 腾讯不复权+本地拆股检测(兜底) / 新浪前复权(A股); 含参考价sanity check',
        'stocks': out,
    }
    with open(OUT, 'w') as f:
        json.dump(result, f, separators=(',', ':'))
    import os
    print(f'\nWrote {OUT}: {os.path.getsize(OUT)/1024:.0f} KB, {total} stocks, 来源统计 {src_stat}')


if __name__ == '__main__':
    main()
