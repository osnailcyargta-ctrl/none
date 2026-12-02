/* ============================================================
   LIVIN SHIT — UI layer: menus, biome select, HUD, the epoch
   evolution card (slide up -> back -> flip to front), and the
   stone speed bar with the dragging highlight.
   ============================================================ */
window.LS = window.LS || {};
(function () {
  'use strict';
  const LS = window.LS;
  const U = LS.util;
  const { RNG, clamp, lerp, cubicOut } = U;
  const C = LS.CONFIG;

  const $ = (id) => document.getElementById(id);

  const UI = {
    game: null,
    els: {},
    speedStops: [],
    speedPos: [],
    dragging: false,
    evoOpen: false,
    portraitRaf: 0,

    init(game) {
      this.game = game;
      const ids = ['menuMain','menuHow','menuBiomes','hud','introVeil','introText','introBarFill',
        'logoCanvas','menuBg','btnPlay','btnSettingsMain','btnHowPlay','btnHowBack',
        'biomeGrid','btnBiomeBack','btnBiomeStart','btnMigrate','epochYear','evoProgressFill','evoProgressLabel','biomeName',
        'btnPause','btnSettings','playerPanel','ppPortrait','ppName','ppType','ppAge','ppDeathAge','ppSurvival',
        'speedBarBox','speedBar','speedHighlight','speedLabel','speedCapNote',
        'camBox','btnZoomOut','btnZoomIn','btnFollow','zoomLabel','toasts','deathFlash',
        'pauseVeil','btnResume','btnPauseSettings','btnQuitToMenu',
        'settingsModal','segGraphics','segShader','volMaster','chkFps','chkFollow','btnSettingsClose','gfxNote','shaderNote',
        'evoLayer','evoDim','evoCard','evoFlip','evoBackTitle','evoBackEmblem',
        'evoEpochName','evoSeedId','evoYears','evoPortrait','evoName','evoType','evoStats','evoPressures','evoTraits','evoContinue'];
      for (const id of ids) this.els[id] = $(id);

      this.applyTextures();
      this.paintLogo();
      this.buildBiomeCards();
      this.buildSpeedBar();
      this.wire();
      this.showScreen('main');
      this.menuBgLoop();
    },

    applyTextures() {
      U.applyUITextures();
    },

    paintLogo() {
      U.paintLogo(this.els.logoCanvas, 'LIVIN SHIT');
    },

    /* ---------------- screens ---------------- */
    showScreen(name) {
      const { menuMain, menuHow, menuBiomes, hud } = this.els;
      menuMain.classList.toggle('hidden', name !== 'main');
      menuHow.classList.toggle('hidden', name !== 'how');
      menuBiomes.classList.toggle('hidden', name !== 'biomes');
      hud.classList.toggle('hidden', name !== 'game');
      if (name !== 'main') this.stopMenuBg();
    },

    /* ---------------- biome select: pick 3 of 4 ---------------- */
    buildBiomeCards() {
      const grid = this.els.biomeGrid;
      grid.innerHTML = '';
      this.chosenBiomes = [];
      for (const key of ['forest', 'desert', 'tundra', 'nuclear']) {
        const b = LS.BIOMES[key];
        const card = document.createElement('div');
        card.className = 'biome-card';
        card.dataset.biome = key;
        const cv = document.createElement('canvas');
        cv.width = 236; cv.height = 190;
        this.paintBiomeArt(cv, key);
        const info = document.createElement('div');
        info.className = 'bc-info';
        info.innerHTML = `<div class="bc-name">${b.name}</div><div class="bc-desc">${b.desc}</div>`;
        card.appendChild(cv); card.appendChild(info);
        card.addEventListener('click', () => {
          LS.audio.unlock();
          const i = this.chosenBiomes.indexOf(key);
          if (i >= 0) {
            this.chosenBiomes.splice(i, 1);
            card.classList.remove('chosen');
            LS.audio.play('back', { vol: 0.5 });
          } else if (this.chosenBiomes.length < 3) {
            this.chosenBiomes.push(key);
            card.classList.add('chosen');
            LS.audio.play('click');
          } else {
            LS.audio.play('hurt', { vol: 0.3 }); // three lands max
          }
          const n = this.chosenBiomes.length;
          this.els.btnBiomeStart.disabled = n !== 3;
          this.els.btnBiomeStart.textContent = n === 3
            ? 'BEGIN THE LINE'
            : `CHOOSE ${3 - n} MORE LAND${3 - n > 1 ? 'S' : ''}`;
        });
        grid.appendChild(card);
      }
    },

    paintBiomeArt(cv, key) {
      const ctx = cv.getContext('2d');
      const W = cv.width, H = cv.height;
      const rng = new RNG('biomeart:' + key);
      const b = LS.BIOMES[key];
      const [r, g, bl] = b.ground, [r2, g2, b2] = b.ground2;
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, `rgb(${Math.round(r * 1.1)},${Math.round(g * 1.1)},${Math.round(bl * 1.05)})`);
      grad.addColorStop(1, `rgb(${Math.round(r2)},${Math.round(g2)},${Math.round(b2)})`);
      ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
      // sun / sky wash
      const sg = ctx.createRadialGradient(W * 0.7, H * 0.2, 8, W * 0.7, H * 0.2, W * 0.7);
      sg.addColorStop(0, 'rgba(255,240,200,0.5)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);
      const decor = { forest: ['tree','bush','fern'], desert: ['cactus','rock','bones'], tundra: ['pine','rock','iceberg'], nuclear: ['glowstalk','mutanttree','bones'] }[key];
      for (let i = 0; i < 9; i++) {
        const x = rng.next() * W, y = rng.range(H * 0.25, H), s = rng.range(0.5, 1.2) * (y / H);
        LS.worldGfx.drawDecor(ctx, rng.pick(decor), x, y, s, rng.int(0, 3), key, rng.range(0, 1000), 1, { x: 0, y: 0, z: 1, ox: 0, oy: 0 });
      }
      // vignette
      const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(20,14,8,0.55)');
      ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    },

    /* ---------------- speed bar ---------------- */
    buildSpeedBar() {
      const bar = this.els.speedBar;
      bar.innerHTML = '';
      this.speedStops = C.SPEED_STOPS.slice();
      this.speedPos = [];
      const padL = 9, padR = 9;
      this.speedStops.forEach((v, i) => {
        const pct = padL + (i / (this.speedStops.length - 1)) * (100 - padL - padR);
        this.speedPos.push(pct);
        const el = document.createElement('div');
        el.className = 'speed-stop';
        el.style.left = pct + '%';
        el.style.top = '-4px';
        el.textContent = v + '×';
        bar.appendChild(el);
      });
      // highlight under stops: move stops above bar visually
      bar.querySelectorAll('.speed-stop').forEach((el) => { el.style.top = '-14px'; });

      const setHl = (pct) => { this.els.speedHighlight.style.left = pct + '%'; };
      setHl(this.speedPos[C.DEFAULT_SPEED_INDEX]);

      // click an area -> highlight glides there (cubic-out); drag -> follows finger
      let downX = 0, moved = false;
      bar.addEventListener('pointerdown', (e) => {
        this.dragging = true; moved = false; downX = e.clientX;
        bar.setPointerCapture(e.pointerId);
      });
      bar.addEventListener('pointermove', (e) => {
        if (!this.dragging) return;
        if (!moved && Math.abs(e.clientX - downX) < 4) return; // treat as a click, not a drag
        moved = true;
        this.dragTo(e);
      });
      const endDrag = (e) => {
        if (!this.dragging) return;
        this.dragging = false;
        if (!moved) this.dragTo(e);      // let the snap tween glide from the old position
        this.snapToNearest();
      };
      bar.addEventListener('pointerup', endDrag);
      bar.addEventListener('pointercancel', endDrag);
    },

    dragTo(e) {
      const rect = this.els.speedBar.getBoundingClientRect();
      const x = clamp(e.clientX - rect.left, 0, rect.width);
      const pct = (x / rect.width) * 100;
      this.els.speedHighlight.style.left = pct + '%';
      const nearest = this.nearestStopIndex(pct);
      this.game.setSpeed(this.speedStops[nearest], false);
      this.updateSpeedLabel(this.speedStops[nearest]);
    },

    nearestStopIndex(pct) {
      let best = 0, bd = 1e9;
      this.speedPos.forEach((p, i) => { const d = Math.abs(p - pct); if (d < bd) { bd = d; best = i; } });
      return best;
    },

    snapToNearest() {
      const rect = this.els.speedBar.getBoundingClientRect();
      const cur = parseFloat(this.els.speedHighlight.style.left);
      const target = this.speedPos[this.nearestStopIndex(cur)];
      U.tween(this.els.speedHighlight.style, 'left', target, 0.22, cubicOut);
      const idx = this.nearestStopIndex(target);
      this.game.setSpeed(this.speedStops[idx], true);
    },

    glideToStop(idx) {
      const target = this.speedPos[idx];
      U.tween(this.els.speedHighlight.style, 'left', target, 0.38, cubicOut);
      this.game.setSpeed(this.speedStops[idx], true);
    },

    updateSpeedLabel(v) {
      this.els.speedLabel.textContent = v + '×';
      const over = v > C.WORLD_SPEED_CAP;
      this.els.speedCapNote.textContent = over
        ? `WORLD SIM CAPPED AT ${C.WORLD_SPEED_CAP}× — GEOLOGICAL FAST-FORWARD ENGAGED`
        : '';
    },

    /* ---------------- HUD ---------------- */
    updateHUD() {
      const g = this.game;
      const E = LS.evolution;
      const total = (E.totalYears || 0) + E.yearsInEpoch;
      this.els.epochYear.textContent = U.formatYears(total);
      const p = E.progress();
      this.els.evoProgressFill.style.width = (p * 100).toFixed(1) + '%';
      const remain = Math.max(0, E.threshold - E.yearsInEpoch);
      this.els.evoProgressLabel.textContent = `next change in ${U.formatYears(remain)} yrs`;

      const pl = g.player;
      if (pl) {
        let kin = 0;
        for (const m of g.mobs) if (m.kin && !m.dead) kin++;
        this.els.ppAge.textContent = `${Math.round(pl.age)} yrs · HP ${Math.max(0, Math.round(pl.hp))}/${Math.round(pl.maxHp())} · kin ${kin}`;
        const di = LS.evolution.deathAgeInfo(pl.genome);
        this.els.ppDeathAge.textContent = `${Math.round(di.range[0])}–${Math.round(di.range[1])} (avg ${Math.round(di.avg)})`;
        this.els.ppSurvival.textContent = LS.evolution.lastSurvival != null ? LS.evolution.lastSurvival : '—';
        const dv = pl.dietVal != null ? pl.dietVal : (pl.genome.diet === 1 ? 0.82 : pl.genome.diet === 2 ? 0.5 : 0.14);
        const dcat = dv < 0.33 ? 0 : dv > 0.62 ? 1 : 2;
        const dietLabel = LS.DIET_NAMES[dcat].toLowerCase() + ' · ' + Math.round(dv * 100) + '% carn';
        this.els.ppType.textContent = dietLabel;
        this.els.ppType.className = 'pp-type ' + ['herb', 'carn', 'omni'][dcat];
        this.els.ppName.textContent = pl.name;
        // portrait refresh ~4/s
        if (!this._ppT || performance.now() - this._ppT > 260) {
          this._ppT = performance.now();
          this.drawPortrait(this.els.ppPortrait, pl, true);
        }
      }
      this.els.zoomLabel.textContent = g.cam.z.toFixed(1) + '×';
    },

    drawPortrait(cv, cr, mini) {
      const ctx = cv.getContext('2d');
      const W = cv.width, H = cv.height;
      ctx.clearRect(0, 0, W, H);
      // backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#3a3225'); bg.addColorStop(1, '#241c12');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      const t = performance.now() / 1000;
      const cam = { x: 0, y: 0, z: 1, ox: W / 2, oy: H / 2 + H * 0.06, w: W, h: H };
      // fit creature
      const len = cr.bodyLen || cr.bodyR() * 2.4;
      const z = clamp((Math.min(W, H) * (mini ? 0.62 : 0.8)) / Math.max(14, len * 1.35), 0.3, 2.4);
      cam.z = z;
      cam.ox = W / 2 - cr.x * z; cam.oy = H / 2 + H * 0.05 - cr.y * z;
      // shadow patch
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.ellipse(W / 2, H * 0.78, len * z * 0.5, len * z * 0.18, 0, 0, Math.PI * 2); ctx.fill();
      if (cr.speciesKey === 'protocell') {
        LS.creature.drawCell(ctx, cr, cam, t);
      } else {
        LS.creature.drawCreature(ctx, cr, cam, t, LS.game.gfx);
      }
      if (!mini) {
        const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, W * 0.7);
        vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(16,12,8,0.5)');
        ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
      }
    },

    /* ---------------- toasts ---------------- */
    toast(msg, cls = '') {
      const box = this.els.toasts;
      const el = document.createElement('div');
      el.className = 'toast show ' + cls;
      el.textContent = msg;
      box.appendChild(el);
      while (box.children.length > 4) box.removeChild(box.firstChild);
      setTimeout(() => el.classList.add('dying'), 3200);
      setTimeout(() => el.remove(), 4000);
    },

    deathFlash() {
      const df = this.els.deathFlash;
      df.classList.add('on');
      setTimeout(() => df.classList.remove('on'), 700);
    },

    /* ============================================================
       EVOLUTION CARD — slide up (back showing) -> flip to front
       ============================================================ */
    showEvolutionCard(data, onContinue) {
      if (this.evoOpen) return;
      this.evoOpen = true;
      const els = this.els;
      els.evoBackTitle.textContent = 'EPOCH ' + data.epochRoman;
      els.evoEpochName.textContent = 'EPOCH ' + data.epochRoman;
      els.evoSeedId.textContent = 'seed ' + data.seedId;
      els.evoYears.textContent = U.formatYears(data.yearsPassed) + ' years passed';
      els.evoName.textContent = data.name;
      els.evoType.textContent = LS.DIET_NAMES[data.newGenome.diet];
      els.evoType.className = 'pp-type ' + ['herb', 'carn', 'omni'][data.newGenome.diet];
      // stats rows
      const D = data.deltas;
      const rows = [
        ['SURVIVAL RATE', D.survival, (v) => v + '%'],
        ['IQ', D.iq, (v) => Math.round(v)],
        ['SIZE', D.size, (v) => v.toFixed(1)],
        ['SPEED', D.speed, (v) => Math.round(v)],
        ['DAMAGE', D.damage, (v) => v.toFixed(1)],
        ['DEATH AGE', D.deathAge, (v) => Math.round(v) + ' yrs'],
      ];
      els.evoStats.innerHTML = '';
      for (const [k, pair, fmt] of rows) {
        const row = document.createElement('div');
        row.className = 'es-row' + (k === 'DEATH AGE' ? ' wide' : '');
        const oldV = pair[0], newV = pair[1];
        const diff = oldV == null ? null : newV - oldV;
        let chip = '';
        if (diff != null) {
          const rel = Math.abs(diff) / Math.max(1, Math.abs(oldV));
          if (rel < 0.02) chip = '<span class="es-d same">≈</span>';
          else chip = `<span class="es-d ${diff > 0 ? 'up' : 'down'}">${diff > 0 ? '▲' : '▼'} ${Math.abs(rel * 100).toFixed(0)}%</span>`;
        }
        row.innerHTML = `<span class="es-k">${k}</span><span><span class="es-v" data-count="${newV}" data-fmt="${k}">${fmt(newV)}</span>${chip}</span>`;
        els.evoStats.appendChild(row);
      }
      els.evoPressures.innerHTML = '';
      for (const line of data.pressures) {
        const d = document.createElement('div');
        d.textContent = line;
        els.evoPressures.appendChild(d);
      }
      els.evoTraits.innerHTML = '';
      data.traits.forEach((t, i) => {
        const c = document.createElement('span');
        c.className = 'trait-chip';
        c.style.animationDelay = (0.15 * i) + 's';
        c.textContent = t;
        els.evoTraits.appendChild(c);
      });

      // portrait: display creature of the NEW genome
      const disp = new LS.creature.Creature(data.newGenome, 0, 0, { speciesKey: 'portrait', speciesName: data.name });
      disp.spawnT = 0; disp.vx = 0; disp.vy = 0; disp.angle = -Math.PI / 2 * 0.15;
      this._disp = disp;

      els.evoLayer.classList.remove('hidden');
      requestAnimationFrame(() => requestAnimationFrame(() => els.evoLayer.classList.add('on')));
      LS.audio.play('evolve', { vol: 0.9 });

      // phase: back visible -> flip
      els.evoFlip.classList.remove('flipped');
      clearTimeout(this._flipT);
      this._flipT = setTimeout(() => {
        els.evoFlip.classList.add('flipped');
        LS.audio.play('flip', { vol: 0.7 });
        setTimeout(() => this.startCountUps(), 950);
      }, 1250);

      this._evoContinueCb = onContinue;
      this.portraitLoop();
    },

    startCountUps() {
      this.els.evoStats.querySelectorAll('.es-v').forEach((el) => {
        const target = parseFloat(el.dataset.count);
        const key = el.dataset.fmt;
        const obj = { v: key === 'SURVIVAL RATE' ? 0 : target * 0.4 };
        const fmt = (v) => {
          switch (key) {
            case 'SURVIVAL RATE': return Math.round(v) + '%';
            case 'IQ': case 'SPEED': return Math.round(v);
            case 'DEATH AGE': return Math.round(v) + ' yrs';
            default: return v.toFixed(1);
          }
        };
        U.tween(obj, 'v', target, 0.9, cubicOut, () => {});
        const tick = () => {
          if (!this.evoOpen) return;
          el.textContent = fmt(obj.v);
          if (Math.abs(obj.v - target) > 0.01) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    },

    portraitLoop() {
      cancelAnimationFrame(this.portraitRaf);
      const loop = () => {
        if (!this.evoOpen) return;
        this.drawPortrait(this.els.evoPortrait, this._disp, false);
        this.portraitRaf = requestAnimationFrame(loop);
      };
      loop();
    },

    closeEvolutionCard() {
      if (!this.evoOpen) return;
      this.evoOpen = false;
      cancelAnimationFrame(this.portraitRaf);
      const els = this.els;
      els.evoLayer.classList.remove('on');
      setTimeout(() => els.evoLayer.classList.add('hidden'), 650);
      const cb = this._evoContinueCb;
      this._evoContinueCb = null;
      if (cb) cb();
    },

    /* ---------------- settings ---------------- */
    openSettings() {
      this.els.settingsModal.classList.remove('hidden');
      this.syncSettings();
      LS.audio.play('click', { vol: 0.6 });
    },
    closeSettings() {
      this.els.settingsModal.classList.add('hidden');
      LS.audio.play('back', { vol: 0.6 });
    },
    syncSettings() {
      const g = this.game;
      this.els.segGraphics.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === g.gfxKey));
      this.els.segShader.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === g.shaderKey));
      this.els.gfxNote.textContent = {
        potato: 'runs on a toaster. minimal everything.',
        low: 'lean frames, few particles.',
        medium: 'the intended balance.',
        high: 'full detail, more life on screen.',
        holy: 'max density, max vfx. may warm your lap.',
      }[g.gfxKey];
      this.els.shaderNote.textContent = {
        low: 'gentle grading + vignette',
        medium: 'adds shimmer, rays, radiation pulse',
        high: 'adds bloom, snow sparkle',
        ultra: 'everything: grain, aberration, full power',
      }[g.shaderKey];
      this.els.volMaster.value = Math.round(LS.audio.volume * 100);
      this.els.chkFps.checked = g.showFps;
      this.els.chkFollow.checked = g.followCam;
    },

    /* ---------------- pause ---------------- */
    showPause(v) { this.els.pauseVeil.classList.toggle('hidden', !v); },

    /* ---------------- menu background ---------------- */
    menuBgLoop() {
      const cv = this.els.menuBg;
      const ctx = cv.getContext('2d');
      let raf = 0;
      const motes = [];
      const rng = new RNG('menubg');
      for (let i = 0; i < 46; i++) motes.push({ x: rng.next(), y: rng.next(), s: rng.range(1, 3.4), v: rng.range(4, 16), ph: rng.range(0, 9), g: rng.chance(0.3) });
      const draw = (ts) => {
        if (this.els.menuMain.classList.contains('hidden')) { this._menuRaf = requestAnimationFrame(draw); return; }
        const W = cv.width = cv.clientWidth || window.innerWidth;
        const H = cv.height = cv.clientHeight || window.innerHeight;
        const t = ts / 1000;
        // dark earth wash
        const g0 = ctx.createLinearGradient(0, 0, 0, H);
        g0.addColorStop(0, '#241a10'); g0.addColorStop(1, '#120d08');
        ctx.fillStyle = g0; ctx.fillRect(0, 0, W, H);
        // ground silhouette
        ctx.fillStyle = 'rgba(20,14,8,0.8)';
        ctx.beginPath(); ctx.moveTo(0, H);
        for (let x = 0; x <= W; x += 60) {
          const y = H - 40 - U.fbm(x * 0.004, 3.7, 3) * 90;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
        // distant grass strokes
        ctx.strokeStyle = 'rgba(40,32,16,0.9)';
        for (let i = 0; i < 70; i++) {
          const x = (i / 70) * W;
          const y = H - 30 - U.fbm(x * 0.004, 3.7, 3) * 90;
          ctx.beginPath(); ctx.moveTo(x, y + 8);
          ctx.lineTo(x + Math.sin(t * 0.7 + i) * 3, y - 14 - (i % 5) * 3);
          ctx.stroke();
        }
        // motes
        for (const m of motes) {
          m.y -= (m.v / H) * 0.016;
          if (m.y < -0.05) m.y = 1.05;
          const px = (m.x + Math.sin(t * 0.4 + m.ph) * 0.02) * W;
          const py = m.y * H;
          ctx.globalAlpha = 0.35 + 0.3 * Math.sin(t * 1.3 + m.ph);
          ctx.fillStyle = m.g ? '#d9a441' : '#8a8a70';
          ctx.beginPath(); ctx.arc(px, py, m.s, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
        this._menuRaf = requestAnimationFrame(draw);
      };
      this._menuRaf = requestAnimationFrame(draw);
    },
    stopMenuBg() { cancelAnimationFrame(this._menuRaf); },

    /* ---------------- intro seeding ---------------- */
    showIntro(biomeName, done) {
      const els = this.els;
      els.introText.textContent = 'THE ' + biomeName + ' TAKES SHAPE...';
      els.introVeil.classList.remove('hidden', 'fade');
      els.introBarFill.style.width = '0%';
      let p = 0;
      const iv = setInterval(() => {
        p += 0.08 + Math.random() * 0.1;
        els.introBarFill.style.width = Math.min(100, p * 100) + '%';
        if (p >= 1) {
          clearInterval(iv);
          els.introVeil.classList.add('fade');
          setTimeout(() => { els.introVeil.classList.add('hidden'); done(); }, 750);
        }
      }, 90);
    },

    /* ---------------- wiring ---------------- */
    wire() {
      const g = this.game;
      const click = (fn, snd = 'click') => (e) => { LS.audio.unlock(); LS.audio.play(snd, { vol: 0.6 }); fn(e); };

      this.els.btnPlay.addEventListener('click', click(() => { this.showScreen('biomes'); }));
      this.els.btnHowPlay.addEventListener('click', click(() => { this.showScreen('how'); }));
      this.els.btnHowBack.addEventListener('click', click(() => { this.showScreen('main'); }, 'back'));
      this.els.btnBiomeBack.addEventListener('click', click(() => { this.showScreen('main'); }, 'back'));
      this.els.btnBiomeStart.addEventListener('click', click(() => {
        if (this.chosenBiomes && this.chosenBiomes.length === 3) this.game.startRun(this.chosenBiomes.slice());
      }));
      this.els.btnMigrate.addEventListener('click', click(() => {
        this.showPause(false);
        this.game.migrate();
      }));
      this.els.btnSettingsMain.addEventListener('click', click(() => this.openSettings()));
      this.els.btnSettings.addEventListener('click', click(() => this.openSettings()));
      this.els.btnSettingsClose.addEventListener('click', click(() => this.closeSettings(), 'back'));

      this.els.segGraphics.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        g.setGraphics(b.dataset.v);
        this.syncSettings();
        LS.audio.play('click');
      });
      this.els.segShader.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        g.setShader(b.dataset.v);
        this.syncSettings();
        LS.audio.play('click');
      });
      this.els.volMaster.addEventListener('input', () => LS.audio.setVolume(this.els.volMaster.value / 100));
      this.els.chkFps.addEventListener('change', () => { g.showFps = this.els.chkFps.checked; g.updateFpsMeter(); });
      this.els.chkFollow.addEventListener('change', () => { g.followCam = this.els.chkFollow.checked; });

      this.els.btnPause.addEventListener('click', click(() => g.togglePause()));
      this.els.btnResume.addEventListener('click', click(() => g.togglePause(), 'back'));
      this.els.btnPauseSettings.addEventListener('click', click(() => this.openSettings()));
      this.els.btnQuitToMenu.addEventListener('click', click(() => g.quitToMenu(), 'back'));

      this.els.btnZoomIn.addEventListener('click', click(() => g.zoomBy(1.25)));
      this.els.btnZoomOut.addEventListener('click', click(() => g.zoomBy(0.8)));
      this.els.btnFollow.addEventListener('click', click(() => g.recenterCam()));

      this.els.evoContinue.addEventListener('click', () => {
        LS.audio.play('click', { vol: 0.7 });
        this.closeEvolutionCard();
      });
      window.addEventListener('keydown', (e) => {
        if (this.evoOpen && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          this.closeEvolutionCard();
        }
        if (e.key === 'Escape' && !this.els.settingsModal.classList.contains('hidden')) {
          this.closeSettings();
        }
      });
    },
  };

  LS.ui = UI;
})();
