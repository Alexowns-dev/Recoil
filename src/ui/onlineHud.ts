import { t } from '../i18n/i18n';
import { copyOnlineText, onlineInviteHref, onlineMenuHref } from './onlineLinks';

export interface OnlineStatus {
  kind: 'connecting' | 'waiting' | 'opponent-left' | 'unreachable' | 'disconnected' | 'error';
  title: string;
  detail: string;
  code?: string;
}

/** One blocking online screen, with shared room tools and explicit connection states. */
export class OnlineHud {
  private readonly panel: HTMLDivElement;
  private readonly pingEl: HTMLDivElement;
  private shownPing = -1;
  /** Shown after the ping, e.g. the simulated lag. */
  pingNote = '';
  private note: HTMLElement | null = null;
  private status: OnlineStatus | null = null;

  constructor(private readonly parent: HTMLElement) {
    this.panel = document.createElement('div');
    this.panel.className = 'online-panel online-screen';
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.setAttribute('aria-label', t('Online duel'));
    this.pingEl = document.createElement('div');
    this.pingEl.className = 'online-ping';
    parent.append(this.panel, this.pingEl);
    this.panel.addEventListener('click', (event) => {
      const action = (event.target as HTMLElement).closest<HTMLElement>('[data-copy]')?.dataset
        .copy;
      if (!action || !this.status?.code) return;
      const feedback = this.panel.querySelector<HTMLElement>('.online-copy-note');
      if (feedback)
        void copyOnlineText(
          action === 'code'
            ? this.status.code
            : onlineInviteHref(window.location.href, this.status.code),
          feedback,
        );
    });
  }

  get visible(): boolean {
    return !this.panel.hidden;
  }

  /** Also shows the status in `el` (the pause menu, which hides the panel while open). */
  mirrorTo(el: HTMLElement): void {
    this.note = el;
    this.refreshNote();
  }

  /** Shows a status message (null hides the panel); with a code, it is shown big to share. */
  setStatus(status: OnlineStatus | null): void {
    this.status = status;
    this.panel.hidden = status === null;
    this.parent.classList.toggle('online-blocked', status !== null);
    this.refreshNote();
    if (!status) return;
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.panel.dataset.state = status.kind;
    const retry =
      status.kind === 'unreachable' || status.kind === 'disconnected' || status.kind === 'error';
    this.panel.innerHTML = `
      <section class="menu-panel online-card">
        <div class="online-eyebrow"><i></i> ${t('Online duel')} <span>1 vs 1</span></div>
        <h2 class="online-title"></h2>
        <p class="online-status" role="status" aria-live="polite"></p>
        ${
          status.code
            ? `<div class="online-room">
          <span class="online-code-label">${t('Room code')}</span><div class="online-code" tabindex="0"></div>
          <div class="online-copy-actions"><button class="menu-button" data-copy="code">${t('Copy code')}</button>
          <button class="menu-button" data-copy="invite">${t('Copy invite link')}</button></div>
          <small class="online-copy-note" aria-live="polite">${t('Share the code or link with a friend.')}</small>
        </div>`
            : ''
        }
        <div class="online-actions">${retry ? `<a class="menu-button primary online-retry">${t('Try again')}</a>` : ''}
          <a class="menu-button online-back">${t('Main menu')}</a></div>
      </section>`;
    (this.panel.querySelector('.online-title') as HTMLElement).textContent = status.title;
    (this.panel.querySelector('.online-status') as HTMLElement).textContent = status.detail;
    const code = this.panel.querySelector('.online-code');
    if (code) code.textContent = status.code ?? '';
    (this.panel.querySelector('.online-back') as HTMLAnchorElement).href = onlineMenuHref(
      window.location.href,
    );
    const retryLink = this.panel.querySelector<HTMLAnchorElement>('.online-retry');
    if (retryLink) retryLink.href = window.location.href;
  }

  private refreshNote(): void {
    if (this.note)
      this.note.textContent = this.status
        ? `${this.status.title}${this.status.code ? ` · ${t('Room {code}', { code: this.status.code })}` : ''}`
        : '';
  }

  setPing(ms: number): void {
    const rounded = Math.round(ms);
    if (rounded === this.shownPing) return;
    this.shownPing = rounded;
    this.pingEl.textContent = `${t('ping {n} ms', { n: rounded })}${this.pingNote}`;
  }
}
