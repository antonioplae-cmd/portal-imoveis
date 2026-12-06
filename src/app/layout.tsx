import type { Metadata, Viewport } from "next";
import { Newsreader, Schibsted_Grotesk } from "next/font/google";
import { SITE } from "@/config/site";
import "./globals.css";

const serif = Newsreader({ variable: "--font-serif", subsets: ["latin"], display: "swap", axes: ["opsz"] });
const body = Schibsted_Grotesk({ variable: "--font-body", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.name}: ${SITE.tagline}`, template: `%s | ${SITE.name}` },
  description: SITE.description,
  openGraph: { siteName: SITE.name, locale: "pt_BR", type: "website" },
  robots: SITE.isPreview ? { index: false, follow: false } : undefined,
};

export const viewport: Viewport = {
  themeColor: "#1c3329",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${serif.variable} ${body.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        {SITE.isPreview && (
          <div className="bg-brand-900 px-4 py-1.5 print:hidden text-center text-xs text-brand-100">
            Versão de teste, com dados de exemplo. Os imóveis e anunciantes não são reais.
          </div>
        )}
        {children}
      </body>
    </html>
  );
}
