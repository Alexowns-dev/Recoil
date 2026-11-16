import { describe, expect, it } from 'vitest';
import type { Bot } from '../../bot/bot';
import { royale } from '../../levels/royale';
import type { EntityState, Vec3 } from '../../sim/types';
import { SkyWait } from './royaleSkyWait';
import { dealSkySpots, skySpots } from './royaleStart';

const level = royale();
const sky = level.sky as { x: number; y: number; z: number; half: number };
type Fake = Pick<
  Bot,
  'errand' | 'errandUrgent' | 'errandDirect' | 'sightRange' | 'keepIn' | 'zoneHurts'
>;
const fake = (): Fake => ({
  errand: null,
  errandUrgent: true,
  errandDirect: false,
  sightRange: 100,
  keepIn: null,
  zoneHurts: true,
});
const at = (p: Vec3) => ({ pos: { ...p } }) as EntityState;

/** Where each of 45 bots walks `tick` ticks in (nobody has moved; leaving late). */
function goals(seed: number, tick: number, leaveIn = 9999): Vec3[] {
  const wait = new SkyWait(skySpots(level), seed, sky);
  const starts = dealSkySpots(level, 45, seed);
  const bots = starts.map(() => fake());
  for (let t = 0; t <= tick; t += 30)
    starts.forEach((s, e) => wait.steer(bots[e] as Bot, e, at(s), t, leaveIn, 0, -300));
  return bots.map((b) => ({ ...(b.errand as Vec3) }));
}

describe('Bots waiting on the sky island', () => {
  it('walk to spread-out spots of their own, not one shared spot', () => {
    const spots = goals(3, 6 * 60);
    let crowd = 0;
    for (const a of spots) {
      let near = 0;
      for (const b of spots) if (Math.hypot(a.x - b.x, a.z - b.z) <= 3) near++;
      crowd = Math.max(crowd, near);
    }
    // 45 bots on a 32 m plaza: never more than a handful within 3 m of one spot.
    expect(crowd).toBeLessThanOrEqual(6);
    expect(new Set(spots.map((s) => `${s.x},${s.z}`)).size).toBeGreaterThan(30);
  });

  it('do not fight up there and walk straight (the island has no waypoints)', () => {
    const wait = new SkyWait(skySpots(level), 1, sky);
    const bot = fake();
    wait.steer(bot as Bot, 2, at(skySpots(level)[0] as Vec3), 0, 600, 0, 0);
    expect(bot.sightRange).toBe(0);
    expect(bot.errandDirect).toBe(true);
    expect(bot.errandUrgent).toBe(false);
    expect(bot.zoneHurts).toBe(false);
  });

  it('go to the rim on their landing side shortly before the jump', () => {
    const spots = goals(4, 60, 120);
    for (const s of spots) {
      // Landing spot due -z: they stand on the island's -z side, near its rim.
      expect(s.z - sky.z).toBeLessThan(-sky.half * 0.6);
    }
  });

  it('are the same for the same seed, different for another', () => {
    expect(goals(7, 10 * 60)).toEqual(goals(7, 10 * 60));
    expect(goals(7, 10 * 60)).not.toEqual(goals(8, 10 * 60));
  });
});
