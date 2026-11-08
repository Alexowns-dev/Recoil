import { randomBytes } from 'node:crypto';
import { arenasFor } from '../../levels/arenas';
import {
  FRIENDS_VERSION,
  type FriendEntry,
  type FriendStatus,
  type FriendsServerMsg,
  type InviteEnd,
  type OwnStatus,
} from '../../net/friendsProtocol';
import { RateLimiter } from '../../net/validate';
import type { IdentityStore, PlayerRecord } from './identityStore';

/** How long a friend has to answer, and the inviter to open the room after a yes. */
export const INVITE_MS = 30_000;
const ROOM_MS = 30_000;
/** A page change drops the connection for a moment: not "offline" yet. */
const OFFLINE_GRACE_MS = 3000;
const INVITES_PER_MINUTE = 6;
const DAY_MS = 24 * 60 * 60 * 1000;

/** One connected browser tab. */
export interface FriendSession {
  send(msg: FriendsServerMsg): void;
  close(reason: string): void;
  player: PlayerRecord | null;
  status: OwnStatus;
}

interface Invite {
  id: string;
  from: string;
  to: string;
  levelId: string;
  accepted: boolean;
  expiresAt: number;
}

const ADD_TEXT: Record<string, [boolean, string]> = {
  sent: [true, 'Friend request sent.'],
  friends: [true, 'You are friends now.'],
  self: [false, 'That is your own code.'],
  unknown: [false, 'No player has that code.'],
  already: [false, 'You already added this player.'],
  full: [false, 'That friends list is full.'],
};

/**
 * Who is online and duel requests between friends. A request lives here only; the duel
 * itself is an ordinary private room, its code handed over once the inviter opened it.
 */
export class Presence {
  private readonly online = new Map<string, Set<FriendSession>>();
  /** Just disconnected: their last status holds for a moment. */
  private readonly lingering = new Map<string, { until: number; status: FriendStatus }>();
  private readonly invites = new Map<string, Invite>();
  private readonly inviteLimits = new Map<string, RateLimiter>();
  private nextForget: number;

  constructor(
    private readonly store: IdentityStore,
    private readonly roomExists: (code: string) => boolean,
    private readonly now: () => number = Date.now,
  ) {
    this.nextForget = now() + DAY_MS;
  }

  statusOf(id: string): FriendStatus {
    const sessions = this.online.get(id);
    if (sessions?.size) {
      for (const s of sessions) if (s.status === 'busy') return 'busy';
      return 'online';
    }
    return this.lingering.get(id)?.status ?? 'offline';
  }

  /** Any message of a friends connection; anything malformed is ignored. */
  handle(session: FriendSession, raw: Record<string, unknown>, allowRequest: () => boolean): void {
    if (raw.t === 'f.hello') {
      this.hello(session, raw, allowRequest);
      return;
    }
    const me = session.player;
    if (!me) return;
    switch (raw.t) {
      case 'f.status':
        if (raw.status === 'menu' || raw.status === 'busy') this.setStatus(session, raw.status);
        break;
      case 'f.name':
        this.store.rename(me, raw.name);
        this.pushAround(me);
        break;
      case 'f.add':
        this.add(session, me, raw.code, allowRequest);
        break;
      case 'f.respond':
        if (this.store.respond(me, raw.id, raw.accept === true)) this.pushAround(me, raw.id);
        break;
      case 'f.remove':
        this.remove(me, raw.id);
        break;
      case 'f.invite':
        this.invite(session, me, raw.to, raw.levelId);
        break;
      case 'f.inviteCancel':
        for (const i of this.invites.values()) {
          if (i.from === me.id && !i.accepted) this.endInvite(i, 'cancelled');
        }
        break;
      case 'f.inviteAnswer':
        this.answer(me, raw.inviteId, raw.accept === true);
        break;
      case 'f.inviteRoom':
        this.roomOpen(me, raw.inviteId, raw.code);
        break;
      case 'f.delete':
        this.deleteData(session, me);
        break;
    }
  }

  private hello(
    session: FriendSession,
    raw: Record<string, unknown>,
    allowRequest: () => boolean,
  ): void {
    if (session.player) return;
    if (raw.v !== FRIENDS_VERSION) {
      session.send({ t: 'f.notice', ok: false, message: 'Please reload the page.' });
      return;
    }
    session.status = raw.status === 'busy' ? 'busy' : 'menu';
    let me = this.store.authenticate(raw.id, raw.token);
    if (me) {
      this.store.rename(me, raw.name);
      this.store.seen(me);
      session.send({ t: 'f.identity', id: me.id, code: me.code });
    } else {
      if (!allowRequest()) {
        session.close('too many requests');
        return;
      }
      const made = this.store.create(raw.name);
      me = made.player;
      session.send({ t: 'f.identity', id: me.id, code: me.code, token: made.token });
    }
    session.player = me;
    let sessions = this.online.get(me.id);
    if (!sessions) {
      sessions = new Set();
      this.online.set(me.id, sessions);
    }
    sessions.add(session);
    this.lingering.delete(me.id);
    this.pushAround(me);
    this.resendInvites(session, me);
    this.setStatus(session, session.status);
  }

  private resendInvites(session: FriendSession, me: PlayerRecord): void {
    for (const i of this.invites.values()) {
      if (i.accepted) continue;
      const ms = Math.max(0, i.expiresAt - this.now());
      if (i.to === me.id) {
        const name = this.store.get(i.from)?.name ?? '';
        session.send({ t: 'f.inviteIn', inviteId: i.id, name, levelId: i.levelId, ms });
      } else if (i.from === me.id) {
        const name = this.store.get(i.to)?.name ?? '';
        session.send({ t: 'f.inviteOut', inviteId: i.id, name, levelId: i.levelId, ms });
      }
    }
  }

  private setStatus(session: FriendSession, status: OwnStatus): void {
    session.status = status;
    const me = session.player;
    if (!me) return;
    this.pushFriendsOf(me);
    if (this.statusOf(me.id) !== 'busy') return;
    // Off to a match: a request still open makes no sense any more.
    for (const i of this.invites.values()) {
      if (!i.accepted && (i.to === me.id || i.from === me.id)) this.endInvite(i, 'busy');
    }
  }

  private add(
    session: FriendSession,
    me: PlayerRecord,
    code: unknown,
    allowRequest: () => boolean,
  ): void {
    if (!allowRequest()) {
      session.send({ t: 'f.notice', ok: false, message: 'Too many attempts. Wait a minute.' });
      return;
    }
    const result = this.store.add(me, code);
    const [ok, message] = ADD_TEXT[result] as [boolean, string];
    session.send({ t: 'f.notice', ok, message });
    if (result === 'sent' || result === 'friends') {
      for (const id of [...me.outgoing, ...me.friends]) this.push(id);
      this.push(me.id);
    }
  }

  private remove(me: PlayerRecord, otherId: unknown): void {
    const other = this.store.remove(me, otherId);
    if (!other) return;
    for (const i of this.invites.values()) {
      const between =
        (i.from === me.id && i.to === other.id) || (i.from === other.id && i.to === me.id);
      if (between) this.endInvite(i, 'removed');
    }
    this.push(me.id);
    this.push(other.id);
  }

  private invite(session: FriendSession, me: PlayerRecord, to: unknown, levelId: unknown): void {
    const refuse = (message: string): void => session.send({ t: 'f.notice', ok: false, message });
    if (typeof to !== 'string' || !me.friends.includes(to)) return refuse('Not on your list.');
    if (!arenasFor('duel').some((a) => a.level.id === levelId)) return refuse('Unknown arena.');
    if (this.statusOf(to) !== 'online') return refuse('Your friend cannot play right now.');
    for (const i of this.invites.values()) {
      if (i.from === me.id) return refuse('You already have a request open.');
      if (i.to === me.id || i.to === to || i.from === to)
        return refuse('Busy with another request.');
    }
    let limit = this.inviteLimits.get(me.id);
    if (!limit) {
      limit = new RateLimiter(INVITES_PER_MINUTE / 60, INVITES_PER_MINUTE);
      this.inviteLimits.set(me.id, limit);
    }
    if (!limit.allow(this.now())) return refuse('Too many requests. Wait a minute.');
    const invite: Invite = {
      id: randomBytes(9).toString('base64url'),
      from: me.id,
      to,
      levelId: levelId as string,
      accepted: false,
      expiresAt: this.now() + INVITE_MS,
    };
    this.invites.set(invite.id, invite);
    const base = { inviteId: invite.id, levelId: invite.levelId, ms: INVITE_MS };
    this.sendTo(to, { t: 'f.inviteIn', name: me.name, ...base });
    this.sendTo(me.id, { t: 'f.inviteOut', name: this.store.get(to)?.name ?? '', ...base });
  }

  private answer(me: PlayerRecord, inviteId: unknown, accept: boolean): void {
    const invite = typeof inviteId === 'string' ? this.invites.get(inviteId) : undefined;
    if (!invite || invite.to !== me.id || invite.accepted) return;
    if (!accept) {
      this.endInvite(invite, 'declined');
      return;
    }
    if (!this.online.get(invite.from)?.size) {
      this.endInvite(invite, 'expired');
      return;
    }
    invite.accepted = true;
    invite.expiresAt = this.now() + ROOM_MS;
    this.sendTo(invite.from, {
      t: 'f.inviteAccepted',
      inviteId: invite.id,
      levelId: invite.levelId,
    });
  }

  private roomOpen(me: PlayerRecord, inviteId: unknown, code: unknown): void {
    const invite = typeof inviteId === 'string' ? this.invites.get(inviteId) : undefined;
    if (!invite || invite.from !== me.id || !invite.accepted) return;
    if (typeof code !== 'string' || !this.roomExists(code)) return;
    this.invites.delete(invite.id);
    this.sendTo(invite.to, { t: 'f.inviteRoom', inviteId: invite.id, code });
  }

  private endInvite(invite: Invite, reason: InviteEnd): void {
    this.invites.delete(invite.id);
    const names = [this.store.get(invite.to)?.name ?? '', this.store.get(invite.from)?.name ?? ''];
    const end = { t: 'f.inviteEnded', inviteId: invite.id, reason } as const;
    this.sendTo(invite.from, { ...end, name: names[0] as string });
    this.sendTo(invite.to, { ...end, name: names[1] as string });
  }

  private deleteData(session: FriendSession, me: PlayerRecord): void {
    for (const i of this.invites.values()) {
      if (i.from === me.id || i.to === me.id) this.endInvite(i, 'removed');
    }
    const others = this.store.delete(me);
    const sessions = this.online.get(me.id);
    this.online.delete(me.id);
    this.lingering.delete(me.id);
    this.inviteLimits.delete(me.id);
    for (const s of sessions ?? [session]) {
      s.player = null;
      s.send({ t: 'f.deleted' });
    }
    for (const other of others) this.push(other.id);
  }

  /** The connection is gone. */
  detach(session: FriendSession): void {
    const me = session.player;
    if (!me) return;
    session.player = null;
    const sessions = this.online.get(me.id);
    sessions?.delete(session);
    if (sessions?.size) {
      this.pushFriendsOf(me);
      return;
    }
    this.online.delete(me.id);
    const status = session.status === 'busy' ? 'busy' : 'online';
    this.lingering.set(me.id, { until: this.now() + OFFLINE_GRACE_MS, status });
    this.store.seen(me);
  }

  /** About once a second: expired requests, people who really left. */
  tick(): void {
    const now = this.now();
    for (const invite of this.invites.values()) {
      if (now >= invite.expiresAt) this.endInvite(invite, 'expired');
    }
    for (const [id, l] of this.lingering) {
      if (now < l.until) continue;
      this.lingering.delete(id);
      this.inviteLimits.delete(id);
      const me = this.store.get(id);
      if (me) this.pushFriendsOf(me);
      for (const invite of this.invites.values()) {
        if (!invite.accepted && (invite.to === id || invite.from === id)) {
          this.endInvite(invite, 'expired');
        }
      }
    }
    if (now >= this.nextForget) {
      this.nextForget = now + DAY_MS;
      this.store.forgetInactive();
    }
  }

  private sendTo(id: string, msg: FriendsServerMsg): void {
    for (const s of this.online.get(id) ?? []) s.send(msg);
  }

  private stateOf(me: PlayerRecord): FriendsServerMsg {
    const entry = (id: string): { id: string; name: string } => ({
      id,
      name: this.store.get(id)?.name ?? '',
    });
    const friends: FriendEntry[] = me.friends.map((id) => ({
      ...entry(id),
      status: this.statusOf(id),
    }));
    return {
      t: 'f.state',
      friends,
      incoming: me.incoming.map(entry),
      outgoing: me.outgoing.map(entry),
    };
  }

  private push(id: string): void {
    const me = this.store.get(id);
    if (me && this.online.get(id)?.size) this.sendTo(id, this.stateOf(me));
  }

  /** A status or name changed: whoever lists this player sees it. */
  private pushFriendsOf(me: PlayerRecord): void {
    for (const id of me.friends) this.push(id);
  }

  private pushAround(me: PlayerRecord, otherId?: unknown): void {
    this.push(me.id);
    for (const id of [...me.friends, ...me.incoming, ...me.outgoing]) this.push(id);
    if (typeof otherId === 'string') this.push(otherId);
  }
}
