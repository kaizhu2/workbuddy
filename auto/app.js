
/* ============================================================
   通用渲染层
   ============================================================ */
(function(){
  var WD = ['周日','周一','周二','周三','周四','周五','周六'];

  function fx(n, d){
    if(n==null || isNaN(n)) return '—';
    return Number(n).toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d});
  }
  /* 数值转换（供 ECharts data 用）：fx 带千分位，+fx(1670,0) 会因 "1,670" 变 NaN，
     导致 ≥1000 的点断线。这里用 toFixed 后转 Number，永不产生千分位。 */
  function fxNum(n, d){
    if(n==null || isNaN(n)) return null;
    return Number(Number(n).toFixed(d));
  }
  /* 市场标签：A=沪深A股，HK=港交所，SEG=上市公司分部（非独立上市主体） */
  function mktLabel(m){
    if(m==='A') return 'A股';
    if(m==='HK') return '港股';
    if(m==='SEG') return '汽车分部';
    return m || '—';
  }
  /* 代码后缀 → 交易所简称，用于明确 A 股具体在沪/深 */
  function exchLabel(code){
    if(!code) return '';
    if(/\.SH$/i.test(code)) return '上交所';
    if(/\.SZ$/i.test(code)) return '深交所';
    if(/^\d{5}$/.test(code)) return '港交所';
    return '';
  }

  /* ---------- 各类别的取数适配器 ----------
     新增类别时，在这里加一个函数：返回 { columns, rows, summary, count, range } */
  var ADAPTERS = {

    maoyanDaily: function(){
      var D = window.MAOYAN_DATA;
      if(!D || !D.rows || !D.rows.length) return null;

      var rows = D.rows.filter(function(r){ return r.date >= '2026-01-01'; })
                       .sort(function(a,b){ return a.date < b.date ? -1 : 1; });

      var cum = 0;
      rows.forEach(function(r){ cum += r.box_wan; r.cum_yi = cum/10000; });

      var peak = rows.reduce(function(a,b){ return b.box_wan > a.box_wan ? b : a; });
      var low  = rows.reduce(function(a,b){ return b.box_wan < a.box_wan ? b : a; });

      var out = rows.map(function(r){
        var dt = new Date(r.date + 'T00:00:00');
        var wd = WD[dt.getDay()];
        return {
          date: r.date,
          wd: wd,
          wdCls: dt.getDay()===0 ? 'sun' : (dt.getDay()===6 ? 'sat' : ''),
          weekend: dt.getDay()===0 || dt.getDay()===6,
          box: r.box_wan,
          mom: r.mom_pct,
          cum: r.cum_yi,
          viewers: r.viewers_wan,
          shows: r.shows_wan,
          price: (r.viewers_wan > 0) ? r.box_wan / r.viewers_wan : null,
          films: r.films,
          champ: r.champion || '—',
          share: r.champ_share ? parseFloat(String(r.champ_share).replace('%','')) : null
        };
      }).reverse();   // 最新在上

      var total = cum/10000;
      var summary =
          '区间 <b>' + rows[0].date + ' ~ ' + rows[rows.length-1].date + '</b>'
        + '<span class="sep">|</span>YTD 累计 <b>' + fx(total,2) + '</b> 亿元'
        + '<span class="sep">|</span>日均 <b>' + fx(total*10000/rows.length,0) + '</b> 万元'
        + '<span class="sep">|</span>单日峰值 <b>' + fx(peak.box_wan/10000,2) + '</b> 亿（' + peak.date.slice(5) + '）'
        + '<span class="sep">|</span>单日谷值 <b>' + fx(low.box_wan,1) + '</b> 万（' + low.date.slice(5) + '）';

      return {
        rows: out,
        count: out.length,
        range: rows[0].date + ' ~ ' + rows[rows.length-1].date,
        updated: D.meta.generated_at,
        summary: summary,
        columns: [
          {key:'date',   label:'日期',     align:'left', type:'date'},
          {key:'wd',     label:'星期',     align:'left', type:'wd'},
          {key:'box',    label:'当日票房', unit:'万元',  digits:1},
          {key:'mom',    label:'环比',     unit:'%',     type:'pct', digits:1},
          {key:'cum',    label:'YTD 累计', unit:'亿元',  digits:2},
          {key:'viewers',label:'观影人次', unit:'万人',  digits:1},
          {key:'shows',  label:'场次',     unit:'万场',  digits:1},
          {key:'price',  label:'平均票价', unit:'元',    digits:1},
          {key:'films',  label:'影片数',   unit:'部',    digits:0},
          {key:'champ',  label:'当日票房冠军', align:'left', type:'champ'},
          {key:'share',  label:'冠军份额', unit:'%',     digits:1}
        ]
      };
    },

    /* -------- 澳门博彩毛收入（DICJ，月度） -------- */
    macauMonthly: function(){
      var D = window.MACAU_DATA;
      if(!D || !D.months || !D.months.length) return null;

      var Y = D.meta.year;
      var prevM = {};
      (D.prev_year_months || []).forEach(function(x){ prevM[x.m] = x.ggr; });

      var rows = D.months.map(function(d, i){
        var g   = d.ggr / 100;                       // 亿澳门元
        var prevBox = i > 0 ? D.months[i-1].ggr / 100 : (prevM[12] ? prevM[12] / 100 : null);
        var dim = daysIn(Y + '-' + (d.m < 10 ? '0' : '') + d.m);
        return {
          m:       mlab(d),
          mi:      d.m,
          ggr:     g,
          mom:     prevBox ? (g / prevBox - 1) * 100 : null,
          yoy:     d.yoy,
          perday:  g / dim,
          days:    dim,
          cum:     d.cum / 100,
          cumyoy:  d.cum_yoy,
          base19:  d.base2019 ? d.base2019 / 100 : null,
          recover: d.base2019 ? g / (d.base2019 / 100) * 100 : null
        };
      });

      var asc  = rows.slice();
      var desc = rows.slice().reverse();

      var peak = asc.reduce(function(a,b){ return b.ggr > a.ggr ? b : a; });
      var low  = asc.reduce(function(a,b){ return b.ggr < a.ggr ? b : a; });
      var last = asc[asc.length - 1];
      var first = asc[0];

      var summary =
          '区间 <b>' + Y + '-01 ~ ' + Y + '-' + (last.mi<10?'0':'') + last.mi + '</b>'
        + '<span class="sep">|</span>YTD 累计 <b>' + fx(last.cum,2) + '</b> 亿澳门元'
        + '<span class="sep">|</span>累计同比 <b class="' + (last.cumyoy>=0?'up':'down') + '">'
          + mPct(last.cumyoy) + '</b>'
        + '<span class="sep">|</span>最新月 <b>' + fx(last.ggr,2) + '</b> 亿（' + mPct(last.yoy) + '）'
        + '<span class="sep">|</span>单月峰值 <b>' + fx(peak.ggr,2) + '</b> 亿（' + peak.mi + '月）'
        + '<span class="sep">|</span>较 2019 同月 <b>' + fx(last.recover,1) + '%</b>'
        + '<span class="sep">|</span>首月同比 <b class="' + (first.yoy>=0?'up':'down') + '">'
          + mPct(first.yoy) + '</b>';

      var cols = [
        {key:'m',      label:'月份',        align:'left', type:'text'},
        {key:'ggr',    label:'毛收入',      unit:'亿澳门元', digits:2},
        {key:'mom',    label:'环比',        unit:'%',   type:'pct', digits:1},
        {key:'yoy',    label:'同比',        unit:'%',   type:'pct', digits:1},
        {key:'perday', label:'日均',        unit:'亿/日', digits:2},
        {key:'days',   label:'天数',        unit:'日',  digits:0},
        {key:'cum',    label:'YTD 累计',    unit:'亿澳门元', digits:2},
        {key:'cumyoy', label:'累计同比',    unit:'%',   type:'pct', digits:1},
        {key:'recover',label:'较 2019 同月',unit:'%',   digits:1}
      ];

      return {
        rows: desc,
        count: desc.length,
        range: Y + '-01 ~ ' + Y + '-' + (last.mi<10?'0':'') + last.mi,
        updated: D.meta.generated_at,
        summary: summary,
        columns: cols
      };
    },

    /* -------- 全国乘用车零售（乘联分会 CPCA，月度） -------- */
    autoRetail: function(){
      var D = window.AUTO_DATA;
      if(!D || !D.months || !D.months.length) return null;

      var ms = D.months;

      var rows = ms.map(function(d){
        return {
          m:        mfull(d),
          total:    d.total,
          yoy:      d.yoy,
          mom:      d.mom,
          nev:      d.nev,
          nev_yoy:  d.nev_yoy,
          pen:      d.pen,
          fuel:     d.fuel,
          fuel_yoy: d.fuel_yoy,
          ytd:      d.ytd,
          ytd_yoy:  d.ytd_yoy
        };
      }).reverse();

      var last = ms[ms.length - 1];
      var peak = ms.reduce(function(a,b){ return b.total > a.total ? b : a; });

      var summary =
          '区间 <b>' + mfull(ms[0]) + ' ~ ' + mfull(last) + '</b>'
        + '<span class="sep">|</span>YTD 累计 <b>' + fx(last.ytd,1) + '</b> 万辆'
        + '<span class="sep">|</span>累计同比 <b class="' + (last.ytd_yoy>=0?'up':'down') + '">'
          + mPct(last.ytd_yoy) + '</b>'
        + '<span class="sep">|</span>最新月 <b>' + fx(last.total,1) + '</b> 万辆（' + mPct(last.yoy) + '）'
        + '<span class="sep">|</span>新能源 <b>' + fx(last.nev,1) + '</b> 万辆（' + mPct(last.nev_yoy) + '）'
        + '<span class="sep">|</span>渗透率 <b>' + fx(last.pen,1) + '%</b>'
        + '<span class="sep">|</span>燃油车同比 <b class="' + (last.fuel_yoy>=0?'up':'down') + '">'
          + mPct(last.fuel_yoy) + '</b>'
        + '<span class="sep">|</span>单月峰值 <b>' + fx(peak.total,1) + '</b> 万辆（' + peak.m + '月）';

      var cols = [
        {key:'m',       label:'月份',          align:'left', type:'text'},
        {key:'total',   label:'乘用车零售',    unit:'万辆',  digits:1},
        {key:'yoy',     label:'同比',          unit:'%',     type:'pct', digits:1},
        {key:'mom',     label:'环比',          unit:'%',     type:'pct', digits:1},
        {key:'nev',     label:'新能源零售',    unit:'万辆',  digits:1},
        {key:'nev_yoy', label:'新能源同比',    unit:'%',     type:'pct', digits:1},
        {key:'pen',     label:'渗透率',        unit:'%',     digits:1},
        {key:'fuel',    label:'燃油车零售',    unit:'万辆',  digits:1},
        {key:'fuel_yoy',label:'燃油车同比',    unit:'%',     type:'pct', digits:1},
        {key:'ytd',     label:'YTD 累计',      unit:'万辆',  digits:1},
        {key:'ytd_yoy', label:'累计同比',      unit:'%',     type:'pct', digits:1}
      ];

      return {
        rows: rows,
        count: rows.length,
        range: mfull(ms[0]) + ' ~ ' + mfull(last),
        updated: D.meta.generated_at,
        summary: summary,
        columns: cols
      };
    },

    /* -------- 全国乘用车零售（乘联分会 CPCA，周度） -------- */
    autoWeekly: function(){
      var D = window.AUTO_WEEKLY;
      if(!D || !D.weeks || !D.weeks.length) return null;

      var ws   = D.weeks;                     // 升序
      var last = ws[ws.length - 1];
      var ytd  = ws.reduce(function(a,b){ return a + b.ret; }, 0);
      var ytdN = ws.reduce(function(a,b){ return a + (b.nev || 0); }, 0);
      var ytdW = ws.reduce(function(a,b){ return a + (b.ws || 0); }, 0);

      var l4   = ws.slice(-4);
      var avg4 = l4.reduce(function(a,b){ return a + b.perday; }, 0) / l4.length;

      var rows = ws.map(function(w){
        return {
          span:    w.s.slice(5).replace('-', '/') + ' – ' + w.e.slice(5).replace('-', '/'),
          days:    w.days,
          ret:     w.ret,
          perday:  w.perday,
          yoy:     w.yoy,
          mom:     w.mom,
          nev:     w.nev,
          pen:     w.pen,
          ws:      w.ws,
          ws_yoy:  w.ws_yoy,
          ly_ret:  w.ly_ret
        };
      }).reverse();

      var summary =
          '区间 <b>' + ws[0].s + ' ~ ' + last.e + '</b>'
        + '<span class="sep">|</span>最新周日均零售 <b>' + fx(last.perday,2) + '</b> 万辆/日（' + mPct(last.yoy) + '）'
        + '<span class="sep">|</span>周零售量 <b>' + fx(last.ret,1) + '</b> 万辆 / ' + last.days + ' 天'
        + '<span class="sep">|</span>新能源 <b>' + fx(last.nev,1) + '</b> 万辆，渗透率 <b>' + fx(last.pen,1) + '%</b>'
        + '<span class="sep">|</span>批发日均 <b>' + fx(last.ws_perday,2) + '</b> 万辆（' + mPct(last.ws_yoy) + '）'
        + '<span class="sep">|</span>已覆盖周段合计 <b>' + fx(ytd,1) + '</b> 万辆'
        + '<span class="sep">|</span>批发合计 <b>' + fx(ytdW,1) + '</b> 万辆';

      var cols = [
        {key:'span',    label:'周段（月/日）', align:'left', type:'text'},
        {key:'days',    label:'天数',          unit:'日',   digits:0},
        {key:'ret',     label:'周零售量',      unit:'万辆', digits:1},
        {key:'perday',  label:'日均零售',      unit:'万辆', digits:2},
        {key:'yoy',     label:'同比',          unit:'%',    type:'pct', digits:1},
        {key:'mom',     label:'环比',          unit:'%',    type:'pct', digits:1},
        {key:'nev',     label:'新能源',        unit:'万辆', digits:1},
        {key:'pen',     label:'渗透率',        unit:'%',    digits:1},
        {key:'ws',      label:'厂商批发',      unit:'万辆', digits:1},
        {key:'ws_yoy',  label:'批发同比',      unit:'%',    type:'pct', digits:1},
        {key:'ly_ret',  label:'上年同期零售',  unit:'万辆', digits:1}
      ];

      return {
        rows: rows,
        count: rows.length,
        range: ws[0].s + ' ~ ' + last.e,
        updated: D.meta.generated_at,
        summary: summary,
        columns: cols
      };
    },

    /* -------- 全市场周度销量（厂商批发，含出口；CPCA） -------- */
    autoWeeklySales: function(){
      var D = window.AUTO_WEEKLY;
      if(!D || !D.weeks || !D.weeks.length) return null;

      var ws = D.weeks;                        // 升序
      var last = ws[ws.length - 1];

      var sumW = 0, sumR = 0, sumLW = 0, gapAll = 0, fullLY = true;
      ws.forEach(function(w){
        sumW += (w.ws  || 0);
        sumR += (w.ret || 0);
        if(w.ws != null && w.ret != null) gapAll += (w.ws - w.ret);
        if(w.ly_ws == null) fullLY = false; else sumLW += w.ly_ws;
      });
      var ytdYoy = (fullLY && sumLW) ? (sumW / sumLW - 1) * 100 : null;
      var lastGap = (last.ws != null && last.ret != null) ? last.ws - last.ret : null;

      var rows = ws.map(function(w){
        return {
          span:   w.s.slice(5).replace('-','/') + ' – ' + w.e.slice(5).replace('-','/'),
          days:   w.days,
          ws:     w.ws,
          perday: w.ws_perday,
          yoy:    w.ws_yoy,
          ret:    w.ret,
          rpd:    w.perday,
          ryoy:   w.yoy,
          diff:   (w.ws != null && w.ret != null) ? w.ws - w.ret : null,
          ly:     w.ly_ws
        };
      }).reverse();

      var summary =
          '区间 <b>' + ws[0].s + ' ~ ' + last.e + '</b>'
        + '<span class="sep">|</span>最新周销量 <b>' + fx(last.ws,1) + '</b> 万辆 / ' + last.days + ' 天（日均 ' + fx(last.ws_perday,2) + '）'
        + '<span class="sep">|</span>同比 <b class="' + (last.ws_yoy>=0?'up':'down') + '">' + mPct(last.ws_yoy) + '</b>'
        + '<span class="sep">|</span>已覆盖周段累计销量 <b>' + fx(sumW,1) + '</b> 万辆'
        + (ytdYoy!=null ? ' <span class="' + (ytdYoy>=0?'up':'down') + '">' + mPct(ytdYoy) + '</span>' : '')
        + '<span class="sep">|</span>累计国内零售 <b>' + fx(sumR,1) + '</b> 万辆'
        + '<span class="sep">|</span>累计差额（≈出口+库存）<b>' + fx(gapAll,1) + '</b> 万辆'
        + (lastGap!=null ? '<span class="sep">|</span>最新周差额 <b>' + fx(lastGap,1) + '</b> 万辆' : '');

      var cols = [
        {key:'span',   label:'周段（月/日）',    align:'left', type:'text'},
        {key:'days',   label:'天数',            unit:'日',   digits:0},
        {key:'ws',     label:'周销量(含出口)',  unit:'万辆', digits:1},
        {key:'perday', label:'日均销量',        unit:'万辆', digits:2},
        {key:'yoy',    label:'同比',            unit:'%',    type:'pct', digits:1},
        {key:'ret',    label:'国内零售',        unit:'万辆', digits:1},
        {key:'rpd',    label:'零售日均',        unit:'万辆', digits:2},
        {key:'ryoy',   label:'零售同比',        unit:'%',    type:'pct', digits:1},
        {key:'diff',   label:'批发−零售',       unit:'万辆', digits:1},
        {key:'ly',     label:'上年同期销量',    unit:'万辆', digits:1}
      ];

      return {
        rows: rows,
        count: rows.length,
        range: ws[0].s + ' ~ ' + last.e,
        updated: D.meta.generated_at,
        summary: summary,
        columns: cols
      };
    },

    /* -------- 新势力品牌月度销量（宽表：品牌为行，月份为列） -------- */
    autoBrand: function(){
      var D = window.BRAND_DATA;
      if(!D || !D.brands || !D.brands.length) return null;

      var months = D.meta.months;              // ['2024-01' ...]
      var brands = D.brands;                   // 已按最新累计降序
      var nm = months.length;
      var lastM = mlab(months[nm - 1]);
      var lead = brands[0];

      /* 四个指标视图：行=月份，列=品牌（表头第一行） */
      var METRICS = [
        {key:'monthly', label:'当月销量', unit:'辆', digits:0, type:'num'},
        {key:'yoy',     label:'单月同比', unit:'%',  digits:1, type:'pct'},
        {key:'ytd',     label:'YTD 累计', unit:'辆', digits:0, type:'num'},
        {key:'ytdyoy',  label:'YTD 同比', unit:'%',  digits:1, type:'pct'}
      ];

      function buildView(mt){
        /* 表头：月份 + 每个品牌（带色点） + 合计 */
        var cols = [{key:'mon', label:'月份', align:'left', rowh:true}];
        brands.forEach(function(b){
          cols.push({key:b.id, labelHtml:'<span class="hbrand"><i class="bdot" style="background:'+b.color+'"></i>'+b.name+'</span>'});
        });
        cols.push({key:'all', label:'合计', type: mt.type, digits: mt.digits});

        var rows = months.map(function(m, k){
          var r = {mon: mlab(m), rowh: true};
          var sum = 0, base = 0, valid = 0;
          brands.forEach(function(b){
            var v = b[mt.key] ? b[mt.key][k] : null;
            r[b.id] = v;
            if(v != null){ valid++; if(mt.type === 'pct'){ /* 同比合计下面单独算 */ } else { sum += v; } }
            if(mt.key === 'yoy'   && b.base_monthly && b.base_monthly[k] != null) base += b.base_monthly[k];
            if(mt.key === 'ytdyoy' && b.base_ytd     && b.base_ytd[k]     != null) base += b.base_ytd[k];
          });
          if(mt.type === 'pct'){
            /* 合计同比 = 合计本期 / 合计上期 - 1 */
            var cur = 0;
            brands.forEach(function(b){
              if(mt.key === 'yoy'  && b.monthly   && b.monthly[k]   != null) cur += b.monthly[k];
              if(mt.key === 'ytdyoy'&& b.ytd       && b.ytd[k]       != null) cur += b.ytd[k];
            });
            r.all = base ? Math.round((cur / base - 1) * 1000) / 10 : null;
          } else {
            r.all = sum;
          }
          return r;
        });
        return {key: mt.key, label: mt.label, columns: cols, rows: rows};
      }

      var views = METRICS.map(buildView);

      var grand = brands.reduce(function(a,b){ return a + b.total; }, 0);
      var grand25 = brands.reduce(function(a,b){ return a + (b.total_base||0); }, 0);
      var gyy = grand25 ? Math.round((grand/grand25 - 1)*1000)/10 : null;
      var fastest = brands.slice().filter(function(b){ return b.ytdyoy[nm-1] != null; })
                         .sort(function(a,b){ return b.ytdyoy[nm-1] - a.ytdyoy[nm-1]; })[0];

      var summary =
          '覆盖 <b>' + brands.length + '</b> 个品牌 · ' + mlab(months[0]) + ' ~ ' + lastM
        + '<span class="sep">|</span>累计榜首 <b>' + lead.name + '</b> ' + fx(lead.total/10000,2) + ' 万辆'
        + '<span class="sep">|</span>YTD 合计 <b>' + fx(grand/10000,2) + '</b> 万辆'
        + (gyy!=null ? ' <span class="'+(gyy>=0?'up':'down')+'">'+mPct(gyy)+'</span>' : '')
        + (fastest ? '<span class="sep">|</span>YTD 同比最快 <b>' + fastest.name + '</b> '
            + '<span class="' + (fastest.ytdyoy[nm-1]>=0?'up':'down') + '">' + mPct(fastest.ytdyoy[nm-1]) + '</span>' : '');

      return {
        rows: views[0].rows,          /* 默认视图，供行数统计 */
        count: months.length,
        range: months[0] + ' ~ ' + months[nm - 1],
        updated: D.meta.generated_at,
        summary: summary,
        columns: views[0].columns,
        views: views                  /* 多指标切换 */
      };
    },

    /* -------- 乘联分会 · 分品牌月度销量（厂商批售口径） -------- */
    cpcaBrand: function(){
      var D = window.CPCA_BRAND_DATA;
      if(!D || !D.brands || !D.brands.length) return null;
      var months = D.meta.months, brands = D.brands, nm = months.length;
      var last = months[nm-1], li = nm - 1;
      var tot = D.meta.total || [];

      function rowOf(b, k){ return (D.series[b] && D.series[b][k]) || {}; }
      function val(b, k){ var r = rowOf(b,k); return r.v == null ? null : r.v; }

      /* 视图一：最新月排行（按当月销量降序） */
      var ranked = brands.slice().sort(function(a,b){ return (rowOf(b,li).v||0) - (rowOf(a,li).v||0); });
      var tv = tot[li] || 0;
      var rows1 = ranked.map(function(b, i){
        var r = rowOf(b, li);
        return {rank:i+1, brand:b, v:r.v, mom:r.mom, yoy:r.yoy, ytd:r.ytd,
                share:(r.v!=null && tv) ? Math.round(r.v/tv*1000)/10 : null};
      });
      var cols1 = [
        {key:'rank', label:'排名', digits:0},
        {key:'brand', label:'品牌（乘联会厂商口径）', type:'text', align:'left'},
        {key:'v', label:'当月销量', unit:'辆', digits:0},
        {key:'mom', label:'环比', unit:'%', type:'pct', digits:1},
        {key:'yoy', label:'同比', unit:'%', type:'pct', digits:1},
        {key:'ytd', label:'年内累计', unit:'辆', digits:0},
        {key:'share', label:'当月份额', unit:'%', digits:1}
      ];

      /* 视图二：年度累计对比 */
      function sumYear(b, y, upto){
        var s = 0, hit = false;
        months.forEach(function(m, k){
          if(+m.slice(0,4) !== y) return;
          if(upto && +m.slice(5,7) > upto) return;
          var v = val(b, k);
          if(v != null){ s += v; hit = true; }
        });
        return hit ? s : null;
      }
      var curY = +last.slice(0,4), curM = +last.slice(5,7);
      var rows2 = brands.map(function(b){
        var a24 = sumYear(b,2024,0), a25 = sumYear(b,2025,0);
        var c26 = sumYear(b,curY,0), c25s = sumYear(b,curY-1,curM);
        return {brand:b, y24:a24, y25:a25, y26:c26,
                yoy:(c26!=null && c25s) ? Math.round((c26/c25s-1)*1000)/10 : null};
      }).sort(function(a,b){ return (b.y26||0)-(a.y26||0); });
      var cols2 = [
        {key:'brand', label:'品牌', type:'text', align:'left'},
        {key:'y24', label:'2024 全年', unit:'辆', digits:0},
        {key:'y25', label:'2025 全年', unit:'辆', digits:0},
        {key:'y26', label:curY+' 年内累计', unit:'辆', digits:0},
        {key:'yoy', label:curY+' 同期同比', unit:'%', type:'pct', digits:1}
      ];

      /* 视图三：国内库存估算（最新月，分品牌） */
      var IV = window.INVENTORY_DATA;
      var rows3 = [], cols3 = null;
      if(IV && IV.brandSeries){
        rows3 = brands.map(function(b){
          var s = IV.brandSeries[b] || {}, n = (s.invMon||[]).length - 1;
          var r0 = rowOf(b, li);
          return {brand:b, v:r0.v, expRatio:s.expRatio, dw:s.dw ? s.dw[n] : null,
                  cum:s.cum?s.cum[n]:null, invMon:s.invMon? s.invMon[n] : null};
        }).sort(function(a,b){ return (b.invMon||0)-(a.invMon||0); });
        cols3 = [
          {key:'brand', label:'品牌', type:'text', align:'left'},
          {key:'v', label:'当月批售(含出口)', unit:'辆', digits:0},
          {key:'expRatio', label:'出口占比(估)', unit:'%', type:'pct', digits:0},
          {key:'dw', label:'估算国内批发', unit:'万辆', digits:1},
          {key:'cum', label:'库存水位变化(近12月)', unit:'万辆', digits:1},
          {key:'invMon', label:'库存月份(估)', unit:'月', digits:2}
        ];
      }

      var views = [
        {key:'rank', label:'最新月排行（'+last+'）', columns:cols1, rows:rows1},
        {key:'year', label:'年度累计对比', columns:cols2, rows:rows2}
      ];
      if(cols3) views.push({key:'inv', label:'国内库存估算（'+last+'）', columns:cols3, rows:rows3});


      var lead = rows1[0] || {};
      var cur = tot[li] || 0, prev = tot[li-12] || 0;
      var gyy = prev ? (cur/prev-1)*100 : null;
      var fast = rows2.slice().filter(function(r){ return r.yoy != null; })
                      .sort(function(a,b){ return b.yoy - a.yoy; })[0];
      var summary =
          '覆盖 <b>' + brands.length + '</b> 个厂商品牌 · ' + months[0] + ' ~ ' + last
        + '<span class="sep">|</span>' + last + ' 乘用车厂商批售大盘 <b>' + fx(cur/10000,2) + '</b> 万辆'
        + (gyy!=null ? ' <span class="'+(gyy>=0?'up':'down')+'">'+mPct(gyy)+'</span>' : '')
        + '<span class="sep">|</span>当月榜首 <b>' + lead.brand + '</b> ' + fx((lead.v||0)/10000,2) + ' 万辆'
        + (lead.share!=null ? '（份额 '+fx(lead.share,1)+'%）' : '')
        + (fast ? '<span class="sep">|</span>年内累计同比最快 <b>' + fast.brand + '</b> '
            + '<span class="'+(fast.yoy>=0?'up':'down')+'">'+mPct(fast.yoy)+'</span>' : '')
        + (IV && IV.national ? '<span class="sep">|</span>全国渠道库存 <b>'
            + fx(IV.national.invMon[IV.national.invMon.length-1]||0,2) + '</b> 个月（CADA 官方，见「总览」页）' : '');

      return {
        rows: rows1,
        count: rows1.length,
        range: months[0] + ' ~ ' + last,
        updated: D.meta.updated,
        summary: summary,
        columns: cols1,
        views: views
      };
    },

    /* -------- 出海分析（海外工厂 + 月度出口） -------- */
    overseas: function(){
      var D = window.OVERSEAS_DATA;
      if(!D || !D.factories || !D.export) return null;
      var fs = D.factories, ms = D.export.months;
      var countries = {}, cap = 0, disclosed = 0;
      fs.forEach(function(f){
        countries[f.country] = 1;
        cap += (f.cap || 0);
        if(f.output) disclosed++;
      });
      var byBrand = {};
      fs.forEach(function(f){ byBrand[f.brand] = (byBrand[f.brand]||0) + 1; });
      var top = Object.keys(byBrand).sort(function(a,b){ return byBrand[b]-byBrand[a]; })[0];
      var summary =
          '覆盖 <b>10</b> 家中国车企 · <b>' + fs.length + '</b> 个海外工厂/组装点 · <b>'
        + Object.keys(countries).length + '</b> 个国家与地区<span class="sep">|</span>'
        + '已披露规划年产能合计 <b>' + fx(cap,1) + '</b> 万辆（未披露产能的工厂未计入）'
        + '<span class="sep">|</span>有实际产量披露 <b>' + disclosed + '</b> 个'
        + '<span class="sep">|</span>工厂最多 <b>' + top + '</b>（' + byBrand[top] + ' 个）'
        + '<span class="sep">|</span>月度出口 ' + ms[0] + ' ~ ' + ms[ms.length-1];
      return {
        custom: true, rows: [], columns: [], count: fs.length,
        range: ms[0] + ' ~ ' + ms[ms.length-1],
        updated: D.meta.generated, summary: summary
      };
    },

    /* -------- 品牌周订单（第三方订单调研，非交付/非上险） -------- */
    weeklyOrders: function(){
      var S = orderSeries();
      if(!S) return null;

      var ws = S.weeks;
      var last = ws[ws.length - 1];
      var prev = ws.length > 1 ? ws[ws.length - 2] : null;

      function mapOf(w){
        var o = {};
        if(w) w.items.forEach(function(it){ o[it.n] = it.v; });
        return o;
      }
      var mL = mapOf(last), mP = mapOf(prev);

      var names = [];
      ws.forEach(function(w){ w.items.forEach(function(it){ if(names.indexOf(it.n) < 0) names.push(it.n); }); });
      names.sort(function(a,b){ return (mL[b]||0) - (mL[a]||0); });

      var cols = [{key:'brand', label:'品牌', align:'left', rowh:true, type:'text'}];
      ws.forEach(function(w){
        cols.push({key:'w'+w.w, digits:0,
          labelHtml:'第'+w.w+'周<span class="u">'+w.s.slice(5).replace('-','/')+'</span>'});
      });
      cols.push({key:'mom', label:'最新周环比', unit:'%', type:'pct', digits:1});

      function rowFor(name, isTotal){
        var r = {brand: name, color: '', isTotal: !!isTotal};
        ws.forEach(function(w){
          var o = mapOf(w);
          if(isTotal){
            r['w'+w.w] = w.items.reduce(function(a,b){ return a + b.v; }, 0);
          } else {
            r['w'+w.w] = (o[name] == null) ? null : o[name];
          }
        });
        if(isTotal){
          var a = last.items.reduce(function(x,y){ return x + y.v; }, 0);
          var b = prev ? prev.items.reduce(function(x,y){ return x + y.v; }, 0) : null;
          r.mom = (b && b > 0) ? (a / b - 1) * 100 : null;
        } else {
          r.mom = (mP[name] && mL[name] != null) ? (mL[name] / mP[name] - 1) * 100 : null;
        }
        return r;
      }

      var rows = [];
      rows.push(rowFor('合计', true));
      names.forEach(function(n){ rows.push(rowFor(n, false)); });

      var totL = last.items.reduce(function(a,b){ return a + b.v; }, 0);
      var totP = prev ? prev.items.reduce(function(a,b){ return a + b.v; }, 0) : null;
      var totMom = totP ? (totL / totP - 1) * 100 : null;
      var lead = last.items[0];

      var summary =
          '区间 <b>第' + ws[0].w + '–' + last.w + '周</b>（' + ws[0].s + ' ~ ' + last.e + '）'
        + '<span class="sep">|</span>最新一周合计 <b>' + fx(totL/10000,2) + '</b> 万辆'
        + (totMom!=null ? ' <span class="' + (totMom>=0?'up':'down') + '">' + mPct(totMom) + '</span>' : '')
        + '<span class="sep">|</span>覆盖 <b>' + last.items.length + '</b> 个品牌'
        + '<span class="sep">|</span>榜首 <b>' + lead.n + '</b> ' + fx(lead.v/10000,2) + ' 万辆'
        + '（份额 ' + fx(lead.v/totL*100,1) + '%）'
        + '<span class="sep">|</span>口径 <b>第三方订单调研 · 非交付</b>';

      return {
        rows: rows,
        count: rows.length,
        range: '第' + ws[0].w + '–' + last.w + '周 · ' + ws[0].s + ' ~ ' + last.e,
        updated: S.meta.generated_at,
        summary: summary,
        columns: cols
      };
    },

    /* -------- 总览：分品牌周度/月度同比与环比（多口径） -------- */
    overview: function(){
      var B = window.BRAND_DATA, W = window.WEEKLY_ORDERS, E = window.EXPORT_DATA;
      if(!B || !B.brands || !B.brands.length) return null;
      var months = B.meta.months, nm = months.length, lastM = mlab(months[nm-1]);
      var brands = B.brands;

      /* 周订单：最新周与上周 */
      var ws = (W && W.weeks) ? W.weeks : [];
      var lastW = ws.length ? ws[ws.length-1] : null;
      var prevW = ws.length > 1 ? ws[ws.length-2] : null;
      function wmap(w){ var o={}; if(w) (w.items||[]).forEach(function(it){o[it.n]=it.v;}); return o; }
      var mL = wmap(lastW), mP = wmap(prevW);

      /* 分品牌出口（askci 单月最新 tag 如 m11） */
      var expTag = null, expMap = {};
      if(E && E.brands){
        var tags = Object.keys(E.brands).filter(function(t){return /^m\d+$/.test(t);}).sort();
        if(tags.length){ expTag = tags[tags.length-1]; expMap = E.brands[expTag] || {}; }
      }
      expMap = expMap || {};

      /* 名称归一：对齐品牌销量名与周订单/出口名 */
      function norm(n){
        return String(n).replace(/汽车$/,'').replace(/中国$/,'').replace(/\（.*?\）/g,'')
          .replace('吉利银河','银河').replace('鸿蒙智行','问界')
          .replace('上汽通用五菱','五菱').replace('特斯拉中国','特斯拉');
      }
      var alias = {
        '比亚迪':['比亚迪'], '奇瑞':['奇瑞'], '吉利银河':['银河','吉利'],
        '零跑':['零跑'], '小米':['小米'], '小鹏':['小鹏'], '理想':['理想'],
        '蔚来':['蔚来'], '问界':['鸿蒙智行','问界'], '特斯拉':['特斯拉'],
        '埃安':['埃安'], '深蓝':['深蓝'], '极氪':['极氪'], '领克':['领克'],
        '方程豹':['方程豹'], '腾势':['腾势'], '岚图':['岚图'], '阿维塔':['阿维塔'],
        '智己':['智己'], '五菱':['五菱']
      };
      function lookup(map, name){
        var keys = alias[name] || [norm(name), name];
        for(var i=0;i<keys.length;i++){ if(map[keys[i]] != null) return map[keys[i]]; }
        return null;
      }

      /* 列：品牌 | 月度批发量 | 单月同比 | 单月环比 | YTD同比 | 周订单(最新周) | 周环比 | 新能源出口(万辆) */
      var cols = [
        {key:'brand', label:'品牌', align:'left', rowh:true},
        {key:'msale', label:lastM+' 批发', unit:'万辆', digits:2},
        {key:'myoy', label:'单月同比', unit:'%', type:'pct', digits:1},
        {key:'mmom', label:'单月环比', unit:'%', type:'pct', digits:1},
        {key:'yyoy', label:'YTD同比', unit:'%', type:'pct', digits:1},
        {key:'worder', label:(lastW?('第'+lastW.w+'周'):'周订单'), unit:'万辆', digits:2},
        {key:'wmom', label:'周环比', unit:'%', type:'pct', digits:1},
        {key:'exp', label:(expTag?(+expTag.slice(1))+'月出口':''), unit:'万辆', digits:2}
      ];

      var rows = brands.map(function(b){
        var k = nm - 1;
        var worder = lookup(mL, b.name), wprev = lookup(mP, b.name);
        var wmom = (worder!=null && wprev) ? (worder/wprev - 1)*100 : null;
        var ex = lookup(expMap, b.name);
        return {
          brand: b.name, color: b.color,
          msale: b.monthly[k]/10000,
          myoy: b.yoy[k], mmom: b.mom[k], yyoy: b.ytdyoy[k],
          worder: worder!=null ? worder/10000 : null,
          wmom: wmom,
          exp: ex
        };
      }).sort(function(a,b){ return (b.msale||0)-(a.msale||0); });

      /* 文字点评：依据最新月同比/环比与周环比 */
      function pct(n){ return (n>0?'+':'') + (Math.round(n*10)/10).toFixed(1) + '%'; }
      var withYoy = rows.filter(function(r){ return r.myoy!=null; });
      var top = withYoy.slice().sort(function(a,b){ return b.myoy-a.myoy; }).slice(0,3);
      var bottom = withYoy.slice().sort(function(a,b){ return a.myoy-b.myoy; }).slice(0,3);
      var momTop = rows.filter(function(r){return r.mmom!=null;}).sort(function(a,b){return b.mmom-a.mmom;}).slice(0,2);
      var wTop = rows.filter(function(r){return r.wmom!=null;}).sort(function(a,b){return b.wmom-a.wmom;}).slice(0,2);
      var expSorted = Object.keys(expMap).map(function(n){return {n:n,v:expMap[n]};}).sort(function(a,b){return b.v-a.v;}).slice(0,3);

      var good = top.map(function(r){ return '<b>'+r.brand+'</b>（'+pct(r.myoy)+'）'; }).join('、');
      var bad = bottom.map(function(r){ return '<b>'+r.brand+'</b>（'+pct(r.myoy)+'）'; }).join('、');
      var momTxt = momTop.map(function(r){ return r.brand+' '+pct(r.mmom); }).join('、');
      var wTxt = wTop.length ? wTop.map(function(r){ return r.brand+' '+pct(r.wmom); }).join('、') : '本周无披露';
      var expTxt = expSorted.length ? expSorted.map(function(e){ return e.n+' '+fx(e.v,2)+' 万辆'; }).join('、') : '本期无披露';

      var narrative =
          '<div class="ov-narr">'
        + '<p><span class="tagline">口径说明</span>本页把三种口径并列：'
        + '<b>厂商批发</b>（月度，含出口与渠道库存，是厂商发货口径）、'
        + '<b>终端零售</b>（乘联分会，上险口径，见「全国乘用车零售」页）、'
        + '<b>第三方周订单</b>（周度，大定/小定，非交付销量）。'
        + '批发 = 国内批发 + 出口；出口单列于末列（分品牌新能源出口），国内部分可由批发−出口近似观察，'
        + '但两者口径不同、不可直接相减得精确国内量。同比/环比按各自口径计算，涨为绿、跌为红。</p>'
        + '<p><span class="tagline good">近期表现较好</span>按 '+lastM+' 单月同比，'
        + good + ' 居前，' + (top[0]? top[0].brand+' 截至 '+lastM+' 累计 '+fx((brands.filter(function(b){return b.name===top[0].brand;})[0]||{}).total/10000||0,1)+' 万辆。':'')
        + '环比改善最明显：' + (momTxt||'无') + '。</p>'
        + '<p><span class="tagline bad">近期表现较差</span>' + bad + ' 单月同比降幅最大，'
        + '反映存量燃油/合资基盘与新能源转型节奏差异。读数为相对强弱，非绝对优劣。</p>'
        + '<p><span class="tagline">周度与出口</span>最新披露周（' + (lastW?('第'+lastW.w+'周，'+lastW.s+'~'+lastW.e):'—') + '）订单环比领先：' + wTxt
        + '（第三方调研，仅供趋势参考）。' + (expTag?(+expTag.slice(1))+' 月':'本期') + '新能源出口领先：' + expTxt + '。</p>'
        + '</div>';

      var IV = window.INVENTORY_DATA;
      var invTxt = (IV && IV.national && IV.national.invMon.length)
        ? '<span class="sep">|</span>全国渠道库存 <b>' + fx(IV.national.invMon[IV.national.invMon.length-1]||0,2) + '</b> 个月（CADA 官方，警戒 1.5）' : '';
      var summary =
          '品牌 <b>' + rows.length + '</b> · 截至 <b>' + lastM + '</b>'
        + '<span class="sep">|</span>批发榜首 <b>' + (rows[0]?rows[0].brand:'—') + '</b>'
        + (rows[0]? ' '+fx(rows[0].msale,2)+' 万辆' : '')
        + '<span class="sep">|</span>口径 <b>批发/零售/订单三口径并列</b>'
        + invTxt
        + (lastW? '<span class="sep">|</span>周次 <b>第'+lastW.w+'周</b>' : '');

      var viewpoint = mktView('总览 · 统计范围与口径差异', '先看口径，再看趋势（以下数据不可相加）', [
        {tag:'乘联分会 · 零售', cls:'good', html:
          '<b>范围</b>：全国乘用车终端零售（上险口径），含新能源与燃油，<b>不含商用车与进口车</b>。'
          + '<b>用途</b>：观察真实终端需求与渗透率。月度数据每月 8–10 日发布；周度数据由月初至今累计快照相减还原为周日均，官方不公布单周总量。'},
        {tag:'中汽协 · 产销', cls:'', html:
          '<b>范围</b>：全行业汽车（乘用车 + 商用车）厂商生产与销售，销量<b>含出口与渠道库存</b>。'
          + '<b>用途</b>：观察厂家发货与行业总量。「国内销量」=销量−出口，未剔除渠道库存变动，不能等同终端零售。'},
        {tag:'品牌月度批发', cls:'hot', html:
          '<b>范围</b>：主流整车厂官方产销快报 / Autolink 厂商批发量，<b>含出口</b>，覆盖本站 20 个品牌。'
          + '<b>用途</b>：看品牌相对强弱与份额变化。批发 = 国内批发 + 出口，与乘联分会零售口径不同，差额主要来自出口与渠道库存。'},
        {tag:'第三方周订单', cls:'bad', html:
          '<b>范围</b>：第三方机构调研的周新增订单（大定 + 小定），非交付、非上险；受新车上市与权益活动脉冲影响。'
          + '<b>用途</b>：只看需求热度与拐点。订单存在退订与交付周期，单周 spikes 不宜线性外推；2025 年 3 月后官方已无品牌周榜，现存周频均为第三方调研。'},
        {tag:'渠道库存 · CADA', cls:'hot', html:
          '<b>口径</b>：全国库存月份直接采用中国汽车流通协会「经销商综合库存系数」（＝期末库存÷月均销量，单位「月」），'
          + '为官方发布值，非本站用批发−零售倒推。合理区间 0.8–1.2 月，<b>≥1.5 为警戒</b>。'
          + '<b>为何不用批零差倒推</b>：在榜厂商批发（约 30 家 TOP 榜）与全国零售/出口口径不一致，其差值主要是口径差而非真实去/累库，倒推会系统性低估。'
          + '2026 年官方系数多在 1.4–1.95、库存预警指数升至 68%，为高位累库，正是上述差异的佐证。'}
      ]);

      return {
        rows: rows, count: rows.length,
        range: months[0] + ' ~ ' + months[nm-1],
        updated: B.meta.generated_at,
        summary: summary,
        viewpoint: viewpoint,
        viewpointFold: true,
        columns: cols
      };
    },

    /* -------- 汽车出口销量分析 -------- */
    exportAnalysis: function(){
      var E = window.EXPORT_DATA;
      if(!E || !E.macro || !E.macro.length) return null;
      var macro = E.macro.slice().sort(function(a,b){return (a.y-b.y)||(a.m-b.m);});
      var last = macro[macro.length-1];

      var cols = [
        {key:'m', label:'月份', align:'left', rowh:true},
        {key:'exp', label:'乘用车出口', unit:'万辆', digits:1},
        {key:'exp_yoy', label:'出口同比', unit:'%', type:'pct', digits:1},
        {key:'exp_mom', label:'出口环比', unit:'%', type:'pct', digits:1},
        {key:'nev', label:'新能源出口', unit:'万辆', digits:1},
        {key:'nev_yoy', label:'新能源同比', unit:'%', type:'pct', digits:1},
        {key:'fuel', label:'燃油出口', unit:'万辆', digits:1},
        {key:'nev_share', label:'新能源占比', unit:'%', digits:1},
        {key:'self_brand', label:'自主品牌出口', unit:'万辆', digits:1},
        {key:'jv_brand', label:'合资豪华出口', unit:'万辆', digits:1}
      ];
      var rows = macro.map(function(d){
        return {m:mlab(d), rowh:true, exp:d.exp, exp_yoy:d.exp_yoy, exp_mom:d.exp_mom,
          nev:d.nev, nev_yoy:d.nev_yoy, fuel:d.fuel, nev_share:d.nev_share,
          self_brand:d.self_brand, jv_brand:d.jv_brand};
      }).reverse();

      /* 分品牌出口：取最新单月 tag */
      var tags = Object.keys(E.brands||{}).filter(function(t){return /^m\d+$/.test(t);}).sort();
      var expTag = tags.length ? tags[tags.length-1] : null;
      var brandRows = expTag ? Object.keys(E.brands[expTag]).map(function(n){
        return {brand:n, v:E.brands[expTag][n]};
      }).sort(function(a,b){return b.v-a.v;}) : [];

      /* 视图2：品牌 × 月份 出口矩阵（万辆），- 表示未入榜/无精确值 */
      var mTags2 = Object.keys(E.brands || {}).filter(function(t){ return /^m\d+$/.test(t); })
                     .sort(function(a,b){ return (+a.slice(1)) - (+b.slice(1)); });
      var allBrands = {};
      mTags2.forEach(function(t){ Object.keys(E.brands[t] || {}).forEach(function(n){ allBrands[n] = 1; }); });
      var brandNames = Object.keys(allBrands).sort(function(a,b){
        var av = (E.brands[mTags2[mTags2.length-1]] || {})[b] || 0;
        var bv = (E.brands[mTags2[mTags2.length-1]] || {})[a] || 0;
        return av - bv;
      });
      var matCols = [{key:'brand', label:'品牌', align:'left', rowh:true}].concat(
        mTags2.map(function(t){ return {key:t, label:(+t.slice(1))+'月', unit:'万辆', digits:2}; }));
      var matRows = brandNames.map(function(n){
        var r = {brand:n, rowh:true};
        mTags2.forEach(function(t){ var v = (E.brands[t] || {})[n]; r[t] = v; });
        return r;
      });

      var summary =
          '覆盖 <b>'+mlab(macro[0])+' ~ '+mlab(last)+'</b>'
        + '<span class="sep">|</span>'+mfull(last)+' 乘用车出口 <b>'+fx(last.exp,1)+'</b> 万辆'
        + (last.exp_yoy!=null?' <span class="'+(last.exp_yoy>=0?'up':'down')+'">'+mPct(last.exp_yoy)+'</span>':'')
        + '<span class="sep">|</span>新能源出口 <b>'+fx(last.nev,1)+'</b> 万辆（占比 '+(last.nev_share!=null?fx(last.nev_share,1)+'%':'—')+'）'
        + '<span class="sep">|</span>自主品牌 <b>'+fx(last.self_brand,1)+'</b> 万辆'
        + (brandRows.length? '<span class="sep">|</span>品牌榜首 <b>'+brandRows[0].brand+'</b> '+fx(brandRows[0].v,2)+' 万辆':'');

      var view1 = {label: '大盘月度明细（' + rows.length + ' 月）', columns: cols, rows: rows};
      var view2 = {label: '分品牌 × 月份出口矩阵（' + brandNames.length + ' 品牌）', columns: matCols, rows: matRows};
      var view3 = {label: '最新月品牌榜（' + (expTag ? (+expTag.slice(1)) + '月' : '—') + '）',
        columns: [{key:'brand', label:'品牌', align:'left', rowh:true}, {key:'v', label:'新能源出口', unit:'万辆', digits:2}],
        rows: brandRows};
      var vwE = function(v){ return v==null?'—':'<span class="'+(v>=0?'up':'down')+'">'+mPct(v)+'</span>'; };
      var viewpoint = mktView('出口销量 · 市场观点', '乘用车出口（含整车与 CKD）· 涨绿跌红', [
        {tag:'出口大盘', cls:'', html:
          '<b>'+last.m+' 月乘用车出口 '+fx(last.exp,1)+' 万辆</b>（同比 '+vwE(last.exp_yoy)+'，环比 '+vwE(last.exp_mom)+'）。'
          + '出口规模处于历史高位，是厂商销量与盈利韧性的关键来源；但高基数下增速边际放缓，需关注海外建厂与贸易壁垒的影响。'},
        {tag:'新能源驱动', cls:'good', html:
          '新能源出口 <b>'+fx(last.nev,1)+' 万辆</b>（同比 '+vwE(last.nev_yoy)+'），占出口比重 <b>'+fx(last.nev_share,1)+'%</b>；'
          + '燃油出口 '+fx(last.fuel,1)+' 万辆。新能源已成出口增长主引擎，自主品牌出口 '+fx(last.self_brand,1)+' 万辆占绝对主导。'},
        {tag:'品牌竞争', cls:'hot', html:
          (brandRows.length
            ? '最新月新能源出口榜首 <b>'+brandRows[0].brand+'</b>（'+fx(brandRows[0].v,2)+' 万辆）'
              + (brandRows[1]?'，'+brandRows[1].brand+' '+fx(brandRows[1].v,2)+' 万辆紧随其后；':'；')
              + '中国品牌在海外新能源市场份额抬升，头部集中度高。'
            : '本期分品牌出口明细未披露，详见数据表。')}
      ]);
      return {
        views: [view1, view2, view3],
        rows: rows, count: rows.length,
        range: (macro[0].y? macro[0].y+'-'+('0'+macro[0].m).slice(-2) : '')+' ~ '+(last.y? last.y+'-'+('0'+last.m).slice(-2) : ''),
        updated: E.meta.generated_at,
        summary: summary, viewpoint: viewpoint,
        columns: cols,
        brandRows: brandRows, expTag: expTag, macro: macro
      };
    },

    /* -------- 分车型销量榜（2024-01 → 最新月，乘联分会口径） -------- */
    modelSales: function(){
      var D = window.MODEL_DATA;
      if(!D || !D.months || !D.months.length) return null;
      var months = D.months.slice().sort(function(a,b){ return (a.y-b.y) || (a.m-b.m); });
      var latest = months[months.length-1];
      var prev = months.length > 1 ? months[months.length-2] : null;

      /* 视图 1：最新月 TOP10（全市场或新能源，视来源而定） */
      var rows1 = latest.rows.map(function(r){
        return {rank:r.rank, model:r.model, v:r.v, cal:(latest.caliber||'')};
      });
      var cols1 = [
        {key:'rank', label:'名次', align:'left', rowh:true},
        {key:'model', label:'车型', align:'left', type:'text'},
        {key:'v', label:latest.y+'-'+latest.m+' 零售', unit:'辆', digits:0},
        {key:'cal', label:'口径', align:'left', type:'text'}
      ];

      /* 视图 2：最近一个新能源车型月榜（含环比/同比/累计） */
      var nev = null;
      for(var i=months.length-1; i>=0; i--){
        if((months[i].caliber||'').indexOf('新能源') >= 0){ nev = months[i]; break; }
      }
      var rows2 = nev ? nev.rows.map(function(r){
        return {rank:r.rank, model:r.model, v:r.v, cum:r.cum, mom:r.mom, yoy:r.yoy};
      }) : [];
      var cols2 = [
        {key:'rank', label:'名次', align:'left', rowh:true},
        {key:'model', label:'车型', align:'left', type:'text'},
        {key:'v', label:nev ? (nev.y+'-'+nev.m+' 零售') : '零售', unit:'辆', digits:0},
        {key:'cum', label:'本年累计', unit:'辆', digits:0},
        {key:'mom', label:'环比', unit:'%', type:'pct', digits:1},
        {key:'yoy', label:'同比', unit:'%', type:'pct', digits:1}
      ];

      var top = latest.rows[0];
      var lasty = (latest.y % 100);
      var summary =
          '<b>' + latest.y + ' 年 ' + latest.m + ' 月</b>乘用车零售车型 TOP10'
        + '<span class="sep">|</span>榜首 <b>' + top.model + '</b> ' + fx(top.v,0) + ' 辆'
        + '<span class="sep">|</span>覆盖 <b>' + months.length + '</b> 个月（' + mfull(months[0]) + ' → ' + mfull(latest) + '）'
        + '<span class="sep">|</span>口径 <b>乘联分会零售（盖世汽车 / 懂车帝转载）</b>';

      return {
        views: [
          {label: latest.y + '-' + latest.m + ' 最新月 TOP10', columns: cols1, rows: rows1},
          {label: nev ? (nev.y + '-' + nev.m + ' 新能源月榜') : '新能源月榜', columns: cols2, rows: rows2}
        ],
        count: rows1.length,
        range: mfull(months[0]) + ' → ' + mfull(latest),
        updated: D.meta.generated_at,
        summary: summary
      };
    },

    /* -------- 工信部备案新车：月度批次车型 -------- */
    miitFiling: function(){
      var D = window.MIIT_DATA;
      if(!D || !D.batches || !D.batches.length) return null;
      var bs = D.batches.slice().sort(function(a,b){ return a.batch - b.batch; });
      var last = bs[bs.length-1];

      /* 视图1：最新批次车型明细 */
      var rows1 = last.models.map(function(m){
        return {brand:m.brand, model:m.model, code:m.code, type:m.type,
                range:m.range, battery:m.battery, power:m.power};
      });
      var cols1 = [
        {key:'brand', label:'生产企业', align:'left', type:'text'},
        {key:'model', label:'通用名称', align:'left', type:'text'},
        {key:'code', label:'车辆型号', align:'left', type:'text'},
        {key:'type', label:'车型类别', align:'left', type:'text'},
        {key:'range', label:'续驶里程', unit:'km', digits:0},
        {key:'battery', label:'电池能量', unit:'kWh', digits:1},
        {key:'power', label:'动力', align:'left', type:'text'}
      ];

      /* 视图2：各批次车型数（纯电/插混） */
      var rows2 = bs.map(function(b){
        var ev = b.models.filter(function(m){ return m.power==='纯电'; }).length;
        var ph = b.models.filter(function(m){ return m.power==='插混'; }).length;
        var rng = b.models.map(function(m){ return m.range; }).filter(function(v){ return v!=null && v>=100; });
        var avg = rng.length ? rng.reduce(function(a,c){return a+c;},0)/rng.length : null;
        return {b:'第'+b.batch+'批', date:b.date, n:b.models.length, ev:ev, ph:ph,
                avg:avg, top:(b.models[0]||{}).model};
      }).reverse();
      var cols2 = [
        {key:'b', label:'批次', align:'left', rowh:true},
        {key:'date', label:'发布日期', align:'left', type:'date'},
        {key:'n', label:'备案车型', unit:'款', digits:0},
        {key:'ev', label:'纯电', unit:'款', digits:0},
        {key:'ph', label:'插混', unit:'款', digits:0},
        {key:'avg', label:'平均续驶', unit:'km', digits:0},
        {key:'top', label:'首个车型', align:'left', type:'text'}
      ];

      /* 视图3：品牌累计备案数（TOP） */
      var brandCount = {};
      bs.forEach(function(b){ b.models.forEach(function(m){
        var nm = (m.brand||'').replace(/有限公司|股份|有限责任|集团|汽车|工业|科技|新能源/g,'').slice(0,12) || m.brand;
        brandCount[nm] = (brandCount[nm]||0)+1;
      }); });
      var rows3 = Object.keys(brandCount).map(function(n){ return {brand:n, n:brandCount[n]}; })
        .sort(function(a,b){ return b.n - a.n; }).slice(0,30);
      var cols3 = [
        {key:'brand', label:'企业（归一）', align:'left', type:'text'},
        {key:'n', label:'累计备案车型', unit:'款', digits:0}
      ];

      var total = bs.reduce(function(a,b){ return a+b.models.length; },0);
      var summary =
          '<b>第'+last.batch+'批</b>（'+last.date+'）备案 <b>'+last.models.length+'</b> 款乘用车'
        + '<span class="sep">|</span>覆盖 <b>'+bs.length+'</b> 批（'+bs[0].date+' → '+last.date+'）'
        + '<span class="sep">|</span>累计 <b>'+total+'</b> 款次'
        + '<span class="sep">|</span>口径 <b>减免购置税新能源车型目录（工信部）</b>';

      var evTot = 0, phTot = 0;
      bs.forEach(function(b){ b.models.forEach(function(m){ if(m.power==='纯电') evTot++; else if(m.power==='插混') phTot++; }); });
      var viewpoint = mktView('工信部备案 · 市场观点', '购置税减免目录 · 新车投放领先指标', [
        {tag:'备案节奏', cls:'', html:
          '累计 <b>'+bs.length+' 批、'+total+' 款次</b>乘用车备案（'+bs[0].date+' → '+last.date+'）。'
          + '最新第 '+last.batch+' 批（'+last.date+'）备案 '+last.models.length+' 款。备案是量产上市的前置环节，节奏加快通常预示新车投放密集期。'},
        {tag:'动力结构', cls:'good', html:
          '累计纯电备案 <b>'+evTot+'</b> 款、插混/增程 <b>'+phTot+'</b> 款，纯电为主体、插混为补充。'
          + '两条技术路线并行扩充，反映车企对增程/插混细分市场的持续加码。'},
        {tag:'领先但非落地', cls:'hot', html:
          '车型备案可作为未来数月新车供给的领先信号，但备案 ≠ 实际上市/交付；续驶里程以 CLTC 为主。'
          + '各批次具体发布日期见下方批次时间轴与数据表。'}
      ]);
      return {
        views: [
          {label:'第'+last.batch+'批车型明细（'+rows1.length+'款）', columns:cols1, rows:rows1},
          {label:'各批次车型数（'+bs.length+'批）', columns:cols2, rows:rows2},
          {label:'企业累计备案 TOP30', columns:cols3, rows:rows3}
        ],
        count: rows1.length,
        range: bs[0].date+' → '+last.date,
        updated: D.meta.generated_at,
        summary: summary, viewpoint: viewpoint
      };
    },

    /* -------- 乘联会数据：合并月度零售 / 周度零售 / 周度批发 -------- */
    cpcaCombined: function(){
      var a = ADAPTERS.autoRetail(), b = ADAPTERS.autoWeekly(), c = ADAPTERS.autoWeeklySales();
      if(!a && !b && !c) return null;
      var primary = a || b || c;
      var views = [];
      if(a) views.push({label:'① 全国乘用车零售 · 月度（乘联分会）', columns:a.columns, rows:a.rows});
      if(b) views.push({label:'② 全国乘用车零售 · 周度（周日均）', columns:b.columns, rows:b.rows});
      if(c) views.push({label:'③ 全市场销量 · 周度（厂商批发含出口）', columns:c.columns, rows:c.rows});
      var summary = [a && a.summary, b && b.summary, c && c.summary].filter(Boolean)
        .join('<span class="sep">|</span>');

      /* 市场观点：月度 / 周度分开解读 */
      var D = window.AUTO_DATA, AW = window.AUTO_WEEKLY;
      var vp = [];
      if(D && D.months && D.months.length){
        var lm = D.months[D.months.length-1];
        var view = function(v){ return '<span class="'+(v>=0?'up':'down')+'">'+mPct(v)+'</span>'; };
        vp.push({tag:'月度 · 终端零售', cls:'', html:
          '<b>'+lm.m+' 月乘用车零售 '+fx(lm.total,1)+' 万辆</b>，同比 '+view(lm.yoy)+'，环比 '+view(lm.mom)+'。'
          + 'YTD 累计 '+fx(lm.ytd,1)+' 万辆（'+view(lm.ytd_yoy)+'）。'
          + '结构上，新能源 '+fx(lm.nev,1)+' 万辆（'+view(lm.nev_yoy)+'）、渗透率升至 <b>'+fx(lm.pen,1)+'%</b>；'
          + '燃油车 '+fx(lm.fuel,1)+' 万辆、同比 '+view(lm.fuel_yoy)+'。'
          + '<em>结论：新能源渗透率续创新高，零售总量同比仍降，主要拖累来自燃油车；新能源同比降幅显著小于燃油车，是结构性亮点。</em>'});
      }
      if(AW && AW.weeks && AW.weeks.length){
        var lw = AW.weeks[AW.weeks.length-1];
        var view2 = function(v){ return '<span class="'+(v>=0?'up':'down')+'">'+mPct(v)+'</span>'; };
        vp.push({tag:'周度 · 高频拐点', cls:'good', html:
          '最新周（'+lw.s.slice(5)+'~'+lw.e.slice(5)+'，'+lw.days+' 天）周日均零售 <b>'+fx(lw.perday,2)+' 万辆/日</b>（同比 '+view2(lw.yoy)+'），'
          + '当日均 '+fx(lw.nev,1)+' 万辆、渗透率 '+fx(lw.pen,1)+'%；厂商批发日均 '+fx(lw.ws_perday,2)+' 万辆（'+view2(lw.ws_yoy)+'）。'
          + '<em>结论：周度零售同比仍承压但边际波动收窄；批发同比接近持平、明显好于零售，出口与渠道补库对批发形成支撑，需关注批零差持续性。</em>'});
      }
      var viewpoint = mktView('乘联分会数据 · 市场观点', '月度看结构 · 周度看拐点（涨绿跌红）', vp);

      return {
        views: views, rows: primary.rows, columns: primary.columns,
        count: views.reduce(function(n,v){return n+v.rows.length;},0),
        range: primary.range, updated: primary.updated, summary: summary,
        viewpoint: viewpoint
      };
    },

    /* -------- 中汽协 CAAM：月度产销 / 出口 / 新能源 -------- */
    caamMonthly: function(){
      var D = window.CAAM_DATA;
      if(!D || !D.months || !D.months.length) return null;
      var ms = D.months.slice().sort(function(x,y){return (x.y-y.y)||(x.m-y.m);});
      var last = ms[ms.length-1];
      function ym(d){ return d.y+'-'+('0'+d.m).slice(-2); }

      /* 视图1：月度明细 */
      var rows1 = ms.slice().reverse().map(function(d){
        return {
          m: ym(d), prod:d.prod, sale:d.sale, prod_yoy:d.prod_yoy, sale_yoy:d.sale_yoy,
          mom_sale:d.mom_sale, nev_prod:d.nev_prod, nev_sale:d.nev_sale,
          nev_sale_yoy:d.nev_sale_yoy, nev_share:d.nev_share,
          exp:d.exp, exp_yoy:d.exp_yoy, nev_exp:d.nev_exp, domestic:d.domestic
        };
      });
      var cols1 = [
        {key:'m',        label:'月份',        align:'left', rowh:true},
        {key:'prod',     label:'汽车产量',    unit:'万辆', digits:1},
        {key:'sale',     label:'汽车销量',    unit:'万辆', digits:1},
        {key:'prod_yoy', label:'产量同比',    unit:'%', type:'pct', digits:1},
        {key:'sale_yoy', label:'销量同比',    unit:'%', type:'pct', digits:1},
        {key:'mom_sale', label:'销量环比',    unit:'%', type:'pct', digits:1},
        {key:'nev_prod', label:'新能源产量',  unit:'万辆', digits:1},
        {key:'nev_sale', label:'新能源销量',  unit:'万辆', digits:1},
        {key:'nev_sale_yoy', label:'新能源同比', unit:'%', type:'pct', digits:1},
        {key:'nev_share',label:'新能源占比',  unit:'%', digits:1},
        {key:'exp',      label:'整车出口',    unit:'万辆', digits:1},
        {key:'exp_yoy',  label:'出口同比',    unit:'%', type:'pct', digits:1},
        {key:'nev_exp',  label:'新能源出口',  unit:'万辆', digits:1},
        {key:'domestic', label:'国内销量≈',   unit:'万辆', digits:1}
      ];

      /* 视图2：乘用车 / 商用车产销 */
      var rows2 = ms.slice().reverse().map(function(d){
        return {m:ym(d), pv_prod:d.pv_prod, pv_sale:d.pv_sale, pv_sale_yoy:d.pv_sale_yoy,
                cv_prod:d.cv_prod, cv_sale:d.cv_sale, cv_sale_yoy:d.cv_sale_yoy};
      });
      var cols2 = [
        {key:'m', label:'月份', align:'left', rowh:true},
        {key:'pv_prod', label:'乘用车产量', unit:'万辆', digits:1},
        {key:'pv_sale', label:'乘用车销量', unit:'万辆', digits:1},
        {key:'pv_sale_yoy', label:'乘用车同比', unit:'%', type:'pct', digits:1},
        {key:'cv_prod', label:'商用车产量', unit:'万辆', digits:1},
        {key:'cv_sale', label:'商用车销量', unit:'万辆', digits:1},
        {key:'cv_sale_yoy', label:'商用车同比', unit:'%', type:'pct', digits:1}
      ];

      /* 视图3：YTD 累计（官方口径） */
      var rows3 = ms.filter(function(d){return d.ytd_sale!=null;}).slice().reverse().map(function(d){
        return {m:ym(d), ytd_prod:d.ytd_prod, ytd_sale:d.ytd_sale,
                ytd_prod_yoy:d.ytd_prod_yoy, ytd_sale_yoy:d.ytd_sale_yoy};
      });
      var cols3 = [
        {key:'m', label:'截至月份', align:'left', rowh:true},
        {key:'ytd_prod', label:'累计产量', unit:'万辆', digits:1},
        {key:'ytd_sale', label:'累计销量', unit:'万辆', digits:1},
        {key:'ytd_prod_yoy', label:'累计产量同比', unit:'%', type:'pct', digits:1},
        {key:'ytd_sale_yoy', label:'累计销量同比', unit:'%', type:'pct', digits:1}
      ];

      var summary =
          '覆盖 <b>'+ms.length+'</b> 个月（'+ym(ms[0])+' → '+ym(last)+'）'
        + '<span class="sep">|</span>'+ym(last)+' 汽车产量 <b>'+fx(last.prod,1)+'</b> 万辆（'+mPct(last.prod_yoy)+'）'
        + '<span class="sep">|</span>销量 <b>'+fx(last.sale,1)+'</b> 万辆（'+mPct(last.sale_yoy)+'）'
        + '<span class="sep">|</span>新能源销量 <b>'+fx(last.nev_sale,1)+'</b> 万辆，占比 <b>'+fx(last.nev_share,1)+'%</b>'
        + '<span class="sep">|</span>整车出口 <b>'+fx(last.exp,1)+'</b> 万辆（'+mPct(last.exp_yoy)+'）'
        + (last.ytd_sale!=null ? '<span class="sep">|</span>YTD 销量 <b>'+fx(last.ytd_sale,1)+'</b> 万辆（'+mPct(last.ytd_sale_yoy)+'）' : '');

      var vw = function(v){ return '<span class="'+(v>=0?'up':'down')+'">'+mPct(v)+'</span>'; };
      var viewpoint = mktView('中汽协数据 · 市场观点', '厂商批发口径（含出口）· 涨绿跌红', [
        {tag:'总量与景气', cls:'', html:
          '<b>'+ym(last)+' 汽车产量 '+fx(last.prod,1)+' 万辆、销量 '+fx(last.sale,1)+' 万辆</b>，同比 '+vw(last.prod_yoy)+' / '+vw(last.sale_yoy)+'，'
          + '销量环比 '+vw(last.mom_sale)+'。产量与销量同比仍处负区间，景气修复偏温和；读数为厂商发货口径，含出口与渠道库存。'},
        {tag:'结构性亮点', cls:'good', html:
          '新能源销量 <b>'+fx(last.nev_sale,1)+' 万辆</b>（同比 '+vw(last.nev_sale_yoy)+'），占新车销量 <b>'+fx(last.nev_share,1)+'%</b>；'
          + '逆势保持正增长，是总量下行中的核心支撑。乘用车同比 '+vw(last.pv_sale_yoy)+'、商用车 '+vw(last.cv_sale_yoy)+'，乘用车承压更明显。'},
        {tag:'出口与需求', cls:'hot', html:
          '整车出口 <b>'+fx(last.exp,1)+' 万辆</b>（同比 '+vw(last.exp_yoy)+'），其中新能源出口 '+fx(last.nev_exp,1)+' 万辆；'
          + '以销量减出口近似的国内销量约 '+fx(last.domestic,1)+' 万辆。出口高增对冲内需疲弱，是观察总量韧性的关键变量。'}
      ]);
      return {
        views:[
          {label:'① 月度产销 / 出口 / 新能源（'+ms.length+'月）', columns:cols1, rows:rows1},
          {label:'② 乘用车 / 商用车产销', columns:cols2, rows:rows2},
          {label:'③ YTD 累计（官方口径）', columns:cols3, rows:rows3}
        ],
        rows:rows1, count:rows1.length, range:ym(ms[0])+' → '+ym(last),
        updated:D.meta.generated_at, summary:summary, viewpoint:viewpoint
      };
    },

    /* -------- 核心标的：整车上市公司估值大表 -------- */
    equities: function(){
      var D = window.EQUITIES_DATA;
      if(!D || !D.companies || !D.companies.length) return null;      var V = D.valuation || {}, Q = D.quarters || {};
      var years = ['2026','2027','2028'].filter(function(y){ return V[y] && V[y].length; });
      if(!years.length) return null;

      /* 以季度序列推算某年营收合计（复用绝对值序列） */
      function revOf(code, y){
        var rows = Q[code]; if(!rows) return null;
        var sum = 0, has = false;
        for(var i=0;i<rows.length;i++){
          if(rows[i].y===y && rows[i].rev!=null){ sum += rows[i].rev; has = true; }
        }
        return has ? sum : null;
      }
      /* 同业横向分位：本公司指标在同组中的百分位（0–100，越高越贵） */
      function pctRank(arr, v){
        if(v==null || !isFinite(v)) return null;
        var a = arr.filter(function(x){ return x!=null && isFinite(x); });
        if(a.length<2) return null;
        var below = a.filter(function(x){ return x < v; }).length;
        return Math.round(below/(a.length-1)*100);
      }

      var views = years.map(function(y, yi){
        var rows = V[y].slice();
        var peArr = rows.map(function(r){ return r.pe; });
        var psArr = rows.map(function(r){ return r.ps; });
        var prevY = yi>0 ? years[yi-1] : null;
        var rows2 = rows.map(function(r){
          var revg = r.rev_g;   /* 由抓取脚本统一按 TTM 同比（港股回退年度口径）算好 */
          return {
            co:r.co, code:r.code, mkt:mktLabel(r.mkt), exch:exchLabel(r.code)||'—', grp:r.grp, px:r.px,
            target_px:r.target_px, upside:r.upside,
            rev:r.rev, rev_g:revg==null?null:Math.round(revg*10)/10,
            np:r.np, eps:r.eps, eps_n:r.eps_n, eps_g:r.eps_g,
            pe:r.pe, pe_pct:pctRank(peArr, r.pe),
            ps:r.ps, ps_pct:pctRank(psArr, r.ps),
            pb:r.pb, mcap:r.mcap,
            net_cash:r.net_cash, fcf:r.fcf, roe:r.roe, ah_prem:r.ah_prem
          };
        });
        var cols = [
          {key:'co', label:'公司', align:'left', rowh:true},
          {key:'code', label:'代码', align:'left', type:'text'},
          {key:'mkt', label:'市场', align:'left', type:'text'},
          {key:'exch', label:'交易所', align:'left', type:'text'},
          {key:'grp', label:'分类', align:'left', type:'text'},
          {key:'px', label:'现价', unit:'本币', digits:2},
          {key:'target_px', label:'一致目标价', unit:'本币', digits:2},
          {key:'upside', label:'隐含空间', unit:'%', type:'pct', digits:1},
          {key:'mcap', label:'市值', unit:'亿元', digits:0},
          {key:'rev', label:'收入(TTM)', unit:'亿元', digits:1},
          {key:'rev_g', label:'收入增速', unit:'%', type:'pct', digits:1},
          {key:'np', label:'净利润', unit:'亿元', digits:1},
          {key:'eps', label:'EPS', unit:'元', digits:2},
          {key:'eps_g', label:'EPS增速', unit:'%', type:'pct', digits:1},
          {key:'pe', label:'PE', unit:'×', digits:1},
          {key:'pe_pct', label:'PE分位', unit:'同业%', digits:0},
          {key:'ps', label:'PS', unit:'×', digits:2},
          {key:'pb', label:'PB', unit:'×', digits:2},
          {key:'roe', label:'ROE', unit:'%', type:'pct', digits:1},
          {key:'net_cash', label:'净现金', unit:'亿元', digits:0},
          {key:'fcf', label:'FCF(TTM)', unit:'亿元', digits:0},
          {key:'ah_prem', label:'A/H溢价', unit:'%', digits:1},
          {key:'eps_n', label:'预期机构', unit:'家', digits:0}
        ];
        return {label:'CY '+y+'（'+rows2.length+' 家）', columns:cols, rows:rows2};
      });

      var nCo = D.companies.length;
      var summary = '覆盖 <b>'+nCo+'</b> 家 A股/港股整车上市公司 · 估值年度 '
        + '<b>'+years[0]+'</b> / <b>'+years[1]||'—'+'</b>'
        + '<span class="sep">|</span>PE/PS 分位为同年度同业横向百分位（越高越贵）'
        + '<span class="sep">|</span>表头可点击排序，切页后保持';

      return {
        views: views,
        rows: views[0].rows,
        columns: views[0].columns,
        count: views[0].rows.length,
        range: years[0]+' / '+years[1]+' / '+years[2],
        updated: D.meta.generated_at,
        summary: summary,
        sortable: true
      };
    },

    /* -------- 公安部保有量 / 新注册登记 -------- */
    holdingsStats: function(){
      var D = window.HOLDINGS_DATA;
      if(!D || !D.rows || !D.rows.length) return null;
      var rs = D.rows.slice().sort(function(a,b){return a.date<b.date?1:-1;});
      var last = rs[0];

      var nEst2 = rs.filter(function(d){ return d.est; }).length;
      var lab = function(d){ return d.est ? d.label + ' *' : d.label; };
      var rows1 = rs.map(function(d){
        return {label:lab(d), motor:d.motor, car:d.car, driver:d.driver, car_driver:d.car_driver,
                nev:d.nev, nev_share:d.nev_share, bev:d.bev};
      });
      var cols1 = [
        {key:'label', label:'时点', align:'left', rowh:true},
        {key:'motor', label:'机动车保有量', unit:'亿辆', digits:2},
        {key:'car', label:'汽车保有量', unit:'亿辆', digits:2},
        {key:'driver', label:'机动车驾驶人', unit:'亿人', digits:2},
        {key:'car_driver', label:'汽车驾驶人', unit:'亿人', digits:2},
        {key:'nev', label:'新能源保有量', unit:'万辆', digits:1},
        {key:'nev_share', label:'新能源占汽车', unit:'%', digits:2},
        {key:'bev', label:'纯电保有量', unit:'万辆', digits:1}
      ];
      var rows2 = rs.map(function(d){
        return {label:lab(d), reg_motor:d.reg_motor, reg_car:d.reg_car,
                reg_nev:d.reg_nev, reg_nev_share:d.reg_nev_share};
      });
      var cols2 = [
        {key:'label', label:'期间', align:'left', rowh:true},
        {key:'reg_motor', label:'新注册机动车', unit:'万辆', digits:1},
        {key:'reg_car', label:'新注册汽车', unit:'万辆', digits:1},
        {key:'reg_nev', label:'新注册新能源', unit:'万辆', digits:1},
        {key:'reg_nev_share', label:'新能源占新注册汽车', unit:'%', digits:2}
      ];

      var summary =
          '最新 <b>'+last.label+'</b>：机动车 <b>'+fx(last.motor,2)+'</b> 亿辆，汽车 <b>'+fx(last.car,2)+'</b> 亿辆'
        + '<span class="sep">|</span>新能源 <b>'+fx(last.nev,0)+'</b> 万辆，占汽车 <b>'+fx(last.nev_share,2)+'%</b>'
        + '<span class="sep">|</span>机动车驾驶人 <b>'+fx(last.driver,2)+'</b> 亿人'
        + (last.reg_nev!=null ? '<span class="sep">|</span>期间新注册新能源 <b>'+fx(last.reg_nev,1)+'</b> 万辆' : '')
        + '<span class="sep">|</span>覆盖 <b>'+rs.length+'</b> 期（'+rs[rs.length-1].label+' → '+last.label+'）'
        + (nEst2 ? '<span class="sep">|</span>其中 <b>'+nEst2+'</b> 期为相邻季度线性插值（表中标 *，图中为空心点/半透明柱）' : '');

      var prev = rs.length>1 ? rs[1] : null;
      var viewpoint = mktView('保有量数据 · 市场观点', '时点存量 vs 期间流量 · 官方季度口径', [
        {tag:'存量大盘', cls:'', html:
          '截至 <b>'+last.label+'</b>，全国机动车保有量 <b>'+fx(last.motor,2)+' 亿辆</b>、汽车 '+fx(last.car,2)+' 亿辆，'
          + '机动车驾驶人 '+fx(last.driver,2)+' 亿人。汽车保有量稳步扩张，构成庞大的售后与置换基盘，增速已从高速转入平稳。'},
        {tag:'电动化进程', cls:'good', html:
          '新能源汽车保有量 <b>'+fx(last.nev,0)+' 万辆</b>，占汽车总量 <b>'+fx(last.nev_share,2)+'%</b>，'
          + (prev&&prev.nev_share!=null?'较上期 '+fx(prev.nev_share,2)+'% 继续提升；':'')
          + '纯电动 '+fx(last.bev,0)+' 万辆。存量渗透率仍显著低于新车销量渗透率，电动化在存量端仍有较长替代空间。'},
        {tag:'新增流量', cls:'hot', html:
          (last.reg_nev!=null
            ? '期间新注册机动车 '+fx(last.reg_motor,0)+' 万辆、汽车 '+fx(last.reg_car,0)+' 万辆，其中新能源 '+fx(last.reg_nev,1)+' 万辆（占比 '+fx(last.reg_nev_share,2)+'%）。新增流量是存量结构变化的前瞻指标。'
            : '本期官方未披露新注册登记明细（见数据表空白），可参照最近一期有披露的口径观察新增流量趋势。')}
      ]);
      return {
        views:[
          {label:'① 保有量与驾驶人（时点存量）', columns:cols1, rows:rows1},
          {label:'② 新注册登记（期间流量）', columns:cols2, rows:rows2}
        ],
        rows:rows1, count:rows1.length, range:rs[rs.length-1].label+' → '+last.label,
        updated:D.meta.generated_at, summary:summary, viewpoint:viewpoint
      };
    },

    /* -------- 其他数据：分车型销量榜 + 品牌周订单 -------- */
    otherCombined: function(){
      var w = ADAPTERS.weeklyOrders(), m = ADAPTERS.modelSales();
      if(!w && !m) return null;
      var primary = w || m, views = [];
      if(w) views.push({label:'① 品牌周订单（第三方调研，非交付）', columns:w.columns, rows:w.rows});
      if(m && m.views){
        m.views.forEach(function(v,i){ views.push({label:'② '+(i+1)+'. '+v.label, columns:v.columns, rows:v.rows}); });
      }
      var vpO = [];
      if(w){
        var W = window.WEEKLY_ORDERS, lw = (W&&W.weeks&&W.weeks.length)?W.weeks[W.weeks.length-1]:null;
        if(lw){
          var tot = lw.items.reduce(function(a,b){return a+b.v;},0);
          var lead = lw.items.slice().sort(function(a,b){return b.v-a.v;}).slice(0,3)
            .map(function(it){ return it.n+' '+fx(it.v/10000,2)+' 万辆'; }).join('、');
          vpO.push({tag:'周订单 · 先行热度', cls:'hot', html:
            '第 '+lw.w+' 周（'+lw.s.slice(5)+'~'+lw.e.slice(5)+'）15 品牌新增订单合计 <b>'+fx(tot/10000,2)+' 万辆</b>，'
            + '领先品牌：'+lead+'。订单为大定/小定的第三方调研，是需求的先行热度指标，受新车上市与权益活动脉冲影响，不能等同交付。'});
        }
      }
      if(m){
        var MD = window.MODEL_DATA;
        if(MD&&MD.months&&MD.months.length){
          var ml = MD.months.slice().sort(function(a,b){return (a.y-b.y)||(a.m-b.m);}).pop();
          var t3 = ml.rows.slice(0,3).map(function(r){ return r.model+'（'+fx(r.v,0)+' 辆）'; }).join('、');
          vpO.push({tag:'车型榜 · 头部集中', cls:'good', html:
            ml.y+'-'+ml.m+' 乘用车车型零售 TOP10，头部为 '+t3+'。'
            + '爆款车型对单一品牌销量弹性大，需跟踪改款上新与竞品分流；榜单为 TOP10 截断，只反映头部。'});
        }
      }
      var viewpoint = vpO.length ? mktView('其他数据 · 市场观点', '第三方订单（周）+ 车型零售榜（月）', vpO) : null;
      return {
        views: views, rows:primary.rows, columns:primary.columns,
        count: views.reduce(function(n,v){return n+v.rows.length;},0),
        range: (w?'周订单 '+w.range:'') + (m?' · 车型榜 '+m.range:''),
        updated: primary.updated,
        summary: (w&&w.summary?w.summary:'') + '<span class="sep">|</span>' + (m&&m.summary?m.summary:''),
        viewpoint: viewpoint
      };
    },

  };

  /* ---------- 图表（纯手写 SVG，无外部依赖） ----------
     配色跟随全局：涨 = 绿，跌 = 红（香港市场习惯） */
  var MC = {
    up:window.WB.upColor(), down:window.WB.downColor(), flat:'#8a939e',
    bar:'#7d8b9c', barSoft:'#ccd4de',
    axis:'#dfe3e9', grid:'#f1f2f5', tick:'#9aa3ae',
    ink:'#3d444e', ink2:'#7c8590'
  };

  function mCol(v){ return v > 0 ? MC.up : (v < 0 ? MC.down : MC.flat); }

  /* 取整步长：让刻度落在 1/2/5/10 这类整数上，避免出现 0、3、5、8、13 这种丑值 */
  function axisStep(hi, maxDiv){
    var C = hi < 5 ? [0.5, 1, 2, 2.5, 5, 10] : [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000];
    for(var i = 0; i < C.length; i++){
      if(hi / C[i] <= maxDiv) return C[i];
    }
    return C[C.length - 1];
  }
  /* 月份标签：{y,m} -> '24/01'；纯数字月 -> 'N月'；'2024-01' -> '24/01' */
  function mlab(d){
    if(typeof d === 'string' && d.length === 7) return d.slice(2).replace('-', '/');
    if(d && d.y) return String(d.y).slice(2) + '/' + ('0' + d.m).slice(-2);
    if(d && d.m != null) return mlab(d);
    return '';
  }
  /* 完整月份：{y,m} -> '2024-01' */
  function mfull(d){ return (d && d.y) ? d.y + '-' + ('0' + d.m).slice(-2) : ''; }

  function mPct(v){ if(v == null || isNaN(v)) return '—'; return (v>0?'+':'') + (Math.round(v*10)/10).toFixed(1) + '%'; }
  function m1(v){ return (Math.round(v*10)/10).toFixed(1); }
  function m0(v){ return Math.round(v).toLocaleString('zh-CN'); }

  /* 带白色描边的标签，压在折线上也能读清 */
  function lbl(x, y, txt, fill, size, anchor, weight){
    return '<text x="'+x+'" y="'+y+'" text-anchor="'+(anchor||'middle')+'" font-size="'+(size||9)+'"'
         + (weight ? ' font-weight="'+weight+'"' : '')
         + ' fill="'+fill+'" stroke="#ffffff" stroke-width="2.8" stroke-linejoin="round"'
         + ' paint-order="stroke">'+txt+'</text>';
  }

  function ymAdd(ym, k){
    var y = +ym.slice(0,4), m = (+ym.slice(5,7) - 1) + k;
    y += Math.floor(m/12); m = ((m % 12) + 12) % 12;
    return y + '-' + ('0' + (m+1)).slice(-2);
  }
  function daysIn(ym){
    return new Date(+ym.slice(0,4), +ym.slice(5,7), 0).getDate();
  }

  /* 月度序列：2026 各月取自日数据，上年同期取自 baseline */
  function monthlySeries(){
    var D = window.MAOYAN_DATA, B = window.MAOYAN_BASELINE;
    if(!D || !D.rows || !D.rows.length || !B || !B.prev_monthly) return null;

    var sum = {}, cnt = {};
    D.rows.forEach(function(r){
      var k = r.date.slice(0,7);
      sum[k] = (sum[k] || 0) + (r.box_wan || 0);
      cnt[k] = (cnt[k] || 0) + 1;
    });

    var lastYm = D.rows[D.rows.length - 1].date.slice(0,7);

    var bars = [];
    for(var i = 0; i < 12; i++){
      var ym  = ymAdd(lastYm, i - 11);
      var val = (sum[ym] || 0) / 10000;
      var base = B.prev_monthly[ymAdd(ym, -12)];
      var part = (cnt[ym] || 0) < daysIn(ym);
      bars.push({
        ym: ym, v: val, partial: part,
        /* 未满月的月份不与上年整月比，避免算出假跌幅 */
        yoy: (!part && base && val) ? (val / base - 1) * 100 : null
      });
    }

    var yr = lastYm.slice(0,4), ytd = [], cum = 0, pcum = 0;
    for(var m = 1; m <= (+lastYm.slice(5,7)); m++){
      var mm  = ('0' + m).slice(-2);
      var cur = (sum[yr + '-' + mm] || 0) / 10000;
      var prv = B.prev_monthly[(+yr - 1) + '-' + mm] || 0;
      cum  += cur; pcum += prv;
      ytd.push({
        m: m, cum: cum, prev: pcum,
        yoy: pcum ? (cum / pcum - 1) * 100 : null,
        partial: (cnt[yr + '-' + mm] || 0) < daysIn(yr + '-' + mm)
      });
    }

    return { bars: bars, ytd: ytd, lastYm: lastYm, year: yr,
             lastDate: D.rows[D.rows.length-1].date,
             partialLast: ytd.length ? ytd[ytd.length-1].partial : false };
  }

  /* -------- 图一：月度票房（柱）+ 月度同比（线） -------- */
  function svgMonthly(S){
    var W = 680, H = 356, L = 46, R = 54;
    var bT = 28, bB = 198;            /* 柱区 */
    var yT = 240, yB = 328;           /* 同比区 */
    var band = (W - L - R) / 12;
    var BMAX = 180, YDOM = 80;

    function bx(i){ return L + band * i + band / 2; }
    function by(v){ return bB - (v / BMAX) * (bB - bT); }
    function yy(v){ return yB - ((v + YDOM) / (2 * YDOM)) * (yB - yT); }

    var s = '';

    /* 柱区网格 + 左轴 */
    [0, 45, 90, 135, 180].forEach(function(t){
      var y = by(t);
      s += '<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="'+(t===0?MC.axis:MC.grid)+'"/>';
      s += '<text x="'+(L-8)+'" y="'+(y+3.4)+'" text-anchor="end" font-size="9" fill="'+MC.tick+'">'+t+'</text>';
    });

    /* 同比区网格 + 右轴 */
    [-80, -40, 0, 40, 80].forEach(function(t){
      var y = yy(t);
      s += '<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="'+(t===0?'#d3d9e1':MC.grid)+'"'+(t===0?' stroke-dasharray="3 3"':'')+'/>';
      s += '<text x="'+(W-R+8)+'" y="'+(y+3.4)+'" font-size="9" fill="'+MC.tick+'">'+(t>0?'+':'')+t+'%</text>';
    });

    /* 柱 */
    S.bars.forEach(function(d, i){
      var y = by(d.v), h = Math.max(bB - y, 1.2);
      s += '<rect x="'+(bx(i)-11)+'" y="'+y+'" width="22" height="'+h+'" rx="2" fill="'+(d.partial?MC.barSoft:MC.bar)+'">'
         +   '<title>'+d.ym+'　'+m1(d.v)+' 亿元'+(d.partial?'（月内值）':'')+'</title></rect>';
      s += '<text x="'+bx(i)+'" y="'+(y-5)+'" text-anchor="middle" font-size="8.6" fill="#6b7480">'+m1(d.v)+'</text>';
    });

    /* 同比折线 */
    var pts = [];
    S.bars.forEach(function(d, i){ if(d.yoy!=null) pts.push(bx(i)+','+yy(d.yoy)); });
    s += '<polyline points="'+pts.join(' ')+'" fill="none" stroke="#46566b" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>';

    /* 同比点 + 数值（正负分区错位，避免标签相撞） */
    S.bars.forEach(function(d, i){
      if(d.yoy==null) return;
      var cy = yy(d.yoy), c = mCol(d.yoy);
      var ly = d.yoy <= 15 ? cy - 9 : cy + 14;
      s += '<circle cx="'+bx(i)+'" cy="'+cy+'" r="2.6" fill="'+c+'">'
         +   '<title>'+d.ym+'　同比 '+mPct(d.yoy)+'</title></circle>';
      s += lbl(bx(i), ly, mPct(d.yoy), c, 8.6);
    });

    /* 年份分界 */
    var sl = L + band;
    s += '<line x1="'+sl+'" y1="'+(bT-4)+'" x2="'+sl+'" y2="'+yB+'" stroke="#e2e6ec" stroke-dasharray="3 3"/>';

    /* 月份标签 */
    S.bars.forEach(function(d, i){
      var lab = i === 0 ? (d.ym.slice(2,4) + '/' + d.ym.slice(5,7)) : String(+d.ym.slice(5,7));
      s += '<text x="'+bx(i)+'" y="'+(yB+15)+'" text-anchor="middle" font-size="9" fill="'+(i===0?'#a4acb6':MC.ink2)+'">'+lab+'</text>';
    });

    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="月度票房与同比">'+s+'</svg>';
  }

  /* -------- 图二：YTD 累计曲线 + 月底同比 -------- */
  function svgYtd(S){
    var W = 680, H = 356, L = 46, R = 54;
    var top = 40, bot = 300, YMAX = 520;
    var n = S.ytd.length;
    if(!n) return '';
    var x0 = L + 32, x1 = W - R - 30;
    var step = n > 1 ? (x1 - x0) / (n - 1) : 0;

    function px(i){ return n > 1 ? x0 + step * i : (x0 + x1) / 2; }
    function py(v){ return bot - (v / YMAX) * (bot - top); }

    var s = '';

    [0, 100, 200, 300, 400, 500].forEach(function(t){
      var y = py(t);
      s += '<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="'+(t===0?MC.axis:MC.grid)+'"/>';
      s += '<text x="'+(L-8)+'" y="'+(y+3.4)+'" text-anchor="end" font-size="9" fill="'+MC.tick+'">'+t+'</text>';
    });

    /* 上年同期（参考线） */
    var pp = S.ytd.map(function(d, i){ return px(i)+','+py(d.prev); }).join(' ');
    s += '<polyline points="'+pp+'" fill="none" stroke="#ccd4de" stroke-width="1.2" stroke-dasharray="4 3"/>';

    /* 本年 YTD 曲线 */
    var cp = S.ytd.map(function(d, i){ return px(i)+','+py(d.cum); }).join(' ');
    s += '<polyline points="'+cp+'" fill="none" stroke="#1f2a37" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';

    /* 月结点 + 同比标注（首点右移贴轴，避免压到纵轴） */
    S.ytd.forEach(function(d, i){
      var cx = px(i), cy = py(d.cum), c = mCol(d.yoy);
      var partial = d.partial;
      s += '<circle cx="'+cx+'" cy="'+cy+'" r="3.1" fill="'+(partial?'#fff':'#1f2a37')+'" stroke="#1f2a37" stroke-width="1.5">'
         +   '<title>截至 '+d.m+' 月底　累计 '+m1(d.cum)+' 亿元　同比 '+mPct(d.yoy)+'</title></circle>';

      var lx = cx, ly = cy - 11;
      if(i === 0){ lx = cx + 2; ly = cy - 9; }
      if(i === n - 1){ lx = cx - 2; }
      s += lbl(lx, ly, mPct(d.yoy)+(partial?'*':''), c, 9.4, 'middle', 600);

      s += '<text x="'+cx+'" y="'+(bot+16)+'" text-anchor="middle" font-size="9" fill="'+MC.ink2+'">'+d.m+'月</text>';
    });

    /* 末点累计值 */
    var last = S.ytd[n-1];
    s += lbl(px(n-1)-5, py(last.cum)+17, m1(last.cum)+' 亿', MC.ink, 9, 'end');

    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="YTD 累计票房与月底同比">'+s+'</svg>';
  }

  /* -------- 图表卡片组装 -------- */
  /* ================= 澳门博彩毛收入（DICJ 月度） ================= */

  function macauSeries(){
    var D = window.MACAU_DATA;
    if(!D || !D.months || !D.months.length) return null;

    var bars = D.months.map(function(d){
      return {
        mi: d.m, ggr: d.ggr / 100, yoy: d.yoy,
        cum: d.cum / 100, cumyoy: d.cum_yoy,
        base19: d.base2019 ? d.base2019 / 100 : null
      };
    });

    var n = bars.length;
    function cumOf(list){
      var acc = 0, out = [];
      (list || []).slice(0, n).forEach(function(x){ acc += x.ggr; out.push(acc / 100); });
      return out;
    }

    return {
      bars: bars,
      prevCum: cumOf(D.prev_year_months),
      baseCum: cumOf(D.baseline_months),
      year: D.meta.year,
      prevYear: D.meta.prev_year,
      baseYear: D.meta.baseline_year || 2019
    };
  }

  /* -------- 图一：月度毛收入（柱）+ 月度同比（线，右轴） -------- */
  function svgMacauMonthly(S){
    var W = 680, H = 356, L = 50, R = 58;
    var bT = 30, bB = 196;
    var yT = 238, yB = 326;
    var band = (W - L - R) / 12;

    var maxG = S.bars.reduce(function(a,b){ return b.ggr > a.ggr ? b : a; }).ggr;
    var BMAX = Math.ceil(maxG / 50) * 50;
    var amax = S.bars.reduce(function(a,b){ return Math.max(a, Math.abs(b.yoy || 0)); }, 0);
    var YDOM = Math.max(20, Math.ceil(amax / 10) * 10);

    function bx(mi){ return L + band * (mi - 1) + band / 2; }
    function by(v){ return bB - (v / BMAX) * (bB - bT); }
    function yy(v){ return yB - ((v + YDOM) / (2 * YDOM)) * (yB - yT); }

    var s = '';
    var i, t, y;

    /* 柱区网格 + 左轴 */
    for(i = 0; i <= 4; i++){
      t = BMAX / 4 * i;
      y = by(t);
      s += '<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="'+(i===0?MC.axis:MC.grid)+'"/>';
      s += '<text x="'+(L-8)+'" y="'+(y+3.4)+'" text-anchor="end" font-size="9" fill="'+MC.tick+'">'+Math.round(t)+'</text>';
    }
    s += '<text x="'+(L-8)+'" y="'+(bT-12)+'" text-anchor="end" font-size="8.5" fill="'+MC.tick+'">亿澳门元</text>';

    /* 同比区网格 + 右轴 */
    [-YDOM, -YDOM/2, 0, YDOM/2, YDOM].forEach(function(v){
      var gy = yy(v);
      s += '<line x1="'+L+'" y1="'+gy+'" x2="'+(W-R)+'" y2="'+gy+'" stroke="'+(v===0?'#d3d9e1':MC.grid)+'"'
         + (v===0 ? ' stroke-dasharray="3 3"' : '') + '/>';
      s += '<text x="'+(W-R+8)+'" y="'+(gy+3.4)+'" font-size="9" fill="'+MC.tick+'">'
         + (v>0?'+':'') + Math.round(v) + '%</text>';
    });

    /* 柱 + 数值 */
    S.bars.forEach(function(d){
      var byy = by(d.ggr), h = Math.max(bB - byy, 1.2);
      s += '<rect x="'+(bx(d.mi)-11)+'" y="'+byy+'" width="22" height="'+h+'" rx="2" fill="'+MC.bar+'">'
         +   '<title>'+S.year+' 年 '+d.mi+' 月　'+m1(d.ggr)+' 亿澳门元　同比 '+mPct(d.yoy)+'</title></rect>';
      s += '<text x="'+bx(d.mi)+'" y="'+(byy-5)+'" text-anchor="middle" font-size="8.6" fill="#6b7480">'+m1(d.ggr)+'</text>';
    });

    /* 同比折线 */
    var pts = S.bars.map(function(d){ return bx(d.mi) + ',' + yy(d.yoy || 0); });
    s += '<polyline points="'+pts.join(' ')+'" fill="none" stroke="#46566b" stroke-width="1.5"'
       + ' stroke-linejoin="round" stroke-linecap="round"/>';

    S.bars.forEach(function(d){
      var cy = yy(d.yoy || 0), c = mCol(d.yoy);
      var ly = (d.yoy || 0) <= YDOM * 0.35 ? cy - 9 : cy + 14;
      s += '<circle cx="'+bx(d.mi)+'" cy="'+cy+'" r="2.6" fill="'+c+'"><title>'+d.mi+' 月　同比 '+mPct(d.yoy)+'</title></circle>';
      /* 首月标签左边界贴轴，避免越过纵轴 */
      if(d.mi === 1) s += lbl(bx(d.mi) - 6, ly, mPct(d.yoy), c, 8.6, 'start');
      else           s += lbl(bx(d.mi), ly, mPct(d.yoy), c, 8.6);
    });

    /* 月份轴 */
    for(i = 1; i <= 12; i++){
      var has = i <= S.bars.length;
      s += '<text x="'+bx(i)+'" y="'+(yB+15)+'" text-anchor="middle" font-size="9" fill="'
         + (has ? MC.ink2 : '#c9ced6') + '">'+i+'</text>';
    }

    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="澳门月度博彩毛收入与同比">'+s+'</svg>';
  }

  /* -------- 图二：YTD 累计（本年 / 上年 / 2019 疫前） -------- */
  function svgMacauYtd(S){
    var W = 680, H = 356, L = 54, R = 58;
    var top = 36, bot = 300;
    var n = S.bars.length;
    if(!n) return '';

    var maxV = Math.max(S.bars[n-1].cum,
                        (S.prevCum[n-1] || 0),
                        (S.baseCum[n-1] || 0));
    var YMAX = Math.ceil(maxV / 500) * 500;

    var x0 = L + 34, x1 = W - R - 34;
    var step = n > 1 ? (x1 - x0) / (n - 1) : 0;
    function px(i){ return n > 1 ? x0 + step * i : (x0 + x1) / 2; }
    function py(v){ return bot - (v / YMAX) * (bot - top); }

    var s = '', i;

    for(i = 0; i <= 5; i++){
      var t = YMAX / 5 * i, y = py(t);
      s += '<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="'+(i===0?MC.axis:MC.grid)+'"/>';
      s += '<text x="'+(L-8)+'" y="'+(y+3.4)+'" text-anchor="end" font-size="9" fill="'+MC.tick+'">'+m0(t)+'</text>';
    }
    s += '<text x="'+(L-8)+'" y="'+(top-14)+'" text-anchor="end" font-size="8.5" fill="'+MC.tick+'">亿澳门元</text>';

    /* 2019 疫前基准（点线） */
    if(S.baseCum.length === n){
      s += '<polyline points="'+S.baseCum.map(function(v, k){ return px(k)+','+py(v); }).join(' ')
         + '" fill="none" stroke="#b9c2ce" stroke-width="1.2" stroke-dasharray="1.5 3"/>';
    }
    /* 上年同期（虚线） */
    if(S.prevCum.length === n){
      s += '<polyline points="'+S.prevCum.map(function(v, k){ return px(k)+','+py(v); }).join(' ')
         + '" fill="none" stroke="#ccd4de" stroke-width="1.3" stroke-dasharray="4 3"/>';
    }
    /* 本年累计（实线） */
    s += '<polyline points="'+S.bars.map(function(d, k){ return px(k)+','+py(d.cum); }).join(' ')
       + '" fill="none" stroke="#1f2a37" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';

    /* 结点 + 累计同比 + 月轴 */
    S.bars.forEach(function(d, k){
      var cx = px(k), cy = py(d.cum), c = mCol(d.cumyoy);
      s += '<circle cx="'+cx+'" cy="'+cy+'" r="3.1" fill="#1f2a37" stroke="#fff" stroke-width="1.2">'
         +   '<title>截至 '+d.mi+' 月底　累计 '+m1(d.cum)+' 亿澳门元　同比 '+mPct(d.cumyoy)+'</title></circle>';
      var lx = cx, ly = cy - 11;
      if(k === 0){ lx = cx + 3; }
      s += lbl(lx, ly, mPct(d.cumyoy), c, 9, 'middle', 600);
      s += '<text x="'+cx+'" y="'+(bot+16)+'" text-anchor="middle" font-size="9" fill="'+MC.ink2+'">'+d.mi+'月</text>';
    });

    /* 末点数值 */
    var lastD = S.bars[n-1];
    s += '<text x="'+px(n-1)+'" y="'+(py(lastD.cum)+20)+'" text-anchor="end" font-size="9.4"'
       + ' font-weight="600" fill="#1f2a37">'+m1(lastD.cum)+'</text>';

    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="澳门博彩 YTD 累计对比">'+s+'</svg>';
  }

  /* ================= 全国乘用车零售（乘联分会 CPCA） ================= */

  function autoSeries(){
    var D = window.AUTO_DATA;
    if(!D || !D.months || !D.months.length) return null;
    var ms = D.months;
    return {
      ms: ms,
      year: D.meta.year,
      range: mfull(ms[0]) + ' ~ ' + mfull(ms[ms.length - 1]),
      n: ms.length,
      /* 上年同期：按乘联分会公布的同比倒算，仅供趋势参照 */
      prev: ms.map(function(d){ return d.yoy==null ? null : d.total/(1 + d.yoy/100); }),
      ytdPrev: ms.map(function(d){ return d.ytd_yoy==null ? null : d.ytd/(1 + d.ytd_yoy/100); })
    };
  }

  /* -------- 图一：月度零售结构（燃油+新能源 堆叠柱）+ 渗透率 -------- */
  function svgAutoMonthly(S){
    var W = 680, H = 356, L = 50, R = 56;
    var bT = 30, bB = 196;            /* 柱区 */
    var pT = 238, pB = 316;           /* 渗透率区 */
    var band = (W - L - R) / 12;
    var PMIN = 20, PMAX = 80;

    var maxT = S.ms.reduce(function(a,b){ return b.total > a.total ? b : a; }).total;
    var BMAX = Math.ceil(maxT / 50) * 50;

    function bx(m){ return L + band * (m - 1) + band / 2; }
    function by(v){ return bB - (v / BMAX) * (bB - bT); }
    function py(v){ return pB - ((v - PMIN) / (PMAX - PMIN)) * (pB - pT); }

    var s = '', i, t, y;

    /* 柱区网格 + 左轴 */
    for(i = 0; i <= 4; i++){
      t = BMAX / 4 * i; y = by(t);
      s += '<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="'+(i===0?MC.axis:MC.grid)+'"/>';
      s += '<text x="'+(L-8)+'" y="'+(y+3.4)+'" text-anchor="end" font-size="9" fill="'+MC.tick+'">'+Math.round(t)+'</text>';
    }
    s += '<text x="'+(L-8)+'" y="'+(bT-12)+'" text-anchor="end" font-size="8.5" fill="'+MC.tick+'">万辆</text>';

    /* 渗透率区网格 + 右轴 */
    [20, 40, 60, 80].forEach(function(v){
      var gy = py(v);
      s += '<line x1="'+L+'" y1="'+gy+'" x2="'+(W-R)+'" y2="'+gy+'" stroke="'+MC.grid+'"/>';
      s += '<text x="'+(W-R+8)+'" y="'+(gy+3.4)+'" font-size="9" fill="'+MC.tick+'">'+v+'%</text>';
    });
    s += '<text x="'+(W-R+8)+'" y="'+(pT-12)+'" font-size="8.5" fill="'+MC.tick+'">渗透率</text>';

    /* 堆叠柱：燃油在下、新能源在上 */
    S.ms.forEach(function(d){
      var y0 = by(0), yF = by(d.fuel), yT = by(d.total);
      s += '<rect x="'+(bx(d.m)-12)+'" y="'+yF+'" width="24" height="'+Math.max(y0-yF,1)+'" fill="#ccd4de" rx="1">'
         +   '<title>'+d.m+' 月　燃油车 '+m1(d.fuel)+' 万辆（'+mPct(d.fuel_yoy)+'）</title></rect>';
      s += '<rect x="'+(bx(d.m)-12)+'" y="'+yT+'" width="24" height="'+Math.max(yF-yT,1)+'" fill="#3f6f8f" rx="1">'
         +   '<title>'+d.m+' 月　新能源 '+m1(d.nev)+' 万辆（'+mPct(d.nev_yoy)+'）</title></rect>';
      s += '<text x="'+bx(d.m)+'" y="'+(yT-5)+'" text-anchor="middle" font-size="8.4" fill="#6b7480">'+m1(d.total)+'</text>';
    });

    /* 渗透率折线 */
    var pts = S.ms.map(function(d){ return bx(d.m) + ',' + py(d.pen); });
    s += '<polyline points="'+pts.join(' ')+'" fill="none" stroke="#1f2a37" stroke-width="1.6"'
       + ' stroke-linejoin="round" stroke-linecap="round"/>';

    S.ms.forEach(function(d, k){
      var cx = bx(d.m), cy = py(d.pen);
      s += '<circle cx="'+cx+'" cy="'+cy+'" r="2.6" fill="#1f2a37" stroke="#fff" stroke-width="1.2">'
         +   '<title>'+d.m+' 月　渗透率 '+m1(d.pen)+'%</title></circle>';
      s += lbl(k === 0 ? cx + 4 : cx, cy - 8, m1(d.pen)+'%', '#1f2a37', 8.2, 'middle');
    });

    /* 月份轴 */
    for(i = 1; i <= 12; i++){
      var has = i <= S.ms.length;
      s += '<text x="'+bx(i)+'" y="'+(pB+16)+'" text-anchor="middle" font-size="9" fill="'
         + (has ? MC.ink2 : '#c9ced6') + '">'+i+'</text>';
    }

    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="乘用车月度零售结构与新能源渗透率">'+s+'</svg>';
  }

  /* -------- 图二：总量 / 新能源 / 燃油车 三线同比 -------- */
  function svgAutoYoy(S){
    var W = 680, H = 356, L = 50, R = 58;
    var top = 40, bot = 300;
    var band = (W - L - R) / 12;

    function bx(m){ return L + band * (m - 1) + band / 2; }

    var all = [];
    S.ms.forEach(function(d){
      all.push(d.yoy);
      if(d.nev_yoy != null)  all.push(d.nev_yoy);
      if(d.fuel_yoy != null) all.push(d.fuel_yoy);
    });
    var hi = Math.max.apply(null, all), lo = Math.min.apply(null, all);
    var YMAX = Math.max(10, Math.ceil(hi / 10) * 10);
    var YMIN = Math.min(-50, Math.floor(lo / 10) * 10);

    function py(v){ return bot - ((v - YMIN) / (YMAX - YMIN)) * (bot - top); }

    var s = '';

    for(var t = YMIN; t <= YMAX; t += 10){
      var y = py(t);
      s += '<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="'+(t===0?'#d3d9e1':MC.grid)+'"'
         + (t===0 ? ' stroke-dasharray="3 3"' : '') + '/>';
      s += '<text x="'+(L-8)+'" y="'+(y+3.4)+'" text-anchor="end" font-size="9" fill="'+MC.tick+'">'
         + (t>0?'+':'') + t + '%</text>';
    }

    var series = [
      {key:'yoy',      name:'总量',   color:'#1f2a37'},
      {key:'nev_yoy',  name:'新能源', color:'#3f6f8f'},
      {key:'fuel_yoy', name:'燃油车', color:'#b06a3b'}
    ];

    series.forEach(function(se){
      var pts = [];
      S.ms.forEach(function(d){ if(d[se.key] != null) pts.push(bx(d.m) + ',' + py(d[se.key])); });
      s += '<polyline points="'+pts.join(' ')+'" fill="none" stroke="'+se.color+'" stroke-width="1.7"'
         + ' stroke-linejoin="round" stroke-linecap="round"/>';
    });

    series.forEach(function(se){
      S.ms.forEach(function(d){
        if(d[se.key] == null) return;
        s += '<circle cx="'+bx(d.m)+'" cy="'+py(d[se.key])+'" r="2.4" fill="'+se.color+'">'
           +   '<title>'+d.m+' 月　'+se.name+'同比 '+mPct(d[se.key])+'</title></circle>';
      });

      var lastD = null;
      for(var k = S.ms.length - 1; k >= 0; k--){ if(S.ms[k][se.key] != null){ lastD = S.ms[k]; break; } }
      if(lastD){
        var lx = bx(lastD.m) + 7, ly = py(lastD[se.key]) + 3;
        s += '<circle cx="'+bx(lastD.m)+'" cy="'+py(lastD[se.key])+'" r="3.2" fill="'+se.color+'"/>';
        s += lbl(lx, ly, mPct(lastD[se.key]), se.color, 9, 'start', 600);
      }
    });

    for(var i = 1; i <= 12; i++){
      var has = i <= S.ms.length;
      s += '<text x="'+bx(i)+'" y="'+(bot+16)+'" text-anchor="middle" font-size="9" fill="'
         + (has ? MC.ink2 : '#c9ced6') + '">'+i+'</text>';
    }

    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="乘用车零售同比三条线">'+s+'</svg>';
  }

  /* -------- 图三：YTD 累计零售 · 今年 vs 上年 -------- */
  function svgAutoYtd(S){
    var W = 680, H = 356, L = 54, R = 58;
    var top = 42, bot = 300;
    var n = S.ms.length;
    if(!n) return '';

    /* 纵轴上限必须同时覆盖「本年累计」与「上年同期」，否则上年线会跑出画布 */
    var maxV = Math.max(S.ms[n-1].ytd, S.ytdPrev[n-1] || 0);
    var YMAX = Math.ceil(maxV / 500) * 500;

    var x0 = L + 34, x1 = W - R - 42;
    var step = n > 1 ? (x1 - x0) / (n - 1) : 0;
    function px(k){ return n > 1 ? x0 + step * k : (x0 + x1) / 2; }
    function py(v){ return bot - (v / YMAX) * (bot - top); }

    var s = '', i;

    for(i = 0; i <= 4; i++){
      var t = YMAX / 4 * i, y = py(t);
      s += '<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="'+(i===0?MC.axis:MC.grid)+'"/>';
      s += '<text x="'+(L-8)+'" y="'+(y+3.4)+'" text-anchor="end" font-size="9" fill="'+MC.tick+'">'+m0(t)+'</text>';
    }
    s += '<text x="'+(L-8)+'" y="'+(top-14)+'" text-anchor="end" font-size="8.5" fill="'+MC.tick+'">万辆</text>';

    /* 上年同期（虚线） */
    s += '<polyline points="'+S.ytdPrev.map(function(v, k){ return px(k) + ',' + py(v); }).join(' ')
       + '" fill="none" stroke="#c2cad4" stroke-width="1.3" stroke-dasharray="4 3"/>';

    /* 本年累计（实线） */
    s += '<polyline points="'+S.ms.map(function(d, k){ return px(k) + ',' + py(d.ytd); }).join(' ')
       + '" fill="none" stroke="#1f2a37" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';

    S.ms.forEach(function(d, k){
      var cx = px(k), cy = py(d.ytd), c = mCol(d.ytd_yoy);
      s += '<circle cx="'+cx+'" cy="'+cy+'" r="3.1" fill="#1f2a37" stroke="#fff" stroke-width="1.2">'
         +   '<title>截至 '+d.m+' 月底　累计 '+m1(d.ytd)+' 万辆　同比 '+mPct(d.ytd_yoy)+'</title></circle>';
      s += lbl(k === 0 ? cx + 3 : cx, cy - 11, mPct(d.ytd_yoy), c, 9, 'middle', 600);
      s += '<text x="'+cx+'" y="'+(bot+16)+'" text-anchor="middle" font-size="9" fill="'+MC.ink2+'">'+d.m+'月</text>';
    });

    var lastD = S.ms[n-1];
    s += '<text x="'+px(n-1)+'" y="'+(py(lastD.ytd)+20)+'" text-anchor="end" font-size="9.4"'
       + ' font-weight="600" fill="#1f2a37">'+m1(lastD.ytd)+'</text>';

    var prevEnd = S.ytdPrev[n-1];
    if(prevEnd){
      s += '<text x="'+px(n-1)+'" y="'+(py(prevEnd)-8)+'" text-anchor="end" font-size="9"'
         + ' fill="#9aa3ae">上年 '+m1(prevEnd)+'</text>';
    }

    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="乘用车 YTD 累计零售今年与上年对比">'+s+'</svg>';
  }

  /* ================= 全国乘用车零售（CPCA 周度） ================= */

  function weeklySeries(){
    var D = window.AUTO_WEEKLY;
    if(!D || !D.weeks || !D.weeks.length) return null;
    return { weeks: D.weeks, n: D.weeks.length, year: D.meta.year };
  }

  /* 通用：柱（万辆，左轴）+ 折线（%，右轴） */
  function svgWkBarLine(S, cfg){
    var W = 680, H = 356, L = 52, R = 58;
    var top = 34, bot = 300;
    var n = S.n;
    var band = (W - L - R) / n;
    function bx(k){ return L + band * k + band / 2; }

    var vs = S.weeks.map(cfg.v);
    var vmax = Math.max.apply(null, vs);

    var ls  = S.weeks.map(cfg.l).filter(function(x){ return x != null; });
    var lhi = Math.max.apply(null, ls), llo = Math.min.apply(null, ls);

    /* 取整步长，保证刻度是 20 / 10 这样的整数，而不是 33%、68% 这种 */
    var CAND = [1, 2, 5, 10, 20, 25, 50, 100];
    function niceStep(hi, lo){
      var span = hi - lo, k;
      for(k = 0; k < CAND.length; k++){
        if(span / CAND[k] <= 6) return CAND[k];
      }
      return 100;
    }

    var BSTEP = axisStep(vmax, 6);
    var BMAX = Math.ceil(vmax / BSTEP) * BSTEP;

    var LSTEP = niceStep(lhi, llo);
    var LMAX = Math.ceil(lhi / LSTEP) * LSTEP;
    var LMIN = Math.floor(llo / LSTEP) * LSTEP;
    if(LMAX === LMIN) LMAX = LMIN + LSTEP;

    function by(v){ return bot - (v / BMAX) * (bot - top); }
    function ly(v){ return bot - ((v - LMIN) / (LMAX - LMIN)) * (bot - top); }

    var s = '', i;

    /* 左轴：万辆 */
    for(var bt = 0; bt <= BMAX + 1e-9; bt += BSTEP){
      var y = by(bt);
      s += '<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="'+(bt===0?MC.axis:MC.grid)+'"/>';
      s += '<text x="'+(L-8)+'" y="'+(y+3.4)+'" text-anchor="end" font-size="9" fill="'+MC.tick+'">'
         + (BSTEP < 1 ? bt.toFixed(1) : Math.round(bt)) + '</text>';
    }
    s += '<text x="'+(L-8)+'" y="'+(top-14)+'" text-anchor="end" font-size="8.5" fill="'+MC.tick+'">'+(cfg.unitLeft||'万辆')+'</text>';

    /* 右轴：百分比 */
    for(var u = LMIN; u <= LMAX + 1e-9; u += LSTEP){
      var uy = ly(u);
      s += '<text x="'+(W-R+8)+'" y="'+(uy+3.4)+'" font-size="9" fill="'+MC.tick+'">'
         + (u>0?'+':'') + Math.round(u) + '%</text>';
      s += '<line x1="'+(W-R)+'" y1="'+uy+'" x2="'+(W-R+5)+'" y2="'+uy+'" stroke="'+MC.axis+'"/>';
    }
    s += '<text x="'+(W-R+8)+'" y="'+(top-14)+'" font-size="8.5" fill="'+MC.tick+'">'+cfg.unit+'</text>';

    /* 零线（同比图才有意义） */
    if(LMIN < 0 && LMAX > 0){
      s += '<line x1="'+L+'" y1="'+ly(0)+'" x2="'+(W-R)+'" y2="'+ly(0)+'" stroke="#d3d9e1" stroke-dasharray="3 3"/>';
    }

    /* 月份分隔：两个标签靠得太近时，后一个自动降到下一行，避免粘连 */
    var prevM = '', lastLX = -999;
    S.weeks.forEach(function(w, k){
      var mm = w.e.slice(5, 7);
      if(mm !== prevM){
        if(k > 0) s += '<line x1="'+bx(k)+'" y1="'+top+'" x2="'+bx(k)+'" y2="'+bot+'" stroke="#eef0f4"/>';
        var rowY = (bx(k) - lastLX < 24) ? 11 : 0;
        s += '<text x="'+bx(k)+'" y="'+(bot+16+rowY)+'" text-anchor="middle" font-size="8.6" fill="'+MC.ink2+'">'+(+mm)+'月</text>';
        lastLX = bx(k);
        prevM = mm;
      }
    });

    /* 柱 */
    var bw = Math.min(10, band * 0.6);
    S.weeks.forEach(function(w, k){
      var v = cfg.v(w);
      if(v == null) return;
      var y = by(v), h = Math.max(bot - y, 1);
      s += '<rect x="'+(bx(k)-bw/2)+'" y="'+y+'" width="'+bw+'" height="'+h+'" rx="1" fill="'+cfg.bar+'">'
         +   '<title>'+w.s.slice(5)+' ~ '+w.e.slice(5)+'　'+cfg.tip(w)+'</title></rect>';
    });

    /* 折线 */
    var pts = [];
    S.weeks.forEach(function(w, k){
      var v = cfg.l(w);
      if(v != null) pts.push(bx(k) + ',' + ly(v));
    });
    s += '<polyline points="'+pts.join(' ')+'" fill="none" stroke="'+cfg.line+'" stroke-width="1.6"'
       + ' stroke-linejoin="round" stroke-linecap="round"/>';

    /* 折线点（只在高低点与末点画，避免密集） */
    S.weeks.forEach(function(w, k){
      var v = cfg.l(w);
      if(v == null) return;
      s += '<circle cx="'+bx(k)+'" cy="'+ly(v)+'" r="1.9" fill="'+cfg.line+'">'
         +   '<title>'+w.s.slice(5)+' ~ '+w.e.slice(5)+'　'+cfg.ltip(w)+'</title></circle>';
    });

    /* 末点标注 */
    var lastK = n - 1, lastV = cfg.l(S.weeks[lastK]);
    if(lastV != null){
      s += '<circle cx="'+bx(lastK)+'" cy="'+ly(lastV)+'" r="2.8" fill="'+cfg.line+'"/>';
      s += lbl(bx(lastK) - 4, ly(lastV) - 8, mPct(lastV), cfg.line, 9.2, 'end', 600);
    }

    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+cfg.aria+'">'+s+'</svg>';
  }

  /* 通用：两条折线（同轴，万辆/日），用于「零售 vs 批发」「今年 vs 上年」 */
  function svgWkTwoLine(S, cfg){
    var W = 680, H = 356, L = 52, R = 58;
    var top = 34, bot = 300;
    var n = S.n;
    var band = (W - L - R) / n;
    function bx(k){ return L + band * k + band / 2; }

    var vals = [];
    S.weeks.forEach(function(w){
      var a = cfg.a(w), b = cfg.b(w);
      if(a != null) vals.push(a);
      if(b != null) vals.push(b);
    });
    var hi = Math.max.apply(null, vals);

    var BSTEP = axisStep(hi, 8);
    var BMAX = Math.ceil(hi / BSTEP) * BSTEP;
    function by(v){ return bot - (v / BMAX) * (bot - top); }

    var s = '', i;

    for(i = 0; i * BSTEP <= BMAX + 1e-9; i++){
      var t = i * BSTEP, y = by(t);
      s += '<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="'+(t===0?MC.axis:MC.grid)+'"/>';
      s += '<text x="'+(L-8)+'" y="'+(y+3.4)+'" text-anchor="end" font-size="9" fill="'+MC.tick+'">'
         + (BSTEP < 1 ? t.toFixed(1) : Math.round(t)) + '</text>';
    }
    s += '<text x="'+(L-8)+'" y="'+(top-14)+'" text-anchor="end" font-size="8.5" fill="'+MC.tick+'">'+(cfg.unitLeft||'万辆/日')+'</text>';
    var prevM = '', lastLX = -999;
    S.weeks.forEach(function(w, k){
      var mm = w.e.slice(5, 7);
      if(mm !== prevM){
        if(k > 0) s += '<line x1="'+bx(k)+'" y1="'+top+'" x2="'+bx(k)+'" y2="'+bot+'" stroke="#eef0f4"/>';
        var rowY = (bx(k) - lastLX < 24) ? 11 : 0;
        s += '<text x="'+bx(k)+'" y="'+(bot+16+rowY)+'" text-anchor="middle" font-size="8.6" fill="'+MC.ink2+'">'+(+mm)+'月</text>';
        lastLX = bx(k);
        prevM = mm;
      }
    });

    /* 两条线 */
    [ {v: cfg.a, c: cfg.ca, dash: cfg.dashA, name: cfg.na},
      {v: cfg.b, c: cfg.cb, dash: cfg.dashB, name: cfg.nb} ].forEach(function(sr, si){
      var pts = [];
      S.weeks.forEach(function(w, k){
        var v = sr.v(w);
        if(v != null) pts.push(bx(k) + ',' + by(v));
      });
      if(!pts.length) return;
      s += '<polyline points="'+pts.join(' ')+'" fill="none" stroke="'+sr.c+'" stroke-width="1.7"'
         + ' stroke-linejoin="round" stroke-linecap="round"'
         + (sr.dash ? ' stroke-dasharray="5 3"' : '') + '/>';

      S.weeks.forEach(function(w, k){
        var v = sr.v(w);
        if(v == null) return;
        s += '<circle cx="'+bx(k)+'" cy="'+by(v)+'" r="1.9" fill="'+sr.c+'">'
           +   '<title>'+w.s.slice(5)+' ~ '+w.e.slice(5)+'　'+sr.name+' '+fx(v,2)+' '+(cfg.unitSuffix||'万辆/日')+'</title></circle>';
      });

      /* 末点标注：第一条在点上方，第二条在点下方，避免两条线靠得近时重叠 */
      var lk = -1;
      S.weeks.forEach(function(w, k){ if(sr.v(w) != null) lk = k; });
      if(lk >= 0){
        var lv = sr.v(S.weeks[lk]);
        var ov = (si === 0) ? cfg.b(S.weeks[lk]) : cfg.a(S.weeks[lk]);
        var dy = (ov != null && lv < ov) ? 16 : -9;
        s += '<circle cx="'+bx(lk)+'" cy="'+by(lv)+'" r="2.8" fill="'+sr.c+'"/>';
        s += lbl(bx(lk) - 2, by(lv) + dy, fx(lv,2), sr.c, 9.2, 'end', 600);
      }
    });

    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+cfg.aria+'">'+s+'</svg>';
  }

  /* ================= 新势力品牌月度销量 ================= */
  function brandSeries(){
    var D = window.BRAND_DATA;
    if(!D || !D.brands || !D.brands.length) return null;
    var months = D.meta.months;
    var brands = D.brands.slice();                       // 已按累计降序
    var labels = months.map(function(m){ return mlab(m); });
    return { months: months, labels: labels, brands: brands, year: D.meta.year };
  }

  /* 多品牌折线：series = [{name,color,vals,ls(optional)}]，纵轴单位万辆 */
  function svgBrandLines(S, cfg){
    var W = 680, H = 372, L = 52, R = 96;
    var top = 38, bot = 316;
    var n = S.labels.length;
    if(!n) return '';

    var series = cfg.series;
    var vals = [];
    series.forEach(function(se){ se.vals.forEach(function(v){ if(v != null) vals.push(v); }); });
    var hi = Math.max.apply(null, vals);
    var step = axisStep(hi, 6);
    var YMAX = Math.ceil(hi / step) * step;

    var x0 = L + 6, x1 = W - R + 4;
    var dx = n > 1 ? (x1 - x0) / (n - 1) : 0;
    function px(k){ return n > 1 ? x0 + dx * k : (x0 + x1) / 2; }
    function py(v){ return bot - (v / YMAX) * (bot - top); }

    var s = '', i;
    for(i = 0; i * step <= YMAX + 1e-9; i++){
      var t = i * step, y = py(t);
      s += '<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="'+(i===0?MC.axis:MC.grid)+'"/>';
      s += '<text x="'+(L-8)+'" y="'+(y+3.4)+'" text-anchor="end" font-size="9" fill="'+MC.tick+'">'
         + (step < 1 ? t.toFixed(1) : Math.round(t)) + '</text>';
    }
    s += '<text x="'+(L-8)+'" y="'+(top-13)+'" text-anchor="end" font-size="8.5" fill="'+MC.tick+'">'+(cfg.unit||'万辆')+'</text>';
    for(i = 0; i < n; i++){
      s += '<text x="'+px(i)+'" y="'+(bot+16)+'" text-anchor="middle" font-size="9" fill="'+MC.ink2+'">'+S.labels[i]+'</text>';
    }

    series.forEach(function(se){
      var pts = [];
      se.vals.forEach(function(v, k){ if(v != null) pts.push(px(k) + ',' + py(v)); });
      if(pts.length){
        s += '<polyline points="'+pts.join(' ')+'" fill="none" stroke="'+se.color+'" stroke-width="1.9"'
           + ' stroke-linejoin="round" stroke-linecap="round"'
           + (se.dash ? ' stroke-dasharray="5 3"' : '') + '/>';
      }
      se.vals.forEach(function(v, k){
        if(v == null) return;
        s += '<circle cx="'+px(k)+'" cy="'+py(v)+'" r="1.9" fill="'+se.color+'">'
           +   '<title>'+se.name+'　'+S.months[k]+'　'+fx(v,2)+' 万辆</title></circle>';
      });
      /* 末端标注：按数值大小错开，避免重叠 */
      var lk = -1;
      se.vals.forEach(function(v, k){ if(v != null) lk = k; });
      if(lk >= 0){
        var lv = se.vals[lk];
        var anchor = 'start';
        var tx = px(lk) + 6;
        s += '<circle cx="'+px(lk)+'" cy="'+py(lv)+'" r="2.8" fill="'+se.color+'"/>';
        s += lbl(tx, py(lv) + 3, se.name + ' ' + fx(lv,1), se.color, 9.2, anchor, 600);
      }
    });

    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+cfg.aria+'">'+s+'</svg>';
  }

  /* 品牌同比横向条形：涨绿跌红，正负以 0 轴为界 */
  function svgBrandYoyBars(S, cfg){
    var items = cfg.items;                 // [{name,color,v}]
    var W = 680, L = 74, R = 46, top = 34, rowH = 21;
    var H = top + items.length * rowH + 22;
    if(!items.length) return '';

    var maxAbs = 10;
    items.forEach(function(it){ if(it.v != null) maxAbs = Math.max(maxAbs, Math.abs(it.v)); });
    var XMAX = Math.ceil(maxAbs / 20) * 20;              // 取整到 20 的倍数
    var x0 = L, x1 = W - R, span = x1 - x0;
    function px(v){ return x0 + span/2 + (v / XMAX) * (span/2); }

    var s = '';
    var ticks = [-XMAX, -XMAX/2, 0, XMAX/2, XMAX];
    ticks.forEach(function(t){
      var x = px(t);
      s += '<line x1="'+x+'" y1="'+(top-6)+'" x2="'+x+'" y2="'+(top+items.length*rowH)+'" stroke="'
         + (t===0?MC.axis:MC.grid)+'"/>';
      s += '<text x="'+x+'" y="'+(top-12)+'" text-anchor="middle" font-size="9" fill="'+MC.tick+'">'
         + (t>0?'+':'')+t+'%</text>';
    });

    items.forEach(function(it, i){
      var y = top + i*rowH;
      var v = it.v;
      s += '<text x="'+(L-10)+'" y="'+(y+rowH*0.66)+'" text-anchor="end" font-size="10.5" fill="'+MC.ink2+'">'
         + it.name+'</text>';
      if(v == null){
        s += '<text x="'+(x0+span/2)+'" y="'+(y+rowH*0.66)+'" text-anchor="middle" font-size="10" fill="'+MC.tick+'">—</text>';
        return;
      }
      var bx = px(v), zx = px(0);
      var col = v >= 0 ? MC.up : MC.down;
      var rx = Math.min(bx, zx), w = Math.abs(bx - zx);
      s += '<rect x="'+rx+'" y="'+(y+3)+'" width="'+Math.max(w,0.8)+'" height="'+(rowH-7)+'" fill="'+col+'" opacity="0.86" rx="1.5"/>';
      var tx = v >= 0 ? bx + 5 : bx - 5;
      s += '<text x="'+tx+'" y="'+(y+rowH*0.66)+'" text-anchor="'+(v>=0?'start':'end')+'" font-size="10" fill="'+col+'">'
         + mPct(v)+'</text>';
    });

    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+cfg.aria+'">'+s+'</svg>';
  }

  /* ================= 品牌周订单（第三方订单调研） ================= */
  var ORD_COLORS = {
    '比亚迪':'#1f2a37', '银河':'#2d6cdf', '零跑':'#14a3a3', '鸿蒙智行':'#a8763e',
    '理想':'#7a5cf0', '小米':'#e8792b', '特斯拉':'#3a414b', '小鹏':'#5b8def',
    '蔚来':'#8b5cf6', '启源':'#b4861b', '方程豹':'#c0563a', '极狐':'#2d9e6b',
    'MG':'#6b7280', '深蓝':'#4b9ad4', '极氪':'#9a6bd6'
  };
  function ordColor(n){ return ORD_COLORS[n] || '#7c8590'; }

  function orderSeries(){
    var D = window.WEEKLY_ORDERS;
    if(!D || !D.weeks || !D.weeks.length) return null;
    var all = D.weeks.slice().sort(function(a,b){ return a.w - b.w; });

    /* 剔除孤立周次：前后 14 天内都没有相邻周（来源缺发布），
       单点无法形成走势，且该类周次原文自身异常（如第 38 周极狐 44,800 辆、环比 +753%）。 */
    function gap(a, b){
      return Math.abs(new Date(b.s + 'T00:00:00') - new Date(a.s + 'T00:00:00')) / 86400000;
    }
    var vis = all.filter(function(w, i){
      var p = all[i-1], n = all[i+1];
      return (p && gap(w, p) <= 14) || (n && gap(n, w) <= 14);
    });
    if(!vis.length) vis = all;

    return {weeks: vis, n: vis.length, total: all.length, meta: D.meta};
  }

  function ordVal(w, name){
    for(var i=0;i<w.items.length;i++){ if(w.items[i].n === name) return w.items[i].v; }
    return null;
  }

  /* 多品牌周订单走势（单位：千辆） */
  function svgOrdLines(S, cfg){
    var W = 680, H = 372, L = 54, R = 108, top = 38, bot = 316;
    var ws = S.weeks, n = ws.length;
    var x0 = L + 8, x1 = W - R + 2;
    var dx = n > 1 ? (x1 - x0) / (n - 1) : 0;
    function px(k){ return n > 1 ? x0 + dx * k : (x0 + x1) / 2; }

    var hi = 1;
    cfg.names.forEach(function(nm){
      ws.forEach(function(w){
        var v = ordVal(w, nm);
        if(v != null) hi = Math.max(hi, v / 1000);
      });
    });
    var step = axisStep(hi, 6);
    var YMAX = Math.ceil(hi / step) * step;
    function py(v){ return bot - (v / YMAX) * (bot - top); }

    var s = '', i;
    for(i = 0; i * step <= YMAX + 1e-9; i++){
      var t = i * step, y = py(t);
      s += '<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="'+(i===0?MC.axis:MC.grid)+'"/>';
      s += '<text x="'+(L-8)+'" y="'+(y+3.4)+'" text-anchor="end" font-size="9" fill="'+MC.tick+'">'
         + (step < 1 ? t.toFixed(1) : Math.round(t)) + '</text>';
    }
    s += '<text x="'+(L-8)+'" y="'+(top-13)+'" text-anchor="end" font-size="8.5" fill="'+MC.tick+'">千辆/周</text>';

    var every = n > 12 ? 2 : 1;
    ws.forEach(function(w, k){
      if(k % every) return;
      s += '<text x="'+px(k)+'" y="'+(bot+16)+'" text-anchor="middle" font-size="8.6" fill="'+MC.ink2+'">W'+w.w+'</text>';
    });

    cfg.names.forEach(function(nm){
      var col = ordColor(nm), pts = [];
      ws.forEach(function(w, k){
        var v = ordVal(w, nm);
        if(v != null) pts.push(px(k) + ',' + py(v/1000));
      });
      if(pts.length > 1){
        s += '<polyline points="'+pts.join(' ')+'" fill="none" stroke="'+col+'" stroke-width="1.8"'
           + ' stroke-linejoin="round" stroke-linecap="round" opacity="0.92"/>';
      }
      ws.forEach(function(w, k){
        var v = ordVal(w, nm);
        if(v == null) return;
        s += '<circle cx="'+px(k)+'" cy="'+py(v/1000)+'" r="1.9" fill="'+col+'">'
           +   '<title>第'+w.w+'周 '+w.s.slice(5)+'~'+w.e.slice(5)+'　'+nm+' '+fx(v,0)+' 辆</title></circle>';
      });
    });

    /* 末端标签：按数值排序后错开，避免重叠 */
    var endv = [];
    cfg.names.forEach(function(nm){
      var lk = -1;
      ws.forEach(function(w,k){ if(ordVal(w,nm) != null) lk = k; });
      if(lk >= 0) endv.push({n:nm, v:ordVal(ws[lk], nm)/1000, k:lk});
    });
    endv.sort(function(a,b){ return b.v - a.v; });
    var lastY = -99;
    endv.forEach(function(e){
      var y = py(e.v), ty = Math.max(y + 3, lastY + 11);
      s += '<text x="'+(px(e.k)+6)+'" y="'+ty+'" font-size="9" fill="'+ordColor(e.n)+'" font-weight="600">'
         + e.n + ' ' + fx(e.v,1) + '</text>';
      lastY = ty;
    });

    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+cfg.aria+'">'+s+'</svg>';
  }

  /* 最新周环比：横向条形，涨绿跌红 */
  function svgOrdMom(S, cfg){
    var items = cfg.items;
    var W = 680, L = 76, R = 56, top = 34, rowH = 19;
    var H = top + items.length * rowH + 24;
    if(!items.length) return '';

    var maxAbs = 5;
    items.forEach(function(it){ if(it.v != null) maxAbs = Math.max(maxAbs, Math.abs(it.v)); });
    var XMAX = Math.ceil(maxAbs / 10) * 10;
    var x0 = L, x1 = W - R, span = x1 - x0;
    function px(v){ return x0 + span/2 + (v / XMAX) * (span/2); }

    var s = '';
    [-XMAX, -XMAX/2, 0, XMAX/2, XMAX].forEach(function(t){
      var x = px(t);
      s += '<line x1="'+x+'" y1="'+(top-6)+'" x2="'+x+'" y2="'+(top+items.length*rowH)+'" stroke="'
         + (t===0?MC.axis:MC.grid)+'"/>';
      s += '<text x="'+x+'" y="'+(top-12)+'" text-anchor="middle" font-size="9" fill="'+MC.tick+'">'
         + (t>0?'+':'')+t+'%</text>';
    });

    items.forEach(function(it, i){
      var y = top + i*rowH;
      s += '<text x="'+(L-10)+'" y="'+(y+rowH*0.68)+'" text-anchor="end" font-size="10.5" fill="'+MC.ink2+'">'
         + it.n + '</text>';
      if(it.v == null){
        s += '<text x="'+(x0+span/2)+'" y="'+(y+rowH*0.68)+'" text-anchor="middle" font-size="10" fill="'+MC.tick+'">—</text>';
        return;
      }
      var bx = px(it.v), zx = px(0);
      var col = it.v >= 0 ? MC.up : MC.down;
      var rx = Math.min(bx, zx), w = Math.abs(bx - zx);
      s += '<rect x="'+rx+'" y="'+(y+3)+'" width="'+Math.max(w,0.8)+'" height="'+(rowH-7)+'" fill="'+col+'" opacity="0.85" rx="1.5"/>';
      s += '<text x="'+(it.v>=0?bx+5:bx-5)+'" y="'+(y+rowH*0.68)+'" text-anchor="'+(it.v>=0?'start':'end')+'" font-size="10" fill="'+col+'">'
         + mPct(it.v) + '</text>';
    });

    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+cfg.aria+'">'+s+'</svg>';
  }

  /* ---------- 各数据集的图表组合 ---------- */

  /* -------- 通用横向条形（总览/出口/车型榜复用），带 title 悬停提示 -------- */
  function svgHBars(cfg){
    var items = cfg.items.filter(function(it){ return it.v != null; });
    if(!items.length) return '<div style="color:#aeb5bf;font-size:12px;padding:14px 0">本期无披露数据</div>';
    var W = 680, L = 86, R = 90, top = 16, rowH = 21;
    var H = top + items.length * rowH + 18;
    var maxV = Math.max.apply(null, items.map(function(it){ return it.v; }));
    var x1 = W - R, span = x1 - L;
    function px(v){ return L + (v / (maxV * 1.06)) * span; }
    var s = '';
    items.forEach(function(it, i){
      var y = top + i * rowH;
      s += '<text x="'+(L-10)+'" y="'+(y+rowH*0.66)+'" text-anchor="end" font-size="10.5" fill="'+MC.ink2+'">'+it.name+'</text>';
      var bx = px(it.v);
      var col = it.color || MC.bar;
      s += '<rect x="'+L+'" y="'+(y+3)+'" width="'+Math.max(bx-L,0.8)+'" height="'+(rowH-7)+'" fill="'+col+'" opacity="0.85" rx="1.5">'
         + '<title>'+it.name+'　'+(cfg.fmt?cfg.fmt(it.v):fx(it.v,2))+(cfg.unit?' '+cfg.unit:'')+'</title></rect>';
      s += '<text x="'+(bx+5)+'" y="'+(y+rowH*0.66)+'" font-size="10" fill="'+MC.ink2+'" font-variant-numeric="tabular-nums">'
         + (cfg.fmt?cfg.fmt(it.v):fx(it.v,2))+'</text>';
    });
    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+cfg.aria+'">'+s+'</svg>';
  }

  /* -------- 月度多线图（出口页复用）：x=月份，series=[{name,color,get}] -------- */
  function svgMacroLines(macro, cfg){
    var W = 680, H = 372, L = 50, R = 118, top = 38, bot = 316;
    var n = macro.length;
    var x0 = L + 10, x1 = W - R;
    var dx = n > 1 ? (x1 - x0) / (n - 1) : 0;
    function px(k){ return n > 1 ? x0 + dx * k : (x0 + x1) / 2; }
    var hi = 1;
    macro.forEach(function(d){
      cfg.series.forEach(function(sr){ var v = sr.get(d); if(v != null) hi = Math.max(hi, v); });
    });
    var step = axisStep(hi, 6), YMAX = Math.ceil(hi / step) * step;
    function py(v){ return bot - (v / YMAX) * (bot - top); }
    var s = '', i;
    for(i = 0; i * step <= YMAX + 1e-9; i++){
      var t = i * step, y = py(t);
      s += '<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="'+(i===0?MC.axis:MC.grid)+'"/>';
      s += '<text x="'+(L-8)+'" y="'+(y+3.4)+'" text-anchor="end" font-size="9" fill="'+MC.tick+'">'
         + (step < 1 ? t.toFixed(1) : Math.round(t)) + '</text>';
    }
    s += '<text x="'+(L-8)+'" y="'+(top-13)+'" text-anchor="end" font-size="8.5" fill="'+MC.tick+'">'+cfg.unit+'</text>';
    macro.forEach(function(d, k){
      s += '<text x="'+px(k)+'" y="'+(bot+16)+'" text-anchor="middle" font-size="8.6" fill="'+MC.ink2+'">'+d.m+'月</text>';
    });
    cfg.series.forEach(function(sr){
      var pts = [];
      macro.forEach(function(d, k){
        var v = sr.get(d);
        if(v != null) pts.push(px(k) + ',' + py(v));
      });
      if(pts.length > 1){
        s += '<polyline points="'+pts.join(' ')+'" fill="none" stroke="'+sr.color+'" stroke-width="1.8"'
           + ' stroke-linejoin="round" stroke-linecap="round" opacity="0.92"/>';
      }
      macro.forEach(function(d, k){
        var v = sr.get(d);
        if(v == null) return;
        s += '<circle cx="'+px(k)+'" cy="'+py(v)+'" r="1.9" fill="'+sr.color+'">'
           + '<title>'+d.m+'月　'+sr.name+' '+fx(v,1)+' '+cfg.unit+'</title></circle>';
      });
    });
    /* 末端标签 */
    var endv = cfg.series.map(function(sr){
      var v = null, lk = -1;
      macro.forEach(function(d,k){ var x = sr.get(d); if(x != null){ v = x; lk = k; } });
      return {n:sr.name, v:v, k:lk, c:sr.color};
    }).filter(function(e){ return e.v != null; }).sort(function(a,b){ return b.v - a.v; });
    var lastY = -99;
    endv.forEach(function(e){
      var y = py(e.v), ty = Math.max(y + 3, lastY + 11);
      s += '<text x="'+(px(e.k)+6)+'" y="'+ty+'" font-size="9" fill="'+e.c+'" font-weight="600">'
         + e.n + ' ' + fx(e.v,1) + '</text>';
      lastY = ty;
    });
    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+cfg.aria+'">'+s+'</svg>';
  }

  /* ---------- 图表（ECharts 动态渲染，ETF 看板同款视觉；悬停显示当前时点详情，右上 CSV 导出） ---------- */
  function ecCard(id, title, sub, note, legend, height){
    return '<div class="card">'
      + '<div class="card-hd"><div class="card-tt"><div class="card-t">' + title + '</div>'
      +   '<div class="card-s">' + sub + '</div></div>'
      +   '<div class="hdr"><button type="button" class="csvbtn" data-ec="' + id + '">导出 CSV</button></div></div>'
      + '<div class="ech" id="ec-' + id + '"' + (height ? ' style="height:' + height + 'px"' : '') + '></div>'
      + (legend ? '<div class="lg">' + legend + '</div>' : '')
      + '<div class="fx">' + note + '</div>'
      + '</div>';
  }

  /* 市场观点块：页面开头的数据解读摘要 */
  function mktView(title, sub, items){
    return '<div class="mktview"><div class="mv-hd">'+title+' <span>'+sub+'</span></div>'
      + '<div class="mv-grid">' + items.map(function(it){
          return '<div class="mv-block"><span class="mv-tag '+(it.cls||'')+'">'+it.tag+'</span><p>'+it.html+'</p></div>';
        }).join('') + '</div></div>';
  }

  /* 折线通用 option（多系列、可选右轴、虚线系列） */
  function ecLines(id, opt){ EC.reg(id, opt.make, opt.csv, opt.fname); }

  /* ================= 核心标的：三大多选对比图 ================= */
  var EQCOLOR = ['#2d6cdf','#d0473f','#12874a','#b4861b','#7a5cf0','#0f9b9b','#c2579a','#5b6470','#3f6f8f','#8a6d3b'];
  /* 三组指标：key / 标签 / 单位 / 取值（从季度行取，支持派生） */
  var EQGROUPS = [
    {id:'abs', title:'绝对值对比', sub:'季度 · 亿元 · 日历年对齐',
     metrics:[
       {k:'rev',   lab:'收入'}, {k:'gp', lab:'毛利（毛利润）'}, {k:'capex', lab:'CAPEX'},
       {k:'op',    lab:'运营利润'}, {k:'np', lab:'净利润'}
     ], def:'rev'},
    {id:'rate', title:'利润率对比', sub:'季度 · % · 日历年对齐',
     metrics:[
       {k:'gm', lab:'毛利率'}, {k:'rd_rate', lab:'研发费用率'}, {k:'nm', lab:'净利率'},
       {k:'tax', lab:'有效税率'}
     ], def:'gm'},
    {id:'growth', title:'同比增速对比', sub:'季度 · % · 日历年对齐',
     metrics:[
       {k:'rev_g', lab:'收入增速'}, {k:'gp_g', lab:'毛利润增速'},
       {k:'rd_g', lab:'研发费用增速'}, {k:'np_g', lab:'净利润增速'}
     ], def:'rev_g'}
  ];
  var EQSTATE = {};   /* id -> {metric, sel:{code:true}} */
  var EQINST = {};    /* id -> echarts instance */

  var ABSKEYS = ['rev','gp','op','np','rd','capex'];
  function eqVal(row, k){
    if(!row) return null;
    if(k === 'rd_rate') return (row.rd!=null && row.rev) ? Math.round(row.rd/row.rev*10000)/100 : null;
    var v = row[k];
    if(v==null || isNaN(v)) return null;
    /* 半年报公司（hy=1）：行内为半年度累计，绝对值折半为「季均」以便与季报公司同轴比较 */
    if(row.hy && ABSKEYS.indexOf(k) >= 0) return v / 2;
    return v;
  }
  /* 从绝对值序列补算增速（源数据缺 gp_g/rd_g 时） */
  function eqGrowthOf(rows, key){
    return rows.map(function(r,i){
      var base = i>=4 ? rows[i-4] : null;
      var cur = r[key], prev = base ? base[key] : null;
      if(cur!=null && prev!=null && prev!==0) return Math.round((cur/prev-1)*10000)/100;
      return null;
    });
  }

  function equitiesCharts(){
    var D = window.EQUITIES_DATA;
    if(!D || !D.quarters) return '';
    var cos = D.companies.filter(function(c){ return D.quarters[c.code]; });
    if(!cos.length) return '';
    var byMcap = {};
    (D.valuation['2026']||[]).forEach(function(r){ byMcap[r.code] = r.mcap || 0; });
    cos.sort(function(a,b){ return (byMcap[b.code]||0)-(byMcap[a.code]||0); });

    /* 初始化状态：默认选市值前 6（小米分部无市值，默认不勾选） */
    var defaultSel = {};
    cos.slice(0,6).forEach(function(c){ defaultSel[c.code] = true; });
    EQSTATE = {}; EQINST = {};
    EQGROUPS.forEach(function(g){
      var sel = {};
      Object.keys(defaultSel).forEach(function(k){ sel[k] = true; });
      EQSTATE[g.id] = {metric:g.def, sel:sel};
    });

    var html = '<div class="eq-wrap">';
    /* 顶部统一公司池说明 + 全选/清空（作用于全部三图） */
    html += '<div class="eq-picker"><div class="eq-hd">'
         +  '<b>公司池（A股/港股整车 + 汽车分部 · 共 '+cos.length+' 家）</b>'
         +  '<span class="eq-hint">勾选后三张图同步显示 · 默认市值前 6</span></div>'
         +  '<div class="eq-acts"><button type="button" class="eq-mini" data-eqall="1">全选</button>'
         +  '<button type="button" class="eq-mini" data-eqall="0">清空</button>'
         +  '<button type="button" class="eq-mini" data-eqall="top">市值前6</button></div>'
         +  '<div class="eq-cos">' + cos.map(function(c,i){
              return '<label class="eq-co'+(defaultSel[c.code]?' on':'')+'" data-code="'+c.code+'"><span class="eq-dot" style="background:'+EQCOLOR[i%EQCOLOR.length]+'"></span>'
                   + c.name+' <span class="eq-mkt-tag">'+mktLabel(c.market)+'</span></label>';
            }).join('') + '</div></div>';

    EQGROUPS.forEach(function(g){
      html += '<div class="eq-card" data-eqg="'+g.id+'">'
        + '<div class="card-hd"><div class="card-tt"><div class="card-t">'+g.title+'</div>'
        + '<div class="card-s">'+g.sub+'</div></div>'
        + '<div class="hdr"><button type="button" class="csvbtn" data-eqcsv="'+g.id+'">导出 CSV</button></div></div>'
        + '<div class="eq-tabs">' + g.metrics.map(function(m){
            return '<button type="button" class="eq-tab'+(m.k===g.def?' on':'')+'" data-eqm="'+m.k+'">'+m.lab+'</button>';
          }).join('') + '</div>'
        + '<div class="eq-chart" id="ec-eq-'+g.id+'"></div>'
        + '<div class="eq-note" id="eqnote-'+g.id+'"></div>'
        + '</div>';
    });
    /* 第四张：年度销量 + ASP（图表 + 文字表格） */
    var S = window.SALES_DATA;
    if(S && S.rows && S.rows.length){
      var yrs = S.meta.years;
      html += '<div class="eq-card eq-sales-card" data-eqg="sales">'
        + '<div class="card-hd"><div class="card-tt"><div class="card-t">年度销量与平均售价 · 10 年历史 + 2 年展望</div>'
        + '<div class="card-s">万辆 · 万元 · 空白=未取得可核验公开值</div></div>'
        + '<div class="hdr"><button type="button" class="csvbtn" data-eqcsv="sales">导出 CSV</button></div></div>'
        + '<div class="eq-chart" id="ec-eq-sales"></div>'
        + '<div class="eq-note" id="eqnote-sales"></div>'
        + '<div class="eq-sales-tbl"><table><thead><tr>'
        + '<th>公司</th><th>对应品牌</th>'
        + yrs.map(function(y){ return '<th>'+y+'</th>'; }).join('')
        + '<th>ASP 2024</th><th>ASP 2025</th><th>口径与来源（悬停）</th></tr></thead><tbody>'
        + S.rows.map(function(r){
            var tip = (r.source||'') + '｜' + (r.note||'');
            return '<tr data-scode="'+r.code+'"><td class="rowh">'+r.co+' <span class="eq-mkt">'+(r.mkt==='HK'?'港股':(r.mkt==='A'?'A股':'分部'))+'</span></td>'
              + '<td class="rowh">'+r.brand+'</td>'
              + r.sales.map(function(v){ return '<td>'+(v==null?'<span class="nil">—</span>':fx(v, v<10?2:1))+'</td>'; }).join('')
              + '<td>'+(r.asp24==null?'<span class="nil">—</span>':fx(r.asp24,2))+'</td>'
              + '<td>'+(r.asp25==null?'<span class="nil">—</span>':fx(r.asp25,2))+'</td>'
              + '<td class="eq-src" title="'+tip.replace(/"/g,'&quot;')+'">'+r.source+'</td></tr>';
          }).join('')
        + '</tbody></table></div></div>';
    }
    html += '</div>';
    return html;
  }

  function eqOption(gid){
    var D = window.EQUITIES_DATA, g = EQGROUPS.filter(function(x){return x.id===gid;})[0];
    var st = EQSTATE[gid], met = g.metrics.filter(function(m){return m.k===st.metric;})[0];
    var cos = D.companies.filter(function(c){ return D.quarters[c.code] && st.sel[c.code]; });
    var sample = D.quarters[cos.length?cos[0].code:''] || [];
    var labels = sample.map(function(r){ return r.q.slice(2); }); /* 21Q1..27Q4 */
    var needGrowth = (gid==='growth');
    var series = cos.map(function(c, ci){
      var rows = D.quarters[c.code];
      var vals;
      if(needGrowth && ['gp_g','rd_g'].indexOf(st.metric)>=0){
        var srcKey = st.metric==='gp_g' ? 'gp' : 'rd';
        vals = eqGrowthOf(rows, srcKey);
      } else {
        vals = rows.map(function(r){ return eqVal(r, st.metric); });
      }
      return {
        name:c.name, type:'line', symbol:'circle', symbolSize:3, connectNulls:true,
        lineStyle:{width:2, color:EQCOLOR[D.companies.indexOf(c)%EQCOLOR.length]},
        itemStyle:{color:EQCOLOR[D.companies.indexOf(c)%EQCOLOR.length]},
        emphasis:{focus:'series'},
        data:vals.map(function(v){ return v==null?null:Math.round(v*100)/100; })
      };
    });
    /* 预测段起点（2027Q1） */
    var fIdx = labels.indexOf('27Q1');
    var markArea = fIdx>0 ? {silent:true, itemStyle:{color:'rgba(180,190,205,.10)'},
      data:[[{xAxis:labels[fIdx]},{xAxis:labels[labels.length-1]}]]} : null;
    if(series.length && markArea) series[0].markArea = markArea;
    var unit = gid==='abs' ? '亿元' : '%';
    return {
      animationDuration:500,
      grid:{left:56,right:20,top:34,bottom:46},
      legend:EC.legend(cos.map(function(c){return c.name;})),
      tooltip:EC.tipAxis(function(ps){
        if(!ps.length) return '';
        var h = '<b>'+ps[0].axisValue+'</b>'
          + (fIdx>=0 && ps[0].dataIndex>=fIdx ? ' <span style="color:#b4861b">（预测）</span>' : '')
          + ' · '+met.lab;
        ps.forEach(function(p){
          if(p.value==null) return;
          h += '<br>'+p.marker+p.seriesName+' <b>'+fx(p.value,2)+'</b>'+unit;
        });
        return h;
      }),
      xAxis:EC.ax({type:'category',data:labels,boundaryGap:false,
        axisLabel:{color:'#9aa3ad',fontSize:9,
          interval:function(i){ return i%2===0 || i===labels.length-1; },rotate:0}}),
      yAxis:EC.ax({type:'value',name:unit,nameTextStyle:{color:'#9aa3ad',fontSize:9}}),
      series:series
    };
  }

  function salesRows(){
    var S = window.SALES_DATA;
    if(!S || !S.rows) return [];
    var sel = (EQSTATE.abs && EQSTATE.abs.sel) || {};
    var seen = {}, out = [];
    S.rows.forEach(function(r){
      var codes = [r.code].concat(r.aliases || []);
      var on = codes.some(function(c){ return sel[c]; });
      if(!on || seen[r.brand]) return;
      seen[r.brand] = 1; out.push(r);
    });
    return out;
  }

  function salesOption(){
    var S = window.SALES_DATA;
    if(!S || !S.rows) return {};
    var years = S.meta.years, rows = salesRows();
    var D = window.EQUITIES_DATA;
    var series = rows.map(function(r){
      var ci = D ? D.companies.map(function(c){return c.code;}).indexOf(r.code) : 0;
      var color = EQCOLOR[(ci<0?0:ci)%EQCOLOR.length];
      return {
        name:r.brand, type:'line', symbol:'circle', symbolSize:4, connectNulls:false,
        lineStyle:{width:2, color:color}, itemStyle:{color:color}, emphasis:{focus:'series'},
        data:r.sales.map(function(v){ return v==null?null:Math.round(v*100)/100; })
      };
    });
    var fIdx = years.indexOf('2026E');
    var markArea = fIdx>0 ? {silent:true, itemStyle:{color:'rgba(180,190,205,.10)'},
      data:[[{xAxis:years[fIdx]},{xAxis:years[years.length-1]}]]} : null;
    if(series.length && markArea) series[0].markArea = markArea;
    return {
      animationDuration:500,
      grid:{left:56,right:20,top:34,bottom:46},
      legend:EC.legend(rows.map(function(r){return r.brand;})),
      tooltip:EC.tipAxis(function(ps){
        if(!ps.length) return '';
        var h='<b>'+ps[0].axisValue+'</b>'+(String(ps[0].axisValue).indexOf('E')>=0?' <span style="color:#b4861b">（目标/预测）</span>':'');
        ps.forEach(function(p){ if(p.value!=null) h+='<br>'+p.marker+p.seriesName+' <b>'+fx(p.value,1)+'</b> 万辆'; });
        return h;
      }),
      xAxis:EC.ax({type:'category',data:years,boundaryGap:false,
        axisLabel:{color:'#9aa3ad',fontSize:9,interval:0,rotate:0}}),
      yAxis:EC.ax({type:'value',name:'万辆',nameTextStyle:{color:'#9aa3ad',fontSize:9}}),
      series:series
    };
  }

  function salesCsv(){
    var S = window.SALES_DATA;
    var head = [['公司','品牌'].concat(S.meta.years,['ASP2024(万元)','ASP2025(万元)','来源'])];
    return head.concat(S.rows.map(function(r){
      return [r.co,r.brand].concat(r.sales.map(function(v){return v==null?'':v;}),
        [r.asp24==null?'':r.asp24, r.asp25==null?'':r.asp25, r.source||'']);
    }));
  }

  function eqCsv(gid){
    var D = window.EQUITIES_DATA, g = EQGROUPS.filter(function(x){return x.id===gid;})[0];
    var st = EQSTATE[gid];
    var met = g.metrics.filter(function(m){return m.k===st.metric;})[0];
    var cos = D.companies.filter(function(c){ return D.quarters[c.code] && st.sel[c.code]; });
    var sample = D.quarters[cos.length?cos[0].code:''] || [];
    var rows = [[met.lab+'（'+ (gid==='abs'?'亿元':'%') +'）'].concat(cos.map(function(c){return c.name;}))];
    sample.forEach(function(r,i){
      var line = [r.q];
      cos.forEach(function(c){
        var rows2 = D.quarters[c.code], v;
        if(gid==='growth' && ['gp_g','rd_g'].indexOf(st.metric)>=0){
          v = eqGrowthOf(rows2, st.metric==='gp_g'?'gp':'rd')[i];
        } else v = eqVal(rows2[i], st.metric);
        line.push(v==null?'':Math.round(v*100)/100);
      });
      rows.push(line);
    });
    return rows;
  }

  function initEquityCharts(){
    var D = window.EQUITIES_DATA;
    if(!D || !EQSTATE.abs) return;   /* 未渲染 equities 页 */
    /* 初始化三张图 */
    EQGROUPS.forEach(function(g){
      var el = document.getElementById('ec-eq-'+g.id);
      if(!el) return;
      try{
        var c = (echarts.getInstanceByDom(el) || echarts.init(el, null, {renderer:'canvas'}));
        c.setOption(eqOption(g.id));
        EQINST[g.id] = c;
        if(window.EC) EC.track(c);
        var note = document.getElementById('eqnote-'+g.id);
        if(note) note.innerHTML = eqNote(g.id);
      }catch(e){ console.error('eq chart '+g.id, e); }
    });
    /* 销量图 */
    var se = document.getElementById('ec-eq-sales');
    if(se && window.SALES_DATA){
      try{
        var sc = (echarts.getInstanceByDom(se) || echarts.init(se, null, {renderer:'canvas'}));
        sc.setOption(salesOption());
        EQINST.sales = sc;
        if(window.EC) EC.track(sc);
        var sn = document.getElementById('eqnote-sales');
        if(sn) sn.innerHTML = eqNote('sales');
      }catch(e){ console.error('eq chart sales', e); }
    }
    /* CSV */
    document.querySelectorAll('[data-eqcsv]').forEach(function(btn){
      btn.onclick = function(){
        var gid = btn.getAttribute('data-eqcsv');
        if(gid==='sales') EC.downloadCSV('equities-sales-asp.csv', salesCsv());
        else EC.downloadCSV('equities-'+gid+'-'+EQSTATE[gid].metric+'.csv', eqCsv(gid));
      };
    });
    /* 指标 tab */
    document.querySelectorAll('[data-eqm]').forEach(function(btn){
      btn.onclick = function(){
        var card = btn.closest('.eq-card'), gid = card.getAttribute('data-eqg');
        card.querySelectorAll('[data-eqm]').forEach(function(b){ b.classList.toggle('on', b===btn); });
        EQSTATE[gid].metric = btn.getAttribute('data-eqm');
        redraw(gid);
      };
    });
    /* 公司勾选（作用于全部三图） */
    document.querySelectorAll('.eq-co').forEach(function(label){
      label.onclick = function(){
        var code = label.getAttribute('data-code'), on = !label.classList.contains('on');
        label.classList.toggle('on', on);
        EQGROUPS.forEach(function(g){ EQSTATE[g.id].sel[code] = on; });
        EQGROUPS.forEach(function(g){ redraw(g.id); });
        redraw('sales');
      };
    });
    /* 全选/清空/前6 */
    document.querySelectorAll('[data-eqall]').forEach(function(btn){
      btn.onclick = function(){
        var mode = btn.getAttribute('data-eqall');
        var byMcap = {};
        (D.valuation['2026']||[]).forEach(function(r){ byMcap[r.code]=r.mcap||0; });
        var cos = D.companies.filter(function(c){ return D.quarters[c.code]; });
        var top = cos.slice().sort(function(a,b){return (byMcap[b.code]||0)-(byMcap[a.code]||0);}).slice(0,6);
        var set = {};
        if(mode==='1') cos.forEach(function(c){set[c.code]=true;});
        else if(mode==='top') top.forEach(function(c){set[c.code]=true;});
        document.querySelectorAll('.eq-co').forEach(function(label){
          var on = !!set[label.getAttribute('data-code')];
          label.classList.toggle('on', on);
        });
        EQGROUPS.forEach(function(g){ EQSTATE[g.id].sel = set; redraw(g.id); });
        redraw('sales');
      };
    });
  }

  window.initEquityCharts = initEquityCharts;

  function redraw(gid){
    var c = EQINST[gid];
    /* 销量图不是 EQGROUPS 成员，eqOption('sales') 会抛错被静默吞掉，需单独走 salesOption */
    if(c){ try{ c.setOption(gid==='sales' ? salesOption() : eqOption(gid), {notMerge:true}); }catch(e){} }
    var note = document.getElementById('eqnote-'+gid);
    if(note) note.innerHTML = eqNote(gid);
  }

  function eqNote(gid){
    if(gid==='sales'){
      var nS = salesRows().length;
      return '当前显示 <b>'+nS+'</b> 家已勾选公司（A/H 按品牌去重）· 历史 2016–2025 为公司披露销量，'
        + '灰色区 2026E–2027E 为公开销量目标/预测（如已披露）。'
        + '表格列出全部上市公司，空白=未取得可核验公开值；ASP 优先采用财报汽车业务收入÷销量口径，悬停「口径与来源」列查看细节。';
    }
    var st = EQSTATE[gid];
    var n = Object.keys(st.sel).filter(function(k){return st.sel[k];}).length;
    var g = EQGROUPS.filter(function(x){return x.id===gid;})[0];
    var met = g.metrics.filter(function(m){return m.k===st.metric;})[0];
    return '当前 <b>'+met.lab+'</b> · 已选 <b>'+n+'</b> 家 · 横轴对齐日历年 Q1–Q4，灰底区为 2027 预测期。'
      + (gid==='abs' ? '单季值由累计数差分还原（Q1=1–3 月，Q4=10–12 月）；华晨中国仅披露半年报，图上为半年度数值折半的「季均」口径，只落在 Q2/Q4。'
         : gid==='rate' ? '研发费用率＝单季研发费用÷单季营收；有效税率＝所得税÷利润总额。'
         : '同比增速＝本期单季 ÷ 上年同期单季 − 1，预测期为一致预期摊分后的推算值。');
  }

  /* ================= 分品牌月度（乘联会厂商批售）================= */
  var BRSTATE = {brand:null}, BRINST = {};
  var BRCOLOR = ['#b9c3cd','#7d95ad','#2b5f8a','#c8322b'];

  function bmHead(title, sub, key){
    return '<div class="card-hd"><div class="card-tt"><div class="card-t">' + title + '</div>'
      + '<div class="card-s">' + sub + '</div></div>'
      + '<div class="hdr"><button type="button" class="csvbtn" data-bmcsv="' + key + '">导出 CSV</button></div></div>';
  }

  function bmOptionVol(){
    var D = window.CPCA_BRAND_DATA, b = BRSTATE.brand;
    var months = D.meta.months, arr = D.series[b] || [];
    var xs = months.map(function(m){ return mlab(m); });
    return {
      animationDuration: 600, animationEasing: 'cubicOut',
      grid: {left: 12, right: 58, top: 40, bottom: 26, containLabel: true},
      legend: EC.legend(['当月销量（万辆）', '同比（右轴）']),
      tooltip: EC.tipAxis(function(ps){
        var i = ps[0].dataIndex, r = arr[i] || {};
        return '<b>' + b + '</b>　' + months[i]
          + '<br>当月销量 ' + fx((r.v||0)/10000, 2) + ' 万辆'
          + (r.mom != null ? '<br>环比 ' + mPct(r.mom) : '')
          + (r.yoy != null ? '<br>同比 <span style="color:' + (r.yoy>=0?MC.up:MC.down) + '">' + mPct(r.yoy) + '</span>' : '')
          + (r.rank != null ? '<br>厂商排名 第 ' + r.rank + ' 位' : '');
      }),
      xAxis: EC.ax({type:'category', data: xs, axisLabel:{color:'#6b7580', fontSize:10, interval:1}}),
      yAxis: [
        EC.ax({type:'value', name:'万辆', nameTextStyle:{color:'#9aa3ad', fontSize:10, padding:[0,0,2,0]},
               axisLabel:{color:'#6b7580', fontSize:10, formatter:function(v){ return fx(v,0); }}}),
        EC.ax({type:'value', splitLine:{show:false},
               axisLabel:{color:'#8b95a0', fontSize:10, formatter:'{value}%'}})
      ],
      series: [
        {name:'当月销量（万辆）', type:'bar', barMaxWidth:16, yAxisIndex:0,
         itemStyle:{color:'#2b5f8a', borderRadius:[3,3,0,0], opacity:.92},
         data: arr.map(function(r){ return r.v == null ? null : fxNum(r.v/10000, 2); })},
        {name:'同比（右轴）', type:'line', yAxisIndex:1, symbol:'circle', symbolSize:4,
         connectNulls:true, lineStyle:{width:1.6, color:'#a9812f'}, itemStyle:{color:'#a9812f'},
         data: arr.map(function(r){ return r.yoy == null ? null : fxNum(r.yoy, 1); }),
         markLine:{silent:true, symbol:'none', label:{show:false},
           lineStyle:{color:'#c4ccd6', type:'dashed', width:1}, data:[{yAxis:0}]}}
      ]
    };
  }

  function bmOptionYtd(){
    var D = window.CPCA_BRAND_DATA, b = BRSTATE.brand;
    var months = D.meta.months, arr = D.series[b] || [];
    var years = [];
    months.forEach(function(m){ var y = +m.slice(0,4); if(years.indexOf(y) < 0) years.push(y); });
    var xs = []; for(var i = 1; i <= 12; i++) xs.push(i + '月');
    var series = years.map(function(y, yi){
      var cum = 0, data = [];
      for(var m = 1; m <= 12; m++){
        var idx = months.indexOf(y + '-' + ('0' + m).slice(-2));
        var r = idx < 0 ? null : arr[idx];
        if(!r || r.v == null){ data.push(null); continue; }
        cum += r.v; data.push(fxNum(cum/10000, 2));
      }
      var c = BRCOLOR[Math.min(yi + Math.max(0, 4 - years.length), BRCOLOR.length-1)] || '#2b5f8a';
      var last = yi === years.length - 1;
      return {name: y + ' 年累计', type:'line', data: data, symbol:'circle', symbolSize: last ? 4 : 3,
        connectNulls:false, lineStyle:{width: last ? 2 : 1.5, color:c}, itemStyle:{color:c},
        areaStyle: last ? {color:'rgba(200,50,43,.07)'} : null};
    });
    return {
      animationDuration: 600, animationEasing: 'cubicOut',
      grid: {left: 12, right: 20, top: 40, bottom: 26, containLabel: true},
      legend: EC.legend(series.map(function(s){ return s.name; })),
      tooltip: EC.tipAxis(function(ps){
        var m = ps[0].axisValue;
        return '<b>' + b + '</b>　' + m + '<br>' + ps.map(function(p){
          return p.marker + p.seriesName + ' ' + (p.value == null ? '—' : fx(p.value, 2) + ' 万辆');
        }).join('<br>');
      }),
      xAxis: EC.ax({type:'category', data: xs, boundaryGap:false}),
      yAxis: EC.ax({type:'value', name:'万辆', nameTextStyle:{color:'#9aa3ad', fontSize:10},
        axisLabel:{color:'#6b7580', fontSize:10, formatter:function(v){ return fx(v,0); }}}),
      series: series
    };
  }

  function bmOptionRank(){
    var D = window.CPCA_BRAND_DATA, b = BRSTATE.brand;
    var months = D.meta.months, arr = D.series[b] || [], tot = D.meta.total || [];
    var xs = months.map(function(m){ return mlab(m); });
    return {
      animationDuration: 600, animationEasing: 'cubicOut',
      grid: {left: 12, right: 52, top: 40, bottom: 26, containLabel: true},
      legend: EC.legend(['当月份额（左轴）', '厂商排名（右轴 · 越靠上越前）']),
      tooltip: EC.tipAxis(function(ps){
        var i = ps[0].dataIndex, r = arr[i] || {};
        return '<b>' + b + '</b>　' + months[i]
          + '<br>当月份额 ' + (r.v != null && tot[i] ? fx(r.v/tot[i]*100, 2) + '%' : '—')
          + (r.rank != null ? '<br>厂商排名 第 ' + r.rank + ' 位' : '')
          + '<br>当月销量 ' + fx((r.v||0)/10000, 2) + ' 万辆';
      }),
      xAxis: EC.ax({type:'category', data: xs, axisLabel:{color:'#6b7580', fontSize:10, interval:1}}),
      yAxis: [
        EC.ax({type:'value', name:'份额 %', nameTextStyle:{color:'#9aa3ad', fontSize:10},
               axisLabel:{color:'#6b7580', fontSize:10, formatter:'{value}%'}}),
        EC.ax({type:'value', inverse:true, min:1, splitLine:{show:false},
               axisLabel:{color:'#8b95a0', fontSize:10}})
      ],
      series: [
        {name:'当月份额（左轴）', type:'line', symbol:'circle', symbolSize:3, connectNulls:true,
         lineStyle:{width:1.8, color:'#2b5f8a'}, itemStyle:{color:'#2b5f8a'},
         areaStyle:{color:'rgba(43,95,138,.07)'},
         data: arr.map(function(r, i){
           return (r.v != null && tot[i]) ? fxNum(r.v/tot[i]*100, 2) : null;
         })},
        {name:'厂商排名（右轴 · 越靠上越前）', type:'line', yAxisIndex:1, symbol:'circle', symbolSize:3,
         connectNulls:true, lineStyle:{width:1.4, color:'#a9812f', type:'dashed'}, itemStyle:{color:'#a9812f'},
         data: arr.map(function(r){ return r.rank == null ? null : r.rank; })}
      ]
    };
  }

  function bmCsvVol(){
    var D = window.CPCA_BRAND_DATA, b = BRSTATE.brand, arr = D.series[b] || [];
    var rows = [['品牌','月份','当月销量(辆)','环比%','同比%','年内累计(辆)','排名','当月份额%']];
    D.meta.months.forEach(function(m, i){
      var r = arr[i] || {}, t = (D.meta.total||[])[i];
      rows.push([b, m, r.v==null?'':r.v, r.mom==null?'':r.mom, r.yoy==null?'':r.yoy,
                 r.ytd==null?'':r.ytd, r.rank==null?'':r.rank,
                 (r.v!=null && t) ? (Math.round(r.v/t*1000)/10) : '']);
    });
    return rows;
  }

  function bmCsvYtd(){
    var D = window.CPCA_BRAND_DATA, b = BRSTATE.brand, arr = D.series[b] || [];
    var rows = [['品牌','月份','当年累计(辆)']];
    var cum = {}, out = [];
    D.meta.months.forEach(function(m, i){
      var y = m.slice(0,4), r = arr[i];
      if(!r || r.v == null) return;
      cum[y] = (cum[y]||0) + r.v;
      out.push([b, m, cum[y]]);
    });
    return rows.concat(out);
  }

  /* ================= 国内库存估算（图表） ================= */
  function invHead(title, sub, key){
    return '<div class="card-hd"><div class="card-tt"><div class="card-t">' + title + '</div>'
      + '<div class="card-s">' + sub + '</div></div>'
      + '<div class="hdr"><button type="button" class="csvbtn" data-bmcsv="' + key + '">导出 CSV</button></div></div>';
  }
  /* 全国渠道库存图（CADA 官方口径）已在 CHARTS['overview'] 中通过 EC.reg 注册 */
  /* 全国渠道库存与库存月份 —— 以 CADA 官方库存系数为主口径（总览页） */
  function ovOptionInvNational(){
    var IV = window.INVENTORY_DATA;
    if(!IV || !IV.national) return {};
    var N = IV.national, xs = N.months.map(mlab);
    var meta = IV.meta || {}, warn = meta.warnLine || 1.5;
    return {
      animationDuration: 600, animationEasing: 'cubicOut',
      grid: {left: 12, right: 62, top: 40, bottom: 26, containLabel: true},
      legend: EC.legend(['库存月份(CADA官方)', '渠道库存量(右轴)']),
      tooltip: EC.tipAxis(function(ps){
        var i = ps[0].dataIndex;
        return '<b>全国乘用车 · 渠道库存</b>　' + N.months[i]
          + '<br>库存月份(CADA) <b>' + (N.invMon[i]!=null? fx(N.invMon[i],2)+' 个月':'—') + '</b>'
          + '<br>渠道库存量(估) ' + (N.invQty[i]!=null? fx(N.invQty[i],0)+' 万辆':'—')
          + '<br>当月批零差 ' + (N.channelDelta[i]!=null? (N.channelDelta[i]>=0?'+':'')+fx(N.channelDelta[i],1)+' 万辆':'—')
          + '<br>厂家库存增量 ' + (N.factoryDelta[i]!=null? (N.factoryDelta[i]>=0?'+':'')+fx(N.factoryDelta[i],1)+' 万辆':'—')
          + '<br><span style="color:#9aa3ad">CADA 合理区间 0.8–1.2 月 · 警戒线 1.5 月</span>';
      }),
      xAxis: EC.ax({type:'category', data:xs, axisLabel:{color:'#6b7580', fontSize:10, interval:1}}),
      yAxis: [
        EC.ax({type:'value', name:'库存月份(月)', min:0, max:2.2,
               nameTextStyle:{color:'#9aa3ad', fontSize:10},
               axisLabel:{color:'#6b7580', fontSize:10}}),
        EC.ax({type:'value', name:'库存量(万辆)', nameTextStyle:{color:'#9aa3ad', fontSize:10},
               splitLine:{show:false}, axisLabel:{color:'#8b95a0', fontSize:10}})
      ],
      series: [
        {name:'库存月份(CADA官方)', type:'bar', barMaxWidth:15, yAxisIndex:0,
         data:N.invMon.map(function(v){ return v==null?null:{value:fxNum(v,2),
           itemStyle:{color: v>=warn?MC.down:(v<0.8?'#9aa3ad':'#2b5f8a'), borderRadius:[3,3,0,0]}}; }),
         markLine:{silent:true, symbol:'none',
           label:{show:true, position:'insideEndTop', fontSize:10, color:'#b4554d', formatter:'警戒 1.5'},
           lineStyle:{color:'#c96a62', type:'dashed', width:1.2}, data:[{yAxis:warn}]}},
        {name:'渠道库存量(右轴)', type:'line', yAxisIndex:1, symbol:'circle', symbolSize:3, connectNulls:true,
         lineStyle:{width:1.8, color:'#a9812f'}, itemStyle:{color:'#a9812f'},
         data:N.invQty.map(function(v){ return v==null?null:fxNum(v,1); })}
      ]
    };
  }
  /* 总览页库存 KPI（含 CADA 官方口径说明） */
  function ovInvKpi(){
    var IV = window.INVENTORY_DATA;
    if(!IV || !IV.national) return '';
    var N = IV.national, li = N.invMon.length - 1;
    var im = N.invMon[li], q = N.invQty[li];
    var st = im!=null ? (im>=1.5?'警戒':(im<0.8?'偏低':'合理')) : '—';
    return '<div class="ov-kpis">'
      + '<div><span>全国库存月份(CADA)</span><b>' + (im!=null?fx(im,2):'—') + '</b><i>个月 · ' + st + ' · ' + IV.meta.asof + '</i></div>'
      + '<div><span>渠道库存量(估)</span><b>' + (q!=null?fx(q,0):'—') + '</b><i>万辆 · 系数×近3月均零售</i></div>'
      + '<div><span>警戒线 / 合理区间</span><b>1.5</b><i>月 · 合理 0.8–1.2（CADA）</i></div>'
      + '</div>';
  }
  function ovCsvInvNational(){
    var N = window.INVENTORY_DATA.national;
    var rows = [['月份','库存月份CADA(月)','渠道库存量(万辆)','在榜批发(万辆)','乘联会出口(万辆)','终端零售(万辆)','批零差(万辆)','厂家库存增量(万辆)']];
    N.months.forEach(function(m,i){
      rows.push([m, N.invMon[i]!=null?N.invMon[i]:'', N.invQty[i]!=null?N.invQty[i]:'',
        N.whole[i]!=null?N.whole[i]:'', N.exp[i]!=null?N.exp[i]:'', N.retail[i]!=null?N.retail[i]:'',
        N.channelDelta[i]!=null?N.channelDelta[i]:'', N.factoryDelta[i]!=null?N.factoryDelta[i]:'']);
    });
    return rows;
  }
  /* 选中品牌：渠道库存增量估算(柱) + 库存月份(线) */
  function bmOptionInvBrand(){
    var IV = window.INVENTORY_DATA, b = BRSTATE.brand;
    if(!IV || !IV.brandSeries || !IV.brandSeries[b]) return {};
    var S = IV.brandSeries[b], ms = IV.meta.months, xs = ms.map(mlab);
    return {
      animationDuration: 600, animationEasing: 'cubicOut',
      grid: {left: 12, right: 50, top: 40, bottom: 26, containLabel: true},
      legend: EC.legend(['渠道库存增量(估)', '库存月份(估)']),
      tooltip: EC.tipAxis(function(ps){
        var i = ps[0].dataIndex;
        return '<b>' + b + '</b>　' + ms[i]
          + '<br>估算国内批发 ' + (S.dw[i]!=null? fx(S.dw[i],2)+' 万辆':'—')
          + '<br>库存增量(估) ' + (S.inc[i]!=null? (S.inc[i]>=0?'+':'')+fx(S.inc[i],2)+' 万辆':'—')
          + '<br>近12月水位变化 ' + (S.cum[i]!=null? (S.cum[i]>=0?'+':'')+fx(S.cum[i],2)+' 万辆':'—')
          + '<br>库存月份(估) ' + (S.invMon[i]!=null? fx(S.invMon[i],2)+' 个月':'—');
      }),
      xAxis: EC.ax({type:'category', data:xs, axisLabel:{color:'#6b7580', fontSize:10, interval:1}}),
      yAxis: [
        EC.ax({type:'value', name:'万辆', nameTextStyle:{color:'#9aa3ad', fontSize:10},
               axisLabel:{color:'#6b7580', fontSize:10, formatter:function(v){return fx(v,1);}}}),
        EC.ax({type:'value', name:'月', nameTextStyle:{color:'#9aa3ad', fontSize:10},
               splitLine:{show:false}, axisLabel:{color:'#8b95a0', fontSize:10, formatter:'{value}'}})
      ],
      series: [
        {name:'渠道库存增量(估)', type:'bar', barMaxWidth:14, yAxisIndex:0,
         data:S.inc.map(function(v){ return v==null?null:{value:fxNum(v,2), itemStyle:{color:v>=0?MC.down:MC.up}}; })},
        {name:'库存月份(估)', type:'line', yAxisIndex:1, symbol:'circle', symbolSize:3, connectNulls:true,
         lineStyle:{width:1.8, color:'#2b5f8a'}, itemStyle:{color:'#2b5f8a'},
         data:S.invMon.map(function(v){ return v==null?null:fxNum(v,2); }),
         markLine:{silent:true, symbol:'none', label:{show:false},
           lineStyle:{color:'#c96a62', type:'dashed', width:1.2}, data:[{yAxis:1.5}]}}
      ]
    };
  }
  /* 最新月各品牌库存月份横向对比 */
  function bmOptionInvRank(){
    var IV = window.INVENTORY_DATA;
    if(!IV || !IV.brandSeries) return {};
    var bs = IV.brands, li = IV.meta.months.length - 1;
    var rows = bs.map(function(b){
      var S = IV.brandSeries[b];
      return {b:b, im:S.invMon[li], er:S.expRatio, cum:S.cum[li]};
    }).filter(function(r){ return r.im != null; }).sort(function(a,b){ return a.im - b.im; });
    return {
      animationDuration: 600, animationEasing: 'cubicOut',
      grid: {left: 12, right: 46, top: 16, bottom: 20, containLabel: true},
      tooltip: EC.tipItem(function(p){
        var r = rows[p.dataIndex];
        return '<b>' + r.b + '</b><br>库存月份(估) ' + fx(r.im,2) + ' 个月'
          + '<br>近12月水位变化 ' + (r.cum!=null? (r.cum>=0?'+':'')+fx(r.cum,2)+' 万辆':'—')
          + '<br>出口占比 ' + (r.er!=null? fx(r.er*100,0)+'%':'默认假设');
      }),
      xAxis: EC.ax({type:'value', name:'月', nameTextStyle:{color:'#9aa3ad', fontSize:10}}),
      yAxis: EC.ax({type:'category', data:rows.map(function(r){return r.b;}),
        axisLabel:{color:'#6b7580', fontSize:10}, splitLine:{show:false}}),
      series: [{type:'bar', barMaxWidth:12,
        data:rows.map(function(r){ return {value:fxNum(r.im,2), itemStyle:{color:r.im>=1.5?MC.down:(r.im<0.8?'#9aa3ad':'#2b5f8a'), borderRadius:[0,3,3,0]}}; }),
        markLine:{silent:true, symbol:'none', label:{show:false},
          lineStyle:{color:'#c96a62', type:'dashed', width:1.2}, data:[{xAxis:1.5}]}}]
    };
  }
  function bmCsvInvNational(){
    var N = window.INVENTORY_DATA.national;
    var rows = [['月份','在榜批发(万辆)','乘联会出口(万辆)','终端零售(万辆)','渠道库存增量(万辆)','近12月累计(万辆)','厂家库存增量(万辆)','库存月份(估)']];
    N.months.forEach(function(m,i){
      rows.push([m, N.whole[i]!=null?N.whole[i]:'', N.exp[i]!=null?N.exp[i]:'', N.retail[i]!=null?N.retail[i]:'',
        N.channelDelta[i]!=null?N.channelDelta[i]:'', N.channelCum[i]!=null?N.channelCum[i]:'',
        N.factoryDelta[i]!=null?N.factoryDelta[i]:'', N.invMon[i]!=null?N.invMon[i]:'']);
    });
    return rows;
  }
  function bmCsvInvBrand(){
    var IV = window.INVENTORY_DATA, b = BRSTATE.brand, S = IV.brandSeries[b];
    var rows = [['品牌','月份','估算国内批发(万辆)','库存增量估算(万辆)','近12月水位变化(万辆)','库存月份(估)']];
    IV.meta.months.forEach(function(m,i){
      rows.push([b, m, S.dw[i]!=null?S.dw[i]:'', S.inc[i]!=null?S.inc[i]:'',
        S.cum[i]!=null?S.cum[i]:'', S.invMon[i]!=null?S.invMon[i]:'']);
    });
    return rows;
  }

  function bmCharts(){
    var D = window.CPCA_BRAND_DATA;
    if(!D || !D.brands || !D.brands.length) return '';
    BRSTATE.brand = D.brands[0];
    var chips = D.brands.map(function(b, i){
      return '<label class="eq-co' + (i===0?' on':'') + '" data-bm="' + b + '">' + b + '</label>';
    }).join('');
    return '<div class="eq-wrap">'
      + '<div class="eq-picker"><div class="eq-hd"><b>选择品牌（点击切换 · 共 ' + D.brands.length + ' 个）</b>'
      +   '<span class="eq-hint">乘联会厂商批售口径 · 含出口 · 单位：辆</span></div>'
      +   '<div class="eq-cos">' + chips + '</div></div>'
      + '<div class="eq-card" data-bmg="vol">' + bmHead('月度销量与同比', '当月销量（万辆）+ 同比（右轴）', 'vol')
      +   '<div class="eq-chart" id="ec-bm-vol"></div>'
      +   '<div class="eq-note">柱为当月厂商批售销量，折线为单月同比（右轴）；悬停看环比、同比与厂商排名。</div></div>'
      + '<div class="eq-card" data-bmg="ytd">' + bmHead('年度累计走势（YTD）', '各年 1–12 月累计销量 · 万辆', 'ytd')
      +   '<div class="eq-chart" id="ec-bm-ytd"></div>'
      +   '<div class="eq-note">同一年内逐月累加，可直接比较年内节奏与全年落点；当年曲线在最新披露月结束。</div></div>'
      + '<div class="eq-card" data-bmg="rank">' + bmHead('当月份额与厂商排名', '份额（左轴）+ 排名（右轴，逆序）', 'rank')
      +   '<div class="eq-chart" id="ec-bm-rank"></div>'
      +   '<div class="eq-note">份额 = 当月销量 ÷ 当月全部在榜厂商合计；排名为乘联会厂商榜名次，右轴越靠上名次越前。</div></div>'
      + invChartsHtml()
      + '</div>';
  }

  /* 分品牌库存估算图表区块（全国库存图已迁至总览页；此页仅保留品牌级估算） */
  function invChartsHtml(){
    var IV = window.INVENTORY_DATA;
    if(!IV || !IV.brandSeries) return '';
    var N = IV.national, li = N ? N.invMon.length - 1 : 0;
    var natIm = N && N.invMon[li] != null ? fx(N.invMon[li],2) : '—';
    return '<div class="inv-sec-hd"><b>分品牌库存估算</b><span>以 CADA 官方全国库存系数为锚点 · 方向性估算 · 全国库存图见「总览」页</span></div>'
      + '<div class="eq-note" style="margin:0 0 10px">全国渠道库存月份采用 CADA 官方经销商库存系数（最新 <b>' + natIm + '</b> 个月，警戒线 1.5），已移至<b>总览页</b>展示。下方可选品牌库存为方向性估算：以官方全国系数为锚点，叠加各品牌相对全国的批零节奏偏离。分品牌无官方零售明细，出口占比为新能源口径会低估燃油出口大厂，仅供品牌间相对参考。</div>'
      + '<div class="eq-card" data-bmg="invbrand">' + invHead('选中品牌库存水位（估算）', 'CADA 全国系数 + 品牌批零节奏偏离 · 单位：万辆 / 月', 'invbrand')
      +   '<div class="eq-chart" id="ec-bm-invbrand"></div>'
      +   '<div class="eq-note">分品牌无零售明细：用新能源出口占比调整批售得"估算国内批发"，再按份额分摊全国批零差并逐月累计，得到相对全国的批零节奏偏离，叠加到 CADA 官方全国库存系数上。选择上方品牌标签切换；柱红=相对累库、绿=相对去库。为方向性估算，非真实经销商库存。</div></div>'
      + '<div class="eq-card" data-bmg="invrank">' + invHead('各品牌库存月份横向对比（' + IV.meta.asof + '）', '估算库存月份 · 低→高排列 · 颜色标注高低', 'invrank')
      +   '<div class="eq-chart" id="ec-bm-invrank" style="height:560px"></div>'
      +   '<div class="eq-note">各品牌最新月估算库存月份，红=≥1.5（警戒）、灰=&lt;0.8（低）、蓝=中间区间，虚线为 CADA 警戒线 1.5；均值锚定官方全国系数。仅作品牌间相对比较，不代表真实经销商库存。表格见下方「国内库存估算」标签页。</div></div>';
  }

  function initBrandCharts(){
    var D = window.CPCA_BRAND_DATA;
    if(!D || !BRSTATE.brand || !window.echarts) return;
    var specs = [['vol', bmOptionVol], ['ytd', bmOptionYtd], ['rank', bmOptionRank],
      ['invbrand', bmOptionInvBrand], ['invrank', bmOptionInvRank]];
    BRINST = {};
    specs.forEach(function(sp){
      var el = document.getElementById('ec-bm-' + sp[0]);
      if(!el) return;
      try{
        var c = (echarts.getInstanceByDom(el) || echarts.init(el, null, {renderer:'canvas'}));
        c.setOption(sp[1]());
        BRINST[sp[0]] = c;
        if(window.EC) EC.track(c);
      }catch(e){ console.error('bm chart ' + sp[0], e); }
    });
    document.querySelectorAll('[data-bm]').forEach(function(el){
      el.onclick = function(){
        BRSTATE.brand = el.getAttribute('data-bm');
        document.querySelectorAll('[data-bm]').forEach(function(x){ x.classList.toggle('on', x === el); });
        specs.forEach(function(sp){
          var c = BRINST[sp[0]];
          if(c){ try{ c.setOption(sp[1](), {notMerge:true}); }catch(e){} }
        });
      };
    });
    document.querySelectorAll('[data-bmcsv]').forEach(function(btn){
      btn.onclick = function(){
        var k = btn.getAttribute('data-bmcsv');
        if(k === 'ytd') EC.downloadCSV('cpca-brand-' + BRSTATE.brand + '-ytd.csv', bmCsvYtd());
        else if(k === 'invbrand') EC.downloadCSV('inventory-' + BRSTATE.brand + '.csv', bmCsvInvBrand());
        else if(k === 'invrank') EC.downloadCSV('inventory-brand-rank.csv', bmCsvInvBrand());
        else EC.downloadCSV('cpca-brand-' + BRSTATE.brand + '-monthly.csv', bmCsvVol());
      };
    });
  }

  window.initBrandCharts = initBrandCharts;

  /* ================= 出海分析 ================= */
  var OVSTATE = {brand:'全览'}, OVINST = {}, OVGEO = false, OVPOINTS = [];

  function ovHead(title, sub, key){
    return '<div class="card-hd"><div class="card-tt"><div class="card-t">' + title + '</div>'
      + '<div class="card-s">' + sub + '</div></div>'
      + '<div class="hdr"><button type="button" class="csvbtn" data-ovcsv="' + key + '">导出 CSV</button></div></div>';
  }

  /* ===== 中国品牌海外销量 TOP20 国家（销量 + 市占率 · 年度 + YTD） ===== */
  function ovCountryColor(sh){
    return sh >= 30 ? '#1b4f72' : sh >= 15 ? '#2f6f9c' : sh >= 8 ? '#7aa7c7' : '#bcc9d6';
  }

  function ovCountryHtml(){
    var C = window.OVERSEAS_COUNTRY_DATA;
    if(!C || !C.countries) return '';
    var rows = C.countries, S = C.summary;
    var top = rows.slice().sort(function(a,b){ return b.series[3].sales - a.series[3].sales; })[0];
    var best = rows.slice().sort(function(a,b){ return b.shareChg - a.shareChg; })[0];
    return '<div class="inv-sec-hd" style="margin-top:26px"><b>中国品牌海外销量 TOP20 国家</b>'
      + '<span>中国品牌当地销量 + 市占率 · 2023 / 2024 / 2025 全年 + ' + C.meta.period + ' 累计</span></div>'
      + '<div class="ov-kpis">'
      +   '<div><span>TOP20 合计销量</span><b>' + fx(S.salesYtd,1) + '</b><i>万辆 · ' + C.meta.period + '</i></div>'
      +   '<div><span>加权市占率</span><b>' + fx(S.shareYtd,1) + '%</b><i>20国合计销量 ÷ 20国市场总量</i></div>'
      +   '<div><span>销量第一</span><b>' + top.country + '</b><i>' + fx(top.series[3].sales,1) + ' 万辆 · 份额 ' + fx(top.series[3].share,1) + '%</i></div>'
      +   '<div><span>份额提升最快</span><b>' + best.country + '</b><i>+' + fx(best.shareChg,1) + ' 个百分点（2023→2026）</i></div>'
      + '</div>'
      + '<div class="card">' + ovHead('各国销量与市占率', C.meta.period + ' · 销量（柱，万辆）+ 市占率（右侧标签）', 'ovcountry')
      +   '<div class="eq-chart" id="ec-ov-country" style="height:560px"></div>'
      +   '<div class="fx">销量为中国品牌在当地市场的终端销量/注册量，非中国出口量；市占率＝中国品牌销量 ÷ 当地市场总销量。颜色按市占率分档：≥30% 最深、15-30%、8-15%、&lt;8% 最浅。</div></div>'
      + '<div class="card">' + ovHead('市占率提升幅度（2023 → ' + C.meta.period + '）', '百分点变化 · 绿=份额提升、红=份额下降', 'ovcountryshare')
      +   '<div class="eq-chart" id="ec-ov-country-share" style="height:520px"></div>'
      +   '<div class="fx">对比 2023 年全年与 ' + C.meta.period + ' 的中国品牌市占率。俄罗斯、以色列等已处高位的市场变化有限；英国、意大利、西班牙、德国、法国等西欧市场提升最快。</div></div>'
      + '<div class="card">' + ovHead('TOP20 国家 · 逐年销量与市占率', '单位：万辆 / % · 2026 为 1-10 月累计', 'ovcountrytable')
      +   '<div id="ov-country-table"></div>'
      +   '<div class="fx">A 级＝当地协会或权威监测直接披露（Marklines/德银、SMMT、FCAI、AMDA、FTI 等）；B 级＝按公开份额与出口数据推算的估算值，误差较大。2026 为 1-10 月累计，与全年不可直接比较。</div></div>'
      + '<details class="ov-src"><summary>TOP20 销量 · 口径与方法（' + C.meta.sources.length + ' 项）</summary>'
      +   '<div class="ov-src-row"><b>口径：</b>' + C.meta.note + '</div>'
      +   '<div class="ov-src-row"><b>分级：</b>' + C.meta.method + '</div>'
      +   C.meta.sources.map(function(s,i){ return '<div class="ov-src-row"><b>S'+(i+1)+'</b> '+s+'</div>'; }).join('')
      + '</details>';
  }

  function ovCountryOption(){
    var C = window.OVERSEAS_COUNTRY_DATA; if(!C) return {};
    var rows = C.countries.slice().sort(function(a,b){ return a.series[3].sales - b.series[3].sales; });
    var names = rows.map(function(r){ return r.country; });
    var data = rows.map(function(r){
      return { value: r.series[3].sales,
        itemStyle: { color: ovCountryColor(r.series[3].share), borderRadius: [0,3,3,0] } };
    });
    return {
      animationDuration: 600, animationEasing: 'cubicOut',
      grid: { left: 12, right: 96, top: 22, bottom: 20, containLabel: true },
      tooltip: EC.tipAxis(function(ps){
        var r = rows[ps[0].dataIndex], s = r.series, Y = C.meta.years;
        return '<b>' + r.country + '</b>　' + r.region + ' · ' + r.grade + ' 级'
          + '<br>' + Y[0] + '　' + fx(s[0].sales,1) + ' 万辆　份额 ' + fx(s[0].share,1) + '%'
          + '<br>' + Y[1] + '　' + fx(s[1].sales,1) + ' 万辆　份额 ' + fx(s[1].share,1) + '%'
          + '<br>' + Y[2] + '　' + fx(s[2].sales,1) + ' 万辆　份额 ' + fx(s[2].share,1) + '%'
          + '<br><b>' + C.meta.period + '</b>　' + fx(s[3].sales,1) + ' 万辆　份额 ' + fx(s[3].share,1) + '%';
      }),
      xAxis: EC.ax({ type:'value', name:'万辆', nameTextStyle:{ color:'#9aa3ad', fontSize:10 },
        axisLabel:{ color:'#6b7580', fontSize:10 } }),
      yAxis: EC.ax({ type:'category', data:names, splitLine:{ show:false },
        axisLabel:{ color:'#3d4750', fontSize:11 } }),
      series: [{ type:'bar', barMaxWidth:16, data:data,
        label:{ show:true, position:'right', color:'#5d6570', fontSize:10.5,
          formatter: function(p){ var r = rows[p.dataIndex]; return fx(p.value,1) + '　' + fx(r.series[3].share,1) + '%'; } } }]
    };
  }

  function ovCountryShareOption(){
    var C = window.OVERSEAS_COUNTRY_DATA; if(!C) return {};
    var rows = C.countries.slice().sort(function(a,b){ return a.shareChg - b.shareChg; });
    var names = rows.map(function(r){ return r.country; });
    return {
      animationDuration: 600, animationEasing: 'cubicOut',
      grid: { left: 12, right: 76, top: 22, bottom: 20, containLabel: true },
      tooltip: EC.tipAxis(function(ps){
        var r = rows[ps[0].dataIndex];
        return '<b>' + r.country + '</b>'
          + '<br>2023 份额 ' + fx(r.series[0].share,1) + '%　→　' + C.meta.period + ' ' + fx(r.series[3].share,1) + '%'
          + '<br>变化 ' + (r.shareChg>=0?'+':'') + fx(r.shareChg,1) + ' 个百分点';
      }),
      xAxis: EC.ax({ type:'value', name:'百分点', nameTextStyle:{ color:'#9aa3ad', fontSize:10 },
        axisLabel:{ color:'#6b7580', fontSize:10 } }),
      yAxis: EC.ax({ type:'category', data:names, splitLine:{ show:false },
        axisLabel:{ color:'#3d4750', fontSize:11 } }),
      series: [{ type:'bar', barMaxWidth:16,
        data: rows.map(function(r){
          return { value: r.shareChg, itemStyle:{ color: r.shareChg>=0 ? MC.up : MC.down, borderRadius: r.shareChg>=0?[0,3,3,0]:[3,0,0,3] } };
        }),
        label:{ show:true, position:'right', color:'#5d6570', fontSize:10.5,
          formatter: function(p){ return (p.value>=0?'+':'') + fx(p.value,1); } } }]
    };
  }

  function ovCountryTable(){
    var C = window.OVERSEAS_COUNTRY_DATA, el = document.getElementById('ov-country-table');
    if(!C || !el) return;
    var rows = C.countries.slice().sort(function(a,b){ return b.series[3].sales - a.series[3].sales; });
    var Y = C.meta.years;
    var html = '<div class="tbl-wrap" style="max-height:none"><table><thead><tr>'
      + '<th class="rowh" rowspan="2">国家</th>'
      + Y.map(function(y,i){ return '<th colspan="2" style="text-align:center">' + (i===3?'2026 YTD':y+' 年') + (i===3?'<span class="u">1-10月</span>':'') + '</th>'; }).join('')
      + '<th rowspan="2">份额变化<span class="u">百分点</span></th><th rowspan="2">等级</th></tr><tr>'
      + Y.map(function(){ return '<th>销量<span class="u">万辆</span></th><th>份额<span class="u">%</span></th>'; }).join('')
      + '</tr></thead><tbody>';
    rows.forEach(function(r){
      html += '<tr><td class="rowh">' + r.country + '</td>';
      r.series.forEach(function(s){
        html += '<td>' + fx(s.sales,1) + '</td>'
          + '<td style="font-weight:600;color:' + ovCountryColor(s.share) + '">' + fx(s.share,1) + '</td>';
      });
      html += '<td style="font-weight:600;color:' + (r.shareChg>=0?MC.up:MC.down) + '">'
        + (r.shareChg>=0?'+':'') + fx(r.shareChg,1) + '</td>'
        + '<td style="color:' + (r.grade==='A'?'#12874a':'#a8711a') + ';font-weight:650">' + r.grade + '</td></tr>';
    });
    html += '</tbody></table></div>';
    el.innerHTML = html;
  }

  function ovCountryCsv(){
    var C = window.OVERSEAS_COUNTRY_DATA;
    var head = ['国家','区域','等级'];
    C.meta.years.forEach(function(y){ head.push(y + '销量(万辆)'); head.push(y + '市占率(%)'); });
    head.push('份额变化(百分点)');
    var rows = [head];
    C.countries.forEach(function(r){
      var row = [r.country, r.region, r.grade];
      r.series.forEach(function(s){ row.push(s.sales); row.push(s.share); });
      row.push(r.shareChg);
      rows.push(row);
    });
    return rows;
  }

  /* ===== 海外渠道库存估算（sell-in/sell-out 差额法） ===== */
  function ovInvHtml(){
    var X = window.OVERSEAS_INVENTORY_DATA;
    if(!X || !X.countries) return '';
    var cs = X.countries;
    var A = cs.filter(function(r){return r.grade==='A';});
    var stocked = cs.filter(function(r){return r.estStock!=null;});
    var hi = stocked.slice().sort(function(a,b){return b.estStock-a.estStock;})[0];
    var cumStock = cs.reduce(function(s,r){return s+r.netFlow;},0);
    var note = '估算方法：渠道库存净变化 ＝（出口 − 转口 − 在途）+ 当地工厂供给 − 终端注册销量。'
      + '出口为报关/装船口径含在途；转口枢纽（比利时/阿联酋等）出口目的国≠最终消费国；'
      + '当地工厂供给仅计已披露量产。库存水位＝期初1.2月＋净流折算（折减系数0.6），C 级枢纽/数据稀疏市场不适用、留空。'
      + '来源：' + (X.meta.sources ? X.meta.sources[0] : '中国汽车报/乘联分会') + ' 等。';
    return '<div class="inv-sec-hd" style="margin-top:22px"><b>海外主要国家渠道库存估算</b>'
      + '<span>sell-in/sell-out 差额法 · 含在途滞后与转口调整 · ' + X.meta.period + ' · 方向性估算</span></div>'
      + '<div class="ov-kpis">'
      +   '<div><span>覆盖市场</span><b>' + cs.length + '</b><i>国 · A级 '+A.length+' / B级 '+cs.filter(function(r){return r.grade==="B";}).length+' / C级 '+cs.filter(function(r){return r.grade==="C";}).length+'</i></div>'
      +   '<div><span>最高库存水位(估)</span><b>' + (hi?fx(hi.estStock,2):'—') + '</b><i>个月 · ' + (hi?hi.country:'—')+' · 警戒1.5</i></div>'
      +   '<div><span>样本净流向</span><b class="' + (cumStock>=0?'down':'up') + '">' + (cumStock>=0?'+':'') + fx(cumStock,0) + '</b><i>万辆 · 十国合计半年净变化</i></div>'
      +   '</div>'
      + '<div class="card">' + ovHead('各国渠道库存净变化与水位', '净流量（柱，万辆）+ 估算水位（点，月，右轴）', 'ovinv')
      +   '<div class="eq-chart" id="ec-ov-inv"></div>'
      +   '<div class="fx">' + note + '</div></div>'
      + '<div class="card">' + ovHead('海外库存估算明细', '出口 / 转口 / 在途 / 终端 / 净流 / 置信度', 'ovinvtable')
      +   '<div id="ov-inv-table"></div>'
      +   '<div class="fx">A 级＝出口与终端注册均可靠；B 级＝终端为行业估算；C 级＝转口枢纽或数据稀疏，仅给方向不给水位。净流为正=当期累库、为负=去库。数值为半年度估算，看相对高低与趋势，勿作精确绝对量。</div></div>'
      + '<details class="ov-src"><summary>海外库存 · 方法与来源（' + X.meta.sources.length + ' 项）</summary>'
      +   '<div class="ov-src-row"><b>核心方程：</b>' + X.meta.method.core + '</div>'
      +   '<div class="ov-src-row"><b>在途：</b>' + X.meta.method.inTransit + '</div>'
      +   '<div class="ov-src-row"><b>转口：</b>' + X.meta.method.reexport + '</div>'
      +   '<div class="ov-src-row"><b>水位：</b>' + X.meta.method.invMon + '</div>'
      +   '<div class="ov-src-row"><b>边界：</b>' + X.meta.note + '</div>'
      +   X.meta.sources.map(function(s,i){ return '<div class="ov-src-row"><b>S'+(i+1)+'</b> '+s+'</div>'; }).join('')
      + '</details>';
  }

  function ovCharts(){
    var D = window.OVERSEAS_DATA;
    if(!D || !D.factories) return '';
    OVSTATE.brand = '全览';
    var brands = ['全览'].concat(D.meta.brands);
    var chips = brands.map(function(b, i){
      return '<label class="eq-co' + (i===0?' on':'') + '" data-ov="' + b + '">' + b + '</label>';
    }).join('');
    return '<div class="eq-wrap">'
      + '<div class="eq-picker"><div class="eq-hd"><b>选择集团（点击切换地图 · 工厂表 · 出口图）</b>'
      +   '<span class="eq-hint">全览=全部 10 家 · 圆点大小=规划年产能</span></div>'
      +   '<div class="eq-cos">' + chips + '</div></div>'
      + '<div class="ov-kpis" id="ov-kpis"></div>'
      + '<div class="card ov-map">' + ovHead('海外工厂分布地图', '点击圆点或表格行联动高亮 · 可缩放拖拽', 'factories')
      +   '<div id="ov-map" class="ech" style="height:430px;min-height:380px"></div>'
      +   '<div class="fx">圆点按集团配色，大小对应公开披露的规划年产能；无产能披露的工厂使用最小圆点。点击圆点查看工厂详情，滚轮缩放、拖拽平移、双击复位。</div></div>'
      + '<div class="card">' + ovHead('海外工厂明细', '状态 / 规划产能 / 已披露实际产量 / 来源', 'factories2')
      +   '<div id="ov-table"></div>'
      +   '<div class="fx">「实际产量/交付」仅在有明确统计时点的公开披露时填写；留空代表未取得可核验公开值，不代表产量为 0。来源编号见页末。</div></div>'
      + '<div class="card">' + ovHead('月度新能源乘用车出口', '乘联分会 CPCA · 2024-01 起 · 万辆', 'nev')
      +   '<div class="eq-chart" id="ec-ov-month"></div>'
      +   '<div class="fx">柱为当月新能源乘用车厂商出口（含纯电/插混/增程），折线为同比；空白月表示当月未进入官方披露名单。</div></div>'
      + '<div class="card">' + ovHead('集团出口对比', '近 12 个月 · 新能源乘用车 · 万辆', 'peers')
      +   '<div class="eq-chart" id="ec-ov-peers"></div>'
      +   '<div class="fx">本集团与最近披露月份出口量最高的 3 家集团对比；口径同上，不含商用车。</div></div>'
      + '<div class="card">' + ovHead('年度整车出口', '中汽协 / 公司披露 · 万辆 · 含商用车', 'annual')
      +   '<div id="ov-annual"></div>'
      +   '<div class="fx">年度整车出口含商用车，与上方月度新能源乘用车出口口径不同，不可直接比较；中国重汽为重卡出口口径；2026 为年内累计（奇瑞/上汽/比亚迪截至 8 月，重汽截至 9 月）。</div></div>'
      + ovCountryHtml()
      + ovInvHtml()
      + '<details class="ov-src"><summary>数据来源与口径（' + Object.keys(D.meta.sources).length + ' 项）</summary>'
      +   Object.keys(D.meta.sources).map(function(k){
            var s = D.meta.sources[k], u = (s.match(/https?:\/\/[^\s]+/) || [''])[0];
            return '<div class="ov-src-row"><b>' + k + '</b> ' + s.replace(/\s*https?:\/\/\S+/, '') 
                 + (u ? ' <a href="' + u + '" target="_blank" rel="noopener">原文 ↗</a>' : '') + '</div>';
          }).join('')
      + '</details>'
      + (function(){
          var it = (window.CATALOG && window.CATALOG.groups[0].items || []).filter(function(x){return x.id==='overseas';})[0];
          if(!it) return '';
          return '<details class="ov-src"><summary>口径与数据边界</summary>'
            + '<div class="ov-src-row"><b>口径：</b>' + it.note + '</div>'
            + '<div class="ov-src-row"><b>边界：</b>' + it.limit + '</div>'
            + '<div class="ov-src-row"><b>更新：</b>本页数据为人工多源整理，最近构建于 ' + D.meta.generated + '；工厂与出口数据按公开披露更新，非自动逐月抓取。</div>'
            + '</details>';
        })()
      + '</div>';
  }

  function ovSelected(){
    var D = window.OVERSEAS_DATA, b = OVSTATE.brand;
    return D.factories.map(function(f, i){ f._i = i; return f; })
      .filter(function(f){ return b === '全览' || f.brand === b; });
  }

  function ovKpi(){
    var fs = ovSelected(), cap = 0, cs = {}, out = 0;
    fs.forEach(function(f){ cap += (f.cap||0); cs[f.country]=1; if(f.output) out++; });
    var el = document.getElementById('ov-kpis');
    if(!el) return;
    el.innerHTML = '<div><span>工厂 / 组装点</span><b>' + fs.length + '</b></div>'
      + '<div><span>覆盖国家</span><b>' + Object.keys(cs).length + '</b></div>'
      + '<div><span>已披露规划年产能</span><b>' + fx(cap,1) + ' <i>万辆</i></b></div>'
      + '<div><span>有实际产量披露</span><b>' + out + ' <i>个</i></b></div>';
  }

  function ovTable(){
    var fs = ovSelected(), el = document.getElementById('ov-table');
    if(!el) return;
    var src = window.OVERSEAS_DATA.meta.sources;
    var rows = fs.map(function(f, i){
      var st = f.status || '—';
      var color = st==='投产'?'#1f8a5f':(st==='规划'?'#9aa3ad':(st==='KD'?'#2b5f8a':'#a9812f'));
      var keys = (f.src||'').split('|').filter(Boolean);
      var srcHtml = keys.map(function(k){
        var t = src[k] || k, u = (t.match(/https?:\/\/[^\s]+/)||[''])[0];
        return '<a href="' + u + '" target="_blank" rel="noopener" title="' + t.replace(/"/g,'') + '">' + k + '</a>';
      }).join(' ');
      return '<tr data-fidx="' + i + '"><td class="rowh">' + f.name + '</td>'
        + '<td class="l">' + f.brand + '</td>'
        + '<td class="l">' + f.country + ' · ' + f.city + '</td>'
        + '<td><span style="color:' + color + ';font-weight:600">' + st + '</span></td>'
        + '<td>' + (f.year||'—') + '</td>'
        + '<td>' + (f.cap==null?'<span class="nil">—</span>':fx(f.cap, f.cap<10?2:1)) + '</td>'
        + '<td class="l ov-out">' + (f.output || '<span class="nil">未披露</span>') + '</td>'
        + '<td class="l">' + (f.models||'—') + '</td>'
        + '<td class="l ov-src-cell">' + srcHtml + '</td></tr>';
    }).join('');
    el.innerHTML = '<div class="tbl-wrap"><table class="ov-table"><thead><tr>'
      + '<th class="rowh">工厂 / 基地</th><th class="rowh">集团</th><th class="rowh">国家 · 城市</th>'
      + '<th>状态</th><th>投产年</th><th>规划产能<i class="u">万辆/年</i></th>'
      + '<th class="rowh">实际产量 / 交付（披露）</th><th class="rowh">主要车型</th><th class="rowh">来源</th>'
      + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
    el.querySelectorAll('[data-fidx]').forEach(function(tr){
      tr.onclick = function(){
        var i = +tr.getAttribute('data-fidx'), c = OVINST.map;
        if(!c) return;
        c.dispatchAction({type:'hideTip'});
        c.dispatchAction({type:'downplay', seriesIndex:0});
        c.dispatchAction({type:'highlight', seriesIndex:0, dataIndex:i});
        c.dispatchAction({type:'showTip', seriesIndex:0, dataIndex:i});
      };
    });
  }

  function ovMapData(){
    var D = window.OVERSEAS_DATA;
    var fs = ovSelected(), seen = {};
    OVPOINTS = fs;
    return fs.map(function(f, i){
      var k = f.lat.toFixed(2)+','+f.lng.toFixed(2);
      seen[k] = (seen[k]||0)+1;
      var n = seen[k]-1;
      return {
        name: f.name,
        value: [f.lng + (n ? (n%3-1)*0.9 : 0), f.lat + (n ? (Math.floor(n/3)%3-1)*0.8 : 0), f.cap||0],
        symbolSize: f.status==='规划' ? 7 : Math.min(22, 8 + Math.sqrt(f.cap||0)*2.2),
        itemStyle: {color: (D.meta.brands.indexOf(f.brand)>=0)
          ? ['#2b5f8a','#c8322b','#a9812f','#1f8a5f','#5b4a8a','#b8541f','#3f6f8f','#7a5cf0','#8a6d3b','#8a939e'][D.meta.brands.indexOf(f.brand)]
          : '#8a939e', opacity: f.status==='规划'?0.55:0.92, borderColor:'#fff', borderWidth:1},
        f: f
      };
    });
  }

  function ovMapOption(){
    var data = ovMapData();
    return {
      animationDuration: 600,
      tooltip: {
        trigger:'item',
        backgroundColor:'rgba(255,255,255,.98)', borderColor:'#e3e6ea', borderWidth:1,
        padding:[10,12], textStyle:{color:'#101418',fontSize:11.5},
        extraCssText:'box-shadow:0 8px 24px rgba(16,20,24,.10);border-radius:10px;max-width:320px;',
        formatter: function(p){
          if(!p.data || !p.data.f) return p.name||'';
          var f = p.data.f;
          return '<b>' + f.name + '</b><br>' + f.brand + ' · ' + f.country + ' ' + f.city
            + '<br>状态 ' + (f.status||'—') + (f.year ? ' · ' + f.year + ' 年' : '')
            + '<br>规划年产能 ' + (f.cap==null?'未披露':fx(f.cap,2)+' 万辆')
            + (f.output ? '<br>实际产量：' + f.output : '');
        }
      },
      geo: {
        map:'world', roam:true, zoom:1.15,
        itemStyle:{areaColor:'#f2f5f8', borderColor:'#dfe5ec', borderWidth:0.6},
        emphasis:{itemStyle:{areaColor:'#e9eef4'}, label:{show:false}},
        select:{disabled:true}
      },
      series: [{
        type:'scatter', coordinateSystem:'geo', data:data, zlevel:1,
        emphasis:{scale:1.5, itemStyle:{borderColor:'#101418', borderWidth:1.5}}
      }]
    };
  }

  function ovMonthOption(){
    var D = window.OVERSEAS_DATA, b = OVSTATE.brand;
    var ms = D.export.months;
    var series = D.export.series;
    var names = b==='全览' ? D.meta.brands : [b];
    var vals = ms.map(function(m,i){
      return names.reduce(function(a,n){ a += (series[n][i]||0); return a; },0) || null;
    });
    var yoy = vals.map(function(v,i){
      var p = vals[i-12];
      return (v!=null && p) ? Math.round((v/p-1)*1000)/10 : null;
    });
    return {
      animationDuration:600, animationEasing:'cubicOut',
      grid:{left:12,right:56,top:40,bottom:52,containLabel:true},
      legend:EC.legend(['当月出口（万辆）','同比（右轴）']),
      tooltip:EC.tipAxis(function(ps){
        var i=ps[0].dataIndex;
        return '<b>'+ms[i]+'</b>　'+(b==='全览'?'全部集团':b)
          +'<br>新能源出口 '+(vals[i]==null?'未入榜':fx(vals[i]/10000,2)+' 万辆')
          +(yoy[i]!=null?'<br>同比 '+mPct(yoy[i]):'');
      }),
      xAxis:EC.ax({type:'category',data:ms.map(function(x){return x.slice(2);}),
        axisLabel:{color:'#6b7580',fontSize:9.5,interval:2,rotate:0}}),
      yAxis:[EC.ax({type:'value',name:'万辆',nameTextStyle:{color:'#9aa3ad',fontSize:10},
        axisLabel:{color:'#6b7580',fontSize:10,formatter:function(v){return fx(v,0);}}}),
        EC.ax({type:'value',splitLine:{show:false},
        axisLabel:{color:'#8b95a0',fontSize:10,formatter:'{value}%'}})],
      series:[
        {name:'当月出口（万辆）',type:'bar',barMaxWidth:16,
         itemStyle:{color:'#2b5f8a',borderRadius:[3,3,0,0],opacity:.9},
         data:vals.map(function(v){return v==null?null:fxNum(v/10000,2);})},
        {name:'同比（右轴）',type:'line',yAxisIndex:1,symbol:'circle',symbolSize:3,connectNulls:true,
         lineStyle:{width:1.6,color:'#a9812f'},itemStyle:{color:'#a9812f'},
         data:yoy, markLine:{silent:true,symbol:'none',label:{show:false},
           lineStyle:{color:'#c4ccd6',type:'dashed',width:1},data:[{yAxis:0}]}}
      ]
    };
  }

  function ovPeersOption(){
    var D = window.OVERSEAS_DATA, b = OVSTATE.brand, S = D.export.series;
    var ms = D.export.months.slice(-12);
    var off = D.export.months.length - 12;
    var lastVals = D.meta.brands.map(function(n){
      var a=S[n]; for(var i=a.length-1;i>=0;i--) if(a[i]!=null) return {n:n,v:a[i]};
      return {n:n,v:0};
    });
    lastVals.sort(function(a,c){return c.v-a.v;});
    var peers = b==='全览' ? lastVals.slice(0,4).map(function(x){return x.n;}) : [b].concat(lastVals.filter(function(x){return x.n!==b;}).slice(0,3).map(function(x){return x.n;}));
    var cols=['#2b5f8a','#c8322b','#a9812f','#1f8a5f'];
    var series = peers.map(function(n,i){
      var col = n===b ? '#c8322b' : cols[i%cols.length];
      return {name:n,type:'line',symbol:'circle',symbolSize:3.5,connectNulls:true,
        lineStyle:{width:n===b?2.4:1.6,color:col},itemStyle:{color:col},
        data:S[n].slice(off).map(function(v){return v==null?null:fxNum(v/10000,2);})};
    });
    return {
      animationDuration:600,
      grid:{left:12,right:20,top:40,bottom:30,containLabel:true},
      legend:EC.legend(peers),
      tooltip:EC.tipAxis(function(ps){
        return '<b>'+ps[0].axisValue+'</b>'+ps.map(function(p){
          return '<br>'+p.marker+p.seriesName+' '+(p.value==null?'—':fx(p.value,2)+' 万辆');
        }).join('');
      }),
      xAxis:EC.ax({type:'category',data:ms.map(function(x){return x.slice(2);}),boundaryGap:false}),
      yAxis:EC.ax({type:'value',name:'万辆',nameTextStyle:{color:'#9aa3ad',fontSize:10},
        axisLabel:{color:'#6b7580',fontSize:10}}),
      series:series
    };
  }

  function ovAnnual(){
    var D = window.OVERSEAS_DATA, el = document.getElementById('ov-annual');
    if(!el) return;
    var A = D.export.annual, sel = OVSTATE.brand;
    var rows = D.meta.brands.map(function(b){
      return '<tr' + (b===sel?' class="weekend"':'') + '><td class="rowh">' + b + '</td>'
        + ['2024','2025','2026YTD'].map(function(y){
            var v = A[y][b];
            return '<td>' + (v==null?'<span class="nil">—</span>':fx(v,1)) + '</td>';
          }).join('') + '</tr>';
    }).join('');
    el.innerHTML = '<div class="tbl-wrap"><table><thead><tr><th class="rowh">集团</th>'
      + '<th>2024 全年</th><th>2025 全年</th><th>2026 年内累计（至 8 月）</th></tr></thead><tbody>'
      + rows + '</tbody></table></div>';
  }

  function ovCsv(kind){
    var D = window.OVERSEAS_DATA;
    if(kind==='ovinv' || kind==='ovinvtable'){ return ovInvCsv(); }
    if(kind==='ovcountry' || kind==='ovcountryshare' || kind==='ovcountrytable'){ return ovCountryCsv(); }
    if(kind==='factories' || kind==='factories2'){
      var rows=[['集团','工厂','国家','城市','状态','投产年','规划产能(万辆/年)','实际产量/交付(披露)','主要车型','来源']];
      ovSelected().forEach(function(f){
        rows.push([f.brand,f.name,f.country,f.city,f.status||'',f.year||'',f.cap==null?'':f.cap,f.output||'',f.models||'',f.src||'']);
      });
      return rows;
    }
    if(kind==='annual'){
      var A=D.export.annual;
      var rows2=[['集团','2024','2025','2026YTD']];
      D.meta.brands.forEach(function(b){
        rows2.push([b,A['2024'][b]||'',A['2025'][b]||'',A['2026YTD'][b]||'']);
      });
      return rows2;
    }
    var rows3=[['月份'].concat(D.meta.brands)];
    D.export.months.forEach(function(m,i){
      rows3.push([m].concat(D.meta.brands.map(function(b){
        var v=D.export.series[b][i]; return v==null?'':v;
      })));
    });
    return rows3;
  }

  /* 海外库存估算：净流柱 + 水位点（右轴） */
  function ovInvOption(){
    var X = window.OVERSEAS_INVENTORY_DATA;
    if(!X) return {};
    var cs = X.countries.slice().sort(function(a,b){ return b.netFlow - a.netFlow; });
    var names = cs.map(function(r){ return r.country; });
    return {
      animationDuration: 600, animationEasing: 'cubicOut',
      grid: {left: 12, right: 52, top: 40, bottom: 30, containLabel: true},
      legend: EC.legend(['渠道库存净流(左轴)', '估算库存水位(右轴·月)']),
      tooltip: EC.tipAxis(function(ps){
        var i = ps[0].dataIndex, r = cs[i];
        return '<b>' + r.country + '</b>　<span style="color:#9aa3ad">' + r.grade + ' 级 · ' + r.status + '</span>'
          + '<br>2026H1 出口 ' + fx(r.exp26h1,1) + ' 万辆（同比 ' + (r.exp25h1? ((r.exp26h1/r.exp25h1-1)*100).toFixed(0):'—') + '%）'
          + '<br>终端销量(估) ' + fx(r.retail26h1,1) + ' 万辆'
          + '<br>转口 ' + fx(r.reexport,1) + ' · 在途 ' + fx(r.transit,1) + ' · 本地产 ' + fx(r.localProd,1) + ' 万辆'
          + '<br>净流 <b style="color:' + (r.netFlow>=0?MC.down:MC.up) + '">' + (r.netFlow>=0?'+':'') + fx(r.netFlow,1) + '</b> 万辆'
          + '<br>估算水位 ' + (r.estStock!=null? fx(r.estStock,2)+' 个月':'—（'+r.grade+'级不适用）');
      }),
      xAxis: EC.ax({type:'category', data:names, axisLabel:{color:'#6b7580', fontSize:10, interval:0, rotate:30}}),
      yAxis: [
        EC.ax({type:'value', name:'万辆', nameTextStyle:{color:'#9aa3ad', fontSize:10},
               axisLabel:{color:'#6b7580', fontSize:10}}),
        EC.ax({type:'value', name:'月', nameTextStyle:{color:'#9aa3ad', fontSize:10},
               splitLine:{show:false}, min:0, max:4, axisLabel:{color:'#8b95a0', fontSize:10}})
      ],
      series: [
        {name:'渠道库存净流(左轴)', type:'bar', barMaxWidth:22, yAxisIndex:0,
         data:cs.map(function(r){ return {value:fxNum(r.netFlow,2), itemStyle:{color:r.netFlow>=0?MC.down:MC.up, borderRadius:r.netFlow>=0?[3,3,0,0]:[0,0,3,3]}}; }),
         markLine:{silent:true, symbol:'none', label:{show:false},
           lineStyle:{color:'#c8ced6', width:1}, data:[{yAxis:0}]}},
        {name:'估算库存水位(右轴·月)', type:'scatter', yAxisIndex:1, symbolSize:10,
         itemStyle:{color:'#a9812f', borderColor:'#fff', borderWidth:1},
         data:cs.map(function(r){ return r.estStock!=null ? [r.country, fxNum(r.estStock,2)] : null; }).filter(function(x){return x;}),
         markLine:{silent:true, symbol:'none', label:{show:true, position:'insideEndTop', fontSize:10, color:'#b4554d', formatter:'警戒1.5'},
           lineStyle:{color:'#c96a62', type:'dashed', width:1.2}, data:[{yAxis:1.5}]}}
      ]
    };
  }
  function ovInvTable(){
    var X = window.OVERSEAS_INVENTORY_DATA, el = document.getElementById('ov-inv-table');
    if(!X || !el) return;
    var rows = X.countries.slice().sort(function(a,b){ return b.netFlow - a.netFlow; });
    var gc = {A:'#12874a', B:'#a8711a', C:'#8a939e'};
    var html = '<div class="tbl-wrap"><table><thead><tr>'
      + '<th class="rowh">国家</th><th>等级</th><th>出口26H1</th><th>同比</th><th>终端(估)</th>'
      + '<th>转口</th><th>在途</th><th>本地产</th><th>净流</th><th>状态</th><th>水位(月)</th></tr></thead><tbody>';
    rows.forEach(function(r){
      var yoy = r.exp25h1 ? ((r.exp26h1/r.exp25h1-1)*100).toFixed(0)+'%' : '—';
      html += '<tr><td class="rowh">'+r.country+'</td>'
        + '<td><span style="color:'+gc[r.grade]+';font-weight:650">'+r.grade+'</span></td>'
        + '<td>'+fx(r.exp26h1,1)+'</td><td>'+yoy+'</td><td>'+fx(r.retail26h1,1)+'</td>'
        + '<td>'+fx(r.reexport,1)+'</td><td>'+fx(r.transit,1)+'</td><td>'+(r.localProd?fx(r.localProd,1):'—')+'</td>'
        + '<td class="'+(r.netFlow>=0?'down':'up')+'">'+(r.netFlow>=0?'+':'')+fx(r.netFlow,1)+'</td>'
        + '<td>'+r.status+'</td>'
        + '<td>'+(r.estStock!=null?fx(r.estStock,2):'<span class="nil">—</span>')+'</td></tr>';
    });
    html += '</tbody></table></div>';
    el.innerHTML = html;
  }
  function ovInvCsv(){
    var X = window.OVERSEAS_INVENTORY_DATA;
    var rows = [['国家','等级','出口26H1(万辆)','出口25H1','终端销量(估)','转口','在途','本地产','净流','状态','估算水位(月)']];
    X.countries.forEach(function(r){
      rows.push([r.country,r.grade,r.exp26h1,r.exp25h1,r.retail26h1,r.reexport,r.transit,r.localProd,r.netFlow,r.status,r.estStock!=null?r.estStock:'']);
    });
    return rows;
  }

  function initOverseasCharts(){
    var D = window.OVERSEAS_DATA;
    if(!D || !window.echarts) return;
    ovKpi(); ovTable(); ovAnnual(); ovInvTable(); ovCountryTable();
    /* 月度出口 / 集团对比 */
    ['month','peers'].forEach(function(k){
      var el = document.getElementById('ec-ov-'+k);
      if(!el) return;
      try{
        var c = (echarts.getInstanceByDom(el) || echarts.init(el, null, {renderer:'canvas'}));
        c.setOption(k==='month' ? ovMonthOption() : ovPeersOption());
        OVINST[k] = c;
        if(window.EC) EC.track(c);
      }catch(e){ console.error('ov chart '+k, e); }
    });
    /* 海外库存估算图 */
    var invEl = document.getElementById('ec-ov-inv');
    if(invEl && window.OVERSEAS_INVENTORY_DATA){
      try{
        var ic = (echarts.getInstanceByDom(invEl) || echarts.init(invEl, null, {renderer:'canvas'}));
        ic.setOption(ovInvOption());
        OVINST.inv = ic;
        if(window.EC) EC.track(ic);
      }catch(e){ console.error('ov inv chart', e); }
    }
    /* 中国品牌海外销量 TOP20 图 */
    if(window.OVERSEAS_COUNTRY_DATA){
      [['country', ovCountryOption], ['country-share', ovCountryShareOption]].forEach(function(p){
        var el = document.getElementById('ec-ov-' + p[0]);
        if(!el) return;
        try{
          var c = (echarts.getInstanceByDom(el) || echarts.init(el, null, {renderer:'canvas'}));
          c.setOption(p[1]());
          OVINST[p[0]] = c;
          if(window.EC) EC.track(c);
        }catch(e){ console.error('ov country chart ' + p[0], e); }
      });
    }
    /* 世界地图：读取本地 GeoJSON 后注册 */
    var mapEl = document.getElementById('ov-map');
    fetch('./vendor/map/world.json').then(function(r){ return r.json(); }).then(function(geo){
      if(!window.echarts || !echarts.getMap) return;
      echarts.registerMap('world', geo);
      OVGEO = true;
      try{
        var c = (echarts.getInstanceByDom(mapEl) || echarts.init(mapEl, null, {renderer:'canvas'}));
        c.setOption(ovMapOption());
        OVINST.map = c;
        if(window.EC) EC.track(c);
        c.on('click', function(p){
          var tr = document.querySelector('#ov-table [data-fidx="'+p.dataIndex+'"]');
          if(tr) tr.scrollIntoView({block:'center',behavior:'smooth'});
        });
      }catch(e){ console.error('ov map', e); }
    }).catch(function(e){
      mapEl.innerHTML = '<div style="padding:48px;text-align:center;color:#8a939e">地图资源加载失败，请查看下方工厂明细表。</div>';
    });
    /* 品牌切换 */
    document.querySelectorAll('[data-ov]').forEach(function(el){
      el.onclick = function(){
        OVSTATE.brand = el.getAttribute('data-ov');
        document.querySelectorAll('[data-ov]').forEach(function(x){ x.classList.toggle('on', x===el); });
        ovKpi(); ovTable(); ovAnnual();
        if(OVINST.map){ try{ OVINST.map.setOption(ovMapOption(), {notMerge:true}); }catch(e){} }
        ['month','peers'].forEach(function(k){
          if(OVINST[k]) { try{ OVINST[k].setOption(k==='month'?ovMonthOption():ovPeersOption(), {notMerge:true}); }catch(e){} }
        });
        window.scrollTo({top: document.querySelector('.ov-kpis').offsetTop - 120, behavior:'smooth'});
      };
    });
    document.querySelectorAll('[data-ovcsv]').forEach(function(btn){
      btn.onclick = function(){
        var k = btn.getAttribute('data-ovcsv');
        EC.downloadCSV('overseas-'+OVSTATE.brand+'-'+k+'.csv', ovCsv(k));
      };
    });
  }

  window.initOverseasCharts = initOverseasCharts;

  var CHARTS = {
    /* -------- 核心标的：三大多选对比图（自建实例，手动管理） -------- */
    'equities': function(){ return equitiesCharts(); },
    'brandmonth': function(){ return bmCharts(); },
    'overseas': function(){ return ovCharts(); },
    'strategy': function(){ return window.AUTO_RESEARCH_VIEWS ? window.AUTO_RESEARCH_VIEWS.charts.strategy() : ''; },
    'policy': function(){ return window.AUTO_RESEARCH_VIEWS ? window.AUTO_RESEARCH_VIEWS.charts.policy() : ''; },
    'costcycle': function(){ return window.AUTO_RESEARCH_VIEWS ? window.AUTO_RESEARCH_VIEWS.charts.costcycle() : ''; },
    'pricebattery': function(){ return window.AUTO_RESEARCH_VIEWS ? window.AUTO_RESEARCH_VIEWS.charts.pricebattery() : ''; },
    'trading': function(){ return window.AUTO_RESEARCH_VIEWS ? window.AUTO_RESEARCH_VIEWS.charts.trading() : ''; },
    'globalpeers': function(){ return window.AUTO_RESEARCH_VIEWS ? window.AUTO_RESEARCH_VIEWS.charts.globalpeers() : ''; },


    /* -------- 总览：单月同比 ±条形 + 分品牌出口 -------- */
    'overview': function(){
      var S = brandSeries();
      if(!S) return '';
      var last = S.months[S.months.length - 1];

      var items = S.brands.map(function(b){
        return {name:b.name, color:b.color, v:b.yoy[last-1], mom:b.mom[last-1],
                yy:b.ytdyoy[last-1], sale:b.monthly[last-1]};
      }).filter(function(it){ return it.v != null; })
        .sort(function(a,b){ return b.v - a.v; });

      var note1 = '全部品牌 ' + last + ' 月单月销量同比（厂商官方口径，含出口），按高低排列；绿=同比增长、红=同比下滑。'
                + '悬停查看单月环比、YTD 同比与当月销量；图表支持滚轮/拖动与双击放大。环比与周度环比见下表。';

      var E = window.EXPORT_DATA, expItems = [], expTag = null;
      if(E && E.brands){
        var tags = Object.keys(E.brands).filter(function(t){ return /^m\d+$/.test(t); }).sort();
        if(tags.length){
          expTag = tags[tags.length - 1];
          var mp = E.brands[expTag] || {};
          expItems = Object.keys(mp).map(function(n){ return {name:n, v:mp[n]}; })
            .sort(function(a,b){ return b.v - a.v; });
        }
      }
      var note2 = (expTag ? (+expTag.slice(1)) + ' 月' : '最新披露月') + '分品牌新能源出口（中商情报网/中汽协口径，仅公布入榜品牌的精确值，未入榜品牌留空）。出口为厂商批发口径（离岸），与国内零售分列。';

      EC.reg('ov-yoy', function(){
        var names = items.map(function(it){ return it.name; }).reverse();
        return {
          animationDuration: 600, animationEasing: 'cubicOut',
          grid: {left: 12, right: 74, top: 16, bottom: 22, containLabel: true},
          tooltip: EC.tipItem(function(p){
            var it = items[p.dataIndex];
            return '<b>' + it.name + '</b>（' + last + ' 月）'
              + '<br>单月同比 <span style="color:' + (it.v >= 0 ? MC.up : MC.down) + '">' + mPct(it.v) + '</span>'
              + (it.mom != null ? '<br>单月环比 ' + mPct(it.mom) : '')
              + (it.yy != null ? '<br>YTD 同比 ' + mPct(it.yy) : '')
              + '<br>当月销量 ' + fx(it.sale / 10000, 2) + ' 万辆（官方口径，含出口）';
          }),
          xAxis: EC.ax({type:'value', axisLabel:{color:'#9aa3ad', fontSize:10, formatter:'{value}%'}}),
          yAxis: EC.ax({type:'category', data:names, splitLine:{show:false},
            axisLabel:{color:'#3d4750', fontSize:10.5}}),
          series: [{
            type: 'bar', barWidth: '55%',
            data: items.map(function(it){
              return {value: it.v, itemStyle: {color: it.v >= 0 ? MC.up : MC.down,
                borderRadius: it.v >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4]}};
            }),
            markLine: {silent: true, symbol: 'none', label: {show: false},
              lineStyle: {color: '#c4ccd6', width: 1, type: 'dashed'}, data: [{xAxis: 0}]}
          }]
        };
      }, [['品牌', last + '月同比%', '单月环比%', 'YTD同比%', '当月销量(万辆)']].concat(
           items.map(function(it){
             return [it.name, fx(it.v, 1), it.mom == null ? '' : fx(it.mom, 1),
                     it.yy == null ? '' : fx(it.yy, 1), fx(it.sale / 10000, 2)];
           })), 'overview-yoy.csv');

      EC.reg('ov-exp', function(){
        var names = expItems.map(function(it){ return it.name; }).reverse();
        var vals = expItems.map(function(it){ return it.v; }).reverse();
        return {
          animationDuration: 600,
          grid: {left: 12, right: 84, top: 16, bottom: 22, containLabel: true},
          tooltip: EC.tipItem(function(p){
            var it = expItems[expItems.length - 1 - p.dataIndex];
            return '<b>' + it.name + '</b>　' + fx(it.v, 2) + ' 万辆（新能源出口，厂商批发口径）';
          }),
          xAxis: EC.ax({type:'value'}),
          yAxis: EC.ax({type:'category', data:names, splitLine:{show:false},
            axisLabel:{color:'#3d4750', fontSize:10.5}}),
          series: [{type:'bar', barWidth:'55%', itemStyle:{color:'#2d6cdf', borderRadius:[0,4,4,0]},
            data: vals, label:{show:true, position:'right', fontSize:10, color:'#6b7580',
              formatter:function(p){ return fx(p.value, 2); }}}]
        };
      }, [['品牌', '新能源出口(万辆)']].concat(
           expItems.map(function(it){ return [it.name, fx(it.v, 2)]; })), 'overview-export.csv');

      /* 全国渠道库存与库存月份（CADA 官方口径） */
      var IV = window.INVENTORY_DATA;
      var invCard = '';
      if(IV && IV.national){
        EC.reg('ov-inv', ovOptionInvNational, ovCsvInvNational(), 'overview-inventory.csv');
        var N = IV.national, li = N.invMon.length - 1;
        var noteInv = '库存月份采用中国汽车流通协会每月发布的<b>经销商综合库存系数</b>（定义＝期末库存÷月均销量，单位「月」），'
          + '为官方真实值、缺失月线性插值，非本站估算；柱高即官方库存月份，超过 1.5 为警戒。'
          + '库存量＝系数×近 3 月均终端零售。批零差（在榜批发−出口−零售）因三者口径不一致，仅作边际方向参考、不用于推算绝对水位。'
          + '来源：' + (IV.meta && IV.meta.method && IV.meta.method.cadaSource ? IV.meta.method.cadaSource : '中国汽车流通协会') + '。';
        invCard = ovInvKpi()
          + '<div class="charts">'
          + ecCard('ov-inv', '全国渠道库存与库存月份', '中国汽车流通协会 · 经销商库存系数（月）· 截至 ' + IV.meta.asof, noteInv, null, 360)
          + '</div>';
      }

      return '<div class="charts">'
        + ecCard('ov-yoy', '单月销量同比 · 全品牌', mlab(last) + ' vs 上年同月 · 涨绿跌红', note1)
        + ecCard('ov-exp', '分品牌新能源出口', (expTag ? (+expTag.slice(1)) + ' 月' : '最新披露月') + ' · 万辆', note2)
        + '</div>'
        + invCard;
    },

    /* -------- 品牌周订单：走势 + 最新周环比（ECharts） -------- */
    'weekly-orders': function(){
      var S = orderSeries();
      if(!S) return '';
      var ws = S.weeks, last = ws[ws.length - 1], prev = ws.length > 1 ? ws[ws.length - 2] : null;
      if(!last) return '';
      var names = last.items.slice(0, 6).map(function(it){ return it.n; });

      var momItems = last.items.map(function(it){
        var p = prev ? ordVal(prev, it.n) : null;
        return {n: it.n, cur: it.v, v: (p && p > 0) ? (it.v / p - 1) * 100 : null};
      }).sort(function(a,b){ return b.cur - a.cur; });

      var totL = last.items.reduce(function(a,b){ return a + b.v; }, 0);
      var totP = prev ? prev.items.reduce(function(a,b){ return a + b.v; }, 0) : null;
      var upN  = momItems.filter(function(x){ return x.v != null && x.v >= 0; }).length;

      var note1 = '按周画各品牌新增订单（千辆/周），只取最新一周的前 6 名，完整名单见下表。'
                + '订单是第三方调研口径，含大定与小定，不是交付、也不是上险；本页固定同一条来源链，只看趋势与相对强弱。'
                + '悬停显示当周各品牌订单明细；第 38/39 周来源异常与缺发，不纳入走势。'
                + '数据边界：来源站点只保留最近约一个月，更早周次无法回溯（官方周榜已于 2025 年 3 月停发），'
                + '因此本块仅覆盖 ' + ws[0].s.slice(0,7) + ' 起的 ' + ws.length + ' 个周次；本页的月度分车型榜已覆盖 2024-01 起。';
      var note2 = '最新一周（第' + last.w + '周 ' + last.s.slice(5) + '~' + last.e.slice(5) + '）'
                + last.items.length + ' 个品牌合计 ' + fx(totL/10000,2) + ' 万辆'
                + (totP ? '，环比 ' + mPct((totL/totP-1)*100) : '')
                + '；环比上涨 ' + upN + ' 家、下跌 ' + (momItems.length - upN) + ' 家。单周暴涨多为新车脉冲，不能线性外推。';


      /* CSV：周次表 + 每品牌一列 */
      var csv1 = [['周次', '日期']].concat(ws.map(function(w){ return ['W' + w.w, w.s + '~' + w.e]; }));
      names.forEach(function(nm){
        csv1.push([nm].concat(ws.map(function(w){
          var v = ordVal(w, nm); return v == null ? '' : fx(v/1000, 2);
        })));
      });
      EC.reg('wo-trend', function(){
        var labels = ws.map(function(w){ return 'W' + w.w; });
        var series = names.map(function(nm){
          return {name: nm, type: 'line', symbol: 'circle', symbolSize: 5,
            lineStyle: {width: 2, color: ordColor(nm)}, itemStyle: {color: ordColor(nm)},
            connectNulls: true, emphasis: {focus: 'series'},
            data: ws.map(function(w){ var v = ordVal(w, nm); return v == null ? null : +(v/1000).toFixed(2); })};
        });
        return {
          animationDuration: 700,
          grid: {left: 44, right: 20, top: 30, bottom: 26},
          legend: EC.legend(names),
          tooltip: EC.tipAxis(function(ps){
            var w = ws[ps[0].dataIndex];
            var h = '<b>第' + w.w + '周（' + w.s.slice(5) + '~' + w.e.slice(5) + '）</b>';
            ps.forEach(function(p){ if(p.value != null) h += '<br>' + p.marker + p.seriesName + ' <b>' + fx(p.value, 1) + '</b> 千辆'; });
            return h;
          }),
          xAxis: EC.ax({type:'category', data:labels, boundaryGap: false,
            axisLabel:{color:'#9aa3ad', fontSize:9, interval: Math.max(0, Math.floor(ws.length/10))}}),
          yAxis: EC.ax({type:'value', name:'千辆', nameTextStyle:{color:'#9aa3ad', fontSize:9}}),
          series: series
        };
      }, csv1, 'weekly-orders-trend.csv');

      EC.reg('wo-mom', function(){
        var names2 = momItems.map(function(it){ return it.n; }).reverse();
        var vals2 = momItems.map(function(it){ return it.v; }).reverse();
        return {
          animationDuration: 600,
          grid: {left: 12, right: 74, top: 16, bottom: 22, containLabel: true},
          tooltip: EC.tipItem(function(p){
            var it = momItems[momItems.length - 1 - p.dataIndex];
            return '<b>' + it.n + '</b>（第' + last.w + '周）'
              + '<br>周订单 ' + fx(it.cur, 0) + ' 辆'
              + (it.v != null ? '<br>环比 <span style="color:' + (it.v >= 0 ? MC.up : MC.down) + '">' + mPct(it.v) + '</span>' : '<br>环比 上周无数据');
          }),
          xAxis: EC.ax({type:'value', axisLabel:{color:'#9aa3ad', fontSize:10, formatter:'{value}%'}}),
          yAxis: EC.ax({type:'category', data:names2, splitLine:{show:false},
            axisLabel:{color:'#3d4750', fontSize:10.5}}),
          series: [{type:'bar', barWidth:'55%',
            data: vals2.map(function(v){
              return {value: v, itemStyle: {color: v >= 0 ? MC.up : MC.down,
                borderRadius: v >= 0 ? [0,4,4,0] : [4,0,0,4]}};
            }),
            markLine: {silent:true, symbol:'none', label:{show:false},
              lineStyle:{color:'#c4ccd6', width:1, type:'dashed'}, data:[{xAxis:0}]}}]
        };
      }, [['品牌', '本周订单(辆)', '环比%']].concat(
           momItems.map(function(it){ return [it.n, it.cur, it.v == null ? '' : fx(it.v, 1)]; })),
        'weekly-orders-mom.csv');

      var lg1 = names.map(function(nm){
        return '<span><i style="border-color:' + ordColor(nm) + '"></i>' + nm + '</span>';
      }).join('');
      var lg2 = '<span><i class="sq" style="background:' + MC.up + '"></i>环比上涨</span>'
              + '<span><i class="sq" style="background:' + MC.down + '"></i>环比下跌</span>';

      return '<div class="charts">'
        + ecCard('wo-trend', '各品牌新增订单走势', '第' + ws[0].w + '–' + last.w + '周 · 千辆/周 · 前 6 名', note1, lg1)
        + ecCard('wo-mom', '最新一周环比', '第' + last.w + '周 vs 第' + (prev ? prev.w : '—') + '周 · %', note2, lg2)
        + '</div>';
    },

    /* -------- CPCA 零售月度：结构 + 三条同比线 + YTD 对比（ECharts） -------- */
    'auto-retail': function(){
      var S = autoSeries();
      if(!S) return '';
      var last = S.ms[S.ms.length - 1], first = S.ms[0];
      var labels = S.ms.map(function(d){ return mlab(d); });

      var note1 = '柱为当月零售量（万辆），燃油车在下、新能源在上，两者相加为总量；折线为新能源零售渗透率（右轴）。'
                + '渗透率由 ' + mlab(first) + ' ' + m1(first.pen) + '% 升至 ' + mlab(last) + ' ' + m1(last.pen) + '%。悬停显示当月燃油/新能源/总量与渗透率。';
      var note2 = '三条线均为当月零售量同比。新能源同比降幅显著小于燃油车（最新 ' + mPct(last.fuel_yoy) + '），'
                + '因此总量下滑主要由燃油车贡献。';
      var note3 = '每个年份一条累计线（1–12 月累计零售，万辆），最新年为加粗深色线；悬停显示各年同月累计与最新年同比。'
                + '各年累计线可直接比较全年节奏与规模差异。';

      EC.reg('ar-struct', function(){
        return {
          animationDuration: 700,
          grid: {left: 44, right: 52, top: 30, bottom: 26},
          legend: EC.legend(['燃油车（含普混）', '新能源', '渗透率（右轴）']),
          tooltip: EC.tipAxis(function(ps){
            var d = S.ms[ps[0].dataIndex];
            var h = '<b>' + mfull(d) + '</b>';
            ps.forEach(function(p){
              if(p.value == null) return;
              var unit = p.seriesName.indexOf('渗透') >= 0 ? '%' : ' 万辆';
              h += '<br>' + p.marker + p.seriesName + ' <b>' + fx(p.value, 1) + '</b>' + unit;
            });
            h += '<br><span style="color:#6b7580">合计 ' + fx(d.total, 1) + ' 万辆 · 同比 ' + mPct(d.yoy) + '</span>';
            return h;
          }),
          xAxis: EC.ax({type:'category', data:labels}),
          yAxis: [
            EC.ax({type:'value', name:'万辆', nameTextStyle:{color:'#9aa3ad', fontSize:9}}),
            EC.ax({type:'value', position:'right', min:0, max:100,
              axisLabel:{color:'#9aa3ad', fontSize:10, formatter:'{value}%'},
              splitLine:{show:false}})
          ],
          series: [
            {name:'燃油车（含普混）', type:'bar', stack:'t', barWidth:'55%',
              itemStyle:{color:'#ccd4de'}, emphasis:{focus:'series'},
              data:S.ms.map(function(d){ return d.fuel == null ? null : fxNum(d.fuel, 1); })},
            {name:'新能源', type:'bar', stack:'t', barWidth:'55%',
              itemStyle:{color:'#3f6f8f'}, emphasis:{focus:'series'},
              data:S.ms.map(function(d){ return d.nev == null ? null : fxNum(d.nev, 1); })},
            {name:'渗透率（右轴）', type:'line', yAxisIndex:1, symbol:'circle', symbolSize:5,
              lineStyle:{width:2, color:'#1f2a37'}, itemStyle:{color:'#1f2a37'},
              data:S.ms.map(function(d){ return d.pen; })}
          ]
        };
      }, [['月份', '燃油(万辆)', '新能源(万辆)', '合计(万辆)', '渗透率%', '总量同比%']].concat(
           S.ms.map(function(d){
             return [mlab(d), d.fuel == null ? '' : fx(d.fuel, 1), d.nev == null ? '' : fx(d.nev, 1),
                     fx(d.total, 1), d.pen == null ? '' : fx(d.pen, 1), d.yoy == null ? '' : fx(d.yoy, 1)];
           })), 'cpca-retail-monthly.csv');

      EC.reg('ar-yoy', function(){
        var mk = function(name, color, key){
          return {name:name, type:'line', symbol:'circle', symbolSize:5,
            lineStyle:{width:2, color:color}, itemStyle:{color:color},
            connectNulls:true, emphasis:{focus:'series'},
            data:S.ms.map(function(d){ return d[key] == null ? null : fxNum(d[key], 1); })};
        };
        return {
          animationDuration: 700,
          grid: {left: 44, right: 20, top: 30, bottom: 26},
          legend: EC.legend(['总量', '新能源', '燃油车']),
          tooltip: EC.tipAxis(function(ps){
            var d = S.ms[ps[0].dataIndex];
            var h = '<b>' + d.m + ' 月同比</b>';
            ps.forEach(function(p){ if(p.value != null) h += '<br>' + p.marker + p.seriesName + ' <span style="color:' + (p.value >= 0 ? MC.up : MC.down) + '">' + mPct(p.value) + '</span>'; });
            return h;
          }),
          xAxis: EC.ax({type:'category', data:labels, boundaryGap:false}),
          yAxis: EC.ax({type:'value', axisLabel:{color:'#9aa3ad', fontSize:10, formatter:'{value}%'}}),
          series: [mk('总量', '#1f2a37', 'yoy'), mk('新能源', '#3f6f8f', 'nev_yoy'), mk('燃油车', '#b06a3b', 'fuel_yoy'),
            {name:'零轴', type:'line', data:[], markLine:{silent:true, symbol:'none', label:{show:false},
              lineStyle:{color:'#c4ccd6', type:'dashed'}, data:[{yAxis:0}]}}]
        };
      }, [['月份', '总量同比%', '新能源同比%', '燃油同比%']].concat(
           S.ms.map(function(d){
             return [mlab(d), d.yoy == null ? '' : fx(d.yoy, 1),
                     d.nev_yoy == null ? '' : fx(d.nev_yoy, 1), d.fuel_yoy == null ? '' : fx(d.fuel_yoy, 1)];
           })), 'cpca-retail-yoy.csv');

      /* 各年度累计对比：横轴 1–12 月，每个年份一条累计线 */
      var yts = [], ymap = {};
      S.ms.forEach(function(d){
        if(yts.indexOf(d.y) < 0){ yts.push(d.y); ymap[d.y] = {}; }
        ymap[d.y][d.m] = d.ytd;
      });
      yts.sort();
      var YC = ['#9aa3ae', '#7d8b9c', '#2d6cdf', '#1f2a37'];
      var ymRows = [];
      for(var mm = 1; mm <= 12; mm++){
        var rec = [mm + '月'];
        yts.forEach(function(y){ rec.push(ymap[y][mm] == null ? '' : Math.round(ymap[y][mm] * 10) / 10); });
        ymRows.push(rec);
      }
      EC.reg('ar-ytd', function(){
        return {
          animationDuration: 700,
          grid: {left: 46, right: 20, top: 30, bottom: 26},
          legend: EC.legend(yts.map(function(y){ return y + ' 年'; })),
          tooltip: EC.tipAxis(function(ps){
            var i = ps[0].dataIndex;
            var h = '<b>1–' + (i + 1) + ' 月累计零售</b>';
            ps.forEach(function(p){
              if(p.value == null) return;
              h += '<br>' + p.marker + p.seriesName + ' <b>' + fx(p.value, 0) + '</b> 万辆';
            });
            var cur = ymap[yts[yts.length - 1]][i + 1], pre = ymap[yts[yts.length - 2]] ? ymap[yts[yts.length - 2]][i + 1] : null;
            if(cur && pre) h += '<br>最新年同比 <span style="color:' + (cur >= pre ? MC.up : MC.down) + '">' + mPct((cur / pre - 1) * 100) + '</span>';
            return h;
          }),
          xAxis: EC.ax({type:'category', data: ymRows.map(function(r){ return r[0]; }), boundaryGap:false}),
          yAxis: EC.ax({type:'value', name:'万辆', nameTextStyle:{color:'#9aa3ad', fontSize:9}}),
          series: yts.map(function(y, k){
            return {name:y + ' 年', type:'line', symbol:'circle', symbolSize:4, connectNulls:true,
              lineStyle:{width: k === yts.length - 1 ? 2.4 : 1.6, color: YC[Math.min(k, YC.length - 1)],
                         type: k === yts.length - 1 ? 'solid' : 'solid'},
              itemStyle:{color: YC[Math.min(k, YC.length - 1)]},
              emphasis:{focus:'series'},
              data: ymRows.map(function(r){ var v = r[k + 1]; return (v === '' || v == null) ? null : +v; })};
          })
        };
      }, [['月份'].concat(yts.map(function(y){ return y + ' 累计(万辆)'; }))]
           .concat(ymRows.map(function(r){ return [r[0]].concat(r.slice(1).map(function(v){ return v === '' ? '' : fx(v, 0); })); })),
         'cpca-retail-ytd.csv');

      var lg1 = '<span><i class="sq" style="background:#ccd4de"></i>燃油车（含普混）</span>'
              + '<span><i class="sq" style="background:#3f6f8f"></i>新能源</span>'
              + '<span><i style="border-color:#1f2a37"></i>渗透率（右轴）</span>';
      var lg2 = '<span><i style="border-color:#1f2a37"></i>总量</span>'
              + '<span><i style="border-color:#3f6f8f"></i>新能源</span>'
              + '<span><i style="border-color:#b06a3b"></i>燃油车</span>';
      var lg3 = yts.map(function(y, k){
        return '<span><i style="border-color:' + YC[Math.min(k, YC.length - 1)] + '"></i>' + y + ' 年累计</span>';
      }).join('');

      return '<div class="charts">'
        + ecCard('ar-struct', '月度零售结构：燃油车 / 新能源', S.range + ' · 万辆', note1, lg1)
        + ecCard('ar-yoy', '三条同比线：总量 / 新能源 / 燃油车', '当月零售量同比 · ' + S.range, note2, lg2)
        + ecCard('ar-ytd', 'YTD 累计零售：各年度对比', '1–12 月累计 · 万辆', note3, lg3)
        + '</div>';
    },

    /* -------- CPCA 零售周度：4 图（ECharts） -------- */
    'auto-weekly': function(){
      var S = weeklySeries();
      if(!S) return '';
      var ws = S.weeks, last = ws[S.n - 1], first = ws[0];
      var labels = ws.map(function(w){ return w.s.slice(5); });

      var sRet = ws.reduce(function(a,b){ return a + (b.ret || 0); }, 0);
      var sWs  = ws.reduce(function(a,b){ return a + (b.ws || 0); }, 0);
      var gap  = sWs / sRet - 1;
      var wYoy = ws.filter(function(w){ return w.yoy != null; });
      var minY = wYoy.reduce(function(a,b){ return b.yoy < a.yoy ? b : a; }, wYoy[0] || ws[0]);

      var note1 = '柱为周日均零售（万辆/日），折线为周同比（右轴）。周段销量由同月相邻累计快照相减还原，加总与官方月末累计一致（误差 0.0%）。'
                + '区间日均最低：' + minY.s + '~' + minY.e.slice(5) + '（' + fx(minY.perday,2) + ' 万辆/日，同比 ' + mPct(minY.yoy) + '）。悬停显示当段天数/段总量/同比。';
      var note2 = '柱为周日均新能源零售，折线为渗透率（右轴）。渗透率由年初 ' + m1(first.pen) + '% 升至最新 ' + m1(last.pen) + '%。新能源周段同样由累计快照相减还原。';
      var note3 = '同为周日均：零售是终端上险/开票口径，批发是厂商出货口径（含出口）。全区间（'+ws[0].s+' 起）已覆盖周段合计零售 ' + fx(sRet,1) + ' 万辆、批发 ' + fx(sWs,1) + ' 万辆，批发比零售高 ' + fx(gap*100,1) + '%。'
                + '最新周零售 ' + mPct(last.yoy) + '、批发 ' + mPct(last.ws_yoy) + '——批发跌幅小于零售，缺口主要来自出口。';
      var note4 = '实线为今年周日均零售，虚线为上年同期（同一日历日区间）。最新周 ' + fx(last.perday,2) + ' vs 上年 ' + fx(last.ly_perday,2) + '（' + mPct(last.yoy) + '）。春节错位段仅作参考。';

      function wkBarLine(id, barName, lineName, barColor, vKey, lKey, lUnit, tipV, tipL, csvHead){
        EC.reg(id, function(){
          return {
            animationDuration: 700,
            grid: {left: 46, right: 52, top: 30, bottom: 40},
            legend: EC.legend([barName, lineName]),
            tooltip: EC.tipAxis(function(ps){
              var w = ws[ps[0].dataIndex];
              var h = '<b>' + w.s + ' ~ ' + w.e + '</b>（' + w.days + ' 天）';
              ps.forEach(function(p){
                if(p.value == null) return;
                var unit = p.seriesName === lineName ? lUnit : ' 万辆/日';
                h += '<br>' + p.marker + p.seriesName + ' <b>' + fx(p.value, 2) + '</b>' + unit;
              });
              return h;
            }),
            xAxis: EC.ax({type:'category', data:labels,
              axisLabel:{color:'#9aa3ad', fontSize:9, interval: Math.max(0, Math.floor(ws.length/12)), rotate:45}}),
            yAxis: [
              EC.ax({type:'value', name:'万辆/日', nameTextStyle:{color:'#9aa3ad', fontSize:9}}),
              EC.ax({type:'value', position:'right',
                axisLabel:{color:'#9aa3ad', fontSize:10, formatter:lUnit === '%' ? '{value}%' : '{value}'},
                splitLine:{show:false}})
            ],
            series: [
              {name:barName, type:'bar', barWidth:'62%', itemStyle:{color:barColor, borderRadius:[2,2,0,0]},
                emphasis:{focus:'series'},
                data:ws.map(function(w){ return w[vKey] == null ? null : fxNum(w[vKey], 2); })},
              {name:lineName, type:'line', yAxisIndex:1, symbol:'circle', symbolSize:4,
                lineStyle:{width:2, color:'#1f2a37'}, itemStyle:{color:'#1f2a37'},
                connectNulls:true,
                data:ws.map(function(w){ return w[lKey] == null ? null : fxNum(w[lKey], 1); })}
            ]
          };
        }, [csvHead].concat(ws.map(function(w){
             return [w.s + '~' + w.e, w.days, w[vKey] == null ? '' : fx(w[vKey], 2),
                     w[lKey] == null ? '' : fx(w[lKey], 1)];
           })), id + '.csv');
      }

      wkBarLine('aw-ret', '周日均零售', '周同比', MC.bar, 'perday', 'yoy', '%',
        null, null, ['周段', '天数', '周日均零售(万辆/日)', '同比%']);
      wkBarLine('aw-nev', '新能源周日均零售', '渗透率', '#3f6f8f', 'nev_perday', 'pen', '%',
        null, null, ['周段', '天数', '新能源周日均(万辆/日)', '渗透率%']);

      function wkTwoLine(id, na, nb, ca, cb, dashB, aKey, bKey, unit, tipB, csvHead, S2){
        var W = S2 ? S2.weeks : ws;
        var lab = W.map(function(w){ return w.s.slice(5); });
        EC.reg(id, function(){
          return {
            animationDuration: 700,
            grid: {left: 46, right: 20, top: 30, bottom: 40},
            legend: EC.legend([na, nb]),
            tooltip: EC.tipAxis(function(ps){
              var w = W[ps[0].dataIndex];
              var h = '<b>' + w.s + ' ~ ' + w.e + '</b>' + (w.days ? '（' + w.days + ' 天）' : '');
              ps.forEach(function(p){
                if(p.value == null) return;
                h += '<br>' + p.marker + p.seriesName + ' <b>' + fx(p.value, 2) + '</b>' + unit;
              });
              return h;
            }),
            xAxis: EC.ax({type:'category', data:lab,
              axisLabel:{color:'#9aa3ad', fontSize:9, interval: Math.max(0, Math.floor(W.length/12)), rotate:45}}),
            yAxis: EC.ax({type:'value', name:unit, nameTextStyle:{color:'#9aa3ad', fontSize:9}}),
            series: [
              {name:na, type:'line', symbol:'none', lineStyle:{width:2, color:ca}, itemStyle:{color:ca},
                connectNulls:true, emphasis:{focus:'series'},
                data:W.map(function(w){ return w[aKey] == null ? null : fxNum(w[aKey], 2); })},
              {name:nb, type:'line', symbol:'none', lineStyle:{width:1.6, color:cb, type:dashB ? 'dashed' : 'solid'},
                itemStyle:{color:cb}, connectNulls:true, emphasis:{focus:'series'},
                data:W.map(function(w){ return w[bKey] == null ? null : fxNum(w[bKey], 2); })}
            ]
          };
        }, [csvHead].concat(W.map(function(w){
             return [w.s + '~' + w.e, w[aKey] == null ? '' : fx(w[aKey], 2), w[bKey] == null ? '' : fx(w[bKey], 2)];
           })), id + '.csv');
      }

      wkTwoLine('aw-rw', '零售', '批发', MC.bar, '#a8763e', false, 'perday', 'ws_perday', '万辆/日', null, ['周段', '周日均零售', '周日均批发']);
      wkTwoLine('aw-yy', '今年', '上年同期', '#1f2a37', '#9aa3ae', true, 'perday', 'ly_perday', '万辆/日', null, ['周段', '今年周日均', '上年周日均']);

      var lg1 = '<span><i class="sq" style="background:' + MC.bar + '"></i>周日均零售</span><span><i style="border-color:#1f2a37"></i>周同比（右轴）</span>';
      var lg2 = '<span><i class="sq" style="background:#3f6f8f"></i>新能源周日均零售</span><span><i style="border-color:#1f2a37"></i>渗透率（右轴）</span>';
      var lg3 = '<span><i style="border-color:' + MC.bar + '"></i>周日均零售</span><span><i style="border-color:#a8763e"></i>周日均批发</span>';
      var lg4 = '<span><i style="border-color:#1f2a37"></i>今年</span><span><i style="border-color:#9aa3ae"></i>上年同期（虚线）</span>';

      return '<div class="charts">'
        + ecCard('aw-ret', '周日均零售量与周同比', first.s + ' → ' + last.e + ' · 万辆/日', note1, lg1)
        + ecCard('aw-nev', '新能源周日均零售与渗透率', first.s + ' → ' + last.e + ' · 万辆/日', note2, lg2)
        + ecCard('aw-rw', '零售 vs 厂商批发', first.s + ' → ' + last.e + ' · 万辆/日', note3, lg3)
        + ecCard('aw-yy', '今年 vs 上年同期', first.s + ' → ' + last.e + ' · 万辆/日', note4, lg4)
        + '</div>';
    },

    /* -------- CPCA 批发周度：3 图（ECharts） -------- */
    'auto-weekly-sales': function(){
      var S = weeklySeries();
      if(!S) return '';
      var ws = S.weeks, last = ws[S.n - 1], first = ws[0];
      var labels = ws.map(function(w){ return w.s.slice(5); });

      var sumW = 0, sumR = 0, gapAll = 0, peakGap = null;
      ws.forEach(function(w){
        sumW += (w.ws || 0); sumR += (w.ret || 0);
        if(w.ws != null && w.ret != null){
          var g = w.ws - w.ret;
          gapAll += g;
          if(!peakGap || g > peakGap.g) peakGap = {g: g, w: w};
        }
      });
      var cumW = [], cumL = [], ra = 0, rb = 0;
      var W2 = ws.map(function(w, i){
        ra += (w.ws || 0);
        if(w.ly_ws != null) rb += w.ly_ws;
        var o = {};
        for(var k in w) o[k] = w[k];
        o._cumW = ra;
        o._cumL = (w.ly_ws == null) ? null : rb;
        return o;
      });
      var lastGap = (last.ws != null && last.ret != null) ? last.ws - last.ret : null;

      var note1 = '柱为周日均销量（万辆/日），折线为同比（右轴）。口径是乘联分会「全国乘用车厂商批发」＝国内批发＋出口，唯一同时覆盖内销与出口的周频官方数字。'
                + '最新一段 ' + last.s.slice(5) + '~' + last.e.slice(5) + ' 日均 ' + fx(last.ws_perday,2) + '（' + mPct(last.ws_yoy) + '）。';
      var note2 = '同一时间轴：零售是国内终端（不含出口），批发是厂商出货（含出口）。累计差额 ' + fx(gapAll,1) + ' 万辆 ≈ 当期出口 + 渠道库存变动。'
                + (peakGap ? '差额最大一段 ' + peakGap.w.s.slice(5) + '~' + peakGap.w.e.slice(5) + '（' + fx(peakGap.g,1) + ' 万辆）。' : '');
      var note3 = '';   /* 在 cSeries 计算后填充（需要按年份拆分的累计值） */

      EC.reg('aws-vol', function(){
        return {
          animationDuration: 700,
          grid: {left: 46, right: 52, top: 30, bottom: 40},
          legend: EC.legend(['周日均销量（批发·含出口）', '同比']),
          tooltip: EC.tipAxis(function(ps){
            var w = ws[ps[0].dataIndex];
            var h = '<b>' + w.s + ' ~ ' + w.e + '</b>（' + w.days + ' 天）';
            ps.forEach(function(p){
              if(p.value == null) return;
              h += '<br>' + p.marker + p.seriesName + ' <b>' + fx(p.value, 2) + '</b>' + (p.seriesName === '同比' ? '%' : ' 万辆/日');
            });
            if(w.ws != null) h += '<br><span style="color:#6b7580">段总量 ' + fx(w.ws,1) + ' 万辆</span>';
            return h;
          }),
          xAxis: EC.ax({type:'category', data:labels,
            axisLabel:{color:'#9aa3ad', fontSize:9, interval: Math.max(0, Math.floor(ws.length/12)), rotate:45}}),
          yAxis: [
            EC.ax({type:'value', name:'万辆/日', nameTextStyle:{color:'#9aa3ad', fontSize:9}}),
            EC.ax({type:'value', position:'right',
              axisLabel:{color:'#9aa3ad', fontSize:10, formatter:'{value}%'}, splitLine:{show:false}})
          ],
          series: [
            {name:'周日均销量（批发·含出口）', type:'bar', barWidth:'62%',
              itemStyle:{color:MC.bar, borderRadius:[2,2,0,0]}, emphasis:{focus:'series'},
              data:ws.map(function(w){ return w.ws_perday == null ? null : fxNum(w.ws_perday, 2); })},
            {name:'同比', type:'line', yAxisIndex:1, symbol:'circle', symbolSize:4,
              lineStyle:{width:2, color:'#1f2a37'}, itemStyle:{color:'#1f2a37'}, connectNulls:true,
              data:ws.map(function(w){ return w.ws_yoy == null ? null : fxNum(w.ws_yoy, 1); })}
          ]
        };
      }, [['周段', '天数', '周日均批发(万辆/日)', '同比%']].concat(
           ws.map(function(w){ return [w.s + '~' + w.e, w.days, w.ws_perday == null ? '' : fx(w.ws_perday, 2), w.ws_yoy == null ? '' : fx(w.ws_yoy, 1)]; })),
        'aws-volume.csv');

      EC.reg('aws-rw', function(){
        return {
          animationDuration: 700,
          grid: {left: 46, right: 20, top: 30, bottom: 40},
          legend: EC.legend(['国内零售', '含出口批发']),
          tooltip: EC.tipAxis(function(ps){
            var w = ws[ps[0].dataIndex];
            var h = '<b>' + w.s + ' ~ ' + w.e + '</b>（' + w.days + ' 天）';
            ps.forEach(function(p){ if(p.value != null) h += '<br>' + p.marker + p.seriesName + ' <b>' + fx(p.value, 2) + '</b> 万辆/日'; });
            if(w.ws != null && w.ret != null) h += '<br><span style="color:#6b7580">批发−零售 ' + fx(w.ws - w.ret, 1) + ' 万辆</span>';
            return h;
          }),
          xAxis: EC.ax({type:'category', data:labels,
            axisLabel:{color:'#9aa3ad', fontSize:9, interval: Math.max(0, Math.floor(ws.length/12)), rotate:45}}),
          yAxis: EC.ax({type:'value', name:'万辆/日', nameTextStyle:{color:'#9aa3ad', fontSize:9}}),
          series: [
            {name:'国内零售', type:'line', symbol:'none', lineStyle:{width:2, color:MC.bar},
              itemStyle:{color:MC.bar}, connectNulls:true, emphasis:{focus:'series'},
              data:ws.map(function(w){ return w.perday == null ? null : fxNum(w.perday, 2); })},
            {name:'含出口批发', type:'line', symbol:'none', lineStyle:{width:2, color:'#a8763e'},
              itemStyle:{color:'#a8763e'}, connectNulls:true, emphasis:{focus:'series'},
              data:ws.map(function(w){ return w.ws_perday == null ? null : fxNum(w.ws_perday, 2); })}
          ]
        };
      }, [['周段', '周日均零售', '周日均批发']].concat(
           ws.map(function(w){ return [w.s + '~' + w.e, w.perday == null ? '' : fx(w.perday, 2), w.ws_perday == null ? '' : fx(w.ws_perday, 2)]; })),
        'aws-retail-vs-wholesale.csv');

      /* 各年度累计（批发·含出口）：按「年内第 N 个周段」对齐，每年一条累计线 */
      var cYears = [], cBy = {};
      ws.forEach(function(w){
        var y = +w.s.slice(0, 4);
        if(!cBy[y]){ cBy[y] = []; cYears.push(y); }
        cBy[y].push(w);
      });
      cYears.sort();
      var cSeries = cYears.map(function(y){
        var run = 0, arr = [];
        cBy[y].forEach(function(w){ run += (w.ws || 0); arr.push(fxNum(run, 1)); });
        return {y: y, arr: arr, segs: cBy[y]};
      });
      var cMax = Math.max.apply(null, cSeries.map(function(o){ return o.arr.length; }));
      var cLab = [];
      for(var ci = 1; ci <= cMax; ci++) cLab.push('第' + ci + '段');
      var CY = ['#9aa3ae', '#7d8b9c', '#1f2a37'];
      var cLast = cSeries[cSeries.length - 1];
      var cLastCum = cLast.arr[cLast.arr.length - 1];
      var cLastRet = cLast.segs.reduce(function(a, w){ return a + (w.ret || 0); }, 0);
      note3 = '按年内第 N 个周段对齐，每年一条累计线（最新年加粗）；各年周段起止日期不同，横轴仅为序号，悬停显示对应日期区间。'
            + cLast.y + ' 年已覆盖 ' + cLast.segs.length + ' 个周段，累计 ' + fx(cLastCum, 1) + ' 万辆、国内零售 ' + fx(cLastRet, 1) + ' 万辆。'
            + '官方停发周报期间无快照，累计曲线跨过、未插值，绝对值以月度页为准。';

      EC.reg('aws-cum', function(){
        return {
          animationDuration: 700,
          grid: {left: 52, right: 20, top: 30, bottom: 36},
          legend: EC.legend(cSeries.map(function(o){ return o.y + ' 年累计'; })),
          tooltip: EC.tipAxis(function(ps){
            var i = ps[0].dataIndex;
            var h = '<b>年内第 ' + (i + 1) + ' 个周段</b>';
            ps.forEach(function(p){
              if(p.value == null) return;
              var o = cSeries.filter(function(x){ return x.y + ' 年累计' === p.seriesName; })[0];
              var sg = o && o.segs[i] ? '（' + o.segs[i].s.slice(5) + '~' + o.segs[i].e.slice(5) + '）' : '';
              h += '<br>' + p.marker + p.seriesName + ' <b>' + fx(p.value, 1) + '</b> 万辆' + sg;
            });
            return h;
          }),
          xAxis: EC.ax({type:'category', data:cLab,
            axisLabel:{color:'#9aa3ad', fontSize:9, interval: Math.max(0, Math.floor(cMax/12)), rotate:45}}),
          yAxis: EC.ax({type:'value', name:'万辆', nameTextStyle:{color:'#9aa3ad', fontSize:9}}),
          series: cSeries.map(function(o, k){
            return {name:o.y + ' 年累计', type:'line', symbol:'none',
              lineStyle:{width: k === cSeries.length - 1 ? 2.4 : 1.6, color: CY[Math.min(k, CY.length - 1)]},
              itemStyle:{color: CY[Math.min(k, CY.length - 1)]}, connectNulls:true,
              emphasis:{focus:'series'}, data:o.arr};
          })
        };
      }, [['年内周段'].concat(cSeries.map(function(o){ return o.y + ' 累计(万辆)'; }))].concat(
           cLab.map(function(l, i){
             return [l].concat(cSeries.map(function(o){ return o.arr[i] == null ? '' : fx(o.arr[i], 1); }));
           })), 'aws-cumulative.csv');

      var lg1 = '<span><i class="sq" style="background:' + MC.bar + '"></i>周日均销量（批发·含出口）</span><span><i style="border-color:#1f2a37"></i>同比（右轴）</span>';
      var lg2 = '<span><i style="border-color:' + MC.bar + '"></i>国内零售</span><span><i style="border-color:#a8763e"></i>含出口批发</span>';
      var lg3 = cSeries.map(function(o, k){
        return '<span><i style="border-color:' + CY[Math.min(k, CY.length - 1)] + '"></i>' + o.y + ' 年累计</span>';
      }).join('');

      return '<div class="charts">'
        + ecCard('aws-vol', '周日均销量与同比（含出口）', first.s + ' → ' + last.e + ' · 万辆/日', note1, lg1)
        + ecCard('aws-rw', '国内零售 vs 含出口批发', first.s + ' → ' + last.e + ' · 万辆/日', note2, lg2)
        + ecCard('aws-cum', '累计销量：各年度对比', '按年内周段序号对齐 · 万辆', note3)
        + '</div>';
    },

    /* -------- 出口销量：大盘三线 + 分品牌（ECharts） -------- */
    'export': function(){
      var E = window.EXPORT_DATA;
      if(!E || !E.macro || !E.macro.length) return '';
      var macro = E.macro.slice().sort(function(a,b){ return (a.y-b.y) || (a.m-b.m); });
      var last = macro[macro.length - 1];
      var labels = macro.map(function(d){ return mlab(d); });

      var note1 = '乘用车出口（含整车与 CKD）、新能源出口、常规燃油出口的月度走势（乘联分会口径，万辆）。'
                + '2026 年出口前高后低：年初抢出口脉冲后，年末受海外建厂就地供应与贸易壁垒影响增速回落。悬停显示当月各口径数值与同比。';
      var note2 = '分品牌新能源出口月度走势（中商情报网 askci 厂商出口榜，单位万辆）。'
                + '5–11 月为榜单精确值，缺失月由相邻累计榜差分推导（9/11 月已与单月榜交叉验证），1–4 月为早期估算（近似）。'
                + '比亚迪长期居首，奇瑞/吉利/特斯拉中国/上汽乘用车为第二梯队。悬停查看当月各品牌数值。';

      /* 品牌 × 月份 完整矩阵：tags=m01..m11 */
      var mTags = Object.keys(E.brands || {}).filter(function(t){ return /^m\d+$/.test(t); }).sort();
      var mLabels = mTags.map(function(t){ return (+t.slice(1)) + '月'; });
      /* 累计各品牌在全部月份的出现频次，取 TOP 品牌 */
      var freq = {};
      mTags.forEach(function(t){
        Object.keys(E.brands[t] || {}).forEach(function(n){ freq[n] = (freq[n] || 0) + 1; });
      });
      var topBrands = Object.keys(freq).sort(function(a,b){ return freq[b] - freq[a]; }).slice(0, 7);
      var BCOLORS = ['#12874a','#2d6cdf','#7a5cf0','#b4861b','#d0473f','#0f9b9b','#c2579a'];
      var brandSeries = topBrands.map(function(n, i){
        return {
          name: n, color: BCOLORS[i % BCOLORS.length],
          data: mTags.map(function(t){ var v = (E.brands[t] || {})[n]; return v == null ? null : fxNum(v, 2); })
        };
      });
      var lastMP = E.brands[mTags[mTags.length - 1]] || {};
      var expItems = Object.keys(lastMP).map(function(n){ return {name:n, v:lastMP[n]}; })
        .sort(function(a,b){ return b.v - a.v; });

      EC.reg('ex-macro', function(){
        function mk(name, color, key, dashed){
          return {name:name, type:'line', symbol:'circle', symbolSize:5,
            lineStyle:{width:2, color:color, type:dashed ? 'dashed' : 'solid'},
            itemStyle:{color:color}, connectNulls:true, emphasis:{focus:'series'},
            data:macro.map(function(d){ return d[key] == null ? null : fxNum(d[key], 1); })};
        }
        return {
          animationDuration: 700,
          grid: {left: 44, right: 20, top: 30, bottom: 26},
          legend: EC.legend(['乘用车出口', '新能源出口', '燃油出口']),
          tooltip: EC.tipAxis(function(ps){
            var d = macro[ps[0].dataIndex];
            var h = '<b>' + mfull(d) + '</b>';
            ps.forEach(function(p){ if(p.value != null) h += '<br>' + p.marker + p.seriesName + ' <b>' + fx(p.value, 1) + '</b> 万辆'; });
            if(d.exp_yoy != null) h += '<br><span style="color:#6b7580">出口同比 <span style="color:' + (d.exp_yoy >= 0 ? MC.up : MC.down) + '">' + mPct(d.exp_yoy) + '</span>'
              + (d.nev_share != null ? ' · 新能源占比 ' + fx(d.nev_share, 1) + '%' : '') + '</span>';
            return h;
          }),
          xAxis: EC.ax({type:'category', data:labels, boundaryGap:false}),
          yAxis: EC.ax({type:'value', name:'万辆', nameTextStyle:{color:'#9aa3ad', fontSize:9}}),
          series: [mk('乘用车出口', '#1f2a37', 'exp'), mk('新能源出口', '#12874a', 'nev'), mk('燃油出口', '#b4861b', 'fuel')]
        };
      }, [['月份', '乘用车出口(万辆)', '出口同比%', '新能源出口(万辆)', '燃油出口(万辆)', '新能源占比%']].concat(
           macro.map(function(d){
             return [mlab(d), d.exp == null ? '' : fx(d.exp, 1), d.exp_yoy == null ? '' : fx(d.exp_yoy, 1),
                     d.nev == null ? '' : fx(d.nev, 1), d.fuel == null ? '' : fx(d.fuel, 1),
                     d.nev_share == null ? '' : fx(d.nev_share, 1)];
           })), 'export-macro.csv');

      EC.reg('ex-brand', function(){
        return {
          animationDuration: 700,
          grid: {left: 46, right: 18, top: 34, bottom: 28},
          legend: EC.legend(topBrands),
          tooltip: EC.tipAxis(function(ps){
            var h = '<b>' + (ps[0].axisValue) + '</b> · 新能源出口（万辆）';
            ps.slice().sort(function(a,b){ return (b.value||0)-(a.value||0); }).forEach(function(p){
              if(p.value != null) h += '<br>' + p.marker + p.seriesName + ' <b>' + fx(p.value, 2) + '</b>';
            });
            return h;
          }),
          xAxis: EC.ax({type:'category', data:mLabels, boundaryGap:false}),
          yAxis: EC.ax({type:'value', name:'万辆', nameTextStyle:{color:'#9aa3ad', fontSize:9}}),
          series: brandSeries.map(function(sr){
            return {name:sr.name, type:'line', symbol:'circle', symbolSize:5,
              lineStyle:{width:2, color:sr.color}, itemStyle:{color:sr.color},
              connectNulls:true, emphasis:{focus:'series'}, data:sr.data};
          })
        };
      }, [['月份'].concat(topBrands)].concat(
           mTags.map(function(t, k){
             return [mLabels[k]].concat(topBrands.map(function(n){
               var v = (E.brands[t] || {})[n]; return v == null ? '' : fx(v, 2);
             }));
           })), 'export-brands-monthly.csv');

      var lg1 = '<span><i style="border-color:#1f2a37"></i>乘用车出口</span>'
              + '<span><i style="border-color:#12874a"></i>新能源出口</span>'
              + '<span><i style="border-color:#b4861b"></i>常规燃油出口</span>';

      return '<div class="charts">'
        + ecCard('ex-macro', '乘用车出口大盘', mlab(macro[0]) + ' ~ ' + mlab(last) + ' · 万辆', note1, lg1)
        + ecCard('ex-brand', '分品牌新能源出口月度走势', mTags.length + ' 个月 · TOP ' + topBrands.length + ' 品牌 · 万辆', note2)
        + '</div>';
    },

    /* -------- 分车型销量：代表车型月度走势 + 最新月 TOP10（ECharts） -------- */
    'models': function(){
      var D = window.MODEL_DATA;
      if(!D || !D.months || !D.months.length) return '';
      var months = D.months.slice().sort(function(a,b){ return (a.y - b.y) || (a.m - b.m); });
      var latest = months[months.length - 1];

      /* 车型名归一匹配（gasgoo 与懂车帝命名略有差异） */
      function pick(mo, key){
        for(var i = 0; i < mo.rows.length; i++){
          var nm = String(mo.rows[i].model).replace(/\s/g, '').toUpperCase();
          if(nm.indexOf(key.toUpperCase()) >= 0) return mo.rows[i].v;
        }
        return null;
      }
      var KEYS = ['星愿', 'MODELY', '海鸥', '元UP', '海豚', '宏光MINI'];
      var CKEY = {'星愿':'#2d6cdf', 'MODELY':'#1f2a37', '海鸥':'#12874a', '元UP':'#a8763e', '海豚':'#7a5cf0', '宏光MINI':'#b4861b'};
      var NKEY = {'星愿':'吉利星愿', 'MODELY':'Model Y', '海鸥':'海鸥', '元UP':'比亚迪元UP', '海豚':'海豚', '宏光MINI':'宏光MINI EV'};
      var labels = months.map(function(mo){ return mlab(mo); });

      var note1 = mfull(months[0]) + ' → ' + mfull(latest) + ' 共 ' + months.length + ' 个月，头部车型月度零售走势（乘联分会口径，'
                + mfull(months[0]) + ' 至 ' + mfull(months[months.length-2]) + ' 为新能源车型榜，' + mfull(latest) + ' 为全市场零售 TOP10）。悬停显示当月各车型销量。';
      var note2 = '最新月（' + latest.y + ' 年 ' + latest.m + ' 月）' + (latest.caliber || '') + ' TOP10。'
                + 'Model Y 月度波动极大（出口分流/改款切换），单月排名不宜外推；数据明细与月度切换见下方视图。';

      EC.reg('md-trend', function(){
        var series = KEYS.map(function(k){
          return {name:NKEY[k], type:'line', symbol:'circle', symbolSize:4,
            lineStyle:{width:2, color:CKEY[k]}, itemStyle:{color:CKEY[k]},
            connectNulls:true, emphasis:{focus:'series'},
            data:months.map(function(mo){ var v = pick(mo, k); return v == null ? null : +(v/10000).toFixed(2); })};
        });
        return {
          animationDuration: 700,
          grid: {left: 44, right: 20, top: 30, bottom: 26},
          legend: EC.legend(KEYS.map(function(k){ return NKEY[k]; })),
          tooltip: EC.tipAxis(function(ps){
            var mo = months[ps[0].dataIndex];
            var h = '<b>' + mo.y + '-' + (mo.m < 10 ? '0' : '') + mo.m + '</b>（' + mo.caliber + '）';
            ps.forEach(function(p){ if(p.value != null) h += '<br>' + p.marker + p.seriesName + ' <b>' + fx(p.value, 2) + '</b> 万辆'; });
            return h;
          }),
          xAxis: EC.ax({type:'category', data:labels, boundaryGap:false,
            axisLabel:{color:'#9aa3ad', fontSize:9, interval:1}}),
          yAxis: EC.ax({type:'value', name:'万辆', nameTextStyle:{color:'#9aa3ad', fontSize:9}}),
          series: series
        };
      }, [['月份', '口径'].concat(KEYS.map(function(k){ return NKEY[k] + '(万辆)'; }))].concat(
           months.map(function(mo){
             return [(mo.y % 100) + '-' + (mo.m < 10 ? '0' : '') + mo.m, mo.caliber].concat(
               KEYS.map(function(k){ var v = pick(mo, k); return v == null ? '' : fx(v/10000, 2); }));
           })), 'models-trend.csv');

      EC.reg('md-top', function(){
        var rows = latest.rows.slice(0, 10);
        var names = rows.map(function(r){ return r.model; }).reverse();
        var vals = rows.map(function(r){ return r.v; }).reverse();
        return {
          animationDuration: 600,
          grid: {left: 12, right: 90, top: 16, bottom: 22, containLabel: true},
          tooltip: EC.tipItem(function(p){
            var r = rows[rows.length - 1 - p.dataIndex];
            return '<b>NO.' + r.rank + ' ' + r.model + '</b>　' + fx(r.v, 0) + ' 辆'
              + (r.yoy != null ? '<br>同比 <span style="color:' + (r.yoy >= 0 ? MC.up : MC.down) + '">' + mPct(r.yoy) + '</span>' : '')
              + (r.cum != null ? '<br>本年累计 ' + fx(r.cum, 0) + ' 辆' : '');
          }),
          xAxis: EC.ax({type:'value'}),
          yAxis: EC.ax({type:'category', data:names, splitLine:{show:false},
            axisLabel:{color:'#3d4750', fontSize:10.5}}),
          series: [{type:'bar', barWidth:'55%', itemStyle:{color:'#2d6cdf', borderRadius:[0,4,4,0]},
            data: vals, label:{show:true, position:'right', fontSize:10, color:'#6b7580',
              formatter:function(p){ return fx(p.value, 0); }}}]
        };
      }, [['名次', '车型', '销量(辆)', '环比%', '同比%', '本年累计(辆)']].concat(
           latest.rows.map(function(r){
             return [r.rank, r.model, r.v, r.mom == null ? '' : fx(r.mom, 1),
                     r.yoy == null ? '' : fx(r.yoy, 1), r.cum == null ? '' : r.cum];
           })), 'models-top10.csv');

      var lg1 = KEYS.map(function(k){
        return '<span><i style="border-color:' + CKEY[k] + '"></i>' + NKEY[k] + '</span>';
      }).join('');

      return '<div class="charts">'
        + ecCard('md-trend', '头部车型月度零售走势', months.length + ' 个月 · 万辆', note1, lg1, 360)
        + ecCard('md-top', '最新月车型零售 TOP10', latest.y + '-' + (latest.m < 10 ? '0' : '') + latest.m + ' · 辆', note2)
        + '</div>';
    },
    /* -------- 工信部备案新车：批次趋势 + 最新批次结构 -------- */
    'miit': function(){
      var D = window.MIIT_DATA;
      if(!D || !D.batches || !D.batches.length) return '';
      var bs = D.batches.slice().sort(function(a,b){ return a.batch-b.batch; });
      var last = bs[bs.length-1];
      var labels = bs.map(function(b){ return b.batch + '批'; });
      var note1 = '每批《减免车辆购置税的新能源汽车车型目录》中乘用车备案数（纯电 + 插混），'
                + '按批次时间顺序。备案为上市前置环节，是新车投放的领先指标，但备案 ≠ 实际上市/交付。悬停显示各批次数。';
      var note2 = '最新批次（第 ' + last.batch + ' 批）乘用车备案车型的动力结构与平均续驶里程分布。'
                + '纯电车型为主体，插混/增程为补充；续驶里程以 CLTC 为主。悬停查看车型明细。';

      EC.reg('miit-trend', function(){
        function mk(name,color,key){
          return {name:name, type:'bar', stack:'tot', barWidth:'60%',
            itemStyle:{color:color}, emphasis:{focus:'series'},
            data:bs.map(function(b){
              var n = b.models.filter(function(m){ return key==='all' || m.power===key; }).length;
              return n;
            })};
        }
        return {
          animationDuration: 700,
          grid: {left:44, right:20, top:30, bottom:30},
          legend: EC.legend(['纯电','插混']),
          tooltip: EC.tipAxis(function(ps){
            var i = ps[0].dataIndex, b = bs[i];
            var h = '<b>第'+b.batch+'批</b>（'+b.date+'）';
            ps.forEach(function(p){ if(p.value!=null) h += '<br>'+p.marker+p.seriesName+' <b>'+p.value+'</b> 款'; });
            var tot = b.models.length;
            h += '<br>合计 <b>'+tot+'</b> 款';
            return h;
          }),
          xAxis: EC.ax({type:'category', data:labels, axisLabel:{color:'#9aa3ad',fontSize:8.5,interval:0,rotate:45}}),
          yAxis: EC.ax({type:'value', name:'款', nameTextStyle:{color:'#9aa3ad',fontSize:9}}),
          series: [mk('纯电','#12874a','纯电'), mk('插混','#2d6cdf','插混')]
        };
      }, [['批次','日期','纯电','插混','合计']].concat(
           bs.map(function(b){
             var ev=b.models.filter(function(m){return m.power==='纯电';}).length;
             var ph=b.models.filter(function(m){return m.power==='插混';}).length;
             return ['第'+b.batch+'批', b.date, ev, ph, b.models.length];
           })), 'miit-batches.csv');

      EC.reg('miit-range', function(){
        var bins = [
          {label:'<400km', min:0, max:400, color:'#c8362b'},
          {label:'400-600km', min:400, max:600, color:'#b4861b'},
          {label:'600-800km', min:600, max:800, color:'#2d6cdf'},
          {label:'≥800km', min:800, max:9999, color:'#12874a'}
        ];
        var counts = bins.map(function(bn){
          return last.models.filter(function(m){
            return m.range!=null && m.range>=bn.min && m.range<bn.max;
          }).length;
        });
        return {
          animationDuration: 600,
          grid: {left:44, right:20, top:20, bottom:26},
          tooltip: EC.tipAxis(function(ps){
            var p=ps[0];
            return '<b>'+p.name+'</b><br>备案车型 <b>'+p.value+'</b> 款（第'+last.batch+'批）';
          }),
          xAxis: EC.ax({type:'category', data:bins.map(function(b){return b.label;})}),
          yAxis: EC.ax({type:'value', name:'款', nameTextStyle:{color:'#9aa3ad',fontSize:9}}),
          series: [{type:'bar', barWidth:'50%',
            data:bins.map(function(b,i){ return {value:counts[i], itemStyle:{color:b.color}}; }),
            label:{show:true, position:'top', fontSize:10, color:'#6b7580'}}]
        };
      }, [['续驶里程区间','车型数']].concat(
           [['<400km',400],['400-600km',600],['600-800km',800],['≥800km',9999]].map(function(bn,i){
             var bins2=[{min:0,max:400},{min:400,max:600},{min:600,max:800},{min:800,max:9999}];
             return [bn[0], last.models.filter(function(m){ return m.range!=null && m.range>=bins2[i].min && m.range<bins2[i].max; }).length];
           })), 'miit-range.csv');

      var lg1 = '<span><i class="sq" style="background:#12874a"></i>纯电</span>'
              + '<span><i class="sq" style="background:#2d6cdf"></i>插混</span>';

      /* 批次时间轴：标出每一批的具体发布日期 */
      var tl = '<div class="batchtl"><div class="bt-hd">各批次发布日期时间轴 <span>共 '+bs.length+' 批 · 每批具体更新/发布日期</span></div>'
        + '<div class="bt-list">' + bs.slice().reverse().map(function(b){
            var ev = b.models.filter(function(m){return m.power==='纯电';}).length;
            var ph = b.models.filter(function(m){return m.power==='插混';}).length;
            return '<div class="bt-row"><span class="bt-no">第'+b.batch+'批</span>'
              + '<span class="bt-date">'+b.date+'</span>'
              + '<span class="bt-n">'+b.models.length+' 款（纯电 '+ev+' / 插混 '+ph+'）</span></div>';
          }).join('') + '</div></div>';

      return '<div class="charts">'
        + ecCard('miit-trend', '备案车型批次趋势', bs.length + ' 批 · ' + bs[0].date + ' → ' + last.date, note1, lg1, 340)
        + ecCard('miit-range', '最新批次续驶里程分布', '第'+last.batch+'批 · 款', note2)
        + '</div>' + tl;
    },

    /* -------- 乘联会数据：三页图表合并 -------- */
    'cpca': function(){
      /* 把各分组拆成「卡片数组」，便于跨组搬移、并按 2 列均匀排布（不出现半行留白） */
      function cardList(fn){
        var h = String(fn ? fn() : '').replace(/^\s*<div class="charts">/,'').replace(/<\/div>\s*$/,'');
        var parts = h.split('<div class="card">'), out = [];
        for(var i=1;i<parts.length;i++) out.push('<div class="card">' + parts[i]);
        return out;
      }
      var mCards = cardList(CHARTS['auto-retail']);
      var wCards = cardList(CHARTS['auto-weekly']);
      var sCards = cardList(CHARTS['auto-weekly-sales']);

      /* 需求：把「累计销量：今年 vs 上年同期」(aws-cum) 从 ③ 移到 ①，紧跟「YTD 累计零售」(ar-ytd) */
      var cum = null;
      sCards = sCards.filter(function(c){
        if(c.indexOf('ec-aws-cum') >= 0){ cum = c; return false; }
        return true;
      });
      if(cum){
        var at = -1;
        mCards.forEach(function(c, i){ if(c.indexOf('ec-ar-ytd') >= 0) at = i; });
        if(at >= 0) mCards.splice(at + 1, 0, cum); else mCards.push(cum);
      }

      return '<div class="charts">'
           + '<div class="cs-hd">① 月度 · 全国乘用车零售（终端上险口径）<span>CPCA《全国乘用车市场分析》· 含 YTD 累计（零售）与累计销量（批发·含出口）各年度对比</span></div>'
           + mCards.join('')
           + '<div class="cs-hd">② 周度 · 全国乘用车零售（周日均）<span>CPCA《车市扫描》· 累计快照还原</span></div>'
           + wCards.join('')
           + '<div class="cs-hd">③ 周度 · 全市场销量（厂商批发含出口）<span>与国内零售并排观察出口与渠道</span></div>'
           + sCards.join('')
           + '</div>';
    },

    /* -------- 其他数据：分车型 + 品牌周订单图表合并 -------- */
    'other': function(){
      return (CHARTS['weekly-orders'] ? CHARTS['weekly-orders']() : '')
           + (CHARTS['models'] ? CHARTS['models']() : '');
    },

    /* -------- 中汽协 CAAM：产销 / 新能源 / 出口 -------- */
    'caam': function(){
      var D = window.CAAM_DATA;
      if(!D || !D.months || !D.months.length) return '';
      var ms = D.months.slice().sort(function(a,b){return (a.y-b.y)||(a.m-b.m);});
      var last = ms[ms.length-1];
      function label(d){ return (d.y%100)+'/'+('0'+d.m).slice(-2); }

      EC.reg('caam-prod-sale', function(){
        return {
          animationDuration:600,
          grid:{left:14,right:16,top:58,bottom:24,containLabel:true},
          tooltip:EC.tipAxis(function(ps){
            var i=ps[0].dataIndex, d=ms[i];
            return '<b>'+d.y+'-'+('0'+d.m).slice(-2)+'</b>'
              +'<br>产量 <b>'+fx(d.prod,1)+'</b> 万辆（'+mPct(d.prod_yoy)+'）'
              +'<br>销量 <b>'+fx(d.sale,1)+'</b> 万辆（'+mPct(d.sale_yoy)+'）'
              +(d.mom_sale!=null?'<br>销量环比 '+mPct(d.mom_sale):'');
          }),
          legend:EC.legend(['产量','销量','销量同比'],0),
          xAxis:EC.ax({type:'category',data:ms.map(label),boundaryGap:false}),
          yAxis:[EC.ax({type:'value',name:'万辆'}),EC.ax({type:'value',name:'同比%',splitLine:{show:false},axisLabel:{formatter:'{value}%',color:'#9aa3ad',fontSize:10}})],
          series:[
            {name:'产量',type:'line',smooth:true,symbol:'circle',symbolSize:4,data:ms.map(function(d){return fxNum(d.prod,1);}),lineStyle:{width:2,color:'#2d6cdf'},itemStyle:{color:'#2d6cdf'}},
            {name:'销量',type:'line',smooth:true,symbol:'circle',symbolSize:4,data:ms.map(function(d){return fxNum(d.sale,1);}),lineStyle:{width:2,color:'#12874a'},itemStyle:{color:'#12874a'}},
            {name:'销量同比',type:'bar',yAxisIndex:1,barWidth:'40%',data:ms.map(function(d){return {value:fxNum(d.sale_yoy,1),itemStyle:{color:d.sale_yoy>=0?'rgba(18,135,74,.35)':'rgba(200,54,43,.35)'}};})}
          ]
        };
      }, [['月份','产量(万辆)','销量(万辆)','销量同比%']].concat(ms.map(function(d){
        return [d.y+'-'+('0'+d.m).slice(-2),fx(d.prod,1),fx(d.sale,1),d.sale_yoy==null?'':fx(d.sale_yoy,1)];
      })), 'caam-prod-sale.csv');

      EC.reg('caam-nev', function(){
        return {
          animationDuration:600,
          grid:{left:14,right:16,top:58,bottom:24,containLabel:true},
          tooltip:EC.tipAxis(function(ps){
            var i=ps[0].dataIndex,d=ms[i];
            return '<b>'+d.y+'-'+('0'+d.m).slice(-2)+'</b>'
              +'<br>新能源产量 <b>'+fx(d.nev_prod,1)+'</b> 万辆'
              +'<br>新能源销量 <b>'+fx(d.nev_sale,1)+'</b> 万辆（'+mPct(d.nev_sale_yoy)+'）'
              +'<br>占新车销量 <b>'+fx(d.nev_share,1)+'%</b>';
          }),
          legend:EC.legend(['新能源产量','新能源销量','渗透率'],0),
          xAxis:EC.ax({type:'category',data:ms.map(label),boundaryGap:false}),
          yAxis:[EC.ax({type:'value',name:'万辆'}),EC.ax({type:'value',name:'%',min:0,max:80,splitLine:{show:false},axisLabel:{formatter:'{value}%',color:'#9aa3ad',fontSize:10}})],
          series:[
            {name:'新能源产量',type:'bar',barWidth:'38%',data:ms.map(function(d){return fxNum(d.nev_prod,1);}),itemStyle:{color:'#7d8b9c'}},
            {name:'新能源销量',type:'bar',barWidth:'38%',data:ms.map(function(d){return fxNum(d.nev_sale,1);}),itemStyle:{color:'#2d6cdf'}},
            {name:'渗透率',type:'line',yAxisIndex:1,smooth:true,symbol:'none',data:ms.map(function(d){return fxNum(d.nev_share,1);}),lineStyle:{width:2,color:'#12874a'}}
          ]
        };
      }, [['月份','新能源产量(万辆)','新能源销量(万辆)','渗透率%']].concat(ms.map(function(d){
        return [d.y+'-'+('0'+d.m).slice(-2),fx(d.nev_prod,1),fx(d.nev_sale,1),fx(d.nev_share,1)];
      })), 'caam-nev.csv');

      EC.reg('caam-exp', function(){
        return {
          animationDuration:600,
          grid:{left:14,right:16,top:58,bottom:24,containLabel:true},
          tooltip:EC.tipAxis(function(ps){
            var i=ps[0].dataIndex,d=ms[i];
            return '<b>'+d.y+'-'+('0'+d.m).slice(-2)+'</b>'
              +'<br>整车出口 <b>'+fx(d.exp,1)+'</b> 万辆（'+mPct(d.exp_yoy)+'）'
              +'<br>新能源出口 <b>'+fx(d.nev_exp,1)+'</b> 万辆'
              +'<br>国内销量≈ <b>'+fx(d.domestic,1)+'</b> 万辆';
          }),
          legend:EC.legend(['整车出口','新能源出口','出口同比'],0),
          xAxis:EC.ax({type:'category',data:ms.map(label),boundaryGap:false}),
          yAxis:[EC.ax({type:'value',name:'万辆'}),EC.ax({type:'value',name:'同比%',splitLine:{show:false},axisLabel:{formatter:'{value}%',color:'#9aa3ad',fontSize:10}})],
          series:[
            {name:'整车出口',type:'bar',barWidth:'38%',data:ms.map(function(d){return fxNum(d.exp,1);}),itemStyle:{color:'#c9902b'}},
            {name:'新能源出口',type:'bar',barWidth:'38%',data:ms.map(function(d){return fxNum(d.nev_exp,1);}),itemStyle:{color:'#2d6cdf'}},
            {name:'出口同比',type:'line',yAxisIndex:1,smooth:true,symbol:'circle',symbolSize:4,data:ms.map(function(d){return fxNum(d.exp_yoy,1);}),lineStyle:{width:2,color:'#12874a'}}
          ]
        };
      }, [['月份','整车出口(万辆)','新能源出口(万辆)','出口同比%']].concat(ms.map(function(d){
        return [d.y+'-'+('0'+d.m).slice(-2),fx(d.exp,1),fx(d.nev_exp,1),d.exp_yoy==null?'':fx(d.exp_yoy,1)];
      })), 'caam-exp.csv');

      /* 第 4 图：国内销量 vs 出口（堆叠=总销量）+ 出口占比 */
      EC.reg('caam-mix', function(){
        return {
          animationDuration:600,
          grid:{left:14,right:16,top:58,bottom:24,containLabel:true},
          tooltip:EC.tipAxis(function(ps){
            var i=ps[0].dataIndex,d=ms[i],share=(d.sale&&d.exp)?d.exp/d.sale*100:null;
            return '<b>'+d.y+'-'+('0'+d.m).slice(-2)+'</b>'
              +'<br>汽车总销量 <b>'+fx(d.sale,1)+'</b> 万辆'
              +'<br>国内销量≈ <b>'+fx(d.domestic,1)+'</b> 万辆'
              +'<br>整车出口 <b>'+fx(d.exp,1)+'</b> 万辆'
              +(share!=null?'<br>出口占总销量 <b>'+fx(share,1)+'%</b>':'');
          }),
          legend:EC.legend(['国内销量≈','整车出口','出口占比'],0),
          xAxis:EC.ax({type:'category',data:ms.map(label),boundaryGap:false}),
          yAxis:[EC.ax({type:'value',name:'万辆'}),EC.ax({type:'value',name:'占比%',min:0,max:60,splitLine:{show:false},axisLabel:{formatter:'{value}%',color:'#9aa3ad',fontSize:10}})],
          series:[
            {name:'国内销量≈',type:'bar',stack:'s',barWidth:'55%',data:ms.map(function(d){return fxNum(d.domestic,1);}),itemStyle:{color:'#3f6f8f'}},
            {name:'整车出口',type:'bar',stack:'s',barWidth:'55%',data:ms.map(function(d){return fxNum(d.exp,1);}),itemStyle:{color:'#c9902b'}},
            {name:'出口占比',type:'line',yAxisIndex:1,smooth:true,symbol:'circle',symbolSize:4,
              data:ms.map(function(d){return (d.sale&&d.exp)?fxNum(d.exp/d.sale*100,1):null;}),lineStyle:{width:2,color:'#12874a'}}
          ]
        };
      }, [['月份','国内销量≈(万辆)','整车出口(万辆)','出口占比%']].concat(ms.map(function(d){
        return [d.y+'-'+('0'+d.m).slice(-2),fx(d.domestic,1),fx(d.exp,1),(d.sale&&d.exp)?fx(d.exp/d.sale*100,1):''];
      })), 'caam-mix.csv');

      return '<div class="charts">'
        + ecCard('caam-prod-sale','汽车产量 / 销量与同比',ms.length+' 个月 · ' + mfull(ms[0]) + ' ~ ' + mfull(last) + ' · 厂商批发口径（含出口）',
            '产量为厂商生产口径，销量为厂商批发口径（含出口与渠道库存），不等于终端上险零售。同比涨绿跌红。悬停查看当月环比。')
        + ecCard('caam-nev','新能源汽车产销与渗透率',ms.length+' 个月 · ' + mfull(ms[0]) + ' ~ ' + mfull(last) + ' · 万辆 / 占新车销量比',
            '新能源含纯电、插混（含增程）与燃料电池。渗透率 = 新能源销量 ÷ 汽车总销量。')
        + ecCard('caam-exp','汽车出口与新能源出口',ms.length+' 个月 · ' + mfull(ms[0]) + ' ~ ' + mfull(last) + ' · 整车出口口径',
            '出口为整车出口（不含 CKD 散件），与乘联分会「乘用车出口（含整车与 CKD）」口径不同。国内销量≈销量−出口，未剔除渠道库存。')
        + ecCard('caam-mix','国内销量与出口结构',ms.length+' 个月 · ' + mfull(ms[0]) + ' ~ ' + mfull(last) + ' · 堆叠=总销量',
            '堆叠柱=汽车总销量（国内销量≈ + 整车出口），绿线为出口占比（右轴）。国内销量≈销量−出口，未剔除渠道库存变动，仅作趋势参考。')
        + '</div>';
    },

    /* -------- 公安部保有量 -------- */
    'holdings': function(){
      var D = window.HOLDINGS_DATA;
      if(!D || !D.rows || !D.rows.length) return '';
      var rs = D.rows.slice().sort(function(a,b){return a.date<b.date?-1:1;});
      var last = rs[rs.length-1];
      var nEst = rs.filter(function(d){return d.est;}).length;
      /* 估算点：空心圆 + 白底，与官方实心点区分 */
      function pt(d, v, color, digits){
        if(v == null) return null;
        var o = {value: fxNum(v, digits)};
        if(d.est){
          o.symbol = 'emptyCircle'; o.symbolSize = 9;
          o.itemStyle = {color: '#fff', borderColor: color, borderWidth: 2};
        }
        return o;
      }

      EC.reg('hold-stock', function(){
        return {
          animationDuration:600,
          grid:{left:14,right:16,top:58,bottom:24,containLabel:true},
          tooltip:EC.tipAxis(function(ps){
            var i=ps[0].dataIndex,d=rs[i];
            return '<b>'+d.label+'</b>'+(d.est?' <span style="color:#c9902b">（插值估算）</span>':'')
              +'<br>机动车 <b>'+fx(d.motor,2)+'</b> 亿辆'
              +'<br>汽车 <b>'+fx(d.car,2)+'</b> 亿辆'
              +(d.nev!=null?'<br>新能源 <b>'+fx(d.nev,0)+'</b> 万辆（占汽车 '+fx(d.nev_share,2)+'%）':'');
          }),
          legend:EC.legend(['机动车保有量','汽车保有量','新能源保有量'],0),
          xAxis:EC.ax({type:'category',data:rs.map(function(d){return d.label;})}),
          yAxis:[EC.ax({type:'value',name:'亿辆'}),EC.ax({type:'value',name:'新能源/万辆',splitLine:{show:false},axisLabel:{color:'#9aa3ad',fontSize:10}})],
          series:[
            {name:'机动车保有量',type:'line',smooth:true,symbol:'circle',symbolSize:6,data:rs.map(function(d){return pt(d,d.motor,'#2d6cdf',2);}),lineStyle:{width:2,color:'#2d6cdf'},itemStyle:{color:'#2d6cdf'}},
            {name:'汽车保有量',type:'line',smooth:true,symbol:'circle',symbolSize:6,data:rs.map(function(d){return pt(d,d.car,'#12874a',2);}),lineStyle:{width:2,color:'#12874a'},itemStyle:{color:'#12874a'}},
            {name:'新能源保有量',type:'bar',yAxisIndex:1,barWidth:'42%',data:rs.map(function(d){
              return d.nev==null?null:{value:fxNum(d.nev,0),itemStyle:{color:'#c9902b',opacity:d.est?0.45:1,borderColor:'#c9902b',borderWidth:d.est?1.5:0,borderType:'dashed'}};
            })}
          ]
        };
      }, [['时点','机动车(亿辆)','汽车(亿辆)','新能源(万辆)','新能源占比%']].concat(rs.map(function(d){
        return [d.label,fx(d.motor,2),fx(d.car,2),d.nev==null?'':fx(d.nev,0),d.nev_share==null?'':fx(d.nev_share,2)];
      })), 'holdings-stock.csv');

      EC.reg('hold-reg', function(){
        return {
          animationDuration:600,
          grid:{left:14,right:16,top:58,bottom:24,containLabel:true},
          tooltip:EC.tipAxis(function(ps){
            var i=ps[0].dataIndex,d=rs[i];
            return '<b>'+d.label+'</b>'+(d.est?' <span style="color:#c9902b">（插值估算）</span>':'')
              +(d.reg_motor!=null?'<br>新注册机动车 <b>'+fx(d.reg_motor,0)+'</b> 万辆':'')
              +(d.reg_car!=null?'<br>新注册汽车 <b>'+fx(d.reg_car,0)+'</b> 万辆':'')
              +(d.reg_nev!=null?'<br>新注册新能源 <b>'+fx(d.reg_nev,1)+'</b> 万辆（占 '+fx(d.reg_nev_share,2)+'%）':'');
          }),
          legend:EC.legend(['新注册机动车','新注册汽车','新注册新能源','新能源占比'],0),
          xAxis:EC.ax({type:'category',data:rs.map(function(d){return d.label;})}),
          yAxis:[EC.ax({type:'value',name:'万辆'}),EC.ax({type:'value',name:'占比%',splitLine:{show:false},axisLabel:{formatter:'{value}%',color:'#9aa3ad',fontSize:10}})],
          series:[
            {name:'新注册机动车',type:'bar',barWidth:'26%',data:rs.map(function(d){return d.reg_motor==null?null:{value:fxNum(d.reg_motor,0),itemStyle:{color:'#7d8b9c',opacity:d.est?0.45:1}};})},
            {name:'新注册汽车',type:'bar',barWidth:'26%',data:rs.map(function(d){return d.reg_car==null?null:{value:fxNum(d.reg_car,0),itemStyle:{color:'#2d6cdf',opacity:d.est?0.45:1}};})},
            {name:'新注册新能源',type:'bar',barWidth:'26%',data:rs.map(function(d){return fxNum(d.reg_nev,1);}),itemStyle:{color:'#12874a'}},
            {name:'新能源占比',type:'line',yAxisIndex:1,smooth:true,symbol:'circle',symbolSize:5,data:rs.map(function(d){return fxNum(d.reg_nev_share,2);}),lineStyle:{width:2,color:'#c9902b'}}
          ]
        };
      }, [['期间','新注册机动车(万辆)','新注册汽车(万辆)','新注册新能源(万辆)','新能源占比%']].concat(rs.map(function(d){
        return [d.label,d.reg_motor==null?'':fx(d.reg_motor,0),d.reg_car==null?'':fx(d.reg_car,0),d.reg_nev==null?'':fx(d.reg_nev,1),d.reg_nev_share==null?'':fx(d.reg_nev_share,2)];
      })), 'holdings-reg.csv');

      var note1 = '机动车/汽车保有量为时点存量，新能源汽车保有量为其中细分（右轴）。公安部按季度发布，'
                + (nEst? '其中 <b>'+nEst+'</b> 期为缺失季度按相邻两期线性插值补点（空心点/半透明柱），其余为官方值。' : '全部为官方披露值。');
      var note2 = '新注册登记为期间流量（车管所上牌口径），与厂商批发/终端零售不同。新能源占比 = 新注册新能源 ÷ 新注册汽车。'
                + '缺失季度按「年初至该时点累计」的月份数线性插值（H1→9 个月 = H1 +（全年−H1）×3/6），口径自洽。';
      return '<div class="charts">'
        + ecCard('hold-stock','机动车 / 汽车 / 新能源保有量',rs.length+' 期 · '+rs[0].label+' → '+last.label,note1,'',340)
        + ecCard('hold-reg','新注册登记量与新能源占比',rs.length+' 期 · 车管所上牌口径',note2,'',340)
        + '</div>';
    },

    /* -------- 总览（投资者视角）：一周趋势 / 一月趋势 / 关注清单 / 新车日历 -------- */
    'overview': function(){
      var B = window.BRAND_DATA, W = window.WEEKLY_ORDERS, A = window.AUTO_WEEKLY,
          R = window.AUTO_DATA, C = window.CAAM_DATA, M = window.MODEL_DATA,
          N = window.NEW_MODELS_DATA;
      if(!B || !B.brands) return '';

      /* ===== 一周趋势：乘联分会周日均零售 + 第三方周订单合计 ===== */
      var aw = (A && A.weeks) ? A.weeks.slice(-8) : [];
      var ow = (W && W.weeks) ? W.weeks.slice(-8) : [];
      var wLabels = [], wRet = [], wRetYoy = [], wOrd = [], wOrdMom = [];
      aw.forEach(function(x){
        wLabels.push(x.s.slice(5).replace('-','/'));
        wRet.push(fxNum(x.perday,2)); wRetYoy.push(fxNum(x.yoy,1));
      });
      var ordMap = {};
      ow.forEach(function(x){ ordMap[x.w] = x.items.reduce(function(a,b){return a+b.v;},0)/10000; });
      /* 对齐：按最近 8 周序号（订单周号） */
      var lastW = ow.length ? ow[ow.length-1].w : 0;
      for(var i=0;i<8;i++){
        var wk = lastW - 7 + i;
        wOrd.push(ordMap[wk]!=null?fxNum(ordMap[wk],2):null);
        if(i>0 && wOrd[i]!=null && wOrd[i-1]!=null) wOrdMom.push(fxNum((wOrd[i]/wOrd[i-1]-1)*100,1));
        else wOrdMom.push(null);
      }
      var noteWeek = '左轴：乘联分会全国乘用车周日均零售（万辆/日，官方累计快照还原）；右轴：第三方周新增订单合计（万辆，大定+小定，非交付）。'
                   + '两套口径不可直接相加，只看趋势与拐点。订单受新车上市/权益活动脉冲影响，单周暴涨不宜线性外推。';

      EC.reg('ov-week', function(){
        return {
          animationDuration:600,
          grid:{left:14,right:18,top:38,bottom:24,containLabel:true},
          tooltip:EC.tipAxis(function(ps){
            var i=ps[0].dataIndex,s='<b>近 8 周 · 第'+(lastW-7+i)+'周前后</b>';
            ps.forEach(function(p){ if(p.value!=null) s+='<br>'+p.marker+p.seriesName+' <b>'+fx(p.value,2)+'</b>'+(p.seriesName.indexOf('同比')>=0||p.seriesName.indexOf('环比')>=0?'%':''); });
            return s;
          }),
          legend:EC.legend(['周日均零售','零售同比','周订单合计'],0),
          xAxis:EC.ax({type:'category',data:wLabels.length?wLabels:ow.map(function(x){return 'W'+x.w;}),boundaryGap:false}),
          yAxis:[EC.ax({type:'value',name:'万辆/日'}),EC.ax({type:'value',name:'订单(万辆)/同比%',splitLine:{show:false},axisLabel:{color:'#9aa3ad',fontSize:10}})],
          series:[
            {name:'周日均零售',type:'line',smooth:true,symbol:'circle',symbolSize:5,data:wRet,lineStyle:{width:2.4,color:'#2d6cdf'},itemStyle:{color:'#2d6cdf'},areaStyle:{color:'rgba(45,108,223,.08)'}},
            {name:'零售同比',type:'bar',yAxisIndex:1,barWidth:'32%',data:wRetYoy,itemStyle:{color:function(p){return p.value>=0?'rgba(18,135,74,.4)':'rgba(200,54,43,.4)';}}},
            {name:'周订单合计',type:'line',yAxisIndex:1,smooth:true,symbol:'circle',symbolSize:5,data:wOrd,lineStyle:{width:2,color:'#c9902b',type:'dashed'},itemStyle:{color:'#c9902b'}}
          ]
        };
      }, [['周','周日均零售(万辆)','零售同比%','周订单合计(万辆)']].concat(wLabels.map(function(l,i){
        return [l,wRet[i]==null?'':fx(wRet[i],2),wRetYoy[i]==null?'':fx(wRetYoy[i],1),wOrd[i]==null?'':fx(wOrd[i],2)];
      })), 'overview-week.csv');

      /* ===== 一月趋势：品牌批发同比 + 乘联会零售 + 中汽协产销 ===== */
      var months = B.meta.months, nm=months.length, lastM=mlab(months[nm-1]);
      var brands = B.brands.slice().map(function(b){return {name:b.name,yoy:b.yoy[nm-1],mom:b.mom[nm-1],sale:b.monthly[nm-1]/10000};})
        .filter(function(b){return b.yoy!=null;}).sort(function(a,b){return b.yoy-a.yoy;});
      var retail = (R && R.months) ? R.months.slice(-6) : [];
      var caam = (C && C.months) ? C.months.slice().sort(function(a,b){return (a.y-b.y)||(a.m-b.m);}).slice(-6) : [];

      EC.reg('ov-month', function(){
        return {
          animationDuration:600,
          grid:{left:14,right:16,top:58,bottom:24,containLabel:true},
          tooltip:EC.tipAxis(function(ps){
            var i=ps[0].dataIndex,s='<b>近 6 月 · 大盘走势</b>';
            ps.forEach(function(p){if(p.value!=null)s+='<br>'+p.marker+p.seriesName+' <b>'+fx(p.value,1)+'</b> 万辆';});
            return s;
          }),
          legend:EC.legend(['乘联会零售','中汽协销量','中汽协产量'],0),
          xAxis:EC.ax({type:'category',data:retail.map(function(d){return mlab(d);}),boundaryGap:false}),
          yAxis:EC.ax({type:'value',name:'万辆'}),
          series:[
            {name:'乘联会零售',type:'line',smooth:true,symbol:'circle',symbolSize:5,data:retail.map(function(d){return fxNum(d.total,1);}),lineStyle:{width:2.4,color:'#2d6cdf'},itemStyle:{color:'#2d6cdf'}},
            {name:'中汽协销量',type:'line',smooth:true,symbol:'circle',symbolSize:5,data:caam.map(function(d){return fxNum(d.sale,1);}),lineStyle:{width:2,color:'#12874a'},itemStyle:{color:'#12874a'}},
            {name:'中汽协产量',type:'line',smooth:true,symbol:'circle',symbolSize:5,data:caam.map(function(d){return fxNum(d.prod,1);}),lineStyle:{width:2,color:'#7d8b9c',type:'dashed'},itemStyle:{color:'#7d8b9c'}}
          ]
        };
      }, [['月份','乘联会零售(万辆)','中汽协销量(万辆)','中汽协产量(万辆)']].concat(retail.map(function(d,i){
        return [mlab(d),fx(d.total,1),caam[i]?fx(caam[i].sale,1):'',caam[i]?fx(caam[i].prod,1):''];
      })), 'overview-month.csv');

      EC.reg('ov-brand-yoy', function(){
        var names=brands.map(function(b){return b.name;}).reverse();
        return {
          animationDuration:600,
          grid:{left:12,right:70,top:16,bottom:22,containLabel:true},
          tooltip:EC.tipItem(function(p){
            var b=brands[brands.length-1-p.dataIndex];
            return '<b>'+b.name+'</b>（'+lastM+'）<br>单月同比 <span style="color:'+(b.yoy>=0?MC.up:MC.down)+'">'+mPct(b.yoy)+'</span>'
              +(b.mom!=null?'<br>环比 '+mPct(b.mom):'')+'<br>当月批发 '+fx(b.sale,2)+' 万辆';
          }),
          xAxis:EC.ax({type:'value',axisLabel:{formatter:'{value}%',color:'#9aa3ad',fontSize:10}}),
          yAxis:EC.ax({type:'category',data:names,splitLine:{show:false},axisLabel:{color:'#3d4750',fontSize:10.5}}),
          series:[{type:'bar',barWidth:'55%',data:brands.map(function(b){return {value:fxNum(b.yoy,1),itemStyle:{color:b.yoy>=0?MC.up:MC.down,borderRadius:b.yoy>=0?[0,4,4,0]:[4,0,0,4]}};}).reverse()}],
          markLine:{silent:true,symbol:'none',label:{show:false},lineStyle:{color:'#c4ccd6',type:'dashed'},data:[{xAxis:0}]}
        };
      }, [['品牌',lastM+'月同比%','环比%','当月批发(万辆)']].concat(brands.map(function(b){
        return [b.name,fx(b.yoy,1),b.mom==null?'':fx(b.mom,1),fx(b.sale,2)];
      })), 'overview-brand-yoy.csv');

      /* ===== 文字总结（投资者视角） ===== */
      function pct(n){ return (n>0?'+':'')+(Math.round(n*10)/10).toFixed(1)+'%'; }
      var lastRetail = retail.length?retail[retail.length-1]:null;
      var lastCaam = caam.length?caam[caam.length-1]:null;
      var lastAw = (A&&A.weeks&&A.weeks.length)?A.weeks[A.weeks.length-1]:null;
      var lastOrd = ow.length?ow[ow.length-1]:null;
      var prevOrd = ow.length>1?ow[ow.length-2]:null;
      var ordTot = lastOrd?lastOrd.items.reduce(function(a,b){return a+b.v;},0):null;
      var ordMom = (ordTot&&prevOrd)?(ordTot/(prevOrd.items.reduce(function(a,b){return a+b.v;},0))-1)*100:null;
      var nevShare = lastCaam&&lastCaam.nev_share?lastCaam.nev_share:null;

      var topBrands = brands.slice(0,3).map(function(b){return '<b>'+b.name+'</b> '+pct(b.yoy);}).join('、');
      var bottomBrands = brands.slice(-3).reverse().map(function(b){return '<b>'+b.name+'</b> '+pct(b.yoy);}).join('、');
      var topModels = (M&&M.months&&M.months.length)?(function(){
        var mm=M.months.slice().sort(function(a,b){return (a.y-b.y)||(a.m-b.m);}).pop();
        return mm.rows.slice(0,3).map(function(r){return r.model+'（'+fx(r.v,0)+'辆）';}).join('、');
      })():'—';
      var wLead = lastOrd?lastOrd.items.slice().sort(function(a,b){return b.v-a.v;}).slice(0,3).map(function(it){return it.n+' '+fx(it.v/10000,2)+'万辆';}).join('、'):'—';

      var narrative =
        '<div class="ov-narr investor">'
        + '<div class="iv-block"><span class="iv-tag hot">一周趋势 · 周度拐点</span>'
        + '<p>最新周（'+(lastAw?(lastAw.s+'~'+lastAw.e):'—')+'）乘联分会周日均零售 <b>'+fx(lastAw?lastAw.perday:0,2)+'</b> 万辆/日'
        + (lastAw&&lastAw.yoy!=null?'，同比 <b class="'+(lastAw.yoy>=0?'up':'down')+'">'+pct(lastAw.yoy)+'</b>':'')
        + '；第三方周订单合计 <b>'+fx(ordTot?ordTot/10000:0,2)+'</b> 万辆'
        + (ordMom!=null?'，环比 <b class="'+(ordMom>=0?'up':'down')+'">'+pct(ordMom)+'</b>':'')
        + '。订单端领先品牌：'+wLead+'。订单是先行指标（大定/小定），可观察需求热度与新车脉冲，但不能等同交付。</p></div>'
        + '<div class="iv-block"><span class="iv-tag">一月趋势 · 大盘与结构</span>'
        + '<p>'+(lastM)+' 月乘联分会零售 <b>'+fx(lastRetail?lastRetail.total:0,1)+'</b> 万辆'
        + (lastRetail&&lastRetail.yoy!=null?'（同比 '+pct(lastRetail.yoy)+'）':'')
        + '；中汽协汽车销量 <b>'+fx(lastCaam?lastCaam.sale:0,1)+'</b> 万辆'
        + (lastCaam&&lastCaam.sale_yoy!=null?'（同比 '+pct(lastCaam.sale_yoy)+'）':'')
        + (nevShare!=null?'，新能源占新车销量 <b>'+fx(nevShare,1)+'%</b>':'')
        + '。零售（上险）与批发（含出口）口径不同，差额主要来自出口与渠道库存；两者同向变化时可确认需求趋势，背离时需警惕渠道压库或出口拉动。</p></div>'
        + '<div class="iv-block"><span class="iv-tag good">重点关注 · 品牌</span>'
        + '<p>单月同比领先：'+topBrands+'；同比降幅最大：'+bottomBrands+'。'
        + '品牌分化背后是新能源转型节奏与出口贡献：关注同比领先且周订单同步走强的品牌，其增长可持续性更高；同比下滑但出口高增的品牌，国内需求可能被低估。</p></div>'
        + '<div class="iv-block"><span class="iv-tag">重点关注 · 车型</span>'
        + '<p>最新月零售榜头部车型：'+topModels+'。爆款车型对单一品牌销量弹性大，需跟踪改款/上新与竞品分流；'
        + '特斯拉 Model Y 等车型单月波动常含出口切换因素，不宜单月外推。</p></div>'
        + '</div>';

      /* ===== 新车型发布时间表 ===== */
      var calHtml = '';
      if(N && N.items && N.items.length){
        var items = N.items.slice().sort(function(a,b){
          function k(s){ var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s); if(m) return +m[1]*10000+ +m[2]*100+ +m[3];
            var q=/^(\d{4})-Q(\d)$/.exec(s); if(q) return +q[1]*10000+ +q[2]*100+50;
            var mm=/^(\d{4})-(\d{2})$/.exec(s); if(mm) return +mm[1]*10000+ +mm[2]*100+20; return 0; }
          return k(a.date)-k(b.date);
        });
        calHtml = '<div class="newcal"><div class="nc-hd">未来新车型发布 / 上市时间表 <span>主流品牌 · 具体时间</span></div>'
          + '<div class="nc-list">' + items.map(function(it){
              var cls = it.stage==='上市'?'nc-launch':(it.stage==='交付'?'nc-deliver':'');
              return '<div class="nc-row '+cls+'"><div class="nc-date">'+it.date+'</div>'
                + '<div class="nc-brand">'+it.brand+'</div>'
                + '<div class="nc-model"><b>'+it.model+'</b> <span class="nc-kind">'+it.kind+'</span></div>'
                + '<div class="nc-stage">'+it.stage+'</div>'
                + '<div class="nc-note">'+(it.price&&it.price!=='—'?it.price+' · ':'')+it.note+'</div></div>';
            }).join('') + '</div>'
          + '<div class="nc-ft">来源：厂商官宣 / 工信部备案 / 公开报道，人工维护；上市时间可能调整，请以厂商最新公告为准。</div></div>';
      }

      /* ===== 乘联分会三条同比线：总量 / 新能源 / 燃油车 ===== */
      var AS = autoSeries();
      if(AS && AS.ms && AS.ms.length){
        var sms = AS.ms;
        function mkLine(name,color,key){
          return {name:name,type:'line',symbol:'circle',symbolSize:5,connectNulls:true,
            lineStyle:{width:2,color:color},itemStyle:{color:color},
            data:sms.map(function(d){ return d[key]==null?null:fxNum(d[key],1); })};
        }
        EC.reg('ov-yoy3', function(){
          return {
            animationDuration:600,
            grid:{left:14,right:16,top:34,bottom:24,containLabel:true},
            legend:EC.legend(['总量','新能源','燃油车'],0),
            tooltip:EC.tipAxis(function(ps){
              var d = sms[ps[0].dataIndex], h = '<b>'+d.m+' 月零售同比</b>';
              ps.forEach(function(p){ if(p.value!=null) h += '<br>'+p.marker+p.seriesName+' <span style="color:'+(p.value>=0?MC.up:MC.down)+'">'+mPct(p.value)+'</span>'; });
              return h;
            }),
            xAxis:EC.ax({type:'category',data:sms.map(function(d){return mlab(d);}),boundaryGap:false}),
            yAxis:EC.ax({type:'value',axisLabel:{formatter:'{value}%',color:'#9aa3ad',fontSize:10}}),
            series:[mkLine('总量','#1f2a37','yoy'),mkLine('新能源','#3f6f8f','nev_yoy'),mkLine('燃油车','#b06a3b','fuel_yoy'),
              {name:'零轴',type:'line',data:[],markLine:{silent:true,symbol:'none',label:{show:false},lineStyle:{color:'#c4ccd6',type:'dashed'},data:[{yAxis:0}]}}]
          };
        }, [['月份','总量同比%','新能源同比%','燃油车同比%']].concat(sms.map(function(d){
          return [mlab(d),d.yoy==null?'':fx(d.yoy,1),d.nev_yoy==null?'':fx(d.nev_yoy,1),d.fuel_yoy==null?'':fx(d.fuel_yoy,1)];
        })), 'overview-yoy3.csv');
      }
      var yoy3Card = (AS && AS.ms && AS.ms.length)
        ? ecCard('ov-yoy3','三条同比线：总量 / 新能源 / 燃油车','乘联分会当月零售量同比 · 涨绿跌红',
            '三条线均为乘联分会当月零售量同比。新能源同比降幅显著小于燃油车，零售总量下滑主要由燃油车贡献；与「乘联会数据」页同源。','',340)
        : '';

      /* 全国渠道库存与库存月份（CADA 官方口径） */
      var IV = window.INVENTORY_DATA, invCard = '';
      if(IV && IV.national){
        EC.reg('ov-inv', ovOptionInvNational, ovCsvInvNational(), 'overview-inventory.csv');
        var noteInv = '库存月份采用中国汽车流通协会每月发布的<b>经销商综合库存系数</b>（＝期末库存÷月均销量，单位「月」），'
          + '为官方真实值、缺失月线性插值，非本站用批发−零售倒推；柱高即官方库存月份，超过 1.5 为警戒线。'
          + '库存量＝系数×近 3 月均终端零售。批零差（在榜批发−出口−零售）因三者口径不一致，仅作边际方向参考、不用于推算绝对水位——2026 年官方系数多在 1.4–1.95、库存预警指数升至 68%，为高位累库。'
          + '来源：中国汽车流通协会 cada.cn。';
        invCard = '<div class="inv-section">'
          + '<div class="inv-section-hd">全国渠道库存 <span>CADA 官方经销商库存系数 · 截至 '+IV.meta.asof+'</span></div>'
          + ovInvKpi()
          + ecCard('ov-inv','库存月份与渠道库存量','柱＝官方库存月份（月）· 线＝库存量（万辆，右轴）',noteInv,'',320)
          + '</div>';
      }

      /* 分区组织：一周 → 一月 → 库存 → 数据点评 → 新车日历 */
      var html = '<div class="charts">'
        + '<div class="cs-hd">① 过去一周 · 高频拐点<span>周日均零售（乘联分会）与第三方周订单，观察需求热度与新车脉冲</span></div>'
        + ecCard('ov-week','零售与订单趋势','近 8 周 · 周日均零售 vs 第三方周订单',noteWeek,'',320)
        + '<div class="cs-hd">② 过去一月 · 大盘与结构<span>品牌批发同比、乘联会零售与中汽协产销，口径并列看方向</span></div>'
        + ecCard('ov-brand-yoy','品牌批发同比',lastM+' 月 vs 上年同月 · 涨绿跌红','厂商官方口径（含出口），按单月同比排序；悬停看环比与当月销量。', '',340)
        + ecCard('ov-month','大盘走势','近 6 月 · 乘联会零售 / 中汽协产销','乘联会零售为终端上险口径，中汽协产销为厂商批发口径；两者不可直接相加，看方向与背离。','',320)
        + yoy3Card
        + '</div>'
        + invCard
        + narrative
        + calHtml;
      return html;
    }

  };

  /* ---------- 单元格渲染 ---------- */
  function cell(col, row){
    var v = row[col.key];

    if(col.rowh){
      return '<td class="rowh">' + (v==null?'—':v) + '</td>';
    }
    if(col.type === 'pct'){
      if(v==null || isNaN(v)) return '<td><span class="nil">—</span></td>';
      var cls = v >= 0 ? 'up' : 'down';
      return '<td><span class="'+cls+'">' + (v>0?'+':'') + fx(v,col.digits) + '%</span></td>';
    }
    if(col.type === 'brand'){
      var dot = row.color ? '<i class="bdot" style="background:'+row.color+'"></i>' : '';
      var fw  = row.isTotal ? ' btot' : '';
      return '<td class="l brandc'+fw+'">' + dot + (v||'—') + '</td>';
    }
    if(col.type === 'date')  return '<td class="l date">' + (v||'—') + '</td>';
    if(col.type === 'wd')    return '<td class="l wd ' + (row.wdCls||'') + '">' + (v||'—') + '</td>';
    if(col.type === 'champ') return '<td class="l champ" title="' + (v||'') + '">' + (v||'—') + '</td>';
    if(col.type === 'text')  return '<td class="l">' + (v==null || v==='' ? '—' : v) + '</td>';

    var cls2 = col.rowh ? ' class="rowh"' : (col.align === 'left' ? ' class="l"' : '');
    return '<td' + cls2 + '>' + fx(v, col.digits==null?1:col.digits) + '</td>';
  }

  /* ---------- 视图渲染 ---------- */
  if(window.AUTO_RESEARCH_VIEWS && window.AUTO_RESEARCH_VIEWS.adapters){
    Object.keys(window.AUTO_RESEARCH_VIEWS.adapters).forEach(function(k){
      ADAPTERS[k] = window.AUTO_RESEARCH_VIEWS.adapters[k];
    });
  }
  function renderItem(group, item){
    var adapter = ADAPTERS[item.adapter];
    var data = adapter ? adapter() : null;
    var view = document.getElementById('view');

    if(!data){
      view.innerHTML = '<div class="crumb">' + item.crumb + '</div><h1>' + item.title +
        '</h1><p style="color:#727b87;margin-top:14px">数据文件缺失或尚未生成。</p>';
      updateHeaderMeta(null);
      return;
    }

    function buildTable(cols, rows){
      var sortOn = !!data.sortable;
      var th = cols.map(function(c, ci){
        var u = c.unit ? '<span class="u">' + c.unit + '</span>' : '';
        var lab = c.labelHtml != null ? c.labelHtml : c.label;
        var cls = ((c.align==='left') || c.rowh) ? ' class="rowh"' : '';
        if(sortOn) cls = ' class="eq-sortable' + (((c.align==='left')||c.rowh)?' rowh':'') + '" data-si="'+ci+'"';
        return '<th' + cls + '>' + lab + '<span class="arw"></span>' + u + '</th>';
      }).join('');
      var tb = rows.map(function(r){
        var cls = r.weekend ? ' class="weekend"' : '';
        return '<tr' + cls + '>' + cols.map(function(c){ return cell(c, r); }).join('') + '</tr>';
      }).join('');
      return '<div class="tbl-wrap"><table><thead><tr>' + th + '</tr></thead><tbody>' + tb + '</tbody></table></div>';
    }

    /* 必须在 CHARTS 之前 dispose：CHARTS 内部会 EC.reg 注册图表到 pending，
       disposeAll 会清空 pending，若放在其后则注册全部被抹掉、initAll 无图可画。 */
    if(window.EC) EC.disposeAll();
    var charts = CHARTS[item.id] ? CHARTS[item.id]() : '';

    var tableHtml;
    if(data.custom){
      tableHtml = '';
    } else if(data.views && data.views.length){
      var tabs = '<div class="mtabs">' + data.views.map(function(v,i){
        return '<button type="button" class="mtab' + (i===0?' on':'') + '" data-mi="' + i + '">' + v.label + '</button>';
      }).join('') + '</div>';
      var panels = data.views.map(function(v,i){
        return '<div class="mpanel" data-mi="' + i + '"' + (i===0?'':' style="display:none"') + '>'
             + buildTable(v.columns, v.rows) + '</div>';
      }).join('');
      tableHtml = tabs + panels;
    } else {
      tableHtml = buildTable(data.columns, data.rows);
    }

    var vpTop = data.viewpointFold ? '' : (data.viewpoint ? '<div class="mktview-wrap">' + data.viewpoint + '</div>' : '');
    var vpBottom = data.viewpointFold ? (data.viewpoint ? '<details class="meth"><summary>口径说明与数据边界（点击展开）</summary>' + data.viewpoint + '</details>' : '') : '';
    view.innerHTML =
        '<div class="head"><div>'
      +   '<div class="crumb">' + item.crumb + '</div>'
      +   '<h1>' + item.title + '</h1>'
      + '</div></div>'
      + vpTop
      + charts
      + (data.custom ? ''
         : '<div class="toolbar"><div class="n">共 <b>' + data.count + '</b> 行 · 月份自上而下</div>'
         +   '<div>表头固定，区域可滚动</div></div>')
      + tableHtml
      + vpBottom
      + (data.custom ? ''
         : '<details><summary>口径与数据边界</summary>'
         +   '<p><b>口径：</b>' + item.note + '</p>'
         +   '<p><b>边界：</b>' + item.limit + '</p>'
         +   '<p><b>更新：</b>每天 04:44（北京时间）由 GitHub Actions 自动重新抓取并同步；也可点右上角「更新」立即触发。最后生成于 ' + data.updated + '。</p>'
         + '</details>');

    var mtabs = view.querySelectorAll('.mtab');
    for(var ti=0; ti<mtabs.length; ti++){
      mtabs[ti].addEventListener('click', function(){
        var idx = this.getAttribute('data-mi');
        var bs = view.querySelectorAll('.mtab');
        for(var j=0;j<bs.length;j++) bs[j].classList.toggle('on', bs[j].getAttribute('data-mi')===idx);
        var ps = view.querySelectorAll('.mpanel');
        for(var k=0;k<ps.length;k++) ps[k].style.display = (ps[k].getAttribute('data-mi')===idx) ? '' : 'none';
      });
    }

    /* 核心标的大表：点击表头排序（数值/文本），同列再次点击反向 */
    if(data.sortable){
      view.querySelectorAll('.eq-sortable').forEach(function(th){
        var si = +th.getAttribute('data-si');
        th.addEventListener('click', function(){
          var tbl = th.closest('table'), tbody = tbl.querySelector('tbody');
          if(!tbody) return;
          var asc = th.getAttribute('data-dir') !== 'asc';
          view.querySelectorAll('.eq-sortable').forEach(function(x){ x.removeAttribute('data-dir'); x.querySelector('.arw').textContent=''; });
          th.setAttribute('data-dir', asc?'asc':'desc');
          th.querySelector('.arw').textContent = asc?'▲':'▼';
          var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'));
          function val(tr){
            var td = tr.querySelectorAll('td')[si];
            if(!td) return '';
            var t = td.textContent.replace(/[+%×亿元家本币同业]/g,'').replace(/,/g,'').replace(/^—$/,'').trim();
            var n = parseFloat(t);
            return isNaN(n) ? t.toLowerCase() : n;
          }
          rows.sort(function(a,b){
            var x=val(a), y=val(b);
            if(x==='' ) return 1; if(y==='') return -1;
            if(typeof x==='number' && typeof y==='number') return asc?x-y:y-x;
            return asc ? String(x).localeCompare(String(y),'zh') : String(y).localeCompare(String(x),'zh');
          });
          rows.forEach(function(r){ tbody.appendChild(r); });
        });
      });
    }

    updateHeaderMeta(data.updated);
    initChartZoom();
    if(window.EC) EC.initAll();
    if(item.id === 'equities' && window.initEquityCharts) initEquityCharts();
    if(item.id === 'brandmonth' && window.initBrandCharts) initBrandCharts();
    if(item.id === 'overseas' && window.initOverseasCharts) initOverseasCharts();
    if(window.AUTO_RESEARCH_VIEWS && window.AUTO_RESEARCH_VIEWS.inits && window.AUTO_RESEARCH_VIEWS.inits[item.id]){
      window.AUTO_RESEARCH_VIEWS.inits[item.id]();
    }
    window.scrollTo(0,0);
  }

  /* ---------- 图表缩放 / 平移（滚轮缩放 · 拖动平移 · 双击复位） ---------- */
  var ZMAX = 10;   // 最大放大倍数

  function attachZoom(svg){
    var vb = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    if(vb.length < 4 || !vb[2] || !vb[3]) return;

    var base = {x:vb[0], y:vb[1], w:vb[2], h:vb[3]};
    var cur  = {x:base.x, y:base.y, w:base.w, h:base.h};
    var drag = null;
    var btn  = null;

    var card = svg.parentNode;
    while(card && card.className && card.className.indexOf('card') < 0) card = card.parentNode;

    if(card && card.appendChild){
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'zbtn';
      btn.textContent = '复位';
      btn.addEventListener('click', function(e){ e.stopPropagation(); reset(); });
      card.appendChild(btn);

      var zh = document.createElement('div');
      zh.className = 'zh';
      zh.textContent = '滚轮缩放 · 按住拖动平移 · 双击放大/复位 · 悬停看数值 · 右上 CSV 导出';
      if(svg.nextSibling) card.insertBefore(zh, svg.nextSibling);
      else card.appendChild(zh);
    }

    function clamp(){
      cur.w = Math.min(base.w, Math.max(base.w / ZMAX, cur.w));
      cur.h = cur.w * (base.h / base.w);
      cur.x = Math.min(base.x + base.w - cur.w, Math.max(base.x, cur.x));
      cur.y = Math.min(base.y + base.h - cur.h, Math.max(base.y, cur.y));
    }

    function apply(){
      svg.setAttribute('viewBox', cur.x + ' ' + cur.y + ' ' + cur.w + ' ' + cur.h);
      var zoomed = cur.w < base.w - 0.5;
      svg.classList.toggle('zoomed', zoomed);
      if(btn) btn.classList.toggle('on', zoomed);
    }

    function reset(){
      cur.x = base.x; cur.y = base.y; cur.w = base.w; cur.h = base.h;
      apply();
    }

    function toUser(cx, cy){
      var r = svg.getBoundingClientRect();
      if(!r.width || !r.height) return {x:cur.x, y:cur.y};
      return {
        x: cur.x + (cx - r.left) * (cur.w / r.width),
        y: cur.y + (cy - r.top)  * (cur.h / r.height)
      };
    }

    /* 滚轮：以光标位置为中心缩放 */
    svg.addEventListener('wheel', function(e){
      if(!e.deltaY) return;
      e.preventDefault();
      var p  = toUser(e.clientX, e.clientY);
      var f  = e.deltaY > 0 ? 1.15 : 1 / 1.15;
      var nw = cur.w * f;
      var k  = nw / cur.w;
      cur.x = p.x - (p.x - cur.x) * k;
      cur.y = p.y - (p.y - cur.y) * k;
      cur.w = nw;
      clamp(); apply();
    }, {passive:false});

    /* 拖动：仅在已放大的状态下平移 */
    svg.addEventListener('pointerdown', function(e){
      if(cur.w >= base.w - 0.5) return;
      drag = {cx:e.clientX, cy:e.clientY, x:cur.x, y:cur.y};
      if(svg.setPointerCapture){ try{ svg.setPointerCapture(e.pointerId); }catch(_){} }
      svg.classList.add('dragging');
      e.preventDefault();
    });

    svg.addEventListener('pointermove', function(e){
      if(!drag) return;
      var r = svg.getBoundingClientRect();
      if(!r.width || !r.height) return;
      cur.x = drag.x - (e.clientX - drag.cx) * (cur.w / r.width);
      cur.y = drag.y - (e.clientY - drag.cy) * (cur.h / r.height);
      clamp(); apply();
    });

    function endDrag(){
      if(!drag) return;
      drag = null;
      svg.classList.remove('dragging');
    }
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);
    svg.addEventListener('pointerleave', endDrag);

    /* 双击：未放大 → 以点击点为中心放大 2.5 倍；已放大 → 复位 */
    svg.addEventListener('dblclick', function(e){
      e.preventDefault();
      if(cur.w < base.w - 0.5){ reset(); return; }
      var p = toUser(e.clientX, e.clientY);
      var nw = base.w / 2.5;
      var nh = nw * (base.h / base.w);
      cur.w = nw; cur.h = nh;
      cur.x = p.x - nw / 2; cur.y = p.y - nh / 2;
      clamp(); apply();
    });

    apply();
  }

  function initChartZoom(){
    var list = document.querySelectorAll('.card svg');
    for(var i = 0; i < list.length; i++) attachZoom(list[i]);
  }

  /* ---------- 图表悬停提示 + CSV 导出 ---------- */
  var charttip = null;
  function ensureTip(){
    if(charttip) return charttip;
    charttip = document.createElement('div');
    charttip.id = 'charttip';
    charttip.style.cssText = 'position:fixed;z-index:99;pointer-events:none;display:none;'
      + 'background:rgba(21,26,33,.94);color:#fff;font-size:11.5px;line-height:1.55;'
      + 'padding:6px 10px;border-radius:7px;box-shadow:0 4px 14px rgba(16,24,40,.28);'
      + 'max-width:320px;white-space:pre-wrap;font-variant-numeric:tabular-nums;';
    document.body.appendChild(charttip);
    return charttip;
  }
  function tipShow(text, cx, cy){
    var t = ensureTip();
    t.textContent = text;
    t.style.display = 'block';
    var w = t.offsetWidth, h = t.offsetHeight;
    var x = Math.min(cx + 14, window.innerWidth - w - 8);
    var y = cy - h - 10;
    if(y < 8) y = cy + 16;
    t.style.left = Math.max(8, x) + 'px';
    t.style.top = y + 'px';
  }
  function tipHide(){ if(charttip) charttip.style.display = 'none'; }

  /* 从 title 文本解析 [标签, 数值, 单位]（分隔符：全角空格/空格） */
  function parseTitle(txt){
    txt = String(txt).replace(/\s+/g, ' ').trim();
    var parts = txt.split(/[\u3000 ]+/);
    if(parts.length >= 2){
      var label = parts.slice(0, parts.length - 1).join(' ');
      var valTok = parts[parts.length - 1];
      return [label, valTok];
    }
    return [txt, ''];
  }
  function csvEsc(v){
    v = String(v);
    return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function downloadCSV(name, rows){
    var csv = '\ufeff' + rows.map(function(r){ return r.map(csvEsc).join(','); }).join('\r\n');
    var blob = new Blob([csv], {type:'text/csv;charset=utf-8'});
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 400);
  }

  function initChartExtras(){
    var cards = document.querySelectorAll('.card');
    for(var ci = 0; ci < cards.length; ci++){
      (function(card){
        if(card.querySelector('.csvbtn')) return;
        var svgs = card.querySelectorAll('svg');
        if(!svgs.length) return;
        var t = card.querySelector('.card-t');
        var title = t ? t.textContent : 'chart';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'csvbtn';
        btn.textContent = 'CSV';
        btn.title = '导出本图数据为 CSV';
        btn.addEventListener('click', function(e){
          e.stopPropagation();
          var rows = [[title]];
          svgs.forEach(function(svg){
            svg.querySelectorAll('title').forEach(function(tl){
              var p = parseTitle(tl.textContent);
              rows.push(p);
            });
          });
          if(rows.length <= 1){ rows = [[title], ['无数据点']]; }
          var fname = 'auto-' + (window.__pageId || 'page') + '-' + title.replace(/[\s·/]/g, '_') + '.csv';
          downloadCSV(fname, rows);
        });
        var hd = card.querySelector('.card-hd');
        if(hd) hd.appendChild(btn); else card.appendChild(btn);
      })(cards[ci]);
    }

    /* 悬停提示：事件委托，svg 内任意含 <title> 的元素 */
    if(!window.__tipBound){
      window.__tipBound = true;
      document.addEventListener('mouseover', function(e){
        var tEl = e.target.closest && e.target.closest('svg title');
        if(tEl && tEl.parentNode && tEl.parentNode.closest && tEl.parentNode.closest('.card')){
          tipShow(tEl.textContent, e.clientX, e.clientY);
        }
      });
      document.addEventListener('mousemove', function(e){
        if(charttip && charttip.style.display === 'block'){
          var tEl = e.target.closest && e.target.closest('svg title');
          if(tEl) tipShow(tEl.textContent, e.clientX, e.clientY);
          else tipHide();
        }
      });
      document.addEventListener('mouseout', function(e){
        var tEl = e.target.closest && e.target.closest('svg title');
        if(tEl) tipHide();
      });
    }
  }

  /* ---------- 顶部导航（ETF 风格） ---------- */
  function buildNav(){
    var C = window.CATALOG;
    document.title = '汽车行业投资研究终端 · Auto Equity Research Desk';
    var items = C.groups[0].items;
    var html = '';
    items.forEach(function(it){
      html += '<a class="item" data-id="' + it.id + '" href="#/' + it.id + '">'
           +    '<span class="nm">' + it.name + '</span>'
           +  '</a>';
    });
    document.getElementById('nav').innerHTML = html;
  }

  /* ---------- 页头数据时刻 + 下次更新预计时间 ---------- */
  function nextDaily0444(now){
    var d = new Date(now.getTime());
    d.setHours(4, 44, 0, 0);
    if(d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
    function p(n){ return (n<10?'0':'')+n; }
    return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes());
  }

  function updateHeaderMeta(updated){
    var el = document.getElementById('hdmeta');
    if(!el) return;
    var latest = updated || '—';
    var next = nextDaily0444(new Date());
    el.innerHTML = '最新数据 <b>' + latest + '</b> · 预计下次更新 <b>' + next + '</b>（北京时间，每天 04:44）';
  }

  function findItem(id){
    var C = window.CATALOG;
    for(var i=0;i<C.groups.length;i++){
      var g = C.groups[i];
      for(var j=0;j<g.items.length;j++){
        if(g.items[j].id === id) return {group:g, item:g.items[j]};
      }
    }
    return null;
  }

  function route(){
    var id = (location.hash || '').replace(/^#\/?/, '');
    var hit = findItem(id) || findItem(window.CATALOG.groups[0].items[0].id);
    if(!hit) return;

    var links = document.querySelectorAll('.item');
    for(var i=0;i<links.length;i++){
      links[i].classList.toggle('on', links[i].getAttribute('data-id') === hit.item.id);
    }
    renderItem(hit.group, hit.item);
  }

  buildNav();
  window.addEventListener('hashchange', route);
  route();
})();
