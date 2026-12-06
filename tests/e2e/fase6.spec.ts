import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { Client } from "pg";
import { config } from "dotenv";

config({ path: ".env.local" });

const desktopOnly = () => test.skip(test.info().project.name !== "desktop", "fluxo com escrita só no desktop");
const rand = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join("");
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

async function withDb<T>(fn: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    return await fn(db);
  } finally {
    await db.end();
  }
}

async function newUser(prefix: string): Promise<{ id: string; email: string }> {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const email = `e2e-${prefix}-${Date.now()}-${rand(5)}@exemplo.invalid`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: "senha-segura-123", email_confirm: true, user_metadata: { full_name: "Pessoa Teste" } });
  if (error) throw error;
  return { id: data.user.id, email };
}

async function signIn(page: Page, email: string, password: string, next: string) {
  await page.goto(`/entrar?voltar=${encodeURIComponent(next)}`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(next.split("?")[0]);
}

/** Link do e-mail de recuperação que o Supabase local entrega no Mailpit */
async function recoveryLink(email: string): Promise<string> {
  let link: string | null = null;
  await expect
    .poll(
      async () => {
        const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
        const { messages } = (await r.json()) as { messages: { ID: string }[] };
        if (!messages?.length) return false;
        const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)).json()) as { Text: string; HTML: string };
        link = (msg.HTML + msg.Text).match(/https?:\/\/[^\s"'<>]+\/auth\/v1\/verify[^\s"'<>]+/)?.[0]?.replace(/&amp;/g, "&") ?? null;
        return Boolean(link);
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  return link!;
}

test("esqueci a senha: e-mail com link, senha nova e login com ela", async ({ page }) => {
  desktopOnly();
  const user = await newUser("senha");
  await page.goto("/entrar");
  await page.getByRole("link", { name: "Esqueci minha senha" }).click();
  await page.getByLabel("E-mail da conta").fill(user.email);
  await page.getByRole("button", { name: "Enviar link" }).click();
  // Resposta igual exista ou não a conta (não revela quem tem cadastro)
  await expect(page.getByRole("status").filter({ hasText: "Se houver uma conta com este e-mail" })).toBeVisible();

  await page.goto(await recoveryLink(user.email));
  await expect.poll(() => new URL(page.url()).pathname).toBe("/conta/senha");
  await page.getByRole("textbox", { name: /^Senha nova/ }).fill("outra-senha-456");
  await page.getByLabel("Repita a senha nova").fill("outra-senha-456");
  await page.getByRole("button", { name: "Salvar senha" }).click();
  await expect(page.getByRole("link", { name: "Ir para minha conta" })).toBeVisible();

  await page.context().clearCookies();
  await signIn(page, user.email, "outra-senha-456", "/conta");
});

test("privacidade: baixa os próprios dados e exclui a conta", async ({ page }) => {
  desktopOnly();
  const user = await newUser("lgpd");
  await signIn(page, user.email, "senha-segura-123", "/conta/privacidade");
  await expect(page.getByRole("heading", { name: "Baixar meus dados" })).toBeVisible();

  const res = await page.request.get("/conta/meus-dados");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-disposition"]).toContain("attachment");
  const data = await res.json();
  expect(data.conta.email).toBe(user.email);
  expect(data).toHaveProperty("consentimentos");

  const form = page.getByRole("form", { name: "Excluir minha conta" });
  await form.getByLabel("Sua senha").fill("senha-segura-123");
  await form.getByLabel("Digite EXCLUIR para confirmar").fill("excluir agora");
  await form.getByRole("button", { name: "Excluir minha conta" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "EXCLUIR" })).toBeVisible();

  await form.getByLabel("Sua senha").fill("senha-errada-000");
  await form.getByLabel("Digite EXCLUIR para confirmar").fill("EXCLUIR");
  await form.getByRole("button", { name: "Excluir minha conta" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /senha/i })).toBeVisible();

  await form.getByLabel("Sua senha").fill("senha-segura-123");
  await form.getByLabel("Digite EXCLUIR para confirmar").fill("EXCLUIR");
  await form.getByRole("button", { name: "Excluir minha conta" }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/");
  await expect(page.getByRole("status").filter({ hasText: "foram excluídos" })).toBeVisible();

  const left = await withDb(async (db) => (await db.query("select 1 from auth.users where id = $1", [user.id])).rows);
  expect(left).toHaveLength(0);
  const rec = await withDb(async (db) => (await db.query("select requested_by from account_deletions where profile_id = $1", [user.id])).rows);
  expect(rec[0].requested_by).toBe("self");
  await withDb((db) => db.query("delete from account_deletions where profile_id = $1", [user.id]));
});

test("páginas de cidade e bairro com números reais e dados estruturados", async ({ page }) => {
  await page.goto("/venda/sao-paulo");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Imóveis à venda em São Paulo");
  await expect(page.getByTestId("location-stats")).toContainText("Anúncios ativos");
  const total = await withDb(async (db) =>
    Number((await db.query("select count(*) from listings l join cities c on c.id = l.city_id where c.slug = 'sao-paulo' and l.purpose = 'sale' and l.status = 'active'")).rows[0].count),
  );
  await expect(page.getByTestId("location-stats")).toContainText(total.toLocaleString("pt-BR"));
  const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(ld.join("")).toContain("BreadcrumbList");

  await page.getByRole("region", { name: /Bairros de São Paulo/ }).getByRole("link").first().click();
  await expect(page).toHaveURL(/\/venda\/sao-paulo\/[a-z-]+$/);
  await expect(page.getByRole("navigation", { name: "Você está em" })).toContainText("Imóveis à venda em São Paulo");

  const missing = await page.goto("/venda/sao-paulo/bairro-que-nao-existe");
  expect(missing?.status()).toBe(404);
});

test("cabeçalhos de segurança, robots e sitemap", async ({ page, request }) => {
  const res = await page.goto("/");
  const h = res!.headers();
  const nonce = h["content-security-policy"].match(/'nonce-([^']+)'/)?.[1];
  expect(nonce).toBeTruthy();
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-powered-by"]).toBeUndefined();
  // Os scripts do Next saem com o nonce da resposta
  expect(await page.locator(`script[nonce]`).count()).toBeGreaterThan(0);

  // Versão de teste: nada é indexado
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /");
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/venda/sao-paulo</loc>");
  expect(sitemap).toContain("/imovel/");
  expect(sitemap).not.toContain("/painel");
});

test("páginas para corretores, investidores, termos, privacidade e 404", async ({ page }) => {
  await page.goto("/para-corretores");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Anuncie sem pagar por lead");
  await expect(page.getByTestId("founder-counter")).toBeVisible();
  await page.goto("/para-investidores");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("abaixo do preço do bairro");
  await expect(page.getByText("Não é recomendação de investimento", { exact: false })).toBeVisible();

  await page.goto("/termos");
  await expect(page.getByTestId("legal-draft")).toBeVisible();
  await page.goto("/privacidade");
  await expect(page.getByRole("heading", { name: "Seus direitos" })).toBeVisible();

  const res = await page.goto("/pagina-que-nao-existe");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Buscar imóveis" })).toBeVisible();
});
