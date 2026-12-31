import { expect } from "@playwright/test";
import { chromium } from "playwright";
import fs from "fs";
import path from "path";

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
const OUT = path.resolve(
  process.env.QA_OUTPUT_DIR ?? path.join(process.cwd(), "test-results", "browser-qa", "phase1"),
);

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
];

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const capture = async (name, fullPage = true) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(OUT, name + ".png"), fullPage, animations: "disabled" });
  };
  for (const [name, width, height] of [["desktop", 1366, 850], ["mobile", 375, 812], ["tablet", 768, 1024]]) {
    await page.setViewportSize({ width, height });
    await page.goto(BASE);
    await expect(page.getByRole("button", { name: "Review a lease", exact: true })).toBeInViewport();
    await expect(page.getByRole("button", { name: "BeforeYouSign" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "FAQ" })).toBeVisible();
    await capture("landing-" + name);
    await page.getByRole("button", { name: "Preview a report" }).click();
    await expect(page.getByRole("heading", { name: "Your lease review" })).toBeFocused();
    await expect(page.getByRole("tablist")).toHaveCount(0);
    await expect(page.locator("#costs")).toContainText("$1,250");
    await expect(page.locator("#costs")).toContainText("60 days");
    await expect(page.locator("#ask")).toContainText("Can my partner stay for a week?");
    const body = await page.locator("body").innerText();
    for (const re of BANNED) expect(body).not.toMatch(re);
    await capture("review-" + name);
    const source = page.getByRole("button", { name: /View in lease: Monthly rent,/ }).first();
    await source.click();
    await expect(page.locator("mark[data-bys-quote-highlight]")).toBeInViewport();
    await capture("passage-" + name, false);
    await page.getByRole("button", { name: "Back to finding" }).click();
    await expect(source).toBeFocused();
    await page.getByRole("button", { name: "New review" }).click();
  }
  await page.getByRole("tab", { name: "Paste Text" }).click();
  await page.getByLabel("Paste your lease").fill("Rent is $900 per month.");
  await page.getByRole("button", { name: "Use pasted text" }).click();
  await expect(page.getByRole("button", { name: "Review my lease" })).toBeEnabled();
  await capture("paste-intake");
  await page.getByRole("button", { name: "Edit lease text" }).click();
  await page.getByRole("tab", { name: "Upload PDF" }).click();
  await page.locator('input[type="file"]').setInputFiles(path.join(process.cwd(), "public", "samples", "lease-standard.pdf"));
  await expect(page.getByRole("checkbox", { name: "This rental property is in Texas" })).toBeVisible();
  await capture("pdf-intake");
} finally {
  await browser.close();
}
