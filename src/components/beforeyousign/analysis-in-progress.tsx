import { LoaderCircle } from "lucide-react";

export function AnalysisInProgressView({ onCancel }: { onCancel: () => void }) {
  return (
    <section className="mx-auto max-w-md px-5 py-16 text-center">
      <LoaderCircle size={32} className="mx-auto text-primary motion-safe:animate-spin" aria-hidden />
      <div role="status">
        <h1 className="mt-5 font-heading text-3xl font-extrabold text-primary">Reading your lease…</h1>
        <p className="mt-3 text-muted-foreground">Checking costs, deadlines and terms that could catch you out.</p>
      </div>
      <button type="button" onClick={onCancel} className="mt-6 min-h-11 font-semibold text-link underline">Cancel review</button>
    </section>
  );
}
