/** Online overlay: connection state, room code to share, ping. */
export class OnlineHud {
  private readonly panel: HTMLDivElement;
  private readonly pingEl: HTMLDivElement;
  private shownPing = -1;
  /** Shown after the ping, e.g. the simulated lag. */
  pingNote = '';
  private note: HTMLElement | null = null;

  constructor(parent: HTMLElement) {
    this.panel = document.createElement('div');
    this.panel.className = 'online-panel';
    this.pingEl = document.createElement('div');
    this.pingEl.className = 'online-ping';
    parent.append(this.panel, this.pingEl);
  }

  /** Also shows the status in `el` (the pause menu, which hides the panel while open). */
  mirrorTo(el: HTMLElement): void {
    this.note = el;
  }

  /** Shows a status message (null hides the panel); with a code, it is shown big to share. */
  setStatus(message: string | null, code?: string): void {
    this.panel.hidden = message === null;
    if (this.note) this.note.innerHTML = '';
    if (message === null) return;
    const codeHtml = code
      ? `<div class="online-code-label">Room code</div><div class="online-code">${code}</div>
         <div class="online-hint">Give this code to a friend: Main menu → Online duel → Join.</div>`
      : '';
    const status = `${codeHtml}<div class="online-status">${message}</div>`;
    this.panel.innerHTML = `${status}<a class="menu-button subtle online-back" href="?">Main menu</a>`;
    if (this.note) this.note.innerHTML = status;
  }

  setPing(ms: number): void {
    const rounded = Math.round(ms);
    if (rounded === this.shownPing) return;
    this.shownPing = rounded;
    this.pingEl.textContent = `ping ${rounded} ms${this.pingNote}`;
  }
}
