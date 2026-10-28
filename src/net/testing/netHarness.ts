import { Bot } from '../../bot/bot';
import { duel1 } from '../../levels/duel1';
import {
  botDifficulties,
  cloneConfig,
  defaultConfig,
  TICK_RATE,
  type BotLevel,
} from '../../sim/config';
import { createInputCmd } from '../../sim/input';
import { Prng } from '../../sim/prng';
import type { EntityState, InputCmd } from '../../sim/types';
import { Room, type Peer } from '../../server/room';
import { NetClient } from '../client/netClient';
import type { ClientMsg, ServerMsg } from '../protocol';

/**
 * A one-way network link with latency and jitter (seeded, so runs repeat exactly).
 * Messages keep their order like on a TCP connection and go through JSON like on the wire.
 */
export class LatencyLink<T> {
  private readonly queue: { at: number; data: string }[] = [];
  private lastAt = 0;

  constructor(
    private readonly rng: Prng,
    private readonly baseMs: number,
    private readonly jitterMs: number,
  ) {}

  send(msg: T, nowMs: number): void {
    const delay = this.baseMs + (this.rng.next() * 2 - 1) * this.jitterMs;
    this.lastAt = Math.max(this.lastAt, nowMs + delay);
    this.queue.push({ at: this.lastAt, data: JSON.stringify(msg) });
  }

  deliver(nowMs: number, handler: (msg: T) => void): void {
    while (this.queue.length > 0 && (this.queue[0] as { at: number }).at <= nowMs) {
      handler(JSON.parse((this.queue.shift() as { data: string }).data) as T);
    }
  }
}

export interface NetDuelOptions {
  seconds: number;
  /** One-way latency in ms (a round trip is twice this). */
  latencyMs: number;
  jitterMs: number;
  seed: number;
  botLevel?: BotLevel;
  /** When false the bots never shoot (pure movement: prediction must be exact). */
  shooting?: boolean;
  /** Practice room: one client against a bot on the server (M9). */
  serverBot?: BotLevel | undefined;
}

export interface NetDuelResult {
  room: Room;
  /** Two clients, or one against a server bot. */
  clients: NetClient[];
  lateInputs: number;
}

/**
 * A full online duel in virtual time: an authoritative Room, two NetClients connected
 * through latency links, each driven by an M7 bot. The bots read the server world to
 * decide (a shortcut for driving inputs; everything else goes over the "network").
 */
export function runNetDuel(o: NetDuelOptions): NetDuelResult {
  const rng = new Prng(o.seed);
  const room = new Room('000000', duel1, cloneConfig(defaultConfig), o.serverBot ?? null, o.seed);
  const people = o.serverBot ? 1 : 2;
  let now = 0;
  const up = [0, 1].map(() => new LatencyLink<ClientMsg>(rng, o.latencyMs, o.jitterMs));
  const down = [0, 1].map(() => new LatencyLink<ServerMsg>(rng, o.latencyMs, o.jitterMs));
  const clients = [0, 1].slice(0, people).map(
    (i) =>
      new NetClient(
        (msg) => up[i]!.send(msg, now),
        () => now,
      ),
  );
  const peers: Peer[] = [0, 1].map((i) => ({
    send: (msg: ServerMsg) => down[i]!.send(msg, now),
    close: () => undefined,
  }));
  const skill = { ...botDifficulties[o.botLevel ?? 'medium'] };
  if (o.shooting === false) skill.fireCone = -1; // never within the cone: never fires
  const bots = [0, 1].map((i) => new Bot(duel1.duel!, skill, o.seed * 31 + i));
  const cmd: InputCmd = createInputCmd();

  clients[0]!.create(o.serverBot);
  let joined = false;
  const tickMs = 1000 / TICK_RATE;
  let nextServerTick = 0;
  const nextFrame = [3, 11]; // clients render at 60 fps, out of phase with the server
  let nextPing = 0;
  const end = o.seconds * 1000;
  for (now = 0; now <= end; now++) {
    // Network delivery.
    for (let i = 0; i < people; i++) {
      up[i]!.deliver(now, (msg) => handleOnServer(room, peers[i]!, i, msg, now));
      down[i]!.deliver(now, (msg) => clients[i]!.receive(msg));
    }
    if (!joined && people === 2 && clients[0]!.code) {
      clients[1]!.join(clients[0]!.code);
      joined = true;
    }
    if (now >= nextServerTick) {
      room.step();
      nextServerTick += tickMs;
    }
    if (now >= nextPing) {
      clients.forEach((c) => c.ping());
      nextPing += 500;
    }
    for (let i = 0; i < people; i++) {
      if (now < nextFrame[i]!) continue;
      nextFrame[i]! += tickMs;
      const c = clients[i]!;
      const due = c.ticksDue();
      for (let k = 0; k < due; k++) {
        if (room.isStarted) {
          const me = room.session.world.entities[i] as EntityState;
          if (me.alive) Object.assign(cmd, bots[i]!.think(room.session.world, i, 1 - i));
          else bots[i]!.reset(me.yaw);
        }
        c.predict(cmd);
      }
      c.flush();
      c.update(tickMs / 1000);
    }
  }
  const lateInputs = (room.stats(0)?.late ?? 0) + (room.stats(1)?.late ?? 0);
  return { room, clients, lateInputs };
}

/** What the real server does with a message (see server.ts), minus the socket. */
function handleOnServer(room: Room, peer: Peer, index: number, msg: ClientMsg, now: number): void {
  if (msg.t === 'create' || msg.t === 'join') room.join(peer);
  else if (msg.t === 'input') room.onInput(index, msg.cmds, now);
  else if (msg.t === 'ping') peer.send({ t: 'pong', id: msg.id, serverTick: room.tick });
  else if (msg.t === 'rematch') room.rematch(index);
}
