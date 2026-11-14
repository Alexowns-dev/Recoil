import {
  ClampToEdgeWrapping,
  DataArrayTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
} from 'three';
import { Ground } from '../levels/royale/kit';
import type { GroundGrid } from '../sim/types';
import { GROUND_SETS, setKey } from './pbrSurfaceSets';

/**
 * The island's natural ground with the new graphics (glow-up, 2026-11-14): grass, sand,
 * snow, rock and field earth as their own small texture array (512 px, about 13 MB on the
 * GPU with mipmaps), loaded only for a map with a ground grid and not on Low. The level
 * shader reads it for ground cells that have a layer here (`richLayer`) and keeps the
 * shared surface layers for paving, roads and courts. Render only.
 */
export const GroundLayer = { grass: 0, sand: 1, snow: 2, rock: 3, field: 4 } as const;

/** px per layer: the ground is seen at grazing angles, finer texels hardly show. */
const SIZE = 512;

/** Per `Ground` index: its layer here plus one (0: the shared layers, as before). */
const RICH: Partial<Record<number, number>> = {
  [Ground.water]: GroundLayer.sand + 1,
  [Ground.meadow]: GroundLayer.grass + 1,
  [Ground.meadow2]: GroundLayer.grass + 1,
  [Ground.autumn]: GroundLayer.grass + 1,
  [Ground.sand]: GroundLayer.sand + 1,
  [Ground.dune]: GroundLayer.sand + 1,
  [Ground.snow]: GroundLayer.snow + 1,
  [Ground.rock]: GroundLayer.rock + 1,
  [Ground.field]: GroundLayer.field + 1,
};

/** The layer (plus one) a ground cell of kind `index` takes from the ground array. */
export function richLayer(index: number): number {
  return RICH[index] ?? 0;
}

export interface GroundTextures {
  detail: DataArrayTexture;
  normal: DataArrayTexture;
}

let ready: GroundTextures | null = null;

/** The loaded ground array, or null (classic look, Low, not loaded or failed). */
export function groundSurfaces(): GroundTextures | null {
  return ready;
}

function arrayTexture(data: Uint8Array, anisotropy: number): DataArrayTexture {
  const tex = new DataArrayTexture(data, SIZE, SIZE, GROUND_SETS.length);
  tex.format = RGBAFormat;
  tex.type = UnsignedByteType;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Loads the packed ground sets (public/surfaces/sets/, tools/surfaces.ts) once; on any
 * failure the ground keeps the shared layers.
 */
export async function prepareGroundSurfaces(anisotropy: number): Promise<void> {
  if (ready) return;
  if (typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
  try {
    const base = `${import.meta.env.BASE_URL}surfaces/sets/`;
    const canvas = new OffscreenCanvas(SIZE, SIZE);
    const g = canvas.getContext('2d', { willReadFrequently: true });
    if (!g) return;
    const layerBytes = SIZE * SIZE * 4;
    const detail = new Uint8Array(layerBytes * GROUND_SETS.length);
    const normal = new Uint8Array(layerBytes * GROUND_SETS.length);
    const jobs = GROUND_SETS.flatMap((set, layer) =>
      (['detail', 'normal'] as const).map((kind) => ({ layer, kind, file: setKey(set) })),
    );
    const bitmaps = await Promise.all(
      jobs.map(async ({ file, kind }) => {
        const res = await fetch(`${base}${file}-${kind}.webp`);
        if (!res.ok) throw new Error(`${file}: ${res.status}`);
        return createImageBitmap(await res.blob(), { colorSpaceConversion: 'none' });
      }),
    );
    bitmaps.forEach((bitmap, i) => {
      const { layer, kind } = jobs[i] as (typeof jobs)[number];
      g.clearRect(0, 0, SIZE, SIZE);
      g.drawImage(bitmap, 0, 0, SIZE, SIZE);
      bitmap.close();
      (kind === 'detail' ? detail : normal).set(
        g.getImageData(0, 0, SIZE, SIZE).data,
        layer * layerBytes,
      );
    });
    ready = { detail: arrayTexture(detail, anisotropy), normal: arrayTexture(normal, anisotropy) };
  } catch {
    ready = null;
  }
}

/** A ground grid's land as a filtered mask (water 0, land 1) for the sea's shore. */
export interface ShoreMap {
  mask: DataTexture;
  half: number;
}

/**
 * The island's coast for the water shader (glow-up): one texel per ground cell, linearly
 * filtered, so the value runs from 0 to 1 across the coastline and the sea can lay foam
 * and turquoise shallows along it.
 */
export function shoreMap(grid: GroundGrid): ShoreMap {
  const n = grid.count;
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const land = (grid.cells[i] as number) === Ground.water ? 0 : 255;
    data[i * 4] = land;
    data[i * 4 + 3] = 255;
  }
  const mask = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
  mask.magFilter = LinearFilter;
  mask.minFilter = LinearFilter;
  mask.wrapS = ClampToEdgeWrapping;
  mask.wrapT = ClampToEdgeWrapping;
  mask.generateMipmaps = false;
  mask.needsUpdate = true;
  return { mask, half: grid.half };
}
