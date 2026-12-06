"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { Circle, MapContainer, Marker, TileLayer } from "react-leaflet";
import { RULES } from "@/config/rules";

const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = process.env.NEXT_PUBLIC_MAP_ATTRIBUTION ?? "&copy; OpenStreetMap contributors";

const pin = L.divIcon({
  className: "",
  html: `<svg width="32" height="40" viewBox="0 0 24 30" style="transform:translate(-50%,-100%)"><path d="M12 29s-9-8.3-9-16a9 9 0 0 1 18 0c0 7.7-9 16-9 16Z" fill="#1c3329"/><circle cx="12" cy="13" r="3.5" fill="#fff"/></svg>`,
  iconSize: [0, 0],
});

/** Mapa do imóvel: ponto exato ou círculo de localização aproximada, conforme o anunciante escolheu. */
export default function ListingMap({ lat, lng, exact }: { lat: number; lng: number; exact: boolean }) {
  return (
    <MapContainer center={[lat, lng]} zoom={exact ? 16 : 15} scrollWheelZoom={false} className="h-full w-full" aria-label="Mapa da localização do imóvel">
      <TileLayer url={TILE_URL} attribution={ATTRIBUTION} />
      {exact ? (
        <Marker position={[lat, lng]} icon={pin} />
      ) : (
        <Circle center={[lat, lng]} radius={RULES.approximateRadiusMeters} pathOptions={{ color: "#2d6049", fillColor: "#579377", fillOpacity: 0.25, weight: 2 }} />
      )}
    </MapContainer>
  );
}
