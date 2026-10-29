import { expect, test, type Page } from '@playwright/test';

const JUMP = 1;

async function startManual(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1&level=test-room');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await page.evaluate(() => {
    window.__kickflip?.setManual(true);
    window.__kickflip?.restart();
  });
  return errors;
}

test('walks forward and jumps through the real browser build', async ({ page }) => {
  const errors = await startManual(page);

  const start = await page.evaluate(() => window.__kickflip!.step({}, 5));
  expect(start.onGround).toBe(true);

  // yaw 0 looks along -Z: one second of W must move ~-Z at walking speed (6.2 m/s).
  const walked = await page.evaluate(() => window.__kickflip!.step({ moveZ: 1, yaw: 0 }, 60));
  expect(walked.pos.z).toBeLessThan(start.pos.z - 5);
  expect(walked.horizontalSpeed).toBeCloseTo(6.2, 6);
  expect(walked.onGround).toBe(true);

  const air = await page.evaluate((jump) => {
    const hook = window.__kickflip!;
    hook.step({ moveZ: 1, yaw: 0, buttons: jump }, 1);
    return hook.step({ moveZ: 1, yaw: 0 }, 15);
  }, JUMP);
  expect(air.onGround).toBe(false);
  expect(air.pos.y).toBeGreaterThan(0.8);

  // Look down a bit so the velocity arrow at the feet is in view for the screenshot.
  await page.evaluate(() => {
    window.__kickflip!.setDebugVisible(true);
    window.__kickflip!.step({ yaw: 0, pitch: -0.5 }, 1);
  });
  await page.waitForTimeout(250); // debug text refreshes every 100 ms
  await page.screenshot({ path: 'artifacts/m1-debug.png' });

  const restarted = await page.evaluate(() => {
    window.__kickflip!.restart();
    return window.__kickflip!.getPlayer();
  });
  expect(restarted.tick).toBe(0);
  expect(restarted.pos).toEqual({ x: 0, y: 0, z: 8 });

  expect(errors).toEqual([]);
});

test('pause menu shows the tuning panel', async ({ page }) => {
  await page.goto('/?level=test-room');
  await expect(page.locator('.pause-overlay')).toBeVisible();
  await expect(page.locator('.lil-gui.lil-root')).toBeHidden();
  await page.getByRole('button', { name: 'Tuning (developer)' }).click();
  await expect(page.locator('.lil-gui.lil-root')).toBeVisible();
  await page.screenshot({ path: 'artifacts/m1-pause-tuning.png' });
});

test('slides under the low bar and climbs the wall-kick shaft', async ({ page }) => {
  const errors = await startManual(page);
  const CROUCH = 2;

  // Low bar spans x -14..-8, z 2..6, underside at 1.2 m. Approach along -Z at 10 m/s.
  const standing = await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setPlayer({ pos: { x: -11, y: 0, z: 10 }, vel: { x: 0, y: 0, z: -10 } });
    return hook.step({ yaw: 0, moveZ: 1 }, 60);
  });
  expect(standing.pos.z).toBeGreaterThan(6); // blocked by the bar

  const slid = await page.evaluate((crouch) => {
    const hook = window.__kickflip!;
    hook.restart();
    hook.setPlayer({ pos: { x: -11, y: 0, z: 10 }, vel: { x: 0, y: 0, z: -10 } });
    hook.step({ yaw: 0, buttons: crouch }, 2);
    const during = hook.getPlayer();
    const after = hook.step({ yaw: 0, moveZ: 1, buttons: crouch }, 90);
    return { during, after };
  }, CROUCH);
  expect(slid.during.slideTicks).toBeGreaterThan(0);
  expect(slid.after.pos.z).toBeLessThan(2); // passed under the bar

  // Shaft walls: inner faces at x 12.5 and 15, z -16..-8. Kick on every contact.
  const climb = await page.evaluate((jump) => {
    const hook = window.__kickflip!;
    hook.restart();
    hook.setPlayer({ pos: { x: 13.75, y: 0, z: -12 }, vel: { x: 3, y: 0, z: 0 } });
    hook.step({ yaw: Math.PI / 2, buttons: jump }, 1);
    let maxY = 0;
    for (let t = 0; t < 240; t++) {
      const p = hook.step({ yaw: Math.PI / 2, buttons: t % 2 === 0 ? jump : 0 }, 1);
      maxY = Math.max(maxY, p.pos.y);
    }
    return maxY;
  }, JUMP);
  expect(climb).toBeGreaterThan(5);

  await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setDebugVisible(true);
    hook.setPlayer({ pos: { x: 13.75, y: 4, z: -4 }, vel: { x: 0, y: 0, z: 0 } });
    hook.step({ yaw: 0, pitch: 0.3 }, 1);
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'artifacts/m2-shaft.png' });

  expect(errors).toEqual([]);
});

test('shoots a dummy and rides the recoil upward', async ({ page }) => {
  const errors = await startManual(page);
  const FIRE = 4;

  // Dummy 1 (entity 1) stands at (0, 0, -5); the player spawns at z 8 looking along -Z.
  const hit = await page.evaluate((fire) => {
    const hook = window.__kickflip!;
    const before = hook.getEntity(1);
    const player = hook.step({ yaw: 0, pitch: 0, buttons: fire }, 1);
    hook.step({ yaw: 0, pitch: 0 }, 1);
    return { before, after: hook.getEntity(1), player };
  }, FIRE);
  expect(hit.after.vel.z).toBeCloseTo(-6, 6); // weapon.impactImpulse
  expect(hit.after.onGround).toBe(false);
  expect(hit.player.charges).toBe(2); // horizontal shot on the ground refills at once
  await page.screenshot({ path: 'artifacts/m3-shot.png' });

  const drawCalls = await page.evaluate(() => window.__kickflip!.drawCalls);
  test.info().annotations.push({ type: 'draw calls after a shot', description: String(drawCalls) });
  console.log(`draw calls after a shot: ${drawCalls}`);
  expect(drawCalls).toBeLessThan(100);

  const height = await page.evaluate(
    ({ fire, jump }) => {
      const hook = window.__kickflip!;
      hook.restart();
      hook.step({ yaw: 0, pitch: -1.6, buttons: jump | fire }, 1);
      let maxY = 0;
      for (let t = 0; t < 60; t++)
        maxY = Math.max(maxY, hook.step({ yaw: 0, pitch: -1.6 }, 1).pos.y);
      return maxY;
    },
    { fire: FIRE, jump: JUMP },
  );
  expect(height).toBeGreaterThan(5.8);

  expect(errors).toEqual([]);
});

test('a dummy shot off the arena edge counts as a ring-out', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await expect(page.locator('.hud-ringouts')).toBeVisible();

  // Dummy 1 stands at (-20, 0, 9.5), 1.5 m from the north edge of the south floor.
  const result = await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setManual(true);
    hook.restart();
    hook.setPlayer({ pos: { x: -20, y: 0, z: 11 }, vel: { x: 0, y: 0, z: 0 } }); // in front of the slide beam
    hook.step({ yaw: 0, pitch: 0 }, 2);
    hook.step({ yaw: 0, pitch: 0, buttons: 4 }, 1);
    let ticks = 0;
    while (hook.getRingOuts() === 0 && ticks < 300) {
      hook.step({ yaw: 0, pitch: 0 }, 1);
      ticks++;
    }
    return { ringOuts: hook.getRingOuts(), ticks };
  });
  expect(result.ringOuts).toBe(1);
  await expect(page.locator('.hud-ringouts-value')).toHaveText('1');
  await page.screenshot({ path: 'artifacts/m4-ringout.png' });
  expect(errors).toEqual([]);
});

test('real keys: W walks, double-tap W and Shift+W sprint (M10)', async ({ page }) => {
  await page.goto('/?test=1&level=playground');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  const speedAfter = async (keys: () => Promise<void>): Promise<number> => {
    await page.evaluate(() => window.__kickflip!.restart());
    await page.waitForTimeout(100);
    await keys();
    // The top speed within 1.2 s: well past the 0.33 s to sprint speed even under load,
    // and a run can end at a box on the way (then the speed drops to 0).
    const speed = await page.evaluate(async () => {
      let top = 0;
      for (const end = performance.now() + 1200; performance.now() < end;) {
        top = Math.max(top, window.__kickflip!.getPlayer().horizontalSpeed);
        await new Promise((r) => setTimeout(r, 20));
      }
      return top;
    });
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    return speed;
  };
  const walk = await speedAfter(() => page.keyboard.down('KeyW'));
  const doubleTap = await speedAfter(async () => {
    await page.keyboard.press('KeyW');
    await page.keyboard.down('KeyW');
  });
  const shift = await speedAfter(async () => {
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
  });
  expect(walk).toBeCloseTo(6.2, 1);
  expect(doubleTap).toBeCloseTo(8.5, 1);
  expect(shift).toBeCloseTo(8.5, 1);
});

test('wall-kick arrows light up next to a wall in the air (M14)', async ({ page }) => {
  await page.goto('/?test=1&level=test-room');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  const kick = page.locator('.kick-ready');
  await page.evaluate(() => {
    const h = window.__kickflip!;
    h.setManual(true);
    h.setPlayer({ pos: { x: 7.3, y: 2, z: 6 }, vel: { x: 0, y: 0, z: 0 } });
    h.step({ yaw: -Math.PI / 2 }, 1);
  });
  await expect(kick).toHaveClass(/\bon\b/);
  await page.screenshot({
    path: 'artifacts/m14-kick-ready.png',
    clip: { x: 540, y: 260, width: 200, height: 200 },
  });
  await page.evaluate(() => {
    const h = window.__kickflip!;
    h.restart(); // on the ground in the open
    h.step({}, 2);
  });
  await expect(kick).not.toHaveClass(/\bon\b/);
});
