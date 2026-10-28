/** HUD: crosshair, hit marker, kick charges and horizontal speed. */
export class Hud {
  private readonly speedEl: HTMLDivElement;
  private readonly chargesEl: HTMLDivElement;
  private readonly hitEl: HTMLDivElement;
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
      <div class="hud-speed"><span class="hud-speed-value">0.0</span><span class="hud-unit">m/s</span></div>`;
    parent.appendChild(hud);
    this.speedEl = hud.querySelector('.hud-speed-value') as HTMLDivElement;
    this.chargesEl = hud.querySelector('.hud-charges') as HTMLDivElement;
    this.hitEl = hud.querySelector('.hit-marker') as HTMLDivElement;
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

  /** Short flash at the crosshair when the player's shot hits an entity. */
  flashHit(): void {
    this.hitEl.classList.remove('flash');
    void this.hitEl.offsetWidth; // restart the CSS animation
    this.hitEl.classList.add('flash');
  }
}
