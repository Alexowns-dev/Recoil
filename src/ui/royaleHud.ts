import { TICK_RATE } from '../sim/config';
import { freeSlot, GUN_SLOTS } from '../sim/inventory';
import type { EntityState } from '../sim/types';
import { Stage, type RoyaleMode } from '../game/modes/royale';
import { TIER_NAMES, type LootItem } from '../game/modes/royaleLoot';
import { TIER_COLORS } from '../render/royaleView';
import { GUN_NAMES } from './weaponHud';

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
  /** The key bound to "use" (shown in the prompt). */
  useKey = 'F';
  private bannerUntil = 0;
  private wasShrinking = false;
  private shown = '';
  private shownHint = '';
  private shownGuns = '';
  private toastUntil = 0;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'royale-hud';
    this.root.innerHTML = `
      <div class="royale-top"></div>
      <div class="royale-hint"></div>
      <div class="royale-guns"></div>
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
          : item.kind === 'medkit'
            ? `<b class="rg-heal">Medkit</b> +${item.amount} HP`
            : `<b class="rg-shield">Shield</b> +${item.amount}`;
    this.toast.hidden = false;
    this.toast.classList.remove('pop');
    void this.toast.offsetWidth;
    this.toast.classList.add('pop');
    this.toastUntil = now + 2500;
  }

  update(mode: RoyaleMode, me: Readonly<EntityState>, tick: number, now: number): void {
    const zone = mode.zone;
    const kills = mode.scoreOf(0)?.kills ?? 0;
    const top = `<div class="rt-cell"><b>${mode.alive}</b><small>Alive</small></div><div class="rt-cell"><b>${kills}</b><small>Kills</small></div><div class="rt-cell rt-zone${zone.shrinking ? ' closing' : ''}"><b>${zone.ticksToNext < 0 ? '–' : clock(zone.ticksToNext)}</b><small>${zone.shrinking ? 'Zone closing' : zone.ticksToNext < 0 ? 'Final' : 'Zone shrinks in'}</small></div>`;
    if (top !== this.shown) {
      this.shown = top;
      this.top.innerHTML = top;
    }
    const stage = mode.stage[0] ?? Stage.ground;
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
    // The three slots (keys 1-3) and the knife (4): gun, tier, rounds loaded / in reserve.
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
    guns += `<span class="rg-shield-bar" style="--fill:${Math.round(me.shield)}%"><i>${Math.round(me.shield)}</i>Shield</span>`;
    if (guns !== this.shownGuns) {
      this.shownGuns = guns;
      this.guns.innerHTML = guns;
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
