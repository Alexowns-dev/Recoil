import { isQualitySetting, QUALITY_IDS, QUALITY_LABELS } from '../render/quality';
import { VERSION } from './version';
import {
  ACTION_LABELS,
  ACTIONS,
  clearKey,
  keyLabel,
  mouseCode,
  MAX_KEYS_PER_ACTION,
  rebind,
  type Action,
} from '../input/bindings';
import { MAX_FOV_H_DEG, MIN_FOV_H_DEG } from '../render/fov';
import {
  CROSSHAIR_GAP_RANGE,
  CROSSHAIR_OPACITY_RANGE,
  CROSSHAIR_SIZE_RANGE,
  CROSSHAIR_THICKNESS_RANGE,
  defaultSettings,
  GUN_SENS_RANGE,
  SENSITIVITY_RANGE,
  type Settings,
} from '../game/settings';
import {
  applyCrosshair,
  CROSSHAIR_COLORS,
  CROSSHAIR_MARKUP,
  CROSSHAIR_STYLES,
  isCrosshairColor,
  isCrosshairStyle,
} from './crosshair';

/** Shown at the bottom of the settings (M18). */
const CREDITS = `RECOIL ${VERSION} · Game by Alexandros Gaitanidis`;

type NumberKey =
  | 'sensitivity'
  | 'sensPistol'
  | 'sensSniper'
  | 'sensSmg'
  | 'fovDeg'
  | 'masterVolume'
  | 'sfxVolume'
  | 'crosshairSize'
  | 'crosshairThickness'
  | 'crosshairGap'
  | 'crosshairOpacity';
type ToggleKey =
  | 'autoHop'
  | 'doubleTapSprint'
  | 'speedLines'
  | 'speedFov'
  | 'sprintFov'
  | 'landingDip'
  | 'viewBob'
  | 'crosshairOutline'
  | 'crosshairDynamic'
  | 'dynamicRes'
  | 'showFps'
  | 'fullscreen'
  | 'damageNumbers'
  | 'minimap'
  | 'royaleTips';

type Tab = 'controls' | 'crosshair' | 'video' | 'audio';
const TABS: [Tab, string][] = [
  ['controls', 'Controls'],
  ['crosshair', 'Crosshair'],
  ['video', 'Video'],
  ['audio', 'Audio'],
];
const TAB_DETAILS: Record<Tab, [string, string]> = {
  controls: ['Mouse & movement', 'Fine-tune your aim and choose your key bindings.'],
  crosshair: ['Your sight, your style', 'Preview your crosshair as you adjust it.'],
  video: ['Display & performance', 'Choose your graphics quality and on-screen feedback.'],
  audio: ['Sound mix', 'Balance the game audio to suit your setup.'],
};

const SLIDERS: [NumberKey, string, number, number, number, Tab][] = [
  [
    'sensitivity',
    'Mouse sensitivity',
    SENSITIVITY_RANGE[0],
    SENSITIVITY_RANGE[1],
    0.05,
    'controls',
  ],
  ['sensPistol', 'Pistol sensitivity', ...GUN_SENS_RANGE, 0.05, 'controls'],
  ['sensSmg', 'SMG sensitivity', ...GUN_SENS_RANGE, 0.05, 'controls'],
  ['sensSniper', 'Sniper sensitivity', ...GUN_SENS_RANGE, 0.05, 'controls'],
  ['fovDeg', 'Field of view', MIN_FOV_H_DEG, MAX_FOV_H_DEG, 1, 'video'],
  ['masterVolume', 'Master volume', 0, 1, 0.01, 'audio'],
  ['sfxVolume', 'Effects volume', 0, 1, 0.01, 'audio'],
  ['crosshairSize', 'Line length', ...CROSSHAIR_SIZE_RANGE, 0.5, 'crosshair'],
  ['crosshairThickness', 'Thickness', ...CROSSHAIR_THICKNESS_RANGE, 0.5, 'crosshair'],
  ['crosshairGap', 'Gap', ...CROSSHAIR_GAP_RANGE, 0.5, 'crosshair'],
  ['crosshairOpacity', 'Opacity', ...CROSSHAIR_OPACITY_RANGE, 0.05, 'crosshair'],
];
const TOGGLES: [ToggleKey, string, string, Tab][] = [
  ['fullscreen', 'Fullscreen', 'Starting to play fills the screen', 'video'],
  ['doubleTapSprint', 'Double-tap to sprint', 'Tap forward twice to sprint', 'controls'],
  ['autoHop', 'Auto-hop', 'Hold jump to hop again on landing', 'controls'],
  ['speedLines', 'Speed lines', 'Streaks at the edges at high speed', 'video'],
  ['sprintFov', 'Sprint view', 'The view widens a little while sprinting', 'video'],
  ['speedFov', 'Speed view', 'The view widens at very high speed', 'video'],
  ['landingDip', 'Landing dip', 'The camera dips on hard landings', 'video'],
  ['viewBob', 'View bob', 'The camera bobs while walking', 'video'],
  ['crosshairOutline', 'Outline', 'A dark edge keeps it visible on bright ground', 'crosshair'],
  ['crosshairDynamic', 'Dynamic', 'The lines open while the gun spreads', 'crosshair'],
  ['damageNumbers', 'Damage numbers', 'Your hits show their damage over the target', 'crosshair'],
  ['minimap', 'Minimap', 'Radar top left: teammates, enemies when they fire', 'crosshair'],
  [
    'royaleTips',
    'Battle Royale tips',
    'The keys for healing, shields, map and loot while it loads',
    'controls',
  ],
  ['dynamicRes', 'Dynamic resolution', 'Renders fewer pixels when the frame rate drops', 'video'],
  ['showFps', 'Show FPS', 'Frame rate and frame time in a corner', 'video'],
];

function format(key: NumberKey, v: number): string {
  if (key === 'fovDeg') return `${v.toFixed(0)}°`;
  if (key === 'sensitivity') return v.toFixed(2);
  if (key === 'sensPistol' || key === 'sensSniper' || key === 'sensSmg') return `× ${v.toFixed(2)}`;
  if (key === 'crosshairSize' || key === 'crosshairThickness' || key === 'crosshairGap') {
    return `${v} px`;
  }
  return `${Math.round(v * 100)}%`;
}

/**
 * Settings screen used by the main menu and the pause menu. Every change is applied
 * and saved at once through `onChange`.
 */
export class SettingsMenu {
  private readonly root: HTMLDivElement;
  private capture: { action: Action; slot: number } | null = null;
  private tab: Tab = 'controls';

  constructor(
    parent: HTMLElement,
    private settings: Settings,
    private readonly onChange: (s: Settings) => void,
    onBack: () => void,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'menu-screen settings-menu';
    this.root.hidden = true;
    parent.appendChild(this.root);

    this.root.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement;
      const key = el.dataset.setting;
      if (!key) return;
      if (el.type === 'checkbox') this.update({ [key]: el.checked });
      else this.update({ [key]: Number(el.value) });
    });
    this.root.addEventListener('click', (e) => {
      e.stopPropagation(); // never reach the pause backdrop (which resumes)
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-click]');
      if (!el) return;
      const what = el.dataset.click;
      if (what === 'back') onBack();
      else if (what === 'tab') {
        this.tab = el.dataset.tab as Tab;
        this.capture = null;
        this.render();
        this.body().scrollTop = 0; // a new tab starts at its top
      } else if (what === 'reset') this.update({ ...defaultSettings }, true);
      else if (what === 'chstyle' && isCrosshairStyle(el.dataset.value)) {
        this.update({ crosshairStyle: el.dataset.value }, true);
      } else if (what === 'quality' && isQualitySetting(el.dataset.value)) {
        this.update({ quality: el.dataset.value }, true);
      } else if (what === 'chcolor' && isCrosshairColor(el.dataset.value)) {
        this.update({ crosshairColor: el.dataset.value }, true);
      } else if (what === 'bind') {
        this.capture = { action: el.dataset.action as Action, slot: Number(el.dataset.slot) };
        this.render();
      } else if (what === 'clear') {
        const action = el.dataset.action as Action;
        this.update(
          { bindings: clearKey(this.settings.bindings, action, Number(el.dataset.slot)) },
          true,
        );
      }
    });
    // Capture phase: the game's own key handling must not see a key being bound.
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.capture) return;
        e.preventDefault();
        e.stopPropagation();
        const { action, slot } = this.capture;
        this.capture = null;
        if (e.code !== 'Escape') {
          this.update({ bindings: rebind(this.settings.bindings, action, slot, e.code) }, true);
        } else this.render();
      },
      true,
    );
    // Mouse buttons bind too (middle and the side buttons, v3 M29).
    window.addEventListener(
      'mousedown',
      (e) => {
        const code = mouseCode(e.button);
        if (!this.capture || !code) return;
        e.preventDefault();
        e.stopPropagation();
        const { action, slot } = this.capture;
        this.capture = null;
        this.update({ bindings: rebind(this.settings.bindings, action, slot, code) }, true);
      },
      true,
    );
    // No history jump from a side button while the settings are open.
    window.addEventListener('mouseup', (e) => {
      if (this.visible && mouseCode(e.button)) e.preventDefault();
    });
    this.render();
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  setVisible(on: boolean): void {
    this.root.hidden = !on;
    if (!on) this.capture = null;
  }

  /** Takes over a change made elsewhere (the pause menu's fullscreen button). */
  sync(settings: Settings): void {
    this.settings = settings;
    this.render();
  }

  private update(patch: Partial<Settings>, rerender = false): void {
    this.settings = { ...this.settings, ...patch };
    this.onChange(this.settings);
    if (rerender) this.render();
    else this.refreshValues();
  }

  /** Crosshair tab: a live preview, the shapes and the colors (sliders come below). */
  private crosshairPicker(): string {
    const s = this.settings;
    const styles = CROSSHAIR_STYLES.map(
      ([id, label]) =>
        `<button class="chip${id === s.crosshairStyle ? ' active' : ''}" data-click="chstyle" data-value="${id}">${label}</button>`,
    ).join('');
    const colors = CROSSHAIR_COLORS.map(
      ([id, hex]) =>
        `<button class="color-chip${id === s.crosshairColor ? ' active' : ''}" data-click="chcolor" data-value="${id}" style="background:${hex}" title="${id}"></button>`,
    ).join('');
    return `
      <div class="ch-preview">${CROSSHAIR_MARKUP}</div>
      <div class="set-row"><span class="set-label">Shape</span><span class="chip-row">${styles}</span></div>
      <div class="set-row"><span class="set-label">Color</span><span class="chip-row">${colors}</span></div>`;
  }

  /** Video tab: the graphics preset (applies when the next map loads). */
  private qualityPicker(): string {
    const s = this.settings;
    const chips = (['auto', ...QUALITY_IDS] as const)
      .map(
        (id) =>
          `<button class="chip${id === s.quality ? ' active' : ''}" data-click="quality" data-value="${id}">${QUALITY_LABELS[id]}</button>`,
      )
      .join('');
    return `
      <div class="set-row quality-row"><span class="set-label">Graphics<small>Applies when the next map loads</small></span><span class="chip-row">${chips}</span></div>`;
  }

  private refreshValues(): void {
    for (const [key] of SLIDERS) {
      const out = this.root.querySelector(`[data-value="${key}"]`);
      if (out) out.textContent = format(key, this.settings[key]);
    }
    const preview = this.root.querySelector<HTMLElement>('.ch-preview');
    if (preview) applyCrosshair(preview, this.settings);
  }

  private render(): void {
    // The markup is rebuilt below: without this every chosen chip or key jumps to the top.
    const scrollTop = this.root.querySelector('.set-body')?.scrollTop ?? 0;
    const s = this.settings;
    const tab = this.tab;
    const sliders = SLIDERS.filter((x) => x[5] === tab)
      .map(
        ([key, label, min, max, step]) => `
      <label class="set-row">
        <span class="set-label">${label}</span>
        <input class="set-range" type="range" data-setting="${key}" min="${min}" max="${max}" step="${step}" value="${s[key]}">
        <output class="set-value" data-value="${key}">${format(key, s[key])}</output>
      </label>`,
      )
      .join('');
    const toggles = TOGGLES.filter((x) => x[3] === tab)
      .map(
        ([key, label, hint]) => `
      <label class="set-row set-toggle">
        <span class="set-label">${label}<small>${hint}</small></span>
        <input class="set-switch" type="checkbox" data-setting="${key}" ${s[key] ? 'checked' : ''}>
      </label>`,
      )
      .join('');
    const keys =
      tab !== 'controls'
        ? ''
        : `<h3 class="set-heading">Keys</h3>` +
          ACTIONS.map((action) => {
            const slots = Array.from({ length: MAX_KEYS_PER_ACTION }, (_, slot) => {
              const waiting = this.capture?.action === action && this.capture.slot === slot;
              const code = s.bindings[action][slot];
              const text = waiting ? 'press a key or mouse button…' : code ? keyLabel(code) : '—';
              const clear =
                code && !waiting
                  ? `<span class="key-clear" data-click="clear" data-action="${action}" data-slot="${slot}" title="Remove">×</span>`
                  : '';
              return `<span class="key-slot"><button class="key-button${waiting ? ' waiting' : ''}" data-click="bind" data-action="${action}" data-slot="${slot}">${text}</button>${clear}</span>`;
            }).join('');
            return `<div class="set-row set-keys"><span class="set-label">${ACTION_LABELS[action]}</span>${slots}</div>`;
          }).join('') +
          '<p class="set-note">Shoot: left mouse button · Aim: right mouse button · Pause: Esc. Middle and side mouse buttons can be bound too.</p>';
    const tabs = TABS.map(
      ([id, label]) =>
        `<button class="set-tab${id === tab ? ' active' : ''}" data-click="tab" data-tab="${id}">${label}</button>`,
    ).join('');
    this.root.innerHTML = `
      <div class="menu-panel settings-panel">
        <div class="set-header">
          <div class="menu-heading"><span class="menu-eyebrow">Your setup</span><h2>Settings</h2></div>
          <button class="menu-button primary set-back" data-click="back">Back</button>
        </div>
        <nav class="set-tabs">${tabs}</nav>
        <div class="set-body"><h3 class="set-section-title">${TAB_DETAILS[tab][0]}</h3><p class="set-section-hint">${TAB_DETAILS[tab][1]}</p>${tab === 'crosshair' ? this.crosshairPicker() : ''}${tab === 'video' ? this.qualityPicker() : ''}${sliders}${toggles}${keys}</div>
        <div class="set-footer">
          <button class="menu-link" data-click="reset">Reset all to defaults</button>
          <span class="set-credits">${CREDITS}</span>
        </div>
      </div>`;
    this.body().scrollTop = scrollTop;
    this.refreshValues();
  }

  /** The part that scrolls: tabs and Back stay in view. */
  private body(): HTMLElement {
    return this.root.querySelector('.set-body') as HTMLElement;
  }
}
