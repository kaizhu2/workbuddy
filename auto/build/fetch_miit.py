#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""工信部「减免车辆购置税的新能源汽车车型目录」抓取器。
源：工信部装备工业发展中心 miit-eidc.org.cn 公告发布（每月一批）。
每批附件3为 .doc，含乘用车车型：企业、型号、通用名称、类型、续驶里程、电池能量。
历史覆盖 2024-07（第384批）至今，>2 年。输出 data/miit_data.js。
依赖：catdoc（apt install catdoc）。
"""
import os, re, json, time, subprocess, sys, html as H

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'data')
RAW = os.path.join(HERE, 'miit_raw.json')
OUT = os.path.join(DATA, 'miit_data.js')
CACHE = os.path.join(HERE, '.cache_miit')
os.makedirs(CACHE, exist_ok=True)

BASE = 'https://www.miit-eidc.org.cn'
DP = BASE + '/module/web/jpage/dataproxy.jsp?col=1&webid=12&path=/&columnid=1691&sourceContentType=1&unitid=4638&webname=x&permissiontype=0&perPage=100&page=%d'

def get(url, tries=3):
    for i in range(tries):
        r = subprocess.run(['curl','-sL','-k','-A','Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120','-m','30',url],
                           capture_output=True)
        b = r.stdout or b''
        if len(b) > 500:
            return b.decode('utf-8', errors='ignore')
        time.sleep(1.2)
    return ''

def harvest_index():
    arts = {}
    for p in (1, 3):
        h = get(DP % p)
        for link, y, mo, d, title in re.findall(
                r"href='(/art/(\d{4})/(\d{1,2})/(\d{1,2})/art_1691_\d+\.html)'\s+title='([^']*)'", h):
            t = H.unescape(title)
            bm = re.search(r'第(\d+)批', t)
            if bm and '道路机动车辆生产企业及产品' in t:
                b = int(bm.group(1))
                arts[b] = {'batch': b, 'date': '%s-%02d-%02d' % (y, int(mo), int(d)),
                           'url': BASE + link}
    return arts

def find_doc3(article_url):
    h = get(article_url)
    # 找标题含「减免车辆购置税」的 doc 附件
    for m in re.finditer(r'''href=["']([^"']+\.doc)["'][^>]*>\s*([^<]*)''', h, re.I):
        label = H.unescape(re.sub(r'<[^>]+>', '', m.group(2))).strip()
        if '购置税' in label:
            return m.group(1)
    # 兜底：取第3个 doc
    docs = re.findall(r'''href=["']([^"']+\.doc)["']''', h, re.I)
    return docs[2] if len(docs) >= 3 else None

def doc_text(doc_url, batch):
    cf = os.path.join(CACHE, 'miit_%03d.doc' % batch)
    tf = os.path.join(CACHE, 'miit_%03d.txt' % batch)
    if os.path.exists(tf) and os.path.getsize(tf) > 200:
        return open(tf, encoding='utf-8', errors='ignore').read()
    if not os.path.exists(cf) or os.path.getsize(cf) < 1000:
        blob = ''
        for i in range(3):
            r = subprocess.run(['curl','-sL','-k','-A','Mozilla/5.0','-m','40',doc_url], capture_output=True)
            if len(r.stdout) > 1000:
                blob = r.stdout; break
            time.sleep(1)
        if not blob: return ''
        open(cf, 'wb').write(blob)
    r = subprocess.run(['catdoc','-d','utf-8',cf], capture_output=True)
    t = r.stdout.decode('utf-8', errors='ignore') if isinstance(r.stdout, bytes) else r.stdout
    if t: open(tf,'w',encoding='utf-8').write(t)
    return t

def parse_models(text, batch):
    """解析乘用车段。catdoc 把每条记录拆成两行：
       行A: 序号<TAB>企业<TAB>车辆型号<TAB>通用名称
       行B: 产品名称<TAB>续驶里程<TAB>整备质量<TAB>电池质量<TAB>电池能量
    """
    lines = [l.rstrip('\n') for l in text.split('\n')]
    models = []
    section = None       # '纯电' / '插混'
    in_passenger = False
    last_ent = ''
    pending = None       # 行A 暂存

    def clean_num(x):
        return x.strip() if x else None

    for i, raw in enumerate(lines):
        s = raw.strip()
        if not s: continue
        # 章节切换
        if re.match(r'^[一二三四五]、', s):
            if '插电式' in s or '混合动力' in s: section = '插混'
            elif '纯电动' in s: section = '纯电'
            elif '燃料电池' in s: section = None
            in_passenger = False
            pending = None
            continue
        if re.match(r'^[（(][一二三四][)）]', s):
            in_passenger = '乘用车' in s
            pending = None
            continue
        if not in_passenger or not section:
            continue
        # 表头行忽略
        if '序号' in s and ('车辆型号' in s or '企业名称' in s): continue
        if '续驶里程' in s or '整备质量' in s or '蓄电池' in s or s == '备注': continue

        # 行A：序号 + 可能的企业 + 型号 + 通用名
        m = re.match(r'^(\d{1,3})\s+(.*)$', s)
        if m and not pending:
            rank = int(m.group(1)); rest = m.group(2)
            toks = re.split(r'\s+', rest.strip())
            ent = ''; ti = 0
            # 企业名：连续含中文且非「牌」结尾的 token
            while ti < len(toks) and re.search(r'[\u4e00-\u9fa5]', toks[ti]) and not re.match(r'^[A-Za-z0-9]', toks[ti]):
                ent += toks[ti]; ti += 1
            if re.search(r'公司|集团|厂|有限', ent): last_ent = ent
            # 型号：字母数字组合
            code = ''
            while ti < len(toks) and not re.match(r'^[A-Za-z0-9]{3,}', toks[ti]): ti += 1
            if ti < len(toks):
                code = toks[ti]; ti += 1
            gname = ' '.join(toks[ti:]) if ti < len(toks) else ''
            if code and re.match(r'^[A-Za-z0-9]{4,}', code):
                pending = {'rank':rank, 'ent':last_ent or ent, 'code':code, 'gname':gname}
            continue

        # 行A续：仅型号+通用名（企业名在上一行末，序号独占一行）
        if not pending and re.match(r'^[A-Za-z0-9]{4,}\s+', s):
            toks = re.split(r'\s+', s)
            pending = {'rank': len(models)+1, 'ent':last_ent, 'code':toks[0], 'gname':' '.join(toks[1:])}
            continue

        # 行B：产品名称 + 数值（当 pending 存在）
        if pending:
            full = pending['gname'] + ' ' + s   # 合并行A尾与行B
            toks = re.split(r'\s+', full.strip())
            ptype = ''
            for t in toks:
                if re.search(r'轿车|乘用车|多用途|运动型|越野|旅行车|客车', t):
                    ptype = t; break
            nums_all = [float(x) for x in re.findall(r'(\d+(?:\.\d+)?)', full)]
            # 里程：第一个 >=100 的数；电池能量：最后一个 10~250 的数
            rng = next((x for x in nums_all if 100 <= x <= 1500), None)
            bat = next((x for x in reversed(nums_all) if 10 <= x <= 250), None)
            nums = [rng, bat] if rng is not None and bat is not None else []
            # 通用名 = ptype 之前的 token（去掉型号）
            gtoks = []
            for t in toks:
                if t == pending['code']: continue
                if re.search(r'轿车|乘用车|多用途|运动型|越野|旅行车|客车', t): break
                if re.match(r'^\d+(?:\.\d+)?$', t): break
                gtoks.append(t)
            gname = ' '.join(gtoks).strip() or pending['code']
            pending.update({
                'type': ptype,
                'range': nums[0] if len(nums)>=1 else None,
                'battery': nums[1] if len(nums)>=2 else None,
                'power': section
            })
            models.append({
                'rank': pending['rank'], 'brand': pending['ent'],
                'model': gname, 'code': pending['code'],
                'type': ptype, 'range': pending['range'],
                'battery': pending['battery'], 'power': section
            })
            pending = None
            continue
    # 去重
    seen, out = set(), []
    for m in models:
        k = (m['code'], m['model'])
        if k in seen: continue
        seen.add(k); out.append(m)
    return out

def main():
    arts = harvest_index()
    # 仅保留 >=380（2024-07 起，2+ 年）
    arts = {b:a for b,a in arts.items() if b >= 380}
    if not arts:
        print('[MIIT] 未找到批次', file=sys.stderr); return 1
    raw = {'meta': {'source':'工业和信息化部装备工业发展中心 · 减免车辆购置税的新能源汽车车型目录',
                    'unit':'辆', 'note':'工信部每月发布一批，含车型通用名称、续驶里程、电池能量等备案参数。'},
           'batches': []}
    if os.path.exists(RAW):
        try:
            old = json.load(open(RAW, encoding='utf-8'))
            raw['batches'] = old.get('batches', [])
        except Exception: pass
    have = {b['batch'] for b in raw['batches']}
    for b in sorted(arts):
        if b in have: continue
        a = arts[b]
        durl = find_doc3(a['url'])
        if not durl:
            print('  ! 第%d批 无附件'%b, file=sys.stderr); continue
        t = doc_text(durl, b)
        ms = parse_models(t, b)
        if not ms:
            print('  ! 第%d批 无车型'%b, file=sys.stderr); continue
        raw['batches'].append({'batch':b, 'date':a['date'], 'models':ms})
        raw['batches'].sort(key=lambda x:x['batch'])
        json.dump(raw, open(RAW,'w',encoding='utf-8'), ensure_ascii=False)
        print('  ✓ 第%d批 %s: %d 款, 首 %s' % (b, a['date'], len(ms), ms[0]['model']), file=sys.stderr)
        time.sleep(0.4)
    # 写 JS
    js = {'meta': dict(raw['meta'], generated_at=time.strftime('%Y-%m-%d %H:%M')),
          'batches': raw['batches']}
    s = '/* 由 fetch_miit.py 自动生成，请勿手改。源：工信部装备工业发展中心 */\n'
    s += 'window.MIIT_DATA = ' + json.dumps(js, ensure_ascii=False, indent=1) + ';\n'
    open(OUT,'w',encoding='utf-8').write(s)
    print('[MIIT] 完成: %d 批 -> %s' % (len(raw['batches']), OUT), file=sys.stderr)
    return 0 if len(raw['batches']) >= 10 else 1

if __name__ == '__main__':
    sys.exit(main())
