import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { Client } from "pg";
import { config } from "dotenv";

config({ path: ".env.local" });

const desktopOnly = () => test.skip(test.info().project.name !== "desktop", "fluxo com escrita só no desktop");
const rand = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join("");

/** CPF válido aleatório (prefixo opcional: "000" simula registro na consulta de antecedentes) */
function randomCpf(prefix = ""): string {
  let base = prefix + rand(9 - prefix.length);
  if (/^(\d)\1+$/.test(base)) base = base.slice(0, 8) + ((Number(base[8]) + 1) % 10);
  const digit = (s: string) => {
    const sum = [...s].reduce((acc, d, i) => acc + Number(d) * (s.length + 1 - i), 0);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  const d1 = digit(base);
  const d2 = digit(base + d1);
  return `${base}${d1}${d2}`;
}

/** PNG 1x1 para os envios de documento e selfie */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function withDb<T>(fn: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    return await fn(db);
  } finally {
    await db.end();
  }
}

/** Pessoa nova, com celular já confirmado (a confirmação por código tem teste próprio) */
async function newVisitor(): Promise<string> {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const email = `e2e-visita-${Date.now()}-${rand(5)}@exemplo.invalid`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: "senha-segura-123", email_confirm: true, user_metadata: { full_name: "Visitante Teste" } });
  if (error) throw error;
  await withDb((db) => db.query("update profiles set phone = $2, phone_verified_at = now() where id = $1", [data.user.id, `+55119${rand(8)}`]));
  return email;
}

async function signIn(page: Page, email: string, password: string, next: string) {
  await page.goto(`/entrar?voltar=${encodeURIComponent(next)}`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(new RegExp(next.split("?")[0]));
}

async function listingOf(broker: string): Promise<string> {
  return withDb(async (db) => {
    const { rows } = await db.query(
      "select l.id from listings l join auth.users u on u.id = l.advertiser_id where u.email = $1 and l.status = 'active' order by l.id limit 1",
      [`${broker}@exemplo.invalid`],
    );
    return rows[0].id as string;
  });
}

/** Sobrenome aleatório (só letras), para achar a pessoa nas filas da equipe */
const randomSurname = () => "Teste " + Array.from({ length: 8 }, () => "abcdefghijklmnopqrstuvwxyz"[Math.floor(Math.random() * 26)]).join("").replace(/^./, (c) => c.toUpperCase());

async function verifyIdentity(page: Page, cpf: string, name = `Visitante ${randomSurname()}`) {
  const form = page.getByRole("form", { name: "Confirmar identidade" });
  await form.getByLabel("Nome completo", { exact: true }).fill(name);
  await form.getByRole("textbox", { name: "CPF" }).fill(cpf);
  await form.getByLabel("Data de nascimento", { exact: true }).fill("1991-03-15");
  await page.getByTestId("upload-visitante-documento").setInputFiles({ name: "doc.png", mimeType: "image/png", buffer: PNG });
  await page.getByTestId("upload-visitante-selfie").setInputFiles({ name: "selfie.png", mimeType: "image/png", buffer: PNG });
  await expect(form.getByText("Arquivo enviado")).toHaveCount(2, { timeout: 15_000 });
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Enviar para conferência" }).click();
}

/** Depois de amanhã às 10h (horário de Brasília), no formato do campo */
function visitInput(): string {
  const d = new Date(Date.now() + 2 * 86400_000 - 3 * 3600_000);
  return `${d.toISOString().slice(0, 10)}T10:00`;
}

test("página do imóvel leva ao agendamento, que pede login", async ({ page }) => {
  const id = await listingOf("ana");
  await page.goto(`/visitas/agendar/${id}`);
  await expect(page).toHaveURL(/\/entrar\?voltar=/);
});

test("visitante confirma a identidade, passa pela conferência de antecedentes e pede a visita", async ({ page }) => {
  desktopOnly();
  const listing = await listingOf("bruno");
  await withDb((db) =>
    db.query(
      `insert into visit_settings (profile_id, require_background) select id, true from auth.users where email = 'bruno@exemplo.invalid'
       on conflict (profile_id) do update set require_background = true, accepts_visits = true`,
    ),
  );
  try {
    const email = await newVisitor();
    const cpf = randomCpf();
    await signIn(page, email, "senha-segura-123", `/visitas/agendar/${listing}`);
    await expect(page.getByText("Antecedentes conferidos (pedido pelo anunciante)")).toBeVisible();
    await page.getByRole("link", { name: "Confirmar minha identidade" }).click();
    await expect(page).toHaveURL(/\/conta\/verificacao\?voltar=/);
    await verifyIdentity(page, cpf);

    // Volta para o agendamento; agora falta a conferência de antecedentes
    await expect(page).toHaveURL(new RegExp(`/visitas/agendar/${listing}`));
    await page.getByRole("link", { name: "Fazer a conferência" }).click();
    const bg = page.getByRole("form", { name: "Conferir antecedentes" });
    await bg.getByLabel("Confirme seu CPF").fill(randomCpf());
    await bg.getByLabel("Nome completo da mãe").fill("Maria de Teste Silva");
    await bg.getByRole("checkbox").check();
    await bg.getByRole("button", { name: "Fazer a conferência" }).click();
    await expect(bg.getByRole("alert")).toContainText("não confere");
    await bg.getByLabel("Confirme seu CPF").fill(cpf);
    await bg.getByRole("checkbox").check();
    await bg.getByRole("button", { name: "Fazer a conferência" }).click();

    await expect(page).toHaveURL(new RegExp(`/visitas/agendar/${listing}`));
    await page.getByLabel("Dia e horário").fill(visitInput());
    await page.getByRole("button", { name: "Pedir visita" }).click();
    await expect(page).toHaveURL(/\/conta\/visitas\?pedido=1/);
    await expect(page.getByTestId("visit-status").first()).toHaveText("Aguardando o anunciante");
  } finally {
    await withDb((db) => db.query("delete from visit_settings where profile_id = (select id from auth.users where email = 'bruno@exemplo.invalid')"));
  }
});

test("registro na consulta vai para a equipe, que libera", async ({ page, browser }) => {
  desktopOnly();
  const email = await newVisitor();
  const cpf = randomCpf("000");
  const name = `Visitante ${randomSurname()}`;
  await signIn(page, email, "senha-segura-123", "/conta/verificacao");
  await verifyIdentity(page, cpf, name);
  await expect(page.getByTestId("identity-status")).toContainText("Identidade confirmada");
  const bg = page.getByRole("form", { name: "Conferir antecedentes" });
  await bg.getByLabel("Confirme seu CPF").fill(cpf);
  await bg.getByLabel("Nome completo da mãe").fill("Maria de Teste Silva");
  await bg.getByRole("checkbox").check();
  await bg.getByRole("button", { name: "Fazer a conferência" }).click();
  await expect(page.getByTestId("background-status")).toContainText("em análise");

  const adminPage = await (await browser.newContext()).newPage();
  await signIn(adminPage, "admin@exemplo.invalid", "exemplo123", "/admin/visitantes");
  const item = adminPage.getByTestId("background-item").filter({ hasText: name });
  await expect(item).toContainText("simulação");
  await item.getByRole("button", { name: "Liberar", exact: true }).click();
  await expect(item).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId("background-status")).toContainText("Antecedentes conferidos");
});

test("anunciante confirma, visitante avalia o corretor, corretor responde e a equipe modera", async ({ page, browser }) => {
  desktopOnly();
  const listing = await listingOf("carla");
  await withDb(async (db) => {
    const buyer = "(select id from auth.users where email = 'comprador@exemplo.invalid')";
    await db.query(`delete from visits where visitor_id = ${buyer} and advertiser_id = (select id from auth.users where email = 'carla@exemplo.invalid')`);
    await db.query(`delete from broker_reviews where reviewer_id = ${buyer} and broker_id = (select id from auth.users where email = 'carla@exemplo.invalid')`);
    await db.query("update listing_private set owner_name = null, owner_phone = null, owner_email = null where listing_id = $1", [listing]);
  });
  const ownerEmail = `e2e-proprietario-${rand(6)}@exemplo.invalid`;

  // Visitante pede
  await signIn(page, "comprador@exemplo.invalid", "exemplo123", `/visitas/agendar/${listing}`);
  await page.getByLabel("Dia e horário").fill(visitInput());
  await page.getByLabel(/Mensagem para o anunciante/).fill("Vou com minha família.");
  await page.getByRole("button", { name: "Pedir visita" }).click();
  await expect(page).toHaveURL(/\/conta\/visitas/);

  // Corretora aceita: antes informa o contato do proprietário
  const carla = await (await browser.newContext()).newPage();
  await signIn(carla, "carla@exemplo.invalid", "exemplo123", "/painel/visitas");
  const item = carla.getByTestId("visit-item").filter({ hasText: "Vou com minha família." }).first();
  await expect(item).toContainText("Identidade confirmada");
  await expect(item.getByRole("button", { name: "Aceitar e pedir ao proprietário" })).toBeDisabled();
  const ownerForm = item.getByRole("form", { name: /contato do proprietário/ });
  await ownerForm.getByLabel("Nome do proprietário").fill("Marta Souza");
  await ownerForm.getByLabel("Celular do proprietário").fill("(11) 98888-7777");
  await ownerForm.getByLabel("E-mail do proprietário").fill(ownerEmail);
  await ownerForm.getByRole("button", { name: "Salvar contato" }).click();
  await expect(carla.getByRole("status").filter({ hasText: "Contato do proprietário salvo" })).toBeVisible();
  await item.getByRole("button", { name: "Aceitar e pedir ao proprietário" }).click();
  await expect(item.getByTestId("visit-status")).toHaveText("Aguardando o proprietário");
  const whatsapp = item.getByRole("link", { name: "Enviar ao proprietário pelo WhatsApp" });
  const href = (await whatsapp.getAttribute("href"))!;
  expect(href).toContain("wa.me/5511988887777");
  const ownerUrl = /(https?:\/\/\S+\/visita\/proprietario\/[A-Za-z0-9_-]+)/.exec(new URL(href).searchParams.get("text")!)![1];

  // O proprietário recebeu o mesmo link por e-mail
  const sent = await withDb(async (db) => (await db.query("select count(*)::int as n from notifications_log where template = 'visit_owner_approval' and recipient = $1", [ownerEmail])).rows[0].n as number);
  expect(sent).toBe(1);
  await page.reload();
  await expect(page.getByTestId("visit-status").first()).toHaveText("Aguardando o proprietário");

  // Proprietário aprova pelo link, sem conta
  const owner = await (await browser.newContext()).newPage();
  await owner.goto(new URL(ownerUrl).pathname);
  await expect(owner.getByRole("heading", { name: "Pedido de visita ao seu imóvel" })).toBeVisible();
  await expect(owner.getByText("Comprador S.")).toBeVisible();
  await expect(owner.getByText(/Identidade confirmada/)).toBeVisible();
  await owner.getByRole("button", { name: "Aprovar visita" }).click();
  await expect(owner.getByRole("status").filter({ hasText: "Visita aprovada" })).toBeVisible();
  await expect(owner.getByTestId("owner-decided")).toHaveText("Você aprovou esta visita.");
  await carla.reload();
  await expect(carla.getByTestId("visit-item").filter({ hasText: "Vou com minha família." }).first().getByTestId("visit-status")).toHaveText("Confirmada");

  // O horário passa; o visitante vê o endereço e avalia
  await withDb((db) =>
    db.query(
      "update visits set scheduled_at = now() - interval '2 hours' where listing_id = $1 and visitor_id = (select id from auth.users where email = 'comprador@exemplo.invalid')",
      [listing],
    ),
  );
  await page.reload();
  await expect(page.getByText(/^Endereço:/).first()).toBeVisible();
  const reviewForm = page.getByRole("form", { name: /Avaliar Carla/ });
  await reviewForm.getByRole("radio", { name: /4 de 5/ }).check({ force: true });
  await reviewForm.getByLabel(/Comentário/).fill("Pontual e explicou tudo sobre o condomínio.");
  await reviewForm.getByRole("button", { name: "Publicar avaliação" }).click();
  await expect(reviewForm.getByRole("status")).toContainText("Avaliação publicada");

  // Corretora responde e denuncia
  await carla.goto("/painel/avaliacoes");
  const review = carla.getByTestId("broker-reviews").getByRole("listitem").filter({ hasText: "Pontual e explicou" });
  await review.getByLabel("Sua resposta pública").fill("Obrigada pela visita!");
  await review.getByRole("button", { name: "Responder" }).click();
  await expect(review.getByLabel("Sua resposta pública")).toHaveValue("Obrigada pela visita!");
  const slug = await withDb(async (db) => (await db.query("select slug from brokers where profile_id = (select id from auth.users where email = 'carla@exemplo.invalid')")).rows[0].slug as string);
  await page.goto(`/c/${slug}`);
  const publicReview = page.getByTestId("review-list").getByRole("listitem").filter({ hasText: "Pontual e explicou" });
  await expect(publicReview).toContainText("Obrigada pela visita!");
  await expect(publicReview).toContainText("Comprador S.");

  await review.getByText("Denunciar avaliação falsa ou ofensiva").click();
  await review.getByPlaceholder("Motivo").fill("Teste de moderação");
  await review.getByRole("button", { name: "Enviar" }).click();
  await expect(carla).toHaveURL(/denuncia=1/);

  const adminPage = await (await browser.newContext()).newPage();
  await signIn(adminPage, "admin@exemplo.invalid", "exemplo123", "/admin/avaliacoes");
  const reported = adminPage.getByTestId("review-report-item").filter({ hasText: "Pontual e explicou" });
  await reported.getByLabel("Motivo da remoção").fill("Teste de moderação");
  await reported.getByRole("button", { name: "Remover" }).click();
  await expect(reported).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("review-list").getByRole("listitem").filter({ hasText: "Pontual e explicou" })).toHaveCount(0);
});

test("corretor publica o contato e o visitante vê telefone, WhatsApp e e-mail", async ({ page, browser }) => {
  desktopOnly();
  const elisa = "(select id from auth.users where email = 'elisa@exemplo.invalid')";
  // Os corretores do seed são de exemplo (sem contato real): aqui a Elisa vira "real" durante o teste
  await withDb(async (db) => {
    await db.query(`update brokers set is_sample = false where profile_id = ${elisa}`);
    await db.query(`update profiles set phone = '+5511977776666', phone_verified_at = now() where id = ${elisa}`);
    await db.query(`delete from broker_contacts where profile_id = ${elisa}`);
  });
  try {
    const panel = await (await browser.newContext()).newPage();
    await signIn(panel, "elisa@exemplo.invalid", "exemplo123", "/painel/cadastro");
    const form = panel.getByRole("form", { name: "Contato público" });
    await form.getByLabel("E-mail profissional").fill("elisa@imobexemplo.com.br");
    await form.getByLabel("Telefone do escritório").fill("(11) 3456-7890");
    await form.getByLabel("Endereço do escritório").fill("Rua Cardoso de Almeida, 100 - Perdizes, São Paulo");
    await form.getByRole("button", { name: "Salvar contato" }).click();
    await expect(panel.getByRole("status").filter({ hasText: "Contato público salvo" })).toBeVisible();

    const listing = await listingOf("elisa");
    await page.goto(`/imovel/x-${listing}`);
    const card = page.getByTestId("broker-contact");
    await expect(card).toContainText("(11) 97•••-••••");
    await expect(card).toContainText("Rua Cardoso de Almeida, 100");
    await card.getByRole("button", { name: "Ver telefone" }).click();
    await expect(card.getByTestId("broker-phone")).toHaveText("(11) 97777-6666");
    const wa = await card.getByRole("link", { name: "WhatsApp" }).getAttribute("href");
    expect(wa).toContain("wa.me/5511977776666");
    expect(decodeURIComponent(wa!)).toContain(listing.slice(0, 8).toUpperCase());
    await expect(card.getByRole("link", { name: "elisa@imobexemplo.com.br" })).toHaveAttribute("href", "mailto:elisa@imobexemplo.com.br");
    await expect(card.getByRole("link", { name: "(11) 3456-7890" })).toBeVisible();

    // Na vitrine também
    const slug = await withDb(async (db) => (await db.query(`select slug from brokers where profile_id = ${elisa}`)).rows[0].slug as string);
    await page.goto(`/c/${slug}`);
    await page.getByTestId("broker-contact").getByRole("button", { name: "Ver telefone" }).click();
    await expect(page.getByTestId("broker-phone")).toHaveText("(11) 97777-6666");
  } finally {
    await withDb(async (db) => {
      await db.query(`update brokers set is_sample = true where profile_id = ${elisa}`);
      await db.query(`delete from broker_contacts where profile_id = ${elisa}`);
    });
  }
});
