import { AudioEngine } from '../audio/engine';
import { playSound, type SoundName } from '../audio/synth';
import { loadSettings } from '../game/settings';
import { spatialTest } from './soundTest3d';

const SETS: [string, SoundName[]][] = [
  ['Kill stages', ['kill', 'kill2', 'kill3', 'kill4', 'kill5']],
  ['Hits and guns', ['hit', 'headshot', 'hurt', 'shot', 'sniperShot', 'smgShot', 'heal']],
  ['Shields', ['shieldHit', 'shieldBreak', 'shieldHurt', 'ownShieldBreak', 'shieldDone']],
  ['Movement', ['slide', 'recoil', 'step', 'land']],
];
/** The kill sounds as they come in a streak, 0.7 s apart. */
const STREAK: SoundName[] = ['kill', 'kill2', 'kill3', 'kill4', 'kill5'];

/**
 * `?sounds=1` (v3 M31): every kill sound on a button, to listen and judge, at the game's
 * volume and through its mixer. A real kill also breaks the robot and marks the hit: the
 * "As in a game" buttons play those along. Since 2026-11-14 also the slide as it comes in a
 * run, and other players' sounds placed around you (`soundTest3d.ts`).
 */
export function startSoundTest(root: HTMLElement): void {
  const engine = new AudioEngine();
  const s = loadSettings();
  engine.setVolumes(s.masterVolume, s.sfxVolume);
  const play = (...names: SoundName[]): void => {
    void engine.ready(1000).then(() => {
      const out = engine.output;
      if (out) for (const name of names) playSound(out, name);
    });
  };
  const spatial = spatialTest(engine);
  const panel = document.createElement('div');
  panel.className = 'menu-screen sound-test';
  const row = (title: string, buttons: string): string => `<h3>${title}</h3><div>${buttons}</div>`;
  const button = (key: string, label: string): string =>
    `<button class="menu-button" data-sound="${key}">${label}</button>`;
  panel.innerHTML = `<h2>Sound test</h2>${SETS.map(([title, names]) =>
    row(title, names.map((n) => button(n, n)).join('')),
  ).join('')}${row(
    'As in a game',
    STREAK.map((n, i) => button(`+${n}`, `Stage ${i + 1}`)).join('') +
      button('run', 'A whole streak'),
  )}${row(
    'Shield fight',
    button('shields', 'Shield hits, break, body hits') + button('ownShield', 'Your shield breaks'),
  )}${row(
    'Slides in a run',
    button('slides', 'Five slides, 0.6 s apart') + button('chain', 'Three chained, 0.2 s apart'),
  )}${spatial.html(row)}`;
  panel.addEventListener('click', (e) => {
    if (spatial.click(e.target as HTMLElement)) return;
    const key = (e.target as HTMLElement).closest<HTMLElement>('[data-sound]')?.dataset.sound;
    if (!key) return;
    if (key === 'shields') {
      // Pistol pace: three hits on the shield, the third breaks it, then two body hits.
      const seq: SoundName[][] = [
        ['shieldHit'],
        ['shieldHit'],
        ['shieldHit', 'shieldBreak'],
        ['hit'],
        ['hit'],
      ];
      seq.forEach((names, i) => setTimeout(() => play(...names), 380 * i));
    } else if (key === 'ownShield') {
      const seq: SoundName[][] = [['shieldHurt'], ['shieldHurt', 'ownShieldBreak'], ['hurt']];
      seq.forEach((names, i) => setTimeout(() => play(...names), 380 * i));
    } else if (key === 'slides' || key === 'chain') {
      const gap = key === 'slides' ? 600 : 200;
      for (let i = 0; i < (key === 'slides' ? 5 : 3); i++) setTimeout(() => play('slide'), gap * i);
    } else if (key === 'run') {
      STREAK.forEach((n, i) => setTimeout(() => play(n, 'shatter', 'hit'), 700 * i));
    } else if (key.startsWith('+')) play(key.slice(1) as SoundName, 'shatter', 'hit');
    else play(key as SoundName);
  });
  root.appendChild(panel);
}
