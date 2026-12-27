"use client";

import Link, { type LinkProps } from "next/link";
import { useSearchParams } from "next/navigation";
import { parseWorkspaceMode, withWorkspaceQuery, WORKSPACE_QUERY_PARAM } from "@/lib/workspace";

type WorkspaceLinkProps = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps> &
  LinkProps & {
    href: string;
    children?: React.ReactNode;
  };

/**
 * Workspace-aware Next.js Link that automatically preserves `?workspace=demo`
 * across guide, validation, and recovery routes so reviewers never silently
 * drift out of the demonstration workspace into normal storage.
 */
export function WorkspaceLink({ href, ...rest }: WorkspaceLinkProps) {
  const searchParams = useSearchParams();
  const ws = parseWorkspaceMode(searchParams?.get(WORKSPACE_QUERY_PARAM)) ?? "normal";
  const scopedHref = withWorkspaceQuery(href, ws);
  return <Link href={scopedHref} {...rest} />;
}
