import { afterEach, expect, it, vi } from 'vitest';
import { duel1 } from '../levels/duel1';
import { loadBake } from './bakeStore';
import { bakeCache, prebakeLevel } from './prebake';

vi.mock('./bakeStore', () => ({ loadBake: vi.fn(), saveBake: vi.fn() }));

afterEach(() => {
  bakeCache.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('restores a saved preview bake once, shares concurrent requests and starts no worker', async () => {
  const WorkerMock = vi.fn();
  vi.stubGlobal('Worker', WorkerMock);
  const data = new Uint8Array([255, 200, 0, 255]);
  vi.mocked(loadBake).mockResolvedValue({
    data,
    rects: new Int32Array(4),
    texelSize: new Float32Array(2),
    width: 1,
    height: 1,
    saved: 1,
  });
  const first = prebakeLevel(duel1, 0.2);
  expect(prebakeLevel(duel1, 0.2)).toBe(first);
  await first;
  await prebakeLevel(duel1, 0.2);
  expect(loadBake).toHaveBeenCalledTimes(1);
  expect(WorkerMock).not.toHaveBeenCalled();
  expect([...bakeCache.values()][0]?.texture.image.data).toBe(data);
});
