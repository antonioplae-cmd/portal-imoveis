"use client";

import { useOptimistic, useTransition } from "react";
import { useRouter, usePathname } from "next/navigation";
import { toggleFavorite } from "@/app/(site)/favoritos/actions";
import { IconHeart } from "@/components/ui/icons";

export function FavoriteButton({ listingId, initial, className = "" }: { listingId: string; initial: boolean; className?: string }) {
  const [favorite, setFavorite] = useOptimistic(initial);
  const [, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();

  return (
    <button
      type="button"
      aria-pressed={favorite}
      aria-label={favorite ? "Remover dos favoritos" : "Salvar nos favoritos"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        startTransition(async () => {
          setFavorite(!favorite);
          const result = await toggleFavorite(listingId);
          if (!result.ok) router.push(`/entrar?voltar=${encodeURIComponent(pathname)}`);
        });
      }}
      className={`grid h-10 w-10 place-items-center rounded-full bg-white/95 text-ink shadow hover:bg-white ${favorite ? "text-red-600" : ""} ${className}`}
    >
      <IconHeart filled={favorite} />
    </button>
  );
}
