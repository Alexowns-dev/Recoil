/**
 * The friends list's messages, on a connection of its own next to a match's. Its own version:
 * a change here never throws anyone out of a duel. All types start with `f.`.
 */
export const FRIENDS_VERSION = 1;

/** Waiting in the menu, playing something, or gone. */
export type FriendStatus = 'online' | 'busy' | 'offline';
/** What a client says about itself: the menu takes duel requests, a match does not. */
export type OwnStatus = 'menu' | 'busy';

export interface FriendEntry {
  id: string;
  name: string;
  status: FriendStatus;
}

export interface RequestEntry {
  id: string;
  name: string;
}

export type InviteEnd = 'declined' | 'expired' | 'cancelled' | 'busy' | 'removed';

export type FriendsClientMsg =
  | { t: 'f.hello'; v: number; id?: string; token?: string; name: string; status: OwnStatus }
  | { t: 'f.status'; status: OwnStatus }
  | { t: 'f.name'; name: string }
  | { t: 'f.add'; code: string }
  | { t: 'f.respond'; id: string; accept: boolean }
  /** Removes a friend, or takes back a request. */
  | { t: 'f.remove'; id: string }
  | { t: 'f.invite'; to: string; levelId: string }
  | { t: 'f.inviteCancel' }
  | { t: 'f.inviteAnswer'; inviteId: string; accept: boolean }
  /** The inviter's room is open: its code goes to the friend. */
  | { t: 'f.inviteRoom'; inviteId: string; code: string }
  | { t: 'f.delete' };

export type FriendsServerMsg =
  /** `token` only for a new identity: the server keeps nothing but its hash. */
  | { t: 'f.identity'; id: string; code: string; token?: string }
  | { t: 'f.state'; friends: FriendEntry[]; incoming: RequestEntry[]; outgoing: RequestEntry[] }
  | { t: 'f.notice'; ok: boolean; message: string }
  | { t: 'f.inviteIn'; inviteId: string; name: string; levelId: string; ms: number }
  | { t: 'f.inviteOut'; inviteId: string; name: string; levelId: string; ms: number }
  /** To the inviter: open the room. */
  | { t: 'f.inviteAccepted'; inviteId: string; levelId: string }
  /** To the friend: the room is open. */
  | { t: 'f.inviteRoom'; inviteId: string; code: string }
  | { t: 'f.inviteEnded'; inviteId: string; reason: InviteEnd; name: string }
  | { t: 'f.deleted' };

/** Upper case, without what people type around a code: `7k2m 9pqx` -> `7K2M-9PQX`. */
export function normalizeFriendCode(raw: string): string {
  const plain = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return plain.length === 8 ? `${plain.slice(0, 4)}-${plain.slice(4)}` : plain;
}
