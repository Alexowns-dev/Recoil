import { describe, expect, it } from 'vitest';
import { vec3 } from '../sim/vec';
import { GhostTrack } from './ghost';

describe('GhostTrack', () => {
  it('interpolates between 30 Hz samples and holds the last one', () => {
    const track = new GhostTrack();
    track.push(vec3(0, 0, 0));
    track.push(vec3(2, 0, -4));
    const out = vec3();
    track.sample(1, out); // halfway between sample 0 (tick 0) and 1 (tick 2)
    expect(out).toEqual({ x: 1, y: 0, z: -2 });
    track.sample(50, out);
    expect(out).toEqual({ x: 2, y: 0, z: -4 });
  });

  it('round-trips through its samples', () => {
    const track = new GhostTrack();
    for (let i = 0; i < 5000; i++) track.push(vec3(i, 0, 0)); // grows past the initial buffer
    const copy = new GhostTrack(track.samples());
    expect(copy.length).toBe(5000);
    const out = vec3();
    copy.sample(2 * 4999, out);
    expect(out.x).toBe(4999);
  });

  it('reports an empty track', () => {
    expect(new GhostTrack().sample(0, vec3())).toBe(false);
  });
});
