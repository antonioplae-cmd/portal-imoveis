/**
 * Regras da Fase 4 no banco: selo de preço (comparáveis sem o próprio anúncio),
 * atualização automática, oportunidades só com plano, alertas do investidor
 * e buscas salvas. Tudo roda dentro de transações desfeitas no fim.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { config } from "dotenv";

config({ path: ".env.local" });
const db = new Client({ connectionString: process.env.DATABASE_URL });
beforeAll(async () => db.connect());
afterAll(async () => db.end());

type Q = <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>;
type H = { q: Q; as: (id: string) => Promise<void>; asAdmin: () => Promise<void> };

async function tx(fn: (h: H) => Promise<void>) {
  await db.query("begin");
  const q: Q = async (sql, params = []) => (await db.query(sql, params)).rows;
  try {
    await fn({
      q,
      as: async (id) => {
        await db.query("reset role");
        await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: id, role: "authenticated" })]);
        await db.query("set local role authenticated");
      },
      asAdmin: async () => {
        await db.query("reset role");
      },
    });
  } finally {
    await db.query("rollback");
  }
}

async function userId(key: string): Promise<string> {
  const { rows } = await db.query("select id from auth.users where email = $1", [`${key}@exemplo.invalid`]);
  return rows[0].id;
}

async function cityId(slug: string): Promise<string> {
  const { rows } = await db.query("select id from cities where slug = $1", [slug]);
  return rows[0].id;
}

/** Um anúncio avaliado de um grupo com pelo menos `min` comparáveis */
async function evaluatedListing(q: Q, min = 6) {
  const [row] = await q<{ id: string; comparables: number; ratio: string; price_cents: string; area_m2: string }>(
    `select l.id, e.comparables, e.ratio, l.price_cents, l.area_m2
     from listing_price_evals e join listings l on l.id = e.listing_id join cities c on c.id = l.city_id
     where e.comparables >= $1 and l.purpose = 'sale' and c.slug = 'sao-paulo'
     order by e.comparables desc, l.id limit 1`,
    [min],
  );
  return row;
}

/** Copia um anúncio ativo (mesmo grupo), publicado agora, com o preço multiplicado por `factor` */
async function cloneListing(q: Q, sourceId: string, factor: number): Promise<string> {
  const [row] = await q<{ id: string }>(
    `insert into listings (advertiser_id, advertiser_kind, agency_id, purpose, property_type, price_cents, area_m2, bedrooms, bathrooms,
       parking_spots, city_id, neighborhood_id, geom_public, title, description, status, published_at, expires_at, confirmed_at)
     select advertiser_id, advertiser_kind, agency_id, purpose, property_type, round(price_cents * $2::numeric), area_m2, bedrooms, bathrooms,
       parking_spots, city_id, neighborhood_id, geom_public, title, description, 'active', now(), now() + interval '30 days', now()
     from listings where id = $1 returning id`,
    [sourceId, factor],
  );
  return row.id;
}

describe("selo de preço", () => {
  it("compara com a mediana dos parecidos, sem contar o próprio anúncio", async () => {
    await tx(async ({ q }) => {
      const l = await evaluatedListing(q);
      const [expected] = await q<{ n: number; median: string }>(
        `select count(o.id)::int as n, percentile_cont(0.5) within group (order by o.price_per_m2) as median
         from listings l join listings o
           on o.neighborhood_id = l.neighborhood_id and o.property_type = l.property_type and o.purpose = l.purpose
          and bedroom_bucket(o.bedrooms) = bedroom_bucket(l.bedrooms) and o.status = 'active' and o.id <> l.id
         where l.id = $1`,
        [l.id],
      );
      const [e] = await q<{ comparables: number; median_price_per_m2: string }>("select * from listing_price_evals where listing_id = $1", [l.id]);
      expect(e.comparables).toBe(expected.n);
      expect(Number(e.median_price_per_m2)).toBeCloseTo(Number(expected.median), 1);
    });
  });

  it("recalcula sozinho quando o preço muda ou o anúncio sai do ar", async () => {
    await tx(async ({ q }) => {
      const l = await evaluatedListing(q);
      await q("update listings set price_cents = round(price_cents * 0.5) where id = $1", [l.id]);
      const [after] = await q<{ ratio: string }>("select ratio from listing_price_evals where listing_id = $1", [l.id]);
      expect(Number(after.ratio)).toBeCloseTo(Number(l.ratio) * 0.5, 2);

      // Um comparável sai do ar: some da tabela e os outros perdem um comparável
      const [other] = await q<{ id: string }>(
        `select o.id from listings l join listings o
           on o.neighborhood_id = l.neighborhood_id and o.property_type = l.property_type and o.purpose = l.purpose
          and bedroom_bucket(o.bedrooms) = bedroom_bucket(l.bedrooms) and o.status = 'active' and o.id <> l.id
         where l.id = $1 limit 1`,
        [l.id],
      );
      await q("update listings set status = 'paused' where id = $1", [other.id]);
      expect(await q("select 1 from listing_price_evals where listing_id = $1", [other.id])).toHaveLength(0);
      const [e] = await q<{ comparables: number }>("select comparables from listing_price_evals where listing_id = $1", [l.id]);
      expect(e.comparables).toBe(l.comparables - 1);
    });
  });

  it("a vitrine pública mostra os números do selo", async () => {
    await tx(async ({ q }) => {
      const l = await evaluatedListing(q);
      const [card] = await q<{ price_comparables: number; price_ratio: string }>(
        "select price_comparables, price_ratio from listing_cards where id = $1",
        [l.id],
      );
      expect(card.price_comparables).toBe(l.comparables);
      expect(Number(card.price_ratio)).toBeCloseTo(Number(l.ratio), 3);
    });
  });
});

describe("oportunidades e comparáveis", () => {
  it("exigem plano de investidor", async () => {
    const buyer = await userId("comprador");
    await tx(async ({ q, as }) => {
      await as(buyer);
      await expect(q("select * from investor_opportunities('sao-paulo')")).rejects.toThrow("INVESTOR_PLAN_REQUIRED");
    });
    await tx(async ({ q, as }) => {
      const l = await evaluatedListing(q);
      await as(buyer);
      await expect(q("select * from listing_comparables($1)", [l.id])).rejects.toThrow("INVESTOR_PLAN_REQUIRED");
    });
  });

  it("com plano, lista só imóveis abaixo da média, do maior desconto para o menor", async () => {
    const investor = await userId("investidor");
    await tx(async ({ q, as }) => {
      const l = await evaluatedListing(q);
      const cheap = await cloneListing(q, l.id, 0.5);
      await as(investor);
      const rows = await q<{ r: { id: string; price_ratio: number; discount_pct: number; total_count: number } }>(
        "select r from investor_opportunities('sao-paulo', 'sale', null, 15, 0.85, 5, 1000, 0) r",
      );
      expect(rows.length).toBeGreaterThan(0);
      const ratios = rows.map((x) => Number(x.r.price_ratio));
      expect(ratios.every((r) => r <= 0.85)).toBe(true);
      expect([...ratios].sort((a, b) => a - b)).toEqual(ratios);
      expect(rows.some((x) => x.r.id === cheap)).toBe(true);
      expect(rows[0].r.total_count).toBe(rows.length);

      const comps = await q<{ r: { id: string } }>("select r from listing_comparables($1) r", [l.id]);
      expect(comps.length).toBeGreaterThanOrEqual(5);
      expect(comps.some((c) => c.r.id === l.id)).toBe(false);
    });
  });
});

describe("alertas do investidor", () => {
  it("bloqueiam quem não tem plano e respeitam o limite de cidades", async () => {
    const buyer = await userId("comprador");
    const investor = await userId("investidor");
    const sp = await cityId("sao-paulo");
    const camp = await cityId("campinas");
    await tx(async ({ q }) => {
      await expect(q("insert into investor_alerts (profile_id, city_id) values ($1, $2)", [buyer, sp])).rejects.toThrow("ALERT_NO_PLAN");
    });
    await tx(async ({ q }) => {
      await expect(q("insert into investor_alerts (profile_id, city_id, min_discount_pct) values ($1, $2, 70)", [investor, sp])).rejects.toThrow("ALERT_DISCOUNT_RANGE");
    });
    await tx(async ({ q }) => {
      await expect(
        q("insert into investor_alerts (profile_id, city_id, min_price_cents, max_price_cents) values ($1, $2, 900, 100)", [investor, sp]),
      ).rejects.toThrow("ALERT_PRICE_RANGE");
    });
    await tx(async ({ q }) => {
      // Plano Radar: 1 cidade. Já tem São Paulo; Campinas passa do limite (pausado, pode)
      await q("update subscriptions set plan_id = 'radar' where profile_id = $1 and audience = 'investor'", [investor]);
      await q("savepoint antes");
      await expect(q("insert into investor_alerts (profile_id, city_id) values ($1, $2)", [investor, camp])).rejects.toThrow("ALERT_CITY_LIMIT");
      await q("rollback to savepoint antes");
      await q("insert into investor_alerts (profile_id, city_id, active) values ($1, $2, false)", [investor, camp]);
      await q("insert into investor_alerts (profile_id, city_id) values ($1, $2)", [investor, sp]);
    });
  });

  it("avisam uma vez sobre imóvel novo abaixo da média, conforme a frequência do plano", async () => {
    const investor = await userId("investidor");
    const sp = await cityId("sao-paulo");
    await tx(async ({ q }) => {
      const [alert] = await q<{ id: string }>(
        "insert into investor_alerts (profile_id, city_id, purpose, min_discount_pct) values ($1, $2, 'sale', 20) returning id",
        [investor, sp],
      );
      const l = await evaluatedListing(q);
      const cheap = await cloneListing(q, l.id, 0.5);
      const fair = await cloneListing(q, l.id, 1 / Number(l.ratio));

      const matches = await q<{ alert_id: string; listing_id: string; discount_pct: string }>(
        "select * from investor_alert_matches(array['immediate']::alert_frequency[]) where alert_id = $1",
        [alert.id],
      );
      expect(matches.map((m) => m.listing_id)).toContain(cheap);
      expect(matches.map((m) => m.listing_id)).not.toContain(fair);
      // Imóveis publicados antes do alerta não entram
      expect(matches.map((m) => m.listing_id)).not.toContain(l.id);
      expect(Number(matches.find((m) => m.listing_id === cheap)!.discount_pct)).toBeGreaterThanOrEqual(20);

      // Plano Investidor é "imediato": o envio diário (só 'daily') não pega esse alerta
      const daily = await q("select * from investor_alert_matches(array['daily']::alert_frequency[]) where alert_id = $1", [alert.id]);
      expect(daily).toHaveLength(0);

      await q("insert into alert_deliveries (alert_kind, alert_id, listing_id) values ('investor', $1, $2)", [alert.id, cheap]);
      const again = await q("select * from investor_alert_matches(array['immediate']::alert_frequency[]) where alert_id = $1 and listing_id = $2", [alert.id, cheap]);
      expect(again).toHaveLength(0);
    });
  });
});

describe("buscas salvas", () => {
  it("avisam sobre imóveis novos desde o último aviso", async () => {
    const buyer = await userId("comprador");
    await tx(async ({ q }) => {
      const l = await evaluatedListing(q);
      const [src] = await q<{ neighborhood: string; type: string }>(
        "select n.slug as neighborhood, l.property_type as type from listings l join neighborhoods n on n.id = l.neighborhood_id where l.id = $1",
        [l.id],
      );
      const [s] = await q<{ id: string }>(
        `insert into saved_searches (profile_id, name, filters, created_at)
         values ($1, 'teste', $2, now() - interval '1 minute') returning id`,
        [buyer, JSON.stringify({ city: "sao-paulo", purpose: "sale", neighborhoods: [src.neighborhood], types: [src.type] })],
      );
      const fresh = await cloneListing(q, l.id, 1);
      const rows = await q<{ listing_id: string }>("select listing_id from saved_search_matches() where search_id = $1", [s.id]);
      expect(rows.map((r) => r.listing_id)).toEqual([fresh]);

      await q("update saved_searches set last_notified_at = now() where id = $1", [s.id]);
      expect(await q("select 1 from saved_search_matches() where search_id = $1", [s.id])).toHaveLength(0);
    });
  });

  it("no máximo 10 por pessoa", async () => {
    const buyer = await userId("comprador");
    await tx(async ({ q }) => {
      await q("delete from saved_searches where profile_id = $1", [buyer]);
      for (let i = 0; i < 10; i++) {
        await q("insert into saved_searches (profile_id, name, filters) values ($1, $2, '{}')", [buyer, `b${i}`]);
      }
      await expect(q("insert into saved_searches (profile_id, name, filters) values ($1, 'b11', '{}')", [buyer])).rejects.toThrow("SAVED_SEARCH_LIMIT");
    });
  });
});
