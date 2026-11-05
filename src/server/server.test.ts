import { performance } from 'node:perf_hooks';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { Bot } from '../bot/bot';
import { duel1 } from '../levels/duel1';
import { botDifficulties } from '../sim/config';
import { createInputCmd } from '../sim/input';
import type { EntityState } from '../sim/types';
import { NetClient } from '../net/client/netClient';
import { PROTOCOL_VERSION, type ServerMsg } from '../net/protocol';
import { startServer, type RunningServer } from './server';

let server: RunningServer | null = null;

afterEach(async () => {
  await server?.close();
  server = null;
});

function connect(port: number): Promise<{ ws: WebSocket; client: NetClient }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const client = new NetClient(
      (msg) => ws.send(JSON.stringify(msg)),
      () => performance.now(),
    );
    ws.on('message', (data) => client.receive(JSON.parse(String(data)) as ServerMsg));
    ws.on('open', () => resolve({ ws, client }));
    ws.on('error', reject);
  });
}

function until(check: () => boolean, timeoutMs = 3000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const timer = setInterval(() => {
      if (check()) {
        clearInterval(timer);
        resolve();
      } else if (performance.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error('timed out'));
      }
    }, 5);
  });
}

describe('game server (integration over real WebSockets)', () => {
  it('creates every arena, discovers its map without taking a seat, and rejects practice maps', async () => {
    server = await startServer({ port: 0, staticDir: null });
    const request = (ws: WebSocket, msg: object): Promise<ServerMsg> =>
      new Promise((resolve) => {
        const read = (data: WebSocket.RawData): void => {
          const reply = JSON.parse(String(data)) as ServerMsg;
          if (reply.t !== 'welcome' && reply.t !== 'roomInfo' && reply.t !== 'error') return;
          ws.off('message', read);
          resolve(reply);
        };
        ws.on('message', read);
        ws.send(JSON.stringify(msg));
      });
    for (const id of [
      'duel-1',
      'duel-2',
      'duel-3',
      'foundry',
      'freighter',
      'hollow-farm',
      'skyline-hotel',
    ]) {
      const host = await connect(server.port);
      const welcome = await request(host.ws, { t: 'create', v: PROTOCOL_VERSION, levelId: id });
      expect(welcome).toMatchObject({ t: 'welcome', levelId: id });
      if (welcome.t !== 'welcome') throw new Error('missing welcome');
      const guest = await connect(server.port);
      expect(
        await request(guest.ws, { t: 'inspect', v: PROTOCOL_VERSION, code: welcome.code }),
      ).toEqual({ t: 'roomInfo', levelId: id });
      expect(server.rooms.get(welcome.code)!.playerCount).toBe(1);
      expect(
        await request(guest.ws, { t: 'join', v: PROTOCOL_VERSION, code: welcome.code }),
      ).toMatchObject({ t: 'welcome', levelId: id, you: 1 });
      host.ws.close();
      guest.ws.close();
    }
    const invalid = await connect(server.port);
    expect(
      await request(invalid.ws, { t: 'create', v: PROTOCOL_VERSION, levelId: 'course-1' }),
    ).toMatchObject({ t: 'error', message: 'unknown arena' });
    invalid.ws.close();
  });
  it('runs a duel between two bot-driven clients', async () => {
    server = await startServer({ port: 0, staticDir: null });
    const a = await connect(server.port);
    const b = await connect(server.port);
    a.client.create();
    await until(() => a.client.code !== '');
    b.client.join(a.client.code);
    await until(() => a.client.started && b.client.started);
    const room = server.rooms.get(a.client.code)!;

    const clients = [a.client, b.client];
    const bots = [0, 1].map((i) => new Bot(duel1.duel!, botDifficulties.medium, 40 + i));
    const cmds = [createInputCmd(), createInputCmd()];
    let frames = 0;
    await new Promise<void>((done) => {
      const timer = setInterval(() => {
        clients.forEach((c, i) => {
          if (frames % 30 === 0) c.ping();
          for (let k = c.ticksDue(); k > 0; k--) {
            const me = room.session.world.entities[i] as EntityState;
            if (me.alive) Object.assign(cmds[i]!, bots[i]!.think(room.session.world, i, 1 - i));
            c.predict(cmds[i]!);
          }
          c.flush();
          c.update(1 / 60);
        });
        if (++frames >= 240) {
          clearInterval(timer);
          done();
        }
      }, 16);
    });

    expect(room.tick).toBeGreaterThan(150);
    for (const [i, c] of clients.entries()) {
      // Same score as the server (the last snapshot is at most a few ms old here).
      expect(Math.abs(c.scores[0] - room.mode.scores[c.you as 0 | 1])).toBeLessThanOrEqual(1);
      expect(Math.abs(c.scores[1] - room.mode.scores[(1 - c.you) as 0 | 1])).toBeLessThanOrEqual(1);
      // Every correction has a known cause.
      expect(c.corrections.filter((x) => x.cause === 'other')).toEqual([]);
      // The predicted own position is close to the server's (it runs a little ahead).
      const own = c.world.entities[0]!; // locally the player is always entity 0
      const truth = room.session.world.entities[i]!;
      if (own.alive && truth.alive) {
        expect(Math.hypot(own.pos.x - truth.pos.x, own.pos.z - truth.pos.z)).toBeLessThan(3);
      }
    }
    a.ws.close();
    b.ws.close();
  }, 20_000);

  it('refuses unknown codes and old clients', async () => {
    server = await startServer({ port: 0, staticDir: null });
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}`);
    const inbox: ServerMsg[] = [];
    ws.on('message', (d) => inbox.push(JSON.parse(String(d)) as ServerMsg));
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ t: 'join', v: PROTOCOL_VERSION, code: '999999' }));
    ws.send(JSON.stringify({ t: 'create', v: PROTOCOL_VERSION + 1 }));
    ws.send('not json');
    await until(() => inbox.length >= 3);
    expect(inbox.map((m) => (m.t === 'error' ? m.message : m.t))).toEqual([
      'no room with that code',
      'version mismatch: reload the page',
      'bad message',
    ]);
    ws.close();
  });

  it('only lets allowed websites connect and answers /health', async () => {
    server = await startServer({
      port: 0,
      staticDir: null,
      allowedOrigins: ['https://kickflip.example'],
    });
    const url = `ws://127.0.0.1:${server.port}`;
    const outcome = (origin: string): Promise<string> =>
      new Promise((resolve) => {
        const ws = new WebSocket(url, { origin });
        ws.on('open', () => {
          ws.close();
          resolve('open');
        });
        ws.on('error', () => resolve('refused'));
      });
    expect(await outcome('https://kickflip.example')).toBe('open');
    expect(await outcome('https://other.example')).toBe('refused');

    const health = await fetch(`http://127.0.0.1:${server.port}/health`);
    expect(await health.json()).toEqual({ ok: true, rooms: 0 });
  });
});
