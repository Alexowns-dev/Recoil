import { expect, test, type Page } from '@playwright/test';

/** M12 effects: screenshots to look at and the draw-call budget with everything going on. */
async function open(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setManual(true);
    hook.restart();
  });
}

test('effects: landing dust, slide trail, beams; budget with all effects', async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await open(page, '/?test=1&level=playground');

  // Hard landing from 8 m, looking down at the feet.
  await page.evaluate(() => {
    const hook = window.__kickflip!;
    const me = hook.getPlayer();
    hook.setPlayer({ pos: { x: me.pos.x, y: me.pos.y + 8, z: me.pos.z } });
    for (let t = 0; t < 200 && !hook.getPlayer().onGround; t++) hook.step({ pitch: -0.9 }, 1);
  });
  await page.waitForTimeout(120);
  await page.screenshot({ path: 'artifacts/m12-landing.png' });

  // Sprint-slide with real keys in real time, then a look back along the trail.
  await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.restart();
    hook.setManual(false);
    hook.setLook(0, 0);
  });
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(700);
  await page.keyboard.down('KeyC');
  await page.waitForTimeout(350);
  const sliding = await page.evaluate(() => window.__kickflip!.getPlayer().slideTicks > 0);
  await page.evaluate(() => window.__kickflip!.setLook(Math.PI, -0.35));
  await page.waitForTimeout(50);
  await page.screenshot({ path: 'artifacts/m12-slide.png' });
  for (const key of ['KeyC', 'KeyW', 'ShiftLeft']) await page.keyboard.up(key);
  expect(sliding).toBe(true);
  await page.evaluate(() => window.__kickflip!.setManual(true));

  // Shoot the nearest dummy and the floor: beams, sparks, dust; everything at once.
  const calls = await page.evaluate(async () => {
    const hook = window.__kickflip!;
    hook.restart();
    const me = hook.getPlayer();
    let best = 1;
    let bestD = Infinity;
    for (let i = 1; i < 7; i++) {
      const e = hook.getEntity(i);
      const d = Math.hypot(e.pos.x - me.pos.x, e.pos.z - me.pos.z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    const d = hook.getEntity(best);
    const dx = d.pos.x - me.pos.x;
    const dz = d.pos.z - me.pos.z;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.atan2(d.pos.y + 1.2 - (me.pos.y + 1.6), Math.hypot(dx, dz));
    hook.step({ yaw, pitch, buttons: 4 }, 1);
    hook.step({ yaw, pitch }, 21);
    hook.step({ yaw, pitch: -0.5, buttons: 4 }, 1);
    await new Promise((r) => setTimeout(r, 60));
    return hook.drawCalls;
  });
  await page.screenshot({ path: 'artifacts/m12-shot.png' });
  console.log(`draw calls with beams, sparks and dust: ${calls}`);
  expect(calls).toBeLessThan(100);
  expect(errors).toEqual([]);
});
