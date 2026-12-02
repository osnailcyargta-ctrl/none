/* ============================================================
   LIVIN SHIT — utilities: seeded rng, noise, easing, and the
   pixel-by-pixel texture painters that keep every surface from
   ever being flat.
   ============================================================ */
window.LS = window.LS || {};
(function () {
  'use strict';
  const LS = window.LS;

  /* ---------------- seeded hashing & rng ---------------- */
  function cyrb128(str) {
    let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
    for (let i = 0; i < str.length; i++) {
      const k = str.charCodeAt(i);
      h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
      h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
      h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
      h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
    }
    h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
    h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
    h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
    h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
    return [(h1 ^ h2 ^ h3 ^ h4) >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0];
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class RNG {
    constructor(seed) {
      if (typeof seed === 'string') {
        const s = cyrb128(seed);
        this.fns = s.map((x) => mulberry32(x));
      } else {
        this.fns = [mulberry32(seed | 0)];
      }
      this.i = 0;
    }
    next() { const f = this.fns[this.i % this.fns.length]; this.i++; return f(); }
    range(a, b) { return a + (b - a) * this.next(); }
    int(a, b) { return Math.floor(this.range(a, b + 1)); }
    pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
    weighted(pairs) { // [[value, weight], ...]
      let total = 0;
      for (const p of pairs) total += p[1];
      let r = this.next() * total;
      for (const p of pairs) { r -= p[1]; if (r <= 0) return p[0]; }
      return pairs[pairs.length - 1][0];
    }
    gauss(mean, sd) {
      const u = Math.max(1e-9, this.next()), v = this.next();
      return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    }
    chance(p) { return this.next() < p; }
    fork(tag) { return new RNG(seedStr([this.next(), tag])); }
  }

  function seedStr(parts) { return parts.join('|'); }

  /* ---------------- math ---------------- */
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const cubicOut = (t) => 1 - Math.pow(1 - t, 3);
  const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };

  /* ---------------- value noise ---------------- */
  const perm = new Uint8Array(512);
  {
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    const r = new RNG('perm-table-livin');
    for (let i = 255; i > 0; i--) { const j = Math.floor(r.next() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  }
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const h = (X, Y) => perm[(perm[(X & 255)] + (Y & 255)) & 511] / 255;
    const u = smooth(xf), v = smooth(yf);
    return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
  }
  function fbm(x, y, oct = 4, lac = 2, gain = 0.5) {
    let amp = 0.5, freq = 1, sum = 0, norm = 0;
    for (let o = 0; o < oct; o++) { sum += amp * vnoise(x * freq, y * freq); norm += amp; amp *= gain; freq *= lac; }
    return sum / norm;
  }

  /* ---------------- canvas helper ---------------- */
  function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  /* ============================================================
     TEXTURE PAINTERS — every UI surface gets pixel-level grain,
     pits, fibres and wear. Nothing is a flat fill.
     ============================================================ */
  function paintNoise(ctx, w, h, rng, amount, tint) {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (rng.next() - 0.5) * amount;
      d[i] = clamp(d[i] + n + tint[0], 0, 255);
      d[i + 1] = clamp(d[i + 1] + n + tint[1], 0, 255);
      d[i + 2] = clamp(d[i + 2] + n + tint[2], 0, 255);
    }
    ctx.putImageData(img, 0, 0);
  }

  function makeStoneTexture(size, rngIn) {
    const rng = rngIn || new RNG('stone-' + Math.random());
    const c = makeCanvas(size, size), ctx = c.getContext('2d');
    // base stone
    ctx.fillStyle = '#5b503f'; ctx.fillRect(0, 0, size, size);
    // large blotches
    for (let i = 0; i < 26; i++) {
      const x = rng.next() * size, y = rng.next() * size, r = rng.range(size * 0.08, size * 0.3);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const v = rng.range(-26, 22);
      g.addColorStop(0, `rgba(${110 + v},${100 + v},${82 + v},${rng.range(0.12, 0.3)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    paintNoise(ctx, size, size, rng, 30, [0, 0, 0]);
    // pits & cracks
    ctx.strokeStyle = 'rgba(20,16,10,0.5)';
    for (let i = 0; i < 14; i++) {
      ctx.lineWidth = rng.range(0.5, 1.6);
      ctx.beginPath();
      let x = rng.next() * size, y = rng.next() * size;
      ctx.moveTo(x, y);
      const segs = rng.int(2, 5);
      for (let s = 0; s < segs; s++) { x += rng.range(-30, 30); y += rng.range(-30, 30); ctx.lineTo(x, y); }
      ctx.stroke();
    }
    for (let i = 0; i < 30; i++) {
      const x = rng.next() * size, y = rng.next() * size, r = rng.range(1, 3.4);
      ctx.fillStyle = `rgba(18,14,9,${rng.range(0.25, 0.55)})`;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    // subtle top-light
    const lg = ctx.createLinearGradient(0, 0, 0, size);
    lg.addColorStop(0, 'rgba(232,220,196,0.10)'); lg.addColorStop(0.5, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = lg; ctx.fillRect(0, 0, size, size);
    return c;
  }

  function makeHideTexture(size, rngIn) {
    const rng = rngIn || new RNG('hide-' + Math.random());
    const c = makeCanvas(size, size), ctx = c.getContext('2d');
    ctx.fillStyle = '#7d6444'; ctx.fillRect(0, 0, size, size);
    // fibres — hair-thin curved strokes
    for (let i = 0; i < 240; i++) {
      const x = rng.next() * size, y = rng.next() * size;
      const len = rng.range(8, 30), ang = rng.range(-0.4, 0.4) + (rng.chance(0.5) ? 0 : Math.PI / 2);
      ctx.strokeStyle = `rgba(${rng.chance(0.5) ? 58 : 148},${rng.chance(0.5) ? 44 : 120},${rng.chance(0.5) ? 26 : 84},${rng.range(0.05, 0.16)})`;
      ctx.lineWidth = rng.range(0.5, 1.4);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.cos(ang) * len * 0.5 + rng.range(-4, 4), y + Math.sin(ang) * len * 0.5, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
    paintNoise(ctx, size, size, rng, 22, [0, 0, 0]);
    // worn patches + stains
    for (let i = 0; i < 10; i++) {
      const x = rng.next() * size, y = rng.next() * size, r = rng.range(size * 0.1, size * 0.34);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const dark = rng.chance(0.6);
      g.addColorStop(0, dark ? `rgba(60,44,26,${rng.range(0.12, 0.26)})` : `rgba(176,150,108,${rng.range(0.08, 0.2)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // stretched edge darker
    const eg = ctx.createRadialGradient(size / 2, size / 2, size * 0.34, size / 2, size / 2, size * 0.72);
    eg.addColorStop(0, 'rgba(0,0,0,0)'); eg.addColorStop(1, 'rgba(46,32,18,0.4)');
    ctx.fillStyle = eg; ctx.fillRect(0, 0, size, size);
    return c;
  }

  function makeParchmentTexture(size, rngIn) {
    const rng = rngIn || new RNG('parch-' + Math.random());
    const c = makeCanvas(size, size), ctx = c.getContext('2d');
    ctx.fillStyle = '#c9b088'; ctx.fillRect(0, 0, size, size);
    paintNoise(ctx, size, size, rng, 14, [0, 0, 0]);
    for (let i = 0; i < 40; i++) {
      const x = rng.next() * size, y = rng.next() * size, r = rng.range(4, size * 0.2);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${rng.chance(0.5) ? '120,96,60' : '226,206,164'},${rng.range(0.06, 0.18)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // faint grid of fibres
    ctx.strokeStyle = 'rgba(120,100,66,0.08)';
    for (let i = 0; i < 60; i++) {
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      const y = rng.next() * size;
      ctx.moveTo(0, y); ctx.bezierCurveTo(size * 0.3, y + rng.range(-8, 8), size * 0.7, y + rng.range(-8, 8), size, y + rng.range(-6, 6));
      ctx.stroke();
    }
    const vg = ctx.createRadialGradient(size / 2, size / 2, size * 0.3, size / 2, size / 2, size * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(70,52,30,0.35)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, size, size);
    return c;
  }

  function makeSandTexture(size, rngIn) {
    const rng = rngIn || new RNG('sand-' + Math.random());
    const c = makeCanvas(size, size), ctx = c.getContext('2d');
    ctx.fillStyle = '#b58d52'; ctx.fillRect(0, 0, size, size);
    paintNoise(ctx, size, size, rng, 26, [0, 0, 0]);
    return c;
  }

  function applyUITextures() {
    const st = makeStoneTexture(256), hd = makeHideTexture(300), pa = makeParchmentTexture(320);
    const root = document.documentElement.style;
    root.setProperty('--tex-stone', `url(${st.toDataURL()})`);
    root.setProperty('--tex-hide', `url(${hd.toDataURL()})`);
    root.setProperty('--tex-parchment', `url(${pa.toDataURL()})`);
  }

  /* ---------------- painted logo ---------------- */
  function paintLogo(canvas, title) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    const rng = new RNG('livin-logo-v3');
    const words = title.split(' ');
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 104px "Segoe UI", "Arial Black", sans-serif';
    const y = H / 2 - 8;
    // draw twice: dark offset shadow, then bone body, then ochre cracks
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillText(title, W / 2 + 5, y + 7);
    ctx.restore();
    ctx.fillStyle = '#e8dcc4';
    ctx.fillText(title, W / 2, y);
    // carve: sample text pixels and re-draw with mottled ochre patches
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    for (let py = 0; py < H; py += 1) {
      for (let px = 0; px < W; px += 1) {
        const idx = (py * W + px) * 4;
        if (d[idx] > 60 && d[idx] < 250 && d[idx + 1] > 60) { // text pixel-ish (bone)
          const n = fbm(px * 0.045, py * 0.045, 3);
          if (n > 0.62) {
            d[idx] = 217 - (n - 0.62) * 120; d[idx + 1] = 164 - (n - 0.62) * 140; d[idx + 2] = 65 - (n - 0.62) * 90;
          } else if (n < 0.34) {
            d[idx] -= 60; d[idx + 1] -= 55; d[idx + 2] -= 44;
          }
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    // painted underline strokes
    ctx.strokeStyle = '#a03c28';
    ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(W * 0.16, y + 74); ctx.quadraticCurveTo(W * 0.5, y + 86, W * 0.84, y + 72); ctx.stroke();
    ctx.strokeStyle = '#6a7d3a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(W * 0.22, y + 88); ctx.quadraticCurveTo(W * 0.5, y + 98, W * 0.78, y + 86); ctx.stroke();
    // hand prints flanking
    drawHandPrint(ctx, W * 0.075, H * 0.52, 0.5, -0.3, '#a03c28');
    drawHandPrint(ctx, W * 0.925, H * 0.52, 0.5, 0.35, '#a03c28');
  }

  function drawHandPrint(ctx, x, y, scale, rot, color) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(rot); ctx.scale(scale, scale);
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(0, 8, 16, 22, 0, 0, Math.PI * 2); ctx.fill();
    const fx = [-11, -4, 3, 10];
    for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.ellipse(fx[i], -16 - (i === 1 || i === 2 ? 4 : 0), 5, 13, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.beginPath(); ctx.ellipse(-16, 16, 5, 10, 0.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(16, 16, 5, 10, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  /* ---------------- names ---------------- */
  const SYL_A = ['grr','thak','mor','ul','zah','kro','vex','nul','org','ish','urg','bel','tak','rum','sk','gra','vor','meh','dol','ka'];
  const SYL_B = ['an','oth','ik','ar','um','esh','ul','og','ith','ak','urn','ex','ol','im','usk'];
  function creatureName(rng) {
    let n = rng.pick(SYL_A);
    const mid = rng.chance(0.45) ? rng.pick(SYL_A) : '';
    if (mid) n += "'" + mid;
    n += rng.pick(SYL_B);
    return n.charAt(0).toUpperCase() + n.slice(1);
  }

  /* ---------------- formatting ---------------- */
  function formatYears(n) {
    return Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function seedTag(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (Math.imul(h, 31) + str.charCodeAt(i)) >>> 0;
    const hex = h.toString(16).toUpperCase().padStart(8, '0');
    return hex.slice(0, 4) + '-' + hex.slice(4);
  }

  /* ---------------- tween helper ---------------- */
  const tweens = [];
  function tween(obj, key, to, dur, easeFn, onDone) {
    tweens.push({ obj, key, from: obj[key], to, t: 0, dur, ease: easeFn || cubicOut, onDone });
  }
  function stepTweens(dt) {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i];
      tw.t += dt;
      const k = clamp(tw.t / tw.dur, 0, 1);
      tw.obj[tw.key] = tw.from + (tw.to - tw.from) * tw.ease(k);
      if (k >= 1) { tweens.splice(i, 1); if (tw.onDone) tw.onDone(); }
    }
  }

  LS.util = {
    cyrb128, mulberry32, RNG, seedStr, clamp, lerp, smooth, cubicOut, dist2,
    vnoise, fbm, makeCanvas, applyUITextures, paintLogo, creatureName,
    formatYears, seedTag, tween, stepTweens,
  };
})();
