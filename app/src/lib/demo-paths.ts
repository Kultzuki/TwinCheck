export interface DemoPath {
  id: "A" | "B" | "C" | "D" | "E" | "F";
  code: string;
  title: string;
  caseId: string;
  tag: string;
  duration: string;
  summary: string;
  startHref: string;
  steps: string[];
}

/**
 * Curated demonstration shortcuts for the six core TwinCheck workflows.
 * All paths use real archived Madre de Dios satellite evidence, real Watchdog rules,
 * and the real SHA-256 audit chain inside the isolated demonstration workspace.
 */
export const DEMO_PATHS: DemoPath[] = [
  {
    id: "A",
    code: "Path A",
    title: "The Wrong Dismissal (Watchdog Headline)",
    caseId: "MDD-1245",
    tag: "Core innovation",
    duration: "~2 min",
    summary:
      "Start on September 1 when clear imagery is not yet available, record a hypothetical early dismissal, then advance through archived observations to watch Watchdog skip clouds and reopen the alert when usable evidence disagrees.",
    startHref: "/cases/MDD-1245?workspace=demo&as_of=2025-09-01",
    steps: [
      "Inspect the initial evidence as of September 1, 2025.",
      "Record a hypothetical dismissal ('Cloud or cloud shadow') with an expected outcome.",
      "Use Watchdog Historical Replay to step to Sep 2, skip cloudy passes, and advance to Sep 10.",
      "Compare the reopened-alert banner against the original decision and verify the audit trail.",
    ],
  },
  {
    id: "B",
    code: "Path B",
    title: "The Cloud False Positive",
    caseId: "MDD-3087",
    tag: "Challenge requirement",
    duration: "~1 min",
    summary:
      "Inspect a genuine cloud-triggered alert, record a hypothetical dismissal with an expectation, and advance to clear later imagery confirming the forest stayed intact with no unnecessary reopening.",
    startHref: "/cases/MDD-3087?workspace=demo&as_of=2025-09-20",
    steps: [
      "Inspect the alert-day image obscured by cloud on September 20, 2025.",
      "Dismiss with a cloud-cover reason and testable expectation.",
      "Advance to later clear imagery and run Watchdog to confirm the expectation holds.",
    ],
  },
  {
    id: "C",
    code: "Path C",
    title: "The Seasonal Change (Spatial Twins)",
    caseId: "MDD-1741",
    tag: "Nearby forest comparison",
    duration: "~1 min",
    summary:
      "Start on September 27 inside Tambopata Reserve where greenness dropped alongside 12 comparable undisturbed forests, record a seasonal dismissal, then advance to the October 22 clear pass to confirm Watchdog keeps the dismissal intact.",
    startHref: "/cases/MDD-1741?workspace=demo&as_of=2025-09-27",
    steps: [
      "Inspect the September 27 clear view and the Spatial Twins comparison showing shared seasonal browning.",
      "Dismiss with 'Seasonal vegetation change' and a testable expectation.",
      "Advance to the next usable image (October 22) and run Watchdog to confirm shared seasonal behaviour still holds with no false reopening.",
    ],
  },
  {
    id: "D",
    code: "Path D",
    title: "The Real Escalation & Map Note",
    caseId: "MDD-0235",
    tag: "Protected reserve",
    duration: "~1.5 min",
    summary:
      "Review strong vegetation loss inside Tambopata National Reserve, switch to the map to add a reviewer annotation, flag the alert for investigation, and export the portable report.",
    startHref: "/cases/MDD-0235?workspace=demo",
    steps: [
      "Compare before-and-after imagery and toggle 'Highlight change'.",
      "Switch to 'Explore on Map & Draw Notes' and add a map annotation.",
      "Flag for investigation with a documented reason and download or print the report.",
    ],
  },
  {
    id: "E",
    code: "Path E",
    title: "Hold vs. Dismissal",
    caseId: "MDD-0093",
    tag: "Rule precision",
    duration: "~1.5 min",
    summary:
      "Contrast holding a cloudy alert ('Wait for more evidence')—which returns as soon as informative clear passes arrive—against dismissing it, which waits for stronger contradictory evidence.",
    startHref: "/cases/MDD-0093?workspace=demo&as_of=2025-08-16",
    steps: [
      "Start on August 16 when clouds hide the site.",
      "Try 'Wait for more evidence' (Insufficient clear imagery) and advance to later usable passes.",
      "Observe Watchdog waking up the held alert once informative imagery arrives.",
    ],
  },
  {
    id: "F",
    code: "Path F",
    title: "Audit Integrity & Tamper Detection",
    caseId: "MDD-1245",
    tag: "Tamper-evident history",
    duration: "~1 min",
    summary:
      "Verify a recorded SHA-256 hash-linked review history, run the isolated in-memory tamper test to see altered data caught immediately, and confirm the stored database stays untouched.",
    startHref: "/cases/MDD-1245?workspace=demo#history-section",
    steps: [
      "Record a decision (or use one from Path A) in the demonstration workspace.",
      "Click 'Verify review history' to confirm every SHA-256 link passes.",
      "Click 'Test tamper detection' to verify an altered temporary copy fails while stored history stays valid.",
    ],
  },
];
