// effects.js — pooled particles: volcano smoke, forest fire, water drops,
// wingtip vortex, contrails, sea spray, sparks and celebration confetti.
// Particles are plain data; render.js projects and draws them as soft discs.

import { PLACES, mulberry32 } from './world.js';

const MAX_PARTICLES = 2400;

export class ParticleField {
  constructor() {
    this.items = [];
    this.rand = mulberry32(31337);
    this.smokeClock = 0;
    this.fireClock = 0;
  }

  spawn(kind, x, y, z, vx, vy, vz, life, size, tone = 0) {
    if (this.items.length >= MAX_PARTICLES) this.items.shift();
    this.items.push({ kind, x, y, z, vx, vy, vz, life, age: 0, size, tone });
  }

  // Pre-fill the volcano plume and the forest fire so a staged scene is alive
  // on the very first frame, not after ten seconds of simulation.
  primeAmbient(fireActive) {
    const c = PLACES.crater;
    for (let i = 0; i < 130; i++) {
      const t = this.rand();
      this.spawn('smoke',
        c.x + t * 330 + (this.rand() - 0.5) * 90,
        c.y + 26 + t * 330,
        c.z + t * 120 + (this.rand() - 0.5) * 90,
        16 + this.rand() * 8, 26 + this.rand() * 14, 6,
        9 + this.rand() * 6, 34 + t * 120, this.rand());
      this.items[this.items.length - 1].age = t * 8;
    }
    if (fireActive) this.primeFire();
  }

  primeFire() {
    const f = PLACES.fireSite;
    for (let i = 0; i < 240; i++) {
      const a = this.rand() * Math.PI * 2, r = this.rand() * 120;
      const x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r;
      const kind = this.rand() < 0.55 ? 'flame' : 'firesmoke';
      this.spawn(kind, x, 242 + this.rand() * 56, z,
        4 + this.rand() * 5, kind === 'flame' ? 22 + this.rand() * 26 : 34 + this.rand() * 22, 2,
        2.4 + this.rand() * 3.4, kind === 'flame' ? 22 + this.rand() * 34 : 52 + this.rand() * 84, this.rand());
      this.items[this.items.length - 1].age = this.rand() * 2;
    }
  }

  emitVolcano(dt) {
    this.smokeClock -= dt;
    if (this.smokeClock > 0) return;
    this.smokeClock = 0.14;
    const c = PLACES.crater, r = this.rand;
    this.spawn('smoke', c.x + (r() - 0.5) * 70, c.y + 30, c.z + (r() - 0.5) * 70,
      15 + r() * 9, 27 + r() * 15, 5 + r() * 4, 11 + r() * 6, 36 + r() * 30, r());
    if (r() < 0.4) {
      this.spawn('ember', c.x + (r() - 0.5) * 90, c.y + 16, c.z + (r() - 0.5) * 90,
        (r() - 0.5) * 22, 30 + r() * 34, (r() - 0.5) * 22, 1.6 + r(), 4 + r() * 4, r());
    }
  }

  emitFire(dt, intensity) {
    if (intensity <= 0) return;
    this.fireClock -= dt;
    if (this.fireClock > 0) return;
    this.fireClock = 0.05 / Math.max(intensity, 0.15);
    const f = PLACES.fireSite, r = this.rand;
    const a = r() * Math.PI * 2, rr = r() * 125 * intensity;
    const x = f.x + Math.cos(a) * rr, z = f.z + Math.sin(a) * rr;
    if (r() < 0.6) {
      this.spawn('flame', x, 240 + r() * 44, z, 3 + r() * 6, 24 + r() * 30, 1, 1.5 + r() * 1.8, 15 + r() * 30, r());
    } else {
      this.spawn('firesmoke', x, 286 + r() * 58, z, 9 + r() * 8, 36 + r() * 24, 3, 4.5 + r() * 3.5, 44 + r() * 64, r());
    }
  }

  emitWaterDrop(plane, dt) {
    const r = this.rand;
    for (let i = 0; i < 26; i++) {
      this.spawn('water',
        plane.x - plane.fx * 4 + (r() - 0.5) * 7, plane.y - 3, plane.z - plane.fz * 4 + (r() - 0.5) * 7,
        plane.vx * 0.55 + (r() - 0.5) * 6, -6 - r() * 8, plane.vz * 0.55 + (r() - 0.5) * 6,
        3.2, 3 + r() * 4.5, r());
    }
    void dt;
  }

  emitSpray(x, y, z, spread = 1) {
    const r = this.rand;
    for (let i = 0; i < 40; i++) {
      this.spawn('spray', x + (r() - 0.5) * 16 * spread, y + r() * 4, z + (r() - 0.5) * 16 * spread,
        (r() - 0.5) * 26 * spread, 12 + r() * 26, (r() - 0.5) * 26 * spread, 1.1 + r(), 5 + r() * 9, r());
    }
  }

  emitSparks(x, y, z) {
    const r = this.rand;
    for (let i = 0; i < 46; i++) {
      this.spawn('spark', x, y, z, (r() - 0.5) * 60, r() * 42, (r() - 0.5) * 60, 0.7 + r() * 0.8, 3 + r() * 4, r());
    }
  }

  emitConfetti(x, y, z) {
    const r = this.rand;
    for (let i = 0; i < 90; i++) {
      this.spawn('confetti', x + (r() - 0.5) * 30, y + r() * 16, z + (r() - 0.5) * 30,
        (r() - 0.5) * 30, 6 + r() * 22, (r() - 0.5) * 30, 2.4 + r() * 1.6, 4 + r() * 5, r());
    }
  }

  emitTrail(plane, dt, strength) {
    if (strength <= 0.05) return;
    const r = this.rand;
    // Wingtip vortex ribbons when pulling hard, faint contrail when high.
    for (const side of [-1, 1]) {
      if (r() > strength) continue;
      const wx = plane.x + plane.rx * side * 8.6 - plane.fx * 1.5;
      const wz = plane.z + plane.rz * side * 8.6 - plane.fz * 1.5;
      this.spawn('vortex', wx, plane.y + plane.ry * side * 8.6, wz,
        -plane.vx * 0.06, -1.5, -plane.vz * 0.06, 1.5 + r(), 3.2, r());
    }
    if (plane.y > 520 && r() < 0.8) {
      this.spawn('contrail', plane.x - plane.fx * 7, plane.y, plane.z - plane.fz * 7,
        -plane.vx * 0.04, 0.4, -plane.vz * 0.04, 3.4, 6, r());
    }
    void dt;
  }

  step(dt) {
    const items = this.items;
    for (let i = items.length - 1; i >= 0; i--) {
      const p = items[i];
      p.age += dt;
      if (p.age >= p.life) { items.splice(i, 1); continue; }
      if (p.kind === 'water' || p.kind === 'spray' || p.kind === 'spark' || p.kind === 'ember') {
        p.vy -= 26 * dt;
      } else if (p.kind === 'confetti') {
        p.vy -= 13 * dt;
        p.vx += Math.sin(p.age * 9 + p.tone * 20) * 14 * dt;
      } else if (p.kind === 'smoke' || p.kind === 'firesmoke') {
        p.size += 13 * dt;
        p.vx += 2.4 * dt;
      } else if (p.kind === 'flame') {
        p.size *= 1 - 0.55 * dt;
      } else if (p.kind === 'vortex' || p.kind === 'contrail') {
        p.size += 7 * dt;
      }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
  }
}

// Colour and opacity of one particle at its current age, for the renderer.
export function particleStyle(p, dusk) {
  const t = p.age / p.life;
  switch (p.kind) {
    case 'smoke': return { rgb: [86 + p.tone * 40, 78 + p.tone * 34, 92 + p.tone * 36], alpha: 0.34 * (1 - t) * Math.min(1, t * 6) };
    case 'firesmoke': return { rgb: [66 + p.tone * 34, 58 + p.tone * 26, 64 + p.tone * 28], alpha: 0.55 * (1 - t) };
    case 'flame': return { rgb: p.tone < 0.4 ? [255, 214, 92] : p.tone < 0.75 ? [255, 138, 44] : [232, 72, 28], alpha: 0.85 * (1 - t * 0.7) };
    case 'ember': return { rgb: [255, 170, 70], alpha: 0.95 * (1 - t) };
    case 'water': return { rgb: [168, 220, 255], alpha: 0.75 * (1 - t * 0.5) };
    case 'spray': return { rgb: [226, 244, 255], alpha: 0.8 * (1 - t) };
    case 'spark': return { rgb: [255, 196, 92], alpha: 0.95 * (1 - t) };
    case 'vortex': return { rgb: [245, 248, 255], alpha: 0.34 * (1 - t) };
    case 'contrail': return { rgb: [250, 246, 240], alpha: 0.3 * (1 - t) };
    case 'confetti': {
      const palette = [[255, 138, 60], [255, 214, 92], [92, 200, 250], [150, 230, 160], [255, 120, 160]];
      return { rgb: palette[Math.floor(p.tone * palette.length) % palette.length], alpha: 0.95 * (1 - t * t) };
    }
    default: return { rgb: [255, 255, 255], alpha: (1 - t) * (dusk ? 0.6 : 0.8) };
  }
}
