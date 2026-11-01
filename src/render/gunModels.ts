import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  Vector3,
  type Material,
} from 'three';
import { WeaponId } from '../sim/config';
import { addViewArms } from './viewArms';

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
  /** Melee: a shot is a slash (swing), not a kick back. */
  slash?: boolean;
  /** Its materials (an animated skin recolors them every frame). */
  parts: { stone: MeshStandardMaterial; dark: MeshStandardMaterial; metal: MeshStandardMaterial };
}

const tmp = new Color();

/**
 * The animated skin (M22, "Ascendant"): the core runs through the spectrum, the brass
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

/** The artifact pistol (pre-M16 weapon): stone body, brass rings, a glowing core. */
function pistol(p: Parts, core: Color): GunModel {
  const g = new Group();
  const grip = box(p.dark, 0.06, 0.14, 0.07, 0, -0.11, 0.1);
  grip.rotation.x = -0.25;
  g.add(
    box(p.stone, 0.095, 0.11, 0.34, 0, 0, 0),
    box(p.dark, 0.1, 0.035, 0.36, 0, 0.07, 0),
    grip,
    tube(p.dark, 0.03, 0.28, 0, 0.012, -0.3, 0.038),
  );
  for (const z of [-0.21, -0.3, -0.39]) g.add(tube(p.metal, 0.046, 0.022, 0, 0.012, z));
  for (const x of [-0.049, 0.049]) g.add(box(p.core, 0.004, 0.03, 0.22, x, 0, -0.01));
  // Sights: a notch at the back, a glowing post at the front (what you aim with).
  g.add(
    box(p.metal, 0.018, 0.022, 0.02, -0.022, 0.098, 0.15),
    box(p.metal, 0.018, 0.022, 0.02, 0.022, 0.098, 0.15),
    box(p.core, 0.008, 0.026, 0.012, 0, 0.1, -0.16),
  );
  // On the left side of the slide: in view from the hip, never on the line of sight.
  const cr = crystals(core, [
    [-0.06, 0.035, 0.06],
    [-0.06, 0.035, -0.04],
  ]);
  g.add(...cr);
  // Both hands on the grip: the left one cups the right from below.
  if (p.arms)
    addViewArms(
      g,
      { hand: [0, -0.1, 0.1], elbow: [0.2, -0.5, 0.46] },
      { hand: [-0.035, -0.13, 0.075], elbow: [-0.26, -0.5, 0.4] },
      core.getHex(),
    );
  return {
    group: g,
    coreMaterial: p.core,
    parts: p,
    crystals: cr,
    muzzle: new Vector3(0, 0.012, -0.46),
    kick: 1,
    adsOffset: new Vector3(0, -0.074, -0.64),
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
  const cr = crystals(core, [
    [0, -0.08, -0.12],
    [0, -0.08, -0.2],
  ]);
  g.add(...cr);
  // Right hand on the grip, left hand under the fore-end.
  if (p.arms)
    addViewArms(
      g,
      { hand: [0, -0.1, 0.12], elbow: [0.2, -0.48, 0.5] },
      { hand: [0, -0.06, -0.3], elbow: [-0.24, -0.46, 0.02] },
      core.getHex(),
    );
  return {
    group: g,
    coreMaterial: p.core,
    parts: p,
    crystals: cr,
    muzzle: new Vector3(0, 0.012, -0.84),
    kick: 1.8,
    adsOffset: new Vector3(0, -0.07, -0.34),
  };
}

/** The SMG: compact, a curved magazine below, a heat core that glows while firing. */
function smg(p: Parts, core: Color): GunModel {
  const g = new Group();
  const grip = box(p.dark, 0.055, 0.13, 0.065, 0, -0.11, 0.09);
  grip.rotation.x = -0.2;
  const mag = box(p.metal, 0.05, 0.19, 0.07, 0, -0.14, -0.1);
  mag.rotation.x = 0.25;
  g.add(
    box(p.stone, 0.1, 0.12, 0.36, 0, 0, 0),
    box(p.dark, 0.06, 0.03, 0.3, 0, 0.075, -0.02),
    grip,
    mag,
    tube(p.dark, 0.028, 0.16, 0, 0.015, -0.25, 0.032),
    box(p.dark, 0.04, 0.09, 0.04, 0, -0.09, -0.15),
  );
  g.add(tube(p.metal, 0.04, 0.022, 0, 0.015, -0.21));
  for (const x of [-0.051, 0.051]) g.add(box(p.core, 0.004, 0.035, 0.24, x, 0, -0.02));
  // Open sights on the rail: a notch of two thin posts at the back and a glowing post at
  // the front whose tip sits exactly on the line of sight (nothing covers the target).
  g.add(
    box(p.metal, 0.012, 0.024, 0.016, -0.022, 0.1, 0.1),
    box(p.metal, 0.012, 0.024, 0.016, 0.022, 0.1, 0.1),
    box(p.core, 0.007, 0.03, 0.01, 0, 0.1, -0.14),
  );
  // Right hand on the grip, left hand on the front grip.
  if (p.arms)
    addViewArms(
      g,
      { hand: [0, -0.1, 0.09], elbow: [0.2, -0.49, 0.46] },
      { hand: [0, -0.115, -0.15], elbow: [-0.24, -0.47, 0.12] },
      core.getHex(),
    );
  return {
    group: g,
    coreMaterial: p.core,
    parts: p,
    crystals: [],
    muzzle: new Vector3(0, 0.015, -0.34),
    kick: 0.45,
    adsOffset: new Vector3(0, -0.076, -0.58),
  };
}

/** The knife (M22): a stone grip, a brass guard and a dark blade with a glowing edge. */
function knife(p: Parts, core: Color): GunModel {
  const g = new Group();
  const blade = new Group();
  blade.add(
    box(p.dark, 0.012, 0.05, 0.24, 0, 0.004, -0.14),
    box(p.core, 0.014, 0.008, 0.22, 0, -0.023, -0.14),
    box(p.dark, 0.012, 0.03, 0.04, 0, 0.012, -0.27),
  );
  // Tilted up a little, edge down: ready to slash.
  blade.rotation.x = 0.18;
  g.add(
    box(p.stone, 0.036, 0.042, 0.13, 0, -0.02, 0.06),
    box(p.metal, 0.075, 0.024, 0.02, 0, -0.008, -0.01),
    box(p.metal, 0.042, 0.046, 0.025, 0, -0.02, 0.135),
    blade,
  );
  if (p.arms) {
    addViewArms(g, { hand: [0, -0.02, 0.06], elbow: [0.2, -0.46, 0.44] }, null, core.getHex());
  }
  return {
    group: g,
    coreMaterial: p.core,
    parts: p,
    crystals: [],
    muzzle: new Vector3(0, 0, -0.28),
    kick: 0.3,
    adsOffset: new Vector3(0.19, -0.165, -0.55),
    slash: true,
  };
}

/** Builds the three first-person guns (indexed by `WeaponId`) in the given colors. */
export function createGunModels(colors: GunColors, arms = true): GunModel[] {
  const core = new Color(colors.core);
  const make = (): Parts => ({
    stone: new MeshStandardMaterial({ color: colors.light, roughness: 0.75, metalness: 0 }),
    dark: new MeshStandardMaterial({ color: colors.dark, roughness: 0.42, metalness: 0.35 }),
    metal: new MeshStandardMaterial({ color: colors.metal, roughness: 0.32, metalness: 0.9 }),
    core: new MeshBasicMaterial({ color: core.clone() }),
    arms,
  });
  const models: GunModel[] = [];
  models[WeaponId.pistol] = pistol(make(), core);
  models[WeaponId.sniper] = sniper(make(), core);
  models[WeaponId.smg] = smg(make(), core);
  models[WeaponId.knife] = knife(make(), core);
  return models;
}
