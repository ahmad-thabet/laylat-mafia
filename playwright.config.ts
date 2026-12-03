import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  workers: 1,
  use: { baseURL: `http://localhost:${PORT}`, ...devices["Pixel 5"], viewport: { width: 375, height: 760 } },
  webServer: {
    command: `pnpm build && pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}/ar`,
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
    env: { DATABASE_URL: "pglite:memory", CRON_SECRET: "e2e-secret", ADMIN_PASSWORD: "e2e-admin-pw" },
  },
});
