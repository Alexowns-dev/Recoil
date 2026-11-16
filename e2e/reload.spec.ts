import { expect, test } from '@playwright/test';

const FIRE = 4;
const RELOAD = 32;
/** Shares of the reload to photograph: tilt, magazine falling, new one coming, seated, rack. */
const PHASES = [0.12, 0.2, 0.3, 0.48, 0.56, 0.62, 0.74, 0.8];
const GUNS = [
  { name: 'pistol', slot: 1 },
  { name: 'sniper', slot: 2 },
  { name: 'smg', slot: 3 },
];

test('reload: the magazine change, phase by phase per gun (reload milestone)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  // A duel counts rounds (the playground has endless ones); health stays topped up.
  await page.goto('/?test=1&level=duel-1&bot=easy');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  // The player stays put (the bot's shots push), health stays full.
  const home = await page.evaluate(() => {
    const h = window.__kickflip!;
    h.setManual(true);
    return h.getPlayer().pos;
  });

  for (const gun of GUNS) {
    const select = gun.slot << 6;
    // Select, fire once, wait out the shot, then reload.
    const total = await page.evaluate(
      ({ select, fire, reload, home }) => {
        const h = window.__kickflip!;
        const hold = { pos: home, vel: { x: 0, y: 0, z: 0 }, hp: 100 };
        h.setPlayer(hold);
        h.step({ buttons: select }, 45);
        h.setPlayer(hold);
        h.step({ buttons: select }, 45);
        h.step({ buttons: select | fire }, 2);
        h.setPlayer(hold);
        h.step({ buttons: select }, 80);
        h.setPlayer(hold);
        return h.step({ buttons: select | reload }, 1).reloadTicks + 1;
      },
      { select, fire: FIRE, reload: RELOAD, home },
    );
    expect(total).toBeGreaterThan(30);
    for (const phase of PHASES) {
      const calls = await page.evaluate(
        ({ select, want, home }) => {
          const h = window.__kickflip!;
          h.setPlayer({ pos: home, vel: { x: 0, y: 0, z: 0 }, hp: 100 });
          const left = h.getPlayer().reloadTicks - want;
          if (left > 0) h.step({ buttons: select }, left);
          return h.drawCalls;
        },
        { select, want: Math.round((1 - phase) * total), home },
      );
      expect(calls).toBeLessThan(100);
      await page.waitForTimeout(120);
      await page.screenshot({
        path: `artifacts/reload-${gun.name}-${Math.round(phase * 100)}.png`,
        clip: { x: 520, y: 240, width: 760, height: 480 },
      });
    }
    // Finish the reload: everything back at rest.
    await page.evaluate((select) => window.__kickflip!.step({ buttons: select }, 160), select);
  }
  expect(errors).toEqual([]);
});
