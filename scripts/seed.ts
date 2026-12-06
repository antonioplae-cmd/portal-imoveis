/**
 * Dados de EXEMPLO para desenvolvimento.
 *
 *   npm run seed         apaga os exemplos anteriores e cria tudo de novo
 *   npm run seed:clear   só apaga os exemplos
 *
 * Tudo que é criado aqui é marcado: is_sample = true, títulos com "[EXEMPLO]",
 * e-mails em @exemplo.invalid, slugs "exemplo-*" e fotos ilustrativas geradas.
 * Nunca rode em produção.
 */
import { config } from "dotenv";
import { pgClient } from "./db-connection";
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderWebp, TEMPLATES, type Template } from "./sample-images";

config({ path: ".env.local" });

const DATABASE_URL = need("DATABASE_URL", "POSTGRES_URL", "POSTGRES_URL_NON_POOLING");
const SUPABASE_URL = need("NEXT_PUBLIC_SUPABASE_URL");
const SECRET_KEY = need("SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY");
const SAMPLE_DOMAIN = "exemplo.invalid";
const PASSWORD = "exemplo123";

function need(...names: string[]): string {
  for (const name of names) {
    const v = process.env[name];
    if (v) return v;
  }
  throw new Error(`Variável ${names[0]} não definida (.env.local)`);
}

if (/supabase\.co/.test(SUPABASE_URL) && process.env.SEED_ALLOW_REMOTE !== "1") {
  throw new Error("Seed bloqueado contra um projeto remoto. Use SEED_ALLOW_REMOTE=1 só em um projeto de desenvolvimento.");
}

// ---------------------------------------------------------------------
// Aleatoriedade reprodutível
// ---------------------------------------------------------------------
let seedState = 20261205;
function rand(): number {
  seedState |= 0;
  seedState = (seedState + 0x6d2b79f5) | 0;
  let t = Math.imul(seedState ^ (seedState >>> 15), 1 | seedState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (a: number, b: number) => a + rand() * (b - a);
const int = (a: number, b: number) => Math.floor(between(a, b + 1));
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];
function weighted<T>(items: [T, number][]): T {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [v, w] of items) {
    if ((r -= w) <= 0) return v;
  }
  return items[items.length - 1][0];
}
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000);

// ---------------------------------------------------------------------
// Parâmetros do mercado fictício (R$/m² de venda; aluguel ≈ 0,45% ao mês)
// ---------------------------------------------------------------------
const SALE_M2: Record<string, number> = {
  pinheiros: 15000, "vila-madalena": 14000, "vila-mariana": 12500, moema: 14500, "itaim-bibi": 17000,
  perdizes: 12000, santana: 9500, tatuape: 9000, mooca: 8500, brooklin: 13000, butanta: 9000,
  "bela-vista": 11000, lapa: 9500, saude: 10000,
  cambui: 9000, centro: 6000, taquaral: 8000, "barao-geraldo": 7000,
};
const TYPE_FACTOR: Record<string, number> = {
  apartment: 1, house: 0.9, condo_house: 1.05, studio: 1.15, penthouse: 1.25, commercial: 0.9, land: 0.45, farm: 0.3,
};
const TYPE_LABEL: Record<string, string> = {
  apartment: "Apartamento", house: "Casa", condo_house: "Casa em condomínio", studio: "Studio",
  penthouse: "Cobertura", commercial: "Sala comercial", land: "Terreno", farm: "Chácara",
};
const AMENITIES = [
  "Varanda", "Varanda gourmet", "Piscina", "Academia", "Churrasqueira", "Salão de festas", "Portaria 24h",
  "Elevador", "Playground", "Pet friendly", "Ar-condicionado", "Armários planejados", "Lavanderia", "Bicicletário",
  "Quintal", "Jardim", "Mobiliado", "Próximo ao metrô",
];
const STREETS = ["Rua das Acácias", "Rua dos Ipês", "Rua Fictícia", "Avenida Exemplo", "Rua das Palmeiras", "Alameda dos Jacarandás", "Rua do Teste"];

// ---------------------------------------------------------------------
// Anunciantes de exemplo
// ---------------------------------------------------------------------
type AdvertiserSeed = {
  key: string;
  kind: "broker" | "owner";
  name: string;
  city: "sao-paulo" | "campinas";
  plan: string;
  creciStatus?: "approved" | "pending";
  agency?: boolean;
  bio?: string;
};

const ADVERTISERS: AdvertiserSeed[] = [
  { key: "ana", kind: "broker", name: "Ana Ribeiro", city: "sao-paulo", plan: "topo", bio: "Especialista em apartamentos na Zona Oeste." },
  { key: "bruno", kind: "broker", name: "Bruno Matsuda", city: "sao-paulo", plan: "destaque", bio: "Atendo Vila Mariana, Moema e Saúde." },
  { key: "carla", kind: "broker", name: "Carla Nogueira", city: "sao-paulo", plan: "destaque", bio: "Imóveis de alto padrão no Itaim e no Brooklin." },
  { key: "diego", kind: "broker", name: "Diego Albuquerque", city: "sao-paulo", plan: "essencial", bio: "Zona Leste: Tatuapé e Mooca." },
  { key: "elisa", kind: "broker", name: "Elisa Fontes", city: "sao-paulo", plan: "essencial", bio: "Locação residencial em Perdizes e Lapa." },
  { key: "fabio", kind: "broker", name: "Fábio Teixeira", city: "sao-paulo", plan: "essencial", bio: "Zona Norte, com foco em Santana." },
  { key: "gabriela", kind: "broker", name: "Gabriela Prado", city: "sao-paulo", plan: "gratis", bio: "Primeiro imóvel e financiamento." },
  { key: "henrique", kind: "broker", name: "Henrique Duarte", city: "sao-paulo", plan: "gratis", bio: "Butantã e região." },
  { key: "isabela", kind: "broker", name: "Isabela Moraes", city: "sao-paulo", plan: "gratis", bio: "Studios e imóveis compactos." },
  { key: "joao", kind: "broker", name: "João Pedro Lima", city: "sao-paulo", plan: "gratis", creciStatus: "pending", bio: "CRECI em análise." },
  { key: "karina", kind: "broker", name: "Karina Azevedo", city: "sao-paulo", plan: "imobiliaria", agency: true, bio: "Imobiliária Exemplo Paulista." },
  { key: "leonardo", kind: "broker", name: "Leonardo Castro", city: "sao-paulo", plan: "imobiliaria", agency: true, bio: "Imobiliária Exemplo Paulista." },
  { key: "marina", kind: "broker", name: "Marina Siqueira", city: "sao-paulo", plan: "imobiliaria", agency: true, bio: "Imobiliária Exemplo Paulista." },
  { key: "nelson", kind: "broker", name: "Nelson Vieira", city: "campinas", plan: "destaque", bio: "Cambuí e Taquaral." },
  { key: "olivia", kind: "broker", name: "Olívia Campos", city: "campinas", plan: "gratis", bio: "Barão Geraldo e Centro." },
  { key: "paulo", kind: "owner", name: "Paulo (proprietário)", city: "sao-paulo", plan: "proprietario" },
  { key: "renata", kind: "owner", name: "Renata (proprietária)", city: "sao-paulo", plan: "proprietario" },
  { key: "sergio", kind: "owner", name: "Sérgio (proprietário)", city: "campinas", plan: "proprietario" },
];

const PLAN_LIMITS: Record<string, number> = { gratis: 5, essencial: 30, destaque: 100, topo: 999, imobiliaria: 999, proprietario: 1 };
const PLAN_BOOST_BAND: Record<string, string> = { gratis: "none", essencial: "home", destaque: "destaque", topo: "topo", imobiliaria: "topo", proprietario: "none" };
const PLAN_WEEKLY_BOOSTS: Record<string, number> = { gratis: 0, essencial: 2, destaque: 10, topo: 30, imobiliaria: 50, proprietario: 0 };

function slugify(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// ---------------------------------------------------------------------
// Execução
// ---------------------------------------------------------------------
const db = pgClient(DATABASE_URL);
const supabase = createClient(SUPABASE_URL, SECRET_KEY, { auth: { persistSession: false } });

async function clear() {
  console.log("Apagando dados de exemplo anteriores…");
  await db.query("delete from public.listings where is_sample");
  await db.query("delete from public.agencies where slug like 'exemplo-%'");
  const { data } = await supabase.auth.admin.listUsers({ perPage: 1000 });
  for (const u of data?.users ?? []) {
    if (u.email?.endsWith(`@${SAMPLE_DOMAIN}`)) await supabase.auth.admin.deleteUser(u.id);
  }
  const { data: files } = await supabase.storage.from("listing-media").list("sample", { limit: 1000 });
  if (files?.length) await supabase.storage.from("listing-media").remove(files.map((f) => `sample/${f.name}`));
}

async function createUser(email: string, fullName: string, role: string): Promise<string> {
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName, role },
  });
  if (error || !data.user) throw new Error(`Falha ao criar ${email}: ${error?.message}`);
  return data.user.id;
}

async function uploadImages(): Promise<Record<Template, string[]>> {
  console.log("Gerando e enviando fotos ilustrativas…");
  const out = {} as Record<Template, string[]>;
  for (const t of TEMPLATES) {
    out[t] = [];
    for (let p = 0; p < 6; p++) {
      const path = `sample/${t}-${p}.webp`;
      const { error } = await supabase.storage
        .from("listing-media")
        .upload(path, await renderWebp(t, p), { contentType: "image/webp", upsert: true });
      if (error) throw new Error(`Upload ${path}: ${error.message}`);
      out[t].push(path);
    }
  }
  return out;
}

type Hood = { id: string; slug: string; name: string; city_id: string; city_slug: string; lat: number; lng: number };

/** Desloca um ponto em metros (aprox.) */
function offset(lat: number, lng: number, meters: number, angle: number): [number, number] {
  const dLat = (meters * Math.cos(angle)) / 111_320;
  const dLng = (meters * Math.sin(angle)) / (111_320 * Math.cos((lat * Math.PI) / 180));
  return [lat + dLat, lng + dLng];
}

type ListingPlan = { hood: Hood; purpose: "sale" | "rent"; type: string; bedrooms?: number };

function planListings(hoods: Hood[]): ListingPlan[] {
  const sp = hoods.filter((h) => h.city_slug === "sao-paulo");
  const cps = hoods.filter((h) => h.city_slug === "campinas");
  const by = (slug: string) => hoods.find((h) => h.slug === slug)!;
  const plans: ListingPlan[] = [];

  // Grupos de comparáveis para o selo de preço aparecer (≥ 5 parecidos no bairro)
  for (const slug of ["pinheiros", "vila-mariana", "moema", "perdizes", "tatuape", "santana"]) {
    for (let i = 0; i < 7; i++) plans.push({ hood: by(slug), purpose: "sale", type: "apartment", bedrooms: 2 });
    for (let i = 0; i < 6; i++) plans.push({ hood: by(slug), purpose: "sale", type: "apartment", bedrooms: 3 });
  }
  for (const slug of ["pinheiros", "vila-mariana", "bela-vista"]) {
    for (let i = 0; i < 6; i++) plans.push({ hood: by(slug), purpose: "rent", type: "apartment", bedrooms: 2 });
  }
  for (let i = 0; i < 6; i++) plans.push({ hood: by("cambui"), purpose: "sale", type: "apartment", bedrooms: 2 });

  // O restante, variado
  const types: [string, number][] = [
    ["apartment", 50], ["house", 12], ["condo_house", 6], ["studio", 12], ["penthouse", 5], ["commercial", 9], ["land", 6],
  ];
  while (plans.filter((p) => p.hood.city_slug === "sao-paulo").length < 170) {
    plans.push({ hood: pick(sp), purpose: rand() < 0.68 ? "sale" : "rent", type: weighted(types) });
  }
  while (plans.filter((p) => p.hood.city_slug === "campinas").length < 30) {
    plans.push({ hood: pick(cps), purpose: rand() < 0.7 ? "sale" : "rent", type: weighted(types) });
  }
  return shuffle(plans);
}

function bedroomsFor(type: string): number {
  switch (type) {
    case "studio": return weighted([[0, 3], [1, 7]]);
    case "commercial": case "land": case "farm": return 0;
    case "penthouse": return int(3, 4);
    case "house": case "condo_house": return int(2, 4);
    default: return weighted([[1, 2], [2, 5], [3, 4], [4, 1]]);
  }
}

function areaFor(type: string, bedrooms: number): number {
  switch (type) {
    case "studio": return Math.round(between(24, 42));
    case "commercial": return Math.round(between(30, 180));
    case "land": return Math.round(between(200, 600));
    case "penthouse": return Math.round(between(140, 320));
    case "house": case "condo_house": return Math.round(between(90, 140) + bedrooms * 30);
    default: return Math.round(between(28, 40) + bedrooms * between(18, 26));
  }
}

function photosFor(type: string, images: Record<Template, string[]>): string[] {
  const exterior: Template = type === "house" || type === "condo_house" || type === "land" ? "house" : "facade";
  const pool: string[] = [pick(images[exterior])];
  if (type === "land") return [pick(images.house), pick(images.facade)];
  if (type === "commercial") return [pick(images.facade), pick(images.living), pick(images.kitchen)];
  const count = int(4, 9);
  const interiors: Template[] = ["living", "bedroom", "kitchen"];
  while (pool.length < count) pool.push(pick(images[pick(interiors)]));
  // capa: sala na maioria dos apartamentos
  if (type !== "house" && type !== "condo_house" && rand() < 0.7) {
    const i = pool.findIndex((p) => p.includes("living"));
    if (i > 0) [pool[0], pool[i]] = [pool[i], pool[0]];
  }
  return [...new Set(pool)];
}

function titleFor(type: string, bedrooms: number, amenities: string[], hood: string, purpose: string): string {
  const base = TYPE_LABEL[type];
  const rooms = bedrooms > 0 ? ` de ${bedrooms} ${bedrooms === 1 ? "quarto" : "quartos"}` : "";
  const extra = amenities.length ? ` com ${amenities[0].toLowerCase()}` : "";
  const verb = purpose === "rent" ? " para alugar" : "";
  return `[EXEMPLO] ${base}${rooms}${extra}${verb} em ${hood}`.slice(0, 120);
}

function descriptionFor(type: string, bedrooms: number, area: number, amenities: string[], hood: string): string {
  const parts = [
    `${TYPE_LABEL[type]} de ${area} m²${bedrooms ? ` com ${bedrooms} ${bedrooms === 1 ? "quarto" : "quartos"}` : ""} em ${hood}.`,
    amenities.length ? `Destaques: ${amenities.join(", ").toLowerCase()}.` : "",
    "Região com comércio, serviços e transporte por perto.",
    "Este é um anúncio de EXEMPLO, criado só para o desenvolvimento do site. Os dados, as fotos e o anunciante são fictícios.",
  ];
  return parts.filter(Boolean).join("\n\n");
}

async function main() {
  await db.connect();
  await clear();
  if (process.argv.includes("--clear")) {
    console.log("Exemplos apagados.");
    await db.end();
    return;
  }

  const images = await uploadImages();

  const { rows: hoods } = await db.query<Hood>(`
    select n.id, n.slug, n.name, n.city_id, c.slug as city_slug,
           extensions.st_y(n.center) as lat, extensions.st_x(n.center) as lng
    from public.neighborhoods n join public.cities c on c.id = n.city_id`);
  const cityId = Object.fromEntries((await db.query("select slug, id from public.cities")).rows.map((r) => [r.slug, r.id]));

  // Usuários de apoio
  console.log("Criando usuários de exemplo…");
  const adminId = await createUser(`admin@${SAMPLE_DOMAIN}`, "Admin Exemplo", "buyer");
  await db.query("update public.profiles set role = 'admin' where id = $1", [adminId]);
  const buyerId = await createUser(`comprador@${SAMPLE_DOMAIN}`, "Comprador Exemplo", "buyer");
  // Identidade de visitante já confirmada (dados fictícios), para testar o agendamento de visitas.
  // Avaliações de corretor não são criadas: nota só existe a partir de visitas reais.
  await db.query(
    `insert into public.visitor_verifications (profile_id, full_name, cpf_hash, birth_date, document_path, selfie_path, status, source, reviewed_at, is_sample)
     values ($1, 'Comprador Exemplo da Silva', $2, '1990-05-20', $3, $4, 'approved', 'sample', now(), true)`,
    [buyerId, `sample-${buyerId}`, `${buyerId}/exemplo-documento.jpg`, `${buyerId}/exemplo-selfie.jpg`],
  );
  const investorId = await createUser(`investidor@${SAMPLE_DOMAIN}`, "Investidor Exemplo", "investor");
  await db.query(
    `insert into public.subscriptions (profile_id, plan_id, audience, status, provider, current_period_end)
     values ($1, 'investidor', 'investor', 'active', 'sample', null)`,
    [investorId],
  );
  await db.query(
    "insert into public.investor_alerts (profile_id, city_id, purpose, min_discount_pct) values ($1, $2, 'sale', 15)",
    [investorId, cityId["sao-paulo"]],
  );

  // Anunciantes
  const ids: Record<string, string> = {};
  let agencyId: string | null = null;
  let creciN = 1000;
  for (const a of ADVERTISERS) {
    const email = `${a.key}@${SAMPLE_DOMAIN}`;
    const id = await createUser(email, a.name, a.kind === "broker" ? "broker" : "owner");
    ids[a.key] = id;
    await db.query("update public.profiles set city_id = $2, phone = $3 where id = $1", [
      id, cityId[a.city], `+5511900000${String(creciN).slice(-3)}`,
    ]);

    if (a.agency && !agencyId) {
      const { rows } = await db.query(
        `insert into public.agencies (name, slug, creci_juridico, owner_profile_id) values ($1, $2, $3, $4) returning id`,
        ["Imobiliária Exemplo Paulista", "exemplo-imobiliaria-paulista", "EX-J-0001", id],
      );
      agencyId = rows[0].id;
      await db.query("update public.profiles set role = 'agency_admin' where id = $1", [id]);
    }

    if (a.kind === "broker") {
      const status = a.creciStatus ?? "approved";
      await db.query(
        `insert into public.brokers (profile_id, display_name, slug, bio, creci, creci_uf, creci_status, creci_reviewed_at,
                                     agency_id, city_id, is_sample)
         values ($1, $2, $3, $4, $5, 'SP', $6, $7, $8, $9, true)`,
        [id, `${a.name} (exemplo)`, `exemplo-${slugify(a.name)}`, a.bio ?? null, `EX-${creciN++}-F`, status,
         status === "approved" ? daysAgo(int(10, 90)) : null, a.agency ? agencyId : null, cityId[a.city]],
      );
    } else {
      creciN++;
      await db.query(
        `insert into public.owners (profile_id, display_name, ownership_declared_at, is_sample) values ($1, $2, now(), true)`,
        [id, a.name.split(" ")[0]],
      );
    }

    // Assinatura (a da imobiliária fica na conta da agência, uma só)
    if (a.plan === "imobiliaria") {
      if (a.key === "karina") {
        await db.query(
          `insert into public.subscriptions (agency_id, plan_id, audience, status, provider, current_period_end)
           values ($1, 'imobiliaria', 'broker', 'active', 'sample', null)`,
          [agencyId],
        );
      }
    } else {
      await db.query(
        `insert into public.subscriptions (profile_id, plan_id, audience, status, provider, current_period_end)
         values ($1, $2, $3, 'active', 'sample', null)`,
        [id, a.plan, a.kind === "owner" ? "owner" : "broker"],
      );
    }
  }

  // Distribuição dos imóveis respeitando o limite de cada plano
  const used: Record<string, number> = {};
  const boostsUsed: Record<string, number> = {};
  function advertiserFor(city: string): AdvertiserSeed {
    const eligible = ADVERTISERS.filter(
      (a) => a.city === city && a.creciStatus !== "pending" && (used[a.key] ?? 0) < PLAN_LIMITS[a.plan],
    );
    // proprietários primeiro (1 imóvel cada), depois corretores com peso pelo tamanho do plano
    const owner = eligible.find((a) => a.kind === "owner");
    if (owner) return owner;
    const weights: Record<string, number> = { gratis: 1, essencial: 3, destaque: 5, topo: 7, imobiliaria: 4 };
    return weighted(eligible.map((a) => [a, weights[a.plan] ?? 1] as [AdvertiserSeed, number]));
  }

  console.log("Criando 200 imóveis de exemplo…");
  const plans = planListings(hoods);
  let created = 0;
  for (const p of plans) {
    const adv = advertiserFor(p.hood.city_slug);
    used[adv.key] = (used[adv.key] ?? 0) + 1;

    const bedrooms = p.bedrooms ?? bedroomsFor(p.type);
    const area = areaFor(p.type, bedrooms);
    const factor = between(0.72, 1.3); // gera imóveis abaixo, na e acima da média
    const saleM2 = SALE_M2[p.hood.slug] * TYPE_FACTOR[p.type] * factor;
    const price =
      p.purpose === "sale"
        ? Math.round((saleM2 * area) / 1000) * 1000
        : Math.max(900, Math.round((saleM2 * area * 0.0045) / 50) * 50);
    const condo = ["apartment", "studio", "penthouse", "condo_house", "commercial"].includes(p.type)
      ? Math.round(between(4, 12) * area / 10) * 10 : null;
    const iptu = Math.round(between(0.8, 2.2) * area / 10) * 10;
    const amenities = p.type === "land" ? [] : shuffle(AMENITIES).slice(0, int(1, 5));
    const parking = ["land", "studio"].includes(p.type) ? int(0, 1) : Math.max(0, Math.min(4, bedrooms - 1 + int(0, 1)));
    const bathrooms = p.type === "land" ? 0 : Math.max(1, bedrooms - int(0, 1));
    const suites = bedrooms >= 2 ? int(0, Math.min(2, bedrooms - 1)) : 0;

    const [lat, lng] = offset(p.hood.lat, p.hood.lng, between(50, 750), between(0, Math.PI * 2));
    const showExact = rand() < 0.3;
    const [plat, plng] = showExact ? [lat, lng] : offset(lat, lng, between(150, 300), between(0, Math.PI * 2));

    const status = weighted<[string, string | null]>([[["active", null], 92], [["paused", "manual"], 4], [["draft", null], 4]]);
    const publishedDaysAgo = int(1, 60);
    const confirmedDaysAgo = Math.min(publishedDaysAgo, int(0, 29));

    // Destaque ativo para parte dos anúncios dos planos pagos
    const band = PLAN_BOOST_BAND[adv.plan];
    // Volume realista: só parte da cota semanal está em uso
    const SAMPLE_BOOST_CAP: Record<string, number> = { essencial: 2, destaque: 5, topo: 6, imobiliaria: 3 };
    const cap = Math.min(PLAN_WEEKLY_BOOSTS[adv.plan], SAMPLE_BOOST_CAP[adv.plan] ?? 0);
    const canBoost = status[0] === "active" && band !== "none" && (boostsUsed[adv.key] ?? 0) < cap;
    const boosted = canBoost && rand() < 0.5;
    if (boosted) boostsUsed[adv.key] = (boostsUsed[adv.key] ?? 0) + 1;
    const boostUntil = boosted ? new Date(Date.now() + between(1, 7) * 86400_000) : null;

    const { rows } = await db.query(
      `insert into public.listings (
         advertiser_id, advertiser_kind, agency_id, purpose, property_type, price_cents, condo_fee_cents, iptu_cents,
         area_m2, bedrooms, suites, bathrooms, parking_spots, amenities, city_id, neighborhood_id, geom_public,
         show_exact_address, title, description, status, paused_reason, published_at, confirmed_at, expires_at,
         boost_band, boost_until, is_sample)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,
               extensions.st_setsrid(extensions.st_makepoint($17, $18), 4326),
               $19,$20,$21,$22,$23,$24,$25,$26,$27,$28,true)
       returning id`,
      [
        ids[adv.key], adv.kind, adv.agency ? agencyId : null, p.purpose, p.type, price * 100,
        condo ? condo * 100 : null, iptu * 100, area, bedrooms, suites, bathrooms, parking, amenities,
        p.hood.city_id, p.hood.id, plng, plat, showExact,
        titleFor(p.type, bedrooms, amenities, p.hood.name, p.purpose),
        descriptionFor(p.type, bedrooms, area, amenities, p.hood.name),
        status[0], status[1],
        status[0] === "draft" ? null : daysAgo(publishedDaysAgo),
        status[0] === "draft" ? null : daysAgo(confirmedDaysAgo),
        status[0] === "draft" ? null : new Date(daysAgo(confirmedDaysAgo).getTime() + 30 * 86400_000),
        boosted ? band : "none", boostUntil,
      ],
    );
    const listingId = rows[0].id as string;

    await db.query(
      `insert into public.listing_private (listing_id, cep, street, number, address_normalized, geom_exact)
       values ($1, $2, $3, $4, $5, extensions.st_setsrid(extensions.st_makepoint($6, $7), 4326))`,
      [listingId, `0${int(1000, 9999)}-000`, pick(STREETS), String(int(10, 2500)), null, lng, lat],
    );

    const photos = photosFor(p.type, images);
    for (let i = 0; i < photos.length; i++) {
      await db.query(
        `insert into public.listing_media (listing_id, kind, storage_path, position, width, height, alt_text)
         values ($1, 'photo', $2, $3, 1200, 800, $4)`,
        [listingId, photos[i], i, `Imagem ilustrativa de exemplo ${i + 1} do anúncio: ${TYPE_LABEL[p.type].toLowerCase()} em ${p.hood.name}`],
      );
    }

    if (boosted && boostUntil) {
      const monday = new Date();
      monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
      await db.query(
        `insert into public.boosts (listing_id, advertiser_id, band, week_start, starts_at, ends_at)
         values ($1, $2, $3, $4, $5, $6)`,
        [listingId, ids[adv.key], band, monday.toISOString().slice(0, 10), new Date(boostUntil.getTime() - 7 * 86400_000), boostUntil],
      );
    }
    created++;
  }

  await seedPhase5();

  const summary = await db.query(`
    select c.name as cidade, l.status, count(*)::int as total,
           count(*) filter (where l.boost_until > now() and l.boost_band <> 'none')::int as com_destaque
    from public.listings l join public.cities c on c.id = l.city_id
    where l.is_sample group by 1, 2 order by 1, 2`);
  console.table(summary.rows);
  console.log(`\n${created} imóveis de exemplo criados.`);
  console.log(`Logins de exemplo (senha "${PASSWORD}"): admin@${SAMPLE_DOMAIN}, comprador@${SAMPLE_DOMAIN}, ana@${SAMPLE_DOMAIN} (corretora Topo), paulo@${SAMPLE_DOMAIN} (proprietário), investidor@${SAMPLE_DOMAIN} (plano Investidor)`);
  await db.end();
}

/**
 * Fase 5: vídeos ilustrativos no feed, contatos de exemplo nos últimos 30 dias
 * (para as métricas do admin), um par de anúncios duplicados, uma denúncia e um lead contestado.
 */
async function seedPhase5() {
  console.log("Enviando vídeos ilustrativos e criando dados do painel do admin…");
  const videos: { path: string; poster: string }[] = [];
  for (let i = 1; i <= 4; i++) {
    const path = `sample/video-tour-${i}.mp4`;
    const poster = `sample/video-tour-${i}.webp`;
    const dir = join(__dirname, "sample-videos");
    for (const [p, file, type] of [[path, `tour-${i}.mp4`, "video/mp4"], [poster, `tour-${i}.webp`, "image/webp"]] as const) {
      const { error } = await supabase.storage.from("listing-media").upload(p, readFileSync(join(dir, file)), { contentType: type, upsert: true });
      if (error) throw new Error(`Upload ${p}: ${error.message}`);
    }
    videos.push({ path, poster });
  }

  // Vídeo em parte dos anúncios ativos (planos com feed e alguns sem, que mostram o vídeo só na página do imóvel)
  const { rows: withVideo } = await db.query<{ id: string }>(
    `select l.id from public.listings l
     where l.is_sample and l.status = 'active'
     order by md5(l.id::text) limit 40`,
  );
  for (const [i, l] of withVideo.entries()) {
    const v = videos[i % videos.length];
    await db.query(
      `insert into public.listing_media (listing_id, kind, storage_path, poster_path, position, width, height, duration_s, alt_text)
       values ($1, 'video', $2, $3, 0, 720, 1280, 9, 'Vídeo ilustrativo de exemplo do imóvel')`,
      [l.id, v.path, v.poster],
    );
  }

  // Contatos de exemplo espalhados pelos últimos 30 dias
  const { rows: active } = await db.query<{ id: string; advertiser_id: string; agency_id: string | null }>(
    "select id, advertiser_id, agency_id from public.listings where is_sample and status = 'active'",
  );
  const first = ["Ana", "Bruno", "Carla", "Diego", "Eva", "Fábio", "Gil", "Helena", "Igor", "Júlia", "Lucas", "Marina"];
  for (let i = 0; i < 160; i++) {
    const l = pick(active);
    const when = new Date(Date.now() - between(0, 29.5) * 86400_000);
    const phone = `+55119000${String(int(10000, 99999))}`;
    const { rows } = await db.query(
      `insert into public.leads (listing_id, advertiser_id, agency_id, buyer_name, buyer_phone_e164, phone_verified_at, message, source, created_at, status)
       values ($1, $2, $3, $4, $5, $6, $7, 'listing', $6, $8) returning id`,
      [l.id, l.advertiser_id, l.agency_id, `${pick(first)} (contato de exemplo)`, phone, when, "Olá! Tenho interesse no imóvel. (mensagem de exemplo)", pick(["new", "contacted", "contacted", "lost"])],
    );
    await db.query("insert into public.events (listing_id, advertiser_id, type, created_at) values ($1, $2, 'contact_click', $3)", [l.id, l.advertiser_id, when]);
    if (i === 0) {
      await db.query(
        "update public.leads set disputed_at = now(), dispute_reason = 'Contato de exemplo: a pessoa disse que não pediu nada.', dispute_status = 'open' where id = $1",
        [rows[0].id],
      );
    }
  }

  // Par de duplicados: mesmo endereço, área parecida e a mesma foto em anunciantes diferentes
  const { rows: pair } = await db.query<{ a: string; b: string }>(`
    select a.id as a, b.id as b
    from public.listings a
    join public.listings b on b.neighborhood_id = a.neighborhood_id and b.purpose = a.purpose and b.bedrooms = a.bedrooms
      and b.property_type = a.property_type and b.advertiser_id <> a.advertiser_id and b.id > a.id
    where a.is_sample and b.is_sample and a.status = 'active' and b.status = 'active'
    order by a.id limit 1`);
  if (pair[0]) {
    const { a, b } = pair[0];
    const address = "rua exemplo do duplicado 123 05400000";
    await db.query("update public.listing_private set address_normalized = $2 where listing_id in ($1, $3)", [a, address, b]);
    await db.query("update public.listings set area_m2 = (select area_m2 from public.listings where id = $1) + 2 where id = $2", [a, b]);
    const hash = "c3a5e1f0b29d4876";
    await db.query("update public.listing_media set dhash = $2 where listing_id = $1 and kind = 'photo' and position = 0", [a, hash]);
    await db.query("update public.listing_media set dhash = $2, storage_path = (select storage_path from public.listing_media where listing_id = $3 and kind = 'photo' and position = 0) where listing_id = $1 and kind = 'photo' and position = 0", [b, "c3a5e1f0b29d4877", a]);
    await db.query("select public.detect_duplicates($1)", [b]);
  }

  // Uma denúncia aberta, feita pelo comprador de exemplo
  await db.query(`
    insert into public.reports (listing_id, reporter_profile_id, reason, details)
    select l.id, (select id from auth.users where email = 'comprador@${SAMPLE_DOMAIN}'), 'sold', 'Denúncia de exemplo: liguei e disseram que já foi vendido.'
    from public.listings l where l.is_sample and l.status = 'active' and l.purpose = 'sale' order by md5(l.id::text || 'r') limit 1`);
}

main().catch(async (e) => {
  console.error(e);
  await db.end().catch(() => {});
  process.exit(1);
});
