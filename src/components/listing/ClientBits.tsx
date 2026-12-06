"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { IconCheck, IconShare } from "@/components/ui/icons";

export const ListingMapLazy = dynamic(() => import("@/components/map/ListingMap"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center bg-surface text-sm text-muted">Carregando mapa…</div>,
});

export function sessionHash(): string {
  const key = "sid";
  let v = localStorage.getItem(key);
  if (!v) {
    v = crypto.randomUUID();
    localStorage.setItem(key, v);
  }
  return v;
}

/** Registra a visualização (contada uma vez a cada 30 min por sessão, no banco) */
export function ViewTracker({ listingId }: { listingId: string }) {
  useEffect(() => {
    const supabase = createClient();
    supabase.rpc("log_event", { p_listing_id: listingId, p_type: "view", p_session_hash: sessionHash() }).then(() => {});
  }, [listingId]);
  return null;
}

export function ShareButton({ path, title, label = "Compartilhar", listingId }: { path: string; title: string; label?: string; listingId?: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    if (listingId) {
      createClient().rpc("log_event", { p_listing_id: listingId, p_type: "share", p_session_hash: sessionHash() }).then(() => {});
    }
    const url = new URL(path, window.location.origin).toString();
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        /* usuário cancelou: cai para copiar */
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  return (
    <button onClick={share} className="flex items-center gap-2 rounded-lg border border-line px-4 py-2 text-sm font-semibold hover:bg-surface">
      {copied ? <IconCheck size={18} /> : <IconShare size={18} />}
      <span aria-live="polite">{copied ? "Link copiado" : label}</span>
    </button>
  );
}
