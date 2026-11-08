import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanName } from '../../game/profile';
import { normalizeFriendCode } from '../../net/friendsProtocol';

export const MAX_FRIENDS = 100;
export const MAX_REQUESTS = 50;
const SAVE_DELAY_MS = 2000;
/** Someone with no friends, unseen this long, is forgotten. */
const FORGET_AFTER_MS = 365 * 24 * 60 * 60 * 1000;
/** No letters and digits that look alike: friends read these codes to each other. */
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const FILE = 'friends.json';

export interface PlayerRecord {
  id: string;
  tokenHash: string;
  code: string;
  name: string;
  friends: string[];
  /** People who asked this player / this player asked. */
  incoming: string[];
  outgoing: string[];
  lastSeenMs: number;
}

export type AddResult = 'sent' | 'friends' | 'self' | 'unknown' | 'already' | 'full';

function hash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function isPlayer(v: unknown): v is PlayerRecord {
  const p = v as PlayerRecord;
  return (
    typeof p?.id === 'string' &&
    typeof p.tokenHash === 'string' &&
    typeof p.code === 'string' &&
    typeof p.name === 'string' &&
    Array.isArray(p.friends) &&
    Array.isArray(p.incoming) &&
    Array.isArray(p.outgoing) &&
    typeof p.lastSeenMs === 'number'
  );
}

export function cleanPlayerName(raw: unknown): string {
  const name = typeof raw === 'string' ? cleanName(raw) : '';
  return name.length >= 2 ? name : 'Player';
}

/**
 * Players and friendships, the only things the game server keeps (no accounts: a browser
 * holds a random secret, the server its hash). One JSON file in `dir`, written shortly after
 * a change, to a new file first so a crash leaves the old one whole. `dir` null: memory only.
 */
export class IdentityStore {
  private readonly players = new Map<string, PlayerRecord>();
  private readonly byCode = new Map<string, string>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly dir: string | null,
    private readonly now: () => number = Date.now,
  ) {
    this.load();
    this.forgetInactive();
  }

  private load(): void {
    if (!this.dir) return;
    const file = join(this.dir, FILE);
    if (!existsSync(file)) return;
    try {
      const data = JSON.parse(readFileSync(file, 'utf8')) as { players?: unknown };
      if (!Array.isArray(data.players)) throw new Error('no player list');
      for (const p of data.players) {
        if (!isPlayer(p)) continue;
        this.players.set(p.id, p);
        this.byCode.set(p.code, p.id);
      }
    } catch (error) {
      // Never start over on top of it: the broken file stays for a look.
      console.error('friends file unreadable, keeping a copy', error);
      renameSync(file, join(this.dir, `${FILE}.broken-${this.now()}`));
    }
  }

  get size(): number {
    return this.players.size;
  }

  get(id: string): PlayerRecord | undefined {
    return this.players.get(id);
  }

  /** A new identity; the token leaves here once and is never stored. */
  create(rawName: unknown): { player: PlayerRecord; token: string } {
    const token = randomBytes(32).toString('base64url');
    const player: PlayerRecord = {
      id: randomBytes(12).toString('base64url'),
      tokenHash: hash(token),
      code: this.newCode(),
      name: cleanPlayerName(rawName),
      friends: [],
      incoming: [],
      outgoing: [],
      lastSeenMs: this.now(),
    };
    this.players.set(player.id, player);
    this.byCode.set(player.code, player.id);
    this.changed();
    return { player, token };
  }

  private newCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < 8; i++) code += CODE_ALPHABET.charAt(randomInt(CODE_ALPHABET.length));
      code = normalizeFriendCode(code);
      if (!this.byCode.has(code)) return code;
    }
  }

  /** The player, if this really is their secret. */
  authenticate(id: unknown, token: unknown): PlayerRecord | null {
    if (typeof id !== 'string' || typeof token !== 'string') return null;
    const player = this.players.get(id);
    if (!player) return null;
    const given = Buffer.from(hash(token));
    const known = Buffer.from(player.tokenHash);
    return given.length === known.length && timingSafeEqual(given, known) ? player : null;
  }

  rename(player: PlayerRecord, rawName: unknown): void {
    const name = cleanPlayerName(rawName);
    if (name === player.name) return;
    player.name = name;
    this.changed();
  }

  seen(player: PlayerRecord): void {
    player.lastSeenMs = this.now();
    this.changed();
  }

  /** Asks the player with `code`; if they had asked first, you are friends right away. */
  add(from: PlayerRecord, code: unknown): AddResult {
    const id = typeof code === 'string' ? this.byCode.get(normalizeFriendCode(code)) : undefined;
    const to = id === undefined ? undefined : this.players.get(id);
    if (!to) return 'unknown';
    if (to === from) return 'self';
    if (from.friends.includes(to.id)) return 'already';
    if (from.incoming.includes(to.id)) {
      this.connect(from, to);
      return 'friends';
    }
    if (from.outgoing.includes(to.id)) return 'already';
    if (from.friends.length >= MAX_FRIENDS || from.outgoing.length >= MAX_REQUESTS) return 'full';
    if (to.incoming.length >= MAX_REQUESTS) return 'full';
    from.outgoing.push(to.id);
    to.incoming.push(from.id);
    this.changed();
    return 'sent';
  }

  /** Answers a request; false if there is none, or a list is full. */
  respond(player: PlayerRecord, otherId: unknown, accept: boolean): boolean {
    const other = typeof otherId === 'string' ? this.players.get(otherId) : undefined;
    if (!other || !player.incoming.includes(other.id)) return false;
    if (accept) {
      if (player.friends.length >= MAX_FRIENDS || other.friends.length >= MAX_FRIENDS) return false;
      this.connect(player, other);
    } else {
      drop(player.incoming, other.id);
      drop(other.outgoing, player.id);
      this.changed();
    }
    return true;
  }

  private connect(a: PlayerRecord, b: PlayerRecord): void {
    drop(a.incoming, b.id);
    drop(a.outgoing, b.id);
    drop(b.incoming, a.id);
    drop(b.outgoing, a.id);
    a.friends.push(b.id);
    b.friends.push(a.id);
    this.changed();
  }

  /** Ends a friendship or takes back a request, whichever there is. */
  remove(player: PlayerRecord, otherId: unknown): PlayerRecord | null {
    const other = typeof otherId === 'string' ? this.players.get(otherId) : undefined;
    if (!other) return null;
    drop(player.friends, other.id);
    drop(player.outgoing, other.id);
    drop(player.incoming, other.id);
    drop(other.friends, player.id);
    drop(other.outgoing, player.id);
    drop(other.incoming, player.id);
    this.changed();
    return other;
  }

  /** Everything about this player goes; returns those whose lists changed. */
  delete(player: PlayerRecord): PlayerRecord[] {
    const touched = new Set([...player.friends, ...player.incoming, ...player.outgoing]);
    const others: PlayerRecord[] = [];
    for (const id of touched) {
      const other = this.players.get(id);
      if (!other) continue;
      drop(other.friends, player.id);
      drop(other.incoming, player.id);
      drop(other.outgoing, player.id);
      others.push(other);
    }
    this.players.delete(player.id);
    this.byCode.delete(player.code);
    this.changed();
    return others;
  }

  forgetInactive(): void {
    const limit = this.now() - FORGET_AFTER_MS;
    for (const p of [...this.players.values()]) {
      if (p.friends.length === 0 && p.lastSeenMs < limit) this.delete(p);
    }
  }

  private changed(): void {
    if (!this.dir || this.saveTimer) return;
    this.saveTimer = setTimeout(() => this.flush(), SAVE_DELAY_MS);
    this.saveTimer.unref?.();
  }

  /** Writes now, if something waits to be written. */
  flush(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    if (!this.dir || !this.saveTimer) return;
    this.saveTimer = null;
    try {
      mkdirSync(this.dir, { recursive: true });
      const next = join(this.dir, `${FILE}.next`);
      writeFileSync(next, JSON.stringify({ version: 1, players: [...this.players.values()] }));
      renameSync(next, join(this.dir, FILE));
    } catch (error) {
      // A full disk must not stop running matches; the next change tries again.
      console.error('friends file not written', error);
    }
  }
}

function drop(list: string[], id: string): void {
  const i = list.indexOf(id);
  if (i >= 0) list.splice(i, 1);
}
