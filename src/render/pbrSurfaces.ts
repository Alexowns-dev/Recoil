import { PBR_LAYERS, SURFACE_SETS } from './pbrSurfaceSets';
import type { SurfacePixels } from './textures';

/**
 * The PBR surface layers (`?gfx=next`): loads the packed WebP pairs from public/surfaces/
 * (tools/surfaces.ts) and writes them over the photo-based layers of the procedural
 * pixels (a copy; the others stay painted), so the level shader, the light bake and the
 * draw calls stay as they are. Decoded with `createImageBitmap` and drawn at the preset's
 * size (512 or 1024); rows are stored bottom-up already. Resolves null when anything fails
 * (the caller keeps the procedural layers).
 */
export async function withPbrSurfaces(
  size: number,
  painted: SurfacePixels,
): Promise<SurfacePixels | null> {
  if (typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined')
    return null;
  try {
    const base = `${import.meta.env.BASE_URL}surfaces/`;
    const layerBytes = size * size * 4;
    const canvas = new OffscreenCanvas(size, size);
    const g = canvas.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    const jobs = PBR_LAYERS.flatMap((layer) =>
      (['detail', 'normal'] as const).map((kind) => ({ layer, kind })),
    );
    // Fetched and decoded in parallel; drawn one after another on the one canvas.
    const bitmaps = await Promise.all(
      jobs.map(async ({ layer, kind }) => {
        const name = `${(SURFACE_SETS[layer] as { layer: string }).layer}-${kind}`;
        const res = await fetch(`${base}${name}.webp`);
        if (!res.ok) throw new Error(`${name}: ${res.status}`);
        return createImageBitmap(await res.blob(), { colorSpaceConversion: 'none' });
      }),
    );
    const detail = painted.detail.slice();
    const normal = painted.normal.slice();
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
