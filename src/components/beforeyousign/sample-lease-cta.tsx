"use client";

import { useState } from "react";

type SampleKey = "standard" | "alder-bend" | "notice-heavy";

const SAMPLE_PATH: Record<SampleKey, string> = {
  standard: "/sample-leases/standard.txt",
  "alder-bend": "/sample-leases/alder-bend.pdf",
  "notice-heavy": "/sample-leases/notice-heavy.txt",
};

const SAMPLE_LABEL: Record<SampleKey, string> = {
  standard: "My first apartment",
  "alder-bend": "Conflicting terms",
  "notice-heavy": "Moving out after graduation",
};

export function SampleLeaseCta({
  onStartSample,
  onStartUpload,
  embedded = false,
}: {
  onStartSample: (text: string) => void;
  onStartUpload: (file: File) => void;
  embedded?: boolean;
}) {
  const [sampleKey, setSampleKey] = useState<SampleKey>("standard");
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  return (
    <div className="flex w-full min-w-0 flex-col">
      <label className="block w-full text-left">
        {!embedded ? (
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Sample lease</span>
        ) : (
          <span className="text-sm text-muted-foreground">Choose a sample lease to review.</span>
        )}
        <select
          className={[
            "w-full rounded-xl bg-card px-3 py-3 text-sm font-medium text-foreground inset-ring inset-ring-control-border transition",
            embedded ? "mt-3" : "mt-2 text-center [text-align-last:center]",
          ].join(" ")}
          value={sampleKey}
          disabled={isLoading}
          onChange={(e) => {
            setSampleKey(e.target.value as SampleKey);
            setHasLoaded(false);
            setLoadError(null);
          }}
        >
          {(Object.keys(SAMPLE_PATH) as SampleKey[]).map((key) => (
            <option key={key} value={key}>
              {SAMPLE_LABEL[key]}
            </option>
          ))}
        </select>
      </label>

      <button
        type="button"
        className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-xl border border-control-border bg-card px-3 text-sm font-semibold text-primary shadow-sm transition enabled:hover:bg-secondary active:scale-[0.99] disabled:border-border disabled:bg-muted disabled:text-muted-foreground"
        disabled={isLoading}
        onClick={() => {
          const run = async () => {
            setIsLoading(true);
            setLoadError(null);
            try {
              const res = await fetch(SAMPLE_PATH[sampleKey]);
              if (!res.ok) {
                throw new Error("The sample lease could not be loaded. Try again or paste your own text.");
              }
              if (sampleKey === "alder-bend") {
                const pdf = await res.blob();
                if (!pdf.size) throw new Error("Sample file was empty.");
                onStartUpload(new File([pdf], "Alder Bend, Unit C.pdf", { type: "application/pdf" }));
                return;
              }
              const text = await res.text();
              const trimmed = text.trim();
              if (!trimmed) {
                throw new Error("Sample file was empty.");
              }
              setHasLoaded(true);
              onStartSample(trimmed);
            } catch {
              setLoadError("We couldn’t load this sample. Try again or choose another lease.");
            } finally {
              setIsLoading(false);
            }
          };
          void run();
        }}
      >
        {isLoading ? "Loading sample…" : "Use this example"}
      </button>

      {loadError ? <p role="alert" className="mt-2 text-sm font-medium text-destructive">{loadError}</p> : null}

      {hasLoaded ? (
        <p className="mt-2 text-xs text-muted-foreground">Loaded: {SAMPLE_LABEL[sampleKey]}</p>
      ) : null}

    </div>
  );
}
