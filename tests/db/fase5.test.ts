/**
 * Fase 5 no banco: vídeo e feed, denúncias, duplicados e métricas do admin.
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

describe("vídeo e feed", () => {
  it("o feed traz só anúncios ativos com vídeo de planos com feed, e qualquer visitante lê", () =>
    tx(async ({ q, as }) => {
      await as(null);
      const rows = await q<{ id: string; video_path: string; poster_path: string | null }>("select * from public.feed_listings(null, 0, 30)");
      expect(rows.length).toBeGreaterThan(5);
      expect(rows.every((r) => r.video_path && r.poster_path)).toBe(true);
      await as(null);
      const page2 = await q<{ id: string }>("select id from public.feed_listings(null, 30, 30)");
      expect(page2.some((r) => rows.some((x) => x.id === r.id))).toBe(false);
      // limite máximo de 30 por página
      expect((await q("select id from public.feed_listings(null, 0, 500)")).length).toBeLessThanOrEqual(30);
    }));

  it("vídeo de quem está no plano grátis não entra no feed", () =>
    tx(async ({ q, as, admin }) => {
      await admin();
      const olivia = await userId("olivia");
      const [plan] = await q<{ feed_videos: boolean }>("select (public.advertiser_plan($1)).feed_videos", [olivia]);
      expect(plan.feed_videos).toBe(false);
      const [l] = await q<{ id: string }>("select id from public.listings where advertiser_id = $1 and status = 'active' and not has_video limit 1", [olivia]);
      await q("insert into public.listing_media (listing_id, kind, storage_path, duration_s) values ($1, 'video', 'x/y/v.mp4', 20)", [l.id]);
      await as(null);
      const rows = await q<{ id: string }>("select id from public.feed_listings(null, 0, 30) union all select id from public.feed_listings(null, 30, 30) union all select id from public.feed_listings(null, 60, 30)");
      expect(rows.some((r) => r.id === l.id)).toBe(false);
    }));

  it("um vídeo por anúncio, com duração de até 60 segundos", () =>
    tx(async ({ q, admin, expectError }) => {
      await admin();
      const [l] = await q<{ id: string }>("select listing_id as id from public.listing_media where kind = 'video' limit 1");
      await expectError("insert into public.listing_media (listing_id, kind, storage_path, duration_s) values ($1, 'video', 'a/b/c.mp4', 10)", [l.id], "listing_media_one_video");
      const [other] = await q<{ id: string }>("select id from public.listings where not has_video limit 1");
      await expectError("insert into public.listing_media (listing_id, kind, storage_path, duration_s) values ($1, 'video', 'a/b/c.mp4', 90)", [other.id], "listing_media_video_duration");
      await expectError("insert into public.listing_media (listing_id, kind, storage_path) values ($1, 'video', 'a/b/c.mp4')", [other.id], "listing_media_video_duration");
    }));
});

describe("denúncias", () => {
  it("quem está logado denuncia em nome próprio, uma vez por anúncio enquanto estiver aberta", () =>
    tx(async ({ q, as, expectError }) => {
      const comprador = await userId("investidor");
      const ana = await userId("ana");
      const [l] = await q<{ id: string }>("select id from public.listings where status = 'active' and advertiser_id = $1 limit 1", [ana]);
      await as(comprador);
      await q("insert into public.reports (listing_id, reporter_profile_id, reason, details) values ($1, $2, 'fake', 'teste')", [l.id, comprador]);
      await expectError("insert into public.reports (listing_id, reporter_profile_id, reason) values ($1, $2, 'sold')", [l.id, comprador], "reports_one_open_per_reporter");
      // em nome de outra pessoa: barrado pela RLS
      await expectError("insert into public.reports (listing_id, reporter_profile_id, reason) values ($1, $2, 'sold')", [l.id, ana], "row-level security");
      // ninguém lê as denúncias pelo navegador
      await expectError("select * from public.reports", [], "permission denied");
      await as(null);
      await expectError("insert into public.reports (listing_id, reason) values ($1, 'sold')", [l.id], "permission denied");
    }));
});

describe("duplicados", () => {
  it("mesmo endereço, finalidade e quartos com área parecida vira suspeita, uma vez por par", () =>
    tx(async ({ q, admin }) => {
      await admin();
      const ls = await q<{ id: string; area_m2: string; bedrooms: number; purpose: string }>(
        "select id, area_m2, bedrooms, purpose from public.listings where status = 'active' and purpose = 'sale' and bedrooms = 2 order by id limit 2",
      );
      const [a, b] = ls;
      await q("update public.listings set area_m2 = 80 where id = $1", [a.id]);
      await q("update public.listings set area_m2 = 84 where id = $1", [b.id]);
      await q("update public.listing_private set address_normalized = 'rua teste duplicado 1 01000000' where listing_id = any($1)", [[a.id, b.id]]);
      const [{ detect_duplicates: n1 }] = await q<{ detect_duplicates: number }>("select public.detect_duplicates($1)", [b.id]);
      expect(n1).toBe(1);
      const [flag] = await q<{ reason: string; score: string; status: string }>("select reason, score, status from public.duplicate_flags where listing_id = $1 and other_listing_id = $2", [b.id, a.id]);
      expect(flag.reason).toBe("address");
      expect(Number(flag.score)).toBe(60);
      expect(flag.status).toBe("open");
      // o par já existe, nas duas ordens
      expect((await q<{ detect_duplicates: number }>("select public.detect_duplicates($1)", [b.id]))[0].detect_duplicates).toBe(0);
      expect((await q<{ detect_duplicates: number }>("select public.detect_duplicates($1)", [a.id]))[0].detect_duplicates).toBe(0);
      // nada é pausado sozinho
      const st = await q<{ status: string }>("select status from public.listings where id = any($1)", [[a.id, b.id]]);
      expect(st.every((s) => s.status === "active")).toBe(true);
    }));

  it("área muito diferente no mesmo endereço não é suspeita", () =>
    tx(async ({ q, admin }) => {
      await admin();
      const [a, b] = await q<{ id: string }>("select id from public.listings where status = 'active' and purpose = 'sale' and bedrooms = 3 order by id limit 2");
      await q("update public.listings set area_m2 = 80 where id = $1", [a.id]);
      await q("update public.listings set area_m2 = 120 where id = $1", [b.id]);
      await q("update public.listing_private set address_normalized = 'rua teste duplicado 2 01000000' where listing_id = any($1)", [[a.id, b.id]]);
      await q("update public.listing_media set dhash = null where listing_id = any($1)", [[a.id, b.id]]);
      expect((await q<{ detect_duplicates: number }>("select public.detect_duplicates($1)", [b.id]))[0].detect_duplicates).toBe(0);
    }));

  it("fotos quase iguais (dHash a até 6 bits) viram suspeita mesmo em outro endereço", () =>
    tx(async ({ q, admin }) => {
      await admin();
      const [a, b] = await q<{ id: string }>("select id from public.listings where status = 'active' and purpose = 'rent' order by id limit 2");
      await q("update public.listing_media set dhash = null where listing_id = any($1)", [[a.id, b.id]]);
      const [pa] = await q<{ id: string }>("select id from public.listing_media where listing_id = $1 and kind = 'photo' limit 1", [a.id]);
      const [pb] = await q<{ id: string }>("select id from public.listing_media where listing_id = $1 and kind = 'photo' limit 1", [b.id]);
      await q("update public.listing_media set dhash = 'f0f0f0f0f0f0f0f0' where id = $1", [pa.id]);
      await q("update public.listing_media set dhash = 'f0f0f0f0f0f0f0f3' where id = $1", [pb.id]); // 2 bits de diferença
      expect((await q<{ d: number }>("select public.dhash_distance('f0f0f0f0f0f0f0f0', 'f0f0f0f0f0f0f0f3') as d"))[0].d).toBe(2);
      expect((await q<{ detect_duplicates: number }>("select public.detect_duplicates($1)", [b.id]))[0].detect_duplicates).toBe(1);
      const [flag] = await q<{ reason: string; score: string }>("select reason, score from public.duplicate_flags where listing_id = $1", [b.id]);
      expect(flag.reason).toBe("photo");
      expect(Number(flag.score)).toBe(20);
    }));
});

describe("funções só do servidor", () => {
  it("visitante e usuário logado não chamam métricas nem a detecção de duplicados", () =>
    tx(async ({ q, as, expectError, admin }) => {
      const [l] = await q<{ id: string }>("select id from public.listings limit 1");
      for (const who of [null, await userId("ana")]) {
        await as(who);
        await expectError("select public.admin_metrics(30)", [], "permission denied");
        await expectError("select public.detect_duplicates($1)", [l.id], "permission denied");
      }
      await admin();
      const [{ admin_metrics: m }] = await q<{ admin_metrics: Record<string, unknown> }>("select public.admin_metrics(30)");
      expect((m.leads_by_day as unknown[]).length).toBe(30);
      expect(m).toHaveProperty("queues");
      expect(Number(m.active_listings)).toBeGreaterThan(0);
    }));
});
