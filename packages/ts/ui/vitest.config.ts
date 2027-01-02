import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: {
    // Use the automatic runtime so tests don't need an explicit `import React`.
    jsx: 'automatic',
  },
  test: {
    environment: 'jsdom',
    globals: true,
    // Vitest empties css files unless told otherwise; a test reads the themes in this one.
    css: { include: [/theme\.css/] },
    setupFiles: ['./src/test/setup.ts'],
  },
});
