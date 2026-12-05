"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { useRouter, useSearchParams } from "next/navigation";
import { formatBRL, formatBRLShort } from "@/lib/format";

export type MapItem = {
  id: string;
  lat: number;
  lng: number;
  price_cents: number;
  purpose: "sale" | "rent";
  band: "none" | "home" | "destaque" | "topo";
  title: string;
  href: string;
  approximate: boolean;
};

type Props = {
  items: MapItem[];
  center: [number, number];
  zoom: number;
  bbox?: [number, number, number, number];
  activeId?: string | null;
};

const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = process.env.NEXT_PUBLIC_MAP_ATTRIBUTION ?? "&copy; OpenStreetMap contributors";

function priceIcon(item: MapItem, active: boolean) {
  const cls = ["price-marker", item.band === "topo" ? "is-topo" : "", item.band === "destaque" ? "is-destaque" : "", active ? "is-active" : ""].join(" ");
  return L.divIcon({
    className: "",
    html: `<span class="${cls}">${formatBRLShort(item.price_cents)}</span>`,
    iconSize: [0, 0],
  });
}

/** Ajusta o mapa aos resultados (só na primeira carga ou quando a lista muda sem área fixa) */
function FitToItems({ items, bbox }: { items: MapItem[]; bbox?: Props["bbox"] }) {
  const map = useMap();
  const key = items.map((i) => i.id).join(",");
  useEffect(() => {
    if (bbox) {
      map.fitBounds([[bbox[1], bbox[0]], [bbox[3], bbox[2]]]);
    } else if (items.length) {
      map.fitBounds(L.latLngBounds(items.map((i) => [i.lat, i.lng])), { padding: [40, 40], maxZoom: 15 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, bbox?.join(",")]);
  return null;
}

function MoveWatcher({ onMove }: { onMove: (b: L.LatLngBounds) => void }) {
  useMapEvents({ moveend: (e) => onMove(e.target.getBounds()), zoomend: (e) => onMove(e.target.getBounds()) });
  return null;
}

export default function SearchMap({ items, center, zoom, bbox, activeId }: Props) {
  const router = useRouter();
  const params = useSearchParams();
  const [moved, setMoved] = useState<L.LatLngBounds | null>(null);
  const firstFit = useRef(true);

  const markers = useMemo(() => items, [items]);

  function searchHere() {
    if (!moved) return;
    const p = new URLSearchParams(params.toString());
    p.set("area", [moved.getWest(), moved.getSouth(), moved.getEast(), moved.getNorth()].map((n) => n.toFixed(5)).join(","));
    p.delete("pagina");
    router.push(`/busca?${p.toString()}`);
    setMoved(null);
  }

  function clearArea() {
    const p = new URLSearchParams(params.toString());
    p.delete("area");
    p.delete("pagina");
    router.push(`/busca?${p.toString()}`);
  }

  return (
    <div className="relative h-full w-full">
      <MapContainer center={center} zoom={zoom} scrollWheelZoom className="h-full w-full" aria-label="Mapa dos resultados">
        <TileLayer url={TILE_URL} attribution={ATTRIBUTION} />
        <FitToItems items={items} bbox={bbox} />
        <MoveWatcher
          onMove={(b) => {
            // ignora o ajuste automático inicial
            if (firstFit.current) {
              firstFit.current = false;
              return;
            }
            setMoved(b);
          }}
        />
        {markers.map((item) => (
          <Marker
            key={item.id}
            position={[item.lat, item.lng]}
            icon={priceIcon(item, item.id === activeId)}
            zIndexOffset={item.id === activeId ? 1000 : item.band === "topo" ? 500 : 0}
            title={item.title}
          >
            <Popup>
              <a href={item.href} className="block font-semibold text-brand-800">
                {formatBRL(item.price_cents)}
                {item.purpose === "rent" ? "/mês" : ""}
              </a>
              <span className="block text-xs">{item.title}</span>
              {item.approximate && <span className="mt-1 block text-xs text-gray-500">Localização aproximada</span>}
            </Popup>
          </Marker>
        ))}
      </MapContainer>

      <div className="pointer-events-none absolute inset-x-0 top-3 z-[500] flex justify-center gap-2">
        {moved && (
          <button onClick={searchHere} className="pointer-events-auto rounded-full bg-brand-900 px-4 py-2 text-sm font-semibold text-white shadow-lg hover:bg-brand-800">
            Buscar nesta área
          </button>
        )}
        {bbox && !moved && (
          <button onClick={clearArea} className="pointer-events-auto rounded-full bg-white px-4 py-2 text-sm font-semibold text-ink shadow-lg ring-1 ring-line hover:bg-surface">
            Remover filtro de área
          </button>
        )}
      </div>
    </div>
  );
}
