import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig } from '../../sim/config';
import { Buttons, selectSupplyBits, type EntityState } from '../../sim/types';
import {
  cancelUse,
  pickSupply,
  quickRefusal,
  Refusal,
  refusalOf,
  Supply,
  tickUse,
  useTicksOf,
} from './royaleSupplies';
import { KeyOutcome, SupplyKeys } from './royaleSupplyKeys';

const config = cloneConfig(defaultConfig);
const rules = config.rules;
const maxHp = config.weapon.maxHp;

function fighter(hp: number, shield: number, supplies: number[]): EntityState {
  return {
    hp,
    shield,
    supplies: [...supplies],
    useItem: -1,
    useTicks: 0,
    reloadTicks: 0,
    adsTicks: 0,
    switchTicks: 0,
    weapon: 0,
    onGround: true,
    vel: { x: 0, y: 0, z: 0 },
  } as unknown as EntityState;
}

/** The mode's player path in short: keys first, then the use goes on. */
class Driver {
  readonly keys = new SupplyKeys();
  private prev = 0;
  readonly started: number[] = [];
  readonly done: number[] = [];
  readonly refused: [number, boolean, number][] = [];

  constructor(readonly e: EntityState) {}

  tick(buttons: number): void {
    const { e, keys } = this;
    const before = this.prev;
    this.prev = buttons;
    let outcome: number;
    if (e.useItem >= 0) {
      if (buttons & Buttons.fire) {
        cancelUse(e, config);
        keys.cancelled();
        return;
      }
      outcome = keys.during(e, buttons, before, config);
      this.report(outcome);
      if (outcome === KeyOutcome.start || outcome === KeyOutcome.cancel || e.useItem < 0) return;
      const k = tickUse(e, config);
      if (k >= 0) {
        keys.finished();
        this.done.push(k);
      }
      return;
    }
    this.report(keys.idle(e, buttons, before, config));
  }

  hold(buttons: number, ticks: number): void {
    for (let i = 0; i < ticks; i++) this.tick(buttons);
  }

  private report(outcome: number): void {
    if (outcome === KeyOutcome.start) this.started.push(this.keys.kind);
    if (outcome === KeyOutcome.refuse)
      this.refused.push([this.keys.kind, this.keys.group, this.keys.reason]);
  }
}

const item = (k: number): number => selectSupplyBits(k);

describe('quick heal and quick shield pick (the bots use the same rule)', () => {
  it('takes the big one when 50 or more is missing or the small one cannot help', () => {
    const all = [5, 2, 5, 2];
    const heal = (hp: number): number => pickSupply(fighter(hp, 0, all), false, rules, maxHp);
    const shield = (s: number): number => pickSupply(fighter(100, s, all), true, rules, maxHp);
    expect(heal(20)).toBe(Supply.medkit);
    expect(heal(50)).toBe(Supply.medkit);
    expect(heal(51)).toBe(Supply.bandage);
    expect(heal(74)).toBe(Supply.bandage);
    // At the bandage cap and above: only the medkit helps.
    expect(heal(rules.royaleBandageCap)).toBe(Supply.medkit);
    expect(heal(maxHp)).toBe(-1);
    expect(shield(0)).toBe(Supply.battery);
    expect(shield(50)).toBe(Supply.battery);
    expect(shield(51)).toBe(Supply.cell);
    expect(shield(rules.royaleMaxShield)).toBe(-1);
    // Only one kind carried: that one, whatever is missing.
    expect(pickSupply(fighter(20, 0, [3, 0, 0, 0]), false, rules, maxHp)).toBe(Supply.bandage);
    expect(pickSupply(fighter(90, 0, [0, 1, 0, 0]), false, rules, maxHp)).toBe(Supply.medkit);
  });

  it('names why a key would do nothing', () => {
    const e = fighter(maxHp, rules.royaleMaxShield, [1, 1, 1, 0]);
    expect(refusalOf(e, Supply.bandage, rules, maxHp)).toBe(Refusal.hpFull);
    expect(refusalOf(e, Supply.cell, rules, maxHp)).toBe(Refusal.shieldFull);
    expect(refusalOf(e, Supply.battery, rules, maxHp)).toBe(Refusal.none);
    e.hp = rules.royaleBandageCap;
    expect(refusalOf(e, Supply.bandage, rules, maxHp)).toBe(Refusal.capped);
    expect(refusalOf(e, Supply.medkit, rules, maxHp)).toBe(-1);
    expect(quickRefusal(e, false, rules, maxHp)).toBe(-1);
    e.supplies[Supply.medkit] = 0;
    expect(quickRefusal(e, false, rules, maxHp)).toBe(Refusal.capped);
    expect(quickRefusal(e, true, rules, maxHp)).toBe(Refusal.shieldFull);
    expect(quickRefusal(fighter(50, 0, [0, 0, 0, 0]), true, rules, maxHp)).toBe(Refusal.none);
  });
});

describe('the player supply keys (br-supplies)', () => {
  it('an item key uses exactly that item, even where the quick key would pick the other', () => {
    const d = new Driver(fighter(30, 0, [3, 1, 0, 0]));
    // 70 missing: quick heal would take the medkit; the bandage key takes a bandage.
    d.tick(item(Supply.bandage));
    d.hold(0, useTicksOf(Supply.bandage, rules) + 2);
    expect(d.started).toEqual([Supply.bandage]);
    expect(d.done).toEqual([Supply.bandage]);
    expect(d.e.hp).toBe(30 + rules.royaleBandage);
    expect(d.e.supplies).toEqual([2, 1, 0, 0]);
    // The quick heal key now: 50 missing, the medkit.
    d.tick(Buttons.heal);
    expect(d.started).toEqual([Supply.bandage, Supply.medkit]);
  });

  it('holding a key goes on with the next one while it helps; a tap uses one', () => {
    const d = new Driver(fighter(20, 0, [5, 0, 0, 0]));
    const one = useTicksOf(Supply.bandage, rules);
    d.hold(item(Supply.bandage), one * 4);
    // 20 -> 40 -> 60 -> 75 (cap): three, then nothing more helps and nothing is refused.
    expect(d.done).toEqual([Supply.bandage, Supply.bandage, Supply.bandage]);
    expect(d.e.hp).toBe(rules.royaleBandageCap);
    expect(d.refused).toEqual([]);
    const tap = new Driver(fighter(20, 0, [5, 0, 0, 0]));
    tap.tick(item(Supply.bandage));
    tap.hold(0, one * 3);
    expect(tap.done).toEqual([Supply.bandage]);
  });

  it('the same key again cancels; another key switches to its item', () => {
    const d = new Driver(fighter(40, 0, [2, 1, 2, 1]));
    d.tick(item(Supply.medkit));
    d.hold(0, 10);
    d.tick(item(Supply.medkit));
    expect(d.e.useItem).toBe(-1);
    expect(d.e.supplies[Supply.medkit]).toBe(1);
    // Medkit, then the battery key: the battery runs now, the medkit is kept.
    d.tick(0);
    d.tick(item(Supply.medkit));
    d.tick(0);
    d.tick(item(Supply.battery));
    expect(d.e.useItem).toBe(Supply.battery);
    expect(d.started).toEqual([Supply.medkit, Supply.medkit, Supply.battery]);
    // The quick shield key during a shield use cancels it (same pair).
    d.tick(0);
    d.tick(Buttons.shieldUp);
    expect(d.e.useItem).toBe(-1);
  });

  it('a key that would do nothing is refused with its reason and a running use goes on', () => {
    const d = new Driver(fighter(maxHp, 0, [2, 0, 1, 0]));
    d.tick(item(Supply.bandage));
    d.tick(0);
    d.tick(item(Supply.medkit));
    d.tick(0);
    d.tick(Buttons.heal);
    expect(d.refused).toEqual([
      [Supply.bandage, false, Refusal.hpFull],
      [Supply.medkit, false, Refusal.none],
      [Supply.bandage, true, Refusal.hpFull],
    ]);
    // A cell runs; the full-health bandage key does not stop it.
    d.tick(0);
    d.tick(item(Supply.cell));
    d.tick(0);
    d.tick(item(Supply.bandage));
    expect(d.e.useItem).toBe(Supply.cell);
    expect(d.refused.length).toBe(4);
    // Held keys are refused once, not every tick.
    d.hold(0, useTicksOf(Supply.cell, rules) + 1);
    d.hold(item(Supply.bandage), 30);
    expect(d.refused.length).toBe(5);
  });

  it('firing cancels and a key still held does not start again', () => {
    const d = new Driver(fighter(20, 0, [5, 0, 0, 0]));
    d.hold(item(Supply.bandage), 10);
    d.tick(item(Supply.bandage) | Buttons.fire);
    expect(d.e.useItem).toBe(-1);
    d.hold(item(Supply.bandage), 30);
    expect(d.e.useItem).toBe(-1);
    expect(d.started).toEqual([Supply.bandage]);
  });
});
