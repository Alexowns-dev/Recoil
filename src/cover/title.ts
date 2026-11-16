/** Where the title goes on a cover. */
export type TitleAt = 'left' | 'top' | 'bottom';

/**
 * Draws the finished cover: the 3D frame scaled down (supersampled), a light vignette and,
 * with `text`, the RECOIL wordmark and tagline in the menu's look (system UI font at 900,
 * the gold gradient of `.mm-brand b`, wide tracking, cream tagline).
 */
export function compose(
  src: HTMLCanvasElement,
  w: number,
  h: number,
  text: boolean,
  at: TitleAt,
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const g = out.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, src.width, src.height, 0, 0, w, h);
  // Vignette: the edges a little darker, warm.
  const v = g.createRadialGradient(
    w / 2,
    h / 2,
    Math.min(w, h) * 0.35,
    w / 2,
    h / 2,
    Math.hypot(w, h) * 0.62,
  );
  v.addColorStop(0, 'rgba(20,12,6,0)');
  v.addColorStop(1, 'rgba(20,12,6,0.42)');
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
  if (!text) return out;
  const short = Math.min(w, h);
  const aspect = w / h;
  // Readability: a soft dark band behind the title.
  let band: CanvasGradient;
  if (at === 'left') {
    band = g.createLinearGradient(0, 0, w * 0.62, 0);
    band.addColorStop(0, 'rgba(14,9,5,0.62)');
    band.addColorStop(0.55, 'rgba(14,9,5,0.25)');
    band.addColorStop(1, 'rgba(14,9,5,0)');
  } else if (at === 'top') {
    band = g.createLinearGradient(0, 0, 0, h * 0.5);
    band.addColorStop(0, 'rgba(14,9,5,0.6)');
    band.addColorStop(1, 'rgba(14,9,5,0)');
  } else {
    band = g.createLinearGradient(0, h, 0, h * 0.45);
    band.addColorStop(0, 'rgba(14,9,5,0.7)');
    band.addColorStop(1, 'rgba(14,9,5,0)');
  }
  g.fillStyle = band;
  g.fillRect(0, 0, w, h);
  // Size: the wordmark's height from the shorter side, a little smaller on thin banners.
  const size = Math.round(short * (aspect > 2.6 ? 0.24 : aspect > 1.4 ? 0.15 : 0.13));
  const font = `900 ${size}px system-ui, "Segoe UI", sans-serif`;
  g.font = font;
  g.letterSpacing = `${Math.round(size * 0.16)}px`;
  const word = 'RECOIL';
  const ww = g.measureText(word).width - size * 0.16;
  const tag = 'EVERY SHOT MOVES YOU.';
  const tagSize = Math.round(size * 0.205);
  let x: number;
  let y: number;
  let align: CanvasTextAlign;
  const margin = Math.round(short * (aspect > 2.6 ? 0.12 : 0.08));
  if (at === 'left') {
    align = 'left';
    x = Math.round(w * (aspect > 2.6 ? 0.06 : 0.07));
    y = Math.round(h * 0.5 + size * 0.2);
  } else {
    align = 'center';
    x = w / 2;
    y = at === 'top' ? margin + size * 0.86 : h - margin - tagSize * 1.9;
  }
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  // Shadow and a thin dark edge so the gold reads on bright sky.
  g.save();
  g.shadowColor = 'rgba(10,6,2,0.65)';
  g.shadowBlur = size * 0.22;
  g.shadowOffsetY = size * 0.05;
  g.fillStyle = '#3a2410';
  g.fillText(word, x, y);
  g.restore();
  const left = align === 'left' ? x : x - ww / 2;
  const grad = g.createLinearGradient(0, y - size * 0.74, 0, y + size * 0.02);
  grad.addColorStop(0, '#fff3d0');
  grad.addColorStop(0.6, '#ffc94a');
  grad.addColorStop(1, '#e0a33c');
  g.fillStyle = grad;
  g.fillText(word, x, y);
  // A thin accent line under the wordmark, then the tagline.
  const lineY = y + size * 0.2;
  g.fillStyle = 'rgba(230,188,120,0.9)';
  const lineW = Math.round(size * 0.9);
  const lineX = align === 'left' ? left : x - lineW / 2;
  g.fillRect(lineX, lineY, lineW, Math.max(2, Math.round(size * 0.035)));
  g.font = `600 ${tagSize}px system-ui, "Segoe UI", sans-serif`;
  g.letterSpacing = `${Math.round(tagSize * 0.32)}px`;
  g.fillStyle = '#f4e6cf';
  g.shadowColor = 'rgba(10,6,2,0.7)';
  g.shadowBlur = tagSize * 0.6;
  g.fillText(tag, align === 'left' ? x : x + tagSize * 0.16, lineY + tagSize * 1.75);
  return out;
}
