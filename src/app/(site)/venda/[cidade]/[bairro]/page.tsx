import { LocationPage, locationMetadata, pageFromSearch } from "@/components/seo/LocationPage";

export async function generateMetadata({ params, searchParams }: PageProps<"/venda/[cidade]/[bairro]">) {
  const { cidade, bairro } = await params;
  return locationMetadata({ purpose: "sale", citySlug: cidade, neighborhoodSlug: bairro, page: pageFromSearch(await searchParams) });
}

export default async function Page({ params, searchParams }: PageProps<"/venda/[cidade]/[bairro]">) {
  const { cidade, bairro } = await params;
  return <LocationPage purpose="sale" citySlug={cidade} neighborhoodSlug={bairro} page={pageFromSearch(await searchParams)} />;
}
