import type { LevelDef } from '../sim/types';
import {
  DynamicResolution,
  gpuName,
  QUALITY,
  QUALITY_LABELS,
  resolveQuality,
  stepDownAuto,
  type QualityId,
  type QualitySetting,
} from '../render/quality';
import { createRenderContext, type RenderContext, type RenderOptions } from '../render/scene';
import { t } from '../i18n/i18n';

/** The quality preset for this page's GPU and settings (a probe context reads the GPU name). */
export function pickQuality(setting: QualitySetting, testMode: boolean): QualityId {
  let gpu = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (gl) {
      gpu = gpuName(gl);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    // No WebGL info: the guess for an unknown GPU.
  }
  return resolveQuality(setting, gpu, testMode);
}

/** A render context at the quality the settings ask for. */
export function createGameRenderContext(
  canvas: HTMLCanvasElement,
  level: LevelDef,
  setting: QualitySetting,
  testMode: boolean,
  options: RenderOptions = {},
): RenderContext {
  const id = pickQuality(setting, testMode);
  return createRenderContext(canvas, level, { ...options, quality: QUALITY[id] });
}

/** s before `auto` judges the frame rate (shaders compile, the level settles). */
const WARMUP = 4;
const JUDGE = 3;
/** Below this frame rate `auto` remembers one preset lower for next time. */
const AUTO_MIN_FPS = 45;

/**
 * Per frame (v2 M23): dynamic resolution, the optional FPS counter, and `auto` stepping
 * down a preset (for the next map) when the first seconds run slow.
 */
export class FrameMonitor {
  private readonly dynamic = new DynamicResolution();
  private readonly el: HTMLDivElement;
  private dynamicOn = true;
  private shown = false;
  private elapsed = 0;
  private judgeFrames = 0;
  private judgeTime = 0;
  private judged = false;
  private countFrames = 0;
  private countTime = 0;

  constructor(
    private readonly ctx: RenderContext,
    hudEl: HTMLElement,
    private readonly setting: QualitySetting,
    private readonly testMode: boolean,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'fps-counter';
    this.el.hidden = true;
    hudEl.appendChild(this.el);
    this.notice = document.createElement('div');
    this.notice.className = 'graphics-notice';
    this.notice.hidden = true;
    hudEl.appendChild(this.notice);
  }

  private readonly notice: HTMLDivElement;

  private showNotice(text: string): void {
    this.notice.textContent = text;
    this.notice.hidden = false;
    setTimeout(() => {
      this.notice.hidden = true;
    }, 6000);
  }

  configure(dynamicRes: boolean, showFps: boolean): void {
    this.dynamicOn = dynamicRes && !this.testMode;
    if (!this.dynamicOn) this.ctx.setRenderScale(1);
    this.shown = showFps;
    this.el.hidden = !showFps;
  }

  /** Call once per rendered frame with its duration in ms (paused frames included). */
  frame(ms: number): void {
    if (this.dynamicOn && this.dynamic.sample(ms)) this.ctx.setRenderScale(this.dynamic.scale);
    this.elapsed += ms / 1000;
    if (this.setting === 'auto' && !this.judged && !this.testMode && this.elapsed > WARMUP) {
      this.judgeFrames++;
      this.judgeTime += ms / 1000;
      if (this.judgeTime > JUDGE) {
        this.judged = true;
        const fps = this.judgeFrames / this.judgeTime;
        const id = this.ctx.quality.id;
        if (fps < AUTO_MIN_FPS && id !== 'low') {
          const next = stepDownAuto(id);
          this.showNotice(
            t('Graphics set to {q} (Auto) from the next map', { q: t(QUALITY_LABELS[next]) }),
          );
        }
      }
    }
    if (!this.shown) return;
    this.countFrames++;
    this.countTime += ms;
    if (this.countTime >= 500) {
      const fps = (this.countFrames * 1000) / this.countTime;
      const scale =
        this.dynamicOn && this.dynamic.scale < 1
          ? ` · ${Math.round(this.dynamic.scale * 100)} %`
          : '';
      this.el.textContent = `${Math.round(fps)} FPS · ${(this.countTime / this.countFrames).toFixed(1)} ms · ${QUALITY_LABELS[this.ctx.quality.id]}${scale}`;
      this.countFrames = 0;
      this.countTime = 0;
    }
  }
}
