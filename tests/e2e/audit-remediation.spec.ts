import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";

const SOURCE_TEXT = [
  "MONTHLY RENT",
  "Tenant shall pay monthly rent of $1,250 on the first day of each month.",
  "MAINTENANCE",
  "Tenant must promptly report maintenance problems to the landlord.",
  "NOTICE",
  "Tenant must give 30 days written notice before moving out.",
].join("\n");

const RENT_QUOTE = "Tenant shall pay monthly rent of $1,250 on the first day of each month.";
const MAINTENANCE_QUOTE = "Tenant must promptly report maintenance problems to the landlord.";
const NOTICE_QUOTE = "Tenant must give 30 days written notice before moving out.";
const RESULT_READY_TIMEOUT_MS = 10_000;

function evidence(quote: string, evidenceId: string) {
  const startIndex = SOURCE_TEXT.indexOf(quote);
  return {
    evidenceId,
    page: 1,
    quote,
    startIndex,
    endIndex: startIndex + quote.length,
    supportStatus: "grounded",
  };
}

function analysisResponse() {
  const rentEvidence = evidence(RENT_QUOTE, "page-1-rent");
  const maintenanceEvidence = evidence(MAINTENANCE_QUOTE, "page-1-maintenance");
  const noticeEvidence = evidence(NOTICE_QUOTE, "page-1-notice");

  return {
    ok: true,
    analysisVersion: 1,
    mode: "rules_only",
    stage: "complete",
    requestId: "e2e-request",
    stateCode: "TX",
    stateGuidance: "supported",
    documentId: "e2e-document",
    fileName: "pasted-lease.txt",
    fileSizeBytes: SOURCE_TEXT.length,
    contentType: "text/plain",
    document: {
      extraction: {
        method: "pasted_text",
        pageCount: 1,
        totalChars: SOURCE_TEXT.length,
        quality: 1,
        coverageStatus: "complete",
      },
    },
    extractedPages: [{ page: 1, text: SOURCE_TEXT }],
    rentSnippets: [{ page: 1, quote: RENT_QUOTE }],
    depositSnippets: [],
    feeSnippets: [],
    noticeSnippets: [{ page: 1, quote: NOTICE_QUOTE }],
    renewalSnippets: [],
    maintenanceSnippets: [{ page: 1, quote: MAINTENANCE_QUOTE }],
    utilitiesSnippets: [],
    ruleBasedFindings: [{ category: "maintenance", page: 1, quote: MAINTENANCE_QUOTE }],
    unclearLeasePhrases: [],
    texasRenterFindings: [],
    deterministicRiskScore: 2,
    deterministicRiskBand: "medium",
    deterministicRiskReasons: ["Review the maintenance and notice clauses."],
    evidenceIndex: {
      "page-1-rent": rentEvidence,
      "page-1-maintenance": maintenanceEvidence,
      "page-1-notice": noticeEvidence,
    },
    report: {
      summary: "This lease states monthly rent, maintenance reporting, and a move-out notice period.",
      whatYoureAgreeingTo: [
        "Pay monthly rent on the first day of each month.",
        "Report maintenance problems promptly.",
      ],
      riskLevel: "medium",
      riskReason: "The notice and maintenance terms deserve a careful read.",
      moneyAndFees: [{ label: "Monthly rent", value: "$1,250", evidence: [rentEvidence] }],
      deadlinesAndNotice: [{ label: "Move-out notice", value: "30 days written notice", evidence: [noticeEvidence] }],
      responsibilities: ["Tenant reports maintenance problems; landlord receives the report."],
      potentialRedFlags: [
        {
          id: "maintenance-clause",
          category: "maintenance",
          title: "Maintenance reporting duty",
          severity: "moderate",
          provenance: "deterministic",
          explanation: "The lease requires prompt maintenance reports.",
          whyItMatters: "Delays could complicate repair requests.",
          evidence: [maintenanceEvidence],
        },
        {
          id: "guest-guidance",
          category: "guests",
          title: "Ask how guest limits are applied",
          severity: "minor",
          provenance: "deterministic",
          explanation: "Clarify any guest policy before signing.",
          whyItMatters: "A written answer can prevent surprises.",
          evidence: [],
        },
      ],
      questionsToAsk: [
        "How should maintenance requests be submitted?",
        "Who handles emergency repairs?",
        "Does the notice period have a delivery requirement?",
        "Are there any charges not listed here?",
        "Can you provide the guest policy in writing?",
      ],
      nextSteps: [
        "Compare each grounded finding with the lease wording.",
        "Ask the listed questions before signing.",
        "Save the report with your lease records.",
      ],
      missingOrUnclear: ["The guest policy is not clearly stated."],
      disclaimer: "Educational information only; not legal advice.",
    },
    reportError: null,
  };
}

async function fulfillAnalysis(route: Route) {
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(analysisResponse()),
  });
}

async function enterPastedLease(page: Page, sourceText = SOURCE_TEXT) {
  await page.goto("/");
  await page.getByRole("tab", { name: "Paste Text" }).click();
  await page.getByLabel("Paste your lease").fill(sourceText);
  await page.getByRole("button", { name: "Use pasted text" }).click();
  await page.getByRole("checkbox", { name: "This rental property is in Texas" }).check();
}

async function openCompletedReview(page: Page, sourceText = SOURCE_TEXT) {
  await enterPastedLease(page, sourceText);
  await page.getByRole("button", { name: "Review my lease" }).click();
  const heading = page.getByRole("heading", { name: "Your lease review" });
  await expect(heading).toBeVisible({ timeout: RESULT_READY_TIMEOUT_MS });
  await expect(heading).toBeFocused({ timeout: RESULT_READY_TIMEOUT_MS });
}

async function expectNoA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
}

function finding(page: Page, title: string) {
  return page.locator("[data-finding]").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
}

async function showFindings(page: Page) {
  await page.getByText("Other things worth knowing").click();
}

async function expectPassage(page: Page, quote: string) {
  const mark = page.locator("mark[data-bys-quote-highlight]");
  await expect(mark).toHaveText(quote);
  await expect(mark).toBeInViewport();
}

function interpretedResponse(partial = false) {
  const base = analysisResponse();
  const review = {
    reviewed: partial ? 2 : 3, total: 3, incompletePages: partial ? [1] : [],
    clauses: [
      { priority: "routine", title: "Rent due", meaning: "Pay on the first.", impact: "Plan a payment.",
        question: "", evidence: [base.evidenceIndex["page-1-rent"]] },
      { priority: "high", title: "Written notices", meaning: "Report issues and give move-out notice.",
        impact: "Keep records.", question: "Which address should I use?",
        evidence: [base.evidenceIndex["page-1-maintenance"], base.evidenceIndex["page-1-notice"]] },
    ],
  };
  return {
    ...base, analysisVersion: 4, mode: partial ? "ai_partial" : "ai_interpreted",
    aiStatus: partial ? "partial" : "interpreted",
    report: { ...base.report, review, questionsToAsk: ["Which address should I use?", ...base.report.questionsToAsk] },
  };
}

test.describe("audit remediation", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/analyze", fulfillAnalysis);
  });


  test("keeps uncomplicated reviews short without a checklist, generic questions or a second analysis", async ({ page }) => {
    let requests = 0;
    page.on("request", request => { if (request.url().endsWith("/api/analyze")) requests++; });
    await openCompletedReview(page);
    await expect(page.getByText("Nothing major stood out")).toBeVisible();
    await expect(page.locator("#costs")).toContainText("$1,250");
    await expect(page.locator("#costs")).toContainText("30 days");
    await expect(page.locator("#message, [role=tablist]")).toHaveCount(0);
    expect((await page.locator("#review-analysis").innerText()).split(/\s+/).length).toBeLessThan(150);
    await showFindings(page);
    await expect(page.getByText("Maintenance reporting duty")).toBeVisible();
    await expect(page.getByText("Ask how guest limits are applied")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Download full report" })).toBeVisible();
    expect(requests).toBe(1);
  });

  async function askDraft(page: Page) {
    await page.route("**/api/analyze", route => route.fulfill({ json: { ...interpretedResponse(), askToken: "test" } }));
    await page.route("**/api/ask", route => route.fulfill({ json: {
      answer: "Hi! Which address should I use? Thanks!", message: true, refs: [analysisResponse().evidenceIndex["page-1-notice"]],
    } }));
    await openCompletedReview(page);
    await expect(page.getByRole("button", { name: "Copy message" })).toHaveCount(0);
    await page.getByRole("textbox", { name: "Ask about your lease" }).fill("Write a message asking which address to use.");
    await page.getByRole("button", { name: "Send question" }).click();
  }

  test("copies the short draft without a second list of questions", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text: string) => { document.body.dataset.copied = text; } },
    }));
    await askDraft(page);
    await page.getByRole("button", { name: "Copy message" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-copied", "Hi! Which address should I use? Thanks!");
    await expect(page.getByText(/Individual questions/)).toHaveCount(0);
  });

  test("selects the landlord message for manual copying when clipboard access fails", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
    await askDraft(page);
    await page.getByRole("button", { name: "Copy message" }).click();
    const area = page.getByLabel("Select and copy");
    await expect(area).toBeFocused();
    expect(await area.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toMatch(/Which address/);
  });

  test("omits the disclosure when the overview already covers every item", async ({ page }) => {
    const base = analysisResponse();
    await page.route("**/api/analyze", route => route.fulfill({ json: {
      ...base, report: { ...base.report, potentialRedFlags: [], missingOrUnclear: [], responsibilities: [] },
    } }));
    await openCompletedReview(page);
    await expect(page.locator("#costs")).toContainText("30 days");
    await expect(page.getByText("Other things worth knowing")).toHaveCount(0);
  });

  test("shows the payment deadline once and keeps a separate notice from the same passage", async ({ page }) => {
    const base = analysisResponse();
    const text = "Landlord can change the payment method on 24 hours’ notice. Entry requires 48 hours’ notice.";
    const ref = { ...base.evidenceIndex["page-1-notice"], startIndex: 0, endIndex: text.length, quote: text };
    const meaning = "Your landlord can change the payment method with 24 hours’ notice.";
    await page.route("**/api/analyze", route => route.fulfill({ json: {
      ...base, extractedPages: [{ page: 1, text }], evidenceIndex: { [ref.evidenceId]: ref },
      report: { ...base.report, moneyAndFees: [], potentialRedFlags: [], deadlinesAndNotice: [
        { label: "Payment method change", value: "24 hours", evidence: [ref] },
        { label: "Entry notice", value: "48 hours", evidence: [ref] },
      ], review: { reviewed: 1, total: 1, incompletePages: [], clauses: [
        { title: "Payment method", priority: "medium", meaning, impact: "", question: "", evidence: [ref] },
      ] } },
    } }));
    await openCompletedReview(page, text);
    await showFindings(page);
    const extras = page.locator("#review-analysis > details");
    await expect(extras.getByText(meaning)).toBeVisible();
    expect((await extras.innerText()).match(/24 hours/g)).toHaveLength(1);
    await expect(extras).toContainText("48 hours");
  });

  test("shows every verified risk, keeps built-in costs and returns to the active source by keyboard", async ({ page }) => {
    const reading = "Give written notice 30 days before moving out.";
    const response = interpretedResponse(true);
    await page.route("**/api/analyze", route => route.fulfill({ json: {
      ...response,
      groundingSummary: { materialClaims: 3, groundedClaims: 2, droppedClaims: 0, coverage: [
        { id: "page-1-notice", name: "Moving out", page: 1, status: "built_in", reading, required: [], missing: [] },
        { id: "page-1-rent", name: "Rent payments", page: 1, status: "built_in", reading: "Rent is due on the first.", required: [], missing: [] },
      ] },
    } }));
    await page.setViewportSize({ width: 390, height: 844 });
    await openCompletedReview(page);
    await expect(page.getByText(/Partial AI review/)).toBeVisible();
    await expect(page.getByText(/AI reviewed 2 of 3/)).toHaveCount(0);
    await expect(page.locator("#costs")).toContainText("$1,250");
    const warning = finding(page, "Written notices");
    await expect(warning.getByText(/Report issues/)).toBeVisible();
    await showFindings(page);
    await expect(page.locator("#review-analysis > details")).not.toContainText(reading);
    await expect(page.getByText("Rent is due on the first.")).toBeVisible();
    await warning.locator("summary").press("Enter");
    await expect(warning.getByText(reading)).toBeVisible();
    const trigger = warning.getByRole("button").first();
    await trigger.press("Enter");
    await expectPassage(page, MAINTENANCE_QUOTE);
    await page.getByRole("button", { name: "Next passage" }).click();
    await expectPassage(page, NOTICE_QUOTE);
    await page.setViewportSize({ width: 1280, height: 740 });
    await expectPassage(page, NOTICE_QUOTE);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await trigger.press("Enter");
    await expectPassage(page, MAINTENANCE_QUOTE);
    await page.getByRole("button", { name: "Back to finding" }).click();
    await expect(trigger).toBeFocused();
  });

  test("keeps rejected citations out of warnings and questions", async ({ page }) => {
    const data = interpretedResponse();
    data.report.review.clauses[1].evidence = [{ ...data.evidenceIndex["page-1-rent"], quote: "Wrong text" }];
    await page.route("**/api/analyze", route => route.fulfill({ json: data }));
    await openCompletedReview(page);
    await expect(page.getByText(/Some citations could not be verified/)).toBeVisible();
    await expect(page.getByText(/Written notices|Nothing major stood out|Which address should I use/)).toHaveCount(0);
    await expect(page.locator("#costs")).toContainText("$1,250");
  });

  test("opens a complete legacy AI excerpt at the cited occurrence, far down the page", async ({ page }) => {
    const quote = "The landlord must reimburse the tenant for approved plumbing repairs. " +
      "The tenant must retain the receipt as described in the maintenance provisions. ".repeat(3) +
      "Reimbursement excludes damage caused by the tenant.";
    const text = [SOURCE_TEXT, quote, "The property has shared spaces.\n".repeat(120), quote].join("\n");
    const excerpt = {
      evidenceId: "ai-excerpt", page: 1, quote, startIndex: text.lastIndexOf(quote),
      endIndex: text.length, supportStatus: "grounded",
    };
    const response = analysisResponse();
    await page.route("**/api/analyze", (route) => route.fulfill({ json: {
      ...response, mode: "model_grounded", aiStatus: "excerpts_selected", aiEvidence: [excerpt],
      extractedPages: [{ page: 1, text }],
      evidenceIndex: { ...response.evidenceIndex, [excerpt.evidenceId]: excerpt },
    } }));
    await page.setViewportSize({ width: 390, height: 844 });
    await openCompletedReview(page, text);
    await showFindings(page);
    const card = finding(page, "AI-selected lease excerpt");
    await card.locator("summary").filter({ hasText: /Show me where/i }).click();
    await expect(card.locator("q")).toHaveText(quote);
    const source = card.getByRole("button", { name: /View in lease/i });
    await source.click();
    await expectPassage(page, quote);
    const viewer = page.getByLabel("Extracted lease text", { exact: true });
    await expect.poll(() => viewer.evaluate((el) => el.scrollTop)).toBeGreaterThan(844);
    await page.getByRole("button", { name: "Close source" }).click();
    await expect(source).toBeFocused();
  });

  test("keeps long reviews readable and selects the cited page of repeated text", async ({ page }) => {
    const response = analysisResponse();
    response.fileName = "apartment-".repeat(20) + "agreement.pdf";
    response.extractedPages.push({ page: 2, text: SOURCE_TEXT });
    response.document.extraction.pageCount = 2;
    const ref = { ...response.evidenceIndex["page-1-maintenance"], page: 2, evidenceId: "page-2-maintenance" };
    const title = "Maintenance in the addendum";
    const flags = Array.from({ length: 32 }, (_, i) => ({
      ...response.report.potentialRedFlags[0], id: "repair-" + i,
      title: i === 31 ? title : "Maintenance requirement " + (i + 1),
      explanation: "Review the reporting procedure in this addendum. ".repeat(6),
      evidence: [ref],
    }));
    await page.route("**/api/analyze", route => route.fulfill({ json: {
      ...response, evidenceIndex: { ...response.evidenceIndex, [ref.evidenceId]: ref },
      report: { ...response.report, potentialRedFlags: flags },
    } }));
    await page.setViewportSize({ width: 320, height: 568 });
    await openCompletedReview(page);
    await expect(page.getByRole("heading", { name: "Your lease review" })).toHaveAccessibleDescription(response.fileName);
    await showFindings(page);
    await finding(page, title).locator("summary").click();
    const source = finding(page, title).getByRole("button");
    await source.evaluate(el => el.scrollIntoView({ block: "center" }));
    const top = await page.evaluate(() => window.scrollY);
    expect(top).toBeGreaterThan(1000);
    await source.click();
    await expectPassage(page, MAINTENANCE_QUOTE);
    await expect(page.locator('[data-page-number="2"] mark')).toBeFocused();
    await expect(page.locator('[data-page-number="1"] mark')).toHaveCount(0);
    await page.getByRole("button", { name: "Back to finding" }).click();
    await expect(source).toBeFocused();
    await expect(source).toBeInViewport();
    // Firefox can round the restored scroll position by one CSS pixel.
    await expect.poll(() => page.evaluate(y => Math.abs(window.scrollY - y), top)).toBeLessThanOrEqual(1);
  });

  test("reflows at every width with 44px controls and reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openCompletedReview(page);
    for (const [width, height] of [[320, 568], [375, 812], [768, 520], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const controls = page.locator("header button:visible, #review-analysis button:visible, #review-analysis summary:visible");
      for (const button of await controls.all()) {
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
    }
    await page.getByRole("button", { name: /View in lease: Monthly rent/ }).first().click();
    await expectPassage(page, RENT_QUOTE);
    await expect(page.locator("mark")).toHaveCSS("animation-name", "none");
  });

  test("explains a lost connection and keeps the pasted lease", async ({ page }) => {
    await page.route("**/api/analyze", route => route.abort("failed"));
    await enterPastedLease(page);
    await page.getByRole("button", { name: "Review my lease" }).click();
    await expect(page.getByText("We lost the connection. Your lease is still here. Try again.")).toBeVisible();
    await page.getByRole("button", { name: "Edit lease text" }).click();
    await expect(page.getByLabel("Paste your lease")).toHaveValue(SOURCE_TEXT);
  });

  test("cancels a pending request, preserves input and ignores a stale response", async ({ page }) => {
    let release = () => {};
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/api/analyze", async route => {
      await gate;
      await fulfillAnalysis(route).catch(() => undefined);
    });
    await enterPastedLease(page);
    await page.getByRole("button", { name: "Review my lease" }).click();
    await page.getByRole("button", { name: "Cancel review" }).click();
    release();
    await expect(page.getByText(/Review canceled/)).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "This rental property is in Texas" })).toBeChecked();
    await page.getByRole("button", { name: "Edit lease text" }).click();
    await expect(page.getByLabel("Paste your lease")).toHaveValue(SOURCE_TEXT);
  });

  test("focuses failure recovery and retries with the preserved lease", async ({ page }) => {
    await page.unroute("**/api/analyze", fulfillAnalysis);
    let requestCount = 0;
    await page.route("**/api/analyze", async (route) => {
      requestCount += 1;
      if (requestCount === 1) {
        await route.fulfill({
          status: 422,
          contentType: "application/json",
          body: JSON.stringify({ error: { code: "NO_TEXT", message: "No extractable text was found in this PDF." } }),
        });
        return;
      }
      await fulfillAnalysis(route);
    });

    await enterPastedLease(page);
    await page.getByRole("button", { name: "Review my lease" }).click();
    const errorHeading = page.getByRole("heading", { name: "Review your lease" });
    await expect(errorHeading).toBeFocused();
    await expect(page.getByText("No extractable text was found in this PDF.")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "This rental property is in Texas" })).toBeChecked();
    await expectNoA11yViolations(page);

    await page.getByRole("button", { name: "Review my lease" }).click();
    await expect(page.getByRole("heading", { name: "Your lease review" })).toBeFocused({ timeout: RESULT_READY_TIMEOUT_MS });
  });

  test("reports a timeout separately from user cancellation", async ({ page }) => {
    await page.unroute("**/api/analyze", fulfillAnalysis);
    let releaseResponse = () => {};
    const responseGate = new Promise<void>((resolve) => {
      releaseResponse = resolve;
    });
    await page.route("**/api/analyze", async (route) => {
      await responseGate;
      await fulfillAnalysis(route).catch(() => undefined);
    });
    await page.clock.install();

    await enterPastedLease(page);
    await page.getByRole("button", { name: "Review my lease" }).click();
    await expect(page.getByRole("button", { name: "Cancel review" })).toBeVisible();
    await page.clock.fastForward(286_000);

    await expect(page.getByRole("heading", { name: "Review your lease" })).toBeFocused();
    await expect(page.getByText(/Analysis took too long to finish/i)).toBeVisible();
    releaseResponse();
  });

  test("checks accessibility on the home, confirmation, review, sources, questions and exports", async ({ page }) => {
    test.setTimeout(90000);
    await page.goto("/");
    await expectNoA11yViolations(page);
    await page.route("**/api/analyze", route => route.fulfill({ json: interpretedResponse() }));
    await enterPastedLease(page);
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: "Review my lease" }).click();
    await expect(page.locator("#review-analysis")).toBeVisible();
    await showFindings(page);
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: /View in lease: Monthly rent/ }).first().click();
    await expectPassage(page, RENT_QUOTE);
    await expectNoA11yViolations(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Download full report" })).toBeVisible();
    await expectNoA11yViolations(page);
  });
});
