import { describe, expect, it } from 'vitest';
import { duel1 } from '../levels/duel1';
import { Room, type Peer } from '../server/room';
import { cloneConfig, defaultConfig } from '../sim/config';
import { createInputCmd, quantizeYaw } from '../sim/input';
import type { EntityState } from '../sim/types';
import { NetClient } from './client/netClient';
import type { ClientMsg, ServerMsg } from './protocol';

const FRAME_MS = 1000 / 60;

/**
 * Two clients and a room in virtual time, messages arriving at once: what a player sees when
 * a round starts after waiting in the room, and when a rematch restarts the server's ticks.
 */
class Table {
  now = 0;
  readonly room = new Room('000000', duel1, cloneConfig(defaultConfig), null, 7);
  readonly clients: NetClient[];
  private readonly seats = [-1, -1];
  private readonly joined = [false, false];
  private lastPing = 0;
  private serverDebt = 0;

  constructor() {
    this.clients = [0, 1].map(
      (i) =>
        new NetClient(
          (msg) => this.toServer(i, msg),
          () => this.now,
        ),
    );
  }

  private toServer(i: number, msg: ClientMsg): void {
    if (msg.t === 'input') this.room.onInput(this.seats[i]!, msg.cmds, this.now);
    else if (msg.t === 'rematch') this.room.rematch(this.seats[i]!);
    else if (msg.t === 'ping') {
      this.clients[i]!.receive({ t: 'pong', id: msg.id, serverTick: this.room.tick });
    }
  }

  join(i: number): void {
    const peer: Peer = {
      send: (msg: ServerMsg) => this.clients[i]!.receive(JSON.parse(JSON.stringify(msg))),
      close: () => undefined,
    };
    this.joined[i] = true;
    this.seats[i] = i;
    this.room.join(peer);
  }

  /** Meters each server entity has walked (spawn walls stop a straight line). */
  readonly walked = [0, 0];

  /** Real time passes: everyone connected pings and, in a round, walks back and forth. */
  run(seconds: number): void {
    const end = this.now + seconds * 1000;
    while (this.now < end) {
      this.now += FRAME_MS;
      this.serverDebt += FRAME_MS;
      while (this.serverDebt >= FRAME_MS) {
        this.serverDebt -= FRAME_MS;
        const before = [0, 1].map((e) => ({ ...this.serverEntity(e).pos }));
        this.room.step();
        before.forEach((b, e) => {
          const p = this.serverEntity(e).pos;
          this.walked[e]! += Math.hypot(p.x - b.x, p.z - b.z);
        });
      }
      const ping = this.now - this.lastPing > 500;
      if (ping) this.lastPing = this.now;
      this.clients.forEach((c, i) => {
        if (!this.joined[i]) return;
        if (ping) c.ping();
        for (let n = c.ticksDue(); n > 0; n--) {
          const cmd = createInputCmd();
          cmd.moveZ = Math.floor(this.now / 400) % 2 === 0 ? 1 : -1;
          cmd.yaw = quantizeYaw(c.player.yaw);
          c.predict(cmd);
        }
        c.flush();
        c.update(FRAME_MS / 1000);
      });
    }
  }

  serverEntity(i: number): EntityState {
    return this.room.session.world.entities[i] as EntityState;
  }

  /** The server applies this player's inputs, and the player really walks. */
  expectWalking(i: number): void {
    const before = this.walked[i]!;
    this.run(1.5);
    expect(this.walked[i]! - before).toBeGreaterThan(1);
    expect(this.room.tick - this.room.stats(i)!.ack).toBeLessThan(10);
    // The client predicts just ahead of the server, not thousands of ticks away.
    expect(this.clients[i]!.world.tick - this.room.tick).toBeLessThan(30);
  }
}

describe('round start and rematch online', () => {
  it('a host who waited a long time for the guest can move at once', () => {
    const t = new Table();
    t.join(0);
    t.run(90);
    t.join(1);
    t.run(0.5);
    t.expectWalking(0);
    t.expectWalking(1);
  });

  it('both can move after a rematch, also after a second one', () => {
    const t = new Table();
    t.join(0);
    t.join(1);
    for (let round = 0; round < 2; round++) {
      while (!t.room.mode.finished) t.run(5);
      t.run(1);
      expect(t.clients[0]!.finished).toBe(true);
      t.clients[0]!.rematch();
      t.clients[1]!.rematch();
      t.run(0.5);
      expect(t.room.mode.finished).toBe(false);
      expect(t.clients[0]!.finished).toBe(false);
      t.expectWalking(0);
      t.expectWalking(1);
    }
  }, 60_000);

  it('a new opponent after one left starts a round both can move in', () => {
    const t = new Table();
    t.join(0);
    t.join(1);
    t.run(20);
    t.room.leave(1);
    t.run(30);
    t.join(1);
    t.run(0.5);
    t.expectWalking(0);
    t.expectWalking(1);
  }, 60_000);

  it('every player in a room has every gun', () => {
    const t = new Table();
    t.join(0);
    t.join(1);
    t.run(0.5);
    expect(t.serverEntity(0).loadout).toBe(-1);
    expect(t.serverEntity(1).loadout).toBe(-1);
  });
});
