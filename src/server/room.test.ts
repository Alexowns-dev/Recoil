import { describe, expect, it } from 'vitest';
import { duel1 } from '../levels/duel1';
import { cloneConfig, defaultConfig } from '../sim/config';
import { quantizeYaw } from '../sim/input';
import { ENTITY_FIELDS } from '../sim/serialize';
import { Buttons } from '../sim/types';
import type { ServerMsg, SnapshotMsg, WireCmd } from '../net/protocol';
import { Room, type Peer } from './room';

class FakePeer implements Peer {
  readonly inbox: ServerMsg[] = [];
  closed: string | null = null;
  send(msg: ServerMsg): void {
    this.inbox.push(msg);
  }
  close(reason: string): void {
    this.closed = reason;
  }
  snapshots(): SnapshotMsg[] {
    return this.inbox.filter((m): m is SnapshotMsg => m.t === 'snapshot');
  }
}

function cmd(tick: number, moveZ = 0, buttons = 0, yaw = 0, viewTick = -1): WireCmd {
  return [tick, 0, moveZ, quantizeYaw(yaw), 0, buttons, viewTick];
}

function twoPlayers(): { room: Room; a: FakePeer; b: FakePeer } {
  const room = new Room('123456', duel1, cloneConfig(defaultConfig));
  const a = new FakePeer();
  const b = new FakePeer();
  room.join(a);
  room.join(b);
  return { room, a, b };
}

describe('room', () => {
  it('welcomes both players and starts when the second joins', () => {
    const { room, a, b } = twoPlayers();
    expect(a.inbox[0]).toMatchObject({ t: 'welcome', code: '123456', you: 0, levelId: 'duel-1' });
    expect(b.inbox[0]).toMatchObject({ t: 'welcome', you: 1 });
    expect(a.inbox.some((m) => m.t === 'start')).toBe(true);
    expect(room.isStarted).toBe(true);
    expect(room.join(new FakePeer())).toBeNull(); // full
  });

  it('does not tick until two players are in', () => {
    const room = new Room('1', duel1, cloneConfig(defaultConfig));
    room.join(new FakePeer());
    room.step();
    expect(room.tick).toBe(0);
  });

  it('applies each input at its tick and acknowledges it', () => {
    const { room, a } = twoPlayers();
    const t0 = room.tick;
    room.onInput(0, [cmd(t0, 1), cmd(t0 + 1, 1)], 0);
    const z0 = room.session.player.pos.z;
    room.step();
    room.step();
    expect(room.stats(0)?.ack).toBe(t0 + 1);
    expect(room.session.player.pos.z).toBeLessThan(z0); // walked forward (-Z)
    const snap = a.snapshots().at(-1)!;
    expect(snap.ack).toBe(t0 + 1);
    expect(snap.entities).toHaveLength(2 * ENTITY_FIELDS);
  });

  it('sends snapshots at 30 Hz', () => {
    const { room, a } = twoPlayers();
    for (let i = 0; i < 60; i++) room.step();
    expect(a.snapshots()).toHaveLength(30);
  });

  it('never invents a jump or a shot for a missing input', () => {
    const { room } = twoPlayers();
    const t0 = room.tick;
    room.onInput(0, [cmd(t0, 1, Buttons.fire | Buttons.jump)], 0);
    room.step();
    const shotsBefore = room.session.world.shotCount;
    room.step(); // no input for this tick
    expect(shotsBefore).toBe(1);
    expect(room.session.world.shotCount).toBe(0);
  });

  it('drops invalid, duplicate and far-future inputs, counts late ones', () => {
    const { room } = twoPlayers();
    const t = room.tick;
    room.onInput(0, [[t, 5, 0, 0, 0, 0, 0], cmd(t + 999), cmd(t), cmd(t)], 0);
    expect(room.stats(0)?.rejected).toBe(1);
    room.step();
    room.step();
    room.onInput(0, [cmd(t + 1)], 0); // arrives after its tick ran
    expect(room.stats(0)?.late).toBe(1);
  });

  it('kicks a client that floods inputs', () => {
    const { room, a, b } = twoPlayers();
    for (let i = 0; i < 400; i++) room.onInput(0, [cmd(room.tick + 1 + (i % 20))], 0);
    expect(a.closed).toMatch(/too many/);
    expect(b.inbox.some((m) => m.t === 'opponentLeft')).toBe(true);
  });

  it('evaluates shots against where the shooter saw the target (max 200 ms back)', () => {
    const { room } = twoPlayers();
    const world = room.session.world;
    const shooter = world.entities[0]!;
    const target = world.entities[1]!;
    // Both in the open: shooter at z 8, target 14 m ahead (past the 1.5 m center block, the
    // shot at eye height clears it). The shooter sees the target at `seenTick`, then it steps aside.
    shooter.pos.x = 0;
    shooter.pos.z = 8;
    target.pos.x = 0;
    target.pos.z = -6;
    for (let i = 0; i < 6; i++) room.step();
    const seenTick = room.tick;
    room.step(); // records the tick-start positions of seenTick
    target.pos.x = 3;
    for (let i = 0; i < 3; i++) room.step();
    const t = room.tick;
    room.onInput(0, [cmd(t, 0, Buttons.fire, 0, seenTick)], 0);
    room.step();
    expect(world.shots[0]?.hitEntity).toBe(1);

    // Without the view tick (no rewind) the same shot misses.
    for (let i = 0; i < 30; i++) room.step(); // fire cooldown
    const t2 = room.tick;
    room.onInput(0, [cmd(t2, 0, Buttons.fire, 0, -1)], 0);
    room.step();
    expect(world.shots[0]?.hitEntity).toBe(-1);
  });

  it('never rewinds more than 200 ms (12 ticks)', () => {
    const { room } = twoPlayers();
    const world = room.session.world;
    const [shooter, target] = [world.entities[0]!, world.entities[1]!];
    shooter.pos.x = 0;
    shooter.pos.z = 8;
    target.pos.x = 0;
    target.pos.z = -6;
    for (let i = 0; i < 4; i++) room.step();
    const oldTick = room.tick;
    room.step();
    target.pos.x = 3; // stays aside for the last 20 ticks
    for (let i = 0; i < 20; i++) room.step();
    room.onInput(0, [cmd(room.tick, 0, Buttons.fire, 0, oldTick)], 0);
    room.step();
    expect(world.shots[0]?.hitEntity).toBe(-1); // clamped to 12 ticks back: target was aside
  });

  it('tells the other player when someone leaves', () => {
    const { room, b } = twoPlayers();
    room.leave(0);
    expect(b.inbox.at(-1)).toEqual({ t: 'opponentLeft' });
    expect(room.isStarted).toBe(false);
  });

  it('practice room: a server bot takes the second seat and plays', () => {
    const room = new Room('7', duel1, cloneConfig(defaultConfig), 'hard', 5);
    const a = new FakePeer();
    expect(room.join(a)).toBe(0);
    expect(a.inbox[0]).toMatchObject({ t: 'welcome', you: 0, bot: 'hard' });
    expect(room.isStarted).toBe(true); // no second person needed
    expect(room.join(new FakePeer())).toBeNull(); // the bot's seat is not free
    // The player stands still; a hard bot finds and hits them within 40 s.
    for (let i = 0; i < 2400 && room.session.player.hp === 100 && room.mode.scores[1] === 0; i++) {
      room.step();
    }
    expect(room.session.player.hp < 100 || room.mode.scores[1] > 0).toBe(true);
  });

  it('practice room: rematch needs only the one person', () => {
    const room = new Room('8', duel1, cloneConfig(defaultConfig), 'easy', 1);
    const a = new FakePeer();
    room.join(a);
    const end = room.mode.ticksLeft(room.tick) + 5;
    for (let i = 0; i < end; i++) room.step();
    expect(room.mode.finished).toBe(true);
    room.rematch(0);
    expect(a.inbox.filter((m) => m.t === 'start')).toHaveLength(2);
    expect(room.mode.finished).toBe(false);
  });
});
