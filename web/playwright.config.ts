import { defineConfig, devices } from '@playwright/test';

// How a text is drawn, straight in `tests`.
const DRAWING = /\/tests\/[^/]+\.spec\.ts$/;
// What a browser lays out, clicks, copies or loads differs between them. The tree of a post does
// not, nor most of what a page does: the rest of the tests asks only Chromium.
const IN_THREE_BROWSERS = [
  ...['formula', 'hostile', 'keyboard', 'long', 'seen', 'worker'],
  ...['window/still', 'writing/fit'],
].map((name) => `${name}.spec.ts`);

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
    { name: 'chromium', testMatch: DRAWING, use: devices['Desktop Chrome'] },
    { name: 'firefox', testMatch: IN_THREE_BROWSERS, use: devices['Desktop Firefox'] },
    {
      name: 'webkit',
      testMatch: IN_THREE_BROWSERS,
      // Playwright puts a style into the page for a screenshot, which the policy refuses in WebKit.
      use: { ...devices['Desktop Safari'], bypassCSP: true },
    },
    ...['board', 'files', 'first', 'somebody', 'topics', 'window', 'writing'].map((name) => ({
      name,
      testMatch: `${name}/*.spec.ts`,
      use: devices['Desktop Chrome'],
    })),
    {
      name: 'app',
      testMatch: 'app/*.spec.ts',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: `http://127.0.0.1:${process.env.QUALM_APP_PORT}`,
      },
    },
  ],
});
