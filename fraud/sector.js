/* ============ GICS 行业 M-score 排行榜 ============
   静态数据 sector.json：11 个 GICS 一级行业，各 top5（M最高）+ bottom5（M最低）
   每只票附 12 季 M-score（标注报告期并对齐到统一季度轴）
   支持按市场（全部/A股/港股/美股）筛选
*/
let DATA = null;
let MKT_FILTER = 'ALL';
const THR = -1.78;

const $ = (s, el) => (el || document).querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 2) => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(d);
const MKT = { A: 'A股', HK: '港股', US: '美股' };
const mCls = (v) => v == null ? '' : (v > THR ? 'up' : 'down');

/* ---- 迷你趋势图：按该股自身季度序列画 SVG sparkline（浅色背景适配） ---- */
function sparkline(stock, wide) {
  const pts = stock.q || [];
  if (!pts.length) return '<span class="spark-empty">无季报数据</span>';
  const W = wide ? 240 : 132, H = wide ? 64 : 30, PAD = wide ? 6 : 3;
  const seq = pts.map(p => ({ ym: p.ym, m: p.mscore, rtype: p.rtype, label: p.label }))
                 .filter(d => d.m != null && isFinite(d.m));
  if (!seq.length) return '<span class="spark-empty">无有效 M-score</span>';
  const vals = seq.map(d => d.m);
  let lo = Math.min(...vals, THR), hi = Math.max(...vals, THR);
  if (hi - lo < 0.6) { const mid = (hi + lo) / 2; lo = mid - 0.3; hi = mid + 0.3; }
  const x = (i) => PAD + (W - 2 * PAD) * (seq.length === 1 ? 0.5 : i / (seq.length - 1));
  const y = (v) => PAD + (H - 2 * PAD) * (1 - (v - lo) / (hi - lo));
  const yThr = y(THR);
  let paths = '';
  const line = seq.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.m).toFixed(1)}`).join(' ');
  const area = line + ` L${x(seq.length - 1).toFixed(1)},${H - PAD} L${x(0).toFixed(1)},${H - PAD} Z`;
  paths += `<path d="${area}" fill="rgba(169,129,47,.10)"/>`;
  paths += `<path d="${line}" fill="none" stroke="#a9812f" stroke-width="${wide ? 2 : 1.6}" stroke-linejoin="round"/>`;
  paths += `<line x1="${PAD}" y1="${yThr.toFixed(1)}" x2="${W - PAD}" y2="${yThr.toFixed(1)}" stroke="#c9c2b4" stroke-width="1" stroke-dasharray="3 3"/>`;
  seq.forEach((d, i) => {
    const c = d.m > THR ? '#c8322b' : '#1f8a5f';
    paths += `<circle cx="${x(i).toFixed(1)}" cy="${y(d.m).toFixed(1)}" r="${wide ? 2.6 : 2}" fill="${c}"><title>${esc(d.label)} · ${esc(d.rtype)} · M ${fmt(d.m)}</title></circle>`;
  });
  const first = seq[0].label, last = seq[seq.length - 1].label;
  const cap = wide ? `<div class="sp-cap"><span>${esc(first)}</span><span>${esc(last)} · 共${seq.length}季</span></div>` : '';
  return `<div class="spark ${wide ? 'spark-wide' : ''}"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${paths}</svg>${cap}</div>`;
}

/* ---- 单只票行 ---- */
function stockRow(st, wide) {
  const nm = st.name || st.code;
  const shortHist = (st.q || []).length < 4;
  return `<div class="row-stock">
    <a class="rs-left" href="index.html?code=${encodeURIComponent(st.code)}" title="在筛查页分析 ${esc(nm)}">
      <span class="rs-name">${esc(nm)}${shortHist ? '<i class="new-tag">次新·历史短</i>' : ''}</span>
      <span class="rs-code">${esc(st.code)} <i class="mk ${st.market.toLowerCase()}">${MKT[st.market] || st.market}</i></span>
    </a>
    <div class="rs-mid">${sparkline(st, wide)}</div>
    <div class="rs-right"><span class="rs-m ${mCls(st.mscore)}">${fmt(st.mscore)}</span><span class="rs-y">${st.year}</span></div>
  </div>`;
}

/* ---- 按市场筛选 + 排序：在该行业榜单样本内取该市场 M 最高/最低各最多5只 ---- */
function filterArr(arr) {
  let a = (arr || []).filter(s => MKT_FILTER === 'ALL' || s.market === MKT_FILTER);
  return a;
}
function topOf(arr) { return filterArr(arr).slice().sort((x, y) => y.mscore - x.mscore).slice(0, 5); }
function botOf(arr) { return filterArr(arr).slice().sort((x, y) => x.mscore - y.mscore).slice(0, 5); }

/* ---- 一个 GICS 行业卡片 ---- */
function sectorCard(sec) {
  // sec.top / sec.bottom 是全市场榜单；合并去重后按市场筛选，再分别取最高/最低
  const all = [];
  const seen = new Set();
  [...(sec.top || []), ...(sec.bottom || [])].forEach(s => {
    if (!seen.has(s.code)) { seen.add(s.code); all.push(s); }
  });
  const top = topOf(all), bot = botOf(all);
  const tip = top.some(s => s.mscore > THR) ? '含越线个股' : '均在阈值下';
  const col = (arr, side) => arr.length ? arr.map(s => stockRow(s, false)).join('')
    : `<div class="col-empty">该市场无榜单样本</div>`;
  return `<section class="sec-card" id="sec-${esc(sec.en).replace(/\s/g, '')}">
    <div class="sec-head">
      <div><span class="sec-en">${esc(sec.en)}</span><h2>${esc(sec.zh)}</h2></div>
      <div class="sec-tag">${top.length + bot.length} 只样本</div>
    </div>
    <div class="sec-cols">
      <div class="sec-col danger">
        <div class="col-head"><span class="dot red"></span><b>M-score 最高 · 最可疑</b><span class="col-sub">${tip}</span></div>
        <div class="col-note">越靠上 M 越高，越可能存在盈余操纵迹象；只是统计信号，非造假认定。</div>
        ${col(top, 'top')}
      </div>
      <div class="sec-col safe">
        <div class="col-head"><span class="dot green"></span><b>M-score 最低 · 最干净</b><span class="col-sub">阈值下</span></div>
        <div class="col-note">M 越低越不像操纵；低 M 不等于没有风险，只是没触发该模型的异常。</div>
        ${col(bot, 'bot')}
      </div>
    </div>
  </section>`;
}

/* ---- 顶部说明 ---- */
function intro() {
  return `<section class="hero sec-hero">
    <div class="eyebrow">GICS Sector Screen · 11 Sectors</div>
    <h1>每个一级行业，谁的报表<em>最可疑</em>、谁最干净</h1>
    <p class="lead">按 <b>GICS 11 个一级行业</b>分组，各列出当前 M-score <b>最高 5 只</b>（越可疑）与<b>最低 5 只</b>（越干净）。
      每只票画一条 <b>最近 12 个财报季的 M-score 趋势</b>，鼠标悬停可看每季的报告期与数值。点股票名回到筛查页看完整分析。</p>
    <div class="dir-box">
      <div class="dir-ttl">先把方向说清楚：M-score 越高，越可疑</div>
      <p>Beneish M-score 的标准阈值是 <b>−1.78</b>。<b class="up">高于 −1.78</b> 表示盈余操纵迹象更强（越可能是"做出来"的利润）；
        <b class="down">低于 −1.78</b> 表示更像正常报表。红点＝越过阈值，绿点＝阈值之下。
        它是<b>概率代理信号，不是造假认定</b>——越线只该让你回到附注和现金流逐笔核对。</p>
    </div>
  </section>`;
}

function navTabs() {
  return `<div class="sec-nav" id="secNav"></div>`;
}

function mktFilter() {
  const opts = [['ALL', '全部'], ['A', 'A股'], ['HK', '港股'], ['US', '美股']];
  return `<span class="lb">市场筛选</span>` + opts.map(([k, zh]) =>
    `<button class="chip ${MKT_FILTER === k ? 'on' : ''}" data-mkt="${k}">${zh}</button>`).join('');
}

/* ---- 主渲染 ---- */
function render() {
  $('#secIntro').innerHTML = intro();
  $('#mktFilter').innerHTML = mktFilter();
  const nav = $('#secNav');
  $('#secNavWrap').innerHTML = navTabs();
  const navEl = $('#secNav');
  navEl.innerHTML = DATA.sectors.map((s, i) => `<a href="#sec-${esc(s.en).replace(/\s/g, '')}" data-i="${i}" class="${i === 0 ? 'on' : ''}">${esc(s.zh)}</a>`).join('');
  $('#secList').innerHTML = DATA.sectors.map(s => sectorCard(s)).join('');
  const gt = new Date().toLocaleString('zh-CN');
  if ($('#genAt2')) $('#genAt2').textContent = gt;
  const nStocks = DATA.sectors.reduce((n, s) => {
    const seen = new Set();
    [...(s.top || []), ...(s.bottom || [])].forEach(x => {
      if (MKT_FILTER === 'ALL' || x.market === MKT_FILTER) seen.add(x.code);
    });
    return n + seen.size;
  }, 0);
  $('#secMeta').textContent = `${DATA.sectors.length} 个行业 · ${nStocks} 只样本${MKT_FILTER === 'ALL' ? '' : '（' + MKT[MKT_FILTER] + '）'} · 每期标注报告类型`;
  // 事件：市场筛选
  $('#mktFilter').querySelectorAll('button[data-mkt]').forEach(b => b.addEventListener('click', () => {
    MKT_FILTER = b.dataset.mkt;
    render();
  }));
  // 事件：行业导航高亮
  navEl.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
    navEl.querySelectorAll('a').forEach(x => x.classList.remove('on'));
    a.classList.add('on');
  }));
}

async function init() {
  try {
    const r = await fetch('sector.json');
    DATA = await r.json();
    render();
  } catch (e) {
    $('#secList').innerHTML = `<div class="load-err">数据加载失败：${esc(e.message)}。请刷新重试。</div>`;
  }
}
init();
