import { NextResponse } from "next/server";
import { getDemoWorkspaceStats, resetDemoWorkspace } from "@/lib/db";
import { WORKSPACE_HEADER } from "@/lib/workspace";

export const dynamic = "force-dynamic";

/**
 * Isolated demonstration reset endpoint.
 * Strictly resets ONLY the isolated demonstration database (`twincheck.demo.db`).
 * Never accepts or modifies normal workspace records.
 */
export async function POST(req: Request) {
  // Reject explicit attempts to target the normal workspace
  const headerVal = req.headers.get(WORKSPACE_HEADER);
  if (headerVal && headerVal.trim().toLowerCase() !== "demo") {
    return NextResponse.json(
      {
        error:
          "Reset is only permitted in the isolated demonstration workspace. Normal review records cannot be reset.",
      },
      { status: 403 }
    );
  }

  try {
    const result = resetDemoWorkspace();
    const stats = getDemoWorkspaceStats();
    return NextResponse.json(
      {
        ok: true,
        workspace: "demo",
        ...result,
        stats,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("POST /api/demo/reset error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not reset demonstration workspace. Existing data was preserved.",
      },
      { status: 500 }
    );
  }
}
