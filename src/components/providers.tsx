"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import type { User } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase";
import { mapProduct, productSelect } from "@/lib/product-mapper";
import type { CartItem, Product, Variant } from "@/lib/types";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { useMessageNotifications } from "@/lib/use-message-notifications";
import {
  clearSessionPolicy,
  ensureSessionPolicy,
  isSessionPolicyExpired,
} from "@/lib/session-policy";
const guestKey = "vendame-guest-cart";
const uuid = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;
function readGuest(): CartItem[] {
  try {
    const data = JSON.parse(localStorage.getItem(guestKey) || "[]");
    return Array.isArray(data)
      ? data.filter(
          (i) =>
            uuid.test(i?.product?.id) &&
            uuid.test(i?.product?.store?.id) &&
            Number.isInteger(i.quantity) &&
            i.quantity > 0,
        )
      : [];
  } catch {
    return [];
  }
}
function saveGuest(items: CartItem[]) {
  try {
    localStorage.setItem(guestKey, JSON.stringify(items));
  } catch {
    /* Browser storage may be unavailable. */
  }
}
type ToastTone = "success" | "error" | "info";
type ToastAction = { label: string; href: string };
type ToastItem = {
  id: number;
  text: string;
  tone: ToastTone;
  action?: ToastAction;
};
function inferToastTone(text: string): ToastTone {
  const normalized = text.toLowerCase();
  if (
    /no se pudo|no pudimos|error|fall[oó]|inv[aá]lid|necesitas|elige |marca la|alcanzaste|vuelve a intentar|no puedes|pertenece a tu tienda|no disponible|agotado|no tienes|no se encontr|solo est[aá] disponible/.test(
      normalized,
    )
  ) {
    return "error";
  }
  if (
    /ya tienes|ya existe|comprueba|esperando|selecci[oó]n guardada pertenece/.test(
      normalized,
    )
  ) {
    return "info";
  }
  return "success";
}
type State = {
  user: User | null;
  hasStore: boolean;
  ready: boolean;
  cartReady: boolean;
  cartError: string;
  cart: CartItem[];
  pendingGuest: CartItem[];
  favorites: string[];
  notice: (message: string, tone?: ToastTone, action?: ToastAction) => void;
  toggleFavorite: (p: Product) => Promise<void>;
  addCart: (
    p: Product,
    quantity: number,
    variant?: Variant,
    color?: string,
    replaceCart?: boolean,
  ) => Promise<boolean>;
  removeCart: (key: string) => Promise<void>;
  updateCartQuantity: (key: string, quantity: number) => Promise<void>;
  clearCart: () => Promise<void>;
  restoreGuestCart: () => Promise<void>;
  refreshCart: () => Promise<void>;
  messageNotifications: ReturnType<typeof useMessageNotifications>;
};
const Context = createContext<State | null>(null);
export function useShop() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("Shop provider missing");
  return ctx;
}
export function Providers({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [hasStore, setHasStore] = useState(false);
  const messageNotifications = useMessageNotifications(user?.id);
  useEffect(() => {
    if (!user?.id) {
      setHasStore(false);
      return;
    }
    let active = true;
    const db = getSupabase();
    if (!db) return;
    void (async () => {
      try {
        const { data } = await db
          .from("stores")
          .select("id")
          .eq("owner_id", user.id)
          .maybeSingle();
        if (active) setHasStore(Boolean(data?.id));
      } catch {
        if (active) setHasStore(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [user?.id]);
  const [ready, setReady] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartReady, setCartReady] = useState(false);
  const [cartError, setCartError] = useState("");
  const [pendingGuest, setPendingGuest] = useState<CartItem[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [toast, setToast] = useState<ToastItem | null>(null);
  const currentUser = useRef<string | null>(null);
  const mutating = useRef(false);
  const notice = useCallback(
    (text: string, tone?: ToastTone, action?: ToastAction) => {
      const clean = text.trim();
      if (!clean) {
        setToast(null);
        return;
      }
      setToast({
        id: Date.now(),
        text: clean,
        tone: tone ?? inferToastTone(clean),
        action,
      });
    },
    [],
  );
  useEffect(() => {
    if (!user?.email_confirmed_at) return;
    const deliveredKey = `vendame_welcome_delivered_${user.id}`;
    try {
      if (window.localStorage.getItem(deliveredKey) === "1") return;
    } catch {
      // Ignore storage errors.
    }
    let active = true,
      attempts = 0,
      timer: ReturnType<typeof setTimeout> | undefined;
    const deliver = async () => {
      if (!active) return;
      if (document.visibilityState !== "visible") {
        timer = setTimeout(() => void deliver(), 60000);
        return;
      }
      attempts++;
      try {
        const result = await getSupabase()!.functions.invoke("welcome-email", {
          body: {},
        });
        if (!result.error) {
          try {
            window.localStorage.setItem(deliveredKey, "1");
          } catch {
            // Ignore storage errors.
          }
          return;
        }
      } catch {}
      if (active && attempts < 3)
        timer = setTimeout(() => void deliver(), 300000);
    };
    void deliver();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [user?.id, user?.email_confirmed_at]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(
      () => setToast(null),
      toast.tone === "error" ? 6500 : 4800,
    );
    return () => clearTimeout(timer);
  }, [toast]);
  const refreshCart = useCallback(async () => {
    const db = getSupabase();
    const id = currentUser.current;
    if (!db || !id) return;
    setCartError("");
    try {
      const { data: ownCart, error: cartFailure } = await db
        .from("carts")
        .select("id,store_id,stores!carts_store_id_fkey(id,name,currency_code)")
        .eq("buyer_id", id)
        .maybeSingle();
      if (cartFailure) throw cartFailure;
      if (!ownCart) {
        if (currentUser.current === id) {
          setCart([]);
          setCartReady(true);
        }
        return;
      }
      const { data, error } = await db
        .from("cart_items")
        .select(
          `id,product_id,quantity,selected_color,variant_id,products!cart_items_product_id_fkey(${productSelect})`,
        )
        .eq("cart_id", ownCart.id);
      if (error) throw error;
      if (currentUser.current !== id) return;
      setCart(
        (data || []).map((row) => {
          if (!row.products) {
            const store = ownCart.stores as unknown as {
              name?: string;
              currency_code?: string;
            } | null;
            return {
              key: row.id,
              quantity: row.quantity,
              unavailable: true,
              product: {
                id: row.product_id,
                title: "Publicación no disponible",
                description:
                  "Esta publicación fue retirada, está en revisión o ya no está disponible para tu cuenta.",
                price: 0,
                category: "",
                condition: "",
                stock: 0,
                images: [],
                colors: [],
                variants: [],
                shipping: false,
                shippingCost: 0,
                store: {
                  id: ownCart.store_id,
                  name: store?.name || "Tienda del carrito",
                  city: "",
                  description: "",
                  verified: false,
                  rating: 0,
                  reviews: 0,
                  currency: store?.currency_code || "BOB",
                },
              },
            };
          }
          const product = mapProduct(
            row.products as unknown as Record<string, unknown>,
          );
          return {
            key: row.id,
            product,
            quantity: row.quantity,
            color: row.selected_color || undefined,
            variant: product.variants.find((v) => v.id === row.variant_id),
            unavailable:
              product.stock <= 0 ||
              !product.visible ||
              product.moderation !== "approved" ||
              (!!row.variant_id &&
                !product.variants.some(
                  (v) => v.id === row.variant_id && v.stock >= row.quantity,
                )),
          };
        }),
      );
    } catch {
      if (currentUser.current === id)
        setCartError(
          "No se pudo cargar tu carrito. Vuelve a intentarlo antes de continuar.",
        );
    } finally {
      if (currentUser.current === id) setCartReady(true);
    }
  }, []);
  useEffect(() => {
    const db = getSupabase();
    if (!db) {
      setReady(true);
      return;
    }
    const enforceExpiry = async (hasSession: boolean) => {
      if (!hasSession) return false;
      ensureSessionPolicy();
      if (isSessionPolicyExpired()) {
        clearSessionPolicy();
        currentUser.current = null;
        setUser(null);
        await db.auth.signOut().catch(() => {});
        notice("Tu sesión expiró por seguridad. Vuelve a iniciar sesión.");
        return true;
      }
      return false;
    };
    const { data } = db.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        clearSessionPolicy();
        currentUser.current = null;
        setUser(null);
        setReady(true);
        return;
      }
      if (session?.user) {
        void enforceExpiry(true).then((expired) => {
          if (expired) {
            setReady(true);
            return;
          }
          const next = session.user;
          currentUser.current = next.id;
          setUser((previous) => (previous?.id === next.id ? previous : next));
          setReady(true);
        });
        return;
      }
      currentUser.current = null;
      setUser(null);
      setReady(true);
    });
    const checkNow = () => {
      if (currentUser.current && isSessionPolicyExpired()) {
        void enforceExpiry(true);
      }
    };
    const timer = window.setInterval(checkNow, 60_000);
    window.addEventListener("focus", checkNow);
    document.addEventListener("visibilitychange", checkNow);
    return () => {
      data.subscription.unsubscribe();
      window.clearInterval(timer);
      window.removeEventListener("focus", checkNow);
      document.removeEventListener("visibilitychange", checkNow);
    };
  }, [notice]);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    setCart([]);
    setFavorites([]);
    setCartError("");
    setCartReady(false);
    const guest = readGuest();
    saveGuest(guest);
    currentUser.current = user?.id || null;
    if (!user) {
      setCart(guest);
      setPendingGuest([]);
      setCartReady(true);
      setFavorites([]);
    } else {
      setPendingGuest(guest);
      void refreshCart();
      getSupabase()!
        .from("wishlist_items")
        .select("product_id,products!inner(id)")
        .eq("profile_id", user.id)
        .eq("products.is_visible", true)
        .eq("products.moderation_status", "approved")
        .then(({ data, error }) => {
          if (active) {
            if (error) notice("No se pudieron cargar tus favoritos.");
            else setFavorites((data || []).map((row) => row.product_id));
          }
        });
    }
    return () => {
      active = false;
    };
  }, [user, ready, refreshCart, notice]);
  async function toggleFavorite(p: Product) {
    const id = currentUser.current;
    if (!id) {
      notice("Inicia sesión para guardar favoritos.");
      return;
    }
    const removing = favorites.includes(p.id);
    try {
      const db = getSupabase()!;
      const { error } = removing
        ? await db
            .from("wishlist_items")
            .delete()
            .eq("profile_id", id)
            .eq("product_id", p.id)
        : await db
            .from("wishlist_items")
            .upsert({ profile_id: id, product_id: p.id });
      if (error) throw error;
      if (currentUser.current !== id) return;
      const next = removing
        ? favorites.filter((key) => key !== p.id)
        : [...favorites, p.id];
      setFavorites(next);
      notice(
        removing
          ? "Producto eliminado de tus favoritos"
          : "Producto guardado en tus favoritos",
      );
    } catch {
      notice("No se pudo guardar el cambio en favoritos.");
    }
  }
  async function addCart(
    p: Product,
    quantity: number,
    variant?: Variant,
    color?: string,
    replaceCart = false,
  ) {
    if (mutating.current || !cartReady || cartError) {
      notice("Espera a que se cargue el carrito o vuelve a intentarlo.");
      return false;
    }
    if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > (variant?.stock ?? p.stock)
    ) {
      notice("Revisa la cantidad disponible.");
      return false;
    }
    if (p.store.ownerId === user?.id) {
      notice("No puedes comprar productos de tu propia tienda.");
      return false;
    }
    const differentStore =
      cart.length > 0 && cart[0].product.store.id !== p.store.id;
    if (differentStore && !replaceCart) {
      notice(
        "Tu carrito pertenece a otra tienda. Completa la solicitud o vacíalo antes de cambiar de vendedor.",
      );
      return false;
    }
    mutating.current = true;
    try {
      if (user) {
        if (differentStore && replaceCart) {
          const { error: clearErr } = await getSupabase()!.rpc("clear_my_cart");
          if (clearErr) throw clearErr;
        }
        const { error } = await getSupabase()!.rpc("add_item_to_cart", {
          p_product_id: p.id,
          p_variant_id: variant?.id || null,
          p_color: color || null,
          p_quantity: quantity,
        });
        if (error) throw error;
        await refreshCart();
      } else {
        const key = [p.id, variant?.id, color].filter(Boolean).join(":");
        const baseCart = differentStore && replaceCart ? [] : cart;
        const existing = baseCart.find((i) => i.key === key);
        if (
          (existing?.quantity || 0) + quantity >
          (variant?.stock ?? p.stock)
        ) {
          notice("Ya tienes la cantidad disponible en tu carrito.");
          return false;
        }
        const next = existing
          ? baseCart.map((i) =>
              i.key === key ? { ...i, quantity: i.quantity + quantity } : i,
            )
          : [...baseCart, { key, product: p, variant, color, quantity }];
        setCart(next);
        saveGuest(next);
      }
      notice("Producto añadido al carrito", "success", {
        label: "Ver carrito",
        href: "/carrito",
      });
      return true;
    } catch {
      notice(
        "No se pudo añadir el producto. Revisa el stock, la disponibilidad o tu sesión.",
      );
      return false;
    } finally {
      mutating.current = false;
    }
  }
  async function updateCartQuantity(key: string, quantity: number) {
    if (mutating.current) return;
    const item = cart.find((i) => i.key === key);
    if (!item) return;
    const maxStock = Math.max(1, item.variant?.stock ?? item.product.stock);
    const nextQty = Math.max(1, Math.min(maxStock, Math.round(quantity)));
    if (nextQty === item.quantity) return;
    mutating.current = true;
    try {
      if (user) {
        const { error } = await getSupabase()!
          .from("cart_items")
          .update({ quantity: nextQty })
          .eq("id", key);
        if (error) throw error;
        await refreshCart();
      } else {
        const next = cart.map((i) =>
          i.key === key ? { ...i, quantity: nextQty } : i,
        );
        setCart(next);
        saveGuest(next);
      }
    } catch {
      notice("No se pudo actualizar la cantidad. Revisa el stock disponible.");
    } finally {
      mutating.current = false;
    }
  }
  async function removeCart(key: string) {
    if (mutating.current) return;
    mutating.current = true;
    try {
      if (user) {
        const { error } = await getSupabase()!
          .from("cart_items")
          .delete()
          .eq("id", key);
        if (error) throw error;
        await refreshCart();
      } else {
        const next = cart.filter((i) => i.key !== key);
        setCart(next);
        saveGuest(next);
      }
    } catch {
      notice("No se pudo eliminar el producto.");
    } finally {
      mutating.current = false;
    }
  }
  async function clearCart() {
    if (mutating.current) return;
    mutating.current = true;
    try {
      if (user) {
        const { error } = await getSupabase()!.rpc("clear_my_cart");
        if (error) throw error;
        await refreshCart();
      } else {
        setCart([]);
        saveGuest([]);
      }
      notice("Carrito vaciado");
    } catch {
      notice("No se pudo vaciar el carrito.");
    } finally {
      mutating.current = false;
    }
  }
  async function restoreGuestCart() {
    if (!user || mutating.current || !pendingGuest.length) return;
    if (
      cart.length &&
      cart[0].product.store.id !== pendingGuest[0].product.store.id
    ) {
      notice(
        "La selección guardada pertenece a otra tienda. Completa o vacía el carrito actual para recuperarla.",
      );
      return;
    }
    mutating.current = true;
    const remaining = [...pendingGuest];
    try {
      while (remaining.length) {
        const item = remaining[0];
        const { error } = await getSupabase()!.rpc("add_item_to_cart", {
          p_product_id: item.product.id,
          p_variant_id: item.variant?.id || null,
          p_color: item.color || null,
          p_quantity: item.quantity,
        });
        if (error) throw error;
        remaining.shift();
        saveGuest(remaining);
        setPendingGuest([...remaining]);
      }
      notice("Selección guardada añadida a tu carrito");
    } catch {
      notice(
        "Algunos productos no se pudieron recuperar. El stock o la publicación pueden haber cambiado. Los pendientes siguen guardados.",
      );
    } finally {
      await refreshCart();
      mutating.current = false;
    }
  }
  const contextValue = useMemo(
    () => ({
      user,
      hasStore,
      ready,
      cartReady,
      cartError,
      cart,
      pendingGuest,
      favorites,
      notice,
      toggleFavorite,
      addCart,
      removeCart,
      updateCartQuantity,
      clearCart,
      restoreGuestCart,
      refreshCart,
      messageNotifications,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      user,
      hasStore,
      ready,
      cartReady,
      cartError,
      cart,
      pendingGuest,
      favorites,
      notice,
      refreshCart,
      messageNotifications,
    ],
  );
  return (
    <Context.Provider value={contextValue}>
      {children}
      {toast && (
        <div
          key={toast.id}
          className={`toast is-${toast.tone}`}
          role={toast.tone === "error" ? "alert" : "status"}
          aria-live={toast.tone === "error" ? "assertive" : "polite"}
        >
          <span className="toast-icon" aria-hidden="true">
            {toast.tone === "error" ? (
              <AlertCircle size={18} />
            ) : toast.tone === "info" ? (
              <Info size={18} />
            ) : (
              <CheckCircle2 size={18} />
            )}
          </span>
          <div className="toast-content">
            <span className="toast-message">{toast.text}</span>
            {toast.action && (
              <Link
                href={toast.action.href}
                className="toast-action-link"
                onClick={() => setToast(null)}
              >
                {toast.action.label} →
              </Link>
            )}
          </div>
          <button
            type="button"
            className="toast-close"
            aria-label="Cerrar aviso"
            onClick={() => setToast(null)}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </Context.Provider>
  );
}
