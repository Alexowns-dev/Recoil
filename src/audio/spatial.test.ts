import { describe, expect, it } from 'vitest';
import type { Box } from '../sim/types';
import { occlusion } from './occlusion';
import { VoiceBook } from './spatial';

describe('spatial voice pool (2026-11-14)', () => {
  it('uses free voices, then steals only the quietest for a clearly louder sound', () => {
    const book = new VoiceBook(3);
    expect(book.take(0, 0.5, 1)).toBe(0);
    expect(book.take(0, 0.2, 1)).toBe(1);
    expect(book.take(0, 0.8, 1)).toBe(2);
    expect(book.busy(0.5)).toBe(3);
    // Full: a sound barely louder than the quietest (0.2) is dropped ...
    expect(book.take(0.5, 0.25, 1)).toBe(-1);
    // ... a clearly louder one takes the quietest voice.
    expect(book.take(0.5, 0.6, 1)).toBe(1);
    // Voices come free when their hold ends.
    expect(book.busy(1.2)).toBe(1);
    expect(book.take(1.2, 0.01, 0.1)).toBe(0);
  });
});

function wall(min: [number, number, number], max: [number, number, number]): Box {
  return {
    min: { x: min[0], y: min[1], z: min[2] },
    max: { x: max[0], y: max[1], z: max[2] },
    material: 'wall',
  };
}

describe('occlusion (2026-11-14)', () => {
  const ear = { x: 0, y: 1.6, z: 0 };
  const floor = wall([-50, -1, -50], [50, 0, 50]);

  it('is open with nothing between, also over the floor the source stands on', () => {
    expect(occlusion([floor], ear, 0, 0.9, -20)).toBe(0);
  });

  it('is full behind a high wall and half behind a low one', () => {
    const high = wall([-5, 0, -11], [5, 6, -10]);
    const low = wall([-5, 0, -11], [5, 1.5, -10]);
    expect(occlusion([floor, high], ear, 0, 1.6, -20)).toBe(1);
    expect(occlusion([floor, low], ear, 0, 1.0, -20)).toBe(0.5);
    // Beside the wall: open again.
    expect(occlusion([floor, high], ear, 20, 1.6, -20)).toBe(0);
  });

  it('is full through a floor (someone below)', () => {
    const storey = wall([-10, 3, -10], [10, 3.3, 10]);
    expect(occlusion([floor, storey], { x: 0, y: 5, z: 0 }, 2, 1.6, 2)).toBe(1);
  });
});
