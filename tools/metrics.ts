/**
 * `npm run metrics`: simulates the current config headless and prints movement numbers
 * for level design and tuning (SPEC section 7).
 */
import { defaultConfig, secondsToTicks, TICK_DT } from '../src/sim/config';
import { quantizeYaw } from '../src/sim/input';
import {
  aimAlongVelocity,
  createScenario,
  placeInAir,
  run,
  runUntil,
  type Scenario,
} from '../src/sim/scenario';
import { Buttons } from '../src/sim/types';
import { horizontalSpeed } from '../src/sim/vec';

const m = defaultConfig.movement;
const YAW_PLUS_X = -Math.PI / 2;
const rows: { metric: string; value: string; unit: string }[] = [];

function add(metric: string, value: number | string, unit = '', digits = 2): void {
  rows.push({ metric, value: typeof value === 'number' ? value.toFixed(digits) : value, unit });
}

function runToMaxSpeed(s: Scenario): void {
  s.cmd.yaw = quantizeYaw(YAW_PLUS_X);
  s.cmd.moveZ = 1;
  run(s, 120);
}

/** Jumps once and returns { peak, airTicks, distance } relative to takeoff. */
function measureJump(
  s: Scenario,
  strafe: boolean,
): { peak: number; airTicks: number; distance: number } {
  const x0 = s.player.pos.x;
  const z0 = s.player.pos.z;
  const y0 = s.player.pos.y;
  s.cmd.buttons = Buttons.jump;
  run(s, 1);
  s.cmd.buttons = 0;
  if (strafe) {
    s.cmd.moveZ = 0;
    s.cmd.moveX = 1;
  }
  let peak = s.player.pos.y - y0;
  let airTicks = 1;
  while (!s.player.onGround && airTicks < 1000) {
    if (strafe) aimAlongVelocity(s);
    run(s, 1);
    peak = Math.max(peak, s.player.pos.y - y0);
    airTicks++;
  }
  const distance = Math.hypot(s.player.pos.x - x0, s.player.pos.z - z0);
  return { peak, airTicks, distance };
}

// Jump from standstill.
{
  const s = createScenario();
  const j = measureJump(s, false);
  add('Jump height (sim)', j.peak, 'm', 3);
  add('Jump height (v^2/2g)', (m.jumpVelocity * m.jumpVelocity) / (2 * m.gravity), 'm', 3);
  add('Jump airtime', j.airTicks * TICK_DT, 's', 3);
}

// Jump distance at ground max speed, no air input.
{
  const s = createScenario();
  runToMaxSpeed(s);
  s.cmd.moveZ = 0;
  add(`Jump distance at ${m.groundMaxSpeed} m/s`, measureJump(s, false).distance, 'm');
}

// Acceleration from standstill.
{
  const s = createScenario();
  s.cmd.moveZ = 1;
  const t90 = runUntil(s, () => horizontalSpeed(s.player.vel) >= 0.9 * m.groundMaxSpeed);
  const tMax = t90 + runUntil(s, () => horizontalSpeed(s.player.vel) >= m.groundMaxSpeed - 1e-9);
  add('Time to 90 % max speed', t90 * TICK_DT, 's', 3);
  add('Time to max speed', tMax * TICK_DT, 's', 3);
}

// Braking from max speed.
{
  const s = createScenario();
  runToMaxSpeed(s);
  s.cmd.moveZ = 0;
  const x0 = s.player.pos.x;
  const ticks = runUntil(s, () => horizontalSpeed(s.player.vel) === 0);
  add('Braking time from max speed', ticks * TICK_DT, 's', 3);
  add('Braking distance from max speed', s.player.pos.x - x0, 'm');
}

// Ideal air strafing (velocity-aligned aim, pure strafe input).
{
  const s = createScenario();
  runToMaxSpeed(s);
  const j = measureJump(s, true);
  add('Speed after 1 ideal strafe hop', horizontalSpeed(s.player.vel), 'm/s');
  add('Straight-line distance of that hop (path curves)', j.distance, 'm');
  s.cmd.buttons = Buttons.jump; // auto-hop chain
  for (let hop = 0; hop < 4; hop++) {
    run(s, 1);
    while (!s.player.onGround) {
      aimAlongVelocity(s);
      run(s, 1);
    }
  }
  add('Speed after 5 ideal strafe hops', horizontalSpeed(s.player.vel), 'm/s');
}

// Soft cap decay.
{
  const s = createScenario();
  placeInAir(s, 10000);
  s.player.vel.x = 30;
  const ticks = runUntil(s, () => horizontalSpeed(s.player.vel) <= 25);
  add(`Soft cap: 30 -> 25 m/s (cap ${m.softCapSpeed})`, ticks * TICK_DT, 's', 3);
}

add('Coyote window', `${secondsToTicks(m.coyoteTime)} ticks`, `${m.coyoteTime} s`);
add('Jump buffer window', `${secondsToTicks(m.jumpBuffer)} ticks`, `${m.jumpBuffer} s`);

for (const pending of [
  'Height: jump + shot straight down (M3)',
  'Height gain per extra charge (M3)',
  'Wall-kick height and distance (M2)',
  'Slide distance (M2)',
]) {
  add(pending, 'pending');
}

console.table(rows);
