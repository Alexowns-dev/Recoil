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
  it('multi-kills keep growing up to 6, a streak every 5 (v3 M31)', () => {
    const f = fake();
    const audio = new GameAudio(f.player);
    const kill = (victim: number, tick: number): string[] => {
      f.played.length = 0;
      audio.onSimEvent({ kind: SimEventKind.kill, entity: victim, value: 0, other: 0 }, tick);
      return f.played.map(([n]) => n).filter((n) => n !== 'kill' && n !== 'shatter');
    };
    expect(kill(1, 0)).toEqual([]);
    expect(kill(2, 120)).toEqual(['multi2']);
    expect(kill(3, 300)).toEqual(['multi3']);
    expect(kill(4, 400)).toEqual(['multi4']);
    expect(kill(5, 500)).toEqual(['multi5', 'spree']);
    expect(kill(5, 600)).toEqual(['multi6']);
    expect(kill(5, 700)).toEqual(['multi6']);
    // More than 3.5 s later: a single kill again, the spree goes on.
    expect(kill(6, 1000)).toEqual([]);
    // Dying ends both.
    audio.onSimEvent({ kind: SimEventKind.kill, entity: 0, value: 0, other: 1 }, 1010);
    expect(kill(7, 1020)).toEqual([]);
    expect(audio.streak.spree).toBe(1);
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
