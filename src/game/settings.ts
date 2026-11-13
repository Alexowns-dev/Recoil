import { cloneBindings, defaultBindings, sanitizeBindings, type Bindings } from '../input/bindings';
import { DEFAULT_SENSITIVITY } from '../input/mouseLook';
import { WeaponId } from '../sim/config';
import { DEFAULT_FOV_H_DEG, MAX_FOV_H_DEG, MIN_FOV_H_DEG } from '../render/fov';
import { isQualitySetting, type QualitySetting } from '../render/quality';
import {
  isCrosshairColor,
  isCrosshairStyle,
  type CrosshairColor,
  type CrosshairStyle,
} from '../ui/crosshair';

/** Player settings (SPEC M6), stored per browser. Not part of the sim config except autoHop. */
export interface Settings {
  /**
   * Format version: 2 (M15) turned auto-hop off by default, once for everyone; 3 (v2 M23)
   * turned dynamic resolution off (it made the picture blurry).
   */
  version: number;
  sensitivity: number;
  /**
   * Per gun on top of `sensitivity` (v3 M30 playtest): 1 = the same. The sniper's applies
   * on top of the zoom scaling, so 1 keeps the scoped feel as before.
   */
  sensPistol: number;
  sensSniper: number;
  sensSmg: number;
  fovDeg: number;
  masterVolume: number;
  sfxVolume: number;
  autoHop: boolean;
  speedLines: boolean;
  speedFov: boolean;
  /** Double-tap forward to sprint (M10). */
  doubleTapSprint: boolean;
  /** View widens a little while sprinting (render only). */
  sprintFov: boolean;
  /** Camera dips on hard landings (render only). */
  landingDip: boolean;
  /** Camera bobs while walking (render only, M11). */
  viewBob: boolean;
  /** Crosshair look (M18). */
  crosshairStyle: CrosshairStyle;
  crosshairColor: CrosshairColor;
  crosshairSize: number;
  crosshairThickness: number;
  crosshairGap: number;
  crosshairOpacity: number;
  crosshairOutline: boolean;
  crosshairDynamic: boolean;
  /** Graphics preset (v2 M23); applies when a map loads. */
  quality: QualitySetting;
  /** Lower the resolution a little when the frame rate drops. */
  dynamicRes: boolean;
  showFps: boolean;
  /** Capturing the mouse also fills the screen. */
  fullscreen: boolean;
  /** Own hits show their damage over the target (v2 M26). */
  damageNumbers: boolean;
  /** Radar top left in duels, Brawl and TDM (v2 M27). */
  minimap: boolean;
  /** Battle Royale: the key tips on the loading screen and the start card (HUD milestone). */
  royaleTips: boolean;
  bindings: Bindings;
}

export const SENSITIVITY_RANGE = [0.1, 10] as const;
export const GUN_SENS_RANGE = [0.2, 3] as const;
export const CROSSHAIR_SIZE_RANGE = [2, 14] as const;
export const CROSSHAIR_THICKNESS_RANGE = [1, 4] as const;
export const CROSSHAIR_GAP_RANGE = [0, 12] as const;
export const CROSSHAIR_OPACITY_RANGE = [0.3, 1] as const;

const SETTINGS_VERSION = 3;

export const defaultSettings: Settings = {
  version: SETTINGS_VERSION,
  sensitivity: DEFAULT_SENSITIVITY,
  sensPistol: 1,
  sensSniper: 1,
  sensSmg: 1,
  fovDeg: DEFAULT_FOV_H_DEG,
  masterVolume: 0.8,
  sfxVolume: 1,
  autoHop: false,
  speedLines: true,
  speedFov: false,
  doubleTapSprint: true,
  sprintFov: true,
  landingDip: true,
  viewBob: false,
  crosshairStyle: 'cross-dot',
  crosshairColor: 'gold',
  crosshairSize: 5,
  crosshairThickness: 1.5,
  crosshairGap: 3,
  crosshairOpacity: 1,
  crosshairOutline: true,
  crosshairDynamic: true,
  quality: 'auto',
  dynamicRes: false,
  showFps: false,
  fullscreen: true,
  damageNumbers: true,
  minimap: true,
  royaleTips: true,
  bindings: defaultBindings,
};

const STORAGE_KEY = 'kickflip.settings.v1';

function num(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** Any stored value -> valid settings; out-of-range numbers are clamped. */
export function sanitizeSettings(raw: unknown): Settings {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const d = defaultSettings;
  // Before version 2 auto-hop defaulted to on and was saved for everyone: reset it once.
  const current = typeof r.version === 'number' && r.version >= 2;
  const v3 = typeof r.version === 'number' && r.version >= 3;
  return {
    version: SETTINGS_VERSION,
    sensitivity: num(r.sensitivity, d.sensitivity, ...SENSITIVITY_RANGE),
    sensPistol: num(r.sensPistol, d.sensPistol, ...GUN_SENS_RANGE),
    sensSniper: num(r.sensSniper, d.sensSniper, ...GUN_SENS_RANGE),
    sensSmg: num(r.sensSmg, d.sensSmg, ...GUN_SENS_RANGE),
    fovDeg: num(r.fovDeg, d.fovDeg, MIN_FOV_H_DEG, MAX_FOV_H_DEG),
    masterVolume: num(r.masterVolume, d.masterVolume, 0, 1),
    sfxVolume: num(r.sfxVolume, d.sfxVolume, 0, 1),
    autoHop: current ? bool(r.autoHop, d.autoHop) : d.autoHop,
    speedLines: bool(r.speedLines, d.speedLines),
    speedFov: bool(r.speedFov, d.speedFov),
    doubleTapSprint: bool(r.doubleTapSprint, d.doubleTapSprint),
    sprintFov: bool(r.sprintFov, d.sprintFov),
    landingDip: bool(r.landingDip, d.landingDip),
    viewBob: bool(r.viewBob, d.viewBob),
    crosshairStyle: isCrosshairStyle(r.crosshairStyle) ? r.crosshairStyle : d.crosshairStyle,
    crosshairColor: isCrosshairColor(r.crosshairColor) ? r.crosshairColor : d.crosshairColor,
    crosshairSize: num(r.crosshairSize, d.crosshairSize, ...CROSSHAIR_SIZE_RANGE),
    crosshairThickness: num(
      r.crosshairThickness,
      d.crosshairThickness,
      ...CROSSHAIR_THICKNESS_RANGE,
    ),
    crosshairGap: num(r.crosshairGap, d.crosshairGap, ...CROSSHAIR_GAP_RANGE),
    crosshairOpacity: num(r.crosshairOpacity, d.crosshairOpacity, ...CROSSHAIR_OPACITY_RANGE),
    crosshairOutline: bool(r.crosshairOutline, d.crosshairOutline),
    crosshairDynamic: bool(r.crosshairDynamic, d.crosshairDynamic),
    quality: isQualitySetting(r.quality) ? r.quality : d.quality,
    dynamicRes: v3 ? bool(r.dynamicRes, d.dynamicRes) : d.dynamicRes,
    showFps: bool(r.showFps, d.showFps),
    fullscreen: bool(r.fullscreen, d.fullscreen),
    damageNumbers: bool(r.damageNumbers, d.damageNumbers),
    minimap: bool(r.minimap, d.minimap),
    royaleTips: bool(r.royaleTips, d.royaleTips),
    bindings: r.bindings === undefined ? cloneBindings(d.bindings) : sanitizeBindings(r.bindings),
  };
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return sanitizeSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return sanitizeSettings(null);
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Storage blocked: settings last for this page only.
  }
}

/** The held gun's sensitivity factor (`WeaponId`; the knife keeps the base). */
export function gunSensitivity(s: Settings, weapon: number): number {
  if (weapon === WeaponId.pistol) return s.sensPistol;
  if (weapon === WeaponId.sniper) return s.sensSniper;
  if (weapon === WeaponId.smg) return s.sensSmg;
  return 1;
}
