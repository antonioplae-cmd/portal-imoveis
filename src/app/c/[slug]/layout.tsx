import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SITE } from "@/config/site";
import { getBrokerBySlug } from "@/lib/data/listings";
import { mediaUrl, vitrineUrl } from "@/lib/urls";
import { IconShield } from "@/components/ui/icons";

/**
 * Vitrine exclusiva do corretor.
 * Layout próprio: sem menu do portal, sem busca geral e sem anúncios de outros anunciantes.
 */
export default async function VitrineLayout({ children, params }: LayoutProps<"/c/[slug]">) {
  const { slug } = await params;
  const broker = await getBrokerBySlug(slug);
  if (!broker || broker.creci_status !== "approved") notFound();

  return (
    <>
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Link href={vitrineUrl(broker.slug)} className="flex min-w-0 items-center gap-3">
            <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full bg-brand-100">
              {broker.avatar_path ? (
                <Image src={mediaUrl(broker.avatar_path, "avatars")!} alt="" fill sizes="44px" className="object-cover" />
              ) : (
                <span className="grid h-full place-items-center text-lg font-bold text-brand-800">{broker.display_name.charAt(0)}</span>
              )}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-bold">{broker.display_name}</span>
              <span className="flex items-center gap-1 text-xs text-muted">
                <IconShield size={13} className="text-brand-600" /> CRECI {broker.creci} - {broker.creci_uf} verificado
                {broker.agency && <> · {broker.agency.name}</>}
              </span>
            </span>
          </Link>
        </div>
      </header>
      <main id="conteudo" className="flex-1">{children}</main>
      <footer className="mt-12 border-t border-line py-6 text-center text-xs text-muted">
        Vitrine de {broker.display_name} · publicada em <Link href="/" className="underline">{SITE.name}</Link>
      </footer>
    </>
  );
}
