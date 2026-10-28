import { expect, test, type Page } from '@playwright/test';
import { course1 } from '../src/levels/course1';

const checkpoints = course1.course!.checkpoints.map((cp) => ({
  x: (cp.min.x + cp.max.x) / 2,
  y: cp.min.y,
  z: (cp.min.z + cp.max.z) / 2,
}));

/** Teleports through every checkpoint in order, `ticksBetween` apart. */
async function runCourse(page: Page, ticksBetween: number): Promise<number[]> {
  return page.evaluate(
    ({ points, between }) => {
      const hook = window.__kickflip!;
      const nexts: number[] = [];
      for (const p of points) {
        hook.setPlayer({ pos: p, vel: { x: 0, y: 0, z: 0 } });
        hook.step({ yaw: 0 }, 1);
        nexts.push(hook.getRun()!.next);
        hook.step({ yaw: 0 }, between);
      }
      return nexts;
    },
    { points: checkpoints, between: ticksBetween },
  );
}

test('time trial: checkpoints in order, finish, replay export, ghost', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto('/?test=1&level=course-1');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await page.evaluate(() => {
    window.__kickflip!.setManual(true);
    window.__kickflip!.restart();
  });
  await expect(page.locator('.race-time')).toHaveText('00:00.000');
  await page.screenshot({ path: 'artifacts/m5-start.png' });

  const nexts = await runCourse(page, 120);
  expect(nexts).toEqual(checkpoints.map((_, i) => i + 1));
  const run = await page.evaluate(() => window.__kickflip!.getRun()!);
  expect(run.finished).toBe(true);
  expect(run.elapsedTicks).toBe(121 * (checkpoints.length - 1));
  await expect(page.locator('.race-finish')).toBeVisible();
  await expect(page.locator('.race-finish')).toContainText('NEW BEST');
  await page.screenshot({ path: 'artifacts/m5-finish.png' });

  const replay = await page.evaluate(() => window.__kickflip!.exportReplay()!);
  expect(replay.format).toBe('kickflip-replay');
  expect(replay.levelId).toBe('course-1');
  expect(replay.result.ticks).toBe(run.elapsedTicks);

  // Second run: the first one is now the ghost; show it at the second checkpoint.
  await page.evaluate(() => window.__kickflip!.restart());
  await expect(page.locator('.race-finish')).toBeHidden();
  await page.evaluate(
    ({ start, second }) => {
      const hook = window.__kickflip!;
      hook.setPlayer({ pos: start, vel: { x: 0, y: 0, z: 0 } });
      hook.step({ yaw: 0 }, 1);
      hook.setPlayer({ pos: { ...second, z: second.z + 8 }, vel: { x: 0, y: 0, z: 0 } });
      hook.step({ yaw: 0, pitch: -0.15 }, 125);
    },
    { start: checkpoints[0]!, second: checkpoints[1]! },
  );
  await page.screenshot({ path: 'artifacts/m5-ghost.png' });
  expect(errors).toEqual([]);
});
