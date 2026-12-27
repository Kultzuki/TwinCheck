import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";

// Use a per-run isolated temp directory for E2E SQLite databases so concurrent
// or multi-machine runs never collide on a hardcoded /tmp path.
const e2eTmpDir =
  process.env.TWINCHECK_E2E_TMPDIR ||
  fs.mkdtempSync(path.join(os.tmpdir(), "twincheck-e2e-"));
const normalDb = path.join(e2eTmpDir, "twincheck_e2e.db");
const demoDb = path.join(e2eTmpDir, "twincheck_e2e.demo.db");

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
    command: "npx next start -p 3005 -H 127.0.0.1",
    env: {
      ...process.env,
      TWINCHECK_DB_PATH: normalDb,
      TWINCHECK_DEMO_DB_PATH: demoDb,
    },
    url: "http://127.0.0.1:3005",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
