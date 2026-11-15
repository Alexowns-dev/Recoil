import {
  BoxGeometry,
  BufferAttribute,
  Color,
  CylinderGeometry,
  DoubleSide,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WeaponId } from '../sim/config';
import type { RoyaleLoot } from '../game/modes/royaleLoot';
import type { RoyaleZone } from '../game/modes/royaleZone';
import { createGunModel, type GunColors } from './gunModels';
import {
  bandages,
  battery,
  batteryCores,
  cellCores,
  cells,
  medkit,
  pistolAmmo,
  smgAmmo,
  sniperAmmo,
} from './lootModels';

/** Loot colors per tier (grey, blue, gold); also used by the HUD. */
export const TIER_COLORS = ['#c4c7cc', '#4aa3ff', '#ffc94a'] as const;
/** The guns' own paint per tier: grey steel, blue, gold. */
const TIER_PAINT: readonly GunColors[] = [
  { light: 0xb9bec4, dark: 0x50555c, metal: 0xd8dde2, core: 0xe8eef2 },
  { light: 0x3f86e0, dark: 0x1d3560, metal: 0x9cc8ff, core: 0x7fdcff },
  { light: 0xe8b84a, dark: 0x6a4e14, metal: 0xffe7a0, core: 0xfff2b0 },
];
/** m: how long each gun lies on the floor. */
const LENGTH: Record<number, number> = {
  [WeaponId.pistol]: 0.5,
  [WeaponId.smg]: 0.8,
  [WeaponId.sniper]: 1.25,
};
const GUNS = [WeaponId.pistol, WeaponId.smg, WeaponId.sniper] as const;
const ZONE_HEIGHT = 140;
/** m around the camera within which loot is drawn (guns are detailed models). */
const DRAW_RANGE = 70;
/** m within which blue and gold guns show their beam; its height. */
const BEAM_RANGE = 220;
const BEAM_HEIGHT = 5;
/** m the camera moves before the loot is placed again. */
const REPLACE = 10;
/** Items a match may add to the map's own (dropped by the fallen, swapped, from the sky). */
const EXTRA = 900;
/** m per tick a supply drop falls (it starts DROP_FALL s up: 10 s x 60 x 0.2 = 120 m). */
const DROP_SPEED = 0.2;
const UP = new Vector3(0, 1, 0);

/**
 * A first-person gun model as one static geometry with its colors in the vertices, lying on
 * its side on the floor (origin under its middle), `length` m long.
 */
function lyingGun(id: WeaponId, paint: GunColors, length: number): BufferGeometry {
  const group = createGunModel(id, paint, false).group;
  group.scale.setScalar(1);
  group.updateMatrixWorld(true);
  const parts: BufferGeometry[] = [];
  const c = new Color();
  group.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    const g = source.applyMatrix4(mesh.matrixWorld);
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    c.copy((mesh.material as Material & { color: Color }).color);
    const n = g.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new BufferAttribute(colors, 3));
    parts.push(g);
  });
  const merged = mergeGeometries(parts) as BufferGeometry;
  // On its side: the model's up turns sideways, its length stays along z.
  merged.rotateZ(Math.PI / 2);
  merged.computeBoundingBox();
  const box = merged.boundingBox;
  if (!box) return merged;
  const size = new Vector3();
  box.getSize(size);
  const k = length / Math.max(size.x, size.y, size.z);
  const mid = new Vector3();
  box.getCenter(mid);
  merged.translate(-mid.x, -box.min.y, -mid.z);
  merged.scale(k, k, k);
  merged.translate(0, 0.02, 0);
  return merged;
}

/**
 * What the Battle Royale adds to the world (v4 M34, M35 playtest: "the guns should lie flat
 * on the floor"): every gun lying on the map as its own model in its tier's paint (one
 * instanced mesh per gun and tier), a thin beam in its tier color over the blue
 * and gold ones, and the zone as a translucent wall. About a dozen draw calls in all.
 */
export class RoyaleView {
  private readonly guns: InstancedMesh[] = [];
  /** Ammo per gun kind (pistol, SMG, sniper), bandages, medkits, cells, batteries. */
  private readonly ammo: InstancedMesh[];
  private readonly bandages: InstancedMesh;
  private readonly medkits: InstancedMesh;
  private readonly cells: InstancedMesh;
  private readonly cellCores: InstancedMesh;
  private readonly batteries: InstancedMesh;
  private readonly batteryCores: InstancedMesh;
  /** Every item mesh but the guns and beams. */
  private readonly items: InstancedMesh[];
  private readonly chests: InstancedMesh;
  private readonly bands: InstancedMesh;
  private readonly cap: number;
  private readonly beams: InstancedMesh;
  private readonly wall: Mesh;
  private shownVersion = -1;
  private shownRound = -1;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly p = new Vector3();
  private readonly s = new Vector3(1, 1, 1);
  private readonly color = new Color();
  /** Where the camera was when the loot was last placed. */
  private readonly placedAt = { x: 1e9, z: 1e9 };
  /** Supply drop crates on their way down (a few at most). */
  private readonly crates: Mesh[] = [];
  private falling = 0;
  /** Every instanced mesh placed per round of placing. */
  private readonly all: InstancedMesh[];

  constructor(
    scene: Scene,
    private readonly loot: RoyaleLoot,
    private readonly zone: RoyaleZone,
  ) {
    // Room for what fallen fighters, swaps and supply drops add during a match.
    const n = loot.items.length + EXTRA;
    this.cap = n;
    const material = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.4,
      metalness: 0.35,
    });
    for (const id of GUNS) {
      for (let tier = 0; tier < 3; tier++) {
        const mesh = new InstancedMesh(
          lyingGun(id, TIER_PAINT[tier] as GunColors, LENGTH[id] ?? 0.8),
          material,
          n,
        );
        mesh.frustumCulled = false;
        mesh.count = 0;
        this.guns.push(mesh);
      }
    }
    this.beams = new InstancedMesh(
      new BoxGeometry(0.06, BEAM_HEIGHT, 0.06),
      new MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
      n,
    );
    for (let i = 0; i < n; i++) {
      this.beams.setColorAt(i, this.color);
    }
    this.beams.frustumCulled = false;
    this.wall = new Mesh(
      new CylinderGeometry(1, 1, ZONE_HEIGHT, 96, 1, true),
      new MeshBasicMaterial({
        color: 0x5fb4ff,
        transparent: true,
        opacity: 0.22,
        side: DoubleSide,
        depthWrite: false,
      }),
    );
    this.wall.frustumCulled = false;
    this.wall.renderOrder = 3;
    scene.add(...this.guns, this.beams, this.wall);
    // Ammo per gun kind, bandages, medkits, shield cells and batteries (v4 M37 playtest:
    // "recognizable"): small models with their colors in the vertices; the shields' cores glow.
    const items = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 });
    const glow = new MeshBasicMaterial({ color: 0x6fc3ff, toneMapped: false });
    const mesh = (g: BufferGeometry, m: Material = items): InstancedMesh =>
      new InstancedMesh(g, m, n);
    this.ammo = [mesh(pistolAmmo()), mesh(sniperAmmo()), mesh(smgAmmo())];
    this.bandages = mesh(bandages());
    this.medkits = mesh(medkit());
    this.cells = mesh(cells());
    this.cellCores = mesh(cellCores(), glow);
    this.batteries = mesh(battery());
    this.batteryCores = mesh(batteryCores(), glow);
    // Chests: a wooden box with a gold band and lock (v4 M36).
    this.chests = new InstancedMesh(
      new BoxGeometry(1.0, 0.62, 0.62).translate(0, 0.31, 0),
      new MeshStandardMaterial({ color: 0x8a5a2c, roughness: 0.7, metalness: 0.05 }),
      n,
    );
    this.bands = new InstancedMesh(
      mergeGeometries([
        new BoxGeometry(1.04, 0.08, 0.66).translate(0, 0.46, 0),
        new BoxGeometry(0.16, 0.18, 0.04).translate(0, 0.4, 0.33),
      ]) as BufferGeometry,
      new MeshStandardMaterial({ color: 0xffc94a, roughness: 0.3, metalness: 0.8 }),
      n,
    );
    this.items = [
      ...this.ammo,
      this.bandages,
      this.medkits,
      this.cells,
      this.cellCores,
      this.batteries,
      this.batteryCores,
      this.chests,
      this.bands,
    ];
    for (const m of this.items) {
      m.frustumCulled = false;
      m.count = 0;
    }
    scene.add(...this.items);
    this.all = [...this.guns, ...this.items, this.beams];
    const crateMaterial = new MeshStandardMaterial({
      color: 0xc99a3a,
      roughness: 0.6,
      metalness: 0.2,
    });
    const chuteMaterial = new MeshBasicMaterial({ color: 0xffc94a, toneMapped: false });
    for (let i = 0; i < 4; i++) {
      const crate = new Mesh(new BoxGeometry(1.2, 1.2, 1.2), crateMaterial);
      const chute = new Mesh(new CylinderGeometry(2.2, 0.4, 1.4, 12, 1, true), chuteMaterial);
      chute.position.y = 4.2;
      (chute.material as MeshBasicMaterial).side = DoubleSide;
      const flare = new Mesh(new BoxGeometry(0.15, 60, 0.15), this.beams.material);
      flare.position.y = -30;
      crate.add(chute, flare);
      // Visible (far under the map) until the first frame: the start-up shader compile sees
      // it, so the first drop does not stall the game building its shaders (v4 M37 playtest).
      crate.position.y = -1000;
      this.crates.push(crate);
      scene.add(crate);
    }
  }

  /** Per frame: the guns follow the loot (only when something changed), the wall the zone. */
  update(seconds: number, tick = 0, camera: { x: number; z: number } = { x: 0, z: 0 }): void {
    // Supply drops falling: the guns show once they are down (their spot changes as they land).
    let falling = 0;
    for (const item of this.loot.items) {
      if (!item.drop || item.taken) continue;
      const left = (item.landTick ?? 0) - tick;
      const crate = this.crates[falling];
      if (left > 0 && crate) {
        crate.visible = true;
        crate.position.set(item.pos.x, item.pos.y + 0.6 + left * DROP_SPEED, item.pos.z);
        crate.rotation.y = seconds * 0.6;
        falling++;
      }
    }
    for (let i = falling; i < this.crates.length; i++) (this.crates[i] as Mesh).visible = false;
    // Once one is down its gun is placed (not every frame while it falls: that stuttered).
    if (falling !== this.falling) this.shownVersion = -1;
    this.falling = falling;
    // Placed again when the loot changed or the camera moved on: only what is near is drawn
    // (v4 M37 playtest: "the loot lags"; 400 detailed guns across the island were drawn every
    // frame). Beams for blue and gold carry further, so you see where the good guns are.
    const moved = Math.hypot(camera.x - this.placedAt.x, camera.z - this.placedAt.z) > REPLACE;
    if (this.shownVersion !== this.loot.version || this.shownRound !== this.loot.round || moved) {
      this.shownVersion = this.loot.version;
      this.shownRound = this.loot.round;
      this.placedAt.x = camera.x;
      this.placedAt.z = camera.z;
      const all = this.all;
      for (const m of all) m.count = 0;
      this.loot.items.forEach((item, i) => {
        if (item.taken || (item.landTick ?? 0) > tick) return;
        const d = Math.hypot(item.pos.x - camera.x, item.pos.z - camera.z);
        const beam = item.kind === 'gun' && item.tier > 0 && d < BEAM_RANGE;
        if (beam && this.beams.count < this.cap) {
          this.color.set(TIER_COLORS[item.tier] ?? TIER_COLORS[0]);
          this.beams.setColorAt(this.beams.count, this.color);
          this.m.makeTranslation(item.pos.x, item.pos.y + BEAM_HEIGHT / 2 + 0.3, item.pos.z);
          this.beams.setMatrixAt(this.beams.count++, this.m);
        }
        if (d > DRAW_RANGE) return;
        this.q.setFromAxisAngle(UP, ((i * 2.399) % (Math.PI * 2)) - Math.PI);
        this.p.set(item.pos.x, item.pos.y, item.pos.z);
        this.m.compose(this.p, this.q, this.s);
        if (item.kind === 'ammo') {
          const box = this.ammo[item.weapon] ?? (this.ammo[0] as InstancedMesh);
          box.setMatrixAt(box.count++, this.m);
        } else if (item.kind === 'medkit') {
          const kit = item.tier > 0 ? this.medkits : this.bandages;
          kit.setMatrixAt(kit.count++, this.m);
        } else if (item.kind === 'shield') {
          const [shell, core] =
            item.tier > 0 ? [this.batteries, this.batteryCores] : [this.cells, this.cellCores];
          shell.setMatrixAt(shell.count, this.m);
          core.setMatrixAt(core.count++, this.m);
          shell.count++;
        } else if (item.kind === 'chest' && item.look === 'egg') {
          // The duck's golden egg: drawn by island life (render/island/duck.ts).
        } else if (item.kind === 'chest') {
          this.chests.setMatrixAt(this.chests.count++, this.m);
          this.bands.setMatrixAt(this.bands.count++, this.m);
        } else {
          const slot = GUNS.indexOf(item.weapon as (typeof GUNS)[number]);
          const mesh = this.guns[Math.max(0, slot) * 3 + item.tier];
          if (mesh && mesh.count < this.cap) mesh.setMatrixAt(mesh.count++, this.m);
        }
      });
      for (const g of all) g.instanceMatrix.needsUpdate = true;
      if (this.beams.instanceColor) this.beams.instanceColor.needsUpdate = true;
    }
    const z = this.zone.now;
    this.wall.visible = z.r > 0.5;
    this.wall.position.set(z.x, ZONE_HEIGHT / 2 - 10, z.z);
    this.wall.scale.set(Math.max(0.5, z.r), 1, Math.max(0.5, z.r));
    (this.wall.material as MeshBasicMaterial).opacity = 0.18 + 0.06 * Math.sin(seconds * 2);
  }
}
