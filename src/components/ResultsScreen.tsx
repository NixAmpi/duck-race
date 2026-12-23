import { motion } from 'framer-motion';
import { ClipboardCopy, Download, RotateCcw, Settings2, Undo2, UserMinus } from 'lucide-react';
import { MIN_DUCKS, formatSeconds, formatTime, ordinal } from '../lib/ducks';
import type { Participant, Placement, RaceStats } from '../types';
import { Confetti } from './Confetti';
import { DuckAvatar } from './DuckAvatar';
import type { Notify } from './Toast';
import { Button } from './ui/Button';

export interface RaceResult {
  placements: Placement[];
  stats: RaceStats;
  /** True when "remove winner" was on for this race. */
  autoRemove: boolean;
  /** The winner that was taken out, until it is undone. */
  removed: { participant: Participant; index: number } | null;
}

interface Props {
  result: RaceResult;
  /** How many participants the next race would have. */
  remaining: number;
  onAgain: () => void;
  onRemoveAndRace: () => void;
  onUndoRemove: () => void;
  onSetup: () => void;
  notify: Notify;
}

/** Flat medal colours: a lighter top face over the front face gives each step its depth. */
const PODIUM_STYLE: Record<number, { top: string; front: string; ink: string; height: string; delay: number }> = {
  1: { top: '#ffe58a', front: '#f2bd1d', ink: '#4a3600', height: 'h-28 sm:h-36', delay: 0.75 },
  2: { top: '#eef3f5', front: '#bccbd1', ink: '#2c3d44', height: 'h-20 sm:h-24', delay: 0.45 },
  3: { top: '#f6c9a0', front: '#d98d55', ink: '#4a2508', height: 'h-14 sm:h-16', delay: 0.2 },
};

const timeLabel = (p: Placement) => (p.time === null ? 'Still swimming' : formatSeconds(p.time));

/** One cell of a CSV file, quoted when it needs to be. */
const csvCell = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

function downloadCsv(placements: Placement[]): void {
  const rows = [['Place', 'Name', 'Time (s)'], ...placements.map((p) => [String(p.place), p.name, p.time === null ? '' : p.time.toFixed(2)])];
  const csv = `\ufeff${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 16).replace(/\D/g, '');
  link.href = url;
  link.download = `duck-race-${stamp}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ResultsScreen({ result, remaining, onAgain, onRemoveAndRace, onUndoRemove, onSetup, notify }: Props) {
  const { placements, stats, autoRemove, removed } = result;
  const winner = placements[0];
  const podium = [placements[1], placements[0], placements[2]].filter((p): p is Placement => Boolean(p));
  const canRace = remaining >= MIN_DUCKS;

  const copy = async () => {
    const lines = placements.map((p) => `${ordinal(p.place)}  ${p.name}  ${p.time === null ? '(did not finish)' : formatTime(p.time)}`);
    try {
      await navigator.clipboard.writeText(`Duck Race results\n${lines.join('\n')}`);
      notify('Results copied.');
    } catch {
      notify('Could not copy. Your browser blocked clipboard access.');
    }
  };

  return (
    <div className="on-dark relative min-h-dvh overflow-hidden bg-navy-800 text-white">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-dvh overflow-hidden" aria-hidden>
        <div className="spotlight" />
      </div>
      <Confetti />

      <main className="relative z-10 mx-auto max-w-5xl px-4 pb-10 pt-8 sm:px-6 sm:pt-10">
        <motion.div
          initial={{ scale: 0.7, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 240, damping: 18 }}
          className="text-center"
        >
          <p className="text-xs font-extrabold uppercase tracking-[.3em] text-sun">Winner</p>
          <h1 className="mx-auto mt-1 max-w-3xl text-balance break-words font-display text-5xl font-semibold leading-tight sm:text-7xl">{winner.name}</h1>
        </motion.div>

        <dl className="mx-auto mt-3 flex w-fit max-w-full flex-wrap justify-center gap-x-6 gap-y-1 text-center" aria-label="Race stats">
          {[
            ['Winning time', winner.time !== null ? formatTime(winner.time) : '—'],
            ['Margin', stats.margin !== null ? (stats.photoFinish ? `${formatSeconds(stats.margin)} · photo` : formatSeconds(stats.margin)) : '—'],
            ['Lead changes', String(stats.leadChanges)],
            ['Ducks', String(placements.length)],
          ].map(([term, value]) => (
            <div key={term}>
              <dt className="text-[10px] font-extrabold uppercase tracking-[.16em] text-white/50">{term}</dt>
              <dd className="font-num text-base font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>

        {autoRemove && (
          <div className="mx-auto mt-4 flex w-fit max-w-full items-center gap-2 rounded-xl bg-white/[.07] py-1 pl-4 pr-1 text-sm font-semibold ring-1 ring-inset ring-white/10">
            <span className="min-w-0 break-words py-2">
              {removed ? `${winner.name} was removed from the next race.` : `${winner.name} is back in the list.`}
            </span>
            {removed && (
              <Button variant="dark" onClick={onUndoRemove}>
                <Undo2 size={16} aria-hidden /> Undo
              </Button>
            )}
          </div>
        )}

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-end">
          <div className="min-w-0">
            <ol className="mx-auto flex max-w-lg items-end justify-center gap-1.5 pt-4" aria-label="Podium">
              {podium.map((p) => {
                const { top, front, ink, height, delay } = PODIUM_STYLE[p.place];
                const first = p.place === 1;
                return (
                  <li key={p.id} className="flex min-w-0 max-w-[10rem] flex-1 flex-col items-center">
                    <span className="sr-only">{`${ordinal(p.place)}: ${p.name}${p.time === null ? '' : `, ${formatSeconds(p.time)}`}`}</span>
                    <motion.div
                      aria-hidden
                      initial={{ y: -220, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 190, damping: first ? 11 : 16, delay: delay + 0.35 }}
                    >
                      <motion.div
                        animate={first ? { y: [0, -14, 0] } : undefined}
                        transition={{ duration: 0.75, repeat: Infinity, ease: 'easeInOut', delay: 2, repeatDelay: 0.6 }}
                      >
                        <DuckAvatar look={p.look} size={first ? 108 : 84} animated celebrate={first} />
                      </motion.div>
                    </motion.div>
                    <p aria-hidden className="w-full truncate px-1 pb-2 text-center text-sm font-bold sm:text-base">
                      {p.name}
                    </p>
                    <motion.div
                      aria-hidden
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ type: 'spring', stiffness: 170, damping: 20, delay }}
                      className="w-full origin-bottom"
                    >
                      <div className="h-3 w-full [clip-path:polygon(7%_0,93%_0,100%_100%,0_100%)]" style={{ background: top }} />
                      <div className={`flex w-full flex-col items-center pt-1.5 ${height}`} style={{ background: front, color: ink }}>
                        <span className="font-display text-3xl font-semibold leading-none">{p.place}</span>
                        {p.time !== null && <span className="mt-1 text-[11px] font-bold tabular-nums opacity-75">{formatSeconds(p.time)}</span>}
                      </div>
                    </motion.div>
                  </li>
                );
              })}
            </ol>
            <div className="mx-auto h-2 max-w-lg rounded-b-md bg-black/25" aria-hidden />
          </div>

          <section aria-labelledby="rankings-title" className="hud min-w-0 p-3 sm:p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 id="rankings-title" className="pl-1 text-base font-extrabold">
                Full rankings
              </h2>
              <div className="flex gap-1.5">
                <Button variant="dark" size="sm" onClick={() => void copy()}>
                  <ClipboardCopy size={16} aria-hidden /> Copy results
                </Button>
                <Button
                  variant="dark"
                  icon
                  aria-label="Download results as CSV"
                  title="Download CSV"
                  onClick={() => {
                    downloadCsv(placements);
                    notify('Results downloaded.');
                  }}
                >
                  <Download size={17} aria-hidden />
                </Button>
              </div>
            </div>
            <ol className="max-h-[21.5rem] overflow-y-auto" tabIndex={0} aria-label="Full rankings">
              {placements.map((p) => (
                <li key={p.id} className="flex items-center gap-3 rounded-lg px-2 py-0.5 text-sm odd:bg-white/[.04]">
                  <span className="w-7 shrink-0 text-right font-num font-bold tabular-nums text-sun">{p.place}</span>
                  <DuckAvatar look={p.look} size={34} />
                  <span className="min-w-0 flex-1 truncate font-bold">{p.name}</span>
                  <span className="shrink-0 font-num tabular-nums text-white/60">{timeLabel(p)}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="mt-7 flex flex-wrap justify-center gap-2.5">
          <Button variant="sun" className="min-h-[50px] px-6 !text-base" disabled={!canRace} onClick={onAgain}>
            <RotateCcw size={18} aria-hidden /> Race again
          </Button>
          {!autoRemove && (
            <Button variant="dark" className="min-h-[50px] px-5 !text-base" disabled={remaining - 1 < MIN_DUCKS} onClick={onRemoveAndRace}>
              <UserMinus size={18} aria-hidden /> Remove &amp; race
            </Button>
          )}
          <Button variant="dark" className="min-h-[50px] px-5 !text-base" onClick={onSetup}>
            <Settings2 size={18} aria-hidden /> Setup
          </Button>
        </div>
        {!canRace && (
          <p className="mt-3 text-center text-sm font-semibold text-white/60">One duck left. Add more in Setup to race again.</p>
        )}
      </main>
    </div>
  );
}
