"use client";

import { Clock, FileText, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type Intake =
  | { kind: "upload"; file: File }
  | { kind: "sample"; text: string }
  | { kind: "paste"; text: string };

const STEPS_UPLOAD = [
  {
    title: "Extracting lease text",
    subDone: "Document received and parsed successfully.",
    subActive: "Running text extraction from your PDF…",
    subPending: "Waiting to extract lease text.",
  },
  {
    title: "Checking key terms",
    subDone: "Rent, deposits, and notice windows identified.",
    subActive: "Checking fees, notice windows, and renewal terms.",
    subPending: "Waiting to scan key terms.",
  },
  {
    title: "Reviewing notable terms",
    subDone: "Notable clauses compared against your lease wording.",
    subActive: "Spotting unclear or potentially costly clauses...",
    subPending: "Waiting to review lease wording.",
  },
  {
    title: "Preparing your summary",
    subDone: "Report ready with summaries and questions to ask.",
    subActive: "Turning lease language into clear next steps.",
    subPending: "Waiting to generate your report.",
  },
] as const;

const STEPS_TEXT = [
  {
    title: "Reading lease text",
    subDone: "Full text received and indexed for analysis.",
    subActive: "Reading through the text and organizing key sections...",
    subPending: "Waiting to read lease text.",
  },
  ...STEPS_UPLOAD.slice(1),
] as const;

export const ANALYSIS_MIN_DISPLAY_MS = 4_200;

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function fileLabel(intake: Intake): string {
  if (intake.kind === "upload") return intake.file.name;
  if (intake.kind === "sample") return "sample-lease.txt";
  return "pasted-lease.txt";
}

function readySubtitle(intake: Intake): string {
  if (intake.kind === "upload") {
    return `READY FOR ANALYSIS • ${formatBytes(intake.file.size)}`;
  }
  const n = intake.text.length;
  return `READY FOR ANALYSIS • ${n.toLocaleString()} characters`;
}

const AI_STEPS = [
  "Reading your lease", "Interpreting clauses", "Identifying risks and obligations",
  "Checking related provisions", "Verifying exact citations", "Preparing your report",
].map((title) => ({ title, subDone: "", subActive: "", subPending: "" }));

export function AnalysisInProgressView({ intake, onCancel, stage }: { intake: Intake; onCancel: () => void; stage?: number }) {
  const variant = intake.kind === "upload" ? "upload" : "text";
  const live = stage !== undefined;
  const steps = useMemo(() => live ? AI_STEPS : (variant === "upload" ? STEPS_UPLOAD : STEPS_TEXT), [variant, live]);
  const [estimate, setStepIndex] = useState(0);
  const stepIndex = stage ?? estimate;
  const [stepProgress, setStepProgress] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduceMotion(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (live) return;
    const id = window.setInterval(() => {
      setStepIndex((i) => Math.min(i + 1, steps.length - 1));
    }, ANALYSIS_MIN_DISPLAY_MS / steps.length);
    return () => window.clearInterval(id);
  }, [steps.length, live]);

  useEffect(() => {
    if (live || reduceMotion) {
      return;
    }
    const resetId = window.setTimeout(() => {
      setStepProgress(0);
    }, 0);
    const id = window.setInterval(() => {
      setStepProgress((p) => (p >= 96 ? p : p + Math.max(2, Math.round((100 - p) * 0.08))));
    }, 110);
    return () => {
      window.clearTimeout(resetId);
      window.clearInterval(id);
    };
  }, [reduceMotion, stepIndex, live]);

  return (
    <div className="mx-auto w-full max-w-6xl px-3 font-sans sm:px-4">
      <section
        aria-labelledby="analysis-progress-heading"
        className="bys-float-shadow overflow-hidden rounded-2xl bg-card"
      >
        <div className="border-b border-border px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-[family-name:var(--font-headline)] text-xs font-bold uppercase tracking-[0.22em] text-primary">
              Analysis in progress
            </p>
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/40 opacity-75 motion-reduce:animate-none" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-primary" />
            </span>
          </div>
        </div>

        <div className="grid gap-10 px-4 py-8 sm:gap-12 sm:px-6 sm:py-10 lg:grid-cols-2 lg:items-start lg:gap-14">
          <div className="space-y-8">
            <div className="space-y-3">
              <h1 id="analysis-progress-heading" className="font-[family-name:var(--font-headline)] text-2xl font-extrabold leading-tight tracking-tight text-primary sm:text-3xl lg:text-[2rem]">
                Reviewing your lease
              </h1>
              <p className="max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
                We&apos;re extracting key terms, checking notable clauses, and generating a plain-English report.
                {!live && "Progress below is estimated. It is not a live server stage."}
              </p>
            </div>

            <div className="rounded-2xl border border-border/80 bg-secondary p-5 shadow-sm">
              <div className="flex gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent shadow-sm ring-1 ring-border">
                  <FileText className="h-6 w-6 text-accent-foreground" strokeWidth={1.75} aria-hidden />
                </div>
                <div className="min-w-0">
                  <p className="font-[family-name:var(--font-headline)] text-sm font-bold text-foreground sm:text-base">
                    {fileLabel(intake)}
                  </p>
                  <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    {readySubtitle(intake)}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3 text-sm text-muted-foreground">
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
              <p className="leading-snug">{live ? "Detailed reviews can take a few minutes. Keep this tab open." : "This usually finishes in under a minute."}</p>
            </div>
          </div>

          <div className="relative rounded-[1.75rem] bg-secondary p-4 sm:p-5">
            <div
              className="pointer-events-none absolute inset-0 rounded-[1.75rem] ring-1 ring-border/80"
              aria-hidden
            />

            <div aria-live="polite" aria-busy={!live}>
              <ol className="relative space-y-0">
                {steps.map((step, i) => {
                  const done = i < stepIndex;
                  const current = i === stepIndex;
                  const pending = i > stepIndex;
                  const last = i === steps.length - 1;

                  const sub = done ? step.subDone : current ? step.subActive : step.subPending;

                  return (
                    <li key={step.title} className="flex gap-3 sm:gap-4">
                      {/* Fixed-width track: line centered on column; icons centered in column */}
                      <div className="relative flex w-9 shrink-0 flex-col items-center self-stretch sm:w-10">
                        {!last ? (
                          <span
                            className={[
                              "absolute left-1/2 top-9 bottom-0 w-0.5 -translate-x-1/2 sm:top-10",
                              done ? "bg-primary" : "bg-border",
                            ].join(" ")}
                            aria-hidden
                          />
                        ) : null}
                        <div className="relative z-10 flex h-9 w-9 shrink-0 items-center justify-center sm:h-10 sm:w-10">
                          {done ? (
                            <span
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground shadow-sm tabular-nums sm:h-10 sm:w-10 sm:text-base"
                              aria-label={`Step ${i + 1} complete`}
                            >
                              {i + 1}
                            </span>
                          ) : current ? (
                            <span
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-sm font-bold text-accent-foreground shadow-sm ring-2 ring-control-border tabular-nums sm:h-10 sm:w-10 sm:text-base"
                              aria-current="step"
                              aria-label={`Step ${i + 1} in progress`}
                            >
                              {i + 1}
                            </span>
                          ) : (
                            <span
                              className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-border bg-card text-sm font-bold text-muted-foreground tabular-nums sm:h-10 sm:w-10 sm:text-base"
                              aria-label={`Step ${i + 1} pending`}
                            >
                              {i + 1}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className={last ? "min-w-0 flex-1 pb-0" : "min-w-0 flex-1 pb-8 sm:pb-10"}>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p
                            className={[
                              "font-[family-name:var(--font-headline)] text-sm font-bold sm:text-[15px]",
                              done || current ? "text-primary" : "text-muted-foreground",
                            ].join(" ")}
                          >
                            {step.title}
                          </p>
                          {current && !reduceMotion && !live ? (
                            <span className="text-xs font-bold tabular-nums text-primary">
                              {Math.min(99, Math.round(stepProgress))}%
                            </span>
                          ) : null}
                        </div>
                        <p
                          className={[
                            "mt-1.5 text-[13px] leading-relaxed sm:text-sm",
                            pending ? "italic text-muted-foreground" : "text-muted-foreground",
                          ].join(" ")}
                        >
                          {sub}
                        </p>
                        {current && !reduceMotion && !live ? (
                          <div className="mt-3 h-2 w-full max-w-md overflow-hidden rounded-full bg-border">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-primary to-evidence transition-[width] duration-300 ease-out motion-reduce:transition-none"
                              style={{ width: `${Math.min(99, stepProgress)}%` }}
                            />
                          </div>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 sm:mt-6">
              <button
                type="button"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-control-border bg-card px-4 text-sm font-semibold text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                onClick={onCancel}
              >
                <X className="h-4 w-4" aria-hidden />
                Cancel analysis
              </button>
              <div className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground shadow-sm">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success/50 opacity-75 motion-reduce:animate-none" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
                </span>
                In progress
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
