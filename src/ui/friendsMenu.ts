import { t } from '../i18n/i18n';
import type { FriendsClient } from '../net/client/friendsClient';
import { normalizeFriendCode, type FriendEntry, type FriendStatus } from '../net/friendsProtocol';
import { copyOnlineText } from './onlineLinks';

const STATUS_TEXT: Record<FriendStatus, string> = {
  online: t('Online'),
  busy: t('In a match'),
  offline: t('Offline'),
};
const STATUS_ORDER: Record<FriendStatus, number> = { online: 0, busy: 1, offline: 2 };

/** A small element; text only ever goes in as text, names come from other players. */
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function actionButton(
  label: string,
  click: string,
  id: string,
  primary = false,
): HTMLButtonElement {
  const b = el('button', `menu-button friend-action${primary ? ' primary' : ''}`, label);
  b.dataset.click = click;
  b.dataset.id = id;
  return b;
}

/**
 * The friends screen: your code, adding by code, requests, and who is online with a Duel
 * button. It only shows `FriendsClient`'s state and sends what is clicked.
 */
export class FriendsMenu {
  private readonly root: HTMLDivElement;
  private readonly status: HTMLElement;
  private readonly code: HTMLElement;
  private readonly copyNote: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly addButton: HTMLButtonElement;
  private readonly notice: HTMLElement;
  private readonly requests: HTMLElement;
  private readonly list: HTMLElement;
  private readonly arenaName: HTMLElement;
  private readonly deleteButton: HTMLButtonElement;
  /** Remove and delete take a second click; these wait for it. */
  private confirmRemove = '';
  private confirmDelete = false;

  constructor(
    parent: HTMLElement,
    private readonly client: FriendsClient,
    onBack: () => void,
    private readonly arena: () => { id: string; name: string },
  ) {
    this.root = el('div', 'menu-screen friends-menu');
    this.root.hidden = true;
    this.root.innerHTML = `
      <section class="menu-panel friends-panel">
        <header class="set-header"><div class="menu-heading"><span class="menu-eyebrow">${t('Play together')}</span>
          <h2>${t('Friends')}</h2></div><button class="menu-button set-back" data-click="back">${t('Back')}</button></header>
        <p class="friends-status" role="status" hidden></p>
        <div class="friends-me">
          <div><span class="menu-eyebrow">${t('Your friend code')}</span><div class="friends-code" tabindex="0"></div>
            <small class="friends-copy-note" aria-live="polite">${t('Send it to a friend, they add you with it.')}</small></div>
          <button class="menu-button" data-click="copy">${t('Copy')}</button>
        </div>
        <form class="friends-add">
          <label class="friends-label" for="friend-code">${t('Add a friend')}</label>
          <div class="friends-add-row">
            <input id="friend-code" class="online-code-input" type="text" maxlength="9" autocomplete="off"
              spellcheck="false" placeholder="${t('XXXX-XXXX')}">
            <button class="menu-button primary" type="submit" disabled>${t('Send request')}</button>
          </div>
          <small class="friends-notice" role="status" aria-live="polite"></small>
        </form>
        <div class="friends-requests"></div>
        <div class="friends-list-head"><span class="menu-eyebrow">${t('Your friends')}</span>
          <small>${t('Duels start on')} <b class="friends-arena"></b>${t(', change it in the main menu')}</small></div>
        <ul class="friends-list"></ul>
        <footer class="friends-foot">
          <small>${t('Your friends list is tied to this browser. To take it to another PC, use the progress file in your profile.')}</small>
          <button class="menu-link" data-click="delete">${t('Delete my friend data')}</button>
        </footer>
      </section>`;
    parent.append(this.root);
    const q = <T extends Element>(sel: string): T => this.root.querySelector(sel) as T;
    this.status = q('.friends-status');
    this.code = q('.friends-code');
    this.copyNote = q('.friends-copy-note');
    this.input = q('#friend-code');
    this.addButton = q('.friends-add [type="submit"]');
    this.notice = q('.friends-notice');
    this.requests = q('.friends-requests');
    this.list = q('.friends-list');
    this.arenaName = q('.friends-arena');
    this.deleteButton = q('[data-click="delete"]');

    this.root.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-click]');
      if (!target) return;
      this.clicked(target.dataset.click ?? '', target.dataset.id ?? '', onBack);
    });
    this.input.addEventListener('input', () => {
      this.addButton.disabled = !/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(
        normalizeFriendCode(this.input.value),
      );
    });
    q<HTMLFormElement>('.friends-add').addEventListener('submit', (event) => {
      event.preventDefault();
      if (this.addButton.disabled) return;
      this.client.add(normalizeFriendCode(this.input.value));
      this.input.value = '';
      this.addButton.disabled = true;
    });
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Escape' && !this.root.hidden) onBack();
    });
  }

  private clicked(what: string, id: string, onBack: () => void): void {
    const keepConfirm = what === 'remove' || what === 'delete';
    if (!keepConfirm) {
      this.confirmRemove = '';
      this.confirmDelete = false;
    }
    if (what === 'back') onBack();
    else if (what === 'copy') void copyOnlineText(this.client.code, this.copyNote);
    else if (what === 'accept') this.client.respond(id, true);
    else if (what === 'decline') this.client.respond(id, false);
    else if (what === 'cancel-request') this.client.remove(id);
    else if (what === 'duel') this.client.duel(id, this.arena().id);
    else if (what === 'remove') {
      if (this.confirmRemove === id) {
        this.confirmRemove = '';
        this.client.remove(id);
      } else this.confirmRemove = id;
    } else if (what === 'delete') {
      if (this.confirmDelete) {
        this.confirmDelete = false;
        this.client.deleteData();
      } else this.confirmDelete = true;
    }
    this.render();
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  setVisible(on: boolean): void {
    this.root.hidden = !on;
    if (!on) return;
    this.confirmRemove = '';
    this.confirmDelete = false;
    // A name changed in the profile reaches the friends now.
    this.client.setName();
    this.render();
  }

  render(): void {
    if (this.root.hidden) return;
    const c = this.client;
    this.status.hidden = c.connected;
    this.status.textContent = c.connected ? '' : t('Connecting to the game server…');
    this.code.textContent = c.code || '····-····';
    this.notice.textContent =
      c.notice?.message ?? t('Friends confirm your request before they appear.');
    this.notice.classList.toggle('bad', c.notice?.ok === false);
    this.arenaName.textContent = this.arena().name;
    this.deleteButton.textContent = this.confirmDelete
      ? t('Really delete? Your code and friends are gone for good')
      : t('Delete my friend data');
    this.renderRequests();
    this.renderFriends();
  }

  private renderRequests(): void {
    const { incoming, outgoing } = this.client;
    this.requests.replaceChildren();
    if (incoming.length === 0 && outgoing.length === 0) return;
    this.requests.append(el('span', 'menu-eyebrow', t('Requests')));
    const list = el('ul', 'friends-list');
    for (const r of incoming) {
      const row = el('li', 'friend-row');
      const who = el('div', 'friend-who');
      who.append(el('b', '', r.name), el('small', '', t('Wants to be friends')));
      row.append(
        who,
        actionButton(t('Accept'), 'accept', r.id, true),
        actionButton(t('Decline'), 'decline', r.id),
      );
      list.append(row);
    }
    for (const r of outgoing) {
      const row = el('li', 'friend-row');
      const who = el('div', 'friend-who');
      who.append(el('b', '', r.name), el('small', '', t('Request sent')));
      row.append(who, actionButton(t('Cancel'), 'cancel-request', r.id));
      list.append(row);
    }
    this.requests.append(list);
  }

  private renderFriends(): void {
    const { friends, invite } = this.client;
    this.list.replaceChildren();
    if (friends.length === 0) {
      this.list.append(
        el('li', 'friends-empty', t('No friends yet. Share your code to get started.')),
      );
      return;
    }
    const sorted = [...friends].sort(
      (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.name.localeCompare(b.name),
    );
    for (const f of sorted) this.list.append(this.friendRow(f, invite !== null));
  }

  private friendRow(f: FriendEntry, requestOpen: boolean): HTMLElement {
    const row = el('li', `friend-row ${f.status}`);
    row.dataset.friend = f.name;
    const dot = el('i', 'friend-dot');
    dot.setAttribute('aria-hidden', 'true');
    const who = el('div', 'friend-who');
    who.append(el('b', '', f.name), el('small', '', STATUS_TEXT[f.status]));
    const duel = actionButton(t('Duel'), 'duel', f.id, true);
    duel.disabled = f.status !== 'online' || requestOpen;
    const asking = this.confirmRemove === f.id;
    const remove = actionButton(asking ? t('Remove?') : '×', 'remove', f.id);
    remove.classList.add('friend-remove');
    remove.setAttribute('aria-label', t('Remove {name}', { name: f.name }));
    row.append(dot, who, duel, remove);
    return row;
  }
}
