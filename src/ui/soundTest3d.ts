import type { AudioEngine } from '../audio/engine';
import { SpatialMix } from '../audio/spatial';
import type { SoundName } from '../audio/synth';
import type { Box } from '../sim/types';

/** Other players' sounds to place (2026-11-14). */
const SOUNDS: SoundName[] = ['enemyShot', 'enemySmg', 'enemySniper', 'enemyStep', 'enemySlide'];
/** Where: key, label, x, z (you stand at the origin looking along -z), a wall between. */
const PLACES: [string, string, number, number, boolean][] = [
  ['a5', '5 m ahead', 0, -5, false],
  ['a20', '20 m ahead', 0, -20, false],
  ['a60', '60 m ahead', 0, -60, false],
  ['a120', '120 m ahead', 0, -120, false],
  ['l20', '20 m left', -20, 0, false],
  ['r20', '20 m right', 20, 0, false],
  ['b20', '20 m behind', 0, 20, false],
  ['w20', '20 m ahead, wall between', 0, -20, true],
];
const WALL: Box = { min: { x: -6, y: -1, z: -11 }, max: { x: 6, y: 8, z: -10 }, material: 'wall' };
const EAR_Y = 1.6;

/**
 * The 3D rows of `?sounds=1` (2026-11-14): pick another player's sound, then where it
 * happens; steps come as a short run, the SMG as a burst. "Walk around you" circles a
 * runner's steps once around you (ahead, right, behind, left).
 */
export function spatialTest(engine: AudioEngine): {
  html: (row: (title: string, buttons: string) => string) => string;
  click: (el: HTMLElement) => boolean;
} {
  const mix = new SpatialMix(engine);
  let sound: SoundName = 'enemyShot';
  const at = (name: SoundName, x: number, y: number, z: number, delay: number): void => {
    setTimeout(() => mix.play(name, 1, x, y, z), delay);
  };
  const play = (x: number, z: number, wall: boolean): void => {
    mix.boxes = wall ? [WALL] : [];
    const feet = sound === 'enemyStep' || sound === 'enemySlide';
    const y = feet ? 0.1 : EAR_Y;
    const times = sound === 'enemyStep' ? 6 : sound === 'enemySmg' ? 6 : 1;
    const gap = sound === 'enemyStep' ? 330 : 95;
    for (let i = 0; i < times; i++) at(sound, x, y, z, i * gap);
  };
  const walkAround = (): void => {
    mix.boxes = [];
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      at('enemyStep', Math.sin(a) * 8, 0.1, -Math.cos(a) * 8, i * 330);
    }
  };
  return {
    html: (row) =>
      row(
        'Other players in 3D: which sound',
        SOUNDS.map(
          (n) =>
            `<button class="menu-button${n === sound ? ' is-selected' : ''}" data-sound3d="${n}">${n}</button>`,
        ).join(''),
      ) +
      row(
        'Other players in 3D: where (you look ahead)',
        PLACES.map(
          ([key, label]) => `<button class="menu-button" data-place="${key}">${label}</button>`,
        ).join('') + `<button class="menu-button" data-place="walk">Walk around you</button>`,
      ),
    click: (el) => {
      const pick = el.closest<HTMLElement>('[data-sound3d]');
      if (pick) {
        sound = pick.dataset.sound3d as SoundName;
        for (const b of pick.parentElement?.children ?? [])
          b.classList.toggle('is-selected', b === pick);
        return true;
      }
      const key = el.closest<HTMLElement>('[data-place]')?.dataset.place;
      if (!key) return false;
      void engine.ready(1000).then(() => {
        engine.listen(0, EAR_Y, 0, 0, 0, -1);
        if (key === 'walk') walkAround();
        const place = PLACES.find((p) => p[0] === key);
        if (place) play(place[2], place[3], place[4]);
      });
      return true;
    },
  };
}
