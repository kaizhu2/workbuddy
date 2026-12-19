/* ============================================================================
 * fundamental/app.js — 深度基本面研究终端 UI 渲染与交互控制层 (v2.0)
 * ============================================================================ */
'use strict';

(() => {
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const ESC = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const isN = v => typeof v === 'number' && isFinite(v);
  const f1 = v => isN(v) ? v.toFixed(1) : '—';
  const f2 = v => isN(v) ? v.toFixed(2) : '—';
  const f0 = v => isN(v) ? Math.round(v).toLocaleString('en-US') : '—';
  const spct = (v, d = 1) => isN(v) ? (v >= 0 ? '+' : '') + v.toFixed(d) + '%' : '—';
  const fmtYi = (v, d = 1) => isN(v) ? (v / 1e8).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
  const fmtCap = (v, sym) => {
    if (!isN(v)) return '—';
    const yi = v / 1e8;
    if (Math.abs(yi) >= 10000) return sym + (yi / 10000).toFixed(2) + '万亿';
    return sym + yi.toLocaleString('en-US', { maximumFractionDigits: 1 }) + '亿';
  };

  const CHARTS = {};
  let STATE = null;
  let BAND_METRIC = 'ntmPe';
  let VAL_OVERRIDE = null;

  /* -------------------- 主题、涨跌色与渐变色辅助 -------------------- */
  function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
  function pal() {
    const up = (window.WB && window.WB.upColor) ? window.WB.upColor() : '#c8322b';
    const down = (window.WB && window.WB.downColor) ? window.WB.downColor() : '#1f8a5f';
    const dark = isDark();
    return {
      up, down,
      blue: dark ? '#6fa8d6' : '#2b5f8a',
      blueSoft: dark ? 'rgba(111,168,214,0.22)' : 'rgba(43,95,138,0.16)',
      gold: dark ? '#d4ac5a' : '#a9812f',
      purple: dark ? '#9b88cf' : '#5b4a8a',
      teal: dark ? '#4fb5b1' : '#2f7d7a',
      ink: dark ? '#e6edf3' : '#101418',
      ink2: dark ? '#b8c4d0' : '#3d4750',
      ink3: dark ? '#8b98a6' : '#6b7580',
      grid: dark ? 'rgba(139,152,166,0.14)' : '#eef1f4',
      line: dark ? '#344150' : '#dce1e7',
      bandArea: dark ? 'rgba(111,168,214,0.09)' : 'rgba(43,95,138,0.06)',
    };
  }

  function vGrad(topColor, botAlpha = 0.35) {
    if (!window.echarts || !echarts.graphic) return topColor;
    return new echarts.graphic.LinearGradient(0, 0, 0, 1, [
      { offset: 0, color: topColor },
      { offset: 1, color: hexToRgba(topColor, botAlpha) },
    ]);
  }
  function hGrad(rightColor, leftAlpha = 0.55) {
    if (!window.echarts || !echarts.graphic) return rightColor;
    return new echarts.graphic.LinearGradient(0, 0, 1, 0, [
      { offset: 0, color: hexToRgba(rightColor, leftAlpha) },
      { offset: 1, color: rightColor },
    ]);
  }
  function hexToRgba(hex, a) {
    if (!hex || hex[0] !== '#' || (hex.length !== 7 && hex.length !== 4)) return hex;
    let r, g, b;
    if (hex.length === 7) {
      r = parseInt(hex.slice(1, 3), 16); g = parseInt(hex.slice(3, 5), 16); b = parseInt(hex.slice(5, 7), 16);
    } else {
      r = parseInt(hex[1] + hex[1], 16); g = parseInt(hex[2] + hex[2], 16); b = parseInt(hex[3] + hex[3], 16);
    }
    return `rgba(${r},${g},${b},${a})`;
  }

  function getChart(id) {
    const el = document.getElementById(id);
    if (!el || !window.echarts) return null;
    if (CHARTS[id]) { try { CHARTS[id].dispose(); } catch (e) {} }
    const inst = echarts.init(el);
    CHARTS[id] = inst;
    return inst;
  }

  function setStatus(msg, isErr) {
    const bar = $('#statusBar'), tx = $('#statusText');
    if (!msg) { bar.className = 'status-bar'; return; }
    bar.className = 'status-bar on' + (isErr ? ' err' : '');
    bar.querySelector('.spin').style.display = isErr ? 'none' : 'inline-block';
    tx.textContent = msg;
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 300);
  }

  /* -------------------- 1. 头部 + 5 KPI 卡片 + Live 条 + 跨模块条 -------------------- */
  function renderHero(res) {
    const { sym, name, mp, q, fund, m, val, score, qual, crossMod, rates } = res;
    $('#stockHead').style.display = 'flex';
    $('#shName').textContent = name;
    $('#shCode').textContent = sym.code;
    const mktEl = $('#shMkt');
    mktEl.textContent = mp.label + ' · ' + sym.cur;
    mktEl.className = 'mkt-pill ' + sym.mkt;
    $('#shBadge').textContent = qual.badge;
    const vd = $('#shVerdict');
    vd.textContent = `${score.total} 分 · ${score.verdict}`;
    vd.className = 'verdict-pill ' + score.cls;
    $('#shSub').textContent = qual.subtitle;

    const chgPct = (q && q.price > 0 && q.prev > 0) ? (q.price / q.prev - 1) * 100 : null;
    const chgCls = chgPct == null ? 'flat' : (chgPct > 0 ? 'up' : chgPct < 0 ? 'down' : 'flat');
    const upCls = val.compUpside == null ? 'flat' : (val.compUpside >= 5 ? 'up' : val.compUpside <= -8 ? 'down' : 'flat');
    const spreadCls = m.roicSpread == null ? 'flat' : (m.roicSpread >= 2 ? 'up' : m.roicSpread < 0 ? 'down' : 'flat');

    const kpiHtml = [
      `<div class="mkt-card" style="--ac:var(--purple)">
        <div class="mc-hd"><span class="mc-badge">评</span><span class="mc-name">综合基本面评分</span><span class="mc-cnt">完整度 ${score.completeness}%</span></div>
        <div class="mc-big ${score.cls}">${score.total}<small>/ 100</small></div>
        <div class="mc-grid">
          <div class="mc-cell"><div class="mc-lbl">F-Score 排雷</div><div class="mc-val">${m.fScore != null ? m.fScore + ' / 9' : '—'}</div></div>
          <div class="mc-cell"><div class="mc-lbl">评级结论</div><div class="mc-val">${ESC(score.verdict.split(' · ')[0])}</div></div>
        </div>
      </div>`,
      `<div class="mkt-card" style="--ac:var(--blue)">
        <div class="mc-hd"><span class="mc-badge">价</span><span class="mc-name">实时行情与市值</span><span class="mc-cnt">${sym.cur}</span></div>
        <div class="mc-big ${chgCls}">${val.price != null ? mp.sym + f2(val.price) : '—'}<small class="${chgCls}">${spct(chgPct, 2)}</small></div>
        <div class="mc-grid">
          <div class="mc-cell"><div class="mc-lbl">总市值</div><div class="mc-val">${fmtCap(m.mcapQuote, mp.sym)}</div></div>
          <div class="mc-cell"><div class="mc-lbl">股息率 / PEG</div><div class="mc-val">${m.dy != null ? f1(m.dy) + '%' : '—'} / ${val.peg != null ? f2(val.peg) : '—'}</div></div>
        </div>
      </div>`,
      `<div class="mkt-card" style="--ac:var(--gold)">
        <div class="mc-hd"><span class="mc-badge">效</span><span class="mc-name">盈利与资本回报</span><span class="mc-cnt">${m.isFinancial ? 'ROE vs Ke' : 'ROIC vs WACC'}</span></div>
        <div class="mc-big ${spreadCls}">${m.roic != null ? f1(m.roic) + '%' : (m.roe != null ? f1(m.roe) + '%' : '—')}<small>${m.roic != null ? 'ROIC' : 'ROE'}</small></div>
        <div class="mc-grid">
          <div class="mc-cell"><div class="mc-lbl">ROE / 毛利率</div><div class="mc-val">${f1(m.roe)}% / ${f1(m.gm)}%</div></div>
          <div class="mc-cell"><div class="mc-lbl">经济利差</div><div class="mc-val ${spreadCls}">${spct(m.roicSpread, 1)}</div></div>
        </div>
      </div>`,
      `<div class="mkt-card" style="--ac:var(--teal)">
        <div class="mc-hd"><span class="mc-badge">现</span><span class="mc-name">现金流与造血力</span><span class="mc-cnt">${m.stmtCur}</span></div>
        <div class="mc-big">${m.ocfToNi != null ? f2(m.ocfToNi) + '×' : (m.dy != null ? f2(m.dy) + '%' : '—')}<small>${m.ocfToNi != null ? '收现比' : '股息率'}</small></div>
        <div class="mc-grid">
          <div class="mc-cell"><div class="mc-lbl">自由现金流</div><div class="mc-val">${m.fcf != null ? fmtYi(m.fcf, 1) + '亿' : '—'}</div></div>
          <div class="mc-cell"><div class="mc-lbl">FCF 收益率</div><div class="mc-val">${m.fcfYield != null ? f1(m.fcfYield) + '%' : '—'}</div></div>
        </div>
      </div>`,
      `<div class="mkt-card" style="--ac:var(--up)">
        <div class="mc-hd"><span class="mc-badge">估</span><span class="mc-name">五维合理估值锚</span><span class="mc-cnt">${val.pePct != null ? val.pePct + '%分位' : '交叉锚定'}</span></div>
        <div class="mc-big ${upCls}">${val.compMid != null ? mp.sym + f2(val.compMid) : '—'}<small class="${upCls}">${spct(val.compUpside, 1)}</small></div>
        <div class="mc-grid">
          <div class="mc-cell"><div class="mc-lbl">NTM PE / EV·EBITDA</div><div class="mc-val">${f1(val.curPe)}× / ${m.evToEbitda != null ? f1(m.evToEbitda) + '×' : '—'}</div></div>
          <div class="mc-cell"><div class="mc-lbl">PVGO 成长占比</div><div class="mc-val">${val.pvgo != null ? f1(val.pvgo) + '%' : '—'}</div></div>
        </div>
      </div>`,
    ].join('');
    $('#kpis').innerHTML = kpiHtml;

    const latestYear = m.last ? m.last.year + '年报' : '—';
    const nextRel = (fund && fund.nextReleaseDate) || '—';
    const secTxt = [(fund && fund.sector), (fund && fund.industry)].filter(Boolean).join(' / ') || qual.archetype;
    const tpTxt = val.tpMean ? `${mp.sym}${f2(val.tpMean)} (${spct(val.price ? (val.tpMean / val.price - 1) * 100 : null, 1)})` : '—';
    const fxNote = rates && rates.CNY ? `L1汇率: 1USD=${rates.CNY.toFixed(2)}CNY/${rates.HKD.toFixed(2)}HKD` : '实时汇率对齐';
    const stripItems = [
      { n: '所属行业 / 赛道', p: secTxt, c: res.profile && res.profile.employees ? `员工 ${f0(res.profile.employees)} 人` : '跨市场标准分类' },
      { n: '财报原币 / 最新年报', p: `${m.stmtCur} · ${latestYear}`, c: res.usedFallback ? '东财限流·已启用核验年报底稿' : fxNote },
      { n: '营收 / 净利复合增速', p: `${spct(m.revCagr, 1)} / ${spct(m.niCagr, 1)}`, c: m.spanY ? `近 ${m.spanY} 年年化 CAGR` : '多期年报' },
      { n: '一致预期 NTM EPS 增速', p: spct(val.impliedGrowth, 1), c: `来源：${(fund && fund.consensusSource) || 'TradingView'}` },
      { n: '一致目标价 / 下次财报', p: tpTxt, c: `下次财报预计：${nextRel}` },
    ];
    $('#liveStrip').innerHTML = stripItems.map(it =>
      `<div class="it"><div class="n">${ESC(it.n)}</div><div class="p">${ESC(it.p)}</div><div class="c">${ESC(it.c)}</div></div>`
    ).join('');

    renderCrossModStrip(sym, crossMod);

    $('#hdmeta').textContent = `${name} (${sym.code}) · 更新于 ${(q && q.time) || res.generatedAt}`;
  }

  function renderCrossModStrip(sym, crossMod) {
    const box = $('#crossModStrip');
    if (!box) return;
    const items = [];
    const c = crossMod && crossMod.conclusion;
    const l3 = crossMod && crossMod.l3;
    const r3 = crossMod && crossMod.revision3y;

    if (c && (c.score != null || c.total != null)) {
      const sc = c.score != null ? c.score : c.total;
      items.push(`<span class="cross-m">21D综合结论: <b>${Number(sc).toFixed(1)}分</b>${c.rank ? ` (#${c.rank})` : ''}</span>`);
    }
    if (l3 && l3.tech != null) {
      const ts = typeof l3.tech === 'object' ? (l3.tech.score ?? l3.tech.total) : l3.tech;
      if (isN(ts)) items.push(`<span class="cross-m">技术面评分: <b>${ts.toFixed(0)}</b></span>`);
    }
    if (r3 && (r3.rev_90d != null || r3.rev_30d != null)) {
      const rv = r3.rev_90d != null ? r3.rev_90d : r3.rev_30d;
      const lbl = r3.rev_90d != null ? '90D预期修正' : '30D预期修正';
      items.push(`<span class="cross-m">${lbl}: <b class="${rv > 0 ? 'up' : rv < 0 ? 'down' : ''}">${spct(rv, 1)}</b></span>`);
    }
    if (l3 && l3.ah != null) {
      const ah = typeof l3.ah === 'object' ? l3.ah.premium : l3.ah;
      if (isN(ah)) items.push(`<span class="cross-m">AH溢价: <b>${spct(ah, 1)}</b></span>`);
    }
    if (l3 && l3.fraud != null) {
      const fr = typeof l3.fraud === 'object' ? (l3.fraud.level || l3.fraud.mscore) : l3.fraud;
      if (fr != null) items.push(`<span class="cross-m">财报排雷: <b>${ESC(String(fr))}</b></span>`);
    }

    const qCode = encodeURIComponent(sym.code);
    const links = [
      `<a class="cross-link" href="../ticker/?code=${qCode}">个股全景 →</a>`,
      `<a class="cross-link" href="../onepager/?code=${qCode}">一页纸 →</a>`,
      `<a class="cross-link" href="../peband/?code=${qCode}">估值带 →</a>`,
      `<a class="cross-link" href="../revisions/">预期修正 →</a>`,
      `<a class="cross-link" href="../conclusion/">21D结论 →</a>`,
    ].join('');

    box.style.display = 'flex';
    box.innerHTML = `<div class="cross-metrics">${items.length ? items.join('') : '<span class="cross-m">跨模块量化联动：<b>全站 21D 因子与排雷直通</b></span>'}</div><div class="cross-links">${links}</div>`;
  }

  /* -------------------- 2. Section 00: 逻辑传导链与执行结论 -------------------- */
  function renderLogicChain(res) {
    const { sym, name, mp, m, val, score, qual } = res;
    const stepsHtml = qual.logicChain.map(s => `
      <div class="chain-step">
        <div class="ck">${ESC(s.step)}</div>
        <div class="ct">${ESC(s.title)}</div>
        <div class="cv">${ESC(s.metric)}</div>
        <div class="cd">${ESC(s.desc)}</div>
      </div>`).join('');

    const rangeTxt = (val.compLow && val.compHigh)
      ? `${mp.sym}${f2(val.compLow)} – ${mp.sym}${f2(val.compHigh)}（中枢 ${mp.sym}${f2(val.compMid)}，较现价 ${spct(val.compUpside, 1)}）`
      : '请结合下方交互式估值实验室设定假设区间';

    const capLabel = m.isFinancial ? `ROE <b>${f1(m.roe)}%</b>（vs Ke ${f1((val.wacc + 0.008) * 100)}%，利差 ${spct(m.roicSpread, 1)}）`
      : `ROIC <b>${f1(m.roic)}%</b>（vs WACC ${f1(val.wacc * 100)}%，利差 ${spct(m.roicSpread, 1)}）`;

    const conclText = `<b>核心研判（${score.total}分 · ${score.verdict}）：</b>`
      + `${name}（${sym.code}）当前现价 <b>${val.price != null ? mp.sym + f2(val.price) : '—'}</b>，`
      + `对应 NTM PE <b>${f1(val.curPe)}×</b>（近 5 年 ${val.pePct != null ? val.pePct + '% 分位' : '—'}）`
      + (m.evToEbitda != null ? `，EV/EBITDA <b>${f1(m.evToEbitda)}×</b>` : '')
      + `。多方法交叉合理估值区间为 <b>${rangeTxt}</b>，`
      + `零增长盈利能力价值 (EPV) <b>${val.epvPerShare != null ? mp.sym + f2(val.epvPerShare) : '—'}</b>`
      + `（现价中隐含未来成长价值 PVGO 占比 <b>${val.pvgo != null ? f1(val.pvgo) + '%' : '—'}</b>）。`
      + `资本回报方面，最新平均口径 ${capLabel}，`
      + `Piotroski F-Score <b>${m.fScore != null ? m.fScore + '/9' : '—'}</b>，`
      + `净利收现比 <b>${m.ocfToNi != null ? f2(m.ocfToNi) + '×' : '—'}</b>。`;

    const hlHtml = (qual.highlights && qual.highlights.length)
      ? `<div class="hl-grid">${qual.highlights.map(h => `<div class="hl-item"><div class="hk">${ESC(h.k)}</div><div class="hv">${ESC(h.v)}</div></div>`).join('')}</div>`
      : '';

    $('#logicChainBox').innerHTML = `
      <div class="chain-card">
        <div class="chain-hd">
          <span class="chain-title">八维基本面逻辑传导链 · ${ESC(name)} (${ESC(sym.code)})</span>
          <span class="tag ${score.cls === 'up' ? 'up' : score.cls === 'down' ? 'down' : 'gd'}">${ESC(score.mode)} · 数据完整度 ${score.completeness}%</span>
        </div>
        <div class="chain-steps">${stepsHtml}</div>
        <div class="chain-concl ${score.cls}">${conclText}</div>
        ${hlHtml}
      </div>`;
  }

  /* -------------------- 3. Section 01: 业务分部与护城河 -------------------- */
  function renderMoatAndSegments(res) {
    const { segments, qual, profile } = res;
    const p = pal();

    const segChart = getChart('chartSegments');
    if (segments && segments.items && segments.items.length) {
      $('#segMeta').textContent = `${segments.period} · ${segments.source}`;
      const items = segments.items.slice(0, 6);
      const colors = [p.blue, p.gold, p.teal, p.purple, p.up, '#7a8b99'];
      if (segChart) {
        segChart.setOption({
          tooltip: {
            trigger: 'axis', axisPointer: { type: 'shadow' },
            formatter: ps => {
              const idx = ps[0].dataIndex, it = items[idx];
              return `<b>${ESC(it.name)}</b><br>收入占比：<b>${f1(it.share)}%</b><br>营收规模：${f1(it.rev)} ${ESC(segments.unit)}`
                + (it.gm != null ? `<br>分部毛利率：<b>${f1(it.gm)}%</b>` : '')
                + (it.yoy != null ? `<br>同比增速：${spct(it.yoy, 1)}` : '');
            },
          },
          grid: { left: 10, right: 48, top: 12, bottom: 10, containLabel: true },
          xAxis: { type: 'value', axisLabel: { color: p.ink3, formatter: '{value}%' }, splitLine: { lineStyle: { color: p.grid } } },
          yAxis: { type: 'category', inverse: true, data: items.map(x => x.name.length > 14 ? x.name.slice(0, 14) + '…' : x.name), axisLabel: { color: p.ink2, fontSize: 11.5 }, axisLine: { lineStyle: { color: p.line } } },
          series: [{
            name: '收入占比',
            type: 'bar', barMaxWidth: 20,
            data: items.map((x, i) => ({
              value: x.share != null ? +x.share.toFixed(1) : 0,
              itemStyle: { color: hGrad(colors[i % colors.length], 0.65), borderRadius: [0, 5, 5, 0] },
            })),
            label: { show: true, position: 'right', formatter: '{c}%', color: p.ink2, fontSize: 11, fontWeight: 600 },
          }],
        });
      }
      $('#segTableWrap').innerHTML = `<table>
        <thead><tr><th>业务分部</th><th>营收(${ESC(segments.unit)})</th><th>占比</th><th>同比</th><th>毛利率</th></tr></thead>
        <tbody>${items.map(x => `<tr>
          <td title="${ESC(x.note || x.name)}"><b>${ESC(x.name)}</b>${x.note ? `<div style="font-size:10.5px;color:var(--ink3);font-weight:400">${ESC(x.note)}</div>` : ''}</td>
          <td>${f1(x.rev)}</td>
          <td>${x.share != null ? f1(x.share) + '%' : '—'}</td>
          <td class="${x.yoy > 0 ? 'up' : x.yoy < 0 ? 'down' : ''}">${x.yoy != null ? spct(x.yoy, 1) : '—'}</td>
          <td>${x.gm != null ? f1(x.gm) + '%' : '—'}</td>
        </tr>`).join('')}</tbody></table>`;
    } else {
      $('#segMeta').textContent = '公开接口未返回结构化分部';
      if (segChart) {
        segChart.setOption({ title: { text: '该标的东财 F10 暂未披露结构化业务分部\n可结合右侧五维护城河与下方财报趋势分析', left: 'center', top: 'middle', textStyle: { color: p.ink3, fontSize: 12.5, fontWeight: 500, lineHeight: 22 } } });
      }
      $('#segTableWrap').innerHTML = '';
    }

    const avgMoat = Math.round(qual.moat.reduce((s, x) => s + x.score, 0) / qual.moat.length);
    $('#moatAvg').textContent = `护城河综合 ${avgMoat} / 100`;
    $('#moatList').innerHTML = qual.moat.map(x => `
      <div class="moat-row">
        <div class="moat-top"><span class="moat-dim">${ESC(x.dim)}</span><span class="moat-meta">${x.score} 分 · ${ESC(x.level)}</span></div>
        <div class="moat-bar"><i style="width:${x.score}%"></i></div>
        <div class="moat-desc">${ESC(x.desc)}</div>
      </div>`).join('');

    const pb = $('#profileBox');
    if (profile && profile.desc) {
      pb.style.display = 'block';
      pb.innerHTML = `<b>公司主营概况：</b>${ESC(profile.desc.slice(0, 380))}${profile.desc.length > 380 ? '…' : ''}`;
    } else {
      pb.style.display = 'none';
    }
  }

  /* -------------------- 4. Section 02: 成长与盈利趋势 -------------------- */
  function renderGrowthCharts(res) {
    const { m, qPanel } = res;
    const p = pal();
    const rows = m.rows || [];

    const c1 = getChart('chartAnnual');
    if (c1 && rows.length) {
      c1.setOption({
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        legend: { top: 0, textStyle: { color: p.ink2, fontSize: 11 } },
        grid: { left: 10, right: 10, top: 36, bottom: 10, containLabel: true },
        xAxis: { type: 'category', data: rows.map(r => r.year), axisLabel: { color: p.ink3 }, axisLine: { lineStyle: { color: p.line } } },
        yAxis: [
          { type: 'value', name: `亿(${m.stmtCur})`, nameTextStyle: { color: p.ink3, fontSize: 10.5 }, axisLabel: { color: p.ink3 }, splitLine: { lineStyle: { color: p.grid } } },
          { type: 'value', name: '同比%', nameTextStyle: { color: p.ink3, fontSize: 10.5 }, axisLabel: { color: p.ink3, formatter: '{value}%' }, splitLine: { show: false } },
        ],
        series: [
          { name: '营业收入', type: 'bar', barMaxWidth: 22, data: rows.map(r => r.rev != null ? +(r.rev / 1e8).toFixed(1) : null), itemStyle: { color: vGrad(p.blue, 0.55), borderRadius: [5, 5, 0, 0] } },
          { name: '归母净利润', type: 'bar', barMaxWidth: 22, data: rows.map(r => r.ni != null ? +(r.ni / 1e8).toFixed(1) : null), itemStyle: { color: vGrad(p.gold, 0.55), borderRadius: [5, 5, 0, 0] } },
          { name: '营收同比%', type: 'line', yAxisIndex: 1, smooth: 0.3, symbolSize: 7, data: rows.map(r => r.revYoy != null ? +r.revYoy.toFixed(1) : null), lineStyle: { color: p.teal, width: 2.2 }, itemStyle: { color: p.teal } },
          { name: '净利同比%', type: 'line', yAxisIndex: 1, smooth: 0.3, symbolSize: 7, data: rows.map(r => r.niYoy != null ? +r.niYoy.toFixed(1) : null), lineStyle: { color: p.up, width: 2.2 }, itemStyle: { color: p.up } },
        ],
      });
    }

    const c2 = getChart('chartQuarterly');
    if (c2) {
      if (qPanel && ((qPanel.list && qPanel.list.length) || (qPanel.fwd && qPanel.fwd.length))) {
        const allQ = (qPanel.list || []).slice(-8).concat(qPanel.fwd || []);
        const hasEpsYoy = allQ.some(x => isN(x.yoy));
        const hasRevYoy = allQ.some(x => isN(x.yoyRev));
        const lineName = hasEpsYoy ? 'EPS 同比%' : hasRevYoy ? '营收同比%' : `单期 EPS (${qPanel.cur})`;
        const lineFmt = (hasEpsYoy || hasRevYoy) ? '{value}%' : '{value}';
        const lineData = allQ.map(x => {
          if (hasEpsYoy) return isN(x.yoy) ? +(x.yoy * 100).toFixed(1) : null;
          if (hasRevYoy) return isN(x.yoyRev) ? +(x.yoyRev * 100).toFixed(1) : null;
          return isN(x.eps) ? +x.eps.toFixed(2) : null;
        });
        c2.setOption({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
          legend: { top: 0, textStyle: { color: p.ink2, fontSize: 11 } },
          grid: { left: 10, right: 10, top: 36, bottom: 10, containLabel: true },
          xAxis: { type: 'category', data: allQ.map(x => x.label + (x.est ? 'E' : '')), axisLabel: { color: p.ink3, fontSize: 10.5 }, axisLine: { lineStyle: { color: p.line } } },
          yAxis: [
            { type: 'value', name: `营收(亿${qPanel.cur})`, nameTextStyle: { color: p.ink3, fontSize: 10.5 }, axisLabel: { color: p.ink3 }, splitLine: { lineStyle: { color: p.grid } } },
            { type: 'value', name: lineName, nameTextStyle: { color: p.ink3, fontSize: 10.5 }, axisLabel: { color: p.ink3, formatter: lineFmt }, splitLine: { show: false } },
          ],
          series: [
            {
              name: '单期营收', type: 'bar', barMaxWidth: 22,
              data: allQ.map(x => ({
                value: x.rev != null ? +(x.rev / 1e8).toFixed(1) : null,
                itemStyle: x.est
                  ? { color: hexToRgba(p.blue, 0.25), borderColor: p.blue, borderWidth: 1.5, borderType: 'dashed', borderRadius: [5, 5, 0, 0] }
                  : { color: vGrad(p.blue, 0.6), borderRadius: [5, 5, 0, 0] },
              })),
            },
            {
              name: lineName, type: 'line', yAxisIndex: 1, smooth: 0.3, symbolSize: 7,
              data: lineData,
              lineStyle: { color: p.up, width: 2.2 }, itemStyle: { color: p.up },
            },
          ],
        });
      } else {
        c2.setOption({ title: { text: '暂无连续单季披露与一致预期序列', left: 'center', top: 'middle', textStyle: { color: p.ink3, fontSize: 12.5, fontWeight: 500 } } });
      }
    }

    const c3 = getChart('chartMargins');
    if (c3 && rows.length) {
      c3.setOption({
        tooltip: { trigger: 'axis' },
        legend: { top: 0, textStyle: { color: p.ink2, fontSize: 11 } },
        grid: { left: 10, right: 14, top: 34, bottom: 10, containLabel: true },
        xAxis: { type: 'category', data: rows.map(r => r.year), axisLabel: { color: p.ink3 }, axisLine: { lineStyle: { color: p.line } } },
        yAxis: { type: 'value', axisLabel: { color: p.ink3, formatter: '{value}%' }, splitLine: { lineStyle: { color: p.grid } } },
        series: [
          { name: '毛利率', type: 'line', smooth: 0.3, symbolSize: 7, data: rows.map(r => r.gm != null ? +r.gm.toFixed(1) : null), lineStyle: { color: p.blue, width: 2.6 }, itemStyle: { color: p.blue }, areaStyle: { color: vGrad(hexToRgba(p.blue, 0.14), 0.01) } },
          { name: '营业利润率', type: 'line', smooth: 0.3, symbolSize: 6, data: rows.map(r => r.om != null ? +r.om.toFixed(1) : null), lineStyle: { color: p.teal, width: 2.2 }, itemStyle: { color: p.teal } },
          { name: '归母净利率', type: 'line', smooth: 0.3, symbolSize: 7, data: rows.map(r => r.nm != null ? +r.nm.toFixed(1) : null), lineStyle: { color: p.gold, width: 2.6 }, itemStyle: { color: p.gold } },
          { name: '研发费用率', type: 'line', smooth: 0.3, symbolSize: 5, data: rows.map(r => r.rdR != null ? +r.rdR.toFixed(1) : null), lineStyle: { color: p.purple, width: 2, type: 'dashed' }, itemStyle: { color: p.purple } },
          { name: 'SG&A 费用率', type: 'line', smooth: 0.3, symbolSize: 5, data: rows.map(r => r.sgaR != null ? +r.sgaR.toFixed(1) : null), lineStyle: { color: p.ink3, width: 1.5, type: 'dotted' }, itemStyle: { color: p.ink3 } },
        ],
      });
    }
  }

  /* -------------------- 5. Section 03: 杜邦、ROIC 与六维雷达 -------------------- */
  function renderEfficiency(res) {
    const { m, val, score } = res;
    const p = pal();
    const rows = m.rows || [];

    const c1 = getChart('chartRoic');
    if (c1 && rows.length) {
      const costPct = +((m.isFinancial ? (val.wacc + 0.008) : val.wacc) * 100).toFixed(1);
      const costLbl = m.isFinancial ? `股权成本 Ke (${costPct}%)` : `资本成本 WACC (${costPct}%)`;
      const series = [
        { name: 'ROE (平均%)', type: 'bar', barMaxWidth: 22, data: rows.map(r => r.roe != null ? +r.roe.toFixed(1) : null), itemStyle: { color: vGrad(p.blue, 0.55), borderRadius: [5, 5, 0, 0] } },
      ];
      if (!m.isFinancial) {
        series.push({ name: 'ROIC (平均%)', type: 'bar', barMaxWidth: 22, data: rows.map(r => r.roic != null ? +r.roic.toFixed(1) : null), itemStyle: { color: vGrad(p.teal, 0.55), borderRadius: [5, 5, 0, 0] } });
      }
      series.push({ name: costLbl, type: 'line', symbol: 'none', data: rows.map(() => costPct), lineStyle: { color: p.up, width: 2, type: 'dashed' } });

      c1.setOption({
        tooltip: { trigger: 'axis' },
        legend: { top: 0, textStyle: { color: p.ink2, fontSize: 11 } },
        grid: { left: 10, right: 16, top: 36, bottom: 10, containLabel: true },
        xAxis: { type: 'category', data: rows.map(r => r.year), axisLabel: { color: p.ink3 }, axisLine: { lineStyle: { color: p.line } } },
        yAxis: { type: 'value', axisLabel: { color: p.ink3, formatter: '{value}%' }, splitLine: { lineStyle: { color: p.grid } } },
        series,
      });
    }

    $('#scoreMetaTag').textContent = `${score.mode} · 完整度 ${score.completeness}%`;

    const c2 = getChart('chartRadar');
    if (c2) {
      c2.setOption({
        tooltip: { trigger: 'item' },
        legend: { bottom: 0, textStyle: { color: p.ink3, fontSize: 10.5 } },
        radar: {
          center: ['50%', '46%'],
          radius: '64%',
          indicator: score.dims.map(d => ({ name: `${d.name}\n${d.v}分`, max: 100 })),
          axisName: { color: p.ink2, fontSize: 11, fontWeight: 600 },
          splitArea: { areaStyle: { color: isDark() ? ['rgba(255,255,255,.02)', 'rgba(255,255,255,.045)'] : ['#fbfcfd', '#f3f6fa'] } },
          splitLine: { lineStyle: { color: p.line } },
          axisLine: { lineStyle: { color: p.line } },
        },
        series: [{
          name: '基本面六维评分',
          type: 'radar',
          data: [
            {
              value: [60, 60, 60, 60, 60, 60],
              name: '合格基准 (60分)',
              symbol: 'none',
              lineStyle: { color: p.ink3, width: 1.2, type: 'dashed' },
              areaStyle: { color: 'transparent' },
            },
            {
              value: score.dims.map(d => d.v),
              name: `${res.name} (${score.total}分)`,
              symbolSize: 5,
              lineStyle: { color: p.blue, width: 2.4 },
              itemStyle: { color: p.blue },
              areaStyle: { color: p.blueSoft },
            },
          ],
        }],
      });
    }

    // 透明评分明细面板
    $('#scoreBreakdown').innerHTML = score.dims.map(d => `
      <div class="sb-row">
        <div class="sb-top"><b>${ESC(d.name)} (${d.w}%)</b><em>${d.v} / 100</em></div>
        <div class="sb-note" title="${ESC(d.note)}">${ESC(d.note)}</div>
      </div>`).join('');

    $('#finTableSub').textContent = `金额单位：亿 ${m.stmtCur}；ROE/ROA/ROIC 采用期初期末平均口径，杜邦恒等式 ROE ≈ 归母净利率 × 总资产周转率 × 权益乘数`;
    if (rows.length) {
      const yrs = rows.map(r => r.year);
      const defs = [
        ['营业收入 (亿)', r => fmtYi(r.rev, 1)],
        ['营收同比 (%)', r => spct(r.revYoy, 1)],
        ['归母净利润 (亿)', r => fmtYi(r.ni, 1)],
        ['净利同比 (%)', r => spct(r.niYoy, 1)],
        ['毛利率 (%)', r => r.gm != null ? f1(r.gm) + '%' : '—'],
        ['归母净利率 (%)', r => r.nm != null ? f1(r.nm) + '%' : '—'],
        ['研发费用率 (%)', r => r.rdR != null ? f1(r.rdR) + '%' : '—'],
        ['EBITDA (亿)', r => fmtYi(r.ebitda, 1)],
        ['ROE 平均口径 (%)', r => r.roe != null ? f1(r.roe) + '%' : '—'],
        ['ROIC 平均口径 (%)', r => r.roic != null ? f1(r.roic) + '%' : '—'],
        ['总资产周转率 (×)', r => r.at != null ? f2(r.at) + '×' : '—'],
        ['权益乘数 (×)', r => r.em != null ? f2(r.em) + '×' : '—'],
        ['经营现金流 OCF (亿)', r => fmtYi(r.cfo, 1)],
        ['资本开支 CapEx (亿)', r => fmtYi(r.capex, 1)],
        ['自由现金流 FCF (亿)', r => fmtYi(r.fcf, 1)],
        ['利息覆盖倍数 (×)', r => r.intCov != null ? f1(r.intCov) + '×' : '—'],
        ['资产负债率 (%)', r => r.debtToAsset != null ? f1(r.debtToAsset) + '%' : '—'],
      ];
      $('#finTableWrap').innerHTML = `<table>
        <thead><tr><th>核心基本面科目</th>${yrs.map(y => `<th>${y}</th>`).join('')}</tr></thead>
        <tbody>${defs.map(([lbl, fn]) => `<tr><td><b>${lbl}</b></td>${rows.map(r => `<td>${fn(r)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>`;
    } else {
      $('#finTableWrap').innerHTML = '<div style="padding:18px;color:var(--ink3);font-size:12px">暂无年度财务明细数据</div>';
    }
  }

  /* -------------------- 6. Section 04: 现金流、CCC 与 Piotroski F-Score -------------------- */
  function renderQuality(res) {
    const { m } = res;
    const p = pal();
    const rows = m.rows || [];

    const cards = [
      {
        nm: '净利收现比', tag: m.ocfToNi == null ? '缺数据' : (m.ocfToNi >= 1 ? '现金充沛' : m.ocfToNi >= 0.75 ? '健康' : '偏弱预警'),
        cls: m.ocfToNi == null ? 'flat' : (m.ocfToNi >= 1 ? 'up' : m.ocfToNi >= 0.75 ? 'flat' : 'warn'),
        big: m.ocfToNi != null ? f2(m.ocfToNi) + '×' : '—',
        desc: 'OCF ÷ 归母净利润；长期 ≥1.0× 说明账面利润实打实落袋为安',
      },
      {
        nm: '净现金 / 净负债', tag: m.netCash == null ? '缺数据' : (m.netCash >= 0 ? '净现金堡垒' : '净负债'),
        cls: m.netCash == null ? 'flat' : (m.netCash >= 0 ? 'up' : 'warn'),
        big: m.netCash != null ? (m.netCash >= 0 ? '+' : '−') + fmtYi(Math.abs(m.netCash), 1) + '亿' : '—',
        desc: `广义自由现金(含定存) − 全部有息负债 (${m.stmtCur})；负债率 ${m.debtToAsset != null ? f1(m.debtToAsset) + '%' : '—'}`,
      },
      {
        nm: '现金循环周期 CCC', tag: m.ccc == null ? '缺数据' : (m.ccc <= 30 ? '强话语权' : m.ccc <= 90 ? '正常' : '垫资较重'),
        cls: m.ccc == null ? 'flat' : (m.ccc <= 30 ? 'up' : m.ccc <= 90 ? 'flat' : 'warn'),
        big: m.ccc != null ? Math.round(m.ccc) + ' 天' : '—',
        desc: `平均口径 DSO ${m.dso != null ? Math.round(m.dso) : '—'} + DIO ${m.dio != null ? Math.round(m.dio) : '—'} − DPO ${m.dpo != null ? Math.round(m.dpo) : '—'}`,
      },
      {
        nm: '应计比率 Accruals', tag: m.accrualRatio == null ? '缺数据' : (m.accrualRatio <= 0 ? '负应计·高质' : m.accrualRatio <= 0.06 ? '正常' : '高应计预警'),
        cls: m.accrualRatio == null ? 'flat' : (m.accrualRatio <= 0 ? 'up' : m.accrualRatio <= 0.06 ? 'flat' : 'down'),
        big: m.accrualRatio != null ? spct(m.accrualRatio * 100, 1) : '—',
        desc: '(净利 − 经营现金流) ÷ 平均总资产；越低代表盈余操纵风险越小',
      },
      {
        nm: '商誉 / 净资产', tag: m.goodwillToEq == null ? '无商誉' : (m.goodwillToEq < 10 ? '极低风险' : m.goodwillToEq < 25 ? '温和可控' : '减值高危'),
        cls: m.goodwillToEq == null || m.goodwillToEq < 10 ? 'up' : m.goodwillToEq < 25 ? 'warn' : 'down',
        big: m.goodwillToEq != null ? f1(m.goodwillToEq) + '%' : '0.0%',
        desc: `CapEx/营收 ${m.capexRatio != null ? f1(m.capexRatio) + '%' : '—'} · 利息覆盖 ${m.intCov != null ? f1(m.intCov) + '×' : '—'}`,
      },
    ];
    $('#qualityCards').innerHTML = cards.map(c => `
      <div class="sg-card ${c.cls}">
        <div class="sg-top"><span class="sg-nm">${c.nm}</span><span class="sg-tag">${c.tag}</span></div>
        <div class="sg-big">${c.big}</div>
        <div class="sg-desc">${c.desc}</div>
      </div>`).join('');

    const c1 = getChart('chartCashflow');
    if (c1 && rows.length) {
      c1.setOption({
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        legend: { top: 0, textStyle: { color: p.ink2, fontSize: 11 } },
        grid: { left: 10, right: 12, top: 36, bottom: 10, containLabel: true },
        xAxis: { type: 'category', data: rows.map(r => r.year), axisLabel: { color: p.ink3 }, axisLine: { lineStyle: { color: p.line } } },
        yAxis: { type: 'value', name: `亿(${m.stmtCur})`, nameTextStyle: { color: p.ink3, fontSize: 10.5 }, axisLabel: { color: p.ink3 }, splitLine: { lineStyle: { color: p.grid } } },
        series: [
          { name: '归母净利润', type: 'bar', barMaxWidth: 16, data: rows.map(r => r.ni != null ? +(r.ni / 1e8).toFixed(1) : null), itemStyle: { color: vGrad(p.gold, 0.55), borderRadius: [4, 4, 0, 0] } },
          { name: '经营现金流 OCF', type: 'bar', barMaxWidth: 16, data: rows.map(r => r.cfo != null ? +(r.cfo / 1e8).toFixed(1) : null), itemStyle: { color: vGrad(p.blue, 0.55), borderRadius: [4, 4, 0, 0] } },
          { name: '资本开支 CapEx', type: 'bar', barMaxWidth: 16, data: rows.map(r => r.capex != null ? +(r.capex / 1e8).toFixed(1) : null), itemStyle: { color: '#9aa5b1', borderRadius: [4, 4, 0, 0] } },
          { name: '自由现金流 FCF', type: 'line', smooth: 0.3, symbolSize: 7, data: rows.map(r => r.fcf != null ? +(r.fcf / 1e8).toFixed(1) : null), lineStyle: { color: p.teal, width: 2.6 }, itemStyle: { color: p.teal } },
        ],
      });
    }

    const c2 = getChart('chartCCC');
    if (c2 && rows.length) {
      const hasCCC = rows.some(r => r.dso != null || r.dio != null || r.dpo != null);
      if (hasCCC) {
        c2.setOption({
          tooltip: { trigger: 'axis' },
          legend: { top: 0, textStyle: { color: p.ink2, fontSize: 11 } },
          grid: { left: 10, right: 12, top: 36, bottom: 10, containLabel: true },
          xAxis: { type: 'category', data: rows.map(r => r.year), axisLabel: { color: p.ink3 }, axisLine: { lineStyle: { color: p.line } } },
          yAxis: { type: 'value', name: '天数', nameTextStyle: { color: p.ink3, fontSize: 10.5 }, axisLabel: { color: p.ink3 }, splitLine: { lineStyle: { color: p.grid } } },
          series: [
            { name: '应收天数 DSO', type: 'line', smooth: 0.3, symbolSize: 6, data: rows.map(r => r.dso != null ? Math.round(r.dso) : null), lineStyle: { color: p.blue, width: 2.2 }, itemStyle: { color: p.blue } },
            { name: '存货天数 DIO', type: 'line', smooth: 0.3, symbolSize: 6, data: rows.map(r => r.dio != null ? Math.round(r.dio) : null), lineStyle: { color: p.gold, width: 2.2 }, itemStyle: { color: p.gold } },
            { name: '应付天数 DPO', type: 'line', smooth: 0.3, symbolSize: 6, data: rows.map(r => r.dpo != null ? Math.round(r.dpo) : null), lineStyle: { color: p.teal, width: 2.2 }, itemStyle: { color: p.teal } },
            { name: '现金循环周期 CCC', type: 'bar', barMaxWidth: 22, data: rows.map(r => r.ccc != null ? Math.round(r.ccc) : null), itemStyle: { color: hexToRgba(p.purple, 0.28), borderColor: p.purple, borderWidth: 1.5, borderRadius: [4, 4, 0, 0] } },
          ],
        });
      } else {
        c2.setOption({ title: { text: '金融 / 轻资产或未披露完整应收存货应付科目', left: 'center', top: 'middle', textStyle: { color: p.ink3, fontSize: 12.5, fontWeight: 500 } } });
      }
    }

    $('#fScoreBadge').textContent = m.fScore != null
      ? `综合得分 ${m.fScore} / 9（已核验 ${m.fKnownCount || 9} 项 · ${m.fScore >= 7 ? '财务强健' : m.fScore >= 4 ? '稳健中性' : '预警关注'}）`
      : '部分科目缺失';
    $('#fScoreGrid').innerHTML = (m.fChecks || []).map(x => `
      <div class="f-item">
        <span class="f-dot ${!x.known ? 'na' : x.pass ? 'pass' : 'fail'}">${!x.known ? '–' : x.pass ? '✓' : '✕'}</span>
        <div><b>${x.code} · ${ESC(x.label)}</b><span>${ESC(x.detail)}</span></div>
      </div>`).join('');
  }

  /* -------------------- 7. Section 05: 历史估值带 + 估值足球场 + 交互敏感性 -------------------- */
  function renderBandChart(res) {
    const c = getChart('chartBand');
    if (!c) return;
    const p = pal();
    const band = res.bands && res.bands[BAND_METRIC];
    const lblMap = { ntmPe: 'NTM PE', pb: 'PB', ntmPs: 'NTM PS' };

    // 更新拆合股复权核验徽章
    const sa = res.ser && res.ser.meta && res.ser.meta.splitAudit;
    const sb = $('#splitBadge');
    if (sb) {
      if (sa && sa.status === 'adjusted') {
        const nEv = (sa.events || []).length;
        sb.className = 'tag gd';
        sb.textContent = nEv ? `✓ 已自动前复权修复 ${nEv} 次拆合股` : '✓ 已按实时价前复权锚定';
        sb.title = (sa.source || '') + (nEv ? '：' + sa.events.map(e => `${e.date}(${e.type} ${e.factor}x)`).join(', ') : '');
      } else if (sa && sa.status === 'verified') {
        sb.className = 'tag down';
        sb.textContent = '✓ 前复权/拆合股核验通过';
        sb.title = sa.source || '15× 参考价与 L1SplitAdjust 校验通过';
      } else {
        sb.className = 'tag';
        sb.textContent = '待复权核验';
      }
    }

    if (!band || !band.pts || !band.pts.length) {
      $('#bandSub').textContent = `${lblMap[BAND_METRIC]} 历史序列暂不可用`;
      c.setOption({ title: { text: `暂无近 5 年 ${lblMap[BAND_METRIC]} 有效估值带`, left: 'center', top: 'middle', textStyle: { color: p.ink3, fontSize: 12.5, fontWeight: 500 } } });
      return;
    }
    $('#bandSub').textContent = `当前 ${lblMap[BAND_METRIC]} ${f1(band.cur)}× · 近 5 年 ${band.percentile}% 分位（P25=${f1(band.p25)}× · 中位=${f1(band.p50)}× · P75=${f1(band.p75)}×）`;
    const dates = band.pts.map(x => x.date);
    c.setOption({
      tooltip: { trigger: 'axis' },
      legend: { top: 0, textStyle: { color: p.ink2, fontSize: 10.5 } },
      grid: { left: 10, right: 14, top: 36, bottom: 26, containLabel: true },
      dataZoom: [{ type: 'inside', start: 0, end: 100 }],
      xAxis: { type: 'category', data: dates, axisLabel: { color: p.ink3, fontSize: 10.5 }, axisLine: { lineStyle: { color: p.line } } },
      yAxis: [
        { type: 'value', scale: true, name: lblMap[BAND_METRIC], nameTextStyle: { color: p.ink3, fontSize: 10 }, axisLabel: { color: p.ink3, formatter: '{value}×' }, splitLine: { lineStyle: { color: p.grid } } },
        { type: 'value', scale: true, name: `复权价(${res.sym.cur})`, nameTextStyle: { color: p.ink3, fontSize: 10 }, axisLabel: { color: p.ink3 }, splitLine: { show: false } },
      ],
      series: [
        {
          name: lblMap[BAND_METRIC], type: 'line', showSymbol: false,
          data: band.pts.map(x => +x.m.toFixed(2)),
          lineStyle: { color: p.blue, width: 2.3 },
          areaStyle: { color: vGrad(hexToRgba(p.blue, 0.16), 0.01) },
          markArea: {
            silent: true,
            itemStyle: { color: p.bandArea },
            data: [[{ yAxis: +band.p25.toFixed(2) }, { yAxis: +band.p75.toFixed(2) }]],
          },
        },
        { name: '复权股价', type: 'line', yAxisIndex: 1, showSymbol: false, data: band.pts.map(x => +x.close.toFixed(2)), lineStyle: { color: p.purple, width: 1.8, opacity: 0.9 } },
        { name: `P75 (${f1(band.p75)}×)`, type: 'line', symbol: 'none', data: dates.map(() => +band.p75.toFixed(2)), lineStyle: { color: p.up, width: 1.1, type: 'dashed' } },
        { name: `P50 (${f1(band.p50)}×)`, type: 'line', symbol: 'none', data: dates.map(() => +band.p50.toFixed(2)), lineStyle: { color: p.gold, width: 1.5, type: 'dashed' } },
        { name: `P25 (${f1(band.p25)}×)`, type: 'line', symbol: 'none', data: dates.map(() => +band.p25.toFixed(2)), lineStyle: { color: p.down, width: 1.1, type: 'dashed' } },
      ],
    });
  }

  function renderValuationLab(res, val) {
    const p = pal();
    const { mp } = res;

    $('#dcfTitle').textContent = `交互式 DCF 情景推演 (${val.dcfMode || 'FCFF @ WACC'}) 与 WACC × 永续增长率敏感性矩阵`;

    // 估值足球场 (Football Field + 中枢菱形标点)
    const c = getChart('chartFootball');
    if (c) {
      const bars = [
        { name: `三情景 DCF (${val.dcfMode || 'FCFF'})`, lo: val.dcfBear, mid: val.dcfBase, hi: val.dcfBull, col: p.blue },
        { name: '零增长 EPV (保守底)', lo: val.epvPerShare ? val.epvPerShare * 0.92 : null, mid: val.epvPerShare, hi: val.epvPerShare ? val.epvPerShare * 1.08 : null, col: p.teal },
        { name: '5年 NTM PE 分位 (P25–P75)', lo: val.histLow, mid: val.histMid, hi: val.histHigh, col: p.gold },
        { name: '合理 PB-ROE 锚', lo: val.justifiedVal ? val.justifiedVal * 0.88 : null, mid: val.justifiedVal, hi: val.justifiedVal ? val.justifiedVal * 1.12 : null, col: p.purple },
        { name: '同业 PE 相对估值', lo: val.peerLowVal, mid: val.peerMidVal, hi: val.peerHighVal, col: '#5c7c99' },
        { name: '分析师目标价区间', lo: val.tpLow, mid: val.tpMean, hi: val.tpHigh, col: p.up },
      ].filter(b => isN(b.lo) && isN(b.hi) && b.hi > 0);

      if (bars.length) {
        c.setOption({
          tooltip: {
            trigger: 'axis', axisPointer: { type: 'shadow' },
            formatter: params => {
              const i = params[0].dataIndex, b = bars[i];
              return `<b>${b.name}</b><br>区间：${mp.sym}${f2(b.lo)} – ${mp.sym}${f2(b.hi)}<br>中枢：<b>${mp.sym}${f2(b.mid)}</b>`
                + (val.price ? `<br>较现价：${spct((b.mid / val.price - 1) * 100, 1)}` : '');
            },
          },
          grid: { left: 10, right: 34, top: 24, bottom: 20, containLabel: true },
          xAxis: { type: 'value', scale: true, axisLabel: { color: p.ink3, formatter: v => mp.sym + Math.round(v) }, splitLine: { lineStyle: { color: p.grid } } },
          yAxis: { type: 'category', inverse: true, data: bars.map(b => b.name), axisLabel: { color: p.ink2, fontSize: 11.5 }, axisLine: { lineStyle: { color: p.line } } },
          series: [
            { name: '起点', type: 'bar', stack: 'ff', silent: true, itemStyle: { color: 'transparent' }, data: bars.map(b => +b.lo.toFixed(2)) },
            {
              name: '合理区间', type: 'bar', stack: 'ff', barMaxWidth: 20,
              data: bars.map(b => ({ value: +Math.max(0.1, b.hi - b.lo).toFixed(2), itemStyle: { color: hGrad(b.col, 0.55), opacity: 0.85, borderRadius: 5 } })),
              markLine: val.price ? {
                symbol: 'none',
                lineStyle: { color: p.up, width: 2, type: 'dashed' },
                label: { formatter: `现价 ${mp.sym}${f2(val.price)}`, color: p.up, fontWeight: 700, position: 'insideEndTop' },
                data: [{ xAxis: +val.price.toFixed(2) }],
              } : undefined,
            },
            {
              name: '估值中枢', type: 'scatter', symbol: 'diamond', symbolSize: 10, z: 6,
              data: bars.map((b, i) => ({
                value: [b.mid != null ? +b.mid.toFixed(2) : null, i],
                itemStyle: { color: '#fff', borderColor: b.col, borderWidth: 2.2 },
                label: { show: true, position: 'top', formatter: () => b.mid != null ? mp.sym + f1(b.mid) : '', color: p.ink2, fontSize: 10.5, fontWeight: 700 },
              })),
            },
          ],
        });
      } else {
        c.setOption({ title: { text: '财务或估值锚点不足，无法绘制足球场图', left: 'center', top: 'middle', textStyle: { color: p.ink3, fontSize: 12.5 } } });
      }
    }

    const rowOf = (nm, v, note) => {
      const sp = (isN(v) && val.price > 0) ? (v / val.price - 1) * 100 : null;
      const cl = sp == null ? '' : (sp >= 5 ? 'up' : sp <= -8 ? 'down' : '');
      return `<tr><td><b>${nm}</b></td><td>${isN(v) ? mp.sym + f2(v) : '—'}</td><td class="${cl}">${spct(sp, 1)}</td><td style="text-align:left;color:var(--ink3);font-size:11px">${note}</td></tr>`;
    };
    $('#valSummaryWrap').innerHTML = `<table>
      <thead><tr><th>估值方法 / 情景</th><th>每股价值</th><th>较现价空间</th><th style="text-align:left">核心口径说明</th></tr></thead>
      <tbody>
        ${rowOf('DCF 悲观情景 (25%)', val.dcfBear, `增速×0.6 · 折现率+1.0%`)}
        ${rowOf('DCF 基准情景 (50%)', val.dcfBase, `${val.dcfMode} · g₅=${f1(val.g5 * 100)}% · FCF=${Math.round(val.fcfConv * 100)}%`)}
        ${rowOf('DCF 乐观情景 (25%)', val.dcfBull, `增速×1.3+2% · 折现率−0.8%`)}
        ${rowOf('零增长 EPV', val.epvPerShare, `正常化 NOPAT ÷ WACC + 净现金`)}
        ${rowOf('5年 NTM PE 中位', val.histMid, `历史 P50 倍数 × NTM EPS`)}
        ${rowOf('合理 PB-ROE 估值', val.justifiedVal, val.jPb ? `合理 PB ${f2(val.jPb)}×` : '缺净资产/ROE')}
        <tr class="self-row"><td><b>多方法综合中枢</b></td><td><b>${isN(val.compMid) ? mp.sym + f2(val.compMid) : '—'}</b></td><td class="${val.compUpside >= 5 ? 'up' : val.compUpside <= -8 ? 'down' : ''}"><b>${spct(val.compUpside, 1)}</b></td><td style="text-align:left;font-size:11px">合理区间 ${isN(val.compLow) ? mp.sym + f2(val.compLow) : '—'} – ${isN(val.compHigh) ? mp.sym + f2(val.compHigh) : '—'}</td></tr>
      </tbody>
    </table>`;

    $('#epvNote').innerHTML = `<b>EPV / PVGO 拆解：</b>零增长盈利能力价值 <b>${isN(val.epvPerShare) ? mp.sym + f2(val.epvPerShare) : '—'}</b>，`
      + `当前现价中隐含未来成长折现占比 (PVGO) 约 <b>${isN(val.pvgo) ? f1(val.pvgo) + '%' : '—'}</b>。`
      + (val.pvgo != null ? (val.pvgo < 20 ? ' 现价几乎未对未来成长过度定价，向下保护极强。' : val.pvgo > 55 ? ' 现价高度依赖高成长兑现，需紧盯单季增速证伪风险。' : ' 成长溢价定价相对均衡。') : '');

    if (val.matrix && val.matrix.length) {
      $('#sensMatrixWrap').innerHTML = `<table class="sens-table">
        <thead><tr><th>WACC \\ g∞</th>${val.gSteps.map(g => `<th>${(g * 100).toFixed(2)}%</th>`).join('')}</tr></thead>
        <tbody>${val.waccSteps.map((w, i) => `<tr>
          <th>${(w * 100).toFixed(2)}%</th>
          ${val.matrix[i].map((v, j) => {
            const isBase = i === 2 && j === 2;
            const up = (isN(v) && val.price > 0) ? (v / val.price - 1) * 100 : null;
            const cls = up == null ? '' : (up >= 12 ? 'sens-hi' : up <= -8 ? 'sens-lo' : 'sens-mid');
            return `<td class="${cls}${isBase ? ' base-cell' : ''}" title="较现价 ${spct(up, 1)}">${isN(v) ? f2(v) : '—'}</td>`;
          }).join('')}
        </tr>`).join('')}</tbody>
      </table>`;
    }
  }

  function syncSliders(val) {
    $('#slWacc').value = (val.wacc * 100).toFixed(2);
    $('#lblWacc').textContent = (val.wacc * 100).toFixed(2) + '%';
    $('#slG5').value = (val.g5 * 100).toFixed(1);
    $('#lblG5').textContent = (val.g5 * 100).toFixed(1) + '%';
    $('#slFcf').value = Math.round(val.fcfConv * 100);
    $('#lblFcf').textContent = Math.round(val.fcfConv * 100) + '%';
    $('#slGt').value = (val.gTerm * 100).toFixed(2);
    $('#lblGt').textContent = (val.gTerm * 100).toFixed(2) + '%';
  }

  /* -------------------- 8. Section 06: 同业横截面与分析师预期 -------------------- */
  function renderPeersAndConsensus(res) {
    const { sym, mp, peers, revData, fund, val } = res;
    const p = pal();

    const c1 = getChart('chartPeerQuad');
    const list = (peers && peers.list) || [];
    if (c1 && list.length) {
      const pts = list.slice(0, 14).map(x => {
        const pe = (x.fyEps > 0 && x.close > 0) ? x.close / x.fyEps : x.pe;
        const gr = (x.fyEps > 0 && x.epsT > 0) ? (x.fyEps / x.epsT - 1) * 100 : 0;
        if (!(pe > 0 && pe < 95)) return null;
        return {
          name: x.name, pe: +pe.toFixed(1), gr: +Math.max(-40, Math.min(90, gr)).toFixed(1),
          mcap: x.mcap || 1e10, isSelf: x.isSelf,
        };
      }).filter(Boolean);
      const maxCap = Math.max(...pts.map(x => x.mcap), 1);
      const med = arr => { const s = arr.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
      const medPe = med(pts.map(x => x.pe));
      const medGr = med(pts.map(x => x.gr));

      c1.setOption({
        tooltip: {
          trigger: 'item',
          formatter: d => `<b>${ESC(d.data.name)}</b><br>NTM PE: ${d.data.pe}×<br>预期 EPS 增速: ${spct(d.data.gr, 1)}<br>市值: ${fmtCap(d.data.mcap, mp.sym)}`,
        },
        grid: { left: 12, right: 20, top: 28, bottom: 26, containLabel: true },
        xAxis: { type: 'value', name: 'NTM PE (×)', nameLocation: 'middle', nameGap: 20, nameTextStyle: { color: p.ink3, fontSize: 11 }, axisLabel: { color: p.ink3 }, splitLine: { lineStyle: { color: p.grid } } },
        yAxis: { type: 'value', name: '预期增速%', nameTextStyle: { color: p.ink3, fontSize: 11 }, axisLabel: { color: p.ink3, formatter: '{value}%' }, splitLine: { lineStyle: { color: p.grid } } },
        graphic: [
          { type: 'text', left: 56, top: 32, style: { text: '↖ 高成长低估值 · 甜蜜区', fill: hexToRgba(p.teal, 0.75), fontSize: 10.5, fontWeight: 600 } },
        ],
        series: [{
          type: 'scatter',
          markLine: {
            silent: true, symbol: 'none',
            lineStyle: { color: p.ink3, width: 1.1, type: 'dashed', opacity: 0.65 },
            label: { fontSize: 10, color: p.ink3 },
            data: [
              { xAxis: medPe, label: { formatter: `中位 ${medPe}×` } },
              { yAxis: medGr, label: { formatter: `中位 ${medGr}%` } },
            ],
          },
          data: pts.map(x => ({
            value: [x.pe, x.gr], name: x.name, pe: x.pe, gr: x.gr, mcap: x.mcap,
            symbolSize: Math.max(12, Math.min(36, Math.sqrt(x.mcap / maxCap) * 34)),
            itemStyle: { color: x.isSelf ? p.up : p.blue, opacity: x.isSelf ? 0.95 : 0.68, borderColor: '#fff', borderWidth: x.isSelf ? 2 : 1 },
            label: { show: x.isSelf || pts.length <= 10, formatter: x.name.slice(0, 6), position: 'top', fontSize: 10.5, color: x.isSelf ? p.up : p.ink2, fontWeight: x.isSelf ? 700 : 500 },
          })),
        }],
      });
    } else if (c1) {
      c1.setOption({ title: { text: '暂无足够同业可比样本', left: 'center', top: 'middle', textStyle: { color: p.ink3, fontSize: 12.5 } } });
    }

    const yf = fund && fund.yf;
    if (yf && val.tpLow > 0 && val.tpHigh > val.tpLow && val.tpMean > 0) {
      const span = val.tpHigh - val.tpLow;
      const pos = v => Math.max(0, Math.min(100, (v - val.tpLow) / span * 100));
      const up = val.price ? (val.tpMean / val.price - 1) * 100 : null;
      $('#tpBox').innerHTML = `<div class="tp-wrap">
        <div class="tp-hd">
          <span>一致目标价 <b>${mp.sym}${f2(val.tpMean)}</b> <span class="${up >= 0 ? 'up' : 'down'}">(${spct(up, 1)})</span></span>
          <span style="color:var(--ink3)">${yf.nAnalysts || '—'} 位分析师 · ${ESC(yf.recKey || '')}</span>
        </div>
        <div class="tp-track">
          <div class="tp-fill" style="left:0;width:${pos(val.tpMean).toFixed(1)}%"></div>
          <div class="tp-pin mean" style="left:${pos(val.tpMean).toFixed(1)}%" title="目标价均值"></div>
          ${val.price ? `<div class="tp-pin cur" style="left:${pos(val.price).toFixed(1)}%" title="现价"></div>` : ''}
        </div>
        <div class="tp-lbl"><span>最低 ${mp.sym}${f2(val.tpLow)}</span><span>现价 ${val.price ? mp.sym + f2(val.price) : '—'}</span><span>最高 ${mp.sym}${f2(val.tpHigh)}</span></div>
      </div>`;
    } else {
      $('#tpBox').innerHTML = '';
    }

    const c2 = getChart('chartRevisions');
    if (c2) {
      if (revData && revData.series && revData.series.length >= 2) {
        const bd = revData.breadth || {};
        $('#revSub').textContent = `近 ${revData.windowDays || 120} 天预期修正幅度 ${spct(revData.magnitude, 1)}（上调 ${bd.up || 0} 家 / 下调 ${bd.dn || 0} 家 · ${revData.metric === 'target' ? '一致目标价' : `FY${revData.fy} EPS`}）`;
        c2.setOption({
          tooltip: { trigger: 'axis' },
          grid: { left: 10, right: 18, top: 24, bottom: 10, containLabel: true },
          xAxis: { type: 'category', data: revData.series.map(x => x.date), axisLabel: { color: p.ink3, fontSize: 10.5 }, axisLine: { lineStyle: { color: p.line } } },
          yAxis: { type: 'value', scale: true, axisLabel: { color: p.ink3 }, splitLine: { lineStyle: { color: p.grid } } },
          series: [{
            name: revData.metric === 'target' ? `一致目标价 (${revData.unit})` : `一致预期 EPS (${revData.unit})`,
            type: 'line', smooth: 0.3, symbolSize: 5,
            data: revData.series.map(x => x.eps),
            lineStyle: { color: p.purple, width: 2.4 },
            itemStyle: { color: p.purple },
            areaStyle: { color: vGrad(hexToRgba(p.purple, 0.22), 0.02) },
            markPoint: { symbolSize: 36, label: { fontSize: 10 }, data: [{ type: 'max', name: '高' }, { type: 'min', name: '低' }] },
          }],
        });
      } else {
        $('#revSub').textContent = '暂无足够历史分析师一致预期修正序列（已自动衔接 3Y PIT 修正库 / 经营杠杆评分）';
        c2.setOption({ title: { text: '公开研报修正序列暂缺，已衔接全站 PIT 修正库与内生经营杠杆', left: 'center', top: 'middle', textStyle: { color: p.ink3, fontSize: 12 } } });
      }
    }

    $('#peerTableTitle').textContent = `同行业可比公司横截面 · ${(peers && peers.label) || mp.label}`;
    if (list.length) {
      $('#peerTableWrap').innerHTML = `<table>
        <thead><tr><th>公司名称</th><th>代码</th><th>现价</th><th>总市值</th><th>NTM PE</th><th>预期 EPS 增速</th><th>PB</th><th>净现金/(净负债) (${sym.cur})</th></tr></thead>
        <tbody>${list.slice(0, 12).map(x => {
          const pe = (x.fyEps > 0 && x.close > 0) ? x.close / x.fyEps : x.pe;
          const gr = (x.fyEps > 0 && x.epsT > 0) ? (x.fyEps / x.epsT - 1) * 100 : null;
          const pb = (x.bvps > 0 && x.close > 0) ? x.close / x.bvps : null;
          const nd = x.netDebtQuote != null ? x.netDebtQuote : x.netDebt;
          const nc = nd != null ? -nd : null;
          const code = tvToQuery(x.tv);
          return `<tr class="clickable${x.isSelf ? ' self-row' : ''}" data-peer-code="${ESC(code)}">
            <td><b>${ESC(x.name.slice(0, 26))}</b>${x.isSelf ? ' <span class="tag bl">当前</span>' : ''}</td>
            <td style="color:var(--ink3)">${ESC(code)}</td>
            <td>${f2(x.close)}</td>
            <td>${fmtCap(x.mcap, mp.sym)}</td>
            <td>${pe ? f1(pe) + '×' : '—'}</td>
            <td class="${gr > 0 ? 'up' : gr < 0 ? 'down' : ''}">${spct(gr, 1)}</td>
            <td>${pb ? f1(pb) + '×' : '—'}</td>
            <td class="${nc > 0 ? 'up' : nc < 0 ? 'down' : ''}">${nc != null ? (nc >= 0 ? '+' : '−') + fmtYi(Math.abs(nc), 1) + '亿' : '—'}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>`;
      $$('#peerTableWrap tr[data-peer-code]').forEach(tr => {
        tr.addEventListener('click', () => {
          const c = tr.getAttribute('data-peer-code');
          if (c) runTicker(c);
        });
      });
    } else {
      $('#peerTableWrap').innerHTML = '<div style="padding:16px;color:var(--ink3);font-size:12px">暂无同业数据</div>';
    }
  }

  function tvToQuery(tv) {
    const [ex, code] = String(tv || '').split(':');
    if (!code) return tv;
    if (ex === 'HKEX') return code.padStart(5, '0') + '.HK';
    if (ex === 'SSE') return code + '.SH';
    if (ex === 'SZSE') return code + '.SZ';
    return code;
  }

  /* -------------------- 9. Section 07: 预期差、催化剂、风险与证伪清单 -------------------- */
  function renderMemo(res) {
    const { qual } = res;
    $('#vpWrap').innerHTML = (qual.variantPerception || []).map(v => `
      <div class="vp-card">
        <div class="vp-cons"><b>市场共识：</b>${ESC(v.consensus)}</div>
        <div class="vp-diff"><b>买方预期差：</b>${ESC(v.variant)}</div>
      </div>`).join('');

    $('#catList').innerHTML = (qual.catalysts || []).map(c => `
      <div class="memo-item">
        <div class="memo-hd"><span class="tag bl">${ESC(c.window)}</span><span class="tag up">影响: ${ESC(c.impact)}</span><b>${ESC(c.title)}</b></div>
        <p class="memo-p">${ESC(c.desc)}</p>
      </div>`).join('');

    $('#riskList').innerHTML = (qual.risks || []).map(r => `
      <div class="memo-item">
        <div class="memo-hd"><span class="tag ${r.level === '高' ? 'up' : 'gd'}">风险: ${ESC(r.level)}</span><b>${ESC(r.title)}</b></div>
        <p class="memo-p">${ESC(r.desc)}</p>
      </div>`).join('');

    $('#falsiWrap').innerHTML = `<table>
      <thead><tr><th style="width:22%">核心跟踪指标</th><th style="width:24%;text-align:left">证伪红线阈值</th><th style="text-align:left">触发后的逻辑含义与应对</th></tr></thead>
      <tbody>${(qual.falsification || []).map(f => `<tr>
        <td><b>${ESC(f.metric)}</b></td>
        <td style="text-align:left"><span class="tag up">${ESC(f.threshold)}</span></td>
        <td style="text-align:left;color:var(--ink2)">${ESC(f.meaning)}</td>
      </tr>`).join('')}</tbody>
    </table>`;
  }

  /* -------------------- 全量渲染 & 交互绑定 -------------------- */
  function renderAll(res) {
    STATE = res;
    VAL_OVERRIDE = null;
    if (res.bands) {
      if (!res.bands[BAND_METRIC]) {
        const pick = ['ntmPe', 'ntmPs', 'pb'].find(k => res.bands[k]);
        if (pick) BAND_METRIC = pick;
      }
      $$('#bandToggle button').forEach(x => x.classList.toggle('on', x.dataset.m === BAND_METRIC));
    }
    renderHero(res);
    renderLogicChain(res);
    renderMoatAndSegments(res);
    renderGrowthCharts(res);
    renderEfficiency(res);
    renderQuality(res);
    renderBandChart(res);
    syncSliders(res.val);
    renderValuationLab(res, res.val);
    renderPeersAndConsensus(res);
    renderMemo(res);
  }

  function recalcValuationFromSliders() {
    if (!STATE) return;
    const wacc = parseFloat($('#slWacc').value) / 100;
    const g5 = parseFloat($('#slG5').value) / 100;
    const fcfConv = parseFloat($('#slFcf').value) / 100;
    const gTerm = parseFloat($('#slGt').value) / 100;
    $('#lblWacc').textContent = (wacc * 100).toFixed(2) + '%';
    $('#lblG5').textContent = (g5 * 100).toFixed(1) + '%';
    $('#lblFcf').textContent = Math.round(fcfConv * 100) + '%';
    $('#lblGt').textContent = (gTerm * 100).toFixed(2) + '%';
    VAL_OVERRIDE = { wacc, g5, fcfConv, gTerm };
    const newVal = DeepEngine.runValuation(STATE.sym, STATE.q, STATE.fund, STATE.bands, STATE.m, STATE.peers, STATE.rates, VAL_OVERRIDE);
    renderValuationLab(STATE, newVal);
  }

  async function runTicker(raw) {
    const code = String(raw || '').trim();
    if (!code) return;
    $('#tickerInput').value = code;
    $$('#quickChips .chip').forEach(b => {
      const bc = b.dataset.code || '';
      b.classList.toggle('on', bc.toUpperCase() === code.toUpperCase() || bc.split('.')[0] === code.split('.')[0]);
    });
    $('#analyzeBtn').disabled = true;
    setStatus(`正在启动 ${code} 跨市场深度基本面引擎…`, false);
    try {
      const res = await DeepEngine.analyze(code, msg => setStatus(msg, false));
      setStatus('', false);
      renderAll(res);
      try {
        const u = new URL(location.href);
        u.searchParams.set('code', res.sym.code);
        history.replaceState(null, '', u.toString());
      } catch (e) {}
    } catch (err) {
      setStatus('分析失败：' + (err && err.message ? err.message : String(err)), true);
    } finally {
      $('#analyzeBtn').disabled = false;
    }
  }

  function populateAutocomplete() {
    DeepEngine.loadCrossModuleStores().then(st => {
      if (!st || !st.univ) return;
      const list = DeepEngine.indexUniverse(st.univ);
      const dl = $('#tickerSuggest');
      if (!dl || !list.length) return;
      dl.innerHTML = list.slice(0, 1501).map(x =>
        `<option value="${ESC(x.query)}">${ESC(x.name ? `${x.name} (${x.query})` : x.query)}</option>`
      ).join('');
    }).catch(() => {});
  }

  function bindEvents() {
    $('#tickerForm').addEventListener('submit', e => {
      e.preventDefault();
      runTicker($('#tickerInput').value);
    });
    $$('#quickChips .chip').forEach(b => b.addEventListener('click', () => runTicker(b.dataset.code)));

    // 实时强制刷新按钮（清本地缓存重新拉取）
    const refBtn = $('#refreshBtn');
    if (refBtn) {
      refBtn.addEventListener('click', () => {
        DeepEngine.clearMemoryCache();
        try {
          Object.keys(localStorage).forEach(k => {
            if (/^pb\.(k7|rep|val4|fx)/.test(k)) localStorage.removeItem(k);
          });
        } catch (e) {}
        runTicker((STATE && STATE.sym && STATE.sym.code) || $('#tickerInput').value || '002475.SZ');
      });
    }

    // 云端同步按钮（触发 fundamental-daily.yml）
    const cloudBtn = $('#cloudSyncBtn');
    if (cloudBtn && window.WBUpdate) {
      cloudBtn.addEventListener('click', () => {
        WBUpdate.triggerWorkflow({
          workflow: 'fundamental-daily.yml',
          toolKey: 'fundamental',
          reportPath: './meta.json',
          label: '深度基本面数据源体检与时间戳',
        });
      });
    }

    $$('#bandToggle button').forEach(b => b.addEventListener('click', () => {
      BAND_METRIC = b.dataset.m;
      $$('#bandToggle button').forEach(x => x.classList.toggle('on', x === b));
      if (STATE) renderBandChart(STATE);
    }));

    ['slWacc', 'slG5', 'slFcf', 'slGt'].forEach(id => {
      document.getElementById(id).addEventListener('input', recalcValuationFromSliders);
    });
    $('#resetValBtn').addEventListener('click', () => {
      if (!STATE) return;
      VAL_OVERRIDE = null;
      syncSliders(STATE.val);
      renderValuationLab(STATE, STATE.val);
    });

    $('#btnExpMd').addEventListener('click', () => {
      if (!STATE) return;
      downloadFile(`${STATE.sym.code}_${STATE.name}_深度基本面研报.md`, DeepEngine.buildMarkdown(STATE), 'text/markdown;charset=utf-8');
    });
    $('#btnExpCsv').addEventListener('click', () => {
      if (!STATE) return;
      downloadFile(`${STATE.sym.code}_${STATE.name}_核心财务指标.csv`, DeepEngine.buildCSV(STATE), 'text/csv;charset=utf-8');
    });
    $('#btnPrint').addEventListener('click', () => window.print());

    const navLinks = $$('#nav a');
    window.addEventListener('scroll', () => {
      const y = window.scrollY + 120;
      let cur = navLinks[0];
      navLinks.forEach(a => {
        const sec = document.querySelector(a.getAttribute('href'));
        if (sec && sec.offsetTop <= y) cur = a;
      });
      navLinks.forEach(a => a.classList.toggle('on', a === cur));
    }, { passive: true });

    let rTimer;
    window.addEventListener('resize', () => {
      clearTimeout(rTimer);
      rTimer = setTimeout(() => Object.values(CHARTS).forEach(ch => ch && ch.resize()), 120);
    });
    const rerenderCharts = () => {
      if (!STATE) return;
      renderMoatAndSegments(STATE);
      renderGrowthCharts(STATE);
      renderEfficiency(STATE);
      renderQuality(STATE);
      renderBandChart(STATE);
      const curVal = VAL_OVERRIDE
        ? DeepEngine.runValuation(STATE.sym, STATE.q, STATE.fund, STATE.bands, STATE.m, STATE.peers, STATE.rates, VAL_OVERRIDE)
        : STATE.val;
      renderValuationLab(STATE, curVal);
      renderPeersAndConsensus(STATE);
    };
    window.addEventListener('desk-updown-change', rerenderCharts);
    window.addEventListener('desk-theme-change', rerenderCharts);
    window.addEventListener('hkdesk:colormode', rerenderCharts);
    window.addEventListener('storage', e => {
      if (!e || e.key === 'desk_updown' || e.key === 'hkdesk.colorMode') rerenderCharts();
    });
    new MutationObserver(rerenderCharts).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    populateAutocomplete();
    const sp = new URLSearchParams(location.search);
    const initCode = sp.get('code') || sp.get('t') || '002475.SZ';
    runTicker(initCode);
  });
})();
