"use client";
import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { useShop } from "./providers";
import { Tooltip } from "./tooltip";
export function UnreadBadge({ count }: { count: number }) {
  return count > 0 ? (
    <span className="message-unread-badge" aria-hidden="true">
      {count > 99 ? "99+" : count}
    </span>
  ) : null;
}
export function MessageIndicator({ seller = false }: { seller?: boolean }) {
  const { user, messageNotifications } = useShop();
  if (!user) return null;
  const count = seller
    ? messageNotifications.counts.seller
    : messageNotifications.counts.total;
  return (
    <Tooltip label={count ? `${count} mensajes sin leer` : "Mis mensajes"}>
      <Link
        href={seller ? "/mi-tienda/mensajes" : "/mensajes"}
        className="message-indicator"
        aria-label={count ? `Mis mensajes (${count} sin leer)` : "Mis mensajes"}
      >
        <MessageCircle size={23} />
        <UnreadBadge count={count} />
      </Link>
    </Tooltip>
  );
}
