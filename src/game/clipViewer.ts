import { Vector3, type PerspectiveCamera } from 'three';
import type { AudioEngine } from '../audio/engine';
import type { GameAudio } from '../audio/gameAudio';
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
/** Video formats to try, best first (MP4 where the browser can record it). */
const FORMATS = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];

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
  engine: AudioEngine;
  /** The player's own shot through the eyes: out of the gun in view, with its kick. */
  ownShot(shot: Readonly<KillCamShot>, weight: number): void;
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
      <button class="clip-btn clip-toggle" data-click="toggle" aria-label="Play or pause"></button>
      <span class="clip-time">0:00</span>
      <input class="clip-seek" type="range" min="0" max="1000" value="0" aria-label="Timeline">
      <span class="clip-total"></span>
      <button class="clip-btn" data-click="speed">1×</button>
      <button class="clip-btn" data-click="camera">Eyes</button>
      <button class="clip-btn primary" data-click="download">Download video</button>
      <button class="clip-btn" data-click="back">Back</button>
    </div>
    <div class="clip-export" hidden><i></i><span>Recording video…</span></div>`;
  d.root.appendChild(bar);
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
    if (shot.shooter === 0 && player.camera === 'eyes') d.ownShot(shot, weight);
    else {
      if (weight > 0) d.effects.shot(shot.origin, shot.end, false, weight);
      d.audio.onShot({ ...shot, recoil: false, hitSomething: false, normal: shot.end, shooter: 1 });
    }
    if (shot.hitEntity >= 0) {
      dir.set(shot.end.x - shot.origin.x, shot.end.y - shot.origin.y, shot.end.z - shot.origin.z);
      d.sparks.spawn(shot.end, dir.normalize(), shot.headshot);
      d.view.flash(shot.hitEntity, shot.headshot);
    }
  };

  const setCamera = (cam: 'eyes' | 'chase'): void => {
    player.camera = cam;
    d.view.setView(player, cam === 'eyes' ? 0 : -1);
    q('[data-click="camera"]').textContent = cam === 'eyes' ? 'Eyes' : 'Chase';
  };
  const back = (): void => {
    window.location.href = '?menu=clips';
  };

  const download = async (): Promise<void> => {
    if (exporting) return;
    const type = FORMATS.find((f) => MediaRecorder.isTypeSupported(f));
    if (!type) {
      exportEl.hidden = false;
      q('.clip-export span').textContent = 'This browser cannot record video.';
      return;
    }
    exporting = true;
    bar.classList.add('exporting');
    exportEl.hidden = false;
    d.engine.unlock();
    compose(frameG, d.canvas, false);
    const stream = frameCanvas.captureStream(60);
    for (const track of d.engine.captureStream()?.getAudioTracks() ?? []) stream.addTrack(track);
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8_000_000 });
    const parts: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) parts.push(e.data);
    };
    const done = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
    player.speed = 1;
    q('[data-click="speed"]').textContent = '1×';
    player.seek(0);
    player.playing = true;
    recorder.start(1000);
    await new Promise<void>((resolve) => {
      const wait = (): void => {
        if (player.playing) window.setTimeout(wait, 100);
        else resolve();
      };
      wait();
    });
    recorder.stop();
    await done;
    for (const t of stream.getTracks()) t.stop();
    const ext = type.startsWith('video/mp4') ? 'mp4' : 'webm';
    const stamp = new Date(d.clip.meta.createdAt).toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const name = `recoil-${d.clip.meta.levelId}-${stamp}.${ext}`;
    downloadBlob(name, new Blob(parts, { type: type.split(';')[0] ?? type }));
    exporting = false;
    bar.classList.remove('exporting');
    q('.clip-export span').textContent = `Saved ${name}`;
    window.setTimeout(() => (exportEl.hidden = true), 3000);
  };

  bar.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!el) return;
    d.engine.unlock();
    if (el.dataset.click === 'back') back();
    if (exporting) return;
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
    q('.clip-export span').textContent = 'Click Download video to save it.';
    q('[data-click="download"]').classList.add('pulse');
  }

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
