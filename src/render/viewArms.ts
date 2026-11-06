import {
  CylinderGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Group,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Where one hand grips a gun (model space) and where its forearm leaves the view. */
export interface ArmPose {
  hand: [number, number, number];
  elbow: [number, number, number];
}

/**
 * The player's arms (v2 M27: rounded, not boxy): a gloved fist with four curled fingers
 * and a thumb around the grip, a knuckle plate, a cuff with a thin glowing seam and a
 * round sleeve to the elbow.
 */
const GLOVE = 0x2a2e34;
const SLEEVE = 0x3a3f46;
const PLATE = 0x4c525a;

const Z = new Vector3(0, 0, 1);
const UP = new Vector3(0, 1, 0);
const Y = new Vector3(0, 1, 0);

/** Orients a geometry built along `along` (+Z) so it runs from `a` to `b`. */
function place(source: BufferGeometry, a: Vector3, b: Vector3, along = Z): BufferGeometry {
  // Rounded boxes come without an index, tubes with one: all non-indexed, so they merge.
  const geo = source.index ? source.toNonIndexed() : source;
  const dir = new Vector3().subVectors(b, a).normalize();
  geo.applyQuaternion(new Quaternion().setFromUnitVectors(along, dir));
  const mid = a.clone().add(b).multiplyScalar(0.5);
  geo.translate(mid.x, mid.y, mid.z);
  geo.deleteAttribute('uv');
  return geo;
}

/** A rounded block from `a` to `b`. */
function block(a: Vector3, b: Vector3, w: number, h: number, r: number): BufferGeometry {
  const len = Math.max(0.002, a.distanceTo(b));
  return place(new RoundedBoxGeometry(w, h, len, 2, Math.min(r, w / 2, h / 2, len / 2)), a, b);
}

/** A tube (sleeve, thumb) from `a` (radius `ra`) to `b` (radius `rb`). */
function tube(a: Vector3, b: Vector3, ra: number, rb: number): BufferGeometry {
  const geo = new CylinderGeometry(rb, ra, Math.max(0.002, a.distanceTo(b)), 14, 1, false);
  return place(geo, a, b, Y);
}

interface ArmParts {
  glove: BufferGeometry[];
  sleeve: BufferGeometry[];
  plate: BufferGeometry[];
  glow: BufferGeometry[];
}

function arm(pose: ArmPose, out: ArmParts, side: number): void {
  const hand = new Vector3(...pose.hand);
  const elbow = new Vector3(...pose.elbow);
  const along = new Vector3().subVectors(elbow, hand).normalize();
  const across = new Vector3().crossVectors(along, UP).normalize();
  const up = new Vector3().crossVectors(across, along).normalize();
  const at = (d: number, x = 0, y = 0): Vector3 =>
    hand.clone().addScaledVector(along, d).addScaledVector(across, x).addScaledVector(up, y);
  // The back of the hand, a little high so the grip runs through the closed fingers.
  out.glove.push(block(at(-0.03, 0, 0.008), at(0.055, 0, 0.004), 0.064, 0.05, 0.016));
  // Four curled fingers in a row under the grip (what reads as a hand around it).
  for (let f = 0; f < 4; f++) {
    const x = (f - 1.5) * 0.0145;
    out.glove.push(block(at(-0.04, x, -0.022), at(-0.012, x, -0.03), 0.0135, 0.02, 0.0065));
  }
  // The thumb along the outer side, its tip forward.
  out.glove.push(tube(at(0.03, 0.03 * side, 0.004), at(-0.025, 0.026 * side, 0.016), 0.011, 0.009));
  // A soft knuckle plate on the back of the hand.
  out.plate.push(block(at(-0.018, 0, 0.03), at(0.014, 0, 0.03), 0.042, 0.008, 0.004));
  // Cuff with the glowing seam, then the round sleeve to the elbow.
  out.sleeve.push(tube(at(0.055), at(0.09), 0.037, 0.04));
  out.glow.push(tube(at(0.09), at(0.096), 0.0405, 0.0405));
  out.sleeve.push(tube(at(0.096), elbow, 0.038, 0.046));
}

/**
 * First-person hands for a gun model (M19): the right hand on the grip, the left one on
 * the fore-end or under the pistol grip. They are part of the model, so they follow every
 * pose (aim, switch, reload, kick). Merged per material: four draw calls for both arms.
 */
export function addViewArms(
  gun: Group,
  right: ArmPose,
  left: ArmPose | null,
  glowColor: number,
): void {
  const parts: ArmParts = { glove: [], sleeve: [], plate: [], glow: [] };
  arm(right, parts, 1);
  if (left) arm(left, parts, -1);
  addArmMeshes(gun, parts, glowColor);
}

/** Wraps the right hand around a knife handle along Z, with the blade toward -Z. */
export function addKnifeArm(armRoot: Group, grip: Group, pose: ArmPose, glowColor: number): void {
  const point = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
  const glove = [block(point(0.027, 0.01, -0.04), point(0.027, 0.01, 0.046), 0.04, 0.042, 0.014)];
  for (const z of [-0.033, -0.012, 0.009, 0.03]) {
    const knuckle = point(0.034, -0.006, z);
    const bend = point(0.019, -0.022, z);
    const curl = point(-0.016, -0.021, z);
    glove.push(
      tube(knuckle, bend, 0.0095, 0.0095),
      tube(bend, curl, 0.0095, 0.0085),
      tube(curl, point(-0.021, -0.003, z), 0.0085, 0.0075),
    );
  }
  const thumb = point(0.006, 0.026, -0.026);
  glove.push(
    tube(point(0.032, 0.02, 0.019), thumb, 0.012, 0.01),
    tube(thumb, point(-0.016, 0.018, -0.034), 0.01, 0.008),
    block(point(0, 0, 0.031), point(0, 0, 0.062), 0.046, 0.046, 0.013),
  );
  const plate = [
    block(point(0.046, 0.008, -0.029), point(0.046, 0.008, 0.023), 0.007, 0.028, 0.003),
  ];
  addArmMeshes(grip, { glove, plate, sleeve: [], glow: [] }, glowColor);

  const wrist = new Vector3(...pose.hand);
  const elbow = new Vector3(...pose.elbow);
  const cuff = wrist.clone().lerp(elbow, 0.12);
  const seam = wrist.clone().lerp(elbow, 0.133);
  addArmMeshes(
    armRoot,
    {
      glove: [],
      plate: [],
      sleeve: [tube(wrist, cuff, 0.023, 0.034), tube(seam, elbow, 0.034, 0.044)],
      glow: [tube(cuff, seam, 0.035, 0.035)],
    },
    glowColor,
  );
}

function addArmMeshes(gun: Group, parts: ArmParts, glowColor: number): void {
  const add = (
    geos: BufferGeometry[],
    material: MeshStandardMaterial | MeshBasicMaterial,
  ): void => {
    if (geos.length === 0) return;
    const merged = mergeGeometries(geos);
    if (merged) gun.add(new Mesh(merged, material));
  };
  add(parts.glove, new MeshStandardMaterial({ color: GLOVE, roughness: 0.75, metalness: 0.05 }));
  add(parts.sleeve, new MeshStandardMaterial({ color: SLEEVE, roughness: 0.85, metalness: 0 }));
  add(parts.plate, new MeshStandardMaterial({ color: PLATE, roughness: 0.35, metalness: 0.8 }));
  add(parts.glow, new MeshBasicMaterial({ color: glowColor }));
}
