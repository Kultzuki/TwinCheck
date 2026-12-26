import { Suspense } from "react";
import { loadCasesManifest } from "@/lib/data-loader";
import { defaultCaseWorkflowState, getAllCaseStates } from "@/lib/db";
import { QueueClient } from "@/components/queue/QueueClient";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const manifest = loadCasesManifest();
  const states = getAllCaseStates();
  const cases = manifest.cases.map((c) => ({
    ...c,
    workflow: states[c.id] ?? defaultCaseWorkflowState(c.id),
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
