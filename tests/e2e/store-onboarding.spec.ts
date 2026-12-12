import { test, expect, type Page } from "@playwright/test";
const backend = "http://127.0.0.1:3200";
async function login(page: Page) {
  await page.goto("/cuenta");
  await page
    .getByLabel("Correo electrónico", { exact: true })
    .fill("buyer@example.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("Password123");
  await page
    .getByRole("button", { name: "Ingresar a Vendame", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Hola, Persona", exact: true }),
  ).toBeVisible();
}
async function business(page: Page, type = "entrepreneur") {
  await page.goto("/mi-tienda");
  await page.getByLabel("Tipo de vendedor", { exact: true }).selectOption(type);
  await page
    .getByLabel("Nombre de tu tienda o catálogo", { exact: true })
    .fill("Diseño de contrato");
  await page
    .getByLabel("Descripción", { exact: true })
    .fill("Productos diseñados para acompañarte en cada momento.");
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await page
    .getByLabel("Ciudad de despacho", { exact: true })
    .selectOption("La Paz");
}
test.beforeEach(async ({ request }) => {
  await request.post(`${backend}/__control`, { data: { hasStore: false } });
});
test("buyer profile exposes a store entry, keeping sales and inventory in the store view", async ({
  page,
}) => {
  await login(page);
  const account = page.locator(".account-links");
  await expect(
    account.getByRole("link", { name: "Mis ventas", exact: true }),
  ).toHaveCount(0);
  await expect(
    account.getByRole("link", { name: "Mi tienda y productos", exact: true }),
  ).toHaveCount(0);
  await expect(account.getByRole("link", { name: /Contratar/ })).toHaveCount(0);
  await expect(
    account.getByRole("link", {
      name: "Quiero vender · Crear mi tienda",
      exact: true,
    }),
  ).toBeVisible();
});
test("a physical business requires a map location and preserves values when going back", async ({
  page,
  request,
}) => {
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  await login(page);
  await business(page, "store");
  await page
    .getByRole("checkbox", { name: /Tengo una dirección física/ })
    .check();
  await page
    .getByLabel("Dirección del local", { exact: true })
    .fill("Avenida Central 123, puerta principal");
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await expect(
    page.locator(".onboarding-form").getByRole("alert"),
  ).toContainText("marca la ubicación");
  await page
    .getByText("Ingresar coordenadas manualmente", { exact: true })
    .click();
  await page.getByLabel("Latitud del local", { exact: true }).fill("-16.5");
  await page.getByLabel("Longitud del local", { exact: true }).fill("-68.15");
  await page
    .getByRole("button", { name: "Confirmar coordenadas", exact: true })
    .click();
  await expect(page.locator(".store-map-pin")).toHaveCount(1);
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Identidad", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Anterior", exact: true }).click();
  await expect(
    page.getByLabel("Dirección del local", { exact: true }),
  ).toHaveValue("Avenida Central 123, puerta principal");
  await expect(
    page.locator(".store-location-picker").getByRole("status"),
  ).toContainText("-16.500000");
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await page
    .getByLabel("Número de CI y extensión", { exact: true })
    .fill("1234567 LP");
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Identidad", exact: true }),
  ).toBeVisible();
  const photo = await page.screenshot({ type: "png" });
  await page
    .getByLabel("Anverso del carnet (CI)", { exact: true })
    .setInputFiles({ name: "ci.png", mimeType: "image/png", buffer: photo });
  await page
    .getByLabel("Reverso del carnet (CI)", { exact: true })
    .setInputFiles({
      name: "ci-back.png",
      mimeType: "image/png",
      buffer: photo,
    });
  await page
    .getByLabel("Razón social", { exact: true })
    .fill("Diseño de contrato SRL");
  await page.getByLabel("Número de NIT", { exact: true }).fill("123456789");
  await page
    .getByLabel("Documento de NIT", { exact: true })
    .setInputFiles({ name: "nit.png", mimeType: "image/png", buffer: photo });
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Crear mi tienda", exact: true }),
  ).toBeDisabled();
  await page.getByRole("checkbox", { name: "QR", exact: true }).check();
  await page
    .getByRole("checkbox", { name: /Acepto los términos para vendedores/ })
    .check();
  await page.screenshot({
    path: `.preview/onboarding-review-${test.info().project.name}.png`,
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Crear mi tienda", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Tu tienda está creada.", exact: true }),
  ).toBeVisible({ timeout: 15000 });
  const state = await (await request.get(`${backend}/__control`)).json();
  const call = state.calls.find((entry: { path: string }) =>
    entry.path.endsWith("/onboard_seller"),
  );
  expect(call.body).toMatchObject({
    p_seller_type: "store",
    p_physical_address: "Avenida Central 123, puerta principal",
    p_latitude: -16.5,
    p_longitude: -68.15,
    p_verification_type: "nit",
    p_payment_recipient_name: "Diseño de contrato SRL",
    p_accepted_payment_methods: ["qr"],
  });
  expect(browserErrors).toEqual([]);
  expect(call.body.p_ci_back_document_path).not.toBe(
    call.body.p_ci_document_path,
  );
  expect(call.body.p_ci_back_document_path).not.toBe(call.body.p_document_path);
});
test("virtual businesses send no physical coordinates and the wizard saves nothing before final confirmation", async ({
  page,
  request,
}) => {
  await login(page);
  await business(page);
  await page.getByRole("button", { name: "Anterior", exact: true }).click();
  await expect(
    page.getByLabel("Nombre de tu tienda o catálogo", { exact: true }),
  ).toHaveValue("Diseño de contrato");
  const state = await (await request.get(`${backend}/__control`)).json();
  expect(
    state.calls.filter((entry: { path: string }) =>
      entry.path.endsWith("/onboard_seller"),
    ),
  ).toHaveLength(0);
  await page.screenshot({
    path: `.preview/onboarding-first-${test.info().project.name}.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
