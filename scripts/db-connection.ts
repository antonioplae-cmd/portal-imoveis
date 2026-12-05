import { Client } from "pg";

export function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.POSTGRES_URL_NON_POOLING;
}

export function pgClient(url: string): Client {
  const isLocal = /@(127\.0\.0\.1|localhost)[:/]/.test(url);
  // O certificado do Supabase não está na cadeia padrão do Node; a conexão continua criptografada.
  const cleaned = url.replace(/([?&])sslmode=[^&]*&?/, "$1").replace(/[?&]$/, "");
  return new Client({ connectionString: cleaned, ssl: isLocal ? false : { rejectUnauthorized: false } });
}
