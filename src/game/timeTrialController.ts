import type { Camera, Scene } from 'three';
import { TICK_RATE, type GameConfig } from '../sim/config';
import type { CourseDef, LevelDef } from '../sim/types';
import { vec3 } from '../sim/vec';
import { CheckpointGates } from '../render/checkpointGates';
import { CourseHints } from '../render/courseHints';
import { ObjectiveMarker } from '../ui/objectiveMarker';
import { GhostView } from '../render/ghostView';
import { RaceHud } from '../ui/raceHud';
import { GhostTrack } from './ghost';
import type { TimeTrialMode } from './modes/timeTrial';
import { createReplay, type ReplayFile } from './replay';
import { isDefaultConfig, medalFor, RecordStore, type RunRecord } from './records';
import type { Session } from './session';
import type { GameAudio } from '../audio/gameAudio';
import { showXpToast } from '../ui/xpLine';
import { addXp, XP } from './xp';
import { noteTrial } from './economy/rewards';
import { markBolts } from './economy/wallet';

/**
 * Glue for time-trial levels: checkpoint gates, ghost of the best run, race HUD,
 * saving records, replay export.
 */
export class TimeTrialController {
  private readonly records = new RecordStore();
  private readonly gates: CheckpointGates;
  private readonly hints: CourseHints;
  private readonly marker: ObjectiveMarker;
  private readonly target = vec3();
  private readonly ghostView: GhostView;
  private readonly hud: RaceHud;
  private readonly ghostPos = vec3();
  private readonly playerPos = vec3();
  private best: RunRecord | null;
  private bestGhost: GhostTrack | null = null;
  private tuned = false;
  private readonly course: CourseDef;

  constructor(
    private readonly session: Session,
    private readonly mode: TimeTrialMode,
    private readonly config: GameConfig,
    scene: Scene,
    private readonly hudParent: HTMLElement,
    private readonly audio: GameAudio | null = null,
  ) {
    const level = session.level;
    const course = level.course as CourseDef;
    this.course = course;
    this.gates = new CheckpointGates(scene, course);
    this.hints = new CourseHints(scene, course.hints ?? []);
    this.marker = new ObjectiveMarker(hudParent);
    this.ghostView = new GhostView(scene, config.body);
    this.hud = new RaceHud(hudParent);
    this.best = this.records.load(level);
    this.loadGhost();

    mode.onCheckpoint = (index, split) => {
      if (index === 0) this.refreshTuned();
      else this.audio?.checkpoint();
      if (index > 0 && index < course.checkpoints.length - 1) {
        const bestSplit = this.best?.splits[index];
        this.hud.showSplit(bestSplit === undefined ? null : split - bestSplit, performance.now());
      }
    };
    mode.onFinish = (ticks) => this.finish(level, course, ticks);
  }

  /** Per frame: gates, ghost and timer. `alpha` smooths the ghost between ticks. */
  update(alpha: number): void {
    const { mode, session } = this;
    this.gates.update(mode.next);
    this.hints.update(performance.now() / 1000);
    const elapsed = mode.elapsedTicks(session.world.tick);
    // The rendered player sits between the last two ticks; keep the ghost in step.
    const ghostTicks = mode.started && !mode.finished ? Math.max(0, elapsed - 1 + alpha) : elapsed;
    const hasGhost = this.bestGhost?.sample(ghostTicks, this.ghostPos) ?? false;
    session.interpolatedPosition(0, alpha, this.playerPos);
    this.ghostView.update(hasGhost, this.ghostPos, this.playerPos);
    const total = this.course.checkpoints.length - 1;
    this.hud.update(elapsed, Math.max(0, mode.next - 1), total, performance.now());
  }

  /** Per frame after the camera moved: the marker on the next checkpoint. */
  guide(camera: Camera): void {
    const { checkpoints } = this.course;
    const cp = this.mode.finished ? undefined : checkpoints[this.mode.next];
    if (cp) {
      this.target.x = (cp.min.x + cp.max.x) / 2;
      this.target.y = cp.min.y + 1.6;
      this.target.z = (cp.min.z + cp.max.z) / 2;
    }
    const last = this.mode.next === checkpoints.length - 1;
    this.marker.update(cp ? this.target : null, camera.position, camera, last);
  }

  onRestart(): void {
    this.hud.hideFinish();
    this.refreshTuned();
  }

  exportReplay(): ReplayFile {
    return createReplay(this.session, this.mode);
  }

  clearRecord(): void {
    this.records.clear(this.session.level);
    this.best = null;
    this.loadGhost();
  }

  private finish(level: LevelDef, course: CourseDef, ticks: number): void {
    this.refreshTuned();
    const previous = this.best;
    const newBest = !this.tuned && (previous === null || ticks < previous.ticks);
    if (newBest) {
      this.best = { ticks, splits: [...this.mode.splits], ghost: this.mode.ghost.samples() };
      this.records.save(level, this.best);
      this.loadGhost();
      this.audio?.newBest();
    }
    const medal = medalFor(ticks / TICK_RATE, course.medals);
    // XP for a finish (v2 M26), more with a medal; a tuned run earns none.
    if (!this.tuned) {
      const gained = XP.trialFinish + (medal ? (XP.medal[medal] ?? 0) : 0);
      markBolts();
      addXp(gained);
      noteTrial(level.id, medal);
      showXpToast(this.hudParent, gained);
    }
    this.hud.showFinish({
      ticks,
      medal,
      medalsProvisional: course.medalsProvisional,
      newBest,
      bestTicks: previous?.ticks ?? null,
      tuned: this.tuned,
    });
  }

  private loadGhost(): void {
    this.bestGhost = this.best ? new GhostTrack(this.best.ghost) : null;
  }

  private refreshTuned(): void {
    this.tuned = !isDefaultConfig(this.config);
    this.hud.setTuned(this.tuned);
  }
}
