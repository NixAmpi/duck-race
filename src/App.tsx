import { MotionConfig } from 'framer-motion';
import { useCallback, useEffect, useState } from 'react';
import { RaceScreen } from './components/RaceScreen';
import { ResultsScreen, type RaceResult } from './components/ResultsScreen';
import { SetupScreen } from './components/SetupScreen';
import { Toast, useToast } from './components/Toast';
import { useLocalStorage } from './hooks/useLocalStorage';
import { ENVIRONMENTS } from './render/environments';
import { audio } from './lib/audio';
import { ACCESSORIES, MAX_DUCKS, MIN_DUCKS, PALETTES, PATTERNS, cleanName, newId, sampleParticipants } from './lib/ducks';
import type { DuckLook, Participant, Placement, RaceRecord, RaceSettings, RaceStats } from './types';

const MAX_HISTORY = 50;
export const DEFAULT_SETTINGS: RaceSettings = {
  duration: 15, removeWinner: false, sfx: true, music: true, volume: 0.7, musicVolume: 0.8, sfxVolume: 1,
  environment: 'lagoon', quality: 'auto', camera: 'cinematic', labels: 'auto', announcer: true, motion: 'system',
};

// ── Validation of saved data ──

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const boolOr = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const unitOr = (v: unknown, fallback: number) => (isFiniteNumber(v) ? Math.min(1, Math.max(0, v)) : fallback);
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;

/** A saved look, or null. Looks saved before patterns existed are plain. */
function parseLook(v: unknown): DuckLook | null {
  if (!isObject(v)) return null;
  const palette = PALETTES.find((p) => p.id === v.palette)?.id;
  const accessory = ACCESSORIES.find((a) => a.id === v.accessory)?.id;
  if (!palette || !accessory) return null;
  return { palette, accessory, pattern: PATTERNS.find((p) => p.id === v.pattern)?.id ?? 'plain' };
}

function parseParticipants(raw: unknown): Participant[] {
  // An empty list is valid: the user cleared it.
  if (!Array.isArray(raw)) return sampleParticipants();
  const seen = new Set<string>();
  const people: Participant[] = [];
  for (const item of raw as unknown[]) {
    const look = isObject(item) ? parseLook(item.look) : null;
    if (!isObject(item) || typeof item.id !== 'string' || typeof item.name !== 'string' || !look) {
      return sampleParticipants();
    }
    if (seen.has(item.id) || people.length >= MAX_DUCKS) continue;
    seen.add(item.id);
    people.push({ id: item.id, name: cleanName(item.name) || `Duck ${people.length + 1}`, look });
  }
  return people;
}

function parseSettings(raw: unknown): RaceSettings {
  if (!isObject(raw)) return DEFAULT_SETTINGS;
  const d = DEFAULT_SETTINGS;
  return {
    duration: isFiniteNumber(raw.duration) ? Math.min(60, Math.max(5, Math.round(raw.duration))) : d.duration,
    removeWinner: boolOr(raw.removeWinner, d.removeWinner),
    sfx: boolOr(raw.sfx, d.sfx),
    music: boolOr(raw.music, d.music),
    volume: unitOr(raw.volume, d.volume),
    musicVolume: unitOr(raw.musicVolume, d.musicVolume),
    sfxVolume: unitOr(raw.sfxVolume, d.sfxVolume),
    environment: ENVIRONMENTS.find((e) => e.id === raw.environment)?.id ?? d.environment,
    quality: oneOf(raw.quality, ['auto', 'low', 'medium', 'high', 'ultra'], d.quality),
    camera: oneOf(raw.camera, ['cinematic', 'leader', 'wide', 'steady'], d.camera),
    labels: oneOf(raw.labels, ['auto', 'leaders', 'off'], d.labels),
    announcer: boolOr(raw.announcer, d.announcer),
    motion: oneOf(raw.motion, ['system', 'reduce', 'full'], d.motion),
  };
}

function parsePlacement(v: unknown): Placement | null {
  if (!isObject(v)) return null;
  const look = parseLook(v.look);
  if (!look || typeof v.id !== 'string' || typeof v.name !== 'string' || !isFiniteNumber(v.place)) return null;
  if (v.time !== null && !isFiniteNumber(v.time)) return null;
  return { id: v.id, name: v.name, look, place: v.place, time: v.time };
}

function parseRecord(v: unknown): RaceRecord | null {
  if (!isObject(v) || typeof v.id !== 'string' || !isFiniteNumber(v.at) || !isFiniteNumber(v.ducks)) return null;
  if (!isFiniteNumber(v.duration) || !Array.isArray(v.podium) || v.podium.length === 0) return null;
  const podium = (v.podium as unknown[]).map(parsePlacement);
  if (podium.some((p) => p === null)) return null;
  return { id: v.id, at: v.at, ducks: v.ducks, duration: v.duration, podium: podium as Placement[] };
}

const parseHistory = (raw: unknown): RaceRecord[] =>
  Array.isArray(raw) ? raw.map(parseRecord).filter((r): r is RaceRecord => r !== null).slice(0, MAX_HISTORY) : [];

// ── App ──

type Screen = 'setup' | 'race' | 'results';

export default function App() {
  const [participants, setParticipants] = useLocalStorage('duckrace.participants', parseParticipants);
  const [settings, setSettings] = useLocalStorage('duckrace.settings', parseSettings);
  const [history, setHistory] = useLocalStorage('duckrace.history', parseHistory);
  const [screen, setScreen] = useState<Screen>('setup');
  const [racers, setRacers] = useState<Participant[]>([]);
  const [result, setResult] = useState<RaceResult | null>(null);
  const { message, notify } = useToast();

  const patchSettings = useCallback(
    (change: Partial<RaceSettings>) => setSettings((s) => ({ ...s, ...change })),
    [setSettings],
  );

  useEffect(() => {
    audio.configure(settings);
  }, [settings]);

  // CSS animations follow the same motion choice as Framer and the canvas.
  useEffect(() => {
    document.documentElement.dataset.motion = settings.motion;
  }, [settings.motion]);

  // Browsers only allow sound after a gesture.
  useEffect(() => {
    const unlock = () => audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('click', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('click', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Braces matter: newer browsers return a promise here, which React would take as a cleanup.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  const startRace = (people: Participant[]) => {
    if (people.length < MIN_DUCKS) return;
    const named = people.map((p, i) => ({ ...p, name: cleanName(p.name) || `Duck ${i + 1}` }));
    setParticipants(named);
    setRacers(named);
    setScreen('race');
    audio.quack();
  };

  const finishRace = (placements: Placement[], stats: RaceStats) => {
    const record: RaceRecord = {
      id: newId(),
      at: Date.now(),
      ducks: placements.length,
      duration: settings.duration,
      podium: placements.slice(0, 3),
    };
    setHistory((list) => [record, ...list].slice(0, MAX_HISTORY));

    let removed: RaceResult['removed'] = null;
    if (settings.removeWinner) {
      const index = participants.findIndex((p) => p.id === placements[0].id);
      if (index >= 0) {
        removed = { participant: participants[index], index };
        setParticipants(participants.filter((_, i) => i !== index));
      }
    }
    setResult({ placements, stats, autoRemove: settings.removeWinner, removed });
    setScreen('results');
  };

  const undoRemove = () => {
    const removed = result?.removed;
    if (!removed) return;
    setParticipants((list) => [...list.slice(0, removed.index), removed.participant, ...list.slice(removed.index)]);
    setResult({ ...result, removed: null });
  };

  const reducedMotion = settings.motion === 'reduce' ? 'always' : settings.motion === 'full' ? 'never' : 'user';

  return (
    <MotionConfig reducedMotion={reducedMotion}>
      {screen === 'setup' && (
        <SetupScreen
          participants={participants}
          settings={settings}
          history={history}
          onParticipants={setParticipants}
          onSettings={patchSettings}
          onClearHistory={() => setHistory([])}
          onStart={() => startRace(participants)}
          notify={notify}
        />
      )}
      {screen === 'race' && (
        <RaceScreen
          racers={racers}
          settings={settings}
          onSettings={patchSettings}
          onFinish={finishRace}
          onExit={() => setScreen('setup')}
          notify={notify}
        />
      )}
      {screen === 'results' && result && (
        <ResultsScreen
          result={result}
          remaining={participants.length}
          onAgain={() => startRace(participants)}
          onRemoveAndRace={() => startRace(participants.filter((p) => p.id !== result.placements[0].id))}
          onUndoRemove={undoRemove}
          onSetup={() => setScreen('setup')}
          notify={notify}
        />
      )}
      <Toast message={message} />
    </MotionConfig>
  );
}
