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
    const title = "A starting point. Not a legal opinion.";
    await expect(footer.getByRole("heading", { name: title })).toBeVisible();
    await expect(footer).toContainText("BeforeYouSign does not recommend whether to sign");
    await expect(page.getByRole("heading", { name: title })).toHaveCount(1);
    await expect(page.getByRole("main")).not.toContainText("BeforeYouSign does not recommend whether to sign");
  });

  test("shows the primary review action above the fold and keeps paste keyboard accessible", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("before you sign.");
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
    await expect(page.getByRole("button", { name: "Review my lease" })).toBeDisabled();
    await page.getByLabel("Rental property state").selectOption("WA");
    await expect(page.getByRole("button", { name: "Review my lease" })).toBeEnabled();
    await page.getByRole("button", { name: "Edit lease text" }).click();
    await expect(text).toHaveValue("Tenant pays $850 each month.");
  });

  test("shows the selected state's exact excerpt and source in the report and both exports", async ({ page }) => {
    await page.setViewportSize({ width: 690, height: 900 });
    await page.goto("/");
    await page.getByRole("tab", { name: "Paste Text" }).click();
    const clause = "The security deposit will be returned within 45 calendar days after the tenant vacates the premises.";
    await page.getByLabel("Paste your lease").fill(`Residential lease. The tenant pays monthly rent of $1,000. ${clause}`);
    await page.getByRole("button", { name: "Use pasted text" }).click();
    await page.getByLabel("Rental property state").selectOption("CA");
    await page.getByRole("button", { name: "Review my lease" }).click();
    await expect(page.getByRole("heading", { name: "Security deposits" })).toBeVisible({ timeout: 25000 });
    await page.getByText("Lease wording and sources").first().click();
    await expect(page.getByText(clause, { exact: true })).toBeVisible();
    const source = page.getByRole("link", { name: /California Civil Code § 1950\.5/ }).first();
    await expect(source).toHaveAttribute("href", /leginfo\.legislature\.ca\.gov/);
    for (const name of ["Download full report", "Download question checklist"]) {
      await page.getByRole("button", { name: "Export" }).click();
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("menuitem", { name }).click(),
      ]);
      const markdown = await readFile((await download.path())!, "utf8");
      expect(markdown).toContain("May conflict with law");
      expect(markdown).toContain("sectionNum=1950.5");
      expect(markdown).toContain("45 calendar days");
    }
  });

  test("opens the example immediately without an analysis request or a state prompt", async ({ page }) => {
    let requests = 0;
    page.on("request", r => { if (r.url().endsWith("/api/analyze")) requests++; });
    await page.goto("/");
    await page.getByRole("button", { name: "Run sample lease" }).click();
    await expect(page.getByRole("heading", { name: "Your lease review" })).toBeFocused();
    await expect(page.getByText(/pay back all/)).toBeVisible();
    await expect(page.locator("#costs")).toContainText("$1,250");
    await expect(page.locator("#dates")).toContainText("60 days");
    await expect(page.getByRole("button", { name: "Copy message" })).toBeVisible();
    expect(requests).toBe(0);
    await page.getByRole("button", { name: "New review" }).click();
    await expect(page.getByRole("button", { name: /Choose PDF/ })).toBeVisible();
  });
});
