import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import {
  FRIENDS_VERSION,
  normalizeFriendCode,
  type FriendsServerMsg,
} from '../net/friendsProtocol';
import { IdentityStore } from './friends/identityStore';
import { startServer, type RunningServer } from './server';

const dirs: string[] = [];
const tempDir = (): string => {
  const d = mkdtempSync(join(tmpdir(), 'recoil-friends-'));
  dirs.push(d);
  return d;
};

let server: RunningServer | null = null;
const open: WebSocket[] = [];

afterEach(async () => {
  for (const ws of open.splice(0)) ws.terminate();
  await server?.close();
  server = null;
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function until(check: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = performance.now();
  while (!check()) {
    if (performance.now() - start > timeoutMs) throw new Error('timed out');
    await new Promise((done) => setTimeout(done, 5));
  }
}

class Friend {
  ws!: WebSocket;
  inbox: FriendsServerMsg[] = [];
  id = '';
  code = '';
  token = '';

  static async join(name: string, keep?: { id: string; token: string }): Promise<Friend> {
    const f = new Friend();
    await f.connect(name, keep);
    return f;
  }

  async connect(name: string, keep?: { id: string; token: string }): Promise<void> {
    this.ws = new WebSocket(`ws://127.0.0.1:${server!.port}`);
    open.push(this.ws);
    this.ws.on('message', (d) => {
      const m = JSON.parse(String(d)) as FriendsServerMsg;
      this.inbox.push(m);
      if (m.t === 'f.identity') {
        this.id = m.id;
        this.code = m.code;
        if (m.token) this.token = m.token;
      }
    });
    await new Promise((done) => this.ws.on('open', done));
    this.send({ t: 'f.hello', v: FRIENDS_VERSION, name, status: 'menu', ...keep });
    await until(() => this.id !== '');
  }

  send(msg: object): void {
    this.ws.send(JSON.stringify(msg));
  }

  last<T extends FriendsServerMsg['t']>(t: T): Extract<FriendsServerMsg, { t: T }> | undefined {
    return this.inbox.filter((m) => m.t === t).at(-1) as
      Extract<FriendsServerMsg, { t: T }> | undefined;
  }

  statusOf(id: string): string | undefined {
    return this.last('f.state')?.friends.find((f) => f.id === id)?.status;
  }

  async wait<T extends FriendsServerMsg['t']>(t: T): Promise<Extract<FriendsServerMsg, { t: T }>> {
    await until(() => this.last(t) !== undefined);
    return this.last(t) as Extract<FriendsServerMsg, { t: T }>;
  }
}

async function friends(): Promise<[Friend, Friend]> {
  const a = await Friend.join('Alex');
  const b = await Friend.join('Bo');
  a.send({ t: 'f.add', code: b.code });
  await until(() => b.last('f.state')?.incoming.length === 1);
  b.send({ t: 'f.respond', id: a.id, accept: true });
  await until(() => a.last('f.state')?.friends.length === 1);
  return [a, b];
}

describe('identity store', () => {
  it('keeps no token, only its hash, and proves it', () => {
    const store = new IdentityStore(null);
    const { player, token } = store.create('Alex');
    expect(JSON.stringify(player)).not.toContain(token);
    expect(store.authenticate(player.id, token)).toBe(player);
    expect(store.authenticate(player.id, 'wrong')).toBeNull();
    expect(store.authenticate('nobody', token)).toBeNull();
    expect(store.authenticate({}, [])).toBeNull();
  });

  it('survives a restart, written atomically and without secrets in the clear', () => {
    const dir = tempDir();
    const first = new IdentityStore(dir);
    const { player, token } = first.create('Alex');
    const other = first.create('Bo').player;
    first.add(player, other.code);
    first.flush();
    expect(readFileSync(join(dir, 'friends.json'), 'utf8')).not.toContain(token);
    const second = new IdentityStore(dir);
    expect(second.authenticate(player.id, token)?.outgoing).toEqual([other.id]);
    expect(second.get(other.id)?.incoming).toEqual([player.id]);
  });

  it('a broken file stays for a look and the server still starts', () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'friends.json'), '{ not json');
    const realError = console.error;
    console.error = (): void => undefined;
    const store = new IdentityStore(dir);
    console.error = realError;
    expect(store.size).toBe(0);
    expect(readdirSync(dir).some((f) => f.includes('broken'))).toBe(true);
  });

  it('forgets a friendless player after a year, never someone with friends', () => {
    let now = 1000;
    const store = new IdentityStore(null, () => now);
    const lonely = store.create('Lonely').player;
    const a = store.create('Alex').player;
    const b = store.create('Bo').player;
    store.add(a, b.code);
    store.respond(b, a.id, true);
    now += 366 * 24 * 60 * 60 * 1000;
    store.forgetInactive();
    expect(store.get(lonely.id)).toBeUndefined();
    expect(store.get(a.id)).toBeDefined();
  });

  it('adding each other makes friends; names are cleaned; own code refused', () => {
    const store = new IdentityStore(null);
    const a = store.create('<b>Alex</b>').player;
    const b = store.create('x').player;
    expect(a.name).toBe('bAlexb');
    expect(b.name).toBe('Player');
    expect(store.add(a, a.code)).toBe('self');
    expect(store.add(a, 'ZZZZ-ZZZZ')).toBe('unknown');
    expect(store.add(a, b.code.toLowerCase().replace('-', ' '))).toBe('sent');
    expect(store.add(a, b.code)).toBe('already');
    expect(store.add(b, a.code)).toBe('friends');
    expect(a.friends).toEqual([b.id]);
    expect(b.incoming).toEqual([]);
  });

  it('normalizes what people type', () => {
    expect(normalizeFriendCode(' 7k2m 9pqx ')).toBe('7K2M-9PQX');
    expect(normalizeFriendCode('7K2M-9PQX')).toBe('7K2M-9PQX');
  });
});

describe('friends over real WebSockets', () => {
  it('a request needs an answer, then both see each other online', async () => {
    server = await startServer({ port: 0, staticDir: null });
    const a = await Friend.join('Alex');
    const b = await Friend.join('Bo');
    a.send({ t: 'f.add', code: b.code });
    await until(() => b.last('f.state')?.incoming[0]?.name === 'Alex');
    expect(a.last('f.state')?.friends).toEqual([]);
    expect(a.statusOf(b.id)).toBeUndefined();
    b.send({ t: 'f.respond', id: a.id, accept: true });
    await until(() => a.statusOf(b.id) === 'online');
    await until(() => b.statusOf(a.id) === 'online');
  });

  it('status follows: busy in a match, offline only after a moment', async () => {
    server = await startServer({ port: 0, staticDir: null });
    const [a, b] = await friends();
    b.send({ t: 'f.status', status: 'busy' });
    await until(() => a.statusOf(b.id) === 'busy');
    b.send({ t: 'f.status', status: 'menu' });
    await until(() => a.statusOf(b.id) === 'online');
    b.ws.terminate();
    await new Promise((done) => setTimeout(done, 500));
    expect(a.statusOf(b.id)).toBe('online'); // a page change is not leaving
    await until(() => a.statusOf(b.id) === 'offline', 6000);
  }, 10_000);

  it('a wrong secret gets a new identity, never the player', async () => {
    server = await startServer({ port: 0, staticDir: null });
    const a = await Friend.join('Alex');
    const thief = await Friend.join('Thief', { id: a.id, token: 'guess' });
    expect(thief.id).not.toBe(a.id);
    const back = await Friend.join('Alex', { id: a.id, token: a.token });
    expect(back.id).toBe(a.id);
    expect(back.code).toBe(a.code);
    expect(back.last('f.identity')?.token).toBeUndefined();
  });

  it('strangers can neither invite nor see a status', async () => {
    server = await startServer({ port: 0, staticDir: null });
    const a = await Friend.join('Alex');
    const stranger = await Friend.join('Stranger');
    stranger.send({ t: 'f.invite', to: a.id, levelId: 'duel-1' });
    await stranger.wait('f.notice');
    expect(stranger.last('f.notice')?.ok).toBe(false);
    expect(a.last('f.inviteIn')).toBeUndefined();
    expect(stranger.statusOf(a.id)).toBeUndefined();
  });

  it('a whole duel request: invite, yes, room, code to the friend', async () => {
    server = await startServer({ port: 0, staticDir: null });
    const [a, b] = await friends();
    a.send({ t: 'f.invite', to: b.id, levelId: 'duel-2' });
    const invite = await b.wait('f.inviteIn');
    expect(invite).toMatchObject({ name: 'Alex', levelId: 'duel-2' });
    await a.wait('f.inviteOut');
    b.send({ t: 'f.inviteAnswer', inviteId: invite.inviteId, accept: true });
    const accepted = await a.wait('f.inviteAccepted');
    expect(accepted.levelId).toBe('duel-2');

    // The inviter's page changes to the room: a new connection takes over.
    a.ws.close();
    const again = await Friend.join('Alex', { id: a.id, token: a.token });
    // A made-up room code goes nowhere.
    again.send({ t: 'f.inviteRoom', inviteId: invite.inviteId, code: '000000' });
    await new Promise((done) => setTimeout(done, 40));
    expect(b.last('f.inviteRoom')).toBeUndefined();

    const host = new WebSocket(`ws://127.0.0.1:${server.port}`);
    open.push(host);
    await new Promise((done) => host.on('open', done));
    host.send(JSON.stringify({ t: 'create', v: await protocolVersion(), levelId: 'duel-2' }));
    await until(() => server!.rooms.size === 1);
    const code = [...server.rooms.keys()][0] as string;
    again.send({ t: 'f.inviteRoom', inviteId: invite.inviteId, code });
    expect((await b.wait('f.inviteRoom')).code).toBe(code);
  });

  it('a no, and a friend in a match, end or refuse a request', async () => {
    server = await startServer({ port: 0, staticDir: null });
    const [a, b] = await friends();
    a.send({ t: 'f.invite', to: b.id, levelId: 'duel-1' });
    const invite = await b.wait('f.inviteIn');
    b.send({ t: 'f.inviteAnswer', inviteId: invite.inviteId, accept: false });
    expect((await a.wait('f.inviteEnded')).reason).toBe('declined');

    b.send({ t: 'f.status', status: 'busy' });
    await until(() => a.statusOf(b.id) === 'busy');
    a.inbox.length = 0;
    a.send({ t: 'f.invite', to: b.id, levelId: 'duel-1' });
    expect((await a.wait('f.notice')).ok).toBe(false);
  });

  it('stops a flood of requests', async () => {
    server = await startServer({ port: 0, staticDir: null });
    const [a, b] = await friends();
    for (let i = 0; i < 7; i++) {
      a.send({ t: 'f.invite', to: b.id, levelId: 'duel-1' });
      a.send({ t: 'f.inviteCancel' });
    }
    await until(() => a.inbox.some((m) => m.t === 'f.notice' && /Too many/.test(m.message)));
  });

  it('removing a friend ends it for both, deleting leaves no trace', async () => {
    const dataDir = tempDir();
    server = await startServer({ port: 0, staticDir: null, dataDir });
    const [a, b] = await friends();
    a.send({ t: 'f.remove', id: b.id });
    await until(() => b.last('f.state')?.friends.length === 0);
    b.send({ t: 'f.add', code: a.code });
    await until(() => a.last('f.state')?.incoming.length === 1);
    a.send({ t: 'f.delete' });
    await a.wait('f.deleted');
    await until(() => b.last('f.state')?.outgoing.length === 0);
    await server.close();
    server = null;
    const kept = readFileSync(join(dataDir, 'friends.json'), 'utf8');
    expect(kept).not.toContain(a.id);
    expect(kept).not.toContain('Alex');
  });

  it('friendships survive a server restart', async () => {
    const dataDir = tempDir();
    server = await startServer({ port: 0, staticDir: null, dataDir });
    const [a, b] = await friends();
    await server.close();
    server = await startServer({ port: 0, staticDir: null, dataDir });
    const back = await Friend.join('Alex', { id: a.id, token: a.token });
    await until(() => back.last('f.state')?.friends[0]?.id === b.id);
    expect(back.statusOf(b.id)).toBe('offline');
  });

  it('a friends connection is not closed for having no room', async () => {
    server = await startServer({
      port: 0,
      staticDir: null,
      limits: { unseatedTimeoutMs: 40, heartbeatMs: 10_000 },
    });
    const a = await Friend.join('Alex');
    await new Promise((done) => setTimeout(done, 200));
    expect(a.ws.readyState).toBe(WebSocket.OPEN);
  });

  it.each([
    '{"t":"f."}',
    '{"t":"f.hello"}',
    '{"t":"f.hello","v":1,"id":{},"token":[],"name":{"a":1},"status":7}',
    '{"t":"f.add","code":{}}',
    '{"t":"f.respond","id":null}',
    '{"t":"f.remove","id":[1]}',
    '{"t":"f.invite","to":{},"levelId":5}',
    '{"t":"f.inviteAnswer","inviteId":{},"accept":"yes"}',
    '{"t":"f.inviteRoom","inviteId":1,"code":{}}',
    '{"t":"f.name","name":{}}',
    '{"t":"f.status","status":{}}',
  ])('survives %s', async (message) => {
    server = await startServer({ port: 0, staticDir: null });
    const a = await Friend.join('Alex');
    a.ws.send(message);
    const other = new WebSocket(`ws://127.0.0.1:${server.port}`);
    open.push(other);
    await new Promise((done) => other.on('open', done));
    other.send(message);
    await new Promise((done) => setTimeout(done, 20));
    const b = await Friend.join('Bo');
    expect(b.code).not.toBe('');
  });
});

async function protocolVersion(): Promise<number> {
  const { PROTOCOL_VERSION } = await import('../net/protocol');
  return PROTOCOL_VERSION;
}
