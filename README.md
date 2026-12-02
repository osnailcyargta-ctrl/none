# LIVIN SHIT

**A primitive top-down evolution simulator. One cell, endless forms, everything grown from code.**

Live on GitHub Pages: **https://osnailcyargta-ctrl.github.io/none/**

No engine. No sprite sheets. No AI image generation. Every creature body, every UI
texture, every sound effect and every shader is produced by algorithms written from
scratch in this repository.

---

## The pitch

You begin as **two cells — a breeding pair** — in a raw, hand-textured world, smaller
than a grain of sand. They multiply fast, and when one dies it is really gone: control
passes to the nearest kin, and if the line ever dips below two, a new pair emerges.
Time flows in geological
epochs of **500,000 – 1,000,000 years** (average ~750k). Each epoch, the *real* history
of your bloodline — who bit you, what you ate, which hazards killed your kin — decides
how your body mutates. A flip-card rises from the bottom of the screen showing its
blank stone back, then spins over to reveal your new form: portrait, survival rate,
IQ, size, speed, damage, diet and death-age range, plus the pressures that shaped you.

Nothing about your future form is pre-drawn. The morphology engine grows segments,
limb pairs, eyes, jaws, tails, spikes, plates and fronds pixel by pixel, seeded per
epoch, and every part animates: gait cycles, jaw snaps, hurt flashes, pop-ins,
morph bursts.

> **Evidence gallery**: run `python3 tools/ci_screenshots.py` — it boots the game headless
> and writes the full set of verification screenshots (menu, biome select, gameplay in
> all four biomes, evolution cards, zoom, shader tiers) into `docs/screenshots/`.

## Features

- **Main menu** with painted procedural logo, textured stone/hide UI (no flat panels)
- **4 biomes, pick 3** — Forest, Desert, Tundra, Nuclear Infection. Your bloodline
  wanders between the three chosen lands (pause menu → WANDER TO NEXT LAND), carrying
  every adaptation it earned; each land has its own palette, flora, hazards, weather
  particles and roster of procedurally-grown species
- **Real WebGL top-down shader pass** with 4 intensity levels (LOW / MEDIUM / HIGH /
  ULTRA HIGH): biome colour science, day-night ambient light, god rays, heat shimmer,
  snow sparkle, radiation pulse, bloom, film grain, chromatic aberration
- **5 graphics presets** — POTATO / LOW / MEDIUM / HIGH / **HOLY SHIT** (max VFX,
  particle density, entity cap, shadows, wind sway, footprints, nuclear lightning)
- **Evolution card**: slide-up from below, fade in showing the card's back, smooth
  spin to the front, count-up stat animations, trait chips, pressure report, per-epoch seed id
- **Pressure-driven mutations**: hunted → spikes/speed; starved → flexible gut;
  rad deaths → rad-hard hide; meat-heavy diet → predator gut. Random noise only fills the gaps
- **Speed bar** (1× 2× 5× 10× 25× … up to **500×**, down to **0.1×**): click a stop and
  the glowing highlight glides there on a cubic-out curve; or drag it and it snaps
- **Living ecosystem**: predators hunt, herbivores graze, omnivores do both, corpses
  decay, flora regrows, hazards (thorns, spines, thin ice, rad pools) kill
- **Despawn culling**: creatures out of camera for 30 real seconds despawn; chunked
  terrain, visible-only draws, pooled particles — no lag
- **Camera**: wheel/buttons zoom 0.35×–3×, drag to look around, recenter follow
- **Lineage**: if your creature dies (yes, other animals can eat it — and it can die
  to environmental objects) the strongest descendant carries on
- **Procedural audio**: 14 SFX + 4 biome ambience loops, all rendered by pure numpy
  DSP in [`tools/generate_sfx.py`](tools/generate_sfx.py) — no synth plugins, no AI, no
  samples from anyone, encoded to MP3

## Play

Open the Pages URL above, or serve locally:

```bash
python3 -m http.server 8000
# http://localhost:8000
```

**Controls:** mouse wheel / `+` `−` zoom · drag or arrows to pan · WASD nudges your
creature · `P` pause · click/drag the stone bar for time flow · Enter closes the
evolution card.

## The time model (honest note)

The design brief asked for "1 year = 1 real minute at 1×" *and* epochs of 500k–1M
years — literally that would put your first evolution about 12,500 real hours away.
The sim therefore compresses geological time: **~1,200 sim-years per real second at
1×**, linear with the speed slider, capped at 60k years/sec for stability. An epoch
runs ~7–14 real minutes at 1×, seconds at 500×. The 500k–1M year figures, the 0.1×–500×
range and the 2×→0.5 min style scaling all behave as specified; the constant is the
compression. Creature aging runs on a capped world clock so bodies stay watchable
at any flow rate.

## Development

```bash
# regenerate every sound from code (numpy + ffmpeg required)
python3 tools/generate_sfx.py

# morphology test rig — opens a grid of grown forms
python3 -m http.server 8000
# http://localhost:8000/tools/creature_lab.html
```

Source layout:

```
index.html            shell + UI templates
css/style.css         primitive theme (textures injected at boot)
js/config.js          laws of the universe: biomes, presets, epochs
js/util.js            seeded RNG, value noise, pixel texture painters
js/audio.js           WebAudio manager for the MP3 set
js/particles.js       pooled VFX (leaves, dust, snow, ash, glints, ripples)
js/world.js           chunked pixel-painted terrain, flora, hazards
js/creature.js        genome, morphology builder, skin painter, AI, spatial hash
js/evolution.js       epoch clock, pressure tracker, mutation engine
js/shaders.js         the WebGL post pass (GLSL, written from scratch)
js/ui.js              menus, HUD, evolution card, speed bar
js/main.js            loop, camera, population, culling, render pipeline
tools/generate_sfx.py pure-numpy DSP sound design -> MP3
tools/ci_screenshots.py headless verification -> docs/screenshots/
tools/creature_lab.html morphology test grid
```

## License

MIT — see [LICENSE](LICENSE).
