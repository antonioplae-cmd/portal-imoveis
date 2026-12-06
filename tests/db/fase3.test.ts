/**
 * Regras da Fase 3 no banco: pagamentos e ativação, renovação, troca agendada,
 * vencimento com limite de anúncios, Programa Fundador, equipe e rodízio de leads.
 * Tudo roda dentro de transações desfeitas no fim (o seed não muda).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { config } from "dotenv";
import { RULES } from "../../src/config/rules";
import { PLANS } from "../../src/config/plans";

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

type Res = { result: string; subscription_id?: string; cancel?: { provider: string; id: string }[] };

async function checkout(q: Q, profile: string, plan: string, ref: string, startsAt = "now()") {
  const audience = plan === "proprietario" ? "owner" : ["radar", "investidor", "profissional"].includes(plan) ? "investor" : "broker";
  const [row] = await q<{ id: string }>(
    `insert into checkouts (profile_id, plan_id, audience, provider, provider_subscription_id, starts_at)
     values ($1, $2, $3, 'fake', $4, ${startsAt}) returning id`,
    [profile, plan, audience, ref],
  );
  return row.id;
}

async function pay(q: Q, ref: string, paymentId: string, kind: string, due: string, amount = 24900) {
  const [{ r }] = await q<{ r: Res }>(
    "select record_payment('fake', $1, $2, $3, $4, 'PIX', $5::date, now(), $6) as r",
    [ref, paymentId, kind, amount, due, `/assinar/simulado/${paymentId}`],
  );
  return r;
}

const today = "(now() at time zone 'America/Sao_Paulo')::date";
async function dateSql(q: Q, expr: string): Promise<string> {
  const [{ d }] = await q<{ d: string }>(`select to_char(${expr}, 'YYYY-MM-DD') as d`);
  return d;
}

async function planOf(q: Q, profile: string) {
  const [{ id }] = await q<{ id: string | null }>("select (advertiser_plan($1)).id as id", [profile]);
  return id;
}

describe("planos: configuração", () => {
  it("a tabela plans tem os mesmos valores de src/config/plans.ts", async () => {
    const rows = await (async () => (await db.query("select * from plans order by sort_order")).rows)();
    for (const p of PLANS) {
      const r = rows.find((x) => x.id === p.id);
      expect(r, p.id).toBeTruthy();
      expect(Number(r.price_cents)).toBe(p.priceCents);
      expect(r.max_active_listings).toBe(p.maxActiveListings);
      expect(r.weekly_boosts).toBe(p.weeklyBoosts);
      expect(r.boost_band).toBe(p.boostBand);
      expect(r.max_seats).toBe(p.maxSeats);
    }
  });
});

describe("checkout e pagamentos", () => {
  it("primeiro pagamento ativa o plano, encerra o anterior e é idempotente", async () => {
    const diego = await userId("diego");
    await tx(async ({ q }) => {
      expect(await planOf(q, diego)).toBe("essencial");
      const id = await checkout(q, diego, "destaque", "fake_sub_t1");
      const due = await dateSql(q, today);

      expect((await pay(q, "fake_sub_t1", "fake_pay_t1", "created", due)).result).toBe("recorded");
      const [ck] = await q<{ invoice_url: string; status: string }>("select invoice_url, status from checkouts where id = $1", [id]);
      expect(ck).toMatchObject({ invoice_url: "/assinar/simulado/fake_pay_t1", status: "pending" });

      const paid = await pay(q, "fake_sub_t1", "fake_pay_t1", "paid", due);
      expect(paid.result).toBe("activated");
      expect(await planOf(q, diego)).toBe("destaque");

      const subs = await q<{ plan_id: string; status: string; months: number }>(
        `select plan_id, status, round(extract(epoch from current_period_end - now()) / 86400 / 30)::int as months
         from subscriptions where profile_id = $1 order by created_at`,
        [diego],
      );
      expect(subs.find((s) => s.plan_id === "essencial")?.status).toBe("canceled");
      expect(subs.find((s) => s.plan_id === "destaque")).toMatchObject({ status: "active", months: 1 });

      // O mesmo evento de novo não muda nada
      const [before] = await q<{ end: string }>("select current_period_end::text as end from subscriptions where profile_id = $1 and status = 'active'", [diego]);
      await pay(q, "fake_sub_t1", "fake_pay_t1", "paid", due);
      const [after] = await q<{ end: string }>("select current_period_end::text as end from subscriptions where profile_id = $1 and status = 'active'", [diego]);
      expect(after.end).toBe(before.end);
      const [{ n }] = await q<{ n: number }>("select count(*)::int as n from payments where checkout_id = $1", [id]);
      expect(n).toBe(1);
    });
  });

  it("renovação estende o período; atraso marca past_due mas mantém o plano na tolerância", async () => {
    const diego = await userId("diego");
    await tx(async ({ q }) => {
      await checkout(q, diego, "destaque", "fake_sub_t2");
      await pay(q, "fake_sub_t2", "fake_pay_a", "paid", await dateSql(q, today));
      const nextDue = await dateSql(q, `(${today} + interval '1 month')`);
      expect((await pay(q, "fake_sub_t2", "fake_pay_b", "overdue", nextDue)).result).toBe("past_due");
      expect(await planOf(q, diego)).toBe("destaque");

      const r = await pay(q, "fake_sub_t2", "fake_pay_b", "paid", nextDue);
      expect(r.result).toBe("renewed");
      const [s] = await q<{ status: string; months: number }>(
        `select status, round(extract(epoch from current_period_end - now()) / 86400 / 30)::int as months
         from subscriptions where provider_subscription_id = 'fake_sub_t2'`,
      );
      expect(s).toMatchObject({ status: "active", months: 2 });
      // Evento atrasado de "vencido" não desfaz o pagamento
      await pay(q, "fake_sub_t2", "fake_pay_b", "overdue", nextDue);
      const [p] = await q<{ status: string }>("select status from payments where provider_payment_id = 'fake_pay_b'");
      expect(p.status).toBe("paid");
    });
  });

  it("cobrança de assinatura desconhecida é ignorada", async () => {
    await tx(async ({ q }) => {
      expect((await pay(q, "fake_sub_nao_existe", "fake_pay_x", "paid", "2026-12-05")).result).toBe("unknown_subscription");
    });
  });

  it("troca agendada paga só vale na data; o job diário ativa", async () => {
    const diego = await userId("diego");
    await tx(async ({ q }) => {
      const id = await checkout(q, diego, "topo", "fake_sub_t3", "now() + interval '10 days'");
      const r = await pay(q, "fake_sub_t3", "fake_pay_c", "paid", await dateSql(q, `(${today} + interval '10 days')`));
      expect(r.result).toBe("paid_scheduled");
      expect(await planOf(q, diego)).toBe("essencial");

      await q("update checkouts set starts_at = now() - interval '1 minute' where id = $1", [id]);
      const [{ m }] = await q<{ m: { activated: number } }>("select run_subscription_maintenance() as m");
      expect(m.activated).toBe(1);
      expect(await planOf(q, diego)).toBe("topo");
    });
  });

  it("plano de imobiliária cria a imobiliária e cobre o corretor", async () => {
    const fabio = await userId("fabio");
    await tx(async ({ q }) => {
      await checkout(q, fabio, "imobiliaria", "fake_sub_t4");
      await q("update checkouts set metadata = '{\"agency_name\": \"Imobiliária Teste\"}' where provider_subscription_id = 'fake_sub_t4'");
      expect((await pay(q, "fake_sub_t4", "fake_pay_d", "paid", await dateSql(q, today), 99000)).result).toBe("activated");
      const [a] = await q<{ name: string; owner_profile_id: string }>(
        "select a.name, a.owner_profile_id from brokers b join agencies a on a.id = b.agency_id where b.profile_id = $1",
        [fabio],
      );
      expect(a).toMatchObject({ name: "Imobiliária Teste", owner_profile_id: fabio });
      expect(await planOf(q, fabio)).toBe("imobiliaria");
      const [{ pool }] = await q<{ pool: string | null }>("select boost_pool_agency($1) is not null as pool", [fabio]);
      expect(pool).toBe(true);
    });
  });
});

describe("vencimento e limite do plano", () => {
  it("ao vencer, os anúncios mais antigos acima do limite são pausados; o corretor escolhe quais manter", async () => {
    const diego = await userId("diego");
    await tx(async ({ q, as, asAdmin }) => {
      // Garante 8 anúncios ativos, com datas de publicação distintas
      const [{ n }] = await q<{ n: number }>("select count(*)::int as n from listings where advertiser_id = $1 and status = 'active'", [diego]);
      for (let i = n; i < 8; i++) {
        await q(
          `insert into listings (advertiser_id, advertiser_kind, purpose, property_type, price_cents, area_m2, city_id, neighborhood_id,
             geom_public, title, description, status, published_at, expires_at)
           select advertiser_id, advertiser_kind, purpose, property_type, price_cents, area_m2, city_id, neighborhood_id,
             geom_public, title, description, 'active', now() - ($2 || ' days')::interval, now() + interval '20 days'
           from listings where advertiser_id = $1 and status = 'active' limit 1`,
          [diego, String(40 + i)],
        );
      }
      const all = await q<{ id: string }>(
        "select id from listings where advertiser_id = $1 and status = 'active' order by published_at desc nulls last, id",
        [diego],
      );
      const oldest = all.at(-1)!.id;

      await q("update subscriptions set current_period_end = now() - interval '1 day' where profile_id = $1 and status = 'active'", [diego]);
      const [{ m }] = await q<{ m: { expired: number } }>("select run_subscription_maintenance() as m");
      expect(m.expired).toBeGreaterThanOrEqual(1);
      expect(await planOf(q, diego)).toBe("gratis");

      const rows = await q<{ id: string; status: string; paused_reason: string | null }>(
        "select id, status, paused_reason from listings where id = any($1)",
        [all.map((r) => r.id)],
      );
      const active = rows.filter((r) => r.status === "active");
      expect(active).toHaveLength(5);
      expect(rows.find((r) => r.id === oldest)).toMatchObject({ status: "paused", paused_reason: "plan_limit" });
      expect(rows.filter((r) => r.paused_reason === "plan_limit")).toHaveLength(all.length - 5);

      // Escolha: o mais antigo volta, um dos ativos sai
      const keep = [oldest, ...active.slice(0, 4).map((r) => r.id)];
      await as(diego);
      const [{ r }] = await q<{ r: { ok: boolean } }>("select choose_active_listings($1::uuid[]) as r", [keep]);
      expect(r.ok).toBe(true);
      const [{ r: tooMany }] = await q<{ r: { ok: boolean; error: string } }>(
        "select choose_active_listings($1::uuid[]) as r",
        [all.slice(0, 6).map((x) => x.id)],
      );
      expect(tooMany).toMatchObject({ ok: false, error: "plan_limit" });
      await asAdmin();
      const now = await q<{ id: string }>("select id from listings where advertiser_id = $1 and status = 'active'", [diego]);
      expect(now.map((x) => x.id).sort()).toEqual(keep.sort());

      // Novo plano maior: os pausados pelo limite voltam sozinhos
      await checkout(q, diego, "essencial", "fake_sub_t5");
      await pay(q, "fake_sub_t5", "fake_pay_e", "paid", await dateSql(q, today), 9900);
      const [{ c }] = await q<{ c: number }>("select count(*)::int as c from listings where advertiser_id = $1 and paused_reason = 'plan_limit'", [diego]);
      expect(c).toBe(0);
    });
  });
});

describe("Programa Fundador", () => {
  it("concede Destaque por 3 meses ao corretor aprovado, uma vez só", async () => {
    const joao = await userId("joao");
    await tx(async ({ q, as }) => {
      const [{ before }] = await q<{ before: number }>("select founder_slots_remaining() as before");
      const [{ real }] = await q<{ real: number }>("select count(*)::int as real from brokers where is_founder and not is_sample");
      expect(before).toBe(RULES.founderSlots - real); // corretores de exemplo não contam

      const [{ r: pending }] = await q<{ r: { granted: boolean; reason: string } }>("select grant_founder($1) as r", [joao]);
      expect(pending).toMatchObject({ granted: false, reason: "not_approved" });

      await q("update brokers set creci_status = 'approved', is_sample = false where profile_id = $1", [joao]);
      const [{ r }] = await q<{ r: { granted: boolean; remaining: number } }>("select grant_founder($1) as r", [joao]);
      expect(r).toMatchObject({ granted: true, remaining: before - 1 });
      expect(await planOf(q, joao)).toBe("destaque");
      const [s] = await q<{ provider: string; months: number }>(
        `select provider, round(extract(epoch from current_period_end - now()) / 86400 / 30)::int as months
         from subscriptions where profile_id = $1 and status = 'active'`,
        [joao],
      );
      expect(s).toMatchObject({ provider: "founder", months: RULES.founderMonths });

      const [{ r: again }] = await q<{ r: { granted: boolean; reason: string } }>("select grant_founder($1) as r", [joao]);
      expect(again).toMatchObject({ granted: false, reason: "already_founder" });

      await as(joao);
      const [{ after }] = await q<{ after: number }>("select founder_slots_remaining() as after");
      expect(after).toBe(before - 1);
      await expect(q("select grant_founder($1)", [joao])).rejects.toThrow(/permission denied/);
    });
  });

  it("não passa de 100 vagas", async () => {
    const joao = await userId("joao");
    await tx(async ({ q }) => {
      await q(`
        with u as (
          insert into auth.users (id, instance_id, aud, role, email)
          select gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fundador' || g || '@exemplo.invalid'
          from generate_series(1, ${RULES.founderSlots}) g
          returning id, email
        )
        insert into brokers (profile_id, display_name, slug, creci, creci_uf, creci_status, is_founder)
        select id, email, 'fundador-' || replace(id::text, '-', ''), (900000 + row_number() over ())::text, 'SP', 'approved', true from u`);
      const [{ left }] = await q<{ left: number }>("select founder_slots_remaining() as left");
      expect(left).toBe(0);
      await q("update brokers set creci_status = 'approved', is_sample = false where profile_id = $1", [joao]);
      const [{ r }] = await q<{ r: { granted: boolean; reason: string } }>("select grant_founder($1) as r", [joao]);
      expect(r).toMatchObject({ granted: false, reason: "full" });
    });
  });

  it("fim do benefício: volta para o Grátis", async () => {
    const joao = await userId("joao");
    await tx(async ({ q }) => {
      await q("update brokers set creci_status = 'approved', is_sample = false where profile_id = $1", [joao]);
      await q("select grant_founder($1)", [joao]);
      await q("update subscriptions set current_period_end = now() - interval '1 hour' where profile_id = $1 and provider = 'founder'", [joao]);
      await q("select run_subscription_maintenance()");
      expect(await planOf(q, joao)).toBe("gratis");
      const [s] = await q<{ status: string }>("select status from subscriptions where profile_id = $1 and provider = 'founder'", [joao]);
      expect(s.status).toBe("expired");
    });
  });
});

describe("equipe da imobiliária", () => {
  async function invite(q: Q, agencyOwner: string, email: string) {
    const [{ agency_id }] = await q<{ agency_id: string }>("select agency_id from brokers where profile_id = $1", [agencyOwner]);
    await q("insert into agency_invites (agency_id, email, token_hash, invited_by) values ($1, $2, $3, $4)", [agency_id, email, `hash-${email}`, agencyOwner]);
    return agency_id;
  }

  it("corretor aceita o convite e passa a usar o plano da imobiliária", async () => {
    const [karina, gabriela, henrique] = await Promise.all([userId("karina"), userId("gabriela"), userId("henrique")]);
    await tx(async ({ q, as, asAdmin }) => {
      const agency = await invite(q, karina, "gabriela@exemplo.invalid");
      await as(henrique);
      const [{ r: wrong }] = await q<{ r: { ok: boolean; error: string } }>("select accept_agency_invite('hash-gabriela@exemplo.invalid') as r");
      expect(wrong).toMatchObject({ ok: false, error: "wrong_account" });
      await as(gabriela);
      const [{ r }] = await q<{ r: { ok: boolean } }>("select accept_agency_invite('hash-gabriela@exemplo.invalid') as r");
      expect(r.ok).toBe(true);
      await asAdmin();
      const [b] = await q<{ agency_id: string }>("select agency_id from brokers where profile_id = $1", [gabriela]);
      expect(b.agency_id).toBe(agency);
      expect(await planOf(q, gabriela)).toBe("imobiliaria");

      // Sair da equipe volta para o próprio plano
      await as(gabriela);
      const [{ r: left }] = await q<{ r: { ok: boolean } }>("select agency_remove_member($1) as r", [gabriela]);
      expect(left.ok).toBe(true);
      await asAdmin();
      expect(await planOf(q, gabriela)).toBe("gratis");
    });
  });

  it("respeita o número de vagas do plano", async () => {
    const [karina, gabriela] = await Promise.all([userId("karina"), userId("gabriela")]);
    await tx(async ({ q, as }) => {
      await q("update plans set max_seats = 3 where id = 'imobiliaria'"); // já são 3 na equipe de exemplo
      await invite(q, karina, "gabriela@exemplo.invalid");
      await as(gabriela);
      const [{ r }] = await q<{ r: { ok: boolean; error: string } }>("select accept_agency_invite('hash-gabriela@exemplo.invalid') as r");
      expect(r).toMatchObject({ ok: false, error: "no_seats" });
    });
  });

  it("rodízio distribui os contatos e mantém o mesmo corretor para o mesmo comprador", async () => {
    const karina = await userId("karina");
    await tx(async ({ q }) => {
      const [{ agency_id }] = await q<{ agency_id: string }>("select agency_id from brokers where profile_id = $1", [karina]);
      await q("update agencies set lead_distribution = 'round_robin' where id = $1", [agency_id]);
      const [l] = await q<{ id: string }>("select id from listings where agency_id = $1 and status = 'active' limit 1", [agency_id]);

      const picks: string[] = [];
      for (let i = 0; i < 3; i++) {
        const phone = `+5511990000${String(i).padStart(3, "0")}`;
        const [{ p }] = await q<{ p: string }>("select pick_lead_recipient($1, $2) as p", [l.id, phone]);
        picks.push(p);
        await q(
          `insert into leads (listing_id, advertiser_id, agency_id, buyer_name, buyer_phone_e164, phone_verified_at)
           values ($1, $2, $3, 'Teste', $4, now())`,
          [l.id, p, agency_id, phone],
        );
      }
      expect(new Set(picks).size).toBe(3);
      const [{ again }] = await q<{ again: string }>("select pick_lead_recipient($1, '+5511990000001') as again", [l.id]);
      expect(again).toBe(picks[1]);
    });
  });
});

describe("permissões", () => {
  it("usuário vê só os próprios checkouts e pagamentos e não chama funções do servidor", async () => {
    const [diego, elisa] = await Promise.all([userId("diego"), userId("elisa")]);
    await tx(async ({ q, as }) => {
      const id = await checkout(q, diego, "destaque", "fake_sub_t6");
      await pay(q, "fake_sub_t6", "fake_pay_f", "created", "2026-12-05");
      await as(elisa);
      expect(await q("select id from checkouts where id = $1", [id])).toHaveLength(0);
      await q("savepoint s");
      await expect(q("select provider_subscription_id from checkouts")).rejects.toThrow(/permission denied/);
      await q("rollback to savepoint s");
      expect(await q("select id from payments where provider_payment_id = 'fake_pay_f'")).toHaveLength(0);
      for (const sql of [
        "select record_payment('fake', 'fake_sub_t6', 'x', 'paid', 1, null, null, null, null)",
        "select run_subscription_maintenance()",
        "select pick_lead_recipient(gen_random_uuid(), '+5511999999999')",
      ]) {
        await q("savepoint s");
        await expect(q(sql)).rejects.toThrow(/permission denied/);
        await q("rollback to savepoint s");
      }
    });
  });

  it("dono vê o próprio checkout e o pagamento", async () => {
    const diego = await userId("diego");
    await tx(async ({ q, as }) => {
      const id = await checkout(q, diego, "destaque", "fake_sub_t7");
      await pay(q, "fake_sub_t7", "fake_pay_g", "created", "2026-12-05");
      await as(diego);
      expect(await q("select id, invoice_url from checkouts where id = $1", [id])).toHaveLength(1);
      expect(await q("select id from payments where provider_payment_id = 'fake_pay_g'")).toHaveLength(1);
    });
  });
});
