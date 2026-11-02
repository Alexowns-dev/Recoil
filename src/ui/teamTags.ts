import { Vector3, type Camera } from 'three';
import type { Vec3 } from '../sim/types';

/** m above the head. */
const ABOVE = 0.45;
/** m: closer than this the tag is gone (it would cover the teammate). */
const NEAR = 2.5;
/** m: from here on the tag is small and dim. */
const FAR = 35;
/** px: tags closer than this on screen push apart (one line plus a gap). */
const ROW = 17;
const MIN_GAP_X = 70;
/** s: how fast a pushed tag eases to its new place (no jitter). */
const EASE_TAU = 0.08;

const view = { w: window.innerWidth, h: window.innerHeight };
window.addEventListener('resize', () => {
  view.w = window.innerWidth;
  view.h = window.innerHeight;
});
const head = new Vector3();
const eye = new Vector3();
const feet = { x: 0, y: 0, z: 0 };

interface Tag {
  el: HTMLDivElement;
  on: boolean;
  far: boolean;
  /** Projected place this frame (px) and its distance (m). */
  x: number;
  y: number;
  dist: number;
  /** Eased lift (px) that keeps it off the tags in front of it. */
  lift: number;
  shownX: number;
  shownY: number;
}

/**
 * Teammates' name tags (v3 M28, cleaned up in M29), like CoD's: always on, also through
 * walls, a blue name over a small marker above the head. Smaller and dimmer far away,
 * gone up close and while the teammate waits to respawn. Tags that would overlap on
 * screen stack: the nearer teammate keeps its place, the farther one eases up a line.
 */
export class TeamTags {
  private readonly tags: Tag[] = [];
  private readonly order: Tag[] = [];
  private last = performance.now();

  constructor(parent: HTMLElement, names: readonly string[]) {
    for (const name of names) {
      const el = document.createElement('div');
      el.className = 'team-tag';
      el.innerHTML = '<b></b><i></i>';
      (el.querySelector('b') as HTMLElement).textContent = name;
      parent.appendChild(el);
      this.tags.push({
        el,
        on: false,
        far: false,
        x: 0,
        y: 0,
        dist: 0,
        lift: 0,
        shownX: -1e9,
        shownY: -1e9,
      });
    }
  }

  /**
   * Per frame: `place(i, out)` writes teammate i's rendered feet and returns whether it is
   * alive. Style writes only when something changed.
   */
  update(place: (i: number, out: Vec3) => boolean, height: number, camera: Camera): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    camera.getWorldPosition(eye);
    this.order.length = 0;
    for (let i = 0; i < this.tags.length; i++) {
      const t = this.tags[i] as Tag;
      let visible = place(i, feet);
      if (visible) {
        t.dist = Math.hypot(feet.x - eye.x, feet.y - eye.y, feet.z - eye.z);
        head.set(feet.x, feet.y + height + ABOVE, feet.z).project(camera);
        visible = t.dist > NEAR && head.z < 1 && Math.abs(head.x) < 1.05 && Math.abs(head.y) < 1.05;
        t.x = (head.x * 0.5 + 0.5) * view.w;
        t.y = (0.5 - head.y * 0.5) * view.h;
      }
      if (visible !== t.on) {
        t.on = visible;
        t.el.classList.toggle('on', visible);
        if (!visible) t.lift = 0;
      }
      if (visible) this.order.push(t);
    }
    // Nearest first: each tag rises above every nearer tag it would cover.
    this.order.sort((a, b) => a.dist - b.dist);
    const k = 1 - Math.exp(-dt / EASE_TAU);
    for (let i = 0; i < this.order.length; i++) {
      const t = this.order[i] as Tag;
      let want = 0;
      for (let j = 0; j < i; j++) {
        const o = this.order[j] as Tag;
        const oy = o.y - o.lift;
        if (Math.abs(o.x - t.x) < MIN_GAP_X && Math.abs(oy - (t.y - want)) < ROW) {
          want = t.y - (oy - ROW);
        }
      }
      t.lift += (want - t.lift) * k;
      const far = t.dist > FAR;
      if (far !== t.far) {
        t.far = far;
        t.el.classList.toggle('far', far);
      }
      const x = Math.round(t.x);
      const y = Math.round(t.y - t.lift);
      if (x !== t.shownX || y !== t.shownY) {
        t.shownX = x;
        t.shownY = y;
        t.el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -100%)`;
      }
    }
  }
}
