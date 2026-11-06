import { describe, expect, it } from 'vitest';
import { SimEventKind, type ShotEvent } from '../sim/types';
import { vec3 } from '../sim/vec';
import { GameAudio, type SoundPlayer } from './gameAudio';
import type { SoundName } from './synth';

function fake(): { player: SoundPlayer; played: [SoundName, number | undefined][] } {
  const played: [SoundName, number | undefined][] = [];
  return { player: { play: (name, intensity) => played.push([name, intensity]) }, played };
}

function shot(over: Partial<ShotEvent>): ShotEvent {
  return {
    shooter: 0,
    origin: vec3(),
    end: vec3(),
    normal: vec3(),
    hitEntity: -1,
    hitSomething: false,
    headshot: false,
    recoil: true,
    weapon: 0,
    pierced: false,
    ...over,
  };
}

describe('GameAudio', () => {
  it('climbs the stages of the kill sound within the window, up to 5 (v3 M31)', () => {
    const f = fake();
    const audio = new GameAudio(f.player);
    const kill = (victim: number, tick: number): string[] => {
      f.played.length = 0;
      audio.onSimEvent({ kind: SimEventKind.kill, entity: victim, value: 0, other: 0 }, tick);
      return f.played.map(([n]) => n).filter((n) => n !== 'shatter');
    };
    expect(kill(1, 0)).toEqual(['kill']);
    expect(kill(2, 120)).toEqual(['kill2']);
    expect(kill(3, 360)).toEqual(['kill3']); // exactly 4 s later
    expect(kill(4, 460)).toEqual(['kill4']);
    expect(kill(5, 560)).toEqual(['kill5']);
    expect(kill(5, 660)).toEqual(['kill5']);
    expect(kill(6, 901)).toEqual(['kill']); // one tick outside the window
  });

  it('starts the stages over on every death, also a fall without a kill event', () => {
    const f = fake();
    const audio = new GameAudio(f.player);
    const kill = (tick: number): SoundName => {
      f.played.length = 0;
      audio.onSimEvent({ kind: SimEventKind.kill, entity: 1, value: 0, other: 0 }, tick);
      return f.played[0]![0];
    };
    kill(0);
    expect(kill(60)).toBe('kill2');
    audio.onSimEvent({ kind: SimEventKind.kill, entity: 0, value: 0, other: 1 }, 70);
    expect(kill(80)).toBe('kill');
    expect(kill(90)).toBe('kill2');
    audio.ownDeath();
    expect(kill(100)).toBe('kill');
  });

  it('counts a ring-out as a kill for the stages', () => {
    const f = fake();
    const audio = new GameAudio(f.player);
    audio.ownKill(0);
    audio.onSimEvent({ kind: SimEventKind.kill, entity: 1, value: 0, other: 0 }, 60);
    audio.ownKill(120);
    expect(f.played.map(([n]) => n)).toEqual(['kill', 'kill2', 'shatter', 'kill3']);
  });

  it('a new match (ticks from 0 again) is no multi-kill', () => {
    const f = fake();
    const audio = new GameAudio(f.player);
    audio.ownKill(5000);
    audio.ownKill(10);
    expect(f.played.map(([n]) => n)).toEqual(['kill', 'kill']);
  });

  it('plays each gun its own shot, the whoosh only for a spent charge (M16)', () => {
    const f = fake();
    const audio = new GameAudio(f.player);
    audio.onShot(shot({}));
    audio.onShot(shot({ recoil: false }));
    audio.onShot(shot({ weapon: 1 }));
    audio.onShot(shot({ weapon: 2 }));
    audio.onShot(shot({ shooter: 1, weapon: 1 }));
    expect(f.played.map(([n]) => n)).toEqual([
      'shot',
      'recoil',
      'shot',
      'sniperShot',
      'recoil',
      'smgShot',
      'enemySniper',
    ]);
  });

  it('distinguishes body and head hits', () => {
    const f = fake();
    const audio = new GameAudio(f.player);
    audio.onShot(shot({ hitEntity: 1, hitSomething: true }));
    audio.onShot(shot({ hitEntity: 1, hitSomething: true, headshot: true }));
    expect(f.played.map(([n]) => n)).toEqual([
      'shot',
      'recoil',
      'hit',
      'shot',
      'recoil',
      'headshot',
    ]);
  });

  it('plays other shooters as a quieter, panned enemy shot', () => {
    const f = fake();
    new GameAudio(f.player).onShot(shot({ shooter: 2, hitEntity: 0 }), -0.5, 20);
    expect(f.played).toEqual([['enemyShot', 0.5]]);
  });

  it('plays hurt when the local player takes damage and kill on a kill by the player', () => {
    const f = fake();
    const audio = new GameAudio(f.player);
    audio.onSimEvent({ kind: SimEventKind.damage, entity: 0, value: 34, other: 1 });
    audio.onSimEvent({ kind: SimEventKind.kill, entity: 1, value: 0, other: 0 });
    audio.onSimEvent({ kind: SimEventKind.damage, entity: 1, value: 34, other: 0 });
    expect(f.played.map(([n]) => n)).toEqual(['hurt', 'kill', 'shatter']);
  });

  it('scales landings with impact speed and skips soft ones', () => {
    const f = fake();
    const audio = new GameAudio(f.player);
    audio.onSimEvent({ kind: SimEventKind.land, entity: 0, value: 2, other: -1 });
    audio.onSimEvent({ kind: SimEventKind.land, entity: 0, value: 6, other: -1 });
    audio.onSimEvent({ kind: SimEventKind.land, entity: 0, value: 30, other: -1 });
    expect(f.played).toHaveLength(2);
    const [soft, hard] = f.played;
    expect(soft![1]).toBeGreaterThan(0);
    expect(soft![1]).toBeLessThan(hard![1]!);
    expect(hard![1]).toBe(1);
  });

  it('plays the slide rush and the charge hum (M12)', () => {
    const f = fake();
    const audio = new GameAudio(f.player);
    audio.onSimEvent({ kind: SimEventKind.slideStart, entity: 0, value: 0, other: -1 });
    audio.onSimEvent({ kind: SimEventKind.slideStart, entity: 1, value: 0, other: -1 });
    audio.chargeReady();
    expect(f.played.map(([n]) => n)).toEqual(['slide', 'charge']);
  });
});

describe('3D sound (v2 M26)', () => {
  it("places other players' shots and steps in the world, own steps in the middle", () => {
    const at: [SoundName, number, number, number][] = [];
    const played: SoundName[] = [];
    const audio = new GameAudio({
      play: (name) => played.push(name),
      playAt: (name, _i, x, y, z) => at.push([name, x, y, z]),
    });
    audio.onShot(shot({ shooter: 1, origin: { x: 5, y: 1.6, z: -3 }, weapon: 1 }));
    audio.step(1, 2, 0, 4, 1);
    audio.step(0, 0, 0, 0, 1);
    expect(at).toEqual([
      ['enemySniper', 5, 1.6, -3],
      ['enemyStep', 2, 0.1, 4],
    ]);
    expect(played).toEqual(['step']);
  });
});
