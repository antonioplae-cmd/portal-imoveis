import { createAdminClient } from "@/lib/supabase/admin";
import { ROLE_LABEL, type CurrentUser } from "@/lib/data/auth";
import { formatPhone } from "@/lib/domain/phone";
import { plural } from "@/lib/format";
import { inputClass } from "@/components/forms/ui";
import { adminDeleteAccount, grantCourtesyPlan, setUserSuspension } from "../moderation-actions";
import { ACCOUNT_ERRORS } from "@/lib/server/account";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  proprio: "Você não pode suspender a própria conta.",
  admin: "Contas de administrador não são suspensas por aqui.",
  motivo: "Escreva o motivo da suspensão (pelo menos 5 letras).",
  plano: "Plano não encontrado ou não serve para este tipo de conta.",
  confirmar: "Para excluir, digite o e-mail da conta exatamente.",
  ...ACCOUNT_ERRORS,
  assinatura: "Esta pessoa já tem uma assinatura em vigor para esse tipo de plano.",
};
const OK: Record<string, string> = { suspend: "Conta suspensa. Os anúncios saíram do ar.", restore: "Conta reativada. Os anúncios continuam pausados até o anunciante publicar de novo.", cortesia: "Plano cortesia ativado.", excluida: "Conta excluída. A pessoa recebeu a confirmação por e-mail." };

/** Público dos planos que cada tipo de conta pode assinar (comprador não assina) */
const PLAN_AUDIENCE: Partial<Record<CurrentUser["role"], string>> = { broker: "broker", agency_admin: "broker", owner: "owner", investor: "investor" };

type Profile = { id: string; role: CurrentUser["role"]; full_name: string | null; phone: string | null; phone_verified_at: string | null; created_at: string; suspended_at: string | null; suspended_reason: string | null };

export default async function UsersAdmin({ searchParams }: PageProps<"/admin/usuarios">) {
  const { q: rawQ, erro, ok } = await searchParams;
  const q = typeof rawQ === "string" ? rawQ.trim().slice(0, 100) : "";
  const db = createAdminClient();

  // Busca por e-mail (Auth) ou por nome (perfil)
  let ids: string[] = [];
  const emails = new Map<string, string>();
  if (q) {
    const { data: auth } = await db.auth.admin.listUsers({ perPage: 1000 });
    for (const u of auth?.users ?? []) if (u.email) emails.set(u.id, u.email);
    const byEmail = (auth?.users ?? []).filter((u) => u.email?.toLowerCase().includes(q.toLowerCase())).map((u) => u.id);
    const { data: byName } = await db.from("profiles").select("id").ilike("full_name", `%${q.replace(/[%_]/g, "")}%`).limit(50);
    ids = [...new Set([...byEmail, ...(byName ?? []).map((p) => p.id)])].slice(0, 50);
  }
  const { data: profiles } = q
    ? ids.length ? await db.from("profiles").select("id, role, full_name, phone, phone_verified_at, created_at, suspended_at, suspended_reason").in("id", ids) : { data: [] }
    : await db.from("profiles").select("id, role, full_name, phone, phone_verified_at, created_at, suspended_at, suspended_reason").order("created_at", { ascending: false }).limit(20);
  if (!q) {
    for (const p of profiles ?? []) {
      const { data } = await db.auth.admin.getUserById(p.id);
      if (data.user?.email) emails.set(p.id, data.user.email);
    }
  }
  const rows = (profiles ?? []) as Profile[];
  const plans = await Promise.all(rows.map(async (p) => [p.id, (await db.rpc("advertiser_plan", { p_profile: p.id })).data as { name: string } | null] as const));
  const planOf = new Map(plans);
  const { data: allPlans } = await db.from("plans").select("id, name, audience").order("sort_order");
  const [{ data: listingCounts }] = await Promise.all([
    rows.length ? db.from("listings").select("advertiser_id").in("advertiser_id", rows.map((r) => r.id)).eq("status", "active") : Promise.resolve({ data: [] as { advertiser_id: string }[] }),
  ]);
  const activeListings = new Map<string, number>();
  for (const l of listingCounts ?? []) activeListings.set(l.advertiser_id, (activeListings.get(l.advertiser_id) ?? 0) + 1);

  return (
    <div>
      <h1 className="text-2xl font-semibold">Usuários</h1>
      <form className="mt-4 flex gap-2" role="search">
        <label className="flex-1">
          <span className="sr-only">Buscar por e-mail ou nome</span>
          <input name="q" defaultValue={q} placeholder="Buscar por e-mail ou nome" className={`${inputClass} mt-0`} />
        </label>
        <button className="rounded-lg bg-brand-900 px-4 py-2 text-sm font-semibold text-white">Buscar</button>
      </form>
      {typeof erro === "string" && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{ERRORS[erro] ?? "Não foi possível concluir."}</p>}
      {typeof ok === "string" && <p role="status" className="mt-4 rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-900">{OK[ok] ?? "Feito."}</p>}
      <p className="mt-4 text-sm text-muted">{q ? `${plural(rows.length, "resultado", "resultados")} para "${q}"` : "Cadastros mais recentes"}</p>
      <ul className="mt-3 space-y-3">
        {rows.map((p) => (
          <li key={p.id} className={`rounded-xl border p-4 text-sm ${p.suspended_at ? "border-red-200 bg-red-50/40" : "border-line"}`} data-testid="user-item">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-semibold">{p.full_name ?? "(sem nome)"} <span className="font-normal text-muted">· {emails.get(p.id) ?? "-"}</span></p>
              <p className="text-muted">{ROLE_LABEL[p.role]} · desde {new Date(p.created_at).toLocaleDateString("pt-BR")}</p>
            </div>
            <p className="text-muted">
              Celular: {p.phone ? `${formatPhone(p.phone)}${p.phone_verified_at ? " (confirmado)" : ""}` : "-"} · Plano: {planOf.get(p.id)?.name ?? "-"} · {plural(activeListings.get(p.id) ?? 0, "anúncio", "anúncios")} no ar
            </p>
            {p.suspended_at && <p className="mt-1 font-semibold text-red-800">Suspensa em {new Date(p.suspended_at).toLocaleDateString("pt-BR")}: {p.suspended_reason}</p>}
            {p.role !== "admin" && (
              <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-line pt-3">
                {p.suspended_at ? (
                  <form action={setUserSuspension}>
                    <input type="hidden" name="profileId" value={p.id} />
                    <input type="hidden" name="q" value={q} />
                    <button name="decision" value="restore" className="rounded-lg border border-line px-3 py-1.5 font-semibold hover:bg-surface">Reativar conta</button>
                  </form>
                ) : (
                  <form action={setUserSuspension} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="profileId" value={p.id} />
                    <input type="hidden" name="q" value={q} />
                    <label className="font-medium">
                      Motivo
                      <input name="reason" minLength={5} maxLength={300} placeholder="Ex.: anúncios falsos" className={`${inputClass} py-1.5`} />
                    </label>
                    <button name="decision" value="suspend" className="rounded-lg border border-red-300 px-3 py-1.5 font-semibold text-red-800 hover:bg-red-50">Suspender</button>
                  </form>
                )}
                {PLAN_AUDIENCE[p.role] && <form action={grantCourtesyPlan} className="ml-auto flex flex-wrap items-end gap-2">
                  <input type="hidden" name="profileId" value={p.id} />
                  <input type="hidden" name="q" value={q} />
                  <label className="font-medium">
                    Plano cortesia
                    <select name="planId" className={`${inputClass} py-1.5`} defaultValue="">
                      <option value="" disabled>Escolha</option>
                      {(allPlans ?? []).filter((pl) => pl.id !== "gratis" && pl.audience === PLAN_AUDIENCE[p.role]).map((pl) => <option key={pl.id} value={pl.id}>{pl.name}</option>)}
                    </select>
                  </label>
                  <label className="font-medium">
                    Meses
                    <input name="months" type="number" min={1} max={12} defaultValue={1} className={`${inputClass} w-20 py-1.5`} />
                  </label>
                  <button className="rounded-lg border border-line px-3 py-1.5 font-semibold hover:bg-surface">Ativar</button>
                </form>}
              </div>
            )}
            {p.role !== "admin" && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-red-800 underline">Excluir conta (pedido de exclusão de dados)</summary>
                <form action={adminDeleteAccount} className="mt-2 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="profileId" value={p.id} />
                  <input type="hidden" name="q" value={q} />
                  <label className="font-medium">
                    Digite o e-mail da conta para confirmar
                    <input name="confirmEmail" type="email" required autoComplete="off" className={`${inputClass} py-1.5`} />
                  </label>
                  <button className="rounded-lg bg-red-800 px-3 py-1.5 font-semibold text-white">Excluir definitivamente</button>
                </form>
              </details>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
