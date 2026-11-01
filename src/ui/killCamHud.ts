/**
 * The kill cam's frame (v2 M26): a small KILLCAM tag at the top, thin letterbox bars and
 * who killed you with what at the bottom. The rest of the HUD hides meanwhile.
 */
export class KillCamHud {
  private readonly el: HTMLDivElement;

  constructor(private readonly root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'killcam';
    this.el.hidden = true;
    root.appendChild(this.el);
  }

  show(name: string, color: string, weapon: string): void {
    this.el.innerHTML = `
      <div class="killcam-bar top"></div>
      <div class="killcam-bar bottom"></div>
      <div class="killcam-tag">Killcam</div>
      <div class="killcam-by"><small>Killed by</small><b style="color:${color}">${name}</b><span>${weapon}</span></div>`;
    this.el.hidden = false;
    this.root.classList.add('killcam-on');
  }

  hide(): void {
    this.el.hidden = true;
    this.root.classList.remove('killcam-on');
  }
}
