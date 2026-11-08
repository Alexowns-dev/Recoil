/**
 * RECOIL game server (SPEC M8): Node + ws, authoritative duels in private rooms with a
 * 6-digit code, no accounts. Optionally serves the built game (`--static dist`), so one
 * process can host everything. Start: `npm run server` (dev) or see docs/DEPLOY.md.
 *
 * It faces the public internet: nothing a client sends may end the process, and every
 * resource (connections, rooms, messages, queued data, idle time) has a limit (limits.ts).
 */
import { randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { WebSocketServer, type WebSocket } from 'ws';
import { arenasFor } from '../levels/arenas';
import { levels } from '../levels';
import { botDifficulties, cloneConfig, defaultConfig, TICK_DT, type BotLevel } from '../sim/config';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../net/protocol';
import { RateLimiter } from '../net/validate';
import { IdentityStore } from './friends/identityStore';
import { Presence, type FriendSession } from './friends/presence';
import { ClientLedger, clientIp, DEFAULT_LIMITS, type ServerLimits } from './limits';
import { Room, type Peer } from './room';
import { serveStatic } from './staticFiles';

const MAX_TICKS_PER_LOOP = 5;
const ROOM_LEVEL = 'duel-1';
const MAX_MESSAGE_BYTES = 16 * 1024;
const SERVER_FULL = 'The server is full right now. Please try again in a few minutes.';
const TOO_MANY = 'Too many attempts. Please wait a minute and try again.';

export interface ServerOptions {
  port: number;
  /** Folder with the built game to serve over HTTP, or null for WebSocket only. */
  staticDir: string | null;
  /**
   * Pages that may connect (exact origins like `https://example.com`); null allows any.
   * Browsers always send the page's origin, so this stops other websites using the server.
   */
  allowedOrigins?: string[] | null;
  /** Behind our reverse proxy: take the visitor's address from X-Forwarded-For. */
  trustProxy?: boolean;
  limits?: Partial<ServerLimits>;
  /** Where friendships are kept (survives restarts); null: in memory only. */
  dataDir?: string | null;
}

export interface RunningServer {
  port: number;
  rooms: Map<string, Room>;
  close(): Promise<void>;
}

interface Connection {
  ws: WebSocket;
  alive: boolean;
  openedAtMs: number;
  room: Room | null;
  /** A friends list connection stays without a room. */
  friend: FriendSession | null;
}

function isClientMsg(value: unknown): value is ClientMsg {
  return (
    typeof value === 'object' && value !== null && typeof (value as { t?: unknown }).t === 'string'
  );
}

export function startServer(options: ServerOptions): Promise<RunningServer> {
  const level = levels[ROOM_LEVEL];
  if (!level?.duel) throw new Error(`level ${ROOM_LEVEL} is not a duel level`);
  const limits: Readonly<ServerLimits> = { ...DEFAULT_LIMITS, ...options.limits };
  const trustProxy = options.trustProxy ?? false;
  const rooms = new Map<string, Room>();
  const identities = new IdentityStore(options.dataDir ?? null);
  const presence = new Presence(identities, (code) => rooms.has(code));
  const roomIdleSince = new Map<Room, number>();
  const connections = new Set<Connection>();
  const ledger = new ClientLedger(limits, trustProxy);
  const staticDir = options.staticDir ? resolve(options.staticDir) : null;
  const allowed = options.allowedOrigins ?? null;
  const http = createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    } else if (staticDir) serveStatic(staticDir, req, res);
    else res.writeHead(200, { 'content-type': 'text/plain' }).end('RECOIL game server');
  });
  const wss = new WebSocketServer({
    server: http,
    maxPayload: MAX_MESSAGE_BYTES,
    verifyClient: (info: { origin: string }) => allowed === null || allowed.includes(info.origin),
  });

  const newCode = (): string => {
    for (;;) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      if (!rooms.has(code)) return code;
    }
  };

  const countBotRooms = (): number => {
    let count = 0;
    for (const r of rooms.values()) if (r.botLevel) count++;
    return count;
  };

  const removeRoom = (room: Room): void => {
    if (rooms.get(room.code) === room) rooms.delete(room.code);
    roomIdleSince.delete(room);
  };

  wss.on('connection', (ws: WebSocket, req) => {
    // Bad frames and oversized messages surface here; without a listener they would throw.
    ws.on('error', () => ws.terminate());
    const now = performance.now();
    const ip = clientIp(req, trustProxy);
    if (connections.size >= limits.maxConnections || !ledger.admit(ip, now)) {
      ws.send(JSON.stringify({ t: 'error', message: SERVER_FULL } satisfies ServerMsg));
      ws.close(1013, 'server busy');
      return;
    }
    const conn: Connection = { ws, alive: true, openedAtMs: now, room: null, friend: null };
    connections.add(conn);
    ws.on('pong', () => {
      conn.alive = true;
    });
    let seat = -1;
    const messages = new RateLimiter(limits.messagesPerSecond, limits.messageBurst);
    const peer: Peer = {
      send: (msg: ServerMsg) => {
        if (ws.readyState !== ws.OPEN) return;
        if (ws.bufferedAmount > limits.maxBufferedBytes) ws.terminate();
        else ws.send(JSON.stringify(msg));
      },
      close: (reason) => ws.close(1008, reason),
    };
    const fail = (message: string): void => peer.send({ t: 'error', message });

    const handle = (msg: ClientMsg, nowMs: number): void => {
      const { room } = conn;
      if (msg.t === 'ping') {
        peer.send({ t: 'pong', id: msg.id, serverTick: room?.tick ?? 0 });
      } else if (msg.t === 'inspect' || msg.t === 'create' || msg.t === 'join') {
        if (!ledger.allowRoomRequest(ip, nowMs)) return fail(TOO_MANY);
        if (msg.t === 'inspect') {
          if (msg.v !== PROTOCOL_VERSION) return fail('version mismatch: reload the page');
          const target = rooms.get(String(msg.code));
          if (!target) return fail('no room with that code');
          peer.send({ t: 'roomInfo', levelId: target.level.id });
          return;
        }
        if (room) return fail('already in a room');
        if (msg.v !== PROTOCOL_VERSION) return fail('version mismatch: reload the page');
        const bot = msg.t === 'create' ? msg.bot : undefined;
        if (bot !== undefined && !Object.hasOwn(botDifficulties, bot)) return fail('unknown bot');
        const chosen = msg.t === 'create' ? (msg.levelId ?? ROOM_LEVEL) : ROOM_LEVEL;
        const arena = arenasFor('duel').find((a) => a.level.id === chosen)?.level;
        if (msg.t === 'create' && !arena) return fail('unknown arena');
        if (msg.t === 'create') {
          if (rooms.size >= limits.maxRooms) return fail(SERVER_FULL);
          if (bot !== undefined && countBotRooms() >= limits.maxBotRooms) return fail(SERVER_FULL);
        }
        const target =
          msg.t === 'create'
            ? new Room(
                newCode(),
                arena ?? level,
                cloneConfig(defaultConfig),
                (bot as BotLevel | undefined) ?? null,
                randomInt(1, 2 ** 31),
              )
            : rooms.get(String(msg.code));
        if (!target) return fail('no room with that code');
        const index = target.join(peer);
        if (index === null) return fail('room is full');
        rooms.set(target.code, target);
        conn.room = target;
        seat = index;
      } else if (msg.t === 'input' && room) {
        room.onInput(seat, msg.cmds, nowMs);
      } else if (msg.t === 'rematch' && room) {
        room.rematch(seat);
      }
    };

    ws.on('message', (data) => {
      const nowMs = performance.now();
      if (!messages.allow(nowMs)) {
        ws.close(1008, 'too many messages');
        return;
      }
      let msg: unknown;
      try {
        msg = JSON.parse(String(data));
      } catch {
        fail('bad message');
        return;
      }
      if (!isClientMsg(msg)) {
        fail('bad message');
        return;
      }
      try {
        if (msg.t.startsWith('f.')) {
          conn.friend ??= {
            send: (m) => {
              if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
            },
            close: (reason) => ws.close(1008, reason),
            player: null,
            status: 'menu',
          };
          presence.handle(conn.friend, msg as unknown as Record<string, unknown>, () =>
            ledger.allowRoomRequest(ip, nowMs),
          );
        } else handle(msg, nowMs);
      } catch (error) {
        // A bug must cost this client its connection, not everybody their match.
        console.error('message handling failed', error);
        ws.close(1011, 'server error');
      }
    });

    ws.on('close', () => {
      connections.delete(conn);
      ledger.release(ip, performance.now());
      if (conn.friend) presence.detach(conn.friend);
      const { room } = conn;
      if (!room) return;
      room.leave(seat, peer);
      if (room.playerCount === 0) removeRoom(room);
    });
  });

  // 60 Hz for all rooms, with an accumulator (Node timers are not precise).
  let last = performance.now();
  let acc = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    acc += (now - last) / 1000;
    last = now;
    let ticks = 0;
    while (acc >= TICK_DT && ticks < MAX_TICKS_PER_LOOP) {
      for (const r of rooms.values()) {
        try {
          r.step();
        } catch (error) {
          // A room that breaks ends alone; the other matches keep running.
          console.error(`room ${r.code} failed`, error);
          removeRoom(r);
          r.closeAll('The match ended because of a server error.');
        }
      }
      acc -= TICK_DT;
      ticks++;
    }
    if (ticks === MAX_TICKS_PER_LOOP) acc = 0;
  }, 2);

  const housekeeping = setInterval(
    () => {
      const now = performance.now();
      for (const conn of connections) {
        if (!conn.alive) {
          conn.ws.terminate();
          continue;
        }
        if (
          conn.room === null &&
          !conn.friend &&
          now - conn.openedAtMs > limits.unseatedTimeoutMs
        ) {
          conn.ws.close(1000, 'no room joined');
          continue;
        }
        conn.alive = false;
        conn.ws.ping();
      }
      for (const room of rooms.values()) {
        if (room.isStarted && !room.mode.finished) {
          roomIdleSince.delete(room);
          continue;
        }
        const since = roomIdleSince.get(room);
        if (since === undefined) roomIdleSince.set(room, now);
        else if (now - since > limits.idleRoomTimeoutMs) {
          removeRoom(room);
          room.closeAll('The room closed after a long time without a match.');
        }
      }
      ledger.prune(now);
    },
    Math.min(limits.heartbeatMs, limits.unseatedTimeoutMs, limits.idleRoomTimeoutMs),
  );

  const presenceTimer = setInterval(() => presence.tick(), 1000);

  return new Promise((resolveStart) => {
    http.listen(options.port, () => {
      const address = http.address();
      const port = typeof address === 'object' && address ? address.port : options.port;
      resolveStart({
        port,
        rooms,
        close: () =>
          new Promise((done) => {
            clearInterval(timer);
            clearInterval(housekeeping);
            clearInterval(presenceTimer);
            identities.flush();
            for (const client of wss.clients) client.terminate();
            wss.close();
            http.close(() => done());
          }),
      });
    });
  });
}
