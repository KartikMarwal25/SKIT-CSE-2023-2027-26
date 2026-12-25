import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * `test` added this week (Vitest reads its config straight off this file —
 * no separate vitest.config.js needed) for the first genuine cross-page
 * flow tests this app has had: real navigation via `MemoryRouter`, real
 * component rendering via `@testing-library/react`, only `fetch` mocked.
 * `jsdom` is the one new devDependency this requires beyond what the build
 * itself already needed.
 */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
  },
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./src/testSetup.js'],
  },
});
