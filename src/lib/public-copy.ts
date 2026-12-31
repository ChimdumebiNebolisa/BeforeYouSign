import type { DocumentExtraction } from "@/lib/analysis/pipeline/types";

export const FLOOD_NOTICE_MISSING = "We couldn’t find a flood notice in the lease. Ask for a copy. It may come separately, and some short stays are exempt (Texas Property Code § 92.0135).";
export const OWNER_INFO_MISSING = "We couldn’t confirm the owner’s name and mailing address. Ask where to find them. They may be posted or provided separately (Texas Property Code § 92.201).";

/** Shared user-facing copy for disclaimers and privacy notices. */

/** Landing intake/footer: processing only; the legal disclaimer is in the footer. */
export const LANDING_PRIVACY_PROCESSING =
  "We do not save your lease, report or chat after you close the page. We send lease text to OpenAI through its API. If you ask a question, we also send your question and recent replies. OpenAI does not train its models on API data by default and may retain API content for up to 30 days for abuse monitoring.";

export const UPLOAD_LIMITS_NOTE =
  "PDFs can be up to 4 MB and 100 pages. We can read up to 120,000 characters from a PDF or pasted text.";

export const AI_PROCESSING_NOTICE =
  "When you select “Review my lease”, we send the text of your lease to OpenAI for analysis. OpenAI may retain API content for up to 30 days for abuse monitoring.";

export const FIXED_REPORT_DISCLAIMER =
  "Educational information only. Not legal advice. BeforeYouSign helps you review lease wording and prepare questions, but it does not recommend whether to sign or whether a term is lawful.";

export const LOCAL_LAW_BANNER =
  "Local landlord-tenant law was not checked. Review important terms with a qualified attorney, tenant resource, or university legal service.";

/* Landing page: state-aware positioning */

export const LANDING_HEADLINE = "Upload your lease. We'll read it for you and explain what you're getting into.";

export const OCR_WARNING =
  "Scanned PDF? If you can’t select the text, paste a typed copy instead.";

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
    question: "Can I use this outside Texas?",
    answer: "Yes. You can review a residential lease anywhere in the U.S. We check selected state laws only for Texas rentals. We don’t check city rules.",
  },
  {
    question: "How do I check an answer?",
    answer: "Select the book icon next to a charge or warning to see the lease wording. You can also open the full lease text from the top of your report.",
  },
  {
    question: "Can I ask a follow-up question?",
    answer: "Yes. After an AI review, type your question below the report. You can also ask for help writing a message to your landlord.",
  },
  {
    question: "Can I come back to my report?",
    answer: "Download the report before closing the page. We don’t keep a copy. To save a chat answer, copy it separately.",
  },
] as const;
