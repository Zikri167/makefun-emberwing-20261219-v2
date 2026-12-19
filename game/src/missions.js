// missions.js — five sorties over the archipelago, each with its own goal,
// time of day and scoring. A mission is a list of objectives the pilot flies
// through, drops on, scoops from or lands on; combos reward clean chains.

import { PLACES } from './world.js';

// Objective kinds: ring (fly through), gate (low canyon ring), scoop (skim the
// lake to fill the bucket), douse (drop water on the fire), crate (drop cargo
// on the rescue boat), land (touch down on runway 09 and roll out).
function ring(x, y, z, label, radius = 46) { return { kind: 'ring', x, y, z, label, radius }; }
function gate(x, y, z, label) { return { kind: 'gate', x, y, z, label, radius: 40 }; }

export const MISSIONS = [
  {
    id: 'ember-rings',
    title: 'Ember Rings',
    subtitle: 'Golden-hour ring run · harbour to volcano',
    brief: 'Thread eight ember rings from Port Ember, over Mirror Lake, to the rim of Mt. Cinder. Clean chains build your combo.',
    timeOfDay: 'golden',
    start: { x: -420, y: 360, z: 1080, headingDeg: 338, speed: 64, throttle: 0.7 },
    objectives: [
      ring(-560, 380, 760, 'Ring 1 · harbour climb'),
      ring(-760, 420, 330, 'Ring 2 · over Port Ember'),
      ring(-620, 470, -120, 'Ring 3 · city rooftops'),
      ring(-180, 520, -330, 'Ring 4 · Mirror Lake turn'),
      ring(330, 560, -330, 'Ring 5 · lake crossing'),
      ring(-60, 640, -560, 'Ring 6 · volcano shoulder'),
      ring(-560, 730, -680, 'Ring 7 · crater approach'),
      ring(-950, 905, -750, 'Ring 8 · over the crater', 56),
    ],
    parSeconds: 150,
  },
  {
    id: 'bucket-brigade',
    title: 'Bucket Brigade',
    subtitle: 'Water-bomb the Pinefall fire',
    brief: 'Skim Mirror Lake low to fill the bucket, then drop on the Pinefall fire. Three good drops put it out. SPACE drops.',
    timeOfDay: 'golden',
    start: { x: -120, y: 330, z: 260, headingDeg: 62, speed: 62, throttle: 0.68 },
    objectives: [
      { kind: 'scoop', x: PLACES.lake.x, y: PLACES.lake.y + 16, z: PLACES.lake.z, label: 'Skim Mirror Lake to fill the bucket', radius: 240 },
      { kind: 'douse', x: PLACES.fireSite.x, y: 330, z: PLACES.fireSite.z, label: 'Drop water on the fire · SPACE', radius: 210 },
      { kind: 'scoop', x: PLACES.lake.x, y: PLACES.lake.y + 16, z: PLACES.lake.z, label: 'Refill at Mirror Lake', radius: 240 },
      { kind: 'douse', x: PLACES.fireSite.x, y: 330, z: PLACES.fireSite.z, label: 'Second drop on the fire', radius: 210 },
      { kind: 'scoop', x: PLACES.lake.x, y: PLACES.lake.y + 16, z: PLACES.lake.z, label: 'One more bucketful', radius: 240 },
      { kind: 'douse', x: PLACES.fireSite.x, y: 330, z: PLACES.fireSite.z, label: 'Final drop — drown the embers', radius: 210 },
    ],
    parSeconds: 240,
  },
  {
    id: 'canyon-thread',
    title: 'Canyon Thread',
    subtitle: 'Low gates through Sable Canyon',
    brief: 'Six gates thread the red canyon floor. Stay low, bank with the bends, and do not kiss the walls.',
    timeOfDay: 'golden',
    start: { x: 1420, y: 430, z: -980, headingDeg: 178, speed: 66, throttle: 0.72 },
    objectives: [
      gate(1500, 300, -620, 'Gate 1 · canyon mouth'),
      gate(1610, 235, -300, 'Gate 2 · first bend'),
      gate(1470, 205, 40, 'Gate 3 · the narrows'),
      gate(1620, 200, 380, 'Gate 4 · red wall run'),
      gate(1500, 235, 700, 'Gate 5 · last bend'),
      gate(1580, 330, 1020, 'Gate 6 · climb out'),
    ],
    parSeconds: 130,
  },
  {
    id: 'harbour-rescue',
    title: 'Harbour Rescue',
    subtitle: 'Night crate drop to the rescue boat',
    brief: 'Port Ember is lit and the rescue boat waits off the harbour mouth. Fly the lit rings, then drop the crate on her deck. SPACE drops.',
    timeOfDay: 'night',
    start: { x: -240, y: 340, z: 1120, headingDeg: 318, speed: 62, throttle: 0.68 },
    objectives: [
      ring(-700, 360, 760, 'Ring 1 · lighthouse turn'),
      ring(-1150, 330, 430, 'Ring 2 · over the lit quay'),
      ring(-1560, 300, 240, 'Ring 3 · harbour mouth'),
      { kind: 'crate', x: -1960, y: 90, z: 120, label: 'Drop the crate on the rescue boat · SPACE', radius: 190 },
      ring(-1500, 340, -160, 'Ring 4 · climb away'),
      ring(-1080, 420, -60, 'Ring 5 · city home'),
    ],
    parSeconds: 180,
  },
  {
    id: 'dusk-landing',
    title: 'Dusk Landing',
    subtitle: 'Precision approach to Ember Field 09',
    brief: 'One long final in the last light. Gear down (G), flaps (F), follow the PAPI lights, and grease it onto runway 09.',
    timeOfDay: 'dusk',
    start: { x: -1350, y: 300, z: 1460, headingDeg: 90, speed: 54, throttle: 0.42, gearDown: true, flaps: 1 },
    objectives: [
      ring(-760, 215, 1460, 'Final gate · 2 miles', 60),
      ring(-260, 120, 1460, 'Final gate · 1 mile', 54),
      { kind: 'land', x: PLACES.runway.x, y: PLACES.runway.y + 4, z: PLACES.runway.z, label: 'Land on runway 09 and roll out', radius: 520 },
    ],
    parSeconds: 120,
  },
];

export function medalFor(score, mission) {
  const gold = mission.objectives.length * 900;
  if (score >= gold) return 'GOLD';
  if (score >= gold * 0.68) return 'SILVER';
  if (score >= gold * 0.42) return 'BRONZE';
  return 'FLOWN';
}

// Score one completed objective: base points, combo chain, and a bonus for
// passing close to the centre of a ring or dropping dead on the target.
export function objectiveScore(objective, plane, combo) {
  const dx = plane.x - objective.x, dy = plane.y - objective.y, dz = plane.z - objective.z;
  const miss = Math.hypot(dx, dy, dz);
  const centred = Math.max(0, 1 - miss / Math.max(objective.radius, 1));
  const base = objective.kind === 'land' ? 1600 : objective.kind === 'douse' || objective.kind === 'crate' ? 1100 : 700;
  return Math.round(base * (1 + combo * 0.22) + centred * 420);
}
