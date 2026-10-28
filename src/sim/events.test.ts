import { describe, expect, it } from 'vitest';
import { defaultConfig, TICK_DT } from './config';
import { quantizePitch, quantizeYaw } from './input';
import { createScenario, flatLevel, placeInAir, run, type Scenario } from './scenario';
import { Buttons, SimEventKind, type Box, type SimEvent } from './types';
import { addEntity } from './world';

const m = defaultConfig.movement;
const body = defaultConfig.body;

/** Steps one tick and returns that tick's events. */
function tickEvents(s: Scenario): SimEvent[] {
  run(s, 1);
  return s.world.events.slice(0, s.world.eventCount).map((e) => ({ ...e }));
}

function kinds(events: SimEvent[]): number[] {
  return events.map((e) => e.kind);
}

describe('sim events', () => {
  it('reports a jump exactly once', () => {
    const s = createScenario();
    s.cmd.buttons = Buttons.jump;
    expect(kinds(tickEvents(s))).toEqual([SimEventKind.jump]);
    s.cmd.buttons = 0;
    expect(tickEvents(s)).toEqual([]);
  });

  it('reports a landing with the impact speed', () => {
    const s = createScenario();
    placeInAir(s, 5);
    let landing: SimEvent | undefined;
    for (let i = 0; i < 120 && !landing; i++) {
      landing = tickEvents(s).find((e) => e.kind === SimEventKind.land);
    }
    // Falling 5 m: v = sqrt(2 g h) = 14.1 m/s, give or take the last tick.
    expect(landing?.entity).toBe(0);
    expect(landing?.value).toBeGreaterThan(Math.sqrt(2 * m.gravity * 5) - m.gravity * TICK_DT);
    expect(landing?.value).toBeLessThan(Math.sqrt(2 * m.gravity * 5) + m.gravity * TICK_DT);
    expect(tickEvents(s)).toEqual([]); // standing: no further landings
  });

  it('reports a wall-kick (and no jump) for a kick', () => {
    const wall: Box = {
      min: { x: 1, y: 0, z: -20 },
      max: { x: 1.5, y: 10, z: 20 },
      material: 'wall',
    };
    const s = createScenario(flatLevel([wall]));
    placeInAir(s, 3);
    s.player.pos.x = 1 - body.width / 2 - 0.1;
    s.cmd.buttons = Buttons.jump;
    expect(kinds(tickEvents(s))).toEqual([SimEventKind.wallKick]);
  });

  it('reports the start of a slide once', () => {
    const s = createScenario();
    s.player.vel.x = 10;
    s.cmd.buttons = Buttons.crouch;
    expect(kinds(tickEvents(s))).toEqual([SimEventKind.slideStart]);
    expect(tickEvents(s)).toEqual([]);
  });
});

describe('head zone', () => {
  /** Shoots from 10 m at a dummy, aiming at `height` above its feet. Returns the shot. */
  function shootAt(height: number, crouched = false) {
    // A low ceiling over the dummy keeps it crouched (it would stand up otherwise).
    const ceiling: Box = {
      min: { x: -1, y: 1.2, z: -11 },
      max: { x: 1, y: 2, z: -9 },
      material: 'platform',
    };
    const s = createScenario(flatLevel(crouched ? [ceiling] : []));
    const dummy = addEntity(s.world, { x: 0, y: 0, z: -10 });
    run(s, 1);
    dummy.crouched = crouched;
    const eye = body.eyeHeight;
    s.cmd.yaw = quantizeYaw(0);
    s.cmd.pitch = quantizePitch(Math.atan2(height - eye, 10 - 0.4));
    s.cmd.buttons = Buttons.fire;
    run(s, 1);
    return s.world.shots[0]!;
  }

  it('counts hits in the top 0.35 m as head hits', () => {
    expect(shootAt(body.height - 0.1).headshot).toBe(true);
    expect(shootAt(body.height - body.headZone - 0.05).headshot).toBe(false);
    expect(shootAt(0.9).headshot).toBe(false);
  });

  it('moves the head zone down for a crouched target', () => {
    const shot = shootAt(body.crouchHeight - 0.1, true);
    expect(shot.hitEntity).toBe(1);
    expect(shot.headshot).toBe(true);
  });
});
