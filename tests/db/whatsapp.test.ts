/**
 * Passo 2 no banco: entrega das mensagens do WhatsApp e pedido de saída.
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

describe("WhatsApp", () => {
  it("aviso de entrega atualiza o código e o histórico, sem voltar atrás", () =>
    tx(async ({ q, admin }) => {
      await admin();
      const [ch] = await q<{ id: string }>(
        `insert into otp_challenges (phone_e164, code_hash, purpose, expires_at, provider, provider_message_id, delivery_status)
         values ('+5511912345678', 'x', 'lead', now() + interval '10 minutes', 'whatsapp', 'wamid.T1', 'accepted') returning id`,
      );
      await q("insert into notifications_log (channel, template, recipient, provider_message_id, delivery_status) values ('whatsapp', 'novo_contato', '+5511912345678', 'wamid.T2', 'accepted')");
      const up = async (id: string, status: string, code: number | null = null) =>
        Number((await q<{ n: number }>("select public.whatsapp_delivery_update($1, $2, $3, 'erro') as n", [id, status, code]))[0].n);

      expect(await up("wamid.T1", "read")).toBe(1);
      expect(await up("wamid.T1", "delivered")).toBe(0);
      const [a] = await q<{ delivery_status: string }>("select delivery_status from otp_challenges where id = $1", [ch.id]);
      expect(a.delivery_status).toBe("read");

      expect(await up("wamid.T2", "failed", 131026)).toBe(1);
      const [n] = await q<{ delivery_status: string; delivery_error_code: number; error: string }>("select delivery_status, delivery_error_code, error from notifications_log where provider_message_id = 'wamid.T2'");
      expect(n).toEqual({ delivery_status: "failed", delivery_error_code: 131026, error: "erro" });

      expect(await up("wamid.NAO-EXISTE", "sent")).toBe(0);
      expect(await up("wamid.T1", "invalido")).toBe(0);
    }));

  it("SAIR encerra só as autorizações de avisos daquele número", () =>
    tx(async ({ q, admin }) => {
      await admin();
      const ana = await userId("ana");
      await q("insert into consents (profile_id, subject_phone_e164, purpose, text_version, text_snapshot) values ($1, '+5511955554444', 'whatsapp_notifications', 'v', 't')", [ana]);
      await q("insert into consents (profile_id, subject_phone_e164, purpose, text_version, text_snapshot) values ($1, '+5511955554444', 'contact_by_advertiser', 'v', 't')", [ana]);
      const [{ n }] = await q<{ n: number }>("select public.whatsapp_opt_out('+5511955554444') as n");
      expect(Number(n)).toBe(1);
      const rows = await q<{ purpose: string; revoked: boolean }>("select purpose, revoked_at is not null as revoked from consents where subject_phone_e164 = '+5511955554444' order by purpose");
      expect(rows).toEqual([
        { purpose: "contact_by_advertiser", revoked: false },
        { purpose: "whatsapp_notifications", revoked: true },
      ]);
    }));

  it("só o servidor atualiza entregas e registra saídas", () =>
    tx(async ({ as, expectError }) => {
      await as(await userId("ana"));
      await expectError("select public.whatsapp_delivery_update('x', 'read')", [], "permission denied");
      await expectError("select public.whatsapp_opt_out('+5511955554444')", [], "permission denied");
      await as(null);
      await expectError("select public.whatsapp_opt_out('+5511955554444')", [], "permission denied");
    }));
});
