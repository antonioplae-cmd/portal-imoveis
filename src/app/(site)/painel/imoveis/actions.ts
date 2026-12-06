"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { containsContactInfo } from "@/lib/domain/text";
import { parseOwnerContact } from "@/lib/domain/visits";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/data/auth";
import { getOwnListing } from "@/lib/data/my-listings";
import { parsePoint } from "@/lib/data/listings";
import {
  AMENITIES, approximatePoint, distanceMeters, nextStep, normalizeAddress, parseBRLToCents, pointEwkt,
  PUBLISH_ERROR, type WizardStep,
} from "@/lib/domain/listing";
import { AI_RULES, LISTING_RULES } from "@/config/rules";
import { withinRateLimit } from "@/lib/server/rate-limit";
import { verifyStoredFiles } from "@/lib/server/upload-check";
import { IMAGE_KINDS, VIDEO_KINDS } from "@/lib/domain/file-type";
import { getListingCopyProvider } from "@/lib/ai/listing-copy";
import { flagDuplicates } from "@/lib/server/duplicates";

export type StepState = { error?: string };

const PURPOSES = ["sale", "rent"] as const;
const TYPES = ["apartment", "house", "condo_house", "studio", "penthouse", "land", "commercial", "farm"] as const;

function done(id: string, step: WizardStep, formData: FormData): never {
  revalidatePath("/painel", "layout");
  const goTo = formData.get("goto");
  redirect(`/painel/imoveis/${id}/editar/${typeof goTo === "string" && goTo ? goTo : nextStep(step)}`);
}

async function ownListingOrFail(id: string) {
  const listing = await getOwnListing(id);
  if (!listing) throw new Error("Anúncio não encontrado");
  return listing;
}

// ---------------------------------------------------------------------
// Criar rascunho e etapa "tipo"
// ---------------------------------------------------------------------
const typeSchema = z.object({ purpose: z.enum(PURPOSES, "Escolha venda ou aluguel"), propertyType: z.enum(TYPES, "Escolha o tipo de imóvel") });

export async function createDraft(_: StepState, formData: FormData): Promise<StepState> {
  const parsed = typeSchema.safeParse({ purpose: formData.get("purpose"), propertyType: formData.get("propertyType") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_listing_draft", { p_purpose: parsed.data.purpose, p_type: parsed.data.propertyType });
  if (error) return { error: error.message };
  revalidatePath("/painel", "layout");
  redirect(`/painel/imoveis/${data}/editar/local`);
}

export async function saveType(id: string, _: StepState, formData: FormData): Promise<StepState> {
  const parsed = typeSchema.safeParse({ purpose: formData.get("purpose"), propertyType: formData.get("propertyType") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.from("listings").update({ purpose: parsed.data.purpose, property_type: parsed.data.propertyType }).eq("id", id);
  if (error) return { error: "Não foi possível salvar." };
  done(id, "tipo", formData);
}

// ---------------------------------------------------------------------
// Localização
// ---------------------------------------------------------------------
const locationSchema = z.object({
  cityId: z.uuid("Escolha a cidade"),
  neighborhoodId: z.uuid("Escolha o bairro"),
  cep: z.string().trim().regex(/^\d{5}-?\d{3}$/, "CEP inválido").or(z.literal("")),
  street: z.string().trim().max(120),
  number: z.string().trim().max(20),
  complement: z.string().trim().max(60),
  showExact: z.boolean(),
  lat: z.coerce.number().min(-34).max(6),
  lng: z.coerce.number().min(-74).max(-34),
});

export async function saveLocation(id: string, _: StepState, formData: FormData): Promise<StepState> {
  const parsed = locationSchema.safeParse({
    cityId: formData.get("cityId"),
    neighborhoodId: formData.get("neighborhoodId"),
    cep: formData.get("cep") ?? "",
    street: formData.get("street") ?? "",
    number: formData.get("number") ?? "",
    complement: formData.get("complement") ?? "",
    showExact: formData.get("showExact") === "on",
    lat: formData.get("lat"),
    lng: formData.get("lng"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message.includes("number") ? "Marque o ponto do imóvel no mapa" : parsed.error.issues[0].message };
  const d = parsed.data;
  const listing = await ownListingOrFail(id);
  // Corretor: dados do proprietário (opcionais aqui; exigidos ao confirmar uma visita)
  const owner = listing.advertiser_kind === "broker"
    ? parseOwnerContact({ name: formData.get("ownerName"), phone: formData.get("ownerPhone"), email: formData.get("ownerEmail") })
    : { ok: true as const, value: null };
  if (!owner.ok) return { error: "Proprietário: informe o nome completo e um celular ou e-mail válido (ou deixe os três campos vazios)." };

  const supabase = await createClient();
  const { data: hood } = await supabase.from("neighborhoods").select("id, city_id, center").eq("id", d.neighborhoodId).single();
  if (!hood || hood.city_id !== d.cityId) return { error: "O bairro não pertence à cidade escolhida." };
  const center = parsePoint(hood.center);
  if (center && distanceMeters({ lat: center[1], lng: center[0] }, d) > 6000) {
    return { error: "O ponto marcado no mapa está longe do bairro escolhido. Confira o bairro ou o ponto." };
  }

  const exact = { lat: d.lat, lng: d.lng };
  const pub = d.showExact ? exact : approximatePoint(d.lat, d.lng, id);
  const { error } = await supabase
    .from("listings")
    .update({ city_id: d.cityId, neighborhood_id: d.neighborhoodId, show_exact_address: d.showExact, geom_public: pointEwkt(pub) })
    .eq("id", id);
  if (error) return { error: "Não foi possível salvar a localização." };
  const { error: privError } = await supabase.from("listing_private").upsert({
    listing_id: id,
    cep: d.cep || null,
    street: d.street || null,
    number: d.number || null,
    complement: d.complement || null,
    address_normalized: d.street ? normalizeAddress(d.street, d.number, d.cep) : null,
    geom_exact: pointEwkt(exact),
    ...(listing.advertiser_kind === "broker"
      ? { owner_name: owner.value?.name ?? null, owner_phone: owner.value?.phone ?? null, owner_email: owner.value?.email ?? null }
      : {}),
  });
  if (privError) return { error: "Não foi possível salvar o endereço." };
  done(id, "local", formData);
}

// ---------------------------------------------------------------------
// Características
// ---------------------------------------------------------------------
const count = (label: string) => z.coerce.number({ message: `${label}: informe um número` }).int().min(0).max(50);
const detailsSchema = z.object({
  area: z.coerce.number({ message: "Informe a área" }).positive("Informe a área em m²").max(1_000_000),
  bedrooms: count("Quartos"),
  suites: count("Suítes"),
  bathrooms: count("Banheiros"),
  parking: count("Vagas"),
  amenities: z.array(z.enum(AMENITIES)).max(AMENITIES.length),
});

export async function saveDetails(id: string, _: StepState, formData: FormData): Promise<StepState> {
  const parsed = detailsSchema.safeParse({
    area: String(formData.get("area") ?? "").replace(",", "."),
    bedrooms: formData.get("bedrooms") || 0,
    suites: formData.get("suites") || 0,
    bathrooms: formData.get("bathrooms") || 0,
    parking: formData.get("parking") || 0,
    amenities: formData.getAll("amenities"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.suites > d.bedrooms) return { error: "O número de suítes não pode passar o de quartos." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("listings")
    .update({ area_m2: d.area, bedrooms: d.bedrooms, suites: d.suites, bathrooms: d.bathrooms, parking_spots: d.parking, amenities: d.amenities })
    .eq("id", id);
  if (error) return { error: "Não foi possível salvar." };
  done(id, "detalhes", formData);
}

// ---------------------------------------------------------------------
// Preço
// ---------------------------------------------------------------------
export async function savePrice(id: string, _: StepState, formData: FormData): Promise<StepState> {
  const price = parseBRLToCents(String(formData.get("price") ?? ""));
  const condo = parseBRLToCents(String(formData.get("condo") ?? ""));
  const iptu = parseBRLToCents(String(formData.get("iptu") ?? ""));
  if (!price || price < 100_00) return { error: "Informe o preço em reais, por exemplo 850.000." };
  if (price > 1_000_000_000_00) return { error: "Preço acima do permitido. Confira os números." };
  if (String(formData.get("condo") ?? "").trim() && condo === null) return { error: "Valor de condomínio inválido." };
  if (String(formData.get("iptu") ?? "").trim() && iptu === null) return { error: "Valor de IPTU inválido." };
  const supabase = await createClient();
  const { error } = await supabase.from("listings").update({ price_cents: price, condo_fee_cents: condo, iptu_cents: iptu }).eq("id", id);
  if (error) return { error: "Não foi possível salvar." };
  done(id, "preco", formData);
}

// ---------------------------------------------------------------------
// Título e descrição (com sugestão da IA)
// ---------------------------------------------------------------------
const textSchema = z.object({
  title: z.string().trim().min(LISTING_RULES.titleMin, `O título precisa ter pelo menos ${LISTING_RULES.titleMin} caracteres`).max(LISTING_RULES.titleMax),
  description: z.string().trim().min(LISTING_RULES.minDescription, `A descrição precisa ter pelo menos ${LISTING_RULES.minDescription} caracteres`).max(LISTING_RULES.maxDescription),
});

export async function saveText(id: string, _: StepState, formData: FormData): Promise<StepState> {
  const parsed = textSchema.safeParse({ title: formData.get("title"), description: formData.get("description") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (containsContactInfo(`${parsed.data.title} ${parsed.data.description}`)) {
    return { error: "Tire telefone, e-mail e links do texto. Os interessados falam com você pelo botão de contato, com telefone verificado." };
  }
  const supabase = await createClient();
  const { error } = await supabase
    .from("listings")
    .update({ title: parsed.data.title, description: parsed.data.description, ai_generated: formData.get("aiUsed") === "1" })
    .eq("id", id);
  if (error) return { error: "Não foi possível salvar." };
  done(id, "texto", formData);
}

export type SuggestResult = { ok: true; title: string; description: string; source: "ai" | "template" } | { ok: false; error: string };

export async function suggestCopy(id: string, notes: string): Promise<SuggestResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Faça login de novo." };
  const l = await getOwnListing(id);
  if (!l) return { ok: false, error: "Anúncio não encontrado." };
  if (!l.area_m2 || !l.neighborhood) return { ok: false, error: "Preencha a localização e as características antes de pedir a sugestão." };
  const day = new Date().toISOString().slice(0, 10);
  if (!(await withinRateLimit(`ai:${user.id}:${day}`, 86400, AI_RULES.maxSuggestionsPerDay))) {
    return { ok: false, error: "Você chegou ao limite de sugestões de hoje. Amanhã libera de novo." };
  }
  try {
    const copy = await getListingCopyProvider().suggest({
      purpose: l.purpose,
      propertyType: l.property_type,
      areaM2: Number(l.area_m2),
      bedrooms: l.bedrooms,
      suites: l.suites,
      bathrooms: l.bathrooms,
      parkingSpots: l.parking_spots,
      amenities: l.amenities,
      neighborhood: l.neighborhood.name,
      city: l.city?.name ?? "",
      priceCents: l.price_cents,
      condoFeeCents: l.condo_fee_cents,
      notes: notes.slice(0, 1500),
    });
    return { ok: true, ...copy };
  } catch (e) {
    console.error(`[ia] ${(e as Error).message}`);
    return { ok: false, error: "A sugestão não ficou pronta agora. Tente de novo em instantes ou escreva o texto à mão." };
  }
}

// ---------------------------------------------------------------------
// Fotos (o arquivo vai direto do navegador para o Storage; aqui só registramos)
// ---------------------------------------------------------------------
const photoSchema = z.object({
  path: z.string().min(1).max(300),
  width: z.number().int().positive().max(10000),
  height: z.number().int().positive().max(10000),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  dhash: z.string().regex(/^[0-9a-f]{16}$/),
});

export async function registerPhotos(id: string, items: unknown): Promise<{ ok: boolean; error?: string; duplicates?: number }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Faça login de novo." };
  const parsed = z.array(photoSchema).max(LISTING_RULES.maxPhotos).safeParse(items);
  if (!parsed.success) return { ok: false, error: "Arquivos inválidos." };
  const l = await getOwnListing(id);
  if (!l) return { ok: false, error: "Anúncio não encontrado." };
  const prefix = `${user.id}/${id}/`;
  if (parsed.data.some((p) => !p.path.startsWith(prefix))) return { ok: false, error: "Arquivos inválidos." };

  const photos = l.media.filter((m) => m.kind === "photo");
  if (photos.length + parsed.data.length > LISTING_RULES.maxPhotos) return { ok: false, error: `No máximo ${LISTING_RULES.maxPhotos} fotos por anúncio.` };
  if (!(await verifyStoredFiles("listing-media", parsed.data.map((p) => p.path), IMAGE_KINDS))) {
    return { ok: false, error: "Algum arquivo não é uma foto válida (JPEG, PNG ou WEBP). Envie de novo." };
  }

  const supabase = await createClient();
  const { data: existing } = await supabase.from("listing_media").select("sha256").eq("listing_id", id);
  const seen = new Set((existing ?? []).map((e) => e.sha256));
  const fresh = parsed.data.filter((p) => !seen.has(p.sha256) && (seen.add(p.sha256), true));
  let position = photos.length ? Math.max(...photos.map((p) => p.position)) + 1 : 0;
  if (fresh.length) {
    const { error: insertError } = await supabase.from("listing_media").insert(
      fresh.map((p) => ({ listing_id: id, kind: "photo", storage_path: p.path, width: p.width, height: p.height, sha256: p.sha256, dhash: p.dhash, position: position++ })),
    );
    if (insertError) return { ok: false, error: "Não foi possível salvar as fotos." };
    // Fotos novas num anúncio no ar também passam pela checagem de duplicados
    if (l.status === "active" || l.status === "pending_review") await flagDuplicates(id);
  }
  // Arquivos repetidos já enviados: remove do Storage
  const dupPaths = parsed.data.filter((p) => !fresh.includes(p)).map((p) => p.path);
  if (dupPaths.length) await supabase.storage.from("listing-media").remove(dupPaths);
  revalidatePath(`/painel/imoveis/${id}`, "layout");
  return { ok: true, duplicates: dupPaths.length };
}

export async function deletePhoto(id: string, mediaId: string): Promise<void> {
  const supabase = await createClient();
  const { data } = await supabase.from("listing_media").delete().eq("id", mediaId).eq("listing_id", id).select("storage_path");
  if (data?.[0]) await supabase.storage.from("listing-media").remove([data[0].storage_path]);
  revalidatePath(`/painel/imoveis/${id}`, "layout");
}

/** Reordena: recebe os ids na nova ordem (o primeiro vira a capa) */
export async function reorderPhotos(id: string, orderedIds: string[]): Promise<void> {
  const supabase = await createClient();
  const ids = z.array(z.uuid()).max(LISTING_RULES.maxPhotos).parse(orderedIds);
  await Promise.all(ids.map((mediaId, position) => supabase.from("listing_media").update({ position }).eq("id", mediaId).eq("listing_id", id)));
  revalidatePath(`/painel/imoveis/${id}`, "layout");
}

// ---------------------------------------------------------------------
// Publicação e gestão
// ---------------------------------------------------------------------
export type ActionResult = { ok: boolean; message?: string; error?: string };

function rpcError(data: { error?: string; limit?: number; quota?: number } | null): string {
  return PUBLISH_ERROR[data?.error ?? ""] ?? "Não foi possível concluir. Tente de novo.";
}

export async function publishListing(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("publish_listing", { p_id: id });
  if (error) return { ok: false, error: "Não foi possível publicar agora." };
  revalidatePath("/painel", "layout");
  revalidatePath("/busca");
  if (!data.ok) return { ok: false, error: rpcError(data) };
  await flagDuplicates(id);
  return {
    ok: true,
    message: data.status === "active" ? "Anúncio publicado! Ele já aparece nas buscas." : "Anúncio enviado para revisão. Avisaremos por e-mail quando estiver no ar.",
  };
}

export async function confirmListing(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("confirm_listing", { p_id: id });
  revalidatePath("/painel", "layout");
  if (error || !data.ok) return { ok: false, error: rpcError(data) };
  return { ok: true, message: data.status === "pending_review" ? "Enviado para revisão." : "Disponibilidade confirmada por mais 30 dias." };
}

export async function boostListing(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_boost", { p_id: id });
  revalidatePath("/painel", "layout");
  revalidatePath("/busca");
  if (error || !data.ok) return { ok: false, error: rpcError(data) };
  return { ok: true, message: `Destaque ativo por ${LISTING_RULES.boostDays} dias (${data.used} de ${data.quota} nesta semana).` };
}

const STATUS = ["paused", "sold", "rented", "removed"] as const;
export async function changeListingStatus(id: string, status: (typeof STATUS)[number]): Promise<ActionResult> {
  if (!STATUS.includes(status)) return { ok: false, error: "Status inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("set_listing_status", { p_id: id, p_status: status });
  revalidatePath("/painel", "layout");
  revalidatePath("/busca");
  if (error || !data.ok) return { ok: false, error: rpcError(data) };
  return { ok: true };
}

/** Exclusão de rascunho também apaga as fotos do Storage */
export async function deleteDraft(id: string): Promise<void> {
  const l = await ownListingOrFail(id);
  if (l.status !== "draft") throw new Error("Só rascunhos podem ser excluídos");
  const paths = l.media.map((m) => m.storage_path);
  const supabase = await createClient();
  await supabase.rpc("set_listing_status", { p_id: id, p_status: "removed" });
  if (paths.length) await createAdminClient().storage.from("listing-media").remove(paths);
  revalidatePath("/painel", "layout");
  redirect("/painel/imoveis");
}

// ---------------------------------------------------------------------
// Vídeo (um por anúncio). O navegador envia o arquivo e a capa ao Storage;
// aqui conferimos os caminhos e registramos. Um vídeo novo substitui o anterior.
// ---------------------------------------------------------------------
const videoSchema = z.object({
  path: z.string().min(1).max(300).regex(/\.(mp4|webm)$/),
  posterPath: z.string().min(1).max(300).regex(/\.webp$/),
  durationS: z.number().positive().max(LISTING_RULES.videoMaxSeconds + 1),
  width: z.number().int().positive().max(8000),
  height: z.number().int().positive().max(8000),
});

export async function registerVideo(id: string, input: unknown): Promise<{ ok: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Faça login de novo." };
  const parsed = videoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: `O vídeo precisa ter até ${LISTING_RULES.videoMaxSeconds} segundos.` };
  const v = parsed.data;
  const prefix = `${user.id}/${id}/`;
  if (!v.path.startsWith(prefix) || !v.posterPath.startsWith(prefix)) return { ok: false, error: "Arquivo inválido." };
  if (!(await getOwnListing(id))) return { ok: false, error: "Anúncio não encontrado." };
  const [videoOk, posterOk] = await Promise.all([
    verifyStoredFiles("listing-media", [v.path], VIDEO_KINDS),
    verifyStoredFiles("listing-media", [v.posterPath], IMAGE_KINDS),
  ]);
  if (!videoOk || !posterOk) return { ok: false, error: "O arquivo não é um vídeo MP4 ou WEBM válido." };

  const supabase = await createClient();
  const { data: old } = await supabase.from("listing_media").delete().eq("listing_id", id).eq("kind", "video").select("storage_path, poster_path");
  const { error } = await supabase.from("listing_media").insert({
    listing_id: id, kind: "video", storage_path: v.path, poster_path: v.posterPath,
    duration_s: Math.round(v.durationS * 10) / 10, width: v.width, height: v.height, position: 0,
  });
  if (error) return { ok: false, error: "Não foi possível salvar o vídeo." };
  const stale = (old ?? []).flatMap((o) => [o.storage_path, o.poster_path]).filter((p): p is string => !!p && p.startsWith(prefix));
  if (stale.length) await supabase.storage.from("listing-media").remove(stale);
  revalidatePath(`/painel/imoveis/${id}`, "layout");
  revalidatePath("/feed");
  return { ok: true };
}

export async function deleteVideo(id: string): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;
  const supabase = await createClient();
  const { data } = await supabase.from("listing_media").delete().eq("listing_id", id).eq("kind", "video").select("storage_path, poster_path");
  const prefix = `${user.id}/${id}/`;
  const files = (data ?? []).flatMap((o) => [o.storage_path, o.poster_path]).filter((p): p is string => !!p && p.startsWith(prefix));
  if (files.length) await supabase.storage.from("listing-media").remove(files);
  revalidatePath(`/painel/imoveis/${id}`, "layout");
  revalidatePath("/feed");
}
