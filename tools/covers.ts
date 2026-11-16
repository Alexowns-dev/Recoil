/**
 * Website cover pictures (hero banners): renders each `?cover=<id>` shot of the real game in
 * Chrome on the GPU at twice the pixels, scales it down in the page and writes PNG, WebP and
 * JPG, with and without the RECOIL title, to `artifacts/covers/`.
 *
 *   npx tsx tools/covers.ts                 every shot, every size
 *   npx tsx tools/covers.ts kickback duel   only these shots
 *   npx tsx tools/covers.ts --preview       one 1280x720 JPG per shot (quick look)
 *   npx tsx tools/covers.ts --explore "level=duel-2&cam=0,20,40,0,0,0,40" name
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';

const SIZES: readonly [string, number, number][] = [
  ['hero-1920x1080', 1920, 1080],
  ['ultrawide-2560x1080', 2560, 1080],
  ['banner-1920x600', 1920, 600],
  ['og-1200x630', 1200, 630],
  ['square-1080x1080', 1080, 1080],
  ['mobile-1080x1920', 1080, 1920],
];
const OUT = 'artifacts/covers';
const args = process.argv.slice(2);
const preview = args.includes('--preview');
const exploreAt = args.indexOf('--explore');
const wanted = args.filter((a) => !a.startsWith('--'));

// Its own dependency cache: other worktrees may share node_modules.
const server = await createServer({
  server: { port: 5391, strictPort: true },
  cacheDir: 'artifacts/.vite-covers',
  logLevel: 'error',
});
await server.listen();
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'],
});

function save(file: string, dataUrl: string): void {
  writeFileSync(file, Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));
}

async function open(query: string): Promise<import('@playwright/test').Page> {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 2,
  });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning')
      console.error('console:', m.text().slice(0, 300));
  });
  await page.goto(`http://localhost:5391/?${query}`);
  await page.waitForFunction('window.__cover !== undefined', null, { timeout: 240_000 });
  return page;
}

type Shot = { png: string; webp: string; jpg: string };
const capture = (
  page: import('@playwright/test').Page,
  w: number,
  h: number,
  text: boolean,
): Promise<Shot> => page.evaluate(`window.__cover.capture(${w}, ${h}, ${text})`) as Promise<Shot>;

try {
  if (exploreAt >= 0) {
    const query = args[exploreAt + 1] ?? '';
    const name = args[exploreAt + 2] ?? 'explore';
    mkdirSync(join(OUT, 'explore'), { recursive: true });
    const page = await open(`cover=explore&${query}`);
    save(join(OUT, 'explore', `${name}.jpg`), (await capture(page, 1280, 720, false)).jpg);
    console.log(`wrote ${OUT}/explore/${name}.jpg`);
  } else {
    const probe = await open('cover=list&level=duel-1');
    const ids = (await probe.evaluate('window.__cover.shots')) as string[];
    await probe.close();
    for (const id of ids.filter((i) => wanted.length === 0 || wanted.includes(i))) {
      const t0 = Date.now();
      const page = await open(`cover=${id}`);
      if (preview) {
        mkdirSync(join(OUT, 'preview'), { recursive: true });
        save(join(OUT, 'preview', `${id}.jpg`), (await capture(page, 1280, 720, true)).jpg);
      } else {
        const dir = join(OUT, id);
        mkdirSync(dir, { recursive: true });
        for (const [name, w, h] of SIZES) {
          for (const text of [true, false]) {
            const shot = await capture(page, w, h, text);
            const base = join(dir, `${id}-${name}${text ? '' : '-notext'}`);
            save(`${base}.png`, shot.png);
            save(`${base}.webp`, shot.webp);
            save(`${base}.jpg`, shot.jpg);
          }
        }
      }
      await page.close();
      console.log(`${id}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    }
  }
} finally {
  await browser.close();
  await server.close();
}
