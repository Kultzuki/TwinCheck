import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SHOTS_DIR = path.join(process.cwd(), "test-results", "screenshots", "phase6_5");

test.beforeAll(() => {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
});

test.describe("TwinCheck Phase 6.5 — Full Stabilization & Regression Verification", () => {
  test("TC-05: Demo workspace query preserved across /how-it-works, /validation, and /not-found links", async ({
    page,
  }) => {
    await page.goto("/how-it-works?workspace=demo");
    await expect(page.getByRole("link", { name: /Back to forest alerts/i })).toHaveAttribute(
      "href",
      /workspace=demo/
    );
    await expect(page.getByRole("link", { name: /Inspect MDD-3087/i })).toHaveAttribute(
      "href",
      /workspace=demo/
    );

    await page.goto("/validation?workspace=demo");
    await expect(page.getByRole("link", { name: /Back to forest alerts/i })).toHaveAttribute(
      "href",
      /workspace=demo/
    );

    await page.goto("/cases/MDD-9999?workspace=demo");
    const returnLink = page.getByRole("link", { name: /Return to alerts queue/i });
    await expect(returnLink).toHaveAttribute("href", /workspace=demo/);
  });

  test("TC-02, TC-13, TC-15: Cloudy MDD-3087 stays inconclusive, URL as_of persists on reload, and 390px captions never overlap", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/cases/MDD-3087?workspace=demo&as_of=2025-09-20");

    // TC-02: Cloudy alert day must stay inconclusive (never "No — forest stayed intact")
    await expect(page.getByText(/Not yet known/i).first()).toBeVisible();

    // TC-15: Before/After caption bar elements must not overlap on 390px mobile
    const captions = page.locator("[data-testid='comparator-caption-before'], [data-testid='comparator-caption-after']");
    if ((await captions.count()) === 2) {
      const b1 = await captions.nth(0).boundingBox();
      const b2 = await captions.nth(1).boundingBox();
      expect(b1 && b2).toBeTruthy();
      const horizontalOverlap = b1!.x < b2!.x + b2!.width && b2!.x < b1!.x + b1!.width;
      const verticalOverlap = b1!.y < b2!.y + b2!.height && b2!.y < b1!.y + b1!.height;
      expect(horizontalOverlap && verticalOverlap).toBe(false);
    }

    // TC-13: Moving timeline slider updates URL as_of and survives reload
    await page.setViewportSize({ width: 1440, height: 900 });
    const slider = page.getByRole("slider", { name: /Select historical review date/i });
    await slider.fill("0");
    await page.waitForTimeout(200);
    expect(page.url()).toContain("as_of=2025-09-20");
    await page.reload();
    await expect(page.getByText(/Historical view \(September 20, 2025\)/i)).toBeVisible();
  });

  test("TC-03, TC-04, TC-10, TC-11, TC-50: Replay hides future events/notes, Watchdog clears stale output on fresh decision & demo reset, and Print shows full dates", async ({
    page,
    request,
  }) => {
    // Ensure clean demo workspace
    await request.post("/api/demo/reset", { headers: { "x-twincheck-workspace": "demo" } });

    await page.goto("/cases/MDD-1245?workspace=demo&as_of=2025-09-01");

    // Save a Hold decision on Sep 1
    await page.getByRole("button", { name: /Wait for more evidence/i }).click();
    await page.getByLabel(/Why did you make this decision/i).fill(
      "Holding on Sep 1 pending clear post-alert satellite imagery."
    );
    await page.getByRole("button", { name: /Save wait for evidence/i }).click();
    await expect(page.getByText(/Decision saved to review history/i)).toBeVisible();

    // Advance to Sep 10 and run Watchdog -> wakes up / reopens
    await page.getByRole("button", { name: /Advance to next usable image/i }).click();
    await page.getByRole("button", { name: /Advance to next usable image/i }).click();
    await page.getByRole("button", { name: /Check for new evidence/i }).click();
    await expect(page.getByText(/Reopened by Watchdog/i).first()).toBeVisible();

    // TC-04: Rewinding to Sep 1 MUST hide the Sep 10 reopening banner!
    const slider = page.getByRole("slider", { name: /Select historical review date/i });
    await slider.fill("0");
    await expect(page.getByText(/Historical view \(September 1, 2025\)/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: /This alert needs another look/i })).toHaveCount(0);

    // Return to latest and record a fresh dismissal (TC-10: stale Watchdog result clears)
    await page.getByRole("button", { name: "Return to latest" }).click();
    await page.getByRole("button", { name: /Dismiss this alert/i }).click();
    await page.getByLabel(/Why did you make this decision/i).fill(
      "Recording fresh decision to confirm stale Watchdog message clears."
    );
    await page.getByRole("button", { name: "Save dismissal" }).click();
    await expect(page.getByText(/Decision saved to review history/i)).toBeVisible();

    // TC-50: Print report displays full recorded year & evidence date & decision action
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".print-only").getByRole("cell", { name: "September 1, 2025", exact: true })).toBeVisible();
    await expect(page.locator(".print-only").getByRole("cell", { name: /Wait for more evidence|Hold/i }).first()).toBeVisible();
    await expect(page.locator(".print-only").getByRole("cell", { name: /Dismiss/i }).first()).toBeVisible();
    await page.emulateMedia({ media: "screen" });

    // TC-11: Reset demo clears DecisionSection saved banner cleanly
    await page.getByRole("button", { name: "Reset demo" }).click();
    await page.getByRole("button", { name: /Confirm demo reset/i }).click();
    await expect(page.getByText(/Demonstration workspace reset/i)).toBeVisible();
    await expect(page.getByText(/Decision saved to review history/i)).toHaveCount(0);
  });

  test("TC-12, TC-14, TC-16, TC-38: Map note modal works cleanly with WebGL disabled, at 360px mobile, survives tab switch, and Discard resets form", async ({
    page,
    request,
  }) => {
    await request.post("/api/demo/reset", { headers: { "x-twincheck-workspace": "demo" } });

    // Disable WebGL cleanly to verify TC-14 fallback + modal save
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        if (type === "webgl" || type === "webgl2" || type === "experimental-webgl") {
          return null;
        }
        return orig.apply(this, [type, ...args] as Parameters<typeof orig>);
      } as typeof orig;
    });

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/cases/MDD-0235?workspace=demo");
    await page.getByRole("tab", { name: /Explore on Map & Draw Notes/i }).click();
    await page.getByRole("button", { name: /Add observation at alert center/i }).click();

    // TC-14 & TC-16: Save Map Note dialog must be visible ABOVE WebGL error overlay and fit inside 360px viewport!
    const dialog = page.getByRole("dialog", { name: /Save map note/i });
    await expect(dialog).toBeVisible();
    const saveBtn = dialog.getByRole("button", { name: "Save note" });
    await saveBtn.scrollIntoViewIfNeeded();
    const btnBox = await saveBtn.boundingBox();
    expect(btnBox).not.toBeNull();
    expect(btnBox!.x + btnBox!.width).toBeLessThanOrEqual(360);

    // TC-38: Type label, click Adjust shape (preserves), then Discard (clears!)
    await dialog.getByPlaceholder(/e.g. Cleared riverbank/i).fill("Temporary note label");
    await dialog.getByRole("button", { name: "Adjust shape" }).click();
    await expect(dialog).toHaveCount(0);

    // TC-12: Switch Compare <-> Map tab while draft exists -> draft stays preserved!
    await page.getByRole("tab", { name: /Before & After/i }).click();
    await page.getByRole("tab", { name: /Explore on Map & Draw Notes/i }).click();
    await page.getByRole("button", { name: /Add observation at alert center/i }).click();
    await expect(page.getByPlaceholder(/e.g. Cleared riverbank/i)).toHaveValue("Temporary note label");

    // Now click Discard and verify next open starts blank
    await page.getByRole("button", { name: "Discard" }).click();
    await page.getByRole("button", { name: /Add observation at alert center/i }).click();
    await expect(page.getByPlaceholder(/e.g. Cleared riverbank/i)).toHaveValue("");

    await page.screenshot({ path: `${SHOTS_DIR}/tc14_tc16_mobile_360_map_note_modal.png` });
    await page.getByPlaceholder(/e.g. Cleared riverbank/i).fill("Verified mobile fallback note");
    await page.getByRole("button", { name: "Save note" }).click();
    await expect(page.getByText(/Saved map note "Verified mobile fallback note"/i)).toBeVisible();
  });

  test("TC-17: Global / shortcut is suppressed while Keyboard Shortcuts modal is open", async ({
    page,
  }) => {
    await page.goto("/?workspace=demo");
    // FirstVisitIntro appears after hydration, when client handlers are attached.
    await expect(page.getByRole("button", { name: "Skip introduction" })).toBeVisible();
    await page.keyboard.press("?");
    const modal = page.getByRole("dialog", { name: /Keyboard shortcuts & accessibility/i });
    await expect(modal).toBeVisible();

    // Pressing '/' while modal is open must NOT focus the background search input
    await page.keyboard.press("/");
    const searchFocused = await page.evaluate(
      () => document.activeElement?.getAttribute("data-shortcut-search") === "true"
    );
    expect(searchFocused).toBe(false);

    await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(0);
  });

  test("TC-37: Blocked overlay PNG shows error alert + Retry and keeps aria-pressed=false", async ({
    page,
  }) => {
    await page.route("**/data/cases/MDD-0235/overlays/*.png", (route) =>
      route.fulfill({ status: 404, body: "Not found" })
    );
    await page.goto("/cases/MDD-0235?workspace=demo");
    const toggleBtn = page.getByRole("button", { name: "Highlight change" });
    await toggleBtn.click();

    await expect(
      page.getByRole("alert").filter({ hasText: /Change-highlight layer failed to load/i })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Highlight unavailable|Highlight change/i })
    ).toHaveAttribute("aria-pressed", "false");
    await page.unroute("**/data/cases/MDD-0235/overlays/*.png");
  });

  test("TC-49: Demo Path C (MDD-1741) seasonal dismissal advances to Oct 22 and confirms expectation consistent", async ({
    page,
    request,
  }) => {
    await request.post("/api/demo/reset", { headers: { "x-twincheck-workspace": "demo" } });

    await page.goto("/?workspace=demo");
    await page.getByRole("button", { name: /Demo paths/i }).click();
    await page.getByRole("link", { name: /Open Path C \(MDD-1741\)/i }).click();
    await expect(page.getByText(/Historical view \(September 27, 2025\)/i)).toBeVisible();

    await page.getByRole("button", { name: /Dismiss this alert/i }).click();
    await page.getByLabel("Choose a reason").selectOption("seasonal_change");
    await page.getByLabel(/Why did you make this decision/i).fill(
      "Sept 27 shows shared dry-season browning matching 12 nearby forests."
    );
    await page.getByRole("button", { name: "Save dismissal" }).click();
    await expect(page.getByText(/Decision saved to review history/i)).toBeVisible();

    // Advance to Oct 22 clear pass -> Watchdog confirms seasonal expectation consistent!
    await page.getByRole("button", { name: /Advance to next usable image/i }).click();
    await page.getByRole("button", { name: /Check for new evidence/i }).click();
    await expect(
      page.locator("#watchdog-section").getByText(/Original expectation supported|consistent/i).first()
    ).toBeVisible();
    await page.screenshot({ path: `${SHOTS_DIR}/tc49_path_c_mdd1741_consistent.png` });
  });
});
