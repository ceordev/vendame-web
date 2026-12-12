"use client";
import { useShop } from "./providers";
export function OwnStoreBadge({ ownerId }: { ownerId?: string }) {
  const { user } = useShop();
  return user && ownerId === user.id ? (
    <span className="own-store-badge">Tu tienda</span>
  ) : null;
}
