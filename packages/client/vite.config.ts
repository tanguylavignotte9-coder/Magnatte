import { defineConfig } from 'vite';

export default defineConfig({
  build: { outDir: 'dist', emptyOutDir: true },
  server: { proxy: { '/ws': { target: 'ws://127.0.0.1:3000', ws: true } } },
});
