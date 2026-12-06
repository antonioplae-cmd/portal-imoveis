import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/data/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { deleteSavedSearch, toggleSavedSearch } from "./actions";

export const metadata: Metadata = { title: "Buscas salvas", robots: { index: false } };

export default async function SavedSearchesPage({ searchParams }: PageProps<"/conta/alertas">) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?voltar=/conta/alertas");
  const { salva, erro } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("saved_searches").select("id, name, query, notify, last_notified_at, created_at").order("created_at", { ascending: false });
  const searches = data ?? [];

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-medium">Buscas salvas</h1>
      <p className="mt-1 text-sm text-muted">Uma vez por dia, mandamos por e-mail os imóveis novos que entraram em cada busca com aviso ligado.</p>

      {salva && <p role="status" className="mt-4 rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-900">Busca salva. O primeiro aviso chega quando entrar um imóvel novo.</p>}
      {erro === "limite" && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">Você já tem 10 buscas salvas. Apague uma para salvar outra.</p>}
      {erro === "falha" && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">Não foi possível salvar a busca. Tente de novo.</p>}

      {searches.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-line p-8 text-center text-sm text-muted">
          Nenhuma busca salva. Na <Link href="/busca" className="underline">busca</Link>, use &quot;Salvar busca&quot; para receber os imóveis novos por e-mail.
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-line rounded-xl border border-line bg-white" data-testid="saved-searches">
          {searches.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <Link href={`/busca?${s.query}`} className="font-medium hover:underline">{s.name}</Link>
                <p className="text-xs text-muted">
                  {s.notify ? "Aviso diário ligado" : "Aviso desligado"} · salva em {formatDate(s.created_at)}
                  {s.last_notified_at && ` · último aviso em ${formatDate(s.last_notified_at)}`}
                </p>
              </div>
              <div className="flex gap-2">
                <form action={toggleSavedSearch}>
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="notify" value={s.notify ? "0" : "1"} />
                  <button className="rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-surface">{s.notify ? "Desligar aviso" : "Ligar aviso"}</button>
                </form>
                <form action={deleteSavedSearch}>
                  <input type="hidden" name="id" value={s.id} />
                  <button className="rounded-lg border border-line px-3 py-1.5 text-sm text-red-800 hover:bg-red-50">Apagar</button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
