import { describe, expect, it } from 'vitest';
import { historyStep } from './mouseNav';
import { keyLabel, mouseCode } from './bindings';

describe('side buttons seen as history steps', () => {
  it('reads a back as Mouse 4 and a forward as Mouse 5', () => {
    const back = historyStep({ recoilNav: 'low' });
    const forward = historyStep({ recoilNav: 'top' });
    expect(back?.button).toBe(3);
    expect(forward?.button).toBe(4);
    expect(keyLabel(mouseCode(back!.button)!)).toBe('Mouse 4');
    expect(keyLabel(mouseCode(forward!.button)!)).toBe('Mouse 5');
  });

  it('returns to the middle entry', () => {
    expect(historyStep({ recoilNav: 'low' })?.undo).toBe(1);
    expect(historyStep({ recoilNav: 'top' })?.undo).toBe(-1);
    // Two quick backs: the page's own entry, two below the middle.
    expect(historyStep(null)?.undo).toBe(2);
    expect(historyStep({ other: 1 })).toEqual({ button: 3, undo: 2 });
  });

  it('ignores arriving on the middle entry (the page undoing a step)', () => {
    expect(historyStep({ recoilNav: 'mid' })).toBeNull();
  });
});
