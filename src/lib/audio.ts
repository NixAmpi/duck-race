const BPM = 132;
const STEP = 60 / BPM / 4;
const LOOKAHEAD = 0.18;
const SCHEDULE_MS = 60;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

// C – Am – F – G, one bar of 16 sixteenth notes each. 0 is a rest.
const CHORDS = [
  { bass: 48, melody: [72, 0, 76, 0, 79, 0, 76, 79, 0, 84, 0, 79, 76, 0, 74, 0] },
  { bass: 45, melody: [72, 0, 76, 0, 81, 0, 76, 81, 0, 84, 0, 81, 76, 0, 72, 0] },
  { bass: 41, melody: [72, 0, 77, 0, 81, 0, 77, 81, 0, 84, 0, 81, 77, 0, 76, 0] },
  { bass: 43, melody: [74, 0, 79, 0, 83, 0, 79, 83, 0, 86, 0, 83, 79, 0, 74, 0] },
] as const;
/** 0 rest, 1 root, 2 root an octave up. */
const BASS_PATTERN = [1, 0, 0, 1, 0, 0, 2, 0, 1, 0, 0, 1, 0, 2, 0, 0] as const;

export type Ambience = 'birds' | 'town' | 'crickets';

/** All sound is synthesised. One AudioContext, opened by the first user gesture. */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private ambienceBus: GainNode | null = null;

  private volume = 0.7;
  private sfxLevel = 1;
  private musicLevel = 0.8;
  private sfxOn = true;
  private musicOn = true;
  /** 1 in the final stretch: the music picks up hi-hats. */
  private intensity = 0;

  private ambience: Ambience | null = null;
  private ambienceNodes: AudioNode[] = [];
  private ambienceTimer: number | null = null;

  private playing = false;
  private timer: number | null = null;
  private step = 0;
  private nextStepAt = 0;

  unlock(): void {
    if (!this.ctx) {
      if (typeof AudioContext === 'undefined') return;
      const ctx = new AudioContext();
      const limiter = ctx.createDynamicsCompressor();
      limiter.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.connect(limiter);
      this.sfxBus = ctx.createGain();
      this.sfxBus.connect(this.master);
      this.musicBus = ctx.createGain();
      this.musicBus.connect(this.master);
      // Ambience sits under the effects switch and level.
      this.ambienceBus = ctx.createGain();
      this.ambienceBus.gain.value = 0;
      this.ambienceBus.connect(this.sfxBus);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.ctx = ctx;
      this.syncMusic();
      if (this.ambience) this.startAmbience(this.ambience);
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
  }

  configure(options: { volume: number; sfx: boolean; music: boolean; musicVolume?: number; sfxVolume?: number }): void {
    this.volume = options.volume;
    this.sfxOn = options.sfx;
    this.musicOn = options.music;
    this.musicLevel = options.musicVolume ?? 0.8;
    this.sfxLevel = options.sfxVolume ?? 1;
    this.syncMusic();
  }

  /** Final stretch on (1) or off (0). */
  setIntensity(level: number): void {
    this.intensity = level;
  }

  /** Venue background sound while a race screen is open; null stops it. */
  setAmbience(kind: Ambience | null): void {
    if (kind === this.ambience) return;
    this.stopAmbience();
    this.ambience = kind;
    if (kind) this.startAmbience(kind);
  }

  private startAmbience(kind: Ambience): void {
    const { ctx, ambienceBus, noise } = this;
    if (!ctx || !ambienceBus || !noise) return;
    // Water: looped noise through a low-pass, swelling slowly like small waves.
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = kind === 'town' ? 520 : 420;
    const swell = ctx.createGain();
    swell.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.18;
    const depth = ctx.createGain();
    depth.gain.value = 0.3;
    lfo.connect(depth).connect(swell.gain);
    source.connect(filter).connect(swell).connect(ambienceBus);
    source.start();
    lfo.start();
    this.ambienceNodes = [source, lfo];
    ambienceBus.gain.setTargetAtTime(0.22, ctx.currentTime, 0.8);

    // Occasional life on top, scheduled loosely.
    let next = ctx.currentTime + 1.5;
    this.ambienceTimer = window.setInterval(() => {
      if (!this.ctx || !this.sfxOn || this.ctx.state !== 'running' || this.ctx.currentTime < next) return;
      const t = this.ctx.currentTime + 0.05;
      if (kind === 'birds') {
        const notes = 2 + Math.floor(Math.random() * 3);
        const base = 2600 + Math.random() * 900;
        for (let i = 0; i < notes; i++) this.chirp(t + i * 0.13, base * (1 + i * 0.04), 0.09);
        next = t + 2.5 + Math.random() * 4;
      } else if (kind === 'crickets') {
        for (let i = 0; i < 4; i++) this.chirp(t + i * 0.055, 4300, 0.03, 'square', 0.025);
        next = t + 0.6 + Math.random() * 1.6;
      } else {
        // A far-off bicycle bell or chime
        this.chirp(t, 1760, 0.6, 'sine', 0.05);
        this.chirp(t + 0.16, 1760, 0.5, 'sine', 0.04);
        next = t + 6 + Math.random() * 7;
      }
    }, 250);
  }

  private stopAmbience(): void {
    if (this.ambienceTimer !== null) window.clearInterval(this.ambienceTimer);
    this.ambienceTimer = null;
    const nodes = this.ambienceNodes;
    this.ambienceNodes = [];
    if (this.ctx && this.ambienceBus) {
      this.ambienceBus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
      const stopAt = this.ctx.currentTime + 1.5;
      for (const n of nodes) (n as AudioScheduledSourceNode).stop(stopAt);
    }
  }

  private chirp(at: number, frequency: number, length: number, type: OscillatorType = 'sine', level = 0.06): void {
    if (!this.ctx || !this.ambienceBus) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, at);
    if (type === 'sine' && length < 0.2) osc.frequency.exponentialRampToValueAtTime(frequency * 1.35, at + length);
    envelope(gain.gain, at, level, 0.006, length);
    osc.connect(gain).connect(this.ambienceBus);
    osc.start(at);
    osc.stop(at + length + 0.05);
  }

  /** The race screen calls this: true only while ducks are racing. */
  setMusicPlaying(playing: boolean): void {
    this.playing = playing;
    this.syncMusic();
  }

  /** Start the next music from bar one. */
  rewindMusic(): void {
    this.step = 0;
  }

  /** Two-part sawtooth quack. */
  quack(pitch = 1): void {
    const t = this.now();
    if (t === null || !this.ctx || !this.sfxBus) return;
    for (const [at, length, from, to] of [[0, 0.11, 520, 330], [0.13, 0.16, 470, 250]]) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(from * pitch, t + at);
      osc.frequency.exponentialRampToValueAtTime(to * pitch, t + at + length);
      filter.type = 'bandpass';
      filter.Q.value = 3.2;
      filter.frequency.setValueAtTime(1500 * pitch, t + at);
      filter.frequency.exponentialRampToValueAtTime(820 * pitch, t + at + length);
      envelope(gain.gain, t + at, 0.5, 0.012, length);
      osc.connect(filter).connect(gain).connect(this.sfxBus);
      osc.start(t + at);
      osc.stop(t + at + length + 0.05);
    }
  }

  /** Countdown tick. */
  tick(): void {
    this.tone('square', 660, 0, 0.12, 0.16);
    this.tone('sine', 1320, 0, 0.09, 0.14);
  }

  /** GO: chord chime with a noise burst. */
  go(): void {
    for (const midi of [72, 76, 79, 84]) this.tone('triangle', hz(midi), 0, 0.55, 0.2);
    this.burst(0.35, 'highpass', 2400, 3800, 0.22);
  }

  splash(): void {
    this.burst(0.32, 'bandpass', 1900, 480, 0.3);
  }

  /** Six-note finish fanfare. */
  fanfare(): void {
    const notes = [67, 72, 76, 79, 76, 84];
    const starts = [0, 0.13, 0.26, 0.39, 0.56, 0.69];
    notes.forEach((midi, i) => {
      const length = i === notes.length - 1 ? 0.9 : 0.2;
      this.tone('square', hz(midi), starts[i], length, 0.12);
      this.tone('triangle', hz(midi - 12), starts[i], length, 0.22);
    });
  }

  private now(): number | null {
    return this.ctx && this.ctx.state === 'running' && this.sfxOn ? this.ctx.currentTime : null;
  }

  private tone(type: OscillatorType, frequency: number, at: number, length: number, level: number): void {
    const t = this.now();
    if (t !== null && this.sfxBus) this.note(this.sfxBus, type, frequency, t + at, length, level);
  }

  private note(bus: GainNode, type: OscillatorType, frequency: number, at: number, length: number, level: number): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    envelope(gain.gain, at, level, 0.008, length);
    osc.connect(gain).connect(bus);
    osc.start(at);
    osc.stop(at + length + 0.05);
  }

  private burst(length: number, type: BiquadFilterType, from: number, to: number, level: number): void {
    const t = this.now();
    if (t === null || !this.ctx || !this.sfxBus) return;
    const source = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    source.buffer = this.noise;
    filter.type = type;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + length);
    envelope(gain.gain, t, level, 0.01, length);
    source.connect(filter).connect(gain).connect(this.sfxBus);
    source.start(t, Math.random() * 0.5);
    source.stop(t + length + 0.05);
  }

  /** Bring bus levels and the scheduler in line with the current state. */
  private syncMusic(): void {
    if (!this.ctx || !this.master || !this.sfxBus || !this.musicBus) return;
    const audible = this.playing && this.musicOn;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.volume, t, 0.02);
    this.sfxBus.gain.setTargetAtTime(this.sfxOn ? 0.8 * this.sfxLevel : 0, t, 0.02);
    this.musicBus.gain.setTargetAtTime(audible ? 0.34 * this.musicLevel : 0, t, 0.04);

    if (audible && this.timer === null) {
      this.nextStepAt = t + 0.06;
      this.timer = window.setInterval(() => this.schedule(), SCHEDULE_MS);
    } else if (!audible && this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Short filtered noise tick for the final-stretch hi-hats. */
  private hat(at: number, level: number): void {
    if (!this.ctx || !this.musicBus || !this.noise) return;
    const source = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    source.buffer = this.noise;
    filter.type = 'highpass';
    filter.frequency.value = 7000;
    envelope(gain.gain, at, level, 0.002, 0.05);
    source.connect(filter).connect(gain).connect(this.musicBus);
    source.start(at, Math.random() * 0.5);
    source.stop(at + 0.08);
  }

  private schedule(): void {
    if (!this.ctx || !this.musicBus || this.ctx.state !== 'running') return;
    // After a stall (throttled timer), skip ahead instead of bunching notes up.
    if (this.nextStepAt < this.ctx.currentTime) this.nextStepAt = this.ctx.currentTime + 0.02;
    while (this.nextStepAt < this.ctx.currentTime + LOOKAHEAD) {
      const chord = CHORDS[Math.floor(this.step / 16) % CHORDS.length];
      const i = this.step % 16;
      const bass = BASS_PATTERN[i];
      const melody = chord.melody[i];
      if (bass) {
        this.note(this.musicBus, 'triangle', hz(chord.bass + (bass === 2 ? 12 : 0)), this.nextStepAt, STEP * 1.7, 0.6);
      }
      if (melody) this.note(this.musicBus, 'square', hz(melody), this.nextStepAt, STEP * 1.2, 0.12);
      if (this.intensity > 0 && i % 2 === 0) this.hat(this.nextStepAt, i % 4 === 0 ? 0.09 : 0.05);
      this.step = (this.step + 1) % 64;
      this.nextStepAt += STEP;
    }
  }
}

function envelope(param: AudioParam, at: number, peak: number, attack: number, length: number): void {
  param.setValueAtTime(0.0001, at);
  param.exponentialRampToValueAtTime(peak, at + attack);
  param.exponentialRampToValueAtTime(0.0001, at + length);
}

export const audio = new AudioEngine();
