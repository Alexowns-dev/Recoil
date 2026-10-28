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
    ...over,
  };
}

describe('GameAudio', () => {
  it('plays shot + recoil, or a dry click without a charge', () => {
    const f = fake();
    const audio = new GameAudio(f.player);
    audio.onShot(shot({}));
    audio.onShot(shot({ recoil: false }));
    expect(f.played.map(([n]) => n)).toEqual(['shot', 'recoil', 'dryFire']);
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

  it('plays the wall-kick sound for the local player only', () => {
    const f = fake();
    const audio = new GameAudio(f.player);
    audio.onSimEvent({ kind: SimEventKind.wallKick, entity: 0, value: 0, other: -1 });
    audio.onSimEvent({ kind: SimEventKind.wallKick, entity: 3, value: 0, other: -1 });
    audio.onSimEvent({ kind: SimEventKind.jump, entity: 0, value: 0, other: -1 });
    expect(f.played.map(([n]) => n)).toEqual(['wallKick']);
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
