"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, FileText } from "lucide-react";
import { LandingShell } from "./landing-shell";
import { ReviewWorkspace } from "./lease-report";
import { AnalysisInProgressView } from "./analysis-in-progress";
import { LandingHero } from "./landing-hero";
import { LandingFooter } from "./landing-footer";
import { LandingFaq } from "./landing-faq";
import { LandingIntakeCard, type IntakeTab } from "./landing-intake-card";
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
  onProgress: (stage: number) => void,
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
        if (typeof message.stage === "number" && !controller.signal.aborted) onProgress(message.stage);
        if (message.response) return Response.json(message.response, { status: message.response.ok ? 200 : 500 });
      }
    }
  } catch (error) {
    if (error instanceof TypeError && !timedOut) throw new Error("We lost the connection. Your lease is still here. Try again.");
    if (error instanceof SyntaxError && !timedOut) throw new Error("We couldn’t read the review. Try again.");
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
    return { code: propertyState(first.text)?.code, pages: first.total };
  } finally {
    await reader.destroy();
  }
}

export function LandingClient({ aiAvailable, example }: { aiAvailable: boolean; example: AnalysisSuccessResponse }) {
  const [intake, setIntake] = useState<Intake | null>(null);
  const [receipt, setReceipt] = useState<AnalysisSuccessResponse | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [intakeTab, setIntakeTab] = useState<IntakeTab>("upload");
  const [isSubmitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [stateCode, setStateCode] = useState<StateCode | null>(null);
  const [suggestion, setSuggestion] = useState<StateCode | null>(null);
  const [pageCount, setPageCount] = useState<number>();
  const [progress, setProgress] = useState(0);
  const request = useRef<AbortController | null>(null);
  const formTitle = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (intake?.kind !== "upload") return;
    let stale = false;
    void suggestState(intake.file).then(({ code, pages }) => {
      if (stale) return;
      setPageCount(pages);
      setSuggestion(code ?? null);
      if (code === "TX") setStateCode(current => current ?? "TX");
    }).catch(() => { /* Server extraction handles unreadable files. */ });
    return () => { stale = true; };
  }, [intake]);

  useEffect(() => {
    const goHome = () => {
      request.current?.abort();
      setSubmitting(false);
      setError("");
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
    if (next.kind === "paste") setDraft(next.text);
    setSuggestion(code ?? null);
    setStateCode(code === "TX" ? "TX" : null);
    setPageCount(undefined);

    setEditing(false);
    setError("");
    window.scrollTo(0, 0);
  }

  const mismatch = stateCode === "TX" && suggestion && suggestion !== "TX";
  async function review() {
    if (!intake || mismatch || isSubmitting) return;
    const scope = stateCode === "TX" ? "TX" : "US";
    setProgress(0);
    const controller = new AbortController();
    request.current = controller;
    setSubmitting(true);
    window.scrollTo(0, 0);
    setError("");
    const useAi = aiAvailable;
    try {
      let res: Response;
      if (intake.kind === "upload") {
        const form = new FormData();
        form.append("file", intake.file, intake.file.name);
        form.append("stateCode", scope);
        if (useAi) form.append("allowAi", "true");
        res = await fetchAnalysis("/api/analyze", { method: "POST", body: form }, controller.signal, useAi, setProgress);
      } else {
        res = await fetchAnalysis("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ leaseText: intake.text, fileName: "pasted-lease.txt", stateCode: scope, ...(useAi && { allowAi: true }) }),
        }, controller.signal, useAi, setProgress);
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
      setReceipt({ ...data, stateCode: scope, report });
      setReplacing(false);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      if (request.current === controller) setSubmitting(false);
    }
  }

  if (isSubmitting) return (
    <LandingShell>
      <AnalysisInProgressView stage={progress} onCancel={() => {
        request.current?.abort();
        setSubmitting(false);
        setError("Review canceled. Your lease is still here.");
      }} />
    </LandingShell>
  );

  if (receipt && !replacing) return (
    <ReviewWorkspace receipt={receipt} sample={receipt === example}
      onReplace={() => {
        setReplacing(true);
        setEditing(true);
        setIntakeTab("upload");
        setError("");
        window.scrollTo(0, 0);
      }}
      onNewReview={() => {
        if (receipt === example) {
          setReceipt(null);
          requestAnimationFrame(scrollToIntake);
          return;
        }
        if (!window.confirm("Start over? Download your report and copy any chat answers you want to keep first.")) return;
        setDraft("");
        setReceipt(null);
        setStateCode(null);
        setSuggestion(null);
        setIntake(null);
        setIntakeTab("upload");
        setError("");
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
          ref={formTitle} tabIndex={-1}>Review your lease</h1>
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <FileText size={17} className="shrink-0" aria-hidden />
          <span className="truncate">{intake.kind === "upload" ? intake.file.name : "Pasted lease"}</span>
          {pageCount && <span className="shrink-0">· {pageCount} {pageCount === 1 ? "page" : "pages"}</span>}
        </p>
        <label className="mt-5 flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
          <input type="checkbox" className="size-5 accent-primary" checked={stateCode === "TX"}
            onChange={event => { setStateCode(event.target.checked ? "TX" : "US"); setError(""); }}
            aria-describedby="texas-note" />
          This rental property is in Texas
        </label>
        <p id="texas-note" className="ml-8 text-sm text-muted-foreground">
          {stateCode === "TX" ? "We’ll also check selected Texas rental laws." : "We’ll explain your lease without checking state laws."}
        </p>
        {mismatch && <p role="alert" className="mt-2 text-sm text-destructive">The rental address says {getStateName(suggestion)}. Uncheck Texas or change the file.</p>}
        <p className="mt-5 rounded-xl bg-secondary p-4 text-sm leading-relaxed text-muted-foreground">
          {aiAvailable ? AI_PROCESSING_NOTICE : "AI and chat are unavailable. You can still check costs, deadlines and common lease terms."}
        </p>
        {error && <p role="alert" className="mt-4 rounded-xl bg-warning-surface p-3 text-sm text-warning">{error}</p>}
        <button className="mt-6 min-h-12 w-full rounded-xl bg-primary px-4 font-bold text-white disabled:bg-muted disabled:text-muted-foreground"
          disabled={!!mismatch} onClick={review}>Review my lease</button>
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

  function scrollToIntake() {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("lease-intake-tab-" + intakeTab)?.focus({ preventScroll: true });
    document.getElementById("review-intake")?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  }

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
                if (/\blease in [^.,]+, Texas\b/i.test(text.split("\n")[0])) setStateCode("TX");
              }}
              draft={draft}
              setDraft={setDraft}
              activeTab={intakeTab}
              onTabChange={setIntakeTab}
            />
          </div>
        </div>
      </section>

      <LandingPreviewSection />
      <LandingFaq />
    </LandingShell>
  );
}
