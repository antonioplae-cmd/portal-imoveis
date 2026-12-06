import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type LocationRow = {
  neighborhood_slug: string | null;
  neighborhood_name: string | null;
  total: number;
  apartments: number;
  houses: number;
  median_price_cents: number | null;
  median_apartment_ppm2: number | null;
  apartment_sample: number;
  updated_at: string | null;
};

/** Números reais de uma cidade (linha com bairro nulo) e de cada bairro com anúncios ativos */
export const locationSummary = cache(async (citySlug: string, purpose: "sale" | "rent"): Promise<LocationRow[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("location_summary", { p_city_slug: citySlug, p_purpose: purpose });
  if (error) throw error;
  return ((data ?? []) as LocationRow[]).map((r) => ({
    ...r,
    median_price_cents: r.median_price_cents == null ? null : Number(r.median_price_cents),
    median_apartment_ppm2: r.median_apartment_ppm2 == null ? null : Number(r.median_apartment_ppm2),
  }));
});
