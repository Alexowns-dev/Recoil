import { expect, test } from '@playwright/test';

const FIRE = 4;
const AIM = 16;
const RELOAD = 32;
/** Weapon select bits: (slot + 1) << 6. */
const PISTOL = 1 << 6;
const SNIPER = 2 << 6;
const SMG = 3 << 6;

test('three guns: switch, SMG spray, sniper scope and reload in a duel (M16)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1&level=duel-1&bot=easy');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await page.evaluate(() => window.__kickflip!.setManual(true));
  await expect(page.locator('.hud-gun-name')).toHaveText('Pistol');

  // SMG: a spray empties rounds and kicks the view up.
  const spray = await page.evaluate(
    ({ smg, fire }) => {
      const h = window.__kickflip!;
      h.step({ yaw: Math.PI / 2, buttons: smg }, 20);
      return h.step({ yaw: Math.PI / 2, buttons: smg | fire }, 30);
    },
    { smg: SMG, fire: FIRE },
  );
  expect(spray.weapon).toBe(2);
  expect(spray.ammo[2]).toBe(24);
  expect(spray.punchPitch).toBeGreaterThan(0.05);
  await expect(page.locator('.hud-gun-name')).toHaveText('SMG');
  await expect(page.locator('.hud-ammo b')).toHaveText('24');
  await page.screenshot({ path: 'artifacts/m16-smg.png' });

  // SMG aimed: open sights, nothing covers the crosshair (M18).
  await page.evaluate(({ smg, aim }) => window.__kickflip!.step({ buttons: smg | aim }, 60), {
    smg: SMG,
    aim: AIM,
  });
  await page.waitForTimeout(150);
  await page.screenshot({ path: 'artifacts/m18-smg-ads.png' });

  // R reloads a part-empty magazine.
  const ammo = page.locator('.hud-ammo');
  const ammoTop = () => ammo.evaluate((el) => el.getBoundingClientRect().top);
  const beforeReload = await ammoTop();
  const reload = await page.evaluate(
    ({ smg, reload }) => window.__kickflip!.step({ buttons: smg | reload }, 2),
    { smg: SMG, reload: RELOAD },
  );
  expect(reload.reloadTicks).toBeGreaterThan(0);
  await expect(page.locator('.hud-reload')).toBeVisible();
  expect(await ammoTop()).toBe(beforeReload);

  // Sniper: fully scoped after 0.15 s, the scope overlay is up.
  const scoped = await page.evaluate(
    ({ sniper, aim }) => {
      const h = window.__kickflip!;
      h.step({ buttons: sniper }, 30);
      return h.step({ buttons: sniper | aim }, 10);
    },
    { sniper: SNIPER, aim: AIM },
  );
  expect(scoped.weapon).toBe(1);
  expect(scoped.adsTicks).toBe(9);
  await expect(page.locator('.hud-reload')).toBeHidden();
  await expect(page.locator('.scope')).toHaveClass(/\bon\b/);
  await page.screenshot({ path: 'artifacts/m16-scope.png' });

  // Pistol, aimed down its sights.
  await page.evaluate(
    ({ pistol, aim }) => {
      const h = window.__kickflip!;
      h.step({ buttons: pistol }, 25);
      h.step({ buttons: pistol | aim }, 12);
    },
    { pistol: PISTOL, aim: AIM },
  );
  await expect(page.locator('.scope')).not.toHaveClass(/\bon\b/);
  await page.waitForTimeout(150);
  await page.screenshot({ path: 'artifacts/m16-pistol-ads.png' });

  // The knife (M22): no rounds, a slash.
  const knife = await page.evaluate(() => {
    const h = window.__kickflip!;
    h.step({ buttons: 4 << 6 }, 20);
    return h.step({ buttons: (4 << 6) | 4 }, 4);
  });
  expect(knife.weapon).toBe(3);
  await expect(page.locator('.hud-gun-name')).toHaveText('Knife');
  await expect(page.locator('.hud-ammo b')).toHaveText('—');
  await page.waitForTimeout(120);
  await page.screenshot({ path: 'artifacts/m22-knife.png' });
  expect(errors).toEqual([]);
});
