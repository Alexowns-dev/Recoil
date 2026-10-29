/** Crosshair shapes (M18): lines around the center open with the gun's spread. */
export const CROSSHAIR_STYLES = [
  ['cross-dot', 'Cross + dot'],
  ['cross', 'Cross'],
  ['t', 'T'],
  ['circle', 'Circle'],
  ['dot', 'Dot'],
] as const;
export type CrosshairStyle = (typeof CROSSHAIR_STYLES)[number][0];

export const CROSSHAIR_COLORS = [
  ['gold', '#ffc94a'],
  ['white', '#ffffff'],
  ['green', '#5dff7a'],
  ['cyan', '#4de8ff'],
  ['pink', '#ff4fd8'],
  ['red', '#ff4a4a'],
] as const;
export type CrosshairColor = (typeof CROSSHAIR_COLORS)[number][0];

export interface CrosshairLook {
  crosshairStyle: CrosshairStyle;
  crosshairColor: CrosshairColor;
  /** px: line length (and the dot's size grows a little with the thickness). */
  crosshairSize: number;
  /** px: line thickness. */
  crosshairThickness: number;
}

export function isCrosshairStyle(v: unknown): v is CrosshairStyle {
  return CROSSHAIR_STYLES.some(([id]) => id === v);
}

export function isCrosshairColor(v: unknown): v is CrosshairColor {
  return CROSSHAIR_COLORS.some(([id]) => id === v);
}

/** Applies a crosshair look to an element holding `.crosshair` and `.spread` (HUD, preview). */
export function applyCrosshair(el: HTMLElement, look: CrosshairLook): void {
  const color = CROSSHAIR_COLORS.find(([id]) => id === look.crosshairColor)?.[1] ?? '#ffffff';
  el.dataset.crosshair = look.crosshairStyle;
  el.style.setProperty('--ch-color', color);
  el.style.setProperty('--ch-len', `${look.crosshairSize}px`);
  el.style.setProperty('--ch-thick', `${look.crosshairThickness}px`);
  el.style.setProperty('--ch-dot', `${Math.max(2, look.crosshairThickness + 1.5)}px`);
}

/** Markup of a crosshair (dot + four spread lines), for previews. */
export const CROSSHAIR_MARKUP =
  '<div class="crosshair"></div><div class="spread"><i class="t"></i><i class="r"></i><i class="b"></i><i class="l"></i></div>';
