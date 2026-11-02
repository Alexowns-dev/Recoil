import { Vector3, type Camera } from 'three';
import type { Vec3 } from '../sim/types';

/** m above the head. */
const ABOVE = 0.45;
/** m: closer than this the name fades out (it would cover the teammate). */
const NEAR = 3;

const view = { w: window.innerWidth, h: window.innerHeight };
window.addEventListener('resize', () => {
  view.w = window.innerWidth;
  view.h = window.innerHeight;
});
const head = new Vector3();
const eye = new Vector3();

/**
 * A teammate's name tag (v3 M28), like CoD's: always on, also through walls, a blue name
 * over a small marker above the head; smaller far away, gone up close (it would cover the
 * teammate) and while the teammate waits to respawn.
 */
export class TeamTag {
  private readonly el: HTMLDivElement;
  private on = false;
  private shownX = -1e9;
  private shownY = -1e9;
  private shownFar = false;

  constructor(parent: HTMLElement, name: string) {
    this.el = document.createElement('div');
    this.el.className = 'team-tag';
    this.el.innerHTML = `<b></b><i></i>`;
    (this.el.querySelector('b') as HTMLElement).textContent = name;
    parent.appendChild(this.el);
  }

  /** Per frame; style writes only when something changed. */
  update(alive: boolean, feet: Readonly<Vec3>, height: number, camera: Camera): void {
    let visible = alive;
    if (visible) {
      camera.getWorldPosition(eye);
      const dist = Math.hypot(feet.x - eye.x, feet.z - eye.z);
      head.set(feet.x, feet.y + height + ABOVE, feet.z).project(camera);
      visible =
        dist > NEAR * 0.5 && head.z < 1 && Math.abs(head.x) < 1.05 && Math.abs(head.y) < 1.05;
      const far = dist > 30;
      if (far !== this.shownFar) {
        this.shownFar = far;
        this.el.classList.toggle('far', far);
      }
    }
    if (visible !== this.on) {
      this.on = visible;
      this.el.classList.toggle('on', visible);
    }
    if (!visible) return;
    const x = Math.round((head.x * 0.5 + 0.5) * view.w);
    const y = Math.round((0.5 - head.y * 0.5) * view.h);
    if (x !== this.shownX || y !== this.shownY) {
      this.shownX = x;
      this.shownY = y;
      this.el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -100%)`;
    }
  }

  remove(): void {
    this.el.remove();
  }
}
