import GUI, { type Controller } from 'lil-gui';
import {
  defaultConfig,
  type GameConfig,
  type GunConfig,
  type MovementConfig,
  type WeaponConfig,
} from '../sim/config';
import { applyTunable, importConfig, serializeConfig, type TunableConfig } from './configIO';
import { downloadJson } from './download';
import { PresetStore } from './presetStore';

type NumericKey = {
  [K in keyof MovementConfig]: MovementConfig[K] extends number ? K : never;
}[keyof MovementConfig];

type WeaponNumber = {
  [K in keyof WeaponConfig]: WeaponConfig[K] extends number ? K : never;
}[keyof WeaponConfig];
type GunNumber = {
  [K in keyof GunConfig]-?: GunConfig[K] extends number ? K : never;
}[keyof GunConfig];

const WEAPON_SLIDERS: [WeaponNumber, number, number, number][] = [
  ['range', 10, 300, 1],
  ['maxCharges', 0, 5, 1],
];
const GUN_NAMES = ['Pistol', 'Sniper', 'SMG', 'Knife'];
const GUN_SLIDERS: [GunNumber, number, number, number][] = [
  ['fireInterval', 0.05, 2, 0.001],
  ['damage', 1, 150, 1],
  ['headDamage', 1, 200, 1],
  ['recoilImpulse', 0, 30, 0.1],
  ['impactImpulse', 0, 30, 0.1],
  ['impactUp', 0, 15, 0.1],
  ['adsTime', 0.05, 1, 0.01],
  ['hipSpread', 0, 15, 0.1],
  ['adsSpread', 0, 5, 0.05],
  ['punchPitch', 0, 10, 0.05],
  ['punchYaw', 0, 5, 0.05],
  ['punchRecovery', 1, 60, 0.5],
];

/** [key, min, max, step] per slider, grouped by folder. */
const SLIDERS: Record<string, [NumericKey, number, number, number][]> = {
  Ground: [
    ['groundMaxSpeed', 1, 30, 0.1],
    ['sprintMaxSpeed', 1, 30, 0.1],
    ['airMaxSpeed', 1, 30, 0.1],
    ['sprintAccel', 0, 30, 0.1],
    ['coastFriction', 0, 20, 0.1],
    ['groundAccel', 0, 50, 0.5],
    ['friction', 0, 20, 0.1],
    ['stopSpeed', 0, 10, 0.1],
  ],
  Air: [
    ['airAccel', 0, 100, 0.5],
    ['airWishSpeedCap', 0, 5, 0.05],
    ['softCapSpeed', 5, 60, 0.5],
    ['softCapRate', 0, 10, 0.1],
  ],
  Jump: [
    ['gravity', 1, 60, 0.5],
    ['jumpVelocity', 0, 20, 0.1],
    ['coyoteTime', 0, 0.5, 0.01],
    ['jumpBuffer', 0, 0.5, 0.01],
  ],
  Slide: [
    ['crouchMaxSpeed', 0, 10, 0.1],
    ['slideMinSpeed', 0, 20, 0.1],
    ['slideSpeed', 0, 20, 0.1],
    ['slideHold', 0, 1, 0.01],
    ['slideEndSpeed', 0, 12, 0.1],
    ['slideDuration', 0, 2, 0.01],
    ['slideCooldown', 0, 2, 0.05],
    ['slideCharges', 0, 5, 1],
    ['slideRecharge', 0, 10, 0.1],
    ['landingFriction', 0, 10, 0.1],
    ['landingTime', 0, 1, 0.01],
    ['knockbackFriction', 0, 10, 0.1],
    ['knockbackTime', 0, 1, 0.05],
  ],
};

/**
 * Live tuning panel (shown in the pause menu). Edits the shared config object the
 * sim reads every tick, so changes apply immediately.
 */
export class TuningPanel {
  private readonly gui = new GUI({ title: 'Tuning (live)' });
  private readonly presets = new PresetStore();
  private readonly state = { presetName: 'my preset', selected: '' };
  private presetSelect: Controller;

  constructor(private readonly config: GameConfig) {
    const m = config.movement;
    for (const [folderName, sliders] of Object.entries(SLIDERS)) {
      const folder = this.gui.addFolder(folderName);
      for (const [key, min, max, step] of sliders) folder.add(m, key, min, max, step);
    }
    this.gui.folders[2]?.add(m, 'autoHop');
    const weaponFolder = this.gui.addFolder('Weapon');
    for (const [key, min, max, step] of WEAPON_SLIDERS) {
      weaponFolder.add(config.weapon, key, min, max, step);
    }
    weaponFolder.add(config.weapon, 'infiniteAmmo');
    config.guns.forEach((gun, i) => {
      const folder = this.gui.addFolder(GUN_NAMES[i] ?? `Gun ${i}`);
      for (const [key, min, max, step] of GUN_SLIDERS) folder.add(gun, key, min, max, step);
      folder.close();
    });

    const presetFolder = this.gui.addFolder('Presets');
    presetFolder.add(this.state, 'presetName').name('name');
    presetFolder.add({ save: () => this.savePreset() }, 'save').name('Save as preset');
    this.presetSelect = presetFolder
      .add(this.state, 'selected', this.presets.names())
      .name('preset');
    presetFolder.add({ load: () => this.loadPreset() }, 'load').name('Load selected');
    presetFolder.add({ remove: () => this.deletePreset() }, 'remove').name('Delete selected');

    const fileFolder = this.gui.addFolder('Config');
    fileFolder.add({ exportJson: () => this.exportJson() }, 'exportJson').name('Export JSON');
    fileFolder.add({ importJson: () => this.pickFile() }, 'importJson').name('Import JSON');
    fileFolder.add({ reset: () => this.apply(defaultConfig) }, 'reset').name('Reset to defaults');
  }

  setVisible(on: boolean): void {
    this.gui.show(on);
  }

  /** Adds a folder of buttons (label -> action) to the panel. */
  addActions(title: string, actions: Record<string, () => void>): void {
    const folder = this.gui.addFolder(title);
    for (const [label, action] of Object.entries(actions)) {
      folder.add({ run: action }, 'run').name(label);
    }
  }

  private apply(values: TunableConfig): void {
    // Presets from before M3 may carry keys that moved; those are skipped.
    applyTunable(this.config, values);
    this.refresh();
  }

  private refresh(): void {
    for (const c of this.gui.controllersRecursive()) c.updateDisplay();
  }

  private savePreset(): void {
    const name = this.state.presetName.trim();
    if (!name) return;
    this.presets.save(name, this.config);
    this.state.selected = name;
    this.rebuildPresetSelect();
  }

  private loadPreset(): void {
    const preset = this.presets.get(this.state.selected);
    if (preset) this.apply(preset);
  }

  private deletePreset(): void {
    if (!this.state.selected) return;
    this.presets.remove(this.state.selected);
    this.state.selected = '';
    this.rebuildPresetSelect();
  }

  private rebuildPresetSelect(): void {
    this.presetSelect = this.presetSelect.options(this.presets.names());
    this.presetSelect.name('preset');
    this.presetSelect.updateDisplay();
  }

  private exportJson(): void {
    downloadJson('kickflip-config.json', serializeConfig(this.config));
  }

  private pickFile(): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return;
      void file.text().then((text) => {
        const problems = importConfig(this.config, text);
        this.refresh();
        if (problems.length > 0)
          window.alert(`Import finished with problems:\n${problems.join('\n')}`);
      });
    });
    input.click();
  }
}
