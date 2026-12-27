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

function canonicalizePath(filePath) {
  const abs = path.resolve(filePath);
  try {
    return fs.realpathSync.native(abs);
  } catch {
    try {
      const parentReal = fs.realpathSync.native(path.dirname(abs));
      return path.join(parentReal, path.basename(abs));
    } catch {
      return abs;
    }
  }
}

function areSameDbFile(pathA, pathB) {
  const canonA = canonicalizePath(pathA);
  const canonB = canonicalizePath(pathB);
  const caseInsensitive = process.platform === "darwin" || process.platform === "win32";
  if (caseInsensitive ? canonA.toLowerCase() === canonB.toLowerCase() : canonA === canonB) {
    return true;
  }
  if (fs.existsSync(canonA) && fs.existsSync(canonB)) {
    const statA = fs.statSync(canonA);
    const statB = fs.statSync(canonB);
    if (statA.dev === statB.dev && statA.ino === statB.ino && statA.ino !== 0) {
      return true;
    }
  }
  return false;
}

/**
 * Verify a local image asset exists and has valid, non-truncated PNG or WebP structure.
 */
function verifyImageFile(diskPath) {
  if (!fs.existsSync(diskPath)) return { ok: false, reason: "missing" };
  const stat = fs.statSync(diskPath);
  if (stat.size < 24) return { ok: false, reason: "too small" };
  const buf = fs.readFileSync(diskPath);
  const ext = path.extname(diskPath).toLowerCase();
  if (ext === ".webp") {
    const riff = buf.subarray(0, 4).toString("ascii");
    const webp = buf.subarray(8, 12).toString("ascii");
    const declaredSize = buf.readUInt32LE(4) + 8;
    if (riff !== "RIFF" || webp !== "WEBP") return { ok: false, reason: "invalid WebP header" };
    if (buf.length < declaredSize) return { ok: false, reason: "truncated WebP payload" };
    return { ok: true };
  }
  if (ext === ".png") {
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (!buf.subarray(0, 8).equals(sig)) return { ok: false, reason: "invalid PNG signature" };
    const ihdr = buf.subarray(12, 16).toString("ascii");
    const tail = buf.subarray(Math.max(0, buf.length - 12));
    if (ihdr !== "IHDR" || !tail.includes(Buffer.from("IEND"))) {
      return { ok: false, reason: "truncated PNG chunks" };
    }
    return { ok: true };
  }
  return { ok: true };
}

function checkSqliteQuickCheck(db, label) {
  const rows = db.prepare("PRAGMA quick_check;").all();
  const nonOk = rows
    .map((r) => String(r.quick_check ?? Object.values(r)[0] ?? ""))
    .filter((v) => v.toLowerCase() !== "ok");
  if (rows.length === 0 || nonOk.length > 0) {
    throw new Error(`${label} failed PRAGMA quick_check: ${nonOk.join("; ") || "empty result"}`);
  }
}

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
const basemapCheck = verifyImageFile(basemapImg);
if (basemapCheck.ok) {
  pass("Regional basemap image", `${Math.round(fs.statSync(basemapImg).size / 1024)} KB (valid WebP)`);
} else {
  fail("Regional basemap image", `context/mdd_basemap.webp (${basemapCheck.reason})`);
}

// 4. Verify all 29 cases and every distinct referenced satellite image asset
const manifestPath = path.join(PUBLIC_DATA, "cases_manifest.json");
if (fs.existsSync(manifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const cases = manifest.cases || [];
  let missingCases = 0;
  let missingAssets = 0;
  let corruptAssets = 0;
  const distinctImages = new Set();

  for (const c of cases) {
    const caseJsonPath = path.join(PUBLIC_DATA, "cases", c.id, "case.json");
    if (!fs.existsSync(caseJsonPath)) {
      missingCases++;
      fail(`Case ${c.id}`, "Missing case.json");
      continue;
    }
    let detail;
    try {
      detail = JSON.parse(fs.readFileSync(caseJsonPath, "utf8"));
    } catch {
      missingCases++;
      fail(`Case ${c.id}`, "Invalid JSON in case.json");
      continue;
    }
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
      distinctImages.add(diskPath);
    }
  }

  for (const diskPath of distinctImages) {
    const check = verifyImageFile(diskPath);
    if (!check.ok) {
      if (check.reason === "missing") missingAssets++;
      else corruptAssets++;
    }
  }

  if (cases.length === 29 && missingCases === 0 && missingAssets === 0 && corruptAssets === 0) {
    pass(
      "All 29 operational cases & imagery",
      `${distinctImages.size} distinct satellite/overlay image files verified and decodable on disk`
    );
  } else {
    fail(
      "Operational cases & imagery",
      `${cases.length} manifest cases, ${missingCases} missing/invalid case.json, ${missingAssets} missing images, ${corruptAssets} corrupted images`
    );
  }

  // Confirm key curated demo cases exist (Path C uses MDD-1741)
  const requiredDemoIds = [
    "MDD-1245",
    "MDD-3087",
    "MDD-1741",
    "MDD-1197",
    "MDD-0235",
    "MDD-0093",
    "MDD-2990",
    "MDD-0535",
  ];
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

if (areSameDbFile(normalDbPath, demoDbPath)) {
  fail("Workspace DB isolation", "Normal and demonstration database paths resolve to the same file!");
} else {
  try {
    const dbNorm = new DatabaseSync(normalDbPath);
    checkSqliteQuickCheck(dbNorm, "Normal DB");
    const normEvents = dbNorm
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='review_events'")
      .get()
      ? dbNorm.prepare("SELECT COUNT(*) as c FROM review_events").get().c
      : 0;
    dbNorm.close();

    const dbDemo = new DatabaseSync(demoDbPath);
    checkSqliteQuickCheck(dbDemo, "Demo DB");
    const demoEvents = dbDemo
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='review_events'")
      .get()
      ? dbDemo.prepare("SELECT COUNT(*) as c FROM review_events").get().c
      : 0;
    dbDemo.close();

    pass(
      "SQLite workspace isolation & integrity",
      `normal=${path.basename(normalDbPath)} (${normEvents} events, quick_check ok) | demo=${path.basename(demoDbPath)} (${demoEvents} events, quick_check ok)`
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
