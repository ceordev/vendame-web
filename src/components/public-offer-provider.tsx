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
import type { PublicOffer } from "@/lib/public-offer";
import { useShop } from "./providers";

const OFFER_CACHE_KEY = "vendame_public_offer_v1";
const OFFER_TTL_MS = 5 * 60_000;

function readCachedOffer(): { offer: PublicOffer; fetchedAt: number } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(OFFER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      offer?: PublicOffer;
      fetchedAt?: number;
    };
    if (
      parsed?.offer &&
      Array.isArray(parsed.offer.plans) &&
      parsed.offer.downloads &&
      typeof parsed.fetchedAt === "number"
    ) {
      return { offer: parsed.offer, fetchedAt: parsed.fetchedAt };
    }
  } catch {
    // Ignore storage errors.
  }
  return null;
}

function writeCachedOffer(offer: PublicOffer) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      OFFER_CACHE_KEY,
      JSON.stringify({ offer, fetchedAt: Date.now() }),
    );
  } catch {
    // Ignore storage errors.
  }
}

const Context = createContext<{
  offer: PublicOffer | null;
  loading: boolean;
  error: boolean;
  refresh: () => void;
  market: "BO" | "international";
  setMarket: (market: "BO" | "international") => void;
}>({
  offer: null,
  loading: true,
  error: false,
  refresh: () => {},
  market: "BO",
  setMarket: () => {},
});
export function PublicOfferProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useShop();
  const [selectedMarket, setMarket] = useState<"BO" | "international" | null>(
    null,
  );
  const market =
    selectedMarket ||
    (user?.user_metadata?.country_code &&
    user.user_metadata.country_code !== "BO"
      ? "international"
      : "BO");
  const [offer, setOffer] = useState<PublicOffer | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(false),
    [revision, setRevision] = useState(0);
  const lastFetchedRef = useRef(0);
  const refresh = useCallback(() => {
    lastFetchedRef.current = 0;
    setRevision((n) => n + 1);
  }, []);
  useEffect(() => {
    if (revision === 0) {
      const cached = readCachedOffer();
      if (cached) {
        setOffer(cached.offer);
        setError(false);
        setLoading(false);
        lastFetchedRef.current = cached.fetchedAt;
        if (Date.now() - cached.fetchedAt < OFFER_TTL_MS) {
          return;
        }
      }
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let active = true;
    void (async () => {
      try {
        const response = await fetch("/api/public-offer", {
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok || !Array.isArray(result.plans) || !result.downloads)
          throw new Error();
        if (active) {
          setOffer(result);
          setError(false);
          lastFetchedRef.current = Date.now();
          writeCachedOffer(result);
        }
      } catch {
        if (active) {
          setOffer((current) => current);
          setError(true);
        }
      } finally {
        clearTimeout(timeout);
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [revision]);
  useEffect(() => {
    const check = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastFetchedRef.current >= OFFER_TTL_MS
      ) {
        setRevision((n) => n + 1);
      }
    };
    document.addEventListener("visibilitychange", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  const value = useMemo(
    () => ({ offer, loading, error, refresh, market, setMarket }),
    [offer, loading, error, refresh, market],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function usePublicOffer() {
  return useContext(Context);
}
