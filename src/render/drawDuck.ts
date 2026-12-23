import { getPalette, type Palette } from '../lib/ducks';
import type { DuckLook, PaletteId, PatternId } from '../types';

export interface DuckPose {
  /** Seconds. Drives bobbing and blinking. */
  time: number;
  /** 0 when idle, about 1 at cruising speed, up to 2 in a burst. */
  speed: number;
  /** Wing phase in radians. The caller advances it faster at higher speed. */
  flap: number;
  celebrate: boolean;
  /** Any number; keeps ducks from bobbing and blinking in unison. */
  seed: number;
}

/**
 * Duck space: facing right, origin on the waterline below the body centre,
 * y pointing up is negative. The duck spans about x -56..64 and y -80..13
 * (tall hats reach about -104).
 */
export const DUCK_NOSE = 62;

const INK = '#1d2b3a';
const TAU = Math.PI * 2;

interface DuckPaints {
  body: CanvasGradient;
  wing: CanvasGradient;
  head: CanvasGradient;
  beak: CanvasGradient;
}

// Gradients live in duck space, so one set per palette serves every duck and canvas.
const paintCache = new Map<PaletteId, DuckPaints>();

function paintsFor(ctx: CanvasRenderingContext2D, p: Palette): DuckPaints {
  const cached = paintCache.get(p.id);
  if (cached) return cached;
  const body = ctx.createRadialGradient(6, -28, 4, -4, -8, 58);
  body.addColorStop(0, p.light);
  body.addColorStop(0.38, p.body);
  body.addColorStop(1, p.shade);
  const wing = ctx.createRadialGradient(0, -26, 2, -8, -14, 34);
  wing.addColorStop(0, p.light);
  wing.addColorStop(0.45, p.body);
  wing.addColorStop(1, p.shade);
  const head = ctx.createRadialGradient(16, -66, 3, 23, -54, 29);
  head.addColorStop(0, p.light);
  head.addColorStop(0.45, p.body);
  head.addColorStop(1, p.shade);
  const beak = ctx.createLinearGradient(0, -62, 0, -44);
  beak.addColorStop(0, mix(p.beak, '#ffffff', 0.3));
  beak.addColorStop(0.55, p.beak);
  beak.addColorStop(1, mix(p.beak, '#7a1d08', 0.25));
  const paints = { body, wing, head, beak };
  paintCache.set(p.id, paints);
  return paints;
}

const mixCache = new Map<string, string>();

/** Blend two #rrggbb colours. */
export function mix(a: string, b: string, t: number): string {
  const key = a + b + t;
  let out = mixCache.get(key);
  if (!out) {
    const x = parseInt(a.slice(1), 16);
    const y = parseInt(b.slice(1), 16);
    const ch = (shift: number) => Math.round(((x >> shift) & 255) * (1 - t) + ((y >> shift) & 255) * t);
    out = `rgb(${ch(16)},${ch(8)},${ch(0)})`;
    mixCache.set(key, out);
  }
  return out;
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
}

/** Bob and tilt the canvas with the water. */
export function applyDuckMotion(ctx: CanvasRenderingContext2D, { time, seed, celebrate, speed }: DuckPose): void {
  const hop = celebrate ? Math.abs(Math.sin(time * 6 + seed)) * 5 : 0;
  ctx.translate(0, Math.sin(time * 2.3 + seed * 1.7) * 1.8 - hop);
  ctx.rotate(Math.sin(time * 1.8 + seed * 2.9) * 0.035 - Math.min(0.11, speed * 0.05));
}

export function isBlinking({ time, seed }: DuckPose): boolean {
  return (time * 0.29 + seed * 0.618) % 1 > 0.965;
}

export function drawDuck(ctx: CanvasRenderingContext2D, look: DuckLook, pose: DuckPose): void {
  ctx.save();
  applyDuckMotion(ctx, pose);
  drawDuckFigure(ctx, look, pose, isBlinking(pose));
  ctx.restore();
}

/** The duck itself, without bobbing. Looks the same every full turn of `flap`. */
export function drawDuckFigure(ctx: CanvasRenderingContext2D, look: DuckLook, pose: DuckPose, blink: boolean): void {
  const p = getPalette(look.palette);
  const paint = paintsFor(ctx, p);
  const { seed, celebrate } = pose;
  const speed = Math.min(2, pose.speed);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  drawBody(ctx, p, paint, look.pattern ?? 'plain');
  drawWing(ctx, p, paint, pose.flap, speed, celebrate);

  // The head nods against the body, around the neck.
  ctx.save();
  ctx.translate(18, -34);
  ctx.rotate(Math.sin(pose.flap + seed) * 0.03 * (0.5 + speed) + (celebrate ? -0.1 : 0.02));
  ctx.translate(-18, 34);
  drawHead(ctx, p, paint, pose, blink);
  ACCESSORY_PAINTERS[look.accessory]?.(ctx, p);
  ctx.restore();

  ctx.restore();
}

/**
 * Faded, squashed mirror image below the waterline. Draw it before the duck.
 * `paint` draws the upright duck in duck space.
 */
export function drawReflection(ctx: CanvasRenderingContext2D, pose: DuckPose, paint: () => void): void {
  ctx.save();
  ctx.globalAlpha *= 0.2;
  ctx.translate(Math.sin(pose.time * 3 + pose.seed) * 1.2, 9);
  ctx.transform(1, 0, Math.sin(pose.time * 2.4 + pose.seed) * 0.06, -0.5, 0, 0);
  paint();
  ctx.restore();
}

/** Teardrop: upturned tail on the left, full chest on the right. */
function bodyPath(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(-55, -36);
  ctx.bezierCurveTo(-47, -27, -36, -25, -24, -27);
  ctx.bezierCurveTo(-12, -29, -4, -36, 6, -41);
  ctx.bezierCurveTo(28, -50, 51, -33, 50, -10);
  ctx.bezierCurveTo(49, 8, 27, 13, 2, 13);
  ctx.bezierCurveTo(-32, 13, -60, -2, -55, -36);
  ctx.closePath();
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + (i / 10) * TAU - Math.PI / 2;
    const d = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
}

/** Markings on the body, inside its outline. They sit under the shading so they take the same light. */
function drawPattern(ctx: CanvasRenderingContext2D, p: Palette, pattern: PatternId): void {
  if (pattern === 'plain') return;
  const alpha = ctx.globalAlpha;
  ctx.save();
  bodyPath(ctx);
  ctx.clip();
  const ink = mix(p.shade, p.body, 0.15);
  if (pattern === 'spots') {
    ctx.fillStyle = ink;
    ctx.globalAlpha = alpha * 0.6;
    for (const [x, y, r] of [[-34, -14, 6], [-16, -4, 4.5], [4, -24, 5], [22, -6, 6.5], [-44, -26, 3.5], [36, -26, 4], [-4, 6, 3.5]]) {
      ellipse(ctx, x, y, r, r * 0.86);
      ctx.fill();
    }
  } else if (pattern === 'stripes') {
    ctx.strokeStyle = mix(p.shade, '#000000', 0.12);
    ctx.globalAlpha = alpha * 0.75;
    ctx.lineWidth = 6.5;
    for (const x of [-38, -22, -6]) {
      ctx.beginPath();
      ctx.moveTo(x - 6, -40);
      ctx.quadraticCurveTo(x + 8, -14, x - 2, 14);
      ctx.stroke();
    }
  } else if (pattern === 'belly') {
    ctx.fillStyle = p.light;
    ctx.globalAlpha = alpha * 0.75;
    ellipse(ctx, 22, 2, 30, 14, -0.12);
    ctx.fill();
  } else if (pattern === 'stars') {
    ctx.fillStyle = p.accent;
    ctx.globalAlpha = alpha * 0.85;
    for (const [x, y, r, rot] of [[-30, -14, 6.5, 0.2], [-6, 0, 5, -0.3], [-42, -28, 4, 0.5], [30, -18, 4.5, 0.1]]) {
      star(ctx, x, y, r, rot);
      ctx.fill();
    }
  } else if (pattern === 'split') {
    ctx.fillStyle = p.shade;
    ctx.globalAlpha = alpha * 0.7;
    ctx.beginPath();
    ctx.moveTo(-70, -6);
    ctx.bezierCurveTo(-30, 2, 10, -6, 60, -2);
    ctx.lineTo(60, 20);
    ctx.lineTo(-70, 20);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.globalAlpha = alpha;
}

function drawBody(ctx: CanvasRenderingContext2D, p: Palette, paint: DuckPaints, pattern: PatternId): void {
  bodyPath(ctx);
  ctx.fillStyle = paint.body;
  ctx.fill();
  drawPattern(ctx, p, pattern);

  const alpha = ctx.globalAlpha;
  // Tail feather crease
  ctx.strokeStyle = p.shade;
  ctx.globalAlpha = alpha * 0.55;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-49, -25);
  ctx.quadraticCurveTo(-43, -19, -35, -18);
  ctx.stroke();
  // Rim light along the back
  ctx.strokeStyle = p.light;
  ctx.globalAlpha = alpha * 0.8;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-50, -30);
  ctx.bezierCurveTo(-42, -24, -33, -22.5, -23, -24.5);
  ctx.bezierCurveTo(-14, -26, -7, -31, 0, -35);
  ctx.stroke();
  // Light bouncing off the water onto the chest
  ctx.globalAlpha = alpha * 0.3;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(46, -16);
  ctx.quadraticCurveTo(46, -2, 34, 4);
  ctx.stroke();
  ctx.globalAlpha = alpha;
}

function drawWing(
  ctx: CanvasRenderingContext2D,
  p: Palette,
  paint: DuckPaints,
  flap: number,
  speed: number,
  celebrate: boolean,
): void {
  const swing = celebrate ? 0.5 : 0.1 + 0.16 * Math.min(1.5, speed);
  const raise = celebrate ? 0.45 : 0.03 * speed;
  ctx.save();
  ctx.translate(12, -20);
  ctx.rotate(raise + Math.sin(flap) * swing);
  ctx.translate(-12, 20);
  ctx.beginPath();
  ctx.moveTo(15, -20);
  ctx.bezierCurveTo(8, -33, -18, -32, -38, -21);
  ctx.bezierCurveTo(-35, -17, -33, -15, -30, -14);
  ctx.bezierCurveTo(-29, -11, -27, -9, -23, -8);
  ctx.bezierCurveTo(-12, 3, 14, 1, 15, -20);
  ctx.closePath();
  ctx.fillStyle = paint.wing;
  ctx.fill();
  const alpha = ctx.globalAlpha;
  ctx.globalAlpha = alpha * 0.6;
  ctx.strokeStyle = p.shade;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-27, -15);
  ctx.quadraticCurveTo(-17, -13, -8, -16);
  ctx.moveTo(-20, -8.5);
  ctx.quadraticCurveTo(-11, -7, -3, -11);
  ctx.stroke();
  ctx.restore();
}

function drawHead(
  ctx: CanvasRenderingContext2D,
  p: Palette,
  paint: DuckPaints,
  pose: DuckPose,
  blink: boolean,
): void {
  const alpha = ctx.globalAlpha;
  const open = pose.celebrate ? 0.32 + 0.14 * Math.sin(pose.time * 11 + pose.seed) : 0;

  // Lower beak, hinged at the cheek
  ctx.save();
  ctx.translate(40, -50);
  ctx.rotate(open);
  ctx.fillStyle = mix(p.beak, '#7a1d08', 0.28);
  ctx.beginPath();
  ctx.moveTo(-3, -3);
  ctx.quadraticCurveTo(10, 1, 17, -1);
  ctx.quadraticCurveTo(14, 8, -2, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ellipse(ctx, 22, -56, 23.5, 23);
  ctx.fillStyle = paint.head;
  ctx.fill();
  ctx.strokeStyle = p.light;
  ctx.globalAlpha = alpha * 0.8;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(22, -56, 20.5, Math.PI * 1.08, Math.PI * 1.48);
  ctx.stroke();
  ctx.globalAlpha = alpha;

  // Upper beak
  ctx.save();
  ctx.translate(40, -52);
  ctx.rotate(-open * 0.35);
  ctx.translate(-40, 52);
  ctx.fillStyle = paint.beak;
  ctx.beginPath();
  ctx.moveTo(39, -61);
  ctx.bezierCurveTo(47, -62, 51, -56, 60, -56.5);
  ctx.bezierCurveTo(65, -56, 62, -50, 56, -49.5);
  ctx.bezierCurveTo(49, -47.5, 43, -47.5, 38, -50);
  ctx.bezierCurveTo(36, -54, 36, -58, 39, -61);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = mix(p.beak, '#5a1505', 0.5);
  ellipse(ctx, 48.5, -56.6, 1.5, 0.9, 0.3);
  ctx.fill();
  ctx.restore();

  // Cheek blush
  ctx.globalAlpha = alpha * 0.28;
  ctx.fillStyle = '#ff5d73';
  ellipse(ctx, 28, -46.5, 5.4, 3.5);
  ctx.fill();
  ctx.globalAlpha = alpha;

  // Eye
  if (pose.celebrate || blink) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    if (pose.celebrate) ctx.arc(31, -57.5, 4.6, Math.PI * 1.08, Math.PI * 1.92);
    else ctx.arc(31, -61.5, 4.6, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#ffffff';
    ellipse(ctx, 31, -60, 6, 7.2);
    ctx.fill();
    ctx.fillStyle = INK;
    ellipse(ctx, 32.2, -59.6, 4.3, 5.6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ellipse(ctx, 33.6, -62, 1.7, 1.9);
    ctx.fill();
    ellipse(ctx, 31, -57.2, 0.9, 0.9);
    ctx.fill();
  }
}

type Painter = (ctx: CanvasRenderingContext2D, p: Palette) => void;

function fillPath(ctx: CanvasRenderingContext2D, color: string, path: () => void): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  path();
  ctx.fill();
}

const ACCESSORY_PAINTERS: Record<DuckLook['accessory'], Painter | null> = {
  none: null,

  cap(ctx, p) {
    fillPath(ctx, mix(p.accent, '#000000', 0.22), () => {
      ctx.moveTo(34, -73);
      ctx.bezierCurveTo(46, -76, 57, -72, 58, -67);
      ctx.bezierCurveTo(50, -68, 42, -68, 34, -67);
    });
    fillPath(ctx, p.accent, () => {
      ctx.moveTo(0, -65);
      ctx.bezierCurveTo(0, -90, 40, -92, 43, -68);
      ctx.bezierCurveTo(30, -72, 14, -71, 0, -65);
    });
    ctx.strokeStyle = mix(p.accent, '#ffffff', 0.45);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(21, -84);
    ctx.quadraticCurveTo(16, -77, 15, -70);
    ctx.stroke();
    fillPath(ctx, mix(p.accent, '#ffffff', 0.45), () => ctx.arc(21, -84.5, 2.4, 0, TAU));
  },

  bow(ctx, p) {
    const dark = mix(p.accent, '#000000', 0.25);
    ctx.save();
    ctx.translate(10, -78);
    ctx.rotate(-0.35);
    for (const side of [-1, 1]) {
      fillPath(ctx, p.accent, () => {
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(side * 6, -13, side * 18, -13, side * 18, -3);
        ctx.bezierCurveTo(side * 19, 9, side * 8, 10, 0, 0);
      });
      fillPath(ctx, dark, () => ctx.ellipse(side * 9, -1, 4.5, 2, side * 0.25, 0, TAU));
    }
    fillPath(ctx, mix(p.accent, '#ffffff', 0.25), () => ctx.ellipse(0, 0, 4.4, 5, 0, 0, TAU));
    ctx.restore();
  },

  shades(ctx) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(2, -63);
    ctx.lineTo(24, -64);
    ctx.stroke();
    fillPath(ctx, INK, () => {
      ctx.moveTo(20, -68);
      ctx.lineTo(45, -67);
      ctx.bezierCurveTo(46, -54, 38, -51, 33, -52);
      ctx.bezierCurveTo(24, -52, 20, -57, 20, -68);
    });
    fillPath(ctx, 'rgba(130,215,255,.75)', () => {
      ctx.moveTo(25, -65);
      ctx.lineTo(32, -64.6);
      ctx.lineTo(27, -56);
      ctx.quadraticCurveTo(24, -59, 25, -65);
    });
  },

  crown(ctx, p) {
    fillPath(ctx, '#ffcf33', () => {
      ctx.moveTo(4, -73);
      ctx.lineTo(0, -94);
      ctx.lineTo(11, -84);
      ctx.lineTo(19, -99);
      ctx.lineTo(27, -85);
      ctx.lineTo(39, -95);
      ctx.lineTo(37, -74);
      ctx.quadraticCurveTo(20, -80, 4, -73);
    });
    ctx.strokeStyle = '#d58f0a';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    for (const [x, y] of [[0, -94], [19, -99], [39, -95]]) {
      fillPath(ctx, '#fff1b3', () => ctx.arc(x, y, 2.6, 0, TAU));
    }
    fillPath(ctx, mix(p.accent, '#ffffff', 0.1), () => ctx.ellipse(20, -82, 3, 3.6, 0, 0, TAU));
  },

  flower(ctx, p) {
    ctx.save();
    ctx.translate(7, -74);
    fillPath(ctx, '#3fa66a', () => ctx.ellipse(-9, 6, 7, 3.2, -0.6, 0, TAU));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      fillPath(ctx, i % 2 ? p.accent : mix(p.accent, '#ffffff', 0.25), () =>
        ctx.ellipse(Math.cos(a) * 7, Math.sin(a) * 7, 5.4, 4.2, a, 0, TAU),
      );
    }
    fillPath(ctx, p.accent === '#ffd23f' ? '#ffffff' : '#ffd23f', () => ctx.arc(0, 0, 4.2, 0, TAU));
    ctx.restore();
  },

  headphones(ctx, p) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(19, -57, 25, Math.PI * 1.04, Math.PI * 1.72);
    ctx.stroke();
    ctx.strokeStyle = mix(p.accent, '#ffffff', 0.2);
    ctx.lineWidth = 1.8;
    ctx.stroke();
    fillPath(ctx, INK, () => ctx.ellipse(5, -54, 8, 10.5, 0.08, 0, TAU));
    fillPath(ctx, p.accent, () => ctx.ellipse(6, -54, 5.4, 7.8, 0.08, 0, TAU));
    fillPath(ctx, 'rgba(255,255,255,.5)', () => ctx.ellipse(4.5, -57.5, 1.6, 2.6, 0.3, 0, TAU));
  },

  party(ctx, p) {
    ctx.save();
    ctx.translate(17, -73);
    ctx.rotate(-0.16);
    const cone = () => {
      ctx.moveTo(-14, 2);
      ctx.lineTo(0, -29);
      ctx.lineTo(14, 2);
      ctx.quadraticCurveTo(0, -4, -14, 2);
    };
    fillPath(ctx, p.accent, cone);
    ctx.save();
    ctx.beginPath();
    cone();
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = 3.6;
    for (let y = -22; y < 10; y += 10) {
      ctx.beginPath();
      ctx.moveTo(-15, y + 5);
      ctx.lineTo(15, y - 5);
      ctx.stroke();
    }
    ctx.restore();
    const pom = p.accent === '#ffd23f' ? '#ff5a36' : '#ffd23f';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      fillPath(ctx, pom, () => ctx.arc(Math.cos(a) * 2.6, -29 + Math.sin(a) * 2.6, 2.4, 0, TAU));
    }
    ctx.restore();
  },

  beanie(ctx, p) {
    fillPath(ctx, mix(p.accent, '#ffffff', 0.55), () => ctx.arc(17, -91, 6, 0, TAU));
    fillPath(ctx, p.accent, () => {
      ctx.moveTo(-1, -66);
      ctx.bezierCurveTo(-2, -95, 40, -97, 43, -69);
      ctx.closePath();
    });
    ctx.strokeStyle = mix(p.accent, '#000000', 0.28);
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(2, -67);
    ctx.quadraticCurveTo(21, -75, 41, -70);
    ctx.stroke();
    ctx.strokeStyle = mix(p.accent, '#ffffff', 0.25);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const x = 4 + i * 7;
      const y = -68 - Math.sin((i / 5) * Math.PI) * 3 - i * 0.4;
      ctx.moveTo(x, y - 3);
      ctx.lineTo(x, y + 3);
    }
    ctx.stroke();
  },

  tophat(ctx, p) {
    ctx.save();
    ctx.translate(19, -75);
    ctx.rotate(-0.1);
    fillPath(ctx, '#2b3245', () => {
      ctx.moveTo(-13, 0);
      ctx.lineTo(-15, -27);
      ctx.quadraticCurveTo(0, -31, 15, -27);
      ctx.lineTo(13, 0);
    });
    fillPath(ctx, p.accent, () => {
      ctx.moveTo(-13, -1);
      ctx.lineTo(-13.6, -9);
      ctx.quadraticCurveTo(0, -6, 13.6, -9);
      ctx.lineTo(13, -1);
    });
    fillPath(ctx, '#1b2133', () => ctx.ellipse(0, 0, 23, 4.6, 0, 0, TAU));
    fillPath(ctx, 'rgba(255,255,255,.22)', () => ctx.ellipse(-9, -18, 1.8, 7, 0.05, 0, TAU));
    ctx.restore();
  },

  // ── Themed headwear: same light from the upper left, same soft outlines ──

  pirate(ctx) {
    ctx.save();
    ctx.translate(19, -76);
    ctx.rotate(-0.08);
    const hat = () => {
      ctx.moveTo(-27, 2);
      ctx.bezierCurveTo(-24, -8, -16, -6, -13, -14);
      ctx.bezierCurveTo(-8, -25, 8, -25, 13, -14);
      ctx.bezierCurveTo(16, -6, 24, -8, 27, 2);
      ctx.quadraticCurveTo(0, -6, -27, 2);
    };
    fillPath(ctx, '#232838', hat);
    ctx.strokeStyle = '#e2b13c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-25, 0.5);
    ctx.quadraticCurveTo(0, -7.5, 25, 0.5);
    ctx.stroke();
    // Skull badge
    fillPath(ctx, '#f4f1e8', () => ctx.ellipse(0, -13, 4.6, 4.2, 0, 0, TAU));
    ctx.strokeStyle = '#f4f1e8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-5.5, -6);
    ctx.lineTo(5.5, -1.5);
    ctx.moveTo(5.5, -6);
    ctx.lineTo(-5.5, -1.5);
    ctx.stroke();
    fillPath(ctx, '#232838', () => {
      ctx.arc(-1.6, -13.4, 1.1, 0, TAU);
      ctx.arc(1.6, -13.4, 1.1, 0, TAU);
    });
    fillPath(ctx, 'rgba(255,255,255,.14)', () => ctx.ellipse(-8, -15, 2, 5, -0.5, 0, TAU));
    ctx.restore();
  },

  wizard(ctx) {
    ctx.save();
    ctx.translate(18, -74);
    ctx.rotate(-0.12);
    const cone = () => {
      ctx.moveTo(-14, 0);
      ctx.bezierCurveTo(-9, -18, -4, -32, 4, -44);
      ctx.quadraticCurveTo(11, -46, 15, -40);
      ctx.quadraticCurveTo(8, -40, 6, -34);
      ctx.bezierCurveTo(8, -20, 12, -10, 14, 0);
    };
    fillPath(ctx, '#3c3a8f', cone);
    fillPath(ctx, 'rgba(255,255,255,.16)', () => ctx.ellipse(-3, -16, 2, 10, 0.3, 0, TAU));
    ctx.fillStyle = '#ffd23f';
    star(ctx, 1, -15, 4.2, 0.2);
    ctx.fill();
    star(ctx, 6, -28, 2.6, -0.3);
    ctx.fill();
    fillPath(ctx, '#2c2a70', () => ctx.ellipse(0, 0, 22, 4.8, 0, 0, TAU));
    ctx.restore();
  },

  cowboy(ctx, p) {
    ctx.save();
    ctx.translate(19, -74);
    ctx.rotate(-0.06);
    const leather = '#a8693a';
    fillPath(ctx, mix(leather, '#000000', 0.25), () => ctx.ellipse(0, 1, 29, 6.5, 0, 0, TAU));
    fillPath(ctx, leather, () => {
      ctx.moveTo(-13, 0);
      ctx.bezierCurveTo(-15, -14, -12, -22, -6, -21);
      ctx.quadraticCurveTo(0, -16, 6, -21);
      ctx.bezierCurveTo(12, -22, 15, -14, 13, 0);
    });
    fillPath(ctx, p.accent, () => {
      ctx.moveTo(-13.4, -1);
      ctx.lineTo(-13.8, -6);
      ctx.quadraticCurveTo(0, -4, 13.8, -6);
      ctx.lineTo(13.4, -1);
    });
    // Brim curls up at both ends
    fillPath(ctx, mix(leather, '#ffffff', 0.12), () => {
      ctx.moveTo(-30, -1);
      ctx.quadraticCurveTo(-31, -9, -25, -7);
      ctx.quadraticCurveTo(0, 2, 25, -7);
      ctx.quadraticCurveTo(31, -9, 30, -1);
      ctx.quadraticCurveTo(0, 7, -30, -1);
    });
    fillPath(ctx, 'rgba(255,255,255,.18)', () => ctx.ellipse(-7, -13, 1.6, 5, 0.1, 0, TAU));
    ctx.restore();
  },

  ninja(ctx) {
    const band = '#d9363e';
    // Tails flutter behind the head
    fillPath(ctx, mix(band, '#000000', 0.2), () => {
      ctx.moveTo(-1, -68);
      ctx.bezierCurveTo(-10, -70, -16, -64, -22, -66);
      ctx.lineTo(-19, -60);
      ctx.bezierCurveTo(-13, -60, -8, -62, -1, -62);
      ctx.moveTo(-1, -66);
      ctx.bezierCurveTo(-8, -60, -12, -52, -19, -50);
      ctx.lineTo(-14, -46);
      ctx.bezierCurveTo(-9, -50, -5, -56, 1, -61);
    });
    ctx.strokeStyle = band;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(22, -56, 23.6, Math.PI * 1.03, Math.PI * 1.78);
    ctx.stroke();
    fillPath(ctx, '#d9dde3', () => ctx.ellipse(27, -77, 5.5, 3.2, 0.32, 0, TAU));
    ctx.strokeStyle = '#7d8594';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(24, -78.5);
    ctx.lineTo(30, -75.5);
    ctx.stroke();
  },

  racer(ctx, p) {
    const shell = p.accent;
    ctx.save();
    ellipse(ctx, 21, -57, 26.5, 26);
    ctx.clip();
    fillPath(ctx, shell, () => ctx.rect(-10, -90, 64, 26));
    fillPath(ctx, '#ffffff', () => ctx.rect(-10, -82, 64, 5));
    ctx.restore();
    fillPath(ctx, mix(shell, '#000000', 0.25), () => ctx.rect(-5.5, -65, 54, 3.5));
    // Raised visor
    fillPath(ctx, '#1e2f45', () => {
      ctx.moveTo(30, -74);
      ctx.quadraticCurveTo(42, -76, 50, -69);
      ctx.lineTo(48, -65);
      ctx.quadraticCurveTo(38, -69, 29, -67);
    });
    fillPath(ctx, 'rgba(150,220,255,.55)', () => ctx.ellipse(41, -71, 5, 1.4, 0.15, 0, TAU));
    fillPath(ctx, 'rgba(255,255,255,.3)', () => ctx.ellipse(8, -80, 6, 2.4, -0.5, 0, TAU));
  },

  detective(ctx) {
    const tweed = '#8a6a48';
    fillPath(ctx, mix(tweed, '#000000', 0.2), () => {
      ctx.moveTo(34, -70);
      ctx.quadraticCurveTo(48, -72, 52, -65);
      ctx.quadraticCurveTo(42, -66, 33, -65);
      ctx.moveTo(2, -66);
      ctx.quadraticCurveTo(-8, -66, -11, -60);
      ctx.quadraticCurveTo(-3, -62, 4, -62);
    });
    const dome = () => {
      ctx.moveTo(0, -65);
      ctx.bezierCurveTo(-1, -92, 42, -94, 44, -67);
      ctx.quadraticCurveTo(22, -71, 0, -65);
    };
    fillPath(ctx, tweed, dome);
    ctx.save();
    ctx.beginPath();
    dome();
    ctx.clip();
    ctx.strokeStyle = 'rgba(60,40,20,.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let x = -4; x < 48; x += 7) {
      ctx.moveTo(x, -95);
      ctx.lineTo(x + 4, -60);
    }
    for (let y = -88; y < -62; y += 7) {
      ctx.moveTo(-4, y);
      ctx.lineTo(48, y - 2);
    }
    ctx.stroke();
    ctx.restore();
    fillPath(ctx, mix(tweed, '#ffffff', 0.3), () => ctx.arc(21, -86, 2.6, 0, TAU));
  },

  viking(ctx) {
    const horn = (dir: number) => {
      fillPath(ctx, '#f1e6cc', () => {
        ctx.moveTo(dir > 0 ? 38 : 4, -72);
        ctx.bezierCurveTo(dir > 0 ? 48 : -6, -76, dir > 0 ? 52 : -10, -88, dir > 0 ? 46 : -4, -98);
        ctx.bezierCurveTo(dir > 0 ? 46 : -4, -88, dir > 0 ? 40 : 4, -82, dir > 0 ? 34 : 9, -79);
      });
    };
    horn(-1);
    fillPath(ctx, '#9aa6b2', () => {
      ctx.moveTo(-1, -66);
      ctx.bezierCurveTo(-2, -95, 44, -96, 45, -68);
      ctx.quadraticCurveTo(22, -73, -1, -66);
    });
    fillPath(ctx, 'rgba(255,255,255,.35)', () => ctx.ellipse(10, -82, 6, 2.6, -0.6, 0, TAU));
    ctx.strokeStyle = '#6d7885';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(1, -68);
    ctx.quadraticCurveTo(22, -75, 43, -70);
    ctx.moveTo(22, -91);
    ctx.lineTo(22, -73);
    ctx.stroke();
    for (const x of [8, 22, 36]) fillPath(ctx, '#d8dee5', () => ctx.arc(x, x === 22 ? -73 : -71, 1.3, 0, TAU));
    horn(1);
  },

  astronaut(ctx) {
    // Collar ring, then a glass bubble that lets the face show through
    fillPath(ctx, '#e8edf3', () => ctx.ellipse(20, -33, 24, 6.5, -0.12, 0, TAU));
    fillPath(ctx, '#b9c4d0', () => ctx.ellipse(20, -31.5, 24, 4, -0.12, 0, Math.PI));
    ellipse(ctx, 23, -57, 30, 29);
    ctx.fillStyle = 'rgba(190,230,255,.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(23, -57, 25, Math.PI * 1.12, Math.PI * 1.42);
    ctx.stroke();
    fillPath(ctx, 'rgba(255,255,255,.7)', () => ctx.ellipse(41, -74, 2.4, 1.6, 0.6, 0, TAU));
  },
};
