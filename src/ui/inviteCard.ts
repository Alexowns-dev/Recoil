import { t } from '../i18n/i18n';
import { ARENAS } from '../levels/arenas';
import type { ActiveInvite, FriendsClient } from '../net/client/friendsClient';

/**
 * A duel request as a small card in the corner of the menus, whichever screen is open: a
 * friend asks, you wait for an answer, or both of you are on the way in.
 */
export class InviteCard {
  private readonly root: HTMLDivElement;
  private readonly title: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly actions: HTMLElement;
  private readonly bar: HTMLElement;
  private shown = '';

  constructor(
    parent: HTMLElement,
    private readonly client: FriendsClient,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'invite-card';
    this.root.hidden = true;
    this.root.setAttribute('role', 'alert');
    this.root.innerHTML = `
      <span class="menu-eyebrow">${t('Duel request')}</span>
      <b class="invite-title"></b>
      <small class="invite-detail"></small>
      <div class="invite-actions"></div>
      <div class="invite-time"><i></i></div>`;
    parent.append(this.root);
    this.title = this.root.querySelector('.invite-title') as HTMLElement;
    this.detail = this.root.querySelector('.invite-detail') as HTMLElement;
    this.actions = this.root.querySelector('.invite-actions') as HTMLElement;
    this.bar = this.root.querySelector('.invite-time i') as HTMLElement;
    this.root.addEventListener('click', (event) => {
      const what = (event.target as HTMLElement).closest<HTMLElement>('[data-click]')?.dataset
        .click;
      if (what === 'accept') this.client.answerDuel(true);
      else if (what === 'decline') this.client.answerDuel(false);
      else if (what === 'cancel') this.client.cancelDuel();
    });
  }

  render(): void {
    const invite = this.client.invite;
    this.root.hidden = invite === null;
    if (!invite) {
      this.shown = '';
      return;
    }
    const state = `${invite.id}:${invite.kind}`;
    if (state === this.shown) return;
    this.shown = state;
    this.show(invite);
  }

  private show(invite: ActiveInvite): void {
    const map = ARENAS.find((a) => a.level.id === invite.levelId)?.name ?? '';
    this.root.dataset.kind = invite.kind;
    this.detail.textContent = map;
    this.actions.replaceChildren();
    if (invite.kind === 'in') {
      this.title.textContent = t('{name} wants to duel', { name: invite.name });
      this.actions.append(
        this.button(t('Accept'), 'accept', true),
        this.button(t('Decline'), 'decline'),
      );
    } else if (invite.kind === 'out') {
      this.title.textContent = t('Waiting for {name}…', { name: invite.name });
      this.actions.append(this.button(t('Cancel'), 'cancel'));
    } else {
      this.title.textContent = t('Starting the duel…');
    }
    // The time left runs out as a line; restart the animation for this request.
    this.bar.style.animation = 'none';
    void this.bar.offsetWidth;
    this.bar.style.animation =
      invite.kind === 'starting' ? 'none' : `invite-time ${invite.ms}ms linear forwards`;
  }

  private button(label: string, click: string, primary = false): HTMLButtonElement {
    const b = document.createElement('button');
    b.className = `menu-button${primary ? ' primary' : ''}`;
    b.textContent = label;
    b.dataset.click = click;
    return b;
  }
}
