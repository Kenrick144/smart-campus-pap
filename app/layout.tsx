import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import PwaRegister from "./pwa-register";
import "./globals.css";
import "./modern.css";

export const metadata: Metadata = {
  title: "Smart Campus | Gestão escolar",
  description: "Plataforma de gestão escolar, assiduidade e equipamentos do Smart Campus.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F2F2F7",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="pt">
      <body>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
