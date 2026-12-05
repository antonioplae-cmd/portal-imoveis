"use client";

import { useState } from "react";
import { IconSearch } from "@/components/ui/icons";

type Props = {
  cities: { slug: string; name: string; uf: string }[];
  neighborhoodsByCity: Record<string, { slug: string; name: string }[]>;
  initialCity: string;
};

export function HeroSearch({ cities, neighborhoodsByCity, initialCity }: Props) {
  const [purpose, setPurpose] = useState<"venda" | "aluguel">("venda");
  const [city, setCity] = useState(initialCity);
  const hoods = neighborhoodsByCity[city] ?? [];

  return (
    <form action="/busca" method="get" className="rounded-2xl bg-white p-3 shadow-xl ring-1 ring-black/5 sm:p-4" role="search">
      <div role="radiogroup" aria-label="Finalidade" className="mb-3 inline-flex rounded-lg bg-surface p-1">
        {(["venda", "aluguel"] as const).map((p) => (
          <label key={p} className={`cursor-pointer rounded-md px-4 py-1.5 text-sm font-semibold ${purpose === p ? "bg-white text-brand-900 shadow" : "text-muted"}`}>
            <input type="radio" name="finalidade" value={p} checked={purpose === p} onChange={() => setPurpose(p)} className="sr-only" />
            {p === "venda" ? "Comprar" : "Alugar"}
          </label>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <label className="block">
          <span className="sr-only">Cidade</span>
          <select
            name="cidade"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="h-12 w-full rounded-lg border border-line bg-white px-3 text-base"
          >
            {cities.map((c) => (
              <option key={c.slug} value={c.slug}>{c.name} - {c.uf}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="sr-only">Bairro</span>
          <select name="bairro" defaultValue="" key={city} className="h-12 w-full rounded-lg border border-line bg-white px-3 text-base">
            <option value="">Todos os bairros</option>
            {hoods.map((n) => (
              <option key={n.slug} value={n.slug}>{n.name}</option>
            ))}
          </select>
        </label>
        <button className="flex h-12 items-center justify-center gap-2 rounded-lg bg-accent-400 px-6 font-bold text-ink hover:bg-accent-300">
          <IconSearch /> Buscar
        </button>
      </div>
    </form>
  );
}
