import { defineConfig, devices } from '@playwright/test';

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
    {
      name: 'chromium',
      testIgnore: ['app/**', 'board/**', 'window/**'],
      use: devices['Desktop Chrome'],
    },
    {
      name: 'firefox',
      testIgnore: ['app/**', 'board/**', /tests\/window\/(?!still)/],
      use: devices['Desktop Firefox'],
    },
    {
      name: 'webkit',
      testIgnore: ['app/**', 'board/**', /tests\/window\/(?!still)/],
      // Playwright puts a style into the page for a screenshot, which the policy refuses in WebKit.
      use: { ...devices['Desktop Safari'], bypassCSP: true },
    },
    { name: 'board', testMatch: 'board/*.spec.ts', use: devices['Desktop Chrome'] },
    { name: 'window', testMatch: 'window/*.spec.ts', use: devices['Desktop Chrome'] },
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
