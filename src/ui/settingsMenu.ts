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
import { defaultSettings, type Settings } from '../game/settings';
import {
  applyCrosshair,
  CROSSHAIR_COLORS,
  CROSSHAIR_MARKUP,
  CROSSHAIR_STYLES,
  isCrosshairColor,
  isCrosshairStyle,
} from './crosshair';
import {
  isNumberKey,
  isToggleKey,
  QUALITY_HINTS,
  SECTIONS,
  SLIDERS,
  TAB_DETAILS,
  TABS,
  TOGGLES,
  type NumberKey,
  type SectionItem,
  type Tab,
} from './settingsSections';
import { browserLanguage, langChoice, setLangChoice, t } from '../i18n/i18n';

/** Shown at the bottom of the settings (M18). */
const CREDITS = `RECOIL ${VERSION} · ${t('Game by')} Alexandros Gaitanidis`;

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
      else if (what === 'lang') {
        const v = el.dataset.value;
        if ((v === 'auto' || v === 'de' || v === 'en') && v !== langChoice()) {
          setLangChoice(v);
          window.location.reload();
        }
      } else if (what === 'chstyle' && isCrosshairStyle(el.dataset.value)) {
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
        `<button class="chip${id === s.crosshairStyle ? ' active' : ''}" data-click="chstyle" data-value="${id}">${t(label)}</button>`,
    ).join('');
    const colors = CROSSHAIR_COLORS.map(
      ([id, hex]) =>
        `<button class="color-chip${id === s.crosshairColor ? ' active' : ''}" data-click="chcolor" data-value="${id}" style="background:${hex}" title="${id}"></button>`,
    ).join('');
    return `
      <div class="ch-preview">${CROSSHAIR_MARKUP}</div>
      <div class="set-row"><span class="set-label">${t('Shape')}</span><span class="chip-row">${styles}</span></div>
      <div class="set-row"><span class="set-label">${t('Color')}</span><span class="chip-row">${colors}</span></div>`;
  }

  /** Language (2026-11-15): English unless chosen (2026-11-16), browser or one language. */
  private languagePicker(): string {
    const choice = langChoice();
    const auto = t('Automatic ({lang})', {
      lang: browserLanguage() === 'de' ? 'Deutsch' : 'English',
    });
    const chips = (
      [
        ['auto', auto],
        ['de', 'Deutsch'],
        ['en', 'English'],
      ] as const
    )
      .map(
        ([id, label]) =>
          `<button class="chip${id === choice ? ' active' : ''}" data-click="lang" data-value="${id}">${label}</button>`,
      )
      .join('');
    return `<div class="set-row"><span class="set-label">${t('Game language')}<small>${t('The game starts in English. Automatic follows your browser. Changing it reloads the page.')}</small></span><span class="chip-row">${chips}</span></div>`;
  }

  /** Video tab: the graphics preset, each with the kind of PC it suits (next map load). */
  private qualityPicker(): string {
    const s = this.settings;
    const cards = (['auto', ...QUALITY_IDS] as const)
      .map(
        (id) =>
          `<button class="quality-card${id === s.quality ? ' active' : ''}" data-click="quality" data-value="${id}" aria-pressed="${id === s.quality}"><b>${t(QUALITY_LABELS[id])}</b><small>${QUALITY_HINTS[id]}</small></button>`,
      )
      .join('');
    return `
      <div class="quality-pick"><span class="set-label">${t('Graphics preset')}<small>${t('Applies when the next map loads')}</small></span><div class="quality-cards">${cards}</div></div>`;
  }

  /** One entry of a section: a slider, a switch or a picker. */
  private item(item: SectionItem): string {
    const s = this.settings;
    if (item === 'quality') return this.qualityPicker();
    if (item === 'crosshairLook') return this.crosshairPicker();
    if (item === 'language') return this.languagePicker();
    if (isNumberKey(item)) {
      const [label, min, max, step] = SLIDERS[item];
      return `
      <label class="set-row">
        <span class="set-label">${label}</span>
        <input class="set-range" type="range" data-setting="${item}" min="${min}" max="${max}" step="${step}" value="${s[item]}">
        <output class="set-value" data-value="${item}">${format(item, s[item])}</output>
      </label>`;
    }
    if (!isToggleKey(item)) return '';
    const [label, hint] = TOGGLES[item];
    return `
      <label class="set-row set-toggle">
        <span class="set-label">${label}<small>${hint}</small></span>
        <input class="set-switch" type="checkbox" data-setting="${item}" ${s[item] ? 'checked' : ''}>
      </label>`;
  }

  private refreshValues(): void {
    for (const key of Object.keys(SLIDERS) as NumberKey[]) {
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
    const sections = SECTIONS[tab]
      .map(
        ([name, items]) =>
          `<section class="set-group"><h4 class="set-group-title">${name}</h4>${items.map((i) => this.item(i)).join('')}</section>`,
      )
      .join('');
    const keys =
      tab !== 'controls'
        ? ''
        : `<section class="set-group"><h3 class="set-heading set-group-title">${t('Keys')}</h3>` +
          ACTIONS.map((action) => {
            const slots = Array.from({ length: MAX_KEYS_PER_ACTION }, (_, slot) => {
              const waiting = this.capture?.action === action && this.capture.slot === slot;
              const code = s.bindings[action][slot];
              const text = waiting
                ? t('press a key or mouse button…')
                : code
                  ? keyLabel(code)
                  : '—';
              const clear =
                code && !waiting
                  ? `<span class="key-clear" data-click="clear" data-action="${action}" data-slot="${slot}" title="${t('Remove')}">×</span>`
                  : '';
              return `<span class="key-slot"><button class="key-button${waiting ? ' waiting' : ''}" data-click="bind" data-action="${action}" data-slot="${slot}">${text}</button>${clear}</span>`;
            }).join('');
            return `<div class="set-row set-keys"><span class="set-label">${t(ACTION_LABELS[action])}</span>${slots}</div>`;
          }).join('') +
          `<p class="set-note">${t('Shoot: left mouse button · Aim: right mouse button · Pause: Esc. Middle and side mouse buttons can be bound too.')}</p></section>`;
    const tabs = TABS.map(
      ([id, label]) =>
        `<button class="set-tab${id === tab ? ' active' : ''}" data-click="tab" data-tab="${id}">${label}</button>`,
    ).join('');
    this.root.innerHTML = `
      <div class="menu-panel settings-panel">
        <div class="set-header">
          <div class="menu-heading"><span class="menu-eyebrow">${t('Your setup')}</span><h2>${t('Settings')}</h2></div>
          <button class="menu-button primary set-back" data-click="back">${t('Back')}</button>
        </div>
        <nav class="set-tabs">${tabs}</nav>
        <div class="set-body"><h3 class="set-section-title">${TAB_DETAILS[tab][0]}</h3><p class="set-section-hint">${TAB_DETAILS[tab][1]}</p>${sections}${keys}</div>
        <div class="set-footer">
          <button class="menu-link" data-click="reset">${t('Reset all to defaults')}</button>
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
