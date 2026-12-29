import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  workers: 3,
  use: { baseURL: 'http://localhost:5199', viewport: { width: 1280, height: 800 } },
  // A separate build, so the tests can run while the dev server is open.
  webServer: { command: 'npx vite build --mode e2e --outDir dist-e2e && npx vite preview --outDir dist-e2e --port 5199 --strictPort', url: 'http://localhost:5199', reuseExistingServer: false },
});
