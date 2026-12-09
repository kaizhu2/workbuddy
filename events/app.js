/* 事件驱动股价分析 - 交互逻辑 */
(function () {
  "use strict";
  const D = window.EVENT_DATA;
  const $ = id => document.getElementById(id);
  if (!D) { console.error('data not loaded'); return; }

  const UP = '#c8322b', DOWN = '#1f8a5f', BLUE = '#2b5f8a', PURPLE = '#5b4a8a', GOLD = '#a9812f';
  const MKT_NAME = { a: 'A股', hk: '港股', us: '美股' };
  const fmt = (v, d = 1) => (v == null || isNaN(v)) ? '—' : Number(v).toFixed(d);

  // 事件标签配色
  const EV_COLOR = {
    'IPO':'#c8322b', '入通':'#1f5fa8', '老股东解禁':'#b56500', 'IPO基石解禁':'#8a5fc0',
    '合股拆股':'#5b4a8a', '宣布特殊股息':'#a9812f', '派发特殊股息':'#a9812f',
    '派息':'#1a7a46', '业绩':'#2b6e7a', '指定日期':'#5b6470'
  };
  const EV_CLASS = {
    'IPO':'t-red','入通':'t-blu','老股东解禁':'t-org','IPO基石解禁':'t-pur',
    '合股拆股':'t-pur','宣布特殊股息':'t-org','派发特殊股息':'t-org',
    '派息':'t-grn','业绩':'t-blu','指定日期':'t-gry'
  };

  // ---------- 状态 ----------
  let curType = 'IPO';
  let curCode = null, curName = null, curMkt = null;
  let curEvents = [];       // 当前标的当前事件类型下的事件
  let curIdx = 0;           // 当前事件索引
  let stockChart = null, researchChart = null;
  let KL_CACHE = {};        // 行情缓存
  let seq = 0;

  // ---------- KPI / 关键发现 ----------
  function renderKPI() {
    const ev = D.events || {};
    let nStocks = Object.keys(ev).length, nEvents = 0;
    const typeCnt = {};
    Object.values(ev).forEach(v => (v.ev || []).forEach(e => {
      nEvents++; typeCnt[e.t] = (typeCnt[e.t] || 0) + 1;
    }));
    const nTypes = (D.types || []).filter(t => typeCnt[t]).length;
    const kpis = [
      { k: '覆盖标的', v: nStocks.toLocaleString(), s: 'A股 / 港股 / 美股', cls: 'bl' },
      { k: '事件记录', v: nEvents.toLocaleString(), s: '近5年事件样本', cls: 'hl' },
      { k: '事件大类', v: nTypes, s: '可切换分析', cls: '' },
      { k: '入通样本', v: (D.curves && D.curves['入通'] && D.curves['入通'].all && D.curves['入通'].all.n) || 0, s: '事件研究等权样本', cls: 'bl' },
      { k: '统计窗口', v: '−30 / +60', s: '交易日 · 事件日=0', cls: '' },
    ];
    $('kpis').innerHTML = kpis.map(x => `<div class="kpi ${x.cls}"><div class="k">${x.k}</div><div class="v num">${x.v}</div><div class="s">${x.s}</div></div>`).join('');
    $('asof').textContent = D.asof || '—';
    $('keyFind').innerHTML = '<b>使用说明：</b>输入代码 → 选择事件标签 → 生成走势。每个事件的<b>解读</b>说明事件含义与历史规律；重复事件用下拉框切换。下方「近5年事件平均走势研究」按<b>事件大类 + 细分类型</b>展示等权重平均累计涨跌幅，点击标签即可切换（如入通可分为 IPO新股入通 / 老股-市值上涨纳入 / AH上市入通 / 美股双重上市入通）。';
  }

  // ---------- 渲染事件大类标签 ----------
  function renderEvTypes() {
    const ev = D.events || {};
    const typeCnt = {};
    Object.values(ev).forEach(v => (v.ev || []).forEach(e => { typeCnt[e.t] = (typeCnt[e.t] || 0) + 1; }));
    const types = (D.types || []).slice();
    $('evTypeTabs').innerHTML = types.map(t => {
      const c = typeCnt[t] || 0;
      return `<button class="etype ${t === curType ? 'on' : ''}" data-type="${t}">${t}<span class="n">${c}</span></button>`;
    }).join('');
    $('evTypeTabs').querySelectorAll('.etype').forEach(b => {
      b.onclick = () => {
        curType = b.dataset.type;
        $('evTypeTabs').querySelectorAll('.etype').forEach(x => x.classList.remove('on'));
        b.classList.add('on');
        $('dateInputRow').style.display = curType === '指定日期' ? 'flex' : 'none';
        if (curCode) updateEventSwitch();
        renderResearch();
      };
    });
  }

  // ---------- 代码解析 / 联想 ----------
  const NAMES = D.names || {}, MARKETS = D.markets || {};
  function resolveCode(q) {
    q = String(q || '').trim().toUpperCase();
    if (!q) return null;
    if (/^\d{6}$/.test(q)) return q;
    if (/^\d{5}$/.test(q)) return q;
    if (/^\d{1,4}$/.test(q)) return q.padStart(5, '0'); // 港股默认补5位
    if (/^[A-Z.\-]{1,10}$/.test(q)) return q;
    // 名称搜索
    for (const [c, n] of Object.entries(NAMES)) if (n === q) return c;
    return null;
  }
  function marketOf(code) {
    if (MARKETS[code]) return MARKETS[code];
    if (/^\d{6}$/.test(code)) return 'a';
    if (/^\d{5}$/.test(code)) return 'hk';
    return 'us';
  }
  function suggest(q) {
    q = String(q || '').trim().toLowerCase();
    const box = $('skSuggest');
    if (!q) { box.classList.remove('on'); return; }
    let opts = [];
    const codes = Object.keys(NAMES);
    for (const c of codes) {
      const n = NAMES[c] || '';
      if (c.toLowerCase().indexOf(q) >= 0 || n.toLowerCase().indexOf(q) >= 0) {
        opts.push({ c, n });
        if (opts.length >= 12) break;
      }
    }
    if (!opts.length) { box.classList.remove('on'); return; }
    box.innerHTML = opts.map(o => `<div class="opt" data-code="${o.c}"><span>${o.n || '—'} <span class="m">${MKT_NAME[marketOf(o.c)] || ''}</span></span><span class="c">${o.c}</span></div>`).join('');
    box.classList.add('on');
    box.querySelectorAll('.opt').forEach(el => {
      el.onclick = () => { $('skInput').value = el.dataset.code; box.classList.remove('on'); doLookup(); };
    });
  }

  // ---------- 行情抓取 (JSONP + fetch) ----------
  function jsonp(url, param, timeout) {
    return new Promise((res, rej) => {
      const v = '__evjp' + (++seq);
      const s = document.createElement('script');
      const t = setTimeout(() => { done(); rej(new Error('timeout')); }, timeout || 12000);
      function done() { clearTimeout(t); s.remove(); try { delete window[v]; } catch (e) { window[v] = undefined; } }
      s.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + param + '=' + v;
      s.onload = () => { const d = window[v]; done(); d ? res(d) : rej(new Error('empty')); };
      s.onerror = () => { done(); rej(new Error('net')); };
      document.head.appendChild(s);
    });
  }
  function jsonpCall(url, param, timeout) {
    return new Promise((res, rej) => {
      const v = '__evcall' + (++seq);
      const s = document.createElement('script');
      const t = setTimeout(() => { done(); rej(new Error('timeout')); }, timeout || 12000);
      function done() { clearTimeout(t); s.remove(); try { delete window[v]; } catch (e) { window[v] = undefined; } }
      window[v] = function (d) { done(); d ? res(d) : rej(new Error('empty')); };
      s.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + param + '=' + v;
      s.onerror = () => { done(); rej(new Error('net')); };
      document.head.appendChild(s);
    });
  }
  async function getJSON(url) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 11000);
    try {
      const r = await fetch(url, { signal: ctl.signal });
      const txt = await r.text();
      return JSON.parse(txt.replace(/^[^\{]*/, ''));
    } finally { clearTimeout(t); }
  }
  const KL_HOSTS = [
    'https://ifzq.gtimg.cn/appstock/app/{ep}/get?param={p}',
    'https://proxy.finance.qq.com/ifzqgtimg/appstock/app/{ep}/get?param={p}',
    'https://web.ifzq.gtimg.cn/appstock/app/{ep}/get?param={p}'
  ];
  async function qqKline(ep, param) {
    for (const h of KL_HOSTS) {
      const url = h.replace('{ep}', ep).replace('{p}', encodeURIComponent(param));
      try { const d = await getJSON(url); if (d && d.code === 0) return d; } catch (e) {}
      try { const d = await jsonp(url, '_var', 9000); if (d && d.code === 0) return d; } catch (e) {}
    }
    return null;
  }
  function pickRows(d, sym) {
    const o = (d && d.data && d.data[sym]) || {};
    const arr = o.qfqday || o.day || [];
    return arr.filter(a => /^\d{4}-\d{2}-\d{2}$/.test(a[0]) && isFinite(+a[2]))
              .map(a => [a[0], +a[2], +a[5] || 0]);
  }
  async function emKlineOne(secid) {
    const url = 'https://push2his.eastmoney.com/api/qt/stock/kline/get' +
      '?secid=' + secid + '&klt=101&fqt=1&fields1=f1,f2,f3,f4,f5,f6' +
      '&fields2=f51,f52,f53,f54,f55,f56,f57,f58&beg=0&end=20500101&lmt=1500';
    try {
      const d = await jsonpCall(url, 'cb', 9000);
      const kl = (d && d.data && d.data.klines) || [];
      if (kl.length) {
        return kl.map(s => { const p = s.split(','); return [p[0], +p[2], +p[5] || 0]; })
                 .filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r[0]) && isFinite(r[1]));
      }
    } catch (e) {}
    return null;
  }
  async function emKline(mkt, code) {
    if (mkt === 'us') {
      for (const pfx of ['105', '106', '107']) {
        const rows = await emKlineOne(pfx + '.' + code);
        if (rows && rows.length) return rows;
      }
      return null;
    }
    const sid = mkt === 'hk' ? '116.' + code : (code[0] === '6' ? '1.' : '0.') + code;
    return emKlineOne(sid);
  }
  async function fetchKline(mkt, code) {
    const key = mkt + ':' + code;
    if (KL_CACHE[key]) return KL_CACHE[key];
    let rows = null;
    // 优先东财前复权
    rows = await emKline(mkt, code);
    // 兜底腾讯
    if (!rows || !rows.length) {
      if (mkt === 'a') {
        const d = await qqKline('kline', (code[0] === '6' ? 'sh' : 'sz') + code + ',day,,,1500');
        if (d) rows = pickRows(d, (code[0] === '6' ? 'sh' : 'sz') + code);
      } else if (mkt === 'hk') {
        const d = await qqKline('fqkline', 'hk' + code + ',day,,,1500,qfq');
        if (d) rows = pickRows(d, 'hk' + code);
      } else {
        for (const suf of ['.OQ', '.N', '.A']) {
          const d = await qqKline('uskline', 'us' + code + suf + ',day,,,1500');
          if (d) { rows = pickRows(d, 'us' + code + suf); if (rows && rows.length) break; }
        }
      }
    }
    KL_CACHE[key] = rows && rows.length ? rows : null;
    return KL_CACHE[key];
  }

  // ---------- 查询 ----------
  async function doLookup() {
    const code = resolveCode($('skInput').value);
    if (!code) { $('skOut').innerHTML = '<div class="empty">未识别该代码，请输入 A股6位 / 港股5位 / 美股代码，或股票名称。</div>'; return; }
    curCode = code;
    curName = NAMES[code] || code;
    curMkt = marketOf(code);
    $('skOut').innerHTML = '<div class="sk-loading">正在加载 ' + esc(code) + ' 近5年行情并生成走势…</div>';
    $('evSwitch').style.display = 'none';
    $('evDetail').style.display = 'none';
    $('evTableWrap').style.display = 'none';
    const rows = await fetchKline(curMkt, code);
    if (curCode !== code) return;
    if (!rows || !rows.length) {
      $('skOut').innerHTML = '<div class="empty">未获取到 ' + esc(code) + ' 的行情数据（行情源超时或代码有误），请稍后重试或换一个代码。</div>';
      return;
    }
    KL_CACHE[curMkt + ':' + code] = rows;
    updateEventSwitch();
    renderEventTable();
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

  function getEventsForType() {
    if (curType === '指定日期') {
      const d = $('customDate').value || '2025-01-01';
      return [{ d, t: '指定日期', st: '自定义事件点', desc: '用户指定的观察日期' }];
    }
    const node = (D.events || {})[curCode];
    let evs = node ? (node.ev || []).filter(e => e.t === curType) : [];
    return evs.slice().sort((a, b) => (a.d < b.d ? -1 : 1));
  }

  function updateEventSwitch() {
    curEvents = getEventsForType();
    // 显示事件表（全部事件）
    renderEventTable();
    if (!curEvents.length) {
      $('evSwitch').style.display = 'none';
      $('evDetail').style.display = 'none';
      const rows = KL_CACHE[curMkt + ':' + curCode] || [];
      drawStock(curCode, curName, rows, []);
      return;
    }
    if (curIdx >= curEvents.length) curIdx = 0;
    $('evSwitch').style.display = 'flex';
    $('evCount').textContent = curEvents.length;
    $('evSelect').innerHTML = curEvents.map((e, i) =>
      `<option value="${i}">${i + 1}. ${e.d} · ${e.st}</option>`).join('');
    $('evSelect').value = curIdx;
    renderEventDetail();
    const rows = KL_CACHE[curMkt + ':' + curCode] || [];
    drawStock(curCode, curName, rows, curEvents);
  }

  function renderEventDetail() {
    const e = curEvents[curIdx];
    if (!e) { $('evDetail').style.display = 'none'; return; }
    $('evDetail').style.display = 'block';
    const analysis = (D.analysis || {})[curType] || '';
    const x = e.x || {};
    let extra = '';
    if (x.pre != null) extra += `　事件前30日 <b class="${x.pre >= 0 ? 'up' : 'down'}">${x.pre > 0 ? '+' : ''}${x.pre}%</b>`;
    if (x.post != null) extra += `　后60日 <b class="${x.post >= 0 ? 'up' : 'down'}">${x.post > 0 ? '+' : ''}${x.post}%</b>`;
    if (x.sh != null) extra += `　解禁股数 ${fmt(x.sh, 0)}万股`;
    if (x.mc != null) extra += `　市值 ${fmt(x.mc / 10000, 1)}亿`;
    $('evDetail').innerHTML =
      `<div class="ed-h">${esc(e.d)} <span class="ed-tag">${esc(curType)} · ${esc(e.st)}</span></div>` +
      `<div>${esc(e.desc || '')}${extra}</div>` +
      `<div style="margin-top:7px;padding-top:7px;border-top:1px dashed var(--line2)"><b>解读：</b>${esc(analysis)}</div>`;
  }

  function renderEventTable() {
    const node = (D.events || {})[curCode];
    const all = node ? (node.ev || []).slice().sort((a, b) => (a.d < b.d ? -1 : 1)) : [];
    if (!all.length) { $('evTableWrap').style.display = 'none'; return; }
    $('evTableWrap').style.display = 'block';
    $('evTable').innerHTML = '<table><thead><tr><th>日期</th><th>事件大类</th><th>细分类型</th><th>说明</th></tr></thead><tbody>' +
      all.map(e => {
        const cls = EV_CLASS[e.t] || 't-gry';
        const on = e.t === curType ? ' style="background:#f0f6fc"' : '';
        return `<tr${on}><td class="num">${e.d}</td><td><span class="tag ${cls}">${esc(e.t)}</span></td><td>${esc(e.st)}</td><td class="dim">${esc(e.desc || '')}</td></tr>`;
      }).join('') + '</tbody></table>';
  }

  // ---------- 个股走势图 ----------
  function drawStock(code, name, rows, events) {
    const out = $('skOut');
    const dates = rows.map(r => r[0]);
    const closes = rows.map(r => +r[1]);
    const vols = rows.map(r => +r[2]);
    const colors = closes.map((c, i) => i === 0 ? (c >= closes[0] ? UP : DOWN) : (c >= closes[i - 1] ? UP : DOWN));
    const volData = vols.map((v, i) => ({ value: v, itemStyle: { color: colors[i] } }));

    // 事件日吸附到最近数据点
    const snap = ds => {
      if (dates.indexOf(ds) >= 0) return ds;
      const t0 = new Date(ds).getTime();
      let best = dates[0], bd = Infinity;
      for (const d of dates) { const diff = Math.abs(new Date(d).getTime() - t0); if (diff < bd) { bd = diff; best = d; } }
      return best;
    };
    const marks = events.map(e => {
      const sd = snap(e.d);
      const color = EV_COLOR[e.t] || '#888';
      return {
        xAxis: sd,
        lineStyle: { color, type: 'dashed', width: 1.6 },
        label: {
          formatter: `${e.t}\n${e.d}`, fontSize: 10, fontWeight: 'bold', color,
          position: 'insideEndTop', backgroundColor: 'rgba(255,255,255,.88)', padding: [3, 5], borderRadius: 3
        }
      };
    });
    const evtPoints = events.map(e => {
      const idx = dates.indexOf(snap(e.d));
      return idx >= 0 ? { coord: [idx, closes[idx]], value: '•', itemStyle: { color: EV_COLOR[e.t] || '#888' } } : null;
    }).filter(Boolean);

    const meta = `<div class="stock-meta"><span><b>${esc(name)}</b> (${esc(code)} · ${MKT_NAME[curMkt]})</span>` +
      `<span>数据区间 <b>${dates[0]}</b> ~ <b>${dates[dates.length - 1]}</b></span>` +
      `<span>共 <b>${rows.length}</b> 个交易日</span><span>当前事件 <b>${events.length}</b> 个</span></div>`;
    out.innerHTML = meta + '<div id="stockChart" class="stock-chart"></div>';
    if (stockChart) { stockChart.dispose(); stockChart = null; }
    stockChart = echarts.init($('stockChart'));
    const opt = {
      animation: true,
      tooltip: { trigger: 'axis', axisPointer: { type: 'cross' }, confine: true, formatter: p => {
        let h = `<b>${p[0].axisValue}</b><br>`;
        p.forEach(pi => { if (pi.seriesType === 'scatter') return; h += `${pi.marker}${pi.seriesName}: ${pi.value != null ? Number(pi.value).toLocaleString() : ''}<br>`; });
        return h;
      }},
      legend: { data: ['收盘价(前复权)', '成交量'], top: 0, textStyle: { fontSize: 11, color: '#6b7580' } },
      grid: [{ left: 58, right: 18, top: 28, height: '54%' }, { left: 58, right: 18, top: '72%', height: '18%' }],
      xAxis: [
        { type: 'category', data: dates, gridIndex: 0, axisLabel: { show: false }, axisLine: { lineStyle: { color: '#e3e6ea' } } },
        { type: 'category', data: dates, gridIndex: 1, axisLabel: { fontSize: 9, color: '#6b7580', formatter: v => v.slice(0, 7) }, axisLine: { lineStyle: { color: '#e3e6ea' } } }
      ],
      yAxis: [
        { scale: true, gridIndex: 0, axisLabel: { fontSize: 9, color: '#6b7580' }, splitLine: { lineStyle: { color: '#eef1f4' } } },
        { scale: true, gridIndex: 1, axisLabel: { fontSize: 9, color: '#6b7580', formatter: v => (v / 1e6).toFixed(1) + 'M' }, splitLine: { show: false } }
      ],
      dataZoom: [{ type: 'inside', xAxisIndex: [0, 1], start: 0, end: 100 }, { type: 'slider', xAxisIndex: [0, 1], bottom: 0, height: 16 }],
      series: [
        { name: '收盘价(前复权)', type: 'line', data: closes, xAxisIndex: 0, yAxisIndex: 0, showSymbol: false, smooth: true,
          lineStyle: { color: BLUE, width: 1.8 },
          areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: 'rgba(43,95,138,.22)' }, { offset: 1, color: 'rgba(43,95,138,0)' }]) },
          markLine: { silent: true, symbol: 'none', data: marks },
          markPoint: { symbol: 'circle', symbolSize: 22, data: evtPoints, label: { fontSize: 12, color: '#fff', fontWeight: 'bold' }, tooltip: { show: false } } },
        { name: '成交量', type: 'bar', data: volData, xAxisIndex: 1, yAxisIndex: 1 }
      ]
    };
    stockChart.setOption(opt);
    setTimeout(() => stockChart.resize(), 40);
  }

  // ---------- 平均走势研究 ----------
  function renderResearch() {
    const types = (D.types || []).slice();
    $('researchTabs').innerHTML = types.map(t =>
      `<button class="ctab ${t === curType ? 'on' : ''}" data-type="${t}">${t}</button>`).join('');
    $('researchTabs').querySelectorAll('.ctab').forEach(b => {
      b.onclick = () => {
        curType = b.dataset.type;
        $('researchTabs').querySelectorAll('.ctab').forEach(x => x.classList.remove('on'));
        b.classList.add('on');
        // 同步左侧标签
        $('evTypeTabs').querySelectorAll('.etype').forEach(x => x.classList.toggle('on', x.dataset.type === curType));
        $('dateInputRow').style.display = curType === '指定日期' ? 'flex' : 'none';
        if (curCode) updateEventSwitch();
        renderResearch();
      };
    });

    // 细分
    const grp = (D.curves || {})[curType];
    let subs = [];
    if (grp && grp.subs) subs = Object.keys(grp.subs);
    const allSubs = ['全部', ...subs];
    if (!researchSub || allSubs.indexOf(researchSub) < 0) researchSub = '全部';
    $('subTabs').innerHTML = allSubs.map(s =>
      `<button class="ctab ${s === researchSub ? 'on' : ''}" data-sub="${s}">${s}</button>`).join('');
    $('subTabs').querySelectorAll('.ctab').forEach(b => {
      b.onclick = () => { researchSub = b.dataset.sub; renderResearch(); };
    });

    const curve = researchSub === '全部' ? (grp && grp.all) : (grp && grp.subs && grp.subs[researchSub]);
    const analysis = (D.analysis || {})[curType] || '暂无分析。';
    $('researchAnalysis').innerHTML = `<h4>${esc(curType)} · ${esc(researchSub)} — 解读</h4>${esc(analysis)}`;
    const x = D.curveX || [];
    if (!curve || !curve.curve || !x.length) {
      $('researchMeta').textContent = '该细分暂无足够样本（需≥3只）。';
      if (researchChart) { researchChart.dispose(); researchChart = null; }
      $('researchChart').innerHTML = '<div class="empty">该细分暂无足够样本，试试其他细分类型。</div>';
      return;
    }
    const arr = curve.curve;
    const up = curType === '入通' && researchSub === '剔除港股通' ? DOWN : UP;
    const fmtPct = v => v == null ? '—' : `${v > 0 ? '+' : ''}${v}%`;
    const clsPct = v => v == null ? 'flat' : (v >= 0 ? 'up' : 'down');
    $('researchMeta').innerHTML = `样本 <b>${curve.n}</b> 只 · 事件日=0 · 前30日 <b class="${clsPct(arr[0])}">${fmtPct(arr[0])}</b> → 后60日 <b class="${clsPct(arr[arr.length - 1])}">${fmtPct(arr[arr.length - 1])}</b>`;
    if (researchChart) { researchChart.dispose(); researchChart = null; }
    researchChart = echarts.init($('researchChart'));
    researchChart.setOption({
      animation: true,
      grid: { left: 52, right: 20, top: 24, bottom: 34 },
      tooltip: { trigger: 'axis', formatter: p => `第 ${p[0].axisValue} 交易日<br><b>${p[0].value > 0 ? '+' : ''}${p[0].value}%</b>` },
      xAxis: { type: 'category', data: x, axisLabel: { fontSize: 9, color: '#6b7580', interval: 9, formatter: v => (v > 0 ? '+' : '') + v }, axisLine: { lineStyle: { color: '#e3e6ea' } } },
      yAxis: { type: 'value', axisLabel: { fontSize: 9, color: '#6b7580', formatter: v => v + '%' }, splitLine: { lineStyle: { color: '#eef1f4' } } },
      series: [{
        type: 'line', data: arr, showSymbol: false, smooth: true,
        lineStyle: { color: up, width: 2.2 },
        areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: up === DOWN ? 'rgba(31,138,95,.22)' : 'rgba(200,50,43,.22)' }, { offset: 1, color: 'rgba(255,255,255,0)' }]) },
        markLine: { silent: true, symbol: 'none', data: [{ xAxis: 30, lineStyle: { color: '#888', type: 'dashed', width: 1 }, label: { formatter: '事件日', fontSize: 10, color: '#666', position: 'insideEndTop' } }] },
        markPoint: { symbol: 'circle', symbolSize: 8, data: [
          { coord: [30, 0], itemStyle: { color: up }, label: { show: false } },
          { coord: [90, arr[90] || 0], itemStyle: { color: up }, label: { show: arr[90] != null, formatter: `${arr[90] || 0}%`, position: 'right', fontSize: 10, color: up, fontWeight: 'bold' } }
        ] }
      }]
    });
    setTimeout(() => researchChart && researchChart.resize(), 40);
  }
  let researchSub = '全部';

  // ---------- 事件绑定 ----------
  $('skInput').addEventListener('input', e => suggest(e.target.value));
  $('skInput').addEventListener('keydown', e => { if (e.key === 'Enter') doLookup(); });
  $('skBtn').onclick = doLookup;
  document.querySelectorAll('.chip[data-sk]').forEach(b => b.onclick = () => { $('skInput').value = b.dataset.sk; doLookup(); });
  document.addEventListener('click', e => { if (!e.target.closest('.sk-field')) $('skSuggest').classList.remove('on'); });

  $('evSelect').onchange = e => { curIdx = +e.target.value; renderEventDetail(); const rows = KL_CACHE[curMkt + ':' + curCode] || []; drawStock(curCode, curName, rows, curEvents); };
  $('evPrev').onclick = () => { if (!curEvents.length) return; curIdx = (curIdx - 1 + curEvents.length) % curEvents.length; $('evSelect').value = curIdx; $('evSelect').onchange(); };
  $('evNext').onclick = () => { if (!curEvents.length) return; curIdx = (curIdx + 1) % curEvents.length; $('evSelect').value = curIdx; $('evSelect').onchange(); };
  $('customDateBtn').onclick = () => { if (curCode) { const rows = KL_CACHE[curMkt + ':' + curCode] || []; if (rows.length) { curEvents = getEventsForType(); curIdx = 0; renderEventDetail(); drawStock(curCode, curName, rows, curEvents); } } };
  $('customDate').addEventListener('change', () => $('customDateBtn').click());

  window.addEventListener('resize', () => { if (stockChart) stockChart.resize(); if (researchChart) researchChart.resize(); });

  // ---------- init ----------
  renderKPI();
  renderEvTypes();
  renderResearch();
})();
