import { CustomToneMapping, ShaderChunk, type WebGLRenderer } from 'three';
import type { LevelTheme } from '../sim/types';
import { gfxMode } from './gfxMode';

/** Color grading per arena mood: gain (per channel), saturation, contrast around mid gray. */
interface Grade {
  gain: [number, number, number];
  saturation: number;
  contrast: number;
}

const GRADES: Record<LevelTheme, Grade> = {
  noon: { gain: [1.03, 1.0, 0.97], saturation: 1.1, contrast: 1.06 },
  sunset: { gain: [1.06, 0.99, 0.93], saturation: 1.12, contrast: 1.07 },
  dusk: { gain: [0.99, 1.0, 1.04], saturation: 1.08, contrast: 1.08 },
  // Foundry: steel and haze, less color, harder contrast.
  industrial: { gain: [1.02, 1.0, 0.98], saturation: 0.9, contrast: 1.12 },
  // Freighter (v3 M29): dusk, warm light against cool shadows, deeper contrast.
  evening: { gain: [1.05, 0.99, 0.95], saturation: 1.1, contrast: 1.1 },
  // Hollow Farm (v3 M31): fresh morning light, lively greens.
  meadow: { gain: [1.05, 1.03, 0.97], saturation: 0.98, contrast: 1.1 },
  // Skyline Hotel (v3 M31): golden hour, warm rooms against a cool sky.
  skyline: { gain: [1.05, 1.0, 0.96], saturation: 1.06, contrast: 1.08 },
};

const STUB = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
const original = ShaderChunk.tonemapping_pars_fragment;

/**
 * Grading inside the tone mapping (v2 M23): every material that tone-maps (all of them)
 * gets the arena's warmth, saturation and contrast for free, then three's Neutral tone
 * mapping. This replaces the post-processing pass that cost too much GPU time. Call before
 * any material of this renderer compiles (the grade is baked into the shader source).
 */
export function useGrading(renderer: WebGLRenderer, theme: LevelTheme): void {
  const g = GRADES[theme];
  const f = (v: number): string => v.toFixed(4);
  ShaderChunk.tonemapping_pars_fragment = original.replace(
    STUB,
    /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
      color *= vec3(${f(g.gain[0])}, ${f(g.gain[1])}, ${f(g.gain[2])});
      float l = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = max(mix(vec3(l), color, ${f(g.saturation)}), 0.0);
      // Contrast in a perceptual-ish space, pivoting on mid gray (0.18 linear).
      color = 0.18 * pow(color / 0.18 + 1e-5, vec3(${f(g.contrast)}));${
        gfxMode() === 'next'
          ? `
      // New graphics (user 2026-11-13: white things too bright): a soft shoulder above
      // 0.8 luminance; darks and mid tones stay exactly as they were.
      float b = dot(color, vec3(0.2126, 0.7152, 0.0722));
      if (b > 0.8) color *= (0.8 + (b - 0.8) * 0.55) / b;`
          : ''
      }
      return NeutralToneMapping(color);
    }`,
  );
  renderer.toneMapping = CustomToneMapping;
}
