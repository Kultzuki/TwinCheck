"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  Compass,
  History,
  Menu,
  Trees,
  X,
} from "lucide-react";

const LAST_CASE_KEY = "twincheck_last_case_id";

export function TopNav() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [currentCaseId, setCurrentCaseId] = useState<string>("MDD-0235");

  useEffect(() => {
    // Remember active alert whenever user visits /cases/MDD-xxxx
    const match = pathname.match(/^\/cases\/(MDD-\d{4})/);
    if (match?.[1]) {
      setCurrentCaseId(match[1]);
      try {
        window.localStorage.setItem(LAST_CASE_KEY, match[1]);
      } catch {
        // ignore storage errors
      }
      return;
    }
    try {
      const saved = window.localStorage.getItem(LAST_CASE_KEY);
      if (saved && /^MDD-\d{4}$/.test(saved)) {
        setCurrentCaseId(saved);
      }
    } catch {
      // ignore
    }
  }, [pathname]);

  // Close mobile menu on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const navItems = [
    {
      href: "/",
      label: "Alerts",
      icon: ClipboardList,
      active: pathname === "/",
    },
    {
      href: `/cases/${currentCaseId}`,
      label: "Current review",
      icon: Compass,
      active: pathname.startsWith("/cases/"),
    },
    {
      href: "/history",
      label: "Review history",
      icon: History,
      active: pathname.startsWith("/history"),
    },
    {
      href: "/how-it-works",
      label: "How it works",
      icon: BookOpen,
      active: pathname.startsWith("/how-it-works"),
    },
    {
      href: "/validation",
      label: "Research & results",
      icon: BarChart3,
      active: pathname.startsWith("/validation"),
    },
  ];

  return (
    <header className="no-print sticky top-0 z-40 bg-[#122b21] text-[#f2f6f3] border-b border-[#214536]">
      <div className="max-w-[1480px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6 min-w-0">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <span className="w-9 h-9 rounded-lg bg-[#1f6349] border border-[#348a69] flex items-center justify-center text-white">
              <Trees className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="flex flex-col leading-tight">
              <span className="text-[17px] font-semibold tracking-tight text-white">
                TwinCheck
              </span>
              <span className="text-[11px] text-[#a7c4b6]">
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
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-[14px] font-medium whitespace-nowrap transition-colors ${
                    item.active
                      ? "bg-[#1e4a38] text-white"
                      : "text-[#c5dcd0] hover:text-white hover:bg-[#193b2d]"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <span
            className="hidden xl:inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#193a2d] border border-[#2a5945] text-[12px] text-[#cbe2d6] whitespace-nowrap"
            title="All satellite images and alerts are stored locally from August to October 2025 rather than a live satellite feed."
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
            Archived dataset · Aug–Oct 2025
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
          className="lg:hidden bg-[#10251d] border-t border-[#214536] px-4 py-3 space-y-1"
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
                    : "text-[#c5dcd0] hover:bg-[#193b2d] hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
          <div className="pt-2 mt-2 border-t border-[#214536] px-3 text-[12px] text-[#a7c4b6]">
            Using archived Aug–Oct 2025 satellite data (not a live feed).
          </div>
        </nav>
      )}
    </header>
  );
}
