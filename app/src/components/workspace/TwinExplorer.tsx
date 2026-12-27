"use client";

import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChevronDown, ChevronUp, HelpCircle, MapPin, Table2, Trees } from "lucide-react";
import type { CaseDetail, TimelineStep, TwinItem } from "@/lib/types";
import { buildCaseNarrative, formatHumanDate } from "@/lib/plain-language";

function computeTwinChangeAsOf(twin: TwinItem, asOfDate: string): number | null {
  const validDates = Object.keys(twin.series)
    .filter((d) => d <= asOfDate && twin.series[d] !== null && twin.series[d] !== undefined)
    .sort();
  if (validDates.length === 0) return null;
  const latestVal = twin.series[validDates[validDates.length - 1]!];
  if (latestVal === null || latestVal === undefined) return null;
  return Number((latestVal - twin.ndvi).toFixed(3));
}

interface TwinExplorerProps {
  caseData: CaseDetail;
  activeStep: TimelineStep;
  selectedTwinId: string | null;
  onSelectTwin: (id: string) => void;
  onLocateTwin: (lon: number, lat: number, id: string) => void;
  onShowTwinsOnMap: () => void;
  scientificMode?: boolean;
}

export function TwinExplorer({
  caseData,
  activeStep,
  selectedTwinId,
  onSelectTwin,
  onLocateTwin,
  onShowTwinsOnMap,
  scientificMode = false,
}: TwinExplorerProps) {
  const [showNdviExplainer, setShowNdviExplainer] = useState(scientificMode);
  const [showChartTable, setShowChartTable] = useState(false);
  const [showAllTwins, setShowAllTwins] = useState(false);
  const [failedCrops, setFailedCrops] = useState<Record<string, boolean>>({});

  const twins = caseData.twins;
  const datedTwinsTotal = activeStep.twins_total ?? twins.length;
  const selectedTwin = twins.find((t) => t.id === selectedTwinId) ?? twins[0] ?? null;
  const isPostCropAvailable = activeStep.as_of >= caseData.bounds.wide_post_date;
  const { comparisonTakeaway } = useMemo(
    () => buildCaseNarrative(caseData, activeStep),
    [caseData, activeStep]
  );

  // Build greenness chart strictly up to activeStep.as_of (zero future leakage)
  const chartData = useMemo(() => {
    return caseData.observations
      .filter((o) => o.date <= activeStep.as_of && o.known_date <= activeStep.as_of)
      .filter((o) => o.alert_ndvi !== null || o.twin_median_ndvi !== null)
      .map((o) => ({
        date: formatHumanDate(o.date, "short"),
        fullDate: formatHumanDate(o.date),
        alert: o.alert_ndvi,
        twins: o.twin_median_ndvi,
        selectedTwin: selectedTwin ? selectedTwin.series[o.date] ?? null : null,
      }));
  }, [caseData.observations, activeStep.as_of, selectedTwin]);

  const alertShortDate = formatHumanDate(caseData.first_date, "short");

  return (
    <section
      data-tour="nearby-forests"
      aria-labelledby="nearby-forests-heading"
      className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl p-5 sm:p-6 space-y-5"
    >
      {/* Clear Question & Plain-English Concept Intro */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--brand-forest)] uppercase tracking-wide">
            <Trees className="w-4 h-4" aria-hidden="true" />
            <span>Compare with nearby forests</span>
          </div>
          <h2
            id="nearby-forests-heading"
            className="text-[20px] sm:text-[22px] font-semibold tracking-tight text-[var(--ink-primary)]"
          >
            Is this change happening everywhere nearby?
          </h2>
          <p className="text-[14.5px] text-[var(--ink-secondary)] leading-relaxed">
            Forests can become less green because of dry-season weather. TwinCheck compares this
            marked area with similar undisturbed forests nearby on the exact same satellite dates
            to help tell local clearing apart from seasonal drying.
          </p>
        </div>

        {twins.length >= 5 && (
          <button
            type="button"
            onClick={onShowTwinsOnMap}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-[13.5px] font-semibold bg-[var(--bg-sage)] hover:bg-[var(--brand-forest)] text-[var(--brand-forest)] hover:text-white transition-colors shrink-0 self-start"
          >
            <MapPin className="w-4 h-4" aria-hidden="true" />
            <span>Show comparison areas on map</span>
          </button>
        )}
      </div>

      {/* Plain-English Conclusion Banner */}
      <div
        className={`rounded-xl p-4 border text-[15px] leading-relaxed ${
          twins.length < 5
            ? "bg-[var(--status-info-bg)] border-[var(--status-info-border)] text-[#123d5e]"
            : activeStep.checks.season.status === "local_change"
            ? "bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[#7a1912]"
            : "bg-[var(--bg-sage)] border-[#c6ded1] text-[var(--ink-primary)]"
        }`}
      >
        <div className="font-semibold">{comparisonTakeaway}</div>
        {twins.length >= 5 && (
          <p className="text-[13px] opacity-85 mt-1">
            {datedTwinsTotal} similar forest areas were matched for this dated outline;{" "}
            {activeStep.twins_used} had cloud-free views on the latest comparison date. Comparison
            strengthens interpretation but cannot conclusively prove deforestation on its own.
          </p>
        )}
      </div>

      {twins.length < 5 ? (
        <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 text-[14px] text-[var(--ink-secondary)] flex items-start gap-3">
          <HelpCircle className="w-5 h-5 text-[var(--status-info)] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold text-[var(--ink-primary)]">
              Why are comparison forests unavailable here?
            </p>
            <p>
              {caseData.final.reading === "not_forest_before"
                ? "Before the alert, less than 30% of this marked area was dense forest (for example, a river sandbar or open ground), so forest comparison patches are not matched."
                : `TwinCheck requires at least 5 comparable undisturbed forests within 5 km that match this area's elevation, slope, tree cover, and previous-year seasonal behaviour. Only ${twins.length} qualified here, so the system flags this alert as needing more evidence rather than guessing.`}
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* Two-Column Visual Evidence: Plain-Language Chart + Side-by-Side Patch Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Greenness Over Time Chart */}
            <div className="lg:col-span-7 bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
                    Forest greenness over time (through {formatHumanDate(activeStep.as_of, "short")})
                  </h3>
                  <p className="text-[12.5px] text-[var(--ink-muted)]">
                    Higher = greener, denser forest · Dashed red line = alert date ({alertShortDate})
                  </p>
                </div>
              </div>

              <div
                className="h-[240px] w-full"
                role="img"
                aria-label={`Line chart comparing vegetation greenness of alert ${caseData.id} against ${twins.length} similar nearby forests through ${formatHumanDate(activeStep.as_of)}`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 10, right: 14, left: -12, bottom: 2 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#dce1d9" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 12, fill: "#415149" }}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      domain={[0, 1]}
                      ticks={[0, 0.25, 0.5, 0.75, 1]}
                      tick={{ fontSize: 11.5, fill: "#607068" }}
                    />
                    <Tooltip
                      contentStyle={{
                        fontSize: "13px",
                        borderRadius: "10px",
                        border: "1px solid #d5dcd2",
                      }}
                      formatter={(value: number) => [value.toFixed(2), ""]}
                      labelFormatter={(_l, payload) =>
                        payload?.[0]?.payload?.fullDate ?? ""
                      }
                    />
                    <Legend wrapperStyle={{ fontSize: "12.5px", paddingTop: "6px" }} />
                    <ReferenceLine
                      x={alertShortDate}
                      stroke="#b42318"
                      strokeDasharray="4 4"
                    />
                    <Line
                      type="monotone"
                      dataKey="twins"
                      name="Similar nearby forests (median)"
                      stroke="#166534"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                      connectNulls
                    />
                    {selectedTwin && (
                      <Line
                        type="monotone"
                        dataKey="selectedTwin"
                        name={`Comparison forest #${selectedTwin.index}`}
                        stroke="#1d4ed8"
                        strokeWidth={1.75}
                        strokeDasharray="4 3"
                        dot={false}
                        connectNulls
                      />
                    )}
                    <Line
                      type="monotone"
                      dataKey="alert"
                      name="This alert area"
                      stroke="#b42318"
                      strokeWidth={3}
                      dot={{ r: 3.5 }}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {/* Plain-English NDVI Explanation & Accessible Data Table Disclosures */}
              <div className="pt-2 border-t border-[var(--border-soft)] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNdviExplainer((v) => !v)}
                    aria-expanded={showNdviExplainer}
                    className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--brand-forest)] hover:underline py-1"
                  >
                    {showNdviExplainer ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                    <span>How is forest greenness measured? (About NDVI)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowChartTable((v) => !v)}
                    aria-expanded={showChartTable}
                    className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] py-1"
                  >
                    <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{showChartTable ? "Hide data table" : "View data as table"}</span>
                  </button>
                </div>

                {showNdviExplainer && (
                  <p className="text-[13px] text-[var(--ink-secondary)] leading-relaxed">
                    Satellite images measure how green vegetation is using a standard index called{" "}
                    <strong>NDVI</strong> (ranging from 0 for bare soil or water to about 0.85–0.90
                    for dense rainforest canopy). A sudden drop in only the marked area may
                    indicate that trees have been removed, whereas a shared dip across both lines
                    usually points to seasonal weather.
                  </p>
                )}

                {showChartTable && (
                  <div className="overflow-x-auto bg-white border border-[var(--border-soft)] rounded-lg p-2.5">
                    <table className="w-full text-[12.5px] border-collapse font-mono-tabular">
                      <caption className="sr-only">
                        Dated vegetation greenness (NDVI) for alert {caseData.id} compared with similar nearby forests through {formatHumanDate(activeStep.as_of)}
                      </caption>
                      <thead>
                        <tr className="border-b border-[var(--border-strong)] text-left text-[var(--ink-muted)] font-sans">
                          <th className="py-1.5 pr-3">Date</th>
                          <th className="py-1.5 px-2 text-right">This alert area</th>
                          <th className="py-1.5 pl-2 text-right">Nearby forests (median)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-soft)]">
                        {chartData.map((row) => (
                          <tr key={row.fullDate}>
                            <td className="py-1.5 pr-3 font-sans text-[var(--ink-primary)]">
                              {row.fullDate}
                            </td>
                            <td className="py-1.5 px-2 text-right">
                              {row.alert !== null ? row.alert.toFixed(2) : "—"}
                            </td>
                            <td className="py-1.5 pl-2 text-right">
                              {row.twins !== null ? row.twins.toFixed(2) : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Visual Patch Comparison: Alert vs. Selected Nearby Forest */}
            {selectedTwin && caseData.alert_crops && caseData.alert_baseline && (
              <div className="lg:col-span-5 bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[15px] font-semibold text-[var(--ink-primary)]">
                      Visual check: Alert vs. Comparison Forest #{selectedTwin.index}
                    </h3>
                    <p className="text-[12.5px] text-[var(--ink-muted)]">
                      Located {(selectedTwin.distance_m / 1000).toFixed(1)} km{" "}
                      {selectedTwin.direction} · Similar elevation ({selectedTwin.elev.toFixed(0)} m)
                      &amp; slope ({selectedTwin.slope.toFixed(1)}°)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onLocateTwin(selectedTwin.lon, selectedTwin.lat, selectedTwin.id)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold bg-white border border-[var(--border-soft)] hover:border-[var(--brand-forest)] text-[var(--brand-forest)] shrink-0"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Locate</span>
                  </button>
                </div>

                {/* Before / After Image Pairs (strictly guarded against historical-replay leakage) */}
                <div className="grid grid-cols-2 gap-3 text-[12px]">
                  <div className="space-y-1.5">
                    <div className="font-semibold text-[var(--ink-primary)]">This alert area</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <figure>
                        {failedCrops[caseData.alert_crops.pre] ? (
                          <div className="w-full aspect-square rounded-lg border border-[var(--border-soft)] bg-[#101c18] text-slate-300 text-[10.5px] p-2 flex items-center justify-center text-center">
                            Image unavailable
                          </div>
                        ) : (
                          <img
                            src={caseData.alert_crops.pre}
                            alt="Alert area before the alert"
                            loading="lazy"
                            onError={() =>
                              setFailedCrops((prev) => ({
                                ...prev,
                                [caseData.alert_crops!.pre]: true,
                              }))
                            }
                            className="w-full aspect-square object-cover rounded-lg border border-[var(--border-soft)]"
                          />
                        )}
                        <figcaption className="text-[11px] text-[var(--ink-muted)] text-center mt-1">
                          Before
                        </figcaption>
                      </figure>
                      <figure>
                        {!isPostCropAvailable ? (
                          <div className="w-full aspect-square rounded-lg border border-dashed border-[var(--border-strong)] bg-white text-[var(--ink-muted)] text-[10.5px] p-2 flex items-center justify-center text-center leading-snug">
                            Not yet captured on {formatHumanDate(activeStep.as_of, "short")}
                          </div>
                        ) : failedCrops[caseData.alert_crops.post] ? (
                          <div className="w-full aspect-square rounded-lg border border-[var(--border-soft)] bg-[#101c18] text-slate-300 text-[10.5px] p-2 flex items-center justify-center text-center">
                            Image unavailable
                          </div>
                        ) : (
                          <img
                            src={caseData.alert_crops.post}
                            alt="Alert area after the alert"
                            loading="lazy"
                            onError={() =>
                              setFailedCrops((prev) => ({
                                ...prev,
                                [caseData.alert_crops!.post]: true,
                              }))
                            }
                            className="w-full aspect-square object-cover rounded-lg border border-[var(--border-soft)]"
                          />
                        )}
                        <figcaption className="text-[11px] text-[var(--ink-muted)] text-center mt-1">
                          {isPostCropAvailable
                            ? formatHumanDate(caseData.bounds.wide_post_date, "short")
                            : "Future view hidden"}
                        </figcaption>
                      </figure>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-semibold text-[var(--ink-primary)]">
                      Comparison #{selectedTwin.index}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <figure>
                        {failedCrops[selectedTwin.pre_image] ? (
                          <div className="w-full aspect-square rounded-lg border border-[var(--border-soft)] bg-[#101c18] text-slate-300 text-[10.5px] p-2 flex items-center justify-center text-center">
                            Image unavailable
                          </div>
                        ) : (
                          <img
                            src={selectedTwin.pre_image}
                            alt={`Comparison forest ${selectedTwin.index} before`}
                            loading="lazy"
                            onError={() =>
                              setFailedCrops((prev) => ({
                                ...prev,
                                [selectedTwin.pre_image]: true,
                              }))
                            }
                            className="w-full aspect-square object-cover rounded-lg border border-[var(--border-soft)]"
                          />
                        )}
                        <figcaption className="text-[11px] text-[var(--ink-muted)] text-center mt-1">
                          Before
                        </figcaption>
                      </figure>
                      <figure>
                        {!isPostCropAvailable ? (
                          <div className="w-full aspect-square rounded-lg border border-dashed border-[var(--border-strong)] bg-white text-[var(--ink-muted)] text-[10.5px] p-2 flex items-center justify-center text-center leading-snug">
                            Not yet captured on {formatHumanDate(activeStep.as_of, "short")}
                          </div>
                        ) : failedCrops[selectedTwin.post_image] ? (
                          <div className="w-full aspect-square rounded-lg border border-[var(--border-soft)] bg-[#101c18] text-slate-300 text-[10.5px] p-2 flex items-center justify-center text-center">
                            Image unavailable
                          </div>
                        ) : (
                          <img
                            src={selectedTwin.post_image}
                            alt={`Comparison forest ${selectedTwin.index} after`}
                            loading="lazy"
                            onError={() =>
                              setFailedCrops((prev) => ({
                                ...prev,
                                [selectedTwin.post_image]: true,
                              }))
                            }
                            className="w-full aspect-square object-cover rounded-lg border border-[var(--border-soft)]"
                          />
                        )}
                        <figcaption className="text-[11px] text-[var(--ink-muted)] text-center mt-1">
                          {isPostCropAvailable
                            ? formatHumanDate(caseData.bounds.wide_post_date, "short")
                            : "Future view hidden"}
                        </figcaption>
                      </figure>
                    </div>
                  </div>
                </div>

                <p className="text-[12px] text-[var(--ink-muted)]">
                  Vegetation-enhanced view: vibrant green shows dense canopy; tan or pink areas
                  show bare soil or cleared ground; white shows clouds.
                </p>

                {/* Quick selector pills for switching comparison forests */}
                <div className="pt-2 border-t border-[var(--border-soft)] space-y-2">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-medium text-[var(--ink-secondary)]">
                      Switch comparison forest:
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllTwins((v) => !v)}
                      aria-expanded={showAllTwins}
                      className="font-semibold text-[var(--brand-forest)] hover:underline"
                    >
                      {showAllTwins ? "Hide matching table" : "Why were these selected?"}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {twins.map((t) => {
                      const active = selectedTwin.id === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onSelectTwin(t.id)}
                          className={`px-2.5 py-1 rounded-lg text-[12px] font-semibold border transition-colors ${
                            active
                              ? "bg-[var(--brand-forest)] text-white border-[var(--brand-forest)]"
                              : "bg-white text-[var(--ink-secondary)] border-[var(--border-soft)] hover:border-[var(--brand-forest)]"
                          }`}
                        >
                          #{t.index}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Expandable Researcher / Matching Criteria Table */}
          {showAllTwins && caseData.alert_baseline && (
            <div className="bg-[var(--bg-page)] border border-[var(--border-soft)] rounded-xl p-4 space-y-3 overflow-x-auto">
              <div>
                <h3 className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
                  How comparison forests were matched (Scientific details)
                </h3>
                <p className="text-[13px] text-[var(--ink-secondary)] mt-0.5">
                  Each patch has the exact same footprint shape as the forested alert area, lies
                  300 m–5 km away across compass directions, avoids roads, rivers, fires, and past
                  clearing, and matches baseline greenness, elevation (±150 m), slope (±8°), and
                  2024 seasonal behaviour.
                </p>
              </div>
              <table className="w-full text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-strong)] text-left text-[var(--ink-muted)]">
                    <th className="py-2 pr-3">Area</th>
                    <th className="py-2 px-2">Distance</th>
                    <th className="py-2 px-2 text-right">Elevation</th>
                    <th className="py-2 px-2 text-right">Slope</th>
                    <th className="py-2 px-2 text-right">Pre-alert NDVI</th>
                    <th className="py-2 px-2 text-right">2024 seasonal shift</th>
                    <th className="py-2 px-2 text-right">Latest change</th>
                    <th className="py-2 pl-2 text-right">Map</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)] font-mono-tabular">
                  <tr className="bg-white font-semibold">
                    <td className="py-2 pr-3 font-sans">This alert area</td>
                    <td className="py-2 px-2 font-sans">—</td>
                    <td className="py-2 px-2 text-right">{caseData.alert_baseline.elev.toFixed(0)} m</td>
                    <td className="py-2 px-2 text-right">{caseData.alert_baseline.slope.toFixed(1)}°</td>
                    <td className="py-2 px-2 text-right">{caseData.alert_baseline.ndvi.toFixed(3)}</td>
                    <td className="py-2 px-2 text-right">{caseData.alert_baseline.season.toFixed(3)}</td>
                    <td className="py-2 px-2 text-right">
                      {activeStep.checks.season.change !== null
                        ? activeStep.checks.season.change.toFixed(3)
                        : "—"}
                    </td>
                    <td className="py-2 pl-2 text-right font-sans">—</td>
                  </tr>
                  {twins.map((t) => {
                    const changeVal = computeTwinChangeAsOf(t, activeStep.as_of);
                    return (
                      <tr
                        key={t.id}
                        className={selectedTwin?.id === t.id ? "bg-[var(--bg-sage)]" : ""}
                      >
                        <td className="py-2 pr-3 font-sans font-medium">
                          Comparison #{t.index} ({t.id})
                        </td>
                        <td className="py-2 px-2 font-sans">
                          {(t.distance_m / 1000).toFixed(2)} km {t.direction}
                        </td>
                        <td className="py-2 px-2 text-right">{t.elev.toFixed(0)} m</td>
                        <td className="py-2 px-2 text-right">{t.slope.toFixed(1)}°</td>
                        <td className="py-2 px-2 text-right">{t.ndvi.toFixed(3)}</td>
                        <td className="py-2 px-2 text-right">{t.season.toFixed(3)}</td>
                        <td className="py-2 px-2 text-right">
                          {changeVal !== null
                            ? `${changeVal >= 0 ? "+" : ""}${changeVal.toFixed(3)}`
                            : "—"}
                        </td>
                        <td className="py-2 pl-2 text-right font-sans">
                          <button
                            type="button"
                            onClick={() => onLocateTwin(t.lon, t.lat, t.id)}
                            className="text-[var(--brand-forest)] font-semibold hover:underline"
                          >
                            Locate
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
