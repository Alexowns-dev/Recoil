import { describe, expect, it } from 'vitest';
import { ebmlSize, writeWebm } from './webmWriter';

/** Reads an element ID (1-4 bytes, length from the first byte's leading zeros). */
const readId = (b: Uint8Array, at: number): [number, number] => {
  const len = Math.clz32(b[at]!) - 23;
  let id = 0;
  for (let i = 0; i < len; i++) id = id * 256 + b[at + i]!;
  return [id, len];
};
/** Reads one of the writer's 8-byte sizes. */
const readSize = (b: Uint8Array, at: number): number => {
  expect(b[at]).toBe(0x01);
  let n = 0;
  for (let i = 1; i < 8; i++) n = n * 256 + b[at + i]!;
  return n;
};
/** The elements directly inside [from, to): id, content start, content length. */
const children = (b: Uint8Array, from: number, to: number) => {
  const out: { id: number; at: number; size: number }[] = [];
  for (let p = from; p < to;) {
    const [id, len] = readId(b, p);
    const size = readSize(b, p + len);
    out.push({ id, at: p + len + 8, size });
    p += len + 8 + size;
  }
  return out;
};

describe('webmWriter', () => {
  it('writes sizes as 8-byte EBML numbers', () => {
    expect([...ebmlSize(0)]).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
    expect([...ebmlSize(258)]).toEqual([1, 0, 0, 0, 0, 0, 1, 2]);
  });

  it('nests header, segment, clusters and cues that point at the clusters', () => {
    const frames = [0, 33, 67, 100, 133].map((time, i) => ({
      time,
      key: i === 0 || i === 3,
      data: Uint8Array.from([i, i, i]),
    }));
    const file = writeWebm({ codec: 'V_VP9', width: 1920, height: 1080 }, frames, 166);
    const top = children(file, 0, file.length);
    expect(top.map((e) => e.id)).toEqual([0x1a45dfa3, 0x18538067]);
    const segment = top[1]!;
    const inside = children(file, segment.at, segment.at + segment.size);
    expect(inside.map((e) => e.id)).toEqual([
      0x1549a966, 0x1654ae6b, 0x1c53bb6b, 0x1f43b675, 0x1f43b675,
    ]);
    // A new cluster at each key frame, its blocks timed from the cluster.
    const second = children(file, inside[4]!.at, inside[4]!.at + inside[4]!.size);
    expect(second.map((e) => e.id)).toEqual([0xe7, 0xa3, 0xa3]);
    expect(file[second[0]!.at]).toBe(100);
    expect(file[second[1]!.at + 3]).toBe(0x80);
    expect(file[second[2]!.at + 2]).toBe(33);
    // Each cue's cluster position (relative to the segment's content) lands on a cluster.
    const cues = children(file, inside[2]!.at, inside[2]!.at + inside[2]!.size);
    expect(cues).toHaveLength(2);
    for (const [i, cue] of cues.entries()) {
      const [, positions] = children(file, cue.at, cue.at + cue.size);
      const pos = children(file, positions!.at, positions!.at + positions!.size)[1]!;
      let at = 0;
      for (let k = 0; k < 8; k++) at = at * 256 + file[pos.at + k]!;
      expect(segment.at + at).toBe(inside[3 + i]!.at - 12);
    }
  });
});
