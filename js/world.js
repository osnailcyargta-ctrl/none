/* ============================================================
   LIVIN SHIT — world: bounded living terrain (6400 x 6400) with
   lazily generated, pixel-painted chunks, decor, flora food
   nodes, environmental hazards and ponds. Culling is chunk-based.
   ============================================================ */
window.LS = window.LS || {};
(function () {
  'use strict';
  const LS = window.LS;
  const U = LS.util;
  const { RNG, clamp, lerp } = U;
  const C = LS.CONFIG;

  const World = {
    biome: null,
    seedStr: '',
    chunks: new Map(),
    chunkOrder: [],
    foods: [],          // global food registry
    hazards: [],
    ponds: [],
    grains: [],         // giant dust/sand motes — the realm of the very small
    time: 0,
    texRes: 1,
    decorDensity: 1,

    init(biomeKey, seed, gfx) {
      this.biome = LS.BIOMES[biomeKey];
      this.seedStr = seed;
      this.chunks.clear();
      this.chunkOrder = [];
      this.foods.length = 0;
      this.hazards.length = 0;
      this.ponds.length = 0;
      this.grains.length = 0;
      this.time = 0;
      this.texRes = gfx.texRes;
      this.decorDensity = gfx.decorDensity;

      const n = Math.ceil(C.WORLD_SIZE / C.CHUNK);
      const rng = new RNG(seed + ':world:' + biomeKey);

      // ponds — 2-4 depending on biome
      const pondCount = biomeKey === 'forest' ? 3 : biomeKey === 'desert' ? 2 : biomeKey === 'tundra' ? 3 : 4;
      for (let i = 0; i < pondCount; i++) {
        this.ponds.push({
          x: rng.range(900, C.WORLD_SIZE - 900),
          y: rng.range(900, C.WORLD_SIZE - 900),
          r: rng.range(190, 330),
          wob: rng.range(0, 10),
        });
      }

      // micro grains — dust and sand motes far bigger than the creatures:
      // this is how small a single cell really is
      for (let i = 0; i < C.MICRO.grains; i++) {
        this.grains.push({
          x: rng.range(160, C.WORLD_SIZE - 160),
          y: rng.range(160, C.WORLD_SIZE - 160),
          r: rng.range(C.MICRO.grainR[0], C.MICRO.grainR[1]),
          depth: rng.range(0.45, 1.25),
          a: rng.range(0, Math.PI * 2),
          sp: rng.range(1.5, 5),
          tone: rng.range(-0.5, 0.5),
        });
      }

      // per-chunk static generation: decor, food, hazards
      for (let cy = 0; cy < n; cy++) {
        for (let cx = 0; cx < n; cx++) {
          this.genChunkContent(cx, cy, rng);
        }
      }
    },

    chunkKey(cx, cy) { return cx + ',' + cy; },

    genChunkContent(cx, cy, rng) {
      const ox = cx * C.CHUNK, oy = cy * C.CHUNK;
      const inWorldX = ox > 60 && ox < C.WORLD_SIZE - C.CHUNK - 60;
      const inWorldY = oy > 60 && oy < C.WORLD_SIZE - C.CHUNK - 60;
      if (!inWorldX || !inWorldY) return;

      const decor = [], foods = [];
      const density = this.decorDensity;
      const b = this.biome;

      // decor: 0-4 per chunk
      const nd = rng.int(0, Math.round(3 * density));
      for (let i = 0; i < nd; i++) {
        const t = this.decorType(rng);
        decor.push({
          type: t,
          x: ox + rng.range(10, C.CHUNK - 10),
          y: oy + rng.range(10, C.CHUNK - 10),
          s: rng.range(0.7, 1.5),
          v: rng.int(0, 3),
          seed: rng.range(0, 1000),
        });
      }
      // food: 0-2 per chunk
      const nf = rng.int(0, Math.round(2.4 * density));
      for (let i = 0; i < nf; i++) {
        const f = {
          x: ox + rng.range(14, C.CHUNK - 14),
          y: oy + rng.range(14, C.CHUNK - 14),
          type: b.flora,
          amount: 1, max: 1,
          regrow: 0, regrowTime: rng.range(26, 52),
          seed: rng.range(0, 1000),
        };
        foods.push(f);
        this.foods.push(f);
      }
      // hazards per biome
      if (rng.chance(0.16)) {
        const hx = ox + rng.range(30, C.CHUNK - 30), hy = oy + rng.range(30, C.CHUNK - 30);
        if (!this.nearPond(hx, hy, 140)) {
          this.hazards.push({
            x: hx, y: hy,
            r: rng.range(34, 64),
            type: b.hazard,
            seed: rng.range(0, 1000),
            pulse: rng.range(0, 6),
          });
        }
      }

      this.chunks.set(this.chunkKey(cx, cy), {
        cx, cy, decor, foods,
        ground: null, // painted lazily
        mortal: true,
      });
    },

    nearPond(x, y, pad) {
      for (const p of this.ponds) {
        if (U.dist2(x, y, p.x, p.y) < (p.r + pad) * (p.r + pad)) return true;
      }
      return false;
    },

    decorType(rng) {
      switch (this.biome.key) {
        case 'forest': return rng.weighted([['tree', 5], ['bush', 3], ['rock', 1], ['fern', 3]]);
        case 'desert': return rng.weighted([['cactus', 4], ['rock', 3], ['drybush', 3], ['bones', 1]]);
        case 'tundra': return rng.weighted([['pine', 4], ['rock', 3], ['iceberg', 1], ['stump', 1]]);
        case 'nuclear': return rng.weighted([['glowstalk', 4], ['rock', 2], ['mutanttree', 3], ['bones', 2]]);
      }
      return 'rock';
    },

    /* ---------- lazy ground painting (pixel level) ---------- */
    getGround(cx, cy) {
      const key = this.chunkKey(cx, cy);
      let ch = this.chunks.get(key);
      if (!ch) {
        // outside static region: still need ground for the rim walk
        ch = { cx, cy, decor: [], foods: [], ground: null, mortal: false };
        this.chunks.set(key, ch);
        this.chunkOrder.push(key);
      }
      if (!ch.ground) {
        ch.ground = this.paintGround(cx, cy);
        this.chunkOrder.push(key);
        while (this.chunkOrder.length > C.CHUNK_CACHE) {
          const evict = this.chunkOrder.shift();
          const ec = this.chunks.get(evict);
          if (ec) ec.ground = null;
        }
      }
      return ch;
    },

    paintGround(cx, cy) {
      const S = Math.round(C.CHUNK * this.texRes);
      const cnv = U.makeCanvas(S, S);
      const ctx = cnv.getContext('2d');
      const img = ctx.createImageData(S, S);
      const d = img.data;
      const [r0, g0, b0] = this.biome.ground;
      const [r1, g1, b1] = this.biome.ground2;
      const gx = cx * C.CHUNK, gy = cy * C.CHUNK;
      const sc = 0.02 / this.texRes;
      const sc2 = 0.11 / this.texRes;
      for (let py = 0; py < S; py++) {
        for (let px = 0; px < S; px++) {
          const wx = gx + px / this.texRes, wy = gy + py / this.texRes;
          const n = U.fbm(wx * 0.004, wy * 0.004, 4);
          const grain = U.vnoise(wx * 0.5, wy * 0.5);
          let t = n;
          // biome ground blending
          let r = lerp(r0, r1, t), g = lerp(g0, g1, t), b = lerp(b0, b1, t);
          const gr = (grain - 0.5) * 26;
          r += gr; g += gr; b += gr;
          // water ponds darken
          const idx = (py * S + px) * 4;
          d[idx] = clamp(r, 0, 255); d[idx + 1] = clamp(g, 0, 255); d[idx + 2] = clamp(b, 0, 255); d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);

      // biome-specific strokes (scaled by texRes)
      ctx.save();
      ctx.scale(this.texRes, this.texRes);
      const rng = new RNG(this.seedStr + ':ground:' + cx + ':' + cy);
      const key = this.biome.key;
      if (key === 'forest') {
        for (let i = 0; i < 90; i++) {
          const x = rng.next() * C.CHUNK, y = rng.next() * C.CHUNK;
          ctx.strokeStyle = rng.chance(0.5) ? 'rgba(110,138,62,0.5)' : 'rgba(60,84,36,0.55)';
          ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(x, y);
          ctx.lineTo(x + rng.range(-3, 3), y - rng.range(4, 9)); ctx.stroke();
        }
        for (let i = 0; i < 7; i++) {
          const x = rng.next() * C.CHUNK, y = rng.next() * C.CHUNK, r = rng.range(8, 26);
          ctx.fillStyle = 'rgba(48,60,30,0.4)';
          ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.6, 0, 0, Math.PI * 2); ctx.fill();
        }
      } else if (key === 'desert') {
        for (let i = 0; i < 16; i++) {
          const y = rng.next() * C.CHUNK;
          ctx.strokeStyle = 'rgba(120,90,48,0.5)';
          ctx.lineWidth = rng.range(2, 4);
          ctx.beginPath(); ctx.moveTo(0, y);
          ctx.bezierCurveTo(C.CHUNK * 0.3, y + rng.range(-14, 14), C.CHUNK * 0.6, y + rng.range(-14, 14), C.CHUNK, y + rng.range(-10, 10));
          ctx.stroke();
        }
      } else if (key === 'tundra') {
        for (let i = 0; i < 10; i++) {
          const x = rng.next() * C.CHUNK, y = rng.next() * C.CHUNK, r = rng.range(14, 44);
          ctx.fillStyle = 'rgba(140,160,180,0.3)';
          ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.5, rng.range(0, 3), 0, Math.PI * 2); ctx.fill();
        }
        for (let i = 0; i < 40; i++) {
          const x = rng.next() * C.CHUNK, y = rng.next() * C.CHUNK;
          ctx.fillStyle = 'rgba(90,104,118,0.4)';
          ctx.beginPath(); ctx.arc(x, y, rng.range(1, 3), 0, Math.PI * 2); ctx.fill();
        }
      } else if (key === 'nuclear') {
        for (let i = 0; i < 10; i++) {
          ctx.strokeStyle = 'rgba(154,164,84,0.5)';
          ctx.lineWidth = rng.range(1, 2.4);
          ctx.beginPath();
          let x = rng.next() * C.CHUNK, y = rng.next() * C.CHUNK;
          ctx.moveTo(x, y);
          for (let s = 0; s < 4; s++) { x += rng.range(-40, 40); y += rng.range(-40, 40); ctx.lineTo(x, y); }
          ctx.stroke();
        }
        for (let i = 0; i < 22; i++) {
          const x = rng.next() * C.CHUNK, y = rng.next() * C.CHUNK, r = rng.range(3, 12);
          ctx.fillStyle = 'rgba(30,32,24,0.5)';
          ctx.beginPath(); ctx.ellipse(x, y, r, r * rng.range(0.4, 0.8), rng.range(0, 3), 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
      return cnv;
    },

    /* ---------- queries ---------- */
    foodsNear(x, y, r) {
      const out = [];
      const r2 = r * r;
      for (const f of this.foods) {
        if (f.amount <= 0.02) continue;
        if (U.dist2(f.x, f.y, x, y) < r2) out.push(f);
      }
      return out;
    },

    hazardAt(x, y) {
      for (const h of this.hazards) {
        const rr = h.r * 0.92;
        if (U.dist2(h.x, h.y, x, y) < rr * rr) return h;
      }
      return null;
    },

    pondAt(x, y) {
      for (const p of this.ponds) {
        if (U.dist2(p.x, p.y, x, y) < p.r * p.r) return p;
      }
      return null;
    },

    randomOpenPoint(rng, margin = 300) {
      for (let tries = 0; tries < 40; tries++) {
        const x = rng.range(margin, C.WORLD_SIZE - margin);
        const y = rng.range(margin, C.WORLD_SIZE - margin);
        if (!this.hazardAt(x, y) && !this.pondAt(x, y)) return { x, y };
      }
      return { x: C.WORLD_SIZE / 2, y: C.WORLD_SIZE / 2 };
    },

    /* ---------- update ---------- */
    update(dt) {
      this.time += dt;
      // grains drift like dust suspended in a drop of water
      for (const g of this.grains) {
        g.a += (U.vnoise(g.x * 0.01, this.time * 0.3) - 0.5) * dt * 0.6;
        g.x += (Math.cos(g.a) * g.sp + Math.sin(this.time * 0.7 + g.r) * 2) * dt;
        g.y += (Math.sin(g.a) * g.sp + Math.cos(this.time * 0.6 + g.r) * 2) * dt;
        if (g.x < 140) g.x = 140; if (g.x > C.WORLD_SIZE - 140) g.x = C.WORLD_SIZE - 140;
        if (g.y < 140) g.y = 140; if (g.y > C.WORLD_SIZE - 140) g.y = C.WORLD_SIZE - 140;
      }
      for (const f of this.foods) {
        if (f.decay) {
          f.decayT += dt;
          if (f.decayT > 34 || f.gone || f.amount <= 0.001) f.rot = true;
        } else if (f.amount < f.max) {
          f.regrow += dt;
          if (f.regrow >= f.regrowTime) { f.amount = Math.min(f.max, f.amount + 0.34); f.regrow = 0; }
        }
      }
      // remove rotted corpses
      for (let i = this.foods.length - 1; i >= 0; i--) {
        if (this.foods[i].rot) this.foods.splice(i, 1);
      }
    },

    /* ---------- render ---------- */
    renderGround(ctx, cam) {
      const c0x = Math.floor((cam.x - cam.w / cam.z / 2) / C.CHUNK);
      const c0y = Math.floor((cam.y - cam.h / cam.z / 2) / C.CHUNK);
      const c1x = Math.floor((cam.x + cam.w / cam.z / 2) / C.CHUNK);
      const c1y = Math.floor((cam.y + cam.h / cam.z / 2) / C.CHUNK);
      const s = C.CHUNK * cam.z;
      for (let cy = c0y; cy <= c1y; cy++) {
        for (let cx = c0x; cx <= c1x; cx++) {
          const wx = cx * C.CHUNK, wy = cy * C.CHUNK;
          const sx = (wx - cam.x) * cam.z + cam.ox;
          const sy = (wy - cam.y) * cam.z + cam.oy;
          if (sx > cam.w + s || sy > cam.h + s || sx + s < 0 || sy + s < 0) continue;
          const ch = this.getGround(cx, cy);
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(ch.ground, sx, sy, s + 1, s + 1);
        }
      }
    },

    renderWater(ctx, cam) {
      const t = this.time;
      for (const p of this.ponds) {
        const sx = (p.x - cam.x) * cam.z + cam.ox;
        const sy = (p.y - cam.y) * cam.z + cam.oy;
        const sr = p.r * cam.z;
        if (sx > cam.w + sr || sy > cam.h + sr || sx + sr < 0 || sy + sr < 0) continue;
        const [wr, wg, wb] = this.biome.water;
        ctx.save();
        ctx.beginPath();
        // wobbly shore
        for (let a = 0; a <= 32; a++) {
          const ang = (a / 32) * Math.PI * 2;
          const rr = sr * (1 + Math.sin(ang * 3 + p.wob + t * 0.6) * 0.05 + Math.sin(ang * 5 - t * 0.9) * 0.03);
          const px = sx + Math.cos(ang) * rr, py = sy + Math.sin(ang) * rr * 0.8;
          if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = `rgba(${wr},${wg},${wb},0.85)`;
        ctx.fill();
        // shore
        ctx.strokeStyle = 'rgba(20,16,10,0.4)'; ctx.lineWidth = 3 * cam.z;
        ctx.stroke();
        // animated ripples
        if (LS.game.gfx.particles > 0.3) {
          ctx.strokeStyle = `rgba(230,244,255,${0.18 + 0.08 * Math.sin(t * 2)})`;
          ctx.lineWidth = 1.4 * cam.z;
          for (let i = 0; i < 3; i++) {
            const rr = sr * (0.3 + 0.2 * i + ((t * 0.05 + i * 0.3) % 0.2));
            ctx.beginPath();
            ctx.ellipse(sx, sy, rr, rr * 0.8, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    },

    /* giant suspended grains — the microscopic realm made visible */
    renderGrains(ctx, cam) {
      if (!this.grains.length) return;
      const [ar, ag, ab] = this.biome.accent;
      const [r0, g0, b0] = this.biome.ground;
      const zoomFade = clamp(cam.z * 0.85, 0.45, 1.25);
      for (const g of this.grains) {
        const sr = g.r * cam.z;
        const sx = (g.x - cam.x) * cam.z + cam.ox;
        const sy = (g.y - cam.y) * cam.z + cam.oy;
        if (sx + sr < 0 || sy + sr < 0 || sx - sr > cam.w || sy - sr > cam.h) continue;
        const al = (0.10 + g.depth * 0.13) * zoomFade;
        const tn = g.tone;
        const grd = ctx.createRadialGradient(sx - sr * 0.25, sy - sr * 0.3, sr * 0.15, sx, sy, sr);
        grd.addColorStop(0, `rgba(${Math.round(r0 * 0.82 + ar * 0.12 + tn * 22)},${Math.round(g0 * 0.82 + ag * 0.12 + tn * 22)},${Math.round(b0 * 0.82 + ab * 0.12 + tn * 18)},${al.toFixed(3)})`);
        grd.addColorStop(0.72, `rgba(${Math.round(r0 * 0.58 + tn * 20)},${Math.round(g0 * 0.58 + tn * 20)},${Math.round(b0 * 0.58 + tn * 16)},${(al * 0.85).toFixed(3)})`);
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.ellipse(sx, sy, sr, sr * 0.82, g.r, 0, Math.PI * 2);
        ctx.fill();
      }
    },

    /* rim of the world — jagged darkness */
    renderRim(ctx, cam) {
      const W = C.WORLD_SIZE, M = 120;
      const toS = (x, y) => ({ sx: (x - cam.x) * cam.z + cam.ox, sy: (y - cam.y) * cam.z + cam.oy });
      ctx.save();
      ctx.fillStyle = 'rgba(12,9,6,0.9)';
      const corners = [
        [[-200, -200], [W + 200, -200], [W + 200, M], [-200, M]],
        [[-200, W - M], [W + 200, W - M], [W + 200, W + 200], [-200, W + 200]],
        [[-200, -200], [M, -200], [M, W + 200], [-200, W + 200]],
        [[W - M, -200], [W + 200, -200], [W + 200, W + 200], [W - M, W + 200]],
      ];
      for (const poly of corners) {
        ctx.beginPath();
        poly.forEach((pt, i) => { const s = toS(pt[0], pt[1]); if (i === 0) ctx.moveTo(s.sx, s.sy); else ctx.lineTo(s.sx, s.sy); });
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    },
  };

  LS.world = World;
})();
