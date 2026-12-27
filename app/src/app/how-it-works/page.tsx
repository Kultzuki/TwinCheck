import {
  ArrowLeft,
  ArrowRight,
  Cloud,
  Columns2,
  Compass,
  Flag,
  RotateCcw,
  ShieldCheck,
  Trees,
} from "lucide-react";
import { HowItWorksActions } from "@/components/tour/HowItWorksActions";
import { WorkspaceLink } from "@/components/ui/WorkspaceLink";

const EXAMPLES = [
  {
    id: "MDD-0235",
    title: "Clear forest loss inside a protected reserve",
    description:
      "Clearing spreads along a creek inside Tambopata National Reserve. Both satellite images and cloud-penetrating radar support forest loss.",
    tag: "Flag for investigation example",
  },
  {
    id: "MDD-1245",
    title: "Real clearing even though the alert was withdrawn",
    description:
      "Two riverside forest patches were cleared, yet the upstream alert provider later removed 95% of the alert. Use the timeline slider to inspect September 1 vs. September 10.",
    tag: "Why revisiting decisions matters",
  },
  {
    id: "MDD-1197",
    title: "Seasonal drying across the wider forest",
    description:
      "The marked area looked less green in September, but 12 comparable forests nearby browned at the same rate—pointing to dry-season weather rather than tree cutting.",
    tag: "Nearby forest comparison example",
  },
  {
    id: "MDD-3087",
    title: "Cloud cover mistaken for forest loss",
    description:
      "Thick cloud sat directly over the forest on the alert date. Later clear satellite images show the trees are completely intact.",
    tag: "Clear dismissal example",
  },
];

const TERMS = [
  {
    term: "Forest greenness (NDVI)",
    detail:
      "Satellites measure how strongly leaves reflect near-infrared light. Dense rainforest scores around 0.85; bare soil or freshly cleared land drops sharply. Because clouds and dry seasons also affect greenness, TwinCheck always checks multiple clear dates and nearby forests.",
  },
  {
    term: "Nearby comparison forests (Spatial Twins)",
    detail:
      "Before deciding whether a drop in greenness is unusual, TwinCheck matches the alert against up to 12 similar undisturbed forest patches 300 m–5 km away with matching elevation, slope, tree cover, and previous-year seasonal behaviour.",
  },
  {
    term: "Cloud-penetrating radar (Sentinel-1)",
    detail:
      "Unlike optical cameras, radar sees through clouds and measures the physical structure of tall tree canopy. When radar drops sharply relative to nearby forests on the same satellite track, it adds independent support—though missing a small clearing on radar never proves forest is intact.",
  },
  {
    term: "Hectare (ha)",
    detail:
      "A standard unit of land area equal to 10,000 square meters—roughly the size of an international soccer field (about 2.47 acres).",
  },
  {
    term: "Withdrawn alert",
    detail:
      "Alert providers sometimes remove earlier low-confidence alerts in newer releases. In our Madre de Dios archive, 37.7% of low-confidence alert pixels were later withdrawn—including several real clearings—so a withdrawal never proves an alert was a false alarm.",
  },
  {
    term: "Review priority vs. evidence certainty",
    detail:
      "Priority ranks which alerts deserve attention first (for example, large clearings inside protected areas). It is an ordering guide, not a percentage probability of deforestation. An uncertain alert can still deserve careful review.",
  },
];

export default function HowItWorksPage() {
  return (
    <div className="max-w-[1160px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
      <header className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-6 sm:p-7 space-y-3">
        <WorkspaceLink
          href="/"
          className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[var(--brand-forest)] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to forest alerts</span>
        </WorkspaceLink>
        <h1 className="text-[26px] sm:text-[32px] font-semibold tracking-tight text-[var(--ink-primary)] leading-tight">
          How TwinCheck works
        </h1>
        <p className="text-[15.5px] text-[var(--ink-secondary)] leading-relaxed max-w-3xl">
          Automated satellite alerts help conservation teams spot forest clearing quickly, but
          clouds, dry-season leaf browning, shifting river sandbars, and already-open farms create
          many false alarms—while real clearings are sometimes dismissed or withdrawn too early.
          TwinCheck brings dated imagery and clear evidence checks into one review workspace.
        </p>
        <HowItWorksActions />
      </header>

      {/* 4-Step Review Journey */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            step: "Step 1",
            title: "Compare before & after",
            icon: Columns2,
            text: "Slide between clear satellite photos taken before and after the alert. Watch for brown bare earth appearing inside the red marked outline.",
          },
          {
            step: "Step 2",
            title: "Check nearby forests",
            icon: Trees,
            text: "See whether similar undisturbed forests nearby stayed green or browned together. Shared browning usually points to seasonal weather.",
          },
          {
            step: "Step 3",
            title: "Rule out other causes",
            icon: Cloud,
            text: "Check whether clouds blocked the alert day, whether the area was a river sandbar beforehand, and whether radar or fire data add context.",
          },
          {
            step: "Step 4",
            title: "Record a checkable decision",
            icon: Flag,
            text: "Flag for investigation, wait for clearer imagery, or dismiss while noting what future clear satellite images should confirm.",
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.step}
              className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-5 space-y-2.5"
            >
              <div className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-[var(--brand-forest)] uppercase tracking-wide">
                <Icon className="w-4 h-4" aria-hidden="true" />
                <span>{item.step}</span>
              </div>
              <h2 className="text-[16.5px] font-semibold text-[var(--ink-primary)]">
                {item.title}
              </h2>
              <p className="text-[14px] text-[var(--ink-secondary)] leading-relaxed">
                {item.text}
              </p>
            </div>
          );
        })}
      </section>

      {/* Watchdog & Tamper-Evident History */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-6 space-y-2.5">
          <div className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-[var(--brand-forest)] uppercase tracking-wide">
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Watchdog monitoring</span>
          </div>
          <h2 className="text-[19px] font-semibold text-[var(--ink-primary)]">
            Every dismissal is a prediction that new satellite evidence can prove wrong
          </h2>
          <p className="text-[14.5px] text-[var(--ink-secondary)] leading-relaxed">
            When you dismiss an alert, TwinCheck remembers why. If later satellite images show
            something different, it can bring the alert back for another review.
          </p>
          <p className="text-[13.5px] text-[var(--ink-muted)] leading-relaxed">
            Cloudy images or elapsed time alone never reopen an alert. In this prototype, Watchdog
            runs as an interactive <strong>historical replay</strong> over archived Aug–Oct 2025
            satellite observations rather than a live satellite feed.
          </p>
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-6 space-y-2.5">
          <div className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-[var(--brand-forest)] uppercase tracking-wide">
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>Tamper-evident review history</span>
          </div>
          <h2 className="text-[19px] font-semibold text-[var(--ink-primary)]">
            Verifiable record of every decision and reopening
          </h2>
          <p className="text-[14.5px] text-[var(--ink-secondary)] leading-relaxed">
            Every decision, map note, Watchdog check, and reopening is stored append-only and
            linked with SHA-256 integrity hashes. Export any alert as JSON and verify it in the
            Review History tool to detect edited, reordered, or deleted entries.
          </p>
          <p className="text-[13.5px] text-[var(--ink-muted)] leading-relaxed">
            Honest limit: a local hash chain is tamper-evident, not unbreakable—save the final
            chain reference separately if you need to detect wholesale rewriting of a local file.
          </p>
        </div>
      </section>

      {/* Try Real Archived Examples */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-6 space-y-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--brand-forest)] uppercase tracking-wide">
            <Compass className="w-4 h-4" />
            <span>Guided examples using real archived data</span>
          </div>
          <h2 className="text-[20px] font-semibold text-[var(--ink-primary)]">
            Try four real forest alerts from Madre de Dios
          </h2>
          <p className="text-[14.5px] text-[var(--ink-secondary)]">
            These four archived alerts from August–October 2025 illustrate the main situations a
            reviewer encounters.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {EXAMPLES.map((ex) => (
            <WorkspaceLink
              key={ex.id}
              href={`/cases/${ex.id}`}
              className="group bg-[var(--bg-page)] border border-[var(--border-soft)] hover:border-[var(--brand-forest)] rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-semibold text-[var(--brand-forest)]">{ex.tag}</span>
                  <span className="font-mono-tabular text-[var(--ink-muted)]">{ex.id}</span>
                </div>
                <h3 className="text-[16px] font-semibold text-[var(--ink-primary)] group-hover:text-[var(--brand-forest)]">
                  {ex.title}
                </h3>
                <p className="text-[14px] text-[var(--ink-secondary)] leading-relaxed">
                  {ex.description}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--brand-forest)]">
                <span>Inspect {ex.id}</span>
                <ArrowRight className="w-4 h-4" />
              </span>
            </WorkspaceLink>
          ))}
        </div>
      </section>

      {/* Plain-English Glossary */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-[20px] font-semibold text-[var(--ink-primary)]">
            Plain-English glossary
          </h2>
          <p className="text-[14px] text-[var(--ink-secondary)]">
            Simple explanations of satellite and conservation terms you may see in TwinCheck.
          </p>
        </div>

        <dl className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {TERMS.map((t) => (
            <div
              key={t.term}
              className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 space-y-1.5"
            >
              <dt className="text-[15px] font-semibold text-[var(--ink-primary)]">{t.term}</dt>
              <dd className="text-[14px] text-[var(--ink-secondary)] leading-relaxed">
                {t.detail}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
