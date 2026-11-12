import { TICK_RATE, WeaponId } from '../sim/config';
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
      <div class="royale-toast" hidden></div>`;
    parent.appendChild(this.root);
    const q = (c: string): HTMLDivElement => this.root.querySelector(c) as HTMLDivElement;
    this.top = q('.royale-top');
    this.hint = q('.royale-hint');
    this.guns = q('.royale-guns');
    this.toast = q('.royale-toast');
  }

  /** A gun was picked up by the player. */
  picked(item: LootItem, now: number): void {
    this.toast.innerHTML = `<b style="color:${TIER_COLORS[item.tier]}">${TIER_NAMES[item.tier]} ${GUN_NAMES[item.weapon] ?? ''}</b> picked up`;
    this.toast.hidden = false;
    this.toast.classList.remove('pop');
    void this.toast.offsetWidth;
    this.toast.classList.add('pop');
    this.toastUntil = now + 2500;
  }

  update(mode: RoyaleMode, me: Readonly<EntityState>, tick: number, now: number): void {
    const zone = mode.zone;
    const kills = mode.scoreOf(0)?.kills ?? 0;
    const zoneText =
      zone.ticksToNext < 0
        ? 'Zone closed'
        : zone.shrinking
          ? `Zone closing ${clock(zone.ticksToNext)}`
          : `Zone ${clock(zone.ticksToNext)}`;
    const top = `<div class="rt-cell"><b>${mode.alive}</b><small>Alive</small></div><div class="rt-cell"><b>${kills}</b><small>Kills</small></div><div class="rt-cell rt-zone${zone.shrinking ? ' closing' : ''}"><b>${zoneText.replace('Zone ', '')}</b><small>${zone.shrinking ? 'Zone closing' : zone.ticksToNext < 0 ? 'Final' : 'Zone shrinks in'}</small></div>`;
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
          ? 'Gliding · steer with the keys · crouch to dive'
          : outside
            ? `Outside the zone · ${toZone} m back · −${zone.damage()} HP/s`
            : '';
    if (hint !== this.shownHint) {
      this.shownHint = hint;
      this.hint.textContent = hint;
      this.hint.classList.toggle('danger', outside);
      this.hint.hidden = hint === '';
    }
    let guns = '';
    for (const w of [WeaponId.pistol, WeaponId.smg, WeaponId.sniper]) {
      if (((me.owned >> w) & 1) === 0) continue;
      const tier = me.tiers[w] ?? 0;
      guns += `<span class="rg-gun${me.weapon === w ? ' held' : ''}" style="--tier:${TIER_COLORS[tier]}">${GUN_NAMES[w] ?? ''}</span>`;
    }
    if (guns !== this.shownGuns) {
      this.shownGuns = guns;
      this.guns.innerHTML = guns;
    }
    if (!this.toast.hidden && now > this.toastUntil) this.toast.hidden = true;
  }
}
