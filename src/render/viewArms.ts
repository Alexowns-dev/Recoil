import {
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KnifeFingers } from './knifeFingers';
import { KnifeSleeve } from './knifeSleeve';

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
/**
 * Cross sections of hands and sleeves (v4 M37 playtest: "hands and arms a bit wider, not so
 * thin"): widths and radii grow by this, lengths and grip points stay.
 */
const T = 1.2;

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
  out.glove.push(block(at(-0.03, 0, 0.008), at(0.055, 0, 0.004), 0.064 * T, 0.05 * T, 0.016));
  // Four curled fingers in a row under the grip (what reads as a hand around it).
  for (let f = 0; f < 4; f++) {
    const x = (f - 1.5) * 0.0145 * T;
    out.glove.push(
      block(at(-0.04, x, -0.022 * T), at(-0.012, x, -0.03 * T), 0.0135 * T, 0.02 * T, 0.0065),
    );
  }
  // The thumb along the outer side, its tip forward.
  out.glove.push(
    tube(
      at(0.03, 0.03 * T * side, 0.004),
      at(-0.025, 0.026 * T * side, 0.016),
      0.011 * T,
      0.009 * T,
    ),
  );
  // A soft knuckle plate on the back of the hand.
  out.plate.push(block(at(-0.018, 0, 0.03 * T), at(0.014, 0, 0.03 * T), 0.042 * T, 0.008, 0.004));
  // Cuff with the glowing seam, then the round sleeve to the elbow.
  out.sleeve.push(tube(at(0.055), at(0.09), 0.037 * T, 0.04 * T));
  out.glow.push(tube(at(0.09), at(0.096), 0.0405 * T, 0.0405 * T));
  out.sleeve.push(tube(at(0.096), elbow, 0.038 * T, 0.046 * T));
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

/** A closed hammer grip, moving forearm and a relaxed left hand below the blade. */
export function addKnifeArms(
  armRoot: Group,
  grip: Group,
  glowColor: number,
): { fingers: KnifeFingers; sleeve: KnifeSleeve } {
  const point = (x: number, y: number, z: number): Vector3 => new Vector3(-x, y, z);
  const glove = [
    block(point(0.026, 0.005, -0.038), point(0.026, 0.005, 0.043), 0.049, 0.054, 0.016),
    block(point(0.009, 0, 0.032), point(0.009, 0, 0.071), 0.048, 0.047, 0.014),
  ];
  const plate = [block(point(0.05, 0.009, -0.026), point(0.05, 0.009, 0.025), 0.005, 0.028, 0.003)];
  addArmMeshes(grip, { glove, plate, sleeve: [], glow: [] }, glowColor);
  const fingers = new KnifeFingers();
  grip.add(fingers);
  const support: ArmParts = { glove: [], plate: [], sleeve: [], glow: [] };
  arm({ hand: [-0.52, -0.045, 0.08], elbow: [-0.69, -0.43, 0.47] }, support, -1);
  addArmMeshes(armRoot, support, glowColor);
  const joint = new Group();
  joint.position.set(-0.009, 0, 0.059);
  grip.add(joint);
  return { fingers, sleeve: new KnifeSleeve(armRoot, joint) };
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
