import { AnimatePresence, motion, useReducedMotionConfig } from 'framer-motion';
import {
  ArrowLeft, ChevronDown, Clapperboard, Maximize, Minimize, Music, Pause, Play, RotateCcw, Volume2, VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { audio } from '../lib/audio';
import { formatSeconds, formatTime, getPalette } from '../lib/ducks';
import { isFullscreen, onFullscreenChange, toggleFullscreen } from '../lib/fullscreen';
import { RaceEngine, randomSeed, type RacingDuck } from '../lib/race';
import { getEnvironment } from '../render/environments';
import { RaceScene, type ScenePhase } from '../render/scene';
import type { Participant, Placement, RaceSettings, RaceStats } from '../types';
import { DuckAvatar } from './DuckAvatar';
import type { Notify } from './Toast';

interface Props {
  racers: Participant[];
  settings: RaceSettings;
  onSettings: (change: Partial<RaceSettings>) => void;
  onFinish: (placements: Placement[], stats: RaceStats) => void;
  onExit: () => void;
  notify: Notify;
}

interface Standing {
  duck: RacingDuck;
  /** Distance behind the leader in metres of a 100 m course; null once home. */
  gap: number | null;
  /** Recent change of position: 1 up, -1 down. */
  move: number;
}

const COUNT_STEP = 0.85;
const COUNT_LABELS = ['3', '2', '1'];
const RESULTS_DELAY = 2;
const STANDINGS_MS = 320;
const STANDINGS_ROWS = 10;
const PANEL_WIDTH = 260;
const COURSE_METRES = 100;
/** Leader progress where the final stretch starts. */
const FINAL_STRETCH = 0.8;
const CALL_MS = 2200;

const desktop = () => window.matchMedia('(min-width: 768px)').matches;

interface Call {
  id: number;
  text: string;
  tone: 'lead' | 'stretch' | 'photo';
}

export function RaceScreen({ racers, settings, onSettings, onFinish, onExit, notify }: Props) {
  const reduced = useReducedMotionConfig();
  const [run, setRun] = useState(0);
  const [paused, setPaused] = useState(false);
  const [count, setCount] = useState<string | null>(null);
  const [winner, setWinner] = useState<{ participant: Participant; photo: boolean } | null>(null);
  const [flash, setFlash] = useState(0);
  const [home, setHome] = useState(0);
  const [order, setOrder] = useState<Standing[]>([]);
  const [open, setOpen] = useState(desktop);
  const [cinematic, setCinematic] = useState(false);
  const [fullscreen, setFullscreen] = useState(isFullscreen);
  const [call, setCall] = useState<Call | null>(null);
  const [showAll, setShowAll] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const pinsRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<RaceScene | null>(null);
  const pausedRef = useRef(false);
  const cinematicRef = useRef(false);
  const openRef = useRef(open);
  /** Set by the running race; applies `pausedRef` to the engine and music. */
  const pauseListener = useRef<(() => void) | null>(null);
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;
  const reducedRef = useRef(Boolean(reduced));
  reducedRef.current = Boolean(reduced);
  const announcerRef = useRef(settings.announcer);
  announcerRef.current = settings.announcer;
  const { duration, environment, quality, camera, labels } = settings;

  // Venue ambience for as long as the race screen is open.
  useEffect(() => {
    audio.setAmbience(getEnvironment(environment).ambience);
    return () => audio.setAmbience(null);
  }, [environment]);

  // Announcements clear themselves.
  useEffect(() => {
    if (!call) return;
    const timer = window.setTimeout(() => setCall(null), CALL_MS);
    return () => window.clearTimeout(timer);
  }, [call]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new RaceEngine(racers, duration, randomSeed());
    const scene = new RaceScene(canvas, engine, { environment, reducedMotion: reducedRef.current, quality, camera, labels });
    sceneRef.current = scene;
    scene.setInset(openRef.current && !cinematicRef.current && desktop() ? PANEL_WIDTH : 0);
    const pins = Array.from(pinsRef.current?.children ?? []) as HTMLElement[];

    pausedRef.current = false;
    setPaused(false);
    setWinner(null);
    setHome(0);
    setCall(null);
    audio.rewindMusic();
    audio.setIntensity(0);

    let phase: ScenePhase = 'countdown';
    let clock = 0;
    let countdown = 0;
    let shown: string | null = null;
    let last = performance.now();
    let nextStandings = 0;
    let nextQuack = 2;
    let nextSplash = 0;
    let leader: RacingDuck | null = null;
    let homeShown = 0;
    let doneFor = 0;
    let sent = false;
    let photo = false;
    let stretch = false;
    let calls = 0;
    let nextCall = 1.5;
    let callLeader: RacingDuck | null = null;
    const surging = new Set<RacingDuck>();
    const ranks = new Map<RacingDuck, number>();
    const moves = new Map<RacingDuck, { dir: number; until: number }>();

    const show = (label: string | null) => {
      if (label === shown) return;
      shown = label;
      setCount(label);
      if (label === 'GO!') audio.go();
      else if (label) audio.tick();
    };

    const publish = (now: number) => {
      const list = engine.standings();
      const lead = Math.min(1, list[0]?.progress ?? 0);
      const next: Standing[] = list.map((duck, i) => {
        const before = ranks.get(duck);
        if (before !== undefined && before !== i && phase !== 'countdown') {
          moves.set(duck, { dir: before > i ? 1 : -1, until: now + 1400 });
        }
        ranks.set(duck, i);
        const move = moves.get(duck);
        return {
          duck,
          gap: duck.finishTime === null ? Math.max(0, lead - duck.progress) * COURSE_METRES : null,
          move: move && move.until > now ? move.dir : 0,
        };
      });
      list.forEach((duck, i) => {
        const pin = pins[duck.index];
        if (!pin) return;
        pin.dataset.rank = i < 3 ? String(i + 1) : '';
        pin.style.zIndex = String(list.length - i);
      });
      setOrder(next);
    };

    const announce = (text: string, tone: Call['tone']) => {
      if (announcerRef.current) setCall({ id: ++calls, text, tone });
    };

    /** Broadcast-style calls, spaced out so they never pile up. Purely presentation. */
    const commentate = () => {
      const front = engine.standings()[0];
      if (!front) return;
      if (!stretch && engine.leaderProgress >= FINAL_STRETCH) {
        stretch = true;
        audio.setIntensity(1);
        announce('Final stretch', 'stretch');
        nextCall = engine.elapsed + 2;
        callLeader = front;
        return;
      }
      if (front !== callLeader) {
        if (callLeader && engine.elapsed > nextCall) {
          announce(`${front.participant.name} takes the lead`, 'lead');
          nextCall = engine.elapsed + 2.6;
        }
        callLeader = front;
      }
    };

    /** Splashes for bursts and quacks for lead changes, spaced out so they never pile up. */
    const chatter = () => {
      for (const duck of engine.ducks) {
        if (duck.surge > 1.3 && duck.progress < 1) {
          if (!surging.has(duck) && engine.elapsed > nextSplash) {
            audio.splash();
            nextSplash = engine.elapsed + 0.7;
          }
          surging.add(duck);
        } else {
          surging.delete(duck);
        }
      }
      const front = engine.ducks.reduce((a, b) => (b.progress > a.progress ? b : a));
      if (front !== leader) {
        if (leader && engine.elapsed > nextQuack) {
          audio.quack(0.85 + Math.random() * 0.4);
          nextQuack = engine.elapsed + 1.4;
        }
        leader = front;
      }
    };

    publish(performance.now());
    let frame = requestAnimationFrame(function loop(now) {
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      const halted = pausedRef.current;

      if (!halted) {
        clock += dt;
        if (phase === 'countdown') {
          countdown = clock / (COUNT_STEP * COUNT_LABELS.length);
          const i = Math.floor(clock / COUNT_STEP);
          if (i < COUNT_LABELS.length) {
            show(COUNT_LABELS[i]);
          } else {
            show('GO!');
            phase = 'race';
            clock = 0;
            engine.start();
            audio.setMusicPlaying(true);
          }
        } else if (shown && clock > 0.8) {
          show(null);
        }

        const { firstFinish, done } = engine.step(dt);
        if (phase === 'race') {
          chatter();
          commentate();
        }
        if (firstFinish) {
          phase = 'finish';
          const chasing = engine.ducks.filter((d) => d !== firstFinish).reduce((m, d) => Math.max(m, d.progress), 0);
          photo = chasing > 0.985;
          setWinner({ participant: firstFinish.participant, photo });
          if (photo) announce('Photo finish!', 'photo');
          setFlash((f) => f + 1);
          audio.setIntensity(0);
          audio.setMusicPlaying(false);
          audio.fanfare();
        }
        if (done) {
          doneFor += dt;
          if (doneFor >= RESULTS_DELAY && !sent) {
            sent = true;
            const placements = engine.placements();
            const [first, second] = placements;
            const margin = first?.time != null && second?.time != null ? second.time - first.time : null;
            finishRef.current(placements, { leadChanges: engine.leadChanges, margin, photoFinish: photo });
          }
        }
      }

      scene.render(dt, phase, halted, { countdown, cinematic: cinematicRef.current });
      const time = engine.winner?.finishTime ?? engine.elapsed;
      if (timerRef.current) timerRef.current.textContent = formatTime(time);
      for (const d of engine.ducks) {
        const pin = pins[d.index];
        if (pin) pin.style.left = `${Math.min(1, d.renderProgress) * 100}%`;
      }
      if (engine.finishedCount !== homeShown) {
        homeShown = engine.finishedCount;
        setHome(homeShown);
      }
      if (!halted && now > nextStandings) {
        nextStandings = now + STANDINGS_MS;
        publish(now);
      }
      frame = requestAnimationFrame(loop);
    });

    pauseListener.current = () => {
      if (pausedRef.current) engine.pause();
      else engine.resume();
      audio.setMusicPlaying(!pausedRef.current && phase === 'race');
      // Pausing silences the venue too.
      audio.setAmbience(pausedRef.current ? null : getEnvironment(environment).ambience);
    };

    return () => {
      cancelAnimationFrame(frame);
      pauseListener.current = null;
      audio.setMusicPlaying(false);
      audio.setIntensity(0);
      scene.destroy();
    };
  }, [racers, duration, environment, quality, camera, labels, run]);

  const pause = useCallback((next: boolean) => {
    if (pausedRef.current === next) return;
    pausedRef.current = next;
    setPaused(next);
    pauseListener.current?.();
  }, []);

  const toggleStandings = useCallback(() => {
    openRef.current = !openRef.current;
    setOpen(openRef.current);
  }, []);

  const toggleCinematic = useCallback(() => {
    cinematicRef.current = !cinematicRef.current;
    setCinematic(cinematicRef.current);
  }, []);

  const goFullscreen = useCallback(async () => {
    if (!(await toggleFullscreen())) notify('Your browser did not allow fullscreen.');
  }, [notify]);

  // Let the camera centre on the part of the water the panel does not cover.
  useEffect(() => {
    const sync = () => sceneRef.current?.setInset(open && !cinematic && desktop() ? PANEL_WIDTH : 0);
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [open, cinematic, run]);

  useEffect(() => onFullscreenChange(() => setFullscreen(isFullscreen())), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      const key = event.key.toLowerCase();
      if (event.code === 'Space') {
        // A button focused from the keyboard keeps its own Space behaviour.
        if (event.target instanceof HTMLButtonElement) return;
        event.preventDefault();
        pause(!pausedRef.current);
      } else if (key === 'l') {
        toggleStandings();
      } else if (key === 'c') {
        toggleCinematic();
      } else if (key === 'f') {
        void goFullscreen();
      }
    };
    const onHide = () => {
      if (document.hidden) pause(true);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [pause, toggleStandings, toggleCinematic, goFullscreen]);

  const front = order[0];
  const hudHidden = cinematic ? 'pointer-events-none opacity-0' : 'opacity-100';

  return (
    <div className="on-dark fixed inset-0 select-none overflow-hidden bg-navy text-white">
      <h1 className="sr-only">Race in progress</h1>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" role="img" aria-label={`Race of ${racers.length} ducks`} />

      {/* ── Top HUD ── */}
      <div className="pointer-events-none absolute inset-x-0 top-0 px-2 pt-[calc(.5rem+env(safe-area-inset-top))] sm:px-3 sm:pt-[calc(.75rem+env(safe-area-inset-top))]">
        <div className="flex flex-wrap items-stretch gap-2 md:flex-nowrap">
          <div className="hud pointer-events-auto flex h-11 items-center gap-3 px-3.5">
            <span ref={timerRef} role="timer" aria-label="Race time" className="font-num text-xl font-bold tabular-nums tracking-tight">
              00:00.00
            </span>
            <span className="h-5 w-px bg-white/20" aria-hidden />
            <span className="whitespace-nowrap text-xs font-bold tabular-nums text-white/75">
              {home}/{racers.length} home
            </span>
          </div>

          <div className={`hud order-last flex h-9 w-full items-center gap-2.5 px-3 transition-opacity duration-300 md:order-none md:h-11 md:w-auto md:flex-1 ${hudHidden}`} aria-hidden>
            <div className="relative h-full flex-1">
              <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/15" />
              <div ref={pinsRef} className="absolute inset-x-2 inset-y-0">
                {racers.map((p) => (
                  <span key={p.id} className="pin" style={{ background: getPalette(p.look.palette).body }} />
                ))}
              </div>
            </div>
            <FinishFlag />
          </div>

          <button
            type="button"
            onClick={(e) => {
              toggleStandings();
              blurAfterPointer(e);
            }}
            aria-expanded={open}
            aria-controls="standings"
            title="Standings (L)"
            className={`hud pointer-events-auto ml-auto flex h-11 min-w-0 max-w-[55%] items-center gap-2 px-3 text-left text-sm font-bold transition-opacity duration-300 md:hidden ${hudHidden}`}
          >
            <span className="min-w-0 flex-1 truncate">{front ? `1st · ${front.duck.participant.name}` : 'Standings'}</span>
            <ChevronDown size={17} className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
          </button>
        </div>

        {/* Leaderboard */}
        <section
          aria-label="Live standings"
          className={`hud pointer-events-auto mt-2 overflow-hidden transition-opacity duration-300 md:absolute md:right-3 md:top-[calc(4.25rem+env(safe-area-inset-top))] md:mt-0 md:w-[248px] ${hudHidden} ${open ? '' : 'max-md:hidden'}`}
        >
          <button
            type="button"
            onClick={(e) => {
              toggleStandings();
              blurAfterPointer(e);
            }}
            aria-expanded={open}
            aria-controls="standings"
            title="Standings (L)"
            className="hidden h-10 w-full items-center gap-2 px-3 text-left text-xs font-extrabold uppercase tracking-wider text-white/70 md:flex"
          >
            <span className="flex-1">Standings</span>
            <ChevronDown size={16} className={`transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
          </button>
          {open && (
            <div className="max-h-[36vh] overflow-y-auto overscroll-contain px-1.5 pb-1.5 pt-1.5 md:max-h-[calc(100vh-14rem)] md:pt-0">
              <div className="relative">
                {/* Places stay put while the ducks slide between them. */}
                <div className="pointer-events-none absolute left-1.5 top-0 w-5" aria-hidden>
                  {order.slice(0, showAll ? order.length : STANDINGS_ROWS).map((_, i) => (
                    <span key={i} className={`flex h-9 items-center justify-end text-xs font-extrabold tabular-nums ${i < 3 ? 'text-sun' : 'text-white/60'}`}>
                      {i + 1}
                    </span>
                  ))}
                </div>
                <ol id="standings">
                  {order.slice(0, showAll ? order.length : STANDINGS_ROWS).map((s, i) => (
                    <motion.li
                      key={s.duck.participant.id}
                      // With the full field open, rows jump instead of sliding: a hundred moving rows would be noise.
                      // In a big pack places swap every few frames, so sliding rows would always be mid-move.
                      layout={showAll || order.length > 40 ? false : 'position'}
                      // A tween ends before the next update, so rows never pile up mid-move.
                      transition={{ type: 'tween', duration: 0.2, ease: 'easeOut' }}
                      className={`grid h-9 grid-cols-[1.25rem_1.75rem_minmax(0,1fr)_auto] items-center gap-x-1.5 rounded-lg px-1.5 ${i === 0 ? 'bg-white/[.07] shadow-[inset_2px_0_0_#ffd23f]' : ''}`}
                    >
                      <span />
                      <DuckAvatar look={s.duck.participant.look} size={28} />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1 text-[13px] font-bold leading-tight">
                          <span className="truncate">{s.duck.participant.name}</span>
                          {s.move !== 0 && (
                            <span className={`shrink-0 text-[10px] ${s.move > 0 ? 'text-emerald-300' : 'text-rose-300'}`} aria-hidden>
                              {s.move > 0 ? '▲' : '▼'}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block h-[3px] overflow-hidden rounded-full bg-white/15" aria-hidden>
                          <span
                            className="block h-full rounded-full"
                            style={{ width: `${Math.min(1, s.duck.renderProgress) * 100}%`, background: getPalette(s.duck.participant.look.palette).body }}
                          />
                        </span>
                      </span>
                      <span className="text-right text-[11px] font-bold tabular-nums text-white/70">
                        {s.duck.finishTime !== null ? formatSeconds(s.duck.finishTime) : i === 0 ? 'Lead' : `+${(s.gap ?? 0).toFixed(1)} m`}
                      </span>
                    </motion.li>
                  ))}
                  {order.length > STANDINGS_ROWS && (
                    <li>
                      <button
                        type="button"
                        aria-expanded={showAll}
                        onClick={(e) => {
                          setShowAll((v) => !v);
                          blurAfterPointer(e);
                        }}
                        className="min-h-[44px] w-full rounded-lg px-2 text-left text-xs font-bold text-white/70 transition hover:bg-white/10 hover:text-white"
                      >
                        {showAll ? 'Show top 10' : `Show all ${order.length}`}
                      </button>
                    </li>
                  )}
                </ol>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* ── Countdown, in the open water just past the start line, clear of the ducks ── */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-end pr-[5vw] md:justify-start md:pl-[58%] md:pr-0" aria-live="assertive">
        <AnimatePresence>
          {count && !paused && (
            <motion.div
              key={count}
              initial={{ scale: 1.8, opacity: 0, filter: 'blur(14px)' }}
              animate={{ scale: 1, opacity: 1, filter: 'blur(0px)' }}
              exit={{ scale: 0.7, opacity: 0, transition: { duration: 0.16 } }}
              // The blur must not spring: overshoot would make it negative.
              transition={{ type: 'spring', stiffness: 340, damping: 22, filter: { duration: 0.22, ease: 'easeOut' } }}
              className="absolute flex h-[min(30vw,21vh,12rem)] w-[min(30vw,21vh,12rem)] items-center justify-center"
            >
              {count !== 'GO!' && (
                <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 100 100" aria-hidden>
                  <circle cx="50" cy="50" r="46" fill="rgba(4,18,24,.35)" stroke="rgba(255,255,255,.18)" strokeWidth="3" />
                  <motion.circle
                    cx="50" cy="50" r="46" fill="none" stroke="#ffd23f" strokeWidth="3.5" strokeLinecap="round"
                    strokeDasharray={289}
                    initial={{ strokeDashoffset: 289 }}
                    animate={{ strokeDashoffset: 0 }}
                    transition={{ duration: COUNT_STEP, ease: 'linear' }}
                  />
                </svg>
              )}
              <span
                className={`relative font-extrabold leading-none [text-shadow:0_6px_30px_rgba(0,0,0,.45)] ${
                  count === 'GO!' ? 'text-[min(17vw,17vh,10rem)] italic text-sun' : 'text-[min(15vw,11vh,6rem)] text-white'
                }`}
              >
                {count}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Finish flash ── */}
      <AnimatePresence>
        {flash > 0 && !reduced && (
          <motion.div
            key={flash}
            className="pointer-events-none absolute inset-0 bg-white"
            initial={{ opacity: 0.6 }}
            animate={{ opacity: 0 }}
            transition={{ duration: 0.55, ease: 'easeOut' }}
          />
        )}
      </AnimatePresence>

      {/* ── Announcements ── */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-[calc(6.4rem+env(safe-area-inset-top))] flex justify-center px-3 md:top-[calc(4.6rem+env(safe-area-inset-top))] ${
          open && !cinematic ? 'md:pr-[17rem]' : ''
        } ${winner ? 'invisible' : ''}`}
        aria-live="polite"
      >
        <AnimatePresence mode="wait">
          {call && (
            <motion.p
              key={call.id}
              initial={{ y: -10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -6, opacity: 0, transition: { duration: 0.15 } }}
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              className={`hud flex max-w-full items-center gap-2 !rounded-full py-1.5 pl-2 pr-3.5 text-sm font-bold ${call.tone === 'stretch' ? 'ring-sun/50' : ''}`}
            >
              <span
                aria-hidden
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                  call.tone === 'lead' ? 'bg-sun text-ink' : call.tone === 'stretch' ? 'bg-coral text-white' : 'bg-white text-ink'
                }`}
              >
                {call.tone === 'lead' ? 'Lead' : call.tone === 'stretch' ? 'Live' : 'Finish'}
              </span>
              <span className="truncate">{call.text}</span>
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {/* ── Winner banner ── */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-[calc(6.4rem+env(safe-area-inset-top))] flex justify-center px-3 md:top-[calc(5rem+env(safe-area-inset-top))] ${
          open && !cinematic ? 'md:pr-[17rem]' : ''
        }`}
        role="status"
      >
        <AnimatePresence>
          {winner && (
            <motion.div
              initial={{ x: -80, opacity: 0, skewX: -8 }}
              animate={{ x: 0, opacity: 1, skewX: 0 }}
              exit={{ opacity: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 22 }}
              className="flex max-w-full items-center gap-3 overflow-hidden rounded-xl bg-navy/80 py-1.5 pl-2 pr-5 ring-1 ring-inset ring-sun/60 backdrop-blur-md"
            >
              <DuckAvatar look={winner.participant.look} size={44} celebrate animated />
              <span className="min-w-0">
                <span className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.2em] text-sun">
                  Winner
                  {winner.photo && <span className="rounded bg-white/15 px-1.5 py-0.5 tracking-wider text-white">Photo finish</span>}
                </span>
                <span className="block truncate font-display text-xl font-semibold leading-tight sm:text-2xl">{winner.participant.name} wins!</span>
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Paused ── */}
      <AnimatePresence>
        {paused && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-navy/60 backdrop-blur-sm"
          >
            <p className="text-sm font-extrabold uppercase tracking-[.3em] text-white/80">Paused</p>
            <button
              type="button"
              autoFocus
              onClick={() => pause(false)}
              aria-label="Resume race"
              className="flex h-24 w-24 items-center justify-center !rounded-full bg-sun text-ink shadow-glass transition hover:scale-105 active:scale-95"
            >
              <Play size={44} fill="currentColor" className="ml-1.5" aria-hidden />
            </button>
            {front && <p className="text-sm font-bold text-white/80">1st · {front.duck.participant.name}</p>}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Controls ── */}
      <div className="absolute inset-x-0 bottom-[calc(.875rem+env(safe-area-inset-bottom))] flex justify-center px-2">
        <div
          role="toolbar"
          aria-label="Race controls"
          className={`hud flex items-center gap-0.5 !rounded-full p-1 transition-opacity sm:gap-1 ${cinematic ? 'opacity-60 focus-within:opacity-100 hover:opacity-100' : ''}`}
        >
          <Control label="Back to setup" onClick={onExit}>
            <ArrowLeft size={19} />
          </Control>
          <Control label="Restart race" onClick={() => setRun((r) => r + 1)}>
            <RotateCcw size={19} />
          </Control>
          <Control label={paused ? 'Resume race' : 'Pause race'} onClick={() => pause(!paused)} primary>
            {paused ? <Play size={21} fill="currentColor" /> : <Pause size={21} fill="currentColor" />}
          </Control>
          <Control label="Sound effects" pressed={settings.sfx} onClick={() => onSettings({ sfx: !settings.sfx })}>
            {settings.sfx ? <Volume2 size={19} /> : <VolumeX size={19} />}
          </Control>
          <Control label="Music" pressed={settings.music} onClick={() => onSettings({ music: !settings.music })}>
            <span className="relative block">
              <Music size={19} />
              {!settings.music && (
                <span className="absolute left-1/2 top-1/2 h-6 w-0.5 -translate-x-1/2 -translate-y-1/2 -rotate-45 rounded bg-current" />
              )}
            </span>
          </Control>
          <Control label="Cinematic mode" pressed={cinematic} onClick={toggleCinematic}>
            <Clapperboard size={19} />
          </Control>
          <Control label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} onClick={() => void goFullscreen()}>
            {fullscreen ? <Minimize size={19} /> : <Maximize size={19} />}
          </Control>
        </div>
      </div>
    </div>
  );
}

/** After a mouse or touch click, drop focus so Space goes back to pausing. */
function blurAfterPointer(event: MouseEvent<HTMLButtonElement>): void {
  if (event.detail > 0) event.currentTarget.blur();
}

interface ControlProps {
  label: string;
  onClick: () => void;
  children: ReactNode;
  pressed?: boolean;
  primary?: boolean;
}

function Control({ label, onClick, children, pressed, primary }: ControlProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={(event) => {
        onClick();
        blurAfterPointer(event);
      }}
      className={`flex items-center justify-center !rounded-full transition active:scale-90 ${
        primary
          ? 'h-12 w-12 bg-sun text-ink hover:bg-sun-light'
          : `h-11 w-11 hover:bg-white/10 ${pressed === false ? 'text-white/45' : pressed ? 'text-sun' : 'text-white/90'}`
      }`}
    >
      <span aria-hidden>{children}</span>
    </button>
  );
}

function FinishFlag() {
  return (
    <svg width="18" height="18" viewBox="0 0 22 22" className="shrink-0">
      <path d="M4 2v19" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <rect x="5" y="2.5" width="14" height="10.5" rx="1" fill="#fff" />
      <path fill="#0e2a32" d="M5 2.5h3.5V6H5zM12 2.5h3.5V6H12zM8.5 6H12v3.5H8.5zM15.5 6H19v3.5h-3.5zM5 9.5h3.5V13H5zM12 9.5h3.5V13H12z" />
    </svg>
  );
}
