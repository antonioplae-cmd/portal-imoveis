"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { loadMoreFeed } from "@/app/feed/actions";
import type { FeedItem } from "@/lib/data/feed";
import { formatBRL, formatArea, plural } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { FavoriteButton } from "@/components/listing/FavoriteButton";
import { sessionHash } from "@/components/listing/ClientBits";
import { IconCheck, IconPhone } from "@/components/ui/icons";

type Props = { initial: FeedItem[]; cityId: string | null; favorites: string[] };

/**
 * Feed vertical em tela cheia: rola com encaixe, toca só o vídeo visível (sem som até o toque)
 * e carrega mais vídeos perto do fim.
 */
export function VideoFeed({ initial, cityId, favorites }: Props) {
  const [items, setItems] = useState(initial);
  const [done, setDone] = useState(initial.length < 6);
  const [muted, setMuted] = useState(true);
  const loading = useRef(false);
  const container = useRef<HTMLDivElement>(null);
  const favs = new Set(favorites);

  const loadMore = useCallback(async () => {
    if (loading.current || done) return;
    loading.current = true;
    const next = await loadMoreFeed(cityId, items.length);
    loading.current = false;
    if (next.length === 0) return setDone(true);
    setItems((prev) => [...prev, ...next.filter((n) => !prev.some((p) => p.id === n.id))]);
    if (next.length < 6) setDone(true);
  }, [cityId, done, items.length]);

  return (
    <div ref={container} className="h-full snap-y snap-mandatory overflow-y-scroll overscroll-contain [scrollbar-width:none]" data-testid="video-feed">
      {items.map((item, i) => (
        <FeedSlide
          key={item.id}
          item={item}
          favorite={favs.has(item.id)}
          muted={muted}
          onToggleSound={() => setMuted((m) => !m)}
          onVisible={() => { if (i >= items.length - 2) loadMore(); }}
          root={container}
        />
      ))}
      {done && (
        <section className="grid h-full snap-start place-items-center p-6 text-center">
          <div>
            <p className="text-lg font-semibold">Você viu todos os vídeos</p>
            <Link href="/busca" className="mt-4 inline-block rounded-lg bg-white px-4 py-2 font-semibold text-black">Buscar mais imóveis</Link>
          </div>
        </section>
      )}
    </div>
  );
}

function FeedSlide({ item, favorite, muted, onToggleSound, onVisible, root }: {
  item: FeedItem; favorite: boolean; muted: boolean; onToggleSound: () => void; onVisible: () => void; root: React.RefObject<HTMLDivElement | null>;
}) {
  const ref = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const counted = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        const v = video.current;
        if (!v) return;
        if (entry.isIntersecting) {
          v.play().catch(() => {});
          onVisible();
          if (!counted.current) {
            counted.current = true;
            createClient().rpc("log_event", { p_listing_id: item.id, p_type: "video_view", p_session_hash: sessionHash() }).then(() => {});
          }
        } else {
          v.pause();
        }
      },
      { root: root.current, threshold: 0.6 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [item.id, onVisible, root]);

  const facts = [
    item.bedrooms > 0 ? plural(item.bedrooms, "quarto", "quartos") : null,
    formatArea(item.areaM2),
    item.parkingSpots > 0 ? plural(item.parkingSpots, "vaga", "vagas") : null,
  ].filter(Boolean);

  return (
    <section ref={ref} className="relative h-full snap-start snap-always overflow-hidden" aria-label={item.title} data-testid="feed-item">
      <video
        ref={video}
        src={item.videoUrl}
        poster={item.posterUrl ?? undefined}
        muted={muted}
        loop
        playsInline
        preload="metadata"
        onClick={onToggleSound}
        className="absolute inset-0 h-full w-full cursor-pointer object-cover"
      />
      <button type="button" onClick={onToggleSound} className="absolute right-4 top-20 z-10 rounded-full bg-black/50 px-3 py-1 text-xs font-semibold">
        {muted ? "Ativar som" : "Sem som"}
      </button>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-4 pb-8 pt-24">
        <div className="pointer-events-auto mr-16 max-w-lg">
          {item.isSample && <span className="mb-2 inline-block rounded bg-amber-300 px-2 py-0.5 text-xs font-semibold text-black">Exemplo</span>}
          <p className="text-2xl font-bold">
            {formatBRL(item.priceCents)}
            {item.purpose === "rent" && <span className="text-base font-medium text-white/80">/mês</span>}
          </p>
          <h2 className="mt-1 line-clamp-2 font-semibold">{item.title}</h2>
          <p className="text-sm text-white/80">{item.place} · {facts.join(" · ")}</p>
          {item.advertiserName && (
            <p className="mt-2 flex items-center gap-1 text-sm">
              {item.advertiserName}
              {item.brokerVerified && <span className="flex items-center gap-0.5 rounded bg-white/20 px-1.5 text-xs"><IconCheck size={12} /> verificado</span>}
            </p>
          )}
          <Link href={item.url} className="mt-3 inline-block rounded-lg bg-white px-4 py-2 text-sm font-semibold text-black">Ver imóvel</Link>
        </div>
      </div>

      <div className="absolute bottom-24 right-3 z-10 flex flex-col items-center gap-4">
        <div className="flex flex-col items-center gap-1 text-xs">
          <FavoriteButton listingId={item.id} initial={favorite} />
          <span>Salvar</span>
        </div>
        <Link href={`${item.url}#contato`} className="flex flex-col items-center gap-1 text-xs">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-accent-400 text-ink shadow"><IconPhone size={18} /></span>
          <span>Contato</span>
        </Link>
      </div>
    </section>
  );
}
