import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  Shape,
  SphereGeometry,
  Vector3,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WeaponId } from '../sim/config';
import { addKnifeArms, addViewArms } from './viewArms';
import { gfxMode } from './gfxMode';
import type { KnifeFingers } from './knifeFingers';
import type { KnifeSleeve } from './knifeSleeve';
import { applySkin, bakeSkinSpace } from './skinShader';
import type { PatternId } from './skinPatterns';

/** Colors of one weapon look (a skin, M17). */
export interface GunColors {
  light: number;
  dark: number;
  metal: number;
  core: number;
}

/** A first-person gun: the model, its glowing core, charge crystals and muzzle. */
export interface GunModel {
  group: Group;
  coreMaterial: MeshBasicMaterial;
  /** One per kick charge (pistol and sniper; the SMG uses no charges). */
  crystals: Mesh<OctahedronGeometry, MeshBasicMaterial>[];
  /** Muzzle in model space. */
  muzzle: Vector3;
  /** How far the model jumps back per shot (1 = pistol). */
  kick: number;
  /** Where the sights line up when aiming (model offset from the eye, in view space). */
  adsOffset: Vector3;
  /** Model-space height of the front sight tip on guns with open sights. */
  frontSightY?: number;
  /** Wrist pivot for a melee swing. The hand and knife move as one. */
  knifeWrist?: Group;
  /** Knife-only flip pivot and finger pads, independent of the forearm. */
  knifeFlip?: Group;
  knifeFingers?: KnifeFingers;
  /** A continuous sleeve surface following the cuff. */
  knifeSleeve?: KnifeSleeve;
  /** Ejection port in model space: spent casings fly out here (v2 M23; none: no casings). */
  port?: Vector3;
  /** Its materials (an animated skin recolors them every frame). */
  parts: { stone: MeshStandardMaterial; dark: MeshStandardMaterial; metal: MeshStandardMaterial };
  /** Moving parts for the magazine change (reload milestone; none on the knife). */
  reload?: ReloadRig;
}

/**
 * The parts a reload moves, each a group at its rest pose (model space). The magazine's
 * origin sits where it enters the gun, its local -Y axis points out of the well.
 */
export interface ReloadRig {
  mag: Group;
  magRest: Vector3;
  magTilt: number;
  /** Unit direction out of the well (model space). */
  magOut: Vector3;
  /** From the top of the magazine to its base plate. */
  magLen: number;
  /** The left arm, pivoting at its hand (null: built without arms). */
  arm: Group | null;
  armRest: Vector3;
  /** Pistol slide (racks back along +Z) or sniper bolt (lifts, then pulls back). */
  action: Group | null;
  actionRest: Vector3;
  kind: 'slide' | 'bolt' | 'none';
  /** How far the gun comes up toward the middle (the sniper's stock would fill the view). */
  lift: number;
}

/** Moves meshes into a group that pivots at `pivot` and merges them per material. */
function part(meshes: Mesh[], pivot: Vector3): Group {
  const group = new Group();
  for (const mesh of meshes) {
    mesh.position.sub(pivot);
    group.add(mesh);
  }
  mergeStatic(group, []);
  group.position.copy(pivot);
  return group;
}

/** A magazine built in its own space (top at the origin), seated at `at`, tilted by `tilt`. */
function magazine(meshes: Mesh[], at: Vector3, tilt: number): Group {
  const group = part(meshes, new Vector3());
  group.position.copy(at);
  group.rotation.x = tilt;
  return group;
}

function rig(
  mag: Group,
  magLen: number,
  arm: Group | null,
  action: Group | null,
  kind: ReloadRig['kind'],
  lift = 1,
): ReloadRig {
  const tilt = mag.rotation.x;
  return {
    mag,
    magRest: mag.position.clone(),
    magTilt: tilt,
    magOut: new Vector3(0, -Math.cos(tilt), -Math.sin(tilt)),
    magLen,
    arm,
    armRest: arm ? arm.position.clone() : new Vector3(),
    action,
    actionRest: action ? action.position.clone() : new Vector3(),
    kind,
    lift,
  };
}

const tmp = new Color();

/**
 * The animated skin (M22, "Aurora", id `ascendant`): the core runs through the spectrum, the brass
 * follows a third of a turn behind and glows with it, the stone shimmers deep violet.
 * `seconds` is any running clock. Returns the core color (for crystals and the flash).
 */
export function animateSkin(model: GunModel, seconds: number): Color {
  const hue = (seconds * 0.12) % 1;
  const pulse = 0.5 + 0.5 * Math.sin(seconds * 4.2);
  model.coreMaterial.color.setHSL(hue, 1, 0.55 + 0.15 * pulse);
  const { stone, dark, metal } = model.parts;
  metal.color.setHSL((hue + 0.33) % 1, 0.85, 0.55);
  metal.emissive.copy(tmp.setHSL((hue + 0.33) % 1, 1, 0.5)).multiplyScalar(0.25 + 0.35 * pulse);
  stone.color.setHSL((0.72 + 0.06 * Math.sin(seconds * 0.7)) % 1, 0.45, 0.16);
  stone.emissive.copy(tmp.setHSL(hue, 1, 0.5)).multiplyScalar(0.06 + 0.06 * pulse);
  dark.color.setHSL(0.74, 0.35, 0.06);
  return model.coreMaterial.color;
}

interface Parts {
  stone: MeshStandardMaterial;
  dark: MeshStandardMaterial;
  metal: MeshStandardMaterial;
  core: MeshBasicMaterial;
  /** First-person hands on the gun (not in the locker preview). */
  arms: boolean;
}

function box(m: Material, w: number, h: number, d: number, x: number, y: number, z: number): Mesh {
  const mesh = new Mesh(new BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  return mesh;
}

/** A cut-corner cross section extruded along the receiver or grip. */
function chamferedBox(m: Material, w: number, h: number, d: number, edge: number): Mesh {
  const x = w / 2;
  const y = h / 2;
  const shape = new Shape();
  shape.moveTo(-x + edge, -y);
  shape.lineTo(x - edge, -y);
  shape.lineTo(x, -y + edge);
  shape.lineTo(x, y - edge);
  shape.lineTo(x - edge, y);
  shape.lineTo(-x + edge, y);
  shape.lineTo(-x, y - edge);
  shape.lineTo(-x, -y + edge);
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  geometry.translate(0, 0, -d / 2);
  return new Mesh(geometry, m);
}

/** A cylinder along the Z axis (barrels, scopes, rings). */
function tube(m: Material, r: number, len: number, x: number, y: number, z: number, r2 = r): Mesh {
  const mesh = new Mesh(new CylinderGeometry(r, r2, len, 12), m);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(x, y, z);
  return mesh;
}

function crystals(
  core: Color,
  at: [number, number, number][],
): Mesh<OctahedronGeometry, MeshBasicMaterial>[] {
  return at.map(([x, y, z]) => {
    const c = new Mesh(
      new OctahedronGeometry(0.017),
      new MeshBasicMaterial({ color: core.clone() }),
    );
    c.position.set(x, y, z);
    c.scale.set(0.8, 1.4, 0.8);
    return c;
  });
}

/** Grooves across a side: thin dark ribs from z0 to z1 (grip serrations, vents). */
function ribs(
  m: Material,
  count: number,
  x: number,
  y: number,
  z0: number,
  z1: number,
  h: number,
  w = 0.004,
): Mesh[] {
  const out: Mesh[] = [];
  for (let i = 0; i < count; i++) {
    const z = z0 + ((z1 - z0) * (i + 0.5)) / count;
    out.push(box(m, w, h, 0.006, x, y, z));
  }
  return out;
}

/**
 * Merges the gun's static meshes of one material into one mesh each (v2 M23: details
 * without more draw calls). Groups (arms, the knife's blade) and crystals stay as they are.
 */
function mergeStatic(g: Group, keep: readonly Mesh[]): void {
  const byMaterial = new Map<Material, Mesh[]>();
  for (const child of [...g.children]) {
    if (!(child instanceof Mesh) || keep.includes(child)) continue;
    const m = child.material as Material;
    const list = byMaterial.get(m) ?? [];
    list.push(child);
    byMaterial.set(m, list);
  }
  for (const [material, meshes] of byMaterial) {
    if (meshes.length < 2) continue;
    const geometries = meshes.map((mesh) => {
      mesh.updateMatrix();
      const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      geo.deleteAttribute('uv');
      return geo.applyMatrix4(mesh.matrix);
    });
    const merged = mergeGeometries(geometries);
    if (!merged) continue;
    for (const mesh of meshes) {
      g.remove(mesh);
      mesh.geometry.dispose();
    }
    g.add(new Mesh(merged, material));
  }
}

/** The artifact pistol (pre-M16 weapon): stone body, brass rings, a glowing core. */
function pistol(p: Parts, core: Color): GunModel {
  const g = new Group();
  const sightY = 0.113;
  const slideBody = chamferedBox(p.dark, 0.1, 0.044, 0.36, 0.007);
  slideBody.position.y = 0.065;
  const grip = chamferedBox(p.dark, 0.06, 0.14, 0.07, 0.006);
  grip.position.set(0, -0.11, 0.1);
  grip.rotation.x = -0.25;
  g.add(
    chamferedBox(p.stone, 0.095, 0.11, 0.34, 0.01),
    grip,
    tube(p.dark, 0.03, 0.28, 0, 0.012, -0.3, 0.038),
  );
  for (const z of [-0.22, -0.39]) g.add(tube(p.metal, 0.042, 0.014, 0, 0.012, z));
  for (const x of [-0.049, 0.049]) g.add(box(p.core, 0.004, 0.014, 0.19, x, 0, -0.035));
  // v2 M23 details: slide serrations, ejection port, trigger guard and trigger, a rail
  // under the barrel, the magazine's base plate, a muzzle crown.
  // The slide and its serrations move as one (reload milestone: it racks).
  const slideParts = [slideBody];
  for (const x of [-0.0505, 0.0505]) {
    slideParts.push(...ribs(p.dark, 6, x, 0.07, 0.09, 0.17, 0.028));
  }
  const guard = box(p.dark, 0.012, 0.012, 0.075, 0, -0.088, -0.015);
  const trigger = box(p.metal, 0.008, 0.035, 0.008, 0, -0.07, 0.012);
  trigger.rotation.x = 0.3;
  // The magazine in the grip (reload milestone): a steel body inside, its base plate below.
  const mag = magazine(
    [
      box(p.metal, 0.048, 0.13, 0.056, 0, -0.07, 0),
      box(p.metal, 0.066, 0.014, 0.078, 0, -0.141, 0),
    ],
    new Vector3(0, -0.042, 0.083),
    -0.25,
  );
  g.add(
    box(p.stone, 0.003, 0.019, 0.078, 0.051, 0.069, 0),
    box(p.metal, 0.003, 0.006, 0.062, 0.053, 0.063, 0),
    guard,
    box(p.dark, 0.012, 0.03, 0.012, 0, -0.072, -0.052),
    trigger,
    box(p.dark, 0.05, 0.016, 0.16, 0, -0.064, -0.13),
    ...ribs(p.metal, 4, 0, -0.074, -0.2, -0.06, 0.006, 0.052),
    tube(p.metal, 0.039, 0.01, 0, 0.012, -0.443),
    tube(p.dark, 0.031, 0.012, 0, 0.012, -0.45, 0.035),
  );
  // Sights: a notch at the back, a glowing post at the front (what you aim with).
  g.add(
    box(p.metal, 0.018, 0.022, 0.02, -0.022, 0.098, 0.15),
    box(p.metal, 0.018, 0.022, 0.02, 0.022, 0.098, 0.15),
    box(p.core, 0.008, 0.026, 0.012, 0, sightY - 0.013, -0.16),
  );
  // v2 M26: a hammer, trim lines along the frame and front cocking cuts.
  g.add(
    box(p.metal, 0.022, 0.03, 0.018, 0, 0.075, 0.18),
    box(p.metal, 0.003, 0.008, 0.3, 0.0485, -0.035, -0.01),
    box(p.metal, 0.003, 0.008, 0.3, -0.0485, -0.035, -0.01),
  );
  slideParts.push(
    ...ribs(p.dark, 3, 0.0505, 0.07, -0.16, -0.11, 0.024),
    ...ribs(p.dark, 3, -0.0505, 0.07, -0.16, -0.11, 0.024),
  );
  // On the left side of the slide: in view from the hip, never on the line of sight.
  const cr = crystals(core, [
    [-0.06, 0.035, 0.06],
    [-0.06, 0.035, -0.04],
  ]);
  g.add(...cr);
  mergeStatic(g, cr);
  const slide = part(slideParts, new Vector3());
  g.add(slide, mag);
  // Both hands on the grip: the left one cups the right from below.
  const arm = !p.arms
    ? null
    : addViewArms(
        g,
        { hand: [0, -0.1, 0.1], elbow: [0.2, -0.5, 0.46] },
        { hand: [-0.035, -0.13, 0.075], elbow: [-0.26, -0.5, 0.4] },
        core.getHex(),
      );
  return {
    group: g,
    reload: rig(mag, 0.141, arm, slide, 'slide'),
    coreMaterial: p.core,
    parts: p,
    crystals: cr,
    muzzle: new Vector3(0, 0.012, -0.46),
    port: new Vector3(0.055, 0.07, 0.0),
    kick: 1,
    adsOffset: new Vector3(0, 0, -0.64),
    frontSightY: sightY,
  };
}

/** The sniper: a long stone rifle with a brass scope and a stock. */
function sniper(p: Parts, core: Color): GunModel {
  const g = new Group();
  const grip = box(p.dark, 0.055, 0.13, 0.065, 0, -0.105, 0.12);
  grip.rotation.x = -0.3;
  g.add(
    box(p.stone, 0.085, 0.1, 0.44, 0, 0, 0),
    box(p.dark, 0.07, 0.12, 0.2, 0, -0.02, 0.3),
    grip,
    tube(p.dark, 0.02, 0.62, 0, 0.012, -0.52, 0.026),
    tube(p.metal, 0.034, 0.3, 0, 0.1, -0.04),
    tube(p.metal, 0.042, 0.05, 0, 0.1, -0.2),
    box(p.dark, 0.03, 0.05, 0.03, 0, 0.06, -0.1),
    box(p.dark, 0.03, 0.05, 0.03, 0, 0.06, 0.04),
  );
  for (const z of [-0.36, -0.62]) g.add(tube(p.metal, 0.03, 0.02, 0, 0.012, z));
  g.add(tube(p.core, 0.028, 0.006, 0, 0.1, -0.226));
  for (const x of [-0.044, 0.044]) g.add(box(p.core, 0.004, 0.026, 0.3, x, 0, 0));
  // v2 M23 details: bolt handle with its knob, scope turrets and eyepiece, a muzzle
  // brake with slots, a folded bipod, a cheek rest and a butt pad, trigger and guard.
  const knob = new Mesh(new SphereGeometry(0.014, 10, 8), p.metal);
  knob.position.set(0.075, 0.02, 0.15);
  const boltHandle = tube(p.metal, 0.007, 0.06, 0.05, 0.02, 0.15);
  boltHandle.rotation.set(0, 0, Math.PI / 2);
  // Handle and knob turn up around the bore, then pull back (reload milestone).
  const bolt = part([boltHandle, knob], new Vector3(0.02, 0.02, 0.15));
  const guard = box(p.dark, 0.012, 0.012, 0.08, 0, -0.08, 0.06);
  const turret = tube(p.metal, 0.014, 0.02, 0, 0.14, -0.04);
  turret.rotation.x = 0;
  g.add(
    turret,
    tube(p.metal, 0.012, 0.02, 0.04, 0.1, -0.04),
    tube(p.dark, 0.038, 0.04, 0, 0.1, 0.12),
    box(p.dark, 0.05, 0.05, 0.08, 0, 0.012, -0.85),
    ...ribs(p.metal, 3, 0.0255, 0.012, -0.88, -0.82, 0.03),
    ...ribs(p.metal, 3, -0.0255, 0.012, -0.88, -0.82, 0.03),
    box(p.metal, 0.014, 0.012, 0.2, -0.02, -0.06, -0.3),
    box(p.metal, 0.014, 0.012, 0.2, 0.02, -0.06, -0.3),
    box(p.stone, 0.074, 0.03, 0.14, 0, 0.055, 0.29),
    box(p.metal, 0.074, 0.13, 0.016, 0, -0.02, 0.405),
    guard,
    box(p.metal, 0.008, 0.03, 0.008, 0, -0.065, 0.075),
  );
  // v2 M26: a fluted barrel, a rail under the scope, glowing lens rings at both ends,
  // scope caps and a sling swivel.
  for (const [x, y] of [
    [0.021, 0.012],
    [-0.021, 0.012],
    [0, 0.033],
  ] as const) {
    g.add(box(p.metal, x === 0 ? 0.008 : 0.004, x === 0 ? 0.004 : 0.008, 0.36, x, y, -0.5));
  }
  g.add(
    box(p.dark, 0.036, 0.012, 0.28, 0, 0.052, -0.04),
    ...ribs(p.metal, 8, 0, 0.06, -0.17, 0.09, 0.006, 0.038),
    tube(p.core, 0.033, 0.004, 0, 0.1, 0.142),
    tube(p.dark, 0.027, 0.004, 0, 0.1, 0.146),
    tube(p.dark, 0.046, 0.016, 0, 0.1, -0.235),
    tube(p.metal, 0.008, 0.02, 0, -0.06, 0.24),
  );
  const cr = crystals(core, [
    [0, -0.08, -0.12],
    [0, -0.08, -0.2],
  ]);
  g.add(...cr);
  mergeStatic(g, cr);
  // A short box magazine under the receiver, in front of the trigger guard (reload
  // milestone): a dark body with steel side lines and a steel base plate.
  const mag = magazine(
    [
      box(p.dark, 0.048, 0.078, 0.06, 0, -0.034, 0),
      box(p.metal, 0.056, 0.01, 0.068, 0, -0.077, 0),
      box(p.metal, 0.003, 0.05, 0.006, 0.0245, -0.038, -0.016),
      box(p.metal, 0.003, 0.05, 0.006, 0.0245, -0.038, 0.016),
      box(p.metal, 0.003, 0.05, 0.006, -0.0245, -0.038, -0.016),
      box(p.metal, 0.003, 0.05, 0.006, -0.0245, -0.038, 0.016),
    ],
    new Vector3(0, -0.045, -0.058),
    0,
  );
  g.add(bolt, mag);
  // Right hand on the grip, left hand under the fore-end.
  const arm = !p.arms
    ? null
    : addViewArms(
        g,
        { hand: [0, -0.1, 0.12], elbow: [0.2, -0.48, 0.5] },
        { hand: [0, -0.06, -0.3], elbow: [-0.24, -0.46, 0.02] },
        core.getHex(),
      );
  return {
    group: g,
    reload: rig(mag, 0.082, arm, bolt, 'bolt', 0.2),
    coreMaterial: p.core,
    parts: p,
    crystals: cr,
    muzzle: new Vector3(0, 0.012, -0.84),
    port: new Vector3(0.05, 0.03, 0.12),
    kick: 1.8,
    adsOffset: new Vector3(0, -0.07, -0.34),
  };
}

/** The SMG: compact, a curved magazine below, a heat core that glows while firing. */
function smg(p: Parts, core: Color): GunModel {
  const g = new Group();
  const sightY = 0.115;
  const grip = chamferedBox(p.dark, 0.055, 0.13, 0.065, 0.005);
  grip.position.set(0, -0.11, 0.09);
  grip.rotation.x = -0.2;
  // The curved magazine (reload milestone: its own part, top at the well).
  const magBody = chamferedBox(p.stone, 0.05, 0.19, 0.07, 0.006);
  magBody.position.y = -0.08;
  const mag = magazine(
    [
      magBody,
      box(p.dark, 0.056, 0.012, 0.076, 0, -0.178, 0),
      ...ribs(p.dark, 4, 0.0255, -0.08, -0.03, 0.03, 0.15),
    ],
    new Vector3(0, -0.0625, -0.08),
    0.25,
  );
  g.add(
    chamferedBox(p.stone, 0.1, 0.12, 0.36, 0.01),
    box(p.dark, 0.06, 0.03, 0.3, 0, 0.075, -0.02),
    grip,
    box(p.dark, 0.062, 0.024, 0.092, 0, -0.057, -0.081),
    tube(p.dark, 0.028, 0.16, 0, 0.015, -0.25, 0.032),
    box(p.dark, 0.04, 0.09, 0.04, 0, -0.09, -0.15),
  );
  g.add(tube(p.metal, 0.04, 0.022, 0, 0.015, -0.21));
  for (const x of [-0.051, 0.051]) g.add(box(p.core, 0.004, 0.018, 0.2, x, 0, -0.025));
  // v2 M23 details: vents along the shroud, magazine ribs, charging handle, a compensator
  // with ports, trigger and guard.
  for (const x of [-0.0505, 0.0505]) g.add(...ribs(p.dark, 7, x, 0.035, -0.17, 0.06, 0.012));
  g.add(
    box(p.metal, 0.03, 0.014, 0.02, 0.06, 0.05, 0.08),
    box(p.dark, 0.044, 0.044, 0.07, 0, 0.015, -0.355),
    tube(p.metal, 0.019, 0.01, 0, 0.015, -0.392),
    ...ribs(p.metal, 2, 0.0225, 0.02, -0.38, -0.34, 0.02),
    ...ribs(p.metal, 2, -0.0225, 0.02, -0.38, -0.34, 0.02),
    box(p.dark, 0.012, 0.012, 0.07, 0, -0.085, 0.03),
    box(p.metal, 0.008, 0.03, 0.008, 0, -0.07, 0.045),
  );
  // Open sights on the rail: a notch of two thin posts at the back and a glowing post at
  // the front whose tip sits exactly on the line of sight (nothing covers the target).
  g.add(
    box(p.metal, 0.012, 0.024, 0.016, -0.022, 0.1, 0.1),
    box(p.metal, 0.012, 0.024, 0.016, 0.022, 0.1, 0.1),
    box(p.core, 0.007, 0.03, 0.01, 0, sightY - 0.015, -0.14),
  );
  // v2 M26: a rail along the top and a trim line on each side (no stock: aimed, it
  // would sit right under the sights).
  g.add(
    ...ribs(p.metal, 9, 0, 0.093, -0.12, 0.08, 0.006, 0.05),
    box(p.metal, 0.003, 0.008, 0.3, 0.0505, -0.045, -0.01),
    box(p.metal, 0.003, 0.008, 0.3, -0.0505, -0.045, -0.01),
  );
  mergeStatic(g, []);
  g.add(mag);
  // Right hand on the grip, left hand on the front grip.
  const arm = !p.arms
    ? null
    : addViewArms(
        g,
        { hand: [0, -0.1, 0.09], elbow: [0.2, -0.49, 0.46] },
        { hand: [0, -0.115, -0.15], elbow: [-0.24, -0.47, 0.12] },
        core.getHex(),
      );
  return {
    group: g,
    reload: rig(mag, 0.184, arm, null, 'none'),
    coreMaterial: p.core,
    parts: p,
    crystals: [],
    muzzle: new Vector3(0, 0.015, -0.4),
    port: new Vector3(0.055, 0.06, 0.04),
    kick: 0.45,
    adsOffset: new Vector3(0, 0, -0.58),
    frontSightY: sightY,
  };
}

/** A tanto blade profile (x along the blade, y up), extruded thin with a small bevel. */
function bladeGeometry(): ExtrudeGeometry {
  const shape = new Shape();
  shape.moveTo(0, -0.016);
  shape.lineTo(0.17, -0.019);
  shape.lineTo(0.235, 0.003); // the tanto point
  shape.lineTo(0.205, 0.015);
  shape.lineTo(0.03, 0.019);
  shape.lineTo(0, 0.015);
  shape.closePath();
  const geo = new ExtrudeGeometry(shape, {
    depth: 0.005,
    bevelEnabled: true,
    bevelThickness: 0.0016,
    bevelSize: 0.0016,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -0.0025);
  geo.rotateY(Math.PI / 2); // the blade points along -Z, its flat faces left and right
  return geo;
}

/**
 * The knife (v2 M26 playtest: cooler): a beveled tanto blade with a glowing edge and a
 * fuller line, a slim guard, a wrapped grip and a pommel with a core ring. The blade
 * projects forward from the thumb side of the fist.
 */
function knife(p: Parts, core: Color): GunModel {
  const g = new Group();
  const blade = new Group();
  const steel = new Mesh(bladeGeometry(), [p.dark, p.metal]);
  steel.position.z = -0.02;
  blade.add(
    steel,
    // The glowing edge along the bottom and a fuller groove on both faces.
    box(p.core, 0.003, 0.002, 0.16, 0, -0.019, -0.1),
    box(p.core, 0.0085, 0.0018, 0.12, 0, 0.004, -0.1),
  );
  mergeStatic(blade, [steel]);
  // Seat the blade root inside the guard, including in the arm-free locker preview.
  blade.position.z = 0.016;
  const ready = new Group();
  if (p.arms) {
    ready.position.set(0.09, -0.055, 0.09);
    ready.rotation.set(0.24, 1.02, -0.25);
  } else {
    ready.position.set(0.02, -0.03, 0.05);
    ready.rotation.set(0.3, 0.44, -0.2);
  }
  const wrist = new Group();
  const grip = new Group();
  grip.position.z = -0.046;
  const inHand = new Group();
  inHand.position.set(0, 0.012, -0.065);
  const handle = chamferedBox(p.stone, 0.03, 0.036, 0.12, 0.006);
  handle.position.set(0, -0.012, 0.065);
  inHand.add(
    // Grip with dark wraps, the guard, the pommel and its core ring.
    handle,
    ...ribs(p.dark, 4, 0, -0.012, 0.02, 0.11, 0.038, 0.032),
    box(p.metal, 0.043, 0.03, 0.014, 0, -0.002, 0),
    box(p.metal, 0.034, 0.04, 0.02, 0, -0.012, 0.132),
    tube(p.core, 0.016, 0.004, 0, -0.012, 0.143),
    blade,
  );
  const flip = new Group();
  // The knife rolls at the index/thumb pinch. Its resting geometry stays in place.
  flip.position.set(0.012, 0.007, -0.032);
  inHand.position.sub(flip.position);
  flip.add(inHand);
  grip.add(flip);
  ready.add(grip);
  const anchor = new Group();
  anchor.position.copy(ready.position);
  ready.position.set(0, 0, 0);
  wrist.add(ready);
  anchor.add(wrist);
  g.add(anchor);
  const arm = p.arms ? addKnifeArms(g, grip, core.getHex()) : null;
  return {
    group: g,
    coreMaterial: p.core,
    parts: p,
    crystals: [],
    muzzle: new Vector3(0, 0, -0.26),
    kick: 0.3,
    adsOffset: new Vector3(0.19, -0.165, -0.55),
    knifeWrist: wrist,
    knifeFlip: flip,
    ...(arm ? { knifeFingers: arm.fingers, knifeSleeve: arm.sleeve } : {}),
  };
}

/**
 * Sizes per gun (v2 M26: pistol smaller (0.78 after the second playtest), sniper bigger,
 * SMG in between). The model scales
 * around its origin; the aimed position moves by the sights' height so they still line up.
 */
function sized(model: GunModel, scale: number, sightY = 0): GunModel {
  model.group.scale.setScalar(scale);
  model.adsOffset.y += sightY * (1 - scale);
  return model;
}

/** Build just the requested weapon (previews do not need the other three). */
export function createGunModel(
  id: WeaponId,
  colors: GunColors,
  arms = true,
  pattern: PatternId = 'none',
): GunModel {
  const core = new Color(colors.core);
  // New graphics: smoother paint and metal, so highlights read sharper (same shapes and
  // colors). Roughness 0.55/0.4/0.26 -> 0.4/0.3/0.2, the dark trim a little more metal.
  const crisp = gfxMode() === 'next';
  const parts: Parts = {
    // v2 M26: a smoother painted body and crisper trim (clean, not stony).
    stone: new MeshStandardMaterial({
      color: colors.light,
      roughness: crisp ? 0.4 : 0.55,
      metalness: 0.08,
    }),
    dark: new MeshStandardMaterial({
      color: colors.dark,
      roughness: crisp ? 0.3 : 0.4,
      metalness: crisp ? 0.55 : 0.45,
    }),
    metal: new MeshStandardMaterial({
      color: colors.metal,
      roughness: crisp ? 0.2 : 0.26,
      metalness: 0.95,
    }),
    core: new MeshBasicMaterial({ color: core.clone() }),
    arms,
  };
  const model = build(id, parts, core);
  // Locker milestone: every gun can wear a procedural pattern (baked gun space, see skinShader).
  bakeSkinSpace(model.group, [parts.stone, parts.dark, parts.metal]);
  if (pattern !== 'none') setGunSkin(model, colors, pattern);
  return model;
}

function build(id: WeaponId, parts: Parts, core: Color): GunModel {
  switch (id) {
    case WeaponId.pistol:
      return sized(pistol(parts, core), 0.78);
    case WeaponId.sniper:
      return sized(sniper(parts, core), 1.12, 0.1);
    case WeaponId.smg:
      return smg(parts, core);
    case WeaponId.knife:
      return sized(knife(parts, core), 1.2);
  }
}

/** Recolors a built gun and puts a pattern on it (or takes it off). */
export function setGunSkin(model: GunModel, colors: GunColors, pattern: PatternId): void {
  const { stone, dark, metal } = model.parts;
  stone.color.setHex(colors.light);
  dark.color.setHex(colors.dark);
  metal.color.setHex(colors.metal);
  stone.emissive.setHex(0);
  metal.emissive.setHex(0);
  model.coreMaterial.color.setHex(colors.core);
  for (const c of model.crystals) c.material.color.setHex(colors.core);
  applySkin(stone, pattern, 0, colors);
  applySkin(dark, pattern, 1, colors);
  applySkin(metal, pattern, 2, colors);
}

/** A gun's colors and pattern (locker milestone: one per gun). */
export interface GunLook {
  colors: GunColors;
  pattern: PatternId;
}

/** Builds every first-person weapon, indexed by `WeaponId`, each in its own look. */
export function createGunModels(looks: readonly GunLook[], arms = true): GunModel[] {
  return [WeaponId.pistol, WeaponId.sniper, WeaponId.smg, WeaponId.knife].map((id) => {
    const look = looks[id] ?? (looks[0] as GunLook);
    return createGunModel(id, look.colors, arms, look.pattern);
  });
}
