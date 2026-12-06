import { expect, test, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";

/** Fluxos longos da Fase 2 rodam só no desktop (as outras specs já cobrem o celular) */
const desktopOnly = () => test.skip(test.info().project.name !== "desktop", "fluxo longo só no desktop");

const rand = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join("");
const phone = () => `(11) 9${rand(4)}-${rand(4)}`;

/** CPF válido aleatório */
function cpf(): string {
  const d = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  for (const len of [9, 10]) {
    const sum = d.slice(0, len).reduce((s, n, i) => s + n * (len + 1 - i), 0);
    const r = (sum * 10) % 11;
    d.push(r === 10 ? 0 : r);
  }
  return d.join("");
}

async function png(color: string, label: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="${color}"/><text x="40" y="320" font-size="80" fill="#fff">${label}</text></svg>`;
  return { name: `${label}.png`, mimeType: "image/png", buffer: await sharp(Buffer.from(svg)).png().toBuffer() };
}

async function signUp(page: Page, perfil: "corretor" | "proprietario", name: string) {
  await page.goto(`/cadastrar?perfil=${perfil}`);
  await page.getByLabel("Nome completo").fill(name);
  await page.getByLabel("E-mail").fill(`e2e-${Date.now()}-${rand(6)}@exemplo.invalid`);
  await page.getByLabel("Senha").fill("senha-segura-123");
  await page.getByRole("checkbox", { name: /Li e aceito/ }).check();
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page).toHaveURL(new RegExp(`/painel/cadastro\\?tipo=${perfil}`));
}

async function verifyPhone(page: Page) {
  await page.getByPlaceholder("(11) 98765-4321").fill(phone());
  await page.getByRole("button", { name: "Enviar código" }).click();
  const code = await page.getByTestId("dev-code").innerText();
  await page.getByPlaceholder("000000").fill(code);
  await page.getByRole("button", { name: "Confirmar" }).click();
  await expect(page.getByText("Celular confirmado")).toBeVisible();
}

async function asAdmin(browser: Browser) {
  const ctx = await browser.newContext({ locale: "pt-BR" });
  const page = await ctx.newPage();
  await page.goto("/entrar?voltar=/admin");
  await page.getByLabel("E-mail").fill("admin@exemplo.invalid");
  await page.getByLabel("Senha").fill("exemplo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Administração" })).toBeVisible();
  return { ctx, page };
}

test("corretor: cadastro com CRECI, aprovação, anúncio com IA, publicação, contato com código e estatísticas", async ({ page, browser }) => {
  desktopOnly();
  test.setTimeout(180_000);
  // 1. Cadastro do corretor
  await signUp(page, "corretor", "Corretora de Teste");
  await verifyPhone(page);
  const creci = `9${rand(5)}`;
  await page.getByLabel("Número do CRECI").fill(`${creci}-F`);
  await page.getByLabel("Cidade onde você atua").selectOption({ label: "São Paulo - SP" });
  await page.getByTestId("upload-creci").setInputFiles(await png("#335577", "creci"));
  await page.getByTestId("upload-selfie").setInputFiles(await png("#775533", "selfie"));
  await expect(page.getByText("Arquivo enviado")).toHaveCount(2);
  await page.getByText("Declaro que o CRECI informado é meu").click();
  await page.getByRole("button", { name: "Enviar para verificação" }).click();
  await expect(page).toHaveURL(/\/painel\?cadastro=enviado/);
  await expect(page.getByText("CRECI em análise")).toBeVisible();

  // 2. Admin confere e aprova
  const admin = await asAdmin(browser);
  await admin.page.goto("/admin/creci");
  const item = admin.page.getByTestId("creci-item").filter({ hasText: `CRECI ${creci}` });
  await expect(item.getByRole("img", { name: "Carteira do CRECI" })).toBeVisible();
  await expect(item.getByRole("link", { name: /Abrir consulta do CRECI-SP/ })).toHaveAttribute("href", /crecisp\.gov\.br/);
  await item.getByRole("button", { name: "Aprovar CRECI" }).click();
  await expect(item).toHaveCount(0);
  await admin.ctx.close();

  // Programa Fundador: os primeiros aprovados ganham o Destaque por 3 meses
  await page.goto("/painel/assinatura");
  await expect(page.getByTestId("current-plan")).toHaveText("Destaque");
  await expect(page.getByText(/Programa Fundador: grátis até/)).toBeVisible();

  // 3. Cadastro do imóvel em etapas
  await page.goto("/painel/imoveis/novo");
  await page.locator("#conteudo").getByText("Apartamento", { exact: true }).click();
  await page.getByRole("button", { name: "Começar" }).click();
  await expect(page).toHaveURL(/\/editar\/local/);
  await page.getByLabel("Bairro").selectOption({ label: "Pinheiros" });
  await page.getByLabel("Rua", { exact: true }).fill("Rua de Teste");
  await page.getByLabel("Número", { exact: true }).fill("100");
  await page.locator(".leaflet-container").click();
  await page.getByRole("button", { name: "Salvar e continuar" }).click();

  await expect(page).toHaveURL(/\/editar\/detalhes/);
  await page.getByLabel("Área útil (m²)").fill("78");
  await page.getByLabel("Quartos").fill("2");
  await page.getByLabel("Suítes").fill("1");
  await page.getByLabel("Banheiros").fill("2");
  await page.getByLabel("Vagas").fill("1");
  await page.getByText("Varanda", { exact: true }).click();
  await page.getByRole("button", { name: "Salvar e continuar" }).click();

  await expect(page).toHaveURL(/\/editar\/fotos/);
  await page.getByTestId("photo-input").setInputFiles([await png("#264653", "sala"), await png("#2a9d8f", "quarto"), await png("#e76f51", "cozinha")]);
  await expect(page.getByTestId("photo-grid").locator("li")).toHaveCount(3, { timeout: 20_000 });
  await expect(page.getByTestId("photo-grid").getByText("Capa")).toBeVisible();
  await page.getByRole("link", { name: "Continuar" }).click();

  await expect(page).toHaveURL(/\/editar\/preco/);
  await page.getByLabel("Preço de venda (R$)").fill("850.000");
  await page.getByLabel("Condomínio por mês (R$)").fill("900");
  await page.getByRole("button", { name: "Salvar e continuar" }).click();

  await expect(page).toHaveURL(/\/editar\/texto/);
  await page.getByLabel("Algo que deve aparecer?").fill("Reformado em 2024, sol da manhã.");
  await page.getByTestId("ai-suggest").click();
  await expect(page.getByLabel("Título")).toHaveValue(/Apartamento com 2 quartos à venda em Pinheiros/);
  await expect(page.getByLabel("Descrição")).toHaveValue(/Reformado em 2024/);
  await page.getByRole("button", { name: "Salvar e continuar" }).click();

  await expect(page).toHaveURL(/\/editar\/revisar/);
  await expect(page.getByText("Falta completar")).toHaveCount(0);
  await page.getByRole("button", { name: "Publicar anúncio" }).click();
  await expect(page.getByText("Anúncio publicado!")).toBeVisible();

  // 4. Aparece no painel e na página pública
  await page.goto("/painel/imoveis");
  const mine = page.getByTestId("my-listing").first();
  await expect(mine.getByText("No ar")).toBeVisible();
  const href = await mine.getByRole("link", { name: /Apartamento com 2 quartos/ }).getAttribute("href");
  expect(href).toMatch(/^\/imovel\//);

  // 5. Comprador manda contato com código
  const buyer = await browser.newContext({ locale: "pt-BR" });
  const bp = await buyer.newPage();
  await bp.goto(href!);
  await expect(bp.getByText("Corretor verificado").first()).toBeVisible();
  await bp.getByRole("button", { name: "Falar com o corretor" }).click();
  await bp.getByLabel("Seu nome").fill("Comprador Teste");
  await bp.getByLabel("Celular com WhatsApp").fill(phone());
  await bp.getByText("Autorizo o envio do meu nome").click();
  await bp.getByRole("button", { name: "Receber código e enviar" }).click();
  const code = await bp.getByTestId("dev-code").innerText();
  await bp.getByLabel("Código").fill(code);
  await bp.getByRole("button", { name: "Confirmar e enviar" }).click();
  await expect(bp.getByTestId("lead-done")).toContainText("Contato enviado");
  await expect(bp.getByRole("link", { name: "Conversar no WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/55/);
  await buyer.close();

  // 6. Corretor vê o contato e as estatísticas
  await page.goto("/painel/leads");
  await expect(page.getByTestId("lead-item").filter({ hasText: "Comprador Teste" })).toBeVisible();
  await page.goto("/painel/estatisticas");
  await expect(page.getByRole("figure").filter({ hasText: "Contatos verificados por dia" })).toContainText("Total no período: 1");
});

test("proprietário: cadastro com CPF, anúncio vai para revisão e admin aprova", async ({ page, browser }) => {
  desktopOnly();
  test.setTimeout(180_000);
  await signUp(page, "proprietario", "Proprietária de Teste");
  await expect(page.getByRole("button", { name: "Confirme o celular acima para continuar" })).toBeDisabled();
  await verifyPhone(page);
  await page.getByLabel("CPF").fill("111.111.111-11");
  await page.getByLabel("Cidade do imóvel").selectOption({ label: "São Paulo - SP" });
  await page.getByText("Declaro que sou proprietário").click();
  await page.getByRole("button", { name: "Concluir cadastro" }).click();
  await expect(page.getByText("CPF inválido. Confira os números.")).toBeVisible();
  const ownerCpf = cpf();
  await page.getByLabel("CPF").fill(ownerCpf);
  await page.getByText("Declaro que sou proprietário").check();
  await page.getByRole("button", { name: "Concluir cadastro" }).click();

  // Assinatura do plano Proprietário (pagamento simulado nos testes)
  await expect(page).toHaveURL(/\/assinar\/proprietario/);
  await page.getByLabel("CPF").fill(cpf());
  await page.getByRole("button", { name: "Ir para o pagamento" }).click();
  await expect(page.getByText("Use o mesmo CPF informado no cadastro de proprietário.")).toBeVisible();
  await page.getByLabel("CPF").fill(ownerCpf);
  await page.getByRole("button", { name: "Ir para o pagamento" }).click();
  await expect(page).toHaveURL(/\/assinar\/simulado\//);
  await page.getByRole("button", { name: "Pagar (simulação)" }).click();
  await expect(page).toHaveURL(/\/painel\/assinatura\?checkout=pago/);
  await expect(page.getByTestId("current-plan")).toHaveText("Proprietário");

  // Anúncio mínimo direto pelas etapas
  await page.goto("/painel/imoveis/novo");
  await page.locator("#conteudo").getByText("Alugar", { exact: true }).click();
  await page.locator("#conteudo").getByText("Casa", { exact: true }).click();
  await page.getByRole("button", { name: "Começar" }).click();
  await page.getByLabel("Bairro").selectOption({ label: "Butantã" });
  await page.locator(".leaflet-container").click();
  await page.getByRole("button", { name: "Salvar e continuar" }).click();
  await page.getByLabel("Área útil (m²)").fill("120");
  await page.getByLabel("Quartos").fill("3");
  await page.getByRole("button", { name: "Salvar e continuar" }).click();
  await page.getByTestId("photo-input").setInputFiles([await png("#1d3557", "a"), await png("#457b9d", "b"), await png("#a8dadc", "c")]);
  await expect(page.getByTestId("photo-grid").locator("li")).toHaveCount(3, { timeout: 20_000 });
  await page.getByRole("link", { name: "Continuar" }).click();
  await page.getByLabel("Aluguel mensal (R$)").fill("4.500");
  await page.getByRole("button", { name: "Salvar e continuar" }).click();
  // Título único por rodada (rodadas anteriores podem ter deixado anúncios na fila)
  const title = `Casa com 3 quartos para alugar no Butantã ${Array.from({ length: 6 }, () => "abcdefghjkmnpqrstuvwxyz"[Math.floor(Math.random() * 23)]).join("")}`;
  await page.getByLabel("Título").fill(title);
  await page.getByLabel("Descrição").fill("Casa térrea com 3 quartos, quintal e garagem. Rua tranquila, perto de comércio e de pontos de ônibus. Ligue: 11 98888-7777");
  await page.getByRole("button", { name: "Salvar e continuar" }).click();
  await expect(page.getByText(/Tire telefone, e-mail e links/)).toBeVisible();
  await page.getByLabel("Descrição").fill("Casa térrea com 3 quartos, quintal e garagem. Rua tranquila, perto de comércio e de pontos de ônibus.");
  await page.getByRole("button", { name: "Salvar e continuar" }).click();
  await page.getByRole("button", { name: "Enviar para revisão" }).click();
  // A mensagem do botão pode ser trocada logo pelo aviso fixo da página, depois da atualização
  await expect(page.getByText(/Anúncio enviado para revisão|Em revisão\. Avisaremos por e-mail/).first()).toBeVisible();

  const admin = await asAdmin(browser);
  await admin.page.goto("/admin/anuncios");
  const item = admin.page.getByTestId("moderation-item").filter({ hasText: title });
  await item.getByRole("button", { name: "Aprovar e publicar" }).click();
  await expect(item).toHaveCount(0);
  await admin.ctx.close();

  await page.goto("/painel/imoveis");
  await expect(page.getByTestId("my-listing").first().getByText("No ar")).toBeVisible();
});

test("painel e administração exigem login e perfil", async ({ page }) => {
  await page.goto("/painel/imoveis");
  await expect(page).toHaveURL(/\/entrar\?voltar=%2Fpainel%2Fimoveis/);
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("comprador@exemplo.invalid");
  await page.getByLabel("Senha").fill("exemplo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/conta/);
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(404);
  await page.goto("/painel");
  await expect(page).toHaveURL(/\/painel\/cadastro/);
});
