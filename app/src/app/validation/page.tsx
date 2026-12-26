import { loadValidationBundle, loadWatchdogEvaluation } from "@/lib/data-loader";
import {
  ValidationClient,
  type ValidationData,
  type WatchdogEvalData,
} from "@/components/validation/ValidationClient";

export const dynamic = "force-dynamic";

export default function ValidationPage() {
  const data = loadValidationBundle() as unknown as ValidationData;
  const watchdogEval = loadWatchdogEvaluation() as unknown as WatchdogEvalData | null;
  return <ValidationClient data={data} watchdogEval={watchdogEval} />;
}
