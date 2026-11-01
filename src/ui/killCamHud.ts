/**
 * The final kill cam's frame (v2 M26): thin letterbox bars, a FINAL KILLCAM tag and who
 * took out whom with what. The rest of the HUD hides meanwhile.
 */
export class KillCamHud {
  private readonly el: HTMLDivElement;

  constructor(private readonly root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'killcam';
    this.el.hidden = true;
    root.appendChild(this.el);
  }

  show(killer: string, color: string, victim: string, weapon: string): void {
    this.el.innerHTML = `
      <div class="killcam-bar top"></div>
      <div class="killcam-bar bottom"></div>
      <div class="killcam-tag">Final killcam</div>
      <div class="killcam-by"><b style="color:${color}">${killer}</b><small>eliminated</small><b>${victim}</b><span>${weapon}</span></div>`;
    this.el.hidden = false;
    this.root.classList.add('killcam-on');
  }

  hide(): void {
    this.el.hidden = true;
    this.root.classList.remove('killcam-on');
  }
}
