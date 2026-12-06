"use server";

import { z } from "zod";
import { getFeed, type FeedItem } from "@/lib/data/feed";

/** Próxima página do feed (rolagem infinita) */
export async function loadMoreFeed(cityId: string | null, offset: number): Promise<FeedItem[]> {
  const city = cityId && z.uuid().safeParse(cityId).success ? cityId : null;
  const from = z.number().int().min(0).max(500).safeParse(offset);
  if (!from.success) return [];
  return getFeed(city, from.data);
}
