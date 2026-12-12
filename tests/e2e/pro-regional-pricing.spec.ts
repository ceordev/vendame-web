import { test, expect, type Page } from "@playwright/test";
const backend = "http://127.0.0.1:3200",
  plan = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
async function login(page: Page) {
  await page
    .getByLabel("Correo electrónico", { exact: true })
    .fill("buyer@example.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("Password123");
  await page
    .getByRole("button", { name: "Ingresar a Vendame", exact: true })
    .click();
}
test.beforeEach(async ({ request }) => {
  await request.post(`${backend}/__control`, { data: {} });
});

for (const countryCode of ["BO", "CL"])
  test(`seller can select either currency from ${countryCode} and an issued QR keeps its currency`, async ({
    page,
    request,
  }) => {
    await request.post(backend + "/__control", {
      data: { role: "seller", countryCode, hasStore: true },
    });
    let current: Record<string, unknown> | null = null;
    let creates = 0;
    await page.route(
      `${backend}/rest/v1/rpc/get_my_subscription_payment`,
      (route) => route.fulfill({ json: current }),
    );
    await page.route(`${backend}/functions/v1/bnb-subscription`, (route) => {
      const body = route.request().postDataJSON();
      if (body.action === "create") {
        creates++;
        expect(body.plan_id).toBe(plan);
        current = {
          id: "55555555-5555-4555-8555-555555555555",
          status: "pending",
          environment: "production",
          amount: 79,
          expires_at: new Date(Date.now() + 3600000).toISOString(),
          qr_image:
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM1sAAAAASUVORK5CYII=",
        };
      }
      return route.fulfill({ json: { payment: current } });
    });
    await page.goto("/cuenta");
    await login(page);
    await page.goto("/mi-tienda/pro");
    await page
      .getByRole("combobox", { name: "Moneda de la suscripción", exact: true })
      .selectOption("international");
    await page
      .getByRole("link", { name: "Ver mi suscripción", exact: true })
      .click();
    const selector = page.getByRole("combobox", {
      name: "Moneda de la suscripción",
      exact: true,
    });
    await expect(selector).toHaveValue("international");
    await expect(
      page.getByRole("link", { name: "Contactar con ventas", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "Suscribirse · pagar por QR",
        exact: true,
      }),
    ).toHaveCount(0);
    expect(creates).toBe(0);
    await selector.selectOption("BO");
    await expect(
      page.getByRole("link", { name: "Contactar con ventas", exact: true }),
    ).toHaveCount(0);
    await page
      .getByRole("button", { name: "Suscribirse · pagar por QR", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: /Escanea para pagar.*79/ }),
    ).toBeVisible();
    await expect(selector).toBeDisabled();
    await expect(selector).toHaveValue("BO");
    await page.reload();
    await expect(
      page.getByRole("heading", { name: /Escanea para pagar.*79/ }),
    ).toBeVisible();
    await expect(selector).toBeDisabled();
    expect(creates).toBe(1);
  });

test("seller Pro pages show both regional prices and keep their actions separated", async ({
  page,
  request,
}, testInfo) => {
  await request.post(backend + "/__control", {
    data: { role: "seller", hasStore: true },
  });
  await page.goto("/cuenta");
  await login(page);
  for (const path of ["/mi-tienda/pro", "/mi-tienda/suscripcion"]) {
    await page.goto(path);
    const hero = page.locator(".pro-workspace-hero");
    await expect(hero).toContainText("Bs");
    await expect(hero).toContainText("79");
    await expect(hero).toContainText("USD");
    await expect(hero).toContainText("7,99");
    const actions = hero.locator(".pro-workspace-actions > *");
    await expect(actions).toHaveCount(2);
    const first = await actions.nth(0).boundingBox(),
      second = await actions.nth(1).boundingBox();
    expect(
      first &&
        second &&
        (second.x >= first.x + first.width + 10 ||
          second.y >= first.y + first.height + 10),
    ).toBeTruthy();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    if (path.endsWith("/suscripcion"))
      await page.screenshot({
        path: `.preview/pro-workspace-${testInfo.project.name}.png`,
        fullPage: true,
      });
  }
  await request.patch(backend + "/__control", {
    data: {
      plans: [
        {
          id: plan,
          name: "Plan actualizado",
          price: 95,
          international_price: 12.5,
          interval_months: 1,
          product_limit: 150,
          currency: "BOB",
          can_checkout: true,
        },
      ],
    },
  });
  await page.goto("/mi-tienda/pro");
  const hero = page.locator(".pro-workspace-hero");
  await expect(hero).toContainText("95");
  await expect(hero).toContainText("12,50");
  await expect(
    page.getByRole("heading", {
      name: "Estas herramientas requieren Pro activo",
    }),
  ).toBeVisible();
});
test("regional prices switch currency and international contacts survive login", async ({
  page,
  request,
}) => {
  await page.goto("/pro");
  await expect(page.locator(".pro-plan-price")).toContainText("79");
  await expect(
    page
      .locator(".pro-plan-card")
      .getByRole("link", { name: "Elegir este plan" }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Región de la suscripción" })
    .selectOption("international");
  await expect(page.locator(".pro-plan-price")).toContainText("7,99");
  await expect(page.locator(".pro-plan-price")).toContainText("USD");
  await expect(
    page
      .locator(".pro-plan-card")
      .getByRole("link", { name: "Elegir este plan" }),
  ).toHaveCount(0);
  await page
    .locator(".pro-plan-card")
    .getByRole("button", { name: "Contactar con ventas" })
    .click();
  await page
    .getByRole("link", { name: "Ingresar para contactar con ventas" })
    .click();
  await login(page);
  await expect(page).toHaveURL(new RegExp(`/pro\\?contact=${plan}`));
  const form = page.getByRole("region", {
    name: "Contactar con ventas",
    exact: true,
  });
  await expect(
    form.getByRole("heading", { name: "Hablemos de tu tienda" }),
  ).toBeVisible();
  await form.getByLabel("País de tu negocio", { exact: true }).fill("Perú");
  await form
    .getByLabel("Cuéntanos sobre tu negocio", { exact: true })
    .fill("Quiero contratar Pro para una tienda de diseño en Lima.");
  await form
    .getByRole("button", { name: "Enviar solicitud a ventas", exact: true })
    .click();
  await expect(form.getByRole("status")).toContainText(
    "Tu solicitud quedó registrada",
  );
  const state = await (await request.get(`${backend}/__control`)).json();
  expect(state.salesRequests).toHaveLength(1);
  expect(state.salesRequests[0]).toMatchObject({
    p_plan_id: plan,
    p_country: "Perú",
  });
  expect(
    state.calls.some((call: { path: string }) =>
      call.path.endsWith("/bnb-subscription"),
    ),
  ).toBe(false);
});
test("international accounts see USD and sales instead of creating a BNB QR", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, {
    data: { role: "seller", countryCode: "CL", hasStore: true },
  });
  await page.goto("/cuenta");
  await login(page);
  await page.goto(`/pro/suscripcion?plan=${plan}`);
  await expect(page.locator(".content-card")).toContainText("7,99");
  await expect(
    page.getByRole("link", { name: "Contactar con ventas", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Suscribirse · pagar por QR",
      exact: true,
    }),
  ).toHaveCount(0);
});
test("failed sales requests preserve input and reuse their retry key", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, {
    data: { salesFails: true, countryCode: "PE" },
  });
  await page.goto("/cuenta");
  await login(page);
  await page.goto(`/pro?contact=${plan}`);
  const form = page.getByRole("region", {
    name: "Contactar con ventas",
    exact: true,
  });
  await form
    .getByLabel("Cuéntanos sobre tu negocio", { exact: true })
    .fill("Necesito información para mi negocio en Perú.");
  await form.getByRole("button", { name: "Enviar solicitud a ventas" }).click();
  await expect(form.getByRole("alert")).toBeVisible();
  await expect(
    form.getByLabel("Cuéntanos sobre tu negocio", { exact: true }),
  ).toHaveValue("Necesito información para mi negocio en Perú.");
  await form.getByRole("button", { name: "Enviar solicitud a ventas" }).click();
  await expect(form.getByRole("alert")).toBeVisible();
  const state = await (await request.get(`${backend}/__control`)).json();
  const calls = state.calls.filter((call: { path: string }) =>
    call.path.endsWith("/request_pro_sales_contact"),
  );
  expect(calls).toHaveLength(2);
  expect(calls[0].body.p_request_key).toBe(calls[1].body.p_request_key);
});
