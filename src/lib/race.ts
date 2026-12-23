import type { Participant, Placement } from '../types';

/**
 * Speed constant, calibrated with `npm run fairness` so that the winner of an
 * eight-duck race finishes close to the chosen duration. It is shared by every
 * duck, so it affects how long a race takes and never who wins it.
 */
const PACE = 0.9;

/** Fixed simulation step: results depend only on the seed, not on frame rate. */
const TICK = 1 / 120;
const MAX_LANES = 10;
const SLOWMO_AT = 0.955;
const SLOWMO_SCALE = 0.42;
const AFTER_WIN_BOOST = 1.9;
const CUTOFF_AFTER_WIN = 7;
const LAUNCH_TIME = 0.6;
const LAUNCH_LOSS = LAUNCH_TIME * 0.4;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Small, fast seeded PRNG returning floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates shuffle into a new array. */
export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

export interface RacingDuck {
  readonly participant: Participant;
  readonly index: number;
  readonly lane: number;
  /** Position inside a shared lane, -0.5 (far) to 0.5 (near). */
  readonly depth: number;
  /** Distance as a fraction of the course. Passes 1 while coasting home. */
  progress: number;
  /** Progress interpolated between simulation ticks, for smooth drawing. */
  renderProgress: number;
  /** Speed relative to a typical cruise (about 1). */
  speed: number;
  /** Current surge multiplier: above 1 in a burst, below 1 in a slump. */
  surge: number;
  finishTime: number | null;
  place: number | null;
}

interface DuckState extends RacingDuck {
  prev: number;
  base: number;
  f1: number;
  p1: number;
  f2: number;
  p2: number;
  surgeTarget: number;
  surgeLeft: number;
}

export type RaceStatus = 'ready' | 'running' | 'paused' | 'done';

export interface StepResult {
  /** Set only on the step in which the winner crosses the line. */
  firstFinish: RacingDuck | null;
  done: boolean;
}

export class RaceEngine {
  readonly laneCount: number;
  readonly duration: number;
  status: RaceStatus = 'ready';
  /** Race clock in seconds. It slows down together with the slow motion. */
  elapsed = 0;
  timeScale = 1;
  winner: RacingDuck | null = null;
  finishedCount = 0;
  leadChanges = 0;

  private readonly list: DuckState[];
  private readonly random: () => number;
  private readonly cruise: number;
  private accumulator = 0;
  private leaderIndex = -1;

  constructor(participants: readonly Participant[], durationSeconds: number, seed: number) {
    this.random = mulberry32(seed);
    this.duration = durationSeconds;
    this.laneCount = Math.min(MAX_LANES, participants.length);
    // The best of many ducks is quicker than the best of a few, so bigger fields
    // get a slightly longer course. This also applies to every duck equally.
    const fieldAllowance = 0.25 * Math.log2(Math.max(2, participants.length) / 2);
    this.cruise = PACE / (durationSeconds - LAUNCH_LOSS + fieldAllowance);

    const r = this.random;
    const order = shuffled(participants.map((_, i) => i), r);
    const slots = Math.ceil(participants.length / Math.max(1, this.laneCount));
    const seat = new Map(order.map((duckIndex, k) => [duckIndex, k]));

    // Every duck draws from exactly the same distributions; lanes are cosmetic.
    this.list = participants.map((participant, index) => {
      const k = seat.get(index) ?? 0;
      const slot = Math.floor(k / this.laneCount);
      return {
        participant,
        index,
        lane: k % this.laneCount,
        depth: slots > 1 ? slot / (slots - 1) - 0.5 : 0,
        progress: 0,
        renderProgress: 0,
        prev: 0,
        speed: 0,
        surge: 1,
        finishTime: null,
        place: null,
        base: 0.9 + r() * 0.2,
        f1: 0.5 + r() * 0.9,
        p1: r() * Math.PI * 2,
        f2: 1.5 + r() * 1.7,
        p2: r() * Math.PI * 2,
        surgeTarget: 1,
        surgeLeft: 0,
      };
    });
  }

  get ducks(): readonly RacingDuck[] {
    return this.list;
  }

  get leaderProgress(): number {
    return this.list.reduce((m, d) => Math.max(m, d.renderProgress), 0);
  }

  get meanProgress(): number {
    return this.list.reduce((s, d) => s + Math.min(1, d.renderProgress), 0) / Math.max(1, this.list.length);
  }

  start(): void {
    if (this.status === 'ready') this.status = 'running';
  }

  pause(): void {
    if (this.status === 'running') this.status = 'paused';
  }

  resume(): void {
    if (this.status === 'paused') this.status = 'running';
  }

  /** Advance by `dt` wall-clock seconds. After the race, ducks keep coasting. */
  step(dt: number): StepResult {
    if (this.status === 'ready' || this.status === 'paused') return { firstFinish: null, done: false };

    const hadWinner = this.winner !== null;
    const target = !hadWinner && this.leaderProgress >= SLOWMO_AT ? SLOWMO_SCALE : 1;
    this.timeScale += (target - this.timeScale) * (1 - Math.exp(-dt * 7));

    this.accumulator += dt * this.timeScale;
    while (this.accumulator >= TICK) {
      this.accumulator -= TICK;
      this.tick();
    }
    const alpha = this.accumulator / TICK;
    for (const d of this.list) d.renderProgress = d.prev + (d.progress - d.prev) * alpha;

    return {
      firstFinish: !hadWinner ? this.winner : null,
      done: this.status === 'done',
    };
  }

  private tick(): void {
    const r = this.random;
    const { list } = this;
    const racing = this.status === 'running';
    let mean = 0;
    let lead = 0;
    for (const d of list) {
      mean += Math.min(1, d.progress);
      lead = Math.max(lead, d.progress);
    }
    mean /= list.length;

    const k = lead < 0.75 ? 1.8 : 0.45;
    const launch = 0.2 + 0.8 * Math.min(1, this.elapsed / LAUNCH_TIME);
    const boost = this.winner ? AFTER_WIN_BOOST : 1;
    const t = this.elapsed;
    const crossed: DuckState[] = [];

    for (const d of list) {
      d.prev = d.progress;
      if (d.progress >= 1) {
        // Home: coast to a stop just past the line.
        d.speed *= Math.exp(-TICK * 2.8);
        d.progress += d.speed * this.cruise * TICK;
        continue;
      }

      if (d.surgeLeft > 0) {
        d.surgeLeft -= TICK;
        if (d.surgeLeft <= 0) d.surgeTarget = 1;
      } else if (r() < 0.35 * TICK) {
        d.surgeTarget = r() < 0.6 ? 1.45 + r() * 0.6 : 0.45 + r() * 0.25;
        d.surgeLeft = 0.4 + r() * 0.8;
      }
      d.surge += (d.surgeTarget - d.surge) * (1 - Math.exp(-TICK * 14));

      const wobble = 1 + 0.28 * Math.sin(t * d.f1 + d.p1) + 0.18 * Math.sin(t * d.f2 + d.p2);
      const pack = clamp(1 - k * (d.progress - mean), 0.6, 1.5);
      d.speed = d.base * wobble * d.surge * pack * launch * boost;
      const step = d.speed * this.cruise * TICK;
      d.progress += step;

      if (racing && d.progress >= 1) {
        d.finishTime = t + TICK * ((1 - d.prev) / step);
        crossed.push(d);
      }
    }
    this.elapsed += TICK;
    if (!racing) return;

    // Ducks crossing in the same tick are ordered by their exact crossing time.
    crossed.sort((a, b) => (a.finishTime ?? 0) - (b.finishTime ?? 0));
    for (const d of crossed) {
      d.place = ++this.finishedCount;
      this.winner ??= d;
    }

    if (!this.winner && this.elapsed > 0.5) {
      let best = list[0];
      for (const d of list) if (d.progress > best.progress) best = d;
      if (this.leaderIndex >= 0 && best.index !== this.leaderIndex) this.leadChanges++;
      this.leaderIndex = best.index;
    }

    const cutoff = this.winner?.finishTime != null && this.elapsed - this.winner.finishTime >= CUTOFF_AFTER_WIN;
    if (this.finishedCount === list.length || cutoff) {
      for (const d of this.sorted()) d.place ??= ++this.finishedCount;
      this.status = 'done';
    }
  }

  private sorted(): DuckState[] {
    return this.list
      .slice()
      .sort((a, b) => (a.place ?? Infinity) - (b.place ?? Infinity) || b.progress - a.progress || a.index - b.index);
  }

  /** Live order: finished ducks by place, then the rest by distance. */
  standings(): RacingDuck[] {
    // `Infinity - Infinity` is NaN, which is falsy, so unplaced ducks fall through to distance.
    return this.sorted();
  }

  /** Final results. Complete once the race is done. */
  placements(): Placement[] {
    return this.sorted().map((d, i) => ({
      id: d.participant.id,
      name: d.participant.name,
      look: d.participant.look,
      place: i + 1,
      time: d.finishTime,
    }));
  }
}
