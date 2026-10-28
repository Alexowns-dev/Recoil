import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../sim/config';
import { FigureAnimator, type AnimInput } from './figureAnimator';
import { createFigure, createPose, Part, PART_COUNT } from './figures';
import { STYLES, STYLE_IDS } from './style';

const { width, height } = defaultConfig.body;

describe('figures', () => {
  it.each(STYLE_IDS.map((id) => STYLES[id].figure))('%s stays inside the hit box', (kind) => {
    const f = createFigure(kind, width, height);
    for (const g of [f.body, f.glow]) {
      if (!g) continue;
      g.computeBoundingBox();
      const b = g.boundingBox!;
      // The hit box is what counts; a figure may not look bigger than it (fairness).
      // Only thin parts (visors, shoulder plates) may stick out a few cm.
      expect(b.min.y).toBeGreaterThanOrEqual(-1e-6);
      expect(b.max.y).toBeLessThanOrEqual(height + 1e-6);
      for (const v of [b.min.x, b.max.x, b.min.z, b.max.z]) {
        expect(Math.abs(v)).toBeLessThanOrEqual(width / 2 + 0.08);
      }
    }
  });

  it('gives every vertex a part and a pivot for the vertex animation', () => {
    const f = createFigure('robot', width, height);
    const part = f.body.getAttribute('aPart');
    expect(f.body.getAttribute('aPivot').count).toBe(part.count);
    const used = new Set<number>();
    for (let i = 0; i < part.count; i++) used.add(part.getX(i));
    expect([...used].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(f.pieces.length).toBeGreaterThan(10); // blocks for the break-apart effect
  });

  it('keeps the pre-M10 look as classic', () => {
    expect(STYLES.classic.materials).toEqual({
      floor: 0x8f98a3,
      wall: 0xd6d9de,
      platform: 0xe6d6bb,
    });
    expect(STYLES.classic.figure).toBe('block');
    expect(STYLES.classic.world).toBeNull();
    expect(STYLES.classic.shade).toEqual([0.62, 0.62, 0.62]);
  });
});

describe('figure animation', () => {
  const input = (over: Partial<AnimInput>): AnimInput => ({
    velX: 0,
    velZ: 0,
    yaw: 0,
    pitch: 0,
    onGround: true,
    sliding: false,
    aims: true,
    time: 0,
    ...over,
  });
  const run = (over: Partial<AnimInput>, seconds = 1): Float32Array[] => {
    const a = new FigureAnimator();
    const pose = createPose();
    const frames: Float32Array[] = [];
    for (let t = 0; t < seconds * 60; t++) {
      a.update(1 / 60, input({ ...over, time: t / 60 }), pose);
      frames.push(pose.slice());
    }
    return frames;
  };

  it('swings the legs opposite to each other when running, faster when sprinting', () => {
    const swings = (speed: number): number => {
      const frames = run({ velZ: -speed }); // yaw 0 looks along -Z: running forward
      let crossings = 0;
      for (let i = 1; i < frames.length; i++) {
        const prev = frames[i - 1]![Part.legL]!;
        const cur = frames[i]![Part.legL]!;
        if (Math.sign(prev) !== Math.sign(cur)) crossings++;
        expect(cur).toBeCloseTo(-frames[i]![Part.legR]!, 1);
      }
      return crossings;
    };
    expect(swings(9)).toBeGreaterThan(swings(4));
  });

  it('stands still without movement and leans forward when running', () => {
    const idle = run({}).at(-1)!;
    expect(Math.abs(idle[Part.legL]!)).toBeLessThan(0.01);
    const running = run({ velZ: -9 }).at(-1)!;
    expect(running[Part.torso]!).toBeGreaterThan(0.1);
  });

  it('raises the weapon arm along the aim and leans back in a slide', () => {
    const up = run({ pitch: 0.5 }).at(-1)!;
    const level = run({}).at(-1)!;
    expect(up[Part.armR]!).toBeGreaterThan(level[Part.armR]!);
    expect(up[Part.head]!).toBeGreaterThan(0.2);
    const slide = run({ velZ: -9, sliding: true }).at(-1)!;
    expect(slide[Part.torso]!).toBeLessThan(-0.2);
    expect(slide.length).toBe(PART_COUNT);
  });
});
