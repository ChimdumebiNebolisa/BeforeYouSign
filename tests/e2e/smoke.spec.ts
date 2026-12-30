import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test.describe("landing smoke", () => {
  test("does not expose the removed model retry endpoint", async ({ request }) => {
    const response = await request.post("/api/analyze/retry-model", {
      data: { documentId: "removed" },
    });

    expect(response.status()).toBe(404);
  });

  test("keeps the legal disclaimer in the footer only", async ({ page }) => {
    await page.goto("/");
    const footer = page.getByRole("contentinfo");
    const title = "About this review";
    await expect(footer.getByRole("heading", { name: title })).toBeVisible();
    await expect(footer).toContainText("We can’t tell you whether to sign");
    await expect(page.getByRole("heading", { name: title })).toHaveCount(1);
    await expect(page.getByRole("main")).not.toContainText("We can’t tell you whether to sign");
  });

  test("shows the primary review action above the fold and keeps paste keyboard accessible", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Upload your lease. We'll read it for you and explain what you're getting into.");
    const review = page.getByRole("button", { name: "Review a lease", exact: true });
    await expect(review).toBeInViewport();
    await review.press("Enter");
    const upload = page.getByRole("tab", { name: "Upload PDF" });
    await expect(upload).toBeFocused();
    await upload.press("ArrowRight");
    const paste = page.getByRole("tab", { name: "Paste Text" });
    await expect(paste).toBeFocused();
    await paste.press("Enter");
    const text = page.getByLabel("Paste your lease");
    const submit = page.getByRole("button", { name: "Use pasted text" });
    await expect(submit).toBeDisabled();
    await text.fill("Tenant pays $850 each month.");
    await submit.press("Enter");
    await expect(page.getByRole("checkbox", { name: "This rental property is in Texas" })).not.toBeChecked();
    await expect(page.getByRole("button", { name: "Review my lease" })).toBeEnabled();
    await page.getByRole("button", { name: "Edit lease text" }).click();
    await expect(text).toHaveValue("Tenant pays $850 each month.");
  });

  test("reviews without a location and skips state law in the report and download", async ({ page }) => {
    await page.setViewportSize({ width: 690, height: 900 });
    await page.goto("/");
    await page.getByRole("tab", { name: "Paste Text" }).click();
    const clause = "The security deposit will be returned within 45 calendar days after the tenant vacates the premises.";
    await page.getByLabel("Paste your lease").fill(`Residential lease. The tenant pays monthly rent of $1,000. ${clause}`);
    await page.getByRole("button", { name: "Use pasted text" }).click();
    await expect(page.getByRole("checkbox", { name: "This rental property is in Texas" })).not.toBeChecked();
    await page.getByRole("button", { name: "Review my lease" }).click();
    await expect(page.getByText(/We didn’t check state laws/)).toBeVisible({ timeout: 25000 });
    await expect(page.getByText("May conflict with law")).toHaveCount(0);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download full report" }).click(),
    ]);
    const markdown = await readFile((await download.path())!, "utf8");
    expect(markdown).toContain("We didn’t check state laws");
    expect(markdown).not.toContain("## Questions to ask");
    expect(markdown).not.toContain("Texas Property Code");
  });

  test("opens the example immediately without an analysis request or a state prompt", async ({ page }) => {
    let requests = 0;
    page.on("request", r => { if (r.url().endsWith("/api/analyze")) requests++; });
    await page.goto("/");
    await page.getByRole("button", { name: "Try a sample" }).click();
    await expect(page.getByRole("heading", { name: "Your lease review" })).toBeFocused();
    await expect(page.locator("#concerns").getByText(/pay back all/)).toBeVisible();
    await expect(page.locator("#costs")).toContainText("$1,250");
    const rows = page.locator("#costs dl > div");
    await expect(rows.filter({ hasText: "Lease start" })).toContainText("July 1, 2027");
    await expect(rows.filter({ hasText: "Lease end" })).toContainText("June 30, 2028");
    await expect(page.locator("#costs")).toContainText("60 days");
    await expect(page.locator("header")).not.toContainText("AI-assisted");
    await expect(page.getByRole("heading", { name: "Ask about your lease" })).toBeVisible();
    expect(requests).toBe(0);
    await page.getByRole("button", { name: "New review" }).click();
    await expect(page.getByRole("button", { name: /Choose PDF/ })).toBeVisible();
  });
});
