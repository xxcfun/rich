import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  timeout: 60000,
  use: {
    channel: process.env.PW_CHANNEL ?? 'chrome',
    baseURL: 'http://127.0.0.1:4182',
    viewport: { width: 1440, height: 980 },
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4182 --strictPort',
    url: 'http://127.0.0.1:4182',
    reuseExistingServer: true,
  },
})
