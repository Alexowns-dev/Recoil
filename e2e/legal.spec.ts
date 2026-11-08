import { expect, test, type Locator } from '@playwright/test';

const HREFS = [
  'https://alexgaitanidis.de/impressum.html',
  'https://alexgaitanidis.de/datenschutz.html#recoil',
];

async function expectLinks(nav: Locator): Promise<void> {
  const links = nav.locator('a');
  await expect(links).toHaveCount(2);
  await expect(links.nth(0)).toHaveText('Impressum');
  await expect(links.nth(1)).toHaveText('Datenschutz');
  for (const [i, href] of HREFS.entries()) {
    await expect(links.nth(i)).toHaveAttribute('href', href);
    await expect(links.nth(i)).toHaveAttribute('target', '_blank');
    await expect(links.nth(i)).toHaveAttribute('rel', 'noopener');
  }
}

test('imprint and privacy links stay visible in the main menu and the pause menu', async ({
  page,
}) => {
  for (const [width, height] of [
    [1280, 720],
    [960, 540],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 15_000 });
    const nav = page.locator('.main-menu .mm-legal');
    await expectLinks(nav);
    // Visible without scrolling, and clear of the Play button.
    const box = await nav.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(height);
    const play = await page.locator('.play-button').boundingBox();
    if (play) expect(play.y + play.height <= box!.y || play.y >= box!.y + box!.height).toBe(true);
    await page.screenshot({ path: `artifacts/legal-menu-${width}.png` });
  }

  // A click opens a new tab and leaves the menu as it was.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  const popupPromise = page.waitForEvent('popup');
  await page.locator('.main-menu .mm-legal a').first().click();
  const popup = await popupPromise;
  expect(popup.url()).toContain('alexgaitanidis.de/impressum');
  await popup.close();
  await expect(page.locator('.main-menu')).toBeVisible();

  await page.goto('/?level=playground');
  await expect(page.locator('.pause-overlay')).toBeVisible({ timeout: 15_000 });
  await expectLinks(page.locator('.pause-overlay .pause-legal'));
  await page.screenshot({ path: 'artifacts/legal-pause.png' });
});
