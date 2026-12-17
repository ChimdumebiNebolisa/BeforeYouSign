"use client";

import { useMemo, useRef } from "react";
import { Drawer } from "@base-ui/react/drawer";
import { ArrowLeft, ChevronLeft, ChevronRight, FileText, X } from "lucide-react";
import { labelFocusGuards } from "./label-focus-guards";
import { LeaseTextViewer, type LeaseTextPage } from "@/components/beforeyousign/lease-text-viewer";
import type { EvidenceRef } from "@/lib/analysis/schema";
import type { EvidenceIndex } from "@/lib/evidence/index";
import { resolveVerifiedEvidence } from "@/lib/evidence/resolve-verified-evidence";

export type ReviewSelection = {
  refs: EvidenceRef[];
  index: number;
  originLabel: string;
  returnFocusId: string;
  findingId: string;
};

type ReviewSourceProps = {
  pages: LeaseTextPage[];
  fileName: string;
  extractedFromPdf: boolean;
  evidenceIndex?: EvidenceIndex;
  split: boolean;
  open: boolean;
  selection: ReviewSelection | null;
  onChangeIndex: (index: number) => void;
  onReturn: () => void;
};

const iconButton = "inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-primary hover:bg-accent disabled:pointer-events-none disabled:opacity-40";

export function ReviewSource({
  pages, fileName, extractedFromPdf, evidenceIndex, split, open, selection, onChangeIndex, onReturn,
}: ReviewSourceProps) {
  const scrollPositionRef = useRef(0);
  const highlight = useMemo(() => {
    const ref = resolveVerifiedEvidence(selection?.refs[selection.index], pages, evidenceIndex);
    // Reopening the same citation should reveal it again after manual scrolling.
    return ref ? { ...ref } : null;
  }, [selection, pages, evidenceIndex]);
  const titleClass = "font-heading text-base font-bold text-foreground";
  const pageLabel = highlight
    ? `Page ${highlight.page}`
    : `${pages.length} ${pages.length === 1 ? "page" : "pages"}`;

  const viewer = (
    <div
      data-lease-text-viewer
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-card"
      onKeyDown={(event) => {
        if (split && selection && event.key === "Escape") {
          event.preventDefault();
          onReturn();
        }
      }}
    >
      <div className="shrink-0 border-b border-border bg-secondary px-3 py-2 sm:px-5">
        <div className="flex min-h-11 items-center gap-2">
          <FileText aria-hidden className="size-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            {split ? <h2 className={titleClass}>Lease source</h2> : <Drawer.Title className={titleClass}>Lease source</Drawer.Title>}
            <p className="truncate text-xs leading-5 text-muted-foreground">
              {pageLabel}{extractedFromPdf && " · Extracted PDF text"} · {selection?.originLabel ?? fileName}
            </p>
          </div>
          {!split && (
            <Drawer.Close aria-label="Close source" className={iconButton}>
              <X aria-hidden className="size-5" />
            </Drawer.Close>
          )}
        </div>
        {selection && (
          <div className="flex flex-wrap items-center justify-between gap-1">
            <button
              type="button"
              onClick={onReturn}
              className="inline-flex min-h-11 items-center gap-1 rounded-md text-left text-sm font-semibold text-link underline-offset-4 hover:underline"
            >
              <ArrowLeft aria-hidden className="size-4 shrink-0" />
              Back to finding
            </button>
            {selection.refs.length > 1 && (
              <div className="flex items-center text-xs font-semibold whitespace-nowrap tabular-nums text-primary">
                <button
                  type="button"
                  className={iconButton}
                  aria-label="Previous passage"
                  disabled={selection.index === 0}
                  onClick={() => onChangeIndex(selection.index - 1)}
                >
                  <ChevronLeft aria-hidden className="size-5" />
                </button>
                <span><span className="sr-only">Passage </span>{selection.index + 1} of {selection.refs.length}</span>
                <button
                  type="button"
                  className={iconButton}
                  aria-label="Next passage"
                  disabled={selection.index === selection.refs.length - 1}
                  onClick={() => onChangeIndex(selection.index + 1)}
                >
                  <ChevronRight aria-hidden className="size-5" />
                </button>
              </div>
            )}
          </div>
        )}
        <div role="status" aria-atomic="true" className={highlight ? "sr-only" : "text-sm text-warning"}>
          {highlight ? (
            <span key={highlight.evidenceId}>Evidence highlighted on page {highlight.page}.</span>
          ) : selection && "Exact passage unavailable. Check the original lease."}
        </div>
      </div>
      <LeaseTextViewer
        pages={pages}
        highlight={highlight}
        focusSource={open}
        scrollPositionRef={scrollPositionRef}
      />
    </div>
  );

  if (split) return viewer;

  return (
    <Drawer.Root open={open} onOpenChange={(next) => { if (!next) onReturn(); }} swipeDirection="down">
      <Drawer.Portal>
        <Drawer.Backdrop className="fixed inset-0 z-50 bg-foreground/45" />
        <Drawer.Viewport className="fixed inset-0 z-50 flex items-end justify-center">
          <Drawer.Popup
            ref={popup => labelFocusGuards(popup?.parentElement ?? null, true)}
            initialFocus={false}
            finalFocus={false}
            className="flex h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl bg-secondary pb-[env(safe-area-inset-bottom)] [transform:translateY(var(--drawer-swipe-movement-y,0px))] motion-safe:transition-transform motion-safe:duration-200 data-starting-style:[transform:translateY(100%)] data-swiping:transition-none"
          >
            <div aria-hidden className="flex h-6 shrink-0 touch-none items-center justify-center">
              <span className="h-1 w-12 rounded-full bg-control-border" />
            </div>
            <Drawer.Content data-base-ui-swipe-ignore className="min-h-0 flex-1">
              {viewer}
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
