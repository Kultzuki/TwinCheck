function SkeletonBlock({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton ${className}`} />;
}

export function QueueSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="max-w-[1480px] w-full mx-auto px-4 sm:px-6 py-4 space-y-3.5"
    >
      <span className="sr-only">Loading forest alerts queue and regional map…</span>

      {/* Header + 3 summary callouts */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-4 sm:px-5 sm:py-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="space-y-2 max-w-2xl w-full">
            <div className="flex items-center gap-2">
              <SkeletonBlock className="h-4 w-32 rounded-full" />
              <SkeletonBlock className="h-5 w-52 rounded-full" />
            </div>
            <SkeletonBlock className="h-7 w-72 sm:w-96 max-w-full" />
            <SkeletonBlock className="h-4 w-full max-w-xl" />
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <SkeletonBlock className="h-10 w-52 rounded-xl" />
            <SkeletonBlock className="h-10 w-28 rounded-xl" />
            <SkeletonBlock className="h-10 w-28 rounded-xl" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="rounded-xl px-3.5 py-2.5 border border-[var(--border-soft)] border-l-4 border-l-[var(--border-strong)] bg-[var(--bg-page)] space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <SkeletonBlock className="h-3.5 w-24" />
                <SkeletonBlock className="h-3 w-28" />
              </div>
              <SkeletonBlock className="h-6 w-28" />
            </div>
          ))}
        </div>
      </section>

      {/* Search & filter bar */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-3.5 space-y-2.5">
        <div className="flex flex-col xl:flex-row xl:items-center gap-2.5">
          <SkeletonBlock className="h-10 flex-1 rounded-xl" />
          <div className="grid grid-cols-1 sm:grid-cols-3 xl:flex gap-2">
            <SkeletonBlock className="h-10 w-full xl:w-44 rounded-xl" />
            <SkeletonBlock className="h-10 w-full xl:w-44 rounded-xl" />
            <SkeletonBlock className="h-10 w-full xl:w-44 rounded-xl" />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <SkeletonBlock className="h-7 w-44 rounded-full" />
            <SkeletonBlock className="h-7 w-40 rounded-full" />
            <SkeletonBlock className="h-7 w-40 rounded-full" />
          </div>
          <SkeletonBlock className="h-4 w-36" />
        </div>
      </section>

      {/* Alert cards + sticky map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="bg-[var(--bg-surface)] rounded-2xl p-4 sm:p-4.5 border border-[var(--border-soft)] border-l-4 border-l-[var(--border-strong)]"
            >
              <div className="flex flex-col sm:flex-row items-start gap-3.5 sm:gap-4">
                <SkeletonBlock className="w-full sm:w-24 h-32 sm:h-24 rounded-xl shrink-0" />
                <div className="flex-1 min-w-0 space-y-2.5 w-full">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1.5 flex-1">
                      <SkeletonBlock className="h-3.5 w-48 max-w-full" />
                      <SkeletonBlock className="h-5 w-72 max-w-full" />
                    </div>
                    <SkeletonBlock className="h-9 w-28 rounded-xl shrink-0 hidden sm:block" />
                  </div>
                  <SkeletonBlock className="h-4 w-full" />
                  <SkeletonBlock className="h-4 w-4/5" />
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    <SkeletonBlock className="h-6 w-24 rounded-full" />
                    <SkeletonBlock className="h-6 w-32 rounded-full" />
                    <SkeletonBlock className="h-6 w-24 rounded-full" />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <aside className="hidden lg:block lg:col-span-5 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <SkeletonBlock className="h-4 w-44" />
            <SkeletonBlock className="h-3.5 w-36" />
          </div>
          <SkeletonBlock className="h-[calc(100vh-140px)] max-h-[760px] w-full rounded-2xl border border-[var(--border-soft)]" />
        </aside>
      </div>
    </div>
  );
}

export function CaseReviewSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="flex-1 flex flex-col"
    >
      <span className="sr-only">Loading alert review workspace and satellite evidence…</span>

      {/* Contextual sub-bar + section navigator */}
      <div className="bg-[var(--bg-surface)] border-b border-[var(--border-soft)]">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SkeletonBlock className="h-9 w-24 rounded-lg" />
            <SkeletonBlock className="h-9 w-56 rounded-lg" />
          </div>
          <div className="flex items-center gap-2">
            <SkeletonBlock className="h-9 w-32 rounded-lg hidden sm:block" />
            <SkeletonBlock className="h-9 w-20 rounded-lg hidden md:block" />
            <SkeletonBlock className="h-9 w-20 rounded-lg hidden md:block" />
            <SkeletonBlock className="h-9 w-36 rounded-lg" />
          </div>
        </div>
        <div className="border-t border-[var(--border-soft)] bg-[var(--bg-page)]/95">
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-1.5 flex items-center gap-2 overflow-hidden">
            <SkeletonBlock className="h-6 w-28 rounded-full shrink-0" />
            <SkeletonBlock className="h-6 w-32 rounded-full shrink-0" />
            <SkeletonBlock className="h-6 w-40 rounded-full shrink-0" />
            <SkeletonBlock className="h-6 w-44 rounded-full shrink-0" />
            <SkeletonBlock className="h-6 w-36 rounded-full shrink-0" />
          </div>
        </div>
      </div>

      <div className="max-w-[1320px] w-full mx-auto px-4 sm:px-6 py-3.5 sm:py-4 space-y-4">
        {/* Case brief */}
        <section className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-4 sm:p-4.5 space-y-3">
          <SkeletonBlock className="h-3.5 w-64 max-w-full" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SkeletonBlock className="h-7 w-96 max-w-full" />
            <div className="flex gap-1.5">
              <SkeletonBlock className="h-6 w-28 rounded-full" />
              <SkeletonBlock className="h-6 w-20 rounded-full" />
              <SkeletonBlock className="h-6 w-24 rounded-full" />
            </div>
          </div>
          <SkeletonBlock className="h-4 w-full max-w-3xl" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl px-3 py-2.5 space-y-1.5"
              >
                <SkeletonBlock className="h-3 w-28" />
                <SkeletonBlock className="h-5 w-20" />
                <SkeletonBlock className="h-2.5 w-32" />
              </div>
            ))}
          </div>
        </section>

        {/* Satellite viewer stage */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1.5">
              <SkeletonBlock className="h-6 w-72 max-w-full" />
              <SkeletonBlock className="h-4 w-96 max-w-full" />
            </div>
            <SkeletonBlock className="h-10 w-64 rounded-xl" />
          </div>
          <SkeletonBlock className="h-[360px] sm:h-[440px] w-full rounded-2xl border border-[var(--border-soft)]" />
          <SkeletonBlock className="h-24 w-full rounded-2xl border border-[var(--border-soft)]" />
        </section>

        {/* Nearby forests & supporting evidence cards */}
        <section className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-5 space-y-3">
          <SkeletonBlock className="h-6 w-60" />
          <SkeletonBlock className="h-4 w-full max-w-2xl" />
          <SkeletonBlock className="h-48 w-full rounded-xl" />
        </section>
      </div>
    </div>
  );
}

export function HistorySkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="max-w-[1160px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6"
    >
      <span className="sr-only">Loading review history and audit summary…</span>

      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-6 space-y-4">
        <SkeletonBlock className="h-4 w-36" />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2 flex-1">
            <SkeletonBlock className="h-8 w-56" />
            <SkeletonBlock className="h-4 w-full max-w-xl" />
          </div>
          <SkeletonBlock className="h-10 w-40 rounded-xl shrink-0" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-3.5 space-y-2"
            >
              <SkeletonBlock className="h-3.5 w-28" />
              <SkeletonBlock className="h-6 w-16" />
            </div>
          ))}
        </div>
      </div>

      <SkeletonBlock className="h-28 w-full rounded-2xl border border-[var(--border-soft)]" />

      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <SkeletonBlock className="h-6 w-28 rounded-full" />
                <SkeletonBlock className="h-4 w-20" />
              </div>
              <SkeletonBlock className="h-8 w-24 rounded-lg" />
            </div>
            <SkeletonBlock className="h-5 w-64 max-w-full" />
            <SkeletonBlock className="h-4 w-full" />
            <SkeletonBlock className="h-4 w-3/4" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ValidationSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-6 space-y-5"
    >
      <span className="sr-only">Loading research results and benchmark charts…</span>

      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-6 space-y-3">
        <SkeletonBlock className="h-4 w-44" />
        <SkeletonBlock className="h-8 w-80 max-w-full" />
        <SkeletonBlock className="h-4 w-full max-w-2xl" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-4 space-y-2"
          >
            <SkeletonBlock className="h-3.5 w-28" />
            <SkeletonBlock className="h-7 w-20" />
            <SkeletonBlock className="h-3 w-36" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SkeletonBlock className="h-72 w-full rounded-2xl border border-[var(--border-soft)]" />
        <SkeletonBlock className="h-72 w-full rounded-2xl border border-[var(--border-soft)]" />
      </div>
    </div>
  );
}

export function DemoStatsSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-2 py-0.5">
      <span className="sr-only">Checking demonstration workspace…</span>
      <SkeletonBlock className="h-4 w-3/4" />
      <SkeletonBlock className="h-4 w-2/3" />
      <SkeletonBlock className="h-4 w-1/2" />
    </div>
  );
}
