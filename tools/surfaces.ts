/**
 * `npx tsx tools/surfaces.ts` (dev server running): packs the downloaded PBR texture sets in
 * `assets-src/surfaces/<set>/{diff,nor_gl,arm}.jpg` (Poly Haven, CC0, see
 * public/surfaces/LICENSES.md) into the level shader's two layer formats, one pair of WebP
 * files per distinct set of `SURFACE_THEMES` (pbrSurfaceSets.ts) in `public/surfaces/sets/`:
 * - `<set key>-detail.webp`: R albedo as a modulation around 0.5 (the box's own color stays
 *   the map's palette color), G roughness, B ambient occlusion (the shader's "cavity").
 * - `<set key>-normal.webp`: the tangent-space normal (OpenGL convention).
 * Each layer covers `TEXTURE_METERS` (4 m), so a set that covers 2 m repeats twice. Rows
 * are stored bottom-up (texture V up), so the game copies them without flipping. Runs in
 * Chrome (canvas decoding and WebP encoding), no extra packages.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { allSets, setKey } from '../src/render/pbrSurfaceSets';

// `SURFACE_SIZE=512`: smaller files (the island ground array is drawn at 512 px).
const SIZE = Number(process.env.SURFACE_SIZE ?? 1024);
const SRC = 'assets-src/surfaces';
const OUT = 'public/surfaces/sets';
mkdirSync(OUT, { recursive: true });

const PACK = `async ([diff, nor, arm, repeat, contrast, size]) => {
  const load = async (b64) => {
    const img = new Image();
    img.src = 'data:image/jpeg;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d', { willReadFrequently: true });
    const cell = size / repeat;
    for (let y = 0; y < repeat; y++)
      for (let x = 0; x < repeat; x++) g.drawImage(img, x * cell, y * cell, cell, cell);
    return g.getImageData(0, 0, size, size).data;
  };
  const [d, n, a] = await Promise.all([load(diff), load(nor), load(arm)]);
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const texels = size * size;
  const lum = new Float32Array(texels);
  let mean = 0;
  for (let i = 0; i < texels; i++) {
    const o = i * 4;
    lum[i] = 0.2126 * lin(d[o]) + 0.7152 * lin(d[o + 1]) + 0.0722 * lin(d[o + 2]);
    mean += lum[i];
  }
  mean /= texels;
  const detail = new ImageData(size, size);
  const normal = new ImageData(size, size);
  for (let y = 0; y < size; y++) {
    // Bottom-up rows: row 0 of the output is the image's last row (texture V up).
    const src = (size - 1 - y) * size;
    for (let x = 0; x < size; x++) {
      const i = src + x;
      const o = (y * size + x) * 4;
      const s = i * 4;
      const mod = 0.5 * (1 + contrast * (lum[i] / mean - 1));
      detail.data[o] = Math.max(0, Math.min(255, Math.round(mod * 255)));
      detail.data[o + 1] = a[s + 1];
      detail.data[o + 2] = a[s];
      detail.data[o + 3] = 255;
      normal.data[o] = n[s];
      normal.data[o + 1] = n[s + 1];
      normal.data[o + 2] = n[s + 2];
      normal.data[o + 3] = 255;
    }
  }
  const encode = (img) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    c.getContext('2d').putImageData(img, 0, 0);
    return c.toDataURL('image/webp', 0.92).split(',')[1];
  };
  return { detail: encode(detail), normal: encode(normal), mean };
}`;

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:5173/?sounds=1');
  let total = 0;
  // `-- coast_sand_01-r2-c80 ...`: only these set keys (the others stay as packed).
  const only = process.argv.slice(2);
  for (const set of allSets()) {
    if (only.length > 0 && !only.includes(setKey(set))) continue;
    const dir = `${SRC}/${set.source}`;
    if (!existsSync(`${dir}/diff.jpg`)) throw new Error(`missing ${dir} (download it first)`);
    const files = ['diff', 'nor_gl', 'arm'].map((m) =>
      readFileSync(`${dir}/${m}.jpg`).toString('base64'),
    );
    // A string page function is evaluated as an expression: hand the inputs over first.
    const args = [...files, set.repeat, set.contrast, SIZE];
    await page.evaluate(`window.__packArgs = ${JSON.stringify(args)}`);
    const r = await page.evaluate<{ detail: string; normal: string; mean: number }>(
      `(${PACK})(window.__packArgs)`,
    );
    for (const kind of ['detail', 'normal'] as const) {
      const buf = Buffer.from(r[kind], 'base64');
      total += buf.length;
      writeFileSync(`${OUT}/${setKey(set)}-${kind}.webp`, buf);
    }
    console.log(`${setKey(set).padEnd(34)} mean albedo ${r.mean.toFixed(3)}`);
  }
  console.log(`total ${(total / 1048576).toFixed(2)} MB in ${OUT}`);
} finally {
  await browser.close();
}
