/* =========================================================================
   GLOBAL MACRO DESK — app.js
   数据: ./data.json (每小时由 GitHub Actions 重建) + 浏览器直连实时行情
   ========================================================================= */
(function () {
  'use strict';

  const S = { data: null, live: {}, liveAt: null, ok: false };

  /* ---------------- utils ---------------- */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const nf = (v, d) => (isNum(v) ? v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
  const sign = (v) => (isNum(v) && v > 0 ? '+' : '');
  const cls = (v) => (!isNum(v) ? 'mut' : v > 0 ? 'up' : v < 0 ? 'down' : 'mut');
  const pctS = (v, d) => (isNum(v) ? sign(v) + nf(v, d === undefined ? 2 : d) + '%' : '—');
  const bpS = (v, d) => (isNum(v) ? sign(v) + nf(v, d === undefined ? 0 : d) + 'bp' : '—');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), 2200);
  }

  /* ---------------- data helpers ---------------- */
  const IND = (id) => (S.data && S.data.ind && S.data.ind[id]) || null;
  const last = (id) => { const o = IND(id); return o ? o.last : null; };
  const D = (k) => (S.data && S.data.derived ? S.data.derived[k] : null);
  const ser = (id) => { const o = IND(id); return o && o.pts ? o.pts : []; };

  function fmtInd(o, v) {
    if (!isNum(v)) return '—';
    const u = o.unit || '';
    if (u === '%') return nf(v, o.dec) + '%';
    if (u === '万亿美元') return nf(v, o.dec) + '万亿';
    if (u === '十亿美元') return nf(v, o.dec) + '十亿';
    if (u === '千人') return nf(v, 0);
    if (u === '人') return nf(v / 1000, 0) + 'k';
    if (u === '百万美元') return nf(v / 1000, 0) + '十亿';
    return nf(v, o.dec);
  }

  function fmtQTime(t) {
    if (!t) return '';
    const s = String(t).trim().replace(/\//g, '-');
    if (/^\d{14}$/.test(s)) return s.slice(4, 6) + '-' + s.slice(6, 8) + ' ' + s.slice(8, 10) + ':' + s.slice(10, 12);
    const m = s.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (m) return m[2] + '-' + m[3] + ' ' + m[4] + ':' + m[5];
    return s.slice(0, 16);
  }

  function quote(code) {
    if (S.live[code]) return S.live[code];
    if (S.data && S.data.quotes && S.data.quotes[code]) return S.data.quotes[code];
    return null;
  }

  function mom(code, n) {
    const h = S.data && S.data.hist && S.data.hist[code];
    if (!h || h.length < n + 1) return null;
    const a = h[h.length - 1 - n][1], b = h[h.length - 1][1];
    if (!a) return null;
    return (b / a - 1) * 100;
  }

  /* ---------------- charts ---------------- */
  const W = 800;

  function svgWrap(h, inner) {
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + h + '" style="width:100%;height:auto" ' +
      'preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' + inner + '</svg>';
  }

  function path(pts, x0, x1, y0, y1, PL, PR, PT, PB, H) {
    const sx = (t) => PL + (t - x0) / (x1 - x0 || 1) * (W - PL - PR);
    const sy = (v) => H - PB - (v - y0) / (y1 - y0 || 1) * (H - PT - PB);
    return pts.map((p, i) => (i ? 'L' : 'M') + sx(Date.parse(p[0])).toFixed(1) + ' ' + sy(p[1]).toFixed(1)).join(' ');
  }

  function chart(el, cfg) {
    if (!el) return;
    const H = cfg.h || 170, PL = 42, PR = 16, PT = 12, PB = 22;
    const all = (cfg.series || []).filter((s) => s.pts && s.pts.length > 1);
    if (!all.length) { el.innerHTML = '<div class="mut" style="padding:26px 0;font-size:12px">暂无序列</div>'; return; }

    let x0 = Infinity, x1 = -Infinity;
    all.forEach((s) => s.pts.forEach((p) => { const t = Date.parse(p[0]); if (t < x0) x0 = t; if (t > x1) x1 = t; }));

    const ax = { l: { min: Infinity, max: -Infinity }, r: { min: Infinity, max: -Infinity } };
    all.forEach((s) => {
      const a = ax[s.axis || 'l'];
      s.pts.forEach((p) => { if (isNum(p[1])) { if (p[1] < a.min) a.min = p[1]; if (p[1] > a.max) a.max = p[1]; } });
    });
    const pad = (a) => {
      if (cfg.zero) { a.min = Math.min(0, a.min); a.max = Math.max(0, a.max); }
      const span = (a.max - a.min) || Math.abs(a.max) || 1;
      a.min -= span * 0.12; a.max += span * 0.12;
      if (cfg.zero) a.min = Math.min(0, a.min);
    };
    pad(ax.l); if (ax.r.min !== Infinity) pad(ax.r);

    const sx = (t) => PL + (t - x0) / (x1 - x0 || 1) * (W - PL - PR);
    const syL = (v) => H - PB - (v - ax.l.min) / (ax.l.max - ax.l.min || 1) * (H - PT - PB);
    const syR = (v) => H - PB - (v - ax.r.min) / (ax.r.max - ax.r.min || 1) * (H - PT - PB);
    const syOf = (s) => (s.axis === 'r' ? syR : syL);

    let g = '';
    // grid
    for (let i = 0; i <= 3; i++) {
      const y = PT + (H - PT - PB) * i / 3;
      g += '<line class="gl" x1="' + PL + '" y1="' + y.toFixed(1) + '" x2="' + (W - PR) + '" y2="' + y.toFixed(1) + '"/>';
      const vl = ax.l.max - (ax.l.max - ax.l.min) * i / 3;
      g += '<text x="' + (PL - 6) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end">' + nf(vl, cfg.yDec === undefined ? 2 : cfg.yDec) + '</text>';
      if (ax.r.min !== Infinity) {
        const vr = ax.r.max - (ax.r.max - ax.r.min) * i / 3;
        g += '<text x="' + (W - PR + 6) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="start" fill="#b0b8c0">' + nf(vr, 1) + '</text>';
      }
    }
    // zero line
    if (ax.l.min < 0 && ax.l.max > 0) {
      const yz = syL(0);
      g += '<line x1="' + PL + '" y1="' + yz.toFixed(1) + '" x2="' + (W - PR) + '" y2="' + yz.toFixed(1) + '" stroke="#cfd6dd" stroke-dasharray="3 3"/>';
    }

    // series
    all.forEach((s, i) => {
      const sy = syOf(s);
      const d = s.pts.map((p, k) => (k ? 'L' : 'M') + sx(Date.parse(p[0])).toFixed(1) + ' ' + sy(p[1]).toFixed(1)).join(' ');
      if (s.area) {
        const id = 'ga' + i + Math.floor(Math.random() * 1e4);
        const yb = sy(Math.max(ax.l.min, cfg.zero ? 0 : ax.l.min));
        g += '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="' + s.color + '" stop-opacity=".18"/>' +
          '<stop offset="100%" stop-color="' + s.color + '" stop-opacity="0"/></linearGradient></defs>';
        g += '<path d="' + d + ' L' + sx(Date.parse(s.pts[s.pts.length - 1][0])).toFixed(1) + ' ' + yb.toFixed(1) +
          ' L' + sx(Date.parse(s.pts[0][0])).toFixed(1) + ' ' + yb.toFixed(1) + ' Z" fill="url(#' + id + ')"/>';
      }
      g += '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="' + (s.w || 1.8) +
        '" stroke-linejoin="round" stroke-linecap="round"' + (s.dash ? ' stroke-dasharray="4 3"' : '') + '/>';
      if (s.dot !== false) {
        const lp = s.pts[s.pts.length - 1];
        g += '<circle cx="' + sx(Date.parse(lp[0])).toFixed(1) + '" cy="' + sy(lp[1]).toFixed(1) + '" r="2.8" fill="' + s.color + '" stroke="#fff" stroke-width="1.4"/>';
      }
    });

    // x labels
    const fmtD = (t) => { const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate(); };
    [[x0, 'start'], [(x0 + x1) / 2, 'middle'], [x1, 'end']].forEach((p) => {
      const x = PL + (p[0] - x0) / (x1 - x0 || 1) * (W - PL - PR);
      g += '<text x="' + x.toFixed(1) + '" y="' + (H - 5) + '" text-anchor="' + p[1] + '">' + fmtD(p[0]) + '</text>';
    });

    el.innerHTML = svgWrap(H, g);
  }

  function barLine(el, cfg) {
    if (!el) return;
    const H = cfg.h || 190, PL = 42, PR = 42, PT = 14, PB = 24;
    const bars = cfg.bars || [], line = cfg.line || [];
    if (!bars.length) { el.innerHTML = '<div class="mut" style="padding:26px 0;font-size:12px">暂无序列</div>'; return; }
    const n = bars.length;
    let bmin = Math.min(0, Math.min.apply(null, bars.map((b) => b[1])));
    let bmax = Math.max(0, Math.max.apply(null, bars.map((b) => b[1])));
    const sp = (bmax - bmin) || 1; bmin -= sp * 0.1; bmax += sp * 0.1;
    let lmin = Infinity, lmax = -Infinity;
    line.forEach((p) => { if (p[1] < lmin) lmin = p[1]; if (p[1] > lmax) lmax = p[1]; });
    if (lmin === Infinity) { lmin = 0; lmax = 1; }
    const lp = (lmax - lmin) || 1; lmin -= lp * 0.25; lmax += lp * 0.25;

    const bw = (W - PL - PR) / n;
    const y0 = H - PB - (0 - bmin) / (bmax - bmin) * (H - PT - PB);
    const syL = (v) => H - PB - (v - bmin) / (bmax - bmin) * (H - PT - PB);
    const syR = (v) => H - PB - (v - lmin) / (lmax - lmin) * (H - PT - PB);

    let g = '';
    for (let i = 0; i <= 3; i++) {
      const y = PT + (H - PT - PB) * i / 3;
      g += '<line class="gl" x1="' + PL + '" y1="' + y.toFixed(1) + '" x2="' + (W - PR) + '" y2="' + y.toFixed(1) + '"/>';
      g += '<text x="' + (PL - 6) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end">' + nf(bmax - (bmax - bmin) * i / 3, 0) + '</text>';
      g += '<text x="' + (W - PR + 6) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="start" fill="#b0b8c0">' + nf(lmax - (lmax - lmin) * i / 3, 1) + '</text>';
    }
    g += '<line x1="' + PL + '" y1="' + y0.toFixed(1) + '" x2="' + (W - PR) + '" y2="' + y0.toFixed(1) + '" stroke="#cfd6dd"/>';
    bars.forEach((b, i) => {
      const x = PL + i * bw + bw * 0.18;
      const y = syL(Math.max(0, b[1]));
      const hh = Math.abs(syL(b[1]) - y0);
      g += '<rect x="' + x.toFixed(1) + '" y="' + Math.min(y, y0).toFixed(1) + '" width="' + (bw * 0.64).toFixed(1) +
        '" height="' + Math.max(1, hh).toFixed(1) + '" rx="1.5" fill="' + (b[1] >= 0 ? '#2b5f8a' : '#1f8a5f') + '" opacity=".82"/>';
    });
    if (line.length) {
      const sx = (i) => PL + i * bw + bw / 2;
      const d = line.map((p, i) => (i ? 'L' : 'M') + sx(i).toFixed(1) + ' ' + syR(p[1]).toFixed(1)).join(' ');
      g += '<path d="' + d + '" fill="none" stroke="#c8322b" stroke-width="1.9" stroke-linejoin="round"/>';
      const lpi = line.length - 1;
      g += '<circle cx="' + sx(lpi).toFixed(1) + '" cy="' + syR(line[lpi][1]).toFixed(1) + '" r="2.6" fill="#c8322b" stroke="#fff" stroke-width="1.3"/>';
    }
    const d0 = new Date(bars[0][0]), d1 = new Date(bars[n - 1][0]);
    const fm = (d) => (d.getFullYear() % 100) + '/' + (d.getMonth() + 1);
    g += '<text x="' + PL + '" y="' + (H - 6) + '" text-anchor="start">' + fm(d0) + '</text>';
    g += '<text x="' + (W - PR) + '" y="' + (H - 6) + '" text-anchor="end">' + fm(d1) + '</text>';
    el.innerHTML = svgWrap(H, g);
  }

  function spark(pts, color, w, h) {
    if (!pts || pts.length < 2) return '';
    const x0 = Date.parse(pts[0][0]), x1 = Date.parse(pts[pts.length - 1][0]);
    let mn = Infinity, mx = -Infinity;
    pts.forEach((p) => { if (p[1] < mn) mn = p[1]; if (p[1] > mx) mx = p[1]; });
    if (mn === mx) { mn -= 1; mx += 1; }
    const d = pts.map((p, i) => {
      const x = (Date.parse(p[0]) - x0) / (x1 - x0 || 1) * (w - 2) + 1;
      const y = h - 2 - (p[1] - mn) / (mx - mn) * (h - 4);
      return (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    }).join(' ');
    return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" style="display:block">' +
      '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" opacity=".9"/></svg>';
  }

  /* ---------------- quotes (script injection, no CORS) ---------------- */
  function loadQuotes() {
    return new Promise((resolve) => {
      const codes = Object.keys((S.data && S.data.quotes) || {});
      if (!codes.length) return resolve(false);
      let done = false;
      const s = document.createElement('script');
      s.charset = 'gbk';
      s.src = 'https://qt.gtimg.cn/q=' + codes.join(',') + '&_=' + Date.now();
      s.onload = () => { if (!done) { done = true; resolve(true); } };
      s.onerror = () => { if (!done) { done = true; resolve(false); } };
      document.head.appendChild(s);
      setTimeout(() => { if (!done) { done = true; resolve(false); } }, 9000);
    });
  }

  function parseLive() {
    const codes = Object.keys((S.data && S.data.quotes) || {});
    let n = 0;
    codes.forEach((code) => {
      const raw = window['v_' + code];
      if (!raw || typeof raw !== 'string') return;
      const f = raw.split('~');
      if (f.length < 10) return;
      let o = null;
      try {
        if (code.indexOf('hf_') === 0) {
          const price = parseFloat(f[0]), prev = parseFloat(f[7]);
          if (!isFinite(price)) return;
          o = { code: code, price: price, prev: prev, chg: price - prev, pct: parseFloat(f[1]), time: (f[12] || '') + ' ' + (f[6] || '') };
        } else {
          const price = parseFloat(f[3]), prev = parseFloat(f[4]);
          if (!isFinite(price)) return;
          o = { code: code, price: price, prev: prev, chg: parseFloat(f[31]), pct: parseFloat(f[32]), time: f[30] };
        }
      } catch (e) { return; }
      const meta = S.data.quotes[code] || {};
      o.name = meta.name; o.en = meta.en; o.grp = meta.grp;
      S.live[code] = o; n++;
    });
    if (n) S.liveAt = new Date();
    return n;
  }

  /* =========================================================================
     ENGINE — 数据变化 → 中间变量 → 资产定价 → 交易
     ========================================================================= */
  function ctx() {
    const c = {};
    c.ust10 = last('DGS10'); c.ust2 = last('DGS2'); c.ust30 = last('DGS30');
    c.d10 = D('ust10_chg20'); c.d2 = D('ust2_chg20'); c.d30 = D('ust30_chg20');
    c.real10 = last('DFII10'); c.dReal = D('real10_chg20');
    c.curve = D('curve_10_2'); c.curve3m = D('curve_10_3m');
    c.be10 = last('T10YIE'); c.dBe10 = D('be10_chg20');
    c.be5 = last('T5YIE'); c.fwd = last('T5YIFR');
    c.cpi = D('cpi_yoy') && D('cpi_yoy').last;
    c.coreCpi = D('core_cpi_yoy') && D('core_cpi_yoy').last;
    c.corePce = D('core_pce_yoy') && D('core_pce_yoy').last;
    c.pce = D('pce_yoy') && D('pce_yoy').last;
    c.pay = D('payroll_chg') && D('payroll_chg').last;
    c.payPrev = D('payroll_chg') && D('payroll_chg').prev;
    c.unrate = last('UNRATE');
    c.gdp = D('gdp_saar') && D('gdp_saar').last;
    c.cfnai = last('CFNAI');
    c.wei = last('WEI');
    c.hy = last('BAMLH0A0HYM2'); c.dHy = D('hy_oas_chg20');
    c.ig = last('BAMLC0A0CM');
    c.nfci = last('NFCI');
    c.nl = D('net_liq') && D('net_liq').last;
    c.nl4w = D('net_liq') && D('net_liq').chg4w;
    c.sofrIorb = D('sofr_iorb_bp');
    c.sofr = last('SOFR'); c.iorb = last('IORB'); c.effr = last('DFF');
    c.vix = last('VIXCLS');
    if (!isNum(c.vix) && quote('usVIX')) c.vix = quote('usVIX').price;
    c.dxy = S.data.dxy ? S.data.dxy.last : last('DTWEXBGS');
    c.dxy5 = S.data.dxy && S.data.dxy.prev ? (S.data.dxy.last / S.data.dxy.prev - 1) * 100 : null;
    c.dxy20 = (function () { const p = S.data.dxy && S.data.dxy.pts; if (!p || p.length < 11) return null; return (p[p.length - 1][1] / p[p.length - 11][1] - 1) * 100; })();
    c.cny = S.data.cny ? S.data.cny.last : null;
    c.cnyChg = S.data.cny && S.data.cny.prev ? (S.data.cny.last / S.data.cny.prev - 1) * 100 : null;
    c.cny20 = (function () { const p = S.data.cny && S.data.cny.pts; if (!p || p.length < 11) return null; return (p[p.length - 1][1] / p[p.length - 11][1] - 1) * 100; })();
    const q = (k) => quote(k) || {};
    c.gold = q('hf_GC').price; c.oil = q('hf_CL').price; c.copper = q('hf_CAD').price;
    c.goldPct = q('hf_GC').pct; c.oilPct = q('hf_CL').pct; c.copperPct = q('hf_CAD').pct;
    c.spx = q('usINX'); c.ndx = q('usNDX'); c.hsi = q('hkHSI'); c.sse = q('sh000001');
    c.mSp = mom('usINX', 20); c.mNd = mom('usNDX', 20); c.mHs = mom('hkHSI', 20); c.mSs = mom('sh000001', 20);
    c.goldOil = c.gold && c.oil ? c.gold / c.oil : null;
    c.copperGold = c.copper && c.gold ? c.copper / c.gold : null;
    return c;
  }

  function conf(mag, base, span) { return Math.round(clamp(base + mag / span * 30, 35, 92)); }

  function rules(c) {
    const out = [];
    const push = (o) => { if (o) out.push(o); };

    /* 1. 实际利率 → 黄金 */
    if (isNum(c.dReal) && Math.abs(c.dReal) >= 8) {
      const down = c.dReal < 0;
      push({
        id: 'real-gold', w: Math.abs(c.dReal) / 30, sev: Math.abs(c.dReal) > 25 ? 1 : 2,
        title: down ? '实际利率回落，黄金的机会成本在下降' : '实际利率抬升，黄金在替紧缩买单',
        conf: conf(Math.abs(c.dReal), 48, 40),
        chain: [
          { k: '数据变化', v: '10Y 实际利率 ' + bpS(c.dReal) + '（20日）→ ' + nf(c.real10, 2) + '%' },
          { k: '中间变量', v: '持有无息资产的机会成本 ' + (down ? '下降' : '上升') + '；美元与实际利率同向' },
          { k: '资产定价', v: '黄金 ' + (down ? '估值修复' : '承压') + '；金矿股弹性约为金价的 1.5–2 倍' }
        ],
        diverge: isNum(c.goldPct) ? ((down && c.goldPct < -0.3) || (!down && c.goldPct > 0.3)) : false,
        text: '实际利率是黄金的第一定价变量：<b>两者长期负相关</b>。当前实际利率 ' + nf(c.real10, 2) +
          '%，20 日变化 ' + bpS(c.dReal) + '，' + (down ? '意味着紧缩的实际负担在减轻，' : '意味着现金的真实回报在变高，') +
          '若这一方向延续，黄金的配置价值' + (down ? '上升' : '下降') + '。注意区分「通胀预期驱动的名义利率上行」（利好黄金）与「实际利率驱动的上行」（利空黄金）。' +
          (isNum(c.goldPct) && Math.abs(c.goldPct) > 0.3 ? '<br><b>今日背离检查</b>：金价日内 ' + pctS(c.goldPct) + '，' +
            (((down && c.goldPct > 0) || (!down && c.goldPct < 0)) ? '与规则方向一致，信号有效。' :
              '与规则方向<b>相反</b>，说明当下由央行购金 / 避险需求主导，该条规则优先级下调。') : ''),
        trade: {
          asset: '黄金（COMEX / 沪金 / GLD）', dir: down ? '偏多' : '偏空 / 减仓',
          logic: '实际利率 ' + (down ? '见顶回落' : '继续上行') + '，实际利率与金价背离修复',
          trigger: down ? '10Y 实际利率跌破 ' + nf(c.real10 - 0.10, 2) + '%' : '10Y 实际利率站上 ' + nf(c.real10 + 0.10, 2) + '%',
          stop: down ? '实际利率重新站上 ' + nf(c.real10 + 0.15, 2) + '%' : '实际利率回落至 ' + nf(c.real10 - 0.15, 2) + '% 下方',
          horizon: '2–6 周'
        }
      });
    }

    /* 2. 曲线形态（四象限：陡/平 × 熊/牛） */
    if (isNum(c.d10) && isNum(c.d2)) {
      const steep = c.d10 - c.d2;
      let title = null, dir = '', text = '', asset = '', sev = 2, trg = '', stp = '', dirTag = '';

      if (steep > 12 && c.d10 > 0) {
        title = '熊陡：长端在定价财政与期限溢价';
        dir = '价值 / 银行 优于 长久期成长'; dirTag = '多价值 / 空久期';
        text = '10Y ' + bpS(c.d10) + '、2Y ' + bpS(c.d2) + '，长端上行快于短端，属于<b>熊陡</b>。驱动通常不是加息预期，而是<b>期限溢价</b>（国债供给、财政赤字、通胀不确定性）。' +
          '对股票的含义是贴现率抬升集中在远端现金流，<b>高久期成长股（纳指、创新药、SaaS）估值承压</b>，而银行净息差、价值与资源股相对占优。';
        asset = '银行 / 价值（XLF、KRE）多，纳指久期空'; sev = 1;
        trg = '10Y-2Y 利差继续走阔至 ' + nf((c.curve || 0) + 15, 0) + 'bp 以上'; stp = '长端回落、利差收敛 15bp';
      } else if (steep < -8 && c.d10 > 0) {
        title = '熊平：短端在收紧，长端没跟';
        dir = '久期中性偏短，金融股相对占优'; dirTag = '缩短久期';
        text = '2Y ' + bpS(c.d2) + ' 快于 10Y ' + bpS(c.d10) + ' 上行，曲线<b>熊平</b>——短端在定价更紧的政策路径或资金面压力，而长端因增长担忧没有跟上。' +
          '这是对股票最不友好的组合之一：<b>贴现率上行 + 增长预期下修</b>。此时应缩短久期、回避高杠杆与高估值，银行净息差受益但信用成本是隐患。';
        asset = '短端（SHY）/ 银行（XLF）；减长久期成长'; sev = 1;
        trg = '2Y 继续上行至 ' + nf((c.ust2 || 0) + 0.15, 2) + '%'; stp = '短端回落、曲线重新走陡';
      } else if (steep < -8 && c.d10 < 0) {
        title = '牛平：市场在买衰退保险';
        dir = '久期（长端国债）占优'; dirTag = '多久期';
        text = '10Y ' + bpS(c.d10) + '、2Y ' + bpS(c.d2) + '，长端下行更快，<b>牛平</b>通常出现在降息预期升温或避险需求上升时。' +
          '这是对增长与通胀的双重下修，股票端应<b>降低周期暴露</b>，债券端拉长久期。';
        asset = '长端美债（TLT）多，周期股减'; sev = 1;
        trg = '10Y 跌破 ' + nf((c.ust10 || 0) - 0.15, 2) + '%'; stp = '10Y 反弹回 ' + nf((c.ust10 || 0) + 0.12, 2) + '%';
      } else if (steep > 12 && c.d10 < 0) {
        title = '牛陡：降息交易已经启动';
        dir = '短端国债 + 成长股'; dirTag = '多久期 / 多成长';
        text = '2Y ' + bpS(c.d2) + ' 下行快于 10Y ' + bpS(c.d10) + '，曲线<b>牛陡</b>——市场在抢跑降息。历史上牛陡初期，2Y 快速下行 → 美元走弱 → 成长股与黄金同时受益；' +
          '但要提防「衰退式降息」，那时盈利下修会盖过估值扩张。';
        asset = '2Y 国债（SHY）、纳指（QQQ）、黄金'; sev = 2;
        trg = '2Y 跌破 ' + nf((c.ust2 || 0) - 0.12, 2) + '%'; stp = '就业数据大幅超预期';
      }
      if (title) push({
        id: 'curve', w: Math.abs(steep) / 30, sev: sev, title: title, conf: conf(Math.abs(steep), 50, 40),
        chain: [
          { k: '数据变化', v: '10Y ' + bpS(c.d10) + ' / 2Y ' + bpS(c.d2) + '（20日），曲线 ' + nf(c.curve, 0) + 'bp' },
          { k: '中间变量', v: steep > 0 ? '期限溢价与增长预期的相对变化' : '短端政策路径主导，长端定价增长' },
          { k: '资产定价', v: dir }
        ],
        text: text,
        trade: { asset: asset, dir: dirTag, logic: title, trigger: trg, stop: stp, horizon: '3–8 周' }
      });
    }

    /* 3. 信用利差 */
    if (isNum(c.dHy) && Math.abs(c.dHy) >= 15) {
      const widen = c.dHy > 0;
      push({
        id: 'credit', w: Math.abs(c.dHy) / 40, sev: Math.abs(c.dHy) > 40 ? 1 : 2,
        title: widen ? '信用利差走阔：风险预算在收缩' : '信用利差收窄：风险偏好在修复',
        conf: conf(Math.abs(c.dHy), 45, 60),
        chain: [
          { k: '数据变化', v: '高收益 OAS ' + bpS(c.dHy) + '（20日）→ ' + nf(c.hy, 2) + '%' },
          { k: '中间变量', v: (widen ? '违约预期↑，融资成本↑' : '违约预期↓，再融资窗口打开') },
          { k: '资产定价', v: (widen ? '小盘 / 高杠杆 / 高收益债承压' : '高 beta、小盘、可转债受益') }
        ],
        text: '信用利差是<b>最诚实的风险温度计</b>——它比股价更早反映融资条件。当前 HY OAS ' + nf(c.hy, 2) + '%（约 ' + nf(c.hy * 100, 0) + 'bp），20 日' +
          (widen ? '走阔 ' : '收窄 ') + nf(Math.abs(c.dHy), 0) + 'bp。' +
          (widen ? '若突破 400bp，信用事件概率显著上升，届时股票的回撤往往不是估值问题而是<b>流动性问题</b>。' : '融资条件改善对小盘与高杠杆企业最友好，罗素 2000 相对占优。'),
        trade: {
          asset: widen ? '减：高收益债（HYG）、罗素 2000（IWM）' : '加：小盘（IWM）、可转债',
          dir: widen ? '降风险' : '加风险',
          logic: '信用利差方向即风险预算方向',
          trigger: widen ? 'HY OAS 突破 ' + nf(c.hy + 0.30, 2) + '%' : 'HY OAS 回落至 ' + nf(Math.max(2.6, c.hy - 0.25), 2) + '%',
          stop: widen ? '利差重新收窄 20bp' : '利差再度走阔 25bp', horizon: '2–6 周'
        }
      });
    }

    /* 4. VIX */
    if (isNum(c.vix)) {
      if (c.vix >= 20) push({
        id: 'vix', w: (c.vix - 18) / 12, sev: c.vix >= 27 ? 1 : 2,
        title: '波动率处于高位：先管仓位，再谈方向',
        conf: conf(c.vix - 18, 45, 14),
        chain: [
          { k: '数据变化', v: 'VIX ' + nf(c.vix, 2) + (c.vix >= 27 ? '（恐慌区）' : '（警戒区）') },
          { k: '中间变量', v: '风险预算被动收缩，做市商 gamma 转为负' },
          { k: '资产定价', v: '相关性趋近 1，分散化失效；小盘与高 beta 跌幅放大' }
        ],
        text: 'VIX ' + nf(c.vix, 2) + '，高于 20 的警戒线。这个位置的特征是<b>个股相关性上升、板块轮动失效</b>，' +
          '选股 alpha 被 beta 淹没。经验上 VIX 冲高后的 5–10 个交易日是<b>减仓与对冲的窗口</b>，而不是抄底窗口，除非信用利差同步收窄。',
        trade: {
          asset: '指数对冲（SPY put spread / VIX 期货）', dir: '买保护',
          logic: '波动率高位 + 相关性上升，对冲成本相对个股下跌更便宜',
          trigger: 'VIX 上穿 ' + nf(c.vix + 3, 0), stop: 'VIX 回落至 17 下方且 HY OAS 收窄', horizon: '1–4 周'
        }
      });
      else if (c.vix < 14) push({
        id: 'vix-low', w: (15 - c.vix) / 8, sev: 3,
        title: '低波动：拥挤的平静',
        conf: conf(15 - c.vix, 42, 8),
        chain: [
          { k: '数据变化', v: 'VIX ' + nf(c.vix, 2) + '（低位）' },
          { k: '中间变量', v: '波动率卖方拥挤，凸性成本极低' },
          { k: '资产定价', v: '尾部风险定价不足，小概率冲击的赔付比很高' }
        ],
        text: 'VIX ' + nf(c.vix, 2) + ' 属于低波动区间。<b>低波动本身就是一种拥挤</b>：此时买尾部保护的成本最低，' +
          '而趋势策略的仓位往往已经打满。适合用很小的成本换取凸性，而不是加大方向性暴露。',
        trade: { asset: '尾部保护（VIX call / 深度虚值 put）', dir: '小额买保险', logic: '凸性便宜', trigger: 'VIX < 14 持续 2 周', stop: 'VIX 升破 20 后兑现', horizon: '1–3 个月' }
      });
    }

    /* 5. 美元 + 人民币 → 中国资产 */
    if (isNum(c.dxy20) || isNum(c.cny20)) {
      const dxyUp = isNum(c.dxy20) && c.dxy20 > 0.8;
      const dxyDn = isNum(c.dxy20) && c.dxy20 < -0.8;
      const cnyWeak = isNum(c.cny20) && c.cny20 > 0.4;   // USDCNY 上行 = 人民币贬值
      const cnyStrong = isNum(c.cny20) && c.cny20 < -0.4;
      if (dxyUp || dxyDn || cnyWeak || cnyStrong) {
        const pressure = (dxyUp ? 1 : 0) + (cnyWeak ? 1 : 0) >= 1;
        push({
          id: 'fx-cn', w: (Math.abs(c.dxy20 || 0) + Math.abs(c.cny20 || 0)) / 2.5,
          sev: pressure && cnyWeak && dxyUp ? 1 : 2,
          title: pressure ? '美元走强 + 人民币承压：中国资产的折现率逆风' : '美元走弱 + 人民币企稳：中国资产的外部条件转好',
          conf: conf(Math.abs(c.dxy20 || 0) + Math.abs(c.cny20 || 0), 46, 3),
          chain: [
            { k: '数据变化', v: '美元指数 ' + pctS(c.dxy20) + '（20日），USDCNY ' + nf(c.cny, 4) + '（' + pctS(c.cny20) + '）' },
            { k: '中间变量', v: pressure ? '外资风险预算↓，北向与南向的汇率对冲成本↑' : '外资回流新兴市场，汇率对冲成本↓' },
            { k: '资产定价', v: pressure ? '港股（外资定价）压力 > A股；出口链相对占优' : '港股弹性 > A股；成长与互联网受益' }
          ],
          text: '人民币汇率是<b>中国资产的外部贴现率</b>。当美元走强且人民币贬值同时出现时，外资持有 A/H 股需要承担汇兑损失，' +
            '往往先减仓再讨论基本面；反之则出现「汇率升值 + 估值修复」的双击。当前美元 20 日 ' + pctS(c.dxy20) +
            '，USDCNY ' + nf(c.cny, 4) + '（' + pctS(c.cny20) + '）。<b>港股对汇率与美元流动性的敏感度高于 A 股</b>，' +
            '因为它由外资边际定价、且联系汇率下港元跟随美元。',
          trade: {
            asset: pressure ? '港股（恒生科技）减 / 出口链相对占优' : '港股（恒生科技 513130）加',
            dir: pressure ? '降港股 beta' : '加港股 beta',
            logic: '汇率方向决定外资边际流向',
            trigger: pressure ? 'USDCNY 上破 ' + nf((c.cny || 7) + 0.03, 3) : 'USDCNY 下破 ' + nf((c.cny || 7) - 0.03, 3),
            stop: pressure ? '人民币转为升值 1%' : '人民币重新贬值 1%', horizon: '4–12 周'
          }
        });
      }
    }

    /* 6. 净流动性 */
    if (isNum(c.nl4w)) {
      const up = c.nl4w > 0;
      push({
        id: 'netliq', w: Math.abs(c.nl4w) / 0.35, sev: Math.abs(c.nl4w) > 0.25 ? 1 : 2,
        title: up ? '净流动性在扩张：估值的分母在放松' : '净流动性在收缩：分母在收紧',
        conf: conf(Math.abs(c.nl4w) * 100, 46, 40),
        chain: [
          { k: '数据变化', v: '净流动性（WALCL−TGA−RRP）4 周 ' + (up ? '+' : '') + nf(c.nl4w, 3) + ' 万亿 → ' + nf(c.nl, 2) + ' 万亿' },
          { k: '中间变量', v: up ? '银行准备金充裕，回购利率稳定' : '准备金消耗，融资利率易上跳' },
          { k: '资产定价', v: up ? '风险资产估值扩张，久期与高 beta 受益' : '估值收缩，先杀倍数后杀盈利' }
        ],
        text: '净流动性是<b>最直接的估值变量</b>：它等于美联储总资产减去财政部一般账户和隔夜逆回购，近似「真正流入市场的准备金」。' +
          '过去 4 周变化 ' + (up ? '+' : '') + nf(c.nl4w, 3) + ' 万亿美元。' +
          (up ? '扩张期通常对应美股倍数抬升与信用利差收窄，对高估值成长最友好。' : '收缩期往往先体现为回购市场利率上跳（看 SOFR-IORB），再传导到信用利差与估值。'),
        trade: {
          asset: up ? '纳指（QQQ）/ 比特币等高 beta' : '降低高估值暴露，持有短债',
          dir: up ? '加风险' : '降风险',
          logic: '流动性方向决定倍数方向',
          trigger: up ? '净流动性继续 4 周净增' : '净流动性 4 周净减超 0.3 万亿',
          stop: up ? 'TGA 大幅重建（抽水）' : '财政部释放 TGA', horizon: '1–3 个月'
        }
      });
    }

    /* 7. SOFR - IORB */
    if (isNum(c.sofrIorb) && Math.abs(c.sofrIorb) >= 3) {
      const tight = c.sofrIorb > 0;
      push({
        id: 'funding', w: Math.abs(c.sofrIorb) / 8, sev: Math.abs(c.sofrIorb) > 8 ? 1 : 2,
        title: tight ? '回购市场偏紧：SOFR 高于准备金利率' : '回购市场偏松：资金在找去处',
        conf: conf(Math.abs(c.sofrIorb), 45, 10),
        chain: [
          { k: '数据变化', v: 'SOFR ' + nf(c.sofr, 2) + '% − IORB ' + nf(c.iorb, 2) + '% = ' + bpS(c.sofrIorb) },
          { k: '中间变量', v: tight ? '准备金稀缺，杠杆资金成本上升' : '准备金充裕，套利资金压平短端' },
          { k: '资产定价', v: tight ? '短端利率易上跳，杠杆策略（基差、套息）承压' : '短端稳定，利差交易可行' }
        ],
        text: 'SOFR 与 IORB 的背离是<b>美元资金面的高频体温计</b>。' + (tight ?
          '当 SOFR 持续高于 IORB，说明准备金已不够「充裕」，隔夜融资需要付溢价——历史上这往往领先于权益波动率上升。' :
          '当 SOFR 低于 IORB，说明资金充裕，短端有下沉压力。'),
        trade: {
          asset: tight ? '短端国债（SHY）/ 现金' : '短端套息',
          dir: tight ? '缩短久期、留现金' : '维持carry',
          logic: '资金面松紧决定杠杆成本',
          trigger: tight ? 'SOFR-IORB 扩大至 +10bp' : 'SOFR-IORB 转负',
          stop: tight ? '利差回落至 0 附近' : '利差转正', horizon: '1–4 周'
        }
      });
    }

    /* 8. 油价 + 通胀预期 */
    if (isNum(c.oilPct) && isNum(c.dBe10)) {
      const oilUp = c.oilPct > 2.5, beUp = c.dBe10 > 4;
      if (oilUp || c.oilPct < -3) {
        push({
          id: 'oil-inf', w: Math.abs(c.oilPct) / 6, sev: oilUp && beUp ? 1 : 2,
          title: oilUp ? '原油在给通胀预期重新定价' : '原油回落：通胀交易降温',
          conf: conf(Math.abs(c.oilPct), 46, 8),
          chain: [
            { k: '数据变化', v: 'WTI ' + nf(c.oil, 2) + ' 美元（' + pctS(c.oilPct) + '），10Y 盈亏平衡 ' + bpS(c.dBe10) },
            { k: '中间变量', v: oilUp ? '通胀预期↑ → 名义利率↑ 但实际利率未必跟' : '通胀预期↓ → 降息空间打开' },
            { k: '资产定价', v: oilUp ? '能源 / 资源占优；长久期成长估值受压；TIPS 受益' : '航空、消费受益；能源股承压' }
          ],
          text: '原油是<b>通胀预期最快的传导渠道</b>。WTI 报 ' + nf(c.oil, 2) + ' 美元，日内 ' + pctS(c.oilPct) +
            '，10Y 盈亏平衡 20 日 ' + bpS(c.dBe10) + '。' + (oilUp && beUp ?
              '油价与通胀预期同步上行，是典型的<b>再通胀</b>组合：资源股、能源高收益债受益，而高倍数成长股在贴现率上行中承压。' :
              '若只有油价动、通胀预期不动，更可能是<b>供给扰动</b>而非需求驱动，持续性通常较差。'),
          trade: {
            asset: oilUp ? '能源（XLE）/ TIPS（TIP）' : '航空（JETS）/ 消费',
            dir: oilUp ? '多能源' : '空能源 / 多消费',
            logic: '油价 → 通胀预期 → 贴现率',
            trigger: oilUp ? 'WTI 站稳 ' + nf(c.oil * 1.03, 0) + ' 美元' : 'WTI 跌破 ' + nf(c.oil * 0.97, 0) + ' 美元',
            stop: oilUp ? 'OPEC+ 增产 / 需求走弱' : '地缘扰动再起', horizon: '2–8 周'
          }
        });
      }
    }

    /* 9. 就业 → 政策路径 */
    if (isNum(c.pay) && isNum(c.unrate)) {
      const weak = c.pay < 60, strong = c.pay > 190;
      if (weak || strong) {
        push({
          id: 'labor', w: Math.abs(c.pay - 120) / 120, sev: weak && c.unrate > 4.2 ? 1 : 2,
          title: weak ? '就业动能转弱：衰退交易开始有数据支撑' : '就业仍强：降息预期需要收敛',
          conf: conf(Math.abs(c.pay - 120), 45, 110),
          chain: [
            { k: '数据变化', v: '非农 +' + nf(c.pay, 0) + 'k，失业率 ' + nf(c.unrate, 1) + '%' },
            { k: '中间变量', v: weak ? '降息预期↑，短端下行' : '降息预期↓，短端上行、美元偏强' },
            { k: '资产定价', v: weak ? '长端国债 + 黄金 + 防御占优' : '银行 / 周期占优，成长估值受压' }
          ],
          text: '非农是最具<b>政策定价权</b>的数据。最新月增 ' + nf(c.pay, 0) + 'k（前值 ' + nf(c.payPrev, 0) + 'k），失业率 ' +
            nf(c.unrate, 1) + '%。' + (weak ?
              '就业走弱会同时压低短端利率与盈利预期，此时<b>债券优于股票</b>，股票内部防御优于周期。' :
              '就业偏强意味着降息路径要后移，短端利率与美元易上难下，对高估值成长是逆风。'),
          trade: {
            asset: weak ? '长端国债（TLT）+ 黄金' : '短端（SHY）多 / 纳指久期减',
            dir: weak ? '多久期' : '空久期',
            logic: '就业 → 政策路径 → 短端利率',
            trigger: weak ? '失业率上破 ' + nf(c.unrate + 0.2, 1) + '%' : '非农连续两月 > 200k',
            stop: weak ? '非农反弹至 150k 以上' : '失业率快速上行', horizon: '1–2 个月'
          }
        });
      }
    }

    /* 10. 中美股市相对强弱 */
    if (isNum(c.mHs) && isNum(c.mSp)) {
      const spread = c.mHs - c.mSp;
      if (Math.abs(spread) > 4) {
        const hkStrong = spread > 0;
        push({
          id: 'ah-us', w: Math.abs(spread) / 12, sev: 3,
          title: hkStrong ? '港股相对美股走强：资金在往低估值的中国资产挪' : '美股相对港股走强：risk-on 仍在美元资产内部',
          conf: conf(Math.abs(spread), 42, 14),
          chain: [
            { k: '数据变化', v: '恒指 20 日 ' + pctS(c.mHs) + ' vs 标普 ' + pctS(c.mSp) + '，差 ' + pctS(spread) },
            { k: '中间变量', v: hkStrong ? '中国资产折价修复，南向与外资同步' : '美元资产虹吸，新兴市场折价扩大' },
            { k: '资产定价', v: hkStrong ? '港股弹性延续，A 股跟随；中概受益' : '港股相对估值更低，等待催化' }
          ],
          text: '相对强弱是<b>资金流向的结果</b>，也是均值回归的起点。当前 20 日强弱差 ' + pctS(spread) +
            '。' + (hkStrong ? '港股走强通常伴随人民币企稳与南向流入，可持续性取决于美元是否走弱。' :
              '美股独强时，港股的相对折价会被继续放大，但一旦美元转弱，港股的弹性远大于 A 股。'),
          trade: {
            asset: hkStrong ? '恒生科技（513130）/ 中概（KWEB）' : '标普（SPY），港股等信号',
            dir: hkStrong ? '多港股' : '多美股 / 观察港股',
            logic: '相对强弱 + 美元方向',
            trigger: hkStrong ? '恒指守住 20 日均线' : '美元指数转弱',
            stop: hkStrong ? '人民币重新贬值 1%' : '美股盈利下修', horizon: '4–10 周'
          }
        });
      }
    }

    /* 11. 铜金比 → 增长 vs 避险 */
    if (isNum(c.copperGold)) {
      const cg = c.copperGold;
      push({
        id: 'copper-gold', w: 0.35, sev: 3,
        title: cg > 3.4 ? '铜金比偏高：增长预期不弱' : '铜金比偏低：市场在买避险',
        conf: 44,
        chain: [
          { k: '数据变化', v: '铜/金 = ' + nf(cg, 2) + '（伦铜 ' + nf(c.copper, 0) + ' / 金 ' + nf(c.gold, 0) + '）' },
          { k: '中间变量', v: cg > 3.4 ? '工业需求预期 > 避险需求' : '避险需求 > 工业需求' },
          { k: '资产定价', v: cg > 3.4 ? '周期 / 资源占优' : '防御 / 黄金占优' }
        ],
        text: '铜金比是<b>增长与避险的相对投票</b>：铜代表工业需求，金代表货币与避险。当前 ' + nf(cg, 2) +
          '（金价 ' + nf(c.gold, 0) + ' 美元，伦铜 ' + nf(c.copper, 0) + '）。比值上行说明市场在为增长定价，下行说明在为风险定价。' +
          '这个指标不择时，但能校验你的组合是否与宏观叙事一致。',
        trade: {
          asset: cg > 3.4 ? '铜（CPER）/ 资源' : '黄金（GLD）/ 防御',
          dir: cg > 3.4 ? '偏周期' : '偏防御',
          logic: '铜金比校验宏观叙事',
          trigger: cg > 3.4 ? '铜价突破前高' : '金价创阶段新高',
          stop: '比值反向突破', horizon: '1–3 个月'
        }
      });
    }

    /* 12. 核心通胀水平 */
    if (isNum(c.corePce)) {
      const hot = c.corePce > 2.8, cool = c.corePce < 2.3;
      push({
        id: 'core-pce', w: Math.abs(c.corePce - 2.5) / 0.8, sev: hot ? 1 : 2,
        title: hot ? '核心 PCE 仍在 2.8% 以上：降息的门槛没有降低' : (cool ? '核心 PCE 接近目标：政策有宽松空间' : '核心 PCE 在目标上方徘徊'),
        conf: conf(Math.abs(c.corePce - 2.5), 46, 1.2),
        chain: [
          { k: '数据变化', v: '核心 PCE 同比 ' + nf(c.corePce, 2) + '%（核心 CPI ' + nf(c.coreCpi, 2) + '%）' },
          { k: '中间变量', v: hot ? '实际利率被动下行，政策偏紧时间拉长' : '实际利率下行，宽松预期升温' },
          { k: '资产定价', v: hot ? '长久期资产承压，价值占优' : '久期资产与黄金受益' }
        ],
        text: '核心 PCE 是美联储的<b>目标口径</b>。当前同比 ' + nf(c.corePce, 2) + '%，' +
          (hot ? '高于 2.8%，意味着「通胀已解决」的叙事站不住，降息会更谨慎，长端利率的下行空间被限制。' :
            '已接近 2% 目标，政策重心可以从通胀转向就业，这对久期资产是结构性利好。'),
        trade: {
          asset: hot ? '价值（VTV）/ 短债' : '久期（TLT）/ 黄金',
          dir: hot ? '偏价值' : '偏久期',
          logic: '通胀决定政策空间',
          trigger: hot ? '核心 PCE 连续两月 > 3%' : '核心 PCE 跌破 2.3%',
          stop: '通胀预期重新抬头', horizon: '1–2 个季度'
        }
      });
    }

    out.sort((a, b) => (b.conf * (b.sev === 1 ? 1.25 : b.sev === 2 ? 1 : 0.8)) - (a.conf * (a.sev === 1 ? 1.25 : a.sev === 2 ? 1 : 0.8)));
    return out;
  }

  /* ---------------- risk score ---------------- */
  function riskScore(c) {
    const items = [];
    const add = (name, score, note) => { if (isNum(score)) items.push({ name: name, s: clamp(score, 0, 100), note: note }); };
    if (isNum(c.vix)) add('波动率 VIX', clamp((30 - c.vix) / 15 * 100, 0, 100), nf(c.vix, 1));
    if (isNum(c.hy)) add('信用利差', clamp((520 - c.hy * 100) / 260 * 100, 0, 100), nf(c.hy * 100, 0) + 'bp');
    if (isNum(c.curve)) add('期限结构', clamp(50 + c.curve / 2, 0, 100), nf(c.curve, 0) + 'bp');
    if (isNum(c.dxy20)) add('美元', clamp(50 - c.dxy20 * 12, 0, 100), pctS(c.dxy20));
    if (isNum(c.mSp)) add('美股动量', clamp(50 + c.mSp * 5, 0, 100), pctS(c.mSp));
    if (isNum(c.nl4w)) add('净流动性', clamp(50 + c.nl4w * 120, 0, 100), nf(c.nl4w, 2) + '万亿/4w');
    if (isNum(c.cny20)) add('人民币', clamp(50 - c.cny20 * 20, 0, 100), pctS(c.cny20));
    const avg = items.length ? items.reduce((s, i) => s + i.s, 0) / items.length : null;
    return { items: items, score: avg };
  }

  function regimeLabel(score) {
    if (!isNum(score)) return { t: '数据不足', c: 'mut', d: '等待数据' };
    if (score >= 68) return { t: 'Risk-On', c: 'up', d: '风险偏好高位，顺周期与高 beta 占优' };
    if (score >= 56) return { t: '偏 Risk-On', c: 'up', d: '风险偏好偏暖，可持有风险资产' };
    if (score >= 44) return { t: '中性', c: 'mut', d: '多空力量接近，等催化' };
    if (score >= 32) return { t: '偏 Risk-Off', c: 'down', d: '风险预算收缩，控制仓位' };
    return { t: 'Risk-Off', c: 'down', d: '避险主导，现金与久期占优' };
  }

  function growthDir(c) {
    let s = 0, n = 0;
    if (isNum(c.cfnai)) { s += c.cfnai > 0 ? 1 : -1; n++; }
    if (isNum(c.wei)) { s += c.wei > 1.5 ? 1 : c.wei < 0 ? -1 : 0; n++; }
    if (isNum(c.pay)) { s += c.pay > 120 ? 1 : c.pay < 60 ? -1 : 0; n++; }
    if (isNum(c.gdp)) { s += c.gdp > 2 ? 1 : c.gdp < 1 ? -1 : 0; n++; }
    if (isNum(c.mSs)) { s += c.mSs > 0 ? 0.5 : -0.5; n++; }
    return n ? s / n : 0;
  }

  function inflDir(c) {
    let s = 0, n = 0;
    if (isNum(c.corePce)) { s += c.corePce > 2.6 ? 1 : c.corePce < 2.2 ? -1 : 0; n++; }
    if (isNum(c.dBe10)) { s += c.dBe10 > 3 ? 1 : c.dBe10 < -3 ? -1 : 0; n++; }
    if (isNum(c.be10)) { s += c.be10 > 2.4 ? 0.5 : c.be10 < 2.0 ? -0.5 : 0; n++; }
    return n ? s / n : 0;
  }

  /* =========================================================================
     RENDER
     ========================================================================= */
  function kpiCard(opts) {
    const q = opts.q;
    const val = opts.val, sub = opts.sub, foot = opts.foot;
    const c = opts.cls || cls(opts.chg);
    return '<div class="kpi' + (opts.big ? ' big' : '') + '" title="' + esc(opts.tip || '') + '">' +
      '<div class="top"><div style="min-width:0"><div class="nm">' + esc(opts.name) + '</div>' +
      '<div class="en">' + esc(opts.en || '') + '</div></div>' +
      (opts.tag ? '<span class="tag ' + (opts.tagCls || '') + '">' + esc(opts.tag) + '</span>' : '') + '</div>' +
      '<div class="v">' + val + (opts.unit ? '<em>' + esc(opts.unit) + '</em>' : '') + '</div>' +
      '<div class="d ' + c + '">' + (sub || '') + '</div>' +
      (foot ? '<div class="ft">' + foot + '</div>' : '') +
      (opts.spark ? '<div class="sp">' + opts.spark + '</div>' : '') +
      '</div>';
  }

  function qKpi(code, opts) {
    const q = quote(code);
    if (!q) return '';
    const o = opts || {};
    const c = cls(q.pct);
    return '<div class="kpi">' +
      '<div class="top"><div style="min-width:0"><div class="nm">' + esc(q.name || code) + '</div>' +
      '<div class="en">' + esc(q.en || '') + '</div></div>' +
      (o.tag ? '<span class="tag ' + (o.tagCls || '') + '">' + esc(o.tag) + '</span>' : '') + '</div>' +
      '<div class="v">' + nf(q.price, o.dec === undefined ? 2 : o.dec) + '</div>' +
      '<div class="d ' + c + '">' + sign(q.chg) + nf(q.chg, o.dec === undefined ? 2 : o.dec) +
      '<span class="mut" style="font-weight:500">' + pctS(q.pct) + '</span></div>' +
      '<div class="ft">' + esc(fmtQTime(q.time)) + '</div>' +
      '</div>';
  }

  /* ---------- 总览 ---------- */
  function renderOverview() {
    const c = ctx();
    const rs = riskScore(c);
    const rg = regimeLabel(rs.score);
    const Q = quadrant(c);
    const gd = Q.gd, idir = Q.idir;

    // hero pills
    const pills = [
      { t: '风险偏好 ' + (isNum(rs.score) ? rs.score.toFixed(0) : '—'), cls: rg.c === 'up' ? 'up' : rg.c === 'down' ? 'down' : '' },
      { t: '曲线 ' + bpS(c.curve), cls: c.curve > 0 ? 'gold' : 'down' },
      { t: '净流动性 ' + nf(c.nl, 2) + ' 万亿', cls: 'blue' },
      { t: '美元 ' + nf(c.dxy, 2), cls: isNum(c.dxy20) && c.dxy20 > 0 ? 'down' : 'up' },
      { t: 'USDCNY ' + nf(c.cny, 4), cls: 'gold' }
    ];
    $('#heroPills').innerHTML = pills.map((p) => '<span class="pill ' + p.cls + '">' + esc(p.t) + '</span>').join('');

    // 4 state cards
    const quadName = Q.name;
    const quadCls = quadName === '过热' ? 'k1' : quadName === '滞胀' ? 'k2' : quadName === '复苏' ? 'k3' : 'k4';
    const nlUp = isNum(c.nl4w) && c.nl4w > 0;
    const curveShape = !isNum(c.d10) ? '—' : (c.d10 > 3 && c.d2 < c.d10 ? '熊陡' : (c.d10 < -3 && c.d2 > c.d10 ? '牛平' : (c.d2 < -3 ? '短端抢跑' : '区间震荡')));
    $('#stateCards').innerHTML = [
      '<div class="panel state k1"><div class="lbl">Risk Regime 风险偏好</div>' +
      '<div class="val ' + rg.c + '">' + rg.t + '<small>' + (isNum(rs.score) ? rs.score.toFixed(0) + '/100' : '') + '</small></div>' +
      '<div class="desc">' + rg.d + '</div>' +
      '<div class="gauge"><div class="track"><div class="needle" style="left:' + clamp(rs.score || 50, 2, 98) + '%"></div></div>' +
      '<div class="scale"><span>Risk-Off</span><span>中性</span><span>Risk-On</span></div></div></div>',

      '<div class="panel state ' + quadCls + '"><div class="lbl">Macro Quadrant 宏观象限</div>' +
      '<div class="val">' + quadName + '<small>增长 ' + Q.gTxt + ' / 通胀 ' + Q.iTxt + '</small></div>' +
      '<div class="desc">CFNAI ' + nf(c.cfnai, 2) + '，WEI ' + nf(c.wei, 2) + '%，核心 PCE ' + nf(c.corePce, 2) + '%</div>' +
      '<div class="gauge"><div class="track" style="background:linear-gradient(90deg,#1f8a5f,#c9b98a,#c8322b)">' +
      '<div class="needle" style="left:' + clamp(50 + idir * 35, 3, 97) + '%"></div></div>' +
      '<div class="scale"><span>通缩</span><span>2%</span><span>再通胀</span></div></div></div>',

      '<div class="panel state k3"><div class="lbl">Liquidity 流动性</div>' +
      '<div class="val ' + (nlUp ? 'up' : 'down') + '">' + (nlUp ? '扩张' : '收缩') + '<small>' + (isNum(c.nl4w) ? sign(c.nl4w) + nf(c.nl4w, 3) + '万亿/4周' : '') + '</small></div>' +
      '<div class="desc">净流动性 ' + nf(c.nl, 2) + ' 万亿 · SOFR-IORB ' + bpS(c.sofrIorb) + ' · HY OAS ' + nf(c.hy, 2) + '%</div>' +
      '<div class="gauge"><div class="track" style="background:linear-gradient(90deg,#c8322b,#c9b98a,#1f8a5f)">' +
      '<div class="needle" style="left:' + clamp(50 + (c.nl4w || 0) * 110, 3, 97) + '%"></div></div>' +
      '<div class="scale"><span>抽水</span><span>持平</span><span>放水</span></div></div></div>',

      '<div class="panel state k4"><div class="lbl">Curve 期限结构</div>' +
      '<div class="val">' + curveShape + '<small>' + bpS(c.curve) + '</small></div>' +
      '<div class="desc">10Y ' + nf(c.ust10, 2) + '% · 2Y ' + nf(c.ust2, 2) + '% · 30Y ' + nf(c.ust30, 2) + '%</div>' +
      '<div class="gauge"><div class="track" style="background:linear-gradient(90deg,#1f8a5f,#c9b98a,#c8322b)">' +
      '<div class="needle" style="left:' + clamp(50 + (c.curve || 0) * 2, 3, 97) + '%"></div></div>' +
      '<div class="scale"><span>倒挂</span><span>0</span><span>陡峭</span></div></div></div>'
    ].join('');

    // KPI grid
    const kp = [];
    kp.push(qKpi('usINX', { tag: '美股' }));
    kp.push(qKpi('usNDX', { tag: '成长' }));
    kp.push(qKpi('sh000001', { tag: 'A股', tagCls: 'up' }));
    kp.push(qKpi('hkHSI', { tag: '港股', tagCls: 'gold' }));
    kp.push(kpiCard({
      name: '美债 10Y', en: 'UST 10Y', val: nf(c.ust10, 2), unit: '%',
      chg: c.d10, sub: bpS(c.d10) + '<span class="mut" style="font-weight:500">20日</span>',
      spark: spark(ser('DGS10'), '#c8322b', 62, 24), foot: '2Y ' + nf(c.ust2, 2) + '% · 曲线 ' + bpS(c.curve)
    }));
    kp.push(kpiCard({
      name: '美元指数', en: 'DXY (synthetic)', val: nf(c.dxy, 2), chg: c.dxy20,
      sub: pctS(c.dxy20) + '<span class="mut" style="font-weight:500">20日</span>',
      spark: S.data.dxy ? spark(S.data.dxy.pts, '#2b5f8a', 62, 24) : '', foot: 'ECB 交叉汇率合成'
    }));
    kp.push(qKpi('hf_GC', { tag: '避险', tagCls: 'gold' }));
    kp.push(qKpi('hf_CL', { tag: '通胀', tagCls: 'up' }));
    kp.push(kpiCard({
      name: '核心 PCE', en: 'Core PCE YoY', val: nf(c.corePce, 2), unit: '%',
      chg: c.corePce - 2.5, sub: '目标 2.0%', foot: 'CPI ' + nf(c.cpi, 2) + '% · 核心 CPI ' + nf(c.coreCpi, 2) + '%'
    }));
    kp.push(kpiCard({
      name: '高收益利差', en: 'US HY OAS', val: nf(c.hy * 100, 0), unit: 'bp',
      chg: c.dHy, sub: bpS(c.dHy) + '<span class="mut" style="font-weight:500">20日</span>',
      spark: spark(ser('BAMLH0A0HYM2'), '#a9812f', 62, 24), foot: 'IG ' + nf(c.ig * 100, 0) + 'bp'
    }));
    kp.push(kpiCard({
      name: '净流动性', en: 'Net Liquidity', val: nf(c.nl, 2), unit: '万亿',
      chg: c.nl4w, sub: (c.nl4w > 0 ? '扩张 ' : '收缩 ') + nf(Math.abs(c.nl4w), 3) + '万亿/4周',
      spark: S.data.derived && S.data.derived.net_liq ? spark(S.data.derived.net_liq.pts, '#2f7d7a', 62, 24) : '',
      foot: 'WALCL−TGA−RRP'
    }));
    kp.push(kpiCard({
      name: 'VIX', en: 'Volatility', val: nf(c.vix, 2), chg: c.vix - 20,
      sub: c.vix > 20 ? '高位' : c.vix < 14 ? '低位' : '中性', foot: '20 = 警戒线'
    }));
    $('#kpiGrid').innerHTML = kp.join('');
    $('#kpiRight').textContent = '实时 ' + (S.liveAt ? S.liveAt.toLocaleTimeString('zh-CN', { hour12: false }) : '快照');

    // signals
    const sigs = rules(c);
    $('#topSignals').innerHTML = sigs.slice(0, 3).map((s, i) => sigCard(s, i)).join('') ||
      '<div class="panel pad mut">暂无足够数据生成信号</div>';

    // charts
    if (S.data.derived && S.data.derived.net_liq) {
      chart($('#nlChart'), {
        series: [{ pts: S.data.derived.net_liq.pts, color: '#2b5f8a', area: true }], h: 168, yDec: 2
      });
      $('#nlMeta').textContent = '截至 ' + (S.data.derived.net_liq.date || '') + ' · 4周 ' + (c.nl4w > 0 ? '+' : '') + nf(c.nl4w, 3);
    }
    chart($('#curveChart'), {
      series: [
        { pts: ser('DGS10'), color: '#c8322b' },
        { pts: ser('DGS2'), color: '#2b5f8a' },
        { pts: ser('DGS30'), color: '#a9812f' }
      ], h: 168, yDec: 2
    });
    $('#curveMeta').textContent = '10Y-2Y ' + bpS(c.curve) + ' · 10Y-3M ' + bpS(c.curve3m);

    // quadrant
    const qx = clamp(50 + gd * 42, 8, 92), qy = clamp(50 + idir * 42, 8, 92);
    const dot = $('#quadDot');
    dot.style.left = qx + '%'; dot.style.bottom = qy + '%';
    $('#quadNote').innerHTML = '当前判定：<b>' + quadName + '</b>（增长' + (Q.gTxt === '↑' ? '上行' : Q.gTxt === '↓' ? '下行' : '持平') +
      '、通胀' + (Q.iTxt === '↑' ? '上行' : Q.iTxt === '↓' ? '下行' : '持平') + '）。' + quadAssetText(quadName);

    // risk bars
    $('#riskBars').innerHTML = rs.items.map((i) => {
      const col = i.s > 55 ? 'var(--up)' : i.s < 45 ? 'var(--down)' : '#a9b3bd';
      return '<div style="display:flex;align-items:center;gap:10px;margin:8px 0;font-size:12px">' +
        '<span style="width:88px;color:var(--ink3);flex:none">' + esc(i.name) + '</span>' +
        '<span style="flex:1;height:6px;background:#eef1f4;border-radius:4px;overflow:hidden">' +
        '<i style="display:block;height:100%;width:' + i.s.toFixed(0) + '%;background:' + col + '"></i></span>' +
        '<span class="mono" style="width:66px;text-align:right;color:var(--ink2);flex:none">' + esc(i.note) + '</span></div>';
    }).join('') || '<div class="mut">—</div>';
    $('#riskNote').innerHTML = '合成分 ' + (isNum(rs.score) ? rs.score.toFixed(0) : '—') + '/100，由 7 个分项等权得到：' +
      'VIX、信用利差、期限结构、美元、美股动量、净流动性、人民币。分项 >55 记为顺风，<45 记为逆风。';
  }

  function quadrant(c) {
    const gd = growthDir(c), idir = inflDir(c);
    const gTxt = gd > 0.2 ? '↑' : gd < -0.2 ? '↓' : '→';
    const iTxt = idir > 0.2 ? '↑' : idir < -0.2 ? '↓' : '→';
    let name = '过渡期';
    if (gd > 0.2 && idir > 0.2) name = '过热';
    else if (gd > 0.2 && idir < -0.2) name = '复苏';
    else if (gd < -0.2 && idir > 0.2) name = '滞胀';
    else if (gd < -0.2 && idir < -0.2) name = '衰退';
    return { gd: gd, idir: idir, gTxt: gTxt, iTxt: iTxt, name: name };
  }

  function quadAssetText(q) {
    const m = {
      '复苏': '增长上行、通胀温和，<b>股票 > 债券 > 商品</b>，成长与周期同涨，久期友好。',
      '过热': '增长与通胀同升，<b>商品 > 股票 > 债券</b>，资源与银行占优，长久期资产最脆弱。',
      '滞胀': '增长下行、通胀上行，<b>现金 / 商品 > 债券 > 股票</b>，这是最难做的象限，控制仓位优先。',
      '衰退': '增长与通胀同降，<b>债券 > 现金 > 股票</b>，久期与黄金占优，股票内部防御为主。',
      '过渡期': '增长与通胀信号互相抵消（一侧持平或数据分化），<b>不构成单一象限</b>：此时应以流动性与信用利差的方向为准，而不是硬套资产轮动表。'
    };
    return m[q] || '';
  }

  function sigCard(s, i) {
    const cls = s.sev === 1 ? 's1' : s.sev === 2 ? 's2' : 's3';
    return '<div class="panel sig ' + cls + '">' +
      '<div class="sig-hd"><div class="idx">' + (i + 1) + '</div><div class="t">' + esc(s.title) + '</div>' +
      '<div class="conf"><b>' + s.conf + '</b><s>强度</s></div></div>' +
      '<div class="chain">' + s.chain.map((n, k) =>
        '<div class="nd"><b>' + esc(n.k) + '</b>' + esc(n.v) + '</div>' +
        (k < s.chain.length - 1 ? '<div class="ar">→</div>' : '')).join('') + '</div>' +
      '<div class="txt">' + s.text + '</div>' +
      '<div class="trade">' +
      '<div class="row"><span class="k">标的</span><span class="vv"><b>' + esc(s.trade.asset) + '</b></span></div>' +
      '<div class="row"><span class="k">方向</span><span class="vv"><b>' + esc(s.trade.dir) + '</b> · ' + esc(s.trade.logic) + '</span></div>' +
      '<div class="row"><span class="k">触发</span><span class="vv">' + esc(s.trade.trigger) + '</span></div>' +
      '<div class="row"><span class="k">失效</span><span class="vv">' + esc(s.trade.stop) + '</span></div>' +
      '<div class="row"><span class="k">窗口</span><span class="vv">' + esc(s.trade.horizon) + '</span></div>' +
      '</div></div>';
  }

  /* ---------- 增长 ---------- */
  function renderGrowth() {
    const c = ctx();
    const cards = [];
    const mk = (id, extra) => {
      const o = IND(id); if (!o) return '';
      const d = o.chg;
      return kpiCard({
        name: o.label, en: o.en, val: fmtInd(o, o.last), unit: '',
        chg: d, sub: (d === null ? '—' : sign(d) + nf(d, o.dec)) + '<span class="mut" style="font-weight:500">较上期</span>',
        spark: spark(o.pts, d >= 0 ? '#c8322b' : '#1f8a5f', 58, 22),
        foot: (o.date || '') + (extra || ''), tip: o.en
      });
    };
    const g = D('gdp_saar');
    cards.push(kpiCard({
      name: '实际 GDP', en: 'Real GDP QoQ SAAR', val: nf(g && g.last, 2), unit: '%',
      chg: g && g.last, sub: '环比折年', foot: g ? g.date : '—'
    }));
    const p = D('payroll_chg');
    cards.push(kpiCard({
      name: '非农就业', en: 'Nonfarm Payrolls', val: nf(p && p.last, 0), unit: 'k',
      chg: p && p.last, sub: '月增 · 3月均值 ' + nf(p && p.avg3, 0) + 'k', foot: p ? p.date : '—'
    }));
    cards.push(mk('UNRATE'));
    cards.push(mk('ICSA'));
    cards.push(mk('JTSJOL'));
    cards.push(mk('CFNAI'));
    cards.push(mk('WEI'));
    cards.push(mk('GACDISA066MSFRBNY'));
    cards.push(mk('GACDFSA066MSFRBPHI'));
    cards.push(mk('BACTSAMFRBDAL'));
    cards.push(mk('RSAFS'));
    cards.push(mk('INDPRO'));
    cards.push(mk('CES0500000003'));
    $('#groCards').innerHTML = cards.join('');

    barLine($('#payChart'), {
      bars: (p && p.pts) ? p.pts.slice(-24) : [],
      line: ser('UNRATE').slice(-24), h: 200
    });
    $('#payMeta').textContent = p ? ('最新 ' + p.date + ' · ' + nf(p.last, 0) + 'k') : '';

    chart($('#groChart'), {
      series: [
        { pts: ser('CFNAI').slice(-36), color: '#2b5f8a' },
        { pts: ser('WEI').slice(-36), color: '#a9812f', axis: 'r' },
        { pts: ser('GACDFSA066MSFRBPHI').slice(-36), color: '#2f7d7a', axis: 'r' }
      ], h: 200, yDec: 2, zero: true
    });
    $('#cfnaiMeta').textContent = 'CFNAI ' + nf(c.cfnai, 2) + '（0 为趋势）';

    const rows = ['GDPC1', 'PAYEMS', 'UNRATE', 'ICSA', 'JTSJOL', 'CES0500000003', 'CFNAI', 'WEI',
      'INDPRO', 'NEWORDER', 'RSAFS', 'HOUST', 'UMCSENT', 'GACDISA066MSFRBNY', 'GACDFSA066MSFRBPHI', 'BACTSAMFRBDAL']
      .map((id) => IND(id)).filter(Boolean);
    $('#groTable').innerHTML = '<thead><tr><th>指标</th><th class="num">最新</th><th class="num">较上期</th>' +
      '<th class="num">较1年前</th><th>发布期</th><th>趋势</th><th>频率</th></tr></thead><tbody>' +
      rows.map((o) => {
        const lag = o.freq === 'M' ? 12 : o.freq === 'Q' ? 4 : 52;
        const y = o.pts.length > lag ? o.pts[o.pts.length - 1 - lag][1] : null;
        const diffIdx = ['CFNAI', 'WEI', 'UNRATE', 'GACDISA066MSFRBNY', 'GACDFSA066MSFRBPHI',
          'BACTSAMFRBDAL', 'UMCSENT'].indexOf(o.id) >= 0;
        const yoy = y === null ? null : (diffIdx ? (o.last - y) : (o.last / y - 1) * 100);
        return '<tr><td><b>' + esc(o.label) + '</b><span class="sub2">' + esc(o.en) + '</span></td>' +
          '<td class="num">' + fmtInd(o, o.last) + '</td>' +
          '<td class="num ' + cls(o.chg) + '">' + (o.chg === null ? '—' : sign(o.chg) + nf(o.chg, o.dec)) + '</td>' +
          '<td class="num ' + cls(yoy) + '">' + (yoy === null ? '—' : (diffIdx ? sign(yoy) + nf(yoy, o.dec) + 'pp' : pctS(yoy, 2))) + '</td>' +
          '<td class="mut">' + esc(o.date || '') + '</td>' +
          '<td>' + spark(o.pts, '#2b5f8a', 78, 20) + '</td>' +
          '<td class="mut">' + esc(o.freq) + '</td></tr>';
      }).join('') + '</tbody>';
  }

  /* ---------- 通胀 ---------- */
  function renderInflation() {
    const c = ctx();
    const cards = [];
    const yoyCard = (key, name, en, target) => {
      const o = D(key); if (!o) return '';
      const d = isNum(o.last) && isNum(o.prev) ? o.last - o.prev : null;
      return kpiCard({
        name: name, en: en, val: nf(o.last, 2), unit: '%', chg: d,
        sub: (d === null ? '—' : sign(d) + nf(d, 2) + 'pp') + '<span class="mut" style="font-weight:500">环比上月</span>',
        spark: spark(o.pts, o.last > 2.5 ? '#c8322b' : '#2b5f8a', 58, 22),
        foot: (o.date || '') + (target ? ' · 目标 ' + target : '')
      });
    };
    cards.push(yoyCard('cpi_yoy', 'CPI 同比', 'Headline CPI YoY', '2%'));
    cards.push(yoyCard('core_cpi_yoy', '核心 CPI 同比', 'Core CPI YoY', '2%'));
    cards.push(yoyCard('core_pce_yoy', '核心 PCE 同比', 'Core PCE YoY', '2%'));
    cards.push(yoyCard('ppi_yoy', 'PPI 同比', 'PPI Final Demand', ''));
    const mk = (id) => {
      const o = IND(id); if (!o) return '';
      return kpiCard({
        name: o.label, en: o.en, val: fmtInd(o, o.last), unit: '',
        chg: o.chg, sub: (o.chg === null ? '—' : sign(o.chg) + nf(o.chg, 2)) + '<span class="mut" style="font-weight:500">较上期</span>',
        spark: spark(o.pts, '#a9812f', 58, 22), foot: o.date || ''
      });
    };
    cards.push(mk('T10YIE')); cards.push(mk('T5YIE')); cards.push(mk('T5YIFR'));
    cards.push(mk('MICH')); cards.push(mk('DFII10'));
    cards.push(mk('DCOILWTICO')); cards.push(mk('PCOPPUSDM')); cards.push(mk('GASREGW'));
    $('#infCards').innerHTML = cards.join('');

    const cy = D('core_cpi_yoy'), py = D('core_pce_yoy'), hy = D('cpi_yoy');
    chart($('#cpiChart'), {
      series: [
        { pts: cy ? cy.pts.slice(-48) : [], color: '#c8322b' },
        { pts: py ? py.pts.slice(-48) : [], color: '#2b5f8a' },
        { pts: hy ? hy.pts.slice(-48) : [], color: '#a9812f', dash: true }
      ], h: 200, yDec: 1
    });
    $('#cpiMeta').textContent = '核心 CPI ' + nf(c.coreCpi, 2) + '% · 核心 PCE ' + nf(c.corePce, 2) + '%';

    chart($('#beChart'), {
      series: [
        { pts: ser('T10YIE'), color: '#c8322b' },
        { pts: ser('DFII10'), color: '#2b5f8a' },
        { pts: ser('T5YIFR'), color: '#a9812f' }
      ], h: 200, yDec: 2
    });
    $('#beMeta').textContent = '10Y BE ' + nf(c.be10, 2) + '% · 实际 ' + nf(c.real10, 2) + '%';

    const rows = ['CPIAUCSL', 'CPILFESL', 'PCEPI', 'PCEPILFE', 'PPIFIS', 'T5YIE', 'T10YIE', 'T5YIFR', 'MICH', 'DFII10', 'DCOILWTICO', 'PCOPPUSDM']
      .map((id) => IND(id)).filter(Boolean);
    $('#infTable').innerHTML = '<thead><tr><th>指标</th><th class="num">最新</th><th class="num">较上期</th>' +
      '<th>发布期</th><th>趋势</th><th>定价含义</th></tr></thead><tbody>' +
      rows.map((o) => {
        let mean = '';
        if (o.id === 'CPIAUCSL') mean = '整体通胀，受能源与食品扰动';
        else if (o.id === 'CPILFESL') mean = '剔除食品能源，政策更看重';
        else if (o.id === 'PCEPILFE') mean = '美联储目标口径，权重最高';
        else if (o.id === 'T10YIE') mean = '市场定价的 10 年通胀中枢';
        else if (o.id === 'T5YIFR') mean = '5Y5Y 远期，最干净的预期锚';
        else if (o.id === 'DFII10') mean = '黄金与成长股的第一定价变量';
        else if (o.id === 'MICH') mean = '居民调查预期，影响工资谈判';
        else if (o.id === 'DCOILWTICO') mean = '通胀预期最快的传导渠道';
        return '<tr><td><b>' + esc(o.label) + '</b><span class="sub2">' + esc(o.en) + '</span></td>' +
          '<td class="num">' + fmtInd(o, o.last) + '</td>' +
          '<td class="num ' + cls(o.chg) + '">' + (o.chg === null ? '—' : sign(o.chg) + nf(o.chg, o.dec)) + '</td>' +
          '<td class="mut">' + esc(o.date || '') + '</td>' +
          '<td>' + spark(o.pts, '#c8322b', 78, 20) + '</td>' +
          '<td class="mut" style="font-size:11.5px">' + mean + '</td></tr>';
      }).join('') + '</tbody>';
  }

  /* ---------- 流动性 ---------- */
  function renderLiquidity() {
    const c = ctx();
    const cards = [];
    const mk = (id, note) => {
      const o = IND(id); if (!o) return '';
      return kpiCard({
        name: o.label, en: o.en, val: fmtInd(o, o.last), unit: '',
        chg: o.chg, sub: (o.chg === null ? '—' : sign(o.chg) + nf(o.chg, o.dec)) + '<span class="mut" style="font-weight:500">较上期</span>',
        spark: spark(o.pts, '#2b5f8a', 58, 22), foot: (o.date || '') + (note ? ' · ' + note : '')
      });
    };
    cards.push(kpiCard({
      name: '净流动性', en: 'Net Liquidity', val: nf(c.nl, 2), unit: '万亿',
      chg: c.nl4w, sub: (c.nl4w > 0 ? '扩张 ' : '收缩 ') + nf(Math.abs(c.nl4w), 3) + '万亿/4周',
      spark: S.data.derived.net_liq ? spark(S.data.derived.net_liq.pts, '#2f7d7a', 58, 22) : '',
      foot: 'WALCL−TGA−RRP'
    }));
    cards.push(kpiCard({
      name: 'SOFR − IORB', en: 'Funding Spread', val: bpS(c.sofrIorb), unit: '',
      chg: c.sofrIorb, sub: c.sofrIorb > 0 ? '资金偏紧' : '资金偏松', foot: 'SOFR ' + nf(c.sofr, 2) + '% / IORB ' + nf(c.iorb, 2) + '%'
    }));
    cards.push(mk('DGS2')); cards.push(mk('DGS10')); cards.push(mk('DGS30'));
    cards.push(kpiCard({
      name: '10Y-2Y 利差', en: 'Curve 10Y-2Y', val: bpS(c.curve), unit: '',
      chg: c.curve, sub: c.curve > 0 ? '正斜率' : '倒挂', foot: '10Y-3M ' + bpS(c.curve3m)
    }));
    cards.push(mk('WALCL')); cards.push(mk('RRPONTSYD')); cards.push(mk('WRESBAL')); cards.push(mk('M2SL'));
    cards.push(mk('BAMLH0A0HYM2')); cards.push(mk('BAMLC0A0CM')); cards.push(mk('NFCI')); cards.push(mk('MORTGAGE30US'));
    $('#liqCards').innerHTML = cards.join('');

    chart($('#shortChart'), {
      series: [
        { pts: ser('SOFR'), color: '#c8322b' },
        { pts: ser('IORB'), color: '#2b5f8a' },
        { pts: ser('DFEDTARU'), color: '#a9812f', dash: true }
      ], h: 200, yDec: 2
    });
    chart($('#creditChart'), {
      series: [
        { pts: ser('BAMLH0A0HYM2'), color: '#c8322b' },
        { pts: ser('BAMLC0A0CM'), color: '#2b5f8a' }
      ], h: 200, yDec: 2
    });

    const rows = ['DFEDTARU', 'DFF', 'SOFR', 'IORB', 'DGS2', 'DGS10', 'DGS30', 'T10Y2Y', 'T10Y3M',
      'WALCL', 'WTREGEN', 'RRPONTSYD', 'WRESBAL', 'M2SL', 'BAMLH0A0HYM2', 'BAMLC0A0CM', 'NFCI', 'MORTGAGE30US']
      .map((id) => IND(id)).filter(Boolean);
    $('#liqTable').innerHTML = '<thead><tr><th>指标</th><th class="num">最新</th><th class="num">较上期</th>' +
      '<th class="num">20日变化</th><th>发布期</th><th>趋势</th></tr></thead><tbody>' +
      rows.map((o) => {
        const ch20 = o.pts.length > 21 ? (o.last - o.pts[o.pts.length - 21][1]) : null;
        const isBp = o.unit === '%' && o.id !== 'NFCI';
        return '<tr><td><b>' + esc(o.label) + '</b><span class="sub2">' + esc(o.en) + '</span></td>' +
          '<td class="num">' + fmtInd(o, o.last) + '</td>' +
          '<td class="num ' + cls(o.chg) + '">' + (o.chg === null ? '—' : (isBp ? bpS(o.chg * 100, 0) : sign(o.chg) + nf(o.chg, o.dec))) + '</td>' +
          '<td class="num ' + cls(ch20) + '">' + (ch20 === null ? '—' : (isBp ? bpS(ch20 * 100, 0) : sign(ch20) + nf(ch20, o.dec))) + '</td>' +
          '<td class="mut">' + esc(o.date || '') + '</td>' +
          '<td>' + spark(o.pts, '#2b5f8a', 78, 20) + '</td></tr>';
      }).join('') + '</tbody>';
  }

  /* ---------- 市场 ---------- */
  function renderMarket() {
    const c = ctx();
    const put = (sel, codes, dec) => {
      const el = $(sel); if (!el) return;
      el.innerHTML = codes.map((cd) => qKpi(cd, { dec: dec })).filter(Boolean).join('') ||
        '<div class="panel pad mut" style="font-size:12px">行情未连接</div>';
    };
    put('#mktCN', ['sh000001', 'sz399001', 'sz399006', 'sh000300', 'sh000905', 'sh000852', 'sh000688']);
    put('#mktHK', ['hkHSI', 'hkHSTECH', 'hkHSCEI']);
    put('#mktUS', ['usINX', 'usNDX', 'usIXIC', 'usDJI']);
    const vixEl = $('#mktUS');
    if (vixEl) {
      const vo = IND('VIXCLS');
      vixEl.innerHTML += kpiCard({
        name: 'VIX 波动率', en: 'CBOE VIX (FRED 日频)', val: nf(c.vix, 2),
        chg: c.vix - 20, sub: c.vix > 20 ? '高位 · 警戒' : c.vix < 14 ? '低位 · 平静' : '中性',
        spark: vo ? spark(vo.pts, '#a9812f', 58, 22) : '', foot: vo ? vo.date : ''
      });
    }
    put('#mktCMD', ['hf_GC', 'hf_SI', 'hf_CL', 'hf_OIL', 'hf_CAD', 'hf_NG']);
    put('#mktEQ', ['usNVDA', 'usAAPL', 'usMSFT', 'usGOOGL', 'usAMZN', 'usMETA', 'usTSLA', 'usTSM',
      'hk00700', 'hk09988', 'hk03690', 'hk01810', 'sh600519', 'sz300750', 'sh601318']);

    // FX
    const fx = [];
    fx.push(kpiCard({
      name: '美元指数 DXY', en: 'Synthetic (ECB)', val: nf(c.dxy, 2), chg: c.dxy20,
      sub: pctS(c.dxy20) + '<span class="mut" style="font-weight:500">20日</span>',
      spark: S.data.dxy ? spark(S.data.dxy.pts, '#2b5f8a', 58, 22) : '', foot: S.data.dxy ? S.data.dxy.date : ''
    }));
    fx.push(kpiCard({
      name: 'USD/CNY', en: (S.data.cny && S.data.cny.src) || 'Reference Rate', val: nf(c.cny, 4), chg: c.cny20,
      sub: pctS(c.cny20) + '<span class="mut" style="font-weight:500">20日</span>',
      spark: S.data.cny ? spark(S.data.cny.pts, '#c8322b', 58, 22) : '', foot: S.data.cny ? S.data.cny.date : ''
    }));
    if (S.data.cross) {
      fx.push(kpiCard({ name: 'EUR/USD', en: 'Euro', val: nf(S.data.cross.eurusd, 4), chg: null, sub: 'ECB 参考汇率', foot: S.data.dxy ? S.data.dxy.date : '' }));
      fx.push(kpiCard({ name: 'USD/JPY', en: 'Yen', val: nf(S.data.cross.usdjpy, 2), chg: null, sub: 'ECB 参考汇率', foot: S.data.dxy ? S.data.dxy.date : '' }));
    }
    $('#mktFX').innerHTML = fx.join('');

    // UST table
    const rows = [['DGS2', '2Y'], ['DGS10', '10Y'], ['DGS30', '30Y'], ['DFII10', '10Y 实际']];
    $('#ustTable').innerHTML = '<thead><tr><th>期限</th><th class="num">收益率</th><th class="num">较上期</th>' +
      '<th class="num">20日变化</th><th>日期</th><th>趋势</th></tr></thead><tbody>' +
      rows.map((r) => {
        const o = IND(r[0]); if (!o) return '';
        const ch20 = o.pts.length > 21 ? (o.last - o.pts[o.pts.length - 21][1]) * 100 : null;
        return '<tr><td><b>' + esc(r[1]) + '</b><span class="sub2">' + esc(o.en) + '</span></td>' +
          '<td class="num">' + nf(o.last, 2) + '%</td>' +
          '<td class="num ' + cls(o.chg) + '">' + bpS(o.chg * 100) + '</td>' +
          '<td class="num ' + cls(ch20) + '">' + bpS(ch20) + '</td>' +
          '<td class="mut">' + esc(o.date || '') + '</td>' +
          '<td>' + spark(o.pts, '#c8322b', 90, 20) + '</td></tr>';
      }).join('') + '</tbody>';

    const qt = quote('sh000001');
    $('#cnTime').textContent = qt ? '行情时间 ' + fmtQTime(qt.time) : '';
  }

  /* ---------- 传导 ---------- */
  function renderTransmission() {
    const c = ctx();
    const sigs = rules(c);
    const Q = quadrant(c);
    const gd = Q.gd, idir = Q.idir, quad = Q.name;

    $('#regimeBox').innerHTML =
      '<div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap;margin-bottom:10px">' +
      '<div><div class="eyebrow">当前象限</div><div style="font-size:22px;font-weight:700;letter-spacing:-.5px">' + quad + '</div></div>' +
      '<div style="flex:1;min-width:180px"><div class="eyebrow">增长方向</div>' +
      '<div style="font-size:13px;font-weight:600">' + (Q.gTxt === '↑' ? '上行' : Q.gTxt === '↓' ? '下行' : '持平') + ' <span class="mut" style="font-weight:400">（CFNAI ' + nf(c.cfnai, 2) + ' / WEI ' + nf(c.wei, 2) + '%）</span></div></div>' +
      '<div style="flex:1;min-width:180px"><div class="eyebrow">通胀方向</div>' +
      '<div style="font-size:13px;font-weight:600">' + (Q.iTxt === '↑' ? '上行' : Q.iTxt === '↓' ? '下行' : '持平') + ' <span class="mut" style="font-weight:400">（核心 PCE ' + nf(c.corePce, 2) + '% / BE ' + nf(c.be10, 2) + '%）</span></div></div>' +
      '</div><div class="note">' + quadAssetText(quad) + '</div>';

    const table = {
      '复苏': [['股票', '★★★★★', '盈利上行 + 贴现率稳定'], ['债券', '★★★', '短端友好，长端有上行风险'], ['商品', '★★★', '需求拉动'], ['黄金', '★★', '避险需求下降'], ['美元', '★★★', '取决于相对增长']],
      '过热': [['商品', '★★★★★', '供给紧 + 需求旺'], ['股票', '★★★', '价值与资源占优，成长受压'], ['债券', '★', '通胀侵蚀，久期最差'], ['黄金', '★★★', '通胀对冲'], ['美元', '★★★', '加息预期支撑']],
      '滞胀': [['商品', '★★★★', '能源与农产品'], ['现金', '★★★★', '等待更好的赔率'], ['债券', '★★', '名义利率高位震荡'], ['股票', '★', '盈利与估值双杀'], ['黄金', '★★★★', '实际利率见顶时最强']],
      '衰退': [['债券', '★★★★★', '久期是最确定的交易'], ['现金', '★★★', '但会被降息稀释'], ['股票', '★★', '防御 > 周期'], ['黄金', '★★★★', '实际利率下行'], ['商品', '★', '需求塌陷']],
      '过渡期': [['现金', '★★★', '信号分化时先保留弹药'], ['债券', '★★★', '看流动性与信用方向'], ['股票', '★★★', '结构 > 仓位，选股优先'], ['黄金', '★★★', '实际利率是锚'], ['商品', '★★★', '看铜金比定方向']]
    }[quad] || [];
    $('#quadAsset').innerHTML = '<div class="tbl-wrap"><table><thead><tr><th>资产</th><th>偏好</th><th>理由</th></tr></thead><tbody>' +
      table.map((r) => '<tr><td><b>' + r[0] + '</b></td><td class="mut">' + r[1] + '</td><td class="mut" style="font-size:12px">' + r[2] + '</td></tr>').join('') +
      '</tbody></table></div>';

    $('#allSignals').innerHTML = sigs.slice(0, 8).map((s, i) => sigCard(s, i)).join('');

    const tr = sigs.slice(0, 6);
    $('#tradeTable').innerHTML = '<thead><tr><th>#</th><th>标的</th><th>方向</th><th>核心逻辑</th>' +
      '<th>触发</th><th>失效</th><th>窗口</th><th class="num">强度</th></tr></thead><tbody>' +
      tr.map((s, i) => '<tr><td class="mut">' + (i + 1) + '</td><td><b>' + esc(s.trade.asset) + '</b></td>' +
        '<td><span class="tag ' + (s.trade.dir.indexOf('空') >= 0 || s.trade.dir.indexOf('减') >= 0 || s.trade.dir.indexOf('降') >= 0 ? 'down' : 'up') + '">' + esc(s.trade.dir) + '</span></td>' +
        '<td class="mut" style="font-size:12px">' + esc(s.trade.logic) + '</td>' +
        '<td class="mut" style="font-size:12px">' + esc(s.trade.trigger) + '</td>' +
        '<td class="mut" style="font-size:12px">' + esc(s.trade.stop) + '</td>' +
        '<td class="mut" style="font-size:12px">' + esc(s.trade.horizon) + '</td>' +
        '<td class="num">' + s.conf + '</td></tr>').join('') + '</tbody>';

    // watch list
    const watch = [];
    if (isNum(c.ust10)) watch.push('10Y 美债 <b>' + nf(c.ust10, 2) + '%</b>：上破 ' + nf(c.ust10 + 0.15, 2) + '% 触发成长股杀估值，下破 ' + nf(c.ust10 - 0.15, 2) + '% 利好久期。');
    if (isNum(c.hy)) watch.push('高收益 OAS <b>' + nf(c.hy * 100, 0) + 'bp</b>：突破 400bp 视为信用事件预警。');
    if (isNum(c.cny)) watch.push('USDCNY <b>' + nf(c.cny, 4) + '</b>：上破 ' + nf(c.cny + 0.05, 3) + ' 会压制港股与外资重仓股。');
    if (isNum(c.vix)) watch.push('VIX <b>' + nf(c.vix, 2) + '</b>：突破 25 需要降低杠杆与相关性暴露。');
    if (isNum(c.sofrIorb)) watch.push('SOFR-IORB <b>' + bpS(c.sofrIorb) + '</b>：扩大至 +10bp 说明准备金稀缺。');
    if (isNum(c.dxy)) watch.push('美元指数 <b>' + nf(c.dxy, 2) + '</b>：突破 ' + nf(c.dxy * 1.02, 1) + ' 对新兴市场是逆风。');
    $('#watchList').innerHTML = '<ul style="margin:0;padding-left:16px;font-size:12.5px;line-height:1.9;color:var(--ink2)">' +
      watch.map((w) => '<li>' + w + '</li>').join('') + '</ul>';

    $('#riskList').innerHTML =
      '<div class="warn" style="margin-bottom:10px">这是一套<b>基于当前读数的规则推演</b>，不是预测。规则会随数据变化而翻转，' +
      '请把它当作「如果…那么…」的检查清单，而不是买入理由。</div>' +
      '<ul style="margin:0;padding-left:16px;font-size:12.5px;line-height:1.9;color:var(--ink2)">' +
      '<li><b>数据滞后</b>：CPI / PCE 滞后约一个月，非农滞后一周，行情却实时——两者错位时以行情为准。</li>' +
      '<li><b>单因子失效</b>：任何一条链都可能被政策（如临时干预）、地缘或流动性事件打断。</li>' +
      '<li><b>相关性陷阱</b>：高波动期资产同涨同跌，分散化会失效，仓位比选股更重要。</li>' +
      '<li><b>口径差异</b>：美元指数为 ECB 交叉汇率合成，与 ICE DXY 存在小数级差异；净流动性为近似口径。</li>' +
      '</ul>';
  }

  /* ---------------- boot ---------------- */
  function renderAll() {
    try { renderOverview(); } catch (e) { console.error('overview', e); }
    try { renderGrowth(); } catch (e) { console.error('growth', e); }
    try { renderInflation(); } catch (e) { console.error('inflation', e); }
    try { renderLiquidity(); } catch (e) { console.error('liquidity', e); }
    try { renderMarket(); } catch (e) { console.error('market', e); }
    try { renderTransmission(); } catch (e) { console.error('transmission', e); }

    const d = S.data;
    let ageH = null;
    if (d && d.updated_utc) ageH = (Date.now() - Date.parse(d.updated_utc)) / 3600000;
    const stale = isNum(ageH) && ageH > 6;
    $('#stamp').innerHTML = (d ? d.updated_cn : '—') +
      (stale ? ' <span class="tag gold" style="font-size:9.5px">快照 ' + ageH.toFixed(0) + 'h 前</span>' : '');
    $('#stamp2').innerHTML = S.liveAt
      ? '<span class="dot-live"></span> 实时行情 ' + S.liveAt.toLocaleTimeString('zh-CN', { hour12: false })
      : '宏观快照 ' + (d ? d.counts.series : 0) + ' 序列';
    $('#footSrc').innerHTML = (d ? d.sources.join(' · ') : '') + '<br>' + (d ? d.disclaimer : '');
  }

  async function loadData(bust) {
    const url = './data.json' + (bust ? '?t=' + Date.now() : '');
    const r = await fetch(url, { cache: bust ? 'reload' : 'default' });
    if (!r.ok) throw new Error('data.json ' + r.status);
    S.data = await r.json();
  }

  async function refresh(manual) {
    const btn = $('#refresh');
    btn.classList.add('spin'); btn.disabled = true;
    try {
      if (manual) {
        await loadData(true);
        const ok = await loadQuotes();
        if (ok) parseLive();
      }
      renderAll();
      if (manual) toast('已刷新 · ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }));
    } catch (e) {
      console.error(e);
      if (manual) toast('刷新失败：' + e.message);
    } finally {
      btn.classList.remove('spin'); btn.disabled = false;
    }
  }

  function go(page) {
    const b = $('#nav button[data-p="' + page + '"]');
    if (!b) return;
    $$('#nav button').forEach((x) => x.classList.toggle('on', x === b));
    $$('.page').forEach((p) => p.classList.toggle('on', p.id === 'p-' + page));
    try { history.replaceState(null, '', '#' + page); } catch (e) { }
  }

  function bindNav() {
    $('#nav').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      go(b.dataset.p);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    window.addEventListener('hashchange', () => go((location.hash || '#ov').slice(1)));
    document.addEventListener('click', (e) => {
      const a = e.target.closest('[data-goto]');
      if (a) {
        e.preventDefault();
        const b = $('#nav button[data-p="' + a.dataset.goto + '"]');
        if (b) b.click();
      }
    });
  }

  async function boot() {
    bindNav();
    if (location.hash) go(location.hash.slice(1));
    $('#refresh').addEventListener('click', () => refresh(true));
    try {
      await loadData(false);
    } catch (e) {
      $('#stamp').textContent = '数据未就绪';
      $('#stamp2').textContent = '请运行 scripts/fetch_data.py';
      console.error(e);
      return;
    }
    renderAll();
    const ok = await loadQuotes();
    if (ok) { parseLive(); renderAll(); }
    // 每 90 秒刷新实时行情
    setInterval(async () => {
      const ok2 = await loadQuotes();
      if (ok2) { parseLive(); renderAll(); }
    }, 90000);
    // 每 10 分钟静默拉取一次宏观快照（若上游 data.json 已更新则自动反映）
    setInterval(async () => {
      try {
        const before = S.data && S.data.updated_utc;
        await loadData(true);
        if (S.data.updated_utc !== before) renderAll();
      } catch (e) { }
    }, 600000);
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
