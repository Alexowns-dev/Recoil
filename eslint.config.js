import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: [
      'dist/',
      'dist-perf/',
      'web-upload/',
      'artifacts/',
      'test-results/',
      'playwright-report/',
      'node_modules/',
      '.claude/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  prettier,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // Tests work on known fixtures (and e2e on the dev-only test hook, always present there).
    files: ['e2e/**/*.ts', '**/*.test.ts', 'src/**/testing/**/*.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  {
    // The simulation must stay pure and deterministic (SPEC section 4, rule 1). Bots run on
    // the server too (M8), so they follow the same rules and may import only from src/sim.
    files: ['src/sim/**/*.ts', 'src/bot/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['three', 'three/*'], message: 'src/sim must not depend on three.' },
            {
              regex: '^\\.\\./(?!sim/)',
              message: 'src/sim and src/bot must not import from outside src/sim.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'No DOM in src/sim.' },
        { name: 'document', message: 'No DOM in src/sim.' },
        { name: 'navigator', message: 'No DOM in src/sim.' },
        { name: 'performance', message: 'Time exists only as tick number in src/sim.' },
        { name: 'requestAnimationFrame', message: 'No frame timing in src/sim.' },
        { name: 'setTimeout', message: 'Time exists only as tick number in src/sim.' },
        { name: 'setInterval', message: 'Time exists only as tick number in src/sim.' },
        { name: 'localStorage', message: 'No browser storage in src/sim.' },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use a seeded PRNG in src/sim.' },
        { object: 'Date', property: 'now', message: 'Time exists only as tick number in src/sim.' },
        {
          object: 'performance',
          property: 'now',
          message: 'Time exists only as tick number in src/sim.',
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date']",
          message: 'No wall-clock time in src/sim.',
        },
      ],
    },
  },
);
