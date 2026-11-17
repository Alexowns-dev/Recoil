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
  type Object3D,
} from 'three';
import { WeaponId } from '../sim/config';
import { createFigure, createPose, FIRST_GUN, Part, posable, type Pose } from './figures';
import { ARM_YAW_L, ARM_YAW_R, LAST_GUN, TWIST } from './figureParts';
import { robotBlocks, robotInfo, type RobotId } from './robots';
import { animateGlow, paintFigure, type FinishLook } from './robotFinish';
import { animateSkin, createGunModel, setGunSkin, type GunLook, type GunModel } from './gunModels';
import { disposePreview } from './disposePreview';

/** Body size of the sim (the lobby robot stands at the size it has in a match). */
const WIDTH = 0.8;
const HEIGHT = 1.8;
/** m: length of each gun in the robot's hands (`WeaponId` order). */
const GUN_LEN = [0.45, 1.2, 0.72, 0.36];
/** Share of a gun's length from the right hand to its middle (the grip sits behind it). */
const GRIP = [0.1, 0.12, 0.18, 0.1];
/**
 * The relaxed two-hand hold: upper arms forward, elbows bent, arms turned in (rad), and the
 * gun lying across the body from the right hip toward the left shoulder's front, muzzle down.
 */
const HOLD = { armR: 0.35, forearmR: 0.9, yawR: 0.75, armL: 0.6, forearmL: 0.9, yawL: -0.85 };
const GUN_DIR = new Vector3(-1, -0.42, -0.35).normalize();
/** The right hand in design units (rest pose), before the arm chain moves it. */
const HAND = new Vector3(0.3, 0.8, -0.1);

/** What the lobby robot wears and holds. */
export interface LobbyLook {
  robot: RobotId;
  finish: FinishLook;
  gun: WeaponId;
  skin: GunLook;
  /** The skin moves on the CPU (Aurora). */
  animatedSkin: boolean;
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
 * The player's own robot in the main menu (lobby, 2026-11-16): its frame and finish, the gun
 * last looked at in the locker in its skin, held across the body, breathing and shifting its
 * weight. One group, three to eight draw calls; a finish or skin change only repaints.
 */
export class LobbyFigure {
  readonly group = new Group();
  private readonly pose: Pose = createPose();
  private body: Mesh<never, MeshStandardMaterial> | null = null;
  private glow: MeshBasicMaterial | null = null;
  private readonly color = new Color(0xffffff);
  private gun: GunModel | null = null;
  private readonly gunPivot = new Group();
  private look: LobbyLook | null = null;
  private builtRobot: RobotId | null = null;
  private builtGun: WeaponId | null = null;
  private readonly hand = new Vector3();
  private readonly m = new Matrix4();
  private readonly zero = new Vector3();
  private readonly up = new Vector3(0, 1, 0);
  private readonly box = new Box3();
  private readonly size = new Vector3();
  private readonly center = new Vector3();
  /**
   * Parts replaced by a new look, freed only once the new ones are compiled: freed first, three
   * dropped their shared programs and built them again (stutter fix 2026-11-17).
   */
  private readonly retired: Object3D[] = [];

  constructor() {
    for (let g = FIRST_GUN; g <= LAST_GUN; g++) this.pose[g] = 0;
    const blob = new Mesh(
      new CircleGeometry(0.5, 24),
      new MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.32, depthWrite: false }),
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.02;
    blob.renderOrder = -1;
    this.group.add(blob, this.gunPivot);
  }

  /** Dresses the robot; only what changed is rebuilt (frame or gun), the rest repainted. */
  setLook(look: LobbyLook): void {
    this.look = look;
    if (look.robot !== this.builtRobot) this.buildRobot(look.robot);
    if (look.gun !== this.builtGun) this.buildGun(look.gun, look.skin);
    else if (this.gun) setGunSkin(this.gun, look.skin.colors, look.skin.pattern);
    if (this.body) {
      this.color.setHex(0xffffff);
      paintFigure(this.color, this.body.material, this.glow, look.finish, true);
      if (!look.finish.glow && this.glow) this.glow.color.setHex(robotInfo(look.robot).glow);
    }
  }

  private buildRobot(id: RobotId): void {
    if (this.body) {
      this.group.remove(this.body);
      this.retired.push(this.body);
    }
    this.builtRobot = id;
    const geometry = createFigure('robot', WIDTH, HEIGHT, robotBlocks(id));
    const material = posable(
      new MeshStandardMaterial({
        color: this.color,
        vertexColors: true,
        roughness: 0.5,
        metalness: 0.15,
      }),
      this.pose,
      HEIGHT,
    );
    this.body = new Mesh(geometry.body, material) as unknown as Mesh<never, MeshStandardMaterial>;
    this.glow = null;
    if (geometry.glow) {
      this.glow = posable(new MeshBasicMaterial({ color: robotInfo(id).glow }), this.pose, HEIGHT);
      this.body.add(new Mesh(geometry.glow, this.glow));
    }
    this.group.add(this.body);
  }

  private buildGun(id: WeaponId, skin: GunLook): void {
    if (this.gun) {
      this.gunPivot.remove(this.gun.group);
      this.retired.push(this.gun.group);
    }
    this.builtGun = id;
    const gun = createGunModel(id, skin.colors, false, skin.pattern);
    // Centered in the pivot and scaled to its length in the hands.
    this.box.setFromObject(gun.group);
    this.box.getSize(this.size);
    this.box.getCenter(this.center);
    const s = (GUN_LEN[id] ?? 0.5) / Math.max(this.size.x, this.size.y, this.size.z);
    gun.group.scale.multiplyScalar(s);
    gun.group.position.copy(this.center).multiplyScalar(-s);
    this.gunPivot.add(gun.group);
    this.gun = gun;
  }

  /** Frees the parts of earlier looks (after the new look is compiled). */
  releaseRetired(): void {
    for (const o of this.retired) disposePreview(o);
    this.retired.length = 0;
  }

  /** Per frame (no allocation): breathing, weight shift, the gun following the right hand. */
  update(now: number): void {
    const t = now / 1000;
    const p = this.pose;
    const breath = Math.sin(t * 1.4);
    p[Part.torso] = 0.03 + breath * 0.012;
    p[Part.head] = Math.sin(t * 0.31) * 0.05 - 0.05;
    p[Part.armR] = HOLD.armR + breath * 0.015;
    p[Part.forearmR] = HOLD.forearmR;
    p[ARM_YAW_R] = HOLD.yawR;
    p[Part.armL] = HOLD.armL + breath * 0.015;
    p[Part.forearmL] = HOLD.forearmL;
    p[ARM_YAW_L] = HOLD.yawL;
    p[Part.legL] = 0.04;
    p[Part.legR] = -0.04;
    p[TWIST] = Math.sin(t * 0.55) * 0.04;
    // The right hand through the shader's chain: elbow, shoulder, turn in, torso, twist.
    const v = this.hand.copy(HAND);
    rotX(v, 1.1, p[Part.forearmR] as number);
    rotX(v, 1.42, p[Part.armR] as number);
    rotY(v, 0.36, p[ARM_YAW_R] as number);
    rotX(v, 0.95, p[Part.torso] as number);
    rotY(v, 0, p[TWIST] as number);
    this.gunPivot.quaternion.setFromRotationMatrix(this.m.lookAt(this.zero, GUN_DIR, this.up));
    const id = this.builtGun ?? WeaponId.smg;
    this.gunPivot.position
      .copy(v)
      .addScaledVector(GUN_DIR, (GUN_LEN[id] ?? 0.5) * (GRIP[id] ?? 0.15));
    const look = this.look;
    if (look?.animatedSkin && this.gun) animateSkin(this.gun, t);
    if (this.glow && look?.finish.animated) animateGlow(this.glow, look.finish.animated, t, 0);
  }
}
