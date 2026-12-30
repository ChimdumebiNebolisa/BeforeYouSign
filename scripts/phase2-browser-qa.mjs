import { expect } from "@playwright/test";
import { chromium } from "playwright";
import fs from "fs";
import path from "path";

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
const OUT = path.resolve(
  process.env.QA_OUTPUT_DIR ?? path.join(process.cwd(), "test-results", "browser-qa", "phase2"),
);
const LEASE = fs.readFileSync(new URL("../tests/fixtures/texas-deposit-smoke.txt", import.meta.url), "utf8");

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(BASE);
  await page.getByRole("tab", { name: "Paste Text" }).click();
  await page.getByLabel("Paste your lease").fill(LEASE);
  await page.getByRole("button", { name: "Use pasted text" }).click();
  await page.getByRole("checkbox", { name: "This rental property is in Texas" }).check();
  await page.getByRole("button", { name: "Review my lease" }).click();
  const warning = page.locator("[data-finding]").filter({ hasText: "Security deposits" }).first();
  await expect(warning).toBeVisible({ timeout: 30000 });
  await expect(page.locator("#concerns")).toContainText("May conflict with law");
  await expect(warning).toContainText("30 days");
  await expect(warning).toContainText(/address in writing/i);
  await warning.locator("summary").click();
  await expect(warning.getByRole("link", { name: /92\.103/ })).toHaveAttribute("href", "https://tcss.legis.texas.gov/resources/PR/htm/PR.92.htm#92.103");
  const excerpt = await warning.locator("q").first().innerText();
  expect(LEASE).toContain(excerpt);
  for (const [width, height] of [[1366, 800], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: path.join(OUT, "review-" + width + ".png"), fullPage: true });
    const trigger = warning.getByRole("button", { name: /View in lease/ }).first();
    await trigger.click();
    const mark = page.locator("mark[data-bys-quote-highlight]");
    await expect(mark).toHaveText(excerpt);
    await expect(mark).toBeInViewport();
    await page.screenshot({ path: path.join(OUT, "passage-" + width + ".png"), animations: "disabled" });
    await page.getByRole("button", { name: "Back to finding" }).click();
    await expect(trigger).toBeFocused();
  }
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download full report" }).click(),
  ]);
  const report = fs.readFileSync(await download.path(), "utf8");
  expect(report).toContain("92.103");
  expect(report).toContain(excerpt);
  expect(await page.locator("body").innerText()).not.toMatch(/risk score|red flag|\billegal\b|legal compliance|AI lawyer|hidden traps|High Risk|Texas law requires|enforceable/i);
} finally {
  await browser.close();
}
