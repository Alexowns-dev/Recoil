import { DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, type Group } from 'three';
import { loadProfile, saveProfile } from '../game/profile';
import {
  activeSkin,
  isUnlocked,
  loadProgress,
  SKINS,
  type Progress,
  type Skin,
} from '../game/skins';
import { animateSkin, createGunModel, type GunColors, type GunModel } from '../render/gunModels';
import { WeaponId } from '../sim/config';
import { previewWork } from './previewWork';
import { MenuStage } from './menuStage';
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
  private readonly stage: MenuStage;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1.6, 0.05, 20);
  private model: Group | null = null;
  private gunModel: GunModel | null = null;
  private progress: Progress = loadProgress();
  /** Skin shown in the preview (may be locked), and the gun it is shown on. */
  private previewSkin: Skin;
  private gun = 0;
  private running = false;
  private readonly models = new Map<number, GunModel>();
  private preparation: Promise<void> | null = null;

  constructor(
    parent: HTMLElement,
    onBack: () => void,
    makeStage: (canvas: HTMLCanvasElement) => MenuStage,
  ) {
    this.previewSkin = activeSkin(this.progress);
    this.root = document.createElement('div');
    this.root.className = 'menu-screen locker-menu';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="menu-panel wide locker-panel">
        <div class="set-header">
          <div class="menu-heading"><span class="menu-eyebrow">Your arsenal</span><h2>Locker <small class="locker-count"></small></h2></div>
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
    this.stage = makeStage(this.canvas);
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
    if (!on) {
      this.stage.release();
      return;
    }
    if (on) {
      this.stage.mount();
      this.progress = loadProgress();
      this.previewSkin = activeSkin(this.progress);
      this.render();
      void this.prepare().then(() => {
        if (!this.visible) return;
        this.showModel();
        if (this.running) return;
        this.running = true;
        requestAnimationFrame(this.frame);
      });
    }
  }

  /** Prepare the same full-quality preview before a click, in separate idle steps. */
  warm(): void {
    void this.prepare();
  }

  private prepare(): Promise<void> {
    return (this.preparation ??= (async () => {
      await previewWork();
      try {
        this.showModel();
        await this.stage.compile(this.scene, this.camera);
      } catch {
        // The menu remains usable if a browser cannot compile its preview.
      }
    })());
  }

  private showModel(): void {
    if (this.model) this.scene.remove(this.model);
    let gun = this.models.get(this.gun);
    if (!gun) {
      gun = createGunModel(this.gun as WeaponId, colorsOf(this.previewSkin), false);
      const zoom = PREVIEW_ZOOM[this.gun] ?? 1.5;
      gun.group.scale.multiplyScalar(zoom);
      gun.group.position.z = this.gun === 1 ? 0.14 : 0.12;
      this.models.set(this.gun, gun);
    }
    const c = colorsOf(this.previewSkin);
    gun.parts.stone.color.setHex(c.light);
    gun.parts.dark.color.setHex(c.dark);
    gun.parts.metal.color.setHex(c.metal);
    gun.parts.stone.emissive.setHex(0);
    gun.parts.metal.emissive.setHex(0);
    gun.coreMaterial.color.setHex(c.core);
    this.gunModel = gun;
    this.model = gun.group;
    this.scene.add(gun.group);
  }

  private readonly frame = (now: number): void => {
    if (this.root.hidden) {
      this.running = false;
      return;
    }
    if (this.gunModel && this.previewSkin.animated) animateSkin(this.gunModel, now / 1000);
    if (this.model) {
      this.model.rotation.y = Math.PI / 2 + Math.sin(now / 1400) * 0.9;
      this.model.rotation.x = Math.sin(now / 2100) * 0.12;
    }
    this.stage.draw(this.scene, this.camera);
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
