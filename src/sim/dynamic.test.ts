import { describe, expect, it } from 'vitest';
import { hashWorld } from './hash';
import { quantizePitch, quantizeYaw } from './input';
import { createScenario, flatLevel, run } from './scenario';
import { Buttons, SimEventKind, type LevelDef } from './types';

function level(extra: Partial<LevelDef>): LevelDef {
  return { ...flatLevel(), id: 'dynamic', ...extra };
}

describe('moving platforms (v2 M25)', () => {
  // A 4 x 4 m platform 1 m high that travels 8 m along +X and back every 4 s.
  const mover = level({
    spawn: { x: 0, y: 1, z: 0 },
    movers: [
      {
        min: { x: -2, y: 0, z: -2 },
        max: { x: 2, y: 1, z: 2 },
        travel: { x: 8, y: 0, z: 0 },
        period: 4,
      },
    ],
  });

  it('carries the player standing on it', () => {
    const s = createScenario(mover);
    run(s, 120); // half a period: at the far end
    expect(s.player.pos.x).toBeCloseTo(8, 1);
    expect(s.player.onGround).toBe(true);
    run(s, 120);
    expect(s.player.pos.x).toBeCloseTo(0, 1);
  });

  it('lifts and lowers a rider without dropping it', () => {
    const lift = level({
      spawn: { x: 0, y: 1, z: 0 },
      movers: [
        {
          min: { x: -2, y: 0, z: -2 },
          max: { x: 2, y: 1, z: 2 },
          travel: { x: 0, y: 6, z: 0 },
          period: 3,
        },
      ],
    });
    const s = createScenario(lift);
    let lowest = Infinity;
    run(s, 90, () => (lowest = Math.min(lowest, s.player.onGround ? 1 : 0)));
    expect(s.player.pos.y).toBeCloseTo(7, 1);
    run(s, 90, () => (lowest = Math.min(lowest, s.player.onGround ? 1 : 0)));
    expect(s.player.pos.y).toBeCloseTo(1, 1);
    expect(lowest).toBe(1);
  });

  it('is the same after a replay (positions from the tick)', () => {
    const a = createScenario(mover);
    const b = createScenario(mover);
    run(a, 300);
    run(b, 300);
    expect(hashWorld(a.world)).toBe(hashWorld(b.world));
  });
});

describe('jump pads (v2 M25)', () => {
  it('launch whoever steps on them, once per jump', () => {
    const s = createScenario(
      level({
        pads: [
          {
            min: { x: -1, y: 0, z: -6 },
            max: { x: 1, y: 0.3, z: -4 },
            launch: { x: 0, y: 14, z: 0 },
          },
        ],
      }),
    );
    let launches = 0;
    let peak = 0;
    s.cmd.moveZ = 1;
    run(s, 150, (t) => {
      if (t === 40) s.cmd.moveZ = 0;
      peak = Math.max(peak, s.player.pos.y);
      for (let i = 0; i < s.world.eventCount; i++) {
        if (s.world.events[i]!.kind === SimEventKind.pad) launches++;
      }
    });
    expect(launches).toBeGreaterThanOrEqual(1);
    // 14 m/s up: v^2 / 2g is about four plain jumps high.
    expect(peak).toBeGreaterThan(4);
  });
});

describe('shoot-to-open gates (v2 M25)', () => {
  const gated = level({
    gates: [
      {
        min: { x: -3, y: 0, z: -6 },
        max: { x: 3, y: 4, z: -5 },
        target: { min: { x: -0.4, y: 5.5, z: -6 }, max: { x: 0.4, y: 6.3, z: -5.6 } },
      },
    ],
  });

  it('blocks until its target is shot, then sinks and lets the player through', () => {
    const s = createScenario(gated);
    s.cmd.moveZ = 1;
    run(s, 90);
    expect(s.player.pos.z).toBeGreaterThan(-5.5); // stopped at the gate
    s.cmd.moveZ = 0;
    // Step back and look up at the target over the gate, then fire.
    s.player.pos.z = -1;
    run(s, 2);
    const p = s.player.pos;
    s.cmd.yaw = quantizeYaw(0);
    s.cmd.pitch = quantizePitch(Math.atan2(5.9 - (p.y + 1.6), p.z + 5.8));
    let opened = false;
    run(s, 1, () => (s.cmd.buttons = Buttons.fire));
    for (let i = 0; i < s.world.eventCount; i++) {
      if (s.world.events[i]!.kind === SimEventKind.gateOpen) opened = true;
    }
    expect(opened).toBe(true);
    s.cmd.buttons = 0;
    s.cmd.pitch = 0;
    run(s, 60);
    s.cmd.moveZ = 1;
    run(s, 90);
    expect(s.player.pos.z).toBeLessThan(-7);
  });
});
