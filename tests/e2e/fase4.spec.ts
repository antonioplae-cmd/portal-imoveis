import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";
import { config } from "dotenv";

config({ path: ".env.local" });

/** Fluxos que mudam dados rodam só no desktop (o celular já é coberto nas outras specs) */
const desktopOnly = () => test.skip(test.info().project.name !== "desktop", "fluxo com escrita só no desktop");

async function signIn(page: Page, key: string, next: string) {
  await page.goto(`/entrar?voltar=${encodeURIComponent(next)}`);
  await page.getByLabel("E-mail").fill(`${key}@exemplo.invalid`);
  await page.getByLabel("Senha").fill("exemplo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(new RegExp(next.replace(/[?]/g, "\\?")));
}

async function withDb<T>(fn: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    return await fn(db);
  } finally {
    await db.end();
  }
}

test("selo de preço aparece nos cards e é explicado na página do imóvel", async ({ page }) => {
  await page.goto("/busca?cidade=sao-paulo");
  const chip = page.locator("article [data-price-badge]").first();
  await expect(chip).toBeVisible();
  await chip.locator("xpath=ancestor::article").getByRole("link").first().click();
  await expect(page).toHaveURL(/\/imovel\//);
  const explainer = page.locator("aside [data-price-badge]");
  await expect(explainer).toContainText(/Comparado com \d+ /);
  await expect(explainer.getByRole("link", { name: /como calculamos|Como funciona/i })).toHaveAttribute("href", "/como-ordenamos#selo-de-preco");
});

test("sem plano de investidor, oportunidades mostram a página de planos", async ({ page }) => {
  desktopOnly();
  await signIn(page, "comprador", "/investidor/oportunidades");
  await expect(page.getByRole("heading", { name: "Oportunidades" })).toBeVisible();
  await expect(page.locator("article")).toHaveCount(0);
});

test("investidor vê oportunidades, abre a análise e gera o texto da IA", async ({ page }) => {
  desktopOnly();
  await signIn(page, "investidor", "/investidor/oportunidades");
  await expect(page.getByRole("heading", { name: "Oportunidades em São Paulo" })).toBeVisible();
  const cards = page.locator("article");
  await expect(cards.first()).toBeVisible();
  await expect(cards.first()).toContainText(/% abaixo/);

  await page.getByRole("link", { name: "Ver análise" }).first().click();
  await expect(page).toHaveURL(/\/investidor\/imovel\//);
  await expect(page.getByRole("table")).toBeVisible();
  const generate = page.getByRole("button", { name: "Gerar análise por IA" });
  if (await generate.isVisible()) await generate.click();
  await expect(page.getByTestId("ai-analysis")).toBeVisible();
  await expect(page.getByTestId("ai-analysis")).toContainText(/mediana|abaixo/);
});

test("investidor cria, pausa e exclui um alerta", async ({ page }) => {
  desktopOnly();
  const clear = () =>
    withDb((db) =>
      db.query(
        `delete from investor_alerts where city_id = (select id from cities where slug = 'campinas')
           and profile_id = (select id from auth.users where email = 'investidor@exemplo.invalid')`,
      ),
    );
  await clear();
  await signIn(page, "investidor", "/investidor/alertas");
  const form = page.getByRole("form", { name: "Novo alerta" });
  await form.getByLabel("Cidade").selectOption({ label: "Campinas - SP" });
  await form.getByLabel("Desconto mínimo sobre a mediana do bairro").selectOption("30");
  await form.getByRole("button", { name: "Criar alerta" }).click();
  await expect(form.getByRole("status")).toBeVisible();

  const item = page.getByTestId("alert-list").getByRole("listitem").filter({ hasText: "Campinas - SP · venda · 30% abaixo" });
  await expect(item).toBeVisible();
  await item.getByRole("button", { name: "Pausar" }).click();
  await expect(item).toContainText("pausado");
  await item.getByRole("button", { name: "Excluir alerta" }).click();
  await expect(item).toHaveCount(0);
});

test("comprador salva uma busca e a vê em Buscas salvas", async ({ page }) => {
  desktopOnly();
  await signIn(page, "comprador", "/busca?cidade=campinas&finalidade=aluguel");
  await page.getByRole("button", { name: "Salvar busca" }).click();
  await expect(page).toHaveURL(/\/conta\/alertas/);
  const item = page.getByTestId("saved-searches").getByRole("listitem").filter({ hasText: "para alugar em Campinas" }).first();
  await expect(item).toBeVisible();
  await item.getByRole("button", { name: "Apagar" }).click();
  await expect(page.getByTestId("saved-searches").getByRole("listitem").filter({ hasText: "para alugar em Campinas" })).toHaveCount(0);
});

test("job de alertas exige o segredo e avisa sobre imóvel novo abaixo da média", async ({ request }) => {
  desktopOnly();
  expect((await request.get("/api/cron/alertas")).status()).toBe(401);
  expect((await request.get("/api/cron/alertas", { headers: { authorization: "Bearer errado" } })).status()).toBe(401);

  // Um imóvel novo, pela metade do preço, num grupo com comparáveis em São Paulo (o seed tem um alerta lá)
  const id = await withDb(async (db) => {
    const { rows } = await db.query(
      `insert into listings (advertiser_id, advertiser_kind, agency_id, purpose, property_type, price_cents, area_m2, bedrooms, bathrooms,
         parking_spots, city_id, neighborhood_id, geom_public, title, description, status, published_at, expires_at, confirmed_at)
       select l.advertiser_id, l.advertiser_kind, l.agency_id, l.purpose, l.property_type, round(l.price_cents * 0.5), l.area_m2, l.bedrooms, l.bathrooms,
         l.parking_spots, l.city_id, l.neighborhood_id, l.geom_public, l.title, l.description, 'active', now(), now() + interval '30 days', now()
       from listing_price_evals e join listings l on l.id = e.listing_id join cities c on c.id = l.city_id
       where e.comparables >= 6 and l.purpose = 'sale' and c.slug = 'sao-paulo'
       order by e.comparables desc, l.id limit 1
       returning id`,
    );
    return rows[0].id as string;
  });
  try {
    const headers = { authorization: `Bearer ${process.env.CRON_SECRET}` };
    const res = await request.get("/api/cron/alertas?frequencia=imediata", { headers });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.frequency).toBe("immediate");
    expect(body.investorEmails).toBeGreaterThanOrEqual(1);
    const sent = await withDb(async (db) => (await db.query("select 1 from alert_deliveries where alert_kind = 'investor' and listing_id = $1", [id])).rowCount);
    expect(sent).toBe(1);

    // Não avisa de novo
    const again = await (await request.get("/api/cron/alertas?frequencia=imediata", { headers })).json();
    const resent = await withDb(async (db) => (await db.query("select 1 from alert_deliveries where listing_id = $1", [id])).rowCount);
    expect(again.investorEmails).toBeGreaterThanOrEqual(0);
    expect(resent).toBe(1);
  } finally {
    await withDb((db) => db.query("delete from listings where id = $1", [id]));
  }
});
