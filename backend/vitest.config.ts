import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    setupFiles: ['./vitest.setup.ts'],
    // Every test sets up the mock answers it relies on, so none can lean on
    // what an earlier test left behind.
    mockReset: true,
  },
});
