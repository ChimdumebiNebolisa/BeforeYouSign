import { readFile } from "node:fs/promises";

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
  await page.getByLabel("Rental property state").selectOption("TX");
  await page.getByRole("tab", { name: "Paste Text" }).click();
  await page.getByLabel("Lease text to analyze").fill(sourceText);
  await page.getByRole("button", { name: "Use pasted text" }).click();
  await expect(page.getByRole("heading", { name: "Confirm your lease" })).toBeVisible();
  await page.getByLabel(/I confirm this is a residential lease for a property in Texas/i).check();
}

async function openCompletedReview(page: Page, sourceText = SOURCE_TEXT) {
  await enterPastedLease(page, sourceText);
  await page.getByRole("button", { name: "Continue to analysis" }).click();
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
  return page.getByRole("article", { name: title, exact: true });
}

async function showFindings(page: Page) {
  await page.getByRole("tab", { name: /Lease Findings/i }).click();
  await expect(page.getByRole("tabpanel")).toHaveAttribute("data-active-report-panel", "findings");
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

  test("keeps one active view, filters and checklist without rerunning analysis", async ({ page }) => {
    let requests = 0;
    page.on("request", (request) => {
      if (request.url().endsWith("/api/analyze")) requests++;
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await openCompletedReview(page);

    await expect(page.locator("main")).toHaveCount(1);
    const receipt = page.getByRole("heading", { name: "Your lease review" });
    await expect(receipt).toBeInViewport();
    await expect(receipt).toHaveAccessibleDescription("pasted-lease.txt");
    await expect(page.locator("header").filter({ has: receipt })).toContainText("Texas · 1 page");
    const nav = page.getByRole("tablist", { name: /.+/ });
    await expect(nav.getByRole("tab")).toHaveCount(4);
    const overview = nav.getByRole("tab", { name: /Overview/i });
    const findings = nav.getByRole("tab", { name: /Lease Findings/i });
    const questions = nav.getByRole("tab", { name: /Questions/i });
    const protections = nav.getByRole("tab", { name: /Renter Protections/i });
    await expect(overview).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toContainText("$1,250");
    await overview.press("End");
    await expect(protections).toBeFocused();
    await expect(protections).toBeInViewport();
    await protections.press("Home");
    await expect(overview).toBeFocused();
    // Check every committed DOM change, including an outgoing panel during a switch.
    await page.evaluate(() => {
      const pane = document.querySelector<HTMLElement>("[data-analysis-scroll]")!;
      const watch = new MutationObserver(() => {
        if (pane.querySelectorAll('[role="tabpanel"]').length > 1) pane.dataset.overlap = "true";
      });
      watch.observe(pane, { childList: true, subtree: true });
    });
    await overview.press("ArrowRight");
    await expect(findings).toBeFocused();
    await findings.press("Enter");
    await expect(findings).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("[data-active-report-panel]")).toHaveCount(1);

    const cards = page.locator("[data-finding-id]");
    const guidance = finding(page, "Ask how guest limits are applied");
    await expect(guidance).toContainText("No verified passage linked.");
    await expect(guidance.getByRole("button", { name: /View in lease/i })).toHaveCount(0);
    await page.getByRole("button", { name: /^Money\b/i }).click();
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText("$1,250");
    await page.getByRole("button", { name: /^Deadlines\b/i }).click();
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText("30 days");
    await page.getByRole("button", { name: /^Missing or unclear/i }).click();
    await expect(page.getByRole("tabpanel")).toContainText("The guest policy is not clearly stated.");
    const filter = page.getByRole("button", { name: /^Responsibilities\b/i });
    await filter.click();
    await expect(finding(page, "Maintenance reporting duty")).toBeVisible();

    await questions.click();
    const question = page.getByRole("checkbox", { name: /How should maintenance requests be submitted/ });
    await question.check();
    await expect(guidance).toHaveCount(0);
    await questions.press("ArrowLeft");
    await expect(findings).toBeFocused();
    await findings.press("Enter");
    await expect(filter).toHaveAttribute("aria-pressed", "true");
    await questions.click();
    await expect(question).toBeChecked();

    await expect(page.locator("[data-analysis-scroll]")).not.toHaveAttribute("data-overlap", "true");
    const reset = page.getByRole("button", { name: /New review/i });
    page.once("dialog", (dialog) => dialog.dismiss());
    await reset.click();
    await expect(question).toBeChecked();
    page.once("dialog", (dialog) => dialog.accept());
    await reset.click();
    await expect(page.getByLabel("Rental property state")).toHaveValue("");
    await expect(page.getByRole("heading", { name: "Your lease review" })).toHaveCount(0);
    expect(requests).toBe(1);
  });

  test("copies an individual question and the checklist and returns focus from Export", async ({ page }) => {
    await page.addInitScript(() => {
      let copied = "";
      Object.defineProperty(navigator, "clipboard", { value: {
        writeText: async (text: string) => { copied = text; },
        readText: async () => copied,
      } });
    });
    await openCompletedReview(page);
    await page.getByRole("tab", { name: /Questions/i }).click();
    const [first, second] = analysisResponse().report.questionsToAsk;
    await page.getByRole("button", { name: "Copy question 1", exact: true }).click();
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    await expect.poll(clipboard).toBe(first);
    await page.getByRole("checkbox", { name: first }).check();
    await page.getByRole("button", { name: "Copy checklist" }).click();
    await expect.poll(clipboard).toContain("[ ] " + second);
    expect(await clipboard()).toContain("[x] " + first);

    const trigger = page.getByRole("button", { name: "Export" });
    await trigger.press("Enter");
    const report = page.getByRole("menuitem", { name: "Download full report" });
    await expect(report).toBeFocused();
    await report.press("ArrowDown");
    await expect(page.getByRole("menuitem", { name: "Download question checklist" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  test("offers selected plain text when the clipboard is blocked", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: {
        writeText: async () => { throw new DOMException("Denied", "NotAllowedError"); },
      } });
    });
    await openCompletedReview(page);
    await page.getByRole("tab", { name: /Questions/i }).click();
    await page.getByRole("button", { name: "Copy checklist" }).click();
    const fallback = page.getByRole("textbox", { name: /Select and copy/i });
    await expect(fallback).toBeFocused();
    await expect(fallback).toHaveJSProperty("readOnly", true);
    const text = await fallback.inputValue();
    for (const question of analysisResponse().report.questionsToAsk) expect(text).toContain(question);
    await expect(fallback).toHaveJSProperty("selectionStart", 0);
    await expect(fallback).toHaveJSProperty("selectionEnd", text.length);
  });

  test("keeps mobile details in place and restores the trigger from the source sheet", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openCompletedReview(page);
    const fullText = page.getByRole("button", { name: "View lease text" });
    await fullText.click();
    await expect(page.getByRole("region", { name: "Extracted lease text" })).toBeFocused();
    await expect(page.locator("mark[data-bys-quote-highlight]")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(fullText).toBeFocused();
    await showFindings(page);
    const card = finding(page, "Maintenance reporting duty");
    const details = card.locator("summary").filter({ hasText: /Details/i });
    await details.scrollIntoViewIfNeeded();
    const documentYBefore = await page.evaluate(() => window.scrollY);
    await details.click();
    await expect(card.locator("q").first()).toHaveText(MAINTENANCE_QUOTE);
    expect(await page.evaluate(() => window.scrollY)).toBe(documentYBefore);
    await expect(page.locator("[data-lease-text-viewer]")).not.toBeVisible();
    await page.getByRole("tab", { name: /Overview/i }).click();
    await showFindings(page);
    await expect(card.locator("q").first()).toBeVisible();

    const source = card.getByRole("button", { name: /View in lease/i });
    await source.click();
    const dialog = page.getByRole("dialog", { name: "Lease source" });
    await expect(dialog).toBeVisible();
    await expectPassage(page, MAINTENANCE_QUOTE);
    await expect(dialog.locator("mark")).toBeFocused();
    await expect(dialog.getByRole("status")).toHaveText("Evidence highlighted on page 1.");
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(source).toBeFocused();
    await expect(source).toBeInViewport();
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
    await card.locator("summary").filter({ hasText: /Details/i }).click();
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
    const source = finding(page, title).getByRole("button", { name: /View in lease/i });
    await source.evaluate(el => el.scrollIntoView({ block: "center" }));
    const top = await page.evaluate(() => window.scrollY);
    expect(top).toBeGreaterThan(10_000);
    await source.click();
    await expectPassage(page, MAINTENANCE_QUOTE);
    await expect(page.locator('[data-page-number="2"] mark')).toBeFocused();
    await expect(page.locator('[data-page-number="1"] mark')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.keyboard.press("Escape");
    await expect(source).toBeFocused();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(top);

    // Even visually hidden labels in a long feed must scroll inside the analysis pane.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator("[data-workspace-layout]")).toHaveAttribute("data-workspace-layout", "split");
    await source.evaluate(el => el.scrollIntoView({ block: "center" }));
    await expect(source).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(900);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("keeps lease facts alongside priority interpretations and verifies every passage", async ({ page }) => {
    await page.route("**/api/analyze", (route) => route.fulfill({ json: interpretedResponse() }));
    await page.setViewportSize({ width: 390, height: 844 });
    await openCompletedReview(page);
    const overview = page.getByRole("tabpanel");
    await expect(overview.getByRole("heading", { name: "Key lease facts" })).toBeVisible();
    await expect(overview).toContainText("$1,250");
    await expect(overview).toContainText("30 days");
    await expect(overview.getByRole("article").first()).toContainText("Written notices");
    await page.getByRole("button", { name: /Explore all findings/i }).click();
    await expect(finding(page, "Rent due")).toHaveCount(1);
    await page.getByRole("button", { name: /^Other\b/ }).click();
    const card = finding(page, "Written notices");
    await expect(card).toHaveCount(1);
    const source = card.getByRole("button", { name: /View in lease/i });
    await source.click();
    await expectPassage(page, MAINTENANCE_QUOTE);
    await page.getByRole("button", { name: "Next passage" }).click();
    await expectPassage(page, NOTICE_QUOTE);
    await page.getByRole("button", { name: "Previous passage" }).click();
    await expectPassage(page, MAINTENANCE_QUOTE);
    await page.getByRole("button", { name: /Back to finding/i }).click();
    await expect(source).toBeFocused();
    await page.getByRole("tab", { name: /Questions/i }).click();
    const question = page.getByRole("checkbox", { name: "Which address should I use?" });
    await expect(question).toHaveCount(1);
    await question.check();
    const questionSource = page.getByRole("button", { name: "View in lease: Question 1", exact: true });
    await questionSource.click();
    await expectPassage(page, MAINTENANCE_QUOTE);
    await page.keyboard.press("Escape");
    await expect(questionSource).toBeFocused();
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
    await page.getByRole("button", { name: "Export" }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("menuitem", { name: "Download question checklist" }).click(),
    ]);
    const checklist = await readFile(await download.path(), "utf8");
    expect(checklist).toContain("[x] Which address should I use?");
    expect(checklist).toContain("[ ] How should maintenance requests be submitted?");
    expect(checklist).toContain("Page 1 — " + MAINTENANCE_QUOTE);
    expect(checklist).toContain("Page 1 — " + NOTICE_QUOTE);
  });

  test("warns about partial interpretations without losing deterministic facts", async ({ page }) => {
    await page.route("**/api/analyze", (route) => route.fulfill({ json: interpretedResponse(true) }));
    await openCompletedReview(page);
    await expect(page.getByText(/Partial AI review\./i)).toBeVisible();
    await expect(page.getByText(/2 of 3 text passages reviewed/i)).toBeVisible();
    await expect(page.getByRole("tabpanel")).toContainText("$1,250");
    await expect(page.getByRole("tabpanel")).toContainText("Written notices");
  });

  test("keeps unverified citations out of priority concerns and source controls", async ({ page }) => {
    const response = analysisResponse();
    response.evidenceIndex["page-1-maintenance"] = evidence(NOTICE_QUOTE, "page-1-maintenance");
    await page.route("**/api/analyze", (route) => route.fulfill({ json: response }));
    await openCompletedReview(page);
    await expect(page.getByRole("tabpanel")).not.toContainText("Maintenance reporting duty");
    await showFindings(page);
    const card = finding(page, "Maintenance reporting duty");
    await expect(card).toContainText("Source unavailable");
    await expect(card.getByRole("button", { name: /View in lease/i })).toHaveCount(0);
    await expect(card.locator("q")).toHaveCount(0);
  });

  test("reflows for phones, tablets and short screens and fills the available desktop height", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openCompletedReview(page);
    const workspace = page.locator("[data-workspace-layout]");
    const viewer = page.locator("[data-lease-text-viewer]");
    for (const [width, height] of [
      [320, 660], [390, 844], [640, 900], [820, 1180], [1023, 800], [1024, 800],
      [1280, 400], [1280, 800], [1440, 900],
    ]) {
      await page.setViewportSize({ width, height });
      if (width <= 820 || height <= 400) {
        await expect(workspace).toHaveAttribute("data-workspace-layout", "single");
        await expect(page.getByRole("button", { name: "View lease text" })).toBeVisible();
        await expect(viewer).not.toBeVisible();
      } else if (width >= 1280) {
        await expect(workspace).toHaveAttribute("data-workspace-layout", "split");
        const analysis = await page.locator("[data-analysis-scroll]").boundingBox();
        const source = await viewer.boundingBox();
        expect(analysis!.width).toBeGreaterThanOrEqual(420);
        expect(source!.x).toBeGreaterThanOrEqual(analysis!.x + analysis!.width - 1);
        expect(analysis!.width / (analysis!.width + source!.width)).toBeCloseTo(0.6, 1);
        expect(source!.y + source!.height).toBeGreaterThanOrEqual(height - 60);
        expect(source!.y + source!.height).toBeLessThanOrEqual(height + 1);
      }
      await expect(page.getByRole("tab")).toHaveCount(4);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
        .toBeLessThanOrEqual(0);
    }

    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await expect(workspace).toHaveAttribute("data-workspace-layout", "single");
    await expect(page.getByRole("heading", { name: "Key lease facts" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test("resizes the desktop panes and restores analysis scroll without moving the page", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 800 });
    await openCompletedReview(page);
    const separator = page.getByRole("separator", { name: "Resize review panes" });
    await expect(separator).toBeVisible();
    const pane = page.locator("[data-analysis-scroll]");
    const width = () => pane.evaluate((el) => el.clientWidth);
    const initial = await width();
    await separator.press("ArrowRight");
    await expect.poll(width).toBeGreaterThan(initial);
    await separator.press("ArrowLeft");
    await expect.poll(width).toBe(initial);
    await separator.press("Home");
    await expect(separator).toHaveAttribute("aria-valuenow", (await separator.getAttribute("aria-valuemin"))!);
    await separator.press("End");
    await expect(separator).toHaveAttribute("aria-valuenow", (await separator.getAttribute("aria-valuemax"))!);
    const box = (await separator.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x / 2, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
    await expect.poll(width).toBeLessThan(initial - 40);

    const fact = page.getByRole("button", { name: /Monthly rent, \$1,250\. View in lease/ });
    await fact.press("Enter");
    await expectPassage(page, RENT_QUOTE);
    await expect(page.locator("mark[data-bys-quote-highlight]")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(fact).toBeFocused();
    await showFindings(page);
    await pane.evaluate((el) => { el.scrollTop = 150; });
    const saved = await pane.evaluate((el) => el.scrollTop);
    expect(saved).toBeGreaterThan(0);
    await page.getByRole("tab", { name: /Questions/i }).click();
    await showFindings(page);
    await expect.poll(() => pane.evaluate((el) => el.scrollTop)).toBe(saved);
    const source = finding(page, "Maintenance reporting duty").getByRole("button", { name: /View in lease/i });
    await source.scrollIntoViewIfNeeded();
    const before = await pane.evaluate((el) => el.scrollTop);
    await source.click();
    await expectPassage(page, MAINTENANCE_QUOTE);
    await expect(page.locator("mark[data-bys-quote-highlight]")).toBeFocused();
    expect(await pane.evaluate((el) => el.scrollTop)).toBe(before);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.getByRole("button", { name: /Back to finding/i }).click();
    await expect(source).toBeFocused();
  });

  test("refocuses the same desktop citation after returning and scrolling the source away", async ({ page }) => {
    const text = SOURCE_TEXT + "\nShared spaces are included in the lease.".repeat(100);
    const response = analysisResponse();
    response.extractedPages[0].text = text;
    response.document.extraction.totalChars = text.length;
    await page.route("**/api/analyze", (route) => route.fulfill({ json: response }));
    await page.setViewportSize({ width: 1280, height: 800 });
    await openCompletedReview(page, text);
    await showFindings(page);
    const trigger = finding(page, "Maintenance reporting duty").getByRole("button", { name: /View in lease/i });
    const viewer = page.getByRole("region", { name: "Extracted lease text" });
    const mark = viewer.locator("mark[data-bys-quote-highlight]");
    await trigger.press("Enter");
    await expectPassage(page, MAINTENANCE_QUOTE);
    await expect(mark).toBeFocused();
    await page.getByRole("button", { name: "Back to finding" }).click();
    await expect(trigger).toBeFocused();

    await viewer.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect(mark).not.toBeInViewport();
    await page.keyboard.press("Enter");
    await expectPassage(page, MAINTENANCE_QUOTE);
    await expect(mark).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  });

  test("transfers reading position and active evidence between split and phone layouts", async ({ page }) => {
    const desktop = { width: 1280, height: 800 };
    await page.setViewportSize(desktop);
    await openCompletedReview(page);
    await showFindings(page);
    const pane = page.locator("[data-analysis-scroll]");
    const layout = page.locator("[data-workspace-layout]");
    const tab = page.getByRole("tab", { name: /Lease Findings/i });
    const trigger = finding(page, "Maintenance reporting duty").getByRole("button", { name: /View in lease/i });
    await pane.evaluate((el) => new Promise<void>((resolve) => {
      el.addEventListener("scroll", () => resolve(), { once: true });
      el.scrollTop = 200;
    }));
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(layout).toHaveAttribute("data-workspace-layout", "single");
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(200);
    await expect(tab).toBeInViewport();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await trigger.scrollIntoViewIfNeeded();
    await trigger.press("Enter");
    const sheet = page.getByRole("dialog", { name: "Lease source" });
    await expect(sheet).toBeVisible();
    await expectPassage(page, MAINTENANCE_QUOTE);
    await expect(sheet.locator("mark")).toBeFocused();

    await page.setViewportSize(desktop);
    await expect(layout).toHaveAttribute("data-workspace-layout", "split");
    await expect(sheet).toHaveCount(0);
    await expectPassage(page, MAINTENANCE_QUOTE);
    await expect(page.locator("mark[data-bys-quote-highlight]")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(trigger).toBeInViewport();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    expect(await pane.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("cancellation is silent, preserves intake, and ignores the stale response", async ({ page }) => {
    await page.unroute("**/api/analyze", fulfillAnalysis);
    await page.route("**/api/analyze", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      await fulfillAnalysis(route);
    });

    await enterPastedLease(page);
    await page.getByRole("button", { name: "Continue to analysis" }).click();
    await page.getByRole("button", { name: "Cancel analysis" }).click();

    const continueButton = page.getByRole("button", { name: "Continue to analysis" });
    await expect(continueButton).toBeFocused();
    await expect(page.getByText("Analysis canceled. Your lease is still ready to review.")).toBeVisible();
    await expect(page.getByLabel(/I confirm this is a residential lease for a property in Texas/i)).toBeChecked();
    await page.waitForTimeout(1_200);
    await expect(page.getByRole("heading", { name: "Confirm your lease" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your lease review" })).toHaveCount(0);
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
    await page.getByRole("button", { name: "Continue to analysis" }).click();
    const errorHeading = page.getByRole("heading", { name: "We couldn't finish analysis" });
    await expect(errorHeading).toBeFocused();
    await expect(page.getByText("No extractable text was found in this PDF.")).toBeVisible();
    await expect(page.getByLabel(/I confirm this is a residential lease for a property in Texas/i)).toBeChecked();
    await expectNoA11yViolations(page);

    await page.getByRole("button", { name: "Try again" }).click();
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
    await page.getByRole("button", { name: "Continue to analysis" }).click();
    await expect(page.getByRole("button", { name: "Cancel analysis" })).toBeVisible();
    await page.clock.fastForward(56_000);

    await expect(page.getByRole("heading", { name: "We couldn't finish analysis" })).toBeFocused();
    await expect(page.getByText(/Analysis took too long to finish/i)).toBeVisible();
    releaseResponse();
  });

  test("has no automatic accessibility violations across critical states", async ({ page }) => {
    await page.unroute("**/api/analyze", fulfillAnalysis);
    let releaseResponse = () => {};
    const responseGate = new Promise<void>((resolve) => {
      releaseResponse = resolve;
    });
    await page.route("**/api/analyze", async (route) => {
      await responseGate;
      await fulfillAnalysis(route);
    });

    await page.goto("/");
    await expectNoA11yViolations(page);
    await page.getByLabel("Rental property state").selectOption("TX");
    await page.getByRole("tab", { name: "Paste Text" }).click();
    await page.getByLabel("Lease text to analyze").fill(SOURCE_TEXT);
    await page.getByRole("button", { name: "Use pasted text" }).click();
    await expectNoA11yViolations(page);
    await page.getByLabel(/I confirm this is a residential lease for a property in Texas/i).check();
    await expectNoA11yViolations(page);

    await page.getByRole("button", { name: "Continue to analysis" }).click();
    await expect(page.getByRole("button", { name: "Cancel analysis" })).toBeVisible();
    await expectNoA11yViolations(page);
    releaseResponse();
    await expect(page.getByRole("heading", { name: "Your lease review" })).toBeVisible({ timeout: RESULT_READY_TIMEOUT_MS });
    await expectNoA11yViolations(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await showFindings(page);
    await expectNoA11yViolations(page);
    await finding(page, "Maintenance reporting duty").getByRole("button", { name: /View in lease/i }).click();
    await expectPassage(page, MAINTENANCE_QUOTE);
    await expectNoA11yViolations(page);
  });

  test("checks accessibility in the checklist, state coverage and open export menu", async ({ page }) => {
    await openCompletedReview(page);
    await page.getByRole("tab", { name: /Questions/ }).click();
    await page.getByRole("checkbox").first().check();
    await expectNoA11yViolations(page);
    await page.getByRole("tab", { name: "Renter Protections" }).click();
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: "Export" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("reduced motion removes interpolated progress and quote flashes", async ({ page }) => {
    await page.unroute("**/api/analyze", fulfillAnalysis);
    let releaseResponse = () => {};
    const responseGate = new Promise<void>((resolve) => {
      releaseResponse = resolve;
    });
    await page.route("**/api/analyze", async (route) => {
      await responseGate;
      await fulfillAnalysis(route);
    });
    await page.emulateMedia({ reducedMotion: "reduce" });

    await enterPastedLease(page);
    await page.getByRole("button", { name: "Continue to analysis" }).click();
    await expect(page.getByRole("button", { name: "Cancel analysis" })).toBeVisible();
    await expect(page.getByText(/^\d+%$/)).toHaveCount(0);
    expect(
      await page.locator(".animate-ping").first().evaluate((element) => getComputedStyle(element).animationName),
    ).toBe("none");

    releaseResponse();
    await expect(page.getByRole("heading", { name: "Your lease review" })).toBeVisible({ timeout: RESULT_READY_TIMEOUT_MS });
    await page.setViewportSize({ width: 390, height: 844 });
    await showFindings(page);
    await finding(page, "Maintenance reporting duty").getByRole("button", { name: /View in lease/i }).click();
    expect(
      await page
        .locator("mark[data-bys-quote-highlight]")
        .first()
        .evaluate((element) => getComputedStyle(element).animationName),
    ).toBe("none");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");
  });

  test("critical result controls meet the 44px product target", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openCompletedReview(page);

    const controls = page.locator("[aria-labelledby='completed-review-heading']")
      .locator("button:visible, select:visible, summary:visible");
    for (const name of [/Overview/i, /Lease Findings/i, /Questions/i, /Renter Protections/i]) {
      await page.getByRole("tab", { name }).click();
      expect(await controls.count()).toBeGreaterThan(0);
      const shortControls = await controls.evaluateAll((elements) => elements
        .map((control) => {
          const rect = control.getBoundingClientRect();
          return { label: control.textContent?.trim() || control.getAttribute("aria-label"), width: rect.width, height: rect.height };
        })
        .filter((control) => control.width < 44 || control.height < 44));
      expect(shortControls).toEqual([]);
    }
  });
});
