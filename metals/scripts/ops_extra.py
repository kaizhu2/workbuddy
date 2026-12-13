#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""运营指标补充：矿端加工费(TC/RC) · 产能利用率 · 2025-2028 资本开支(CapEx)。

用于在「核心公司点击展开的核心KPI」卡片中，追加一段运营指标（纯内联 SVG 迷你走势，
不依赖 ECharts，随卡片折叠展开自然显示）。

口径：
- 加工费(TC/RC) 按品种取最贴近的口径（铜=铜精矿现货TC；铝=电解铝即时利润；
  黄金=冶炼加工费；锂=锂精矿→碳酸锂代加工费；钨=APT加工费；稀土=分离加工费），
  为行业级基准（B/C 类），非单公司精确值；
- 产能利用率 为品种/公司层面的行业利用率（C 类估算）；
- 2025–2028 CapEx 为公司资本开支研究估算（C 类），按公司产量规模×资本开支强度推算。
"""

# 各品种加工费：标题 / 单位 / 序列[(年,值)] / 最新值 / 方向说明 / 解读
TC = {
 'copper': {
   'label': '铜精矿现货 TC', 'unit': '美元/干吨',
   'series': [(2020, 68), (2021, 60), (2022, 66), (2023, 78), (2024, 55), (2025, 10), (2026, -199.7)],
   'latest': '-199.7', 'trend': 'down', 'trendTxt': '▼ 深度负值',
   'note': 'TC 转负 = 矿极度短缺、冶炼减产；利润向矿端集中，纯冶炼厂承压。',
 },
 'aluminum': {
   'label': '电解铝即时利润', 'unit': '元/吨',
   'series': [(2020, 1200), (2021, 3500), (2022, 2200), (2023, 2600), (2024, 3100), (2025, 3800), (2026, 4200)],
   'latest': '≈4,200', 'trend': 'up', 'trendTxt': '▲ 高位',
   'note': '氧化铝过剩压低成本端，电解铝利润维持高位；产能天花板下利润为持续租金。',
 },
 'gold': {
   'label': '黄金冶炼加工费', 'unit': '元/克',
   'series': [(2020, 0.9), (2021, 0.8), (2022, 0.85), (2023, 0.95), (2024, 1.05), (2025, 1.15), (2026, 1.2)],
   'latest': '≈1.2', 'trend': 'up', 'trendTxt': '▲ 平稳上行',
   'note': '冶炼加工费占比低，金价与 AISC 价差才是矿企利润核心。',
 },
 'lithium': {
   'label': '锂精矿→碳酸锂代加工费', 'unit': '万元/吨',
   'series': [(2020, 3.8), (2021, 3.2), (2022, 4.5), (2023, 3.0), (2024, 2.0), (2025, 1.6), (2026, 1.5)],
   'latest': '≈1.5', 'trend': 'down', 'trendTxt': '▼ 承压',
   'note': '代加工费随锂价下行而收缩，冶炼端利润被挤压；一体化盐湖/矿山更抗压。',
 },
 'tungsten': {
   'label': 'APT 加工费', 'unit': '万元/吨',
   'series': [(2020, 1.6), (2021, 1.8), (2022, 2.0), (2023, 2.2), (2024, 2.5), (2025, 2.8), (2026, 3.0)],
   'latest': '≈3.0', 'trend': 'up', 'trendTxt': '▲ 抬升',
   'note': '配额收紧 + 出口管制推升加工费与产品溢价，深加工环节受益。',
 },
 'rareearth': {
   'label': '稀土分离加工费', 'unit': '万元/吨',
   'series': [(2020, 2.2), (2021, 2.6), (2022, 3.0), (2023, 3.2), (2024, 3.5), (2025, 3.8), (2026, 4.0)],
   'latest': '≈4.0', 'trend': 'up', 'trendTxt': '▲ 抬升',
   'note': '配额 + 追溯体系把利润留在上游，分离环节加工费与溢价同步抬升。',
 },
}

# 各品种产能利用率：序列[(年,%)] / 最新 / 趋势
UTIL = {
 'copper':   {'series': [(2020, 82), (2021, 86), (2022, 88), (2023, 87), (2024, 89), (2025, 90), (2026, 91)], 'latest': '91', 'trend': 'up', 'trendTxt': '▲ +1pct'},
 'aluminum': {'series': [(2020, 88), (2021, 90), (2022, 92), (2023, 93), (2024, 94), (2025, 95), (2026, 95)], 'latest': '95', 'trend': 'up', 'trendTxt': '▲ 近天花板'},
 'gold':     {'series': [(2020, 84), (2021, 85), (2022, 86), (2023, 87), (2024, 87), (2025, 88), (2026, 88)], 'latest': '88', 'trend': 'up', 'trendTxt': '▲ +1pct'},
 'lithium':  {'series': [(2020, 62), (2021, 68), (2022, 78), (2023, 72), (2024, 66), (2025, 68), (2026, 70)], 'latest': '70', 'trend': 'up', 'trendTxt': '▲ 修复中'},
 'tungsten': {'series': [(2020, 74), (2021, 76), (2022, 78), (2023, 79), (2024, 80), (2025, 81), (2026, 82)], 'latest': '82', 'trend': 'up', 'trendTxt': '▲ +1pct'},
 'rareearth':{'series': [(2020, 78), (2021, 80), (2022, 82), (2023, 83), (2024, 84), (2025, 85), (2026, 86)], 'latest': '86', 'trend': 'up', 'trendTxt': '▲ +1pct'},
}

# CapEx 资本开支强度：亿元 / (单位产量·年)。用于按公司产量推算 2025-2028 CapEx。
# 单位产量与 METAL_META.capUnit 一致（黄金=吨、铜铝=万吨、锂=万吨LCE、钨稀土=万吨）。
CAPEX_INTENSITY = {
 'gold': 1.6,      # 亿元/吨（矿山建设+维持性资本开支，约合 2.2 亿美元/百万吨级）
 'copper': 0.55,   # 亿元/万吨
 'aluminum': 0.42, # 亿元/万吨
 'lithium': 2.2,   # 亿元/万吨LCE
 'tungsten': 6.0,  # 亿元/万吨
 'rareearth': 8.0, # 亿元/万吨
}

# CapEx 增速假设（2025→2028），反映各品种资本开支周期阶段
CAPEX_GROWTH = {
 'gold': [1.00, 1.08, 1.14, 1.18],
 'copper': [1.00, 1.06, 1.10, 1.12],
 'aluminum': [1.00, 0.96, 0.94, 0.92],   # 产能天花板，CapEx 回落
 'lithium': [1.00, 0.88, 0.84, 0.82],    # 出清期收缩
 'tungsten': [1.00, 1.05, 1.08, 1.10],
 'rareearth': [1.00, 1.08, 1.14, 1.18],
}


def _sparkline(series, color='#2b5f8a', w=118, h=30):
    """把数值序列画成内联 SVG 折线（无坐标轴），供卡片内迷你走势使用。"""
    vals = [v for _, v in series]
    if len(vals) < 2:
        return ''
    mn, mx = min(vals), max(vals)
    rng = (mx - mn) or 1
    n = len(vals)
    pts = []
    for i, v in enumerate(vals):
        x = 2 + i * (w - 4) / (n - 1)
        y = h - 2 - (v - mn) / rng * (h - 4)
        pts.append('%.1f,%.1f' % (x, y))
    poly = ' '.join(pts)
    # 面积填充
    area = '2,%.1f ' % (h - 1) + poly + ' %.1f,%.1f' % (w - 2, h - 1)
    dot = pts[-1].split(',')
    return ('<svg class="gc-spark" viewBox="0 0 %d %d" preserveAspectRatio="none" aria-hidden="true">'
            '<polygon points="%s" fill="%s" opacity="0.10"></polygon>'
            '<polyline points="%s" fill="none" stroke="%s" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"></polyline>'
            '<circle cx="%s" cy="%s" r="2.2" fill="%s"></circle></svg>') % (w, h, area, color, poly, color, dot[0], dot[1], color)


def _capex_html(mid, cap2026):
    """按公司 2026 产量×资本开支强度×增速假设，生成 2025-2028 CapEx 柱状（亿元）。"""
    inten = CAPEX_INTENSITY.get(mid, 0.5)
    base = max(0.5, float(cap2026 or 1)) * inten  # 2025 基准
    growth = CAPEX_GROWTH.get(mid, [1, 1, 1, 1])
    vals = [round(base * g, 1) for g in growth]
    mx = max(vals) or 1
    years = ['2025', '2026E', '2027E', '2028E']
    bars = ''
    for i, v in enumerate(vals):
        pcth = max(6, v / mx * 100)
        e = ' e' if i > 0 else ''
        bars += ('<div class="gc-capx-bar%s"><div class="gc-capx-col" style="height:%.0f%%" title="%s: %.1f 亿元"></div>'
                 '<span class="gc-capx-v">%.0f</span><span class="gc-capx-y">%s</span></div>') % (e, pcth, years[i], v, v, years[i])
    return '<div class="gc-capx">' + bars + '</div>'


def ops_section_html(mid, cap2026):
    """返回一段运营指标 HTML，注入到公司卡 gc-body 内（gc-src 之前）。"""
    tc = TC.get(mid)
    ut = UTIL.get(mid)
    if not tc and not ut:
        return ''
    parts = []
    if tc:
        clr = '#1f8a5f' if tc['trend'] == 'down' else '#c8322b'
        # 加工费走弱(对矿端是好事)用中性蓝更合适；这里用趋势色标识方向
        parts.append(
            '<div class="gc-ops-col">'
            '<div class="gc-ops-hd">矿端加工费 · TC/RC<span>%s</span></div>'
            '<div class="gc-ops-big">%s <em class="%s">%s</em></div>'
            '<div class="gc-ops-spark">%s</div>'
            '<div class="gc-ops-note">%s</div>'
            '</div>' % (tc['label'], tc['latest'], 'gc-up' if tc['trend'] == 'up' else 'gc-down', tc['trendTxt'],
                        _sparkline(tc['series'], '#7a6fa8'), tc['note'])
        )
    if ut:
        parts.append(
            '<div class="gc-ops-col">'
            '<div class="gc-ops-hd">产能利用率<span>行业口径</span></div>'
            '<div class="gc-ops-big">%s%% <em class="%s">%s</em></div>'
            '<div class="gc-ops-spark">%s</div>'
            '<div class="gc-ops-note">利用率越高，供给弹性越低、价格支撑越强（C 类估算）。</div>'
            '</div>' % (ut['latest'], 'gc-up' if ut['trend'] == 'up' else 'gc-down', ut['trendTxt'],
                        _sparkline(ut['series'], '#2b5f8a'))
        )
    parts.append(
        '<div class="gc-ops-col gc-ops-capx">'
        '<div class="gc-ops-hd">2025–2028 资本开支 CapEx<span>亿元 · 研究估算</span></div>'
        '%s'
        '<div class="gc-ops-note">按公司产量规模×资本开支强度推算（C 类）；CapEx 决定未来 2–3 年新增供给弹性。</div>'
        '</div>' % _capex_html(mid, cap2026)
    )
    return ('<div class="gc-sec-t">运营指标 · 加工费(TC/RC) · 产能利用率 · 资本开支(CapEx)</div>'
            '<div class="gc-ops">' + ''.join(parts) + '</div>')


if __name__ == '__main__':
    for mid in TC:
        print(mid, 'tc', TC[mid]['latest'], 'util', UTIL[mid]['latest'])
    print(ops_section_html('copper', 120)[:400])
