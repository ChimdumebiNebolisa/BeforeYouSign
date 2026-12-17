import { beforeAll, describe, expect, it } from "vitest";
import { createOpenAiAnalyzer } from "@/lib/analysis/pipeline/openai-analyzer";
import { runDeterministicAnalysis } from "@/lib/analysis/pipeline/deterministic";

const live = process.env.BYS_LIVE_MODEL_EVAL === "1" ? describe : describe.skip;
live("live AI interpretation", () => {
  beforeAll(() => {
    const staging = process.env.BYS_EVAL_ADMISSION_DATABASE_URL?.trim();
    expect(Boolean(staging && process.env.VERCEL_ENV === "preview" &&
      process.env.BYS_ADMISSION_DATABASE_URL === staging && process.env.OPENAI_API_KEY)).toBe(true);
    process.env.BYS_SHARED_ADMISSION = "1";
    process.env.BYS_AI_ENABLED = "1";
    process.env.BYS_ADMISSION_HMAC_KEY ||= "staging-evaluation-only";
  });

  it("checks multi-page responsibilities, deadlines, figures and an overriding amendment", async () => {
    const pages = [
      "Monthly rent is $1,450. Tenant shall pay a refundable security deposit of $900 before move-in.",
      "Tenant must give 60 days written notice before moving out. Landlord must reimburse approved repairs unless tenant caused damage.",
      "Signed addendum: The move-out notice period above is replaced with 30 days. All other terms remain unchanged.",
    ].map((text, i) => ({ text, page: i + 1 }));
    for (let i = 0; i < 3; i++) {
      const result = await createOpenAiAnalyzer()({
        document: { documentId: "evaluation", pages, extraction: {
          method: "embedded_text", pageCount: 3, totalChars: pages.map(p => p.text).join("").length, quality: 1, coverageStatus: "complete",
        } }, deterministic: runDeterministicAnalysis(pages, "PA"), allowAi: true,
      });
      expect(result.mode).toBe("ai_interpreted");
      const clauses = result.report!.review!.clauses;
      for (const c of clauses) {
        for (const ref of c.evidence) expect(pages[ref.page - 1]!.text.slice(ref.startIndex, ref.endIndex)).toBe(ref.quote);
      }
      const text = clauses.map(c => c.meaning).join(" ");
      expect(text).toMatch(/1,?450/);
      expect(text).toContain("900");
      expect(text).toMatch(/unless|except|did not|didn.t/i);
      expect(clauses.some(c => /30 days/.test(c.meaning) && [2, 3].every(p => c.evidence.some(e => e.page === p)))).toBe(true);
    }
  }, 840_000);
});
