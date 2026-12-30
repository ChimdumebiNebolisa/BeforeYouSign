import { connection } from "next/server";
import { aiReviewConfigured } from "@/lib/analysis/shared-admission";
import { analyzeDocument } from "@/lib/analysis/pipeline/analyze-document";
import { runDeterministicAnalysis } from "@/lib/analysis/pipeline/deterministic";
import { buildRuleOnlyAnalysisResult } from "@/lib/analysis/pipeline/rule-only-analyzer";
import { assembleSuccessResponse } from "@/lib/analysis/pipeline/assemble-response";
import { extractPdfTextPages } from "@/lib/pdf/extract-text";
import { LandingClient } from "@/components/beforeyousign/landing-client";

const leaseText = [
  "Example residential lease. The term begins July 1, 2027 and ends June 30, 2028.",
  "Monthly rent is $1,250, due on the 1st of each month. The security deposit is $1,250.",
  "The tenant receives a discount of $75 per month. If the tenant pays late even once, all discounts previously given become immediately due.",
  "This lease renews automatically for another year unless the tenant gives written notice of non-renewal at least 60 days before the term ends.",
  "An overnight guest may stay three nights free each month. Each additional night costs $25.",
  "Tenant pays for electricity and internet. The landlord pays for water.",
].join("\n");

export default async function Home() {
  await connection();
  // Prepare a small fictional example without spending a renter's review allowance.
  const fileName = "Example lease";
  const stateCode = "TX";
  const sample = await analyzeDocument({ kind: "text", fileName, leaseText, stateCode }, extractPdfTextPages);
  if (!sample.ok) throw new Error("Invalid example lease");
  const { document, contentType } = sample;
  const deterministic = runDeterministicAnalysis(document.pages, stateCode);
  const example = assembleSuccessResponse({
    document, deterministic, stateCode, fileName, contentType, requestId: "example",
    fileSizeBytes: Buffer.byteLength(leaseText), engine: buildRuleOnlyAnalysisResult({ document, deterministic }),
  });
  return <LandingClient aiAvailable={aiReviewConfigured()} example={example} />;
}
