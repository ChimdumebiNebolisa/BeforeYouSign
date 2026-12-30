import type { DocumentExtraction } from "@/lib/analysis/pipeline/types";

export const FLOOD_NOTICE_MISSING = "I couldn’t find a flood notice here. Ask for a copy. It may come separately, and some short stays are exempt (Texas Property Code § 92.0135).";
export const OWNER_INFO_MISSING = "I couldn’t confirm the owner’s name and mailing address here. Ask where to find them. They may be posted or provided separately (Texas Property Code § 92.201).";

/** Shared user-facing copy for disclaimers and privacy notices. */

/** Landing intake/footer: processing only; the legal disclaimer is in the footer. */
export const LANDING_PRIVACY_PROCESSING =
  "We do not save your lease, report or chat after you close the page. We send lease text to OpenAI through its API. If you ask a question, we also send your question and recent replies. OpenAI does not train its models on API data by default and may retain API content for up to 30 days for abuse monitoring.";

export const UPLOAD_LIMITS_NOTE =
  "PDF uploads are limited to 4 MB, 100 pages, and 120,000 extracted characters. Pasted text is limited to 120,000 characters.";

export const PRIVACY_CONTINUE_LINE =
  "BeforeYouSign processes your lease for this review.";

export const AI_PROCESSING_NOTICE =
  "When you select “Review my lease”, we send the text of your lease to OpenAI for analysis. OpenAI may retain API content for up to 30 days for abuse monitoring.";

export const FIXED_REPORT_DISCLAIMER =
  "Educational information only. Not legal advice. BeforeYouSign helps you review lease wording and prepare questions, but it does not recommend whether to sign or whether a term is lawful.";

export const LOCAL_LAW_BANNER =
  "Local landlord-tenant law was not checked. Review important terms with a qualified attorney, tenant resource, or university legal service.";

/* Landing page: state-aware positioning */

export const LANDING_HEADLINE = "Upload your lease. We'll read it for you and explain what you're getting into.";

export const OCR_WARNING =
  "Scanned pages can be hard to read. If the review misses a page, paste the lease text instead.";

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
    question: "Can I ask about my own situation?",
    answer: "Yes. Type a question below your AI review. You can ask follow-ups or get help writing a message to your landlord. Your chat stays out of your download.",
  },
  {
    question: "Is this legal advice?",
    answer: "No. We explain what the lease says. A lawyer can advise you on whether to sign.",
  },
  {
    question: "Does this work outside Texas?",
    answer: "Yes. We explain residential leases anywhere in the U.S. For homes in Texas, we also check selected Texas rental laws.",
  },
  {
    question: "Does it check city rules?",
    answer: "No. Your city may have additional rules.",
  },
  {
    question: "Do you store my lease?",
    answer:
      "We don’t save your lease or report after you close the page or start a new review. For AI review, we send the lease text and any questions and recent replies to OpenAI. OpenAI may keep it for up to 30 days to monitor for abuse.",
  },
  {
    question: "What if my PDF is scanned?",
    answer: OCR_WARNING,
  },
] as const;
