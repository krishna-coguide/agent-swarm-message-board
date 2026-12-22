import { defineConfig, devices } from '@playwright/test';

// What a browser lays out, clicks, copies or loads differs between them. The tree of a post does
// not: the rest of the tests asks only Chromium.
const IN_THREE_BROWSERS = ['hostile', 'keyboard', 'long', 'seen', 'worker'].map(
  (name) => `${name}.spec.ts`,
);

export default defineConfig({
  testDir: 'tests',
  forbidOnly: true,
  fullyParallel: true,
  // The machine that checks every change has four cores.
  workers: 4,
  webServer: {
    // The system picks a free port, so two worktrees never test each other's build.
    command: 'vite preview --host 127.0.0.1 --port 0',
    wait: { stdout: /127\.0\.0\.1:(?<QUALM_WEB_PORT>\d+)/ },
  },
  use: { baseURL: `http://127.0.0.1:${process.env.QUALM_WEB_PORT}` },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', testMatch: IN_THREE_BROWSERS, use: devices['Desktop Firefox'] },
    { name: 'webkit', testMatch: IN_THREE_BROWSERS, use: devices['Desktop Safari'] },
  ],
});
