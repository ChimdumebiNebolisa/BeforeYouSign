import { FileText } from "lucide-react";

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
    <section className="mx-auto max-w-2xl px-5 py-16 text-center">
      <div className="relative mx-auto size-20 text-primary" aria-hidden>
        <FileText size={80} strokeWidth={1.25} />
        <span className="bys-reading-line absolute inset-x-0 top-5 h-1 rounded-full bg-teal-600 shadow-[0_0_10px_#0d948880]" />
      </div>
      <div role="status">
        <h1 className="mt-6 min-h-20 font-heading text-2xl text-balance sm:text-3xl font-extrabold text-primary">{steps[stage] ?? steps[0]}</h1>
      </div>
      <button type="button" onClick={onCancel} className="mt-6 min-h-11 font-semibold text-link underline">Cancel review</button>
    </section>
  );
}
