import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  type Material,
  type MeshBasicMaterial,
  type MeshLambertMaterial,
  type MeshStandardMaterial,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FigureKind } from './style';

/**
 * Animated parts. Each rotates about the X axis (forward/back) around its own pivot;
 * head and arms also follow the torso, shins (with the feet) follow their thigh.
 * Index = slot in the pose uniform.
 */
export const Part = {
  torso: 0,
  head: 1,
  armL: 2,
  armR: 3,
  legL: 4,
  legR: 5,
  /** Moves only with the whole figure (pelvis, classic block). */
  fixed: 6,
  /** Lower legs: bend at the knee (negative = heel back). */
  shinL: 7,
  shinR: 8,
  /**
   * The three guns in the right hand (M16). Their pose value is a scale (0 hidden, 1
   * shown) around the hand; they follow the right arm.
   */
  gunPistol: 9,
  gunSniper: 10,
  gunSmg: 11,
  /** The knife (M22). */
  gunKnife: 12,
} as const;
export const PART_COUNT = 13;
/** First gun part; gun `WeaponId` w is part `FIRST_GUN + w`. */
export const FIRST_GUN = Part.gunPistol;
/** The right hand, where guns are held and scale from. */
const HAND: [number, number, number] = [0.36, 0.8, 0];
/** Hip height of the legs in design units (the shins' second joint). */
const HIP_Y = 0.86;
/** Slot in the pose after the part angles: the upper body's twist about the vertical axis. */
export const TWIST = PART_COUNT;
/**
 * Slots for the arms turning in at the shoulder (radians about the vertical axis, M19):
 * aiming, the left hand reaches across to the gun (two-handed hold).
 */
export const ARM_YAW_L = PART_COUNT + 1;
export const ARM_YAW_R = PART_COUNT + 2;
const POSE_SIZE = PART_COUNT + 3;

/** Where each part turns (design units: 1.8 m tall, 0.8 m wide body, origin at the feet). */
const PIVOTS: readonly [number, number, number][] = [
  [0, 0.95, 0],
  [0, 1.52, 0],
  [-0.36, 1.42, 0],
  [0.36, 1.42, 0],
  [-0.15, HIP_Y, 0],
  [0.15, HIP_Y, 0],
  [0, 0, 0],
  [-0.15, 0.45, 0],
  [0.15, 0.45, 0],
  HAND,
  HAND,
  HAND,
  HAND,
];

/** [part, width, height, depth, x, y (center), z, shade]; -Z is the front. Shade 1 = main color. */
export type Block = [number, number, number, number, number, number, number, number];

export interface FigureGeometry {
  /** Lit, flashes on hits; vertex colors darken the frame parts. */
  body: BufferGeometry;
  /** Unlit glowing parts (eyes, core, classic visor), or null. */
  glow: BufferGeometry | null;
  /** The blocks, for the break-apart effect (design units scaled to the body). */
  pieces: { size: [number, number, number]; center: [number, number, number]; shade: number }[];
}

/** Shade of frame and joint parts relative to the main color. */
export const FRAME = 0.32;

export const FIGURES: Record<FigureKind, { body: Block[]; glow: Block[] }> = {
  // Pre-M10 look: one block with a visor.
  block: {
    body: [[Part.fixed, 0.8, 1.8, 0.8, 0, 0.9, 0, 1]],
    glow: [[Part.fixed, 0.68, 0.18, 0.1, 0, 1.5, -0.43, 1]],
  },
  // Sky Isles automaton: stone plates on a dark frame, glowing eye slit and core.
  robot: {
    body: [
      [Part.legL, 0.18, 0.42, 0.22, -0.15, 0.64, 0, FRAME],
      [Part.shinL, 0.26, 0.38, 0.32, -0.15, 0.25, -0.01, 1],
      [Part.shinL, 0.24, 0.08, 0.38, -0.15, 0.04, -0.05, FRAME],
      [Part.legR, 0.18, 0.42, 0.22, 0.15, 0.64, 0, FRAME],
      [Part.shinR, 0.26, 0.38, 0.32, 0.15, 0.25, -0.01, 1],
      [Part.shinR, 0.24, 0.08, 0.38, 0.15, 0.04, -0.05, FRAME],
      [Part.fixed, 0.44, 0.16, 0.3, 0, 0.9, 0, FRAME],
      [Part.torso, 0.36, 0.2, 0.28, 0, 1.06, 0, FRAME],
      [Part.torso, 0.64, 0.36, 0.5, 0, 1.33, 0, 1],
      [Part.torso, 0.2, 0.12, 0.34, -0.36, 1.48, 0, 1],
      [Part.torso, 0.2, 0.12, 0.34, 0.36, 1.48, 0, 1],
      [Part.head, 0.12, 0.06, 0.12, 0, 1.54, 0, FRAME],
      [Part.head, 0.36, 0.24, 0.36, 0, 1.68, 0, 1],
      [Part.armL, 0.12, 0.3, 0.14, -0.36, 1.27, 0, FRAME],
      [Part.armL, 0.16, 0.32, 0.2, -0.36, 0.95, -0.02, 1],
      [Part.armR, 0.12, 0.3, 0.14, 0.36, 1.27, 0, FRAME],
      [Part.armR, 0.16, 0.32, 0.2, 0.36, 0.95, -0.02, 1],
      // v2 M23 armor details: chest plate, backpack with vents, shoulder pads, belt, knee
      // caps, forearm plates, a visor frame and ear pods (with glowing lights).
      [Part.torso, 0.46, 0.2, 0.04, 0, 1.3, -0.265, 1.12],
      [Part.torso, 0.4, 0.3, 0.12, 0, 1.32, 0.3, FRAME],
      [Part.torso, 0.3, 0.035, 0.02, 0, 1.42, 0.37, 0.6],
      [Part.torso, 0.3, 0.035, 0.02, 0, 1.24, 0.37, 0.6],
      [Part.torso, 0.2, 0.05, 0.36, -0.36, 1.56, 0, 1.12],
      [Part.torso, 0.2, 0.05, 0.36, 0.36, 1.56, 0, 1.12],
      [Part.fixed, 0.48, 0.05, 0.34, 0, 0.98, 0, 0.55],
      [Part.shinL, 0.2, 0.1, 0.05, -0.15, 0.4, -0.185, 1.12],
      [Part.shinR, 0.2, 0.1, 0.05, 0.15, 0.4, -0.185, 1.12],
      [Part.armL, 0.17, 0.14, 0.04, -0.36, 0.98, -0.13, 1.12],
      [Part.armR, 0.17, 0.14, 0.04, 0.36, 0.98, -0.13, 1.12],
      [Part.head, 0.34, 0.09, 0.03, 0, 1.7, -0.185, FRAME],
      [Part.head, 0.05, 0.12, 0.14, -0.2, 1.68, 0, FRAME],
      [Part.head, 0.05, 0.12, 0.14, 0.2, 1.68, 0, FRAME],
      // Guns, held along the forearm: they point forward when the arm aims (-Z in this
      // rest pose is up when aiming, +Z is down).
      [Part.gunPistol, 0.08, 0.34, 0.11, 0.36, 0.63, -0.04, FRAME],
      [Part.gunSniper, 0.06, 0.8, 0.08, 0.36, 0.42, -0.04, FRAME],
      [Part.gunSniper, 0.09, 0.2, 0.13, 0.36, 0.86, -0.02, 1],
      [Part.gunSniper, 0.06, 0.26, 0.07, 0.36, 0.62, -0.13, FRAME],
      [Part.gunSmg, 0.09, 0.42, 0.12, 0.36, 0.61, -0.04, FRAME],
      [Part.gunSmg, 0.06, 0.09, 0.17, 0.36, 0.7, 0.1, 1],
      [Part.gunKnife, 0.03, 0.1, 0.05, 0.36, 0.8, -0.02, 1],
      [Part.gunKnife, 0.014, 0.3, 0.06, 0.36, 0.6, -0.03, FRAME],
    ],
    glow: [
      [Part.head, 0.26, 0.05, 0.02, 0, 1.7, -0.19, 1],
      [Part.torso, 0.14, 0.14, 0.03, 0, 1.3, -0.29, 1],
      [Part.torso, 0.12, 0.1, 0.02, 0, 1.33, 0.37, 1],
      [Part.torso, 0.06, 0.02, 0.02, -0.36, 1.5, -0.18, 1],
      [Part.torso, 0.06, 0.02, 0.02, 0.36, 1.5, -0.18, 1],
      [Part.head, 0.012, 0.05, 0.05, 0.226, 1.68, 0, 1],
      [Part.head, 0.012, 0.05, 0.05, -0.226, 1.68, 0, 1],
      [Part.gunPistol, 0.03, 0.22, 0.012, 0.36, 0.6, -0.1, 1],
      [Part.gunSniper, 0.04, 0.02, 0.05, 0.36, 0.5, -0.13, 1],
      [Part.gunSniper, 0.025, 0.5, 0.012, 0.36, 0.4, -0.085, 1],
      [Part.gunSmg, 0.03, 0.3, 0.012, 0.36, 0.6, -0.105, 1],
      [Part.gunKnife, 0.016, 0.26, 0.008, 0.36, 0.6, 0.0, 1],
    ],
  },
};

function build(blocks: readonly Block[], sx: number, sy: number, shaded: boolean): BufferGeometry {
  const parts = blocks.map(([part, w, h, d, x, y, z, shade]) => {
    const g = new BoxGeometry(w * sx, h * sy, d * sx).translate(x * sx, y * sy, z * sx);
    const n = g.getAttribute('position').count;
    const pivot = PIVOTS[part] as [number, number, number];
    const partAttr = new Float32Array(n).fill(part);
    const pivotAttr = new Float32Array(n * 3);
    const colorAttr = new Float32Array(n * 3).fill(shade);
    for (let i = 0; i < n; i++) pivotAttr.set([pivot[0] * sx, pivot[1] * sy, pivot[2] * sx], i * 3);
    g.setAttribute('aPart', new BufferAttribute(partAttr, 1));
    g.setAttribute('aPivot', new BufferAttribute(pivotAttr, 3));
    if (shaded) g.setAttribute('color', new BufferAttribute(colorAttr, 3));
    g.deleteAttribute('uv');
    return g;
  });
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('figure parts do not merge');
  return merged;
}

/**
 * Procedural figures (docs/DESIGN.md), built for a body of `height` x `width` (the hit box;
 * the figure only looks different, it never changes collisions). Each figure is two merged
 * meshes, so it costs two draw calls; the parts move in the vertex shader (see posable).
 */
export function createFigure(
  kind: FigureKind,
  width: number,
  height: number,
  blocks: { body: readonly Block[]; glow: readonly Block[] } = FIGURES[kind],
): FigureGeometry {
  const sx = width / 0.8;
  const sy = height / 1.8;
  const f = blocks;
  return {
    body: build(f.body, sx, sy, true),
    glow: f.glow.length > 0 ? build(f.glow, sx, sy, false) : null,
    // Guns are not part of the break-apart (only the held one is visible).
    pieces: f.body
      .filter(([part]) => part < FIRST_GUN)
      .map(([, w, h, d, x, y, z, shade]) => ({
        size: [w * sx, h * sy, d * sx],
        center: [x * sx, y * sy, z * sx],
        shade,
      })),
  };
}

/**
 * Per-figure pose: one angle per part (radians about X, + swings forward / looks up), then
 * the upper body's twist (radians about the vertical axis, see TWIST).
 */
export type Pose = Float32Array;

export function createPose(): Pose {
  return new Float32Array(POSE_SIZE);
}

const poseShader = /* glsl */ `
  attribute float aPart;
  attribute vec3 aPivot;
  uniform float uPose[${POSE_SIZE}];
  uniform vec3 uTorsoPivot;
  uniform vec3 uArmPivot;
  uniform float uHipY;
  vec3 rotX(vec3 v, float a) {
    float s = sin(a);
    float c = cos(a);
    return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
  }
  vec3 rotY(vec3 v, float a) {
    float s = sin(a);
    float c = cos(a);
    return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
  }
  // Own joint first, then head and arms follow the torso, then the whole upper body
  // twists on the hip (the legs keep pointing where the figure runs).
  vec3 posePoint(vec3 p) {
    int part = int(aPart + 0.5);
    if (part >= ${FIRST_GUN}) {
      // A gun: shown at its scale around the hand, then it moves like the right arm.
      p = aPivot + (p - aPivot) * uPose[part];
      p = uArmPivot + rotX(p - uArmPivot, uPose[${Part.armR}]);
      p = uArmPivot + rotY(p - uArmPivot, uPose[${ARM_YAW_R}]);
      part = ${Part.armR};
    } else {
      p = aPivot + rotX(p - aPivot, uPose[part]);
      // Arms also turn in at the shoulder.
      if (part == ${Part.armL}) p = aPivot + rotY(p - aPivot, uPose[${ARM_YAW_L}]);
      if (part == ${Part.armR}) p = aPivot + rotY(p - aPivot, uPose[${ARM_YAW_R}]);
    }
    if (part >= 7) {
      // Shin: the knee bend first, then the thigh's swing at the hip.
      vec3 hip = vec3(aPivot.x, uHipY, aPivot.z);
      p = hip + rotX(p - hip, uPose[part - 3]);
    }
    if (part >= 1 && part <= 3) p = uTorsoPivot + rotX(p - uTorsoPivot, uPose[0]);
    if (part <= 3) p = rotY(p, uPose[${PART_COUNT}]);
    return p;
  }
  vec3 poseNormal(vec3 n) {
    int part = int(aPart + 0.5);
    if (part >= ${FIRST_GUN}) part = ${Part.armR};
    n = rotX(n, uPose[part]);
    if (part == ${Part.armL}) n = rotY(n, uPose[${ARM_YAW_L}]);
    if (part == ${Part.armR}) n = rotY(n, uPose[${ARM_YAW_R}]);
    if (part >= 7) n = rotX(n, uPose[part - 3]);
    if (part >= 1 && part <= 3) n = rotX(n, uPose[0]);
    if (part <= 3) n = rotY(n, uPose[${PART_COUNT}]);
    return n;
  }
`;

/**
 * Makes a standard material pose its figure from `pose` (vertex animation: one draw call
 * per mesh however many parts move). `width`/`height` as in createFigure.
 */
export function posable<M extends MeshLambertMaterial | MeshStandardMaterial | MeshBasicMaterial>(
  material: M,
  pose: Pose,
  height: number,
): M {
  const [, pivotY] = PIVOTS[Part.torso] as [number, number, number];
  const torsoPivot = { value: [0, pivotY * (height / 1.8), 0] };
  const [ax, ay, az] = PIVOTS[Part.armR] as [number, number, number];
  const armPivot = { value: [ax * (height / 1.8), ay * (height / 1.8), az] };
  (material as Material).onBeforeCompile = (shader) => {
    shader.uniforms.uPose = { value: pose };
    shader.uniforms.uTorsoPivot = torsoPivot;
    shader.uniforms.uArmPivot = armPivot;
    shader.uniforms.uHipY = { value: HIP_Y * (height / 1.8) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${poseShader}`)
      .replace(
        '#include <beginnormal_vertex>',
        '#include <beginnormal_vertex>\nobjectNormal = poseNormal(objectNormal);',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed = posePoint(transformed);',
      );
  };
  (material as Material).customProgramCacheKey = () => 'posable-figure';
  return material;
}
