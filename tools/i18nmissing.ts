/**
 * Lists the English texts of `t()` that have no German entry yet, as lines ready to paste
 * into a `src/i18n/de*.ts` table (`npx tsx tools/i18nmissing.ts`).
 */
import { DE } from '../src/i18n/de';
import { dataKeys, literalKeys } from '../src/i18n/keys';

const keys = new Set([...literalKeys('src'), ...dataKeys()]);
const missing = [...keys].filter((k) => k !== '' && DE[k] === undefined).sort();
for (const k of missing) console.log(`  ${JSON.stringify(k)}: ${JSON.stringify(k)},`);
const unused = Object.keys(DE).filter((k) => !keys.has(k));
if (unused.length) console.error(`unused: ${unused.map((k) => JSON.stringify(k)).join(', ')}`);
console.error(`${missing.length} missing, ${keys.size} texts`);
