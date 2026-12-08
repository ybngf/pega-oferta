import type { Metadata } from "next";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "./globals.css";

const CAPA = { url: "/og-bugalerta.png", width: 1200, height: 630, alt: "BugAlerta Ofertas" };

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  // Previa padrao dos links (as paginas com imagem propria, como /grupos, usam a delas)
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "BugAlerta Ofertas",
    title: "BugAlerta Ofertas",
    description: "Promoções, cupons e erros de preço no WhatsApp.",
    images: [CAPA],
  },
  twitter: { card: "summary_large_image", site: "@bugalerta", images: [CAPA.url] },
  title: "pega-oferta — Motor open-source de grupos de ofertas",
  description:
    "Garimpe ofertas, limpe textos, troque o link pela sua tag de afiliado, barre repetidas e dispare no Telegram, WhatsApp e vitrine web.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body className="min-h-screen bg-background text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}