import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  forbidOnly: true,
  // The tests measure how long a post blocks the page, so nothing else may run beside them.
  workers: 1,
  webServer: {
    // The system picks a free port, so two worktrees never test each other's build.
    command: 'vite preview --host 127.0.0.1 --port 0',
    wait: { stdout: /127\.0\.0\.1:(?<QUALM_WEB_PORT>\d+)/ },
  },
  use: { baseURL: `http://127.0.0.1:${process.env.QUALM_WEB_PORT}` },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ],
});
