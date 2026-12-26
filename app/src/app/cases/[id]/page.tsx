import { notFound } from "next/navigation";
import { loadCaseDetail, loadCasesManifest } from "@/lib/data-loader";
import { getAllCaseStates, listAnnotationsForCase, listEventsForCase } from "@/lib/db";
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
  const allStates = getAllCaseStates();
  const workflow = allStates[id] ?? {
    case_id: id,
    status: "pending" as const,
    latest_decision: null,
    next_review_date: null,
    updated_at: null,
    event_count: 0,
    annotation_count: 0,
  };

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
