import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig } from '../sim/config';
import {
  decodeGhost,
  encodeGhost,
  isDefaultConfig,
  medalFor,
  parseRecord,
  serializeRecord,
} from './records';

describe('records', () => {
  it('round-trip a run with its ghost bit-exactly', () => {
    const ghost = new Float32Array([0, 0.1, -3.25, 1e-7, 12345.678, -0]);
    const json = serializeRecord({ ticks: 1800, splits: [0, 600, 1800], ghost });
    const back = parseRecord(json)!;
    expect(back.ticks).toBe(1800);
    expect(back.splits).toEqual([0, 600, 1800]);
    expect(Array.from(back.ghost)).toEqual(Array.from(ghost));
  });

  it('encode ghosts compactly', () => {
    const ghost = new Float32Array(45 * 30 * 3); // a 45 s run
    expect(encodeGhost(ghost).length).toBeLessThan(25_000);
    expect(decodeGhost(encodeGhost(ghost))).toHaveLength(ghost.length);
  });

  it('ignore broken storage entries', () => {
    expect(parseRecord(null)).toBeNull();
    expect(parseRecord('{nope')).toBeNull();
    expect(parseRecord('{"ticks":"fast"}')).toBeNull();
  });

  it('only accept untuned configs for records', () => {
    expect(isDefaultConfig(cloneConfig(defaultConfig))).toBe(true);
    const tuned = cloneConfig(defaultConfig);
    tuned.guns[0]!.recoilImpulse = 9.5;
    expect(isDefaultConfig(tuned)).toBe(false);
  });

  it('pick the best medal reached', () => {
    const medals = { gold: 30, silver: 38, bronze: 48 };
    expect(medalFor(29.99, medals)).toBe('gold');
    expect(medalFor(30, medals)).toBe('gold');
    expect(medalFor(30.01, medals)).toBe('silver');
    expect(medalFor(48, medals)).toBe('bronze');
    expect(medalFor(48.5, medals)).toBeNull();
  });
});
