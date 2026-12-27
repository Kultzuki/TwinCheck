export type WorkspaceMode = "normal" | "demo";

export const WORKSPACE_HEADER = "x-twincheck-workspace";
export const WORKSPACE_QUERY_PARAM = "workspace";
export const WORKSPACE_STORAGE_KEY = "twincheck_workspace_mode";

export function parseWorkspaceMode(raw: string | null | undefined): WorkspaceMode | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "normal") return "normal";
  if (normalized === "demo") return "demo";
  return null;
}

/**
 * Validates workspace context on the server from HTTP header or query param.
 * Rejects unknown workspace values to prevent silent fallback to the wrong database.
 */
export function resolveWorkspaceFromRequest(req: Request): {
  workspace: WorkspaceMode;
  error?: string;
} {
  const headerVal = req.headers.get(WORKSPACE_HEADER);
  const url = new URL(req.url);
  const queryVal = url.searchParams.get(WORKSPACE_QUERY_PARAM);

  const parsedHeader = headerVal !== null ? parseWorkspaceMode(headerVal) : null;
  const parsedQuery = queryVal !== null ? parseWorkspaceMode(queryVal) : null;

  if (headerVal !== null && parsedHeader === null) {
    return {
      workspace: "normal",
      error: `Invalid ${WORKSPACE_HEADER} header. Must be "normal" or "demo".`,
    };
  }
  if (queryVal !== null && parsedQuery === null) {
    return {
      workspace: "normal",
      error: `Invalid workspace parameter. Must be "normal" or "demo".`,
    };
  }
  if (parsedHeader && parsedQuery && parsedHeader !== parsedQuery) {
    return {
      workspace: "normal",
      error: "Conflicting workspace context between header and URL query.",
    };
  }

  return { workspace: parsedHeader ?? parsedQuery ?? "normal" };
}

export function resolveWorkspaceFromSearchParams(
  searchParams?: Record<string, string | string[] | undefined>
): WorkspaceMode {
  const raw = searchParams?.[WORKSPACE_QUERY_PARAM];
  const val = Array.isArray(raw) ? raw[0] : raw;
  return parseWorkspaceMode(val) ?? "normal";
}

export function withWorkspaceQuery(href: string, workspace: WorkspaceMode): string {
  if (workspace !== "demo") return href;
  const [baseAndQuery, hash] = href.split("#");
  const [base, query] = (baseAndQuery ?? "").split("?");
  const params = new URLSearchParams(query ?? "");
  params.set(WORKSPACE_QUERY_PARAM, "demo");
  const qs = params.toString();
  return `${base}${qs ? `?${qs}` : ""}${hash ? `#${hash}` : ""}`;
}
