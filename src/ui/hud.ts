/** HUD: crosshair, hit marker, kick charges and horizontal speed. */
export class Hud {
  private readonly speedEl: HTMLDivElement;
  private readonly chargesEl: HTMLDivElement;
  private readonly hitEl: HTMLDivElement;
  private readonly ringOutEl: HTMLDivElement;
  private shownRingOuts = -1;
  private shownSpeedTenths = -1;
  private shownCharges = -1;
  private shownMaxCharges = -1;

  constructor(parent: HTMLElement) {
    const hud = document.createElement('div');
    hud.className = 'hud';
    hud.innerHTML = `
      <div class="crosshair"></div>
      <div class="hit-marker"></div>
      <div class="hud-charges"></div>
      <div class="hud-ringouts" hidden>Ring-outs <span class="hud-ringouts-value">0</span></div>
      <div class="hud-speed"><span class="hud-speed-value">0.0</span><span class="hud-unit">m/s</span></div>`;
    parent.appendChild(hud);
    this.speedEl = hud.querySelector('.hud-speed-value') as HTMLDivElement;
    this.chargesEl = hud.querySelector('.hud-charges') as HTMLDivElement;
    this.hitEl = hud.querySelector('.hit-marker') as HTMLDivElement;
    this.ringOutEl = hud.querySelector('.hud-ringouts') as HTMLDivElement;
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
    this.hitEl.classList.toggle('head', head);
    restartAnimation(this.hitEl, 'flash');
  }
}

function restartAnimation(el: HTMLElement, className: string): void {
  el.classList.remove(className);
  void el.offsetWidth; // reflow, so the CSS animation starts again
  el.classList.add(className);
}
