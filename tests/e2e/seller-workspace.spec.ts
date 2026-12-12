import { test, expect, type Page } from "@playwright/test";
const backend = "http://127.0.0.1:3200",
  id = "33333333-3333-4333-8333-333333333333";
async function login(page: Page) {
  await page.goto("/cuenta");
  await page
    .getByLabel("Correo electrónico", { exact: true })
    .fill("seller@example.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("Password123");
  await page
    .getByRole("button", { name: "Ingresar a Vendame", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Hola, Persona", exact: true }),
  ).toBeVisible();
}
async function navigation(page: Page) {
  if (
    await page
      .getByRole("button", { name: "Abrir menú de tienda", exact: true })
      .isVisible()
  )
    await page
      .getByRole("button", { name: "Abrir menú de tienda", exact: true })
      .click();
  return page.getByRole("navigation", { name: "Panel de tienda" });
}
test.beforeEach(async ({ request }) => {
  await request.post(`${backend}/__control`, {
    data: { role: "seller", hasStore: true },
  });
});

test("store presentation clearly identifies its catalog currency independently of Pro billing", async ({
  page,
  request,
}) => {
  for (const currency of ["BOB", "USD"]) {
    await request.post(backend + "/__control", {
      data: { role: "seller", hasStore: true, storeCurrency: currency },
    });
    if (currency === "BOB") await login(page);
    await page.goto("/mi-tienda/presentacion");
    const field = page.getByRole("textbox", {
      name: "Moneda del catálogo",
      exact: true,
    });
    await expect(field).toHaveValue(new RegExp(`^${currency} · `));
    await expect(field).toHaveJSProperty("readOnly", true);
    await expect(
      page.getByText("La moneda de tu suscripción Pro se elige por separado.", {
        exact: false,
      }),
    ).toBeVisible();
  }
});
test("seller workspace has its own navigation and clear product, preview and share destinations", async ({
  page,
}) => {
  await login(page);
  await page.goto("/mi-tienda");
  await expect(
    page.getByRole("heading", {
      name: "Todo listo para gestionar tu tienda.",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Navegación principal" }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Explorar categorías", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Las apps de Vendame" }),
  ).toHaveCount(0);
  await page.screenshot({
    path: `.preview/workspace-overview-${test.info().project.name}.png`,
    fullPage: true,
  });
  await page
    .locator(".seller-workspace-top")
    .getByRole("link", { name: "Crear producto", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Publicar un producto", exact: true }),
  ).toBeVisible();
  await (
    await navigation(page)
  )
    .getByRole("link", { name: "Compartir tienda", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Comparte tu tienda", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByLabel("Enlace de la tienda", { exact: true }),
  ).toHaveValue(`http://127.0.0.1:3100/tienda/${id}`);
  await expect(
    page.getByRole("button", { name: "Descargar QR", exact: true }),
  ).toBeEnabled();
  await (
    await navigation(page)
  )
    .getByRole("link", { name: "Vista previa", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Vista previa de mi tienda",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Crear mi primer producto", exact: true }),
  ).toBeVisible();
  await (
    await navigation(page)
  )
    .getByRole("link", { name: "Ventas y pedidos", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Mis ventas", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", {
      name: "Panel de tienda",
      includeHidden: true,
    }),
  ).toHaveCount(1);
  await (
    await navigation(page)
  )
    .getByRole("link", { name: "Herramientas Pro", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Estas herramientas requieren Pro activo",
      exact: true,
    }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await (
    await navigation(page)
  )
    .getByRole("link", { name: "Resumen", exact: true })
    .click();
  await page.getByRole("link", { name: "Ir a comprar", exact: true }).click();
  await expect(page).toHaveURL(/\/explorar$/);
  await expect(
    page.getByRole("navigation", { name: "Navegación principal" }),
  ).toBeVisible();
});
test("active empty stores resolve publicly and pending stores have a private preview and safe public status", async ({
  page,
  request,
}) => {
  await page.goto(`/tienda/${id}`);
  await expect(
    page.getByRole("heading", {
      name: "Esta tienda aún no tiene productos publicados",
      exact: true,
    }),
  ).toBeVisible();
  await request.post(`${backend}/__control`, {
    data: { role: "seller", hasStore: true, storeStatus: "pending" },
  });
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Tienda de contrato", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/Esta tienda está pendiente de habilitación/),
  ).toBeVisible();
  await expect(
    page.getByText("La página o publicación no está disponible.", {
      exact: true,
    }),
  ).toHaveCount(0);
  await login(page);
  await page.goto("/mi-tienda/vista-previa");
  await expect(
    page.getByRole("heading", {
      name: "Vista previa de mi tienda",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText("Tu tienda está pendiente de habilitación", { exact: true }),
  ).toBeVisible();
});
