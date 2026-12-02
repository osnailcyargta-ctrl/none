/* ============================================================
   LIVIN SHIT — config: the laws of this little universe.
   ============================================================ */
window.LS = window.LS || {};

LS.CONFIG = {
  // ---- world ----
  WORLD_SIZE: 4600,            // square world, bounded by natural rim (smaller = denser life)
  CHUNK: 256,
  CHUNK_CACHE: 110,

  // ---- geological time ----
  // The sim compresses geological time: at 1x, ~1200 sim-years tick per
  // real second, linear with the speed slider. An epoch (500k-1M yrs)
  // therefore lands in ~7-14 real minutes at 1x, and seconds at 500x.
  EPOCH_MIN: 500000,
  EPOCH_MAX: 1000000,
  EPOCH_YPS_BASE: 1200,        // sim-years per real second at 1x
  EPOCH_RATE_CAP: 60000,       // stability cap on epoch flow (yrs/sec)

  // ---- creature life clock ----
  // Creature aging runs on the *world* clock (capped) so bodies stay
  // watchable at any time-flow setting.
  AGE_YPS: 1.0,                // creature-years per world-second at 1x life speed
  LIFE_SPEED_CAP: 25,          // biological clocks (aging/hunger/breeding) cap here
  WORLD_SPEED_CAP: 60,         // movement/plants/day-night follow the slider up to here; above = geological fast-forward
  DAY_LENGTH: 150,             // real seconds per full day-night cycle at 1x world speed
  DEATH_AGE_BASE: 130,         // years; drifts a little each evolution

  // ---- speed bar ----
  SPEED_STOPS: [0.1, 1, 2, 5, 10, 25, 50, 100, 250, 500],
  DEFAULT_SPEED_INDEX: 3,      // 5x

  // ---- population ----
  DESPAWN_OFFCAM: 30,          // real seconds out of camera -> despawn
  MOB_CAP_BY_GFX: { potato: 110, low: 145, medium: 195, high: 240, holy: 300 },
  PLANT_TARGET: 300,

  // ---- breeding ----
  BREED: {
    cooldown: 16,              // world-seconds between births per parent
    radius: 110,               // mate seeking radius (world units)
    hungerMax: 0.55,           // both parents must be this fed
    adultAge: 8,               // years before fertile
    litterMin: 1, litterMax: 2,
    kinCap: 24,                // max living members of the player line
  },

  // ---- micro scale ----
  MICRO: { startZoom: 2.6, protoR0: 8, protoRMax: 13, grains: 96, grainR: [26, 84] },

  // ---- camera ----
  ZOOM_MIN: 0.35, ZOOM_MAX: 4.5,

  // ---- shader intensity presets (0..1 strength + feature flags) ----
  SHADER_LEVELS: {
    low:    { strength: 0.35, shimmer: false, sparkle: false, rays: false, bloom: false, grain: false, aberr: false, pulse: false, res: 0.8 },
    medium: { strength: 0.6,  shimmer: true,  sparkle: false, rays: true,  bloom: false, grain: false, aberr: false, pulse: true,  res: 0.85 },
    high:   { strength: 0.85, shimmer: true,  sparkle: true,  rays: true,  bloom: true,  grain: false, aberr: false, pulse: true,  res: 1.0 },
    ultra:  { strength: 1.0,  shimmer: true,  sparkle: true,  rays: true,  bloom: true,  grain: true,  aberr: true,  pulse: true,  res: 1.0 },
  },

  // ---- graphics presets ----
  GFX: {
    potato: { pixelRatio: 0.55, particles: 0.15, shadows: false, blobShadow: true,  texRes: 0.5,  sway: false, footprints: false, decorDensity: 0.55, entityCap: 110, glints: false, windFx: false },
    low:    { pixelRatio: 0.75, particles: 0.4,  shadows: false, blobShadow: true,  texRes: 0.7,  sway: false, footprints: false, decorDensity: 0.8,  entityCap: 145, glints: false, windFx: false },
    medium: { pixelRatio: 1.0,  particles: 0.7,  shadows: true,  blobShadow: false, texRes: 1.0,  sway: true,  footprints: false, decorDensity: 1.0,  entityCap: 195, glints: false, windFx: true  },
    high:   { pixelRatio: 1.0,  particles: 1.0,  shadows: true,  blobShadow: false, texRes: 1.0,  sway: true,  footprints: true,  decorDensity: 1.0,  entityCap: 240, glints: true,  windFx: true  },
    holy:   { pixelRatio: 1.25, particles: 1.6,  shadows: true,  blobShadow: false, texRes: 1.0,  sway: true,  footprints: true,  decorDensity: 1.3,  entityCap: 300, glints: true,  windFx: true  },
  },
  GFX_ORDER: ['potato', 'low', 'medium', 'high', 'holy'],

  // ---- audio ----
  SFX: ['click','hover','back','start','evolve','flip','eat','bite','hurt','death','pop','hazard','sizzle','heart'],
  AMBIENTS: { forest: 'amb_forest', desert: 'amb_desert', tundra: 'amb_tundra', nuclear: 'amb_nuclear' },
};

/* ---------------- biomes ---------------- */
LS.BIOMES = {
  forest: {
    key: 'forest', name: 'FOREST',
    desc: 'Wet green shadow. Berries, moss and hidden teeth.',
    ground: [72, 92, 46], ground2: [52, 70, 34], accent: [96, 118, 52],
    water: [40, 68, 86],
    flora: 'berries', hazard: 'thorns',
    tint: [1.02, 1.0, 0.94], weather: 'leaf',
    dayAmbient: [0.62, 0.64, 0.5],
    species: ['mossgrazer','tuskforager','fernstalker','canopyprowler','barksnapper'],
    nameBits: ['Moss','Fern','Bramble','Canopy','Bark','Thistle','Bolet','Willow','Loam','Nettle'],
  },
  desert: {
    key: 'desert', name: 'DESERT',
    desc: 'Blazing bone-dunes. Water is a rumor; spines are law.',
    ground: [188, 152, 88], ground2: [158, 124, 70], accent: [206, 172, 104],
    water: [70, 110, 120],
    flora: 'cactusfruit', hazard: 'spines',
    tint: [1.08, 1.0, 0.88], weather: 'dust',
    dayAmbient: [0.85, 0.72, 0.52],
    species: ['duneskimmer','sunlapper','glassfang','miragestalker','boncrusher'],
    nameBits: ['Dune','Sun','Glass','Mirage','Bone','Sand','Scarab','Vulture','Grit','Mesa'],
  },
  tundra: {
    key: 'tundra', name: 'TUNDRA',
    desc: 'White silence over black rock. Warmth is currency.',
    ground: [196, 204, 210], ground2: [150, 160, 172], accent: [226, 232, 238],
    water: [120, 150, 170],
    flora: 'lichen', hazard: 'thinice',
    tint: [0.92, 0.98, 1.12], weather: 'snow',
    dayAmbient: [0.6, 0.7, 0.85],
    species: ['snowhopper','lichencrawler','frostmaw','blizzardrunner','glacierback'],
    nameBits: ['Snow','Frost','Glacier','Blizzard','Rime','Ice','Aurora','Hoar','Sleet','Pine'],
  },
  nuclear: {
    key: 'nuclear', name: 'NUCLEAR INFECTION',
    desc: 'The old wound still breathes. What grows here glows.',
    ground: [66, 70, 52], ground2: [44, 47, 36], accent: [96, 104, 62],
    water: [90, 140, 60],
    flora: 'glowfungus', hazard: 'radpool',
    tint: [0.9, 1.06, 0.9], weather: 'ash',
    dayAmbient: [0.5, 0.6, 0.45],
    species: ['ashnibbler','sporehopper','glowstalker','fissionmaw','wastebulk'],
    nameBits: ['Ash','Spore','Glow','Fission','Waste','Rad','Melt','Blight','Hollow','Bloom'],
  },
};

/* ---------------- species archetypes ----------------
   These are *gene-range templates*, not drawn characters: the
   procedural engine grows every body from them. diet: 0 herb, 1 carn, 2 omni */
LS.ARCHETYPES = {
  // herbivores
  grazer:    { diet: 0, size: [5, 9],  speed: [42, 55], damage: [2, 4],  iq: [18, 34], segs: [3, 5], limbs: [2, 3], limbType: 1, dorsal: [0, 1], eyes: 2, jaw: [0, 1], tail: [0, 2], deathAge: 1.0 },
  midherb:   { diet: 0, size: [9, 14], speed: [34, 46], damage: [3, 6],  iq: [22, 38], segs: [4, 6], limbs: [2, 3], limbType: 1, dorsal: [1, 2], eyes: 2, jaw: [0, 1], tail: [1, 2], deathAge: 1.1 },
  tankherb:  { diet: 0, size: [14, 19], speed: [26, 36], damage: [5, 8], iq: [16, 28], segs: [5, 7], limbs: [2, 3], limbType: 1, dorsal: [2, 3], eyes: 2, jaw: [1, 2], tail: [1, 2], deathAge: 1.2 },
  // carnivores
  stalker:   { diet: 1, size: [7, 11], speed: [52, 66], damage: [6, 10], iq: [34, 52], segs: [3, 5], limbs: [2, 3], limbType: 1, dorsal: [0, 1], eyes: 2, jaw: [2, 3], tail: [2, 3], deathAge: 0.9 },
  sprinter:  { diet: 1, size: [5, 8],  speed: [62, 78], damage: [4, 8],  iq: [30, 46], segs: [3, 4], limbs: [2, 3], limbType: 1, dorsal: [0, 1], eyes: 2, jaw: [1, 3], tail: [2, 3], deathAge: 0.85 },
  ambusher:  { diet: 1, size: [10, 15], speed: [44, 58], damage: [9, 14], iq: [36, 54], segs: [4, 6], limbs: [1, 3], limbType: 1, dorsal: [1, 2], eyes: 2, jaw: [3, 4], tail: [1, 3], deathAge: 0.95 },
  // omnivores / misc
  scrapper:  { diet: 2, size: [6, 10], speed: [40, 54], damage: [4, 8],  iq: [30, 46], segs: [3, 5], limbs: [2, 3], limbType: 1, dorsal: [0, 2], eyes: 2, jaw: [1, 3], tail: [1, 2], deathAge: 1.0 },
  nibbler:   { diet: 2, size: [3, 6],  speed: [46, 60], damage: [1, 3],  iq: [20, 36], segs: [2, 4], limbs: [1, 2], limbType: 1, dorsal: [0, 1], eyes: 2, jaw: [0, 1], tail: [0, 2], deathAge: 0.9 },
};

LS.BIOME_ROSTER = {
  forest:    [['grazer', 0.30], ['midherb', 0.22], ['stalker', 0.16], ['sprinter', 0.14], ['scrapper', 0.18]],
  desert:    [['grazer', 0.26], ['sprinter', 0.18], ['ambusher', 0.14], ['nibbler', 0.2], ['scrapper', 0.22]],
  tundra:    [['midherb', 0.24], ['tankherb', 0.18], ['stalker', 0.18], ['sprinter', 0.16], ['scrapper', 0.24]],
  nuclear:   [['grazer', 0.24], ['nibbler', 0.2], ['ambusher', 0.16], ['stalker', 0.16], ['tankherb', 0.24]],
};

/* species display names per biome (label only — bodies stay procedural) */
LS.SPECIES_NAMES = {
  forest:    { grazer: 'Moss Grazer', midherb: 'Tuskforager', stalker: 'Fern Stalker', sprinter: 'Canopy Prowler', scrapper: 'Barksnapper' },
  desert:    { grazer: 'Dune Skimmer', sprinter: 'Sunlapper', ambusher: 'Glassfang', nibbler: 'Mirage Nibbler', scrapper: 'Bonecrusher' },
  tundra:    { midherb: 'Snowhopper', tankherb: 'Glacierback', stalker: 'Frostmaw', sprinter: 'Blizzardrunner', scrapper: 'Lichen Crawler' },
  nuclear:   { grazer: 'Ash Nibbler', nibbler: 'Sporehopper', ambusher: 'Glowstalker', stalker: 'Fissionmaw', tankherb: 'Wastebulk' },
};

LS.DIET_NAMES = ['Herbivore', 'Carnivore', 'Omnivore'];
