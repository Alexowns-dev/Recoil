import { connect as connectTcp } from 'node:net';
import { performance } from 'node:perf_hooks';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { PROTOCOL_VERSION, type ServerMsg } from '../net/protocol';
import { ClientLedger, DEFAULT_LIMITS, ipKey } from './limits';
import { startServer, type RunningServer, type ServerOptions } from './server';

let server: RunningServer | null = null;
const open: WebSocket[] = [];

afterEach(async () => {
  for (const ws of open.splice(0)) ws.terminate();
  await server?.close();
  server = null;
});

async function start(options: Partial<ServerOptions> = {}): Promise<RunningServer> {
  server = await startServer({ port: 0, staticDir: null, ...options });
  return server;
}

interface Client {
  ws: WebSocket;
  inbox: ServerMsg[];
  closed: Promise<number>;
}

function connect(port: number, headers: Record<string, string> = {}): Promise<Client> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers });
    open.push(ws);
    const inbox: ServerMsg[] = [];
    ws.on('message', (data) => inbox.push(JSON.parse(String(data)) as ServerMsg));
    const closed = new Promise<number>((done) => ws.on('close', (code) => done(code)));
    ws.on('open', () => resolve({ ws, inbox, closed }));
    ws.on('error', reject);
  });
}

async function until(check: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = performance.now();
  while (!check()) {
    if (performance.now() - start > timeoutMs) throw new Error('timed out');
    await new Promise((done) => setTimeout(done, 5));
  }
}

const create = (c: Client, extra: object = {}): void =>
  c.ws.send(JSON.stringify({ t: 'create', v: PROTOCOL_VERSION, ...extra }));
const lastError = (c: Client): string | undefined => {
  const last = c.inbox.at(-1);
  return last?.t === 'error' ? last.message : undefined;
};

/** The server still answers: the check after every attack. */
async function expectAlive(port: number): Promise<void> {
  const c = await connect(port);
  c.ws.send(JSON.stringify({ t: 'ping', id: 7 }));
  await until(() => c.inbox.some((m) => m.t === 'pong'));
}

function rawHttp(port: number, request: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connectTcp(port, '127.0.0.1');
    let text = '';
    socket.on('data', (d) => (text += String(d)));
    socket.on('end', () => resolve(text));
    socket.on('error', reject);
    socket.write(request);
  });
}

describe('server survives hostile clients', () => {
  it.each([
    'null',
    '0',
    '"x"',
    '[]',
    'not json',
    '{}',
    '{"t":5}',
    '{"t":"input"}',
    '{"t":"input","cmds":{"length":1e9}}',
    '{"t":"join","v":"x","code":{}}',
    '{"t":"create","v":0,"bot":{"a":1}}',
    '{"t":"nonsense"}',
  ])('message %s', async (message) => {
    const s = await start();
    const c = await connect(s.port);
    c.ws.send(message);
    await new Promise((done) => setTimeout(done, 20));
    await expectAlive(s.port);
  });

  it('survives malformed input fields inside a room', async () => {
    const s = await start();
    const c = await connect(s.port);
    create(c, { bot: 'easy' });
    await until(() => s.rooms.size === 1);
    for (const m of [
      '{"t":"input","cmds":null}',
      '{"t":"input","cmds":[null,[],{"0":1},[1,2,3]]}',
      '{"t":"loadout","weapon":{}}',
      '{"t":"rematch","x":[]}',
      '{"t":"create","v":0}',
    ])
      c.ws.send(m);
    await new Promise((done) => setTimeout(done, 40));
    await expectAlive(s.port);
    expect(s.rooms.size).toBe(1);
  });

  it('survives an oversized message and an invalid frame', async () => {
    const s = await start();
    const big = await connect(s.port);
    big.ws.send('x'.repeat(32 * 1024));
    await big.closed;
    const bad = await connect(s.port);
    // A frame with reserved bits set: not valid WebSocket.
    (bad.ws as unknown as { _socket: { write(b: Buffer): void } })._socket.write(
      Buffer.from([0xff, 0xff, 0xff, 0xff]),
    );
    await bad.closed;
    await expectAlive(s.port);
  });

  it('answers a malformed URL with 400 and never leaves the static folder', async () => {
    const s = await start({ staticDir: 'src/assets' });
    expect(await rawHttp(s.port, 'GET /%E0%A4 HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n')) //
      .toMatch(/^HTTP\/1\.1 400/);
    for (const path of ['/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json'])
      expect(
        await rawHttp(s.port, `GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`),
      ).toMatch(/^HTTP\/1\.1 404/);
    expect(await rawHttp(s.port, 'POST / HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n')) //
      .toMatch(/^HTTP\/1\.1 405/);
    await expectAlive(s.port);
  });
});

describe('server limits', () => {
  it('ends a room that throws, and keeps the others running', async () => {
    const s = await start();
    const a = await connect(s.port);
    const b = await connect(s.port);
    create(a, { bot: 'easy' });
    create(b, { bot: 'easy' });
    await until(() => s.rooms.size === 2 && a.inbox.length > 0);
    const broken = [...s.rooms.values()].find((r) => r.code === codeOf(a));
    const realError = console.error;
    console.error = (): void => undefined;
    broken!.step = (): void => {
      throw new Error('bug');
    };
    await a.closed;
    console.error = realError;
    expect(s.rooms.size).toBe(1);
    expect(a.inbox.some((m) => m.t === 'error')).toBe(true);
    const tick = [...s.rooms.values()][0]!.tick;
    await until(() => [...s.rooms.values()][0]!.tick > tick);
  });

  it('caps rooms and bot rooms with a readable message', async () => {
    const s = await start({ limits: { maxRooms: 2, maxBotRooms: 1 } });
    const a = await connect(s.port);
    const b = await connect(s.port);
    const c = await connect(s.port);
    create(a, { bot: 'easy' });
    await until(() => s.rooms.size === 1);
    create(b, { bot: 'easy' });
    await until(() => b.inbox.length > 0);
    expect(lastError(b)).toMatch(/full/);
    create(b);
    await until(() => s.rooms.size === 2);
    create(c);
    await until(() => c.inbox.length > 0);
    expect(lastError(c)).toMatch(/full/);
  });

  it('caps connections per visitor behind the proxy, and frees them on close', async () => {
    const s = await start({ trustProxy: true, limits: { maxConnectionsPerIp: 2 } });
    const headers = { 'x-forwarded-for': '203.0.113.9' };
    const a = await connect(s.port, headers);
    await connect(s.port, headers);
    const refused = await connect(s.port, headers);
    expect(await refused.closed).toBe(1013);
    expect(lastError(refused)).toMatch(/full/);
    // Someone else is not affected.
    await connect(s.port, { 'x-forwarded-for': '203.0.113.10' });
    a.ws.close();
    await a.closed;
    await new Promise((done) => setTimeout(done, 20));
    await connect(s.port, headers);
  });

  it('only believes the proxy header when told to, and only its last entry', async () => {
    const s = await start({ trustProxy: true, limits: { maxConnectionsPerIp: 1 } });
    await connect(s.port, { 'x-forwarded-for': '198.51.100.1, 203.0.113.9' });
    const sameVisitor = await connect(s.port, { 'x-forwarded-for': '198.51.100.2, 203.0.113.9' });
    expect(await sameVisitor.closed).toBe(1013);
  });

  it('slows room requests per visitor (code guessing)', async () => {
    const s = await start({ trustProxy: true, limits: { roomRequestsPerMinute: 3 } });
    const c = await connect(s.port, { 'x-forwarded-for': '203.0.113.9' });
    for (let i = 0; i < 4; i++)
      c.ws.send(JSON.stringify({ t: 'inspect', v: PROTOCOL_VERSION, code: `00000${i}` }));
    await until(() => c.inbox.length === 4);
    expect(lastError(c)).toMatch(/Too many/);
  });

  it('closes a client flooding messages, also empty input batches', async () => {
    const s = await start({ limits: { messagesPerSecond: 10, messageBurst: 20 } });
    const c = await connect(s.port);
    for (let i = 0; i < 100; i++) c.ws.send('{"t":"input","cmds":[]}');
    expect(await c.closed).toBe(1008);
    await expectAlive(s.port);
  });

  it('closes connections that never join and rooms that sit idle', async () => {
    const s = await start({
      limits: { unseatedTimeoutMs: 40, idleRoomTimeoutMs: 60, heartbeatMs: 10_000 },
    });
    const idle = await connect(s.port);
    await idle.closed;
    const waiting = await connect(s.port);
    create(waiting);
    await until(() => s.rooms.size === 1);
    await waiting.closed;
    expect(s.rooms.size).toBe(0);
    expect(waiting.inbox.some((m) => m.t === 'error')).toBe(true);
  });

  it('drops a connection that stops answering pings', async () => {
    const s = await start({ limits: { heartbeatMs: 30 } });
    const c = await connect(s.port);
    create(c, { bot: 'easy' });
    await until(() => s.rooms.size === 1);
    // A dead peer: the socket stays open but nothing comes back, also no pongs.
    (c.ws as unknown as { _socket: { pause(): void } })._socket.pause();
    await until(() => s.rooms.size === 0);
  });

  it('a late close of a kicked client does not remove who took its seat', async () => {
    const s = await start();
    const host = await connect(s.port);
    create(host);
    await until(() => s.rooms.size === 1);
    const room = [...s.rooms.values()][0]!;
    const other = { send: (): void => undefined, close: (): void => undefined };
    room.leave(0, other);
    expect(room.playerCount).toBe(1);
  });
});

function codeOf(c: Client): string {
  const welcome = c.inbox.find((m) => m.t === 'welcome');
  if (welcome?.t !== 'welcome') throw new Error('no welcome');
  return welcome.code;
}

describe('addresses', () => {
  it('normalizes IPv4, mapped IPv4 and IPv6 by /64', () => {
    expect(ipKey('203.0.113.9')).toBe('203.0.113.9');
    expect(ipKey('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(ipKey('::1')).toBe('::1');
    expect(ipKey('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(ipKey('2001:db8:1:2:bbbb:cccc:dddd:eeee')).toBe('2001:db8:1:2::/64');
    expect(ipKey('2001:DB8:0:0::9%eth0')).toBe('2001:db8:0:0::/64');
    expect(ipKey('unknown')).toBe('unknown');
  });

  it('exempts only local connections, and only without a proxy', () => {
    const direct = new ClientLedger({ ...DEFAULT_LIMITS, maxConnectionsPerIp: 1 }, false);
    expect(direct.admit('127.0.0.1', 0) && direct.admit('127.0.0.1', 0)).toBe(true);
    expect(direct.admit('203.0.113.9', 0)).toBe(true);
    expect(direct.admit('203.0.113.9', 0)).toBe(false);
    const proxied = new ClientLedger({ ...DEFAULT_LIMITS, maxConnectionsPerIp: 1 }, true);
    expect(proxied.admit('127.0.0.1', 0)).toBe(true);
    expect(proxied.admit('127.0.0.1', 0)).toBe(false);
  });

  it('forgets idle addresses but keeps connected ones', () => {
    const ledger = new ClientLedger(DEFAULT_LIMITS, true);
    ledger.admit('203.0.113.9', 0);
    ledger.admit('203.0.113.10', 0);
    ledger.release('203.0.113.10', 0);
    ledger.prune(10 * 60_000);
    expect(ledger.size).toBe(1);
  });
});
