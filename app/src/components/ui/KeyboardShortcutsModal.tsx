"use client";

import { Keyboard } from "lucide-react";
import { AccessibleModal } from "@/components/ui/AccessibleModal";

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
  shortcutsEnabled: boolean;
  onToggleShortcuts: (enabled: boolean) => void;
}

const SHORTCUTS = [
  { key: "/", description: "Focus the alert search box (on the Alerts page)" },
  { key: "?", description: "Open or close this keyboard shortcuts guide" },
  { key: "← / →", description: "Step between historical dates (when timeline has focus) or move the Before & After slider" },
  { key: "Esc", description: "Close open dialogs, menus, or cancel active map drawing" },
  { key: "Tab / Shift+Tab", description: "Move forward or backward through interactive controls" },
];

export function KeyboardShortcutsModal({
  open,
  onClose,
  shortcutsEnabled,
  onToggleShortcuts,
}: KeyboardShortcutsModalProps) {
  return (
    <AccessibleModal
      open={open}
      onClose={onClose}
      title="Keyboard shortcuts & accessibility"
      subtitle="TwinCheck's core investigation workflow works with a keyboard alone. Irreversible actions are never bound to a single key."
    >
      <div className="space-y-4 text-[14px]">
        <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl divide-y divide-[var(--border-soft)]">
          {SHORTCUTS.map((s) => (
            <div key={s.key} className="px-4 py-2.5 flex items-center justify-between gap-4">
              <span className="text-[var(--ink-secondary)]">{s.description}</span>
              <kbd className="px-2.5 py-1 rounded-md bg-white border border-[var(--border-strong)] font-mono-tabular text-[12.5px] font-semibold text-[var(--ink-primary)] shrink-0">
                {s.key}
              </kbd>
            </div>
          ))}
        </div>

        <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[var(--bg-page)] border border-[var(--border-soft)] cursor-pointer">
          <input
            type="checkbox"
            checked={shortcutsEnabled}
            onChange={(e) => onToggleShortcuts(e.target.checked)}
            className="accent-[var(--brand-forest)] mt-1 w-4 h-4 shrink-0"
          />
          <div className="space-y-0.5">
            <div className="font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
              <Keyboard className="w-4 h-4 text-[var(--brand-forest)]" aria-hidden="true" />
              <span>Enable single-character shortcuts (/ and ?)</span>
            </div>
            <p className="text-[12.5px] text-[var(--ink-muted)]">
              Automatically paused whenever you are typing in an input, search box, or note field.
              Uncheck this if you use assistive tools that rely on single-key commands.
            </p>
          </div>
        </label>

        <p className="text-[12.5px] text-[var(--ink-muted)]">
          Tip: You can also record map observations without a mouse by opening{" "}
          <strong>Explore on Map &amp; Draw Notes → Mark on map → Place note at alert center</strong>.
        </p>
      </div>
    </AccessibleModal>
  );
}
