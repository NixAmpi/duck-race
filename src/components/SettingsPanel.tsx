import { Megaphone, Music, UserMinus, Volume2 } from 'lucide-react';
import { memo, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ENVIRONMENTS, drawEnvironmentThumb, getEnvironment, type Environment } from '../render/environments';
import type { CameraId, EnvironmentId, LabelsId, MotionId, QualityId, RaceSettings } from '../types';
import { Segmented } from './ui/Segmented';
import { Toggle } from './ui/Toggle';

const PRESETS = [
  { label: 'Quick', seconds: 8 },
  { label: 'Normal', seconds: 15 },
  { label: 'Long', seconds: 30 },
  { label: 'Epic', seconds: 60 },
];

const QUALITY: { value: QualityId; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Med' },
  { value: 'high', label: 'High' },
  { value: 'ultra', label: 'Ultra' },
];
const QUALITY_NOTE: Record<QualityId, string> = {
  auto: 'Starts high and steps down if the frame rate drops.',
  low: 'No reflections or particles. For older phones.',
  medium: 'Reflections on, fewer particles and wakes.',
  high: 'Full scenery, reflections and water effects.',
  ultra: 'Sharpest rendering, every effect at full density.',
};

const CAMERA: { value: CameraId; label: string }[] = [
  { value: 'cinematic', label: 'Cinematic' },
  { value: 'leader', label: 'Leader' },
  { value: 'wide', label: 'Wide' },
  { value: 'steady', label: 'Steady' },
];
const CAMERA_NOTE: Record<CameraId, string> = {
  cinematic: 'Opening shot, slow-motion close-up at the finish.',
  leader: 'Stays close on the duck in front.',
  wide: 'Pulls back to keep the whole pack in view.',
  steady: 'Follows the pack with no zooms or bars.',
};

const LABELS: { value: LabelsId; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'leaders', label: 'Top 3' },
  { value: 'off', label: 'Off' },
];

const MOTION: { value: MotionId; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'reduce', label: 'Reduced' },
  { value: 'full', label: 'Full' },
];

type Tab = 'race' | 'venue' | 'sound' | 'display';
const TABS: { id: Tab; label: string }[] = [
  { id: 'race', label: 'Race' },
  { id: 'venue', label: 'Venue' },
  { id: 'sound', label: 'Sound' },
  { id: 'display', label: 'Display' },
];

interface Props {
  settings: RaceSettings;
  onChange: (change: Partial<RaceSettings>) => void;
}

export function SettingsPanel({ settings, onChange }: Props) {
  const [tab, setTab] = useState<Tab>('race');
  const tabs = useRef<HTMLDivElement>(null);
  const onTabKey = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = TABS[(TABS.findIndex((t) => t.id === tab) + step + TABS.length) % TABS.length].id;
    setTab(next);
    tabs.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
  };

  return (
    <section className="card" aria-label="Race settings">
      <div ref={tabs} role="tablist" aria-label="Settings" className="-mx-1 -mt-1 mb-4 flex gap-1 border-b border-ink/[.07] px-1" onKeyDown={onTabKey}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`settings-tab-${t.id}`}
            data-tab={t.id}
            aria-selected={tab === t.id}
            aria-controls="settings-panel"
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            className={`relative -mb-px min-h-[44px] flex-1 border-b-2 px-1 text-sm font-bold transition duration-base ease-out ${
              tab === t.id ? 'border-ink text-ink' : 'border-transparent text-ink-soft hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div id="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${tab}`} className="space-y-5">
        {tab === 'race' && <RaceTab settings={settings} onChange={onChange} />}
        {tab === 'venue' && <EnvironmentPicker value={settings.environment} onChange={(environment) => onChange({ environment })} />}
        {tab === 'sound' && <SoundTab settings={settings} onChange={onChange} />}
        {tab === 'display' && (
          <>
            <Segmented
              label="Camera"
              value={settings.camera}
              options={CAMERA}
              onChange={(camera) => onChange({ camera })}
              description={CAMERA_NOTE[settings.camera]}
            />
            <Segmented
              label="Graphics"
              value={settings.quality}
              options={QUALITY}
              onChange={(quality) => onChange({ quality })}
              description={QUALITY_NOTE[settings.quality]}
            />
            <Segmented label="Name tags" value={settings.labels} options={LABELS} onChange={(labels) => onChange({ labels })} />
            <Segmented
              label="Motion"
              value={settings.motion}
              options={MOTION}
              onChange={(motion) => onChange({ motion })}
              description={settings.motion === 'system' ? 'Follows your device setting.' : undefined}
            />
            <div className="-mx-2">
              <Toggle
                icon={<Megaphone size={18} />}
                label="Race announcements"
                hint="Lead changes, final stretch, photo finish"
                checked={settings.announcer}
                onChange={(announcer) => onChange({ announcer })}
              />
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function RaceTab({ settings, onChange }: Props) {
  return (
    <>
      <div>
        <div className="flex items-baseline justify-between">
          <label htmlFor="race-length" className="label">
            Race length
          </label>
          <output htmlFor="race-length" className="font-num text-sm font-bold tabular-nums">
            {settings.duration} s
          </output>
        </div>
        <input
          id="race-length"
          type="range"
          min={5}
          max={60}
          step={1}
          value={settings.duration}
          onChange={(e) => onChange({ duration: Number(e.target.value) })}
          aria-valuetext={`${settings.duration} seconds`}
          className="range"
        />
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-mist p-1" role="group" aria-label="Race length presets">
          {PRESETS.map(({ label, seconds }) => {
            const active = settings.duration === seconds;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ duration: seconds })}
                className={`min-h-[44px] rounded-lg px-1 text-sm font-bold leading-tight transition duration-base ease-out ${
                  active ? 'bg-white text-ink shadow-sm' : 'text-ink-soft hover:text-ink'
                }`}
              >
                {label} <span className="block text-[11px] font-semibold tabular-nums opacity-70">{seconds} s</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="-mx-2">
        <Toggle
          icon={<UserMinus size={18} />}
          label="Remove winner"
          hint="Winners leave the list after each race"
          checked={settings.removeWinner}
          onChange={(removeWinner) => onChange({ removeWinner })}
        />
      </div>
    </>
  );
}

function Slider({ label, value, onChange, disabled }: { label: string; value: number; onChange: (v: number) => void; disabled?: boolean }) {
  const id = useId();
  const percent = Math.round(value * 100);
  return (
    <div className={`flex items-center gap-3 px-2 ${disabled ? 'opacity-50' : ''}`}>
      <label htmlFor={id} className="w-[5.5rem] shrink-0 text-sm font-bold">
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        step={5}
        value={percent}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        aria-valuetext={`${percent} percent`}
        className="range min-w-0 flex-1"
      />
      <output htmlFor={id} className="w-10 text-right font-num text-sm font-bold tabular-nums text-ink-soft">
        {percent}%
      </output>
    </div>
  );
}

function SoundTab({ settings, onChange }: Props) {
  return (
    <div className="-mx-2 space-y-1">
      <Toggle icon={<Volume2 size={18} />} label="Sound effects" hint="Countdown, splashes, quacks and venue ambience" checked={settings.sfx} onChange={(sfx) => onChange({ sfx })} />
      <Toggle icon={<Music size={18} />} label="Music" checked={settings.music} onChange={(music) => onChange({ music })} />
      <div className="space-y-1 pt-2">
        <Slider label="Volume" value={settings.volume} onChange={(volume) => onChange({ volume })} />
        <Slider label="Music level" value={settings.musicVolume} disabled={!settings.music} onChange={(musicVolume) => onChange({ musicVolume })} />
        <Slider label="Effects level" value={settings.sfxVolume} disabled={!settings.sfx} onChange={(sfxVolume) => onChange({ sfxVolume })} />
      </div>
    </div>
  );
}

/** Radio group of venues, each with a painted thumbnail. Arrow keys move the choice. */
function EnvironmentPicker({ value, onChange }: { value: EnvironmentId; onChange: (id: EnvironmentId) => void }) {
  const group = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const i = ENVIRONMENTS.findIndex((e) => e.id === value);
    const next = ENVIRONMENTS[(i + step + ENVIRONMENTS.length) % ENVIRONMENTS.length];
    onChange(next.id);
    group.current?.querySelector<HTMLElement>(`[data-env="${next.id}"]`)?.focus();
  };

  return (
    <div>
      <p id="env-label" className="label mb-1.5">
        Venue
      </p>
      <div ref={group} role="radiogroup" aria-labelledby="env-label" aria-describedby="env-desc" className="grid grid-cols-3 gap-2" onKeyDown={onKeyDown}>
        {ENVIRONMENTS.map((env) => {
          const active = env.id === value;
          return (
            <button
              key={env.id}
              type="button"
              role="radio"
              data-env={env.id}
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(env.id)}
              className={`group rounded-xl p-1 text-left transition duration-base ease-out ${active ? 'bg-ink text-white' : 'bg-mist hover:bg-mist-dark'}`}
            >
              <Thumb env={env} />
              <span className="block truncate px-1 pb-0.5 pt-1 text-xs font-bold">{env.name}</span>
            </button>
          );
        })}
      </div>
      <p id="env-desc" className="mt-2 text-xs text-ink-soft">
        {getEnvironment(value).tagline}. Venues change the look and sound only, never the odds.
      </p>
    </div>
  );
}

const Thumb = memo(function Thumb({ env }: { env: Environment }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = 120;
    const h = 72;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    drawEnvironmentThumb(ctx, env, w, h);
  }, [env]);
  return <canvas ref={ref} aria-hidden className="block aspect-[5/3] w-full rounded-lg" />;
});
