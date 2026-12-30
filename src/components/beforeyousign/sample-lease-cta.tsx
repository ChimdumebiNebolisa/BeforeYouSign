"use client";

import { useEffect, useRef, useState } from "react";

type SampleKey = "standard" | "fee-heavy" | "notice-heavy";

const SAMPLE_PATH: Record<SampleKey, string> = {
  standard: "/sample-leases/standard.txt",
  "fee-heavy": "/sample-leases/fee-heavy.txt",
  "notice-heavy": "/sample-leases/notice-heavy.txt",
};

const SAMPLE_LABEL: Record<SampleKey, string> = {
  standard: "Standard residential lease",
  "fee-heavy": "Lease with extra charges",
  "notice-heavy": "Lease with strict renewal terms",
};

export function SampleLeaseCta({
  onStartSample,
  embedded = false,
}: {
  onStartSample: (text: string) => void;
  embedded?: boolean;
}) {
  const [sampleKey, setSampleKey] = useState<SampleKey>("standard");
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const pendingSample = useRef<AbortController | null>(null);
  useEffect(() => () => pendingSample.current?.abort(), []);

  return (
    <div className="flex w-full min-w-0 flex-col">
      <label className="block w-full text-left">
        {!embedded ? (
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Sample lease</span>
        ) : (
          <span className="text-sm text-muted-foreground">Choose a sample residential lease to review.</span>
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
            const controller = new AbortController();
            pendingSample.current = controller;
            setIsLoading(true);
            setLoadError(null);
            try {
              const res = await fetch(SAMPLE_PATH[sampleKey], { signal: controller.signal });
              if (!res.ok) {
                throw new Error("The sample lease could not be loaded. Try again or paste your own text.");
              }
              const text = await res.text();
              if (controller.signal.aborted) return;
              const trimmed = text.trim();
              if (!trimmed) {
                throw new Error("Sample file was empty.");
              }
              setHasLoaded(true);
              onStartSample(trimmed);
            } catch (e) {
              if (controller.signal.aborted) return;
              setLoadError(e instanceof Error ? e.message : "Could not load the sample lease.");
            } finally {
              pendingSample.current = null;
              if (!controller.signal.aborted) setIsLoading(false);
            }
          };
          void run();
        }}
      >
        {isLoading ? "Loading sample…" : "Run Sample Lease"}
      </button>

      {loadError ? <p className="mt-2 text-sm font-medium text-destructive">{loadError}</p> : null}

      {hasLoaded ? (
        <p className="mt-2 text-xs text-muted-foreground">Loaded: {SAMPLE_LABEL[sampleKey]}</p>
      ) : null}

    </div>
  );
}
