import './style.css';
import { startApp } from './game/app';
import { testRoom } from './levels/testRoom';

const root = document.getElementById('app');
if (!root) throw new Error('#app element missing');
startApp(root, testRoom);
