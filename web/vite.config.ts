// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { globSync } from 'node:fs';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { type CSSOptions, defineConfig } from 'vite';

type PostCss = Exclude<NonNullable<CSSOptions['postcss']>, string>;

// After a finger a browser goes on as if a pointer still rested there. So `:hover` holds only where
// there is a mouse. What stands in the same rule beside it holds everywhere.
const hoverNeedsMouse: NonNullable<PostCss['plugins']>[number] = {
  postcssPlugin: 'hover-needs-mouse',
  Once(root, { AtRule }) {
    root.walkRules(/:hover/, (rule) => {
      const never = rule.selector.replaceAll(':hover', ':not(*)');
      rule.replaceWith(
        new AtRule({ name: 'media', params: '(hover: hover)', nodes: [rule.clone()] }),
        new AtRule({
          name: 'media',
          params: 'not (hover: hover)',
          nodes: [rule.clone({ selector: never })],
        }),
      );
    });
  },
};

// `vite build` makes the application, `vite build --mode tests` the pages that only tests open.
export default defineConfig(({ mode }) => ({
  root: mode === 'tests' ? 'tests' : '.',
  plugins: [svelte()],
  css: { postcss: { plugins: [hoverNeedsMouse] } },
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
