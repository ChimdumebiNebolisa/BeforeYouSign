import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

test("detects Texas and allows changes without losing the PDF and puts lockouts first", async ({ page }) => {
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
  const state = page.getByRole("checkbox", { name: "This rental property is in Texas" });
  await expect(state).toBeChecked({ timeout: 15000 });
  await expect(page.getByText(/1 page/)).toBeVisible();
  await state.uncheck();
  const submit = page.getByRole("button", { name: "Review my lease" });
  await expect(submit).toBeEnabled();
  await state.check();

  await submit.click();
  await expect(page.getByRole("heading", { name: "Lockouts", exact: true })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByRole("heading", { name: "Lockouts", exact: true })).toHaveAccessibleDescription("May conflict with law");
  await page.locator("#concerns summary").first().click();
  await expect(page.getByRole("link", { name: /92\.0081/ }).first()).toBeVisible();
  await expect(page.getByText("May conflict with law").first()).toBeVisible();
});
