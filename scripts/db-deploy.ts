/**
 * Aplica no banco as migrações de supabase/migrations que ainda não foram aplicadas
 * e, se SEED_SAMPLE_DATA=1, cria os dados de exemplo (só se ainda não existirem).
 *
 * Roda no build da Vercel (script "vercel-build") e também pode ser usado à mão:
 *   npx tsx scripts/db-deploy.ts
 *
 * Reconhece migrações já aplicadas pela Supabase CLI (supabase_migrations.schema_migrations).
 */
import { config } from "dotenv";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { databaseUrl, pgClient } from "./db-connection";

config({ path: ".env.local" });

const MIGRATIONS_DIR = join(process.cwd(), "supabase", "migrations");

async function main() {
  const url = databaseUrl();
  if (!url) {
    console.log("[db-deploy] Nenhuma URL de banco definida (DATABASE_URL / POSTGRES_URL). Pulando migrações.");
    return;
  }

  const db = pgClient(url);
  await db.connect();
  try {
    await db.query(`
      create schema if not exists app_private;
      revoke all on schema app_private from public;
      create table if not exists app_private.migrations (
        name text primary key,
        applied_at timestamptz not null default now()
      );`);

    const applied = new Set<string>((await db.query("select name from app_private.migrations")).rows.map((r) => r.name));
    const cli = await db.query("select to_regclass('supabase_migrations.schema_migrations') as t");
    if (cli.rows[0].t) {
      for (const r of (await db.query("select version from supabase_migrations.schema_migrations")).rows) applied.add(String(r.version));
    }

    const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
    let count = 0;
    for (const file of files) {
      const version = file.split("_")[0];
      if (applied.has(file) || applied.has(version)) continue;
      console.log(`[db-deploy] Aplicando ${file}…`);
      await db.query("begin");
      try {
        await db.query(readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
        await db.query("insert into app_private.migrations (name) values ($1)", [file]);
        await db.query("commit");
        count++;
      } catch (e) {
        await db.query("rollback");
        throw new Error(`Falha na migração ${file}: ${(e as Error).message}`);
      }
    }
    console.log(count ? `[db-deploy] ${count} migração(ões) aplicada(s).` : "[db-deploy] Banco já está atualizado.");

    if (process.env.SEED_SAMPLE_DATA === "1") {
      const { rows } = await db.query("select count(*)::int as n from public.listings where is_sample");
      if (rows[0].n > 0) {
        console.log(`[db-deploy] Dados de exemplo já existem (${rows[0].n} imóveis). Nada a fazer.`);
      } else {
        console.log("[db-deploy] Criando dados de exemplo…");
        const result = spawnSync("npx", ["tsx", "scripts/seed.ts"], {
          stdio: "inherit",
          env: { ...process.env, DATABASE_URL: url, SEED_ALLOW_REMOTE: "1" },
        });
        if (result.status !== 0) throw new Error("Seed falhou");
      }
    }
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error(`[db-deploy] ${(e as Error).message}`);
  process.exit(1);
});
