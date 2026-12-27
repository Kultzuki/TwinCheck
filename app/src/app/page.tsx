import { Suspense } from "react";
import { loadCasesManifest } from "@/lib/data-loader";
import { defaultCaseWorkflowState, getAllCaseStates } from "@/lib/db";
import { resolveWorkspaceFromSearchParams } from "@/lib/workspace";
import { QueueClient } from "@/components/queue/QueueClient";
import { QueueSkeleton } from "@/components/ui/Skeletons";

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
    <Suspense fallback={<QueueSkeleton />}>
      <QueueClient
        key={workspace}
        workspace={workspace}
        initialManifest={{ ...manifest, cases }}
      />
    </Suspense>
  );
}
