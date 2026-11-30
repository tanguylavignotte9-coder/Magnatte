import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (name: string) =>
  fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@magnatte/shared': src('shared'),
      '@magnatte/simulation': src('simulation'),
    },
  },
  // Délai relevé : les tests de simulation avec négociants (630 véhicules) sont plus lents sur la CI.
  test: { include: ['packages/*/src/**/*.test.ts'], passWithNoTests: false, testTimeout: 60_000 },
});
