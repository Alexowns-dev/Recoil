/**
 * RECOIL game server (SPEC M8): Node + ws, authoritative duels in private rooms with a
 * 6-digit code, no accounts. Optionally serves the built game (`--static dist`), so one
 * process can host everything. Start: `npm run server` (dev) or see docs/DEPLOY.md.
 */
import { randomInt } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { WebSocketServer, type WebSocket } from 'ws';
import { arenasFor } from '../levels/arenas';
import { levels } from '../levels';
import { botDifficulties, cloneConfig, defaultConfig, TICK_DT, type BotLevel } from '../sim/config';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../net/protocol';
import { Room, type Peer } from './room';

const MAX_TICKS_PER_LOOP = 5;
const ROOM_LEVEL = 'duel-1';
const MAX_MESSAGE_BYTES = 16 * 1024;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.map': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

export interface ServerOptions {
  port: number;
  /** Folder with the built game to serve over HTTP, or null for WebSocket only. */
  staticDir: string | null;
  /**
   * Pages that may connect (exact origins like `https://example.com`); null allows any.
   * Browsers always send the page's origin, so this stops other websites using the server.
   */
  allowedOrigins?: string[] | null;
}

export interface RunningServer {
  port: number;
  rooms: Map<string, Room>;
  close(): Promise<void>;
}

function serveStatic(dir: string, req: IncomingMessage, res: ServerResponse): void {
  const path = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/');
  const file = normalize(join(dir, path.endsWith('/') ? `${path}index.html` : path));
  if (!file.startsWith(resolve(dir)) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
}

export function startServer(options: ServerOptions): Promise<RunningServer> {
  const level = levels[ROOM_LEVEL];
  if (!level?.duel) throw new Error(`level ${ROOM_LEVEL} is not a duel level`);
  const rooms = new Map<string, Room>();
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

  wss.on('connection', (ws: WebSocket) => {
    let room: Room | null = null;
    let seat = -1;
    const peer: Peer = {
      send: (msg: ServerMsg) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
      },
      close: (reason) => ws.close(1008, reason),
    };
    const fail = (message: string): void => peer.send({ t: 'error', message });

    ws.on('message', (data) => {
      let msg: ClientMsg;
      try {
        msg = JSON.parse(String(data)) as ClientMsg;
      } catch {
        fail('bad message');
        return;
      }
      if (msg.t === 'ping') {
        peer.send({ t: 'pong', id: msg.id, serverTick: room?.tick ?? 0 });
      } else if (msg.t === 'inspect') {
        if (msg.v !== PROTOCOL_VERSION) return fail('version mismatch: reload the page');
        const target = rooms.get(String(msg.code));
        if (!target) return fail('no room with that code');
        peer.send({ t: 'roomInfo', levelId: target.level.id });
      } else if (msg.t === 'create' || msg.t === 'join') {
        if (room) return fail('already in a room');
        if (msg.v !== PROTOCOL_VERSION) return fail('version mismatch: reload the page');
        const bot = msg.t === 'create' ? msg.bot : undefined;
        if (bot !== undefined && !Object.hasOwn(botDifficulties, bot)) return fail('unknown bot');
        const chosen = msg.t === 'create' ? (msg.levelId ?? ROOM_LEVEL) : ROOM_LEVEL;
        const arena = arenasFor('duel').find((a) => a.level.id === chosen)?.level;
        if (msg.t === 'create' && !arena) return fail('unknown arena');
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
        room = target;
        seat = index;
      } else if (msg.t === 'input' && room) {
        room.onInput(seat, msg.cmds, performance.now());
      } else if (msg.t === 'rematch' && room) {
        room.rematch(seat);
      } else if (msg.t === 'loadout' && room) {
        room.setLoadout(seat, msg.weapon);
      }
    });

    ws.on('close', () => {
      if (!room) return;
      room.leave(seat);
      if (room.playerCount === 0) rooms.delete(room.code);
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
      for (const r of rooms.values()) r.step();
      acc -= TICK_DT;
      ticks++;
    }
    if (ticks === MAX_TICKS_PER_LOOP) acc = 0;
  }, 2);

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
            for (const client of wss.clients) client.terminate();
            wss.close();
            http.close(() => done());
          }),
      });
    });
  });
}
