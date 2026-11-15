import { t } from '../i18n/i18n';
import { Vector3, type PerspectiveCamera } from 'three';
import type { AudioEngine } from '../audio/engine';
import type { GameAudio, SoundPlayer } from '../audio/gameAudio';
import type { SoundName } from '../audio/synth';
import type { Effects } from '../render/effects';
import type { EntityView } from '../render/entities';
import type { HitBurst } from '../render/hitBurst';
import type { GameConfig } from '../sim/config';
import { downloadBlob } from '../ui/download';
import { ClipPlayer } from './clipPlayer';
import type { ClipMeta } from './clipStore';
import type { ClipTrack } from './clipTape';
import type { KillCamShot } from './killCam';
import type { ViewSession } from './viewSession';

/** Tracer weight per `WeaponId` (as in feedback.ts; the knife leaves none). */
const TRACER_WEIGHT = [1, 1.6, 0.4, 0];
/**
 * Video formats to try, best first (MP4 where the browser can record it). The sound's codec
 * is named too: without it a browser may leave the sound out (v3 M31 playtest).
 */
const FORMATS = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1,opus',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/mp4',
  'video/webm',
];
/** ms the recording runs on after the end, so the last sounds ring out. */
const TAIL = 500;
/** ms a video may take beyond the clip's length before it is given up. */
const EXPORT_SLACK = 15000;

export interface LoadedClip {
  meta: ClipMeta;
  track: ClipTrack;
}

export interface ClipViewerDeps {
  session: ViewSession;
  clip: LoadedClip;
  config: GameConfig;
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  view: EntityView;
  effects: Effects;
  sparks: HitBurst;
  audio: GameAudio;
  /** Plays the clip's recorded sounds. */
  speakers: SoundPlayer;
  engine: AudioEngine;
  /** The player's own shot through the eyes: out of the gun in view, with its kick. */
  ownShot(shot: Readonly<KillCamShot>, weight: number, silent: boolean): void;
  /** Open the download panel at once (the menu's Download button). */
  exportFirst: boolean;
}

export interface ClipViewer {
  readonly player: ClipPlayer;
  /** True while the gun in view is drawn (eyes camera). */
  readonly eyes: boolean;
  /** Per frame before drawing: plays on and puts the camera. */
  frame(now: number, camera: PerspectiveCamera): void;
  /** Right after the frame was drawn; `scoped`: the sniper scope is up. */
  afterRender(scoped: boolean): void;
}

/**
 * The frame for the video: the picture plus the scope, which is HTML on screen and so
 * not in the canvas's own stream. Only while a video is being recorded.
 */
function compose(g: CanvasRenderingContext2D, from: HTMLCanvasElement, scoped: boolean): void {
  const { width: w, height: h } = from;
  if (g.canvas.width !== w || g.canvas.height !== h) {
    g.canvas.width = w;
    g.canvas.height = h;
  }
  g.drawImage(from, 0, 0);
  if (!scoped) return;
  // As in style.css: a lens of 42 % of the shorter side, dark around it, a fine cross.
  const r = Math.min(w, h) * 0.42;
  const cx = w / 2;
  const cy = h / 2;
  const px = Math.max(1, Math.round(h / 720));
  g.fillStyle = 'rgba(6, 8, 10, 0.94)';
  g.beginPath();
  g.rect(0, 0, w, h);
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill('evenodd');
  g.fillStyle = 'rgba(0, 0, 0, 0.85)';
  g.fillRect(cx - r, cy - px / 2, r * 2, px);
  g.fillRect(cx - px / 2, cy - r, px, r * 2);
  g.fillStyle = '#ff3d4a';
  g.beginPath();
  g.arc(cx, cy, 2.5 * px, 0, Math.PI * 2);
  g.fill();
}

function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Watching a saved clip (v3 M29 playtest): the map is built as for the match, the sim
 * stands still and the clip drives the figures. A bar at the bottom: play / pause (Space),
 * a timeline to drag, half speed, eyes or chase camera (C), the download and Back (Esc).
 * The download plays the clip once from the start and records the canvas (and the game's
 * sound) with the browser's own encoder: costs nothing while playing, only while saving.
 */
export function createClipViewer(d: ClipViewerDeps): ClipViewer {
  const player = new ClipPlayer(d.session, d.clip.track, d.config);
  d.view.setView(player, 0);
  d.root.classList.add('clip-view');
  const bar = document.createElement('div');
  bar.className = 'clip-bar';
  bar.innerHTML = `
    <div class="clip-title"><b></b><small></small></div>
    <div class="clip-controls">
      <button class="clip-btn clip-toggle" data-click="toggle" aria-label="${t('Play or pause')}"></button>
      <span class="clip-time">0:00</span>
      <input class="clip-seek" type="range" min="0" max="1000" value="0" aria-label="${t('Timeline')}">
      <span class="clip-total"></span>
      <button class="clip-btn" data-click="speed">1×</button>
      <button class="clip-btn" data-click="camera">${t('Eyes')}</button>
      <button class="clip-btn primary" data-click="download">${t('Download video')}</button>
      <button class="clip-btn" data-click="back">${t('Back')}</button>
    </div>
    <div class="clip-export" hidden><i></i><span>${t('Recording video…')}</span></div>`;
  d.root.appendChild(bar);
  // Browsers hold sound back until a click: then the clip waits, or its sound is lost.
  const gate = document.createElement('button');
  gate.className = 'clip-start';
  gate.hidden = true;
  gate.innerHTML = `<i></i><b>${t('Click to play with sound')}</b>`;
  d.root.appendChild(gate);
  const q = <T extends HTMLElement>(sel: string): T => bar.querySelector(sel) as T;
  q('.clip-title b').textContent = d.clip.meta.mapName;
  q('.clip-title small').textContent = d.clip.meta.modeName;
  q('.clip-total').textContent = clock(player.duration);
  const seek = q<HTMLInputElement>('.clip-seek');
  const time = q('.clip-time');
  const toggle = q('.clip-toggle');
  const exportEl = q('.clip-export');
  const dir = new Vector3();
  let exporting = false;
  const frameCanvas = document.createElement('canvas');
  const frameG = frameCanvas.getContext('2d') as CanvasRenderingContext2D;
  let shownSecond = -1;
  let lastNow = performance.now();

  player.onReplayShot = (shot) => {
    const weight = TRACER_WEIGHT[shot.weapon] ?? 1;
    if (shot.shooter === 0 && player.camera === 'eyes' && !shot.pierced) {
      d.ownShot(shot, weight, player.hasSounds);
    } else {
      if (weight > 0) d.effects.shot(shot.origin, shot.end, false, weight);
      if (!player.hasSounds && !shot.pierced) {
        d.audio.onShot({
          ...shot,
          recoil: false,
          hitSomething: false,
          normal: shot.end,
          shooter: 1,
        });
      }
    }
    if (shot.hitEntity >= 0) {
      dir.set(shot.end.x - shot.origin.x, shot.end.y - shot.origin.y, shot.end.z - shot.origin.z);
      d.sparks.spawn(shot.end, dir.normalize(), shot.headshot);
      d.view.flash(shot.hitEntity, shot.headshot);
    }
  };

  player.onReplaySound = (name, intensity, pan, at, x, y, z) => {
    const sound = name as SoundName;
    if (at) d.speakers.playAt?.(sound, intensity, x, y, z);
    else d.speakers.play(sound, intensity, pan);
  };

  /** Plays once sound runs; until the browser allows it the clip waits behind the gate. */
  const startWithSound = async (): Promise<void> => {
    player.playing = false;
    const ok = d.engine.unsupported || (await d.engine.ready());
    gate.hidden = ok;
    if (ok && !exporting) player.playing = true;
  };
  const openGate = (): void => {
    if (gate.hidden) return;
    void d.engine.ready(1000).then((ok) => {
      if (!ok) return;
      gate.hidden = true;
      if (!exporting) player.playing = true;
    });
  };
  gate.addEventListener('click', openGate);

  const setCamera = (cam: 'eyes' | 'chase'): void => {
    player.camera = cam;
    d.view.setView(player, cam === 'eyes' ? 0 : -1);
    q('[data-click="camera"]').textContent = cam === 'eyes' ? 'Eyes' : 'Chase';
  };
  const back = (): void => {
    window.location.href = '?menu=clips';
  };

  const say = (text: string): void => {
    q('.clip-export span').textContent = text;
  };
  /** Records one run through the clip. The result says what happened, for the bar. */
  const record = async (type: string): Promise<string> => {
    // Sound first: a recording started before it runs is silent or out of step.
    const sound = await d.engine.ready(1000);
    compose(frameG, d.canvas, false);
    const stream = frameCanvas.captureStream(60);
    if (sound) {
      for (const track of d.engine.captureStream()?.getAudioTracks() ?? []) stream.addTrack(track);
    }
    const stopTracks = (): void => {
      for (const t of stream.getTracks()) t.stop();
    };
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8_000_000 });
    } catch {
      stopTracks();
      return t('This browser cannot record video.');
    }
    const parts: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) parts.push(e.data);
    };
    const done = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
      recorder.onerror = () => resolve();
    });
    player.speed = 1;
    q('[data-click="speed"]').textContent = '1×';
    player.playing = false;
    player.seek(0);
    // The clip starts when the recorder really runs: picture and sound start together.
    const started = new Promise<void>((resolve) => (recorder.onstart = () => resolve()));
    recorder.start(1000);
    await started;
    player.playing = true;
    // Ends with the clip. A hidden tab draws nothing and would never get there.
    const outcome = await new Promise<'done' | 'hidden' | 'late'>((resolve) => {
      const giveUpAt = performance.now() + player.duration + EXPORT_SLACK;
      const wait = (): void => {
        if (document.hidden) resolve('hidden');
        else if (performance.now() > giveUpAt) resolve('late');
        else if (player.playing) window.setTimeout(wait, 100);
        else resolve('done');
      };
      wait();
    });
    player.playing = false;
    if (outcome === 'done') await new Promise((resolve) => window.setTimeout(resolve, TAIL));
    if (recorder.state !== 'inactive') recorder.stop();
    await done;
    stopTracks();
    if (outcome === 'hidden') return 'Stopped: keep this tab open while it records.';
    if (outcome === 'late') return 'Stopped: recording took too long.';
    if (parts.length === 0) return t('The recording came out empty.');
    const ext = type.startsWith('video/mp4') ? 'mp4' : 'webm';
    const stamp = new Date(d.clip.meta.createdAt).toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const name = `recoil-${d.clip.meta.levelId}-${stamp}.${ext}`;
    downloadBlob(name, new Blob(parts, { type: type.split(';')[0] ?? type }));
    return sound
      ? t('Saved {name}', { name })
      : t('Saved {name} (no sound: the browser held it back)', { name });
  };

  const download = async (): Promise<void> => {
    if (exporting) return;
    const type = FORMATS.find((f) => MediaRecorder.isTypeSupported(f));
    exportEl.hidden = false;
    if (!type) {
      say(t('This browser cannot record video.'));
      return;
    }
    exporting = true;
    gate.hidden = true;
    bar.classList.add('exporting');
    say(t('Recording video…'));
    let result = t('The recording failed.');
    try {
      result = await record(type);
    } catch {
      player.playing = false;
    }
    exporting = false;
    bar.classList.remove('exporting');
    say(result);
    window.setTimeout(() => {
      if (!exporting) exportEl.hidden = true;
    }, 4000);
  };

  bar.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!el) return;
    d.engine.unlock();
    if (el.dataset.click === 'back') back();
    if (exporting) return;
    gate.hidden = true;
    if (el.dataset.click === 'toggle') {
      if (!player.playing && player.t >= player.duration) player.seek(0);
      player.playing = !player.playing;
    } else if (el.dataset.click === 'speed') {
      player.speed = player.speed === 1 ? 0.5 : player.speed === 0.5 ? 0.25 : 1;
      el.textContent = `${player.speed}×`;
    } else if (el.dataset.click === 'camera')
      setCamera(player.camera === 'eyes' ? 'chase' : 'eyes');
    else if (el.dataset.click === 'download') void download();
  });
  seek.addEventListener('input', () => {
    if (!exporting) player.seek((Number(seek.value) / 1000) * player.duration);
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') back();
    if (exporting) return;
    if (!gate.hidden) {
      e.preventDefault();
      openGate();
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      q<HTMLButtonElement>('.clip-toggle').click();
    } else if (e.code === 'ArrowLeft') player.seek(player.t - 5000);
    else if (e.code === 'ArrowRight') player.seek(player.t + 5000);
    else if (e.code === 'KeyC') setCamera(player.camera === 'eyes' ? 'chase' : 'eyes');
  });
  if (d.exportFirst) {
    player.playing = false;
    exportEl.hidden = false;
    q('.clip-export span').textContent = t('Click Download video to save it.');
    q('[data-click="download"]').classList.add('pulse');
  } else void startWithSound();

  return {
    player,
    get eyes() {
      return player.camera === 'eyes';
    },
    afterRender: (scoped) => {
      if (exporting) compose(frameG, d.canvas, scoped);
    },
    frame: (now, camera) => {
      const dt = now - lastNow;
      lastNow = now;
      // Sound taken away while playing (the browser suspended it): wait for it, in step.
      if (player.playing && !exporting && !d.engine.running && !d.engine.unsupported) {
        void startWithSound();
      }
      player.update(dt);
      player.aim(camera, dt);
      toggle.classList.toggle('playing', player.playing);
      const second = Math.floor(player.t / 1000);
      if (second !== shownSecond) {
        shownSecond = second;
        time.textContent = clock(player.t);
      }
      // The thumb follows playback (not while the player drags it).
      const value = String(Math.round((player.t / player.duration) * 1000));
      if (document.activeElement !== seek && seek.value !== value) seek.value = value;
    },
  };
}
