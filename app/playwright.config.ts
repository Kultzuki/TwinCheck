import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3005",
    trace: "off",
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command:
      "rm -f /tmp/twincheck_e2e.db* /tmp/twincheck_e2e.demo.db* && TWINCHECK_DB_PATH=/tmp/twincheck_e2e.db TWINCHECK_DEMO_DB_PATH=/tmp/twincheck_e2e.demo.db npx next start -p 3005 -H 127.0.0.1",
    url: "http://127.0.0.1:3005",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
