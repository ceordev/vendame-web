"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getSupabase } from "./supabase";
type Unread = { total: number; buyer: number; seller: number };
const empty: Unread = { total: 0, buyer: 0, seller: 0 };
export function useMessageNotifications(userId: string | undefined) {
  const [snapshot, setSnapshot] = useState<{
    owner?: string;
    counts: Unread;
    revision: number;
  }>({ counts: empty, revision: 0 });
  const request = useRef<() => Promise<void>>(async () => {});
  const refresh = useCallback(() => request.current(), []);
  useEffect(() => {
    const db = getSupabase();
    if (!userId || !db) {
      request.current = async () => {};
      return;
    }
    let stopped = false,
      busy = false,
      again = false;
    let scheduled: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      try {
        const { data, error } = await db.rpc("get_my_chat_unread_counts");
        if (
          error ||
          !data ||
          !["total", "buyer", "seller"].every(
            (key) => Number.isSafeInteger(data[key]) && data[key] >= 0,
          )
        )
          return;
        if (!stopped)
          setSnapshot((current) => ({
            owner: userId,
            counts: {
              total: data.total,
              buyer: data.buyer,
              seller: data.seller,
            },
            revision: current.owner === userId ? current.revision + 1 : 1,
          }));
      } catch {
        /* Retry on the next event or visibility refresh. */
      } finally {
        busy = false;
        if (again && !stopped) {
          again = false;
          schedule();
        }
      }
    };
    const schedule = () => {
      if (stopped || scheduled || document.visibilityState !== "visible")
        return;
      scheduled = setTimeout(() => {
        scheduled = undefined;
        void load();
      }, 250);
    };
    request.current = load;
    void load();
    const channel = db
      .channel(`web-message-indicator-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "chat_messages" },
        schedule,
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") schedule();
      });
    const interval = setInterval(schedule, 30000);
    document.addEventListener("visibilitychange", schedule);
    window.addEventListener("focus", schedule);
    return () => {
      stopped = true;
      clearTimeout(scheduled);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", schedule);
      window.removeEventListener("focus", schedule);
      void db.removeChannel(channel).catch(() => {});
    };
  }, [userId]);
  return useMemo(
    () => ({
      counts: snapshot.owner === userId ? snapshot.counts : empty,
      revision: snapshot.owner === userId ? snapshot.revision : 0,
      refresh,
    }),
    [snapshot, userId, refresh],
  );
}
