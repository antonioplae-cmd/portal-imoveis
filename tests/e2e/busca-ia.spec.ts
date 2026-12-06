import { expect, test } from "@playwright/test";

/**
 * Busca com IA. Sem ANTHROPIC_API_KEY (como nos testes), o pedido é lido pelo
 * leitor de palavras-chave; a tela e o caminho são os mesmos da IA.
 */
test("descreve o imóvel, vê o que foi entendido e ajusta os filtros", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Descreva o imóvel que você procura").fill("Apê de 3 quartos em Pinheiros ou Perdizes, até 1 milhão, perto do metrô e que aceite pet");
  await page.getByRole("button", { name: "Buscar com IA" }).click();

  await expect(page).toHaveURL(/\/busca\?.*pedido=/);
  await expect(page.getByText("Você pediu")).toBeVisible();
  const chips = page.getByRole("list", { name: "Filtros aplicados" });
  await expect(chips).toContainText("Pinheiros");
  await expect(chips).toContainText("Perdizes");
  await expect(chips).toContainText("Apartamento");
  await expect(chips).toContainText("3 quartos ou mais");
  await expect(page.getByRole("list", { name: "Preferências" })).toContainText("metrô");

  // Todos os resultados são de Pinheiros ou Perdizes e mostram as preferências
  const locations = await page.locator('article [data-field="location"]').allInnerTexts();
  expect(locations.length).toBeGreaterThan(0);
  expect(locations.every((t) => /^(Pinheiros|Perdizes)/.test(t))).toBe(true);
  await expect(page.locator('article [data-field="prefs"]').first()).toBeVisible();

  // Remover um bairro mantém o resto do pedido
  await page.getByRole("link", { name: "Remover filtro: Perdizes" }).click();
  await expect(page).toHaveURL(/bairro=pinheiros(&|$)/);
  await expect(page.getByRole("list", { name: "Filtros aplicados" })).not.toContainText("Perdizes");
  await expect(page.getByText("Você pediu")).toBeVisible();
  const after = await page.locator('article [data-field="location"]').allInnerTexts();
  expect(after.every((t) => t.startsWith("Pinheiros"))).toBe(true);
});

test("pedido vazio volta para a busca comum sem quebrar", async ({ request }) => {
  const res = await request.post("/busca/ia", { form: { pedido: "", cidade: "sao-paulo" }, maxRedirects: 0 });
  expect(res.status()).toBe(303);
  expect(res.headers().location).toMatch(/\/busca\?cidade=sao-paulo$/);
});
