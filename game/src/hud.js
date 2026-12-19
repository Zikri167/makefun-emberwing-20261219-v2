// hud.js — the pilot's overlay in every camera: altitude, speed and heading
// tapes with big digital readouts, mission card, score and combo, fuel and
// hull bars, a living minimap of the island, and title / help / end screens.

import { PLACES, clamp, heightAt } from './world.js';
import { altitudeFeet, headingDegrees, speedKnots } from './physics.js';
import { CONTROL_LINES } from './input.js';

function panel(ctx, x, y, w, h, alpha = 0.52) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fillStyle = `rgba(10,16,30,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,150,0.38)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function text(ctx, str, x, y, size, colour = '#f6ecd8', align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 5;
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
  ctx.shadowBlur = 0;
}

// Vertical tape (speed left, altitude right) with a bold digital window.
function verticalTape(ctx, x, cy, value, step, label, unit, colour) {
  const hgt = 300, wid = 86;
  panel(ctx, x - wid / 2, cy - hgt / 2, wid, hgt, 0.46);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x - wid / 2, cy - hgt / 2, wid, hgt, 12); ctx.clip();
  const pxPerUnit = hgt / (step * 6);
  const first = Math.floor((value - step * 3) / step) * step;
  ctx.font = '700 15px "Consolas", monospace';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let v = first; v <= value + step * 3.2; v += step) {
    if (v < 0) continue;
    const y = cy + (value - v) * pxPerUnit;
    ctx.strokeStyle = 'rgba(246,236,216,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - 34, y); ctx.lineTo(x - 18, y); ctx.stroke();
    ctx.fillStyle = 'rgba(246,236,216,0.92)';
    ctx.fillText(String(Math.round(v)), x + 12, y);
  }
  ctx.restore();
  // Digital window in the middle.
  panel(ctx, x - wid / 2 - 6, cy - 27, wid + 12, 54, 0.94);
  text(ctx, String(Math.round(value)), x, cy - 7, 30, colour, 'center', 900);
  text(ctx, label + ' ' + unit, x, cy + 17, 11, '#ffd9a0', 'center', 800);
}

function headingTape(ctx, w, heading) {
  const wid = 460, x = w / 2 - wid / 2, y = 18;
  panel(ctx, x, y, wid, 58, 0.5);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, wid, 58, 12); ctx.clip();
  const pxPerDeg = wid / 110;
  const cardinals = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let d = Math.floor((heading - 58) / 5) * 5; d <= heading + 58; d += 5) {
    const wrapped = ((d % 360) + 360) % 360;
    const sx = w / 2 + (d - heading) * pxPerDeg;
    const major = wrapped % 45 === 0;
    ctx.strokeStyle = major ? '#ffd9a0' : 'rgba(246,236,216,0.6)';
    ctx.lineWidth = major ? 2.6 : 1.4;
    ctx.beginPath(); ctx.moveTo(sx, y + 8); ctx.lineTo(sx, y + (major ? 24 : 17)); ctx.stroke();
    if (major) {
      ctx.font = '900 19px "Trebuchet MS", sans-serif';
      ctx.fillStyle = wrapped === 0 ? '#ffb35c' : '#f6ecd8';
      ctx.fillText(cardinals[wrapped], sx, y + 40);
    } else if (wrapped % 15 === 0) {
      ctx.font = '700 12px "Consolas", monospace';
      ctx.fillStyle = 'rgba(246,236,216,0.85)';
      ctx.fillText(String(Math.round(wrapped / 10)).padStart(2, '0'), sx, y + 39);
    }
  }
  ctx.restore();
  // Centre caret + digital heading.
  ctx.fillStyle = '#ffb35c';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 9, y + 2); ctx.lineTo(w / 2 + 9, y + 2); ctx.lineTo(w / 2, y + 15); ctx.closePath(); ctx.fill();
  panel(ctx, w / 2 - 52, y + 62, 104, 34, 0.72);
  text(ctx, 'HDG ' + String(Math.round(heading)).padStart(3, '0') + '°', w / 2, y + 79, 19, '#9fe8ff', 'center', 900);
}

function bar(ctx, x, y, w, label, value, colour) {
  text(ctx, label, x, y, 12, '#ffd9a0', 'left', 800);
  ctx.beginPath(); ctx.roundRect(x + 52, y - 7, w, 14, 7);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x + 52, y - 7, Math.max(6, w * clamp(value / 100, 0, 1)), 14, 7);
  ctx.fillStyle = value < 22 ? '#ff6a58' : colour; ctx.fill();
  text(ctx, String(Math.round(value)), x + 60 + w, y, 13, '#f6ecd8', 'left', 800);
}

// Minimap: island silhouette sampled from the real heightfield, places,
// objective marker and the plane as a heading wedge.
let mapCache = null;
function minimapBase(size) {
  if (mapCache && mapCache.size === size) return mapCache.canvas;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  const cell = 4;
  for (let py = 0; py < size; py += cell) {
    for (let px = 0; px < size; px += cell) {
      const wx = (px / size - 0.5) * 5600, wz = (py / size - 0.5) * 5600;
      const h = heightAt(wx, wz);
      g.fillStyle = h < 0 ? '#1d4a6e' : h < 14 ? '#d8c08e' : h > 420 ? '#6e5a58' : h > 240 ? '#8a7a5c' : '#4d7a52';
      g.fillRect(px, py, cell, cell);
    }
  }
  mapCache = { size, canvas: c };
  return c;
}

function drawMinimap(ctx, x, y, size, plane, objective, time) {
  panel(ctx, x - 6, y - 6, size + 12, size + 34, 0.55);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, size, size, 9); ctx.clip();
  ctx.drawImage(minimapBase(size), x, y);
  const toMap = (wx, wz) => [x + (wx / 5600 + 0.5) * size, y + (wz / 5600 + 0.5) * size];
  // Runway strip and named places.
  const rw = PLACES.runway;
  const [rwx, rwy] = toMap(rw.x, rw.z);
  ctx.fillStyle = '#e8e2d2';
  ctx.fillRect(rwx - 17, rwy - 2, 34, 4);
  ctx.font = '800 10px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  for (const [place, label] of [[PLACES.volcano, 'MT CINDER'], [PLACES.city, 'PORT EMBER'], [PLACES.lake, 'LAKE'], [PLACES.mesa, 'MESA']]) {
    const [px, py] = toMap(place.x, place.z);
    ctx.fillStyle = 'rgba(255,240,214,0.92)';
    ctx.fillText(label, px, py - 7);
    ctx.beginPath(); ctx.arc(px, py, 2.4, 0, Math.PI * 2); ctx.fill();
  }
  if (objective) {
    const [ox, oy] = toMap(objective.x, objective.z);
    const pulse = 6 + Math.sin(time * 4) * 2.4;
    ctx.strokeStyle = '#ffcf6e'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(ox, oy, pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffcf6e';
    ctx.beginPath(); ctx.arc(ox, oy, 3, 0, Math.PI * 2); ctx.fill();
  }
  // Plane wedge.
  const [px, py] = toMap(plane.x, plane.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#ffb35c';
  ctx.strokeStyle = 'rgba(20,16,8,0.8)'; ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  text(ctx, 'N ↑  EMBER ISLAND', x + size / 2, y + size + 15, 11, '#ffd9a0', 'center', 800);
}

// Objective guidance arrow at the screen edge when the target is off-frame.
function objectiveArrow(ctx, w, h, plane, objective) {
  if (!objective) return;
  const dx = objective.x - plane.x, dz = objective.z - plane.z;
  const dist = Math.hypot(dx, dz);
  const bearing = Math.atan2(dx, -dz);
  let rel = bearing - plane.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (Math.abs(rel) < 0.34) {
    text(ctx, '◎ ' + (dist >= 1000 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist) + ' m'),
      w / 2, 168, 15, '#ffe2ae', 'center', 900);
    return;
  }
  const cx = w / 2, cy = h * 0.46;
  const ax = cx + Math.sin(rel) * w * 0.31;
  const ay = cy - Math.cos(rel) * h * 0.24 + clamp((objective.y - plane.y) * -0.14, -46, 46);
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(rel);
  ctx.fillStyle = 'rgba(255,190,92,0.95)';
  ctx.strokeStyle = 'rgba(60,32,4,0.85)'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -17); ctx.lineTo(12, 10); ctx.lineTo(0, 4); ctx.lineTo(-12, 10); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
  text(ctx, dist >= 1000 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist) + ' m',
    ax, ay + 30, 15, '#ffe2ae', 'center', 900);
}

export function drawHud(ctx, w, h, state) {
  const { plane, mission, objective, score, combo, objectiveIndex } = state;
  verticalTape(ctx, 74, h * 0.47, speedKnots(plane), 20, 'SPD', 'KT', '#9fe8ff');
  verticalTape(ctx, w - 74, h * 0.47, altitudeFeet(plane), 200, 'ALT', 'FT', '#ffd9a0');
  headingTape(ctx, w, headingDegrees(plane));

  // Mission card, top-left.
  panel(ctx, 18, 18, 348, objective ? 118 : 92, 0.55);
  text(ctx, mission.title.toUpperCase(), 36, 42, 23, '#ffb35c', 'left', 900);
  text(ctx, mission.subtitle, 36, 68, 14.5, '#e9dfc9', 'left', 600);
  if (objective) {
    text(ctx, `▸ ${objective.label}`, 36, 94, 15.5, '#9fe8ff', 'left', 800);
    text(ctx, `Objective ${objectiveIndex + 1} of ${mission.objectives.length}` +
      (state.cargo ? ` · carrying ${state.cargo}` : ''), 36, 117, 13, '#cbbf9f', 'left', 600);
  }

  // Score, combo and clock, top-right.
  panel(ctx, w - 252, 18, 234, 92, 0.55);
  text(ctx, 'SCORE', w - 234, 40, 12, '#ffd9a0', 'left', 800);
  text(ctx, String(score).padStart(6, '0'), w - 36, 46, 30, '#ffffff', 'right', 900);
  text(ctx, combo > 1 ? `COMBO ×${combo}` : 'combo ready', w - 234, 76, 15,
    combo > 1 ? '#ffcf6e' : '#a99f83', 'left', 900);
  const mm = String(Math.floor(state.elapsed / 60)).padStart(2, '0');
  const ss = String(Math.floor(state.elapsed % 60)).padStart(2, '0');
  text(ctx, `${mm}:${ss}`, w - 36, 78, 17, '#e9dfc9', 'right', 800);
  text(ctx, state.cameraLabel, w - 234, 98, 12, '#9fb4cc', 'left', 700);

  // Fuel / hull / throttle, bottom-left; minimap bottom-right. In the
  // cockpit the panel gauges carry those, so the overlay stays clean.
  if (!state.cockpit) {
    panel(ctx, 18, h - 104, 300, 86, 0.52);
    bar(ctx, 36, h - 78, 150, 'FUEL', plane.fuel, '#ffc46b');
    bar(ctx, 36, h - 52, 150, 'HULL', plane.hull, '#7fe0a8');
    bar(ctx, 36, h - 26, 150, 'THR', plane.throttle * 100, '#7fd4ff');
    drawMinimap(ctx, w - 196, h - 220, 178, plane, objective, state.time);
  }

  // Gear / flaps / stall annunciators under the heading tape.
  const flags = [];
  if (plane.gearDown) flags.push(['GEAR ▼', '#5ce08a']);
  if (plane.flaps > 0) flags.push(['FLAPS ' + plane.flaps, '#ffc46b']);
  if (plane.stalled) flags.push(['⚠ STALL', '#ff6a58']);
  if (state.cargo) flags.push([state.cargo.toUpperCase() + ' ABOARD', '#7fd4ff']);
  let fx = w / 2 - (flags.length * 118) / 2;
  for (const [label, colour] of flags) {
    panel(ctx, fx, 122, 110, 30, 0.6);
    text(ctx, label, fx + 55, 137, 13.5, colour, 'center', 900);
    fx += 118;
  }

  objectiveArrow(ctx, w, h, plane, objective);

  // Centre message banner (objective complete, warnings, landing grades).
  if (state.message && state.time < state.messageUntil) {
    const fade = clamp((state.messageUntil - state.time) / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = fade;
    panel(ctx, w / 2 - 290, h * 0.245, 580, 54, 0.62);
    text(ctx, state.message, w / 2, h * 0.245 + 27, 23, '#ffe9c4', 'center', 900);
    ctx.restore();
  }
  // Low-fuel / damage vignette pulse.
  if (plane.fuel < 14 || plane.hull < 34) {
    const pulse = 0.1 + 0.08 * Math.sin(state.time * 5);
    const grad = ctx.createRadialGradient(w / 2, h / 2, h * 0.4, w / 2, h / 2, h * 0.95);
    grad.addColorStop(0, 'rgba(255,60,40,0)');
    grad.addColorStop(1, `rgba(255,60,40,${pulse.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
}

export function drawTitle(ctx, w, h, missions, selected, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(8,12,28,0.24)');
  grad.addColorStop(0.55, 'rgba(8,12,28,0.05)');
  grad.addColorStop(1, 'rgba(8,12,28,0.62)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  text(ctx, 'EMBERWING', w / 2, 104, 86, '#fff3dc', 'center', 900);
  text(ctx, 'V O L C A N O   A R C H I P E L A G O   R E S C U E', w / 2, 156, 21, '#ffc98a', 'center', 800);
  text(ctx, 'Five sorties over one island: ember rings, a forest fire, a red canyon, a night rescue, a dusk landing.',
    w / 2, 192, 17, '#e9dfc9', 'center', 600);

  const cardW = 1010, cardX = w / 2 - cardW / 2, cardY = 232;
  missions.forEach((mission, i) => {
    const y = cardY + i * 66;
    const active = i === selected;
    panel(ctx, cardX, y, cardW, 56, active ? 0.82 : 0.5);
    if (active) {
      ctx.strokeStyle = '#ffb35c'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.roundRect(cardX, y, cardW, 56, 12); ctx.stroke();
    }
    text(ctx, String(i + 1), cardX + 34, y + 28, 26, active ? '#ffb35c' : '#a99f83', 'center', 900);
    text(ctx, mission.title, cardX + 76, y + 20, 22, '#ffffff', 'left', 900);
    text(ctx, mission.brief, cardX + 76, y + 42, 13.5, '#d8cdb2', 'left', 600);
    text(ctx, mission.timeOfDay.toUpperCase(), cardX + cardW - 28, y + 28, 13, '#9fe8ff', 'right', 800);
  });
  const blink = (time % 1.6) < 1.15;
  if (blink) text(ctx, 'Press ENTER to fly · 1–5 choose sortie · H help', w / 2, h - 44, 21, '#ffe9c4', 'center', 900);
}

export function drawHelp(ctx, w, h) {
  ctx.fillStyle = 'rgba(6,10,22,0.72)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 360, 92, 720, 520, 0.9);
  text(ctx, 'HOW TO FLY THE EMBERWING', w / 2, 140, 30, '#ffb35c', 'center', 900);
  CONTROL_LINES.forEach(([keys, what], i) => {
    const y = 196 + i * 38;
    text(ctx, keys, w / 2 - 300, y, 18, '#9fe8ff', 'left', 800);
    text(ctx, what, w / 2 + 40, y, 18, '#f0e6d0', 'left', 600);
  });
  text(ctx, 'Bank to turn · pitch trades speed for height · slow flight stalls.', w / 2, 588, 16, '#ffd9a0', 'center', 700);
  text(ctx, 'H or ENTER to return', w / 2, 656, 16, '#a99f83', 'center', 700);
}

export function drawPaused(ctx, w, h) {
  ctx.fillStyle = 'rgba(6,10,22,0.55)';
  ctx.fillRect(0, 0, w, h);
  text(ctx, 'PAUSED', w / 2, h / 2 - 26, 54, '#ffe9c4', 'center', 900);
  text(ctx, 'P to resume · R restart · H help', w / 2, h / 2 + 26, 19, '#e9dfc9', 'center', 700);
}

export function drawSortieEnd(ctx, w, h, result) {
  ctx.fillStyle = 'rgba(6,10,22,0.58)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 340, 150, 680, 400, 0.88);
  text(ctx, result.headline, w / 2, 216, 42, result.success ? '#8df0ae' : '#ff9a7a', 'center', 900);
  text(ctx, result.detail, w / 2, 262, 18, '#e9dfc9', 'center', 600);
  text(ctx, 'SCORE  ' + String(result.score).padStart(6, '0'), w / 2, 330, 40, '#ffffff', 'center', 900);
  if (result.medal) text(ctx, 'MEDAL · ' + result.medal, w / 2, 384, 26, '#ffcf6e', 'center', 900);
  text(ctx, `Time ${result.timeText} · Hull ${Math.round(result.hull)}% · Fuel ${Math.round(result.fuel)}%`,
    w / 2, 436, 17, '#cbbf9f', 'center', 700);
  text(ctx, 'ENTER next sortie · R fly again · 1–5 choose', w / 2, 500, 18, '#ffe9c4', 'center', 800);
}
