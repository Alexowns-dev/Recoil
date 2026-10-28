import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  type Material,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Checkpoint, CourseDef } from '../sim/types';
import { activeStyle } from './style';

/** Gate states: next (bright), later (faint), passed (dim), finish (gold). */
interface GateLook {
  next: Material;
  later: Material;
  passed: Material;
  finish: Material;
}

/** Posts and a top bar outlining the trigger box, across its thin horizontal axis. */
function gateGeometry(cp: Checkpoint, bar: number, inset = 0): BufferGeometry {
  const w = cp.max.x - cp.min.x;
  const d = cp.max.z - cp.min.z;
  const h = cp.max.y - cp.min.y;
  const cx = (cp.min.x + cp.max.x) / 2;
  const cz = (cp.min.z + cp.max.z) / 2;
  const acrossX = w >= d; // the gate spans x and is passed along z
  const span = (acrossX ? w : d) - inset * 2;
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const post = new BoxGeometry(bar, h - inset, bar);
    const offset = (side * (span - bar)) / 2;
    post.translate(
      acrossX ? cx + offset : cx,
      cp.min.y + (h - inset) / 2,
      acrossX ? cz : cz + offset,
    );
    parts.push(post);
  }
  const top = acrossX ? new BoxGeometry(span, bar, bar) : new BoxGeometry(bar, bar, span);
  top.translate(cx, cp.max.y - inset - bar / 2, cz);
  parts.push(top);
  return mergeGeometries(parts) as BufferGeometry;
}

/** The shimmering surface inside an isles gate (a wind current to fly through). */
function veilGeometry(cp: Checkpoint, frame: number): BufferGeometry {
  const w = cp.max.x - cp.min.x;
  const d = cp.max.z - cp.min.z;
  const h = cp.max.y - cp.min.y - frame;
  const acrossX = w >= d;
  const span = (acrossX ? w : d) - frame * 2;
  const g = new PlaneGeometry(span, h);
  if (!acrossX) g.rotateY(Math.PI / 2);
  g.translate((cp.min.x + cp.max.x) / 2, cp.min.y + h / 2, (cp.min.z + cp.max.z) / 2);
  return g;
}

const glow = (color: number, opacity = 1): MeshBasicMaterial =>
  new MeshBasicMaterial({ color, transparent: opacity < 1, opacity });

/**
 * Time-trial gates. Classic: glowing outlines. Sky Isles (M12): sandstone arches with a
 * glowing band; the next gate holds a turquoise wind veil, the finish a golden one.
 */
export class CheckpointGates {
  private readonly bands: Mesh[] = [];
  private readonly veils: Mesh[] = [];
  private readonly look: GateLook;
  private readonly veilNext: Material;
  private readonly veilFinish: Material;
  private shownNext = -1;

  constructor(
    scene: Scene,
    private readonly course: CourseDef,
  ) {
    const style = activeStyle();
    const isles = style.world !== null;
    this.look = isles
      ? {
          next: glow(0x6ff5dc),
          later: glow(0xfff1d0, 0.55),
          passed: glow(0x8a7a66, 0.35),
          finish: glow(0xffc94a),
        }
      : {
          next: glow(0x4de8ff),
          later: glow(0xffffff, 0.45),
          passed: glow(0x9aa3ad, 0.25),
          finish: glow(0xffc933),
        };
    const veil = (color: number): Material =>
      new MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
        side: DoubleSide,
      });
    this.veilNext = veil(0x6ff5dc);
    this.veilFinish = veil(0xffc94a);
    const stone = new MeshLambertMaterial({ color: style.materials.wall });

    for (const cp of course.checkpoints) {
      if (isles) {
        scene.add(new Mesh(gateGeometry(cp, 0.5), stone));
        // The band runs along the inner face of the stone (inset = stone thickness).
        const band = new Mesh(gateGeometry(cp, 0.14, 0.5), this.look.later);
        const v = new Mesh(veilGeometry(cp, 0.6), this.veilNext);
        v.visible = false;
        scene.add(band, v);
        this.bands.push(band);
        this.veils.push(v);
      } else {
        const band = new Mesh(gateGeometry(cp, 0.18), this.look.later);
        scene.add(band);
        this.bands.push(band);
      }
    }
  }

  /** `next` = index of the next checkpoint to pass. */
  update(next: number): void {
    if (next === this.shownNext) return;
    this.shownNext = next;
    const last = this.course.checkpoints.length - 1;
    this.bands.forEach((band, i) => {
      let material = this.look.later;
      if (i < next) material = this.look.passed;
      else if (i === last) material = this.look.finish;
      else if (i === next) material = this.look.next;
      band.material = material;
      const veil = this.veils[i];
      if (veil) {
        veil.visible = i >= next && (i === next || i === last);
        veil.material = i === last ? this.veilFinish : this.veilNext;
      }
    });
  }
}
