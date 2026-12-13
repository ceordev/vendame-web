import { test, expect } from "@playwright/test";
import { loginOrderUser, openOrderAction } from "./order-helpers";
const backend = "http://127.0.0.1:3200";
const conversation = "55555555-5555-4555-8555-555555555555";
const proposal = "cccccccc-cccc-4ccc-8ccc-000000000001";
const seller = "22222222-2222-4222-8222-222222222222";
const buyer = "11111111-1111-4111-8111-111111111111";
const order = "77777777-7777-4777-8777-777777777777";
function claim(
  proposedBy = seller,
  status = "pending",
  disputeStatus = "chat_resolution",
) {
  return {
    disputes: [
      {
        id: "dddddddd-dddd-4ddd-8ddd-000000000001",
        status: disputeStatus,
        dispute_resolution_proposals: [
          {
            id: proposal,
            proposed_by: proposedBy,
            status,
            resolution_type: "partial_refund",
            amount: 10,
            notes: "Acordamos devolver diez bolivianos.",
            progress_status: "proposed",
          },
        ],
      },
    ],
    messages: [
      {
        id: "eeeeeeee-eeee-4eee-8eee-000000000001",
        sender_id: proposedBy,
        created_at: "2026-12-08T12:00:01Z",
        message_type: "system_event",
        event_type: "dispute_resolution_proposed",
        event_data: {
          proposal_id: proposal,
          order_id: order,
          resolution_type: "partial_refund",
          currency: "BOB",
          amount: 10,
          notes: "Acordamos devolver diez bolivianos.",
          status: "pending",
        },
        direct_purchase_requests: [],
        custom_offers: [],
      },
    ],
  };
}
test.beforeEach(async ({ request }) => {
  await request.post(backend + "/__control", { data: {} });
});
test("inbox previews and role labels match the app; mobile opens and returns without reading a hidden chat", async ({
  page,
  request,
}, info) => {
  await loginOrderUser(page);
  await page.goto("/mensajes");
  await expect(
    page.getByRole("heading", { name: "Bandeja de mensajes", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".thread-summary small")).toContainText(
    "Último mensaje",
  );
  if (info.project.name === "mobile") {
    await expect(page.locator(".chat-pane")).toBeHidden();
    const state = await (await request.get(backend + "/__control")).json();
    expect(
      state.calls.some((c: { path: string }) =>
        c.path.endsWith("/mark_conversation_read"),
      ),
    ).toBe(false);
    await page.locator(".thread-list button").first().click();
    await expect(page.locator(".chat-pane")).toBeVisible();
    await expect(page.locator(".chat-participant")).toContainText(
      "Vendedor · Estás comprando",
    );
    await page.getByRole("button", { name: "Volver a conversaciones" }).click();
    await expect(page.locator(".thread-list")).toBeVisible();
    await expect(page.locator(".chat-pane")).toBeHidden();
  } else
    await expect(page.locator(".chat-participant")).toContainText(
      "Vendedor · Estás comprando",
    );
});
for (const accept of [true, false])
  test(`a recipient can ${accept ? "accept" : "reject"} a live claim proposal from chat`, async ({
    page,
    request,
  }) => {
    await request.patch(backend + "/__control", { data: claim() });
    await loginOrderUser(page);
    await page.goto("/mensajes?conversacion=" + conversation);
    const title = accept ? "Aceptar propuesta" : "Rechazar propuesta";
    const dialog = await openOrderAction(page, title);
    if (accept)
      await dialog
        .getByLabel("Leí y acepto las condiciones de esta solución.")
        .check();
    await dialog.getByRole("button", { name: title, exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.locator(".chat-resolution-state .chat-status"),
    ).toHaveText(accept ? "Propuesta aceptada" : "Propuesta rechazada");
    await expect(
      page
        .locator(".chat-resolution-state")
        .getByRole("button", { name: "Aceptar propuesta", exact: true }),
    ).toHaveCount(0);
    const state = await (await request.get(backend + "/__control")).json();
    expect(state.disputes[0].dispute_resolution_proposals[0].status).toBe(
      accept ? "accepted" : "rejected",
    );
  });
test("a stale pending event cannot reopen a closed proposal and proposers cannot accept their own agreement", async ({
  page,
  request,
}) => {
  await request.patch(backend + "/__control", { data: claim(buyer) });
  await loginOrderUser(page);
  await page.goto("/mensajes?conversacion=" + conversation);
  await expect(page.locator(".chat-resolution-state")).toContainText(
    "Esperando la respuesta de la otra parte.",
  );
  await expect(
    page.getByRole("button", { name: "Aceptar propuesta", exact: true }),
  ).toHaveCount(0);
  await request.patch(backend + "/__control", {
    data: claim(seller, "accepted", "resolved"),
  });
  await page.reload();
  await expect(page.locator(".chat-resolution-state .chat-status")).toHaveText(
    "Propuesta aceptada",
  );
  await expect(
    page.getByRole("button", { name: "Aceptar propuesta", exact: true }),
  ).toHaveCount(0);
});
test("store chats link to sales, show buyer role and block only messaging", async ({
  page,
  request,
}) => {
  await request.patch(backend + "/__control", {
    data: {
      role: "seller",
      blocked: true,
      request: {
        id: "66666666-6666-4666-8666-666666666666",
        terms_version: 1,
        buyer_accepted_version: 1,
        status: "approved",
        order_id: order,
        direct_purchase_request_items: [],
        currency_code: "BOB",
        products: { title: "Producto de contrato" },
      },
    },
  });
  await loginOrderUser(page);
  await page.goto("/mensajes?conversacion=" + conversation);
  await expect(page.locator(".chat-participant")).toContainText(
    "Comprador · Estás atendiendo como tienda",
  );
  await expect(
    page.getByRole("link", { name: "Ver pedido confirmado", exact: true }),
  ).toHaveAttribute("href", "/ventas/" + order);
  await expect(page.locator(".chat-compose")).toHaveCount(0);
  await expect(
    page.getByText("El usuario está bloqueado.", { exact: false }),
  ).toBeVisible();
});
for (const storedSeparately of [false, true])
  test(`claim evidence is available as protected images inside the chat card: separate=${storedSeparately}`, async ({
    page,
    request,
  }) => {
    const data = claim();
    await request.patch(backend + "/__control", {
      data: {
        disputeEvidence: storedSeparately
          ? [
              {
                dispute_id: "dddddddd-dddd-4ddd-8ddd-000000000001",
                image_url: backend + "/v1/private/proofs/evidence.jpg",
              },
            ]
          : [],
        messages: [
          {
            ...data.messages[0],
            event_type: "dispute_opened",
            event_data: {
              order_id: order,
              dispute_id: "dddddddd-dddd-4ddd-8ddd-000000000001",
              reason: "wrongItem: Recibí otro producto",
              evidence_urls: storedSeparately
                ? []
                : ["http://127.0.0.1:3200/v1/private/proofs/evidence.jpg"],
            },
          },
        ],
      },
    });
    await loginOrderUser(page);
    await page.goto("/mensajes?conversacion=" + conversation);
    await expect(
      page.getByRole("img", { name: "Evidencia del reclamo 1", exact: true }),
    ).toBeVisible();
    await expect(page.locator(".chat-evidence a")).toHaveAttribute(
      "href",
      /^blob:/,
    );
  });
test("sent messages update their read receipt when the other participant reads them", async ({
  page,
  request,
}) => {
  const message = {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000001",
    sender_id: buyer,
    content: "Mensaje para coordinar la compra",
    is_read: false,
    created_at: "2026-12-08T12:00:01Z",
    direct_purchase_requests: [],
    custom_offers: [],
  };
  await request.patch(backend + "/__control", {
    data: { messages: [message] },
  });
  await loginOrderUser(page);
  await page.goto("/mensajes?conversacion=" + conversation);
  await expect(page.locator(".chat-bubble.mine .chat-read")).toHaveText(
    "Enviado",
  );
  await request.patch(backend + "/__control", {
    data: { messages: [{ ...message, is_read: true }] },
  });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.locator(".chat-bubble.mine .chat-read")).toHaveText(
    "Leído",
  );
});
