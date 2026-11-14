import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../sim/config';
import type { EntityState } from '../sim/types';
import { Refusal, Supply } from '../game/modes/royaleSupplies';
import { refusalText, segmentFill, supplyGain, supplySlots } from './royaleVitals';

const rules = defaultConfig.rules;
const maxHp = defaultConfig.weapon.maxHp;

function fighter(hp: number, shield: number, supplies: number[]): EntityState {
  return { hp, shield, supplies, useItem: -1 } as unknown as EntityState;
}

describe('Battle Royale vitals card', () => {
  it('shows four slots with their counts and tags the ones the quick keys would use', () => {
    const slots = supplySlots(fighter(40, 30, [2, 1, 3, 1]), rules, maxHp);
    expect(slots.map((s) => s.kind)).toEqual([
      Supply.bandage,
      Supply.medkit,
      Supply.cell,
      Supply.battery,
    ]);
    expect(slots.map((s) => s.count)).toEqual([2, 1, 3, 1]);
    expect(slots.every((s) => s.state === 'ready')).toBe(true);
    // 60 health missing: quick heal takes the medkit; 70 shield missing: the battery.
    expect(slots.map((s) => s.quick)).toEqual([false, true, false, true]);
    // A little missing: the small shield cell; above the bandage cap only the medkit helps.
    const near = supplySlots(
      fighter(maxHp - 10, rules.royaleMaxShield - 10, [2, 1, 3, 1]),
      rules,
      maxHp,
    );
    expect(near.map((s) => s.quick)).toEqual([false, true, true, false]);
    expect(near[0]!.state).toBe('idle');
  });

  it('dims a slot that would do nothing and greys one that is not carried', () => {
    const full = supplySlots(fighter(maxHp, rules.royaleMaxShield, [2, 0, 1, 0]), rules, maxHp);
    expect(full.map((s) => s.state)).toEqual(['idle', 'out', 'idle', 'out']);
    expect(full.some((s) => s.quick)).toBe(false);
    const capped = supplySlots(fighter(rules.royaleBandageCap, 0, [3, 0, 0, 0]), rules, maxHp);
    expect(capped[0]).toMatchObject({ state: 'idle', quick: false });
  });

  it('says what each supply gives and why a key did nothing', () => {
    expect([0, 1, 2, 3].map((k) => supplyGain(k, rules))).toEqual([
      `+${rules.royaleBandage} to ${rules.royaleBandageCap}`,
      `+${rules.royaleMedkit}`,
      `+${rules.royaleShieldCell}`,
      `+${rules.royaleBattery}`,
    ]);
    expect(refusalText(Supply.medkit, false, Refusal.none, rules)).toBe('No medkits');
    expect(refusalText(Supply.cell, true, Refusal.none, rules)).toBe('No shields');
    expect(refusalText(Supply.bandage, true, Refusal.none, rules)).toBe('No heals');
    expect(refusalText(Supply.bandage, false, Refusal.hpFull, rules)).toBe('Health is full');
    expect(refusalText(Supply.bandage, false, Refusal.capped, rules)).toContain(
      `up to ${rules.royaleBandageCap}`,
    );
    expect(refusalText(Supply.battery, false, Refusal.shieldFull, rules)).toBe('Shield is full');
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
