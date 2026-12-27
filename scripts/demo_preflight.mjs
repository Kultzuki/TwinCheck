#!/usr/bin/env node
/**
 * TwinCheck Offline & Demonstration Preflight Check
 *
 * Confirms that every local satellite asset, map context layer, validation bundle,
 * production Next.js build, and isolated SQLite database capability is ready before
 * an offline demonstration or judging session.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const APP_DIR = path.join(REPO_ROOT, "app");
const PUBLIC_DATA = path.join(APP_DIR, "public", "data");

let failures = 0;
let warnings = 0;

function pass(label, detail = "") {
  console.log(`  [PASS] ${label}${detail ? ` — ${detail}` : ""}`);
}
function warn(label, detail = "") {
  warnings++;
  console.log(`  [WARN] ${label}${detail ? ` — ${detail}` : ""}`);
}
function fail(label, detail = "") {
  failures++;
  console.error(`  [FAIL] ${label}${detail ? ` — ${detail}` : ""}`);
}

console.log("\nTwinCheck Offline & Demonstration Preflight Check");
console.log("=================================================\n");

// 1. Runtime & SQLite
const nodeMajor = Number(process.versions.node.split(".")[0]);
if (nodeMajor >= 22) {
  pass("Node.js runtime", `v${process.versions.node} (built-in node:sqlite available)`);
} else {
  fail("Node.js runtime", `v${process.versions.node} (Node 22+ required for node:sqlite)`);
}

// 2. Production Next.js build
const buildIdPath = path.join(APP_DIR, ".next", "BUILD_ID");
if (fs.existsSync(buildIdPath)) {
  pass("Production Next.js build", `BUILD_ID=${fs.readFileSync(buildIdPath, "utf8").trim()}`);
} else {
  fail("Production Next.js build", "Missing app/.next/BUILD_ID — run: cd app && npm run build");
}

// 3. Core offline JSON bundles
const requiredJson = [
  "cases_manifest.json",
  "validation.json",
  "watchdog_eval.json",
  "context/mdd_basemap.json",
  "context/parks.geojson",
  "context/rivers.geojson",
  "context/roads.geojson",
];
for (const rel of requiredJson) {
  const full = path.join(PUBLIC_DATA, rel);
  if (!fs.existsSync(full)) {
    fail(`Asset ${rel}`, "File missing");
    continue;
  }
  try {
    JSON.parse(fs.readFileSync(full, "utf8"));
    const kb = Math.round(fs.statSync(full).size / 1024);
    pass(`Asset ${rel}`, `${kb} KB`);
  } catch {
    fail(`Asset ${rel}`, "Invalid JSON");
  }
}

const basemapImg = path.join(PUBLIC_DATA, "context", "mdd_basemap.webp");
if (fs.existsSync(basemapImg)) {
  pass("Regional basemap image", `${Math.round(fs.statSync(basemapImg).size / 1024)} KB`);
} else {
  fail("Regional basemap image", "Missing context/mdd_basemap.webp");
}

// 4. Verify all 29 cases and every referenced satellite image asset
const manifestPath = path.join(PUBLIC_DATA, "cases_manifest.json");
if (fs.existsSync(manifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const cases = manifest.cases || [];
  let missingAssets = 0;
  let checkedImages = 0;

  for (const c of cases) {
    const caseJsonPath = path.join(PUBLIC_DATA, "cases", c.id, "case.json");
    if (!fs.existsSync(caseJsonPath)) {
      fail(`Case ${c.id}`, "Missing case.json");
      continue;
    }
    const detail = JSON.parse(fs.readFileSync(caseJsonPath, "utf8"));
    const urls = [
      c.thumb,
      detail.bounds?.wide_pre_image,
      detail.bounds?.wide_post_image,
      detail.alert_crops?.pre,
      detail.alert_crops?.post,
      ...(detail.observations || []).flatMap((o) => [o.image, o.thumb, o.overlay].filter(Boolean)),
      ...(detail.twins || []).flatMap((t) => [t.pre_image, t.post_image].filter(Boolean)),
    ].filter(Boolean);

    for (const u of urls) {
      const diskPath = path.join(APP_DIR, "public", u.replace(/^\//, ""));
      checkedImages++;
      if (!fs.existsSync(diskPath)) {
        missingAssets++;
      }
    }
  }

  if (cases.length === 29 && missingAssets === 0) {
    pass("All 29 operational cases & imagery", `${checkedImages} referenced satellite images verified on disk`);
  } else {
    fail("Operational cases & imagery", `${cases.length} cases found, ${missingAssets} missing image files`);
  }

  // Confirm key curated demo cases exist
  const requiredDemoIds = ["MDD-1245", "MDD-3087", "MDD-1197", "MDD-0235", "MDD-0093", "MDD-2990", "MDD-0535"];
  const idSet = new Set(cases.map((c) => c.id));
  const missingDemo = requiredDemoIds.filter((id) => !idSet.has(id));
  if (missingDemo.length === 0) {
    pass("Curated demonstration cases (Paths A–F)", requiredDemoIds.join(", "));
  } else {
    fail("Curated demonstration cases", `Missing: ${missingDemo.join(", ")}`);
  }
}

// 5. Verify local fonts exist (zero Google Fonts CDN dependency)
const interFont = path.join(APP_DIR, "node_modules", "@fontsource", "inter", "400.css");
const monoFont = path.join(APP_DIR, "node_modules", "@fontsource", "jetbrains-mono", "400.css");
if (fs.existsSync(interFont) && fs.existsSync(monoFont)) {
  pass("Offline typography bundles", "@fontsource/inter & @fontsource/jetbrains-mono present");
} else {
  fail("Offline typography bundles", "Missing local @fontsource fonts — run npm install");
}

// 6. Verify isolated Normal vs Demo SQLite databases
const dataDir = path.join(APP_DIR, "data");
fs.mkdirSync(dataDir, { recursive: true });
const normalDbPath = path.resolve(process.env.TWINCHECK_DB_PATH || path.join(dataDir, "twincheck.db"));
const demoDbPath = path.resolve(process.env.TWINCHECK_DEMO_DB_PATH || path.join(dataDir, "twincheck.demo.db"));

if (normalDbPath === demoDbPath) {
  fail("Workspace DB isolation", "Normal and demonstration database paths are identical!");
} else {
  try {
    const dbNorm = new DatabaseSync(normalDbPath);
    dbNorm.exec("PRAGMA quick_check;");
    const normEvents = dbNorm
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='review_events'")
      .get()
      ? dbNorm.prepare("SELECT COUNT(*) as c FROM review_events").get().c
      : 0;
    dbNorm.close();

    const dbDemo = new DatabaseSync(demoDbPath);
    dbDemo.exec("PRAGMA quick_check;");
    const demoEvents = dbDemo
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='review_events'")
      .get()
      ? dbDemo.prepare("SELECT COUNT(*) as c FROM review_events").get().c
      : 0;
    dbDemo.close();

    pass(
      "SQLite workspace isolation",
      `normal=${path.basename(normalDbPath)} (${normEvents} events) | demo=${path.basename(demoDbPath)} (${demoEvents} events)`
    );
    if (demoEvents > 0) {
      warn(
        "Demonstration database state",
        `Demo workspace currently has ${demoEvents} leftover event(s). Click 'Reset demo' in the UI before judging.`
      );
    }
  } catch (err) {
    fail("SQLite database check", err instanceof Error ? err.message : String(err));
  }
}

console.log("\n-------------------------------------------------");
if (failures === 0) {
  console.log(`PREFLIGHT READY (${warnings} warning${warnings === 1 ? "" : "s"}).`);
  console.log("Start TwinCheck offline with: cd app && npm run start");
  console.log("Open demo workspace at:      http://localhost:3000/?workspace=demo\n");
  process.exit(0);
} else {
  console.error(`PREFLIGHT FAILED (${failures} failure${failures === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}).`);
  process.exit(1);
}
