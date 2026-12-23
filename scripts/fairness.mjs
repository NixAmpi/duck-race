// Simulates thousands of races with the real engine and checks that it is fair.
// Usage: npm run fairness            (4,000 races, 8 ducks, 15 s)
//        npm run fairness -- 10000 8 30
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const [races = 4000, ducks = 8, duration = 15] = process.argv.slice(2).map(Number);
const TOLERANCE = 1.5; // percentage points

const vite = await createServer({
  configFile: false,
  root: fileURLToPath(new URL('..', import.meta.url)),
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  appType: 'custom',
  logLevel: 'error',
});
const { RaceEngine } = await vite.ssrLoadModule('/src/lib/race.ts');

const field = Array.from({ length: ducks }, (_, i) => ({
  id: String(i),
  name: `Duck ${i + 1}`,
  look: { palette: 'sunny', accessory: 'none', pattern: 'plain' },
}));

function simulate(count, people, seconds, firstSeed) {
  const wins = new Array(people.length).fill(0);
  const laneWins = new Array(Math.min(10, people.length)).fill(0);
  let time = 0, min = Infinity, max = 0, leadChanges = 0, spread = 0;
  for (let n = 0; n < count; n++) {
    const engine = new RaceEngine(people, seconds, firstSeed + n);
    engine.start();
    let result;
    do {
      result = engine.step(1 / 60);
      if (result.firstFinish) {
        const progress = engine.ducks.map((d) => d.progress);
        spread += 1 - Math.min(...progress);
      }
    } while (!result.done);
    const { winner } = engine;
    wins[winner.index]++;
    laneWins[winner.lane]++;
    time += winner.finishTime;
    min = Math.min(min, winner.finishTime);
    max = Math.max(max, winner.finishTime);
    leadChanges += engine.leadChanges;
  }
  return { wins, laneWins, min, max, time: time / count, leadChanges: leadChanges / count, spread: spread / count };
}

const pct = (n) => `${((n / races) * 100).toFixed(2)}%`;
const expected = 100 / ducks;
const r = simulate(races, field, duration, 1);

console.log(`Duck Race fairness: ${races} races, ${ducks} ducks, ${duration} s\n`);
console.log(`Expected share per duck: ${expected.toFixed(2)}% (tolerance ±${TOLERANCE})`);
r.wins.forEach((w, i) => console.log(`  Duck ${String(i + 1).padEnd(3)} ${String(w).padStart(5)} wins  ${pct(w).padStart(7)}`));
console.log(`Wins by lane: ${r.laneWins.map(pct).join('  ')}`);
console.log(`\nWinning time: average ${r.time.toFixed(2)} s (chosen ${duration} s), range ${r.min.toFixed(2)}–${r.max.toFixed(2)} s`);
console.log(`Lead changes: average ${r.leadChanges.toFixed(1)} per race`);
console.log(`Gap from first to last at the finish: average ${(r.spread * 100).toFixed(1)}% of the course`);

console.log('\nAverage winning time at other settings (150 races each):');
for (const people of [2, 8, 30, 100]) {
  const crowd = Array.from({ length: people }, (_, i) => ({ ...field[0], id: String(i) }));
  const cells = [5, 8, 15, 30, 60].map((s) => `${s} s → ${simulate(150, crowd, s, 90001).time.toFixed(2)}`);
  console.log(`  ${String(people).padStart(3)} ducks: ${cells.join('   ')}`);
}

// ── Determinism: the result depends on the seed only ──
// Same seed, different frame timing, pauses, looks and names → same order and times.
const { mulberry32 } = await vite.ssrLoadModule('/src/lib/race.ts');

function finish(people, seed, { frames = () => 1 / 60, pauseEvery = 0 } = {}) {
  const engine = new RaceEngine(people, 15, seed);
  engine.start();
  let steps = 0;
  let result;
  do {
    steps++;
    if (pauseEvery && steps % pauseEvery === 0) {
      engine.pause();
      for (let i = 0; i < 5; i++) engine.step(0.25); // a paused engine must not move
      engine.resume();
    }
    result = engine.step(frames());
  } while (!result.done);
  return engine.placements().map((p) => `${p.id}:${p.time === null ? 'dnf' : p.time.toFixed(9)}`).join('|');
}

const jitter = mulberry32(777);
const LOOKS = [['midnight', 'tophat', 'stars'], ['coral', 'pirate', 'spots'], ['snow', 'astronaut', 'split']];
const variants = {
  'uneven frame times (4–100 ms)': (people, seed) => finish(people, seed, { frames: () => 0.004 + jitter() * 0.096 }),
  '144 Hz frames': (people, seed) => finish(people, seed, { frames: () => 1 / 144 }),
  '20 fps frames': (people, seed) => finish(people, seed, { frames: () => 1 / 20 }),
  'pausing and resuming': (people, seed) => finish(people, seed, { pauseEvery: 37 }),
  'different looks': (people, seed) =>
    finish(people.map((p, i) => ({ ...p, look: { palette: LOOKS[i % 3][0], accessory: LOOKS[i % 3][1], pattern: LOOKS[i % 3][2] } })), seed),
  'all the same name': (people, seed) => finish(people.map((p) => ({ ...p, name: 'Ana' })), seed),
};
let deterministic = true;
console.log('\nSame seed, same result (200 seeds, 8 ducks):');
for (const [label, run] of Object.entries(variants)) {
  let same = 0;
  for (let seed = 1; seed <= 200; seed++) if (run(field, seed) === finish(field, seed)) same++;
  deterministic &&= same === 200;
  console.log(`  ${label.padEnd(30)} ${same}/200 identical → ${same === 200 ? 'PASS' : 'FAIL'}`);
}

// Duplicate names stay separate entries with equal odds.
const twins = Array.from({ length: 4 }, (_, i) => ({ ...field[0], id: `twin${i}`, name: 'Ana' }));
const twinWins = simulate(2000, twins, 15, 5001).wins;
const twinWorst = Math.max(...twinWins.map((w) => Math.abs((w / 2000) * 100 - 25)));
const twinsFair = twinWorst <= 3;
console.log(`\nFour entries all named "Ana", 2000 races: ${twinWins.map((w) => `${((w / 2000) * 100).toFixed(1)}%`).join('  ')} → ${twinsFair ? 'PASS' : 'FAIL'} (±3 points)`);

const worst = Math.max(...r.wins.map((w) => Math.abs((w / races) * 100 - expected)));
const fair = worst <= TOLERANCE;
const onTime = Math.abs(r.time - duration) / duration <= 0.05;
console.log(`\nLargest deviation: ${worst.toFixed(2)} points → ${fair ? 'PASS' : 'FAIL'}`);
console.log(`Winning time within 5% of target → ${onTime ? 'PASS' : 'FAIL'}`);
await vite.close();
process.exitCode = fair && onTime && deterministic && twinsFair ? 0 : 1;
