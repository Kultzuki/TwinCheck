import { NextResponse } from "next/server";
import { loadCaseDetail } from "@/lib/data-loader";
import { getLegacyMigrationInfo, listAnnotationsForCase, listEventsForCase } from "@/lib/db";
import { verifyEventChain } from "@/lib/audit-chain";
import { resolveWorkspaceFromRequest } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { workspace, error: wsError } = resolveWorkspaceFromRequest(req);
  if (wsError) {
    return NextResponse.json({ error: wsError }, { status: 400 });
  }
  const { id } = await context.params;
  const detail = loadCaseDetail(id);
  if (!detail) {
    return NextResponse.json({ error: `Case ${id} not found.` }, { status: 404 });
  }

  const url = new URL(req.url);
  const expectedFinalHash = url.searchParams.get("expected_final_hash");
  const expectedCountRaw = url.searchParams.get("expected_event_count");
  const expectedEventCount =
    expectedCountRaw !== null && expectedCountRaw.trim() !== "" && /^\d+$/.test(expectedCountRaw.trim())
      ? Number(expectedCountRaw.trim())
      : null;

  const events = listEventsForCase(id, workspace);
  const annotations = listAnnotationsForCase(id, workspace);
  const result = verifyEventChain(events, {
    expectedCaseId: id,
    expectedFinalHash,
    expectedEventCount,
    annotations,
  });
  const legacyMigration = getLegacyMigrationInfo(workspace);

  return NextResponse.json({
    workspace,
    ...result,
    legacy_migration: legacyMigration,
  });
}
