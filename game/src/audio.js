// audio.js — every sound is synthesised with WebAudio: radial engine, wind,
// ring chimes, stall horn, splashes and the mission-complete fanfare.
// No audio files, no network; the context starts on the first pilot input.

export class SoundDeck {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.alarmClock = 0;
  }

  ensureStarted() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420; filter.Q.value = 2.2;
    this.engineFilter = filter;
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    filter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc = [];
    for (const detune of [0, 7, -11]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth'; osc.frequency.value = 62; osc.detune.value = detune;
      osc.connect(filter); osc.start();
      this.engineOsc.push(osc);
    }
    // Wind: looped filtered noise, gain follows airspeed.
    const noise = this._noiseSource();
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 760; windFilter.Q.value = 0.55;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    noise.connect(windFilter); windFilter.connect(this.windGain); this.windGain.connect(this.master);
    noise.start();
  }

  _noiseSource() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const white = Math.random() * 2 - 1; last = last * 0.72 + white * 0.28; data[i] = last * 1.7; }
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true;
    return src;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.9;
  }

  // Continuous engine and wind, called every frame while flying.
  updateFlight(plane, dt, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 0.25 + plane.throttle * 0.95 : 0;
    const base = 44 + rpm * 86;
    for (const osc of this.engineOsc) osc.frequency.setTargetAtTime(base, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(300 + rpm * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flying ? 0.028 + plane.throttle * 0.05 : 0, t, 0.12);
    const wind = flying ? Math.min(0.11, Math.max(0, (plane.speed - 26)) * 0.0016) : 0;
    this.windGain.gain.setTargetAtTime(wind, t, 0.18);
    if (flying && plane.stalled) {
      this.alarmClock -= dt;
      if (this.alarmClock <= 0) { this.alarmClock = 0.52; this._beep(880, 0.14, 0.05, 'square'); }
    }
  }

  _beep(freq, seconds, gain, type = 'sine', when = 0, slideTo = null) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + seconds);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + seconds);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + seconds + 0.05);
  }

  _noiseBurst(seconds, gain, filterFreq, type = 'lowpass') {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const src = this._noiseSource(); src.loop = false;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + seconds);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0); src.stop(t0 + seconds + 0.05);
  }

  ringChime(combo) {
    const step = Math.min(combo, 8);
    this._beep(660 * Math.pow(1.0595, step), 0.34, 0.075, 'sine');
    this._beep(990 * Math.pow(1.0595, step), 0.42, 0.05, 'sine', 0.06);
  }

  scoopSplash() { this._noiseBurst(0.7, 0.12, 1400, 'bandpass'); }
  waterDrop() { this._noiseBurst(1.1, 0.1, 900, 'bandpass'); this._beep(520, 0.5, 0.03, 'sine', 0, 240); }
  crateDrop() { this._beep(340, 0.4, 0.05, 'triangle', 0, 180); }
  touchdown(hard) { this._noiseBurst(hard ? 0.5 : 0.28, hard ? 0.2 : 0.09, 320); if (hard) this._beep(90, 0.4, 0.12, 'sine', 0, 48); }
  crashThud() { this._noiseBurst(0.9, 0.26, 240); this._beep(64, 0.8, 0.16, 'sine', 0, 34); }
  gearClunk() { this._beep(150, 0.16, 0.07, 'square'); this._noiseBurst(0.18, 0.06, 700); }
  uiClick() { this._beep(740, 0.09, 0.04, 'triangle'); }
  warning() { this._beep(620, 0.18, 0.06, 'square'); this._beep(620, 0.18, 0.06, 'square', 0.24); }

  fanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => this._beep(n, 0.55, 0.07, 'triangle', i * 0.14));
    this._beep(1318.5, 0.9, 0.05, 'sine', 0.58);
  }
}
