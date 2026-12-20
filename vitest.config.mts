// vitest config
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    include: ["tests/**/*.test.ts", "src/lib/releases.test.ts"],
    env: { DATABASE_URL: "pglite:memory", CRON_SECRET: "test-secret", ADMIN_PASSWORD: "test-admin-pw" },
  },
});
