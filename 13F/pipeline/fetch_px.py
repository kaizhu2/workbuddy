# -*- coding: utf-8 -*-
"""Ultra-fast US Stock Price, Split & Market-Cap fetch library:
- Bulk MarketCap + Sector + Country: 1 single request to Nasdaq Screener (all 7,000+ US stocks in ~2s via curl)
- History + Splits + AdjClose + QuoteType: Yahoo Finance /v8/finance/chart/{sym}?range=4y&interval=1d&events=div,splits
"""
import json, os, time, datetime, ssl, gzip, subprocess, urllib.request, urllib.parse

BASE = os.path.dirname(os.path.abspath(__file__))
_SSL_CTX = ssl.create_default_context()
UA_YF = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36',
    'Accept': 'application/json',
    'Accept-Encoding': 'gzip, deflate',
}


def parse_date(s):
    return datetime.datetime.strptime(str(s)[:10], '%Y-%m-%d').date()


def _get_json(url, headers, tries=2, timeout=10):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout, context=_SSL_CTX) as r:
                d = r.read()
                if r.headers.get('Content-Encoding') == 'gzip':
                    d = gzip.decompress(d)
                txt = d.decode('utf-8', 'replace')
                if txt.strip().startswith('{'):
                    return json.loads(txt)
        except Exception:
            if i == tries - 1:
                return None
            time.sleep(0.3 * (i + 1))
    return None


def num(x):
    if x is None:
        return None
    try:
        s = str(x).replace('$', '').replace(',', '').strip()
        return float(s) if s else None
    except Exception:
        return None


def yf_sym(ticker):
    return str(ticker).upper().strip().replace('.', '-').replace('/', '-')


def refresh_nasdaq_screener(out_path=None):
    """Fetch fresh Nasdaq Screener (all US stocks: symbol, name, lastsale, marketCap, sector, country) in 1 request!"""
    out_path = out_path or os.path.join(BASE, 'nasdaq_screener.json')
    url = 'https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=10000&download=true'
    mcap_map = {}
    try:
        r = subprocess.run([
            'curl', '-s', '--max-time', '25',
            '-A', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36',
            '-H', 'Accept: application/json',
            '-H', 'Origin: https://www.nasdaq.com',
            '-H', 'Referer: https://www.nasdaq.com/',
            url
        ], stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
        txt = r.stdout.decode('utf-8', 'replace')
        if txt.strip().startswith('{'):
            j = json.loads(txt)
            rows = (j.get('data') or {}).get('rows') or []
            if len(rows) > 3000:
                open(out_path, 'w', encoding='utf-8').write(txt)
    except Exception:
        pass
    # Load from file (fresh or existing fallback)
    if os.path.exists(out_path):
        try:
            j = json.load(open(out_path, encoding='utf-8'))
            for row in (j.get('data') or {}).get('rows') or []:
                sym = (row.get('symbol') or '').upper().strip().replace('/', '.')
                mc = num(row.get('marketCap'))
                px = num(row.get('lastsale'))
                if sym and (mc or px):
                    mcap_map[sym] = {'mcap': mc, 'px': px}
        except Exception:
            pass
    return mcap_map


def fetch_yf_chart(ticker, qdates):
    """Fetch 4y daily split-adjusted close, total-return adjclose, split events, latest price & quoteType."""
    sym = yf_sym(ticker)
    url = f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range=4y&interval=1d&events=div,splits'
    j = _get_json(url, UA_YF, tries=2, timeout=10)
    if not j:
        return None
    res = (j.get('chart') or {}).get('result') or []
    if not res:
        return None
    r0 = res[0]
    meta = r0.get('meta') or {}
    ts_list = r0.get('timestamp') or []
    ind = r0.get('indicators') or {}
    quote0 = (ind.get('quote') or [{}])[0]
    closes = quote0.get('close') or []
    adj0 = (ind.get('adjclose') or [{}])[0]
    adjcloses = adj0.get('adjclose') or closes

    by_close = {}
    by_adj = {}
    for i, ts in enumerate(ts_list):
        c = closes[i] if i < len(closes) else None
        a = adjcloses[i] if i < len(adjcloses) else c
        if c is not None and c > 0:
            dt = datetime.datetime.utcfromtimestamp(int(ts)).date()
            by_close[dt] = float(c)
            if a is not None and a > 0:
                by_adj[dt] = float(a)

    if not by_close:
        return None

    dates_sorted = sorted(by_close.keys())
    def qval(by_map, qd_str):
        qd = parse_date(qd_str)
        best = None
        for dt in dates_sorted:
            if dt <= qd and dt in by_map:
                best = (dt, by_map[dt])
            elif dt > qd:
                break
        if best and (qd - best[0]).days <= 20:
            return round(best[1], 4)
        return None

    q_arr = [qval(by_close, qd) for qd in qdates]
    adj_arr = [qval(by_adj, qd) for qd in qdates]

    ev_splits = ((r0.get('events') or {}).get('splits') or {})
    splits = []
    for ev in ev_splits.values():
        nm = float(ev.get('numerator') or 0)
        dn = float(ev.get('denominator') or 0)
        ts = ev.get('date')
        if nm > 0 and dn > 0 and ts:
            dt_s = datetime.datetime.utcfromtimestamp(int(ts)).date().isoformat()
            ratio = nm / dn
            if abs(ratio - 1.0) > 1e-4:
                splits.append([dt_s, round(ratio, 6)])
    splits.sort()

    sf_arr = []
    for qd in qdates:
        f = 1.0
        for sdt, ratio in splits:
            if sdt > qd:
                f *= ratio
        sf_arr.append(round(f, 6))

    px = meta.get('regularMarketPrice') or by_close[dates_sorted[-1]]
    px_date = dates_sorted[-1].isoformat()
    qtype = (meta.get('instrumentType') or '').upper()
    return {
        'q': [round(x, 2) if x is not None else None for x in q_arr],
        'adjq': adj_arr,
        'px': round(float(px), 4) if px else None,
        'pxDate': px_date,
        'splits': splits,
        'sf': sf_arr,
        'qtype': qtype,
    }
