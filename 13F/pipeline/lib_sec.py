# -*- coding: utf-8 -*-
"""SEC EDGAR 13F fetch & XML parsing library (zero external deps, Py 3.6+ & 3.11+ compatible).
Fixes:
- Uses built-in xml.etree.ElementTree (no BeautifulSoup/lxml dependency)
- Scans filings.files archives when needed (so mega-filers like BlackRock/StateStreet don't miss older quarters)
- Parses primary_doc.xml <amendmentType> so 'NEW HOLDINGS' amendments MERGE into base 13F-HR instead of overwriting it!
- Excludes Put/Call options (putCall) and debt/convertible Principal Amount (sshPrnamtType == 'PRN')
- Handles entity CIK continuity (BlackRock 1364742->2012383, Vanguard 102909->2100119+2100121)
"""
import urllib.parse, urllib.request, json, os, time, re, gzip, ssl, threading
import xml.etree.ElementTree as ET

BASE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(BASE, 'cache', 'filings')
os.makedirs(CACHE, exist_ok=True)
UA = {'User-Agent': 'Research Desk research@workbuddy.cn', 'Accept-Encoding': 'gzip, deflate'}
_SSL_CTX = ssl.create_default_context()
lock = threading.Lock()

QUARTERS = []
for y in range(2023, 2029):
    for q, md in [(1, '03-31'), (2, '06-30'), (3, '09-30'), (4, '12-31')]:
        QUARTERS.append(f'{y}-{md}')
QUARTERS = [q for q in QUARTERS if '2023-03-31' <= q <= '2028-12-31']
QSET = set(QUARTERS)

# Entity continuity mapping: canonical CIK -> list of constituent CIKs (for 12-quarter stitching)
ENTITY_CIKS = {
    '2012383': ['2012383', '1364742'],          # BlackRock (new + legacy)
    '2100119': ['2100119', '2100121', '102909'],  # Vanguard Group (2026 split + legacy)
}

DEBT_TITLE_KW = (
    'NOTE', 'DBCV', 'CONV', 'DEBT', 'BOND', 'WARRANT', 'WRT', 'RIGHT',
    'SR NT', 'SUB NT', 'FRN', 'MTN', 'DEB',
)


def is_debt_title(title):
    t = (title or '').upper().strip()
    if not t:
        return False
    # Allow ETFs whose title happens to say BOND ETF / SHORT TRM BOND if handled by SH,
    # only block actual corporate notes/warrants/rights
    if 'ETF' in t or 'ISHARES' in t or 'VANGUARD' in t or 'SPDR' in t:
        return False
    return any(k in t for k in DEBT_TITLE_KW)


def get(url, cache=None, tries=3, fresh=False):
    if cache and not fresh and os.path.exists(cache):
        try:
            return open(cache, encoding='utf-8').read()
        except Exception:
            pass
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=30, context=_SSL_CTX) as r:
                data = r.read()
                if r.headers.get('Content-Encoding') == 'gzip':
                    data = gzip.decompress(data)
                s = data.decode('utf-8', 'replace')
                if cache:
                    with lock:
                        tmp = cache + '.tmp'
                        open(tmp, 'w', encoding='utf-8').write(s)
                        os.replace(tmp, cache)
                return s
        except Exception:
            if i == tries - 1:
                return None
            time.sleep(0.8 * (i + 1))


def _scan_submissions(cik, fresh=True, min_quarter='2023-12-31'):
    """Collect all 13F-HR / 13F-HR/A filings across recent + archive submission files."""
    s = get(f'https://data.sec.gov/submissions/CIK{int(cik):010d}.json',
            os.path.join(CACHE, f'sub_{int(cik)}.json'), fresh=fresh)
    if not s:
        return []
    try:
        d = json.loads(s)
    except Exception:
        return []

    found = []
    def collect(block):
        forms = block.get('form', [])
        dates = block.get('filingDate', [])
        reps = block.get('reportDate', [])
        accs = block.get('accessionNumber', [])
        for i, f in enumerate(forms):
            if f in ('13F-HR', '13F-HR/A') and i < len(reps) and reps[i] in QSET and reps[i] >= min_quarter:
                found.append({'cik': int(cik), 'quarter': reps[i], 'filed': dates[i], 'form': f, 'acc': accs[i]})

    rec = d.get('filings', {}).get('recent', {})
    collect(rec)

    # Check archive files if recent doesn't reach back to min_quarter
    rec_dates = rec.get('filingDate', [])
    oldest_recent = rec_dates[-1] if rec_dates else '9999-99-99'
    if oldest_recent > min_quarter:
        for af in d.get('filings', {}).get('files', []):
            if af.get('filingTo', '') < min_quarter:
                continue
            af_name = af.get('name')
            if not af_name:
                continue
            as_ = get(f'https://data.sec.gov/submissions/{af_name}',
                      os.path.join(CACHE, af_name), fresh=False)
            if as_:
                try:
                    collect(json.loads(as_))
                except Exception:
                    pass
    return found


def pick_filings(cik, fresh=True, min_quarter='2023-12-31'):
    """Return {quarter: [filings_in_chronological_order]} so RESTATEMENT vs NEW HOLDINGS can be merged cleanly."""
    all_fl = _scan_submissions(cik, fresh=fresh, min_quarter=min_quarter)
    by_q = {}
    for fl in all_fl:
        by_q.setdefault(fl['quarter'], []).append(fl)
    res = []
    for q in sorted(by_q.keys()):
        lst = sorted(by_q[q], key=lambda x: (x['filed'], 0 if x['form'] == '13F-HR' else 1, x['acc']))
        res.append({'quarter': q, 'filings': lst, 'filed': lst[-1]['filed'], 'acc': lst[-1]['acc'], 'form': lst[-1]['form']})
    return res


def _strip_ns(tag):
    return tag.split('}')[-1] if '}' in tag else tag


def _amendment_type(cik, acc_nodash, items):
    """Read primary_doc.xml to check if 13F-HR/A is RESTATEMENT or NEW HOLDINGS."""
    prim = [it['name'] for it in items if it['name'].lower().endswith('.xml') and 'primary' in it['name'].lower()]
    if not prim:
        return 'RESTATEMENT'
    u = f'https://www.sec.gov/Archives/edgar/data/{int(cik)}/{acc_nodash}/{urllib.parse.quote(prim[0])}'
    x = get(u, os.path.join(CACHE, f'prim_{int(cik)}_{acc_nodash}.xml'), fresh=False)
    if not x:
        return 'RESTATEMENT'
    m = re.search(r'<(?:\w+:)?amendmentType>\s*([^<]+?)\s*</', x, re.I)
    return m.group(1).strip().upper() if m else 'RESTATEMENT'


def _parse_single_filing(cik, acc, form='13F-HR'):
    """Parse one accession's infoTable XML -> (amendment_type, rows)."""
    acc_nd = acc.replace('-', '')
    url = f'https://www.sec.gov/Archives/edgar/data/{int(cik)}/{acc_nd}/index.json'
    s = get(url, os.path.join(CACHE, f'idx_{int(cik)}_{acc_nd}.json'), fresh=False)
    if not s:
        return 'BASE', []
    try:
        items = json.loads(s)['directory']['item']
    except Exception:
        return 'BASE', []

    atype = 'BASE'
    if form == '13F-HR/A':
        atype = _amendment_type(cik, acc_nd, items)

    xmls = [it['name'] for it in items if it['name'].lower().endswith('.xml') and 'primary' not in it['name'].lower()]
    if not xmls:
        return atype, []
    xmls.sort(key=lambda n: int(next((it.get('size') or 0 for it in items if it['name'] == n), 0)), reverse=True)

    for fn in xmls[:2]:
        u = f'https://www.sec.gov/Archives/edgar/data/{int(cik)}/{acc_nd}/{urllib.parse.quote(fn)}'
        x = get(u, os.path.join(CACHE, f'xml_{int(cik)}_{acc_nd}_{fn}'), fresh=False)
        if not x:
            continue
        try:
            root = ET.fromstring(x.encode('utf-8'))
        except Exception:
            continue
        out = []
        for elem in root.iter():
            if _strip_ns(elem.tag).lower() != 'infotable':
                continue
            vals = {}
            sh_amt = 0.0
            sh_type = 'SH'
            for ch in elem:
                tag = _strip_ns(ch.tag).lower()
                if tag == 'shrsorprnamt':
                    for sub in ch:
                        st = _strip_ns(sub.tag).lower()
                        txt = (sub.text or '').strip()
                        if st == 'sshprnamt':
                            try:
                                sh_amt = float(txt.replace(',', ''))
                            except Exception:
                                sh_amt = 0.0
                        elif st == 'sshprnamttype':
                            sh_type = txt.upper()
                else:
                    vals[tag] = (ch.text or '').strip()
            pc = vals.get('putcall', '').strip()
            if pc:
                continue  # Exclude Put/Call options!
            if sh_type == 'PRN':
                continue  # Exclude debt/convertible principal amount!
            tclass = vals.get('titleofclass', '')
            if is_debt_title(tclass):
                continue
            cusip = vals.get('cusip', '').upper().strip()[:9]
            issuer = vals.get('nameofissuer', '')
            try:
                value = int(round(float(vals.get('value', '0').replace(',', ''))))
            except Exception:
                value = 0
            if cusip and value > 0 and sh_amt > 0:
                out.append({'c': cusip, 'n': issuer, 't': tclass, 'v': value, 's': sh_amt})
        if out:
            return atype, out
    return atype, []


def parse_filing(cik, fl_group):
    """Parse a quarter's filing group (base 13F-HR + any 13F-HR/A amendments).
    - RESTATEMENT replaces previous rows
    - NEW HOLDINGS merges into existing rows (fixes Berkshire/Pershing/ThirdPoint bug!)
    """
    filings = fl_group.get('filings') or [fl_group]
    merged = []
    for fl in filings:
        fcik = fl.get('cik', cik)
        atype, rows = _parse_single_filing(fcik, fl['acc'], fl.get('form', '13F-HR'))
        if not rows:
            continue
        if atype == 'NEW HOLDINGS' and merged:
            merged.extend(rows)
        else:
            merged = rows
    return merged
