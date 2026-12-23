import { Flag } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import { MIN_DUCKS } from '../lib/ducks';
import { getEnvironment } from '../render/environments';
import type { Participant, RaceRecord, RaceSettings } from '../types';
import { HistoryPanel } from './HistoryPanel';
import { ParticipantsPanel } from './ParticipantsPanel';
import { ScenePreview } from './ScenePreview';
import { SettingsPanel } from './SettingsPanel';
import type { Notify } from './Toast';
import { Button } from './ui/Button';

interface Props {
  participants: Participant[];
  settings: RaceSettings;
  history: RaceRecord[];
  onParticipants: Dispatch<SetStateAction<Participant[]>>;
  onSettings: (change: Partial<RaceSettings>) => void;
  onClearHistory: () => void;
  onStart: () => void;
  notify: Notify;
}

const CAMERA_NAME = { cinematic: 'Cinematic', leader: 'Leader', wide: 'Wide', steady: 'Steady' } as const;

function Mark() {
  return (
    <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
      <rect width="32" height="32" rx="9" fill="#ffd23f" />
      <path d="M7 21.5c0-4 3-6.5 7-6.5h1.2a4.6 4.6 0 1 1 7.6-4.4c.2.7.2 1.3 0 1.9l3.2 1.2-3.4 1.4c.6 1 1 2.2 1 3.4 0 3.3-2.8 5.5-8.3 5.5S7 24.5 7 21.5Z" fill="#0e2a32" />
      <circle cx="19.6" cy="11.4" r="1.2" fill="#ffd23f" />
    </svg>
  );
}

export function SetupScreen(props: Props) {
  const { participants, settings, history, onParticipants, onSettings, onClearHistory, onStart, notify } = props;
  const count = participants.length;
  const ready = count >= MIN_DUCKS;
  const ducks = `${count} ${count === 1 ? 'duck' : 'ducks'}`;
  const startLabel = ready ? `Start race · ${ducks}` : `Add ${MIN_DUCKS - count} more to race`;
  const venue = getEnvironment(settings.environment);

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 bg-ink text-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Mark />
          <h1 className="font-display text-xl font-semibold tracking-tight">
            Duck<span className="text-sun"> Race</span>
          </h1>
          <p className="ml-auto hidden text-sm font-semibold text-white/60 sm:block">Random winner, fair odds for every duck</p>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-start gap-4 px-4 pb-32 pt-4 sm:px-6 sm:pt-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-5 lg:pb-10">
        <section aria-label="Venue preview" className="overflow-hidden rounded-2xl bg-ink shadow-[0_10px_30px_-18px_rgba(14,42,50,.6)] lg:col-start-2 lg:row-start-1">
          <div className="relative aspect-[16/8] sm:aspect-[16/7] lg:aspect-[16/10]">
            <ScenePreview participants={participants} environment={settings.environment} />
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-3 text-xs font-bold text-white [text-shadow:0_1px_6px_rgba(0,0,0,.45)]">
              <span>
                {venue.name}
                <span className="font-semibold text-white/70"> · {CAMERA_NAME[settings.camera]} camera</span>
              </span>
              <span className="tabular-nums">
                {ducks} · {settings.duration} s
              </span>
            </div>
          </div>
          <div className="hidden p-3 lg:block">
            <Button variant="sun" className="min-h-[52px] w-full !text-base !font-extrabold" disabled={!ready} onClick={onStart}>
              <Flag size={19} aria-hidden /> {startLabel}
            </Button>
          </div>
        </section>

        <div className="min-w-0 lg:col-start-1 lg:row-span-3 lg:row-start-1">
          <ParticipantsPanel participants={participants} onChange={onParticipants} notify={notify} />
        </div>
        <div className="min-w-0 lg:col-start-2">
          <SettingsPanel settings={settings} onChange={onSettings} />
        </div>
        <div className="min-w-0 lg:col-start-2">
          <HistoryPanel history={history} onClear={onClearHistory} />
        </div>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-ink/[.08] bg-white/90 px-4 pb-[calc(.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-md lg:hidden">
        <div className="mx-auto max-w-md">
          <Button variant="sun" className="min-h-[52px] w-full !text-base !font-extrabold" disabled={!ready} onClick={onStart}>
            <Flag size={19} aria-hidden /> {startLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
