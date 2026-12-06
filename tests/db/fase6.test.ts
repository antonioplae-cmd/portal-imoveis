/**
 * Fase 6 no banco: exclusão de conta (LGPD) e limites de tentativa.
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
type H = { q: Q; as: (id: string | null) => Promise<void>; admin: () => Promise<void>; expectError: (sql: string, params: unknown[], code: string) => Promise<void> };

async function tx(fn: (h: H) => Promise<void>) {
  await db.query("begin");
  const q: Q = async (sql, params = []) => (await db.query(sql, params)).rows;
  let n = 0;
  try {
    await fn({
      q,
      as: async (id) => {
        await db.query("reset role");
        if (id === null) {
          await db.query("select set_config('request.jwt.claims', '{\"role\":\"anon\"}', true)");
          await db.query("set local role anon");
          return;
        }
        await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: id, role: "authenticated" })]);
        await db.query("set local role authenticated");
      },
      admin: async () => {
        await db.query("reset role");
      },
      expectError: async (sql, params, code) => {
        const sp = `sp${n++}`;
        await db.query(`savepoint ${sp}`);
        await expect(db.query(sql, params)).rejects.toThrow(code);
        await db.query(`rollback to savepoint ${sp}`);
      },
    });
  } finally {
    await db.query("rollback");
    await db.query("reset role");
  }
}

async function userId(key: string): Promise<string> {
  const { rows } = await db.query("select id from auth.users where email = $1", [`${key}@exemplo.invalid`]);
  return rows[0].id;
}

describe("exclusão de conta", () => {
  it("anonimiza os contatos enviados, guarda só os pagamentos e apaga o resto em cascata", () =>
    tx(async ({ q, admin }) => {
      await admin();
      const buyer = await userId("comprador");
      const [l] = await q<{ id: string; advertiser_id: string }>("select id, advertiser_id from listings where status = 'active' limit 1");
      const [lead] = await q<{ id: string }>(
        `insert into leads (listing_id, advertiser_id, buyer_profile_id, buyer_name, buyer_phone_e164, phone_verified_at, message, source)
         values ($1, $2, $3, 'Comprador Teste', '+5511912345678', now(), 'Quero visitar', 'form') returning id`,
        [l.id, l.advertiser_id, buyer],
      );
      await q("insert into consents (profile_id, subject_phone_e164, purpose, text_version, text_snapshot, lead_id) values ($1, '+5511912345678', 'contact_by_advertiser', 'v1', 'texto', $2)", [buyer, lead.id]);
      await q("insert into favorites (profile_id, listing_id) values ($1, $2) on conflict do nothing", [buyer, l.id]);
      await q("insert into notifications_log (profile_id, channel, template, recipient) values ($1, 'email', 'x', 'comprador@exemplo.invalid')", [buyer]);
      const [sub] = await q<{ id: string }>(
        "insert into subscriptions (profile_id, plan_id, audience, status, provider, cancel_at_period_end) values ($1, 'radar', 'investor', 'canceled', 'asaas', true) returning id",
        [buyer],
      );
      await q("insert into payments (subscription_id, provider_payment_id, amount_cents, status, paid_at) values ($1, 'pay_teste_1', 4900, 'paid', now())", [sub.id]);

      const [{ prepare_account_deletion: retained }] = await q<{ prepare_account_deletion: { payments: unknown[] } }>("select public.prepare_account_deletion($1, 'self')", [buyer]);
      expect(retained.payments).toHaveLength(1);
      await q("delete from auth.users where id = $1", [buyer]);

      const [anon] = await q<{ buyer_name: string; buyer_phone_e164: string; message: string | null; buyer_profile_id: string | null }>("select buyer_name, buyer_phone_e164, message, buyer_profile_id from leads where id = $1", [lead.id]);
      expect(anon).toEqual({ buyer_name: "Contato removido a pedido da pessoa", buyer_phone_e164: "+0", message: null, buyer_profile_id: null });
      const [c] = await q<{ subject_phone_e164: string | null; profile_id: string | null }>("select subject_phone_e164, profile_id from consents where lead_id = $1", [lead.id]);
      expect(c).toEqual({ subject_phone_e164: null, profile_id: null });
      expect(await q("select 1 from favorites where profile_id = $1", [buyer])).toHaveLength(0);
      expect(await q("select 1 from notifications_log where recipient = 'comprador@exemplo.invalid'")).toHaveLength(0);
      expect(await q("select 1 from profiles where id = $1", [buyer])).toHaveLength(0);
      const [rec] = await q<{ role: string; retained: { payments: { provider_payment_id: string }[] }; retain_until: Date }>(
        "select role, retained, retain_until from account_deletions where profile_id = $1",
        [buyer],
      );
      expect(rec.role).toBe("buyer");
      expect(rec.retained.payments[0].provider_payment_id).toBe("pay_teste_1");
      expect(JSON.stringify(rec)).not.toContain("exemplo.invalid");
      expect(rec.retain_until.getTime()).toBeGreaterThan(Date.now() + 4.9 * 365 * 86400_000);
    }));

  it("corretor excluído: anúncios e o resto saem em cascata, mesmo com revisões de outras pessoas", () =>
    tx(async ({ q, admin }) => {
      await admin();
      const broker = await userId("olivia");
      const adminId = await userId("admin");
      await q("update brokers set creci_reviewed_by = $2 where profile_id = $1", [broker, adminId]);
      await q("select public.prepare_account_deletion($1, 'admin')", [broker]);
      await q("delete from auth.users where id = $1", [broker]);
      expect(await q("select 1 from listings where advertiser_id = $1", [broker])).toHaveLength(0);
      expect(await q("select 1 from brokers where profile_id = $1", [broker])).toHaveLength(0);
    }));

  it("não exclui conta da equipe, com assinatura que ainda cobra, nem dona de imobiliária com corretores", () =>
    tx(async ({ q, admin, expectError }) => {
      await admin();
      await expectError("select public.prepare_account_deletion($1)", [await userId("admin")], "ACCOUNT_ADMIN");
      const inv = await userId("investidor");
      await q("update subscriptions set provider = 'asaas', cancel_at_period_end = false where profile_id = $1", [inv]);
      await expectError("select public.prepare_account_deletion($1)", [inv], "ACCOUNT_SUBSCRIPTION");
      const [agency] = await q<{ owner_profile_id: string }>(
        "select a.owner_profile_id from agencies a where exists (select 1 from brokers b where b.agency_id = a.id and b.profile_id <> a.owner_profile_id) limit 1",
      );
      if (agency) await expectError("select public.prepare_account_deletion($1)", [agency.owner_profile_id], "ACCOUNT_AGENCY");
    }));

  it("só o servidor prepara exclusões, lê o registro e consulta os contadores", () =>
    tx(async ({ as, expectError }) => {
      const ana = await userId("ana");
      await as(ana);
      await expectError("select public.prepare_account_deletion($1)", [ana], "permission denied");
      await expectError("select * from public.account_deletions", [], "permission denied");
      await expectError("select public.rate_limit_peek('x', 60)", [], "permission denied");
    }));
});

describe("limites de tentativa", () => {
  it("rate_limit_peek lê o contador da janela sem somar", () =>
    tx(async ({ q, admin }) => {
      await admin();
      expect((await q<{ n: number }>("select public.rate_limit_peek('teste-peek', 900) as n"))[0].n).toBe(0);
      await q("select public.hit_rate_limit('teste-peek', 900, 5)");
      await q("select public.hit_rate_limit('teste-peek', 900, 5)");
      expect((await q<{ n: number }>("select public.rate_limit_peek('teste-peek', 900) as n"))[0].n).toBe(2);
      expect((await q<{ n: number }>("select public.rate_limit_peek('teste-peek', 900) as n"))[0].n).toBe(2);
    }));
});
