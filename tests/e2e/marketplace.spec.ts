import { expect, test, type Page } from "@playwright/test";
const backend = "http://127.0.0.1:3200";
const product = "44444444-4444-4444-8444-444444444444";
const order = "77777777-7777-4777-8777-777777777777";
test.beforeEach(async ({ request }) => {
  await request.post(`${backend}/__control`, { data: {} });
});
async function login(page: Page) {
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
test("empty live catalog contains no sample products and old sample URLs are unavailable", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "Todavía no hay publicaciones disponibles",
    }),
  ).toBeVisible();
  await expect(page.locator(".product-card")).toHaveCount(0);
  await expect(page.getByText("Studio Tech", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Catálogo de demostración")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.goto("/producto/demo-sneakers");
  await expect(
    page.getByRole("heading", { name: "Este hallazgo ya no está por aquí" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
test("catalog accepts an empty price filter and keeps numeric validation", async ({
  request,
}) => {
  await request.post(`${backend}/__control`, { data: { withProducts: true } });
  for (const query of ["max=", "max=%20%20"]) {
    const response = await request.get(`/api/catalog?${query}`);
    expect(response.status()).toBe(200);
    expect((await response.json()).products).toHaveLength(2);
  }
  const freeOnly = await request.get("/api/catalog?max=0");
  expect(freeOnly.status()).toBe(200);
  expect((await freeOnly.json()).products).toHaveLength(0);
  const capped = await request.get("/api/catalog?max=150");
  expect((await capped.json()).products).toHaveLength(1);
  for (const query of ["max=invalid", "max=-1", "offset=NaN", "offset=-1"]) {
    expect((await request.get(`/api/catalog?${query}`)).status()).toBe(400);
  }
});

test("catalog uses backend filters and guest cart survives navigation", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, { data: { withProducts: true } });
  await page.goto("/explorar");
  await expect(page.locator(".product-card")).toHaveCount(2);
  await page.getByRole("button", { name: "Tecnología", exact: true }).click();
  await expect(page.locator(".product-card")).toHaveCount(1);
  await page.goto(`/producto/${product}`);
  await page
    .getByRole("button", { name: "Añadir al carrito", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Selecciona un color");
  await page.getByLabel("Color", { exact: true }).selectOption("Negro");
  await page
    .getByRole("button", { name: "Añadir al carrito", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Producto añadido");
  await page.goto("/carrito");
  await expect(
    page.getByRole("heading", { name: "Artículo del catálogo", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Negro · Cantidad: 1", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Ingresar para continuar", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Qué bueno verte de nuevo" }),
  ).toBeVisible();
});
test("password recovery validates OTP before updating and never logs into the marketplace", async ({
  page,
  request,
}) => {
  await page.goto("/cuenta/recuperar?step=password");
  await expect(
    page.getByRole("heading", { name: "Recupera tu cuenta", exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Correo electrónico", { exact: true })
    .fill("persona@example.test");
  await page
    .getByRole("button", { name: "Enviar código", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Ingresa el código de tu correo" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Reenviar en/ }),
  ).toBeDisabled();
  await page
    .getByLabel("Código de verificación", { exact: true })
    .fill("000000");
  await page
    .getByRole("button", { name: "Verificar código", exact: true })
    .click();
  await expect(page.locator(".form-error[role=alert]")).toContainText(
    "incorrecto o venció",
  );
  await expect(
    page.getByLabel("Nueva contraseña", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByLabel("Código de verificación", { exact: true })
    .fill("12345678");
  await page
    .getByRole("button", { name: "Verificar código", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Crea tu nueva contraseña" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).some((key) => key.includes("auth-token")),
    ),
  ).toBeFalsy();
  await page
    .getByLabel("Nueva contraseña", { exact: true })
    .fill("noletras123");
  await page
    .getByLabel("Confirmar contraseña", { exact: true })
    .fill("Diferente123");
  await page
    .getByRole("button", { name: "Guardar contraseña", exact: true })
    .click();
  await expect(page.locator(".form-error[role=alert]")).toContainText(
    "no coinciden",
  );
  await page
    .getByLabel("Nueva contraseña", { exact: true })
    .fill("NuevaClave123");
  await page
    .getByLabel("Confirmar contraseña", { exact: true })
    .fill("NuevaClave123");
  await page
    .getByRole("button", { name: "Guardar contraseña", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Tu contraseña está actualizada" }),
  ).toBeVisible();
  const state = await (await request.get(`${backend}/__control`)).json();
  expect(state.password).toBe("NuevaClave123");
  expect(
    state.calls.filter((c: { path: string }) => c.path === "/auth/v1/token"),
  ).toHaveLength(0);
  expect(
    state.calls.some(
      (c: { path: string; method: string }) =>
        c.path === "/auth/v1/user" && c.method === "PUT",
    ),
  ).toBeTruthy();
  await page
    .getByRole("link", { name: "Volver a ingresar", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Ingresar a Vendame", exact: true }),
  ).toBeVisible();
});
test("recovery code can be resent after the cooldown", async ({
  page,
  request,
}) => {
  await page.clock.install();
  await page.goto("/cuenta/recuperar");
  await page
    .getByLabel("Correo electrónico", { exact: true })
    .fill("persona@example.test");
  await page
    .getByRole("button", { name: "Enviar código", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: /Reenviar en/ }),
  ).toBeDisabled();
  await page.clock.fastForward(61000);
  await page
    .getByRole("button", { name: "Solicitar otro código", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: /Reenviar en/ }),
  ).toBeDisabled();
  const state = await (await request.get(`${backend}/__control`)).json();
  expect(
    state.calls.filter((c: { path: string }) => c.path === "/auth/v1/recover"),
  ).toHaveLength(2);
});
test("signup continues to the email-code screen and confirmation returns to login", async ({
  page,
}) => {
  await page.goto("/cuenta");
  await page.getByRole("button", { name: "Regístrate", exact: true }).click();
  await page
    .getByLabel("Nombre completo", { exact: true })
    .fill("Persona de contrato");
  await page.getByLabel("Celular", { exact: true }).fill("70000000");
  await page
    .getByRole("combobox", { name: "Ciudad", exact: true })
    .selectOption("La Paz");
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
  await expect(page).toHaveURL(/\/cuenta\/verificar/);
  await expect(
    page.getByLabel("Código de verificación", { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Código de verificación", { exact: true })
    .fill("12345678");
  await page
    .getByRole("button", { name: "Verificar código", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Tu correo está confirmado" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).some((key) => key.includes("auth-token")),
    ),
  ).toBeFalsy();
});
test("guest cart can be explicitly restored after login and sent as a real purchase request", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, { data: { withProducts: true } });
  await page.goto(`/producto/${product}`);
  await page.getByLabel("Color", { exact: true }).selectOption("Negro");
  await page
    .getByRole("button", { name: "Añadir al carrito", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("añadido");
  await login(page);
  await page.goto("/carrito");
  await page
    .getByRole("button", { name: "Añadir selección guardada", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Artículo del catálogo", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Solicitar compra por chat", exact: true })
    .click();
  await expect(page).toHaveURL(/\/mensajes\?conversacion=/);
  await expect(page.locator(".purchase-card")).toBeVisible();
  const state = await (await request.get(`${backend}/__control`)).json();
  expect(
    state.calls.some((c: { path: string }) =>
      c.path.endsWith("/create_cart_purchase_request"),
    ),
  ).toBeTruthy();
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem("vendame-guest-cart") || "[]"),
    ),
  ).toEqual([]);
});
test("buyer accepts the current purchase conditions and can send chat messages", async ({
  page,
  request,
}) => {
  await login(page);
  await page.goto("/mensajes");
  await expect(page.locator(".purchase-card")).toBeVisible();
  await page
    .locator("summary")
    .filter({ hasText: "Aceptar condiciones de compra" })
    .click();
  await page
    .getByLabel(
      "Revisé los productos, el precio total y la entrega de esta versión y acepto el acuerdo.",
    )
    .check();
  await page
    .getByRole("button", { name: "Aceptar condiciones de compra", exact: true })
    .click();
  await expect(
    page.getByText("El comprador aceptó esta versión del acuerdo.", {
      exact: false,
    }),
  ).toBeVisible();
  await page
    .getByLabel("Tu mensaje", { exact: true })
    .fill("¿Podemos coordinar la entrega para mañana?");
  await page
    .getByRole("button", { name: "Enviar mensaje", exact: true })
    .click();
  await expect(
    page.getByText("¿Podemos coordinar la entrega para mañana?", {
      exact: true,
    }),
  ).toBeVisible();
  const state = await (await request.get(`${backend}/__control`)).json();
  expect(state.request.buyer_accepted_version).toBe(
    state.request.terms_version,
  );
});
test("chat renders a singleton custom offer alongside the singleton purchase request", async ({
  page,
  request,
}) => {
  await request.patch(`${backend}/__control`, {
    data: {
      customOffer: {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000002",
        currency_code: "BOB",
        product_id: product,
        quantity: 1,
        unit_price: 100,
        shipping_amount: 5,
        total_amount: 105,
        note: "Oferta con relacion uno a uno",
        status: "pending",
        expires_at: new Date(Date.now() + 86400000).toISOString(),
        products: { title: "Producto de oferta" },
      },
    },
  });
  await login(page);
  await page.goto("/mensajes");
  await expect(page.locator(".purchase-card")).toHaveCount(2);
  await expect(
    page.getByRole("heading", { name: "Producto de oferta" }),
  ).toBeVisible();
  await expect(
    page.getByText("Oferta con relacion uno a uno", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Algo no se pudo cargar", { exact: true }),
  ).toHaveCount(0);
  await page.locator("summary").filter({ hasText: "Rechazar oferta" }).click();
  await page
    .getByRole("button", { name: "Rechazar oferta", exact: true })
    .click();
  await expect(
    page.getByText("Oferta rechazada", { exact: false }),
  ).toBeVisible();
  const state = await (await request.get(`${backend}/__control`)).json();
  expect(state.customOffer.status).toBe("declined");
});

test("seller payment confirmation creates the order only after explicit confirmation", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, { data: { role: "seller" } });
  await login(page);
  await page.goto("/mensajes");
  await page
    .locator("summary")
    .filter({ hasText: "Confirmar pago recibido y crear pedido" })
    .click();
  await page
    .getByLabel(
      "Verifiqué que recibí el pago directo del comprador y confirmo el acuerdo.",
    )
    .check();
  await page
    .getByRole("button", {
      name: "Confirmar pago recibido y crear pedido",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("link", { name: "Ver pedido confirmado", exact: true }),
  ).toBeVisible();
  const state = await (await request.get(`${backend}/__control`)).json();
  expect(state.request.order_id).toBe(order);
  expect(state.orderStatus).toBe("payment_received");
});
test("order receipt and review follow the confirmed order state", async ({
  page,
  request,
}) => {
  await login(page);
  await page.goto(`/compras/${order}`);
  await page
    .locator("summary")
    .filter({ hasText: "Confirmar recepción del pedido" })
    .click();
  await page
    .getByLabel("Recibí el pedido y confirmo que puedo finalizar esta compra.")
    .check();
  await page
    .getByRole("button", {
      name: "Confirmar recepción del pedido",
      exact: true,
    })
    .click();
  await expect(page.getByText("Completado ·", { exact: false })).toBeVisible();
  await page
    .locator("summary")
    .filter({ hasText: "Calificar a la tienda" })
    .click();
  await page
    .getByLabel("Tu experiencia", { exact: true })
    .fill("La entrega fue puntual y todo llegó como acordamos.");
  await page
    .getByRole("button", { name: "Calificar a la tienda", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Tu calificación: 5 de 5", exact: true }),
  ).toBeVisible();
  const state = await (await request.get(`${backend}/__control`)).json();
  expect(state.orderStatus).toBe("completed");
  expect(state.reviews).toHaveLength(1);
});
test("seller can save inventory through the atomic editor and sees moderation state", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, {
    data: { role: "seller", withProducts: true },
  });
  await login(page);
  await page.goto("/mi-tienda/productos");
  await expect(
    page.getByRole("heading", { name: "Mis productos", exact: true }),
  ).toBeVisible();
  await page
    .locator(".inventory-row")
    .first()
    .getByRole("button", { name: "Editar", exact: true })
    .click();
  await page
    .getByLabel("Título", { exact: true })
    .fill("Artículo del catálogo actualizado");
  const photo = await page.screenshot({ type: "png" });
  await page.locator("input[name=images]").setInputFiles({
    name: "fotografia.png",
    mimeType: "image/png",
    buffer: photo,
  });
  await page
    .getByRole("button", { name: "Guardar producto", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Artículo del catálogo actualizado",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page
      .locator(".inventory-row")
      .first()
      .getByText("En revisión", { exact: true }),
  ).toBeVisible();
  const state = await (await request.get(`${backend}/__control`)).json();
  expect(
    state.calls.some((c: { path: string }) =>
      c.path.endsWith("/save_my_product_editor"),
    ),
  ).toBeTruthy();
});
async function openDeletion(page: Page) {
  await login(page);
  await page
    .getByRole("link", { name: "Gestionar eliminación de cuenta", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Solicitar eliminación", exact: true }),
  ).toBeDisabled();
  await page
    .getByLabel("Quiero eliminar mi cuenta y los datos asociados.", {
      exact: true,
    })
    .check();
}

test("deletion sends the chosen reason, lists pending matters and supports manual review", async ({
  page,
  request,
}) => {
  await request.post(backend + "/__control", {
    data: { deletionChecks: { pending_orders: 2, pending_reports: 1 } },
  });
  await openDeletion(page);
  await page
    .getByLabel("¿Por qué quieres eliminar tu cuenta?")
    .selectOption("privacy");
  await page
    .getByRole("button", { name: "Solicitar eliminación", exact: true })
    .click();
  await expect(
    page.getByText("Tu cuenta todavía no ha sido eliminada.", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText("Pedidos: 2", { exact: true })).toBeVisible();
  await expect(page.getByText("Denuncias: 1", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Tu cuenta fue eliminada.", { exact: false }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Solicitar revisión manual", exact: true })
    .click();
  await expect(
    page.getByText("Revisión manual solicitada.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Solicitar revisión manual",
      exact: true,
    }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Volver a comprobar", exact: true })
    .click();
  await expect(
    page.getByText("Revisión manual solicitada.", { exact: false }),
  ).toBeVisible();
  const state = await (await request.get(backend + "/__control")).json();
  const submissions = state.calls.filter((c: { path: string }) =>
    c.path.endsWith("/request_account_deletion_with_reason"),
  );
  expect(submissions).toHaveLength(1);
  expect(submissions[0].body).toEqual({ p_reason: "privacy" });
  const processing = state.calls.filter(
    (c: { path: string }) => c.path === "/functions/v1/account-deletion",
  );
  expect(processing.length).toBeGreaterThan(0);
  expect(
    processing.every((c: { body: unknown }) => JSON.stringify(c.body) === "{}"),
  ).toBeTruthy();
  expect(
    state.calls.some((c: { path: string }) => c.path === "/auth/v1/logout"),
  ).toBeFalsy();
});

test("completed deletion closes the session and keeps the confirmed reference visible", async ({
  page,
  request,
}) => {
  await openDeletion(page);
  await page
    .getByRole("button", { name: "Solicitar eliminación", exact: true })
    .click();
  await expect(
    page.getByText("Tu cuenta fue eliminada.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByText("Referencia: aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Solicitar revisión manual",
      exact: true,
    }),
  ).toHaveCount(0);
  await expect
    .poll(async () => {
      const state = await (await request.get(backend + "/__control")).json();
      return state.calls.some(
        (c: { path: string }) => c.path === "/auth/v1/logout",
      );
    })
    .toBeTruthy();
  await page.goto("/cuenta");
  await expect(
    page.getByRole("button", { name: "Ingresar a Vendame", exact: true }),
  ).toBeVisible();
});

test("deletion reload restores existing requests without submitting or processing again", async ({
  page,
  request,
}) => {
  await request.post(backend + "/__control", {
    data: {
      deletion: {
        id: "existing-reference",
        status: "pending",
        readiness: { checks: { pending_refunds: 1 } },
        manual_review_status: "reviewed",
        manual_review_response: "Resuelve la devolución pendiente.",
      },
    },
  });
  await login(page);
  await page.goto("/cuenta/eliminar");
  await expect(
    page.getByText("Referencia: existing-reference", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Devoluciones: 1", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Resuelve la devolución pendiente.", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Referencia: existing-reference", { exact: true }),
  ).toBeVisible();
  const state = await (await request.get(backend + "/__control")).json();
  expect(
    state.calls.some(
      (c: { path: string }) =>
        c.path.endsWith("/request_account_deletion_with_reason") ||
        c.path === "/functions/v1/account-deletion",
    ),
  ).toBeFalsy();
});

test("processor failure preserves the deletion reference and retries without duplicating requests", async ({
  page,
  request,
}) => {
  await request.post(backend + "/__control", {
    data: { deletionProcessFails: true },
  });
  await openDeletion(page);
  await page
    .getByRole("button", { name: "Solicitar eliminación", exact: true })
    .click();
  await expect(page.locator('.account-danger [role="alert"]')).toContainText(
    "La solicitud está guardada.",
  );
  await expect(
    page.getByText("Referencia: aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", {
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Volver a comprobar", exact: true })
    .click();
  await expect(page.locator('.account-danger [role="alert"]')).toContainText(
    "La solicitud está guardada.",
  );
  const state = await (await request.get(backend + "/__control")).json();
  expect(
    state.calls.filter((c: { path: string }) =>
      c.path.endsWith("/request_account_deletion_with_reason"),
    ),
  ).toHaveLength(1);
  expect(
    state.calls.filter(
      (c: { path: string }) => c.path === "/functions/v1/account-deletion",
    ),
  ).toHaveLength(2);
});

test("unavailable deletion state blocks submitting a new request", async ({
  page,
  request,
}) => {
  await request.post(backend + "/__control", {
    data: { deletionReadFails: true },
  });
  await login(page);
  await page.goto("/cuenta/eliminar");
  await expect(page.locator('.account-danger [role="alert"]')).toContainText(
    "No se pudo consultar el estado.",
  );
  await expect(
    page.getByRole("button", { name: "Solicitar eliminación", exact: true }),
  ).toHaveCount(0);
  const state = await (await request.get(backend + "/__control")).json();
  expect(
    state.calls.some((c: { path: string }) =>
      c.path.endsWith("/request_account_deletion_with_reason"),
    ),
  ).toBeFalsy();
});

test("processing deletion offers rechecks without claiming completion or offering manual review", async ({
  page,
  request,
}) => {
  await request.post(backend + "/__control", {
    data: { deletionProcessing: true },
  });
  await openDeletion(page);
  await page
    .getByRole("button", { name: "Solicitar eliminación", exact: true })
    .click();
  await expect(
    page.getByText("La eliminación está en proceso.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Volver a comprobar", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", {
      name: "Solicitar revisión manual",
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Tu cuenta fue eliminada.", { exact: false }),
  ).toHaveCount(0);
});

test("legal pages and app-compatible routes remain public and mobile-friendly", async ({
  page,
}) => {
  for (const path of [
    "/legal/compradores",
    "/legal/vendedores",
    "/legal/privacy.html",
    "/legal/delete-account.html",
  ]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
  }
});
test("catalog pagination does not hide the final page after the first 40 products", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, {
    data: { withProducts: true, productCount: 45 },
  });
  await page.goto("/explorar");
  await expect(page.locator(".product-card")).toHaveCount(12);
  for (const expected of [24, 36, 40, 45]) {
    await page
      .getByRole("button", { name: "Descubrir más productos", exact: true })
      .click();
    await expect(page.locator(".product-card")).toHaveCount(expected);
  }
  await expect(
    page.getByRole("button", { name: "Descubrir más productos", exact: true }),
  ).toHaveCount(0);
});
test("seller onboarding uploads private identity and creates the actual store through its RPC", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, {
    data: { role: "seller", hasStore: false },
  });
  await login(page);
  await page.goto("/mi-tienda");
  await expect(
    page.getByRole("heading", {
      name: "Dale un lugar a lo que vendes",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByLabel("Nombre de tu tienda o catálogo", { exact: true })
    .fill("Mi negocio");
  await page
    .getByLabel("Tipo de vendedor", { exact: true })
    .selectOption("casual");
  await page
    .getByLabel("Nombre completo del titular o representante", { exact: true })
    .fill("Persona de contrato");
  await page
    .getByLabel("Descripción", { exact: true })
    .fill("Esta es una descripción de mi nuevo negocio.");
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Ciudad de despacho", exact: true })
    .selectOption("La Paz");
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await page
    .getByLabel("Número de CI y extensión", { exact: true })
    .fill("1234567 LP");
  const photo = await page.screenshot({ type: "png" });
  await page
    .getByLabel("Anverso del carnet (CI)", { exact: true })
    .setInputFiles({
      name: "documento.png",
      mimeType: "image/png",
      buffer: photo,
    });
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await expect(
    page.locator(".onboarding-form").getByRole("alert"),
  ).toContainText("reverso");
  await page
    .getByLabel("Reverso del carnet (CI)", { exact: true })
    .setInputFiles({
      name: "reverso.png",
      mimeType: "image/png",
      buffer: photo,
    });
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await page.getByRole("checkbox", { name: "Efectivo", exact: true }).check();
  await page
    .getByRole("checkbox", { name: /Acepto los términos para vendedores/ })
    .check();
  await page
    .getByRole("button", { name: "Crear mi tienda", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Tu tienda está creada.", exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await page
    .getByRole("button", { name: "Ir a mi tienda", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Todo listo para gestionar tu tienda.",
      exact: true,
    }),
  ).toBeVisible();
  if (
    await page
      .getByRole("button", { name: "Abrir menú de tienda", exact: true })
      .isVisible()
  )
    await page
      .getByRole("button", { name: "Abrir menú de tienda", exact: true })
      .click();
  await page
    .getByRole("navigation", { name: "Panel de tienda" })
    .getByRole("link", { name: "Productos", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Mis productos", exact: true }),
  ).toBeVisible();
  const state = await (await request.get(`${backend}/__control`)).json();
  const call = state.calls.find((c: { path: string }) =>
    c.path.endsWith("/onboard_seller"),
  );
  expect(call.body.p_ci_document_path).toContain("contract-image");
  expect(call.body.p_ci_back_document_path).toContain("contract-image");
  expect(call.body.p_ci_back_document_path).not.toBe(
    call.body.p_ci_document_path,
  );
  expect(call.body.p_accepted_payment_methods).toEqual(["cash"]);
  expect(call.body.p_seller_type).toBe("casual");
});
test("buyer opens an item-scoped dispute from an existing order", async ({
  page,
  request,
}) => {
  await login(page);
  await page.goto(`/compras/${order}`);
  await page.locator("summary").filter({ hasText: "Abrir un reclamo" }).click();
  await page
    .getByLabel("Detalles del problema", { exact: true })
    .fill("El producto llegó con un daño que no estaba descrito.");
  await page.getByLabel("Alcance del reclamo").selectOption("selected_items");
  await page
    .getByRole("checkbox", { name: "Artículo del catálogo", exact: true })
    .check();
  await page
    .getByRole("button", { name: "Abrir un reclamo", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Reclamo y acuerdo directo",
      exact: true,
    }),
  ).toBeVisible();
  const state = await (await request.get(`${backend}/__control`)).json();
  const call = state.calls.find((c: { path: string }) =>
    c.path.endsWith("/open_order_dispute"),
  );
  expect(call.body.p_order_item_ids).toEqual([
    "88888888-8888-4888-8888-888888888888",
  ]);
});
