import { defineConfig } from '@playwright/test';

const PORT = 3200;

export default defineConfig({
  testDir: 'e2e',
  workers: 3,
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    actionTimeout: 10_000,
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH || undefined,
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    },
  },
  webServer: {
    command: 'npm run build && node e2e/start.js',
    url: `http://localhost:${PORT}/api/health`,
    timeout: 60_000,
    env: { PORT: String(PORT), LOGIN_LIMIT: '1000', STUN_URLS: '' },
  },
});
