"use client";

import dynamic from "next/dynamic";
import { useState, type ReactNode } from "react";
import type { MapItem } from "@/components/map/SearchMap";
import { IconList, IconMap } from "@/components/ui/icons";

const SearchMap = dynamic(() => import("@/components/map/SearchMap"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center bg-surface text-sm text-muted">Carregando mapa…</div>,
});

type Props = {
  list: ReactNode;
  mapItems: MapItem[];
  center: [number, number];
  zoom: number;
  bbox?: [number, number, number, number];
};

/**
 * Desktop: lista e mapa lado a lado.
 * Celular: alterna entre lista e mapa com um botão flutuante.
 */
export function SearchView({ list, mapItems, center, zoom, bbox }: Props) {
  const [view, setView] = useState<"list" | "map">("list");
  const [activeId, setActiveId] = useState<string | null>(null);

  function trackHover(e: React.MouseEvent | React.FocusEvent) {
    const el = (e.target as HTMLElement).closest("[data-listing-id]");
    setActiveId(el?.getAttribute("data-listing-id") ?? null);
  }

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_42%] lg:gap-0">
      <div
        className={`${view === "map" ? "hidden" : "block"} lg:block`}
        onMouseOver={trackHover}
        onFocus={trackHover}
        onMouseLeave={() => setActiveId(null)}
      >
        {list}
      </div>
      <div
        className={`${view === "list" ? "hidden" : "block"} h-[calc(100dvh-8rem)] lg:sticky lg:top-16 lg:block lg:h-[calc(100dvh-4rem)]`}
      >
        <SearchMap items={mapItems} center={center} zoom={zoom} bbox={bbox} activeId={activeId} />
      </div>

      <button
        type="button"
        onClick={() => setView(view === "list" ? "map" : "list")}
        className="fixed bottom-5 left-1/2 z-[600] flex -translate-x-1/2 items-center gap-2 rounded-full bg-brand-900 px-5 py-3 text-sm font-semibold text-white shadow-xl lg:hidden"
      >
        {view === "list" ? (
          <>
            <IconMap size={18} /> Ver mapa
          </>
        ) : (
          <>
            <IconList size={18} /> Ver lista
          </>
        )}
      </button>
    </div>
  );
}
