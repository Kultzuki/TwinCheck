import { notFound } from "next/navigation";
import { loadCaseDetail, loadCasesManifest } from "@/lib/data-loader";
import { getCaseState, listAnnotationsForCase, listEventsForCase } from "@/lib/db";
import { resolveWorkspaceFromSearchParams } from "@/lib/workspace";
import { WorkspaceClient } from "@/components/workspace/WorkspaceClient";

export const dynamic = "force-dynamic";

export default async function CaseWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const workspace = resolveWorkspaceFromSearchParams(sp);

  const detail = loadCaseDetail(id);
  if (!detail) {
    notFound();
  }

  const rawAsOf = Array.isArray(sp.as_of) ? sp.as_of[0] : sp.as_of;
  const initialAsOf =
    rawAsOf && /^\d{4}-\d{2}-\d{2}$/.test(rawAsOf) ? rawAsOf : undefined;

  const manifest = loadCasesManifest();
  const events = listEventsForCase(id, workspace);
  const annotations = listAnnotationsForCase(id, workspace);
  const workflow = getCaseState(id, workspace);

  return (
    <WorkspaceClient
      key={`${id}-${workspace}-${initialAsOf ?? "latest"}`}
      workspace={workspace}
      initialAsOf={initialAsOf}
      caseData={detail}
      initialWorkflow={workflow}
      initialEvents={events}
      initialAnnotations={annotations}
      allCases={manifest.cases}
    />
  );
}
