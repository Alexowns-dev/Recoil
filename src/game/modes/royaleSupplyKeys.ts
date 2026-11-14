import type { GameConfig } from '../../sim/config';
import { Buttons, requestedSupply, type EntityState } from '../../sim/types';
import { cancelUse, pickSupply, quickRefusal, refusalOf, startUse, Supply } from './royaleSupplies';

/**
 * The player's supply keys in a Battle Royale (br-supplies, user: "when does it take the
 * small and when the big medkit? make the controls sensible, more intuitive"): one key per
 * supply (bandage, medkit, shield cell, battery) uses exactly that one; the quick heal and
 * quick shield keys pick the right one of their pair (`pickSupply`, the bots' rule).
 * A tap uses one; a key still held when a use ends starts the next. During a use the same
 * key again cancels it and another key switches to its supply. A key that would do nothing
 * is refused with a reason for the HUD. No allocations: the outcome's details are fields.
 */

/** Keys: 0-3 the item keys (supply order), then the two quick keys. */
const QUICK_HEAL = 4;
const QUICK_SHIELD = 5;

export const KeyOutcome = { none: 0, start: 1, cancel: 2, refuse: 3 } as const;

export class SupplyKeys {
  /** After start: the supply started. After refuse: the supply refused (a quick key: its pair's small one). */
  kind = -1;
  /** After refuse: a quick key was refused (the whole pair), and why (`Refusal`). */
  group = false;
  reason = -1;
  /** The key that started the use running now, and the key of a use that just ended. */
  private source = -1;
  private chain = -1;

  reset(): void {
    this.source = -1;
    this.chain = -1;
  }

  /**
   * No use running: a key pressed starts its supply or is refused; a key held since its last
   * use ended starts the next one, while one still helps.
   */
  idle(e: EntityState, buttons: number, before: number, config: GameConfig): number {
    const key = pressedKey(buttons, before);
    if (key >= 0) {
      const k = choose(e, key, config);
      return k < 0 ? this.refuse(e, key, config) : this.start(e, k, key, config);
    }
    if (this.chain >= 0 && held(this.chain, buttons)) {
      const k = choose(e, this.chain, config);
      if (k >= 0) return this.start(e, k, this.chain, config);
    }
    this.chain = -1;
    return KeyOutcome.none;
  }

  /**
   * A use running: the same key (or the quick key of its pair) cancels it; another key
   * switches to its supply, or is refused and the use goes on.
   */
  during(e: EntityState, buttons: number, before: number, config: GameConfig): number {
    const key = pressedKey(buttons, before);
    if (key < 0) return KeyOutcome.none;
    const shieldUse = e.useItem >= Supply.cell;
    const samePair = key >= QUICK_HEAL && (key === QUICK_SHIELD) === shieldUse;
    if (key === e.useItem || key === this.source || samePair) {
      cancelUse(e, config);
      this.cancelled();
      return KeyOutcome.cancel;
    }
    const k = choose(e, key, config);
    if (k < 0) return this.refuse(e, key, config);
    cancelUse(e, config);
    return this.start(e, k, key, config);
  }

  /** The use ended with its effect: a key still held goes on with the next. */
  finished(): void {
    this.chain = this.source;
    this.source = -1;
  }

  /** The use was cancelled (firing, switching): no going on. */
  cancelled(): void {
    this.chain = -1;
    this.source = -1;
  }

  private start(e: EntityState, k: number, key: number, config: GameConfig): number {
    if (!startUse(e, k, config.rules, config.weapon.maxHp)) return KeyOutcome.none;
    this.kind = k;
    this.source = key;
    this.chain = -1;
    return KeyOutcome.start;
  }

  private refuse(e: EntityState, key: number, config: GameConfig): number {
    const { rules } = config;
    const maxHp = config.weapon.maxHp;
    this.group = key >= QUICK_HEAL;
    this.kind = !this.group ? key : key === QUICK_HEAL ? Supply.bandage : Supply.cell;
    this.reason = this.group
      ? quickRefusal(e, key === QUICK_SHIELD, rules, maxHp)
      : refusalOf(e, key, rules, maxHp);
    return KeyOutcome.refuse;
  }
}

/** The key pressed this tick (an item key before the quick keys), or -1. */
function pressedKey(buttons: number, before: number): number {
  const item = requestedSupply(buttons);
  if (item >= 0 && item !== requestedSupply(before)) return item;
  const pressed = buttons & ~before;
  if (pressed & Buttons.heal) return QUICK_HEAL;
  if (pressed & Buttons.shieldUp) return QUICK_SHIELD;
  return -1;
}

function held(key: number, buttons: number): boolean {
  if (key < QUICK_HEAL) return requestedSupply(buttons) === key;
  return (buttons & (key === QUICK_HEAL ? Buttons.heal : Buttons.shieldUp)) !== 0;
}

/** The supply `key` would use for `e` now, or -1. */
function choose(e: EntityState, key: number, config: GameConfig): number {
  const { rules } = config;
  const maxHp = config.weapon.maxHp;
  if (key < QUICK_HEAL) return refusalOf(e, key, rules, maxHp) < 0 ? key : -1;
  return pickSupply(e, key === QUICK_SHIELD, rules, maxHp);
}
