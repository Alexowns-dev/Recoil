import { Vector3, type Camera, type PerspectiveCamera } from 'three';
import { raycastLevel } from '../sim/raycast';
import type { Box, Vec3 } from '../sim/types';
import { behindCamera } from '../render/screenPoint';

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

/**
 * The view size in px, read once per resize (shared by all bars): reading `clientWidth`
 * per bar per frame forces the browser to lay the page out again after every style write.
 */
const view = { w: window.innerWidth, h: window.innerHeight };
window.addEventListener('resize', () => {
  view.w = window.innerWidth;
  view.h = window.innerHeight;
});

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
  private shownChip = -1;
  private shownWidth = -1;
  private shownX = -1e9;
  private shownY = -1e9;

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
    if (this.chipHp !== this.shownChip) {
      this.shownChip = this.chipHp;
      this.chip.style.transform = `scaleX(${this.chipHp})`;
    }

    let visible = alive;
    if (visible) {
      const top = feet.y + height + ABOVE;
      // Behind the camera or off screen: hidden. Tested before the sight line: most
      // opponents are off screen, and that test is far cheaper than the two rays.
      const behind = behindCamera(feet.x, top, feet.z, camera);
      head.set(feet.x, top, feet.z).project(camera);
      visible = !behind && Math.abs(head.x) < 1.1 && Math.abs(head.y) < 1.1;
    }
    if (visible) visible = this.inSight(feet, height, camera, boxes);
    if (visible !== this.on) {
      this.on = visible;
      this.el.classList.toggle('on', visible);
    }
    if (!visible) return;
    // Style writes only when a pixel changes (no style work per bar per frame otherwise).
    const x = (head.x * 0.5 + 0.5) * view.w;
    const y = (0.5 - head.y * 0.5) * view.h;
    // On-screen size of the body (0.8 m wide) at this distance, with this field of view.
    const dist = Math.max(1, eye.distanceTo(dir.set(feet.x, feet.y, feet.z)));
    const fov = ((camera as PerspectiveCamera).fov ?? 70) * (Math.PI / 180);
    const focal = view.h / 2 / Math.tan(fov / 2);
    const body = (0.8 * focal) / dist;
    const width = Math.round(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, body * WIDTH_K)));
    const left = Math.round(x - width / 2);
    const top = Math.round(y);
    if (width !== this.shownWidth) {
      this.shownWidth = width;
      this.el.style.width = `${width}px`;
    }
    if (left !== this.shownX || top !== this.shownY) {
      this.shownX = left;
      this.shownY = top;
      this.el.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    }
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
