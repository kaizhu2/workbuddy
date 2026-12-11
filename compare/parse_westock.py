#!/usr/bin/env python3
"""把 westock finance 的 Markdown 表格解析为结构化 dict。"""
import re


def parse_md_tables(text):
    """解析输出中的多个 Markdown 表格，返回 [{'header':[...], 'rows':[[...]]}]。
    支持表头行 + 分隔行 + 数据行；忽略 Batch 状态行、标题行。"""
    tables = []
    lines = text.splitlines()
    i = 0
    while i < len(lines):
        line = lines[i].strip()
        if line.startswith('|') and i + 1 < len(lines) and re.match(r'^\|[\s\-:|]+\|$', lines[i + 1].strip()):
            header = [c.strip() for c in line.strip('|').split('|')]
            rows = []
            j = i + 2
            while j < len(lines) and lines[j].strip().startswith('|'):
                cells = [c.strip() for c in lines[j].strip().strip('|').split('|')]
                rows.append(cells)
                j += 1
            tables.append({'header': header, 'rows': rows})
            i = j
        else:
            i += 1
    return tables


def to_num(v):
    if v is None:
        return None
    s = str(v).strip()
    if s in ('', '-', '--', 'None', 'null', 'undefined', 'N/A'):
        return None
    # 去掉千分位逗号、货币符号
    s2 = s.replace(',', '').replace('%', '')
    try:
        f = float(s2)
        # 过滤明显的哨兵值
        if abs(f) > 1e18:
            return None
        return f
    except Exception:
        return None


def table_to_dict(tbl):
    """按 code + EndDate 组织，返回 {code: {EndDate: {field:val}}}"""
    h = tbl['header']
    if 'code' not in h or 'EndDate' not in h:
        return {}
    ci, di = h.index('code'), h.index('EndDate')
    out = {}
    for row in tbl['rows']:
        if len(row) < len(h):
            row = row + [''] * (len(h) - len(row))
        code = row[ci].strip()
        date = row[di].strip()[:10]
        if not code or not date:
            continue
        rec = {}
        for k, col in enumerate(h):
            if k in (ci, di):
                continue
            rec[col] = row[k]
        out.setdefault(code, {})[date] = rec
    return out


if __name__ == '__main__':
    import sys
    txt = sys.stdin.read()
    for t in parse_md_tables(txt):
        print('TABLE header:', t['header'][:6], '... rows:', len(t['rows']))
        d = table_to_dict(t)
        print('  codes:', list(d.keys())[:3])
