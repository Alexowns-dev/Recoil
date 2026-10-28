import './style.css';
import { startApp } from './game/app';
import { isTestMode } from './game/testHook';
import { levelById } from './levels';
import { startMainMenu } from './ui/mainMenu';

const root = document.getElementById('app');
if (!root) throw new Error('#app element missing');
const levelParam = new URLSearchParams(window.location.search).get('level');
// No level chosen: main menu. Test mode always starts a level (default: playground).
if (levelParam === null && !isTestMode()) startMainMenu(root);
else startApp(root, levelById(levelParam));
