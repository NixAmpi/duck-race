import type { EnvironmentId } from '../types';

/** Everything that differs between race venues: colours, light and scenery. */
export interface Environment {
  id: EnvironmentId;
  name: string;
  /** One line for the venue picker. */
  tagline: string;
  /** Background sound under the race: water plus birds, distant town or crickets. */
  ambience: 'birds' | 'town' | 'crickets';
  sky: readonly [string, string, string];
  /** Sun or moon. x is a fraction of the width, y a fraction of the horizon height. */
  body: { kind: 'sun' | 'moon'; x: number; y: number; r: number; color: string; glow: string };
  rays: boolean;
  stars: boolean;
  fireflies: boolean;
  cloud: string | null;
  far: string;
  farKind: 'mountains' | 'skyline';
  near: string;
  haze: string;
  ground: readonly [string, string];
  deck: { top: string; face: string; edge: string; line: string };
  scenery: 'trees' | 'houses' | 'pines';
  sceneryColors: readonly string[];
  decor: 'pennants' | 'lamps' | 'lanterns';
  water: readonly [string, string, string];
  laneTint: string;
  /** "r,g,b" of ripple highlights. */
  ripple: string;
  rippleAlpha: number;
  /** Strength of the mirrored bank in the water. */
  reflection: number;
  glint: string;
  glintAlpha: number;
  /** How wide the sun or moon path on the water spreads. */
  glintSpread: number;
  pad: string;
  /** Colour grade over the whole scene, so ducks and props share the light. */
  grade: { color: string; mode: GlobalCompositeOperation } | null;
  vignette: string;
  sign: { board: string; ink: string };
}

export const ENVIRONMENTS: readonly Environment[] = [
  {
    id: 'lagoon',
    name: 'Lagoon',
    tagline: 'Bright morning water, pennants and pines',
    ambience: 'birds',
    sky: ['#4fb0e3', '#9fd8f1', '#e4f5f0'],
    body: { kind: 'sun', x: 0.26, y: 0.5, r: 24, color: '#fffbe6', glow: '255,240,180' },
    rays: true,
    stars: false,
    fireflies: false,
    cloud: 'rgba(255,255,255,.88)',
    far: '#9cc9cf',
    farKind: 'mountains',
    near: '#78b98c',
    haze: 'rgba(228,244,240,.7)',
    ground: ['#7fbd73', '#58a062'],
    deck: { top: '#ecd7a6', face: '#c89c60', edge: '#a77b45', line: 'rgba(140,96,48,.35)' },
    scenery: 'trees',
    sceneryColors: ['#3f9464', '#2c7c5a', '#7d5a3f', 'rgba(196,236,160,.35)'],
    decor: 'pennants',
    water: ['#7ad6dc', '#2fa8bd', '#0b6c86'],
    laneTint: 'rgba(255,255,255,.06)',
    ripple: '255,255,255',
    rippleAlpha: 1,
    reflection: 0.36,
    glint: '#fffbe8',
    glintAlpha: 0.5,
    glintSpread: 0.7,
    pad: '#4c9a5c',
    grade: null,
    vignette: 'rgba(4,40,54,.28)',
    sign: { board: '#ffffff', ink: '#13505c' },
  },
  {
    id: 'sunset',
    name: 'Sunset Canal',
    tagline: 'Golden hour between canal houses and lamps',
    ambience: 'town',
    sky: ['#34428a', '#dc7480', '#ffc884'],
    body: { kind: 'sun', x: 0.68, y: 0.94, r: 32, color: '#fff0c4', glow: '255,170,100' },
    rays: true,
    stars: false,
    fireflies: false,
    cloud: 'rgba(255,196,170,.7)',
    far: '#9a6488',
    farKind: 'skyline',
    near: '#7d5a80',
    haze: 'rgba(255,186,150,.5)',
    ground: ['#8c6a73', '#6e5260'],
    deck: { top: '#cfae9e', face: '#8e6c6c', edge: '#6c4f55', line: 'rgba(70,40,50,.35)' },
    scenery: 'houses',
    sceneryColors: ['#c96d5b', '#e2a46c', '#9c7398', '#d98a6d', '#7f8fa6', '#e7c48c'],
    decor: 'lamps',
    water: ['#f4ad84', '#9a6f97', '#38457a'],
    laneTint: 'rgba(255,230,200,.05)',
    ripple: '255,226,190',
    rippleAlpha: 0.85,
    reflection: 0.42,
    glint: '#ffe2a8',
    glintAlpha: 0.9,
    glintSpread: 1,
    pad: '#5b8150',
    grade: { color: '#ffe8d6', mode: 'multiply' },
    vignette: 'rgba(40,14,40,.34)',
    sign: { board: '#fff4e6', ink: '#5a2f45' },
  },
  {
    id: 'moonlit',
    name: 'Moonlit Lake',
    tagline: 'Lanterns, fireflies and a full moon',
    ambience: 'crickets',
    sky: ['#0a1534', '#1d2f5e', '#3e5688'],
    body: { kind: 'moon', x: 0.74, y: 0.42, r: 19, color: '#f6f1d6', glow: '200,215,255' },
    rays: false,
    stars: true,
    fireflies: true,
    cloud: 'rgba(130,150,200,.3)',
    far: '#24376a',
    farKind: 'mountains',
    near: '#1b2c55',
    haze: 'rgba(80,104,165,.45)',
    ground: ['#1e3352', '#15263f'],
    deck: { top: '#646b88', face: '#40465e', edge: '#2c3146', line: 'rgba(20,24,40,.5)' },
    scenery: 'pines',
    sceneryColors: ['#12234a', 'rgba(160,185,240,.5)'],
    decor: 'lanterns',
    water: ['#41679e', '#21437a', '#0b1b40'],
    laneTint: 'rgba(160,190,255,.05)',
    ripple: '200,218,255',
    rippleAlpha: 0.75,
    reflection: 0.5,
    glint: '#eef2ff',
    glintAlpha: 0.85,
    glintSpread: 0.45,
    pad: '#2f6553',
    grade: { color: '#a3b4e6', mode: 'multiply' },
    vignette: 'rgba(2,6,20,.5)',
    sign: { board: '#dfe6f5', ink: '#1b2a4a' },
  },
];

export function getEnvironment(id: EnvironmentId): Environment {
  return ENVIRONMENTS.find((e) => e.id === id) ?? ENVIRONMENTS[0];
}

/** Small static picture of a venue, for the picker. */
export function drawEnvironmentThumb(ctx: CanvasRenderingContext2D, env: Environment, w: number, h: number): void {
  const horizon = h * 0.5;
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, env.sky[0]);
  sky.addColorStop(0.6, env.sky[1]);
  sky.addColorStop(1, env.sky[2]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon + 2);

  const bx = w * env.body.x;
  const by = horizon * env.body.y;
  const glow = ctx.createRadialGradient(bx, by, 0, bx, by, h * 0.5);
  glow.addColorStop(0, `rgba(${env.body.glow},.7)`);
  glow.addColorStop(1, `rgba(${env.body.glow},0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, horizon);
  ctx.fillStyle = env.body.color;
  ctx.beginPath();
  ctx.arc(bx, by, h * 0.07, 0, Math.PI * 2);
  ctx.fill();
  if (env.stars) {
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    for (let i = 0; i < 18; i++) ctx.fillRect(((i * 53) % 97) / 97 * w, ((i * 31) % 41) / 41 * horizon * 0.8, 1, 1);
  }

  ctx.fillStyle = env.far;
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  for (let x = 0; x <= w; x += 4) {
    const y = env.farKind === 'skyline'
      ? horizon - (6 + ((Math.floor(x / 8) * 37) % 11)) * (h / 70)
      : horizon - (8 + 7 * Math.sin(x * 0.07) + 4 * Math.sin(x * 0.19)) * (h / 70);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, horizon);
  ctx.fill();
  ctx.fillStyle = env.ground[1];
  ctx.fillRect(0, horizon - 2, w, h * 0.06);
  ctx.fillStyle = env.deck.top;
  ctx.fillRect(0, horizon + h * 0.04, w, h * 0.03);

  const water = ctx.createLinearGradient(0, horizon + h * 0.07, 0, h);
  water.addColorStop(0, env.water[0]);
  water.addColorStop(0.4, env.water[1]);
  water.addColorStop(1, env.water[2]);
  ctx.fillStyle = water;
  ctx.fillRect(0, horizon + h * 0.07, w, h);
  ctx.strokeStyle = env.glint;
  ctx.globalAlpha = env.glintAlpha * 0.8;
  ctx.lineWidth = 1;
  for (let i = 0; i < 7; i++) {
    const y = horizon + h * 0.1 + i * h * 0.055;
    const half = 3 + i * 2.2 * env.glintSpread;
    ctx.beginPath();
    ctx.moveTo(bx - half, y);
    ctx.lineTo(bx + half, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (env.grade) {
    ctx.globalCompositeOperation = env.grade.mode;
    ctx.fillStyle = env.grade.color;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
}
