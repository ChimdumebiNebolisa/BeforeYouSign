import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

test("corrects a mismatched state without losing the PDF and puts lockouts first", async ({ page }) => {
  const pdf = await PDFDocument.create();
  const first = pdf.addPage();
  first.drawText([
    "Residential lease for the home at 10 West Lane, Dallas, Texas 75201.",
    "Monthly rent is $1,250.00, due on the 1st day of each month.",
    "If Tenant breaches any provision, Landlord may, without further notice:",
    "change the door locks and deny Tenant entry.",
    "Quiet hours begin at 10 pm.",
  ].join("\n"), { x: 30, y: 720, size: 11 });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "sample.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()),
  });
  const state = page.getByLabel("Rental property state");
  await expect(state).toHaveValue("TX", { timeout: 15000 });
  await state.selectOption("VA");
  const submit = page.getByRole("button", { name: "Review my lease" });
  await expect(submit).toBeDisabled();
  await expect(page.getByText(/rental address says Texas/)).toBeVisible({ timeout: 25_000 });
  await page.getByLabel("Rental property state").selectOption("TX");

  await submit.click();
  await expect(page.getByRole("heading", { name: "Lockouts", exact: true })).toBeVisible({ timeout: 25_000 });
  await page.getByText("Lease wording and sources").first().click();
  await expect(page.getByRole("link", { name: /92\.0081/ }).first()).toBeVisible();
  await expect(page.getByText("May conflict with law").first()).toBeVisible();
});
