import fs from "node:fs";
import path from "node:path";
import type { CaseDetail, CasesManifest } from "./types";

const PUBLIC_DATA_DIR = path.join(process.cwd(), "public", "data");

export function loadCasesManifest(): CasesManifest {
  const file = path.join(PUBLIC_DATA_DIR, "cases_manifest.json");
  return JSON.parse(fs.readFileSync(file, "utf-8")) as CasesManifest;
}

export function loadCaseDetail(caseId: string): CaseDetail | null {
  // Strict allowlist against path traversal
  if (!/^MDD-\d{4}$/.test(caseId)) return null;
  const file = path.join(PUBLIC_DATA_DIR, "cases", caseId, "case.json");
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf-8")) as CaseDetail;
}

export function loadValidationBundle(): Record<string, unknown> {
  const file = path.join(PUBLIC_DATA_DIR, "validation.json");
  return JSON.parse(fs.readFileSync(file, "utf-8")) as Record<string, unknown>;
}

export function loadWatchdogEvaluation(): Record<string, unknown> | null {
  const file = path.join(PUBLIC_DATA_DIR, "watchdog_eval.json");
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf-8")) as Record<string, unknown>;
}
