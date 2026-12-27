"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

const LONG_PAGE_PREFIXES = ["/cases/", "/validation"];
const MIN_SCROLLABLE_PX = 320;

export function ReadingProgress() {
  const pathname = usePathname();
  const isLongRoute = LONG_PAGE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isLongRoute) {
      setVisible(false);
      setProgress(0);
      return;
    }

    let rafId: number | null = null;

    const measure = () => {
      rafId = null;
      const doc = document.documentElement;
      const maxScroll = doc.scrollHeight - window.innerHeight;
      if (maxScroll < MIN_SCROLLABLE_PX) {
        setVisible(false);
        setProgress(0);
        return;
      }
      setVisible(true);
      const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      setProgress(ratio);
    };

    const schedule = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });

    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    ro?.observe(document.documentElement);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      ro?.disconnect();
    };
  }, [isLongRoute, pathname]);

  if (!isLongRoute || !visible) return null;

  const pct = Math.round(progress * 100);

  return (
    <div
      role="progressbar"
      aria-label="Reading progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="no-print h-[2.5px] w-full bg-[#193b2d] overflow-hidden"
    >
      <div
        className="h-full w-full bg-[#34d399] origin-left"
        style={{
          transform: `scaleX(${progress})`,
          transition: "transform var(--dur-fast) var(--ease-out-calm)",
        }}
      />
    </div>
  );
}
