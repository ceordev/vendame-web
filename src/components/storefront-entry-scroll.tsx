"use client";
import { useEffect } from "react";

export function StorefrontEntryScroll({
  storeId,
  targetId = "storefront-hero",
}: {
  storeId: string;
  targetId?: string;
}) {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash || window.scrollY > 12) return;
    const el = document.getElementById(targetId);
    if (!el) return;
    const frame = requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      const top = Math.max(0, Math.round(rect.top + window.scrollY - 12));
      if (top > 16) {
        window.scrollTo({ top, behavior: "instant" });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [storeId, targetId]);

  return null;
}
