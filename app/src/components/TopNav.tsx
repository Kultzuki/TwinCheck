"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  Compass,
  FlaskConical,
  History,
  Keyboard,
  Menu,
  Play,
  Trees,
  X,
} from "lucide-react";
import { useWorkspace } from "./WorkspaceProvider";
import { ReadingProgress } from "./ui/ReadingProgress";

const LAST_CASE_KEY = "twincheck_last_case_id";

export function TopNav() {
  const pathname = usePathname();
  const { isDemo, wsHref, openDemoPaths, startTour, openShortcutsHelp } = useWorkspace();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [currentCaseId, setCurrentCaseId] = useState<string>("MDD-0235");

  useEffect(() => {
    const match = pathname.match(/^\/cases\/(MDD-\d{4})/);
    if (match?.[1]) {
      setCurrentCaseId(match[1]);
      try {
        window.sessionStorage.setItem(LAST_CASE_KEY, match[1]);
      } catch {
        // ignore storage errors
      }
      return;
    }
    try {
      const saved = window.sessionStorage.getItem(LAST_CASE_KEY);
      if (saved && /^MDD-\d{4}$/.test(saved)) {
        setCurrentCaseId(saved);
      }
    } catch {
      // ignore
    }
  }, [pathname]);

  // Close mobile menu on route change or Escape key
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const navItems = [
    {
      href: wsHref("/"),
      label: "Alerts",
      icon: ClipboardList,
      active: pathname === "/",
    },
    {
      href: wsHref(`/cases/${currentCaseId}`),
      label: "Current review",
      icon: Compass,
      active: pathname.startsWith("/cases/"),
    },
    {
      href: wsHref("/history"),
      label: "Review history",
      icon: History,
      active: pathname.startsWith("/history"),
    },
    {
      href: wsHref("/how-it-works"),
      label: "How it works",
      icon: BookOpen,
      active: pathname.startsWith("/how-it-works"),
    },
    {
      href: wsHref("/validation"),
      label: "Research & results",
      icon: BarChart3,
      active: pathname.startsWith("/validation"),
    },
  ];

  return (
    <header className="no-print sticky top-0 z-40 bg-[#122b21] text-[#f2f6f3] border-b border-[#214536]">
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-3">
        <div className="flex items-center gap-4 xl:gap-6 min-w-0">
          <Link href={wsHref("/")} className="flex items-center gap-2.5 shrink-0">
            <span className="w-8.5 h-8.5 rounded-lg bg-[#1f6349] border border-[#348a69] flex items-center justify-center text-white">
              <Trees className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="flex flex-col leading-tight">
              <span className="text-[16.5px] font-semibold tracking-tight text-white">
                TwinCheck
              </span>
              <span className="text-[11px] text-[#b4d1c3]">
                Madre de Dios, Peru
              </span>
            </div>
          </Link>

          <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  aria-current={item.active ? "page" : undefined}
                  className={`tc-btn-press flex items-center gap-1.5 px-3 py-2 rounded-lg text-[13.5px] font-medium whitespace-nowrap ${
                    item.active
                      ? "bg-[#1e4a38] text-white"
                      : "text-[#cbe0d5] hover:text-white hover:bg-[#193b2d]"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openDemoPaths}
            className={`tc-btn-press hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-semibold border whitespace-nowrap ${
              isDemo
                ? "bg-[#f59e0b] text-[#291002] border-[#fbbf24] hover:bg-[#fbbf24]"
                : "bg-[#193a2d] text-[#e3f2ea] border-[#2e634d] hover:bg-[#224d3c]"
            }`}
            title="Open curated demonstration paths (A–F) and isolated demonstration workspace"
          >
            <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isDemo ? "Demo paths" : "Demo mode"}</span>
          </button>

          <button
            type="button"
            onClick={openShortcutsHelp}
            aria-label="Keyboard shortcuts help"
            title="Keyboard shortcuts (?)"
            className="hidden sm:inline-flex items-center justify-center p-2 rounded-lg text-[#cbe0d5] hover:text-white hover:bg-[#193b2d] min-h-[36px] min-w-[36px]"
          >
            <Keyboard className="w-4 h-4" aria-hidden="true" />
          </button>

          <span
            className="hidden 2xl:inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#193a2d] border border-[#2a5945] text-[12px] text-[#d4e8de] whitespace-nowrap"
            title="All satellite images and alerts are stored locally from August to October 2025 rather than a live satellite feed."
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
            Archived · Aug–Oct 2025
          </span>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            className="lg:hidden p-2 rounded-lg text-[#d7e8df] hover:bg-[#193b2d] min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile & Tablet Navigation Drawer */}
      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="tc-panel-enter lg:hidden bg-[#10251d] border-t border-[#214536] px-4 py-3 space-y-1"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[15px] font-medium ${
                  item.active
                    ? "bg-[#1e4a38] text-white"
                    : "text-[#cbe0d5] hover:bg-[#193b2d] hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div className="pt-2 mt-2 border-t border-[#214536] grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                openDemoPaths();
              }}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg text-[14px] font-semibold bg-[#193a2d] text-white hover:bg-[#224d3c]"
            >
              <FlaskConical className="w-4 h-4 text-amber-300" aria-hidden="true" />
              <span>Demo paths (A–F)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                startTour();
              }}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg text-[14px] font-medium text-[#cbe0d5] hover:bg-[#193b2d]"
            >
              <Play className="w-4 h-4 text-emerald-300" aria-hidden="true" />
              <span>Start guided tour</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                openShortcutsHelp();
              }}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg text-[14px] font-medium text-[#cbe0d5] hover:bg-[#193b2d]"
            >
              <Keyboard className="w-4 h-4" aria-hidden="true" />
              <span>Keyboard shortcuts</span>
            </button>
          </div>

          <div className="pt-2 px-3 text-[12px] text-[#b4d1c3]">
            Using archived Aug–Oct 2025 satellite data (not a live feed).
          </div>
        </nav>
      )}
      <ReadingProgress />
    </header>
  );
}
