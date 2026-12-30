"use client";

import { UploadLeaseCta } from "@/components/beforeyousign/upload-lease-cta";
import { ANALYSIS_LIMITS } from "@/lib/analysis/limits";
import { SampleLeaseCta } from "@/components/beforeyousign/sample-lease-cta";
import { parseStateCode, STATE_OPTIONS, type StateCode } from "@/lib/jurisdiction/states";
import { PRIVACY_CONTINUE_LINE, UPLOAD_LIMITS_NOTE } from "@/lib/public-copy";
import { useRef, useState } from "react";

export type IntakeTab = "upload" | "paste" | "sample";

const TABS: { id: IntakeTab; label: string }[] = [
  { id: "upload", label: "Upload PDF" },
  { id: "paste", label: "Paste Text" },
  { id: "sample", label: "Sample" },
];

type LandingIntakeCardProps = {
  onStartUpload: (file: File) => void;
  onStartPaste: (text: string) => void;
  onStartSample?: (text: string) => void;
  initialText: string;
  activeTab: IntakeTab;
  onTabChange: (tab: IntakeTab) => void;
  stateCode: StateCode | null;
  onStateChange: (stateCode: StateCode | null) => void;
};

export function RentalStateSelect({ id, stateCode, onStateChange, disabled }: {
  id: string;
  stateCode: StateCode | null;
  onStateChange: (stateCode: StateCode | null) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-foreground">Rental property state</label>
      <select
        id={id}
        value={stateCode ?? ""}
        onChange={(event) => onStateChange(parseStateCode(event.target.value))}
        disabled={disabled}
        required
        className="h-9 w-full rounded-lg border border-control-border bg-card px-3 text-sm text-foreground shadow-sm"
      >
        <option value="" disabled>Choose a state</option>
        {STATE_OPTIONS.map((state) => <option key={state.code} value={state.code}>{state.name}</option>)}
      </select>
    </div>
  );
}

export function LandingIntakeCard({
  onStartUpload,
  onStartPaste,
  onStartSample,
  initialText,
  activeTab,
  onTabChange,
  stateCode,
  onStateChange,
}: LandingIntakeCardProps) {
  const [draft, setDraft] = useState(initialText);
  const tooLong = draft.length > ANALYSIS_LIMITS.maxChars;
  const tabs = onStartSample ? TABS : TABS.filter(tab => tab.id !== "sample");
  const tabRefs = useRef<Record<IntakeTab, HTMLButtonElement | null>>({
    upload: null,
    paste: null,
    sample: null,
  });

  const moveTab = (tab: IntakeTab) => {
    onTabChange(tab);
    tabRefs.current[tab]?.focus();
  };

  return (
    <div
      id="review-intake"
      className="bys-glass-panel bys-float-shadow scroll-mt-32 space-y-4 rounded-2xl border border-border p-4 sm:p-5"
    >
      <div className="space-y-0.5 text-left">
        <h2 className="font-[family-name:var(--font-headline)] text-xl font-bold text-foreground">Review a lease</h2>
        <p className="text-xs text-muted-foreground">Upload a PDF, paste text, or run the sample lease.</p>
      </div>

      <RentalStateSelect id="lease-state" stateCode={stateCode} onStateChange={onStateChange} />

      <div className="flex rounded-lg bg-muted p-1" role="tablist" aria-label="Lease intake options">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            ref={(element) => {
              tabRefs.current[tab.id] = element;
            }}
            id={`lease-intake-tab-${tab.id}`}
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls="lease-intake-panel"
            tabIndex={activeTab === tab.id ? 0 : -1}
            className={[
              "min-h-9 flex-1 rounded-md px-2 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:text-sm",
              activeTab === tab.id
                ? "bg-accent text-accent-foreground shadow-sm inset-ring inset-ring-control-border"
                : "text-muted-foreground hover:bg-card hover:text-foreground",
            ].join(" ")}
            onClick={() => onTabChange(tab.id)}
            onKeyDown={(event) => {
              const currentIndex = tabs.findIndex((item) => item.id === tab.id);
              if (event.key === "ArrowRight") {
                event.preventDefault();
                moveTab(tabs[(currentIndex + 1) % tabs.length].id);
              }
              if (event.key === "ArrowLeft") {
                event.preventDefault();
                moveTab(tabs[(currentIndex - 1 + tabs.length) % tabs.length].id);
              }
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div
        id="lease-intake-panel"
        role="tabpanel"
        aria-labelledby={`lease-intake-tab-${activeTab}`}
        tabIndex={0}
      >
        {activeTab === "upload" ? <UploadLeaseCta onStartUpload={onStartUpload} /> : null}
        {activeTab === "paste" ? (
          <form onSubmit={event => {
            event.preventDefault();
            if (draft.trim() && !tooLong) onStartPaste(draft);
          }}>
            <label className="text-sm text-muted-foreground" htmlFor="lease-text">Paste your lease</label>
            <textarea id="lease-text" className="mt-2 h-48 w-full rounded-xl border border-control-border bg-card p-3 text-base"
              value={draft} onChange={event => setDraft(event.target.value)} aria-invalid={tooLong}
              placeholder="Paste your residential lease text here…" />
            {tooLong && <p role="alert" className="text-destructive">Paste up to {ANALYSIS_LIMITS.maxChars.toLocaleString()} characters.</p>}
            <button type="submit" className="mt-4 h-11 w-full rounded-xl bys-primary-action text-sm font-bold shadow-sm"
              disabled={!draft.trim() || tooLong}>Use pasted text</button>
          </form>
        ) : null}
        {activeTab === "sample" && onStartSample ? <SampleLeaseCta embedded onStartSample={onStartSample} /> : null}
      </div>

      <details className="border-t border-border/70 pt-2 text-[11px] text-muted-foreground">
        <summary className="cursor-pointer font-medium text-primary outline-none marker:text-primary focus-visible:ring-2 focus-visible:ring-ring">
          Upload, privacy &amp; document limits
        </summary>
        <div className="space-y-2 pt-2 leading-relaxed">
          <p>{PRIVACY_CONTINUE_LINE}</p>
          <p>{UPLOAD_LIMITS_NOTE}</p>
        </div>
      </details>
    </div>
  );
}
