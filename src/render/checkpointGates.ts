import {
  BoxGeometry,
  BufferGeometry,
  Mesh,
  MeshBasicMaterial,
  type Material,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Checkpoint, CourseDef } from '../sim/types';

const BAR = 0.18;
const NEXT = new MeshBasicMaterial({ color: 0x4de8ff });
const FINISH = new MeshBasicMaterial({ color: 0xffc933 });
const LATER = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 });
const PASSED = new MeshBasicMaterial({ color: 0x9aa3ad, transparent: true, opacity: 0.25 });

/** Two posts and a top bar outlining the trigger box, across its thin horizontal axis. */
function gateGeometry(cp: Checkpoint): BufferGeometry {
  const w = cp.max.x - cp.min.x;
  const d = cp.max.z - cp.min.z;
  const h = cp.max.y - cp.min.y;
  const cx = (cp.min.x + cp.max.x) / 2;
  const cz = (cp.min.z + cp.max.z) / 2;
  const acrossX = w >= d; // the gate spans x and is passed along z
  const span = acrossX ? w : d;
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const post = new BoxGeometry(BAR, h, BAR);
    const offset = (side * (span - BAR)) / 2;
    post.translate(acrossX ? cx + offset : cx, cp.min.y + h / 2, acrossX ? cz : cz + offset);
    parts.push(post);
  }
  const bar = acrossX ? new BoxGeometry(span, BAR, BAR) : new BoxGeometry(BAR, BAR, span);
  bar.translate(cx, cp.max.y - BAR / 2, cz);
  parts.push(bar);
  return mergeGeometries(parts) as BufferGeometry;
}

/** Glowing gates for the time-trial checkpoints: next one bright, finish gold, passed dim. */
export class CheckpointGates {
  private readonly gates: Mesh[] = [];
  private shownNext = -1;

  constructor(
    scene: Scene,
    private readonly course: CourseDef,
  ) {
    for (const cp of course.checkpoints) {
      const gate = new Mesh(gateGeometry(cp), LATER);
      scene.add(gate);
      this.gates.push(gate);
    }
  }

  /** `next` = index of the next checkpoint to pass. */
  update(next: number): void {
    if (next === this.shownNext) return;
    this.shownNext = next;
    const last = this.course.checkpoints.length - 1;
    this.gates.forEach((gate, i) => {
      let material: Material = LATER;
      if (i < next) material = PASSED;
      else if (i === last) material = FINISH;
      else if (i === next) material = NEXT;
      gate.material = material;
    });
  }
}
