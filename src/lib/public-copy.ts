import type { DocumentExtraction } from "@/lib/analysis/pipeline/types";

/** Shared user-facing copy for disclaimers and privacy notices. */

/** Landing intake/footer: processing only; legal disclaimer lives in hero + footer disclaimer. */
export const LANDING_PRIVACY_PROCESSING =
  "We do not save your lease or report after you close the page. For AI-assisted review, extracted lease text is sent to OpenAI through its API. OpenAI does not train its models on API data by default and may retain API content for up to 30 days for abuse monitoring.";

export const UPLOAD_LIMITS_NOTE =
  "PDF uploads are limited to 4 MB, 100 pages, and 120,000 extracted characters. Pasted text is limited to 120,000 characters.";

export const PRIVACY_CONTINUE_LINE =
  "BeforeYouSign processes your lease for this review. AI-assisted review is optional.";

export const AI_PROCESSING_NOTICE =
  "If you choose AI review, BeforeYouSign sends extracted lease text to OpenAI. OpenAI may retain API content for up to 30 days for abuse monitoring.";

export const FIXED_REPORT_DISCLAIMER =
  "Educational information only. Not legal advice. BeforeYouSign helps you review lease wording and prepare questions, but it does not recommend whether to sign or whether a term is lawful.";

export const LOCAL_LAW_BANNER =
  "Local landlord-tenant law was not checked. Review important terms with a qualified attorney, tenant resource, or university legal service.";

/* Landing page: state-aware positioning */

export const LANDING_HEADLINE = "Understand your lease before you sign.";

export const LANDING_SUBHEADLINE =
  "Upload or paste a residential lease to find key costs, deadlines, terms to review, and questions to ask. Choose the rental property state for the right review scope.";

export const OCR_WARNING =
  "Scanned image-only PDFs may not extract correctly. Paste the text if the report looks incomplete.";

export function extractionWarning(extraction: DocumentExtraction | undefined): string | undefined {
  if (extraction?.method !== "embedded_text" || extraction.coverageStatus === "complete") return undefined;
  const pages = extraction.unreadablePages ?? [];
  if (pages.length === 0) {
    return "Text extraction may be incomplete. Check the original PDF for terms this review could have missed.";
  }
  const pagesLabel = pages.length === 1 ? `page ${pages[0]}` : `pages ${pages.join(", ")}`;
  return `No readable text was extracted from ${pagesLabel}. This review covers the extracted text only. Check the original PDF for missing terms.`;
}

export const FOUND_IN_LEASE_BADGE = "Found in lease";
export const GENERAL_GUIDANCE_BADGE = "General guidance";
export const TEXAS_RENTER_CHECK_BADGE = "Texas renter check";
export const MISSING_UNCLEAR_BADGE = "Missing or unclear";
export const CITY_RULES_NOT_CHECKED_BADGE = "City rules are not checked";

export const TEXAS_RENTER_CHECK_NOTE =
  "These notes use statewide Texas renter resources. City rules are not checked. This is not legal advice.";

export const TEXAS_RENTER_CHECK_EMPTY =
  "No Texas renter check topics were matched in this lease.";

export const LANDING_FAQ = [
  {
    question: "Is this legal advice?",
    answer: "No. It is educational only.",
  },
  {
    question: "What leases are supported?",
    answer: "Choose from all 50 states. Texas currently has state-specific renter guidance; other states receive general lease review only.",
  },
  {
    question: "Does it check city rules?",
    answer: "No. City rules are not checked.",
  },
  {
    question: "Do you store my lease?",
    answer:
      "BeforeYouSign processes your lease for the current review. Your report is available until you close the page or start a new review. AI-assisted review sends extracted lease text to OpenAI through its API; OpenAI may retain API content for up to 30 days for abuse monitoring.",
  },
  {
    question: "What if my PDF is scanned?",
    answer: OCR_WARNING,
  },
] as const;
