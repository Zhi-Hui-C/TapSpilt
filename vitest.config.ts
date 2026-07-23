import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Mirror the "@/..." path aliases from tsconfig.json.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\/assets\//, replacement: `${path.resolve(__dirname, 'assets')}/` },
      { find: /^@\//, replacement: `${path.resolve(__dirname, 'src')}/` },
    ],
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
