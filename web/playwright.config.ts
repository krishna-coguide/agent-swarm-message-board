// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { defineConfig, devices } from '@playwright/test';

// How a text is drawn, straight in `tests`.
const DRAWING = /\/tests\/[^/]+\.spec\.ts$/;
// What a browser lays out, clicks, copies or loads differs between them. The tree of a post does
// not, nor most of what a page does: the rest of the tests asks only Chromium.
const IN_THREE_BROWSERS = [
  ...['formula', 'hostile', 'keyboard', 'long', 'seen', 'twice', 'worker'],
  ...['choosing/still', 'feeds/naming', 'feeds/offered', 'feeds/open-sentence', 'feeds/twice'],
  ...[
    'first/caret',
    'jump/finished',
    'window/second',
    'window/still',
    'writing/fit',
    'writing/where',
  ],
].map((name) => `${name}.spec.ts`);

// Some systems smooth letters with coloured rims, and Chromium does not always draw those the same at
// the edge of a field. Two pictures of the same letters would differ.
const CHROMIUM = {
  ...devices['Desktop Chrome'],
  launchOptions: { args: ['--disable-lcd-text'] },
};

export default defineConfig({
  testDir: 'tests',
  forbidOnly: true,
  fullyParallel: true,
  // The machine that checks every change has four cores.
  workers: 4,
  // The system picks the free ports, so two worktrees never test each other's build.
  webServer: [
    {
      command: 'vite preview --mode tests --host 127.0.0.1 --port 0',
      wait: { stdout: /127\.0\.0\.1:(?<QUALM_WEB_PORT>\d+)/ },
    },
    {
      command: 'vite preview --host 127.0.0.1 --port 0',
      wait: { stdout: /127\.0\.0\.1:(?<QUALM_APP_PORT>\d+)/ },
    },
  ],
  use: { baseURL: `http://127.0.0.1:${process.env.QUALM_WEB_PORT}` },
  projects: [
    { name: 'chromium', testMatch: DRAWING, use: CHROMIUM },
    { name: 'firefox', testMatch: IN_THREE_BROWSERS, use: devices['Desktop Firefox'] },
    {
      name: 'webkit',
      testMatch: IN_THREE_BROWSERS,
      // Playwright puts a style into the page for a screenshot, which the policy refuses in WebKit.
      use: { ...devices['Desktop Safari'], bypassCSP: true },
    },
    ...[
      'board',
      'choosing',
      'feeds',
      'files',
      'first',
      'jump',
      'place',
      'somebody',
      'topics',
      'unheard',
      'window',
      'writing',
    ].map((name) => ({
      name,
      testMatch: `${name}/*.spec.ts`,
      use: CHROMIUM,
    })),
    {
      name: 'app',
      testMatch: 'app/*.spec.ts',
      use: {
        // One of these tests starts WebKit by itself, and that refuses the argument above.
        ...devices['Desktop Chrome'],
        baseURL: `http://127.0.0.1:${process.env.QUALM_APP_PORT}`,
        // Whether something was yesterday is no matter of where the machine stands.
        timezoneId: 'UTC',
      },
    },
  ],
});
