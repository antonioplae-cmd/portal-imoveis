import { getCurrentUser } from "@/lib/data/auth";
import { getInvestorPlan } from "@/lib/data/investor";
import { InvestorNav } from "@/components/investor/InvestorNav";

export default async function InvestorLayout({ children }: LayoutProps<"/investidor">) {
  const user = await getCurrentUser();
  if (!user) return <>{children}</>;
  const plan = await getInvestorPlan();

  return (
    <div className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-6 lg:grid-cols-[14rem_1fr] lg:py-10">
      <aside className="print:hidden">
        <p className="hidden text-xs font-medium text-muted lg:block">Área do investidor</p>
        <p className="mb-3 hidden truncate font-semibold lg:block">{plan ? `Plano ${plan.name}` : "Sem plano ativo"}</p>
        <InvestorNav />
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
