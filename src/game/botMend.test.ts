import { describe, expect, it } from 'vitest';
import { canHeal, canShield, mended, wantsMend } from '../bot/mend';
import type { EntityState } from '../sim/types';
import { createEntity } from '../sim/world';

function fighter(hp: number, shield: number, supplies: number[]): EntityState {
  const e = createEntity(0, { x: 0, y: 0, z: 0 }, 0, 0, hp);
  e.inventory = true;
  e.shield = shield;
  e.supplies = [...supplies];
  return e;
}

describe('Battle Royale mend rules (bots-tougher)', () => {
  const foe = fighter(100, 50, [0, 0, 0, 0]);

  it('breaks off when low and carrying something that helps', () => {
    expect(wantsMend(fighter(45, 0, [1, 0, 0, 0]), foe, 100, 200, false)).toBe(true);
    expect(wantsMend(fighter(80, 10, [0, 0, 1, 0]), foe, 100, 200, false)).toBe(true);
    // Shield just broke, hurt: back off and shield up.
    expect(wantsMend(fighter(70, 0, [0, 0, 0, 1]), foe, 100, 200, true)).toBe(true);
    expect(wantsMend(fighter(70, 40, [0, 0, 0, 1]), foe, 100, 200, false)).toBe(false);
  });

  it('fights on with nothing to use, outside a Battle Royale, or to finish a dying foe', () => {
    expect(wantsMend(fighter(30, 0, [0, 0, 0, 0]), foe, 100, 200, false)).toBe(false);
    const duel = fighter(30, 0, [1, 1, 1, 1]);
    duel.inventory = false;
    expect(wantsMend(duel, foe, 100, 200, false)).toBe(false);
    const dying = fighter(20, 0, [0, 0, 0, 0]);
    expect(wantsMend(fighter(60, 0, [0, 1, 0, 0]), dying, 100, 200, false)).toBe(false);
  });

  it('returns once healed and shielded as far as its supplies go', () => {
    expect(mended(fighter(60, 0, [0, 1, 0, 0]), 100, 200)).toBe(false);
    expect(mended(fighter(90, 40, [0, 1, 1, 0]), 100, 200)).toBe(false);
    expect(mended(fighter(90, 100, [0, 1, 1, 0]), 100, 200)).toBe(true);
    expect(mended(fighter(40, 0, [0, 0, 0, 0]), 100, 200)).toBe(true);
    // A bandage does not help above 75 health (its cap), as the match's heal rule.
    expect(canHeal(fighter(80, 0, [3, 0, 0, 0]), 100)).toBe(false);
    expect(canShield(fighter(80, 100, [0, 0, 2, 0]), 100)).toBe(false);
  });
});
