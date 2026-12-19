// aircraft.js — the Emberwing herself: a built, shaded low-wing rescue plane
// with a reflective canopy, blurred propeller, marked wings, gear, nav lights
// and a slung bucket or crate. Faces are returned in world space; render.js
// shades and paints them with the rest of the scene.

const CREAM = [243, 226, 194];
const EMBER = [232, 106, 44];
const EMBER_DARK = [196, 74, 30];
const TEAL = [24, 92, 104];
const TEAL_DARK = [16, 64, 78];
const CHARCOAL = [38, 42, 52];
const GLASS = [150, 205, 235];
const TYRE = [26, 26, 30];

// Local frame: x right, y up, z toward the nose.
function toWorld(p, lx, ly, lz) {
  return [
    p.x + p.rx * lx + p.ux * ly + p.fx * lz,
    p.y + p.ry * lx + p.uy * ly + p.fy * lz,
    p.z + p.rz * lx + p.uz * ly + p.fz * lz,
  ];
}

function face(list, p, localPts, rgb, alpha = 1, flat = false) {
  list.push({ pts: localPts.map(([x, y, z]) => toWorld(p, x, y, z)), rgb, alpha, flat });
}

function disc(list, p, centre, radius, axis, rgb, alpha = 1, segments = 18) {
  const [cx, cy, cz] = centre;
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    if (axis === 'z') pts.push([cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, cz]);
    else if (axis === 'y') pts.push([cx + Math.cos(a) * radius, cy, cz + Math.sin(a) * radius]);
    else pts.push([cx, cy + Math.cos(a) * radius, cz + Math.sin(a) * radius]);
  }
  face(list, p, pts, rgb, alpha, true);
}

// Tapered box (wing, tailplane): root/tip chords, thickness, slight dihedral.
function wingPanel(list, p, side, span, rootChord, tipChord, zCentre, yBase, rgbTop, rgbBottom, tipRgb) {
  const x0 = side * 0.7, x1 = side * span;
  const y0 = yBase, y1 = yBase + span * 0.045;
  const t = 0.16;
  const corners = (x, chord, y, dy) => [
    [x, y + dy, zCentre + chord / 2], [x, y + dy, zCentre - chord / 2],
  ];
  const [rLeadT, rTrailT] = corners(x0, rootChord, y0, t);
  const [tLeadT, tTrailT] = corners(x1, tipChord, y1, t * 0.7);
  const [rLeadB, rTrailB] = corners(x0, rootChord, y0, -t);
  const [tLeadB, tTrailB] = corners(x1, tipChord, y1, -t * 0.7);
  face(list, p, [rLeadT, tLeadT, tTrailT, rTrailT], rgbTop);
  face(list, p, [rTrailB, tTrailB, tLeadB, rLeadB], rgbBottom);
  face(list, p, [rLeadB, tLeadB, tLeadT, rLeadT], EMBER_DARK);          // leading edge
  face(list, p, [tLeadB, tTrailB, tTrailT, tLeadT], tipRgb);            // tip cap
  // Painted tip stripe + aileron hinge line on the top surface.
  const sx = side * (span - 1.7);
  const sChord = rootChord + (tipChord - rootChord) * ((span - 1.7) / span);
  const sy = yBase + (span - 1.7) * 0.045 + t + 0.012;
  face(list, p, [[sx, sy, zCentre + sChord / 2], [x1, y1 + t * 0.7 + 0.012, zCentre + tipChord / 2],
    [x1, y1 + t * 0.7 + 0.012, zCentre - tipChord / 2], [sx, sy, zCentre - sChord / 2]], tipRgb, 1, true);
  // Roundel: ember ring, cream heart, on each wing top.
  const rx = side * (span * 0.58), ry = yBase + span * 0.58 * 0.045 + t + 0.02;
  disc(list, p, [rx, ry, zCentre], 0.95, 'y', EMBER, 1, 20);
  disc(list, p, [rx, ry + 0.015, zCentre], 0.52, 'y', CREAM, 1, 16);
}

function fuselage(list, p) {
  // Stations from tail cone to engine cowling: [z, radius, centreY].
  const stations = [
    [-7.2, 0.34, 0.55], [-6.0, 0.62, 0.42], [-4.2, 0.95, 0.28], [-2.0, 1.18, 0.16],
    [0.4, 1.28, 0.1], [2.4, 1.22, 0.12], [4.0, 1.08, 0.1], [5.2, 0.92, 0.06], [6.0, 0.72, 0.02],
  ];
  const SEG = 12;
  const ringPoint = (st, i) => {
    const a = (i / SEG) * Math.PI * 2;
    return [Math.cos(a) * st[1], st[2] + Math.sin(a) * st[1] * 0.94, st[0]];
  };
  for (let s = 0; s < stations.length - 1; s++) {
    for (let i = 0; i < SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const up = Math.sin(a);
      // Livery bands: cream crown, ember cheatline, teal belly.
      const rgb = up > 0.34 ? CREAM : up > -0.12 ? EMBER : TEAL;
      face(list, p, [
        ringPoint(stations[s], i), ringPoint(stations[s], i + 1),
        ringPoint(stations[s + 1], i + 1), ringPoint(stations[s + 1], i),
      ], rgb);
    }
  }
  // Cowling face and intake cheeks.
  disc(list, p, [0, 0.02, 6.02], 0.72, 'z', CHARCOAL, 1, 14);
  disc(list, p, [0.42, -0.34, 6.06], 0.2, 'z', [12, 12, 16], 1, 10);
  disc(list, p, [-0.42, -0.34, 6.06], 0.2, 'z', [12, 12, 16], 1, 10);
}

function canopy(list, p) {
  // Bubble canopy: latitude bands of glass with a bright sky reflection stripe.
  const centre = [0, 0.86, 1.55], rx = 0.82, ry = 0.72, rz = 1.85;
  const bands = 5, seg = 10;
  for (let b = 0; b < bands; b++) {
    const phi0 = (b / bands) * Math.PI * 0.62, phi1 = ((b + 1) / bands) * Math.PI * 0.62;
    for (let i = 0; i < seg; i++) {
      const th0 = (i / seg) * Math.PI - Math.PI / 2, th1 = ((i + 1) / seg) * Math.PI - Math.PI / 2;
      const pt = (phi, th) => [
        centre[0] + Math.sin(phi) * Math.sin(th) * rx * 1.6,
        centre[1] + Math.cos(phi) * ry,
        centre[2] + Math.sin(phi) * Math.cos(th) * rz * 0.62 + (phi - 0.6) * 0.4,
      ];
      const shine = Math.abs(th0) < 0.35 && b < 3;
      face(list, p, [pt(phi0, th0), pt(phi0, th1), pt(phi1, th1), pt(phi1, th0)],
        shine ? [225, 244, 255] : GLASS, shine ? 0.92 : 0.78, true);
    }
  }
  // Canopy frame arch.
  face(list, p, [[-0.86, 0.72, 2.5], [0.86, 0.72, 2.5], [0.7, 1.5, 2.18], [-0.7, 1.5, 2.18]], TEAL_DARK, 1, true);
}

function tailFeathers(list, p) {
  wingPanel(list, p, 1, 3.6, 1.7, 1.15, -6.55, 0.62, TEAL, TEAL_DARK, EMBER);
  wingPanel(list, p, -1, 3.6, 1.7, 1.15, -6.55, 0.62, TEAL, TEAL_DARK, EMBER);
  // Fin with ember flash and a cream sun disc on both sides.
  for (const side of [1, -1]) {
    const x = side * 0.13;
    face(list, p, [[x, 0.7, -5.1], [x, 2.75, -6.35], [x, 2.9, -7.15], [x, 0.75, -7.3]], TEAL);
    face(list, p, [[x * 1.4, 1.05, -6.9], [x * 1.4, 2.72, -6.95], [x * 1.4, 2.86, -7.14], [x * 1.4, 1.0, -7.28]], EMBER, 1, true);
    disc(list, p, [side * 0.2, 2.05, -6.62], 0.42, 'x', [255, 196, 92], 1, 16);
  }
  face(list, p, [[-0.13, 2.9, -7.15], [0.13, 2.9, -7.15], [0.13, 2.75, -6.35], [-0.13, 2.75, -6.35]], TEAL_DARK);
}

function propeller(list, p, time) {
  // Translucent blur disc, three blades, ember spinner.
  disc(list, p, [0, 0.02, 6.42], 2.72, 'z', [30, 30, 38], 0.16, 28);
  disc(list, p, [0, 0.02, 6.44], 2.72, 'z', [255, 220, 170], 0.07, 28);
  for (let b = 0; b < 3; b++) {
    const a = p.propAngle + (b / 3) * Math.PI * 2;
    const dx = Math.cos(a), dy = Math.sin(a);
    const px = -dy * 0.17, py = dx * 0.17;
    face(list, p, [
      [px, 0.02 + py, 6.46], [-px, 0.02 - py, 6.46],
      [dx * 2.62 - px * 0.6, 0.02 + dy * 2.62 - py * 0.6, 6.46],
      [dx * 2.62 + px * 0.6, 0.02 + dy * 2.62 + py * 0.6, 6.46],
    ], CHARCOAL, 0.88, true);
    face(list, p, [
      [dx * 2.28 - px * 0.7, 0.02 + dy * 2.28 - py * 0.7, 6.47],
      [dx * 2.62 - px * 0.6, 0.02 + dy * 2.62 - py * 0.6, 6.47],
      [dx * 2.62 + px * 0.6, 0.02 + dy * 2.62 + py * 0.6, 6.47],
      [dx * 2.28 + px * 0.7, 0.02 + dy * 2.28 + py * 0.7, 6.47],
    ], [255, 196, 92], 0.95, true);
  }
  disc(list, p, [0, 0.02, 6.72], 0.34, 'z', EMBER, 1, 12);
  void time;
}

function landingGear(list, p) {
  if (!p.gearDown) {
    face(list, p, [[-1.5, -1.06, 1.5], [1.5, -1.06, 1.5], [1.5, -1.06, 0.1], [-1.5, -1.06, 0.1]], TEAL_DARK, 1, true);
    return;
  }
  for (const side of [1, -1]) {
    const x = side * 1.85;
    face(list, p, [[side * 1.1, -0.55, 1.05], [x, -2.0, 1.0], [x, -2.0, 0.72], [side * 1.1, -0.55, 0.72]], CHARCOAL);
    face(list, p, [[x - 0.16, -2.02, 1.28], [x + 0.16, -2.02, 1.28], [x + 0.16, -2.02, 0.44], [x - 0.16, -2.02, 0.44]], CHARCOAL);
    disc(list, p, [x + side * 0.18, -2.28, 0.86], 0.46, 'x', TYRE, 1, 14);
    disc(list, p, [x + side * 0.2, -2.28, 0.86], 0.2, 'x', CREAM, 1, 10);
    // Ember wheel spat.
    face(list, p, [[x + side * 0.22, -1.95, 1.42], [x + side * 0.22, -1.95, 0.3], [x + side * 0.22, -2.5, 0.86]], EMBER, 1, true);
  }
  face(list, p, [[-0.09, -0.7, -6.2], [0.09, -0.7, -6.2], [0.09, -1.5, -6.5], [-0.09, -1.5, -6.5]], CHARCOAL);
  disc(list, p, [0.12, -1.62, -6.55], 0.26, 'x', TYRE, 1, 10);
}

function slungCargo(list, p, cargo) {
  if (!cargo) return;
  const sway = Math.sin(p.propAngle * 0.06) * 0.14 - p.roll * 0.8;
  const cx = sway, cy = -4.6, cz = -0.4;
  // Cables from belly to load.
  for (const [ox, oz] of [[-0.8, 0.8], [0.8, 0.8], [-0.8, -0.8], [0.8, -0.8]]) {
    face(list, p, [[ox * 0.4, -1.1, oz * 0.4], [cx + ox, cy + 0.9, cz + oz],
      [cx + ox + 0.05, cy + 0.9, cz + oz], [ox * 0.4 + 0.05, -1.1, oz * 0.4]], CHARCOAL, 1, true);
  }
  if (cargo === 'bucket') {
    const seg = 12;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      face(list, p, [
        [cx + Math.cos(a0) * 1.35, cy + 0.9, cz + Math.sin(a0) * 1.35],
        [cx + Math.cos(a1) * 1.35, cy + 0.9, cz + Math.sin(a1) * 1.35],
        [cx + Math.cos(a1) * 0.95, cy - 0.9, cz + Math.sin(a1) * 0.95],
        [cx + Math.cos(a0) * 0.95, cy - 0.9, cz + Math.sin(a0) * 0.95],
      ], i % 2 ? EMBER : EMBER_DARK);
    }
    disc(list, p, [cx, cy + 0.92, cz], 1.3, 'y', [120, 200, 245], 0.95, 16);
  } else {
    // Rescue crate with cross bracing and a cream cross on each side.
    const s = 1.05;
    face(list, p, [[cx - s, cy + s, cz + s], [cx + s, cy + s, cz + s], [cx + s, cy - s, cz + s], [cx - s, cy - s, cz + s]], [146, 104, 62]);
    face(list, p, [[cx + s, cy + s, cz + s], [cx + s, cy + s, cz - s], [cx + s, cy - s, cz - s], [cx + s, cy - s, cz + s]], [126, 88, 50]);
    face(list, p, [[cx - s, cy + s, cz - s], [cx + s, cy + s, cz - s], [cx + s, cy + s, cz + s], [cx - s, cy + s, cz + s]], [166, 122, 74]);
    face(list, p, [[cx - 0.18, cy + 0.72, cz + s + 0.02], [cx + 0.18, cy + 0.72, cz + s + 0.02], [cx + 0.18, cy - 0.72, cz + s + 0.02], [cx - 0.18, cy - 0.72, cz + s + 0.02]], CREAM, 1, true);
    face(list, p, [[cx - 0.72, cy + 0.18, cz + s + 0.02], [cx + 0.72, cy + 0.18, cz + s + 0.02], [cx + 0.72, cy - 0.18, cz + s + 0.02], [cx - 0.72, cy - 0.18, cz + s + 0.02]], CREAM, 1, true);
  }
}

// All aircraft faces in world space, plus glowing nav-light points.
export function aircraftFaces(p, cargo, time) {
  const list = [];
  fuselage(list, p);
  wingPanel(list, p, 1, 9.2, 3.1, 1.9, 0.75, -0.28, CREAM, TEAL, EMBER);
  wingPanel(list, p, -1, 9.2, 3.1, 1.9, 0.75, -0.28, CREAM, TEAL, EMBER);
  tailFeathers(list, p);
  canopy(list, p);
  landingGear(list, p);
  slungCargo(list, p, cargo);
  propeller(list, p, time);
  const blink = (time % 1.4) < 0.12;
  const lights = [
    { pos: toWorld(p, -9.2, 0.2, 0.75), rgb: [255, 64, 64], r: blink ? 0.5 : 0.3 },
    { pos: toWorld(p, 9.2, 0.2, 0.75), rgb: [64, 255, 140], r: blink ? 0.5 : 0.3 },
    { pos: toWorld(p, 0, 0.8, -7.35), rgb: [255, 240, 210], r: blink ? 0.55 : 0.22 },
    { pos: toWorld(p, 0, 3.0, -6.7), rgb: [255, 70, 60], r: blink ? 0.6 : 0.18 },
  ];
  return { faces: list, lights };
}

// Soft contact shadow: an elongated dark ellipse the renderer drapes on the
// terrain under the plane, shrinking and fading with height.
export function aircraftShadow(p, groundY) {
  const height = Math.max(0, p.y - groundY);
  const scale = 1 + height * 0.004;
  const alpha = Math.max(0, 0.42 - height * 0.0011);
  if (alpha <= 0.02) return null;
  const pts = [];
  const sunOffset = height * 0.35;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const lx = Math.cos(a) * 9.6 * scale, lz = Math.sin(a) * 7.6 * scale;
    pts.push([
      p.x + p.rx * lx + p.fx * lz + sunOffset * 0.6,
      groundY + 1.2,
      p.z + p.rz * lx + p.fz * lz + sunOffset * 0.25,
    ]);
  }
  return { pts, alpha };
}
