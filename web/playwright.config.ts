import { defineConfig, devices } from '@playwright/test';

// How a text is drawn, straight in `tests`.
const DRAWING = /\/tests\/[^/]+\.spec\.ts$/;
// Of the rest only what is known to differ between browsers.
const IN_THREE_BROWSERS = ['window/still.spec.ts', 'writing/fit.spec.ts'];

export default defineConfig({
  testDir: 'tests',
  forbidOnly: true,
  // The tests measure how long a post blocks the page, so nothing else may run beside them.
  workers: 1,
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
    {
      name: 'firefox',
      testMatch: [DRAWING, ...IN_THREE_BROWSERS],
      use: devices['Desktop Firefox'],
    },
    {
      name: 'webkit',
      testMatch: [DRAWING, ...IN_THREE_BROWSERS],
      // Playwright puts a style into the page for a screenshot, which the policy refuses in WebKit.
      use: { ...devices['Desktop Safari'], bypassCSP: true },
    },
    ...['board', 'first', 'window', 'writing'].map((name) => ({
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
