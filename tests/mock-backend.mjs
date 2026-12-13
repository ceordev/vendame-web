// Isolated contract backend for browser tests. Never imported by the app.
import { createServer } from "node:http";
const port = 3200;
const origin = `http://127.0.0.1:${port}`;
export const ids = {
  buyer: "11111111-1111-4111-8111-111111111111",
  seller: "22222222-2222-4222-8222-222222222222",
  store: "33333333-3333-4333-8333-333333333333",
  product: "44444444-4444-4444-8444-444444444444",
  conversation: "55555555-5555-4555-8555-555555555555",
  request: "66666666-6666-4666-8666-666666666666",
  order: "77777777-7777-4777-8777-777777777777",
  item: "88888888-8888-4888-8888-888888888888",
  cart: "99999999-9999-4999-8999-999999999999",
};
let state;
function reset(options = {}) {
  state = {
    role: "buyer",
    hasStore: true,
    products: [],
    cart: [],
    calls: [],
    messages: [],
    reviews: [],
    blocked: false,
    orderStatus: "shipped",
    password: "",
    ...options,
  };
  state.request = {
    id: ids.request,
    currency_code: "BOB",
    product_id: ids.product,
    quantity: 1,
    unit_price: 150,
    shipping_amount: 20,
    subtotal: 150,
    total_amount: 170,
    terms_version: 2,
    buyer_accepted_version: 1,
    status: "pending_buyer",
    order_id: null,
    delivery_method: state.deliveryMethod || "carrier",
    local_delivery_mode: state.localDeliveryMode || "home_delivery",
    delivery_notes: "La Paz, entrega acordada por chat",
    products: { title: "Artículo del catálogo" },
    direct_purchase_request_items: [],
  };
  if (state.role === "seller") {
    state.request.terms_version = 1;
    state.request.buyer_accepted_version = 1;
    state.request.status = "pending_seller";
  }
  if (options.withProducts)
    state.products = Array.from({ length: options.productCount || 2 }, (_, i) =>
      product(i),
    );
}
function store() {
  return {
    id: ids.store,
    owner_id: ids.seller,
    name: "Tienda de contrato",
    description: "Descripción del negocio de prueba aislado",
    city: "La Paz / El Alto",
    status: state.storeStatus || "active",
    currency_code: state.storeCurrency || "BOB",
    rating: 0,
    total_reviews: 0,
    payment_recipient_verified: true,
    payment_recipient_name: "Titular de contrato",
    logo_url: null,
    banner_url: null,
    business_mode: state.businessMode || "virtual",
    public_status: state.publicStatus || null,
    physical_address: state.physicalAddress || null,
    latitude: state.latitude ?? null,
    longitude: state.longitude ?? null,
    instagram_url: state.instagramUrl || null,
    facebook_url: state.facebookUrl || null,
    tiktok_url: state.tiktokUrl || null,
    whatsapp_url: state.whatsappUrl || null,
    website_url: state.websiteUrl || null,
  };
}
function product(i = 0) {
  return {
    id:
      i === 0
        ? ids.product
        : `44444444-4444-4444-8444-${String(i).padStart(12, "0")}`,
    title: i === 0 ? "Artículo del catálogo" : `Artículo ${i + 1}`,
    description:
      "Descripción completa para comprobar el contrato del catálogo.",
    price: i === 0 ? 150 : 300 + i,
    category: i === 0 ? "Tecnología" : "Hogar y Muebles",
    condition: "new",
    stock: 10,
    is_visible: true,
    moderation_status: "approved",
    is_unique_item: false,
    available_colors: i === 0 ? ["Negro"] : [],
    shipping_cost: 20,
    allows_national_shipping: true,
    store_id: ids.store,
    stores: store(),
    product_images: [],
    product_variants: [],
    created_at: "2026-12-08T12:00:00Z",
  };
}
function user() {
  const id = state.role === "seller" ? ids.seller : ids.buyer;
  return {
    id,
    aud: "authenticated",
    role: "authenticated",
    email: "persona@example.test",
    email_confirmed_at: "2026-12-08T00:00:00Z",
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: {
      full_name: "Persona de contrato",
      city: "La Paz / El Alto",
      phone: "70000000",
      country_code: state.countryCode || "BO",
    },
    identities: [],
    created_at: "2026-12-08T00:00:00Z",
  };
}
function session(purpose = "login") {
  const payload = {
    sub: user().id,
    aud: "authenticated",
    role: "authenticated",
    exp: Math.floor(Date.now() / 1000) + 3600,
    purpose,
  };
  return {
    access_token: `${Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url")}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.test-signature`,
    refresh_token: "isolated-test-refresh-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: payload.exp,
    user: user(),
  };
}
function order() {
  return {
    id: ids.order,
    buyer_id: ids.buyer,
    store_id: ids.store,
    status: state.orderStatus,
    currency: "BOB",
    subtotal: 150,
    shipping_amount: 20,
    total_amount: 170,
    delivery_method: state.deliveryMethod || "carrier",
    local_delivery_mode: state.localDeliveryMode || "home_delivery",
    delivery_notes: "Entrega acordada",
    created_at: "2026-12-08T12:00:00Z",
    stores: store(),
    order_items: [
      {
        id: ids.item,
        quantity: 1,
        unit_price: 150,
        subtotal: 150,
        products: { title: "Artículo del catálogo", product_images: [] },
      },
    ],
    shipments: state.shipments?.[0] || null,
    order_cancellations: state.cancellations?.[0] || null,
    disputes: state.disputes?.[0] || null,
    store_reviews: state.reviews[0] || null,
    buyer_reviews: null,
  };
}
function message() {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    sender_id: ids.seller,
    content: "Estas son las condiciones del acuerdo.",
    created_at: "2026-12-08T12:10:00Z",
    is_read: state.messageRead || false,
    direct_purchase_requests: state.request,
    custom_offers: state.customOffer || null,
  };
}
function orderEvent(type, data = {}, content = "Actualización registrada") {
  state.messages.push({
    id: `eeeeeeee-eeee-4eee-8eee-${String(state.messages.length).padStart(12, "0")}`,
    sender_id: user().id,
    content,
    created_at: new Date(Date.now() + state.messages.length).toISOString(),
    message_type: "system_event",
    event_type: type,
    event_data: { order_id: ids.order, currency: "BOB", ...data },
    direct_purchase_requests: [],
    custom_offers: [],
  });
}
reset();
const server = createServer(async (req, res) => {
  const url = new URL(req.url, origin);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks);
  let body = {};
  try {
    body = JSON.parse(raw.toString() || "{}");
  } catch {}
  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "Access-Control-Expose-Headers": "Content-Range",
  };
  function send(data, status = 200, extra = {}) {
    res.writeHead(status, {
      ...cors,
      "Content-Type": "application/json",
      ...extra,
    });
    res.end(status === 204 ? "" : JSON.stringify(data));
  }
  function list(rows) {
    const count = rows.length;
    const offset = Number(url.searchParams.get("offset") || 0);
    const limit = Number(url.searchParams.get("limit") || 1000);
    rows = rows.slice(offset, offset + limit);
    if ((req.headers.accept || "").includes("object+json"))
      return send(rows[0] || null);
    send(rows, 200, {
      "Content-Range": `${offset}-${offset + rows.length - 1}/${count}`,
    });
  }
  if (req.method === "OPTIONS") return send({}, 204);
  if (url.pathname === "/__control") {
    if (req.method === "POST") reset(body);
    if (req.method === "PATCH") Object.assign(state, body);
    return send(state);
  }
  state.calls.push({
    path: url.pathname,
    method: req.method,
    body,
    authorization: req.headers.authorization || "",
  });
  if (
    url.pathname === "/auth/v1/recover" ||
    url.pathname === "/auth/v1/resend"
  ) {
    if (url.pathname.endsWith("/resend") && state.resendFails)
      return send(
        { error_code: "over_email_send_rate_limit", msg: "Too many requests" },
        429,
      );
    return send({});
  }
  if (url.pathname === "/auth/v1/verify") {
    if (body.token !== "12345678" && body.token !== "123456")
      return send(
        { error_code: "otp_expired", msg: "Invalid or expired code" },
        403,
      );
    state.unconfirmed = false;
    return send(session(body.type === "recovery" ? "recovery" : "signup"));
  }
  if (url.pathname === "/auth/v1/token")
    return state.unconfirmed
      ? send(
          { error_code: "email_not_confirmed", msg: "Email not confirmed" },
          400,
        )
      : send(session());
  if (url.pathname === "/auth/v1/signup")
    return state.signupError
      ? send(
          {
            code: "unexpected_failure",
            error_code: "unexpected_failure",
            msg: "Database error saving new user",
            message: "Database error saving new user",
          },
          500,
        )
      : send(user());
  if (url.pathname === "/auth/v1/logout") return send({}, 204);
  if (url.pathname === "/auth/v1/user") {
    if (req.method === "PUT") state.password = body.password || "";
    return send(user());
  }
  if (url.pathname === "/functions/v1/welcome-email")
    return send({ status: "sent" });
  if (url.pathname === "/functions/v1/account-deletion") {
    if (!state.deletion || state.deletionProcessFails)
      return send({ error: "DELETION_RETRY_PENDING" }, 503);
    if (
      Object.values(state.deletion.readiness?.checks || {}).some(
        (count) => count > 0,
      )
    )
      return send(state.deletion);
    state.deletion.status = state.deletionProcessing
      ? "processing"
      : "completed";
    return send(state.deletion);
  }
  if (
    state.mediaRedirect &&
    (url.pathname.startsWith("/v1/images/") ||
      url.pathname.startsWith("/v1/private/"))
  ) {
    res.writeHead(state.mediaRedirect, {
      ...cors,
      Location: `${origin}/redirect-destination`,
    });
    return res.end();
  }
  if (url.pathname.startsWith("/v1/images/")) {
    state.mediaUploadCount = (state.mediaUploadCount || 0) + 1;
    return send(
      req.method === "DELETE"
        ? {}
        : {
            path: `${user().id}/contract-image-${state.mediaUploadCount}.jpg`,
            url: `${origin}/v1/private/${url.pathname.split("/").at(-1)}/${user().id}/contract-image-${state.mediaUploadCount}.jpg`,
          },
      req.method === "DELETE" ? 204 : 201,
    );
  }
  if (url.pathname.startsWith("/v1/private/")) {
    res.writeHead(200, { ...cors, "Content-Type": "image/png" });
    return res.end(
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
        "base64",
      ),
    );
  }
  const table = url.pathname.replace("/rest/v1/", "");
  if (table === "store_pickup_points") {
    if (req.method === "GET")
      return list(
        (state.pickupPoints || []).filter(
          (point) =>
            url.searchParams.get("is_active") !== "eq.true" || point.is_active,
        ),
      );
    if (!state.proActive || state.proExpired)
      return send({ code: "42501", message: "Pro required" }, 403);
    if (req.method === "DELETE")
      state.pickupPoints = (state.pickupPoints || []).filter(
        (p) => !url.searchParams.get("id")?.includes(p.id),
      );
    else
      state.pickupPoints = [
        ...(state.pickupPoints || []).filter((p) => p.id !== body.id),
        body,
      ];
    return send(null, 204);
  }
  if (table === "support_messages") {
    if (!state.proActive || state.proExpired)
      return send({ code: "42501", message: "Pro required" }, 403);
    if (req.method === "POST") {
      state.supportMessages ||= [];
      state.supportMessages.push({
        ...body,
        id: crypto.randomUUID(),
        created_at: new Date().toISOString(),
      });
      return send(null, 201);
    }
    return list([...(state.supportMessages || [])].reverse());
  }
  if (table === "products") {
    if (req.method === "POST") {
      const row = { ...product(), ...body, id: ids.product };
      state.products = [row];
      return list([row]);
    }
    if (req.method === "DELETE") {
      state.products = [];
      return send({}, 204);
    }
    let rows = state.products.filter(
      (p) =>
        !url.searchParams.get("id") ||
        (url.searchParams.get("id").startsWith("in.")
          ? url.searchParams.get("id").includes(p.id)
          : p.id === url.searchParams.get("id").replace("eq.", "")),
    );
    for (const key of ["category", "condition"]) {
      const value = url.searchParams.get(key)?.replace("eq.", "");
      if (value) rows = rows.filter((p) => p[key] === value);
    }
    if (url.searchParams.get("title"))
      rows = rows.filter((p) =>
        p.title.toLowerCase().includes(
          url.searchParams
            .get("title")
            .replace(/^ilike\.\%|\%$/g, "")
            .toLowerCase(),
        ),
      );
    if (url.searchParams.get("price"))
      rows = rows.filter(
        (p) =>
          p.price <= Number(url.searchParams.get("price").replace("lte.", "")),
      );
    if (url.searchParams.get("order")?.startsWith("price"))
      rows.sort((a, b) =>
        url.searchParams.get("order").includes("desc")
          ? b.price - a.price
          : a.price - b.price,
      );
    return list(rows);
  }
  if (table === "stores") {
    const owner = url.searchParams.get("owner_id");
    if (owner && (owner.replace("eq.", "") !== ids.seller || !state.hasStore))
      return list([]);
    if (
      url.searchParams.get("status") === "eq.active" &&
      store().status !== "active"
    )
      return list([]);
    return list([store()]);
  }
  if (table === "profiles") return send({}, 204);
  if (table === "wishlist_items") {
    if (req.method === "POST") {
      state.favorites = [body.product_id];
      return send({}, 201);
    }
    if (req.method === "DELETE") {
      state.favorites = [];
      return send({}, 204);
    }
    return list((state.favorites || []).map((product_id) => ({ product_id })));
  }
  if (table === "carts")
    return list(
      state.cart.length
        ? [{ id: ids.cart, store_id: ids.store, stores: store() }]
        : [],
    );
  if (table === "cart_items") {
    if (req.method === "DELETE") {
      state.cart = [];
      return send({}, 204);
    }
    return list(
      state.cart.map((item, i) => ({
        id: `cart-item-${i}`,
        product_id: item.p_product_id,
        quantity: item.p_quantity,
        selected_color: item.p_color,
        variant_id: item.p_variant_id,
        products:
          state.products.find((p) => p.id === item.p_product_id) || null,
      })),
    );
  }
  if (table === "orders") return list([order()]);
  if (table === "conversations")
    return list([
      {
        id: ids.conversation,
        buyer_id: state.selfConversation ? ids.seller : ids.buyer,
        store_id: ids.store,
        stores: store(),
        profiles: { full_name: "Comprador de contrato" },
      },
    ]);
  if (table === "chat_messages") {
    if (req.method === "POST") {
      state.messages.push({
        ...body,
        id: `bbbbbbbb-bbbb-4bbb-8bbb-${String(state.messages.length).padStart(12, "0")}`,
        created_at: new Date().toISOString(),
        direct_purchase_requests: [],
        custom_offers: [],
      });
      return send({}, 201);
    }
    const rows = url.searchParams.has("message_type")
      ? state.messages.filter((row) => row.message_type === "system_event")
      : [...state.messages, message()];
    return list(
      [...rows].sort(
        (a, b) =>
          b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id),
      ),
    );
  }
  if (table === "dispute_evidence")
    return req.method === "GET"
      ? list(state.disputeEvidence || [])
      : send({}, 201);
  if (table === "dispute_resolution_proposals") {
    return list(
      (state.disputes || []).flatMap((dispute) =>
        dispute.dispute_resolution_proposals.map((proposal) => ({
          ...proposal,
          disputes: { status: dispute.status },
        })),
      ),
    );
  }
  if (table.startsWith("rpc/")) {
    const name = table.slice(4);
    switch (name) {
      case "update_custom_offer_status":
        if (!["declined", "cancelled"].includes(body.p_status))
          return send({ message: "Invalid offer status" }, 400);
        if (!state.customOffer || state.customOffer.status !== "pending")
          return send(false);
        if (
          (body.p_status === "declined" && state.role !== "buyer") ||
          (body.p_status === "cancelled" && state.role !== "seller")
        )
          return send({ message: "Offer access denied" }, 403);
        state.customOffer.status = body.p_status;
        return send(true);
      case "get_storefront_availability":
        return send(
          state.hasStore && ["pending", "active"].includes(store().status)
            ? { status: store().status, name: store().name }
            : null,
        );
      case "request_pro_sales_contact":
        if (state.salesFails) return send({ message: "Unavailable" }, 503);
        state.salesRequests ??= [];
        if (!state.salesRequests.length)
          state.salesRequests.push({
            ...body,
            id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          });
        return send(state.salesRequests[0].id);
      case "get_my_pro_offer":
        return send({
          can_subscribe: state.hasStore,
          plan: {
            id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            name: "Véndame Pro",
            price: 79,
            product_limit: 125,
          },
          subscription: null,
        });
      case "get_my_subscription_payment":
        return send(null);
      case "get_public_storefront_offer":
        return send({
          plans: state.plans ?? [
            {
              id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
              name: "Véndame Pro",
              price: 79,
              international_price: 7.99,
              base_price: null,
              discount_type: "none",
              discount_value: 0,
              interval_months: 1,
              product_limit: 125,
              currency: "BOB",
              can_checkout: true,
            },
          ],
          downloads: {
            main: { url: state.mainDownloadUrl ?? null },
            pro: { url: state.proDownloadUrl ?? null },
          },
        });
      case "get_public_store_identities":
        return send([
          { store_id: ids.store, public_display_name: "Tienda de contrato" },
        ]);
      case "get_my_profile":
        return send({
          ...user().user_metadata,
          id: user().id,
          stores: state.role === "seller" && state.hasStore ? store() : null,
        });
      case "get_my_product_quota":
        return send({
          limit: 10,
          used: state.products.length,
          remaining: 10 - state.products.length,
          source: "free",
        });
      case "get_my_seller_pro_access":
        return send({
          has_active_subscription: state.proActive === true,
          plan_name: "Vendame Pro",
          starts_at: new Date(Date.now() - 86400000).toISOString(),
          ends_at: new Date(
            Date.now() + (state.proExpired ? -1000 : 86400000),
          ).toISOString(),
        });
      case "get_seller_pro_analytics":
        if (!state.proActive || state.proExpired)
          return send({ code: "42501", message: "Pro required" }, 403);
        return send({
          sales_count: 3,
          net_product_sales: 450,
          shipping_collected: 30,
          average_order_value: 150,
          unique_customers: 2,
          claim_count: 0,
          series: [{ label: "Hoy", amount: 450, count: 3 }],
          top_products: [],
          delivery_methods: [],
          shipping_cities: [],
        });
      case "update_my_store_pro_profile":
        if (!state.proActive || state.proExpired)
          return send({ code: "42501", message: "Pro required" }, 403);
        state.branding = body;
        return send(null);
      case "get_or_create_priority_support":
        if (!state.proActive || state.proExpired)
          return send({ code: "42501", message: "Pro required" }, 403);
        return send(ids.conversation);
      case "mark_priority_support_read":
        return send(0);
      case "get_or_create_conversation":
        return send(ids.conversation);
      case "get_chat_inbox_page":
        return send({
          rows: [
            {
              id: ids.conversation,
              updated_at: "2026-12-08T12:00:00Z",
              unread_count: state.inboxUnread ?? (state.messageRead ? 0 : 1),
              last_message: { content: "Último mensaje de la conversación" },
            },
          ],
          has_more: false,
          total_unread: 1,
        });
      case "mark_conversation_read":
        if (state.markReadFails) return send({ message: "Read failed" }, 500);
        state.messageRead = true;
        state.unreadTotal = 0;
        state.unreadBuyer = 0;
        state.unreadSeller = 0;
        state.inboxUnread = 0;
        for (const message of state.messages)
          if (message.sender_id !== user().id) message.is_read = true;
        return send(1);
      case "get_my_chat_unread_counts":
        return send({
          total: state.unreadTotal || 0,
          buyer:
            state.unreadBuyer ??
            (state.role === "buyer" ? state.unreadTotal || 0 : 0),
          seller:
            state.unreadSeller ??
            (state.role === "seller" ? state.unreadTotal || 0 : 0),
        });
      case "get_chat_user_block":
      case "get_store_user_block":
        return send(state.blocked);
      case "set_chat_user_block":
      case "set_store_user_block":
        state.blocked = body.p_blocked;
        return send(null);
      case "add_item_to_cart":
        state.cart.push(body);
        return send(null);
      case "clear_my_cart":
        state.cart = [];
        return send(null);
      case "create_cart_purchase_request":
        return send({
          conversation_id: ids.conversation,
          request_id: ids.request,
          created: true,
        });
      case "accept_direct_purchase_terms":
        state.request.buyer_accepted_version = state.request.terms_version;
        state.request.status = "buyer_accepted";
        return send(true);
      case "confirm_direct_purchase_payment_v2":
        if (
          state.role !== "seller" ||
          state.request.buyer_accepted_version !== state.request.terms_version
        )
          return send({ message: "Invalid state" }, 400);
        state.request.status = "approved";
        state.request.order_id = ids.order;
        state.orderStatus = "payment_received";
        orderEvent("order_payment_received");
        return send(ids.order);
      case "complete_delivered_order":
        if (
          state.role !== "buyer" ||
          !["shipped", "delivered"].includes(state.orderStatus) ||
          state.disputes?.some((d) => d.status === "chat_resolution")
        )
          return send({ message: "Invalid state" }, 400);
        state.orderStatus = "completed";
        orderEvent("order_received");
        orderEvent("order_completed");
        return send(null);
      case "submit_order_review":
        state.reviews = [
          {
            rating: body.p_rating,
            comment: body.p_comment,
            reviewer_id: user().id,
          },
        ];
        return send(null);
      case "save_my_product_editor":
        state.products = state.products.map((p) =>
          p.id === body.p_product_id
            ? {
                ...p,
                ...body.p_product,
                moderation_status: "pending",
                product_images: body.p_images.map((url, position) => ({
                  url,
                  position,
                  is_primary: position === 0,
                })),
              }
            : p,
        );
        return send([]);
      case "onboard_seller":
        state.hasStore = true;
        state.role = "seller";
        return send(ids.store);
      case "update_my_store_profile":
        return send(null);
      case "get_my_account_deletion":
        return state.deletionReadFails
          ? send({ message: "Unavailable" }, 503)
          : send(state.deletion || null);
      case "request_account_deletion_with_reason":
        if (state.deletionRequestFails)
          return send({ message: "Unavailable" }, 503);
        state.deletion ||= {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          status: "pending",
          reason: body.p_reason,
          readiness: { checks: state.deletionChecks || {} },
          manual_review_status: "none",
        };
        return send(state.deletion.id);
      case "request_account_deletion_manual_review":
        if (!state.deletion || state.deletion.status !== "pending")
          return send({ message: "Invalid state" }, 400);
        state.deletion.manual_review_status = "requested";
        return send(state.deletion.id);
      case "get_seller_commercial_summary_page":
        return send({
          sales_count: 0,
          merchandise_sales: 0,
          shipping_collected: 0,
          completed_sales: 0,
          refunded_sales: 0,
          has_more: false,
          movements: [],
        });
      case "mark_order_dispatched_v2":
        if (
          state.role !== "seller" ||
          !["payment_received", "processing", "shipped"].includes(
            state.orderStatus,
          )
        )
          return send({ message: "Invalid state" }, 400);
        const dispatchEvent =
          state.orderStatus === "shipped"
            ? "shipment_updated"
            : "order_shipped";
        state.shipments = [
          {
            carrier: body.p_carrier,
            tracking_number: body.p_tracking_number,
            estimated_delivery_text: body.p_estimated_delivery_text,
            delivery_notes: body.p_delivery_notes,
            package_photo_url: body.p_package_photo_url,
            label_photo_url: body.p_label_photo_url,
          },
        ];
        state.orderStatus = "shipped";
        orderEvent(dispatchEvent, {
          delivery_method: body.p_delivery_method,
          local_delivery_mode: body.p_local_delivery_mode,
          carrier: body.p_carrier,
          tracking_number: body.p_tracking_number,
          estimated_delivery: body.p_estimated_delivery_text,
        });
        return send(null);
      case "request_order_cancellation":
        if (!["payment_received", "processing"].includes(state.orderStatus))
          return send({ message: "Invalid state" }, 400);
        state.orderStatus = "cancelled";
        state.cancellations = [
          {
            status: "pending_direct_refund",
            reason: body.p_reason,
            dispute_items: (body.p_order_item_ids || []).map(
              (order_item_id) => ({ order_item_id }),
            ),
            refund_amount: 170,
          },
        ];
        orderEvent("order_cancelled", { reason: body.p_reason, amount: 170 });
        return send({ result: "pending_direct_refund" });
      case "register_direct_cancellation_refund":
        if (
          state.role !== "seller" ||
          state.cancellations?.[0]?.status !== "pending_direct_refund"
        )
          return send({ message: "Invalid state" }, 400);
        Object.assign(state.cancellations[0], {
          direct_refund_reference: body.p_reference,
          direct_refund_sent_at: new Date().toISOString(),
        });
        orderEvent("cancellation_refund_sent", {
          reference: body.p_reference,
          amount: 170,
        });
        return send(null);
      case "confirm_direct_cancellation_refund":
        if (
          state.role !== "buyer" ||
          !state.cancellations?.[0]?.direct_refund_sent_at
        )
          return send({ message: "Invalid state" }, 400);
        Object.assign(state.cancellations[0], {
          status: "completed",
          direct_refund_confirmed_at: new Date().toISOString(),
        });
        state.orderStatus = "refunded";
        orderEvent("order_refunded");
        orderEvent("cancellation_refund_received", { amount: 170 });
        return send(null);
      case "open_order_dispute":
        state.disputes = [
          {
            id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
            status: "chat_resolution",
            reason: body.p_reason,
            dispute_resolution_proposals: [],
          },
        ];
        orderEvent("dispute_opened", {
          reason: body.p_reason,
          scope: body.p_order_item_ids?.length
            ? "selected_items"
            : "whole_order",
          items: body.p_order_item_ids?.length
            ? [{ title: "Artículo del catálogo", quantity: 1 }]
            : [],
        });
        return send(state.disputes[0].id);
      case "propose_dispute_resolution_v2": {
        const dispute = state.disputes[0];
        if (
          dispute.dispute_resolution_proposals.some(
            (p) => p.status === "accepted",
          )
        )
          return send({ message: "Accepted agreement already exists" }, 400);
        for (const p of dispute.dispute_resolution_proposals)
          if (p.status === "pending") {
            p.status = "withdrawn";
            orderEvent("dispute_resolution_withdrawn", {
              proposal_id: p.id,
              resolution_type: p.resolution_type,
              notes: p.notes,
              status: "withdrawn",
            });
          }
        const proposal = {
          id: `cccccccc-cccc-4ccc-8ccc-${String(dispute.dispute_resolution_proposals.length).padStart(12, "0")}`,
          proposed_by: user().id,
          resolution_type: body.p_resolution_type,
          amount: ["full_refund_no_return", "return_full_refund"].includes(
            body.p_resolution_type,
          )
            ? 170
            : body.p_amount,
          notes: body.p_notes,
          status: "pending",
          return_shipping_payer: body.p_return_shipping_payer,
          replacement_requires_return: body.p_replacement_requires_return,
        };
        dispute.dispute_resolution_proposals.push(proposal);
        orderEvent("dispute_resolution_proposed", {
          ...proposal,
          proposal_id: proposal.id,
        });
        return send(proposal.id);
      }
      case "respond_dispute_resolution": {
        const proposal = state.disputes[0].dispute_resolution_proposals.find(
          (p) => p.id === body.p_proposal_id,
        );
        if (
          !proposal ||
          proposal.proposed_by === user().id ||
          proposal.status !== "pending"
        )
          return send({ message: "Invalid state" }, 400);
        proposal.status = body.p_accept ? "accepted" : "rejected";
        if (body.p_accept) proposal.progress_status = "agreement_accepted";
        orderEvent("dispute_resolution_responded", {
          proposal_id: proposal.id,
          status: proposal.status,
        });
        return send(true);
      }
      case "register_dispute_return":
      case "confirm_dispute_return_received_v2":
      case "register_dispute_refund":
      case "register_dispute_replacement_v2":
      case "advance_dispute_resolution":
      case "advance_non_refund_dispute_resolution": {
        if (
          name === "register_dispute_replacement_v2" &&
          state.replacementStockMissing &&
          !body.p_allow_unregistered_stock
        )
          return send({ message: "Insufficient stock" }, 400);
        const proposal = state.disputes[0].dispute_resolution_proposals.find(
          (p) => p.id === body.p_proposal_id,
        );
        const transitions = {
          register_dispute_return: [
            "agreement_accepted",
            "buyer",
            "return_shipped",
          ],
          confirm_dispute_return_received_v2: [
            "return_shipped",
            "seller",
            "return_received",
          ],
          register_dispute_refund: [
            proposal.resolution_type === "return_full_refund"
              ? "return_received"
              : "agreement_accepted",
            "seller",
            "refund_sent",
          ],
          register_dispute_replacement_v2: [
            proposal.replacement_requires_return
              ? "return_received"
              : "agreement_accepted",
            "seller",
            "replacement_shipped",
          ],
          confirm_refund_received: ["refund_sent", "buyer", "completed"],
          confirm_replacement_received: [
            "replacement_shipped",
            "buyer",
            "completed",
          ],
          report_other_fulfilled: [
            "agreement_accepted",
            state.role,
            "fulfillment_reported",
          ],
          confirm_other_completed: [
            "fulfillment_reported",
            proposal.fulfilled_by === ids.buyer ? "seller" : "buyer",
            "completed",
          ],
        };
        const transition = transitions[body.p_action || name];
        if (
          !transition ||
          proposal.status !== "accepted" ||
          proposal.progress_status !== transition[0] ||
          state.role !== transition[1]
        )
          return send({ message: "Invalid state" }, 400);
        proposal.progress_status = transition[2];
        if (body.p_action === "report_other_fulfilled")
          proposal.fulfilled_by = user().id;
        if (name === "register_dispute_refund")
          proposal.refund_reference = body.p_reference;
        if (name === "register_dispute_return")
          proposal.return_tracking = body.p_reference;
        if (name === "register_dispute_replacement_v2")
          proposal.replacement_tracking = body.p_reference;
        if (transition[2] === "completed") {
          state.disputes[0].status = "closed";
          state.orderStatus = [
            "return_full_refund",
            "full_refund_no_return",
          ].includes(proposal.resolution_type)
            ? "refunded"
            : "completed";
          orderEvent(
            state.orderStatus === "refunded"
              ? "order_refunded"
              : "order_completed",
          );
        }
        orderEvent("dispute_resolution_progress", {
          progress_status: transition[2],
          reference: body.p_reference,
          details: body.p_details,
        });
        return send(transition[2]);
      }
      default:
        return send({ message: `Mock contract not implemented: ${name}` }, 404);
    }
  }
  send({ message: "Unknown test endpoint" }, 404);
});
server.listen(port, "127.0.0.1", () =>
  console.log(`Isolated test backend ready on ${origin}`),
);
