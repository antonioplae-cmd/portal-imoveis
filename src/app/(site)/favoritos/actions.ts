"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type ToggleResult = { ok: true; favorite: boolean } | { ok: false; needsLogin: true };

export async function toggleFavorite(listingId: string): Promise<ToggleResult> {
  const id = z.string().uuid().parse(listingId);
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return { ok: false, needsLogin: true };

  const { data: existing } = await supabase.from("favorites").select("listing_id").eq("listing_id", id).maybeSingle();
  if (existing) {
    await supabase.from("favorites").delete().eq("listing_id", id).eq("profile_id", userId);
  } else {
    await supabase.from("favorites").insert({ listing_id: id, profile_id: userId });
    await supabase.rpc("log_event", { p_listing_id: id, p_type: "favorite", p_session_hash: `u:${userId}` });
  }
  revalidatePath("/favoritos");
  return { ok: true, favorite: !existing };
}
