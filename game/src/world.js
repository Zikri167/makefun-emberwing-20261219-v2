// world.js — the Emberwing archipelago: one volcanic island, its harbour city,
// canyon mesa, forest, lake, lighthouse point and the south-coast runway.
// Everything is analytic and seeded, so the island is identical on every load.

export const SEA_LEVEL = 0;
export const WORLD_RADIUS = 3400;

export const PLACES = {
  volcano:   { x: -950, z: -750, peak: 648, name: 'Mt. Cinder' },
  crater:    { x: -950, z: -750, y: 792 },
  city:      { x: -1080, z: 330, name: 'Port Ember' },
  harbour:   { x: -1520, z: 330, name: 'Ember Harbour' },
  lighthouse:{ x: -1470, z: 980, name: 'Widow Light' },
  runway:    { x: 250, z: 1460, y: 14, headingDeg: 90, length: 980, width: 46, name: 'Ember Field 09' },
  mesa:      { x: 1580, z: 260, name: 'Red Mesa' },
  canyon:    { x: 1560, z: 260, name: 'Sable Canyon' },
  forest:    { x: 760, z: -1040, name: 'Pinefall Forest' },
  fireSite:  { x: 860, z: -980, name: 'Pinefall fire' },
  lake:      { x: 330, z: -330, y: 96, name: 'Mirror Lake' },
  village:   { x: 620, z: 820, name: 'Kite Village' },
  windmill:  { x: -260, z: 240, name: 'Old windmill' },
};

// Deterministic seeded random so placement never changes between loads.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const dist2d = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// Small layered sine noise: hills and coastline wobble without a heightmap file.
function hillNoise(x, z) {
  return (
    Math.sin(x * 0.0016 + z * 0.0011) * 34 +
    Math.sin(x * 0.0042 - z * 0.0031 + 1.7) * 15 +
    Math.sin((x + z) * 0.0091 + 0.6) * 5
  );
}

function gaussian(x, z, cx, cz, sigma, height) {
  const dx = x - cx, dz = z - cz;
  return height * Math.exp(-(dx * dx + dz * dz) / (2 * sigma * sigma));
}

// Blend a patch of ground toward a target height (city shelf, runway strip, lake bowl).
function flatten(h, x, z, cx, cz, radius, target, strength = 1) {
  const d = dist2d(x, z, cx, cz);
  const t = (1 - smoothstep(radius * 0.55, radius, d)) * strength;
  return lerp(h, target, t);
}

// Terrain height in metres at any point. Sea floor sits below zero.
export function heightAt(x, z) {
  const r = Math.hypot(x, z);
  // Island dome with a wobbled coastline.
  const coast = 2350 + Math.sin(Math.atan2(z, x) * 3 + 1.2) * 260 + Math.sin(Math.atan2(z, x) * 7) * 90;
  let h = 150 * (1 - smoothstep(coast * 0.35, coast, r)) - 46 * smoothstep(coast, coast + 700, r);
  h += hillNoise(x, z) * (1 - smoothstep(coast * 0.8, coast + 200, r));
  // Mt. Cinder: a steep cone with a scooped crater bowl.
  const dv = dist2d(x, z, PLACES.volcano.x, PLACES.volcano.z);
  h += PLACES.volcano.peak * Math.exp(-Math.pow(dv / 620, 1.65));
  h -= 74 * Math.exp(-Math.pow(dv / 150, 2));
  h += gaussian(x, z, -430, -1080, 520, 210);          // northern shoulder ridge
  h += gaussian(x, z, 1080, -420, 620, 170);           // eastern highlands
  h += gaussian(x, z, -150, 760, 700, 96);             // gentle southern hills
  // Red Mesa plateau, then Sable Canyon carved north-south through it.
  const mesaT = smoothstep(980, 420, dist2d(x, z, PLACES.mesa.x, PLACES.mesa.z));
  h = lerp(h, 292 + hillNoise(x * 2, z * 2) * 0.35, mesaT * 0.92);
  const canyonAxis = PLACES.canyon.x + Math.sin(z * 0.0016) * 190;
  const canyonCut = Math.exp(-Math.pow((x - canyonAxis) / 128, 2)) *
    smoothstep(-760, -320, z) * (1 - smoothstep(760, 1180, z));
  h -= 238 * canyonCut;
  // Mirror Lake bowl and its still water shelf.
  h = flatten(h, x, z, PLACES.lake.x, PLACES.lake.z, 430, PLACES.lake.y - 6);
  // Port Ember shelf, harbour quay, village green, lighthouse point.
  h = flatten(h, x, z, PLACES.harbour.x + 180, PLACES.harbour.z, 360, 7);
  h = flatten(h, x, z, PLACES.city.x, PLACES.city.z, 600, 24);
  h = flatten(h, x, z, PLACES.village.x, PLACES.village.z, 380, 58);
  h = flatten(h, x, z, PLACES.lighthouse.x, PLACES.lighthouse.z, 300, 30);
  // Runway strip: a long flat shelf along the south coast (east-west).
  const rw = PLACES.runway;
  // The flat shelf reaches further west, carving a clear approach corridor
  // over the coast so final approach to 09 is not through a hillside.
  const along = x < rw.x ? (rw.x - x) * 0.52 : x - rw.x, across = Math.abs(z - rw.z);
  const stripT = (1 - smoothstep(rw.length * 0.62, rw.length * 1.05, along)) *
    (1 - smoothstep(150, 430, across));
  h = lerp(h, rw.y, clamp(stripT, 0, 1));
  return h;
}

export function isOverRunway(x, z) {
  const rw = PLACES.runway;
  return Math.abs(x - rw.x) < rw.length / 2 && Math.abs(z - rw.z) < rw.width / 2 + 6;
}

export function groundHeightAt(x, z) {
  if (isOverRunway(x, z)) return PLACES.runway.y;
  return Math.max(heightAt(x, z), SEA_LEVEL);
}

// ---- Placed scenery, generated once from seeds -----------------------------

function scatterBuildings() {
  const rand = mulberry32(20261219);
  const out = [];
  // Port Ember: dense harbour blocks, taller near the quay, lit windows at dusk.
  for (let i = 0; i < 240; i++) {
    const gx = Math.floor(rand() * 15), gz = Math.floor(rand() * 17);
    const x = PLACES.city.x - 330 + gx * 47 + (rand() - 0.5) * 14;
    const z = PLACES.city.z - 400 + gz * 49 + (rand() - 0.5) * 14;
    if (heightAt(x, z) < 4) continue;
    const quayBoost = clamp(1 - Math.abs(x - (PLACES.city.x - 300)) / 520, 0, 1);
    const tall = rand() < 0.16 + quayBoost * 0.2;
    out.push({
      x, z, w: 22 + rand() * 18, d: 22 + rand() * 18,
      h: tall ? 74 + rand() * 96 : 18 + rand() * 44,
      tone: rand(), roof: rand(), seed: Math.floor(rand() * 1e9),
    });
  }
  // Kite Village: low houses with bright roofs around a green.
  for (let i = 0; i < 46; i++) {
    const a = rand() * Math.PI * 2, rr = 60 + rand() * 300;
    const x = PLACES.village.x + Math.cos(a) * rr, z = PLACES.village.z + Math.sin(a) * rr * 0.8;
    if (heightAt(x, z) < 6) continue;
    out.push({ x, z, w: 16 + rand() * 10, d: 14 + rand() * 10, h: 11 + rand() * 13, tone: rand(), roof: rand(), seed: Math.floor(rand() * 1e9), village: true });
  }
  // Runway hangars and tower.
  const rw = PLACES.runway;
  out.push({ x: rw.x - 180, z: rw.z - 130, w: 96, d: 54, h: 26, tone: 0.4, roof: 0.2, seed: 77, hangar: true });
  out.push({ x: rw.x + 40, z: rw.z - 140, w: 80, d: 48, h: 22, tone: 0.6, roof: 0.5, seed: 78, hangar: true });
  out.push({ x: rw.x + 300, z: rw.z - 120, w: 20, d: 20, h: 58, tone: 0.8, roof: 0.1, seed: 79, tower: true });
  return out;
}

function scatterTrees() {
  const rand = mulberry32(77123);
  const out = [];
  let guard = 0;
  while (out.length < 950 && guard++ < 9000) {
    const x = (rand() - 0.5) * 4700, z = (rand() - 0.5) * 4700;
    const h = heightAt(x, z);
    if (h < 16 || h > 330) continue;
    if (dist2d(x, z, PLACES.city.x, PLACES.city.z) < 470) continue;
    if (dist2d(x, z, PLACES.lake.x, PLACES.lake.z) < 300) continue;
    if (Math.abs(z - PLACES.runway.z) < 190 && Math.abs(x - PLACES.runway.x) < 720) continue;
    const forestBoost = dist2d(x, z, PLACES.forest.x, PLACES.forest.z) < 760 ? 0.95 : 0.42;
    if (rand() > forestBoost) continue;
    out.push({ x, z, y: h, s: 13 + rand() * 17, tone: rand() });
  }
  return out;
}

function scatterBoats() {
  const rand = mulberry32(4451);
  const out = [];
  for (let i = 0; i < 60 && out.length < 26; i++) {
    const nearHarbour = i < 16;
    const x = nearHarbour ? PLACES.harbour.x - 120 - rand() * 620 : (rand() - 0.5) * 5200;
    const z = nearHarbour ? PLACES.harbour.z + (rand() - 0.5) * 980 : 1900 + rand() * 900;
    if (heightAt(x, z) > -4) continue;
    out.push({ x, z, heading: rand() * Math.PI * 2, len: 26 + rand() * 46, tone: rand(), cargo: rand() < 0.4 });
  }
  // The rescue boat of mission four, anchored off the harbour mouth.
  out.push({ x: -1960, z: 120, heading: 0.7, len: 58, tone: 0.9, cargo: true, rescue: true });
  return out;
}

function scatterClouds() {
  const rand = mulberry32(9917);
  const out = [];
  for (let i = 0; i < 34; i++) {
    out.push({
      x: (rand() - 0.5) * 7600, z: (rand() - 0.5) * 7600,
      y: 760 + rand() * 420, s: 260 + rand() * 520, tone: rand(),
    });
  }
  return out;
}

export const BUILDINGS = scatterBuildings();
export const TREES = scatterTrees();
export const BOATS = scatterBoats();
export const CLOUDS = scatterClouds();

// Harbour cranes: simple landmark silhouettes along the quay.
export const CRANES = [
  { x: -1408, z: 60 }, { x: -1418, z: 300 }, { x: -1408, z: 540 },
];
