import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// Proves the ESLint config actually enforces SPEC section 4, rule 1 for src/sim.
const eslint = new ESLint();

async function ruleIds(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => m.ruleId ?? 'fatal');
}

describe('src/sim purity rules', () => {
  const simFile = 'src/sim/probe.ts';

  it.each([
    ["import * as THREE from 'three';\nexport const x = THREE;", 'no-restricted-imports'],
    [
      "import { testRoom } from '../levels/testRoom';\nexport const x = testRoom;",
      'no-restricted-imports',
    ],
    ['export const x = Math.random();', 'no-restricted-properties'],
    ['export const x = Date.now();', 'no-restricted-properties'],
    ['export const x = performance.now();', 'no-restricted-properties'],
    ['export const x = window.innerWidth;', 'no-restricted-globals'],
    ['export const x = document.title;', 'no-restricted-globals'],
    ['export const x = new Date();', 'no-restricted-syntax'],
  ])('flags %s', async (code, rule) => {
    expect(await ruleIds(code, simFile)).toContain(rule);
  });

  it('allows imports inside src/sim', async () => {
    expect(
      await ruleIds("import { TICK_RATE } from './config';\nexport const x = TICK_RATE;", simFile),
    ).toEqual([]);
  });

  it('applies to src/bot too, which may import from src/sim only', async () => {
    expect(await ruleIds('export const x = Math.random();', 'src/bot/probe.ts')).toContain(
      'no-restricted-properties',
    );
    const fromSim = "import { TICK_RATE } from '../sim/config';\nexport const x = TICK_RATE;";
    expect(await ruleIds(fromSim, 'src/bot/probe.ts')).toEqual([]);
    const fromGame = "import { levels } from '../levels';\nexport const x = levels;";
    expect(await ruleIds(fromGame, 'src/bot/probe.ts')).toContain('no-restricted-imports');
  });

  it('does not restrict code outside src/sim', async () => {
    expect(await ruleIds('export const x = Math.random();', 'src/game/probe.ts')).toEqual([]);
  });
});
