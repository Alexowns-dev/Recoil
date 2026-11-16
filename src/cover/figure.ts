import {
  Box3,
  CircleGeometry,
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import { WeaponId } from '../sim/config';
import { createFigure, createPose, FIRST_GUN, Part, posable, type Pose } from '../render/figures';
import { ARM_YAW_L, ARM_YAW_R, LAST_GUN, TWIST } from '../render/figureParts';
import { robotBlocks, robotInfo, type RobotId } from '../render/robots';
import { paintFigure, type FinishLook } from '../render/robotFinish';
import { createGunModel, type GunLook } from '../render/gunModels';
import { casterScene } from '../render/figureShadows';

const WIDTH = 0.8;
const HEIGHT = 1.8;
/** m: gun length in the hands (`WeaponId` order), as in the lobby figure. */
const GUN_LEN = [0.45, 1.2, 0.72, 0.36];
const GRIP = [0.1, 0.12, 0.18, 0.1];
/** The right hand in design units (rest pose). */
const HAND = new Vector3(0.3, 0.8, -0.1);

/** A cover robot's limbs (rad), see `Part`; missing ones stay 0. */
export interface CoverPose {
  torso?: number;
  head?: number;
  armL?: number;
  armR?: number;
  forearmL?: number;
  forearmR?: number;
  yawL?: number;
  yawR?: number;
  legL?: number;
  legR?: number;
  shinL?: number;
  shinR?: number;
  twist?: number;
  /** rad the gun tips up (+) or down from the right forearm's line. */
  gunPitch?: number;
  /** The barrel's direction in the robot's own frame (overrides the forearm's line). */
  gunLocal?: [number, number, number];
}

export interface CoverLook {
  robot: RobotId;
  finish: FinishLook;
  gun: WeaponId;
  skin: GunLook;
}

function rotX(o: Vector3, py: number, a: number): void {
  const y = o.y - py;
  const z = o.z;
  const c = Math.cos(a);
  const s = Math.sin(a);
  o.y = py + y * c - z * s;
  o.z = y * s + z * c;
}

function rotY(o: Vector3, px: number, a: number): void {
  const x = o.x - px;
  const z = o.z;
  const c = Math.cos(a);
  const s = Math.sin(a);
  o.x = px + x * c + z * s;
  o.z = -x * s + z * c;
}

/**
 * A posed crew robot for cover pictures (cover tool only): frame, finish, the gun in its
 * skin in the right hand along the forearm, a live figure shadow. Faces -Z like every figure.
 */
export class CoverFigure {
  readonly group = new Group();
  private readonly pose: Pose = createPose();
  private readonly body: Mesh;
  private readonly caster: Mesh;
  private readonly gunPivot = new Group();
  private readonly gunId: WeaponId;
  readonly muzzle = new Vector3();
  readonly gunDir = new Vector3();
  readonly blob: Mesh;

  constructor(look: CoverLook) {
    for (let g = FIRST_GUN; g <= LAST_GUN; g++) this.pose[g] = 0;
    const geometry = createFigure('robot', WIDTH, HEIGHT, robotBlocks(look.robot));
    const material = posable(
      new MeshStandardMaterial({
        color: new Color(0xffffff),
        vertexColors: true,
        roughness: 0.4,
        metalness: 0.25,
      }),
      this.pose,
      HEIGHT,
    );
    this.body = new Mesh(geometry.body, material);
    let glow: MeshBasicMaterial | null = null;
    if (geometry.glow) {
      glow = posable(
        new MeshBasicMaterial({ color: robotInfo(look.robot).glow }),
        this.pose,
        HEIGHT,
      );
      this.body.add(new Mesh(geometry.glow, glow));
    }
    paintFigure(new Color(0xffffff), material, glow, look.finish, true);
    if (!look.finish.glow && glow) glow.color.setHex(robotInfo(look.robot).glow);
    this.caster = new Mesh(
      geometry.body,
      posable(new MeshBasicMaterial({ colorWrite: false }), this.pose, HEIGHT),
    );
    this.caster.matrixAutoUpdate = false;
    casterScene.add(this.caster);
    this.blob = new Mesh(
      new CircleGeometry(0.5, 24),
      new MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.3, depthWrite: false }),
    );
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.position.y = 0.02;
    this.group.add(this.body, this.gunPivot, this.blob);
    this.gunId = look.gun;
    const gun = createGunModel(look.gun, look.skin.colors, false, look.skin.pattern);
    const box = new Box3().setFromObject(gun.group);
    const size = box.getSize(new Vector3());
    const center = box.getCenter(new Vector3());
    const s = (GUN_LEN[look.gun] ?? 0.5) / Math.max(size.x, size.y, size.z);
    gun.group.scale.multiplyScalar(s);
    gun.group.position.copy(center).multiplyScalar(-s);
    this.gunPivot.add(gun.group);
  }

  /** Poses limbs and puts the gun in the right hand; updates muzzle and gun direction (world). */
  setPose(p: CoverPose): void {
    const q = this.pose;
    q[Part.torso] = p.torso ?? 0;
    q[Part.head] = p.head ?? 0;
    q[Part.armL] = p.armL ?? 0;
    q[Part.armR] = p.armR ?? 0;
    q[Part.forearmL] = p.forearmL ?? 0;
    q[Part.forearmR] = p.forearmR ?? 0;
    q[ARM_YAW_L] = p.yawL ?? 0;
    q[ARM_YAW_R] = p.yawR ?? 0;
    q[Part.legL] = p.legL ?? 0;
    q[Part.legR] = p.legR ?? 0;
    q[Part.shinL] = p.shinL ?? 0;
    q[Part.shinR] = p.shinR ?? 0;
    q[TWIST] = p.twist ?? 0;
    // Hand and forearm direction through the shader's chain: elbow, shoulder, turn in, torso, twist.
    const hand = HAND.clone();
    const elbow = new Vector3(HAND.x, 1.1, HAND.z);
    for (const v of [hand, elbow]) {
      rotX(v, 1.1, q[Part.forearmR] as number);
      rotX(v, 1.42, q[Part.armR] as number);
      rotY(v, 0.36, q[ARM_YAW_R] as number);
      rotX(v, 0.95, q[Part.torso] as number);
      rotY(v, 0, q[TWIST] as number);
    }
    // The forearm runs elbow -> hand; the barrel points along it, tipped by `gunPitch`.
    const along = hand.clone().sub(elbow).normalize();
    const side = new Vector3().crossVectors(along, new Vector3(0, 1, 0)).normalize();
    along.applyAxisAngle(side, -(p.gunPitch ?? 0)).normalize();
    if (p.gunLocal) along.set(...p.gunLocal).normalize();
    const m = new Matrix4().lookAt(new Vector3(), along, new Vector3(0, 1, 0));
    this.gunPivot.quaternion.setFromRotationMatrix(m);
    const len = GUN_LEN[this.gunId] ?? 0.5;
    const grip = len * (GRIP[this.gunId] ?? 0.15);
    this.gunPivot.position.copy(hand).addScaledVector(along, grip);
    this.group.updateMatrixWorld(true);
    this.muzzle.copy(hand).addScaledVector(along, grip + len * 0.5 + 0.03);
    this.muzzle.applyMatrix4(this.group.matrixWorld);
    this.gunDir.copy(along).transformDirection(this.group.matrixWorld);
    this.caster.matrix.copy(this.body.matrixWorld);
    this.caster.matrixWorld.copy(this.body.matrixWorld);
  }

  /** Hides the ground blob (in the air or on a ledge). */
  noBlob(): this {
    this.blob.visible = false;
    return this;
  }
}

export const AIM: CoverPose = {
  armR: 1.45,
  forearmR: 0.1,
  yawR: 0.18,
  armL: 1.3,
  forearmL: 0.55,
  yawL: -0.62,
  torso: 0.06,
};
export const GUN_IDS = WeaponId;
