import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Scene,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * First-person supplies (v4 M37 playtest: "bandages applied, shields swapped in, with good
 * animations"): the gun is stowed and both hands work. A bandage is wound round the left
 * forearm, layer on layer; a medkit opens and an injector is pressed into the arm; a shield
 * cell's cap is twisted and its glow drains into you; a battery is slotted in while its bars
 * fill. `p` (0..1) is the use's progress, so the motion always ends with the use.
 */

const GLOVE = 0x2a2e34;
const SLEEVE = 0x3a3f46;
const CLOTH = 0xefe4cc;
const BLUE = new Color(0x55b4ff);
const DRAINED = new Color(0x1c2834);
const Y = new Vector3(0, 1, 0);
const UP = new Vector3(0, 1, 0);

/** Smooth 0..1 between `a` and `b`. */
function ramp(p: number, a: number, b: number): number {
  const t = Math.max(0, Math.min(1, (p - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

const std = (color: number, roughness = 0.8, metalness = 0): MeshStandardMaterial =>
  new MeshStandardMaterial({ color, roughness, metalness });

/** A forearm in a sleeve and a gloved hand, posed from elbow to wrist each frame. */
class Limb {
  readonly sleeve: Mesh;
  readonly hand: Mesh;
  private readonly dir = new Vector3();
  private readonly q = new Quaternion();

  constructor(parent: Group, sleeve: MeshStandardMaterial, glove: MeshStandardMaterial) {
    this.sleeve = new Mesh(new CylinderGeometry(0.036, 0.044, 1, 14), sleeve);
    this.hand = new Mesh(new RoundedBoxGeometry(0.075, 0.04, 0.095, 2, 0.016), glove);
    parent.add(this.sleeve, this.hand);
  }

  pose(elbow: Vector3, wrist: Vector3): void {
    this.dir.subVectors(wrist, elbow);
    const len = this.dir.length();
    this.dir.divideScalar(len);
    this.q.setFromUnitVectors(Y, this.dir);
    this.sleeve.quaternion.copy(this.q);
    this.sleeve.scale.set(1, len, 1);
    this.sleeve.position.copy(elbow).addScaledVector(this.dir, len / 2);
    this.hand.quaternion.copy(this.q);
    this.hand.rotateX(Math.PI / 2);
    this.hand.position.copy(wrist).addScaledVector(this.dir, 0.04);
  }
}

export class SupplyView {
  private readonly root = new Group();
  private readonly kinds: Group[] = [];
  private readonly left: Limb[] = [];
  private readonly right: Limb[] = [];
  // Bandage.
  private readonly roll: Mesh;
  private readonly wrap: Mesh;
  private readonly strip: Mesh;
  // Medkit.
  private readonly lid: Group;
  private readonly injector: Group;
  private readonly plunger: Mesh;
  private readonly dose: Mesh;
  // Shield cell and battery.
  private readonly cell: Group;
  private readonly cap: Mesh;
  private readonly core: MeshBasicMaterial;
  private readonly pack: Group;
  private readonly bars: MeshBasicMaterial[] = [];
  private shown = -1;
  private age = 0;
  // Scratch.
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly c = new Vector3();
  private readonly d = new Vector3();
  private readonly u = new Vector3();
  private readonly v = new Vector3();
  private readonly e = new Vector3();

  constructor(scene: Scene) {
    const sleeve = std(SLEEVE, 0.9);
    const glove = std(GLOVE, 0.7);
    const cloth = std(CLOTH, 0.95);
    for (let k = 0; k < 4; k++) {
      const g = new Group();
      g.visible = false;
      this.kinds.push(g);
      this.root.add(g);
      this.left.push(new Limb(g, sleeve, glove));
      this.right.push(new Limb(g, sleeve, glove));
    }
    const [bandage, medkit, cell, battery] = this.kinds as [Group, Group, Group, Group];

    // Bandage: a roll with a red stripe, the layers wound so far, the strip between.
    this.roll = new Mesh(new CylinderGeometry(0.032, 0.032, 0.075, 16), cloth);
    const stripe = new Mesh(new CylinderGeometry(0.0325, 0.0325, 0.012, 16), std(0xd8524a));
    this.roll.add(stripe);
    this.wrap = new Mesh(new CylinderGeometry(0.047, 0.047, 1, 16), cloth);
    this.strip = new Mesh(new BoxGeometry(0.06, 1, 0.002), cloth);
    bandage.add(this.roll, this.wrap, this.strip);

    // Medkit: a white case with a red cross, a lid on a hinge, an injector with a red dose.
    const white = std(0xf2efe8, 0.5);
    const red = std(0xd8423f, 0.6);
    const caseBody = new Group();
    caseBody.add(new Mesh(new RoundedBoxGeometry(0.2, 0.06, 0.13, 2, 0.012), white));
    caseBody.position.set(-0.04, -0.27, -0.48);
    caseBody.rotation.x = 0.5;
    this.lid = new Group();
    const lidBox = new Mesh(new RoundedBoxGeometry(0.2, 0.025, 0.13, 2, 0.01), white);
    lidBox.position.z = 0.065;
    const crossA = new Mesh(new BoxGeometry(0.07, 0.004, 0.022), red);
    const crossB = new Mesh(new BoxGeometry(0.022, 0.004, 0.07), red);
    crossA.position.set(0, 0.013, 0.065);
    crossB.position.set(0, 0.013, 0.065);
    this.lid.add(lidBox, crossA, crossB);
    this.lid.position.set(0, 0.04, -0.065);
    caseBody.add(this.lid);
    this.injector = new Group();
    const glass = new MeshStandardMaterial({
      color: 0xdfe8ee,
      roughness: 0.1,
      transparent: true,
      opacity: 0.55,
    });
    this.injector.add(new Mesh(new CylinderGeometry(0.014, 0.014, 0.1, 12), glass));
    this.dose = new Mesh(new CylinderGeometry(0.011, 0.011, 1, 12), std(0xff4a3a, 0.3));
    this.injector.add(this.dose);
    this.plunger = new Mesh(new CylinderGeometry(0.004, 0.004, 0.06, 6), std(0x9aa4ad, 0.4, 0.6));
    this.injector.add(this.plunger);
    const tip = new Mesh(new CylinderGeometry(0.002, 0.008, 0.03, 8), std(0x9aa4ad, 0.3, 0.8));
    tip.position.y = -0.065;
    this.injector.add(tip);
    medkit.add(caseBody, this.injector);

    // Shield cell: a dark canister, a cap, a blue core that drains.
    const metal = std(0x9aa4ad, 0.35, 0.7);
    const shell = std(0x2c3540, 0.5, 0.3);
    this.core = new MeshBasicMaterial({ color: BLUE.clone(), toneMapped: false });
    this.cell = new Group();
    this.cell.add(new Mesh(new CylinderGeometry(0.032, 0.032, 0.11, 16), shell));
    const window = new Mesh(new CylinderGeometry(0.0335, 0.0335, 0.07, 16, 1, true), this.core);
    this.cell.add(window);
    this.cap = new Mesh(new CylinderGeometry(0.028, 0.034, 0.025, 16), metal);
    this.cap.position.y = 0.068;
    this.cell.add(this.cap);
    cell.add(this.cell);

    // Battery: a pack with three bars that light in turn.
    this.pack = new Group();
    this.pack.add(new Mesh(new RoundedBoxGeometry(0.17, 0.11, 0.07, 2, 0.014), shell));
    for (let i = 0; i < 3; i++) {
      const m = new MeshBasicMaterial({ color: DRAINED.clone(), toneMapped: false });
      const bar = new Mesh(new BoxGeometry(0.04, 0.07, 0.004), m);
      bar.position.set(-0.05 + i * 0.05, 0, 0.036);
      this.bars.push(m);
      this.pack.add(bar);
    }
    const plug = new Mesh(new BoxGeometry(0.06, 0.02, 0.04), metal);
    plug.position.y = 0.064;
    this.pack.add(plug);
    battery.add(this.pack);
    // Scaled like the guns (their 0.66): the hands sit low and in front, not across the screen.
    this.root.scale.setScalar(0.6);
    scene.add(this.root);
  }

  /** Shows every model once (for the start-up shader compile), then hides them again. */
  setAllVisible(on: boolean): void {
    for (const g of this.kinds) g.visible = on;
  }

  /** `kind` in use (-1: none) at progress `p` (0..1). */
  update(dt: number, kind: number, p: number): void {
    if (kind !== this.shown) {
      for (let k = 0; k < this.kinds.length; k++) (this.kinds[k] as Group).visible = k === kind;
      this.shown = kind;
      this.age = 0;
    }
    if (kind < 0) return;
    this.age += dt;
    // Up into view over the first quarter second.
    const enter = ramp(this.age, 0, 0.28);
    this.root.position.set(0.02, -0.05 - 0.2 * (1 - enter), -0.2 + 0.04 * (1 - enter));
    this.root.rotation.x = -0.4 * (1 - enter);
    if (kind === 0) this.bandage(p);
    else if (kind === 1) this.medkit(p);
    else if (kind === 2) this.shieldCell(p);
    else this.battery(p);
  }

  private bandage(p: number): void {
    const left = this.left[0] as Limb;
    const right = this.right[0] as Limb;
    // The left forearm across the view, palm down; the roll circles it, three and a half turns.
    const elbow = this.a.set(-0.5, -0.34, -0.44);
    const wrist = this.b.set(0.08, -0.19 + Math.sin(p * 9) * 0.004, -0.5);
    left.pose(elbow, wrist);
    const axis = this.c.subVectors(wrist, elbow).normalize();
    this.u.crossVectors(axis, UP).normalize();
    this.v.crossVectors(this.u, axis);
    const turn = ramp(p, 0.05, 0.92) * Math.PI * 2 * 3.5;
    const at = this.d.copy(wrist).addScaledVector(axis, -0.2 + ramp(p, 0.05, 0.92) * 0.07);
    const r = 0.075;
    this.roll.position
      .copy(at)
      .addScaledVector(this.u, Math.cos(turn) * r)
      .addScaledVector(this.v, Math.sin(turn) * r);
    this.roll.quaternion.setFromUnitVectors(Y, axis);
    this.roll.rotateY(turn * 2.4);
    // The wound layers grow back along the arm.
    const len = 0.012 + ramp(p, 0.05, 0.92) * 0.1;
    this.wrap.quaternion.setFromUnitVectors(Y, axis);
    this.wrap.scale.set(1, len, 1);
    this.wrap.position.copy(wrist).addScaledVector(axis, -0.13 - len / 2 + 0.03);
    // The strip from the roll to the arm, where it leaves the layers.
    const s0 = this.roll.position;
    const s1 = this.b
      .copy(at)
      .addScaledVector(this.u, Math.cos(turn - 0.9) * 0.047)
      .addScaledVector(this.v, Math.sin(turn - 0.9) * 0.047);
    this.strip.position.addVectors(s0, s1).multiplyScalar(0.5);
    this.strip.quaternion.setFromUnitVectors(Y, this.e.subVectors(s1, s0).normalize());
    this.strip.scale.set(1, s0.distanceTo(s1), 1);
    this.strip.visible = p < 0.95;
    this.roll.visible = p < 0.95;
    // The right hand holds the roll (and pats the wrap down at the end).
    const pat = ramp(p, 0.92, 1);
    const hand = this.b.copy(this.roll.position).lerp(at, pat * 0.6);
    hand.y += 0.022 - pat * 0.01;
    right.pose(this.a.set(0.16, -0.72, -0.36), hand);
  }

  private medkit(p: number): void {
    const left = this.left[1] as Limb;
    const right = this.right[1] as Limb;
    // The lid opens, the injector comes out, is pressed into the left forearm, back in, shut.
    const open = ramp(p, 0.04, 0.16) * (1 - ramp(p, 0.88, 0.98));
    this.lid.rotation.x = -open * 1.9;
    const lift = ramp(p, 0.16, 0.3) * (1 - ramp(p, 0.78, 0.88));
    const press = ramp(p, 0.36, 0.72);
    const target = this.c.set(-0.16, -0.2, -0.43);
    const inCase = this.d.set(-0.02, -0.25, -0.47);
    this.injector.position.copy(inCase).lerp(target, lift);
    this.injector.position.y += Math.sin(lift * Math.PI) * 0.05;
    this.injector.rotation.set(0.3, 0, -0.9 * lift);
    this.injector.visible = lift > 0.01;
    this.plunger.position.y = 0.075 - press * 0.05;
    this.dose.scale.y = Math.max(0.001, 0.085 * (1 - press));
    this.dose.position.y = -0.045 + (0.085 * (1 - press)) / 2;
    // A short stretch of the forearm toward the injector while it doses.
    const wrist = this.b.set(
      -0.06 - press * 0.06 * (1 - ramp(p, 0.75, 0.85)),
      -0.3 + lift * 0.06,
      -0.46,
    );
    left.pose(this.a.set(-0.38, -0.5, -0.25), wrist);
    const hand = this.a.copy(this.injector.position);
    hand.y += 0.05;
    hand.x += 0.03;
    right.pose(this.c.set(0.4, -0.48, -0.2), hand.lerp(this.d.set(0.1, -0.3, -0.46), 1 - lift));
  }

  private shieldCell(p: number): void {
    const left = this.left[2] as Limb;
    const right = this.right[2] as Limb;
    // Raised, the cap twisted with the left hand, then pressed in while its glow drains.
    const raise = ramp(p, 0, 0.15);
    const twist = ramp(p, 0.15, 0.35);
    const push = ramp(p, 0.38, 0.9);
    this.cell.position.set(0.03, -0.22 + raise * 0.08 - push * 0.07, -0.44 + push * 0.06);
    this.cell.rotation.set(0.35 + push * 0.5, 0, -0.25 + twist * 0.2);
    this.cap.rotation.y = twist * Math.PI * 1.5;
    this.cap.position.y = 0.068 + twist * 0.004;
    this.core.color
      .copy(BLUE)
      .lerp(DRAINED, push)
      .multiplyScalar(1 + 0.5 * Math.sin(p * 40) * (1 - push));
    right.pose(
      this.a.set(0.4, -0.48, -0.18),
      this.b.copy(this.cell.position).add(this.c.set(0.04, -0.02, 0.02)),
    );
    const capAt = this.d.copy(this.cell.position);
    capAt.y += 0.07;
    capAt.x -= 0.035;
    const leftWrist = this.c.set(-0.12, -0.32, -0.46).lerp(capAt, raise * (1 - push));
    left.pose(this.a.set(-0.42, -0.5, -0.24), leftWrist);
  }

  private battery(p: number): void {
    const left = this.left[3] as Limb;
    const right = this.right[3] as Limb;
    // Both hands bring the pack up and slot it in toward the chest; the bars light in turn.
    const raise = ramp(p, 0, 0.18);
    const slot = ramp(p, 0.22, 0.4);
    this.pack.position.set(0, -0.24 + raise * 0.1 - slot * 0.05, -0.46 + slot * 0.06);
    this.pack.rotation.set(0.35 + slot * 0.35, 0, Math.sin(p * 30) * 0.01 * (1 - slot));
    for (let i = 0; i < this.bars.length; i++) {
      const lit = ramp(p, 0.4 + i * 0.18, 0.52 + i * 0.18);
      (this.bars[i] as MeshBasicMaterial).color.copy(DRAINED).lerp(BLUE, lit);
    }
    const at = this.pack.position;
    left.pose(this.a.set(-0.42, -0.5, -0.22), this.b.copy(at).add(this.c.set(-0.09, -0.01, 0.02)));
    right.pose(this.a.set(0.42, -0.5, -0.22), this.b.copy(at).add(this.c.set(0.09, -0.01, 0.02)));
  }
}
