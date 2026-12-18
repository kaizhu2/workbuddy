/* ============================================================
   P0 + P1 新增投研视图模块（挂载到 window.AUTO_RESEARCH_VIEWS）
   包含：
     1. pricebattery —— 价格战先行指标（VIA/PPI/降价）+ CABIA 动力电池供需 + SAMR 召回
     2. trading      —— 筹码与交易共振（港股通南向 + SFC 空头/DTC 轧空 + A/H 溢价分位 + 5年股价分位）
     3. globalpeers  —— 全球 9 大外资车企 vs 中国 6 强实时对标 + 海关 HS 8703 出口均价量价矩阵
   ============================================================ */
(function () {
  var UP = '#12874a', DN = '#c8362b', BL = '#2b5f8a', GD = '#b07d1e', PU = '#635398', GY = '#6b7580';

  function fx(n, d) {
    if (n == null || isNaN(n)) return '—';
    return Number(n).toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function pct(n, d) {
    if (n == null || isNaN(n)) return '—';
    var v = Number(n);
    return (v > 0 ? '+' : '') + v.toFixed(d == null ? 1 : d) + '%';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function ecBox(id, title, sub, note, h) {
    return '<div class="card">'
      + '<div class="card-hd"><div><div class="card-t">' + title + '</div>'
      + (sub ? '<div class="card-sub">' + sub + '</div>' : '')
      + '</div><button type="button" class="csvbtn" title="导出本图数据为 CSV">CSV</button></div>'
      + '<div class="ec-box" id="ec-' + id + '" style="height:' + (h || 320) + 'px"></div>'
      + (note ? '<div class="card-note">' + note + '</div>' : '')
      + '</div>';
  }

  /* ============================================================
     1. 价格与电池页（pricebattery）
     ============================================================ */
  function pbAdapter() {
    var D = window.PRICE_BATTERY_DATA;
    if (!D || !D.price_monthly) return null;
    return {
      custom: true,
      count: D.price_monthly.length,
      range: D.price_monthly[0].m + ' → ' + D.price_monthly[D.price_monthly.length - 1].m,
      updated: D.meta.generated_at,
      summary: 'VIA ' + D.meta.summary.via_last + '% · 电池装车 ' + D.meta.summary.bat_inst_m + 'GWh'
    };
  }

  function pbView() {
    var D = window.PRICE_BATTERY_DATA;
    if (!D) return '<p>价格与电池数据未生成。</p>';
    var M = D.meta, SM = M.summary || {}, PM = D.price_monthly || [], CU = D.capacity_util || [],
        PS = D.price_segments || [], CB = D.cabia_monthly || [], MK = D.cabia_makers || [], RC = D.samr_recalls || [];

    if (window.EC) {
      /* 图1：CADA 预警指数 VIA vs 汽车制造业 PPI 同比 */
      EC.reg('pb-via-ppi', function () {
        var ms = PM.map(function (r) { return r.m.slice(2); });
        return {
          animationDuration: 600,
          legend: EC.legend(['CADA 库存预警指数 VIA (%, 左轴)', '汽车制造业 PPI 同比 (%, 右轴)']),
          grid: { left: 46, right: 48, top: 46, bottom: 26 },
          tooltip: EC.tipAxis(),
          xAxis: EC.ax({ type: 'category', data: ms, splitLine: { show: false } }),
          yAxis: [
            EC.ax({ type: 'value', name: 'VIA %', min: 40, max: 75 }),
            EC.ax({ type: 'value', name: 'PPI %', min: -4, max: 1, splitLine: { show: false } })
          ],
          series: [
            { name: 'CADA 库存预警指数 VIA (%, 左轴)', type: 'line', yAxisIndex: 0, symbolSize: 4,
              lineStyle: { width: 2.3, color: DN }, itemStyle: { color: DN }, areaStyle: { color: 'rgba(200,54,43,.08)' },
              data: PM.map(function (r) { return r.via; }),
              markLine: { silent: true, symbol: 'none', lineStyle: { type: 'dashed', color: '#9aa3ad' },
                label: { formatter: '荣枯线 50%', fontSize: 10, color: GY }, data: [{ yAxis: 50 }] } },
            { name: '汽车制造业 PPI 同比 (%, 右轴)', type: 'bar', yAxisIndex: 1, barMaxWidth: 12,
              itemStyle: { color: 'rgba(43,95,138,.45)', borderRadius: [0, 0, 3, 3] },
              data: PM.map(function (r) { return r.ppi_yoy; }) }
          ]
        };
      }, [['月份', 'VIA预警指数%', '汽车PPI同比%', '库存系数']].concat(
        PM.map(function (r) { return [r.m, r.via, r.ppi_yoy, r.inv_coef == null ? '' : r.inv_coef]; })
      ), 'auto-price-via-ppi.csv');

      /* 图2：月度降价车型数量 & 乘用车均价趋势 */
      EC.reg('pb-cuts', function () {
        var ms = PM.map(function (r) { return r.m.slice(2); });
        return {
          animationDuration: 600,
          legend: EC.legend(['月度官降车型数 (款, 左轴)', '乘用车成交均价 (万元, 右轴)']),
          grid: { left: 44, right: 48, top: 46, bottom: 26 },
          tooltip: EC.tipAxis(),
          xAxis: EC.ax({ type: 'category', data: ms, splitLine: { show: false } }),
          yAxis: [
            EC.ax({ type: 'value', name: '款' }),
            EC.ax({ type: 'value', name: '万元', min: 15, max: 19, splitLine: { show: false } })
          ],
          series: [
            { name: '月度官降车型数 (款, 左轴)', type: 'bar', yAxisIndex: 0, barMaxWidth: 14,
              itemStyle: { color: 'rgba(176,125,30,.62)', borderRadius: [3, 3, 0, 0] },
              data: PM.map(function (r) { return r.cut_n; }) },
            { name: '乘用车成交均价 (万元, 右轴)', type: 'line', yAxisIndex: 1, symbolSize: 4,
              lineStyle: { width: 2.3, color: BL }, itemStyle: { color: BL },
              data: PM.map(function (r) { return r.avg_px; }) }
          ]
        };
      }, [['月份', '降价车型数', '新能源降幅%', '乘用车均价(万)']].concat(
        PM.map(function (r) { return [r.m, r.cut_n, r.nev_cut, r.avg_px]; })
      ), 'auto-price-cuts.csv');

      /* 图3：CABIA 动力电池产量 / 国内装车量 / 出口量 & 铁锂占比 */
      EC.reg('pb-cabia', function () {
        var ms = CB.map(function (r) { return r.m.slice(2); });
        return {
          animationDuration: 600,
          legend: EC.legend(['总产量(动+储,GWh)', '国内动力装车(GWh)', '电池出口(GWh)', '铁锂占比(%,右轴)']),
          grid: { left: 48, right: 48, top: 48, bottom: 26 },
          tooltip: EC.tipAxis(),
          xAxis: EC.ax({ type: 'category', data: ms, splitLine: { show: false } }),
          yAxis: [
            EC.ax({ type: 'value', name: 'GWh' }),
            EC.ax({ type: 'value', name: '铁锂%', min: 70, max: 95, splitLine: { show: false } })
          ],
          series: [
            { name: '总产量(动+储,GWh)', type: 'bar', barMaxWidth: 13, itemStyle: { color: 'rgba(43,95,138,.28)', borderRadius: [3, 3, 0, 0] }, data: CB.map(function (r) { return r.prod; }) },
            { name: '国内动力装车(GWh)', type: 'bar', barMaxWidth: 13, itemStyle: { color: UP, borderRadius: [3, 3, 0, 0] }, data: CB.map(function (r) { return r.inst; }) },
            { name: '电池出口(GWh)', type: 'line', symbolSize: 4, lineStyle: { width: 2, color: GD }, itemStyle: { color: GD }, data: CB.map(function (r) { return r.exp; }) },
            { name: '铁锂占比(%,右轴)', type: 'line', yAxisIndex: 1, symbolSize: 5, lineStyle: { width: 2.3, color: PU }, itemStyle: { color: PU }, data: CB.map(function (r) { return r.lfp_pct; }) }
          ]
        };
      }, [['月份', '产量GWh', '装车GWh', '出口GWh', '铁锂占比%', '单车带电kWh']].concat(
        CB.map(function (r) { return [r.m, r.prod, r.inst, r.exp, r.lfp_pct, r.kwh_car]; })
      ), 'auto-cabia-battery.csv');

      /* 图4：TOP8 动力电池厂装车市占率 + 汽车产能利用率 */
      EC.reg('pb-makers', function () {
        var names = MK.map(function (r) { return r.name; }).reverse();
        return {
          animationDuration: 600,
          grid: { left: 16, right: 56, top: 22, bottom: 24, containLabel: true },
          tooltip: EC.tipItem(function (p) {
            var r = MK[MK.length - 1 - p.dataIndex];
            return '<b>#' + r.rank + ' ' + r.name + '</b><br>2026 1-11月装车：<b>' + fx(r.gwh, 1) + ' GWh</b>（份额 <b>' + fx(r.share, 1) + '%</b>）'
              + '<br>路线：' + esc(r.tech) + '<br>核心绑定车企：' + esc(r.oems);
          }),
          xAxis: EC.ax({ type: 'value', axisLabel: { formatter: '{value}%' } }),
          yAxis: EC.ax({ type: 'category', data: names, splitLine: { show: false } }),
          series: [{
            type: 'bar', barMaxWidth: 18,
            data: MK.map(function (r, i) {
              return { value: r.share, itemStyle: { color: i === 0 ? BL : (i === 1 ? UP : '#7d9cb8'), borderRadius: [0, 4, 4, 0] } };
            }).reverse(),
            label: { show: true, position: 'right', fontSize: 10.5, color: '#3d4750', formatter: '{c}%' }
          }]
        };
      }, [['排名', '电池厂', '份额%', '装车GWh', '绑定车企']].concat(
        MK.map(function (r) { return [r.rank, r.name, r.share, r.gwh, r.oems]; })
      ), 'auto-cabia-makers.csv');
    }

    var banner = '<div class="mktview-wrap"><div class="mktview">'
      + '<div class="mv-hd">价格战先行指标 × 动力电池供需 × 质量召回 · 核心解读 <span>截至 ' + esc(M.asof) + '</span></div>'
      + '<div style="padding:14px 16px;font-size:12.6px;line-height:1.78;color:#3d4750">' + esc(M.core_takeaway).replace(/\*\*(.*?)\*\*/g, '<b>$1</b>') + '</div>'
      + '</div></div>';

    var kpis = '<div class="ov-kpis">'
      + '<div><span>CADA 库存预警指数 (VIA)</span><b style="color:' + DN + '">' + fx(SM.via_last, 1) + '%</b>'
      +   '<span>环比 ' + pct(SM.via_mom, 1) + ' · 远超 50% 荣枯线</span></div>'
      + '<div><span>汽车制造业 PPI / 产能利用率</span><b style="font-size:17px">' + pct(SM.ppi_last, 1) + ' / ' + fx(SM.cap_util_last, 1) + '%</b>'
      +   '<span>出厂价仍处负区间 · 产能利用偏低</span></div>'
      + '<div><span>11月动力电池装车 / 铁锂占比</span><b style="color:' + UP + '">' + fx(SM.bat_inst_m, 1) + ' GWh</b>'
      +   '<span>铁锂占比飙至 <b>' + fx(SM.lfp_pct_m, 1) + '%</b> · 单车带电 ' + fx(SM.kwh_car_m, 1) + ' kWh</span></div>'
      + '<div><span>2026 1-11月电池出口 / CR2集中度</span><b>' + fx(SM.ytd_exp, 1) + ' GWh</b>'
      +   '<span>宁德+比亚迪 CR2 达 <b>' + fx(SM.cr2_share, 1) + '%</b></span></div>'
      + '</div>';

    var charts1 = '<div class="charts">'
      + ecBox('pb-via-ppi', '一、经销商库存预警指数 (VIA) vs 汽车制造业 PPI 同比', 'CADA 月报 + 国家统计局（2024-01 → 2026-11）',
          'VIA 升至 68.2% 显示经销商亏损面与库存压力创近两年新高，通常领先 1 个季度触发厂商渠道返利，压制短期毛利率。', 330)
      + ecBox('pb-cuts', '月度官降车型规模与乘用车成交均价', '乘联分会崔东树监测（2024-01 → 2026-11）',
          '官方直降车型数已从 2024 年 3 月峰值 46 款收敛至 10–12 款，价格战正转为金融免息、置换补贴与智驾权益战。', 330)
      + '</div>';

    var segTbl = '<div class="ar-panel"><div class="ar-panel-hd"><div><h2>2026 年分价格段需求分化与新能源渗透率</h2>'
      + '<div class="ar-panel-sub">比例式以旧换新下，15–30 万元中高端展现出显著抗跌性，10 万元以下入门级剧烈萎缩</div></div></div>'
      + '<div class="tbl-wrap ar-tbl-wrap"><table><thead><tr>'
      + '<th class="rowh">价格段</th><th>市场份额</th><th>2026 同比</th><th>新能源渗透率</th><th>景气定调</th><th style="text-align:left">核心竞争格局与政策传导</th>'
      + '</tr></thead><tbody>'
      + PS.map(function (r) {
          return '<tr><td class="rowh"><b>' + esc(r.seg) + '</b></td><td>' + fx(r.share, 1) + '%</td>'
            + '<td class="down"><b>' + pct(r.yoy, 1) + '</b></td><td class="up">' + fx(r.nev_pen, 1) + '%</td>'
            + '<td><span class="ar-rbadge ar-r-' + (r.yoy > -15 ? 'blue' : 'avoid') + '">' + esc(r.trend) + '</span></td>'
            + '<td class="ar-wrap-cell">' + esc(r.note) + '</td></tr>';
        }).join('')
      + '</tbody></table></div></div>';

    var charts2 = '<div class="charts" style="margin-top:16px">'
      + ecBox('pb-cabia', '二、CABIA 动力/储能电池产装出口与磷酸铁锂占比', '2025-01 → 2026-11 · 1-11月累计产量 2,341.8 GWh (+59.4%) / 装车 798.9 GWh (+19.0%)',
          '储能爆发拉动总产量远超动力装车，电池厂高稼动率制约电芯再度暴跌，磷酸铁锂以 88.2% 份额彻底确立统治地位。', 340)
      + ecBox('pb-makers', '2026 年 1–11 月国内动力电池装车 TOP8 格局', 'CABIA 口径 · 宁德时代(44.8%) + 比亚迪弗迪(21.8%) CR2 合计 66.6%',
          '悬停查看各电池厂核心绑定的上市整车厂。GB 38031-2025 强标下，二三线电池厂份额进一步向头部集中。', 340)
      + '</div>';

    var recTbl = '<div class="ar-panel"><div class="ar-panel-hd"><div><h2>三、国家市场监管总局（SAMR）2026 重点汽车召回监测</h2>'
      + '<div class="ar-panel-sub">区分「低成本 OTA 召回」与「高质保计提硬件更换」，提前预警单季毛利与品牌口碑冲击</div></div></div>'
      + '<div class="tbl-wrap ar-tbl-wrap"><table><thead><tr>'
      + '<th class="rowh">备案时间</th><th style="text-align:left">涉及车企 / 代码</th><th style="text-align:left">涉及车型</th><th>规模(万辆)</th>'
      + '<th style="text-align:left">整改方式</th><th>影响评级</th><th style="text-align:left;min-width:220px">缺陷说明与财务冲击评估</th>'
      + '</tr></thead><tbody>'
      + RC.map(function (r) {
          var sc = r.severity.indexOf('高') >= 0 ? 'avoid' : (r.severity.indexOf('低') >= 0 ? 'buy' : 'hold');
          return '<tr><td class="rowh"><b>' + esc(r.date) + '</b></td>'
            + '<td style="text-align:left"><b>' + esc(r.oem) + '</b><div class="ar-co-role">' + esc(r.code) + '</div></td>'
            + '<td style="text-align:left">' + esc(r.models) + '</td>'
            + '<td><b>' + fx(r.units_wan, 1) + '</b></td>'
            + '<td style="text-align:left">' + esc(r.fix_type) + '</td>'
            + '<td><span class="ar-rbadge ar-r-' + sc + '">' + esc(r.severity) + '</span></td>'
            + '<td class="ar-wrap-cell"><b>' + esc(r.issue) + '</b><br>' + esc(r.fin_impact) + '</td></tr>';
        }).join('')
      + '</tbody></table></div></div>';

    return banner + kpis + charts1 + segTbl + charts2 + recTbl;
  }

  /* ============================================================
     2. 筹码与交易页（trading）
     ============================================================ */
  function trAdapter() {
    var D = window.TRADING_DATA;
    if (!D || !D.stocks) return null;
    return {
      custom: true,
      count: D.stocks.length,
      range: D.meta.hkc_range || '最新',
      updated: D.meta.generated_at,
      summary: '5年低位 ' + D.meta.summary.low5y_cnt + ' 只 · 高空头 ' + D.meta.summary.squeeze_cnt + ' 只'
    };
  }

  function trView() {
    var D = window.TRADING_DATA;
    if (!D || !D.stocks) return '<p>交易面与筹码数据未生成。</p>';
    var M = D.meta, SM = M.summary || {}, S = D.stocks, AH = D.ah_history || [];

    if (window.EC) {
      /* 图1：港股汽车空头拥挤度（SI%）vs 回补天数（DTC）轧空雷达 */
      EC.reg('tr-squeeze', function () {
        var pts = S.filter(function (r) { return r.si_pct != null && r.dtc != null; }).map(function (r) {
          return {
            name: r.co.replace('（汽车分部）', '').replace('-W', '').replace('-SW', ''),
            value: [r.si_pct, r.dtc, r.si_hkd || 1],
            symbolSize: Math.max(14, Math.min(42, Math.sqrt(r.si_hkd || 1) * 3.0)),
            raw: r
          };
        });
        return {
          animationDuration: 600,
          grid: { left: 48, right: 26, top: 36, bottom: 42 },
          tooltip: EC.tipItem(function (p) {
            var r = p.data.raw;
            return '<b>' + r.co + '</b> (' + r.code + ')'
              + '<br>未平仓空头占比 (SI%)：<b>' + fx(r.si_pct, 2) + '%</b>（市值 ' + fx(r.si_hkd, 1) + ' 亿港元）'
              + '<br>估算回补天数 (DTC)：<b>' + fx(r.dtc, 1) + ' 天</b> ｜ 空头周变：' + pct(r.si_wow, 1)
              + '<br>近 5 日卖空成交比：' + (r.short_ratio_5d != null ? fx(r.short_ratio_5d, 1) + '%' : '—')
              + '<br>南向 10 日净买入：' + (r.sb_net_10d != null ? (r.sb_net_10d >= 0 ? '+' : '') + fx(r.sb_net_10d, 2) + ' 亿港元' : '—');
          }),
          xAxis: EC.ax({ type: 'value', name: 'SFC 未平仓空头占总股本比 SI (%)', nameLocation: 'middle', nameGap: 26, min: 0, max: 11 }),
          yAxis: EC.ax({ type: 'value', name: '空头回补天数 DTC (天)', min: 0, max: 32 }),
          series: [{
            type: 'scatter', data: pts, labelLayout: { moveOverlap: 'shiftY' },
            itemStyle: {
              color: function (p) {
                var r = p.data.raw;
                return r.si_pct >= 7 ? DN : (r.si_pct >= 4 ? GD : BL);
              },
              opacity: 0.85, borderColor: '#fff', borderWidth: 1.5
            },
            label: { show: true, position: 'top', fontSize: 10.5, color: '#2b3440', formatter: '{b}' },
            markLine: {
              silent: true, symbol: 'none', lineStyle: { type: 'dashed', color: '#c4ccd6' },
              data: [{ xAxis: 7, name: '高空头线(7%)' }, { yAxis: 10, name: '高DTC(10天)' }]
            }
          }]
        };
      }, [['公司', '代码', 'SI%', '空头市值(亿HKD)', 'DTC(天)', '空头周变%']].concat(
        S.filter(function (r) { return r.si_pct != null; }).map(function (r) { return [r.co, r.code, r.si_pct, r.si_hkd, r.dtc, r.si_wow]; })
      ), 'auto-short-squeeze.csv');

      /* 图2：比亚迪 / 长城 / 广汽 A/H 溢价 4 年历史曲线 */
      EC.reg('tr-ah-hist', function () {
        var colors = { '01211': UP, '02333': BL, '02238': DN };
        var dateSet = {};
        AH.forEach(function (a) { (a.series || []).forEach(function (pt) { dateSet[pt[0]] = 1; }); });
        var dates = Object.keys(dateSet).sort();
        var series = AH.map(function (a) {
          var mp = {};
          (a.series || []).forEach(function (pt) { mp[pt[0]] = pt[1]; });
          return {
            name: a.name + ' (' + a.hk_code + ' · 最新 +' + fx(a.latest_prem, 0) + '%)',
            type: 'line', symbol: 'none', connectNulls: true,
            lineStyle: { width: 2.2, color: colors[a.hk_code] || GD },
            itemStyle: { color: colors[a.hk_code] || GD },
            data: dates.map(function (d) { return mp[d] != null ? mp[d] : null; })
          };
        });
        return {
          animationDuration: 600,
          legend: EC.legend(series.map(function (s) { return s.name; })),
          grid: { left: 48, right: 24, top: 58, bottom: 26 },
          tooltip: EC.tipAxis(),
          xAxis: EC.ax({ type: 'category', data: dates.map(function (d) { return d.slice(2); }), splitLine: { show: false } }),
          yAxis: EC.ax({ type: 'value', name: 'A/H 溢价 %', axisLabel: { formatter: '{value}%' } }),
          series: series
        };
      }, [['日期'].concat(AH.map(function (a) { return a.name + '溢价%'; }))], 'auto-ah-premium-hist.csv');

      /* 图3：全池 21 只股票近 5 年价格历史分位横条图 */
      EC.reg('tr-5y-band', function () {
        var arr = S.filter(function (r) { return r.pct_5y != null; }).slice().sort(function (a, b) { return a.pct_5y - b.pct_5y; });
        var names = arr.map(function (r) {
          return r.co.replace('（汽车分部）', '') + (r.mkt === 'HK' && (r.co === '长城汽车' || r.co === '广汽集团' || r.co === '比亚迪股份') ? '(H)' : (r.mkt === 'A' && (r.co === '长城汽车' || r.co === '广汽集团' || r.co === '比亚迪') ? '(A)' : ''));
        }).reverse();
        return {
          animationDuration: 600,
          grid: { left: 16, right: 56, top: 22, bottom: 24, containLabel: true },
          tooltip: EC.tipItem(function (p) {
            var r = arr[arr.length - 1 - p.dataIndex];
            return '<b>' + r.co + '</b> (' + r.code + ')<br>5年价格分位：<b>' + fx(r.pct_5y, 1) + '%</b>'
              + '<br>5年区间：' + fx(r.lo_5y, 2) + ' ~ ' + fx(r.hi_5y, 2) + '（现价 ' + fx(r.px, 2) + '，距高点 ' + pct(r.dd_hi, 1) + '）';
          }),
          xAxis: EC.ax({ type: 'value', max: 100, axisLabel: { formatter: '{value}%' } }),
          yAxis: EC.ax({ type: 'category', data: names, splitLine: { show: false } }),
          series: [{
            type: 'bar', barMaxWidth: 13,
            data: arr.map(function (r) {
              return { value: r.pct_5y, itemStyle: { color: r.pct_5y <= 25 ? UP : (r.pct_5y <= 55 ? BL : GD), borderRadius: [0, 3, 3, 0] } };
            }).reverse(),
            label: { show: true, position: 'right', fontSize: 10, color: '#3d4750', formatter: '{c}%' },
            markLine: { silent: true, symbol: 'none', lineStyle: { type: 'dashed', color: '#c4ccd6' }, data: [{ xAxis: 30 }] }
          }]
        };
      }, [['公司', '代码', '5年分位%', '现价', '5年低点', '5年高点', '距高点回撤%']].concat(
        S.map(function (r) { return [r.co, r.code, r.pct_5y, r.px, r.lo_5y, r.hi_5y, r.dd_hi]; })
      ), 'auto-5y-price-band.csv');
    }

    var banner = '<div class="mktview-wrap"><div class="mktview">'
      + '<div class="mv-hd">交易面与筹码共振 · 站内跨模块实时联动 <span>港股通 ' + esc(M.hkc_range) + ' · SFC 空头截至 ' + esc(M.short_si_asof || '—') + '</span></div>'
      + '<div style="padding:14px 16px;font-size:12.6px;line-height:1.78;color:#3d4750">' + esc(M.core_takeaway) + '</div>'
      + '</div></div>';

    var kpis = '<div class="ov-kpis">'
      + '<div><span>近 5 年价格 ≤30% 极低位标的</span><b style="color:' + UP + '">' + SM.low5y_cnt + ' <i>/ ' + SM.n_stocks + ' 只</i></b><span>绝大多数汽车股已处 5 年底部区间</span></div>'
      + '<div><span>高空头轧空候选（SI ≥ 7%）</span><b style="color:' + DN + '">' + SM.squeeze_cnt + ' <i>只</i></b><span>' + esc(SM.squeeze_names) + '</span></div>'
      + '<div><span>港股通近 10 交易日净流动</span><b class="' + ((SM.sb_net_10d_tot || 0) >= 0 ? 'up' : 'down') + '">' + ((SM.sb_net_10d_tot || 0) >= 0 ? '+' : '') + fx(SM.sb_net_10d_tot, 1) + ' <i>亿港元</i></b><span>资金结构化聚焦吉利/比亚迪H</span></div>'
      + '<div><span>比亚迪 / 长城 / 广汽 A/H 溢价</span><b style="font-size:15px">+50% / +139% / +170%</b><span>A/H 价差高企 · 买 H 弃 A 胜率极高</span></div>'
      + '</div>';

    var charts = '<div class="charts">'
      + ecBox('tr-squeeze', '一、港股汽车「未平仓空头 SI% × 回补天数 DTC」轧空雷达', '气泡大小 = 空头市值（亿港元）· 右上象限为高轧空博弈区',
          '零跑（SI 9.56% / DTC 15.4 天）、小鹏（9.21% / 11.1 天）、理想（7.20% 且空头单周大降 14.4% 开始平仓）空头极度拥挤。', 340)
      + ecBox('tr-ah-hist', '二、比亚迪 / 长城 / 广汽 A/H 溢价 4 年历史走势', '联动站内 AHPremium（2023-01 → 2026-12）',
          '比亚迪 A/H 溢价维持 +50%、长城 +139%、广汽 +170%，跨市场配置港股具备显著安全边际。', 340)
      + '<div class="card card-wide"><div class="card-hd"><div><div class="card-t">三、全部 21 只核心标的近 5 年价格历史分位（0% = 5年最低，100% = 5年最高）</div>'
      + '<div class="card-sub">Yahoo Finance 5 年周线实时计算 · 虚线为 30% 底部安全分位线</div></div><button type="button" class="csvbtn">CSV</button></div>'
      + '<div class="ec-box" id="ec-tr-5y-band" style="height:440px"></div></div>'
      + '</div>';

    var tbl = '<div class="ar-panel"><div class="ar-panel-hd"><div><h2>全池 21 只标的交易面、南向资金与空头拥挤度全表</h2>'
      + '<div class="ar-panel-sub">筹码共振分直接作为 S6（10% 权重）接入首页「投资策略」评级引擎</div></div></div>'
      + '<div class="tbl-wrap ar-tbl-wrap"><table><thead><tr>'
      + '<th class="rowh">公司</th><th style="text-align:left">代码</th><th>筹码分</th><th>5年价格分位</th><th>距5年高点</th>'
      + '<th>南向持股%</th><th>10日净买<span class="u">亿HKD</span></th><th>空头SI%</th><th>空头周变%</th><th>5日卖空比%</th><th>DTC<span class="u">天</span></th><th>AH溢价%</th>'
      + '<th style="text-align:left;min-width:190px">交易面核心信号</th>'
      + '</tr></thead><tbody>'
      + S.map(function (r) {
          return '<tr><td class="rowh"><b>' + esc(r.co) + '</b></td>'
            + '<td style="text-align:left">' + esc(r.code) + '</td>'
            + '<td><b>' + fx(r.t_score, 1) + '</b></td>'
            + '<td class="' + (r.pct_5y != null && r.pct_5y <= 25 ? 'up' : '') + '">' + (r.pct_5y != null ? fx(r.pct_5y, 1) + '%' : '—') + '</td>'
            + '<td class="down">' + (r.dd_hi != null ? pct(r.dd_hi, 1) : '—') + '</td>'
            + '<td>' + (r.sb_ratio != null ? fx(r.sb_ratio, 2) + '%' : '—') + '</td>'
            + '<td class="' + (r.sb_net_10d != null ? (r.sb_net_10d >= 0 ? 'up' : 'down') : '') + '">' + (r.sb_net_10d != null ? (r.sb_net_10d >= 0 ? '+' : '') + fx(r.sb_net_10d, 2) : '—') + '</td>'
            + '<td class="' + (r.si_pct != null && r.si_pct >= 7 ? 'down' : '') + '"><b>' + (r.si_pct != null ? fx(r.si_pct, 2) + '%' : '—') + '</b></td>'
            + '<td class="' + (r.si_wow != null ? (r.si_wow < 0 ? 'up' : 'down') : '') + '">' + (r.si_wow != null ? pct(r.si_wow, 1) : '—') + '</td>'
            + '<td>' + (r.short_ratio_5d != null ? fx(r.short_ratio_5d, 1) + '%' : '—') + '</td>'
            + '<td>' + (r.dtc != null ? fx(r.dtc, 1) : '—') + '</td>'
            + '<td>' + (r.ah_prem != null ? '+' + fx(r.ah_prem, 1) + '%' : '—') + '</td>'
            + '<td class="ar-wrap-cell">' + esc(r.signal) + '</td></tr>';
        }).join('')
      + '</tbody></table></div></div>';

    return banner + kpis + charts + tbl;
  }

  /* ============================================================
     3. 全球对标·海关页（globalpeers）
     ============================================================ */
  function gpAdapter() {
    var D = window.GLOBAL_PEERS_DATA;
    if (!D || !D.peers) return null;
    return {
      custom: true,
      count: D.peers.length,
      range: '2020 → 2026',
      updated: D.meta.generated_at,
      summary: '全球对标 ' + D.peers.length + ' 家 · 出口首破千万辆 ($1.74万/辆)'
    };
  }

  function gpView() {
    var D = window.GLOBAL_PEERS_DATA;
    if (!D || !D.peers) return '<p>全球对标数据未生成。</p>';
    var M = D.meta, B = M.bench || {}, CL = M.customs_latest || {}, P = D.peers, CA = D.customs_annual || [], CC = D.customs_countries || [];

    if (window.EC) {
      /* 图1：全球整车 ROE vs Forward PE 散点图（剔除 TSLA 173x 极端离群值以免压缩坐标轴，图注单独标明） */
      EC.reg('gp-roe-pe', function () {
        var cnPts = P.filter(function (r) { return r.region === '中国龙头' && r.fpe != null && r.roe != null && r.fpe < 45; }).map(function (r) {
          return { name: r.name, value: [r.fpe, r.roe, r.mcap_usd_b || 20], symbolSize: Math.max(15, Math.min(38, Math.sqrt(r.mcap_usd_b || 15) * 3.5)), raw: r };
        });
        var glPts = P.filter(function (r) { return r.region === '海外巨头' && r.sym !== 'TSLA' && r.fpe != null && r.roe != null; }).map(function (r) {
          return { name: r.name, value: [r.fpe, r.roe, r.mcap_usd_b || 30], symbolSize: Math.max(15, Math.min(40, Math.sqrt(r.mcap_usd_b || 20) * 2.8)), raw: r };
        });
        return {
          animationDuration: 600,
          legend: EC.legend(['中国核心龙头', '海外传统巨头（不含TSLA 173×）']),
          grid: { left: 48, right: 24, top: 44, bottom: 42 },
          tooltip: EC.tipItem(function (p) {
            var r = p.data.raw;
            return '<b>' + r.name + '</b> (' + r.sym + ' · ' + r.country + ')'
              + '<br>Forward PE：<b>' + fx(r.fpe, 1) + '×</b> ｜ ROE：<b>' + fx(r.roe, 1) + '%</b>'
              + '<br>毛利率：' + fx(r.gm, 1) + '% ｜ 营业利润率：' + fx(r.opm, 1) + '% ｜ EV/EBITDA：' + fx(r.ev_ebitda, 1) + '×'
              + '<br>市值：$' + fx(r.mcap_usd_b, 1) + 'B';
          }),
          xAxis: EC.ax({ type: 'value', name: 'Forward / 27E PE (×，越低越便宜)', nameLocation: 'middle', nameGap: 26, min: 0, max: 36 }),
          yAxis: EC.ax({ type: 'value', name: 'ROE (%)', min: -30, max: 25 }),
          series: [
            { name: '中国核心龙头', type: 'scatter', data: cnPts, labelLayout: { hideOverlap: true },
              itemStyle: { color: UP, opacity: 0.88, borderColor: '#fff', borderWidth: 1.5 },
              label: { show: true, position: 'top', fontSize: 10.5, fontWeight: 700, color: '#0e6a3a', formatter: '{b}' } },
            { name: '海外传统巨头（不含TSLA 173×）', type: 'scatter', data: glPts, labelLayout: { hideOverlap: true },
              itemStyle: { color: '#6b7580', opacity: 0.72, borderColor: '#fff', borderWidth: 1.5 },
              label: { show: true, position: 'top', fontSize: 10, color: '#3d4750', formatter: '{b}' } }
          ]
        };
      }, [['公司', '代码', '区域', '市值($B)', 'PE', 'ROE%', '毛利率%', 'EV/EBITDA']].concat(
        P.map(function (r) { return [r.name, r.sym, r.region, r.mcap_usd_b, r.fpe, r.roe, r.gm, r.ev_ebitda]; })
      ), 'auto-global-peers.csv');

      /* 图2：海关中国汽车年度出口量（万辆）与单车美元均价（万美元） */
      EC.reg('gp-cust-yr', function () {
        return {
          animationDuration: 600,
          legend: EC.legend(['整车出口量 (万辆, 左轴)', '单车美元均价 (万美元, 右轴)']),
          grid: { left: 48, right: 50, top: 46, bottom: 28 },
          tooltip: EC.tipAxis(function (ps) {
            var r = CA[ps[0].dataIndex] || {};
            return '<b>' + r.year + '</b><br>出口总量：<b>' + fx(r.vol_wan, 1) + ' 万辆</b>（金额 $' + fx(r.val_usd_b, 1) + ' 亿）'
              + '<br>单车美元均价：<b>$' + fx(r.asp_usd, 2) + ' 万</b> ｜ 新能源占比 ' + fx(r.nev_pct, 1) + '%'
              + '<br><span style="color:#6b7580">' + esc(r.note) + '</span>';
          }),
          xAxis: EC.ax({ type: 'category', data: CA.map(function (r) { return r.year; }), splitLine: { show: false } }),
          yAxis: [
            EC.ax({ type: 'value', name: '万辆' }),
            EC.ax({ type: 'value', name: '万美元', min: 1.2, max: 2.1, splitLine: { show: false } })
          ],
          series: [
            { name: '整车出口量 (万辆, 左轴)', type: 'bar', barMaxWidth: 32,
              itemStyle: { color: BL, borderRadius: [4, 4, 0, 0] },
              label: { show: true, position: 'top', fontSize: 10, color: '#3d4750', formatter: '{c}' },
              data: CA.map(function (r) { return r.vol_wan; }) },
            { name: '单车美元均价 (万美元, 右轴)', type: 'line', yAxisIndex: 1, symbolSize: 6,
              lineStyle: { width: 2.5, color: UP }, itemStyle: { color: UP },
              data: CA.map(function (r) { return r.asp_usd; }) }
          ]
        };
      }, [['年份', '出口万辆', '金额亿美元', '单车美元均价(万)', '新能源占比%']].concat(
        CA.map(function (r) { return [r.year, r.vol_wan, r.val_usd_b, r.asp_usd, r.nev_pct]; })
      ), 'auto-customs-annual.csv');

      /* 图3：TOP12 出口目的国单车美元均价 & BEV/PHEV/ICE 动力结构 */
      EC.reg('gp-cust-ctry', function () {
        var sorted = CC.slice().sort(function (a, b) { return b.asp_usd - a.asp_usd; });
        return {
          animationDuration: 600,
          legend: EC.legend(['单车美元均价 (万美元, 左轴)', '纯电 BEV占比 %', '插混 PHEV占比 %']),
          grid: { left: 46, right: 48, top: 46, bottom: 32 },
          tooltip: EC.tipAxis(),
          xAxis: EC.ax({ type: 'category', data: sorted.map(function (r) { return r.country; }), splitLine: { show: false } }),
          yAxis: [
            EC.ax({ type: 'value', name: '万美元', min: 0, max: 3.0 }),
            EC.ax({ type: 'value', name: '新能源%', min: 0, max: 100, splitLine: { show: false } })
          ],
          series: [
            { name: '单车美元均价 (万美元, 左轴)', type: 'bar', barMaxWidth: 26,
              data: sorted.map(function (r) {
                return { value: r.asp_usd, itemStyle: { color: r.asp_usd >= 2.1 ? UP : (r.asp_usd >= 1.7 ? BL : GD), borderRadius: [4, 4, 0, 0] } };
              }),
              label: { show: true, position: 'insideTop', distance: 6, fontSize: 9.5, color: '#fff', fontWeight: 700, formatter: '${c}' } },
            { name: '纯电 BEV占比 %', type: 'line', yAxisIndex: 1, symbolSize: 5, lineStyle: { width: 2, color: PU }, itemStyle: { color: PU }, data: sorted.map(function (r) { return r.bev_pct; }) },
            { name: '插混 PHEV占比 %', type: 'line', yAxisIndex: 1, symbolSize: 5, lineStyle: { width: 2, color: DN }, itemStyle: { color: DN }, data: sorted.map(function (r) { return r.phev_pct; }) }
          ]
        };
      }, [['目的国', '利润池层级', '前10月出口(万)', '单车均价($万)', 'BEV%', 'PHEV%', 'ICE%']].concat(
        CC.map(function (r) { return [r.country, r.tier, r.exp_10m, r.asp_usd, r.bev_pct, r.phev_pct, r.ice_pct]; })
      ), 'auto-customs-countries.csv');
    }

    var banner = '<div class="mktview-wrap"><div class="mktview">'
      + '<div class="mv-hd">全球整车估值坐标系 × 海关出口量价 · 核心结论 <span>Yahoo Finance 实时对标 + 海关 HS 8703</span></div>'
      + '<div style="padding:14px 16px;font-size:12.6px;line-height:1.78;color:#3d4750">' + esc(M.core_takeaway).replace(/\*\*(.*?)\*\*/g, '<b>$1</b>') + '</div>'
      + '</div></div>';

    var kpis = '<div class="ov-kpis">'
      + '<div><span>中国盈利 4 强均值 (ROE / PE)</span><b style="color:' + UP + '">' + fx(B.cn_top4_roe, 1) + '% / ' + fx(B.cn_top4_fpe, 1) + '×</b><span>平均毛利率 ' + fx(B.cn_top4_gm, 1) + '% · EV/EBITDA ' + fx(B.cn_top4_ev, 1) + '×</span></div>'
      + '<div><span>海外 8 大传统巨头均值</span><b style="color:' + DN + '">' + fx(B.glb8_roe, 1) + '% / ' + fx(B.glb8_fpe, 1) + '×</b><span>Stellantis -26.5% / 福特 -18.4% / 大众 0.4%</span></div>'
      + '<div><span>2026 前 11 月海关出口总量</span><b style="color:' + BL + '">' + fx(CL.vol_wan, 1) + ' <i>万辆</i></b><span>历史上首次突破年度「千万辆」大关</span></div>'
      + '<div><span>海关出口单车美元均价</span><b style="color:' + UP + '">$' + fx(CL.asp_usd, 2) + ' <i>万/辆</i></b><span>约 ¥12.3 万 · 英/比/澳均价超 $2.2 万</span></div>'
      + '</div>';

    var charts = '<div class="charts">'
      + ecBox('gp-roe-pe', '一、全球核心车企「Forward PE × ROE」价值坐标系', '左上象限 = 高 ROE + 低估值黄金区（中国港股 4 强全面占据左上优势位）',
          '注：特斯拉单独按 AI/Robotaxi 逻辑估值（市值 $' + fx(B.tsla_mcap, 0) + 'B / Forward PE ' + fx(B.tsla_fpe, 0) + '×）未绘入散点防压缩坐标，完整数据见下表。', 350)
      + ecBox('gp-cust-yr', '二、海关总署：中国汽车出口量（破千万）与单车美元均价', '2020 → 2026(1-11月) · 高价值新能源推动单车均价止跌回升至 $1.74 万',
          '中国车企出海已摆脱早期低端燃油走量逻辑，2026 年新能源出口占比升至 54.5%，创汇逼近 1,800 亿美元。', 350)
      + '<div class="card card-wide"><div class="card-hd"><div><div class="card-t">三、TOP12 出口目的国单车美元均价与 BEV / PHEV 动力结构（2026 前 10 月）</div>'
      + '<div class="card-sub">绿色柱 = 高单价发达利润池（>$2.1万/辆）· 蓝色 = 规模利润池 · 金色 = 中低端/关税承压市场</div></div><button type="button" class="csvbtn">CSV</button></div>'
      + '<div class="ec-box" id="ec-gp-cust-ctry" style="height:350px"></div></div>'
      + '</div>';

    var peerTbl = '<div class="ar-panel"><div class="ar-panel-hd"><div><h2>全球 15 家主流车企财务质量与估值全景对标（中国 6 强 vs 海外 9 巨头）</h2>'
      + '<div class="ar-panel-sub">市值统一折算亿美元；中国 6 强实时取自站内 equities_data.js，海外 9 巨头实时取自 Yahoo Finance</div></div></div>'
      + '<div class="tbl-wrap ar-tbl-wrap"><table><thead><tr>'
      + '<th class="rowh">公司</th><th style="text-align:left">阵营 / 国家</th><th>市值<span class="u">亿美元</span></th>'
      + '<th>毛利率%</th><th>营业利润率%</th><th>ROE%</th><th>Forward PE</th><th>PB</th><th>EV/EBITDA</th><th>一致空间%</th><th style="text-align:left">核心标签</th>'
      + '</tr></thead><tbody>'
      + P.map(function (r) {
          var isCn = r.region === '中国龙头';
          return '<tr' + (isCn ? ' style="background:#f6fbf8"' : '') + '>'
            + '<td class="rowh"><b>' + esc(r.name) + '</b> <span class="eq-mkt-tag">' + esc(r.sym) + '</span></td>'
            + '<td style="text-align:left"><span class="ar-rbadge ar-r-' + (isCn ? 'buy' : 'blue') + '">' + esc(r.country) + '</span></td>'
            + '<td><b>' + (r.mcap_usd_b != null ? '$' + fx(r.mcap_usd_b, 1) + 'B' : '—') + '</b></td>'
            + '<td class="' + (r.gm != null && r.gm >= 16 ? 'up' : '') + '">' + (r.gm != null ? fx(r.gm, 1) + '%' : '—') + '</td>'
            + '<td class="' + (r.opm != null ? (r.opm >= 5 ? 'up' : (r.opm < 0 ? 'down' : '')) : '') + '">' + (r.opm != null ? fx(r.opm, 1) + '%' : '—') + '</td>'
            + '<td class="' + (r.roe != null ? (r.roe >= 10 ? 'up' : (r.roe < 0 ? 'down' : '')) : '') + '"><b>' + (r.roe != null ? fx(r.roe, 1) + '%' : '—') + '</b></td>'
            + '<td><b>' + (r.fpe != null ? fx(r.fpe, 1) + '×' : '—') + '</b></td>'
            + '<td>' + (r.pb != null ? fx(r.pb, 2) + '×' : '—') + '</td>'
            + '<td>' + (r.ev_ebitda != null ? fx(r.ev_ebitda, 1) + '×' : '—') + '</td>'
            + '<td class="' + (r.upside != null ? (r.upside >= 0 ? 'up' : 'down') : '') + '">' + (r.upside != null ? pct(r.upside, 1) : '—') + '</td>'
            + '<td class="ar-wrap-cell">' + esc(r.tag) + '</td></tr>';
        }).join('')
      + '</tbody></table></div></div>';

    var custTbl = '<div class="ar-panel"><div class="ar-panel-hd"><div><h2>TOP12 出口目的国单车均价与利润池结构明细</h2>'
      + '<div class="ar-panel-sub">揭示哪些海外市场贡献真正的单车超额利润（英国/欧洲插混/澳洲），哪些属于低价走量或高关税承压池</div></div></div>'
      + '<div class="tbl-wrap ar-tbl-wrap"><table><thead><tr>'
      + '<th class="rowh">目的国</th><th>利润池分级</th><th>前10月出口<span class="u">万辆</span></th><th>估算单车均价<span class="u">万美元</span></th>'
      + '<th>纯电 BEV%</th><th>插混 PHEV%</th><th>燃油 ICE%</th><th style="text-align:left;min-width:240px">盈利与结构解读</th>'
      + '</tr></thead><tbody>'
      + CC.map(function (r) {
          var tc = r.tier === '高利润池' ? 'buy' : (r.tier === '壁垒承压池' ? 'avoid' : 'blue');
          return '<tr><td class="rowh"><b>' + esc(r.country) + '</b></td>'
            + '<td><span class="ar-rbadge ar-r-' + tc + '">' + esc(r.tier) + '</span></td>'
            + '<td><b>' + fx(r.exp_10m, 1) + '</b></td>'
            + '<td class="' + (r.asp_usd >= 2.1 ? 'up' : '') + '"><b>$' + fx(r.asp_usd, 2) + 'w</b></td>'
            + '<td>' + r.bev_pct + '%</td><td>' + r.phev_pct + '%</td><td>' + r.ice_pct + '%</td>'
            + '<td class="ar-wrap-cell">' + esc(r.note) + '</td></tr>';
        }).join('')
      + '</tbody></table></div></div>';

    return banner + kpis + charts + peerTbl + custTbl;
  }

  /* 注册到主投研视图容器 */
  window.AUTO_RESEARCH_VIEWS = window.AUTO_RESEARCH_VIEWS || { adapters: {}, charts: {}, inits: {} };
  window.AUTO_RESEARCH_VIEWS.adapters.priceBattery = pbAdapter;
  window.AUTO_RESEARCH_VIEWS.adapters.trading = trAdapter;
  window.AUTO_RESEARCH_VIEWS.adapters.globalPeers = gpAdapter;
  window.AUTO_RESEARCH_VIEWS.charts.pricebattery = pbView;
  window.AUTO_RESEARCH_VIEWS.charts.trading = trView;
  window.AUTO_RESEARCH_VIEWS.charts.globalpeers = gpView;
})();
