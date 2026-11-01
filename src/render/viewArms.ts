import {
  BoxGeometry,
  type BufferGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Group,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Where one hand grips a gun (model space) and where its forearm leaves the view. */
export interface ArmPose {
  hand: [number, number, number];
  elbow: [number, number, number];
}

/**
 * The player's arms (v2 M26 playtest: cleaner): dark tactical gloves with a thumb and a
 * knuckle plate, a sleeve with a cuff and a thin glowing seam at the wrist.
 */
const GLOVE = 0x2a2e34;
const SLEEVE = 0x3a3f46;
const PLATE = 0x6f757d;

const Z = new Vector3(0, 0, 1);
const UP = new Vector3(0, 1, 0);

/** A box stretched from `a` to `b` (`w` wide, `h` high), as a positioned geometry. */
function limb(a: Vector3, b: Vector3, w: number, h: number): BufferGeometry {
  const dir = new Vector3().subVectors(b, a);
  const geo = new BoxGeometry(w, h, Math.max(0.001, dir.length()));
  geo.applyQuaternion(new Quaternion().setFromUnitVectors(Z, dir.normalize()));
  const mid = a.clone().add(b).multiplyScalar(0.5);
  geo.translate(mid.x, mid.y, mid.z);
  geo.deleteAttribute('uv');
  return geo;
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
  const at = (d: number): Vector3 => hand.clone().addScaledVector(along, d);
  // The gloved fist around the grip, a knuckle plate on top, the thumb along the side.
  out.glove.push(limb(at(-0.035), at(0.06), 0.074, 0.066));
  out.plate.push(
    limb(
      at(-0.03).add(UP.clone().multiplyScalar(0.034)),
      at(0.01).add(UP.clone().multiplyScalar(0.034)),
      0.06,
      0.012,
    ),
  );
  const thumb = at(-0.005)
    .addScaledVector(across, 0.04 * side)
    .add(UP.clone().multiplyScalar(0.015));
  out.glove.push(limb(thumb, thumb.clone().addScaledVector(along, -0.045), 0.022, 0.022));
  // The cuff with the glowing seam, then the sleeve to the elbow.
  out.sleeve.push(limb(at(0.06), at(0.1), 0.084, 0.078));
  out.glow.push(limb(at(0.1), at(0.106), 0.082, 0.076));
  out.sleeve.push(limb(at(0.106), elbow, 0.08, 0.072));
}

/**
 * First-person hands for a gun model (M19): the right hand on the grip, the left one on
 * the fore-end or under the pistol grip. They are part of the model, so they follow every
 * pose (aim, switch, reload, kick). Merged per material: three draw calls for both arms.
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
  const add = (
    geos: BufferGeometry[],
    material: MeshStandardMaterial | MeshBasicMaterial,
  ): void => {
    const merged = mergeGeometries(geos);
    if (merged) gun.add(new Mesh(merged, material));
  };
  add(parts.glove, new MeshStandardMaterial({ color: GLOVE, roughness: 0.7, metalness: 0.05 }));
  add(parts.sleeve, new MeshStandardMaterial({ color: SLEEVE, roughness: 0.8, metalness: 0 }));
  add(parts.plate, new MeshStandardMaterial({ color: PLATE, roughness: 0.35, metalness: 0.8 }));
  add(parts.glow, new MeshBasicMaterial({ color: glowColor }));
}
