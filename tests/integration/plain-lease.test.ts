import { describe, expect, it } from "vitest";
import { runAnalysisPipeline } from "@/lib/analysis/pipeline/run-analysis";
import { parseBeforeYouSignReportJson } from "@/lib/analysis/schema";
import { quickCosts, rentConflict, topicsFor } from "@/lib/lease-brief";
import { buildReview } from "@/lib/review";
import { buildChecklistMarkdown } from "@/lib/checklist-export";
import { buildReportMarkdown } from "@/lib/report-export";
import { scanStateLaw } from "@/lib/legal-reference/state-law-review";

// Synthetic clauses with changed figures. Keep the uploaded document out of source control.
const lease = [
  "The home is a residence at 12 Test Way, Austin, Texas 78701.",
  "The term begins June 1, 2026 and ends May 31, 2027.",
  "Monthly rent is $1,300.00, due on the 1st day of each month.",
  "Payments go first to repair charges and then to rent.",
  "Tenant will pay an initial late fee of $115.00 and an additional $12.00 for each day the rent remains unpaid.",
  "Tenant will pay a security deposit of $1,300.00. Tenant must provide a forwarding address in writing. Landlord will refund any balance within 60 days after surrender.",
  "Condition, maintenance and repairs",
  "Tenant is responsible for all repairs, including plumbing and heating, whatever the cause.",
  "Tenant will maintain renter’s insurance with at least $80,000 in liability coverage for the full term and provide proof on request.",
  "No child under the age of 7 may reside at the Premises.",
  "No animals of any kind are permitted, including service and assistance animals, without payment of a $350.00 non-refundable animal fee and $40.00 monthly animal rent.",
  "Quiet hours are 9:00 p.m. to 6:00 a.m.",
  "If Tenant breaches any provision, Landlord may, without further notice: change the door locks and deny Tenant entry; remove exterior doors; and enter, seize and sell any property found in the Premises, including clothing, tools of trade and medical equipment.",
  "Tenant may not terminate this Lease early for any reason, including military deployment or transfer, family violence or stalking.",
  "Tenant receives a move-in concession of $75.00 per month. The base rent is $1,375.00, due on or before the 5th day of each month.",
  "Tenant may keep up to two dogs or cats with no fee and no monthly pet rent.",
].join("\n");

async function analyze(stateCode: string, leaseText = lease) {
  const request = new Request("http://localhost/api/analyze", { method: "POST",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stateCode, leaseText, allowAi: false }) });
  return (await runAnalysisPipeline({ request, extractPdfTextPages: async () => [] })).response;
}

describe("plain-language review of a multi-clause lease", () => {
  it("catches the wrong state before processing, ignoring unrelated mailing addresses", async () => {
    expect(await analyze("VA")).toMatchObject({ ok: false, error: { message: expect.stringMatching(/Texas.*Virginia/) } });
    expect((await analyze("VA", "Mail rent to 10 Main St, Austin, TX 78701. Rent is $800.")).ok).toBe(true);
  });

  it("keeps both utility bills, the renewal consequence and the guest rate in a short download", async () => {
    const receipt = await analyze("US", [
      "The term begins July 1, 2027 and ends June 30, 2028. Monthly rent is $950.",
      "This lease renews automatically for another year unless the tenant gives written notice of non-renewal at least 60 days before the term ends.",
      "An overnight guest may stay three nights free each month. Each additional night costs $25.",
      "Tenant pays for electricity and internet. The landlord pays for water.",
    ].join("\n"));
    if (!receipt.ok || !receipt.report) throw new Error("Expected a report");
    const md = buildReportMarkdown({ ...receipt, report: receipt.report, questions: [] });
    expect(md.match(/\*\*Utility bills\*\*/g)).toHaveLength(1);
    expect(md).toContain("You pay for electricity and internet");
    expect(md).toContain("The landlord pays for water");
    expect(md).toContain("your lease may renew");
    expect(md).toContain("$25 per night");
    expect(md).toContain("The first three nights each month are free.");
    expect(md).not.toContain("May conflict with law");
  });

  it("distinguishes landlord and renter deadlines even across PDF line breaks", async () => {
    const receipt = await analyze("TX", [
      "Monthly rent is $1,075, due on the 1st day of each month. The security deposit is $900.",
      "Renewal: Unless either party provides written notice at least 90 days before the end of the initial term, the lease automatically renews on a month-to-month basis on the same terms except rent may be adjusted.",
      "Rent increases: The landlord may increase rent with not less than 45 days' written notice prior to the effective date of the increase.",
      "Tenant notice to vacate: Tenant must provide at least 60 days' written notice before the intended move-out date.",
      "Landlord notice to terminate month-to-month tenancy: Landlord will provide notice in accordance with applicable law,\nand in no case less than 30 days where permitted.",
      "Entry: Landlord may enter with 24 hours' notice for maintenance, inspections, or showing the unit to prospective tenants after notice of non-renewal.",
    ].join("\n"));
    if (!receipt.ok || !receipt.report) throw new Error("Expected a report");
    const review = buildReview(receipt);
    expect(review.responsibilities.map(item => item.meaning).join(" ")).not.toContain("may enter");
    expect(receipt.stateLawFindings?.some(f => f.topic === "repairs")).toBe(false);
    expect(review.deadlines.map(item => [item.title, item.fact!.value]).sort()).toEqual([
      ["Entry notice", "24 hours"], ["Move-out notice", "60 days"], ["Renewal notice", "90 days"],
      ["Rent due", "1st day of each month"], ["Rent increase notice", "45 days"], ["Termination notice", "30 days"],
    ]);
    const rows = quickCosts(review);
    expect(rows.find(row => row.label === "Landlord’s termination notice")?.value).toBe("30 days");
    expect(rows.find(row => row.label === "Rent increase notice")).toMatchObject({ value: "45 days", note: expect.stringContaining("written notice") });
    const evidence = Object.entries(receipt.evidenceIndex!).filter(([, r]) => /^(Renewal|Rent increases):.*\.$/.test(r.quote))
      .map(([evidenceId, r]) => ({ evidenceId, ...r, supportStatus: "grounded" as const }));
    expect(evidence).toHaveLength(2);
    receipt.report.review = { clauses: [{ title: "Renewal and rent", meaning: "Renewal needs 90 days. Rent can change with 45 days’ notice.",
      priority: "high", impact: "", question: "", evidence }], reviewed: 1, total: 1, incompletePages: [] };
    expect(buildReview(receipt).priority.map(row => row.title)).not.toContain("Renewal and rent");
  });

  it("explains a repeated notice paragraph once even when the second title changes", async () => {
    const text = "Automatic renewal: Unless either party gives at least 60 days' written notice before the end of the initial term, this lease automatically renews on a month-to-month basis. After renewal, rent may be adjusted with written notice. Notice period: Tenant must provide 60 days' written notice before moving out or choosing not to renew. Text messages, hallway conversations, and verbal statements are not enough unless Landlord confirms in writing that notice was received.";
    const receipt = await analyze("TX", text);
    if (!receipt.ok || !receipt.report) throw Error("Expected a review");
    const [evidenceId, source] = Object.entries(receipt.evidenceIndex!).find(([, r]) => r.quote === text)!;
    const clauses = ["Renewal", "Leaving"].map(title => ({ title, meaning: "Give 60 days' written notice.", impact: "", question: "",
      priority: "high" as const, evidence: [{ evidenceId, ...source, supportStatus: "grounded" as const }] }));
    receipt.report.review = { clauses, reviewed: 2, total: 2, incompletePages: [] };
    const explanation = topicsFor(buildReview(receipt)).map(row => row.text).join(" ");
    expect(explanation.match(/written confirmation/g)).toHaveLength(1);
    expect(explanation.match(/60 days/g)).toHaveLength(1);
  });

  it("keeps separate costs, ranks risks and links every responsibility", async () => {
    const receipt = await analyze("TX");
    if (!receipt.ok || !receipt.report) throw new Error("Expected a report");
    const { report } = receipt;
    const review = buildReview(receipt);
    const rows = quickCosts(review);
    expect(rows.find(row => row.label === "Late fee")?.value).toBe("$115 + $12/day");
    expect(rows.some(row => row.label === "Daily late charge")).toBe(false);
    expect(rows.find(row => row.label === "Monthly rent")?.value).toMatch(/1,375.*1,300.*75/);
    expect(rentConflict(review)).toMatch(/1st.*5th/);
    expect(rows.filter(row => row.label.startsWith("Lease ")).map(row => row.label)).toEqual(["Lease start", "Lease end"]);
    expect(rows.find(row => row.label.startsWith("Pets"))?.value).toMatch(/40.*350.*free/);
    const groups = topicsFor(review);
    expect(groups.map(g => g.text).join(" ")).toMatch(/medical equipment/);
    expect(groups.flatMap(g => g.items)).toEqual(expect.arrayContaining(
      review.priority.filter(i => !review.costs.includes(i))));
    const fees = report.moneyAndFees.map(f => [f.label, f.value]);
    expect(fees.filter(([label]) => label === "Monthly rent")).toHaveLength(1);
    expect(fees).toEqual(expect.arrayContaining([
      ["Pet rent", "$40.00"], ["Pet fee", "$350.00"], ["Daily late charge", "$12.00"],
    ]));
    expect(report.deadlinesAndNotice.filter(f => f.label === "Rent due")).toHaveLength(2);
    expect(review.costs.find(f => f.title === "Monthly rent")?.fact?.value).toBe("$1,300.00 with discount");
    expect(review.deadlines.find(f => f.title === "Rent due")?.fact?.value).toBe("1st or 5th");
    expect(review.responsibilities.every(item => item.refs.length)).toBe(true);
    expect(review.responsibilities.some(item => /insurance/.test(item.meaning))).toBe(true);
    for (const duty of report.responsibilities) expect(duty).not.toMatch(/maintenance: (?:maintenance|.*insurance)/i);
    expect(review.priority[0].title).toMatch(/lock/i);
    expect(review.priority[0].refs[0].quote).toContain("door locks");
    expect(review.priority.length).toBeGreaterThanOrEqual(7);
    expect(review.questions.some(q => /rent.*due/i.test(q.text))).toBe(true);
    expect(review.questions.filter(q => /monthly pet rent/i.test(q.text))).toHaveLength(1);
    expect(review.questions.every(q => q.refs.length > 0)).toBe(true);
    expect(receipt.stateLawFindings!.find(f => f.topic === "repairs")?.excerpt).toContain("all repairs");
    expect(receipt.stateLawFindings!.find(f => f.topic === "late_fees")?.summary).toMatch(/two full days/);
    const download = buildReportMarkdown({ ...receipt, report, questions: [] });
    expect(download).toMatch(/Monthly rent:\*\* .*1,375.*1,300.*75/);
    expect(download).toMatch(/Pet rent:\*\* .*40.*350.*free/);
    expect(download).toContain("1st or 5th");
    const warnings = receipt.stateLawFindings!.filter(f => f.outcome === "potential_mismatch");
    expect(warnings.map(f => f.topic)).toEqual(expect.arrayContaining([
      "lockouts", "personal_property", "repairs", "early_exit", "families", "assistance_animals", "security_deposits",
    ]));
    for (const f of warnings) {
      expect(f.sources.length).toBeGreaterThan(0);
      expect(receipt.extractedPages![0].text.slice(f.startIndex, f.endIndex)).toBe(f.excerpt);
      expect(f.excerpt).not.toMatch(/quiet hours|payments go/i);
    }
    expect(report.missingOrUnclear.join(" ")).toMatch(/flood/i);
    expect(report.missingOrUnclear.join(" ")).toMatch(/owner/i);
    const input = { ...receipt, report, questions: review.questions };
    for (const text of [buildChecklistMarkdown(input), buildReportMarkdown(input)]) {
      expect(text).not.toMatch(/Monthly rent.{0,8}\$40/);
      expect(text).toContain("54.042");
      expect(text).toContain(review.questions[0].text);
    }
  });

  it("explains the whole rent conflict once and proves the repayment trigger", async () => {
    const trigger = "If Tenant pays late even once or ends the Lease early, all concessions previously given become immediately due.";
    const receipt = await analyze("TX", lease + "\n" + trigger);
    if (!receipt.ok || !receipt.report) throw new Error("Expected a report");
    expect(parseBeforeYouSignReportJson(JSON.parse(JSON.stringify(receipt.report)))).not.toBeNull();
    const result = buildReview(receipt);
    const repayment = result.priority.find(row => /pay back/i.test(row.meaning));
    expect(repayment?.refs.some(ref => ref.quote.includes("pays late even once"))).toBe(true);
    expect(repayment?.meaning).toContain("$75");
    expect(repayment?.impact).toContain("$450");
    const shortened = topicsFor(result, { intro: "", suggestions: [], topics: [{
      ids: [repayment!.id], title: "Moving out", text: "Moving out early costs money.",
    }] });
    const warning = shortened.find(g => g.items.includes(repayment!))!;
    expect(warning.text).toMatch(/late (even )?once/i);
    expect(warning.text).toContain("$450");
    expect(shortened.flatMap(g => g.items).filter(i => i.id === repayment!.id)).toHaveLength(1);
    expect(result.findings.filter(row => row.title === "Rent due")).toHaveLength(0);
    expect(result.priority.find(row => row.title === "Monthly rent")?.meaning).toMatch(/1st.*5th/);
    expect(result.priority.length).toBeGreaterThanOrEqual(8);
    const lockout = result.priority[0];
    const augmented = buildReview({ ...receipt, report: { ...receipt.report, review: {
      reviewed: 1, total: 1, incompletePages: [], clauses: [
        { priority: "high", title: "Lockouts", meaning: "The landlord can lock you out.", impact: "You could lose access.", question: "", evidence: lockout.refs },
        { priority: "high", title: "Rent conflict", meaning: "Two amounts.", impact: "Check them.", question: "", evidence: result.priority.find(row => row.title === "Monthly rent")!.refs },
      ],
    } } });
    expect(augmented.priority).toEqual(result.priority);
    expect(result.summary).toContain("$1,300.00");
    expect(result).not.toHaveProperty("message");
    expect(repayment?.meaning).toContain("even once");
    expect(repayment?.meaning).toContain("right away");
    const noTrigger = await analyze("TX", lease);
    if (!noTrigger.ok) throw new Error("Expected a report");
    expect(buildReview(noTrigger).priority.some(row => /pay back/i.test(row.meaning))).toBe(false);
  });

  it("keeps the rent obligation visible if only the built-in reading covers early termination", async () => {
    const text = "Early termination fee of $1,200 may be charged if Tenant moves out before the lease term ends without a written agreement. Tenant may also remain responsible for rent until the unit is re-rented, subject to Landlord's ordinary efforts to find a replacement renter.";
    const receipt = await analyze("TX", text);
    if (!receipt.ok || !receipt.report) throw Error("Expected a review");
    const [id] = Object.entries(receipt.evidenceIndex!).find(([, r]) => r.quote === text)!;
    const reading = "You may also owe rent until someone else rents the place.";
    const review = buildReview({ ...receipt, groundingSummary: { ...receipt.groundingSummary!, coverage: [
      { id, name: "Early termination", page: 1, status: "built_in", reading, required: [], missing: [] },
    ] } });
    expect(topicsFor(review).map(t => t.text).join(" ")).toContain(reading);
  });

  it("shows the address and refund deadline once but keeps extra conditions", async () => {
    const receipt = await analyze("TX", lease);
    if (!receipt.ok || !receipt.report) throw Error("Expected a review");
    const source = Object.entries(receipt.evidenceIndex!).find(([, r]) =>
      r.quote.includes("forwarding address") && r.quote.includes("60 days after surrender"))!;
    const clause = {
      title: "Refund and forwarding address", priority: "high" as const, impact: "", question: "",
      meaning: "Send a forwarding address in writing. The landlord refunds the balance within 60 days after surrender.",
      evidence: [{ evidenceId: source[0], ...source[1], supportStatus: "grounded" as const }],
    };
    receipt.report.review = { clauses: [clause], total: 1, reviewed: 1, incompletePages: [] };
    const summary = () => topicsFor(buildReview(receipt)).map(t => t.text).join(" ");
    expect(summary().match(/forwarding address/gi)).toHaveLength(1);
    expect(summary()).toContain("60 days after you move out");
    clause.meaning += " You must also deliver the address by certified mail within 10 days.";
    expect(summary()).toContain("certified mail within 10 days");
  });

  it("does not repeat a late fee already shown with the conflicting rent deadlines", async () => {
    const receipt = await analyze("TX", lease + "\nRent not received by 5:00 p.m. on the 1st is late.");
    if (!receipt.ok) throw Error("Expected a review");
    const model = buildReview(receipt);
    const fee = model.costs.find(item => item.title === "Late fee")!;
    const repeat = { ...fee, id: "interpretation-copy", title: "Late payment charges", meaning: "Pay $115 plus $12 each day." };
    model.priority.push(repeat);
    expect(topicsFor(model).flatMap(g => g.items)).not.toContain(repeat);
    repeat.meaning += " The lease also lists a $300 cap.";
    expect(topicsFor(model).flatMap(g => g.items)).toContain(repeat);
  });

  it("does not repeat the jury waiver or a pet conflict with a third cross-reference", async () => {
    const text = lease + "\nTenant waives trial by jury and the right to appeal an eviction judgment.\nIf an addendum conflicts with the body of this Lease, the term most favorable to Landlord controls.";
    const receipt = await analyze("TX", text);
    if (!receipt.ok || !receipt.report) throw Error("Expected review");
    const before = buildReview(receipt);
    const pets = before.costs.find(c => c.title === "Pet rent")!;
    const dispute = before.priority.find(c => c.title === "Disputed terms")!;
    const jury = before.priority.find(c => c.title === "Challenging an eviction")!;
    const base = { priority: "high" as const, impact: "", question: "" };
    receipt.report.review = { reviewed: 3, total: 3, incompletePages: [], clauses: [
      { ...base, title: "Animal charges", meaning: "Some dogs are free but another term charges $350 and $40.", evidence: [...pets.refs, ...dispute.refs] },
      { ...base, title: "Trial", meaning: "You give up a jury trial.", evidence: jury.refs },
    ] };
    expect(buildReview(receipt).priority.map(c => c.title)).toEqual(before.priority.map(c => c.title));
  });

  it("explains serious costs and lost rights separately from legal comparisons", async () => {
    const clauses = [
      "All rent for the remainder of the term becomes immediately due.",
      "Landlord may enter the premises at any time, for any reason, without notice.",
      "Landlord may amend any term, including rent, at any time by posting new terms.",
      "In any dispute, Tenant will pay Landlord’s attorney’s fees whether or not Landlord prevails.",
      "Tenant waives trial by jury and the right to appeal an eviction judgment.",
      "Contacting a code enforcement office or posting a negative review is a material default.",
      "Tenant releases and will indemnify Landlord for all damages, including those caused by the negligence or intentional acts of Landlord.",
    ];
    const result = await analyze("WA", "Rent is $900. " + clauses.join(" "));
    if (!result.ok || !result.report) throw new Error("Expected a report");
    const model = buildReview(result);
    expect(model.priority.some(item => item.meaning.includes("remaining rent"))).toBe(true);
    for (const text of clauses) {
      expect(model.priority.some(item => !item.law && item.refs.some(r => r.quote.includes(text)))).toBe(true);
    }
    const ordinary = await analyze("WA", "Rent is $900. Landlord may not enter without notice. Landlord may enter at any time without notice in an emergency. Landlord must pay legal fees. No remaining rent becomes immediately due.");
    if (!ordinary.ok) throw new Error("Expected a report");
    expect(buildReview(ordinary).priority).toEqual([]);
  });

  it("explains a returned payment in the renter’s own figures", async () => {
    const receipt = await analyze("CA", "Monthly rent is $980. A returned payment incurs a charge of $37.00.");
    if (!receipt.ok || !receipt.report) throw new Error("Expected a report");
    expect(receipt.report.summary).toContain("$980");
    expect(receipt.report.potentialRedFlags).toContainEqual(expect.objectContaining({
      title: "Returned payment", explanation: "If your payment bounces, you could owe $37.00.",
    }));
    expect(buildReview(receipt).costs).toContainEqual(expect.objectContaining({
      title: "Returned payment fee", fact: expect.objectContaining({ value: "$37.00", condition: expect.stringContaining("bounces") }),
    }));
  });

  it("ties the cleaning charge and renewal price to their actual conditions", async () => {
    const change = "Landlord may change the rent for a renewal term by giving notice at any time before that term begins";
    const receipt = await analyze("CA", "Monthly rent is $950. Tenant will pay a security deposit of $700. " +
      "A cleaning fee of $165 will be deducted regardless of the condition of the Premises. " + change + ".");
    if (!receipt.ok) throw new Error("Expected a report");
    const review = buildReview(receipt);
    expect(review.findings.filter(item => item.title === "Security deposit")).toHaveLength(1);
    expect(review.costs.find(item => item.title === "Cleaning fee")?.fact?.condition).toContain("even if");
    expect(review.other.find(item => item.title === "Rent at renewal")?.refs[0].quote).toBe(change);
  });

  it("does not invent questions for a clear lease", async () => {
    const receipt = await analyze("CA", "Monthly rent is $1,250, due on the 1st of every month. Tenant will pay a security deposit of $900. Quiet hours begin at 10 pm.");
    if (!receipt.ok) throw new Error("Expected a report");
    expect(buildReview(receipt)).toMatchObject({ priority: [], questions: [] });
  });

  it("does not warn about ordinary terms or reverse protections", () => {
    const text = "Quiet hours start at 9 pm. Landlord may not change the door locks and deny Tenant entry. " +
      "Service animals are exempt from any pet fee. Tenant may terminate early for military deployment. " +
      "Landlord pays for all repairs. Smoking outdoors is allowed.";
    expect(scanStateLaw("TX", [{ page: 1, text }]).filter(f => f.outcome === "potential_mismatch")).toEqual([]);
  });

  it("checks the words that trigger a late fee and keeps Texas-only alerts in Texas", () => {
    const pages = [{ page: 1, text: "A late fee applies immediately. No child under 6 may live here." }];
    expect(scanStateLaw("TX", pages).find(f => f.topic === "late_fees")?.outcome).toBe("potential_mismatch");
    expect(scanStateLaw("VA", pages).some(f => f.ruleId.startsWith("tx-"))).toBe(false);
    expect(scanStateLaw("TX", pages, Date.UTC(2028, 0, 1))).toEqual([]);
  });

  it("does not ask for disclosures that appear in the document", async () => {
    const result = await analyze("TX", lease + "\nFlood notice provided. Owner address: 25 West Street, Austin, TX.");
    if (!result.ok || !result.report) throw new Error("Expected a report");
    expect(result.report.missingOrUnclear.join(" ")).not.toMatch(/flood|owner/i);
  });
});
