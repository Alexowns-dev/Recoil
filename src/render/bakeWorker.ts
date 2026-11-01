import { Vector3 } from 'three';
import type { Box } from '../sim/types';
import { bakeLight, type BoxLike } from './lightmap';

/** A light bake request (see `prebakeLevel` in levelMesh.ts). */
export interface BakeRequest {
  key: string;
  boxes: BoxLike[];
  occluders: Box[];
  sun: [number, number, number];
  texel: number;
}

/** Bakes off the main thread, so the menu keeps turning while the next arena gets ready. */
self.onmessage = (e: MessageEvent<BakeRequest>) => {
  const { key, boxes, occluders, sun, texel } = e.data;
  const bake = bakeLight(boxes, occluders, new Vector3(...sun), texel);
  const data = bake.texture.image.data as Uint8Array;
  const { rects, texelSize, width, height } = bake;
  const transfer = [data.buffer, rects.buffer, texelSize.buffer] as ArrayBuffer[];
  (self as unknown as Worker).postMessage({ key, data, rects, texelSize, width, height }, transfer);
};
