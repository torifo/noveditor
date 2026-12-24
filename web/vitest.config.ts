import { defineConfig } from 'vitest/config'
import { svelte } from '@sveltejs/vite-plugin-svelte'

// Vitest config (separate from vite.config.ts so the PWA wave can own vite.config.ts later).
// jsdom provides a working `localStorage` for the repository round-trip / self-heal tests.
export default defineConfig({
  plugins: [svelte({ hot: false })],
  resolve: { conditions: ['browser'] }, // or Svelte resolves to its server build, which can't mount
  test: {
    environment: 'jsdom',
    include: ['src/**/*.{test,spec}.{ts,js}'],
  },
})
