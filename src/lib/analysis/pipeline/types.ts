import type { BeforeYouSignReport } from "@/lib/analysis/schema";
import type { RuleBasedFinding } from "@/lib/analysis/rules";
import type { DeterministicLeaseRisk } from "@/lib/analysis/scoring";
import type { TexasRenterFinding } from "@/lib/legal-reference/texas-renter-scan";
import type { StateLawFinding, StateLawTopicCoverage } from "@/lib/legal-reference/state-law-model";
import type { GroundedEvidenceRef } from "@/lib/evidence/types";
import type { EvidenceIndex } from "@/lib/evidence/index";
import type { ExtractedTextPage } from "@/lib/pdf/extract-text";
import type { AnalysisStage } from "@/lib/analysis/pipeline/stages";
import type { StateCode, StateGuidanceStatus } from "@/lib/jurisdiction/states";

export type AnalysisMode = "model_grounded" | "rules_only" | "ai_interpreted" | "ai_partial";

export type AiReviewStatus =
  | "interpreted" | "partial" | "excerpts_selected" | "no_excerpts" | "unavailable" | "capacity"
  | "request_size" | "network" | "response" | "json_parse" | "invalid_selection";

export type ReviewGap = {
  passage: number;
  reason: "omitted" | "source_check" | "unverified" | "missing_figure" | "missing_condition" | "unavailable";
};

export type GroundingSummary = {
  materialClaims: number;
  groundedClaims: number;
  droppedClaims: number;
  usage?: { calls: number; measured: number; input: number; output: number; cached: number };
  coverage?: { id: string; page: number; name: string; required: string[]; missing: string[];
    status: "ignored" | "verified" | "built_in" | "unresolved"; reading?: string }[];
  recovery?: { grouped: ReviewGap[]; isolated: ReviewGap[]; unresolved: ReviewGap[] };
};

export type ExtractionMethod = "embedded_text" | "pasted_text";

export type CoverageStatus = "complete" | "partial" | "unreadable";

export type DocumentExtraction = {
  method: ExtractionMethod;
  pageCount: number;
  totalChars: number;
  quality: number;
  coverageStatus: CoverageStatus;
  unreadablePages?: number[];
};

export type NormalizedDocument = {
  documentId: string;
  pages: ExtractedTextPage[];
  extraction: DocumentExtraction;
};

export type AnalysisInput =
  | { kind: "text"; leaseText: string; fileName: string; stateCode: StateCode; allowAi?: boolean }
  | {
      kind: "pdf";
      bytes: ArrayBuffer;
      fileName: string;
      contentType: string | null;
      stateCode: StateCode;
      allowAi?: boolean;
    };

export type DeterministicAnalysis = {
  missingDisclosures?: string[];
  rentSnippets: { page: number; quote: string }[];
  depositSnippets: { page: number; quote: string }[];
  feeSnippets: { page: number; quote: string }[];
  noticeSnippets: { page: number; quote: string }[];
  renewalSnippets: { page: number; quote: string }[];
  maintenanceSnippets: { page: number; quote: string }[];
  utilitiesSnippets: { page: number; quote: string }[];
  ruleBasedFindings: RuleBasedFinding[];
  unclearLeasePhrases: { page: number; quote: string }[];
  texasRenterFindings: TexasRenterFinding[];
  stateLawFindings: StateLawFinding[];
  stateLawCoverage: StateLawTopicCoverage[];
  deterministicRisk: DeterministicLeaseRisk;
  fullLeaseText: string;
};

export type AnalysisSuccessResponse = {
  ok: true;
  analysisVersion: number;
  brief?: import("@/lib/lease-brief").LeaseBrief;
  askToken?: string;
  mode: AnalysisMode;
  stage: AnalysisStage;
  requestId: string;
  stateCode: StateCode;
  stateGuidance: StateGuidanceStatus;
  documentId: string;
  fileName: string;
  fileSizeBytes: number;
  contentType: string | null;
  document: {
    extraction: DocumentExtraction;
  };
  extractedPages: ExtractedTextPage[];
  rentSnippets: DeterministicAnalysis["rentSnippets"];
  depositSnippets: DeterministicAnalysis["depositSnippets"];
  feeSnippets: DeterministicAnalysis["feeSnippets"];
  noticeSnippets: DeterministicAnalysis["noticeSnippets"];
  renewalSnippets: DeterministicAnalysis["renewalSnippets"];
  maintenanceSnippets: DeterministicAnalysis["maintenanceSnippets"];
  utilitiesSnippets: DeterministicAnalysis["utilitiesSnippets"];
  ruleBasedFindings: RuleBasedFinding[];
  unclearLeasePhrases: DeterministicAnalysis["unclearLeasePhrases"];
  texasRenterFindings: TexasRenterFinding[];
  stateLawFindings?: StateLawFinding[];
  stateLawCoverage?: StateLawTopicCoverage[];
  deterministicRiskScore: number;
  deterministicRiskBand: DeterministicLeaseRisk["band"];
  deterministicRiskReasons: string[];
  report: BeforeYouSignReport | null;
  reportError: string | null;
  groundingSummary?: GroundingSummary;
  aiEvidence?: GroundedEvidenceRef[];
  aiStatus?: AiReviewStatus;
  evidenceIndex?: EvidenceIndex;
};

export type AnalysisErrorResponse = {
  ok: false;
  requestId?: string;
  stage?: AnalysisStage;
  error:
    | string
    | {
        code: string;
        message: string;
        limit?: number;
        actual?: number;
        retryAfterSeconds?: number;
      };
};

export type AnalysisResponse = AnalysisSuccessResponse | AnalysisErrorResponse;

export type AnalysisEngineResult = {
  report: BeforeYouSignReport | null;
  reportError: string | null;
  mode: AnalysisMode;
  groundingSummary?: GroundingSummary;
  aiEvidence?: GroundedEvidenceRef[];
  aiStatus?: AiReviewStatus;
  evidenceIndex?: EvidenceIndex;
  texasRenterFindings?: TexasRenterFinding[];
  stateLawFindings?: StateLawFinding[];
};

export type AnalysisEngine = (input: {
  document: NormalizedDocument;
  deterministic: DeterministicAnalysis;
  allowAi?: boolean;
  signal?: AbortSignal;
  progress?: (stage: number) => void;
}) => Promise<AnalysisEngineResult>;

export type PdfExtractor = (
  bytes: ArrayBuffer,
  limits?: { maxPages?: number; maxChars?: number },
) => Promise<ExtractedTextPage[]>;
