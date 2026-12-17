/*!
 * l2-backtest.js — 全站统一 L2 交易成本、借券费率与净收益压力测试引擎
 * 对齐 AHPremium S0~S5 可行性口径：港股双边印花税 + 佣金 + 征费 + 冲击成本 + 分档借券费率。
 */
(function () {
  'use strict';

  var COST_PROFILES = {
    hk: {
      name: '港股 (HKEX)',
      stampBps: 10.0,     // 0.10% 单边印花税
      commBps: 3.0,       // 0.03% 券商佣金
      levyBps: 0.85,      // 交易征费 + 会财局征费 + 交易费
      impactBps: 5.0,     // 200万本金经验冲击成本(单边)
      borrowAnnualPct: 2.5 // 中等流动性港股年化借券费率
    },
    cn: {
      name: 'A股 (SSE/SZSE)',
      stampBps: 2.5,      // 卖出0.05%均摊单边约2.5bps
      commBps: 2.0,
      levyBps: 0.5,
      impactBps: 4.0,
      borrowAnnualPct: 6.0 // 融券年化费率(当前券源受限)
    },
    us: {
      name: '美股 (US)',
      stampBps: 0.0,
      commBps: 0.5,
      levyBps: 0.25,
      impactBps: 2.5,
      borrowAnnualPct: 1.0 // GC 通用券年化费率
    }
  };

  function calcNet(opt) {
    var p = COST_PROFILES[opt.market || 'hk'] || COST_PROFILES.hk;
    var grossAnn = Number(opt.grossAnnPct || 0);      // 毛年化 %
    var grossVol = Math.max(0.1, Number(opt.grossVolPct || 15)); // 年化波动 %
    var oneWayTurnover = Number(opt.monthlyTurnoverPct || 100) / 100; // 月度单边换手倍数
    var shortLegWeight = Number(opt.shortWeight != null ? opt.shortWeight : 1.0); // 空头腿敞口权重
    var borrowPct = opt.borrowAnnualPct != null ? Number(opt.borrowAnnualPct) : p.borrowAnnualPct;
    var oneWayBps = p.stampBps + p.commBps + p.levyBps + p.impactBps;
    if (opt.extraSlippageBps) oneWayBps += Number(opt.extraSlippageBps);

    // 年化交易成本 (%) = 月单边换手 * 12 * 2(双边) * 单边bps / 100
    var tradeCostPct = oneWayTurnover * 12 * 2 * (oneWayBps / 100);
    var borrowCostPct = shortLegWeight * borrowPct;
    var totalCostPct = tradeCostPct + borrowCostPct;
    var netAnnPct = grossAnn - totalCostPct;
    var netSharpe = netAnnPct / grossVol;

    return {
      profile: p,
      oneWayBps: +oneWayBps.toFixed(2),
      tradeCostPct: +tradeCostPct.toFixed(2),
      borrowCostPct: +borrowCostPct.toFixed(2),
      totalCostPct: +totalCostPct.toFixed(2),
      netAnnPct: +netAnnPct.toFixed(2),
      netSharpe: +netSharpe.toFixed(2)
    };
  }

  function mountCalculator(targetId, opt) {
    var host = typeof targetId === 'string' ? document.getElementById(targetId) : targetId;
    if (!host) return;
    opt = opt || {};
    var mkt = opt.market || 'hk';
    var grossAnn = opt.grossAnnPct != null ? opt.grossAnnPct : 20;
    var grossVol = opt.grossVolPct != null ? opt.grossVolPct : 14;
    var turnPct = opt.monthlyTurnoverPct != null ? opt.monthlyTurnoverPct : 80;
    var shortW = opt.shortWeight != null ? opt.shortWeight : 1.0;
    var defBorrow = (COST_PROFILES[mkt] || COST_PROFILES.hk).borrowAnnualPct;
    var uid = 'l2c_' + Math.random().toString(36).slice(2, 8);

    host.innerHTML =
      '<div class="panel pad" style="margin:14px 0;border-left:4px solid var(--blue)">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">' +
          '<h3 style="margin:0;font-size:14px">L2 实盘成本与借券压力测试器 <span style="font-weight:400;color:var(--ink3);font-size:12px">(' + (COST_PROFILES[mkt]||COST_PROFILES.hk).name + ' 口径)</span></h3>' +
          '<span style="font-size:11.5px;color:var(--ink3)">对齐 AHPremium S5 全约束标准</span>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:10px;font-size:12px;margin-bottom:12px">' +
          '<label style="display:flex;flex-direction:column;gap:4px">毛年化收益 (%)<input id="' + uid + '_g" type="number" step="0.5" value="' + grossAnn + '" style="height:30px;padding:0 8px;border:1px solid var(--line);border-radius:6px;background:var(--panel2);color:var(--ink)"></label>' +
          '<label style="display:flex;flex-direction:column;gap:4px">年化波动率 (%)<input id="' + uid + '_v" type="number" step="0.5" value="' + grossVol + '" style="height:30px;padding:0 8px;border:1px solid var(--line);border-radius:6px;background:var(--panel2);color:var(--ink)"></label>' +
          '<label style="display:flex;flex-direction:column;gap:4px">月单边换手 (%)<input id="' + uid + '_t" type="number" step="10" value="' + turnPct + '" style="height:30px;padding:0 8px;border:1px solid var(--line);border-radius:6px;background:var(--panel2);color:var(--ink)"></label>' +
          '<label style="display:flex;flex-direction:column;gap:4px">空头借券费 (%/年)<input id="' + uid + '_b" type="number" step="0.5" value="' + defBorrow + '" style="height:30px;padding:0 8px;border:1px solid var(--line);border-radius:6px;background:var(--panel2);color:var(--ink)"></label>' +
          '<label style="display:flex;flex-direction:column;gap:4px">额外冲击 (bps/单边)<input id="' + uid + '_s" type="number" step="1" value="0" style="height:30px;padding:0 8px;border:1px solid var(--line);border-radius:6px;background:var(--panel2);color:var(--ink)"></label>' +
        '</div>' +
        '<div id="' + uid + '_out" class="kpis" style="margin:0"></div>' +
      '</div>';

    function update() {
      var res = calcNet({
        market: mkt,
        grossAnnPct: parseFloat(document.getElementById(uid + '_g').value) || 0,
        grossVolPct: parseFloat(document.getElementById(uid + '_v').value) || 15,
        monthlyTurnoverPct: parseFloat(document.getElementById(uid + '_t').value) || 0,
        shortWeight: shortW,
        borrowAnnualPct: parseFloat(document.getElementById(uid + '_b').value) || 0,
        extraSlippageBps: parseFloat(document.getElementById(uid + '_s').value) || 0
      });
      var nc = res.netAnnPct >= 0 ? 'pos' : 'neg';
      document.getElementById(uid + '_out').innerHTML =
        '<div class="kpi"><div class="k">单边摩擦成本</div><div class="v num">' + res.oneWayBps + ' <span style="font-size:12px;font-weight:500">bps</span></div><div class="s">印花税+佣金+征费+冲击</div></div>' +
        '<div class="kpi"><div class="k">年化交易侵蚀</div><div class="v num neg">-' + res.tradeCostPct + '%</div><div class="s">不含借券费</div></div>' +
        '<div class="kpi"><div class="k">年化借券成本</div><div class="v num neg">-' + res.borrowCostPct + '%</div><div class="s">按空头权重 ' + Math.round(shortW * 100) + '%</div></div>' +
        '<div class="kpi"><div class="k">净年化收益 (扣费后)</div><div class="v num ' + nc + '">' + (res.netAnnPct >= 0 ? '+' : '') + res.netAnnPct + '%</div><div class="s">合计侵蚀 -' + res.totalCostPct + '%/年</div></div>' +
        '<div class="kpi"><div class="k">扣费后夏普</div><div class="v num ' + nc + '">' + res.netSharpe + '</div><div class="s">理论参考，非承诺</div></div>';
    }
    ['g', 'v', 't', 'b', 's'].forEach(function (k) {
      document.getElementById(uid + '_' + k).addEventListener('input', update);
    });
    update();
  }

  window.L2Cost = {
    profiles: COST_PROFILES,
    calcNet: calcNet,
    mountCalculator: mountCalculator
  };
})();
