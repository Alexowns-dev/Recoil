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
});
