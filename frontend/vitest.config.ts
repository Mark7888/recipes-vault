import { defineConfig } from 'vitest/config';

// Kept apart from vite.config.ts so tests load neither the PWA plugin nor the
// chunking rules, which only matter to a production build.
export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'node',
    mockReset: true,
  },
});
