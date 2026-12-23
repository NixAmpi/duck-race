import { Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { RaceRecord } from '../types';
import { DuckAvatar } from './DuckAvatar';
import { Button } from './ui/Button';

function ago(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

export function HistoryPanel({ history, onClear }: { history: RaceRecord[]; onClear: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section className="card" aria-labelledby="history-title">
      <div className="mb-2 flex min-h-[44px] flex-wrap items-center justify-between gap-x-3">
        <h2 id="history-title" className="text-lg font-extrabold">
          Past winners
        </h2>
        {history.length > 0 &&
          (confirming ? (
            <div role="group" aria-label="Confirm clear history" className="flex items-center gap-1">
              <Button
                variant="danger"
                autoFocus
                onClick={() => {
                  onClear();
                  setConfirming(false);
                }}
              >
                Clear {history.length} {history.length === 1 ? 'race' : 'races'}
              </Button>
              <Button icon variant="ghost" aria-label="Keep history" onClick={() => setConfirming(false)}>
                <X size={18} aria-hidden />
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
              <Trash2 size={16} aria-hidden /> Clear history
            </Button>
          ))}
      </div>

      {history.length === 0 ? (
        <p className="rounded-xl border border-dashed border-ink/15 px-4 py-6 text-center text-sm text-ink-soft">
          Winners show up here after your first race.
        </p>
      ) : (
        <ul className="-mx-1 max-h-80 divide-y divide-ink/[.06] overflow-y-auto px-1" tabIndex={0} aria-label="Past races">
          {history.map((race) => {
            const [winner, ...rest] = race.podium;
            return (
              <li key={race.id} className="flex items-center gap-3 py-1.5">
                <span className="shrink-0 rounded-xl bg-mist p-0.5"><DuckAvatar look={winner.look} size={38} /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{winner.name}</p>
                  <p className="truncate text-xs text-ink-soft">
                    {rest.map((p) => `${p.place === 2 ? '2nd' : '3rd'} ${p.name}`).join(' · ')}
                  </p>
                </div>
                <div className="shrink-0 text-right text-xs text-ink-soft">
                  <p className="font-bold">{race.ducks} ducks</p>
                  <p>{ago(race.at, Math.max(now, race.at))}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
