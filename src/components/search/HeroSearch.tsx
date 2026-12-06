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
    <form action="/busca" method="get" className="rounded-xl border border-line bg-white p-3 shadow-[0_1px_2px_rgb(30_27_22/0.06)] sm:p-4" role="search">
      <div role="radiogroup" aria-label="Finalidade" className="mb-3 flex gap-5 border-b border-line px-1">
        {(["venda", "aluguel"] as const).map((p) => (
          <label key={p} className={`-mb-px cursor-pointer border-b-2 pb-2 pt-1 text-[0.9375rem] font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent-400 ${purpose === p ? "border-brand-900 text-brand-900" : "border-transparent text-muted hover:text-ink"}`}>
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
        <button className="flex h-12 items-center justify-center gap-2 rounded-lg bg-brand-900 px-6 font-medium text-paper hover:bg-brand-800">
          <IconSearch /> Buscar
        </button>
      </div>
    </form>
  );
}
