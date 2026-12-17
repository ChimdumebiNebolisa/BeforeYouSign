"use client";

import { memo, useLayoutEffect, useRef, type RefObject } from "react";
import type { ClickableGroundedEvidence } from "@/lib/analysis/evidence-click";

export type LeaseTextPage = { page: number; text: string };

const KNOWN_HEADING_LINES = new Set([
  "lease summary",
  "parties and property",
  "lease term",
  "monthly rent",
  "security deposit",
  "late fees and returned payments",
  "utility accounts and services",
  "maintenance and repairs",
  "landlord entry",
  "renewal and notice",
  "pets, guests, and subletting",
  "early move-out or termination",
  "questions and unclear clauses",
]);

const META_LABELS = [
  "Effective Date",
  "Lease Term",
  "Monthly Rent",
  "Base Rent",
  "Security Deposit",
  "Landlord",
  "Tenant",
  "Premises",
  "Property",
  "Notice Period",
  "Utilities",
  "Late Fee",
  "Administrative Fee",
  "Pet Fee",
  "Parking",
  "Item",
];

function normalizeDisplayLine(line: string): string {
  return line.trim().replace(/\s+/g, " ").toLowerCase();
}

function isFictionalDisclaimer(line: string): boolean {
  const normalized = normalizeDisplayLine(line);
  return (
    normalized.includes("fictional") &&
    normalized.includes("sample lease") &&
    normalized.includes("product demonstration")
  );
}

function isAllCapsHeading(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 3 || trimmed.length > 48) return false;
  const letters = trimmed.replace(/[^a-z]/gi, "");
  if (letters.length < 3) return false;
  return letters === letters.toUpperCase();
}

function renderLine(line: string, start: number) {
  const trimmed = line.trim();
  if (/^\d{1,2}\.\s+\S/.test(trimmed) || KNOWN_HEADING_LINES.has(normalizeDisplayLine(line)) || isAllCapsHeading(line)) {
    return (
      <p key={start} className="pt-3 font-heading font-bold text-foreground first:pt-0">
        {line}
      </p>
    );
  }

  if (isFictionalDisclaimer(line)) {
    return (
      <p key={start} className="rounded-md border border-border bg-secondary px-3 py-2 text-xs">
        {line}
      </p>
    );
  }

  const lower = trimmed.toLowerCase();
  const label = META_LABELS.find((name) => lower.startsWith(name.toLowerCase() + ":") ||
    lower.startsWith(name.toLowerCase() + " "));
  if (label && trimmed.length > label.length) {
    const end = line.indexOf(trimmed) + label.length + Number(trimmed[label.length] === ":");
    return (
      <p key={start} className="rounded-md bg-secondary px-2 py-1.5">
        <strong className="text-foreground">{line.slice(0, end)}</strong>{line.slice(end)}
      </p>
    );
  }

  return <p key={start}>{line}</p>;
}

const LeasePageBlock = memo(function LeasePageBlock({
  page,
  highlight,
}: {
  page: LeaseTextPage;
  highlight: ClickableGroundedEvidence | null;
}) {
  const { text } = page;
  const lines = [];
  let start = 0;
  while (start < text.length) {
    const next = text.indexOf("\n", start);
    let end = next < 0 ? text.length : next;
    if (highlight && start <= highlight.startIndex && highlight.startIndex <= end) {
      // Keep multi-line evidence in one focusable mark, with its original whitespace.
      const after = text.indexOf("\n", highlight.endIndex);
      end = after < 0 ? text.length : after;
      lines.push(
        <p key={start}>
          {text.slice(start, highlight.startIndex)}
          <mark
            data-bys-quote-highlight
            tabIndex={-1}
            className="bys-quote-highlight rounded-sm bg-accent text-foreground underline decoration-evidence underline-offset-4 focus:outline-2 focus:outline-offset-2 focus:outline-ring"
          >
            {text.slice(highlight.startIndex, highlight.endIndex)}
          </mark>
          {text.slice(highlight.endIndex, end)}
        </p>,
      );
    } else {
      lines.push(renderLine(text.slice(start, end), start));
    }
    start = end + 1;
  }

  return (
    <article data-page-number={page.page} id={`bys-page-${page.page}`} className="mb-7 last:mb-0">
      <h3 className="flex items-center gap-3 text-xs font-semibold text-muted-foreground after:h-px after:flex-1 after:bg-border">
        Page {page.page}
      </h3>
      <div className="mt-3 space-y-2 text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground wrap-anywhere">
        {text.trim() ? lines : <p>No readable text on this page.</p>}
      </div>
    </article>
  );
});

export function LeaseTextViewer({
  pages,
  highlight,
  focusSource,
  scrollPositionRef,
}: {
  pages: LeaseTextPage[];
  highlight: ClickableGroundedEvidence | null;
  focusSource: boolean;
  scrollPositionRef: RefObject<number>;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    body.scrollTop = scrollPositionRef.current;
    if (!focusSource) return;

    const mark = body.querySelector<HTMLElement>("[data-bys-quote-highlight]");
    const reveal = () => {
      if (!mark) return;
      const rect = mark.getBoundingClientRect();
      const top = rect.top - body.getBoundingClientRect().top;
      // For a passage taller than the panel, keep its beginning in view.
      body.scrollTop += top - Math.max(16, (body.clientHeight - rect.height) / 2);
    };

    const frame = window.requestAnimationFrame(() => {
      reveal();
      (mark ?? body).focus({ preventScroll: true });
    });
    const observer = new ResizeObserver(() => {
      if (mark && document.activeElement === mark) reveal();
    });
    observer.observe(body);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [highlight, focusSource, scrollPositionRef]);

  return (
    <div
      ref={bodyRef}
      role="region"
      tabIndex={0}
      aria-label="Extracted lease text"
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-card px-4 py-5 focus-visible:-outline-offset-2 sm:px-6"
      onScroll={(event) => { scrollPositionRef.current = event.currentTarget.scrollTop; }}
    >
      {pages.length === 0 && <p className="text-sm text-muted-foreground">Lease text unavailable.</p>}
      {[...pages].sort((a, b) => a.page - b.page).map((page) => (
        <LeasePageBlock
          key={page.page}
          page={page}
          highlight={highlight?.page === page.page ? highlight : null}
        />
      ))}
    </div>
  );
}
