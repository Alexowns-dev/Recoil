import {
  ACTION_LABELS,
  ACTIONS,
  clearKey,
  keyLabel,
  MAX_KEYS_PER_ACTION,
  rebind,
  type Action,
} from '../input/bindings';
import { MAX_FOV_H_DEG, MIN_FOV_H_DEG } from '../render/fov';
import { defaultSettings, SENSITIVITY_RANGE, type Settings } from '../game/settings';

type NumberKey = 'sensitivity' | 'fovDeg' | 'masterVolume' | 'sfxVolume';
type ToggleKey =
  | 'autoHop'
  | 'doubleTapSprint'
  | 'speedLines'
  | 'speedFov'
  | 'sprintFov'
  | 'landingDip'
  | 'viewBob';

const SLIDERS: [NumberKey, string, number, number, number][] = [
  ['sensitivity', 'Mouse sensitivity', SENSITIVITY_RANGE[0], SENSITIVITY_RANGE[1], 0.05],
  ['fovDeg', 'Field of view (horizontal)', MIN_FOV_H_DEG, MAX_FOV_H_DEG, 1],
  ['masterVolume', 'Master volume', 0, 1, 0.01],
  ['sfxVolume', 'Effects volume', 0, 1, 0.01],
];
const TOGGLES: [ToggleKey, string][] = [
  ['autoHop', 'Auto-hop (hold jump to hop on landing)'],
  ['doubleTapSprint', 'Double-tap forward to sprint'],
  ['speedLines', 'Speed lines'],
  ['speedFov', 'Wider view at high speed'],
  ['sprintFov', 'Slightly wider view while sprinting'],
  ['landingDip', 'Camera dip on hard landings'],
  ['viewBob', 'View bob while walking'],
];

function format(key: NumberKey, v: number): string {
  if (key === 'fovDeg') return `${v.toFixed(0)}°`;
  if (key === 'sensitivity') return v.toFixed(2);
  return `${Math.round(v * 100)}%`;
}

/**
 * Settings screen used by the main menu and the pause menu. Every change is applied
 * and saved at once through `onChange`.
 */
export class SettingsMenu {
  private readonly root: HTMLDivElement;
  private capture: { action: Action; slot: number } | null = null;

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
      else if (what === 'reset') this.update({ ...defaultSettings }, true);
      else if (what === 'bind') {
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
    this.render();
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  setVisible(on: boolean): void {
    this.root.hidden = !on;
    if (!on) this.capture = null;
  }

  private update(patch: Partial<Settings>, rerender = false): void {
    this.settings = { ...this.settings, ...patch };
    this.onChange(this.settings);
    if (rerender) this.render();
    else this.refreshValues();
  }

  private refreshValues(): void {
    for (const [key] of SLIDERS) {
      const out = this.root.querySelector(`[data-value="${key}"]`);
      if (out) out.textContent = format(key, this.settings[key]);
    }
  }

  private render(): void {
    const s = this.settings;
    const sliders = SLIDERS.map(
      ([key, label, min, max, step]) => `
      <label class="settings-row">
        <span>${label}</span>
        <input type="range" data-setting="${key}" min="${min}" max="${max}" step="${step}" value="${s[key]}">
        <output data-value="${key}">${format(key, s[key])}</output>
      </label>`,
    ).join('');
    const toggles = TOGGLES.map(
      ([key, label]) => `
      <label class="settings-row toggle">
        <input type="checkbox" data-setting="${key}" ${s[key] ? 'checked' : ''}>
        <span>${label}</span>
      </label>`,
    ).join('');
    const keys = ACTIONS.map((action) => {
      const slots = Array.from({ length: MAX_KEYS_PER_ACTION }, (_, slot) => {
        const waiting = this.capture?.action === action && this.capture.slot === slot;
        const code = s.bindings[action][slot];
        const text = waiting ? 'press a key…' : code ? keyLabel(code) : '—';
        const clear =
          code && !waiting
            ? `<span class="key-clear" data-click="clear" data-action="${action}" data-slot="${slot}">×</span>`
            : '';
        return `<span class="key-slot"><button class="key-button${waiting ? ' waiting' : ''}" data-click="bind" data-action="${action}" data-slot="${slot}">${text}</button>${clear}</span>`;
      }).join('');
      return `<div class="settings-row keys"><span>${ACTION_LABELS[action]}</span>${slots}</div>`;
    }).join('');
    this.root.innerHTML = `
      <div class="menu-panel wide">
        <h2>Settings</h2>
        <div class="settings-grid">
          <section><h3>View &amp; sound</h3>${sliders}</section>
          <section><h3>Gameplay &amp; effects</h3>${toggles}
            <p class="settings-note">Shoot: left mouse button. Esc: pause.</p></section>
          <section class="span"><h3>Keys</h3>${keys}</section>
        </div>
        <div class="menu-actions">
          <button class="menu-button" data-click="reset">Reset to defaults</button>
          <button class="menu-button primary" data-click="back">Back</button>
        </div>
      </div>`;
  }
}
