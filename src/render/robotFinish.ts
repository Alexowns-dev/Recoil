import type { Color, MeshBasicMaterial, MeshStandardMaterial } from 'three';
import { crewTint } from './figureShader';

/** A robot finish as the renderer needs it (locker milestone 2026-11-15). */
export interface FinishLook {
  /** Null: keep the figure's own color / the robot's own glow. */
  body: number | null;
  glow: number | null;
  metal: number;
  rough: number;
  animated?: 'spectrum' | 'molten' | 'nebula';
}

/**
 * How far a finish dyes a crew robot's garment (the rest keeps its own paint: head, gloves,
 * shoes). Team and role colors dye it fully (`dyeCrew`), so sides stay easy to tell.
 */
export const FINISH_DYE = 0.78;

/** Dyes a crew robot's garment toward `hex` (strength 0: its own colors). */
export function dyeCrew(body: MeshStandardMaterial, hex: number, strength: number): void {
  const tint = crewTint(body);
  tint.color.value.setHex(hex);
  tint.strength.value = strength;
}

/**
 * Paints a figure: base color, finish and glow. A crew robot (`crew`) keeps its own paint
 * and takes the finish as the dye of its garment; Factory (no body color) shows its own.
 */
export function paintFigure(
  color: Color,
  body: MeshStandardMaterial,
  glow: MeshBasicMaterial | null,
  look: FinishLook,
  crew = false,
): void {
  if (crew) dyeCrew(body, look.body ?? 0xffffff, look.body === null ? 0 : FINISH_DYE);
  else if (look.body !== null) color.setHex(look.body);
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
