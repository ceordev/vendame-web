import { test, expect, type Page } from "@playwright/test";
import jsQR from "jsqr";
const backend = "http://127.0.0.1:3200";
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
    page.getByRole("heading", { name: "Hola, Persona" }),
  ).toBeVisible();
}
test.beforeEach(async ({ request }) => {
  await request.post(`${backend}/__control`, {
    data: { role: "seller", hasStore: true },
  });
});

test("legal pages no longer show draft notices", async ({ page }) => {
  for (const path of ["/legal", "/legal/terminos", "/legal/vendedores"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/borrador/i)).toHaveCount(0);
  }
});

test("registration validates live and resets country-dependent fields", async ({
  page,
}) => {
  await page.goto("/cuenta");
  await page.getByRole("button", { name: "Regístrate", exact: true }).click();
  await page
    .getByLabel("Correo electrónico", { exact: true })
    .fill("no-es-correo");
  await expect(
    page.getByLabel("Correo electrónico", { exact: true }),
  ).toHaveAttribute("aria-invalid", "true");
  await page
    .getByLabel("Correo electrónico", { exact: true })
    .fill("persona@example.test");
  await expect(
    page.getByLabel("Correo electrónico", { exact: true }),
  ).toHaveAttribute("aria-invalid", "false");
  await page.getByLabel("Celular", { exact: true }).fill("abc70000000xyz");
  await expect(page.getByLabel("Celular", { exact: true })).toHaveValue(
    "70000000",
  );
  await page
    .getByRole("combobox", { name: "Ciudad", exact: true })
    .selectOption("La Paz");
  await page
    .getByRole("combobox", { name: "País", exact: true })
    .selectOption("PE");
  await expect(page.getByLabel("Código de país", { exact: true })).toHaveValue(
    "+51",
  );
  await expect(page.getByLabel("Celular", { exact: true })).toHaveValue("");
  await expect(
    page.getByRole("combobox", { name: "Ciudad", exact: true }),
  ).toHaveValue("");
  await expect(
    page.getByRole("option", { name: "La Paz", exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("Contraseña", { exact: true }).fill("password");
  await expect(page.getByLabel("Contraseña", { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await page.getByLabel("Contraseña", { exact: true }).fill("Password123");
  await page
    .getByLabel("Confirma tu contraseña", { exact: true })
    .fill("Different123");
  await expect(
    page.getByLabel("Confirma tu contraseña", { exact: true }),
  ).toHaveAttribute("aria-invalid", "true");
});

for (const [country, city, phone, international] of [
  ["BO", "La Paz", "70000000", "+59170000000"],
  ["PE", "Lima", "912345678", "+51912345678"],
  ["CL", "Santiago", "961234567", "+56961234567"],
  ["AR", "Buenos Aires", "91123456789", "+5491123456789"],
]) {
  test(`registration persists ${country} with an international mobile`, async ({
    page,
    request,
  }) => {
    await page.goto("/cuenta");
    await page.getByRole("button", { name: "Regístrate", exact: true }).click();
    await page
      .getByLabel("Nombre completo", { exact: true })
      .fill("Persona Contrato");
    await page
      .getByRole("combobox", { name: "País", exact: true })
      .selectOption(country);
    await page
      .getByRole("combobox", { name: "Ciudad", exact: true })
      .selectOption(city);
    await page.getByLabel("Celular", { exact: true }).fill(phone);
    await expect(page.getByLabel("Celular", { exact: true })).toHaveAttribute(
      "aria-invalid",
      "false",
    );
    await page
      .getByLabel("Correo electrónico", { exact: true })
      .fill("persona@example.test");
    await page.getByLabel("Contraseña", { exact: true }).fill("Password123");
    await page
      .getByLabel("Confirma tu contraseña", { exact: true })
      .fill("Password123");
    await page.locator("input[name=terms]").check();
    await page
      .getByRole("button", { name: "Crear mi cuenta", exact: true })
      .click();
    await expect(page).toHaveURL(/cuenta\/verificar/);
    const state = await (await request.get(`${backend}/__control`)).json();
    const call = state.calls.find(
      (c: { path: string }) => c.path === "/auth/v1/signup",
    );
    expect(call.body.data).toMatchObject({
      country_code: country,
      city,
      phone: international,
    });
  });
}

for (const expired of [false, true])
  test(`Pro tools deny ${expired ? "expired" : "missing"} subscriptions before loading private features`, async ({
    page,
    request,
  }) => {
    await request.post(`${backend}/__control`, {
      data: { role: "seller", proActive: expired, proExpired: expired },
    });
    await login(page);
    await page.goto("/pro/herramientas");
    await expect(
      page.getByRole("heading", {
        name: "Estas herramientas requieren Pro activo",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Analítica", exact: true }),
    ).toHaveCount(0);
    const state = await (await request.get(`${backend}/__control`)).json();
    expect(
      state.calls.some((c: { path: string }) =>
        /get_seller_pro_analytics|update_my_store_pro_profile|store_pickup_points|support_messages/.test(
          c.path,
        ),
      ),
    ).toBeFalsy();
  });

test("free sellers see locked Pro subsections inside Presentación and no pinned support chat", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, {
    data: { role: "seller", proActive: false },
  });
  await login(page);
  await page.goto("/mi-tienda/presentacion?tab=identity");
  await expect(
    page.getByRole("heading", {
      name: "Personaliza la identidad visual de tu tienda",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Activar Vendame Pro" }),
  ).toBeVisible();

  await page.goto("/mi-tienda/presentacion?tab=location");
  await expect(
    page.locator("#puntos-de-recojo").getByRole("heading", {
      name: "Puntos de recojo",
    }),
  ).toBeVisible();
  await expect(
    page
      .locator("#puntos-de-recojo")
      .getByRole("link", { name: "Activar Vendame Pro" }),
  ).toBeVisible();

  await page.goto("/mi-tienda/mensajes");
  await expect(
    page.getByRole("button", { name: /Soporte prioritario/ }),
  ).toHaveCount(0);
});

test("subscribed sellers can use shortcuts and integrated Pro tools across store sections", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, {
    data: { role: "seller", proActive: true },
  });
  await login(page);
  await page.goto("/pro/herramientas");
  await expect(
    page.getByRole("heading", { name: "Accesos directos Pro" }),
  ).toBeVisible();
  await page.getByRole("link", { name: /Analítica comercial/ }).click();
  await expect(
    page.getByRole("heading", { name: "Rendimiento comercial" }),
  ).toBeVisible();
  await expect(page.getByText("3 ventas analizadas")).toBeVisible();
  await page.getByRole("button", { name: "Productos", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Rendimiento de productos" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Top productos" })).toBeVisible();
  await page.getByRole("button", { name: "Clientes", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Clientes de mayor valor" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Logística", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Logística y cobertura" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Métodos de entrega" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Marketing", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Marketing · Próximamente" }),
  ).toBeVisible();
  await expect(
    page.getByText("Embudo de productos y conversión"),
  ).toBeVisible();

  await page.goto("/mi-tienda/presentacion?tab=identity");
  await expect(
    page.getByRole("button", { name: "Guardar cambios", exact: true }),
  ).toHaveCount(1);
  await page
    .getByLabel("Nombre de la tienda", { exact: true })
    .fill("Tienda renovada");
  await page
    .getByRole("button", { name: "Guardar cambios", exact: true })
    .click();
  await expect(
    page
      .locator("#contenido")
      .getByText("Presentación de tu tienda actualizada.", { exact: true }),
  ).toBeVisible();

  await page.goto("/mi-tienda/presentacion?tab=location");
  await page.getByLabel("Nombre", { exact: true }).fill("Punto Centro");
  await page.getByLabel("Ciudad", { exact: true }).fill("La Paz");
  await page.getByLabel("Dirección", { exact: true }).fill("Calle Central 123");
  await page.getByLabel("Latitud", { exact: true }).fill("-16.5");
  await page.getByLabel("Longitud", { exact: true }).fill("-68.1");
  await page
    .getByRole("button", { name: "Guardar punto", exact: true })
    .click();
  await expect(page.getByText("Punto Centro", { exact: true })).toBeVisible();

  await page.goto("/mi-tienda/mensajes");
  await page.getByRole("button", { name: /Soporte prioritario/ }).click();
  await page
    .getByLabel("Mensaje a soporte", { exact: true })
    .fill("Necesito ayuda con mi tienda.");
  await page
    .getByRole("button", { name: "Enviar a soporte", exact: true })
    .click();
  await expect(
    page.getByText("Necesito ayuda con mi tienda.", { exact: true }),
  ).toBeVisible();
});

test("an expired subscription blocks subsequent Pro writes", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, {
    data: { role: "seller", proActive: true },
  });
  await login(page);
  await page.goto("/mi-tienda/presentacion?tab=identity");
  await expect(
    page.getByLabel("Nombre de la tienda", { exact: true }),
  ).toBeVisible();
  await request.post(`${backend}/__control`, {
    data: { role: "seller", proActive: false },
  });
  await page
    .getByRole("button", { name: "Guardar cambios", exact: true })
    .click();
  await expect(page.locator(".field-error[role=alert]")).toBeVisible();
  const state = await (await request.get(`${backend}/__control`)).json();
  expect(
    state.calls.some((c: { path: string }) =>
      c.path.endsWith("/update_my_store_pro_profile"),
    ),
  ).toBeFalsy();
});

test("the branded shop QR decodes to the public URL and downloads", async ({
  page,
}, testInfo) => {
  const id = "33333333-3333-4333-8333-333333333333";
  await page.goto(`/tienda/${id}`);
  await expect(
    page.getByRole("region", { name: "Compartir tienda", exact: true }),
  ).toHaveCount(0);
  await login(page);
  await page.goto("/mi-tienda/compartir");
  const downloadButton = page.getByRole("button", {
    name: "Descargar QR",
    exact: true,
  });
  await expect(downloadButton).toBeEnabled();
  const pixels = await page.locator(".store-qr canvas").evaluate((canvas) => {
    const c = canvas as HTMLCanvasElement;
    return {
      width: c.width,
      height: c.height,
      data: Array.from(
        c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data,
      ),
    };
  });
  const decoded = jsQR(
    new Uint8ClampedArray(pixels.data),
    pixels.width,
    pixels.height,
  );
  expect(decoded?.data).toBe(`http://127.0.0.1:3100/tienda/${id}`);
  const downloaded = page.waitForEvent("download");
  await downloadButton.click();
  expect((await downloaded).suggestedFilename()).toBe(
    `vendame-tienda-${id}.png`,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.locator(".store-share").scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("store-share.png") });
});

test("public shops expose only active pickup points", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, {
    data: {
      pickupPoints: [
        {
          id: "active",
          name: "Recojo Centro",
          city: "La Paz",
          address: "Calle Central 123",
          latitude: -16.5,
          longitude: -68.1,
          is_active: true,
        },
        {
          id: "inactive",
          name: "Punto cerrado",
          city: "La Paz",
          address: "Direccion privada",
          latitude: -16.5,
          longitude: -68.1,
          is_active: false,
        },
      ],
    },
  });
  await page.goto("/tienda/33333333-3333-4333-8333-333333333333");
  await expect(
    page.getByRole("heading", { name: "Recojo Centro", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Punto cerrado", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Ver ubicación en el mapa", exact: true }),
  ).toHaveAttribute("href", /google\.com\/maps/);
});
