"use client";
import { Tooltip } from "./tooltip";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams, usePathname } from "next/navigation";
import Link from "next/link";
import {
  MessageCircle,
  Send,
  Store,
  Paperclip,
  UserRound,
  ArrowLeft,
  CheckCheck,
  ShieldCheck,
  TriangleAlert,
  Headset,
  Pin,
  Ban,
  Flag,
  ShoppingBag,
  MoreVertical,
  RefreshCw,
  Star,
  X,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { money } from "@/lib/types";
import { first, relationRows } from "@/lib/orders";
import { uploadImage, deleteImage, type UploadedImage } from "@/lib/media";
import { proIsActive } from "@/lib/pro-access";
import { storeBrandStyle } from "@/lib/brand-palette";
import { useShop } from "./providers";
import { OrderAction as ActionForm } from "./action-form";
import { ResolutionResponse } from "./resolution-response";
import { orderEventTitle } from "@/lib/order-events";
import { ProtectedImage } from "./protected-image";
import { OrderEventCard } from "./order-event-card";
import { ProSupport } from "./pro-support";
import { UnreadBadge } from "./message-indicator";
import { ChatLocationsButton } from "./store-locations-modal";
import {
  PurchaseCard,
  OfferCard,
  type PurchaseRequest,
  type CustomOffer,
} from "./purchase-card";
import {
  CustomOfferModal,
  type OfferInventoryProduct,
} from "./custom-offer-modal";
type Thread = {
  id: string;
  name: string;
  buyer_id: string;
  store_id: string;
  owner_id: string;
  unread: number;
  recipient?: string;
  verified: boolean;
  storeCountryCode?: string;
  storeDeliveryOptions?: string[];
  preview: string;
  primaryColor?: string;
  accentColor?: string;
  emphasisColor?: string;
  logoUrl?: string;
  logoPositionX?: number;
  logoPositionY?: number;
  buyerRating?: number;
  buyerReviews?: number;
};
type Message = {
  id: string;
  sender_id: string;
  content: string;
  created_at: string;
  is_read?: boolean;
  image_url?: string;
  message_type?: string;
  event_type?: string;
  event_data?: Record<string, unknown> | null;
  system_order_id?: string;
  products?: {
    id: string;
    title: string;
    price: number;
    stores: { currency_code: string };
  };
  direct_purchase_requests: PurchaseRequest | PurchaseRequest[] | null;
  custom_offers: CustomOffer | CustomOffer[] | null;
};
const PRIORITY_SUPPORT_ID = "__priority_support__";
const messageSelect = `id,sender_id,content,created_at,is_read,image_url,message_type,event_type,event_data,system_order_id,products!chat_messages_referenced_product_id_fkey(id,title,price,stores(currency_code)),direct_purchase_requests(id,currency_code,product_id,quantity,unit_price,shipping_amount,subtotal,total_amount,terms_version,buyer_accepted_version,status,order_id,delivery_method,local_delivery_mode,delivery_city,delivery_address,delivery_notes,preferred_payment_method,preferred_payment_provider,seller_confirmed_at,buyer_marked_paid_at,buyer_payment_method,buyer_payment_provider,buyer_payment_reference,buyer_payment_proof_url,cancelled_by_role,cancellation_reason_code,cancellation_reason_label,cancellation_note,cancelled_at,products(title),direct_purchase_request_items(id,product_title_snapshot,variant_name_snapshot,variant_color_snapshot,quantity,unit_price,subtotal)),custom_offers(id,currency_code,product_id,quantity,unit_price,shipping_amount,total_amount,note,status,expires_at,accepted_order_id,products(title),custom_offer_items(id,product_title_snapshot,variant_name_snapshot,variant_color_snapshot,quantity,unit_price,subtotal))`;
export function Messages() {
  const workspace = usePathname().startsWith("/mi-tienda");
  const { user, hasStore, ready, notice, messageNotifications } = useShop();
  const params = useSearchParams();
  const requestedConversation = params.get("conversacion") || "";
  const requestedProductId = params.get("producto") || "";
  const requestedPayId = params.get("pagar") || "";
  const requestedRole = params.get("rol") || "";
  const requestedSupport = workspace && params.get("soporte") === "1";
  const [mentionedProduct, setMentionedProduct] = useState<{
    id: string;
    title: string;
    price: number;
    currency: string;
    image?: string;
  } | null>(null);
  useEffect(() => {
    if (!requestedProductId || workspace) {
      setMentionedProduct(null);
      return;
    }
    let cancelled = false;
    void Promise.resolve(
      getSupabase()
        ?.from("products")
        .select(
          "id,title,price,product_images(url,position),stores!products_store_id_fkey(currency_code)",
        )
        .eq("id", requestedProductId)
        .maybeSingle(),
    ).then((res) => {
      if (cancelled || !res?.data) return;
      const row = res.data as unknown as {
        id: string;
        title: string;
        price: number;
        product_images?: { url: string; position: number }[];
        stores?: { currency_code?: string } | { currency_code?: string }[];
      };
      const storeRow = Array.isArray(row.stores) ? row.stores[0] : row.stores;
      const imgs = [...(row.product_images || [])].sort(
        (a, b) => a.position - b.position,
      );
      setMentionedProduct({
        id: row.id,
        title: row.title,
        price: Number(row.price || 0),
        currency: storeRow?.currency_code || "BOB",
        image: imgs[0]?.url,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [requestedProductId, workspace]);
  const [prioritySupportStoreId, setPrioritySupportStoreId] = useState<
    string | null
  >(null);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [inboxTab, setInboxTab] = useState<"buyer" | "seller">("buyer");
  useEffect(() => {
    if (!hasStore && inboxTab === "seller") {
      setInboxTab("buyer");
    }
  }, [hasStore, inboxTab]);
  const [active, setActive] = useState(
    requestedSupport ? PRIORITY_SUPPORT_ID : params.get("conversacion") || "",
  );
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [messageError, setMessageError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [blockedByPeer, setBlockedByPeer] = useState(false);
  const [hasPendingOrder, setHasPendingOrder] = useState(false);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [dismissedIdentityToken, setDismissedIdentityToken] = useState<
    string | null
  >(null);
  const composeRef = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    if (!text && composeRef.current) {
      composeRef.current.style.height = "auto";
    }
  }, [text]);
  const [safetyState, setSafetyState] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [mobile, setMobile] = useState<boolean | null>(null);
  const [conversationOpen, setConversationOpen] = useState(
    !!requestedConversation || requestedSupport,
  );
  const [proposals, setProposals] = useState<
    Record<
      string,
      {
        id: string;
        status: string;
        proposed_by: string;
        disputes: { status: string } | { status: string }[];
      }
    >
  >({});
  const [hasOlder, setHasOlder] = useState(false);
  const [claimEvidence, setClaimEvidence] = useState<Record<string, string[]>>(
    {},
  );
  const [olderBusy, setOlderBusy] = useState(false);
  const refreshMessages = useRef<() => Promise<void>>(async () => {});
  const [inventory, setInventory] = useState<OfferInventoryProduct[]>([]);
  const [moreThreads, setMoreThreads] = useState(false);
  const threadCursor = useRef<{
    id: string;
    created_at?: string;
    updated_at?: string;
  } | null>(null);
  const activeRef = useRef(active);
  const hasThreads = useRef(false);
  const loadGeneration = useRef(0);
  useEffect(() => {
    if (workspace) return;
    if (requestedRole === "ventas" && hasStore) {
      setInboxTab("seller");
      setConversationOpen(false);
    } else if (requestedRole === "compras") {
      setInboxTab("buyer");
      setConversationOpen(false);
    }
  }, [requestedRole, workspace, hasStore]);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  useEffect(() => {
    hasThreads.current = threads.length > 0;
  }, [threads.length]);
  const bottom = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const buyerThreads = user
    ? threads.filter((t) => t.owner_id !== user.id)
    : [];
  const sellerThreads = user
    ? threads.filter((t) => t.owner_id === user.id)
    : [];
  const displayedThreads = workspace
    ? threads
    : inboxTab === "seller"
      ? sellerThreads
      : buyerThreads;
  useEffect(() => {
    if (workspace || !requestedConversation || !threads.length) return;
    const target = threads.find((t) => t.id === requestedConversation);
    if (target && user) {
      setInboxTab(target.owner_id === user.id ? "seller" : "buyer");
    }
  }, [workspace, requestedConversation, threads, user]);
  useEffect(() => {
    if (workspace || active === PRIORITY_SUPPORT_ID) return;
    if (active && displayedThreads.some((t) => t.id === active)) return;
    setActive(displayedThreads[0]?.id || "");
  }, [workspace, inboxTab, displayedThreads, active]);
  const thread = threads.find((t) => t.id === active);
  const seller = thread?.owner_id === user?.id;
  const latestMessageByRequestId = (() => {
    const map = new Map<string, string>();
    for (const msg of messages) {
      const reqs = relationRows(msg.direct_purchase_requests);
      for (const req of reqs) {
        map.set(req.id, msg.id);
      }
    }
    return map;
  })();
  const latestPurchaseRequestId = (() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const reqs = relationRows(messages[i].direct_purchase_requests);
      if (reqs.length > 0) return reqs[reqs.length - 1].id;
    }
    return "initial";
  })();
  useEffect(() => {
    if (!active || active === PRIORITY_SUPPORT_ID) {
      setDismissedIdentityToken(null);
      return;
    }
    try {
      const saved = window.localStorage.getItem(
        `vendame_holder_banner_dismissed_${active}`,
      );
      setDismissedIdentityToken(saved);
    } catch {
      setDismissedIdentityToken(null);
    }
  }, [active, latestPurchaseRequestId]);
  const showIdentityBanner =
    !seller &&
    thread?.buyer_id === user?.id &&
    Boolean(thread?.recipient) &&
    dismissedIdentityToken !== latestPurchaseRequestId;
  function dismissIdentityBanner() {
    if (!active) return;
    setDismissedIdentityToken(latestPurchaseRequestId);
    try {
      window.localStorage.setItem(
        `vendame_holder_banner_dismissed_${active}`,
        latestPurchaseRequestId,
      );
    } catch {
      // ignore storage errors
    }
  }
  const chatBrandStyle =
    thread && active !== PRIORITY_SUPPORT_ID
      ? storeBrandStyle({
          primaryColor: thread.primaryColor,
          accentColor: thread.accentColor,
          emphasisColor: thread.emphasisColor,
        })
      : {};
  const hasChatBrand = Object.keys(chatBrandStyle).length > 0;
  useEffect(() => {
    let cancelled = false;
    if (!workspace || !user) {
      setPrioritySupportStoreId(null);
      return;
    }
    void (async () => {
      try {
        const db = getSupabase()!;
        const pro = await db.rpc("get_my_seller_pro_access");
        if (cancelled) return;
        if (pro.error || !proIsActive(pro.data)) {
          setPrioritySupportStoreId(null);
          return;
        }
        const own = await db
          .from("stores")
          .select("id")
          .eq("owner_id", user.id)
          .maybeSingle();
        if (!cancelled) setPrioritySupportStoreId(own.data?.id || null);
      } catch {
        if (!cancelled) setPrioritySupportStoreId(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [workspace, user]);
  useEffect(() => {
    if (prioritySupportStoreId && requestedSupport) {
      setActive(PRIORITY_SUPPORT_ID);
      setConversationOpen(true);
    } else if (prioritySupportStoreId && !active && !threads.length) {
      setActive(PRIORITY_SUPPORT_ID);
    } else if (!prioritySupportStoreId && active === PRIORITY_SUPPORT_ID) {
      setActive(threads[0]?.id || "");
    }
  }, [prioritySupportStoreId, requestedSupport, active, threads]);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 700px)");
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    let cancelled = false;
    const ids = [
      ...new Set(
        messages
          .filter((m) => m.event_type === "dispute_resolution_proposed")
          .map((m) => m.event_data?.proposal_id)
          .filter(
            (id): id is string =>
              typeof id === "string" && /^[\da-f-]{36}$/i.test(id),
          ),
      ),
    ];
    if (!ids.length) {
      setProposals({});
      return;
    }
    void (async () => {
      try {
        const { data, error } = await getSupabase()!
          .from("dispute_resolution_proposals")
          .select("id,status,proposed_by,disputes(status)")
          .in("id", ids);
        if (!cancelled)
          setProposals(
            error ? {} : Object.fromEntries((data || []).map((p) => [p.id, p])),
          );
      } catch {
        if (!cancelled) setProposals({});
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [messages]);
  useEffect(() => {
    let cancelled = false;
    const ids = [
      ...new Set(
        messages
          .filter((m) => m.event_type === "dispute_opened")
          .map((m) => m.event_data?.dispute_id)
          .filter(
            (id): id is string =>
              typeof id === "string" && /^[\da-f-]{36}$/i.test(id),
          ),
      ),
    ];
    if (!ids.length) {
      setClaimEvidence({});
      return;
    }
    void (async () => {
      try {
        const { data, error } = await getSupabase()!
          .from("dispute_evidence")
          .select("dispute_id,image_url")
          .in("dispute_id", ids);
        if (cancelled) return;
        const grouped: Record<string, string[]> = {};
        if (!error)
          for (const row of data || [])
            (grouped[row.dispute_id] ||= []).push(row.image_url);
        setClaimEvidence(grouped);
      } catch {
        if (!cancelled) setClaimEvidence({});
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [messages]);
  const loadThreads = useCallback(
    async (append = false, background = false) => {
      if (!user) return;
      const generation = ++loadGeneration.current;
      if (!background) setLoading(true);
      setError("");
      try {
        const db = getSupabase()!;
        const { data: page, error } = await db.rpc("get_chat_inbox_page", {
          p_limit: background ? 100 : 40,
          p_before: append
            ? threadCursor.current?.updated_at ||
              threadCursor.current?.created_at ||
              null
            : null,
          p_before_id: append ? threadCursor.current?.id || null : null,
        });
        if (error) throw error;
        const summaries = (page?.rows || []) as {
          id: string;
          created_at?: string;
          updated_at?: string;
          unread_count?: number;
          last_message?: {
            content?: string;
            message_type?: string;
            event_type?: string;
            event_data?: Record<string, unknown>;
          };
        }[];
        const ids = summaries.map((r) => r.id);
        for (const requested of [
          requestedConversation,
          background ? activeRef.current : "",
        ]) {
          if (
            !append &&
            requested &&
            !ids.includes(requested) &&
            /^[\da-f-]{36}$/i.test(requested)
          )
            ids.push(requested);
        }
        if (generation !== loadGeneration.current) return;
        if (!background || !threadCursor.current) {
          setMoreThreads(page?.has_more === true);
          threadCursor.current = summaries.at(-1) || null;
        }
        if (!ids.length) {
          setThreads([]);
          return;
        }
        const { data, error: listError } = await db
          .from("conversations")
          .select(
            "id,buyer_id,store_id,stores!conversations_store_id_fkey(id,owner_id,name,country_code,delivery_options,payment_recipient_name,payment_recipient_verified,logo_url,logo_position_x,logo_position_y,brand_primary_color,brand_accent_color,brand_emphasis_color),profiles!conversations_buyer_id_fkey(full_name,rating,total_reviews)",
          )
          .in("id", ids);
        if (listError) throw listError;
        const { data: identities } = await db.rpc(
          "get_public_store_identities",
          {
            p_store_ids: [...new Set((data || []).map((row) => row.store_id))],
          },
        );
        const rows = (data || []).map((row) => {
          const store = first(
            row.stores as unknown as {
              id: string;
              owner_id: string;
              name: string;
              country_code?: string;
              delivery_options?: string[];
              payment_recipient_name: string;
              payment_recipient_verified: boolean;
              logo_url?: string;
              logo_position_x?: number;
              logo_position_y?: number;
              brand_primary_color?: string;
              brand_accent_color?: string;
              brand_emphasis_color?: string;
            },
          );
          const buyer = first(
            row.profiles as unknown as {
              full_name: string;
              rating?: number | string | null;
              total_reviews?: number | null;
            },
          );
          const publicName = identities?.find(
            (identity: { store_id: string }) =>
              identity.store_id === row.store_id,
          )?.public_display_name;
          return {
            id: row.id,
            buyer_id: row.buyer_id,
            store_id: row.store_id,
            owner_id: store?.owner_id || "",
            name:
              row.buyer_id === user.id
                ? publicName || store?.name || "Tienda"
                : buyer?.full_name || "Comprador",
            unread: summaries.find((s) => s.id === row.id)?.unread_count || 0,
            recipient: store?.payment_recipient_name,
            verified: store?.payment_recipient_verified === true,
            storeCountryCode: store?.country_code,
            storeDeliveryOptions: Array.isArray(store?.delivery_options)
              ? store.delivery_options
              : undefined,
            primaryColor: store?.brand_primary_color,
            accentColor: store?.brand_accent_color,
            emphasisColor: store?.brand_emphasis_color,
            logoUrl: store?.logo_url,
            logoPositionX: Number(store?.logo_position_x || 0),
            logoPositionY: Number(store?.logo_position_y || 0),
            buyerRating: Number(buyer?.rating || 0),
            buyerReviews: Number(buyer?.total_reviews || 0),
            preview: (() => {
              const last = summaries.find((s) => s.id === row.id)?.last_message;
              return last?.message_type === "system_event"
                ? orderEventTitle({ id: "", created_at: "", ...last })
                : last?.content || "Conversación de Vendame";
            })(),
          };
        });
        if (generation !== loadGeneration.current) return;
        const visible = rows.filter(
          (row) =>
            row.buyer_id !== row.owner_id &&
            (!workspace || row.owner_id === user.id),
        );
        visible.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
        setThreads((current) =>
          background
            ? [
                ...visible,
                ...current.filter(
                  (row) => !visible.some((next) => next.id === row.id),
                ),
              ]
            : append
              ? [
                  ...current,
                  ...visible.filter(
                    (row) => !current.some((t) => t.id === row.id),
                  ),
                ]
              : visible,
        );
        setActive((current) =>
          current === PRIORITY_SUPPORT_ID
            ? current
            : background && current
              ? current
              : current && visible.some((t) => t.id === current)
                ? current
                : append
                  ? current
                  : visible[0]?.id || "",
        );
      } catch {
        if (
          generation === loadGeneration.current &&
          (!background || !hasThreads.current)
        )
          setError("No se pudieron cargar tus conversaciones.");
      } finally {
        if (generation === loadGeneration.current) setLoading(false);
      }
    },
    [user, requestedConversation, workspace],
  );
  useEffect(() => {
    if (user) void loadThreads();
    else if (ready) {
      setThreads([]);
      setActive("");
      threadCursor.current = null;
      setLoading(false);
    }
    return () => {
      loadGeneration.current++;
    };
  }, [user, ready, loadThreads]);
  useEffect(() => {
    if (user && messageNotifications.revision > 0)
      void loadThreads(false, true);
  }, [user, messageNotifications.revision, loadThreads]);
  useEffect(() => {
    if (requestedConversation) {
      setActive(requestedConversation);
      setConversationOpen(true);
    }
  }, [requestedConversation]);
  useEffect(() => {
    if (
      !active ||
      active === PRIORITY_SUPPORT_ID ||
      !user ||
      mobile === null ||
      (mobile && !conversationOpen)
    )
      return;
    const db = getSupabase()!;
    let cancelled = false;
    let initialPage = true;
    setMessages([]);
    setOlderBusy(false);
    setBlocked(false);
    setBlockedByPeer(false);
    setHasPendingOrder(false);
    setActionsMenuOpen(false);
    setSafetyState("loading");
    setMessageError("");
    atBottom.current = true;
    async function load() {
      if (cancelled || document.visibilityState !== "visible") return;
      try {
        const { data, error } = await db
          .from("chat_messages")
          .select(messageSelect)
          .eq("conversation_id", active)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(40);
        if (error) throw error;
        if (cancelled) return;
        const rows = (data || []) as unknown as Message[];
        if (initialPage) {
          setHasOlder(rows.length === 40);
          initialPage = false;
        }
        setMessages((current) =>
          [
            ...new Map([...current, ...rows].map((m) => [m.id, m])).values(),
          ].sort(
            (a, b) =>
              a.created_at.localeCompare(b.created_at) ||
              a.id.localeCompare(b.id),
          ),
        );
        setMessageError("");
        if (cancelled || document.visibilityState !== "visible") return;
        const incomingUnread = rows.some(
          (row) => row.sender_id !== user!.id && row.is_read === false,
        );
        const { error: readError } = await db.rpc("mark_conversation_read", {
          p_conversation_id: active,
        });
        if (cancelled) return;
        if (!readError)
          setThreads((current) =>
            current.map((t) => (t.id === active ? { ...t, unread: 0 } : t)),
          );
        if (!readError && incomingUnread) void messageNotifications.refresh();
      } catch {
        if (!cancelled)
          setMessageError(
            "No se pudo actualizar la conversación. Vuelve a intentarlo.",
          );
      }
    }
    async function loadSafety() {
      try {
        const [statusRes, pendingRes] = await Promise.all([
          db.rpc("get_chat_block_status", { p_conversation_id: active }),
          db.rpc("chat_has_pending_order", { p_conversation_id: active }),
        ]);
        if (!cancelled) {
          const payload = (statusRes.data || {}) as {
            blocked_by_me?: boolean;
            blocked_by_peer?: boolean;
          };
          setBlocked(payload.blocked_by_me === true);
          setBlockedByPeer(payload.blocked_by_peer === true);
          setHasPendingOrder(pendingRes.data === true);
          setSafetyState(statusRes.error ? "error" : "ready");
        }
      } catch {
        if (!cancelled) setSafetyState("error");
      }
    }
    const refresh = async () => {
      await Promise.all([load(), loadSafety()]);
    };
    refreshMessages.current = refresh;
    void refresh();
    const channel = db
      .channel(`web-chat-${active}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "chat_messages",
          filter: `conversation_id=eq.${active}`,
        },
        () => void load(),
      )
      .subscribe();
    const timer = setInterval(() => void load(), 15000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      cancelled = true;
      if (refreshMessages.current === refresh)
        refreshMessages.current = async () => {};
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      void db.removeChannel(channel);
    };
  }, [active, user, messageNotifications.refresh, mobile, conversationOpen]);
  useEffect(() => {
    if (atBottom.current)
      bottom.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [messages]);
  useEffect(() => {
    if (!seller || !thread) return;
    let cancelled = false;
    getSupabase()!
      .from("products")
      .select(
        "id,title,price,stock,available_colors,product_variants(id,name,price,stock,available_colors,is_active,position)",
      )
      .eq("store_id", thread.store_id)
      .eq("is_visible", true)
      .eq("moderation_status", "approved")
      .order("title")
      .limit(1000)
      .then(({ data }) => {
        if (!cancelled)
          setInventory((data as unknown as OfferInventoryProduct[]) || []);
      });
    return () => {
      cancelled = true;
    };
  }, [seller, thread?.store_id]);
  async function older() {
    if (
      !active ||
      active === PRIORITY_SUPPORT_ID ||
      !messages.length ||
      olderBusy
    )
      return;
    setOlderBusy(true);
    const before = messages[0];
    const conversation = active;
    const previousHeight = scroller.current?.scrollHeight || 0;
    const previousTop = scroller.current?.scrollTop || 0;
    try {
      const { data, error } = await getSupabase()!
        .from("chat_messages")
        .select(messageSelect)
        .eq("conversation_id", active)
        .or(
          `created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`,
        )
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(40);
      if (error) throw error;
      if (activeRef.current !== conversation) return;
      atBottom.current = false;
      setMessages((current) => [
        ...new Map(
          [...(data as unknown as Message[]).reverse(), ...current].map(
            (message) => [message.id, message],
          ),
        ).values(),
      ]);
      setHasOlder(data?.length === 40);
      requestAnimationFrame(() => {
        if (activeRef.current === conversation && scroller.current)
          scroller.current.scrollTop =
            previousTop + scroller.current.scrollHeight - previousHeight;
      });
    } catch {
      notice("No se pudieron cargar los mensajes anteriores.");
    } finally {
      if (activeRef.current === conversation) setOlderBusy(false);
    }
  }
  async function updated() {
    await refreshMessages.current();
  }
  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (
      !user ||
      !active ||
      active === PRIORITY_SUPPORT_ID ||
      busy ||
      blocked ||
      safetyState !== "ready" ||
      (!text.trim() && !file)
    )
      return;
    setBusy(true);
    const form = event.currentTarget as HTMLFormElement;
    let image: UploadedImage | undefined;
    try {
      if (file) image = await uploadImage(file, "chat", active);
      const { error } = await getSupabase()!
        .from("chat_messages")
        .insert({
          conversation_id: active,
          sender_id: user.id,
          content: text.trim() || null,
          image_url: image?.url || null,
          referenced_product_id: mentionedProduct?.id || null,
          is_read: false,
        });
      if (error) throw error;
      setText("");
      setFile(null);
      setMentionedProduct(null);
      form.reset();
      atBottom.current = true;
      await updated();
    } catch {
      if (image) await deleteImage(image, "chat").catch(() => {});
      notice(
        "No se pudo enviar el mensaje. Conservamos tu texto para reintentarlo.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className={`container messages-viewport-shell${workspace ? " is-seller-workspace" : ""}`}
    >
      <div
        className={`messages-compact-heading${!workspace ? " is-hide-mobile" : ""}`}
      >
        <div>
          <div className="messages-title-row">
            <h1>
              {workspace ? "Conversaciones de tu tienda" : "Mensajes"}
            </h1>
            {workspace && (
              <Tooltip label="Actualizar conversaciones">
                <button
                  type="button"
                  className="seller-refresh-icon-btn"
                  aria-label="Actualizar conversaciones"
                  disabled={loading}
                  onClick={() => {
                    void loadThreads(true);
                    void refreshMessages.current();
                  }}
                >
                  <RefreshCw size={15} />
                </button>
              </Tooltip>
            )}
          </div>
          <p>
            {workspace
              ? "Atiende a tus clientes, confirma acuerdos y da seguimiento a tus ventas."
              : inboxTab === "seller"
                ? "Conversaciones donde estás vendiendo."
                : "Conversaciones con tiendas donde estás comprando."}
          </p>
        </div>
        {!workspace && user && hasStore && (
          <nav
            className="messages-role-tabs"
            aria-label="Separar mensajes por rol"
          >
            <button
              type="button"
              className={inboxTab === "buyer" ? "active" : ""}
              aria-pressed={inboxTab === "buyer"}
              onClick={() => {
                setInboxTab("buyer");
                setConversationOpen(false);
              }}
            >
              <ShoppingBag size={15} aria-hidden="true" />
              Compras
              <UnreadBadge count={messageNotifications.counts.buyer} />
            </button>
            <button
              type="button"
              className={inboxTab === "seller" ? "active" : ""}
              aria-pressed={inboxTab === "seller"}
              onClick={() => {
                setInboxTab("seller");
                setConversationOpen(false);
              }}
            >
              <Store size={15} aria-hidden="true" />
              Ventas
              <UnreadBadge count={messageNotifications.counts.seller} />
            </button>
          </nav>
        )}
      </div>
      {!ready || (loading && user && !threads.length && !prioritySupportStoreId) ? (
        <p className="loading">Cargando conversaciones…</p>
      ) : !user ? (
        <div className="empty-state" data-empty-kind="messages">
          <MessageCircle size={42} />
          <h3>Tus conversaciones empiezan aquí</h3>
          <p>Ingresa para continuar los chats de tu cuenta de Vendame.</p>
          <Link href="/cuenta?next=/mensajes" className="button primary">
            Ingresar para conversar
          </Link>
        </div>
      ) : error ? (
        <div className="empty-state" data-empty-kind="messages">
          <p role="alert">{error}</p>
          <button
            className="button outlined"
            onClick={() => void loadThreads()}
          >
            Reintentar
          </button>
        </div>
      ) : !displayedThreads.length && !prioritySupportStoreId ? (
        <div className="empty-state" data-empty-kind="messages">
          <MessageCircle size={40} />
          <h3>
            {!workspace && inboxTab === "seller"
              ? "Aún no tienes mensajes de venta"
              : "Todavía no tienes conversaciones"}
          </h3>
          <p>
            {workspace || inboxTab === "seller"
              ? "Aquí aparecerán los mensajes y las solicitudes de tus clientes. Comparte tu tienda para que puedan encontrarte."
              : "Abre una publicación y elige “Pregúntale al vendedor”."}
          </p>
          <Link
            href={
              workspace || inboxTab === "seller"
                ? "/mi-tienda/compartir"
                : "/explorar"
            }
            className="button primary"
          >
            {workspace || inboxTab === "seller"
              ? "Compartir mi tienda"
              : "Explorar productos"}
          </Link>
        </div>
      ) : (
        <div className={`inbox ${conversationOpen ? "conversation-open" : ""}`}>
          <aside className="thread-list" aria-label="Conversaciones">
            {workspace && prioritySupportStoreId && (
              <button
                type="button"
                className={`thread-pinned ${active === PRIORITY_SUPPORT_ID ? "selected" : ""}`}
                aria-current={
                  active === PRIORITY_SUPPORT_ID ? "true" : undefined
                }
                disabled={busy}
                onClick={() => {
                  setActive(PRIORITY_SUPPORT_ID);
                  setConversationOpen(true);
                  setText("");
                  setFile(null);
                }}
              >
                <span className="thread-pinned-icon" aria-hidden="true">
                  <Headset size={19} />
                </span>
                <span className="thread-summary">
                  <span className="thread-pinned-title">
                    <strong>Soporte prioritario</strong>
                    <span className="thread-pin-badge">
                      <Pin size={10} aria-hidden="true" />
                      Fijado
                    </span>
                  </span>
                  <small>Equipo Vendame · Canal directo Pro</small>
                </span>
              </button>
            )}
            {displayedThreads.map((t) => (
              <button
                key={t.id}
                className={t.id === active ? "selected" : ""}
                aria-current={t.id === active ? "true" : undefined}
                disabled={busy}
                onClick={() => {
                  setActive(t.id);
                  setConversationOpen(true);
                  setText("");
                  setFile(null);
                }}
              >
                {t.owner_id === user.id ? (
                  <UserRound size={20} />
                ) : (
                  <Store size={20} />
                )}
                <span className="thread-summary">
                  <strong>{t.name}</strong>
                  <small>
                    {t.owner_id === user.id ? "Cliente" : "Tienda"} ·{" "}
                    {t.preview}
                  </small>
                </span>
                {t.unread > 0 && (
                  <b className="unread-badge">
                    {t.unread > 9 ? "9+" : t.unread}
                  </b>
                )}
              </button>
            ))}
            {workspace && prioritySupportStoreId && !threads.length && (
              <p className="thread-list-hint">
                Cuando tus clientes te escriban, sus conversaciones aparecerán
                aquí.
              </p>
            )}
            {moreThreads && (
              <button disabled={loading} onClick={() => void loadThreads(true)}>
                Cargar más conversaciones
              </button>
            )}
          </aside>
          <div
            className={`chat-pane${hasChatBrand ? " branded-chat-pane" : ""}`}
            style={chatBrandStyle}
          >
            {active === PRIORITY_SUPPORT_ID && prioritySupportStoreId ? (
              <>
                <header className="chat-header">
                  <button
                    type="button"
                    className="chat-back"
                    aria-label="Volver a conversaciones"
                    onClick={() => setConversationOpen(false)}
                  >
                    <ArrowLeft size={20} />
                  </button>
                  <div className="chat-participant">
                    <span className="thread-pinned-icon" aria-hidden="true">
                      <Headset size={19} />
                    </span>
                    <div>
                      <strong>Soporte prioritario</strong>
                      <small>Equipo Vendame · Atención directa Pro</small>
                    </div>
                  </div>
                </header>
                <ProSupport storeId={prioritySupportStoreId} embedded />
              </>
            ) : (
              <>
                <header className="chat-header">
              <button
                type="button"
                className="chat-back"
                aria-label="Volver a conversaciones"
                onClick={() => setConversationOpen(false)}
              >
                <ArrowLeft size={20} />
              </button>
              <div className="chat-participant">
                {!seller && thread?.logoUrl && (
                  <span className="chat-store-avatar" aria-hidden="true">
                    <img
                      src={thread.logoUrl}
                      alt=""
                      style={{
                        objectPosition: `${50 + (thread.logoPositionX || 0) * 50}% ${50 + (thread.logoPositionY || 0) * 50}%`,
                      }}
                    />
                  </span>
                )}
                <div>
                  <div className="chat-participant-title">
                    <strong>{thread?.name || "Conversación"}</strong>
                    {seller && thread && (
                      thread.buyerReviews && thread.buyerReviews > 0 ? (
                        <span
                          className="chat-buyer-rating"
                          title={`Calificación de comprador: ${(thread.buyerRating || 0).toFixed(1)} de 5 (${thread.buyerReviews} ${thread.buyerReviews === 1 ? "opinión" : "opiniones"})`}
                          aria-label={`Calificación ${(thread.buyerRating || 0).toFixed(1)} de 5 basada en ${thread.buyerReviews} ${thread.buyerReviews === 1 ? "opinión" : "opiniones"}`}
                        >
                          <Star size={11} fill="currentColor" aria-hidden="true" />
                          {(thread.buyerRating || 0).toFixed(1)}
                          <em>({thread.buyerReviews})</em>
                        </span>
                      ) : (
                        <span
                          className="chat-buyer-rating is-new"
                          title="Este comprador aún no tiene calificaciones"
                        >
                          Sin calificaciones
                        </span>
                      )
                    )}
                  </div>
                  <small>
                    {seller
                      ? "Comprador · Estás atendiendo como tienda"
                      : "Vendedor · Estás comprando"}
                  </small>
                </div>
              </div>
              <div className="chat-security-wrap">
                <button
                  type="button"
                  className="chat-security-menu-btn"
                  aria-label="Opciones de conversación"
                  aria-expanded={actionsMenuOpen}
                  onClick={() => setActionsMenuOpen((v) => !v)}
                >
                  <MoreVertical size={18} />
                </button>
                <div
                  className={`chat-security${actionsMenuOpen ? " is-open" : ""}`}
                >
                  {seller &&
                    inventory.length > 0 &&
                    !blocked &&
                    !blockedByPeer &&
                    safetyState === "ready" && (
                      <CustomOfferModal
                        conversationId={active}
                        inventory={inventory}
                        onCreated={updated}
                        compact
                        onOpenModal={() => setActionsMenuOpen(false)}
                      />
                    )}
                  {!seller && thread?.store_id && (
                    <ChatLocationsButton
                      storeId={thread.store_id}
                      storeName={thread.name}
                      onOpenModal={() => setActionsMenuOpen(false)}
                    />
                  )}
                  {!blocked && hasPendingOrder ? (
                    <Tooltip label="No puedes bloquear mientras exista un pedido pendiente">
                      <button
                        type="button"
                        className="workflow-trigger-compact is-disabled"
                        disabled
                        aria-disabled="true"
                      >
                        <Ban size={14} aria-hidden="true" />
                        <span>Bloquear</span>
                      </button>
                    </Tooltip>
                  ) : (
                    <ActionForm
                      title={
                        blocked ? "Desbloquear usuario" : "Bloquear usuario"
                      }
                      triggerVariant="compact"
                      triggerLabel={blocked ? "Desbloquear" : "Bloquear"}
                      triggerIcon={<Ban size={14} aria-hidden="true" />}
                      description="El bloqueo impide nuevos mensajes entre ambos. Los pedidos y reclamos continúan disponibles."
                      confirmation={
                        blocked
                          ? "Quiero permitir mensajes nuevamente."
                          : "Quiero bloquear los mensajes de esta persona."
                      }
                      onSubmit={async () => {
                        const { error } = await getSupabase()!.rpc(
                          "set_chat_user_block",
                          { p_conversation_id: active, p_blocked: !blocked },
                        );
                        if (error)
                          throw new Error(
                            error.message ||
                              "No se pudo actualizar el bloqueo.",
                          );
                        setBlocked(!blocked);
                        setActionsMenuOpen(false);
                      }}
                    />
                  )}
                  <ActionForm
                    title="Reportar usuario o mensajes"
                    triggerVariant="compact"
                    triggerLabel="Reportar"
                    triggerIcon={<Flag size={14} aria-hidden="true" />}
                    fields={[
                      {
                        name: "reason",
                        label: "Describe el problema",
                        type: "textarea",
                        required: true,
                      },
                    ]}
                    onSubmit={async (form) => {
                      const { data, error } = await getSupabase()!.rpc(
                        "report_chat_user",
                        {
                          p_conversation_id: active,
                          p_description: String(form.get("reason")),
                        },
                      );
                      if (error)
                        throw new Error("No se pudo registrar el reporte.");
                      notice(`Reporte registrado. Referencia: ${data}`);
                      setActionsMenuOpen(false);
                    }}
                  />
                </div>
              </div>
            </header>
            {showIdentityBanner && thread?.recipient && (
              <div
                className={`payment-identity ${thread.verified ? "verified" : "unverified"}`}
              >
                {thread.verified ? (
                  <ShieldCheck size={20} aria-hidden="true" />
                ) : (
                  <TriangleAlert size={20} aria-hidden="true" />
                )}
                <span>
                  <strong>
                    {thread.verified
                      ? "Titular verificado para cobros"
                      : "Identidad de cobro pendiente de verificación"}
                    :
                  </strong>{" "}
                  {thread.recipient}. Comprueba que coincida antes de pagar.
                  Vendame no recibe tu dinero.
                </span>
                <button
                  type="button"
                  className="payment-identity-close"
                  aria-label="Cerrar aviso de titular verificado"
                  onClick={dismissIdentityBanner}
                >
                  <X size={16} />
                </button>
              </div>
            )}
            {messageError && (
              <div className="form-status form-error" role="alert">
                {messageError}
                <button className="text-link" onClick={() => void updated()}>
                  Reintentar
                </button>
              </div>
            )}
            <div
              className="chat-messages"
              ref={scroller}
              onScroll={() => {
                const el = scroller.current;
                if (el)
                  atBottom.current =
                    el.scrollHeight - el.scrollTop - el.clientHeight < 100;
              }}
            >
              {hasOlder && (
                <button
                  className="text-link"
                  disabled={olderBusy}
                  onClick={() => void older()}
                >
                  {olderBusy ? "Cargando…" : "Ver mensajes anteriores"}
                </button>
              )}
              {!messages.length && !messageError && (
                <p className="field-hint">
                  Una buena compra empieza conversando.
                </p>
              )}
              {messages.map((message) =>
                message.message_type === "system_event" &&
                message.event_type?.startsWith("purchase_request_") ? (
                  <div
                    key={message.id}
                    className={`chat-system-notice is-${message.event_type.replace("purchase_request_", "")}`}
                    role="status"
                  >
                    <span>{message.content}</span>
                    <small>
                      {new Date(message.created_at).toLocaleString("es-419", {
                        hour: "2-digit",
                        minute: "2-digit",
                        day: "numeric",
                        month: "short",
                      })}
                    </small>
                  </div>
                ) : message.message_type === "system_event" ? (
                  <div
                    key={message.id}
                    className={`chat-event ${message.event_type?.startsWith("dispute_") ? "dispute-event" : ""}`}
                  >
                    <OrderEventCard
                      key={message.id}
                      event={message}
                      evidenceUrls={
                        claimEvidence[String(message.event_data?.dispute_id)]
                      }
                      orderBase={seller ? "/mi-tienda/ventas" : "/compras"}
                      seller={seller}
                      onUpdated={updated}
                    />
                    {message.event_type === "dispute_resolution_proposed" &&
                      (() => {
                        const proposal =
                          proposals[String(message.event_data?.proposal_id)];
                        if (!proposal) return null;
                        return (
                          <div className="chat-resolution-state">
                            <span
                              className={`chat-status ${proposal.status === "accepted" ? "success" : proposal.status === "pending" ? "pending" : "muted"}`}
                            >
                              {(
                                {
                                  pending: "Propuesta pendiente",
                                  accepted: "Propuesta aceptada",
                                  rejected: "Propuesta rechazada",
                                  withdrawn: "Propuesta sustituida",
                                } as Record<string, string>
                              )[proposal.status] || "Propuesta cerrada"}
                            </span>
                            {proposal.status === "pending" &&
                              ["chat_resolution", "escalated"].includes(
                                first(proposal.disputes)?.status || "",
                              ) &&
                              (proposal.proposed_by === user.id ? (
                                <p>Esperando la respuesta de la otra parte.</p>
                              ) : (
                                <ResolutionResponse
                                  proposalId={proposal.id}
                                  onUpdated={updated}
                                />
                              ))}
                            <p className="field-hint">
                              Vendame registra el acuerdo; no procesa ni
                              garantiza el reembolso o la devolución.
                            </p>
                          </div>
                        );
                      })()}
                  </div>
                ) : (() => {
                  const purchaseRequests = relationRows(
                    message.direct_purchase_requests,
                  );
                  const customOffers = relationRows(message.custom_offers);
                  const isStructuredCard =
                    purchaseRequests.length > 0 || customOffers.length > 0;
                  const refProd = first(message.products);
                  return (
                    <div
                      key={message.id}
                      className={`chat-bubble ${message.sender_id === user.id ? "mine" : ""} ${message.message_type === "system_event" ? "system-message" : ""} ${isStructuredCard ? "is-structured-card" : ""}`}
                    >
                      {!isStructuredCard && refProd && (
                        <Link
                          href={`/producto/${refProd.id}`}
                          className="chat-product-reference"
                        >
                          <small>Producto mencionado</small>
                          <strong>{refProd.title}</strong>
                        </Link>
                      )}
                      {message.content && !isStructuredCard && (
                        <p>{message.content}</p>
                      )}
                      {message.image_url && (
                        <ProtectedImage
                          url={message.image_url}
                          alt="Imagen de la conversación"
                        />
                      )}
                      {purchaseRequests.map((request) => {
                        const isLatestForRequest =
                          latestMessageByRequestId.get(request.id) ===
                          message.id;
                        return (
                          <PurchaseCard
                            key={request.id}
                            request={request}
                            seller={seller}
                            recipientName={thread?.recipient}
                            recipientVerified={thread?.verified}
                            storeCountryCode={thread?.storeCountryCode}
                            storeDeliveryOptions={thread?.storeDeliveryOptions}
                            storePrimaryColor={thread?.primaryColor}
                            storeAccentColor={thread?.accentColor}
                            storeEmphasisColor={thread?.emphasisColor}
                            collapsed={!isLatestForRequest}
                            autoOpenPayment={
                              isLatestForRequest &&
                              Boolean(requestedPayId) &&
                              requestedPayId === request.id
                            }
                            onUpdated={updated}
                          />
                        );
                      })}
                      {customOffers.map((offer) => (
                        <OfferCard
                          key={offer.id}
                          offer={offer}
                          seller={seller}
                          recipientName={thread?.recipient}
                          recipientVerified={thread?.verified}
                          onUpdated={updated}
                        />
                      ))}
                      {message.system_order_id && (
                        <Link
                          href={`${seller ? "/mi-tienda/ventas" : "/compras"}/${message.system_order_id}`}
                          className="text-link"
                        >
                          Consultar pedido
                        </Link>
                      )}
                      <small>
                        {new Date(message.created_at).toLocaleString("es-419", {
                          hour: "2-digit",
                          minute: "2-digit",
                          day: "numeric",
                          month: "short",
                        })}
                        {message.sender_id === user.id && (
                          <span
                            className={`chat-read ${message.is_read ? "read" : ""}`}
                            aria-label={message.is_read ? "Leído" : "Enviado"}
                          >
                            <CheckCheck size={14} aria-hidden="true" />
                            {message.is_read ? "Leído" : "Enviado"}
                          </span>
                        )}
                      </small>
                    </div>
                  );
                })(),
              )}
              <div ref={bottom} />
            </div>
            {safetyState !== "ready" ? (
              <p className="form-status" role="status">
                {safetyState === "loading" ? (
                  "Comprobando disponibilidad de la conversación…"
                ) : (
                  <>
                    No se pudo comprobar si puedes enviar mensajes.{" "}
                    <button
                      className="text-link"
                      onClick={() => void updated()}
                    >
                      Reintentar
                    </button>
                  </>
                )}
              </p>
            ) : blocked ? (
              <div className="chat-restricted-banner" role="status">
                <Ban size={17} aria-hidden="true" />
                <div>
                  <strong>Bloqueaste a este usuario</strong>
                  <span>
                    Los pedidos y reclamos siguen disponibles desde Compras o
                    Ventas.
                  </span>
                </div>
              </div>
            ) : blockedByPeer ? (
              <div className="chat-restricted-banner" role="status">
                <Ban size={17} aria-hidden="true" />
                <div>
                  <strong>Chat restringido</strong>
                  <span>
                    No puedes enviar mensajes en esta conversación en este
                    momento. Tus pedidos y reclamos siguen disponibles desde
                    Compras o Ventas.
                  </span>
                </div>
              </div>
            ) : (
              <form className="chat-compose" onSubmit={send}>
                <label
                  className="attachment-label"
                  aria-label="Adjuntar fotografía"
                >
                  <Paperclip size={20} />
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={busy}
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </label>
                <div className="chat-compose-content">
                  {mentionedProduct && (
                    <div className="chat-reply-mention" role="status">
                      {mentionedProduct.image && (
                        <img src={mentionedProduct.image} alt="" />
                      )}
                      <div className="chat-reply-mention-copy">
                        <small>Consultando sobre</small>
                        <strong>{mentionedProduct.title}</strong>
                        <span>
                          {money(
                            mentionedProduct.price,
                            mentionedProduct.currency,
                          )}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="chat-reply-mention-close"
                        aria-label="Quitar producto mencionado"
                        onClick={() => setMentionedProduct(null)}
                      >
                        <X size={15} />
                      </button>
                    </div>
                  )}
                  {file && (
                    <span className="field-hint">
                      {file.name}
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => setFile(null)}
                      >
                        Quitar
                      </button>
                    </span>
                  )}
                  <textarea
                    ref={composeRef}
                    className="chat-compose-input"
                    aria-label="Tu mensaje"
                    rows={1}
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      const el = e.currentTarget;
                      el.style.height = "auto";
                      el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        if (!busy && (text.trim() || file)) {
                          e.currentTarget.form?.requestSubmit();
                        }
                      }
                    }}
                    placeholder="Escribe tu mensaje…"
                    maxLength={4000}
                    disabled={busy}
                  />
                </div>
                <Tooltip label="Enviar mensaje">
                  <button
                    disabled={busy}
                    className="button primary"
                    aria-label="Enviar mensaje"
                  >
                    <Send size={18} />
                  </button>
                </Tooltip>
              </form>
            )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
