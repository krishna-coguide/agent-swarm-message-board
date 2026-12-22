import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  // Until there is an application, the page that the tests drive is all there is to build.
  root: 'tests/page',
  plugins: [svelte()],
  build: { outDir: '../../dist', emptyOutDir: true },
  worker: { format: 'es' },
});
