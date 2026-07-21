import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/cli/index.ts'],
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  outDir: 'dist',
  splitting: false,
  sourcemap: true,
  clean: true,
  dts: true,
  shims: true,
  // Remotion + React stay runtime-resolved (optional deps, loaded via dynamic import).
  external: ['@remotion/bundler', '@remotion/renderer', 'remotion', 'react', 'react-dom'],
});
