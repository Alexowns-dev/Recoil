import { expect, test } from '@playwright/test';

for (const size of [
  { width: 1280, height: 720 },
  { width: 960, height: 540 },
]) {
  for (const mode of ['duel', 'brawl', 'tdm']) {
    test(`${mode}: score, streak and banner do not overlap at ${size.width}`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto('/?sounds=1');
      await expect(page.locator('.sound-test')).toBeVisible();
      await expect(page.locator('#boot')).toHaveCount(0);
      // Exercise the actual HUD components with a fixed multi-kill, without bot timing.
      await page.evaluate(`(async () => {
        const { Hud } = await import('/src/ui/hud.ts');
        const { BrawlHud } = await import('/src/ui/brawlHud.ts');
        const { TdmHud } = await import('/src/ui/tdmHud.ts');
        const { DuelHud } = await import('/src/ui/duelHud.ts');
        const root = document.querySelector('#app'); root.replaceChildren();
        root.className = 'duel-mode'; root.style.background='#202a35';
        const hud = new Hud(root); hud.setStreak(0.7, 3);
        const names = { name: e => 'Fighter ' + e, color: () => '#fff' };
        if ('${mode}' === 'duel') new DuelHud(root, 'BOT').update([3,2], 1800, true);
        else {
          const scores = Array.from({length: 8}, (_, e) => ({entity:e,kills:3,deaths:1,assists:0,team:e<4?0:1}));
          const board = '${mode}' === 'brawl' ? new BrawlHud(root,names,20) : new TdmHud(root,names,50);
          if ('${mode}' === 'brawl') board.update(scores,1800,true);
          else board.update([12,9],scores,1,1800,true);
          for (let i=1;i<=3;i++) board.onScore(0,i,'kill','Pistol',false);
        }
      })()`);
      const streak = page.locator('.streak-bar');
      await expect(streak).toBeVisible();
      const bar = (await streak.boundingBox())!;
      const top = page.locator('.brawl-top, .tdm-top, .duel-clock');
      const score = (await top.boundingBox())!;
      expect(bar.y - (score.y + score.height)).toBeGreaterThanOrEqual(8);
      if (mode === 'duel') {
        const points = (await page.locator('.duel-score').boundingBox())!;
        expect(score.y - (points.y + points.height)).toBeGreaterThanOrEqual(3);
      }
      if (mode !== 'duel') {
        const banner = page.locator('.brawl-banner');
        await expect(banner).toContainText('Triple kill');
        const message = (await banner.boundingBox())!;
        expect(message.y - (bar.y + bar.height)).toBeGreaterThanOrEqual(8);
      }
      await page.waitForTimeout(250); // capture the banner after its entrance
      await page.screenshot({ path: `artifacts/hud-${mode}-${size.width}.png` });
    });
  }
}

test('death state survives pause and settings without drawing over either menu', async ({
  page,
}) => {
  await page.goto('/?sounds=1');
  await expect(page.locator('.sound-test')).toBeVisible();
  await expect(page.locator('#boot')).toHaveCount(0);
  await page.evaluate(`(async () => {
    const { DeathScreen } = await import('/src/ui/deathScreen.ts');
    const { PauseMenu } = await import('/src/ui/pauseMenu.ts');
    const root = document.querySelector('#app'); root.replaceChildren(); root.className='duel-mode';
    const death = new DeathScreen(root); death.update(false,null,true);
    const pause = new PauseMenu(root,'Arena',{
      resume:()=>pause.setVisible(false),restart:()=>{},guide:()=>{},tuning:()=>{},mainMenu:()=>{},
      settings:()=>{pause.setPanelVisible(false);const el=document.createElement('div');
        el.className='menu-screen settings-menu';el.textContent='Settings';root.appendChild(el);}
    });
    pause.setVisible(false);
    document.addEventListener('keydown', e=>{if(e.code==='Escape')pause.setVisible(true);});
  })()`);
  await expect(page.locator('.death-screen')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.death-screen')).toBeHidden();
  await expect(page.locator('.pause-panel')).toBeVisible();
  await page.locator('[data-click="resume"]').click();
  await expect(page.locator('.death-screen')).toBeVisible();
  await expect(page.locator('.death-screen')).toHaveClass(/dead/);
  await page.keyboard.press('Escape');
  await page.locator('[data-click="settings"]').click();
  await expect(page.locator('.death-screen')).toBeHidden();
  await expect(page.locator('.settings-menu')).toBeVisible();
});
