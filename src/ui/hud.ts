import { t } from '../i18n/i18n';
import './shieldHits.css';

/** HUD: crosshair, hit marker, kick charges and horizontal speed. */
/** What the next kill would make, by the kills so far. */
const STREAK_NEXT = ['', t('Double'), t('Triple'), t('Quad'), t('Rampage'), t('Rampage')];

export class Hud {
  private readonly speedEl: HTMLDivElement;
  private readonly chargesEl: HTMLDivElement;
  private readonly slidesEl: HTMLDivElement;
  private shownSlides = -1;
  private shownSlideFill = -1;
  private readonly hitEl: HTMLDivElement;
  private readonly headBurstEl: HTMLDivElement;
  private readonly shieldBreakEl: HTMLDivElement;
  private readonly ringOutEl: HTMLDivElement;
  private readonly hpEl: HTMLDivElement;
  private readonly damageEl: HTMLDivElement;
  private readonly streakEl: HTMLDivElement;
  private readonly streakNext: HTMLElement;
  private readonly streakFill: HTMLElement;
  private streakOn = false;
  private streakShown = 0;
  private shownHp = -1;
  private shownRingOuts = -1;
  private shownSpeedTenths = -1;
  private shownCharges = -1;
  private shownMaxCharges = -1;

  constructor(parent: HTMLElement) {
    const hud = document.createElement('div');
    hud.className = 'hud';
    hud.innerHTML = `
      <div class="crosshair"></div>
      <div class="hit-marker"><i></i><i></i><i></i><i></i></div>
      <div class="hud-head-burst"></div>
      <div class="hud-shield-break"><i></i><i></i><i></i><i></i><i></i><i></i></div>
      <div class="hud-charges"></div>
      <div class="hud-slides"></div>
      <div class="hud-damage"></div>
      <div class="streak-bar"><b></b><i><i></i></i></div>
      <div class="hud-hp" hidden><span class="hud-hp-label">${t('HP')}</span><span class="hud-hp-value">100</span><div class="hud-hp-bar"><div class="hud-hp-fill"></div></div></div>
      <div class="hud-ringouts" hidden>${t('Ring-outs')} <span class="hud-ringouts-value">0</span></div>
      <div class="hud-speed"><span class="hud-speed-value">0.0</span><span class="hud-unit">m/s</span></div>`;
    parent.appendChild(hud);
    this.speedEl = hud.querySelector('.hud-speed-value') as HTMLDivElement;
    this.chargesEl = hud.querySelector('.hud-charges') as HTMLDivElement;
    this.slidesEl = hud.querySelector('.hud-slides') as HTMLDivElement;
    this.hitEl = hud.querySelector('.hit-marker') as HTMLDivElement;
    this.headBurstEl = hud.querySelector('.hud-head-burst') as HTMLDivElement;
    this.shieldBreakEl = hud.querySelector('.hud-shield-break') as HTMLDivElement;
    this.ringOutEl = hud.querySelector('.hud-ringouts') as HTMLDivElement;
    this.hpEl = hud.querySelector('.hud-hp') as HTMLDivElement;
    this.damageEl = hud.querySelector('.hud-damage') as HTMLDivElement;
    this.streakEl = hud.querySelector('.streak-bar') as HTMLDivElement;
    this.streakNext = this.streakEl.querySelector('b') as HTMLElement;
    this.streakFill = this.streakEl.querySelector('i i') as HTMLElement;
  }

  /** Health came back: a soft green pulse on the bar. */
  flashHeal(): void {
    restartAnimation(this.hpEl, 'heal');
  }

  showHp(on: boolean): void {
    this.hpEl.hidden = !on;
  }

  /** Spawn protection (M22): the HP bar glows and reads "Protected". */
  setShield(on: boolean): void {
    if (this.hpEl.classList.contains('shield') === on) return;
    this.hpEl.classList.toggle('shield', on);
    (this.hpEl.querySelector('.hud-hp-label') as HTMLElement).textContent = on ? 'Protected' : 'HP';
  }

  setHp(hp: number, maxHp: number): void {
    if (hp === this.shownHp) return;
    this.shownHp = hp;
    (this.hpEl.querySelector('.hud-hp-value') as HTMLElement).textContent = String(hp);
    const fill = this.hpEl.querySelector('.hud-hp-fill') as HTMLElement;
    fill.style.width = `${Math.max(0, Math.min(100, (hp / maxHp) * 100))}%`;
    this.hpEl.classList.toggle('low', hp <= maxHp * 0.34);
  }

  /** Red arc around the crosshair pointing to where a hit came from (radians, 0 = ahead). */
  damageFrom(angle: number): void {
    this.damageEl.style.setProperty('--angle', `${angle}rad`);
    restartAnimation(this.damageEl, 'flash');
  }

  /** Kill confirmation at the crosshair (red ticks; gold after a head hit). */
  flashKill(head: boolean): void {
    this.hitEl.classList.remove('shield');
    this.hitEl.classList.toggle('head', head);
    this.hitEl.classList.add('kill');
    restartAnimation(this.hitEl, 'flash');
  }

  /**
   * The multi-kill bar (v3 M31 playtest), slim under the score like CoD's: after a kill it
   * runs down the time left for the next one, showing what that would be. `left`: share
   * of the window (0: hidden), `multi`: kills so far. Per frame, only while it shows.
   */
  setStreak(left: number, multi: number): void {
    const on = left > 0 && multi > 0;
    if (on !== this.streakOn) {
      this.streakOn = on;
      this.streakEl.classList.toggle('on', on);
    }
    if (!on) {
      this.streakShown = 0;
      return;
    }
    if (multi !== this.streakShown) {
      if (multi > this.streakShown && this.streakShown > 0) {
        restartAnimation(this.streakEl, 'flare');
      }
      this.streakShown = multi;
      this.streakNext.textContent = STREAK_NEXT[Math.min(multi, STREAK_NEXT.length - 1)] as string;
      this.streakEl.dataset.tier = String(Math.min(multi, 6));
    }
    this.streakFill.style.transform = `scaleX(${left.toFixed(3)})`;
  }

  showRingOuts(on: boolean): void {
    this.ringOutEl.hidden = !on;
  }

  /** Updates the counter on change; `flash` highlights a fresh ring-out. */
  setRingOuts(count: number, flash: boolean): void {
    if (count !== this.shownRingOuts) {
      this.shownRingOuts = count;
      (this.ringOutEl.firstElementChild as HTMLElement).textContent = String(count);
    }
    if (flash) restartAnimation(this.ringOutEl, 'flash');
  }

  /** Updates the DOM only when the shown value changes (no string per frame). */
  setSpeed(metersPerSecond: number): void {
    const tenths = Math.round(metersPerSecond * 10);
    if (tenths === this.shownSpeedTenths) return;
    this.shownSpeedTenths = tenths;
    this.speedEl.textContent = (tenths / 10).toFixed(1);
  }

  setCharges(charges: number, maxCharges: number): void {
    if (charges === this.shownCharges && maxCharges === this.shownMaxCharges) return;
    if (maxCharges !== this.shownMaxCharges) {
      this.chargesEl.replaceChildren(
        ...Array.from({ length: maxCharges }, () => {
          const pip = document.createElement('div');
          pip.className = 'charge-pip';
          return pip;
        }),
      );
      this.shownMaxCharges = maxCharges;
    }
    this.shownCharges = charges;
    this.chargesEl.querySelectorAll('.charge-pip').forEach((pip, i) => {
      pip.classList.toggle('full', i < charges);
    });
  }

  /**
   * Slides in stock (v3 M29): one bar per slide, full ones lit, the next one filling up
   * while it recharges (`progress` 0..1). Style writes only on a change (1 % steps).
   */
  setSlides(charges: number, max: number, progress: number): void {
    if (max !== this.slidesEl.childElementCount) {
      this.slidesEl.replaceChildren(
        ...Array.from({ length: max }, () => {
          const pip = document.createElement('div');
          pip.className = 'slide-pip';
          pip.innerHTML = '<i></i>';
          return pip;
        }),
      );
      this.shownSlides = -1;
    }
    const fill = charges >= max ? 1 : Math.round(Math.max(0, Math.min(1, progress)) * 100) / 100;
    if (charges === this.shownSlides && fill === this.shownSlideFill) return;
    const pips = this.slidesEl.children;
    for (let i = 0; i < pips.length; i++) {
      const pip = pips[i] as HTMLElement;
      pip.classList.toggle('full', i < charges);
      const k = i < charges ? 1 : i === charges ? fill : 0;
      (pip.firstElementChild as HTMLElement).style.transform = `scaleX(${k})`;
    }
    if (charges > this.shownSlides && this.shownSlides >= 0)
      restartAnimation(this.slidesEl, 'ready');
    this.shownSlides = charges;
    this.shownSlideFill = fill;
  }

  /**
   * Pop at the crosshair when the player's shot hits an entity (bigger, red for the head).
   * `shield`: the target's shield took it (Battle Royale): blue, split ticks instead.
   */
  flashHit(head: boolean, shield = false): void {
    this.hitEl.classList.remove('kill');
    this.hitEl.classList.toggle('head', head && !shield);
    this.hitEl.classList.toggle('shield', shield);
    restartAnimation(this.hitEl, 'flash');
    // Head hits get an extra ring bursting out of the crosshair.
    if (head && !shield) restartAnimation(this.headBurstEl, 'pop');
  }

  /** The player's shot broke a shield (Battle Royale): blue shards burst from the crosshair. */
  flashShieldBreak(): void {
    restartAnimation(this.shieldBreakEl, 'pop');
  }
}

function restartAnimation(el: HTMLElement, className: string): void {
  el.classList.remove(className);
  void el.offsetWidth; // reflow, so the CSS animation starts again
  el.classList.add(className);
}
