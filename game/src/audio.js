// WebAudio soundscape, all synthesized: a puttering engine whose pitch
// follows airspeed, wind rush, ring chimes, a hull thud and the victory
// fanfare. Starts on the first user gesture; M or the speaker button mutes.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(ctx.destination);

    // Engine: sawtooth through a low-pass, pitch set per frame.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 82;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(engineFilter).connect(this.engineGain).connect(this.master);
    this.engineOsc.start();

    // Wind: looping filtered noise.
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const wind = ctx.createBufferSource();
    wind.buffer = noiseBuffer;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 640;
    windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(windFilter).connect(this.windGain).connect(this.master);
    wind.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.85;
  }

  // Called every frame while flying.
  updateFlight(speed, boost, engineOut) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = engineOut ? 0 : 62 + speed * 1.15 + (boost ? 26 : 0);
    this.engineOsc.frequency.setTargetAtTime(Math.max(rpm, 30), t, 0.08);
    this.engineGain.gain.setTargetAtTime(engineOut ? 0 : 0.055, t, 0.1);
    this.windGain.gain.setTargetAtTime(0.012 + Math.max(0, speed - 40) * 0.0011, t, 0.15);
  }

  stopFlight() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0, t, 0.2);
    this.windGain.gain.setTargetAtTime(0, t, 0.3);
  }

  tone(freq, start, duration, type = 'sine', volume = 0.16) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    const t0 = ctx.currentTime + start;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }

  ring(perfect) {
    const base = perfect ? [880, 1174.7, 1568, 2093] : [784, 1046.5, 1318.5];
    base.forEach((freq, i) => this.tone(freq, i * 0.07, 0.5, 'triangle', 0.17));
  }

  thud() {
    this.tone(68, 0, 0.42, 'sine', 0.34);
    this.tone(46, 0.02, 0.5, 'triangle', 0.26);
  }

  sputter() {
    for (let i = 0; i < 5; i++) this.tone(120 - i * 14, i * 0.13, 0.1, 'sawtooth', 0.07);
  }

  fanfare() {
    [523.3, 659.3, 784, 1046.5, 784, 1046.5, 1318.5].forEach((freq, i) =>
      this.tone(freq, i * 0.13, 0.55, 'triangle', 0.18),
    );
  }

  sadTrombone() {
    [392, 370, 349.2, 311.1].forEach((freq, i) => this.tone(freq, i * 0.24, 0.42, 'triangle', 0.15));
  }
}
