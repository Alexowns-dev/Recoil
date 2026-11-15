import type { Color, MeshBasicMaterial, MeshStandardMaterial } from 'three';

/** A robot finish as the renderer needs it (locker milestone 2026-11-15). */
export interface FinishLook {
  /** Null: keep the figure's own color / the robot's own glow. */
  body: number | null;
  glow: number | null;
  metal: number;
  rough: number;
  animated?: 'spectrum' | 'molten' | 'nebula';
}

/** Paints a figure: base color, finish and glow. */
export function paintFigure(
  color: Color,
  body: MeshStandardMaterial,
  glow: MeshBasicMaterial | null,
  look: FinishLook,
): void {
  if (look.body !== null) color.setHex(look.body);
  body.metalness = look.metal;
  body.roughness = look.rough;
  if (glow && look.glow !== null) glow.color.setHex(look.glow);
}

/** Moves an animated finish's glow (no allocation: writes into the material's color). */
export function animateGlow(
  glow: MeshBasicMaterial,
  kind: FinishLook['animated'],
  seconds: number,
  seed: number,
): void {
  const t = seconds + seed * 1.7;
  if (kind === 'spectrum') glow.color.setHSL((t * 0.12) % 1, 1, 0.6);
  else if (kind === 'molten')
    glow.color.setHSL(0.04 + 0.04 * Math.sin(t * 2.1), 1, 0.45 + 0.15 * Math.sin(t * 3.3));
  else if (kind === 'nebula') glow.color.setHSL(0.68 + 0.1 * Math.sin(t * 0.6), 0.9, 0.62);
}
