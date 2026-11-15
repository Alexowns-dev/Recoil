import { describe, expect, it } from 'vitest';
import { DE } from './de';
import { num, setLangForTest, t } from './i18n';
import { dataKeys, literalKeys } from './keys';

const places = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? '').sort();

describe('German texts (2026-11-15)', () => {
  const keys = new Set([...literalKeys('src'), ...dataKeys()]);

  it('has a German entry for every text the game shows', () => {
    const missing = [...keys].filter((k) => k !== '' && DE[k] === undefined);
    expect(missing).toEqual([]);
  });

  it('keeps no entry nobody uses', () => {
    const unused = Object.keys(DE).filter((k) => !keys.has(k));
    expect(unused).toEqual([]);
  });

  it('keeps every {place} of the English text', () => {
    const broken = Object.entries(DE).filter(([en, de]) => places(en).join() !== places(de).join());
    expect(broken).toEqual([]);
  });

  it('fills places and groups numbers per language', () => {
    setLangForTest('de');
    expect(t('Get {n} kills with the pistol', { n: 15 })).toBe(
      DE['Get {n} kills with the pistol']!.replace('{n}', '15'),
    );
    expect(num(1500)).toBe('1.500');
    setLangForTest('en');
    expect(t('Get {n} kills with the pistol', { n: 15 })).toBe('Get 15 kills with the pistol');
    expect(num(1500)).toBe('1,500');
    expect(t('Not in the table')).toBe('Not in the table');
  });
});
