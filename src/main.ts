import './style.css';
import { startApp } from './game/app';
import { isTestMode } from './game/testHook';
import { levelById } from './levels';
import { startMainMenu } from './ui/mainMenu';
import { blockMouseNavigation } from './input/mouseNav';
import { activeStyle, useLevelTheme } from './render/style';

const root = document.getElementById('app');
if (!root) throw new Error('#app element missing');
document.documentElement.style.setProperty('--accent', activeStyle().accent);
// Styles the menus and HUD per look (Sky Isles theme in style.css).
document.documentElement.dataset.look = activeStyle().id;
document.documentElement.style.setProperty('--opponent', activeStyle().opponentText);
const params = new URLSearchParams(window.location.search);
const levelParam = params.get('level');
const online = params.get('online');
// Side mouse buttons may be bound to actions: they must not page back (v3 M29).
blockMouseNavigation(online !== null || levelParam !== null || isTestMode());
// ?online=create or ?online=<code>: online duel. No level chosen: main menu.
// Test mode always starts a level (default: playground).
if (online) {
  useLevelTheme(levelById('duel-1'));
  startApp(root, levelById('duel-1'), online);
} else if (levelParam === null && !isTestMode()) startMainMenu(root);
else {
  useLevelTheme(levelById(levelParam));
  startApp(root, levelById(levelParam));
}
