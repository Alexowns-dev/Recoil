import { t } from '../i18n/i18n';
import { TICK_RATE, type RulesConfig } from '../sim/config';
import { freeSlot, GUN_SLOTS } from '../sim/inventory';
import type { EntityState } from '../sim/types';
import { Stage, type RoyaleMode } from '../game/modes/royale';
import { TIER_NAMES, type LootItem } from '../game/modes/royaleLoot';
import { TIER_COLORS } from '../render/royaleView';
import { GUN_NAMES } from './weaponHud';
import { RoyaleVitals } from './royaleVitals';
import { SUPPLY_ICONS } from './supplyIcons';
import { Supply, SUPPLY_NAMES, supplyOf, useTicksOf } from '../game/modes/royaleSupplies';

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
  /** Health, shield and the supply keys (bottom left). */
  readonly vitals: RoyaleVitals;
  /** Full health (the config's), for the health bar. */
  maxHp = 100;
  private readonly use: HTMLDivElement;
  private readonly useArc: SVGCircleElement;
  private readonly useText: HTMLElement;
  private readonly useLeft: HTMLElement;
  private shownUse = -1;
  private bannerUntil = 0;
  private wasShrinking = false;
  private topKey = NaN;
  private readonly gunState: number[] = new Array<number>(1 + GUN_SLOTS * 4).fill(NaN);
  /** Not a real hint, so the first update always sets (or hides) the line. */
  private shownHint = '-';

  private toastUntil = 0;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'royale-hud';
    this.root.innerHTML = `
      <div class="royale-top"></div>
      <div class="royale-hint"></div>
      <div class="royale-guns"></div>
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
    this.use = q('.royale-use');
    this.useArc = this.use.querySelector('.ru-arc') as SVGCircleElement;
    this.useText = this.use.querySelector('.ru-text') as HTMLElement;
    this.useLeft = this.use.querySelector('.ru-left') as HTMLElement;
    this.vitals = new RoyaleVitals(this.root);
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
        ? t('{item} picked up', {
            item: `<b style="color:${TIER_COLORS[item.tier]}">${t(TIER_NAMES[item.tier] ?? '')} ${t(GUN_NAMES[item.weapon] ?? '')}</b>`,
          })
        : item.kind === 'ammo'
          ? t('{n} {gun} rounds', {
              n: `<b class="rg-ammo">+${item.amount}</b>`,
              gun: t(GUN_NAMES[item.weapon] ?? ''),
            })
          : t('{item} picked up', {
              item: `<b class="${item.kind === 'medkit' ? 'rg-heal' : 'rg-shield'}">${item.amount > 1 ? `${item.amount} × ` : ''}${t(SUPPLY_NAMES[supplyOf(item.kind, item.tier)] ?? '')}</b>`,
            });
    this.toast.hidden = false;
    this.toast.classList.remove('pop');
    void this.toast.offsetWidth;
    this.toast.classList.add('pop');
    this.toastUntil = now + 2500;
  }

  private updateUse(me: Readonly<EntityState>, on: boolean, rules: RulesConfig): void {
    const k = on ? me.useItem : -1;
    if (k !== this.shownUse) {
      this.shownUse = k;
      this.use.hidden = k < 0;
      if (k >= 0) {
        this.useText.textContent =
          k === Supply.bandage
            ? t('Applying bandage')
            : k === Supply.medkit
              ? t('Using medkit')
              : k === Supply.cell
                ? t('Charging shield')
                : t('Charging battery');
        this.use.classList.toggle('blue', k >= Supply.cell);
        (this.use.querySelector('.ru-icon') as HTMLElement).innerHTML = SUPPLY_ICONS[k] ?? '';
      }
    }
    if (k >= 0) {
      const total = useTicksOf(k, rules);
      const done = Math.min(1, me.useTicks / total);
      this.useArc.style.strokeDashoffset = String(RING * (1 - done));
      this.useLeft.textContent = `${((total - me.useTicks) / TICK_RATE).toFixed(1)} s · ${t('fire cancels')}`;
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
    this.top.innerHTML = `<div class="rt-cell"><b>${mode.alive}</b><small>${t('Alive')}</small></div><div class="rt-cell"><b>${kills}</b><small>${t('Kills')}</small></div><div class="rt-cell rt-zone${zone.shrinking ? ' closing' : ''}"><b>${zone.ticksToNext < 0 ? '–' : clock(zone.ticksToNext)}</b><small>${zone.shrinking ? 'Zone closing' : zone.ticksToNext < 0 ? 'Final' : 'Zone shrinks in'}</small></div>`;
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
        ? t('Walk off the edge to jump · thrown off in {time}', {
            time: clock(mode.dropTicksLeft(tick)),
          })
        : stage === Stage.drop
          ? t('Gliding · {m} m · steer with the keys · crouch to dive', {
              m: Math.max(0, Math.round(me.pos.y)),
            })
          : outside
            ? t('Outside the zone · {m} m back · −{hp} HP/s', { m: toZone, hp: zone.damage() })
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
        guns += `<span class="rg-gun empty"><i>${s + 1}</i>${t('empty')}</span>`;
        continue;
      }
      const tier = me.slotTiers[s] ?? 0;
      const loaded = s === me.slot ? (me.ammo[w] ?? 0) : (me.slotAmmo[s] ?? 0);
      guns += `<span class="rg-gun${me.slot === s ? ' held' : ''}" style="--tier:${TIER_COLORS[tier]}"><i>${s + 1}</i>${t(GUN_NAMES[w] ?? '')}<small>${loaded} / ${me.reserve[w] ?? 0}</small></span>`;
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
    const on = stage === Stage.ground && me.alive;
    this.vitals.update(me, on, mode.zone.rules, this.maxHp);
    this.updateUse(me, on, mode.zone.rules);
    // Near a gun on the floor: what F does.
    const gun = me.alive && stage === Stage.ground ? mode.loot.nearestUse(me, tick) : null;
    let prompt = '';
    if (gun?.kind === 'chest') {
      prompt =
        gun.look === 'egg'
          ? `<kbd>${this.useKey}</kbd> ${t('Crack the golden egg')}`
          : `<kbd>${this.useKey}</kbd> ${t('Open {tier} chest', { tier: t(TIER_NAMES[gun.tier] ?? '') })}`;
    } else if (gun) {
      const name = `<b style="color:${TIER_COLORS[gun.tier]}">${t(TIER_NAMES[gun.tier] ?? '')} ${t(GUN_NAMES[gun.weapon] ?? '')}</b>`;
      const full = freeSlot(me) < 0;
      const held = me.slot < GUN_SLOTS ? (me.slotWeapons[me.slot] ?? -1) : -1;
      prompt =
        full && held >= 0
          ? `<kbd>${this.useKey}</kbd> ${t('Swap {a} for {b}', { a: t(GUN_NAMES[held] ?? ''), b: name })}`
          : `<kbd>${this.useKey}</kbd> ${t('Pick up {name}', { name })}`;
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
        drop ? t('Zone closing · supply drop') : t('The zone is closing'),
        drop ? 'gold' : 'zone',
        now,
      );
    }
    this.wasShrinking = zone.shrinking;
  }
}
