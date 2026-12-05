"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type ChooseState = { error?: string };

/** O anunciante escolhe quais anúncios ficam no ar dentro do limite do plano */
export async function chooseActiveListings(_prev: ChooseState, formData: FormData): Promise<ChooseState> {
  const ids = z.array(z.uuid()).parse(formData.getAll("keep"));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("choose_active_listings", { p_keep: ids });
  if (error) return { error: "Não foi possível salvar agora. Tente de novo." };
  const r = data as { ok: boolean; error?: string; limit?: number };
  if (!r.ok) {
    return { error: r.error === "plan_limit" ? `Seu plano permite até ${r.limit} anúncios ativos. Desmarque alguns.` : "Algum anúncio escolhido não pode voltar ao ar." };
  }
  revalidatePath("/painel", "layout");
  redirect("/painel/imoveis?limite=ok");
}
