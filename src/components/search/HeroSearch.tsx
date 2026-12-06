"use client";

import { useState } from "react";
import { IconSearch } from "@/components/ui/icons";
import { AiSearchForm } from "./AiSearchForm";

type Props = {
  cities: { slug: string; name: string; uf: string }[];
  neighborhoodsByCity: Record<string, { slug: string; name: string }[]>;
  initialCity: string;
};

type Mode = "ia" | "venda" | "aluguel";
const TABS: { mode: Mode; label: string }[] = [
  { mode: "ia", label: "Descrever com IA" },
  { mode: "venda", label: "Comprar" },
  { mode: "aluguel", label: "Alugar" },
];

export function HeroSearch({ cities, neighborhoodsByCity, initialCity }: Props) {
  const [mode, setMode] = useState<Mode>("ia");
  const [city, setCity] = useState(initialCity);
  const hoods = neighborhoodsByCity[city] ?? [];

  return (
    <div className="rounded-xl border border-line bg-white p-3 shadow-[0_1px_2px_rgb(30_27_22/0.06)] sm:p-4">
      <div role="tablist" aria-label="Como buscar" className="mb-3 flex gap-5 border-b border-line px-1">
        {TABS.map((t) => (
          <button
            key={t.mode}
            type="button"
            role="tab"
            id={`aba-${t.mode}`}
            aria-selected={mode === t.mode}
            aria-controls="painel-busca"
            onClick={() => setMode(t.mode)}
            className={`-mb-px border-b-2 pb-2 pt-1 text-[0.9375rem] font-medium ${mode === t.mode ? "border-brand-900 text-brand-900" : "border-transparent text-muted hover:text-ink"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div id="painel-busca" role="tabpanel" aria-labelledby={`aba-${mode}`}>
        {mode === "ia" ? (
          <AiSearchForm city={city} compact />
        ) : (
          <form action="/busca" method="get" role="search" aria-label="Busca por filtros">
            <input type="hidden" name="finalidade" value={mode} />
            <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <label className="block">
                <span className="sr-only">Cidade</span>
                <select name="cidade" value={city} onChange={(e) => setCity(e.target.value)} className="h-12 w-full rounded-lg border border-line bg-white px-3 text-base">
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
        )}
      </div>
    </div>
  );
}
