// Web Audio API retro 1984 chiptune synthesizer (zero-dependency).

class RetroAudio {
  constructor() {
    this.muted = false;
    this.ctx = null;
    this.noiseBuffer = null;
  }

  _ensureContext() {
    if (this.muted) return null;
    try {
      if (!this.ctx) {
        const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state !== 'running') {
        return null;
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  _getNoiseBuffer(ctx) {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 1.0);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  _tone(type, freqStart, freqEnd, duration, volume = 0.14, delay = 0) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const t1 = t0 + duration;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t1);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + Math.min(0.012, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t1 + 0.02);
  }

  _noise(duration, filterType, freqStart, freqEnd, volume = 0.15, delay = 0, q = 1) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const t1 = t0 + duration;
    const src = ctx.createBufferSource();
    src.buffer = this._getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, t0);
    filter.frequency.setValueAtTime(Math.max(60, freqStart), t0);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, freqEnd), t1);
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + Math.min(0.015, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t0);
    src.stop(t1 + 0.03);
  }

  unlock() {
    try {
      const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
      if (!AC) return;
      if (!this.ctx) {
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      // No-op when Web Audio is unavailable.
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (!this.muted) {
      this.unlock();
      this.playUiClick();
    }
    return this.muted;
  }

  playBeep(high = false) {
    const freq = high ? 880 : 440;
    this._tone('square', freq, freq, high ? 0.16 : 0.1, 0.1);
  }

  playPistol() {
    // Crisp starting pistol crack + low thump + brief echo tail
    this._noise(0.18, 'bandpass', 2200, 320, 0.34, 0, 0.7);
    this._tone('triangle', 220, 48, 0.11, 0.26, 0);
    this._noise(0.14, 'lowpass', 950, 220, 0.12, 0.06, 0.8);
  }

  playStep(pitch = 1) {
    const p = Math.max(0.6, Math.min(1.6, pitch));
    this._noise(0.045, 'bandpass', 520 * p, 240 * p, 0.08, 0, 1.4);
    this._tone('triangle', 120 * p, 68 * p, 0.035, 0.05, 0);
  }

  playJump() {
    this._tone('square', 220, 560, 0.11, 0.1);
    this._tone('triangle', 160, 390, 0.14, 0.09, 0.02);
  }

  playHurdleClear() {
    this._tone('square', 523.25, 659.25, 0.07, 0.09, 0);
    this._tone('square', 659.25, 1046.5, 0.09, 0.08, 0.055);
  }

  playHurdleHit() {
    this._noise(0.14, 'bandpass', 1400, 350, 0.22, 0, 2.2);
    this._tone('sawtooth', 190, 62, 0.16, 0.16, 0);
    this._tone('square', 420, 110, 0.08, 0.08, 0.01);
  }

  playFoul() {
    // Classic arcade double buzzer
    this._tone('sawtooth', 155, 148, 0.18, 0.14, 0);
    this._tone('square', 110, 105, 0.18, 0.1, 0);
    this._tone('sawtooth', 140, 128, 0.26, 0.15, 0.21);
    this._tone('square', 98, 88, 0.26, 0.1, 0.21);
  }

  playThrow() {
    this._noise(0.22, 'bandpass', 420, 1900, 0.14, 0, 1.8);
    this._tone('triangle', 260, 740, 0.18, 0.11, 0.01);
  }

  playLand() {
    this._noise(0.2, 'lowpass', 700, 160, 0.22, 0, 0.9);
    this._tone('triangle', 140, 44, 0.14, 0.16, 0);
  }

  playCrowdCheer() {
    // Layered crowd swell, bright whistles, and a short victory fanfare.
    this._noise(1.35, 'bandpass', 650, 1750, 0.2, 0, 0.55);
    this._noise(1.15, 'bandpass', 1900, 1250, 0.14, 0.12, 0.8);
    this._tone('triangle', 880, 1320, 0.72, 0.045, 0.08);
    this._tone('square', 523.25, 523.25, 0.2, 0.055, 0.06);
    this._tone('square', 659.25, 659.25, 0.2, 0.055, 0.16);
    this._tone('square', 783.99, 783.99, 0.28, 0.06, 0.27);
    this._tone('triangle', 1046.5, 1046.5, 0.42, 0.05, 0.4);
  }

  playRecord() {
    // Sparkling 1984 Olympic fanfare arpeggio
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5];
    const times = [0, 0.075, 0.15, 0.225, 0.34, 0.42, 0.5];
    const durs = [0.09, 0.09, 0.09, 0.12, 0.09, 0.09, 0.32];
    for (let i = 0; i < notes.length; i++) {
      this._tone('square', notes[i], notes[i], durs[i], 0.1, times[i]);
      this._tone('triangle', notes[i] * 0.5, notes[i] * 0.5, durs[i], 0.06, times[i]);
    }
    this._noise(0.85, 'bandpass', 1100, 1700, 0.1, 0.1, 0.7);
  }

  playFinish() {
    const notes = [392.0, 523.25, 659.25, 783.99];
    for (let i = 0; i < notes.length; i++) {
      this._tone('square', notes[i], notes[i], i === 3 ? 0.26 : 0.08, 0.1, i * 0.08);
    }
  }

  playUiClick() {
    this._tone('square', 660, 880, 0.045, 0.07, 0);
  }
}

export const audio = new RetroAudio();
