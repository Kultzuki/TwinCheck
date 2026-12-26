import { loadValidationBundle } from "@/lib/data-loader";
import { ValidationClient, type ValidationData } from "@/components/validation/ValidationClient";

export const dynamic = "force-dynamic";

export default function ValidationPage() {
  const data = loadValidationBundle() as unknown as ValidationData;
  return <ValidationClient data={data} />;
}
