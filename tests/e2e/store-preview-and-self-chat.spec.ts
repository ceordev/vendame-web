import { test, expect } from "@playwright/test";
import { loginOrderUser } from "./order-helpers";
const backend = "http://127.0.0.1:3200";
const product = "44444444-4444-4444-8444-444444444444";
test.beforeEach(async ({ request }) => {
  await request.post(backend + "/__control", {
    data: { role: "seller", withProducts: true },
  });
});
test("store preview and public storefront show the app's status, location, currency and social links", async ({
  page,
  request,
}) => {
  await request.post(backend + "/__control", {
    data: {
      role: "seller",
      withProducts: true,
      publicStatus: "Nuevos productos cada semana",
      physicalAddress: "Av. Arce 123",
      businessMode: "physical",
      latitude: -16.5,
      longitude: -68.15,
      instagramUrl: "https://instagram.com/tienda-qa",
      facebookUrl: "http://insecure.example",
      websiteUrl: "https://tienda.example.com",
      storeCurrency: "USD",
    },
  });
  await loginOrderUser(page);
  for (const route of [
    "/mi-tienda/vista-previa",
    "/tienda/33333333-3333-4333-8333-333333333333",
  ]) {
    await page.goto(route);
    const root = page;
    await expect(root.getByRole("status")).toContainText(
      "Nuevos productos cada semana",
    );
    await expect(
      root
        .locator(".storefront-details")
        .getByText("Av. Arce 123", { exact: true }),
    ).toBeVisible();
    await expect(root.locator(".storefront-reputation")).toContainText("USD");
    await expect(
      root.getByRole("link", { name: "Instagram", exact: true }),
    ).toHaveAttribute("href", "https://instagram.com/tienda-qa");
    await expect(
      root.getByRole("link", { name: "Sitio web", exact: true }),
    ).toHaveAttribute("href", "https://tienda.example.com/");
    await expect(
      root.getByRole("link", { name: "Facebook", exact: true }),
    ).toHaveCount(0);
  }
});
test("store preview images have bounded dimensions and product text remains visible", async ({
  page,
}) => {
  await loginOrderUser(page);
  await page.goto("/mi-tienda/vista-previa");
  const cards = page.locator(".seller-preview-product");
  await expect(cards).toHaveCount(2);
  for (const card of await cards.all()) {
    await expect(card.locator("h3")).toBeVisible();
    await expect(card.locator(".product-price")).toBeVisible();
    expect(
      await card.evaluate((el) => {
        const img = el.querySelector(".product-image")!.getBoundingClientRect();
        const text = el.querySelector("h3")!.getBoundingClientRect();
        return img.height >= 100 && img.height <= 200 && text.top >= img.bottom;
      }),
    ).toBe(true);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("buyers viewing their own product get management instead of a self chat entry", async ({
  page,
  request,
}) => {
  await loginOrderUser(page);
  await page.goto("/producto/" + product);
  await expect(
    page.getByRole("link", { name: "Gestionar mis productos", exact: true }),
  ).toHaveAttribute("href", "/mi-tienda/productos");
  await expect(
    page.getByRole("button", { name: "Pregúntale al vendedor", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Añadir al carrito", exact: true }),
  ).toBeDisabled();
  const state = await (await request.get(backend + "/__control")).json();
  expect(
    state.calls.some((c: { path: string }) =>
      c.path.endsWith("/get_or_create_conversation"),
    ),
  ).toBe(false);
});
test("a different buyer can still contact the store from a product", async ({
  page,
  request,
}) => {
  await request.post(backend + "/__control", {
    data: { role: "buyer", withProducts: true },
  });
  await loginOrderUser(page);
  await page.goto("/producto/" + product);
  await page
    .getByRole("button", { name: "Pregúntale al vendedor", exact: true })
    .click();
  await expect(page).toHaveURL(/\/mensajes\?conversacion=/);
});
test("legacy self conversations are hidden from the buyers inbox", async ({
  page,
  request,
}) => {
  await request.patch(backend + "/__control", {
    data: { selfConversation: true },
  });
  await loginOrderUser(page);
  await page.goto("/mensajes");
  await expect(
    page.getByRole("heading", {
      name: "Todavía no tienes conversaciones",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator(".chat-compose")).toHaveCount(0);
});
