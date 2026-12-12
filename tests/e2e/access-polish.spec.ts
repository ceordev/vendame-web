import { test, expect, type Page } from "@playwright/test";
const backend = "http://127.0.0.1:3200";
const product = "44444444-4444-4444-8444-444444444444";
test.beforeEach(async ({ request }) => {
  await request.post(`${backend}/__control`, { data: { withProducts: true } });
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
}
async function fillRegistration(page: Page) {
  await page.goto("/cuenta");
  await page.getByRole("button", { name: "Regístrate", exact: true }).click();
  await page
    .getByLabel("Nombre completo", { exact: true })
    .fill("Persona Contrato");
  await page
    .getByRole("combobox", { name: "Ciudad", exact: true })
    .selectOption("La Paz");
  await page.getByLabel("Celular", { exact: true }).fill("70000000");
  await page
    .getByLabel("Correo electrónico", { exact: true })
    .fill("persona@example.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("Password123");
  await page
    .getByLabel("Confirma tu contraseña", { exact: true })
    .fill("Password123");
}

test("header excludes the promotional strip and craft shortcut but keeps its category", async ({
  page,
}) => {
  await page.goto("/explorar");
  await expect(page.locator(".product-card")).toHaveCount(2);
  await expect(page.locator(".topbar")).toHaveCount(0);
  await expect(
    page.getByText("Tus próximos hallazgos empiezan aquí.", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page
      .getByRole("navigation", { name: "Navegación principal" })
      .getByRole("link", { name: /Artesanía/ }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Artesanía y diseño", exact: true }),
  ).toBeVisible();
});

test("guests cannot see or use favorites even with an old local list", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "vendame-favorites",
      '["44444444-4444-4444-8444-444444444444"]',
    ),
  );
  await page.goto("/explorar");
  await expect(page.locator(".product-card")).toHaveCount(2);
  await expect(page.getByRole("link", { name: /Favoritos \(/ })).toHaveCount(0);
  await expect(page.locator(".favorite-button")).toHaveCount(0);
  await page.goto(`/producto/${product}`);
  await expect(page.locator(".favorite-button")).toHaveCount(0);
  await page.goto("/favoritos");
  await expect(
    page.getByRole("heading", { name: "Ingresa para guardar tus favoritos" }),
  ).toBeVisible();
  await expect(page.locator(".product-card")).toHaveCount(0);
});

test("signed-in favorites have keyboard-dismissable tooltips and survive navigation", async ({
  page,
}) => {
  await login(page);
  await expect(
    page.getByRole("heading", { name: "Hola, Persona" }),
  ).toBeVisible();
  await page.goto("/explorar");
  const favoriteLink = page.getByRole("link", { name: /Favoritos \(/ });
  await favoriteLink.focus();
  await expect(page.getByRole("tooltip")).toHaveText("Mis favoritos");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await page
    .getByRole("button", {
      name: "Guardar en favoritos: Artículo del catálogo",
      exact: true,
    })
    .click();
  await page.goto("/favoritos");
  await expect(page.locator(".product-card")).toHaveCount(1);
  await page.reload();
  await expect(page.locator(".product-card")).toHaveCount(1);
});

test("password fields have a visible border before focus and visibility controls", async ({
  page,
}) => {
  await page.goto("/cuenta");
  const password = page.getByLabel("Contraseña", { exact: true });
  await expect(password).toHaveCSS("border-top-width", "1px");
  await expect(password).toHaveCSS("border-top-style", "solid");
  await expect(password).toHaveAttribute("type", "password");
  await page
    .getByRole("button", { name: "Mostrar contraseña", exact: true })
    .click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Regístrate", exact: true }).click();
  await expect(password).toHaveCSS("border-top-width", "1px");
  await expect(
    page.getByRole("link", { name: "Verificar mi correo", exact: true }),
  ).toHaveCount(0);
});

test("registration requires every valid field and accepted terms before enabling submit", async ({
  page,
  request,
}) => {
  await page.goto("/cuenta");
  await page.getByRole("button", { name: "Regístrate", exact: true }).click();
  const create = page.getByRole("button", {
    name: "Crear mi cuenta",
    exact: true,
  });
  await expect(create).toBeDisabled();
  await fillRegistration(page);
  await expect(create).toBeDisabled();
  await page.locator("input[name=terms]").check();
  await expect(create).toBeEnabled();
  await page.getByLabel("Correo electrónico", { exact: true }).fill("invalid");
  await expect(create).toBeDisabled();
  await page
    .getByLabel("Correo electrónico", { exact: true })
    .fill("persona@example.test");
  await page.getByLabel("Celular", { exact: true }).fill("123");
  await expect(create).toBeDisabled();
  await page.getByLabel("Celular", { exact: true }).fill("70000000");
  await page
    .getByLabel("Confirma tu contraseña", { exact: true })
    .fill("Different123");
  await expect(create).toBeDisabled();
  await page
    .getByLabel("Confirma tu contraseña", { exact: true })
    .fill("Password123");
  await page.locator("input[name=terms]").uncheck();
  await expect(create).toBeDisabled();
  const state = await (await request.get(`${backend}/__control`)).json();
  expect(
    state.calls.some((c: { path: string }) => c.path === "/auth/v1/signup"),
  ).toBeFalsy();
});

test("an unconfirmed login automatically resends and opens the OTP screen", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, { data: { unconfirmed: true } });
  await login(page);
  await expect(page).toHaveURL(/cuenta\/verificar/);
  await expect(
    page.getByLabel("Código de verificación", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("persona@example.test", { exact: true }),
  ).toBeVisible();
  const state = await (await request.get(`${backend}/__control`)).json();
  expect(
    state.calls.filter((c: { path: string }) => c.path === "/auth/v1/resend"),
  ).toHaveLength(1);
  await page
    .getByLabel("Código de verificación", { exact: true })
    .fill("123456");
  await page
    .getByRole("button", { name: "Verificar código", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Tu correo está confirmado" }),
  ).toBeVisible();
  const verified = await (await request.get(`${backend}/__control`)).json();
  expect(
    verified.calls.filter(
      (call: { path: string }) => call.path === "/functions/v1/welcome-email",
    ),
  ).toHaveLength(1);
});

test("a resend failure still guides an unconfirmed user to verification with retry", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, {
    data: { unconfirmed: true, resendFails: true },
  });
  await login(page);
  await expect(page).toHaveURL(/cuenta\/verificar/);
  await expect(page.locator(".form-error[role=alert]")).toContainText(
    "No se pudo reenviar",
  );
  await expect(
    page.getByLabel("Código de verificación", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Solicitar otro código", exact: true }),
  ).toBeEnabled();
});

test("a database signup failure preserves fields and provides an account-recovery explanation", async ({
  page,
  request,
}) => {
  await request.post(`${backend}/__control`, { data: { signupError: true } });
  await fillRegistration(page);
  await page.locator("input[name=terms]").check();
  await page
    .getByRole("button", { name: "Crear mi cuenta", exact: true })
    .click();
  await expect(page.locator(".form-error[role=alert]")).toContainText(
    "correo y el celular",
  );
  await expect(page.getByLabel("Nombre completo", { exact: true })).toHaveValue(
    "Persona Contrato",
  );
  await expect(page.getByLabel("Celular", { exact: true })).toHaveValue(
    "70000000",
  );
  await expect(
    page.getByText("Database error saving new user", { exact: true }),
  ).toHaveCount(0);
});
