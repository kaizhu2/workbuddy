function fetchWithTimeout(url, ms = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { signal: ctrl.signal }).finally(() => clearTimeout(t));
}
/* 同行业股票对比 —— 主应用
 * 数据层复用 vendor/live.js (Live 全局对象)
 * 图表: ECharts
 */
'use strict';

/* ============ 默认分类与股票列表 ============
 * 参考用户提供的行业分组截图整理：科技巨头 / 芯片 / 中国互联网 / 金融 /
 * 新能源车 / 晶圆代工 / AI / 黄金 / 激光雷达 / 游戏 等。
 * 结构: { id, name, stocks: [{code, name}] }
 */
const DEFAULT_CATS = [
  { id: 'mega', name: '科技巨头', stocks: [
    { code: 'META US', name: 'Meta' }, { code: 'GOOGL US', name: '谷歌' },
    { code: 'AMZN US', name: '亚马逊' }, { code: 'MSFT US', name: '微软' },
    { code: 'AAPL US', name: '苹果' }, { code: 'NVDA US', name: '英伟达' },
  ]},
  { id: 'semi', name: '芯片设计', stocks: [
    { code: 'AMD US', name: 'AMD' }, { code: 'AVGO US', name: '博通' },
    { code: 'TXN US', name: '德州仪器' }, { code: 'QCOM US', name: '高通' },
    { code: 'INTC US', name: '英特尔' },
  ]},
  { id: 'cnnet', name: '中国互联网', stocks: [
    { code: '700 HK', name: '腾讯' }, { code: '9988 HK', name: '阿里巴巴' },
    { code: '3690 HK', name: '美团' }, { code: '1024 HK', name: '快手' },
    { code: '9888 HK', name: '百度' }, { code: 'BABA US', name: '阿里ADR' },
  ]},
  { id: 'fintech', name: '金融科技', stocks: [
    { code: 'FINV US', name: 'FinVolution' }, { code: 'LX US', name: '乐信' },
    { code: 'QFIN US', name: '360数科' },
  ]},
  { id: 'ev', name: '新能源汽车', stocks: [
    { code: '1211 HK', name: '比亚迪股份' }, { code: '9866 HK', name: '蔚来' },
    { code: '9868 HK', name: '小鹏' }, { code: '2015 HK', name: '理想' },
    { code: 'XPEV US', name: '小鹏ADR' }, { code: '601127 CH', name: '赛力斯' },
  ]},
  { id: 'foundry', name: '晶圆代工', stocks: [
    { code: '2330 TT', name: '台积电' }, { code: '1347 HK', name: '华虹半导体' },
    { code: '0981 HK', name: '中芯国际' }, { code: 'GFS US', name: '格芯' },
  ]},
  { id: 'gold', name: '黄金', stocks: [
    { code: '2259 HK', name: '紫金黄金' }, { code: '2899 HK', name: '紫金矿业' },
    { code: '1818 HK', name: '招金矿业' },
  ]},
  { id: 'game', name: '游戏', stocks: [
    { code: '9999 HK', name: '网易' }, { code: '2400 HK', name: '心动公司' },
    { code: '002624 CH', name: '完美世界' },
  ]},
];

/* 默认对比股票（首次加载自动选中） */
const DEFAULT_SELECTED = ['META US', '700 HK', '1211 HK', '600519 CH'];

/* 财务对比指标：key 来自 Live.periodPanel 的 list/fwd 字段（eps, rev, yoy, yoyRev）
 * 另含从 A股 MAINFINADATA / 港美 F10 派生的利润率类指标（在 enrich 阶段计算）。 */
/* 财务指标（40+），key 对应 fin-data.json 的字段。
 * group 用于分组显示；fmt: big=金额, pct=百分比, num=数值, days=天数, x=倍数 */
const FIN_METRICS = [
  // 利润表
  { key: 'revenue',        label: '营业收入',     group: '利润表', fmt: 'big' },
  { key: 'revenueGrowth',  label: '营收同比%',    group: '利润表', fmt: 'pct' },
  { key: 'grossProfit',    label: '毛利润',       group: '利润表', fmt: 'big' },
  { key: 'grossMargin',    label: '毛利率%',      group: '利润表', fmt: 'pct' },
  { key: 'ebitda',         label: 'EBITDA',       group: '利润表', fmt: 'big' },
  { key: 'ebitdaMargin',   label: 'EBITDA率%',    group: '利润表', fmt: 'pct' },
  { key: 'operatingIncome',label: '营业利润',     group: '利润表', fmt: 'big' },
  { key: 'operatingMargin',label: '营业利润率%',  group: '利润表', fmt: 'pct' },
  { key: 'opGrowth',       label: '营业利润同比%',group: '利润表', fmt: 'pct' },
  { key: 'netIncome',      label: '净利润',       group: '利润表', fmt: 'big' },
  { key: 'netMargin',      label: '净利率%',      group: '利润表', fmt: 'pct' },
  { key: 'eps',            label: 'EPS',          group: '利润表', fmt: 'num' },
  { key: 'epsGrowth',      label: 'EPS同比%',     group: '利润表', fmt: 'pct' },
  // 费用
  { key: 'rnd',            label: '研发费用',     group: '费用', fmt: 'big' },
  { key: 'rndPct',         label: '研发费用%',    group: '费用', fmt: 'pct' },
  { key: 'sga',            label: 'SG&A',         group: '费用', fmt: 'big' },
  { key: 'sgaPct',         label: 'SG&A%',        group: '费用', fmt: 'pct' },
  { key: 'depreciation',   label: '折旧摊销',     group: '费用', fmt: 'big' },
  { key: 'depreciationPct',label: '折旧摊销%',    group: '费用', fmt: 'pct' },
  // 资产负债
  { key: 'totalAssets',    label: '总资产',       group: '资产负债', fmt: 'big' },
  { key: 'totalLiabilities',label: '总负债',      group: '资产负债', fmt: 'big' },
  { key: 'debtAssetRatio', label: '资产负债率%',  group: '资产负债', fmt: 'pct' },
  { key: 'debt',           label: '有息负债',     group: '资产负债', fmt: 'big' },
  { key: 'netDebt',        label: '净负债',       group: '资产负债', fmt: 'big' },
  { key: 'receivables',    label: '应收账款',     group: '资产负债', fmt: 'big' },
  { key: 'payables',       label: '应付账款',     group: '资产负债', fmt: 'big' },
  { key: 'inventory',      label: '存货',         group: '资产负债', fmt: 'big' },
  { key: 'otherNonCurrentAssets', label: '其他长期资产', group: '资产负债', fmt: 'big' },
  { key: 'contractLiabilities', label: '合约负债', group: '资产负债', fmt: 'big' },
  // 运营效率
  { key: 'inventoryDays',  label: '存货周转天数', group: '运营效率', fmt: 'days' },
  { key: 'receivableDays', label: '应收账款账期', group: '运营效率', fmt: 'days' },
  { key: 'payableDays',    label: '应付账款账期', group: '运营效率', fmt: 'days' },
  // 现金流
  { key: 'fcf',            label: '自由现金流',   group: '现金流', fmt: 'big' },
  { key: 'capex',          label: '资本开支',     group: '现金流', fmt: 'big' },
  { key: 'buyback',        label: '回购金额',     group: '现金流', fmt: 'big' },
  { key: 'dividendPaid',   label: '派息金额',     group: '现金流', fmt: 'big' },
  { key: 'dps',            label: '每股股息',     group: '现金流', fmt: 'num' },
  // 回报率与其他
  { key: 'roa',            label: 'ROA',          group: '回报率', fmt: 'pct' },
  { key: 'roe',            label: 'ROE',          group: '回报率', fmt: 'pct' },
  { key: 'roic',           label: 'ROIC',         group: '回报率', fmt: 'pct' },
  { key: 'shares',         label: '股本数',       group: '其他', fmt: 'big' },
];
const VAL_METRICS = [
  { key: 'ntmPe', label: '未来12月PE' },
  { key: 'ntmPs', label: '未来12月PS' },
  { key: 'pb',    label: 'PB' },
];
const RANGES = [
  { y: 1, label: '1年' }, { y: 3, label: '3年' }, { y: 5, label: '5年' }, { y: 10, label: '10年' },
];
const PALETTE = ['#c8322b','#2b5f8a','#a9812f','#1f8a5f','#5b4a8a','#c9762b','#2a8a9a','#8a2b6b',
  '#6b7a2b','#b03a6b','#3a5a8a','#8a6a2b'];

/* ============ 状态 ============ */
const LS_KEY = 'stockCompare.v1';
let state = {
  cats: [],
  selected: [],
  rangeYears: 5,
  valMetric: 'ntmPe',
  finMetric: 'revenue',
  normPrice: true,
  activeCat: null,
};
const dataCache = {};   // code -> { quote, fund, series, panel, name, err }
let FIN_DATA = null;    // 静态财务数据（stockanalysis.com 抓取，40+ 指标 × 20 季度）
let PRICE_DATA = null;  // 静态前复权股价（腾讯/新浪抓取，10 年日线，用于股价图兜底）
let VALSERIES_DATA = null;  // 日频 NTM 估值序列（季度估值锚点+每日股价插值，10年日频）
let FORECAST_DATA = null;   // 未来2季度 EPS/营收预测（stockanalysis forecast）
let INDEX_FIN = null;       // 四大指数全量财务（SPX500/HSI/HSTECH/SHSZ300），懒加载合并
const INDEX_FILES = ['fin-idx-spx500.json', 'fin-idx-hsi.json', 'fin-idx-hstech.json', 'fin-idx-shsz300.json'];
const _idxLoadPromises = {};  // 文件名 -> Promise，避免重复请求
const _idxStocks = {};        // 已合并的指数股票 key(idxKey) -> stock

/* 把前端 finKey（"US:AAPL"/"HK:0700"/"A:600519"）转成指数分片的 key（"usAAPL"/"hk00700"/"sh600519"）。
 * 注意 A 股需按 6 开头=沪(sh)、否则深(sz)；港股 5 位补零。 */
function idxKey(code) {
  const k = finKey(code);          // 统一成 US:XXX / HK:XXXX / A:XXXXXX
  const m = k.match(/^(US|HK|A):(.+)$/);
  if (!m) return null;
  const [, mkt, sym] = m;
  if (mkt === 'US') return 'us' + sym.replace(/\./g, '');
  if (mkt === 'HK') return 'hk' + sym.padStart(5, '0');
  // A 股：6 开头为沪市 sh，其余深市 sz
  const pfx = /^6/.test(sym) ? 'sh' : 'sz';
  return pfx + sym;
}

/* 懒加载单个指数分片，成功则并入 _idxStocks */
function loadIndexShard(file) {
  if (_idxLoadPromises[file]) return _idxLoadPromises[file];
  _idxLoadPromises[file] = fetch(file, { cache: 'force-cache' })
    .then(r => r.ok ? r.json() : null)
    .then(j => {
      if (j && j.stocks) {
        for (const k in j.stocks) {
          if (!_idxStocks[k]) _idxStocks[k] = j.stocks[k];
        }
      }
      return j;
    })
    .catch(() => null);
  return _idxLoadPromises[file];
}

/* 按股票代码找到其所在分片并加载（找不到返回 null，交由实时面板兜底） */
async function ensureIndexFin(code) {
  const key = idxKey(code);
  if (!key) return null;
  if (_idxStocks[key]) return _idxStocks[key];
  // 依次尝试各分片（并行加载一次即可覆盖），命中即返回
  await Promise.all(INDEX_FILES.map(loadIndexShard));
  return _idxStocks[key] || null;
}

/* 特殊代码映射：用户代码 -> fin-data.json / price-data.json 的 key */
const CODE_ALIAS = {
  '2330 TT': 'US:TSM',   // 台积电台股 -> 用台积电 ADR 的美股 key
};
/* 美股多类别股票代码归一化（与 vendor/live.js 的 US_ALIAS 对齐）：
 * 伯克希尔 B 股：BRK / BRKB / BRK-B / BRK.B / BRK/B 一律 -> BRK.B；
 * 伯克希尔 A 股：BRKA / BRK-A / BRK.A / BRK/A -> BRK.A；
 * 百富门 B 股：BFB / BF-B / BF.B / BF/B -> BF.B。
 * 注意：GOOG（C 类）与 GOOGL（A 类）是两只独立交易的股票，绝不合并。 */
const US_TICKER_ALIAS = {
  'BRK': 'BRK.B', 'BRKB': 'BRK.B', 'BRK-B': 'BRK.B', 'BRK.B': 'BRK.B', 'BRK/B': 'BRK.B',
  'BRKA': 'BRK.A', 'BRK-A': 'BRK.A', 'BRK.A': 'BRK.A', 'BRK/A': 'BRK.A',
  'BFB': 'BF.B', 'BF-B': 'BF.B', 'BF.B': 'BF.B', 'BF/B': 'BF.B',
};
function normUSTicker(t) {
  const s = String(t).toUpperCase().replace(/[\/ ]/g, m => (m === '/' ? '-' : ''));
  return US_TICKER_ALIAS[s] || US_TICKER_ALIAS[s.replace(/-/g, '.')] || s;
}
/* 把用户代码映射到 fin-data.json 的 key，如 "META US"->"US:META", "700 HK"->"HK:0700"。
 * 兼容四种写法：带市场后缀（META US）、裸美股代码（AAPL / BRK.B）、
 * 数字港股（700 / 0700.HK）、6 位 A 股（600519）。美股代码统一走别名归一化。 */
function finKey(code) {
  const c = String(code).toUpperCase().trim();
  if (CODE_ALIAS[c]) return CODE_ALIAS[c];
  let m = c.match(/^([A-Z0-9.\-/]+)\s+US$/);
  if (m) return 'US:' + normUSTicker(m[1]);
  m = c.match(/^(\d{1,5})\s+HK$/);
  if (m) return 'HK:' + m[1].padStart(4, '0');
  m = c.match(/^(\d{6})\s+CH$/);
  if (m) return 'A:' + m[1];
  // 已是标准格式
  if (/^(US|HK|A):/.test(c)) return c;
  // 港股 .HK 后缀（0700.HK / 700.HK）
  m = c.match(/^(\d{1,5})\.HK$/);
  if (m) return 'HK:' + m[1].padStart(4, '0');
  // 裸代码：按与 live.js 一致的市场推断规则补前缀
  if (/^\d{6}$/.test(c)) return 'A:' + c;                       // 6 位 -> A 股
  if (/^\d{1,5}$/.test(c)) return 'HK:' + c.padStart(4, '0');   // 短数字 -> 港股
  if (/^[A-Z][A-Z0-9.\-/]{0,9}$/.test(c)) return 'US:' + normUSTicker(c); // 美股字母代码（含 BRK/B 等）
  return c.replace(/^0+(?=\d)/, '');
}

/* 并行加载全部静态数据（失败不影响其他功能） */
async function loadStaticData() {
  const out = {};
  const load = (name, url, setter) => fetch(url, { cache: 'no-store' })
    .then(r => r.ok ? r.json() : null)
    .then(j => { setter(j); out[name] = !!(j && j.stocks); })
    .catch(() => { setter(null); out[name] = false; });
  await Promise.all([
    load('fin', 'fin-data.json', j => { FIN_DATA = (j && j.stocks) ? j : { stocks: {} }; }),
    load('price', 'price-data.json', j => { PRICE_DATA = (j && j.stocks) ? j : { stocks: {} }; }),
    load('valseries', 'valseries-data.json', j => { VALSERIES_DATA = (j && j.stocks) ? j : { stocks: {} }; }),
    load('forecast', 'forecast-data.json', j => { FORECAST_DATA = (j && j.stocks) ? j : { stocks: {} }; }),
  ]);
  return out;
}

/* Promise 超时竞速：实时接口卡住时快速降级到静态数据 */
function withTimeout(p, ms) {
  return Promise.race([
    p,
    new Promise((_, rej) => setTimeout(() => rej(new Error('超时')), ms)),
  ]);
}

function loadState() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.cats) && s.cats.length) { state = Object.assign(state, s); return; }
    }
  } catch (e) {}
  state.cats = JSON.parse(JSON.stringify(DEFAULT_CATS));
  state.selected = DEFAULT_SELECTED.slice();
  state.activeCat = state.cats[0].id;
}
function saveState() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {}
}

/* ============ 工具 ============ */
const $ = id => document.getElementById(id);
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function mktOf(code) {
  const c = String(code).toUpperCase().trim();
  if (/\.HK$| HK$|^\d{1,5}$/.test(c) && !/\.US| US$| CH$| SH|SZ/.test(c)) return 'HK';
  if (/\.HK$| HK$/.test(c)) return 'HK';
  if (/\.US$| US$/.test(c)) return 'US';
  if (/ CH$| SH$| SZ$|\.SH$|\.SZ$|^\d{6}$/.test(c)) return 'A';
  if (/\.TT$| TT$/.test(c)) return 'TW';
  if (/\.KS$| KS$/.test(c)) return 'KR';
  // 裸代码：字母开头（含 BRK-B / BRK.B / GOOGL 等多类别美股）一律按美股；
  // 仅纯数字落到港股（与 live.js parse 一致）。
  if (/^[A-Z]/.test(c)) return 'US';
  if (/^\d/.test(c)) return 'HK';
  return 'US';
}
function findStock(code) {
  for (const cat of state.cats) { const s = cat.stocks.find(x => x.code === code); if (s) return s; }
  return null;
}
function fmtNum(v, fmt) {
  if (v == null || !isFinite(v)) return '—';
  const a = Math.abs(v);
  if (fmt === 'pct') return (v * 100).toFixed(1) + '%';
  if (fmt === 'days') return v.toFixed(1) + '天';
  if (fmt === 'big') {
    if (a >= 1e12) return (v / 1e12).toFixed(2) + '万亿';
    if (a >= 1e8) return (v / 1e8).toFixed(1) + '亿';
    if (a >= 1e4) return (v / 1e4).toFixed(1) + '万';
    return v.toFixed(0);
  }
  if (a >= 1000) return v.toFixed(0);
  if (a >= 10) return v.toFixed(1);
  return v.toFixed(2);
}
function fmtMult(v){ return (v == null || !isFinite(v)) ? '—' : v.toFixed(1); }
/* Y轴刻度缩写：金额用亿/万，百分比用xx%，其余保留 */
function fmtAxis(v, fmt) {
  if (v == null || !isFinite(v)) return '';
  const a = Math.abs(v);
  if (fmt === 'pct') return (v * 100).toFixed(0) + '%';
  if (fmt === 'big') {
    if (a >= 1e8) return (v / 1e8).toFixed(0) + '亿';
    if (a >= 1e4) return (v / 1e4).toFixed(0) + '万';
  }
  if (a >= 1e4) return (v / 1e4).toFixed(0) + '万';
  return String(+v.toFixed(2));
}

function setStatus(kind, txt) {
  const el = $('status');
  el.className = 'status ' + kind;
  $('statusTxt').textContent = txt;
}
/* 选股区运行状态 */
function setRun(kind, txt) {
  const dot = $('runDot');
  if (dot) dot.className = 'dot ' + (kind || '');
  const t = $('runTxt');
  if (t) t.textContent = txt;
}
function setRunIdle(txt){ setRun('', txt); }
/* 逐只股票状态标签 */
function renderStockStatus(list) {
  const box = $('stockStatus');
  if (!box) return;
  box.innerHTML = (list || []).map(s => {
    const label = s.kind === 'ok' ? '✓' : s.kind === 'warn' ? '!' : s.kind === 'load' ? '◌' : '×';
    return `<span class="ss ${s.kind}" title="${esc(s.tip||'')}"><span class="dot"></span>${esc(s.code)} ${label} ${esc(s.text||'')}</span>`;
  }).join('');
}

/* ============ 渲染：分类与选股 ============ */
function renderCats() {
  const box = $('catTabs');
  box.innerHTML = state.cats.map(c =>
    `<div class="cat-tab ${c.id === state.activeCat ? 'on' : ''}" data-cat="${esc(c.id)}">`+
    `${esc(c.name)} <span class="cnt">${c.stocks.length}</span>`+
    `</div>`).join('');
  box.querySelectorAll('.cat-tab').forEach(el => {
    el.onclick = () => {
      const cat = state.cats.find(c => c.id === el.dataset.cat);
      state.activeCat = el.dataset.cat;
      // 切换分类 = 清空当前已选，全选新分类下所有股票
      state.selected = cat ? cat.stocks.map(s => s.code) : [];
      saveState(); renderCats(); renderPick();
      setRunIdle('已切换到「' + (cat ? cat.name : '') + '」，全选 ' + state.selected.length + ' 只股票。点击「查询数据」加载。');
      clearCharts();
    };
  });
}
function renderPick() {
  const cat = state.cats.find(c => c.id === state.activeCat) || state.cats[0];
  if (!cat) return;
  $('pickCatName').textContent = cat.name + ' · 股票';
  const grid = $('pickGrid');
  grid.innerHTML = cat.stocks.map(s => {
    const mkt = mktOf(s.code);
    const sel = state.selected.includes(s.code);
    return `<div class="stock-item ${sel?'sel':''}" data-code="${esc(s.code)}">`+
      `<span class="cb">${sel?'✓':''}</span>`+
      `<span class="mkt-badge ${mkt}">${mkt}</span>`+
      `<span class="code">${esc(s.code)}</span>`+
      `<span class="name">${esc(s.name||'')}</span>`+
      `<span class="del" title="从分类删除">×</span></div>`;
  }).join('') || '<div class="empty" style="padding:24px">该分类暂无股票，点击「添加股票」添加</div>';
  grid.querySelectorAll('.stock-item').forEach(el => {
    const code = el.dataset.code;
    el.querySelector('.cb').parentNode.onclick = e => {
      if (e.target.classList.contains('del')) return;
      toggleStock(code);
    };
    el.querySelector('.del').onclick = e => { e.stopPropagation(); delStock(code); };
  });
  renderSelbar();
}
function toggleStock(code) {
  const i = state.selected.indexOf(code);
  if (i >= 0) state.selected.splice(i, 1); else state.selected.push(code);
  saveState(); renderPick(); clearCharts();
  setRunIdle('选股已变更（' + state.selected.length + ' 只）。点击「查询数据」重新加载。');
}
function delStock(code) {
  state.cats.forEach(c => { c.stocks = c.stocks.filter(s => s.code !== code); });
  state.selected = state.selected.filter(x => x !== code);
  delete dataCache[code];
  saveState(); renderCats(); renderPick(); clearCharts();
  setRunIdle('已删除股票。点击「查询数据」重新加载。');
}
function renderSelbar() {
  const bar = $('selbar');
  const chips = state.selected.map(code => {
    const s = findStock(code);
    return `<span class="chip">${esc(code)}${s&&s.name?' '+esc(s.name):''}<span class="cx" data-code="${esc(code)}">×</span></span>`;
  }).join('');
  bar.innerHTML = `<span class="lead">已选 ${state.selected.length} 只：</span>` +
    (chips || '<span class="muted" style="font-size:12px">尚未选择股票</span>') +
    (state.selected.length ? `<button class="pill sm" id="btnClearSel" style="margin-left:auto">清空</button>` : '');
  bar.querySelectorAll('.cx').forEach(el => el.onclick = () => toggleStock(el.dataset.code));
  const cs = $('btnClearSel');
  if (cs) cs.onclick = () => { state.selected = []; saveState(); renderPick(); clearCharts(); setRunIdle('已清空选择。点击「查询数据」重新加载。'); };
}

/* ============ 渲染：控制标签 ============ */
function renderControls() {
  $('rangePills').innerHTML = RANGES.map(r =>
    `<button class="pill ${r.y===state.rangeYears?'on':''}" data-y="${r.y}">${r.label}</button>`).join('');
  $('rangePills').querySelectorAll('.pill').forEach(el => el.onclick = () => {
    state.rangeYears = +el.dataset.y; saveState(); renderControls();
    drawVal(); drawPx(); drawFin(); drawRev();
  });

  $('valMetricPills').innerHTML = VAL_METRICS.map(m =>
    `<button class="pill sm ${m.key===state.valMetric?'on':''}" data-k="${m.key}">${m.label}</button>`).join('');
  $('valMetricPills').querySelectorAll('.pill').forEach(el => el.onclick = () => {
    state.valMetric = el.dataset.k; saveState(); renderControls(); drawVal();
  });

  // 财务指标按 group 分组显示
  const groups = {};
  FIN_METRICS.forEach(m => { (groups[m.group] = groups[m.group] || []).push(m); });
  $('finMetricPills').innerHTML = Object.keys(groups).map(g =>
    `<span style="display:inline-flex;align-items:center;gap:4px;margin-right:6px">`+
    `<span style="font-size:10px;color:var(--ink4);font-weight:600">${esc(g)}</span>`+
    groups[g].map(m => `<button class="pill sm ${m.key===state.finMetric?'on':''}" data-k="${m.key}">${m.label}</button>`).join('')+
    `</span>`).join('');
  $('finMetricPills').querySelectorAll('.pill').forEach(el => el.onclick = () => {
    state.finMetric = el.dataset.k; saveState(); renderControls(); drawFin();
  });

  const nb = $('btnNorm');
  nb.className = 'pill' + (state.normPrice ? ' on' : '');
  nb.textContent = state.normPrice ? '起点归一化为 100' : '原始股价';
  nb.onclick = () => { state.normPrice = !state.normPrice; saveState(); renderControls(); drawPx(); };
}

/* ============ 弹窗 ============ */
let modalMode = 'add';
function openModal(mode) {
  modalMode = mode;
  $('modalErr').textContent = '';
  if (mode === 'add') {
    $('modalTitle').textContent = '添加股票';
    $('modalSub').textContent = '输入股票代码，多个用空格、逗号或换行分隔';
    $('lblCat').style.display = ''; $('selCat').style.display = '';
    $('nameGroup').style.display = ''; $('catGroup').style.display = 'none';
    $('selCat').innerHTML = state.cats.map(c => `<option value="${esc(c.id)}" ${c.id===state.activeCat?'selected':''}>${esc(c.name)}</option>`).join('');
    $('inpCodes').value = '';
  } else {
    $('modalTitle').textContent = '新增分类';
    $('modalSub').textContent = '创建一个新分类，之后可在其中添加股票';
    $('lblCat').style.display = 'none'; $('selCat').style.display = 'none';
    $('nameGroup').style.display = 'none'; $('catGroup').style.display = '';
    $('inpCatName').value = '';
  }
  $('mask').classList.add('on');
  setTimeout(() => mode==='add' ? $('inpCodes').focus() : $('inpCatName').focus(), 50);
}
function closeModal(){ $('mask').classList.remove('on'); }
function confirmModal() {
  if (modalMode === 'add') {
    const raw = $('inpCodes').value.trim();
    if (!raw) { $('modalErr').textContent = '请输入股票代码'; return; }
    const codes = raw.split(/[\s,，、]+/).filter(Boolean).map(normCode);
    const bad = codes.filter(c => !Live.parse(c));
    if (!codes.length || bad.length) {
      $('modalErr').textContent = '无法识别的代码：' + (bad.join(', ') || '（空）'); return;
    }
    const cat = state.cats.find(c => c.id === $('selCat').value) || state.cats[0];
    let added = 0;
    codes.forEach(code => {
      if (!cat.stocks.find(s => s.code === code)) { cat.stocks.push({ code, name: '' }); added++; }
    });
    state.activeCat = cat.id; saveState(); closeModal();
    renderCats(); renderPick();
    // 自动选中新增的股票
    codes.forEach(c => { if (!state.selected.includes(c)) state.selected.push(c); });
    saveState(); renderPick(); clearCharts();
    setRunIdle('已添加 ' + codes.length + ' 只股票。点击「查询数据」加载。');
  } else {
    const name = $('inpCatName').value.trim();
    if (!name) { $('modalErr').textContent = '请输入分类名称'; return; }
    const id = 'cat_' + Date.now().toString(36);
    state.cats.push({ id, name, stocks: [] });
    state.activeCat = id; saveState(); closeModal();
    renderCats(); renderPick();
  }
}
function normCode(s) {
  let t = String(s).trim().toUpperCase();
  t = t.replace(/\s+/g, ' ');
  return t;
}
/* 把用户格式（"META US" / "700 HK" / "600519 CH"）转成 Live.parse 能识别的代码 */
function toLiveCode(code) {
  let t = String(code).trim().toUpperCase().replace(/\s+/g, ' ');
  let m = t.match(/^([A-Z0-9.\-/]+)\s+(US|HK|CH|TT|KS)$/);
  if (m) {
    const c = m[1], mk = m[2];
    if (mk === 'US') return c;
    if (mk === 'HK') return c.padStart(5, '0') + '.HK';
    if (mk === 'CH') return c;
    return c + '.' + mk;
  }
  return t.replace(/\s+/g, '');
}

/* ============ 数据加载 ============
 * 两阶段：① 静态快照（fin-data / price-data）本地即时填充 → 三张图秒出；
 *        ② 实时数据（行情/预期/估值/K线/财报）并发补充，带超时竞速，失败保留静态兜底。 */

/* 阶段①：用静态文件填充 rec（同步、零网络），保证点击后立即有图 */
function buildStaticRec(code) {
  const rec = dataCache[code] || { code, name: findStock(code)?.name || code, err: [], ok: false };
  dataCache[code] = rec;
  const k = finKey(code);
  if (FIN_DATA && FIN_DATA.stocks) rec.finStatic = FIN_DATA.stocks[k] || null;
  // 核心静态财务缺失时，先查已缓存的指数分片（未加载则留待 enrichLiveRec 异步补）
  if (!rec.finStatic) {
    const ik = idxKey(code);
    if (ik && _idxStocks[ik]) rec.finStatic = _idxStocks[ik];
  }
  if (PRICE_DATA && PRICE_DATA.stocks) {
    const arr = PRICE_DATA.stocks[k] || [];
    rec.hist = normalizeSplits(arr.map(r => ({ date: r[0], close: r[1] })));
  }
  if (VALSERIES_DATA && VALSERIES_DATA.stocks) rec.valSeries = VALSERIES_DATA.stocks[k] || null;
  if (FORECAST_DATA && FORECAST_DATA.stocks) rec.forecast = FORECAST_DATA.stocks[k] || null;
  return rec;
}

/* 阶段②：实时补充。quote 先行，其余只依赖 q 的任务全部并发；series 依赖 fund。
 * 每个网络调用都用 withTimeout 限流，避免东财不可达时的多次退避把整体拖到 60 秒。 */
async function enrichLiveRec(rec) {
  if (rec._liveDone) return rec;
  rec._liveDone = true;
  const code = rec.code;

  // 静态财务兜底：核心 fin-data 与缓存分片都没有时，异步加载指数分片补全
  if (!rec.finStatic) {
    try {
      const s = await ensureIndexFin(code);
      if (s) rec.finStatic = s;
    } catch (e) {}
  }

  let sym = null, q = null, fund = null;
  try {
    sym = Live.parse(toLiveCode(code));
    if (!sym) throw new Error('代码无法识别');
    rec.sym = sym;
  } catch (e) { rec.err.push('解析:' + e.message); return rec; }

  // 行情（后续步骤的锚：现价、交易所后缀）。超时/失败立刻降级，不层层等待。
  try {
    q = await withTimeout(Live.quote(sym), 4500);
    rec.quote = q;
    if (q && q.name) rec.name = q.name;
  } catch (e) { rec.err.push('行情:' + e.message); }

  // 一次性并发所有实时任务；单任务超时短，失败仅记录、保留静态兜底。
  // 全部 Promise 都带 catch，Promise.all 不会因单个失败而卡住整批。
  // fund 先解析（series 需要它），但与其它任务并发推进；series 等 fund promise 落定后再发起。
  const fundP = withTimeout(Live.fundamentals(sym, q), 6000)
    .then(f => { fund = f; rec.fund = f; return f; }).catch(e => { rec.err.push('预期:' + e.message); return null; });
  const jobs = [
    fundP,
    withTimeout(Live.history(sym, q, 'd', 11), 8000)
      .then(k => { if (k && k.length) rec.hist = normalizeSplits(k.slice().sort((a,b)=>a.date<b.date?-1:1)); })
      .catch(e => rec.err.push('K线:' + e.message)),
    fundP.then(fRes => withTimeout(Live.series(sym, q, fRes || fund, { years: 11, freq: 'd' }), 8000))
      .then(s => { rec.series = s; }).catch(e => rec.err.push('估值:' + e.message)),
    withTimeout(Live.revisions(sym, { q }), 9000)
      .then(rv => { rec.revisions = rv; }).catch(() => { rec.revisions = null; }),
  ];
  const repP = sym.mkt === 'A' ? Live.reportsA(sym).then(r => r.periods)
    : sym.mkt === 'HK' ? Live.reportsHK(sym).then(r => r.periods)
    : Live.reportsUS(sym, q).then(r => r.periods);
  jobs.push(withTimeout(repP, 7000).then(async periods => {
    // 必须等待 fundP 落定后再调 periodPanel，避免 fund 为 null 导致无未来预期及港股币种推断失败
    const [fRes, rates] = await Promise.all([fundP, withTimeout(Live.fx(), 4000).catch(() => null)]);
    rec.panel = Live.periodPanel(periods, fRes || fund, sym.mkt, rates, sym.cur);
    if (!rec.finStatic) await enrichFinMetrics(rec, sym).catch(() => {});
  }).catch(e => rec.err.push('财务:' + e.message)));
  await Promise.all(jobs);

  rec.ok = !!(rec.series || rec.panel || rec.hist || rec.finStatic);
  return rec;
}

let loadToken = 0;
let stockStatusList = [];
function recStatus(rec) {
  const hasLiveSeries = !!(rec.series && rec.series.rows && rec.series.rows.length);
  // 估值：实时序列 / 静态日频估值 / 季度估值 任一可用即算有
  const fs = rec.finStatic;
  const hasStaticVal = !!(rec.valSeries && rec.valSeries.length) ||
    !!(fs && fs.valuation && ['peForward','ps','pb'].some(k => Array.isArray(fs.valuation[k]) && fs.valuation[k].some(v => v != null)));
  const hasVal = hasLiveSeries || hasStaticVal;
  const hasFinStatic = !!(fs && fs.periods && fs.periods.length);
  const hasHist = !!(rec.hist && rec.hist.length);
  const hasPanel = !!(rec.panel && (rec.panel.list.length || rec.panel.fwd.length));
  const hasFin = hasFinStatic || hasPanel;
  const parts = [];
  if (hasVal) parts.push('估值');
  if (hasHist) parts.push('股价');
  if (hasFin) parts.push('财务');
  let kind = 'ok', text = '完整';
  if (!parts.length) { kind = 'err'; text = '无数据'; }
  else if (parts.length < 3) { kind = 'warn'; text = parts.join('/'); }
  const src = [];
  if (hasLiveSeries) src.push('实时估值');
  if (hasPanel) src.push('实时财报');
  const tip = (rec.err.length ? rec.err.join('；') : '') + (src.length ? ' · 已补充' + src.join('/') : ' · 静态数据');
  return { kind, text, tip: tip.trim().replace(/^ · /, '') };
}

async function refreshAll() {
  const token = ++loadToken;
  const codes = state.selected.slice();
  if (!codes.length) {
    clearCharts();
    setStatus('ok', '未选择股票');
    setRunIdle('请先选择股票，再点击「查询数据」。');
    renderStockStatus([]);
    return;
  }
  const btn = $('btnQuery');
  if (btn) btn.disabled = true;

  /* 阶段①：静态快照立即出图（零网络等待） */
  const recs = codes.map(buildStaticRec);
  window._recs = recs;
  stockStatusList = recs.map(r => ({ code: r.code, kind: 'ok', text: '静态就绪', tip: '静态财务/股价已加载，正在补充实时数据' }));
  renderStockStatus(stockStatusList);
  setStatus('load', '静态数据已就绪，补充实时行情…');
  setRun('load', `已加载 ${codes.length} 只股票的静态估值/财务/股价，正在后台补充实时数据…`);
  drawVal(); drawPx(); drawFin(); drawRev();

  /* 阶段②：实时数据分批并发补充，每完成一批即刷新一次图与逐股状态 */
  for (let i = 0; i < recs.length; i += 4) {
    if (token !== loadToken) return;
    const batch = recs.slice(i, i + 4);
    await Promise.all(batch.map(r => enrichLiveRec(r)));
    if (token !== loadToken) return;
    batch.forEach(rec => {
      const idx = codes.indexOf(rec.code);
      stockStatusList[idx] = { code: rec.code, ...recStatus(rec) };
    });
    renderStockStatus(stockStatusList);
    drawVal(); drawPx(); drawFin(); drawRev();
    setRun('load', `实时数据 ${Math.min(i + 4, codes.length)}/${codes.length} 只…`);
    setStatus('load', `补充中 ${Math.min(i+4, codes.length)}/${codes.length}…`);
  }
  if (token !== loadToken) return;
  const errCnt = stockStatusList.filter(s => s.kind !== 'ok').length;
  setStatus(errCnt ? 'warn' : 'ok', `已加载 ${recs.length} 只 · ${errCnt ? errCnt+' 只需要关注' : '数据完整'}`);
  setRun(errCnt ? 'warn' : 'ok', `查询完成：${recs.length} 只股票，${errCnt ? errCnt+' 只存在部分数据缺失（见下方标签）' : '全部数据完整'}。更新于 ${new Date().toLocaleTimeString('zh-CN')}`);
  if (btn) btn.disabled = false;
}
/* 清空三张图和表格，提示重新查询 */
function clearCharts() {
  window._recs = [];
  ['valChart','pxChart','finChart','revChart'].forEach(id => clearChartDom(id, '选股已变更，请点击「查询数据」加载'));
  ['valTableWrap','pxTableWrap','finTableWrap','revTableWrap'].forEach(id => { if ($(id)) $(id).innerHTML = ''; });
}

/* ============ 图表通用 ============ */
/* 复用已有 ECharts 实例；容器被 empty 提示占用时先清空再 init。
 * 注意：isDisposed() 才是标准判定，原来用的 _disposed 属性永远为 undefined。 */
function chart(id) {
  const el = $(id);
  if (el._chart && !el._chart.isDisposed()) return el._chart;
  el.innerHTML = '';
  el._chart = echarts.init(el);
  return el._chart;
}
/* 图表无数据时：dispose 旧实例 + 显示提示，避免残留 canvas 与实例脱节 */
function clearChartDom(id, msg) {
  const el = $(id);
  if (!el) return;
  if (el._chart && !el._chart.isDisposed()) { try { el._chart.dispose(); } catch (e) {} }
  el._chart = null;
  el.innerHTML = '<div class="empty">' + msg + '</div>';
}
function isDarkTheme() { return document.documentElement.dataset.theme === 'dark'; }
function baseOpt(titleText) {
  const dark = isDarkTheme();
  return {
    backgroundColor: 'transparent',
    animation: true,
    grid: { left: 58, right: 22, top: 46, bottom: 58 },
    tooltip: { trigger: 'axis', confine: true, textStyle: { fontSize: 12 } },
    legend: { type: 'scroll', top: 8, textStyle: { fontSize: 11, color: dark ? '#aab3bd' : '#3d4750' }, itemWidth: 14, itemHeight: 8 },
    xAxis: { type: 'category', data: [], axisLine: { lineStyle: { color: dark ? '#3a424b' : '#ccc' } },
      axisLabel: { fontSize: 10, color: dark ? '#9aa4ae' : '#888' }, boundaryGap: false },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: dark ? '#262c33' : '#eef1f4' } },
      axisLabel: { fontSize: 10, color: dark ? '#9aa4ae' : '#888' },
      nameTextStyle: { fontSize: 10, color: dark ? '#9aa4ae' : '#888' } },
  };
}
function colorOf(i){ return PALETTE[i % PALETTE.length]; }
function trimByYears(rows, years, fromDate) {
  if (!rows || !rows.length) return rows;
  // 以序列最新点为基准回溯，而不是 Date.now()，避免静态数据"当前"日期与系统时间错位
  const anchor = fromDate || (rows[rows.length - 1] || {}).date;
  const base = anchor ? new Date(anchor + 'T00:00:00Z') : new Date();
  const cut = new Date(base.getTime() - years * 365.25 * 864e5).toISOString().slice(0, 10);
  return rows.filter(r => r.date >= cut);
}
/* 按自然周降采样：每周取最后一个交易日的值（保留完整的估值字段） */
function toWeekly(rows) {
  if (!rows || rows.length < 2) return rows;
  // 周度聚合取「周均价」而非「最后一点」：单日暴跌/暴涨（财报、突发事件）
  // 只影响一周中的一个点，取均价可显著平滑周线，避免视觉上的剧烈跳变。
  // 同时对每股基本面也做了锚点间插值，双重保证曲线连续。
  const buckets = [];  // [{ monday, sum:{key}, cnt:{key}, last:r }]
  const keys = ['ntmPe', 'ntmPs', 'pb'];
  for (const r of rows) {
    const d = new Date((r.date || '').slice(0, 10) + 'T00:00:00Z');
    const day = (d.getUTCDay() + 6) % 7;
    const monday = new Date(d.getTime() - day * 864e5).toISOString().slice(0, 10);
    let b = buckets[buckets.length - 1];
    if (!b || b.monday !== monday) {
      b = { monday, sum: {}, cnt: {}, last: r };
      buckets.push(b);
    } else {
      b.last = r;
    }
    for (const k of keys) {
      const v = r[k];
      if (v != null && isFinite(v) && v > 0) { b.sum[k] = (b.sum[k] || 0) + v; b.cnt[k] = (b.cnt[k] || 0) + 1; }
    }
  }
  return buckets.map(b => {
    const r = { ...b.last, date: b.last.date };  // 日期用周内最后交易日，值用周均价
    for (const k of keys) r[k] = b.cnt[k] ? +(b.sum[k] / b.cnt[k]).toFixed(4) : null;
    return r;
  });
}
/* 估值图频率策略：1/3 年用日度，5/10 年用周度 */
function valFreq(years){ return years >= 5 ? 'w' : 'd'; }

/* ============ 拆股 / 合股系统性归一化 ============
 * 背景：静态股价用腾讯/新浪前复权、实时美股用东财后复权，理论上已复权。
 * 但数据源偶发返回未复权片段（尤其用户新增股票、数据源切换时），
 * 会在拆股/合股日出现接近整数倍的跳变（NVDA 10:1 → 单日 ~0.1 倍）。
 * 这里在展示层做最后一道兜底：识别相邻日的异常倍率，若接近常见拆/合股比例
 * 就把跳变之前的价格按系数缩放到跳变后口径，保证整条序列连续、可比。
 * 常见比例：2:1 / 3:1 / 4:1 / 5:1 / 10:1 / 20:1（拆股），及其倒数（合股/反向拆股）。 */
const SPLIT_RATIOS = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 40, 50, 100];
function detectSplitFactor(r1, r2) {
  if (!(r1 > 0.05 && r2 > 0.05)) return null;
  const ratio = r2 / r1;  // 后一日 / 前一日
  // 合股（如仙股 0.20 → 2.00 10合1）：允许合股前 <1 元，要求合股后 >= 0.5 元
  // 拆股（如 100 → 10 1拆10）：要求拆股前 >= 1 元
  for (const n of SPLIT_RATIOS) {
    const tol = n === 2 ? 0.025 : 0.045;
    if (r1 >= 1 && Math.abs(ratio - 1 / n) / (1 / n) < tol) return 1 / n;
    if (r2 >= 0.5 && Math.abs(ratio - n) / n < tol) return n;
  }
  return null;
}
function normalizeSplits(rows) {
  if (!rows || rows.length < 2) return rows;
  if (window.L1SplitAdjust && typeof window.L1SplitAdjust.forwardAdjust === 'function') {
    const res = window.L1SplitAdjust.forwardAdjust(rows.map(r => r.close));
    if (res && res.events && res.events.length) {
      const out = rows.map((r, i) => ({ ...r, close: res.prices[i] }));
      out._splitEvents = res.events;
      return out;
    }
  }
  let scale = 1;
  const out = new Array(rows.length);
  out[rows.length - 1] = { ...rows[rows.length - 1] };
  for (let i = rows.length - 1; i >= 1; i--) {
    const f = detectSplitFactor(rows[i - 1].close, rows[i].close);
    if (f) scale *= f;
    out[i - 1] = { ...rows[i - 1], close: +(rows[i - 1].close * scale).toFixed(4) };
  }
  return out;
}

/* ============ 图1：估值对比（NTM PE / PS / PB） ============ */
/* 为 rec 生成估值序列行 [{date, ntmPe, ntmPs, pb}]（始终按日期升序）：
 * 优先 Live.series（日频，真实环境完整）；无数据时用 fin-data.json 的 stockanalysis 估值历史兜底（季度频）。
 * freq: 'd' 日度 / 'w' 周度；静态季度数据无法降采样为真实日度，保持原样。 */
function valRowsOf(rec, years, freq) {
  freq = freq || 'd';
  // ① 实时日频序列（真实浏览器环境，含 TTM/NTM 完整算法）
  if (rec.series && rec.series.rows && rec.series.rows.length) {
    let rows = rec.series.rows.slice().sort((a, b) => a.date < b.date ? -1 : 1);
    rows = trimByYears(rows, years);
    if (freq === 'w') rows = toWeekly(rows);
    return { rows, source: 'live' };
  }
  // ② 静态日频估值序列（季度锚点×每日股价插值，覆盖10年日频，支持真实周度降采样）
  if (rec.valSeries && rec.valSeries.length) {
    let rows = rec.valSeries.slice().sort((a, b) => a.date < b.date ? -1 : 1);
    rows = trimByYears(rows, years);
    if (freq === 'w') rows = toWeekly(rows);
    return { rows, source: 'daily' };
  }
  // ③ 季度估值兜底（最少数据）
  const fs = rec.finStatic;
  if (fs && fs.periods && fs.valuation) {
    // 静态估值记录按报告期 -> 合并成 {date -> record} 再按日期升序输出
    const map = new Map();
    fs.periods.forEach((d, i) => {
      const pe = fs.valuation.peForward && fs.valuation.peForward[i];
      const ps = fs.valuation.ps && fs.valuation.ps[i];
      const pb = fs.valuation.pb && fs.valuation.pb[i];
      if (d && (pe != null || ps != null || pb != null)) {
        map.set(d.slice(0, 10), { date: d.slice(0, 10), ntmPe: pe, ntmPs: ps, pb: pb });
      }
    });
    let rows = Array.from(map.values()).sort((a, b) => a.date < b.date ? -1 : 1);
    rows = trimByYears(rows, years);
    if (rows.length) return { rows, source: 'static' };
  }
  return { rows: [], source: 'none' };
}

function drawVal() {
  const allRecs = window._recs || [];
  const years = state.rangeYears;
  const metric = state.valMetric;
  const freq = valFreq(years);
  // 只保留有估值数据的股票；记录来源
  const info = allRecs.map(r => ({ rec: r, ...valRowsOf(r, years, freq) })).filter(x => x.rows.length);
  const el = $('valChart');
  if (!info.length) { clearChartDom('valChart', '所选股票暂无估值数据，请点击「查询数据」'); $('valTableWrap').innerHTML=''; return; }
  const c = chart('valChart');
  const opt = baseOpt();
  opt.legend.data = [];
  const series = [];
  let allDates = new Set();
  info.forEach(({ rec, rows, source }, i) => {
    const color = colorOf(i);
    rows.forEach(x => allDates.add(x.date));
    // 倍数类指标过滤：PE/PS/PB ≤ 0（亏损或负净资产，倍数无意义）或极端值（>1000 倍，
    // 分母 EPS 趋近 0 时放大成天文数字，会把 Y 轴拉爆、压扁其他股票）一律置空不画点。
    const data = rows.map(r => {
      const v = (metric === 'pb' ? r.pb : r[metric]);
      if (v == null || !isFinite(v)) return [r.date, null];
      if (v <= 0 || v > 1000) return [r.date, null];
      return [r.date, v];
    });
    const freqTag = freq === 'w' ? '周' : '日';
    const tag = source === 'static' ? ' (季)' : source === 'daily' ? ' · ' + freqTag : ' · ' + freqTag;
    series.push({
      name: rec.name + tag, type: 'line', data,
      showSymbol: source === 'static' || rows.length < 40, symbolSize: 4, smooth: 0.2,
      lineStyle: { width: 2, color, type: source === 'static' ? 'dashed' : 'solid' },
      itemStyle: { color }, connectNulls: true, emphasis: { focus: 'series' },
    });
    opt.legend.data.push(rec.name + tag);
  });
  opt.xAxis.data = Array.from(allDates).sort();
  opt.yAxis.name = metric === 'ntmPe' ? 'PE (倍)' : metric === 'ntmPs' ? 'PS (倍)' : 'PB (倍)';
  opt.yAxis.nameTextStyle = { fontSize: 10, color: '#888' };
  opt.series = series;
  opt.tooltip.valueFormatter = v => (v == null ? '—' : Number(v).toFixed(2) + 'x');
  opt.dataZoom = [{ type: 'inside', start: 0, end: 100 }, { type: 'slider', height: 16, bottom: 6,
    textStyle: { fontSize: 9 }, borderColor: '#ddd' }];
  opt.grid.bottom = 62;
  c.setOption(opt, true);
  drawValTable(info);
}

/* 计算单个指标的当前值与近5年分位（当前值取最新点，历史不含当日） */
function valBandOf(rec, key) {
  const full = valRowsOf(rec, 5, 'd').rows;
  const pts = full.map(r => ({ date: r.date, m: key === 'pb' ? r.pb : r[key] }))
    .filter(p => p.m != null && isFinite(p.m) && p.m > 0 && p.m < 1000)
    .sort((a, b) => a.date < b.date ? -1 : 1);
  if (pts.length < 8) return null;
  const cur = pts[pts.length - 1].m;
  const vals = pts.slice(0, -1).map(p => p.m).sort((a, b) => a - b);
  const rawPct = vals.filter(v => v <= cur).length / vals.length * 100;
  const percentile = Math.round(rawPct);
  const minV = vals[0], medV = vals[Math.floor(vals.length / 2)], maxV = vals[vals.length - 1];
  return { cur, percentile, rawPct, minV, medV, maxV, n: vals.length };
}
function drawValTable(info) {
  const rows = info.map(({ rec, source }) => ({
    rec, source,
    pe: valBandOf(rec, 'ntmPe'), ps: valBandOf(rec, 'ntmPs'), pb: valBandOf(rec, 'pb'),
  }));
  const cell = b => {
    if (!b) return `<td class="muted">—</td><td class="muted">—</td>`;
    const pc = b.percentile <= 30 ? 'down' : b.percentile >= 70 ? 'up' : '';
    const bar = `<span class="mini-bar"><i style="width:${b.percentile}%;background:${b.percentile<=30?'#1f8a5f':b.percentile>=70?'#c8322b':'#2b5f8a'}"></i></span>`;
    const pLbl = b.percentile === 0 && b.rawPct < 1 ? '&lt;1%' : (b.percentile + '%');
    const tip = `近5年区间 ${fmtMult(b.minV)}x ~ ${fmtMult(b.maxV)}x（中位 ${fmtMult(b.medV)}x，样本 ${b.n}）`;
    return `<td class="${pc}" title="${tip}"><b>${fmtMult(b.cur)}x</b></td><td class="${pc}" title="${tip}">${pLbl}${bar}</td>`;
  };
  let html = `<div class="tbl-wrap"><table><thead><tr>
    <th rowspan="2">股票</th><th colspan="2">PE · 未来12月</th><th colspan="2">PS · 未来12月</th><th colspan="2">PB</th>
    </tr><tr><th>当前值</th><th>5年分位</th><th>当前值</th><th>5年分位</th><th>当前值</th><th>5年分位</th></tr></thead><tbody>`;
  rows.forEach(({ rec, pe, ps, pb, source }) => {
    html += `<tr><td>${esc(rec.name)} <span class="muted">${esc(rec.code)}</span>${source==='static'?' <span class="tag">季</span>':''}</td>` +
      cell(pe) + cell(ps) + cell(pb) + '</tr>';
  });
  html += '</tbody></table></div>';
  $('valTableWrap').innerHTML = html;
}

/* ============ 图2：股价对比（前复权，可归一化） ============
 * 归一化与区间统计均跟随 dataZoom 可视窗口：
 *  - 起点归一化：以当前可视窗口最左端（每只股票在该窗口内的第一个点）为 100% 基准，
 *    拖动时间滑块时实时重算，曲线最左端始终对齐 100；
 *  - 下方表格的区间起价 / 最新价 / 区间涨跌 / 最低 / 最高 / 交易日全部按可视窗口实时计算。 */
let _pxState = null;   // { items:[{rec, rows, color}], dates:[...] } 供 datazoom 回调重算
function drawPx() {
  const recs = (window._recs || []).filter(r => r.hist && r.hist.length);
  if (!recs.length) { clearChartDom('pxChart', '所选股票暂无股价数据'); $('pxTableWrap').innerHTML=''; _pxState=null; return; }
  const c = chart('pxChart');
  const years = state.rangeYears;

  // 记录旧缩放窗口，重绘时尽量保留（仅当股票集合一致时）
  let prevZoom = null;
  try {
    const o = c.getOption();
    if (o && o.dataZoom && o.dataZoom[0] && _pxState &&
        _pxState.signature === recs.map(r => r.code).join('|')) {
      prevZoom = { start: o.dataZoom[0].start, end: o.dataZoom[0].end };
    }
  } catch (e) {}

  const opt = baseOpt();
  opt.legend.data = [];
  opt.yAxis.name = state.normPrice ? '归一化 (起点=100)' : '股价 (原币)';
  opt.yAxis.nameTextStyle = { fontSize: 10, color: '#888' };
  opt.yAxis.scale = true;

  const allDates = new Set();
  const items = [];   // 每只股票：{rec, rows(完整区间), color}
  recs.forEach((r, i) => {
    const rows = trimByYears(r.hist, years).filter(x => x.close > 0);
    if (rows.length < 2) return;
    items.push({ rec: r, rows, color: colorOf(i) });
    rows.forEach(x => allDates.add(x.date));
  });
  const dates = Array.from(allDates).sort();
  opt.xAxis.data = dates;

  const buildSeries = (startPct, endPct) => {
    const n = dates.length;
    const i0 = Math.max(0, Math.round((startPct / 100) * (n - 1)));
    const i1 = Math.min(n - 1, Math.round((endPct / 100) * (n - 1)));
    const dStart = dates[i0], dEnd = dates[i1];
    const series = [], summary = [];
    items.forEach(({ rec, rows, color }) => {
      // 可视窗口内的点
      const vis = rows.filter(x => x.date >= dStart && x.date <= dEnd);
      const base = state.normPrice && vis.length ? vis[0].close : null;
      const data = rows.map(x => [x.date, state.normPrice
        ? (base ? +(x.close / base * 100).toFixed(2) : null)
        : +x.close.toFixed(2)]);
      series.push({
        name: rec.name, type: 'line', data, showSymbol: false, smooth: 0.15,
        lineStyle: { width: 2, color }, itemStyle: { color }, connectNulls: true,
        emphasis: { focus: 'series' },
      });
      if (vis.length) {
        const first = vis[0], last = vis[vis.length - 1];
        summary.push({ rec, first: first.close, last: last.close,
          ret: first.close > 0 ? (last.close / first.close - 1) : null,
          min: Math.min(...vis.map(x => x.close)), max: Math.max(...vis.map(x => x.close)), n: vis.length });
      } else {
        summary.push({ rec, first: null, last: null, ret: null, min: null, max: null, n: 0 });
      }
    });
    return { series, summary };
  };

  const { series, summary } = buildSeries(prevZoom ? prevZoom.start : 0, prevZoom ? prevZoom.end : 100);
  if (state.normPrice && series.length) {
    series[0].markLine = {
      silent: true, symbol: 'none',
      lineStyle: { color: isDarkTheme() ? '#4a5562' : '#bcc5cf', type: 'dashed', width: 1 },
      label: { show: false },
      data: [{ yAxis: 100 }],
    };
  }
  opt.series = series;
  opt.legend.data = items.map(it => it.rec.name);
  opt.tooltip.valueFormatter = v => v == null ? '—' : Number(v).toFixed(state.normPrice ? 1 : 2);
  opt.dataZoom = [
    { type: 'inside', start: prevZoom ? prevZoom.start : 0, end: prevZoom ? prevZoom.end : 100 },
    { type: 'slider', height: 16, bottom: 6, start: prevZoom ? prevZoom.start : 0, end: prevZoom ? prevZoom.end : 100,
      textStyle: { fontSize: 9 }, borderColor: '#ddd' },
  ];
  opt.grid.bottom = 62;
  c.setOption(opt, true);

  // 保存状态并渲染表格
  _pxState = { items, dates, signature: recs.map(r => r.code).join('|') };
  renderPxTable(summary);

  // 监听缩放：重算归一化 + 表格（rAF 合并高频事件）
  if (c.__pxZoomHandler) { try { c.off('datazoom', c.__pxZoomHandler); } catch (e) {} }
  let pending = false;
  const handler = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (!_pxState) return;
      let start = 0, end = 100;
      try {
        const o = c.getOption();
        const dz = (o.dataZoom || []).find(z => z.type === 'slider') || (o.dataZoom || [])[0];
        if (dz) { start = dz.start; end = dz.end; }
      } catch (e) { return; }
      const { series: s2, summary: sum2 } = buildSeries(start, end);
      // 只更新 data，不动 dataZoom，避免打断拖动
      c.setOption({ series: s2.map(x => ({ data: x.data })) });
      renderPxTable(sum2);
    });
  };
  c.__pxZoomHandler = handler;
  c.on('datazoom', handler);
}

function renderPxTable(summary) {
  let html = `<div class="tbl-wrap"><table><thead><tr>
    <th>股票</th><th>区间起价</th><th>最新价</th><th>区间涨跌</th><th>最低</th><th>最高</th><th>交易日</th></tr></thead><tbody>`;
  summary.forEach(s => {
    const cls = s.ret == null ? '' : s.ret >= 0 ? 'up' : 'down';
    const sign = s.ret == null ? '' : (s.ret >= 0 ? '+' : '');
    const fmt = v => v == null ? '—' : v.toFixed(2);
    html += `<tr><td>${esc(s.rec.name)} <span class="muted">${esc(s.rec.code)}</span></td>`+
      `<td>${fmt(s.first)}</td><td>${fmt(s.last)}</td>`+
      `<td class="${cls}">${sign}${s.ret!=null?(s.ret*100).toFixed(1)+'%':'—'}</td>`+
      `<td>${fmt(s.min)}</td><td>${fmt(s.max)}</td><td class="muted">${s.n}</td></tr>`;
  });
  html += '</tbody></table></div>';
  $('pxTableWrap').innerHTML = html;
}

/* ============ 图3：财务数据对比（20季度真实 + 2季度预测，40+指标） ============ */
/* 报告期日期 "2026-09-30" -> 季度标签 "2026Q3" */
function dateToLabel(d) {
  const m = String(d).match(/(\d{4})-(\d{2})/);
  if (!m) return String(d);
  return m[1] + 'Q' + Math.ceil(Number(m[2]) / 3);
}
/* 季度标签排序键 */
function periodKey(label) {
  const m = String(label).match(/(\d{4})Q(\d)|(\d{4})H(\d)|(\d{4})/);
  if (!m) return 0;
  const y = +(m[1] || m[3]);
  let mo = 0;
  if (m[2]) mo = +m[2] * 3;
  else if (m[4]) mo = +m[4] * 6;
  return y * 12 + mo;
}
/* 按年数返回需要保留的季度数（1年≈4,3年≈12,5年≈20,10年≈20全部） */
function quartersForYears(y) {
  if (y <= 1) return 5;
  if (y <= 3) return 13;
  return 21; // 静态数据最多20期，多留一点给预测
}

function drawFin() {
  const allRecs = window._recs || [];
  // 有静态财务数据，或有 Live panel 的股票
  const recs = allRecs.filter(r => (r.finStatic && r.finStatic.periods && r.finStatic.periods.length) ||
    (r.panel && (r.panel.list.length || r.panel.fwd.length)));
  if (!recs.length) { clearChartDom('finChart', '所选股票暂无财务数据，请点击「查询数据」'); $('finTableWrap').innerHTML=''; return; }
  const c = chart('finChart');
  const metric = state.finMetric;
  const meta = FIN_METRICS.find(m => m.key === metric) || FIN_METRICS[0];
  const keep = quartersForYears(state.rangeYears);

  const opt = baseOpt();
  opt.legend.data = [];
  opt.xAxis.data = [];
  opt.yAxis.name = meta.label;
  opt.yAxis.nameTextStyle = { fontSize: 10, color: '#888' };
  opt.yAxis.axisLabel = { fontSize: 10, color: '#888', formatter: v => fmtAxis(v, meta.fmt) };
  opt.grid.left = 68;
  opt.tooltip.trigger = 'axis';
  opt.tooltip.valueFormatter = v => v == null ? '—' : fmtNum(v, meta.fmt);

  // 收集所有季度标签并集（历史 + 预测），按时间排序
  const labels = new Set();
  const stockSeries = []; // {rec, color, map(label->{v,est})}
  recs.forEach(r => {
    const smap = {};
    if (r.finStatic && r.finStatic.periods) {
      const ps = r.finStatic.periods;
      const vals = r.finStatic.data[metric];
      const n = Math.min(keep, ps.length);
      for (let i = 0; i < n; i++) {
        const lb = dateToLabel(ps[i]);
        const v = vals ? vals[i] : null;
        if (v != null) { smap[lb] = { v: +v, est: false }; labels.add(lb); }
      }
    } else if (r.panel) {
      r.panel.list.slice(-keep).forEach(p => {
        const v = metric === 'revenue' ? p.rev
          : metric === 'revenueGrowth' ? p.yoyRev
          : metric === 'epsGrowth' ? p.yoy
          : p[metric];
        if (v != null) { smap[p.label] = { v: +v, est: false }; labels.add(p.label); }
      });
    }
    // 未来2季度预测①：Yahoo Finance 一致预期优先（shared/yf-consensus.json）
    if (r.fund && r.fund.yf && Array.isArray(r.fund.yf.quarters)) {
      r.fund.yf.quarters.forEach(q => {
        if (!q || !q.endDate) return;
        const lb = dateToLabel(q.endDate);
        let v = null;
        if (metric === 'eps') v = q.epsAvg;
        else if (metric === 'revenue') v = q.revAvg;
        else if (metric === 'epsGrowth') v = q.epsGrowth;
        else if (metric === 'revenueGrowth') v = q.revGrowth;
        if (v != null && isFinite(v)) { smap[lb] = { v: +v, est: true, src: 'YF' }; labels.add(lb); }
      });
    }
    // 未来2季度预测②：TradingView panel.fwd（eps/rev/yoy）
    if (r.panel && r.panel.fwd) {
      r.panel.fwd.forEach(f => {
        let v = null;
        if (metric === 'eps') v = f.eps;
        else if (metric === 'revenue') v = f.rev;
        else if (metric === 'epsGrowth') v = f.yoy;
        else if (metric === 'revenueGrowth') v = f.yoyRev;
        if (v != null && smap[f.label] == null) { smap[f.label] = { v: +v, est: true, src: 'TV' }; labels.add(f.label); }
      });
    }
    // 未来2季度预测②：stockanalysis forecast（EPS/营收绝对值 + 同比），覆盖 panel 缺失的股票
    if (r.forecast && r.forecast.length) {
      r.forecast.forEach(f => {
        let v = null;
        if (metric === 'eps') v = f.eps;
        else if (metric === 'revenue') v = f.revenue;
        else if (metric === 'epsGrowth' || metric === 'revenueGrowth') {
          const key = metric === 'epsGrowth' ? 'eps' : 'revenue';
          const fs = r.finStatic && r.finStatic.data && r.finStatic.data[key];
          const fp = r.finStatic && r.finStatic.periods;
          // 找去年同季度的历史值
          const m = String(f.label).match(/(\d{4})Q(\d)/);
          if (fs && fp && m) {
            const target = (Number(m[1]) - 1) + '-';
            for (let i = 0; i < fp.length; i++) {
              if (String(fp[i]).startsWith(target) && dateToLabel(fp[i]) === (Number(m[1])-1)+'Q'+m[2] && fs[i] > 0) {
                const forecastVal = key === 'eps' ? f.eps : f.revenue;
                v = forecastVal / fs[i] - 1;
                break;
              }
            }
          }
        }
        if (v != null && smap[f.label] == null) { smap[f.label] = { v: +v, est: true }; labels.add(f.label); }
      });
    }
    stockSeries.push({ rec: r, map: smap });
  });
  const labelArr = Array.from(labels).sort((a, b) => periodKey(a) - periodKey(b));
  opt.xAxis.data = labelArr;
  opt.xAxis.axisLabel = { fontSize: 9, color: '#888', rotate: 45,
    interval: labelArr.length > 16 ? Math.ceil(labelArr.length / 13) - 1 : 0 };

  const series = [];
  stockSeries.forEach(({ rec, map }, i) => {
    const color = colorOf(i);
    const actualData = labelArr.map(l => map[l] && !map[l].est ? +map[l].v.toFixed(4) : null);
    const forecastData = labelArr.map(l => map[l] && map[l].est ? +map[l].v.toFixed(4) : null);
    series.push({
      name: rec.name, type: 'line', data: actualData, showSymbol: true, symbolSize: 5,
      lineStyle: { width: 2.2, color }, itemStyle: { color }, connectNulls: true,
      emphasis: { focus: 'series' },
    });
    // 预测线：从历史末端接续
    if (forecastData.some(v => v != null)) {
      const lastHist = labelArr.map((l, idx) => ({ l, idx })).filter(x => map[x.l] && !map[x.l].est).pop();
      if (lastHist && forecastData[lastHist.idx] == null) forecastData[lastHist.idx] = +map[lastHist.l].v.toFixed(4);
      series.push({
        name: rec.name + ' (预测)', type: 'line', data: forecastData,
        showSymbol: true, symbolSize: 7, symbol: 'diamond',
        lineStyle: { width: 2, color, type: 'dashed', opacity: .85 },
        itemStyle: { color, opacity: .6 }, connectNulls: false,
      });
      opt.legend.data.push(rec.name, rec.name + ' (预测)');
    } else {
      opt.legend.data.push(rec.name);
    }
  });
  opt.series = series;
  // 预测分界线
  const fwdLabels = labelArr.filter(l => stockSeries.some(s => s.map[l] && s.map[l].est));
  if (fwdLabels.length && series.length) {
    const idx = labelArr.indexOf(fwdLabels[0]);
    series[0].markLine = {
      silent: true, symbol: 'none', lineStyle: { color: '#a9812f', type: 'dashed', width: 1 },
      label: { formatter: '预测→', fontSize: 10, color: '#a9812f', position: 'insideEndTop' },
      data: [{ xAxis: idx - 0.5 }],
    };
  }
  opt.grid.bottom = 78;
  c.setOption(opt, true);
  drawFinTable(labelArr, stockSeries, meta, fwdLabels[0]);
}

function drawFinTable(labels, stockSeries, meta, firstFwdLabel) {
  let html = `<div class="tbl-wrap"><table><thead><tr><th>股票</th>` +
    labels.map(l => `<th${l===firstFwdLabel?' style="color:var(--gold)"':''}>${esc(l)}</th>`).join('') + `</tr></thead><tbody>`;
  stockSeries.forEach(({ rec, map }) => {
    html += `<tr><td>${esc(rec.name)} <span class="muted">${esc(rec.code)}</span></td>`;
    labels.forEach(l => {
      const cell = map[l];
      if (!cell || cell.v == null) html += `<td class="muted">—</td>`;
      else html += `<td class="${cell.est?'muted':''}" title="${cell.est?'预测值':'实际值'}">${fmtNum(cell.v, meta.fmt)}${cell.est?'*':''}</td>`;
    });
    html += '</tr>';
  });
  html += '</tbody></table></div>';
  html += `<div class="note" style="border:none;padding-top:4px">* = 预测值（优先采用 Yahoo Finance 分析师一致预期，未收录标的降级至 TradingView / stockanalysis）；「—」= 该市场/公司无此指标披露，按要求留空。金额按各公司记账币种，未做汇率换算。</div>`;
  $('finTableWrap').innerHTML = html;
}


/* ============ 图4：盈利预测修正对比 & Yahoo Finance 一致预期汇总 ============ */
function drawRev() {
  const allRecs = window._recs || [];
  if (!allRecs.length) { clearChartDom('revChart', '请先选择股票并点击「查询数据」'); if ($('revTableWrap')) $('revTableWrap').innerHTML = ''; return; }
  const recsWithRev = allRecs.filter(r => r.revisions && r.revisions.ok && ((r.revisions.series && r.revisions.series.length >= 2) || (r.revisions.frSeries && r.revisions.frSeries.length >= 2)));
  if (!recsWithRev.length) {
    clearChartDom('revChart', '正在加载盈利预测修正序列，或所选标的暂无足够历史研报/评级记录…');
  } else {
    const c = chart('revChart');
    const opt = baseOpt();
    opt.legend.data = [];
    opt.yAxis.name = '一致预期指数 (起点=100)';
    opt.yAxis.scale = true;
    const allDates = new Set();
    const series = [];
    recsWithRev.forEach((rec, i) => {
      const rv = rec.revisions;
      const raw = (rv.series && rv.series.length >= 2) ? rv.series : rv.frSeries;
      const base = raw.find(p => p.eps > 0);
      if (!base) return;
      const color = colorOf(allRecs.indexOf(rec));
      const data = raw.map(p => {
        allDates.add(p.date);
        return [p.date, p.eps > 0 ? +(p.eps / base.eps * 100).toFixed(2) : null];
      });
      const tag = rv.metric === 'target' ? ' (目标价)' : (' (FY' + (rv.fy || '') + ' EPS)');
      series.push({
        name: rec.name + tag, type: 'line', data, showSymbol: raw.length < 30, symbolSize: 4, smooth: 0.15,
        lineStyle: { width: 2.2, color }, itemStyle: { color }, connectNulls: true, emphasis: { focus: 'series' },
      });
      opt.legend.data.push(rec.name + tag);
    });
    if (series.length) {
      series[0].markLine = {
        silent: true, symbol: 'none',
        lineStyle: { color: isDarkTheme() ? '#4a5562' : '#bcc5cf', type: 'dashed', width: 1 },
        label: { show: false },
        data: [{ yAxis: 100 }],
      };
    }
    opt.xAxis.data = Array.from(allDates).sort();
    opt.series = series;
    opt.tooltip.valueFormatter = v => (v == null ? '—' : Number(v).toFixed(1) + ' (' + (v >= 100 ? '+' : '') + (Number(v) - 100).toFixed(1) + '%)');
    opt.dataZoom = [{ type: 'inside', start: 0, end: 100 }, { type: 'slider', height: 16, bottom: 6, textStyle: { fontSize: 9 }, borderColor: isDarkTheme() ? '#3a424b' : '#ddd' }];
    opt.grid.bottom = 62;
    c.setOption(opt, true);
  }
  drawRevTable(allRecs);
}

function drawRevTable(allRecs) {
  const wrap = $('revTableWrap');
  if (!wrap) return;
  const recMap = { strong_buy: ['强烈买入', 'rec-sb'], buy: ['买入', 'rec-b'], hold: ['持有', 'rec-h'], underperform: ['跑输', 'rec-s'], sell: ['卖出', 'rec-s'] };
  let html = `<div class="tbl-wrap"><table><thead><tr>
    <th>股票</th><th>预期来源</th><th>一致目标价</th><th>目标价空间</th><th>评级共识</th>
    <th>近120天修正</th><th>修正广度(上/下)</th><th>EV/EBITDA</th><th>自由现金流(FCF)</th>
    </tr></thead><tbody>`;
  allRecs.forEach(rec => {
    const f = rec.fund || {};
    const yf = f.yf || null;
    const rv = rec.revisions && rec.revisions.ok ? rec.revisions : null;
    const px = (rec.quote && rec.quote.price) || (yf && yf.price) || null;
    const tMean = (yf && yf.targetMean > 0) ? yf.targetMean : (rv && rv.metric === 'target' && rv.epsNow > 0 ? rv.epsNow : null);
    const upside = (px > 0 && tMean > 0) ? (tMean / px - 1) * 100 : null;
    const recInfo = yf && yf.recKey ? (recMap[yf.recKey] || [yf.recKey, 'rec-h']) : null;
    const mag = rv && rv.magnitude != null ? rv.magnitude : null;
    const bd = rv && rv.breadth && rv.breadth.total > 0 ? rv.breadth : null;
    const ev = yf && yf.evToEbitda > 0 ? yf.evToEbitda : null;
    const fcf = yf && yf.freeCashflow != null ? yf.freeCashflow : null;
    const srcTag = yf ? '<span class="src-tag">Yahoo Finance</span>' : '<span class="src-tag tv">TradingView</span>';
    html += `<tr>
      <td><b>${esc(rec.name)}</b> <span class="muted">${esc(rec.code)}</span></td>
      <td>${srcTag}</td>
      <td>${tMean != null ? '<b>' + tMean.toFixed(2) + '</b>' : '—'}</td>
      <td class="${upside == null ? 'muted' : upside >= 0 ? 'up' : 'down'}"><b>${upside != null ? (upside >= 0 ? '+' : '') + upside.toFixed(1) + '%' : '—'}</b></td>
      <td>${recInfo ? '<span class="rec-pill ' + recInfo[1] + '">' + recInfo[0] + '</span>' + (yf.nAnalysts ? ' <span class="muted">' + yf.nAnalysts + '家</span>' : '') : '—'}</td>
      <td class="${mag == null ? 'muted' : mag >= 0 ? 'up' : 'down'}"><b>${mag != null ? (mag >= 0 ? '+' : '') + mag.toFixed(1) + '%' : '—'}</b></td>
      <td>${bd ? '<span class="up">↑' + bd.up + '</span> / <span class="down">↓' + bd.dn + '</span>' : '—'}</td>
      <td>${ev != null ? ev.toFixed(1) + 'x' : '—'}</td>
      <td class="${fcf != null && fcf < 0 ? 'down' : ''}">${fcf != null ? fmtNum(fcf, 'big') + ' ' + esc((yf && yf.currency) || '') : '—'}</td>
    </tr>`;
  });
  html += '</tbody></table></div>';
  wrap.innerHTML = html;
}

/* ============ 初始化 ============ */
/* 把分片内部代码（sh600519/hk00700/usAAPL）转成前端统一格式（600519 CH / 700 HK / AAPL US） */
function idxCodeToUi(code) {
  const m = String(code).match(/^(sh|sz|hk|us)([A-Za-z0-9.]+)$/);
  if (!m) return code;
  const [, pfx, sym] = m;
  if (pfx === 'us') return sym + ' US';
  if (pfx === 'hk') return String(parseInt(sym, 10)) + ' HK';
  return sym + ' CH';
}

/* 注入四大指数分类：异步加载各分片的成分股清单，生成可选分类。
 * 与用户自定义分类并存；同一 id 不重复注入。 */
const IDX_CAT_META = {
  'fin-idx-spx500.json': { id: 'idx-spx500', name: '标普500' },
  'fin-idx-hsi.json': { id: 'idx-hsi', name: '恒生指数' },
  'fin-idx-hstech.json': { id: 'idx-hstech', name: '恒生科技' },
  'fin-idx-shsz300.json': { id: 'idx-shsz300', name: '沪深300' },
};
async function injectIndexCats() {
  const added = [];
  for (const file of INDEX_FILES) {
    const meta = IDX_CAT_META[file];
    if (!meta || state.cats.some(c => c.id === meta.id)) continue;
    const j = await loadIndexShard(file);
    if (!j || !j.constituents || !j.constituents.length) continue;
    const stocks = j.constituents.map(c => ({ code: idxCodeToUi(c.code), name: c.name || idxCodeToUi(c.code) }));
    state.cats.push({ id: meta.id, name: meta.name, stocks, _index: true });
    added.push(meta.id);
  }
  if (added.length) {
    saveState();
    renderCats();
    renderPick();
  }
}

async function init() {
  loadState();
  // 首次加载：清空已选并全选当前分类（保证与标签逻辑一致）
  const active = state.cats.find(c => c.id === state.activeCat);
  state.selected = active ? active.stocks.map(s => s.code) : [];
  renderCats();
  renderPick();
  renderControls();
  clearCharts();
  setRunIdle('已就绪。点击「查询数据」开始加载所选股票的实时数据（估值 / 股价 / 财务）。');

  // 后台注入四大指数分类（不阻塞首屏）
  injectIndexCats();

  // 事件绑定
  $('btnSelAll').onclick = () => {
    const cat = state.cats.find(c => c.id === state.activeCat);
    if (!cat) return;
    cat.stocks.forEach(s => { if (!state.selected.includes(s.code)) state.selected.push(s.code); });
    saveState(); renderPick(); clearCharts();
    setRunIdle('已全选本类。点击「查询数据」重新加载。');
  };
  $('btnSelNone').onclick = () => {
    const cat = state.cats.find(c => c.id === state.activeCat);
    if (!cat) return;
    const codes = new Set(cat.stocks.map(s => s.code));
    state.selected = state.selected.filter(x => !codes.has(x));
    saveState(); renderPick(); clearCharts();
    setRunIdle('已清空本类选择。点击「查询数据」重新加载。');
  };
  $('btnManage').onclick = () => openModal('add');
  $('btnAddCat').onclick = () => openModal('cat');
  $('btnModalCancel').onclick = closeModal;
  $('btnModalOk').onclick = confirmModal;
  $('mask').onclick = e => { if (e.target === $('mask')) closeModal(); };
  $('btnReset').onclick = () => {
    if (!confirm('恢复默认分类和股票选择？这会清除你的自定义修改。')) return;
    state.cats = JSON.parse(JSON.stringify(DEFAULT_CATS));
    state.selected = DEFAULT_SELECTED.slice();
    state.activeCat = state.cats[0].id;
    for (const k in dataCache) delete dataCache[k];
    saveState(); renderCats(); renderPick(); clearCharts();
    setRunIdle('已恢复默认。点击「查询数据」加载。');
  };
  $('btnQuery').onclick = () => refreshAll();

  window.addEventListener('resize', () => {
    ['valChart','pxChart','finChart','revChart'].forEach(id => {
      if ($(id) && $(id)._chart && !$(id)._chart.isDisposed()) $(id)._chart.resize();
    });
  });
  const redrawAll = () => { if ((window._recs || []).length) { drawVal(); drawPx(); drawFin(); drawRev(); } };
  document.addEventListener('desk-theme-change', redrawAll);
  window.addEventListener('themechange', redrawAll);
  document.querySelectorAll('#topNav a').forEach(a => a.onclick = () => {
    document.querySelectorAll('#topNav a').forEach(x => x.classList.remove('on'));
    a.classList.add('on');
  });

  // 后台并行加载静态财务 + 静态股价（不阻塞页面交互）
  const s = await loadStaticData();
  const parts = [];
  if (s.fin) parts.push('财务库');
  if (s.price) parts.push('股价库');
  if (s.valseries) parts.push('日频估值');
  if (s.forecast) parts.push('预测库');
  setRunIdle(parts.length
    ? `已就绪：${parts.join(' + ')}已加载（40+财务指标 / 10年日频估值 / 前复权股价 / 未来2季预测）。点击「查询数据」，图表即时呈现后再补充实时数据。`
    : '已就绪：静态数据库未加载，仅用实时数据源。点击「查询数据」开始。');
  // 测试钩子：URL 带 #autoload 时自动查询（便于自动化验证，正常访问无影响）
  if (location.hash === '#autoload') refreshAll();
}
document.addEventListener('DOMContentLoaded', init);

/* ============ 财务指标增强：A股/港股 利润率与ROE ============
 * Live.periodPanel 原生只提供 eps/rev/yoy。这里按报告期结束日匹配东财财报数据，
 * 给 panel.list 的历史期附加 毛利率/净利率/ROE。未来预测期(fwd)无此数据，留空。
 * 数值统一转成小数（如 89.58% -> 0.8958），与 fmt:'pct' 的 *100 显示一致。
 */
async function enrichFinMetrics(rec, sym) {
  if (!rec.panel || !rec.panel.list || !rec.panel.list.length) return;
  let rows = null, map = null;
  try {
    if (sym.mkt === 'A') {
      const code = sym.code.slice(0, 6) + (sym.code.slice(-2) === 'SH' ? '.SH' : sym.code.slice(-2) === 'SZ' ? '.SZ' : '.BJ');
      const url = 'https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_F10_FINANCE_MAINFINADATA' +
        '&columns=REPORT_DATE,XSMLL,XSJLL,ROEJQ' +
        '&filter=' + encodeURIComponent('(SECUCODE="' + code + '")') +
        '&pageNumber=1&pageSize=16&sortColumns=REPORT_DATE&sortTypes=-1';
      const j = await fetchWithTimeout(url, 12000).then(r => r.json());
      rows = ((j.result || {}).data) || [];
      map = {};
      rows.forEach(r => {
        const d = (r.REPORT_DATE || '').slice(0, 10);
        map[d] = {
          grossMargin: r.XSMLL != null ? r.XSMLL / 100 : null,
          netMargin: r.XSJLL != null ? r.XSJLL / 100 : null,
          roe: r.ROEJQ != null ? r.ROEJQ / 100 : null,
        };
      });
    } else if (sym.mkt === 'HK') {
      const url = 'https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_HKF10_FN_MAININDICATOR' +
        '&columns=REPORT_DATE,GROSS_PROFIT_RATIO,NET_PROFIT_RATIO,ROE_AVG' +
        '&filter=' + encodeURIComponent('(SECUCODE="' + (sym.hk5 ? sym.hk5 + '.HK' : sym.code) + '")') +
        '&pageNumber=1&pageSize=16&sortColumns=REPORT_DATE&sortTypes=-1';
      const j = await fetchWithTimeout(url, 12000).then(r => r.json());
      rows = ((j.result || {}).data) || [];
      map = {};
      rows.forEach(r => {
        const d = (r.REPORT_DATE || '').slice(0, 10);
        map[d] = {
          grossMargin: r.GROSS_PROFIT_RATIO != null ? r.GROSS_PROFIT_RATIO / 100 : null,
          netMargin: r.NET_PROFIT_RATIO != null ? r.NET_PROFIT_RATIO / 100 : null,
          roe: r.ROE_AVG != null ? r.ROE_AVG / 100 : null,
        };
      });
    }
  } catch (e) { return; }
  if (!map) return;
  // 按报告期结束日匹配；panel 的 end 是 Date
  rec.panel.list.forEach(p => {
    const d = p.end instanceof Date ? p.end.toISOString().slice(0, 10) : String(p.end || '').slice(0, 10);
    const m = map[d] || map[d.slice(0, 7) + '-' + d.slice(8)];
    if (m) { p.grossMargin = m.grossMargin; p.netMargin = m.netMargin; p.roe = m.roe; }
  });
}
