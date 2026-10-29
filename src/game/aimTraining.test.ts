import { describe, expect, it } from 'vitest';
import { aimRange } from '../levels/aimRange';
import { cloneConfig, defaultConfig, secondsToTicks } from '../sim/config';
import { createInputCmd, quantizePitch, quantizeYaw } from '../sim/input';
import { Buttons, type InputCmd } from '../sim/types';
import {
  AIM_ROUND_SECONDS,
  AimTrainingMode,
  type AimMode,
  type AimResult,
} from './modes/aimTraining';
import { Session } from './session';

function setup(mode: AimMode): { session: Session; aim: AimTrainingMode; cmd: InputCmd } {
  const config = cloneConfig(defaultConfig);
  for (const g of config.guns) g.recoilImpulse = 0;
  const aim = new AimTrainingMode(mode, aimRange, config.body.eyeHeight, 7);
  const session = new Session(aimRange, config, aim);
  return { session, aim, cmd: createInputCmd() };
}

/** Points the command at the target (offset in radians from its center). */
function aimAt(s: { session: Session; aim: AimTrainingMode; cmd: InputCmd }, off = 0): void {
  const p = s.session.player;
  const eyeY = p.pos.y + defaultConfig.body.eyeHeight;
  const t = s.aim.target.pos;
  const dx = t.x - p.pos.x;
  const dz = t.z - p.pos.z;
  s.cmd.yaw = quantizeYaw(Math.atan2(-dx, -dz) + off);
  s.cmd.pitch = quantizePitch(Math.atan2(t.y - eyeY, Math.hypot(dx, dz)));
}

describe('aim training: flick', () => {
  it('starts with the first hit, then spawns the next target somewhere else', () => {
    const s = setup('flick');
    const first = { ...s.aim.target.pos };
    aimAt(s);
    s.cmd.buttons = Buttons.fire;
    s.session.tick(s.cmd);
    s.session.tick(s.cmd); // the shot of the first tick is tested after it
    expect(s.aim.started).toBe(true);
    expect(s.aim.hits).toBe(1);
    const moved = Math.hypot(s.aim.target.pos.x - first.x, s.aim.target.pos.y - first.y);
    expect(moved).toBeGreaterThan(2);
  });

  it('counts misses after the start, center hits, and ends after the round', () => {
    const s = setup('flick');
    let result: AimResult | null = null;
    s.aim.onFinish = (r) => (result = r);
    let precise = 0;
    s.aim.onTargetHit = (p) => (precise += p ? 1 : 0);
    const roundTicks = secondsToTicks(AIM_ROUND_SECONDS);
    for (let t = 0; t < roundTicks + 120 && !result; t++) {
      // Every third shot misses on purpose (0.2 rad to the side).
      aimAt(s, s.aim.shots % 3 === 2 ? 0.2 : 0);
      s.cmd.buttons = Buttons.fire;
      s.session.tick(s.cmd);
    }
    const r = result as AimResult | null;
    expect(r).not.toBeNull();
    expect(r!.hits).toBeGreaterThan(30); // one shot per 0.42 s, two thirds hit
    expect(r!.shots - r!.hits).toBeGreaterThan(10);
    expect(r!.precise).toBe(precise);
    expect(r!.precise).toBeGreaterThan(0); // aimed at the center
    expect(r!.reactionMs).not.toBeNull();
  });
});

describe('aim training: tracking', () => {
  it('starts when the crosshair is on the target and scores the time on it', () => {
    const s = setup('tracking');
    let result: AimResult | null = null;
    s.aim.onFinish = (r) => (result = r);
    s.cmd.buttons = 0;
    // Look away first: nothing starts.
    s.cmd.yaw = quantizeYaw(Math.PI);
    for (let t = 0; t < 60; t++) s.session.tick(s.cmd);
    expect(s.aim.started).toBe(false);
    // Follow the target perfectly for half the round, then look away.
    const half = secondsToTicks(AIM_ROUND_SECONDS) / 2;
    for (let t = 0; t < half; t++) {
      aimAt(s);
      s.session.tick(s.cmd);
    }
    expect(s.aim.started).toBe(true);
    s.cmd.yaw = quantizeYaw(Math.PI);
    for (let t = 0; t < half + 60 && !result; t++) s.session.tick(s.cmd);
    const r = result as AimResult | null;
    expect(r).not.toBeNull();
    expect(r!.score).toBeGreaterThan(45);
    expect(r!.score).toBeLessThan(55);
  });
});
