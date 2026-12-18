/* ============ GICS 行业 M-score 排行榜（每市场独立榜单） ============
   静态数据 sector.json：11 个 GICS 一级行业，每个行业按 A股/港股/美股
   各自列出 M-score 最高 5 只（最可疑）+ 最低 5 只（最干净）。
   每只票附最近 12 个财报季 M-score 趋势（标注报告期）。
   顶部市场筛选：全部 / A股 / 港股 / 美股。
*/
let DATA = null;
let MKT_FILTER = 'ALL';
const THR = -1.78;

const $ = (s, el) => (el || document).querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 2) => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(d);
const MKT = { A: 'A股', HK: '港股', US: '美股' };
const MKT_ORDER = ['A', 'HK', 'US'];
const mCls = (v) => v == null ? '' : (v > THR ? 'up' : 'down');

/* ---- 迷你趋势图：按该股自身季度序列画 SVG sparkline（浅色背景适配） ---- */
function sparkline(stock, wide) {
  const pts = stock.q || [];
  if (!pts.length) return '<span class="spark-empty">无财报数据</span>';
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
  const cap = wide ? `<div class="sp-cap"><span>${esc(first)}</span><span>${esc(last)} · 共${seq.length}期</span></div>` : '';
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

/* ---- 单个市场的小榜单块 ----
   规则：两列（最可疑 / 最干净）永远并排展示、绝不合并；
        只列真正越过阈值的个股——"最可疑"列仅收 M > −1.78，"最干净"列仅收 M < −1.78，
        不达标一侧或个股不展示（表格允许部分空缺），空列给出原因说明。 */
function marketBlock(sec, mk) {
  const d = sec.markets[mk];
  if (!d) return '';
  const topAll = d.top || [], botAll = d.bottom || [];
  // 只保留阈值同侧的个股：越线（> −1.78）进"最可疑"，阈值下（< −1.78）进"最干净"
  const top = topAll.filter(s => s.mscore != null && isFinite(s.mscore) && s.mscore > THR);
  const bot = botAll.filter(s => s.mscore != null && isFinite(s.mscore) && s.mscore < THR);
  const showTop = top.length > 0, showBot = bot.length > 0;
  // 留空原因说明
  const whyTop = !topAll.length
    ? '该行业该市场暂无可列示样本（年报历史不足 2 期或数据缺失），因此"最可疑"一侧留空。'
    : `该行业该市场<b>全部 ${d.n} 只样本</b>的最新 M-score 都低于阈值 −1.78，没有越过阈值的可疑标的——模型未发现明显的盈余操纵迹象，这是相对健康的信号，"最可疑"一侧留空。`;
  const whyBot = !botAll.length
    ? '该行业该市场暂无可列示样本（年报历史不足 2 期或数据缺失），因此"最干净"一侧留空。'
    : `该行业该市场<b>全部 ${d.n} 只样本</b>的最新 M-score 都高于阈值 −1.78，没有低于阈值的干净标的——全行业的报表异常信号普遍偏强，M-score 在此失去区分度，请对该行业整体保持警惕并结合现金流等指标判断。`;
  const colBody = (arr, why) => arr.length
    ? arr.map(s => stockRow(s, false)).join('')
    : `<div class="col-empty col-why">${why}</div>`;
  const head = `<div class="mkt-block-head">
      <span class="mk-badge ${mk.toLowerCase()}">${MKT[mk]}</span>
      <span class="mkt-block-n">${d.n} 只样本 · 越线 top${top.length} / 阈值下 bottom${bot.length}</span>
    </div>`;
  return `<div class="mkt-block" data-mk="${mk}">${head}
    <div class="sec-cols">
      <div class="sec-col danger">
        <div class="col-head"><span class="dot red"></span><b>M-score 最高 · 最可疑</b><span class="col-sub">${showTop ? `越线 ${top.length} 只` : '无可疑标的'}</span></div>
        <div class="col-note">越靠上 M 越高，越可能存在盈余操纵迹象；只是统计信号，非造假认定。仅列越过阈值 −1.78 的个股。</div>
        ${colBody(top, whyTop)}
      </div>
      <div class="sec-col safe">
        <div class="col-head"><span class="dot green"></span><b>M-score 最低 · 最干净</b><span class="col-sub">${showBot ? `阈值下 ${bot.length} 只` : '无干净标的'}</span></div>
        <div class="col-note">M 越低越不像操纵；低 M 不等于没有风险，只是没触发该模型的异常。仅列阈值之下的个股。</div>
        ${colBody(bot, whyBot)}
      </div>
    </div>
  </div>`;
}

/* ---- 金融行业特殊说明：M-score 不适用 ---- */
function naNotice() {
  return `<div class="sec-na">
    <div class="sec-na-ttl">金融业 · 本榜单不适用</div>
    <p>Beneish M-score 的构造依赖<b>应收账款、存货、毛利率、资产周转率</b>等指标，而银行 / 保险 / 券商的资产负债表与利润表结构完全不同，强行套用会失真。因此本榜单在 <b>A股 / 港股 / 美股三个市场一致排除金融股</b>，不给出该行业的 M-score 排名。</p>
    <p class="sec-na-sub">需要评估金融机构的财务质量，请改用资本充足率、不良贷款率、拨备覆盖率、偿付能力充足率等行业专用指标。</p>
  </div>`;
}

/* ---- 一个 GICS 行业卡片：按市场各自成榜 ---- */
function sectorCard(sec) {
  const isFinance = sec.en === 'Financials';
  const mks = MKT_FILTER === 'ALL' ? MKT_ORDER : [MKT_FILTER];
  const blocks = mks.map(mk => {
    const d = sec.markets[mk];
    if (MKT_FILTER === 'ALL' && (!d || !d.n)) return ''; // 全部视图隐藏空市场
    return marketBlock(sec, mk);
  }).join('');
  const shown = mks.reduce((n, mk) => n + ((sec.markets[mk] && sec.markets[mk].n) || 0), 0);
  if (isFinance) {
    return `<section class="sec-card sec-card-na" id="sec-${esc(sec.en).replace(/\s/g, '')}">
      <div class="sec-head">
        <div><span class="sec-en">${esc(sec.en)}</span><h2>${esc(sec.zh)}</h2></div>
        <div class="sec-tag">不适用 M-score</div>
      </div>
      ${naNotice()}
    </section>`;
  }
  return `<section class="sec-card" id="sec-${esc(sec.en).replace(/\s/g, '')}">
    <div class="sec-head">
      <div><span class="sec-en">${esc(sec.en)}</span><h2>${esc(sec.zh)}</h2></div>
      <div class="sec-tag">${shown} 只样本</div>
    </div>
    ${blocks || '<div class="col-empty">该行业暂无榜单样本</div>'}
  </section>`;
}

/* ---- 顶部说明 ---- */
function intro() {
  return `<section class="hero sec-hero">
    <div class="eyebrow">GICS Sector Screen · Per-Market · 11 Sectors</div>
    <h1>每个一级行业，分市场看谁的报表<em>最可疑</em>、谁最干净</h1>
    <p class="lead">按 <b>GICS 11 个一级行业</b>分组，<b>A股 / 港股 / 美股各自独立</b>排名——"最可疑"列只收<b>越过阈值 −1.78</b> 的个股，"最干净"列只收<b>阈值之下</b>的个股，不达标的票不列示（表格允许部分空缺）。
      每只票画一条 <b>最近 12 个财报期的 M-score 趋势</b>（港股部分公司只有中报，按<b>半年报口径</b>计算并标注「中报」；A股/美股为季报），鼠标悬停可看每期的报告期与数值。点股票名回到筛查页看完整分析。金融业因报表结构不适用 M-score，三市场一致排除并标注。</p>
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
  $('#secNavWrap').innerHTML = navTabs();
  const navEl = $('#secNav');
  navEl.innerHTML = DATA.sectors.map((s, i) => `<a href="#sec-${esc(s.en).replace(/\s/g, '')}" data-i="${i}" class="${i === 0 ? 'on' : ''}">${esc(s.zh)}</a>`).join('');
  $('#secList').innerHTML = DATA.sectors.map(s => sectorCard(s)).join('');
  const gt = (DATA.meta && (DATA.meta.generated_at || DATA.meta.asof || DATA.meta.updated)) || '2026年财报快照';
  if ($('#genAt2')) $('#genAt2').textContent = gt;
  const mks = MKT_FILTER === 'ALL' ? MKT_ORDER : [MKT_FILTER];
  const nStocks = DATA.sectors.reduce((n, s) =>
    n + mks.reduce((a, mk) => a + ((s.markets[mk] && s.markets[mk].n) || 0), 0), 0);
  $('#secMeta').textContent = `${DATA.sectors.length} 个行业 · ${nStocks} 只样本${MKT_FILTER === 'ALL' ? '（三市场独立）' : '（' + MKT[MKT_FILTER] + '）'} · 每期标注报告类型`;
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

/* 带缓存破坏 + 重试的加载：避免浏览器/CDN 缓存旧版 sector.json 导致结构不匹配或偶发失败 */
async function loadData() {
  const urls = [
    'sector.json?t=' + Date.now(),
    'sector.json',
  ];
  let lastErr = null;
  for (const url of urls) {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      // 结构校验：新版数据应有 sectors[].markets
      if (!j || !Array.isArray(j.sectors) || !j.sectors[0] || !j.sectors[0].markets) {
        throw new Error('数据格式异常');
      }
      return j;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('未知错误');
}

async function init() {
  try {
    DATA = await loadData();
    render();
    // 从筛查页跳转来：数据异步渲染后主动定位到目标行业
    if (location.hash) {
      const el = document.getElementById(location.hash.slice(1));
      if (el) {
        setTimeout(() => { el.scrollIntoView({ behavior: 'auto', block: 'start' }); el.classList.add('flash'); }, 80);
      }
    }
  } catch (e) {
    $('#secList').innerHTML = `<div class="load-err">
      数据加载失败：${esc(e.message)}。<br>请点击重试或强制刷新（Ctrl/Cmd + F5）清除缓存。
      <div style="margin-top:12px"><button id="retryBtn" style="padding:7px 18px;border:1px solid var(--line);border-radius:6px;background:#fff;cursor:pointer;font-weight:600">重试加载</button></div>
    </div>`;
    const btn = $('#retryBtn');
    if (btn) btn.addEventListener('click', () => {
      $('#secList').innerHTML = '<div class="load-err">正在重新加载…</div>';
      init();
    });
  }
}
init();
