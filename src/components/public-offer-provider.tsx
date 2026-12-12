"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { PublicOffer } from "@/lib/public-offer";
import { useShop } from "./providers";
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
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let active = true;
    void (async () => {
      try {
        const response = await fetch("/api/public-offer", {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok || !Array.isArray(result.plans) || !result.downloads)
          throw new Error();
        if (active) {
          setOffer(result);
          setError(false);
        }
      } catch {
        if (active) {
          setOffer(null);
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
      if (document.visibilityState === "visible") refresh();
    };
    const timer = setInterval(check, 60000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [refresh]);
  return (
    <Context.Provider
      value={{ offer, loading, error, refresh, market, setMarket }}
    >
      {children}
    </Context.Provider>
  );
}
export function usePublicOffer() {
  return useContext(Context);
}
