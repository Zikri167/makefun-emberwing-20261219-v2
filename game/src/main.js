// main.js — Emberwing game flow: title orbit, five sorties, cameras
// (chase / cockpit / orbit), objective judging, scoring, particles, sound,
// and staged screenshot scenes (?shot=1..4) rendered by the same live code.

import { PLACES, clamp, heightAt } from './world.js';
import { Renderer, PALETTES, drawScene } from './render.js';
import { drawCockpit } from './cockpit.js';
import { drawHud, drawTitle, drawHelp, drawPaused, drawSortieEnd } from './hud.js';
import { MISSIONS, medalFor, objectiveScore } from './missions.js';
import { makePlane, stepFlight, updateBasis } from './physics.js';
import { ParticleField } from './effects.js';
import { Input } from './input.js';
import { SoundDeck } from './audio.js';

const canvas = document.getElementById('sky');
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const sound = new SoundDeck();
const W = canvas.width, H = canvas.height;

const state = {
  mode: 'title',                 // title | flying | paused | help | ended
  missionIndex: 0,
  mission: MISSIONS[0],
  plane: null,
  objectiveIndex: 0,
  score: 0, combo: 0, lastObjectiveAt: -99,
  elapsed: 0, time: 0,
  camera: 'chase',               // chase | cockpit | orbit
  orbitYaw: 0.6,
  cargo: null,
  fireIntensity: 0,
  droppingUntil: -1,
  message: '', messageUntil: -1,
  result: null,
  particles: new ParticleField(),
  shot: 0,
};
window.__emberwing = state;

function say(message, seconds = 3.2) {
  state.message = message;
  state.messageUntil = state.time + seconds;
}

function startMission(index, staged = null) {
  state.missionIndex = index;
  state.mission = MISSIONS[index];
  const s = staged ?? state.mission.start;
  state.plane = makePlane({
    x: s.x, y: s.y, z: s.z,
    heading: (s.headingDeg * Math.PI) / 180,
    pitch: ((s.pitchDeg ?? 0) * Math.PI) / 180,
    roll: ((s.rollDeg ?? 0) * Math.PI) / 180,
    speed: s.speed, throttle: s.throttle,
    gearDown: !!s.gearDown, flaps: s.flaps ?? 0,
  });
  updateBasis(state.plane);
  state.objectiveIndex = staged?.objectiveIndex ?? 0;
  state.score = staged?.score ?? 0;
  state.combo = staged?.combo ?? 0;
  state.elapsed = staged?.elapsed ?? 0;
  state.cargo = staged?.cargo ?? (state.mission.id === 'harbour-rescue' ? 'crate' : null);
  state.fireIntensity = state.mission.id === 'bucket-brigade' ? 1 : 0;
  state.droppingUntil = -1;
  state.result = null;
  state.particles = new ParticleField();
  state.particles.primeAmbient(state.fireIntensity > 0);
  state.mode = 'flying';
  if (!staged) say(state.mission.title + ' — ' + state.mission.subtitle, 4);
}

function currentObjective() {
  return state.mission.objectives[state.objectiveIndex] ?? null;
}

function completeObjective(objective) {
  const chained = state.elapsed - state.lastObjectiveAt < 28;
  state.combo = chained ? state.combo + 1 : 1;
  state.lastObjectiveAt = state.elapsed;
  const gained = objectiveScore(objective, state.plane, state.combo);
  state.score += gained;
  state.particles.emitConfetti(objective.x, objective.y, objective.z);
  state.objectiveIndex += 1;
  if (state.objectiveIndex >= state.mission.objectives.length) {
    finishSortie(true, 'SORTIE COMPLETE', 'Every objective flown. The island salutes you, pilot.');
  } else {
    say(`✓ ${objective.label.split('·')[0].trim()}  +${gained}` + (state.combo > 1 ? `  · combo ×${state.combo}` : ''), 3.4);
  }
}

function finishSortie(success, headline, detail) {
  if (success) {
    const parBonus = Math.max(0, Math.round((state.mission.parSeconds - state.elapsed) * 8));
    state.score += parBonus + Math.round(state.plane.hull * 4);
    sound.fanfare();
    state.particles.emitConfetti(state.plane.x, state.plane.y + 8, state.plane.z);
  }
  const mm = String(Math.floor(state.elapsed / 60)).padStart(2, '0');
  const ss = String(Math.floor(state.elapsed % 60)).padStart(2, '0');
  state.result = {
    success, headline, detail,
    score: state.score,
    medal: success ? medalFor(state.score, state.mission) : null,
    timeText: `${mm}:${ss}`,
    hull: state.plane.hull, fuel: state.plane.fuel,
  };
  state.mode = 'ended';
}

function dropCargo() {
  const objective = currentObjective();
  const plane = state.plane;
  if (!state.cargo) { say('Nothing aboard to drop — ' + (objective?.kind === 'scoop' ? 'skim the lake first' : 'fly the objective'), 2.6); sound.warning(); return; }
  if (state.cargo === 'bucket') {
    state.droppingUntil = state.time + 1.5;
    sound.waterDrop();
    const dist = Math.hypot(plane.x - PLACES.fireSite.x, plane.z - PLACES.fireSite.z);
    state.cargo = null;
    if (objective?.kind === 'douse' && dist < objective.radius + 90 && plane.y < 560) {
      state.fireIntensity = Math.max(0, state.fireIntensity - 0.34);
      say(state.fireIntensity <= 0.02 ? 'Fire out! Pinefall breathes again' : 'Direct hit — the fire shrinks', 3.6);
      completeObjective(objective);
    } else {
      say('Water away — but the fire is elsewhere', 2.8);
    }
    return;
  }
  if (state.cargo === 'crate') {
    sound.crateDrop();
    const dist = Math.hypot(plane.x - (-1960), plane.z - 120);
    if (objective?.kind === 'crate' && dist < objective.radius + 70 && plane.y < 420) {
      state.cargo = null;
      say('Crate on deck! The rescue boat crew cheers', 3.6);
      completeObjective(objective);
    } else {
      say('Crate away — the boat re-rigs another for you', 3);
      state.score = Math.max(0, state.score - 250);
    }
  }
}

function checkObjective(dt) {
  const objective = currentObjective();
  if (!objective || state.mode !== 'flying') return;
  const plane = state.plane;
  const dist3 = Math.hypot(plane.x - objective.x, plane.y - objective.y, plane.z - objective.z);
  if ((objective.kind === 'ring' || objective.kind === 'gate') && dist3 < objective.radius) {
    sound.ringChime(state.combo);
    completeObjective(objective);
  } else if (objective.kind === 'scoop') {
    const dist2 = Math.hypot(plane.x - objective.x, plane.z - objective.z);
    if (dist2 < objective.radius && plane.y < PLACES.lake.y + 46 && plane.speed > 34) {
      state.cargo = 'bucket';
      sound.scoopSplash();
      state.particles.emitSpray(plane.x, PLACES.lake.y + 4, plane.z, 2.2);
      say('Bucket full — now drown the Pinefall fire', 3.4);
      completeObjective(objective);
    }
  } else if (objective.kind === 'land') {
    if (plane.onGround && plane.speed < 26 && Math.abs(plane.z - PLACES.runway.z) < 60 && Math.abs(plane.x - PLACES.runway.x) < 560) {
      completeObjective(objective);
    }
  }
  void dt;
}

function handleFlightEvents(events) {
  const plane = state.plane;
  for (const event of events) {
    if (event === 'stall-start') { say('⚠ STALL — nose down, throttle up', 2.4); }
    else if (event === 'fuel-empty') { say('Tanks dry — glide her home, pilot', 4); sound.warning(); }
    else if (event.startsWith('landing-')) {
      const grade = event.slice('landing-'.length);
      sound.touchdown(grade === 'hard');
      state.particles.emitSpray(plane.x, plane.y - 2, plane.z, 0.8);
      if (grade === 'greased') { state.score += 650; say('GREASED IT · touchdown bonus +650', 3.6); }
      else if (grade === 'firm') { state.score += 320; say('Firm arrival · +320', 3); }
      else say('Hard arrival — the gear complains', 3);
    } else if (event === 'field-landing') {
      sound.touchdown(true);
      say('Field landing — rough, but you walked away', 3.6);
    } else if (event === 'splash') {
      sound.scoopSplash();
      state.particles.emitSpray(plane.x, 3, plane.z, 2.6);
      if (plane.hull <= 0) finishSortie(false, 'DITCHED AT SEA', 'The Emberwing settles into the swell. The harbour launch is already coming.');
      else say('You kissed the sea — climb, climb!', 3);
    } else if (event === 'crash') {
      sound.crashThud();
      state.particles.emitSparks(plane.x, plane.y, plane.z);
      if (plane.hull <= 0) finishSortie(false, 'AIRFRAME LOST', 'A hard lesson from the island. R to fly the sortie again.');
      else say('Heavy impact — hull damaged', 3.4);
    }
  }
  if (plane.hull <= 0 && state.mode === 'flying') {
    finishSortie(false, 'AIRFRAME LOST', 'Too much island, not enough sky. R to try again.');
  }
}

// ---- Cameras ----------------------------------------------------------------
function basisFromYawPitchRoll(yaw, pitch, roll) {
  const fwd = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  const right0 = [Math.cos(yaw), 0, Math.sin(yaw)];
  const up0 = [
    right0[1] * fwd[2] - right0[2] * fwd[1],
    right0[2] * fwd[0] - right0[0] * fwd[2],
    right0[0] * fwd[1] - right0[1] * fwd[0],
  ];
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const right = right0.map((v, i) => v * cr + up0[i] * sr);
  const up = up0.map((v, i) => v * cr - right0[i] * sr);
  return { fwd, right, up };
}

function applyCamera(dt) {
  const plane = state.plane;
  if (state.mode === 'title') {
    // Slow cinematic orbit over Port Ember toward the volcano.
    const a = state.time * 0.045;
    const cx = -520, cz = 60;
    plane.x = cx + Math.cos(a) * 880;
    plane.z = cz + Math.sin(a) * 880;
    plane.y = 430 + Math.sin(state.time * 0.3) * 26;
    plane.heading = Math.atan2(-Math.sin(a), -Math.cos(a)) + Math.PI;
    plane.pitch = 0.02; plane.roll = -0.32;
    updateBasis(plane);
    const eye = [plane.x - plane.fx * 21, plane.y + 5.6, plane.z - plane.fz * 21];
    const basis = basisFromYawPitchRoll(plane.heading, -0.055, plane.roll * 0.5);
    renderer.setCamera(eye, basis.fwd, basis.right, basis.up);
    return;
  }
  if (state.camera === 'cockpit') {
    const eye = [
      plane.x + plane.ux * 1.5 + plane.fx * 2.4,
      plane.y + plane.uy * 1.5 + plane.fy * 2.4,
      plane.z + plane.uz * 1.5 + plane.fz * 2.4,
    ];
    renderer.setCamera(eye, [plane.fx, plane.fy, plane.fz], [plane.rx, plane.ry, plane.rz], [plane.ux, plane.uy, plane.uz]);
  } else if (state.camera === 'orbit') {
    state.orbitYaw += dt * 0.16 + (input.mouseSteer.active ? input.mouseSteer.x * dt * 1.6 : 0);
    const dist = 36;
    const eye = [
      plane.x + Math.sin(state.orbitYaw) * dist,
      plane.y + 9,
      plane.z - Math.cos(state.orbitYaw) * dist,
    ];
    const yaw = Math.atan2(plane.x - eye[0], -(plane.z - eye[2]));
    const basis = basisFromYawPitchRoll(yaw, -0.16, 0);
    renderer.setCamera(eye, basis.fwd, basis.right, basis.up);
  } else {
    // Chase: tucked behind and above, banking at half the plane's roll so
    // the horizon leans but never spins away from the pilot.
    const back = 23;
    const eye = [
      plane.x - plane.fx * back + plane.ux * 2.2,
      plane.y - plane.fy * back + 3.9,
      plane.z - plane.fz * back + plane.uz * 2.2,
    ];
    const groundClear = heightAt(eye[0], eye[2]) + 7;
    if (eye[1] < groundClear) eye[1] = groundClear;
    const basis = basisFromYawPitchRoll(plane.heading, plane.pitch * 0.5 - 0.038, plane.roll * 0.52);
    renderer.setCamera(eye, basis.fwd, basis.right, basis.up);
  }
}

// ---- Input handling ---------------------------------------------------------
function handleKeys() {
  if (input.anyInput) sound.ensureStarted();
  for (let i = 1; i <= 5; i++) {
    if (input.pressed(String(i))) {
      sound.uiClick();
      if (state.mode === 'title') state.missionIndex = i - 1;
      else startMission(i - 1);
    }
  }
  if (input.pressed('m')) { sound.setMuted(!sound.muted); say(sound.muted ? 'Sound off' : 'Sound on', 1.6); }
  if (input.pressed('h')) {
    state.mode = state.mode === 'help' ? (state.plane && state.result ? 'ended' : state.plane ? 'flying' : 'title') : 'help';
    sound.uiClick();
  }
  if (state.mode === 'title' && input.pressed('enter')) { sound.uiClick(); startMission(state.missionIndex); }
  else if (state.mode === 'ended' && input.pressed('enter')) {
    sound.uiClick();
    startMission((state.missionIndex + 1) % MISSIONS.length);
  } else if (state.mode === 'help' && input.pressed('enter')) state.mode = state.plane ? 'flying' : 'title';

  if (state.mode === 'flying' || state.mode === 'paused') {
    if (input.pressed('p')) state.mode = state.mode === 'paused' ? 'flying' : 'paused';
    if (input.pressed('r')) { sound.uiClick(); startMission(state.missionIndex); }
  }
  if (state.mode !== 'flying') { input.clearTaps(); return; }
  if (input.pressed('c')) {
    state.camera = state.camera === 'chase' ? 'cockpit' : state.camera === 'cockpit' ? 'orbit' : 'chase';
    say(state.camera === 'cockpit' ? 'Cockpit view' : state.camera === 'orbit' ? 'Orbit view — drag to swing' : 'Chase view', 1.8);
    sound.uiClick();
  }
  if (input.pressed('g')) {
    state.plane.gearDown = !state.plane.gearDown;
    sound.gearClunk();
    say(state.plane.gearDown ? 'Gear down and locked' : 'Gear up', 1.8);
  }
  if (input.pressed('f')) {
    state.plane.flaps = (state.plane.flaps + 1) % 3;
    sound.gearClunk();
    say('Flaps ' + state.plane.flaps, 1.6);
  }
  if (input.pressed(' ')) dropCargo();
  input.clearTaps();
}

// ---- Staged screenshot scenes (real renders of this same code) --------------
function stageShot(n) {
  state.shot = n;
  if (n === 1) {
    startMission(0, { x: -205, y: 408, z: 1015, headingDeg: 307, pitchDeg: 2, rollDeg: -11, speed: 60, throttle: 0.74, objectiveIndex: 0, score: 2450, combo: 3, elapsed: 42 });
    state.camera = 'chase';
    say('Thread the ember ring over Port Ember', 30);
  } else if (n === 2) {
    startMission(4, { x: -625, y: 98, z: 1460, headingDeg: 90, pitchDeg: -5, rollDeg: 2, speed: 53, throttle: 0.42, gearDown: true, flaps: 2, objectiveIndex: 2, score: 1980, combo: 2, elapsed: 64 });
    state.camera = 'cockpit';
    say('Final 09 — two red, two white: on the glidepath', 30);
  } else if (n === 3) {
    startMission(1, { x: 465, y: 498, z: -595, headingDeg: 58, pitchDeg: -5, rollDeg: 10, speed: 59, throttle: 0.7, objectiveIndex: 1, score: 3120, combo: 2, elapsed: 96, cargo: 'bucket' });
    state.camera = 'chase';
    state.droppingUntil = state.time + 30;
    say('Water away — drown the Pinefall fire', 30);
    // Pre-fill the falling water curtain so the first frame already pours.
    for (let i = 0; i < 10; i++) {
      state.particles.emitWaterDrop(state.plane, 0.1);
      state.particles.step(0.13);
      state.plane.x += state.plane.fx * 6.5;
      state.plane.z += state.plane.fz * 6.5;
      state.plane.y -= 1.8;
    }
  } else if (n === 4) {
    startMission(3, { x: -415, y: 302, z: 1095, headingDeg: 336, pitchDeg: 1, rollDeg: -14, speed: 59, throttle: 0.72, objectiveIndex: 0, score: 2760, combo: 4, elapsed: 51, cargo: 'crate' });
    state.camera = 'chase';
    say('Night run — crate for the rescue boat', 30);
  }
}

// ---- Main loop ---------------------------------------------------------------
function frame(nowMs) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - (frame.last ?? nowMs)) / 1000));
  frame.last = nowMs;
  state.time += dt;
  handleKeys();

  if (!state.plane) {
    state.plane = makePlane({ x: -520, y: 430, z: 940, heading: 0, speed: 62, throttle: 0.7 });
    state.particles.primeAmbient(false);
  }

  if (state.mode === 'flying') {
    state.elapsed += dt;
    const controls = state.shot ? { pitchIn: 0, rollIn: 0, throttleIn: 0, brake: false } : input.flightControls();
    // Staged scenes hold their bank for the camera.
    if (state.shot === 1) controls.rollIn = -0.24;
    if (state.shot === 3) controls.rollIn = 0.2;
    if (state.shot === 4) controls.rollIn = -0.3;
    const events = stepFlight(state.plane, controls, dt);
    handleFlightEvents(events);
    checkObjective(dt);
    const plane = state.plane;
    const vortex = clamp(Math.abs(plane.roll) * clamp(plane.gLoad - 1, 0, 1.4), 0, 1);
    state.particles.emitTrail(plane, dt, vortex);
    if (state.time < state.droppingUntil) state.particles.emitWaterDrop(plane, dt);
    sound.updateFlight(plane, dt, true);
  } else {
    sound.updateFlight(state.plane, dt, false);
    state.plane.propAngle += dt * 26;
  }

  state.particles.emitVolcano(dt);
  state.particles.emitFire(dt, state.fireIntensity);
  state.particles.step(dt);

  applyCamera(dt);
  const palette = PALETTES[state.mode === 'title' ? 'golden' : state.mission.timeOfDay];
  drawScene(renderer, {
    palette,
    time: state.time,
    plane: state.plane,
    cargo: state.cargo,
    objective: state.mode === 'title' ? null : currentObjective(),
    particles: state.particles,
    fireIntensity: state.fireIntensity,
    showPlane: state.camera !== 'cockpit' || state.mode === 'title',
  });

  if (state.mode === 'title') {
    drawTitle(renderer.ctx, W, H, MISSIONS, state.missionIndex, state.time);
  } else {
    if (state.camera === 'cockpit') drawCockpit(renderer.ctx, W, H, state.plane, state);
    drawHud(renderer.ctx, W, H, {
      plane: state.plane, mission: state.mission, objective: currentObjective(),
      objectiveIndex: state.objectiveIndex, score: state.score, combo: state.combo,
      elapsed: state.elapsed, cargo: state.cargo, time: state.time,
      message: state.message, messageUntil: state.messageUntil,
      cameraLabel: state.camera.toUpperCase() + ' CAM · C',
      cockpit: state.camera === 'cockpit',
    });
    if (state.mode === 'paused') drawPaused(renderer.ctx, W, H);
    if (state.mode === 'ended' && state.result) drawSortieEnd(renderer.ctx, W, H, state.result);
  }
  if (state.mode === 'help') drawHelp(renderer.ctx, W, H);

  const boot = document.getElementById('boot');
  if (boot) boot.remove();
}

const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) stageShot(clamp(parseInt(shotParam, 10) || 1, 1, 4));
requestAnimationFrame(frame);
