import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test.describe("landing smoke", () => {
  test("does not expose the removed model retry endpoint", async ({ request }) => {
    const response = await request.post("/api/analyze/retry-model", {
      data: { documentId: "removed" },
    });

    expect(response.status()).toBe(404);
  });

  test("shows headline and intake options", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Understand your lease before you sign.")).toBeVisible();
    const choosePdf = page.getByRole("button", { name: /choose pdf/i });
    await expect(choosePdf).toBeVisible();
    await choosePdf.focus();
    await expect(choosePdf).toBeFocused();
  });

  test("keeps intake tabs and text controls keyboard accessible", async ({ page }) => {
    await page.goto("/");

    const pasteTab = page.getByRole("tab", { name: "Paste Text" });
    await pasteTab.focus();
    await expect(pasteTab).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(page.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", /lease-intake-tab-paste/);
    await expect(page.getByLabel("Lease text to analyze")).toBeVisible();
  });

  test("requires and reflects the selected rental property state", async ({ page }) => {
    await page.goto("/");

    const stateSelect = page.getByLabel("Rental property state");
    await expect(stateSelect.locator("option:not([disabled])")).toHaveCount(50);
    await expect(stateSelect).toHaveValue("");
    await stateSelect.selectOption("CA");
    await page.getByRole("tab", { name: "Sample" }).click();
    await page.getByRole("button", { name: "Run Sample Lease", exact: true }).click();

    const confirmation = page.getByLabel(/I confirm this is a residential lease for a property in California/i);
    await expect(confirmation).toBeVisible();
    await confirmation.check();
    await page.getByRole("button", { name: /Continue to analysis/i }).click();

    await page.getByRole("tab", { name: /Renter Protections/i }).click();
    await expect(page.getByRole("heading", { name: "California renter check" })).toBeVisible();
    await expect(page.getByText("State-law coverage and limits")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Texas renter check" })).toHaveCount(0);
  });

  test("blocks real lease review until the renter chooses a state", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: "Paste Text" }).click();
    await page.getByLabel("Lease text to analyze").fill("Residential lease. The monthly rent is $1,000. The tenant pays on the first day of the month.");
    await page.getByRole("button", { name: "Use pasted text" }).click();
    await expect(page.getByRole("button", { name: /continue to analysis/i })).toBeDisabled();
    await page.getByLabel("Rental property state").selectOption("WA");
    await page.getByLabel(/I confirm this is a residential lease for a property in Washington/i).check();
    await expect(page.getByRole("button", { name: /continue to analysis/i })).toBeEnabled();
  });

  test("shows the selected state's exact excerpt and source in the report and both exports", async ({ page }) => {
    await page.setViewportSize({ width: 690, height: 900 });
    await page.goto("/");
    await page.getByRole("tab", { name: "Paste Text" }).click();
    const clause = "The security deposit will be returned within 45 calendar days after the tenant vacates the premises.";
    await page.getByLabel("Lease text to analyze").fill(`Residential lease. The tenant pays monthly rent of $1,000. ${clause}`);
    await page.getByRole("button", { name: "Use pasted text" }).click();
    await page.getByLabel("Rental property state").selectOption("CA");
    await page.getByLabel(/I confirm this is a residential lease for a property in California/i).check();
    await page.getByRole("button", { name: "Continue to analysis" }).click();
    await page.getByRole("tab", { name: /Renter Protections/i }).click();
    await expect(page.getByRole("heading", { name: /Security deposits.*Potential mismatch/ })).toBeVisible();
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
      expect(markdown).toContain("Potential mismatch");
      expect(markdown).toContain("sectionNum=1950.5");
      expect(markdown).toContain("45 calendar days");
    }
  });

  test("runs the sample lease through the report workflow", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: "Sample" }).click();
    await page.getByRole("button", { name: "Run Sample Lease", exact: true }).click();

    const continueButton = page.getByRole("button", { name: /Continue to analysis/i });
    await expect(continueButton).toBeVisible();
    await expect(continueButton).toBeDisabled();
    await page.getByLabel(/I confirm this is a residential lease for a property in Texas/i).check();
    await expect(continueButton).toBeEnabled();
    await continueButton.click();

    await expect(page.getByText("Local landlord-tenant law was not checked")).toBeVisible({ timeout: 180_000 });
    await expect(page.getByText("Review priority", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Key lease facts" })).toBeVisible();
    const overview = page.getByRole("tabpanel");
    for (const fact of ["Monthly rent", "$1,425", "Security deposit", "1st day of each month", "August 1, 2026", "July 31, 2027"]) {
      await expect(overview).toContainText(fact);
    }
    await page.getByRole("button", { name: "Export" }).click();
    await expect(page.getByRole("menuitem", { name: "Download question checklist" })).toBeVisible();
  });
});
