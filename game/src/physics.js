// physics.js — a forgiving arcade flight model with real consequences:
// throttle and drag set speed, bank turns the nose, pitch trades speed for
// height, slow flight stalls, gear and flaps change the approach, and the
// ground judges every touchdown.

import { clamp, groundHeightAt, heightAt, isOverRunway, PLACES } from './world.js';

export const STALL_SPEED = 30;      // m/s, flaps up
export const MAX_SPEED = 118;

export function makePlane(start) {
  return {
    x: start.x, y: start.y, z: start.z,
    heading: start.heading ?? 0,          // radians, 0 = north, clockwise
    pitch: start.pitch ?? 0,              // radians, positive = nose up
    roll: start.roll ?? 0,                // radians, positive = banked right
    speed: start.speed ?? 58,             // m/s along the nose
    throttle: start.throttle ?? 0.62,
    vy: 0, vx: 0, vz: 0,
    fx: 0, fy: 0, fz: -1, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0,
    gearDown: start.gearDown ?? false,
    flaps: start.flaps ?? 0,              // 0, 1 or 2 notches
    fuel: 100, hull: 100,
    stalled: false, onGround: false, propAngle: 0, gLoad: 1,
  };
}

// Rebuild the plane's forward/right/up basis from heading, pitch and roll.
export function updateBasis(p) {
  const ch = Math.cos(p.heading), sh = Math.sin(p.heading);
  const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch);
  p.fx = sh * cp; p.fy = sp; p.fz = -ch * cp;
  // Right vector before roll, then roll it around the forward axis.
  const r0x = ch, r0y = 0, r0z = sh;
  const u0x = -sh * sp, u0y = cp, u0z = ch * sp;
  const cr = Math.cos(p.roll), sr = Math.sin(p.roll);
  p.rx = r0x * cr + u0x * sr; p.ry = r0y * cr + u0y * sr; p.rz = r0z * cr + u0z * sr;
  p.ux = u0x * cr - r0x * sr; p.uy = u0y * cr - r0y * sr; p.uz = u0z * cr - r0z * sr;
}

export function stallSpeedOf(p) {
  return STALL_SPEED - p.flaps * 3.4;
}

// One simulation step. controls: {pitchIn, rollIn, throttleIn, brake} in -1..1.
// Returns events the caller turns into sound, score and messages.
export function stepFlight(p, controls, dt) {
  const events = [];
  p.throttle = clamp(p.throttle + controls.throttleIn * dt * 0.55, 0, 1);

  // Attitude: pitch and roll chase the pilot's input, faster with airspeed.
  const authority = clamp(p.speed / 52, 0.35, 1.25);
  const targetRoll = controls.rollIn * 1.13;                       // up to ~65 degrees
  p.roll += clamp(targetRoll - p.roll, -2.4 * dt, 2.4 * dt) * authority;
  if (Math.abs(controls.rollIn) < 0.05) p.roll *= Math.max(0, 1 - 0.55 * dt); // gentle self-level
  p.pitch = clamp(p.pitch + controls.pitchIn * 0.62 * authority * dt, -0.72, 0.62);
  if (Math.abs(controls.pitchIn) < 0.05) p.pitch *= Math.max(0, 1 - 0.35 * dt);

  // Bank turns the aeroplane; a touch of rudder keeps the nose honest.
  const turnRate = (9.81 * Math.tan(clamp(p.roll, -1.1, 1.1))) / Math.max(p.speed, 24);
  p.heading += turnRate * dt;
  p.gLoad = 1 / Math.max(Math.cos(p.roll), 0.42);

  // Energy: engine thrust against drag, gravity along the flight path.
  const drag = 0.00042 * p.speed * p.speed
    + (p.gearDown ? 1.55 : 0) + p.flaps * 0.85
    + Math.abs(p.roll) * 0.55;
  const thrust = p.throttle * 13.5;
  p.speed += (thrust - drag - Math.sin(p.pitch) * 9.81) * dt;
  if (controls.brake && p.onGround) p.speed -= 16 * dt;
  p.speed = clamp(p.speed, 0, MAX_SPEED);

  // Stall: below the wing's speed the nose drops and lift fades.
  const wasStalled = p.stalled;
  p.stalled = p.speed < stallSpeedOf(p) && !p.onGround;
  if (p.stalled) {
    p.pitch = Math.max(p.pitch - 0.85 * dt, -0.5);
    if (!wasStalled) events.push('stall-start');
  }

  updateBasis(p);
  const liftSink = p.stalled ? -9.5 : p.speed < 40 ? -(40 - p.speed) * 0.16 : 0;
  p.vx = p.fx * p.speed; p.vz = p.fz * p.speed;
  p.vy = p.fy * p.speed + liftSink;
  p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
  p.propAngle += dt * (14 + p.throttle * 90);

  // Fuel burns with throttle; an empty tank is a glider with opinions.
  p.fuel = Math.max(0, p.fuel - dt * (0.16 + p.throttle * 0.5));
  if (p.fuel <= 0 && p.throttle > 0) { p.throttle = 0; events.push('fuel-empty'); }

  // Ground contact: runway and gentle means landing, anything else is judged.
  const ground = groundHeightAt(p.x, p.z);
  const clearance = p.y - ground;
  p.onGround = false;
  if (clearance <= 2.1) {
    const overRunway = isOverRunway(p.x, p.z);
    const terrain = heightAt(p.x, p.z);
    const sinkRate = -p.vy;
    if (terrain <= 0.5 && !overRunway) {
      events.push('splash');
      p.y = Math.max(p.y, 1.2); p.speed *= 0.4; p.hull -= 34;
    } else if (overRunway && p.gearDown && sinkRate < 7.5 && Math.abs(p.roll) < 0.34 && p.speed < 86) {
      if (p.vy < -1.2) events.push(sinkRate < 2.2 ? 'landing-greased' : sinkRate < 4.6 ? 'landing-firm' : 'landing-hard');
      p.y = ground + 2.1; p.onGround = true;
      p.pitch *= Math.max(0, 1 - 3 * dt); p.roll *= Math.max(0, 1 - 3 * dt);
      if (p.speed > 4 && p.throttle < 0.2) p.speed = Math.max(0, p.speed - 3.2 * dt);
    } else if (!overRunway && p.gearDown && sinkRate < 4.2 && Math.abs(p.roll) < 0.3 && p.speed < 52 && terrain > 4) {
      events.push('field-landing');
      p.y = ground + 2.1; p.onGround = true; p.hull -= 9;
      p.speed = Math.max(0, p.speed - 14 * dt);
    } else {
      events.push('crash');
      p.hull -= sinkRate > 12 || p.speed > 70 ? 100 : 46;
      p.y = ground + 2.1; p.speed *= 0.25; p.onGround = true;
    }
  }
  // Soft world edge: a friendly headwind turns you back toward the island.
  const r = Math.hypot(p.x, p.z);
  if (r > 4200) {
    const home = Math.atan2(-p.x, p.z);
    let diff = home - p.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    p.heading += clamp(diff, -0.5, 0.5) * dt * 0.8;
    events.push('edge-turn');
  }
  p.y = Math.min(p.y, 1500);
  return events;
}

export function headingDegrees(p) {
  const deg = (p.heading * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function altitudeFeet(p) { return Math.max(0, p.y * 3.28084); }
export function speedKnots(p) { return p.speed * 1.94384; }
export function verticalFpm(p) { return p.vy * 196.85; }

export function distanceTo(p, x, z) {
  return Math.hypot(p.x - x, p.z - z);
}

export { PLACES };
