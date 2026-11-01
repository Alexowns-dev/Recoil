import { CanvasTexture, LinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';

/** Small canvas textures for the course's moving parts (v2 M25 playtest), made once. */
function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d') as CanvasRenderingContext2D);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

/**
 * Jump pad face: three chevrons pointing up the texture (+v), white on transparent, with
 * a soft glow. It tiles along v so scrolling it makes the arrows flow in the launch
 * direction.
 */
export function chevronTexture(): CanvasTexture {
  const tex = canvas(128, 128, (g) => {
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const [width, alpha] of [
      [22, 0.18],
      [10, 1],
    ] as const) {
      g.strokeStyle = `rgba(255,255,255,${alpha})`;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(26, 88);
      g.lineTo(64, 48);
      g.lineTo(102, 88);
      g.stroke();
    }
  });
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(1, 2);
  return tex;
}

/** Shooting target face: white rings on dark (tinted by the material color: red, green). */
export function bullseyeTexture(): CanvasTexture {
  return canvas(128, 128, (g) => {
    g.fillStyle = '#3a3a3a';
    g.fillRect(0, 0, 128, 128);
    for (const r of [62, 40, 18]) {
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(64, 64, r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#3a3a3a';
      g.beginPath();
      g.arc(64, 64, r - 9, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(64, 64, 7, 0, Math.PI * 2);
    g.fill();
  });
}

/** Gate field: fine horizontal lines, brighter at the edges (tinted, additive). */
export function fieldTexture(): CanvasTexture {
  const tex = canvas(64, 64, (g) => {
    for (let y = 0; y < 64; y += 4) {
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.fillRect(0, y, 64, 1);
    }
    const edge = g.createLinearGradient(0, 0, 64, 0);
    edge.addColorStop(0, 'rgba(255,255,255,0.5)');
    edge.addColorStop(0.15, 'rgba(255,255,255,0.08)');
    edge.addColorStop(0.85, 'rgba(255,255,255,0.08)');
    edge.addColorStop(1, 'rgba(255,255,255,0.5)');
    g.fillStyle = edge;
    g.fillRect(0, 0, 64, 64);
  });
  tex.wrapT = RepeatWrapping;
  return tex;
}
