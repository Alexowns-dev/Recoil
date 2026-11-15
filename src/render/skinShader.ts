import {
  BufferAttribute,
  Color,
  Matrix3,
  Matrix4,
  Vector3,
  type BufferGeometry,
  type Group,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
} from 'three';
import { SKIN_LIB } from './skinGlslLib';
import { PATTERNS_A, type PatternGlsl } from './skinGlslA';
import { PATTERNS_B } from './skinGlslB';
import type { PatternId } from './skinPatterns';
import type { GunColors } from './gunModels';

const GLSL: Record<string, PatternGlsl> = { ...PATTERNS_A, ...PATTERNS_B };

/** Shared clocks of every skin material: one write per frame moves all of them. */
export const skinClock = { time: { value: 0 }, heat: { value: 0 } };

/** Does a pattern have shader code? (`none` and the CPU-animated `aurora` do not) */
export function hasShader(pattern: PatternId): boolean {
  return GLSL[pattern] !== undefined;
}

/**
 * Bakes each part's vertex positions and normals in the gun's own space into `skinPos` and
 * `skinNrm`, so a pattern runs across the parts as one surface and moves with the gun.
 * Only meshes drawn with one of `materials` (the gun's paint, trim and metal).
 */
export function bakeSkinSpace(root: Group, materials: readonly Material[]): void {
  root.updateMatrixWorld(true);
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  const m = new Matrix4();
  const n = new Matrix3();
  const v = new Vector3();
  const seen = new Set<BufferGeometry>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !materials.includes(mesh.material as Material)) return;
    if (seen.has(mesh.geometry)) mesh.geometry = mesh.geometry.clone();
    const g = mesh.geometry;
    seen.add(g);
    m.multiplyMatrices(toRoot, mesh.matrixWorld);
    n.getNormalMatrix(m);
    const pos = g.getAttribute('position');
    const nrm = g.getAttribute('normal');
    const p = new Float32Array(pos.count * 3);
    const q = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      p.set([v.x, v.y, v.z], i * 3);
      if (nrm) v.fromBufferAttribute(nrm, i).applyMatrix3(n).normalize();
      else v.set(0, 1, 0);
      q.set([v.x, v.y, v.z], i * 3);
    }
    g.setAttribute('skinPos', new BufferAttribute(p, 3));
    g.setAttribute('skinNrm', new BufferAttribute(q, 3));
  });
}

/** 0: painted body, 1: dark frame, 2: metal trim. */
export type SkinRole = 0 | 1 | 2;

/**
 * Puts a pattern on one of a gun's materials (or takes it off with `none`). The program is
 * cached per pattern, so every gun with the same pattern shares it.
 */
export function applySkin(
  material: MeshStandardMaterial,
  pattern: PatternId,
  role: SkinRole,
  colors: GunColors,
): void {
  const code = GLSL[pattern];
  material.userData.skinPattern = pattern;
  if (!code) {
    material.onBeforeCompile = () => undefined;
    material.customProgramCacheKey = () => 'skin-none';
    material.needsUpdate = true;
    return;
  }
  const uniforms = {
    uSkinTime: skinClock.time,
    uSkinHeat: skinClock.heat,
    uSkinRole: { value: role },
    uSkinLight: { value: new Color(colors.light) },
    uSkinDark: { value: new Color(colors.dark) },
    uSkinMetal: { value: new Color(colors.metal) },
    uSkinCore: { value: new Color(colors.core) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 skinPos;\nattribute vec3 skinNrm;\nvarying vec3 vSkinP;\nvarying vec3 vSkinN;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvSkinP = skinPos;\nvSkinN = skinNrm;',
      );
    const fn = (name: string, body = ''): string =>
      `void ${name}(inout vec3 col, inout float rough, inout float metal, inout vec3 emit, inout vec3 nrm, vec3 P, vec3 N, float fres, float t) {\n${body}\n}\n`;
    const post = code.post ? `vec3 skinPost(vec3 c, float fres) {\n${code.post}\n}\n` : '';
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n${SKIN_LIB}\n${fn('skinBody', code.body)}${fn('skinTrim', code.trim)}${post}`,
      )
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${APPLY}`);
    if (code.post) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `{ float skF = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);\n  outgoingLight = skinPost(outgoingLight, skF); }\n#include <opaque_fragment>`,
      );
    }
  };
  material.customProgramCacheKey = () => `skin-${pattern}`;
  material.needsUpdate = true;
}

/** Runs the pattern after the emissive map: albedo, roughness, metalness, glow and normal. */
const APPLY = `{
  vec3 skN = normalize(vSkinN + vec3(1e-5));
  float skFres = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  vec3 skCol = diffuseColor.rgb;
  float skRough = roughnessFactor;
  float skMetal = metalnessFactor;
  vec3 skEmit = vec3(0.0);
  vec3 skNrm = normal;
  if (uSkinRole < 1.5) {
    skinBody(skCol, skRough, skMetal, skEmit, skNrm, vSkinP, skN, skFres, uSkinTime);
    if (uSkinRole > 0.5) { skCol *= 0.45; skEmit *= 0.7; }
  } else {
    skinTrim(skCol, skRough, skMetal, skEmit, skNrm, vSkinP, skN, skFres, uSkinTime);
  }
  diffuseColor.rgb = skCol;
  roughnessFactor = clamp(skRough, 0.04, 1.0);
  metalnessFactor = clamp(skMetal, 0.0, 1.0);
  totalEmissiveRadiance += skEmit;
  normal = normalize(skNrm);
}`;
