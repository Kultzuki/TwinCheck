import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const AFTER_DIR = path.join(process.cwd(), "test-results", "screenshots", "phase4_5");

test.beforeAll(() => {
  fs.mkdirSync(AFTER_DIR, { recursive: true });
});

test.describe("TwinCheck Phase 4.5 Redesigned UX Verification", () => {
  test("1. Offline operation, Alerts home clarity, filters, sorting, priority explanation, and overview map", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const externalRequests: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (
        url.startsWith("http://127.0.0.1:3005") ||
        url.startsWith("http://localhost:3005") ||
        url.startsWith("data:") ||
        url.startsWith("blob:")
      ) {
        return route.continue();
      }
      externalRequests.push(url);
      return route.abort();
    });

    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Review forest alerts with dated satellite evidence/i })
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Start reviewing/i })
    ).toBeVisible();

    // FirstVisitIntro appears after hydration, when client handlers are attached.
    await expect(page.getByRole("button", { name: "Skip introduction" })).toBeVisible();
    const urgent = page.getByRole("button", { name: /Urgent alerts 10/i });
    await urgent.click();
    await expect(page.getByText("Showing 10 of 29 alerts")).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(10);
    await expect(page).toHaveURL(/urgent=1/);
    await page.reload();
    await expect(urgent).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: /Remove filter Urgent priority/ }).click();
    await expect(page.getByText("Showing 29 of 29 alerts")).toBeVisible();

    // Expand dataset breakdown & priority ordering explanation
    await page.getByRole("button", { name: /View dataset breakdown/i }).click();
    await expect(page.getByText(/Priority is NOT a probability/i)).toBeVisible();
    await page.getByRole("button", { name: /Hide dataset breakdown/i }).click();

    // Expand per-card priority breakdown
    await page.getByRole("button", { name: /Why is this urgent priority/i }).first().click();
    await expect(page.getByText(/Ordering guide only/i).first()).toBeVisible();

    // Search & URL persistence
    await page.getByLabel("Search alerts").fill("Tambopata");
    await expect(page.getByText(/Tambopata National Reserve/i).first()).toBeVisible();
    await page.getByLabel("Search alerts").fill("MDD-1245");
    await expect(page.getByText("Showing 1 of 29 alerts")).toBeVisible();
    await page.getByRole("button", { name: /Clear all filters/i }).click();
    await expect(page.getByText("Showing 29 of 29 alerts")).toBeVisible();

    // Capture top of Alerts Home (clean hero + summary + list + map)
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${AFTER_DIR}/01_alerts_home_1440x900.png` });

    expect(externalRequests).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("2. MDD-0235: Tambopata reserve clearing — Before/After default, map polygon, discrepancy notice, Flag for investigation, JSON & Print", async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await page.goto("/cases/MDD-0235");
    await expect(
      page.getByRole("heading", {
        name: /Possible forest clearing in Tambopata National Reserve/i,
      })
    ).toBeVisible();
    await expect(page.getByText("2.08 ha").first()).toBeVisible();
    await expect(page.getByText("4.12 ha").first()).toBeVisible();

    // Opens on Before & After by default!
    await expect(
      page.getByRole("slider", { name: /Before and after comparison divider/i })
    ).toBeVisible();
    await page.getByRole("button", { name: "Highlight change" }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${AFTER_DIR}/02_workspace_mdd0235_compare_1440x900.png` });

    // Test Side-by-side & Single modes
    await page.getByRole("button", { name: "Side by side" }).click();
    await expect(page.getByText("Before", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("After", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Slider" }).click();

    // Switch to Explore on Map & Draw Notes and draw a polygon
    await page.getByRole("tab", { name: /Explore on Map & Draw Notes/i }).click();
    await expect(page.locator('[data-map-ready="true"]')).toBeVisible();
    await page.getByRole("button", { name: "Mark on map" }).click();
    await page.getByRole("button", { name: /Draw custom area/i }).click();

    const mapCanvas = page.locator("canvas.maplibregl-canvas");
    await mapCanvas.scrollIntoViewIfNeeded();
    const box = await mapCanvas.boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;
    await page.mouse.click(cx - 25, cy - 25);
    await page.mouse.click(cx + 25, cy - 25);
    await page.mouse.click(cx + 25, cy + 25);
    await page.mouse.click(cx - 25, cy + 25);
    await page.getByRole("button", { name: "Finish shape" }).click();

    await page.getByPlaceholder(/e.g. Cleared riverbank/i).fill("Active creek clearing");
    await page.getByRole("button", { name: "Save note" }).click();
    await expect(page.getByText(/Saved map note/i)).toBeVisible();

    // Verify respectful discrepancy notice when clicking Dismiss on strong loss evidence
    await page.getByRole("button", { name: /Dismiss this alert/i }).click();
    await expect(
      page.getByText(/Available satellite evidence currently suggests forest loss here/i)
    ).toBeVisible();
    await page.screenshot({ path: `${AFTER_DIR}/03_decision_discrepancy_1440x900.png` });

    // Switch to Flag for investigation and submit
    await page.getByRole("button", { name: /Flag for investigation/i }).click();
    await page.getByLabel("Choose a reason").selectOption("suspected_mining");
    // Readable evidence citations (no raw keys like radar:supports_loss)
    await expect(
      page.getByText(/Cloud-penetrating radar also suggests canopy loss/i)
    ).toBeVisible();

    await page
      .getByLabel("Why did you make this decision?")
      .fill("Clear 2.08 ha forest removal along the creek inside Tambopata Reserve confirmed by radar and nearby forests.");
    await page.getByRole("button", { name: "Save flag for investigation" }).click();
    await expect(page.getByText(/Decision saved to review history/i)).toBeVisible();

    // Verify JSON export & Print layout
    const exportRes = await request.get("http://127.0.0.1:3005/api/cases/MDD-0235/export");
    expect(exportRes.status()).toBe(200);
    const json = await exportRes.json();
    expect(json.workflow_state.status).toBe("escalated");
    expect(json.annotations.length).toBeGreaterThanOrEqual(1);

    await page.emulateMedia({ media: "print" });
    await expect(
      page.getByText(/Possible forest clearing in Tambopata National Reserve \(MDD-0235\)/i)
    ).toBeVisible();
    await page.emulateMedia({ media: "screen" });
    expect(consoleErrors).toEqual([]);
  });

  test("3. MDD-1245: Historical replay anti-leakage, separate inside vs nearby loss, and early Wait decision", async ({
    page,
  }) => {
    await page.goto("/cases/MDD-1245");
    await expect(page.getByText("0.52 ha").first()).toBeVisible();
    await expect(page.getByText("1.40 ha").first()).toBeVisible();
    await expect(page.getByText(/Later provider update/i)).toBeVisible();

    // Rewind timeline to September 1, 2025
    const slider = page.getByLabel("Select historical review date");
    await slider.fill("0");
    await slider.dispatchEvent("change");

    await expect(page.getByText(/Historical view \(September 1, 2025\)/i)).toBeVisible();
    await expect(page.getByText(/More evidence needed/i).first()).toBeVisible();
    // Retrospective withdrawal banner MUST be hidden in historical replay
    await expect(page.getByText(/withdrew 95%/i)).toHaveCount(0);

    // Record early Wait for more evidence decision
    await page.getByRole("button", { name: /Wait for more evidence/i }).click();
    await page
      .getByLabel("Why did you make this decision?")
      .fill("On September 1 there are no clear post-alert satellite views yet; waiting for clear imagery.");
    await page.getByRole("button", { name: "Save wait for evidence" }).click();
    await expect(page.getByText(/Decision saved to review history/i)).toBeVisible();

    // Return to latest date
    await page.getByRole("button", { name: "Return to latest" }).click();
    await expect(page.getByText(/Later provider update/i)).toBeVisible();
  });

  test("4. MDD-1197: Signature Nearby Forests comparison explains seasonal browning", async ({
    page,
  }) => {
    await page.goto("/cases/MDD-1197");
    await expect(
      page.getByRole("heading", { name: /Is this change happening everywhere nearby\?/i })
    ).toBeVisible();
    await expect(
      page.getByText(/comparable forests nearby browned together on the same dates/i)
    ).toBeVisible();

    // Expand NDVI explainer & scientific matching table
    await page.getByRole("button", { name: /How is forest greenness measured/i }).click();
    await expect(page.getByText(/standard index called/i)).toBeVisible();

    await page.getByRole("button", { name: /Why were these selected\?/i }).click();
    await expect(page.getByText(/How comparison forests were matched/i)).toBeVisible();

    await page.locator("#nearby-forests-heading").scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${AFTER_DIR}/04_nearby_forests_mdd1197_1440x900.png` });
  });

  test("5. MDD-2990 (insufficient), MDD-0535 (not forest before + dismiss), and MDD-3412 (withdrawn despite loss)", async ({
    page,
  }) => {
    // MDD-2990: Insufficient evidence
    await page.goto("/cases/MDD-2990");
    await expect(page.getByText(/More evidence needed/i).first()).toBeVisible();
    await expect(page.getByText(/Why are comparison forests unavailable here\?/i)).toBeVisible();

    // MDD-3412: Provider withdrawal despite visible loss
    await page.goto("/cases/MDD-3412");
    await expect(page.getByText("0.28 ha").first()).toBeVisible();
    await expect(page.getByText(/withdrew 81%/i)).toBeVisible();

    // MDD-0535: Previously non-forest river sandbar -> Dismiss & persist
    await page.goto("/cases/MDD-0535");
    await expect(
      page.getByText(/Area was not forest before the alert/i).first()
    ).toBeVisible();
    await page.getByRole("button", { name: /Dismiss this alert/i }).click();
    await page.getByLabel("Choose a reason").selectOption("river_or_sandbar");
    // Form validation check
    await page.getByLabel("Why did you make this decision?").fill("Short");
    await page.getByRole("button", { name: "Save dismissal" }).click();
    await expect(page.getByText(/at least 10 characters/i)).toBeVisible();

    await page
      .getByLabel("Why did you make this decision?")
      .fill("Before-and-after imagery shows an exposed pale river sandbar with zero dense forest beforehand.");
    await page.getByRole("button", { name: "Save dismissal" }).click();
    await expect(page.getByText(/Decision saved to review history/i)).toBeVisible();

    // Verify persistence across reload
    await page.reload();
    await expect(page.getByText("Dismissed").first()).toBeVisible();
  });

  test("6. Review History (/history), How It Works (/how-it-works), and Research & Results (/validation)", async ({
    page,
  }) => {
    // Review History shows previously saved decisions with readable citations
    await page.goto("/history");
    await expect(page.getByRole("heading", { name: "Review history" })).toBeVisible();
    await expect(page.getByText("MDD-0235").first()).toBeVisible();
    await expect(page.getByText("MDD-0535").first()).toBeVisible();
    await expect(page.getByText("Radar supports canopy loss").first()).toBeVisible();
    await page.screenshot({ path: `${AFTER_DIR}/05_review_history_1440x900.png` });

    // How It Works page
    await page.goto("/how-it-works");
    await expect(page.getByRole("heading", { name: "How TwinCheck works" })).toBeVisible();
    await expect(page.getByText("Plain-English glossary")).toBeVisible();
    await page.screenshot({ path: `${AFTER_DIR}/06_how_it_works_1440x900.png` });

    // Research & Results page
    await page.goto("/validation");
    await expect(
      page.getByRole("heading", { name: "How well does TwinCheck work?" })
    ).toBeVisible();
    await expect(page.getByText("90.0%").first()).toBeVisible();
    await expect(page.getByText("0.42%").first()).toBeVisible();

    // Plain-English Glossary & Advanced Scientific Tables disclosures
    await page.getByRole("button", { name: /What do Precision, Recall, F1/i }).click();
    await expect(page.getByText(/Higher precision means fewer false alarms/i)).toBeVisible();

    await page.getByRole("button", { name: /Detailed scientific tables/i }).click();
    await expect(page.getByText(/Complete 80-case public validation ledger/i)).toBeVisible();

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${AFTER_DIR}/07_research_results_1440x900.png` });
  });

  test("7. Responsive layout screenshots (1920x1080, 1280x720 laptop, 834x1112 tablet, 390x844 mobile)", async ({
    page,
  }) => {
    // 1920x1080 Desktop
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/cases/MDD-1245");
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${AFTER_DIR}/08_workspace_desktop_1920x1080.png` });

    // 1280x720 Laptop
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/cases/MDD-1245");
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${AFTER_DIR}/09_workspace_laptop_1280x720.png` });

    // 834x1112 Tablet
    await page.setViewportSize({ width: 834, height: 1112 });
    await page.goto("/cases/MDD-0235");
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${AFTER_DIR}/10_workspace_tablet_834x1112.png` });

    // 390x844 Mobile — Queue + Workspace (verify zero horizontal overflow!)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.waitForTimeout(500);
    const hasHorizOverflowQueue = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasHorizOverflowQueue).toBe(false);
    await page.screenshot({ path: `${AFTER_DIR}/11_queue_mobile_390x844.png` });

    await page.goto("/cases/MDD-0235");
    await page.waitForTimeout(500);
    const hasHorizOverflowCase = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasHorizOverflowCase).toBe(false);
    await page.screenshot({ path: `${AFTER_DIR}/12_workspace_mobile_390x844.png` });
  });
});

test("Review navigation keeps each target clear of the sticky toolbar", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1024, height: 810 });
  await page.goto("/cases/MDD-1245?workspace=demo");
  await expect(page.getByLabel("Select historical review date")).toBeEnabled();
  const nav = page.getByRole("navigation", { name: "Review sections" });
  await expect(nav.getByRole("link")).toHaveCount(5);
  for (const link of await nav.getByRole("link").all()) {
    await link.click();
    const target = page.locator((await link.getAttribute("href"))!);
    await expect(target).toBeInViewport();
    const bar = await nav.boundingBox();
    expect((await target.boundingBox())!.y).toBeGreaterThan(bar!.y + bar!.height);
    await expect(link).toHaveAttribute("aria-current", "location");
  }
});
