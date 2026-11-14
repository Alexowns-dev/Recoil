import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultConfig } from '../sim/config';
import { cloneBindings, defaultBindings } from '../input/bindings';
import { royaleTips, setTipsWanted, tipsHtml, tipsWanted } from './royaleTips';

const rules = defaultConfig.rules;

describe('Battle Royale tips', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('show the player own keys and the numbers of the rules', () => {
    const b = cloneBindings(defaultBindings);
    b.heal = ['KeyG'];
    b.medkit = ['KeyT', 'Digit9'];
    b.map = ['Tab'];
    const tips = royaleTips(b, rules);
    const byTitle = (t: string) => tips.find((x) => x.title === t)!;
    // The item keys (the first of each), and the quick key in the sentence.
    expect(byTitle('Heal').keys).toEqual(['5', 'T']);
    expect(byTitle('Heal').text).toContain('G picks the right one');
    expect(byTitle('Shield').keys).toEqual(['7', '8']);
    expect(byTitle('Shield').text).toContain('V picks the right one');
    expect(byTitle('Loot').keys).toEqual(['F']);
    expect(byTitle('Map').keys).toEqual(['Tab']);
    expect(byTitle('Guns').keys).toEqual(['1', '2', '3']);
    expect(byTitle('Drop in').text).toContain('hold C to dive');
    expect(byTitle('Heal').text).toContain(`medkit +${rules.royaleMedkit}`);
    expect(byTitle('Shield').text).toContain(`up to ${rules.royaleMaxShield}`);
    const html = tipsHtml(tips);
    expect(html).toContain('<kbd>7</kbd><kbd>8</kbd>');
    expect(html).toContain('<kbd>1</kbd><kbd>2</kbd><kbd>3</kbd>');
    expect(html).toContain('data-tips-off');
  });

  it('"Don\'t show again" is kept in the browser and back on by default', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    });
    expect(tipsWanted()).toBe(true);
    setTipsWanted(false);
    expect(tipsWanted()).toBe(false);
    setTipsWanted(true);
    expect(tipsWanted()).toBe(true);
  });

  it('blocked storage: the tips show and nothing throws', () => {
    const blocked = (): never => {
      throw new Error('SecurityError');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    expect(() => setTipsWanted(false)).not.toThrow();
    expect(tipsWanted()).toBe(true);
  });
});
