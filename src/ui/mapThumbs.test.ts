import { describe, expect, it } from 'vitest';
import { ARENAS } from '../levels/arenas';
import { MAP_THUMBS } from './mapThumbs';

describe('map pictures (v3 M31)', () => {
  it('every map has its picture inside the code (run `npm run thumbs` for a new one)', () => {
    for (const { level } of ARENAS) {
      expect(MAP_THUMBS.get(level.id) ?? `missing: ${level.id}`).toMatch(/^data:image\/jpeg/);
    }
  });
});
