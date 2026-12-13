"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Headset, ArrowUpRight } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { proIsActive } from "@/lib/pro-access";
import { useShop } from "./providers";

export function PrioritySupportPin() {
  const { user } = useShop();
  const [active, setActive] = useState(false);
  useEffect(() => {
    let cancelled = false;
    if (!user) return;
    void getSupabase()!
      .rpc("get_my_seller_pro_access")
      .then(({ data }) => {
        if (!cancelled) setActive(proIsActive(data));
      });
    return () => {
      cancelled = true;
    };
  }, [user]);
  if (!active) return null;
  return (
    <aside className="priority-support-pin" aria-label="Soporte prioritario">
      <span className="priority-support-icon">
        <Headset size={19} />
      </span>
      <div>
        <strong>Soporte prioritario</strong>
        <p>Tu canal directo con el equipo Vendame está disponible.</p>
      </div>
      <Link className="button outlined" href="/mi-tienda/pro?tab=support">
        Abrir <ArrowUpRight size={15} />
      </Link>
    </aside>
  );
}
