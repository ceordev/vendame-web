import { test, expect } from "@playwright/test";
import { loginOrderUser } from "./order-helpers";
const backend = "http://127.0.0.1:3200";
test.beforeEach(async ({ request }) => {
  await request.post(backend + "/__control", { data: {} });
});
test("the payment-holder warning is for the buyer and stays out of the sellers chat", async ({
  page,
  request,
}) => {
  await loginOrderUser(page);
  await page.goto(
    "/mensajes?conversacion=55555555-5555-4555-8555-555555555555",
  );
  await expect(page.locator(".payment-identity")).toContainText(
    "Titular verificado para cobros",
  );
  await page.evaluate(() => localStorage.clear());
  await request.post(backend + "/__control", { data: { role: "seller" } });
  await loginOrderUser(page);
  await page.goto(
    "/mi-tienda/mensajes?conversacion=55555555-5555-4555-8555-555555555555",
  );
  await expect(page.locator(".chat-messages")).toBeVisible();
  await expect(page.locator(".payment-identity")).toHaveCount(0);
});
test("the message icon is private and the stores badge counts only its selling conversations", async ({
  page,
  request,
}) => {
  await page.goto("/explorar");
  await expect(page.locator("header .message-indicator")).toHaveCount(0);
  await request.patch(backend + "/__control", {
    data: { role: "seller", unreadTotal: 7, unreadBuyer: 5, unreadSeller: 2 },
  });
  await loginOrderUser(page);
  await page.goto("/mi-tienda");
  await expect(page.locator("header .message-indicator")).toHaveAccessibleName(
    "Mis mensajes (2 sin leer)",
  );
  await expect(
    page.locator('nav[aria-label="Panel de tienda"] .message-unread-badge'),
  ).toHaveText("2");
  await page.goto("/explorar");
  await expect(page.locator("header .message-indicator")).toHaveAccessibleName(
    "Mis mensajes (7 sin leer)",
  );
  await page.setViewportSize({ width: 320, height: 740 });
  await expect
    .poll(() =>
      page
        .locator("header.header")
        .evaluate((header) => header.scrollWidth <= innerWidth),
    )
    .toBe(true);
});
test("new unread counts refresh without navigation and clear after opening the conversation", async ({
  page,
  request,
}) => {
  await loginOrderUser(page);
  await page.goto("/explorar");
  const icon = page.locator("header .message-indicator");
  await expect(icon).toHaveAccessibleName("Mis mensajes");
  await request.patch(backend + "/__control", {
    data: { unreadTotal: 3, inboxUnread: 3, messageRead: false },
  });
  await expect(icon).toHaveAccessibleName("Mis mensajes (3 sin leer)", {
    timeout: 35000,
  });
  await icon.click();
  if (test.info().project.name === "mobile")
    await page.locator(".thread-list button").first().click();
  await expect(page.locator(".chat-messages")).toBeVisible();
  await expect(icon).toHaveAccessibleName("Mis mensajes");
  await expect(page.locator(".thread-list .unread-badge")).toHaveCount(0);
});
test("failed read receipts keep the notification until they succeed", async ({
  page,
  request,
}) => {
  await request.patch(backend + "/__control", {
    data: {
      unreadTotal: 2,
      inboxUnread: 2,
      markReadFails: true,
      messageRead: false,
    },
  });
  await loginOrderUser(page);
  await page.goto(
    "/mensajes?conversacion=55555555-5555-4555-8555-555555555555",
  );
  await expect(page.locator("header .message-indicator")).toHaveAccessibleName(
    "Mis mensajes (2 sin leer)",
  );
  await request.patch(backend + "/__control", {
    data: { markReadFails: false },
  });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.locator("header .message-indicator")).toHaveAccessibleName(
    "Mis mensajes",
  );
});
