import { LocationPage, locationMetadata, pageFromSearch } from "@/components/seo/LocationPage";

export async function generateMetadata({ params, searchParams }: PageProps<"/aluguel/[cidade]">) {
  const { cidade } = await params;
  return locationMetadata({ purpose: "rent", citySlug: cidade, page: pageFromSearch(await searchParams) });
}

export default async function Page({ params, searchParams }: PageProps<"/aluguel/[cidade]">) {
  const { cidade } = await params;
  return <LocationPage purpose="rent" citySlug={cidade} page={pageFromSearch(await searchParams)} />;
}
