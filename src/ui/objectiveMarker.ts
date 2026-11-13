import { Vector3, type Camera } from 'three';
import type { Vec3 } from '../sim/types';
import { behindCamera } from '../render/screenPoint';

/** m above or below the eye from which the marker shows an up or down arrow. */
const CLIMB = 2.5;
/** Share of the half screen the marker keeps inside when it sits on the edge. */
const EDGE = 0.86;

/**
 * Where the next checkpoint is (v3 M29 playtest: "sometimes the checkpoint is up there but
 * you run around underneath"): a marker over the gate, seen through walls, with the
 * distance and an arrow when it is far above or below. Off screen or behind you it waits
 * on the screen edge and points the way to turn.
 */
export class ObjectiveMarker {
  private readonly el: HTMLDivElement;
  private readonly dist: HTMLSpanElement;
  private readonly climb: HTMLSpanElement;
  private readonly v = new Vector3();
  private shown = '';
  private climbShown = '';

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'objective';
    this.el.innerHTML =
      '<i class="objective-pin"></i><span class="objective-climb"></span><span class="objective-dist"></span>';
    this.dist = this.el.querySelector('.objective-dist') as HTMLSpanElement;
    this.climb = this.el.querySelector('.objective-climb') as HTMLSpanElement;
    parent.appendChild(this.el);
  }

  /** Per frame. `target` null hides it (run finished). */
  update(target: Vec3 | null, eye: Vec3, camera: Camera, finish: boolean): void {
    if (!target) {
      this.el.style.display = 'none';
      return;
    }
    this.el.style.display = '';
    this.el.classList.toggle('finish', finish);
    const dx = target.x - eye.x;
    const dy = target.y - eye.y;
    const dz = target.z - eye.z;
    const meters = Math.round(Math.hypot(dx, dy, dz));
    const text = `${meters} m`;
    if (text !== this.shown) {
      this.dist.textContent = text;
      this.shown = text;
    }
    const climb = dy > CLIMB ? 'up' : dy < -CLIMB ? 'down' : '';
    if (climb !== this.climbShown) {
      this.climb.className = `objective-climb ${climb}`;
      this.climbShown = climb;
    }
    // Close by the gate itself says enough.
    this.el.style.opacity = meters < 4 ? String(Math.max(0, (meters - 1.5) / 2.5)) : '';

    const behind = behindCamera(target.x, target.y, target.z, camera);
    const p = this.v.set(target.x, target.y, target.z).project(camera);
    let x = behind ? -p.x : p.x;
    let y = behind ? -p.y : p.y;
    const outside = behind || Math.abs(x) > EDGE || Math.abs(y) > EDGE;
    if (outside) {
      // Push it out to the edge, along the line from the screen center.
      if (behind && Math.abs(x) < 1e-3 && Math.abs(y) < 1e-3) y = -1;
      const k = EDGE / Math.max(Math.abs(x), Math.abs(y));
      x *= k;
      y *= k;
    }
    this.el.classList.toggle('edge', outside);
    this.el.style.setProperty('--turn', `${Math.atan2(-y, x)}rad`);
    this.el.style.transform = `translate(${(x * 0.5 + 0.5) * 100}vw, ${(0.5 - y * 0.5) * 100}vh)`;
  }
}
