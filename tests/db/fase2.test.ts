/**
 * Regras da Fase 2 no banco: limite do plano, cota de destaques, moderação, expiração e permissões.
 * Tudo roda dentro de transações desfeitas no fim (o seed não muda).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { config } from "dotenv";

config({ path: ".env.local" });
const db = new Client({ connectionString: process.env.DATABASE_URL });
beforeAll(async () => db.connect());
afterAll(async () => db.end());

type Q = <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>;

/** Transação desfeita no fim. `as(user)` troca para o papel do usuário logado; `asAdmin()` volta ao superusuário. */
async function tx(fn: (h: { q: Q; as: (id: string) => Promise<void>; asAdmin: () => Promise<void> }) => Promise<void>) {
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

/** Cria (como superusuário) N rascunhos completos copiando um anúncio do anunciante, com 3 fotos cada */
async function completeDrafts(q: Q, advertiser: string, n: number): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const [row] = await q<{ id: string }>(
      `insert into listings (advertiser_id, advertiser_kind, agency_id, purpose, property_type, price_cents, area_m2, bedrooms,
         city_id, neighborhood_id, geom_public, title, description, status)
       select advertiser_id, advertiser_kind, agency_id, purpose, property_type, price_cents, area_m2, bedrooms,
         city_id, neighborhood_id, geom_public, title, repeat('Descrição completa. ', 6), 'draft'
       from listings where advertiser_id = $1 order by created_at limit 1
       returning id`,
      [advertiser],
    );
    for (let p = 0; p < 3; p++) {
      await q("insert into listing_media (listing_id, kind, storage_path, position) values ($1, 'photo', $2, $3)", [row.id, `x/${row.id}/${p}.webp`, p]);
    }
    ids.push(row.id);
  }
  return ids;
}

describe("publicação e limite do plano", () => {
  it("corretor no Grátis publica até 5 anúncios ativos e o 6º é bloqueado", async () => {
    const gabriela = await userId("gabriela");
    await tx(async ({ q, as, asAdmin }) => {
      const [{ n }] = await q<{ n: number }>("select count(*)::int as n from listings where advertiser_id = $1 and status in ('active','pending_review')", [gabriela]);
      expect(n).toBeLessThanOrEqual(5);
      const drafts = await completeDrafts(q, gabriela, 6 - n);
      await as(gabriela);
      const results = [];
      for (const id of drafts) results.push((await q<{ r: { ok: boolean; error?: string; status?: string } }>("select publish_listing($1) as r", [id]))[0].r);
      expect(results.slice(0, -1).every((r) => r.ok && r.status === "active")).toBe(true);
      expect(results.at(-1)).toMatchObject({ ok: false, error: "plan_limit", limit: 5 });
      await asAdmin();
      const [pub] = await q<{ expires_in: number }>("select extract(day from expires_at - now())::int as expires_in from listings where id = $1", [drafts[0]]);
      expect(pub.expires_in).toBeGreaterThanOrEqual(29);
    });
  });

  it("rascunho incompleto informa as etapas que faltam", async () => {
    const gabriela = await userId("gabriela");
    await tx(async ({ q, as }) => {
      await as(gabriela);
      const [{ id }] = await q<{ id: string }>("select create_listing_draft('sale', 'apartment') as id");
      const [{ r }] = await q<{ r: { error: string; missing: string[] } }>("select publish_listing($1) as r", [id]);
      expect(r.error).toBe("incomplete");
      expect(r.missing).toEqual(["preco", "detalhes", "local", "texto", "fotos"]);
    });
  });

  it("corretor com CRECI pendente não publica", async () => {
    const joao = await userId("joao");
    await tx(async ({ q, as }) => {
      await as(joao);
      const [{ id }] = await q<{ id: string }>("select create_listing_draft('sale', 'house') as id");
      const [{ r }] = await q<{ r: { error: string } }>("select publish_listing($1) as r", [id]);
      expect(r.error).toBe("creci_not_approved");
    });
  });

  it("anúncio de proprietário vai para revisão; reprovado e corrigido volta para a fila", async () => {
    const paulo = await userId("paulo");
    await tx(async ({ q, as, asAdmin }) => {
      await q("update owners set cpf_hash = 'teste', ownership_declared_at = now() where profile_id = $1", [paulo]);
      await q("update profiles set phone_verified_at = now() where id = $1", [paulo]);
      await q("update listings set status = 'paused', paused_reason = 'manual' where advertiser_id = $1 and status = 'active'", [paulo]);
      const [draft] = await completeDrafts(q, paulo, 1);
      await as(paulo);
      const [{ r }] = await q<{ r: { ok: boolean; status: string } }>("select publish_listing($1) as r", [draft]);
      expect(r).toMatchObject({ ok: true, status: "pending_review" });
      await asAdmin();
      await q("update listings set status = 'paused', paused_reason = 'moderation', moderation_note = 'Foto errada' where id = $1", [draft]);
      await as(paulo);
      const [{ r: again }] = await q<{ r: { status: string } }>("select publish_listing($1) as r", [draft]);
      expect(again.status).toBe("pending_review");
    });
  });

  it("ninguém publica, destaca ou pausa anúncio de outra pessoa", async () => {
    const [ana, gabriela] = [await userId("ana"), await userId("gabriela")];
    await tx(async ({ q, as }) => {
      const [{ id }] = await q<{ id: string }>("select id from listings where advertiser_id = $1 and status = 'active' limit 1", [ana]);
      await as(gabriela);
      for (const fn of ["publish_listing", "start_boost", "confirm_listing"]) {
        const [{ r }] = await q<{ r: { error: string } }>(`select ${fn}($1) as r`, [id]);
        expect(r.error).toBe("not_found");
      }
      const [{ r }] = await q<{ r: { error: string } }>("select set_listing_status($1, 'paused') as r", [id]);
      expect(r.error).toBe("not_found");
    });
  });
});

describe("destaques semanais", () => {
  it("Essencial: 2 destaques por semana, sem repetir anúncio já destacado", async () => {
    const diego = await userId("diego");
    await tx(async ({ q, as }) => {
      await q("delete from boosts where advertiser_id = $1", [diego]);
      await q("update listings set boost_band = 'none', boost_until = null where advertiser_id = $1", [diego]);
      const listings = await q<{ id: string }>("select id from listings where advertiser_id = $1 and status = 'active' order by id limit 3", [diego]);
      expect(listings.length).toBe(3);
      await as(diego);
      const boost = async (id: string) => (await q<{ r: { ok: boolean; error?: string; band?: string } }>("select start_boost($1) as r", [id]))[0].r;
      expect(await boost(listings[0].id)).toMatchObject({ ok: true, band: "home" });
      expect(await boost(listings[0].id)).toMatchObject({ ok: false, error: "already_boosted" });
      expect(await boost(listings[1].id)).toMatchObject({ ok: true });
      expect(await boost(listings[2].id)).toMatchObject({ ok: false, error: "quota_exceeded", quota: 2 });
      const [summary] = await q<{ s: { boosts_used: number } }>("select my_advertiser_summary() as s");
      expect(summary.s.boosts_used).toBe(2);
    });
  });

  it("Grátis não tem destaques", async () => {
    const gabriela = await userId("gabriela");
    await tx(async ({ q, as }) => {
      const [{ id }] = await q<{ id: string }>("select id from listings where advertiser_id = $1 and status = 'active' limit 1", [gabriela]);
      await as(gabriela);
      const [{ r }] = await q<{ r: { error: string } }>("select start_boost($1) as r", [id]);
      expect(r.error).toBe("plan_has_no_boosts");
    });
  });

  it("corretores de imobiliária dividem a cota da imobiliária", async () => {
    const [karina, leonardo] = [await userId("karina"), await userId("leonardo")];
    await tx(async ({ q, as }) => {
      await as(karina);
      const [{ s: a }] = await q<{ s: { boosts_shared_with_agency: boolean; boosts_used: number; plan: { id: string } } }>("select my_advertiser_summary() as s");
      await as(leonardo);
      const [{ s: b }] = await q<{ s: { boosts_used: number } }>("select my_advertiser_summary() as s");
      expect(a.plan.id).toBe("imobiliaria");
      expect(a.boosts_shared_with_agency).toBe(true);
      expect(a.boosts_used).toBe(b.boosts_used);
    });
  });
});

describe("expiração e confirmação", () => {
  it("o job pausa vencidos e o anunciante reativa confirmando", async () => {
    const ana = await userId("ana");
    await tx(async ({ q, as, asAdmin }) => {
      const [{ id }] = await q<{ id: string }>("select id from listings where advertiser_id = $1 and status = 'active' limit 1", [ana]);
      await q("update listings set expires_at = now() - interval '1 hour' where id = $1", [id]);
      const [{ n }] = await q<{ n: number }>("select expire_listings() as n");
      expect(n).toBeGreaterThanOrEqual(1);
      const [l] = await q<{ status: string; paused_reason: string }>("select status, paused_reason from listings where id = $1", [id]);
      expect(l).toEqual({ status: "paused", paused_reason: "expired" });
      await as(ana);
      const [{ r }] = await q<{ r: { ok: boolean; status: string } }>("select confirm_listing($1) as r", [id]);
      expect(r).toMatchObject({ ok: true, status: "active" });
      await asAdmin();
      const [after] = await q<{ days: number }>("select extract(day from expires_at - now())::int as days from listings where id = $1", [id]);
      expect(after.days).toBeGreaterThanOrEqual(29);
    });
  });
});

describe("permissões da Fase 2", () => {
  const denied = /permission denied/;

  it("usuário não cria anúncio, corretor nem proprietário direto na tabela", async () => {
    const ana = await userId("ana");
    await tx(async ({ q, as }) => {
      await as(ana);
      await expect(q("insert into listings (advertiser_id, advertiser_kind, purpose, property_type) values ($1, 'broker', 'sale', 'house')", [ana])).rejects.toThrow(denied);
    });
    await tx(async ({ q, as }) => {
      await as(ana);
      await expect(q("insert into owners (profile_id, display_name) values ($1, 'x')", [ana])).rejects.toThrow(denied);
    });
    await tx(async ({ q, as }) => {
      await as(ana);
      await expect(q("update brokers set creci_status = 'approved' where profile_id = $1", [ana])).rejects.toThrow(denied);
    });
    await tx(async ({ q, as }) => {
      await as(ana);
      await expect(q("update listings set status = 'active', expires_at = now() + interval '1 year' where advertiser_id = $1", [ana])).rejects.toThrow(denied);
    });
  });

  it("documentos do CRECI e funções internas ficam fora do alcance do navegador", async () => {
    const ana = await userId("ana");
    await tx(async ({ q, as }) => {
      await as(ana);
      await expect(q("select creci_document_path from brokers limit 1")).rejects.toThrow(denied);
    });
    for (const sql of ["select expire_listings()", "select hit_rate_limit('x', 60, 1)", "select advertiser_plan(gen_random_uuid())"]) {
      await tx(async ({ q, as }) => {
        await as(ana);
        await expect(q(sql)).rejects.toThrow(denied);
      });
    }
  });

  it("estatísticas mostram só os anúncios do próprio anunciante", async () => {
    const ana = await userId("ana");
    await tx(async ({ q, as }) => {
      await as(ana);
      const [{ s }] = await q<{ s: { listings: { id: string }[]; daily: unknown[] } }>("select my_listing_stats(30) as s");
      expect(s.daily.length).toBe(30);
      await q("reset role");
      const own = await q<{ id: string }>("select id from listings where advertiser_id = $1 and status <> 'draft'", [ana]);
      expect(s.listings.map((l) => l.id).sort()).toEqual(own.map((l) => l.id).sort());
    });
  });
});
