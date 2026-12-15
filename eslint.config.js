import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'coverage/**', 'android/**', 'ios/**', 'functions/lib/**', 'functions/node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // Katman kuralı: simülasyon (core) reklam/ağ koduna bağlanamaz (şartname §17).
      'no-restricted-imports': 'off',
    },
  },
  {
    files: ['src/core/**/*.ts', 'src/ships/**/*.ts', 'src/world/**/*.ts', 'src/rules/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['**/services/**', '**/ui/**', '**/audio/**'], message: 'Simülasyon/kurallar katmanı services, ui veya audio katmanını import edemez (şartname §17).' }] },
      ],
    },
  },
);
