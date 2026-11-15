import './royaleVitals.css';
import type { RulesConfig } from '../sim/config';
import type { EntityState } from '../sim/types';
import {
  pickSupply,
  refusalOf,
  Refusal,
  Supply,
  SUPPLY_KINDS,
  SUPPLY_NAMES,
} from '../game/modes/royaleSupplies';
import { SUPPLY_ICONS } from './supplyIcons';
import { t } from '../i18n/i18n';

/** One supply slot as the HUD shows it (br-supplies: one key per supply). */
export interface SupplySlot {
  kind: number;
  count: number;
  /** ready: its key uses it now; idle: carried but it would do nothing; out: none carried. */
  state: 'ready' | 'idle' | 'out';
  /** The quick heal (or quick shield) key would use this one now. */
  quick: boolean;
}

/** The four supply slots of `e`: bandage, medkit, shield cell, battery. */
export function supplySlots(
  e: Readonly<EntityState>,
  rules: RulesConfig,
  maxHp: number,
): SupplySlot[] {
  const me = e as EntityState;
  const heal = pickSupply(me, false, rules, maxHp);
  const shield = pickSupply(me, true, rules, maxHp);
  const slots: SupplySlot[] = [];
  for (let kind = 0; kind < SUPPLY_KINDS; kind++) {
    const count = e.supplies[kind] ?? 0;
    const state = count <= 0 ? 'out' : refusalOf(me, kind, rules, maxHp) < 0 ? 'ready' : 'idle';
    slots.push({ kind, count, state, quick: kind === heal || kind === shield });
  }
  return slots;
}

/** What a supply gives, short: "+20 to 75", "+100", "+25", "+50". */
export function supplyGain(kind: number, rules: RulesConfig): string {
  if (kind === Supply.bandage)
    return t('+{a} to {b}', { a: rules.royaleBandage, b: rules.royaleBandageCap });
  if (kind === Supply.medkit) return `+${rules.royaleMedkit}`;
  return `+${kind === Supply.cell ? rules.royaleShieldCell : rules.royaleBattery}`;
}

const NONE_OF = [
  t('No bandages'),
  t('No medkits'),
  t('No shield cells'),
  t('No batteries'),
] as const;

/** Why a supply key did nothing, in words (`pair`: a quick key, for its whole pair). */
export function refusalText(
  kind: number,
  pair: boolean,
  reason: number,
  rules: RulesConfig,
): string {
  if (reason === Refusal.none)
    return pair ? (kind >= Supply.cell ? t('No shields') : t('No heals')) : (NONE_OF[kind] ?? '');
  if (reason === Refusal.hpFull) return t('Health is full');
  if (reason === Refusal.capped)
    return t('Bandages heal only up to {n}', { n: rules.royaleBandageCap });
  return t('Shield is full');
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
 * cell each over the health bar, then the four supply slots (br-supplies), each with its
 * key, count and what it gives; the quick heal and quick shield keys tag the slot they would
 * use. Hits flash the bar they hit; a broken shield cracks; a refused key shakes its slot
 * and says why. The DOM is touched only when a shown number changed.
 */
export class RoyaleVitals {
  /** Key labels: one per supply, then the quick heal and quick shield keys. */
  itemKeys: string[] = ['5', '6', '7', '8'];
  healKey = 'X';
  shieldKey = 'V';
  private readonly root: HTMLDivElement;
  private readonly shieldRow: HTMLElement;
  private readonly hpRow: HTMLElement;
  private readonly segBox: HTMLElement;
  private segs: HTMLElement[] = [];
  private readonly hpFill: HTMLElement;
  private readonly hpGhost: HTMLElement;
  private readonly shieldValue: HTMLElement;
  private readonly hpValue: HTMLElement;
  private readonly slotBox: HTMLElement;
  private readonly say: HTMLElement;
  private readonly state: number[] = new Array<number>(12).fill(NaN);
  private shownHp = -1;
  private shownShield = -1;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'royale-vitals';
    this.root.innerHTML = `
      <div class="rv-row rv-shield"><span class="rv-icon"><svg viewBox="0 0 24 24"><path d="M12 2.5 20 5.5v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10v-6z"/></svg></span><div class="rv-segs"></div><b class="rv-num">0</b></div>
      <div class="rv-row rv-hp"><span class="rv-icon"><svg viewBox="0 0 24 24"><path d="M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5z"/></svg></span><div class="rv-bar"><i class="rv-ghost"></i><i class="rv-fill"></i></div><b class="rv-num">100</b></div>
      <div class="rv-slots"></div><div class="rv-say"></div>`;
    parent.appendChild(this.root);
    const q = (c: string): HTMLElement => this.root.querySelector(c) as HTMLElement;
    this.shieldRow = q('.rv-shield');
    this.hpRow = q('.rv-hp');
    this.segBox = q('.rv-segs');
    this.hpFill = q('.rv-fill');
    this.hpGhost = q('.rv-ghost');
    this.shieldValue = q('.rv-shield .rv-num');
    this.hpValue = q('.rv-hp .rv-num');
    this.slotBox = q('.rv-slots');
    this.say = q('.rv-say');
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
    this.slots(supplySlots(me, rules, maxHp), me, on, rules);
  }

  /** A supply key did nothing: its slot (or both of its pair) shakes and a line says why. */
  refuse(kind: number, pair: boolean, reason: number, rules: RulesConfig): void {
    this.say.textContent = refusalText(kind, pair, reason, rules);
    restart(this.say, 'show');
    const first = pair ? (kind >= Supply.cell ? Supply.cell : Supply.bandage) : kind;
    const last = pair ? first + 1 : kind;
    for (let k = first; k <= last; k++) {
      const el = this.slotBox.children[k] as HTMLElement | undefined;
      if (el) restart(el, 'nope');
    }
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

  /** The four slots: key, quick-key tag, icon, count, what it gives; dim when it would not help. */
  private slots(
    slots: readonly SupplySlot[],
    me: Readonly<EntityState>,
    on: boolean,
    rules: RulesConfig,
  ): void {
    let html = '';
    for (const slot of slots) {
      const k = slot.kind;
      const blue = k >= Supply.cell;
      const quick = on && slot.quick ? (blue ? this.shieldKey : this.healKey) : '';
      const tag = quick ? `<i class="rv-quick">${quick}</i>` : '';
      const cls = `rv-slot${blue ? ' blue' : ''} ${on ? slot.state : 'off'}${me.useItem === k ? ' using' : ''}`;
      html += `<span class="${cls}" title="${SUPPLY_NAMES[k] ?? ''}"><kbd>${this.itemKeys[k] ?? ''}</kbd>${tag}${SUPPLY_ICONS[k] ?? ''}<b>${slot.count}</b><small>${supplyGain(k, rules)}</small></span>`;
    }
    this.slotBox.innerHTML = html;
  }
}

function restart(el: HTMLElement, cls: string): void {
  el.classList.remove('hurt', 'broke', 'gain', 'nope', 'show');
  void el.offsetWidth;
  el.classList.add(cls);
}
