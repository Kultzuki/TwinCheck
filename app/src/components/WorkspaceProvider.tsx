"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  parseWorkspaceMode,
  withWorkspaceQuery,
  WORKSPACE_QUERY_PARAM,
  type WorkspaceMode,
} from "@/lib/workspace";
import { DemoWorkspaceBar } from "./demo/DemoWorkspaceBar";
import { DemoResetModal } from "./demo/DemoResetModal";
import { DemoPathsModal } from "./demo/DemoPathsModal";
import { KeyboardShortcutsModal } from "./ui/KeyboardShortcutsModal";
import { GuidedTour } from "./tour/GuidedTour";
import { FirstVisitIntro } from "./tour/FirstVisitIntro";

const INTRO_SEEN_KEY = "twincheck_welcome_seen_v6";
const SHORTCUTS_KEY = "twincheck_shortcuts_enabled";

interface WorkspaceContextValue {
  workspace: WorkspaceMode;
  isDemo: boolean;
  resetGeneration: number;
  wsHref: (href: string) => string;
  enterDemo: (targetHref?: string) => void;
  exitDemo: () => void;
  openDemoReset: () => void;
  openDemoPaths: () => void;
  openWelcomeIntro: () => void;
  startTour: () => void;
  openShortcutsHelp: () => void;
  shortcutsEnabled: boolean;
  setShortcutsEnabled: (v: boolean) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used within WorkspaceProvider");
  }
  return ctx;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return true;
  if (target.isContentEditable) return true;
  return false;
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Workspace mode is strictly URL-driven per tab so concurrent tabs never interfere
  const workspace: WorkspaceMode = useMemo(() => {
    return parseWorkspaceMode(searchParams.get(WORKSPACE_QUERY_PARAM)) ?? "normal";
  }, [searchParams]);

  const isDemo = workspace === "demo";

  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [pathsModalOpen, setPathsModalOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [tourActive, setTourActive] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [shortcutsEnabled, setShortcutsEnabledState] = useState(true);
  const [globalNotice, setGlobalNotice] = useState<string | null>(null);
  const [resetGeneration, setResetGeneration] = useState(0);

  const announce = useCallback((msg: string) => {
    setGlobalNotice(msg);
    window.setTimeout(() => {
      setGlobalNotice((cur) => (cur === msg ? null : cur));
    }, 5500);
  }, []);

  // Load saved preferences once on client
  useEffect(() => {
    try {
      const savedShortcuts = window.localStorage.getItem(SHORTCUTS_KEY);
      if (savedShortcuts === "0") setShortcutsEnabledState(false);
    } catch {
      // ignore storage restrictions
    }
  }, []);

  const markIntroSeen = useCallback(() => {
    setWelcomeOpen(false);
    try {
      window.localStorage.setItem(INTRO_SEEN_KEY, "1");
    } catch {
      // ignore
    }
  }, []);

  const setShortcutsEnabled = useCallback((enabled: boolean) => {
    setShortcutsEnabledState(enabled);
    try {
      window.localStorage.setItem(SHORTCUTS_KEY, enabled ? "1" : "0");
    } catch {
      // ignore
    }
  }, []);

  const wsHref = useCallback(
    (href: string) => withWorkspaceQuery(href, workspace),
    [workspace]
  );

  const enterDemo = useCallback(
    (targetHref?: string) => {
      if (targetHref) {
        router.push(withWorkspaceQuery(targetHref, "demo"));
        return;
      }
      const params = new URLSearchParams(searchParams.toString());
      params.set(WORKSPACE_QUERY_PARAM, "demo");
      router.push(`${pathname}?${params.toString()}`);
    },
    [pathname, router, searchParams]
  );

  const exitDemo = useCallback(() => {
    setTourActive(false);
    const params = new URLSearchParams(searchParams.toString());
    params.delete(WORKSPACE_QUERY_PARAM);
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
    announce("Returned to normal review workspace.");
  }, [announce, pathname, router, searchParams]);

  const startTour = useCallback(() => {
    markIntroSeen();
    setPathsModalOpen(false);
    setTourStep(0);
    setTourActive(true);
    router.push("/?workspace=demo");
  }, [markIntroSeen, router]);

  const anyProviderModalOpen =
    resetModalOpen || pathsModalOpen || shortcutsModalOpen || welcomeOpen;

  // Global keyboard shortcuts: `/` focuses alert search, `?` opens shortcuts help.
  // Strictly disabled while ANY modal dialog is open so focus never escapes behind a modal.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!shortcutsEnabled) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      const hasOpenModal =
        anyProviderModalOpen ||
        Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
      if (hasOpenModal) return;

      if (e.key === "?") {
        e.preventDefault();
        setShortcutsModalOpen(true);
      } else if (e.key === "/") {
        const searchEl = document.querySelector<HTMLInputElement>(
          'input[data-shortcut-search="true"]'
        );
        if (searchEl) {
          e.preventDefault();
          searchEl.focus();
          searchEl.select();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shortcutsEnabled, anyProviderModalOpen]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      workspace,
      isDemo,
      resetGeneration,
      wsHref,
      enterDemo,
      exitDemo,
      openDemoReset: () => setResetModalOpen(true),
      openDemoPaths: () => setPathsModalOpen(true),
      openWelcomeIntro: () => setWelcomeOpen(true),
      startTour,
      openShortcutsHelp: () => setShortcutsModalOpen(true),
      shortcutsEnabled,
      setShortcutsEnabled,
    }),
    [workspace, isDemo, resetGeneration, wsHref, enterDemo, exitDemo, startTour, shortcutsEnabled, setShortcutsEnabled]
  );

  return (
    <WorkspaceContext.Provider value={value}>
      <div
        className="flex flex-col flex-1 min-h-screen"
        inert={anyProviderModalOpen ? true : undefined}
      >
        {isDemo && (
          <DemoWorkspaceBar
            onOpenPaths={() => setPathsModalOpen(true)}
            onOpenReset={() => setResetModalOpen(true)}
            onExitDemo={exitDemo}
          />
        )}

        {globalNotice && (
          <div
            role="status"
            aria-live="polite"
            className="no-print bg-[#122b21] text-emerald-100 px-4 py-2 text-[13.5px] font-medium border-b border-[#214536]"
          >
            <div className="max-w-[1480px] mx-auto flex items-center justify-between gap-3">
              <span>{globalNotice}</span>
              <button
                type="button"
                onClick={() => setGlobalNotice(null)}
                className="text-emerald-300 hover:text-white underline text-[12.5px] shrink-0"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {children}
      </div>

      <DemoResetModal
        open={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        onResetComplete={(msg) => {
          setResetGeneration((g) => g + 1);
          announce(msg);
          router.refresh();
        }}
      />

      <DemoPathsModal
        open={pathsModalOpen}
        onClose={() => setPathsModalOpen(false)}
        onStartTour={startTour}
        onOpenReset={() => setResetModalOpen(true)}
      />

      <KeyboardShortcutsModal
        open={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
        shortcutsEnabled={shortcutsEnabled}
        onToggleShortcuts={setShortcutsEnabled}
      />

      <FirstVisitIntro
        open={welcomeOpen}
        onStartGuided={startTour}
        onExploreAlerts={markIntroSeen}
        onSkip={markIntroSeen}
      />

      <GuidedTour
        active={tourActive}
        stepIndex={tourStep}
        onChangeStep={setTourStep}
        onClose={(completed) => {
          setTourActive(false);
          if (completed) {
            announce("Guided tour complete. You are in the isolated demonstration workspace.");
          }
        }}
      />
    </WorkspaceContext.Provider>
  );
}
