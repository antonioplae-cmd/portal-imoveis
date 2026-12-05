/**
 * Testes de segurança do banco (RLS e permissões), contra o Supabase local com o seed.
 *   npm run test:db
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { config } from "dotenv";

config({ path: ".env.local" });
const db = new Client({ connectionString: process.env.DATABASE_URL });

beforeAll(async () => db.connect());
afterAll(async () => db.end());

/** Executa como visitante anônimo */
async function asAnon<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  await db.query("begin");
  try {
    await db.query("set local role anon");
    const { rows } = await db.query(sql, params);
    return rows as T[];
  } finally {
    await db.query("rollback");
  }
}

/** Executa como um usuário logado específico */
async function asUser<T = Record<string, unknown>>(userId: string, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.query("begin");
  try {
    await db.query("set local role authenticated");
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated" })]);
    const { rows } = await db.query(sql, params);
    return rows as T[];
  } finally {
    await db.query("rollback");
  }
}

async function denied(fn: () => Promise<unknown>) {
  await expect(fn()).rejects.toThrow(/permission denied|violates row-level security/);
}

async function brokerId(slug: string): Promise<string> {
  const { rows } = await db.query("select profile_id from brokers where slug = $1", [slug]);
  return rows[0].profile_id;
}

describe("visitante anônimo", () => {
  it("vê só anúncios ativos", async () => {
    const rows = await asAnon<{ status: string }>("select distinct status from listings");
    expect(rows.map((r) => r.status)).toEqual(["active"]);
  });

  it("não acessa o endereço exato, perfis, leads nem consentimentos", async () => {
    await denied(() => asAnon("select * from listing_private limit 1"));
    await denied(() => asAnon("select * from profiles limit 1"));
    await denied(() => asAnon("select * from leads limit 1"));
    await denied(() => asAnon("select * from consents limit 1"));
    await denied(() => asAnon("select * from otp_challenges limit 1"));
    await denied(() => asAnon("select * from subscriptions limit 1"));
  });

  it("não lê colunas privadas de corretores e proprietários", async () => {
    await denied(() => asAnon("select creci_rejection_reason from brokers limit 1"));
    await denied(() => asAnon("select cpf_hash from owners limit 1"));
  });

  it("não vê corretor com CRECI pendente", async () => {
    const rows = await asAnon("select 1 from brokers where creci_status <> 'approved'");
    expect(rows).toHaveLength(0);
  });

  it("não escreve em nada", async () => {
    await denied(() => asAnon("update listings set price_cents = 1"));
    await denied(() => asAnon("insert into favorites (profile_id, listing_id) values (gen_random_uuid(), gen_random_uuid())"));
  });
});

describe("busca", () => {
  it("a faixa Topo devolve só anúncios com destaque Topo ativo, no limite pedido", async () => {
    const rows = await asAnon<{ x: { active_boost: string } }>(
      "select x from search_band('{\"city\":\"sao-paulo\"}'::jsonb, 'topo', 3, 0) x",
    );
    expect(rows.length).toBeLessThanOrEqual(3);
    expect(rows.every((r) => r.x.active_boost === "topo")).toBe(true);
  });

  it("o rodízio mostra grupos diferentes em páginas seguidas", async () => {
    const page = async (n: number) =>
      (await asAnon<{ id: string }>(`select x->>'id' as id from search_band('{"city":"sao-paulo"}'::jsonb, 'topo', 3, ${n}) x`)).map((r) => r.id);
    const [p0, p1] = [await page(0), await page(1)];
    const pool = (await asAnon<{ n: string }>(`select x->>'band_pool_size' as n from search_band('{"city":"sao-paulo"}'::jsonb, 'topo', 1, 0) x`))[0];
    if (Number(pool?.n ?? 0) >= 6) expect(p0.some((id) => p1.includes(id))).toBe(false);
  });

  it("a lista geral inclui anúncios de todos os planos (inclusive sem destaque)", async () => {
    const rows = await asAnon<{ b: string }>(
      "select distinct x->>'active_boost' as b from search_listings('{\"city\":\"sao-paulo\"}'::jsonb, 'relevance', 60, 0) x",
    );
    expect(rows.map((r) => r.b)).toContain("none");
  });

  it("filtra por anunciante (base da vitrine)", async () => {
    const ana = await brokerId("exemplo-ana-ribeiro");
    const rows = await asAnon<{ a: string }>(
      "select distinct x->>'advertiser_id' as a from search_listings(jsonb_build_object('advertiser_id', $1::text), 'recent', 60, 0) x",
      [ana],
    );
    expect(rows.map((r) => r.a)).toEqual([ana]);
  });
});

describe("usuário logado", () => {
  it("corretor vê os próprios rascunhos/pausados, mas não os de outro", async () => {
    const { rows } = await db.query("select advertiser_id from listings where status <> 'active' and is_sample limit 1");
    const owner = rows[0].advertiser_id;
    const own = await asUser(owner, "select 1 from listings where status <> 'active' and advertiser_id = $1", [owner]);
    expect(own.length).toBeGreaterThan(0);

    const other = await brokerId("exemplo-isabela-moraes");
    const foreign = await asUser(other, "select 1 from listings where status <> 'active' and advertiser_id = $1", [owner]);
    expect(foreign).toHaveLength(0);
  });

  it("corretor não muda status nem destaque diretamente (só pelo servidor)", async () => {
    const ana = await brokerId("exemplo-ana-ribeiro");
    await denied(() => asUser(ana, "update listings set status = 'active' where advertiser_id = $1", [ana]));
    await denied(() => asUser(ana, "update listings set boost_band = 'topo' where advertiser_id = $1", [ana]));
  });

  it("corretor não edita anúncio de outro", async () => {
    const ana = await brokerId("exemplo-ana-ribeiro");
    const isabela = await brokerId("exemplo-isabela-moraes");
    const rows = await asUser(isabela, "update listings set title = 'invadido por outro corretor' where advertiser_id = $1 returning id", [ana]);
    expect(rows).toHaveLength(0);
  });

  it("usuário não troca o próprio papel para admin", async () => {
    const ana = await brokerId("exemplo-ana-ribeiro");
    await denied(() => asUser(ana, "update profiles set role = 'admin' where id = $1", [ana]));
  });

  it("cadastro não aceita papel de admin vindo do formulário", async () => {
    await db.query("begin");
    try {
      const { rows } = await db.query(
        `insert into auth.users (id, email, raw_user_meta_data, aud, role)
         values (gen_random_uuid(), 'tentativa@exemplo.invalid', '{"role":"admin","full_name":"X"}', 'authenticated', 'authenticated')
         returning id`,
      );
      const profile = await db.query("select role from profiles where id = $1", [rows[0].id]);
      expect(profile.rows[0].role).toBe("buyer");
    } finally {
      await db.query("rollback");
    }
  });

  it("favoritos são privados de cada usuário", async () => {
    const ana = await brokerId("exemplo-ana-ribeiro");
    const isabela = await brokerId("exemplo-isabela-moraes");
    const { rows } = await db.query("select id from listings where status = 'active' limit 1");
    await db.query("insert into favorites (profile_id, listing_id) values ($1, $2) on conflict do nothing", [ana, rows[0].id]);
    try {
      expect(await asUser(isabela, "select 1 from favorites where profile_id = $1", [ana])).toHaveLength(0);
      expect((await asUser(ana, "select 1 from favorites where profile_id = $1", [ana])).length).toBe(1);
      await denied(() => asUser(isabela, "insert into favorites (profile_id, listing_id) values ($1, $2)", [ana, rows[0].id]));
    } finally {
      await db.query("delete from favorites where profile_id = $1", [ana]);
    }
  });
});
