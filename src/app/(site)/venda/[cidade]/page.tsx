import { LocationPage, locationMetadata, pageFromSearch } from "@/components/seo/LocationPage";

export async function generateMetadata({ params, searchParams }: PageProps<"/venda/[cidade]">) {
  const { cidade } = await params;
  return locationMetadata({ purpose: "sale", citySlug: cidade, page: pageFromSearch(await searchParams) });
}

export default async function Page({ params, searchParams }: PageProps<"/venda/[cidade]">) {
  const { cidade } = await params;
  return <LocationPage purpose="sale" citySlug={cidade} page={pageFromSearch(await searchParams)} />;
}
