import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThumbKeep } from './thumbKeep';

describe('ThumbKeep', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps nothing without a build name (dev server, tests)', async () => {
    const keep = new ThumbKeep('');
    await keep.loaded;
    keep.put('a', new Blob(['x']));
    expect(keep.get('a')).toBeUndefined();
  });

  it('keeps pictures and drops the oldest beyond its limit', async () => {
    vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined });
    const keep = new ThumbKeep('/assets/index-abc.js');
    await keep.loaded;
    for (let i = 0; i < 405; i++) keep.put(`k${i}`, new Blob([String(i)]));
    expect(keep.get('k0')).toBeUndefined();
    expect(keep.get('k4')).toBeUndefined();
    expect(keep.get('k5')).toBeDefined();
    expect(keep.get('k404')).toBeDefined();
  });
});
