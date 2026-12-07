import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";
import { config } from "dotenv";
import { createHmac } from "node:crypto";

config({ path: ".env.local" });

const desktopOnly = () => test.skip(test.info().project.name !== "desktop", "fluxo com escrita só no desktop");
const rand = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join("");
const SECRET = process.env.WHATSAPP_APP_SECRET!;
const VERIFY = process.env.WHATSAPP_VERIFY_TOKEN!;
// Os testes do webhook precisam dos valores de teste no .env.local (veja .env.example)
test.skip(!SECRET || !VERIFY, "WHATSAPP_APP_SECRET e WHATSAPP_VERIFY_TOKEN não definidos");

async function withDb<T>(fn: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    return await fn(db);
  } finally {
    await db.end();
  }
}

async function signIn(page: Page, email: string, next: string) {
  await page.goto(`/entrar?voltar=${encodeURIComponent(next)}`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("exemplo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(next.split("?")[0].split("#")[0]);
}

/** Corpo no formato do webhook da Meta, assinado como ela assina */
function webhook(value: Record<string, unknown>) {
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "WABA", changes: [{ field: "messages", value: { messaging_product: "whatsapp", ...value } }] }] });
  const sig = `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`;
  return { data: body, headers: { "Content-Type": "application/json", "X-Hub-Signature-256": sig } };
}

test("webhook: confirma o endereço só com o token certo e recusa corpo sem assinatura", async ({ request }) => {
  const ok = await request.get(`/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${VERIFY}&hub.challenge=12345`);
  expect(ok.status()).toBe(200);
  expect(await ok.text()).toBe("12345");
  expect((await request.get("/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=1")).status()).toBe(403);

  const unsigned = await request.post("/api/webhooks/whatsapp", { data: JSON.stringify({ object: "whatsapp_business_account" }), headers: { "Content-Type": "application/json" } });
  expect(unsigned.status()).toBe(401);
  const forged = webhook({});
  const bad = await request.post("/api/webhooks/whatsapp", { data: forged.data + " ", headers: forged.headers });
  expect(bad.status()).toBe(401);
});

test("webhook: aviso de falha na entrega do código aparece no pedido", async ({ request }) => {
  desktopOnly();
  const wamid = `wamid.e2e${rand(8)}`;
  const id = await withDb(async (db) =>
    (await db.query(
      `insert into otp_challenges (phone_e164, code_hash, purpose, expires_at, provider, provider_message_id, delivery_status)
       values ('+5511900001111', 'x', 'lead', now() + interval '10 minutes', 'whatsapp', $1, 'accepted') returning id`,
      [wamid],
    )).rows[0].id as string,
  );
  const res = await request.post("/api/webhooks/whatsapp", webhook({ statuses: [{ id: wamid, status: "failed", timestamp: "1", recipient_id: "5511900001111", errors: [{ code: 131026, title: "Message undeliverable" }] }] }));
  expect(res.status()).toBe(200);
  const [row] = await withDb(async (db) => (await db.query("select delivery_status, delivery_error_code from otp_challenges where id = $1", [id])).rows);
  expect(row).toEqual({ delivery_status: "failed", delivery_error_code: 131026 });
  await withDb((db) => db.query("delete from otp_challenges where id = $1", [id]));
});

test("anunciante liga os avisos, recebe o aviso de contato novo e sai respondendo SAIR", async ({ page, browser, request }) => {
  desktopOnly();
  const phone = `+55119${rand(8)}`;
  const { ana, listing, oldPhone, oldVerified } = await withDb(async (db) => {
    const { rows: [p] } = await db.query("select p.id, p.phone, p.phone_verified_at from profiles p join auth.users u on u.id = p.id where u.email = 'ana@exemplo.invalid'");
    await db.query("update profiles set phone = $2, phone_verified_at = now() where id = $1", [p.id, phone]);
    const { rows: [l] } = await db.query("select id from listings where advertiser_id = $1 and status = 'active' and is_sample order by id desc limit 1", [p.id]);
    // Anúncios de exemplo não geram avisos: este vira real durante o teste
    await db.query("update listings set is_sample = false where id = $1", [l.id]);
    return { ana: p.id as string, listing: l.id as string, oldPhone: p.phone as string | null, oldVerified: p.phone_verified_at as Date | null };
  });
  try {
    await signIn(page, "ana@exemplo.invalid", "/painel/cadastro");
    const section = page.getByRole("form", { name: "Avisos pelo WhatsApp" });
    await expect(section.getByTestId("whatsapp-alerts-status")).toHaveText("Desligados.");
    await section.getByRole("button", { name: "Ligar avisos pelo WhatsApp" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Avisos pelo WhatsApp ligados" })).toBeVisible();
    await expect(page.getByRole("form", { name: "Avisos pelo WhatsApp" }).getByTestId("whatsapp-alerts-status")).toContainText("Ligados para");
    const [consent] = await withDb(async (db) => (await db.query("select subject_phone_e164, text_snapshot from consents where profile_id = $1 and purpose = 'whatsapp_notifications' and revoked_at is null", [ana])).rows);
    expect(consent.subject_phone_e164).toBe(phone);
    expect(consent.text_snapshot).toContain("respondendo SAIR");

    // Comprador manda contato: a corretora recebe o aviso (simulado na versão de teste)
    const buyer = await (await browser.newContext()).newPage();
    await buyer.goto(`/imovel/imovel-${listing}`);
    await buyer.getByRole("button", { name: "Falar com o corretor" }).click();
    await buyer.getByLabel("Seu nome").fill("Comprador WhatsApp");
    await buyer.getByLabel("Celular com WhatsApp").fill(`11 9${rand(8)}`);
    await buyer.getByText("Autorizo o envio do meu nome").click();
    await buyer.getByRole("button", { name: "Receber código e enviar" }).click();
    await buyer.getByLabel("Código").fill(await buyer.getByTestId("dev-code").innerText());
    await buyer.getByRole("button", { name: "Confirmar e enviar" }).click();
    await expect(buyer.getByTestId("lead-done")).toContainText("Contato enviado");
    const [log] = await withDb(async (db) =>
      (await db.query("select template, recipient, delivery_status, payload->>'simulated' as simulated from notifications_log where profile_id = $1 and channel = 'whatsapp' order by sent_at desc limit 1", [ana])).rows,
    );
    expect(log).toEqual({ template: "novo_contato", recipient: phone, delivery_status: "accepted", simulated: "true" });

    // A corretora responde SAIR no WhatsApp: os avisos param
    const res = await request.post("/api/webhooks/whatsapp", webhook({ messages: [{ from: phone.slice(1), id: `wamid.in${rand(6)}`, timestamp: "1", type: "text", text: { body: "SAIR" } }] }));
    expect(res.status()).toBe(200);
    expect((await res.json()).optedOut).toBe(1);
    await page.reload();
    await expect(page.getByRole("form", { name: "Avisos pelo WhatsApp" }).getByTestId("whatsapp-alerts-status")).toHaveText("Desligados.");
  } finally {
    await withDb(async (db) => {
      await db.query("update listings set is_sample = true where id = $1", [listing]);
      await db.query("update profiles set phone = $2, phone_verified_at = $3 where id = $1", [ana, oldPhone, oldVerified]);
      await db.query("delete from consents where profile_id = $1 and purpose = 'whatsapp_notifications'", [ana]);
      await db.query("delete from leads where listing_id = $1 and buyer_name = 'Comprador WhatsApp'", [listing]);
    });
  }
});
