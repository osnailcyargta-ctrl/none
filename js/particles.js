/* ============================================================
   LIVIN SHIT — pooled particle VFX. Counts scale with the
   graphics preset; zero allocation during play (object pool).
   ============================================================ */
window.LS = window.LS || {};
(function () {
  'use strict';
  const LS = window.LS;
  const { RNG, clamp, lerp } = LS.util;

  const MAX = 900;
  const pool = [];
  for (let i = 0; i < MAX; i++) pool.push({ alive: false, type: '', x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1, rot: 0, vrot: 0, col: '', extra: 0 });
  let cursor = 0;

  const cfg = { density: 1, wind: false };

  function acquire(type) {
    for (let n = 0; n < MAX; n++) {
      const p = pool[cursor];
      cursor = (cursor + 1) % MAX;
      if (!p.alive) { p.alive = true; p.type = type; return p; }
    }
    return null;
  }

  function spawn(type, x, y, o = {}) {
    if (cfg.density <= 0.05 && type !== 'bloodbit') return;
    // skip some spawns on low density (stochastic thinning)
    if (Math.random() > Math.min(1, cfg.density * 1.2)) return;
    const p = acquire(type);
    if (!p) return;
    p.x = x; p.y = y;
    p.vx = o.vx || 0; p.vy = o.vy || 0;
    p.maxLife = o.life || 2; p.life = p.maxLife;
    p.size = o.size || 3;
    p.rot = o.rot || Math.random() * Math.PI * 2;
    p.vrot = o.vrot || (Math.random() - 0.5) * 2;
    p.col = o.col || '#fff';
    p.extra = o.extra || 0;
  }

  /* ambient weather emitters ------------------------------------ */
  function weatherTick(dt, biomeKey, camRect, strength) {
    if (!cfg.wind && !cfg.density) return;
    const x0 = camRect.x, y0 = camRect.y, w = camRect.w, h = camRect.h;
    const rate = strength;
    switch (biomeKey) {
      case 'forest':
        for (let i = 0; i < rate * 2.2 * dt; i++) if (Math.random() < 0.4)
          spawn('leaf', x0 + Math.random() * w, y0 - 10, { vy: 14 + Math.random() * 16, vx: -6 + Math.random() * 12, life: 8, size: 2.5 + Math.random() * 2.5, col: Math.random() < 0.5 ? '#7a8a3a' : '#a08a3a' });
        break;
      case 'desert':
        for (let i = 0; i < rate * 3 * dt; i++) if (Math.random() < 0.5)
          spawn('dust', x0 - 10, y0 + Math.random() * h, { vx: 60 + Math.random() * 80, vy: -4 + Math.random() * 8, life: 3.5, size: 2 + Math.random() * 3, col: 'rgba(210,180,120,0.5)' });
        break;
      case 'tundra':
        for (let i = 0; i < rate * 5 * dt; i++) if (Math.random() < 0.6)
          spawn('snow', x0 + Math.random() * w, y0 - 8, { vy: 24 + Math.random() * 26, vx: -14 + Math.random() * 28, life: 6, size: 1.4 + Math.random() * 1.8, col: '#eef2f6' });
        break;
      case 'nuclear':
        for (let i = 0; i < rate * 2.6 * dt; i++) if (Math.random() < 0.5)
          spawn('ash', x0 + Math.random() * w, y0 + Math.random() * h, { vx: -8 + Math.random() * 16, vy: -10 - Math.random() * 14, life: 4, size: 1.6 + Math.random() * 2, col: Math.random() < 0.4 ? '#9fb03a' : '#8a8a7a' });
        break;
    }
  }

  /* one-shot bursts --------------------------------------------- */
  function burst(type, x, y, n, opts) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (opts.speed || 40) * (0.4 + Math.random() * 0.8);
      spawn(type, x, y, Object.assign({
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: opts.life || 1.2, size: opts.size || 3,
        col: opts.col || '#fff',
      }, opts));
    }
  }

  function update(dt) {
    for (const p of pool) {
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) { p.alive = false; continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vrot * dt;
      switch (p.type) {
        case 'leaf': p.vx += Math.sin(p.life * 3 + p.rot) * 12 * dt; p.vy = Math.min(p.vy + 6 * dt, 30); break;
        case 'snow': p.vx += Math.sin(p.life * 2.4 + p.rot) * 10 * dt; break;
        case 'dust': p.vx *= 0.995; break;
        case 'ash': p.vx += Math.sin(p.life * 4) * 8 * dt; break;
        case 'spark': p.vy += 60 * dt; p.vx *= 0.99; break;
        case 'glowmote': p.vy = Math.sin(p.life * 2 + p.extra) * 8; break;
        case 'crumb': p.vy += 90 * dt; break;
        case 'bloodbit': p.vy += 140 * dt; p.vx *= 0.98; break;
        case 'ripple': p.size += 26 * dt; break;
        case 'shockring': p.size += 220 * dt; break;
        case 'footprint': break;
        case 'mote': p.vy = Math.sin(p.life * 2.2 + p.extra) * 10; p.vx += Math.sin(p.life * 1.7 + p.extra * 2) * 6 * dt; break;
      }
    }
  }

  function draw(ctx, cam) {
    for (const p of pool) {
      if (!p.alive) continue;
      const k = p.life / p.maxLife;
      const sx = (p.x - cam.x) * cam.z + cam.ox;
      const sy = (p.y - cam.y) * cam.z + cam.oy;
      if (sx < -30 || sy < -30 || sx > cam.w + 30 || sy > cam.h + 30) continue;
      ctx.save();
      ctx.globalAlpha = Math.min(1, k * 1.6);
      switch (p.type) {
        case 'leaf':
          ctx.translate(sx, sy); ctx.rotate(p.rot);
          ctx.fillStyle = p.col;
          ctx.beginPath(); ctx.ellipse(0, 0, p.size * 2.2, p.size, 0, 0, Math.PI * 2); ctx.fill();
          break;
        case 'snow': case 'ash': case 'dust':
          ctx.fillStyle = p.col;
          ctx.beginPath(); ctx.arc(sx, sy, p.size, 0, Math.PI * 2); ctx.fill();
          break;
        case 'spark':
          ctx.strokeStyle = p.col; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - p.vx * 0.03, sy - p.vy * 0.03); ctx.stroke();
          break;
        case 'glowmote':
          ctx.fillStyle = p.col;
          ctx.shadowColor = p.col; ctx.shadowBlur = 8;
          ctx.beginPath(); ctx.arc(sx, sy, p.size, 0, Math.PI * 2); ctx.fill();
          break;
        case 'crumb': case 'bloodbit':
          ctx.fillStyle = p.col;
          ctx.beginPath(); ctx.arc(sx, sy, p.size, 0, Math.PI * 2); ctx.fill();
          break;
        case 'ripple': {
          ctx.strokeStyle = 'rgba(220,240,255,0.55)'; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.ellipse(sx, sy, p.size, p.size * 0.55, 0, 0, Math.PI * 2); ctx.stroke();
          break;
        }
        case 'shockring': {
          ctx.strokeStyle = 'rgba(217,164,65,' + (0.7 * k) + ')'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(sx, sy, p.size, 0, Math.PI * 2); ctx.stroke();
          break;
        }
        case 'footprint': {
          ctx.fillStyle = 'rgba(30,22,14,0.3)';
          ctx.beginPath(); ctx.ellipse(sx, sy, 3.4, 2.2, p.rot, 0, Math.PI * 2); ctx.fill();
          break;
        }
        case 'mote': {
          ctx.fillStyle = p.col;
          ctx.globalAlpha = Math.min(1, k * 1.6) * 0.9;
          ctx.beginPath(); ctx.arc(sx, sy, p.size, 0, Math.PI * 2); ctx.fill();
          break;
        }
      }
      ctx.restore();
    }
  }

  function setDensity(d, wind) { cfg.density = d; cfg.wind = wind; }
  function clearAll() { for (const p of pool) p.alive = false; }
  function countAlive() { let n = 0; for (const p of pool) if (p.alive) n++; return n; }

  LS.particles = { spawn, burst, weatherTick, update, draw, setDensity, clearAll, countAlive };
})();
