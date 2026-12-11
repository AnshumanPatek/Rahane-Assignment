// @ts-check
import eslint from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['dist/**', 'src/generated/**', 'coverage/**', 'eslint.config.mjs', 'jest.config.js'],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  prettier,
  {
    languageOptions: {
      globals: { ...globals.node, ...globals.jest },
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/require-await': 'off',
      '@typescript-eslint/no-extraneous-class': 'off',
    },
  },
  {
    // Tests use non-null assertions on values the test itself just checked.
    files: ['**/__tests__/**', '**/*.spec.ts'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/unbound-method': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off', // expect.objectContaining() returns any
    },
  },
  {
    // The engine must stay a pure TypeScript module: no framework, database, HTTP or I/O
    // code, and no imports from the rest of the app.
    files: ['src/engine/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@nestjs/*',
                '@prisma/*',
                'mongoose',
                'express',
                'node:*',
                'fs',
                'http',
                'https',
              ],
              message: 'The engine must stay pure: no framework, database, HTTP or I/O imports.',
            },
            {
              group: ['../*'],
              message: 'The engine may only import from inside src/engine.',
            },
          ],
        },
      ],
    },
  },
  {
    // Engine tests live one folder down, so "../" is still inside the engine.
    files: ['src/engine/__tests__/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['../../*'], message: 'Engine tests may only import the engine.' }] },
      ],
    },
  },
);
