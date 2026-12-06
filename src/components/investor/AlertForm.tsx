"use client";

import { useActionState } from "react";
import { createAlert, type AlertState } from "@/app/(site)/investidor/actions";
import { ActionForm } from "@/components/forms/ActionForm";
import { PROPERTY_TYPE_LABEL } from "@/lib/domain/types";

const field = "mt-1 h-11 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink";

export function AlertForm({ cities, defaultCity }: { cities: { id: string; name: string; uf: string }[]; defaultCity: string }) {
  const [state, action, pending] = useActionState<AlertState, FormData>(createAlert, {});
  return (
    <ActionForm action={action} className="grid gap-4 sm:grid-cols-2" aria-label="Novo alerta">
      <label className="text-sm font-medium">
        Cidade
        <select name="city_id" defaultValue={defaultCity} className={field}>
          {cities.map((c) => <option key={c.id} value={c.id}>{c.name} - {c.uf}</option>)}
        </select>
      </label>
      <label className="text-sm font-medium">
        Finalidade
        <select name="purpose" defaultValue="sale" className={field}>
          <option value="sale">Venda</option>
          <option value="rent">Aluguel</option>
        </select>
      </label>
      <fieldset className="sm:col-span-2">
        <legend className="text-sm font-medium">Tipos <span className="font-normal text-muted">(nenhum marcado = todos)</span></legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {Object.entries(PROPERTY_TYPE_LABEL).map(([type, label]) => (
            <label key={type} className="cursor-pointer">
              <input type="checkbox" name="tipo" value={type} className="peer sr-only" />
              <span className="block rounded-md border border-line px-3 py-1.5 text-sm peer-checked:border-brand-900 peer-checked:bg-brand-50 peer-focus-visible:outline-2 peer-focus-visible:outline-accent-400">{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="text-sm font-medium">
        Preço mínimo <span className="font-normal text-muted">(opcional)</span>
        <input name="min_price" inputMode="numeric" placeholder="R$ 300.000" className={field} />
      </label>
      <label className="text-sm font-medium">
        Preço máximo <span className="font-normal text-muted">(opcional)</span>
        <input name="max_price" inputMode="numeric" placeholder="R$ 900.000" className={field} />
      </label>
      <label className="text-sm font-medium">
        Desconto mínimo sobre a mediana do bairro
        <select name="min_discount_pct" defaultValue="15" className={field}>
          {[15, 20, 25, 30, 40].map((d) => <option key={d} value={d}>{d}%</option>)}
        </select>
      </label>
      <div className="flex items-end">
        <button disabled={pending} className="h-11 w-full rounded-lg bg-brand-900 px-5 text-sm font-medium text-paper hover:bg-brand-800 disabled:opacity-70">
          {pending ? "Salvando…" : "Criar alerta"}
        </button>
      </div>
      {state.error && <p role="alert" className="text-sm text-red-800 sm:col-span-2">{state.error}</p>}
      {state.message && <p role="status" className="text-sm text-brand-800 sm:col-span-2">{state.message}</p>}
    </ActionForm>
  );
}
