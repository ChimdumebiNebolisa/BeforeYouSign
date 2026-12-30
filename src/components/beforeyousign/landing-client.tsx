"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, FileText } from "lucide-react";
import { LandingShell } from "./landing-shell";
import { ReviewWorkspace } from "./lease-report";
import { AnalysisInProgressView } from "./analysis-in-progress";
import { LandingHero } from "./landing-hero";
import { LandingFooter } from "./landing-footer";
import { LandingFaq } from "./landing-faq";
import { LandingHowItWorks } from "./landing-how-it-works";
import { LandingIntakeCard, RentalStateSelect, type IntakeTab } from "./landing-intake-card";
import { LandingPreviewSection } from "./landing-preview-section";
import { parseBeforeYouSignReportJson } from "@/lib/analysis/schema";
import type { AnalysisSuccessResponse } from "@/lib/analysis/pipeline/types";
import { AI_PROCESSING_NOTICE } from "@/lib/public-copy";
import { getStateName, propertyState, type StateCode } from "@/lib/jurisdiction/states";

type Intake = { kind: "upload"; file: File } | { kind: "paste"; text: string };

const ANALYSIS_REQUEST_TIMEOUT_MS = 55_000;
const AI_REQUEST_TIMEOUT_MS = 285_000;

async function fetchAnalysis(
  input: RequestInfo | URL,
  init: RequestInit,
  externalSignal: AbortSignal,
  useAi: boolean,
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const abortFromExternal = () => controller.abort();
  externalSignal.addEventListener("abort", abortFromExternal, { once: true });
  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, useAi ? AI_REQUEST_TIMEOUT_MS : ANALYSIS_REQUEST_TIMEOUT_MS);
  try {
    const headers = new Headers(init.headers);
    if (useAi) headers.set("Accept", "application/x-ndjson");
    const response = await fetch(input, { ...init, headers, signal: controller.signal });
    if (!response.body || !response.headers.get("content-type")?.includes("application/x-ndjson")) return response;
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw new Error("Review interrupted. Please try again.");
      const lines = (buffer + value).split("\n");
      buffer = lines.pop()!;
      for (const line of lines) {
        const message = JSON.parse(line);
        if (message.response) return Response.json(message.response, { status: message.response.ok ? 200 : 500 });
      }
    }
  } catch (error) {
    if (timedOut) {
      throw new Error("Analysis took too long to finish. Please retry or paste the lease text instead.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
    externalSignal.removeEventListener("abort", abortFromExternal);
  }
}

// Read just the address locally. The server checks the state again before analysis.
async function suggestState(file: File) {
  const { PDFParse } = await import("pdf-parse");
  PDFParse.setWorker(new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString());
  const reader = new PDFParse({ data: await file.arrayBuffer() });
  try {
    const first = await reader.getText({ first: 1 });
    return propertyState(first.text)?.code;
  } finally {
    await reader.destroy();
  }
}

export function LandingClient({ aiAvailable, example }: { aiAvailable: boolean; example: AnalysisSuccessResponse }) {
  const [intake, setIntake] = useState<Intake | null>(null);
  const [receipt, setReceipt] = useState<AnalysisSuccessResponse | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [intakeTab, setIntakeTab] = useState<IntakeTab>("upload");
  const [isSubmitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [stateCode, setStateCode] = useState<StateCode | null>(null);
  const [suggestion, setSuggestion] = useState<StateCode | null>(null);
  const [allowAi, setAllowAi] = useState(false);
  const request = useRef<AbortController | null>(null);
  const formTitle = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (intake?.kind !== "upload") return;
    let stale = false;
    void suggestState(intake.file).then(code => {
      if (!stale && code) {
        setSuggestion(code);
        setStateCode(current => current ?? code);
      }
    }).catch(() => { /* The state can also be selected manually. */ });
    return () => { stale = true; };
  }, [intake]);

  useEffect(() => {
    const goHome = () => {
      request.current?.abort();
      setSubmitting(false);
      setError("");
      setAllowAi(false);
      setEditing(true);
      setIntakeTab(intake?.kind === "paste" ? "paste" : "upload");
      window.scrollTo(0, 0);
    };
    window.addEventListener("bys:go-home", goHome);
    return () => {
      window.removeEventListener("bys:go-home", goHome);
      request.current?.abort();
    };
  }, [intake]);

  useEffect(() => {
    if (intake && !editing && !isSubmitting) formTitle.current?.focus();
  }, [intake, editing, isSubmitting]);

  function choose(next: Intake) {
    const code = next.kind === "paste" ? propertyState(next.text)?.code : null;
    setIntake(next);
    setSuggestion(code ?? null);
    setStateCode(stateCode ?? code ?? null);
    setAllowAi(false);
    setEditing(false);
    setError("");
    window.scrollTo(0, 0);
  }

  const mismatch = suggestion && stateCode && suggestion !== stateCode;
  async function review() {
    if (!intake || !stateCode || mismatch || isSubmitting) return;
    const controller = new AbortController();
    request.current = controller;
    setSubmitting(true);
    setError("");
    const useAi = aiAvailable && allowAi;
    try {
      let res: Response;
      if (intake.kind === "upload") {
        const form = new FormData();
        form.append("file", intake.file, intake.file.name);
        form.append("stateCode", stateCode);
        if (useAi) form.append("allowAi", "true");
        res = await fetchAnalysis("/api/analyze", { method: "POST", body: form }, controller.signal, useAi);
      } else {
        res = await fetchAnalysis("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ leaseText: intake.text, fileName: "pasted-lease.txt", stateCode, ...(useAi && { allowAi: true }) }),
        }, controller.signal, useAi);
      }
      if (res.status === 429) throw new Error("Too many reviews at once. Wait a few minutes and try again.");
      const data = await res.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!res.ok || !data?.ok) {
        const reason = typeof data?.error === "string" ? data.error : data?.error?.message;
        throw new Error(reason || "We couldn’t finish this review. Try again or paste the lease text.");
      }
      const report = data.report && parseBeforeYouSignReportJson(data.report);
      if (!report) throw new Error("We couldn’t prepare a review. Try again or paste the lease text.");
      setReceipt({ ...data, stateCode, report });
      setReplacing(false);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      if (request.current === controller) setSubmitting(false);
    }
  }

  if (isSubmitting) return (
    <LandingShell>
      <AnalysisInProgressView onCancel={() => {
        request.current?.abort();
        setSubmitting(false);
        setError("Review canceled. Your lease is still here.");
      }} />
    </LandingShell>
  );

  if (receipt && !replacing) return (
    <ReviewWorkspace receipt={receipt}
      onReplace={() => {
        setReplacing(true);
        setEditing(true);
        setIntakeTab("upload");
        setError("");
        window.scrollTo(0, 0);
      }}
      onNewReview={() => {
        if (receipt !== example && !window.confirm("Start over? Save your review first if you want to keep it.")) return;
        setReceipt(null);
        setStateCode(null);
        setSuggestion(null);
        setIntake(null);
        setIntakeTab("upload");
        setError("");
        setAllowAi(false);
        window.scrollTo(0, 0);
      }}
    />
  );

  const back = replacing && <button type="button" onClick={() => setReplacing(false)} className="mb-3 min-h-11 font-semibold text-link hover:underline">
    Return to my partial review
  </button>;

  if (intake && !editing) return (
    <LandingShell contentClassName="mx-auto w-full max-w-xl px-5 pt-4 sm:pt-12">
      {back}
      <section className="rounded-3xl border border-border bg-card p-5 sm:p-8">
        <h1 className="font-heading text-2xl font-extrabold tracking-tight text-primary focus:outline-none sm:text-3xl"
          ref={formTitle} tabIndex={-1}>Where’s the rental?</h1>
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <FileText size={17} className="shrink-0" aria-hidden />
          <span className="truncate">{intake.kind === "upload" ? intake.file.name : "Pasted lease"}</span>
        </p>
        <div className="mt-6">
          <RentalStateSelect id="confirm-lease-state" stateCode={stateCode} onStateChange={code => { setStateCode(code); setError(""); }} />
          {mismatch ? <p role="alert" className="mt-2 text-sm text-destructive">The rental address says {getStateName(suggestion)}. Check the state before continuing.</p>
            : <p role="status" className="mt-2 text-sm text-muted-foreground">{suggestion ? "We found this state in the rental address. " : ""}We use it to check state rules.</p>}
        </div>
        {aiAvailable && <div className="mt-5 rounded-xl bg-secondary p-4">
          <label className="flex min-h-10 cursor-pointer items-center gap-3 font-semibold">
            <input type="checkbox" className="size-5 accent-primary" checked={allowAi} onChange={event => setAllowAi(event.target.checked)}
              aria-describedby="ai-processing" /> Include AI review (optional)
          </label>
          <p id="ai-processing" className="mt-1 text-sm leading-relaxed text-muted-foreground">AI can help with unusual wording. {AI_PROCESSING_NOTICE}</p>
        </div>}
        {error && <p role="alert" className="mt-4 rounded-xl bg-warning-surface p-3 text-sm text-warning">{error}</p>}
        <button className="mt-6 min-h-12 w-full rounded-xl bg-primary px-4 font-bold text-white disabled:bg-muted disabled:text-muted-foreground"
          disabled={!stateCode || !!mismatch} onClick={review}>{error ? "Try again" : "Review my lease"}</button>
        <button className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-link" onClick={() => {
          setIntakeTab(intake.kind === "paste" || !!error ? "paste" : "upload");
          requestAnimationFrame(() => document.getElementById(intake.kind === "paste" || error ? "lease-text" : "lease-intake-tab-upload")?.focus());
          setEditing(true);
        }}>
          <ArrowLeft size={16} aria-hidden /> {intake.kind === "paste" ? "Edit lease text" : "Change file or paste text"}
        </button>
      </section>
    </LandingShell>
  );

  const scrollToIntake = () => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("lease-intake-tab-" + intakeTab)?.focus({ preventScroll: true });
    document.getElementById("review-intake")?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  };

  return (
    <LandingShell contentClassName="bys-landing w-full font-sans" footer={<LandingFooter />}>
      <section className="bys-landing-hero">
        <div className="bys-landing-container bys-hero-layout">
          <div className="bys-hero-copy">
            {back}
            <LandingHero onReviewLease={scrollToIntake} onRunSample={replacing ? undefined : () => setReceipt(example)} />
          </div>

          <div className="bys-hero-intake">
            <LandingIntakeCard
              onStartUpload={file => choose({ kind: "upload", file })}
              onStartPaste={text => choose({ kind: "paste", text })}
              onStartSample={replacing ? undefined : text => {
                choose({ kind: "paste", text });
                setStateCode("TX");
              }}
              initialText={intake?.kind === "paste" ? intake.text : ""}
              activeTab={intakeTab}
              onTabChange={setIntakeTab}
              stateCode={stateCode}
              onStateChange={code => { setStateCode(code); setSuggestion(null); }}
            />
          </div>
        </div>
      </section>

      <LandingPreviewSection />
      <LandingHowItWorks />
      <LandingFaq />
    </LandingShell>
  );
}
