import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import { brandingToCssVars, resolveBranding } from "@/lib/tenant/branding";
import { getRequestBranding } from "@/lib/tenant/server";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export async function generateMetadata(): Promise<Metadata> {
  const { branding } = await getRequestBranding();
  const b = resolveBranding(branding);
  return {
    title: `${b.app_name} · ${b.app_subtitle}`,
    icons: b.favicon_url ? { icon: b.favicon_url } : undefined,
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { branding } = await getRequestBranding();
  return (
    <html lang="en" style={brandingToCssVars(branding)}>
      <body className={`${inter.variable} font-sans antialiased`}>
        {children}
        <Toaster position="bottom-right" richColors closeButton />
      </body>
    </html>
  );
}
