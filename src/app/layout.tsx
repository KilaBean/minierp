import { IBM_Plex_Sans } from "next/font/google";
import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import { ThemeProvider } from "next-themes";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

// IBM Plex Sans is the one family in the app. It is chosen for its figures:
// every digit has an identical 600/1000em advance, so money columns align
// without `font-variant-numeric` and without a per-cell class. DM Sans, which
// this replaces, set `1` at 312 against `0` at 684 and ships no `tnum`
// lookup to correct it, which made every `tabular-nums` in the codebase a
// silent no-op.
const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: {
    default: "MiniERP — Business Management for Small Businesses",
    template: "%s | MiniERP",
  },
  description:
    "A lightweight, powerful ERP system for small businesses. Manage inventory, sales, customers, expenses, and more — all in one place.",
  keywords: ["ERP", "inventory management", "POS", "small business", "accounting", "sales tracking"],
  authors: [{ name: "MiniERP" }],
  creator: "MiniERP",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
  openGraph: {
    title: "MiniERP — Business Management for Small Businesses",
    description: "A lightweight, powerful ERP system for small businesses.",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "MiniERP",
    description: "Lightweight ERP for small businesses.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  // The browser chrome cannot read CSS custom properties, so these are the
  // only literal colours in the app. They must track `--background` in
  // globals.css by hand: hsl(225 15% 10%) and hsl(225 20% 96%).
  themeColor: [
    { media: "(prefers-color-scheme: dark)",  color: "#16181d" },
    { media: "(prefers-color-scheme: light)", color: "#f3f4f7" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={plexSans.variable}>
      <body className="antialiased">
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
          <TooltipProvider>
            {children}
          </TooltipProvider>
          <Toaster richColors position="top-right" closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
