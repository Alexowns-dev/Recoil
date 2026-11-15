import { t } from '../i18n/i18n';
/** Display names by `WeaponId`. */
export const GUN_NAMES = ['Pistol', 'Sniper', 'SMG', 'Knife'] as const;

/**
 * Weapon HUD (M16): slots 1-3, name, rounds and a reload bar at the bottom right; four
 * spread ticks around the crosshair that open with the spread; the sniper scope overlay.
 * The DOM changes only when a shown value changes.
 */
export class WeaponHud {
  private readonly panel: HTMLDivElement;
  private readonly slots: HTMLElement[];
  private readonly nameEl: HTMLElement;
  private readonly ammoEl: HTMLElement;
  private readonly magEl: HTMLElement;
  private readonly reloadEl: HTMLElement;
  private readonly reloadFill: HTMLElement;
  private readonly spreadEl: HTMLDivElement;
  private readonly scopeEl: HTMLDivElement;
  private shownWeapon = -1;
  private shownAmmo = '';
  private shownReload = -1;
  private shownGap = -1;
  private shownSpread = true;
  private shownScope = false;
  private shownLock = '-';

  constructor(parent: HTMLElement) {
    this.scopeEl = document.createElement('div');
    this.scopeEl.className = 'scope';
    this.scopeEl.innerHTML = '<div class="scope-lens"></div>';
    this.spreadEl = document.createElement('div');
    this.spreadEl.className = 'spread';
    this.spreadEl.innerHTML =
      '<i class="t"></i><i class="r"></i><i class="b"></i><i class="l"></i>';
    this.panel = document.createElement('div');
    this.panel.className = 'hud-weapon';
    this.panel.innerHTML = `
      <div class="hud-slots">${GUN_NAMES.map((_, i) => `<span>${i + 1}</span>`).join('')}</div>
      <div class="hud-gun-name"></div>
      <div class="hud-ammo"><b></b><span></span></div>
      <div class="hud-reload" hidden><div class="hud-reload-fill"></div></div>`;
    // The scope goes under every other HUD element.
    parent.prepend(this.scopeEl);
    parent.append(this.spreadEl, this.panel);
    this.slots = [...this.panel.querySelectorAll<HTMLElement>('.hud-slots span')];
    this.nameEl = this.panel.querySelector('.hud-gun-name') as HTMLElement;
    this.ammoEl = this.panel.querySelector('.hud-ammo b') as HTMLElement;
    this.magEl = this.panel.querySelector('.hud-ammo span') as HTMLElement;
    this.reloadEl = this.panel.querySelector('.hud-reload') as HTMLElement;
    this.reloadFill = this.panel.querySelector('.hud-reload-fill') as HTMLElement;
  }

  /**
   * `reload`: 0..1 progress of a running reload, or -1. `ammo` -1 = infinite, -2 = no
   * rounds at all (the knife). `allowed`: the slots of a one-gun round (gun and knife).
   */
  update(
    weapon: number,
    ammo: number,
    magazine: number,
    reload: number,
    allowed: readonly number[] | null = null,
    /** A full magazine, when the number after the slash is something else (the reserve). */
    full = magazine,
  ): void {
    const lockKey = allowed ? allowed.join(',') : '';
    if (lockKey !== this.shownLock) {
      this.shownLock = lockKey;
      this.panel.classList.toggle('locked', allowed !== null);
      this.slots.forEach((s, i) => s.classList.toggle('allowed', allowed?.includes(i) ?? true));
    }
    if (weapon !== this.shownWeapon) {
      this.shownWeapon = weapon;
      this.slots.forEach((s, i) => s.classList.toggle('on', i === weapon));
      this.nameEl.textContent = t(GUN_NAMES[weapon] ?? '');
    }
    const text = ammo === -2 ? '—' : ammo < 0 ? '∞' : String(ammo);
    const key = `${text}/${magazine}`;
    if (key !== this.shownAmmo) {
      this.shownAmmo = key;
      this.ammoEl.textContent = text;
      this.magEl.textContent = ammo < 0 ? '' : `/ ${magazine}`;
      this.panel.classList.toggle('low', ammo >= 0 && ammo <= Math.ceil(full / 4));
    }
    const r = reload < 0 ? -1 : Math.round(reload * 50);
    if (r !== this.shownReload) {
      this.shownReload = r;
      this.reloadEl.hidden = r < 0;
      if (r >= 0) this.reloadFill.style.transform = `scaleX(${r / 50})`;
    }
  }

  /** Gap of the spread ticks in px (0 = closed); hidden while scoped. */
  setSpread(gapPx: number, visible: boolean): void {
    const gap = Math.round(gapPx);
    if (gap !== this.shownGap) {
      this.shownGap = gap;
      this.spreadEl.style.setProperty('--gap', `${gap}px`);
    }
    if (visible !== this.shownSpread) {
      this.shownSpread = visible;
      this.spreadEl.hidden = !visible;
    }
  }

  setScope(on: boolean): void {
    if (on === this.shownScope) return;
    this.shownScope = on;
    this.scopeEl.classList.toggle('on', on);
    this.scopeEl.parentElement?.classList.toggle('scoped', on);
  }
}
