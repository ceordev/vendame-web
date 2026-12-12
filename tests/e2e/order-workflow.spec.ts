import {
  test,
  expect,
  type Page,
  type APIRequestContext,
  type Browser,
} from "@playwright/test";
const backend = "http://127.0.0.1:3200";
const order = "77777777-7777-4777-8777-777777777777";
const seller = "22222222-2222-4222-8222-222222222222";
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
async function actor(
  browser: Browser,
  request: APIRequestContext,
  role: string,
) {
  await request.patch(backend + "/__control", { data: { role } });
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page);
  await page.goto(
    `${role === "seller" ? "/mi-tienda/ventas" : "/compras"}/${order}`,
  );
  await expect(
    page.getByRole("heading", { name: "Pedido #77777777" }),
  ).toBeVisible();
  return { context, page };
}
async function action(
  page: Page,
  name: string,
  values: Record<string, string> = {},
) {
  const details = page
    .locator("details")
    .filter({ has: page.locator("summary", { hasText: name }) });
  await details.locator("summary").click();
  for (const [field, value] of Object.entries(values))
    await details.locator(`[name="${field}"]`).fill(value);
  const checkboxes = details.locator("input[type=checkbox][required]");
  for (const checkbox of await checkboxes.all()) await checkbox.check();
  await details.getByRole("button", { name, exact: true }).click();
  await expect(details.getByRole("alert")).toHaveCount(0);
}
test.beforeEach(async ({ request }) => {
  await request.post(backend + "/__control", { data: {} });
});

for (const [method, local, label] of [
  ["carrier", "home_delivery", "Pedido despachado"],
  ["local_delivery", "home_delivery", "En camino para entrega local"],
  ["local_delivery", "store_pickup", "Listo para recojo en tienda"],
  ["pickup", "home_delivery", "Listo para el encuentro en persona"],
])
  test(`dispatch, chat tracking and final receipt: ${method}/${local}`, async ({
    page,
    request,
  }) => {
    await request.post(backend + "/__control", {
      data: {
        role: "seller",
        orderStatus: "payment_received",
        deliveryMethod: method,
        localDeliveryMode: local,
      },
    });
    await login(page);
    await page.goto(`/mi-tienda/ventas/${order}`);
    const details = page
      .locator("details")
      .filter({ hasText: "Registrar despacho o entrega" });
    await details.locator("summary").click();
    if (
      method === "carrier" ||
      (method === "local_delivery" && local === "home_delivery")
    )
      await details.locator("[name=carrier]").fill("Servicio de entrega");
    await details.locator("[name=estimate]").fill("Mañana de 10 a 12");
    if (method === "carrier") {
      await details.locator("[name=tracking]").fill("GUIA-2026");
      const photo = await page.screenshot();
      for (const name of ["package", "label"])
        await details.locator(`[name=${name}]`).setInputFiles({
          name: "prueba.png",
          mimeType: "image/png",
          buffer: photo,
        });
    }
    await details
      .getByRole("button", {
        name: "Registrar despacho o entrega",
        exact: true,
      })
      .click();
    await expect(
      page
        .locator(".order-timeline")
        .getByRole("heading", { name: label, exact: true }),
    ).toBeVisible();
    await expect(
      page.locator("summary").filter({ hasText: "Solicitar cancelación" }),
    ).toHaveCount(0);
    await page
      .getByRole("button", { name: "Abrir conversación del pedido" })
      .click();
    const card = page
      .locator(".order-event-card")
      .filter({ has: page.getByRole("heading", { name: label, exact: true }) });
    await expect(card).toBeVisible();
    await expect(card).toContainText("Mañana de 10 a 12");
    await expect(
      card.getByRole("link", { name: "Ver seguimiento" }),
    ).toHaveAttribute("href", `/mi-tienda/ventas/${order}`);
    await page.reload();
    await expect(card).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
  });

test("cancellation keeps the order visible until the seller refunds and the buyer confirms", async ({
  browser,
  request,
}) => {
  await request.post(backend + "/__control", {
    data: { orderStatus: "payment_received" },
  });
  let session = await actor(browser, request, "buyer");
  await action(session.page, "Solicitar cancelación", {
    reason: "Cambio de planes de entrega",
  });
  await expect(
    session.page.getByText("La cancelación está registrada.", { exact: false }),
  ).toBeVisible();
  await expect(
    session.page.locator("summary").filter({ hasText: "Ocultar de mi lista" }),
  ).toHaveCount(0);
  await session.context.close();
  session = await actor(browser, request, "seller");
  await action(session.page, "Registrar reembolso de cancelación", {
    reference: "TRANSFER-79",
  });
  await expect(session.page.getByText("Referencia: TRANSFER-79")).toBeVisible();
  await session.context.close();
  session = await actor(browser, request, "buyer");
  await action(session.page, "Confirmar reembolso recibido");
  await expect(
    session.page.locator("summary").filter({ hasText: "Ocultar de mi lista" }),
  ).toBeVisible();
  await session.page
    .getByRole("button", { name: "Abrir conversación del pedido" })
    .click();
  for (const title of [
    "Pedido cancelado",
    "Reembolso de cancelación enviado",
    "Reembolso de cancelación recibido",
    "Pedido reembolsado",
  ])
    await expect(
      session.page.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
  await session.page.reload();
  await expect(session.page.locator(".order-event-card")).toHaveCount(4);
  await session.context.close();
});

const flows = [
  {
    type: "full_refund_no_return",
    needsReturn: false,
    steps: [
      ["seller", "Registrar reembolso enviado", "refund_sent"],
      ["buyer", "Confirmar dinero recibido", "completed"],
    ],
  },
  {
    type: "partial_refund",
    needsReturn: false,
    steps: [
      ["seller", "Registrar reembolso enviado", "refund_sent"],
      ["buyer", "Confirmar dinero recibido", "completed"],
    ],
  },
  {
    type: "return_full_refund",
    needsReturn: true,
    steps: [
      ["buyer", "Registrar devolución", "return_shipped"],
      ["seller", "Confirmar producto devuelto recibido", "return_received"],
      ["seller", "Registrar reembolso enviado", "refund_sent"],
      ["buyer", "Confirmar dinero recibido", "completed"],
    ],
  },
  {
    type: "replacement",
    needsReturn: false,
    steps: [
      ["seller", "Registrar envío del reemplazo", "replacement_shipped"],
      ["buyer", "Confirmar reemplazo recibido", "completed"],
    ],
  },
  {
    type: "replacement",
    needsReturn: true,
    steps: [
      ["buyer", "Registrar devolución", "return_shipped"],
      ["seller", "Confirmar producto devuelto recibido", "return_received"],
      ["seller", "Registrar envío del reemplazo", "replacement_shipped"],
      ["buyer", "Confirmar reemplazo recibido", "completed"],
    ],
  },
  {
    type: "other",
    needsReturn: false,
    steps: [
      ["seller", "Registrar acuerdo cumplido", "fulfillment_reported"],
      ["buyer", "Confirmar acuerdo cumplido", "completed"],
    ],
  },
];
for (const flow of flows)
  test(`claim agreement through closure: ${flow.type}, return=${flow.needsReturn}`, async ({
    browser,
    request,
  }) => {
    test.setTimeout(120000);
    await request.post(backend + "/__control", {
      data: {
        orderStatus: "shipped",
        disputes: [
          {
            id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
            status: "chat_resolution",
            reason: "Producto diferente al acordado",
            dispute_resolution_proposals: [
              {
                id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
                resolution_type: flow.type,
                replacement_requires_return: flow.needsReturn,
                proposed_by: seller,
                status: "pending",
                notes: "Condiciones acordadas por ambas partes",
                amount: flow.type === "partial_refund" ? 50 : 170,
              },
            ],
          },
        ],
      },
    });
    let session = await actor(browser, request, "buyer");
    await expect(
      session.page
        .locator("summary")
        .filter({ hasText: "Confirmar recepción del pedido" }),
    ).toHaveCount(0);
    await action(session.page, "Aceptar propuesta");
    await expect(
      session.page.getByText("Acuerdo aceptado", { exact: true }),
    ).toBeVisible();
    await session.context.close();
    for (const [role, label, next] of flow.steps) {
      session = await actor(browser, request, role);
      const details = session.page
        .locator("details")
        .filter({ has: session.page.locator("summary", { hasText: label }) });
      await details.locator("summary").click();
      if (await details.locator("[name=reference]").count())
        await details.locator("[name=reference]").fill("REFERENCIA-2026");
      if (await details.locator("[name=details]").count())
        await details
          .locator("[name=details]")
          .fill("Entrega coordinada para mañana a las 10");
      if (await details.locator("[name=restore]").count())
        await details.locator("[name=restore]").selectOption("no");
      await details.locator("input[type=checkbox][required]").check();
      await details.getByRole("button", { name: label, exact: true }).click();
      await expect
        .poll(async () => {
          const state = await (
            await request.get(backend + "/__control")
          ).json();
          return state.disputes[0].dispute_resolution_proposals[0]
            .progress_status;
        })
        .toBe(next);
      if (next === "completed") {
        await expect(
          session.page.getByRole("heading", { name: "Reclamo cerrado" }),
        ).toBeVisible();
        await expect(
          session.page
            .locator("summary")
            .filter({ hasText: "Calificar a la tienda" }),
        ).toBeVisible();
        await session.page
          .getByRole("button", { name: "Abrir conversación del pedido" })
          .click();
        await expect(
          session.page.getByRole("heading", {
            name: "Acuerdo completado",
            exact: true,
          }),
        ).toBeVisible();
        await expect(
          session.page.getByRole("heading", {
            name: "Recepción confirmada por el comprador",
          }),
        ).toHaveCount(0);
        await session.page.reload();
        await expect(session.page.locator(".order-event-card")).toHaveCount(
          flow.steps.length + 2,
        );
      }
      await session.context.close();
    }
  });

test("a completed refund agreement allows reviews, while a refunded cancellation does not", async ({
  page,
  request,
}) => {
  await request.post(backend + "/__control", {
    data: {
      orderStatus: "refunded",
      disputes: [
        {
          id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          status: "closed",
          reason: "Producto recibido con daños",
          dispute_resolution_proposals: [
            {
              id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
              status: "accepted",
              resolution_type: "full_refund_no_return",
              progress_status: "completed",
              amount: 170,
              notes: "Reembolso acordado",
            },
          ],
        },
      ],
    },
  });
  await login(page);
  await page.goto(`/compras/${order}`);
  await action(page, "Calificar a la tienda", {
    comment: "La tienda resolvió el reclamo y recibí el dinero.",
  });
  await expect(
    page.getByRole("heading", { name: "Tu calificación: 5 de 5" }),
  ).toBeVisible();
  await request.patch(backend + "/__control", {
    data: { disputes: [], reviews: [] },
  });
  await page.reload();
  await expect(
    page.locator("summary").filter({ hasText: "Calificar a la tienda" }),
  ).toHaveCount(0);
});

test("opening, proposing and rejecting a claim keeps each card in the chat", async ({
  browser,
  request,
}) => {
  test.setTimeout(90000);
  let session = await actor(browser, request, "buyer");
  await action(session.page, "Abrir un reclamo", {
    reason: "El producto llegó con daños visibles",
  });
  await expect(
    session.page.getByRole("heading", { name: "Reclamo y acuerdo directo" }),
  ).toBeVisible();
  await session.context.close();
  session = await actor(browser, request, "seller");
  await session.page
    .getByLabel("Tipo de solución")
    .selectOption("partial_refund");
  await action(session.page, "Proponer una solución", {
    notes: "Propongo devolver una parte del precio",
    amount: "50",
  });
  await expect(
    session.page.getByText("Esperando la respuesta de la otra parte."),
  ).toBeVisible();
  await expect(
    session.page.locator("summary").filter({ hasText: "Aceptar propuesta" }),
  ).toHaveCount(0);
  await session.context.close();
  session = await actor(browser, request, "buyer");
  await action(session.page, "Rechazar propuesta");
  await expect(session.page.getByLabel("Tipo de solución")).toBeVisible();
  await session.page
    .getByRole("button", { name: "Abrir conversación del pedido" })
    .click();
  for (const title of [
    "Reclamo abierto",
    "Propuesta de solución",
    "Propuesta rechazada",
  ])
    await expect(
      session.page.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
  await session.page.reload();
  await expect(session.page.locator(".order-event-card")).toHaveCount(3);
  await session.context.close();
});

test("a tracking correction keeps its earlier dispatch card and updates the order details", async ({
  page,
  request,
}) => {
  await request.post(backend + "/__control", {
    data: {
      role: "seller",
      deliveryMethod: "pickup",
      shipments: [{ estimated_delivery_text: "Hoy a las 10" }],
      messages: [
        {
          id: "eeeeeeee-eeee-4eee-8eee-999999999999",
          sender_id: seller,
          created_at: "2026-12-12T12:00:00Z",
          message_type: "system_event",
          event_type: "order_shipped",
          event_data: {
            order_id: order,
            delivery_method: "pickup",
            estimated_delivery: "Hoy a las 10",
          },
        },
      ],
    },
  });
  await login(page);
  await page.goto(`/mi-tienda/ventas/${order}`);
  await action(page, "Actualizar seguimiento", { estimate: "Mañana a las 11" });
  await expect(
    page
      .locator(".order-timeline")
      .getByRole("heading", { name: "Seguimiento actualizado" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Abrir conversación del pedido" })
    .click();
  await expect(page.locator(".order-event-card")).toHaveCount(2);
  await expect(
    page.locator(".order-event-card").filter({ hasText: "Hoy a las 10" }),
  ).toHaveCount(1);
  await expect(
    page.locator(".order-event-card").filter({ hasText: "Mañana a las 11" }),
  ).toHaveCount(1);
});
