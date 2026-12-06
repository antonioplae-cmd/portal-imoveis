import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { Client } from "pg";
import { config } from "dotenv";
import { join } from "node:path";

config({ path: ".env.local" });

const desktopOnly = () => test.skip(test.info().project.name !== "desktop", "fluxo com escrita só no desktop");
const rand = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join("");

async function withDb<T>(fn: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    return await fn(db);
  } finally {
    await db.end();
  }
}

/** Pessoa nova (compradora), com celular confirmado */
async function newUser(prefix: string): Promise<{ id: string; email: string }> {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const email = `e2e-${prefix}-${Date.now()}-${rand(5)}@exemplo.invalid`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: "senha-segura-123", email_confirm: true, user_metadata: { full_name: "Pessoa Teste" } });
  if (error) throw error;
  await withDb((db) => db.query("update profiles set phone = $2, phone_verified_at = now() where id = $1", [data.user.id, `+55119${rand(8)}`]));
  return { id: data.user.id, email };
}

async function signIn(page: Page, email: string, password: string, next: string) {
  await page.goto(`/entrar?voltar=${encodeURIComponent(next)}`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(next.split("?")[0]);
}

async function adminPage(browser: Browser, next: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, "admin@exemplo.invalid", "exemplo123", next);
  return page;
}

test("feed de vídeos mostra imóveis com vídeo e leva ao anúncio", async ({ page }) => {
  await page.goto("/feed");
  const items = page.getByTestId("feed-item");
  await expect(items.first()).toBeVisible();
  expect(await items.count()).toBeGreaterThanOrEqual(3);
  await expect(items.first().locator("video")).toHaveAttribute("src", /listing-media/);
  await items.first().getByRole("link", { name: "Ver imóvel" }).click();
  await expect(page).toHaveURL(/\/imovel\//);
});

test("corretor sobe vídeo na etapa de fotos do anúncio", async ({ page }) => {
  desktopOnly();
  const listing = await withDb(async (db) => {
    const { rows } = await db.query(
      `select l.id from listings l join auth.users u on u.id = l.advertiser_id
       where u.email = 'ana@exemplo.invalid' and l.status = 'active' and not l.has_video order by l.id limit 1`,
    );
    return rows[0].id as string;
  });
  try {
    await signIn(page, "ana@exemplo.invalid", "exemplo123", `/painel/imoveis/${listing}/editar/fotos`);
    await expect(page.getByText("Adicionar vídeo")).toBeVisible();
    await page.getByTestId("video-input").setInputFiles(join(__dirname, "fixtures/tour.webm"));
    await expect(page.getByTestId("video-current")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("video-current")).toContainText("3 segundos");
    const [media] = await withDb(async (db) => (await db.query("select duration_s, poster_path from listing_media where listing_id = $1 and kind = 'video'", [listing])).rows);
    expect(Number(media.duration_s)).toBeCloseTo(3, 0);
    expect(media.poster_path).toMatch(/\.webp$/);
    // Arquivo grande demais é barrado antes do envio
    await page.getByTestId("video-input").setInputFiles({ name: "x.mov", mimeType: "video/quicktime", buffer: Buffer.from("x") });
    await expect(page.getByRole("alert").filter({ hasText: "MP4 ou WEBM" })).toBeVisible();
  } finally {
    await withDb((db) => db.query("delete from listing_media where listing_id = $1 and kind = 'video'", [listing]));
  }
});

test("visitante denuncia o anúncio e a equipe tira do ar", async ({ page, browser }) => {
  desktopOnly();
  const { listing, title } = await withDb(async (db) => {
    const { rows } = await db.query(
      `select l.id, l.title from listings l join auth.users u on u.id = l.advertiser_id
       where u.email = 'bruno@exemplo.invalid' and l.status = 'active'
         and not exists (select 1 from reports r where r.listing_id = l.id) order by l.id desc limit 1`,
    );
    return { listing: rows[0].id as string, title: rows[0].title as string };
  });
  try {
    // Sem login: o formulário pede para entrar
    await page.goto(`/imovel/imovel-${listing}`);
    const user = await newUser("denuncia");
    await signIn(page, user.email, "senha-segura-123", new URL(page.url()).pathname);
    await page.getByText("Denunciar anúncio", { exact: true }).click();
    const form = page.getByRole("form", { name: "Denunciar anúncio" });
    await form.getByLabel("Fotos não são deste imóvel").check();
    await form.getByLabel("Detalhes (opcional)").fill("As fotos são de outro prédio, me ligue em 11 99999-0000");
    await form.getByRole("button", { name: "Enviar denúncia" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Denúncia enviada" })).toBeVisible();
    const [rep] = await withDb(async (db) => (await db.query("select reason, details from reports where listing_id = $1 and reporter_profile_id = $2", [listing, user.id])).rows);
    expect(rep.reason).toBe("wrong_photos");
    expect(rep.details).toBe("[texto removido: tinha telefone ou link]");

    // Equipe: aparece na fila; com o motivo escrito, sai do ar
    const admin = await adminPage(browser, "/admin/denuncias");
    const group = admin.getByTestId("report-group").filter({ hasText: title });
    await expect(group).toContainText("Fotos não são deste imóvel");
    await group.getByLabel("Motivo (o anunciante lê)").fill("As fotos não são deste imóvel. Troque pelas fotos reais.");
    await group.getByRole("button", { name: "Pausar anúncio" }).click();
    await expect(admin.getByTestId("report-group").filter({ hasText: title })).toHaveCount(0);
    const [l] = await withDb(async (db) => (await db.query("select status, paused_reason, moderation_note from listings where id = $1", [listing])).rows);
    expect(l.status).toBe("paused");
    expect(l.paused_reason).toBe("moderation");
    expect(l.moderation_note).toContain("fotos não são deste imóvel");

    // O anúncio pausado sai da página pública
    const res = await page.goto(`/imovel/imovel-${listing}`);
    expect(res?.status()).toBe(404);
  } finally {
    await withDb(async (db) => {
      await db.query("delete from reports where listing_id = $1", [listing]);
      await db.query("update listings set status = 'active', paused_reason = null, moderation_note = null where id = $1", [listing]);
    });
  }
});

test("equipe descarta a suspeita de duplicado e decide a contestação de lead", async ({ browser }) => {
  desktopOnly();
  const admin = await adminPage(browser, "/admin");
  await expect(admin.getByTestId("admin-queues")).toContainText("Suspeitas de duplicado");
  await expect(admin.getByTestId("admin-kpis")).toContainText("Receita mensal recorrente");
  await expect(admin.getByTestId("brokers-by-plan")).toContainText("Topo");

  const [flag] = await withDb(async (db) => (await db.query("select f.id, l.title from duplicate_flags f join listings l on l.id = f.listing_id where f.status = 'open' and l.is_sample order by f.created_at limit 1")).rows);
  const [lead] = await withDb(async (db) => (await db.query("select id, buyer_name from leads where dispute_status = 'open' order by created_at limit 1")).rows);
  try {
    await admin.goto("/admin/duplicados");
    // Outros testes podem criar suspeitas próprias (mesmas fotos de teste): mira a do seed
    const item = admin.getByTestId("duplicate-item").filter({ hasText: flag.title });
    await expect(item).toContainText("Mesmo endereço e mesmas fotos");
    await item.getByRole("button", { name: "Não é duplicado" }).click();
    await expect(admin.getByTestId("duplicate-item").filter({ hasText: flag.title })).toHaveCount(0);
    const [f] = await withDb(async (db) => (await db.query("select status from duplicate_flags where id = $1", [flag.id])).rows);
    expect(f.status).toBe("dismissed");

    await admin.goto("/admin/leads-contestados");
    const d = admin.getByTestId("dispute-item").filter({ hasText: lead.buyer_name });
    await d.getByLabel("Observação para o anunciante (opcional)").fill("O telefone foi confirmado por código.");
    await d.getByRole("button", { name: "Recusar" }).click();
    await expect(admin.getByTestId("dispute-item").filter({ hasText: lead.buyer_name })).toHaveCount(0);
    const [l] = await withDb(async (db) => (await db.query("select dispute_status, dispute_note from leads where id = $1", [lead.id])).rows);
    expect(l.dispute_status).toBe("rejected");
    expect(l.dispute_note).toContain("confirmado");
  } finally {
    await withDb(async (db) => {
      await db.query("update duplicate_flags set status = 'open', reviewed_by = null, reviewed_at = null where id = $1", [flag.id]);
      await db.query("update leads set dispute_status = 'open', dispute_note = null, dispute_resolved_at = null, dispute_resolved_by = null where id = $1", [lead.id]);
    });
  }
});

test("equipe suspende uma conta, que não entra mais, e reativa", async ({ page, browser }) => {
  desktopOnly();
  const user = await newUser("suspensao");
  const admin = await adminPage(browser, "/admin/usuarios");
  await admin.getByPlaceholder("Buscar por e-mail ou nome").fill(user.email);
  await admin.getByRole("button", { name: "Buscar" }).click();
  const row = admin.getByTestId("user-item").filter({ hasText: user.email });
  await expect(row).toHaveCount(1);
  // Comprador não tem plano cortesia
  await expect(row.getByText("Plano cortesia")).toHaveCount(0);
  await row.getByLabel("Motivo").fill("Contas falsas em série");
  await row.getByRole("button", { name: "Suspender" }).click();
  await expect(admin.getByRole("status").filter({ hasText: "Conta suspensa" })).toBeVisible();

  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(user.email);
  await page.getByLabel("Senha").fill("senha-segura-123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "suspensa" })).toBeVisible();

  await admin.getByTestId("user-item").filter({ hasText: user.email }).getByRole("button", { name: "Reativar conta" }).click();
  await expect(admin.getByRole("status").filter({ hasText: "Conta reativada" })).toBeVisible();
  await signIn(page, user.email, "senha-segura-123", "/conta");
});
