import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type PublicReview = {
  id: string;
  reviewer_name: string;
  rating: number;
  comment: string | null;
  reply: string | null;
  replied_at: string | null;
  created_at: string;
};

export type BrokerRating = { average: number | null; reviews: number };

const COLUMNS = "id, reviewer_name, rating, comment, reply, replied_at, created_at";

export const brokerRating = cache(async (brokerId: string): Promise<BrokerRating> => {
  const supabase = await createClient();
  const { data } = await supabase.from("broker_rating_stats").select("average, reviews").eq("broker_id", brokerId).maybeSingle();
  return { average: data ? Number(data.average) : null, reviews: data?.reviews ?? 0 };
});

export async function brokerReviews(brokerId: string, limit = 30): Promise<PublicReview[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("broker_reviews")
    .select(COLUMNS)
    .eq("broker_id", brokerId)
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as PublicReview[];
}
