"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { IconChevronLeft, IconChevronRight } from "@/components/ui/icons";

export type GalleryPhoto = { src: string; alt: string };

export function Gallery({ photos, badges }: { photos: GalleryPhoto[]; badges?: React.ReactNode }) {
  const [index, setIndex] = useState(0);
  const thumbs = useRef<HTMLDivElement>(null);
  const count = photos.length;

  const go = useCallback((delta: number) => setIndex((i) => (i + delta + count) % count), [count]);

  useEffect(() => {
    thumbs.current?.querySelector<HTMLElement>(`[data-i="${index}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [index]);

  if (!count) {
    return <div className="grid aspect-[3/2] place-items-center rounded-xl bg-surface text-muted">Sem fotos</div>;
  }

  return (
    <div
      className="space-y-2"
      role="region"
      aria-roledescription="galeria"
      aria-label="Fotos do imóvel"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(1);
        if (e.key === "ArrowLeft") go(-1);
      }}
    >
      <div className="relative aspect-[3/2] overflow-hidden rounded-xl bg-surface">
        <Image src={photos[index].src} alt={photos[index].alt} fill preload={index === 0} loading="eager" fetchPriority="high" sizes="(min-width: 1024px) 66vw, 100vw" className="object-cover" />
        {badges && <div className="absolute left-3 top-3 flex gap-1">{badges}</div>}
        {count > 1 && (
          <>
            <button onClick={() => go(-1)} aria-label="Foto anterior" className="absolute left-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/90 shadow hover:bg-white">
              <IconChevronLeft />
            </button>
            <button onClick={() => go(1)} aria-label="Próxima foto" className="absolute right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/90 shadow hover:bg-white">
              <IconChevronRight />
            </button>
          </>
        )}
        <span className="absolute bottom-3 right-3 rounded-full bg-black/65 px-3 py-1 text-xs font-semibold text-white" aria-live="polite">
          {index + 1} / {count}
        </span>
      </div>
      {count > 1 && (
        <div ref={thumbs} className="flex gap-2 overflow-x-auto pb-1">
          {photos.map((p, i) => (
            <button
              key={`${p.src}-${i}`}
              data-i={i}
              onClick={() => setIndex(i)}
              aria-label={`Ver foto ${i + 1}`}
              aria-current={i === index}
              className={`relative h-16 w-24 shrink-0 overflow-hidden rounded-lg ${i === index ? "ring-2 ring-brand-700" : "opacity-75 hover:opacity-100"}`}
            >
              <Image src={p.src} alt="" fill sizes="96px" className="object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
