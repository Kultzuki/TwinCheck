import { Suspense } from "react";
import { loadCasesManifest } from "@/lib/data-loader";
import { defaultCaseWorkflowState, getAllCaseStates } from "@/lib/db";
import { resolveWorkspaceFromSearchParams } from "@/lib/workspace";
import { QueueClient } from "@/components/queue/QueueClient";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const workspace = resolveWorkspaceFromSearchParams(sp);
  const manifest = loadCasesManifest();
  const states = getAllCaseStates(workspace);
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
      <QueueClient
        key={workspace}
        workspace={workspace}
        initialManifest={{ ...manifest, cases }}
      />
    </Suspense>
  );
}
