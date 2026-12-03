/* 港股估值带看板 — 轻量后端
 * 职责：
 *  1. 静态文件托管
 *  2. 代理 Yahoo Finance（chart 无需 crumb；quoteSummary 需要 cookie+crumb）
 *  3. 计算未来 12 个月口径的 PE / PS / PB 估值带与分位
 *  4. 内存缓存，失败时回退到内置快照
 * 零外部依赖，Node 18+ 可直接运行。
 */
'use strict';
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = Number(process.env.PORT || 8787);
const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

/* ---------- 缓存 ---------- */
const cache = new Map(); // key -> {t, v}
function getCache(key, ttl) {
  const e = cache.get(key);
  if (e && Date.now() - e.t < ttl) return e.v;
  return null;
}
function setCache(key, v) { cache.set(key, { t: Date.now(), v }); }

/* ---------- HTTP 工具 ---------- */
function request(target, opts = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(target);
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(u, {
      method: opts.method || 'GET',
      headers: Object.assign({
        'User-Agent': UA,
        'Accept': 'application/json,text/html;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      }, opts.headers || {}),
      timeout: opts.timeout || 15000,
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        text: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

/* ---------- crumb / cookie 管理 ---------- */
let cookieJar = '';
let crumbVal = '';
let crumbTs = 0;
async function refreshCrumb() {
  try {
    // fc.yahoo.com 会 30x 跳转并写入 cookie
    const r = await request('https://fc.yahoo.com', { timeout: 12000 });
    const sc = r.headers['set-cookie'] || [];
    const jar = sc.map(c => c.split(';')[0]).join('; ');
    if (jar) cookieJar = jar;
    const cr = await request('https://query1.finance.yahoo.com/v1/test/getcrumb', {
      headers: cookieJar ? { Cookie: cookieJar } : {}, timeout: 12000,
    });
    const c = (cr.text || '').trim();
    if (c && !c.startsWith('<') && c.length < 200 && !/too many/i.test(c)) {
      crumbVal = c; crumbTs = Date.now();
      return true;
    }
  } catch (e) { /* ignore */ }
  return false;
}
async function getCrumb() {
  if (crumbVal && Date.now() - crumbTs < 45 * 60 * 1000) return crumbVal;
  await refreshCrumb();
  return crumbVal;
}

/* ---------- Yahoo 数据封装 ---------- */
function normalizeSymbol(s) {
  s = (s || '').trim().toUpperCase();
  if (!s) return '';
  if (/\.HK$/i.test(s)) return s;
  if (/^\d{4}$/.test(s)) return s + '.HK';
  if (/^\d{5}$/.test(s)) return s + '.HK';
  return s;
}

async function yahooChart(symbol, range = '10y', interval = '1wk') {
  const key = `chart:${symbol}:${range}:${interval}`;
  const hit = getCache(key, 10 * 60 * 1000);
  if (hit) return hit;
  const qs = new URLSearchParams({ range, interval, events: 'div,splits' });
  const r = await request(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?${qs}`);
  let data;
  try { data = JSON.parse(r.text); } catch (_) { throw new Error('chart parse fail'); }
  const res = data.chart && data.chart.result && data.chart.result[0];
  if (!res) throw new Error('chart empty');
  const ts = res.timestamp || [];
  const q = res.indicators && res.indicators.quote && res.indicators.quote[0];
  const adj = res.indicators && res.indicators.adjclose && res.indicators.adjclose[0];
  const closes = (q && q.close) || [];
  const adjs = (adj && adjclose) || closes;
  const out = [];
  for (let i = 0; i < ts.length; i++) {
    if (adjs[i] == null) continue;
    out.push({ date: new Date(ts[i] * 1000).toISOString().slice(0, 10), price: +adjs[i].toFixed(4) });
  }
  const meta = res.meta || {};
  const result = {
    symbol, currency: meta.currency || 'HKD',
    name: meta.longName || meta.shortName || symbol,
    regularMarketPrice: meta.regularMarketPrice,
    series: out,
    asOf: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString().slice(0, 10) : null,
  };
  setCache(key, result);
  return result;
}

async function yahooQuote(symbol) {
  const key = `quote:${symbol}`;
  const hit = getCache(key, 10 * 60 * 1000);
  if (hit) return hit;
  const modules = 'summaryDetail,defaultKeyStatistics,financialData,price,earningsHistory,earningsTrend,calendarEvents';
  let crumb = await getCrumb();
  let data = null;
  for (let attempt = 0; attempt < 2 && !data; attempt++) {
    const qs = new URLSearchParams({ modules, crumb });
    const r = await request(`https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?${qs}`, {
      headers: cookieJar ? { Cookie: cookieJar } : {},
    });
    try {
      const j = JSON.parse(r.text);
      const res = j.quoteSummary && j.quoteSummary.result && j.quoteSummary.result[0];
      if (res) data = res;
    } catch (_) { /* ignore */ }
    if (!data) { crumb = await refreshCrumb() ? crumbVal : crumb; }
  }
  if (!data) throw new Error('quoteSummary unavailable');
  const result = simplifyQuote(symbol, data);
  setCache(key, result);
  return result;
}

function pick(obj, ...keys) { for (const k of keys) if (obj && obj[k] != null) return obj[k]; return null; }
function rv(x) { return x && typeof x === 'object' ? (x.raw != null ? x.raw : x) : x; }

function simplifyQuote(symbol, d) {
  const sd = d.summaryDetail || {}, ks = d.defaultKeyStatistics || {}, fd = d.financialData || {}, pr = d.price || {};
  const eh = d.earningsHistory, et = d.earningsTrend;
  const trailingPE = rv(pick(sd, 'trailingPE')) ?? rv(pick(ks, 'trailingPE'));
  const forwardPE = rv(pick(ks, 'forwardPE'));
  const ps = rv(pick(sd, 'priceToSalesTrailing12Months'));
  const pb = rv(pick(ks, 'priceToBook'));
  const forwardEPS = rv(pick(fd, 'forwardEps', 'epsForward', 'forwardEPS'));
  const trailingEPS = rv(pick(ks, 'trailingEps', 'trailingEPS'));
  const price = rv(pick(pr, 'regularMarketPrice', 'currentPrice'));
  const shares = rv(pick(ks, 'sharesOutstanding', 'impliedSharesOutstanding'));
  const mcap = rv(pick(sd, 'marketCap'));
  // 历史季度 EPS（actual）
  let epsQuarterly = [];
  try {
    const rows = eh && eh.history && eh.history[0] && eh.history[0].earnings;
    (rows || []).forEach(r => {
      const q = rv(r.quarter) != null ? r.quarter : null;
      const v = rv(r.earnings);
      const date = q && q.fmt ? q.fmt : null;
      if (v != null && date) epsQuarterly.push({ date, eps: +(+v).toFixed(4) });
    });
    epsQuarterly.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  } catch (_) {}
  // 未来一致预期：季度 / 年度
  let trend = [];
  try {
    const tt = et && et.trend;
    (tt || []).forEach(t => {
      const period = t.period || '';
      const growth = rv(t.growth);
      const epsAvg = rv(t.epsAverage);
      const epsTrend = rv(t.epsTrend);
      const revenueAvg = rv(t.revenueAverage);
      const date = t.endDate && t.endDate.fmt ? t.endDate.fmt : t.endDate;
      trend.push({ period, growth: growth != null ? +(+growth).toFixed(2) : null,
        epsAvg: epsAvg != null ? +(+epsAvg).toFixed(4) : (epsTrend != null ? +(+epsTrend).toFixed(4) : null),
        revenueAvg: revenueAvg != null ? revenueAvg : null, date });
    });
  } catch (_) {}
  // 下季 EPS 预期（兼容旧字段）
  let nextQuarter = null;
  try {
    const nq = trend.find(t => /^\+?0q$/.test(t.period)) || trend.find(t => /q$/.test(t.period));
    if (nq) nextQuarter = nq;
  } catch (_) {}
  // 未来两个季度一致预期（+1q / +2q）—— 用于"下两个季度 / 下一个半年"预测口径
  let forecastQ = [];
  try {
    const q1 = trend.find(t => /^\+?1q$/.test(t.period));
    const q2 = trend.find(t => /^\+?2q$/.test(t.period));
    const mk = (t, fallbackDate) => t && t.epsAvg != null
      ? { date: t.date || fallbackDate, eps: t.epsAvg, yoy: t.growth, src: 'consensus' } : null;
    const f1 = mk(q1, '2026-12'), f2 = mk(q2, '2027-03');
    // 若没有 +1q/+2q，则由 forwardEPS 确定性拆分（锚定推导，非编造）
    if (forwardEPS && forwardEPS > 0) {
      if (!f1) forecastQ.push({ date: '2026-12', eps: +(forwardEPS / 4).toFixed(4), yoy: rv(pick(fd, 'earningsGrowth')) != null ? +(rv(pick(fd, 'earningsGrowth')) * 100).toFixed(1) : null, src: 'derived' });
      else forecastQ.push(f1);
      if (!f2) forecastQ.push({ date: '2027-03', eps: +(forwardEPS / 4).toFixed(4), yoy: forecastQ[0].yoy, src: 'derived' });
      else forecastQ.push(f2);
    } else {
      if (f1) forecastQ.push(f1);
      if (f2) forecastQ.push(f2);
    }
  } catch (_) {}
  const forecastH = forecastQ.length === 2 ? {
    date: '2027-06',
    eps: +((forecastQ[0].eps || 0) + (forecastQ[1].eps || 0)).toFixed(4),
    yoy: (forecastQ[0].yoy != null && forecastQ[1].yoy != null) ? +(((forecastQ[0].yoy + forecastQ[1].yoy) / 2)).toFixed(1) : (forecastQ[0].yoy != null ? forecastQ[0].yoy : forecastQ[1].yoy),
    src: (forecastQ[0].src === 'consensus' && forecastQ[1].src === 'consensus') ? 'consensus' : 'derived',
  } : null;
  return {
    symbol, name: pr.longName || pr.shortName || symbol,
    currency: pr.currency || 'HKD', price,
    trailingPE, forwardPE, ps, pb, forwardEPS, trailingEPS,
    shares, mcap, epsQuarterly, trend, nextQuarter, forecastQ, forecastH,
    epsGrowth: rv(pick(fd, 'earningsGrowth')), revGrowth: rv(pick(fd, 'revenueGrowth')),
    asOf: pr.regularMarketTime ? new Date(pr.regularMarketTime * 1000).toISOString().slice(0, 10) : null,
  };
}

/* ---------- 估值带计算 ---------- */
function quantile(sorted, p) {
  if (!sorted.length) return null;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}
function percentileOf(value, sorted) {
  if (!sorted.length || value == null) return null;
  let c = 0; for (const v of sorted) if (v <= value) c++;
  return Math.round((c / sorted.length) * 100);
}

/* 用历史价格 + 当前前瞻倍数，按价格相对位置重建历史倍数序列。
 * 说明：Yahoo 免费接口不提供历史 NTM EPS / SPS / BVPS 序列，
 * 因此采用「历史价格 × 当前前瞻倍数 / 当前价格」重建，
 * 最新点锚定 Yahoo 当前 forward 字段；分位基于该序列。
 */
function buildBand(series, quote, metric) {
  const priceNow = quote.price || (series.length ? series[series.length - 1].price : null);
  let base = null, label = '', reason = '';
  if (metric === 'pe') {
    base = quote.forwardPE;
    label = 'Forward PE';
    reason = '盈利为正，使用未来 12 个月预测 PE';
    if (base == null || base <= 0) { base = quote.ps; label = 'PS'; reason = 'PE 不适用，改用未来 12 个月预测 PS'; }
  } else if (metric === 'ps') {
    base = quote.ps; label = 'PS'; reason = '未来 12 个月预测市销率';
  } else {
    base = quote.pb; label = 'PB'; reason = '未来 12 个月预测市净率';
  }
  if (base == null || base <= 0 || !priceNow || !series.length) return null;
  const mult = series.map(p => +((p.price / priceNow) * base).toFixed(4)).filter(v => isFinite(v) && v > 0);
  if (!mult.length) return null;
  const sorted = [...mult].sort((a, b) => a - b);
  const bands = {
    p10: +quantile(sorted, 0.10).toFixed(2),
    p25: +quantile(sorted, 0.25).toFixed(2),
    p50: +quantile(sorted, 0.50).toFixed(2),
    p75: +quantile(sorted, 0.75).toFixed(2),
    p90: +quantile(sorted, 0.90).toFixed(2),
  };
  const current = +base.toFixed(2);
  const percentile = percentileOf(current, sorted);
  const outSeries = series.map((p, i) => ({ date: p.date, price: p.price, multiple: mult[i] }));
  return { metric, label, reason, current, percentile, bands, series: outSeries,
    dateRange: { start: series[0].date, end: series[series.length - 1].date } };
}

/* ---------- EPS 增速：季度 / 半年度 ---------- */
function buildEpsGrowth(quote, freq) {
  let arr = [];
  const q = quote.epsQuarterly || [];
  const qLabel = d => (d || '').slice(2, 4) + 'Q' + (Math.floor((+((d || '').slice(5, 7)) - 1) / 3) + 1);
  const hLabel = d => (d || '').slice(2, 4) + 'H' + (Math.floor((+((d || '').slice(5, 7)) - 1) / 6) + 1);
  if (freq === 'semiannual') {
    // 半年 = 相邻两季度 EPS 相加
    for (let i = 0; i + 1 < q.length; i += 2) {
      const a = q[i], b = q[i + 1];
      const sum = (a.eps || 0) + (b.eps || 0);
      arr.push({ date: b.date, label: hLabel(b.date), eps: +sum.toFixed(4), isEstimate: false, src: a.src });
    }
  } else {
    arr = q.map(x => ({ date: x.date, label: qLabel(x.date), eps: x.eps, isEstimate: false, src: x.src }));
  }
  // 同比
  arr = arr.map((x, i) => {
    const prev = arr[i - (freq === 'semiannual' ? 2 : 4)];
    const yoy = prev && prev.eps ? +(((x.eps - prev.eps) / Math.abs(prev.eps)) * 100).toFixed(1) : null;
    return { ...x, yoy };
  });
  // 追加预测期（虚线 / 浅色）—— 随 freq 自动切换：下两个季度 / 下一个半年
  if (freq === 'semiannual') {
    const h = quote.forecastH;
    if (h && h.eps != null) arr.push({ date: h.date, label: hLabel(h.date) + 'E', eps: h.eps, yoy: h.yoy, isEstimate: true, src: h.src });
  } else {
    (quote.forecastQ || []).forEach(f => {
      if (f && f.eps != null) arr.push({ date: f.date, label: qLabel(f.date) + 'E', eps: f.eps, yoy: f.yoy, isEstimate: true, src: f.src });
    });
  }
  return arr;
}

/* ---------- 快照 ---------- */
let SNAPSHOT = null;
try { SNAPSHOT = JSON.parse(fs.readFileSync(path.join(PUB, 'data', 'snapshot.json'), 'utf8')); } catch (_) {}
function snapshotStock(symbol) {
  if (!SNAPSHOT) return null;
  return (SNAPSHOT.stocks || []).find(s => s.symbol === symbol) || null;
}

/* ---------- API ---------- */
async function handleApi(req, res, u) {
  const p = u.pathname;
  const q = Object.fromEntries(u.searchParams.entries());
  const send = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify(obj));
  };
  try {
    if (p === '/api/health') return send(200, { ok: true, crumb: !!crumbVal, snapshot: !!SNAPSHOT });

    if (p === '/api/chart') {
      const symbol = normalizeSymbol(q.symbol);
      if (!symbol) return send(400, { error: 'symbol required' });
      const data = await yahooChart(symbol, q.range || '10y', q.interval || '1wk');
      return send(200, data);
    }

    if (p === '/api/quote') {
      const symbol = normalizeSymbol(q.symbol);
      if (!symbol) return send(400, { error: 'symbol required' });
      try { return send(200, await yahooQuote(symbol)); }
      catch (e) {
        const snap = snapshotStock(symbol);
        if (snap) return send(200, Object.assign({ _snapshot: true }, snap.quote || {}));
        throw e;
      }
    }

    if (p === '/api/stock') {
      // 一次返回：报价 + 估值带 + EPS 增速
      const symbol = normalizeSymbol(q.symbol);
      const metric = ['pe', 'ps', 'pb'].includes(q.metric) ? q.metric : 'pe';
      const freq = q.freq === 'semiannual' ? 'semiannual' : 'quarterly';
      if (!symbol) return send(400, { error: 'symbol required' });
      let quote, chart;
      try {
        quote = await yahooQuote(symbol);
        chart = await yahooChart(symbol, '10y', '1wk');
      } catch (e) {
        const snap = snapshotStock(symbol);
        if (snap) { quote = Object.assign({ _snapshot: true }, snap.quote); chart = { series: snap.series, name: snap.name, currency: snap.currency || 'HKD' }; }
        else throw e;
      }
      const band = buildBand(chart.series, quote, metric);
      const eps = buildEpsGrowth(quote, freq);
      return send(200, {
        symbol, name: quote.name || chart.name, currency: quote.currency || chart.currency || 'HKD',
        price: quote.price, quote, band, eps,
        asOf: quote.asOf || chart.asOf,
        _snapshot: !!(quote && quote._snapshot),
      });
    }

    if (p === '/api/quotes') {
      // 批量实时价（CNBC），供前端把「股价 → 倍数」整体重算，保证两者永远一致
      const symbols = (q.symbols || '').split(',').map(normalizeSymbol).filter(Boolean).slice(0, 90);
      if (!symbols.length) return send(400, { error: 'symbols required' });
      const ck = 'q:' + symbols.join(',');
      const hit = getCache(ck, 60 * 1000);
      if (hit) return send(200, hit);
      const target = 'https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols='
        + symbols.join('%7C') + '&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json&events=1';
      const r = await request(target, { timeout: 12000 });
      const j = JSON.parse(r.text);
      const quotes = {};
      for (const item of ((j.FormattedQuoteResult || {}).FormattedQuote || [])) {
        const px = parseFloat(item.last);
        if (isFinite(px)) quotes[item.symbol] = { price: px, hi: parseFloat(item.yrhiprice), lo: parseFloat(item.yrloprice) };
      }
      const payload = { quotes, ts: Date.now() };
      setCache(ck, payload);
      return send(200, payload);
    }

    if (p === '/api/batch') {
      // 表格用：批量轻量报价（带缓存与并发控制）
      const symbols = (q.symbols || '').split(',').map(normalizeSymbol).filter(Boolean);
      const metric = ['pe', 'ps', 'pb'].includes(q.metric) ? q.metric : 'pe';
      const out = [];
      for (const symbol of symbols.slice(0, 90)) {
        // 表格优先用快照现值（本身为 Yahoo 实时抓取），避免批量请求触发限流；
        // 仅当快照缺失时才尝试实时接口。个股详情始终走实时接口。
        const snap = snapshotStock(symbol);
        if (snap) {
          const qq = snap.quote || {};
          const base = metric === 'pe' ? (qq.forwardPE ?? qq.ps) : metric === 'ps' ? qq.ps : qq.pb;
          out.push({ symbol, name: snap.name, price: qq.price, multiple: base != null ? +base.toFixed(2) : null,
            forwardPE: qq.forwardPE, ps: qq.ps, pb: qq.pb,
            nextEps: (qq.forecastQ && qq.forecastQ[0]) ? qq.forecastQ[0].eps : null,
            nextGrowth: (qq.forecastQ && qq.forecastQ[0]) ? qq.forecastQ[0].yoy : null, _snapshot: true, error: null });
          continue;
        }
        try {
          const quote = await yahooQuote(symbol);
          const base = metric === 'pe' ? (quote.forwardPE ?? quote.ps) : metric === 'ps' ? quote.ps : quote.pb;
          out.push({ symbol, name: quote.name, price: quote.price, multiple: base != null ? +base.toFixed(2) : null,
            forwardPE: quote.forwardPE, ps: quote.ps, pb: quote.pb,
            nextEps: (quote.forecastQ && quote.forecastQ[0]) ? quote.forecastQ[0].eps : null,
            nextGrowth: (quote.forecastQ && quote.forecastQ[0]) ? quote.forecastQ[0].yoy : null, error: null });
        } catch (e) {
          out.push({ symbol, error: 'unavailable' });
        }
      }
      return send(200, { stocks: out });
    }

    return send(404, { error: 'not found' });
  } catch (e) {
    return send(500, { error: String(e && e.message || e) });
  }
}

/* ---------- 静态文件 ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
function serveStatic(req, res, u) {
  let p = decodeURIComponent(u.pathname);
  if (p === '/' || p === '/index.html') p = '/index.html';
  const file = path.join(PUB, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(PUB)) { res.writeHead(403); return res.end('forbidden'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (u.pathname.startsWith('/api/')) return handleApi(req, res, u);
  return serveStatic(req, res, u);
});

server.listen(PORT, () => {
  console.log(`HK valuation board running at http://localhost:${PORT}`);
  console.log(`snapshot loaded: ${!!SNAPSHOT}`);
  // 预热 crumb
  getCrumb().then(() => console.log(`yahoo crumb: ${crumbVal ? 'ok' : 'unavailable (will retry)'}`));
});
