/* 估值带终端 — 分析工具扩展
 *
 * 全部为纯前端派生：复用 app.js 已拉取的 S.rows / S.peers / S.peerStats / S.fund / S.fr，
 * 不额外请求网络（监控清单除外，按需懒评估）。
 *  - 估值 × 增长象限
 *  - 多股归一化叠加
 *  - 同业估值分位热力图
 *  - 目标价测算器
 *  - 低估值买入复盘
 *  - 一键导出 PNG / CSV
 *  - 图表大图模式
 *  - 监控清单（localStorage）
 */
'use strict';

const Features = (() => {
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const fmt = (v, d = 2) => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(d);
  const fmtM = v => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(Math.abs(v) < 1 ? 2 : Math.abs(v) < 10 ? 2 : Math.abs(v) < 100 ? 1 : 0);
  const pctStr = v => (v == null || !isFinite(v)) ? '—' : 'P' + Math.round(v);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const C = { long: '#c8322b', short: '#1f8a5f', blue: '#2b5f8a', purple: '#7950b8', gold: '#a9812f', ink: '#101418', ink3: '#6b7580', line: '#e3e6ea' };
  const PALETTE = ['#2b5f8a', '#c8322b', '#1f8a5f', '#a9812f', '#7950b8', '#0e7c86', '#c2571a', '#4a6fa5', '#8a5a9e', '#3f7d3f'];
  function th() {
    const dk = document.documentElement.getAttribute('data-theme') === 'dark';
    return {
      dk,
      tipBg: dk ? 'rgba(24,31,38,.96)' : 'rgba(255,255,255,.97)',
      tipBorder: dk ? '#2b3541' : '#e3e6ea',
      tipText: dk ? '#e6edf3' : '#101418',
      axisLine: dk ? '#334150' : '#cbd2d9',
      axisText: dk ? '#8b98a6' : '#6b7580',
      splitLine: dk ? '#232c36' : '#f0f2f5',
    };
  }

  const F = {
    charts: { quad: null, cmp: null, heat: null, bt: null },
    cmpSel: new Set(),
    isIndex: false,
    lastToken: null,
    btSig: null,
    calcToken: null,
  };

  /* ---------------- 工具 ---------------- */
  function dispose(key) { if (F.charts[key]) { F.charts[key].dispose(); F.charts[key] = null; } }
  function ensure(key, el, opts) {
    if (!el) return null;
    if (!F.charts[key] || (F.charts[key].isDisposed && F.charts[key].isDisposed())) {
      if (el.firstChild && !el.querySelector('canvas,svg')) el.innerHTML = ''; // 清掉占位文字
      F.charts[key] = echarts.init(el, null, opts || { renderer: 'canvas' });
    }
    return F.charts[key];
  }
  function placeholder(key, el, text) {
    dispose(key);
    if (el) el.innerHTML = `<div class="empty-hint" style="height:100%;display:flex;align-items:center;justify-content:center;text-align:center;padding:0 20px">${esc(text)}</div>`;
  }

  function addMonths(dateStr, m) {
    const d = new Date(String(dateStr).slice(0, 10) + 'T00:00:00Z');
    if (isNaN(d)) return dateStr;
    const day = d.getUTCDate();
    d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + m);
    const dim = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, dim));
    return d.toISOString().slice(0, 10);
  }

  /** 滚动分位：每个点在其「过去 win 个点」窗口内的百分位（0~100） */
  function rollPct(vals, win) {
    const out = new Array(vals.length).fill(null);
    for (let i = 0; i < vals.length; i++) {
      const v = vals[i];
      if (v == null || !isFinite(v) || v <= 0) continue;
      const lo = Math.max(0, i - win + 1);
      let cnt = 0, tot = 0;
      for (let j = lo; j <= i; j++) {
        const w = vals[j];
        if (w == null || !isFinite(w) || w <= 0) continue;
        tot++; if (w <= v) cnt++;
      }
      out[i] = tot >= 5 ? (cnt / tot) * 100 : null;
    }
    return out;
  }

  function niceGrid(cb) {
    return { left: 46, right: 18, top: 26, bottom: 30 };
  }

  /* ================= 估值 × 增长象限 ================= */
  function renderQuadrant() {
    const el = $('#quadChart');
    if (!el) return;
    const peers = (S.peers && S.peers.list) || [];
    const stats = S.peerStats || {};
    if (!peers.length) { placeholder('quad', el, '暂无同业横截面数据'); $('#quadLegend').textContent = ''; return; }
    if (!Object.keys(stats).length) { placeholder('quad', el, '正在计算同业历史分位…'); return; }

    const pts = [];
    peers.forEach(x => {
      const st = stats[x.key];
      if (!st || st.pctPe == null) return;
      const live = S.peerLive && S.peerLive[x.key];
      const px = (live && live.price != null) ? live.price : x.close;
      const pe = (px && x.fyEps > 0) ? px / x.fyEps : null;
      const g = (typeof peerGrowth === 'function') ? peerGrowth(x) : null;
      if (pe == null || g == null || !isFinite(g)) return;
      pts.push({ name: (live && live.name) || x.name, code: shortCode(x.tv), growth: g, pct: st.pctPe, mcap: x.mcap || 0, self: !!x.isSelf, pe });
    });
    if (!pts.length) { placeholder('quad', el, '同业缺少增速或分位数据，暂无法定位象限'); return; }

    const maxMcap = Math.max(...pts.map(p => p.mcap), 1);
    const data = pts.map(p => ({
      value: [p.growth, p.pct, p.mcap], name: p.name,
      itemStyle: { color: p.self ? C.gold : C.blue, borderColor: p.self ? '#fff' : 'transparent', borderWidth: p.self ? 2 : 0, opacity: p.self ? 1 : 0.75 },
      symbolSize: 8 + 16 * Math.sqrt(p.mcap / maxMcap),
    }));
    const gs = pts.map(p => p.growth).sort((a, b) => a - b);
    const g0 = gs.length ? Math.max(0, gs[Math.floor(gs.length * 0.5)]) : 0; // 增速分界取中位数（不小于0）

    const t = th();
    const inst = ensure('quad', el);
    inst.setOption({
      animation: false,
      grid: { left: 46, right: 22, top: 24, bottom: 34 },
      tooltip: {
        backgroundColor: t.tipBg, borderColor: t.tipBorder, borderWidth: 1,
        textStyle: { color: t.tipText, fontSize: 12 },
        formatter: p => {
          const d = pts[p.dataIndex];
          return `<b>${esc(d.name)}</b> <span style="color:#8a94a0">${esc(d.code)}</span><br/>`
            + `下一财年 EPS 增速 <b>${d.growth >= 0 ? '+' : ''}${fmt(d.growth, 1)}%</b><br/>`
            + `PE 历史分位 <b>${pctStr(d.pct)}</b>　前瞻 PE <b>${fmtM(d.pe)}x</b>`;
        },
      },
      xAxis: {
        type: 'value', name: 'EPS 增速 %', nameLocation: 'middle', nameGap: 24, nameTextStyle: { color: t.axisText, fontSize: 11 },
        axisLabel: { color: t.axisText, fontSize: 10, formatter: v => v + '%' },
        splitLine: { lineStyle: { color: t.splitLine } }, axisLine: { lineStyle: { color: t.axisLine } },
      },
      yAxis: {
        type: 'value', min: 0, max: 100, name: 'PE 分位', nameLocation: 'middle', nameGap: 30, nameTextStyle: { color: t.axisText, fontSize: 11 },
        axisLabel: { color: t.axisText, fontSize: 10, formatter: v => 'P' + v },
        splitLine: { lineStyle: { color: t.splitLine } }, axisLine: { show: false },
      },
      series: [{
        type: 'scatter', data, z: 3,
        label: {
          show: true, position: 'right', fontSize: 10, color: t.axisText,
          formatter: p => pts[p.dataIndex].code,
        },
        markLine: {
          silent: true, symbol: 'none',
          lineStyle: { color: t.axisLine, type: 'dashed', width: 1 },
          data: [{ xAxis: g0 }, { yAxis: 50 }],
          label: { show: false },
        },
        markArea: {
          silent: true,
          data: [[
            { xAxis: g0, yAxis: 0, itemStyle: { color: 'rgba(31,138,95,.07)' } },
            { xAxis: 'max', yAxis: 50 },
          ]],
        },
      }],
    }, true);

    $('#quadLegend').innerHTML = `<span><i style="background:${C.gold}"></i>当前标的</span>`
      + `<span><i style="background:${C.blue}"></i>同业</span>`
      + `<span class="muted">右下=高增长·低估值（绿区）</span>`;
  }

  function shortCode(tv) {
    const [ex, c] = String(tv || '').split(':');
    if (!c) return tv || '';
    if (ex === 'HKEX') return c.padStart(4, '0') + '.HK';
    if (ex === 'SSE') return c + '.SH';
    if (ex === 'SZSE') return c + '.SZ';
    return c;
  }

  /* ================= 多股归一化叠加 ================= */
  function renderCmpChips() {
    const box = $('#cmpChips');
    if (!box) return;
    const peers = (S.peers && S.peers.list) || [];
    const stats = S.peerStats || {};
    const avail = peers.filter(x => stats[x.key] && stats[x.key].hist && stats[x.key].hist.length > 10);
    if (!avail.length) { box.innerHTML = '<span class="muted" style="font-size:12px">暂无足够历史序列用于叠加</span>'; return; }
    // 默认选中：自身 + 市值前 4
    if (!F.cmpSel.size) {
      const self = avail.find(x => x.isSelf) || avail[0];
      if (self) F.cmpSel.add(self.key);
      avail.slice().sort((a, b) => (b.mcap || 0) - (a.mcap || 0)).slice(0, 4).forEach(x => F.cmpSel.add(x.key));
    }
    box.innerHTML = avail.map((x, i) => {
      const on = F.cmpSel.has(x.key);
      const col = PALETTE[i % PALETTE.length];
      const nm = (S.peerLive && S.peerLive[x.key] && S.peerLive[x.key].name) || x.name;
      return `<button class="cmp-chip ${on ? 'on' : ''}" data-key="${esc(x.key)}"><span class="dot" style="background:${col}"></span>${esc(shortCode(x.tv))}</button>`;
    }).join('');
    $$('#cmpChips .cmp-chip').forEach(b => b.onclick = () => {
      const k = b.dataset.key;
      if (F.cmpSel.has(k)) F.cmpSel.delete(k); else F.cmpSel.add(k);
      b.classList.toggle('on');
      renderCmpChart();
    });
  }

  function renderCmpChart() {
    const el = $('#cmpChart');
    if (!el) return;
    const peers = (S.peers && S.peers.list) || [];
    const stats = S.peerStats || {};
    const picked = peers.filter(x => F.cmpSel.has(x.key) && stats[x.key] && stats[x.key].hist);
    if (!picked.length) { placeholder('cmp', el, '勾选上方股票以叠加对比（归一化起点=100）'); $('#cmpLegend').textContent = '勾选同业，先归一化（区间起点=100）再叠加对比'; return; }

    const series = picked.map((x, i) => {
      const hist = stats[x.key].hist.filter(r => r.close > 0);
      const base = hist.length ? hist[0].close : null;
      const data = hist.map(r => [r.date, +(r.close / base * 100).toFixed(2)]);
      const nm = (S.peerLive && S.peerLive[x.key] && S.peerLive[x.key].name) || x.name;
      const col = PALETTE[peers.indexOf(x) % PALETTE.length];
      return {
        name: shortCode(x.tv) + ' ' + nm, type: 'line', showSymbol: false, data,
        lineStyle: { width: x.isSelf ? 2.4 : 1.4, color: x.isSelf ? C.gold : col },
        itemStyle: { color: x.isSelf ? C.gold : col }, emphasis: { focus: 'series' }, z: x.isSelf ? 5 : 2,
      };
    });

    const t = th();
    const inst = ensure('cmp', el);
    inst.setOption({
      animation: false,
      grid: { left: 46, right: 18, top: 26, bottom: 30 },
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: t.axisLine } },
        backgroundColor: t.tipBg, borderColor: t.tipBorder, borderWidth: 1,
        textStyle: { color: t.tipText, fontSize: 12 },
        formatter: pp => {
          let s = `<b>${pp[0].axisValue}</b>`;
          pp.slice().sort((a, b) => b.value[1] - a.value[1]).forEach(p => {
            s += `<br/>${p.marker}${esc(p.seriesName)}: <b>${fmt(p.value[1], 1)}</b>`;
          });
          return s;
        },
      },
      xAxis: {
        type: 'time', axisLine: { lineStyle: { color: t.axisLine } },
        axisLabel: { color: t.axisText, fontSize: 10, hideOverlap: true }, splitLine: { show: false },
      },
      yAxis: {
        type: 'value', scale: true, name: '指数(起点=100)', nameTextStyle: { color: t.axisText, fontSize: 10 },
        axisLabel: { color: t.axisText, fontSize: 10, formatter: v => v.toFixed(0) },
        splitLine: { lineStyle: { color: t.splitLine } }, axisLine: { show: false },
      },
      series,
    }, true);
    $('#cmpLegend').innerHTML = `<span class="muted">${picked.length} 只 · 各自区间首日归一化到 100</span>`;
  }

  /* ================= 同业估值分位热力图 ================= */
  function renderHeat() {
    const el = $('#heatChart');
    if (!el) return;
    const metric = ($('#heatMetric') && $('#heatMetric').value) || 'pe';
    const keyField = metric === 'ps' ? 'ntmPs' : metric === 'pb' ? 'pb' : 'ntmPe';
    const pctField = metric === 'ps' ? 'pctPs' : metric === 'pb' ? 'pctPb' : 'pctPe';
    const peers = (S.peers && S.peers.list) || [];
    const stats = S.peerStats || {};
    if (!peers.length || !Object.keys(stats).length) { placeholder('heat', el, '暂无同业历史序列'); return; }

    // 取有历史的同业，按市值降序取前 16 只
    const list = peers.filter(x => stats[x.key] && stats[x.key].hist && stats[x.key].hist.length > 20)
      .sort((a, b) => (b.mcap || 0) - (a.mcap || 0)).slice(0, 16);
    if (!list.length) { placeholder('heat', el, '同业缺少历史估值序列'); return; }

    // 时间轴：以数据点最多的同业近 24 个月周频日期为准
    const anchor = list.slice().sort((a, b) => stats[b.key].hist.length - stats[a.key].hist.length)[0];
    const cut = addMonths(new Date().toISOString().slice(0, 10), -24);
    const axis = stats[anchor.key].hist.filter(r => r.date >= cut).map(r => r.date);
    if (axis.length < 8) { placeholder('heat', el, '历史区间过短，无法绘制热力图'); return; }

    const rows = [], yLabels = [];
    list.forEach((x, yi) => {
      const hist = stats[x.key].hist;
      const vals = hist.map(r => r[keyField]);
      const pcts = rollPct(vals, 104); // 滚动 2 年周频窗口
      yLabels.push(shortCode(x.tv));
      // 将历史分位映射到统一时间轴（取不晚于该日的最近点）
      let ptr = 0;
      axis.forEach((d, xi) => {
        while (ptr + 1 < hist.length && hist[ptr + 1].date <= d) ptr++;
        const pv = pcts[ptr];
        if (pv == null) return;
        rows.push([xi, yi, +pv.toFixed(1)]);
      });
    });

    const t = th();
    const inst = ensure('heat', el);
    inst.setOption({
      animation: false,
      grid: { left: 74, right: 20, top: 10, bottom: 46 },
      tooltip: {
        backgroundColor: t.tipBg, borderColor: t.tipBorder, borderWidth: 1,
        textStyle: { color: t.tipText, fontSize: 12 },
        formatter: p => {
          const [xi, yi, v] = p.value;
          return `<b>${esc(yLabels[yi])}</b>　${axis[xi]}<br/>${metric.toUpperCase()} 分位 <b>${pctStr(v)}</b>`;
        },
      },
      xAxis: {
        type: 'category', data: axis, splitArea: { show: false },
        axisLabel: { color: t.axisText, fontSize: 9, hideOverlap: true, formatter: v => String(v).slice(2, 7) },
        axisLine: { lineStyle: { color: t.axisLine } }, axisTick: { show: false },
      },
      yAxis: {
        type: 'category', data: yLabels, inverse: true,
        axisLabel: { color: t.axisText, fontSize: 10 }, axisLine: { show: false }, axisTick: { show: false },
      },
      visualMap: {
        min: 0, max: 100, calculable: false, orient: 'horizontal', left: 'center', bottom: 4,
        itemWidth: 12, itemHeight: 90, textStyle: { color: t.axisText, fontSize: 10 },
        text: ['贵', '便宜'], inRange: { color: t.dk ? ['#1f8a5f', '#26313d', '#c8322b'] : ['#1f8a5f', '#eef1f4', '#c8322b'] },
      },
      series: [{
        type: 'heatmap', data: rows,
        itemStyle: { borderColor: t.dk ? '#181f26' : '#fff', borderWidth: 1 },
        emphasis: { itemStyle: { borderColor: t.tipText, borderWidth: 1 } },
      }],
    }, true);
    $('#heatLegend').innerHTML = `<span class="muted">${list.length} 只 · 近 24 个月 · 绿=历史低估 红=历史高估</span>`;
  }

  /* ================= 目标价测算器 ================= */
  function renderCalc() {
    const box = $('#calcBox');
    if (!box) return;
    const isIndex = F.isIndex;
    const f = S.fund || {};
    const px = S.q && S.q.price;
    if (isIndex || !px) { box.innerHTML = '<div class="empty-hint">指数或缺少行情时不适用目标价测算</div>'; F.calcToken = null; return; }

    // 仅换股时重建，避免拖动区间 / 切口径时重置用户已输入的合理 PE
    const token = `${(S.sym && S.sym.code) || ''}|${px}`;
    if (F.calcToken === token && box.dataset.built === '1') return;
    F.calcToken = token;
    box.dataset.built = '1';

    const epsNext = (f.fyEps > 0) ? f.fyEps : null;
    const epsTtm = (f.epsT > 0) ? f.epsT : null;
    const curPe = epsNext ? px / epsNext : null;
    const b = S.bands && S.bands.pe;
    const medPe = b && b.bands ? b.bands.p50 : null;
    const defPe = curPe || medPe || 15;

    const fr = S.fr;
    const tpAvg = (f.targetMean > 0) ? f.targetMean : (fr && fr.tp && fr.tp.avg > 0 ? fr.tp.avg : null);
    const tpSrc = (f.targetMean > 0) ? 'Yahoo Finance' : '投行一致';
    const curr = (S.sym && S.sym.cur) || (fr && fr.curr) || '';

    box.innerHTML = `
      <div class="calc-row">
        <label>合理 PE <input type="number" id="calcPe" min="1" max="120" step="0.5" value="${defPe.toFixed(1)}"></label>
        <input type="range" id="calcPeRange" min="3" max="60" step="0.5" value="${clamp(defPe, 3, 60).toFixed(1)}">
      </div>
      <div class="calc-row">
        <label>EPS 基准
          <select id="calcBasis" class="sel mini">
            <option value="next" ${epsNext ? '' : 'disabled'}>下一财年一致预期${epsNext ? ' (' + fmt(epsNext, 3) + ')' : '（无）'}</option>
            <option value="ttm" ${epsTtm ? '' : 'disabled'}>TTM 实际${epsTtm ? ' (' + fmt(epsTtm, 3) + ')' : '（无）'}</option>
          </select>
        </label>
        <span class="muted" style="font-size:11px">现价 ${fmt(px)} ${esc(curr)} · 当前前瞻PE ${curPe ? fmtM(curPe) + 'x' : '—'}${medPe ? ' · 区间中位 ' + fmtM(medPe) + 'x' : ''}</span>
      </div>
      <div class="calc-out" id="calcOut"></div>
      <div class="calc-vs" id="calcVs"></div>`;

    const update = () => {
      const pe = +$('#calcPe').value || defPe;
      const basis = $('#calcBasis').value;
      const eps = basis === 'ttm' ? epsTtm : epsNext;
      const out = $('#calcOut');
      if (!eps) { out.innerHTML = '<div style="grid-column:1/-1" class="muted">缺少该口径 EPS，无法测算</div>'; return; }
      const target = pe * eps;
      const upside = (target / px - 1) * 100;
      const col = upside >= 0 ? C.long : C.short;
      out.innerHTML = `
        <div><span class="k">目标价</span><b>${fmt(target)}</b></div>
        <div><span class="k">隐含空间</span><b style="color:${col}">${upside >= 0 ? '+' : ''}${fmt(upside, 1)}%</b></div>
        <div><span class="k">对应 EPS</span><b style="font-size:14px">${fmt(eps, 3)}</b></div>`;
      const vs = $('#calcVs');
      if (tpAvg) {
        const gap = (target / tpAvg - 1) * 100;
        vs.innerHTML = `${tpSrc}目标价 <b>${fmt(tpAvg)}</b> ${esc(curr)}，你的测算${gap >= 0 ? '高出' : '低于'}一致目标价 <b>${Math.abs(gap).toFixed(1)}%</b>`;
      } else {
        vs.textContent = '（无一致目标价可对照）';
      }
    };
    $('#calcPe').oninput = () => { $('#calcPeRange').value = $('#calcPe').value; update(); };
    $('#calcPeRange').oninput = () => { $('#calcPe').value = $('#calcPeRange').value; update(); };
    $('#calcBasis').onchange = update;
    update();
  }

  /* ================= 低估值买入复盘 ================= */
  function renderBacktest() {
    const el = $('#btChart');
    const sum = $('#btSummary');
    if (!el) return;
    if (F.isIndex || !S.rows || !S.rows.length) {
      placeholder('bt', el, '指数或缺少历史序列时不适用'); if (sum) sum.innerHTML = ''; return;
    }
    const metricKey = ($('#btMetric') && $('#btMetric').value) || 'ntmPe';
    const metricLabel = { ntmPe: '前瞻 PE', pb: 'PB', ntmPs: '前瞻 PS' }[metricKey] || 'PE';
    const rows = S.rows.filter(r => r.date && r.close > 0 && r[metricKey] > 0);
    if (rows.length < 60) { placeholder('bt', el, `该口径（${metricLabel}）历史序列过短`); if (sum) sum.innerHTML = ''; return; }

    const thr = clamp(+(($('#btPct') && $('#btPct').value) || 20), 5, 80);
    const hold = +(($('#btHold') && $('#btHold').value) || 12);
    const vals = rows.map(r => r[metricKey]);

    // 签名缓存：换股 / 改口径 / 改阈值 / 改持有期 / 数据长度变化才重算
    const sig = `${(S.sym && S.sym.code) || ''}|${S.freq}|${metricKey}|${thr}|${hold}|${rows.length}|${th().dk ? 1 : 0}`;
    if (sig === F.btSig && F.charts.bt) return;
    F.btSig = sig;

    // 日频序列窗口取 260 交易日（约 1 年）更贴近「近期分位」；周频取 156（约 3 年）
    const win = S.freq === 'w' ? 156 : 260;
    const pcts2 = rollPct(vals, win);

    // 入场点：从「不低于阈值」跌到「低于阈值」的那一天（避免连续重复计数）
    const entries = [];
    for (let i = 1; i < rows.length; i++) {
      const a = pcts2[i - 1], b = pcts2[i];
      if (b == null || a == null) continue;
      if (b < thr && a >= thr) {
        const fwdDate = addMonths(rows[i].date, hold);
        let j = i;
        while (j < rows.length && rows[j].date < fwdDate) j++;
        if (j >= rows.length) continue; // 还没到期
        const ret = (rows[j].close / rows[i].close - 1) * 100;
        entries.push({ date: rows[i].date, entry: rows[i].close, exitDate: rows[j].date, ret, pct: b });
      }
    }

    if (!entries.length) {
      placeholder('bt', el, `历史上没有 PE 分位从 ≥${thr}% 跌破的入场信号（阈值 ${thr}% · 持有 ${hold} 个月）`);
      if (sum) sum.innerHTML = '';
      return;
    }

    const rets = entries.map(e => e.ret);
    const wins = rets.filter(r => r > 0).length;
    const avg = rets.reduce((s, v) => s + v, 0) / rets.length;
    const sorted = rets.slice().sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const best = sorted[sorted.length - 1], worst = sorted[0];

    if (sum) {
      sum.innerHTML = `
        <div class="rev-kpi"><span class="k">信号次数</span><b>${entries.length}</b></div>
        <div class="rev-kpi"><span class="k">胜率</span><b>${Math.round(wins / entries.length * 100)}%</b></div>
        <div class="rev-kpi"><span class="k">平均收益</span><b style="color:${avg >= 0 ? C.long : C.short}">${avg >= 0 ? '+' : ''}${fmt(avg, 1)}%</b></div>
        <div class="rev-kpi"><span class="k">中位收益</span><b style="color:${median >= 0 ? C.long : C.short}">${median >= 0 ? '+' : ''}${fmt(median, 1)}%</b></div>
        <div class="rev-kpi"><span class="k">最好 / 最差</span><b style="font-size:13px"><span style="color:${C.long}">+${fmt(best, 0)}%</span> / <span style="color:${C.short}">${fmt(worst, 0)}%</span></b></div>`;
    }

    const t = th();
    const inst = ensure('bt', el);
    inst.setOption({
      animation: false,
      grid: { left: 46, right: 16, top: 20, bottom: 30 },
      tooltip: {
        backgroundColor: t.tipBg, borderColor: t.tipBorder, borderWidth: 1,
        textStyle: { color: t.tipText, fontSize: 12 },
        formatter: p => {
          const e = entries[p.dataIndex];
          return `<b>${e.date}</b> 入场（${metricLabel} 分位 ${pctStr(e.pct)}）<br/>`
            + `持有 ${hold} 个月至 ${e.exitDate}<br/>收益 <b style="color:${e.ret >= 0 ? C.long : C.short}">${e.ret >= 0 ? '+' : ''}${fmt(e.ret, 1)}%</b>`;
        },
      },
      xAxis: {
        type: 'category', data: entries.map(e => e.date),
        axisLabel: { color: t.axisText, fontSize: 9, hideOverlap: true, formatter: v => String(v).slice(2, 7) },
        axisLine: { lineStyle: { color: t.axisLine } }, axisTick: { show: false },
      },
      yAxis: {
        type: 'value', name: '收益 %', nameTextStyle: { color: t.axisText, fontSize: 10 },
        axisLabel: { color: t.axisText, fontSize: 10, formatter: v => v + '%' },
        splitLine: { lineStyle: { color: t.splitLine } }, axisLine: { show: false },
      },
      series: [{
        type: 'bar', barMaxWidth: 22,
        data: entries.map(e => ({ value: +e.ret.toFixed(1), itemStyle: { color: e.ret >= 0 ? C.long : C.short, borderRadius: e.ret >= 0 ? [3, 3, 0, 0] : [0, 0, 3, 3] } })),
        markLine: {
          silent: true, symbol: 'none',
          data: [
            { yAxis: 0, lineStyle: { color: t.axisLine, width: 1 }, label: { show: false } },
            { yAxis: +avg.toFixed(1), lineStyle: { color: C.blue, type: 'dashed', width: 1.2 }, label: { show: true, formatter: '均值 ' + fmt(avg, 1) + '%', color: C.blue, fontSize: 10, position: 'insideEndTop' } },
          ],
        },
      }],
    }, true);
    $('#btLegend').innerHTML = `<span class="muted">${metricLabel} · 阈值 ${thr}% · 持有 ${hold} 个月 · ${entries.length} 次信号</span>`;
  }

  /* ================= 大图模式 ================= */
  /** 可双击放大的图表容器（不再占用标题栏放按钮） */
  const ZOOMABLE = ['bandChart', 'epsChart', 'revChart', 'revConsChart', 'themeChart'];

  function bindZoom() {
    ZOOMABLE.forEach(id => {
      const el = document.getElementById(id);
      if (!el || el.dataset.zoomBound) return;
      el.dataset.zoomBound = '1';
      el.title = '双击放大';
      el.style.cursor = 'zoom-in';
      /**
       * 不能只监听 dblclick：ECharts（zrender）在 mousedown 里做了 preventDefault，
       * 浏览器因此不会再合成 click / dblclick，画布上的双击永远收不到。
       * 这里自己在 pointerdown 上做「双击」判定，鼠标与触屏都适用。
       */
      let last = { t: 0, x: 0, y: 0 };
      el.addEventListener('pointerdown', e => {
        const now = Date.now();
        const near = Math.abs(e.clientX - last.x) < 12 && Math.abs(e.clientY - last.y) < 12;
        if (now - last.t < 380 && near) {
          last = { t: 0, x: 0, y: 0 };
          openZoom(id);
        } else {
          last = { t: now, x: e.clientX, y: e.clientY };
        }
      }, true);
      // 兜底：非画布区域（如图表内边距）仍走原生 dblclick
      el.addEventListener('dblclick', () => openZoom(id), true);
    });
  }

  function openZoom(chartId) {
    const srcEl = document.getElementById(chartId);
    if (!srcEl) return;
    const inst = echarts.getInstanceByDom(srcEl);
    if (!inst) { if (window.toast) toast('图表尚未渲染'); return; }
    const titleEl = srcEl.closest('.chart-block,.tool-block,#themeChartCard');
    const title = (titleEl && (titleEl.querySelector('h3') || titleEl.querySelector('h1')) || {}).textContent || '图表';

    const mask = document.createElement('div');
    mask.className = 'zoom-mask';
    mask.innerHTML = `<div class="zoom-panel"><div class="zoom-head"><h3>${esc(title)}</h3><button class="zoom-close" title="关闭">✕</button></div><div class="zoom-body" id="zoomBody"></div></div>`;
    document.body.appendChild(mask);
    const body = mask.querySelector('#zoomBody');
    const zInst = echarts.init(body, null, { renderer: 'canvas' });
    try {
      const opt = inst.getOption();
      opt.animation = false;
      zInst.setOption(opt, true);
    } catch (e) { zInst.setOption({ title: { text: '无法放大该图表' } }); }
    const close = () => { zInst.dispose(); mask.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    mask.querySelector('.zoom-close').onclick = close;
    mask.onclick = e => { if (e.target === mask) close(); };
    document.addEventListener('keydown', onKey);
    setTimeout(() => zInst.resize(), 30);
  }

  /* ================= 钩子 ================= */
  function onDetail(isIndex) {
    F.isIndex = !!isIndex;
    const token = S.sym && S.sym.code;
    // 只有换股才清空叠加选择；切口径 / 拖区间不应打断用户已选的对比组合
    if (token !== F.lastToken) F.cmpSel.clear();
    F.lastToken = token;
    renderCalc();
    renderBacktest();
    // 依赖 peerStats 的图：若尚未就绪先占位
    const hasStats = S.peerStats && Object.keys(S.peerStats).length;
    if (!hasStats) {
      placeholder('quad', $('#quadChart'), isIndex ? '指数没有同业横截面' : '正在计算同业历史分位…');
      placeholder('cmp', $('#cmpChart'), '正在计算同业历史序列…');
      placeholder('heat', $('#heatChart'), '正在计算同业历史序列…');
      const chips = $('#cmpChips'); if (chips) chips.innerHTML = '';
    }
  }

  function onPeers(token) {
    if (token !== (S.sym && S.sym.code)) return;
    renderQuadrant();
    renderCmpChips();
    renderCmpChart();
    renderHeat();
  }

  /* ================= 初始化 ================= */
  function init() {
    bindZoom();
    // 分析工具折叠
    const head = $('#analysisHead'), wrap = $('#analysisWrap'), arrow = $('#analysisArrow');
    if (head && wrap) head.onclick = () => {
      const open = !wrap.classList.contains('collapsed');
      wrap.classList.toggle('collapsed', open);
      if (arrow) arrow.classList.toggle('collapsed', open);
    };
    // 多股全选
    const all = $('#cmpSelectAll');
    if (all) all.onclick = () => {
      const peers = (S.peers && S.peers.list) || [];
      const stats = S.peerStats || {};
      const avail = peers.filter(x => stats[x.key] && stats[x.key].hist && stats[x.key].hist.length > 10);
      const allOn = avail.every(x => F.cmpSel.has(x.key));
      F.cmpSel.clear();
      if (!allOn) avail.forEach(x => F.cmpSel.add(x.key));
      renderCmpChips(); renderCmpChart();
    };
    // 热力图口径
    const hm = $('#heatMetric'); if (hm) hm.onchange = renderHeat;
    // 复盘
    const bt = $('#btRun'); if (bt) bt.onclick = renderBacktest;
    const btm = $('#btMetric'); if (btm) btm.onchange = renderBacktest;
    // 初始未选股票时给分析工具区友好占位，避免空框
    if (!S.sym) {
      placeholder('quad', $('#quadChart'), '输入代码后显示估值×增长象限');
      placeholder('cmp', $('#cmpChart'), '输入代码后显示多股叠加');
      placeholder('heat', $('#heatChart'), '输入代码后显示同业估值分位热力图');
      placeholder('bt', $('#btChart'), '输入代码后显示低估值买入复盘');
      const cb = $('#calcBox'); if (cb) cb.innerHTML = '<div class="empty-hint">输入代码后显示目标价测算</div>';
    }
    // 自适应
    window.addEventListener('resize', () => Object.keys(F.charts).forEach(k => F.charts[k] && F.charts[k].resize()));
  }

  return { init, onDetail, onPeers, openZoom };
})();
window.Features = Features;
