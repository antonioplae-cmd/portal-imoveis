/**
 * Revisão de segurança automática do banco. Falha quando uma mudança nova abre algo sem querer:
 * tabela sem RLS, função com privilégio sem search_path fixo, função ou tabela nova liberada
 * para o visitante anônimo, bucket sem limite de tipo e tamanho.
 * Para liberar algo de propósito, inclua na lista abaixo e explique no PR.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { config } from "dotenv";

config({ path: ".env.local" });
const db = new Client({ connectionString: process.env.DATABASE_URL });
beforeAll(async () => db.connect());
afterAll(async () => db.end());

const rows = async <T = Record<string, unknown>>(sql: string) => (await db.query(sql)).rows as T[];

/** Funções que o visitante anônimo pode chamar (busca, vitrine, contagem de eventos e auxiliares de RLS) */
const ANON_FUNCTIONS = [
  "bedroom_bucket", "card_json", "current_week_start", "dhash_distance", "featured_listings", "feed_listings",
  "founder_slots_remaining", "immutable_unaccent", "is_admin", "is_agency_admin", "listing_matches_pref",
  "listing_visit_rules", "location_summary", "log_event", "period_end_for", "pref_matches", "search_band", "search_candidates",
  "search_listings", "slugify", "subscription_live_until",
];

/** O que o visitante anônimo lê direto (sempre filtrado pela RLS) */
const ANON_TABLES = [
  "broker_rating_stats:SELECT", "cities:SELECT", "listing_cards:SELECT", "listing_media:SELECT", "listing_price_evals:SELECT",
  "listings:SELECT", "neighborhoods:SELECT", "plans:SELECT", "price_stats:SELECT",
];

describe("revisão de segurança do banco", () => {
  it("toda tabela do schema public tem RLS ligada", async () => {
    const r = await rows<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity`,
    );
    expect(r.map((x) => x.relname)).toEqual([]);
  });

  it("toda função security definer fixa o search_path", async () => {
    const r = await rows<{ proname: string }>(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosecdef
         and not coalesce(array_to_string(p.proconfig, ',') like '%search_path=%', false)`,
    );
    expect(r.map((x) => x.proname)).toEqual([]);
  });

  it("o visitante anônimo só executa as funções da lista", async () => {
    const r = await rows<{ proname: string }>(
      `select distinct p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') order by 1`,
    );
    expect(r.map((x) => x.proname)).toEqual([...ANON_FUNCTIONS].sort());
  });

  it("funções só do servidor não são executáveis por quem está logado", async () => {
    const serverOnly = [
      "admin_metrics", "detect_duplicates", "hit_rate_limit", "rate_limit_peek", "owner_decide_visit", "listing_owner_contact_ok",
      "whatsapp_delivery_update", "whatsapp_opt_out", "prepare_account_deletion",
    ];
    const r = await rows<{ proname: string }>(
      `select distinct p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = any(array['${serverOnly.join("','")}'])
         and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))`,
    );
    expect(r.map((x) => x.proname)).toEqual([]);
  });

  it("funções de gatilho não são chamáveis diretamente", async () => {
    const r = await rows<{ proname: string }>(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
         and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`,
    );
    expect(r.map((x) => x.proname)).toEqual([]);
  });

  it("o visitante anônimo só lê as tabelas da lista e não grava em nenhuma", async () => {
    const r = await rows<{ grant: string }>(
      `select c.relname || ':' || pr as grant
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) pr
       where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p') and has_table_privilege('anon', c.oid, pr)
       order by 1`,
    );
    expect(r.map((x) => x.grant)).toEqual([...ANON_TABLES].sort());
  });

  it("views rodam com as permissões de quem consulta (security_invoker)", async () => {
    const r = await rows<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'v' and not coalesce('security_invoker=true' = any(c.reloptions), false)`,
    );
    expect(r.map((x) => x.relname)).toEqual([]);
  });

  it("buckets têm limite de tamanho e de tipo, e documentos de verificação são privados", async () => {
    const r = await rows<{ id: string; public: boolean; file_size_limit: number | null; allowed_mime_types: string[] | null }>(
      "select id, public, file_size_limit, allowed_mime_types from storage.buckets order by id",
    );
    expect(r.length).toBeGreaterThan(0);
    for (const b of r) {
      expect(Number(b.file_size_limit), b.id).toBeGreaterThan(0);
      expect(b.allowed_mime_types?.length, b.id).toBeGreaterThan(0);
      expect(b.allowed_mime_types!.some((t) => /svg|html|javascript/.test(t)), b.id).toBe(false);
    }
    expect(r.find((b) => b.id === "verification-docs")?.public).toBe(false);
  });
});
