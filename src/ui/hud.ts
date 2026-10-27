/** HUD: crosshair and horizontal speed. */
export class Hud {
  private readonly speedEl: HTMLDivElement;
  private shownSpeedTenths = -1;

  constructor(parent: HTMLElement) {
    const hud = document.createElement('div');
    hud.className = 'hud';
    hud.innerHTML = `
      <div class="crosshair"></div>
      <div class="hud-speed"><span class="hud-speed-value">0.0</span><span class="hud-unit">m/s</span></div>`;
    parent.appendChild(hud);
    this.speedEl = hud.querySelector('.hud-speed-value') as HTMLDivElement;
  }

  /** Updates the DOM only when the shown value changes (no string per frame). */
  setSpeed(metersPerSecond: number): void {
    const tenths = Math.round(metersPerSecond * 10);
    if (tenths === this.shownSpeedTenths) return;
    this.shownSpeedTenths = tenths;
    this.speedEl.textContent = (tenths / 10).toFixed(1);
  }
}
