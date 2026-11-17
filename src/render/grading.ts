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
/** The grade's uniform: [0] gain, [1] (saturation, contrast, unused). */
const UNIFORM = 'recoilGrade';

/**
 * A grade's six numbers as the shader gets them: rounded to 4 decimals like the literals the
 * grade was once written into the shader with, so the math is the same.
 */
const valueCache = new Map<LevelTheme, Float32Array>();
export function gradeValues(theme: LevelTheme): Float32Array {
  const known = valueCache.get(theme);
  if (known) return known;
  const g = GRADES[theme];
  const r = (v: number): number => Number(v.toFixed(4));
  const v = new Float32Array([
    r(g.gain[0]),
    r(g.gain[1]),
    r(g.gain[2]),
    r(g.saturation),
    r(g.contrast),
    0,
  ]);
  valueCache.set(theme, v);
  return v;
}

/** The tone mapping chunk with the grade read from `recoilGrade` (the same for every mood). */
const chunkCache = new Map<boolean, string>();
export function gradeChunk(next: boolean): string {
  const known = chunkCache.get(next);
  if (known) return known;
  const chunk = original.replace(
    STUB,
    /* glsl */ `uniform vec3 ${UNIFORM}[ 2 ];
    vec3 CustomToneMapping( vec3 color ) {
      color *= ${UNIFORM}[ 0 ];
      float l = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = max(mix(vec3(l), color, ${UNIFORM}[ 1 ].x), 0.0);
      // Contrast in a perceptual-ish space, pivoting on mid gray (0.18 linear).
      color = 0.18 * pow(color / 0.18 + 1e-5, vec3(${UNIFORM}[ 1 ].y));${
        next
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
  chunkCache.set(next, chunk);
  return chunk;
}

/** Per GL context: the grade in force and what each program last got. */
interface GradeState {
  values: Float32Array;
  version: number;
  current: WebGLProgram | null;
  location: WeakMap<WebGLProgram, WebGLUniformLocation | null>;
  sent: WeakMap<WebGLProgram, number>;
}
const states = new WeakMap<WebGL2RenderingContext, GradeState>();

/**
 * Sends the grade to every program as it is put to use: three only uploads the uniforms of a
 * material's own list, and this one is in every tone-mapped program. Wraps `useProgram` of the
 * renderer's context once; a program gets the numbers when it is used and they changed since.
 */
function install(gl: WebGL2RenderingContext): GradeState {
  const known = states.get(gl);
  if (known) return known;
  const s: GradeState = {
    values: new Float32Array(6),
    version: 0,
    current: null,
    location: new WeakMap(),
    sent: new WeakMap(),
  };
  states.set(gl, s);
  const use = gl.useProgram.bind(gl);
  gl.useProgram = (program: WebGLProgram | null): void => {
    use(program);
    s.current = program;
    if (program) send(gl, s, program);
  };
  return s;
}

function send(gl: WebGL2RenderingContext, s: GradeState, program: WebGLProgram): void {
  if (s.sent.get(program) === s.version) return;
  let at = s.location.get(program);
  if (at === undefined) {
    // First use: the program is linked by now (three reads its uniforms right after).
    at = gl.getUniformLocation(program, `${UNIFORM}[0]`);
    s.location.set(program, at);
  }
  if (at) gl.uniform3fv(at, s.values);
  s.sent.set(program, s.version);
}

/**
 * Grading inside the tone mapping (v2 M23): every material that tone-maps (all of them)
 * gets the arena's warmth, saturation and contrast for free, then three's Neutral tone
 * mapping. This replaces the post-processing pass that cost too much GPU time.
 *
 * Since the stutter pass (2026-11-17) the grade is a uniform, not numbers written into the
 * shader: every arena uses the same programs, so a map switch compiles nothing new (Firefox
 * builds each program on the main thread, 35-138 ms each, five per arena). Same numbers, same
 * math. Call before drawing with `theme`'s grade; cheap to call every frame.
 */
export function useGrading(renderer: WebGLRenderer, theme: LevelTheme): void {
  const chunk = gradeChunk(gfxMode() === 'next');
  if (ShaderChunk.tonemapping_pars_fragment !== chunk)
    ShaderChunk.tonemapping_pars_fragment = chunk;
  renderer.toneMapping = CustomToneMapping;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const s = install(gl);
  const v = gradeValues(theme);
  let same = s.version > 0;
  for (let i = 0; i < 6 && same; i++) same = s.values[i] === v[i];
  if (same) return;
  s.values.set(v);
  s.version++;
  // The program in use now gets them at once (three binds it again only when it changes).
  if (s.current) send(gl, s, s.current);
}
