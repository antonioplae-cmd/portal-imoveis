import { expect, test } from "@playwright/test";

test("área logada redireciona para o login", async ({ page }) => {
  await page.goto("/favoritos");
  await expect(page).toHaveURL(/\/entrar\?voltar=%2Ffavoritos/);
});

test("cadastro de comprador, favorito e lista de favoritos", async ({ page }) => {
  const email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@exemplo.invalid`;
  await page.goto("/cadastrar");
  await page.getByLabel("Nome completo").fill("Pessoa de Teste");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("senha-segura-123");
  await page.getByRole("checkbox", { name: /Li e aceito/ }).check();
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page).toHaveURL(/\/conta/);
  await expect(page.getByText("Comprador")).toBeVisible();

  await page.goto("/busca?cidade=sao-paulo");
  const firstCard = page.locator("article").first();
  const title = await firstCard.locator("h3").innerText();
  await firstCard.getByRole("button", { name: "Salvar nos favoritos" }).click();
  await expect(firstCard.getByRole("button", { name: "Remover dos favoritos" })).toBeVisible();

  await page.goto("/favoritos");
  await expect(page.locator("article h3")).toHaveText([title]);
});

test("cadastro escolhe o perfil de proprietário pela URL", async ({ page }) => {
  await page.goto("/cadastrar?perfil=proprietario");
  await expect(page.getByRole("radio", { name: /Sou proprietário/ })).toBeChecked();
  await expect(page.getByText("O plano Proprietário permite 1 anúncio ativo")).toBeVisible();
});

test("conta criada sem confirmação de e-mail consegue entrar na versão de teste", async ({ page }) => {
  const { createClient } = await import("@supabase/supabase-js");
  const { config } = await import("dotenv");
  config({ path: ".env.local" });
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const email = `e2e-sem-confirmar-${Date.now()}-${Math.floor(Math.random() * 1e6)}@exemplo.invalid`;
  const { error } = await admin.auth.admin.createUser({ email, password: "senha-segura-123", email_confirm: false });
  expect(error).toBeNull();
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("senha-segura-123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/conta/);
});
