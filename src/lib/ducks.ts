import type { AccessoryId, DuckLook, PaletteId, Participant, PatternId } from '../types';
import { shuffled } from './race';

export interface Palette {
  id: PaletteId;
  name: string;
  body: string;
  shade: string;
  light: string;
  beak: string;
  accent: string;
}

export const PALETTES: readonly Palette[] = [
  { id: 'sunny', name: 'Sunny', body: '#ffd23f', shade: '#eda51b', light: '#fff0a6', beak: '#ff7a2f', accent: '#1b9aaa' },
  { id: 'coral', name: 'Coral', body: '#ff7b61', shade: '#dd4a35', light: '#ffc0ae', beak: '#ffc93c', accent: '#14535f' },
  { id: 'mint', name: 'Mint', body: '#7fe3bd', shade: '#3cb389', light: '#d8fbec', beak: '#ff9442', accent: '#ff5a7a' },
  { id: 'sky', name: 'Sky', body: '#6cc5f7', shade: '#2f8ed0', light: '#cdeeff', beak: '#ffb52e', accent: '#ff5a36' },
  { id: 'bubblegum', name: 'Bubblegum', body: '#ff9acb', shade: '#e05b9c', light: '#ffdcee', beak: '#ffb238', accent: '#6b4fd8' },
  { id: 'lavender', name: 'Lavender', body: '#b9a2f5', shade: '#8264d6', light: '#e8dfff', beak: '#ffae3d', accent: '#ffd23f' },
  { id: 'lime', name: 'Lime', body: '#bfe34a', shade: '#86ad1c', light: '#effbb4', beak: '#ff8633', accent: '#d6336c' },
  { id: 'snow', name: 'Snow', body: '#f8fbfd', shade: '#b5cad8', light: '#ffffff', beak: '#ff9b30', accent: '#e63946' },
  { id: 'tangerine', name: 'Tangerine', body: '#ff9f3c', shade: '#dd6a12', light: '#ffd9a1', beak: '#e5432d', accent: '#1f7a8c' },
  { id: 'midnight', name: 'Midnight', body: '#4c5f94', shade: '#28365f', light: '#94a7d8', beak: '#ffc23a', accent: '#ff6b8b' },
  { id: 'cherry', name: 'Cherry', body: '#e0405c', shade: '#a81c3a', light: '#ff9aa9', beak: '#ffbf3f', accent: '#ffe9b8' },
  { id: 'teal', name: 'Teal', body: '#2fb9b4', shade: '#12807f', light: '#a2ece6', beak: '#ffa033', accent: '#ffd23f' },
];

export const ACCESSORIES: readonly { id: AccessoryId; name: string; theme?: true }[] = [
  { id: 'none', name: 'No accessory' },
  { id: 'cap', name: 'Cap' },
  { id: 'bow', name: 'Bow' },
  { id: 'shades', name: 'Shades' },
  { id: 'crown', name: 'Crown' },
  { id: 'flower', name: 'Flower' },
  { id: 'headphones', name: 'Headphones' },
  { id: 'party', name: 'Party hat' },
  { id: 'beanie', name: 'Beanie' },
  { id: 'tophat', name: 'Top hat' },
  { id: 'pirate', name: 'Pirate', theme: true },
  { id: 'wizard', name: 'Wizard', theme: true },
  { id: 'cowboy', name: 'Cowboy', theme: true },
  { id: 'ninja', name: 'Ninja', theme: true },
  { id: 'racer', name: 'Racer', theme: true },
  { id: 'detective', name: 'Detective', theme: true },
  { id: 'viking', name: 'Viking', theme: true },
  { id: 'astronaut', name: 'Astronaut', theme: true },
];

export const PATTERNS: readonly { id: PatternId; name: string }[] = [
  { id: 'plain', name: 'Plain' },
  { id: 'spots', name: 'Spots' },
  { id: 'stripes', name: 'Stripes' },
  { id: 'belly', name: 'Belly patch' },
  { id: 'stars', name: 'Stars' },
  { id: 'split', name: 'Two-tone' },
];

const paletteById = new Map(PALETTES.map((p) => [p.id, p]));

export function getPalette(id: PaletteId): Palette {
  return paletteById.get(id) ?? PALETTES[0];
}

/** Readable text colour for a label sitting on `hex`. */
export function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const luma = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return luma > 125 ? '#0d2f37' : '#ffffff';
}

export const MAX_DUCKS = 100;
export const MIN_DUCKS = 2;
export const MAX_NAME_LENGTH = 40;

const SAMPLE_NAMES = ['Ana', 'Ben', 'Carlo', 'Dani', 'Eli', 'Faye', 'Gino', 'Hana'];

const lookKey = (l: DuckLook) => `${l.palette}/${l.accessory}`;
const countOf = <T,>(items: readonly T[], item: T) => items.reduce((n, i) => (i === item ? n + 1 : n), 0);

/**
 * Picks a palette + accessory pair nobody in `taken` has. It favours the least
 * used colours and accessories, so small groups are easy to tell apart.
 * There are 216 pairs and at most 100 ducks, so one is always free.
 * The pattern is extra flair on top: about half the ducks stay plain.
 */
export function uniqueLook(taken: readonly DuckLook[]): DuckLook {
  const used = new Set(taken.map(lookKey));
  const palettes = taken.map((l) => l.palette);
  const accessories = taken.map((l) => l.accessory);
  let best: DuckLook = { palette: 'sunny', accessory: 'none', pattern: 'plain' };
  let bestScore = Infinity;
  for (const { id: palette } of PALETTES) {
    const paletteUses = countOf(palettes, palette);
    for (const { id: accessory } of ACCESSORIES) {
      if (used.has(`${palette}/${accessory}`)) continue;
      const score = paletteUses * 3 + countOf(accessories, accessory) + Math.random();
      if (score < bestScore) {
        bestScore = score;
        best = { palette, accessory, pattern: 'plain' };
      }
    }
  }
  best.pattern = Math.random() < 0.5 ? 'plain' : PATTERNS[1 + Math.floor(Math.random() * (PATTERNS.length - 1))].id;
  return best;
}

export const sameLook = (a: DuckLook, b: DuckLook) =>
  a.palette === b.palette && a.accessory === b.accessory && a.pattern === b.pattern;

let idCounter = 0;
export function newId(): string {
  return `${Date.now().toString(36)}-${(idCounter++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Appends participants with unique looks, up to the cap. */
export function addParticipants(existing: readonly Participant[], names: readonly string[]): Participant[] {
  const out = existing.slice();
  for (const name of names) {
    if (out.length >= MAX_DUCKS) break;
    out.push({ id: newId(), name: cleanName(name) || `Duck ${out.length + 1}`, look: uniqueLook(out.map((p) => p.look)) });
  }
  return out;
}

export function withNewLooks(people: readonly Participant[]): Participant[] {
  const looks: DuckLook[] = [];
  for (let i = 0; i < people.length; i++) looks.push(uniqueLook(looks));
  const mixed = shuffled(looks, Math.random);
  return people.map((p, i) => ({ ...p, look: mixed[i] }));
}

export function sampleParticipants(): Participant[] {
  return addParticipants([], SAMPLE_NAMES);
}

export function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH).trim();
}

/** Splits pasted text on new lines, commas, semicolons and tabs. */
export function parseNames(text: string): string[] {
  return text.split(/[\r\n,;\t]+/).map(cleanName).filter(Boolean);
}

export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

/** 8.166 → "8.17 s" */
export function formatSeconds(seconds: number): string {
  return `${(Math.round(seconds * 100) / 100).toFixed(2)} s`;
}

/** 75.306 → "01:15.31" */
export function formatTime(seconds: number): string {
  const cs = Math.round(seconds * 100);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(cs / 6000))}:${pad(Math.floor(cs / 100) % 60)}.${pad(cs % 100)}`;
}
