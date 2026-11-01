import { describe, expect, it } from 'vitest';
import type { GameAudio } from '../audio/gameAudio';
import { cloneConfig, defaultConfig } from '../sim/config';
import { flatLevel } from '../sim/scenario';
import { Footsteps } from './footsteps';
import { Session } from './session';

function setup(): { session: Session; steps: number[]; feet: Footsteps } {
  const session = new Session(flatLevel(), cloneConfig(defaultConfig), null);
  const steps: number[] = [];
  const audio = { step: (e: number) => steps.push(e) } as unknown as GameAudio;
  return { session, steps, feet: new Footsteps(session, audio) };
}

describe('footsteps (v2 M26)', () => {
  it('steps once per stride while running, silent when walking slowly or crouched', () => {
    const { session, steps, feet } = setup();
    const p = session.player;
    p.onGround = true;
    p.vel.x = 7.4; // sprint: a step every 2.15 m
    for (let f = 0; f < 60; f++) feet.update(1 / 60, 1);
    expect(steps.length).toBe(3); // 7.4 m in one second
    steps.length = 0;
    p.vel.x = 1.5;
    for (let f = 0; f < 120; f++) feet.update(1 / 60, 1);
    p.vel.x = 7.4;
    p.crouched = true;
    for (let f = 0; f < 60; f++) feet.update(1 / 60, 1);
    expect(steps.length).toBe(0);
  });
});
