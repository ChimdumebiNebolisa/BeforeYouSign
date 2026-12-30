import { chromium } from "playwright";

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

const BANNED = [
  /\brisk score\b/i,
  /\bred flag\b/i,
  /\bcritical\b/i,
  /\billegal\b/i,
  /\bvalid\b/i,
  /\benforceable\b/i,
  /\bunenforceable\b/i,
  /\bunsafe\b/i,
  /\blegal compliance\b/i,
  /\bAI lawyer\b/i,
  /\bshould sign\b/i,
  /\bshould not sign\b/i,
  /\bhidden traps\b/i,
  /\brisky\b/i,
  /\bHigh Risk\b/i,
  /\bTexas law requires\b/i,
  /\bincorrectly states\b/i,
  /\bAnalyse My Contract\b/i,
  /\$9\.99/,
  /\bcoming next\b/i,
];

const findings = [];
function note(label, ok, detail = "") {
  findings.push({ label, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}: ${label}${detail ? ` — ${detail}` : ""}`);
}

function checkBanned(text, context) {
  const hits = [];
  for (const re of BANNED) {
    if (re.test(text)) {
      if (re.source.includes("valid") && !/\bvalid\b/i.test(text.replace(/\binvalid\w*/gi, ""))) continue;
      hits.push(re.source);
    }
  }
  if (hits.length) note(`No banned wording (${context})`, false, hits.join(", "));
  else note(`No banned wording (${context})`, true);
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await page.goto(BASE, { waitUntil: "networkidle" });
  note("Landing loads", page.url().startsWith(BASE));
  const landingBody = await page.locator("body").innerText();
  note("Upload action is visible", await page.getByRole("button", { name: /Choose PDF/ }).isVisible());
  note("State selector and scanned PDF guidance", /Rental property state/i.test(landingBody) && /scanned/i.test(landingBody));
  checkBanned(landingBody, "landing");
  await page.getByRole("button", { name: "Run sample lease" }).click();
  await page.locator("#review-analysis").waitFor();
  const reportBody = await page.locator("body").innerText();
  note("Report explains the repayment trigger", /pay back all/i.test(reportBody));
  note("Costs, dates and message are present", await page.locator("#costs, #dates, #message").count() === 3);
  await page.getByText("State sources and coverage").click();
  note("Texas renter check in report", await page.getByRole("heading", { name: "Texas renter check" }).isVisible());
  await page.getByRole("button", { name: "Export" }).click();
  const checklist = page.getByRole("menuitem", { name: "Download question checklist" });
  await checklist.waitFor({ state: "visible" });
  note("Checklist download in Export", await checklist.isVisible());
  checkBanned(reportBody, "report");

  await browser.close();

  const failed = findings.filter((f) => !f.ok);
  console.log(`\nSmoke test: ${findings.length - failed.length}/${findings.length} passed`);
  if (failed.length) process.exit(1);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
