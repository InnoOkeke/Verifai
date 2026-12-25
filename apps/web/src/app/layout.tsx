import React from "react";
import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import clsx from "clsx";
import { TrustlessWorkProvider } from "@/components/TrustlessWorkProvider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  title: "Verifai | AI-Powered Expert Work Backed by Trustless Stellar Escrow",
  description:
    "AI-guided execution for insurance claims, medical billing, taxes, benefits, immigration, M&A, supply chain, and global trade, settled in Stellar USDC via Trustless Work.",
};

interface RootLayoutProps {
  children: Readonly<React.ReactNode>;
}

const RootLayout = ({ children }: RootLayoutProps): React.JSX.Element => {
  return (
    <html
      lang="en"
      className={clsx("dark", inter.variable, spaceGrotesk.variable, jetbrainsMono.variable)}
    >
      <body className="min-h-screen bg-[#070a0f] font-sans text-zinc-50 antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        <TrustlessWorkProvider>{children}</TrustlessWorkProvider>
      </body>
    </html>
  );
};

export default RootLayout;
