import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    setupFiles: ['./test/setup-env.ts'],
    // Each file starts its own in-memory PostgreSQL and applies every migration; with several files at once that
    // takes a while on a busy machine, so allow for it.
    hookTimeout: 60_000,
    testTimeout: 30_000,
  },
});
