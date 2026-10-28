import { TICK_RATE } from '../sim/config';
import type { LevelDef } from '../sim/types';
import { createRenderContext } from '../render/scene';
import { levels } from '../levels';
import { playground } from '../levels/playground';
import { medalFor, RecordStore } from '../game/records';
import { loadSettings, saveSettings } from '../game/settings';
import { formatTicks } from './raceHud';
import { onlineEnabled } from '../net/client/serverUrl';
import { SettingsMenu } from './settingsMenu';
import { activeStyle, STYLE_IDS, type StyleId } from '../render/style';

const STYLE_NAMES: Record<StyleId, string> = {
  classic: 'Classic',
  constructs: 'Constructs',
  league: 'League',
  isles: 'Sky Isles',
};

const NAMES: Record<string, string> = {
  playground: 'Playground',
  'course-1': 'Course 1',
  'duel-1': 'Duel arena',
  'test-room': 'Test room',
};

export function levelName(level: LevelDef): string {
  return NAMES[level.id] ?? level.id;
}

function goTo(levelId: string, bot?: string): void {
  const botPart = bot ? `&bot=${encodeURIComponent(bot)}` : '';
  window.location.href = `?level=${encodeURIComponent(levelId)}${botPart}`;
}

/** Opens an online game; keeps `server`, `lag` and `jitter` from the menu's URL. */
function goOnline(room: string): void {
  const params = new URLSearchParams({ online: room });
  const current = new URLSearchParams(window.location.search);
  for (const key of ['server', 'lag', 'jitter']) {
    const value = current.get(key);
    if (value !== null) params.set(key, value);
  }
  window.location.href = `?${params.toString()}`;
}

function courseLine(level: LevelDef, records: RecordStore): string {
  const best = records.load(level);
  if (!best || !level.course) return '<span class="menu-meta">no time yet</span>';
  const medal = medalFor(best.ticks / TICK_RATE, level.course.medals);
  const badge = medal ? `<span class="medal-badge ${medal}">${medal}</span>` : '';
  return `<span class="menu-meta">best ${formatTicks(best.ticks)}</span>${badge}`;
}

const ONLINE_MENU = `
  <div class="menu-duel online-menu"><span>Online duel vs a friend</span>
    <div class="menu-online-row">
      <button class="menu-button" data-click="create">Create room</button>
      <input class="online-code-input" inputmode="numeric" maxlength="6" placeholder="Code" aria-label="Room code">
      <button class="menu-button" data-click="join">Join</button>
    </div>
    <span class="menu-sub">Online practice vs bot</span>
    <div class="menu-duel-levels">
      <button class="menu-button" data-online="bot-easy">Easy</button>
      <button class="menu-button" data-online="bot-medium">Medium</button>
      <button class="menu-button" data-online="bot-hard">Hard</button>
    </div>
  </div>`;

/** Main menu (SPEC M6): playground, time trials with best times, duels, online, settings. */
export function startMainMenu(root: HTMLElement): void {
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  root.appendChild(canvas);
  const ctx = createRenderContext(canvas, playground);
  ctx.setFog(80, 260);
  window.addEventListener('resize', () => ctx.resize());

  const records = new RecordStore();
  const courses = Object.values(levels).filter((l) => l.course);
  const duels = Object.values(levels).filter((l) => l.duel);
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
        ${duels
          .map(
            (l) => `<div class="menu-duel"><span>Duel vs bot · ${levelName(l)}</span>
              <div class="menu-duel-levels">
                <button class="menu-button" data-level="${l.id}" data-bot="easy">Easy</button>
                <button class="menu-button" data-level="${l.id}" data-bot="medium">Medium</button>
                <button class="menu-button" data-level="${l.id}" data-bot="hard">Hard</button>
              </div></div>`,
          )
          .join('')}
        ${onlineEnabled() ? ONLINE_MENU : ''}
        <div class="menu-duel style-menu"><span>Look (preview, docs/DESIGN.md)</span>
          <div class="menu-duel-levels">
            ${STYLE_IDS.map(
              (id) =>
                `<button class="menu-button${id === activeStyle().id ? ' primary' : ''}" data-style="${id}">${STYLE_NAMES[id]}</button>`,
            ).join('')}
          </div>
        </div>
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
    if (el.dataset.level) goTo(el.dataset.level, el.dataset.bot);
    else if (el.dataset.online) goOnline(el.dataset.online);
    else if (el.dataset.style) window.location.href = `?style=${el.dataset.style}`;
    else if (el.dataset.click === 'create') window.location.href = '?online=create';
    else if (el.dataset.click === 'join') {
      const code = (menu.querySelector('.online-code-input') as HTMLInputElement).value.trim();
      if (/^\d{6}$/.test(code)) goOnline(code);
    } else if (el.dataset.click === 'settings') {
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
