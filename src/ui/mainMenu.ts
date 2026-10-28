import { TICK_RATE } from '../sim/config';
import type { LevelDef } from '../sim/types';
import { createRenderContext } from '../render/scene';
import { levels } from '../levels';
import { playground } from '../levels/playground';
import { medalFor, RecordStore } from '../game/records';
import { loadSettings, saveSettings } from '../game/settings';
import { formatTicks } from './raceHud';
import { SettingsMenu } from './settingsMenu';

const NAMES: Record<string, string> = {
  playground: 'Playground',
  'course-1': 'Course 1',
  'duel-1': 'Duel arena',
  'test-room': 'Test room',
};

export function levelName(level: LevelDef): string {
  return NAMES[level.id] ?? level.id;
}

function goTo(levelId: string): void {
  window.location.href = `?level=${encodeURIComponent(levelId)}`;
}

function courseLine(level: LevelDef, records: RecordStore): string {
  const best = records.load(level);
  if (!best || !level.course) return '<span class="menu-meta">no time yet</span>';
  const medal = medalFor(best.ticks / TICK_RATE, level.course.medals);
  const badge = medal ? `<span class="medal-badge ${medal}">${medal}</span>` : '';
  return `<span class="menu-meta">best ${formatTicks(best.ticks)}</span>${badge}`;
}

/** Main menu (SPEC M6): playground, time trials with best times, settings. */
export function startMainMenu(root: HTMLElement): void {
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  root.appendChild(canvas);
  const ctx = createRenderContext(canvas, playground);
  ctx.setFog(80, 260);
  window.addEventListener('resize', () => ctx.resize());

  const records = new RecordStore();
  const courses = Object.values(levels).filter((l) => l.course);
  const menu = document.createElement('div');
  menu.className = 'menu-screen main-menu';
  menu.innerHTML = `
    <div class="menu-panel">
      <h1>KICKFLIP</h1>
      <p class="menu-tagline">Every shot moves you.</p>
      <div class="menu-list">
        <button class="menu-button primary" data-level="${playground.id}">Playground</button>
        ${courses
          .map(
            (l) => `<button class="menu-button course" data-level="${l.id}">
              <span>Time trial: ${levelName(l)}</span>${courseLine(l, records)}</button>`,
          )
          .join('')}
        <button class="menu-button" data-click="settings">Settings</button>
      </div>
      <p class="menu-footer">Mouse and keyboard. Click into the game to capture the mouse, Esc to pause.</p>
    </div>`;
  root.appendChild(menu);

  const settingsMenu = new SettingsMenu(root, loadSettings(), saveSettings, () => {
    settingsMenu.setVisible(false);
    menu.hidden = false;
  });
  menu.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!el) return;
    if (el.dataset.level) goTo(el.dataset.level);
    else if (el.dataset.click === 'settings') {
      menu.hidden = true;
      settingsMenu.setVisible(true);
    }
  });

  // Slow orbit around the arena behind the menu.
  const { camera, renderer, scene } = ctx;
  const start = performance.now();
  const frame = (now: number): void => {
    const a = ((now - start) / 1000) * 0.06;
    camera.position.set(Math.sin(a) * 62, 26, Math.cos(a) * 62);
    camera.lookAt(0, 2, 0);
    renderer.clear();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
