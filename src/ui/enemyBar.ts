import { Vector3, type Camera, type PerspectiveCamera } from 'three';
import { raycastLevel } from '../sim/raycast';
import type { Box, Vec3 } from '../sim/types';

/**
 * The bar is as wide as the opponent looks on screen (its body width, times `WIDTH_K`),
 * between these limits in px: small far away, larger up close or through the scope.
 */
const WIDTH_K = 1.25;
const MAX_WIDTH = 56;
const MIN_WIDTH = 14;
/** m above the head. */
const ABOVE = 0.32;
/** s before the white "damage taken" part catches up with the new health. */
const CHIP_DELAY = 0.35;

const eye = new Vector3();
const dir = new Vector3();
const head = new Vector3();

/**
 * The opponent's health bar (v2 M23): a crisp screen-space bar over its head, not a 3D
 * plane in the world (that one cut into walls and flickered). It shows only while the
 * opponent is in sight from the camera (head or chest), fades in and out, is about as wide
 * as the opponent looks (zooming in makes it larger), and a white chip trails each hit.
 */
export class EnemyBar {
  private readonly el: HTMLDivElement;
  private readonly fill: HTMLDivElement;
  private readonly chip: HTMLDivElement;
  private shownHp = -1;
  private chipHp = 1;
  private chipWait = 0;
  private on = false;
  private last = performance.now();

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'enemy-bar';
    this.el.innerHTML = '<div class="enemy-bar-chip"></div><div class="enemy-bar-fill"></div>';
    this.chip = this.el.querySelector('.enemy-bar-chip') as HTMLDivElement;
    this.fill = this.el.querySelector('.enemy-bar-fill') as HTMLDivElement;
    parent.appendChild(this.el);
  }

  /** Per frame. `feet` is the rendered position, `height` the body height. */
  update(
    alive: boolean,
    feet: Readonly<Vec3>,
    height: number,
    hp: number,
    maxHp: number,
    camera: Camera,
    boxes: readonly Box[],
  ): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const k = Math.max(0, Math.min(1, hp / maxHp));
    if (k !== this.shownHp) {
      // A respawn (more health) shows no chip; a hit lets the chip trail behind.
      if (k > this.shownHp) this.chipHp = k;
      else this.chipWait = CHIP_DELAY;
      this.shownHp = k;
      this.fill.style.transform = `scaleX(${k})`;
      this.el.dataset.level = k > 0.5 ? 'high' : k > 0.25 ? 'mid' : 'low';
    }
    if (this.chipWait > 0) this.chipWait -= dt;
    else if (this.chipHp > k) this.chipHp = Math.max(k, this.chipHp - dt * 1.6);
    this.chip.style.transform = `scaleX(${this.chipHp})`;

    let visible = alive && this.inSight(feet, height, camera, boxes);
    if (visible) {
      head.set(feet.x, feet.y + height + ABOVE, feet.z).project(camera);
      // Behind the camera or off screen: hidden.
      visible = head.z < 1 && Math.abs(head.x) < 1.1 && Math.abs(head.y) < 1.1;
    }
    if (visible !== this.on) {
      this.on = visible;
      this.el.classList.toggle('on', visible);
    }
    if (!visible) return;
    const parent = this.el.parentElement as HTMLElement;
    const x = (head.x * 0.5 + 0.5) * parent.clientWidth;
    const y = (0.5 - head.y * 0.5) * parent.clientHeight;
    // On-screen size of the body (0.8 m wide) at this distance, with this field of view.
    const dist = Math.max(1, eye.distanceTo(dir.set(feet.x, feet.y, feet.z)));
    const fov = ((camera as PerspectiveCamera).fov ?? 70) * (Math.PI / 180);
    const focal = parent.clientHeight / 2 / Math.tan(fov / 2);
    const body = (0.8 * focal) / dist;
    const width = Math.round(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, body * WIDTH_K)));
    this.el.style.width = `${width}px`;
    this.el.style.transform = `translate3d(${Math.round(x - width / 2)}px, ${Math.round(y)}px, 0)`;
  }

  /** A clear line from the camera to the head or the chest (no bar through walls). */
  private inSight(
    feet: Readonly<Vec3>,
    height: number,
    camera: Camera,
    boxes: readonly Box[],
  ): boolean {
    camera.getWorldPosition(eye);
    return this.clear(feet, height * 0.92, boxes) || this.clear(feet, height * 0.6, boxes);
  }

  private clear(feet: Readonly<Vec3>, h: number, boxes: readonly Box[]): boolean {
    dir.set(feet.x - eye.x, feet.y + h - eye.y, feet.z - eye.z);
    const len = dir.length();
    if (len < 1e-3) return true;
    dir.divideScalar(len);
    return !raycastLevel(eye, dir, boxes, len);
  }
}
