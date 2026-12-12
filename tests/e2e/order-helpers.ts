import { expect, type Page, type Locator } from "@playwright/test";
export async function loginOrderUser(page: Page) {
  await page.goto("/cuenta");
  await page
    .getByLabel("Correo electrónico", { exact: true })
    .fill("persona@example.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("Password123");
  await page
    .getByRole("button", { name: "Ingresar a Vendame", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Hola, Persona" }),
  ).toBeVisible();
}
export async function openOrderAction(page: Page, name: string) {
  await page.getByRole("button", { name, exact: true }).click();
  const dialog = page.getByRole("dialog", { name, exact: true });
  await dialog.waitFor();
  return dialog;
}
export async function chooseOption(
  root: Page | Locator,
  name: string,
  value: string,
) {
  await root
    .locator(`input[type=radio][name="${name}"][value="${value}"]`)
    .check();
}
