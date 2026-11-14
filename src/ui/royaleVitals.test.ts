import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../sim/config';
import type { EntityState } from '../sim/types';
import { Supply } from '../game/modes/royaleSupplies';
import { segmentFill, supplyGroup } from './royaleVitals';

const rules = defaultConfig.rules;
const maxHp = defaultConfig.weapon.maxHp;

function fighter(hp: number, shield: number, supplies: number[]): EntityState {
  return { hp, shield, supplies, useItem: -1 } as unknown as EntityState;
}

describe('Battle Royale vitals card', () => {
  it('each key shows its two supplies and the one it would use now', () => {
    const e = fighter(40, 30, [2, 1, 3, 1]);
    const heal = supplyGroup(e, false, rules, maxHp);
    expect(heal.kinds).toEqual([Supply.bandage, Supply.medkit]);
    expect(heal.counts).toEqual([2, 1]);
    // 60 missing: the medkit.
    expect(heal).toMatchObject({ picks: Supply.medkit, state: 'ready' });
    const shield = supplyGroup(e, true, rules, maxHp);
    expect(shield.counts).toEqual([3, 1]);
    // 70 missing: the battery.
    expect(shield).toMatchObject({ picks: Supply.battery, state: 'ready' });
    // A little missing: the small shield cell; above the bandage cap only the medkit helps.
    const near = fighter(maxHp - 10, rules.royaleMaxShield - 10, [2, 1, 3, 1]);
    expect(supplyGroup(near, false, rules, maxHp).picks).toBe(Supply.medkit);
    expect(supplyGroup(near, true, rules, maxHp).picks).toBe(Supply.cell);
  });

  it('says why a key does nothing: full, only bandages at their cap, nothing carried', () => {
    expect(supplyGroup(fighter(maxHp, 0, [2, 1, 0, 0]), false, rules, maxHp).state).toBe('full');
    expect(supplyGroup(fighter(maxHp, 0, [2, 1, 0, 0]), true, rules, maxHp).state).toBe('none');
    const capped = fighter(rules.royaleBandageCap, 0, [3, 0, 0, 0]);
    expect(supplyGroup(capped, false, rules, maxHp)).toMatchObject({ picks: -1, state: 'capped' });
    const full = fighter(50, rules.royaleMaxShield, [0, 0, 2, 0]);
    expect(supplyGroup(full, true, rules, maxHp).state).toBe('full');
  });

  it('fills the shield segment by segment, one cell each', () => {
    const per = rules.royaleShieldCell;
    const fills = (shield: number): number[] =>
      [0, 1, 2, 3].map((i) => segmentFill(shield, i, per));
    expect(fills(0)).toEqual([0, 0, 0, 0]);
    expect(fills(60)).toEqual([1, 1, 0.4, 0]);
    expect(fills(100)).toEqual([1, 1, 1, 1]);
  });
});
