import { Vector3, type Camera } from 'three';
import type { Vec3 } from '../sim/types';
import { behindCamera } from '../render/screenPoint';

const POOL = 10;
const p = new Vector3();

/**
 * Damage numbers (v2 M26, optional): the damage of each own hit pops up over the target
 * and floats away, gold for a head hit. Placed once on screen, then animated in CSS; a
 * small pool of elements, nothing created while playing.
 */
export class DamageNumbers {
  enabled = true;
  private readonly els: HTMLDivElement[] = [];
  private next = 0;

  constructor(parent: HTMLElement) {
    for (let i = 0; i < POOL; i++) {
      const el = document.createElement('div');
      el.className = 'damage-number';
      parent.appendChild(el);
      this.els.push(el);
    }
  }

  /** `shield`: the part a shield took (Battle Royale), shown in blue. */
  show(at: Readonly<Vec3>, amount: number, head: boolean, camera: Camera, shield = false): void {
    if (!this.enabled || amount <= 0) return;
    if (behindCamera(at.x, at.y, at.z, camera)) return;
    p.set(at.x, at.y, at.z).project(camera);
    if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return;
    const el = this.els[this.next] as HTMLDivElement;
    this.next = (this.next + 1) % POOL;
    // A little sideways spread so quick hits do not stack on one spot.
    const x = (p.x * 0.5 + 0.5) * window.innerWidth + (Math.random() - 0.5) * 24;
    const y = (0.5 - p.y * 0.5) * window.innerHeight;
    el.textContent = String(Math.round(amount));
    el.classList.toggle('head', head && !shield);
    el.classList.toggle('shield', shield);
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  }
}
