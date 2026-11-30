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
  test: { include: ['packages/*/src/**/*.test.ts'], passWithNoTests: false },
});
