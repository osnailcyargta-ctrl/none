/* ============================================================
   LIVIN SHIT — main game orchestrator: loop, camera, spawning,
   culling (chunk ground + visible-only draws + 30s despawn),
   evolution triggering, the WebGL pass, day/night, input.
   ============================================================ */
window.LS = window.LS || {};
(function () {
  'use strict';
  const LS = window.LS;
  const U = LS.util;
  const { RNG, clamp, lerp } = U;
  const C = LS.CONFIG;

  const Game = {
    state: 'menu',
    biomeKey: 'forest',
    world: LS.world,
    mobs: [],
    player: null,
    species: [],
    hash: new LS.creature.SpatialHash(160),
    cam: { x: 0, y: 0, z: 1, ox: 0, oy: 0, w: 1280, h: 720 },
    speed: C.SPEED_STOPS[C.DEFAULT_SPEED_INDEX],
    gfxKey: 'high',
    gfx: null,
    shaderKey: 'high',
    followCam: true,
    showFps: false,
    time: 0,
    dayPhase: 0.32,
    panT: 0,
    spawnT: 0,
    toastT: {},
    lightningT: 8,
    lastEvolveMorph: 0,

    /* ================= boot ================= */
    init() {
      this.gfx = C.GFX[this.gfxKey];
      this.canvas = document.getElementById('gameCanvas');
      this.shaderCanvas = document.getElementById('shaderCanvas');
      this.ctx = this.canvas.getContext('2d');
      this.loadSettings();
      LS.ui.init(this);
      LS.shaders.init(this.shaderCanvas);
      this.applyGraphics();
      this.resize();
      window.addEventListener('resize', () => this.resize());
      this.wireInput();
      this.updateFpsMeter();
      requestAnimationFrame((ts) => this.loop(ts));
    },

    loadSettings() {
      try {
        const s = JSON.parse(localStorage.getItem('livin-shit-settings') || '{}');
        if (s.gfxKey && C.GFX[s.gfxKey]) this.gfxKey = s.gfxKey;
        if (s.shaderKey && C.SHADER_LEVELS[s.shaderKey]) this.shaderKey = s.shaderKey;
        if (typeof s.vol === 'number') LS.audio.volume = s.vol;
        if (typeof s.fps === 'boolean') this.showFps = s.fps;
        if (typeof s.follow === 'boolean') this.followCam = s.follow;
      } catch (e) {}
    },
    saveSettings() {
      try {
        localStorage.setItem('livin-shit-settings', JSON.stringify({
          gfxKey: this.gfxKey, shaderKey: this.shaderKey,
          vol: LS.audio.volume, fps: this.showFps, follow: this.followCam,
        }));
      } catch (e) {}
    },

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2) * this.gfx.pixelRatio;
      const w = window.innerWidth, h = window.innerHeight;
      this.canvas.width = Math.max(2, Math.round(w * dpr));
      this.canvas.height = Math.max(2, Math.round(h * dpr));
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      this.shaderCanvas.style.width = w + 'px';
      this.shaderCanvas.style.height = h + 'px';
      this.cam.w = w; this.cam.h = h;
      this.dpr = dpr;
      this.applyShaderRes();
    },

    applyShaderRes() {
      const lvl = C.SHADER_LEVELS[this.shaderKey];
      LS.shaders.resize(this.canvas.width, this.canvas.height, lvl ? lvl.res : 1);
    },

    applyGraphics() {
      this.gfx = C.GFX[this.gfxKey];
      LS.particles.setDensity(this.gfx.particles, this.gfx.windFx);
      this.applyShaderRes();
      LS.world.texRes = this.gfx.texRes;
      LS.world.decorDensity = this.gfx.decorDensity;
      document.getElementById('gameWrap').classList.toggle('potato', this.gfxKey === 'potato' || !LS.shaders.ok);
      this.saveSettings();
    },

    /* ================= run lifecycle ================= */
    startRun(biomeKeys) {
      this.biomeKeys = Array.isArray(biomeKeys) ? biomeKeys.slice() : [biomeKeys];
      this.biomeIdx = 0;
      this.biomeKey = this.biomeKeys[0];
      LS.ui.showScreen('game');
      LS.ui.showIntro('THE ' + this.biomeKeys.length + ' LANDS: ' + this.biomeKeys.map((k) => LS.BIOMES[k].name).join(' \u00b7 '), () => {
        const runSeed = 'run:' + Date.now() + ':' + Math.floor(Math.random() * 1e6);
        this.world.init(this.biomeKey, runSeed, this.gfx);
        LS.evolution.init(runSeed);
        LS.particles.clearAll();
        this.mobs.length = 0;
        this.species = LS.creature.buildSpecies(this.biomeKey, this.gfx);
        const rng = new RNG(runSeed + ':spawn');
        // the line begins as a BREEDING PAIR of cells — smaller than a grain of sand
        const pp = this.world.randomOpenPoint(rng);
        const roll = rng.next();
        const startDiet = roll < 0.6 ? rng.range(0.10, 0.30) : roll < 0.85 ? rng.range(0.40, 0.60) : rng.range(0.70, 0.90);
        this.player = new LS.creature.PlayerCell(pp.x, pp.y);
        this.player.age = 0;
        this.player.dietVal = startDiet;
        this.mobs.push(this.player); // the player lives in the mob list so the render pass draws it
        const mate = new LS.creature.PlayerCell(pp.x + 30, pp.y + 16, { isPlayer: false });
        mate.age = 6;
        mate.dietVal = clamp(startDiet + rng.range(-0.12, 0.12), 0, 1);
        mate.name = U.creatureName(new RNG('mate' + Date.now() % 99999));
        this.mobs.push(mate);
        this.cam.x = this.player.x; this.cam.y = this.player.y;
        this.cam.z = C.MICRO.startZoom;
        // initial population: over half of it alive NEAR the pair, rest across the land
        for (const sp of this.species) {
          const want = Math.round(this.gfx.entityCap * sp.weight * 0.85);
          const near = Math.round(want * 0.55);
          for (let i = 0; i < want; i++) this.spawnMob(sp, rng, i >= near ? true : 'near');
        }
        LS.audio.setAmbient(this.biomeKey);
        LS.ui.els.biomeName.textContent = LS.BIOMES[this.biomeKey].name;
        LS.ui.updateSpeedLabel(this.speed);
        this.state = 'playing';
        LS.ui.toast('Two cells, smaller than a grain of sand. Survive. Multiply. Change.', 'good');
        LS.audio.play('start', { vol: 0.9 });
      });
    },

    /* ================= migration between the 3 chosen lands ================= */
    migrate() {
      if (this.state !== 'playing' && this.state !== 'paused') return;
      if (!this.biomeKeys || this.biomeKeys.length < 2) { LS.ui.toast('You chose only one land.', 'warn'); return; }
      this.state = 'playing';
      this.biomeIdx = (this.biomeIdx + 1) % this.biomeKeys.length;
      const nextKey = this.biomeKeys[this.biomeIdx];
      this.biomeKey = nextKey;
      const rng = new RNG('migrate:' + Date.now() + ':' + this.biomeIdx);
      this.world.init(nextKey, LS.evolution.runSeed + ':mig' + this.biomeIdx, this.gfx);
      this.species = LS.creature.buildSpecies(nextKey, this.gfx);
      this.mobs.length = 0;
      // the traveler carries its genome — adaptations earned elsewhere come along
      this.mobs.push(this.player);
      this.player.hunger = Math.min(this.player.hunger, 0.45);
      this.player.target = null;
      const pp = this.world.randomOpenPoint(rng, 200);
      this.player.x = pp.x; this.player.y = pp.y;
      this.player.vx = 0; this.player.vy = 0;
      this.player.offCam = 0;
      // the pair survives migration: a mate of the line steps out beside you
      const mate = this.player.speciesKey === 'protocell'
        ? new LS.creature.PlayerCell(pp.x + 30, pp.y + 16, { isPlayer: false })
        : LS.creature.makeOffspring(this.player, this.player, pp.x + 30, pp.y + 16, new RNG('migmate' + Date.now()));
      mate.kin = true;
      mate.age = this.player.age * 0.5;
      mate.growT = 1;
      mate.dietVal = clamp(this.player.dietVal + rng.range(-0.1, 0.1), 0, 1);
      this.mobs.push(mate);
      this.cam.x = pp.x; this.cam.y = pp.y;
      // the new land is already alive when we arrive
      for (const sp of this.species) {
        const want = Math.round(this.gfx.entityCap * sp.weight * 0.85);
        for (let i = 0; i < want; i++) this.spawnMob(sp, rng, true);
      }
      LS.particles.clearAll();
      LS.audio.setAmbient(nextKey);
      LS.ui.els.biomeName.textContent = LS.BIOMES[nextKey].name;
      LS.ui.toast('The line wanders into the ' + LS.BIOMES[nextKey].name.toLowerCase() + '.', 'good');
      LS.audio.play('start', { vol: 0.6 });
    },

    quitToMenu() {
      this.state = 'menu';
      this.mobs.length = 0;
      this.player = null;
      LS.audio.setAmbient(null);
      LS.particles.clearAll();
      LS.ui.showScreen('main');
      LS.ui.menuBgLoop();
    },

    togglePause() {
      if (this.state === 'playing') { this.state = 'paused'; LS.ui.showPause(true); }
      else if (this.state === 'paused') { this.state = 'playing'; LS.ui.showPause(false); }
      LS.audio.play('click', { vol: 0.5 });
    },

    setSpeed(v, snap) {
      this.speed = v;
      if (!snap) LS.ui.updateSpeedLabel(v);
      else LS.ui.updateSpeedLabel(v);
    },
    setGraphics(k) { this.gfxKey = k; this.applyGraphics(); },
    setShader(k) { this.shaderKey = k; this.applyShaderRes(); document.getElementById('gameWrap').classList.toggle('potato', this.gfxKey === 'potato' || !LS.shaders.ok); this.saveSettings(); },
    zoomBy(f) { this.cam.z = clamp(this.cam.z * f, C.ZOOM_MIN, C.ZOOM_MAX); },
    recenterCam() { this.followCam = true; this.panT = 0; },

    /* ================= spawning & culling ================= */
    spawnMob(sp, rng, mode) {
      if (this.mobs.length >= this.gfx.entityCap + 30) return;
      let x, y;
      if (mode === true) {
        const p = this.world.randomOpenPoint(rng, 260);
        x = p.x; y = p.y;
      } else if (mode === 'near') {
        // first wave clusters around the starting pair so the land feels alive
        const a = rng.next() * Math.PI * 2;
        const vr = rng.range(260, 1300);
        const ax = this.player ? this.player.x : C.WORLD_SIZE / 2;
        const ay = this.player ? this.player.y : C.WORLD_SIZE / 2;
        x = clamp(ax + Math.cos(a) * vr, 200, C.WORLD_SIZE - 200);
        y = clamp(ay + Math.sin(a) * vr, 200, C.WORLD_SIZE - 200);
        if (this.world.hazardAt(x, y) || this.world.pondAt(x, y)) return;
      } else {
        // spawn ring outside the camera view
        const vr = Math.hypot(this.cam.w, this.cam.h) / (2 * this.cam.z) + rng.range(140, 520);
        const a = rng.next() * Math.PI * 2;
        x = clamp(this.cam.x + Math.cos(a) * vr, 200, C.WORLD_SIZE - 200);
        y = clamp(this.cam.y + Math.sin(a) * vr, 200, C.WORLD_SIZE - 200);
        if (this.world.hazardAt(x, y) || this.world.pondAt(x, y)) return;
        if (this.onScreen(x, y, -60)) return; // never pop in front of the player
      }
      const mob = LS.creature.makeMob(sp, x, y, this.gfx);
      mob.hp = mob.maxHp();
      this.mobs.push(mob);
      sp.count++;
    },

    onScreen(x, y, pad = 0) {
      const cam = this.cam;
      const sx = (x - cam.x) * cam.z;
      const sy = (y - cam.y) * cam.z;
      return sx > -pad && sy > -pad && sx < cam.w + pad && sy < cam.h + pad;
    },

    managePopulation(dt) {
      this.spawnT -= dt;
      if (this.spawnT > 0) return;
      this.spawnT = 0.6;
      const rng = new RNG('pop:' + Math.floor(Math.random() * 1e9));
      for (const sp of this.species) {
        const want = Math.round(this.gfx.entityCap * sp.weight);
        if (sp.count < want - 1) this.spawnMob(sp, rng, false);
      }
    },

    // the line never dies out: if fewer than two kin remain, a partner appears
    manageKin() {
      if (!this.player || this.player.dead) return;
      let kin = 0;
      for (const m of this.mobs) if (m.kin && !m.dead) kin++;
      if (kin >= 2) return;
      const rng = new RNG('kinfloor:' + Math.floor(Math.random() * 1e9));
      const a = rng.next() * Math.PI * 2;
      const r = 90 + rng.next() * 120;
      this.spawnKin(
        clamp(this.player.x + Math.cos(a) * r, 200, C.WORLD_SIZE - 200),
        clamp(this.player.y + Math.sin(a) * r, 200, C.WORLD_SIZE - 200),
        rng,
      );
      if (kin === 0) {
        const a2 = rng.next() * Math.PI * 2;
        this.spawnKin(
          clamp(this.player.x + Math.cos(a2) * 130, 200, C.WORLD_SIZE - 200),
          clamp(this.player.y + Math.sin(a2) * 130, 200, C.WORLD_SIZE - 200),
          rng,
        );
      }
    },

    updateSun() {
      const day = clamp(Math.sin(Math.PI * this.dayPhase) * 1.25, 0, 1);
      // the sun sweeps the sky; shadows swing with it, long at dawn/dusk
      const az = Math.PI * (0.15 + this.dayPhase * 1.6);
      const len = lerp(2.4, 0.75, day);
      this.sun = {
        day,
        dx: Math.cos(az) * 0.55,
        dy: 0.35 + Math.abs(Math.sin(az)) * 0.22,
        len,
        alpha: 0.16 + 0.22 * day,
      };
      return this.sun;
    },

    /* ================= evolution ================= */
    maybeEvolve() {
      if (this.state !== 'playing') return;
      if (!LS.evolution.tick(this.lastDt || 0.016, this.speed)) return;
      this.state = 'evolving';
      const data = LS.evolution.buildCardData(this.player, this.biomeKey);
      LS.ui.showEvolutionCard(data, () => {
        const idx = this.mobs.indexOf(this.player);
        const evolved = LS.evolution.applyEvolution(this.player, data);
        if (idx >= 0) this.mobs[idx] = evolved; // protocell swaps to a full Creature
        this.player = evolved;
        // morph burst
        LS.particles.burst('glowmote', this.player.x, this.player.y, 22, { col: '#d9a441', speed: 90, life: 1.4, size: 2.6 });
        LS.particles.spawn('shockring', this.player.x, this.player.y, { life: 0.8, size: 10 });
        LS.audio.play('pop', { vol: 0.8 });
        this.player.speciesKey = 'evolved';
        this.player.speciesName = this.player.name;
        this.state = 'playing';
        LS.ui.toast('Your line becomes something new.', 'good');
      });
    },

    /* ================= death & lineage ================= */
    handlePlayerDeath(mob, cause, killer) {
      const E = LS.evolution;
      E.onPlayerDeath(cause);
      LS.ui.deathFlash();
      // that individual is really gone. control passes to the nearest living kin;
      // if the line is wiped out, a fresh pair crawls out of the land
      let heir = null, hd = 1e12;
      for (const m of this.mobs) {
        if (m === mob || m.dead || !m.kin) continue;
        const d = U.dist2(m.x, m.y, mob.x, mob.y);
        if (d < hd) { hd = d; heir = m; }
      }
      let born = false;
      if (!heir) {
        const rng = new RNG('rebirth:' + Date.now() % 999999);
        const spot = this.world.randomOpenPoint(rng, 220);
        heir = this.spawnKin(spot.x + U.RNG_RANGE(-40, 40), spot.y + U.RNG_RANGE(-40, 40), rng);
        this.spawnKin(spot.x + U.RNG_RANGE(-60, 60), spot.y + U.RNG_RANGE(-60, 60), rng);
        born = true;
      }
      if (!heir) return;
      heir.isPlayer = true;
      heir.manual = null;
      heir.offCam = 0;
      this.player = heir;
      const causeText = cause.startsWith('predation') ? 'was hunted down' : cause === 'old age' ? 'died of old age' : 'was killed by the ' + cause;
      const cont = born
        ? 'a new pair crawls out of the ' + LS.BIOMES[this.biomeKey].name.toLowerCase()
        : 'the line continues as ' + heir.name;
      LS.ui.toast(`${mob.name} ${causeText} — ${cont}`, 'warn');
    },

    spawnKin(x, y, rng) {
      x = clamp(x, 200, C.WORLD_SIZE - 200);
      y = clamp(y, 200, C.WORLD_SIZE - 200);
      let k;
      if (this.player.speciesKey === 'protocell') {
        k = new LS.creature.PlayerCell(x, y, { isPlayer: false });
      } else {
        k = LS.creature.makeOffspring(this.player, this.player, x, y, rng || new RNG('kin' + Date.now()));
        k.growT = 1;
        k.age = Math.max(k.age, 10);
      }
      k.kin = true;
      k.dietVal = clamp(this.player.dietVal + (rng ? rng.range(-0.1, 0.1) : 0), 0, 1);
      this.mobs.push(k);
      LS.particles.burst('glowmote', x, y, 10, { col: '#9fd8c0', speed: 60, life: 1.0, size: 2.2 });
      return k;
    },

    /* ================= input ================= */
    wireInput() {
      const cv = this.canvas;
      let dragging = false, lx = 0, ly = 0;

      cv.addEventListener('wheel', (e) => {
        e.preventDefault();
        this.zoomBy(Math.exp(-e.deltaY * 0.0012));
      }, { passive: false });

      cv.addEventListener('pointerdown', (e) => {
        if (this.state === 'menu') return;
        dragging = true; lx = e.clientX; ly = e.clientY;
      });
      window.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = (e.clientX - lx) / this.cam.z, dy = (e.clientY - ly) / this.cam.z;
        this.cam.x -= dx; this.cam.y -= dy;
        lx = e.clientX; ly = e.clientY;
        this.followCam = false;
        this.panT = 0;
      });
      window.addEventListener('pointerup', () => { dragging = false; });

      const keys = {};
      window.addEventListener('keydown', (e) => {
        keys[e.key.toLowerCase()] = true;
        if (e.key === 'p' || e.key === 'P') this.togglePause();
        if (e.key === '=' || e.key === '+') this.zoomBy(1.2);
        if (e.key === '-') this.zoomBy(0.83);
      });
      window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
      this._keys = keys;

      window.addEventListener('click', () => LS.audio.unlock(), { once: true });
    },

    manualVec() {
      const k = this._keys || {};
      let x = 0, y = 0;
      if (k['w'] || k['arrowup']) y -= 1;
      if (k['s'] || k['arrowdown']) y += 1;
      if (k['a'] || k['arrowleft']) x -= 1;
      if (k['d'] || k['arrowright']) x += 1;
      const m = Math.hypot(x, y);
      return m > 0 ? { x: x / m, y: y / m } : null;
    },

    /* ================= loop ================= */
    loop(ts) {
      requestAnimationFrame((t2) => this.loop(t2));
      const now = ts / 1000;
      let dt = Math.min(0.05, now - (this._lastT || now));
      this._lastT = now;
      this.lastDt = dt;
      this.fpsAcc = (this.fpsAcc || 0) + dt;
      this.fpsN = (this.fpsN || 0) + 1;
      if (this.fpsAcc > 0.5) {
        this.fps = Math.round(this.fpsN / this.fpsAcc);
        this.fpsAcc = 0; this.fpsN = 0;
        if (this.showFps && this._fpsEl) this._fpsEl.textContent = this.fps + ' fps';
      }

      U.stepTweens(dt);

      if (this.state === 'playing') {
        this.time += dt;
        this.dayPhase = (this.dayPhase + dt * Math.min(this.speed, C.WORLD_SPEED_CAP) / C.DAY_LENGTH) % 1;
        this.step(dt);
      } else if (this.state === 'evolving') {
        this.time += dt * 0.15; // world breathes slowly behind the card
      }

      this.render(dt);

      if (this.state !== 'menu') {
        this._hudT = (this._hudT || 0) + dt;
        if (this._hudT > 0.12) { this._hudT = 0; LS.ui.updateHUD(); }
      }
    },

    step(dt) {
      const worldSpeed = Math.min(this.speed, C.WORLD_SPEED_CAP);
      const lifeSpeed = Math.min(this.speed, C.LIFE_SPEED_CAP);
      const sdt = dt * worldSpeed;   // movement / plants / day-night
      const ldt = dt * lifeSpeed;    // biology: aging, hunger, breeding
      // camera follow
      if (this.followCam && this.player) {
        const k = clamp(dt * 3.2, 0, 1);
        this.cam.x = lerp(this.cam.x, this.player.x, k);
        this.cam.y = lerp(this.cam.y, this.player.y, k);
      } else {
        this.panT += dt;
        if (this.panT > 3.5 && this.player) {
          const d = Math.hypot(this.player.x - this.cam.x, this.player.y - this.cam.y);
          if (d > 320) this.followCam = true;
        }
      }

      // spatial hash rebuild
      this.hash.clear();
      for (const m of this.mobs) if (m !== this.player) this.hash.insert(m);
      if (this.player) this.hash.insert(this.player);

      // player manual control
      if (this.player) this.player.manual = this.manualVec();

      const ctxData = {
        world: this.world, hash: this.hash, player: this.player,
        worldSpeed, sdt, ldt,
        onStarve: (m) => LS.evolution.onStarve(m),
        onHazard: (m, hz) => {
          LS.evolution.onHazard(m, hz);
          this.throttledToast('hazard', 'The ' + hz.type + ' burns!', 'warn', 4);
        },
        onEat: (m, f) => { if (m.isPlayer) { LS.evolution.onEat(m, f); LS.audio.play('eat', { vol: 0.35 }); } },
        onBite: (pred, victim, dmg) => {
          LS.evolution.onBite(pred, victim);
          if (victim.isPlayer) {
            LS.audio.play('hurt', { vol: 0.7 });
            this.throttledToast('bit', `${pred.speciesName} bit you (−${Math.round(dmg)})`, 'warn', 1.6);
          }
        },
        onDeath: (mob, cause, killer) => {
          if (killer && killer.isPlayer) {
            LS.evolution.press.killsByPlayer++;
            LS.ui.toast(`You slew ${mob.speciesName}`, 'good');
          }
          if (mob.isPlayer) { this.handlePlayerDeath(mob, cause, killer); return; }
          const sp = this.species.find((s) => s.key === mob.speciesKey);
          if (sp) sp.count--;
        },
        addCorpse: (meat) => this.world.foods.push(meat),
        canBreed: (a, b) => {
          if (this.mobs.length >= this.gfx.entityCap + 24) return false;
          if (a.kin && b.kin) {
            let kin = 0;
            for (const m of this.mobs) if (m.kin && !m.dead) kin++;
            return kin < C.BREED.kinCap;
          }
          const sp = this.species.find((s) => s.key === a.speciesKey);
          return sp ? sp.count < Math.round(this.gfx.entityCap * sp.weight * 1.15) : false;
        },
        addOffspring: (baby, speciesKey) => {
          this.mobs.push(baby);
          const sp = this.species.find((s) => s.key === speciesKey);
          if (sp) sp.count++;
        },
        onBreed: (a, b) => {
          const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
          if (this.onScreen(mx, my, 40)) {
            LS.particles.burst('glowmote', mx, my, 12, { col: '#e8a0b8', speed: 55, life: 1.1, size: 2.2 });
            LS.particles.spawn('shockring', mx, my, { life: 0.7, size: 6 });
            LS.audio.play('heart', { vol: 0.5 });
          }
        },
      };

      // player
      if (this.player) {
        this.player.update(dt, ctxData);
      }

      // mobs
      for (let i = this.mobs.length - 1; i >= 0; i--) {
        const m = this.mobs[i];
        m.update(dt, ctxData);
        if (m.speciesKey === 'protocell') {
          m.cellR = Math.min(C.MICRO.protoRMax, C.MICRO.protoR0 + m.age * 0.02);
        }
        if (m.dead && m.deadT > 9) { this.mobs.splice(i, 1); continue; }
        // despawn after 30 real seconds out of camera
        if (!this.onScreen(m.x, m.y, this.cam.w * 0.25)) m.offCam += dt;
        else m.offCam = 0;
        if (m.offCam > C.DESPAWN_OFFCAM && !m.dead) {
          const sp = this.species.find((s) => s.key === m.speciesKey);
          if (sp && sp.count > 3) { this.mobs.splice(i, 1); sp.count--; continue; }
        }
      }

      this.world.update(sdt);
      this.managePopulation(dt);
      this.manageKin();
      LS.particles.update(dt);
      LS.particles.weatherTick(dt, this.biomeKey, { x: this.cam.x - this.cam.w / this.cam.z / 2, y: this.cam.y - this.cam.h / this.cam.z / 2, w: this.cam.w / this.cam.z, h: this.cam.h / this.cam.z }, this.gfx.particles * 3);

      // evolution clock
      this.maybeEvolve();

      // nuclear lightning on max gfx
      if (this.biomeKey === 'nuclear' && this.gfxKey === 'holy') {
        this.lightningT -= dt;
        if (this.lightningT <= 0) {
          this.lightningT = 7 + Math.random() * 9;
          this._flash = 0.22;
          LS.audio.play('sizzle', { vol: 0.5 });
        }
      }
    },

    throttledToast(key, msg, cls, gap) {
      const now = this.time;
      if (this.toastT[key] && now - this.toastT[key] < gap) return;
      this.toastT[key] = now;
      LS.ui.toast(msg, cls);
    },

    /* ================= render ================= */
    render(dt) {
      const ctx = this.ctx;
      const cam = this.cam;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, cam.w, cam.h);
      if (this.state === 'menu') return;

      // world→screen mapping: all drawers use (wx - cam.x) * z + ox
      cam.ox = cam.w / 2;
      cam.oy = cam.h / 2;

      // top-down sun state — shadows and day-night grade follow the world clock
      this.updateSun();
      const day = this.sun.day;

      const view = {
        x: cam.x - cam.w / cam.z / 2 - 60, y: cam.y - cam.h / cam.z / 2 - 60,
        w: cam.w / cam.z + 120, h: cam.h / cam.z + 120,
      };
      const vis = (x, y, r) => x > view.x - r && x < view.x + view.w + r && y > view.y - r && y < view.y + view.h + r;

      this.world.renderGround(ctx, cam);
      this.world.renderWater(ctx, cam);
      this.world.renderGrains(ctx, cam);
      this.world.renderRim(ctx, cam);

      const t = this.time;

      // hazards
      for (const h of this.world.hazards) {
        if (!vis(h.x, h.y, h.r + 40)) continue;
        LS.worldGfx.drawHazard(ctx, h, cam, t);
      }
      // foods
      for (const f of this.world.foods) {
        if (f.amount <= 0.02 || !vis(f.x, f.y, 30)) continue;
        LS.worldGfx.drawFood(ctx, f, cam, t);
      }
      // decor
      const n = Math.ceil(C.WORLD_SIZE / C.CHUNK);
      for (const ch of this.world.chunks.values()) {
        if (!ch.decor) continue;
        for (const d of ch.decor) {
          if (!vis(d.x, d.y, 80)) continue;
          LS.worldGfx.drawDecor(ctx, d.type, d.x, d.y, d.s * cam.z, d.v, this.biomeKey, d.seed, cam.z);
        }
      }
      // mobs + player, y-sorted
      const drawList = this.mobs.filter((m) => vis(m.x, m.y, 120) || m === this.player);
      drawList.sort((a, b) => a.y - b.y);
      for (const m of drawList) {
        if (m.speciesKey === 'protocell') {
          LS.creature.drawCell(ctx, m, cam, t);
        } else {
          LS.creature.drawCreature(ctx, m, cam, t, this.gfx);
        }
      }

      // particles
      LS.particles.draw(ctx, { x: cam.x, y: cam.y, z: cam.z, ox: cam.ox, oy: cam.oy, w: cam.w, h: cam.h });

      // living light: the line glows faintly through the dark hours
      if (this.player && day < 0.6 && this.gfxKey !== 'potato') {
        const gx = (this.player.x - cam.x) * cam.z + cam.ox;
        const gy = (this.player.y - cam.y) * cam.z + cam.oy;
        const gr = Math.max(90, 120 * cam.z) * (1 - day * 0.5);
        const gg = ctx.createRadialGradient(gx, gy, 4, gx, gy, gr);
        gg.addColorStop(0, `rgba(170,235,205,${(0.32 * (1 - day)).toFixed(3)})`);
        gg.addColorStop(1, 'rgba(170,235,205,0)');
        ctx.fillStyle = gg;
        ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
      }

      // lightning flash
      if (this._flash > 0) {
        this._flash -= dt;
        ctx.fillStyle = `rgba(240,255,220,${clamp(this._flash * 2.2, 0, 0.4)})`;
        ctx.fillRect(0, 0, cam.w, cam.h);
      }

      // shader pass
      if (LS.shaders.ok && this.gfxKey !== 'potato') {
        const lvl = C.SHADER_LEVELS[this.shaderKey];
        const sun = [clamp(0.18 + 0.64 * this.dayPhase, 0.05, 0.95), 0.16];
        const ok = LS.shaders.render(this.canvas, {
          time: this.time,
          strength: lvl.strength,
          biome: { forest: 0, desert: 1, tundra: 2, nuclear: 3 }[this.biomeKey],
          day,
          sun,
          flags: lvl,
        });
        if (ok) return;
      }

      // potato / no-WebGL fallback: REAL day-night grade so time of day is always visible
      if (day < 0.97) {
        const S = (C.SHADER_LEVELS[this.shaderKey] || { strength: 0.8 }).strength;
        ctx.fillStyle = `rgba(16,20,40,${((1 - day) * 0.52 * (0.7 + 0.3 * S)).toFixed(3)})`;
        ctx.fillRect(0, 0, cam.w, cam.h);
        const dusk = clamp(1 - Math.abs(day - 0.45) * 3.2, 0, 1);
        if (dusk > 0.01) {
          ctx.fillStyle = `rgba(255,140,52,${(dusk * 0.12 * S).toFixed(3)})`;
          ctx.fillRect(0, 0, cam.w, cam.h);
        }
      }
      const vg = ctx.createRadialGradient(cam.w / 2, cam.h / 2, cam.h * 0.35, cam.w / 2, cam.h / 2, cam.w * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(10,7,4,0.5)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, cam.w, cam.h);
    },

    updateFpsMeter() {
      if (!this._fpsEl) {
        this._fpsEl = document.createElement('div');
        this._fpsEl.id = 'fpsMeter';
        this._fpsEl.style.display = 'none';
        document.body.appendChild(this._fpsEl);
      }
      this._fpsEl.style.display = this.showFps ? 'block' : 'none';
    },
  };

  /* ============================================================
     WORLD GFX — procedural decor, food, hazard painters
     ============================================================ */
  const worldGfx = {
    drawDecor(ctx, type, x, y, s, v, biomeKey, seed, z, camOverride) {
      // convert world coords -> screen (callers can pass their own cam, e.g. biome cards)
      const cam = camOverride || LS.game.cam;
      const px = (x - cam.x) * cam.z + cam.ox;
      const py = (y - cam.y) * cam.z + cam.oy;
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(s, s);
      const rnd = new RNG('decor:' + type + ':' + seed);
      switch (type) {
        case 'tree': {
          const SUN = (LS.game && LS.game.sun) || { dx: 0.45, dy: 0.6, len: 1, alpha: 0.3 };
          ctx.fillStyle = `rgba(8,8,6,${(SUN.alpha * 1.2).toFixed(3)})`;
          ctx.beginPath(); ctx.ellipse(SUN.dx * SUN.len * 9 + 3, SUN.dy * SUN.len * 9 + 4, 22, 13, Math.atan2(SUN.dy, SUN.dx), 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#3a2c18';
          ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
          const cols = ['#2e4a22', '#385a28', '#446630'];
          for (let i = 0; i < 4; i++) {
            const a = rnd.range(0, Math.PI * 2), r = rnd.range(6, 15);
            ctx.fillStyle = cols[i % 3];
            ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, rnd.range(9, 15), 0, Math.PI * 2); ctx.fill();
          }
          ctx.fillStyle = 'rgba(180,220,120,0.18)';
          ctx.beginPath(); ctx.arc(-7, -7, 6, 0, Math.PI * 2); ctx.fill();
          break;
        }
        case 'bush': {
          const SUN = (LS.game && LS.game.sun) || { dx: 0.45, dy: 0.6, len: 1, alpha: 0.3 };
          ctx.fillStyle = `rgba(8,8,6,${(SUN.alpha * 1.1).toFixed(3)})`;
          ctx.beginPath(); ctx.ellipse(SUN.dx * SUN.len * 6 + 2, SUN.dy * SUN.len * 6 + 3, 13, 7.5, Math.atan2(SUN.dy, SUN.dx), 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#3c5426';
          for (let i = 0; i < 4; i++) {
            ctx.beginPath(); ctx.arc(rnd.range(-8, 8), rnd.range(-5, 5), rnd.range(5, 8), 0, Math.PI * 2); ctx.fill();
          }
          ctx.fillStyle = '#a03c48';
          for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(rnd.range(-6, 6), rnd.range(-4, 4), 1.6, 0, Math.PI * 2); ctx.fill(); }
          break;
        }
        case 'fern': {
          // rosette seen from above — fronds radiate in every direction
          ctx.strokeStyle = '#4a6a2e'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
          for (let i = 0; i < 9; i++) {
            const a = (i / 9) * Math.PI * 2 + rnd.range(-0.15, 0.15);
            const len = rnd.range(9, 15);
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * 2, Math.sin(a) * 2);
            ctx.quadraticCurveTo(Math.cos(a + 0.35) * len * 0.6, Math.sin(a + 0.35) * len * 0.6, Math.cos(a) * len, Math.sin(a) * len);
            ctx.stroke();
          }
          ctx.fillStyle = '#5c7e38';
          ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, Math.PI * 2); ctx.fill();
          break;
        }
        case 'cactus': {
          // TRUE top-down: a cluster of round pads viewed from directly above
          const SUN = (LS.game && LS.game.sun) || { dx: 0.45, dy: 0.6, len: 1, alpha: 0.3 };
          const srot = Math.atan2(SUN.dy, SUN.dx);
          ctx.fillStyle = `rgba(8,8,6,${(SUN.alpha * 1.15).toFixed(3)})`;
          ctx.beginPath(); ctx.ellipse(SUN.dx * SUN.len * 8 + 2, SUN.dy * SUN.len * 8 + 3, 15, 10, srot, 0, Math.PI * 2); ctx.fill();
          const pads = [[0, 0, 10]];
          const np = 3 + Math.floor(rnd.next() * 3);
          for (let i = 0; i < np; i++) {
            const a = (i / np) * Math.PI * 2 + rnd.range(0, 0.8);
            pads.push([Math.cos(a) * 12, Math.sin(a) * 11, rnd.range(5, 7.5)]);
          }
          for (const [px2, py2, pr] of pads) {
            ctx.fillStyle = '#3f6c34';
            ctx.beginPath(); ctx.arc(px2, py2, pr + 1.4, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#548842';
            ctx.beginPath(); ctx.arc(px2, py2, pr, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = 'rgba(222,240,200,0.45)';
            ctx.beginPath(); ctx.arc(px2 - pr * 0.3, py2 - pr * 0.3, pr * 0.32, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#dfe8c8'; ctx.lineWidth = 0.9;
            for (let s = 0; s < 7; s++) {
              const a2 = (s / 7) * Math.PI * 2 + px2;
              ctx.beginPath();
              ctx.moveTo(px2 + Math.cos(a2) * (pr - 1), py2 + Math.sin(a2) * (pr - 1));
              ctx.lineTo(px2 + Math.cos(a2) * (pr + 2.6), py2 + Math.sin(a2) * (pr + 2.6));
              ctx.stroke();
            }
          }
          break;
        }
        case 'rock': {
          const SUN = (LS.game && LS.game.sun) || { dx: 0.45, dy: 0.6, len: 1, alpha: 0.3 };
          ctx.fillStyle = `rgba(8,8,6,${(SUN.alpha * 1.15).toFixed(3)})`;
          ctx.beginPath(); ctx.ellipse(SUN.dx * SUN.len * 7 + 2, SUN.dy * SUN.len * 7 + 3, 13, 7, Math.atan2(SUN.dy, SUN.dx), 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = biomeKey === 'tundra' ? '#8a94a2' : '#7a6a58';
          ctx.beginPath();
          ctx.moveTo(-10, 4); ctx.lineTo(-6, -7); ctx.lineTo(4, -9); ctx.lineTo(10, 2); ctx.lineTo(6, 6); ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.14)';
          ctx.beginPath(); ctx.moveTo(-6, -7); ctx.lineTo(4, -9); ctx.lineTo(2, -3); ctx.closePath(); ctx.fill();
          break;
        }
        case 'drybush': {
          // dead twigs splay outward in every direction — top-down
          ctx.strokeStyle = '#7a5c34'; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
          for (let i = 0; i < 9; i++) {
            const a = (i / 9) * Math.PI * 2 + rnd.range(-0.2, 0.2);
            const len = rnd.range(6, 12);
            ctx.beginPath(); ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(Math.cos(a + 0.25) * len * 0.6, Math.sin(a + 0.25) * len * 0.6, Math.cos(a) * len, Math.sin(a) * len);
            ctx.stroke();
          }
          break;
        }
        case 'bones': {
          ctx.strokeStyle = '#d8d0b8'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(-7, 2); ctx.lineTo(7, -3); ctx.stroke();
          ctx.fillStyle = '#d8d0b8';
          ctx.beginPath(); ctx.arc(-8, 3, 2.4, 0, Math.PI * 2); ctx.arc(8, -4, 2.4, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#c8c0a8'; ctx.lineWidth = 1.8;
          ctx.beginPath(); ctx.moveTo(-2, 5); ctx.lineTo(3, -1); ctx.stroke();
          break;
        }
        case 'pine': {
          // TRUE top-down conifer: layered jagged canopy + snow dust
          const SUN = (LS.game && LS.game.sun) || { dx: 0.45, dy: 0.6, len: 1, alpha: 0.3 };
          ctx.fillStyle = `rgba(8,8,6,${(SUN.alpha * 1.2).toFixed(3)})`;
          ctx.beginPath(); ctx.ellipse(SUN.dx * SUN.len * 9 + 3, SUN.dy * SUN.len * 9 + 4, 18, 12, Math.atan2(SUN.dy, SUN.dx), 0, Math.PI * 2); ctx.fill();
          for (let layer = 0; layer < 3; layer++) {
            const rr = 16 - layer * 4.5;
            ctx.fillStyle = ['#243c2c', '#2a4634', '#31523c'][layer];
            ctx.beginPath();
            for (let i = 0; i <= 14; i++) {
              const a = (i / 14) * Math.PI * 2 + layer * 0.4;
              const k = (i % 2 ? 1 : 0.72) * (1 + rnd.range(-0.05, 0.05));
              const px2 = Math.cos(a) * rr * k, py2 = Math.sin(a) * rr * 0.85 * k;
              if (i === 0) ctx.moveTo(px2, py2); else ctx.lineTo(px2, py2);
            }
            ctx.closePath(); ctx.fill();
          }
          ctx.fillStyle = 'rgba(226,232,238,0.75)';
          for (let i = 0; i < 6; i++) {
            const a = rnd.range(0, Math.PI * 2), r = rnd.range(2, 11);
            ctx.beginPath(); ctx.arc(Math.cos(a) * r, Math.sin(a) * r, rnd.range(1, 2.2), 0, Math.PI * 2); ctx.fill();
          }
          break;
        }
        case 'iceberg': {
          ctx.fillStyle = 'rgba(180,210,235,0.85)';
          ctx.beginPath();
          ctx.moveTo(-14, 6); ctx.lineTo(-8, -8); ctx.lineTo(2, -12); ctx.lineTo(12, -2); ctx.lineTo(9, 6); ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.5)';
          ctx.beginPath(); ctx.moveTo(-8, -8); ctx.lineTo(2, -12); ctx.lineTo(0, -4); ctx.closePath(); ctx.fill();
          break;
        }
        case 'stump': {
          const SUN = (LS.game && LS.game.sun) || { dx: 0.45, dy: 0.6, len: 1, alpha: 0.3 };
          ctx.fillStyle = `rgba(8,8,6,${(SUN.alpha * 1.1).toFixed(3)})`;
          ctx.beginPath(); ctx.ellipse(SUN.dx * SUN.len * 6 + 2, SUN.dy * SUN.len * 6 + 3, 11, 6, Math.atan2(SUN.dy, SUN.dx), 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#5a4326';
          ctx.beginPath(); ctx.ellipse(0, 0, 9, 6, 0, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#7a5c34';
          ctx.beginPath(); ctx.ellipse(0, 0, 5.5, 3.6, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.ellipse(0, 0, 2.4, 1.6, 0, 0, Math.PI * 2); ctx.stroke();
          break;
        }
        case 'glowstalk': {
          // glowing bulb cluster seen from above
          const t = LS.game.time;
          const nb = 2 + Math.floor(rnd.next() * 2);
          const bulbs = [];
          for (let i = 0; i < nb; i++) {
            const a = (i / nb) * Math.PI * 2 + rnd.range(0, 1);
            bulbs.push([Math.cos(a) * rnd.range(3, 8), Math.sin(a) * rnd.range(3, 8), rnd.range(2.4, 4)]);
          }
          ctx.fillStyle = '#3a4426';
          for (const [bx2, by2, br2] of bulbs) {
            ctx.beginPath(); ctx.arc(bx2, by2, br2 * 0.55, 0, Math.PI * 2); ctx.fill();
          }
          for (let i = 0; i < bulbs.length; i++) {
            const [bx2, by2, br2] = bulbs[i];
            const pulse = 0.6 + 0.4 * Math.sin(t * 2 + seed + i);
            const g = ctx.createRadialGradient(bx2, by2, 0.5, bx2, by2, br2 * 2.6);
            g.addColorStop(0, `rgba(190,240,110,${0.95 * pulse})`);
            g.addColorStop(1, 'rgba(120,180,60,0)');
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(bx2, by2, br2 * 2.6, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#c8ec8a';
            ctx.beginPath(); ctx.arc(bx2, by2, br2 * 0.72, 0, Math.PI * 2); ctx.fill();
          }
          break;
        }
        case 'mutanttree': {
          // sick canopy viewed from above, no trunk
          const t = LS.game.time;
          const SUN = (LS.game && LS.game.sun) || { dx: 0.45, dy: 0.6, len: 1, alpha: 0.3 };
          ctx.fillStyle = `rgba(8,8,6,${(SUN.alpha * 1.2).toFixed(3)})`;
          ctx.beginPath(); ctx.ellipse(SUN.dx * SUN.len * 8 + 3, SUN.dy * SUN.len * 8 + 4, 19, 12, Math.atan2(SUN.dy, SUN.dx), 0, Math.PI * 2); ctx.fill();
          const pulse = 0.5 + 0.5 * Math.sin(t * 1.6 + seed);
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2 + rnd.range(0, 0.9);
            const r = rnd.range(4, 11);
            const cx2 = Math.cos(a) * r, cy2 = Math.sin(a) * r * 0.85;
            ctx.fillStyle = `rgba(${60 + 30 * pulse},${110 + 40 * pulse},44,0.92)`;
            ctx.beginPath(); ctx.arc(cx2, cy2, rnd.range(6, 10), 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = `rgba(${100 + 40 * pulse},${160 + 50 * pulse},60,0.6)`;
            ctx.beginPath(); ctx.arc(cx2 - 2, cy2 - 2, rnd.range(2.4, 4.4), 0, Math.PI * 2); ctx.fill();
          }
          break;
        }
      }
      ctx.restore();
    },

    drawFood(ctx, f, cam, t) {
      const px = (f.x - cam.x) * cam.z + cam.ox;
      const py = (f.y - cam.y) * cam.z + cam.oy;
      const k = f.amount / f.max;
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(cam.z, cam.z);
      switch (f.type) {
        case 'berries': {
          ctx.fillStyle = '#3c5426';
          ctx.beginPath(); ctx.ellipse(0, 0, 7 * k + 2, 5 * k + 2, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#a03c48';
          for (let i = 0; i < 4; i++) {
            const a = i * 1.7 + f.seed;
            ctx.beginPath(); ctx.arc(Math.cos(a) * 4 * k, Math.sin(a) * 3 * k, 2.1 * k, 0, Math.PI * 2); ctx.fill();
          }
          break;
        }
        case 'cactusfruit': {
          ctx.fillStyle = '#4a7a3a';
          ctx.beginPath(); ctx.ellipse(0, 0, 6 * k + 2, 7 * k + 2, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#d97a3a';
          for (let i = 0; i < 3; i++) {
            const a = i * 2.1 + f.seed;
            ctx.beginPath(); ctx.arc(Math.cos(a) * 3.4 * k, Math.sin(a) * 4 * k, 1.9 * k, 0, Math.PI * 2); ctx.fill();
          }
          break;
        }
        case 'lichen': {
          ctx.fillStyle = `rgba(${140},${170},${110},${0.75})`;
          for (let i = 0; i < 4; i++) {
            const a = i * 1.9 + f.seed;
            ctx.beginPath();
            ctx.ellipse(Math.cos(a) * 3.4 * k, Math.sin(a) * 2.6 * k, (3.4 + (i % 2)) * k, 2.2 * k, a, 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }
        case 'glowfungus': {
          const pulse = 0.65 + 0.35 * Math.sin(t * 2.4 + f.seed);
          for (let i = 0; i < 3; i++) {
            const a = i * 2.2 + f.seed;
            const mx = Math.cos(a) * 3.6 * k, my = Math.sin(a) * 2.8 * k;
            const g = ctx.createRadialGradient(mx, my - 3, 0.5, mx, my - 3, 6);
            g.addColorStop(0, `rgba(200,240,130,${0.9 * pulse})`);
            g.addColorStop(1, 'rgba(120,180,60,0)');
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(mx, my - 3, 6, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#d8ecaa';
            ctx.beginPath(); ctx.ellipse(mx, my - 3, 2.2 * k, 1.6 * k, 0, 0, Math.PI * 2); ctx.fill();
          }
          break;
        }
        case 'meat': {
          ctx.fillStyle = '#8a4a32';
          ctx.beginPath(); ctx.ellipse(0, 0, (f.r || 8) * k * 0.9, (f.r || 8) * k * 0.6, f.seed, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#a86a4a';
          ctx.beginPath(); ctx.ellipse(-1, -1, (f.r || 8) * k * 0.5, (f.r || 8) * k * 0.3, f.seed, 0, Math.PI * 2); ctx.fill();
          if (Math.random() < 0.02) LS.particles.spawn('glowmote', f.x + U.RNG_RANGE(-6, 6), f.y, { col: 'rgba(160,190,220,0.7)', size: 1.6, life: 1.2, vy: -10 });
          break;
        }
      }
      ctx.restore();
    },

    drawHazard(ctx, h, cam, t) {
      const px = (h.x - cam.x) * cam.z + cam.ox;
      const py = (h.y - cam.y) * cam.z + cam.oy;
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(cam.z, cam.z);
      switch (h.type) {
        case 'thorns': {
          ctx.fillStyle = '#2a2214';
          ctx.beginPath();
          for (let i = 0; i < 14; i++) {
            const a = (i / 14) * Math.PI * 2 + h.seed;
            const r = h.r * (0.7 + 0.3 * Math.sin(i * 3 + h.seed));
            ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.7);
          }
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 1.6;
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2 + h.seed * 2;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * h.r * 0.3, Math.sin(a) * h.r * 0.2);
            ctx.lineTo(Math.cos(a) * h.r * 0.8, Math.sin(a) * h.r * 0.56);
            ctx.stroke();
          }
          break;
        }
        case 'spines': {
          ctx.fillStyle = 'rgba(150,120,70,0.5)';
          ctx.beginPath(); ctx.ellipse(0, 0, h.r * 0.9, h.r * 0.6, 0, 0, Math.PI * 2); ctx.fill();
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * Math.PI * 2 + h.seed;
            const cx = Math.cos(a) * h.r * 0.5, cy = Math.sin(a) * h.r * 0.34;
            ctx.fillStyle = '#4a7a3a';
            ctx.beginPath(); ctx.ellipse(cx, cy, 5, 8, a, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#dfe8c8'; ctx.lineWidth = 1;
            for (let s = 0; s < 5; s++) {
              const na = a + (s - 2) * 0.5;
              ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(na) * 10, cy + Math.sin(na) * 10); ctx.stroke();
            }
          }
          break;
        }
        case 'thinice': {
          ctx.fillStyle = 'rgba(190,220,245,0.75)';
          ctx.beginPath(); ctx.ellipse(0, 0, h.r, h.r * 0.72, 0, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(120,160,200,0.8)'; ctx.lineWidth = 1.4;
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2 + h.seed;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * h.r * 0.15, Math.sin(a) * h.r * 0.1);
            ctx.lineTo(Math.cos(a) * h.r * 0.85, Math.sin(a) * h.r * 0.6);
            ctx.stroke();
          }
          break;
        }
        case 'radpool': {
          const pulse = 0.6 + 0.4 * Math.sin(t * 2 + h.pulse);
          const g = ctx.createRadialGradient(0, 0, h.r * 0.2, 0, 0, h.r);
          g.addColorStop(0, `rgba(150,220,70,${0.75 * pulse})`);
          g.addColorStop(0.7, `rgba(100,160,50,${0.6 * pulse})`);
          g.addColorStop(1, 'rgba(60,90,30,0.2)');
          ctx.fillStyle = g;
          ctx.beginPath();
          for (let i = 0; i <= 24; i++) {
            const a = (i / 24) * Math.PI * 2;
            const r = h.r * (0.85 + 0.15 * Math.sin(a * 3 + h.seed + t));
            ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.75);
          }
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = `rgba(220,255,140,${0.5 * pulse})`;
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2 + t * 0.7;
            ctx.beginPath(); ctx.arc(Math.cos(a) * h.r * 0.4, Math.sin(a) * h.r * 0.28, 2.4, 0, Math.PI * 2); ctx.fill();
          }
          if (Math.random() < 0.05) LS.particles.spawn('glowmote', h.x + U.RNG_RANGE(-h.r, h.r) * 0.6, h.y + U.RNG_RANGE(-h.r, h.r) * 0.4, { col: '#b8e060', size: 2, life: 1.6, vy: -16 });
          break;
        }
      }
      ctx.restore();
    },
  };

  LS.worldGfx = worldGfx;
  LS.game = Game;
  window.addEventListener('DOMContentLoaded', () => Game.init());
})();
