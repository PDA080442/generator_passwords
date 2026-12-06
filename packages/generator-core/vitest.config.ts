import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    testTimeout: 60_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['text-summary', 'lcov'],
      // ТСТ-01: рекомендация ТЗ — не менее 90 % строк для ядра.
      thresholds: { lines: 90, branches: 85, functions: 90, statements: 90 },
    },
  },
});
