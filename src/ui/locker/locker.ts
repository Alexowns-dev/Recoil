import { WeaponId } from '../../sim/config';
import { gunSkin, robotFinish } from '../../game/economy/catalog';
import { loadContracts } from '../../game/economy/contractProgress';
import {
  equipGunSkin,
  equipRobotFinish,
  equippedFinish,
  equippedSkin,
  GUNS,
  loadLoadout,
  updateLoadout,
} from '../../game/economy/loadout';
import { claimDailyVisit, derivedCounters, welcome } from '../../game/economy/rewards';
import {
  buy,
  dailyShop,
  markSeen,
  msToNextDay,
  offerKey,
  seenOffers,
} from '../../game/economy/shop';
import { dayKey } from '../../game/economy/store';
import { loadWallet } from '../../game/economy/wallet';
import { loadProfile, updateProfile } from '../../game/profile';
import { robotUnlocked } from '../../game/unlocks';
import { levelFor } from '../../game/xp';
import type { RobotId } from '../../render/robots';
import { previewWork } from '../previewWork';
import type { MenuStage } from '../menuStage';
import { RobotPreview } from '../robotPreview';
import { contractsHtml, defaultLine } from './contractsTab';
import { t } from '../../i18n/i18n';
import { GunStage } from './gunStage';
import { bolts } from './parts';
import { robotHtml, wornFrame, type RobotView } from './robotTab';
import { ScrollMemory } from './scrollMemory';
import { allOffers, countdown, offerName, shopHtml, type ShopView } from './shopTab';
import { weaponsHtml, type LockerData, type SkinFilter, type WeaponsView } from './weaponsTab';

type Tab = 'weapons' | 'robot' | 'contracts' | 'shop';

const TABS: [Tab, string][] = [
  ['weapons', 'Weapons'],
  ['robot', 'Robot'],
  ['contracts', 'Contracts'],
  ['shop', 'Shop'],
];

/**
 * The locker (rebuilt in the locker milestone, 2026-11-15): a skin per gun with a big 3D
 * preview, the robot and its finish, the contracts with their progress and the daily shop.
 * One canvas (the menu's renderer, borrowed while open) moves to the tab that shows 3D.
 */
export class Locker {
  private readonly root: HTMLDivElement;
  private readonly body: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly stage: MenuStage;
  private readonly guns: GunStage;
  private readonly robot: RobotPreview;
  private tab: Tab = 'weapons';
  private data!: LockerData;
  private readonly weapons: WeaponsView = { gun: WeaponId.pistol, shown: [], filter: 'all' };
  private robotView: RobotView = { frame: 'standard', finish: 'factory' };
  private shopView: ShopView = {
    selected: '',
    confirming: false,
    note: '',
    fresh: new Set(),
    visit: 0,
  };
  /** The contract line shown on the right ('' until the tab opens: the closest one). */
  private line = '';
  private running = false;
  private preparation: Promise<void> | null = null;
  private lastCountdown = '';
  private dragBound = false;
  private readonly scroll = new ScrollMemory();

  constructor(
    parent: HTMLElement,
    private readonly onBack: () => void,
    makeStage: (canvas: HTMLCanvasElement) => MenuStage,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'menu-screen locker-menu';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="menu-panel lk-panel">
        <div class="lk-head">
          <div class="menu-heading"><span class="menu-eyebrow">${t('Your arsenal')}</span><h2>${t('Locker')}</h2></div>
          <nav class="lk-tabs">${TABS.map(([id, label]) => `<button class="lk-tab" data-tab="${id}">${t(label)}</button>`).join('')}</nav>
          <div class="lk-wallet" title="${t('Bolts: earned in matches and contracts, spent in the daily shop')}"></div>
          <button class="menu-button primary set-back" data-click="back">${t('Back')}</button>
        </div>
        <div class="lk-body"></div>
        <canvas class="lk-canvas"></canvas>
      </div>`;
    parent.appendChild(this.root);
    this.body = this.root.querySelector('.lk-body') as HTMLDivElement;
    this.canvas = this.root.querySelector('.lk-canvas') as HTMLCanvasElement;
    this.stage = makeStage(this.canvas);
    this.guns = new GunStage(this.stage);
    this.guns.onThumb = (key, url) => {
      this.root.querySelectorAll<HTMLElement>(`[data-thumb="${key}"]`).forEach((el) => {
        el.style.background = '';
        el.style.backgroundImage = `url(${url})`;
        el.classList.add('ready');
      });
    };
    this.robot = new RobotPreview(this.stage, () => this.visible && this.showsRobot());
    this.root.addEventListener('click', (e) => this.click(e));
    // Scroll events do not bubble: listen in the capture phase for every list.
    this.root.addEventListener('scroll', (e) => ScrollMemory.edge(e.target), true);
    window.addEventListener('resize', () => {
      if (this.visible) ScrollMemory.edges(this.body);
    });
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  setVisible(on: boolean): void {
    this.root.hidden = !on;
    if (!on) {
      this.renderCanvas().hidden = false;
      this.robot.hide();
      this.stage.release();
      return;
    }
    welcome(levelFor(loadProfile().xp).level);
    this.reload();
    const l = this.data.loadout;
    this.weapons.shown = GUNS.map((g) => equippedSkin(l, g).id);
    this.robotView = { frame: wornFrame(loadProfile()), finish: equippedFinish(l).id };
    this.stage.mount();
    // The renderer's canvas is the same element every time: bind the drag once.
    const live = this.renderCanvas();
    if (!this.dragBound && live !== this.canvas) {
      this.dragBound = true;
      this.guns.bindDrag(live);
    }
    this.render();
    void this.prepare().then(() => {
      if (!this.visible || this.running) return;
      this.running = true;
      requestAnimationFrame(this.frame);
    });
  }

  /** Prepare the preview before a click, in separate idle steps. */
  warm(): Promise<void> {
    return this.prepare();
  }

  private prepare(): Promise<void> {
    return (this.preparation ??= (async () => {
      // Kept skin pictures first: each one not kept compiles a program (Firefox: on the main thread).
      await Promise.all([previewWork(), this.guns.whenKept()]);
      try {
        this.guns.show(this.weapons.gun, equippedSkin(loadLoadout(), this.weapons.gun));
        await this.stage.compile(this.guns.scene, this.guns.camera);
        void this.guns.prewarm().catch(() => undefined);
      } catch {
        // The menu remains usable if a browser cannot compile its preview.
      }
    })());
  }

  private reload(): void {
    const day = dayKey(new Date());
    this.data = {
      loadout: loadLoadout(),
      shop: dailyShop(day),
      contracts: loadContracts(),
      derived: derivedCounters(),
    };
    if (!allOffers(this.data).some((o) => offerKey(o) === this.shopView.selected)) {
      this.shopView = {
        ...this.shopView,
        selected: offerKey(this.data.shop.featured),
        confirming: false,
        note: '',
      };
    }
  }

  private showsRobot(): boolean {
    if (this.tab === 'robot') return true;
    if (this.tab !== 'shop') return false;
    return this.shopView.selected.startsWith('robot:');
  }

  private showsGun(): boolean {
    return this.tab === 'weapons' || (this.tab === 'shop' && !this.showsRobot());
  }

  private readonly frame = (now: number): void => {
    if (!this.visible) {
      this.running = false;
      return;
    }
    // The robot preview runs its own loop; pictures still render behind it for the grid.
    this.guns.frame(now, this.showsGun(), !this.showsRobot());
    if (this.tab === 'shop') {
      const left = countdown(msToNextDay(new Date()));
      if (left !== this.lastCountdown) {
        this.lastCountdown = left;
        const el = this.root.querySelector('.lk-countdown');
        if (el) el.textContent = left;
        if (left === '0:00:00') window.setTimeout(() => this.refresh(), 1500);
      }
    }
    requestAnimationFrame(this.frame);
  };

  private refresh(): void {
    this.reload();
    this.render();
  }

  private click(e: Event): void {
    e.stopPropagation();
    const el = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!el) return;
    const ds = el.dataset;
    const gun = this.weapons.gun;
    if (ds.click === 'back') return this.onBack();
    if (ds.tab) {
      this.tab = ds.tab as Tab;
      this.shopView.confirming = false;
      if (this.tab === 'shop') this.openShop();
      this.guns.clearQueue();
    } else if (ds.gun !== undefined) {
      this.weapons.gun = Number(ds.gun) as WeaponId;
      this.guns.clearQueue();
    } else if (ds.skin) {
      this.weapons.shown[gun] = ds.skin;
    } else if (ds.filter) {
      this.weapons.filter = ds.filter as SkinFilter;
    } else if (ds.equip) {
      updateLoadout((l) => equipGunSkin(l, gun, ds.equip as string));
    } else if (ds.frame) {
      this.robotView.frame = ds.frame as RobotId;
    } else if (ds.finish) {
      this.robotView.finish = ds.finish;
    } else if (ds.wearframe && robotUnlocked(ds.wearframe)) {
      updateProfile((p) => (p.robot = ds.wearframe as string));
    } else if (ds.wearfinish) {
      updateLoadout((l) => equipRobotFinish(l, ds.wearfinish as string));
    } else if (ds.goshop) {
      this.tab = 'shop';
      this.openShop();
      this.select(ds.goshop);
    } else if (ds.offer) {
      this.select(ds.offer);
    } else if (ds.line) {
      this.line = ds.line;
    } else if (ds.ask) {
      this.shopView.confirming = true;
    } else if (ds.cancel) {
      this.shopView.confirming = false;
    } else if (ds.buy) {
      this.buy(ds.buy);
    } else if (ds.wear) {
      this.wear(ds.wear);
    } else return;
    this.refresh();
  }

  /** The shop tab opens: today's unseen offers, the daily visit's Bolts (once a day). */
  private openShop(): void {
    const day = dayKey(new Date());
    const seen = seenOffers(day);
    this.shopView.fresh = new Set(
      allOffers(this.data)
        .map((o) => offerKey(o))
        .filter((k) => !seen.has(k)),
    );
    this.shopView.visit = claimDailyVisit(day);
    markSeen(day, this.shopView.selected);
  }

  private select(key: string): void {
    this.shopView.selected = key;
    this.shopView.confirming = false;
    this.shopView.note = '';
    markSeen(dayKey(new Date()), key);
  }

  private buy(key: string): void {
    const offer = allOffers(this.data).find((o) => offerKey(o) === key);
    if (!offer) return;
    const result = buy(offer, dayKey(new Date()), Date.now());
    const name = offerName(offer);
    this.shopView.confirming = false;
    this.shopView.note =
      result === 'bought'
        ? t('{name} is yours.', { name })
        : result === 'poor'
          ? t('Not enough Bolts.')
          : result === 'owned'
            ? t('You already own it.')
            : t('This offer is gone: the shop turned over.');
  }

  /** Equips a just bought (or owned) shop item and shows it in its tab. */
  private wear(key: string): void {
    if (key.startsWith('robot:')) {
      const id = key.slice(6);
      updateLoadout((l) => equipRobotFinish(l, id));
      this.robotView.finish = id;
      this.tab = 'robot';
      return;
    }
    const [skin, g] = key.split('@');
    const gun = Number(g) as WeaponId;
    updateLoadout((l) => equipGunSkin(l, gun, skin ?? ''));
    this.weapons.gun = gun;
    this.weapons.shown[gun] = skin ?? '';
    this.tab = 'weapons';
  }

  private render(): void {
    const w = loadWallet();
    this.root.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === this.tab);
    });
    (this.root.querySelector('.lk-wallet') as HTMLElement).innerHTML = bolts(w.balance);
    // Park the canvas before the body is redrawn, then put it into the tab's stage slot.
    this.body.before(this.renderCanvas());
    const d = this.data;
    const p = loadProfile();
    let html: string;
    if (this.tab === 'weapons') html = weaponsHtml(this.weapons, d, this.guns);
    else if (this.tab === 'robot') html = robotHtml(this.robotView, d, p);
    else if (this.tab === 'contracts') {
      if (!this.line) this.line = defaultLine(d);
      html = contractsHtml(d, this.guns, this.line);
    } else html = shopHtml(this.shopView, d, w, this.guns, countdown(msToNextDay(new Date())));
    this.scroll.save(this.body);
    this.body.innerHTML = html;
    this.body.dataset.tab = this.tab;
    this.scroll.restore(this.body, (sel) => this.scrollKey(sel));
    const slot = this.body.querySelector('.lk-canvas-slot');
    const canvas = this.renderCanvas();
    if (slot) slot.appendChild(canvas);
    canvas.hidden = !slot;
    this.showPreview();
    ScrollMemory.edges(this.body);
  }

  /** The content a scrolling list shows: a redraw of the same content keeps its place. */
  private scrollKey(sel: string): string {
    if (this.tab === 'weapons' && sel === '.lk-grid')
      return `weapons:${this.weapons.gun}:${this.weapons.filter}`;
    if (this.tab === 'contracts' && sel === '.lk-cdetail') return `contracts:${this.line}`;
    return this.tab;
  }

  /** The canvas in the DOM: the renderer's while mounted, else the stand-in. */
  private renderCanvas(): HTMLCanvasElement {
    const mounted = this.root.querySelector<HTMLCanvasElement>('canvas');
    return mounted ?? this.canvas;
  }

  private showPreview(): void {
    if (this.showsRobot()) {
      const sel = this.shopView.selected;
      const finishId = this.tab === 'shop' ? sel.slice(6) : this.robotView.finish;
      const finish = robotFinish(finishId) ?? equippedFinish(this.data.loadout);
      const frame = this.tab === 'shop' ? wornFrame(loadProfile()) : this.robotView.frame;
      this.robot.show(frame, finish);
      return;
    }
    if (this.tab === 'shop') {
      const offer = allOffers(this.data).find((o) => offerKey(o) === this.shopView.selected);
      if (offer?.kind === 'gun') {
        const skin = gunSkin(offer.skin);
        if (skin) this.guns.show(offer.gun, skin);
      }
      return;
    }
    const gun = this.weapons.gun;
    const skin = gunSkin(this.weapons.shown[gun] ?? '') ?? equippedSkin(this.data.loadout, gun);
    this.guns.show(gun, skin);
  }
}
