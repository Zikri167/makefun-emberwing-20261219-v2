// render.js — a painter's-algorithm 3D renderer on plain canvas: shaded
// terrain polygons, harbour city with lit windows, sea glitter, runway
// lights, target rings, clouds, particles and the Emberwing herself.
// No libraries, no images: every pixel is drawn from the world data.

import {
  BUILDINGS, BOATS, CLOUDS, CRANES, PLACES, TREES,
  clamp, dist2d, heightAt, lerp, mulberry32,
} from './world.js';
import { aircraftFaces, aircraftShadow } from './aircraft.js';
import { particleStyle } from './effects.js';

// Time-of-day palettes: sky stops, fog, sun direction and light levels.
export const PALETTES = {
  golden: {
    sky: [[0, '#27406e'], [0.42, '#7d6a8e'], [0.68, '#e08a52'], [0.86, '#ffb066'], [1, '#ffd9a0']],
    fog: [238, 166, 106], sunDir: norm3([-0.78, 0.30, -0.34]), sunRgb: [255, 196, 120],
    ambient: 0.52, diffuse: 0.78, windowLit: 0.38, stars: 0.12, sea: [36, 92, 122], dusk: 0.35, tint: [1.02, 0.95, 0.88],
  },
  dusk: {
    sky: [[0, '#141c3e'], [0.4, '#3d3468'], [0.66, '#9a4f74'], [0.85, '#e87a52'], [1, '#ffb37a']],
    fog: [214, 130, 104], sunDir: norm3([-0.86, 0.13, 0.28]), sunRgb: [255, 164, 96],
    ambient: 0.4, diffuse: 0.66, windowLit: 0.82, stars: 0.45, sea: [26, 62, 96], dusk: 0.75, tint: [0.94, 0.82, 0.9],
  },
  night: {
    sky: [[0, '#060b22'], [0.45, '#12204a'], [0.72, '#27406e'], [0.9, '#4a5a86'], [1, '#7d7f9e']],
    fog: [74, 88, 128], sunDir: norm3([0.55, 0.62, -0.4]), sunRgb: [214, 228, 255],
    ambient: 0.3, diffuse: 0.42, windowLit: 0.96, stars: 1, sea: [14, 40, 72], dusk: 1, tint: [0.5, 0.58, 0.86],
  },
  dawn: {
    sky: [[0, '#2c4a78'], [0.45, '#8a7a9e'], [0.7, '#e8a06a'], [0.88, '#ffc284'], [1, '#ffe3b0']],
    fog: [242, 182, 128], sunDir: norm3([0.8, 0.26, -0.2]), sunRgb: [255, 210, 140],
    ambient: 0.54, diffuse: 0.76, windowLit: 0.3, stars: 0.06, sea: [40, 100, 130], dusk: 0.25, tint: [1.0, 0.97, 0.92],
  },
};

function norm3(v) {
  const m = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / m, v[1] / m, v[2] / m];
}

const mixRgb = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const css = (rgb, alpha = 1) => `rgba(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0},${alpha})`;

// ---- Terrain mesh, built once ----------------------------------------------
const GRID_STEP = 76, GRID_HALF = 3500;
let terrainQuads = null;

function terrainColour(x, z, h, slope, hash) {
  const v = 0.965 + hash * 0.07;
  const dv = dist2d(x, z, PLACES.volcano.x, PLACES.volcano.z);
  if (h < -14) return [24, 66, 96].map((c) => c * v);                    // sea floor
  if (h < 3) return [196, 172, 128].map((c) => c * v);                  // wet sand / foam edge
  if (h < 13) return [222, 196, 146].map((c) => c * v);                 // beach
  // Volcano ash cone with glowing lava streaks near the crater rim.
  if (dv < 560 && h > 300) {
    const streak = Math.sin(Math.atan2(z - PLACES.volcano.z, x - PLACES.volcano.x) * 14 + dv * 0.012);
    if (dv < 300 && streak > 0.72) return [255, 116, 36];
    if (dv < 190) return [74, 52, 52].map((c) => c * v);
    return mixRgb([96, 78, 76], [70, 60, 64], clamp((h - 300) / 420, 0, 1)).map((c) => c * v);
  }
  // Red Mesa strata bands and canyon walls.
  const dm = dist2d(x, z, PLACES.mesa.x, PLACES.mesa.z);
  if (dm < 1050 && h > 96) {
    const band = Math.floor(h / 34) % 3;
    const strata = [[176, 96, 62], [198, 118, 74], [152, 78, 54]][band];
    return strata.map((c) => c * v);
  }
  if (slope > 0.85) return [122, 104, 92].map((c) => c * v);            // bare rock
  if (dist2d(x, z, PLACES.city.x, PLACES.city.z) < 500) return [128, 122, 118].map((c) => c * v); // city ground
  if (dist2d(x, z, PLACES.lake.x, PLACES.lake.z) < 360 && h < PLACES.lake.y + 14) return [214, 192, 150].map((c) => c * v);
  const forest = dist2d(x, z, PLACES.forest.x, PLACES.forest.z) < 860;
  if (h > 330) return mixRgb([110, 116, 96], [150, 146, 132], clamp((h - 330) / 260, 0, 1)).map((c) => c * v);
  if (forest) return mixRgb([44, 92, 58], [66, 118, 66], 0.5 + 0.5 * Math.sin(x * 0.003 + z * 0.002)).map((c) => c * v);
  return mixRgb([92, 142, 74], [138, 168, 88], 0.5 + 0.5 * Math.sin(x * 0.0018 + z * 0.0013)).map((c) => c * v); // meadow
}

function buildTerrain() {
  const rand = mulberry32(60606);
  const n = Math.floor((GRID_HALF * 2) / GRID_STEP) + 1;
  const heights = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      heights[j * n + i] = heightAt(-GRID_HALF + i * GRID_STEP, -GRID_HALF + j * GRID_STEP);
    }
  }
  const quads = [];
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const x = -GRID_HALF + i * GRID_STEP, z = -GRID_HALF + j * GRID_STEP;
      const h00 = heights[j * n + i], h10 = heights[j * n + i + 1];
      const h01 = heights[(j + 1) * n + i], h11 = heights[(j + 1) * n + i + 1];
      const cx = x + GRID_STEP / 2, cz = z + GRID_STEP / 2;
      const ch = (h00 + h10 + h01 + h11) / 4;
      if (ch < -60 && Math.hypot(cx, cz) > 2900) continue;              // deep sea is the sea quad
      const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / GRID_STEP;
      const pts = [[x, h00, z], [x + GRID_STEP, h10, z], [x + GRID_STEP, h11, z + GRID_STEP], [x, h01, z + GRID_STEP]];
      const nrm = faceNormal(pts);
      quads.push({ pts, rgb: terrainColour(cx, cz, ch, slope, rand()), nrm, cx, cz, cy: ch });
    }
  }
  return quads;
}

function faceNormal(pts) {
  const [a, b, c] = pts;
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  return norm3([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]);
}

// Street and quay light positions, generated once.
const STREET_LIGHTS = (() => {
  const rand = mulberry32(8181);
  const out = [];
  for (let i = 0; i < 150; i++) {
    const x = PLACES.city.x - 380 + rand() * 760, z = PLACES.city.z - 440 + rand() * 880;
    out.push([x, heightAt(x, z) + 13, z]);
  }
  for (let i = 0; i < 26; i++) out.push([-1396, 18, -160 + i * 40]);
  for (let i = 0; i < 30; i++) {
    const x = PLACES.village.x + (rand() - 0.5) * 620, z = PLACES.village.z + (rand() - 0.5) * 520;
    out.push([x, heightAt(x, z) + 11, z]);
  }
  return out;
})();

const STARS = (() => {
  const rand = mulberry32(4242);
  const out = [];
  for (let i = 0; i < 340; i++) {
    const a = rand() * Math.PI * 2, e = Math.asin(rand() * 0.96);
    out.push({ dir: [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)], s: 0.6 + rand() * 1.7, tw: rand() * 9 });
  }
  return out;
})();

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.w = canvas.width;
    this.h = canvas.height;
    this.batch = [];
    if (!terrainQuads) terrainQuads = buildTerrain();
  }

  // Camera: eye + orthonormal basis. focal gives roughly a 62 degree vertical FOV.
  setCamera(eye, fwd, right, up) {
    this.eye = eye; this.fwd = fwd; this.right = right; this.up = up;
    this.focal = this.h * 0.92;
    this.cx = this.w / 2; this.cy = this.h / 2;
  }

  toCam(p) {
    const dx = p[0] - this.eye[0], dy = p[1] - this.eye[1], dz = p[2] - this.eye[2];
    return [
      dx * this.right[0] + dy * this.right[1] + dz * this.right[2],
      dx * this.up[0] + dy * this.up[1] + dz * this.up[2],
      dx * this.fwd[0] + dy * this.fwd[1] + dz * this.fwd[2],
    ];
  }

  project(p) {
    const c = this.toCam(p);
    if (c[2] < 1.5) return null;
    return { x: this.cx + (c[0] / c[2]) * this.focal, y: this.cy - (c[1] / c[2]) * this.focal, z: c[2], scale: this.focal / c[2] };
  }

  // Queue one world polygon: clip against the near plane, shade, fog, store.
  poly(pts, rgb, alpha = 1, flat = false, glow = 0) {
    let cam = pts.map((p) => this.toCam(p));
    cam = clipNear(cam, 2.2);
    if (cam.length < 3) return;
    let depth = 0;
    for (const c of cam) depth += c[2];
    depth /= cam.length;
    if (depth > 9000) return;
    let lit = rgb;
    if (!flat) {
      const nrm = faceNormal(pts);
      const facing = Math.abs(nrm[0] * this.palette.sunDir[0] + nrm[1] * this.palette.sunDir[1] + nrm[2] * this.palette.sunDir[2]);
      const level = this.palette.ambient + this.palette.diffuse * facing;
      const tint = this.palette.tint || [1, 1, 1];
      lit = [rgb[0] * level * tint[0], rgb[1] * level * tint[1], rgb[2] * level * tint[2]];
    }
    if (glow > 0) lit = mixRgb(lit, [255, 226, 170], glow);
    const fogT = clamp((depth - 900) / 5200, 0, 0.88);
    const final = fogT > 0.01 ? mixRgb(lit, this.palette.fog, fogT) : lit;
    this.batch.push({ cam, depth, fill: css(final, alpha) });
  }

  flushBatch() {
    const { ctx } = this;
    this.batch.sort((a, b) => b.depth - a.depth);
    for (const item of this.batch) {
      ctx.beginPath();
      for (let i = 0; i < item.cam.length; i++) {
        const c = item.cam[i];
        const sx = this.cx + (c[0] / c[2]) * this.focal;
        const sy = this.cy - (c[1] / c[2]) * this.focal;
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      ctx.fillStyle = item.fill;
      ctx.fill();
    }
    this.batch.length = 0;
  }

  glowDot(p, radiusWorld, rgb, alpha) {
    const s = this.project(p);
    if (!s || s.x < -80 || s.x > this.w + 80 || s.y < -80 || s.y > this.h + 80) return;
    const r = Math.max(1.1, radiusWorld * s.scale);
    const grad = this.ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 2.4);
    grad.addColorStop(0, css([255, 246, 226], alpha));
    grad.addColorStop(0.35, css(rgb, alpha * 0.75));
    grad.addColorStop(1, css(rgb, 0));
    this.ctx.fillStyle = grad;
    this.ctx.beginPath(); this.ctx.arc(s.x, s.y, r * 2.4, 0, Math.PI * 2); this.ctx.fill();
  }

  line3d(a, b, rgb, alpha, widthWorld = 0.5) {
    const pa = this.project(a), pb = this.project(b);
    if (!pa || !pb) return;
    this.ctx.strokeStyle = css(rgb, alpha);
    this.ctx.lineWidth = Math.max(1, widthWorld * ((pa.scale + pb.scale) / 2));
    this.ctx.beginPath(); this.ctx.moveTo(pa.x, pa.y); this.ctx.lineTo(pb.x, pb.y); this.ctx.stroke();
  }
}

// Sutherland–Hodgman clip of a camera-space polygon against z >= near.
function clipNear(poly, near) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i], prev = poly[(i + poly.length - 1) % poly.length];
    const curIn = cur[2] >= near, prevIn = prev[2] >= near;
    if (curIn !== prevIn) {
      const t = (near - prev[2]) / (cur[2] - prev[2]);
      out.push([lerp(prev[0], cur[0], t), lerp(prev[1], cur[1], t), near]);
    }
    if (curIn) out.push(cur);
  }
  return out;
}

// ---- Scene drawing ----------------------------------------------------------
// scene: { palette, time, plane, cargo, objective, particles, fireIntensity,
//          showPlane, waterBucket }

function drawSky(r, scene) {
  const { ctx, w, h } = r;
  const pal = scene.palette;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  for (const [stop, colour] of pal.sky) grad.addColorStop(stop, colour);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Stars fade in with dusk; each twinkles on its own clock.
  if (pal.stars > 0.03) {
    for (const star of STARS) {
      const p = [r.eye[0] + star.dir[0] * 8000, r.eye[1] + star.dir[1] * 8000, r.eye[2] + star.dir[2] * 8000];
      const s = r.project(p);
      if (!s || s.x < 0 || s.x > w || s.y < 0 || s.y > h * 0.75) continue;
      const tw = 0.55 + 0.45 * Math.sin(scene.time * 2.2 + star.tw);
      ctx.fillStyle = `rgba(235,242,255,${(pal.stars * tw * 0.9).toFixed(3)})`;
      ctx.fillRect(s.x, s.y, star.s, star.s);
    }
  }

  // Sun (or moon) disc with a wide warm halo, low over the sea at golden hour.
  const sunPos = [
    r.eye[0] + pal.sunDir[0] * 8200,
    r.eye[1] + pal.sunDir[1] * 8200,
    r.eye[2] + pal.sunDir[2] * 8200,
  ];
  const sp = r.project(sunPos);
  if (sp) {
    const halo = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, h * 0.62);
    halo.addColorStop(0, css(pal.sunRgb, 0.85));
    halo.addColorStop(0.18, css(pal.sunRgb, 0.38));
    halo.addColorStop(0.55, css(pal.sunRgb, 0.1));
    halo.addColorStop(1, css(pal.sunRgb, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, pal.dusk >= 1 ? 24 : 22, 0, Math.PI * 2);
    ctx.fillStyle = pal.dusk >= 1 ? '#e8eeff' : '#ffd9a0';
    ctx.fill();
    if (pal.dusk >= 1) { // moon shading bite
      ctx.beginPath(); ctx.arc(sp.x + 13, sp.y - 7, 22, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(18,30,66,0.85)'; ctx.fill();
    }
  }

  // Distant sister islands: soft silhouettes on the horizon.
  const silhouettes = [[-6200, -2600, 1500, 340], [5800, -3400, 1900, 420], [2600, 6400, 1700, 300], [-5400, 4200, 1400, 260]];
  for (const [x, z, rad, peak] of silhouettes) {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10, a = Math.PI * t;
      pts.push([x + Math.cos(a) * rad, Math.sin(a) * peak * (0.75 + 0.25 * Math.sin(t * 9)), z + Math.sin(a) * rad * 0.3]);
    }
    r.poly(pts, mixRgb(pal.fog, [52, 54, 88], 0.55), 0.9, true);
  }
}

function drawClouds(r, scene) {
  const { ctx } = r;
  const sorted = [...CLOUDS].sort((a, b) =>
    dist2d(b.x, b.z, r.eye[0], r.eye[2]) - dist2d(a.x, a.z, r.eye[0], r.eye[2]));
  for (const cloud of sorted) {
    const drift = (scene.time * 7) % 9000;
    let x = cloud.x + drift; if (x > 4600) x -= 9200;
    const s = r.project([x, cloud.y, cloud.z]);
    if (!s || s.z > 8200) continue;
    const wdt = cloud.s * s.scale;
    if (wdt < 14 || s.x < -wdt || s.x > r.w + wdt || s.y < -wdt * 0.5 || s.y > r.h) continue;
    const warm = scene.palette.dusk;
    const puffs = 7;
    for (let i = 0; i < puffs; i++) {
      const t = i / (puffs - 1) - 0.5;
      const px = s.x + t * wdt * 0.95;
      const py = s.y + Math.abs(t) * wdt * 0.16 - Math.sin((t + 0.5) * Math.PI) * wdt * 0.13;
      const pr = wdt * (0.24 - Math.abs(t) * 0.13) * (0.85 + cloud.tone * 0.3);
      const grad = ctx.createRadialGradient(px, py - pr * 0.35, pr * 0.1, px, py, pr);
      grad.addColorStop(0, `rgba(${255 - warm * 140 | 0},${238 - warm * 150 | 0},${224 - warm * 120 | 0},${0.88 - warm * 0.25})`);
      grad.addColorStop(0.62, `rgba(${238 - warm * 130 | 0},${196 - warm * 120 | 0},${196 - warm * 80 | 0},${0.55 - warm * 0.18})`);
      grad.addColorStop(1, 'rgba(210,170,190,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.ellipse(px, py, pr * 1.35, pr * 0.72, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawSea(r, scene) {
  const pal = scene.palette;
  const R = 9000;
  r.poly([[-R, 0, -R], [R, 0, -R], [R, 0, R], [-R, 0, R]], pal.sea, 1, true);
  // Sun glitter path: short bright dashes scattered toward the sun azimuth.
  const rand = mulberry32(2026);
  const sunAz = Math.atan2(pal.sunDir[0], -pal.sunDir[2]);
  for (let i = 0; i < 210; i++) {
    const dist = 260 + Math.pow(rand(), 1.6) * 4600;
    const spread = (rand() - 0.5) * (0.16 + dist * 0.00012);
    const a = sunAz + spread;
    const x = r.eye[0] + Math.sin(a) * dist, z = r.eye[2] - Math.cos(a) * dist;
    if (heightAt(x, z) > 1) continue;
    const twinkle = 0.5 + 0.5 * Math.sin(scene.time * 3.1 + i * 12.9898);
    if (twinkle < 0.42) continue;
    const len = 14 + rand() * 42, wid = 1.6 + rand() * 2.6;
    const dx = Math.cos(a), dz = Math.sin(a);
    r.poly([
      [x - dx * len / 2, 0.7, z - dz * len / 2], [x + dx * len / 2, 0.7, z + dz * len / 2],
      [x + dx * len / 2 + dz * wid, 0.7, z + dz * len / 2 - dx * wid],
      [x - dx * len / 2 + dz * wid, 0.7, z - dz * len / 2 - dx * wid],
    ], mixRgb(pal.sunRgb, [255, 255, 255], 0.35), 0.16 + twinkle * 0.4, true);
  }
  // Mirror Lake: still reflective disc in its bowl.
  const lake = PLACES.lake;
  const pts = [];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    pts.push([lake.x + Math.cos(a) * 315, lake.y + 1.5, lake.z + Math.sin(a) * 255]);
  }
  r.poly(pts, mixRgb(pal.sea, pal.sunRgb, 0.34), 0.96, true);
  // Crater lava pool, breathing with a slow pulse.
  const c = PLACES.crater;
  const pulse = 0.5 + 0.5 * Math.sin(scene.time * 1.7);
  const lava = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    lava.push([c.x + Math.cos(a) * 118, c.y + 4, c.z + Math.sin(a) * 118]);
  }
  r.poly(lava, mixRgb([255, 96, 26], [255, 176, 64], pulse), 0.98, true);
}

function drawTerrain(r) {
  for (const quad of terrainQuads) {
    const dx = quad.cx - r.eye[0], dz = quad.cz - r.eye[2];
    const distSq = dx * dx + dz * dz;
    if (distSq > 4300 * 4300) continue;
    const ahead = dx * r.fwd[0] + (quad.cy - r.eye[1]) * r.fwd[1] + dz * r.fwd[2];
    if (ahead < -320) continue;
    r.poly(quad.pts, quad.rgb);
  }
}

const WALL_PALETTE = [
  [232, 214, 188], [214, 170, 138], [196, 132, 104], [168, 178, 190],
  [226, 196, 164], [150, 160, 178], [238, 226, 206], [186, 120, 96],
];
const ROOF_PALETTE = [[154, 74, 54], [92, 104, 122], [38, 104, 112], [120, 84, 70], [70, 78, 96]];

function drawBuildings(r, scene) {
  const windowJobs = [];
  for (const b of BUILDINGS) {
    const dx = b.x - r.eye[0], dz = b.z - r.eye[2];
    const dist = Math.hypot(dx, dz);
    if (dist > 3400) continue;
    const ahead = dx * r.fwd[0] + dz * r.fwd[2];
    if (ahead < -260) continue;
    const baseY = heightAt(b.x, b.z) - 2;
    const topY = baseY + b.h;
    const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
    const wall = b.hangar ? [176, 186, 194] : WALL_PALETTE[Math.floor(b.tone * WALL_PALETTE.length) % WALL_PALETTE.length];
    const roof = ROOF_PALETTE[Math.floor(b.roof * ROOF_PALETTE.length) % ROOF_PALETTE.length];
    const faces = [
      { pts: [[x0, baseY, z0], [x1, baseY, z0], [x1, topY, z0], [x0, topY, z0]], n: [0, 0, -1] },
      { pts: [[x1, baseY, z0], [x1, baseY, z1], [x1, topY, z1], [x1, topY, z0]], n: [1, 0, 0] },
      { pts: [[x1, baseY, z1], [x0, baseY, z1], [x0, topY, z1], [x1, topY, z1]], n: [0, 0, 1] },
      { pts: [[x0, baseY, z1], [x0, baseY, z0], [x0, topY, z0], [x0, topY, z1]], n: [-1, 0, 0] },
    ];
    for (const f of faces) {
      r.poly(f.pts, wall);
      // Collect lit-window jobs for faces turned toward the camera.
      const toCam = [r.eye[0] - b.x, 0, r.eye[2] - b.z];
      if (f.n[0] * toCam[0] + f.n[2] * toCam[2] > 0 && dist < 1500 && !b.hangar) {
        windowJobs.push({ b, f, baseY, topY, dist });
      }
    }
    if (b.tower) {
      r.poly([[x0 - 3, topY, z0 - 3], [x1 + 3, topY, z0 - 3], [x1 + 3, topY + 11, z0 - 3], [x0 - 3, topY + 11, z0 - 3]], [120, 200, 235], 0.9, true);
      r.poly([[x0 - 5, topY + 11, z0 - 5], [x1 + 5, topY + 11, z0 - 5], [x1 + 5, topY + 11, z1 + 5], [x0 - 5, topY + 11, z1 + 5]], roof);
      r.glowDot([b.x, topY + 16, b.z], 1.6, [255, 80, 70], (scene.time % 1.6) < 0.25 ? 0.95 : 0.25);
    } else if (b.hangar || b.village) {
      // Pitched roof prism.
      const ridgeY = topY + b.d * 0.34;
      r.poly([[x0, topY, z0], [x1, topY, z0], [x1, ridgeY, b.z], [x0, ridgeY, b.z]], roof);
      r.poly([[x1, topY, z1], [x0, topY, z1], [x0, ridgeY, b.z], [x1, ridgeY, b.z]], roof);
      r.poly([[x0, topY, z0], [x0, ridgeY, b.z], [x0, topY, z1]], wall);
      r.poly([[x1, topY, z1], [x1, ridgeY, b.z], [x1, topY, z0]], wall);
    } else {
      r.poly([[x0, topY, z0], [x1, topY, z0], [x1, topY, z1], [x0, topY, z1]], roof);
      // Rooftop clutter: water tank or antenna on some towers.
      if (b.h > 70) {
        r.poly([[b.x - 5, topY, b.z - 5], [b.x + 5, topY, b.z - 5], [b.x + 5, topY + 7, b.z - 5], [b.x - 5, topY + 7, b.z - 5]], [120, 116, 112]);
        r.line3d([b.x + 8, topY, b.z + 6], [b.x + 8, topY + 22, b.z + 6], [60, 60, 70], 0.9, 0.35);
        r.glowDot([b.x + 8, topY + 22, b.z + 6], 1.1, [255, 80, 70], (scene.time % 2) < 0.3 ? 0.9 : 0.15);
      }
    }
  }
  return windowJobs;
}

// Lit windows are queued as small quads on the wall plane, so the painter
// batch occludes them behind terrain and other buildings like real light.
function drawWindows(r, scene, jobs) {
  const litShare = scene.palette.windowLit;
  for (const job of jobs) {
    const { b, f, baseY, topY, dist } = job;
    const cols = Math.max(2, Math.floor((f.n[0] !== 0 ? b.d : b.w) / 7));
    const rows = Math.max(2, Math.floor(b.h / 8.5));
    const stepC = dist > 950 ? 2 : 1, stepR = dist > 950 ? 2 : 1;
    const [bl, br, tr, tl] = f.pts;
    const rand = mulberry32(b.seed + (f.n[0] + 2) * 131 + (f.n[2] + 2) * 17);
    for (let row = 0; row < rows; row += stepR) {
      for (let col = 0; col < cols; col += stepC) {
        const lit = rand();
        const cool = rand() < 0.14;
        if (lit > litShare) continue;
        const u = (col + 0.5) / cols, v = (row + 0.55) / rows;
        const px = lerp(lerp(bl[0], br[0], u), lerp(tl[0], tr[0], u), v);
        const py = lerp(baseY, topY, v);
        const pz = lerp(lerp(bl[2], br[2], u), lerp(tl[2], tr[2], u), v);
        const ox = f.n[0] * 0.35, oz = f.n[2] * 0.35;
        const tx = f.n[2] * 1.5, tz = f.n[0] * 1.5;
        r.poly([
          [px - tx + ox, py - 1.9, pz - tz + oz], [px + tx + ox, py - 1.9, pz + tz + oz],
          [px + tx + ox, py + 1.9, pz + tz + oz], [px - tx + ox, py + 1.9, pz - tz + oz],
        ], cool ? [190, 224, 255] : [255, 206, 122], 0.95, true);
      }
    }
  }
}

function drawTrees(r) {
  for (const tree of TREES) {
    const dx = tree.x - r.eye[0], dz = tree.z - r.eye[2];
    const distSq = dx * dx + dz * dz;
    if (distSq > 2100 * 2100) continue;
    if (dx * r.fwd[0] + dz * r.fwd[2] < -120) continue;
    const rightX = r.right[0], rightZ = r.right[2];
    const half = tree.s * 0.34;
    const dark = mixRgb([30, 74, 46], [52, 104, 56], tree.tone);
    const light = mixRgb([58, 122, 62], [96, 152, 74], tree.tone);
    // Two stacked cones read as a pine from any angle.
    r.poly([
      [tree.x - rightX * half, tree.y + 2, tree.z - rightZ * half],
      [tree.x + rightX * half, tree.y + 2, tree.z + rightZ * half],
      [tree.x, tree.y + tree.s * 0.72, tree.z],
    ], dark);
    r.poly([
      [tree.x - rightX * half * 0.66, tree.y + tree.s * 0.42, tree.z - rightZ * half * 0.66],
      [tree.x + rightX * half * 0.66, tree.y + tree.s * 0.42, tree.z + rightZ * half * 0.66],
      [tree.x, tree.y + tree.s, tree.z],
    ], light);
  }
}

function drawRunway(r, scene) {
  const rw = PLACES.runway, y = rw.y + 0.55;
  const x0 = rw.x - rw.length / 2, x1 = rw.x + rw.length / 2;
  const z0 = rw.z - rw.width / 2, z1 = rw.z + rw.width / 2;
  // Apron and asphalt.
  r.poly([[x0 - 60, y - 0.3, z0 - 90], [x1 + 60, y - 0.3, z0 - 90], [x1 + 60, y - 0.3, z1 + 90], [x0 - 60, y - 0.3, z1 + 90]], [104, 108, 104], 1, true);
  r.poly([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [52, 56, 66], 1, true);
  // Edge lines and centreline dashes.
  for (const zEdge of [z0 + 2, z1 - 2]) {
    r.poly([[x0, y + 0.15, zEdge - 0.8], [x1, y + 0.15, zEdge - 0.8], [x1, y + 0.15, zEdge + 0.8], [x0, y + 0.15, zEdge + 0.8]], [240, 238, 228], 0.92, true);
  }
  for (let x = x0 + 70; x < x1 - 60; x += 64) {
    r.poly([[x, y + 0.15, rw.z - 1.1], [x + 34, y + 0.15, rw.z - 1.1], [x + 34, y + 0.15, rw.z + 1.1], [x, y + 0.15, rw.z + 1.1]], [248, 246, 238], 0.95, true);
  }
  // Threshold piano keys at the 09 end (west).
  for (let i = 0; i < 6; i++) {
    const z = z0 + 5 + i * 6.4;
    r.poly([[x0 + 8, y + 0.16, z], [x0 + 52, y + 0.16, z], [x0 + 52, y + 0.16, z + 3.6], [x0 + 8, y + 0.16, z + 3.6]], [248, 246, 238], 0.96, true);
  }
  // Touchdown zone bars.
  for (const bx of [x0 + 150, x0 + 230]) {
    for (const side of [-1, 1]) {
      r.poly([[bx, y + 0.16, rw.z + side * 9 - 2], [bx + 44, y + 0.16, rw.z + side * 9 - 2], [bx + 44, y + 0.16, rw.z + side * 9 + 2], [bx, y + 0.16, rw.z + side * 9 + 2]], [248, 246, 238], 0.9, true);
    }
  }
  r.flushBatch(); // asphalt and paint down before the lights glow over them
  // Edge, threshold and approach lights.
  const duskBoost = 0.45 + scene.palette.dusk * 0.55;
  for (let x = x0; x <= x1; x += 56) {
    r.glowDot([x, y + 1.6, z0 - 3], 1.5, [255, 226, 170], duskBoost);
    r.glowDot([x, y + 1.6, z1 + 3], 1.5, [255, 226, 170], duskBoost);
  }
  for (let i = 0; i < 7; i++) {
    r.glowDot([x0 - 2, y + 1.6, z0 + 3 + i * 6.6], 1.7, [80, 255, 150], duskBoost);
    r.glowDot([x1 + 2, y + 1.6, z0 + 3 + i * 6.6], 1.7, [255, 90, 80], duskBoost);
  }
  for (let i = 1; i <= 9; i++) {
    const flash = ((scene.time * 1.6 + i * 0.16) % 1.6) < 0.22;
    r.glowDot([x0 - i * 58, y + 2.2, rw.z], flash ? 2.6 : 1.5, [255, 240, 210], flash ? 1 : duskBoost * 0.7);
  }
  // PAPI: two red, two white when on the glidepath; judged from plane height.
  const plane = scene.plane;
  const distToThreshold = Math.max(60, x0 - plane.x);
  const glide = Math.atan2(plane.y - rw.y, distToThreshold) * 180 / Math.PI;
  const reds = glide < 2.4 ? 4 : glide < 2.9 ? 3 : glide < 3.6 ? 2 : glide < 4.2 ? 1 : 0;
  for (let i = 0; i < 4; i++) {
    const px = x0 + 190, pz = z0 - 16 - i * 9;
    r.poly([[px - 3, y, pz - 3], [px + 3, y, pz - 3], [px + 3, y + 3, pz - 3], [px - 3, y + 3, pz - 3]], [40, 42, 48], 1, true);
    r.glowDot([px, y + 2.4, pz], 2.1, i < reds ? [255, 70, 60] : [255, 250, 238], 0.98);
  }
  // Painted 09 numerals, projected flat on the asphalt.
  const numCentre = r.project([x0 + 96, y + 0.4, rw.z]);
  const numAhead = r.project([x0 + 150, y + 0.4, rw.z]);
  if (numCentre && numAhead) {
    const { ctx } = r;
    const angle = Math.atan2(numAhead.y - numCentre.y, numAhead.x - numCentre.x) + Math.PI / 2;
    const size = clamp(30 * numCentre.scale, 4, 130);
    ctx.save();
    ctx.translate(numCentre.x, numCentre.y);
    ctx.rotate(angle);
    ctx.font = `900 ${size}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(248,246,238,0.94)';
    ctx.fillText('09', 0, 0);
    ctx.restore();
  }
}

function drawHarbour(r, scene) {
  // Quay wall and container stacks.
  r.poly([[-1410, 2, -220], [-1386, 2, -220], [-1386, 26, -220], [-1410, 26, -220]], [96, 98, 104]);
  r.poly([[-1386, 26, -220], [-1386, 26, 880], [-1410, 26, 880], [-1410, 26, -220]], [110, 112, 116]);
  const containerRgb = [[214, 96, 62], [52, 128, 168], [76, 168, 110], [232, 176, 76], [168, 84, 140]];
  const rand = mulberry32(1357);
  for (let i = 0; i < 34; i++) {
    const x = -1368 + rand() * 60, z = -140 + rand() * 920, stack = Math.floor(rand() * 3);
    const rgb = containerRgb[Math.floor(rand() * containerRgb.length)];
    const y0 = 26 + stack * 7;
    r.poly([[x, y0, z], [x + 26, y0, z], [x + 26, y0 + 7, z], [x, y0 + 7, z]], rgb);
    r.poly([[x + 26, y0, z], [x + 26, y0, z + 8], [x + 26, y0 + 7, z + 8], [x + 26, y0 + 7, z]], rgb);
    r.poly([[x, y0 + 7, z], [x + 26, y0 + 7, z], [x + 26, y0 + 7, z + 8], [x, y0 + 7, z + 8]], rgb);
  }
  // Gantry cranes with hanging spreaders.
  for (const crane of CRANES) {
    const baseY = 26, topY = 118;
    for (const dz of [-26, 26]) {
      r.line3d([crane.x, baseY, crane.z + dz], [crane.x, topY, crane.z + dz], [44, 58, 74], 0.95, 2.4);
      r.line3d([crane.x + 64, baseY, crane.z + dz], [crane.x + 64, topY, crane.z + dz], [44, 58, 74], 0.95, 2.4);
    }
    r.line3d([crane.x - 92, topY + 8, crane.z], [crane.x + 92, topY + 8, crane.z], [52, 68, 86], 0.98, 3.2);
    r.line3d([crane.x, topY, crane.z - 26], [crane.x + 64, topY, crane.z + 26], [44, 58, 74], 0.9, 1.6);
    const hookX = crane.x - 46 + Math.sin(scene.time * 0.24 + crane.z) * 16;
    r.line3d([hookX, topY + 6, crane.z], [hookX, 58, crane.z], [30, 34, 42], 0.9, 0.5);
    r.poly([[hookX - 13, 58, crane.z - 4], [hookX + 13, 58, crane.z - 4], [hookX + 13, 50, crane.z - 4], [hookX - 13, 50, crane.z - 4]], [214, 96, 62]);
    r.glowDot([crane.x, topY + 14, crane.z], 1.7, [255, 90, 80], (scene.time % 1.8) < 0.3 ? 0.95 : 0.2);
  }
  // Boats: hull, cabin, mast, cargo and a foam wake.
  for (const boat of BOATS) {
    const dx = boat.x - r.eye[0], dz = boat.z - r.eye[2];
    if (dx * dx + dz * dz > 3400 * 3400) continue;
    const fx = Math.sin(boat.heading), fz = -Math.cos(boat.heading);
    const rx = Math.cos(boat.heading), rz = Math.sin(boat.heading);
    const L = boat.len / 2, W = boat.len * 0.16;
    const pt = (along, side, y) => [boat.x + fx * along + rx * side, y, boat.z + fz * along + rz * side];
    const hull = boat.rescue ? [232, 106, 44] : mixRgb([52, 74, 96], [150, 84, 60], boat.tone);
    r.poly([pt(-L, -W, 1), pt(L * 0.7, -W, 1), pt(L, 0, 3), pt(L * 0.7, W, 1), pt(-L, W, 1)], hull);
    r.poly([pt(-L, -W, 1), pt(-L, W, 1), pt(-L, W, 7), pt(-L, -W, 7)], hull);
    r.poly([pt(L * 0.7, -W, 1), pt(L, 0, 3), pt(L * 0.82, 0, 7.5), pt(L * 0.7, -W, 7)], hull);
    r.poly([pt(L * 0.7, W, 1), pt(L * 0.7, W, 7), pt(L * 0.82, 0, 7.5), pt(L, 0, 3)], hull);
    r.poly([pt(-L, -W, 7), pt(L * 0.7, -W, 7), pt(L * 0.82, 0, 7.5), pt(L * 0.7, W, 7), pt(-L, W, 7)], [226, 220, 206]);
    if (boat.cargo) {
      for (let i = 0; i < 3; i++) {
        const along = -L * 0.55 + i * L * 0.42;
        const rgb = containerRgb[i % containerRgb.length];
        r.poly([pt(along, -W * 0.8, 7), pt(along + L * 0.36, -W * 0.8, 7), pt(along + L * 0.36, -W * 0.8, 13), pt(along, -W * 0.8, 13)], rgb);
        r.poly([pt(along, -W * 0.8, 13), pt(along + L * 0.36, -W * 0.8, 13), pt(along + L * 0.36, W * 0.8, 13), pt(along, W * 0.8, 13)], rgb);
      }
    }
    r.poly([pt(L * 0.28, -W * 0.55, 7), pt(L * 0.62, -W * 0.55, 7), pt(L * 0.62, -W * 0.55, 15), pt(L * 0.28, -W * 0.55, 15)], [240, 236, 224]);
    r.poly([pt(L * 0.28, -W * 0.55, 15), pt(L * 0.62, -W * 0.55, 15), pt(L * 0.62, W * 0.55, 15), pt(L * 0.28, W * 0.55, 15)], [70, 84, 102]);
    r.line3d(pt(L * 0.45, 0, 15), pt(L * 0.45, 0, 30), [40, 44, 54], 0.9, 0.5);
    r.glowDot(pt(L * 0.45, 0, 30), 1.2, [255, 240, 210], 0.4 + scene.palette.dusk * 0.6);
    if (boat.rescue) {
      // Rescue target cross painted on the aft deck.
      r.poly([pt(-L * 0.82, -2.2, 7.4), pt(-L * 0.3, -2.2, 7.4), pt(-L * 0.3, 2.2, 7.4), pt(-L * 0.82, 2.2, 7.4)], [255, 250, 238], 1, true);
      r.poly([pt(-L * 0.63, -W * 0.7, 7.4), pt(-L * 0.49, -W * 0.7, 7.4), pt(-L * 0.49, W * 0.7, 7.4), pt(-L * 0.63, W * 0.7, 7.4)], [255, 250, 238], 1, true);
    }
    r.poly([pt(-L, -W * 0.8, 0.6), pt(-L - boat.len * 0.9, -W * 2.4, 0.6), pt(-L - boat.len * 0.9, W * 2.4, 0.6), pt(-L, W * 0.8, 0.6)], [220, 240, 248], 0.22, true);
  }
}

function drawLighthouse(r, scene) {
  const lh = PLACES.lighthouse;
  const baseY = heightAt(lh.x, lh.z) - 2;
  const seg = 12, bands = 5, height = 74;
  for (let b = 0; b < bands; b++) {
    const y0 = baseY + (b / bands) * height, y1 = baseY + ((b + 1) / bands) * height;
    const r0 = 13 - b * 1.5, r1 = 13 - (b + 1) * 1.5;
    const rgb = b % 2 ? [238, 232, 218] : [206, 74, 52];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      r.poly([
        [lh.x + Math.cos(a0) * r0, y0, lh.z + Math.sin(a0) * r0],
        [lh.x + Math.cos(a1) * r0, y0, lh.z + Math.sin(a1) * r0],
        [lh.x + Math.cos(a1) * r1, y1, lh.z + Math.sin(a1) * r1],
        [lh.x + Math.cos(a0) * r1, y1, lh.z + Math.sin(a0) * r1],
      ], rgb);
    }
  }
  const lampY = baseY + height + 8;
  r.poly([[lh.x - 8, baseY + height, lh.z - 8], [lh.x + 8, baseY + height, lh.z - 8], [lh.x + 8, lampY + 6, lh.z - 8], [lh.x - 8, lampY + 6, lh.z - 8]], [255, 226, 150], 0.95, true);
  r.poly([[lh.x - 11, lampY + 6, lh.z - 11], [lh.x + 11, lampY + 6, lh.z - 11], [lh.x, lampY + 20, lh.z]], [52, 58, 72]);
  r.poly([[lh.x + 11, lampY + 6, lh.z + 11], [lh.x - 11, lampY + 6, lh.z + 11], [lh.x, lampY + 20, lh.z]], [52, 58, 72]);
  // Rotating beam: a translucent cone sweeping the harbour approach.
  const beamA = scene.time * 0.55;
  const bx = Math.sin(beamA), bz = -Math.cos(beamA);
  const reach = 1500;
  const tip = [lh.x + bx * reach, lampY - 130, lh.z + bz * reach];
  const spread = 190;
  const px = -bz, pz = bx;
  r.poly([[lh.x, lampY, lh.z], [tip[0] + px * spread, tip[1], tip[2] + pz * spread], [tip[0] - px * spread, tip[1], tip[2] - pz * spread]],
    [255, 238, 190], 0.10 + scene.palette.dusk * 0.13, true);
  r.glowDot([lh.x, lampY, lh.z], 5, [255, 232, 170], 0.95);
}

function drawWindmill(r, scene) {
  const wm = PLACES.windmill;
  const baseY = heightAt(wm.x, wm.z);
  r.poly([[wm.x - 16, baseY, wm.z - 16], [wm.x + 16, baseY, wm.z - 16], [wm.x + 9, baseY + 62, wm.z - 9], [wm.x - 9, baseY + 62, wm.z - 9]], [226, 212, 188]);
  r.poly([[wm.x - 12, baseY + 62, wm.z - 12], [wm.x + 12, baseY + 62, wm.z - 12], [wm.x, baseY + 86, wm.z]], [154, 74, 54]);
  const hub = [wm.x, baseY + 66, wm.z - 18];
  for (let i = 0; i < 4; i++) {
    const a = scene.time * 0.7 + (i / 4) * Math.PI * 2;
    const tip = [hub[0] + Math.cos(a) * 34, hub[1] + Math.sin(a) * 34, hub[2]];
    const side = [hub[0] + Math.cos(a + 0.32) * 30, hub[1] + Math.sin(a + 0.32) * 30, hub[2]];
    r.poly([hub, tip, side], [244, 236, 218], 0.96);
  }
}

// The current objective: golden ring, canyon gate, or a light pillar over a
// drop / scoop / landing target, with chevrons showing the way through.
function drawObjective(r, scene) {
  const obj = scene.objective;
  if (!obj) return;
  const pulse = 0.5 + 0.5 * Math.sin(scene.time * 3.4);
  if (obj.kind === 'ring' || obj.kind === 'gate') {
    // Ring faces the approaching plane so it always reads as a target.
    const plane = scene.plane;
    const toPlane = norm3([plane.x - obj.x, 0, plane.z - obj.z]);
    const right = [toPlane[2], 0, -toPlane[0]];
    const radius = obj.radius * 0.95;
    const seg = 30;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const ringPt = (a, rad) => [
        obj.x + right[0] * Math.cos(a) * rad,
        obj.y + Math.sin(a) * rad,
        obj.z + right[2] * Math.cos(a) * rad,
      ];
      const rgb = i % 2 ? [255, 176, 64] : [255, 214, 110];
      r.poly([ringPt(a0, radius), ringPt(a1, radius), ringPt(a1, radius * 0.86), ringPt(a0, radius * 0.86)], rgb, 0.98, true);
    }
    const disc = [];
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      disc.push([obj.x + right[0] * Math.cos(a) * radius * 0.86, obj.y + Math.sin(a) * radius * 0.86, obj.z + right[2] * Math.cos(a) * radius * 0.86]);
    }
    r.poly(disc, [255, 196, 92], 0.10 + pulse * 0.07, true);
    // Orbiting sparkle beads on the rim.
    for (let i = 0; i < 6; i++) {
      const a = scene.time * 1.8 + (i / 6) * Math.PI * 2;
      r.glowDot([obj.x + right[0] * Math.cos(a) * radius, obj.y + Math.sin(a) * radius, obj.z + right[2] * Math.cos(a) * radius],
        2.4, [255, 220, 140], 0.9);
    }
  } else {
    // Light pillar + ground reticle for scoop / douse / crate / land targets.
    const groundY = obj.kind === 'land' ? PLACES.runway.y + 2 : Math.max(heightAt(obj.x, obj.z), 2);
    const rgb = obj.kind === 'scoop' ? [110, 210, 255] : obj.kind === 'douse' ? [255, 140, 70] : [140, 255, 190];
    const seg = 18, rad = Math.min(obj.radius * 0.5, 96);
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      r.poly([
        [obj.x + Math.cos(a0) * rad, groundY, obj.z + Math.sin(a0) * rad],
        [obj.x + Math.cos(a1) * rad, groundY, obj.z + Math.sin(a1) * rad],
        [obj.x + Math.cos(a1) * rad, groundY + 340, obj.z + Math.sin(a1) * rad],
        [obj.x + Math.cos(a0) * rad, groundY + 340, obj.z + Math.sin(a0) * rad],
      ], rgb, 0.02 + pulse * 0.016, true);
    }
    const reticle = [];
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      reticle.push([obj.x + Math.cos(a) * rad, groundY + 3, obj.z + Math.sin(a) * rad]);
    }
    r.poly(reticle, rgb, 0.28 + pulse * 0.2, true);
    const bobY = obj.y + 60 + Math.sin(scene.time * 2.6) * 12;
    r.poly([[obj.x - 26, bobY + 30, obj.z], [obj.x + 26, bobY + 30, obj.z], [obj.x, bobY - 22, obj.z]], rgb, 0.95, true);
  }
}

function drawParticles(r, scene) {
  const items = scene.particles.items
    .map((p) => ({ p, s: r.project([p.x, p.y, p.z]) }))
    .filter((e) => e.s && e.s.z < 5200)
    .sort((a, b) => b.s.z - a.s.z);
  const { ctx } = r;
  for (const { p, s } of items) {
    const style = particleStyle(p, scene.palette.dusk > 0.6);
    const cap = p.kind === 'water' ? 13 : p.kind === 'spray' ? 16 : p.kind === 'flame' ? 34
      : p.kind === 'smoke' || p.kind === 'firesmoke' ? 74 : p.kind === 'vortex' || p.kind === 'contrail' ? 20 : 26;
    const radius = Math.min(cap, Math.max(0.8, p.size * 0.5 * s.scale));
    if (p.kind === 'flame' || p.kind === 'ember' || p.kind === 'spark') {
      const grad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, radius * 1.9);
      grad.addColorStop(0, css([255, 246, 220], style.alpha));
      grad.addColorStop(0.4, css(style.rgb, style.alpha));
      grad.addColorStop(1, css(style.rgb, 0));
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(s.x, s.y, radius * 1.9, 0, Math.PI * 2); ctx.fill();
    } else if (p.kind === 'confetti') {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(p.age * 7 + p.tone * 20);
      ctx.fillStyle = css(style.rgb, style.alpha);
      ctx.fillRect(-radius, -radius * 0.45, radius * 2, radius * 0.9);
      ctx.restore();
    } else {
      const grad = ctx.createRadialGradient(s.x, s.y, radius * 0.15, s.x, s.y, radius);
      grad.addColorStop(0, css(style.rgb, style.alpha));
      grad.addColorStop(1, css(style.rgb, 0));
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(s.x, s.y, radius, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawStreetLights(r, scene) {
  const boost = 0.3 + scene.palette.dusk * 0.7;
  for (const [x, y, z] of STREET_LIGHTS) {
    const dx = x - r.eye[0], dz = z - r.eye[2];
    if (dx * dx + dz * dz > 2400 * 2400) continue;
    const rx = r.right[0] * 1.5, rz = r.right[2] * 1.5;
    r.poly([[x - rx, y - 1.5, z - rz], [x + rx, y - 1.5, z + rz],
      [x + rx, y + 1.5, z + rz], [x - rx, y + 1.5, z - rz]], [255, 206, 130], boost, true);
  }
}

// Full scene: sky and clouds behind, one painter batch for the solid world,
// then glow, windows, particles and the aircraft on top.
export function drawScene(r, scene) {
  r.palette = scene.palette;
  drawSky(r, scene);
  r.flushBatch();                       // horizon silhouettes
  drawSea(r, scene);
  drawTerrain(r);
  const windowJobs = drawBuildings(r, scene);
  drawTrees(r);
  drawHarbour(r, scene);
  drawLighthouse(r, scene);
  drawWindmill(r, scene);
  if (scene.showPlane) {
    const groundY = Math.max(heightAt(scene.plane.x, scene.plane.z), 0);
    const shadow = aircraftShadow(scene.plane, groundY);
    if (shadow) r.poly(shadow.pts, [10, 14, 22], shadow.alpha, true);
    const { faces, lights } = aircraftFaces(scene.plane, scene.cargo, scene.time);
    for (const f of faces) r.poly(f.pts, f.rgb, f.alpha, f.flat);
    scene._navLights = lights;
  }
  drawWindows(r, scene, windowJobs);
  drawObjective(r, scene); // hologram guidance: never buried by painter order
  drawStreetLights(r, scene);
  r.flushBatch();
  drawClouds(r, scene);
  drawRunway(r, scene);                 // lights and numerals glow over asphalt
  if (scene.fireIntensity > 0.02) {
    const f = PLACES.fireSite;
    r.glowDot([f.x, 286, f.z], 30 * scene.fireIntensity, [255, 130, 50], 0.42);
    r.glowDot([f.x - 60, 268, f.z + 40], 19 * scene.fireIntensity, [255, 160, 70], 0.4);
    r.glowDot([f.x + 66, 272, f.z - 34], 20 * scene.fireIntensity, [255, 110, 40], 0.4);
  }
  drawParticles(r, scene);
  if (scene._navLights) {
    for (const light of scene._navLights) r.glowDot(light.pos, light.r, light.rgb, 0.95);
    scene._navLights = null;
  }
  // Gentle vignette to seat the frame.
  const { ctx, w, h } = r;
  const vig = ctx.createRadialGradient(w / 2, h / 2, h * 0.52, w / 2, h / 2, h * 1.02);
  vig.addColorStop(0, 'rgba(8,10,24,0)');
  vig.addColorStop(1, 'rgba(8,10,24,0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}
