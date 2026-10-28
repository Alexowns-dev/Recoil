/**
 * `npm run metrics`: simulates the current config headless and prints movement numbers
 * for level design and tuning (SPEC section 7).
 */
import { defaultConfig, secondsToTicks, TICK_DT } from '../src/sim/config';
import { dequantizeAngle, quantizePitch, quantizeYaw } from '../src/sim/input';
import {
  aimAlongVelocity,
  createScenario,
  flatLevel,
  placeInAir,
  run,
  runUntil,
  type Scenario,
} from '../src/sim/scenario';
import { Buttons, type Box } from '../src/sim/types';
import { horizontalSpeed } from '../src/sim/vec';

const m = defaultConfig.movement;
const YAW_PLUS_X = -Math.PI / 2;
const rows: { metric: string; value: string; unit: string }[] = [];

function add(metric: string, value: number | string, unit = '', digits = 2): void {
  rows.push({ metric, value: typeof value === 'number' ? value.toFixed(digits) : value, unit });
}

function runToMaxSpeed(s: Scenario, sprint = false): void {
  s.cmd.yaw = quantizeYaw(YAW_PLUS_X);
  s.cmd.moveZ = 1;
  s.cmd.buttons = sprint ? Buttons.sprint : 0;
  run(s, 120);
  s.cmd.buttons = 0;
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

// Walking and sprinting (M10): jump distance, acceleration, braking.
for (const sprint of [false, true]) {
  const name = sprint ? 'sprint' : 'walk';
  const top = sprint ? m.sprintMaxSpeed : m.groundMaxSpeed;
  {
    const s = createScenario();
    runToMaxSpeed(s, sprint);
    s.cmd.moveZ = 0;
    add(`Jump distance, ${name} ${top} m/s`, measureJump(s, false).distance, 'm');
  }
  {
    const s = createScenario();
    s.cmd.moveZ = 1;
    s.cmd.buttons = sprint ? Buttons.sprint : 0;
    const t90 = runUntil(s, () => horizontalSpeed(s.player.vel) >= 0.9 * top);
    const tMax = t90 + runUntil(s, () => horizontalSpeed(s.player.vel) >= top - 1e-9);
    add(`Time to 90 % ${name} speed`, t90 * TICK_DT, 's', 3);
    add(`Time to ${name} speed`, tMax * TICK_DT, 's', 3);
  }
  {
    const s = createScenario();
    runToMaxSpeed(s, sprint);
    s.cmd.moveZ = 0;
    const x0 = s.player.pos.x;
    const ticks = runUntil(s, () => horizontalSpeed(s.player.vel) === 0);
    add(`Braking time from ${name}`, ticks * TICK_DT, 's', 3);
    add(`Braking distance from ${name}`, s.player.pos.x - x0, 'm');
  }
}

// Sprint -> slide -> jump after 0.2 s: the speed carried into the air.
{
  const s = createScenario();
  runToMaxSpeed(s, true);
  s.cmd.buttons = Buttons.sprint | Buttons.crouch;
  run(s, 12);
  add('Speed 0.2 s into a slide from sprint', horizontalSpeed(s.player.vel), 'm/s');
  s.cmd.buttons = Buttons.jump;
  run(s, 1);
  s.cmd.buttons = 0;
  add('  speed at the slide-jump takeoff', horizontalSpeed(s.player.vel), 'm/s');
  const j = measureJump(s, false);
  add('  slide-jump distance', j.distance, 'm');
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

// Slides: crouch held on the ground at a given entry speed, no other input.
for (const entry of [m.slideMinSpeed, m.sprintMaxSpeed, 12, 20]) {
  const s = createScenario();
  s.cmd.yaw = quantizeYaw(YAW_PLUS_X);
  s.player.vel.x = entry;
  s.cmd.buttons = Buttons.crouch;
  const x0 = s.player.pos.x;
  run(s, 1);
  runUntil(s, () => s.player.slideTicks === 0);
  add(
    `Slide distance from ${entry} m/s (+${m.slideBoost} push, ${m.slideDuration} s)`,
    s.player.pos.x - x0,
    'm',
  );
  add(`  speed at slide end`, horizontalSpeed(s.player.vel), 'm/s');
}

/** Wall whose -X face is at x = 1 (single box, so one face id). */
const kickWall: Box = {
  min: { x: 1, y: 0, z: -50 },
  max: { x: 1.5, y: 30, z: 50 },
  material: 'wall',
};

// Jump straight up next to a wall, kick at the apex.
{
  const s = createScenario(flatLevel([kickWall]));
  s.player.pos.x = 1 - defaultConfig.body.width / 2 - 0.05;
  const y0 = s.player.pos.y;
  const x0 = s.player.pos.x;
  s.cmd.buttons = Buttons.jump;
  run(s, 1);
  s.cmd.buttons = 0;
  runUntil(s, () => s.player.vel.y <= 0);
  s.cmd.buttons = Buttons.jump;
  run(s, 1);
  s.cmd.buttons = 0;
  let peak = s.player.pos.y - y0;
  runUntil(s, () => {
    peak = Math.max(peak, s.player.pos.y - y0);
    return s.player.onGround;
  });
  add('Peak height: jump + wall-kick at apex', peak, 'm');
  add('Wall-kick distance from wall (to landing)', x0 - s.player.pos.x, 'm');
}

// Shaft climb: two walls 2.5 m apart, kick on every contact.
{
  const left: Box = {
    min: { x: -0.5, y: 0, z: -50 },
    max: { x: 0, y: 60, z: 50 },
    material: 'wall',
  };
  const right: Box = {
    min: { x: 2.5, y: 0, z: -50 },
    max: { x: 3, y: 60, z: 50 },
    material: 'wall',
  };
  const level = flatLevel([left, right]);
  level.spawn = { x: 1.25, y: 0, z: 0 };
  const s = createScenario(level);
  s.player.vel.x = 3; // drift toward the right wall
  s.cmd.buttons = Buttons.jump;
  run(s, 1);
  let kicks = 0;
  let lastFace = -1;
  const heights: number[] = [];
  for (let t = 0; t < 600 && kicks < 8; t++) {
    s.cmd.buttons = t % 2 === 0 ? Buttons.jump : 0; // tap every other tick
    run(s, 1);
    if (s.player.lastWallFace !== -1 && s.player.lastWallFace !== lastFace) {
      lastFace = s.player.lastWallFace;
      kicks++;
      heights.push(s.player.pos.y);
    }
  }
  const first = heights[0] ?? 0;
  const lastH = heights[heights.length - 1] ?? 0;
  add(`Shaft 2.5 m: kicks done`, `${kicks}`, '');
  add(`Shaft 2.5 m: height gain per kick`, (lastH - first) / Math.max(1, kicks - 1), 'm');
}

// Impulse weapon. "Straight down" is the pitch limit (-89 deg).
const w = defaultConfig.weapon;
const DOWN = quantizePitch(-Math.PI / 2);
const fireTicks = secondsToTicks(w.fireInterval);

/** Peak height above the start for a scripted sequence on a flat floor. */
function peakHeight(script: (s: Scenario) => void): number {
  const s = createScenario();
  s.cmd.pitch = DOWN;
  const y0 = s.player.pos.y;
  script(s);
  let peak = s.player.pos.y - y0;
  runUntil(s, () => {
    peak = Math.max(peak, s.player.pos.y - y0);
    return s.player.onGround;
  });
  return peak;
}

function tap(s: Scenario, buttons: number): void {
  s.cmd.buttons = buttons;
  run(s, 1);
  s.cmd.buttons = 0;
}

const jumpShotSameTick = peakHeight((s) => tap(s, Buttons.jump | Buttons.fire));
add('Jump + shot down, same tick', jumpShotSameTick, 'm');
const apexShot = peakHeight((s) => {
  tap(s, Buttons.jump);
  runUntil(s, () => s.player.vel.y <= 0);
  tap(s, Buttons.fire);
});
add('Jump + shot down at the apex', apexShot, 'm');
const twoCharges = peakHeight((s) => {
  tap(s, Buttons.jump | Buttons.fire);
  runUntil(s, () => s.player.vel.y <= 0 && s.player.fireCooldownTicks <= 1);
  tap(s, Buttons.fire);
});
add('Max height: jump + shot, 2nd shot at apex', twoCharges, 'm');
const perCharge = (w.recoilImpulse * Math.sin(-dequantizeAngle(DOWN))) ** 2 / (2 * m.gravity);
add('Height gain per extra charge (shot at apex)', perCharge, 'm');
add('Fire interval', `${fireTicks} ticks`, `${w.fireInterval} s`);
{
  const s = createScenario();
  runToMaxSpeed(s, true);
  s.cmd.moveZ = 0;
  s.cmd.yaw = quantizeYaw(YAW_PLUS_X + Math.PI); // look backwards
  tap(s, Buttons.jump | Buttons.fire);
  add(
    `Speed: sprint ${m.sprintMaxSpeed} m/s, jump + shot backwards`,
    horizontalSpeed(s.player.vel),
    'm/s',
  );
}
add('Impact on a hit entity', `${w.impactImpulse} fwd + ${w.impactUp} up`, 'm/s');

console.table(rows);
