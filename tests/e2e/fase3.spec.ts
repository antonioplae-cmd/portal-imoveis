import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { Client } from "pg";
import { config } from "dotenv";

config({ path: ".env.local" });

/** Fluxos de assinatura rodam só no desktop (as outras specs já cobrem o celular) */
const desktopOnly = () => test.skip(test.info().project.name !== "desktop", "fluxo longo só no desktop");
const rand = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join("");

/** Corretor novo, já aprovado, no plano Grátis (criado direto no banco para o teste ser repetível) */
async function approvedBroker(): Promise<{ email: string; id: string }> {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const email = `e2e-plano-${Date.now()}-${rand(5)}@exemplo.invalid`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: "senha-segura-123", email_confirm: true, user_metadata: { full_name: "Corretor Plano" } });
  if (error) throw error;
  const id = data.user.id;
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query("update profiles set role = 'broker', full_name = 'Corretor Plano' where id = $1", [id]);
    await db.query(
      `insert into brokers (profile_id, display_name, slug, creci, creci_uf, creci_status, city_id)
       values ($1, 'Corretor Plano', $2, $3, 'SP', 'approved', (select id from cities where slug = 'sao-paulo'))`,
      [id, `corretor-plano-${rand(8)}`, `8${rand(6)}`],
    );
  } finally {
    await db.end();
  }
  return { email, id };
}

async function signIn(page: Page, email: string, next: string) {
  await page.goto(`/entrar?voltar=${next}`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("senha-segura-123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(new RegExp(next));
}

test("página de planos mostra as tabelas e o contador real do Programa Fundador", async ({ page }) => {
  await page.goto("/planos");
  await expect(page.getByRole("heading", { name: "Planos e preços" })).toBeVisible();
  await expect(page.getByTestId("founder-counter")).toContainText(/Restam \d+ de 100 vagas|já foram preenchidas/);
  const table = page.getByRole("table", { name: "Comparação dos planos para corretores" });
  await expect(table.locator("tbody tr")).toHaveCount(5);
  await expect(table.getByRole("row", { name: /^Topo/ })).toContainText("Ilimitado");
  await expect(page.getByRole("heading", { name: "Para investidores" })).toBeVisible();
});

test("corretor assina, paga (simulado), troca para um plano menor e cancela", async ({ page }) => {
  desktopOnly();
  test.setTimeout(120_000);
  const broker = await approvedBroker();
  await signIn(page, broker.email, "/painel/assinatura");
  await expect(page.getByTestId("current-plan")).toHaveText("Grátis");

  // Assinar o Destaque
  await page.locator('[data-plan="destaque"]').getByRole("link", { name: "Assinar" }).click();
  await expect(page).toHaveURL(/\/assinar\/destaque/);
  await expect(page.getByText("Versão de teste: o pagamento é simulado")).toBeVisible();
  await page.getByLabel("Nome completo ou razão social").fill("Corretor Plano");
  await page.getByLabel("CPF ou CNPJ").fill("123");
  await page.getByRole("button", { name: "Ir para o pagamento" }).click();
  await expect(page.getByText("CPF ou CNPJ inválido")).toBeVisible();
  await page.getByLabel("CPF ou CNPJ").fill("11.222.333/0001-81");
  await page.getByRole("button", { name: "Ir para o pagamento" }).click();

  await expect(page).toHaveURL(/\/assinar\/simulado\//);
  await page.getByText("Pix", { exact: true }).click();
  await page.getByRole("button", { name: "Pagar (simulação)" }).click();
  await expect(page).toHaveURL(/checkout=pago/);
  await expect(page.getByTestId("current-plan")).toHaveText("Destaque");
  await expect(page.getByText(/Próxima cobrança em/)).toBeVisible();
  const history = page.getByRole("table");
  await expect(history).toContainText("Pago");
  await expect(history).toContainText("Pix");

  // Plano menor: fica agendado para o fim do período
  await page.locator('[data-plan="essencial"]').getByRole("link", { name: "Mudar para este" }).click();
  await expect(page.getByText(/Seu plano atual \(Destaque\) vale até/)).toBeVisible();
  await page.getByLabel("Nome completo ou razão social").fill("Corretor Plano");
  await page.getByLabel("CPF ou CNPJ").fill("11.222.333/0001-81");
  await page.getByRole("button", { name: "Agendar a troca de plano" }).click();
  await expect(page).toHaveURL(/checkout=agendado/);
  await expect(page.getByText(/Troca agendada: plano Essencial a partir de/)).toBeVisible();
  await expect(page.getByTestId("current-plan")).toHaveText("Destaque");

  // Desiste da troca e cancela a assinatura
  await page.getByRole("button", { name: "Cancelar a troca" }).click();
  await expect(page.getByText(/Troca agendada/)).toHaveCount(0);
  await expect(page.getByText(/Renovação cancelada: vale até/)).toBeVisible();
  await expect(page.locator('[data-plan="destaque"]').getByRole("link", { name: "Continuar com este plano" })).toBeVisible();
});

test("webhook do Asaas: exige o token, ativa o plano e ignora reenvio", async ({ page, request }) => {
  desktopOnly();
  const broker = await approvedBroker();
  const ref = `sub_e2e_${rand(10)}`;
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query(
      `insert into checkouts (profile_id, plan_id, audience, provider, provider_subscription_id, provider_customer_id)
       values ($1, 'topo', 'broker', 'asaas', $2, 'cus_e2e')`,
      [broker.id, ref],
    );
  } finally {
    await db.end();
  }
  const body = {
    id: `evt_${rand(12)}`,
    event: "PAYMENT_RECEIVED",
    payment: { object: "payment", id: `pay_${rand(10)}`, subscription: ref, value: 499, billingType: "CREDIT_CARD", dueDate: "2026-12-05", paymentDate: "2026-12-05", invoiceUrl: "https://sandbox.asaas.com/i/teste" },
  };

  const denied = await request.post("/api/webhooks/asaas", { data: body, headers: { "asaas-access-token": "errado" } });
  expect(denied.status()).toBe(401);

  const token = process.env.ASAAS_WEBHOOK_TOKEN!;
  const ok = await request.post("/api/webhooks/asaas", { data: body, headers: { "asaas-access-token": token } });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toMatchObject({ received: true, duplicate: false, result: "activated" });

  const again = await request.post("/api/webhooks/asaas", { data: body, headers: { "asaas-access-token": token } });
  expect(await again.json()).toMatchObject({ duplicate: true });

  await signIn(page, broker.email, "/painel/assinatura");
  await expect(page.getByTestId("current-plan")).toHaveText("Topo");
  await expect(page.getByRole("table")).toContainText("Cartão");
});

test("cron de assinaturas exige o segredo", async ({ request }) => {
  const res = await request.get("/api/cron/assinaturas");
  expect(res.status()).toBe(401);
  const ok = await request.get("/api/cron/assinaturas", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toHaveProperty("expired");
});
