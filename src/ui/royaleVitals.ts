import './royaleVitals.css';
import type { RulesConfig } from '../sim/config';
import type { EntityState } from '../sim/types';
import { pickSupply, Supply, SUPPLY_NAMES } from '../game/modes/royaleSupplies';
import { SUPPLY_ICONS } from './supplyIcons';

/** What one supply key (heal or shield) does right now. */
export interface SupplyGroup {
  /** The small and the big supply of the group, and how many of each are carried. */
  kinds: readonly [number, number];
  counts: readonly [number, number];
  /** The supply the key would use now (-1: none). */
  picks: number;
  /**
   * ready: the key uses `picks`; full: health or shield is full; capped: only bandages are
   * left and health is at their cap; none: nothing of the group carried.
   */
  state: 'ready' | 'full' | 'capped' | 'none';
}

/** The heal group (`shield` false) or the shield group of `e`, as the HUD shows it. */
export function supplyGroup(
  e: Readonly<EntityState>,
  shield: boolean,
  rules: RulesConfig,
  maxHp: number,
): SupplyGroup {
  const kinds = shield
    ? ([Supply.cell, Supply.battery] as const)
    : ([Supply.bandage, Supply.medkit] as const);
  const counts = [e.supplies[kinds[0]] ?? 0, e.supplies[kinds[1]] ?? 0] as const;
  const picks = pickSupply(e as EntityState, shield, rules, maxHp);
  const full = shield ? e.shield >= rules.royaleMaxShield : e.hp >= maxHp;
  const state =
    counts[0] + counts[1] === 0 ? 'none' : picks >= 0 ? 'ready' : full ? 'full' : 'capped';
  return { kinds, counts, picks, state };
}

/** Share 0..1 of shield segment `i` (each holds one shield cell's worth). */
export function segmentFill(shield: number, i: number, perSegment: number): number {
  return Math.max(0, Math.min(1, (shield - i * perSegment) / perSegment));
}

/** Stores `v` at `i`; true when it was there already. */
function same(state: number[], i: number, v: number): boolean {
  if (state[i] === v) return true;
  state[i] = v;
  return false;
}

/**
 * The Battle Royale vitals card (HUD milestone, bottom left): the shield in segments of one
 * cell each over the health bar, then the two supply keys, each with what it carries and
 * what it would use now. Hits flash the bar they hit; a broken shield cracks. The DOM is
 * touched only when a shown number changed.
 */
export class RoyaleVitals {
  healKey = '5';
  shieldKey = '6';
  private readonly root: HTMLDivElement;
  private readonly shieldRow: HTMLElement;
  private readonly hpRow: HTMLElement;
  private readonly segBox: HTMLElement;
  private segs: HTMLElement[] = [];
  private readonly hpFill: HTMLElement;
  private readonly hpGhost: HTMLElement;
  private readonly shieldValue: HTMLElement;
  private readonly hpValue: HTMLElement;
  private readonly heal: HTMLElement;
  private readonly shield: HTMLElement;
  private readonly state: number[] = new Array<number>(12).fill(NaN);
  private shownHp = -1;
  private shownShield = -1;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'royale-vitals';
    this.root.innerHTML = `
      <div class="rv-row rv-shield"><span class="rv-icon"><svg viewBox="0 0 24 24"><path d="M12 2.5 20 5.5v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10v-6z"/></svg></span><div class="rv-segs"></div><b class="rv-num">0</b></div>
      <div class="rv-row rv-hp"><span class="rv-icon"><svg viewBox="0 0 24 24"><path d="M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5z"/></svg></span><div class="rv-bar"><i class="rv-ghost"></i><i class="rv-fill"></i></div><b class="rv-num">100</b></div>
      <div class="rv-keys"><div class="rv-g"></div><div class="rv-g"></div></div>`;
    parent.appendChild(this.root);
    const q = (c: string): HTMLElement => this.root.querySelector(c) as HTMLElement;
    this.shieldRow = q('.rv-shield');
    this.hpRow = q('.rv-hp');
    this.segBox = q('.rv-segs');
    this.hpFill = q('.rv-fill');
    this.hpGhost = q('.rv-ghost');
    this.shieldValue = q('.rv-shield .rv-num');
    this.hpValue = q('.rv-hp .rv-num');
    [this.heal, this.shield] = this.root.querySelectorAll<HTMLElement>('.rv-g') as unknown as [
      HTMLElement,
      HTMLElement,
    ];
  }

  /** `on`: alive and on the ground (supplies only count there; hidden while out). */
  update(me: Readonly<EntityState>, on: boolean, rules: RulesConfig, maxHp: number): void {
    this.root.hidden = !me.alive;
    if (!me.alive) return;
    const hp = Math.max(0, Math.round(me.hp));
    const shield = Math.max(0, Math.round(me.shield));
    this.updateBars(me, hp, shield, rules, maxHp);
    const st = this.state;
    let unchanged = same(st, 0, on ? 1 : 0) && same(st, 1, me.useItem);
    unchanged = same(st, 2, hp) && unchanged;
    unchanged = same(st, 3, shield) && unchanged;
    for (let k = 0; k < 4; k++) unchanged = same(st, 4 + k, me.supplies[k] ?? 0) && unchanged;
    if (unchanged) return;
    this.group(this.heal, supplyGroup(me, false, rules, maxHp), this.healKey, 'Heal', me, on);
    this.group(this.shield, supplyGroup(me, true, rules, maxHp), this.shieldKey, 'Shield', me, on);
  }

  private updateBars(
    me: Readonly<EntityState>,
    hp: number,
    shield: number,
    rules: RulesConfig,
    maxHp: number,
  ): void {
    const per = rules.royaleShieldCell;
    // One segment per shield cell's worth (100 / 25: four).
    const n = Math.max(1, Math.round(rules.royaleMaxShield / per));
    if (n !== this.segs.length) {
      this.segBox.innerHTML = '<i><b></b></i>'.repeat(n);
      this.segs = Array.from(this.segBox.children) as HTMLElement[];
      this.shownShield = -2;
    }
    // What the supply in use will add, as a faint fill ahead of the bar.
    const k = me.useItem;
    if (shield !== this.shownShield || k !== this.state[8]) {
      const gain =
        k === Supply.cell ? rules.royaleShieldCell : k === Supply.battery ? rules.royaleBattery : 0;
      const target = Math.min(rules.royaleMaxShield, shield + gain);
      this.segs.forEach((seg, i) => {
        seg.style.setProperty('--f', String(segmentFill(shield, i, per)));
        seg.style.setProperty('--g', String(segmentFill(target, i, per)));
      });
      this.shieldValue.textContent = String(shield);
      if (this.shownShield > 0 && shield <= 0) restart(this.shieldRow, 'broke');
      else if (shield < this.shownShield && this.shownShield >= 0) restart(this.shieldRow, 'hurt');
      this.shieldRow.classList.toggle('empty', shield <= 0);
      this.shownShield = shield;
    }
    if (hp !== this.shownHp || k !== this.state[8]) {
      const gain =
        k === Supply.medkit
          ? rules.royaleMedkit
          : k === Supply.bandage
            ? Math.max(0, Math.min(rules.royaleBandageCap, hp + rules.royaleBandage) - hp)
            : 0;
      this.hpFill.style.width = `${Math.min(100, (hp / maxHp) * 100)}%`;
      this.hpGhost.style.width = `${Math.min(100, ((hp + gain) / maxHp) * 100)}%`;
      this.hpValue.textContent = String(hp);
      if (hp < this.shownHp) restart(this.hpRow, 'hurt');
      else if (hp > this.shownHp && this.shownHp >= 0) restart(this.hpRow, 'gain');
      this.hpRow.classList.toggle('low', hp <= maxHp * 0.3);
      this.shownHp = hp;
    }
    this.state[8] = k;
  }

  private group(
    el: HTMLElement,
    g: SupplyGroup,
    key: string,
    label: string,
    me: Readonly<EntityState>,
    on: boolean,
  ): void {
    const using = on && (me.useItem === g.kinds[0] || me.useItem === g.kinds[1]);
    const note =
      g.state === 'full' ? 'Full' : g.state === 'capped' ? 'Max' : g.state === 'none' ? 'None' : '';
    let items = '';
    for (let i = 0; i < 2; i++) {
      const kind = g.kinds[i] as number;
      const n = g.counts[i] as number;
      const cls = `rv-item${n > 0 ? '' : ' out'}${on && g.picks === kind ? ' next' : ''}${me.useItem === kind ? ' using' : ''}`;
      items += `<span class="${cls}" title="${SUPPLY_NAMES[kind] ?? ''}">${SUPPLY_ICONS[kind] ?? ''}<b>${n}</b></span>`;
    }
    el.className = `rv-g ${g.kinds[0] === Supply.cell ? 'blue ' : ''}${g.state}${using ? ' using' : ''}${on ? '' : ' off'}`;
    el.innerHTML = `<span class="rv-head"><kbd>${key}</kbd>${label}${note ? `<em>${note}</em>` : ''}</span><span class="rv-items">${items}</span>`;
  }
}

function restart(el: HTMLElement, cls: string): void {
  el.classList.remove('hurt', 'broke', 'gain');
  void el.offsetWidth;
  el.classList.add(cls);
}
