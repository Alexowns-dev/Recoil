import { t } from '../i18n/i18n';
import { KILLCAM_FADE } from '../game/killCam';

export interface KillCamInfo {
  killer: string;
  color: string;
  /** Under the killer's name: "Level 7", "Insane bot", ... */
  detail: string;
  victim: string;
  weapon: string;
}

/**
 * The final kill cam's frame (v2 M26, CoD-like): letterbox bars, a big FINAL KILLCAM
 * title at the top, the killer's card bottom left (accent stripe, name, detail, gun), the
 * victim bottom right. A white flash at the start, a darker, cooler vignette in the slow
 * motion, a fade to black at the end. The rest of the HUD hides meanwhile (the sniper
 * scope stays, it is part of the killer's view).
 */
export class KillCamHud {
  private readonly el: HTMLDivElement;
  private slowShown = -1;
  private ending = false;

  constructor(private readonly root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'killcam';
    this.el.hidden = true;
    root.appendChild(this.el);
  }

  show(info: KillCamInfo): void {
    this.el.innerHTML = `
      <div class="killcam-slow"></div>
      <div class="killcam-bar top"></div>
      <div class="killcam-bar bottom"></div>
      <div class="killcam-title"><small>${t('Round over')}</small><b>${t('Final killcam')}</b><i></i></div>
      <div class="killcam-card" style="--who:${info.color}">
        <b>${info.killer}</b><small>${info.detail}</small><span>${info.weapon}</span>
      </div>
      <div class="killcam-victim"><small>${t('Eliminated')}</small><b>${info.victim}</b></div>
      <div class="killcam-flash"></div>
      <div class="killcam-fade"></div>`;
    this.el.hidden = false;
    this.slowShown = -1;
    this.ending = false;
    this.el.classList.remove('ending');
    this.root.classList.add('killcam-on');
  }

  /** Per frame: `slow` 0..1, `remaining` real seconds until the clip ends. */
  update(slow: number, remaining: number): void {
    const k = Math.round(slow * 20) / 20;
    if (k !== this.slowShown) {
      this.slowShown = k;
      this.el.style.setProperty('--slow', String(k));
    }
    const ending = remaining < KILLCAM_FADE;
    if (ending !== this.ending) {
      this.ending = ending;
      this.el.classList.toggle('ending', ending);
    }
  }

  hide(): void {
    this.el.hidden = true;
    this.root.classList.remove('killcam-on');
  }
}
