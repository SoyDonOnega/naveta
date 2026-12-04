// Tests run the real server on a temporary copy of demo/, one at a time,
// in Chromium (the browser inside most agent panels).
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  workers: 1,
  timeout: 60_000,
  reporter: process.env.CI ? 'github' : 'list',
  use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 811 } },
})
