import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  CanvasTexture,
  CircleGeometry,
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
import type { LootItem, RoyaleLoot } from '../game/modes/royaleLoot';
import type { RoyaleZone } from '../game/modes/royaleZone';
import { createGunModel, type GunColors } from './gunModels';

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
/** Items a match may add to the map's own (dropped by the fallen, swapped, from the sky). */
const EXTRA = 900;
/** Glow colors of the other items: ammo by gun kind, medkits, shield cells. */
const AMMO_COLORS: Record<number, string> = {
  [WeaponId.pistol]: '#f0c860',
  [WeaponId.smg]: '#f08a3a',
  [WeaponId.sniper]: '#8fd070',
};

function colorOf(item: LootItem): string {
  if (item.kind === 'gun') return TIER_COLORS[item.tier] ?? TIER_COLORS[0];
  if (item.kind === 'ammo') return AMMO_COLORS[item.weapon] ?? '#f0c860';
  if (item.kind === 'chest') return '#ffc94a';
  return item.kind === 'medkit' ? '#ff6a5a' : '#6fc3ff';
}
/** m per tick a supply drop falls (it starts DROP_FALL s up: 10 s x 60 x 0.2 = 120 m). */
const DROP_SPEED = 0.2;
const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const UP = new Vector3(0, 1, 0);

/** A soft round spot, bright in the middle and fading out (the glow under a gun). */
function softSpot(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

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
 * instanced mesh per gun and tier), a soft glow on the floor under it, a beam over the blue
 * and gold ones, and the zone as a translucent wall. About a dozen draw calls in all.
 */
export class RoyaleView {
  private readonly guns: InstancedMesh[] = [];
  private readonly ammo: InstancedMesh;
  private readonly medkits: InstancedMesh;
  private readonly crosses: InstancedMesh;
  private readonly cells: InstancedMesh;
  private readonly chests: InstancedMesh;
  private readonly bands: InstancedMesh;
  private readonly cap: number;
  private readonly glow: InstancedMesh;
  private readonly beams: InstancedMesh;
  private readonly wall: Mesh;
  private shownVersion = -1;
  private shownRound = -1;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly p = new Vector3();
  private readonly s = new Vector3(1, 1, 1);
  private readonly color = new Color();
  /** Supply drop crates on their way down (a few at most). */
  private readonly crates: Mesh[] = [];
  private falling = 0;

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
    const glowGeometry = new CircleGeometry(0.85, 24);
    glowGeometry.rotateX(-Math.PI / 2);
    this.glow = new InstancedMesh(
      glowGeometry,
      new MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.55,
        map: softSpot(),
        toneMapped: false,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
      n,
    );
    this.beams = new InstancedMesh(
      new BoxGeometry(0.1, 7, 0.1),
      new MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.4,
        toneMapped: false,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
      n,
    );
    for (let i = 0; i < n; i++) {
      this.glow.setColorAt(i, this.color);
      this.beams.setColorAt(i, this.color);
    }
    this.glow.frustumCulled = false;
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
    scene.add(...this.guns, this.glow, this.beams, this.wall);
    // Ammo boxes (colored by gun kind), medkits (white with a red cross), shield cells.
    const plain = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.1 });
    this.ammo = new InstancedMesh(new BoxGeometry(0.42, 0.24, 0.3).translate(0, 0.12, 0), plain, n);
    this.medkits = new InstancedMesh(
      new BoxGeometry(0.5, 0.26, 0.36).translate(0, 0.13, 0),
      plain,
      n,
    );
    const cross = mergeGeometries([
      new BoxGeometry(0.28, 0.02, 0.08).translate(0, 0.27, 0),
      new BoxGeometry(0.08, 0.02, 0.24).translate(0, 0.27, 0),
    ]) as BufferGeometry;
    this.crosses = new InstancedMesh(cross, new MeshBasicMaterial({ color: 0xd8342c }), n);
    this.cells = new InstancedMesh(
      new CylinderGeometry(0.13, 0.13, 0.36, 12).translate(0, 0.18, 0),
      new MeshBasicMaterial({ color: 0x6fc3ff, toneMapped: false }),
      n,
    );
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
    for (const m of [this.ammo, this.medkits, this.crosses, this.cells, this.chests, this.bands]) {
      m.frustumCulled = false;
      m.count = 0;
    }
    for (let i = 0; i < n; i++) this.ammo.setColorAt(i, this.color);
    scene.add(this.ammo, this.medkits, this.crosses, this.cells, this.chests, this.bands);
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
      crate.visible = false;
      this.crates.push(crate);
      scene.add(crate);
    }
  }

  /** Per frame: the guns follow the loot (only when something changed), the wall the zone. */
  update(seconds: number, tick = 0): void {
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
    // While one falls, and once it is down, the guns are placed again.
    if (falling > 0 || falling !== this.falling) this.shownVersion = -1;
    this.falling = falling;
    if (this.shownRound !== this.loot.round) {
      this.shownRound = this.loot.round;
      this.shownVersion = -1;
      this.loot.items.forEach((item, i) => {
        this.color.set(TIER_COLORS[item.tier] ?? TIER_COLORS[0]);
        this.glow.setColorAt(i, this.color);
        this.beams.setColorAt(i, this.color);
      });
      if (this.glow.instanceColor) this.glow.instanceColor.needsUpdate = true;
      if (this.beams.instanceColor) this.beams.instanceColor.needsUpdate = true;
    }
    if (this.shownVersion !== this.loot.version) {
      this.shownVersion = this.loot.version;
      for (const g of this.guns) g.count = 0;
      for (const m of [
        this.ammo,
        this.medkits,
        this.crosses,
        this.cells,
        this.chests,
        this.bands,
      ]) {
        m.count = 0;
      }
      this.loot.items.forEach((item, i) => {
        if (i >= this.cap) return;
        if (item.taken || (item.landTick ?? 0) > tick) {
          this.glow.setMatrixAt(i, HIDDEN);
          this.beams.setMatrixAt(i, HIDDEN);
          return;
        }
        this.color.set(colorOf(item));
        this.glow.setColorAt(i, this.color);
        this.beams.setColorAt(i, this.color);
        this.q.setFromAxisAngle(UP, ((i * 2.399) % (Math.PI * 2)) - Math.PI);
        this.p.set(item.pos.x, item.pos.y, item.pos.z);
        this.m.compose(this.p, this.q, this.s);
        if (item.kind === 'ammo') {
          this.ammo.setColorAt(this.ammo.count, this.color);
          this.ammo.setMatrixAt(this.ammo.count++, this.m);
        } else if (item.kind === 'medkit') {
          this.medkits.setMatrixAt(this.medkits.count++, this.m);
          this.crosses.setMatrixAt(this.crosses.count++, this.m);
        } else if (item.kind === 'shield') this.cells.setMatrixAt(this.cells.count++, this.m);
        else if (item.kind === 'chest') {
          this.chests.setMatrixAt(this.chests.count++, this.m);
          this.bands.setMatrixAt(this.bands.count++, this.m);
        }
        const slot = GUNS.indexOf(item.weapon as (typeof GUNS)[number]);
        const mesh = item.kind === 'gun' ? this.guns[Math.max(0, slot) * 3 + item.tier] : undefined;
        if (mesh) {
          // Each gun turned its own way (from its index: the same every time).
          this.q.setFromAxisAngle(UP, ((i * 2.399) % (Math.PI * 2)) - Math.PI);
          this.p.set(item.pos.x, item.pos.y, item.pos.z);
          mesh.setMatrixAt(mesh.count++, this.m.compose(this.p, this.q, this.s));
        }
        this.m.makeTranslation(item.pos.x, item.pos.y + 0.03, item.pos.z);
        this.glow.setMatrixAt(i, this.m);
        if (item.kind === 'gun' && item.tier > 0) {
          this.m.makeTranslation(item.pos.x, item.pos.y + 3.6, item.pos.z);
          this.beams.setMatrixAt(i, this.m);
        } else this.beams.setMatrixAt(i, HIDDEN);
      });
      for (const g of [
        ...this.guns,
        this.ammo,
        this.medkits,
        this.crosses,
        this.cells,
        this.chests,
        this.bands,
      ]) {
        g.instanceMatrix.needsUpdate = true;
      }
      for (const g of [this.glow, this.beams, this.ammo]) {
        if (g.instanceColor) g.instanceColor.needsUpdate = true;
      }
      this.glow.instanceMatrix.needsUpdate = true;
      this.beams.instanceMatrix.needsUpdate = true;
    }
    (this.glow.material as MeshBasicMaterial).opacity = 0.75 + 0.25 * Math.sin(seconds * 3);
    const z = this.zone.now;
    this.wall.visible = z.r > 0.5;
    this.wall.position.set(z.x, ZONE_HEIGHT / 2 - 10, z.z);
    this.wall.scale.set(Math.max(0.5, z.r), 1, Math.max(0.5, z.r));
    (this.wall.material as MeshBasicMaterial).opacity = 0.18 + 0.06 * Math.sin(seconds * 2);
  }
}
