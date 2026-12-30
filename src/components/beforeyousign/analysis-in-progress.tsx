import { LoaderCircle } from "lucide-react";

const steps = [
  "Reading your lease…",
  "Checking costs and deadlines…",
  "Looking for risks…",
  "Checking the wording against the original…",
  "Writing your explanation…",
  "Opening your review…",
];

export function AnalysisInProgressView({ stage, onCancel }: { stage: number; onCancel: () => void }) {
  return (
    <section className="mx-auto max-w-md px-5 py-16 text-center">
      <LoaderCircle size={32} className="mx-auto text-primary motion-safe:animate-spin" aria-hidden />
      <div role="status">
        <h1 className="mt-5 font-heading text-3xl font-extrabold text-primary">{steps[stage] ?? steps[0]}</h1>
      </div>
      <button type="button" onClick={onCancel} className="mt-6 min-h-11 font-semibold text-link underline">Cancel review</button>
    </section>
  );
}
