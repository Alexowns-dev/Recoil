import { MeshBasicMaterial, MeshStandardMaterial, Color } from 'three';
import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../sim/config';
import { crewDetailTexture } from './crewSurfaces';
import { FigureAnimator, type AnimInput } from './figureAnimator';
import { garmentGeometry } from './figureShapes';
import { crewTint } from './figureShader';
import { createFigure, createPose, Part, posable } from './figures';
import { FINISH_DYE, paintFigure } from './robotFinish';
import { ROBOTS, robotBlocks } from './robots';

const { width, height } = defaultConfig.body;

describe('crew robots (2026-11-16)', () => {
  it.each(ROBOTS.map((r) => r.id))('%s stays inside the hit box', (id) => {
    const f = createFigure('robot', width, height, robotBlocks(id));
    for (const g of [f.body, f.glow]) {
      g!.computeBoundingBox();
      const b = g!.boundingBox!;
      expect(b.min.y).toBeGreaterThanOrEqual(-1e-6);
      expect(b.max.y).toBeLessThanOrEqual(height + 1e-6);
      for (const v of [b.min.x, b.max.x, b.min.z, b.max.z]) {
        expect(Math.abs(v)).toBeLessThanOrEqual(width / 2 + 0.08);
      }
    }
  });

  it('keeps the head plate of the head zone and glowing eyes on every robot', () => {
    for (const r of ROBOTS) {
      const { body, glow } = robotBlocks(r.id);
      const plate = body.filter((b) => b[0] === Part.head && b[1] === 0.36 && b[2] === 0.24);
      expect(plate.map((b) => [b[4], b[5], b[6]])).toEqual([[0, 1.68, 0]]);
      expect(glow.filter((b) => b[0] === Part.head)).toHaveLength(2);
    }
  });

  it('gives all six robots their own shape and glowing piping', () => {
    const shapes = ROBOTS.map((r) => {
      const { body, glow } = robotBlocks(r.id);
      expect(glow.length).toBeGreaterThan(9); // eyes, sole lines, piping, gun strips
      return JSON.stringify(body.map((b) => b.slice(0, 7)).sort());
    });
    expect(new Set(shapes).size).toBe(6);
  });

  it('builds closed garments with their faces pointing outward', () => {
    const g = garmentGeometry(0.3, 0.4, 0.3, [
      [-0.5, 0.8, 0.9],
      [0, 1, 1, 0.05],
      [0.5, 0.7, 0.8, 0, 0.02],
    ]);
    const p = g.getAttribute('position');
    // Signed volume of the triangle soup: positive and close to the shape's size when the
    // mesh is closed and wound outward.
    let volume = 0;
    for (let i = 0; i < p.count; i += 3) {
      const [ax, ay, az] = [p.getX(i), p.getY(i), p.getZ(i)];
      const [bx, by, bz] = [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)];
      const [cx, cy, cz] = [p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)];
      volume +=
        (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
    }
    expect(volume).toBeGreaterThan(0.3 * 0.4 * 0.3 * 0.5);
    expect(volume).toBeLessThan(0.3 * 0.4 * 0.3);
  });

  it('gives the break-apart pieces their own paint and marks the dyed garment', () => {
    const { pieces } = createFigure('robot', width, height, robotBlocks('scout'));
    expect(pieces.every((p) => p.paint !== null)).toBe(true);
    expect(pieces.some((p) => p.dye)).toBe(true);
  });

  it('dyes only the garment with a finish; Factory shows the own paint', () => {
    const material = posable(
      new MeshStandardMaterial({ vertexColors: true }),
      createPose(),
      height,
    );
    const glow = new MeshBasicMaterial();
    const color = new Color(0xffffff);
    const tint = crewTint(material);
    paintFigure(
      color,
      material,
      glow,
      { body: 0x2a5bd8, glow: 0x9fe6ff, metal: 0.35, rough: 0.35 },
      true,
    );
    expect(tint.strength.value).toBe(FINISH_DYE);
    expect(tint.color.value.getHex()).toBe(0x2a5bd8);
    expect(color.getHex()).toBe(0xffffff);
    expect(glow.color.getHex()).toBe(0x9fe6ff);
    paintFigure(color, material, glow, { body: null, glow: null, metal: 0.3, rough: 0.36 }, true);
    expect(tint.strength.value).toBe(0);
  });

  it('makes one shared detail texture, the same every time', () => {
    const t = crewDetailTexture();
    expect(crewDetailTexture()).toBe(t);
    const data = t.image.data as Uint8Array;
    expect(t.image.width).toBe(1024);
    expect(t.generateMipmaps).toBe(true);
    // Texel (x 37, y 5) by the formula it was designed with.
    let seed = 0x7265636f;
    for (let i = 0; i <= 5 * 1024 + 37; i++) seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = (seed >>> 24) / 255 - 0.5;
    // Texel block (2, 0): crossing 0, the fibre runs along the row (sin of y).
    const fibre = Math.sin((5 * Math.PI) / 8);
    const broad = Math.sin((37 * Math.PI) / 128) * Math.sin((5 * Math.PI) / 256);
    const o = (5 * 1024 + 37) * 4;
    expect(data[o]).toBe(Math.trunc(128 + fibre * 38 + noise * 13 + broad * 8));
    expect(data[o + 3]).toBe(Math.trunc(128 + broad * 35 + noise * 12));
  });
});

describe('crew robot animation', () => {
  const input = (over: Partial<AnimInput>): AnimInput => ({
    velX: 0,
    velY: 0,
    velZ: 0,
    yaw: 0,
    pitch: 0,
    onGround: true,
    crouched: false,
    sliding: false,
    aims: true,
    weapon: 0,
    walkSpeed: 5,
    sprintSpeed: 8.5,
    time: 0,
    ...over,
  });

  it('bends the elbows more in a sprint and keeps the gun on the aim', () => {
    const settle = (over: Partial<AnimInput>): Float32Array => {
      const a = new FigureAnimator();
      const p = createPose();
      for (let t = 0; t < 90; t++) a.update(1 / 60, input(over), p);
      return p;
    };
    const aiming = settle({});
    const sprint = settle({ velZ: -8.5 });
    expect(sprint[Part.forearmR]!).toBeGreaterThan(aiming[Part.forearmR]!);
    // Upper arm + elbow = the old single arm's aim (pi/2 at level pitch).
    expect(aiming[Part.armR]! + aiming[Part.forearmR]!).toBeCloseTo(Math.PI / 2, 2);
  });

  it('bends the knees on landing by the fall speed before touching down', () => {
    const land = (fall: number): number => {
      const a = new FigureAnimator();
      const p = createPose();
      a.update(1 / 60, input({ onGround: false, velY: -fall }), p);
      // The sim zeroes the vertical speed on landing.
      a.update(1 / 60, input({ onGround: true, velY: 0 }), p);
      for (let t = 0; t < 4; t++) a.update(1 / 60, input({}), p);
      return a.drop;
    };
    expect(land(8)).toBeGreaterThan(land(1) + 0.02);
  });

  it('shifts its weight slowly while standing, not while running', () => {
    const rolls = (over: Partial<AnimInput>): number[] => {
      const a = new FigureAnimator();
      const p = createPose();
      const out: number[] = [];
      for (let t = 0; t < 600; t++) {
        a.update(1 / 60, input({ ...over, time: t / 60 }), p);
        out.push(a.roll);
      }
      return out.slice(120);
    };
    const span = (v: number[]): number => Math.max(...v) - Math.min(...v);
    expect(span(rolls({}))).toBeGreaterThan(0.02);
    expect(span(rolls({ velZ: -8.5 }))).toBeLessThan(0.005);
  });

  it('stays finite through frame spikes and recoil flights', () => {
    const a = new FigureAnimator();
    const p = createPose();
    for (const dt of [1 / 60, 2, 0, 0.5, 1 / 144]) {
      a.update(dt, input({ onGround: false, velX: 30, velY: 12 }), p);
      a.update(dt, input({ velZ: -8.5, sliding: true }), p);
    }
    expect([...p, a.drop].every(Number.isFinite)).toBe(true);
  });
});
