"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { IconCheck } from "@/components/ui/icons";

export function StepNav({ id, steps }: { id: string; steps: { key: string; label: string; done: boolean }[] }) {
  const current = useSelectedLayoutSegment();
  return (
    <nav aria-label="Etapas do cadastro" className="-mx-4 mt-5 overflow-x-auto px-4">
      <ol className="flex min-w-max gap-1">
        {steps.map((s, i) => {
          const active = s.key === current;
          return (
            <li key={s.key}>
              <Link
                href={`/painel/imoveis/${id}/editar/${s.key}`}
                aria-current={active ? "step" : undefined}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm ${active ? "bg-brand-900 font-semibold text-white" : s.done ? "bg-brand-50 text-brand-900" : "bg-surface text-muted"}`}
              >
                {s.done && !active ? <IconCheck size={14} /> : <span className="text-xs">{i + 1}</span>}
                {s.label}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
