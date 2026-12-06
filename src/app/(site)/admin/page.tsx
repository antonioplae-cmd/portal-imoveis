import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function AdminHome() {
  const db = createAdminClient();
  const [{ count: creci }, { count: listings }] = await Promise.all([
    db.from("brokers").select("profile_id", { count: "exact", head: true }).eq("creci_status", "pending"),
    db.from("listings").select("id", { count: "exact", head: true }).eq("status", "pending_review"),
  ]);
  return (
    <div>
      <h1 className="text-2xl font-semibold">Administração</h1>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Link href="/admin/creci" className="rounded-xl border border-line p-5 hover:border-brand-300">
          <p className="text-sm text-muted">CRECIs aguardando verificação</p>
          <p className="mt-1 text-3xl font-bold">{creci ?? 0}</p>
        </Link>
        <Link href="/admin/anuncios" className="rounded-xl border border-line p-5 hover:border-brand-300">
          <p className="text-sm text-muted">Anúncios de proprietário para revisar</p>
          <p className="mt-1 text-3xl font-bold">{listings ?? 0}</p>
        </Link>
      </div>
      <p className="mt-6 text-sm text-muted">Métricas, denúncias, duplicados e leads contestados entram na Fase 5.</p>
    </div>
  );
}
