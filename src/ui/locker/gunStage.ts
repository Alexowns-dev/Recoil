import { previewWork } from '../previewWork';
import {
  Box3,
  Group,
  Vector3,
  BoxGeometry,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
} from 'three';
import { WeaponId } from '../../sim/config';
import { GUN_SKINS, type GunSkin } from '../../game/economy/catalog';
import { lookOf } from '../../game/economy/looks';
import { animateSkin, createGunModel, setGunSkin, type GunModel } from '../../render/gunModels';
import { applySkin, hasShader, skinClock } from '../../render/skinShader';
import type { MenuStage } from '../menuStage';
import { buildName, ThumbKeep } from './thumbKeep';

/** Preview zoom per `WeaponId` (on top of each gun's own size). */
const ZOOM = [1.75, 0.94, 1.55, 1.9];
/**
 * Picture sizes in CSS pixels: grid tiles, and the shop's offer cards (wide, 2026-11-16: a
 * card's picture area is about 2.4 : 1, so a long gun fills it whole instead of being cropped
 * or shrunk). They render at this size times the screen's pixel ratio (up to 2), so they are
 * never scaled up and stay sharp.
 */
export type ThumbSize = 'sm' | 'lg';
const THUMB_CSS: Record<ThumbSize, [number, number]> = { sm: [232, 136], lg: [360, 150] };

/**
 * The locker's 3D gun (locker milestone 2026-11-15): a big turning preview that can be
 * dragged, plus small pictures of every skin on every gun, rendered one per frame into the
 * corner of the shared canvas and kept as image URLs.
 */
export class GunStage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(30, 1.6, 0.05, 20);
  private readonly models = new Map<WeaponId, GunModel>();
  private readonly thumbModels = new Map<WeaponId, GunModel>();
  private readonly pivots = new Map<WeaponId, Group>();
  private gun: WeaponId = WeaponId.pistol;
  private skin: GunSkin = GUN_SKINS[0] as GunSkin;
  private readonly thumbs = new Map<string, string>();
  private readonly queue: { skin: GunSkin; gun: WeaponId; size: ThumbSize }[] = [];
  private readonly thumbCanvas = document.createElement('canvas');
  private readonly thumbCamera = new PerspectiveCamera(24, 1.7, 0.05, 20);
  private readonly box = new Box3();
  private readonly center = new Vector3();
  private readonly size = new Vector3();
  private reach = 0.5;
  private height = 0.1;
  /** Drag turn (radians) on top of the slow swing; eases back when let go. */
  private drag = 0;
  private dragging = false;
  onThumb: ((key: string, url: string) => void) | null = null;
  /** Pictures kept from earlier page loads. */
  private readonly keep = new ThumbKeep(buildName());
  /**
   * Patterns whose shader program a never-freed material holds. Without it, a pattern shown
   * only in a picture lost its program when the picture gun moved on, and clicking that skin
   * built it again (stutter fix 2026-11-17).
   */
  private readonly held = new Set<string>();
  /** Pictures rendered and being encoded. */
  private readonly encoding = new Set<string>();

  constructor(private readonly stage: MenuStage) {
    this.scene.add(new HemisphereLight(0xfff4e0, 0x5b5248, 1.2));
    const key = new DirectionalLight(0xffffff, 1.6);
    key.position.set(-1, 1.5, 1.2);
    this.scene.add(key);
    const rim = new DirectionalLight(0xbfd8ff, 0.8);
    rim.position.set(1.2, 0.6, -1.4);
    this.scene.add(rim);
    this.camera.position.set(0, 0.12, 1.9);
    this.camera.lookAt(0, 0, 0);
  }

  /** Lets the player turn the gun with the mouse on the canvas. */
  bindDrag(canvas: HTMLElement): void {
    let lastX = 0;
    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      lastX = e.clientX;
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.drag += (e.clientX - lastX) * 0.012;
      lastX = e.clientX;
    });
    window.addEventListener('pointerup', () => (this.dragging = false));
  }

  private model(gun: WeaponId, thumbs: boolean): GunModel {
    const map = thumbs ? this.thumbModels : this.models;
    let m = map.get(gun);
    if (!m) {
      const look = lookOf(GUN_SKINS[0] as GunSkin);
      m = createGunModel(gun, look.colors, false);
      m.group.scale.multiplyScalar(ZOOM[gun] ?? 1.5);
      m.group.position.z = gun === WeaponId.sniper ? 0.14 : 0.12;
      m.group.userData.pattern = 'none';
      map.set(gun, m);
    }
    return m;
  }

  private dress(m: GunModel, skin: GunSkin): void {
    const look = lookOf(skin);
    setGunSkin(m, look.colors, look.pattern);
  }

  /** Shows a skin on a gun in the big preview. */
  show(gun: WeaponId, skin: GunSkin): void {
    const old = this.pivots.get(this.gun);
    if (old) this.scene.remove(old);
    this.gun = gun;
    this.skin = skin;
    const m = this.model(gun, false);
    this.dress(m, skin);
    this.scene.add(this.pivot(gun, m));
  }

  /**
   * A gun turns about the middle of its box (a model's own origin can sit at one end):
   * the model hangs centered in a pivot, and its reach sets the camera distance.
   */
  private pivot(gun: WeaponId, m: GunModel): Group {
    let p = this.pivots.get(gun);
    if (!p) {
      p = new Group();
      m.group.position.set(0, 0, 0);
      m.group.updateMatrixWorld(true);
      this.box.setFromObject(m.group);
      this.box.getCenter(this.center);
      m.group.position.copy(this.center).negate();
      p.add(m.group);
      this.box.getSize(this.size);
      p.userData.reach = this.size.length() / 2;
      p.userData.height = this.size.y / 2;
      this.pivots.set(gun, p);
    }
    this.reach = p.userData.reach as number;
    this.height = p.userData.height as number;
    return p;
  }

  /**
   * Camera distance so the turning gun fits: its length across (it swings, so the full reach),
   * its height up and down (plus the slight tilt), whichever needs more room.
   */
  private fitMain(): void {
    const cam = this.camera;
    const v = Math.tan((cam.fov * Math.PI) / 360);
    const across = this.reach / (v * cam.aspect);
    const up = (this.height + this.reach * 0.15) / v;
    const d = Math.max(across, up) * 1.08 + this.height;
    cam.position.set(0, d * 0.06, d);
    cam.lookAt(0, 0, 0);
  }

  thumbKey(skin: GunSkin, gun: WeaponId, size: ThumbSize = 'sm'): string {
    return `${skin.id}@${gun}${size === 'lg' ? ':lg' : ''}`;
  }

  /** The picture of a skin on a gun if rendered, else null (and it is queued). */
  thumb(skin: GunSkin, gun: WeaponId, size: ThumbSize = 'sm'): string | null {
    const key = this.thumbKey(skin, gun, size);
    const url = this.thumbs.get(key) ?? this.kept(key, size);
    if (url) return url;
    if (this.encoding.has(key)) return null;
    if (!this.queue.some((q) => this.thumbKey(q.skin, q.gun, q.size) === key)) {
      // The big picture first: it is the one the eye goes to.
      if (size === 'lg') this.queue.unshift({ skin, gun, size });
      else this.queue.push({ skin, gun, size });
    }
    return null;
  }

  /** Where a picture lives in the kept set: the menu's look and its pixel size count. */
  private keepKey(key: string, w: number, h: number): string {
    return `${this.stage.lookId()}|${key}|${w}x${h}`;
  }

  /** A picture kept from an earlier page load, as an image URL (null if none). */
  private kept(key: string, size: ThumbSize): string | null {
    const [cw, ch] = THUMB_CSS[size];
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const blob = this.keep.get(
      this.keepKey(key, Math.max(1, Math.floor(cw * ratio)), Math.max(1, Math.floor(ch * ratio))),
    );
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    this.thumbs.set(key, url);
    return url;
  }

  /** Keeps `pattern`'s program alive for as long as the page lives (see `held`). */
  private hold(m: GunModel): void {
    const material = m.parts.stone;
    const pattern = material.userData.skinPattern as string | undefined;
    if (!pattern || this.held.has(pattern)) return;
    let geometry: Mesh['geometry'] | null = null;
    m.group.traverse((o) => {
      if (!geometry && (o as Mesh).isMesh && (o as Mesh).material === material)
        geometry = (o as Mesh).geometry;
    });
    if (!geometry) return;
    this.held.add(pattern);
    const keeper = material.clone();
    keeper.onBeforeCompile = material.onBeforeCompile;
    keeper.customProgramCacheKey = material.customProgramCacheKey;
    this.stage.hold(new Mesh(geometry, keeper), this.scene, this.camera);
  }

  /** Forget queued pictures (another gun's grid is shown now). */
  clearQueue(): void {
    this.queue.length = 0;
  }

  /** Compiles every pattern's program in the background, so clicking through never stalls. */
  async prewarm(): Promise<void> {
    // Without background compiling (Firefox) 31 programs would cost seconds of stutter in
    // the menu (load freeze, 2026-11-16): each skin compiles on its first show instead.
    if (!this.stage.parallel) return;
    const box = new BoxGeometry(0.01, 0.01, 0.01);
    const meshes: Mesh[] = [];
    for (const skin of GUN_SKINS) {
      if (!hasShader(skin.pattern) || meshes.some((m) => m.userData.pattern === skin.pattern))
        continue;
      const material = new MeshStandardMaterial();
      const mesh = new Mesh(box.clone(), material);
      applySkin(material, skin.pattern, 0, lookOf(skin).colors);
      mesh.userData.pattern = skin.pattern;
      meshes.push(mesh);
    }
    // One pattern per idle moment: all 31 in one task held a slow PC's menu (load freeze).
    for (const m of meshes) {
      await previewWork();
      this.scene.add(m);
      try {
        await this.stage.compile(this.scene, this.camera);
      } finally {
        this.scene.remove(m);
      }
    }
  }

  /** One frame: turn, maybe one picture, then the main draw. */
  frame(now: number, draw: boolean, thumbs: boolean): void {
    const t = now / 1000;
    skinClock.time.value = t;
    skinClock.heat.value = 0.5 + 0.5 * Math.sin(t * 1.3);
    if (thumbs) this.renderThumb(t);
    const m = this.models.get(this.gun);
    const p = this.pivots.get(this.gun);
    if (m && p) {
      if (this.skin.pattern === 'aurora') animateSkin(m, t);
      if (!this.dragging) this.drag *= 0.96;
      p.rotation.y = Math.PI / 2 + Math.sin(now / 1400) * 0.9 + this.drag;
      p.rotation.x = Math.sin(now / 2100) * 0.12;
    }
    if (draw) {
      this.stage.fitAspect(this.camera);
      this.fitMain();
      this.stage.draw(this.scene, this.camera);
      const main = this.models.get(this.gun);
      if (main) this.hold(main);
    }
  }

  private renderThumb(t: number): void {
    // Pictures kept from an earlier page load cost nothing: take them all, render one.
    let next = this.queue.shift();
    while (next) {
      const key = this.thumbKey(next.skin, next.gun, next.size);
      const url = this.thumbs.get(key) ?? this.kept(key, next.size);
      if (!url && !this.encoding.has(key)) break;
      if (url) this.onThumb?.(key, url);
      next = this.queue.shift();
    }
    if (!next) return;
    const main = this.pivots.get(this.gun);
    if (main) main.visible = false;
    const m = this.model(next.gun, true);
    this.dress(m, next.skin);
    if (next.skin.pattern === 'aurora') animateSkin(m, t);
    m.group.rotation.set(0.1, Math.PI / 2 - 0.35, 0);
    this.scene.add(m.group);
    // Shown size x pixel ratio, but never larger than the canvas it is drawn in first.
    const [cw, ch] = THUMB_CSS[next.size];
    const room = this.stage.pixels();
    const ratio = Math.min(2, window.devicePixelRatio || 1, room.w / cw, room.h / ch);
    this.thumbCanvas.width = Math.max(1, Math.floor(cw * ratio));
    this.thumbCanvas.height = Math.max(1, Math.floor(ch * ratio));
    this.thumbCamera.aspect = cw / ch;
    this.thumbCamera.updateProjectionMatrix();
    this.frameThumb(m);
    const ok = ratio > 0.2 && this.stage.snapshot(this.scene, this.thumbCamera, this.thumbCanvas);
    if (ok) this.hold(m);
    this.scene.remove(m.group);
    if (main) main.visible = true;
    if (!ok) {
      this.queue.unshift(next);
      return;
    }
    const key = this.thumbKey(next.skin, next.gun, next.size);
    const kept = this.keepKey(key, this.thumbCanvas.width, this.thumbCanvas.height);
    // Encoded off the main thread (the same WebP as `toDataURL`, which encoded on it).
    this.encoding.add(key);
    this.thumbCanvas.toBlob(
      (blob) => {
        this.encoding.delete(key);
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        this.thumbs.set(key, url);
        this.keep.put(kept, blob);
        this.onThumb?.(key, url);
      },
      'image/webp',
      0.95,
    );
  }

  /** Once the kept pictures are read, the queued ones that were kept show at once. */
  whenKept(): Promise<void> {
    return this.keep.loaded;
  }

  /** Points the thumb camera so the gun fills the picture with a small margin. */
  private frameThumb(m: GunModel): void {
    m.group.updateMatrixWorld(true);
    this.box.setFromObject(m.group);
    this.box.getCenter(this.center);
    this.box.getSize(this.size);
    const cam = this.thumbCamera;
    const v = Math.tan((cam.fov * Math.PI) / 360);
    const fitW = this.size.x / 2 / (v * cam.aspect);
    const fitH = this.size.y / 2 / v;
    const d = Math.max(fitW, fitH) * 1.1 + this.size.z / 2;
    cam.position.set(this.center.x, this.center.y + d * 0.06, this.center.z + d);
    cam.lookAt(this.center);
  }
}
