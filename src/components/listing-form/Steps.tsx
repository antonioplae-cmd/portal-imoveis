"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import {
  createDraft, saveDetails, saveLocation, savePrice, saveText, saveType, suggestCopy, type StepState,
} from "@/app/(site)/painel/imoveis/actions";
import { PROPERTY_TYPE_LABEL } from "@/lib/domain/types";
import { formatPhone } from "@/lib/domain/phone";
import { AMENITIES, centsToInput } from "@/lib/domain/listing";
import { LISTING_RULES } from "@/config/rules";
import type { OwnListing } from "@/lib/data/my-listings";
import { ActionForm } from "@/components/forms/ActionForm";
import { FormAlert, inputClass, primaryButton, secondaryButton } from "@/components/forms/ui";

const MapPicker = dynamic(() => import("./MapPicker"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center bg-surface text-sm text-muted">Carregando mapa…</div>,
});

function StepFooter({ pending, back, label = "Salvar e continuar" }: { pending: boolean; back?: string; label?: string }) {
  return (
    <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-line bg-white px-4 py-3 sm:static sm:mx-0 sm:border-0 sm:px-0">
      {back && <Link href={back} className={secondaryButton}>Voltar</Link>}
      <button disabled={pending} className={primaryButton + " flex-1 sm:flex-none"}>{pending ? "Salvando…" : label}</button>
    </div>
  );
}

const base = (id: string, step: string) => `/painel/imoveis/${id}/editar/${step}`;

// ---------------------------------------------------------------------
export function TypeStep({ listing }: { listing?: OwnListing }) {
  const action = listing ? saveType.bind(null, listing.id) : createDraft;
  const [state, formAction, pending] = useActionState<StepState, FormData>(action, {});
  return (
    <ActionForm action={formAction} className="space-y-6">
      <FormAlert error={state.error} />
      <fieldset>
        <legend className="font-semibold">O imóvel é para</legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {[["sale", "Vender"], ["rent", "Alugar"]].map(([v, label]) => (
            <label key={v} className="cursor-pointer">
              <input type="radio" name="purpose" value={v} defaultChecked={(listing?.purpose ?? "sale") === v} className="peer sr-only" />
              <span className="block rounded-lg border border-line p-4 text-center font-semibold peer-checked:border-brand-600 peer-checked:bg-brand-50 peer-checked:ring-1 peer-checked:ring-brand-600 peer-focus-visible:ring-2 peer-focus-visible:ring-accent-400">{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="font-semibold">Tipo de imóvel</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {Object.entries(PROPERTY_TYPE_LABEL).map(([v, label]) => (
            <label key={v} className="cursor-pointer">
              <input type="radio" name="propertyType" value={v} defaultChecked={listing?.property_type === v} required className="peer sr-only" />
              <span className="block rounded-lg border border-line p-3 text-center text-sm peer-checked:border-brand-600 peer-checked:bg-brand-50 peer-checked:font-semibold peer-checked:ring-1 peer-checked:ring-brand-600 peer-focus-visible:ring-2 peer-focus-visible:ring-accent-400">{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <StepFooter pending={pending} back={listing ? undefined : "/painel/imoveis"} label={listing ? "Salvar e continuar" : "Começar"} />
    </ActionForm>
  );
}

// ---------------------------------------------------------------------
type Hood = { id: string; name: string; city_id: string; lat: number | null; lng: number | null };
type City = { id: string; name: string; uf: string; lat: number; lng: number };

function normalize(v: string) {
  return v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

export function LocationStep({ listing, cities, neighborhoods }: { listing: OwnListing; cities: City[]; neighborhoods: Hood[] }) {
  const [state, formAction, pending] = useActionState<StepState, FormData>(saveLocation.bind(null, listing.id), {});
  const [cityId, setCityId] = useState(listing.city_id ?? cities[0]?.id ?? "");
  const [hoodId, setHoodId] = useState(listing.neighborhood_id ?? "");
  const [point, setPoint] = useState(listing.private?.lat ? { lat: listing.private.lat, lng: listing.private.lng! } : null);
  const [street, setStreet] = useState(listing.private?.street ?? "");
  const [cep, setCep] = useState(listing.private?.cep ?? "");
  const [cepMsg, setCepMsg] = useState<string | null>(null);

  const hoods = neighborhoods.filter((n) => n.city_id === cityId);
  const center = useMemo(() => {
    const h = neighborhoods.find((n) => n.id === hoodId);
    if (h?.lat && h.lng) return { lat: h.lat, lng: h.lng };
    const c = cities.find((x) => x.id === cityId);
    return c ? { lat: c.lat, lng: c.lng } : { lat: -23.55, lng: -46.63 };
  }, [hoodId, cityId, neighborhoods, cities]);

  async function lookupCep(value: string) {
    const digits = value.replace(/\D/g, "");
    if (digits.length !== 8) return;
    setCepMsg("Buscando endereço…");
    try {
      const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
      const data = await res.json();
      if (data.erro) return setCepMsg("CEP não encontrado. Preencha o endereço à mão.");
      if (data.logradouro) setStreet(data.logradouro);
      const city = cities.find((c) => normalize(c.name) === normalize(data.localidade ?? "") && c.uf === data.uf);
      if (city) {
        setCityId(city.id);
        const hood = neighborhoods.find((n) => n.city_id === city.id && normalize(n.name) === normalize(data.bairro ?? ""));
        if (hood) setHoodId(hood.id);
      }
      setCepMsg(city ? null : "Esta cidade ainda não está disponível no site.");
    } catch {
      setCepMsg("Não foi possível buscar o CEP agora. Preencha o endereço à mão.");
    }
  }

  return (
    <ActionForm action={formAction} className="space-y-5">
      <FormAlert error={state.error} />
      <div className="grid gap-4 sm:grid-cols-[10rem_1fr_7rem]">
        <label className="text-sm font-medium">
          CEP
          <input name="cep" value={cep} onChange={(e) => setCep(e.target.value)} onBlur={(e) => lookupCep(e.target.value)} inputMode="numeric" placeholder="00000-000" className={inputClass} />
        </label>
        <label className="text-sm font-medium">
          Rua
          <input name="street" value={street} onChange={(e) => setStreet(e.target.value)} className={inputClass} autoComplete="address-line1" />
        </label>
        <label className="text-sm font-medium">
          Número
          <input name="number" defaultValue={listing.private?.number ?? ""} className={inputClass} />
        </label>
      </div>
      {cepMsg && <p className="text-sm text-muted" aria-live="polite">{cepMsg}</p>}
      <label className="block text-sm font-medium">
        Complemento
        <input name="complement" defaultValue={listing.private?.complement ?? ""} placeholder="Apto, bloco" className={inputClass} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Cidade
          <select name="cityId" value={cityId} onChange={(e) => { setCityId(e.target.value); setHoodId(""); }} className={inputClass}>
            {cities.map((c) => <option key={c.id} value={c.id}>{c.name} - {c.uf}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Bairro
          <select name="neighborhoodId" value={hoodId} onChange={(e) => setHoodId(e.target.value)} className={inputClass} required>
            <option value="" disabled>Escolha o bairro</option>
            {hoods.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
          </select>
        </label>
      </div>

      <div>
        <p className="text-sm font-medium">Marque o imóvel no mapa</p>
        <p className="text-xs text-muted">Toque no ponto exato ou arraste o marcador. O endereço completo nunca aparece no anúncio.</p>
        <div className="mt-2 h-72 overflow-hidden rounded-xl border border-line sm:h-96">
          <MapPicker value={point} center={point ?? center} onChange={setPoint} />
        </div>
        {!point && <p className="mt-1 text-sm text-accent-700">Ainda falta marcar o ponto no mapa.</p>}
        <input type="hidden" name="lat" value={point?.lat ?? ""} />
        <input type="hidden" name="lng" value={point?.lng ?? ""} />
      </div>

      <label className="flex items-start gap-2 rounded-lg bg-surface p-3 text-sm">
        <input type="checkbox" name="showExact" defaultChecked={listing.show_exact_address} className="mt-0.5 h-4 w-4 accent-brand-700" />
        <span>
          <strong>Mostrar o ponto exato no mapa.</strong> Desmarcado, o anúncio mostra só uma área aproximada (cerca de 300 m) e a rua e o número ficam ocultos.
        </span>
      </label>
      {listing.advertiser_kind === "broker" && <OwnerContactFields owner={listing.private} />}
      <StepFooter pending={pending} back={base(listing.id, "tipo")} />
    </ActionForm>
  );
}

// ---------------------------------------------------------------------
/** Contato do proprietário: recebe o link para aprovar cada visita. Não aparece no anúncio. */
export function OwnerContactFields({ owner }: { owner: { owner_name: string | null; owner_phone: string | null; owner_email: string | null } | null }) {
  return (
    <fieldset className="rounded-lg border border-line p-4">
      <legend className="px-1 text-sm font-semibold">Proprietário do imóvel</legend>
      <p className="text-xs text-muted">
        Não aparece no anúncio. Quando você aceitar um pedido de visita, o proprietário recebe um link para aprovar o horário. Informe o celular, o e-mail ou os dois.
      </p>
      <div className="mt-3 grid gap-4 sm:grid-cols-3">
        <label className="text-sm font-medium">
          Nome do proprietário
          <input name="ownerName" defaultValue={owner?.owner_name ?? ""} maxLength={120} autoComplete="off" className={inputClass} />
        </label>
        <label className="text-sm font-medium">
          Celular do proprietário
          <input name="ownerPhone" defaultValue={owner?.owner_phone ? formatPhone(owner.owner_phone) : ""} inputMode="tel" placeholder="(11) 98765-4321" autoComplete="off" className={inputClass} />
        </label>
        <label className="text-sm font-medium">
          E-mail do proprietário
          <input name="ownerEmail" type="email" defaultValue={owner?.owner_email ?? ""} maxLength={200} autoComplete="off" className={inputClass} />
        </label>
      </div>
    </fieldset>
  );
}

function NumberField({ name, label, defaultValue, step = 1 }: { name: string; label: string; defaultValue: number | string | null; step?: number | string }) {
  return (
    <label className="text-sm font-medium">
      {label}
      <input name={name} type="number" min={0} step={step} defaultValue={defaultValue ?? ""} inputMode="numeric" className={inputClass} />
    </label>
  );
}

export function DetailsStep({ listing }: { listing: OwnListing }) {
  const [state, formAction, pending] = useActionState<StepState, FormData>(saveDetails.bind(null, listing.id), {});
  return (
    <ActionForm action={formAction} className="space-y-6">
      <FormAlert error={state.error} />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <NumberField name="area" label="Área útil (m²)" defaultValue={listing.area_m2} step="any" />
        <NumberField name="bedrooms" label="Quartos" defaultValue={listing.bedrooms} />
        <NumberField name="suites" label="Suítes" defaultValue={listing.suites} />
        <NumberField name="bathrooms" label="Banheiros" defaultValue={listing.bathrooms} />
        <NumberField name="parking" label="Vagas" defaultValue={listing.parking_spots} />
      </div>
      <fieldset>
        <legend className="font-semibold">O que o imóvel e o condomínio têm</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {AMENITIES.map((a) => (
            <label key={a}>
              <input type="checkbox" name="amenities" value={a} defaultChecked={listing.amenities.includes(a)} className="peer sr-only" />
              <span className="block cursor-pointer rounded-full border border-line px-3 py-1.5 text-sm peer-checked:border-brand-700 peer-checked:bg-brand-50 peer-checked:font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-accent-400">{a}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <StepFooter pending={pending} back={base(listing.id, "local")} />
    </ActionForm>
  );
}

// ---------------------------------------------------------------------
export function PriceStep({ listing }: { listing: OwnListing }) {
  const [state, formAction, pending] = useActionState<StepState, FormData>(savePrice.bind(null, listing.id), {});
  const rent = listing.purpose === "rent";
  return (
    <ActionForm action={formAction} className="space-y-5">
      <FormAlert error={state.error} />
      <label className="block text-sm font-medium">
        {rent ? "Aluguel mensal (R$)" : "Preço de venda (R$)"}
        <input name="price" defaultValue={centsToInput(listing.price_cents)} inputMode="decimal" placeholder={rent ? "3.500" : "850.000"} className={inputClass + " text-lg font-semibold"} required />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Condomínio por mês (R$)
          <input name="condo" defaultValue={centsToInput(listing.condo_fee_cents)} inputMode="decimal" placeholder="Opcional" className={inputClass} />
        </label>
        <label className="text-sm font-medium">
          IPTU por mês (R$)
          <input name="iptu" defaultValue={centsToInput(listing.iptu_cents)} inputMode="decimal" placeholder="Opcional" className={inputClass} />
        </label>
      </div>
      <p className="text-sm text-muted">Anúncios com preço, condomínio e IPTU recebem mais contatos qualificados.</p>
      <StepFooter pending={pending} back={base(listing.id, "fotos")} />
    </ActionForm>
  );
}

// ---------------------------------------------------------------------
export function TextStep({ listing }: { listing: OwnListing }) {
  const [state, formAction, pending] = useActionState<StepState, FormData>(saveText.bind(null, listing.id), {});
  const [title, setTitle] = useState(listing.title ?? "");
  const [description, setDescription] = useState(listing.description ?? "");
  const [notes, setNotes] = useState("");
  const [aiUsed, setAiUsed] = useState(listing.ai_generated);
  const [ai, setAi] = useState<{ pending: boolean; error?: string; source?: "ai" | "template" }>({ pending: false });

  async function suggest() {
    if ((title || description) && !confirm("Substituir o título e a descrição atuais pela sugestão?")) return;
    setAi({ pending: true });
    const r = await suggestCopy(listing.id, notes);
    if (!r.ok) return setAi({ pending: false, error: r.error });
    setTitle(r.title);
    setDescription(r.description);
    setAiUsed(true);
    setAi({ pending: false, source: r.source });
  }

  return (
    <ActionForm action={formAction} className="space-y-5">
      <FormAlert error={state.error} />
      <div className="rounded-xl border border-brand-200 bg-brand-50 p-4">
        <p className="font-semibold text-brand-900">Sugestão automática</p>
        <p className="mt-1 text-sm text-brand-900">Escrevemos um rascunho a partir dos dados que você preencheu. Revise antes de publicar: você é responsável pelo texto.</p>
        <label className="mt-3 block text-sm font-medium">
          Algo que deve aparecer? (opcional)
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1500} rows={2} placeholder="Ex.: reformado em 2024, sol da manhã, andar alto, aceita pet" className={inputClass} />
        </label>
        <button type="button" onClick={suggest} disabled={ai.pending} className={secondaryButton + " mt-3"} data-testid="ai-suggest">
          {ai.pending ? "Escrevendo…" : "Sugerir título e descrição"}
        </button>
        <div aria-live="polite" className="mt-2 text-sm">
          {ai.error && <span role="alert" className="text-red-800">{ai.error}</span>}
          {ai.source === "ai" && <span className="text-brand-900">Sugestão gerada por IA. Confira os dados antes de salvar.</span>}
          {ai.source === "template" && <span className="text-brand-900">Sugestão montada a partir dos dados (a IA não está configurada neste ambiente).</span>}
        </div>
      </div>

      <label className="block text-sm font-medium">
        Título
        <input name="title" value={title} onChange={(e) => { setTitle(e.target.value); }} maxLength={LISTING_RULES.titleMax} required className={inputClass} />
        <span className="mt-1 block text-right text-xs font-normal text-muted">{title.length}/{LISTING_RULES.titleMax}</span>
      </label>
      <label className="block text-sm font-medium">
        Descrição
        <textarea name="description" value={description} onChange={(e) => setDescription(e.target.value)} rows={10} maxLength={LISTING_RULES.maxDescription} required className={inputClass} />
        <span className="mt-1 block text-right text-xs font-normal text-muted">
          {description.length < LISTING_RULES.minDescription ? `Mínimo de ${LISTING_RULES.minDescription} caracteres · ` : ""}{description.length}/{LISTING_RULES.maxDescription}
        </span>
      </label>
      <p className="text-xs text-muted">Não coloque telefone, e-mail ou links: o contato passa pelo botão com telefone verificado.</p>
      <input type="hidden" name="aiUsed" value={aiUsed ? "1" : "0"} />
      <StepFooter pending={pending} back={base(listing.id, "preco")} />
    </ActionForm>
  );
}
