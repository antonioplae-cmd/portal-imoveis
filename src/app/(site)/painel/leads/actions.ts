"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/data/auth";

const STATUSES = ["new", "contacted", "visit_scheduled", "lost", "closed"] as const;

export async function updateLeadStatus(leadId: string, status: (typeof STATUSES)[number]): Promise<void> {
  const s = z.enum(STATUSES).parse(status);
  const supabase = await createClient();
  await supabase.from("leads").update({ status: s }).eq("id", z.uuid().parse(leadId));
  revalidatePath("/painel/leads");
}

/** Contestação: vai para a fila do admin (Fase 5). Se aceita, o contato deixa de contar nas estatísticas. */
export async function disputeLead(leadId: string, reason: string): Promise<{ ok: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Faça login de novo." };
  const r = z.string().trim().min(5, "Explique o motivo").max(500).safeParse(reason);
  if (!r.success) return { ok: false, error: r.error.issues[0].message };
  const db = createAdminClient();
  const { data } = await db
    .from("leads")
    .update({ disputed_at: new Date().toISOString(), dispute_reason: r.data, dispute_status: "open" })
    .eq("id", z.uuid().parse(leadId))
    .eq("advertiser_id", user.id)
    .is("disputed_at", null)
    .select("id");
  revalidatePath("/painel/leads");
  return data?.length ? { ok: true } : { ok: false, error: "Este contato já foi contestado." };
}
