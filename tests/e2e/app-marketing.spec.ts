import { test, expect } from "@playwright/test";
const backend = "http://127.0.0.1:3200";
test.beforeEach(async ({ request }) => {
  await request.post(`${backend}/__control`, { data: {} });
});
test("home campaigns replace local panel and show the rendered app", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("HECHO AQUÍ. HECHO CON HISTORIA.")).toHaveCount(
    0,
  );
  const carousel = page.getByRole("region", {
    name: "Descubre las apps y herramientas de Vendame",
  });
  await expect(
    carousel.getByRole("img", { name: /Pantalla real/ }),
  ).toBeVisible();
  await expect(
    carousel.getByRole("button", {
      name: "Descargar Vendame: próximamente",
      exact: true,
    }),
  ).toBeDisabled();
  await carousel
    .getByRole("button", { name: "Ver banner 2: Vendame Pro", exact: true })
    .click();
  await expect(
    carousel.getByRole("link", { name: "Conocer Vendame Pro" }),
  ).toBeVisible();
  await expect(carousel.getByText(/Hasta 125 productos/)).toBeVisible();
  await carousel
    .getByRole("button", { name: "Banner siguiente", exact: true })
    .click();
  await expect(
    carousel.getByRole("link", { name: "Crear o administrar mi tienda" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `.preview/home-${test.info().project.name}.png`,
    fullPage: true,
  });
});
test("Pro publishes backend prices, benefits and a subscription checkout route", async ({
  page,
}) => {
  await page.goto("/pro");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Tu negocio tiene potencial",
  );
  const plan = page.locator(".pro-plan-card");
  await expect(plan).toContainText("79");
  await expect(plan).toContainText("125 productos activos");
  await expect(
    plan.getByRole("link", { name: "Elegir este plan" }),
  ).toHaveAttribute(
    "href",
    "/pro/suscripcion?plan=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  );
  await expect(
    page.getByRole("heading", {
      name: "Soporte prioritario, en un solo lugar",
    }),
  ).toBeVisible();
  await expect(page.getByRole("table")).toContainText(
    "Enlace y QR para compartir la tienda",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `.preview/pro-${test.info().project.name}.png`,
    fullPage: true,
  });
  await plan.getByRole("link", { name: "Elegir este plan" }).click();
  await expect(
    page.getByRole("heading", { name: "Ingresa para contratar tu plan" }),
  ).toBeVisible();
});
test("both app downloads use configurable URLs and reject unsafe links", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, {
    data: {
      mainDownloadUrl: "https://example.test/main",
      proDownloadUrl: "https://example.test/pro",
    },
  });
  await page.goto("/");
  await expect(
    page
      .locator("#descarga-app")
      .getByRole("link", { name: "Descargar Vendame", exact: true }),
  ).toHaveAttribute("href", "https://example.test/main");
  await expect(
    page
      .locator("#descarga-app")
      .getByRole("link", { name: "Descargar Vendame Pro", exact: true }),
  ).toHaveAttribute("href", "https://example.test/pro");
  await request.post(`${backend}/__control`, {
    data: {
      mainDownloadUrl: "javascript:alert(1)",
      proDownloadUrl: "http://example.test/pro",
    },
  });
  await page.reload();
  await expect(
    page.locator("#descarga-app").getByRole("link", { name: /Descargar/ }),
  ).toHaveCount(0);
  await expect(
    page.locator("#descarga-app").getByRole("button", { name: /próximamente/ }),
  ).toHaveCount(2);
  await expect(
    page
      .locator("#descarga-app")
      .getByRole("button", {
        name: "Descargar Vendame: próximamente",
        exact: true,
      }),
  ).toHaveText("App Vendame · Próximamente");
  await expect(
    page
      .locator("#descarga-app")
      .getByRole("button", {
        name: "Descargar Vendame Pro: próximamente",
        exact: true,
      }),
  ).toHaveText("App Vendame Pro · Próximamente");
});
test("empty plans and upstream failure never display invented prices", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, { data: { plans: [] } });
  await page.goto("/pro");
  await expect(
    page.getByRole("heading", { name: "Estamos actualizando los planes" }),
  ).toBeVisible();
  await expect(page.locator(".pro-plan-card")).toHaveCount(0);
  await page.route("**/api/public-offer", (route) =>
    route.fulfill({ status: 503, json: { error: "Unavailable" } }),
  );
  await page.reload();
  await expect(
    page.locator(".pro-pricing-section").getByRole("alert"),
  ).toContainText("precios actuales");
  await expect(page.locator(".pro-plan-card")).toHaveCount(0);
});

test("selected plan survives login and sends its id without granting Pro for a test payment", async ({
  page,
  request,
}) => {
  const planId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  await request.post(`${backend}/__control`, {
    data: {
      role: "seller",
      hasStore: true,
      plans: [
        {
          id: planId,
          name: "Véndame Pro",
          price: 99,
          base_price: null,
          interval_months: 1,
          product_limit: 150,
          currency: "BOB",
          can_checkout: true,
        },
      ],
    },
  });
  let selected: unknown;
  await page.route("**/functions/v1/bnb-subscription", async (route) => {
    selected = route.request().postDataJSON();
    await route.fulfill({
      json: {
        payment: {
          id: "payment-test",
          status: "review",
          environment: "test",
          amount: 99,
          expires_at: new Date(Date.now() + 600000).toISOString(),
        },
      },
    });
  });
  await page.goto("/pro");
  await page
    .getByRole("link", { name: "Elegir este plan", exact: true })
    .click();
  await page
    .getByRole("link", { name: "Ingresar", exact: true })
    .last()
    .click();
  await page
    .getByLabel("Correo electrónico", { exact: true })
    .fill("seller@example.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("Password123");
  await page
    .getByRole("button", { name: "Ingresar a Vendame", exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`/pro/suscripcion\\?plan=${planId}`));
  await expect(page.locator(".content-card")).toContainText(
    "150 productos activos",
  );
  await page
    .getByRole("button", { name: "Suscribirse · pagar por QR", exact: true })
    .click();
  expect(selected).toEqual({ action: "create", plan_id: planId });
  await expect(page.locator(".content-card").getByRole("status")).toContainText(
    "Solicitud recibida. Consulta aquí el estado de tu membresía.",
  );
});
