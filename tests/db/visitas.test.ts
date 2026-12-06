/**
 * Visitas com identidade confirmada e avaliações de corretor, no banco.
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
    // rollback primeiro: depois de um erro a transação só aceita rollback (e ele também desfaz o "set local role")
    await db.query("rollback");
    await db.query("reset role");
  }
}

async function userId(key: string): Promise<string> {
  const { rows } = await db.query("select id from auth.users where email = $1", [`${key}@exemplo.invalid`]);
  return rows[0].id;
}

/** Depois de amanhã, 10h em Brasília */
const visitTime = () => {
  const d = new Date(Date.now() + 2 * 86400_000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 13, 0)).toISOString();
};

/** Começa sem visitas nem avaliações do comprador (dentro da transação) */
async function clean(q: Q) {
  await q("delete from visits where visitor_id = (select id from auth.users where email = 'comprador@exemplo.invalid')");
  await q("delete from broker_reviews where reviewer_id = (select id from auth.users where email = 'comprador@exemplo.invalid')");
  await q("delete from visit_settings");
}

async function anaListing(q: Q): Promise<string> {
  await clean(q);
  const [row] = await q<{ id: string }>(
    "select l.id from listings l join auth.users u on u.id = l.advertiser_id where u.email = 'ana@exemplo.invalid' and l.status = 'active' order by l.id limit 1",
  );
  return row.id;
}

describe("pedido de visita", () => {
  it("exige identidade confirmada, horário válido e não repete", async () => {
    const buyer = await userId("comprador");
    const investor = await userId("investidor");
    const ana = await userId("ana");
    await tx(async ({ q, as, expectError }) => {
      const listing = await anaListing(q);
      await as(investor);
      await expectError("select request_visit($1, $2)", [listing, visitTime()], "VISIT_IDENTITY");
      await as(ana);
      await expectError("select request_visit($1, $2)", [listing, visitTime()], "VISIT_OWN_LISTING");
      await as(buyer);
      await expectError("select request_visit($1, now() + interval '30 minutes')", [listing], "VISIT_TIME");
      // 3h da manhã em Brasília
      await expectError("select request_visit($1, (date_trunc('day', now() at time zone 'America/Sao_Paulo') + interval '2 days 3 hours') at time zone 'America/Sao_Paulo')", [listing], "VISIT_TIME");
      const [{ id }] = await q<{ id: string }>("select request_visit($1, $2, 'Vou com minha família') as id", [listing, visitTime()]);
      expect(id).toBeTruthy();
      await expectError("select request_visit($1, $2)", [listing, visitTime()], "VISIT_DUPLICATE");
      // Ninguém insere direto na tabela
      await expectError("insert into visits (listing_id, advertiser_id, visitor_id, scheduled_at) values ($1, $2, $3, $4)", [listing, ana, buyer, visitTime()], "permission denied");
    });
  });

  it("anunciante que exige antecedentes só recebe quem tem consulta válida", async () => {
    const buyer = await userId("comprador");
    const ana = await userId("ana");
    await tx(async ({ q, as, admin, expectError }) => {
      const listing = await anaListing(q);
      await q("insert into visit_settings (profile_id, require_background) values ($1, true)", [ana]);
      await as(buyer);
      await expectError("select request_visit($1, $2)", [listing, visitTime()], "VISIT_BACKGROUND");
      await admin();
      // Consulta vencida não vale
      await q("insert into background_checks (profile_id, provider, status, expires_at) values ($1, 'teste', 'clear', now() - interval '1 day')", [buyer]);
      await as(buyer);
      await expectError("select request_visit($1, $2)", [listing, visitTime()], "VISIT_BACKGROUND");
      await admin();
      await q("insert into background_checks (profile_id, provider, status, expires_at) values ($1, 'teste', 'clear', now() + interval '89 days')", [buyer]);
      await as(buyer);
      const [{ id }] = await q<{ id: string }>("select request_visit($1, $2) as id", [listing, visitTime()]);
      await as(ana);
      const rows = await q<{ id: string; visitor_name: string; background_clear: boolean; identity_approved: boolean; required_background: boolean }>("select * from advertiser_visits()");
      const row = rows.find((r) => r.id === id)!;
      expect(row.visitor_name).toBe("Comprador Exemplo da Silva");
      expect(row).toMatchObject({ identity_approved: true, background_clear: true, required_background: true });
      // O anunciante não lê os dados da verificação nem as consultas
      expect(await q("select * from visitor_verifications where profile_id = $1", [buyer])).toHaveLength(0);
      expect(await q("select id from background_checks where profile_id = $1", [buyer])).toHaveLength(0);
    });
  });

  it("só o anunciante confirma; só depois do horário marca como realizada", async () => {
    const buyer = await userId("comprador");
    const ana = await userId("ana");
    const bruno = await userId("bruno");
    await tx(async ({ q, as, admin, expectError }) => {
      const listing = await anaListing(q);
      await as(buyer);
      const [{ id }] = await q<{ id: string }>("select request_visit($1, $2) as id", [listing, visitTime()]);
      await expectError("select respond_visit($1, true)", [id], "VISIT_NOT_FOUND");
      await as(bruno);
      await expectError("select respond_visit($1, true)", [id], "VISIT_NOT_FOUND");
      expect(await q("select id from visits where id = $1", [id])).toHaveLength(0);
      await as(ana);
      // Imóvel de corretor: sem o contato do proprietário não dá para aceitar
      await admin();
      await q("update listing_private set owner_name = null, owner_phone = null, owner_email = null where listing_id = $1", [listing]);
      await as(ana);
      await expectError("select respond_visit($1, true)", [id], "VISIT_OWNER_CONTACT");
      await q("update listing_private set owner_name = 'Marta Proprietária', owner_phone = '+5511988887777' where listing_id = $1", [listing]);
      const [{ status: next }] = await q<{ status: string }>("select respond_visit($1, true) as status", [id]);
      expect(next).toBe("awaiting_owner");
      // O proprietário aprova pelo link (o servidor chama com o hash do código)
      await admin();
      await q("insert into visit_owner_approvals (visit_id, nonce, token_hash, owner_name, channel, expires_at) values ($1, 'n', 'hash-ok', 'Marta Proprietária', 'whatsapp', now() + interval '1 day')", [id]);
      const [d] = await q<{ decided_status: string }>("select decided_status from owner_decide_visit('hash-ok', true)");
      expect(d.decided_status).toBe("confirmed");
      await expectError("select * from owner_decide_visit('hash-ok', false)", [], "OWNER_LINK_USED");
      await as(ana);
      await expectError("select finish_visit($1, true)", [id], "VISIT_STATE");
      await admin();
      await q("update visits set scheduled_at = now() - interval '3 hours' where id = $1", [id]);
      await as(ana);
      await q("select finish_visit($1, true)", [id]);
      const [v] = await q<{ status: string }>("select status from visits where id = $1", [id]);
      expect(v.status).toBe("done");
      await q("select report_visitor($1, 'Tentou abrir gavetas sem pedir.')", [id]);
      expect(await q("select id from visitor_reports where visit_id = $1", [id])).toHaveLength(1);
    });
  });
});

describe("avaliações", () => {
  it("só depois de uma visita; uma por pessoa; média nos cartões a partir das avaliações publicadas", async () => {
    const buyer = await userId("comprador");
    const ana = await userId("ana");
    await tx(async ({ q, as, admin, expectError }) => {
      const listing = await anaListing(q);
      await as(buyer);
      await expectError("select submit_review($1, 5)", [ana], "REVIEW_NOT_ELIGIBLE");
      const [{ id }] = await q<{ id: string }>("select request_visit($1, $2) as id", [listing, visitTime()]);
      await expectError("select submit_review($1, 5)", [ana], "REVIEW_NOT_ELIGIBLE");
      expect((await q<{ ok: boolean }>("select can_review_broker($1) as ok", [ana]))[0].ok).toBe(false);

      // Visita confirmada cujo horário passou
      await admin();
      await q("update visits set status = 'confirmed', scheduled_at = now() - interval '2 hours' where id = $1", [id]);
      await as(buyer);
      expect((await q<{ ok: boolean }>("select can_review_broker($1) as ok", [ana]))[0].ok).toBe(true);
      await expectError("select submit_review($1, 6)", [ana], "REVIEW_RATING");
      await q("select submit_review($1, 2, 'Atrasou meia hora.')", [ana]);
      await q("select submit_review($1, 4, 'Atrasou, mas explicou tudo.')", [ana]);
      const mine = await q<{ rating: number; reviewer_name: string }>("select rating, reviewer_name from broker_reviews where broker_id = $1 and reviewer_id = $2", [ana, buyer]);
      expect(mine).toEqual([{ rating: 4, reviewer_name: "Comprador S." }]);

      await admin();
      const [card] = await q<{ advertiser_rating: string; advertiser_reviews: number }>("select advertiser_rating, advertiser_reviews from listing_cards where id = $1", [listing]);
      expect(card).toEqual({ advertiser_rating: "4.00", advertiser_reviews: 1 });

      // O corretor responde e denuncia; a equipe remove: a média some
      const [{ id: reviewId }] = await q<{ id: string }>("select id from broker_reviews where broker_id = $1", [ana]);
      await as(ana);
      await q("select reply_review($1, 'Peço desculpas pelo atraso.')", [reviewId]);
      await q("select report_review($1, 'Não foi bem assim.')", [reviewId]);
      await expectError("select submit_review($1, 5)", [ana], "REVIEW_BROKER");
      await admin();
      await q("update broker_reviews set status = 'removed' where id = $1", [reviewId]);
      expect(await q("select 1 from broker_rating_stats where broker_id = $1", [ana])).toHaveLength(0);
      await as(buyer);
      await expectError("select submit_review($1, 5)", [ana], "REVIEW_REMOVED");
    });
  });

  it("'não compareceu' não dá direito a avaliar; pedido sem resposta por 48h dá", async () => {
    const buyer = await userId("comprador");
    const ana = await userId("ana");
    await tx(async ({ q, as, admin }) => {
      const listing = await anaListing(q);
      await as(buyer);
      const [{ id }] = await q<{ id: string }>("select request_visit($1, $2) as id", [listing, visitTime()]);
      await admin();
      await q("update visits set status = 'no_show', scheduled_at = now() - interval '1 day' where id = $1", [id]);
      await as(buyer);
      expect((await q<{ ok: boolean }>("select can_review_broker($1) as ok", [ana]))[0].ok).toBe(false);
      await admin();
      await q("update visits set status = 'requested', created_at = now() - interval '49 hours' where id = $1", [id]);
      await as(buyer);
      expect((await q<{ ok: boolean }>("select can_review_broker($1) as ok", [ana]))[0].ok).toBe(true);
    });
  });

  it("visitantes anônimos leem avaliações publicadas, mas não quem avaliou", async () => {
    const buyer = await userId("comprador");
    const ana = await userId("ana");
    await tx(async ({ q, as, admin, expectError }) => {
      await clean(q);
      await q(
        "insert into broker_reviews (broker_id, reviewer_id, reviewer_name, rating, comment) values ($1, $2, 'Comprador S.', 5, 'Ótimo')",
        [ana, buyer],
      );
      await as(null);
      const rows = await q<{ rating: number }>("select rating, reviewer_name, comment from broker_reviews where broker_id = $1", [ana]);
      expect(rows).toHaveLength(1);
      await expectError("select reviewer_id from broker_reviews where broker_id = $1", [ana], "permission denied");
      await expectError("select * from visitor_verifications", [], "permission denied");
      await admin();
    });
  });
});

async function paulo(): Promise<string> {
  return userId("paulo");
}

describe("aprovação do proprietário", () => {
  it("anúncio do próprio dono: a confirmação dele basta", async () => {
    const buyer = await userId("comprador");
    const owner = await paulo();
    await tx(async ({ q, as }) => {
      await clean(q);
      const [{ id: listing }] = await q<{ id: string }>("select id from listings where advertiser_id = $1 and status = 'active' limit 1", [owner]);
      await as(buyer);
      const [{ id }] = await q<{ id: string }>("select request_visit($1, $2) as id", [listing, visitTime()]);
      await as(owner);
      const [{ status }] = await q<{ status: string }>("select respond_visit($1, true) as status", [id]);
      expect(status).toBe("confirmed");
    });
  });

  it("link: recusa, vencimento, cancelamento e acesso só pelo servidor", async () => {
    const buyer = await userId("comprador");
    const ana = await userId("ana");
    await tx(async ({ q, as, admin, expectError }) => {
      const listing = await anaListing(q);
      await q("update listing_private set owner_name = 'Marta Proprietária', owner_email = 'marta@exemplo.invalid' where listing_id = $1", [listing]);
      await as(buyer);
      const [{ id }] = await q<{ id: string }>("select request_visit($1, $2) as id", [listing, visitTime()]);
      await as(ana);
      await q("select respond_visit($1, true)", [id]);
      // Aguardando o proprietário também conta como pedido aberto
      await as(buyer);
      await expectError("select request_visit($1, $2)", [listing, visitTime()], "VISIT_DUPLICATE");
      // Ninguém além do servidor vê os links nem chama a decisão
      await expectError("select * from visit_owner_approvals", [], "permission denied");
      await expectError("select * from owner_decide_visit('x', true)", [], "permission denied");
      await as(null);
      await expectError("select * from owner_decide_visit('x', true)", [], "permission denied");
      // O contato do proprietário é privado do anunciante
      await as(buyer);
      expect(await q("select owner_name from listing_private where listing_id = $1", [listing])).toHaveLength(0);

      await admin();
      await expectError("select * from owner_decide_visit('nao-existe', true)", [], "OWNER_LINK_INVALID");
      await q("insert into visit_owner_approvals (visit_id, nonce, token_hash, owner_name, channel, expires_at) values ($1, 'n', 'hash-old', 'Marta', 'email', now() - interval '1 minute')", [id]);
      await expectError("select * from owner_decide_visit('hash-old', true)", [], "OWNER_LINK_EXPIRED");
      await q("update visit_owner_approvals set token_hash = 'hash-new', expires_at = now() + interval '1 day' where visit_id = $1", [id]);
      const [d] = await q<{ decided_status: string }>("select decided_status from owner_decide_visit('hash-new', false, 'Prefiro sábado')");
      expect(d.decided_status).toBe("declined");
      const [v] = await q<{ response_note: string }>("select response_note from visits where id = $1", [id]);
      expect(v.response_note).toBe("Prefiro sábado");

      // Cancelar enquanto aguarda o proprietário invalida o link
      await as(buyer);
      const [{ id: id2 }] = await q<{ id: string }>("select request_visit($1, $2) as id", [listing, visitTime()]);
      await as(ana);
      await q("select respond_visit($1, true)", [id2]);
      await as(buyer);
      await q("select cancel_visit($1)", [id2]);
      await admin();
      await q("insert into visit_owner_approvals (visit_id, nonce, token_hash, owner_name, channel, expires_at) values ($1, 'n', 'hash-2', 'Marta', 'email', now() + interval '1 day')", [id2]);
      await expectError("select * from owner_decide_visit('hash-2', true)", [], "OWNER_LINK_EXPIRED");
    });
  });
});

describe("contato público do corretor", () => {
  it("corretor edita o próprio contato; ninguém mais lê direto", async () => {
    const ana = await userId("ana");
    const bruno = await userId("bruno");
    await tx(async ({ q, as, expectError }) => {
      await as(ana);
      await q("insert into broker_contacts (profile_id, public_email, office_phone, office_address) values ($1, 'ana@imob.com.br', '+551134567890', 'Rua A, 10, Pinheiros') on conflict (profile_id) do update set public_email = excluded.public_email", [ana]);
      expect(await q("select public_email from broker_contacts where profile_id = $1", [ana])).toHaveLength(1);
      await expectError("insert into broker_contacts (profile_id) values ($1)", [bruno], "row-level security");
      await expectError("update broker_contacts set public_email = 'invalido' where profile_id = $1", [ana], "check constraint");
      await as(bruno);
      expect(await q("select * from broker_contacts where profile_id = $1", [ana])).toHaveLength(0);
      await as(null);
      await expectError("select * from broker_contacts", [], "permission denied");
    });
  });
});
