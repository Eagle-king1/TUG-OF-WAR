import { defineConfig, devices } from '@playwright/test';

const onlineEmulatorTest = process.env.FIREBASE_EMULATOR_TEST === 'true';
const devPort = onlineEmulatorTest ? 5174 : 5173;
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${devPort}/`;

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure'
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ],
  ...(process.env.PLAYWRIGHT_BASE_URL
    ? {}
    : {
        webServer: {
          command: onlineEmulatorTest ? 'npm run dev -- --port 5174' : 'npm run dev',
          url: `http://127.0.0.1:${devPort}`,
          reuseExistingServer: !process.env.CI && !onlineEmulatorTest,
          timeout: 30_000
        }
      })
});
