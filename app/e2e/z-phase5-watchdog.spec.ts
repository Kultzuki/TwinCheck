import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SHOTS_DIR = path.join(process.cwd(), "test-results", "screenshots", "phase5");

test.beforeAll(() => {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
});

test.describe("TwinCheck Phase 5 — Watchdog & Tamper-Evident Audit Trail", () => {
  test("1. MDD-1245 headline workflow: early Sept 1 dismissal -> Sept 2 preliminary -> Sept 10 reopen -> queue -> fresh decision -> audit verify & tamper detection", async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await page.goto("/cases/MDD-1245");
    await expect(
      page.getByRole("heading", { name: /Possible forest clearing/i })
    ).toBeVisible();

    // 1. Move historical timeline slider to 2025-09-01 (index 0)
    const slider = page.getByRole("slider", { name: /Select historical review date/i });
    await slider.fill("0");
    await expect(page.getByText(/Historical view \(September 1, 2025\)/i)).toBeVisible();
    // Anti-leakage: retrospective provider withdrawal percentage must be hidden on Sept 1
    await expect(page.getByText(/withdrew 95%/i)).toHaveCount(0);

    // 2. Dismiss on Sept 1 for cloud_or_shadow
    await page.getByRole("button", { name: /Dismiss this alert/i }).click();
    await page.getByLabel(/Why did you make this decision/i).fill(
      "Alert day imagery is unavailable/unclear; dismissing pending future clear views."
    );
    await page.getByRole("button", { name: "Save dismissal" }).click();
    await expect(page.getByText(/Decision saved to review history/i)).toBeVisible();

    // 3. Watchdog panel is now visible; advance to next observation (Sept 2) and check
    await expect(page.getByText(/Watchdog monitoring · Historical replay/i)).toBeVisible();
    await page.getByRole("button", { name: /View next satellite observation/i }).click();
    await page.getByRole("button", { name: /Check for new evidence/i }).click();
    await expect(
      page.locator("#watchdog-section").getByText(/Early sign seen, but not yet strong enough to reopen/i)
    ).toBeVisible();

    await page.screenshot({ path: `${SHOTS_DIR}/01_mdd1245_watchdog_monitoring_sep2.png` });

    // 4. Advance to next usable image (Sept 10) and run Watchdog -> REOPENS!
    await page.getByRole("button", { name: /Advance to next usable image/i }).click();
    await page.getByRole("button", { name: /Check for new evidence/i }).click();

    await expect(page.getByText(/Reopened by Watchdog/i).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: /This alert needs another look/i })).toBeVisible();
    await expect(page.getByText("What you expected", { exact: true })).toBeVisible();
    await expect(page.getByText("What changed", { exact: true })).toBeVisible();
    await expect(page.getByText("Why it returned", { exact: true })).toBeVisible();

    await page.evaluate(() => window.scrollTo(0, 260));
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS_DIR}/02_mdd1245_reopened_banner.png` });

    // Responsive check of reopened banner on mobile width (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS_DIR}/02b_mdd1245_reopened_mobile_390x844.png` });
    await page.setViewportSize({ width: 1440, height: 900 });

    // 5. Return to Alerts queue -> verify MDD-1245 is surfaced as Reopened!
    await page.goto("/");
    await expect(page.getByText(/1 alert reopened by Watchdog/i)).toBeVisible();
    await page.getByRole("button", { name: /Show reopened alerts/i }).click();
    await expect(page.getByText("MDD-1245").first()).toBeVisible();
    await page.screenshot({ path: `${SHOTS_DIR}/03_alerts_queue_reopened.png` });

    // 6. Re-open MDD-1245, record a fresh human decision (Flag for investigation)
    await page.goto("/cases/MDD-1245");
    await page.getByRole("button", { name: /Flag for investigation/i }).click();
    await page.getByLabel(/Why did you make this decision/i).fill(
      "Re-reviewed after Watchdog reopening; Sept 10 clear imagery confirms two cleared patches."
    );
    await page.getByRole("button", { name: /Save flag for investigation/i }).click();
    await expect(page.getByText(/Decision saved to review history/i)).toBeVisible();

    // 7. Verify stored review history passes SHA-256 verification
    await page.getByRole("button", { name: /Verify review history/i }).click();
    await expect(page.getByText(/Review history verified/i)).toBeVisible();
    await page.screenshot({ path: `${SHOTS_DIR}/04_audit_verified_success.png` });

    // 8. Test isolated tamper detection -> MUST report "Changes detected" without modifying DB
    await page.getByRole("button", { name: /Test tamper detection/i }).click();
    await expect(page.getByText(/Changes detected/i)).toBeVisible();
    await expect(page.getByText(/no longer matches its saved integrity record/i)).toBeVisible();
    await page.screenshot({ path: `${SHOTS_DIR}/05_audit_tamper_detected.png` });

    // 9. Confirm export JSON has tamper_evident_hash_chain: true and passes /api/audit/verify
    const expRes = await request.get("/api/cases/MDD-1245/export");
    expect(expRes.ok()).toBeTruthy();
    const expJson = await expRes.json();
    expect(expJson.audit_integrity.tamper_evident_hash_chain).toBe(true);
    expect(expJson.review_history.length).toBeGreaterThanOrEqual(4);

    const verRes = await request.post("/api/audit/verify", {
      data: { export_data: expJson },
    });
    expect(verRes.ok()).toBeTruthy();
    const verJson = await verRes.json();
    expect(verJson.valid).toBe(true);

    expect(consoleErrors).toEqual([]);
  });

  test("2. MDD-0093 hold wake-up on Aug 31 + Review History & Research pages", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await page.goto("/cases/MDD-0093");
    const slider = page.getByRole("slider", { name: /Select historical review date/i });
    await slider.fill("0");
    await expect(page.getByText(/Historical view \(August 16, 2025\)/i)).toBeVisible();

    // Place on hold for insufficient_imagery
    await page.getByRole("button", { name: /Wait for more evidence/i }).click();
    await page.getByLabel(/Why did you make this decision/i).fill(
      "Site is completely covered by cloud on August 16; holding for clear satellite passes."
    );
    await page.getByRole("button", { name: /Save wait for evidence/i }).click();
    await expect(page.getByText(/Decision saved to review history/i)).toBeVisible();

    // Advance twice to reach Aug 31 (usable image) -> wakes up even though reading is still possible_loss!
    await page.getByRole("button", { name: /Advance to next usable image/i }).click();
    await page.getByRole("button", { name: /Advance to next usable image/i }).click();
    await page.getByRole("button", { name: /Check for new evidence/i }).click();
    await expect(page.getByText(/New clear satellite images are ready for your review/i).first()).toBeVisible();

    // Inspect Review History page + Research & Results Watchdog section
    await page.goto("/history");
    await expect(page.getByText(/Verify tamper-evident audit trail/i)).toBeVisible();
    await page.screenshot({ path: `${SHOTS_DIR}/06_history_page_verifier.png` });

    await page.goto("/validation");
    await expect(page.getByText(/How Watchdog behaves across archived alert timelines/i)).toBeVisible();
    await page.screenshot({ path: `${SHOTS_DIR}/07_validation_watchdog_eval.png` });

    await page.goto("/how-it-works");
    await expect(
      page.getByText(/When you dismiss an alert, TwinCheck remembers why/i)
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });
});
