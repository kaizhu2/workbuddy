/* =========================================================================
   GLOBAL MACRO DESK — app.js
   数据: ./data.json (FRED + AKShare + 腾讯行情 + 回测) + 浏览器直连实时行情
   ========================================================================= */
(function () {
  'use strict';

  const S = { data: null, live: {}, liveAt: null };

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
    const t = $('#toast'); if (!t) return;
    t.textContent = msg; t.classList.add('on');
    clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), 2400);
  }

  /* ---------------- data helpers ---------------- */
  const IND = (id) => (S.data && S.data.ind && S.data.ind[id]) || null;
  const CN = (id) => (S.data && S.data.cn && S.data.cn.ind && S.data.cn.ind[id]) || null;
  const CN_D = (k) => (S.data && S.data.cn && S.data.cn.derived ? S.data.cn.derived[k] : null);
  const D = (k) => (S.data && S.data.derived ? S.data.derived[k] : null);
  const ser = (id) => { const o = IND(id); return o && o.pts ? o.pts : []; };
  const cnser = (id) => { const o = CN(id); return o && o.pts ? o.pts : []; };
  const last = (id) => { const o = IND(id); return o ? o.last : null; };
  const cnlast = (id) => { const o = CN(id); return o ? o.last : null; };
  const FXROW = (en) => ((S.data && S.data.fx) || []).find((x) => x.en === en) || null;
  const fxPts = (en, n) => { const o = FXROW(en); const p = (o && o.pts) || []; return n ? p.slice(-n) : p; };
  const fxPx = (en) => { const o = FXROW(en); const q = o && o.code ? S.live[o.code] : null; return q ? q.price : (o ? o.price : null); };
  /* 近期走势折线的统一取数入口: 指数 → hist, 汇率/商品 → fx/cmd 周线 */
  function sparkFor(code, color, w, h) {
    let pts = (S.data && S.data.hist && S.data.hist[code]) || null;
    if (!pts || pts.length < 3) {
      const fx = (S.data && S.data.fx || []).find((x) => x.code === code);
      const cmd = (S.data && S.data.cmd || []).find((x) => x.code === code);
      const o = fx || cmd;
      pts = o && o.pts;
    }
    return spark(pts, color, w, h);
  }
  function dict0(pts) { const o = {}; (pts || []).forEach((p) => { o[p[0]] = p[1]; }); return o; }
  function m2UsYoy() {
    const p = ser('M2SL');
    return p.filter((x, i) => i >= 12).map((x, i) => [x[0], p[i][1] ? (x[1] / p[i][1] - 1) * 100 : null]);
  }

  function normPts(h, n) {
    if (!h || h.length < 2) return [];
    const arr = n ? h.slice(-n) : h;
    const b = arr[0][1];
    return arr.map((p) => [p[0], b ? p[1] / b : p[1]]);
  }

  function fmtInd(o, v) {
    if (!isNum(v)) return '—';
    const u = o.unit || '';
    if (u === '%') return nf(v, o.dec) + '%';
    if (u === '万亿美元') return nf(v, o.dec) + '万亿';
    if (u === '十亿美元') return nf(v, o.dec) + '十亿';
    if (u === '千人') return nf(v, 0);
    if (u === '人') return nf(v / 1000, 0) + 'k';
    if (u === '百万美元') return nf(v / 1000, 0) + '十亿';
    if (u === '亿元') return nf(v, 0) + '亿';
    if (u === '万亿元') return nf(v, 2) + '万亿';
    if (u === 'bp') return bpS(v, 0);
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
    return a ? (b / a - 1) * 100 : null;
  }

  /* ---------------- charts ---------------- */
  const W = 800;

  function svgWrap(h, inner) {
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + h + '" style="width:100%;height:auto" ' +
      'preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' + inner + '</svg>';
  }

  function chart(el, cfg) {
    if (!el) return;
    const H = cfg.h || 170, PL = 44, PR = cfg.pr === undefined ? 16 : cfg.pr, PT = 12, PB = 22;
    const all = (cfg.series || []).filter((s) => s.pts && s.pts.length > 1);
    if (!all.length) { el.innerHTML = '<div class="mut" style="padding:26px 0;font-size:12px">暂无序列</div>'; return; }

    let x0 = Infinity, x1 = -Infinity;
    all.forEach((s) => s.pts.forEach((p) => { const t = Date.parse(p[0]); if (t < x0) x0 = t; if (t > x1) x1 = t; }));
    if (!isFinite(x0) || x0 === x1) { el.innerHTML = '<div class="mut" style="padding:26px 0;font-size:12px">数据不足</div>'; return; }

    const ax = { l: { min: Infinity, max: -Infinity }, r: { min: Infinity, max: -Infinity } };
    all.forEach((s) => {
      const a = ax[s.axis || 'l'];
      s.pts.forEach((p) => { if (isNum(p[1])) { if (p[1] < a.min) a.min = p[1]; if (p[1] > a.max) a.max = p[1]; } });
    });
    const pad = (a) => {
      if (a.min === Infinity) { a.min = 0; a.max = 1; return; }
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
    for (let i = 0; i <= 3; i++) {
      const y = PT + (H - PT - PB) * i / 3;
      g += '<line class="gl" x1="' + PL + '" y1="' + y.toFixed(1) + '" x2="' + (W - PR) + '" y2="' + y.toFixed(1) + '"/>';
      const vl = ax.l.max - (ax.l.max - ax.l.min) * i / 3;
      g += '<text x="' + (PL - 6) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end">' + nf(vl, cfg.yDec === undefined ? 2 : cfg.yDec) + '</text>';
      if (ax.r.min !== Infinity) {
        const vr = ax.r.max - (ax.r.max - ax.r.min) * i / 3;
        g += '<text x="' + (W - PR + 6) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="start" fill="#b0b8c0">' + nf(vr, cfg.yDec2 === undefined ? 1 : cfg.yDec2) + '</text>';
      }
    }
    if (ax.l.min < 0 && ax.l.max > 0) {
      const yz = syL(0);
      g += '<line x1="' + PL + '" y1="' + yz.toFixed(1) + '" x2="' + (W - PR) + '" y2="' + yz.toFixed(1) + '" stroke="#cfd6dd" stroke-dasharray="3 3"/>';
    }
    if (cfg.hline !== undefined && isNum(cfg.hline)) {
      const yh = syL(cfg.hline);
      g += '<line x1="' + PL + '" y1="' + yh.toFixed(1) + '" x2="' + (W - PR) + '" y2="' + yh.toFixed(1) + '" stroke="#c8322b" stroke-dasharray="5 4" opacity=".55"/>';
      g += '<text x="' + (W - PR - 2) + '" y="' + (yh - 4).toFixed(1) + '" text-anchor="end" fill="#c8322b" font-size="10">' + esc(cfg.hlabel || '') + '</text>';
    }

    all.forEach((s, i) => {
      const sy = syOf(s);
      const d = s.pts.map((p, k) => (k ? 'L' : 'M') + sx(Date.parse(p[0])).toFixed(1) + ' ' + sy(p[1]).toFixed(1)).join(' ');
      if (s.area) {
        const id = 'ga' + i + Math.floor(Math.random() * 1e4);
        const base = (cfg.zero && ax.l.min < 0 && ax.l.max > 0) ? 0 : ax.l.min;
        const yb = sy(base);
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

    const fmtD = (t) => { const d = new Date(t); return (d.getFullYear() % 100) + '/' + (d.getMonth() + 1); };
    [[x0, 'start'], [(x0 + x1) / 2, 'middle'], [x1, 'end']].forEach((p) => {
      const x = PL + (p[0] - x0) / (x1 - x0 || 1) * (W - PL - PR);
      g += '<text x="' + x.toFixed(1) + '" y="' + (H - 5) + '" text-anchor="' + p[1] + '">' + fmtD(p[0]) + '</text>';
    });
    g += '<line class="xh" x1="0" y1="' + PT + '" x2="0" y2="' + (H - PB) + '" stroke="#98a2ad" stroke-dasharray="3 3" opacity="0"/>';
    el.innerHTML = '<div class="chart-wrap">' + svgWrap(H, g) + '<div class="chart-tip"></div></div>';

    // 交互悬停浮窗（十字线 + 精确日期与各序列读数）
    const wrap = el.firstElementChild;
    const svg = wrap && wrap.querySelector('svg');
    const tip = wrap && wrap.querySelector('.chart-tip');
    const xh = svg && svg.querySelector('.xh');
    if (svg && tip && xh) {
      const parsed = all.map((s, idx) => ({
        name: s.name || ('序列' + (idx + 1)),
        color: s.color,
        dec: s.axis === 'r' ? (cfg.yDec2 === undefined ? 2 : cfg.yDec2) : (cfg.yDec === undefined ? 2 : cfg.yDec),
        pts: s.pts.map((p) => [Date.parse(p[0]), p[0], p[1]]).filter((p) => isFinite(p[0]) && isNum(p[2]))
      }));
      const nearest = (arr, t) => {
        if (!arr.length) return null;
        let lo = 0, hi = arr.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (arr[mid][0] < t) lo = mid + 1; else hi = mid;
        }
        if (lo > 0 && Math.abs(arr[lo - 1][0] - t) < Math.abs(arr[lo][0] - t)) lo--;
        return arr[lo];
      };
      svg.addEventListener('mousemove', (ev) => {
        const rect = svg.getBoundingClientRect();
        if (!rect.width) return;
        const rx = (ev.clientX - rect.left) / rect.width * W;
        if (rx < PL || rx > W - PR) { tip.style.display = 'none'; xh.setAttribute('opacity', '0'); return; }
        const t = x0 + (rx - PL) / (W - PL - PR) * (x1 - x0);
        xh.setAttribute('x1', rx.toFixed(1)); xh.setAttribute('x2', rx.toFixed(1)); xh.setAttribute('opacity', '0.85');
        let refDate = '';
        const rows = parsed.map((s) => {
          const hit = nearest(s.pts, t);
          if (!hit) return '';
          if (!refDate) refDate = hit[1];
          return '<div class="it"><span><i style="background:' + s.color + '"></i>' + esc(s.name) + '</span><b>' + nf(hit[2], s.dec) + '</b></div>';
        }).filter(Boolean);
        if (!rows.length) return;
        tip.innerHTML = '<div class="dt">' + esc(refDate) + '</div>' + rows.join('');
        tip.style.display = 'block';
        const tx = ev.clientX - rect.left;
        const left = tx > rect.width * 0.62 ? Math.max(4, tx - tip.offsetWidth - 12) : Math.min(rect.width - tip.offsetWidth - 4, tx + 12);
        tip.style.left = left + 'px';
        tip.style.top = '8px';
      });
      svg.addEventListener('mouseleave', () => { tip.style.display = 'none'; xh.setAttribute('opacity', '0'); });
    }
  }

  function barLine(el, cfg) {
    if (!el) return;
    const H = cfg.h || 190, PL = 44, PR = 42, PT = 14, PB = 24;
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
        '" height="' + Math.max(1, hh).toFixed(1) + '" rx="1.5" fill="' + (b[1] >= 0 ? '#c8322b' : '#1f8a5f') + '" opacity=".82"/>';
    });
    if (line.length) {
      const sx = (i) => PL + i * bw + bw / 2;
      const d = line.map((p, i) => (i ? 'L' : 'M') + sx(i).toFixed(1) + ' ' + syR(p[1]).toFixed(1)).join(' ');
      g += '<path d="' + d + '" fill="none" stroke="#2b5f8a" stroke-width="1.9" stroke-linejoin="round"/>';
      const lpi = line.length - 1;
      g += '<circle cx="' + sx(lpi).toFixed(1) + '" cy="' + syR(line[lpi][1]).toFixed(1) + '" r="2.6" fill="#2b5f8a" stroke="#fff" stroke-width="1.3"/>';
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

  /* ---------------- quotes ---------------- */
  function loadQuotes() {
    return new Promise((resolve) => {
      const codes = Object.keys((S.data && S.data.quotes) || {});
      const extra = ((S.data && S.data.fx) || []).map((x) => x.code).filter(Boolean)
        .concat(((S.data && S.data.cmd) || []).map((x) => x.code).filter(Boolean));
      const all = codes.concat(extra);
      if (!all.length) return resolve(false);
      let done = false;
      const s = document.createElement('script');
      s.charset = 'gbk';
      s.src = 'https://qt.gtimg.cn/q=' + all.join(',') + '&_=' + Date.now();
      s.onload = () => { if (!done) { done = true; resolve(true); } };
      s.onerror = () => { if (!done) { done = true; resolve(false); } };
      document.head.appendChild(s);
      setTimeout(() => { if (!done) { done = true; resolve(false); } }, 9000);
    });
  }

  function parseLive() {
    const meta = (S.data && S.data.quotes) || {};
    const fxMeta = {}; ((S.data && S.data.fx) || []).forEach((x) => { if (x.code) fxMeta[x.code] = x; });
    const cmdMeta = {}; ((S.data && S.data.cmd) || []).forEach((x) => { cmdMeta[x.code] = x; });
    const codes = Object.keys(meta).concat(Object.keys(fxMeta)).concat(Object.keys(cmdMeta));
    let n = 0;
    codes.forEach((code) => {
      const raw = window['v_' + code];
      if (!raw || typeof raw !== 'string') return;
      let o = null;
      try {
        if (code.indexOf('hf_') === 0) {
          const f = raw.split(',');
          const price = parseFloat(f[0]), prev = parseFloat(f[7]);
          if (!isFinite(price)) return;
          o = { price: price, prev: prev, chg: price - prev, pct: parseFloat(f[1]), time: (f[12] || '') + ' ' + (f[6] || '') };
        } else if (code.indexOf('wh') === 0) {
          const f = raw.split('~');
          const price = parseFloat(f[3]), prev = parseFloat(f[6]);
          if (!isFinite(price)) return;
          o = { price: price, prev: prev, chg: parseFloat(f[12]), pct: parseFloat(f[13]), time: f[5] };
        } else {
          const f = raw.split('~');
          const price = parseFloat(f[3]), prev = parseFloat(f[4]);
          if (!isFinite(price)) return;
          o = { price: price, prev: prev, chg: parseFloat(f[31]), pct: parseFloat(f[32]), time: f[30] };
        }
      } catch (e) { return; }
      const m = meta[code] || fxMeta[code] || cmdMeta[code] || {};
      o.name = m.name; o.en = m.en; o.grp = m.grp;
      S.live[code] = o; n++;
    });
    if (n) S.liveAt = new Date();
    return n;
  }

  /* =========================================================================
     ENGINE
     ========================================================================= */
  function ctx() {
    const c = {};
    c.ust10 = last('DGS10'); c.ust2 = last('DGS2'); c.ust30 = last('DGS30');
    c.ust1m = last('DGS1MO'); c.ust6m = last('DGS6MO');
    c.d10 = D('ust10_chg20'); c.d2 = D('ust2_chg20'); c.d30 = D('ust30_chg20');
    c.real10 = last('DFII10'); c.real5 = last('DFII5'); c.real30 = last('DFII30');
    c.dReal = D('real10_chg20');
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
    c.cfnai = last('CFNAI'); c.wei = last('WEI');
    c.hy = last('BAMLH0A0HYM2'); c.dHy = D('hy_oas_chg20');
    c.ig = last('BAMLC0A0CM'); c.nfci = last('NFCI');
    c.nl = D('net_liq') && D('net_liq').last;
    c.nl4w = D('net_liq') && D('net_liq').chg4w;
    c.sofrIorb = D('sofr_iorb_bp');
    c.sofr = last('SOFR'); c.iorb = last('IORB'); c.effr = last('DFF');
    c.vix = last('VIXCLS');
    if (!isNum(c.vix) && quote('usVIX')) c.vix = quote('usVIX').price;
    c.dxy = S.data.dxy ? S.data.dxy.last : last('DTWEXBGS');
    // FIXED: 真正的 20 个交易日与 60 个交易日涨跌（此前误用 10 / 30 日）
    c.dxy20 = (function () { const p = S.data.dxy && S.data.dxy.pts; if (!p || p.length < 22) return null; return (p[p.length - 1][1] / p[p.length - 21][1] - 1) * 100; })();
    c.dxy60 = (function () { const p = S.data.dxy && S.data.dxy.pts; if (!p || p.length < 62) return null; return (p[p.length - 1][1] / p[p.length - 61][1] - 1) * 100; })();
    c.cny = S.data.cny ? S.data.cny.last : fxPx('USDCNY');
    c.cny20 = (function () { const p = S.data.cny && S.data.cny.pts; if (!p || p.length < 22) return null; return (p[p.length - 1][1] / p[p.length - 21][1] - 1) * 100; })();

    const q = (k) => quote(k) || {};
    c.gold = q('hf_GC').price; c.oil = q('hf_CL').price;
    c.copperLme = q('hf_CAD').price; // LME 铜 ($/吨)
    const cmdCu = ((S.data && S.data.cmd) || []).find((x) => x.en === 'Copper') || {};
    c.copper = q('hf_HG').price || cmdCu.price; // COMEX 铜 (美分/磅)
    c.goldPct = q('hf_GC').pct; c.oilPct = q('hf_CL').pct; c.copperPct = q('hf_CAD').pct || q('hf_HG').pct;
    c.spx = q('usINX'); c.ndx = q('usNDX'); c.hsi = q('hkHSI'); c.sse = q('sh000001');
    c.mSp = mom('usINX', 20); c.mHs = mom('hkHSI', 20); c.mSs = mom('sh000001', 20);
    c.goldOil = c.gold && c.oil ? c.gold / c.oil : null;
    // FIXED: 标准铜金比 = LME 铜($/吨) / 黄金($/盎司)（或 COMEX 美分/磅 × 22.0462 / 金价，合理中枢 ~3.2–4.2）
    const cuTon = isNum(c.copperLme) ? c.copperLme : (isNum(c.copper) ? c.copper * 22.0462 : null);
    c.copperGold = cuTon && c.gold ? cuTon / c.gold : null;

    /* ---- 机构宏观扩展：美国衰退 / 信贷 / 库存 / 财政 / 盈利 / MOVE / 广度 ---- */
    c.sahm = last('SAHMREALTIME');
    c.sloos = last('DRTSCILM');
    c.stlfsi = last('STLFSI4');
    c.isratio = last('ISRATIO');
    c.permit = last('PERMIT');
    c.ccDelinq = last('DRCCLACBS');
    c.psavert = last('PSAVERT');
    c.fedDebt = last('GFDEBTN');
    c.deficitGdp = last('FYFSGDA188S');
    c.expInf10 = last('EXPINF10YR');
    c.businvYoy = D('businv_yoy') && D('businv_yoy').last;
    c.capexYoy = D('capex_yoy') && D('capex_yoy').last;
    c.indproYoy = D('indpro_yoy') && D('indpro_yoy').last;
    c.retailYoy = D('retail_yoy') && D('retail_yoy').last;
    c.bankCreditYoy = D('bank_credit_yoy') && D('bank_credit_yoy').last;
    c.corpProfitYoy = D('corp_profit_yoy') && D('corp_profit_yoy').last;
    c.move = (((S.data && S.data.bond && S.data.bond.us) || {}).US_MOVE || {}).last;
    c.tp10 = (((S.data && S.data.bond && S.data.bond.us) || {}).US_TP10 || {}).last;
    c.polGap = (((S.data && S.data.bond && S.data.bond.us) || {}).US_POL_GAP || {}).last;
    c.crack321 = ((S.data && S.data.oilFund && S.data.oilFund.crack321) || {}).last;
    c.rspSpy = (((S.data && S.data.stock && S.data.stock.us) || {}).US_RSP_SPY || {});
    c.iwmSpy = (((S.data && S.data.stock && S.data.stock.us) || {}).US_IWM_SPY || {});
    c.sox = (((S.data && S.data.stock && S.data.stock.us) || {}).US_SOX || {});

    /* ---- China ---- */
    c.cnPmi = cnlast('CN_PMI_MFG'); c.cnPmiN = cnlast('CN_PMI_NMFG');
    c.cnPmi3 = CN_D('CN_PMI_3M') && CN_D('CN_PMI_3M').last;
    c.cnCpi = cnlast('CN_CPI_YOY'); c.cnPpi = cnlast('CN_PPI_YOY');
    c.cnM1 = cnlast('CN_M1_YOY'); c.cnM2 = cnlast('CN_M2_YOY');
    c.cnM1M2 = CN_D('CN_M1M2_PP') && CN_D('CN_M1M2_PP').last;
    c.cnM1M2Prev = CN_D('CN_M1M2_PP') && CN_D('CN_M1M2_PP').prev;
    c.cnCpiPpi = CN_D('CN_CPI_PPI_PP') && CN_D('CN_CPI_PPI_PP').last;
    c.cnSrf = cnlast('CN_CREDIT') || cnlast('CN_SRF_12M');
    c.cnSrf3m = (function () {
      const o = CN('CN_CREDIT') || CN('CN_SRF_12M'); if (!o || !o.pts || o.pts.length < 4) return null;
      return o.pts[o.pts.length - 1][1] - o.pts[o.pts.length - 4][1];
    })();
    c.cnSrfYoy = (function () {
      const o = CN('CN_CREDIT') || CN('CN_SRF_12M'); if (!o || !o.pts || o.pts.length < 13) return null;
      const a = o.pts[o.pts.length - 1][1], b = o.pts[o.pts.length - 13][1];
      return b ? (a / b - 1) * 100 : null;
    })();
    c.cnLoan = cnlast('CN_LOAN');
    c.cn10 = cnlast('CN_CGB10'); c.cn2 = cnlast('CN_CGB2'); c.cn30 = cnlast('CN_CGB30');
    c.cnCurve = isNum(c.cn10) && isNum(c.cn2) ? (c.cn10 - c.cn2) * 100 : null;
    c.cn10Chg20 = (function () {
      const p = cnser('CN_CGB10'); if (p.length < 21) return null; return (p[p.length - 1][1] - p[p.length - 21][1]) * 100;
    })();
    c.cnSpread = cnlast('CN_US_10Y_BP');
    c.cnSpread20 = CN_D('CN_US_10Y_CHG20');
    c.lpr1 = cnlast('CN_LPR1Y'); c.lpr5 = cnlast('CN_LPR5Y');
    c.cnGdp = cnlast('CN_GDP_YOY'); c.cnIp = cnlast('CN_IP_YOY'); c.cnRetail = cnlast('CN_RETAIL_YOY');
    c.cnExports = cnlast('CN_EXPORTS_YOY'); c.cnImports = cnlast('CN_IMPORTS_YOY');
    c.cnTradeBal = cnlast('CN_TRADE_BAL');
    c.cnFai = cnlast('CN_FAI_YOY');
    c.cnHouseYoy = cnlast('CN_HOUSE_YOY');
    c.cnTaxYoy = cnlast('CN_TAX_YOY');
    c.cnReal10 = isNum(c.cn10) && isNum(c.cnCpi) ? c.cn10 - c.cnCpi : null;
    return c;
  }

  function conf(mag, base, span) { return Math.round(clamp(base + mag / span * 30, 35, 92)); }

  function cnGrowthDir(c) {
    let s = 0, n = 0;
    if (isNum(c.cnPmi)) { s += c.cnPmi > 50 ? 1 : -1; n++; }
    if (isNum(c.cnPmi3) && isNum(c.cnPmi)) { s += c.cnPmi > c.cnPmi3 ? 0.5 : -0.5; n++; }
    if (isNum(c.cnM1M2)) { s += c.cnM1M2 > 0 ? 0.5 : -0.5; n++; }
    if (isNum(c.cnSrf3m)) { s += c.cnSrf3m > 0 ? 1 : -1; n++; }
    if (isNum(c.cnGdp)) { s += c.cnGdp > 4.5 ? 1 : c.cnGdp < 3.5 ? -1 : 0; n++; }
    return n ? s / n : 0;
  }

  function cnInflDir(c) {
    let s = 0, n = 0;
    if (isNum(c.cnCpi)) { s += c.cnCpi > 1.5 ? 1 : c.cnCpi < 0 ? -1 : 0; n++; }
    if (isNum(c.cnPpi)) { s += c.cnPpi > 1 ? 1 : c.cnPpi < -1 ? -1 : 0; n++; }
    if (isNum(c.cnCpiPpi)) { s += c.cnCpiPpi > 2 ? 0.5 : -0.5; n++; }
    return n ? s / n : 0;
  }

  function rules(c) {
    const out = [];
    const push = (o) => { if (o) out.push(o); };

    /* ---------- 美国 ---------- */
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
        text: '实际利率是黄金的第一定价变量：<b>两者长期负相关</b>。当前 ' + nf(c.real10, 2) + '%，20 日 ' + bpS(c.dReal) +
          '，' + (down ? '紧缩的实际负担在减轻，' : '现金的真实回报在变高，') + '黄金的配置价值' + (down ? '上升' : '下降') +
          '。要区分「通胀预期驱动的名义利率上行」（利好黄金）与「实际利率驱动的上行」（利空黄金）。' +
          (isNum(c.goldPct) && Math.abs(c.goldPct) > 0.3 ? '<br><b>今日背离检查</b>：金价日内 ' + pctS(c.goldPct) + '，' +
            (((down && c.goldPct > 0) || (!down && c.goldPct < 0)) ? '与规则方向一致。' : '与规则方向<b>相反</b>，说明当下由央行购金 / 避险主导，本条优先级下调。') : ''),
        trade: {
          asset: '黄金（COMEX / 沪金 / GLD）', dir: down ? '偏多' : '偏空 / 减仓',
          logic: '实际利率 ' + (down ? '见顶回落' : '继续上行'),
          trigger: down ? '10Y 实际利率跌破 ' + nf(c.real10 - 0.10, 2) + '%' : '10Y 实际利率站上 ' + nf(c.real10 + 0.10, 2) + '%',
          stop: down ? '实际利率重新站上 ' + nf(c.real10 + 0.15, 2) + '%' : '实际利率回落至 ' + nf(c.real10 - 0.15, 2) + '% 下方',
          horizon: '2–6 周'
        }
      });
    }

    if (isNum(c.d10) && isNum(c.d2)) {
      const steep = c.d10 - c.d2;
      let title = null, dir = '', text = '', asset = '', sev = 2, trg = '', stp = '', dirTag = '';
      if (steep > 12 && c.d10 > 0) {
        title = '熊陡：长端在定价财政与期限溢价'; dir = '价值 / 银行 优于 长久期成长'; dirTag = '多价值 / 空久期';
        text = '10Y ' + bpS(c.d10) + '、2Y ' + bpS(c.d2) + '，长端上行快于短端，属于<b>熊陡</b>。驱动通常不是加息预期，而是<b>期限溢价</b>（国债供给、赤字、通胀不确定性）。' +
          '贴现率抬升集中在远端现金流，<b>高久期成长股估值承压</b>，银行净息差与资源股相对占优。';
        asset = '银行 / 价值（XLF）多，纳指久期空'; sev = 1;
        trg = '10Y-2Y 走阔至 ' + nf((c.curve || 0) + 15, 0) + 'bp 以上'; stp = '长端回落、利差收敛 15bp';
      } else if (steep < -8 && c.d10 > 0) {
        title = '熊平：短端在收紧，长端没跟'; dir = '久期中性偏短，金融股相对占优'; dirTag = '缩短久期';
        text = '2Y ' + bpS(c.d2) + ' 快于 10Y ' + bpS(c.d10) + ' 上行，曲线<b>熊平</b>——短端在定价更紧的政策路径或资金面压力，长端因增长担忧没有跟上。' +
          '这是对股票最不友好的组合之一：<b>贴现率上行 + 增长预期下修</b>。';
        asset = '短端（SHY）/ 银行（XLF）；减长久期成长'; sev = 1;
        trg = '2Y 上行至 ' + nf((c.ust2 || 0) + 0.15, 2) + '%'; stp = '短端回落、曲线重新走陡';
      } else if (steep < -8 && c.d10 < 0) {
        title = '牛平：市场在买衰退保险'; dir = '久期（长端国债）占优'; dirTag = '多久期';
        text = '10Y ' + bpS(c.d10) + '、2Y ' + bpS(c.d2) + '，长端下行更快，<b>牛平</b>通常出现在降息预期升温或避险需求上升时。' +
          '这是增长与通胀的双重下修，股票端应<b>降低周期暴露</b>。';
        asset = '长端美债（TLT）多，周期股减'; sev = 1;
        trg = '10Y 跌破 ' + nf((c.ust10 || 0) - 0.15, 2) + '%'; stp = '10Y 反弹回 ' + nf((c.ust10 || 0) + 0.12, 2) + '%';
      } else if (steep > 12 && c.d10 < 0) {
        title = '牛陡：降息交易已经启动'; dir = '短端国债 + 成长股'; dirTag = '多久期 / 多成长';
        text = '2Y ' + bpS(c.d2) + ' 下行快于 10Y ' + bpS(c.d10) + '，曲线<b>牛陡</b>——市场在抢跑降息。牛陡初期，2Y 快速下行 → 美元走弱 → 成长与黄金同时受益；' +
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

    if (isNum(c.dHy) && Math.abs(c.dHy) >= 15) {
      const widen = c.dHy > 0;
      push({
        id: 'credit', w: Math.abs(c.dHy) / 40, sev: Math.abs(c.dHy) > 40 ? 1 : 2,
        title: widen ? '信用利差走阔：风险预算在收缩' : '信用利差收窄：风险偏好在修复',
        conf: conf(Math.abs(c.dHy), 45, 60),
        chain: [
          { k: '数据变化', v: '高收益 OAS ' + bpS(c.dHy) + '（20日）→ ' + nf(c.hy, 2) + '%' },
          { k: '中间变量', v: widen ? '违约预期↑，融资成本↑' : '违约预期↓，再融资窗口打开' },
          { k: '资产定价', v: widen ? '小盘 / 高杠杆 / 高收益债承压' : '高 beta、小盘、可转债受益' }
        ],
        text: '信用利差是<b>最诚实的风险温度计</b>，比股价更早反映融资条件。当前 HY OAS ' + nf(c.hy * 100, 0) + 'bp，20 日' +
          (widen ? '走阔 ' : '收窄 ') + nf(Math.abs(c.dHy), 0) + 'bp。' +
          (widen ? '若突破 400bp，信用事件概率显著上升，回撤往往不是估值问题而是<b>流动性问题</b>。' : '融资条件改善对小盘与高杠杆企业最友好。'),
        trade: {
          asset: widen ? '减：高收益债（HYG）、罗素 2000' : '加：小盘（IWM）、可转债',
          dir: widen ? '降风险' : '加风险', logic: '信用利差方向即风险预算方向',
          trigger: widen ? 'HY OAS 突破 ' + nf(c.hy + 0.30, 2) + '%' : 'HY OAS 回落至 ' + nf(Math.max(2.6, c.hy - 0.25), 2) + '%',
          stop: widen ? '利差重新收窄 20bp' : '利差再度走阔 25bp', horizon: '2–6 周'
        }
      });
    }

    if (isNum(c.vix) && c.vix >= 20) push({
      id: 'vix', w: (c.vix - 18) / 12, sev: c.vix >= 27 ? 1 : 2,
      title: '波动率处于高位：先管仓位，再谈方向',
      conf: conf(c.vix - 18, 45, 14),
      chain: [
        { k: '数据变化', v: 'VIX ' + nf(c.vix, 2) + (c.vix >= 27 ? '（恐慌区）' : '（警戒区）') },
        { k: '中间变量', v: '风险预算被动收缩，做市商 gamma 转为负' },
        { k: '资产定价', v: '相关性趋近 1，分散化失效；小盘与高 beta 跌幅放大' }
      ],
      text: 'VIX ' + nf(c.vix, 2) + '，高于 20 的警戒线。这个位置的特征是<b>个股相关性上升、板块轮动失效</b>，选股 alpha 被 beta 淹没。' +
        'VIX 冲高后的 5–10 个交易日通常是<b>减仓与对冲窗口</b>，而不是抄底窗口，除非信用利差同步收窄。',
      trade: {
        asset: '指数对冲（SPY put spread）', dir: '买保护',
        logic: '波动率高位 + 相关性上升，对冲比个股下跌更便宜',
        trigger: 'VIX 上穿 ' + nf(c.vix + 3, 0), stop: 'VIX 回落至 17 下方且 HY OAS 收窄', horizon: '1–4 周'
      }
    });

    if (isNum(c.nl4w)) {
      const up = c.nl4w > 0;
      push({
        id: 'netliq', w: Math.abs(c.nl4w) / 0.35, sev: Math.abs(c.nl4w) > 0.25 ? 1 : 2,
        title: up ? '净流动性在扩张：估值的分母在放松' : '净流动性在收缩：分母在收紧',
        conf: conf(Math.abs(c.nl4w) * 100, 46, 40),
        chain: [
          { k: '数据变化', v: '净流动性 4 周 ' + (up ? '+' : '') + nf(c.nl4w, 3) + ' 万亿 → ' + nf(c.nl, 2) + ' 万亿' },
          { k: '中间变量', v: up ? '准备金充裕，回购利率稳定' : '准备金消耗，融资利率易上跳' },
          { k: '资产定价', v: up ? '风险资产估值扩张，久期与高 beta 受益' : '估值收缩，先杀倍数后杀盈利' }
        ],
        text: '净流动性 = 美联储总资产 − TGA − RRP，近似「真正流入市场的准备金」。过去 4 周 ' + (up ? '+' : '') + nf(c.nl4w, 3) + ' 万亿美元。' +
          (up ? '扩张期通常对应倍数抬升与信用利差收窄。' : '收缩期往往先体现为回购利率上跳（看 SOFR−IORB），再传导到信用利差与估值。'),
        trade: {
          asset: up ? '纳指（QQQ）/ 高 beta' : '降低高估值暴露，持有短债',
          dir: up ? '加风险' : '降风险', logic: '流动性方向决定倍数方向',
          trigger: up ? '净流动性继续 4 周净增' : '净流动性 4 周净减超 0.3 万亿',
          stop: up ? 'TGA 大幅重建（抽水）' : '财政部释放 TGA', horizon: '1–3 个月'
        }
      });
    }

    if (isNum(c.sofrIorb) && Math.abs(c.sofrIorb) >= 3) {
      const tight = c.sofrIorb > 0;
      push({
        id: 'funding', w: Math.abs(c.sofrIorb) / 8, sev: Math.abs(c.sofrIorb) > 8 ? 1 : 2,
        title: tight ? '回购市场偏紧：SOFR 高于准备金利率' : '回购市场偏松：资金在找去处',
        conf: conf(Math.abs(c.sofrIorb), 45, 10),
        chain: [
          { k: '数据变化', v: 'SOFR ' + nf(c.sofr, 2) + '% − IORB ' + nf(c.iorb, 2) + '% = ' + bpS(c.sofrIorb) },
          { k: '中间变量', v: tight ? '准备金稀缺，杠杆资金成本上升' : '准备金充裕，套利资金压平短端' },
          { k: '资产定价', v: tight ? '短端利率易上跳，杠杆策略承压' : '短端稳定，利差交易可行' }
        ],
        text: 'SOFR 与 IORB 的背离是<b>美元资金面的高频体温计</b>。' + (tight ?
          'SOFR 持续高于 IORB 说明准备金已不够充裕，隔夜融资需要付溢价——历史上这往往领先于权益波动率上升。' :
          'SOFR 低于 IORB 说明资金充裕，短端有下沉压力。'),
        trade: {
          asset: tight ? '短端国债（SHY）/ 现金' : '短端套息',
          dir: tight ? '缩短久期、留现金' : '维持 carry', logic: '资金面松紧决定杠杆成本',
          trigger: tight ? 'SOFR-IORB 扩大至 +10bp' : 'SOFR-IORB 转负',
          stop: tight ? '利差回落至 0 附近' : '利差转正', horizon: '1–4 周'
        }
      });
    }

    if (isNum(c.oilPct) && isNum(c.dBe10) && (c.oilPct > 2.5 || c.oilPct < -3)) {
      const oilUp = c.oilPct > 2.5;
      push({
        id: 'oil-inf', w: Math.abs(c.oilPct) / 6, sev: oilUp && c.dBe10 > 4 ? 1 : 2,
        title: oilUp ? '原油在给通胀预期重新定价' : '原油回落：通胀交易降温',
        conf: conf(Math.abs(c.oilPct), 46, 8),
        chain: [
          { k: '数据变化', v: 'WTI ' + nf(c.oil, 2) + ' 美元（' + pctS(c.oilPct) + '），10Y 盈亏平衡 ' + bpS(c.dBe10) },
          { k: '中间变量', v: oilUp ? '通胀预期↑ → 名义利率↑ 但实际利率未必跟' : '通胀预期↓ → 降息空间打开' },
          { k: '资产定价', v: oilUp ? '能源 / 资源占优；长久期成长受压' : '航空、消费受益；能源承压' }
        ],
        text: '原油是<b>通胀预期最快的传导渠道</b>。WTI ' + nf(c.oil, 2) + ' 美元，日内 ' + pctS(c.oilPct) + '，10Y 盈亏平衡 20 日 ' + bpS(c.dBe10) + '。' +
          (oilUp && c.dBe10 > 4 ? '油价与通胀预期同步上行，是典型的<b>再通胀</b>组合。' : '若只有油价动、通胀预期不动，更可能是<b>供给扰动</b>，持续性较差。'),
        trade: {
          asset: oilUp ? '能源（XLE）/ TIPS（TIP）' : '航空（JETS）/ 消费',
          dir: oilUp ? '多能源' : '空能源 / 多消费', logic: '油价 → 通胀预期 → 贴现率',
          trigger: oilUp ? 'WTI 站稳 ' + nf(c.oil * 1.03, 0) + ' 美元' : 'WTI 跌破 ' + nf(c.oil * 0.97, 0) + ' 美元',
          stop: oilUp ? 'OPEC+ 增产 / 需求走弱' : '地缘扰动再起', horizon: '2–8 周'
        }
      });
    }

    if (isNum(c.pay) && isNum(c.unrate)) {
      const weak = c.pay < 60, strong = c.pay > 190;
      if (weak || strong) push({
        id: 'labor', w: Math.abs(c.pay - 120) / 120, sev: weak && c.unrate > 4.2 ? 1 : 2,
        title: weak ? '就业动能转弱：衰退交易开始有数据支撑' : '就业仍强：降息预期需要收敛',
        conf: conf(Math.abs(c.pay - 120), 45, 110),
        chain: [
          { k: '数据变化', v: '非农 +' + nf(c.pay, 0) + 'k，失业率 ' + nf(c.unrate, 1) + '%' },
          { k: '中间变量', v: weak ? '降息预期↑，短端下行' : '降息预期↓，短端上行、美元偏强' },
          { k: '资产定价', v: weak ? '长端国债 + 黄金 + 防御占优' : '银行 / 周期占优，成长估值受压' }
        ],
        text: '非农是最具<b>政策定价权</b>的数据。最新月增 ' + nf(c.pay, 0) + 'k（前值 ' + nf(c.payPrev, 0) + 'k），失业率 ' + nf(c.unrate, 1) + '%。' +
          (weak ? '就业走弱会同时压低短端利率与盈利预期，此时<b>债券优于股票</b>。' : '就业偏强意味着降息路径后移，短端与美元易上难下。'),
        trade: {
          asset: weak ? '长端国债（TLT）+ 黄金' : '短端（SHY）多 / 纳指久期减',
          dir: weak ? '多久期' : '空久期', logic: '就业 → 政策路径 → 短端利率',
          trigger: weak ? '失业率上破 ' + nf(c.unrate + 0.2, 1) + '%' : '非农连续两月 > 200k',
          stop: weak ? '非农反弹至 150k 以上' : '失业率快速上行', horizon: '1–2 个月'
        }
      });
    }

    if (isNum(c.copperGold)) {
      const cg = c.copperGold;
      push({
        id: 'copper-gold', w: 0.35, sev: 3,
        title: cg > 3.6 ? '铜金比偏强：工业需求定价高于避险' : '铜金比偏低：避险与货币属性压过工业周期',
        conf: 46,
        chain: [
          { k: '数据变化', v: '铜/金 = ' + nf(cg, 2) + '（LME 铜 ' + nf(c.copperLme || (c.copper * 22.0462), 0) + ' $/吨 ÷ 黄金 ' + nf(c.gold, 0) + ' $/盎司）' },
          { k: '中间变量', v: cg > 3.6 ? '工业需求预期 > 避险需求' : '避险与去美元化需求 > 工业需求' },
          { k: '资产定价', v: cg > 3.6 ? '周期 / 有色占优' : '黄金 / 防御占优' }
        ],
        text: '铜金比是<b>全球增长与避险的相对投票</b>：铜代表工业需求，金代表货币与避险。当前比值 ' + nf(cg, 2) +
          '（历史正常中枢约 3.5–4.5）。比值走强指向全球制造业扩张与长端利率上行压力；偏低则说明避险/央行购金主导市场。',
        trade: {
          asset: cg > 3.6 ? '铜（CPER）/ 有色周期' : '黄金（GLD）/ 防御',
          dir: cg > 3.6 ? '偏周期' : '偏防御', logic: '铜金比校验宏观叙事',
          trigger: cg > 3.6 ? '铜价突破前高' : '金价创阶段新高',
          stop: '比值反向突破 60 日均线', horizon: '1–3 个月'
        }
      });
    }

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
        text: '核心 PCE 是美联储的<b>目标口径</b>。当前 ' + nf(c.corePce, 2) + '%，' +
          (hot ? '高于 2.8%，「通胀已解决」的叙事站不住，长端下行空间被限制。' : '接近 2% 目标，政策重心可以从通胀转向就业。'),
        trade: {
          asset: hot ? '价值（VTV）/ 短债' : '久期（TLT）/ 黄金',
          dir: hot ? '偏价值' : '偏久期', logic: '通胀决定政策空间',
          trigger: hot ? '核心 PCE 连续两月 > 3%' : '核心 PCE 跌破 2.3%',
          stop: '通胀预期重新抬头', horizon: '1–2 个季度'
        }
      });
    }

    /* ---------- 中国 ---------- */
    if (isNum(c.cnSrf3m) && isNum(c.cnSrf)) {
      const up = c.cnSrf3m > 0;
      push({
        id: 'cn-credit', w: Math.abs(c.cnSrf3m) / 1.2, sev: Math.abs(c.cnSrf3m) > 0.8 ? 1 : 2,
        title: up ? '社融脉冲回升：信用在扩张' : '社融脉冲回落：信用在收缩',
        conf: conf(Math.abs(c.cnSrf3m) * 40, 46, 30),
        chain: [
          { k: '数据变化', v: '社融 12M 滚动 ' + nf(c.cnSrf, 2) + ' 万亿，3 个月 ' + (up ? '+' : '') + nf(c.cnSrf3m, 2) + ' 万亿' },
          { k: '中间变量', v: up ? '实体融资需求↑ → 名义增长与企业盈利的领先指标' : '融资需求↓ → 盈利预期下修，资金淤积在银行间' },
          { k: '资产定价', v: up ? 'A 股顺周期、银行、工业品受益；信用下沉可行' : '红利与长久期国债占优，周期股承压' }
        ],
        text: '社融是<b>中国资产最重要的领先指标</b>：12 个月滚动社融的拐点通常领先 A 股非金融盈利 1–2 个季度。当前 ' + nf(c.cnSrf, 2) +
          ' 万亿，近 3 个月 ' + (up ? '增加 ' : '减少 ') + nf(Math.abs(c.cnSrf3m), 2) + ' 万亿，同比 ' + pctS(c.cnSrfYoy) + '。' +
          (up ? '信用扩张期，A 股的顺周期与银行板块胜率更高。' : '信用收缩期，指数级别行情需要政策或流动性外生驱动，结构上偏向红利与久期。'),
        trade: {
          asset: up ? '沪深300 / 银行 ETF / 工业品' : '红利低波 / 30 年国债 ETF',
          dir: up ? '加中国 beta' : '降 beta、加久期',
          logic: '信用脉冲 → 盈利预期 → 指数方向',
          trigger: up ? '社融滚动同比转正并连续 2 月回升' : '社融滚动同比继续下行',
          stop: up ? '社融再度回落' : '政策强刺激 / 降准降息', horizon: '1–2 个季度'
        }
      });
    }

    if (isNum(c.cnM1M2)) {
      const up = isNum(c.cnM1M2Prev) ? c.cnM1M2 > c.cnM1M2Prev : c.cnM1M2 > 0;
      push({
        id: 'cn-m1m2', w: Math.abs(c.cnM1M2) / 6, sev: 2,
        title: up ? 'M1−M2 剪刀差走阔：资金在活化' : 'M1−M2 剪刀差收窄：资金在沉淀',
        conf: conf(Math.abs(c.cnM1M2), 45, 8),
        chain: [
          { k: '数据变化', v: 'M1 ' + nf(c.cnM1, 1) + '% − M2 ' + nf(c.cnM2, 1) + '% = ' + nf(c.cnM1M2, 1) + 'pp' },
          { k: '中间变量', v: up ? '企业活期存款回升，投资与交易意愿修复' : '资金停留在定期与理财，实体投资意愿弱' },
          { k: '资产定价', v: up ? 'A 股风险偏好上行，小盘与成长弹性更大' : '债强股弱，红利与短债占优' }
        ],
        text: 'M1−M2 剪刀差是<b>中国风险偏好的体温计</b>：M1 代表可随时动用的资金，M2 代表沉淀的广义货币。' +
          '当前 ' + nf(c.cnM1M2, 1) + 'pp（M1 ' + nf(c.cnM1, 1) + '% / M2 ' + nf(c.cnM2, 1) + '%）。' +
          (up ? '剪刀差走阔通常伴随 A 股成交放大与风格向成长切换。' : '剪刀差收窄说明资金不愿进入实体与股市，指数以震荡为主。'),
        trade: {
          asset: up ? '中证1000 / 创业板' : '红利 / 短债',
          dir: up ? '偏成长' : '偏防御', logic: 'M1−M2 → 风险偏好',
          trigger: up ? '剪刀差连续 2 月走阔' : '剪刀差继续收窄',
          stop: up ? 'M1 增速回落' : '降息 / 稳增长政策落地', horizon: '1–2 个季度'
        }
      });
    }

    if (isNum(c.cnSpread)) {
      const narrow = isNum(c.cnSpread20) ? c.cnSpread20 > 0 : c.cnSpread > -150;
      push({
        id: 'cn-us-spread', w: Math.abs(c.cnSpread) / 400, sev: 1,
        title: narrow ? '中美利差收窄：人民币资产的相对吸引力在修复' : '中美利差深度倒挂：人民币资产仍在承受折价',
        conf: conf(Math.abs(c.cnSpread) / 4, 50, 100),
        chain: [
          { k: '数据变化', v: '中债 10Y ' + nf(c.cn10, 2) + '% − 美债 10Y ' + nf(c.ust10, 2) + '% = ' + bpS(c.cnSpread) + '（20日 ' + bpS(c.cnSpread20) + '）' },
          { k: '中间变量', v: narrow ? '套息资金流出压力减轻，汇率与外资风险预算改善' : '持有人民币资产需要额外的汇率与利差补偿，外资倾向低配' },
          { k: '资产定价', v: narrow ? '港股弹性 > A 股；外资重仓股与中概受益' : '港股（外资定价）压力更大；出口链相对占优' }
        ],
        text: '中美 10Y 利差是<b>人民币资产的外部贴现率</b>。当前 ' + bpS(c.cnSpread) + '，20 日变化 ' + bpS(c.cnSpread20) + '。' +
          '深度倒挂意味着外资持有 A/H 股要承担汇兑与机会成本，往往先减仓再谈基本面；利差收窄则容易出现「汇率企稳 + 估值修复」的双击。' +
          '<b>港股对利差与美元的敏感度高于 A 股</b>，因为它由外资边际定价。',
        trade: {
          asset: narrow ? '恒生科技 / 中概（KWEB）' : '港股减仓 / 出口链',
          dir: narrow ? '加港股 beta' : '降港股 beta', logic: '利差 → 汇率 → 外资流向',
          trigger: narrow ? '利差回到 ' + bpS(c.cnSpread + 40) + ' 以上' : '利差跌破 ' + bpS(c.cnSpread - 40),
          stop: narrow ? '利差重新走阔 40bp' : '利差收窄 40bp', horizon: '4–12 周'
        }
      });
    }

    if (isNum(c.cnPmi)) {
      const boom = c.cnPmi >= 50;
      push({
        id: 'cn-pmi', w: Math.abs(c.cnPmi - 50) / 3, sev: 2,
        title: boom ? '制造业 PMI 在荣枯线上：生产端仍在扩张' : '制造业 PMI 低于荣枯线：生产端在收缩',
        conf: conf(Math.abs(c.cnPmi - 50), 48, 2.5),
        chain: [
          { k: '数据变化', v: '制造业 PMI ' + nf(c.cnPmi, 1) + '（非制造业 ' + nf(c.cnPmiN, 1) + '，3M 均值 ' + nf(c.cnPmi3, 1) + '）' },
          { k: '中间变量', v: boom ? '新订单与生产扩张，工业品需求有支撑' : '订单不足，库存被动累积' },
          { k: '资产定价', v: boom ? '周期股与工业金属占优' : '防御与政策博弈为主，工业品承压' }
        ],
        text: 'PMI 是<b>环比扩散指数</b>，50 是荣枯线。当前制造业 ' + nf(c.cnPmi, 1) + '、非制造业 ' + nf(c.cnPmiN, 1) + '。' +
          (boom ? '站上荣枯线且 3 个月均值 ' + nf(c.cnPmi3, 1) + '，说明扩张有持续性，利好周期与工业品。' :
            '低于荣枯线，说明生产端仍在收缩，此时政策预期比基本面更重要。'),
        trade: {
          asset: boom ? '有色 / 化工 / 工程机械' : '红利 / 债',
          dir: boom ? '偏周期' : '偏防御', logic: 'PMI → 工业需求 → 周期盈利',
          trigger: boom ? 'PMI 连续 3 月 > 50.5' : 'PMI 回升至 50 以上',
          stop: boom ? 'PMI 跌破 49.5' : 'PMI 继续下行', horizon: '1–2 个季度'
        }
      });
    }

    if (isNum(c.cnCpiPpi)) {
      push({
        id: 'cn-cpi-ppi', w: Math.abs(c.cnCpiPpi) / 8, sev: 3,
        title: c.cnCpiPpi > 0 ? 'CPI 高于 PPI：利润在向下游与消费倾斜' : 'PPI 高于 CPI：利润集中在上游',
        conf: conf(Math.abs(c.cnCpiPpi), 44, 8),
        chain: [
          { k: '数据变化', v: 'CPI ' + nf(c.cnCpi, 1) + '% − PPI ' + nf(c.cnPpi, 1) + '% = ' + nf(c.cnCpiPpi, 1) + 'pp' },
          { k: '中间变量', v: c.cnCpiPpi > 0 ? '下游成本压力小、提价能力恢复' : '上游挤压中下游毛利' },
          { k: '资产定价', v: c.cnCpiPpi > 0 ? '消费、食品饮料、家电占优' : '资源、上游材料占优，中游制造承压' }
        ],
        text: 'CPI−PPI 剪刀差决定<b>利润在产业链上的分配</b>。当前 ' + nf(c.cnCpiPpi, 1) + 'pp。' +
          (c.cnCpiPpi > 0 ? '下游毛利改善，消费与中游制造的盈利弹性更大。' : '上游涨价挤压中下游，配置上偏资源、回避中游制造。'),
        trade: {
          asset: c.cnCpiPpi > 0 ? '消费（食品饮料 / 家电）' : '资源（煤炭 / 有色）',
          dir: c.cnCpiPpi > 0 ? '偏消费' : '偏上游', logic: '剪刀差 → 利润分配',
          trigger: '剪刀差方向反转', stop: 'PPI 大幅波动', horizon: '1–2 个季度'
        }
      });
    }

    if (isNum(c.cn10Chg20) && Math.abs(c.cn10Chg20) >= 8) {
      const down = c.cn10Chg20 < 0;
      push({
        id: 'cn-rates', w: Math.abs(c.cn10Chg20) / 25, sev: 2,
        title: down ? '中债长端下行：国内贴现率在下降' : '中债长端上行：债市在给政策转向定价',
        conf: conf(Math.abs(c.cn10Chg20), 45, 20),
        chain: [
          { k: '数据变化', v: '中债 10Y ' + nf(c.cn10, 2) + '%，20 日 ' + bpS(c.cn10Chg20) },
          { k: '中间变量', v: down ? '无风险利率下行，股债性价比向股票倾斜' : '利率上行压制估值，资金回流存款与理财' },
          { k: '资产定价', v: down ? '成长与高股息同时受益，长久期资产占优' : '高估值成长承压，价值与短久期占优' }
        ],
        text: '中债 10Y 是<b>A 股的贴现率锚</b>。当前 ' + nf(c.cn10, 2) + '%，20 日 ' + bpS(c.cn10Chg20) + '，中美利差 ' + bpS(c.cnSpread) + '。' +
          (down ? '利率下行期，股债性价比（ERP）抬升，成长股的估值弹性更大。' : '利率上行期，估值扩张受限，配置向现金流确定的资产集中。'),
        trade: {
          asset: down ? '创业板 / 30 年国债 ETF' : '红利低波 / 短债',
          dir: down ? '加久期' : '降久期', logic: '无风险利率 → 贴现率 → 估值',
          trigger: down ? '10Y 跌破 ' + nf(c.cn10 - 0.08, 2) + '%' : '10Y 站上 ' + nf(c.cn10 + 0.08, 2) + '%',
          stop: '方向反转 15bp', horizon: '4–12 周'
        }
      });
    }

    out.sort((a, b) => (b.conf * (b.sev === 1 ? 1.25 : b.sev === 2 ? 1 : 0.8)) - (a.conf * (a.sev === 1 ? 1.25 : a.sev === 2 ? 1 : 0.8)));
    out.forEach((x) => { x.rg = String(x.id || '').indexOf('cn-') === 0 ? 'cn' : 'us'; });
    return out;
  }

  /* ---------------- scores ---------------- */
  function riskScore(c) {
    const items = [];
    const add = (name, score, note) => { if (isNum(score)) items.push({ name: name, s: clamp(score, 0, 100), note: note }); };
    if (isNum(c.vix)) add('波动率 VIX', clamp((30 - c.vix) / 15 * 100, 0, 100), nf(c.vix, 1));
    if (isNum(c.hy)) add('信用利差', clamp((520 - c.hy * 100) / 260 * 100, 0, 100), nf(c.hy * 100, 0) + 'bp');
    if (isNum(c.curve)) add('期限结构', clamp(50 + c.curve / 2, 0, 100), nf(c.curve, 0) + 'bp');
    if (isNum(c.dxy20)) add('美元', clamp(50 - c.dxy20 * 12, 0, 100), pctS(c.dxy20));
    if (isNum(c.mSp)) add('美股动量', clamp(50 + c.mSp * 5, 0, 100), pctS(c.mSp));
    if (isNum(c.nl4w)) add('净流动性', clamp(50 + c.nl4w * 120, 0, 100), nf(c.nl4w, 2) + '万亿/4w');
    if (isNum(c.cnM1M2)) add('M1−M2', clamp(50 + c.cnM1M2 * 6, 0, 100), nf(c.cnM1M2, 1) + 'pp');
    if (isNum(c.cnSrf3m)) add('社融脉冲', clamp(50 + c.cnSrf3m * 25, 0, 100), nf(c.cnSrf3m, 2) + '万亿/3m');
    if (isNum(c.mSs)) add('A 股动量', clamp(50 + c.mSs * 5, 0, 100), pctS(c.mSs));
    const avg = items.length ? items.reduce((s, i) => s + i.s, 0) / items.length : null;
    return { items: items, score: avg };
  }

  /* ---------- 宏观分析 + 资产配置 ---------- */
  function verdictRow(rec, name, why, trig) {
    const clsMap = { '超配': 'up', '低配': 'down', '标配': '', '观望': '' };
    return '<tr><td><b>' + esc(name) + '</b></td>' +
      '<td><span class="tag ' + (clsMap[rec] || '') + '">' + esc(rec) + '</span></td>' +
      '<td class="mut" style="font-size:12px">' + why + '</td>' +
      '<td class="mut" style="font-size:12px">' + trig + '</td></tr>';
  }

  function cnAllocation(c) {
    const boom = (c.cnPmi || 0) >= 50;
    const credit = (c.cnSrf3m || 0) > 0;
    const rateDown = (c.cn10Chg20 || 0) < 0;
    // FIXED: cnSpread 为负值（CN10Y - US10Y），cnSpread20 > 0 代表倒挂收窄！
    const spreadNarrow = (c.cnSpread20 || 0) > 0;
    const upstream = (c.cnCpiPpi || 0) < 0;
    const act = (c.cnM1M2 || 0) > 0;
    return '<thead><tr><th>资产</th><th>建议</th><th>核心逻辑</th><th>触发调整</th></tr></thead><tbody>' +
      verdictRow(boom && credit ? '超配' : boom || credit ? '标配' : '低配', 'A 股 · 顺周期',
        'PMI ' + nf(c.cnPmi, 1) + (boom ? ' 在荣枯线上' : ' 在荣枯线下') + '，信用脉冲 ' + (credit ? '扩张中，盈利预期领先修复' : '收缩，盈利下修风险未解除'),
        'PMI 连续 3 月 > 50.5 且社融 12M 回升 → 加；PMI 跌破 49.5 → 减') +
      verdictRow(spreadNarrow ? '超配' : (c.cnSpread || 0) > -200 ? '标配' : '低配', '港股',
        '中美 10Y 利差 ' + bpS(c.cnSpread) + (spreadNarrow ? '（20 日收窄），贴现率与流动性的双重压制在缓解' : '，外资回流条件' + ((c.cnSpread || 0) > -200 ? '初步具备' : '还不具备')),
        '利差回到 −150bp 以内 → 加；重新走阔 → 减') +
      verdictRow(rateDown ? '超配' : '标配', '利率债（久期）',
        '中债 10Y ' + nf(c.cn10, 2) + '%，20 日 ' + bpS(c.cn10Chg20) + (rateDown ? '，宽松定价未结束' : '，长端开始给政策转向定价'),
        '10Y 跌破 ' + nf((c.cn10 || 2) - 0.08, 2) + '% → 继续持有； CPI 连续回升 → 缩久期') +
      verdictRow(upstream ? '超配' : '低配', '上游资源（煤 / 有色）',
        'CPI−PPI 剪刀差 ' + nf(c.cnCpiPpi, 1) + 'pp，' + (upstream ? 'PPI 高于 CPI，利润集中在上游' : '利润在向下游倾斜'),
        '剪刀差转正（CPI > PPI）→ 切向消费') +
      verdictRow(act ? '标配' : '低配', '消费（食品饮料 / 家电）',
        (act ? 'M1−M2 ' + nf(c.cnM1M2, 1) + 'pp 为正，资金活化支持消费' : 'M1−M2 ' + nf(c.cnM1M2, 1) + 'pp 为负，居民存款仍在沉淀'),
        'M1−M2 连续 2 月走阔 → 加；CPI 站上 2% 前弹性有限') +
      verdictRow((c.cnSpread || 0) < -250 ? '标配' : '低配', '人民币汇率对冲',
        'USDCNY ' + nf(c.cny, 4) + '，利差 ' + bpS(c.cnSpread) + '，套息吸引力' + ((c.cnSpread || 0) < -250 ? '仍在，外资留利率低' : '下降'),
        '利差收窄至 −150bp 内 → 减少对冲；人民币快速贬值 → 出口链受益') +
      '</tbody>';
  }

  function cnAnalysis(c) {
    const li = (k, v) => '<li><b>' + k + '</b>' + v + '</li>';
    const boom = (c.cnPmi || 0) >= 50, credit = (c.cnSrf3m || 0) > 0;
    const rateDown = (c.cn10Chg20 || 0) < 0, upstream = (c.cnCpiPpi || 0) < 0;
    const g1 = '增长端：制造业 PMI <b>' + nf(c.cnPmi, 1) + '</b>（非制造业 ' + nf(c.cnPmiN, 1) + '），' +
      (boom ? '站在荣枯线上，3 个月均值 ' + nf(c.cnPmi3, 1) + ' 确认扩张有持续性，周期与工业品的需求基础在改善。'
        : '仍在荣枯线下，生产端收缩，此时<b>政策预期的权重高于当期数据</b>，数据的边际变化比绝对水平重要。') +
      'GDP 同比 ' + nf(c.cnGdp, 1) + '%、工业增加值 ' + nf(c.cnIp, 1) + '%、社零 ' + nf(c.cnRetail, 1) + '%。';
    const g2 = '通胀端：CPI ' + nf(c.cnCpi, 1) + '% / PPI ' + nf(c.cnPpi, 1) + '%，剪刀差 <b>' + nf(c.cnCpiPpi, 1) + 'pp</b>。' +
      (upstream ? 'PPI 高于 CPI，涨价集中在上游，中下游毛利被挤压——利润表视角下<b>资源 > 中游制造 > 消费</b>。'
        : '下游提价能力恢复，利润在向消费与中游倾斜。');
    const g3 = '信用与货币：新增贷款 12M 滚动 <b>' + nf(c.cnSrf, 2) + ' 万亿</b>（3 个月脉冲 ' + sign(c.cnSrf3m) + nf(c.cnSrf3m, 2) + '），' +
      (credit ? '信用扩张在路上，这是 A 股盈利预期修复最重要的领先变量。' : '信用脉冲走弱，宽货币还没变成宽信用，指数级别行情需要社融数据确认。') +
      'M1−M2 <b>' + nf(c.cnM1M2, 1) + 'pp</b>，' + ((c.cnM1M2 || 0) > 0 ? '资金活化，风险偏好的底层在改善。' : '资金仍在沉淀，风险偏好难有系统性抬升。');
    const g4 = '利率与外部：中债 10Y <b>' + nf(c.cn10, 2) + '%</b>（20 日 ' + bpS(c.cn10Chg20) + '），' +
      (rateDown ? '国内贴现率下行，久期与成长友好。' : '长端上行，估值扩张受限。') +
      '中美 10Y 利差 <b>' + bpS(c.cnSpread) + '</b>（20 日 ' + bpS(c.cnSpread20) + '），USDCNY ' + nf(c.cny, 4) +
      '——' + ((c.cnSpread || 0) < -250 ? '利差深度倒挂是外资持有人民币资产的核心约束，利差收窄比任何单一数据都重要。' : '利差约束在缓解，外资回流的窗口在打开。');
    const risk = '风险点：政策力度不及预期（社融连续 2 月走弱）、地产链二次探底（M1 再度回落）、外部关税与汇率约束（USDCNY 快速上行）。';
    return '<ul style="margin:0;padding-left:16px;font-size:12.5px;line-height:1.95;color:var(--ink2)">' +
      li('', g1) + li('', g2) + li('', g3) + li('', g4) + '</ul>' +
      '<div class="warn" style="margin-top:10px">' + risk + '</div>';
  }

  function usAllocation(c) {
    const hot = (c.corePce || 0) > 2.6;
    const risky = (c.dHy || 0) > 0 || (c.vix || 0) >= 20;
    const liqUp = (c.nl4w || 0) > 0;
    const steep = (c.curve || 0) > 0;
    const realDown = (c.dReal || 0) < 0;
    return '<thead><tr><th>资产</th><th>建议</th><th>核心逻辑</th><th>触发调整</th></tr></thead><tbody>' +
      verdictRow(liqUp && !risky ? '超配' : risky ? '低配' : '标配', '美股（大盘）',
        '净流动性 4 周 ' + (liqUp ? '+' : '') + nf(c.nl4w, 3) + ' 万亿，' + (risky ? 'VIX ' + nf(c.vix, 1) + ' / HY OAS 走阔，风险预算收缩' : '信用与波动率环境友好'),
        'HY OAS 突破 400bp 或 VIX > 27 → 减仓；净流动性重新扩张 → 加回') +
      verdictRow(steep ? '低配' : '标配', '美债久期',
        '10Y-2Y ' + bpS(c.curve) + (steep ? '，曲线正斜率，长端在定价供给与通胀，久期风险大于收益' : '，倒挂/平曲线下短端更优'),
        '10Y 实际利率跌破 ' + nf((c.real10 || 2) - 0.15, 2) + '% → 加久期；熊陡确认 → 减') +
      verdictRow(risky ? '低配' : '超配', '信用债（IG 为主）',
        'HY OAS ' + nf(c.hy * 100, 0) + 'bp / IG ' + nf(c.ig * 100, 0) + 'bp，' + (risky ? '利差补偿不足' : '融资环境友好，利差平稳'),
        'HY OAS 单周走阔 30bp → 降杠杆') +
      verdictRow(realDown ? '超配' : '低配', '黄金',
        '10Y 实际利率 ' + nf(c.real10, 2) + '%，20 日 ' + bpS(c.dReal) + (realDown ? '，机会成本下降' : '，实际利率仍在上行'),
        '实际利率站上 ' + nf((c.real10 || 2) + 0.15, 2) + '% → 减；央行购金与避险需求可对冲部分利空') +
      verdictRow((c.dxy20 || 0) > 0 ? '超配' : '低配', '美元敞口',
        '美元指数 ' + nf(c.dxy, 2) + '（20 日 ' + pctS(c.dxy20) + '），' + ((c.dxy20 || 0) > 0 ? '强美元利空新兴市场与黄金' : '美元走弱利好非美资产'),
        '美元升破前高 → 加对冲；Fed 转鸽 → 降') +
      verdictRow((c.corePce || 0) > 3.2 ? '超配' : '标配', '现金',
        '联邦基金 ' + nf(c.effr, 2) + '%，' + (hot ? '通胀仍在目标上，现金回报为正' : '现金是等待信号弹药的默认仓位'),
        '降息落地且信用走稳 → 逐步转出') +
      '</tbody>';
  }

  function usAnalysis(c) {
    const li = (k, v) => '<li><b>' + k + '</b>' + v + '</li>';
    const g1 = '增长端：CFNAI <b>' + nf(c.cfnai, 2) + '</b>、WEI ' + nf(c.wei, 2) + '%、非农 ' + nf(c.pay, 0) + 'k（失业率 ' + nf(c.unrate, 1) + '%）。' +
      ((c.cfnai || 0) > 0 ? '增长仍在趋势上方，高频指数没有给出衰退证据。' : '增长动能低于趋势，衰退概率在被市场重新定价。') +
      '初请 ' + nf((last('ICSA') || 0) / 1000, 0) + 'k 是最新的就业高频信号（萨姆规则 ' + nf(c.sahm, 2) + 'pp）。';
    const g2 = '通胀端：核心 PCE <b>' + nf(c.corePce, 2) + '%</b>、核心 CPI ' + nf(c.coreCpi, 2) + '%、10Y 盈亏平衡 ' + nf(c.be10, 2) + '%。' +
      ((c.corePce || 0) > 2.6 ? '通胀仍在目标上方且粘性未解除，联储没有宽松的合法性，实际利率难以快速下行。'
        : '通胀逼近目标，实际利率的下行通道在打开，久期与黄金的赔率在改善。');
    const g3 = '流动性：净流动性 <b>' + nf(c.nl, 2) + ' 万亿</b>（4 周 ' + (c.nl4w > 0 ? '+' : '') + nf(c.nl4w, 3) + '），SOFR−IORB ' + bpS(c.sofrIorb) +
      '，RRP ' + nf(last('RRPONTSYD') / 1000, 2) + ' 万亿。' + ((c.nl4w || 0) > 0 ? '分母在放松，估值有支撑。' : '分母在收紧，先杀估值后杀盈利的顺序要记住。');
    const g4 = '信用与利率：HY OAS <b>' + nf(c.hy * 100, 0) + 'bp</b>（20 日 ' + bpS(c.dHy) + '）、曲线 ' + bpS(c.curve) +
      '，NFCI ' + nf(c.nfci, 2) + '。' + ((c.dHy || 0) > 0 ? '信用在走阔，这是风险预算收缩的最早证据。' : '信用环境平稳，风险偏好有底层支撑。');
    const risk = '风险点：CPI 或非农单月大幅超预期（政策路径重定价）、国债供给冲击（期限溢价跳升）、地缘事件推升油价（再通胀交易）。';
    return '<ul style="margin:0;padding-left:16px;font-size:12.5px;line-height:1.95;color:var(--ink2)">' +
      li('', g1) + li('', g2) + li('', g3) + li('', g4) + '</ul>' +
      '<div class="warn" style="margin-top:10px">' + risk + '</div>';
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
    if (isNum(c.mSp)) { s += c.mSp > 0 ? 0.5 : -0.5; n++; }
    return n ? s / n : 0;
  }

  function inflDir(c) {
    let s = 0, n = 0;
    if (isNum(c.corePce)) { s += c.corePce > 2.6 ? 1 : c.corePce < 2.2 ? -1 : 0; n++; }
    if (isNum(c.dBe10)) { s += c.dBe10 > 3 ? 1 : c.dBe10 < -3 ? -1 : 0; n++; }
    if (isNum(c.be10)) { s += c.be10 > 2.4 ? 0.5 : c.be10 < 2.0 ? -0.5 : 0; n++; }
    return n ? s / n : 0;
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
    return {
      '复苏': '增长上行、通胀温和，<b>股票 > 债券 > 商品</b>，成长与周期同涨，久期友好。',
      '过热': '增长与通胀同升，<b>商品 > 股票 > 债券</b>，资源与银行占优，长久期资产最脆弱。',
      '滞胀': '增长下行、通胀上行，<b>现金 / 商品 > 债券 > 股票</b>，这是最难做的象限，控制仓位优先。',
      '衰退': '增长与通胀同降，<b>债券 > 现金 > 股票</b>，久期与黄金占优，股票内部防御为主。',
      '过渡期': '增长与通胀信号互相抵消，<b>不构成单一象限</b>：此时应以流动性与信用利差的方向为准，而不是硬套资产轮动表。'
    }[q] || '';
  }

  /* =========================================================================
     RENDER
     ========================================================================= */
  function kpiCard(opts) {
    const c = opts.cls || cls(opts.chg);
    return '<div class="kpi' + (opts.big ? ' big' : '') + '" title="' + esc(opts.tip || '') + '">' +
      '<div class="top"><div style="min-width:0"><div class="nm">' + esc(opts.name) + '</div>' +
      '<div class="en">' + esc(opts.en || '') + '</div></div>' +
      (opts.tag ? '<span class="tag ' + (opts.tagCls || '') + '">' + esc(opts.tag) + '</span>' : '') + '</div>' +
      '<div class="v">' + opts.val + (opts.unit ? '<em>' + esc(opts.unit) + '</em>' : '') + '</div>' +
      '<div class="d ' + c + '">' + (opts.sub || '') + '</div>' +
      (opts.foot ? '<div class="ft">' + opts.foot + '</div>' : '') +
      (opts.spark ? '<div class="sp">' + opts.spark + '</div>' : '') +
      '</div>';
  }

  function qKpi(code, opts) {
    const q = quote(code);
    if (!q) return '';
    const o = opts || {};
    return '<div class="kpi">' +
      '<div class="top"><div style="min-width:0"><div class="nm">' + esc(q.name || code) + '</div>' +
      '<div class="en">' + esc(q.en || '') + '</div></div>' +
      (o.tag ? '<span class="tag ' + (o.tagCls || '') + '">' + esc(o.tag) + '</span>' : '') + '</div>' +
      '<div class="v">' + nf(q.price, o.dec === undefined ? 2 : o.dec) + '</div>' +
      '<div class="d ' + cls(q.pct) + '">' + sign(q.chg) + nf(q.chg, o.dec === undefined ? 2 : o.dec) +
      '<span class="mut" style="font-weight:500">' + pctS(q.pct) + '</span></div>' +
      '<div class="ft">' + esc(fmtQTime(q.time)) + '</div>' +
      '<div class="sp">' + sparkFor(code, (q.pct || 0) >= 0 ? '#c8322b' : '#1f8a5f', 62, 24) + '</div>' +
      '</div>';
  }

  function sigCard(s, i) {
    const cl = s.sev === 1 ? 's1' : s.sev === 2 ? 's2' : 's3';
    return '<div class="panel sig ' + cl + '">' +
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

  /* ---------- 总览 ---------- */
  function envSummary(c, rs, rg, cnQ, usQ) {
    const cnG = cnGrowthDir(c), cnI = cnInflDir(c);
    const cnGt = cnG > 0.2 ? '上行' : cnG < -0.2 ? '下行' : '持平';
    const cnIt = cnI > 0.2 ? '上行' : cnI < -0.2 ? '下行' : '持平';
    const cnSpreadTxt = (c.cnSpread || 0) < -250 ? '利差深度倒挂，外资持有人民币债券仍有利差劣势'
      : (c.cnSpread || 0) < -150 ? '利差倒挂收窄中，外资回流条件在改善' : '利差压力明显缓解';
    const cnCreditTxt = (c.cnSrf3m || 0) > 0 ? '新增贷款 12M 滚动仍在回升，信用处于扩张象限' : '信用脉冲走弱，政策加码预期强于基本面';
    const cnInflTxt = (c.cnPpi || 0) > (c.cnCpi || 0) ? 'PPI 高于 CPI，利润集中在上游，中下游毛利承压' : 'CPI 修复好于上游，下游提价能力改善';
    const cnRateTxt = (c.cn10Chg20 || 0) < 0 ? '中债长端下行，国内贴现率友好，成长估值有支撑' : '中债长端上行，估值扩张受限';

    const usGt = Q_gTxt(c), usIt = Q_iTxt(c);
    const usLiqTxt = (c.nl4w || 0) > 0 ? '净流动性 4 周 ' + sign(c.nl4w) + nf(c.nl4w, 3) + ' 万亿，分母友好' : '净流动性在收缩，估值分母先于盈利收紧';
    const usCreditTxt = (c.dHy || 0) > 0 ? '高收益利差走阔 ' + bpS(c.dHy) + '，风险预算在收缩' : '信用利差平稳/收窄，融资环境友好';
    const usPolicyTxt = (c.curve || 0) > 0 ? '曲线正斜率 ' + nf(c.curve, 0) + 'bp，紧缩周期末端特征' : '曲线倒挂 ' + nf(c.curve, 0) + 'bp，仍在政策约束区';
    const usInfTxt = (c.corePce || 0) > 2.6 ? '核心 PCE ' + nf(c.corePce, 2) + '% 仍在目标上方，通胀粘性未解除' : '核心 PCE ' + nf(c.corePce, 2) + '% 逼近目标，再通胀风险可控';

    const item = (k, v) => '<li><b>' + k + '</b>' + v + '</li>';
    const block = (title, en, qname, lines, foot) =>
      '<div class="panel pad"><div style="display:flex;align-items:baseline;gap:10px">' +
      '<h3 style="margin:0">' + title + '</h3><span class="tag line">' + en + '</span>' +
      '<span class="tag ' + (qname === '复苏' || qname === '过热' ? 'up' : qname === '衰退' || qname === '滞胀' ? 'down' : '') + '" style="margin-left:auto">象限：' + qname + '</span></div>' +
      '<ul style="margin:10px 0 0;padding-left:16px;font-size:12.5px;line-height:1.85;color:var(--ink2)">' + lines.join('') + '</ul>' +
      '<div class="note" style="margin-top:10px">' + foot + '</div></div>';

    const cnFoot = cnG > 0 && cnI < 0
      ? '组合是「弱复苏」：对 A 股最友好的路径是<b>信用继续扩张 + 中美利差收窄</b>，风格上顺周期优于高估值成长。'
      : cnG < 0 && cnI < 0
        ? '组合是「双下行」：政策博弈优先于基本面，红利与利率债是默认仓位，反弹要靠信用数据确认。'
        : cnG > 0 && cnI > 0
          ? '组合是「再通胀」：资源与周期占优，但要警惕政策因物价回升而收敛宽松。'
          : '信号分化：以<b>信用脉冲与中美利差的方向</b>为准，不硬套资产轮动表。';
    const usFoot = usQ === '复苏'
      ? '美国象限偏「复苏」：股票优于债券，成长与周期同涨；黄金看实际利率方向。'
      : usQ === '过热'
        ? '美国象限偏「过热」：商品与价值占优，长久期资产最脆弱。'
        : usQ === '滞胀'
          ? '美国象限偏「滞胀」：控制仓位优先，现金与实物资产优于股票。'
          : usQ === '衰退'
            ? '美国象限偏「衰退」：久期是最确定的交易，股票内部防御为主。'
            : '美国信号分化：以<b>流动性与信用利差</b>的方向为准。';

    return block('中国 · 当前环境', 'China Macro Regime', cnQ,
      [item('增长：', cnGt + '（PMI ' + nf(c.cnPmi, 1) + ' · GDP ' + nf(c.cnGdp, 1) + '% · 工业增加值 ' + nf(c.cnIp, 1) + '%）'),
       item('通胀：', cnIt + '（CPI ' + nf(c.cnCpi, 1) + '% · PPI ' + nf(c.cnPpi, 1) + '%）——' + cnInflTxt),
       item('信用：', cnCreditTxt + '（12M 滚动 ' + nf(c.cnSrf, 2) + ' 万亿）'),
       item('利率：', cnRateTxt + '（10Y ' + nf(c.cn10, 2) + '% · LPR ' + nf(c.lpr1, 2) + '%）'),
       item('外部：', cnSpreadTxt + '（中美 10Y ' + bpS(c.cnSpread) + ' · USDCNY ' + nf(c.cny, 4) + '）')],
      cnFoot) + ' ' + block('美国 · 当前环境', 'US Macro Regime', usQ,
      [item('增长：', usGt + '（CFNAI ' + nf(c.cfnai, 2) + ' · WEI ' + nf(c.wei, 2) + '% · 非农 ' + nf(c.pay, 0) + 'k）'),
       item('通胀：', usIt + '——' + usInfTxt),
       item('流动性：', usLiqTxt + '（净流动性 ' + nf(c.nl, 2) + ' 万亿）'),
       item('信用：', usCreditTxt + '（HY OAS ' + nf(c.hy * 100, 0) + 'bp）'),
       item('政策：', usPolicyTxt + '（联邦基金 ' + nf(c.effr, 2) + '%）')],
      usFoot);
  }

  function Q_gTxt(c) { const g = growthDir(c); return g > 0.2 ? '上行' : g < -0.2 ? '下行' : '持平'; }
  function Q_iTxt(c) { const i = inflDir(c); return i > 0.2 ? '上行' : i < -0.2 ? '下行' : '持平'; }

  function renderOverview() {
    const c = ctx();
    const rs = riskScore(c);
    const rg = regimeLabel(rs.score);
    const Q = quadrant(c);
    const cnG = cnGrowthDir(c), cnI = cnInflDir(c);
    const cnGTxt = cnG > 0.2 ? '↑' : cnG < -0.2 ? '↓' : '→';
    const cnITxt = cnI > 0.2 ? '↑' : cnI < -0.2 ? '↓' : '→';

    $('#heroPills').innerHTML = [
      { t: '风险偏好 ' + (isNum(rs.score) ? rs.score.toFixed(0) : '—'), cls: rg.c === 'up' ? 'up' : rg.c === 'down' ? 'down' : '' },
      { t: '中国增长 ' + cnGTxt + ' / 通胀 ' + cnITxt, cls: 'gold' },
      { t: '中美利差 ' + bpS(c.cnSpread), cls: (c.cnSpread || 0) > -150 ? 'up' : 'down' },
      { t: '美元 ' + nf(c.dxy, 2), cls: isNum(c.dxy20) && c.dxy20 > 0 ? 'down' : 'up' },
      { t: 'USDCNY ' + nf(c.cny, 4), cls: 'blue' }
    ].map((p) => '<span class="pill ' + p.cls + '">' + esc(p.t) + '</span>').join('');

    const quadName = Q.name;
    const quadCls = quadName === '过热' ? 'k1' : quadName === '滞胀' ? 'k2' : quadName === '复苏' ? 'k3' : 'k4';
    const nlUp = isNum(c.nl4w) && c.nl4w > 0;

    // ---- 中国 vs 美国流动性画像 ----
    const cnLiqOk = isNum(c.cnM1M2) && isNum(c.cnSrf3m);
    const cnLiqUp = cnLiqOk && (c.cnM1M2 > 0 || c.cnSrf3m > 0);
    const cnLiqTxt = cnLiqUp ? '宽松' : '收敛';
    const quadCnName = cnGTxt === '↑' ? (cnITxt === '↑' ? '过热' : cnITxt === '↓' ? '复苏' : '过渡期')
      : (cnGTxt === '↓' ? (cnITxt === '↑' ? '滞胀' : cnITxt === '↓' ? '衰退' : '过渡期') : '过渡期');
    const quadClsCn = quadCnName === '过热' ? 'k1' : quadCnName === '滞胀' ? 'k2' : quadCnName === '复苏' ? 'k3' : 'k4';

    $('#stateCards').innerHTML = [
      '<div class="panel state ' + quadClsCn + '"><div class="lbl">中国象限 China Quadrant</div>' +
      '<div class="val">' + quadCnName + '<small>增长 ' + cnGTxt + ' / 通胀 ' + cnITxt + '</small></div>' +
      '<div class="desc">PMI ' + nf(c.cnPmi, 1) + ' · M1−M2 ' + nf(c.cnM1M2, 1) + 'pp · CPI ' + nf(c.cnCpi, 1) + '% / PPI ' + nf(c.cnPpi, 1) + '%</div>' +
      '<div class="gauge"><div class="track" style="background:linear-gradient(90deg,#1f8a5f,#c9b98a,#c8322b)">' +
      '<div class="needle" style="left:' + clamp(50 + cnI * 35, 3, 97) + '%"></div></div>' +
      '<div class="scale"><span>通缩</span><span>0%</span><span>再通胀</span></div></div></div>',

      '<div class="panel state ' + quadCls + '"><div class="lbl">美国象限 US Quadrant</div>' +
      '<div class="val">' + quadName + '<small>增长 ' + Q.gTxt + ' / 通胀 ' + Q.iTxt + '</small></div>' +
      '<div class="desc">CFNAI ' + nf(c.cfnai, 2) + ' · WEI ' + nf(c.wei, 2) + '% · 核心 PCE ' + nf(c.corePce, 2) + '%</div>' +
      '<div class="gauge"><div class="track" style="background:linear-gradient(90deg,#1f8a5f,#c9b98a,#c8322b)">' +
      '<div class="needle" style="left:' + clamp(50 + Q.idir * 30, 3, 97) + '%"></div></div>' +
      '<div class="scale"><span>通缩</span><span>2%目标</span><span>再通胀</span></div></div></div>',

      '<div class="panel state ' + (cnLiqUp ? 'k3' : 'k4') + '"><div class="lbl">中国流动性 Liquidity</div>' +
      '<div class="val ' + (cnLiqUp ? 'up' : 'down') + '">' + cnLiqTxt +
      '<small>' + (isNum(c.cnSrf3m) ? '社融脉冲 ' + sign(c.cnSrf3m) + nf(c.cnSrf3m, 2) + '万亿/3m' : '') + '</small></div>' +
      '<div class="desc">M1−M2 ' + nf(c.cnM1M2, 1) + 'pp · LPR ' + nf(c.lpr1, 2) + '% · 中债10Y ' + nf(c.cn10, 2) + '%</div>' +
      '<div class="gauge"><div class="track" style="background:linear-gradient(90deg,#c8322b,#c9b98a,#1f8a5f)">' +
      '<div class="needle" style="left:' + clamp(50 + c.cnM1M2 * 6, 3, 97) + '%"></div></div>' +
      '<div class="scale"><span>收敛</span><span>中性</span><span>宽松</span></div></div></div>',

      '<div class="panel state ' + (nlUp ? 'k3' : 'k4') + '"><div class="lbl">美国流动性 Liquidity</div>' +
      '<div class="val ' + (nlUp ? 'up' : 'down') + '">' + (nlUp ? '扩张' : '收缩') +
      '<small>' + (isNum(c.nl4w) ? sign(c.nl4w) + nf(c.nl4w, 3) + '万亿/4周' : '') + '</small></div>' +
      '<div class="desc">净流动性 ' + nf(c.nl, 2) + ' 万亿 · SOFR-IORB ' + bpS(c.sofrIorb) + ' · HY OAS ' + nf(c.hy * 100, 0) + 'bp</div>' +
      '<div class="gauge"><div class="track" style="background:linear-gradient(90deg,#c8322b,#c9b98a,#1f8a5f)">' +
      '<div class="needle" style="left:' + clamp(50 + (c.nl4w || 0) * 110, 3, 97) + '%"></div></div>' +
      '<div class="scale"><span>抽水</span><span>持平</span><span>放水</span></div></div></div>'
    ].join('');

    // ---- 环境速览 ----
    $('#envGrid').innerHTML = envSummary(c, rs, rg, quadCnName, quadName);

    const kp = [];
    kp.push(qKpi('sh000300', { tag: 'A股', tagCls: 'up' }));
    kp.push(qKpi('hkHSI', { tag: '港股', tagCls: 'gold' }));
    kp.push(qKpi('usINX', { tag: '美股' }));
    kp.push(kpiCard({
      name: '中美 10Y 利差', en: 'CN − US 10Y', val: bpS(c.cnSpread), chg: c.cnSpread20,
      sub: '中债 ' + nf(c.cn10, 2) + '% / 美债 ' + nf(c.ust10, 2) + '%',
      spark: spark(cnser('CN_US_10Y_BP'), '#a9812f', 62, 24), foot: '负值 = 人民币资产利差劣势'
    }));
    kp.push(kpiCard({
      name: '中国制造业 PMI', en: 'NBS Manufacturing', val: nf(c.cnPmi, 1), chg: c.cnPmi - 50,
      sub: c.cnPmi >= 50 ? '扩张' : '收缩', spark: spark(cnser('CN_PMI_MFG'), '#c8322b', 62, 24),
      foot: '非制造业 ' + nf(c.cnPmiN, 1)
    }));
    kp.push(kpiCard({
      name: '新增贷款 12M', en: 'New Loans 12M Rolling', val: nf(c.cnSrf, 2), unit: '万亿',
      chg: c.cnSrf3m, sub: '3 个月 ' + sign(c.cnSrf3m) + nf(c.cnSrf3m, 2) + ' 万亿',
      spark: spark(cnser('CN_CREDIT'), '#2b5f8a', 62, 24), foot: '信用脉冲代理'
    }));
    kp.push(kpiCard({
      name: '美元指数', en: 'DXY (synthetic)', val: nf(c.dxy, 2), chg: c.dxy20,
      sub: pctS(c.dxy20) + '<span class="mut" style="font-weight:500">20日</span>',
      spark: S.data.dxy ? spark(S.data.dxy.pts, '#2b5f8a', 62, 24) : '', foot: 'ECB 交叉汇率合成'
    }));
    kp.push(kpiCard({
      name: 'USD/CNY', en: (S.data.cny && S.data.cny.src) || 'Reference', val: nf(c.cny, 4), chg: c.cny20,
      sub: pctS(c.cny20) + '<span class="mut" style="font-weight:500">20日</span>',
      spark: spark(fxPts('USDCNY', 180), '#c8322b', 62, 24), foot: (S.data.cny && S.data.cny.src) || ''
    }));
    kp.push(qKpi('hf_GC', { tag: '避险', tagCls: 'gold' }));
    kp.push(qKpi('hf_CL', { tag: '通胀', tagCls: 'up' }));
    kp.push(kpiCard({
      name: '核心 PCE', en: 'Core PCE YoY', val: nf(c.corePce, 2), unit: '%',
      chg: c.corePce - 2.5, sub: '目标 2.0%', foot: 'CPI ' + nf(c.cpi, 2) + '%',
      spark: spark((D('core_pce_yoy') || {}).pts || [], (c.corePce || 0) > 2.5 ? '#c8322b' : '#1f8a5f', 62, 24)
    }));
    kp.push(kpiCard({
      name: '高收益利差', en: 'US HY OAS', val: nf(c.hy * 100, 0), unit: 'bp', chg: c.dHy,
      sub: bpS(c.dHy) + '<span class="mut" style="font-weight:500">20日</span>',
      spark: spark(ser('BAMLH0A0HYM2'), '#a9812f', 62, 24), foot: 'IG ' + nf(c.ig * 100, 0) + 'bp'
    }));
    $('#kpiGrid').innerHTML = kp.join('');
    $('#kpiRight').textContent = '实时 ' + (S.liveAt ? S.liveAt.toLocaleTimeString('zh-CN', { hour12: false }) : '快照');

    const sigs = rules(c);
    const sigsCn = sigs.filter((x) => x.rg === 'cn');
    const sigsUs = sigs.filter((x) => x.rg === 'us');
    const card3 = (arr) => (arr.length ? arr.slice(0, 3).map((s2, i) => sigCard(s2, i)).join('')
      : '<div class="panel pad mut">当前读数未触发该区域的规则阈值</div>');
    $('#cnSignals').innerHTML = card3(sigsCn);
    $('#usSignals').innerHTML = card3(sigsUs);

    const spPts = cnser('CN_US_10Y_BP');
    const spT0 = spPts.length ? Date.parse(spPts[0][0]) : 0;
    chart($('#spreadChart'), {
      series: [
        { pts: spPts, color: '#c8322b', name: '中美10Y利差(bp)' },
        { pts: fxPts('USDCNY').filter((p) => Date.parse(p[0]) >= spT0), color: '#2b5f8a', axis: 'r', name: 'USDCNY' }
      ], h: 180, yDec: 0, yDec2: 3
    });
    $('#spreadMeta').textContent = '利差 ' + bpS(c.cnSpread) + ' · 20日 ' + bpS(c.cnSpread20);

    (function () {
      const us = (D('cpi_yoy') && D('cpi_yoy').pts) || [];
      const t0 = us.length ? us[0][0] : '';
      chart($('#cpiCnChart'), {
        series: [
          { pts: cnser('CN_CPI_YOY').filter((p) => p[0] >= t0), color: '#c8322b', name: '中国CPI' },
          { pts: us, color: '#2b5f8a', name: '美国CPI' },
          { pts: cnser('CN_PPI_YOY').filter((p) => p[0] >= t0), color: '#a9812f', dash: true, name: '中国PPI' }
        ], h: 180, yDec: 1
      });
    })();
    $('#cpiCnMeta').textContent = '中国 CPI ' + nf(c.cnCpi, 1) + '% / PPI ' + nf(c.cnPpi, 1) + '%';

    chart($('#pmiCmpChart'), {
      series: [
        { pts: cnser('CN_PMI_MFG').slice(-48), color: '#c8322b', hline: null, name: '中国PMI' },
        { pts: ser('GACDFSA066MSFRBPHI').slice(-48), color: '#2b5f8a', name: '费城联储' },
        { pts: ser('GACDISA066MSFRBNY').slice(-48), color: '#a9812f', axis: 'r', name: '纽约联储' }
      ], h: 180, yDec: 1
    });
    $('#pmiCmpMeta').textContent = '中国 PMI ' + nf(c.cnPmi, 1) + ' · 费城 ' + nf(last('GACDFSA066MSFRBPHI'), 1);

    (function () {
      const lpr = cnser('CN_LPR1Y').slice().sort((x, y) => x[0].localeCompare(y[0]));
      const fed = ser('DFEDTARU').slice().sort((x, y) => x[0].localeCompare(y[0])).slice(-120);
      let li = 0, cur = null;
      const lprF = [], diff = [];
      for (const f of fed) {
        while (li < lpr.length && lpr[li][0] <= f[0]) { cur = lpr[li][1]; li++; }
        if (cur == null) continue;
        lprF.push([f[0], cur]);
        diff.push([f[0], cur - f[1]]);
      }
      chart($('#rateCmpChart'), {
        series: [
          { pts: lprF, color: '#c8322b', name: '中国LPR 1Y' },
          { pts: fed, color: '#2b5f8a', name: '美联储上限' },
          { pts: diff, color: '#a9812f', axis: 'r', dash: true, name: '利差(pp)' }
        ], h: 180, yDec: 2, yDec2: 2
      });
    })();
    $('#rateCmpMeta').textContent = 'LPR ' + nf(c.lpr1, 2) + '% · Fed ' + nf(last('DFEDTARU'), 2) + '%';

    (function () {
      const stk = (S.data && S.data.stock) || {};
      const s3 = (((stk.cn || {}).CN_CSI300) || {}).pts || [];
      const sp = (((stk.us || {}).US_SP500) || {}).pts || [];
      const hs = (((stk.cn || {}).CN_HSI) || {}).pts || [];
      if (s3.length > 100 && sp.length > 100) {
        chart($('#eqCmpChart'), {
          series: [
            { pts: norm100(s3), color: '#c8322b', name: '沪深300' },
            { pts: norm100(sp), color: '#2b5f8a', name: '标普500' },
            { pts: norm100(hs), color: '#a9812f', name: '恒生指数' }
          ], h: 180, yDec: 0
        });
        $('#eqCmpMeta').textContent = '10 年周频 · 起点 = 100（股票页数据）';
      } else {
        chart($('#eqCmpChart'), {
          series: [
            { pts: normPts((S.data.hist || {}).sh000300, 160), color: '#c8322b', name: '沪深300' },
            { pts: normPts((S.data.hist || {}).usINX, 160), color: '#2b5f8a', name: '标普500' },
            { pts: normPts((S.data.hist || {}).hkHSI, 160), color: '#a9812f', name: '恒生指数' }
          ], h: 180, yDec: 2
        });
        $('#eqCmpMeta').textContent = '区间: ' + (function () { const h = (S.data.hist || {}).sh000300; return h && h.length ? h[0][0] + ' ~ ' + h[h.length - 1][0] : '—'; })();
      }
    })();

    // 中美货币增速
    chart($('#m2CmpChart'), {
      series: [
        { pts: cnser('CN_M2_YOY').slice(-36), color: '#c8322b', name: '中国M2同比' },
        { pts: m2UsYoy().slice(-36), color: '#2b5f8a', name: '美国M2同比' }
      ], h: 180, yDec: 1
    });
    $('#m2CmpMeta').textContent = '中国 M2 ' + nf(c.cnM2, 1) + '% · 美国 M2 ' + (function () { const p = m2UsYoy(); return p.length ? nf(p[p.length - 1][1], 1) + '%' : '—'; })();

    // 带 12 个月历史轨迹的中美宏观象限时钟
    const cQ = cnGrowthDir(c), cI = cnInflDir(c);
    const quadCnLabel = cQ > 0.2 ? (cI > 0.2 ? '过热' : cI < -0.2 ? '复苏' : '过渡期') : (cQ < -0.2 ? (cI > 0.2 ? '滞胀' : cI < -0.2 ? '衰退' : '过渡期') : '过渡期');
    drawQuadClock($('#quadSvg'), (S.data && S.data.quad_trail) || {}, [Q.gd, Q.idir], [cQ, cI], { h: 250 });
    $('#quadNote').innerHTML = '<b>美国（红点）' + quadName + '</b>：' + quadAssetText(quadName) +
      '<br><b>中国（金点）' + quadCnLabel + '</b>：' + quadAssetText(quadCnLabel) +
      '<br>两点相对位置即<b>中美景气差</b>：轨迹箭头揭示近 12 个月的周期切换方向（详见 <a href="#" data-goto="alloc">周期 · 配置总纲 →</a>）。';

    $('#riskBars').innerHTML = rs.items.map((i) => {
      const col = i.s > 55 ? 'var(--up)' : i.s < 45 ? 'var(--down)' : '#a9b3bd';
      return '<div style="display:flex;align-items:center;gap:10px;margin:8px 0;font-size:12px">' +
        '<span style="width:88px;color:var(--ink3);flex:none">' + esc(i.name) + '</span>' +
        '<span style="flex:1;height:6px;background:#eef1f4;border-radius:4px;overflow:hidden">' +
        '<i style="display:block;height:100%;width:' + i.s.toFixed(0) + '%;background:' + col + '"></i></span>' +
        '<span class="mono" style="width:66px;text-align:right;color:var(--ink2);flex:none">' + esc(i.note) + '</span></div>';
    }).join('') || '<div class="mut">—</div>';
    $('#riskNote').innerHTML = '合成分 ' + (isNum(rs.score) ? rs.score.toFixed(0) : '—') + '/100，由 ' + rs.items.length +
      ' 个分项等权得到：VIX、信用利差、期限结构、美元、美股动量、净流动性、M1−M2、社融脉冲、A 股动量。分项 >55 记为顺风，<45 记为逆风。';
  }

  /* ---------- 中国 ---------- */
  function renderChina() {
    const c = ctx();
    const mk = (id, note) => {
      const o = CN(id); if (!o) return '';
      return kpiCard({
        name: o.name, en: '', val: fmtInd(o, o.last), unit: '',
        chg: o.chg, sub: (o.chg === null ? '—' : sign(o.chg) + nf(o.chg, o.dec)) + '<span class="mut" style="font-weight:500">较上期</span>',
        spark: spark(o.pts, (o.chg || 0) >= 0 ? '#c8322b' : '#1f8a5f', 58, 22),
        foot: (o.date || '') + (note ? ' · ' + note : '')
      });
    };
    const cards = [];
    cards.push(kpiCard({
      name: 'GDP 同比', en: 'Real GDP YoY', val: nf(c.cnGdp, 1), unit: '%', chg: c.cnGdp - 5,
      sub: '全年目标 5% 左右', foot: (CN('CN_GDP_YOY') || {}).date || '',
      spark: spark(cnser('CN_GDP_YOY'), '#c8322b', 58, 22)
    }));
    cards.push(mk('CN_PMI_MFG', '荣枯线 50'));
    cards.push(mk('CN_PMI_NMFG', ''));
    cards.push(mk('CN_IP_YOY', ''));
    cards.push(mk('CN_RETAIL_YOY', ''));
    cards.push(mk('CN_CPI_YOY', ''));
    cards.push(mk('CN_PPI_YOY', ''));
    cards.push(mk('CN_SRF', '当月增量 · 官方源更新滞后'));
    $('#cnGroCards').innerHTML = cards.join('');

    chart($('#cnPmiChart'), {
      series: [
        { pts: cnser('CN_PMI_MFG').slice(-60), color: '#c8322b' },
        { pts: cnser('CN_PMI_NMFG').slice(-60), color: '#2b5f8a' },
        { pts: (CN_D('CN_PMI_3M') && CN_D('CN_PMI_3M').pts || []).slice(-60), color: '#a9812f', dash: true }
      ], h: 200, yDec: 1, hline: 50, hlabel: '荣枯线 50'
    });
    $('#cnPmiMeta').textContent = '制造业 ' + nf(c.cnPmi, 1) + ' · 非制造业 ' + nf(c.cnPmiN, 1);

    chart($('#cnCpiChart'), {
      series: [
        { pts: cnser('CN_CPI_YOY').slice(-60), color: '#c8322b', name: 'CPI同比' },
        { pts: cnser('CN_PPI_YOY').slice(-60), color: '#2b5f8a', name: 'PPI同比' },
        { pts: (CN_D('CN_CPI_PPI_PP') && CN_D('CN_CPI_PPI_PP').pts || []).slice(-60), color: '#a9812f', axis: 'r', name: 'CPI-PPI' }
      ], h: 200, yDec: 1, yDec2: 1, zero: true
    });
    $('#cnPpiMeta').textContent = '剪刀差 ' + nf(c.cnCpiPpi, 1) + 'pp';

    // 三驾马车与一线二手房价图
    chart($('#cnTriChart'), {
      series: [
        { pts: cnser('CN_EXPORTS_YOY').slice(-48), color: '#c8322b', name: '出口同比%' },
        { pts: cnser('CN_RETAIL_YOY').slice(-48), color: '#2b5f8a', name: '社零同比%' },
        { pts: cnser('CN_FAI_YOY').slice(-48), color: '#a9812f', name: '固投同比%' }
      ], h: 200, yDec: 1, zero: true
    });
    if ($('#cnTriMeta')) $('#cnTriMeta').textContent = '出口 ' + pctS(c.cnExports, 1) + ' · 社零 ' + pctS(c.cnRetail, 1) + ' · 固投 ' + pctS(c.cnFai, 1);

    chart($('#cnHouseChart'), {
      series: [
        { pts: cnser('CN_HOUSE_YOY').slice(-48), color: '#c8322b', name: '一线二手房价同比%' },
        { pts: cnser('CN_TRADE_BAL').slice(-48), color: '#2b5f8a', axis: 'r', name: '月度顺差(十亿美元)' }
      ], h: 200, yDec: 1, yDec2: 0, zero: true
    });
    if ($('#cnHouseMeta')) $('#cnHouseMeta').textContent = '一线二手房 ' + pctS(c.cnHouseYoy, 1) + ' · 顺差 $' + nf(c.cnTradeBal, 1) + 'B';

    const cc = [];
    cc.push(kpiCard({
      name: '新增贷款 12M', en: 'New Loans 12M', val: nf(c.cnSrf, 2), unit: '万亿', chg: c.cnSrf3m,
      sub: '3 个月 ' + sign(c.cnSrf3m) + nf(c.cnSrf3m, 2) + ' 万亿',
      spark: spark(cnser('CN_CREDIT'), '#c8322b', 58, 22), foot: '同比 ' + pctS(c.cnSrfYoy)
    }));
    cc.push(mk('CN_M1_YOY', ''));
    cc.push(mk('CN_M2_YOY', ''));
    cc.push(kpiCard({
      name: 'M1 − M2 剪刀差', en: 'M1 minus M2', val: nf(c.cnM1M2, 1), unit: 'pp', chg: c.cnM1M2 - c.cnM1M2Prev,
      sub: (c.cnM1M2 > c.cnM1M2Prev ? '走阔 ' : '收窄 ') + nf(Math.abs(c.cnM1M2 - c.cnM1M2Prev), 1) + 'pp',
      spark: spark((CN_D('CN_M1M2_PP') || {}).pts || [], '#a9812f', 58, 22), foot: '风险偏好领先指标'
    }));
    cc.push(mk('CN_LPR1Y', ''));
    cc.push(mk('CN_LPR5Y', ''));
    cc.push(mk('CN_CGB10', ''));
    cc.push(mk('CN_CGB30', ''));
    $('#cnCreditCards').innerHTML = cc.join('');

    chart($('#cnSrfChart'), {
      series: [
        { pts: cnser('CN_CREDIT').slice(-60), color: '#c8322b', area: true },
        { pts: cnser('CN_M2_YOY').slice(-60), color: '#2b5f8a', axis: 'r' }
      ], h: 200, yDec: 1, yDec2: 1
    });
    $('#cnSrfMeta').textContent = '最新 ' + ((CN('CN_CREDIT') || {}).date || '');

    chart($('#cnM1Chart'), {
      series: [{ pts: (CN_D('CN_M1M2_PP') || {}).pts || [], color: '#a9812f', area: true }],
      h: 200, yDec: 1, zero: true
    });
    $('#cnM1Meta').textContent = 'M1 ' + nf(c.cnM1, 1) + '% / M2 ' + nf(c.cnM2, 1) + '%';

    chart($('#cnCurveChart'), {
      series: [
        { pts: cnser('CN_CGB10'), color: '#c8322b' },
        { pts: cnser('CN_CGB2'), color: '#2b5f8a' },
        { pts: cnser('CN_CGB30'), color: '#a9812f' }
      ], h: 200, yDec: 2
    });
    chart($('#cnSpreadChart'), {
      series: [{ pts: cnser('CN_US_10Y_BP'), color: '#c8322b', area: true }],
      h: 200, yDec: 0, zero: true
    });

    const rows = ['CN_GDP_YOY', 'CN_PMI_MFG', 'CN_PMI_NMFG', 'CN_IP_YOY', 'CN_RETAIL_YOY', 'CN_FAI_YOY',
      'CN_EXPORTS_YOY', 'CN_IMPORTS_YOY', 'CN_TRADE_BAL', 'CN_HOUSE_YOY', 'CN_TAX_YOY',
      'CN_CPI_YOY', 'CN_PPI_YOY', 'CN_M1_YOY', 'CN_M2_YOY', 'CN_LOAN', 'CN_CREDIT', 'CN_LPR1Y', 'CN_LPR5Y',
      'CN_CGB2', 'CN_CGB10', 'CN_CGB30', 'CN_US_10Y_BP'].map((id) => { const o = CN(id); return o ? Object.assign({ id: id }, o) : null; }).filter(Boolean);
    const meaning = {
      CN_GDP_YOY: '季度同比，全年目标 5% 左右', CN_PMI_MFG: '50 为荣枯线，环比扩散指数',
      CN_PMI_NMFG: '服务业与建筑业景气', CN_IP_YOY: '规模以上工业增加值同比',
      CN_RETAIL_YOY: '社零同比，内需消费修复的直接读数', CN_FAI_YOY: '固定资产投资同比，衡量地产与基建内需拖累',
      CN_EXPORTS_YOY: '出口同比，衡量中国外需引擎与出海景气', CN_IMPORTS_YOY: '进口同比，反映国内加工与内需补库',
      CN_TRADE_BAL: '月度贸易顺差（十亿美元），人民币汇率韧性的根本缓冲', CN_HOUSE_YOY: '北上广深二手房价同比，居民资产负债表修复核心锚',
      CN_TAX_YOY: '全国税收收入同比，财政周期健康度', CN_CPI_YOY: '通胀，影响政策空间',
      CN_PPI_YOY: '工业品价格，领先企业利润', CN_M1_YOY: '企业活期资金，风险偏好',
      CN_M2_YOY: '广义货币，信用扩张的总量', CN_LOAN: '新增人民币贷款（月度）', CN_CREDIT: '新增贷款 12M 滚动，信用脉冲',
      CN_LPR1Y: '1 年期贷款市场报价利率', CN_LPR5Y: '5 年期，挂钩房贷',
      CN_CGB2: '中债短端，反映资金面', CN_CGB10: 'A 股贴现率锚',
      CN_CGB30: '超长端，保险与配置盘', CN_US_10Y_BP: '人民币资产的外部利差'
    };
    $('#cnTable').innerHTML = '<thead><tr><th>指标</th><th class="num">最新</th><th class="num">较上期</th>' +
      '<th>发布期</th><th>趋势</th><th>定价含义</th></tr></thead><tbody>' +
      rows.map((o) => {
        const isBp = o.unit === 'bp';
        return '<tr><td><b>' + esc(o.name) + '</b></td>' +
          '<td class="num">' + (isBp ? bpS(o.last, 0) : fmtInd(o, o.last)) + '</td>' +
          '<td class="num ' + cls(o.chg) + '">' + (o.chg === null ? '—' : (isBp ? bpS(o.chg, 0) : sign(o.chg) + nf(o.chg, o.dec))) + '</td>' +
          '<td class="mut">' + esc(o.date || '') + '</td>' +
          '<td>' + spark(o.pts, '#c8322b', 78, 20) + '</td>' +
          '<td class="mut" style="font-size:11.5px">' + (meaning[o.id] || '') + '</td></tr>';
      }).join('') + '</tbody>';

    const srfUp = isNum(c.cnSrf3m) && c.cnSrf3m > 0;
    const m1Up = isNum(c.cnM1M2) && isNum(c.cnM1M2Prev) && c.cnM1M2 > c.cnM1M2Prev;
    const spreadNarrow = isNum(c.cnSpread20) && c.cnSpread20 > 0;
    $('#cnAnalysis').innerHTML = cnAnalysis(c);
    $('#cnAlloc').innerHTML = cnAllocation(c);
    $('#cnVerdict').innerHTML =
      '<div class="grid g3" style="gap:12px">' +
      '<div class="mini-card"><div class="eyebrow">信用脉冲</div><b class="' + (srfUp ? 'up' : 'down') + '">' +
      (srfUp ? '扩张' : '收缩') + '</b><p>社融 12M 滚动 ' + nf(c.cnSrf, 2) + ' 万亿，近 3 个月 ' + sign(c.cnSrf3m) + nf(c.cnSrf3m, 2) +
      ' 万亿（新增贷款口径）。' + (srfUp ? '信用扩张领先 A 股盈利 1–2 个季度，顺周期与银行胜率更高。' : '信用收缩期，指数级行情依赖政策或流动性外生驱动。') + '</p></div>' +
      '<div class="mini-card"><div class="eyebrow">资金活化</div><b class="' + (m1Up ? 'up' : 'down') + '">' +
      (m1Up ? '走阔' : '收窄') + '</b><p>M1−M2 剪刀差 ' + nf(c.cnM1M2, 1) + 'pp。' +
      (m1Up ? '资金在活化，成交与成长风格往往同步改善。' : '资金沉淀在定期与理财，指数以震荡为主，红利占优。') + '</p></div>' +
      '<div class="mini-card"><div class="eyebrow">外部条件</div><b class="' + (spreadNarrow ? 'up' : 'down') + '">' +
      (spreadNarrow ? '改善' : '恶化') + '</b><p>中美 10Y 利差 ' + bpS(c.cnSpread) + '，20 日 ' + bpS(c.cnSpread20) + '。' +
      (spreadNarrow ? '利差收窄 + 人民币企稳，港股弹性大于 A 股。' : '利差深度倒挂，外资风险预算受限，港股承压更明显。') + '</p></div>' +
      '</div>' +
      '<div class="note" style="margin-top:12px">中国资产的三条主线：<b>信用（社融）决定方向、货币（M1−M2）决定风格、利差（中美）决定外资</b>。' +
      '三者同向时，指数级别的行情才会出现；分化时只做结构，不做仓位。</div>';
  }

  /* ---------- 美国 ---------- */
  function renderGrowth() {
    const c = ctx();
    const cards = [];
    const mk = (id) => {
      const o = IND(id); if (!o) return '';
      return kpiCard({
        name: o.label, en: o.en, val: fmtInd(o, o.last), unit: '',
        chg: o.chg, sub: (o.chg === null ? '—' : sign(o.chg) + nf(o.chg, o.dec)) + '<span class="mut" style="font-weight:500">较上期</span>',
        spark: spark(o.pts, (o.chg || 0) >= 0 ? '#c8322b' : '#1f8a5f', 58, 22),
        foot: o.date || ''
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
    ['UNRATE', 'ICSA', 'JTSJOL', 'CFNAI', 'WEI', 'GACDISA066MSFRBNY', 'GACDFSA066MSFRBPHI',
      'BACTSAMFRBDAL', 'RSAFS', 'INDPRO', 'CES0500000003'].forEach((id) => cards.push(mk(id)));
    $('#groCards').innerHTML = cards.join('');

    barLine($('#payChart'), { bars: (p && p.pts) ? p.pts.slice(-24) : [], line: ser('UNRATE').slice(-24), h: 200 });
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
        const diffIdx = ['CFNAI', 'WEI', 'UNRATE', 'GACDISA066MSFRBNY', 'GACDFSA066MSFRBPHI', 'BACTSAMFRBDAL', 'UMCSENT'].indexOf(o.id) >= 0;
        const yoy = y === null ? null : (diffIdx ? (o.last - y) : (o.last / y - 1) * 100);
        return '<tr><td><b>' + esc(o.label) + '</b><span class="sub2">' + esc(o.en) + (o.unit ? ' · ' + esc(o.unit) : '') + '</span></td>' +
          '<td class="num">' + fmtInd(o, o.last) + '</td>' +
          '<td class="num ' + cls(o.chg) + '">' + (o.chg === null ? '—' : sign(o.chg) + nf(o.chg, o.dec)) + '</td>' +
          '<td class="num ' + cls(yoy) + '">' + (yoy === null ? '—' : (diffIdx ? sign(yoy) + nf(yoy, o.dec) + 'pp' : pctS(yoy, 2))) + '</td>' +
          '<td class="mut">' + esc(o.date || '') + '</td>' +
          '<td>' + spark(o.pts, '#2b5f8a', 78, 20) + '</td>' +
          '<td class="mut">' + esc(o.freq) + '</td></tr>';
      }).join('') + '</tbody>';
  }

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
    ['T10YIE', 'T5YIE', 'T5YIFR', 'MICH', 'DFII10', 'DCOILWTICO', 'PCOPPUSDM', 'GASREGW'].forEach((id) => cards.push(mk(id)));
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
    const mean = {
      CPIAUCSL: '整体通胀，受能源与食品扰动', CPILFESL: '剔除食品能源，政策更看重',
      PCEPILFE: '美联储目标口径，权重最高', T10YIE: '市场定价的 10 年通胀中枢',
      T5YIFR: '5Y5Y 远期，最干净的预期锚', DFII10: '黄金与成长股的第一定价变量',
      MICH: '居民调查预期，影响工资谈判', DCOILWTICO: '通胀预期最快的传导渠道',
      PCOPPUSDM: '工业需求与再通胀的代理', PPIFIS: '上游价格，领先核心通胀'
    };
    $('#infTable').innerHTML = '<thead><tr><th>指标</th><th class="num">最新</th><th class="num">较上期</th>' +
      '<th>发布期</th><th>趋势</th><th>定价含义</th></tr></thead><tbody>' +
      rows.map((o) => '<tr><td><b>' + esc(o.label) + '</b><span class="sub2">' + esc(o.en) + (o.unit ? ' · ' + esc(o.unit) : '') + '</span></td>' +
        '<td class="num">' + fmtInd(o, o.last) + '</td>' +
        '<td class="num ' + cls(o.chg) + '">' + (o.chg === null ? '—' : sign(o.chg) + nf(o.chg, o.dec)) + '</td>' +
        '<td class="mut">' + esc(o.date || '') + '</td>' +
        '<td>' + spark(o.pts, '#c8322b', 78, 20) + '</td>' +
        '<td class="mut" style="font-size:11.5px">' + (mean[o.id] || '') + '</td></tr>').join('') + '</tbody>';
  }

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
      name: '净流动性', en: 'Net Liquidity', val: nf(c.nl, 2), unit: '万亿', chg: c.nl4w,
      sub: (c.nl4w > 0 ? '扩张 ' : '收缩 ') + nf(Math.abs(c.nl4w), 3) + '万亿/4周',
      spark: (D('net_liq') || {}).pts ? spark(D('net_liq').pts, '#2f7d7a', 58, 22) : '', foot: 'WALCL−TGA−RRP'
    }));
    cards.push(kpiCard({
      name: 'SOFR − IORB', en: 'Funding Spread', val: bpS(c.sofrIorb), unit: '', chg: c.sofrIorb,
      sub: c.sofrIorb > 0 ? '资金偏紧' : '资金偏松', foot: 'SOFR ' + nf(c.sofr, 2) + '% / IORB ' + nf(c.iorb, 2) + '%',
      spark: spark(ser('SOFR').slice(-60).map((p, i, a) => (i ? [p[0], p[1] - a[i - 1][1]] : [p[0], 0])).slice(1), '#2f7d7a', 58, 22)
    }));
    ['DGS2', 'DGS10', 'DGS30'].forEach((id) => cards.push(mk(id)));
    cards.push(kpiCard({
      name: '10Y-2Y 利差', en: 'Curve 10Y-2Y', val: bpS(c.curve), unit: '', chg: c.curve,
      sub: c.curve > 0 ? '正斜率' : '倒挂', foot: '10Y-3M ' + bpS(c.curve3m),
      spark: spark(ser('T10Y2Y'), (c.curve || 0) > 0 ? '#c8322b' : '#1f8a5f', 58, 22)
    }));
    ['WALCL', 'RRPONTSYD', 'WRESBAL', 'M2SL', 'BAMLH0A0HYM2', 'BAMLC0A0CM', 'NFCI', 'MORTGAGE30US'].forEach((id) => cards.push(mk(id)));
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
        return '<tr><td><b>' + esc(o.label) + '</b><span class="sub2">' + esc(o.en) + (o.unit ? ' · ' + esc(o.unit) : '') + '</span></td>' +
          '<td class="num">' + fmtInd(o, o.last) + '</td>' +
          '<td class="num ' + cls(o.chg) + '">' + (o.chg === null ? '—' : (isBp ? bpS(o.chg * 100, 0) : sign(o.chg) + nf(o.chg, o.dec))) + '</td>' +
          '<td class="num ' + cls(ch20) + '">' + (ch20 === null ? '—' : (isBp ? bpS(ch20 * 100, 0) : sign(ch20) + nf(ch20, o.dec))) + '</td>' +
          '<td class="mut">' + esc(o.date || '') + '</td>' +
          '<td>' + spark(o.pts, '#2b5f8a', 78, 20) + '</td></tr>';
      }).join('') + '</tbody>';

    $('#usAnalysis').innerHTML = usAnalysis(c);
    $('#usAlloc').innerHTML = usAllocation(c);
  }

  /* ---------- 汇率 · 大宗 ---------- */
  function dirOf(pos) { return pos > 0.25 ? '多' : pos < -0.25 ? '空' : '观望'; }

  function fxCard(x, kind) {
    const live = S.live[x.code];
    const px = live ? live.price : x.price;
    const pct = live ? live.pct : x.pct;
    const dec = x.dec === undefined ? 2 : x.dec;
    const ps = x.pts || [];
    const trend = ps.length > 1 ? ps[ps.length - 1][1] - ps[0][1] : 0;
    const col = trend > 0 ? '#c8322b' : trend < 0 ? '#1f8a5f' : '#9aa4ae';
    const r = (v) => (isNum(v) ? '<b class="' + cls(v) + '">' + pctS(v, 1) + '</b>' : '<b class="mut">—</b>');
    return '<div class="fxcard">' +
      '<div class="fx-hd"><div><b>' + esc(x.en) + '</b><span>' + esc(x.name) + '</span></div>' +
      (x.live ? '<span class="tag up">实时</span>'
        : '<span class="tag" title="该货币对无实时源，价格为最近一个官方日频收盘">日频 ' +
          esc((x.time || '').slice(5)) + '</span>') + '</div>' +
      '<div class="fx-px">' + nf(px, dec) + '<em class="' + cls(pct) + '">' + pctS(pct) + '</em></div>' +
      '<div class="fx-sp">' + spark(x.pts, col, 250, 44) + '</div>' +
      '<div class="fx-row"><span>20日</span>' + r(x.r20) + '<span>60日</span>' + r(x.r60) + '<span>250日</span>' + r(x.r250) + '</div>' +
      (isNum(x.pos52) ? '<div class="fx-pos"><i style="width:' + clamp(x.pos52, 2, 100) + '%"></i></div>' +
        '<div class="fx-ft">52 周区间 ' + nf(x.lo52, dec) + ' – ' + nf(x.hi52, dec) + ' · 分位 ' + x.pos52.toFixed(0) + '%' +
        (isNum(x.carry) ? ' · 套息 ' + pctS(x.carry, 2) : '') + '</div>' : '') +
      '</div>';
  }

  /* ---------- 原油：供需 / 库存 / 计价 / 通胀传导 ---------- */
  function renderOil() {
    const c = ctx();
    const cmd = (S.data && S.data.cmd) || [];
    const find = (en) => cmd.find((x) => x.en === en) || {};
    const wti = find('WTI Crude'), brt = find('Brent'), gas = find('Nat Gas'), gl = find('Gold');
    const bw = (isNum(wti.price) && isNum(brt.price)) ? brt.price - wti.price : null;
    const wti20 = (wti.pts && wti.pts.length > 11) ? (() => { const p = wti.pts; return (p[p.length - 1][1] / p[p.length - 12][1] - 1) * 100; })() : null;

    // EIA 库存（万桶）
    const inv = IND('EIA_WSTK_CHG') || {};
    const iv = (inv.pts || []).slice(-26);
    const invLast = isNum(inv.last) ? inv.last : null;
    const inv4 = iv.length >= 4 ? iv.slice(-4).reduce((a, b) => a + b[1], 0) / 4 : null;
    const draw = (inv4 || 0) < 0; // 去库=供给偏紧

    const demandOk = (c.cnPmi || 50) >= 50 && (c.wei || 0) > 0;
    const demandWeak = (c.cnPmi || 50) < 50 || (c.wei || 0) < -0.5;
    const oilUp = (wti.r60 || 0) > 5, oilDn = (wti.r60 || 0) < -5;
    const goldOil = c.goldOil;
    const oilHigh = isNum(goldOil) && goldOil < 20;

    const verdicts = [
      ['供给 · 库存', 'Supply & Stocks', [
        '<b>EIA 库存</b>：商业原油库存周变化 <b>' + (isNum(invLast) ? (invLast > 0 ? '+' : '') + nf(invLast, 0) + ' 万桶' : '—') +
        '</b>（' + esc(inv.date || '最近一期') + '），4 周均值 ' + (isNum(inv4) ? (inv4 > 0 ? '+' : '') + nf(inv4, 0) + ' 万桶' : '—') + '——' +
        (draw ? '连续去库，现货供需偏紧，对油价构成支撑。' : '持续累库，供给宽松或需求走弱，压制油价。'),
        '<b>价差结构</b>：Brent−WTI <b>' + (bw === null ? '—' : nf(bw, 2) + ' 美元') + '</b>——' +
        (bw !== null && bw > 6 ? '价差走阔指向海运/地缘溢价与非美需求相对强。' : '价差收窄，区域供需趋于平衡。'),
        '<b>供给弹性</b>：OPEC+ 减产执行率、美页岩钻机数无免费实时源，用库存与价差作为供需缺口的 observable 代理。',
        '<b>传导</b>：' + (draw ? '去库 → 现货升水与近端走强 → 通胀预期抬头的风险上升。' : '累库 → 现货宽松 → 通胀压力缓和。')
      ], draw ? '结论：<b>库存去化、供给偏紧</b>——油价下方有支撑，关注通胀预期上行对长久期债券的压制；单周库存噪声大，以 4 周方向为准。'
        : '结论：<b>库存累积、供给宽松</b>——油价上行需需求配合，累库延续则能源敞口保持低配。'],
      ['需求 · 景气', 'Demand', [
        '<b>中国</b>：制造业 PMI <b>' + nf(c.cnPmi, 1) + '</b>（' + (c.cnPmi >= 50 ? '荣枯线上' : '荣枯线下') + '）——中国是全球原油需求增量的主要来源。',
        '<b>美国</b>：WEI <b>' + nf(c.wei, 2) + '</b>——' + ((c.wei || 0) > 0 ? '高于趋势，需求有韧性。' : '低于趋势，需求边际走弱。'),
        '<b>价格动量</b>：WTI 60 日 <b>' + pctS(wti.r60, 1) + '</b>、20 日 ' + pctS(wti20, 1) + '——' +
        (oilUp ? '中期趋势向上，需求预期或风险溢价主导。' : oilDn ? '中期趋势向下，需求担忧主导。' : '区间震荡，缺乏方向。'),
        '<b>传导</b>：' + (demandOk ? '中美共振扩张 → 需求端对油价形成支撑。' : demandWeak ? '中美景气偏弱 → 需求缺乏弹性，油价易被供给扰动放大波动。' : '中美景气分化 → 需求信号中性。')
      ], demandOk ? '结论：<b>需求端扩张支撑</b>——油价回调可视为配置窗口，能源股相对受益；PMI 跌破 50 且 WEI 转负则下调需求判断。'
        : demandWeak ? '结论：<b>需求端疲弱</b>——反弹逢高减能源敞口，油价的通缩信号利好债券久期。'
        : '结论：<b>需求中性</b>——油价由供给与地缘主导，不做需求侧的趋势假设。'],
      ['计价 · 美元', 'USD Denomination', [
        '<b>美元指数</b>：<b>' + nf(c.dxy, 2) + '</b>（20 日 ' + pctS(c.dxy20, 1) + '）——原油以美元计价，' +
        ((c.dxy20 || 0) > 0 ? '强美元对油价构成折价。' : '弱美元减轻计价压力、抬升以美元计价的大宗。'),
        '<b>实际利率</b>：10Y <b>' + nf(c.real10, 2) + '%</b>（20 日 ' + bpS(c.dReal) + '）——实际利率上行同时抬升持有商品的机会成本。',
        '<b>金油比</b>：<b>' + nf(goldOil, 1) + '</b>——' + (oilHigh ? '金油比偏低，风险偏好强、工业需求定价占优。' : '金油比偏高，避险情绪浓、工业需求偏弱。'),
        '<b>传导</b>：' + (((c.dxy20 || 0) > 0 && (c.dReal || 0) > 0) ? '强美元 + 实际利率上行双重压制油价与大宗。' : '计价与实际利率环境对大宗中性或偏友好。')
      ], ((c.dxy20 || 0) > 1 && (c.dReal || 0) > 0) ? '结论：<b>计价逆风</b>——强美元与高实际利率压制油价，能源敞口对冲汇率风险。'
        : ((c.dxy20 || 0) < -1) ? '结论：<b>计价顺风</b>——弱美元抬升美元计价大宗，能源与商品可适度超配。'
        : '结论：<b>计价中性</b>——油价回归自身供需，美元方向是次级变量。'],
      ['通胀传导', 'Inflation Pass-through', [
        '<b>通胀预期</b>：10Y 盈亏平衡 <b>' + nf(c.be10, 2) + '%</b>（20 日 ' + bpS(c.dBe10) + '）——油价通过通胀预期影响名义利率与久期定价。',
        '<b>汽油零售</b>：<b>' + nf(last('GASREGW'), 3) + ' 美元/加仑</b>——终端油价向 CPI 能源分项传导的直接渠道。',
        '<b>天然气</b>：Henry Hub <b>' + nf(gas.price, 2) + '</b> 美元——能源价格谱系分化，油气比反映相对供需。',
        '<b>传导链</b>：' + (oilUp ? '油价上行 → 通胀预期抬头 → 名义利率上行、长久期债券承压、能源与通胀保值资产受益。'
          : oilDn ? '油价下行 → 通胀压力缓解 → 利好债券久期、能源股承压。' : '油价区间震荡 → 对通胀路径影响中性。')
      ], oilUp ? '结论：<b>通胀端偏鹰</b>——油价趋势上行时减长久期、加能源与短久期；通胀预期突破前高是确认信号。'
        : oilDn ? '结论：<b>通胀端偏鸽</b>——油价走弱为债券久期打开空间，能源股相对承压。'
        : '结论：<b>通胀影响中性</b>——油价区间内对利率与久期方向不构成主要驱动。']
    ];
    document.getElementById('oilVerdict').innerHTML = verdicts.map((v) => bondVerdictCard(v[0] + ' · 传导结论', v[1], v[2], v[3])).join('');

    const gauge = (v, left, right, invert) => {
      const x = isNum(v) ? clamp(50 + v * (invert ? -1 : 1) * 8, 3, 97) : 50;
      return '<div class="gauge"><div class="track"><div class="needle" style="left:' + x + '%"></div></div>' +
        '<div class="scale"><span>' + left + '</span><span>' + right + '</span></div></div>';
    };
    document.getElementById('oilState').innerHTML = [
      '<div class="panel state k3"><div class="lbl">WTI 价格动量</div>' +
      '<div class="val ' + cls(wti.r60) + '">' + nf(wti.price, 2) + '<small>' + pctS(wti.r60) + ' / 60日</small></div>' +
      '<div class="desc">' + (oilUp ? '中期趋势向上' : oilDn ? '中期趋势向下' : '区间震荡') + ' · 20 日 ' + pctS(wti20, 1) + '</div>' +
      gauge(wti.r60, '弱势', '强势', false) + '</div>',
      '<div class="panel state k2"><div class="lbl">EIA 库存 4 周</div>' +
      '<div class="val ' + (draw ? 'up' : 'down') + '">' + (isNum(inv4) ? (inv4 > 0 ? '+' : '') + nf(inv4, 0) : '—') + '<small>万桶 / 周</small></div>' +
      '<div class="desc">' + (draw ? '连续去库，供给偏紧' : '持续累库，供给宽松') + ' · 单周 ' + (isNum(invLast) ? nf(invLast, 0) : '—') + '</div>' +
      gauge(inv4, '累库', '去库', true) + '</div>',
      '<div class="panel state k1"><div class="lbl">Brent − WTI 价差</div>' +
      '<div class="val">' + (bw === null ? '—' : nf(bw, 2)) + '<small>美元 / 桶</small></div>' +
      '<div class="desc">' + (bw !== null && bw > 6 ? '海运/地缘溢价走阔' : '区域价差收窄') + ' · 金油比 ' + nf(goldOil, 1) + '</div>' +
      gauge(bw, '收窄', '走阔', false) + '</div>',
      '<div class="panel state k4"><div class="lbl">通胀传导（10Y BEI）</div>' +
      '<div class="val">' + nf(c.be10, 2) + '%<small>' + bpS(c.dBe10) + ' / 20日</small></div>' +
      '<div class="desc">' + ((c.dBe10 || 0) > 5 ? '通胀预期上行，压制久期' : '通胀预期平稳或回落') + '</div>' +
      gauge(c.dBe10, '回落', '上行', false) + '</div>'
    ].join('');

    const o5 = (S.data && S.data.oil5y) || {};
    const has5y = o5.ok && (o5.wti || []).length > 10 && (o5.goldoil || []).length > 10;
    chart(document.getElementById('oilPriceChart'), {
      series: has5y ? [
        { pts: o5.wti, color: '#2b5f8a' },
        { pts: o5.brent, color: '#c8322b' },
        { pts: o5.goldoil, color: '#a9812f', axis: 'r' }
      ] : [
        { pts: (wti.pts || []).slice(-60), color: '#2b5f8a' },
        { pts: (brt.pts || []).slice(-60), color: '#c8322b' },
        { pts: (gl.pts || []).slice(-60), color: '#a9812f', axis: 'r' }
      ], h: 200, yDec: 0, yDec2: 0
    });
    document.getElementById('oilPriceMeta').textContent = has5y
      ? (o5.start + ' ~ ' + o5.end + ' · ' + o5.n + ' 周 · 金油比右轴')
      : ('WTI ' + nf(wti.price, 2) + ' · Brent ' + nf(brt.price, 2) + ' · 金油比 ' + nf(goldOil, 1));
    const ma4 = iv.map((p, i) => [p[0], i >= 3 ? iv.slice(i - 3, i + 1).reduce((a, b) => a + b[1], 0) / 4 : p[1]]);
    chart(document.getElementById('oilInvChart'), {
      series: [
        { pts: iv, color: '#2b5f8a' },
        { pts: ma4, color: '#a9812f', dash: true }
      ], h: 200, yDec: 0, hline: 0, hlabel: '前后平衡'
    });
    document.getElementById('oilInvMeta').textContent = '最新 ' + (isNum(invLast) ? nf(invLast, 0) + ' 万桶' : '—') + ' · ' + esc(inv.date || '');

    /* ---- 供需平衡 · 近5年基本面三图 ---- */
    const of = (S.data && S.data.oilFund) || {};
    if (of.ok && of.supply && of.balance && of.demand) {
      // 供给：美国原油产量（左，千桶/日）+ 同比增量（右，%）
      const prod = of.supply.prod || [];
      const yoy = prod.map((p, i) => [p[0], i >= 52 && prod[i - 52][1] > 0
        ? Math.round((p[1] / prod[i - 52][1] - 1) * 1000) / 10 : null]).filter((p) => p[1] !== null);
      chart(document.getElementById('oilSupplyChart'), {
        series: [
          { pts: prod, color: '#2b5f8a' },
          { pts: yoy, color: '#a9812f', axis: 'r', dash: true }
        ], h: 190, yDec: 0, yDec2: 1
      });
      const pLast = prod.length ? prod[prod.length - 1] : null;
      const yLast = yoy.length ? yoy[yoy.length - 1][1] : null;
      const p0 = prod.length ? prod[0][1] : null;
      const pChg = (isNum(pLast && pLast[1]) && isNum(p0) && p0 > 0) ? (pLast[1] / p0 - 1) * 100 : null;
      document.getElementById('oilSupplyMeta').textContent = (of.start || '') + ' ~ ' + (of.end || '');
      document.getElementById('oilSupplyNote').innerHTML =
        '<b>美国产量</b>：最新 <b>' + (pLast ? nf(pLast[1], 0) : '—') + ' 千桶/日</b>（' + esc(pLast ? pLast[0] : '') +
        '），近5年 ' + (isNum(pChg) ? (pChg > 0 ? '+' : '') + pChg.toFixed(1) + '%' : '—') +
        '，同比 ' + (isNum(yLast) ? (yLast > 0 ? '+' : '') + yLast.toFixed(1) + '%' : '—') +
        '——美国页岩是非 OPEC 增量的核心边际供给。' +
        '<br><b>观察口径</b>：OPEC+ 减产执行率与剩余产能无免费实时源，未用编造值；产量同比 + 库存方向共同反推供需缺口。';

      // 库存平衡表：商业库存 + SPR（千桶 → 百万桶），同轴
      const toM = (arr) => (arr || []).map((p) => [p[0], Math.round(p[1] / 100) / 10]);

      const comm = toM(of.balance.commercial), spr = toM(of.balance.spr);
      chart(document.getElementById('oilBalanceChart'), {
        series: [
          { pts: comm, color: '#2b5f8a' },
          { pts: spr, color: '#6b5b95' }
        ], h: 190, yDec: 0
      });
      const cLast = comm.length ? comm[comm.length - 1] : null;
      const sLast = spr.length ? spr[spr.length - 1] : null;
      const s0 = spr.length ? spr[0][1] : null;
      const sChg = (isNum(sLast && sLast[1]) && isNum(s0)) ? sLast[1] - s0 : null;
      document.getElementById('oilBalanceMeta').textContent = (of.start || '') + ' ~ ' + (of.end || '');
      document.getElementById('oilBalanceNote').innerHTML =
        '<b>商业库存</b>：' + (cLast ? nf(cLast[1], 0) : '—') + ' 百万桶（' + esc(cLast ? cLast[0] : '') + '）' +
        ' · <b>SPR</b>：' + (sLast ? nf(sLast[1], 0) : '—') + ' 百万桶，近5年' +
        (isNum(sChg) ? (sChg < 0 ? '释放 ' + nf(Math.abs(sChg), 0) + ' 百万桶' : '回补 ' + nf(sChg, 0) + ' 百万桶') : '—') +
        '——SPR 缓冲垫变化影响美国应对供给冲击的能力。';

      // 需求端：美国 WEI（左）+ 汽油零售价（右）+ 中国 PMI 作文字注
      const wei = of.demand.wei || [], gasp = of.demand.gas || [], cnpmi = of.demand.cnpmi || [];
      chart(document.getElementById('oilDemandChart'), {
        series: [
          { pts: wei, color: '#1f8a5f' },
          { pts: gasp, color: '#c8322b', axis: 'r', dash: true }
        ], h: 190, yDec: 1, yDec2: 2, hline: 0, hlabel: 'WEI趋势'
      });
      const wLast = wei.length ? wei[wei.length - 1] : null;
      const gLast = gasp.length ? gasp[gasp.length - 1] : null;
      const mLast = cnpmi.length ? cnpmi[cnpmi.length - 1] : null;
      document.getElementById('oilDemandMeta').textContent = (of.start || '') + ' ~ ' + (of.end || '');
      document.getElementById('oilDemandNote').innerHTML =
        '<b>美国 WEI</b> ' + (wLast ? nf(wLast[1], 2) : '—') + '（' + (isNum(wLast && wLast[1]) && wLast[1] > 0 ? '高于趋势' : '低于趋势') +
        '）· <b>汽油零售</b> ' + (gLast ? nf(gLast[1], 3) : '—') + ' 美元/加仑（' + esc(gLast ? gLast[0] : '') +
        '）· <b>中国制造业 PMI</b> ' + (mLast ? nf(mLast[1], 1) : '—') + '（' + esc(mLast ? mLast[0] : '') +
        '）——' + ((mLast && mLast[1] >= 50) || (isNum(wLast && wLast[1]) && wLast[1] > 0) ? '中美景气对需求形成支撑。' : '中美景气偏弱，需求缺乏弹性。');

      // 真实 3-2-1 裂解价差图（Yahoo Finance RB=F / HO=F / CL=F）
      const ck = of.crack321 || {};
      if (ck.ok && ck.pts && ck.pts.length > 5) {
        chart(document.getElementById('oilCrackChart'), {
          series: [{ pts: ck.pts, color: '#c8322b', area: true, name: '3-2-1 裂解价差($/桶)' }],
          h: 190, yDec: 1, hline: 20, hlabel: '历史中枢 $20'
        });
        const cm = document.getElementById('oilCrackMeta');
        if (cm) cm.textContent = '最新 $' + nf(ck.last, 2) + '/桶 · 52周 ' + nf(ck.pct52, 0) + '% 分位';
        const cn = document.getElementById('oilCrackNote');
        if (cn) cn.innerHTML = '<b>3-2-1 裂解价差 $' + nf(ck.last, 2) + '/桶</b>（20日 ' + sign(ck.chg20) + nf(ck.chg20, 2) + ' / 60日 ' + sign(ck.chg60) + nf(ck.chg60, 2) +
          '；RBOB $' + nf(ck.rb_last, 2) + ' · HO $' + nf(ck.ho_last, 2) + '）——' +
          (ck.last > 28 ? '炼厂毛利丰厚，指向终端成品油需求强劲或炼能偏紧，对原油现货构成底部支撑。' :
            ck.last < 15 ? '炼厂毛利偏薄，终端需求疲弱，存在炼厂减产压低原油采购的风险。' : '炼厂利润处于健康区间，终端需求平稳。');
      }
    } else {
      ['oilSupplyChart', 'oilBalanceChart', 'oilDemandChart'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = '<div class="mut" style="padding:20px;font-size:12px">近5年基本面数据未就绪</div>';
      });
      ['oilSupplyMeta', 'oilBalanceMeta', 'oilDemandMeta'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.textContent = '';
      });
    }

    const oilCards = [
      ['WTI 20日', pctS(wti20, 1), wti20, '近端动量，正=上涨'],
      ['WTI 60日', pctS(wti.r60, 1), wti.r60, '中期趋势'],
      ['WTI 250日', pctS(wti.r250, 1), wti.r250, '年度趋势'],
      ['52周分位', isNum(wti.pos52) ? wti.pos52.toFixed(0) + '%' : '—', null, '区间 ' + nf(wti.lo52, 0) + '–' + nf(wti.hi52, 0)]
    ];
    document.getElementById('oilCards').innerHTML = oilCards.map((x) =>
      '<div class="panel state"><div class="lbl">' + x[0] + '</div><div class="val ' + cls(x[2]) + '">' + x[1] + '</div>' +
      '<div class="desc">' + x[3] + '</div></div>').join('');

    const energy = cmd.filter((x) => ['WTI Crude', 'Brent', 'Nat Gas'].indexOf(x.en) >= 0);
    document.getElementById('oilGrid').innerHTML = energy.map((x) => fxCard(x, 'cmd')).join('') || '<div class="panel pad mut">能源数据未就绪</div>';

    const sig = [
      ['能源股 / 原油多头',
        oilUp || draw ? '超配' : oilDn ? '低配' : '中性',
        'WTI 60 日 ' + pctS(wti.r60, 1) + '、库存 4 周 ' + (isNum(inv4) ? (inv4 > 0 ? '+' : '') + nf(inv4, 0) + ' 万桶' : '—'),
        draw && oilUp ? '去库 + 趋势向上，供需共振' : demandWeak ? '需求走弱，反弹即减仓' : '库存转累或 WTI 20 日动量转负'],
      ['债券久期（通胀渠道）',
        oilUp ? '减久期' : oilDn ? '加久期' : '中性',
        '10Y 盈亏平衡 ' + nf(c.be10, 2) + '%（20 日 ' + bpS(c.dBe10) + '）',
        oilUp ? '油价上行抬升通胀预期，压制长久期' : '油价走弱打开久期空间',
        '油价重回上涨且 BEI 突破前高'],
      ['通胀保值 / 黄金',
        oilUp && (c.dBe10 || 0) > 5 ? '增配' : '基础仓位',
        '金油比 ' + nf(goldOil, 1) + '、BEI 20 日 ' + bpS(c.dBe10),
        '油价与通胀预期同升时，通胀保值资产受益',
        '实际利率反弹 40bp 或油价趋势转负']
    ];
    document.getElementById('oilSignals').innerHTML = sig.map((s) =>
      '<div class="panel pad"><div style="display:flex;align-items:baseline;gap:8px"><b style="font-size:13px">' + esc(s[0]) + '</b>' +
      '<span class="tag ' + (s[1] === '超配' || s[1] === '加久期' || s[1] === '增配' ? 'up' : '') + '" style="margin-left:auto">' + esc(s[1]) + '</span></div>' +
      '<div class="note" style="margin-top:8px">' + esc(s[2]) + '<br><span class="mut">触发：</span>' + esc(s[3]) + '<br><span class="mut">失效：</span>' + esc(s[4] || '—') + '</div></div>').join('');

    /* ---- 分析框架：商品属性（供给 / 需求 / 库存与平衡表）---- */
    const gasPx = last('GASREGW');
    const dirWord = (r, up, dn) => isNum(r) ? (r > 3 ? up : r < -3 ? dn : '区间震荡') : '数据不足';
    const priceTrend = dirWord(wti.r60, '中期上行', '中期下行');
    const cmdCards = [
      bondVerdictCard('供给端 · OPEC+ 与剩余产能', 'OPEC+ & Spare Capacity', [
        '<b>观察口径</b>：减产/增产决议、配额执行率、中东核心产油国（沙特/阿联酋/科威特）剩余产能缓冲垫——决定中长期定价中枢与供给弹性。',
        '<b>可观测代理</b>：WTI 60 日为 <b>' + pctS(wti.r60, 1) + '</b>（' + priceTrend + '），250 日 ' + pctS(wti.r250, 1) + '；趋势与库存方向共振时，可反推供给端松紧。',
        '<b>数据状态</b>：OPEC+ 减产执行率与剩余产能无免费实时源，未用编造值填充；以价格动量 + 库存方向作为供需缺口的替代读数。',
        '<b>传导</b>：执行率下滑 / 剩余产能释放 → 中枢下移；地缘扰动叠加低缓冲垫 → 风险溢价上行。'
      ], '结论：<b>' + (oilUp ? '供给端偏紧定价占优' : oilDn ? '供给宽松预期主导' : '供给信号中性') + '</b>——关注 OPEC+ 会议与月度配额公告验证。'),
      bondVerdictCard('供给端 · 非 OPEC 增量', 'Non-OPEC Supply', [
        '<b>美国页岩油</b>：看钻机数、完井效率、单井产量衰减与边际盈亏平衡成本——决定美国供给的价格弹性上限。',
        '<b>其他增量</b>：巴西、圭亚那、加拿大深海与油砂项目——投产周期长、边际成本高，构成中期供给曲线的右移来源。',
        '<b>可观测代理</b>：WTI 250 日 <b>' + pctS(wti.r250, 1) + '</b>、52 周分位 ' + (isNum(wti.pos52) ? wti.pos52.toFixed(0) + '%' : '—') + '，价格相对成本的位置决定边际产能开关。',
        '<b>数据状态</b>：钻机数（Baker Hughes）、DUC 与单井递减为付费/注册源，本页不作精确数字，仅给方向。'
      ], '结论：油价处于成本曲线 ' + (isNum(wti.pos52) ? wti.pos52.toFixed(0) + '%' : '—') + ' 分位——' + (isNum(wti.pos52) && wti.pos52 > 70 ? '高边际产能有复产动机，中期供给弹性偏大。' : '低于成本曲线上沿，页岩增产受限。')),
      bondVerdictCard('需求端 · 宏观 / 工业 / 替代', 'Demand & Transition', [
        '<b>宏观与工业活动</b>：全球 GDP、制造业 PMI，以及交通出行（汽油 / 航空煤油）与化工原料需求——中国 PMI <b>' + nf(c.cnPmi, 1) + '</b>、美国 WEI <b>' + nf(c.wei, 2) + '</b>。',
        '<b>终端交叉验证</b>：美国汽油零售价 <b>' + nf(gasPx, 3) + ' 美元/加仑</b>，反映成品油终端需求的真实强弱。',
        '<b>能源替代与效率</b>：电动车渗透率、新能源装机与能效提升压制长期需求斜率（结构性、慢变量），高频读数难以捕捉，仅作方向提示。',
        '<b>传导</b>：' + (demandOk ? '中美景气扩张 → 工业与出行需求共振，需求端支撑油价。' : demandWeak ? '中美景气偏弱 → 需求缺乏弹性，油价易被供给扰动放大。' : '中美景气分化 → 需求信号中性。')
      ], '结论：<b>' + (demandOk ? '需求端扩张支撑' : demandWeak ? '需求端疲弱' : '需求中性') + '</b>——长期看替代与效率使需求斜率下移，短期看中美景气高频波动。'),
      bondVerdictCard('库存与平衡表', 'Stocks & Balance', [
        '<b>高频库存</b>：EIA 商业原油库存周变化 <b>' + (isNum(invLast) ? (invLast > 0 ? '+' : '') + nf(invLast, 0) + ' 万桶' : '—') + '</b>，4 周均值 ' + (isNum(inv4) ? (inv4 > 0 ? '+' : '') + nf(inv4, 0) : '—') + '——' + (draw ? '去库、现货偏紧' : '累库、供给宽松') + '。',
        '<b>平衡表来源</b>：EIA / API / IEA / OPEC 月报供需平衡预测，及 OECD 商业库存、美国 SPR、全球浮仓——判断中期供需缺口与缓冲。',
        '<b>数据状态</b>：API / IEA / OPEC 月报、OECD 库存、SPR 与浮仓为付费或注册源，免费接口不可得；以 EIA 官方周度序列作核心 observable。',
        '<b>传导</b>：' + (draw ? '连续去库 → 现货升水与近端走强，通胀预期上行风险抬升。' : '持续累库 → 现货宽松，通胀压力缓和。')
      ], '结论：<b>' + (draw ? '库存去化、供给偏紧' : '库存累积、供给宽松') + '</b>——单周噪声大，以 4 周方向为准。')
    ];
    const cmdEl = document.getElementById('oilFrameCmd');
    if (cmdEl) cmdEl.innerHTML = cmdCards.join('');

    /* ---- 分析框架：金融属性（美元 / 利率 / 资金面）---- */
    const finCards = [
      bondVerdictCard('美元与实际利率（计价与持仓成本）', 'USD & Real Rates', [
        '<b>美元计价</b>：美元指数 <b>' + nf(c.dxy, 2) + '</b>（20 日 ' + pctS(c.dxy20, 1) + '）——原油以美元计价，强美元压制美元计价大宗。',
        '<b>实际利率</b>：10Y TIPS <b>' + nf(c.real10, 2) + '%</b>（20 日 ' + bpS(c.dReal) + '）——抬升持有商品的机会成本与展期成本。',
        '<b>通胀预期</b>：10Y 盈亏平衡 <b>' + nf(c.be10, 2) + '%</b>（20 日 ' + bpS(c.dBe10) + '）——油价向名义利率与久期定价传导的桥梁。',
        '<b>传导</b>：' + (((c.dxy20 || 0) > 1 && (c.dReal || 0) > 0) ? '强美元 + 实际利率上行，双重压制油价与大宗持仓。' : '计价与持仓成本环境对大宗中性或偏友好。')
      ], '结论：<b>' + (((c.dxy20 || 0) > 1 && (c.dReal || 0) > 0) ? '计价逆风' : (c.dxy20 || 0) < -1 ? '计价顺风' : '计价中性') + '</b>——美元方向是次级变量，油价回归自身供需。'),
      bondVerdictCard('流动性与资金面', 'Liquidity & Positioning', [
        '<b>风险偏好</b>：VIX <b>' + nf(c.vix, 1) + '</b>——' + (isNum(c.vix) && c.vix > 22 ? '波动率抬升，风险偏好收缩，商品持仓意愿下降。' : '波动率温和，风险偏好平稳。'),
        '<b>资金结构</b>：CFTC 非商业多空净持仓反映投机拥挤度——为注册/付费源，免费接口不可得，本页不填伪精确数字，仅提示观察方向。',
        '<b>可观测代理</b>：金油比 <b>' + nf(goldOil, 1) + '</b>——' + (oilHigh ? '偏低，风险偏好强、工业需求定价占优。' : '偏高，避险情绪浓、工业需求偏弱。'),
        '<b>传导</b>：VIX 上行与净多头拥挤同时回落，往往放大油价下行的负反馈。'
      ], '结论：风险偏好 <b>' + (isNum(c.vix) && c.vix > 22 ? '收缩' : '平稳') + '</b>——资金面为放大器而非中枢，方向与供需共振时弹性最大。')
    ];
    const finEl = document.getElementById('oilFrameFin');
    if (finEl) finEl.innerHTML = finCards.join('');

    /* ---- 分析框架：三大价差观察法（交叉验证基本面）---- */
    const spreadCards = [
      ['跨期价差 · Curve / 月差', 'Backwardation / Contango',
        '<b>读法</b>：Backwardation（近高远低）对应现货偏紧或去库；Contango（近低远高）反映现货宽松或累库。',
        '<b>当前代理</b>：EIA 库存 4 周 ' + (isNum(inv4) ? (inv4 > 0 ? '+' : '') + nf(inv4, 0) + ' 万桶' : '—') + ' → ' + (draw ? '偏 Backwardation（去库）' : '偏 Contango（累库）') + '。',
        '<b>数据状态</b>：近月/远月合约期限结构需付费行情，未用编造值填充；以库存方向给方向性判断。'],
      ['裂解价差 · 3-2-1 Crack Spread', 'Refinery Margin (Live)',
        '<b>读法</b>：3-2-1 裂解价差 = (2×RBOB汽油 + 1×HO取暖油 − 3×WTI)/3，反映炼厂真实加工利润与终端成品油需求强度。',
        '<b>实时读数</b>：<b>' + (isNum(c.crack321) ? '$' + nf(c.crack321, 2) + '/桶' : '—') + '</b>' +
        (of.crack321 && isNum(of.crack321.pct52) ? '（52 周 ' + nf(of.crack321.pct52, 0) + '% 分位，20 日 ' + sign(of.crack321.chg20) + nf(of.crack321.chg20, 2) + '）' : '') +
        '——' + ((c.crack321 || 0) > 25 ? '炼厂利润走阔，终端成品油需求强劲。' : (c.crack321 || 0) < 16 ? '炼厂利润偏弱，终端需求承压。' : '炼厂毛利温和。'),
        '<b>数据源</b>：Yahoo Finance 外盘期货主力连续（RB=F / HO=F / CL=F）日频实时计算。'],
      ['跨区价差 · Brent−WTI', 'Regional Spread',
        '<b>读法</b>：Brent−WTI 走阔指向海运/地缘溢价与非美需求相对强；收窄则区域供需趋于平衡。',
        '<b>实时读数</b>：Brent−WTI <b>' + (bw === null ? '—' : nf(bw, 2) + ' 美元') + '</b>\u2014\u2014' + (bw !== null && bw > 6 ? '海运/地缘溢价走阔。' : '区域价差收窄。'),
        '<b>Brent−Dubai</b>：反映中东向亚洲贸易流向与运费，需 Dubai 现货挂牌价（付费源），本页标注方向口径不填数。']
    ];
    const spEl = document.getElementById('oilFrameSpread');
    if (spEl) spEl.innerHTML = spreadCards.map((s) => bondVerdictCard(s[0], s[1], [s[2], s[3], s[4]],
      '交叉验证：三大价差与库存方向一致时，基本面信号更可靠；背离时优先看现货与库存。')).join('');
  }

  /* ---------- 大类资产相关性：矩阵 + 解读 + 配置 ---------- */
  function renderCorr() {
    const corr = (S.data && S.data.corr) || {};
    const mEl = document.getElementById('corrMatrix');
    if (!corr.ok || !corr.matrix) {
      if (mEl) mEl.innerHTML = '<div class="mut" style="padding:18px;font-size:12px">相关性数据未就绪</div>';
      return;
    }
    const labels = corr.labels || [], M = corr.matrix;
    const n = labels.length;
    document.getElementById('corrMeta').textContent = corr.n_weeks + ' 周 · ' + (corr.start || '') + ' ~ ' + (corr.end || '');
    document.getElementById('corrWindow').textContent = (corr.n_weeks || 0) + ' 周窗口';

    const cell = 46, pad = 84, size = pad + cell * n + 8;
    let h = '<svg viewBox="0 0 ' + size + ' ' + size + '" style="width:100%;max-width:' + size + 'px;height:auto;font-family:var(--mono)">';
    for (let j = 0; j < n; j++) {
      h += '<text x="' + (pad + j * cell + cell / 2) + '" y="' + (pad - 8) + '" text-anchor="middle" font-size="11" fill="var(--ink2)">' + esc(labels[j]) + '</text>';
    }
    for (let i = 0; i < n; i++) {
      h += '<text x="' + (pad - 8) + '" y="' + (pad + i * cell + cell / 2 + 4) + '" text-anchor="end" font-size="11" fill="var(--ink2)">' + esc(labels[i]) + '</text>';
      for (let j = 0; j < n; j++) {
        const v = M[i][j], val = isNum(v) ? v : 0, a = Math.min(1, Math.abs(val) * 1.15);
        const fill = i === j ? '#eceff2' : (val >= 0 ? 'rgba(200,50,43,' + (0.12 + a * 0.72) + ')' : 'rgba(31,138,95,' + (0.12 + a * 0.72) + ')');
        const x = pad + j * cell, y = pad + i * cell;
        h += '<rect x="' + x + '" y="' + y + '" width="' + (cell - 3) + '" height="' + (cell - 3) + '" rx="4" fill="' + fill + '"/>';
        h += '<text x="' + (x + (cell - 3) / 2) + '" y="' + (y + (cell - 3) / 2 + 4) + '" text-anchor="middle" font-size="10.5" fill="' + (a > 0.55 ? '#fff' : 'var(--ink)') + '">' + (isNum(v) ? v.toFixed(2) : '—') + '</text>';
      }
    }
    h += '</svg>';
    mEl.innerHTML = h;

    const R = corr.recent || {}, SH = corr.shifts || {};
    const kv = (pair, name) => {
      const r = R[pair], s = SH[pair];
      if (!isNum(r)) return '<li>' + esc(name) + '：数据不足</li>';
      const tag = r > 0.3 ? '正相关' : r < -0.3 ? '负相关' : '弱相关';
      const shift = isNum(s) ? '，较前半段' + (s > 0 ? '走强 ' + (s * 100).toFixed(0) + 'pp' : '走弱 ' + Math.abs(s * 100).toFixed(0) + 'pp') : '';
      const desc = pair === 'gold_dxy' ? (r < -0.2 ? '弱美元利好黄金的逻辑仍成立。' : '黄金与美元脱钩，定价转向避险/央行购金。')
        : pair === 'gold_spx' ? (r > 0.3 ? '黄金与股票同涨，流动性/去美元化叙事主导。' : '黄金发挥避险对冲作用。')
        : pair === 'bond_spx' ? (r < 0 ? '股债负相关，债券可对冲股票回撤。' : '股债同向，久期的分散价值下降。')
        : pair === 'oil_dxy' ? (r < -0.2 ? '强美元压制油价，计价效应显著。' : '油价与美元同向，供给/地缘主导。')
        : pair === 'cny_spx' ? (r < 0 ? '人民币贬值对应股票偏弱，外资敏感。' : '汇率与股市同向。')
        : pair === 'cnbond_ashare' ? (r < 0 ? '中债与 A 股负相关，国内股债跷跷板成立，中债可对冲权益回撤。' : '中债与 A 股同向，避险属性减弱，久期分散价值下降。')
        : pair === 'ashare_spx' ? (r > 0.3 ? 'A 股与美股同向，全球风险偏好共振，分散有限。' : 'A 股与美股相关性弱，走势相对独立。')
        : pair === 'cnbond_bond' ? (r > 0.3 ? '中美债市同向，全球利率周期共振。' : '中美债市分化，国内货币政策独立性较强。')
        : pair === 'cny_ashare' ? (r < 0 ? '人民币贬值对应 A 股偏弱，外资流向敏感。' : '汇率与 A 股同向，贬值未必压制权益。')
        : '油价与黄金联动反映通胀/避险预期。';
      return '<li><b>' + esc(name) + '</b> 近半段 ' + r.toFixed(2) + '（' + tag + shift + '）——' + desc + '</li>';
    };
    let vh = '<ul style="margin:0;padding-left:18px;font-size:12.5px;line-height:1.95;color:var(--ink2)">';
    vh += kv('gold_spx', '黄金 × 美股') + kv('gold_dxy', '黄金 × 美元') + kv('bond_spx', '美债 × 美股') +
      kv('oil_dxy', '原油 × 美元') + kv('cnbond_ashare', '中债 × A 股') + kv('ashare_spx', 'A 股 × 美股') +
      kv('cnbond_bond', '中债 × 美债') + kv('cny_ashare', '人民币 × A 股') + '</ul>';
    document.getElementById('corrVerdict').innerHTML = vh;

    const goldDxy = R.gold_dxy, bondSpx = R.bond_spx, cnBndAsh = R.cnbond_ashare, ashSpx = R.ashare_spx;
    const hedgeScarce = isNum(bondSpx) && bondSpx > 0;
    const goldHedge = isNum(goldDxy) && goldDxy < -0.2;
    const cnHedge = isNum(cnBndAsh) && cnBndAsh < -0.2;
    const alloc = [
      ['美股', hedgeScarce ? '中性偏谨慎' : '中性',
        '美股与美债' + (hedgeScarce ? '同向，久期对冲失效，降低净风险敞口' : '负相关，可用美债平衡权益波动'), 'bond_spx = ' + (isNum(bondSpx) ? bondSpx.toFixed(2) : '—')],
      ['A 股', isNum(ashSpx) && ashSpx > 0.3 ? '共振减仓' : '中性',
        isNum(ashSpx) && ashSpx > 0.3 ? '与美股同向，全球风险偏好共振时分散有限' : '与美股相关性弱，走势相对独立', 'ashare_spx = ' + (isNum(ashSpx) ? ashSpx.toFixed(2) : '—')],
      ['美债 / 久期', hedgeScarce ? '精选短中端' : '标配久期',
        hedgeScarce ? '与股票同向时分散价值下降，优先 carry 而非资本利得' : '维持久期作为股票回撤对冲', 'bond_spx = ' + (isNum(bondSpx) ? bondSpx.toFixed(2) : '—')],
      ['中债', cnHedge ? '标配对冲' : '中性',
        cnHedge ? '与 A 股负相关，国内股债跷跷板成立，可对冲权益回撤' : (isNum(cnBndAsh) && cnBndAsh > 0.2 ? '与 A 股同向，避险属性减弱，久期分散价值下降' : '与 A 股弱相关，股债跷跷板不明显，按基本面独立定价'), 'cnbond_ashare = ' + (isNum(cnBndAsh) ? cnBndAsh.toFixed(2) : '—')],
      ['黄金', '战略配置',
        goldHedge ? '与美元负相关，作为去美元化与实际利率对冲保留基础仓位' : '与美元相关性减弱，定位为尾部风险对冲', 'gold_dxy = ' + (isNum(goldDxy) ? goldDxy.toFixed(2) : '—')],
      ['原油 / 能源', '战术灵活',
        '与美元负相关时受计价压制；供给事件驱动为主，仓位随库存方向调整', 'oil_dxy = ' + (isNum(R.oil_dxy) ? R.oil_dxy.toFixed(2) : '—')],
      ['人民币资产', '对冲汇率',
        'USDCNY 与 A 股负相关时，外资敏感板块需对冲汇率敞口', 'cny_ashare = ' + (isNum(R.cny_ashare) ? R.cny_ashare.toFixed(2) : '—')]
    ];
    document.getElementById('corrAlloc').innerHTML = '<div class="tbl-wrap"><table><thead><tr><th>资产</th><th>建议</th><th>依据（未来 3 个月）</th><th>相关性读数</th></tr></thead><tbody>' +
      alloc.map((a) => '<tr><td><b>' + esc(a[0]) + '</b></td><td>' + esc(a[1]) + '</td><td>' + esc(a[2]) + '</td><td class="mut">' + esc(a[3]) + '</td></tr>').join('') +
      '</tbody></table></div><div class="src" style="margin-top:8px">相关系数为近 ' + (corr.n_weeks || 0) + ' 周样本统计，同一资产对在不同宏观状态下可能翻转方向；建议为概率倾向，非确定性预测，不构成投资建议。</div>';
  }

  function renderFX() {
    const c = ctx();
    const fx = (S.data && S.data.fx) || [];
    const cmd = (S.data && S.data.cmd) || [];
    const bt = (S.data && S.data.bt) || {};

    /* ---- 四条主线传导结论（与规则引擎同源） ---- */
    const usdStrong = (c.dxy20 || 0) > 1 && (c.dReal || 0) >= 0;
    const usdWeak = (c.dxy20 || 0) < -1;
    const cnyStab = (c.cnSpread20 || 0) > 0 && (c.cny20 || 0) < 0.3;
    const cnyPress = (c.cnSpread20 || 0) < 0 || (c.cny20 || 0) > 0.5;
    const gold = cmd.find((x) => x.en === 'Gold') || {};
    const wti = cmd.find((x) => x.en === 'WTI Crude') || {};
    const brt = cmd.find((x) => x.en === 'Brent') || {};
    const goldBull = (c.dReal || 0) < 0 || (c.real10 || 9) < 1.5;
    const goldBear = (c.dReal || 0) > 5 && (c.dxy20 || 0) > 0;
    const oilUp = (wti.r60 || 0) > 5;
    const oilDn = (wti.r60 || 0) < -5;
    const bwSpread = isNum(wti.price) && isNum(brt.price) ? brt.price - wti.price : null;
    const fxVerdict = [
      ['美元', 'USD Call', [
        '<b>利率锚</b>：10Y 实际利率 <b>' + nf(c.real10, 2) + '%</b>（20 日 ' + bpS(c.dReal) + '）——实际利率是美元的核心定价锚，' +
        ((c.dReal || 0) > 0 ? '上行吸引套息与债券资金流入美元；' : '回落削弱美元的息差吸引力。'),
        '<b>价格动量</b>：美元指数 <b>' + nf(c.dxy, 2) + '</b>（20 日 ' + pctS(c.dxy20, 1) + ' / 60 日 ' + pctS(c.dxy60, 1) + '）。',
        '<b>避险渠道</b>：VIX ' + nf(c.vix, 1) + '，HY OAS 20 日 ' + bpS(c.dHy) + '——' +
        ((c.dHy || 0) > 15 || (c.vix || 0) > 22 ? '风险偏好收缩时全球美元流动性收紧，美元买盘增强。' : '风险偏好平稳，避险溢价有限。'),
        '<b>传导</b>：' + (usdStrong ? '强美元压制非美货币与以美元计价的大宗商品，新兴市场面临资金流出压力。'
          : usdWeak ? '弱美元减轻非美与大宗的计价压力，利好人民币资产与黄金。' : '美元中性震荡，汇率回归各自利差与基本面定价。')
      ], usdStrong ? '结论：<b>强美元环境</b>——非美货币逢高减仓，大宗与新兴市场 β 受压；美元指数 20 日动量转负再切换。'
        : usdWeak ? '结论：<b>弱美元窗口</b>——非美货币与黄金可超配，关注人民币资产外资回流。'
        : '结论：<b>美元中性</b>——货币对回归套息与利差逻辑，不做单边美元敞口。'],
      ['人民币', 'CNY Call', [
        '<b>利差渠道</b>：中美 10Y 利差 <b>' + bpS(c.cnSpread) + '</b>（20 日 ' + bpS(c.cnSpread20) + '）——利差决定外资持有人民币债券的机会成本，' +
        ((c.cnSpread20 || 0) < 0 ? '倒挂仍在加深，流出压力未解除。' : '倒挂收窄，外资回流窗口打开。'),
        '<b>基本面</b>：M1−M2 ' + nf(c.cnM1M2, 1) + 'pp、社融 3 月脉冲 ' + sign(c.cnSrf3m) + nf(c.cnSrf3m, 2) + ' 万亿——国内信用扩张是汇率的长期锚。' +
        '制造业 PMI ' + nf(c.cnPmi, 1) + (c.cnPmi >= 50 ? '（荣枯线上）' : '（荣枯线下）') + '。',
        '<b>价格</b>：USDCNY <b>' + nf(c.cny, 4) + '</b>（20 日 ' + pctS(c.cny20, 1) + '，正 = 人民币贬值），美元指数 20 日 ' + pctS(c.dxy20, 1) + '。',
        '<b>传导</b>：' + (cnyPress ? '利差倒挂 + 贬值动量 → 外资对人民币风险资产的配置意愿受限，港股弹性受压制。'
          : '利差与价格动量同时改善 → 人民币企稳升值，利好港股与人民币债券外资流入。')
      ], cnyStab ? '结论：<b>贬值压力缓解，人民币企稳</b>——港股（恒生）与中长久期中债可加大配置；USDCNY 跌破前低确认升值趋势。'
        : cnyPress ? '结论：<b>贬值压力仍在</b>——对冲敞口优先，港股仓位受利差约束；等利差 20 日走阔转收窄再解除对冲。'
        : '结论：<b>中性</b>——汇率窄幅区间，跟随美元指数被动波动，不做主动敞口。'],
      ['黄金', 'Gold Call', [
        '<b>机会成本</b>：10Y 实际利率 <b>' + nf(c.real10, 2) + '%</b>（20 日 ' + bpS(c.dReal) + '）——持有黄金不生息，实际利率是最大的持有成本，' +
        ((c.dReal || 0) < 0 ? '实际利率回落，机会成本下降，金价顺风。' : '实际利率上行，压制无息资产估值。'),
        '<b>计价与避险</b>：美元指数 20 日 ' + pctS(c.dxy20, 1) + '，VIX ' + nf(c.vix, 1) + '——弱美元与地缘/避险需求都对金价构成支撑。',
        '<b>价格与比价</b>：金价 ' + nf(c.gold, 0) + ' 美元（60 日 ' + pctS(gold.r60, 1) + '），金油比 ' + nf(c.goldOil, 0) +
        '——' + (isNum(c.goldOil) && c.goldOil > 25 ? '金油比处于高位，避险需求主导、工业需求偏弱。' : '比价中性。'),
        '<b>传导</b>：' + (goldBull ? '实际利率下行 + 弱美元 → 黄金的宏观顺风组合。'
          : goldBear ? '实际利率上行 + 强美元 → 黄金面临双重逆风。' : '宏观驱动中性，金价跟随动量与仓位。')
      ], goldBull ? '结论：<b>宏观顺风，黄金可超配</b>——实际利率反弹 40bp 或美元 20 日转强即降档；央行购金/ETF 流向数据不可得，仓位控制弥补。'
        : goldBear ? '结论：<b>双重逆风，黄金低配</b>——实际利率见顶回落前不做左侧抄底。'
        : '结论：<b>中性持有</b>——作为组合尾部风险对冲保留基础仓位，动量转负再减。'],
      ['原油', 'Oil Call', [
        '<b>需求端</b>：中国制造业 PMI ' + nf(c.cnPmi, 1) + '、美国 WEI ' + nf(c.wei, 2) + '——中美景气度决定原油需求增量，' +
        ((c.cnPmi || 50) >= 50 ? '中国回到扩张区间对油市是边际利好。' : '中国仍在收缩区间，需求端缺乏弹性。'),
        '<b>价格动量</b>：WTI <b>' + nf(c.oil, 2) + '</b> 美元（60 日 ' + pctS(wti.r60, 1) + '），Brent−WTI 价差 ' +
        (bwSpread === null ? '—' : nf(bwSpread, 2)) + ' 美元——价差走阔指向海运供需或地缘扰动。',
        '<b>计价</b>：美元指数 20 日 ' + pctS(c.dxy20, 1) + '——' + ((c.dxy20 || 0) > 0 ? '强美元对以美元计价的油价构成折价。' : '弱美元减轻计价压力。'),
        '<b>传导</b>：' + (oilUp ? '油价趋势向上 → 通胀预期抬头，利空长久期债券，利好能源股与通胀保值。'
          : oilDn ? '油价走弱 → 通胀压力缓解，利于债券久期，能源股承压。' : '油价区间震荡，对通胀路径影响中性。')
      ], oilUp ? '结论：<b>油市趋势向上</b>——能源敞口可超配，同时警惕其对美债久期的压制；OPEC+ 增产与库存数据不可得，用价格动量替代。'
        : oilDn ? '结论：<b>需求主导的弱势</b>——减能源敞口，油价的通缩信号反而利好债券久期。'
        : '结论：<b>区间震荡</b>——供给端（OPEC+/地缘）主导短线波动，不做趋势敞口，逢极端价差做均值回复。']
    ];
    $('#fxVerdict').innerHTML = fxVerdict.map((v) => bondVerdictCard(v[0] + ' · 传导与结论', v[1], v[2], v[3])).join('');

    // state cards
    const cmdMom = cmd.map((x) => x.r60).filter(isNum);
    const avgMom = cmdMom.length ? cmdMom.reduce((a, b) => a + b, 0) / cmdMom.length : null;
    const carries = fx.map((x) => x.carry).filter(isNum);
    const avgCarry = carries.length ? carries.reduce((a, b) => a + b, 0) / carries.length : null;
    const dxy = c.dxy, dxy20 = c.dxy20;

    $('#fxState').innerHTML = [
      '<div class="panel state k1"><div class="lbl">美元周期 DXY</div>' +
      '<div class="val ' + (isNum(dxy20) && dxy20 > 0 ? 'up' : 'down') + '">' + nf(dxy, 2) +
      '<small>' + pctS(dxy20) + ' / 20日</small></div>' +
      '<div class="desc">' + (isNum(dxy20) && dxy20 > 0 ? '美元走强：非美货币与商品承压' : '美元走弱：非美与商品受益') + '</div>' +
      '<div class="gauge"><div class="track" style="background:linear-gradient(90deg,#1f8a5f,#c9b98a,#c8322b)">' +
      '<div class="needle" style="left:' + clamp(50 + (dxy20 || 0) * 8, 3, 97) + '%"></div></div>' +
      '<div class="scale"><span>走弱</span><span>持平</span><span>走强</span></div></div></div>',

      '<div class="panel state k2"><div class="lbl">实际利率 10Y</div>' +
      '<div class="val ' + (isNum(c.dReal) && c.dReal < 0 ? 'up' : 'down') + '">' + nf(c.real10, 2) + '%' +
      '<small>' + bpS(c.dReal) + ' / 20日</small></div>' +
      '<div class="desc">黄金的机会成本；与金价长期负相关</div>' +
      '<div class="gauge"><div class="track" style="background:linear-gradient(90deg,#c8322b,#c9b98a,#1f8a5f)">' +
      '<div class="needle" style="left:' + clamp(50 + (c.dReal || 0) * 10, 3, 97) + '%"></div></div>' +
      '<div class="scale"><span>利空黄金</span><span>中性</span><span>利好黄金</span></div></div></div>',

      '<div class="panel state k3"><div class="lbl">商品动量（60日均值）</div>' +
      '<div class="val ' + cls(avgMom) + '">' + pctS(avgMom, 1) +
      '<small>' + (avgMom > 2 ? '趋势向上' : avgMom < -2 ? '趋势向下' : '震荡') + '</small></div>' +
      '<div class="desc">8 个品种 60 日涨跌的等权平均</div>' +
      '<div class="gauge"><div class="track" style="background:linear-gradient(90deg,#1f8a5f,#c9b98a,#c8322b)">' +
      '<div class="needle" style="left:' + clamp(50 + (avgMom || 0) * 6, 3, 97) + '%"></div></div>' +
      '<div class="scale"><span>空头</span><span>中性</span><span>多头</span></div></div></div>',

      '<div class="panel state k4"><div class="lbl">套息吸引力 Carry</div>' +
      '<div class="val ' + cls(avgCarry) + '">' + pctS(avgCarry, 2) +
      '<small>' + carries.length + ' 个货币对</small></div>' +
      '<div class="desc">本币短端 − 美元短端，正值 = 持有该货币有正套息</div>' +
      '<div class="gauge"><div class="track" style="background:linear-gradient(90deg,#1f8a5f,#c9b98a,#c8322b)">' +
      '<div class="needle" style="left:' + clamp(50 + (avgCarry || 0) * 20, 3, 97) + '%"></div></div>' +
      '<div class="scale"><span>负套息</span><span>0</span><span>正套息</span></div></div></div>'
    ].join('');

    chart($('#dxyChart'), {
      series: [
        { pts: (S.data.dxy && S.data.dxy.pts) || [], color: '#2b5f8a' },
        { pts: ser('DFII10'), color: '#c8322b', axis: 'r' }
      ], h: 200, yDec: 1, yDec2: 2
    });
    $('#dxyMeta').textContent = 'DXY ' + nf(dxy, 2) + ' · 实际利率 ' + nf(c.real10, 2) + '%';

    const norm = (x) => {
      const p = x.pts || [];
      if (p.length < 2) return [];
      const base = p[0][1];
      return p.map((q) => [q[0], Math.round(q[1] / base * 1000) / 10]);
    };
    const g = cmd.find((x) => x.en === 'Gold'), o = cmd.find((x) => x.en === 'WTI Crude'), cu = cmd.find((x) => x.en === 'Copper');
    chart($('#cmdChart'), {
      series: [
        { pts: g ? norm(g) : [], color: '#a9812f' },
        { pts: o ? norm(o) : [], color: '#2b5f8a' },
        { pts: cu ? norm(cu) : [], color: '#c8322b' }
      ], h: 200, yDec: 0
    });
    $('#cmdMeta').textContent = '起点 = 100 · 截至 ' + ((g && g.time) || '');

    $('#fxGrid').innerHTML = fx.map((x) => fxCard(x)).join('') ||
      '<div class="panel pad mut">汇率数据未就绪</div>';
    $('#cmdGrid').innerHTML = cmd.map((x) => fxCard(x)).join('') ||
      '<div class="panel pad mut">商品数据未就绪</div>';

    const t0 = (fx.find((x) => x.live) || {}).time;
    $('#fxTime').textContent = t0 ? '行情时间 ' + fmtQTime(t0) : '';

    // signal table
    const all = fx.concat(cmd);
    const rows = all.filter((x) => bt[x.en]).map((x) => {
      const b = bt[x.en];
      const pos = b.pos || 0;
      const d = dirOf(pos);
      const dirCls = d === '多' ? 'up' : d === '空' ? 'down' : '';
      const per = b.per || {};
      const sig = (k) => {
        const s = per[k];
        if (!s) return '<span class="mut">—</span>';
        return '<span class="mono ' + cls(s.cagr) + '">' + nf(s.sharpe, 2) + '</span>';
      };
      const trig = pos >= 0 ? '跌破 50 日均线 / 12M 动量转负' : '站上 50 日均线 / 12M 动量转正';
      return '<tr><td><b>' + esc(x.en) + '</b><span class="sub2">' + esc(x.name) + '</span></td>' +
        '<td><span class="tag ' + dirCls + '">' + d + '</span></td>' +
        '<td class="num">' + nf(pos, 2) + '</td>' +
        '<td class="num">' + sig('tsmom') + '</td>' +
        '<td class="num">' + sig('ma') + '</td>' +
        '<td class="num">' + sig('carry') + '</td>' +
        '<td class="num">' + sig('value') + '</td>' +
        '<td class="num ' + cls(b.combo.cagr) + '">' + nf(b.combo.sharpe, 2) + '</td>' +
        '<td class="num">' + nf(b.combo.hit, 0) + '%</td>' +
        '<td class="mut" style="font-size:11.5px">' + trig + '</td></tr>';
    }).join('');
    $('#fxSignalTable').innerHTML = '<thead><tr><th>品种</th><th>方向</th><th class="num">仓位</th>' +
      '<th class="num">趋势夏普</th><th class="num">均线夏普</th><th class="num">套息夏普</th><th class="num">估值夏普</th>' +
      '<th class="num">组合夏普</th><th class="num">胜率</th><th>翻转条件</th></tr></thead><tbody>' + rows + '</tbody>';

    // backtest summary
    const pf = (S.data && S.data.pf) || {};
    const cards2 = [];
    Object.keys(pf).forEach((k) => {
      const p = pf[k], s = p.stats;
      const good = s.sharpe > 0.3;
      cards2.push('<div class="panel pad">' +
        '<div class="eyebrow">' + esc(p.name) + '</div>' +
        '<div class="bt-big ' + cls(s.cagr) + '">' + nf(s.sharpe, 2) + '<small>Sharpe</small></div>' +
        '<div class="bt-grid">' +
        '<div><span>年化</span><b class="' + cls(s.cagr) + '">' + pctS(s.cagr, 2) + '</b></div>' +
        '<div><span>波动</span><b>' + nf(s.vol, 1) + '%</b></div>' +
        '<div><span>最大回撤</span><b class="down">' + nf(s.maxdd, 1) + '%</b></div>' +
        '<div><span>月胜率</span><b>' + nf(s.hit, 0) + '%</b></div>' +
        '</div>' +
        '<div class="src" style="margin-top:8px">' + esc(p.start) + ' → ' + esc(p.end) + ' · ' + p.n + ' 个市场 · ' +
        (good ? '样本内有效' : '样本内偏弱，仅作风控参考') + '</div>' +
        '</div>');
    });
    $('#btSummary').innerHTML = cards2.join('') || '<div class="panel pad mut">回测未就绪</div>';

    // picker
    const sel = $('#btPick');
    if (sel && !sel.dataset.done) {
      const opts = all.filter((x) => bt[x.en]).map((x) => '<option value="' + esc(x.en) + '">' + esc(x.en + ' · ' + x.name) + '</option>');
      sel.innerHTML = opts.join('');
      sel.dataset.done = '1';
      sel.addEventListener('change', () => renderBtDetail());
    }
    renderBtDetail();

    // method note
    $('#btNote').innerHTML =
      '<div class="grid g2" style="gap:18px">' +
      '<div><b>信号定义</b><ul class="plain">' +
      '<li><b>TSMOM</b>：过去 12 个月（跳过最近 1 个月）收益的符号，做多赢家、做空输家。</li>' +
      '<li><b>均线</b>：50 日均线在 200 日均线之上做多，反之做空。</li>' +
      '<li><b>通道突破</b>：55 日新高做多、新低做空（Turtle 规则）。</li>' +
      '<li><b>估值</b>：价格相对 3 年均值的 z-score，负偏离做多（均值回复）。</li>' +
      '<li><b>套息</b>：本币 3M 利率 − 美元 3M 利率，做多高息货币（仅汇率）。</li>' +
      '</ul></div>' +
      '<div><b>回测假设</b><ul class="plain">' +
      '<li>日频收盘，信号在 t 日收盘确定、t+1 日执行，<b>无未来函数</b>。</li>' +
      '<li>按 60 日已实现波动率定仓，年化目标 10%，杠杆上限 2 倍。</li>' +
      '<li>换手成本：外汇 2bp、商品 5–8bp（单边），按仓位变化计提。</li>' +
      '<li>样本：外汇 15 年（ECB 日频，T-1），商品 10 年（外盘主力连续）。</li>' +
      '<li><b>样本内结论</b>：2016 年后外汇与商品的趋势 / 套息策略普遍走弱，单一品种的夏普多在 0 附近；' +
      '唯一稳定为正的是<b>外汇套息</b>（夏普 0.2 左右）与少数品种的均线策略（黄金、澳元）。' +
      '因此本页把这些信号当作<b>仓位与风控的参照</b>，而不是收益承诺。</li>' +
      '</ul></div></div>';
  }

  function renderBtDetail() {
    const sel = $('#btPick');
    if (!sel) return;
    const key = sel.value;
    const bt = (S.data && S.data.bt) || {};
    const b = bt[key];
    if (!b) return;
    chart($('#btEqChart'), {
      series: [
        { pts: b.eq || [], color: '#c8322b' },
        { pts: b.bheq || [], color: '#9aa4ae', dash: true }
      ], h: 210, yDec: 2
    });
    const s = b.combo;
    $('#btEqMeta').innerHTML = esc(key) + ' · 组合夏普 <b>' + nf(s.sharpe, 2) + '</b> · 年化 ' + pctS(s.cagr, 2) +
      ' · 最大回撤 ' + nf(s.maxdd, 1) + '% · 样本 ' + esc(b.start) + ' → ' + esc(b.end) +
      ' · 成本 ' + nf(b.cost, 0) + 'bp';

    const names = { tsmom: '12M 动量', ma: '50/200 均线', donchian: '55 日突破', value: '3Y 估值', carry: '套息' };
    const rows = Object.keys(names).filter((k) => b.per[k]).map((k) => {
      const x = b.per[k];
      return '<tr><td><b>' + names[k] + '</b></td>' +
        '<td class="num ' + cls(x.cagr) + '">' + pctS(x.cagr, 2) + '</td>' +
        '<td class="num">' + nf(x.sharpe, 2) + '</td>' +
        '<td class="num down">' + nf(x.maxdd, 1) + '%</td>' +
        '<td class="num">' + nf(x.hit, 0) + '%</td>' +
        '<td class="num">' + nf(x.turnover, 1) + '</td></tr>';
    }).join('');
    const bh = b.bh;
    $('#btDetail').innerHTML = '<thead><tr><th>策略</th><th class="num">年化</th><th class="num">Sharpe</th>' +
      '<th class="num">最大回撤</th><th class="num">月胜率</th><th class="num">年换手</th></tr></thead><tbody>' + rows +
      (bh ? '<tr><td><b>买入持有</b></td><td class="num ' + cls(bh.cagr) + '">' + pctS(bh.cagr, 2) + '</td>' +
        '<td class="num">' + nf(bh.sharpe, 2) + '</td><td class="num down">' + nf(bh.maxdd, 1) + '%</td>' +
        '<td class="num">' + nf(bh.hit, 0) + '%</td><td class="num">—</td></tr>' : '') + '</tbody>';
  }

  /* ---------- 传导 ---------- */
  function renderTransmission() {
    const c = ctx();
    const sigs = rules(c);
    const Q = quadrant(c);
    const quad = Q.name;

    $('#regimeBox').innerHTML =
      '<div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap;margin-bottom:10px">' +
      '<div><div class="eyebrow">美国象限</div><div style="font-size:22px;font-weight:700;letter-spacing:-.5px">' + quad + '</div></div>' +
      '<div style="flex:1;min-width:150px"><div class="eyebrow">增长</div>' +
      '<div style="font-size:13px;font-weight:600">' + (Q.gTxt === '↑' ? '上行' : Q.gTxt === '↓' ? '下行' : '持平') +
      ' <span class="mut" style="font-weight:400">（CFNAI ' + nf(c.cfnai, 2) + ' / WEI ' + nf(c.wei, 2) + '%）</span></div></div>' +
      '<div style="flex:1;min-width:150px"><div class="eyebrow">通胀</div>' +
      '<div style="font-size:13px;font-weight:600">' + (Q.iTxt === '↑' ? '上行' : Q.iTxt === '↓' ? '下行' : '持平') +
      ' <span class="mut" style="font-weight:400">（核心 PCE ' + nf(c.corePce, 2) + '%）</span></div></div>' +
      '</div>' +
      '<div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap;margin:10px 0">' +
      '<div><div class="eyebrow">中国象限</div><div style="font-size:18px;font-weight:700">' +
      (cnGrowthDir(c) > 0.2 ? (cnInflDir(c) > 0.2 ? '过热' : '复苏') : (cnInflDir(c) > 0.2 ? '滞胀' : '衰退')) + '</div></div>' +
      '<div style="flex:1;min-width:150px"><div class="eyebrow">信用脉冲</div>' +
      '<div style="font-size:13px;font-weight:600">' + (c.cnSrf3m > 0 ? '扩张' : '收缩') +
      ' <span class="mut" style="font-weight:400">（社融 3M ' + sign(c.cnSrf3m) + nf(c.cnSrf3m, 2) + ' 万亿）</span></div></div>' +
      '<div style="flex:1;min-width:150px"><div class="eyebrow">中美利差</div>' +
      '<div style="font-size:13px;font-weight:600">' + bpS(c.cnSpread) +
      ' <span class="mut" style="font-weight:400">（20日 ' + bpS(c.cnSpread20) + '）</span></div></div>' +
      '</div><div class="note">' + quadAssetText(quad) + '</div>';

    const table = {
      '复苏': [['股票', '★★★★★', '盈利上行 + 贴现率稳定'], ['债券', '★★★', '短端友好，长端有上行风险'], ['商品', '★★★', '需求拉动'], ['黄金', '★★', '避险需求下降'], ['美元', '★★★', '取决于相对增长']],
      '过热': [['商品', '★★★★★', '供给紧 + 需求旺'], ['股票', '★★★', '价值与资源占优'], ['债券', '★', '通胀侵蚀，久期最差'], ['黄金', '★★★', '通胀对冲'], ['美元', '★★★', '加息预期支撑']],
      '滞胀': [['商品', '★★★★', '能源与农产品'], ['现金', '★★★★', '等待更好的赔率'], ['债券', '★★', '名义利率高位震荡'], ['股票', '★', '盈利与估值双杀'], ['黄金', '★★★★', '实际利率见顶时最强']],
      '衰退': [['债券', '★★★★★', '久期是最确定的交易'], ['现金', '★★★', '但会被降息稀释'], ['股票', '★★', '防御 > 周期'], ['黄金', '★★★★', '实际利率下行'], ['商品', '★', '需求塌陷']],
      '过渡期': [['现金', '★★★', '信号分化时先保留弹药'], ['债券', '★★★', '看流动性与信用方向'], ['股票', '★★★', '结构 > 仓位'], ['黄金', '★★★', '实际利率是锚'], ['商品', '★★★', '看铜金比定方向']]
    }[quad] || [];
    $('#quadAsset').innerHTML = '<div class="tbl-wrap"><table><thead><tr><th>资产</th><th>偏好</th><th>理由</th></tr></thead><tbody>' +
      table.map((r) => '<tr><td><b>' + r[0] + '</b></td><td class="mut">' + r[1] + '</td><td class="mut" style="font-size:12px">' + r[2] + '</td></tr>').join('') +
      '</tbody></table></div>';

    $('#allSignals').innerHTML = sigs.slice(0, 10).map((s, i) => sigCard(s, i)).join('');

    $('#tradeTable').innerHTML = '<thead><tr><th>#</th><th>标的</th><th>方向</th><th>核心逻辑</th>' +
      '<th>触发</th><th>失效</th><th>窗口</th><th class="num">强度</th></tr></thead><tbody>' +
      sigs.slice(0, 8).map((s, i) => '<tr><td class="mut">' + (i + 1) + '</td><td><b>' + esc(s.trade.asset) + '</b></td>' +
        '<td><span class="tag ' + (s.trade.dir.indexOf('空') >= 0 || s.trade.dir.indexOf('减') >= 0 || s.trade.dir.indexOf('降') >= 0 ? 'down' : 'up') + '">' + esc(s.trade.dir) + '</span></td>' +
        '<td class="mut" style="font-size:12px">' + esc(s.trade.logic) + '</td>' +
        '<td class="mut" style="font-size:12px">' + esc(s.trade.trigger) + '</td>' +
        '<td class="mut" style="font-size:12px">' + esc(s.trade.stop) + '</td>' +
        '<td class="mut" style="font-size:12px">' + esc(s.trade.horizon) + '</td>' +
        '<td class="num">' + s.conf + '</td></tr>').join('') + '</tbody>';

    const watch = [];
    if (isNum(c.cnSpread)) watch.push('中美 10Y 利差 <b>' + bpS(c.cnSpread) + '</b>：回到 −200bp 以内是港股估值修复的必要条件。');
    if (isNum(c.cnSrf3m)) watch.push('社融 12M 滚动 <b>' + nf(c.cnSrf, 2) + ' 万亿</b>：连续 2 月回升确认信用扩张。');
    if (isNum(c.cnPmi)) watch.push('制造业 PMI <b>' + nf(c.cnPmi, 1) + '</b>：站上 50.5 才算真扩张。');
    if (isNum(c.ust10)) watch.push('10Y 美债 <b>' + nf(c.ust10, 2) + '%</b>：上破 ' + nf(c.ust10 + 0.15, 2) + '% 触发成长股杀估值。');
    if (isNum(c.hy)) watch.push('高收益 OAS <b>' + nf(c.hy * 100, 0) + 'bp</b>：突破 400bp 视为信用事件预警。');
    if (isNum(c.cny)) watch.push('USDCNY <b>' + nf(c.cny, 4) + '</b>：上破 ' + nf(c.cny + 0.05, 3) + ' 会压制港股与外资重仓股。');
    if (isNum(c.vix)) watch.push('VIX <b>' + nf(c.vix, 2) + '</b>：突破 25 需要降低杠杆与相关性暴露。');
    $('#watchList').innerHTML = '<ul style="margin:0;padding-left:16px;font-size:12.5px;line-height:1.9;color:var(--ink2)">' +
      watch.map((w) => '<li>' + w + '</li>').join('') + '</ul>';

    $('#riskList').innerHTML =
      '<div class="warn" style="margin-bottom:10px">这是一套<b>基于当前读数的规则推演</b>，不是预测。规则会随数据变化而翻转，' +
      '请把它当作「如果…那么…」的检查清单，而不是买入理由。</div>' +
      '<ul style="margin:0;padding-left:16px;font-size:12.5px;line-height:1.9;color:var(--ink2)">' +
      '<li><b>数据滞后</b>：中国月度数据滞后 2–4 周，美国 CPI / PCE 滞后约一个月，行情却实时——两者错位时以行情为准。</li>' +
      '<li><b>口径差异</b>：中国 PMI 为国家统计局口径（官方），与财新 PMI 有系统性差异；社融为增量口径，春节月份波动大，故用 12M 滚动。</li>' +
      '<li><b>单因子失效</b>：任何一条链都可能被政策（降准、地产放松、关税）、地缘或流动性事件打断。</li>' +
      '<li><b>回测偏差</b>：汇率与大宗策略为样本内结果，2016 年后趋势 / 套息普遍走弱；不要把历史夏普当作未来收益。</li>' +
      '<li><b>相关性陷阱</b>：高波动期资产同涨同跌，分散化会失效，仓位比选股更重要。</li>' +
      '</ul>';
  }

  /* ---------------- boot ---------------- */
  function renderAll() {
    try { renderOverview(); } catch (e) { console.error('overview', e); }
    try { renderAlloc(); } catch (e) { console.error('alloc', e); }
    try { renderCycle(); } catch (e) { console.error('cycle', e); }
    try { renderChina(); } catch (e) { console.error('china', e); }
    try { renderGrowth(); } catch (e) { console.error('growth', e); }
    try { renderInflation(); } catch (e) { console.error('inflation', e); }
    try { renderLiquidity(); } catch (e) { console.error('liquidity', e); }
    try { renderFX(); } catch (e) { console.error('fx', e); }
    try { renderOil(); } catch (e) { console.error('oil', e); }
    try { renderCorr(); } catch (e) { console.error('corr', e); }
    try { renderTransmission(); } catch (e) { console.error('tx', e); }
    try { renderCalendar(); } catch (e) { console.error('cal', e); }
    try { renderBond(); } catch (e) { console.error('bond', e); }
    try { renderStock(); } catch (e) { console.error('stock', e); }
    try { envSummaries(); } catch (e) { console.error('env', e); }
    try { renderData(); } catch (e) { console.error('data', e); }

    const d = S.data;
    let ageH = null;
    if (d && d.updated_utc) ageH = (Date.now() - Date.parse(d.updated_utc)) / 3600000;
    const stale = isNum(ageH) && ageH > 6;
    const _raw = d ? String(d.updated_cn || '') : '—';
    $('#stamp').textContent = _raw.slice(0, 16) || '—';
    if (stale) $('#stamp').title = '快照 ' + ageH.toFixed(0) + ' 小时前生成';
    if ($('#stamp2')) $('#stamp2').textContent = S.liveAt
      ? '实时行情 ' + S.liveAt.toLocaleTimeString('zh-CN', { hour12: false })
      : '宏观快照 ' + (d && d.counts ? d.counts.series : 0) + ' 序列';
    $('#footSrc').innerHTML = (d && d.sources ? d.sources.join(' · ') : '') + '<br>' + (d ? d.disclaimer : '');
  }

  /* ---------- 债券 ---------- */
  function BSer(m, id) { return (((S.data.bond || {})[m]) || {})[id] || null; }
  function BPts(m, id, n) { const o = BSer(m, id); const p = (o && o.pts) || []; return n ? p.slice(-n) : p; }
  function blast(m, id) { const o = BSer(m, id); return o ? o.last : null; }
  function bdate(m, id) { const o = BSer(m, id); return o ? o.date : ''; }
  function bDec(m, id) { const o = BSer(m, id); return o && o.dec ? o.dec : 2; }

  function bCard(m, id, opts) {
    const o = BSer(m, id);
    if (!o) return '';
    const opts2 = opts || {};
    const dec = opts2.dec === undefined ? bDec(m, id) : opts2.dec;
    const col = opts2.col || '#2b5f8a';
    return kpiCard({
      name: opts2.name || o.label, en: opts2.en || o.en || '',
      val: nf(o.last, dec), unit: opts2.unit === undefined ? (o.unit || '') : opts2.unit,
      sub: opts2.sub || '<span class="mut" style="font-weight:500">' + esc(o.date || '') + '</span>',
      spark: spark(o.pts, col, 58, 22), foot: opts2.foot || ''
    });
  }

  function bondVerdictCard(title, en, lines, foot) {
    return '<div class="panel pad"><div style="display:flex;align-items:baseline;gap:10px">' +
      '<h3 style="margin:0">' + title + '</h3><span class="tag line">' + en + '</span></div>' +
      '<ul style="margin:10px 0 0;padding-left:16px;font-size:12.5px;line-height:1.85;color:var(--ink2)">' +
      lines.map((x) => '<li>' + x + '</li>').join('') + '</ul>' +
      '<div class="note" style="margin-top:10px">' + foot + '</div></div>';
  }

  /* 债券结论 + 建议（债券页与数据页共用，阈值与传导规则引擎统一） */
  function bondViews(c) {
    /* ---- 中国结论 ---- */
    const cnLong = (c.cnM1M2 || 0) < 0 && (c.cnPpi || 0) < 1.5;
    const cn10down = (c.cn10Chg20 || 0) < 0;
    const dr7 = blast('cn', 'CN_DR007');
    const cnVerdictLines = [
      '<b>基本面</b>：M1−M2 <b>' + nf(c.cnM1M2, 1) + 'pp</b>、PPI <b>' + nf(c.cnPpi, 1) + '%</b>——' +
      ((c.cnM1M2 || 0) < 0 ? '资金活化不足、工业品价格偏弱，对久期是顺风；' : '资金活化回升，宽信用在验证，久期面临逆风；') +
      '社融 12M 滚动 ' + nf(c.cnSrf, 2) + ' 万亿（3 月脉冲 ' + sign(c.cnSrf3m) + nf(c.cnSrf3m, 2) + '）。',
      '<b>资金面</b>：DR007 ' + nf(dr7, 2) + '%（DR001 ' + nf(blast('cn', 'CN_DR001'), 2) + '%），' +
      (dr7 && c.lpr1 && dr7 < c.lpr1 ? '资金利率低于政策锚，银行间流动性充裕，carry 支撑短端；' : '资金利率贴住政策锚，宽松有边界；') +
      '中债 10Y <b>' + nf(c.cn10, 2) + '%</b>（20 日 ' + bpS(c.cn10Chg20) + '）。',
      '<b>外部</b>：中美 10Y 利差 <b>' + bpS(c.cnSpread) + '</b>（20 日 ' + bpS(c.cnSpread20) + '），USDCNY ' + nf(c.cny, 4) +
      '——' + ((c.cnSpread || 0) < -250 ? '利差深度倒挂是外资买债的核心约束，收窄节奏决定外资增量。' : '利差约束缓解，外资回流窗口打开。'),
      '<b>股债跷跷板</b>：' + (c.mSs && c.mSs > 0 ? '股指近 20 日走强，部分资金由债转股，久期策略注意节奏。' : '股指近 20 日偏弱，债市资金面无分流压力。')
    ];
    const cnFoot = cnLong
      ? '结论：<b>顺风为主，久期策略占优</b>——拉长组合久期、优先利率债；信用下沉保持克制（PPI 偏弱时中低等级利差补偿不足）。'
      : '结论：<b>顺风减弱，转为中性防守</b>——保持中短久期 + 票息策略，等待 M1−M2 回落或 PPI 再转负再加回久期。';

    /* ---- 美国结论 ---- */
    const tp10 = blast('us', 'US_TP10');
    const tpMean = (function () { const p = BPts('us', 'US_TP10'); return p.length > 200 ? p.reduce((x, q) => x + q[1], 0) / p.length : null; })();
    const gap = blast('us', 'US_POL_GAP');
    const gauge20 = (function () { const p = BPts('us', 'US_LIQ_GAUGE', 22); return p.length > 21 ? p[p.length - 1][1] - p[0][1] : null; })();
    const usLong = (c.corePce || 3) < 2.7 && (gap === null || gap < 0);
    const usVerdictLines = [
      '<b>通胀与政策</b>：核心 PCE <b>' + nf(c.corePce, 2) + '%</b>，市场隐含 1Y 短端相对 EFFR <b>' + nf(gap, 2) + 'pp</b>——' +
      (gap === null ? '定价缺口暂缺' : gap < -0.15 ? '市场定价明显宽松，久期有资本利得期权；' : gap > 0.15 ? '市场定价紧缩，久期风险大于收益；' : '市场定价与政策基本一致，久期看数据增量。'),
      '<b>期限溢价</b>：ACM 10Y <b>' + nf(tp10, 2) + '%</b>' + (tpMean === null ? '' : '（3 年均值 ' + nf(tpMean, 2) + '%）') + '——' +
      (tpMean === null ? '' : tp10 > tpMean + 0.15 ? '溢价高于自身均值，长端补偿在抬升，配置盘买点特征；' : tp10 < tpMean - 0.15 ? '溢价低于自身均值，长端定价拥挤，回调风险大。' : '溢价贴住均值，长端由数据增量主导。'),
      '<b>流动性</b>：水位计 ' + nf(blast('us', 'US_LIQ_GAUGE'), 2) + ' 万亿（20 日 ' + (gauge20 > 0 ? '+' : '') + nf(gauge20, 2) + '），SOFR−IORB ' + bpS(c.sofrIorb) +
      '——' + ((gauge20 || 0) > 0 ? '准备金水位回升，回购与国债市场压力不大。' : '水位在消耗，警惕向长端的流动性传导。'),
      '<b>信用</b>：HY OAS ' + nf(c.hy * 100, 0) + 'bp（20 日 ' + bpS(c.dHy) + '）——' +
      ((c.dHy || 0) > 0 ? '利差走阔，信用债先于国债定价风险，投资级优先。' : '信用环境友好，信用利差仍有压缩空间。')
    ];
    const usFoot = usLong
      ? '结论：<b>久期顺风，可超配中长端</b>——优先 5-10Y 段；熊陡风险用短端承接，信用债以 IG 为主。'
      : '结论：<b>久期逆风，防守为先</b>——缩至短端 / 浮动利率，等核心 PCE 回到 2.5% 以下或定价缺口转负再拉久期。';

    /* ---- 投资建议 ---- */
    const advice = [];
    const A = (region, title, dir, txt, trig) => advice.push({ region, title, dir, txt, trig });
    // 中国
    A('中国', '利率久期', cnLong ? '超配' : cn10down ? '标配' : '低配',
      'M1−M2 ' + nf(c.cnM1M2, 1) + 'pp / PPI ' + nf(c.cnPpi, 1) + '% / 10Y 20 日 ' + bpS(c.cn10Chg20),
      'M1−M2 转正且 PPI 站上 1.5% → 缩久期；DR007 持续高于 LPR − 60bp → 防守');
    A('中国', '信用债', (c.cnSrf3m || 0) > 0 ? '标配' : '低配',
      '社融 3 月脉冲 ' + sign(c.cnSrf3m) + nf(c.cnSrf3m, 2) + ' 万亿，信用扩张' + ((c.cnSrf3m || 0) > 0 ? '中，中高等级利差可小幅压缩' : '停滞，利差补偿不足'),
      'PPI 回正 → 可下沉至 AA+；社融连续 2 月走弱 → 回到利率债');
    A('中国', '曲线策略', (c.cnCurve || 0) > 40 ? '做平' : '做陡',
      '10Y−2Y ' + bpS(c.cnCurve) + '，' + ((c.cnCurve || 0) > 40 ? '曲线偏陡，长端相对价值更好' : '曲线偏平，短端更安全'),
      'DR007 显著下行 → 做陡赔率上升；PPI 深度通缩 → 做平');
    // 美国
    A('美国', '利率久期', usLong ? '超配' : '低配',
      '核心 PCE ' + nf(c.corePce, 2) + '% / 隐含缺口 ' + nf(gap, 2) + 'pp / TP10 ' + nf(tp10, 2) + '% vs 均值 ' + nf(tpMean, 2),
      '核心 PCE < 2.5% 且缺口 < −0.3pp → 加久期；TP10 > 0.8% → 长端配置盘买点');
    A('美国', '信用债', (c.dHy || 0) > 0 ? '低配' : '超配',
      'HY ' + nf(c.hy * 100, 0) + 'bp / IG ' + nf(c.ig * 100, 0) + 'bp，20 日 ' + bpS(c.dHy),
      'HY OAS 破 400bp → 全部转 IG；收窄至历史 15% 分位以下 → 兑现');
    A('美国', '曲线策略', (c.curve || 0) > 0 ? '做陡持有' : '做平',
      '10Y−2Y ' + bpS(c.curve) + '，' + ((c.curve || 0) > 0 ? '正斜率，熊陡风险仍在' : '倒挂，牛陡概率上升'),
      '降息落地 → 转牛陡（2Y 领涨）；拍卖尾部连续走高 → 减长久期');
    return { cnLines: cnVerdictLines, cnFoot, usLines: usVerdictLines, usFoot, advice,
      cnLong, usLong, dr7, tp10, tpMean, gap, gauge20, cn10down };
  }

  function renderBond() {
    if (!S.data || !S.data.bond) return;
    const c = ctx();
    const bd = S.data.bond;
    const BV = bondViews(c);
    const { cnLines: cnVerdictLines, cnFoot, usLines: usVerdictLines, usFoot, dr7, tp10, tpMean, gap, gauge20 } = BV;

    $('#bondVerdict').innerHTML =
      bondVerdictCard('中国 · 债券结论', 'CN Duration Call', cnVerdictLines, cnFoot) + ' ' +
      bondVerdictCard('美国 · 债券结论', 'US Duration Call', usVerdictLines, usFoot);
    $('#bondSignals').innerHTML = BV.advice.map((a) =>
      '<div class="panel pad"><div style="display:flex;align-items:center;gap:8px">' +
      (a.region === '中国' ? '<span class="tag up">中国</span>' : '<span class="tag">美国</span>') +
      '<b style="font-size:13px">' + esc(a.title) + '</b>' +
      '<span class="tag ' + (a.dir === '超配' ? 'up' : a.dir === '低配' ? 'down' : '') + '" style="margin-left:auto">' + esc(a.dir) + '</span></div>' +
      '<div class="mut" style="margin-top:8px;font-size:12px;line-height:1.7">' + esc(a.txt) + '</div>' +
      '<div class="src" style="margin-top:8px"><b>触发：</b>' + esc(a.trig) + '</div></div>').join('');

    /* ---- 中国卡 ---- */
    $('#cnBondCards').innerHTML = [
      bCard('cn', 'CN_CGB10', { name: '中债 10Y', en: 'CGB 10Y', col: '#c8322b', foot: '20 日 ' + bpS(c.cn10Chg20) }),
      bCard('cn', 'CN_CGB2', { name: '中债 2Y', en: 'CGB 2Y', col: '#2b5f8a', foot: '曲线 10-2 ' + bpS(c.cnCurve) }),
      bCard('cn', 'CN_CGB30', { name: '中债 30Y', en: 'CGB 30Y', col: '#7a5fb8', foot: '超长端' }),
      bCard('cn', 'CN_US_10Y_BP', { name: '中美 10Y 利差', en: 'CN−US 10Y', dec: 0, col: '#c8322b', foot: '外资回流约束' })
    ].join('');
    $('#cnBondCards2').innerHTML = [
      bCard('cn', 'CN_DR007', { name: 'DR007', en: 'DR007', col: '#c8322b', foot: '资金面核心' }),
      bCard('cn', 'CN_SRF_12M', { name: '社融 12M 滚动', en: 'TSF 12M Rolling', dec: 2, unit: '万亿', col: '#2b5f8a', foot: '3 月脉冲 ' + sign(c.cnSrf3m) + nf(c.cnSrf3m, 2) }),
      bCard('cn', 'CN_HOUSE', { name: '国房景气指数', en: 'RE Climate', dec: 1, col: '#a9812f', foot: '地产链需求' }),
      bCard('cn', 'CN_PPI_YOY', { name: 'PPI 同比', en: 'PPI YoY', dec: 1, col: '#c8322b', foot: '通缩压力 = 久期顺风' })
    ].join('');

    /* ---- 中国图 ---- */
    chart($('#cnYcChart'), {
      series: [
        { pts: BPts('cn', 'CN_CGB2'), color: '#c8322b' },
        { pts: BPts('cn', 'CN_CGB5'), color: '#2b5f8a' },
        { pts: BPts('cn', 'CN_CGB10'), color: '#a9812f' },
        { pts: BPts('cn', 'CN_CGB30'), color: '#7a5fb8' }
      ], h: 180, yDec: 2
    });
    $('#cnYcMeta').textContent = '10Y ' + nf(c.cn10, 2) + '% · 30Y ' + nf(c.cn30, 2) + '%';
    (function () {
      const sp = BPts('cn', 'CN_US_10Y_BP');
      const t0 = sp.length ? sp[0][0] : '';
      chart($('#cnSpreadFxChart'), {
        series: [
          { pts: sp, color: '#c8322b' },
          { pts: fxPts('USDCNY').filter((p) => !t0 || p[0] >= t0), color: '#2b5f8a', axis: 'r' }
        ], h: 180, yDec: 0, yDec2: 3
      });
      $('#cnSpreadMeta').textContent = sp.length ? sp[0][0] + ' ~ ' + sp[sp.length - 1][0] : '—';
    })();
    chart($('#cnDrChart'), {
      series: [
        { pts: BPts('cn', 'CN_DR007').slice(-250), color: '#c8322b' },
        { pts: BPts('cn', 'CN_DR001').slice(-250), color: '#2b5f8a' }
      ], h: 180, yDec: 2
    });
    $('#cnDrMeta').textContent = 'DR007 ' + nf(dr7, 2) + '% · LPR ' + nf(c.lpr1, 2) + '%';
    (function () {
      const cgb = BPts('cn', 'CN_CGB10').slice(-160);
      const eq = (S.data.hist || {}).sh000300 || [];
      const t0 = cgb.length ? Date.parse(cgb[0][0]) : 0;
      chart($('#cnSbChart'), {
        series: [
          { pts: eq.filter((p) => Date.parse(p[0]) >= t0), color: '#2b5f8a' },
          { pts: cgb, color: '#c8322b', axis: 'r' }
        ], h: 180, yDec: 0, yDec2: 2
      });
      $('#cnSbMeta').textContent = cgb.length ? '近 ' + Math.round(cgb.length / 21) + ' 个月' : '';
    })();

    /* ---- 美国卡 ---- */
    $('#usBondCards').innerHTML = [
      bCard('us', 'US_PAY3M', { name: '非农 3M 均值', en: 'Payrolls 3M Avg', dec: 0, unit: 'k', col: '#2b5f8a', foot: 'JOLTS 离职率 ' + nf(blast('us', 'US_QUR'), 1) + '%' }),
      bCard('us', 'US_WAGE_YOY', { name: '时薪同比', en: 'Hourly Earnings YoY', dec: 1, col: '#c8322b', foot: '工资-通胀螺旋' }),
      bCard('us', 'DFII10', { name: '10Y 实际利率', en: 'Real 10Y', col: '#2b5f8a', foot: '20 日 ' + bpS(c.dReal) }),
      bCard('us', 'T10YIE', { name: '10Y 盈亏平衡', en: 'Breakeven 10Y', col: '#a9812f', foot: '5Y5Y ' + nf(c.fwd, 2) + '%' })
    ].join('');
    $('#usBondCards2').innerHTML = [
      bCard('us', 'US_TP10', { name: 'ACM 期限溢价 10Y', en: 'ACM Term Premium (TP10)', col: '#c8322b', foot: '长端财政/通胀补偿' }),
      bCard('us', 'US_POL_GAP', { name: '定价缺口', en: 'Implied 1Y − EFFR', unit: 'pp', col: '#2b5f8a', foot: '负 = 定价降息' }),
      bCard('us', 'US_LIQ_GAUGE', { name: '流动性缓冲', en: 'Reserves + RRP', dec: 2, unit: '万亿', col: '#a9812f', foot: '3万亿以下稀缺警戒' }),
      bCard('us', 'US_MOVE', { name: '美债波动率 MOVE', en: 'ICE BofA MOVE', dec: 1, unit: '', col: '#c8322b', foot: 'HY OAS ' + nf(c.hy * 100, 0) + 'bp' })
    ].join('');

    /* ---- 美国图 ---- */
    chart($('#usNomChart'), {
      series: [
        { pts: sPts('DGS10'), color: '#c8322b' },
        { pts: BPts('us', 'DFII10'), color: '#2b5f8a' },
        { pts: sPts('DFII5'), color: '#7a5fb8' },
        { pts: sPts('DFII30'), color: '#2e8b78' },
        { pts: sPts('T10YIE'), color: '#a9812f', dash: true }
      ], h: 180, yDec: 2
    });
    $('#usNomMeta').textContent = '10Y ' + nf(c.ust10, 2) + '% · 实际 5Y/10Y/30Y ' +
      nf(c.real5, 2) + '/' + nf(c.real10, 2) + '/' + nf(c.real30, 2) + '%';
    chart($('#usTpChart'), {
      series: [
        { pts: BPts('us', 'US_TP10'), color: '#c8322b' },
        { pts: BPts('us', 'US_TP5'), color: '#2b5f8a' },
        { pts: BPts('us', 'US_TP2'), color: '#a9812f' }
      ], h: 180, yDec: 2, zero: true
    });
    $('#usTpMeta').textContent = '10Y ' + nf(tp10, 2) + '% · 2Y ' + nf(blast('us', 'US_TP2'), 2) + '%';
    chart($('#usGaugeChart'), {
      series: [{ pts: BPts('us', 'US_LIQ_GAUGE'), color: '#2b5f8a', area: true, name: '准备金+RRP(万亿)' }],
      h: 180, yDec: 2, hline: 3.0, hlabel: '3万亿稀缺线'
    });
    chart($('#usGapChart'), {
      series: [
        { pts: BPts('us', 'US_IMPLIED_1Y'), color: '#c8322b', name: '隐含1Y短端' },
        { pts: BPts('us', 'DFF'), color: '#2b5f8a', name: 'EFFR' },
        { pts: BPts('us', 'US_POL_GAP'), color: '#a9812f', axis: 'r', dash: true, name: '缺口(pp)' }
      ], h: 180, yDec: 2, yDec2: 2, zero: false
    });
    // MOVE 债市波动率
    const mvPts = BPts('us', 'US_MOVE');
    chart($('#usMoveChart'), {
      series: [{ pts: mvPts, color: '#c8322b', area: true, name: 'MOVE指数' }],
      h: 180, yDec: 1, hline: 100, hlabel: '警戒线 100'
    });
    const mvO = BSer('us', 'US_MOVE');
    if ($('#usMoveMeta') && mvO) $('#usMoveMeta').textContent = '最新 ' + nf(mvO.last, 1) + '（20日 ' + sign(mvO.chg20) + nf(mvO.chg20, 1) + '）· ' + (mvO.date || '');
    // 拍卖
    const aucs = bd.auctions || [];
    const bills = aucs.filter((a) => a.type === 'Bill').slice(0, 40).reverse();
    const notes = aucs.filter((a) => a.type !== 'Bill').slice(0, 40).reverse();
    chart($('#usBtcChart'), {
      series: [
        { pts: bills.map((a) => [a.date, a.btc]), color: '#c8322b', name: 'Bill BTC' },
        { pts: notes.map((a) => [a.date, a.btc]), color: '#2b5f8a', name: 'Note/Bond BTC' }
      ], h: 180, yDec: 2
    });
    const avg3 = (arr) => (arr.length ? (arr.reduce((x, a) => x + a.btc, 0) / arr.length) : null);
    $('#usBtcMeta').textContent = aucs.length ? '近 3 月 ' + aucs.length + ' 次拍卖' : '暂无数据';
    const lastTail = bills.length && bills[bills.length - 1].tail != null ? 'Bill ' + nf(bills[bills.length - 1].tail, 3) + 'pp' : null;
    $('#usBtcTail').innerHTML = '均值：Bill ' + nf(avg3(bills.slice(-12)), 2) + ' · Note/Bond ' + nf(avg3(notes.slice(-12)), 2) +
      (lastTail ? '；最新尾部（最高−中位）：' + esc(lastTail) : '') +
      '；bid-to-cover < 2.4 视为需求偏弱，连续走低是供给压力的早期信号。';
    // TIC (slt_table5 实时月度：日本 / 中国大陆 / 英国，顺序反转按时间从旧到新绘图)
    const tic = bd.tic || {};
    if (tic['日本'] && tic['中国']) {
      const mons = tic.months || [];
      const mk = (vals) => vals.map((v, i) => [mons[i] || ('M' + (vals.length - i)), v]).reverse();
      const tSer = [
        { pts: mk(tic['日本'].vals), color: '#c8322b', name: '日本($B)' },
        { pts: mk(tic['中国'].vals), color: '#2b5f8a', name: '中国大陆($B)' }
      ];
      if (tic['英国'] && tic['英国'].vals) tSer.push({ pts: mk(tic['英国'].vals), color: '#a9812f', name: '英国($B)' });
      chart($('#usTicChart'), { series: tSer, h: 180, yDec: 0 });
      const cnV = tic['中国'].vals, jpV = tic['日本'].vals, ukV = tic['英国'] && tic['英国'].vals;
      $('#usTicMeta').textContent = mons[0] ? '最新 ' + mons[0] : '';
      $('#usTicFoot').innerHTML = '日本 <b>' + nf(jpV[0], 0) + 'B</b>（环比 ' + sign(jpV[0] - jpV[1]) + nf(Math.abs(jpV[0] - jpV[1]), 1) +
        '）· 中国大陆 <b>' + nf(cnV[0], 0) + 'B</b>（环比 ' + sign(cnV[0] - cnV[1]) + nf(Math.abs(cnV[0] - cnV[1]), 1) + '）' +
        (ukV ? ' · 英国 <b>' + nf(ukV[0], 0) + 'B</b>' : '') + ' · 财政部 TIC slt_table5 官方月度';
    } else {
      $('#usTicChart').innerHTML = '<div class="mut" style="padding:26px 0;font-size:12px">TIC 暂不可用</div>';
    }

    /* ---- 回测 ---- */
    const bt = bd.bt || {};
    const stRow = (st, name) => st ? '<tr><td><b>' + esc(name) + '</b></td>' +
      '<td class="num ' + (st.sharpe > 0.5 ? 'up' : st.sharpe < 0 ? 'down' : '') + '"><b>' + nf(st.sharpe, 2) + '</b></td>' +
      '<td class="num ' + (st.cagr > 0 ? 'up' : 'down') + '">' + sign(st.cagr) + nf(st.cagr, 2) + '%</td>' +
      '<td class="num">' + nf(st.vol, 1) + '%</td>' +
      '<td class="num down">' + nf(st.maxdd, 1) + '%</td>' +
      '<td class="num">' + nf(st.hit, 0) + '%</td>' +
      '<td class="num">' + nf(st.turnover, 1) + '</td></tr>'
      : '<tr><td colspan="7" class="mut">' + esc(name) + ' 数据不足</td></tr>';
    const btCard = (k, color) => {
      const b = bt[k];
      if (!b || !b.stats) return '<div class="panel pad mut">回测暂缺（' + esc(k) + '）</div>';
      const st = b.stats;
      return '<div class="panel pad"><div style="display:flex;align-items:baseline;gap:10px">' +
        '<h3 style="margin:0">' + esc(b.name) + '</h3>' +
        '<span class="tag ' + (st.sharpe > 0.5 ? 'up' : st.sharpe < 0 ? 'down' : '') + '" style="margin-left:auto">Sharpe ' + nf(st.sharpe, 2) + '</span></div>' +
        '<div class="grid g4" style="margin-top:10px;gap:8px">' +
        '<div><div class="src">年化</div><b style="font-size:15px" class="' + (st.cagr > 0 ? 'up' : 'down') + '">' + sign(st.cagr) + nf(st.cagr, 2) + '%</b></div>' +
        '<div><div class="src">波动</div><b style="font-size:15px">' + nf(st.vol, 1) + '%</b></div>' +
        '<div><div class="src">最大回撤</div><b style="font-size:15px" class="down">' + nf(st.maxdd, 1) + '%</b></div>' +
        '<div><div class="src">月胜率</div><b style="font-size:15px">' + nf(st.hit, 0) + '%</b></div></div>' +
        '<div class="mut" style="margin-top:10px;font-size:12px;line-height:1.7">' + esc(b.desc) + '</div>' +
        '<div class="src" style="margin-top:6px">对照：纯动量 Sharpe ' + nf(b.mom && b.mom.sharpe, 2) + ' · 买入持有 Sharpe ' + nf(b.bh && b.bh.sharpe, 2) + '</div></div>';
    };
    $('#bondBtCards').innerHTML = btCard('us', '#c8322b') + btCard('cn', '#2b5f8a');
    // 权益曲线
    chart($('#bondEqChart'), {
      series: [
        { pts: (bt.us && bt.us.equity) || [], color: '#c8322b' },
        { pts: (bt.cn && bt.cn.equity) || [], color: '#2b5f8a' }
      ], h: 200, yDec: 2
    });
    $('#bondBtTable').innerHTML = '<thead><tr><th>策略</th><th class="num">Sharpe</th><th class="num">年化</th>' +
      '<th class="num">波动</th><th class="num">最大回撤</th><th class="num">月胜率</th><th class="num">年换手</th></tr></thead><tbody>' +
      stRow(bt.us && bt.us.stats, '美国 · 宏观久期组合') +
      stRow(bt.us && bt.us.mom, '美国 · 纯动量对照') +
      stRow(bt.us && bt.us.bh, '美国 · 买入持有（10Y）') +
      stRow(bt.cn && bt.cn.stats, '中国 · 宏观久期组合') +
      stRow(bt.cn && bt.cn.mom, '中国 · 纯动量对照') +
      stRow(bt.cn && bt.cn.bh, '中国 · 买入持有（10Y）') +
      '</tbody>';
  }

  /* ---------- 股票 ---------- */
  function SSer(m, id) { const st = (S.data && S.data.stock) || {}; return ((st[m] || {})[id]) || null; }
  function SPts(m, id, n) { const o = SSer(m, id); const p = (o && o.pts) || []; return n ? p.slice(-n) : p; }
  function slast(m, id) { const o = SSer(m, id); return o ? o.last : null; }
  function sfld(m, id, f) { const o = SSer(m, id); return o && o[f] != null ? o[f] : null; }
  function sDec(m, id) { const o = SSer(m, id); return o && o.dec ? o.dec : 2; }

  function sCard(m, id, opts) {
    const o = SSer(m, id);
    if (!o) return '';
    const opts2 = opts || {};
    const dec = opts2.dec === undefined ? sDec(m, id) : opts2.dec;
    const col = opts2.col || '#2b5f8a';
    return kpiCard({
      name: opts2.name || o.label, en: opts2.en || o.en || '',
      val: nf(o.last, dec), unit: opts2.unit === undefined ? (o.unit || '') : opts2.unit,
      sub: opts2.sub || '<span class="mut" style="font-weight:500">' + esc(o.date || '') + '</span>',
      spark: spark(o.pts, col, 58, 22), foot: opts2.foot || ''
    });
  }

  function relMom(m, id, n) {
    const p = SPts(m, id);
    if (p.length < n + 2) return null;
    return (p[p.length - 1][1] / p[p.length - 1 - n][1] - 1) * 100;
  }

  function norm100(pts) {
    if (!pts || pts.length < 2 || !pts[0][1]) return [];
    const b = pts[0][1];
    return pts.map((p) => [p[0], p[1] / b * 100]);
  }

  /* 股票结论 + 建议（股票页与数据页共用，阈值与传导规则引擎统一） */
  function equityViews(c) {
    const csi = SSer('cn', 'CN_CSI300') || {};
    const above200Cn = (csi.ma200_gap || 0) > 0;
    const cnErp = slast('cn', 'CN_ERP');
    const cnErpQ = sfld('cn', 'CN_ERP', 'q10');
    const cnPeQ = sfld('cn', 'CN_A_PE', 'q10');
    const mg60 = sfld('cn', 'CN_MARGIN', 'chg60');
    const xx = slast('cn', 'CN_XXDP');
    /* 信用条件与传导规则 cn-credit / cn-m1m2 统一：M1−M2 水平为正 且 社融 3M 脉冲不收缩 */
    const cnCredit = (c.cnM1M2 || 0) > 0 && (c.cnSrf3m || 0) >= 0;
    const cnRiskOn = above200Cn && cnCredit;
    const cnLines = [
      '<b>信用与流动性</b>：M1−M2 <b>' + nf(c.cnM1M2, 1) + 'pp</b>、社融 12M ' + nf(c.cnSrf, 2) + ' 万亿（3 月脉冲 ' + sign(c.cnSrf3m) + nf(c.cnSrf3m, 2) + '）——' +
      ((c.cnM1M2 || 0) > 0 ? '资金活化在改善' : '资金活化不足') + ((c.cnSrf3m || 0) >= 0 ? '，信用脉冲未收缩，历史上领先 A 股盈利 1–2 个季度；' : '，且信用脉冲在收缩，盈利拐点尚未确认；'),
      '<b>动量</b>：沪深300 <b>' + nf(csi.last, 0) + '</b>，距 200 日均线 <b>' + pctS(csi.ma200_gap, 1) + '</b>，近 20 日 ' + pctS(csi.r20) +
      ' / 60 日 ' + pctS(csi.r60) + '——' + (above200Cn ? '趋势在中长期均线上方，beta 可持有；' : '趋势在均线下方，防守为主。'),
      '<b>估值</b>：全A 中位 PE <b>' + nf(slast('cn', 'CN_A_PE'), 1) + '倍</b>（10 年 ' + nf(cnPeQ, 0) + '% 分位），' +
      'A股风险溢价 <b>' + nf(cnErp, 2) + '%</b>（' + nf(cnErpQ, 0) + '% 分位）——' +
      (cnErpQ !== null && cnErpQ < 40 ? '相对债券的股票性价比仍在舒适区；' : cnErpQ !== null && cnErpQ > 70 ? '股票相对债券已不便宜，控制追高节奏。' : '估值中性，依赖盈利驱动。'),
      '<b>杠杆情绪</b>：两融余额 ' + nf(slast('cn', 'CN_MARGIN'), 0) + ' 亿（60 日 ' + sign(mg60) + nf(mg60, 0) + '），创业板/沪深300 ' + nf(xx, 3) +
      (mg60 > 0 ? '——杠杆资金仍在进场，情绪偏热，注意波动放大。' : '——杠杆在收缩，情绪出清中，往往是底部区域特征。')
    ];
    const cnFoot = cnRiskOn
      ? '结论：<b>趋势 + 信用（M1−M2 与社融脉冲）共振，beta 超配</b>——以沪深300 / 港股为核心，创业板作弹性卫星仓；若两融 60 日增量转负则先减弹性仓。'
      : '结论：<b>趋势或信用未共振，中低仓位</b>——等 M1−M2 与社融脉冲同向回升、或指数收回 200 日线上方再加 beta。';

    const spx = SSer('us', 'US_SP500') || {};
    const above200Us = (spx.ma200_gap || 0) > 0;
    const erpUs = slast('us', 'US_ERP');
    const erpQ = sfld('us', 'US_ERP', 'q10');
    const cape = slast('us', 'US_CAPE');
    const ndxRel = relMom('us', 'US_NDXSPX', 21);
    /* 风险条件与传导规则 credit 统一：HY OAS 20 日不走阔 */
    const usRiskOn = above200Us && (c.dHy || 0) <= 0;
    const usLines = [
      '<b>贴现率</b>：10Y 实际利率 <b>' + nf(c.real10, 2) + '%</b>（20 日 ' + bpS(c.dReal) + '），纳指/标普 20 日相对 ' + pctS(ndxRel, 1) + '——' +
      ((c.dReal || 0) > 0 ? '实际利率上行压制长久期成长股，宽基相对占优；' : '实际利率回落，成长股估值压制缓解。'),
      '<b>估值</b>：Shiller CAPE <b>' + nf(cape, 1) + '倍</b>，CAPE 盈利收益率 − 10Y = <b>' + nf(erpUs, 2) + '%</b>（近 10 年 ' + nf(erpQ, 0) + '% 分位）——' +
      (erpQ !== null && erpQ < 30 ? '风险溢价处于历史低位，安全垫薄，回撤容忍度要提前想好；' : erpQ !== null && erpQ > 60 ? '风险溢价回到历史中高位，配置价值改善。' : '估值偏贵但未极端，靠盈利增长消化。'),
      '<b>动量</b>：标普500 距 200 日均线 <b>' + pctS(spx.ma200_gap, 1) + '</b>，近 20 日 ' + pctS(spx.r20) + ' / 60 日 ' + pctS(spx.r60) + '。',
      '<b>信用与情绪</b>：VIX ' + nf(c.vix, 1) + '，HY OAS ' + nf(c.hy * 100, 0) + 'bp（20 日 ' + bpS(c.dHy) + '）——' +
      ((c.dHy || 0) > 0 ? '信用利差走阔，股市的领先预警，先降 beta 再谈抄底。' : '信用环境友好，回撤风险有限。')
    ];
    const usFoot = usRiskOn
      ? '结论：<b>趋势 + 信用双确认，beta 持有</b>——宽基为核心；成长/价值再平衡用纳指相对强弱调节，实际利率拐头即减成长。'
      : '结论：<b>趋势或信用有一项破位，降 beta</b>——指数收复 200 日线且 HY 利差重新收窄前，不加仓。';

    /* 港股条件与传导规则 cn-us-spread 统一：利差 20 日方向 + 水平 */
    const hsi = SSer('cn', 'CN_HSI') || {};
    const hsiAbove = (hsi.ma200_gap || 0) > 0;
    const spreadNarrowing = (c.cnSpread20 || 0) > 0;
    const hkDir = hsiAbove && (spreadNarrowing || (c.cnSpread || 0) > -200) ? '超配'
      : (hsiAbove || spreadNarrowing) ? '标配' : '低配';

    const advice = [];
    const A = (region, title, dir, txt, trig) => advice.push({ region, title, dir, txt, trig });
    A('中国', '大盘 β（沪深300）', cnRiskOn ? '超配' : above200Cn ? '标配' : '低配',
      '距 200 日线 ' + pctS(csi.ma200_gap, 1) + ' / M1−M2 ' + nf(c.cnM1M2, 1) + 'pp / 社融 3M 脉冲 ' + sign(c.cnSrf3m) + nf(c.cnSrf3m, 2) + ' / 风险溢价 ' + nf(cnErp, 2) + '%',
      'M1−M2 与社融脉冲同向回升且站上 200 日线 → 加仓；跌破 200 日线 3% 或两融骤降 → 降档');
    A('中国', '风格：大盘 vs 小盘', (xx !== null && relMom('cn', 'CN_XXDP', 42) > 0) ? '小盘弹性' : '大盘价值',
      '创业板/沪深300 ' + nf(xx, 3) + '（20 日 ' + pctS(relMom('cn', 'CN_XXDP', 21), 1) + '），小盘占优' + (relMom('cn', 'CN_XXDP', 42) > 0 ? '延续' : '减弱'),
      '风险溢价 < 20% 分位且两融 60 日增 > 800 亿 → 收敛小盘；剪刀差再走阔 → 回到小盘');
    A('中国', '港股（恒生）', hkDir,
      '恒生距 200 日线 ' + pctS(hsi.ma200_gap, 1) + '，中美利差 ' + bpS(c.cnSpread) + '（20 日 ' + bpS(c.cnSpread20) + '）/ USDCNY ' + nf(c.cny, 4),
      '利差收窄至 −200bp 内且人民币企稳 → 外资回流弹性最大；利差 20 日重新走阔 → 回 A 股');
    A('美国', '大盘 β（标普500）', usRiskOn ? '超配' : above200Us ? '标配' : '低配',
      '距 200 日线 ' + pctS(spx.ma200_gap, 1) + ' / ERP ' + nf(erpUs, 2) + '%（' + nf(erpQ, 0) + '% 分位）/ VIX ' + nf(c.vix, 1),
      'ERP 升破 60% 分位 → 定投加仓；跌破 200 日线且 HY 利差 > 420bp → 降 beta');
    A('美国', '成长 vs 宽基', (ndxRel > 0) ? '偏成长' : '偏宽基',
      '纳指/标普 20 日 ' + pctS(ndxRel, 1) + '，10Y 实际利率 20 日 ' + bpS(c.dReal),
      '实际利率连续上行 40bp → 减成长加宽基；实际利率拐头 + 相对强弱回升 → 切回成长');
    A('美国', '防守与对冲', (c.dHy || 0) > 15 ? '对冲优先' : (c.vix < 16 ? '标配卫星仓' : '正常'),
      'VIX ' + nf(c.vix, 1) + ' / HY OAS ' + nf(c.hy * 100, 0) + 'bp（20 日 ' + bpS(c.dHy) + '）',
      'HY OAS 走破 400bp → 降 beta 至低配；VIX < 14 时可卖波动率增强收益');
    return { cnLines, cnFoot, usLines, usFoot, advice, cnRiskOn, usRiskOn, hkDir,
      csi, above200Cn, cnErp, cnErpQ, cnPeQ, mg60, xx, spx, above200Us, erpUs, erpQ, cape, ndxRel };
  }

  function renderStock() {
    if (!S.data || !S.data.stock) return;
    const c = ctx();
    const st = S.data.stock;
    const V = equityViews(c);
    const { csi, cnErp, cnErpQ, cnPeQ, mg60, xx, spx, erpUs, erpQ, cape, ndxRel } = V;

    $('#stockVerdict').innerHTML =
      bondVerdictCard('中国 · 股票结论', 'CN Equity Call', V.cnLines, V.cnFoot) + ' ' +
      bondVerdictCard('美国 · 股票结论', 'US Equity Call', V.usLines, V.usFoot);
    $('#stockSignals').innerHTML = V.advice.map((a) =>
      '<div class="panel pad"><div style="display:flex;align-items:center;gap:8px">' +
      (a.region === '中国' ? '<span class="tag up">中国</span>' : '<span class="tag">美国</span>') +
      '<b style="font-size:13px">' + esc(a.title) + '</b>' +
      '<span class="tag ' + (a.dir === '超配' ? 'up' : a.dir === '低配' || a.dir === '对冲优先' ? 'down' : '') + '" style="margin-left:auto">' + esc(a.dir) + '</span></div>' +
      '<div class="mut" style="margin-top:8px;font-size:12px;line-height:1.7">' + esc(a.txt) + '</div>' +
      '<div class="src" style="margin-top:8px"><b>触发：</b>' + esc(a.trig) + '</div></div>').join('');

    /* ---- 宏观环境 → GICS 行业影响表（中美共享一条滚动条、逐行对齐） ---- */
    const sc = st.sectors;
    if (sc && (sc.us || sc.cn)) {
      const dirCls = { '利多': 'up', '利空': 'down' };
      const GRID = 'display:grid;grid-template-columns:88px 50px 1fr 106px;gap:0 10px;align-items:start';
      const momCell = (r) => '<div style="text-align:right"><span class="' + cls(r.r20) + '">' + pctS(r.r20, 1) + '</span>' +
        ' <span class="mut" style="font-size:11px">/</span> <span class="' + cls(r.r60) + '">' + pctS(r.r60, 1) + '</span>' +
        (r.gap === null || r.gap === undefined ? '' : '<div class="sub2" style="text-transform:none;letter-spacing:0">距200日线 <span class="' + cls(r.gap) + '">' + pctS(r.gap, 1) + '</span></div>') + '</div>';
      const half = (r, region) => {
        if (!r) return '<div class="mut" style="font-size:12px">—</div>';
        const drivers = (r.drivers || []).map((d) => '<div style="margin:2px 0">· ' + esc(d) + '</div>').join('');
        return '<div style="' + GRID + '">' +
          '<div><b style="font-size:12.5px">' + esc(r.name) + '</b>' +
          '<div class="sub2" style="text-transform:none;letter-spacing:0">' + esc(r.en) + (r.proxy && r.proxy !== r.en ? ' · ' + esc(r.proxy) : '') + '</div></div>' +
          '<div><span class="tag ' + (dirCls[r.dir] || '') + '" style="min-width:34px;text-align:center">' + esc(r.dir) + '</span></div>' +
          '<div style="font-size:11.5px;line-height:1.65;color:var(--mut2)">' + drivers + '</div>' +
          momCell(r) + '</div>';
      };
      const headHalf = (region) =>
        '<div style="' + GRID + '">' +
        '<div style="font-weight:700;font-size:11.5px">板块</div>' +
        '<div style="font-weight:700;font-size:11.5px">影响</div>' +
        '<div style="font-weight:700;font-size:11.5px">宏观驱动（当前读数）</div>' +
        '<div style="font-weight:700;font-size:11.5px;text-align:right">动量 20日/60日</div></div>';
      const n = Math.max((sc.cn || []).length, (sc.us || []).length);
      const rowsHtml = [];
      for (let i = 0; i < n; i++) {
        rowsHtml.push('<tr><td class="sec-half">' + half((sc.cn || [])[i], 'cn') + '</td>' +
          '<td class="sec-half" style="border-left:1px solid var(--line)">' + half((sc.us || [])[i], 'us') + '</td></tr>');
      }
      $('#stockSectors').innerHTML =
        '<div class="panel pad" style="grid-column:1/-1;padding:12px 10px">' +
        '<div style="display:flex;align-items:center;gap:8px"><b style="font-size:13px">GICS 11 板块 · 宏观影响（中国 ｜ 美国）</b>' +
        '<span class="mut" style="margin-left:auto;font-size:11px">左=中国（全指/申万代理） · 右=美国（SPDR Sector ETF） · 同步滚动、逐行对齐</span></div>' +
        '<div class="tbl-wrap" style="margin-top:8px;max-height:640px;overflow-y:auto;overscroll-behavior:contain">' +
        '<table style="font-size:12px;table-layout:fixed;width:100%">' +
        '<thead><tr><th style="width:50%"><div style="margin-bottom:6px"><span class="tag up">中国</span><b style="font-size:12.5px;margin-left:6px">宏观影响</b></div>' + headHalf('cn') + '</th>' +
        '<th style="width:50%"><div style="margin-bottom:6px"><span class="tag">美国</span><b style="font-size:12.5px;margin-left:6px">宏观影响</b></div>' + headHalf('us') + '</th></tr></thead>' +
        '<tbody>' + rowsHtml.join('') + '</tbody></table></div></div>';
    } else {
      $('#stockSectors').innerHTML = '<div class="panel pad mut">行业影响表数据未就绪（build_sectors 未返回），请点击右上角更新后重试。</div>';
    }

    /* ---- 中国卡 ---- */
    const q3 = (code, dec) => { const q = quote(code); return q ? (sign(q.pct) + nf(q.pct, dec === undefined ? 2 : dec) + '%') : ''; };
    $('#cnStockCards').innerHTML = [
      sCard('cn', 'CN_CSI300', { name: '沪深 300', en: 'CSI 300', col: '#c8322b', foot: '今日 ' + q3('sh000300') + ' · 距 200 日线 ' + pctS((SSer('cn', 'CN_CSI300') || {}).ma200_gap, 1) }),
      sCard('cn', 'CN_CSI500', { name: '中证 500', en: 'CSI 500', col: '#2b5f8a', foot: '今日 ' + q3('sh000905') }),
      sCard('cn', 'CN_CHINEXT', { name: '创业板指', en: 'ChiNext', col: '#a9812f', foot: '今日 ' + q3('sz399006') }),
      sCard('cn', 'CN_HSI', { name: '恒生指数', en: 'Hang Seng', col: '#7a5fb8', foot: '今日 ' + q3('hkHSI') })
    ].join('');
    $('#cnStockCards2').innerHTML = [
      sCard('cn', 'CN_A_PE', { name: '全A 中位 PE-TTM', en: 'All-A Median PE', dec: 1, unit: '倍', col: '#c8322b', foot: '10 年 ' + nf(cnPeQ, 0) + '% 分位' }),
      sCard('cn', 'CN_ERP', { name: 'A股风险溢价', en: 'Equity Risk Premium', dec: 2, unit: '%', col: '#c8322b', foot: '10 年 ' + nf(cnErpQ, 0) + '% 分位' }),
      sCard('cn', 'CN_MARGIN', { name: '两融余额', en: 'Margin Balance', dec: 0, unit: '亿', col: '#2b5f8a', foot: '60 日 ' + sign(mg60) + nf(mg60, 0) + ' 亿' }),
      sCard('cn', 'CN_M1M2_PP', { name: 'M1−M2 剪刀差', en: 'M1−M2', unit: 'pp', col: '#a9812f', foot: '资金活化领先盈利' })
    ].join('');

    /* ---- 中国图 ---- */
    chart($('#cnIdxChart'), {
      series: [
        { pts: norm100(SPts('cn', 'CN_CSI300')), color: '#c8322b' },
        { pts: norm100(SPts('cn', 'CN_CSI500')), color: '#2b5f8a' },
        { pts: norm100(SPts('cn', 'CN_CHINEXT')), color: '#a9812f' },
        { pts: norm100(SPts('cn', 'CN_HSI')), color: '#7a5fb8' }
      ], h: 180, yDec: 0
    });
    $('#cnIdxMeta').textContent = '起点归一 = 100';
    chart($('#cnRelChart'), { series: [{ pts: SPts('cn', 'CN_XXDP'), color: '#c8322b' }], h: 180, yDec: 3 });
    chart($('#cnPeChart'), {
      series: [
        { pts: SPts('cn', 'CN_A_PE'), color: '#c8322b' },
        { pts: SPts('cn', 'CN_300_PE'), color: '#2b5f8a', axis: 'r' }
      ], h: 180, yDec: 1, yDec2: 1
    });
    $('#cnPeMeta').textContent = '中位 PE ' + nf(slast('cn', 'CN_A_PE'), 1) + '倍 · 300PE ' + nf(slast('cn', 'CN_300_PE'), 1) + '倍';
    chart($('#cnErpChart'), { series: [{ pts: SPts('cn', 'CN_ERP'), color: '#c8322b', area: true }], h: 180, yDec: 2 });
    $('#cnErpFoot').innerHTML = '当前 ' + nf(cnErp, 2) + '%，近 10 年 ' + nf(cnErpQ, 0) + '% 分位——分位越低 = 股票相对债券越便宜，历史上 30% 分位以下加仓 A 股的胜率占优。';
    chart($('#cnMarginChart'), { series: [{ pts: SPts('cn', 'CN_MARGIN', 760), color: '#c8322b' }], h: 180, yDec: 0 });
    $('#cnMarginMeta').textContent = '近 ' + Math.round(Math.min(760, (SPts('cn', 'CN_MARGIN').length || 1) * 2)) + ' 个交易日';
    (function () {
      const csiP = SPts('cn', 'CN_CSI300');
      const m1 = SPts('cn', 'CN_M1M2_PP');
      if (!csiP.length || !m1.length) return;
      chart($('#cnM1EqChart'), {
        series: [
          { pts: csiP, color: '#c8322b' },
          { pts: m1, color: '#2b5f8a', axis: 'r' }
        ], h: 180, yDec: 0, yDec2: 1
      });
      $('#cnM1EqMeta').textContent = csiP[0][0] + ' ~ ' + csiP[csiP.length - 1][0];
    })();

    /* ---- 美国卡 ---- */
    $('#usStockCards').innerHTML = [
      sCard('us', 'US_SP500', { name: '标普 500', en: 'S&P 500', col: '#2b5f8a', foot: '今日 ' + q3('usINX') + ' · 距 200 日线 ' + pctS(spx.ma200_gap, 1) }),
      sCard('us', 'US_NDX', { name: '纳斯达克 100', en: 'Nasdaq 100', col: '#c8322b', foot: '今日 ' + q3('usNDX') }),
      sCard('us', 'US_DJIA', { name: '道琼斯', en: 'Dow Jones', col: '#a9812f', foot: '今日 ' + q3('usDJI') }),
      sCard('us', 'US_NDXSPX', { name: '纳指 / 标普 相对强弱', en: 'NDX/SPX', dec: 3, col: '#7a5fb8', foot: '20 日 ' + pctS(ndxRel, 1) })
    ].join('');
    $('#usStockCards2').innerHTML = [
      sCard('us', 'US_CAPE', { name: 'Shiller CAPE', en: 'Shiller CAPE', dec: 1, unit: '倍', col: '#c8322b', foot: sfld('us', 'US_CAPE', 'asof') ? '官方数据至 ' + sfld('us', 'US_CAPE', 'asof') : '' }),
      sCard('us', 'US_ERP', { name: '股权风险溢价', en: 'CAPE EY − GS10', dec: 2, unit: '%', col: '#2b5f8a', foot: '10 年 ' + nf(erpQ, 0) + '% 分位' }),
      sCard('us', 'DFII10', { name: '10Y 实际利率', en: 'Real 10Y', col: '#c8322b', foot: '20 日 ' + bpS(c.dReal) }),
      sCard('us', 'VIXCLS', { name: 'VIX', en: 'Volatility Index', dec: 2, col: '#a9812f', foot: 'HY OAS ' + nf(c.hy * 100, 0) + 'bp' })
    ].join('');

    /* ---- 美国图 ---- */
    chart($('#usIdxChart'), {
      series: [
        { pts: norm100(SPts('us', 'US_SP500')), color: '#c8322b' },
        { pts: norm100(SPts('us', 'US_NDX')), color: '#2b5f8a' },
        { pts: norm100(SPts('us', 'US_DJIA')), color: '#a9812f' }
      ], h: 180, yDec: 0
    });
    $('#usIdxMeta').textContent = '起点归一 = 100 · FRED 日频';
    chart($('#usRelChart'), { series: [{ pts: SPts('us', 'US_NDXSPX'), color: '#c8322b' }], h: 180, yDec: 3 });
    chart($('#usCapeChart'), { series: [{ pts: SPts('us', 'US_CAPE'), color: '#c8322b' }], h: 180, yDec: 1 });
    $('#usCapeFoot').innerHTML = '当前 ' + nf(cape, 1) + '倍（数据至 ' + (sfld('us', 'US_CAPE', 'asof') || '—') + '）。1881 年以来 CAPE 中位数约 17 倍，40 倍以上历史上 10 年年化实际回报普遍为负——但高 CAPE 可以维持很多年，不能当择时信号单独使用。';
    chart($('#usErpChart'), { series: [{ pts: SPts('us', 'US_ERP'), color: '#c8322b', area: true }], h: 180, yDec: 2 });
    $('#usErpFoot').innerHTML = '当前 ' + nf(erpUs, 2) + '%（近 10 年 ' + nf(erpQ, 0) + '% 分位）。' + (erpUs < 0 ? '盈利收益率低于无风险利率，股票安全垫为负——历史上这类环境的 10 年回报分布很差。' : '溢价为正但处于低位，市场为增长付高价。');
    (function () {
      const ndxP = SPts('us', 'US_NDX');
      const rl = SPts('us', 'DFII10');
      if (!ndxP.length || !rl.length) return;
      chart($('#usRealChart'), {
        series: [
          { pts: ndxP, color: '#2b5f8a' },
          { pts: rl, color: '#c8322b', axis: 'r' }
        ], h: 180, yDec: 0, yDec2: 2
      });
      $('#usRealMeta').textContent = '实际利率 ' + nf(c.real10, 2) + '%';
    })();
    (function () {
      const vix = SPts('us', 'VIXCLS', 430);
      const hy = SPts('us', 'BAMLH0A0HYM2', 430);
      if (!vix.length) return;
      chart($('#usRiskChart'), {
        series: [
          { pts: vix, color: '#c8322b' },
          { pts: hy, color: '#2b5f8a', axis: 'r' }
        ], h: 180, yDec: 1, yDec2: 2
      });
      $('#usRiskMeta').textContent = '近 ' + Math.round(vix.length / 21) + ' 个月';
    })();

    // 美股市场广度（RSP/SPY + IWM/SPY）与费城半导体 SOX
    (function () {
      const rsp = SPts('us', 'US_RSP_SPY');
      const iwm = SPts('us', 'US_IWM_SPY');
      if (rsp.length) {
        chart($('#usBreadthChart'), {
          series: [
            { pts: rsp, color: '#c8322b', name: 'RSP/SPY广度' },
            { pts: iwm, color: '#2b5f8a', axis: 'r', name: 'IWM/SPY小盘相对' }
          ], h: 180, yDec: 3, yDec2: 3
        });
        const rO = SSer('us', 'US_RSP_SPY') || {};
        if ($('#usBreadthMeta')) $('#usBreadthMeta').textContent = 'RSP/SPY ' + nf(rO.last, 3) + '（20日 ' + pctS(rO.r20, 1) + '）';
      }
      const sox = SPts('us', 'US_SOX');
      if (sox.length) {
        chart($('#usSoxChart'), {
          series: [{ pts: sox, color: '#c8322b', area: true, name: '费城半导体 SOX' }],
          h: 180, yDec: 0
        });
        const sO = SSer('us', 'US_SOX') || {};
        if ($('#usSoxMeta')) $('#usSoxMeta').textContent = 'SOX ' + nf(sO.last, 0) + '（20日 ' + pctS(sO.r20, 1) + ' / 距200日线 ' + pctS(sO.ma200_gap, 1) + '）';
      }
    })();

    /* ---- 回测 ---- */
    const bt = st.bt || {};
    const stRow = (s, name) => s ? '<tr><td><b>' + esc(name) + '</b></td>' +
      '<td class="num ' + (s.sharpe > 0.5 ? 'up' : s.sharpe < 0 ? 'down' : '') + '"><b>' + nf(s.sharpe, 2) + '</b></td>' +
      '<td class="num ' + (s.cagr > 0 ? 'up' : 'down') + '">' + sign(s.cagr) + nf(s.cagr, 2) + '%</td>' +
      '<td class="num">' + nf(s.vol, 1) + '%</td>' +
      '<td class="num down">' + nf(s.maxdd, 1) + '%</td>' +
      '<td class="num">' + nf(s.hit, 0) + '%</td>' +
      '<td class="num">' + nf(s.turnover, 1) + '</td></tr>'
      : '<tr><td colspan="7" class="mut">' + esc(name) + ' 数据不足</td></tr>';
    const btCard = (k, color) => {
      const b = bt[k];
      if (!b || !b.stats) return '<div class="panel pad mut">回测暂缺（' + esc(k) + '）</div>';
      const s = b.stats;
      return '<div class="panel pad"><div style="display:flex;align-items:baseline;gap:10px">' +
        '<h3 style="margin:0">' + esc(b.name) + '</h3>' +
        '<span class="tag ' + (s.sharpe > 0.5 ? 'up' : s.sharpe < 0 ? 'down' : '') + '" style="margin-left:auto">Sharpe ' + nf(s.sharpe, 2) + '</span></div>' +
        '<div class="grid g4" style="margin-top:10px;gap:8px">' +
        '<div><div class="src">年化</div><b style="font-size:15px" class="' + (s.cagr > 0 ? 'up' : 'down') + '">' + sign(s.cagr) + nf(s.cagr, 2) + '%</b></div>' +
        '<div><div class="src">波动</div><b style="font-size:15px">' + nf(s.vol, 1) + '%</b></div>' +
        '<div><div class="src">最大回撤</div><b style="font-size:15px" class="down">' + nf(s.maxdd, 1) + '%</b></div>' +
        '<div><div class="src">月胜率</div><b style="font-size:15px">' + nf(s.hit, 0) + '%</b></div></div>' +
        '<div class="mut" style="margin-top:10px;font-size:12px;line-height:1.7">' + esc(b.desc) + '</div>' +
        '<div class="src" style="margin-top:6px">当前信号 ' + nf(b.pos, 2) + ' · 对照：纯动量 Sharpe ' + nf(b.mom && b.mom.sharpe, 2) + ' · 买入持有 Sharpe ' + nf(b.bh && b.bh.sharpe, 2) + '</div></div>';
    };
    $('#stockBtCards').innerHTML = btCard('us', '#c8322b') + btCard('cn', '#2b5f8a') + btCard('hk', '#a9812f');
    chart($('#stockEqChart'), {
      series: [
        { pts: (bt.us && bt.us.equity) || [], color: '#c8322b' },
        { pts: (bt.cn && bt.cn.equity) || [], color: '#2b5f8a' },
        { pts: (bt.hk && bt.hk.equity) || [], color: '#a9812f' }
      ], h: 200, yDec: 2
    });
    $('#stockBtTable').innerHTML = '<thead><tr><th>策略</th><th class="num">Sharpe</th><th class="num">年化</th>' +
      '<th class="num">波动</th><th class="num">最大回撤</th><th class="num">月胜率</th><th class="num">年换手</th></tr></thead><tbody>' +
      stRow(bt.us && bt.us.stats, '美国 · 标普500 宏观组合') +
      stRow(bt.us && bt.us.mom, '美国 · 纯动量对照') +
      stRow(bt.us && bt.us.bh, '美国 · 买入持有（价格）') +
      stRow(bt.cn && bt.cn.stats, '中国 · 沪深300 宏观组合') +
      stRow(bt.cn && bt.cn.mom, '中国 · 纯动量对照') +
      stRow(bt.cn && bt.cn.bh, '中国 · 买入持有（价格）') +
      stRow(bt.hk && bt.hk.stats, '香港 · 恒生 宏观组合') +
      stRow(bt.hk && bt.hk.mom, '香港 · 纯动量对照') +
      stRow(bt.hk && bt.hk.bh, '香港 · 买入持有（价格）') +
      '</tbody>';
  }

  /* ---------- 日历 ---------- */
  const CAL = { region: 'all', sort: 'date', fresh: null };

  function calStats(cal) {
    const evs = (cal && cal.events) || [];
    const star3 = evs.filter((e) => e.star === 3).length;
    const star2 = evs.filter((e) => e.star === 2).length;
    const cnN = evs.filter((e) => e.region === '中国').length;
    const hkN = evs.filter((e) => e.region === '港股').length;
    const usN = evs.filter((e) => e.region === '美国').length;
    const idxN = evs.filter((e) => e.region === '指数').length;
    const noise = /(钻井|EIA月报|竞拍|外资净买入)/;
    const next = evs.filter((e) => e.star >= 2 && !e.pub && !noise.test(e.title))[0];
    return [
      '<div class="panel state k3"><div class="lbl">事件总数</div><div class="val">' + evs.length + '<small>' +
      ((cal && cal.window) ? '窗口 ' + cal.window.start + ' ~ ' + cal.window.end : '') + '</small>' +
      '<div class="desc">中国 ' + cnN + ' · 港股 ' + hkN + ' · 美国 ' + usN + ' · 指数 ' + idxN + '</div></div></div>',
      '<div class="panel state k1"><div class="lbl">★★★ 高重要性</div><div class="val">' + star3 + '<small>个事件</small></div>' +
      '<div class="desc">非农 / CPI / FOMC / 中国 PMI 量级</div></div></div>',
      '<div class="panel state k2"><div class="lbl">★★ 中重要性</div><div class="val">' + star2 + '<small>个事件</small></div>' +
      '<div class="desc">关注但不必全程盯盘</div></div></div>',
      '<div class="panel state k4"><div class="lbl">下一个重要事件</div>' +
      '<div class="val" style="font-size:15px">' + (next ? esc(next.date.slice(5)) + ' ' + esc(next.time || '') : '—') +
      '<small style="font-size:11px;white-space:normal;line-height:1.4">' + (next ? esc(next.title.slice(0, 26)) : '') + '</small></div>' +
      '<div class="desc">' + (next ? (next.region + ' · ' + '★'.repeat(next.star)) : '') + '</div></div></div>'
    ].join('');
  }

  const regTag = (r) => r === '中国' ? '<span class="tag up">中国</span>'
    : r === '港股' ? '<span class="tag" style="background:rgba(169,129,47,.14);color:#8a6a1f">港股</span>'
      : r === '指数' ? '<span class="tag" style="background:rgba(60,90,160,.13);color:#3a5aa0">指数</span>'
        : '<span class="tag">美国</span>';

  // 环比/同比单元格：g = {v, u}，u: '%' | 'pp' | '万'
  function gfCell(g, dec) {
    if (!g || !isNum(g.v)) return '<span class="mut">—</span>';
    const txt = g.u === '%' ? sign(g.v) + nf(g.v, dec === undefined ? 2 : dec) + '%'
      : g.u === '万' ? sign(g.v) + nf(g.v, 2) + '万'
        : sign(g.v) + nf(g.v, 2) + 'pp';
    return '<b class="' + cls(g.v) + '">' + txt + '</b>';
  }

  function calRow(e) {
    const gf = (g, dec) => gfCell(g, dec);
    const v1 = (v, dec) => (isNum(v) ? nf(v, dec === undefined ? 2 : dec) : '<span class="mut">—</span>');
    // 指数调整 / 生效等「日程型」事件没有上期、预测、公布值，数值列统一占位
    const sched = !isNum(e.former) && !isNum(e.fcst) && /调整|生效|检讨|再平衡/.test(e.title || '');
    return '<tr' + (e.star === 3 ? ' style="background:rgba(200,50,43,.045)"' : '') + '>' +
      '<td class="mut" style="white-space:nowrap">' + esc(e.date.slice(5)) + ' ' + esc(e.time || '') + '</td>' +
      '<td>' + regTag(e.region) + '</td>' +
      '<td><b style="font-size:12.5px">' + esc(e.title) + '</b>' +
      (e.impl || e.note ? '<div class="sub2" style="text-transform:none;letter-spacing:0">' +
        esc((e.note ? e.note + ' · ' : '') + (e.impl || '')) + '</div>' : '') + '</td>' +
      '<td class="mut" style="white-space:nowrap">' + '★'.repeat(e.star) + '<span class="mut">' + '☆'.repeat(3 - e.star) + '</span></td>' +
      '<td class="num">' + (sched ? '<span class="mut">—</span>' : v1(e.former)) + '</td>' +
      '<td class="num"><b>' + (sched ? '<span class="mut">—</span>' : (isNum(e.fcst) ? nf(e.fcst, 2) : '<span class="mut">—</span>')) + '</b></td>' +
      '<td class="num">' + (sched ? '<span class="tag">日程</span>' : (e.pub != null ? esc(e.pub) : '<span class="mut">未公布</span>')) + '</td>' +
      '<td class="num">' + (sched ? '<span class="mut">—</span>' : gf(e.mom)) + '</td>' +
      '<td class="num">' + (sched ? '<span class="mut">—</span>' : gf(e.yoy)) + '</td>' +
      '</tr>';
  }

  /* ---------- 日历规则事件（客户端实时生成，"刷新日历"即重算） ---------- */
  function p2c(n) { return (n < 10 ? '0' : '') + n; }
  function calValid(y, m, d) { return d <= new Date(y, m, 0).getDate(); }
  function ymdLocal(dt) { return dt.getFullYear() + '-' + p2c(dt.getMonth() + 1) + '-' + p2c(dt.getDate()); }
  function rv2(v) { return isNum(v) ? Math.round(v * 100) / 100 : null; }

  function usDST(y, m, d) {  // 3月第二个周日 ~ 11月第一个周日
    if (m > 3 && m < 11) return true;
    if (m < 3 || m > 11) return false;
    const firstSun = 1 + ((7 - new Date(y, m - 1, 1).getDay()) % 7);
    return m === 3 ? d >= firstSun + 7 : d < firstSun;
  }
  function etToBj(y, m, d, hh, mi) {  // 美东 → 北京（Date 的本地字段 = 北京墙上时间）
    const t = new Date(Date.UTC(y, m - 1, d, hh, mi));
    t.setUTCHours(t.getUTCHours() + (usDST(y, m, d) ? 12 : 13));
    return new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), t.getUTCHours(), t.getUTCMinutes());
  }
  function usHoliday(y, m, d) {
    if ((m === 1 && d === 1) || (m === 6 && d === 19) || (m === 7 && d === 4) ||
        (m === 11 && d === 11) || (m === 12 && d === 25)) return true;
    const mon = [];
    for (let i = 1; i <= 31; i++) if (calValid(y, m, i) && new Date(y, m - 1, i).getDay() === 1) mon.push(i);
    if (m === 1 && mon.length >= 3 && d === mon[2]) return true;
    if (m === 2 && mon.length >= 3 && d === mon[2]) return true;
    if (m === 5 && mon.length && d === mon[mon.length - 1]) return true;
    if (m === 9 && mon.length && d === mon[0]) return true;
    if (m === 10 && mon.length >= 2 && d === mon[1]) return true;
    if (m === 11) {
      const ths = [];
      for (let i = 1; i <= 30; i++) if (calValid(y, 11, i) && new Date(y, 10, i).getDay() === 3) ths.push(i);
      if (ths.length >= 4 && d === ths[3]) return true;
    }
    return false;
  }
  function cnHoliday(y, m, d) { return (m === 1 && d === 1) || (m === 5 && d <= 5) || (m === 10 && d <= 7); }
  function nextBday(y, m, d, us, cn) {
    let dt = new Date(y, m - 1, d);
    for (;;) {
      const wd = dt.getDay(), yy = dt.getFullYear(), mm = dt.getMonth() + 1, dd = dt.getDate();
      let ok = wd >= 1 && wd <= 5;
      if (ok && us && usHoliday(yy, mm, dd)) ok = false;
      if (ok && cn && cnHoliday(yy, mm, dd)) ok = false;
      if (ok) return dt;
      dt.setDate(dt.getDate() + 1);
    }
  }
  function nthBday(y, m, n, us) {
    let dt = new Date(y, m - 1, 1), c = 0;
    for (;;) {
      const wd = dt.getDay(), yy = dt.getFullYear(), mm = dt.getMonth() + 1, dd = dt.getDate();
      if (wd >= 1 && wd <= 5 && !(us && usHoliday(yy, mm, dd))) { c++; if (c === n) return dt; }
      dt.setDate(dt.getDate() + 1);
    }
  }
  function lastBday(y, m) {
    let dt = new Date(y, m, 0);
    while (dt.getDay() === 0 || dt.getDay() === 6) dt.setDate(dt.getDate() - 1);
    return dt;
  }
  function firstWD(y, m, wd) { return 1 + ((wd - new Date(y, m - 1, 1).getDay()) % 7); }
  // 第 n 个星期 wd（wd: 0=周日 … 5=周五），越界返回 null
  function nthWD(y, m, wd, n) {
    const d = firstWD(y, m, wd) + (n - 1) * 7;
    return calValid(y, m, d) ? d : null;
  }

  // 指数调整安排：每个指数一条，调整日（公布名单）与生效日（实施）分开给出
  // 依据各指数公司的公开检讨规则推算；标「预计」的以官方公告为准
  function idxReviewsOfMonth(y, m) {
    const out = [];
    const bdOf = (yy, mm, dd, us, cn) => {
      const t = nextBday(yy, mm, dd, us, cn);
      return [t.getFullYear(), t.getMonth() + 1, t.getDate()];
    };
    const bdOff = (a, off, us, cn) => {
      const t = new Date(a[0], a[1] - 1, a[2]);
      t.setDate(t.getDate() + off);
      return bdOf(t.getFullYear(), t.getMonth() + 1, t.getDate(), us, cn);
    };
    // 1) A股 · 中证指数公司：6 / 12 月第二个周五收盘后公布名单，下一交易日开盘生效
    if (m === 6 || m === 12) {
      const d2 = nthWD(y, m, 5, 2);
      if (d2) {
        const eff = bdOf(y, m, d2 + 1, false, true);
        const adj = bdOff(eff, -14, false, true);
        [['沪深300', 3], ['中证500', 2], ['中证1000', 2], ['上证50', 2]].forEach((it) => out.push({
          idx: it[0], region: '中国', cycle: m + ' 月半年度检讨', star: it[1],
          adj: adj, eff: eff, tAdj: [18, 0], tEff: [9, 30],
          mech: '中证指数公司于第二个周五收盘后公布样本调整名单，约生效前 2 周',
          effNote: '第二个周五后的下一交易日开盘实施，被动资金尾盘再平衡',
        }));
      }
    }
    // 2) 港股 · 恒生指数公司：3 / 6 / 9 / 12 月第一个周五收盘后生效，前一个月末公布检讨结果
    if (m === 3 || m === 6 || m === 9 || m === 12) {
      const d1 = nthWD(y, m, 5, 1);
      if (d1) {
        const eff = bdOf(y, m, d1, false, false);
        const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
        const pl = lastBday(py, pm);
        const adj = [pl.getFullYear(), pl.getMonth() + 1, pl.getDate()];
        ['恒生指数', '恒生科技指数', '恒生中国企业指数'].forEach((nm) => out.push({
          idx: nm, region: '港股', cycle: m + ' 月季度检讨', star: 2,
          adj: adj, eff: eff, tAdj: [18, 0], tEff: [9, 30],
          mech: '恒生指数公司于检讨月前一个月末公告成分股与权重变动',
          effNote: '季月第一个周五收盘后实施，下一交易日反映在指数与被动 ETF',
        }));
      }
    }
    // 3) 美股 · 标普道琼斯 / 纳斯达克：3 / 6 / 9 / 12 月第三个周五（四巫日）收盘后生效
    if (m === 3 || m === 6 || m === 9 || m === 12) {
      const d3 = nthWD(y, m, 5, 3);
      if (d3) {
        const adj = bdOff([y, m, d3], -7, true, false);
        [['标普500', 3], ['纳斯达克100', 2]].forEach((it) => out.push({
          idx: it[0], region: '美国', cycle: m + ' 月季度再平衡', star: it[1],
          adj: adj, eff: [y, m, d3], tAdj: [18, 0], tEff: [22, 0],
          mech: 'S&P DJI / Nasdaq 于生效前约 1 周公告调整名单',
          effNote: '第三个周五（四巫日）收盘后实施，尾盘成交与波动显著放大',
        }));
      }
    }
    // 4) 富时罗素：GEIS 半年度检讨（3 / 9 月）、富时中国A50 季度检讨（3 / 6 / 9 / 12 月）
    //    公布：检讨月第一个周五；生效：第三个周五收盘后（次日开盘实施）
    if (m === 3 || m === 6 || m === 9 || m === 12) {
      const d1 = nthWD(y, m, 5, 1), d3 = nthWD(y, m, 5, 3);
      if (d1 && d3) {
        const adj = [y, m, d1], eff = [y, m, d3];
        if (m === 3 || m === 9) out.push({
          idx: '富时罗素 GEIS 全球指数', region: '指数', cycle: m + ' 月半年度检讨', star: 2,
          adj: adj, eff: eff, tAdj: [18, 0], tEff: [22, 0],
          mech: '富时罗素于检讨月第一个周五公布 GEIS 检讨结果（含新兴市场 / 中国纳入因子，预计）',
          effNote: '第三个周五收盘后实施，全球被动资金同步调仓',
        });
        out.push({
          idx: '富时中国A50指数', region: '指数', cycle: m + ' 月季度检讨', star: 2,
          adj: adj, eff: eff, tAdj: [18, 0], tEff: [22, 0],
          mech: '富时罗素于检讨月第一个周五公布 A50 成分调整（新加坡 A50 期货标的，预计）',
          effNote: '第三个周五收盘后实施，A50 期货与相关 ETF 调仓',
        });
      }
    }
    // 5) MSCI：2 / 5 / 8 / 11 月季度检讨，月末收盘后生效；生效前约两周（月中）公布结果
    if (m === 2 || m === 5 || m === 8 || m === 11) {
      const lb = lastBday(y, m);
      const eff = [lb.getFullYear(), lb.getMonth() + 1, lb.getDate()];
      const a = new Date(eff[0], eff[1] - 1, eff[2]);
      a.setDate(a.getDate() - 12);
      while (a.getDay() !== 2) a.setDate(a.getDate() - 1);  // 回退到周二（MSCI 惯常公告日）
      const adj = [a.getFullYear(), a.getMonth() + 1, a.getDate()];
      ['MSCI 中国指数', 'MSCI 新兴市场指数', 'MSCI 全球(ACWI)指数'].forEach((nm) => out.push({
        idx: nm, region: '指数', cycle: m + ' 月季度检讨', star: 2,
        adj: adj, eff: eff, tAdj: [18, 0], tEff: [18, 0],
        mech: 'MSCI 于生效前约两周（月中）公布检讨结果，含纳入剔除与自由流通市值调整（预计）',
        effNote: '月末最后一个交易日收盘后实施，跟踪资金尾盘集中成交',
      }));
    }
    return out;
  }

  function sPts(key, src) {
    let pts = ((((src === 'cn' ? (S.data.cn || {}).ind : S.data.ind || {})[key]) || {}).pts) || [];
    pts = pts.slice();
    // 合并「刷新日历」实时抓到的已公布读数（快照滞后时补最新月份）
    if (CAL.fresh && CAL.fresh[key]) {
      const have = {};
      pts.forEach((p) => { have[p[0]] = 1; });
      CAL.fresh[key].forEach((p) => { if (!have[p[0]]) pts.push(p); });
      pts.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    }
    return pts;
  }
  // 实时抓取已公布的中文宏观数据（EastMoney datacenter，CORS 开放）
  // CPI: NATIONAL_SAME=同比 / NATIONAL_SEQUENTIAL=环比; PPI: BASE_SAME=同比; PMI: MAKE/NMAKE_INDEX
  async function fetchFreshCN() {
    const get = async (rep) => {
      const r = await fetch('https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=' + rep +
        '&columns=ALL&pageSize=26&sortColumns=REPORT_DATE&sortTypes=-1&pageNumber=1', { cache: 'no-store' });
      const j = await r.json();
      return (j.success && j.result && j.result.data) || [];
    };
    const f = {};
    const mv = (arr, k) => arr.map((d) => [d.REPORT_DATE.slice(0, 10), d[k]]).filter((x) => isNum(x[1]));
    try { const cpi = await get('RPT_ECONOMY_CPI'); f.CN_CPI_YOY = mv(cpi, 'NATIONAL_SAME'); f.CN_CPI_MOM = mv(cpi, 'NATIONAL_SEQUENTIAL'); } catch (e) { /* 离线时忽略 */ }
    try { f.CN_PPI_YOY = mv(await get('RPT_ECONOMY_PPI'), 'BASE_SAME'); } catch (e) {}
    try { const pmi = await get('RPT_ECONOMY_PMI'); f.CN_PMI_MFG = mv(pmi, 'MAKE_INDEX'); f.CN_PMI_NMFG = mv(pmi, 'NMAKE_INDEX'); } catch (e) {}
    CAL.fresh = Object.keys(f).length ? f : null;
    return CAL.fresh ? Object.keys(CAL.fresh).length : 0;
  }
  function mVal(pts, y, m) {
    const pre = y + '-' + p2c(m);
    let v = null;
    pts.forEach((p) => { if (p[0] && p[0].slice(0, 7) === pre && isNum(p[1])) v = p[1]; });
    return v;
  }
  function lastLEQ(pts, ymd) {
    let v = null;
    pts.forEach((p) => { if (p[0] <= ymd && isNum(p[1])) v = p[1]; });
    return v;
  }
  function valAt(pts, y, m) {
    const v = mVal(pts, y, m);
    return isNum(v) ? v : lastLEQ(pts, y + '-' + p2c(m) + '-01');
  }
  function yoyAt(pts, y, m) {
    const a = valAt(pts, y, m), b = valAt(pts, y - 1, m);
    return (isNum(a) && b) ? (a / b - 1) * 100 : null;
  }
  function momAt(pts, y, m) {
    const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
    const a = valAt(pts, y, m), b = valAt(pts, py, pm);
    return (isNum(a) && b) ? (a / b - 1) * 100 : null;
  }
  function diffAt(pts, y, m) {
    const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
    const a = valAt(pts, y, m), b = valAt(pts, py, pm);
    return (isNum(a) && b) ? a - b : null;
  }
  // 事件公布值/前值：cur=数据期值, prev=上期值
  function calVals(title, rel) {
    const Y = rel.getFullYear(), M = rel.getMonth() + 1;
    const dm = M === 1 ? 12 : M - 1, dmy = M === 1 ? Y - 1 : Y;      // 月度数据月份 = 上月
    const pm = dm === 1 ? 12 : dm - 1, pmy = dm === 1 ? dmy - 1 : dmy;
    if (title.indexOf('中国') === 0) {
      if (title.indexOf('官方制造业PMI') >= 0) { const a = mVal(sPts('CN_PMI_MFG', 'cn'), Y, M), b = mVal(sPts('CN_PMI_MFG', 'cn'), M === 1 ? Y - 1 : Y, M === 1 ? 12 : M - 1); return [a, b, isNum(a) && isNum(b) ? a - b : null, 'pp']; }
      if (title.indexOf('非制造业PMI') >= 0) { const a = mVal(sPts('CN_PMI_NMFG', 'cn'), Y, M), b = mVal(sPts('CN_PMI_NMFG', 'cn'), M === 1 ? Y - 1 : Y, M === 1 ? 12 : M - 1); return [a, b, isNum(a) && isNum(b) ? a - b : null, 'pp']; }
      if (title.indexOf('CPI同比') >= 0) return [mVal(sPts('CN_CPI_YOY', 'cn'), dmy, dm), mVal(sPts('CN_CPI_YOY', 'cn'), pmy, pm), mVal(sPts('CN_CPI_MOM', 'cn'), dmy, dm), '%'];
      if (title.indexOf('PPI同比') >= 0) return [mVal(sPts('CN_PPI_YOY', 'cn'), dmy, dm), mVal(sPts('CN_PPI_YOY', 'cn'), pmy, pm)];
      if (title.indexOf('M2同比') >= 0) { const a = mVal(sPts('CN_M2_YOY', 'cn'), dmy, dm), b = mVal(sPts('CN_M2_YOY', 'cn'), pmy, pm); return [a, b, isNum(a) && isNum(b) ? a - b : null, 'pp']; }
      if (title.indexOf('社会融资') >= 0 || title.indexOf('社融') >= 0) { const a = mVal(sPts('CN_SRF', 'cn'), dmy, dm), b = mVal(sPts('CN_SRF', 'cn'), pmy, pm); return [a, b, null, '亿元']; }
      if (title.indexOf('新增人民币贷款') >= 0) { const a = mVal(sPts('CN_LOAN', 'cn'), dmy, dm), b = mVal(sPts('CN_LOAN', 'cn'), pmy, pm); return [a, b, null, '亿元']; }
      if (title.indexOf('工业增加值') >= 0) { const a = mVal(sPts('CN_IP_YOY', 'cn'), dmy, dm), b = mVal(sPts('CN_IP_YOY', 'cn'), pmy, pm); return [a, b, isNum(a) && isNum(b) ? a - b : null, 'pp']; }
      if (title.indexOf('社会消费品') >= 0) { const a = mVal(sPts('CN_RETAIL_YOY', 'cn'), dmy, dm), b = mVal(sPts('CN_RETAIL_YOY', 'cn'), pmy, pm); return [a, b, isNum(a) && isNum(b) ? a - b : null, 'pp']; }
      if (title.indexOf('GDP') >= 0) {
        const qm = { '一季度': 3, '二季度': 6, '三季度': 9, '四季度': 12 }[(title.match(/季度/) || [''])[0] || ''] || null;
        const qy = +(title.match(/(\d{4})年/) || [0, Y])[1];
        if (!qm) return [null, null];
        const pq = qm === 3 ? 12 : qm - 3, pqy = qm === 3 ? qy - 1 : qy;
        return [mVal(sPts('CN_GDP_YOY', 'cn'), qy, qm), mVal(sPts('CN_GDP_YOY', 'cn'), pqy, pq)];
      }
      if (title.indexOf('LPR') >= 0) { const a = mVal(sPts('CN_LPR1Y', 'cn'), Y, M), b = mVal(sPts('CN_LPR1Y', 'cn'), M === 1 ? Y - 1 : Y, M === 1 ? 12 : M - 1); return [a, b, isNum(a) && isNum(b) ? a - b : null, 'pp']; }
      return [null, null, null, null];  // 社融/贷款(流量)/财新/出口/ISM/JOLTS/EIA/FOMC 等无对应序列
    }
    if (title.indexOf('非农') >= 0) { const p = sPts('PAYEMS'); const a = rv2((diffAt(p, dmy, dm) || 0) / 10), b = rv2((diffAt(p, pmy, pm) || 0) / 10); return [a, b, isNum(a) && isNum(b) ? rv2(a - b) : null, '万']; }
    if (title.indexOf('失业率') >= 0) { const a = mVal(sPts('UNRATE'), dmy, dm), b = mVal(sPts('UNRATE'), pmy, pm); return [a, b, isNum(a) && isNum(b) ? a - b : null, 'pp']; }
    if (title.indexOf('初请') >= 0) {
      const p = sPts('ICSA');
      const c = lastLEQ(p, ymdLocal(new Date(rel.getTime() - 5 * 864e5)));
      const f = lastLEQ(p, ymdLocal(new Date(rel.getTime() - 12 * 864e5)));
      return [(c || 0) / 1e4, (f || 0) / 1e4, isNum(c) && isNum(f) ? rv2((c - f) / 1e4) : null, '万'];
    }
    if (title.indexOf('核心CPI') >= 0) return [rv2(yoyAt(sPts('CPILFESL'), dmy, dm)), rv2(yoyAt(sPts('CPILFESL'), pmy, pm)), rv2(momAt(sPts('CPILFESL'), dmy, dm)), '%'];
    if (title.indexOf('CPI同比') >= 0) return [rv2(yoyAt(sPts('CPIAUCSL'), dmy, dm)), rv2(yoyAt(sPts('CPIAUCSL'), pmy, pm)), rv2(momAt(sPts('CPIAUCSL'), dmy, dm)), '%'];
    if (title.indexOf('PPI同比') >= 0) return [rv2(yoyAt(sPts('PPIFIS'), dmy, dm)), rv2(yoyAt(sPts('PPIFIS'), pmy, pm)), rv2(momAt(sPts('PPIFIS'), dmy, dm)), '%'];
    if (title.indexOf('核心PCE') >= 0) return [rv2(yoyAt(sPts('PCEPILFE'), dmy, dm)), rv2(yoyAt(sPts('PCEPILFE'), pmy, pm)), rv2(momAt(sPts('PCEPILFE'), dmy, dm)), '%'];
    if (title.indexOf('PCE物价') >= 0) return [rv2(yoyAt(sPts('PCEPI'), dmy, dm)), rv2(yoyAt(sPts('PCEPI'), pmy, pm)), rv2(momAt(sPts('PCEPI'), dmy, dm)), '%'];
    if (title.indexOf('零售') >= 0) { const a = rv2(momAt(sPts('RSAFS'), dmy, dm)), b = rv2(momAt(sPts('RSAFS'), pmy, pm)); return [a, b, a, '%', rv2(yoyAt(sPts('RSAFS'), dmy, dm))]; }
      if (title.indexOf('密歇根') >= 0) { const a = valAt(sPts('UMCSENT'), dmy, dm), b = valAt(sPts('UMCSENT'), pmy, pm); return [a, b, isNum(a) && isNum(b) ? a - b : null, 'pp', rv2(yoyAt(sPts('UMCSENT'), dmy, dm))]; }
      if (title.indexOf('EIA商业原油库存') >= 0) {
        const p = sPts('EIA_WSTK_CHG');
        const c = lastLEQ(p, ymdLocal(new Date(rel.getTime() - 864e5))), f = lastLEQ(p, ymdLocal(new Date(rel.getTime() - 8 * 864e5)));
        return [c, f, isNum(c) && isNum(f) ? rv2(c - f) : null, '万'];
      }
      if (title.indexOf('JOLTS') >= 0 || title.indexOf('职位空缺') >= 0) {
        const p = sPts('JTSJOL'), cv = (v) => (isNum(v) ? rv2(v / 10) : null);  // 千人 → 万人
        const a = cv(valAt(p, dmy, dm)), b = cv(valAt(p, pmy, pm));
        return [a, b, isNum(a) && isNum(b) ? rv2(a - b) : null, '万'];
      }
      if (title.indexOf('ISM') >= 0) {
        // 免费公开序列无 ISM 官方 PMI，用联储区域制造业景气指数作代理
        const p = sPts(title.indexOf('服务') >= 0 ? 'GACDISA066MSFRBNY' : 'GACDFSA066MSFRBPHI');
        const a = valAt(p, dmy, dm), b = valAt(p, pmy, pm);
        return [a, b, isNum(a) && isNum(b) ? rv2(a - b) : null, 'pp'];
      }
      if (title.indexOf('FOMC利率决议') >= 0) {
        const p = sPts('DFEDTARU'), key = ymdLocal(rel);
        const v = lastLEQ(p, key);
        let prev = null;
        p.forEach((pt) => { if (pt[0] <= key && isNum(pt[1]) && (!isNum(v) || Math.abs(pt[1] - v) > .01)) prev = pt[1]; });
        return [v, prev, isNum(v) && isNum(prev) ? rv2(v - prev) : null, 'pp'];
      }
      return [null, null, null, null];  // SEP / 纪要 / 财新PMI / 出口：无免费公开数值序列
    }

    /* 海外周历（ForexFactory）预测值回填：中文事件 ↔ 英文事件标题 */
    const FF_RULES = [
      [/核心CPI.*同比|核心CPI年率/, /Core CPI y\/y/i, false],
      [/核心CPI.*环比|核心CPI月率/, /Core CPI m\/m/i, false],
      [/CPI.*同比|CPI年率/, /(?<!Core )\bCPI y\/y\b/i, false, /克里夫兰|纽约联储|芝加哥联储/],
      [/CPI.*环比|CPI月率/, /(?<!Core )\bCPI m\/m\b/i, false, /克里夫兰|纽约联储|芝加哥联储/],
      [/联邦基金利率|利率目标/, /Federal Funds Rate/i, false],
      [/FOMC利率决议/, /FOMC Statement/i, false],
      [/非农就业/, /Nonfarm Payrolls/i, false],
      [/失业率/, /Unemployment Rate/i, false],
      [/初请失业金/, /Initial Jobless Claims/i, false],
      [/ISM制造业/, /ISM Manufacturing PMI/i, false],
      [/ISM服务业/, /ISM Services PMI/i, false],
      [/JOLTS|职位空缺/, /JOLTS Job Openings/i, false],
      [/零售销售环比/, /Retail Sales m\/m/i, false],
      [/密歇根.*信心/, /Michigan Consumer Sentiment/i, false],
      [/核心PCE/, /Core PCE Price Index y\/y/i, false],
      [/PCE物价同比/, /PCE Price Index y\/y/i, false],
      [/PPI.*同比|PPI年率/, /(?:Producer Price Index )?PPI y\/y/i, false],
      [/中国.*官方制造业PMI/, /Official Manufacturing PMI/i, true],
      [/中国.*CPI同比/, /(?<!Core )\bCPI y\/y\b/i, true],
      [/中国.*M2同比/, /M2 Money Supply/i, true],
    ];
    function applyFF(evs, ff) {
      const list = (ff && ff.events) || [];
      if (!list.length) return 0;
      let n = 0;
      evs.forEach((e) => {
        if (isNum(e.fcst)) return;
        const country = e.region === '中国' ? 'CNY' : 'USD';
        const near = list.filter((f) => f.country === country &&
          Math.abs((Date.parse(f.date) - Date.parse(e.date)) / 864e5) <= 2);
        if (!near.length) return;
        for (const r of FF_RULES) {
          if ((!!r[2]) !== (country === 'CNY')) continue;
          if (r[3] && r[3].test(e.title || '')) continue;
          if (!r[0].test(e.title || '')) continue;
          const hit = near.find((f) => r[1].test(f.title || '') && isNum(f.forecast));
          if (!hit) continue;
          e.fcst = hit.forecast;
          if (!isNum(e.former) && isNum(hit.previous)) e.former = hit.previous;
          e.note = ((e.note || '') + ' · 预测来自 ForexFactory 海外周历').trim();
          n++;
          break;
        }
      });
      return n;
    }

  function ruledCal(startS, endS, withPub) {
    const out = [];
    const add = (t, region, star, title, note, dedup, vals) => {
      const ds = ymdLocal(t);
      if (ds < startS || ds > endS) return;
      // vals = [cur(数据期值), prev(上期), mom(环比), momU('%'|'pp'|'万'), yoy(可选，缺省同比类标题取 cur)]
      const mom = vals && isNum(vals[2]) ? { v: vals[2], u: vals[3] || 'pp' } : null;
      const yoy = vals && isNum(vals[4]) ? { v: vals[4], u: '%' }
        : (vals && isNum(vals[0]) && /同比|年率/.test(title)) ? { v: vals[0], u: '%' } : null;
      // 发布时间已过且数据可得（含实时抓取）→ 也显示公布值（事件恰在今天/快照滞后时仍能更新）
      const passed = t.getTime() <= Date.now();
      out.push({ date: ds, time: p2c(t.getHours()) + ':' + p2c(t.getMinutes()),
        region, star, title, former: rv2(vals ? vals[1] : null),
        pub: (withPub || passed) && vals && isNum(vals[0]) ? rv2(vals[0]) : null,
        mom, yoy, rule: true, note, dedup });
    };
    const sy = +startS.slice(0, 4), sm = +startS.slice(5, 7);
    const ey = +endS.slice(0, 4), em = +endS.slice(5, 7);
    for (let y = sy; y <= ey; y++) {
      for (let m = 1; m <= 12; m++) {
        if ((y < sy || (y === sy && m < sm)) || (y > ey || (y === ey && m > em))) continue;
        const dm = m === 1 ? 12 : m - 1, dmy = m === 1 ? y - 1 : y;
        // ---- 美国 ----
        for (let th = 1; th <= 31; th++) {
          if (!calValid(y, m, th)) break;
          if (new Date(y, m - 1, th).getDay() === 3) {  // 周三 EIA
            const rel = th + (usHoliday(y, m, th) ? 1 : 0);
            const dt = etToBj(y, m, rel, 10, 30);
            add(dt, '美国', 2, '美国EIA商业原油库存周变化(万桶)',
              '周度例行 · 每周三 10:30 美东 · EIA 官网历史表', ['库存周变化|EIA商业原油库存'], calVals('美国EIA商业原油库存周变化(万桶)', dt));
          } else if (new Date(y, m - 1, th).getDay() === 4) {  // 周四初请
            const rel = th + (usHoliday(y, m, th) ? 1 : 0);
            add(etToBj(y, m, rel, 8, 30), '美国', 2, '美国初请失业金人数(万人)',
              '周度例行 · 每周四 8:30 美东', ['初请'],
              calVals('美国初请失业金人数(万人)', new Date(y, m - 1, rel, 8, 30)));
          }
        }
        let ff = firstWD(y, m, 5);   // JS getDay: 周五 = 5
        if (usHoliday(y, m, ff)) ff += 7;
        (function () {
          const rel = etToBj(y, m, ff, 8, 30);
          add(rel, '美国', 3, '美国' + dm + '月非农就业人数变动(万人)', '每月第一个周五 8:30 美东 · 就业报告', ['非农'], calVals('美国11月非农就业人数变动(万人)', rel));
          add(rel, '美国', 3, '美国' + dm + '月失业率(%)', '与非农同场发布', ['失业率'], calVals('美国11月失业率(%)', rel));
          const cpi = etToBj(y, m, 12, 8, 30);
          add(cpi, '美国', 3, '美国' + dm + '月CPI同比(%)', '预计日期 · 以 BLS 排期为准', ['CPI(同比|年率)'], calVals('美国11月CPI同比(%)', cpi));
          add(cpi, '美国', 2, '美国' + dm + '月核心CPI同比(%)', '预计日期 · 与 CPI 同场', ['核心CPI'], calVals('美国11月核心CPI同比(%)', cpi));
          const ppi = etToBj(y, m, 13, 8, 30);
          add(ppi, '美国', 2, '美国' + dm + '月PPI同比(%)', '预计日期 · 通常在 CPI 次日', ['PPI(同比|年率)'], calVals('美国11月PPI同比(%)', ppi));
          const ret = etToBj(y, m, 16, 8, 30);
          add(ret, '美国', 2, '美国' + dm + '月零售销售环比(%)', '预计日期 · 月中发布', ['零售'], calVals('美国11月零售销售环比(%)', ret));
          const pce = etToBj(y, m, 26, 8, 30);
          add(pce, '美国', 3, '美国' + dm + '月PCE物价同比(%)', '预计日期 · 月末个人收支报告', ['PCE物价'], calVals('美国11月PCE物价同比(%)', pce));
          add(pce, '美国', 2, '美国' + dm + '月核心PCE物价同比(%)', '预计日期 · 美联储通胀锚', ['核心PCE'], calVals('美国11月核心PCE物价同比(%)', pce));
          const d1 = nthBday(y, m, 1, true), d3 = nthBday(y, m, 3, true);
          const tMfg = new Date(d1.getFullYear(), d1.getMonth(), d1.getDate(), 22, 0);
          const tSvc = new Date(d3.getFullYear(), d3.getMonth(), d3.getDate(), 22, 0);
          add(tMfg, '美国', 2, '美国' + dm + '月ISM制造业PMI', '第 1 个工作日 10:00 美东 · 联储区域景气代理', ['ISM'], calVals('美国ISM制造业PMI', tMfg));
          add(tSvc, '美国', 2, '美国' + dm + '月ISM服务业PMI', '第 3 个工作日 10:00 美东 · 联储区域景气代理', ['ISM'], calVals('美国ISM服务业PMI', tSvc));
          add(tMfg, '美国', 2, '美国' + dm + '月JOLTS职位空缺(万人)', '预计日期 · 领先非农 1-2 个月', ['JOLTS|职位空缺'], calVals('美国JOLTS职位空缺(万人)', tMfg));
          add(etToBj(y, m, firstWD(y, m, 5) + 7, 10, 0), '美国', 2, '美国' + m + '月密歇根大学消费者信心初值', '第 2 个周五 10:00 美东', ['密歇根'], calVals('美国12月密歇根大学消费者信心初值', new Date(y, m - 1, firstWD(y, m, 5) + 7, 22, 0)));
        })();
        if (m === 1 || m === 4 || m === 7 || m === 10) {
          const q = { 1: '四季度', 4: '一季度', 7: '二季度', 10: '三季度' }[m];
          add(etToBj(y, m, 28, 8, 30), '美国', 3, '美国' + (m === 1 ? y - 1 : y) + '年' + q + '实际GDP年化季率(初值)(%)', '预计日期 · BEA 三轮发布中的第一轮', ['GDP']);
        }
        // ---- 指数调整：每个指数单独成行，「调整日（公布名单）」与「生效日（实施）」分开显示 ----
        idxReviewsOfMonth(y, m).forEach((r) => {
          const dd = r.idx.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          add(new Date(r.adj[0], r.adj[1] - 1, r.adj[2], r.tAdj[0], r.tAdj[1]), r.region, 1,
            r.idx + ' · 调整日：公布调整名单', '调整日 · ' + r.mech + '（' + r.cycle + '）', [dd]);
          add(new Date(r.eff[0], r.eff[1] - 1, r.eff[2], r.tEff[0], r.tEff[1]), r.region, r.star,
            r.idx + ' · 生效日：调整正式实施', '生效日 · ' + r.effNote + '（' + r.cycle + '）', [dd]);
        });
        // ---- 中国 ----
        const lb = lastBday(y, m);
        add(new Date(lb.getFullYear(), lb.getMonth(), lb.getDate(), 9, 30), '中国', 3, '中国' + m + '月官方制造业PMI', '每月最后一个工作日 9:30 · 统计局', ['制造业PMI'], calVals('中国' + m + '月官方制造业PMI', new Date(y, m - 1, 1, 9, 30)));
        add(new Date(lb.getFullYear(), lb.getMonth(), lb.getDate(), 9, 30), '中国', 2, '中国' + m + '月非制造业PMI', '与制造业 PMI 同场', ['非制造业PMI'], calVals('中国' + m + '月非制造业PMI', new Date(y, m - 1, 1, 9, 30)));
        const nb = nextBday(y, m, 1, false, true);
        const dCx = new Date(nb.getFullYear(), nb.getMonth(), nb.getDate(), 9, 45);
        add(dCx, '中国', 2, '中国' + m + '月财新制造业PMI', '第 1 个工作日 9:45 · 财新/标普', ['财新'], calVals('中国财新制造业PMI', dCx));
        const t7 = nextBday(y, m, 7, false, true);
        const dExp = new Date(t7.getFullYear(), t7.getMonth(), t7.getDate(), 10, 0);
        add(dExp, '中国', 2, '中国' + dm + '月出口金额同比(%)', '预计日期 · 海关总署', ['出口|进口|贸易'], calVals('中国出口金额同比(%)', dExp));
        const t9 = nextBday(y, m, 9, false, true);
        add(new Date(t9.getFullYear(), t9.getMonth(), t9.getDate(), 9, 30), '中国', 3, '中国' + dm + '月CPI同比(%)', '预计日期 · 统计局', ['CPI(同比|年率)'], calVals('中国' + dm + '月CPI同比(%)', new Date(y, m - 1, 1, 9, 30)));
        add(new Date(t9.getFullYear(), t9.getMonth(), t9.getDate(), 9, 30), '中国', 3, '中国' + dm + '月PPI同比(%)', '与 CPI 同场发布', ['PPI(同比|年率)'], calVals('中国' + dm + '月PPI同比(%)', new Date(y, m - 1, 1, 9, 30)));
        const t11 = nextBday(y, m, 11, false, true);
        const dSrf = new Date(t11.getFullYear(), t11.getMonth(), t11.getDate(), 10, 0);
        add(dSrf, '中国', 3, '中国' + dm + '月社会融资规模增量(亿元)', '预计日期 · 央行金融统计数据，实际发布不定时', ['社会融资|社融'], calVals('中国社会融资规模增量(亿元)', dSrf));
        add(dSrf, '中国', 2, '中国' + dm + '月M2同比(%)', '与社融同场', ['M2'], calVals('中国' + dm + '月M2同比(%)', dSrf));
        add(dSrf, '中国', 2, '中国' + dm + '月新增人民币贷款(亿元)', '与社融同场', ['贷款'], calVals('中国新增人民币贷款(亿元)', dSrf));
        const t15 = nextBday(y, m, 15, false, true);
        add(new Date(t15.getFullYear(), t15.getMonth(), t15.getDate(), 10, 0), '中国', 2, '中国' + dm + '月工业增加值同比(%)', '预计日期 · 统计局经济运行数据', ['工业增加值'], calVals('中国' + dm + '月工业增加值同比(%)', new Date(y, m - 1, 1, 10, 0)));
        add(new Date(t15.getFullYear(), t15.getMonth(), t15.getDate(), 10, 0), '中国', 2, '中国' + dm + '月社会消费品零售同比(%)', '与工业增加值同场', ['社会消费品|社零'], calVals('中国' + dm + '月社会消费品零售同比(%)', new Date(y, m - 1, 1, 10, 0)));
        const lp = nextBday(y, m, 20, false, true);
        add(new Date(lp.getFullYear(), lp.getMonth(), lp.getDate(), 9, 30), '中国', 3, '中国' + m + '月LPR报价(1Y/5Y)(%)', '每月 20 日（节假日顺延）9:30', ['LPR'], calVals('中国' + m + '月LPR报价(1Y/5Y)(%)', new Date(lp.getFullYear(), lp.getMonth(), 1, 9, 30)));
        if (m === 1 || m === 4 || m === 7 || m === 10) {
          const q = { 1: '四季度', 4: '一季度', 7: '二季度', 10: '三季度' }[m];
          const gy = m === 1 ? y - 1 : y;  // 1 月发布上年四季度数据
          const tg = nextBday(y, m, 17, false, true);
          add(new Date(tg.getFullYear(), tg.getMonth(), tg.getDate(), 10, 0), '中国', 3, '中国' + gy + '年' + q + 'GDP同比(%)', '预计日期 · 统计局季度发布', ['GDP'], calVals('中国' + gy + '年' + q + 'GDP同比(%)', new Date(y, m - 1, 1, 10, 0)));
        }
      }
    }
    // FOMC 决议 / SEP / 纪要（官方固定日程）
    [['2026-01-28', 0], ['2026-03-18', 1], ['2026-04-29', 0], ['2026-06-17', 1],
     ['2026-07-29', 0], ['2026-09-16', 1], ['2026-10-28', 0], ['2026-12-09', 1],
     // 2027 日程来自美联储官网 fomccalendars.htm（8 次，SEP 在 3/6/9/11 月；以官方公告为准）
     ['2027-01-27', 0], ['2027-03-17', 1], ['2027-04-28', 0], ['2027-06-09', 1],
     ['2027-07-28', 0], ['2027-09-15', 1], ['2027-10-27', 0], ['2027-11-17', 1]].forEach((it) => {
      const p = it[0].split('-').map(Number);
      const dtF = etToBj(p[0], p[1], p[2], 14, 0);
      add(dtF, '美国', 3, '美国FOMC利率决议', '官方日程 · 声明 14:00 美东（北京次日凌晨）', ['FOMC|联邦基金利率'], calVals('美国FOMC利率决议', dtF));
      if (it[1]) add(etToBj(p[0], p[1], p[2], 14, 0), '美国', 2, '美国FOMC经济预测摘要(SEP)', '与决议同场（季度会议发布点阵图）', ['SEP|预测摘要']);
      let mins = new Date(p[0], p[1] - 1, p[2]); mins.setDate(mins.getDate() + 21);
      while (mins.getDay() !== 3) mins.setDate(mins.getDate() + 1);
      add(etToBj(mins.getFullYear(), mins.getMonth() + 1, mins.getDate(), 14, 0), '美国', 2, '美国FOMC会议纪要', '决议后三周三的 14:00 美东', ['纪要']);
    });
    return out;
  }

  function renderCalendar() {
    const cal = (S.data && S.data.calendar) || {};
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const winS = ymdLocal(today), winE = ymdLocal(new Date(today.getTime() + 33 * 864e5));
    // 未来 = 百度快照(仅今天起) + 实时推算的规则事件（去重）
    const baidu = (cal.events || []).filter((e) => e.date >= winS);
    const ruled = ruledCal(winS, winE, false);
    const idx = {};
    baidu.forEach((e) => { const k = e.date + e.region; (idx[k] = idx[k] || []).push(e.title || ''); });
    const evs = baidu.concat(ruled.filter((r) =>
      !r.dedup.some((p) => (idx[r.date + r.region] || []).some((t) => t.match(new RegExp(p))))));
    evs.sort((a, b) => a.date.localeCompare(b.date) || b.star - a.star || (a.time || '').localeCompare(b.time || ''));
    // 过去一月（规则事件 + 从自有官方序列回填公布值）
    const pastS = ymdLocal(new Date(today.getTime() - 30 * 864e5));
    const pastE = ymdLocal(new Date(today.getTime() - 864e5));
    const past = ruledCal(pastS, pastE, true)
      .filter((e) => e.star >= 2)
      .sort((a, b) => b.date.localeCompare(a.date) || b.star - a.star);
    // 海外周历（ForexFactory）预测 / 前值回填：快照 fcst 缺失时填入一致预期
    const ffN = applyFF(evs, cal.ff) + applyFF(past, cal.ff);
    CAL.win = { start: winS, end: winE };

    $('#calStats').innerHTML = calStats({ events: evs, window: CAL.win, updated: cal.updated });
    $('#calMeta').textContent = '快照 ' + (cal.updated || '—') + ' · 未来 ' + evs.length + ' 个 · 回顾 ' + past.length +
      ' 个 · 海外预测回填 ' + ffN + ' 个（规则事件按今天实时推算）';

    let list = evs.filter((e) => CAL.region === 'all' || e.region === CAL.region);
    if (CAL.sort === 'star') list = list.slice().sort((a, b) => (b.star - a.star) || a.date.localeCompare(b.date));

    if (!list.length) {
      $('#calTable').innerHTML = '<tbody><tr><td class="mut" style="padding:20px">暂无日历数据，请点击「刷新日历」重算</td></tr></tbody>';
    } else {
      // 按日期分组
      const rows = [];
      let lastDate = null;
      list.forEach((e) => {
        if (CAL.sort === 'date' && e.date !== lastDate) {
          lastDate = e.date;
          const hi = evs.filter((x) => x.date === e.date && x.star >= 2).length;
          rows.push('<tr><td colspan="9" style="background:var(--bg2);font-weight:700;font-size:11.5px;letter-spacing:.5px;padding:7px 12px">' +
            esc(e.date) + ' · ' + hi + ' 个 ★★ 以上事件</td></tr>');
        }
        rows.push(calRow(e));
      });
      $('#calTable').innerHTML = '<thead><tr><th>时间</th><th>地区</th><th>事件</th><th>重要</th>' +
        '<th class="num">上期</th><th class="num">预测</th><th class="num">公布</th>' +
        '<th class="num">环比</th><th class="num">同比</th></tr></thead><tbody>' + rows.join('') + '</tbody>';
    }
    // 过去一月表
    const plist = past.filter((e) => CAL.region === 'all' || e.region === CAL.region);
    const v1 = (v, dec) => (isNum(v) ? nf(v, dec === undefined ? 2 : dec) : '<span class="mut">—</span>');
    const prow = (e) => '<tr' + (e.star === 3 ? ' style="background:rgba(200,50,43,.045)"' : '') + '>' +
      '<td class="mut" style="white-space:nowrap">' + esc(e.date.slice(5)) + ' ' + esc(e.time || '') + '</td>' +
      '<td>' + regTag(e.region) + '</td>' +
      '<td><b style="font-size:12.5px">' + esc(e.title) + '</b>' +
      (e.note ? '<div class="sub2" style="text-transform:none;letter-spacing:0">' + esc(e.note) + '</div>' : '') + '</td>' +
      '<td class="mut" style="white-space:nowrap">' + '★'.repeat(e.star) + '<span class="mut">' + '☆'.repeat(3 - e.star) + '</span></td>' +
      '<td class="num">' + v1(e.former) + '</td>' +
      '<td class="num"><b>' + v1(e.pub) + '</b></td>' +
      '<td class="num">' + gfCell(e.mom) + '</td>' +
      '<td class="num">' + gfCell(e.yoy) + '</td>' +
      '<td class="mut" style="font-size:11.5px">' + (isNum(e.pub) ? '' :
        (/调整|生效|检讨|再平衡/.test(e.title || '') ? '日程事件' :
          (/FOMC|SEP|纪要|会议|演讲/.test(e.title || '') ? '会议事件' :
            (isNum(e.former) ? '仅前值 · 无公布序列' : '序列未覆盖')))) + '</td></tr>';
    $('#calPastTable').innerHTML = '<thead><tr><th>时间</th><th>地区</th><th>事件</th><th>重要</th>' +
      '<th class="num">上期</th><th class="num">公布</th><th class="num">环比</th><th class="num">同比</th><th>备注</th></tr></thead><tbody>' +
      (plist.length ? plist.map(prow).join('') : '<tr><td colspan="9" class="mut" style="padding:20px">暂无</td></tr>') +
      '</tbody>';
    renderIdxTable(today);
    renderBell();
  }

  /* 分指数速查：每个指数一行，调整日 / 生效日 分列 */
  function idxQuick(today) {
    const list = [];
    const y0 = today.getFullYear();
    [y0 - 1, y0, y0 + 1].forEach((y) => { for (let m = 1; m <= 12; m++) idxReviewsOfMonth(y, m).forEach((r) => list.push(r)); });
    const dt = (a) => new Date(a[0], a[1] - 1, a[2]);
    const ymd = (a) => ymdLocal(dt(a));
    const floor = ymdLocal(new Date(today.getTime() - 7 * 864e5));
    const best = {};
    list.forEach((r) => {
      const e = ymd(r.eff);
      if (e < floor) return;
      if (!best[r.idx] || e < ymd(best[r.idx].eff)) best[r.idx] = r;
    });
    return Object.keys(best).map((k) => best[k]).sort((a, b) => ymd(a.eff).localeCompare(ymd(b.eff)));
  }

  function renderIdxTable(today) {
    const el = $('#calIdxTable');
    if (!el) return;
    const ymd = (a) => ymdLocal(new Date(a[0], a[1] - 1, a[2]));
    const rows = idxQuick(today).filter((r) => CAL.region === 'all' || r.region === CAL.region);
    if (!rows.length) {
      el.innerHTML = '<tbody><tr><td class="mut" style="padding:18px">当前筛选下暂无指数调整安排</td></tr></tbody>';
      return;
    }
    const trs = rows.map((r) => {
      const e = new Date(r.eff[0], r.eff[1] - 1, r.eff[2]);
      const dd = Math.round((e - today) / 864e5);
      const cnt = dd > 0 ? '还有 ' + dd + ' 天' : dd === 0 ? '<b class="up">今天生效</b>' : '已生效 ' + (-dd) + ' 天';
      return '<tr' + (dd >= 0 && dd <= 7 ? ' style="background:rgba(200,50,43,.045)"' : '') + '>' +
        '<td style="white-space:nowrap;text-align:left"><b>' + ymd(r.eff) + '</b></td>' +
        '<td class="mut" style="white-space:nowrap;text-align:left">' + cnt + '</td>' +
        '<td style="text-align:left"><b style="font-size:12.5px">' + esc(r.idx) + '</b></td>' +
        '<td style="text-align:left">' + regTag(r.region) + '</td>' +
        '<td class="mut" style="white-space:nowrap;text-align:left">' + ymd(r.adj) + '</td>' +
        '<td class="mut" style="white-space:nowrap;font-size:11.5px;text-align:left">' + esc(r.cycle) + '</td>' +
        '<td class="mut" style="font-size:11.5px;line-height:1.6;min-width:260px;text-align:left">' + esc(r.mech) + '</td></tr>';
    });
    const ths = ['生效日', '倒计时', '指数', '地区', '调整(公布)日', '周期', '实施机制']
      .map((t) => '<th style="text-align:left">' + t + '</th>').join('');
    el.innerHTML = '<thead><tr>' + ths + '</tr></thead><tbody>' + trs.join('') + '</tbody>';
  }

  /* ---------- 页头提醒铃铛：未来一周重要日程 ---------- */
  function bellEvents() {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const s = ymdLocal(today), e = ymdLocal(new Date(today.getTime() + 6 * 864e5));
    const out = ruledCal(s, e, false).filter((x) => x.star >= 2).map((x) => ({
      date: x.date, time: x.time, region: x.region, title: x.title, star: x.star,
      note: x.note || '', kind: '宏观'
    }));
    const y0 = today.getFullYear();
    [y0 - 1, y0, y0 + 1].forEach((y) => {
      for (let m = 1; m <= 12; m++) idxReviewsOfMonth(y, m).forEach((r) => {
        [[r.adj, r.tAdj, '调整日：公布调整名单'], [r.eff, r.tEff, '生效日：调整正式实施']].forEach((it) => {
          const ds = ymdLocal(new Date(it[0][0], it[0][1] - 1, it[0][2]));
          if (ds < s || ds > e) return;
          out.push({ date: ds, time: p2c(it[1][0]) + ':' + p2c(it[1][1]), region: r.region,
            title: r.idx + ' · ' + it[2], star: r.star, note: r.cycle, kind: '指数' });
        });
      });
    });
    out.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || b.star - a.star);
    return out;
  }

  function renderBell() {
    const dot = $('#mcBellDot'); if (!dot) return;
    const evs = bellEvents();
    CAL.bell = evs;
    dot.textContent = evs.length > 99 ? '99+' : String(evs.length);
    dot.style.display = evs.length ? 'block' : 'none';
  }

  function drawBell() {
    const host = $('#mcPanel'); if (!host) return;
    const evs = CAL.bell || bellEvents();
    const t = ymdLocal(new Date());
    const byDay = {};
    evs.forEach((x) => { (byDay[x.date] = byDay[x.date] || []).push(x); });
    const days = Object.keys(byDay).sort();
    let html = '<h2>&#128276; 未来一周重要日程</h2>' +
      '<p class="sub">未来 7 天中国 / 美国宏观数据，以及全球主要指数调整与生效时间。今日事件高亮，共 <b>' +
      evs.length + '</b> 个重要事件。</p>';
    if (!days.length) html += '<div class="mc-note">未来 7 天暂无重要日程。</div>';
    days.forEach((d) => {
      const isToday = d === t;
      const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(d + 'T12:00:00').getDay()];
      html += '<div class="mc-day' + (isToday ? ' today' : '') + '"><div class="hd">' +
        esc(d.slice(5)) + ' ' + wd + (isToday ? ' · 今日' : '') + '</div>';
      byDay[d].forEach((x) => {
        html += '<div class="mc-ev' + (isToday ? ' today' : '') + '">' +
          '<span class="tm">' + esc(x.time || '') + '</span>' +
          '<span class="tt">' + regTag(x.region) + ' ' + esc(x.title) +
          (x.note ? '<span class="sub2">' + esc(x.note) + '</span>' : '') + '</span>' +
          '<span class="st">' + '★'.repeat(x.star) + '</span></div>';
      });
      html += '</div>';
    });
    html += '<div class="mc-note">指数日程按各指数公司公开检讨规则推算（富时 / MSCI 公告日记「预计」，以官方公告为准）。' +
      '点日历页可查看全部事件与分指数速查表。</div>';
    host.innerHTML = html;
  }

  function bindBell() {
    const bell = $('#mcBell'), drawer = $('#mcDrawer');
    if (!bell || !drawer) return;
    bell.addEventListener('click', () => { drawBell(); drawer.classList.add('mask'); });
    $('#mcMask').addEventListener('click', () => drawer.classList.remove('mask'));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') drawer.classList.remove('mask'); });
  }

  function bindCalendar() {
    $('#calRegion').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      $$('#calRegion .chip').forEach((x) => x.classList.toggle('on', x === b));
      CAL.region = b.dataset.r;
      renderCalendar();
    });
    $('#calSort').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      $$('#calSort .chip').forEach((x) => x.classList.toggle('on', x === b));
      CAL.sort = b.dataset.s;
      renderCalendar();
    });
    $('#calRefresh').addEventListener('click', async () => {
      const btn = $('#calRefresh'); btn.classList.add('spin'); btn.disabled = true;
      try {
        const before = S.data && S.data.calendar && S.data.calendar.updated;
        const [snapOk, freshN] = await Promise.all([
          loadData(true).then(() => true).catch(() => false),   // 快照（其他页面数据）
          fetchFreshCN()                                        // 实时已公布读数（CPI/PPI/PMI，含环比）
        ]);
        renderCalendar();  // 只重渲染日历页（规则事件按今天实时推算 + 实时公布值）
        const after = S.data && S.data.calendar && S.data.calendar.updated;
        const freshTxt = freshN ? '，实时补入 ' + freshN + ' 组已公布读数（CPI/PPI/PMI）' : '';
        toast((snapOk && after !== before ? '日历快照已更新 · ' + after : '日历已按今天重算 · 窗口 ' + CAL.win.start + ' ~ ' + CAL.win.end) + freshTxt);
      } catch (err) { toast('刷新失败：' + err.message); }
      finally { btn.classList.remove('spin'); btn.disabled = false; }
    });
  }

  /* ---------- 环境速览（中国 / 美国页顶部） ---------- */
  function envSummaries() {
    const c = ctx();
    const li = (t, v) => '<li><b>' + t + '</b>' + v + '</li>';
    /* 中国 */
    if ($('#cnEnv')) {
      const issues = [];
      if ((c.cnPpi || 0) < 0) issues.push('<b>工业品通缩</b>：PPI ' + nf(c.cnPpi, 1) + '%，企业盈利的名义增速被压制，实际利率被动偏高——这是当前中国定价的第一矛盾。');
      if ((c.cnM1M2 || 0) < 0) issues.push('<b>资金活化不足</b>：M1−M2 ' + nf(c.cnM1M2, 1) + 'pp，资金沉淀在定期与理财，宽货币向宽信用的传导尚未完成。');
      if ((c.cnPmi || 50) < 50) issues.push('<b>生产端收缩</b>：制造业 PMI ' + nf(c.cnPmi, 1) + ' 在荣枯线下，政策预期比基本面更重要。');
      if ((c.cnSpread || 0) < -250) issues.push('<b>外资约束</b>：中美 10Y 利差 ' + bpS(c.cnSpread) + ' 深度倒挂，外资持有人民币资产的利差补偿要求高，弹性集中在港股。');
      if ((c.cnSrf3m || 0) < 0) issues.push('<b>信用脉冲回落</b>：社融 3 月增量 ' + nf(c.cnSrf3m, 2) + ' 万亿，融资需求偏弱，指数级行情需要外生驱动。');
      if (!issues.length) issues.push('主要矛盾缓解：增长、通胀、信用读数未触发典型问题阈值，关注数据边际变化。');
      $('#cnEnv').innerHTML = '<div style="display:flex;align-items:baseline;gap:10px"><h3 style="margin:0">当前宏观环境</h3>' +
        '<span class="tag line">客观速览 · 读数驱动</span></div>' +
        '<div class="grid g2" style="margin-top:10px;gap:14px"><ul style="margin:0;padding-left:16px;font-size:12.5px;line-height:1.9;color:var(--ink2)">' +
        li('增长：', 'GDP 同比 <b>' + nf(c.cnGdp, 1) + '%</b>，制造业 PMI <b>' + nf(c.cnPmi, 1) + '</b>（非制造业 ' + nf(c.cnPmiN, 1) + '），工业增加值 ' + nf(c.cnIp, 1) + '%，社零 ' + nf(c.cnRetail, 1) + '%') +
        li('通胀：', 'CPI 同比 <b>' + nf(c.cnCpi, 1) + '%</b>，PPI 同比 <b>' + nf(c.cnPpi, 1) + '%</b>，CPI−PPI 剪刀差 ' + nf(c.cnCpiPpi, 1) + 'pp') +
        li('信用与货币：', '社融 12M 滚动 <b>' + nf(c.cnSrf, 2) + ' 万亿</b>（3 月脉冲 ' + sign(c.cnSrf3m) + nf(c.cnSrf3m, 2) + '），M1 ' + nf(c.cnM1, 1) + '% / M2 ' + nf(c.cnM2, 1) + '%') +
        li('政策与外部：', 'LPR 1Y <b>' + nf(c.lpr1, 2) + '%</b> / 5Y ' + nf(c.lpr5, 2) + '%，中债 10Y ' + nf(c.cn10, 2) + '%，中美利差 ' + bpS(c.cnSpread) + '，USDCNY ' + nf(c.cny, 4)) +
        '</ul><ul style="margin:0;padding-left:16px;font-size:12.5px;line-height:1.9;color:var(--ink2)">' +
        '<li style="list-style:none;margin-left:-16px;font-weight:700;color:var(--ink)">当前面临的问题</li>' +
        issues.map((x) => '<li>' + x + '</li>').join('') + '</ul></div>';
    }
    /* 美国 */
    if ($('#usEnv')) {
      const issues = [];
      if ((c.corePce || 0) > 2.5) issues.push('<b>通胀黏性</b>：核心 PCE ' + nf(c.corePce, 2) + '% 仍在目标上方，「通胀已解决」的叙事不成立，限制长端下行空间与降息节奏。');
      if ((c.dReal || 0) > 0) issues.push('<b>贴现率压力</b>：10Y 实际利率 ' + nf(c.real10, 2) + '%（20 日 ' + bpS(c.dReal) + '）仍处高位，长久期资产估值受压。');
      if ((c.dHy || 0) > 0) issues.push('<b>信用边际收紧</b>：HY OAS 20 日走阔 ' + bpS(c.dHy) + '，风险预算在收缩，股市的领先预警。');
      if ((c.unrate || 0) > 4.2) issues.push('<b>就业走弱</b>：失业率 ' + nf(c.unrate, 1) + '%、非农 3M 均值偏弱，衰退交易随时可能被数据点燃。');
      if ((c.curve || 0) > 50) issues.push('<b>期限溢价抬升</b>：10Y−2Y ' + bpS(c.curve) + '，长端在定价财政与供给，熊陡对成长股不友好。');
      if (!issues.length) issues.push('主要矛盾缓解：增长、通胀、信用读数未触发典型问题阈值，关注数据边际变化。');
      $('#usEnv').innerHTML = '<div style="display:flex;align-items:baseline;gap:10px"><h3 style="margin:0">当前宏观环境</h3>' +
        '<span class="tag line">客观速览 · 读数驱动</span></div>' +
        '<div class="grid g2" style="margin-top:10px;gap:14px"><ul style="margin:0;padding-left:16px;font-size:12.5px;line-height:1.9;color:var(--ink2)">' +
        li('增长与就业：', '实际 GDP 环比折年 <b>' + nf(c.gdp, 1) + '%</b>，非农月增 ' + nf(c.pay, 0) + 'k，失业率 <b>' + nf(c.unrate, 1) + '%</b>，WEI ' + nf(c.wei, 2) + '%') +
        li('通胀：', '核心 PCE <b>' + nf(c.corePce, 2) + '%</b>，核心 CPI ' + nf(c.coreCpi, 2) + '%，10Y 盈亏平衡 ' + nf(c.be10, 2) + '%，5Y5Y 远期 ' + nf(c.fwd, 2) + '%') +
        li('政策与流动性：', 'EFFR <b>' + nf(c.effr, 2) + '%</b>，SOFR−IORB ' + bpS(c.sofrIorb) + '，净流动性 ' + nf(c.nl, 2) + ' 万亿（4 周 ' + sign(c.nl4w) + nf(c.nl4w, 2) + '），曲线 10-2 ' + bpS(c.curve)) +
        li('信用：', 'HY OAS <b>' + nf(c.hy * 100, 0) + 'bp</b>（20 日 ' + bpS(c.dHy) + '），IG ' + nf(c.ig * 100, 0) + 'bp，NFCI ' + nf(c.nfci, 2)) +
        '</ul><ul style="margin:0;padding-left:16px;font-size:12.5px;line-height:1.9;color:var(--ink2)">' +
        '<li style="list-style:none;margin-left:-16px;font-weight:700;color:var(--ink)">当前面临的问题</li>' +
        issues.map((x) => '<li>' + x + '</li>').join('') + '</ul></div>';
    }
  }

  /* ---------- 数据页 ---------- */
  const stTagCls = { ok: 'up', proxy: 'gold', gap: '' };
  function stTag(s) { return '<span class="tag ' + stTagCls[s] + '">' + (s === 'ok' ? '已接入' : s === 'proxy' ? '代理' : '缺口') + '</span>'; }
  function dRow(freq, name, val, chg, why, state, note) {
    return '<tr><td class="mut" style="white-space:nowrap;font-size:11px">' + freq + '</td>' +
      '<td><b style="font-size:12.5px">' + esc(name) + '</b>' + (note ? '<div class="sub2" style="text-transform:none;letter-spacing:0">' + esc(note) + '</div>' : '') + '</td>' +
      '<td class="num" style="white-space:nowrap">' + (val || '<span class="mut">—</span>') + '</td>' +
      '<td class="num" style="white-space:nowrap">' + (chg || '<span class="mut">—</span>') + '</td>' +
      '<td class="mut" style="font-size:11.5px;line-height:1.6;min-width:220px">' + esc(why) + '</td>' +
      '<td style="white-space:nowrap">' + stTag(state) + '</td></tr>';
  }
  function dGroup(label) {
    return '<tr><td colspan="6" style="background:var(--bg2);font-weight:700;font-size:11.5px;letter-spacing:.5px;padding:7px 12px">' + label + '</td></tr>';
  }

  function stockRows(c) {
    const V = equityViews(c);
    const mg20 = sfld('cn', 'CN_MARGIN', 'chg20');
    const rows = [];
    const R = (...a) => rows.push(dRow(...a));
    R('每日', '中美主要股指成交额 / 换手率', null, null,
      '成交额是增量资金入场的确认信号；换手率历史分位是情绪温度计，极端换手往往出现在阶段顶底', 'gap', '腾讯行情含成交量字段，接入前不参与信号');
    R('每日', '两融余额变化', nf(slast('cn', 'CN_MARGIN'), 0) + ' 亿',
      '20 日 ' + sign(mg20) + nf(mg20, 0) + ' 亿 · 60 日 ' + sign(V.mg60) + nf(V.mg60, 0) + ' 亿',
      '杠杆资金快速进场 = 情绪过热、波动放大；骤降 = 强平去杠杆，对应急跌阶段', 'ok');
    R('每日', '北向 / 南向流向', null, null,
      '外资流向是 A/H 定价的边际变量，北向骤出常领先指数破位', 'gap', '北向 2024-08 起交易所停止实时披露；南向可由港交所日报跟踪');
    (function () {
      const p = SPts('us', 'VIXCLS', 22);
      const d = p.length > 21 ? p[p.length - 1][1] - p[0][1] : null;
      R('每日', 'VIX / MOVE 跨资产波动率', 'VIX ' + nf(last('VIXCLS'), 2) + ' · MOVE ' + nf(c.move, 1),
        'VIX 20日 ' + sign(d) + nf(d, 1),
        'VIX 高位 = 权益风偏收缩；MOVE（已实时接入）是债市恐慌指数，破 100 警示跨资产去杠杆', 'ok');
    })();
    R('每日', '美股市场广度 (RSP/SPY) 与半导体 (SOX)',
      'RSP/SPY ' + nf(c.rspSpy.last, 3) + ' · SOX ' + nf(c.sox.last, 0),
      'RSP/SPY 20日 ' + pctS(c.rspSpy.r20, 1) + ' · SOX ' + pctS(c.sox.r20, 1),
      '广度领先指数：RSP/SPY 下行代表权重抱团脆弱；SOX 是全球 AI 与硬件资本开支周期晴雨表', 'ok');
    R('每日', 'USDCNH 与中美利差', 'USDCNY ' + nf(c.cny, 4), '利差 20 日 ' + bpS(c.cnSpread20),
      '汇率与利差约束外资风险预算：利差收窄 + 人民币企稳 = 外资回流窗口（港股弹性最大）', 'ok');
    R('每月', '中国三驾马车（出口 / 固投 / 社零）与一线房价',
      '出口 ' + pctS(c.cnExports, 1) + ' · 固投 ' + pctS(c.cnFai, 1) + ' · 一线房 ' + pctS(c.cnHouseYoy, 1),
      '月度顺差 $' + nf(c.cnTradeBal, 1) + 'B',
      '直接量化中国「外热内冷」结构分化与地产价格周期磨底进度', 'ok');
    R('每季', '美联储 SLOOS 信贷标准 / 萨姆规则 / 企业利润',
      'SLOOS ' + pctS(c.sloos, 1) + ' · 萨姆 ' + nf(c.sahm, 2) + 'pp · 利润 ' + pctS(c.corpProfitYoy, 1),
      '库销比 ' + nf(c.isratio, 2) + ' · 财政赤字 ' + pctS(c.deficitGdp, 1),
      '领先 NBER 衰退与信用违约 3–4 个季度，补齐传统美林时钟缺失的信用/库存/财政维度', 'ok');
    R('每周', '盈利修正广度', null, null, '上修家数占比是盈利周期最直接的读数，领先 EPS 一至两个月', 'gap');
    R('每周', 'EPFR 全球资金流向', null, null, '全球基金在中美权益的配置变化，外资回流的先行确认', 'gap');
    R('每周', '对冲基金杠杆报告', null, null, 'GS PB 杠杆等高频杠杆数据，拥挤去化阶段波动放大', 'gap');
    R('每周', 'AH 溢价', null, null, '溢价走阔 = A 股情绪相对更贵，收敛常由 H 股补涨驱动；是两地配置的比价锚', 'gap', '恒生 AH 溢价指数可从恒指公司官网获取，待接入');
    (function () {
      const dp = D('core_pce_yoy'), cp = D('cpi_yoy');
      R('每月', 'CPI / PPI / PCE',
        '美核心 PCE ' + nf(c.corePce, 2) + '% · 中 CPI ' + nf(c.cnCpi, 1) + '% / PPI ' + nf(c.cnPpi, 1) + '%',
        '美核心 PCE 前值 ' + (dp ? nf(dp.prev, 2) + '%' : '—'),
        '通胀决定政策空间：PPI 通缩利好中债久期；美通胀黏性压制成长股估值', 'ok');
    })();
    R('每月', '社融 / M1 / M2', '社融 12M ' + nf(c.cnSrf, 2) + ' 万亿 · M1−M2 ' + nf(c.cnM1M2, 1) + 'pp',
      'M1−M2 前值 ' + nf(c.cnM1M2Prev, 1) + 'pp',
      '中国资产最重要的领先指标组合：社融拐点领先盈利 1–2 个季度，M1−M2 领先风险偏好', 'ok');
    R('每月', '非农 / JOLTS', '非农月增 ' + nf(c.pay, 0) + 'k · JOLTS ' + nf(last('JTSJOL'), 0) + 'k',
      '非农前值 ' + nf(c.payPrev, 0) + 'k',
      '就业决定美联储路径：走弱 = 久期与黄金受益；过强 = 降息预期收敛', 'ok');
    (function () {
      R('每月', 'PMI（中美）', '中国制造业 ' + nf(c.cnPmi, 1) + ' · 费城联储 ' + nf(last('GACDFSA066MSFRBPHI'), 1),
        '中国 3M 均值 ' + nf(c.cnPmi3, 1),
        '环比扩散指数，50 为荣枯线；美国 ISM 不再免费，用地区联储景气替代', 'proxy', 'ISM 自 2016 年起不免费开放');
    })();
    R('每月', '工业企业利润', null, null, '盈利周期的月度确认，与社融脉冲互相验证', 'gap', 'AKShare 有免费接口，待接入');
    R('每月', '仓位拥挤度复核', null, null, '基金仓位 / 融资买入占比分位，拥挤交易是回撤的放大器', 'gap');
    R('每季', '财报季 beat rate / guidance', null, null, '超预期比例与指引方向决定盈利因子的有效性', 'gap');
    R('每季', '基金持仓', null, null, '公募重仓集中度是拥挤度与反弹弹性的来源', 'gap');
    R('每季', 'GDP', '中 ' + nf(c.cnGdp, 1) + '% · 美（环比折年）' + nf(c.gdp, 1) + '%', null,
      '增长的根本锚，决定利率中枢与盈利趋势', 'ok');
    (function () {
      const xxr = relMom('cn', 'CN_XXDP', 21), nxr = relMom('us', 'US_NDXSPX', 21);
      R('每季', '风格因子归因（代理）',
        '创业板/沪深300 20 日 ' + pctS(xxr, 1) + ' · 纳指/标普 20 日 ' + pctS(nxr, 1),
        null, '用大小盘与成长/宽基相对强弱代理风格轮动的方向', 'proxy', '完整多因子归因需要收益分解数据');
    })();
    R('事件', 'FOMC / 政治局会议 / 中央经济工作会议', 'FOMC 见日历页 ★★★', null,
      '政策事件决定利率与风偏的方向性跳变；国内会议无固定日程，需手动跟踪', 'proxy', '日历页含预测值；国内会议日程手动维护');
    R('事件', '关税与出口管制', null, null, '直接影响出口链盈利与供应链溢价，事件驱动型重定价', 'gap', '手动跟踪');
    R('事件', '指数调仓（沪深300 / 标普）', null, null, '调仓日的被动资金流会造成尾盘异动与相关股跳空', 'gap', '指数公司公告手动跟踪');
    R('事件', '重大解禁', null, null, '解禁市值 / 流通市值比高的个股，事件前出现折价与缩量', 'gap');
    return rows;
  }

  function bondRows(c) {
    const BV = bondViews(c);
    const rows = [];
    const R = (...a) => rows.push(dRow(...a));
    (function () {
      const off = (BV.dr7 != null && c.lpr1 != null) ? (BV.dr7 - c.lpr1) * 100 : null;
      R('每日', 'DR007 / SOFR vs 政策利率偏离',
        'DR007 ' + nf(BV.dr7, 2) + '% vs LPR ' + nf(c.lpr1, 2) + '% · SOFR−IORB ' + bpS(c.sofrIorb),
        'DR007 − LPR ' + bpS(off),
        '资金利率低于政策锚 = 银间流动性充裕，carry 支撑短端；回购利差转正 = 准备金稀缺的早期信号', 'ok');
    })();
    R('每日', '国债期货基差', null, null, '基差走阔 = 套保盘拥挤或交割压力，是现券情绪的影子指标', 'gap', 'T 系列 / CME 无免费历史');
    R('每日', 'MOVE 指数（债市波动率）', isNum(c.move) ? nf(c.move, 1) : null,
      (function () { const m = BSer('us', 'US_MOVE'); return m && isNum(m.chg20) ? '20日 ' + sign(m.chg20) + nf(m.chg20, 1) : null; })(),
      '债市波动率决定久期策略的执行成本与做市商存货风险；>100 警戒', isNum(c.move) ? 'ok' : 'gap');
    R('每日', '中美 10Y 利差', bpS(c.cnSpread), '20 日 ' + bpS(c.cnSpread20),
      '人民币资产的外部贴现率：深度倒挂约束外资买债与股票估值', 'ok');
    R('每日', 'USDCNH', 'USDCNY ' + nf(c.cny, 4), '20 日 ' + pctS(c.cny20, 2),
      '汇率贬值压力 = 中债的外部约束（外资要求更高补偿）；企稳 = 境外增持窗口', 'ok');
    R('每周', 'NCD 净融资', null, null, '1Y NCD 利率与净融资是银行负债端压力的高频读数，领先存单利率与短端', 'gap');
    (function () {
      const aucs = (S.data.bond || {}).auctions || [];
      const notes = aucs.filter((a) => a.type !== 'Bill');
      const avg = notes.length ? (notes.slice(0, 12).reduce((x, a) => x + a.btc, 0) / Math.min(12, notes.length)) : null;
      R('每周', '国债拍卖结果', notes.length ? 'Note/Bond BTC ' + nf(avg, 2) + ' · 拍卖 ' + aucs.length + ' 次（近3月）' : null, null,
        'bid-to-cover < 2.4 = 需求偏弱，尾部连续走高是供给压力的早期信号', 'ok');
    })();
    R('每周', 'CFTC 仓位', null, null, '期货非商业净多头是趋势拥挤度与反向信号的来源', 'gap');
    R('每周', '理财 / 债基申赎估算', null, null, '赎回负反馈是信用债流动性冲击的主通道（2022-11 复盘）', 'gap', 'NCD 价格与破净率可作代理，待接入');
    (function () {
      const dp = D('core_pce_yoy');
      R('每月', 'CPI / PPI / PCE', '美核心 PCE ' + nf(c.corePce, 2) + '% · 中 PPI ' + nf(c.cnPpi, 1) + '%',
        '美核心 PCE 前值 ' + (dp ? nf(dp.prev, 2) + '%' : '—'),
        '通胀路径决定政策空间：PPI 通缩 = 中国久期顺风；美通胀黏性 = 美债久期逆风', 'ok');
    })();
    R('每月', '社融 / 信贷', '社融 12M ' + nf(c.cnSrf, 2) + ' 万亿（3 月脉冲 ' + sign(c.cnSrf3m) + nf(c.cnSrf3m, 2) + '）', null,
      '宽信用启动 = 久期逆风 + 信用利差压缩；信用停滞 = 资金淤积银行间', 'ok');
    R('每月', '非农 / JOLTS', '非农月增 ' + nf(c.pay, 0) + 'k · JOLTS ' + nf(last('JTSJOL'), 0) + 'k', '前值 ' + nf(c.payPrev, 0) + 'k',
      '就业决定美联储路径，进而决定美债短端与曲线形态', 'ok');
    (function () {
      R('每月', 'PMI（中美）', '中国制造业 ' + nf(c.cnPmi, 1) + ' · 费城联储 ' + nf(last('GACDFSA066MSFRBPHI'), 1), null,
        '增长动能的最早月度读数；美国用地区联储替代 ISM', 'proxy', 'ISM 不再免费开放');
    })();
    (function () {
      const tic = (S.data.bond || {}).tic || {};
      const cnV = tic['中国'] && tic['中国'].vals;
      R('每月', '外资托管变动', cnV ? '中国大陆持美债 ' + nf(cnV[0], 0) + ' 十亿美元（TIC）' : null,
        cnV && cnV[1] ? '环比 ' + sign(cnV[0] - cnV[1]) + nf(Math.abs(cnV[0] - cnV[1]), 1) : null,
        '外资边际减持会给长端供给压力；中债托管明细（中债登 / 上清所）暂未接入', 'proxy', 'TIC 滞后约 2 周');
    })();
    R('每季', 'GDP', '中 ' + nf(c.cnGdp, 1) + '% · 美（环比折年）' + nf(c.gdp, 1) + '%', null,
      '决定政策利率中枢与再融资规模', 'ok');
    R('每季', '再融资声明（Refunding）', null, null, '发行结构与增量的公告日是长端供给重定价的事件窗口', 'gap', 'Treasury 官网手动跟踪');
    R('每季', '货政报告（央行 / 美联储）', null, null, '措辞变化（如「资金空转」「更加注重利率风险」）是政策转向的最早文本信号', 'gap', '手动跟踪');
    R('每季', 'LDI / 险资久期变化', null, null, '负债端久期扩张会放大长端波动（英国 2022-09 LDI 危机复盘）', 'gap');
    R('事件', 'FOMC', '日历页 ★★★（含点阵图 / 发布会）', null, '利率路径重定价的核心事件，会前降杠杆', 'proxy');
    R('事件', '政治局会议 / 中央经济工作会议', null, null, '国内政策基调的最高频确认，决定宽信用预期的方向', 'gap', '无固定发布日程，手动跟踪');
    R('事件', '债务上限', null, null, 'X-date 临近 = TGA 消耗（短端流动性宽松）+ 重启后供给冲击', 'gap', '手动跟踪');
    R('事件', '重大供给公告', null, null, '增发 / 新券种公告直接抬升期限溢价', 'gap', '手动跟踪');
    return rows;
  }

  function renderData() {
    if (!S.data) return;
    const c = ctx();
    const tbl = (rows) => '<thead><tr><th>频率</th><th>指标</th><th class="num">最新读数</th><th class="num">变化</th><th>对资产定价的含义</th><th>状态</th></tr></thead><tbody>' +
      rows.join('') + '</tbody>';
    if ($('#stkDataTable')) $('#stkDataTable').innerHTML = tbl(stockRows(c));
    if ($('#bndDataTable')) $('#bndDataTable').innerHTML = tbl(bondRows(c));

    /* 观点（与债券 / 股票页同一规则引擎） */
    const EV = equityViews(c);
    const BV = bondViews(c);
    if ($('#stkDataView')) {
      $('#stkDataView').innerHTML =
        bondVerdictCard('中国 · 股票观点', 'CN Equity Call', EV.cnLines, EV.cnFoot) + ' ' +
        bondVerdictCard('美国 · 股票观点', 'US Equity Call', EV.usLines, EV.usFoot);
    }
    if ($('#bndDataView')) {
      $('#bndDataView').innerHTML =
        bondVerdictCard('中国 · 债券观点', 'CN Duration Call', BV.cnLines, BV.cnFoot) + ' ' +
        bondVerdictCard('美国 · 债券观点', 'US Duration Call', BV.usLines, BV.usFoot);
    }

    /* 边际变化的影响 */
    if ($('#stkDataChg')) {
      const mg20 = sfld('cn', 'CN_MARGIN', 'chg20');
      const m1d = isNum(c.cnM1M2) && isNum(c.cnM1M2Prev) ? c.cnM1M2 - c.cnM1M2Prev : null;
      const items = [
        isNum(m1d) ? '<b>M1−M2 剪刀差环比 ' + sign(m1d) + nf(m1d, 1) + 'pp</b>（前值 ' + nf(c.cnM1M2Prev, 1) + '）→ ' +
          (m1d > 0 ? '资金活化在边际改善，A 股风险偏好的领先变量往上，小盘与成长弹性先受益。' : '资金继续沉淀，风偏修复缺乏货币面支撑，红利与短债的相对优势延续。') : null,
        (c.cnSrf3m != null) ? '<b>社融 3 月脉冲 ' + sign(c.cnSrf3m) + nf(c.cnSrf3m, 2) + ' 万亿</b> → ' +
          (c.cnSrf3m > 0 ? '信用扩张验证中，盈利预期上调的概率上升，顺周期与银行占优。' : '信用收缩，指数级行情缺乏盈利驱动，久期与红利占优。') : null,
        isNum(mg20) ? '<b>两融余额 20 日 ' + sign(mg20) + nf(mg20, 0) + ' 亿</b> → ' +
          (mg20 > 800 ? '杠杆资金加速进场，情绪偏热：弹性仓波动放大，注意涨停潮后的均值回归。' : mg20 > 0 ? '杠杆温和回升，情绪修复但未过热。' : '杠杆在收缩，情绪出清中——历史上急跌后的底部区域多伴随该特征。') : null,
        '<b>A股风险溢价 ' + nf(EV.cnErp, 2) + '%（10 年 ' + nf(EV.cnErpQ, 0) + '% 分位）</b> → ' +
          (EV.cnErpQ < 30 ? '股债性价比处于历史舒适区，分位再往下是加仓 A 股的高胜率区间。' : EV.cnErpQ > 70 ? '股票相对债券已不便宜，边际买入的资金要求更高的盈利证据。' : '中性区间，方向由信用脉冲决定。'),
        '<b>美股风险溢价 ' + nf(EV.erpUs, 2) + '%（10 年 ' + nf(EV.erpQ, 0) + '% 分位）</b> → ' +
          (EV.erpUs < 0 ? '盈利收益率低于无风险利率：安全垫为负，任何盈利下修都会直接打击估值，控制回撤优先于追收益。' : '溢价尚为正，估值靠增长消化，实际利率的方向是关键变量。'),
        '<b>纳指/标普 20 日 ' + pctS(EV.ndxRel, 1) + '，实际利率 20 日 ' + bpS(c.dReal) + '</b> → ' +
          ((EV.ndxRel > 0) === (c.dReal < 0) ? '相对强弱与贴现率方向自洽，成长/宽基的配比可维持。' : '相对强弱与贴现率方向背离，说明风格由盈利或拥挤度驱动——此状态不可持续，提前调仓。')
      ].filter(Boolean);
      $('#stkDataChg').innerHTML = '<ul style="margin:6px 0 0;padding-left:16px;font-size:12.5px;line-height:1.95;color:var(--ink2)">' +
        items.map((x) => '<li>' + x + '</li>').join('') + '</ul>';
    }
    if ($('#bndDataChg')) {
      const off = (BV.dr7 != null && c.lpr1 != null) ? (BV.dr7 - c.lpr1) * 100 : null;
      const items = [
        '<b>中债 10Y 20 日 ' + bpS(c.cn10Chg20) + '</b> → ' +
          ((c.cn10Chg20 || 0) < 0 ? '国内贴现率下行，久期策略产生资本利得，成长股与高股息同时受益。' : '长端在给政策转向或供给定价，久期策略防守，信用债优于利率债。'),
        isNum(off) ? '<b>DR007 − LPR = ' + bpS(off) + '</b> → ' +
          (off < -60 ? '资金利率显著低于政策锚，银行间淤积，短端 carry 稳定、加杠杆套息的空间大。' : off > 0 ? '资金面贴住或紧于政策锚，宽松有边界，短端防守为主。' : '资金面中性，曲线策略看脉冲数据。') : null,
        '<b>中美利差 20 日 ' + bpS(c.cnSpread20) + '</b> → ' +
          ((c.cnSpread20 || 0) > 0 ? '倒挂收窄：外资买债与股票的约束同时缓解，汇率企稳形成双击窗口。' : '倒挂加深：外资要求更高补偿，人民币资产整体承压，港股弹性最大也最敏感。'),
        isNum(BV.gauge20) ? '<b>流动性水位计 20 日 ' + sign(BV.gauge20) + nf(BV.gauge20, 2) + ' 万亿</b> → ' +
          (BV.gauge20 > 0 ? '准备金水位回升，回购与国债市场无压力，久期策略的融资成本稳定。' : '水位在消耗，若逼近 3 万亿需警惕 2019-09 / 2023-03 式的流动性事件传导到长端。') : null,
        '<b>市场定价缺口 ' + nf(BV.gap, 2) + 'pp</b> → ' +
          (BV.gap < -0.15 ? '市场定价未来宽松：若通胀继续回落则兑现，久期有资本利得期权；若数据反弹则有回吐风险。' : BV.gap > 0.15 ? '市场定价紧缩：久期风险大于收益，浮息与短端占优。' : '定价与政策一致，久期方向跟随数据增量。'),
        '<b>HY OAS 20 日 ' + bpS(c.dHy) + '</b> → ' +
          ((c.dHy || 0) > 0 ? '信用利差走阔：信用债先于利率债定价风险，投资级优先、下沉暂停。' : '信用环境友好，利差仍有压缩空间，但收窄至历史低分位后应兑现而非加仓。')
      ].filter(Boolean);
      $('#bndDataChg').innerHTML = '<ul style="margin:6px 0 0;padding-left:16px;font-size:12.5px;line-height:1.95;color:var(--ink2)">' +
        items.map((x) => '<li>' + x + '</li>').join('') + '</ul>';
    }
  }

  function bindData() {
    const btn = $('#dataRefresh');
    if (!btn) return;
    btn.addEventListener('click', async () => {
      btn.classList.add('busy'); btn.disabled = true;
    const _t = btn.querySelector('span') || btn; const _old = _t.textContent; _t.textContent = '更新中…';
      try {
        const before = S.data && S.data.updated_utc;
        await loadData(true);
        if (S.data.updated_utc !== before) { renderAll(); toast('数据已更新 · ' + S.data.updated_cn); }
        else toast('已是最新快照 · ' + (S.data.updated_cn || ''));
      } catch (err) { toast('刷新失败：' + err.message); }
      finally { btn.classList.remove('busy'); btn.disabled = false; _t.textContent = _old || '更新'; }
    });
  }

  /* =========================================================================
     INSTITUTIONAL CYCLE & MULTI-ASSET ALLOCATION ENGINE (周期 · 配置 & 信用 · 周期)
     ========================================================================= */
  function drawQuadClock(el, trail, usCur, cnCur, opts) {
    if (!el) return;
    const o = opts || {};
    const Wq = 440, Hq = o.h || 280, PAD = 28;
    const cx = Wq / 2, cy = Hq / 2;
    const rx = (Wq / 2 - PAD), ry = (Hq / 2 - PAD);
    // x = inflation (-1..+1), y = growth (-1..+1 -> up)
    const px = (inf) => cx + clamp(inf, -1, 1) * rx * 0.88;
    const py = (gro) => cy - clamp(gro, -1, 1) * ry * 0.88;

    let s = '<svg viewBox="0 0 ' + Wq + ' ' + Hq + '" style="width:100%;max-width:' + (o.maxW || 520) + 'px;height:auto;display:block;margin:0 auto" xmlns="http://www.w3.org/2000/svg">';
    // Quadrant backgrounds
    s += '<rect x="1" y="1" width="' + (cx - 1) + '" height="' + (cy - 1) + '" fill="rgba(43,95,138,.06)" rx="6"/>';
    s += '<rect x="' + cx + '" y="1" width="' + (cx - 1) + '" height="' + (cy - 1) + '" fill="rgba(200,50,43,.06)" rx="6"/>';
    s += '<rect x="1" y="' + cy + '" width="' + (cx - 1) + '" height="' + (cy - 1) + '" fill="rgba(31,138,95,.06)" rx="6"/>';
    s += '<rect x="' + cx + '" y="' + cy + '" width="' + (cx - 1) + '" height="' + (cy - 1) + '" fill="rgba(169,129,47,.07)" rx="6"/>';
    s += '<rect x="1" y="1" width="' + (Wq - 2) + '" height="' + (Hq - 2) + '" fill="none" stroke="var(--line)" rx="8"/>';
    // Axes
    s += '<line x1="8" y1="' + cy + '" x2="' + (Wq - 8) + '" y2="' + cy + '" stroke="var(--line)" stroke-width="1.2"/>';
    s += '<line x1="' + cx + '" y1="8" x2="' + cx + '" y2="' + (Hq - 8) + '" stroke="var(--line)" stroke-width="1.2"/>';
    // Quadrant labels
    s += '<text x="12" y="19" font-size="10.5" font-weight="700" fill="var(--blue)">复苏 · 增长↑通胀↓</text>';
    s += '<text x="' + (Wq - 12) + '" y="19" text-anchor="end" font-size="10.5" font-weight="700" fill="var(--up)">过热 · 增长↑通胀↑</text>';
    s += '<text x="12" y="' + (Hq - 10) + '" font-size="10.5" font-weight="700" fill="var(--down)">衰退 · 增长↓通胀↓</text>';
    s += '<text x="' + (Wq - 12) + '" y="' + (Hq - 10) + '" text-anchor="end" font-size="10.5" font-weight="700" fill="var(--gold)">滞胀 · 增长↓通胀↑</text>';

    function drawTrail(pts, cur, col, tag) {
      const arr = (pts || []).filter((p) => isNum(p[1]) && isNum(p[2]));
      if (arr.length > 1) {
        const d = arr.map((p, i) => (i ? 'L' : 'M') + px(p[2]).toFixed(1) + ' ' + py(p[1]).toFixed(1)).join(' ');
        s += '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="1.8" stroke-dasharray="3 2.5" opacity=".68"/>';
        // Start point (12M ago)
        const p0 = arr[0];
        s += '<circle cx="' + px(p0[2]).toFixed(1) + '" cy="' + py(p0[1]).toFixed(1) + '" r="3.2" fill="var(--panel)" stroke="' + col + '" stroke-width="1.6"/>';
        s += '<text x="' + (px(p0[2]) + 5).toFixed(1) + '" y="' + (py(p0[1]) - 4).toFixed(1) + '" font-size="8.5" fill="var(--ink4)" font-family="var(--mono)">' + esc(p0[0].slice(2)) + '</text>';
        // Intermediate dots
        for (let i = 1; i < arr.length - 1; i += 2) {
          s += '<circle cx="' + px(arr[i][2]).toFixed(1) + '" cy="' + py(arr[i][1]).toFixed(1) + '" r="2" fill="' + col + '" opacity=".45"/>';
        }
      }
      const cg = arr.length ? arr[arr.length - 1][1] : (cur ? cur[0] : 0);
      const ci = arr.length ? arr[arr.length - 1][2] : (cur ? cur[1] : 0);
      const x = px(ci), y = py(cg);
      s += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="9" fill="' + col + '" opacity=".14"/>';
      s += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="5.5" fill="' + col + '" stroke="#fff" stroke-width="1.8"/>';
      const anchor = x > Wq * 0.72 ? 'end' : 'start';
      const dx = x > Wq * 0.72 ? -10 : 10;
      s += '<text x="' + (x + dx).toFixed(1) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="' + anchor + '" font-size="11" font-weight="700" fill="' + col + '">' + esc(tag) + '</text>';
    }

    drawTrail(trail && trail.us, usCur, '#c8322b', '美国 (当前)');
    drawTrail(trail && trail.cn, cnCur, '#a9812f', '中国 (当前)');
    s += '</svg>';
    el.innerHTML = s;
  }

  function computeCyclePillars(c) {
    const avg = (arr) => {
      const xs = arr.filter(isNum);
      return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0;
    };
    const sc = (val, mid, span) => isNum(val) ? clamp((val - mid) / span * 100, -100, 100) : null;

    // ---- 美国四维（-100..+100） ----
    const usGrowth = avg([
      sc(c.gdp, 2.0, 2.2),
      sc(c.wei, 1.5, 2.0),
      sc(c.cfnai, 0.0, 0.55),
      sc(c.pay, 110, 140),
      isNum(c.sahm) ? clamp((0.25 - c.sahm) / 0.45 * 100, -100, 100) : null,
      sc(c.capexYoy, 2.0, 6.0),
      sc(c.indproYoy, 1.0, 4.0)
    ]);
    const usInfl = avg([
      sc(c.corePce, 2.2, 1.2),
      sc(c.coreCpi, 2.4, 1.2),
      sc(c.cpi, 2.3, 1.5),
      sc(D('ppi_yoy') && D('ppi_yoy').last, 2.0, 3.0),
      sc(c.be10, 2.2, 0.5),
      sc(c.fwd, 2.25, 0.45)
    ]);
    const usCredit = avg([
      isNum(c.sloos) ? clamp(-c.sloos / 30 * 100, -100, 100) : null, // 正=收紧=负分
      isNum(c.hy) ? clamp((4.2 - c.hy) / 1.5 * 100, -100, 100) : null,
      isNum(c.dHy) ? clamp(-c.dHy / 60 * 100, -100, 100) : null,
      sc(c.bankCreditYoy, 3.5, 4.5),
      isNum(c.ccDelinq) ? clamp((2.8 - c.ccDelinq) / 1.2 * 100, -100, 100) : null,
      sc(c.corpProfitYoy, 4.0, 12.0)
    ]);
    const liqBuf = blast('us', 'US_LIQ_GAUGE');
    const usLiq = avg([
      sc(c.nl4w, 0.0, 0.25),
      isNum(liqBuf) ? clamp((liqBuf - 3.1) / 0.7 * 100, -100, 100) : null,
      isNum(c.sofrIorb) ? clamp(-c.sofrIorb / 10 * 100, -100, 100) : null,
      isNum(c.move) ? clamp((105 - c.move) / 35 * 100, -100, 100) : null,
      isNum(c.real10) ? clamp((1.6 - c.real10) / 1.4 * 100, -100, 100) : null,
      isNum(c.tp10) ? clamp((0.45 - c.tp10) / 0.7 * 100, -100, 100) : null
    ]);

    // ---- 中国四维（-100..+100） ----
    const cnGrowth = avg([
      sc(c.cnGdp, 4.8, 1.2),
      sc(c.cnPmi, 50.0, 1.5),
      sc(c.cnIp, 5.0, 2.5),
      sc(c.cnRetail, 4.5, 4.0),
      sc(c.cnFai, 3.0, 8.0),
      sc(c.cnExports, 6.0, 16.0)
    ]);
    const cnInfl = avg([
      sc(c.cnCpi, 1.2, 1.5),
      sc(c.cnPpi, 0.5, 3.5)
    ]);
    const cnCredit = avg([
      sc(c.cnSrf3m, 0.0, 1.2),
      sc(c.cnSrfYoy, 0.0, 12.0),
      sc(c.cnM1M2, 0.0, 4.5),
      sc(c.cnHouseYoy, 0.0, 5.0)
    ]);
    const cnLiq = avg([
      isNum(c.cn10) ? clamp((2.3 - c.cn10) / 0.9 * 100, -100, 100) : null, // 低利率=国内流动性宽
      isNum(c.cn10Chg20) ? clamp(-c.cn10Chg20 / 18 * 100, -100, 100) : null,
      isNum(c.cnSpread) ? clamp((c.cnSpread + 200) / 180 * 100, -100, 100) : null,
      sc(c.cnSpread20, 0, 25),
      sc(c.cnTradeBal, 60, 50)
    ]);

    // 周期定性标签
    let usStage = '周期过渡期';
    if (usGrowth >= 15 && usInfl >= 35) usStage = usCredit < 0 || usLiq < -15 ? '过热后期 · 滞胀边缘（高通胀 + 紧流动性）' : '过热扩张期（增长韧性 + 再通胀）';
    else if (usGrowth >= 15 && usInfl < 15) usStage = '金发姑娘复苏期（增长稳健 + 通胀受控）';
    else if (usGrowth < 0 && usInfl >= 25) usStage = '类滞胀承压期（增长放缓 + 通胀粘性）';
    else if (usGrowth < -10 && usInfl < 10) usStage = '衰退交易期（增长通胀双下行）';
    else if (usInfl >= 30) usStage = '二次通胀紧缩期（通胀粘性限制宽松）';

    let cnStage = '结构分化期';
    const extHotIntCold = (c.cnExports || 0) > 10 && ((c.cnRetail || 0) < 3 || (c.cnFai || 0) < 0);
    if (extHotIntCold && (c.cnPpi || 0) > 2) cnStage = '外热内冷 + 上游涨价（出口强劲 / 内需与信用磨底）';
    else if (extHotIntCold) cnStage = '外热内冷分化期（出口支撑 / 地产消费偏弱）';
    else if (cnGrowth >= 15 && cnCredit >= 10) cnStage = '宽信用复苏期（信用与景气共振）';
    else if (cnGrowth < 0 && cnInfl < 0) cnStage = '内需通缩磨底期（宽货币等待宽信用）';
    else if (cnCredit < -15) cnStage = '信用收敛 + 极低利率期（资产荒延续）';

    return {
      us: { growth: usGrowth, infl: usInfl, credit: usCredit, liq: usLiq, stage: usStage },
      cn: { growth: cnGrowth, infl: cnInfl, credit: cnCredit, liq: cnLiq, stage: cnStage }
    };
  }

  function computeAllocationModel(c, P) {
    const spx = SSer('us', 'US_SP500') || {};
    const ndx = SSer('us', 'US_NDX') || {};
    const csi = SSer('cn', 'CN_CSI300') || {};
    const chi = SSer('cn', 'CN_CHINEXT') || {};
    const hsi = SSer('cn', 'CN_HSI') || {};
    const erpUs = slast('us', 'US_ERP');
    const erpCn = slast('cn', 'CN_ERP');
    const cmdArr = (S.data && S.data.cmd) || [];
    const goldO = cmdArr.find((x) => x.en === 'Gold') || {};
    const wtiO = cmdArr.find((x) => x.en === 'WTI Crude') || {};
    const cuO = cmdArr.find((x) => x.en === 'Copper') || {};

    const momScore = (r20, r60, gap) => {
      const parts = [];
      if (isNum(r20)) parts.push(clamp(r20 * 7, -100, 100));
      if (isNum(r60)) parts.push(clamp(r60 * 4.5, -100, 100));
      if (isNum(gap)) parts.push(clamp(gap * 5, -100, 100));
      return parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : 0;
    };

    const mk = (bucket, name, sub, bench, cyc, liq, val, mom, thesis, catalyst, invalid) => {
      const cy = Math.round(clamp(cyc, -100, 100));
      const lq = Math.round(clamp(liq, -100, 100));
      const va = Math.round(clamp(val, -100, 100));
      const mo = Math.round(clamp(mom, -100, 100));
      const tot = Math.round(cy * 0.35 + lq * 0.25 + va * 0.20 + mo * 0.20);
      const rating = tot >= 32 ? '强烈超配' : tot >= 12 ? '超配' : tot >= -12 ? '标配' : tot >= -32 ? '低配' : '规避';
      return { bucket, name, sub, bench, cy: cy, lq: lq, va: va, mo: mo, tot: tot, rating: rating, thesis, catalyst, invalid };
    };

    const rows = [
      mk('us_eq', '美股 · 标普500 / 等权宽基', 'S&P 500 / RSP', 12,
        P.us.growth * 0.65 - Math.max(0, P.us.infl - 25) * 0.5 + P.us.credit * 0.45,
        P.us.liq * 0.8 - (c.dHy > 20 ? 35 : 0),
        isNum(erpUs) ? clamp((erpUs - 1.2) * 32, -90, 80) : -30,
        momScore(spx.r20, spx.r60, spx.ma200_gap),
        'GDP/WEI 韧性托底盈利，但核心 PCE ' + nf(c.corePce, 2) + '%、10Y实际利率 ' + nf(c.real10, 2) + '% 且 ERP ' + nf(erpUs, 2) + '% 安全垫薄；HY OAS 20日 ' + bpS(c.dHy),
        '核心通胀回落至 2.5% 下方 + HY OAS 回落收窄',
        '标普跌破 200 日线或 HY OAS 突破 450bp'),

      mk('us_tech', '美股 · 纳指100 / 半导体', 'NDX / SOX', 8,
        P.us.growth * 0.5 + (c.sox && isNum(c.sox.ma200_gap) ? clamp(c.sox.ma200_gap * 3, -50, 70) : 20) - Math.max(0, P.us.infl - 20) * 0.6,
        P.us.liq * 0.7 - (isNum(c.real10) ? clamp((c.real10 - 1.8) * 45, -40, 80) : 0),
        isNum(erpUs) ? clamp((erpUs - 1.8) * 35, -95, 70) : -45,
        momScore(ndx.r20, ndx.r60, ndx.ma200_gap),
        'AI/SOX 资本开支趋势强劲，但长久期成长对 10Y 实际利率 (' + nf(c.real10, 2) + '%) 与高估值高度敏感',
        '10Y 实际利率跌破 2.3% 且 SOX 维持 200 日线上方',
        '10Y 实际利率破 3.0% 或纳指/标普相对强弱破位'),

      mk('cn_eq', 'A 股 · 沪深300 / 红利核心', 'CSI 300 / Dividend', 8,
        P.cn.growth * 0.4 + P.cn.credit * 0.45 + (c.cnExports > 10 ? 22 : 0),
        P.cn.liq * 0.75 + (c.cn10 < 1.8 ? 25 : 0),
        isNum(erpCn) ? clamp((erpCn - 4.0) * 28, -60, 90) : 45,
        momScore(csi.r20, csi.r60, csi.ma200_gap),
        '极低无风险利率（中债10Y ' + nf(c.cn10, 2) + '%）带来高 ERP 安全垫，但社零/固投偏弱与 M1−M2 (' + nf(c.cnM1M2, 1) + 'pp) 制约盈利弹性，结构上红利+出海优于纯内需',
        'M1−M2 剪刀差持续收窄转正 + 财政加码扭转固投/房价',
        '沪深300 跌破 200 日线且出口同比骤降'),

      mk('cn_growth', 'A 股 · 创业板 / 成长弹性', 'ChiNext / STAR', 4,
        P.cn.credit * 0.65 + (c.cnPmi >= 50 ? 20 : -15),
        P.cn.liq * 0.55 + ((c.cnM1M2 || 0) > 0 ? 35 : -25),
        isNum(erpCn) ? clamp((erpCn - 4.5) * 20, -50, 70) : 20,
        momScore(chi.r20, chi.r60, chi.ma200_gap),
        'M1−M2 (' + nf(c.cnM1M2, 1) + 'pp) 仍负、信贷脉冲偏弱，成长弹性更多依赖国内流动性与产业主题而非盈利周期共振',
        '两融连续放量 + M1 同比拐头回升',
        '两融 60 日转负且创业板/沪深300 相对走弱'),

      mk('hk_eq', '港股 · 恒生 / 恒生科技', 'HSI / HSTECH', 8,
        P.cn.growth * 0.4 + P.cn.credit * 0.3 + P.us.growth * 0.2,
        clamp((c.cnSpread + 220) / 140 * 70, -75, 65) + (c.cnSpread20 > 0 ? 20 : -20) + (c.dxy20 < 0 ? 20 : -20),
        65, // 港股估值长期处于全球洼地
        momScore(hsi.r20, hsi.r60, hsi.ma200_gap),
        '离岸流动性受中美10Y利差 (' + bpS(c.cnSpread) + ') 与强美元 (DXY ' + nf(c.dxy, 1) + ') 压制，但低估值 + 强人民币 (USDCNY ' + nf(c.cny, 2) + ') 构成赔率支撑',
        '中美 10Y 利差收窄至 −250bp 以内或美债利率见顶回落',
        '美元指数突破前高叠加中美利差继续走阔'),

      mk('us_bond_long', '美债 · 长久期 (10Y-30Y)', 'UST 10Y / TLT', 10,
        -P.us.growth * 0.45 - P.us.infl * 0.65,
        (c.d10 < -10 ? 30 : c.d10 > 15 ? -35 : 0) + (c.deficitGdp < -5 ? -25 : 0) + (c.move > 100 ? -20 : 0),
        (isNum(c.real10) ? clamp((c.real10 - 1.5) * 40, -60, 80) : 0) + (isNum(c.tp10) ? clamp((c.tp10 - 0.3) * 50, -40, 60) : 0),
        isNum(c.d10) ? clamp(-c.d10 * 2.2, -80, 80) : 0,
        '实际利率 ' + nf(c.real10, 2) + '% 与 ACM 期限溢价 +' + nf(c.tp10, 2) + '% 具备高配置赔率，但核心 PCE ' + nf(c.corePce, 2) + '% 与高财政赤字压制资本利得空间，宜逢高分批配置而非激进追久期',
        '非农/核心 PCE 连续降温确认降息窗口重启',
        '核心 PCE 站上 3.5% 或国债拍卖连续出现大尾部'),

      mk('us_bond_short', '美债 · 短端与 TIPS 通胀保值', 'UST 2Y / TIP', 8,
        P.us.infl * 0.35 + (P.us.growth < 0 ? 35 : 10),
        25 + (c.polGap < -0.2 ? 20 : 0),
        isNum(c.ust2) ? clamp((c.ust2 - 3.0) * 35, -30, 85) : 40,
        isNum(c.d2) ? clamp(-c.d2 * 2, -50, 60) : 15,
        '2Y 收益率 ' + nf(c.ust2, 2) + '% 提供无风险高票息，TIPS 直接锁定 ' + nf(c.real10, 2) + '% 真实收益并免疫二次通胀风险，风险收益比极佳',
        '高息环境下天然享受正 Carry 与通胀保护',
        '美联储突然重启大幅加息周期'),

      mk('cn_bond', '中国 · 利率债久期 (10Y-30Y)', 'CGB 10Y / 30Y', 14,
        -P.cn.credit * 0.55 - (c.cnRetail < 2 ? -25 : 10) - Math.max(0, P.cn.infl - 20) * 0.45,
        P.cn.liq * 0.65 + (c.cn10Chg20 < 0 ? 25 : -20),
        isNum(c.cn10) ? clamp((c.cn10 - 2.0) * 45, -55, 65) : -15,
        isNum(c.cn10Chg20) ? clamp(-c.cn10Chg20 * 3.5, -75, 75) : 10,
        '内需/信贷脉冲偏弱且 M1−M2 负值支撑债牛逻辑，但中债 10Y 已至 ' + nf(c.cn10, 2) + '% 极低绝对位置且 PPI ' + nf(c.cnPpi, 1) + '% 偏高，票息安全垫薄，适合持有中长端但控制追高杠杆',
        '央行降息降准落地或 PPI 回落',
        '中债 10Y 20 日快速反弹 >20bp 或宽财政/地产强刺激落地'),

      mk('gold', '黄金 · 货币对冲与避险', 'COMEX Gold / GLD', 10,
        (P.us.infl > 20 ? 35 : 10) + (c.deficitGdp < -5 ? 30 : 0) + (c.vix > 20 ? 25 : 0),
        (c.dReal < 0 ? 35 : -20) + (c.dxy20 < 0 ? 20 : -15) - (c.real10 > 2.5 ? 15 : 0),
        10,
        momScore(goldO.r20, goldO.r60, isNum(goldO.pos52) ? (goldO.pos52 - 50) * 0.3 : 0),
        '财政赤字高企（' + nf(c.deficitGdp, 1) + '% GDP）+ 再通胀黏性 + VIX ' + nf(c.vix, 1) + ' 驱动货币信用重估，黄金已部分脱钩高实际利率，是当前滞胀/波动环境下的核心底仓',
        '10Y 实际利率见顶回落或地缘/信用风险升温',
        '10Y 实际利率飙升破 3.2% 且财政显著紧缩'),

      mk('cmd', '大宗 · 原油与工业金属(铜)', 'WTI / Copper', 6,
        P.us.growth * 0.35 + P.us.infl * 0.45 + (c.cnExports > 10 ? 25 : 0) + (c.cnPpi > 2 ? 20 : -15),
        (c.dxy20 < 0 ? 25 : -25) + (isNum(c.crack321) && c.crack321 > 25 ? 25 : 0),
        15,
        Math.round((momScore(wtiO.r20, wtiO.r60, null) + momScore(cuO.r20, cuO.r60, null)) / 2),
        '中美工业与 PPI 涨价 + 高裂解价差 ($' + nf(c.crack321, 1) + '/桶) 支撑实物通胀交易，铜受益全球电力/AI需求，原油受强美元与供应博弈牵制',
        'EIA 连续去库 + 美元回落形成供需金融共振',
        '全球制造业同步收缩或美元突破上行'),

      mk('cash', '美元现金与短期流动性', 'USD Cash / T-Bills', 12,
        (P.us.infl > 30 ? 35 : 0) + (c.vix > 22 || c.dHy > 25 ? 35 : 0) + (P.us.credit < -10 ? 20 : 0),
        (c.effr > 4.0 ? 40 : 10) + (c.dxy20 > 0 ? 20 : -15),
        isNum(c.effr) ? clamp((c.effr - 2.5) * 30, -30, 80) : 30,
        isNum(c.dxy20) ? clamp(c.dxy20 * 12, -50, 60) : 10,
        '高波动（VIX ' + nf(c.vix, 1) + '）+ 信用利差走阔（HY ' + bpS(c.dHy) + '）+ 现金高息（EFFR ' + nf(c.effr, 2) + '%）使美元短债/现金成为高胜率的防御期权与等待回调的弹药',
        '高息 Carry 持续累积，等待风险资产估值出清',
        '美联储快速连续降息且风险偏好全面修复')
    ];

    // 将 11 项按得分从战略基准做受控偏离，并严格归一化为 100%
    const rawW = rows.map((r) => Math.max(2, r.bench * (1 + r.tot / 140)));
    const sumW = rawW.reduce((a, b) => a + b, 0);
    let allocSum = 0;
    rows.forEach((r, i) => {
      if (i === rows.length - 1) r.weight = Math.max(0, 100 - allocSum);
      else { r.weight = Math.round(rawW[i] / sumW * 100); allocSum += r.weight; }
      r.active = r.weight - r.bench;
    });
    const sorted = rows.slice().sort((a, b) => b.tot - a.tot);
    return { rows, sorted };
  }

  function renderAlloc() {
    if (!S.data) return;
    const c = ctx();
    const P = computeCyclePillars(c);
    const M = computeAllocationModel(c, P);
    const SHORT = {
      us_eq: '美股宽基', us_tech: '美股科技', cn_eq: 'A股红利', cn_growth: 'A股成长', hk_eq: '港股',
      us_bond_long: '美债长端', us_bond_short: '美债短端/TIPS', cn_bond: '中债利率',
      gold: '黄金', cmd: '原油/铜', cash: '美元现金'
    };
    const topBuy = M.sorted.slice(0, 3);
    const topUnder = M.sorted.slice(-2).reverse();

    // 1. 顶部执行结论横幅（同步写入 总览 #execBanner 与 周期·配置 #allocBanner）
    const bannerHtml =
      '<div class="exec-banner">' +
      '<div class="top"><span class="tag up">中美宏观周期总判断</span>' +
      '<b style="font-size:14px">美国：' + esc(P.us.stage) + ' ｜ 中国：' + esc(P.cn.stage) + '</b>' +
      '<a href="#" data-goto="alloc" style="margin-left:auto;font-size:12px;font-weight:600">查看完整配置矩阵 →</a></div>' +
      '<div class="txt">' +
      '<b>核心结论</b>：美国呈「高粘性通胀（核心PCE ' + nf(c.corePce, 2) + '% / PPI ' + nf(D('ppi_yoy') && D('ppi_yoy').last, 1) + '%）+ 高实际利率（' + nf(c.real10, 2) + '%）+ 信用边际走阔（HY ' + bpS(c.dHy) + '）」，风险资产估值安全垫收窄；' +
      '中国呈「出口强劲（' + pctS(c.cnExports, 1) + '）+ 上游涨价（PPI ' + pctS(c.cnPpi, 1) + '）vs 内需偏弱（社零 ' + pctS(c.cnRetail, 1) + ' / 固投 ' + pctS(c.cnFai, 1) + '）+ 资金沉淀（M1−M2 ' + nf(c.cnM1M2, 1) + 'pp）」。' +
      '跨资产首选<b>' + topBuy.map((x) => (SHORT[x.bucket] || x.name) + '(' + x.rating + ')').join('、') + '</b>，相对谨慎/低配<b>' + topUnder.map((x) => (SHORT[x.bucket] || x.name) + '(' + x.rating + ')').join('、') + '</b>。' +
      '</div>' +
      '<div class="exec-pills">' +
      topBuy.map((x) => '<span class="pill up">▲ ' + esc(SHORT[x.bucket] || x.name) + ' · ' + x.weight + '% (' + (x.active >= 0 ? '+' : '') + x.active + '%)</span>').join('') +
      topUnder.map((x) => '<span class="pill down">▼ ' + esc(SHORT[x.bucket] || x.name) + ' · ' + x.weight + '% (' + (x.active >= 0 ? '+' : '') + x.active + '%)</span>').join('') +
      '</div></div>';
    if ($('#execBanner')) $('#execBanner').innerHTML = bannerHtml;
    if ($('#allocBanner')) $('#allocBanner').innerHTML = bannerHtml.replace('查看完整配置矩阵 →', '进入信用/库存周期深挖 →').replace('data-goto="alloc"', 'data-goto="cycle"');

    // 2. 中美四维周期柱状仪表盘
    const pRow = (label, v, note) => {
      const w = Math.abs(v) / 2;
      const left = v >= 0 ? 50 : 50 - w;
      const col = v >= 15 ? 'var(--up)' : v <= -15 ? 'var(--down)' : '#98a2ad';
      const scCls = v >= 15 ? 'pos' : v <= -15 ? 'neg' : 'neu';
      return '<div class="pillar-row">' +
        '<div><b>' + esc(label) + '</b><div class="sub2">' + esc(note) + '</div></div>' +
        '<div class="pillar-bar"><div class="pillar-fill" style="left:' + left.toFixed(1) + '%;width:' + w.toFixed(1) + '%;background:' + col + '"></div></div>' +
        '<span class="score-pill ' + scCls + '">' + (v > 0 ? '+' : '') + v + '</span></div>';
    };
    const pCard = (title, en, stage, rowsHtml, foot) =>
      '<div class="panel pad"><div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap">' +
      '<h3 style="margin:0">' + title + '</h3><span class="tag line">' + en + '</span>' +
      '<span class="tag up" style="margin-left:auto">' + esc(stage) + '</span></div>' +
      '<div style="margin-top:10px">' + rowsHtml + '</div>' +
      '<div class="note" style="margin-top:10px">' + foot + '</div></div>';

    if ($('#cyclePillars')) {
      $('#cyclePillars').innerHTML =
        pCard('美国 · 四维周期打分', 'US 4-Pillar Cycle', P.us.stage,
          pRow('增长周期', P.us.growth, 'GDP ' + nf(c.gdp, 1) + '% · WEI ' + nf(c.wei, 1) + '% · 萨姆 ' + nf(c.sahm, 2)) +
          pRow('通胀周期', P.us.infl, '核心PCE ' + nf(c.corePce, 2) + '% · BEI ' + nf(c.be10, 2) + '%') +
          pRow('信用与盈利', P.us.credit, 'SLOOS ' + nf(c.sloos, 1) + '% · HY ' + nf(c.hy * 100, 0) + 'bp') +
          pRow('流动性政策', P.us.liq, '实际10Y ' + nf(c.real10, 2) + '% · MOVE ' + nf(c.move, 0)),
          '美国处于<b>增长尚具韧性但通胀高粘性 + 实际利率高压</b>阶段：决定未来 1–2 个季度切换方向的唯一关键变量是「就业/信用是否被 2.7%+ 实际利率压断」。') +
        pCard('中国 · 四维周期打分', 'China 4-Pillar Cycle', P.cn.stage,
          pRow('增长周期', P.cn.growth, 'PMI ' + nf(c.cnPmi, 1) + ' · 出口 ' + pctS(c.cnExports, 0) + ' · 社零 ' + pctS(c.cnRetail, 1)) +
          pRow('通胀周期', P.cn.infl, 'CPI ' + nf(c.cnCpi, 1) + '% · PPI ' + nf(c.cnPpi, 1) + '%') +
          pRow('信用与地产', P.cn.credit, 'M1−M2 ' + nf(c.cnM1M2, 1) + 'pp · 一线房 ' + pctS(c.cnHouseYoy, 1)) +
          pRow('流动性外部', P.cn.liq, '中债10Y ' + nf(c.cn10, 2) + '% · 利差 ' + bpS(c.cnSpread)),
          '中国处于<b>外需强劲对冲内需磨底</b>的典型分化期：利率已处历史极低位，A股/港股从防御转向进攻需要「M1−M2 转正 + 一线房价企稳 + 财政宽信用」三者确认。');
    }

    // 3. 12 个月象限轨迹大图
    const Q = quadrant(c);
    drawQuadClock($('#allocClockSvg'), (S.data && S.data.quad_trail) || {}, [Q.gd, Q.idir], [cnGrowthDir(c), cnInflDir(c)], { h: 310, maxW: 540 });

    // 4. 模型组合权重条
    const COLORS = {
      us_eq: '#2b5f8a', us_tech: '#4f83b8', cn_eq: '#c8322b', cn_growth: '#e36a63', hk_eq: '#d98324',
      us_bond_long: '#1f8a5f', us_bond_short: '#49a882', cn_bond: '#2f7d7a',
      gold: '#a9812f', cmd: '#7a5fb8', cash: '#8894a0'
    };
    const eqW = M.rows.filter((r) => ['us_eq', 'us_tech', 'cn_eq', 'cn_growth', 'hk_eq'].indexOf(r.bucket) >= 0).reduce((a, b) => a + b.weight, 0);
    const bdW = M.rows.filter((r) => ['us_bond_long', 'us_bond_short', 'cn_bond'].indexOf(r.bucket) >= 0).reduce((a, b) => a + b.weight, 0);
    const alW = M.rows.filter((r) => ['gold', 'cmd'].indexOf(r.bucket) >= 0).reduce((a, b) => a + b.weight, 0);
    const caW = M.rows.filter((r) => r.bucket === 'cash').reduce((a, b) => a + b.weight, 0);
    if ($('#portRegimeTag')) $('#portRegimeTag').textContent = '股 ' + eqW + '% · 债 ' + bdW + '% · 金/商品 ' + alW + '% · 现金 ' + caW + '%';
    if ($('#allocWeightBar')) {
      $('#allocWeightBar').innerHTML =
        '<div class="wbar">' + M.rows.map((r) => '<span title="' + esc(r.name + ' ' + r.weight + '%') + '" style="width:' + r.weight + '%;background:' + COLORS[r.bucket] + '"></span>').join('') + '</div>' +
        '<div class="wleg">' + M.rows.map((r) => '<span><i style="background:' + COLORS[r.bucket] + '"></i>' + esc(SHORT[r.bucket] || r.name) + ' <b>' + r.weight + '%</b>' +
          ' <em class="' + cls(r.active) + '" style="font-style:normal;font-size:10.5px">(' + (r.active >= 0 ? '+' : '') + r.active + ')</em></span>').join('') + '</div>';
    }
    if ($('#allocKeyCalls')) {
      $('#allocKeyCalls').innerHTML =
        '<ul class="plain" style="margin:0">' +
        '<li><b>权益结构（' + eqW + '%）</b>：' + (eqW >= 42 ? '风险预算偏积极，中美均衡配置；' : '风险预算偏保守（低于基准 40%），防守+高股息+低估值为核心；') + '美股重质量/等权、A 股重红利低波与出海链。</li>' +
        '<li><b>固收结构（' + bdW + '%）</b>：美债以短端 + TIPS 防通胀为主、长端逢高分批建仓；中债保持中长端配置但警惕低票息下的短期波动。</li>' +
        '<li><b>实物与现金（' + (alW + caW) + '%）</b>：黄金保留战略超配对冲财政赤字与滞胀风险；美元高息现金保留战术机动弹药。</li>' +
        '</ul>';
    }

    // 5. 11 大类资产配置总表
    const rCls = (rt) => rt.indexOf('超配') >= 0 ? 'up' : (rt === '低配' || rt === '规避') ? 'down' : '';
    const fCell = (v) => '<td class="num ' + (v >= 15 ? 'up' : v <= -15 ? 'down' : 'mut') + '">' + (v > 0 ? '+' : '') + v + '</td>';
    if ($('#allocMasterTable')) {
      $('#allocMasterTable').innerHTML =
        '<thead><tr><th>大类资产</th><th>评级</th><th class="num">综合分</th><th class="num">周期</th><th class="num">流动性</th><th class="num">估值</th><th class="num">动量</th>' +
        '<th class="num">建议权重</th><th class="num">偏离基准</th><th>核心逻辑 / 催化 / 失效条件</th></tr></thead><tbody>' +
        M.sorted.map((r) =>
          '<tr><td><b>' + esc(r.name) + '</b><span class="sub2">' + esc(r.sub) + '</span></td>' +
          '<td><span class="tag ' + rCls(r.rating) + '">' + esc(r.rating) + '</span></td>' +
          '<td class="num"><span class="score-pill ' + (r.tot >= 12 ? 'pos' : r.tot <= -12 ? 'neg' : 'neu') + '">' + (r.tot > 0 ? '+' : '') + r.tot + '</span></td>' +
          fCell(r.cy) + fCell(r.lq) + fCell(r.va) + fCell(r.mo) +
          '<td class="num"><b>' + r.weight + '%</b></td>' +
          '<td class="num ' + cls(r.active) + '">' + (r.active >= 0 ? '+' : '') + r.active + '%</td>' +
          '<td style="font-size:11.8px;line-height:1.65;color:var(--ink2);min-width:280px">' + esc(r.thesis) +
          '<div class="sub2" style="margin-top:3px"><b>催化：</b>' + esc(r.catalyst) + ' ｜ <b>失效：</b>' + esc(r.invalid) + '</div></td></tr>'
        ).join('') + '</tbody>';
    }

    // 6. 未来 3-6 个月情景矩阵
    if ($('#allocScenarios')) {
      const scenarios = [
        {
          title: '基准情景 · 高利率黏性与结构分化', prob: '50%', tag: 'gold',
          desc: '美国通胀粘性延续（核心PCE 2.8–3.4%），美联储维持高利率观望，准备金逼近 3 万亿下限引发间歇波动；中国维持「外需强 + 内需弱 + 极低利率」格局。',
          imp: [['黄金', 'up'], ['美债短端/TIPS', 'up'], ['美元现金', 'up'], ['A股红利/出海', 'up'], ['美股长久期成长', 'down'], ['纯内需消费', 'down']]
        },
        {
          title: '情景 B · 美国通胀回落 + 中国强财政宽信用', prob: '25%', tag: 'up',
          desc: '美国核心通胀回到 2.5% 下方打开降息空间，美元与实际利率同步见顶回落；中国出台超预期内需/地产刺激，M1−M2 拐头回正，中美共振复苏。',
          imp: [['港股/恒科', 'up'], ['A股顺周期', 'up'], ['铜/工业金属', 'up'], ['美股成长/小盘', 'up'], ['美债长久期', 'up'], ['中债久期', 'down'], ['美元', 'down']]
        },
        {
          title: '情景 C · 美国信用事件 / 衰退 + 关税升级', prob: '25%', tag: 'down',
          desc: '高实际利率叠加信用卡违约/商业地产压力触发 HY OAS 破 500bp、萨姆规则触发 ≥0.5pp；外部贸易摩擦升级冲击中国出口引擎，全球进入 Risk-Off。',
          imp: [['美债长久期', 'up'], ['中债久期', 'up'], ['黄金', 'up'], ['美元/日元', 'up'], ['美股', 'down'], ['原油/工业金属', 'down'], ['高收益债', 'down']]
        }
      ];
      $('#allocScenarios').innerHTML = scenarios.map((sc) =>
        '<div class="sc-card"><div class="sc-hd"><b>' + esc(sc.title) + '</b><span class="sc-prob">' + esc(sc.prob) + '</span></div>' +
        '<div style="font-size:12px;line-height:1.75;color:var(--ink2)">' + esc(sc.desc) + '</div>' +
        '<div class="sc-imp">' + sc.imp.map((x) => '<span class="tag ' + x[1] + '">' + (x[1] === 'up' ? '▲ ' : '▼ ') + esc(x[0]) + '</span>').join('') + '</div></div>'
      ).join('');
    }
  }

  function renderCycle() {
    if (!S.data) return;
    const c = ctx();

    // 1. 美国衰退预警雷达 6 项
    const recChecks = [
      {
        name: '萨姆规则（Sahm Rule）',
        val: isNum(c.sahm) ? nf(c.sahm, 2) + ' pp' : '—',
        rule: '阈值 ≥ +0.50pp 触发衰退',
        st: !isNum(c.sahm) ? 'neu' : c.sahm >= 0.5 ? 'red' : c.sahm >= 0.25 ? 'warn' : 'ok'
      },
      {
        name: '美联储 SLOOS 银行信贷收紧',
        val: isNum(c.sloos) ? pctS(c.sloos, 1) : '—',
        rule: '> +20% 显著收紧（领先违约 3–4 季）',
        st: !isNum(c.sloos) ? 'neu' : c.sloos >= 20 ? 'red' : c.sloos >= 5 ? 'warn' : 'ok'
      },
      {
        name: '高收益信用利差 HY OAS',
        val: isNum(c.hy) ? nf(c.hy * 100, 0) + ' bp' : '—',
        rule: '20日 ' + bpS(c.dHy) + ' · > 450bp 信用风险警戒',
        st: !isNum(c.hy) ? 'neu' : (c.hy >= 4.5 || (c.dHy || 0) >= 60) ? 'red' : (c.hy >= 3.6 || (c.dHy || 0) >= 25) ? 'warn' : 'ok'
      },
      {
        name: '初请失业金（周频）',
        val: isNum(last('ICSA')) ? nf(last('ICSA') / 1000, 0) + 'k' : '—',
        rule: '> 260k 警惕就业拐点 / > 300k 衰退区间',
        st: !isNum(last('ICSA')) ? 'neu' : last('ICSA') >= 300000 ? 'red' : last('ICSA') >= 250000 ? 'warn' : 'ok'
      },
      {
        name: '信用卡拖欠率（居民压力）',
        val: isNum(c.ccDelinq) ? nf(c.ccDelinq, 2) + '%' : '—',
        rule: '个人储蓄率 ' + nf(c.psavert, 1) + '% · > 3.2% 消费承压',
        st: !isNum(c.ccDelinq) ? 'neu' : c.ccDelinq >= 3.3 ? 'red' : c.ccDelinq >= 2.7 ? 'warn' : 'ok'
      },
      {
        name: '圣路易斯金融压力指数 / MOVE',
        val: 'STLFSI ' + nf(c.stlfsi, 2) + ' · MOVE ' + nf(c.move, 0),
        rule: 'STLFSI > 0.5 或 MOVE > 110 流动性压力',
        st: ((c.stlfsi || 0) > 0.5 || (c.move || 0) > 110) ? 'red' : ((c.stlfsi || 0) > 0 || (c.move || 0) > 90) ? 'warn' : 'ok'
      }
    ];
    const nRed = recChecks.filter((x) => x.st === 'red').length;
    const nWarn = recChecks.filter((x) => x.st === 'warn').length;
    const stBadge = (st) => st === 'red' ? '<span class="tag up">触发警戒</span>' : st === 'warn' ? '<span class="tag gold">边际关注</span>' : '<span class="tag down">安全区间</span>';
    if ($('#recRadar')) {
      $('#recRadar').innerHTML =
        recChecks.map((x) =>
          '<div class="rec-item"><div><b>' + esc(x.name) + '</b><div class="sub2">' + esc(x.rule) + '</div></div>' +
          '<div style="text-align:right;display:flex;align-items:center;gap:8px"><span class="mono" style="font-weight:700">' + esc(x.val) + '</span>' + stBadge(x.st) + '</div></div>'
        ).join('') +
        '<div class="note" style="margin-top:10px"><b>综合判定</b>：红灯 <b>' + nRed + '/6</b> · 黄灯 <b>' + nWarn + '/6</b>——' +
        (nRed >= 3 ? '多项先导指标触发衰退/信用预警，全面收缩风险敞口、超配长债与黄金。' :
          nRed >= 1 || nWarn >= 2 ? '尚无系统性硬着陆证据，但局部压力（信用利差/居民拖欠/利率波动）已在累积，不宜追高高估值资产。' :
            '衰退预警全面处于安全区，美国增长周期仍具备韧性。') + '</div>';
    }

    // 2. SLOOS vs 萨姆规则图
    chart($('#sloosChart'), {
      series: [
        { pts: ser('DRTSCILM'), color: '#c8322b', name: 'SLOOS收紧%' },
        { pts: ser('SAHMREALTIME'), color: '#2b5f8a', axis: 'r', name: '萨姆规则pp' }
      ], h: 210, yDec: 0, yDec2: 2, zero: true
    });
    if ($('#sloosMeta')) $('#sloosMeta').textContent = 'SLOOS ' + pctS(c.sloos, 1) + ' · 萨姆 ' + nf(c.sahm, 2) + 'pp';

    // 3. 美国周期状态卡
    if ($('#usCycleCards')) {
      $('#usCycleCards').innerHTML = [
        kpiCard({ name: '美国商业库销比', en: 'ISRATIO (Kitchin)', val: nf(c.isratio, 2), unit: '倍', chg: c.businvYoy, sub: '商业库存同比 ' + pctS(c.businvYoy, 1), spark: spark(ser('ISRATIO'), '#2b5f8a', 58, 22), foot: '历史健康区间 1.30–1.42' }),
        kpiCard({ name: '税后企业利润同比', en: 'US Corp Profits YoY', val: pctS(c.corpProfitYoy, 1), chg: c.corpProfitYoy, sub: '核心资本品订单 ' + pctS(c.capexYoy, 1), spark: spark((D('corp_profit_yoy') || {}).pts || [], '#c8322b', 58, 22), foot: '盈利周期根本锚' }),
        kpiCard({ name: '联邦赤字占 GDP', en: 'Fiscal Deficit % GDP', val: nf(c.deficitGdp, 2), unit: '%', chg: c.deficitGdp, sub: '联邦债务 $' + nf(c.fedDebt, 1) + 'T', spark: spark(ser('GFDEBTN'), '#a9812f', 58, 22), foot: '财政主导推升期限溢价' }),
        kpiCard({ name: '营建许可 (领先地产)', en: 'Building Permits', val: nf(c.permit, 0), unit: '千套', chg: (IND('PERMIT') || {}).chg, sub: '30Y房贷 ' + nf(last('MORTGAGE30US'), 2) + '%', spark: spark(ser('PERMIT'), '#2f7d7a', 58, 22), foot: '利率敏感部门先行指标' })
      ].join('');
    }

    // 4. 美国库存周期图与四阶段判断
    const invPts = (D('businv_yoy') || {}).pts || [];
    const invPrev = invPts.length > 3 ? invPts[invPts.length - 4][1] : null;
    const invUp = isNum(c.businvYoy) && isNum(invPrev) ? c.businvYoy > invPrev : (c.businvYoy || 0) > 0;
    const demUp = (c.indproYoy || 0) > 0.5 || (c.wei || 0) > 1.5;
    const invStage = demUp ? (invUp ? '主动补库（繁荣扩张 · 利好周期与商品）' : '被动去库（复苏初期 · 利好股票与顺周期）')
      : (invUp ? '被动补库（滞胀/拐点 · 警惕盈利下修）' : '主动去库（衰退出清 · 利好长债久期）');
    chart($('#invCycleChart'), {
      series: [
        { pts: invPts, color: '#c8322b', name: '库存同比%' },
        { pts: ser('ISRATIO').slice(-60), color: '#2b5f8a', axis: 'r', name: '库销比' }
      ], h: 195, yDec: 1, yDec2: 2, zero: true
    });
    if ($('#invCycleMeta')) $('#invCycleMeta').textContent = '库存同比 ' + pctS(c.businvYoy, 1) + ' · 库销比 ' + nf(c.isratio, 2);
    if ($('#invCycleNote')) $('#invCycleNote').innerHTML = '<b>美国基钦库存定位：' + invStage + '</b>——商业库销比 ' + nf(c.isratio, 2) + ' 倍处于历史偏低水平，企业整体并未过度累库，硬着陆去库冲击风险受控。';

    // 5. 企业盈利 / 资本品订单 / 信用卡拖欠
    chart($('#profitCycleChart'), {
      series: [
        { pts: (D('corp_profit_yoy') || {}).pts || [], color: '#c8322b', name: '企业利润同比%' },
        { pts: (D('capex_yoy') || {}).pts || [], color: '#2b5f8a', name: '资本品订单同比%' },
        { pts: ser('DRCCLACBS'), color: '#a9812f', axis: 'r', dash: true, name: '信用卡拖欠率%' }
      ], h: 195, yDec: 1, yDec2: 2, zero: true
    });
    if ($('#profitCycleMeta')) $('#profitCycleMeta').textContent = '利润 ' + pctS(c.corpProfitYoy, 1) + ' · 拖欠率 ' + nf(c.ccDelinq, 2) + '%';

    // 6. 财政主导图
    chart($('#fiscalChart'), {
      series: [
        { pts: ser('GFDEBTN'), color: '#c8322b', area: true, name: '联邦债务($T)' },
        { pts: ser('FYFSGDA188S'), color: '#2b5f8a', axis: 'r', name: '赤字%GDP' }
      ], h: 195, yDec: 1, yDec2: 1
    });
    if ($('#fiscalMeta')) $('#fiscalMeta').textContent = '债务 $' + nf(c.fedDebt, 2) + 'T · 赤字 ' + nf(c.deficitGdp, 2) + '% GDP';

    // 7. 全球科技 SOX + 美股市场广度 RSP/SPY
    chart($('#breadthChart'), {
      series: [
        { pts: norm100(SPts('us', 'US_SOX')), color: '#c8322b', name: 'SOX(归一)' },
        { pts: SPts('us', 'US_RSP_SPY'), color: '#2b5f8a', axis: 'r', name: 'RSP/SPY广度' },
        { pts: SPts('us', 'US_IWM_SPY'), color: '#a9812f', axis: 'r', dash: true, name: 'IWM/SPY小盘' }
      ], h: 195, yDec: 0, yDec2: 3
    });
    if ($('#breadthMeta')) $('#breadthMeta').textContent = 'SOX 20日 ' + pctS(c.sox.r20, 1) + ' · RSP/SPY 20日 ' + pctS(c.rspSpy.r20, 1);

    // 8. 中国结构分化卡与图表
    if ($('#cnCycleCards')) {
      $('#cnCycleCards').innerHTML = [
        kpiCard({ name: '中国出口同比', en: 'Customs Exports YoY', val: pctS(c.cnExports, 1), chg: c.cnExports, sub: '进口同比 ' + pctS(c.cnImports, 1), spark: spark(cnser('CN_EXPORTS_YOY'), '#c8322b', 58, 22), foot: '月度顺差 $' + nf(c.cnTradeBal, 1) + 'B' }),
        kpiCard({ name: '固定资产投资同比', en: 'China FAI YoY', val: pctS(c.cnFai, 1), chg: c.cnFai, sub: '社零同比 ' + pctS(c.cnRetail, 1), spark: spark(cnser('CN_FAI_YOY'), '#2b5f8a', 58, 22), foot: '内需与地产/基建映射' }),
        kpiCard({ name: '一线二手房价同比', en: 'Tier-1 Existing Home', val: pctS(c.cnHouseYoy, 1), chg: c.cnHouseYoy, sub: '北上广深70城均值', spark: spark(cnser('CN_HOUSE_YOY'), '#a9812f', 58, 22), foot: '居民资产负债表核心锚' }),
        kpiCard({ name: '全国税收收入同比', en: 'Fiscal Tax YoY', val: pctS(c.cnTaxYoy, 1), chg: c.cnTaxYoy, sub: '财政收入健康度', spark: spark(cnser('CN_TAX_YOY'), '#2f7d7a', 58, 22), foot: (CN('CN_TAX_YOY') || {}).date || '' })
      ].join('');
    }
    chart($('#cnEnginesChart'), {
      series: [
        { pts: cnser('CN_EXPORTS_YOY').slice(-48), color: '#c8322b', name: '出口同比%' },
        { pts: cnser('CN_RETAIL_YOY').slice(-48), color: '#2b5f8a', name: '社零同比%' },
        { pts: cnser('CN_FAI_YOY').slice(-48), color: '#a9812f', name: '固投同比%' }
      ], h: 205, yDec: 1, zero: true
    });
    if ($('#cnEnginesMeta')) $('#cnEnginesMeta').textContent = '出口 ' + pctS(c.cnExports, 1) + ' vs 社零 ' + pctS(c.cnRetail, 1) + ' vs 固投 ' + pctS(c.cnFai, 1);
    if ($('#cnEnginesNote')) {
      const gapExt = isNum(c.cnExports) && isNum(c.cnRetail) ? c.cnExports - c.cnRetail : null;
      $('#cnEnginesNote').innerHTML = '<b>结构诊断</b>：出口 − 社零剪刀差高达 <b>' + (isNum(gapExt) ? sign(gapExt) + nf(gapExt, 1) + 'pp' : '—') +
        '</b>，清晰刻画当前中国「<b>外需/出海制造强劲 vs 国内消费与投资偏弱</b>」的 K 型分化。权益配置上应坚决向<b>出海制造、资源与高股息</b>倾斜，对纯内需/地产链保持耐心直到固投与一线房价止跌回正。';
    }
    chart($('#cnPropChart'), {
      series: [
        { pts: cnser('CN_HOUSE_YOY').slice(-48), color: '#c8322b', name: '一线二手房价%' },
        { pts: cnser('CN_TAX_YOY').slice(-20), color: '#2b5f8a', name: '税收同比%' },
        { pts: cnser('CN_TRADE_BAL').slice(-48), color: '#a9812f', axis: 'r', dash: true, name: '贸易顺差($B)' }
      ], h: 205, yDec: 1, yDec2: 0, zero: true
    });
    if ($('#cnPropMeta')) $('#cnPropMeta').textContent = '一线二手房 ' + pctS(c.cnHouseYoy, 1) + ' · 税收 ' + pctS(c.cnTaxYoy, 1);
  }

  async function loadData(bust) {
    const r = await fetch('./data.json?t=' + Date.now(), { cache: 'no-store' });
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
      btn.classList.remove('busy'); btn.disabled = false;
      const _t = btn.querySelector('span') || btn; _t.textContent = '更新';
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
    bindCalendar();
    bindBell();
    bindData();
    if (location.hash) go(location.hash.slice(1));
    $('#refresh').addEventListener('click', () => refresh(true));
    try {
      await loadData(false);
    } catch (e) {
      $('#stamp').textContent = '—';
      if ($('#stamp2')) $('#stamp2').textContent = '数据未就绪';
      console.error(e);
      return;
    }
    renderAll();
    const ok = await loadQuotes();
    if (ok) { parseLive(); renderAll(); }
    // 实时抓取已公布的中文宏观数据（CPI/PPI/PMI），抓到后仅重渲染日历页
    fetchFreshCN().then((n) => { if (n) renderCalendar(); }).catch(() => {});
    setInterval(async () => {
      const ok2 = await loadQuotes();
      if (ok2) { parseLive(); renderAll(); }
    }, 90000);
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
