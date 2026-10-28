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

  it('ignores other shooters', () => {
    const f = fake();
    new GameAudio(f.player).onShot(shot({ shooter: 2, hitEntity: 0 }));
    expect(f.played).toEqual([]);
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
});
