import { getPalette, inkOn } from '../lib/ducks';
import type { RaceEngine, RacingDuck } from '../lib/race';
import type { AccessoryId, CameraId, EnvironmentId, LabelsId, QualityId } from '../types';
import { DUCK_NOSE, applyDuckMotion, drawDuck, drawReflection, mix, type DuckPose } from './drawDuck';
import { DuckSprite } from './duckSprite';
import { getEnvironment, type Environment } from './environments';

const TAU = Math.PI * 2;
const FONT = '"Plus Jakarta Sans", system-ui, sans-serif';
const MEDALS = ['#ffd23f', '#d5e0e8', '#eab084'];
const PENNANTS = ['#ff5a36', '#ffd23f', '#ffffff', '#1b9aaa'];
const LANTERNS = ['#ff8a5c', '#ffcf6a', '#ff6f8e'];

/** Parallax and size at the far edge of the water; both reach 1 at the near edge. */
const FAR_PARALLAX = 0.7;
const FAR_SIZE = 0.64;
/** Few ducks still race on a pond of at least this many lanes, centred. */
const MIN_LANES = 5;
const MAX_PARTICLES = 400;
const MAX_WAKES = 900;
/** Sprites are built a few per frame, so a big field does not stall the countdown. */
const SPRITES_PER_FRAME = 8;
/** Above this many ducks, skip details that nearer ducks would hide anyway. */
const PACKED = 30;

/** Top of each hat in duck space, so name tags sit just above it. */
const HEADROOM: Record<AccessoryId, number> = {
  none: 82, shades: 82, flower: 88, bow: 92, headphones: 88,
  cap: 90, beanie: 100, crown: 104, party: 108, tophat: 110,
  pirate: 98, wizard: 122, cowboy: 98, ninja: 84, racer: 88, detective: 94, viking: 100, astronaut: 90,
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Stable pseudo-random value in [0, 1) for scenery placement. */
const hash = (a: number, b = 0) => {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
/** The same rgba colour with alpha 0, for gradient ends. */
const clear = (rgba: string) => rgba.replace(/[\d.]+\)$/, '0)');

export type ScenePhase = 'countdown' | 'race' | 'finish';

export interface SceneOptions {
  environment: EnvironmentId;
  reducedMotion: boolean;
  /** Small idle view of the start line for the setup screen. */
  preview?: boolean;
  quality?: QualityId;
  camera?: CameraId;
  labels?: LabelsId;
}

export interface FrameOptions {
  /** 0 → 1 across the countdown; drives the opening camera move. */
  countdown?: number;
  cinematic?: boolean;
}

type Level = Exclude<QualityId, 'auto'>;

/** What each graphics level draws. Every level shows the same race and the same information. */
const QUALITY: Record<Level, { dpr: number; bankReflection: boolean; reflectionsUpTo: number; particles: number; wakeEvery: number; fireflies: boolean; sharpness: number }> = {
  low: { dpr: 1, bankReflection: false, reflectionsUpTo: 0, particles: 0, wakeEvery: 2, fireflies: false, sharpness: 1 },
  medium: { dpr: 1.5, bankReflection: true, reflectionsUpTo: 12, particles: 120, wakeEvery: 1.4, fireflies: true, sharpness: 1 },
  high: { dpr: 2, bankReflection: true, reflectionsUpTo: PACKED, particles: 260, wakeEvery: 1, fireflies: true, sharpness: 1.12 },
  ultra: { dpr: 3, bankReflection: true, reflectionsUpTo: 60, particles: 400, wakeEvery: 1, fireflies: true, sharpness: 1.3 },
};
const LOWER: Record<Level, Level> = { ultra: 'high', high: 'medium', medium: 'low', low: 'low' };
/** Auto quality steps down when the average frame rate stays below this. */
const AUTO_MIN_FPS = 42;

interface Particle { x: number; y: number; z: number; vx: number; vz: number; life: number; max: number; size: number }
interface Wake { x: number; y: number; age: number; scale: number; power: number }
interface Light { x: number; y: number; r: number }

interface DuckView {
  duck: RacingDuck;
  y: number;
  scale: number;
  flap: number;
  tagAlpha: number;
  emit: number;
  wakeIn: number;
  celebrated: boolean;
  sprite: DuckSprite | null;
}

interface Layout {
  narrow: boolean;
  /** Scale for scenery props. */
  k: number;
  waterTop: number;
  horizon: number;
  laneTop: number;
  laneBottom: number;
  duckScale: number;
  /** Pixels per world unit at the near edge. */
  unit: number;
}

interface Paints {
  sky: CanvasGradient;
  sunGlow: CanvasGradient;
  haze: CanvasGradient;
  ground: CanvasGradient;
  water: CanvasGradient;
  waterHaze: CanvasGradient;
  vignette: CanvasGradient;
}

/** Soft warm light, drawn additively for lamps, lanterns and fireflies. */
let glowSprite: HTMLCanvasElement | null = null;
function glow(): HTMLCanvasElement {
  if (glowSprite) return glowSprite;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,230,170,.95)');
    r.addColorStop(0.25, 'rgba(255,190,110,.45)');
    r.addColorStop(1, 'rgba(255,160,80,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  }
  glowSprite = c;
  return c;
}

export class RaceScene {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly bank = document.createElement('canvas');
  private readonly bankCtx: CanvasRenderingContext2D;
  private readonly observer: ResizeObserver;
  private readonly env: Environment;
  private readonly reducedMotion: boolean;
  private readonly preview: boolean;
  private readonly length: number;
  private readonly lanes: number;
  private readonly laneOffset: number;
  private readonly views: DuckView[];
  private readonly labels = new Map<string, { text: string; width: number }>();
  private particles: Particle[] = [];
  private wakes: Wake[] = [];
  private lights: Light[] = [];

  private width = 1;
  private height = 1;
  private dpr = 1;
  private layout!: Layout;
  private paints!: Paints;

  private time = 0;
  /** Wind and sky keep moving while paused, so the scene never looks frozen solid. */
  private ambient = 0;
  private camera: number;
  private zoom: number;
  /** 0: name tags beside the ducks on the start line. 1: above their heads. */
  private tagLift = 0;
  private letterbox = 0;
  private winnerAge = 0;
  private insetTarget = 0;
  private inset = 0;
  private disposed = false;

  private readonly cameraMode: CameraId;
  private readonly labelMode: LabelsId;
  private readonly autoQuality: boolean;
  private level: Level;
  /** Pixels per world unit before the wide camera pulls back. */
  private baseUnit = 1;
  /** 1, or less while the wide camera fits the whole pack on screen. */
  private spread = 1;
  private frameTime = 1 / 60;
  private measured = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly engine: RaceEngine,
    options: SceneOptions,
  ) {
    const ctx = canvas.getContext('2d');
    const bankCtx = this.bank.getContext('2d');
    if (!ctx || !bankCtx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    this.bankCtx = bankCtx;
    this.env = getEnvironment(options.environment);
    this.reducedMotion = options.reducedMotion;
    this.preview = Boolean(options.preview);
    this.cameraMode = options.camera ?? 'cinematic';
    this.labelMode = options.labels ?? 'auto';
    const quality = options.quality ?? 'auto';
    this.autoQuality = quality === 'auto';
    this.level = quality === 'auto' ? 'high' : quality;
    // A steady camera skips the opening dolly and zoom.
    const plain = this.reducedMotion || this.cameraMode === 'steady';
    this.length = engine.duration * 250 + 500;
    this.lanes = Math.max(MIN_LANES, engine.laneCount);
    this.laneOffset = Math.floor((this.lanes - engine.laneCount) / 2);
    this.camera = this.preview ? -50 : plain ? -30 : -170;
    this.zoom = this.preview || plain ? 1 : 1.24;
    this.views = engine.ducks.map((duck) => ({
      duck, y: 0, scale: 1, flap: duck.index * 1.3, tagAlpha: 0, emit: 0,
      wakeIn: hash(duck.index) * 0.2, celebrated: false, sprite: null,
    }));
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    canvas.dataset.quality = this.level;
    this.resize();
    // Text widths change once the web font arrives.
    void document.fonts?.ready.then(() => {
      if (!this.disposed) this.labels.clear();
    });
  }

  destroy(): void {
    this.disposed = true;
    this.observer.disconnect();
  }

  /** The graphics level in use: the chosen one, or what Auto settled on. */
  get quality(): Level {
    return this.level;
  }

  private get profile() {
    return QUALITY[this.level];
  }

  /** Ducks above this count drop reflections and use fewer wing frames. */
  private get packed(): boolean {
    return this.views.length > this.profile.reflectionsUpTo;
  }

  /** Auto quality: watch the frame rate while racing and step down if it stays low. */
  private watchFrameRate(dt: number, phase: ScenePhase, paused: boolean): void {
    if (!this.autoQuality || this.preview || paused || phase === 'countdown' || dt <= 0 || dt > 0.25) return;
    this.frameTime += (dt - this.frameTime) * 0.05;
    this.measured += dt;
    if (this.measured < 2 || this.level === 'low' || 1 / this.frameTime >= AUTO_MIN_FPS) return;
    this.level = LOWER[this.level];
    this.canvas.dataset.quality = this.level;
    this.measured = 0;
    this.frameTime = 1 / 60;
    for (const v of this.views) v.sprite = null;
    this.resize();
  }

  /** Pixels on the right hidden by the standings panel; the camera centres on the rest. */
  setInset(pixels: number): void {
    this.insetTarget = pixels;
  }

  // ───────────────────────── layout ─────────────────────────

  private resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.width = w;
    this.height = h;
    this.dpr = Math.min(this.preview ? 2 : this.profile.dpr, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);

    const narrow = w < 768;
    const short = h < 500;
    let waterTop: number;
    let bottomPad: number;
    // The top holds the HUD, the bottom holds the controls: keep ducks out of both.
    if (this.preview) {
      waterTop = h * 0.47;
      bottomPad = h * 0.08;
    } else if (short) {
      waterTop = Math.max(132, h * 0.37);
      bottomPad = 62;
    } else if (narrow) {
      waterTop = Math.max(236, h * 0.3);
      bottomPad = 112;
    } else {
      waterTop = clamp(h * 0.32, 205, 320);
      bottomPad = 100;
    }
    const laneTop = waterTop + 6;
    const laneBottom = Math.max(laneTop + 60, h - bottomPad);
    const spacing = (laneBottom - laneTop) / this.lanes;
    const crowd = this.views.length > 20 ? 0.85 : 1;
    const cap = this.preview ? 1 : narrow ? 0.74 : 1.1;
    const k = this.preview ? clamp(h / 320, 0.42, 0.8) : narrow || short ? 0.72 : 1;
    this.layout = {
      narrow: narrow || this.preview,
      k,
      waterTop,
      horizon: waterTop - (this.preview ? h * 0.13 : short ? 34 : 52),
      laneTop,
      laneBottom,
      duckScale: clamp((spacing * 1.32) / 85, 0.3, cap) * crowd,
      unit: this.preview ? clamp(w / 900, 0.4, 1) : narrow ? clamp(w / 800, 0.46, 0.85) : clamp(w / 1350, 0.75, 1.25),
    };
    this.baseUnit = this.layout.unit;
    this.layout.unit = this.baseUnit * this.spread;
    for (const v of this.views) {
      v.y = this.boundary(v.duck.lane + this.laneOffset + 0.7 + v.duck.depth * 0.6);
      v.scale = this.layout.duckScale * this.sizeAt(v.y);
    }
    this.views.sort((a, b) => a.y - b.y || a.duck.index - b.duck.index);
    this.bank.width = Math.round(w * this.dpr);
    this.bank.height = Math.ceil((waterTop + 2) * this.dpr);
    this.buildPaints();
  }

  private get sun(): { x: number; y: number } {
    return { x: this.width * this.env.body.x, y: this.layout.horizon * this.env.body.y };
  }

  private buildPaints(): void {
    const { ctx, width: w, height: h, env } = this;
    const { waterTop, horizon, laneBottom, k } = this.layout;
    const sky = ctx.createLinearGradient(0, 0, 0, waterTop);
    sky.addColorStop(0, env.sky[0]);
    sky.addColorStop(0.62, env.sky[1]);
    sky.addColorStop(1, env.sky[2]);
    const { x, y } = this.sun;
    const reach = Math.max(160, w * 0.24);
    const sunGlow = ctx.createRadialGradient(x, y, env.body.r * 0.6, x, y, reach);
    sunGlow.addColorStop(0, `rgba(${env.body.glow},.85)`);
    sunGlow.addColorStop(0.18, `rgba(${env.body.glow},.4)`);
    sunGlow.addColorStop(1, `rgba(${env.body.glow},0)`);
    const haze = ctx.createLinearGradient(0, horizon - 80 * k, 0, horizon + 6);
    haze.addColorStop(0, clear(env.haze));
    haze.addColorStop(1, env.haze);
    const ground = ctx.createLinearGradient(0, horizon, 0, waterTop);
    ground.addColorStop(0, env.ground[0]);
    ground.addColorStop(1, env.ground[1]);
    const water = ctx.createLinearGradient(0, waterTop, 0, h);
    water.addColorStop(0, env.water[0]);
    water.addColorStop(0.35, env.water[1]);
    water.addColorStop(1, env.water[2]);
    const waterHaze = ctx.createLinearGradient(0, waterTop, 0, lerp(waterTop, laneBottom, 0.45));
    waterHaze.addColorStop(0, env.haze);
    waterHaze.addColorStop(1, clear(env.haze));
    const r = Math.hypot(w, h) / 2;
    const vignette = ctx.createRadialGradient(w / 2, h / 2, r * 0.6, w / 2, h / 2, r);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, env.vignette);
    this.paints = { sky, sunGlow, haze, ground, water, waterHaze, vignette };
  }

  /** Screen y of a lane boundary. Lanes grow taller towards the viewer. */
  private boundary(lane: number): number {
    const u = lane / this.lanes;
    return lerp(this.layout.laneTop, this.layout.laneBottom, u * (0.8 + 0.2 * u));
  }

  private near(y: number): number {
    return (y - this.layout.waterTop) / (this.layout.laneBottom - this.layout.waterTop);
  }

  private sizeAt(y: number): number {
    return lerp(FAR_SIZE, 1, this.near(y));
  }

  private parallaxAt(y: number): number {
    return lerp(FAR_PARALLAX, 1, this.near(y));
  }

  private get anchor(): number {
    return (this.width - this.inset) * (this.preview ? 0.62 : 0.5);
  }

  private screenX(world: number, parallax: number): number {
    return this.anchor + (world - this.camera) * this.layout.unit * parallax;
  }

  /** First and last index of items spaced `gap` world units apart that are on screen. */
  private visible(gap: number, parallax: number, margin: number): [number, number] {
    const perPixel = 1 / (this.layout.unit * parallax);
    const from = this.camera - (this.anchor + margin) * perPixel;
    const to = this.camera + (this.width - this.anchor + margin) * perPixel;
    return [Math.ceil(from / gap), Math.floor(to / gap)];
  }

  // ───────────────────────── frame ─────────────────────────

  render(dt: number, phase: ScenePhase, paused: boolean, frame: FrameOptions = {}): void {
    this.watchFrameRate(dt, phase, paused);
    const live = paused ? 0 : dt * this.engine.timeScale;
    this.time += live;
    this.ambient += dt;
    this.moveCamera(paused ? 0 : dt, phase, frame);
    this.updateDucks(live);

    const { ctx, width: w, height: h } = this;
    const { laneBottom } = this.layout;
    const zoomIn = () => {
      ctx.save();
      ctx.translate(this.anchor, laneBottom);
      ctx.scale(this.zoom, this.zoom);
      ctx.translate(-this.anchor, -laneBottom);
    };
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    zoomIn();
    this.drawSky();
    this.drawBankLayer();
    ctx.drawImage(this.bank, 0, 0, w, this.bank.height / this.dpr);
    this.drawWater();
    this.drawWakes();
    this.drawLine(0, false);
    this.drawLine(this.length, true);
    this.drawRopes();
    this.drawDucks();
    this.drawFlag();
    this.drawForeground();
    ctx.restore();

    // One colour grade over everything, so ducks, props and water share the light.
    if (this.env.grade) {
      ctx.globalCompositeOperation = this.env.grade.mode;
      ctx.fillStyle = this.env.grade.color;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    }

    zoomIn();
    this.drawLightPass();
    this.drawTags(dt);
    ctx.restore();

    ctx.fillStyle = this.paints.vignette;
    ctx.fillRect(0, 0, w, h);
    if (this.letterbox > 0.01) {
      const bar = this.letterbox * Math.min(64, h * 0.075);
      ctx.fillStyle = '#04090c';
      ctx.fillRect(0, 0, w, bar);
      ctx.fillRect(0, h - bar, w, bar);
    }
  }

  private moveCamera(dt: number, phase: ScenePhase, frame: FrameOptions): void {
    const { engine, length } = this;
    const cinematic = Boolean(frame.cinematic);
    const mode = this.cameraMode;
    const slow = engine.timeScale < 0.95;
    let target: number;
    let zoom: number;
    let spread = 1;
    if (this.preview) {
      target = -50;
      zoom = 1;
    } else if (engine.winner) {
      // Victory: hold on the winner as it glides past the line.
      target = Math.max(length + 60, Math.min(length + 160, engine.winner.renderProgress * length));
      zoom = mode === 'steady' || mode === 'wide' ? 1 : cinematic ? 1.08 : 1.04;
      this.winnerAge += dt;
    } else if (phase === 'countdown') {
      if (mode === 'steady') {
        target = -30;
        zoom = 1;
      } else {
        // Opening shot: dolly along the start line while the count runs.
        const t = smooth(clamp(frame.countdown ?? 1, 0, 1));
        target = lerp(-170, -30, t);
        zoom = lerp(1.24, 1.1, t);
      }
    } else {
      const lead = engine.leaderProgress;
      const racing = engine.ducks.filter((d) => d.finishTime === null);
      const tail = racing.length ? Math.min(...racing.map((d) => d.progress)) : lead;
      if (mode === 'leader') {
        target = lead * length - 40;
        zoom = (slow ? 1.12 : 1.06) + (cinematic ? 0.06 : 0);
      } else if (mode === 'wide') {
        // Pull back far enough to fit leader and last duck, never past half scale.
        const span = Math.max(1, (lead - tail) * length * this.baseUnit);
        const room = (this.width - this.inset) * 0.74;
        spread = clamp(room / span, 0.45, 1);
        target = ((lead + tail) / 2) * length;
        zoom = 1;
      } else if (mode === 'steady') {
        target = (0.5 * lead + 0.5 * engine.meanProgress) * length;
        zoom = 1;
      } else {
        const weight = cinematic ? 0.8 : 0.62;
        target = (weight * lead + (1 - weight) * engine.meanProgress) * length;
        // A gentle push-in down the final stretch, more during slow motion.
        const stretch = smooth(clamp((lead - 0.82) / 0.12, 0, 1));
        zoom = (slow ? 1.12 : 1 + 0.05 * stretch) + (cinematic ? 0.08 : 0);
      }
      target = Math.min(length - 10, target);
    }
    const effects = mode === 'cinematic' || mode === 'leader';
    const bars =
      !this.preview &&
      (cinematic || (effects && slow) || (engine.winner !== null && this.winnerAge < 2.4 && mode !== 'steady'));
    const lift = phase === 'countdown' || this.preview ? 0 : 1;
    if (this.reducedMotion) {
      this.camera = target;
      this.zoom = 1;
      this.tagLift = lift;
      this.letterbox = bars ? 1 : 0;
      this.inset = this.insetTarget;
      this.setSpread(spread);
      return;
    }
    const rate = phase === 'countdown' ? 9 : engine.winner ? 2.5 : mode === 'steady' || mode === 'wide' ? 3 : 5;
    this.camera += (target - this.camera) * (1 - Math.exp(-dt * rate));
    this.zoom += (zoom - this.zoom) * (1 - Math.exp(-dt * (engine.winner ? 3.5 : phase === 'countdown' ? 6 : 1.8)));
    this.tagLift += (lift - this.tagLift) * (1 - Math.exp(-dt * 3.5));
    this.letterbox += ((bars ? 1 : 0) - this.letterbox) * (1 - Math.exp(-dt * 4));
    this.inset += (this.insetTarget - this.inset) * (1 - Math.exp(-dt * 5));
    this.setSpread(this.spread + (spread - this.spread) * (1 - Math.exp(-dt * 1.5)));
  }

  private setSpread(spread: number): void {
    this.spread = spread;
    this.layout.unit = this.baseUnit * spread;
  }

  private worldX(v: DuckView): number {
    return v.duck.renderProgress * this.length;
  }

  private updateDucks(dt: number): void {
    const packed = this.packed;
    const { wakeEvery } = this.profile;
    for (const v of this.views) {
      const { duck } = v;
      v.flap += dt * (3 + 11 * Math.min(2, duck.speed));
      const perUnit = v.scale / (this.layout.unit * this.parallaxAt(v.y));
      const x = this.worldX(v);
      if (duck.surge > 1.3 && duck.progress < 1) {
        v.emit += dt * 16;
        while (v.emit > 1) {
          v.emit -= 1;
          this.splash(x - (DUCK_NOSE + 40) * perUnit, v, 1);
        }
      }
      v.wakeIn -= dt;
      if (v.wakeIn <= 0 && dt > 0) {
        v.wakeIn = (packed ? 0.32 : 0.17) * wakeEvery;
        if (duck.speed > 0.25) {
          this.wakes.push({
            x: x - (DUCK_NOSE + 8) * perUnit,
            y: v.y + 4 * v.scale,
            age: 0,
            scale: v.scale,
            power: Math.min(1.3, duck.speed),
          });
        }
      }
      if (duck.finishTime !== null && !v.celebrated) {
        v.celebrated = true;
        this.splash(x, v, 12);
      }
    }
    for (const p of this.particles) {
      p.life += dt;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.vz -= 260 * dt;
    }
    this.particles = this.particles.filter((p) => p.life < p.max && p.z > -2);
    for (const wk of this.wakes) wk.age += dt;
    this.wakes = this.wakes.filter((wk) => wk.age < 1.5);
    if (this.wakes.length > MAX_WAKES) this.wakes.splice(0, this.wakes.length - MAX_WAKES);
  }

  private splash(x: number, v: DuckView, amount: number): void {
    const max = Math.min(MAX_PARTICLES, this.profile.particles);
    for (let i = 0; i < amount && this.particles.length < max; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 24,
        y: v.y + 2,
        z: 2,
        vx: (Math.random() - 0.65) * 120,
        vz: (50 + Math.random() * 75) * v.scale,
        life: 0,
        max: 0.45 + Math.random() * 0.4,
        size: (1.6 + Math.random() * 2.8) * v.scale,
      });
    }
  }

  // ───────────────────────── sky ─────────────────────────

  private drawSky(): void {
    const { ctx, width: w, paints, env, ambient } = this;
    const { waterTop, horizon, k } = this.layout;
    ctx.fillStyle = paints.sky;
    ctx.fillRect(0, -240, w, waterTop + 240);

    if (env.stars) {
      const dim = new Path2D();
      const bright = new Path2D();
      for (let i = 0; i < 90; i++) {
        const path = Math.sin(ambient * (1 + hash(i, 3) * 2) + i) > 0.3 ? bright : dim;
        const s = hash(i, 4) < 0.15 ? 1.6 : 1;
        path.rect(hash(i, 1) * w, hash(i, 2) * horizon * 0.95, s, s);
      }
      ctx.fillStyle = 'rgba(255,255,255,.45)';
      ctx.fill(dim);
      ctx.fillStyle = 'rgba(255,255,255,.95)';
      ctx.fill(bright);
    }

    const { x, y } = this.sun;
    ctx.fillStyle = paints.sunGlow;
    ctx.fillRect(0, -240, w, waterTop + 240);
    if (env.rays) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, -240, w, waterTop + 240);
      ctx.clip();
      ctx.fillStyle = `rgba(${env.body.glow},.07)`;
      const reach = Math.max(w, waterTop) * 1.3;
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * 0.5 + (i - 3) * 0.32 + Math.sin(ambient * 0.12 + i * 1.7) * 0.05;
        const spread = 0.035 + hash(i, 9) * 0.04;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a - spread) * reach, y + Math.sin(a - spread) * reach);
        ctx.lineTo(x + Math.cos(a + spread) * reach, y + Math.sin(a + spread) * reach);
        ctx.fill();
      }
      ctx.restore();
    }
    const r = env.body.r * k;
    ctx.fillStyle = env.body.color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();

    if (env.cloud) {
      const span = w + 320;
      ctx.fillStyle = env.cloud;
      for (let i = 0; i < 6; i++) {
        const s = (0.55 + hash(i, 3) * 0.6) * k;
        const raw = hash(i, 1) * span + i * 97 + ambient * (4 + s * 5) - this.camera * 0.03;
        const cx = (((raw % span) + span) % span) - 160;
        const cy = horizon * (0.18 + hash(i, 2) * 0.5);
        ctx.beginPath();
        ctx.ellipse(cx, cy, 50 * s, 11 * s, 0, 0, TAU);
        ctx.ellipse(cx - 16 * s, cy - 8 * s, 22 * s, 13 * s, 0, 0, TAU);
        ctx.ellipse(cx + 14 * s, cy - 11 * s, 26 * s, 17 * s, 0, 0, TAU);
        ctx.fill();
      }
    }
  }

  // ───────────────────────── bank (drawn off-screen so the water can mirror it) ─────────────────────────

  private drawBankLayer(): void {
    const g = this.bankCtx;
    const { width: w, env } = this;
    const { waterTop, horizon, k } = this.layout;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, w, waterTop + 2);
    this.lights = [];

    if (env.farKind === 'skyline') this.drawSkyline(g);
    else this.drawRidge(g, 0.1, 84 * k, env.far, 1, true);
    g.fillStyle = this.paints.haze;
    g.fillRect(0, horizon - 80 * k, w, 86 * k);
    this.drawRidge(g, 0.2, 40 * k, env.near, 4, false);
    g.fillStyle = this.paints.ground;
    g.fillRect(0, horizon, w, waterTop - horizon);

    if (env.scenery === 'trees') this.drawTrees(g);
    else if (env.scenery === 'houses') this.drawHouses(g);
    else this.drawPines(g);

    // Deck along the water
    g.fillStyle = env.deck.top;
    g.fillRect(0, waterTop - 16, w, 13);
    g.fillStyle = env.deck.face;
    g.fillRect(0, waterTop - 4, w, 6);
    g.fillStyle = env.deck.edge;
    g.fillRect(0, waterTop - 4, w, 1.5);
    const [p0, p1] = this.visible(34, FAR_PARALLAX, 10);
    g.fillStyle = env.deck.line;
    for (let i = p0; i <= p1; i++) g.fillRect(this.screenX(i * 34, FAR_PARALLAX), waterTop - 15, 1, 11);

    if (env.decor === 'pennants') this.drawPennants(g);
    else if (env.decor === 'lamps') this.drawLamps(g);
    else this.drawLanterns(g);

    for (const q of [0.25, 0.5, 0.75]) this.drawSign(g, q * this.length, `${q * 100}%`, env.sign.board, env.sign.ink);
    this.drawSign(g, 0, 'START', env.sign.ink, env.sign.board);
    this.drawBanner(g);
  }

  private drawRidge(g: CanvasRenderingContext2D, parallax: number, height: number, color: string, seed: number, sharp: boolean): void {
    const { width: w } = this;
    const { horizon, waterTop, unit } = this.layout;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, waterTop);
    for (let x = 0; x <= w + 16; x += 16) {
      const a = (this.camera * parallax * unit + x - this.anchor) * 0.009 + seed;
      const wave = sharp
        ? 0.4 + 0.42 * (1 - Math.abs(Math.sin(a * 0.75))) + 0.18 * Math.sin(a * 2.3)
        : 0.55 + 0.28 * Math.sin(a) + 0.17 * Math.sin(a * 2.1 + seed);
      g.lineTo(x, horizon + 6 - height * wave);
    }
    g.lineTo(w + 16, waterTop);
    g.fill();
  }

  private drawSkyline(g: CanvasRenderingContext2D): void {
    const { horizon, k, unit } = this.layout;
    const gap = 300;
    const par = 0.12;
    const [i0, i1] = this.visible(gap, par, 80);
    const windows = new Path2D();
    g.fillStyle = this.env.far;
    for (let i = i0 - 1; i <= i1; i++) {
      const x = this.screenX(i * gap, par);
      const wid = gap * unit * par * (0.75 + hash(i, 22) * 0.45);
      const hgt = (24 + hash(i, 21) * 62) * k;
      g.fillRect(x, horizon + 4 - hgt, wid, hgt + 8);
      if (hash(i, 23) > 0.75) {
        g.beginPath();
        g.moveTo(x + wid * 0.35, horizon + 4 - hgt);
        g.lineTo(x + wid * 0.5, horizon - 4 - hgt - 22 * k);
        g.lineTo(x + wid * 0.65, horizon + 4 - hgt);
        g.fill();
      }
      for (let j = 0; j < 5; j++) {
        if (hash(i, j + 30) > 0.55) windows.rect(x + 3 + hash(i, j + 40) * (wid - 6), horizon - hgt * hash(i, j + 50) - 2, 1.6, 1.6);
      }
    }
    g.fillStyle = 'rgba(255,214,150,.75)';
    g.fill(windows);
  }

  private drawTrees(g: CanvasRenderingContext2D): void {
    const { horizon, k } = this.layout;
    const [canopy, pine, trunk, light] = this.env.sceneryColors;
    const [t0, t1] = this.visible(118, 0.55, 60);
    for (let i = t0; i <= t1; i++) {
      const size = (0.65 + hash(i, 7) * 0.5) * k;
      g.save();
      g.translate(this.screenX(i * 118 + hash(i, 8) * 70, 0.55), horizon + 8 + hash(i, 9) * 18);
      g.scale(size, size);
      g.fillStyle = 'rgba(25,70,50,.16)';
      g.beginPath();
      g.ellipse(6, 1, 24, 4.5, 0, 0, TAU);
      g.fill();
      g.rotate(Math.sin(this.ambient * 1.1 + i * 1.9) * 0.03);
      g.fillStyle = trunk;
      g.fillRect(-2.5, -20, 5, 21);
      if (hash(i, 11) < 0.55) {
        g.fillStyle = canopy;
        g.beginPath();
        g.arc(0, -38, 21, 0, TAU);
        g.arc(-13, -28, 14, 0, TAU);
        g.arc(14, -29, 15, 0, TAU);
        g.fill();
        g.fillStyle = light;
        g.beginPath();
        g.arc(-6, -45, 11, 0, TAU);
        g.fill();
      } else {
        g.fillStyle = pine;
        for (let tier = 0; tier < 3; tier++) {
          const half = 20 - tier * 5;
          const base = -12 - tier * 16;
          g.beginPath();
          g.moveTo(-half, base);
          g.lineTo(0, base - 27);
          g.lineTo(half, base);
          g.closePath();
          g.fill();
        }
      }
      g.restore();
    }
  }

  private drawHouses(g: CanvasRenderingContext2D): void {
    const { waterTop, k, unit } = this.layout;
    const colors = this.env.sceneryColors;
    const gap = 120;
    const par = 0.55;
    const [i0, i1] = this.visible(gap, par, 90);
    const lit = new Path2D();
    const dark = new Path2D();
    const base = waterTop - 15;
    for (let i = i0 - 1; i <= i1; i++) {
      const x = this.screenX(i * gap, par);
      const wid = gap * unit * par + 1;
      const hgt = (50 + hash(i, 61) * 52) * k;
      const color = colors[Math.floor(hash(i, 62) * colors.length)];
      g.fillStyle = color;
      g.fillRect(x, base - hgt, wid, hgt);
      g.fillStyle = mix(color, '#2a1830', 0.35);
      g.beginPath();
      if (hash(i, 63) > 0.5) {
        g.moveTo(x - 1, base - hgt);
        g.lineTo(x + wid / 2, base - hgt - wid * 0.42);
        g.lineTo(x + wid + 1, base - hgt);
      } else {
        // Stepped gable
        const step = wid / 5;
        g.moveTo(x, base - hgt);
        for (let s = 0; s < 5; s++) {
          const y = base - hgt - (s < 3 ? s + 1 : 5 - s) * step * 0.45;
          g.lineTo(x + s * step, y);
          g.lineTo(x + (s + 1) * step, y);
        }
        g.lineTo(x + wid, base - hgt);
      }
      g.fill();
      g.fillStyle = 'rgba(0,0,0,.12)';
      g.fillRect(x + wid - 3, base - hgt, 3, hgt);
      const cols = wid > 60 ? 3 : 2;
      const rows = Math.max(1, Math.floor(hgt / (24 * k)) - 1);
      const ww = 6 * k;
      const wh = 9 * k;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const wx = x + ((c + 0.5) / cols) * wid - ww / 2;
          const wy = base - hgt + 10 * k + r * 22 * k;
          (hash(i * 7 + c, r + 70) > 0.5 ? lit : dark).rect(wx, wy, ww, wh);
        }
      }
    }
    g.fillStyle = '#ffd58a';
    g.fill(lit);
    g.fillStyle = 'rgba(46,30,56,.55)';
    g.fill(dark);
  }

  private drawPines(g: CanvasRenderingContext2D): void {
    const { horizon, k } = this.layout;
    const [fill, edge] = this.env.sceneryColors;
    for (const [par, gap, scale, row] of [[0.45, 52, 0.7, 1], [0.56, 64, 1, 2]] as const) {
      const [i0, i1] = this.visible(gap, par, 60);
      g.fillStyle = row === 1 ? mix(fill, '#3a5288', 0.35) : fill;
      g.strokeStyle = edge;
      g.lineWidth = 1.2;
      for (let i = i0; i <= i1; i++) {
        const s = (0.7 + hash(i, row * 13) * 0.6) * k * scale;
        const x = this.screenX(i * gap + hash(i, row * 17) * gap * 0.6, par);
        const y = horizon + (row === 1 ? 4 : 14) + hash(i, row * 19) * 10;
        g.beginPath();
        g.moveTo(x - 14 * s, y);
        for (let t = 0; t < 4; t++) {
          const yy = y - t * 15 * s;
          g.lineTo(x - (16 - t * 3.5) * s, yy);
          g.lineTo(x, yy - 24 * s);
        }
        for (let t = 3; t >= 0; t--) g.lineTo(x + (16 - t * 3.5) * s, y - t * 15 * s);
        g.closePath();
        g.fill();
        if (row === 2) {
          // Moonlight catching the right edge
          g.beginPath();
          g.moveTo(x, y - 69 * s);
          g.lineTo(x + 6 * s, y - 52 * s);
          g.moveTo(x + 3 * s, y - 45 * s);
          g.lineTo(x + 10 * s, y - 30 * s);
          g.stroke();
        }
      }
    }
  }

  private drawPennants(g: CanvasRenderingContext2D): void {
    const { waterTop, k } = this.layout;
    const [i0, i1] = this.visible(260, FAR_PARALLAX, 60);
    for (let i = i0; i <= i1; i++) {
      const x = this.screenX(i * 260 + 130, FAR_PARALLAX);
      const height = 58 * k;
      const top = waterTop - 12 - height;
      g.fillStyle = '#f4f7f6';
      g.fillRect(x - 1.2, top, 2.4, height + 2);
      const wave = Math.sin(this.ambient * 3.2 + i) * 3 * k;
      g.fillStyle = PENNANTS[((i % 4) + 4) % 4];
      g.beginPath();
      g.moveTo(x + 1, top + 1);
      g.quadraticCurveTo(x + 12 * k, top + 4 + wave, x + 26 * k, top + 8 * k + wave);
      g.quadraticCurveTo(x + 12 * k, top + 10 * k + wave * 0.5, x + 1, top + 16 * k);
      g.fill();
    }
  }

  private drawLamps(g: CanvasRenderingContext2D): void {
    const { waterTop, k } = this.layout;
    const [i0, i1] = this.visible(190, FAR_PARALLAX, 60);
    for (let i = i0; i <= i1; i++) {
      const x = this.screenX(i * 190 + 95, FAR_PARALLAX);
      const height = 60 * k;
      const top = waterTop - 12 - height;
      g.fillStyle = '#3b2a3c';
      g.fillRect(x - 1.5, top, 3, height + 2);
      g.fillRect(x - 1.5, top, 10 * k, 2.4);
      g.fillStyle = '#ffe3a8';
      g.beginPath();
      g.moveTo(x + 4 * k, top + 2);
      g.lineTo(x + 11 * k, top + 2);
      g.lineTo(x + 9.5 * k, top + 9 * k);
      g.lineTo(x + 5.5 * k, top + 9 * k);
      g.fill();
      this.lights.push({ x: x + 7.5 * k, y: top + 6 * k, r: 30 * k });
    }
  }

  private drawLanterns(g: CanvasRenderingContext2D): void {
    const { waterTop, k } = this.layout;
    const gap = 250;
    const top = waterTop - 12 - 56 * k;
    const [i0, i1] = this.visible(gap, FAR_PARALLAX, gap);
    for (let i = i0 - 1; i <= i1; i++) {
      const x0 = this.screenX(i * gap, FAR_PARALLAX);
      const x1 = this.screenX((i + 1) * gap, FAR_PARALLAX);
      g.fillStyle = '#2b2f45';
      g.fillRect(x0 - 1.5, top - 2, 3, waterTop - top);
      const sag = 18 * k;
      g.strokeStyle = 'rgba(30,34,52,.9)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x0, top);
      g.quadraticCurveTo((x0 + x1) / 2, top + sag * 2, x1, top);
      g.stroke();
      for (let f = 0; f < 5; f++) {
        const u = (f + 0.5) / 5;
        const x = lerp(x0, x1, u);
        const y = top + sag * 4 * u * (1 - u) + 6 * k + Math.sin(this.ambient * 1.5 + f + i) * 1.2;
        g.fillStyle = LANTERNS[(((i * 5 + f) % 3) + 3) % 3];
        g.beginPath();
        g.ellipse(x, y, 5 * k, 6.5 * k, 0, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(40,20,20,.5)';
        g.fillRect(x - 2 * k, y - 7.5 * k, 4 * k, 1.5 * k);
        this.lights.push({ x, y, r: 24 * k });
      }
    }
  }

  private drawSign(g: CanvasRenderingContext2D, world: number, text: string, board: string, ink: string): void {
    const x = this.screenX(world, FAR_PARALLAX);
    if (x < -80 || x > this.width + 80) return;
    const { k } = this.layout;
    const y = this.layout.waterTop - 6;
    g.font = `800 ${Math.round(12 * k + 1)}px ${FONT}`;
    const half = g.measureText(text).width / 2 + 8;
    const h = 20 * k + 2;
    const top = y - 28 * k - h;
    g.fillStyle = 'rgba(0,0,0,.35)';
    g.fillRect(x - 1.5, y - 28 * k, 3, 30 * k);
    g.fillStyle = 'rgba(0,0,0,.18)';
    rounded(g, x - half, top + 2, half * 2, h, 4);
    g.fill();
    g.fillStyle = board;
    rounded(g, x - half, top, half * 2, h, 4);
    g.fill();
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, x, top + h / 2 + 0.5);
  }

  private drawBanner(g: CanvasRenderingContext2D): void {
    const { k } = this.layout;
    const x = this.screenX(this.length + 24, FAR_PARALLAX);
    const half = 74 * k;
    if (x < -half * 2 || x > this.width + half * 2) return;
    const y = this.layout.waterTop - 4;
    const top = y - 82 * k;
    const h = 26 * k;
    g.fillStyle = '#f2f4f4';
    g.fillRect(x - half - 2.5, top - 6, 5, y - top + 8);
    g.fillRect(x + half - 2.5, top - 6, 5, y - top + 8);
    const wave = Math.sin(this.ambient * 2) * 1.6;
    g.fillStyle = '#ff5a36';
    g.beginPath();
    g.moveTo(x - half, top);
    g.quadraticCurveTo(x, top + 4 + wave, x + half, top);
    g.lineTo(x + half, top + h);
    g.quadraticCurveTo(x, top + h + 4 + wave, x - half, top + h);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = `800 ${Math.round(16 * k)}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('FINISH', x, top + h / 2 + 2 + wave / 2);
  }

  // ───────────────────────── water ─────────────────────────

  private drawWater(): void {
    const { ctx, width: w, height: h, paints, env, time } = this;
    const { waterTop, horizon, laneBottom } = this.layout;
    ctx.fillStyle = paints.water;
    ctx.fillRect(0, waterTop, w, h - waterTop + 240);

    // The bank, mirrored in thin wavering strips.
    const depth = Math.min((waterTop - horizon) * 1.5 + 60, (laneBottom - waterTop) * 0.6);
    const strips = this.profile.bankReflection ? Math.floor(depth / 3) : 0;
    const source = 3 / 0.85;
    const d = this.dpr;
    for (let i = 0; i < strips; i++) {
      const sy = waterTop - (i + 1) * source;
      if (sy < 0) break;
      const fade = 1 - i / strips;
      ctx.globalAlpha = env.reflection * fade * fade;
      const shift = Math.sin(this.ambient * 1.6 + i * 0.5) * (0.5 + i * 0.07);
      ctx.drawImage(this.bank, 0, sy * d, w * d, source * d, shift, waterTop + i * 3, w, 3.3);
    }
    ctx.globalAlpha = 1;

    ctx.fillStyle = env.laneTint;
    for (let lane = 0; lane < this.lanes; lane += 2) {
      const y = this.boundary(lane);
      ctx.fillRect(0, y, w, this.boundary(lane + 1) - y);
    }
    ctx.fillStyle = paints.waterHaze;
    ctx.fillRect(0, waterTop, w, laneBottom - waterTop);
    ctx.fillStyle = 'rgba(0,0,0,.14)';
    ctx.fillRect(0, waterTop, w, 3);

    // Ripples belong to the world, so they scroll with the camera.
    const buckets = [new Path2D(), new Path2D(), new Path2D()];
    for (let row = 0, y = waterTop + 9; y < h; row++, y += 9 + row * 0.9) {
      const parallax = this.parallaxAt(y);
      const size = this.sizeAt(y);
      const [i0, i1] = this.visible(95, parallax, 40);
      for (let i = i0; i <= i1; i++) {
        const r = hash(i, row);
        if (r < 0.3) continue;
        const x = this.screenX((i + hash(i, row + 50)) * 95, parallax) + Math.sin(time * 0.9 + this.ambient * 0.3 + r * 20) * 4;
        const half = (6 + r * 17) * size;
        const path = buckets[Math.floor((0.5 + 0.499 * Math.sin(this.ambient * 1.6 + r * 40)) * 3)];
        path.moveTo(x - half, y);
        path.quadraticCurveTo(x, y - 3.4 * size, x + half, y);
      }
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.5;
    buckets.forEach((path, i) => {
      ctx.strokeStyle = `rgba(${env.ripple},${(0.1 + i * 0.12) * env.rippleAlpha})`;
      ctx.stroke(path);
    });
  }

  /** Expanding half rings behind each swimming duck: a stylised Kelvin wake. */
  private drawWakes(): void {
    if (this.wakes.length === 0) return;
    const { ctx } = this;
    const buckets = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    for (const wk of this.wakes) {
      const life = wk.age / 1.5;
      const alpha = (1 - life) * (1 - life) * Math.min(1, wk.power);
      if (alpha < 0.04) continue;
      const x = this.screenX(wk.x, this.parallaxAt(wk.y));
      if (x < -200 || x > this.width + 60) continue;
      const r = (12 + wk.age * 64 * (0.5 + wk.power * 0.5)) * wk.scale;
      const ry = r * 0.28;
      const path = buckets[Math.min(3, Math.floor(alpha * 4))];
      path.moveTo(x, wk.y + ry);
      path.ellipse(x, wk.y, r, ry, 0, Math.PI * 0.5, Math.PI * 1.5);
    }
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    buckets.forEach((path, i) => {
      ctx.strokeStyle = `rgba(${this.env.ripple},${0.1 + i * 0.12})`;
      ctx.stroke(path);
    });
  }

  /** Start (plain) or finish (checkered) line: slanted by the lanes' parallax. */
  private drawLine(world: number, checkered: boolean): void {
    const { ctx } = this;
    const { waterTop, laneBottom } = this.layout;
    const columns = checkered ? 4 : 1;
    const cell = checkered ? 13 : 9;
    const left = this.screenX(world, FAR_PARALLAX);
    const right = this.screenX(world + columns * cell, 1);
    if (Math.max(left, right) < -80 || Math.min(left, right) > this.width + 80) return;

    const rows = Math.ceil((laneBottom - waterTop) / 13);
    const at = (column: number, row: number): [number, number] => {
      const u = row / rows;
      const y = lerp(waterTop + 2, laneBottom, u * (0.8 + 0.2 * u));
      const x = this.screenX(world + column * cell, this.parallaxAt(y)) + Math.sin(this.ambient * 2.2 + row * 0.8) * 1.2;
      return [x, y];
    };
    const light = new Path2D();
    const dark = new Path2D();
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const path = checkered && (row + column) % 2 === 1 ? dark : light;
        path.moveTo(...at(column, row));
        path.lineTo(...at(column + 1, row));
        path.lineTo(...at(column + 1, row + 1));
        path.lineTo(...at(column, row + 1));
        path.closePath();
      }
    }
    ctx.fillStyle = checkered ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.72)';
    ctx.fill(light);
    ctx.fillStyle = 'rgba(16,30,40,.82)';
    ctx.fill(dark);
  }

  private drawRopes(): void {
    const { ctx, width: w } = this;
    const gap = 46;
    const red = new Path2D();
    const white = new Path2D();
    const shine = new Path2D();
    const rope = new Path2D();
    for (let lane = 0; lane <= this.lanes; lane++) {
      const y = this.boundary(lane);
      const parallax = this.parallaxAt(y);
      const r = 3.4 * this.sizeAt(y);
      rope.moveTo(0, y);
      rope.lineTo(w, y);
      const [i0, i1] = this.visible(gap, parallax, 10);
      for (let i = i0; i <= i1; i++) {
        const x = this.screenX(i * gap, parallax);
        const by = y + Math.sin(this.ambient * 2.3 + i * 0.9 + lane) * 1.2;
        const path = i % 2 ? red : white;
        path.moveTo(x + r * 1.45, by);
        path.ellipse(x, by, r * 1.45, r, 0, 0, TAU);
        shine.moveTo(x, by - r * 0.4);
        shine.ellipse(x - r * 0.4, by - r * 0.4, r * 0.5, r * 0.25, 0, 0, TAU);
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,.3)';
    ctx.lineWidth = 1;
    ctx.stroke(rope);
    ctx.fillStyle = '#e8503a';
    ctx.fill(red);
    ctx.fillStyle = '#eef4f5';
    ctx.fill(white);
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.fill(shine);
  }

  /** Checkered flag waving on the near side of the finish. */
  private drawFlag(): void {
    if (this.preview) return;
    const { ctx } = this;
    const { laneBottom, narrow } = this.layout;
    const x = this.screenX(this.length + 66, 1);
    if (x < -120 || x > this.width + 40) return;
    const k = narrow ? 0.7 : 1;
    const y = laneBottom + 24 * k;
    const top = y - 74 * k;
    ctx.strokeStyle = '#eef2f2';
    ctx.lineWidth = 3.5 * k;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, top);
    ctx.stroke();
    const cw = 10 * k;
    const ch = 9 * k;
    const wave = (c: number) => Math.sin(this.ambient * 5 - c * 0.8) * c * 0.7 * k;
    for (let c = 0; c < 6; c++) {
      for (let r = 0; r < 4; r++) {
        ctx.fillStyle = (c + r) % 2 ? '#1d2b3a' : '#ffffff';
        ctx.beginPath();
        ctx.moveTo(x + c * cw, top + r * ch + wave(c));
        ctx.lineTo(x + (c + 1) * cw + 0.3, top + r * ch + wave(c + 1));
        ctx.lineTo(x + (c + 1) * cw + 0.3, top + (r + 1) * ch + wave(c + 1));
        ctx.lineTo(x + c * cw, top + (r + 1) * ch + wave(c));
        ctx.fill();
      }
    }
  }

  /** Lily pads drifting past in front of the lanes, at a faster parallax for depth. */
  private drawForeground(): void {
    if (this.preview) return;
    const { ctx, height: h, env } = this;
    const { laneBottom, narrow } = this.layout;
    if (h - laneBottom < 24) return;
    const par = 1.18;
    const gap = 150;
    const [i0, i1] = this.visible(gap, par, 60);
    const pads = new Path2D();
    const lights = new Path2D();
    const flowers: [number, number, number][] = [];
    for (let i = i0; i <= i1; i++) {
      if (hash(i, 81) < 0.5) continue;
      const x = this.screenX(i * gap + hash(i, 82) * 90, par);
      const y = laneBottom + 18 + hash(i, 83) * (h - laneBottom - 14) + Math.sin(this.ambient * 0.8 + i) * 1.5;
      const r = (15 + hash(i, 84) * 14) * (narrow ? 0.7 : 1);
      const turn = hash(i, 85) * TAU;
      pads.moveTo(x, y);
      pads.ellipse(x, y, r, r * 0.38, 0, turn + 0.25, turn + TAU - 0.25);
      pads.closePath();
      lights.moveTo(x - r * 0.3 + r * 0.35, y - r * 0.1);
      lights.ellipse(x - r * 0.3, y - r * 0.1, r * 0.35, r * 0.1, 0, 0, TAU);
      if (hash(i, 86) > 0.75) flowers.push([x + r * 0.2, y - r * 0.12, r]);
    }
    ctx.fillStyle = env.pad;
    ctx.fill(pads);
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    ctx.fill(lights);
    for (const [x, y, r] of flowers) {
      ctx.fillStyle = '#ffd6e4';
      ctx.beginPath();
      ctx.ellipse(x, y - r * 0.12, r * 0.28, r * 0.16, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      ctx.arc(x, y - r * 0.16, r * 0.07, 0, TAU);
      ctx.fill();
    }
  }

  /** After the grade: sun or moon path, lamp glows and their reflections, fireflies. */
  private drawLightPass(): void {
    const { ctx, env, width: w } = this;
    const { waterTop, laneBottom, horizon, k } = this.layout;
    const sun = this.sun;

    if (env.body.kind === 'moon') {
      const r = env.body.r * k;
      ctx.fillStyle = env.body.color;
      ctx.beginPath();
      ctx.arc(sun.x, sun.y, r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(170,180,210,.35)';
      ctx.beginPath();
      ctx.arc(sun.x - r * 0.3, sun.y - r * 0.2, r * 0.22, 0, TAU);
      ctx.arc(sun.x + r * 0.35, sun.y + r * 0.3, r * 0.15, 0, TAU);
      ctx.fill();
    }

    const bright = new Path2D();
    const dim = new Path2D();
    const tick = Math.floor(this.ambient * 6);
    for (let row = 0, y = waterTop + 3; y < laneBottom + 30; row++, y += 4 + row * 0.22) {
      const depth = (y - waterTop) / (laneBottom - waterTop);
      const spread = (12 + depth * 130) * env.glintSpread;
      for (let j = 0; j < 3; j++) {
        const r = hash(row * 3 + j, 7);
        const x = sun.x + (r - 0.5) * 2 * spread + Math.sin(this.ambient * 0.9 + row) * 3;
        const len = (4 + hash(row, j + 40) * 16) * (0.5 + depth) * (1 - Math.abs(r - 0.5));
        const path = hash(row * 3 + j, tick) > 0.55 ? bright : dim;
        path.moveTo(x - len / 2, y);
        path.lineTo(x + len / 2, y);
      }
    }
    ctx.strokeStyle = env.glint;
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = env.glintAlpha * 0.45;
    ctx.stroke(dim);
    ctx.globalAlpha = env.glintAlpha;
    ctx.stroke(bright);
    ctx.globalAlpha = 1;

    const fireflies = env.fireflies && this.profile.fireflies;
    if (this.lights.length || fireflies) {
      const sprite = glow();
      ctx.globalCompositeOperation = 'lighter';
      for (const { x, y, r } of this.lights) {
        if (x < -r || x > w + r) continue;
        ctx.globalAlpha = 0.85;
        ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
        // Its reflection, stretched down the water
        const my = waterTop + (waterTop - y) * 0.9;
        ctx.globalAlpha = 0.4 + 0.1 * Math.sin(this.ambient * 3 + x);
        ctx.drawImage(sprite, x - r * 0.45 + Math.sin(this.ambient * 2 + x) * 1.5, my - r * 1.5, r * 0.9, r * 3);
      }
      if (fireflies) {
        for (let i = 0; i < 26; i++) {
          const x = (((hash(i, 1) * w + Math.sin(this.ambient * 0.3 + i) * 60) % w) + w) % w;
          const y = horizon - 12 + hash(i, 3) * (waterTop - horizon + 60) + Math.sin(this.ambient * 1.3 + i * 2) * 8;
          const s = 7 + hash(i, 4) * 6;
          ctx.globalAlpha = 0.35 + 0.35 * Math.sin(this.ambient * 2.5 + i * 1.7);
          ctx.drawImage(sprite, x - s / 2, y - s / 2, s, s);
        }
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // ───────────────────────── ducks ─────────────────────────

  /** Screen x of the duck's origin. Its beak is what touches the lines. */
  private duckX(v: DuckView): number {
    return this.screenX(this.worldX(v), this.parallaxAt(v.y)) - DUCK_NOSE * v.scale;
  }

  /** The duck's sprite, rebuilt if the size changed. Null until its turn to be built. */
  private spriteFor(v: DuckView, budget: { left: number }): DuckSprite | null {
    const packed = this.packed;
    const resolution = v.scale * this.dpr * this.profile.sharpness;
    const stale = !v.sprite || Math.abs(v.sprite.resolution / resolution - 1) > 0.1;
    if (stale && budget.left > 0) {
      budget.left--;
      // In a crowd the shadow and a still waterline are part of the sprite: one image per duck instead of five paths.
      const seed = v.duck.index;
      v.sprite = new DuckSprite(
        v.duck.participant.look,
        v.duck.index + 1,
        resolution,
        packed ? 8 : 16,
        packed ? { under: (g) => this.drawShadow(g), over: (g) => this.drawWaterline(seed, 0, g, true) } : undefined,
      );
    }
    return v.sprite;
  }

  private drawDucks(): void {
    const { ctx } = this;
    const budget = { left: SPRITES_PER_FRAME };
    const packed = this.packed;
    let p = 0;
    const particles = this.particles.sort((a, b) => a.y - b.y);
    const drawParticlesUpTo = (y: number) => {
      ctx.fillStyle = '#f2feff';
      for (; p < particles.length && particles[p].y <= y; p++) {
        const s = particles[p];
        ctx.globalAlpha = 0.9 * (1 - s.life / s.max);
        ctx.beginPath();
        ctx.arc(this.screenX(s.x, this.parallaxAt(s.y)), s.y - s.z, s.size, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    for (const v of this.views) {
      drawParticlesUpTo(v.y - 1);
      const x = this.duckX(v);
      if (x < -90 * v.scale - 40 || x > this.width + 90 * v.scale) continue;
      const { duck } = v;
      const pose: DuckPose = {
        time: this.preview ? this.ambient : this.time,
        speed: this.preview ? 0.25 : duck.speed,
        flap: v.flap + (this.preview ? this.ambient * 3 : 0),
        celebrate: duck.finishTime !== null && duck.place !== null && duck.place <= 3,
        seed: duck.index + 1,
      };
      ctx.save();
      ctx.translate(x, v.y);
      ctx.scale(v.scale, v.scale);

      // Celebrating ducks (three at most) are drawn live, with beak and eyes moving.
      const sprite = pose.celebrate ? null : this.spriteFor(v, budget);
      const baked = packed && sprite !== null;
      if (!baked) this.drawShadow(ctx);
      const paint = () => {
        if (!sprite) {
          drawDuck(ctx, duck.participant.look, pose);
          return;
        }
        ctx.save();
        applyDuckMotion(ctx, pose);
        sprite.draw(ctx, pose);
        ctx.restore();
      };
      if (!packed) drawReflection(ctx, pose, paint);
      if (!packed || duck.surge > 1.3) this.drawTrail(duck.speed, duck.index);
      paint();
      if (!baked) this.drawWaterline(duck.index, pose.speed);
      else if (duck.surge > 1.3) this.drawFoam(duck.index, pose.speed);
      ctx.restore();
    }
    drawParticlesUpTo(Infinity);
  }

  /** In duck space: foam trails behind a duck that is moving fast. */
  private drawTrail(speed: number, seed: number): void {
    if (speed < 0.45) return;
    const { ctx, time } = this;
    const power = Math.min(1, (speed - 0.45) / 1.1);
    const reach = 30 + 70 * power;
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const start = -46 - i * reach * 0.3;
      const wobble = Math.sin(time * 9 + seed + i * 2) * 2;
      ctx.strokeStyle = `rgba(255,255,255,${(0.55 - i * 0.2) * (0.3 + 0.7 * power)})`;
      ctx.lineWidth = 3.2 - i;
      ctx.beginPath();
      ctx.moveTo(start, 8);
      ctx.quadraticCurveTo(start - reach * 0.25, 6 + wobble, start - reach * 0.5, 3 - i);
      ctx.moveTo(start + 4, 11);
      ctx.quadraticCurveTo(start - reach * 0.2, 14 - wobble, start - reach * 0.45, 18 + i * 1.5);
      ctx.stroke();
    }
  }

  /** In duck space: the soft shadow on the water under a duck. */
  private drawShadow(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = 'rgba(0,30,50,.22)';
    ctx.beginPath();
    ctx.ellipse(-2, 10, 54, 8, 0, 0, TAU);
    ctx.fill();
  }

  /** In duck space: water lapping over the bottom of the body, with bow foam. `still` draws it without motion, for sprites. */
  private drawWaterline(seed: number, speed: number, ctx: CanvasRenderingContext2D = this.ctx, still = false): void {
    const t = still ? 0 : this.time + this.ambient * 0.4;
    const lap = still ? 0 : Math.sin(t * 3.2 + seed) * 1.4;
    ctx.fillStyle = this.env.water[1];
    ctx.globalAlpha = 0.62;
    ctx.beginPath();
    ctx.moveTo(-50, 5);
    ctx.quadraticCurveTo(-24, 10 + lap, 2, 7);
    ctx.quadraticCurveTo(28, 4 - lap, 50, 4);
    ctx.quadraticCurveTo(44, 17, 2, 17);
    ctx.quadraticCurveTo(-42, 17, -50, 5);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineCap = 'round';
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgba(255,255,255,${still ? 0.6 : 0.55 + 0.25 * Math.sin(t * 4 + seed * 2)})`;
    ctx.beginPath();
    ctx.moveTo(-40, 8);
    ctx.quadraticCurveTo(-24, 10.5 + lap, -10, 8.5);
    ctx.moveTo(14, 6.5);
    ctx.quadraticCurveTo(32, 4.5 - lap, 46, 4.5);
    ctx.stroke();
    this.drawFoam(seed, speed, ctx);
  }

  /** In duck space: foam at the bow, more the faster the duck goes. */
  private drawFoam(seed: number, speed: number, ctx: CanvasRenderingContext2D = this.ctx): void {
    if (speed <= 0.5) return;
    const t = this.time + this.ambient * 0.4;
    const foam = Math.min(1, (speed - 0.5) / 1.2);
    ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.5 * foam})`;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const jx = Math.sin(t * 13 + i * 2.1 + seed) * 2;
      const r = (2 + foam * 3) * (1 - i * 0.15);
      ctx.moveTo(50 + i * 3 + jx + r, 5 + i * 1.2);
      ctx.arc(50 + i * 3 + jx, 5 + i * 1.2, r, 0, TAU);
    }
    ctx.fill();
  }

  // ───────────────────────── name tags ─────────────────────────

  private label(name: string): { text: string; width: number } {
    let label = this.labels.get(name);
    if (!label) {
      const max = this.layout.narrow ? 10 : 16;
      const chars = Array.from(name);
      const text = chars.length > max ? `${chars.slice(0, max - 1).join('').trimEnd()}…` : name;
      label = { text, width: this.ctx.measureText(text).width };
      this.labels.set(name, label);
    }
    return label;
  }

  /**
   * Labels adapt to the field: everyone gets a name tag in small races; in big
   * ones the leaders keep names, the next group a numbered chip, and the rest
   * nothing. Whatever overlaps a better-placed label fades out.
   */
  private drawTags(dt: number): void {
    if (this.preview || this.labelMode === 'off') return;
    const { ctx, engine } = this;
    const n = this.views.length;
    const leadersOnly = this.labelMode === 'leaders';
    const named = leadersOnly ? 3 : n <= 12 ? n : n <= 40 ? 8 : 5;
    const chipped = leadersOnly ? 0 : n <= 40 ? 24 : 15;
    const size = this.layout.narrow ? 10.5 : 12;
    const h = size + 8;
    ctx.font = `700 ${size}px ${FONT}`;
    ctx.textBaseline = 'middle';

    const rank = new Map(engine.standings().map((d, i) => [d, i + 1]));
    const lift = this.tagLift;
    const tags = this.views.map((v) => {
      const place = rank.get(v.duck) ?? n;
      const medal = v.duck.finishTime !== null && place <= 3;
      const kind = place <= named || medal ? 'name' : place <= chipped && lift > 0.5 ? 'chip' : 'none';
      const { text, width } = this.label(v.duck.participant.name);
      const badge = place > 99 ? h + 9 : place > 9 ? h + 2 : h - 4;
      const w = kind === 'name' ? badge + width + 13 : badge + 4;
      const x = this.duckX(v);
      const above = v.y - HEADROOM[v.duck.participant.look.accessory] * v.scale - 6 - h;
      // Lined up at the start, tags above the heads would hide the faces behind them.
      const cx = lerp(x - 62 * v.scale - w / 2, x + 20 * v.scale, lift);
      const y = lerp(v.y - 22 * v.scale - h / 2, above, lift);
      return { v, text, place, badge, w, cx, x: cx - w / 2, y, kind, visible: false };
    });

    const kept: typeof tags = [];
    for (const tag of tags.slice().sort((a, b) => a.place - b.place)) {
      if (tag.kind === 'none') continue;
      tag.visible = kept.every(
        (o) => tag.x > o.x + o.w - 3 || tag.x + tag.w < o.x + 3 || tag.y > o.y + h - 3 || tag.y + h < o.y + 3,
      );
      if (tag.visible) kept.push(tag);
    }
    const ease = this.reducedMotion ? 1 : 1 - Math.exp(-dt * 10);
    for (const tag of tags) tag.v.tagAlpha += ((tag.visible ? 1 : 0) - tag.v.tagAlpha) * ease;

    // The leader last, so the gold pill is always readable.
    tags.sort((a, b) => Number(a.place === 1) - Number(b.place === 1));
    for (const { v, text, place, badge, w, cx, x, y, kind } of tags) {
      if (v.tagAlpha < 0.04 || x > this.width || x + w < 0) continue;
      const home = v.duck.finishTime !== null;
      const { body } = getPalette(v.duck.participant.look.palette);
      ctx.globalAlpha = v.tagAlpha;
      if (kind === 'chip') {
        ctx.fillStyle = 'rgba(4,20,28,.35)';
        rounded(ctx, x, y + 1.5, w, h, h / 2);
        ctx.fill();
        ctx.fillStyle = body;
        rounded(ctx, x, y, w, h, h / 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.9)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = inkOn(body);
        ctx.textAlign = 'center';
        ctx.fillText(String(place), x + w / 2, y + h / 2 + 0.5);
        continue;
      }
      const fill = home && place <= 3 ? MEDALS[place - 1] : place === 1 ? MEDALS[0] : '#ffffff';
      ctx.fillStyle = 'rgba(4,20,28,.28)';
      rounded(ctx, x, y + 2, w, h, h / 2);
      ctx.fill();
      ctx.fillStyle = fill;
      rounded(ctx, x, y, w, h, h / 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - 4.5, y + h - 0.5);
      ctx.lineTo(cx + 4.5, y + h - 0.5);
      ctx.lineTo(cx, y + h + 4.5 * this.tagLift);
      ctx.fill();
      ctx.fillStyle = body;
      rounded(ctx, x + 2, y + 2, badge, h - 4, (h - 4) / 2);
      ctx.fill();
      if (body === '#f8fbfd' || fill === body) {
        ctx.strokeStyle = 'rgba(18,63,73,.28)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.fillStyle = inkOn(body);
      ctx.textAlign = 'center';
      ctx.fillText(String(place), x + 2 + badge / 2, y + h / 2 + 0.5);
      ctx.fillStyle = '#0e2a32';
      ctx.textAlign = 'left';
      ctx.fillText(text, x + badge + 6, y + h / 2 + 0.5);
    }
    ctx.globalAlpha = 1;
  }
}

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}
