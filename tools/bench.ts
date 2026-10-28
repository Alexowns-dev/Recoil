/**
 * `npm run bench`: one world tick with a player and the 6 dummies of the playground arena.
 * The player runs, jumps and keeps firing. Budget (SPEC section 4, rule 9): < 0.5 ms per tick.
 */
import { performance } from 'node:perf_hooks';
import { playground } from '../src/levels/playground';
import { cloneConfig, defaultConfig } from '../src/sim/config';
import { createInputCmd, quantizeYaw } from '../src/sim/input';
import { stepWorld } from '../src/sim/step';
import { Buttons, type InputCmd } from '../src/sim/types';
import { addEntity, createWorld } from '../src/sim/world';

const BUDGET_MS = 0.5;
const WARMUP = 30000;
const TICKS = 20000;

const world = createWorld(playground, cloneConfig(defaultConfig));
addEntity(world, playground.spawn, playground.spawnYaw);
playground.dummies.forEach((spot, i) => {
  const d = addEntity(world, spot);
  d.vel.x = (i - 3) * 3; // keep dummies sliding, colliding and falling
  d.vel.z = 5;
});

const cmd = createInputCmd();
const cmds: InputCmd[] = [cmd];
const drive = { yaw: 0 }; // object field: no boxing of the double per tick
function driveTick(t: number): void {
  // Run in circles, jumping now and then: exercises ground, air and wall collisions.
  drive.yaw += 0.02;
  cmd.tick = t;
  cmd.yaw = quantizeYaw(drive.yaw);
  cmd.moveZ = 1;
  cmd.moveX = t % 240 < 120 ? 1 : 0;
  cmd.buttons = (t % 90 < 45 ? Buttons.jump : 0) | Buttons.fire; // fires every 0.35 s
}

for (let t = 0; t < WARMUP; t++) {
  driveTick(t);
  stepWorld(world, cmds);
}

const samples = new Float64Array(TICKS);
for (let t = 0; t < TICKS; t++) {
  driveTick(WARMUP + t);
  const start = performance.now();
  stepWorld(world, cmds);
  samples[t] = performance.now() - start;
}

// Allocation check in a separate loop, so the timing calls do not count.
const gc = (globalThis as { gc?: () => void }).gc;
gc?.();
const heapBefore = process.memoryUsage().heapUsed;
for (let t = 0; t < TICKS; t++) {
  driveTick(WARMUP + TICKS + t);
  stepWorld(world, cmds);
}
const heapAfter = process.memoryUsage().heapUsed;

// Baseline: the same loop without the sim, to show what the harness itself allocates.
gc?.();
const baseBefore = process.memoryUsage().heapUsed;
for (let t = 0; t < TICKS; t++) driveTick(t);
const baseAfter = process.memoryUsage().heapUsed;

samples.sort();
const mean = samples.reduce((a, b) => a + b, 0) / TICKS;
const p99 = samples[Math.floor(TICKS * 0.99)] ?? 0;
const max = samples[TICKS - 1] ?? 0;

console.table([
  { metric: 'Entities', value: world.entities.length },
  { metric: 'Ticks measured', value: TICKS },
  { metric: 'Mean ms/tick', value: mean.toFixed(4) },
  { metric: 'p99 ms/tick', value: p99.toFixed(4) },
  { metric: 'Max ms/tick', value: max.toFixed(4) },
  { metric: 'Budget ms/tick', value: BUDGET_MS },
  {
    metric: `Short-lived garbage over ${TICKS} ticks (KB)`,
    value: gc ? ((heapAfter - heapBefore) / 1024).toFixed(1) : 'run with --expose-gc',
  },
  {
    metric: 'Heap growth, harness only (KB)',
    value: gc ? ((baseAfter - baseBefore) / 1024).toFixed(1) : 'run with --expose-gc',
  },
]);

if (p99 > BUDGET_MS) {
  console.error(`p99 ${p99.toFixed(4)} ms exceeds budget ${BUDGET_MS} ms`);
  process.exitCode = 1;
}
