import { globSync } from 'node:fs';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

// `vite build` makes the application, `vite build --mode tests` the pages that only tests open.
export default defineConfig(({ mode }) => ({
  root: mode === 'tests' ? 'tests' : '.',
  plugins: [svelte()],
  build: {
    outDir: 'dist',
    // A small file inside the page would be a `data:` address, which the policy refuses.
    assetsInlineLimit: 0,
    rolldownOptions: mode === 'tests' ? { input: globSync('tests/*/index.html') } : {},
  },
  preview: {
    // The policy the server sends, so that what it refuses fails here first.
    headers: {
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' https:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    },
  },
  worker: { format: 'es' },
}));
