/**
 * Load time (v3 M29 playtest: "the page goes white while it loads"): ms from pressing Play
 * in the menu to the first drawn frame of the game, per map, on the first visit (empty
 * browser storage) and on later ones. Needs a running server:
 * `npm run loadtime -- http://localhost:4173` (default: the Vite preview).
 */
import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:4173';
const MAPS = [
  'level=foundry&mode=brawl&bot=hard',
  'level=freighter&mode=tdm&bot=hard',
  'level=course-1',
  'level=duel-1&bot=hard',
];
// Strings, not functions: tsx would wrap a function in helpers the page lacks.
const FIRST_FRAME = `new Promise((resolve) => {
  const poll = () => {
    const mark = performance.getEntriesByName('recoil-first-frame')[0];
    if (mark) resolve(performance.timeOrigin + mark.startTime);
    else setTimeout(poll, 20);
  };
  poll();
})`;

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const rows: string[] = [];
for (const map of MAPS) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  await page.addInitScript(`localStorage.setItem('kickflip.settings.v1', '{"quality":"high"}')`);
  const times: number[] = [];
  for (let visit = 0; visit < 3; visit++) {
    // The menu first, as a player comes from it; Play loads the level's URL.
    await page.goto(`${base}/`);
    await page.evaluate<number>(FIRST_FRAME);
    await page.waitForTimeout(visit === 0 ? 300 : 1500);
    const clicked = await page.evaluate<number>(`Date.now()`);
    await page.evaluate(`window.location.href = '?${map}'`);
    await page.waitForURL(`**/?${map}`);
    const drawn = await page.evaluate<number>(FIRST_FRAME);
    times.push(Math.round(drawn - clicked));
    if (process.env.MARKS) {
      console.log(
        map,
        visit,
        Math.round(drawn - clicked),
        await page.evaluate<string>(
          `performance.getEntriesByType('mark').map((m) => m.name + ' ' + Math.round(m.startTime)).join(', ')`,
        ),
        'origin+',
        await page.evaluate<number>(`Math.round(performance.timeOrigin - ${clicked})`),
      );
    }
  }
  rows.push(
    `${map.padEnd(36)} first ${String(times[0]).padStart(5)} ms   later ${times.slice(1).join(' / ')} ms`,
  );
  await context.close();
}
await browser.close();
console.log(rows.join('\n'));
