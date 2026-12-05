"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect } from "react";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";

const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = process.env.NEXT_PUBLIC_MAP_ATTRIBUTION ?? "&copy; OpenStreetMap contributors";

const pin = L.divIcon({
  className: "",
  html: `<svg width="32" height="40" viewBox="0 0 24 30" style="transform:translate(-50%,-100%)"><path d="M12 29s-9-8.3-9-16a9 9 0 0 1 18 0c0 7.7-9 16-9 16Z" fill="#c25b06"/><circle cx="12" cy="13" r="3.5" fill="#fff"/></svg>`,
  iconSize: [0, 0],
});

type Point = { lat: number; lng: number };

function Recenter({ center, zoom }: { center: Point; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([center.lat, center.lng], zoom);
  }, [map, center.lat, center.lng, zoom]);
  return null;
}

function ClickToPlace({ onChange }: { onChange: (p: Point) => void }) {
  useMapEvents({ click: (e) => onChange({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

/** Toque no mapa (ou arraste o marcador) para marcar onde fica o imóvel */
export default function MapPicker({ value, center, onChange }: { value: Point | null; center: Point; onChange: (p: Point) => void }) {
  return (
    <MapContainer center={[center.lat, center.lng]} zoom={15} className="h-full w-full" aria-label="Mapa para marcar a localização do imóvel">
      <TileLayer url={TILE_URL} attribution={ATTRIBUTION} />
      <Recenter center={center} zoom={15} />
      <ClickToPlace onChange={onChange} />
      {value && (
        <Marker
          position={[value.lat, value.lng]}
          icon={pin}
          draggable
          eventHandlers={{ dragend: (e) => onChange((e.target as L.Marker).getLatLng()) }}
        />
      )}
    </MapContainer>
  );
}
