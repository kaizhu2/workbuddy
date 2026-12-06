/* ============================================================================
 * Multi-Market Crowding Engine — 统一抽象接口
 * ----------------------------------------------------------------------------
 * 屏蔽 港股(hk) / 美股(us) / A股(cn) 的数据差异，提供统一方法：
 *
 *   const engine = new MarketEngine();
 *   engine.markets();                              // 支持的市场列表
 *   engine.meta('us');                             // 市场元信息
 *   engine.dates('us');                            // 日期轴
 *   engine.stockSeries('AAPL',{market:'us',smooth:10,objects:true}); // 个股分位历史
 *   engine.stockLatest('AAPL',{market:'us'});      // 个股最新分位
 *   engine.industrySeries('Banks',{market:'hk',dim:'ratio'});
 *   engine.industryLatest('Banks',{market:'hk'});
 *   engine.ranking('cn');                          // 行业横截面排名
 *   engine.themeSeries(['600519','000858'],{market:'cn',smooth:10}); // 自由组合分位历史
 *   engine.themeLatest([...],{market:'cn'});
 *   engine.resolve('AAPL','us');                   // 代码 -> 名称/行业
 *
 * 依赖：window.CROWD_MARKETS (market-data.js), window.CROWD_MARKET_STOCK (market-api.js)
 * 计算函数复用 window.CrowdingEngine (crowding_engine.js)，无则内置回退。
 * 可在浏览器与 Node.js (require) 中使用。
 * ========================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MarketEngine = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  const G = (typeof window !== 'undefined') ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  const C = G.CrowdingEngine || {};

  // ---------- 基础计算（优先复用 CrowdingEngine） ----------
  function smooth(arr, n) {
    if (C.smooth) return C.smooth(arr, n);
    if (!arr || n <= 1) return arr ? arr.slice() : [];
    const out = new Array(arr.length), N = arr.length;
    let sum = 0;
    for (let i = 0; i < N; i++) {
      sum += arr[i];
      if (i >= n) sum -= arr[i - n];
      out[i] = sum / Math.min(i + 1, n);
    }
    return out;
  }
  function pctRankSeries(arr) {
    if (C.pctRankSeries) return C.pctRankSeries(arr);
    const sorted = [], out = new Array(arr.length);
    for (let t = 0; t < arr.length; t++) {
      const v = arr[t];
      let lo = 0, hi = sorted.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] <= v) lo = m + 1; else hi = m; }
      sorted.splice(lo, 0, v);
      out[t] = (lo + 1) / sorted.length * 100;
    }
    return out;
  }
  function pctRank(arr, v) {
    if (C.pctRank) return C.pctRank(arr, v);
    if (!arr.length) return 50;
    let c = 0;
    for (let i = 0; i < arr.length; i++) if (arr[i] <= v) c++;
    return c / arr.length * 100;
  }
  function mean(a) { return a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0; }

  // ---------- 统一市场引擎 ----------
  class MarketEngine {
    constructor(data, stockData) {
      this.data = data || G.CROWD_MARKETS || null;
      this.stockData = stockData || G.CROWD_MARKET_STOCK || null;
      this._cache = {};
    }

    _market(m) {
      const key = m || 'hk';
      if (!this.data || !this.data.markets || !this.data.markets[key]) return null;
      return this.data.markets[key];
    }
    _stock(m) {
      const key = m || 'hk';
      if (!this.stockData || !this.stockData.stocks || !this.stockData.stocks[key]) return null;
      return this.stockData.stocks[key];
    }

    // 支持的市场列表：[{code,name,markets...}]
    markets() {
      if (!this.data || !this.data.meta) return [];
      return this.data.meta.markets.map(c => ({
        code: c,
        name: this.data.meta.perMarket[c].name,
        days: this.data.meta.perMarket[c].days,
        industries: this.data.meta.perMarket[c].ind,
        stocks: this.data.meta.perMarket[c].stocks
      }));
    }

    // 市场元信息
    meta(m) {
      const mk = this._market(m), st = this._stock(m);
      if (!mk) return null;
      const dates = mk.dates || [];
      return {
        code: mk.code, name: mk.name, currency: mk.currency,
        start: dates[0] || null, end: dates[dates.length - 1] || null,
        days: dates.length, years: dates.length ? +(dates.length / 252).toFixed(1) : 0,
        industries: Object.keys(mk.ind).length,
        stocks: Object.keys(mk.universe).length,
        stockHistoryDays: st ? st.dates.length : 0,
        scale: st ? st.scale : 10000
      };
    }

    // 日期轴
    dates(m) {
      const mk = this._market(m);
      return mk ? mk.dates.slice() : [];
    }

    // 代码解析：code -> {name, industry, sector} 或 null
    resolve(code, m) {
      const mk = this._market(m);
      if (!mk || !mk.universe[code]) return null;
      const u = mk.universe[code];
      return { name: u[0], industry: u[1], sector: u[2] };
    }

    // 预设主题 / 全部主题
    themes(m) {
      if (!this.data || !this.data.themes) return [];
      return m ? (this.data.themes[m] || []) : this.data.themes;
    }

    // ---------- 个股拥挤度 ----------
    _stockRatioSeries(code, m) {
      const st = this._stock(m);
      if (!st || !st.ratio[code]) return null;
      const key = m + ':' + code;
      if (this._cache[key]) return this._cache[key];
      const scale = st.scale || 10000;
      return this._cache[key] = st.ratio[code].map(v => v / scale);
    }

    // 个股成交占比原序列（未平滑）
    stockRatioSeries(code, opts) {
      opts = opts || {};
      return this._stockRatioSeries(code, opts.market);
    }

    // 个股拥挤度分位历史：number[] 或 [{date,score}]
    stockSeries(code, opts) {
      opts = opts || {};
      const raw = this._stockRatioSeries(code, opts.market);
      if (!raw) return null;
      const sm = smooth(raw, opts.smooth || 10);
      const pct = pctRankSeries(sm);
      const st = this._stock(opts.market);
      const dates = st ? st.dates : [];
      const round = v => Math.round(v * 10) / 10;
      return opts.objects ? pct.map((v, i) => ({ date: dates[i] || null, score: round(v) }))
                          : pct.map(round);
    }

    stockLatest(code, opts) {
      const s = this.stockSeries(code, opts);
      return s && s.length ? s[s.length - 1] : null;
    }

    // ---------- 行业拥挤度 ----------
    _industryRatio(ind, m, metric) {
      const mk = this._market(m);
      if (!mk || !mk.ind[ind]) return null;
      const a = mk.ind[ind][metric || 'a'] || [];
      const mktA = mk.mkt[metric || 'a'] || [];
      const N = Math.min(a.length, mktA.length);
      const out = new Array(N);
      for (let i = 0; i < N; i++) out[i] = mktA[i] > 0 ? a[i] / mktA[i] : 0;
      return out;
    }

    // 行业分位历史（单维 ratio / turnover 等由引擎提供）
    industrySeries(ind, opts) {
      opts = opts || {};
      const mk = this._market(opts.market);
      if (!mk || !mk.ind[ind]) return null;
      const dim = opts.dim || 'ratio';
      const sm = opts.smooth || 10;
      if (dim === 'ratio') {
        const r = this._industryRatio(ind, opts.market, 'a');
        return r ? pctRankSeries(smooth(r, sm)) : null;
      }
      // 若 history 引擎带多维数据（仅 hk 12年），交由 CrowdingAPI
      if (C.CrowdingAPI && opts.market === 'hk') {
        try {
          const api = new C.CrowdingAPI();
          const s = api.industrySeries(ind, { dim, smooth: sm });
          if (s) return s;
        } catch (e) { /* fall through */ }
      }
      const i = mk.ind[ind];
      if (i[dim]) return pctRankSeries(smooth(i[dim], sm));
      return null;
    }

    industryLatest(ind, opts) {
      const s = this.industrySeries(ind, opts);
      return s && s.length ? s[s.length - 1] : null;
    }

    // 全行业横截面排名
    ranking(m, opts) {
      opts = opts || {};
      const mk = this._market(m);
      if (!mk) return [];
      return Object.keys(mk.ind).map(ind => ({
        industry: ind,
        score: Math.round(this.industryLatest(ind, { market: m, smooth: opts.smooth || 10 }) * 10) / 10
      })).sort((a, b) => b.score - a.score);
    }

    // ---------- 自由主题组合 ----------
    // 组合成交占比 = 各成员股占比之和；再转分位
    themeRatioSeries(codes, opts) {
      opts = opts || {};
      const st = this._stock(opts.market);
      if (!st) return null;
      const list = (codes || []).filter(c => st.ratio[c]);
      if (!list.length) return null;
      const scale = st.scale || 10000;
      const N = st.dates.length;
      const out = new Array(N).fill(0);
      for (const c of list) {
        const arr = st.ratio[c];
        for (let i = 0; i < N; i++) out[i] += (arr[i] || 0) / scale;
      }
      return out;
    }

    themeSeries(codes, opts) {
      opts = opts || {};
      const raw = this.themeRatioSeries(codes, opts);
      if (!raw) return null;
      const sm = smooth(raw, opts.smooth || 10);
      const pct = pctRankSeries(sm);
      const st = this._stock(opts.market);
      const dates = st ? st.dates : [];
      const round = v => Math.round(v * 10) / 10;
      return opts.objects ? pct.map((v, i) => ({ date: dates[i] || null, score: round(v) }))
                          : pct.map(round);
    }

    themeLatest(codes, opts) {
      const s = this.themeSeries(codes, opts);
      return s && s.length ? s[s.length - 1] : null;
    }
  }

  return { MarketEngine, smooth, pctRankSeries, pctRank, mean };
});
