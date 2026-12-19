// input.js — keyboard and mouse for Emberwing. Held keys steer, taps toggle
// systems, mouse drag banks and pitches, the wheel works the throttle.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.tapped = new Set();
    this.mouseSteer = { x: 0, y: 0, active: false };
    this.wheelThrottle = 0;
    this.anyInput = false;
    this._dragStart = null;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      this.tapped.add(k);
      this.anyInput = true;
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseSteer.active = false; });

    canvas.addEventListener('pointerdown', (e) => {
      this._dragStart = { x: e.clientX, y: e.clientY };
      this.mouseSteer.active = true;
      this.anyInput = true;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this._dragStart) return;
      const dx = (e.clientX - this._dragStart.x) / 170;
      const dy = (e.clientY - this._dragStart.y) / 170;
      this.mouseSteer.x = Math.max(-1, Math.min(1, dx));
      this.mouseSteer.y = Math.max(-1, Math.min(1, -dy));
    });
    const endDrag = () => { this._dragStart = null; this.mouseSteer.active = false; this.mouseSteer.x = 0; this.mouseSteer.y = 0; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheelThrottle += e.deltaY < 0 ? 0.09 : -0.09;
      this.anyInput = true;
    }, { passive: false });
  }

  down(...names) { return names.some((n) => this.keys.has(n)); }

  // True once per physical press; the tap is consumed by asking.
  pressed(name) {
    if (!this.tapped.has(name)) return false;
    this.tapped.delete(name);
    return true;
  }

  clearTaps() { this.tapped.clear(); }

  // Merged flight controls for physics.stepFlight.
  flightControls() {
    let pitchIn = 0, rollIn = 0, throttleIn = 0;
    if (this.down('w', 'arrowup')) pitchIn += 1;
    if (this.down('s', 'arrowdown')) pitchIn -= 1;
    if (this.down('a', 'arrowleft')) rollIn -= 1;
    if (this.down('d', 'arrowright')) rollIn += 1;
    if (this.down('shift')) throttleIn += 1;
    if (this.down('control')) throttleIn -= 1;
    if (this.mouseSteer.active) {
      rollIn += this.mouseSteer.x * 1.15;
      pitchIn += this.mouseSteer.y * 1.05;
    }
    if (this.wheelThrottle !== 0) {
      throttleIn += Math.sign(this.wheelThrottle) * 2.4;
      this.wheelThrottle *= 0.55;
      if (Math.abs(this.wheelThrottle) < 0.01) this.wheelThrottle = 0;
    }
    const clamp1 = (v) => Math.max(-1, Math.min(1, v));
    return {
      pitchIn: clamp1(pitchIn),
      rollIn: clamp1(rollIn),
      throttleIn: clamp1(throttleIn),
      brake: this.down('b'),
    };
  }
}

export const CONTROL_LINES = [
  ['W / S or ↑ / ↓', 'climb / descend'],
  ['A / D or ← / →', 'bank left / right'],
  ['Mouse drag', 'steer · wheel = throttle'],
  ['Shift / Ctrl', 'throttle up / down'],
  ['Space', 'drop water / crate'],
  ['C', 'chase · cockpit · orbit camera'],
  ['G / F / B', 'gear · flaps · brake'],
  ['1–5', 'choose mission'],
  ['P / H / M', 'pause · help · mute'],
  ['R', 'restart sortie'],
];
