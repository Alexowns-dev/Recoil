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
  ['controls', 'Controls'],
  ['crosshair', 'Crosshair'],
  ['video', 'Video'],
  ['audio', 'Audio'],
];
export const TAB_DETAILS: Record<Tab, [string, string]> = {
  controls: ['Mouse & movement', 'Fine-tune your aim and choose your key bindings.'],
  crosshair: ['Your sight, your style', 'Preview your crosshair as you adjust it.'],
  video: ['Display & performance', 'Choose your graphics quality and on-screen feedback.'],
  audio: ['Sound mix', 'Balance the game audio to suit your setup.'],
};

/** key, label, min, max, step */
export const SLIDERS: Record<NumberKey, [string, number, number, number]> = {
  sensitivity: ['Mouse sensitivity', SENSITIVITY_RANGE[0], SENSITIVITY_RANGE[1], 0.05],
  sensPistol: ['Pistol sensitivity', ...GUN_SENS_RANGE, 0.05],
  sensSmg: ['SMG sensitivity', ...GUN_SENS_RANGE, 0.05],
  sensSniper: ['Sniper sensitivity', ...GUN_SENS_RANGE, 0.05],
  fovDeg: ['Field of view', MIN_FOV_H_DEG, MAX_FOV_H_DEG, 1],
  masterVolume: ['Master volume', 0, 1, 0.01],
  sfxVolume: ['Effects volume', 0, 1, 0.01],
  crosshairSize: ['Line length', ...CROSSHAIR_SIZE_RANGE, 0.5],
  crosshairThickness: ['Thickness', ...CROSSHAIR_THICKNESS_RANGE, 0.5],
  crosshairGap: ['Gap', ...CROSSHAIR_GAP_RANGE, 0.5],
  crosshairOpacity: ['Opacity', ...CROSSHAIR_OPACITY_RANGE, 0.05],
};

/** label, hint */
export const TOGGLES: Record<ToggleKey, [string, string]> = {
  fullscreen: ['Fullscreen', 'Starting to play fills the screen'],
  doubleTapSprint: ['Double-tap to sprint', 'Tap forward twice to sprint'],
  autoHop: ['Auto-hop', 'Hold jump to hop again on landing'],
  speedLines: ['Speed lines', 'Streaks at the edges at high speed'],
  sprintFov: ['Sprint view', 'The view widens a little while sprinting'],
  speedFov: ['Speed view', 'The view widens at very high speed'],
  landingDip: ['Landing dip', 'The camera dips on hard landings'],
  viewBob: ['View bob', 'The camera bobs while walking'],
  crosshairOutline: ['Outline', 'A dark edge keeps it visible on bright ground'],
  crosshairDynamic: ['Dynamic', 'The lines open while the gun spreads'],
  damageNumbers: ['Damage numbers', 'Your hits show their damage over the target'],
  minimap: ['Minimap', 'Radar top left: teammates, enemies when they fire'],
  royaleTips: ['Battle Royale tips', 'The keys for healing, shields, map and loot while it loads'],
  dynamicRes: ['Dynamic resolution', 'Renders fewer pixels when the frame rate drops'],
  showFps: ['Show FPS', 'Frame rate and frame time in a corner'],
};

/** A section's entries: sliders, switches, or one of the custom pickers. */
export type SectionItem = NumberKey | ToggleKey | 'quality' | 'crosshairLook';

/** Each tab's sections, top to bottom (the Controls tab ends with the key bindings). */
export const SECTIONS: Record<Tab, [string, SectionItem[]][]> = {
  controls: [
    ['Aim', ['sensitivity', 'sensPistol', 'sensSmg', 'sensSniper']],
    ['Movement', ['doubleTapSprint', 'autoHop']],
    ['Hints', ['royaleTips']],
  ],
  crosshair: [
    ['Look', ['crosshairLook']],
    ['Size', ['crosshairSize', 'crosshairThickness', 'crosshairGap', 'crosshairOpacity']],
    ['Behavior', ['crosshairOutline', 'crosshairDynamic']],
    ['On-screen info', ['damageNumbers', 'minimap']],
  ],
  video: [
    ['Graphics', ['quality', 'dynamicRes']],
    ['Display', ['fullscreen', 'showFps']],
    [
      'Camera & effects',
      ['fovDeg', 'sprintFov', 'speedFov', 'landingDip', 'viewBob', 'speedLines'],
    ],
  ],
  audio: [['Volume', ['masterVolume', 'sfxVolume']]],
};

/** One line per graphics preset: the kind of PC it is meant for. */
export const QUALITY_HINTS: Record<QualitySetting, string> = {
  auto: 'Picks a preset for your PC and steps down if it runs slow',
  low: 'Older laptops and office PCs with built-in graphics',
  medium: 'Everyday laptops and older graphics cards',
  high: 'Gaming laptops and PCs with a mid-range graphics card',
  ultra: 'Strong gaming PCs: the sharpest picture on high-resolution screens',
};

export function isNumberKey(item: SectionItem): item is NumberKey {
  return item in SLIDERS;
}

export function isToggleKey(item: SectionItem): item is ToggleKey {
  return item in TOGGLES;
}
