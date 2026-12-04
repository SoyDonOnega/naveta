// Tests run the real server on a temporary copy of demo/, one at a time,
// in Chromium (the browser inside most agent panels).
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  workers: 1,
  timeout: 60_000,
  // On CI, a failed test keeps its trace (every step, the page, the network) for the run's artifact.
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 811 }, trace: process.env.CI ? 'retain-on-failure' : 'off' },
})
