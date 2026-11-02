import { paintLayers } from './textures';

/** A share of the surface layers to paint (see surfacePrep.ts). */
export interface SurfaceRequest {
  size: number;
  from: number;
  to: number;
}

/** Paints some surface layers off the main thread, while the page shows its loading screen. */
self.onmessage = (e: MessageEvent<SurfaceRequest>) => {
  const { size, from, to } = e.data;
  const { detail, normal } = paintLayers(size, from, to);
  (self as unknown as Worker).postMessage({ from, detail, normal }, [
    detail.buffer,
    normal.buffer,
  ] as ArrayBuffer[]);
};
