import { NextResponse } from "next/server";
import { verifyExportedJson } from "@/lib/audit-chain";

export const dynamic = "force-dynamic";

const MAX_PAYLOAD_BYTES = 5 * 1024 * 1024; // 5 MB safety limit

export async function POST(req: Request) {
  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    return NextResponse.json({ error: "Could not read request body." }, { status: 400 });
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_PAYLOAD_BYTES) {
    return NextResponse.json(
      { error: "Uploaded file exceeds the 5 MB verification size limit." },
      { status: 413 }
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { error: "The uploaded file is not valid JSON." },
      { status: 400 }
    );
  }

  // Support either { export_data, expected_final_hash?, expected_event_count? } OR a raw exported report object
  let targetData: unknown = parsed;
  let expectedFinalHash: string | null = null;
  let expectedEventCount: number | null = null;

  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    if ("export_data" in obj) {
      targetData = obj.export_data;
      if (typeof obj.expected_final_hash === "string" && obj.expected_final_hash.trim()) {
        expectedFinalHash = obj.expected_final_hash.trim();
      }
      if (
        typeof obj.expected_event_count === "number" &&
        Number.isInteger(obj.expected_event_count) &&
        obj.expected_event_count >= 0
      ) {
        expectedEventCount = obj.expected_event_count;
      }
    }
  }

  const result = verifyExportedJson(targetData, {
    expectedFinalHash,
    expectedEventCount,
  });

  return NextResponse.json(result, { status: 200 });
}
