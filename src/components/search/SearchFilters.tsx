"use client";

import { useRouter } from "next/navigation";
import type { SearchFilters as Filters } from "@/lib/search/params";
import { SORT_LABEL, TYPE_PARAM, type SortKey } from "@/lib/search/params";
import { PROPERTY_TYPE_LABEL } from "@/lib/domain/types";
import { IconFilter } from "@/components/ui/icons";
import { amenitySlug } from "@/lib/domain/listing";

type Props = {
  filters: Filters;
  cities: { slug: string; name: string; uf: string }[];
  neighborhoods: { slug: string; name: string }[];
};

const field = "mt-1 block h-11 w-full rounded-lg border border-line bg-white px-3 text-sm";
const COUNTS = [1, 2, 3, 4];

function CountPicker({ name, label, value }: { name: string; label: string; value?: number }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium">{label}</legend>
      <div className="mt-1 flex gap-1">
        <label className="flex-1">
          <input type="radio" name={name} value="" defaultChecked={!value} className="peer sr-only" />
          <span className="block cursor-pointer rounded-lg border border-line py-2 text-center text-sm peer-checked:border-brand-700 peer-checked:bg-brand-50 peer-checked:font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-accent-400">
            Todos
          </span>
        </label>
        {COUNTS.map((n) => (
          <label key={n} className="flex-1">
            <input type="radio" name={name} value={n} defaultChecked={value === n} className="peer sr-only" />
            <span className="block cursor-pointer rounded-lg border border-line py-2 text-center text-sm peer-checked:border-brand-700 peer-checked:bg-brand-50 peer-checked:font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-accent-400">
              {n}+
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function SearchFilters({ filters: f, cities, neighborhoods }: Props) {
  const router = useRouter();
  const typeParam = Object.fromEntries(Object.entries(TYPE_PARAM).map(([k, v]) => [v, k]));
  const activeCount =
    f.types.length +
    f.neighborhoods.length +
    [f.priceMin, f.priceMax, f.bedroomsMin, f.bathroomsMin, f.parkingMin, f.areaMin, f.areaMax, f.advertiserKind, f.q].filter(Boolean).length +
    f.amenities.length;

  return (
    <form action="/busca" method="get" className="border-b border-line bg-white" role="search" aria-label="Filtros da busca">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-end gap-2 px-4 py-3 sm:gap-3">
        <div role="radiogroup" aria-label="Finalidade" className="inline-flex rounded-lg bg-surface p-1">
          {(["venda", "aluguel"] as const).map((p) => (
            <label key={p} className="cursor-pointer">
              <input
                type="radio"
                name="finalidade"
                value={p}
                defaultChecked={(f.purpose === "rent") === (p === "aluguel")}
                onChange={(e) => e.currentTarget.form?.requestSubmit()}
                className="peer sr-only"
              />
              <span className="block rounded-md px-4 py-1.5 text-sm font-semibold text-muted peer-checked:bg-white peer-checked:text-brand-900 peer-checked:shadow peer-focus-visible:ring-2 peer-focus-visible:ring-accent-400">
                {p === "venda" ? "Comprar" : "Alugar"}
              </span>
            </label>
          ))}
        </div>

        <label className="min-w-36 flex-1 text-sm font-medium sm:min-w-40 sm:flex-none">
          <span className="sr-only">Cidade</span>
          <select name="cidade" defaultValue={f.city} className={field + " mt-0"} onChange={(e) => {
            const form = e.currentTarget.form!;
            form.querySelectorAll<HTMLInputElement>('input[name="bairro"]').forEach((el) => (el.checked = false));
            form.requestSubmit();
          }}>
            {cities.map((c) => (
              <option key={c.slug} value={c.slug}>{c.name} - {c.uf}</option>
            ))}
          </select>
        </label>

        <label className="hidden min-w-48 flex-1 text-sm font-medium sm:block sm:max-w-xs">
          <span className="sr-only">Palavra-chave</span>
          <input name="q" defaultValue={f.q} placeholder="Ex.: varanda, metrô, piscina" className={field + " mt-0"} />
        </label>

        <details className="group relative">
          <summary className="flex h-11 cursor-pointer list-none items-center gap-2 rounded-lg border border-line px-4 text-sm font-semibold hover:bg-surface">
            <IconFilter size={18} /> Filtros
            {activeCount > 0 && <span className="rounded-full bg-brand-900 px-2 text-xs text-white">{activeCount}</span>}
          </summary>
          <div className="fixed inset-x-0 bottom-0 top-16 z-[700] overflow-y-auto bg-white p-4 shadow-2xl sm:absolute sm:inset-auto sm:left-0 sm:top-full sm:mt-2 sm:max-h-[75vh] sm:w-[560px] sm:rounded-xl sm:border sm:border-line">
            <div className="grid gap-5 sm:grid-cols-2">
              <fieldset className="sm:col-span-2">
                <legend className="text-sm font-medium">Tipo de imóvel</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {Object.entries(PROPERTY_TYPE_LABEL).map(([type, label]) => (
                    <label key={type}>
                      <input type="checkbox" name="tipo" value={typeParam[type]} defaultChecked={f.types.includes(type as never)} className="peer sr-only" />
                      <span className="block cursor-pointer rounded-full border border-line px-3 py-1.5 text-sm peer-checked:border-brand-700 peer-checked:bg-brand-50 peer-checked:font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-accent-400">
                        {label}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <label className="text-sm font-medium">
                Preço mínimo (R$)
                <input name="preco_min" inputMode="numeric" defaultValue={f.priceMin ?? ""} placeholder="Sem mínimo" className={field} />
              </label>
              <label className="text-sm font-medium">
                Preço máximo (R$)
                <input name="preco_max" inputMode="numeric" defaultValue={f.priceMax ?? ""} placeholder="Sem máximo" className={field} />
              </label>

              <CountPicker name="quartos" label="Quartos" value={f.bedroomsMin} />
              <CountPicker name="banheiros" label="Banheiros" value={f.bathroomsMin} />
              <CountPicker name="vagas" label="Vagas" value={f.parkingMin} />

              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm font-medium">
                  Área mín. (m²)
                  <input name="area_min" inputMode="numeric" defaultValue={f.areaMin ?? ""} className={field} />
                </label>
                <label className="text-sm font-medium">
                  Área máx. (m²)
                  <input name="area_max" inputMode="numeric" defaultValue={f.areaMax ?? ""} className={field} />
                </label>
              </div>

              <label className="text-sm font-medium">
                Anunciado por
                <select name="anunciante" defaultValue={f.advertiserKind === "broker" ? "corretor" : f.advertiserKind === "owner" ? "proprietario" : ""} className={field}>
                  <option value="">Todos</option>
                  <option value="corretor">Corretores</option>
                  <option value="proprietario">Proprietários</option>
                </select>
              </label>

              <fieldset className="sm:col-span-2">
                <legend className="text-sm font-medium">Bairros</legend>
                <div className="mt-2 grid max-h-48 grid-cols-2 gap-1 overflow-y-auto">
                  {neighborhoods.map((n) => (
                    <label key={n.slug} className="flex items-center gap-2 rounded px-1 py-1 text-sm hover:bg-surface">
                      <input type="checkbox" name="bairro" value={n.slug} defaultChecked={f.neighborhoods.includes(n.slug)} className="h-4 w-4 accent-brand-700" />
                      {n.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
            {f.bbox && <input type="hidden" name="area" value={f.bbox.join(",")} />}
            {/* Da busca com IA: continuam valendo ao mudar os outros filtros */}
            {f.amenities.length > 0 && <input type="hidden" name="comodidades" value={f.amenities.map(amenitySlug).join(",")} />}
            {f.prefs.length > 0 && <input type="hidden" name="prefs" value={f.prefs.join(",")} />}
            {f.request && <input type="hidden" name="pedido" value={f.request} />}
            <div className="sticky bottom-0 mt-5 flex gap-2 bg-white pt-3">
              <button
                type="button"
                className="h-11 flex-1 rounded-lg border border-line text-sm font-semibold hover:bg-surface"
                onClick={() => router.push(`/busca?cidade=${f.city}&finalidade=${f.purpose === "rent" ? "aluguel" : "venda"}`)}
              >
                Limpar
              </button>
              <button className="h-11 flex-[2] rounded-lg bg-brand-900 text-sm font-semibold text-white hover:bg-brand-800">Ver resultados</button>
            </div>
          </div>
        </details>

        <label className="ml-auto text-sm font-medium">
          <span className="sr-only">Ordenar por</span>
          <select name="ordem" defaultValue={f.sort} onChange={(e) => e.currentTarget.form?.requestSubmit()} className={field + " mt-0"}>
            {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => (
              <option key={k} value={k}>{SORT_LABEL[k]}</option>
            ))}
          </select>
        </label>
        <button className="hidden h-11 rounded-lg bg-brand-900 px-5 text-sm font-medium text-paper hover:bg-brand-800 sm:block">Buscar</button>
      </div>
    </form>
  );
}
