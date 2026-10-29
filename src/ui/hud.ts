/** HUD: crosshair, hit marker, kick charges and horizontal speed. */
export class Hud {
  private readonly speedEl: HTMLDivElement;
  private readonly chargesEl: HTMLDivElement;
  private readonly hitEl: HTMLDivElement;
  private readonly headBurstEl: HTMLDivElement;
  private readonly kickEl: HTMLDivElement;
  private shownKick = false;
  private readonly ringOutEl: HTMLDivElement;
  private readonly hpEl: HTMLDivElement;
  private readonly damageEl: HTMLDivElement;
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
      <div class="kick-ready" title="Wall-kick possible"></div>
      <div class="hit-marker"></div>
      <div class="hud-head-burst"></div>
      <div class="hud-charges"></div>
      <div class="hud-damage"></div>
      <div class="hud-hp" hidden><span class="hud-hp-label">HP</span><span class="hud-hp-value">100</span><div class="hud-hp-bar"><div class="hud-hp-fill"></div></div></div>
      <div class="hud-ringouts" hidden>Ring-outs <span class="hud-ringouts-value">0</span></div>
      <div class="hud-speed"><span class="hud-speed-value">0.0</span><span class="hud-unit">m/s</span></div>`;
    parent.appendChild(hud);
    this.speedEl = hud.querySelector('.hud-speed-value') as HTMLDivElement;
    this.chargesEl = hud.querySelector('.hud-charges') as HTMLDivElement;
    this.hitEl = hud.querySelector('.hit-marker') as HTMLDivElement;
    this.headBurstEl = hud.querySelector('.hud-head-burst') as HTMLDivElement;
    this.kickEl = hud.querySelector('.kick-ready') as HTMLDivElement;
    this.ringOutEl = hud.querySelector('.hud-ringouts') as HTMLDivElement;
    this.hpEl = hud.querySelector('.hud-hp') as HTMLDivElement;
    this.damageEl = hud.querySelector('.hud-damage') as HTMLDivElement;
  }

  /** Lights the arrows above the crosshair while a wall-kick is possible. */
  setKickReady(on: boolean): void {
    if (on === this.shownKick) return;
    this.shownKick = on;
    this.kickEl.classList.toggle('on', on);
  }

  showHp(on: boolean): void {
    this.hpEl.hidden = !on;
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

  /** Kill confirmation at the crosshair (gold ring; red-gold after a head hit). */
  flashKill(head: boolean): void {
    this.hitEl.classList.toggle('head', head);
    this.hitEl.classList.add('kill');
    restartAnimation(this.hitEl, 'flash');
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

  /** Pop at the crosshair when the player's shot hits an entity (bigger, red for the head). */
  flashHit(head: boolean): void {
    this.hitEl.classList.remove('kill');
    this.hitEl.classList.toggle('head', head);
    restartAnimation(this.hitEl, 'flash');
    // Head hits get an extra ring bursting out of the crosshair.
    if (head) restartAnimation(this.headBurstEl, 'pop');
  }
}

function restartAnimation(el: HTMLElement, className: string): void {
  el.classList.remove(className);
  void el.offsetWidth; // reflow, so the CSS animation starts again
  el.classList.add(className);
}
