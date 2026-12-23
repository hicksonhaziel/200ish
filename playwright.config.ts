import { defineConfig } from '@playwright/test'

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
export default defineConfig({
  testDir: './e2e',
  timeout: 45000,
  expect: { timeout: 7500 },
  workers: 2,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4187/',
    launchOptions: executablePath ? { executablePath } : {},
    viewport: { width: 1366, height: 768 },
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --port 4187 --strictPort',
    url: 'http://127.0.0.1:4187/',
    reuseExistingServer: false,
  },
})
