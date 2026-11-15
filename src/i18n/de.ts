import { DE1 } from './de1';
import { DE2 } from './de2';
import { DE3 } from './de3';
import { DE4 } from './de4';

/**
 * German texts, keyed by the English text in the code (see `i18n.ts`). Split in four
 * alphabetical parts; the i18n test checks every `t('...')` in the code has an entry here and
 * no entry is left over (`npx tsx tools/i18nmissing.ts` lists what is missing).
 */
export const DE: Readonly<Record<string, string>> = { ...DE1, ...DE2, ...DE3, ...DE4 };
