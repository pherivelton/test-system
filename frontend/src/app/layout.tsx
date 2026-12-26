import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { FocusHeading } from "./focus-heading";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "linkurto", template: "%s · linkurto" },
  description: "Encurtador de links",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/* Lê o endereço, que nem toda página conhece no build. */}
        <Suspense>
          <FocusHeading />
        </Suspense>
        {children}
        <footer className="mx-auto mt-auto flex w-full max-w-2xl flex-wrap gap-x-4 gap-y-2 px-4 py-6 text-sm">
          <Link
            href="/denunciar"
            className="text-zinc-600 underline underline-offset-4 dark:text-zinc-400"
          >
            Denunciar um link
          </Link>
          <Link
            href="/privacidade"
            className="text-zinc-600 underline underline-offset-4 dark:text-zinc-400"
          >
            Privacidade
          </Link>
        </footer>
      </body>
    </html>
  );
}
