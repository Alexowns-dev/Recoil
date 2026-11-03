import {
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  NeutralToneMapping,
  WebGLRenderer,
  type Group,
} from 'three';
import { loadProfile, saveProfile } from '../game/profile';
import {
  activeSkin,
  isUnlocked,
  loadProgress,
  SKINS,
  type Progress,
  type Skin,
} from '../game/skins';
import { createEnvironment } from '../render/environment';
import { animateSkin, createGunModels, type GunColors, type GunModel } from '../render/gunModels';
import { activeStyle } from '../render/style';
import { LOCK_ICON } from './icons';
import { GUN_NAMES } from './weaponHud';

function hex(n: number): string {
  return `#${n.toString(16).padStart(6, '0')}`;
}

function colorsOf(skin: Skin): GunColors {
  return skin.colors ?? activeStyle().weapon;
}

/** Preview zoom per `WeaponId` (on top of each gun's own size). */
const PREVIEW_ZOOM = [1.75, 0.94, 1.55, 1.9];

/**
 * Locker (M17): weapon skins with a turning 3D preview and how to unlock the locked ones.
 * Tidied in the v3 M30 playtest: a stage with the gun tabs and the shown skin's details,
 * beside a compact grid (the stats moved to the profile). The preview renders only while
 * the locker is open.
 */

export class Locker {
  private readonly root: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private renderer: WebGLRenderer | null = null;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1.6, 0.05, 20);
  private model: Group | null = null;
  private gunModel: GunModel | null = null;
  private progress: Progress = loadProgress();
  /** Skin shown in the preview (may be locked), and the gun it is shown on. */
  private previewSkin: Skin;
  private gun = 0;
  private running = false;

  constructor(parent: HTMLElement, onBack: () => void) {
    this.previewSkin = activeSkin(this.progress);
    this.root = document.createElement('div');
    this.root.className = 'menu-screen locker-menu';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="menu-panel wide locker-panel">
        <div class="set-header">
          <h2>Locker <small class="locker-count"></small></h2>
          <button class="menu-button primary set-back" data-click="back">Back</button>
        </div>
        <div class="locker-body">
          <div class="locker-preview">
            <div class="locker-gun-tabs">${GUN_NAMES.map(
              (n, i) => `<button data-gun="${i}">${n}</button>`,
            ).join('')}</div>
            <canvas></canvas>
            <div class="locker-detail"></div>
          </div>
          <div class="locker-scroll"><div class="locker-grid"></div></div>
        </div>
      </div>`;
    parent.appendChild(this.root);
    this.canvas = this.root.querySelector('canvas') as HTMLCanvasElement;
    this.scene.add(new HemisphereLight(0xfff4e0, 0x5b5248, 1.2));
    const key = new DirectionalLight(0xffffff, 1.6);
    key.position.set(-1, 1.5, 1.2);
    this.scene.add(key);
    this.camera.position.set(0, 0.12, 1.9);
    this.camera.lookAt(0, 0, 0);

    this.root.addEventListener('click', (e) => {
      e.stopPropagation();
      const el = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!el) return;
      if (el.dataset.click === 'back') onBack();
      else if (el.dataset.gun !== undefined) {
        this.gun = Number(el.dataset.gun);
        this.showModel();
        this.render();
      } else if (el.dataset.skin) {
        const skin = SKINS.find((s) => s.id === el.dataset.skin);
        if (!skin) return;
        this.previewSkin = skin;
        if (isUnlocked(skin, this.progress)) {
          const p = loadProfile();
          p.skin = skin.id;
          saveProfile(p);
          this.progress = loadProgress();
        }
        this.showModel();
        this.render();
      }
    });
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  setVisible(on: boolean): void {
    this.root.hidden = !on;
    if (on) {
      this.progress = loadProgress();
      this.previewSkin = activeSkin(this.progress);
      this.render();
      this.showModel();
      if (!this.running) {
        this.running = true;
        requestAnimationFrame(this.frame);
      }
    }
  }

  private showModel(): void {
    if (!this.renderer) {
      try {
        this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
        this.renderer.toneMapping = NeutralToneMapping;
        // The guns' metal reflects the sky (standard materials since v2 M23).
        this.scene.environment = createEnvironment(this.renderer);
      } catch {
        return; // no preview without WebGL
      }
    }
    if (this.model) this.scene.remove(this.model);
    this.gunModel = createGunModels(colorsOf(this.previewSkin), false)[this.gun] as GunModel;
    const model = this.gunModel.group;
    // Shown at the size each gun has in the hand (v2 M27 playtest: the pistol, SMG and
    // knife looked far too big): the gun's own size times a common preview zoom.
    const zoom = PREVIEW_ZOOM[this.gun] ?? 1.5;
    model.scale.setScalar(zoom * model.scale.x);
    model.position.z = this.gun === 1 ? 0.14 : 0.12;
    this.model = model;
    this.scene.add(model);
  }

  private readonly frame = (now: number): void => {
    if (this.root.hidden || !this.renderer) {
      this.running = false;
      return;
    }
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (this.canvas.width !== w * devicePixelRatio || this.canvas.height !== h * devicePixelRatio) {
      this.renderer.setPixelRatio(devicePixelRatio);
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / Math.max(1, h);
      this.camera.updateProjectionMatrix();
    }
    if (this.gunModel && this.previewSkin.animated) animateSkin(this.gunModel, now / 1000);
    if (this.model) {
      this.model.rotation.y = Math.PI / 2 + Math.sin(now / 1400) * 0.9;
      this.model.rotation.x = Math.sin(now / 2100) * 0.12;
    }
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this.frame);
  };

  private render(): void {
    const p = this.progress;
    const equipped = activeSkin(p).id;
    this.root.querySelectorAll<HTMLElement>('[data-gun]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.gun) === this.gun);
    });
    const unlockedCount = SKINS.filter((skin) => isUnlocked(skin, p)).length;
    (this.root.querySelector('.locker-count') as HTMLElement).textContent =
      `${unlockedCount} / ${SKINS.length}`;
    const bar = (skin: Skin): string => {
      if (isUnlocked(skin, p) || !skin.unlock) return '';
      const [current, goal] = skin.unlock.progress(p);
      return `<span class="skin-bar"><span style="transform: scaleX(${Math.min(1, current / goal)})"></span></span>`;
    };
    const shown = this.previewSkin;
    const shownOpen = isUnlocked(shown, p);
    const legendary = (skin: Skin): string =>
      skin.animated ? ' <em class="legendary">Legendary</em>' : '';
    (this.root.querySelector('.locker-detail') as HTMLElement).innerHTML = `
      <b>${shown.name}${legendary(shown)}</b>
      <small class="${shown.id === equipped ? 'on' : ''}">${
        shown.id === equipped
          ? 'Equipped'
          : shownOpen
            ? 'Unlocked'
            : `${LOCK_ICON} ${shown.unlock?.label ?? ''}`
      }</small>${bar(shown)}`;
    (this.root.querySelector('.locker-grid') as HTMLElement).innerHTML = SKINS.map((skin) => {
      const c = colorsOf(skin);
      const unlocked = isUnlocked(skin, p);
      const on = skin.id === equipped;
      return `<button class="skin-card${skin.animated ? ' animated' : ''}${unlocked ? '' : ' locked'}${on ? ' equipped' : ''}${skin.id === shown.id ? ' previewed' : ''}" data-skin="${skin.id}" title="${unlocked ? skin.name : (skin.unlock?.label ?? '')}">
        <span class="skin-swatch">${[c.light, c.dark, c.metal, c.core]
          .map((col) => `<i style="background:${hex(col)}"></i>`)
          .join('')}</span>
        <b>${skin.name}${legendary(skin)}</b>
        <small>${on ? 'Equipped' : unlocked ? '' : LOCK_ICON}</small>${bar(skin)}
      </button>`;
    }).join('');
  }
}
