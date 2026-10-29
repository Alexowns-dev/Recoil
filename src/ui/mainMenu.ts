import { TICK_RATE } from '../sim/config';
import type { LevelDef } from '../sim/types';
import { createRenderContext } from '../render/scene';
import { levels } from '../levels';
import { playground } from '../levels/playground';
import { medalFor, RecordStore } from '../game/records';
import { loadSettings, saveSettings } from '../game/settings';
import { formatTicks } from './raceHud';
import { onlineEnabled } from '../net/client/serverUrl';
import { Guide } from './guide';
import { Locker } from './locker';
import { SettingsMenu } from './settingsMenu';

const NAMES: Record<string, string> = {
  playground: 'Playground',
  'course-1': 'Course 1',
  'duel-1': 'Plaza',
  'duel-2': 'Twin Spires',
  'test-room': 'Test room',
  'aim-range': 'Aim training',
};

export function levelName(level: LevelDef): string {
  return NAMES[level.id] ?? level.id;
}

function goTo(levelId: string, bot?: string, aim?: string): void {
  const botPart = bot ? `&bot=${encodeURIComponent(bot)}` : '';
  const aimPart = aim ? `&aim=${encodeURIComponent(aim)}` : '';
  window.location.href = `?level=${encodeURIComponent(levelId)}${botPart}${aimPart}`;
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

const ARENA_KEY = 'kickflip.arena';
/** Set once the guide was opened: until then it carries a "new" badge. */
const GUIDE_SEEN_KEY = 'kickflip.guideSeen';

function guideSeen(): boolean {
  try {
    return localStorage.getItem(GUIDE_SEEN_KEY) === '1';
  } catch {
    return true;
  }
}

const ONLINE_ROW = `
  <div class="menu-row">
    <div class="menu-row-text"><b>Versus a friend</b><small>Private room with a six-digit code</small></div>
    <div class="menu-online">
      <button class="seg-button" data-click="create">Create</button>
      <input class="online-code-input" inputmode="numeric" maxlength="6" placeholder="Code" aria-label="Room code">
      <button class="seg-button" data-click="join">Join</button>
    </div>
  </div>`;

function courseMeta(level: LevelDef, records: RecordStore): string {
  const best = records.load(level);
  if (!best || !level.course) return `${levelName(level)} · no time yet`;
  const medal = medalFor(best.ticks / TICK_RATE, level.course.medals);
  const badge = medal ? ` <span class="medal-badge ${medal}">${medal}</span>` : '';
  return `${levelName(level)} · best ${formatTicks(best.ticks)}${badge}`;
}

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
  // The arena for duels versus a bot: remembered per browser.
  let arena = duels[0]?.id ?? 'duel-1';
  try {
    const saved = localStorage.getItem(ARENA_KEY);
    if (saved && duels.some((l) => l.id === saved)) arena = saved;
  } catch {
    // Storage blocked: the first arena.
  }
  const menu = document.createElement('div');
  menu.className = 'menu-screen main-menu';
  // Duels first: the game is made for 1v1. Practice below, settings as a quiet link.
  menu.innerHTML = `
    <div class="menu-panel main-panel">
      <header class="menu-title">
        <h1>KICKFLIP</h1>
        <p class="menu-tagline">Every shot moves you.</p>
      </header>
      <section class="menu-section">
        <h3>Duel</h3>
        <div class="menu-row">
          <div class="menu-row-text"><b>Versus bot</b>
            <small class="arena-pick">${duels
              .map(
                (l) =>
                  `<button class="chip${l.id === arena ? ' active' : ''}" data-arena="${l.id}">${levelName(l)}</button>`,
              )
              .join('')}</small>
          </div>
          <div class="segmented">
            <button class="seg-button" data-bot="easy">Easy</button>
            <button class="seg-button primary" data-bot="medium">Medium</button>
            <button class="seg-button" data-bot="hard">Hard</button>
            <button class="seg-button insane" data-bot="insane">Insane</button>
          </div>
        </div>
        ${onlineEnabled() ? ONLINE_ROW : ''}
      </section>
      <section class="menu-section">
        <h3>Practice</h3>
        <button class="menu-row link" data-level="${playground.id}">
          <span class="menu-row-text"><b>Playground</b><small>Free movement, recoil jumps, targets</small></span>
          <span class="menu-chevron">›</span>
        </button>
        ${courses
          .map(
            (l) => `<button class="menu-row link" data-level="${l.id}">
              <span class="menu-row-text"><b>Time trial</b><small>${courseMeta(l, records)}</small></span>
              <span class="menu-chevron">›</span>
            </button>`,
          )
          .join('')}
        <div class="menu-row">
          <div class="menu-row-text"><b>Aim training</b><small>30-second warm-up rounds</small></div>
          <div class="segmented">
            <button class="seg-button" data-level="aim-range" data-aim="flick">Flick</button>
            <button class="seg-button" data-level="aim-range" data-aim="tracking">Tracking</button>
          </div>
        </div>
      </section>
      <nav class="menu-links">
        <button class="menu-link" data-click="guide">How to play${guideSeen() ? '' : ' <span class="new-badge">new</span>'}</button>
        <button class="menu-link" data-click="locker">Locker</button>
        <button class="menu-link" data-click="settings">Settings</button>
      </nav>
      <footer class="menu-bottom">
        <span>Mouse &amp; keyboard · Esc pauses</span>
        <span class="menu-version">v1.0</span>
      </footer>
    </div>`;
  root.appendChild(menu);

  const settingsMenu = new SettingsMenu(root, loadSettings(), saveSettings, () => {
    settingsMenu.setVisible(false);
    menu.hidden = false;
  });
  const guide = new Guide(root, () => {
    guide.setVisible(false);
    menu.hidden = false;
  });
  const locker = new Locker(root, () => {
    locker.setVisible(false);
    menu.hidden = false;
  });
  menu.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!el) return;
    if (el.dataset.arena) {
      arena = el.dataset.arena;
      menu.querySelectorAll('[data-arena]').forEach((chip) => {
        chip.classList.toggle('active', (chip as HTMLElement).dataset.arena === arena);
      });
      try {
        localStorage.setItem(ARENA_KEY, arena);
      } catch {
        // Not remembered.
      }
    } else if (el.dataset.bot && !el.dataset.level) goTo(arena, el.dataset.bot);
    else if (el.dataset.level) goTo(el.dataset.level, el.dataset.bot, el.dataset.aim);
    else if (el.dataset.online) goOnline(el.dataset.online);
    else if (el.dataset.click === 'create') goOnline('create');
    else if (el.dataset.click === 'join') {
      const code = (menu.querySelector('.online-code-input') as HTMLInputElement).value.trim();
      if (/^\d{6}$/.test(code)) goOnline(code);
    } else if (el.dataset.click === 'settings') {
      menu.hidden = true;
      settingsMenu.setVisible(true);
    } else if (el.dataset.click === 'guide') {
      menu.hidden = true;
      guide.setVisible(true);
      el.querySelector('.new-badge')?.remove();
      try {
        localStorage.setItem(GUIDE_SEEN_KEY, '1');
      } catch {
        // Badge comes back next time.
      }
    } else if (el.dataset.click === 'locker') {
      menu.hidden = true;
      locker.setVisible(true);
    }
  });

  // Slow orbit around the arena behind the menu.
  const { camera, renderer, scene } = ctx;
  const start = performance.now();
  const frame = (now: number): void => {
    const a = ((now - start) / 1000) * 0.06;
    camera.position.set(Math.sin(a) * 62, 26, Math.cos(a) * 62);
    camera.lookAt(0, 2, 0);
    ctx.updateScenery(now / 1000);
    renderer.clear();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
