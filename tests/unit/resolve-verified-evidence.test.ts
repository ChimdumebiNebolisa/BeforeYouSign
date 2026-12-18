import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LeaseTextViewer } from "@/components/beforeyousign/lease-text-viewer";
import type { EvidenceRef } from "@/lib/analysis/schema";
import { resolveVerifiedEvidence } from "@/lib/evidence/resolve-verified-evidence";

const quote = "Pay $1,500.\n  Rent is due on the first.";
const text = `${quote}\n\n${quote}`;
const pages = [{ page: 2, text }];
const ref: EvidenceRef = {
  evidenceId: "second-rent",
  supportStatus: "grounded",
  page: 2,
  quote,
  startIndex: text.lastIndexOf(quote),
  endIndex: text.length,
};
const entry = { page: 2, quote, startIndex: text.lastIndexOf(quote), endIndex: text.length };
const index = { "second-rent": entry };

describe("verified lease sources", () => {
  it("selects the cited occurrence even when an earlier passage is identical", () => {
    expect(resolveVerifiedEvidence(ref, pages, index)).toEqual(ref);
    expect(resolveVerifiedEvidence(ref, pages)).toEqual(ref);
    const earlier = { ...entry, startIndex: 0, endIndex: quote.length };
    expect(resolveVerifiedEvidence(ref, pages, { "second-rent": earlier })).toBeNull();
  });

  it("renders the cited occurrence as a single focusable mark across line breaks", () => {
    const html = renderToStaticMarkup(createElement(LeaseTextViewer, {
      pages, highlight: resolveVerifiedEvidence(ref, pages, index),
      focusSource: true, scrollPositionRef: { current: 0 },
    }));
    expect(html.match(/<mark\b/g)).toHaveLength(1);
    expect(html.indexOf("<mark")).toBeGreaterThan(html.indexOf("Rent is due on the first."));
    expect(html).toContain(`>${quote}</mark>`);
    expect(html).toMatch(/<mark [^>]*tabindex="-1"/i);
  });

  it("refuses incomplete, stale or mismatched registry entries", () => {
    expect(resolveVerifiedEvidence(ref, pages, {})).toBeNull();
    for (const change of [{ page: 1 }, { endIndex: text.length - 1 }, { quote: "Other terms." }]) {
      expect(resolveVerifiedEvidence(ref, pages, { "second-rent": { ...entry, ...change } })).toBeNull();
    }
  });

  it("never searches for a similar passage if the original page or text has changed", () => {
    expect(resolveVerifiedEvidence(ref, [], index)).toBeNull();
    expect(resolveVerifiedEvidence(ref, [{ page: 2, text: text.replaceAll("  ", " ") }], index)).toBeNull();
    expect(resolveVerifiedEvidence({ ...ref, quote: quote.replace("\n  ", " ") }, pages)).toBeNull();
  });

  it.each<Partial<EvidenceRef>>([
    { evidenceId: "legacy-1" }, { evidenceId: " " }, { supportStatus: "unknown" },
    { supportStatus: "unsupported" }, { startIndex: undefined }, { startIndex: -1 },
    { startIndex: entry.startIndex + 0.5 }, { endIndex: text.length + 1 },
  ])("rejects unsupported citations or invalid offsets even without an index %j", (change) => {
    expect(resolveVerifiedEvidence({ ...ref, ...change }, pages)).toBeNull();
  });
});
