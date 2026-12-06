/* ============================================================================
 * Crowding Engine — 拥挤度计算与个股拥挤度接口
 * ----------------------------------------------------------------------------
 * 提供：
 *   1. 纯函数：分位、平滑、多维拥挤度合成、市场状态判定
 *   2. CrowdingAPI：供外部项目读取个股/行业拥挤度历史数据的统一接口
 *
 * 用法（浏览器）：
 *   <script src="crowding_engine.js"></script>
 *   const api = new CrowdingAPI(data, derived, history);
 *   api.stockSeries('00700', {dim:'ratio', smooth:10});   // 个股拥挤度历史
 *   api.stockLatest('00700');                              // 最新个股拥挤度
 *   api.industrySeries('Banks', {dim:'composite'});        // 行业多维拥挤度
 *
 * 无外部依赖，可在 Node.js 中 require 使用。
 * ========================================================================== */
(function(root, factory){
  const api = factory();
  if(typeof module === 'object' && module.exports) module.exports = api;
  if(root) root.CrowdingEngine = api;
})(typeof window !== 'undefined' ? window : null, function(){
  'use strict';

  // ---------- 基础统计函数 ----------
  function smooth(arr, n){
    if(!arr || n <= 1) return arr ? arr.slice() : [];
    const out = new Array(arr.length);
    let sum = 0;
    for(let i = 0; i < arr.length; i++){
      sum += arr[i];
      if(i >= n) sum -= arr[i-n];
      out[i] = sum / Math.min(i+1, n);
    }
    return out;
  }

  // 当前值在历史序列中的百分位（扩张窗口用完整历史）
  function pctRank(arr, v){
    if(!arr.length) return 50;
    let c = 0;
    for(let i = 0; i < arr.length; i++) if(arr[i] <= v) c++;
    return c / arr.length * 100;
  }

  // 扩张窗口分位序列：t 时刻只用 0..t 的数据，无前视
  function pctRankSeries(arr){
    const sorted = [], out = new Array(arr.length);
    for(let t = 0; t < arr.length; t++){
      const v = arr[t];
      let lo = 0, hi = sorted.length;
      while(lo < hi){ const m = (lo+hi)>>1; if(sorted[m] <= v) lo = m+1; else hi = m; }
      sorted.splice(lo, 0, v);
      out[t] = (lo+1) / sorted.length * 100;
    }
    return out;
  }

  function mean(a){ return a.length ? a.reduce((s,x)=>s+x,0)/a.length : 0; }
  function std(a){
    if(a.length < 2) return 0;
    const m = mean(a);
    return Math.sqrt(a.reduce((s,x)=>s+(x-m)*(x-m),0)/a.length);
  }
  // 横截面 z-score（当天所有行业的均值和标准差）
  function crossZMatrix(seriesMap){
    const keys = Object.keys(seriesMap);
    if(!keys.length) return {};
    const N = seriesMap[keys[0]].length, out = {};
    keys.forEach(k => out[k] = new Array(N).fill(50));
    for(let t = 0; t < N; t++){
      const vals = keys.map(k => seriesMap[k][t] || 0);
      const m = mean(vals), s = std(vals);
      keys.forEach(k => out[k][t] = s > 1e-9 ? 50 + (seriesMap[k][t]-m)/s*15 : 50);
    }
    return out;
  }

  // ---------- 多维拥挤度合成 ----------
  // dims: ratio(成交占比) / turnover(换手率) / momentum(价格动量) / volatility(波动率)
  // 关键：拥挤度是「同一时点横截面上相对其他行业有多拥挤」，因此用横截面分位，
  //       而非时间序列扩张分位（后者会把趋势噪音放大，导致信号频繁穿越阈值）。
  // 输入 seriesMap: {dim: seriesByIndustry} （若传单行业则是 {dim: values}）
  // 返回：每个行业的 0-100 合成分位序列 map
  const DIM_WEIGHTS = { ratio:0.45, turnover:0.30, momentum:0.10, volatility:0.15 };

  // 横截面分位矩阵：对每一天，计算每个行业在当天横截面中的百分位
  function crossPctMatrix(seriesMap){
    const inds = Object.keys(seriesMap);
    if(!inds.length) return {};
    const N = seriesMap[inds[0]].length, out = {};
    inds.forEach(k => out[k] = new Array(N).fill(50));
    for(let t = 0; t < N; t++){
      const vals = inds.map(k => seriesMap[k][t] || 0);
      const sorted = vals.slice().sort((a,b)=>a-b);
      inds.forEach((k,ki) => {
        let lo=0,hi=sorted.length;
        while(lo<hi){const m=(lo+hi)>>1; if(sorted[m]<=vals[ki])lo=m+1;else hi=m;}
        out[k][t]=(lo+1)/sorted.length*100;
      });
    }
    return out;
  }

  // 合成：对单行业各维度做扩张窗口分位后按权重合成 0-100 分数。
  // 注意：调用方应先对各维度做时间平滑（与单维口径一致），否则噪音会被放大。
  function compositeCrowding(seriesMap, weights){
    const w = weights || DIM_WEIGHTS;
    const pct = {};
    Object.keys(seriesMap).forEach(k => pct[k] = pctRankSeries(seriesMap[k]));
    const keys = Object.keys(w).filter(k => pct[k]);
    const N = pct[keys[0]].length, out = new Array(N).fill(50);
    let wsum = keys.reduce((s,k)=>s+w[k],0) || 1;
    for(let t = 0; t < N; t++){
      let v = 0;
      keys.forEach(k => v += pct[k][t] * w[k]);
      out[t] = v / wsum;
    }
    return out;
  }

  // 市场状态：基于全市场平均拥挤度与波动水平，分 calm/normal/stressed
  function marketState(avgPct, avgVolPct){
    if(avgPct >= 70 || avgVolPct >= 75) return 'stressed';
    if(avgPct <= 35 && avgVolPct <= 40) return 'calm';
    return 'normal';
  }

  // 状态自适应阈值：高波动市场收紧买入、放宽卖出（更防御）
  function adaptiveThresholds(state, base){
    const b = base || {buy:50, sell:55};
    if(state === 'stressed') return {buy: Math.max(20, b.buy-10), sell: Math.min(90, b.sell+10)};
    if(state === 'calm') return {buy: Math.min(80, b.buy+5), sell: Math.max(30, b.sell-5)};
    return {buy:b.buy, sell:b.sell};
  }

  // ---------- 个股拥挤度接口 ----------
  class CrowdingAPI {
    constructor(data, derived, history, apiData){
      const g = (typeof window !== 'undefined') ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
      this.data = data || g.CROWD_DATA || null;
      this.derived = derived || g.CROWD_DERIVED || null;
      this.history = history || g.CROWD_HISTORY || null;
      this.apiData = apiData || g.CROWD_API_DATA || null;
      this._cache = {};
    }

    // 该代码是否属于 GICS 二级行业分类
    inUniverse(code){
      return !!(this.data && this.data.universe && this.data.universe[code]);
    }

    industryOf(code){
      return this.inUniverse(code) ? this.data.universe[code][1] : null;
    }

    // 数据元信息：供外部项目判断口径与可用区间
    meta(){
      const dates = this.seriesDates();
      return {
        stockDays: dates.length,
        start: dates[0] || null,
        end: dates[dates.length-1] || null,
        years: dates.length ? +(dates.length/252).toFixed(1) : 0,
        nStocks: (this.apiData && this.apiData.ratio) ? Object.keys(this.apiData.ratio).length : 0,
        industryDays: (this.history && this.history.dates) ? this.history.dates.length : 0,
        scale: (this.apiData && this.apiData.scale) || 1
      };
    }

    // 个股成交占比序列 = 个股成交额 / 全市场成交额
    // 注意：现有 data.js 仅存行业级成交，个股级成交来自 derived.mcapStock 的当日值；
    //       若需完整个股历史，请加载 api-data.js（由 build_api_data.py 生成）
    stockRatioSeries(code){
      const key = 'sr:' + code;
      if(this._cache[key]) return this._cache[key];
      const src = (this.data && this.data.stockRatio) || (this.apiData && this.apiData.ratio) || {};
      const s = src[code];
      // ratio 存的是 share*10000 的整数，还原为份额
      const scale = (this.apiData && this.apiData.scale) || 1;
      return this._cache[key] = s ? s.map(v=>v/scale) : null;
    }

    // 返回该接口覆盖的日期轴：优先 12 年 api-data.js，回退 data.js（近2年）
    seriesDates(){
      if(this.apiData && this.apiData.dates && this.apiData.dates.length) return this.apiData.dates;
      if(this.history && this.history.dates && this.history.dates.length) return this.history.dates;
      return (this.data && this.data.dates) || [];
    }

    // 个股拥挤度历史：返回 [{date, score}] 或纯数值数组（12年全样本）
    stockSeries(code, opts){
      opts = opts || {};
      const sn = opts.smooth || 10;
      const asObjects = !!opts.objects;
      const raw = this.stockRatioSeries(code);
      if(!raw) return null;
      const sm = smooth(raw, sn);
      const pct = pctRankSeries(sm);
      const dates = this.seriesDates();
      if(asObjects) return pct.map((v,i)=>({date:dates[i]||null, score:Math.round(v*10)/10}));
      return pct.map(v=>Math.round(v*10)/10);
    }

    // 个股最新拥挤度
    stockLatest(code, opts){
      const s = this.stockSeries(code, opts);
      return s && s.length ? s[s.length-1] : null;
    }

    // 行业多维拥挤度历史（基于 history.js 长历史）
    industrySeries(ind, opts){
      opts = opts || {};
      const H = this.history;
      if(!H || !H.ind[ind]) return null;
      const dim = opts.dim || 'composite';
      const i = H.ind[ind];
      if(dim !== 'composite') return i[dim] ? pctRankSeries(smooth(i[dim], opts.smooth||10)) : null;
      const sm = opts.smooth || 10;
      return compositeCrowding({
        ratio:smooth(i.a, sm), turnover:smooth(i.turn||[], sm),
        momentum:smooth(i.mom||[], sm), volatility:smooth(i.vol||[], sm)
      }, opts.weights);
    }

    // 行业最新多维拥挤度（含各维度分项）
    industryLatest(ind, opts){
      opts = opts || {};
      const H = this.history;
      if(!H || !H.ind[ind]) return null;
      const i = H.ind[ind], sn = opts.smooth || 10;
      return {
        ratio: pctRankSeries(smooth(i.a, sn)).slice(-1)[0],
        turnover: pctRankSeries(smooth(i.turn||[], sn)).slice(-1)[0],
        momentum: pctRankSeries(smooth(i.mom||[], sn)).slice(-1)[0],
        volatility: pctRankSeries(smooth(i.vol||[], sn)).slice(-1)[0],
        composite: this.industrySeries(ind, {dim:'composite', smooth:sn}).slice(-1)[0]
      };
    }

    // 全行业横截面最新拥挤度排名
    ranking(opts){
      const H = this.history;
      if(!H) return [];
      opts = opts || {};
      return H.eligible.map(ind => ({
        industry: ind,
        score: Math.round(this.industrySeries(ind, opts).slice(-1)[0]*10)/10
      })).sort((a,b)=>b.score-a.score);
    }
  }

  return {
    smooth, pctRank, pctRankSeries, mean, std, crossZMatrix,
    compositeCrowding, marketState, adaptiveThresholds,
    CrowdingAPI, DIM_WEIGHTS
  };
});
