import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SHOTS_DIR = path.join(process.cwd(), "test-results", "screenshots", "phase6");

test.beforeAll(() => {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
});

test.describe("TwinCheck Phase 6 — Polish, Guided Tour, Demo Isolation, Accessibility & Reliability", () => {
  test("1. First-visit welcome intro, dismissal persistence, restart from How It Works, and 9-step Guided Tour", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await page.goto("/");
    // First-visit inline welcome intro is visible without blocking access to the queue
    await expect(
      page.getByRole("region", { name: /Welcome to TwinCheck introduction/i })
    ).toBeVisible();
    await expect(page.getByText(/Dismissals can return/i)).toBeVisible();
    await page.screenshot({ path: `${SHOTS_DIR}/01_first_visit_intro_1440x900.png` });

    // Skip introduction and confirm it stays dismissed after reload
    await page.getByRole("button", { name: "Skip introduction" }).click();
    await expect(
      page.getByRole("region", { name: /Welcome to TwinCheck introduction/i })
    ).toHaveCount(0);
    await page.reload();
    await expect(
      page.getByRole("region", { name: /Welcome to TwinCheck introduction/i })
    ).toHaveCount(0);

    // Restart welcome intro & start 9-step guided tour from /how-it-works
    await page.goto("/how-it-works");
    await page.getByRole("button", { name: /Replay welcome intro/i }).click();
    await expect(page.getByRole("dialog", { name: /Welcome to TwinCheck/i })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: /Welcome to TwinCheck/i })).toHaveCount(0);

    // Launch 9-step guided tour (automatically enters isolated Demo Workspace)
    await page.getByRole("button", { name: /Start 9-step guided tour/i }).click();
    await expect(page.getByText(/Guided tour · Step 1 of 9/i)).toBeVisible();
    await expect(page.getByText("Demo workspace", { exact: true })).toBeVisible();
    await page.screenshot({ path: `${SHOTS_DIR}/02_guided_tour_step1_1440x900.png` });

    // Advance to Step 2 -> opens MDD-1245 as of Sept 1 in Demo workspace with zero future leakage
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByText(/Guided tour · Step 2 of 9/i)).toBeVisible();
    await expect(page.getByText(/Historical view \(September 1, 2025\)/i)).toBeVisible();
    await expect(page.getByText(/withdrew 95%/i)).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS_DIR}/03_guided_tour_step2_mdd1245.png` });

    // Previous works cleanly
    await page.getByRole("button", { name: "Previous", exact: true }).click();
    await expect(page.getByText(/Guided tour · Step 1 of 9/i)).toBeVisible();

    // Exit tour cleanly with Escape
    await page.keyboard.press("Escape");
    await expect(page.getByText(/Guided tour · Step/i)).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test("2. Demonstration Workspace isolation, Curated Path B (MDD-3087 false positive), and safe Demo Reset", async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    // Confirm server rejects normal-workspace reset attempts
    const forbiddenRes = await request.post("/api/demo/reset", {
      headers: { "x-twincheck-workspace": "normal" },
    });
    expect(forbiddenRes.status()).toBe(403);

    // Open Curated Demo Paths modal from TopNav -> launch Path B (MDD-3087 cloud false positive)
    await page.goto("/?workspace=demo");
    await page.getByRole("button", { name: /Demo paths/i }).click();
    await expect(
      page.getByRole("dialog", { name: /Demonstration workspace & curated paths/i })
    ).toBeVisible();
    await page.screenshot({ path: `${SHOTS_DIR}/04_demo_paths_modal_1440x900.png` });

    await page.getByRole("link", { name: /Open Path B \(MDD-3087\)/i }).click();
    await expect(page.getByText(/Historical view \(September 20, 2025\)/i)).toBeVisible();

    // Dismiss cloud-obscured MDD-3087 in Demo Workspace
    await page.getByRole("button", { name: /Dismiss this alert/i }).click();
    await page
      .getByLabel(/Why did you make this decision/i)
      .fill("Alert day September 20 is covered by cloud; expecting clear follow-up to show intact forest.");
    await page.getByRole("button", { name: "Save dismissal" }).click();
    await expect(page.getByText(/Decision saved to review history/i)).toBeVisible();

    // Advance twice through clear follow-up imagery (Oct 10 -> Oct 20, two clear views) -> Watchdog confirms expectation consistent (NO reopening!)
    await page.getByRole("button", { name: /Advance to next usable image/i }).click();
    await page.getByRole("button", { name: /Advance to next usable image/i }).click();
    await page.getByRole("button", { name: /Check for new evidence/i }).click();
    await expect(
      page.locator("#watchdog-section").getByText(/Original expectation supported|consistent/i).first()
    ).toBeVisible();
    await page.screenshot({ path: `${SHOTS_DIR}/05_mdd3087_false_positive_demo.png` });

    // Verify MDD-3087 demo export is tagged demonstration_workspace=true while Normal DB has 0 events for MDD-3087
    const demoExp = await request.get("/api/cases/MDD-3087/export?workspace=demo");
    const demoJson = await demoExp.json();
    expect(demoJson.demonstration_workspace).toBe(true);
    expect(demoJson.review_history.length).toBeGreaterThanOrEqual(2);

    const normalCase = await request.get("/api/cases/MDD-3087", {
      headers: { "x-twincheck-workspace": "normal" },
    });
    const normalJson = await normalCase.json();
    expect(normalJson.events.length).toBe(0);

    // Reset Demo Workspace via UI confirmation modal
    await page.getByRole("button", { name: "Reset demo" }).click();
    await expect(page.getByRole("dialog", { name: /Reset demonstration workspace/i })).toBeVisible();
    await expect(page.getByText(/Normal review workspace is protected/i)).toBeVisible();
    await page.getByRole("button", { name: /Confirm demo reset/i }).click();
    await expect(page.getByText(/Demonstration workspace reset/i)).toBeVisible();

    // Verify demo DB is now clean (0 events)
    const demoStatus = await request.get("/api/demo/status");
    const statusJson = await demoStatus.json();
    expect(statusJson.event_count).toBe(0);

    // Exit Demo Workspace cleanly
    await page.getByRole("button", { name: "Exit demo" }).click();
    await expect(page.getByText(/Returned to normal review workspace/i)).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });

  test("3. Anti-leakage in Nearby Forests (TwinExplorer) during MDD-1245 historical replay", async ({
    page,
  }) => {
    await page.goto("/cases/MDD-1245?workspace=demo&as_of=2025-09-01");
    await expect(page.getByText(/Historical view \(September 1, 2025\)/i)).toBeVisible();
    // Future post-alert twin comparison crops (captured Oct 25) MUST be hidden on Sept 1!
    await expect(page.getByText("Future view hidden").first()).toBeVisible();
    await expect(page.getByText(/Not yet captured on Sep 1/i).first()).toBeVisible();
  });

  test("4. Keyboard shortcuts, accessible slider, keyboard-only annotation, chart data tables, and heading hygiene", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    // Home page: '/' focuses search, '?' opens shortcuts modal, Esc closes
    await page.goto("/");
    await expect(page.getByLabel("Search alerts")).toBeVisible();
    // FirstVisitIntro appears after hydration, when client handlers are attached.
    await expect(page.getByRole("button", { name: "Skip introduction" })).toBeVisible();
    await page.keyboard.press("/");
    const searchFocused = await page.evaluate(
      () => document.activeElement?.getAttribute("data-shortcut-search") === "true"
    );
    expect(searchFocused).toBe(true);
    await page.keyboard.press("Escape");
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());

    await page.keyboard.press("?");
    await expect(
      page.getByRole("dialog", { name: /Keyboard shortcuts & accessibility/i })
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("dialog", { name: /Keyboard shortcuts & accessibility/i })
    ).toHaveCount(0);

    // Single H1 check across key routes
    for (const route of ["/", "/cases/MDD-1245", "/history", "/how-it-works", "/validation"]) {
      await page.goto(route);
      const h1Count = await page.locator("h1").count();
      expect(h1Count).toBe(1);
    }

    // Comparison slider keyboard control + Chart tabular alternative + Keyboard-only map note
    await page.goto("/cases/MDD-0235?workspace=demo");
    const slider = page.getByRole("slider", { name: /Before and after comparison divider/i });
    await slider.focus();
    await page.keyboard.press("ArrowRight");
    const valAfterRight = Number(await slider.getAttribute("aria-valuenow"));
    expect(valAfterRight).toBeGreaterThan(50);

    // Accessible chart data table in TwinExplorer
    await page.getByRole("button", { name: "View data as table" }).click();
    await expect(page.getByRole("columnheader", { name: "This alert area" })).toBeVisible();

    // Keyboard-accessible map annotation alternative (no mouse clicks on canvas required!)
    await page.getByRole("tab", { name: /Explore on Map & Draw Notes/i }).click();
    await page.getByRole("button", { name: "Mark on map" }).click();
    await page.getByRole("button", { name: /Place note at alert center \(no mouse needed\)/i }).click();
    await page.getByPlaceholder(/e.g. Cleared riverbank/i).fill("Keyboard placed observation");
    await page.getByRole("button", { name: "Save note" }).click();
    await expect(page.getByText(/Saved map note "Keyboard placed observation"/i)).toBeVisible();

    // Validation chart data table
    await page.goto("/validation");
    await page.getByRole("button", { name: "View chart values as table" }).click();
    await expect(page.getByRole("columnheader", { name: "Full TwinCheck" })).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test("5. Reliability & recovery: invalid case ID, missing satellite image, malformed audit upload, offline production", async ({
    page,
  }) => {
    // Invalid case ID -> helpful recovery page
    await page.goto("/cases/MDD-9999");
    await expect(page.getByRole("heading", { name: /Forest alert or page not found/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /Return to alerts queue/i })).toBeVisible();

    // Malformed uploaded JSON on /history verifier
    await page.goto("/history");
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: "corrupt.json",
      mimeType: "application/json",
      buffer: Buffer.from("{not valid json"),
    });
    await expect(page.getByText(/not valid JSON/i)).toBeVisible();

    // Missing satellite asset recovery (simulate 404 on satellite chip WebP)
    await page.route("**/data/cases/MDD-1245/img/*.webp", (route) =>
      route.fulfill({ status: 404, body: "Not found" })
    );
    await page.goto("/cases/MDD-1245");
    await expect(
      page.getByText(/Missing imagery is never treated as unchanged forest/i).first()
    ).toBeVisible();
    await page.unroute("**/data/cases/MDD-1245/img/*.webp");

    // Strict offline check on direct route + refresh
    const externalRequests: string[] = [];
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
    await page.goto("/cases/MDD-1245?workspace=demo");
    await page.reload();
    await expect(page.getByRole("heading", { name: /Possible forest clearing/i })).toBeVisible();
    expect(externalRequests).toEqual([]);
  });

  test("6. Multi-viewport visual & overflow verification (1366x768 laptop, 834x1112 tablet, 390x844 & 360x800 mobile)", async ({
    page,
  }) => {
    const viewports = [
      { label: "laptop_1366x768", width: 1366, height: 768 },
      { label: "tablet_834x1112", width: 834, height: 1112 },
      { label: "mobile_390x844", width: 390, height: 844 },
      { label: "mobile_360x800", width: 360, height: 800 },
    ];

    // Dismiss intro once so 1366x768 reflects clean working app framing
    await page.goto("/");
    await page.evaluate(() => window.localStorage.setItem("twincheck_welcome_seen_v6", "1"));

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      await page.goto("/?workspace=demo");
      await page.waitForTimeout(350);
      const overflowHome = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2
      );
      expect(overflowHome, `Horizontal overflow on Home at ${vp.label}`).toBe(false);
      if (vp.label === "laptop_1366x768" || vp.label === "mobile_390x844") {
        await page.screenshot({ path: `${SHOTS_DIR}/06_home_${vp.label}.png` });
      }

      await page.goto("/cases/MDD-1245?workspace=demo");
      await page.waitForTimeout(350);
      const overflowCase = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2
      );
      expect(overflowCase, `Horizontal overflow on MDD-1245 at ${vp.label}`).toBe(false);
      if (vp.label === "laptop_1366x768" || vp.label === "tablet_834x1112" || vp.label === "mobile_390x844") {
        await page.screenshot({ path: `${SHOTS_DIR}/07_mdd1245_${vp.label}.png` });
      }
    }
  });
});
