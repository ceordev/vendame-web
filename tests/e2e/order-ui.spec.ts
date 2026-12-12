import { test, expect } from "@playwright/test";
import { openOrderAction, loginOrderUser, chooseOption } from "./order-helpers";
const backend = "http://127.0.0.1:3200";
const order = "77777777-7777-4777-8777-777777777777";
test.beforeEach(async ({ request }) => {
  await request.post(backend + "/__control", { data: {} });
});
test("the history comes first, actions use dialogs and closing preserves the purchase", async ({
  page,
  request,
}) => {
  await loginOrderUser(page);
  await page.goto("/compras/" + order);
  await expect(page.locator(".order-main h2").first()).toHaveText(
    "Historial del pedido",
  );
  await expect(
    page.getByRole("list", { name: "Estados del pedido" }),
  ).toBeVisible();
  await expect(page.locator(".order-main details")).toHaveCount(0);
  await page.screenshot({
    path: `.preview/order-history-${test.info().project.name}.png`,
    fullPage: true,
  });
  const trigger = page.getByRole("button", {
    name: "Confirmar recepción del pedido",
    exact: true,
  });
  const dialog = await openOrderAction(page, "Confirmar recepción del pedido");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  const state = await (await request.get(backend + "/__control")).json();
  expect(state.orderStatus).toBe("shipped");
  await page
    .getByRole("button", { name: "Ver todos los movimientos", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Todos los movimientos del pedido" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Cerrar ventana", exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Ver todos los movimientos",
      exact: true,
    }),
  ).toBeFocused();
});
test("stars require an explicit choice and save keyboard selection at the end of the page", async ({
  page,
  request,
}) => {
  await request.patch(backend + "/__control", {
    data: { orderStatus: "completed" },
  });
  await loginOrderUser(page);
  await page.goto("/compras/" + order);
  const review = page.locator(".order-review");
  await expect(
    review.getByRole("button", { name: "Publicar calificación" }),
  ).toBeDisabled();
  await review.getByRole("radio", { name: "4 estrellas", exact: true }).check();
  await page.keyboard.press("ArrowRight");
  await expect(
    review.getByRole("radio", { name: "5 estrellas", exact: true }),
  ).toBeChecked();
  await expect(
    review
      .getByRole("radio", { name: "5 estrellas", exact: true })
      .locator("..")
      .locator("svg"),
  ).toHaveAttribute("fill", "currentColor");
  await page.screenshot({
    path: `.preview/order-stars-${test.info().project.name}.png`,
    fullPage: true,
  });
  await review
    .getByLabel("Tu experiencia", { exact: true })
    .fill("Una buena experiencia y entrega puntual.");
  await review.getByRole("button", { name: "Publicar calificación" }).click();
  await expect(
    review.getByRole("img", { name: "5 de 5 estrellas" }),
  ).toBeVisible();
  expect(
    await review.evaluate((el) =>
      el.previousElementSibling?.classList.contains("cart-layout"),
    ),
  ).toBe(true);
  expect(
    (await (await request.get(backend + "/__control")).json()).reviews[0]
      .rating,
  ).toBe(5);
});
test("dispatch explains the two documents and no longer presents a guide as delivery confirmation", async ({
  page,
  request,
}) => {
  await request.patch(backend + "/__control", {
    data: { role: "seller", orderStatus: "payment_received" },
  });
  await loginOrderUser(page);
  await page.goto("/mi-tienda/ventas/" + order);
  const dialog = await openOrderAction(page, "Registrar envío");
  await expect(
    dialog.getByLabel("Comprobante del transportista", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByText("Fotografía la guía o el recibo", { exact: false }),
  ).toBeVisible();
  await expect(
    dialog.getByLabel("Foto del paquete preparado", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByText("JPG, PNG o WebP", { exact: false }),
  ).toHaveCount(2);
  await dialog
    .getByLabel("Empresa de transporte", { exact: true })
    .fill("Transporte QA");
  await dialog
    .getByLabel("Número de seguimiento", { exact: true })
    .fill("QA-SIN-ARCHIVOS");
  await dialog
    .getByLabel("Fecha o plazo estimado de entrega", { exact: true })
    .fill("Mañana por la tarde");
  await dialog
    .getByRole("button", { name: "Registrar envío", exact: true })
    .click();
  expect(
    await dialog
      .getByLabel("Comprobante del transportista", { exact: true })
      .evaluate((input) => (input as HTMLInputElement).validity.valueMissing),
  ).toBe(true);
  expect(
    (await (await request.get(backend + "/__control")).json()).calls.some(
      (call: { path: string }) =>
        call.path.endsWith("/mark_order_dispatched_v2"),
    ),
  ).toBe(false);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: ".preview/order-dispatch-" + test.info().project.name + ".png",
    fullPage: false,
  });
});

test("shipping receipts have a direct entry from the history and private image previews", async ({
  page,
  request,
}) => {
  await request.patch(backend + "/__control", {
    data: {
      shipments: [
        {
          carrier: "Transporte QA",
          tracking_number: "QA123",
          package_photo_url: backend + "/v1/private/proofs/package.jpg",
          label_photo_url: backend + "/v1/private/proofs/receipt.jpg",
        },
      ],
    },
  });
  await loginOrderUser(page);
  await page.goto("/compras/" + order);
  await page
    .getByRole("button", { name: "Ver comprobantes de envío (2)", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Comprobantes de envío",
    exact: true,
  });
  await expect(
    dialog.getByRole("img", {
      name: "Comprobante del transportista",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("img", {
      name: "Foto del paquete preparado",
      exact: true,
    }),
  ).toBeVisible();
  await expect(dialog.getByRole("link")).toHaveCount(2);
  await page
    .getByRole("button", { name: "Cerrar ventana", exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Ver comprobantes de envío (2)",
      exact: true,
    }),
  ).toBeFocused();
});

test("closing and reopening an agreement preserves consistent return choices and the draft", async ({
  page,
  request,
}) => {
  await request.patch(backend + "/__control", {
    data: {
      disputes: [
        {
          id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          status: "chat_resolution",
          reason: "wrongItem: Producto distinto",
          dispute_resolution_proposals: [],
        },
      ],
    },
  });
  await loginOrderUser(page);
  await page.goto("/compras/" + order);
  await chooseOption(page, "resolution-type", "replacement");
  let dialog = await openOrderAction(page, "Proponer una solución");
  await dialog
    .getByLabel("El reemplazo requiere devolver el producto original", {
      exact: true,
    })
    .check();
  await dialog
    .getByLabel("Condiciones de la propuesta", { exact: true })
    .fill("Devolveremos el original antes del reemplazo.");
  await dialog.getByRole("button", { name: "Volver", exact: true }).click();
  dialog = await openOrderAction(page, "Proponer una solución");
  await expect(
    dialog.getByLabel("El reemplazo requiere devolver el producto original", {
      exact: true,
    }),
  ).toBeChecked();
  await expect(
    dialog.getByRole("group", {
      name: "Quién cubre el envío de devolución",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    dialog.getByLabel("Condiciones de la propuesta", { exact: true }),
  ).toHaveValue("Devolveremos el original antes del reemplazo.");
});
