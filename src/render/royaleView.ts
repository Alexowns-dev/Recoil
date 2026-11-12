import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Scene,
} from 'three';
import type { RoyaleLoot } from '../game/modes/royaleLoot';
import type { RoyaleZone } from '../game/modes/royaleZone';

/** Loot colors per tier (grey, blue, gold); also used by the HUD. */
export const TIER_COLORS = ['#c4c7cc', '#4aa3ff', '#ffc94a'] as const;
const ZONE_HEIGHT = 140;
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

/**
 * What the Battle Royale adds to the world (v4 M34): a glowing case for every gun lying
 * on the map (one instanced mesh, hidden once taken), a beam over the blue and gold ones,
 * and the zone as a translucent wall. Two to three draw calls in all.
 */
export class RoyaleView {
  private readonly cases: InstancedMesh;
  private readonly beams: InstancedMesh;
  private readonly wall: Mesh;
  private shownVersion = -1;
  private shownRound = -1;
  private readonly m = new Matrix4();
  private readonly color = new Color();

  constructor(
    scene: Scene,
    private readonly loot: RoyaleLoot,
    private readonly zone: RoyaleZone,
  ) {
    const n = Math.max(1, loot.items.length);
    this.cases = new InstancedMesh(
      new BoxGeometry(0.9, 0.35, 0.45),
      // Not tone mapped: the tier colors read as they are, even in the shade.
      new MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      n,
    );
    this.beams = new InstancedMesh(
      new BoxGeometry(0.12, 6, 0.12),
      new MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.45,
        toneMapped: false,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
      n,
    );
    for (let i = 0; i < n; i++) {
      this.cases.setColorAt(i, this.color);
      this.beams.setColorAt(i, this.color);
    }
    this.cases.frustumCulled = false;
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
    scene.add(this.cases, this.beams, this.wall);
  }

  /** Per frame: cases follow the loot (only when something was taken), the wall the zone. */
  update(seconds: number): void {
    if (this.shownRound !== this.loot.round) {
      this.shownRound = this.loot.round;
      this.shownVersion = -1;
      this.loot.items.forEach((item, i) => {
        this.color.set(TIER_COLORS[item.tier] ?? TIER_COLORS[0]);
        this.cases.setColorAt(i, this.color);
        this.beams.setColorAt(i, this.color);
      });
      if (this.cases.instanceColor) this.cases.instanceColor.needsUpdate = true;
      if (this.beams.instanceColor) this.beams.instanceColor.needsUpdate = true;
    }
    if (this.shownVersion !== this.loot.version) {
      this.shownVersion = this.loot.version;
      this.loot.items.forEach((item, i) => {
        if (item.taken) {
          this.cases.setMatrixAt(i, HIDDEN);
          this.beams.setMatrixAt(i, HIDDEN);
          return;
        }
        this.m.makeTranslation(item.pos.x, item.pos.y + 0.45, item.pos.z);
        this.cases.setMatrixAt(i, this.m);
        if (item.tier > 0) {
          this.m.makeTranslation(item.pos.x, item.pos.y + 3.5, item.pos.z);
          this.beams.setMatrixAt(i, this.m);
        } else this.beams.setMatrixAt(i, HIDDEN);
      });
      this.cases.instanceMatrix.needsUpdate = true;
      this.beams.instanceMatrix.needsUpdate = true;
    }
    const z = this.zone.now;
    this.wall.visible = z.r > 0.5;
    this.wall.position.set(z.x, ZONE_HEIGHT / 2 - 10, z.z);
    this.wall.scale.set(Math.max(0.5, z.r), 1, Math.max(0.5, z.r));
    (this.wall.material as MeshBasicMaterial).opacity = 0.18 + 0.06 * Math.sin(seconds * 2);
  }
}
