import { t } from '../i18n/i18n';
import { MAX_FOV_H_DEG, MIN_FOV_H_DEG } from '../render/fov';
import type { QualitySetting } from '../render/quality';
import {
  CROSSHAIR_GAP_RANGE,
  CROSSHAIR_OPACITY_RANGE,
  CROSSHAIR_SIZE_RANGE,
  CROSSHAIR_THICKNESS_RANGE,
  GUN_SENS_RANGE,
  SENSITIVITY_RANGE,
} from '../game/settings';

/**
 * What the settings screen shows and in which order (2026-11-14: grouped into sections
 * inside each tab). Pure data, the screen itself is settingsMenu.ts.
 */

export type NumberKey =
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
export type ToggleKey =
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

export type Tab = 'controls' | 'crosshair' | 'video' | 'audio';
export const TABS: [Tab, string][] = [
  ['controls', t('Controls')],
  ['crosshair', t('Crosshair')],
  ['video', t('Video')],
  ['audio', t('Audio')],
];
export const TAB_DETAILS: Record<Tab, [string, string]> = {
  controls: [t('Mouse & movement'), t('Fine-tune your aim and choose your key bindings.')],
  crosshair: [t('Your sight, your style'), t('Preview your crosshair as you adjust it.')],
  video: [t('Display & performance'), t('Choose your graphics quality and on-screen feedback.')],
  audio: [t('Sound mix'), t('Balance the game audio to suit your setup.')],
};

/** key, label, min, max, step */
export const SLIDERS: Record<NumberKey, [string, number, number, number]> = {
  sensitivity: [t('Mouse sensitivity'), SENSITIVITY_RANGE[0], SENSITIVITY_RANGE[1], 0.05],
  sensPistol: [t('Pistol sensitivity'), ...GUN_SENS_RANGE, 0.05],
  sensSmg: [t('SMG sensitivity'), ...GUN_SENS_RANGE, 0.05],
  sensSniper: [t('Sniper sensitivity'), ...GUN_SENS_RANGE, 0.05],
  fovDeg: [t('Field of view'), MIN_FOV_H_DEG, MAX_FOV_H_DEG, 1],
  masterVolume: [t('Master volume'), 0, 1, 0.01],
  sfxVolume: [t('Effects volume'), 0, 1, 0.01],
  crosshairSize: [t('Line length'), ...CROSSHAIR_SIZE_RANGE, 0.5],
  crosshairThickness: [t('Thickness'), ...CROSSHAIR_THICKNESS_RANGE, 0.5],
  crosshairGap: [t('Gap'), ...CROSSHAIR_GAP_RANGE, 0.5],
  crosshairOpacity: [t('Opacity'), ...CROSSHAIR_OPACITY_RANGE, 0.05],
};

/** label, hint */
export const TOGGLES: Record<ToggleKey, [string, string]> = {
  fullscreen: [t('Fullscreen'), t('Starting to play fills the screen')],
  doubleTapSprint: [t('Double-tap to sprint'), t('Tap forward twice to sprint')],
  autoHop: [t('Auto-hop'), t('Hold jump to hop again on landing')],
  speedLines: [t('Speed lines'), t('Streaks at the edges at high speed')],
  sprintFov: [t('Sprint view'), t('The view widens a little while sprinting')],
  speedFov: [t('Speed view'), t('The view widens at very high speed')],
  landingDip: [t('Landing dip'), t('The camera dips on hard landings')],
  viewBob: [t('View bob'), t('The camera bobs while walking')],
  crosshairOutline: [t('Outline'), t('A dark edge keeps it visible on bright ground')],
  crosshairDynamic: [t('Dynamic'), t('The lines open while the gun spreads')],
  damageNumbers: [t('Damage numbers'), t('Your hits show their damage over the target')],
  minimap: [t('Minimap'), t('Radar top left: teammates, enemies when they fire')],
  royaleTips: [
    t('Battle Royale tips'),
    t('The keys for healing, shields, map and loot while it loads'),
  ],
  dynamicRes: [t('Dynamic resolution'), t('Renders fewer pixels when the frame rate drops')],
  showFps: [t('Show FPS'), t('Frame rate and frame time in a corner')],
};

/** A section's entries: sliders, switches, or one of the custom pickers. */
export type SectionItem = NumberKey | ToggleKey | 'quality' | 'crosshairLook' | 'language';

/** Each tab's sections, top to bottom (the Controls tab ends with the key bindings). */
export const SECTIONS: Record<Tab, [string, SectionItem[]][]> = {
  controls: [
    [t('Language'), ['language']],
    [t('Aim'), ['sensitivity', 'sensPistol', 'sensSmg', 'sensSniper']],
    [t('Movement'), ['doubleTapSprint', 'autoHop']],
    [t('Hints'), ['royaleTips']],
  ],
  crosshair: [
    [t('Look'), ['crosshairLook']],
    [t('Size'), ['crosshairSize', 'crosshairThickness', 'crosshairGap', 'crosshairOpacity']],
    [t('Behavior'), ['crosshairOutline', 'crosshairDynamic']],
    [t('On-screen info'), ['damageNumbers', 'minimap']],
  ],
  video: [
    [t('Graphics'), ['quality', 'dynamicRes']],
    [t('Display'), ['fullscreen', 'showFps']],
    [
      t('Camera & effects'),
      ['fovDeg', 'sprintFov', 'speedFov', 'landingDip', 'viewBob', 'speedLines'],
    ],
  ],
  audio: [[t('Volume'), ['masterVolume', 'sfxVolume']]],
};

/** One line per graphics preset: the kind of PC it is meant for. */
export const QUALITY_HINTS: Record<QualitySetting, string> = {
  auto: t('Picks a preset for your PC and steps down if it runs slow'),
  low: t('Older laptops and office PCs with built-in graphics'),
  medium: t('Everyday laptops and older graphics cards'),
  high: t('Gaming laptops and PCs with a mid-range graphics card'),
  ultra: t('Strong gaming PCs: the sharpest picture on high-resolution screens'),
};

export function isNumberKey(item: SectionItem): item is NumberKey {
  return item in SLIDERS;
}

export function isToggleKey(item: SectionItem): item is ToggleKey {
  return item in TOGGLES;
}
