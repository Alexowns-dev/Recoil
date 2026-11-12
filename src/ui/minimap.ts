import type { EntityState, LevelDef, ShotEvent } from '../sim/types';
import type { Circle } from '../game/modes/royaleZone';

/** px of the radar on screen, m it shows from the middle to the edge. */
const SIZE = 168;
const RANGE = 34;
/** px per m of the pre-drawn map image. */
const IMAGE_SCALE = 6;
/** s a shot shows its shooter on the radar (CoD-like: silent players stay hidden). */
const PING_TIME = 2;
/** Radar redraws per second (enough for a radar, cheap); turning and moving run every frame. */
const FPS = 30;
/** px of map drawn round the radar: room to slide between redraws without bare corners. */
const PAD = 18;

/**
 * The minimap (v2 M27, CoD/Valo-like): a round radar top left that turns with the view.
 * The level is drawn once from above (higher surfaces lighter). At `FPS` the radar draws
 * the map round you, north up, with the dots (teammates always, enemies only for a moment
 * after they fired); every frame a GPU transform turns it with the view and slides it as you
 * move (v4 M37 playtest: "the map should turn more smoothly"). Your arrow and the rim stay.
 */
export class Minimap {
  enabled = true;
  private readonly root: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  /** Where the radar was last drawn round. */
  private drawnX = 0;
  private drawnZ = 0;
  private shownTransform = '';
  private readonly g: CanvasRenderingContext2D;
  private readonly map: HTMLCanvasElement;
  /** px of the map picture per m. */
  private readonly imageScale: number;
  private readonly minX: number;
  private readonly minZ: number;
  private readonly pingAt: number[] = [];
  private readonly pingX: number[] = [];
  private readonly pingZ: number[] = [];
  private last = -Infinity;

  constructor(
    parent: HTMLElement,
    level: LevelDef,
    private readonly isTeammate: (entity: number) => boolean = () => false,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'minimap';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'minimap-map';
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = (SIZE + 2 * PAD) * dpr;
    this.canvas.height = (SIZE + 2 * PAD) * dpr;
    this.root.innerHTML =
      '<svg class="minimap-me" viewBox="-6 -8 12 14"><path d="M0 -7 L5 5 L0 2 L-5 5 Z"/></svg>';
    this.root.prepend(this.canvas);
    parent.appendChild(this.root);
    this.g = this.canvas.getContext('2d') as CanvasRenderingContext2D;
    this.g.scale(dpr, dpr);

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const b of level.boxes) {
      minX = Math.min(minX, b.min.x);
      maxX = Math.max(maxX, b.max.x);
      minZ = Math.min(minZ, b.min.z);
      maxZ = Math.max(maxZ, b.max.z);
      minY = Math.min(minY, b.max.y);
      maxY = Math.max(maxY, b.max.y);
    }
    // A big map (v4 M33) gets a coarser picture: at most 2048 px a side.
    this.imageScale = Math.min(IMAGE_SCALE, 2048 / Math.max(maxX - minX, maxZ - minZ));
    this.minX = minX;
    this.minZ = minZ;
    this.map = document.createElement('canvas');
    this.map.width = Math.ceil((maxX - minX) * this.imageScale);
    this.map.height = Math.ceil((maxZ - minZ) * this.imageScale);
    const m = this.map.getContext('2d') as CanvasRenderingContext2D;
    // Lowest tops first, so higher surfaces cover them; brightness by height.
    const sorted = [...level.boxes].sort((a, b) => a.max.y - b.max.y);
    for (const b of sorted) {
      const k = maxY > minY ? (b.max.y - minY) / (maxY - minY) : 0.5;
      const light = Math.round(70 + 120 * k);
      m.fillStyle =
        b.material === 'wall'
          ? `rgb(${light + 30},${light + 30},${light + 34})`
          : `rgb(${light},${light + 4},${light + 10})`;
      const x = (b.min.x - minX) * this.imageScale;
      const z = (b.min.z - minZ) * this.imageScale;
      const w = (b.max.x - b.min.x) * this.imageScale;
      const h = (b.max.z - b.min.z) * this.imageScale;
      m.fillRect(x, z, w, h);
      m.strokeStyle = 'rgba(0,0,0,0.35)';
      m.lineWidth = 1;
      m.strokeRect(x + 0.5, z + 0.5, w - 1, h - 1);
    }
  }

  /** Battle Royale (v4 M34): the zone now and where it heads, drawn as rings. */
  zone: { now: Circle; next(): Circle } | null = null;
  /** Battle Royale (v4 M35): supply drops on their way or lying there, as gold diamonds. */
  marks: (() => readonly { x: number; z: number }[]) | null = null;

  /** Every shot: the shooter shows on the radar for a moment. */
  noteShot(shot: Readonly<ShotEvent>, now: number): void {
    if (shot.pierced) return;
    this.pingAt[shot.shooter] = now;
    this.pingX[shot.shooter] = shot.origin.x;
    this.pingZ[shot.shooter] = shot.origin.z;
  }

  /** Per frame; redraws at `FPS`. `yaw` is the view's, `me` the local player. */
  update(
    now: number,
    yaw: number,
    me: Readonly<EntityState>,
    entities: readonly EntityState[],
  ): void {
    this.root.hidden = !this.enabled;
    if (!this.enabled) return;
    const scale = SIZE / 2 / RANGE; // px per m on the radar
    if (now - this.last >= 1000 / FPS) {
      this.last = now;
      this.draw(now, me, entities, scale);
    }
    // Every frame: turned with the view, slid by how far you went since the last drawing.
    const dx = ((me.pos.x - this.drawnX) * scale).toFixed(2);
    const dz = ((me.pos.z - this.drawnZ) * scale).toFixed(2);
    const t = `rotate(${yaw.toFixed(4)}rad) translate(${-dx}px, ${-dz}px)`;
    if (t !== this.shownTransform) {
      this.shownTransform = t;
      this.canvas.style.transform = t;
    }
  }

  /** The radar round `me`, north up: the map, the zone, drops and the dots. */
  private draw(
    now: number,
    me: Readonly<EntityState>,
    entities: readonly EntityState[],
    scale: number,
  ): void {
    const g = this.g;
    const r = SIZE / 2 + PAD;
    const full = SIZE + 2 * PAD;
    this.drawnX = me.pos.x;
    this.drawnZ = me.pos.z;
    g.clearRect(0, 0, full, full);
    g.save();
    g.translate(r, r);
    g.scale(scale / this.imageScale, scale / this.imageScale);
    g.translate(
      -(me.pos.x - this.minX) * this.imageScale,
      -(me.pos.z - this.minZ) * this.imageScale,
    );
    g.globalAlpha = 0.9;
    g.drawImage(this.map, 0, 0);
    g.globalAlpha = 1;
    if (this.zone) {
      const k = this.imageScale;
      const ring = (c: Circle, color: string, dash: number[]): void => {
        g.strokeStyle = color;
        g.lineWidth = (2.5 * k) / scale;
        g.setLineDash(dash.map((d) => (d * k) / scale));
        g.beginPath();
        g.arc((c.x - this.minX) * k, (c.z - this.minZ) * k, Math.max(0, c.r) * k, 0, Math.PI * 2);
        g.stroke();
      };
      ring(this.zone.next(), 'rgba(255,255,255,0.85)', [6, 5]);
      ring(this.zone.now, 'rgba(95,180,255,0.95)', []);
      g.setLineDash([]);
    }
    if (this.marks) {
      const k = this.imageScale;
      const size = (7 * k) / scale;
      g.fillStyle = '#ffc94a';
      for (const m of this.marks()) {
        const x = (m.x - this.minX) * k;
        const z = (m.z - this.minZ) * k;
        g.beginPath();
        g.moveTo(x, z - size);
        g.lineTo(x + size, z);
        g.lineTo(x, z + size);
        g.lineTo(x - size, z);
        g.fill();
      }
    }
    g.restore();
    // Dots: teammates always, enemies while their shot is fresh.
    const dot = (x: number, z: number, color: string, size: number, alpha: number): void => {
      g.globalAlpha = alpha;
      g.fillStyle = color;
      g.beginPath();
      g.arc(r + (x - me.pos.x) * scale, r + (z - me.pos.z) * scale, size, 0, Math.PI * 2);
      g.fill();
    };
    for (let i = 1; i < entities.length; i++) {
      const e = entities[i] as EntityState;
      if (!e.alive) continue;
      if (this.isTeammate(i)) {
        dot(e.pos.x, e.pos.z, '#5fb4ff', 4, 1);
        continue;
      }
      const age = (now - (this.pingAt[i] ?? -Infinity)) / 1000;
      if (age < PING_TIME) {
        const fade = 1 - age / PING_TIME;
        dot(this.pingX[i] as number, this.pingZ[i] as number, '#ff4a3d', 4.5, 0.35 + 0.65 * fade);
      }
    }
    g.globalAlpha = 1;
  }
}
