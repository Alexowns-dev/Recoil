import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig, TICK_RATE } from '../sim/config';
import { createInputCmd } from '../sim/input';
import { levelById } from '../levels';
import { ClipPlayer } from './clipPlayer';
import { CLIP_SECONDS, ClipRecorder } from './clipTape';
import { Session } from './session';
import { PlaygroundMode } from './modes/playground';

function recorded(ticks: number): { session: Session; recorder: ClipRecorder } {
  const config = cloneConfig(defaultConfig);
  const session = new Session(levelById('playground'), config, new PlaygroundMode());
  const recorder = new ClipRecorder(session, config);
  const cmd = createInputCmd();
  cmd.moveZ = 1;
  for (let i = 0; i < ticks; i++) {
    session.tick(cmd);
    recorder.record();
    recorder.record(); // a second render frame in the same tick adds nothing
  }
  return { session, recorder };
}

describe('clips', () => {
  it('replays primary, secondary and old pierced shots without mixing their flags', () => {
    const { session, recorder } = recorded(120);
    const shot = session.world.shots[0]!;
    shot.shooter = 0;
    shot.weapon = 3;
    for (const [secondary, pierced] of [
      [false, false],
      [true, false],
      [false, true],
    ] as const) {
      shot.secondary = secondary;
      shot.pierced = pierced;
      recorder.noteShot(shot);
    }
    session.tick(createInputCmd());
    recorder.record();
    const player = new ClipPlayer(session, recorder.take()!, session.world.config);
    const replayed: [number, boolean, boolean][] = [];
    player.onReplayShot = (s) => replayed.push([s.weapon, !!s.secondary, s.pierced]);
    player.playing = true;
    for (let i = 0; i < 150; i++) player.update(16);
    expect(replayed).toEqual([
      [3, false, false],
      [3, true, false],
      [3, false, true],
    ]);
  });

  it('keeps one frame per tick, at most the last 30 s', () => {
    const { recorder } = recorded(CLIP_SECONDS * TICK_RATE + 300);
    const track = recorder.take()!;
    expect(track.frames).toBe(CLIP_SECONDS * TICK_RATE + 1);
    expect(track.time[0]).toBe(0);
    expect(track.time[track.frames - 1]).toBeCloseTo(CLIP_SECONDS * 1000, 0);
  });

  it('needs a second on tape', () => {
    expect(recorded(30).recorder.take()).toBeNull();
  });

  it('plays the tape back where the player was, at any moment', () => {
    const { session, recorder } = recorded(240);
    const end = { ...session.player.pos };
    const track = recorder.take()!;
    const player = new ClipPlayer(session, track, session.world.config);
    player.seek(player.duration);
    expect(player.player.pos.z).toBeCloseTo(end.z, 4);
    player.seek(0);
    const start = player.player.pos.z;
    player.seek(player.duration / 2);
    // Walking along -Z: halfway lies between the two ends.
    expect(player.player.pos.z).toBeLessThan(start);
    expect(player.player.pos.z).toBeGreaterThan(end.z);
  });

  it('keeps every sound and plays it back in order, also after a seek (v3 M31 playtest)', () => {
    const { session, recorder } = recorded(120);
    recorder.noteSound('kill', 1, 0);
    recorder.noteSound('enemyStep', 0.5, 0, 1, 2, 3, true);
    for (let i = 0; i < 60; i++) {
      session.tick(createInputCmd());
      recorder.record();
    }
    const track = recorder.take()!;
    const player = new ClipPlayer(session, track, session.world.config);
    const heard: [string, boolean][] = [];
    player.onReplaySound = (name, _i, _p, at) => heard.push([name, at]);
    expect(player.hasSounds).toBe(true);
    player.seek(0);
    player.playing = true;
    for (let i = 0; i < 400 && player.playing; i++) player.update(16);
    expect(heard).toEqual([
      ['kill', false],
      ['enemyStep', true],
    ]);
    // Seeked past them: they do not sound again.
    heard.length = 0;
    player.seek(player.duration - 100);
    player.playing = true;
    for (let i = 0; i < 20 && player.playing; i++) player.update(16);
    expect(heard).toEqual([]);
  });

  it('a clip with more figures than the scene does not break (old clips)', () => {
    const { session, recorder } = recorded(120);
    const track = recorder.take()!;
    const wide = {
      ...track,
      n: track.n + 2,
      states: new Float32Array(track.frames * (track.n + 2) * 11),
    };
    expect(() => new ClipPlayer(session, wide, session.world.config)).not.toThrow();
  });
});
