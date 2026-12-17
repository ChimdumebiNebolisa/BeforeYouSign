import { chromium, devices } from "playwright";
import fs from "fs";
import path from "path";

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
const OUT = path.resolve(
  process.env.QA_OUTPUT_DIR ?? path.join(process.cwd(), "test-results", "browser-qa", "phase2"),
);
const LEASE = fs.readFileSync(new URL("../tests/fixtures/texas-deposit-smoke.txt", import.meta.url), "utf8");

const findings = [];
function note(label, ok, detail = "") {
  findings.push({ label, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}: ${label}${detail ? ` — ${detail}` : ""}`);
}

async function runLeaseToReport(page) {
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.getByRole("tab", { name: "Paste Text" }).click();
  await page.getByLabel("Lease text to analyze").fill(LEASE);
  await page.getByRole("button", { name: "Use pasted text" }).click();
  await page.getByLabel("Rental property state").selectOption("TX");
  await page.getByLabel(/I confirm this is a residential lease for a property in Texas/i).check();
  await page.getByRole("button", { name: /Continue to analysis/i }).click();
  await page.getByText("Local landlord-tenant law was not checked").waitFor({ state: "visible", timeout: 180000 });
}

async function goToReportSection(page, sectionId, label) {
  await page.getByRole("tab", { name: new RegExp(label, "i") }).click();
  const reportSection = page.locator(`[data-active-report-panel='${sectionId}']`);
  await reportSection.waitFor({ state: "visible", timeout: 10000 });
  return reportSection;
}

async function goToTexasSection(page) {
  return goToReportSection(page, "protections", "Renter Protections");
}

async function testTexasEvidenceHighlight(page) {
  const reportSection = await goToTexasSection(page);
  const evidence = reportSection.getByRole("button", { name: "View security deposits in lease" });
  const excerpt = await reportSection.locator("q").first().innerText({ timeout: 8000 });
  await evidence.click({ timeout: 8000 });
  const highlight = page.locator("mark").filter({ hasText: excerpt });
  await highlight.waitFor({ state: "visible", timeout: 8000 });
  note("Texas card highlights the exact lease excerpt", (await highlight.innerText()) === excerpt);
  await page.screenshot({ path: path.join(OUT, "02-texas-evidence.png"), fullPage: true });
  await page.getByRole("button", { name: /Back to finding/i }).click();
  await evidence.and(page.locator(":focus")).waitFor({ timeout: 3000 });
  note("Returning from evidence restores focus", await evidence.evaluate((button) => button === document.activeElement));
}

async function run() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await runLeaseToReport(page);

  const reportSection = await goToTexasSection(page);
  const body = await reportSection.innerText();

  note("Texas renter check section visible", await reportSection.isVisible());
  note("Security deposit mismatch is labeled", await reportSection.getByRole("heading", {
    name: /Security deposits.*Potential mismatch/,
  }).isVisible());
  note("The refund condition is explained", /30-day period after surrender/.test(body) && /written forwarding address/.test(body));
  const source = reportSection.getByRole("link", { name: /Texas Property Code § 92\.103/ });
  note("Source links to the cited statute", (await source.getAttribute("href")) === "https://tcss.legis.texas.gov/docs/PR/htm/PR.92.htm#92.103");
  await reportSection.getByText("State-law coverage and limits", { exact: true }).click();
  note(
    "Statewide coverage scope is visible",
    await reportSection.getByText("This review covers selected statewide rules for residential leases. Local rules may apply.").isVisible(),
  );
  await page.getByRole("button", { name: "Export" }).click();
  const checklist = page.getByRole("menuitem", { name: "Download question checklist" });
  await checklist.waitFor({ state: "visible" });
  note("Checklist download in Export", await checklist.isVisible());
  await page.keyboard.press("Escape");

  await goToReportSection(page, "overview", "Overview");
  const summaryBody = await page.locator("body").innerText();
  note("Review priority still present", /Review priority/i.test(summaryBody));
  note("Lease Findings tab is visible", await page.getByRole("tab", { name: /Lease Findings/i }).isVisible());
  note("No numeric score", !/\(score\s|\bscore\s*:\s*\d/i.test(summaryBody));

  const banned = /risk score|red flag|\billegal\b|legal compliance|AI lawyer|hidden traps|High Risk|Texas law requires|enforceable/i;
  note("No banned wording", !banned.test(body + summaryBody));

  await goToTexasSection(page);
  await page.screenshot({ path: path.join(OUT, "01-texas-renter-check.png"), fullPage: true });

  await testTexasEvidenceHighlight(page);

  await goToReportSection(page, "overview", "Overview");
  await page.getByText("How this was analyzed").click();
  note("Technical details opens", await page.getByText("Pattern scan (informational)").isVisible());

  await browser.close();

  const mobileBrowser = await chromium.launch({ headless: true });
  const mpage = await mobileBrowser.newPage({ ...devices["iPhone 13"] });
  await runLeaseToReport(mpage);
  const mobileSection = await goToTexasSection(mpage);
  await mpage.screenshot({ path: path.join(OUT, "03-mobile-texas.png"), fullPage: true });
  note("Mobile Texas section", await mobileSection.isVisible());
  await mobileBrowser.close();

  const failed = findings.filter((f) => !f.ok);
  fs.writeFileSync(path.join(OUT, "qa-results.json"), JSON.stringify({ findings }, null, 2));
  console.log(`\nPhase 2 QA: ${findings.length - failed.length}/${findings.length} passed`);
  if (failed.length) process.exit(1);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
