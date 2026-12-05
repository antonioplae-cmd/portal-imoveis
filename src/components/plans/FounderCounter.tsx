import { createClient } from "@/lib/supabase/server";
import { RULES } from "@/config/rules";

/** Vagas restantes do Programa Fundador, contadas no banco (nunca um número fixo) */
export async function founderSlotsRemaining(): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("founder_slots_remaining");
  if (error) throw error;
  return data as number;
}

export async function FounderCounter({ tone = "light" }: { tone?: "light" | "dark" }) {
  const remaining = await founderSlotsRemaining();
  const total = RULES.founderSlots;
  const taken = total - remaining;
  const muted = tone === "dark" ? "text-brand-100" : "text-muted";
  return (
    <div data-testid="founder-counter">
      {remaining > 0 ? (
        <p className="text-lg font-semibold">
          Restam <strong className="text-2xl">{remaining}</strong> de {total} vagas
        </p>
      ) : (
        <p className="text-lg font-semibold">As {total} vagas do Programa Fundador já foram preenchidas.</p>
      )}
      <div
        role="meter"
        aria-label="Vagas preenchidas no Programa Fundador"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={taken}
        aria-valuetext={`${taken} de ${total} vagas preenchidas`}
        className={`mt-2 h-2 w-full max-w-sm overflow-hidden rounded-full ${tone === "dark" ? "bg-white/20" : "bg-surface"}`}
      >
        <div className={`h-full rounded-full ${tone === "dark" ? "bg-accent-400" : "bg-brand-700"}`} style={{ width: `${(taken / total) * 100}%` }} />
      </div>
      <p className={`mt-1 text-xs ${muted}`}>Contagem atualizada a cada aprovação de CRECI.</p>
    </div>
  );
}
