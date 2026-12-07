import type { Metadata, Viewport } from "next";
import { Space_Grotesk, DM_Sans } from "next/font/google";
import Watermark from "@/components/Watermark";
import SiteChannel from "@/components/SiteChannel";
import AboutBlankPrompt from "@/components/AboutBlankPrompt";
import AdminHotkey from "@/components/AdminHotkey";
import "./globals.css";

const display = Space_Grotesk({ subsets: ["latin"], variable: "--font-display" });
const body = DM_Sans({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "V2XI Browser — a real cloud browser",
  description: "A real Chromium browser running in the cloud, streamed to your tab. By the creator of Untitled V2.",
};
export const viewport: Viewport = { themeColor: "#050408" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body className="min-h-screen bg-void text-white antialiased">
        {children}
        <Watermark />
        <SiteChannel />
        <AboutBlankPrompt />
        <AdminHotkey />
      </body>
    </html>
  );
}
