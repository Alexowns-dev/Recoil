import type { LevelTheme } from '../sim/types';
import { setKey, themeLayers } from './pbrSurfaceSets';
import type { SurfacePixels } from './textures';

/**
 * The PBR surface layers (`?gfx=next`): loads the packed WebP pairs of a map mood's sets
 * from public/surfaces/sets/ (tools/surfaces.ts) and writes them over those layers of the
 * procedural pixels (in place; the others stay painted), so the level shader, the light bake
 * and the draw calls stay as they are. Decoded with `createImageBitmap` and drawn at the
 * preset's size (512 or 1024); rows are stored bottom-up already. Resolves null when
 * anything fails (the caller keeps the procedural layers).
 */
export async function withPbrSurfaces(
  size: number,
  painted: SurfacePixels,
  theme: LevelTheme,
): Promise<SurfacePixels | null> {
  if (typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined')
    return null;
  try {
    const base = `${import.meta.env.BASE_URL}surfaces/sets/`;
    const layerBytes = size * size * 4;
    const canvas = new OffscreenCanvas(size, size);
    const g = canvas.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    const jobs = themeLayers(theme).flatMap(([layer, set]) =>
      (['detail', 'normal'] as const).map((kind) => ({
        layer,
        kind,
        file: `${setKey(set)}-${kind}`,
      })),
    );
    // Fetched and decoded in parallel; drawn one after another on the one canvas.
    const bitmaps = await Promise.all(
      jobs.map(async ({ file }) => {
        const res = await fetch(`${base}${file}.webp`);
        if (!res.ok) throw new Error(`${file}: ${res.status}`);
        return createImageBitmap(await res.blob(), { colorSpaceConversion: 'none' });
      }),
    );
    // In place: a copy of both arrays (80 MB at 1024 px) left the originals as garbage that
    // a major collection later swept up mid-game (50-130 ms frames, measured).
    const { detail, normal } = painted;
    bitmaps.forEach((bitmap, i) => {
      const { layer, kind } = jobs[i] as (typeof jobs)[number];
      g.clearRect(0, 0, size, size);
      g.drawImage(bitmap, 0, 0, size, size);
      bitmap.close();
      (kind === 'detail' ? detail : normal).set(
        g.getImageData(0, 0, size, size).data,
        layer * layerBytes,
      );
    });
    return { detail, normal };
  } catch {
    return null;
  }
}
