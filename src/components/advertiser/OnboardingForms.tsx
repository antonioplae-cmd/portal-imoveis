"use client";

import { useActionState } from "react";
import { submitBroker, submitOwner, type FormState } from "@/app/(site)/painel/cadastro/actions";
import { UFS } from "@/lib/domain/creci";
import { CRECI_DECLARATION, OWNERSHIP_DECLARATION } from "@/lib/domain/consents";
import { ActionForm } from "@/components/forms/ActionForm";
import { FormAlert, inputClass, primaryButton } from "@/components/forms/ui";
import { FileUpload } from "./FileUpload";

type City = { id: string; name: string; uf: string };

function CitySelect({ cities, defaultValue, label }: { cities: City[]; defaultValue?: string; label: string }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <select name="cityId" defaultValue={defaultValue ?? ""} className={inputClass} required>
        <option value="" disabled>Escolha</option>
        {cities.map((c) => (
          <option key={c.id} value={c.id}>{c.name} - {c.uf}</option>
        ))}
      </select>
    </label>
  );
}

export function BrokerOnboardingForm({ userId, cities, defaults, phoneVerified }: {
  userId: string;
  cities: City[];
  defaults: { displayName?: string; creci?: string; uf?: string; cityId?: string };
  phoneVerified: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(submitBroker, {});
  const f = { ...defaults, ...state.fields };
  return (
    <ActionForm action={action} className="space-y-5">
      <FormAlert error={state.error} />
      <label className="block text-sm font-medium">
        Nome profissional (aparece nos anúncios)
        <input name="displayName" defaultValue={f.displayName} className={inputClass} required maxLength={80} autoComplete="name" />
      </label>
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <label className="block text-sm font-medium">
          Número do CRECI (pessoa física)
          <input name="creci" defaultValue={f.creci} className={inputClass} required placeholder="Ex.: 123456-F" />
        </label>
        <label className="block text-sm font-medium">
          Estado
          <select name="uf" defaultValue={f.uf ?? "SP"} className={inputClass}>
            {UFS.map((uf) => <option key={uf}>{uf}</option>)}
          </select>
        </label>
      </div>
      <CitySelect cities={cities} defaultValue={f.cityId} label="Cidade onde você atua" />

      <fieldset className="space-y-4 rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-semibold">Comprovação do CRECI</legend>
        <p className="text-sm text-muted">
          Conferimos o número na consulta pública do CRECI do seu estado. Os documentos servem para confirmar que o CRECI é seu.
          Eles ficam guardados de forma privada e só a equipe de verificação vê.
        </p>
        <FileUpload name="documentPath" kind="creci" userId={userId} label="Foto da carteira do CRECI (frente)" help="JPG, PNG ou PDF, até 10 MB." />
        <FileUpload name="selfiePath" kind="selfie" userId={userId} accept="image/jpeg,image/png,image/webp" label="Selfie segurando a carteira" help="Seu rosto e a carteira precisam aparecer com nitidez." />
      </fieldset>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="declaration" className="mt-1 h-4 w-4 accent-brand-700" required />
        <span>{CRECI_DECLARATION.text}</span>
      </label>
      <button disabled={pending || !phoneVerified} className={primaryButton + " w-full"}>
        {pending ? "Enviando…" : phoneVerified ? "Enviar para verificação" : "Confirme o celular acima para continuar"}
      </button>
    </ActionForm>
  );
}

export function OwnerOnboardingForm({ cities, defaults, phoneVerified }: {
  cities: City[];
  defaults: { displayName?: string; cityId?: string; cpf?: string };
  phoneVerified: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(submitOwner, {});
  const f = { ...defaults, ...state.fields };
  return (
    <ActionForm action={action} className="space-y-5">
      <FormAlert error={state.error} />
      <label className="block text-sm font-medium">
        Seu nome (aparece no anúncio)
        <input name="displayName" defaultValue={f.displayName} className={inputClass} required maxLength={80} autoComplete="name" />
      </label>
      <label className="block text-sm font-medium">
        CPF
        <input name="cpf" defaultValue={f.cpf} className={inputClass} required inputMode="numeric" placeholder="000.000.000-00" />
        <span className="mt-1 block text-xs font-normal text-muted">Usado só para evitar cadastros falsos e duplicados. Guardamos apenas uma versão cifrada, nunca o número.</span>
      </label>
      <CitySelect cities={cities} defaultValue={f.cityId} label="Cidade do imóvel" />
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="declaration" className="mt-1 h-4 w-4 accent-brand-700" required />
        <span>{OWNERSHIP_DECLARATION.text}</span>
      </label>
      <button disabled={pending || !phoneVerified} className={primaryButton + " w-full"}>
        {pending ? "Salvando…" : phoneVerified ? "Concluir cadastro" : "Confirme o celular acima para continuar"}
      </button>
    </ActionForm>
  );
}
