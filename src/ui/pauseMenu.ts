import { t } from '../i18n/i18n';
import { legalLinksHtml } from './legalLinks';

export interface PauseMenuActions {
  resume(): void;
  restart(): void;
  settings(): void;
  guide(): void;
  fullscreen(): void;
  tuning(): void;
  mainMenu(): void;
}

export interface PauseMenuOptions {
  /** Label of the restart button (online: "Rematch"). */
  restartLabel?: string;
  showTuning?: boolean;
  /** One short tip under the buttons. */
  hint?: string;
}

/**
 * Pause screen (Esc / lost pointer lock). Clicking the backdrop or "Resume" captures the
 * mouse again; a refused capture is explained in the error line.
 */
export class PauseMenu {
  private readonly root: HTMLDivElement;
  private readonly error: HTMLParagraphElement;
  private readonly panel: HTMLDivElement;
  /** Free slot under the level name (online: room code and connection state). */
  readonly note: HTMLDivElement;

  constructor(
    parent: HTMLElement,
    levelName: string,
    actions: PauseMenuActions,
    options: PauseMenuOptions = {},
  ) {
    const { restartLabel = t('Restart run'), showTuning = true, hint } = options;
    this.root = document.createElement('div');
    this.root.className = 'pause-overlay';
    this.root.innerHTML = `
      <div class="menu-panel pause-panel">
        <h1>RECOIL</h1>
        <p class="pause-level">${levelName}</p>
        <div class="pause-note"></div>
        <div class="menu-list">
          <button class="menu-button primary" data-click="resume">${t('Click to play')}</button>
          <button class="menu-button" data-click="restart">${restartLabel}</button>
          <button class="menu-button" data-click="settings">${t('Settings')}</button>
          <button class="menu-button" data-click="guide">${t('How to play')}</button>
          <button class="menu-button subtle pause-fullscreen" data-click="fullscreen">${t('Fullscreen')}</button>
          ${showTuning ? `<button class="menu-button subtle" data-click="tuning">${t('Tuning (developer)')}</button>` : ''}
          <button class="menu-button subtle" data-click="mainMenu">${t('Main menu')}</button>
        </div>
        ${hint ? `<p class="pause-tip">${hint}</p>` : ''}
        <p class="pause-error" hidden></p>
        ${legalLinksHtml('pause-legal')}
      </div>`;
    this.error = this.root.querySelector('.pause-error') as HTMLParagraphElement;
    this.panel = this.root.querySelector('.pause-panel') as HTMLDivElement;
    this.note = this.root.querySelector('.pause-note') as HTMLDivElement;
    this.root.addEventListener('click', (e) => {
      const what = (e.target as HTMLElement).closest<HTMLElement>('[data-click]')?.dataset.click;
      if (what && what in actions) actions[what as keyof PauseMenuActions]();
      else if (e.target === this.root) actions.resume(); // backdrop
    });
    const fullscreen = this.root.querySelector('.pause-fullscreen') as HTMLButtonElement;
    const showFullscreenState = (): void => {
      fullscreen.textContent = document.fullscreenElement ? t('Exit fullscreen') : t('Fullscreen');
    };
    document.addEventListener('fullscreenchange', showFullscreenState);
    showFullscreenState();
    parent.appendChild(this.root);
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
    if (!visible) this.setError(null);
  }

  /** Hides the panel while a sub-screen (settings) is open, keeping the dim backdrop. */
  setPanelVisible(visible: boolean): void {
    this.panel.hidden = !visible;
  }

  /** Shows why resuming failed (or hides the message with null). */
  setError(message: string | null): void {
    this.error.textContent = message ?? '';
    this.error.hidden = message === null;
  }
}
