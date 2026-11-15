import { t } from '../i18n/i18n';
/** Private-room entry: a host card and a validated six-digit join form. */
export class OnlineMenu {
  private readonly root: HTMLDivElement;
  private readonly input: HTMLInputElement;
  private readonly join: HTMLButtonElement;
  private readonly map: HTMLElement;

  constructor(
    parent: HTMLElement,
    onBack: () => void,
    onCreate: () => void,
    onJoin: (code: string) => void,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'menu-screen online-lobby-menu';
    this.root.hidden = true;
    this.root.innerHTML = `
      <section class="menu-panel online-lobby-panel">
        <header class="set-header"><div class="menu-heading"><span class="menu-eyebrow">${t('Play together')}</span>
          <h2>${t('Online duel')}</h2></div><button class="menu-button set-back" data-click="back">${t('Back')}</button></header>
        <p class="online-lobby-intro">${t('One arena. Two players. Create a private room or join a friend.')}</p>
        <div class="online-lobby-grid">
          <section class="online-choice"><span class="menu-eyebrow">${t('Host')}</span><h3>${t('Create a room')}</h3>
            <p>${t('Choose the arena in the main menu, then share your room code.')}</p>
            <div class="online-selected-map"></div><button class="menu-button primary" data-click="create">${t('Create room')}</button></section>
          <form class="online-choice"><span class="menu-eyebrow">${t('Join')}</span><h3>${t('Have a code?')}</h3>
            <p>${t("Your friend's arena and match settings load automatically.")}</p>
            <label class="online-code-label" for="join-room-code">${t('Room code')}</label>
            <input id="join-room-code" class="online-code-input" name="code" type="text" inputmode="numeric"
              maxlength="6" pattern="[0-9]{6}" autocomplete="off" placeholder="000000" aria-describedby="online-code-help" required>
            <small id="online-code-help">${t('Enter the six digits from your friend.')}</small>
            <button class="menu-button primary" type="submit" disabled>${t('Join room')}</button></form>
        </div>
      </section>`;
    parent.append(this.root);
    this.input = this.root.querySelector('input') as HTMLInputElement;
    this.join = this.root.querySelector('[type="submit"]') as HTMLButtonElement;
    this.map = this.root.querySelector('.online-selected-map') as HTMLElement;
    this.root.addEventListener('click', (event) => {
      const action = (event.target as HTMLElement).closest<HTMLElement>('[data-click]')?.dataset
        .click;
      if (action === 'back') onBack();
      if (action === 'create') onCreate();
    });
    this.input.addEventListener('input', () => {
      this.input.value = this.input.value.replace(/\D/g, '').slice(0, 6);
      this.join.disabled = !/^\d{6}$/.test(this.input.value);
    });
    this.root.querySelector('form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      if (/^\d{6}$/.test(this.input.value)) onJoin(this.input.value);
    });
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Escape' && !this.root.hidden) onBack();
    });
  }

  setVisible(on: boolean, arena = ''): void {
    this.root.hidden = !on;
    if (on) this.map.textContent = arena;
  }
}
