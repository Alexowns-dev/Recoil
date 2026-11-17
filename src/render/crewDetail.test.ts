import { describe, expect, it } from 'vitest';
import { crewDetailTexture, prepareCrewDetail } from './crewSurfaces';

/** Texel (x, y) channel R by the design formula (the noise runs on row after row). */
function expectedR(x: number, y: number): number {
  let seed = 0x7265636f;
  for (let i = 0; i <= y * 1024 + x; i++) seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  const noise = (seed >>> 24) / 255 - 0.5;
  const crossing = ((x >> 4) + (y >> 4)) % 2;
  const fibre = Math.sin(((crossing ? x : y) * Math.PI) / 8);
  const broad = Math.sin((x * Math.PI) / 128) * Math.sin((y * Math.PI) / 256);
  return Math.trunc(128 + fibre * 38 + noise * 13 + broad * 8);
}

describe('crew detail made in slices', () => {
  it('gives the same texels as made at once, also across slice borders', async () => {
    let slices = 0;
    // Stops after three slices: the rest is filled when the texture is asked for.
    await Promise.race([
      prepareCrewDetail(async () => {
        slices++;
        if (slices > 3) await new Promise(() => undefined);
      }),
      new Promise((r) => setTimeout(r, 50)),
    ]);
    const data = crewDetailTexture().image.data as Uint8Array;
    for (const [x, y] of [
      [3, 0],
      [1023, 127],
      [0, 128],
      [600, 400],
      [1023, 1023],
    ] as const) {
      expect(data[(y * 1024 + x) * 4]).toBe(expectedR(x, y));
    }
    expect(slices).toBe(4);
  });
});
