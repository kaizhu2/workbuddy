/* ETF 风格 ECharts 封装：动态图表 + 悬停当前时点详情 + CSV 导出。
 * 与 ETF 资金流向看板同一视觉体系（白底 tooltip、浅灰网格、600ms 动画）。 */
window.EC = (function () {
  var INK = '#101418', INK2 = '#3d4750', INK3 = '#6b7580', LINE = '#e3e6ea', GRID = '#f0f2f5';
  var charts = [];
  var pending = [];

  function tipAxis(extraFmt) {
    return {
      trigger: 'axis',
      backgroundColor: 'rgba(255,255,255,.98)', borderColor: LINE, borderWidth: 1,
      padding: [10, 12], textStyle: { color: INK, fontSize: 11.5 },
      extraCssText: 'box-shadow:0 8px 24px rgba(16,20,24,.10);border-radius:10px;',
      axisPointer: { type: 'line', lineStyle: { color: '#c4ccd6', type: 'dashed' } },
      formatter: extraFmt || undefined
    };
  }
  function tipItem(fmt) {
    return {
      trigger: 'item',
      backgroundColor: 'rgba(255,255,255,.98)', borderColor: LINE, borderWidth: 1,
      padding: [10, 12], textStyle: { color: INK, fontSize: 11.5 },
      extraCssText: 'box-shadow:0 8px 24px rgba(16,20,24,.10);border-radius:10px;',
      formatter: fmt
    };
  }
  function ax(o) {
    return Object.assign({
      axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: INK3, fontSize: 10 },
      splitLine: { lineStyle: { color: GRID } }
    }, o || {});
  }
  function legend(names, right) {
    return {
      top: 0, right: right || 0, itemWidth: 14, itemHeight: 2, itemGap: 10,
      textStyle: { color: INK3, fontSize: 10.5 },
      data: names
    };
  }

  function reg(id, make, csv, fname) { pending.push({ id: id, make: make, csv: csv, fname: fname }); }

  function initAll() {
    if (!window.echarts) return;
    for (var i = 0; i < pending.length; i++) {
      (function (p) {
        var el = document.getElementById('ec-' + p.id);
        if (!el) return;
        try {
          var c = echarts.init(el, null, { renderer: 'canvas' });
          c.setOption(p.make());
          charts.push(c);
        } catch (e) { console.error('echart ' + p.id, e); }
        var card = el.closest ? el.closest('.card') : null;
        if (card) {
          var btn = card.querySelector('.csvbtn');
          if (btn) btn.onclick = function (e) {
            e.stopPropagation();
            EC.downloadCSV(p.fname || 'auto-chart.csv', p.csv);
          };
        }
      })(pending[i]);
    }
    pending = [];
  }
  function disposeAll() {
    charts.forEach(function (c) { try { c.dispose(); } catch (_) {} });
    charts = []; pending = [];
  }
  function track(c) { if (c && charts.indexOf(c) < 0) charts.push(c); }
  function resizeAll() { charts.forEach(function (c) { try { c.resize(); } catch (_) {} }); }

  function downloadCSV(name, rows) {
    var csv = '\ufeff' + rows.map(function (r) {
      return r.map(function (v) {
        v = String(v);
        return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
      }).join(',');
    }).join('\r\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  }

  window.addEventListener('resize', resizeAll);
  return {
    reg: reg, initAll: initAll, disposeAll: disposeAll, resizeAll: resizeAll, track: track,
    tipAxis: tipAxis, tipItem: tipItem, ax: ax, legend: legend, downloadCSV: downloadCSV,
    INK: INK, INK2: INK2, INK3: INK3, LINE: LINE, GRID: GRID
  };
})();
