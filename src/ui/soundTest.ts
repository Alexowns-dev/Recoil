import { AudioEngine } from '../audio/engine';
import { playSound, type SoundName } from '../audio/synth';
import { loadSettings } from '../game/settings';

const SETS: [string, SoundName[]][] = [
  ['Kills', ['kill', 'headshot', 'multi2', 'multi3', 'multi4', 'multi5', 'multi6', 'spree']],
  ['Hits and guns', ['hit', 'hurt', 'shot', 'sniperShot', 'smgShot', 'heal']],
];
/** The kill sounds as they come in a streak: each kill with its layer, 0.7 s apart. */
const STREAK: SoundName[] = ['multi2', 'multi3', 'multi4', 'multi5', 'multi6'];

/**
 * `?sounds=1` (v3 M31): every kill sound on a button, to listen and judge, at the game's
 * volume and through its mixer. A real kill plays `kill` and its layer together; the
 * buttons with a + do that.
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
  const panel = document.createElement('div');
  panel.className = 'menu-screen sound-test';
  const row = (title: string, buttons: string): string => `<h3>${title}</h3><div>${buttons}</div>`;
  const button = (key: string, label: string): string =>
    `<button class="menu-button" data-sound="${key}">${label}</button>`;
  panel.innerHTML = `<h2>Sound test</h2>${SETS.map(([title, names]) =>
    row(title, names.map((n) => button(n, n)).join('')),
  ).join('')}${row(
    'As in a game',
    STREAK.map((n, i) => button(`+${n}`, `kill + ${i + 2}`)).join('') +
      button('run', 'A whole streak'),
  )}`;
  panel.addEventListener('click', (e) => {
    const key = (e.target as HTMLElement).closest<HTMLElement>('[data-sound]')?.dataset.sound;
    if (!key) return;
    if (key === 'run') {
      play('kill');
      STREAK.forEach((n, i) => setTimeout(() => play('kill', n), 700 * (i + 1)));
    } else if (key.startsWith('+')) play('kill', key.slice(1) as SoundName);
    else play(key as SoundName);
  });
  root.appendChild(panel);
}
