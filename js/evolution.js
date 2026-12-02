/* ============================================================
   LIVIN SHIT — evolution engine.
   Mutations are NOT random: they are weighted by the bloodline's
   real history this epoch — who hunted you, what you ate, what
   terrain killed you, how often you starved. Every epoch runs on
   its own seed and lasts 500k-1M sim-years (avg ~750k).
   ============================================================ */
window.LS = window.LS || {};
(function () {
  'use strict';
  const LS = window.LS;
  const U = LS.util;
  const { RNG, clamp, lerp } = U;
  const C = LS.CONFIG;

  function roman(n) {
    const map = [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']];
    let out = '';
    for (const [v, s] of map) while (n >= v) { out += s; n -= v; }
    return out || 'I';
  }

  const FOCUS_LABEL = {
    defense: 'Dorsal Spikes', armor: 'Ossified Plates', speed: 'Sprinter Limbs',
    offense: 'Ripping Jaws', senses: 'Wider Eyes', brain: 'Cunning Brain',
    metabolism: 'Lean Metabolism', dietFlex: 'Flexible Gut', hunting: 'Predator Gut',
    grazing: 'Grazer Bulk', radResist: 'Rad-Hard Hide', heatResist: 'Sun-Adapted Hide',
    coldResist: 'Winter Fronds', longevity: 'Slow Cell Death', skinShift: 'New Camouflage',
    growLimb: 'Extra Limb Pair', growSeg: 'Added Body Segment',
  };

  const Evolution = {
    epochIndex: 0,
    yearsInEpoch: 0,
    totalYears: 0,
    threshold: 750000,
    epochSeed: '',
    runSeed: '',
    press: null,
    history: [],

    init(runSeed) {
      this.runSeed = runSeed;
      this.epochIndex = 0;
      this.yearsInEpoch = 0;
      this.totalYears = 0;
      this.history = [];
      this.epochSeed = U.seedStr([runSeed, 'epoch', 0]);
      const rng = new RNG(this.epochSeed);
      this.threshold = Math.round(rng.range(C.EPOCH_MIN, C.EPOCH_MAX));
      this.resetPressures();
    },

    resetPressures() {
      this.press = {
        huntsOnPlayer: new Map(),   // predator species -> count
        killsByPlayer: 0,
        plantsEaten: 0,
        meatEaten: 0,
        starveTicks: 0,
        hazardDeaths: new Map(),    // hazard type -> count
        predationDeaths: 0,
        oldAgeDeaths: 0,
        escapes: 0,
        nearDeaths: 0,
        zones: new Map(),           // 'open' | 'pond' | 'hazard' -> ticks
      };
    },

    /* event hooks called by main.js during play */
    onBite(predator, victim) {
      if (victim.isPlayer) {
        this.press.huntsOnPlayer.set(predator.speciesName, (this.press.huntsOnPlayer.get(predator.speciesName) || 0) + 1);
        if (victim.hp < victim.maxHp() * 0.3) this.press.nearDeaths++;
      }
    },
    onEat(player, food) {
      if (food.type === 'meat') this.press.meatEaten++;
      else this.press.plantsEaten++;
    },
    onStarve(player) { this.press.starveTicks++; },
    onHazard(player, hz) {
      if (player.hp < player.maxHp() * 0.25) this.press.nearDeaths++;
    },
    onPlayerDeath(cause) {
      if (cause.startsWith('predation')) this.press.predationDeaths++;
      else if (cause === 'old age') this.press.oldAgeDeaths++;
      else this.press.hazardDeaths.set(cause, (this.press.hazardDeaths.get(cause) || 0) + 1);
    },
    onEscape() { this.press.escapes++; },

    /* ---------------- geological clock ---------------- */
    tick(dt, speed) {
      const yps = Math.min(C.EPOCH_YPS_BASE * speed, C.EPOCH_RATE_CAP);
      const yrs = yps * dt;
      this.yearsInEpoch += yrs;
      this.totalYears += yrs;
      return this.yearsInEpoch >= this.threshold;
    },

    progress() { return clamp(this.yearsInEpoch / this.threshold, 0, 1); },

    /* ---------------- the change ---------------- */
    computeFocusWeights() {
      const p = this.press;
      const w = [];
      const add = (k, v) => { if (v > 0.01) w.push([k, v]); };

      let huntWeight = 0;
      for (const [, n] of p.huntsOnPlayer) huntWeight += n;
      add('defense', huntWeight * 0.5);
      add('armor', huntWeight * 0.28);
      add('speed', huntWeight * 0.55);
      add('senses', huntWeight * 0.2);

      for (const [hz, n] of p.hazardDeaths) {
        if (hz === 'radpool') add('radResist', n * 1.4);
        if (hz === 'thorns') add('defense', n * 0.8);
        if (hz === 'thinice') { add('armor', n * 0.7); add('coldResist', n * 0.5); }
        if (hz === 'spines') { add('heatResist', n * 0.6); add('armor', n * 0.5); }
      }

      const starve = p.starveTicks / 240;
      add('dietFlex', starve * 1.1);
      add('metabolism', starve * 0.8);
      if (p.meatEaten > p.plantsEaten * 1.4) { add('hunting', 1.1); add('offense', 0.6); }
      if (p.plantsEaten > p.meatEaten * 1.4) add('grazing', 0.9);
      add('offense', p.killsByPlayer * 0.3);
      add('brain', 0.28 + p.escapes * 0.08);
      add('senses', 0.22);
      add('longevity', 0.16);
      add('skinShift', 0.5);
      add('growSeg', 0.14);
      add('growLimb', 0.12);
      if (this.epochIndex === 0) add('growSeg', 0.6); // the cell must become an animal
      if (this.epochIndex === 0) add('growLimb', 0.7);
      return w;
    },

    computeSurvivalRate(genome) {
      const p = this.press;
      let huntWeight = 0;
      for (const [, n] of p.huntsOnPlayer) huntWeight += n;
      let predSpeed = 55, predDmg = 8;
      let s = 30;
      s += clamp((genome.speed - predSpeed) * 0.5, -18, 26);
      s += clamp(genome.iq * 0.14, 0, 13);
      s += (genome.spikes ? 7 : 0) + (genome.plates ? 10 : 0);
      s += clamp(genome.damage * 0.7, 0, 10);
      s -= clamp(p.predationDeaths * 9 + p.nearDeaths * 3.2, 0, 30);
      if (genome.resist.rad > 0.4) s += 3;
      return Math.round(clamp(s, 4, 97));
    },

    buildCardData(player, biomeKey) {
      const weights = this.computeFocusWeights();
      const rng = new RNG(this.epochSeed + ':mut');
      // choose 2-4 focuses
      const nFocus = clamp(rng.int(2, 4), 1, 5);
      const focuses = [];
      const wpool = weights.slice();
      for (let i = 0; i < nFocus && wpool.length; i++) {
        const f = rng.weighted(wpool);
        if (!focuses.includes(f)) focuses.push(f);
        const idx = wpool.findIndex((p) => p[0] === f);
        if (idx >= 0) wpool.splice(idx, 1);
      }
      if (!focuses.length) focuses.push('metabolism', 'skinShift');

      const oldG = player.genome;
      let base = oldG;
      // FIRST EVOLUTION: the protocell must become a proper animal
      if (player.speciesKey === 'protocell') {
        const archByBiome = { forest: 'grazer', desert: 'grazer', tundra: 'midherb', nuclear: 'grazer' };
        const arch = rng.chance(0.3) ? (LS.BIOME_ROSTER[biomeKey][Math.floor(rng.next() * LS.BIOME_ROSTER[biomeKey].length)][0]) : archByBiome[biomeKey];
        base = LS.creature.genomeFromArchetype(arch, biomeKey, rng);
        base.iq = clamp(oldG.iq + rng.range(4, 10), 8, 99);
        base.seedTag = 'EPOCH-I';
      }
      const mutated = LS.creature.mutateGenome(base, focuses, rng);
      mutated.seedTag = U.seedTag(this.epochSeed);
      // the gut this line actually lived with decides the starting category
      mutated.diet = dietCatOf(player.dietVal != null ? player.dietVal : oldG.diet);
      // diet shifts
      const p = this.press;
      if (p.meatEaten > p.plantsEaten * 2 && oldG.diet === 0) mutated.diet = 2;
      if (p.plantsEaten > p.meatEaten * 6 && oldG.diet === 1) mutated.diet = 2;
      if (focuses.includes('hunting') && oldG.diet !== 1 && rng.chance(0.6)) mutated.diet = oldG.diet === 0 ? 2 : 1;

      // pressures summary lines (real events)
      const lines = [];
      let topPred = null, topN = 0;
      for (const [k, n] of p.huntsOnPlayer) if (n > topN) { topPred = k; topN = n; }
      if (topPred && topN >= 2) lines.push(`Hunted by ${topPred} — ${topN} bites this epoch`);
      else if (huntTotal(p) === 0) lines.push('No predator drew blood this epoch');
      const foodTotal = p.plantsEaten + p.meatEaten;
      if (foodTotal > 0) {
        const pct = Math.round(p.plantsEaten / foodTotal * 100);
        lines.push(`Diet: ${pct}% flora, ${100 - pct}% meat (${Math.round(foodTotal)} meals)`);
      }
      if (p.starveTicks > 120) lines.push(`Starved for ${Math.round(p.starveTicks / 60)} real seconds`);
      for (const [hz, n] of p.hazardDeaths) {
        const nm = { radpool: 'rad pools', thorns: 'thorn thickets', thinice: 'thin ice', spines: 'cactus spines' }[hz] || hz;
        lines.push(`The ${nm} claimed ${n} of your line`);
      }
      if (p.predationDeaths > 0) lines.push(`${p.predationDeaths} kin were eaten`);
      if (p.oldAgeDeaths > 0 && lines.length < 3) lines.push(`${p.oldAgeDeaths} elders died of age`);
      if (!lines.length) lines.push('A quiet epoch — the land barely touched you');

      // trait chips
      const traits = focuses.map((f) => FOCUS_LABEL[f] || f);

      // stats delta
      const deltas = {
        survival: [this.lastSurvival == null ? null : this.lastSurvival, this.computeSurvivalRate(mutated)],
        iq: [oldG.iq, mutated.iq],
        size: [oldG.size, mutated.size],
        speed: [oldG.speed, mutated.speed],
        damage: [oldG.damage, mutated.damage],
        diet: [oldG.diet, mutated.diet],
        deathAge: [this.lastDeathAge || C.DEATH_AGE_BASE, deathAgeOf(mutated)],
      };

      const data = {
        epochRoman: roman(this.epochIndex + 1),
        epochIndex: this.epochIndex,
        yearsPassed: this.threshold,
        seedId: U.seedTag(this.epochSeed + ':mut'),
        name: player.name,
        oldGenome: oldG,
        newGenome: mutated,
        focuses,
        traits,
        pressures: lines.slice(0, 4),
        deltas,
        biomeKey,
        survival: this.computeSurvivalRate(mutated),
      };
      return data;
    },

    /* apply after the card is dismissed; returns the (possibly new) player object */
    applyEvolution(player, cardData) {
      let p = player;
      if (player.isPlayer && player.speciesKey === 'protocell') {
        // The protocell object overrides geometry (single-segment cell body,
        // no segGap) — a real animal needs the full Creature body. Swap the
        // individual, keep the lineage (name, position).
        p = new LS.creature.Creature(cardData.newGenome, player.x, player.y, {
          isPlayer: true, speciesKey: 'evolved', kin: true,
          speciesName: player.speciesName, name: player.name,
          dietVal: player.dietVal,
        });
        p.age = 0;
        p.hunger = Math.min(player.hunger, 0.5);
      } else {
        p.genome = cardData.newGenome;
        p.buildGeometry();
        p.buildSkin();
      }
      p.kin = true;
      p.hp = p.maxHp();
      p.age = 0;
      p.hunger = Math.min(p.hunger, 0.5);
      if (p.dietVal == null) p.dietVal = cardData.newGenome.diet === 1 ? 0.82 : cardData.newGenome.diet === 2 ? 0.5 : 0.14;
      p.genome.diet = dietCatOf(p.dietVal);
      this.lastSurvival = cardData.survival;
      this.lastDeathAge = deathAgeOf(cardData.newGenome);
      this.history.push({
        epoch: cardData.epochRoman, seed: cardData.seedId, traits: cardData.traits,
        years: cardData.yearsPassed, survival: cardData.survival,
      });
      this.epochIndex++;
      this.yearsInEpoch = 0;
      this.epochSeed = U.seedStr([this.runSeed, 'epoch', this.epochIndex]);
      const rng = new RNG(this.epochSeed);
      this.threshold = Math.round(rng.range(C.EPOCH_MIN, C.EPOCH_MAX));
      // pressures decay (recent history weighs more than ancient)
      this.press = decayPressures(this.press);
      return p;
    },

    deathAgeInfo(genome) {
      const avg = deathAgeOf(genome);
      return { avg, range: [avg * 0.87, avg * 1.13] };
    },
  };

  function huntTotal(p) { let t = 0; for (const [, n] of p.huntsOnPlayer) t += n; return t; }

  function dietCatOf(v) {
    if (typeof v === 'number') return v < 0.33 ? 0 : v > 0.62 ? 1 : 2;
    return v;
  }

  function deathAgeOf(g) {
    const A = LS.ARCHETYPES[g.arch] || { deathAge: 1 };
    return C.DEATH_AGE_BASE * (A.deathAge || 1) * (0.82 + g.longevity) * (g.size > 16 ? 1.08 : 1);
  }

  function decayPressures(p) {
    const dec = (m, k = 0.5) => { const nm = new Map(); for (const [key, v] of m) if (v * k >= 1) nm.set(key, v * k); return nm; };
    return {
      huntsOnPlayer: dec(p.huntsOnPlayer, 0.45),
      killsByPlayer: p.killsByPlayer * 0.4,
      plantsEaten: p.plantsEaten * 0.35,
      meatEaten: p.meatEaten * 0.35,
      starveTicks: p.starveTicks * 0.3,
      hazardDeaths: dec(p.hazardDeaths, 0.5),
      predationDeaths: p.predationDeaths * 0.4,
      oldAgeDeaths: 0,
      escapes: p.escapes * 0.4,
      nearDeaths: p.nearDeaths * 0.3,
      zones: new Map(),
    };
  }

  LS.evolution = Evolution;
  LS.creature.mutateGenome = LS.creature.mutateGenome; // keep reference
})();
