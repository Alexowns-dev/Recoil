import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Material,
} from 'three';

/** Where one hand grips a gun (model space) and where its forearm leaves the view. */
export interface ArmPose {
  hand: [number, number, number];
  elbow: [number, number, number];
}

/** The player's robot arms: stone plates on a dark frame, a glowing seam at the wrist. */
const PLATE = 0x9a8a78;
const FRAME = 0x3a332d;

const Z = new Vector3(0, 0, 1);

/** A box stretched from `a` to `b` (`w` thick): forearms. */
function limb(a: Vector3, b: Vector3, w: number, h: number, m: Material): Mesh {
  const dir = new Vector3().subVectors(b, a);
  const mesh = new Mesh(new BoxGeometry(w, h, dir.length()), m);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.copy(new Quaternion().setFromUnitVectors(Z, dir.normalize()));
  return mesh;
}

function arm(pose: ArmPose, plate: Material, frame: Material, glow: Material): Group {
  const g = new Group();
  const hand = new Vector3(...pose.hand);
  const elbow = new Vector3(...pose.elbow);
  const along = new Vector3().subVectors(elbow, hand).normalize();
  const wrist = hand.clone().addScaledVector(along, 0.075);
  // The fist around the grip, a wrist ring with a glowing seam, the plated forearm.
  const fist = limb(hand.clone().addScaledVector(along, -0.035), wrist, 0.082, 0.07, plate);
  const knuckles = limb(
    hand.clone().addScaledVector(along, -0.03),
    hand.clone().addScaledVector(along, 0.03),
    0.09,
    0.05,
    frame,
  );
  const ring = limb(wrist, wrist.clone().addScaledVector(along, 0.03), 0.07, 0.07, frame);
  const seam = limb(
    wrist.clone().addScaledVector(along, 0.01),
    wrist.clone().addScaledVector(along, 0.02),
    0.074,
    0.074,
    glow,
  );
  const forearm = limb(wrist.clone().addScaledVector(along, 0.03), elbow, 0.078, 0.07, plate);
  // A dark spine along the top of the forearm: the robot's frame showing through.
  const spine = limb(
    wrist
      .clone()
      .addScaledVector(along, 0.05)
      .add(new Vector3(0, 0.038, 0)),
    elbow.clone().add(new Vector3(0, 0.038, 0)),
    0.03,
    0.012,
    frame,
  );
  g.add(fist, knuckles, ring, seam, forearm, spine);
  return g;
}

/**
 * First-person hands for a gun model (M19): the right hand on the grip, the left one on
 * the fore-end or under the pistol grip. They are part of the model, so they follow every
 * pose (aim, switch, reload, kick).
 */
export function addViewArms(
  gun: Group,
  right: ArmPose,
  left: ArmPose | null,
  glowColor: number,
): void {
  const plate = new MeshStandardMaterial({ color: PLATE, roughness: 0.6, metalness: 0.1 });
  const frame = new MeshStandardMaterial({ color: FRAME, roughness: 0.45, metalness: 0.5 });
  const glow = new MeshBasicMaterial({ color: glowColor });
  gun.add(arm(right, plate, frame, glow));
  if (left) gun.add(arm(left, plate, frame, glow));
}
