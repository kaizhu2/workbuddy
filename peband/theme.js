/* 主题估值 — 同市场股票组合的整体法加权估值带
 *
 * 主题倍数(t) = Σ w_i(t) ÷ Σ [ w_i(t) / 倍数_i(t) ]
 * 等价于按盈利/营收/净资产加权的平均值，避免小市值股把倍数拉飞。
 * 权重 w_i 用「对应市场的流通市值」（自由流通口径，TradingView float_shares_outstanding × 价格），
 * 无流通股本数据时退回总市值。超大盘成分受单一权重上限约束：按主题成分数分档
 * （≤5 只 40%、6~9 只 30%、10~19 只 25%、≥20 只 20%），超限部分按比例再分配给未触限成分。
 * 历史权重 = 当前流通市值 ×（当时复权价 ÷ 当前价），拆股已按股本口径修正；
 * 新上市或数据不足的成分在缺失时点自动剔除，不参与加权。
 */
'use strict';

const Theme = (() => {
  const KEY = 'pb.themes.v1';
  const UIKEY = 'pb.themeUI.v1';
  const SPAN_YEARS = 10;
  const MAX_MULT = 200;

  // 单一成分权重上限（按主题成分数分档），指数加权惯例
  function capFor(n) {
    if (n <= 5) return 0.40;
    if (n <= 9) return 0.30;
    if (n <= 19) return 0.25;
    return 0.20;
  }
  const capPct = c => Math.round(c * 100) + '%';

  /** 迭代封顶再分配：把超过上限的权重按比例分给未触限成分，返回归一化权重数组 */
  function capWeights(raw, cap) {
    const w = raw.map(v => (v > 0 && isFinite(v)) ? v : 0);
    const S = w.reduce((s, v) => s + v, 0);
    if (S <= 0) return null;
    let f = w.map(v => v / S);
    for (let it = 0; it < 60; it++) {
      let excess = 0, rest = 0;
      const over = f.map(v => {
        const o = v > cap + 1e-9;
        if (o) excess += v - cap; else rest += v;
        return o;
      });
      if (excess <= 1e-9) break;
      if (rest <= 1e-9) { const eq = 1 / f.length; return f.map(() => eq); }  // 全部触限不可行，退化为等权
      f = f.map((v, i) => over[i] ? cap : v + excess * (v / rest));
    }
    return f;
  }

  // 每个市场两个默认主题。成分用「代码」或「代码:标签」。
  const DEFAULTS = [
    { id: 'hk-tech', name: '港股互联网科技', mkt: 'HK', members: [
      { code: '0700.HK', tag: '腾讯' }, { code: '9988.HK', tag: '阿里' },
      { code: '3690.HK', tag: '美团' }, { code: '9618.HK', tag: '京东' },
      { code: '9888.HK', tag: '百度' }, { code: '1810.HK', tag: '小米' },
    ]},
    { id: 'hk-fin', name: '港股金融保险', mkt: 'HK', members: [
      { code: '2318.HK', tag: '平安' }, { code: '1299.HK', tag: '友邦' },
      { code: '0005.HK', tag: '汇丰' }, { code: '0939.HK', tag: '建行' },
      { code: '1398.HK', tag: '工行' }, { code: '0388.HK', tag: '港交所' },
    ]},
    { id: 'a-liquor', name: 'A股白酒消费', mkt: 'A', members: [
      { code: '600519.SH', tag: '茅台' }, { code: '000858.SZ', tag: '五粮液' },
      { code: '000568.SZ', tag: '泸州老窖' }, { code: '600809.SH', tag: '山西汾酒' },
      { code: '002304.SZ', tag: '洋河' },
    ]},
    { id: 'a-bank', name: 'A股银行蓝筹', mkt: 'A', members: [
      { code: '601398.SH', tag: '工行' }, { code: '601939.SH', tag: '建行' },
      { code: '601288.SH', tag: '农行' }, { code: '600036.SH', tag: '招行' },
      { code: '601166.SH', tag: '兴业' },
    ]},
    { id: 'us-tech', name: '美股科技巨头', mkt: 'US', members: [
      { code: 'AAPL', tag: '苹果' }, { code: 'MSFT', tag: '微软' },
      { code: 'GOOGL', tag: '谷歌' }, { code: 'AMZN', tag: '亚马逊' },
      { code: 'NVDA', tag: '英伟达' }, { code: 'META', tag: 'Meta' },
    ]},
    { id: 'us-fin', name: '美股金融', mkt: 'US', members: [
      { code: 'JPM', tag: '摩根大通' }, { code: 'BRK.B', tag: '伯克希尔' },
      { code: 'GS', tag: '高盛' }, { code: 'MS', tag: '摩根士丹利' },
      { code: 'BAC', tag: '美银' },
    ]},
  ];

  let themes = [];
  let ui = { active: 'hk-tech', mkt: 'HK', rs: 50, re: 100, sigma: false, metric: 'pe', pxOn: false, listOpen: true };
  let cache = {};            // code -> {q, fund, byDate:{date:{pe,ps,pb,close}}, mcapNow, closeNow, err}
  let series = null;         // 当前主题的加权序列 [{date, pe, ps, pb, n}]
  let chart = null;
  let loading = false;
  let token = 0;             // 防止并发覆盖

  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const fmtM = v => (v == null || !isFinite(v)) ? '—' : (v === 0 ? '0' : Math.abs(v) < 0.1 ? Number(v).toFixed(3) : Math.abs(v) < 10 ? Number(v).toFixed(2) : Number(v).toFixed(1));

  function read(key, fb) { try { return JSON.parse(localStorage.getItem(key)) || fb; } catch (e) { return fb; } }
  function write(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }

  function init() {
    themes = read(KEY, null);
    if (!Array.isArray(themes) || !themes.length) {
      themes = JSON.parse(JSON.stringify(DEFAULTS));
      write(KEY, themes);
    }
    const su = read(UIKEY, {});
    ui = Object.assign(ui, su);
    if (!themes.some(t => t.id === ui.active)) ui.active = themes.find(t => t.mkt === ui.mkt)?.id || themes[0].id;
    const cur = themes.find(t => t.id === ui.active);
    if (cur) ui.mkt = cur.mkt;
    bind();
    renderThemeSelect();
    syncUI();
    if ($('#view-theme') && $('#view-theme').classList.contains('on')) onShow();
  }

  function persist() {
    write(KEY, themes); write(UIKEY, ui);
    // 主题视图内的改动同步到地址栏（若 app 提供了 syncURL）
    if (typeof window.syncURL === 'function') { try { window.syncURL(); } catch (e) { /* 忽略 */ } }
  }
  function current() { return themes.find(t => t.id === ui.active) || null; }

  // 供地址栏状态（分享链接）读取 / 还原主题与口径
  function getState() { return { active: ui.active, mkt: ui.mkt, metric: ui.metric }; }
  function setState(s) {
    if (!s) return;
    if (s.active && themes.some(t => t.id === s.active)) {
      ui.active = s.active;
      const t = themes.find(x => x.id === s.active);
      if (t && t.mkt) ui.mkt = t.mkt;
    }
    if (s.metric && ['pe', 'ps', 'pb'].includes(s.metric)) ui.metric = s.metric;
    persist(); renderThemeSelect(); syncUI();
    if ($('#view-theme') && $('#view-theme').classList.contains('on')) {
      if (series) { renderChart(); updateKpis(); } else recompute();
    }
  }

  function bind() {
    $$('#themeMktTabs button').forEach(b => b.onclick = () => {
      ui.mkt = b.dataset.mkt;
      const t = themes.find(x => x.mkt === ui.mkt);
      if (t) ui.active = t.id;
      persist(); renderThemeSelect(); syncUI(); recompute();
    });
    $('#themeSelect').onchange = e => {
      ui.active = e.target.value;
      const t = current(); if (t) ui.mkt = t.mkt;
      persist(); syncUI(); recompute();
    };
    $('#themeNew').onclick = newTheme;
    $('#themeRename').onclick = renameTheme;
    $('#themeDel').onclick = delTheme;
    $('#themeAdd').onclick = addMembers;
    $('#themeInput').addEventListener('keydown', e => { if (e.key === 'Enter') addMembers(); });

    $$('#themeMetricTabs button').forEach(b => b.onclick = () => {
      ui.metric = b.dataset.metric; persist(); syncMetricTabs(); renderChart(); updateKpis();
    });
    const sig = $('#themeSigmaToggle');
    if (sig) sig.onchange = () => { ui.sigma = sig.checked; persist(); renderChart(); };
    const px = $('#themePxToggle');
    if (px) px.onchange = () => { ui.pxOn = px.checked; persist(); renderChart(); };
    const head = $('#themeListHead');
    if (head) head.onclick = () => {
      ui.listOpen = !ui.listOpen; persist(); syncListFold();
    };
    const a = $('#themeRangeStart'), z = $('#themeRangeEnd');
    const onRange = which => {
      let x = +a.value, y = +z.value;
      if (x >= y - 2) { if (which === 'start') x = Math.max(0, y - 2); else y = Math.min(100, x + 2); a.value = x; z.value = y; }
      ui.rs = x; ui.re = y; persist(); syncRange(); renderChart(); updateKpis();
    };
    a.oninput = () => onRange('start');
    z.oninput = () => onRange('end');
    window.addEventListener('resize', () => { if (chart && $('#view-theme').classList.contains('on')) chart.resize(); });
  }

  function newTheme() {
    const name = prompt('新主题名称', ui.mkt + '主题');
    if (!name || !name.trim()) return;
    const id = 't' + Date.now();
    themes.push({ id, name: name.trim(), mkt: ui.mkt, members: [] });
    ui.active = id; persist(); renderThemeSelect(); syncUI(); recompute();
  }
  function renameTheme() {
    const t = current(); if (!t) return;
    const name = prompt('重命名主题', t.name);
    if (!name || !name.trim()) return;
    t.name = name.trim(); persist(); renderThemeSelect(); renderMeta();
  }
  function delTheme() {
    const t = current(); if (!t) return;
    if (!confirm('删除主题「' + t.name + '」？')) return;
    themes = themes.filter(x => x.id !== t.id);
    if (!themes.length) { themes = JSON.parse(JSON.stringify(DEFAULTS)); }
    ui.active = themes.find(x => x.mkt === ui.mkt)?.id || themes[0].id;
    persist(); renderThemeSelect(); syncUI(); recompute();
  }
  function addMembers() {
    const t = current(); if (!t) return;
    const raw = $('#themeInput').value.trim();
    if (!raw) return;
    const parts = raw.split(/[,，\s\n]+/).filter(Boolean);
    let added = 0;
    parts.forEach(tok => {
      const [codeRaw, tag] = tok.split(':');
      const sym = (typeof Live !== 'undefined') ? Live.parse(codeRaw) : null;
      if (!sym || sym.kind !== 'stock') return;
      // 同市场校验
      if (sym.mkt !== t.mkt) return;
      if (t.members.some(m => m.code === sym.code)) return;
      t.members.push({ code: sym.code, tag: (tag || sym.code).trim() });
      added++;
    });
    $('#themeInput').value = '';
    persist(); renderTable(); renderMeta();
    if (added) recompute(); else alert('没有可添加的同市场股票代码（自动跳过重复 / 跨市场 / 无法识别的代码）');
  }

  function renderThemeSelect() {
    const sel = $('#themeSelect'); if (!sel) return;
    const list = themes.filter(t => t.mkt === ui.mkt);
    sel.innerHTML = list.map(t => `<option value="${t.id}" ${t.id === ui.active ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
  }
  function syncUI() {
    $$('#themeMktTabs button').forEach(b => b.classList.toggle('on', b.dataset.mkt === ui.mkt));
    const sel = $('#themeSelect');     if (sel) sel.value = ui.active;
    const sig = $('#themeSigmaToggle'); if (sig) sig.checked = ui.sigma;
    const px = $('#themePxToggle');     if (px) px.checked = ui.pxOn;
    syncMetricTabs(); syncRange(); syncListFold();
  }
  function syncListFold() {
    const wrap = $('#themeListWrap'), arrow = $('#themeListArrow');
    if (wrap) wrap.style.display = ui.listOpen === false ? 'none' : '';
    if (arrow) {
      arrow.classList.toggle('collapsed', ui.listOpen === false);
      arrow.setAttribute('title', ui.listOpen === false ? '点击展开' : '点击收起');
    }
  }
  function syncMetricTabs() {
    $$('#themeMetricTabs button').forEach(b => b.classList.toggle('on', b.dataset.metric === ui.metric));
  }
  function syncRange() {
    const a = $('#themeRangeStart'), z = $('#themeRangeEnd');
    if (a && z) { a.value = ui.rs; z.value = ui.re; }
    const last = series && series.length ? series[series.length - 1].date : null;
    const fill = $('#themeRangeFill'), label = $('#themeRangeLabel');
    if (fill) { fill.style.left = ui.rs + '%'; fill.style.width = (ui.re - ui.rs) + '%'; }
    if (label) {
      if (last) {
        const s = pctDate(last, ui.rs), e = pctDate(last, ui.re);
        label.textContent = `${s.slice(0, 7)} ~ ${e.slice(0, 7)}`;
      } else label.textContent = '—';
    }
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  function onShow() {
    if (chart) chart.resize();
    if (!series) recompute();
  }

  /** 拉一只成分的历史序列并缓存 */
  async function loadMember(m) {
    if (cache[m.code]) return cache[m.code];
    const sym = Live.parse(m.code);
    if (!sym) return (cache[m.code] = { err: '无法识别代码' });
    try {
      const q = await Live.quote(sym);
      if (!q || q.price == null) throw new Error('无行情');
      const fund = await Live.fundamentals(sym, q).catch(() => null);
      const d = await Live.series(sym, q, fund, { years: SPAN_YEARS, freq: 'd' });
      const consensus = !!(d.meta && d.meta.consensus);
      // history() 已在数据层把美股拆合股价格统一换算到当前股本口径，这里直接用，
      // 不能再按跳变二次缩放（否则拆股前的市值权重会被重复缩小）。
      const byDate = {};
      (d.rows || []).forEach(r => {
        const pe = r.ntmPe > 0 && r.ntmPe <= MAX_MULT ? r.ntmPe : null;
        const ps = r.ntmPs > 0 && r.ntmPs <= MAX_MULT ? r.ntmPs : null;
        const pb = r.pb > 0 && r.pb <= MAX_MULT ? r.pb : null;
        byDate[r.date] = { pe, ps, pb, close: r.close };
      });
      const dates = Object.keys(byDate).sort();
      const closeNow = dates.length ? byDate[dates[dates.length - 1]].close : null;
      const mcapNow = (fund && fund.mcap > 0) ? fund.mcap : null;
      // 流通市值（当前）：自由流通股本 × 拆股修正后的当前价；无流通数据为 null（退回总市值）
      const floatMcapNow = (fund && fund.floatShares > 0 && closeNow) ? fund.floatShares * closeNow : null;
      return (cache[m.code] = { q, fund, byDate, dates, closeNow, mcapNow, floatMcapNow, consensus, err: null });
    } catch (e) {
      return (cache[m.code] = { err: e.message || String(e) });
    }
  }

  /** 单一成分的原始权重：流通市值优先，无流通数据退回总市值，再退回价格相对权重 */
  function weightOf(c, v) {
    const base = c.floatMcapNow || c.mcapNow;
    if (base > 0 && c.closeNow) return base * (v.close / c.closeNow);
    return c.closeNow ? v.close / c.closeNow : null;
  }

  /** 整体法加权：逐日期对齐，权重按流通市值 + 单一上限封顶再分配 */
  function aggregate(members) {
    const keys = { pe: 'pe', ps: 'ps', pb: 'pb' };
    const t = current();
    const capBase = Math.max(members.length, (t && t.members.length) || 0);
    // 收集所有日期
    const allDates = new Set();
    members.forEach(m => { const c = cache[m.code]; if (c && !c.err) c.dates.forEach(d => allDates.add(d)); });
    const dates = Array.from(allDates).sort();
    const out = [];
    dates.forEach(date => {
      const row = { date, n: 0 };
      ['pe', 'ps', 'pb'].forEach(k => {
        const ws = [], mults = [];
        members.forEach(m => {
          const c = cache[m.code]; if (!c || c.err) return;
          const v = c.byDate[date]; if (!v) return;
          const mult = v[keys[k]];
          if (!(mult > 0) || mult > MAX_MULT) return;
          const w = weightOf(c, v);
          if (!(w > 0)) return;
          ws.push(w); mults.push(mult);
        });
        if (k === 'pe') row.n = ws.length;
        if (!ws.length) { row[k] = null; return; }
        // 上限按主题成分数取档；若当日可用成分太少导致上限不可行，放宽到 1/n
        const cap = Math.max(capFor(capBase), 1 / ws.length);
        const f = capWeights(ws, cap);
        if (!f) { row[k] = null; return; }
        let sumW = 0, sumWM = 0;
        f.forEach((fi, i) => { sumW += fi; sumWM += fi / mults[i]; });
        row[k] = sumWM > 0 ? sumW / sumWM : null;
      });
      out.push(row);
    });
    return out;
  }

  async function recompute() {
    const t = current(); if (!t) return;
    const my = ++token;
    loading = true;
    renderMeta('计算中…');
    renderTable();
    try {
      await Promise.all(t.members.map(m => loadMember(m)));
      if (my !== token) return;
      series = aggregate(t.members);
      renderTable();
      renderMeta();
      syncRange();
      renderChart();
      updateKpis();
    } catch (e) {
      renderMeta('计算失败：' + (e.message || e));
    } finally {
      if (my === token) loading = false;
    }
  }

  function renderMeta(extra) {
    const t = current(); if (!t) return;
    const el = $('#themeMeta'); if (!el) return;
    const ok = t.members.filter(m => cache[m.code] && !cache[m.code].err).length;
    el.textContent = extra || `${t.members.length} 只成分 · ${ok} 只数据可用 · ${ui.mkt} · 流通市值加权 · 单一上限 ${capPct(capFor(t.members.length))}`;
    $('#themeTitle').textContent = t.name;
    $('#themeBadge').textContent = { A: 'A股', HK: '港股', US: '美股' }[t.mkt] || '';
    $('#themeChartTitle').textContent = t.name + ' · 主题估值带';
  }

  function renderTable() {
    const t = current(); const body = $('#themeBody'); if (!t || !body) return;
    if (!t.members.length) { body.innerHTML = '<tr><td colspan="12" class="loading">尚无成分，请在上方批量添加</td></tr>'; return; }
    const fmtCap = v => (v / 1e8 >= 10000 ? (v / 1e12).toFixed(2) + '万亿' : (v / 1e8).toFixed(0) + '亿');
    body.innerHTML = t.members.map((m, i) => {
      const c = cache[m.code];
      const q = c && c.q;
      const last = c && c.dates && c.dates.length ? c.byDate[c.dates[c.dates.length - 1]] : null;
      const st = c ? (c.err ? `<span class="state-warn" title="${esc(c.err)}">数据不足</span>`
        : c.consensus ? `<span class="state-warn" title="东财无该股财报：估值分母为当前一致预期近似，历史带只反映价格变化">共识近似</span>`
        : `<span class="state-ok">正常</span>`) : '<span class="state-warn">待加载</span>';
      const px = q && q.price != null ? fmtM(q.price) : '—';
      const mc = c && c.mcapNow ? fmtCap(c.mcapNow) : '—';
      const fc = c && c.floatMcapNow ? fmtCap(c.floatMcapNow) : (c && !c.err && c.mcapNow ? '<span title="无流通股本数据，按总市值加权">≈' + fmtCap(c.mcapNow) + '</span>' : '—');
      return `<tr>
        <td class="num">${i + 1}</td>
        <td class="mono">${esc(m.code)}</td>
        <td class="tagcell"><span class="tagcell" data-tag="${esc(m.code)}">${esc(m.tag)}</span></td>
        <td class="num">${px}</td><td class="num">${mc}</td><td class="num">${fc}</td>
        <td class="num">—</td>
        <td class="num">${last && last.pe ? fmtM(last.pe) + 'x' : '—'}</td>
        <td class="num">${last && last.ps ? fmtM(last.ps) + 'x' : '—'}</td>
        <td class="num">${last && last.pb ? fmtM(last.pb) + 'x' : '—'}</td>
        <td class="num">${st}</td>
        <td><span class="row-actions">
          <button class="btn sm" data-edit="${esc(m.code)}">改名</button>
          <button class="btn sm danger" data-del="${esc(m.code)}">删</button>
        </span></td>
      </tr>`;
    }).join('');
    // 权重：当前流通市值（无则总市值），按主题单一上限封顶再分配
    const t2 = current();
    const raw = t2.members.map(m => { const c = cache[m.code]; return (c && !c.err) ? (c.floatMcapNow || c.mcapNow || 0) : 0; });
    const cap = capFor(t2.members.length);
    const f = capWeights(raw, cap);
    if (f) {
      body.querySelectorAll('tr').forEach((tr, i) => {
        const cell = tr.children[6];
        if (!cell) return;
        if (raw[i] > 0) {
          const capped = f[i] >= cap - 1e-9 && raw[i] / raw.reduce((s, v) => s + v, 0) > cap + 1e-6;
          cell.innerHTML = (f[i] * 100).toFixed(1) + '%' + (capped ? ' <span style="color:#a3322b" title="触及单一权重上限 ' + capPct(cap) + '，超出部分已按比例再分配">*</span>' : '');
        } else cell.textContent = '—';
      });
    }
    $$('#themeBody [data-edit]').forEach(b => b.onclick = () => {
      const m = t.members.find(x => x.code === b.dataset.edit); if (!m) return;
      const v = prompt('成分标签', m.tag);
      if (v != null) { m.tag = v.trim() || m.code; persist(); renderTable(); }
    });
    $$('#themeBody [data-del]').forEach(b => b.onclick = () => {
      t.members = t.members.filter(x => x.code !== b.dataset.del);
      persist(); renderTable(); renderMeta(); recompute();
    });
  }

  function visibleSeries() {
    if (!series || !series.length) return [];
    const last = series[series.length - 1].date;
    const s = pctDate(last, ui.rs), e = pctDate(last, ui.re);
    return series.filter(r => r.date >= s && r.date <= e);
  }
  function pctDate(lastDateStr, pct) {
    const last = new Date((lastDateStr || '').slice(0, 10) + 'T00:00:00Z');
    const y = SPAN_YEARS - (SPAN_YEARS * pct) / 100;
    return new Date(last.getTime() - y * 365.25 * 864e5).toISOString().slice(0, 10);
  }

  /**
   * 先归一化再按权重加权的股价走势：
   * 每只成分当日价 ÷ 该成分在区间首日（或前 5 个交易日内首个有效日）的价格，
   * 再按与估值相同的「当日流通市值 + 单一上限封顶」权重加权，区间起点=100。
   */
  function weightedPrice(rows) {
    if (!rows || rows.length < 2) return null;
    const t = current(); if (!t) return null;
    const capBase = t.members.length;
    const dates = rows.map(r => r.date);
    const headDates = dates.slice(0, 6);
    const baseClose = {};
    t.members.forEach(m => {
      const c = cache[m.code];
      if (!c || c.err) return;
      for (const hd of headDates) {
        if (c.byDate[hd] && c.byDate[hd].close > 0) { baseClose[m.code] = c.byDate[hd].close; break; }
      }
    });
    if (!Object.keys(baseClose).length) return null;
    const out = [];
    dates.forEach(date => {
      const ws = [], norms = [];
      t.members.forEach(m => {
        const c = cache[m.code]; if (!c || c.err || !(m.code in baseClose)) return;
        const v = c.byDate[date]; if (!v || !(v.close > 0)) return;
        const w = weightOf(c, v); if (!(w > 0)) return;
        ws.push(w); norms.push(v.close / baseClose[m.code]);
      });
      if (!ws.length) { out.push(null); return; }
      const cap = Math.max(capFor(capBase), 1 / ws.length);
      const f = capWeights(ws, cap); if (!f) { out.push(null); return; }
      let sum = 0;
      f.forEach((fi, i) => { sum += fi * norms[i]; });
      out.push(+(sum * 100).toFixed(3));
    });
    return out;
  }

  function stat(rows, key) {
    const validPts = rows.map(r => r[key]).filter(v => v != null && v > 0 && isFinite(v));
    if (validPts.length < 16) return null;
    const last = validPts[validPts.length - 1];
    // 与个股看板一致：排除最新一点后计算历史分位数与均值/标准差
    const vals = validPts.slice(0, validPts.length - 1).sort((a, b) => a - b);
    const n = vals.length;
    const mean = vals.reduce((s, v) => s + v, 0) / n;
    const std = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / n);
    const q = p => { const i = (n - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return lo === hi ? vals[lo] : vals[lo] + (vals[hi] - vals[lo]) * (i - lo); };
    return {
      n, mean, std,
      cur: last > 0 ? last : null,
      z: last > 0 && std > 0 ? (last - mean) / std : null,
      pct: last > 0 ? Math.round(vals.filter(v => v <= last).length / n * 100) : null,
      p10: q(.1), p25: q(.25), p50: q(.5), p75: q(.75), p90: q(.9),
    };
  }

  function updateKpis() {
    const rows = visibleSeries();
    const pe = stat(rows, 'pe'), ps = stat(rows, 'ps'), pb = stat(rows, 'pb');
    const set = (id, v) => { const e = $('#' + id); if (e) e.textContent = v; };
    set('tPe', pe && pe.cur ? fmtM(pe.cur) + 'x' : '—');
    set('tPs', ps && ps.cur ? fmtM(ps.cur) + 'x' : '—');
    set('tPb', pb && pb.cur ? fmtM(pb.cur) + 'x' : '—');
    set('tPePct', pe && pe.pct != null ? 'P' + pe.pct : '—');
    set('tPsPct', ps && ps.pct != null ? 'P' + ps.pct : '—');
    const kp = $('#tPePctK'), ks = $('#tPsPctK');
    if (kp) kp.firstChild.textContent = 'P/E 区间分位 ';
    if (ks) ks.firstChild.textContent = 'P/S 区间分位 ';
    const tint = (id, p) => { const e = $('#' + id); if (e) e.style.color = p == null ? 'var(--ink)' : p <= 30 ? 'var(--short)' : p >= 70 ? 'var(--long)' : 'var(--ink)'; };
    tint('tPePct', pe && pe.pct); tint('tPsPct', ps && ps.pct);
  }

  function renderChart() {
    const el = $('#themeChart'); if (!el) return;
    if (!chart) chart = echarts.init(el, null, { renderer: 'canvas' });
    const rows = visibleSeries();
    const key = ui.metric;
    const st = stat(rows, key);
    if (!st) {
      chart.setOption({ animation: false, graphic: [{ type: 'text', left: 'center', top: 'middle', style: { text: '所选区间数据不足，无法计算主题估值带', fill: '#9aa4ae', fontSize: 13 } }], xAxis: { show: false }, yAxis: { show: false }, series: [] }, true);
      $('#themeBandLegend').textContent = '';
      return;
    }
    const dk = document.documentElement.getAttribute('data-theme') === 'dark';
    const tipBg = dk ? 'rgba(24,31,38,.96)' : 'rgba(255,255,255,.97)';
    const tipBorder = dk ? '#2b3541' : '#e3e6ea';
    const tipText = dk ? '#e6edf3' : '#101418';
    const axisLine = dk ? '#334150' : '#cbd2d9';
    const axisText = dk ? '#8b98a6' : '#6b7580';
    const splitLine = dk ? '#232c36' : '#f0f2f5';
    const dates = rows.map(r => r.date);
    // 保留 null 为断点，绝不再用 (r[key] || 0) 把缺失日画成 0x 尖刺！
    const val = rows.map(r => (r[key] != null && r[key] > 0 && isFinite(r[key])) ? +r[key].toFixed(3) : null);
    const validVals = val.filter(v => v != null);
    const px = ui.pxOn ? weightedPrice(rows) : null;
    const sgLo = Math.max(0, st.mean - st.std), sgHi = st.mean + st.std;
    const sg = ui.sigma && st.std > 0 ? [sgLo, sgHi] : [];
    const rawLo = Math.min(st.p10, st.cur, ...validVals, ...sg);
    const rawHi = Math.max(st.p90, st.cur, ...validVals, ...sg);
    const pad = Math.max((rawHi - rawLo) * 0.06, Math.abs(rawHi) * 0.01, 1e-6);
    const sc = niceScale(rawLo - pad, rawHi + pad);
    const unit = 'x';
    const area = (lo, hi, color) => [{ yAxis: +lo.toFixed(4), itemStyle: { color } }, { yAxis: +hi.toFixed(4) }];
    const label = { pe: 'NTM PE', ps: 'NTM PS', pb: 'PB' }[key];
    const refLine = (y, nm, col, w, t) => ({
      yAxis: +y.toFixed(4), name: nm,
      lineStyle: { color: col, width: w || 1, type: t || 'dotted' },
      label: { show: true, formatter: `${nm} ${fmtM(y)}${unit}`, position: 'insideEndTop', color: col, fontSize: 9.5 },
    });

    $('#themeBandTitle').textContent = (current()?.name || '主题') + ' · ' + label + ' 估值带'
      + `（${dates[0].slice(0, 7)} ~ ${dates[dates.length - 1].slice(0, 7)}）`;
    const lastN = rows[rows.length - 1].n || rows[0].n;
    $('#themeBandLegend').innerHTML = `
      <span><i style="background:#c8322b"></i>当前 ${fmtM(st.cur)}${unit} · P${st.pct}</span>
      <span>P90 ${fmtM(st.p90)}${unit}</span><span>P75 ${fmtM(st.p75)}${unit}</span><span>P50 ${fmtM(st.p50)}${unit}</span><span>P25 ${fmtM(st.p25)}${unit}</span><span>P10 ${fmtM(st.p10)}${unit}</span>
      ${ui.sigma && st.std > 0 ? `<span style="color:#a3322b">μ±σ ${fmtM(sgLo)}~${fmtM(sgHi)}${unit} · 当前 ${st.z >= 0 ? '+' : ''}${st.z.toFixed(2)}σ</span>` : ''}
      ${px ? `<span><i style="background:#2b5f8a"></i>加权股价（右轴，起点100）当前 ${fmtM(px[px.length - 1])}</span>` : ''}
      <span style="color:#9aa4ae">${st.n} 个交易日 · ${lastN} 只成分</span>`;

    chart.setOption({
      animation: false,
      grid: { left: 52, right: px ? 58 : 26, top: 24, bottom: 34 },
      dataZoom: [{ type: 'inside', xAxisIndex: 0, filterMode: 'none' }],
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'cross', label: { backgroundColor: '#6b7580' } },
        backgroundColor: tipBg, borderColor: tipBorder, borderWidth: 1,
        textStyle: { color: tipText, fontSize: 12 },
        formatter: params => {
          if (!params.length) return '';
          const i = params[0].dataIndex;
          let s = `<b>${dates[i]}</b><br/>${label}: <b>${val[i] != null ? fmtM(val[i]) + unit : '—'}</b><br/>`;
          if (ui.sigma && st.std > 0 && val[i] != null) {
            const z = (val[i] - st.mean) / st.std;
            s += `<span style="color:#c8322b">当前估值 ${z >= 0 ? '+' : ''}${z.toFixed(2)}σ（均值 ${fmtM(st.mean)}${unit}）</span><br/>`;
          }
          if (px && px[i] != null) {
            s += `<span style="color:${dk ? '#6fa8d6' : '#2b5f8a'}">加权股价: <b>${fmtM(px[i])}</b>（起点100）</span>`;
          }
          return s;
        },
      },
      xAxis: {
        type: 'category', data: dates, boundaryGap: false,
        axisLine: { lineStyle: { color: axisLine } },
        axisLabel: { color: axisText, fontSize: 10, hideOverlap: true, interval: Math.max(0, Math.floor(dates.length / 8)), formatter: v => dates.length > 500 ? String(v).slice(2, 7) : v },
        splitLine: { show: false },
      },
      yAxis: [
        {
          type: 'value', scale: true, min: sc.min, max: sc.max, interval: sc.step,
          axisLabel: { color: dk ? '#e0534b' : '#c8322b', fontSize: 10, formatter: v => fmtM(v) + unit },
          splitLine: { lineStyle: { color: splitLine } }, axisLine: { show: false }, axisTick: { show: false },
        },
        ...(px ? [{
          type: 'value', scale: true, position: 'right',
          axisLabel: { color: dk ? '#6fa8d6' : '#2b5f8a', fontSize: 10, formatter: v => Math.round(v) },
          splitLine: { show: false }, axisLine: { show: false }, axisTick: { show: false },
        }] : []),
      ],
      series: [{
        name: label, type: 'line', symbol: 'none', smooth: true, connectNulls: true, data: val, z: 2,
        lineStyle: { color: dk ? '#e0534b' : '#c8322b', width: 2 },
        markArea: {
          silent: true,
          data: [
            area(st.p25, st.p75, dk ? 'rgba(224,83,75,.07)' : 'rgba(200,50,43,.04)'),
            ...(ui.sigma && st.std > 0 ? [area(sgLo, sgHi, dk ? 'rgba(224,83,75,.09)' : 'rgba(200,50,43,.06)')] : []),
          ],
        },
        markLine: {
          silent: true, symbol: 'none',
          data: [
            refLine(st.p90, 'P90', 'rgba(200,50,43,.52)', 1, 'dotted'),
            refLine(st.p50, 'P50', axisText, 1.25, 'dashed'),
            refLine(st.p10, 'P10', 'rgba(31,138,95,.55)', 1, 'dotted'),
            ...(ui.sigma && st.std > 0 ? [
              { yAxis: +sgHi.toFixed(4), lineStyle: { color: 'rgba(200,50,43,.55)', width: 1.2, type: 'dashed' }, label: { show: true, formatter: '+1σ', position: 'insideStartTop', color: '#c8322b', fontSize: 10 } },
              { yAxis: +sgLo.toFixed(4), lineStyle: { color: 'rgba(200,50,43,.55)', width: 1.2, type: 'dashed' }, label: { show: true, formatter: '-1σ', position: 'insideStartBottom', color: '#c8322b', fontSize: 10 } },
            ] : []),
          ],
        },
      },
      ...(px ? [{
        name: '加权股价', type: 'line', yAxisIndex: 1, symbol: 'none', smooth: true, connectNulls: true, data: px, z: 1,
        lineStyle: { color: dk ? '#6fa8d6' : '#2b5f8a', width: 1.6, opacity: 0.9 },
        markLine: {
          silent: true, symbol: 'none',
          data: [{ yAxis: 100, lineStyle: { color: 'rgba(43,95,138,.4)', width: 1, type: 'dashed' }, label: { show: true, formatter: '100', position: 'insideEndTop', color: dk ? '#6fa8d6' : '#2b5f8a', fontSize: 10 } }],
        },
      }] : []),
      ],
    }, true);
  }

  function niceScale(lo, hi) {
    const span = Math.max(hi - lo, 1e-6), step0 = span / 5;
    const p10 = Math.pow(10, Math.floor(Math.log10(step0))), n = step0 / p10;
    const step = (n <= 1.2 ? 1 : n <= 2.2 ? 2 : n <= 3 ? 2.5 : n <= 6 ? 5 : 10) * p10;
    return { min: +(Math.floor(lo / step) * step).toFixed(6), max: +(Math.ceil(hi / step) * step).toFixed(6), step: +step.toFixed(6) };
  }

  /** 清空成分内存缓存并重算（供页头「更新」按钮在主题视图下调用） */
  function refresh() {
    cache = {};
    series = null;
    return recompute();
  }

  // 只读调试钩子：供自动化回归检查成分缓存与加权序列
  return {
    init, onShow, refresh, getState, setState,
    debug: () => ({
      ui: JSON.parse(JSON.stringify(ui)),
      cache: Object.keys(cache).reduce((o, k) => {
        const c = cache[k];
        let jumps = 0;
        if (c && c.dates) {
          for (let i = 1; i < c.dates.length; i++) {
            const a = c.byDate[c.dates[i - 1]].close, b = c.byDate[c.dates[i]].close;
            if (a && b && (b / a > 1.8 || b / a < 0.55)) jumps++;
          }
        }
        o[k] = { err: c.err, n: c.dates ? c.dates.length : 0, mcapNow: c.mcapNow, floatMcapNow: c.floatMcapNow, consensus: c.consensus, jumps };
        return o;
      }, {}),
      seriesLen: series ? series.length : 0,
    }),
  };
})();
