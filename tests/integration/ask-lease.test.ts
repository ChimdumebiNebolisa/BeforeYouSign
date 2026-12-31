import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { acquireSharedAdmission } from "@/lib/analysis/shared-admission";
import { POST } from "@/app/api/ask/route";
import { signedLease } from "@/lib/analysis/lease-assistant";
import { finishReview } from "@/lib/analysis/finish-review";
import { runAnalysisPipeline } from "@/lib/analysis/pipeline/run-analysis";
import { buildReview } from "@/lib/review";
import { topicsFor, moveInSubtotal } from "@/lib/lease-brief";
import { buildReportMarkdown } from "@/lib/report-export";
import { resolveVerifiedEvidence } from "@/lib/evidence/resolve-verified-evidence";

vi.mock("@/lib/analysis/shared-admission", () => ({
  usesSharedAdmission: () => false, reserveAiReview: async () => true, aiReviewConfigured: () => true,
  acquireSharedAdmission: vi.fn(async () => ({ release: async () => undefined })),
}));
const leaseText = "Residential lease. Monthly rent is $1,250. Landlord may enter the premises at any time without notice. All rent for the remainder of the term becomes immediately due.";
const pages = [{ page: 1, text: leaseText }];
const history = [["How much do I pay?", "Rent is $1,250."]];
const fetchModel = vi.fn();
function respond(value: object) {
  fetchModel.mockResolvedValueOnce(Response.json({ status: "completed", output_text: JSON.stringify(value) }));
}
async function analyze() {
  const { response } = await runAnalysisPipeline({
    request: new Request("http://localhost/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stateCode: "US", leaseText }) }),
    extractPdfTextPages: async () => [],
  });
  if (!response.ok || !response.report) throw Error("Expected review");
  return response;
}
function question(patch: object = {}) {
  const token = signedLease(JSON.stringify([[1, leaseText]]), "US");
  return POST(new Request("http://localhost/api/ask", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, pages, question: "And if I leave early?", history, state: "US", ...patch }) }));
}

describe("lease follow-ups", () => {
  beforeEach(() => {
    vi.stubEnv("BYS_ADMISSION_HMAC_KEY", "test-session-only");
    vi.stubGlobal("fetch", fetchModel);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); fetchModel.mockReset(); });

  it("binds questions to one lease, state and lifetime and rejects oversized input", async () => {
    expect((await question({ pages: [{ page: 1, text: "Different lease" }] })).status).toBe(403);
    expect((await question({ state: "TX" })).status).toBe(403);
    expect((await question({ token: signedLease(JSON.stringify([[1, leaseText]]), "US", 1) })).status).toBe(403);
    expect((await question({ question: "x".repeat(701) })).status).toBe(400);
    expect(fetchModel).not.toHaveBeenCalled();
  });
  it("shows the actual wait time when chat is at capacity", async () => {
    vi.mocked(acquireSharedAdmission).mockResolvedValueOnce({
      problem: { code: "rate_limited", message: "Busy", httpStatus: 429, retryAfterSeconds: 301 },
    });
    const res = await question();
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("301");
    expect((await res.json()).error).toMatch(/6 minutes/);
    expect(fetchModel).not.toHaveBeenCalled();
  });
  it("verifies answers and returns clickable evidence for the current review", async () => {
    const receipt = await analyze();
    respond({ kind: "answer", answer: "Your monthly rent is $1,250.", refs: [1], laws: [] });
    respond({ kind: "answer", answer: "Your monthly rent is $1,250.", refs: [1], laws: [] });
    const res = await question({ question: "How much rent?" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const data = await res.json();
    expect(data.answer).toContain("$1,250");
    expect(resolveVerifiedEvidence(data.refs[0], receipt.extractedPages, receipt.evidenceIndex)).toBeTruthy();
    const request = JSON.parse(fetchModel.mock.calls[0][1].body);
    expect(request.store).toBe(false);
    expect(JSON.parse(request.input).history).toEqual(history);
  });
  it("shows both sides when a pet answer quotes only the free addendum", async () => {
    const text = [
      "No animals of any kind are permitted without payment of a $350.00 non-refundable animal fee and $40.00 monthly animal rent.",
      "Tenant may keep up to two dogs or cats with no fee and no monthly pet rent.",
    ].join("\n");
    const token = signedLease(JSON.stringify([[1, text]]), "US");
    for (let i = 0; i < 2; i++) respond({ kind: "answer", answer: "You can bring a dog for free.", refs: [1], laws: [] });
    const result = await question({ token, pages: [{ page: 1, text }], question: "Can I bring a dog?" });
    expect((await result.json()).answer).toContain("pet terms disagree");
  });
  it("calculates both guest totals when the model gives only one", async () => {
    const text = "A guest who stays more than 2 nights in any calendar month is an unauthorized occupant, and Tenant will pay $30.00 per night.";
    const token = signedLease(JSON.stringify([[1, text]]), "US");
    for (let i = 0; i < 2; i++) respond({ kind: "answer", answer: "It could cost $90.", refs: [1], laws: [] });
    const result = await question({ token, pages: [{ page: 1, text }], question: "How much would five nights cost?" });
    const data = await result.json();
    expect(data.answer).toMatch(/\$90.*\$150/);
    expect(data.refs[0].quote).toContain("$30.00");
  });
  it("calculates a repayment from the lease even if both model answers get the math wrong", async () => {
    const text = "Tenant receives a move-in concession of $65.00 per month. If Tenant pays late even once or ends the Lease early, all concessions previously given become immediately due.";
    const token = signedLease(JSON.stringify([[1, text]]), "US");
    for (let i = 0; i < 2; i++) respond({ kind: "answer", answer: "You owe $123.", refs: [1], laws: [] });
    const result = await question({ token, pages: [{ page: 1, text }], question: "I got four months of discounts. If I pay late how much do I repay?" });
    const data = await result.json();
    expect(data.answer).toMatch(/65.*4 months.*260/);
    expect(data.refs.map((r: { quote: string }) => r.quote).join(" ")).toMatch(/pays late even once/);
  });
  it("rechecks a shorter stay against the guest threshold in a follow-up", async () => {
    const text = "A guest who stays more than 3 nights in any calendar month is an unauthorized occupant, and Tenant will pay $20.00 per night.";
    const token = signedLease(JSON.stringify([[1, text]]), "US");
    for (let i = 0; i < 2; i++) respond({ kind: "answer", answer: "Pay $40.", refs: [1], laws: [] });
    const result = await question({ token, pages: [{ page: 1, text }], history: [["What does a guest cost for 7 nights?", "$140"]],
      question: "What if she only stays two nights?" });
    expect((await result.json()).answer).toContain("wouldn’t apply");
  });
  it("checks both the individual stay and rolling guest limit on a follow-up", async () => {
    const text = "Guests may stay no more than 7\nconsecutive nights and no more than 14 total nights in any 60-day period without written approval.";
    const token = signedLease(JSON.stringify([[1, text]]), "US");
    for (let i = 0; i < 2; i++) respond({ kind: "answer", answer: "Yes, if under 14 nights.", refs: [1], laws: [] });
    const result = await question({ token, pages: [{ page: 1, text }], history: [["Can a guest stay eight nights?", "Only with approval."]],
      question: "What if they stay seven nights now and eight more next month?" });
    expect((await result.json()).answer).toMatch(/need written approval.*8-night.*7-night.*60 days.*15 nights.*14/);
  });
  it("includes the earlier non-renewal deadline even if the model cites only move-out", async () => {
    const text = "Renewal: Unless either party provides written notice at least 80 days before the end of the initial term, the lease automatically renews on a month-to-month basis on the same terms except rent may be adjusted.\nTenant notice to vacate: Tenant must provide at least 50 days' written notice before the intended move-out date.";
    const token = signedLease(JSON.stringify([[1, text]]), "US");
    for (let i = 0; i < 2; i++) respond({ kind: "answer", answer: "Give 50 days' notice.", refs: [2], laws: [] });
    const result = await question({ token, pages: [{ page: 1, text }], history: [],
      question: "I'm leaving when my lease ends on July 31. How much notice do I need to give?" });
    const data = await result.json();
    expect(data.answer).toMatch(/automatic renewal.*80 days.*move-out.*50 days/);
    expect(data.refs).toHaveLength(2);
  });
  it("answers a lockout question without attaching a separate deadline to leave", async () => {
    const text = "If Tenant breaches any provision, Landlord may, without further notice: change the door locks and deny Tenant entry.\n\nThe notice to vacate period is 24 hours.";
    const token = signedLease(JSON.stringify([[1, text]]), "TX");
    const result = await question({ state: "TX", token, pages: [{ page: 1, text }], question: "Can my landlord lock me out if I break a rule?" });
    const data = await result.json();
    expect(data.answer).toMatch(/lease.*lock you out.*without further notice/i);
    expect(data.answer).not.toMatch(/24|vacate/);
    expect(data.refs).toHaveLength(1);
    expect(data.refs[0].quote).toContain("door locks");
    expect(data.notes[0].summary).toContain("Texas");
    expect(data.notes[0].summary).not.toContain("The landlord says");
    const missed = await question({ state: "TX", token, pages: [{ page: 1, text }], question: "If I miss rent, can my landlord change the locks and keep me out?" });
    const response = await missed.json();
    expect(response.answer).toMatch(/lease says.*lock you out/);
    expect(response.answer).not.toContain("Texas");
    expect(response.notes[0].summary).toContain("Texas");
    expect(fetchModel).not.toHaveBeenCalled();
    const amended = text + "\n\nAddendum: The landlord cannot change the locks for unpaid rent.";
    const blocked = await question({ state: "TX", token: signedLease(JSON.stringify([[1, amended]]), "TX"),
      pages: [{ page: 1, text: amended }], question: "Can my landlord lock me out if I miss rent?" });
    expect(blocked.status).toBe(503);
    const both = "The 24 hours apply to the notice to vacate. The lockout clause says without further notice.";
    for (let i = 0; i < 2; i++) respond({ kind: "answer", answer: both, refs: [1, 2], laws: [] });
    const comparison = await question({ state: "TX", token, pages: [{ page: 1, text }], question: "If I break a rule, do the 24 hours to vacate apply to a lockout?" });
    expect(await comparison.json()).toMatchObject({ answer: both, refs: [expect.anything(), expect.anything()] });
  });

  it("does not invent a conflict between responsibility for AC and a repair waiver", async () => {
    const text = "Tenant is responsible for all repairs, including plumbing and air conditioning, whatever the cause. Tenant waives all duties of Landlord and all remedies of Tenant under Subchapter B of Chapter 92 of the Texas Property Code.";
    const token = signedLease(JSON.stringify([[1, text]]), "US");
    for (let i = 0; i < 2; i++) respond({ kind: "answer", answer: "Those terms conflict.", refs: [1], laws: [] });
    const result = await question({ token, pages: [{ page: 1, text }], question: "Who pays if the AC breaks?" });
    expect((await result.json()).answer).toMatch(/AC repairs on you.*didn’t cause/);
  });
  it("rejects an invented amount even when both models agree", async () => {
    for (let i = 0; i < 2; i++) respond({ kind: "answer", answer: "You owe $875.", refs: [1], laws: [] });
    expect((await (await question()).json()).answer).not.toContain("$875");
  });
  it("drops unsupported answers and absent source IDs", async () => {
    for (const refs of [[999], [1]]) {
      respond({ kind: "answer", answer: "You pay $999.", refs, laws: [] });
      respond({ kind: refs[0] === 1 ? "unknown" : "answer", answer: "You pay $999.", refs, laws: [] });
      expect(JSON.stringify(await (await question()).json())).not.toContain("$999");
    }
  });
  it("keeps every risk once when a summary skips one, and excludes chat from the download", async () => {
    const receipt = await analyze();
    if (!receipt.report) throw Error("Expected report");
    receipt.report.review = { reviewed: 1, total: 1, clauses: [], incompletePages: [] };
    respond({ intro: "Your landlord can enter without notice.", topics: [
      { title: "Unannounced entry", text: "Your landlord can come in without telling you.", risks: [1, 2] },
    ], suggestions: ["Can I change the locks?"] });
    respond({ acceptIntro: true, topics: [{ title: "Unannounced entry", text: "Your landlord can enter without notice.", risks: [1] }] });
    await finishReview(receipt, new AbortController().signal);
    const model = buildReview(receipt);
    expect(model.priority.length).toBeGreaterThanOrEqual(2);
    const topics = topicsFor(model, receipt.brief);
    expect(topics.flatMap(g => g.items).map(i => i.id).sort()).toEqual(model.priority.map(i => i.id).sort());
    expect(topics.length).toBeGreaterThanOrEqual(2);
    const report = buildReportMarkdown({ ...receipt, report: receipt.report, questions: [] });
    expect(report).toContain("Unannounced entry");
    expect(report).not.toMatch(/Message for your landlord|Questions to ask|Can I change the locks/);
    expect(moveInSubtotal(model.costs)).toBeUndefined();
  });
});
