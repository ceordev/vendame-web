import {
  loginOrderUser as login,
  openOrderAction,
  chooseOption,
} from "./order-helpers";
import { test, expect } from "@playwright/test";
const backend = "http://127.0.0.1:3200",
  order = "77777777-7777-4777-8777-777777777777";
const codes = {
  buyer: [
    "productNotReceived",
    "wrongItem",
    "itemDamagedOrDefective",
    "counterfeit",
    "other",
  ],
  seller: [
    "buyerUnresponsive",
    "invalidDeliveryInformation",
    "buyerRequestedChange",
    "suspectedFraud",
    "abusiveBehavior",
    "other",
  ],
};
const route = (role: string) =>
  `${role === "buyer" ? "/compras" : "/mi-tienda/ventas"}/${order}`;
const dispute = () => ({
  id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  status: "chat_resolution",
  reason: "wrongItem: El producto recibido es diferente",
  dispute_resolution_proposals: [],
});
for (const role of ["buyer", "seller"] as const) {
  test(`${role} can open every app reason with a whole-order or item scope`, async ({
    page,
    request,
  }) => {
    test.setTimeout(120000);
    await request.post(backend + "/__control", { data: { role } });
    await login(page);
    for (const [index, code] of codes[role].entries()) {
      await request.post(backend + "/__control", { data: { role } });
      await page.goto(route(role));
      const details = await openOrderAction(page, "Abrir un reclamo");
      const select = details.getByRole("group", {
        name: "Motivo del reclamo",
        exact: true,
      });
      await expect(select.locator("input[type=radio]")).toHaveCount(
        codes[role].length,
      );
      expect(
        await select
          .locator("input[type=radio]")
          .evaluateAll((options) =>
            options.map((option) => (option as HTMLInputElement).value),
          ),
      ).toEqual(codes[role]);
      await chooseOption(details, "reasonCode", code);
      const label = await select
        .locator("input:checked")
        .evaluate((input) => input.closest("label")!.textContent!.trim());
      await details
        .getByLabel("Detalles del problema")
        .fill("Descripción del caso para seguimiento");
      const selected = index % 2 === 0;
      if (selected) {
        await chooseOption(details, "scope", "selected_items");
        await details
          .getByRole("button", { name: "Abrir un reclamo", exact: true })
          .click();
        await expect(details.getByRole("alert")).toContainText(
          "Selecciona al menos un producto",
        );
        const state = await (await request.get(backend + "/__control")).json();
        expect(
          state.calls.filter((c: { path: string }) =>
            c.path.endsWith("/open_order_dispute"),
          ),
        ).toHaveLength(0);
        await details
          .getByRole("checkbox", { name: "Artículo del catálogo", exact: true })
          .check();
      }
      await details
        .getByRole("button", { name: "Abrir un reclamo", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Reclamo y acuerdo directo" }),
      ).toBeVisible();
      const state = await (await request.get(backend + "/__control")).json();
      const call = state.calls.find((c: { path: string }) =>
        c.path.endsWith("/open_order_dispute"),
      );
      expect(call.body.p_reason).toBe(
        `${code}: Descripción del caso para seguimiento`,
      );
      expect(call.body.p_order_item_ids).toHaveLength(selected ? 1 : 0);
      await page
        .getByRole("button", { name: "Abrir conversación del pedido" })
        .click();
      const card = page.locator(".order-event-card");
      await expect(
        card.getByRole("heading", { name: "Reclamo abierto" }),
      ).toBeVisible();
      await expect(card).toContainText(label!);
      if (code !== "other") await expect(card).not.toContainText(`${code}:`);
      await page.reload();
      await expect(card).toHaveCount(1);
    }
  });
  test(`${role} proposal fields follow all agreement types and preserve return conditions`, async ({
    page,
    request,
  }) => {
    test.setTimeout(120000);
    await request.post(backend + "/__control", { data: { role } });
    await login(page);
    const kinds = [
      ["full_refund_no_return", false],
      ["partial_refund", false],
      ["return_full_refund", true],
      ["replacement", false],
      ["replacement", true],
      ["other", false],
    ] as const;
    for (const [type, needsReturn] of kinds) {
      await request.post(backend + "/__control", {
        data: { role, disputes: [dispute()] },
      });
      await page.goto(route(role));
      await chooseOption(page, "resolution-type", type);
      const form = await openOrderAction(page, "Proponer una solución");
      if (type === "replacement") {
        const checkbox = form.getByLabel(
          "El reemplazo requiere devolver el producto original",
        );
        await checkbox.check();
        await expect(
          form.getByRole("group", {
            name: "Quién cubre el envío de devolución",
          }),
        ).toBeVisible();
        await expect(checkbox).toBeChecked();
        await checkbox.uncheck();
        await expect(form.locator("[name=payer]")).toHaveCount(0);
        if (needsReturn) await checkbox.check();
      }
      await expect(form.locator("[name=amount]")).toHaveCount(
        type === "partial_refund" ? 1 : 0,
      );
      await expect(
        form.getByRole("group", { name: "Quién cubre el envío de devolución" }),
      ).toHaveCount(needsReturn ? 1 : 0);
      if (type === "partial_refund")
        await form.locator("[name=amount]").fill("50");
      if (needsReturn) await chooseOption(form, "payer", "buyer");
      await form
        .locator("[name=notes]")
        .fill("Condiciones acordadas para resolver este reclamo");
      await form
        .getByRole("button", { name: "Proponer una solución", exact: true })
        .click();
      await expect(
        page.getByText("Esperando la respuesta de la otra parte."),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Aceptar propuesta", exact: true }),
      ).toHaveCount(0);
      const state = await (await request.get(backend + "/__control")).json();
      const call = state.calls.find((c: { path: string }) =>
        c.path.endsWith("/propose_dispute_resolution_v2"),
      );
      expect(call.body.p_resolution_type).toBe(type);
      expect(call.body.p_amount).toBe(type === "partial_refund" ? 50 : null);
      expect(call.body.p_replacement_requires_return).toBe(
        type === "replacement" && needsReturn,
      );
      expect(call.body.p_return_shipping_payer).toBe(
        needsReturn ? "buyer" : null,
      );
      await page
        .getByRole("button", { name: "Abrir conversación del pedido" })
        .click();
      await expect(
        page
          .locator(".order-event-card")
          .getByRole("heading", { name: "Propuesta de solución" }),
      ).toBeVisible();
    }
  });
}

test("replacement stock failure keeps the action open and requires a physical-stock confirmation to retry", async ({
  page,
  request,
}) => {
  await request.post(backend + "/__control", {
    data: {
      role: "seller",
      replacementStockMissing: true,
      disputes: [
        {
          ...dispute(),
          dispute_resolution_proposals: [
            {
              id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
              status: "accepted",
              progress_status: "agreement_accepted",
              resolution_type: "replacement",
              replacement_requires_return: false,
              notes: "Reemplazar el producto",
            },
          ],
        },
      ],
    },
  });
  await login(page);
  await page.goto(route("seller"));
  const form = await openOrderAction(page, "Registrar envío del reemplazo");
  await form.locator("[name=reference]").fill("GUIA-REP");
  await form.locator("[name=details]").fill("Entrega por transporte mañana");
  await form.locator("input[required][type=checkbox]").check();
  await form
    .getByRole("button", { name: "Registrar envío del reemplazo", exact: true })
    .click();
  await expect(form.getByRole("alert")).toBeVisible();
  expect(
    (await (await request.get(backend + "/__control")).json()).messages,
  ).toHaveLength(0);
  await form.locator("[name=unregistered]").check();
  await form
    .getByRole("button", { name: "Registrar envío del reemplazo", exact: true })
    .click();
  await expect(
    page.getByText("Reemplazo en camino", { exact: true }).first(),
  ).toBeVisible();
  const state = await (await request.get(backend + "/__control")).json();
  const attempts = state.calls.filter((c: { path: string }) =>
    c.path.endsWith("/register_dispute_replacement_v2"),
  );
  expect(
    attempts.map(
      (c: { body: { p_allow_unregistered_stock: boolean } }) =>
        c.body.p_allow_unregistered_stock,
    ),
  ).toEqual([false, true]);
  expect(state.messages).toHaveLength(1);
});
