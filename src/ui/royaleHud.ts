import { TICK_RATE, type RulesConfig } from '../sim/config';
import { freeSlot, GUN_SLOTS } from '../sim/inventory';
import type { EntityState } from '../sim/types';
import { Stage, type RoyaleMode } from '../game/modes/royale';
import { TIER_NAMES, type LootItem } from '../game/modes/royaleLoot';
import { TIER_COLORS } from '../render/royaleView';
import { GUN_NAMES } from './weaponHud';
import {
  Supply,
  SUPPLY_KINDS,
  SUPPLY_NAMES,
  supplyOf,
  useTicksOf,
} from '../game/modes/royaleSupplies';

/** Small pictures of the supplies (inline SVG, 24 x 24). */
const SUPPLY_ICONS = [
  // Bandage: a rolled strip with a red stripe.
  '<svg viewBox="0 0 24 24"><rect x="4" y="7" width="13" height="10" rx="2" fill="#efe4cc"/><rect x="15" y="9" width="6" height="6" rx="1" fill="#d9ccb0"/><rect x="9" y="7" width="2.4" height="10" fill="#d8524a"/></svg>',
  // Medkit: a white case with a red cross.
  '<svg viewBox="0 0 24 24"><rect x="9" y="3.5" width="6" height="3" rx="1" fill="none" stroke="#e8e2d4" stroke-width="1.6"/><rect x="3" y="6" width="18" height="14" rx="2.5" fill="#f2efe8"/><path d="M10.4 9h3.2v3.4H17v3.2h-3.4V19h-3.2v-3.4H7v-3.2h3.4z" fill="#d8423f"/></svg>',
  // Shield cell: a small canister with a blue core.
  '<svg viewBox="0 0 24 24"><rect x="8" y="3" width="8" height="3" rx="1" fill="#9aa4ad"/><rect x="7" y="6" width="10" height="14" rx="2.5" fill="#2c3540"/><rect x="9.2" y="8" width="5.6" height="10" rx="1.5" fill="#55b4ff"/></svg>',
  // Shield battery: a bigger pack with a bolt.
  '<svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="2.5" rx="1" fill="#9aa4ad"/><rect x="4" y="4.5" width="16" height="17" rx="3" fill="#24303c"/><rect x="6" y="6.5" width="12" height="13" rx="2" fill="#3f8fe0"/><path d="M13 7.5 8.6 14h3l-1 5 4.8-6.8h-3.1z" fill="#e8f6ff"/></svg>',
] as const;
/** Stores `v` at `i`; true when it was there already. */
function same0(state: number[], i: number, v: number): boolean {
  if (state[i] === v) return true;
  state[i] = v;
  return false;
}

/** Ring of the use progress: its circumference (r = 26). */
const RING = 2 * Math.PI * 26;

function clock(ticks: number): string {
  const s = Math.max(0, Math.ceil(ticks / TICK_RATE));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * The Battle Royale HUD (v4 M34): fighters left, own kills and the zone's clock at the
 * top; a line for what to do now (jump, glide, the zone); the guns carried with their tier
 * colors; a short note for each gun picked up. Text changes only when something changed.
 */
export class RoyaleHud {
  private readonly root: HTMLDivElement;
  private readonly top: HTMLDivElement;
  private readonly hint: HTMLDivElement;
  private readonly guns: HTMLDivElement;
  private readonly toast: HTMLDivElement;
  private readonly banner: HTMLDivElement;
  private readonly prompt: HTMLDivElement;
  private shownPrompt = '';
  /** The key bound to "use" (shown in the prompt), and to the heal and shield keys. */
  useKey = 'F';
  healKey = '5';
  shieldKey = '6';
  private readonly supplies: HTMLDivElement;
  private readonly use: HTMLDivElement;
  private readonly useArc: SVGCircleElement;
  private readonly useText: HTMLElement;
  private readonly useLeft: HTMLElement;
  private readonly shield: HTMLDivElement;
  private shownShield = -1;
  private shownUse = -1;
  private bannerUntil = 0;
  private wasShrinking = false;
  private topKey = NaN;
  private readonly gunState: number[] = new Array<number>(1 + GUN_SLOTS * 4).fill(NaN);
  private readonly supplyState: number[] = new Array<number>(2 + SUPPLY_KINDS).fill(NaN);
  private shownHint = '';

  private toastUntil = 0;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'royale-hud';
    this.root.innerHTML = `
      <div class="royale-top"></div>
      <div class="royale-hint"></div>
      <div class="royale-guns"></div>
      <div class="royale-supplies"></div>
      <div class="royale-shield"><div class="rsh-bar"><i></i></div><b>0</b></div>
      <div class="royale-use" hidden>
        <svg viewBox="0 0 64 64"><circle class="ru-track" cx="32" cy="32" r="26"/><circle class="ru-arc" cx="32" cy="32" r="26" stroke-dasharray="163.36" stroke-dashoffset="163.36"/></svg>
        <div class="ru-icon"></div>
        <b class="ru-text"></b><small class="ru-left"></small>
      </div>
      <div class="royale-toast" hidden></div>
      <div class="royale-banner" hidden></div>
      <div class="royale-prompt" hidden></div>`;
    parent.appendChild(this.root);
    const q = (c: string): HTMLDivElement => this.root.querySelector(c) as HTMLDivElement;
    this.top = q('.royale-top');
    this.hint = q('.royale-hint');
    this.guns = q('.royale-guns');
    this.toast = q('.royale-toast');
    this.banner = q('.royale-banner');
    this.prompt = q('.royale-prompt');
    this.supplies = q('.royale-supplies');
    this.shield = q('.royale-shield');
    this.use = q('.royale-use');
    this.useArc = this.use.querySelector('.ru-arc') as SVGCircleElement;
    this.useText = this.use.querySelector('.ru-text') as HTMLElement;
    this.useLeft = this.use.querySelector('.ru-left') as HTMLElement;
  }

  /** A big line across the top for a moment (fighters left, the zone, a supply drop). */
  announce(text: string, kind: 'gold' | 'zone' | 'plain', now: number): void {
    this.banner.textContent = text;
    this.banner.className = `royale-banner ${kind}`;
    this.banner.hidden = false;
    void this.banner.offsetWidth;
    this.banner.classList.add('pop');
    this.bannerUntil = now + 3200;
  }

  /** The player picked something up. */
  picked(item: LootItem, now: number): void {
    this.toast.innerHTML =
      item.kind === 'gun'
        ? `<b style="color:${TIER_COLORS[item.tier]}">${TIER_NAMES[item.tier]} ${GUN_NAMES[item.weapon] ?? ''}</b> picked up`
        : item.kind === 'ammo'
          ? `<b class="rg-ammo">+${item.amount}</b> ${GUN_NAMES[item.weapon] ?? ''} rounds`
          : `<b class="${item.kind === 'medkit' ? 'rg-heal' : 'rg-shield'}">${item.amount > 1 ? `${item.amount} × ` : ''}${SUPPLY_NAMES[supplyOf(item.kind, item.tier)] ?? ''}</b> picked up`;
    this.toast.hidden = false;
    this.toast.classList.remove('pop');
    void this.toast.offsetWidth;
    this.toast.classList.add('pop');
    this.toastUntil = now + 2500;
  }

  /** The pack (bandages, medkits, cells, batteries with the keys) and the use in progress. */
  private updateSupplies(me: Readonly<EntityState>, on: boolean, rules: RulesConfig): void {
    // Built only when a number in it changed (no strings per frame for the garbage collector).
    const st = this.supplyState;
    let same = same0(st, 0, on ? 1 : 0) && same0(st, 1, me.useItem);
    for (let k = 0; k < SUPPLY_KINDS; k++) same = same0(st, 2 + k, me.supplies[k] ?? 0) && same;
    if (same) {
      this.updateUse(me, on, rules);
      return;
    }
    let html = '';
    if (on) {
      for (let k = 0; k < SUPPLY_KINDS; k++) {
        const n = me.supplies[k] ?? 0;
        const key = k === Supply.bandage ? this.healKey : k === Supply.cell ? this.shieldKey : '';
        html += `<span class="rs-item${n > 0 ? '' : ' none'}${k >= Supply.cell ? ' blue' : ''}${me.useItem === k ? ' using' : ''}" title="${SUPPLY_NAMES[k]}">${SUPPLY_ICONS[k]}<b>${n}</b>${key ? `<kbd>${key}</kbd>` : ''}</span>`;
      }
    }
    this.supplies.innerHTML = html;
    this.supplies.hidden = html === '';
    this.updateUse(me, on, rules);
  }

  private updateUse(me: Readonly<EntityState>, on: boolean, rules: RulesConfig): void {
    const k = on ? me.useItem : -1;
    if (k !== this.shownUse) {
      this.shownUse = k;
      this.use.hidden = k < 0;
      if (k >= 0) {
        this.useText.textContent =
          k === Supply.bandage
            ? 'Applying bandage'
            : k === Supply.medkit
              ? 'Using medkit'
              : k === Supply.cell
                ? 'Charging shield'
                : 'Charging battery';
        this.use.classList.toggle('blue', k >= Supply.cell);
        (this.use.querySelector('.ru-icon') as HTMLElement).innerHTML = SUPPLY_ICONS[k] ?? '';
      }
    }
    if (k >= 0) {
      const total = useTicksOf(k, rules);
      const done = Math.min(1, me.useTicks / total);
      this.useArc.style.strokeDashoffset = String(RING * (1 - done));
      this.useLeft.textContent = `${((total - me.useTicks) / TICK_RATE).toFixed(1)} s · fire cancels`;
    }
  }

  update(mode: RoyaleMode, me: Readonly<EntityState>, tick: number, now: number): void {
    const zone = mode.zone;
    const kills = mode.scoreOf(0)?.kills ?? 0;
    const secs = zone.ticksToNext < 0 ? -1 : Math.ceil(zone.ticksToNext / TICK_RATE);
    const topKey = ((mode.alive * 1000 + kills) * 100000 + secs + 1) * 2 + (zone.shrinking ? 1 : 0);
    if (topKey !== this.topKey) {
      this.topKey = topKey;
      this.updateTop(mode, kills);
    }
    const stage = mode.stage[0] ?? Stage.ground;
    this.updateHint(mode, me, tick, stage);
    this.updateGuns(me);
    this.updateRest(mode, me, tick, now, stage);
  }

  /** Fighters left, own kills and the zone's clock (built when one of them changed). */
  private updateTop(mode: RoyaleMode, kills: number): void {
    const zone = mode.zone;
    this.top.innerHTML = `<div class="rt-cell"><b>${mode.alive}</b><small>Alive</small></div><div class="rt-cell"><b>${kills}</b><small>Kills</small></div><div class="rt-cell rt-zone${zone.shrinking ? ' closing' : ''}"><b>${zone.ticksToNext < 0 ? '–' : clock(zone.ticksToNext)}</b><small>${zone.shrinking ? 'Zone closing' : zone.ticksToNext < 0 ? 'Final' : 'Zone shrinks in'}</small></div>`;
  }

  private updateHint(
    mode: RoyaleMode,
    me: Readonly<EntityState>,
    tick: number,
    stage: number,
  ): void {
    const zone = mode.zone;
    const outside = me.alive && stage === Stage.ground && zone.outside(me.pos.x, me.pos.z);
    const toZone = Math.max(
      0,
      Math.round(Math.hypot(me.pos.x - zone.now.x, me.pos.z - zone.now.z) - zone.now.r),
    );
    const hint = !me.alive
      ? ''
      : stage === Stage.sky
        ? `Walk off the edge to jump · thrown off in ${clock(mode.dropTicksLeft(tick))}`
        : stage === Stage.drop
          ? `Gliding · ${Math.max(0, Math.round(me.pos.y))} m · steer with the keys · crouch to dive`
          : outside
            ? `Outside the zone · ${toZone} m back · −${zone.damage()} HP/s`
            : '';
    if (hint !== this.shownHint) {
      this.shownHint = hint;
      this.hint.textContent = hint;
      this.hint.classList.toggle('danger', outside);
      this.hint.hidden = hint === '';
    }
  }

  /** The three slots (keys 1-3): gun, tier, rounds loaded / in reserve; built on a change. */
  private updateGuns(me: Readonly<EntityState>): void {
    const st = this.gunState;
    let same = same0(st, 0, me.slot);
    for (let s = 0; s < GUN_SLOTS; s++) {
      const w = me.slotWeapons[s] ?? -1;
      const loaded = s === me.slot ? (me.ammo[w] ?? 0) : (me.slotAmmo[s] ?? 0);
      same = same0(st, 1 + s * 4, w) && same;
      same = same0(st, 2 + s * 4, me.slotTiers[s] ?? 0) && same;
      same = same0(st, 3 + s * 4, loaded) && same;
      same = same0(st, 4 + s * 4, w >= 0 ? (me.reserve[w] ?? 0) : 0) && same;
    }
    if (same) return;
    let guns = '';
    for (let s = 0; s < GUN_SLOTS; s++) {
      const w = me.slotWeapons[s] ?? -1;
      if (w < 0) {
        guns += `<span class="rg-gun empty"><i>${s + 1}</i>empty</span>`;
        continue;
      }
      const tier = me.slotTiers[s] ?? 0;
      const loaded = s === me.slot ? (me.ammo[w] ?? 0) : (me.slotAmmo[s] ?? 0);
      guns += `<span class="rg-gun${me.slot === s ? ' held' : ''}" style="--tier:${TIER_COLORS[tier]}"><i>${s + 1}</i>${GUN_NAMES[w] ?? ''}<small>${loaded} / ${me.reserve[w] ?? 0}</small></span>`;
    }
    this.guns.innerHTML = guns;
  }

  private updateRest(
    mode: RoyaleMode,
    me: Readonly<EntityState>,
    tick: number,
    now: number,
    stage: number,
  ): void {
    const zone = mode.zone;
    this.updateSupplies(me, stage === Stage.ground && me.alive, mode.zone.rules);
    // The shield: a blue bar under the health bar (v4 M37 playtest: one clean panel per side).
    const shield = me.alive ? Math.round(me.shield) : 0;
    if (shield !== this.shownShield) {
      this.shownShield = shield;
      this.shield.style.setProperty(
        '--fill',
        `${Math.min(100, (shield / mode.zone.rules.royaleMaxShield) * 100)}%`,
      );
      (this.shield.querySelector('b') as HTMLElement).textContent = String(shield);
      this.shield.classList.toggle('empty', shield <= 0);
    }
    // Near a gun on the floor: what F does.
    const gun = me.alive && stage === Stage.ground ? mode.loot.nearestUse(me, tick) : null;
    let prompt = '';
    if (gun?.kind === 'chest') {
      prompt = `<kbd>${this.useKey}</kbd> Open ${TIER_NAMES[gun.tier]} chest`;
    } else if (gun) {
      const name = `<b style="color:${TIER_COLORS[gun.tier]}">${TIER_NAMES[gun.tier]} ${GUN_NAMES[gun.weapon] ?? ''}</b>`;
      const full = freeSlot(me) < 0;
      const held = me.slot < GUN_SLOTS ? (me.slotWeapons[me.slot] ?? -1) : -1;
      prompt =
        full && held >= 0
          ? `<kbd>${this.useKey}</kbd> Swap ${GUN_NAMES[held] ?? ''} for ${name}`
          : `<kbd>${this.useKey}</kbd> Pick up ${name}`;
    }
    if (prompt !== this.shownPrompt) {
      this.shownPrompt = prompt;
      this.prompt.innerHTML = prompt;
      this.prompt.hidden = prompt === '';
    }
    if (!this.toast.hidden && now > this.toastUntil) this.toast.hidden = true;
    if (!this.banner.hidden && now > this.bannerUntil) this.banner.hidden = true;
    if (zone.shrinking && !this.wasShrinking) {
      const drop = mode.loot.items.some((i) => i.drop && (i.landTick ?? 0) > tick);
      this.announce(
        drop ? 'Zone closing · supply drop' : 'The zone is closing',
        drop ? 'gold' : 'zone',
        now,
      );
    }
    this.wasShrinking = zone.shrinking;
  }
}
