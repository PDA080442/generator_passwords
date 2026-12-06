import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';

/** ПР-01.1 / ИНВ-03: Math.random и иные источники «случайности» запрещены в коде генерации. */
const noInsecureRandom = [
  {
    object: 'Math',
    property: 'random',
    message: 'ИНВ-03: используйте rng из generator-core (crypto.getRandomValues).',
  },
];
const noTimeAsRandom = [
  {
    object: 'Date',
    property: 'now',
    message: 'ФТ-01.4: время не может быть источником случайности в ядре.',
  },
  {
    object: 'performance',
    property: 'now',
    message: 'ФТ-01.4: время не может быть источником случайности в ядре.',
  },
];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/dist-ssr/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
      'backend/**',
      'legacy/**',
      'design/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      // ИНВ-04: никакого console.* в коде продукта.
      'no-console': 'error',
      'no-restricted-properties': ['error', ...noInsecureRandom],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
    },
  },
  {
    files: ['packages/generator-core/src/**/*.ts'],
    rules: {
      'no-restricted-properties': ['error', ...noInsecureRandom, ...noTimeAsRandom],
      'no-restricted-globals': [
        'error',
        { name: 'localStorage', message: 'ИНВ-04: ядро не пишет в хранилища.' },
        { name: 'sessionStorage', message: 'ИНВ-04: ядро не пишет в хранилища.' },
        { name: 'indexedDB', message: 'ИНВ-04: ядро не пишет в хранилища.' },
        { name: 'document', message: 'Ядро не зависит от DOM (ТЗ §9).' },
        { name: 'fetch', message: 'Сеть только в модуле hibp через внедряемый fetch (ТЗ §9.4).' },
      ],
    },
  },
  {
    files: ['frontend/src/**/*.{ts,tsx}', 'frontend/test/**/*.{ts,tsx}'],
    plugins: { react, 'react-hooks': reactHooks, 'jsx-a11y': jsxA11y },
    settings: { react: { version: 'detect' } },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...jsxA11y.flatConfigs.recommended.rules,
      // НФТ-БЕЗ-08: dangerouslySetInnerHTML запрещён целиком (исключения — только через ревью).
      'react/no-danger': 'error',
      'react/jsx-no-target-blank': 'error',
      'react/jsx-no-script-url': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[property.name='innerHTML']",
          message: 'XSS: не используйте innerHTML.',
        },
      ],
    },
  },
  {
    // Р-01 / ИНВ-04: в хранилища браузера пишет только модуль настроек (и только настройки).
    files: ['frontend/src/**/*.{ts,tsx}'],
    ignores: ['frontend/src/app/settings.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'localStorage', message: 'Р-01: только app/settings.ts (и только настройки).' },
        { name: 'sessionStorage', message: 'ИНВ-04: секреты не пишутся в хранилища.' },
        { name: 'indexedDB', message: 'ИНВ-04: секреты не пишутся в хранилища.' },
      ],
      'no-restricted-properties': [
        'error',
        ...noInsecureRandom,
        { object: 'window', property: 'localStorage', message: 'Р-01: только app/settings.ts.' },
        { object: 'window', property: 'sessionStorage', message: 'ИНВ-04.' },
      ],
    },
  },
  {
    // ФТ-16.3 / ПР-16.7 / ИНВ-07: сцены изолированы от пароля. Им разрешено импортировать только
    // three, pixi.js и соседние модули scenes/. Ни ядра генерации, ни состояния приложения, ни
    // буфера обмена, ни сети, ни хранилищ.
    files: ['frontend/src/scenes/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(?!three(/|$)|pixi\\.js(/unsafe-eval)?$|\\./)',
              message:
                'ПР-16.7: сцены получают только числа; импорт разрешён лишь three, pixi.js и ./',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'localStorage', message: 'ИНВ-04.' },
        { name: 'sessionStorage', message: 'ИНВ-04.' },
        { name: 'indexedDB', message: 'ИНВ-04.' },
        { name: 'fetch', message: 'ФТ-16.3: сцены не ходят в сеть.' },
        { name: 'XMLHttpRequest', message: 'ФТ-16.3: сцены не ходят в сеть.' },
        { name: 'WebSocket', message: 'ФТ-16.3: сцены не ходят в сеть.' },
      ],
      'no-restricted-properties': [
        'error',
        ...noInsecureRandom,
        { object: 'navigator', property: 'clipboard', message: 'ФТ-16.3.' },
        { object: 'navigator', property: 'sendBeacon', message: 'ФТ-16.3.' },
      ],
    },
  },
  {
    files: ['frontend/public/**/*.js'],
    languageOptions: { sourceType: 'script' },
  },
  {
    files: ['scripts/**/*.mjs'],
    rules: { 'no-console': 'off' },
  },
);
