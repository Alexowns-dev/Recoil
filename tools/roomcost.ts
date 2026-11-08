/**
 * What one online room costs the server: CPU per room and bytes per player, per arena, for a
 * bot room and a room of two people. `npm run roomcost` (run it on the target machine for
 * real numbers). The clients are fakes that keep moving and firing; messages are serialized
 * as on the wire. WebSocket and TLS overhead are not included.
 */
import { performance } from 'node:perf_hooks';
import { arenasFor } from '../src/levels/arenas';
import type { ServerMsg, WireCmd } from '../src/net/protocol';
import { Room, type Peer } from '../src/server/room';
import { cloneConfig, defaultConfig } from '../src/sim/config';
import { ANGLE_STEPS } from '../src/sim/input';

const SECONDS = 20;
const TICKS = SECONDS * 60;
const BUDGET_MS_PER_S = 500; // half of one core: the server also needs air for bursts

interface Result {
  createMs: number;
  msPerRoomSecond: number;
  kbPerPlayerSecond: number;
}

function measure(levelIndex: number, bot: 'hard' | null): Result {
  const level = arenasFor('duel')[levelIndex]?.level;
  if (!level) throw new Error('no such arena');
  let bytes = 0;
  const peer = (): Peer => ({
    send: (msg: ServerMsg) => {
      bytes += JSON.stringify(msg).length;
    },
    close: () => undefined,
  });
  const created = performance.now();
  const room = new Room('000000', level, cloneConfig(defaultConfig), bot, 42);
  const createMs = performance.now() - created;
  const seats = bot ? 1 : 2;
  for (let s = 0; s < seats; s++) room.join(peer());
  let spent = 0;
  for (let t = 0; t < TICKS; t++) {
    for (let s = 0; s < seats; s++) {
      const fire = t % 40 < 8 ? 4 : 0; // a burst now and then: shots cost the most
      const yaw = Math.floor((t * 37 + s * 9000) % ANGLE_STEPS);
      const cmd: WireCmd = [room.tick, 1, s === 0 ? 1 : -1, yaw, 0, fire, room.tick];
      room.onInput(s, [cmd], t * (1000 / 60));
    }
    const start = performance.now();
    room.step();
    spent += performance.now() - start;
  }
  return {
    createMs,
    msPerRoomSecond: spent / SECONDS,
    kbPerPlayerSecond: bytes / seats / SECONDS / 1024,
  };
}

const rows: string[] = [];
let worstBot = 0;
let worstPeople = 0;
arenasFor('duel').forEach((arena, i) => {
  measure(i, null); // warm up the JIT, so the first arena is not unfairly slow
  const people = measure(i, null);
  const bot = measure(i, 'hard');
  worstPeople = Math.max(worstPeople, people.msPerRoomSecond);
  worstBot = Math.max(worstBot, bot.msPerRoomSecond);
  rows.push(
    [
      arena.level.id.padEnd(14),
      people.msPerRoomSecond.toFixed(2).padStart(9),
      bot.msPerRoomSecond.toFixed(2).padStart(9),
      people.kbPerPlayerSecond.toFixed(1).padStart(8),
      bot.createMs.toFixed(0).padStart(9),
    ].join(' '),
  );
});
console.log('arena          people ms   bot ms  kB/s/pl  create ms   (ms of CPU per room-second)');
console.log(rows.join('\n'));
console.log(
  `\nWorst case within ${BUDGET_MS_PER_S} ms/s (half a core): ` +
    `${Math.floor(BUDGET_MS_PER_S / worstPeople)} rooms of two people, or ` +
    `${Math.floor(BUDGET_MS_PER_S / worstBot)} bot rooms.`,
);
