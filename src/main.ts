import './style.css';
import { startApp } from './game/app';
import { levelById } from './levels';

const root = document.getElementById('app');
if (!root) throw new Error('#app element missing');
startApp(root, levelById(new URLSearchParams(window.location.search).get('level')));
