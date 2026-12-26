import { mergeConfig } from 'vitest/config';
import e2e from './vitest.config.e2e.js';

// Unitários e e2e juntos: a cobertura considera os dois.
export default mergeConfig(e2e, {
  test: {
    include: ['**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // main.ts só roda fora dos testes; data-source.ts é só configuração, e as
      // migrations são geradas.
      exclude: ['src/**/*.spec.ts', 'src/main.ts', 'src/database/**'],
      reporter: ['text', 'lcov'],
      // O valor medido em 24/12/2026 é 100%; 0,5 ponto é a folga (CONSTRAINTS.md).
      thresholds: { lines: 99.5 },
    },
  },
});
