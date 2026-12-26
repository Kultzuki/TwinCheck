import { Suspense } from "react";
import { loadCasesManifest } from "@/lib/data-loader";
import { getAllCaseStates } from "@/lib/db";
import { QueueClient } from "@/components/queue/QueueClient";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const manifest = loadCasesManifest();
  const states = getAllCaseStates();
  const cases = manifest.cases.map((c) => ({
    ...c,
    workflow: states[c.id] ?? {
      case_id: c.id,
      status: "pending" as const,
      latest_decision: null,
      next_review_date: null,
      updated_at: null,
      event_count: 0,
      annotation_count: 0,
    },
  }));

  return (
    <Suspense
      fallback={
        <div className="max-w-[1480px] mx-auto px-6 py-12 text-[15px] text-[var(--ink-muted)]">
          Loading forest alerts...
        </div>
      }
    >
      <QueueClient initialManifest={{ ...manifest, cases }} />
    </Suspense>
  );
}
