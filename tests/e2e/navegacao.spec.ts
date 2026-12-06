import { expect, test } from "@playwright/test";

test("visitante busca pela home e vê as faixas identificadas", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("São Paulo");
  await page.getByRole("tab", { name: "Comprar" }).click();
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(page).toHaveURL(/\/busca\?/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/imóveis à venda em São Paulo/);
  await expect(page.getByRole("heading", { name: "Topo", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Todos os anúncios" })).toBeVisible();
});

test("filtro de aluguel mostra preço mensal", async ({ page }) => {
  await page.goto("/busca?cidade=sao-paulo&finalidade=aluguel");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("para alugar");
  await expect(page.locator("article").first()).toContainText("/mês");
});

test("filtro de bairro e quartos reduz os resultados", async ({ page }) => {
  await page.goto("/busca?cidade=sao-paulo");
  const total = Number((await page.getByRole("heading", { level: 1 }).innerText()).match(/\d+/)![0]);
  await page.goto("/busca?cidade=sao-paulo&bairro=pinheiros&quartos=3");
  const filtered = Number((await page.getByRole("heading", { level: 1 }).innerText()).match(/\d+/)![0]);
  expect(filtered).toBeGreaterThan(0);
  expect(filtered).toBeLessThan(total);
  const neighborhoods = await page.locator('article [data-field="location"]').allInnerTexts();
  expect(neighborhoods.every((t) => t.startsWith("Pinheiros"))).toBe(true);
});

test("página do imóvel tem galeria, preço e outros imóveis do mesmo anunciante", async ({ page }) => {
  await page.goto("/busca?cidade=sao-paulo");
  await page.locator("article h3 a").first().click();
  await expect(page).toHaveURL(/\/imovel\/.+-[0-9a-f-]{36}$/);
  await expect(page.getByRole("region", { name: "Fotos do imóvel" })).toBeVisible();
  await expect(page.getByText(/R\$\s?[\d.]+/).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Localização" })).toBeVisible();
  await expect(page.getByText(/^Anúncio de exemplo/)).toBeVisible();
});

test("vitrine do corretor não mostra nenhum concorrente", async ({ page }) => {
  await page.goto("/c/exemplo-ana-ribeiro");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Ana Ribeiro");
  // sem menu de navegação do portal
  await expect(page.getByRole("navigation", { name: "Principal" })).toHaveCount(0);
  const names = await page.locator("article").evaluateAll((cards) => cards.map((c) => c.textContent ?? ""));
  expect(names.length).toBeGreaterThan(0);
  expect(names.every((t) => t.includes("Ana Ribeiro"))).toBe(true);

  await page.locator("article h3 a").first().click();
  await expect(page).toHaveURL(/\/c\/exemplo-ana-ribeiro\/.+/);
  await expect(page.getByRole("link", { name: /Todos os imóveis de Ana Ribeiro/ })).toBeVisible();
  const others = await page.locator("article").evaluateAll((cards) => cards.map((c) => c.textContent ?? ""));
  expect(others.every((t) => t.includes("Ana Ribeiro"))).toBe(true);
  // nenhum link sai da vitrine para outro imóvel do portal
  const hrefs = await page.locator("article a").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
  expect(hrefs.every((h) => h.startsWith("/c/exemplo-ana-ribeiro/"))).toBe(true);
});

test("imóvel de outro corretor não abre na vitrine de Ana", async ({ page }) => {
  await page.goto("/c/exemplo-bruno-matsuda");
  const href = await page.locator("article h3 a").first().getAttribute("href");
  const foreign = href!.replace("/c/exemplo-bruno-matsuda/", "/c/exemplo-ana-ribeiro/");
  const response = await page.goto(foreign);
  expect(response?.status()).toBe(404);
});

test("corretor com CRECI pendente não tem vitrine pública", async ({ page }) => {
  const response = await page.goto("/c/exemplo-joao-pedro-lima");
  expect(response?.status()).toBe(404);
});

test("no celular, alterna entre lista e mapa", async ({ page, isMobile }) => {
  test.skip(!isMobile, "só no celular");
  await page.goto("/busca?cidade=sao-paulo");
  await expect(page.getByRole("button", { name: "Ver mapa" })).toBeVisible();
  await page.getByRole("button", { name: "Ver mapa" }).click();
  await expect(page.locator(".leaflet-container")).toBeVisible();
  await expect(page.locator(".price-marker").first()).toBeVisible();
  await page.getByRole("button", { name: "Ver lista" }).click();
  await expect(page.locator("article").first()).toBeVisible();
});
