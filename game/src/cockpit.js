// cockpit.js — the Emberwing's instrument panel, drawn over the world when
// the pilot sits inside: six lit flight gauges with live needles, engine
// dials, warning lamps, yoke, throttle quadrant, glass frame and reflections.

import { clamp } from './world.js';
import { altitudeFeet, headingDegrees, speedKnots, verticalFpm } from './physics.js';

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// One round gauge: bezel, lit face, tick ring, needle, hub and label.
function gauge(ctx, cx, cy, radius, label, needleAngle, ticks, digital) {
  const bezel = ctx.createRadialGradient(cx - radius * 0.3, cy - radius * 0.3, radius * 0.2, cx, cy, radius);
  bezel.addColorStop(0, '#4a505e'); bezel.addColorStop(0.8, '#232833'); bezel.addColorStop(1, '#10141e');
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fillStyle = bezel; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,120,0.35)'; ctx.lineWidth = 1.6; ctx.stroke();
  const face = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius * 0.86);
  face.addColorStop(0, '#2b3242'); face.addColorStop(1, '#141a26');
  ctx.beginPath(); ctx.arc(cx, cy, radius * 0.86, 0, Math.PI * 2); ctx.fillStyle = face; ctx.fill();
  // Warm instrument backlight.
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 0.86);
  glow.addColorStop(0, 'rgba(255,190,110,0.20)'); glow.addColorStop(1, 'rgba(255,190,110,0)');
  ctx.beginPath(); ctx.arc(cx, cy, radius * 0.86, 0, Math.PI * 2); ctx.fillStyle = glow; ctx.fill();

  ctx.fillStyle = '#f2e7d0';
  ctx.strokeStyle = '#e8dcc2';
  ctx.font = `700 ${Math.max(9, radius * 0.24)}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const tick of ticks) {
    const a = tick.angle;
    const x1 = cx + Math.sin(a) * radius * 0.68, y1 = cy - Math.cos(a) * radius * 0.68;
    const x2 = cx + Math.sin(a) * radius * 0.8, y2 = cy - Math.cos(a) * radius * 0.8;
    ctx.lineWidth = tick.major ? 2.4 : 1.2;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    if (tick.text) {
      ctx.fillText(tick.text, cx + Math.sin(a) * radius * 0.52, cy - Math.cos(a) * radius * 0.52);
    }
  }
  // Needle with a counterweight tail.
  const nx = Math.sin(needleAngle), ny = -Math.cos(needleAngle);
  ctx.strokeStyle = '#ffb35c'; ctx.lineWidth = Math.max(2.4, radius * 0.055); ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - nx * radius * 0.22, cy - ny * radius * 0.22);
  ctx.lineTo(cx + nx * radius * 0.74, cy + ny * radius * 0.74);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, radius * 0.11, 0, Math.PI * 2);
  ctx.fillStyle = '#e8dcc2'; ctx.fill();
  ctx.fillStyle = '#ffd9a0';
  ctx.font = `700 ${Math.max(8, radius * 0.2)}px "Trebuchet MS", sans-serif`;
  ctx.fillText(label, cx, cy + radius * 0.6);
  if (digital) {
    ctx.fillStyle = '#9fe8ff';
    ctx.font = `700 ${Math.max(10, radius * 0.3)}px "Consolas", monospace`;
    ctx.fillText(digital, cx, cy + radius * 0.34);
  }
}

function dialTicks(values, min, max, sweep = Math.PI * 1.5, labelled = true) {
  return values.map((v) => ({
    angle: -sweep / 2 + ((v - min) / (max - min)) * sweep,
    major: true,
    text: labelled ? String(v) : null,
  }));
}

// Attitude indicator: sky/ground ball that rolls and pitches with the plane.
function attitudeGauge(ctx, cx, cy, radius, plane) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, radius * 0.86, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch, -0.6, 0.6) * radius * 1.15;
  ctx.fillStyle = '#3d7ab8'; ctx.fillRect(-radius, -radius * 1.4 + pitchPx, radius * 2, radius * 1.4);
  ctx.fillStyle = '#8a5c38'; ctx.fillRect(-radius, pitchPx, radius * 2, radius * 1.4);
  ctx.fillStyle = '#ffd9a0'; ctx.fillRect(-radius, pitchPx - 1.4, radius * 2, 2.8);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.6;
  for (const off of [-0.45, -0.22, 0.22, 0.45]) {
    const y = pitchPx + off * radius;
    ctx.beginPath(); ctx.moveTo(-radius * 0.34, y); ctx.lineTo(radius * 0.34, y); ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffb35c'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - radius * 0.52, cy); ctx.lineTo(cx - radius * 0.16, cy); ctx.lineTo(cx - radius * 0.16, cy + radius * 0.14);
  ctx.moveTo(cx + radius * 0.52, cy); ctx.lineTo(cx + radius * 0.16, cy); ctx.lineTo(cx + radius * 0.16, cy + radius * 0.14);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,196,120,0.4)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#ffd9a0';
  ctx.font = `700 ${Math.max(8, radius * 0.2)}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', cx, cy + radius * 0.62);
}

function warningLamp(ctx, x, y, label, lit, colour) {
  roundedRect(ctx, x - 34, y - 13, 68, 26, 5);
  ctx.fillStyle = lit ? colour : '#1c222e';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = lit ? '#1a1206' : '#7d8698';
  ctx.font = '800 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 0.5);
}

export function drawCockpit(ctx, w, h, plane, state) {
  const panelTop = h * 0.6;
  // Glass frame pillars and centre post.
  ctx.fillStyle = '#141a26';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(w * 0.085, 0); ctx.lineTo(w * 0.155, panelTop); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w, 0); ctx.lineTo(w * 0.915, 0); ctx.lineTo(w * 0.845, panelTop); ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, w, h * 0.045);
  ctx.fillRect(w * 0.494, h * 0.045, w * 0.012, panelTop - h * 0.045);
  // Soft glass reflections.
  const sheen = ctx.createLinearGradient(0, 0, w, h * 0.7);
  sheen.addColorStop(0, 'rgba(200,230,255,0.10)');
  sheen.addColorStop(0.35, 'rgba(200,230,255,0)');
  sheen.addColorStop(0.72, 'rgba(255,210,160,0.07)');
  sheen.addColorStop(1, 'rgba(255,210,160,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(w * 0.1, h * 0.045, w * 0.8, panelTop - h * 0.045);

  // Glareshield and main panel with a brushed-metal gradient.
  const panel = ctx.createLinearGradient(0, panelTop, 0, h);
  panel.addColorStop(0, '#2e3544'); panel.addColorStop(0.16, '#1d232f'); panel.addColorStop(1, '#11161f');
  ctx.beginPath();
  ctx.moveTo(w * 0.06, h);
  ctx.lineTo(w * 0.1, panelTop + 26);
  ctx.quadraticCurveTo(w * 0.5, panelTop - 34, w * 0.9, panelTop + 26);
  ctx.lineTo(w * 0.94, h);
  ctx.closePath();
  ctx.fillStyle = panel; ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,120,0.28)'; ctx.lineWidth = 2; ctx.stroke();
  // Panel screws.
  ctx.fillStyle = '#59637a';
  for (const sx of [0.14, 0.3, 0.5, 0.7, 0.86]) {
    ctx.beginPath(); ctx.arc(w * sx, panelTop + 30, 3.4, 0, Math.PI * 2); ctx.fill();
  }

  const cy = panelTop + h * 0.16;
  const R = h * 0.076;
  const knots = speedKnots(plane), feet = altitudeFeet(plane);
  const heading = headingDegrees(plane), fpm = verticalFpm(plane);
  const sweep = Math.PI * 1.5;
  const needleFor = (v, min, max) => -sweep / 2 + clamp((v - min) / (max - min), 0, 1) * sweep;

  // Six-pack: airspeed, attitude, altimeter over turn, heading, vertical speed.
  gauge(ctx, w * 0.315, cy, R, 'KNOTS', needleFor(knots, 0, 220),
    dialTicks([0, 40, 80, 120, 160, 200], 0, 220, Math.PI * 1.5, false), String(Math.round(knots)));
  attitudeGauge(ctx, w * 0.5, cy, R, plane);
  gauge(ctx, w * 0.685, cy, R, 'FEET', ((feet % 1000) / 1000) * Math.PI * 2,
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((v) => ({ angle: (v / 10) * Math.PI * 2, major: v % 2 === 0, text: null })),
    String(Math.round(feet)));
  const cy2 = cy + R * 2.02, R2 = R * 0.78;
  gauge(ctx, w * 0.345, cy2, R2, 'TURN', clamp(plane.roll, -1, 1) * 1.15,
    [{ angle: -0.9, major: true, text: 'L' }, { angle: 0, major: true, text: '|' }, { angle: 0.9, major: true, text: 'R' }], null);
  gauge(ctx, w * 0.5, cy2, R2, 'HEADING', (heading / 360) * Math.PI * 2,
    [0, 90, 180, 270].map((d) => ({ angle: (d / 360) * Math.PI * 2, major: true, text: ['N', 'E', 'S', 'W'][d / 90] })),
    String(Math.round(heading)).padStart(3, '0') + '°');
  gauge(ctx, w * 0.655, cy2, R2, 'FT/MIN', needleFor(fpm, -2000, 2000),
    dialTicks([-2, -1, 0, 1, 2], -2, 2, Math.PI * 1.5, false), (fpm >= 0 ? '+' : '') + String(Math.round(fpm / 10) * 10));

  // Engine cluster on the left: RPM, fuel, oil.
  gauge(ctx, w * 0.185, cy - R * 0.2, R * 0.62, 'RPM', needleFor(plane.throttle, 0, 1),
    dialTicks([0, 5, 10], 0, 10, Math.PI * 1.5, false), String(Math.round(plane.throttle * 100)) + '%');
  gauge(ctx, w * 0.185, cy2 + R * 0.1, R * 0.62, 'FUEL', needleFor(plane.fuel, 0, 100),
    dialTicks([0, 50, 100], 0, 100, Math.PI * 1.5, false), String(Math.round(plane.fuel)));
  // Right cluster: hull and G.
  gauge(ctx, w * 0.815, cy - R * 0.2, R * 0.62, 'HULL', needleFor(plane.hull, 0, 100),
    dialTicks([0, 50, 100], 0, 100, Math.PI * 1.5, false), String(Math.round(plane.hull)));
  gauge(ctx, w * 0.815, cy2 + R * 0.1, R * 0.62, 'G LOAD', needleFor(plane.gLoad, 0, 3),
    dialTicks([0, 1, 2, 3], 0, 3, Math.PI * 1.5, false), plane.gLoad.toFixed(1));

  // Warning lamps across the glareshield.
  const lampY = panelTop + 34;
  warningLamp(ctx, w * 0.36, lampY, 'STALL', plane.stalled && (state.time % 0.7) < 0.45, '#ff5348');
  warningLamp(ctx, w * 0.44, lampY, 'GEAR', plane.gearDown, '#5ce08a');
  warningLamp(ctx, w * 0.52, lampY, 'FLAPS ' + plane.flaps, plane.flaps > 0, '#ffc46b');
  warningLamp(ctx, w * 0.6, lampY, 'FUEL LO', plane.fuel < 18 && (state.time % 1) < 0.6, '#ffb35c');
  warningLamp(ctx, w * 0.68, lampY, state.cargo ? state.cargo.toUpperCase() : 'CARGO', !!state.cargo, '#7fd4ff');

  // Yoke that rolls and pushes with the pilot's hands.
  const yokeX = w * 0.5, yokeY = h * 1.03;
  ctx.save();
  ctx.translate(yokeX, yokeY);
  ctx.rotate(plane.roll * 0.85);
  ctx.translate(0, -plane.pitch * 46);
  ctx.strokeStyle = '#0d1017'; ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-118, -64); ctx.quadraticCurveTo(-70, -108, -26, -92); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(118, -64); ctx.quadraticCurveTo(70, -108, 26, -92); ctx.stroke();
  ctx.strokeStyle = '#39415a'; ctx.lineWidth = 12;
  ctx.beginPath(); ctx.moveTo(-118, -64); ctx.quadraticCurveTo(-70, -108, -26, -92); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(118, -64); ctx.quadraticCurveTo(70, -108, 26, -92); ctx.stroke();
  roundedRect(ctx, -31, -58, 62, 38, 12);
  ctx.fillStyle = '#232a3a'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,120,0.4)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = '#ffb35c';
  ctx.font = '900 15px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('EMBER', 0, -38);
  ctx.restore();

  // Throttle quadrant on the right with a moving lever.
  const qx = w * 0.905, qy = h * 0.9;
  roundedRect(ctx, qx - 26, qy - 92, 52, 150, 10);
  ctx.fillStyle = '#1a202c'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.stroke();
  ctx.strokeStyle = '#59637a'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(qx, qy - 74); ctx.lineTo(qx, qy + 38); ctx.stroke();
  const leverY = qy + 38 - plane.throttle * 112;
  ctx.beginPath(); ctx.arc(qx, leverY, 17, 0, Math.PI * 2);
  const knob = ctx.createRadialGradient(qx - 5, leverY - 6, 2, qx, leverY, 17);
  knob.addColorStop(0, '#ffd9a0'); knob.addColorStop(1, '#c4622a');
  ctx.fillStyle = knob; ctx.fill();
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '800 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('THROTTLE', qx, qy + 56);

  // Compass ball on top of the glareshield.
  const bx = w * 0.5, by = panelTop - 8;
  ctx.beginPath(); ctx.arc(bx, by, 21, 0, Math.PI * 2);
  ctx.fillStyle = '#141a26'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,120,0.45)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = '#f2e7d0';
  ctx.font = '900 15px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  ctx.fillText(cardinals[Math.round(heading / 45) % 8], bx, by + 1);
}
