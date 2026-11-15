import type { EntityState, LevelDef } from '../sim/types';
import type { RoyaleMode } from '../game/modes/royale';
import { t } from '../i18n/i18n';

/** px of the map picture per side. */
const SIZE = 1024;
/** Redraws per second of the live layer (zone, you, drops) while open. */
const FPS = 15;

function hex(c: number, k = 1): string {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * k));
  const b = Math.min(255, Math.round((c & 255) * k));
  return `rgb(${r},${g},${b})`;
}

/**
 * The Battle Royale map (v4 M37 playtest: "open the map with M, clean, like good games"):
 * the whole island drawn from above once (ground blended, buildings with a soft shadow,
 * trees, roofs, water), with the places' names and a grid; over it, live, the zone and the
 * circle it heads for, the outside darkened, supply drops and you with your heading.
 */
export class RoyaleMap {
  private readonly root: HTMLDivElement;
  private readonly live: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly half: number;
  private last = 0;
  open = false;

  constructor(
    parent: HTMLElement,
    private readonly level: LevelDef,
  ) {
    this.half = level.ground?.half ?? 384;
    this.root = document.createElement('div');
    this.root.className = 'royale-map';
    this.root.hidden = true;
    const frame = document.createElement('div');
    frame.className = 'rm-frame';
    const base = document.createElement('canvas');
    base.width = base.height = SIZE;
    this.live = document.createElement('canvas');
    this.live.width = this.live.height = SIZE;
    frame.append(base, this.live);
    const head = document.createElement('div');
    head.className = 'rm-head';
    head.innerHTML = `<b>${level.name ?? t('Map')}</b><span class="rm-key"><kbd>M</kbd> ${t('close')}</span>`;
    const legend = document.createElement('div');
    legend.className = 'rm-legend';
    legend.innerHTML = `<span><i class="rm-you"></i>${t('You')}</span><span><i class="rm-zone"></i>${t('Zone')}</span><span><i class="rm-next"></i>${t('Next circle')}</span><span><i class="rm-drop"></i>${t('Supply drop')}</span>`;
    this.root.append(head, frame, legend);
    parent.appendChild(this.root);
    this.g = this.live.getContext('2d') as CanvasRenderingContext2D;
    this.paint(base.getContext('2d') as CanvasRenderingContext2D);
  }

  setKey(label: string): void {
    const k = this.root.querySelector('.rm-key kbd');
    if (k) k.textContent = label;
  }

  toggle(force?: boolean): void {
    this.open = force ?? !this.open;
    this.root.hidden = !this.open;
    this.last = 0;
  }

  private px(v: number): number {
    return ((v + this.half) / (2 * this.half)) * SIZE;
  }

  /** The island from above, once. */
  private paint(m: CanvasRenderingContext2D): void {
    const level = this.level;
    m.fillStyle = '#2f6a86';
    m.fillRect(0, 0, SIZE, SIZE);
    // The sea's shallows: a lighter band where the land begins.
    const gr = level.ground;
    if (gr) {
      const small = document.createElement('canvas');
      small.width = small.height = gr.count;
      const s = small.getContext('2d') as CanvasRenderingContext2D;
      const img = s.createImageData(gr.count, gr.count);
      for (let i = 0; i < gr.count * gr.count; i++) {
        const k = gr.cells[i] as number;
        const c = k === 0 ? 0x2f6a86 : (gr.looks[k]?.color ?? 0x6c9a48);
        img.data.set([(c >> 16) & 255, (c >> 8) & 255, c & 255, 255], i * 4);
      }
      s.putImageData(img, 0, 0);
      m.imageSmoothingEnabled = true;
      m.imageSmoothingQuality = 'high';
      // Twice, a little offset: the shore and every border come out soft.
      m.filter = 'blur(3px)';
      m.drawImage(small, 0, 0, SIZE, SIZE);
      m.filter = 'none';
      m.globalAlpha = 0.55;
      m.drawImage(small, 0, 0, SIZE, SIZE);
      m.globalAlpha = 1;
    }
    // Everything standing: shadows first, then the tops, lowest first.
    const standing = level.boxes
      .filter((b) => !b.hidden && b.material !== 'floor' && b.max.y > 0.25 && b.max.y < 120)
      .sort((a, b) => a.max.y - b.max.y);
    m.fillStyle = 'rgba(20, 24, 18, 0.28)';
    for (const b of standing) {
      if (b.max.y < 1.5) continue;
      const lift = Math.min(6, b.max.y * 0.35);
      m.fillRect(
        this.px(b.min.x) + lift,
        this.px(b.min.z) + lift,
        this.px(b.max.x) - this.px(b.min.x),
        this.px(b.max.z) - this.px(b.min.z),
      );
    }
    for (const b of standing) {
      const c = b.topColor ?? b.color ?? 0xb8ad96;
      m.fillStyle = hex(c, 0.92 + Math.min(0.25, b.max.y / 60));
      const x = this.px(b.min.x);
      const z = this.px(b.min.z);
      m.fillRect(x, z, Math.max(1, this.px(b.max.x) - x), Math.max(1, this.px(b.max.z) - z));
    }
    // Roofs, trees, silos.
    for (const s of level.scenery ?? []) {
      if (s.kind === 'gable') {
        m.fillStyle = hex(s.color, 1.05);
        m.fillRect(
          this.px(s.min.x),
          this.px(s.min.z),
          this.px(s.max.x) - this.px(s.min.x),
          this.px(s.max.z) - this.px(s.min.z),
        );
        m.strokeStyle = 'rgba(0,0,0,0.25)';
        m.lineWidth = 1;
        m.beginPath();
        if (s.axis === 'x') {
          const zm = this.px((s.min.z + s.max.z) / 2);
          m.moveTo(this.px(s.min.x), zm);
          m.lineTo(this.px(s.max.x), zm);
        } else {
          const xm = this.px((s.min.x + s.max.x) / 2);
          m.moveTo(xm, this.px(s.min.z));
          m.lineTo(xm, this.px(s.max.z));
        }
        m.stroke();
      } else if (s.kind === 'lump' && s.max.y < 40) {
        const r = Math.max(1.2, ((s.max.x - s.min.x) / (4 * this.half)) * SIZE);
        m.fillStyle = hex(s.color, 0.8);
        m.beginPath();
        m.arc(
          this.px((s.min.x + s.max.x) / 2),
          this.px((s.min.z + s.max.z) / 2),
          r,
          0,
          Math.PI * 2,
        );
        m.fill();
      } else if (s.kind === 'cylinder' && s.r > 1) {
        m.fillStyle = hex(s.color, 0.95);
        m.beginPath();
        m.arc(this.px(s.x), this.px(s.z), (s.r / (2 * this.half)) * SIZE, 0, Math.PI * 2);
        m.fill();
      }
    }
    // A grid every 96 m with letters and numbers along the edges.
    m.strokeStyle = 'rgba(255,255,255,0.12)';
    m.lineWidth = 1;
    m.font = '600 15px system-ui, sans-serif';
    m.fillStyle = 'rgba(255,255,255,0.55)';
    const cells = 8;
    for (let i = 0; i <= cells; i++) {
      const p = (i / cells) * SIZE;
      m.beginPath();
      m.moveTo(p, 0);
      m.lineTo(p, SIZE);
      m.moveTo(0, p);
      m.lineTo(SIZE, p);
      m.stroke();
      if (i < cells) {
        m.fillText(String.fromCharCode(65 + i), p + SIZE / cells / 2 - 5, 18);
        m.fillText(String(i + 1), 6, p + SIZE / cells / 2 + 5);
      }
    }
    // Place names, with a dark halo so they read on any ground.
    m.textAlign = 'center';
    m.font = '700 17px system-ui, sans-serif';
    m.lineWidth = 4;
    m.strokeStyle = 'rgba(15, 18, 22, 0.75)';
    m.fillStyle = '#f6efe0';
    for (const p of level.places ?? []) {
      const x = this.px(p.pos.x);
      const z = this.px(p.pos.z);
      m.strokeText(p.name.toUpperCase(), x, z);
      m.fillText(p.name.toUpperCase(), x, z);
    }
    m.textAlign = 'start';
  }

  /** Per frame while open: the live layer (zone, drops, you), at `FPS`. */
  update(mode: RoyaleMode, me: Readonly<EntityState>, yaw: number, now: number): void {
    if (!this.open || now - this.last < 1000 / FPS) return;
    this.last = now;
    const g = this.g;
    const k = SIZE / (2 * this.half);
    g.clearRect(0, 0, SIZE, SIZE);
    const z = mode.zone.now;
    const next = mode.zone.next();
    // Outside the zone: a dark storm tint with a cut-out circle.
    g.fillStyle = 'rgba(70, 30, 110, 0.38)';
    g.beginPath();
    g.rect(0, 0, SIZE, SIZE);
    g.arc(this.px(z.x), this.px(z.z), Math.max(0, z.r * k), 0, Math.PI * 2, true);
    g.fill('evenodd');
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(120, 200, 255, 0.95)';
    g.beginPath();
    g.arc(this.px(z.x), this.px(z.z), Math.max(0, z.r * k), 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([10, 8]);
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    g.beginPath();
    g.arc(this.px(next.x), this.px(next.z), Math.max(0, next.r * k), 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    // Supply drops.
    g.fillStyle = '#ffc94a';
    g.strokeStyle = 'rgba(30, 20, 5, 0.8)';
    for (const item of mode.loot.items) {
      if (!item.drop || item.taken) continue;
      const x = this.px(item.pos.x);
      const y = this.px(item.pos.z);
      g.beginPath();
      g.moveTo(x, y - 9);
      g.lineTo(x + 9, y);
      g.lineTo(x, y + 9);
      g.lineTo(x - 9, y);
      g.closePath();
      g.fill();
      g.stroke();
    }
    // You: an arrow along your view, with a pulse.
    if (me.alive) {
      const x = this.px(me.pos.x);
      const y = this.px(me.pos.z);
      const pulse = 10 + 6 * ((now / 900) % 1);
      g.strokeStyle = `rgba(255, 201, 74, ${1 - ((now / 900) % 1)})`;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, pulse, 0, Math.PI * 2);
      g.stroke();
      g.save();
      g.translate(x, y);
      g.rotate(-yaw);
      g.fillStyle = '#ffc94a';
      g.strokeStyle = '#1a140e';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, -12);
      g.lineTo(8, 9);
      g.lineTo(0, 4);
      g.lineTo(-8, 9);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
    }
  }
}
