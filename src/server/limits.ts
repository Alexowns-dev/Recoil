import type { IncomingMessage } from 'node:http';
import { isIPv4, isIPv6 } from 'node:net';
import { RateLimiter } from '../net/validate';

/** What one public server accepts. Every limit answers with a message, never a crash. */
export interface ServerLimits {
  maxConnections: number;
  maxConnectionsPerIp: number;
  maxRooms: number;
  /** Bot rooms cost more CPU than rooms of two people (the server runs the bot). */
  maxBotRooms: number;
  /** create, join and inspect per address: also what makes guessing room codes slow. */
  roomRequestsPerMinute: number;
  messagesPerSecond: number;
  messageBurst: number;
  /** A connection that never takes a seat is closed after this. */
  unseatedTimeoutMs: number;
  /** A room waiting for a player or sitting on a finished round is closed after this. */
  idleRoomTimeoutMs: number;
  /** Ping interval; a connection that missed one whole interval is dropped. */
  heartbeatMs: number;
  /** A client that reads slower than this much queued data is dropped. */
  maxBufferedBytes: number;
}

export const DEFAULT_LIMITS: Readonly<ServerLimits> = {
  maxConnections: 400,
  maxConnectionsPerIp: 12,
  maxRooms: 100,
  maxBotRooms: 30,
  roomRequestsPerMinute: 30,
  messagesPerSecond: 200,
  messageBurst: 400,
  unseatedTimeoutMs: 60_000,
  idleRoomTimeoutMs: 15 * 60_000,
  heartbeatMs: 15_000,
  maxBufferedBytes: 1024 * 1024,
};

/** One entry per address; IPv6 by /64, because one household owns a whole /64. */
export function ipKey(raw: string): string {
  const ip = raw.split('%')[0] as string;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1] as string;
  if (isIPv4(ip) || !isIPv6(ip) || ip === '::1') return ip;
  const [head = '', tail = ''] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const missing = new Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0');
  const prefix = [...left, ...missing, ...right].slice(0, 4);
  return `${prefix.map((part) => parseInt(part, 16).toString(16)).join(':')}::/64`;
}

/**
 * The visitor's address. Behind our reverse proxy the last X-Forwarded-For entry is the one
 * the proxy itself saw; only then may the header count, anyone can send it to an open port.
 */
export function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  const forwarded = req.headers['x-forwarded-for'];
  const header = Array.isArray(forwarded) ? forwarded.join(',') : forwarded;
  const last = header?.split(',').at(-1)?.trim();
  return ipKey((trustProxy && last) || req.socket.remoteAddress || 'unknown');
}

interface Entry {
  connections: number;
  roomRequests: RateLimiter;
  lastSeenMs: number;
}

/** Per-address bookkeeping. Without a proxy, local connections are exempt (development). */
export class ClientLedger {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly limits: Readonly<ServerLimits>,
    private readonly trustProxy: boolean,
  ) {}

  private exempt(ip: string): boolean {
    return !this.trustProxy && (ip === '127.0.0.1' || ip === '::1');
  }

  private entry(ip: string, nowMs: number): Entry {
    let e = this.entries.get(ip);
    if (!e) {
      const perMinute = this.limits.roomRequestsPerMinute;
      e = {
        connections: 0,
        roomRequests: new RateLimiter(perMinute / 60, perMinute),
        lastSeenMs: nowMs,
      };
      this.entries.set(ip, e);
    }
    e.lastSeenMs = nowMs;
    return e;
  }

  /** Counts the connection in, or returns false when this address already has too many. */
  admit(ip: string, nowMs: number): boolean {
    if (this.exempt(ip)) return true;
    const e = this.entry(ip, nowMs);
    if (e.connections >= this.limits.maxConnectionsPerIp) return false;
    e.connections++;
    return true;
  }

  release(ip: string, nowMs: number): void {
    if (this.exempt(ip)) return;
    const e = this.entry(ip, nowMs);
    e.connections = Math.max(0, e.connections - 1);
  }

  allowRoomRequest(ip: string, nowMs: number): boolean {
    return this.exempt(ip) || this.entry(ip, nowMs).roomRequests.allow(nowMs);
  }

  /** Forgets addresses without connections once their request budget has refilled. */
  prune(nowMs: number): void {
    for (const [ip, e] of this.entries) {
      if (e.connections === 0 && nowMs - e.lastSeenMs > 2 * 60_000) this.entries.delete(ip);
    }
  }

  get size(): number {
    return this.entries.size;
  }
}
