"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/data/auth";
import { getCities, getNeighborhoods } from "@/lib/data/listings";
import { createClient } from "@/lib/supabase/server";
import { parseSearchParams, toDbFilters, toSearchParams } from "@/lib/search/params";
import { describeSearch } from "@/lib/search/describe";

/** Salva a busca atual (a query string da página /busca) e liga o aviso por e-mail */
export async function saveSearch(formData: FormData): Promise<void> {
  const query = String(formData.get("query") ?? "").slice(0, 2000);
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?voltar=${encodeURIComponent(`/busca?${query}`)}`);

  const filters = parseSearchParams(Object.fromEntries(new URLSearchParams(query)));
  const cities = await getCities();
  const city = cities.find((c) => c.slug === filters.city) ?? cities[0];
  const hoods = await getNeighborhoods(city.slug);
  const clean = { ...filters, page: 1, sort: "relevancia" as const, request: undefined };

  const supabase = await createClient();
  const { error } = await supabase.from("saved_searches").insert({
    profile_id: user.id,
    name: describeSearch(clean, city.name, Object.fromEntries(hoods.map((n) => [n.slug, n.name]))),
    filters: toDbFilters(clean),
    query: toSearchParams(clean).toString(),
    notify: true,
  });
  if (error) {
    if (!error.message.includes("SAVED_SEARCH_LIMIT")) console.error(error);
    redirect(`/conta/alertas?erro=${error.message.includes("SAVED_SEARCH_LIMIT") ? "limite" : "falha"}`);
  }
  redirect("/conta/alertas?salva=1");
}

export async function toggleSavedSearch(formData: FormData): Promise<void> {
  const id = z.uuid().parse(formData.get("id"));
  const supabase = await createClient();
  await supabase.from("saved_searches").update({ notify: formData.get("notify") === "1" }).eq("id", id);
  revalidatePath("/conta/alertas");
}

export async function deleteSavedSearch(formData: FormData): Promise<void> {
  const id = z.uuid().parse(formData.get("id"));
  const supabase = await createClient();
  await supabase.from("saved_searches").delete().eq("id", id);
  revalidatePath("/conta/alertas");
}
