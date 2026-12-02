import { currentUser } from "@/lib/access";
import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";
import "./design.css";
export const metadata: Metadata = { title: "Katio Business", icons: { icon: [{ url: "/favicon.svg", type: "image/svg+xml" }] }, description: "Gestión interna" };
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
 const user=await currentUser();
 const theme=user?.theme||"system";
 return <html lang="es" data-theme={theme==="system"?undefined:theme} suppressHydrationWarning><head>{theme==="system"&&<Script id="initial-system-theme" strategy="beforeInteractive">{'document.documentElement.dataset.theme=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"'}</Script>}</head><body>{children}</body></html>;
}
