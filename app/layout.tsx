import type { Metadata } from "next";
import { Sora } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import "./suite.css";
import Sidebar from "@/components/Sidebar";
import { MobileNavProvider } from "@/components/MobileNav";
import { getAlertGroups } from "@/lib/alerts";

// El menú lee la base (alertas pendientes): nada se genera al compilar.
export const dynamic = "force-dynamic";

/**
 * PlayOut Kids · Media Suite · Font Sora (Fibrand brand)
 * 2026-07-27 · Reemplaza Space Grotesk para consistencia con ERP/CRM.
 * Pesos 400-900 · display swap para no bloquear first paint.
 */
const sora = Sora({
  subsets: ["latin"],
  // Sora max weight = 800 en Google Fonts (no tiene 900).
  // El CSS h1 { font-weight: 900 } cae naturalmente a 800.
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sora",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Media Suite · PlayOut Kids",
  description: "Campañas de Meta, Google y ChatGPT Ads · PlayOut Kids",
  // Favicon homologado con ERP + Suite Selector · sonrisa amarilla del logo original sobre royal deep
  // Next.js 13+ App Router también detecta auto app/favicon.ico como fallback
  icons: {
    icon: "/media/favicon.ico",
    shortcut: "/media/favicon.ico",
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const alerts = getAlertGroups("pending").filter((g) => g.active).length;

  return (
    <html lang="es" suppressHydrationWarning>
      <body className={`${sora.variable} bg-page text-ink antialiased`}>
        <MobileNavProvider>
          <div className="ms-prog" aria-hidden />
          <div className="ms-shell">
            <Suspense>
              <Sidebar alerts={alerts} />
            </Suspense>
            <main className="ms-main">
              <div className="ms-page">{children}</div>
            </main>
          </div>
        </MobileNavProvider>
      </body>
    </html>
  );
}
