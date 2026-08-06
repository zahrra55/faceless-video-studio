import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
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
  title: "Faceless Video Studio",
  description: "Local, private faceless-reel auto-pilot",
};

const NAV_ITEMS = [
  { href: "/series", label: "Series" },
  { href: "/videos", label: "Videos" },
  { href: "/settings", label: "Settings" },
];

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-neutral-950 text-neutral-100">
        <div className="flex min-h-full">
          <aside className="w-56 shrink-0 border-r border-neutral-800 px-4 py-6">
            <div className="mb-8 px-2 text-lg font-semibold tracking-tight">
              Faceless Video Studio
            </div>
            <nav className="flex flex-col gap-1">
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-md px-3 py-2 text-sm text-neutral-300 hover:bg-neutral-900 hover:text-white"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
            <p className="mt-10 px-2 text-xs text-neutral-500">
              Local only. Nothing here is ever uploaded or published.
            </p>
          </aside>
          <main className="flex-1 px-8 py-8">{children}</main>
        </div>
      </body>
    </html>
  );
}
