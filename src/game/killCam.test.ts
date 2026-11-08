import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig } from '../sim/config';
import { flatLevel } from '../sim/scenario';
import type { EntityState } from '../sim/types';
import { KillCam } from './killCam';
import { Session } from './session';

const FRAME = 1000 / 60;

/** A session with the player and one bot; the bot walks along +X at 1 m per second. */
function recorded(
  killAt: number,
  frames: number,
  secondary?: boolean,
): { cam: KillCam; now: number } {
  const session = new Session(flatLevel(), cloneConfig(defaultConfig), null, 1);
  const cam = new KillCam(session, session.world.config);
  const bot = session.world.entities[1] as EntityState;
  let now = 0;
  for (let f = 0; f < frames; f++) {
    now = f * FRAME;
    bot.pos.x = now / 1000;
    cam.record(now, 1, 0, 0);
    if (f === killAt) {
      cam.noteKill(1, 0, now);
      if (secondary !== undefined) {
        cam.noteShot({ ...session.world.shots[0]!, weapon: 3, secondary, pierced: false }, now);
      }
    }
  }
  return { cam, now };
}

describe('kill sounds in the final kill cam', () => {
  function play(cam: KillCam, from: number): number[] {
    const stages: number[] = [];
    cam.onReplayKill = (stage) => stages.push(stage);
    cam.playFinal(from, () => undefined);
    const camera = new PerspectiveCamera();
    for (let now = from; cam.playing; now += FRAME) cam.frame(now, camera);
    return stages;
  }

  function fresh(): KillCam {
    const s = new Session(flatLevel(), cloneConfig(defaultConfig), null, 3);
    return new KillCam(s, s.world.config);
  }

  /** Records `frames` frames with kills [frame, killer, victim]; returns the last time. */
  function tape(cam: KillCam, frames: number, kills: [number, number, number][]): number {
    let last = 0;
    for (let f = 0; f < frames; f++) {
      last = f * FRAME;
      cam.record(last, 1, 0, 0);
      for (const [at, killer, victim] of kills) if (at === f) cam.noteKill(killer, victim, last);
    }
    return last;
  }

  it('climbs with the killer multi-kill inside the clip', () => {
    const cam = fresh();
    const last = tape(cam, 700, [
      [480, 1, 0],
      [520, 1, 2],
      [560, 1, 0],
    ]);
    expect(play(cam, last)).toEqual([1, 2, 3]);
  });

  it('keeps the stage of a chain that began before the clip', () => {
    const cam = fresh();
    const last = tape(cam, 900, [
      [240, 1, 2],
      [420, 1, 2],
      [640, 1, 2],
    ]);
    expect(play(cam, last)).toEqual([2, 3]);
  });

  it('plays only the killer in view, and a death starts the count over', () => {
    const cam = fresh();
    const last = tape(cam, 800, [
      [440, 1, 0],
      [480, 2, 1],
      [560, 1, 2],
    ]);
    // Killer 1 kills, dies to entity 2 (silent here), and starts over with its next kill.
    expect(play(cam, last)).toEqual([1, 1]);
  });

  it('holds at the fifth stage in the sound itself, not on the tape', () => {
    const cam = fresh();
    const kills: [number, number, number][] = [];
    for (let k = 0; k < 6; k++) kills.push([440 + k * 20, 1, 0]);
    const last = tape(cam, 700, kills);
    expect(play(cam, last)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('final kill cam (v2 M26)', () => {
  it.each([false, true])('retains the knife attack type (secondary: %s)', (secondary) => {
    const { cam, now } = recorded(480, 660, secondary);
    const shots: [number, boolean, boolean][] = [];
    cam.onReplayShot = (s) => shots.push([s.weapon, !!s.secondary, s.pierced]);
    cam.playFinal(now, () => undefined);
    const camera = new PerspectiveCamera();
    for (let t = now; cam.frame(t, camera); t += FRAME) {
      /* play to the end */
    }
    expect(shots).toEqual([[3, secondary, false]]);
  });

  it('plays the last kill smoothly: never backwards, slow at the kill, about 6.5 s', () => {
    // Kill at 8 s, the round ends 3 s later: the clip is 4 s before to 1 s after the kill.
    const { cam, now } = recorded(480, 660);
    let done = false;
    cam.playFinal(now, () => (done = true));
    expect(cam.playing).toBe(true);
    const camera = new PerspectiveCamera();
    const bot = cam.world.entities[1] as EntityState;
    let last = -Infinity;
    let t = now;
    let slowest = 0;
    let xAtSlowest = 0;
    while (cam.frame(t, camera)) {
      // Positions only move forward with the walk (no jumping back and forth).
      expect(bot.pos.x).toBeGreaterThanOrEqual(last - 1e-9);
      last = bot.pos.x;
      if (cam.slow > slowest) {
        slowest = cam.slow;
        xAtSlowest = bot.pos.x;
      }
      t += FRAME;
    }
    expect(done).toBe(true);
    // The clip covers 4 s .. 9 s of the walk; full slow motion right around the kill (8 s).
    expect(last).toBeCloseTo(9, 1);
    expect(slowest).toBe(1);
    expect(xAtSlowest).toBeGreaterThan(7.3);
    expect(xAtSlowest).toBeLessThan(8.3);
    const seconds = (t - now) / 1000;
    expect(seconds).toBeGreaterThan(6);
    expect(seconds).toBeLessThan(7.2);
  });

  it('waits for the second after a kill that ends the round, and skips a round without one', () => {
    const { cam, now } = recorded(300, 301);
    let done = false;
    cam.playFinal(now, () => (done = true));
    expect(cam.playing).toBe(false); // the second after the kill is not on tape yet
    cam.record(now + 1100, 1, 0, 0);
    expect(cam.playing).toBe(true);
    const fresh = recorded(-1, 100);
    let skipped = false;
    fresh.cam.playFinal(fresh.now, () => (skipped = true));
    expect(skipped).toBe(true);
    expect(done).toBe(false);
  });
});
