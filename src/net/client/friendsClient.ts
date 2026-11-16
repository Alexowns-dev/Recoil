import {
  FRIENDS_VERSION,
  type FriendEntry,
  type FriendsClientMsg,
  type FriendsServerMsg,
  type InviteEnd,
  type OwnStatus,
  type RequestEntry,
} from '../friendsProtocol';
import { t } from '../../i18n/i18n';

const STORAGE_KEY = 'kickflip.identity.v1';
/** s between connection attempts; the last one repeats. */
const RETRY_S = [1, 2, 5, 10, 30];

export interface ActiveInvite {
  id: string;
  /** Asked by a friend, waiting for a friend's answer, or on the way into the duel. */
  kind: 'in' | 'out' | 'starting';
  name: string;
  levelId: string;
  /** ms the answer may take. */
  ms: number;
}

interface Identity {
  id: string;
  token: string;
}

function loadIdentity(): Identity | null {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Identity | null;
    return typeof raw?.id === 'string' && typeof raw.token === 'string' ? raw : null;
  } catch {
    return null;
  }
}

function saveIdentity(identity: Identity | null): void {
  try {
    if (identity) localStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked: a new identity next visit.
  }
}

const END_TEXT: Record<InviteEnd, (name: string) => string> = {
  declined: (n) => t('{name} declined the duel.', { name: n }),
  expired: () => t('The duel request ran out.'),
  cancelled: (n) => t('{name} cancelled the duel request.', { name: n }),
  busy: () => t('The duel request ended: someone started a match.'),
  removed: () => t('The duel request ended.'),
};

/**
 * The browser's side of the friends list. Keeps one connection open on every page, comes
 * back by itself, and holds what the screens show; they redraw on `onChange`.
 */
export class FriendsClient {
  connected = false;
  code = '';
  friends: FriendEntry[] = [];
  incoming: RequestEntry[] = [];
  outgoing: RequestEntry[] = [];
  invite: ActiveInvite | null = null;
  notice: { ok: boolean; message: string } | null = null;

  onChange: (() => void) | null = null;
  /** A friend said yes: open the room for them. */
  onOpenRoom: ((inviteId: string, levelId: string) => void) | null = null;
  /** The friend's room is open: join it. */
  onJoinRoom: ((code: string) => void) | null = null;

  private socket: WebSocket | null = null;
  private tries = 0;
  private identified = false;
  private waitingRoom: { inviteId: string; code: string } | null = null;

  constructor(
    private readonly url: string,
    private readonly name: () => string,
    private status: OwnStatus,
  ) {
    this.connect();
  }

  private connect(): void {
    const socket = new WebSocket(this.url);
    this.socket = socket;
    socket.addEventListener('open', () => {
      const identity = loadIdentity();
      this.tries = 0;
      this.send({
        t: 'f.hello',
        v: FRIENDS_VERSION,
        name: this.name(),
        status: this.status,
        ...(identity ?? {}),
      });
    });
    socket.addEventListener('message', (e) => {
      this.receive(JSON.parse(String(e.data)) as FriendsServerMsg);
    });
    socket.addEventListener('close', () => {
      this.connected = false;
      this.identified = false;
      this.changed();
      const wait = RETRY_S[Math.min(this.tries++, RETRY_S.length - 1)] as number;
      window.setTimeout(() => this.connect(), wait * 1000);
    });
  }

  private send(msg: FriendsClientMsg): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(msg));
  }

  private changed(): void {
    this.onChange?.();
  }

  private receive(msg: FriendsServerMsg): void {
    switch (msg.t) {
      case 'f.identity':
        if (msg.token) saveIdentity({ id: msg.id, token: msg.token });
        this.code = msg.code;
        this.connected = true;
        this.identified = true;
        if (this.waitingRoom) {
          this.send({ t: 'f.inviteRoom', ...this.waitingRoom });
          this.waitingRoom = null;
        }
        break;
      case 'f.state':
        this.friends = msg.friends;
        this.incoming = msg.incoming;
        this.outgoing = msg.outgoing;
        break;
      case 'f.notice':
        this.notice = { ok: msg.ok, message: t(msg.message) };
        break;
      case 'f.inviteIn':
      case 'f.inviteOut':
        this.invite = {
          id: msg.inviteId,
          kind: msg.t === 'f.inviteIn' ? 'in' : 'out',
          name: msg.name,
          levelId: msg.levelId,
          ms: msg.ms,
        };
        break;
      case 'f.inviteAccepted':
        if (this.invite) this.invite.kind = 'starting';
        this.onOpenRoom?.(msg.inviteId, msg.levelId);
        break;
      case 'f.inviteRoom':
        this.onJoinRoom?.(msg.code);
        break;
      case 'f.inviteEnded':
        if (this.invite?.id === msg.inviteId) this.invite = null;
        this.notice = { ok: false, message: END_TEXT[msg.reason](msg.name) };
        break;
      case 'f.deleted':
        saveIdentity(null);
        this.friends = [];
        this.incoming = [];
        this.outgoing = [];
        this.invite = null;
        this.notice = {
          ok: true,
          message: t('Your friend data is gone. This is a new friend code.'),
        };
        // Back in as somebody new.
        this.socket?.close();
        break;
    }
    this.changed();
  }

  setName(): void {
    this.send({ t: 'f.name', name: this.name() });
  }

  add(code: string): void {
    this.send({ t: 'f.add', code });
  }

  respond(id: string, accept: boolean): void {
    this.send({ t: 'f.respond', id, accept });
  }

  remove(id: string): void {
    this.send({ t: 'f.remove', id });
  }

  duel(to: string, levelId: string): void {
    this.notice = null;
    this.send({ t: 'f.invite', to, levelId });
  }

  cancelDuel(): void {
    this.send({ t: 'f.inviteCancel' });
  }

  answerDuel(accept: boolean): void {
    if (!this.invite) return;
    this.send({ t: 'f.inviteAnswer', inviteId: this.invite.id, accept });
    if (accept) this.invite.kind = 'starting';
    else this.invite = null;
    this.changed();
  }

  /** The inviter's room is open. This page connected a moment ago: it may have to wait. */
  roomReady(inviteId: string, code: string): void {
    if (this.identified) this.send({ t: 'f.inviteRoom', inviteId, code });
    else this.waitingRoom = { inviteId, code };
  }

  deleteData(): void {
    this.send({ t: 'f.delete' });
  }
}
