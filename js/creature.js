/* ============================================================
   LIVIN SHIT — creature engine.
   NO creature is hard-coded: bodies are grown from a genome by
   the morphology builder, skins are painted pixel by pixel, and
   every part animates. The only fixed art is the starting cell.
   ============================================================ */
window.LS = window.LS || {};
(function () {
  'use strict';
  const LS = window.LS;
  const U = LS.util;
  const { RNG, clamp, lerp } = U;
  const C = LS.CONFIG;

  /* ============================================================
     GENOME
     ============================================================ */
  function genomeFromArchetype(archKey, biomeKey, rng) {
    const A = LS.ARCHETYPES[archKey];
    const bb = LS.BIOMES[biomeKey];
    const g = {
      arch: archKey,
      segs: rng.int(A.segs[0], A.segs[1]),
      limbPairs: rng.int(A.limbs[0], A.limbs[1]),
      limbType: A.limbType,
      limbLen: rng.range(0.6, 1.1),
      limbThick: rng.range(3.0, 4.8),
      tail: rng.int(A.tail[0], A.tail[1]),
      tailLen: rng.range(0.8, 1.6),
      headScale: rng.range(1.0, 1.3),
      jaw: rng.int(A.jaw[0], A.jaw[1]),
      eyePairs: Math.max(1, Math.round((A.eyes || 2) / 2)),
      eyeSize: rng.range(0.55, 0.9),
      dorsalType: rng.int(A.dorsal[0], A.dorsal[1]),
      dorsalCount: rng.int(2, 6),
      dorsalSize: rng.range(0.6, 1.2),
      skinPattern: rng.int(0, 3),
      hue: rng.int(0, 359),
      sat: rng.range(0.25, 0.6),
      val: rng.range(0.35, 0.62),
      skinScale: rng.range(0.6, 1.6),
      rough: rng.range(0.35, 0.8),
      glow: biomeKey === 'nuclear' ? rng.range(0.15, 0.6) : rng.range(0, 0.08),
      // stats (gene scale)
      size: rng.range(A.size[0], A.size[1]),
      speed: rng.range(A.speed[0], A.speed[1]),
      damage: rng.range(A.damage[0], A.damage[1]),
      iq: rng.range(A.iq[0], A.iq[1]),
      diet: A.diet,
      longevity: rng.range(0.0, 0.35),
      resist: { rad: 0, heat: 0, cold: 0 },
      plates: 0,
      spikes: 0,
      fronds: 0,
    };
    // biome-flavored coloring
    const pal = {
      forest: [[95, 0.45, 0.4], [130, 0.3, 0.35], [35, 0.5, 0.4], [15, 0.4, 0.32]],
      desert: [[42, 0.55, 0.55], [28, 0.5, 0.5], [18, 0.45, 0.42], [50, 0.35, 0.6]],
      tundra: [[205, 0.2, 0.62], [220, 0.15, 0.55], [190, 0.22, 0.5], [230, 0.12, 0.68]],
      nuclear: [[80, 0.5, 0.35], [95, 0.55, 0.3], [110, 0.45, 0.38], [60, 0.6, 0.32]],
    }[biomeKey];
    const p = rng.pick(pal);
    g.hue = (p[0] + rng.range(-18, 18) + 360) % 360;
    g.sat = clamp(p[1] + rng.range(-0.1, 0.12), 0.1, 0.75);
    g.val = clamp(p[2] + rng.range(-0.1, 0.12), 0.2, 0.75);
    // biome resistances
    if (biomeKey === 'desert') g.resist.heat = rng.range(0.3, 0.8);
    if (biomeKey === 'tundra') g.resist.cold = rng.range(0.3, 0.8);
    if (biomeKey === 'nuclear') g.resist.rad = rng.range(0.25, 0.7);
    // dorsal type flags
    if (g.dorsalType === 1) g.spikes = 1;
    if (g.dorsalType === 2) g.plates = 1;
    if (g.dorsalType === 3) g.fronds = 1;
    if (g.dorsalType === 0) g.dorsalCount = 0;
    return g;
  }

  /* gaussian mutation influenced by pressures ------------------- */
  const FOCUS = {
    defense: { pick: (g, rng) => { g.spikes = 1; g.dorsalType = 1; g.dorsalCount = clamp(g.dorsalCount + rng.int(1, 3), 2, 9); g.dorsalSize = clamp(g.dorsalSize + rng.range(0.1, 0.4), 0.4, 1.8); g.val = clamp(g.val + 0.04, 0, 1); } },
    armor: { pick: (g, rng) => { g.plates = 1; g.dorsalType = 2; g.dorsalCount = clamp(g.dorsalCount + rng.int(1, 2), 2, 9); g.size = clamp(g.size + rng.range(0.8, 2.2), 2, 30); g.speed = clamp(g.speed - rng.range(0.5, 2), 10, 100); } },
    speed: { pick: (g, rng) => { g.speed = clamp(g.speed + rng.range(3, 8), 10, 110); g.limbLen = clamp(g.limbLen + rng.range(0.08, 0.3), 0.6, 2.1); g.tail = Math.max(g.tail, 2); g.size = clamp(g.size - rng.range(0, 0.9), 2, 30); } },
    offense: { pick: (g, rng) => { g.jaw = clamp(g.jaw + rng.int(1, 2), 0, 4); g.damage = clamp(g.damage + rng.range(1.5, 3.5), 1, 30); g.headScale = clamp(g.headScale + rng.range(0.04, 0.16), 0.9, 1.6); } },
    senses: { pick: (g, rng) => { g.eyePairs = clamp(g.eyePairs + (rng.chance(0.35) ? 1 : 0), 1, 2); g.eyeSize = clamp(g.eyeSize + rng.range(0.1, 0.3), 0.6, 1.7); g.iq = clamp(g.iq + rng.range(2, 6), 5, 99); } },
    brain: { pick: (g, rng) => { g.iq = clamp(g.iq + rng.range(4, 9), 5, 99); g.headScale = clamp(g.headScale + rng.range(0.03, 0.1), 0.9, 1.6); } },
    metabolism: { pick: (g, rng) => { g.size = clamp(g.size + rng.range(-0.6, 1.4), 2, 30); g.speed = clamp(g.speed + rng.range(1, 3), 10, 110); } },
    dietFlex: { pick: (g, rng) => { g.diet = g.diet === 0 ? 2 : g.diet === 1 ? 2 : g.diet; g.jaw = clamp(g.jaw + 1, 0, 4); } },
    hunting: { pick: (g, rng) => { g.diet = g.diet === 0 ? 2 : g.diet; g.damage = clamp(g.damage + rng.range(1, 3), 1, 30); g.speed = clamp(g.speed + rng.range(1.5, 4), 10, 110); } },
    grazing: { pick: (g, rng) => { g.diet = g.diet === 1 ? 2 : g.diet; g.size = clamp(g.size + rng.range(0.4, 1.4), 2, 30); } },
    radResist: { pick: (g, rng) => { g.resist.rad = clamp(g.resist.rad + rng.range(0.15, 0.4), 0, 1); g.plates = 1; g.glow = clamp(g.glow + rng.range(0.05, 0.2), 0, 1); } },
    heatResist: { pick: (g, rng) => { g.resist.heat = clamp(g.resist.heat + rng.range(0.15, 0.4), 0, 1); g.val = clamp(g.val - 0.05, 0.15, 0.8); } },
    coldResist: { pick: (g, rng) => { g.resist.cold = clamp(g.resist.cold + rng.range(0.15, 0.4), 0, 1); g.fronds = 1; g.dorsalType = 3; g.dorsalCount = clamp(g.dorsalCount + 2, 2, 9); g.size = clamp(g.size + rng.range(0.3, 1.4), 2, 30); } },
    longevity: { pick: (g, rng) => { g.longevity = clamp(g.longevity + rng.range(0.04, 0.12), 0, 0.5); } },
    skinShift: { pick: (g, rng) => { g.hue = (g.hue + rng.range(-40, 40) + 360) % 360; g.skinPattern = rng.int(0, 3); } },
    growLimb: { pick: (g, rng) => { g.limbPairs = clamp(g.limbPairs + 1, 0, 3); } },
    growSeg: { pick: (g, rng) => { g.segs = clamp(g.segs + 1, 2, 7); } },
  };

  function mutateGenome(base, focusKeys, rng) {
    // deep copy
    const g = JSON.parse(JSON.stringify(base));
    for (const k of focusKeys) FOCUS[k].pick(g, rng);
    // light universal drift
    g.size = clamp(g.size + rng.gauss(0, 0.5), 2, 30);
    g.speed = clamp(g.speed + rng.gauss(0, 1.5), 10, 110);
    g.damage = clamp(g.damage + rng.gauss(0, 0.5), 1, 30);
    g.iq = clamp(g.iq + rng.gauss(0, 2), 5, 99);
    g.sat = clamp(g.sat + rng.gauss(0, 0.04), 0.08, 0.8);
    g.val = clamp(g.val + rng.gauss(0, 0.04), 0.15, 0.8);
    if (rng.chance(0.5)) g.skinPattern = rng.int(0, 3);
    if (rng.chance(0.35)) g.hue = (g.hue + rng.gauss(0, 12) + 360) % 360;
    return g;
  }

  /* ============================================================
     SKIN — painted pixel by pixel per creature
     ============================================================ */
  function paintSkin(g, texRes) {
    const S = Math.round(64 * clamp(texRes, 0.5, 1));
    const cnv = U.makeCanvas(S, S);
    const ctx = cnv.getContext('2d');
    const img = ctx.createImageData(S, S);
    const d = img.data;
    const h = g.hue / 360, s = g.sat, v = g.val;
    // hsl -> rgb precompute helpers
    const rng = new RNG('skin:' + g.seedTag + ':' + g.hue + ':' + g.skinPattern);
    for (let py = 0; py < S; py++) {
      for (let px = 0; px < S; px++) {
        const u = px / S, w = py / S;
        let hh = h, ss = s, vv = v;
        const n = U.fbm(px * 0.18, py * 0.18, 3);
        const n2 = U.vnoise(px * 0.7, py * 0.7);
        // pattern overlays
        if (g.skinPattern === 0) { // mottle
          const m = U.fbm(px * 0.06, py * 0.06, 3);
          vv = clamp(vv + (m - 0.5) * 0.32, 0.1, 0.95);
        } else if (g.skinPattern === 1) { // spots
          const cellX = Math.floor(px / S * 3), cellY = Math.floor(py / S * 3);
          const cxp = (cellX + 0.5) / 3 * S, cyp = (cellY + 0.5) / 3 * S;
          const dd = Math.hypot(px - cxp, py - cyp) / (S * 0.21);
          if (dd < 1 + n2 * 0.3) vv = clamp(vv * 0.55, 0.05, 0.95);
          vv = clamp(vv + (n - 0.5) * 0.08, 0.1, 0.95);
        } else if (g.skinPattern === 2) { // stripes
          const band = Math.sin((px * 0.7 + py * 0.12 + n * 6) * 0.62);
          if (band > 0.3) vv = clamp(vv * 0.55, 0.05, 0.95);
          vv = clamp(vv + (n2 - 0.5) * 0.06, 0.1, 0.95);
        } else { // plain
          vv = clamp(vv + (n - 0.5) * 0.14, 0.1, 0.95);
        }
        vv = clamp(vv + (n2 - 0.5) * 0.14 * g.rough, 0.08, 0.95);
        // hsl to rgb
        const [r, gg, b] = hslToRgb(hh, ss, vv);
        const i = (py * S + px) * 4;
        let R = r, G = gg, B = b;
        if (g.glow > 0.1 && n > 0.72) { // glow veins (nuclear)
          R = lerp(R, 154, 0.7); G = lerp(G, 208, 0.7); B = lerp(B, 66, 0.7);
        }
        d[i] = R; d[i + 1] = G; d[i + 2] = B; d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return cnv;
  }

  function hslToRgb(h, s, l) {
    let r, g, b;
    if (s === 0) { r = g = b = l; }
    else {
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1 / 3); g = hue2rgb(p, q, h); b = hue2rgb(p, q, h - 1 / 3);
    }
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  }
  function hue2rgb(p, q, t) {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  }

  /* ============================================================
     CREATURE — shared by mobs and the player
     ============================================================ */
  let NEXT_ID = 1;

  class Creature {
    constructor(genome, x, y, opts = {}) {
      this.id = NEXT_ID++;
      this.genome = genome;
      this.x = x; this.y = y;
      this.vx = 0; this.vy = 0;
      this.angle = Math.random() * Math.PI * 2;
      this.hp = this.maxHp();
      this.age = opts.age || 0;
      this.hunger = opts.hunger || 0.3;
      this.state = 'wander';
      this.stateTime = 0;
      this.decideT = Math.random() * 0.5;
      this.target = null;
      this.wanderX = x; this.wanderY = y;
      this.biteCd = 0;
      this.hurtT = 0;
      this.eatT = 0;
      this.gaitPhase = Math.random() * Math.PI * 2;
      this.dead = false;
      this.deadT = 0;
      this.cause = '';
      this.spawnT = 0.45;        // pop-in animation
      this.isPlayer = !!opts.isPlayer;
      this.speciesKey = opts.speciesKey || '';
      this.speciesName = opts.speciesName || '';
      this.name = opts.name || U.creatureName(new RNG('name' + this.id));
      this.offCam = 0;
      this.farT = Math.random() * 0.5;
      this.lastFootprint = 0;
      this.manual = null;        // manual steering vec for player
      this.fleeZig = 0;
      // continuous gut: 0 = pure herbivore, 1 = pure carnivore — drifts with real meals
      this.dietVal = opts.dietVal != null ? opts.dietVal
        : (genome.diet === 1 ? 0.82 : genome.diet === 2 ? 0.5 : 0.14);
      this.kin = !!opts.kin;             // member of the player's bloodline
      this.breedCd = 2 + Math.random() * 4;
      this.growT = opts.growT != null ? opts.growT : 1;  // 0 = newborn, 1 = adult
      this.meatT = 999; this.plantT = 999;   // world-seconds since last meal of each kind
      this.buildGeometry();
      this.buildSkin();
    }

    /* ---------- derived ---------- */
    bodyR() {
      const base = 6 + this.genome.size * 0.55;
      return this.growT < 1 ? base * lerp(0.55, 1, this.growT) : base;
    }
    maxHp() { return 40 + this.genome.size * 6 + (this.genome.plates ? 26 : 0) + (this.genome.spikes ? 8 : 0); }
    deathAge() {
      const A = LS.ARCHETYPES[this.genome.arch] || { deathAge: 1 };
      return C.DEATH_AGE_BASE * (A.deathAge || 1) * (0.82 + this.genome.longevity) * (this.genome.size > 16 ? 1.08 : 1);
    }
    deathAgeRange() { const d = this.deathAge(); return [d * 0.87, d * 1.13]; }
    moveSpeed() { return this.genome.speed * (this.hunger > 0.9 ? 0.7 : 1) * (this.age > this.deathAge() * 0.9 ? 0.75 : 1); }
    diet() { return this.dietVal < 0.33 ? 0 : this.dietVal > 0.62 ? 1 : 2; }
    isPredator() { return this.dietVal > 0.4; }
    hungerRate() { return lerp(0.007, 0.0105, this.dietVal); }

    /* ---------- geometry & skin (rebuilt on evolution) ---------- */
    buildGeometry() {
      const g = this.genome;
      const R = this.bodyR();
      const n = g.segs;
      this.segR = [];
      for (let i = 0; i < n; i++) {
        // profile: head bigger, mid full, tail tapers
        const t = i / (n - 1 || 1);
        let f = i === 0 ? g.headScale : lerp(1.0, 0.34, Math.pow(t, 1.25));
        if (i === 1) f = Math.max(f, lerp(g.headScale, 1, 0.45));
        this.segR.push(R * f);
      }
      this.segGap = R * 0.72;
      this.bodyLen = this.segGap * (n - 1) + R * 1.1;
      this.skinPatternCnv = null;
      this.pat = null;
    }
    buildSkin() {
      this.genome.seedTag = this.genome.seedTag || U.seedTag(this.speciesKey + ':' + this.id + ':' + this.genome.hue);
      this.skinPatternCnv = paintSkin(this.genome, LS.game ? LS.game.gfx.texRes : 1);
      this.pat = null; // created lazily on first draw with target ctx
    }

    /* ============================================================
        AI
     ============================================================ */
    update(dt, ctxData) {
      // clocks: dt = real; sdt = movement/world (follows slider, capped); ldt = biology (capped)
      const { world, hash, mobs, player } = ctxData;
      const sdt = ctxData.sdt != null ? ctxData.sdt : dt;
      const ldt = ctxData.ldt != null ? ctxData.ldt : dt;
      if (this.dead) { this.deadT += dt; return; }
      if (this.spawnT > 0) this.spawnT = Math.max(0, this.spawnT - dt);
      if (this.hurtT > 0) this.hurtT -= ldt;
      if (this.biteCd > 0) this.biteCd -= ldt;
      if (this.eatT > 0) this.eatT -= ldt;
      if (this.breedCd > 0) this.breedCd -= ldt;
      this.meatT += ldt; this.plantT += ldt;
      if (this.growT < 1) this.growT = Math.min(1, this.growT + ldt * 0.09);

      // aging
      this.age += C.AGE_YPS * ldt;
      if (!this.isPlayer && this.age >= this.deathAge()) { this.die('old age', ctxData); return; }

      // hunger (biological clock)
      this.hunger = clamp(this.hunger + ldt * this.hungerRate(), 0, 1);
      if (this.hunger > 0.98) {
        this.hp -= dt * 3;
        if (this.isPlayer) ctxData.onStarve && ctxData.onStarve(this);
        if (this.hp <= 0) { this.die('starvation', ctxData); return; }
      } else if (this.hp < this.maxHp() && this.hunger < 0.7) {
        this.hp = Math.min(this.maxHp(), this.hp + dt * 1.4);
      }

      // hazards & ponds
      const hz = world.hazardAt(this.x, this.y);
      if (hz) {
        const resist = hz.type === 'radpool' ? this.genome.resist.rad : hz.type === 'spines' ? this.genome.resist.heat * 0.5 : 0;
        const dmg = (hz.type === 'radpool' ? 7 : hz.type === 'thinice' ? 9 : 5) * (1 - resist * 0.85);
        this.hp -= dmg * ldt;
        if (this.isPlayer) ctxData.onHazard && ctxData.onHazard(this, hz);
        if (Math.random() < dt * 6) {
          const col = hz.type === 'radpool' ? '#9fb03a' : hz.type === 'thinice' ? '#bfe0ff' : '#7a4a2a';
          LS.particles.spawn(hz.type === 'radpool' ? 'glowmote' : 'crumb', this.x + U.RNG_RANGE(-8, 8), this.y + U.RNG_RANGE(-8, 8), { col, size: 2.4, life: 0.7, vy: -18 });
        }
        if (this.hp <= 0) { this.die(hz.type, ctxData); return; }
      }
      const pond = world.pondAt(this.x, this.y);
      const inPond = !!pond;

      // diet drift: real meals move the gut, desperation moves it faster
      if (this.hunger > 0.85) {
        const nearFoods = world.foodsNear(this.x, this.y, 120 + this.genome.iq);
        const hasFlora = nearFoods.some((f) => f.type !== 'meat');
        if (!hasFlora) this.dietVal = clamp(this.dietVal + ldt * 0.022, 0, 1);   // no flora in sight -> taste for blood
      }
      if (this.dietVal > 0.62 && this.meatT > 34) this.dietVal = clamp(this.dietVal - ldt * 0.012, 0, 1); // meatless too long -> gut drifts back
      if (this.dietVal < 0.33 && this.plantT > 40 && this.hunger > 0.7) this.dietVal = clamp(this.dietVal + ldt * 0.008, 0, 1);

      // reproduction: two fed adults of one line make new life — fast
      if (this.breedCd <= 0 && this.growT >= 0.85 && this.age >= C.BREED.adultAge && this.hunger < C.BREED.hungerMax) {
        this.tryBreed(ctxData);
      }

      // decisions (real-time cadence so AI cost stays flat at any speed)
      this.decideT -= dt;
      if (this.decideT <= 0) {
        this.decideT = lerp(0.55, 0.22, clamp(this.genome.iq / 99, 0, 1)) + Math.random() * 0.15;
        this.decide(ctxData);
      }

      // steering
      let dx = 0, dy = 0, want = 0;
      if (this.isPlayer && this.manual) {
        dx = this.manual.x; dy = this.manual.y; want = Math.hypot(dx, dy);
      } else if (this.state === 'flee' && this.target) {
        dx = this.x - this.target.x; dy = this.y - this.target.y;
        this.fleeZig += dt * 6;
        const zig = (this.genome.iq > 40 ? Math.sin(this.fleeZig) * 0.55 : 0);
        const a = Math.atan2(dy, dx) + zig;
        dx = Math.cos(a); dy = Math.sin(a); want = 1;
      } else if (this.state === 'hunt' && this.target && !this.target.dead) {
        dx = this.target.x - this.x; dy = this.target.y - this.y; want = 1;
        const d = Math.hypot(dx, dy);
        if (d < this.bodyR() + this.target.bodyR() + 6 && this.biteCd <= 0) {
          this.attack(this.target, ctxData);
        }
      } else if ((this.state === 'forage') && this.target) {
        dx = this.target.x - this.x; dy = this.target.y - this.y; want = Math.hypot(dx, dy) > this.bodyR() + 8 ? 0.6 : 0;
        const d = Math.hypot(dx, dy);
        if (d <= this.bodyR() + (this.target.r || 8) + 6) {
          // eat plant / meat
          this.eatT = 0.4;
          if (this.target.amount !== undefined) {
            const rate = 0.5 * ldt;
            this.target.amount = Math.max(0, this.target.amount - rate * 1.6);
            this.hunger = clamp(this.hunger - rate * 1.7, 0, 1);
            const isMeat = this.target.type === 'meat';
            if (isMeat) { this.dietVal = clamp(this.dietVal + ldt * 0.05, 0, 1); this.meatT = 0; }
            else { this.dietVal = clamp(this.dietVal - ldt * 0.03, 0, 1); this.plantT = 0; }
            if (this.isPlayer) ctxData.onEat && ctxData.onEat(this, this.target);
            if (Math.random() < dt * 10) {
              LS.particles.spawn('crumb', this.target.x + U.RNG_RANGE(-4, 4), this.target.y + U.RNG_RANGE(-4, 4), {
                col: isMeat ? '#a85a3a' : '#8aa04a', size: 2, life: 0.6, vx: U.RNG_RANGE(-14, 14), vy: U.RNG_RANGE(-20, -4),
              });
            }
            if (this.target.amount <= 0.01 && this.target.decay) this.target.gone = true;
            if (!this.target.decay) this.target.regrow = 0;
          }
        }
      } else if (this.state === 'wander') {
        dx = this.wanderX - this.x; dy = this.wanderY - this.y;
        const d = Math.hypot(dx, dy);
        if (d < 30) { this.pickWander(world); }
        want = 0.45;
      } else if (this.state === 'rest') {
        want = 0;
      }

      // normalize + hazard avoidance (pond slowdown happens in the integrator)
      let hx = 0, hy = 0, sp = 0;
      if (want > 0) {
        const d = Math.hypot(dx, dy) || 1;
        hx = dx / d; hy = dy / d;
        // avoid hazards ahead
        const ahead = 26 + this.genome.iq * 0.2;
        const hza = world.hazardAt(this.x + hx * ahead, this.y + hy * ahead);
        if (hza && !(hz && hza === hz)) {
          const awayA = Math.atan2(this.y - hza.y, this.x - hza.x);
          const cur = Math.atan2(hy, hx);
          const na = cur + clamp(Math.atan2(Math.sin(awayA - cur), Math.cos(awayA - cur)) * 0.5, -0.9, 0.9);
          hx = Math.cos(na); hy = Math.sin(na);
        }
        sp = this.moveSpeed() * want;
      }

      // integrate + bounds — substepped on the movement clock so high speed
      // stays physical (no tunneling) without per-frame AI cost
      const M = 150;
      const steps = clamp(Math.ceil(sdt / 0.1), 1, 8);
      const st = sdt / steps;
      for (let s2 = 0; s2 < steps; s2++) {
        if (sp > 0) {
          const pk = inPond ? 0.45 : 1;
          this.vx = lerp(this.vx, hx * sp * pk, clamp(4.2 * st, 0, 1));
          this.vy = lerp(this.vy, hy * sp * pk, clamp(4.2 * st, 0, 1));
        } else {
          this.vx *= Math.pow(0.0008, st); this.vy *= Math.pow(0.0008, st);
        }
        this.x = clamp(this.x + this.vx * st, M, C.WORLD_SIZE - M);
        this.y = clamp(this.y + this.vy * st, M, C.WORLD_SIZE - M);
      }

      // face movement
      const spd = Math.hypot(this.vx, this.vy);
      if (spd > 3) {
        const ta = Math.atan2(this.vy, this.vx);
        let da = ta - this.angle;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        this.angle += da * clamp(sdt * 7, 0, 1);
      }
      this.gaitPhase += sdt * (2.6 + spd * 0.085);
      if (spd > 12 && LS.game.gfx.footprints && Math.random() < dt * 4) {
        LS.particles.spawn('footprint', this.x - Math.cos(this.angle) * this.bodyR() * 0.6, this.y - Math.sin(this.angle) * this.bodyR() * 0.6, { life: 3.2, rot: this.angle });
      }
    }

    pickWander(world) {
      const rng = Math.random;
      const a = rng() * Math.PI * 2;
      const r = 200 + rng() * 420;
      this.wanderX = clamp(this.x + Math.cos(a) * r, 170, C.WORLD_SIZE - 170);
      this.wanderY = clamp(this.y + Math.sin(a) * r, 170, C.WORLD_SIZE - 170);
    }

    decide(ctxData) {
      const { world, hash, player } = ctxData;
      const iq = this.genome.iq;
      const perc = 120 + iq * 2.4;
      const g = this.genome;

      // 1. threat check — who can eat me
      const threat = hash.queryNearest(this.x, this.y, perc * (0.7 + iq / 140), (m) => {
        if (m === this || m.dead) return false;
        if (!m.isPredator()) return false;
        const adv = (m.genome.damage * m.genome.size) / (this.genome.damage * this.genome.size + 1);
        return adv > 0.8 && m.genome.speed > this.genome.speed * 0.55;
      });
      if (threat && (this.hunger < 0.92 || threat.genome.damage > this.genome.damage * 1.4)) {
        this.state = 'flee'; this.target = threat;
        return;
      }

      // 2. hunger — driven by the continuous gut (dietVal)
      const dv = this.dietVal;
      const huntAt = dv > 0.62 ? 0.34 : dv > 0.4 ? 0.42 : 1.1;   // herbivores never hunt
      if (this.hunger > huntAt) {
        // hunt: nearest suitable prey (never your own kind, never your own line)
        if (dv > 0.4) {
          const prey = hash.queryNearest(this.x, this.y, perc, (m) => {
            if (m === this || m.dead) return false;
            if (m.speciesKey === this.speciesKey || (m.kin && this.kin)) return false;
            if (m.genome.diet === 1 && dv < 0.75) return false;    // a fussy gut avoids hunters
            if (m.genome.size > this.genome.size * 1.75) return false;
            return true;
          });
          if (prey) { this.state = 'hunt'; this.target = prey; return; }
        }
        const foods = world.foodsNear(this.x, this.y, perc);
        // scavenge carrion once the gut tolerates meat
        if (dv > 0.25) {
          let meat = null, md = 1e12;
          for (const f of foods) {
            if (f.type !== 'meat') continue;
            const d = U.dist2(f.x, f.y, this.x, this.y);
            if (d < md) { md = d; meat = f; }
          }
          if (meat) { this.state = 'forage'; this.target = meat; return; }
        }
        // flora: every gut still tolerates plants unless fully committed carnivore
        if (dv < 0.85 || this.hunger > 0.9) {
          let best = null, bd = 1e12;
          for (const f of foods) {
            if (f.type === 'meat') continue;
            const d = U.dist2(f.x, f.y, this.x, this.y);
            if (d < bd) { bd = d; best = f; }
          }
          if (best) { this.state = 'forage'; this.target = best; return; }
        }
      }

      // 3. rest if safe & full-ish
      if (this.hunger < 0.4 && Math.random() < 0.3 + (1 - this.genome.speed / 110) * 0.3) {
        this.state = 'rest';
        return;
      }
      if (this.state !== 'wander') { this.state = 'wander'; this.pickWander(world); this.target = null; }
    }

    attack(prey, ctxData) {
      this.biteCd = 0.85;
      this.eatT = 0.35;
      const dmg = this.genome.damage * (0.75 + Math.random() * 0.5) * (prey.isPlayer ? 1 : 1);
      prey.hp -= dmg;
      prey.hurtT = 0.3;
      // knockback
      const a = Math.atan2(prey.y - this.y, prey.x - this.x);
      prey.vx += Math.cos(a) * 90; prey.vy += Math.sin(a) * 90;
      if (prey.isPlayer || this.isPlayer) {
        LS.audio.play('bite', { vol: 0.8 });
        ctxData.onBite && ctxData.onBite(this, prey, dmg);
      }
      LS.particles.burst('bloodbit', prey.x, prey.y, 4, { col: '#8a2a1a', speed: 60, life: 0.7, size: 2 });
      if (prey.hp <= 0 && !prey.dead) {
        prey.die('predation:' + this.speciesName, ctxData, this);
      }
    }

    die(cause, ctxData, killer) {
      if (this.dead) return;
      this.dead = true;
      this.cause = cause;
      this.deadT = 0;
      // corpse as meat
      const meat = {
        x: this.x, y: this.y, type: 'meat',
        amount: this.genome.size * 0.45, max: this.genome.size * 0.45,
        decay: true, decayT: 0, r: this.bodyR() * 0.7,
      };
      ctxData.addCorpse && ctxData.addCorpse(meat);
      ctxData.onDeath && ctxData.onDeath(this, cause, killer);
      LS.particles.burst('crumb', this.x, this.y, 8, { col: '#6a7d3a', speed: 46, life: 1.0, size: 2.6 });
    }

    /* ---------- reproduction: two fed adults of one line make new life ---------- */
    tryBreed(ctxData) {
      const hash = ctxData.hash;
      const mate = hash.queryNearest(this.x, this.y, C.BREED.radius, (m) => {
        if (m === this || m.dead) return false;
        if (m.speciesKey !== this.speciesKey) return false;
        if (!!m.kin !== !!this.kin) return false;
        if (m.breedCd > 0 || m.growT < 0.85 || m.age < C.BREED.adultAge) return false;
        if (m.hunger > C.BREED.hungerMax) return false;
        return true;
      });
      if (!mate) return;
      if (!ctxData.canBreed || !ctxData.canBreed(this, mate)) return;
      this.breedCd = C.BREED.cooldown * (0.8 + Math.random() * 0.5);
      mate.breedCd = C.BREED.cooldown * (0.8 + Math.random() * 0.5);
      const n = C.BREED.litterMin + Math.floor(Math.random() * (C.BREED.litterMax - C.BREED.litterMin + 1));
      const rng = new RNG('bred:' + this.id + ':' + mate.id + ':' + Math.floor(Math.random() * 1e9));
      for (let i = 0; i < n; i++) {
        const cx = (this.x + mate.x) / 2 + U.RNG_RANGE(-18, 18);
        const cy = (this.y + mate.y) / 2 + U.RNG_RANGE(-18, 18);
        const baby = LS.creature.makeOffspring(this, mate, cx, cy, rng);
        if (baby) ctxData.addOffspring(baby, baby.speciesKey);
      }
      this.hunger = clamp(this.hunger + 0.12, 0, 1);
      mate.hunger = clamp(mate.hunger + 0.12, 0, 1);
      ctxData.onBreed && ctxData.onBreed(this, mate);
    }
  }

  /* small rng range helper used above */
  function rngRange(a, b) { return a + Math.random() * (b - a); }
  U.RNG_RANGE = rngRange;

  /* ============================================================
     REPRODUCTION — blend two genomes, grow a new body
     ============================================================ */
  function blendGenomes(a, b, rng) {
    const ga = a.genome || a, gb = b.genome || b;
    const g = JSON.parse(JSON.stringify(ga));
    for (const k of ['size','speed','damage','iq','longevity','sat','val','limbLen','limbThick','tailLen','headScale','eyeSize','dorsalSize','skinScale','rough','glow']) {
      if (typeof g[k] === 'number' && typeof gb[k] === 'number') {
        g[k] = (g[k] + gb[k]) / 2 + rng.gauss(0, Math.abs(g[k]) * 0.06 + 0.04);
      }
    }
    g.segs = rng.chance(0.5) ? g.segs : gb.segs;
    g.tail = rng.chance(0.5) ? g.tail : gb.tail;
    g.jaw = Math.round((g.jaw + gb.jaw) / 2);
    g.hue = ((g.hue + gb.hue) / 2 + rng.gauss(0, 10) + 360) % 360;
    g.size = clamp(g.size, 2, 30);
    g.speed = clamp(g.speed, 10, 110);
    g.damage = clamp(g.damage, 1, 30);
    g.iq = clamp(g.iq, 5, 99);
    g.sat = clamp(g.sat, 0.08, 0.8);
    g.val = clamp(g.val, 0.15, 0.8);
    return g;
  }

  function makeOffspring(pa, pb, x, y, rng) {
    const kin = !!pa.kin && !!pb.kin;
    let genome, speciesKey, speciesName;
    if (pa.speciesKey === 'protocell') {
      genome = JSON.parse(JSON.stringify(pa.genome));
      speciesKey = 'protocell'; speciesName = 'Protocell';
    } else {
      genome = blendGenomes(pa, pb, rng);
      genome.seedTag = U.seedTag('bred:' + rng.next());
      speciesKey = pa.speciesKey; speciesName = pa.speciesName;
    }
    const baby = new Creature(genome, x, y, {
      speciesKey, speciesName, kin, growT: 0,
      dietVal: clamp(((pa.dietVal != null ? pa.dietVal : 0.2) + (pb.dietVal != null ? pb.dietVal : 0.2)) / 2 + rng.gauss(0, 0.05), 0, 1),
    });
    baby.age = 0;
    return baby;
  }

  /* ============================================================
     SPATIAL HASH
     ============================================================ */
  class SpatialHash {
    constructor(cell) { this.cell = cell; this.map = new Map(); }
    clear() { this.map.clear(); }
    key(cx, cy) { return cx * 4096 + cy; }
    insert(m) {
      const cx = Math.floor(m.x / this.cell), cy = Math.floor(m.y / this.cell);
      const k = this.key(cx, cy);
      let arr = this.map.get(k);
      if (!arr) { arr = []; this.map.set(k, arr); }
      arr.push(m);
    }
    queryNearest(x, y, r, filter) {
      let best = null, bd = r * r;
      const c0x = Math.floor((x - r) / this.cell), c1x = Math.floor((x + r) / this.cell);
      const c0y = Math.floor((y - r) / this.cell), c1y = Math.floor((y + r) / this.cell);
      for (let cy = c0y; cy <= c1y; cy++) {
        for (let cx = c0x; cx <= c1x; cx++) {
          const arr = this.map.get(this.key(cx, cy));
          if (!arr) continue;
          for (const m of arr) {
            if (filter && !filter(m)) continue;
            const d = U.dist2(x, y, m.x, m.y);
            if (d < bd) { bd = d; best = m; }
          }
        }
      }
      return best;
    }
    queryAll(x, y, r, filter, out) {
      out = out || [];
      const c0x = Math.floor((x - r) / this.cell), c1x = Math.floor((x + r) / this.cell);
      const c0y = Math.floor((y - r) / this.cell), c1y = Math.floor((y + r) / this.cell);
      for (let cy = c0y; cy <= c1y; cy++) {
        for (let cx = c0x; cx <= c1x; cx++) {
          const arr = this.map.get(this.key(cx, cy));
          if (!arr) continue;
          for (const m of arr) {
            if (filter && !filter(m)) continue;
            if (U.dist2(x, y, m.x, m.y) <= r * r) out.push(m);
          }
        }
      }
      return out;
    }
  }

  /* ============================================================
     PLAYER CELL (stage 0) — the only hand-made creature
     ============================================================ */
  class PlayerCell extends Creature {
    constructor(x, y, opts = {}) {
      const rng = new RNG('protocell-0' + (opts.isPlayer === false ? ':mate' + Math.floor(Math.random() * 9999) : ''));
      const g = {
        arch: 'grazer', seedTag: 'PROTO-CELL',
        segs: 1, limbPairs: 0, limbType: 0, limbLen: 0.6, limbThick: 2,
        tail: 0, tailLen: 0, headScale: 1, jaw: 0, eyePairs: 0, eyeSize: 0,
        dorsalType: 0, dorsalCount: 0, dorsalSize: 0,
        skinPattern: 0, hue: 172, sat: 0.45, val: 0.55, skinScale: 1, rough: 0.4,
        glow: 0.12,
        size: 3, speed: 46, damage: 1.5, iq: 22, diet: 0, longevity: 0.1,
        resist: { rad: 0.1, heat: 0.2, cold: 0.2 }, plates: 0, spikes: 0, fronds: 0,
      };
      super(g, x, y, { isPlayer: opts.isPlayer !== false, kin: opts.kin !== false });
      this.speciesKey = 'protocell';
      this.speciesName = 'Protocell';
      this.name = U.creatureName(new RNG('cellname' + Date.now() % 9999));
      this.cellR = C.MICRO.protoR0;
    }
    bodyR() { return this.cellR; }
    maxHp() { return 40 + this.genome.size * 6; }
    buildGeometry() { this.segR = [this.bodyR()]; this.bodyLen = this.bodyR() * 2; }
    draw(ctx, cam, t) { drawCell(ctx, this, cam, t); }
  }

  function drawCell(ctx, cr, cam, t) {
    const sx = (cr.x - cam.x) * cam.z + cam.ox;
    const sy = (cr.y - cam.y) * cam.z + cam.oy;
    const R = cr.bodyR() * cam.z;
    const wob = (a, f, amp) => R * (1 + Math.sin(a * f + t * 2.4) * amp + Math.sin(a * (f + 2) - t * 1.7) * amp * 0.6);
    // shadow — follows the real top-down sun
    const SUN = (LS.game && LS.game.sun) || { dx: 0.45, dy: 0.6, len: 1, alpha: 0.3 };
    ctx.fillStyle = `rgba(10,10,8,${SUN.alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(sx + SUN.dx * SUN.len * 5 * cam.z + 2 * cam.z, sy + SUN.dy * SUN.len * 5 * cam.z + 3 * cam.z, R * 0.95, R * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    // cilia
    ctx.strokeStyle = 'rgba(140,210,220,0.6)'; ctx.lineWidth = 1.2 * cam.z;
    ctx.beginPath();
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const r0 = wob(a, 3, 0.06);
      const r1 = r0 + (3.4 + Math.sin(t * 5 + i * 1.3) * 1.8) * cam.z;
      ctx.moveTo(sx + Math.cos(a) * r0, sy + Math.sin(a) * r0);
      ctx.lineTo(sx + Math.cos(a + Math.sin(t * 2 + i) * 0.18) * r1, sy + Math.sin(a + Math.sin(t * 2 + i) * 0.18) * r1);
    }
    ctx.stroke();
    // membrane
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const r = wob(a, 3, 0.06);
      const px = sx + Math.cos(a) * r, py = sy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const grad = ctx.createRadialGradient(sx - R * 0.3, sy - R * 0.35, R * 0.2, sx, sy, R);
    grad.addColorStop(0, 'rgba(190,235,240,0.95)');
    grad.addColorStop(0.7, 'rgba(110,185,195,0.85)');
    grad.addColorStop(1, 'rgba(70,130,145,0.9)');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(230,250,255,0.8)'; ctx.lineWidth = 1.6 * cam.z; ctx.stroke();
    // nucleus
    const ng = ctx.createRadialGradient(sx + 2, sy - 2, 1, sx + 2, sy - 2, R * 0.42);
    ng.addColorStop(0, '#e6f7d8'); ng.addColorStop(1, '#8ab86a');
    ctx.fillStyle = ng;
    ctx.beginPath(); ctx.arc(sx + 2, sy - 2, R * 0.4 * (1 + Math.sin(t * 1.8) * 0.05), 0, Math.PI * 2); ctx.fill();
    // organelles
    ctx.fillStyle = 'rgba(220,240,210,0.7)';
    for (let i = 0; i < 5; i++) {
      const a = i * 1.7 + t * 0.5;
      const rr = R * 0.62;
      ctx.beginPath(); ctx.arc(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr, 1.6 * cam.z, 0, Math.PI * 2); ctx.fill();
    }
  }

  /* ============================================================
     RENDERER — the procedural body drawer
     ============================================================ */
  function drawCreature(ctx, cr, cam, t, gfx) {
    const g = cr.genome;
    if (cr.dead) {
      drawCorpse(ctx, cr, cam, gfx);
      return;
    }
    const sx = (cr.x - cam.x) * cam.z + cam.ox;
    const sy = (cr.y - cam.y) * cam.z + cam.oy;
    const z = cam.z;
    const R = cr.bodyR() * z;
    if (sx < -R * 4 || sy < -R * 4 || sx > cam.w + R * 4 || sy > cam.h + R * 4) return;

    const spd = Math.hypot(cr.vx, cr.vy);
    const moving = spd > 6;
    const breathe = 1 + Math.sin(t * 2.1 + cr.id) * 0.025;
    const popIn = cr.spawnT > 0 ? 1 - U.smooth(cr.spawnT / 0.45) : 1;
    const scale = popIn * breathe * (1 + cr.hurtT * 0.25 * Math.sin(cr.hurtT * 40));
    const headLunge = (cr.eatT > 0 ? Math.sin(clamp(cr.eatT / 0.35, 0, 1) * Math.PI) * 0.35 : 0);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(cr.angle);
    ctx.scale(scale, scale);

    // --- shadow: real top-down sun (soft blob on potato)
    ctx.save();
    ctx.rotate(-cr.angle);
    const SUN = (LS.game && LS.game.sun) || { dx: 0.45, dy: 0.6, len: 1, alpha: 0.3 };
    const dirShadow = gfx && gfx.shadows;
    const hgt = 0.5 + g.size * 0.03;
    const sox = SUN.dx * SUN.len * hgt * z * (dirShadow ? 2.6 : 1) + 2 * z;
    const soy = SUN.dy * SUN.len * hgt * z * (dirShadow ? 2.6 : 1) + 3 * z;
    ctx.fillStyle = `rgba(10,9,6,${(dirShadow ? SUN.alpha : 0.3).toFixed(3)})`;
    ctx.beginPath(); ctx.ellipse(sox, soy, R * (1.25 + g.segs * 0.2), R * 0.92, Math.atan2(SUN.dy, SUN.dx), 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // pattern fill
    if (!cr.pat) {
      cr.pat = ctx.createPattern(cr.skinPatternCnv, 'repeat');
    }

    const n = g.segs;
    const segR = cr.segR.map((r) => r * z);
    const gap = cr.segGap * z;
    const outline = shade(g.hue, g.sat, g.val, -0.55);
    const lite = shade(g.hue, g.sat, g.val, 0.28);

    // ---- tail (behind body, flush on the rear segment, sway locked to the gait)
    if (g.tail > 0) {
      const tailBase = (n > 1 ? -gap * (n - 2) * 0.92 : gap * 0.55) - segR[n - 1] * 0.78;
      const sway = Math.sin(cr.gaitPhase * 1.6 + cr.id) * (moving ? 5 : 2) * z * g.tailLen;
      const tl = g.tailLen * (10 + R * 0.7);
      ctx.strokeStyle = shade(g.hue, g.sat, g.val, -0.2);
      ctx.lineCap = 'round';
      if (g.tail === 3) { // whip
        ctx.lineWidth = 2.4 * z;
        ctx.beginPath();
        ctx.moveTo(tailBase, 0);
        ctx.quadraticCurveTo(tailBase - tl * 0.6, sway * 0.5, tailBase - tl, sway);
        ctx.stroke();
        ctx.lineWidth = 1.1 * z;
        ctx.strokeStyle = lite;
        ctx.beginPath();
        ctx.moveTo(tailBase - tl * 0.3, sway * 0.3);
        ctx.quadraticCurveTo(tailBase - tl * 0.7, sway * 0.7, tailBase - tl, sway);
        ctx.stroke();
      } else if (g.tail === 2) { // paddle
        ctx.fillStyle = cr.pat || shade(g.hue, g.sat, g.val, 0);
        ctx.beginPath();
        ctx.ellipse(tailBase - tl * 0.45, sway * 0.6, tl * 0.55, segR[n - 1] * 0.85, Math.atan2(sway, tl * 0.5), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = outline; ctx.lineWidth = 1.2 * z; ctx.stroke();
      } else { // stub
        ctx.fillStyle = shade(g.hue, g.sat, g.val, -0.15);
        ctx.beginPath(); ctx.ellipse(tailBase - 2 * z, 0, 4 * z * g.tailLen, segR[n - 1] * 0.6, 0, 0, Math.PI * 2); ctx.fill();
      }
    }

    // ---- limbs (behind body fill, visible sticking out)
    const legW = g.limbThick * z * 1.2;
    for (let li = 0; li < g.limbPairs; li++) {
      const si = clamp(1 + li, 1, n - 1);
      const bx = -gap * si;
      const br = segR[si];
      for (const side of [-1, 1]) {
        const phase = cr.gaitPhase + li * Math.PI * 0.9 + (side > 0 ? Math.PI : 0);
        const swing = moving ? Math.sin(phase) : Math.sin(t * 1.2 + li) * 0.2;
        const lift = moving ? Math.max(0, Math.cos(phase)) * 0.25 : 0;
        const stride = (5 + g.speed * 0.085) * z;
        const footX = bx + swing * stride * 0.85 + headLunge * 5 * z;
        const footY = side * (br + g.limbLen * (5.5 + g.size * 0.4) * z - lift * 3 * z);
        const kneeX = (bx + footX) / 2 + side * 1.6 * z;
        const kneeY = (side * br * 0.9 + footY) / 2 + side * 2.2 * z;
        // leg as thick stroke
        ctx.strokeStyle = outline;
        ctx.lineWidth = legW + 1.4 * z;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx, side * br * 0.75);
        ctx.quadraticCurveTo(kneeX, kneeY, footX, footY);
        ctx.stroke();
        ctx.strokeStyle = shade(g.hue, g.sat, g.val, -0.12);
        ctx.lineWidth = legW;
        ctx.beginPath();
        ctx.moveTo(bx, side * br * 0.75);
        ctx.quadraticCurveTo(kneeX, kneeY, footX, footY);
        ctx.stroke();
        // foot
        ctx.fillStyle = outline;
        ctx.beginPath(); ctx.ellipse(footX, footY, legW * 0.7, legW * 0.5, Math.atan2(footY - side * br, footX - bx), 0, Math.PI * 2); ctx.fill();
        // claw highlight
        ctx.strokeStyle = shade(g.hue, g.sat, g.val, 0.18); ctx.lineWidth = 0.9 * z;
        ctx.beginPath(); ctx.moveTo(footX - 1.5 * z, footY); ctx.lineTo(footX - legW * 0.3, footY - side * 1.1 * z); ctx.stroke();
      }
    }

    // ---- body segments from tail-most to head
    for (let i = n - 1; i >= 0; i--) {
      const bx = (i === 0 ? gap * 0.55 + headLunge * 10 * z : -gap * (i - 1) * 0.92);
      const br = segR[i];
      const lateral = moving ? Math.sin(cr.gaitPhase * 0.5 + i * 0.7) * 1.2 * z * (i === 0 ? 0.4 : 1) : 0;
      // base
      ctx.fillStyle = cr.pat || shade(g.hue, g.sat, g.val, 0);
      ctx.beginPath();
      ctx.ellipse(bx, lateral, br * 1.02, br * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();
      // light from top-left (fake top-down lighting)
      const lg = ctx.createRadialGradient(bx - br * 0.34, lateral - br * 0.4, br * 0.15, bx, lateral, br * 1.12);
      lg.addColorStop(0, 'rgba(255,246,222,0.34)');
      lg.addColorStop(0.45, 'rgba(255,246,222,0.05)');
      lg.addColorStop(1, 'rgba(12,10,6,0.42)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.ellipse(bx, lateral, br * 1.02, br * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();
      // outline
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.6 * z;
      ctx.beginPath();
      ctx.ellipse(bx, lateral, br * 1.02, br * 0.92, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // ---- dorsal features along the spine
    if (g.dorsalCount > 0) {
      const dt_ = g.dorsalType;
      for (let i = 0; i < g.dorsalCount; i++) {
        const tt = (i + 0.5) / g.dorsalCount;
        const dx_ = lerp(gap * 0.2, -gap * (n - 1) * 0.92, tt);
        const di = clamp(Math.round((dx_ < 0 ? -(dx_ / gap) : 0) + 1), 0, n - 1);
        const dr = segR[Math.min(di, n - 1)] * 0.42;
        const dsz = g.dorsalSize * z;
        if (dt_ === 1) { // spikes — diamonds pointing back
          ctx.fillStyle = shade(g.hue, g.sat, g.val, -0.42);
          ctx.beginPath();
          ctx.moveTo(dx_ + dr * 0.9, 0);
          ctx.lineTo(dx_ + dr * 0.2, -dsz * 2.6);
          ctx.lineTo(dx_ - dr * 1.1, 0);
          ctx.lineTo(dx_ + dr * 0.2, dsz * 2.6);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = lite; ctx.lineWidth = 0.9 * z;
          ctx.beginPath(); ctx.moveTo(dx_ + dr * 0.2, -dsz * 2.6); ctx.lineTo(dx_ - dr * 1.1, 0); ctx.stroke();
        } else if (dt_ === 2) { // plates
          ctx.fillStyle = shade(g.hue, g.sat * 0.7, g.val * 0.72, -0.18);
          ctx.beginPath();
          ctx.ellipse(dx_, 0, dr * 1.15, dr * 0.85, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = shade(g.hue, g.sat, g.val, -0.5); ctx.lineWidth = 1 * z; ctx.stroke();
          ctx.fillStyle = 'rgba(255,240,210,0.22)';
          ctx.beginPath(); ctx.ellipse(dx_ - dr * 0.2, -dr * 0.2, dr * 0.5, dr * 0.3, 0, 0, Math.PI * 2); ctx.fill();
        } else if (dt_ === 3) { // fronds
          for (const side of [-1, 1]) {
            const fl = dsz * 3.1;
            const wob_ = Math.sin(t * 2.2 + i * 1.3) * 0.16;
            ctx.fillStyle = shade((g.hue + 40) % 360, g.sat, g.val * 0.9, 0.02);
            ctx.beginPath();
            ctx.moveTo(dx_, side * dr * 0.4);
            ctx.quadraticCurveTo(dx_ + side * fl * 0.5, side * (fl * 0.6 + wob_ * fl), dx_ + side * fl * 0.2, side * fl);
            ctx.quadraticCurveTo(dx_ + side * 1, side * fl * 0.4, dx_, side * dr * 0.4);
            ctx.fill();
          }
        }
      }
    }

    // ---- head details (eyes, jaw) — head is segment 0
    const hx = gap * 0.55 + headLunge * 12 * z;
    const hr = segR[0];
    // eyes with look-at (smaller, more forward)
    if (g.eyePairs > 0) {
      const lookA = cr.target && !cr.target.dead ? Math.atan2(cr.target.y - cr.y, cr.target.x - cr.x) - cr.angle : 0;
      const pupilShift = clamp(Math.sin(lookA) * 0.4, -0.5, 0.5);
      const pupilShiftX = clamp(Math.cos(lookA) * 0.4, -0.5, 0.5);
      for (let e = 0; e < g.eyePairs; e++) {
        const ex = hx + hr * 0.34 - e * hr * 0.5;
        const er = (1.7 + g.eyeSize * 1.6) * z * (e === 0 ? 1 : 0.7);
        for (const side of [-1, 1]) {
          const ey = side * hr * 0.5;
          // socket
          ctx.fillStyle = shade(g.hue, g.sat, g.val, -0.45);
          ctx.beginPath(); ctx.arc(ex, ey, er * 1.28, 0, Math.PI * 2); ctx.fill();
          // sclera
          ctx.fillStyle = '#e8e4d4';
          ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
          // iris
          const ih = (g.hue + 160) % 360;
          ctx.fillStyle = `hsl(${ih}, ${Math.round(g.sat * 80)}%, 42%)`;
          ctx.beginPath(); ctx.arc(ex + pupilShiftX * er * 0.4, ey + pupilShift * er * 0.4, er * 0.62, 0, Math.PI * 2); ctx.fill();
          // pupil
          ctx.fillStyle = '#100c08';
          ctx.beginPath(); ctx.arc(ex + pupilShiftX * er * 0.5, ey + pupilShift * er * 0.5, er * 0.3, 0, Math.PI * 2); ctx.fill();
          // catch light
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.beginPath(); ctx.arc(ex - er * 0.3, ey - er * 0.34, er * 0.16, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    // jaw / mandibles — hooked prongs sweeping BACK along the cheeks
    if (g.jaw > 0) {
      const open = cr.eatT > 0 ? 1 : (cr.state === 'hunt' ? 0.25 + Math.sin(t * 3) * 0.1 : 0.08);
      const jl = hr * (0.5 + g.jaw * 0.14);
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(hx + hr * 0.62, side * hr * 0.42);
        ctx.scale(-1, 1); // the prong is drawn pointing +x, then mirrored to sweep backward
        ctx.rotate(-side * (0.5 + open * 0.55));
        ctx.fillStyle = shade(g.hue, g.sat * 0.7, g.val * 0.62, -0.42);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(jl * 0.55, side * 2.2 * z, jl, side * 0.9 * z);
        ctx.quadraticCurveTo(jl * 0.5, side * 0.4 * z, 0, side * 1.7 * z);
        ctx.closePath();
        ctx.fill();
        // teeth
        if (g.jaw >= 3) {
          ctx.fillStyle = '#cfc4a8';
          for (let ti = 1; ti <= 2; ti++) {
            ctx.beginPath();
            ctx.moveTo(jl * ti / 2.6, side * 0.9 * z);
            ctx.lineTo(jl * ti / 2.6 - 1.2 * z, side * 2.2 * z);
            ctx.lineTo(jl * ti / 2.6 + 1.1 * z, side * 1.6 * z);
            ctx.closePath(); ctx.fill();
          }
        }
        ctx.restore();
      }
    }

    // glow overlay for nuclear beasts
    if (g.glow > 0.15) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(150,210,60,${0.10 * g.glow})`;
      ctx.beginPath(); ctx.ellipse(hx * 0.4, 0, R * 1.9, R * 1.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    // hurt flash
    if (cr.hurtT > 0) {
      ctx.globalAlpha = cr.hurtT / 0.3 * 0.55;
      ctx.fillStyle = '#ff2a1a';
      ctx.beginPath(); ctx.ellipse(hx * 0.4, 0, R * 1.8, R * 1.1, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    // low hp ring for player
    if (cr.isPlayer && cr.hp < cr.maxHp() * 0.35) {
      ctx.strokeStyle = `rgba(200,40,20,${0.5 + 0.3 * Math.sin(t * 6)})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx, sy, R * 1.7, 0, Math.PI * 2); ctx.stroke();
    }
  }

  function drawCorpse(ctx, cr, cam, gfx) {
    const sx = (cr.x - cam.x) * cam.z + cam.ox;
    const sy = (cr.y - cam.y) * cam.z + cam.oy;
    const z = cam.z;
    const R = cr.bodyR() * z;
    if (sx < -R * 4 || sy < -R * 4 || sx > cam.w + R * 4 || sy > cam.h + R * 4) return;
    const fade = clamp(1 - cr.deadT / 9, 0, 1);
    ctx.save();
    ctx.globalAlpha = fade * 0.9;
    ctx.translate(sx, sy);
    ctx.rotate(cr.angle);
    const g = cr.genome;
    const outline = shade(g.hue, g.sat * 0.4, g.val * 0.55, -0.35);
    for (let i = cr.genome.segs - 1; i >= 0; i--) {
      const bx = (i === 0 ? cr.segGap * z * 0.55 : -cr.segGap * z * (i - 1) * 0.92);
      const br = cr.segR[i] * z * 0.94;
      ctx.fillStyle = shade(g.hue, g.sat * 0.3, g.val * 0.6, -0.15);
      ctx.beginPath(); ctx.ellipse(bx, 0, br * 1.1, br * 0.7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = outline; ctx.lineWidth = 1.2 * z; ctx.stroke();
    }
    ctx.restore();
  }

  function shade(h, s, v, dv) {
    const vv = clamp(v + dv, 0.05, 0.98);
    const [r, g, b] = hslToRgb(h / 360, s, vv);
    return `rgb(${r},${g},${b})`;
  }

  /* ============================================================
     SPECIES (mobs of one genome per run)
     ============================================================ */
  function buildSpecies(biomeKey, gfx) {
    const roster = LS.BIOME_ROSTER[biomeKey];
    const rng = new RNG('species-roster:' + biomeKey + ':' + Date.now() % 100000);
    const species = [];
    for (const [archKey, weight] of roster) {
      const sRng = new RNG('species:' + biomeKey + ':' + archKey + ':' + rng.next());
      const genome = genomeFromArchetype(archKey, biomeKey, sRng);
      genome.seedTag = U.seedTag(biomeKey + archKey + rng.next());
      species.push({
        key: archKey,
        name: LS.SPECIES_NAMES[biomeKey][archKey] || archKey,
        genome,
        weight,
        count: 0,
      });
    }
    return species;
  }

  function makeMob(species, x, y, gfx) {
    return new Creature(species.genome, x, y, {
      speciesKey: species.key,
      speciesName: species.name,
    });
  }

  LS.creature = {
    Creature, PlayerCell, SpatialHash,
    genomeFromArchetype, mutateGenome, paintSkin,
    drawCreature, drawCell, shade,
    buildSpecies, makeMob, makeOffspring, blendGenomes,
    FOCUS,
  };
})();
