import { notFound } from "next/navigation";
import { loadCaseDetail, loadCasesManifest } from "@/lib/data-loader";
import { getCaseState, listAnnotationsForCase, listEventsForCase } from "@/lib/db";
import { WorkspaceClient } from "@/components/workspace/WorkspaceClient";

export const dynamic = "force-dynamic";

export default async function CaseWorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const detail = loadCaseDetail(id);
  if (!detail) {
    notFound();
  }

  const manifest = loadCasesManifest();
  const events = listEventsForCase(id);
  const annotations = listAnnotationsForCase(id);
  const workflow = getCaseState(id);

  return (
    <WorkspaceClient
      caseData={detail}
      initialWorkflow={workflow}
      initialEvents={events}
      initialAnnotations={annotations}
      allCases={manifest.cases}
    />
  );
}
