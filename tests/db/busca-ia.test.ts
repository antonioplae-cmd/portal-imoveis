/**
 * Busca com IA no banco: comodidades exigidas filtram; preferências só ordenam.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { config } from "dotenv";

config({ path: ".env.local" });
const db = new Client({ connectionString: process.env.DATABASE_URL });
beforeAll(async () => {
  await db.connect();
  await db.query("set role anon");
});
afterAll(async () => {
  await db.query("reset role");
  await db.end();
});

const ids = async (filters: object): Promise<{ id: string; relevance: number }[]> =>
  (await db.query("select id, relevance from search_candidates($1) order by relevance desc", [JSON.stringify(filters)])).rows;

describe("busca com IA", () => {
  it("comodidades exigidas: só volta anúncio que tem todas", async () => {
    const all = await ids({ city: "sao-paulo" });
    const withBoth = await ids({ city: "sao-paulo", amenities: ["Varanda", "Elevador"] });
    expect(withBoth.length).toBeGreaterThan(0);
    expect(withBoth.length).toBeLessThan(all.length);
    await db.query("reset role");
    const { rows } = await db.query("select bool_and(amenities @> array['Varanda','Elevador']) as ok from listings where id = any($1)", [withBoth.map((r) => r.id)]);
    await db.query("set role anon");
    expect(rows[0].ok).toBe(true);
  });

  it("preferências não tiram nenhum anúncio e sobem os que as mencionam", async () => {
    const base = await ids({ city: "sao-paulo" });
    const prefs = ["metrô", "pet"];
    const ranked = await ids({ city: "sao-paulo", prefs });
    expect(ranked.length).toBe(base.length);

    const { rows } = await db.query("select id, pref from pref_matches($1, $2)", [ranked.map((r) => r.id).slice(0, 100), prefs]);
    const hits = new Map<string, number>();
    for (const r of rows) hits.set(r.id, (hits.get(r.id) ?? 0) + 1);
    expect(hits.size).toBeGreaterThan(0);

    // Quem atende às duas preferências vem antes de quem não atende a nenhuma
    const pos = (id: string) => ranked.findIndex((r) => r.id === id);
    const both = [...hits].filter(([, n]) => n === 2).map(([id]) => pos(id));
    const none = ranked.filter((r) => !hits.has(r.id)).map((r) => pos(r.id)).filter((p) => p >= 0);
    if (both.length && none.length) expect(Math.max(...both)).toBeLessThan(Math.min(...none));
  });

  it("preferência acha pela comodidade cadastrada mesmo sem estar no texto", async () => {
    const { rows } = await db.query(
      "select listing_matches_pref(to_tsvector('portuguese', 'texto qualquer'), array['Pet friendly'], 'pet') as a, listing_matches_pref(to_tsvector('portuguese', 'perto do metro'), '{}', 'metrô') as b, listing_matches_pref(to_tsvector('portuguese', 'x'), '{}', '  ') as c",
    );
    expect(rows[0]).toEqual({ a: true, b: true, c: false });
  });
});
