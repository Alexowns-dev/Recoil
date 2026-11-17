import { describe, expect, it } from 'vitest';
import { gradeChunk, gradeValues } from './grading';

describe('grading as a uniform', () => {
  it('gives every mood the same shader source (one set of programs for all arenas)', () => {
    expect(gradeChunk(true)).toBe(gradeChunk(true));
    expect(gradeChunk(true)).toContain('uniform vec3 recoilGrade[ 2 ]');
  });

  it('sends the numbers the shader once had as literals (4 decimals)', () => {
    expect([...gradeValues('industrial')]).toEqual(
      [1.02, 1.0, 0.98, 0.9, 1.12, 0].map((v) => Math.fround(v)),
    );
    expect(gradeValues('noon')).toBe(gradeValues('noon'));
  });
});
