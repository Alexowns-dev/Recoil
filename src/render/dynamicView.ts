import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type CanvasTexture,
  type Scene,
} from 'three';
import { secondsToTicks, TICK_RATE } from '../sim/config';
import { moverOffset } from '../sim/dynamicState';
import type { GateDef, LevelDef, MoverDef, PadDef, Vec3 } from '../sim/types';
import type { World } from '../sim/world';
import { bullseyeTexture, chevronTexture, fieldTexture } from './dynamicArt';
import { CHUNK_FOG } from './chunks';
import { createLevelMaterial } from './levelMaterial';
import { buildBoxGeometry, type ColoredBox } from './levelMesh';
import { activeStyle } from './style';
import { SurfaceLayer } from './textures';

/** Same as the sim's gate (src/sim/dynamic.ts). */
const GATE_OPEN_TIME = 0.5;
const TARGET_LIVE = new Color(0xff5040);
const TARGET_DONE = new Color(0x58e08e);
/** Steel for the frames, rims and platform sides: neutral in every theme. */
const STEEL_DARK = new Color(0x3b4048);
const STEEL_LIGHT = new Color(0x9aa0a8);
const STRIP = 0.07;
/** s for a hit target's flip. */
const FLIP_TIME = 0.45;

const offset: Vec3 = { x: 0, y: 0, z: 0 };

function steelBox(min: Vec3, max: Vec3, top = STEEL_DARK): ColoredBox {
  return {
    min,
    max,
    side: STEEL_DARK,
    top,
    layerTop: SurfaceLayer.plates,
    layerSide: SurfaceLayer.concrete,
  };
}

interface GateView {
  field: Mesh;
  disc: Group;
  face: MeshBasicMaterial;
}

/**
 * The course's moving parts (v2 M25, cleaned up after the playtest): steel platforms
 * with a glowing rim that glide between ticks and carry their texture along; gates as a
 * steel frame with a scanline field that sinks once its target is shot; round targets
 * that flip and turn green when hit; jump pads as a steel rim with chevrons flowing in
 * the launch direction. A few meshes per level, nothing allocated per frame.
 */
export class DynamicView {
  private readonly movers: Group[] = [];
  private readonly gates: GateView[] = [];
  private readonly padFaces: CanvasTexture | null = null;
  private readonly fieldTex: CanvasTexture | null = null;

  constructor(
    scene: Scene,
    private readonly level: LevelDef,
  ) {
    const accent = new Color(activeStyle().accent);
    const glow = new MeshBasicMaterial({ color: accent });
    const needsSteel = Boolean(level.movers?.length || level.gates?.length || level.pads?.length);
    const steel = needsSteel ? createLevelMaterial(level.chunk ? CHUNK_FOG : undefined) : null;

    for (const m of level.movers ?? []) {
      const s = { x: m.max.x - m.min.x, y: m.max.y - m.min.y, z: m.max.z - m.min.z };
      const group = new Group();
      if (steel) {
        const body = buildBoxGeometry([steelBox({ x: 0, y: 0, z: 0 }, s, STEEL_LIGHT)]);
        group.add(new Mesh(body, steel));
      }
      // A glowing rim just under the top edge shows that it moves.
      const rim = new Mesh(new BoxGeometry(s.x + 0.02, STRIP, s.z + 0.02), glow);
      rim.position.set(s.x / 2, s.y - 0.16, s.z / 2);
      group.add(rim);
      scene.add(group);
      this.movers.push(group);
    }

    if (level.gates?.length) {
      this.fieldTex = fieldTexture();
      const frame: ColoredBox[] = [];
      const parts = {
        face: new CylinderGeometry(0.4, 0.4, 0.06, 40),
        back: new CylinderGeometry(0.46, 0.46, 0.05, 40),
        dark: new MeshBasicMaterial({ color: STEEL_DARK }),
        rings: bullseyeTexture(),
      };
      for (const g of level.gates) {
        frame.push(...gateFrame(g));
        this.gates.push(this.gateView(scene, g, parts, accent));
      }
      if (steel) scene.add(new Mesh(buildBoxGeometry(frame), steel));
    }

    if (level.pads?.length) {
      this.padFaces = chevronTexture();
      const face = new MeshBasicMaterial({
        color: accent,
        map: this.padFaces,
        transparent: true,
        depthWrite: false,
      });
      // A dark plate with a hint of the accent under the chevrons: a device, not a decal.
      const under = new MeshBasicMaterial({ color: new Color(0x16191e).lerp(accent, 0.1) });
      const rims: ColoredBox[] = [];
      // A big map has dozens of pads (v4 M33): all their plates in two meshes, not two each.
      const merged = level.pads.length > MERGE_PADS;
      for (const p of level.pads) {
        rims.push(...padRim(p));
        if (!merged) this.padFace(scene, p, face, under);
      }
      if (merged) {
        scene.add(new Mesh(padQuads(level.pads, 0.105, false), under));
        scene.add(new Mesh(padQuads(level.pads, 0.11, true), face));
      }
      if (steel) scene.add(new Mesh(buildBoxGeometry(rims), steel));
    }
  }

  private gateView(
    scene: Scene,
    g: GateDef,
    parts: {
      face: CylinderGeometry;
      back: CylinderGeometry;
      dark: MeshBasicMaterial;
      rings: CanvasTexture;
    },
    accent: Color,
  ): GateView {
    const w = g.max.x - g.min.x;
    const d = g.max.z - g.min.z;
    const h = g.max.y - g.min.y;
    const acrossX = w >= d;
    const geometry = new PlaneGeometry(acrossX ? w : d, h);
    geometry.translate(0, h / 2, 0); // pivot at the bottom: sinking is a y scale
    const field = new Mesh(
      geometry,
      new MeshBasicMaterial({
        color: accent,
        map: this.fieldTex,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
      }),
    );
    field.position.set((g.min.x + g.max.x) / 2, g.min.y, (g.min.z + g.max.z) / 2);
    if (!acrossX) field.rotation.y = Math.PI / 2;
    scene.add(field);

    // The target: a round face on a dark backing, turned toward the level's spawn.
    const t = g.target;
    const target = new Group();
    const face = new MeshBasicMaterial({ color: TARGET_LIVE, map: parts.rings });
    const plate = new Mesh(parts.back, parts.dark);
    plate.rotation.x = Math.PI / 2;
    // The disc flips around the target's vertical axis: a pivot group holds it.
    const disc = new Mesh(parts.face, [parts.dark, face, face]);
    disc.rotation.x = Math.PI / 2;
    const pivot = new Group();
    pivot.position.z = 0.04;
    pivot.add(disc);
    target.add(plate, pivot);
    const cx = (t.min.x + t.max.x) / 2;
    const cz = (t.min.z + t.max.z) / 2;
    target.position.set(cx, (t.min.y + t.max.y) / 2, cz);
    target.rotation.y = Math.atan2(this.level.spawn.x - cx, this.level.spawn.z - cz);
    scene.add(target);
    return { field, disc: pivot, face };
  }

  private padFace(
    scene: Scene,
    p: PadDef,
    face: MeshBasicMaterial,
    under: MeshBasicMaterial,
  ): void {
    const w = p.max.x - p.min.x - 0.3;
    const d = p.max.z - p.min.z - 0.3;
    const cx = (p.min.x + p.max.x) / 2;
    const cz = (p.min.z + p.max.z) / 2;
    // Chevrons point along the launch (texture +v turned onto it).
    const turn = Math.atan2(-p.launch.x, -p.launch.z);
    const lit = new Mesh(new PlaneGeometry(w, d), under);
    lit.rotation.set(-Math.PI / 2, 0, 0);
    lit.position.set(cx, p.min.y + 0.105, cz);
    const size = Math.min(w, d);
    const arrows = new Mesh(new PlaneGeometry(size, size), face);
    arrows.rotation.set(-Math.PI / 2, 0, turn);
    arrows.position.set(cx, p.min.y + 0.11, cz);
    scene.add(lit, arrows);
  }

  /** Per frame: the state between the last two ticks (`alpha`), `seconds` for the glow. */
  update(world: World, alpha: number, seconds: number): void {
    const ticks = world.tick - 1 + alpha;
    const movers = this.level.movers;
    if (movers) {
      for (let i = 0; i < movers.length; i++) {
        const def = movers[i] as MoverDef;
        moverOffset(def, ticks, TICK_RATE, offset);
        (this.movers[i] as Group).position.set(
          def.min.x + offset.x,
          def.min.y + offset.y,
          def.min.z + offset.z,
        );
      }
    }
    const open = secondsToTicks(GATE_OPEN_TIME);
    for (let i = 0; i < this.gates.length; i++) {
      const view = this.gates[i] as GateView;
      const at = world.dynamic.gateOpenedAt[i] as number;
      const k = at < 0 ? 0 : Math.min(1, Math.max(0, (ticks + 1 - at) / open));
      view.field.visible = k < 1;
      view.field.scale.y = Math.max(0.001, 1 - k);
      view.face.color.copy(at < 0 ? TARGET_LIVE : TARGET_DONE);
      // A hit target flips once around its vertical axis.
      const f = at < 0 ? 0 : Math.min(1, (ticks + 1 - at) / (FLIP_TIME * TICK_RATE));
      view.disc.rotation.y = (1 - (1 - f) * (1 - f)) * Math.PI * 2;
    }
    if (this.fieldTex) this.fieldTex.offset.y = (seconds * 0.15) % 1;
    if (this.padFaces) this.padFaces.offset.y = -((seconds * 0.9) % 1);
  }
}

/** Two posts and a beam around a gate (visual only; the field is what blocks). */
function gateFrame(g: GateDef): ColoredBox[] {
  const t = 0.22;
  const acrossX = g.max.x - g.min.x >= g.max.z - g.min.z;
  const top = g.max.y + t;
  if (acrossX) {
    const z0 = g.min.z - 0.05;
    const z1 = g.max.z + 0.05;
    return [
      steelBox({ x: g.min.x - t, y: g.min.y, z: z0 }, { x: g.min.x, y: top, z: z1 }),
      steelBox({ x: g.max.x, y: g.min.y, z: z0 }, { x: g.max.x + t, y: top, z: z1 }),
      steelBox({ x: g.min.x, y: g.max.y, z: z0 }, { x: g.max.x, y: top, z: z1 }),
    ];
  }
  const x0 = g.min.x - 0.05;
  const x1 = g.max.x + 0.05;
  return [
    steelBox({ x: x0, y: g.min.y, z: g.min.z - t }, { x: x1, y: top, z: g.min.z }),
    steelBox({ x: x0, y: g.min.y, z: g.max.z }, { x: x1, y: top, z: g.max.z + t }),
    steelBox({ x: x0, y: g.max.y, z: g.min.z }, { x: x1, y: top, z: g.max.z }),
  ];
}

/** Pads above which their plates are merged into one mesh each. */
const MERGE_PADS = 12;

/**
 * Every pad's plate as one geometry, `lift` m above the pad's floor: the dark plates, or
 * (`arrows`) the squares with the chevrons turned along each pad's launch.
 */
function padQuads(pads: readonly PadDef[], lift: number, arrows: boolean): BufferGeometry {
  const position = new Float32Array(pads.length * 12);
  const uv = new Float32Array(pads.length * 8);
  const index = new Uint32Array(pads.length * 6);
  pads.forEach((p, i) => {
    const w = p.max.x - p.min.x - 0.3;
    const d = p.max.z - p.min.z - 0.3;
    const size = Math.min(w, d);
    const hw = (arrows ? size : w) / 2;
    const hd = (arrows ? size : d) / 2;
    const cx = (p.min.x + p.max.x) / 2;
    const cz = (p.min.z + p.max.z) / 2;
    const turn = arrows ? Math.atan2(-p.launch.x, -p.launch.z) : 0;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    // Plane corners (x, y) with their uv, turned about the plane's normal, then laid flat.
    [
      [-hw, hd, 0, 1],
      [hw, hd, 1, 1],
      [-hw, -hd, 0, 0],
      [hw, -hd, 1, 0],
    ].forEach(([x, y, u, v], k) => {
      position.set(
        [
          cx + (x as number) * cos - (y as number) * sin,
          p.min.y + lift,
          cz - ((x as number) * sin + (y as number) * cos),
        ],
        i * 12 + k * 3,
      );
      uv.set([u as number, v as number], i * 8 + k * 2);
    });
    index.set([i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 2, i * 4 + 3, i * 4 + 1], i * 6);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

/** A low steel frame around a pad, flush with the floor. */
function padRim(p: PadDef): ColoredBox[] {
  const y0 = p.min.y;
  const y1 = p.min.y + 0.1;
  const r = 0.15;
  return [
    steelBox({ x: p.min.x, y: y0, z: p.min.z }, { x: p.max.x, y: y1, z: p.min.z + r }),
    steelBox({ x: p.min.x, y: y0, z: p.max.z - r }, { x: p.max.x, y: y1, z: p.max.z }),
    steelBox({ x: p.min.x, y: y0, z: p.min.z + r }, { x: p.min.x + r, y: y1, z: p.max.z - r }),
    steelBox({ x: p.max.x - r, y: y0, z: p.min.z + r }, { x: p.max.x, y: y1, z: p.max.z - r }),
  ];
}
