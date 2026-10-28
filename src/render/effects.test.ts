import { Color, PerspectiveCamera, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { duel1 } from '../levels/duel1';
import { createEntity } from '../sim/world';
import { Effects } from './effects';
import { createDustPool } from './particles';

const camera = new PerspectiveCamera();
const at = { x: 0, y: 0, z: 0 };
const up = { x: 0, y: 1, z: 0 };

describe('particle pool', () => {
  it('never holds more than its capacity and reuses the oldest slots', () => {
    const pool = createDustPool(new Scene(), 32);
    const o = { life: 1, size0: 0.2, size1: 0.6, color: new Color(1, 1, 1) };
    for (let i = 0; i < 100; i++) pool.emit(0, 0, 0, 0, 1, 0, o);
    pool.update(1 / 60, camera);
    expect(pool.active).toBe(32);
  });

  it('lets particles die after their life', () => {
    const pool = createDustPool(new Scene(), 8);
    pool.emit(0, 0, 0, 0, 0, 0, { life: 0.3, size0: 1, size1: 1, color: new Color() });
    for (let t = 0; t < 30; t++) pool.update(1 / 60, camera);
    expect(pool.active).toBe(0);
  });
});

describe('effects', () => {
  it('has an effect for every movement event and for shots, and all of it fades', () => {
    const fx = new Effects(new Scene(), duel1);
    fx.landing(at, 20);
    expect(fx.activeParticles).toBeGreaterThan(10);
    fx.landing(at, 2); // stepping down: nothing
    expect(fx.activeParticles).toBe(16);
    fx.jump(at);
    fx.wallKick(at);
    fx.kill(at);
    fx.impact(at, up);
    fx.recoilBlast(at, up);
    fx.shot(at, { x: 0, y: 0, z: -10 }, true);
    const busy = fx.activeParticles;
    expect(busy).toBeGreaterThan(40);
    for (let t = 0; t < 180; t++) fx.update(1 / 60, camera);
    expect(fx.activeParticles).toBe(0);
  });

  it('leaves a slide trail and a cloud puff when a body falls into the clouds', () => {
    const fx = new Effects(new Scene(), duel1);
    const e = createEntity(0, { x: 0, y: 0, z: 0 }, 0, 2, 100);
    e.slideTicks = 30;
    e.onGround = true;
    e.vel.x = 10;
    const posOf = (_: number, out: import('three').Vector3) => out.set(e.pos.x, e.pos.y, e.pos.z);
    fx.track([e], posOf, 0.2);
    expect(fx.activeParticles).toBe(1);
    e.slideTicks = 0;
    e.onGround = false;
    e.pos.y = duel1.killY + 4; // below the cloud sea (killY + 5)
    fx.track([e], posOf, 1 / 60);
    expect(fx.activeParticles).toBeGreaterThan(10);
  });
});
