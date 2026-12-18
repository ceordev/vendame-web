"use client";
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";

export type BuyerAwaitingPaymentItem = {
  id: string;
  conversation_id: string;
  total_amount: number;
  currency_code: string;
  products?: { title?: string } | { title?: string }[] | null;
};

export type BuyerAlertsSnapshot = {
  updatedOrders: number;
  awaitingPayment: number;
  awaitingPaymentItems: BuyerAwaitingPaymentItem[];
  total: number;
};

const EMPTY: BuyerAlertsSnapshot = {
  updatedOrders: 0,
  awaitingPayment: 0,
  awaitingPaymentItems: [],
  total: 0,
};

const STORAGE_PREFIX = "vendame_buyer_orders_seen_";

function getSeenAt(userId: string): string {
  if (typeof window === "undefined") return new Date().toISOString();
  try {
    const existing = window.localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    if (existing) return existing;
    const now = new Date().toISOString();
    window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, now);
    return now;
  } catch {
    return new Date().toISOString();
  }
}

type Listener = (snapshot: BuyerAlertsSnapshot) => void;

const listeners = new Set<Listener>();
let activeUserId: string | null = null;
let currentSnapshot: BuyerAlertsSnapshot = EMPTY;
let refreshTimer: ReturnType<typeof setInterval> | null = null;
let cleanupRealtime: (() => void) | null = null;
let inflight = false;

function emit(next: BuyerAlertsSnapshot) {
  currentSnapshot = next;
  listeners.forEach((fn) => fn(next));
}

async function fetchBuyerAlerts(userId: string) {
  if (inflight || !userId) return;
  const db = getSupabase();
  if (!db) return;
  inflight = true;
  try {
    const seenAt = getSeenAt(userId);
    const [ordersRes, reqsRes] = await Promise.all([
      db
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("buyer_id", userId)
        .is("buyer_hidden_at", null)
        .gt("updated_at", seenAt),
      db
        .from("direct_purchase_requests")
        .select("id,conversation_id,total_amount,currency_code,products(title)")
        .eq("buyer_id", userId)
        .in("status", ["pending_seller", "buyer_accepted"])
        .is("order_id", null)
        .not("seller_confirmed_at", "is", null)
        .is("buyer_marked_paid_at", null)
        .order("updated_at", { ascending: false })
        .limit(8),
    ]);
    if (activeUserId !== userId) return;
    const updatedOrders = ordersRes.error ? 0 : ordersRes.count || 0;
    const awaitingPaymentItems =
      !reqsRes.error && Array.isArray(reqsRes.data)
        ? (reqsRes.data as unknown as BuyerAwaitingPaymentItem[])
        : [];
    const awaitingPayment = awaitingPaymentItems.length;
    emit({
      updatedOrders,
      awaitingPayment,
      awaitingPaymentItems,
      total: updatedOrders + awaitingPayment,
    });
  } finally {
    inflight = false;
  }
}

function stopTracking() {
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
  if (cleanupRealtime) {
    cleanupRealtime();
    cleanupRealtime = null;
  }
}

function startTracking(userId: string) {
  stopTracking();
  activeUserId = userId;
  void fetchBuyerAlerts(userId);

  const onVisible = () => {
    if (document.visibilityState === "visible" && activeUserId === userId) {
      void fetchBuyerAlerts(userId);
    }
  };
  document.addEventListener("visibilitychange", onVisible);
  refreshTimer = setInterval(onVisible, 25000);

  const db = getSupabase();
  let channel: ReturnType<NonNullable<typeof db>["channel"]> | null = null;
  if (db) {
    channel = db
      .channel(`buyer-alerts-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `buyer_id=eq.${userId}`,
        },
        () => {
          void fetchBuyerAlerts(userId);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "direct_purchase_requests",
          filter: `buyer_id=eq.${userId}`,
        },
        () => {
          void fetchBuyerAlerts(userId);
        },
      )
      .subscribe();
  }

  cleanupRealtime = () => {
    document.removeEventListener("visibilitychange", onVisible);
    if (db && channel) void db.removeChannel(channel);
  };
}

export function markBuyerOrdersSeen(userId?: string | null) {
  if (!userId || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${userId}`,
      new Date().toISOString(),
    );
  } catch {
    // ignore storage errors
  }
  if (activeUserId === userId && currentSnapshot.updatedOrders > 0) {
    emit({
      ...currentSnapshot,
      updatedOrders: 0,
      total: currentSnapshot.awaitingPayment,
    });
  }
}

export function useBuyerAlerts(userId?: string | null): BuyerAlertsSnapshot {
  const [snapshot, setSnapshot] = useState<BuyerAlertsSnapshot>(() =>
    userId && activeUserId === userId ? currentSnapshot : EMPTY,
  );

  useEffect(() => {
    if (!userId) {
      setSnapshot(EMPTY);
      return;
    }
    listeners.add(setSnapshot);
    if (activeUserId !== userId) {
      currentSnapshot = EMPTY;
      setSnapshot(EMPTY);
      startTracking(userId);
    } else {
      setSnapshot(currentSnapshot);
    }
    return () => {
      listeners.delete(setSnapshot);
      if (listeners.size === 0) {
        stopTracking();
        activeUserId = null;
      }
    };
  }, [userId]);

  return snapshot;
}
