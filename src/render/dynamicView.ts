import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Scene,
  type ShaderMaterial,
} from 'three';
import { secondsToTicks, TICK_RATE } from '../sim/config';
import { moverOffset } from '../sim/dynamicState';
import type { LevelDef, MoverDef, Vec3 } from '../sim/types';
import type { World } from '../sim/world';
import { createLevelMaterial } from './levelMaterial';
import { buildBoxGeometry } from './levelMesh';
import { activeStyle } from './style';
import { SurfaceLayer } from './textures';

/** Same as the sim's gate (src/sim/dynamic.ts). */
const GATE_OPEN_TIME = 0.5;
const TARGET_LIVE = new Color(0xff4a3d);
const TARGET_DONE = new Color(0x5fd28a);

const offset: Vec3 = { x: 0, y: 0, z: 0 };

/**
 * The level's moving parts (v2 M25): moving platforms (level surface, accent sides,
 * interpolated between ticks so they glide), shoot-to-open gates (a glowing field that
 * sinks once its target is hit), the targets (red, green once hit) and jump pads
 * (a pulsing glow). A few meshes per level, nothing allocated per frame.
 */
export class DynamicView {
  private readonly movers: Mesh[] = [];
  private readonly gates: Mesh[] = [];
  private readonly targets: Mesh<BoxGeometry, MeshBasicMaterial>[] = [];
  private readonly padGlow: MeshBasicMaterial | null = null;
  private readonly material: ShaderMaterial | null = null;

  constructor(
    scene: Scene,
    private readonly level: LevelDef,
  ) {
    const style = activeStyle();
    const accent = new Color(style.accent);
    if (level.movers?.length) {
      this.material = createLevelMaterial();
      const side = new Color(style.materials.platform).lerp(accent, 0.45);
      const top = new Color(style.topColors?.floor ?? style.materials.floor);
      for (const m of level.movers) {
        const size = { x: m.max.x - m.min.x, y: m.max.y - m.min.y, z: m.max.z - m.min.z };
        const geometry = buildBoxGeometry([
          {
            min: { x: 0, y: 0, z: 0 },
            max: size,
            side,
            top,
            layerTop: SurfaceLayer.plates,
            layerSide: SurfaceLayer.cladding,
          },
        ]);
        const mesh = new Mesh(geometry, this.material);
        mesh.matrixAutoUpdate = false;
        scene.add(mesh);
        this.movers.push(mesh);
      }
    }
    const gateMaterial = new MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    for (const g of level.gates ?? []) {
      const geometry = new BoxGeometry(g.max.x - g.min.x, g.max.y - g.min.y, g.max.z - g.min.z);
      // Pivot at the bottom: sinking is a y scale.
      geometry.translate(0, (g.max.y - g.min.y) / 2, 0);
      const gate = new Mesh(geometry, gateMaterial);
      gate.position.set((g.min.x + g.max.x) / 2, g.min.y, (g.min.z + g.max.z) / 2);
      scene.add(gate);
      this.gates.push(gate);
      const t = g.target;
      const target = new Mesh(
        new BoxGeometry(t.max.x - t.min.x, t.max.y - t.min.y, t.max.z - t.min.z),
        new MeshBasicMaterial({ color: TARGET_LIVE }),
      );
      target.position.set(
        (t.min.x + t.max.x) / 2,
        (t.min.y + t.max.y) / 2,
        (t.min.z + t.max.z) / 2,
      );
      scene.add(target);
      this.targets.push(target);
    }
    if (level.pads?.length) {
      // Normal blending: an additive glow vanishes on sunlit roofs.
      this.padGlow = new MeshBasicMaterial({
        color: accent,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      });
      const base = new MeshBasicMaterial({ color: new Color(style.weapon.dark) });
      for (const p of level.pads) {
        const w = p.max.x - p.min.x;
        const d = p.max.z - p.min.z;
        const cx = (p.min.x + p.max.x) / 2;
        const cz = (p.min.z + p.max.z) / 2;
        const slab = new Mesh(new BoxGeometry(w, 0.12, d), base);
        slab.position.set(cx, p.min.y + 0.06, cz);
        const glow = new Mesh(new PlaneGeometry(w * 0.8, d * 0.8), this.padGlow);
        glow.rotation.x = -Math.PI / 2;
        glow.position.set(cx, p.min.y + 0.13, cz);
        scene.add(slab, glow);
      }
    }
  }

  /** Per frame: the state between the last two ticks (`alpha`), `seconds` for the glow. */
  update(world: World, alpha: number, seconds: number): void {
    const ticks = world.tick - 1 + alpha;
    const movers = this.level.movers;
    if (movers) {
      for (let i = 0; i < movers.length; i++) {
        const def = movers[i] as MoverDef;
        const mesh = this.movers[i] as Mesh;
        moverOffset(def, ticks, TICK_RATE, offset);
        mesh.position.set(def.min.x + offset.x, def.min.y + offset.y, def.min.z + offset.z);
        mesh.updateMatrix();
      }
    }
    const gates = this.level.gates;
    if (gates) {
      const open = secondsToTicks(GATE_OPEN_TIME);
      for (let i = 0; i < gates.length; i++) {
        const at = world.dynamic.gateOpenedAt[i] as number;
        const k = at < 0 ? 0 : Math.min(1, Math.max(0, (ticks + 1 - at) / open));
        const gate = this.gates[i] as Mesh;
        gate.visible = k < 1;
        gate.scale.y = Math.max(0.001, 1 - k);
        (this.targets[i] as Mesh<BoxGeometry, MeshBasicMaterial>).material.color.copy(
          at < 0 ? TARGET_LIVE : TARGET_DONE,
        );
      }
    }
    if (this.padGlow) this.padGlow.opacity = 0.75 + 0.25 * Math.sin(seconds * 5);
  }
}
